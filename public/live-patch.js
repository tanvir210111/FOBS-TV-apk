// FOBS TV Live OTA Patch v4.1.1 - HD Request Badge, Mandatory TMDB & 24h FB Group Post Warning
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.1.1';
  if (window._fobsForceReloginVer === '4.1.1') return;
  window._fobsForceReloginVer = '4.1.1';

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

  // 5. OTA v4.1.1: HD Request Badge + Mandatory TMDB (except Live TV) + 24h FB Post Warning
  if (!window._fobsReqBadgeOta411) {
    window._fobsReqBadgeOta411 = true;
    const FB_GROUP_URL_411 = 'https://www.facebook.com/share/g/1VXrc1Hc9H/';
    const getApi411 = () => (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL)
      ? window.API_BASE_URL.replace('fobstv.duckdns.org', 'fobstv.mediascopeit.tech')
      : 'https://fobstv.mediascopeit.tech';
    const esc411 = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function getUserMeta411() {
      let user = null;
      try { user = JSON.parse(localStorage.getItem('fobs_user') || localStorage.getItem('user') || 'null'); } catch (_) {}
      let devId = '';
      try { devId = localStorage.getItem('fobs_device_id') || ''; } catch (_) {}
      return {
        userId: user?.id || user?._id || '',
        googleId: user?.googleId || '',
        deviceId: devId,
        userName: user?.name || user?.displayName || 'Viewer',
        userEmail: user?.email || ''
      };
    }

    function readSelectedTmdbFromDom411() {
      if (window._fobsSelectedTmdb3929 && window._fobsSelectedTmdb3929.tmdbId) return window._fobsSelectedTmdb3929;
      const card = document.getElementById('fobsReqTmdbSelectedCard');
      if (!card) return null;
      const img = card.querySelector('img');
      const txt = card.textContent || '';
      const ratingM = txt.match(/⭐\s*([0-9.]+)/);
      return {
        tmdbId: 'tmdb-dom',
        poster: img ? img.src : '',
        rating: ratingM ? ratingM[1] : '',
        overview: ''
      };
    }

    async function renderHdBadge411(info) {
      const W = 1080, H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#060b18'); bg.addColorStop(0.55, '#0f172a'); bg.addColorStop(1, '#082032');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      const rr = (x, y, w, h, r) => {
        ctx.beginPath(); ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
      };
      rr(42, 42, W - 84, H - 84, 38);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)'; ctx.lineWidth = 4; ctx.stroke();

      rr(84, 88, 360, 64, 32);
      ctx.fillStyle = '#06b6d4'; ctx.fill();
      ctx.fillStyle = '#031525'; ctx.font = '900 28px sans-serif';
      ctx.fillText('FOBS TV • REQUEST', 114, 130);

      const typeText = String(info.type || 'Movie').toUpperCase();
      ctx.font = '800 26px sans-serif';
      const tw = Math.max(170, ctx.measureText(typeText).width + 58);
      rr(W - 84 - tw, 88, tw, 64, 32);
      ctx.fillStyle = 'rgba(16,185,129,0.2)'; ctx.fill();
      ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#34d399'; ctx.fillText(typeText, W - 84 - tw + 29, 130);

      let hasPoster = false;
      if (info.poster && /^https:\/\/image\.tmdb\.org\//i.test(info.poster)) {
        try {
          const img = await new Promise((res, rej) => {
            const im = new Image(); im.crossOrigin = 'anonymous';
            im.onload = () => res(im); im.onerror = rej;
            im.src = `${getApi411()}/api/poster-proxy?url=${encodeURIComponent(info.poster)}`;
          });
          ctx.save(); rr(84, 196, 360, 540, 26); ctx.clip();
          ctx.drawImage(img, 84, 196, 360, 540); ctx.restore();
          hasPoster = true;
        } catch (_) {}
      }
      if (!hasPoster) {
        rr(84, 196, 360, 540, 26);
        ctx.fillStyle = 'rgba(30,41,59,0.9)'; ctx.fill();
        ctx.fillStyle = '#38bdf8'; ctx.font = '800 40px sans-serif';
        ctx.fillText(typeText, 128, 476);
      }

      const wrap = (text, x, y, maxW, lh, maxL, font, col) => {
        ctx.font = font; ctx.fillStyle = col;
        const words = String(text || '').split(/\s+/).filter(Boolean);
        let line = '', cy = y, cnt = 0;
        for (const w of words) {
          const t = line ? `${line} ${w}` : w;
          if (ctx.measureText(t).width > maxW && line) {
            ctx.fillText(line, x, cy); cy += lh; cnt++; line = w;
            if (cnt >= maxL - 1) break;
          } else line = t;
        }
        if (line && cnt < maxL) { ctx.fillText(line, x, cy); cy += lh; }
        return cy;
      };
      let cy = wrap(info.title || 'Untitled', 484, 250, W - 568, 56, 4, '900 46px sans-serif', '#f8fafc');
      cy += 18;
      const mp = [];
      if (info.year) mp.push(`📅 ${info.year}`);
      if (info.rating) mp.push(`⭐ ${info.rating}`);
      if (info.language) mp.push(`🔊 ${info.language}`);
      ctx.font = '700 28px sans-serif'; ctx.fillStyle = '#38bdf8';
      ctx.fillText(mp.join('   •   ') || 'FOBS TV Request', 484, cy);
      cy += 58;
      wrap(info.notes || info.overview || 'Requested via FOBS TV App', 484, cy, W - 568, 38, 6, '500 26px sans-serif', '#cbd5e1');

      rr(84, 816, W - 168, 250, 26);
      ctx.fillStyle = 'rgba(15,23,42,0.85)'; ctx.fill();
      ctx.fillStyle = '#94a3b8'; ctx.font = '700 24px sans-serif'; ctx.fillText('REQUESTED BY', 124, 874);
      ctx.fillStyle = '#f8fafc'; ctx.font = '900 38px sans-serif'; ctx.fillText(String(info.userName || 'Viewer').slice(0, 32), 124, 926);
      ctx.fillStyle = '#fbbf24'; ctx.font = '700 24px sans-serif'; ctx.fillText('📢 Post this badge in FOBS TV Official Facebook Group', 124, 1020);
      ctx.fillStyle = '#64748b'; ctx.font = '700 24px sans-serif'; ctx.fillText('FOBS TV • fobstv.mediascopeit.tech', 84, 1264);
      return canvas.toDataURL('image/png');
    }

    function openBadgePopup411(info, onConfirmSubmit) {
      const prev = document.getElementById('fobsReqBadgeModal');
      if (prev) prev.remove();
      const modal = document.createElement('div');
      modal.id = 'fobsReqBadgeModal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(2,6,23,0.92);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:14px;overflow-y:auto;';
      modal.innerHTML = `
        <div style="width:100%;max-width:400px;background:linear-gradient(155deg,#0b1324 0%,#0f172a 60%,#0a1e30 100%);border:1.5px solid rgba(56,189,248,0.45);border-radius:20px;padding:16px;box-shadow:0 24px 60px rgba(0,0,0,0.75);color:#f8fafc;position:relative;">
          <button id="fobsCloseBadgeModal" type="button" style="position:absolute;top:12px;right:12px;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,0.18);background:rgba(15,23,42,0.8);color:#cbd5e1;font-size:15px;cursor:pointer;">✕</button>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-right:34px;margin-bottom:12px;">
            <span style="background:linear-gradient(90deg,#06b6d4,#3b82f6);color:#031525;font-weight:900;font-size:11px;padding:4px 10px;border-radius:999px;">FOBS TV • REQUEST BADGE</span>
            <span style="background:rgba(16,185,129,0.18);color:#34d399;border:1px solid rgba(16,185,129,0.45);font-weight:800;font-size:11px;padding:3px 9px;border-radius:999px;">${esc411(String(info.type || 'Movie').toUpperCase())}</span>
          </div>
          <div style="display:flex;gap:12px;background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.09);border-radius:14px;padding:12px;">
            ${info.poster ? `<img src="${esc411(info.poster)}" style="width:90px;height:132px;object-fit:cover;border-radius:10px;flex-shrink:0;" alt="">` : `<div style="width:90px;height:132px;border-radius:10px;flex-shrink:0;background:rgba(30,41,59,0.9);display:flex;align-items:center;justify-content:center;color:#38bdf8;font-size:26px;"><i class="fa-solid fa-tv"></i></div>`}
            <div style="flex:1;min-width:0;">
              <div style="font-size:16px;font-weight:800;color:#fff;line-height:1.25;">${esc411(info.title)}</div>
              <div style="font-size:11.5px;color:#38bdf8;font-weight:700;margin-top:5px;display:flex;flex-wrap:wrap;gap:6px;">
                ${info.year ? `<span>📅 ${esc411(info.year)}</span>` : ''}
                ${info.rating ? `<span style="color:#fbbf24;">⭐ ${esc411(info.rating)}</span>` : ''}
                ${info.language ? `<span>🔊 ${esc411(info.language)}</span>` : ''}
              </div>
              ${info.notes ? `<div style="font-size:11.5px;color:#cbd5e1;margin-top:7px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${esc411(info.notes)}</div>` : ''}
              <div style="font-size:11px;color:#94a3b8;margin-top:8px;">👤 By <b style="color:#f8fafc;">${esc411(info.userName || 'Viewer')}</b></div>
            </div>
          </div>
          <div style="margin-top:12px;font-size:12px;color:#cbd5e1;line-height:1.45;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);border-radius:10px;padding:9px 11px;">
            📌 <b>নিয়ম:</b> প্রথমে হাই-রেজোলিউশন ব্যাজটি গ্যালারিতে ডাউনলোড করুন। ডাউনলোড হলে নিচের ফেসবুক গ্রুপ বাটন চালু হবে — সেখানে ব্যাজটি পোস্ট করলেই রিকোয়েস্ট সাবমিট হবে।
          </div>
          <div style="display:flex;flex-direction:column;gap:9px;margin-top:13px;">
            <button id="fobsBtnDownloadBadge" type="button" style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#06b6d4,#2563eb);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)</button>
            <button id="fobsBtnPostFbGroup" type="button" disabled style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#10b981,#059669);color:#fff;font-size:13.5px;font-weight:800;cursor:not-allowed;opacity:0.42;">🔒 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন</button>
          </div>
        </div>`;
      document.body.appendChild(modal);
      const dlBtn = document.getElementById('fobsBtnDownloadBadge');
      const fbBtn = document.getElementById('fobsBtnPostFbGroup');
      document.getElementById('fobsCloseBadgeModal').onclick = () => modal.remove();
      dlBtn.onclick = async () => {
        dlBtn.disabled = true; dlBtn.textContent = '⏳ HD ব্যাজ তৈরি হচ্ছে...';
        try {
          const dataUrl = await renderHdBadge411(info);
          const cleanName = String(info.title || 'request').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'request';
          const fileName = `FOBS_Request_${cleanName}.png`;
          let nativeDone = false;
          if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function') {
            try {
              const sv = await fetch(`${getApi411()}/api/request-badge/save`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ imageData: dataUrl, fileName })
              }).then(r => r.json());
              if (sv && sv.success && sv.url) {
                window.AndroidApp.startNativeDownload(`${getApi411()}${sv.url}`, sv.fileName || fileName, 'FOBS TV Request Badge', '');
                nativeDone = true;
              }
            } catch (_) {}
          }
          if (!nativeDone) {
            const a = document.createElement('a'); a.href = dataUrl; a.download = fileName;
            document.body.appendChild(a); a.click(); a.remove();
          }
          dlBtn.textContent = '✅ ব্যাজ ডাউনলোড সম্পন্ন! (আবার ডাউনলোড)'; dlBtn.disabled = false;
          fbBtn.disabled = false; fbBtn.style.opacity = '1'; fbBtn.style.cursor = 'pointer';
          fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
          if (typeof window.showToast === 'function') window.showToast('✅ HD ব্যাজ গ্যালারিতে/ডাউনলোডে সেভ হয়েছে!');
        } catch (_) {
          dlBtn.disabled = false; dlBtn.textContent = '📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)';
        }
      };
      fbBtn.onclick = async () => {
        if (fbBtn.disabled) return;
        fbBtn.disabled = true; fbBtn.textContent = '⏳ রিকোয়েস্ট সাবমিট হচ্ছে...';
        try {
          await onConfirmSubmit();
          modal.remove();
          try { window.open(FB_GROUP_URL_411, '_blank'); } catch (_) { location.href = FB_GROUP_URL_411; }
        } catch (_) {
          fbBtn.disabled = false; fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
        }
      };
    }

    const hookSubmit411 = () => {
      if (window.submitMediaRequest && window.submitMediaRequest._fobs411) return;
      const fn = async function (e) {
        if (e && e.preventDefault) e.preventDefault();
        const titleInput = document.getElementById('reqTitleInput');
        const yearInput = document.getElementById('reqYearInput');
        const langSelect = document.getElementById('reqLangSelect');
        const notesInput = document.getElementById('reqNotesInput');
        const title = titleInput ? titleInput.value.trim() : '';
        const year = yearInput ? yearInput.value.trim() : '';
        const language = langSelect ? langSelect.value : 'Hindi Dubbed';
        const notes = notesInput ? notesInput.value.trim() : '';
        if (!title) {
          if (typeof window.showToast === 'function') window.showToast('⚠️ অনুগ্রহ করে মুভি বা সিরিজের নাম লিখুন');
          if (titleInput) titleInput.focus();
          return;
        }
        const activePill = document.querySelector('#reqTypeSelector .req-type-pill.active, .req-type-pill.active');
        const reqType = (activePill && (activePill.dataset.type || activePill.textContent.trim())) || 'Movie';
        const isLiveTv = String(reqType).toLowerCase().includes('live');
        const tmdb = readSelectedTmdbFromDom411();
        if (!isLiveTv && !tmdb) {
          if (typeof window.showToast === 'function') window.showToast('⚠️ অনুগ্রহ করে তালিকা থেকে TMDB-এর সঠিক মুভি/সিরিজ/অ্যানিমে সিলেক্ট করুন');
          if (titleInput) titleInput.focus();
          return;
        }
        const meta = getUserMeta411();
        const payload = {
          title, year, type: reqType, language, notes,
          tmdbId: tmdb?.tmdbId || '', poster: tmdb?.poster || '', backdrop: tmdb?.backdrop || '',
          rating: tmdb?.rating || '', overview: tmdb?.overview || '',
          userId: meta.userId, googleId: meta.googleId, deviceId: meta.deviceId,
          userName: meta.userName, userEmail: meta.userEmail
        };
        openBadgePopup411(payload, async () => {
          const res = await fetch(`${getApi411()}/api/requests`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json().catch(() => null);
          if (data && data.request && data.request.id) {
            const ids = JSON.parse(localStorage.getItem('fobs_submitted_requests') || '[]');
            if (!ids.includes(data.request.id)) { ids.unshift(data.request.id); localStorage.setItem('fobs_submitted_requests', JSON.stringify(ids.slice(0, 50))); }
            const cache = JSON.parse(localStorage.getItem('fobs_submitted_requests_cache') || '[]');
            cache.unshift(data.request); localStorage.setItem('fobs_submitted_requests_cache', JSON.stringify(cache.slice(0, 50)));
          }
          if (titleInput) titleInput.value = '';
          if (yearInput) yearInput.value = '';
          if (notesInput) notesInput.value = '';
          const chip = document.getElementById('fobsReqTmdbSelectedCard');
          if (chip) chip.remove();
          window._fobsSelectedTmdb3929 = null;
          if (typeof window.showToast === 'function') window.showToast('🎉 রিকোয়েস্ট জমা হয়েছে! ফেসবুক গ্রুপে ব্যাজটি পোস্ট করুন।');
        });
      };
      fn._fobs411 = true; fn._fobs3929 = true; fn._fobs356 = true;
      window.submitMediaRequest = fn;
      const btn = document.getElementById('btnSubmitRequest');
      if (btn && !btn._fobs411Bound) {
        btn._fobs411Bound = true;
        btn.onclick = (ev) => window.submitMediaRequest(ev);
      }
    };
    setInterval(hookSubmit411, 1500);
    setTimeout(hookSubmit411, 400);

    // Check 24h FB Post Warning from /api/requests/my-updates
    setTimeout(async () => {
      try {
        const meta = getUserMeta411();
        const reqIds = localStorage.getItem('fobs_submitted_requests') || '[]';
        const q = new URLSearchParams();
        if (meta.userId) q.append('userId', meta.userId);
        if (meta.googleId) q.append('googleId', meta.googleId);
        if (meta.deviceId) q.append('deviceId', meta.deviceId);
        if (meta.userEmail) q.append('userEmail', meta.userEmail);
        if (meta.userName) q.append('userName', meta.userName);
        if (reqIds && reqIds !== '[]') q.append('requestIds', reqIds);
        const res = await fetch(`${getApi411()}/api/requests/my-updates?${q.toString()}&_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json());
        const updates = Array.isArray(res?.updates) ? res.updates : [];
        const warn = updates.find(u => String(u.status || '').toLowerCase() === 'pending' && u.fbWarningPending === true);
        if (!warn) return;
        const hrsLeft = warn.fbRejectDeadline ? Math.max(1, Math.ceil((Number(warn.fbRejectDeadline) - Date.now()) / 3600000)) : 24;
        const ackWarn = () => fetch(`${getApi411()}/api/requests/${encodeURIComponent(warn.id)}/ack`, { method: 'POST' }).catch(() => {});
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0;z-index:100030;background:rgba(2,6,23,0.88);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
        box.innerHTML = `
          <div style="width:100%;max-width:360px;background:#0f172a;border:1.5px solid #f59e0b;border-radius:18px;padding:18px;color:#f8fafc;box-shadow:0 20px 50px rgba(0,0,0,0.7);">
            <div style="font-size:11px;font-weight:900;color:#fbbf24;letter-spacing:0.6px;">⚠️ 24H FACEBOOK POST WARNING</div>
            <div style="font-size:16px;font-weight:800;margin-top:6px;">ফেসবুক গ্রুপে রিকোয়েস্ট পোস্ট করুন!</div>
            <div style="font-size:13px;color:#cbd5e1;margin-top:8px;line-height:1.5;"><b>${esc411(warn.title)}</b> (${esc411(warn.type || 'Movie')}) — আপনি অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করেননি। আগামী <b style="color:#fbbf24;">${hrsLeft} ঘন্টার</b> মধ্যে পোস্ট না করলে রিকোয়েস্টটি বাতিল হয়ে যাবে।</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px;">
              <button id="fobsWarnFbBtn411" style="padding:11px;border:none;border-radius:10px;background:linear-gradient(90deg,#10b981,#059669);color:#fff;font-weight:800;font-size:13px;cursor:pointer;">এখানে ক্লিক করে ফেসবুকে পোস্ট করুন</button>
              <button id="fobsWarnClose411" style="padding:9px;border:1px solid rgba(255,255,255,0.18);border-radius:10px;background:transparent;color:#94a3b8;font-weight:700;font-size:12px;cursor:pointer;">পরে করবো</button>
            </div>
          </div>`;
        document.body.appendChild(box);
        document.getElementById('fobsWarnFbBtn411').onclick = () => {
          ackWarn(); box.remove();
          try { window.open(FB_GROUP_URL_411, '_blank'); } catch (_) { location.href = FB_GROUP_URL_411; }
        };
        document.getElementById('fobsWarnClose411').onclick = () => { ackWarn(); box.remove(); };
      } catch (_) {}
    }, 3400);
  }
})();
