// FOBS TV Live OTA Patch v4.1.0 - Support English Dub Variant Distinctly from Original Audio
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.1.0';
  if (window._fobsForceReloginVer === '4.1.0') return;
  window._fobsForceReloginVer = '4.1.0';

  const SESSION_KEYS = ['fobs_user', 'user', 'fobs_token', 'token', 'fobs_auth_token', 'authToken', 'fobs_tv_user'];

  function clearUserSession() {
    SESSION_KEYS.forEach((k) => {
      try { localStorage.removeItem(k); } catch (_) {}
      try { sessionStorage.removeItem(k); } catch (_) {}
    });
    try {
      if (window.appState) {
        window.appState.user = null;
        window.appState.token = null;
      }
      if (typeof window.updateAuthUI === 'function') window.updateAuthUI();
    } catch (_) {}
  }

  function hasValidUserWithPhoto() {
    try {
      const raw = localStorage.getItem('fobs_user') || localStorage.getItem('user') || sessionStorage.getItem('fobs_user');
      if (!raw) return false;
      const u = JSON.parse(raw);
      if (!u || !u.email || !String(u.email).includes('@')) return false;
      const pic = String(u.picture || '').trim();
      if (!pic || /dicebear\.com/i.test(pic)) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  function cleanLoginModalCopy() {
    try {
      const hint = document.getElementById('simpleLoginAvatarHint');
      if (hint && hint.textContent.includes('আবশ্যক')) {
        hint.textContent = 'প্রোফাইল ছবি আপলোড করুন';
      }
      const ov = document.getElementById('simpleLoginModalOverlay');
      if (ov) {
        ov.querySelectorAll('p, label').forEach((el) => {
          const txt = el.textContent || '';
          if (txt.includes('আসল ছবি') || txt.includes('Avatar')) {
            el.textContent = 'ভিডিও দেখতে আপনার প্রফাইল পিকচার, নাম ও জিমেইল দিয়ে সাইন-ইন করুন।';
          } else if (txt.includes('@gmail.com') && txt.includes('আবশ্যক')) {
            el.textContent = 'জিমেইল (Gmail - @gmail.com)';
          }
        });
      }
    } catch (_) {}
  }

  function promptSignInForVideo(fnName, args) {
    try {
      if (window.appState) {
        if (fnName === 'openPlayerById' && args && args[1]) {
          window.appState.pendingOpenMedia = { type: args[0] || 'movie', id: args[1] };
        } else if (fnName === 'openPlayer' && args && args[0] && typeof args[0] === 'object') {
          window.appState.pendingOpenMedia = { media: args[0], episodeIndex: args[1] || 0 };
        } else if (fnName === 'playStreamUrl' && args && args[0]) {
          window.appState.pendingPlay = { url: args[0], audioIndex: args[1], seekTime: args[2] };
        }
      }
    } catch (_) {}
    clearUserSession();
    cleanLoginModalCopy();
    if (typeof window.openSimpleLoginModal === 'function') {
      try { window.openSimpleLoginModal(); } catch (_) {}
    }
  }

  // 1. One-time silent force logout on startup (do NOT open sign-in modal until user clicks a video)
  try {
    if (!localStorage.getItem('fobs_forced_relogin_v335_1')) {
      clearUserSession();
      localStorage.setItem('fobs_forced_relogin_v335_1', '1');
    } else if (!hasValidUserWithPhoto()) {
      clearUserSession();
    }
  } catch (_) {}

  // 2. Intercept video click / playback until user signs in with a real profile photo
  // AND ensure previous media/audio/video state is completely reset before playing new media
  function resetPlayerMediaState404(media) {
    try {
      window._fobsPlayGen = (window._fobsPlayGen || 0) + 1;
      if (window._fobsSecondVidWatchdog) {
        clearTimeout(window._fobsSecondVidWatchdog);
        window._fobsSecondVidWatchdog = null;
      }
      if (window.activeHlsPlayer && typeof window.activeHlsPlayer.destroy === 'function') {
        window.activeHlsPlayer.destroy();
        window.activeHlsPlayer = null;
      }
      if (window.appState) {
        window.appState.currentAudioTrack = null;
        window.appState.hlsAudioOptions = [];
      }
      window._fobsVideoStartingUntil = Date.now() + 8000;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) {
        vp._ignoreErrors = false;
        vp._isChangingTrack = false;
        const pImg = (media && (media.backdrop || media.cover || media.poster)) || '';
        if (pImg) vp.setAttribute('poster', pImg);
        vp.autoplay = true;
        vp.playsInline = true;
        vp.preload = 'auto';
        if (!vp._fobsAutoPlayHooked405) {
          vp._fobsAutoPlayHooked405 = true;
          vp.addEventListener('canplay', () => {
            if (window._fobsVideoStartingUntil && Date.now() < window._fobsVideoStartingUntil && vp.paused) {
              vp.play().catch(() => {});
            }
          });
        }
      }
      const tEl = document.getElementById('playerMediaTitle') || document.getElementById('playerTitle');
      if (tEl) tEl.textContent = (media && media.title) ? media.title : 'লোড হচ্ছে...';
      const subOv = document.getElementById('customSubtitleOverlay');
      if (subOv) subOv.style.display = 'none';
      const subTxt = document.getElementById('customSubtitleCueText');
      if (subTxt) subTxt.textContent = '';
    } catch (_) {}
  }

  function hookVideoAuthGuards() {
    cleanLoginModalCopy();

    // Dynamic audio track cleanup: strip stale hardcoded audioTracks when only 1 track actually exists
    if (typeof window.getMediaAudioVariant === 'function' && !window.getMediaAudioVariant._fobsEngSupport410) {
      const origGetVar410 = window.getMediaAudioVariant;
      window.getMediaAudioVariant = function (item) {
        if (item) {
          const t = (item.title || '').toLowerCase();
          const d = (item.dubLanguage || '').toLowerCase();
          if (/\[[^\]]*\benglish\b[^\]]*\]|\([^)]*\benglish\b[^)]*\)|\benglish\s*dub/i.test(t) || /\benglish\b/i.test(d) || item.audioVariant === 'english') {
            return 'english';
          }
        }
        return origGetVar410.apply(this, arguments);
      };
      window.getMediaAudioVariant._fobsEngSupport410 = true;
    }

    if (typeof window.renderAudioTrackOptions === 'function' && !window.renderAudioTrackOptions._fobsDynAudio404) {
      const origRenderAudio404 = window.renderAudioTrackOptions;
      window.renderAudioTrackOptions = function (media) {
        try {
          if (media && media.type !== 'liveTv' && typeof window.findPairedMedia === 'function' && typeof window.getMediaAudioVariant === 'function') {
            const v = window.getMediaAudioVariant(media);
            const curLbl = v === 'bangla' ? 'Bangla dub' : (v === 'urdu' ? 'Urdu dub' : (v === 'hindi' ? 'Hindi dub' : (v === 'english' ? 'English dub' : 'Original audio')));
            const dyn = [curLbl];
            if (v !== 'hindi' && window.findPairedMedia(media, 'Hindi dub')) dyn.push('Hindi dub');
            if (v !== 'bangla' && window.findPairedMedia(media, 'Bangla dub')) dyn.push('Bangla dub');
            if (v !== 'urdu' && window.findPairedMedia(media, 'Urdu dub')) dyn.push('Urdu dub');
            if (v !== 'english' && window.findPairedMedia(media, 'English dub')) dyn.push('English dub');
            if (v !== 'original' && window.findPairedMedia(media, 'Original audio')) dyn.push('Original audio');
            const isHdhub = media.source === 'hdhub4u' || String(media.id || '').startsWith('hdhub-');
            const hasHls = Array.isArray(window.appState?.hlsAudioOptions) && window.appState.hlsAudioOptions.length > 0;
            if (!isHdhub && !hasHls) {
              media.audioTracks = [...new Set(dyn)];
              media.audios = [...new Set(dyn)];
            }
          }
        } catch (_) {}
        return origRenderAudio404.apply(this, arguments);
      };
      window.renderAudioTrackOptions._fobsDynAudio404 = true;
    }

    // Hydrate paired series before switchAudioTrack runs so audio switching works on lite series
    if (typeof window.switchAudioTrack === 'function' && !window.switchAudioTrack._fobsHydrateSwitch404) {
      const origSwitch404 = window.switchAudioTrack;
      window.switchAudioTrack = async function (lang) {
        try {
          const media = window.appState?.currentMedia;
          if (media && typeof window.findPairedMedia === 'function') {
            const paired = window.findPairedMedia(media, lang);
            const isSer = paired && (paired.type === 'series' || Array.isArray(paired.seasons) || String(paired.id || '').startsWith('mb-s-'));
            if (isSer && (paired._isLite || !(Array.isArray(paired.episodes) && paired.episodes.length > 0))) {
              const base = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : window.API_BASE_URL) || 'https://fobstv.mediascopeit.tech';
              const r = await fetch(`${base}/api/series/${encodeURIComponent(paired.id)}/episodes`, { cache: 'no-store' });
              if (r && r.ok) {
                const d = await r.json();
                if (d && d.ok) {
                  if (Array.isArray(d.seasons) && d.seasons.length > 0) paired.seasons = d.seasons;
                  if (Array.isArray(d.episodes) && d.episodes.length > 0) paired.episodes = d.episodes;
                  if (d.totalEpisodes) paired.totalEpisodes = d.totalEpisodes;
                  delete paired._isLite;
                }
              }
            }
          }
        } catch (_) {}
        return origSwitch404.apply(this, arguments);
      };
      window.switchAudioTrack._fobsHydrateSwitch404 = true;
    }

    ['openPlayer', 'openPlayerById', 'playStreamUrl'].forEach((fn) => {
      if (typeof window[fn] === 'function' && !window[fn]._fobsAuthGuard406) {
        const origFn = window[fn];
        window[fn] = function (firstArg) {
          if (!hasValidUserWithPhoto()) {
            promptSignInForVideo(fn, arguments);
            return;
          }
          if (fn === 'openPlayer' && firstArg && typeof firstArg === 'object') {
            resetPlayerMediaState404(firstArg);
          }
          return origFn.apply(this, arguments);
        };
        window[fn]._fobsAuthGuard406 = true;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(hookVideoAuthGuards, 300), { once: true });
  } else {
    setTimeout(hookVideoAuthGuards, 300);
  }
  setTimeout(hookVideoAuthGuards, 1500);

  // 3. Ensure all banner ad slots stay visible and mount whenever switching tabs or opening player
  function ensureAllAdSlotsActive407() {
    try {
      document.querySelectorAll('.fobs-ad-banner-slot.fobs-ad-empty').forEach((el) => {
        el.classList.remove('fobs-ad-empty');
      });
      if (typeof window.fobsSyncAllAdBanners === 'function') {
        window.fobsSyncAllAdBanners();
      }
    } catch (_) {}
  }
  try {
    const tabMo407 = new MutationObserver(() => setTimeout(ensureAllAdSlotsActive407, 150));
    document.querySelectorAll('.tab-view, #playerOverlay').forEach((el) => {
      tabMo407.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  } catch (_) {}
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('.nav-item, .bottom-nav button, .media-card')) {
      setTimeout(ensureAllAdSlotsActive407, 250);
    }
  }, true);
  setTimeout(ensureAllAdSlotsActive407, 2000);
  setInterval(ensureAllAdSlotsActive407, 3500);

  // 4. Sync portraitBottomBar controls-hidden state with playerTopHeader so tapping minimizes runtime bar too
  function syncPortraitBottomWithHeader408() {
    try {
      const top = document.getElementById('playerTopHeader');
      const bot = document.getElementById('portraitBottomBar');
      if (!top || !bot) return;
      const syncNow = () => {
        if (top.classList.contains('controls-hidden')) bot.classList.add('controls-hidden');
        else bot.classList.remove('controls-hidden');
      };
      if (!top._fobsPtSync408) {
        top._fobsPtSync408 = true;
        new MutationObserver(syncNow).observe(top, { attributes: true, attributeFilter: ['class'] });
      }
      syncNow();
    } catch (_) {}
  }
  setTimeout(syncPortraitBottomWithHeader408, 600);
  setTimeout(syncPortraitBottomWithHeader408, 2500);
})();
