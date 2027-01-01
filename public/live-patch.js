// FOBS TV Live OTA Patch v4.2.1 - Add All Countries dropdown filter inside Live TV channel list
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.2.1';
  if (window._fobsForceReloginVer === '4.2.1') return;
  window._fobsForceReloginVer = '4.2.1';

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

    if (typeof window.findPairedMedia === 'function' && !window.findPairedMedia._fobsTitleOnly417) {
      const cleanPairingTitle417 = (rawTitle) => String(rawTitle || '')
        .replace(/\[[^\]]*(?:hindi|bangla|bengali|urdu|orig|original|korean|english|tamil|telugu|japanese|chinese|dub|dubbed|dual|cam|hdtc|hdcam|hdrip|web-dl|webdl|bluray|brrip|4k|uhd|fhd|hd|sd|\d{3,4}p|v\d+|\bhi\b|\ben\b|\bbn\b)[^\]]*\]/gi, ' ')
        .replace(/\([^)]*(?:hindi|bangla|bengali|urdu|orig|original|korean|english|tamil|telugu|japanese|chinese|dub|dubbed|dual|cam|hdtc|hdcam|hdrip|web-dl|webdl|bluray|brrip|4k|uhd|fhd|hd|sd|\d{3,4}p|\bv\d+\b|\b(19|20)\d{2}\b)[^)]*\)/gi, ' ')
        .replace(/\b(season\s*\d+|s\d+(?:\s*-\s*s?\d+)?|v\d+)\b/gi, ' ')
        .replace(/[:\-–—.,'"`!?()\[\]]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim().toLowerCase()
        .replace(/^the\s+/i, '');
      window.findPairedMedia = function (media, targetLang) {
        if (!media || !media.title) return null;
        const tl = String(targetLang || '').toLowerCase();
        const targetVariant = /bangla|bengali/i.test(tl) ? 'bangla' : (/urdu/i.test(tl) ? 'urdu' : (/hindi/i.test(tl) ? 'hindi' : (/english/i.test(tl) ? 'english' : 'original')));
        const cleanCurTitle = cleanPairingTitle417(media.title);
        if (!cleanCurTitle) return null;
        const st = window.appState || {};
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || /^mb-s-|^rtally-s-|^kdm-s-/i.test(String(media.id || ''));
        const catalogList = isSeries ? (st.content?.series || []) : (st.content?.movies || []);
        const matches = catalogList.filter(item => {
          if (!item || item.id === media.id) return false;
          if (typeof window.getMediaAudioVariant === 'function' && window.getMediaAudioVariant(item) !== targetVariant) return false;
          return cleanPairingTitle417(item.title) === cleanCurTitle;
        });
        if (matches.length === 0) return null;
        matches.sort((a, b) => {
          const score = (x) => {
            const id = String(x.id || ''), u = String(x.streamUrl || '');
            if (id.startsWith('mb-') || u.includes('/api/moviebox/stream')) return 3;
            if (id.startsWith('rtally-') || u.includes('/api/rtally/stream')) return 2;
            if (id.startsWith('hdhub-') || u.includes('/api/hdhub4u/stream')) return 1;
            return 0;
          };
          const sd = score(b) - score(a);
          return sd !== 0 ? sd : (Number(b.views) || 0) - (Number(a.views) || 0);
        });
        return matches[0];
      };
      window.findPairedMedia._fobsTitleOnly417 = true;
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

    if (typeof window.openLanguageSheet === 'function' && !window.openLanguageSheet._fobsDynSheet416) {
      const origOpenLang416 = window.openLanguageSheet;
      window.openLanguageSheet = function () {
        try {
          const media = window.appState?.currentMedia;
          if (media && typeof window.renderAudioTrackOptions === 'function') {
            window.renderAudioTrackOptions(media);
          }
        } catch (_) {}
        return origOpenLang416.apply(this, arguments);
      };
      window.openLanguageSheet._fobsDynSheet416 = true;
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

  // 5. OTA v4.1.5: Studio HD Request Badge + Mandatory TMDB + Instant My Requests Refresh
  if (window._fobsReqBadgeOtaVer !== '4.1.5') {
    window._fobsReqBadgeOtaVer = '4.1.5';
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

      const rr = (x, y, w, h, r) => {
        ctx.beginPath(); ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
      };
      const drawStar = (cx, cy, oR, iR, col) => {
        ctx.save(); ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (Math.PI / 5) * i - Math.PI / 2, rad = i % 2 === 0 ? oR : iR;
          const sx = cx + Math.cos(a) * rad, sy = cy + Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
      };
      const drawCover = (im, dx, dy, dw, dh) => {
        const iw = im.naturalWidth || im.width || dw, ih = im.naturalHeight || im.height || dh;
        const sc = Math.max(dw / iw, dh / ih), sw = dw / sc, sh = dh / sc;
        ctx.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, dy, dw, dh);
      };

      let posterImg = null;
      const rawPoster = String(info.poster || '').replace(/\/t\/p\/w(?:92|154|185|342)\//, '/t/p/w500/');
      if (rawPoster && /^https:\/\/image\.tmdb\.org\//i.test(rawPoster)) {
        try {
          posterImg = await new Promise((res, rej) => {
            const im = new Image(); im.crossOrigin = 'anonymous';
            im.onload = () => res(im); im.onerror = rej;
            im.src = `${getApi411()}/api/poster-proxy?url=${encodeURIComponent(rawPoster)}`;
          });
        } catch (_) { posterImg = null; }
      }

      if (posterImg) {
        ctx.save();
        try { ctx.filter = 'blur(34px) brightness(0.32) saturate(1.3)'; } catch (_) {}
        drawCover(posterImg, -60, -60, W + 120, H + 120);
        ctx.restore();
      }
      const og = ctx.createLinearGradient(0, 0, 0, H);
      og.addColorStop(0, posterImg ? 'rgba(6,11,24,0.58)' : '#070d1d');
      og.addColorStop(0.5, posterImg ? 'rgba(10,18,36,0.82)' : '#0c162d');
      og.addColorStop(1, 'rgba(4,8,18,0.97)');
      ctx.fillStyle = og; ctx.fillRect(0, 0, W, H);

      rr(36, 36, W - 72, H - 72, 40);
      ctx.fillStyle = 'rgba(9,15,30,0.45)'; ctx.fill();
      const bgGrad = ctx.createLinearGradient(36, 36, W - 36, H - 36);
      bgGrad.addColorStop(0, 'rgba(56,189,248,0.75)'); bgGrad.addColorStop(0.5, 'rgba(16,185,129,0.45)'); bgGrad.addColorStop(1, 'rgba(59,130,246,0.75)');
      ctx.strokeStyle = bgGrad; ctx.lineWidth = 4; ctx.stroke();

      rr(78, 78, 250, 62, 31);
      const pg = ctx.createLinearGradient(78, 78, 328, 140);
      pg.addColorStop(0, '#06b6d4'); pg.addColorStop(1, '#2563eb');
      ctx.fillStyle = pg; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '900 28px sans-serif'; ctx.fillText('FOBS TV', 136, 119);
      ctx.fillStyle = '#94a3b8'; ctx.font = '700 22px sans-serif'; ctx.fillText('CONTENT REQUEST', 350, 117);

      const typeText = String(info.type || 'Movie').toUpperCase();
      const typeAccent = typeText.includes('LIVE') ? '#f59e0b' : (typeText.includes('SERIES') ? '#10b981' : (typeText.includes('ANIME') ? '#a855f7' : '#38bdf8'));
      ctx.font = '800 24px sans-serif';
      const tw = Math.max(168, ctx.measureText(typeText).width + 56);
      rr(W - 78 - tw, 78, tw, 62, 31);
      ctx.fillStyle = 'rgba(15,23,42,0.82)'; ctx.fill();
      ctx.strokeStyle = typeAccent; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = typeAccent; ctx.fillText(typeText, W - 78 - tw + 28, 118);

      const pX = 78, pY = 184, pW = 390, pH = 585;
      if (posterImg) {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.72)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14;
        rr(pX, pY, pW, pH, 28); ctx.fillStyle = '#0f172a'; ctx.fill(); ctx.restore();
        ctx.save(); rr(pX, pY, pW, pH, 28); ctx.clip(); drawCover(posterImg, pX, pY, pW, pH); ctx.restore();
        rr(pX, pY, pW, pH, 28); ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 3; ctx.stroke();
      } else {
        rr(pX, pY, pW, pH, 28); ctx.fillStyle = 'rgba(15,23,42,0.92)'; ctx.fill();
        ctx.strokeStyle = typeAccent; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = typeAccent; ctx.font = '900 42px sans-serif'; ctx.fillText(typeText, pX + 54, pY + 305);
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
        if (line && cnt < maxL) {
          while (ctx.measureText(line).width > maxW && line.length > 6) line = line.slice(0, -4) + '...';
          ctx.fillText(line, x, cy); cy += lh;
        }
        return cy;
      };
      const infoX = 508, infoMaxW = W - infoX - 78;
      let cy = wrap(info.title || 'Untitled', infoX, 240, infoMaxW, 58, 4, '900 48px sans-serif', '#ffffff');
      cy += 14;
      let chipX = infoX;
      const chipY = cy, drawChip = (lbl, bgc, tc, star) => {
        ctx.font = '800 23px sans-serif';
        const padL = star ? 48 : 22, cw = ctx.measureText(lbl).width + padL + 22;
        if (chipX + cw > W - 78) return;
        rr(chipX, chipY, cw, 48, 24); ctx.fillStyle = bgc; ctx.fill();
        if (star) drawStar(chipX + 25, chipY + 23, 12, 5.5, '#fbbf24');
        ctx.fillStyle = tc; ctx.fillText(lbl, chipX + padL, chipY + 32);
        chipX += cw + 12;
      };
      if (info.year) drawChip(String(info.year), 'rgba(56,189,248,0.18)', '#38bdf8', false);
      if (info.rating) drawChip(`${info.rating} / 10`, 'rgba(245,158,11,0.2)', '#fbbf24', true);
      cy += 72;
      if (info.language) {
        ctx.font = '700 25px sans-serif';
        const lw = Math.min(infoMaxW, ctx.measureText(`Audio: ${info.language}`).width + 44);
        rr(infoX, cy, lw, 46, 23); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
        ctx.fillStyle = '#e2e8f0'; ctx.fillText(`Audio: ${info.language}`, infoX + 22, cy + 31);
        cy += 64;
      }
      if (info.tmdbId) {
        ctx.font = '800 22px sans-serif'; ctx.fillStyle = '#34d399';
        ctx.fillText(`TMDB VERIFIED  •  #${info.tmdbId}`, infoX, cy + 12); cy += 46;
      }
      wrap(info.notes || info.overview || 'Requested via FOBS TV Official App', infoX, cy + 14, infoMaxW, 38, 6, '500 25px sans-serif', '#cbd5e1');

      rr(78, 836, W - 156, 300, 30);
      ctx.fillStyle = 'rgba(15,23,42,0.86)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.stroke();

      const uName = String(info.userName || 'FOBS TV Viewer').trim();
      ctx.beginPath(); ctx.arc(154, 922, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#06b6d4'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '900 36px sans-serif'; ctx.fillText((uName[0] || 'F').toUpperCase(), 141, 935);
      ctx.fillStyle = '#94a3b8'; ctx.font = '700 22px sans-serif'; ctx.fillText('REQUESTED BY', 218, 902);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 36px sans-serif'; ctx.fillText(uName.slice(0, 26), 218, 948);

      const dStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      ctx.font = '700 22px sans-serif'; const dw = ctx.measureText(dStr).width + 36;
      rr(W - 118 - dw, 892, dw, 46, 23); ctx.fillStyle = 'rgba(56,189,248,0.14)'; ctx.fill();
      ctx.fillStyle = '#38bdf8'; ctx.fillText(dStr, W - 118 - dw + 18, 922);

      ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(118, 996); ctx.lineTo(W - 118, 996); ctx.stroke();
      ctx.fillStyle = '#fbbf24'; ctx.font = '800 26px sans-serif'; ctx.fillText('OFFICIAL FACEBOOK GROUP REQUEST', 118, 1052);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '600 24px sans-serif'; ctx.fillText('Please review and upload this requested title on FOBS TV.', 118, 1096);

      ctx.fillStyle = '#64748b'; ctx.font = '700 24px sans-serif';
      const fTxt = 'FOBS TV OFFICIAL APP   •   fobstv.mediascopeit.tech';
      ctx.fillText(fTxt, (W - ctx.measureText(fTxt).width) / 2, 1250);
      return canvas.toDataURL('image/png');
    }

    function openBadgePopup411(info, onConfirmSubmit) {
      const prev = document.getElementById('fobsReqBadgeModal');
      if (prev) prev.remove();
      const modal = document.createElement('div');
      modal.id = 'fobsReqBadgeModal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(2,6,23,0.94);backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto;';
      modal.innerHTML = `
        <div style="width:100%;max-width:410px;background:linear-gradient(155deg,#0b1324 0%,#0f172a 60%,#0a1e30 100%);border:1.5px solid rgba(56,189,248,0.45);border-radius:22px;padding:15px;box-shadow:0 24px 60px rgba(0,0,0,0.8);color:#f8fafc;position:relative;">
          <button id="fobsCloseBadgeModal" type="button" style="position:absolute;top:10px;right:10px;z-index:3;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,0.2);background:rgba(15,23,42,0.85);color:#cbd5e1;font-size:15px;cursor:pointer;">✕</button>
          <div style="font-size:13px;font-weight:800;color:#38bdf8;margin-bottom:10px;padding-right:34px;">✨ আপনার HD রিকোয়েস্ট ব্যাজ প্রিভিউ</div>
          <div id="fobsBadgePreviewWrap" style="width:100%;min-height:240px;background:rgba(15,23,42,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:14px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
            <div style="color:#94a3b8;font-size:12.5px;padding:30px 14px;text-align:center;">⏳ HD ব্যাজ তৈরি হচ্ছে...</div>
          </div>
          <div style="margin-top:10px;font-size:11.5px;color:#cbd5e1;line-height:1.45;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);border-radius:10px;padding:8px 10px;">
            📌 <b>নিয়ম:</b> প্রথমে ব্যাজটি ডাউনলোড করুন। ডাউনলোড হলে নিচের ফেসবুক গ্রুপ বাটন চালু হবে — সেখানে ব্যাজটি পোস্ট করলেই রিকোয়েস্ট সাবমিট হবে।
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:11px;">
            <button id="fobsBtnDownloadBadge" type="button" style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#06b6d4,#2563eb);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)</button>
            <button id="fobsBtnExtFallback" type="button" style="display:none;width:100%;padding:9px 12px;border:1px solid rgba(56,189,248,0.35);border-radius:10px;background:rgba(56,189,248,0.1);color:#38bdf8;font-size:12px;font-weight:700;cursor:pointer;">📂 গ্যালারিতে না পেলে ব্রাউজার দিয়ে ডাউনলোড করুন</button>
            <button id="fobsBtnPostFbGroup" type="button" disabled style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#10b981,#059669);color:#fff;font-size:13.5px;font-weight:800;cursor:not-allowed;opacity:0.42;">🔒 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন</button>
          </div>
        </div>`;
      document.body.appendChild(modal);
      const dlBtn = document.getElementById('fobsBtnDownloadBadge');
      const extBtn = document.getElementById('fobsBtnExtFallback');
      const fbBtn = document.getElementById('fobsBtnPostFbGroup');
      const previewWrap = document.getElementById('fobsBadgePreviewWrap');
      document.getElementById('fobsCloseBadgeModal').onclick = () => modal.remove();

      let cachedUrl = '';
      const renderP = renderHdBadge411(info).then((u) => {
        cachedUrl = u;
        if (previewWrap) previewWrap.innerHTML = `<img src="${u}" style="width:100%;max-height:370px;object-fit:contain;display:block;border-radius:12px;" alt="Badge">`;
        return u;
      }).catch(() => '');

      dlBtn.onclick = async () => {
        dlBtn.disabled = true; dlBtn.textContent = '⏳ ডাউনলোড হচ্ছে...';
        try {
          const dataUrl = cachedUrl || (await renderP) || (await renderHdBadge411(info));
          const cleanName = String(info.title || 'request').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'request';
          const fileName = `FOBS_Request_${cleanName}.png`;
          let dlHttpUrl = '';
          try {
            const sv = await fetch(`${getApi411()}/api/request-badge/save`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ imageData: dataUrl, fileName })
            }).then(r => r.json());
            if (sv && sv.success && (sv.downloadUrl || sv.url)) {
              dlHttpUrl = `${getApi411()}${sv.downloadUrl || sv.url}`;
            }
          } catch (_) {}

          if (window.AndroidApp && dlHttpUrl) {
            if (typeof window.AndroidApp.openExternalUrl === 'function') {
              window.AndroidApp.openExternalUrl(dlHttpUrl);
            } else if (typeof window.AndroidApp.openBrowser === 'function') {
              window.AndroidApp.openBrowser(dlHttpUrl);
            } else {
              const a = document.createElement('a');
              a.href = dlHttpUrl; a.download = fileName; a.style.display = 'none';
              document.body.appendChild(a); a.click(); a.remove();
            }
          } else {
            const a = document.createElement('a');
            a.href = dlHttpUrl || dataUrl;
            a.download = fileName;
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            a.remove();
          }

          if (dlHttpUrl && extBtn) {
            extBtn.style.display = 'block';
            extBtn.onclick = () => {
              if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') window.AndroidApp.openExternalUrl(dlHttpUrl);
              else window.open(dlHttpUrl, '_blank');
            };
          }

          dlBtn.textContent = '✅ ব্যাজ ডাউনলোড সম্পন্ন! (আবার ডাউনলোড)'; dlBtn.disabled = false;
          fbBtn.disabled = false; fbBtn.style.opacity = '1'; fbBtn.style.cursor = 'pointer';
          fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
          if (typeof window.showToast === 'function') window.showToast('✅ HD ব্যাজ গ্যালারিতে/ডাউনলোডে সেভ হচ্ছে!');
        } catch (_) {
          dlBtn.disabled = false; dlBtn.textContent = '📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)';
          if (typeof window.showToast === 'function') window.showToast('⚠️ ব্যাজ ডাউনলোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন');
        }
      };
      fbBtn.onclick = async () => {
        if (fbBtn.disabled) return;
        fbBtn.disabled = true; fbBtn.textContent = '⏳ রিকোয়েস্ট সাবমিট হচ্ছে...';
        try {
          await onConfirmSubmit();
          modal.remove();
          if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
            window.AndroidApp.openExternalUrl(FB_GROUP_URL_411);
          } else {
            try { window.open(FB_GROUP_URL_411, '_blank'); } catch (_) { location.href = FB_GROUP_URL_411; }
          }
        } catch (_) {
          fbBtn.disabled = false; fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
        }
      };
    }

    const hookSubmit411 = () => {
      if (window.submitMediaRequest && window.submitMediaRequest._fobs415) return;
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
          if (typeof window.loadMyRequestsHistory === 'function') {
            try { await window.loadMyRequestsHistory(); } catch (_) {}
          }
          const listEl = document.getElementById('myRequestsListContainer');
          if (listEl && listEl.scrollIntoView) listEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          if (typeof window.showToast === 'function') window.showToast('🎉 রিকোয়েস্ট জমা হয়েছে! ফেসবুক গ্রুপে ব্যাজটি পোস্ট করুন।');
        });
      };
      fn._fobs415 = true; fn._fobs414 = true; fn._fobs411 = true; fn._fobs3929 = true; fn._fobs356 = true;
      window.submitMediaRequest = fn;
      const btn = document.getElementById('btnSubmitRequest');
      if (btn && !btn._fobs415Bound) {
        btn._fobs415Bound = true;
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
        const ackWarn = () => fetch(`${getApi411()}/api/requests/${encodeURIComponent(warn.id)}/ack`, { method: 'POST' }).catch(() => {});
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0;z-index:100030;background:rgba(2,6,23,0.88);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
        box.innerHTML = `
          <div style="width:100%;max-width:360px;background:#0f172a;border:1.5px solid #f59e0b;border-radius:18px;padding:18px;color:#f8fafc;box-shadow:0 20px 50px rgba(0,0,0,0.7);">
            <div style="font-size:11px;font-weight:900;color:#fbbf24;letter-spacing:0.6px;">⚠️ FACEBOOK POST WARNING</div>
            <div style="font-size:16px;font-weight:800;margin-top:6px;">ফেসবুক গ্রুপে রিকোয়েস্ট পোস্ট করুন!</div>
            <div style="font-size:13px;color:#cbd5e1;margin-top:8px;line-height:1.5;"><b>${esc411(warn.title)}</b> (${esc411(warn.type || 'Movie')}) — আপনি অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করেননি। অনুগ্রহ করে ২৪ ঘন্টার মধ্যে গ্রুপে পোস্ট করুন, নাহলে রিকোয়েস্টটি বাতিল (Reject) করা হবে।</div>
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

  // 6. OTA v4.1.10: Direct KDramasMaza download URL rewrite (catches confirmBatchDownload fallback + native bridge + existing queue)
  if (!window._fobsKdmDlFix4110) {
    window._fobsKdmDlFix4110 = true;
    const rewriteKdmDlUrl = (rawUrl, title, options = {}) => {
      const s = String(rawUrl || '');
      const opt = (options && options.options) || options || {};
      const mid = String(options?.mediaId || opt.mediaId || options?.subjectId || opt.subjectId || window.appState?.currentMedia?.id || '');
      const m = s.match(/\/api\/kdramasmaza\/(?:stream|download)\/([^/?#]+)(?:\?([^#]*))?/i);
      let slug = m ? m[1] : '';
      if (!slug && mid.startsWith('kdm-') && (!s || /\/api\/(moviebox\/stream|download)\?id=&/i.test(s) || /\/api\/(moviebox\/stream|download)\b/i.test(s))) {
        slug = mid.replace(/^kdm-[ms]-/i, '');
      }
      if (!slug) return rawUrl;
      const sp = new URLSearchParams((m && m[2]) || (s.includes('?') ? s.split('?')[1] : ''));
      const se = sp.get('se') || options?.season || opt.season || '1';
      const ep = sp.get('ep') || options?.episode || opt.episode || '1';
      const q = sp.get('q') || opt.resolution || parseInt(String(options?.quality || opt.quality || '720'), 10) || '720';
      const safeTitle = encodeURIComponent(String(title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
      return `https://fobstv.mediascopeit.tech/api/kdramasmaza/download/${encodeURIComponent(slug)}?se=${se}&ep=${ep}&q=${q}&title=${safeTitle}`;
    };
    try {
      const rawDl = localStorage.getItem('fobs_downloads');
      if (rawDl) {
        const list = JSON.parse(rawDl);
        let changed = false;
        if (Array.isArray(list)) {
          list.forEach(item => {
            if (item && String(item.mediaId || item.options?.mediaId || '').startsWith('kdm-')) {
              const fixed = rewriteKdmDlUrl(item.url, item.title, item);
              if (fixed && fixed !== item.url) { item.url = fixed; changed = true; }
            }
          });
          if (changed) localStorage.setItem('fobs_downloads', JSON.stringify(list));
        }
      }
    } catch (_) {}
    const patchKdmDl = () => {
      if (typeof window.downloadEpisode === 'function' && !window.downloadEpisode._fobsKdm4110) {
        const origDl = window.downloadEpisode;
        window.downloadEpisode = function (url, title, poster, quality, mediaId, options = {}) {
          const nextUrl = rewriteKdmDlUrl(url, title, { ...options, mediaId: mediaId || options?.mediaId, quality });
          return origDl.call(this, nextUrl, title, poster, quality, mediaId, options);
        };
        window.downloadEpisode._fobsKdm4110 = true;
      }
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.enqueue === 'function' && !window.fobsDownloadQueue._fobsKdm4110) {
        const origEnq = window.fobsDownloadQueue.enqueue.bind(window.fobsDownloadQueue);
        window.fobsDownloadQueue.enqueue = function (task) {
          if (task) task.url = rewriteKdmDlUrl(task.url, task.title, task);
          return origEnq(task);
        };
        window.fobsDownloadQueue._fobsKdm4110 = true;
      }
      if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function' && !window.AndroidApp.startNativeDownload._fobsKdm4110) {
        const origNativeDl = window.AndroidApp.startNativeDownload.bind(window.AndroidApp);
        const wrappedNative = function (downloadId, url, title, poster, quality, season, episode, isSeries, bnSubUrl, enSubUrl, itemJson) {
          let nextUrl = url;
          try {
            const parsedItem = itemJson ? JSON.parse(itemJson) : {};
            const fixed = rewriteKdmDlUrl(url, title, { ...parsedItem, quality, season, episode });
            if (fixed && fixed !== url) {
              nextUrl = fixed;
              parsedItem.url = fixed;
              itemJson = JSON.stringify(parsedItem);
            }
          } catch (_) {}
          return origNativeDl(downloadId, nextUrl, title, poster, quality, season, episode, isSeries, bnSubUrl, enSubUrl, itemJson);
        };
        wrappedNative._fobsKdm4110 = true;
        window.AndroidApp.startNativeDownload = wrappedNative;
      }
    };
    setTimeout(patchKdmDl, 300);
    setTimeout(patchKdmDl, 1500);
    setTimeout(patchKdmDl, 3500);
  }

  // 7. OTA v4.1.13: Stop infinite Ratings & Reviews loading spinner on Live TV channels
  if (!window._fobsLiveTvReviewFix4113) {
    window._fobsLiveTvReviewFix4113 = true;
    const clearLiveTvReviewsSpinner = () => {
      if (window.appState?.currentMedia?.type !== 'liveTv') return;
      const listEl = document.getElementById('rrFeedList');
      if (listEl) {
        listEl.innerHTML = '<div class="rr-empty-state"><i class="fa-solid fa-tv" style="font-size:24px;color:#64748b;"></i><span>Ratings &amp; reviews are available for Movies &amp; Series.</span></div>';
      }
      const writeBtn = document.getElementById('rrWriteBtn');
      if (writeBtn) writeBtn.style.display = 'none';
    };
    const hookLiveReviews = () => {
      if (typeof window.resetMediaReviews === 'function' && !window.resetMediaReviews._fobsLiveFix4113) {
        const origReset = window.resetMediaReviews;
        window.resetMediaReviews = function () {
          const r = origReset.apply(this, arguments);
          clearLiveTvReviewsSpinner();
          return r;
        };
        window.resetMediaReviews._fobsLiveFix4113 = true;
      }
      if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsLiveReviewFix4113) {
        const origOpen = window.openPlayer;
        window.openPlayer = function (media) {
          const r = origOpen.apply(this, arguments);
          if (media && media.type === 'liveTv') setTimeout(clearLiveTvReviewsSpinner, 30);
          return r;
        };
        window.openPlayer._fobsLiveReviewFix4113 = true;
      }
      clearLiveTvReviewsSpinner();
    };
    setTimeout(hookLiveReviews, 300);
    setTimeout(hookLiveReviews, 1600);
  }

  // 8. OTA v4.1.15: SpeedoStream MP4 Download URL Rewrite & Real Size Info
  if (!window._fobsSpeedoDlFix4115) {
    window._fobsSpeedoDlFix4115 = true;
    const findSpeedoStreamId = (rawUrl, options = {}) => {
      const opt = (options && options.options) || options || {};
      const mid = String(options?.mediaId || opt.mediaId || window.appState?.currentMedia?.id || '');
      const candidates = [
        String(rawUrl || ''),
        String(opt.streamUrl || ''),
        String(window.appState?.currentEpisode?.streamUrl || ''),
        String(window.appState?.currentMedia?.streamUrl || ''),
        String(window.appState?.currentMedia?.seasons?.[0]?.episodes?.[0]?.streamUrl || ''),
        String(window.appState?.currentMedia?.servers?.[0]?.url || '')
      ];
      if (!candidates.some(c => c.includes('/api/speedo/')) && !mid.startsWith('speedo-')) return '';
      for (const c of candidates) {
        const m = c.match(/\/api\/speedo\/(?:download\/)?([a-zA-Z0-9]{8,24})/i);
        if (m && m[1] && !/^(?:playlist|seg|info)$/i.test(m[1])) return m[1];
      }
      return '';
    };
    const rewriteSpeedoUrl = (rawUrl, title, options = {}) => {
      const s = String(rawUrl || '');
      const opt = (options && options.options) || options || {};
      const spId = findSpeedoStreamId(rawUrl, options);
      if (!spId) return rawUrl;
      const sp = new URLSearchParams(s.includes('?') ? s.split('?')[1] : '');
      const q = sp.get('q') || opt.resolution || parseInt(String(options?.quality || opt.quality || '720'), 10) || '720';
      const safeTitle = encodeURIComponent(String(title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
      return `https://fobstv.mediascopeit.tech/api/speedo/download/${encodeURIComponent(spId)}?q=${q}&title=${safeTitle}`;
    };
    try {
      const rawDl = localStorage.getItem('fobs_downloads');
      if (rawDl) {
        const list = JSON.parse(rawDl);
        let changed = false;
        if (Array.isArray(list)) {
          list.forEach(item => {
            if (item && String(item.url || '').includes('/api/speedo/download/') && !/\/api\/speedo\/download\/[a-zA-Z0-9]{8,24}/i.test(String(item.url || ''))) {
              const allSeries = (window.appState?.content?.series || []).concat(window.appState?.content?.movies || []);
              const mObj = allSeries.find(x => x && x.id === item.mediaId);
              const spUrl = mObj?.streamUrl || mObj?.seasons?.[0]?.episodes?.[0]?.streamUrl || '';
              const spM = String(spUrl).match(/\/api\/speedo\/([a-zA-Z0-9]{8,24})/i);
              if (spM && spM[1]) {
                item.url = String(item.url).replace(/\/api\/speedo\/download\/[^/?#]+/i, `/api/speedo/download/${spM[1]}`);
                changed = true;
              }
            }
          });
          if (changed) localStorage.setItem('fobs_downloads', JSON.stringify(list));
        }
      }
    } catch (_) {}
    const hookSpeedoDl = () => {
      if (typeof window.downloadEpisode === 'function' && !window.downloadEpisode._fobsSpeedo4115) {
        const origDl = window.downloadEpisode;
        window.downloadEpisode = function (url, title, poster, quality, mediaId, options = {}) {
          const nextUrl = rewriteSpeedoUrl(url, title, { ...options, mediaId: mediaId || options?.mediaId, quality });
          return origDl.call(this, nextUrl, title, poster, quality, mediaId, options);
        };
        window.downloadEpisode._fobsSpeedo4115 = true;
      }
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.enqueue === 'function' && !window.fobsDownloadQueue._fobsSpeedo4115) {
        const origEnq = window.fobsDownloadQueue.enqueue.bind(window.fobsDownloadQueue);
        window.fobsDownloadQueue.enqueue = function (task) {
          if (task) task.url = rewriteSpeedoUrl(task.url, task.title, task);
          return origEnq(task);
        };
        window.fobsDownloadQueue._fobsSpeedo4115 = true;
      }
      if (typeof window.triggerDownload === 'function' && !window.triggerDownload._fobsSpeedo4115) {
        const origTrig = window.triggerDownload;
        window.triggerDownload = function () {
          const res = origTrig.apply(this, arguments);
          try {
            const media = window.appState?.currentMedia;
            const spId = findSpeedoStreamId(media?.streamUrl || '', { mediaId: media?.id });
            if (media && spId && !media._speedoInfoLoaded) {
              media._speedoInfoLoaded = true;
              fetch(`https://fobstv.mediascopeit.tech/api/speedo/info/${encodeURIComponent(spId)}`)
                .then(r => r.json())
                .then(d => {
                  if (d && d.success && Array.isArray(d.qualities) && d.qualities.length > 0) {
                    media._episodesInfo = [{ episode: 1, isMovie: media.type !== 'series', qualities: d.qualities }];
                    if (typeof window.renderBatchEpisodesList === 'function' && window.appState?._batchDownload) {
                      window.renderBatchEpisodesList(window.appState._batchDownload.season || 1);
                    }
                  }
                }).catch(() => {});
            }
          } catch (_) {}
          return res;
        };
        window.triggerDownload._fobsSpeedo4115 = true;
      }
    };
    setTimeout(hookSpeedoDl, 350);
    setTimeout(hookSpeedoDl, 1700);
  }

  // 9. OTA v4.1.16: GDFlix / Joya9Links Direct Download URL Rewrite
  if (!window._fobsGdflixDlFix4116) {
    window._fobsGdflixDlFix4116 = true;
    const findGdflixFileId = (rawUrl, options = {}) => {
      const opt = (options && options.options) || options || {};
      const mid = String(options?.mediaId || opt.mediaId || window.appState?.currentMedia?.id || '');
      const candidates = [
        String(rawUrl || ''),
        String(opt.streamUrl || ''),
        String(window.appState?.currentEpisode?.streamUrl || ''),
        String(window.appState?.currentMedia?.streamUrl || ''),
        String(window.appState?.currentMedia?.seasons?.[0]?.episodes?.[0]?.streamUrl || ''),
        String(window.appState?.currentMedia?.servers?.[0]?.url || '')
      ];
      if (!candidates.some(c => c.includes('/api/gdflix/')) && !mid.startsWith('gdflix-')) return '';
      for (const c of candidates) {
        const m = c.match(/\/api\/gdflix\/(?:stream|download)\/([a-zA-Z0-9_-]+)/i);
        if (m && m[1]) return m[1];
      }
      return '';
    };
    const rewriteGdflixUrl = (rawUrl, title, options = {}) => {
      const s = String(rawUrl || '');
      if (s.includes('/api/gdflix/download/')) return rawUrl;
      const fileId = findGdflixFileId(rawUrl, options);
      if (!fileId) return rawUrl;
      const safeTitle = encodeURIComponent(String(title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
      return `https://fobstv.mediascopeit.tech/api/gdflix/download/${encodeURIComponent(fileId)}?title=${safeTitle}`;
    };
    const hookGdflixDl = () => {
      if (typeof window.downloadEpisode === 'function' && !window.downloadEpisode._fobsGdflix4116) {
        const origDl = window.downloadEpisode;
        window.downloadEpisode = function (url, title, poster, quality, mediaId, options = {}) {
          const nextUrl = rewriteGdflixUrl(url, title, { ...options, mediaId: mediaId || options?.mediaId, quality });
          return origDl.call(this, nextUrl, title, poster, quality, mediaId, options);
        };
        window.downloadEpisode._fobsGdflix4116 = true;
      }
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.enqueue === 'function' && !window.fobsDownloadQueue._fobsGdflix4116) {
        const origEnq = window.fobsDownloadQueue.enqueue.bind(window.fobsDownloadQueue);
        window.fobsDownloadQueue.enqueue = function (task) {
          if (task) task.url = rewriteGdflixUrl(task.url, task.title, task);
          return origEnq(task);
        };
        window.fobsDownloadQueue._fobsGdflix4116 = true;
      }
    };
    setTimeout(hookGdflixDl, 350);
    setTimeout(hookGdflixDl, 1700);
  }

  // 10. OTA v4.2.0: Famelack Earth + List Live TV UI & Catalog for Bundled APKs
  if (!window._fobsFamelackLiveTv420) {
    window._fobsFamelackLiveTv420 = true;
    const ensureFamelackOtaUi = () => {
      const liveView = document.getElementById('livetvView');
      if (!liveView) return;
      if (!document.getElementById('famelackOtaStyles')) {
        const st = document.createElement('style');
        st.id = 'famelackOtaStyles';
        st.textContent = `
          .famelack-earth-card{margin:6px 14px 10px 14px;border-radius:18px;background:radial-gradient(circle at 50% 42%,#0e1c2f 0%,#06080c 72%,#040507 100%);border:1px solid rgba(100,210,255,.22);box-shadow:0 12px 32px rgba(0,0,0,.55);overflow:hidden;position:relative}
          .famelack-earth-hud-top{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 0 12px;gap:8px}
          .famelack-earth-selected{display:inline-flex;align-items:center;gap:7px;padding:5px 11px;border-radius:999px;background:rgba(15,23,42,.8);border:1px solid rgba(100,210,255,.35);color:#e2f6ff;font-size:12px;font-weight:600}
          .earth-dot-live{width:8px;height:8px;border-radius:50%;background:#79c447;box-shadow:0 0 8px #79c447}
          .famelack-earth-reset-btn{padding:5px 11px;border-radius:999px;background:rgba(100,210,255,.14);border:1px solid rgba(100,210,255,.35);color:#64d2ff;font-size:11.5px;font-weight:700;cursor:pointer}
          .famelack-globe-wrap{position:relative;width:100%;height:235px;touch-action:none}
          #famelackGlobeCanvas{width:100%;height:100%;display:block}
          .famelack-earth-hint{position:absolute;bottom:6px;left:50%;transform:translateX(-50%);font-size:10.5px;color:rgba(255,255,255,.55);background:rgba(6,8,12,.68);padding:3px 10px;border-radius:999px;pointer-events:none;white-space:nowrap}
          .famelack-country-strip{display:flex;gap:7px;overflow-x:auto;padding:8px 12px 11px 12px;border-top:1px solid rgba(255,255,255,.08);background:rgba(6,8,12,.65);scrollbar-width:none}
          .famelack-country-strip::-webkit-scrollbar{display:none}
          .famelack-country-chip{flex-shrink:0;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#d1d5db;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap}
          .famelack-country-chip.active{background:#64d2ff;border-color:#64d2ff;color:#0b1320;font-weight:700}
          .live-tv-grid.famelack-channel-list{display:flex;flex-direction:column;gap:8px;padding:0 14px 20px 14px}
          .famelack-channel-row{background:rgba(32,33,36,.85);border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:10px 12px;display:flex;align-items:center;gap:11px;cursor:pointer}
          .famelack-ch-avatar{width:42px;height:42px;border-radius:10px;background:rgba(255,255,255,.06);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;color:#fff;object-fit:contain}
          .famelack-ch-meta{flex:1;min-width:0}
          .famelack-ch-title{font-size:13.5px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
          .famelack-ch-sub{font-size:11.5px;color:#9ca3af;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
          .famelack-ch-play{width:34px;height:34px;border-radius:50%;background:rgba(100,210,255,.16);color:#64d2ff;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0}
          .famelack-list-country-row{display:flex;align-items:center;gap:10px;margin:0 14px 10px 14px}
          .famelack-list-country-label{font-size:12.5px;font-weight:700;color:#64d2ff;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
          .famelack-list-country-select{flex:1;min-width:0;padding:9px 12px;border-radius:12px;background:rgba(32,33,36,.92);border:1px solid rgba(100,210,255,.25);color:#f8fafc;font-size:13px;font-weight:600;outline:none}
        `;
        document.head.appendChild(st);
      }
      if (!document.getElementById('famelackAllCountriesSelect')) {
        const catBar = document.getElementById('liveTvCategoryBar');
        if (catBar && catBar.parentNode) {
          const row = document.createElement('div');
          row.className = 'famelack-list-country-row';
          row.innerHTML = `<label for="famelackAllCountriesSelect" class="famelack-list-country-label"><i class="fa-solid fa-earth-asia"></i> Country</label><select id="famelackAllCountriesSelect" class="famelack-list-country-select" onchange="window.selectFamelackCountry && window.selectFamelackCountry(this.value)"><option value="ALL">🌐 All Countries</option></select>`;
          catBar.parentNode.insertBefore(row, catBar);
        }
      }
      if (!document.getElementById('famelackEarthCard')) {
        const heading = liveView.querySelector('.section-heading-bar');
        const card = document.createElement('div');
        card.className = 'famelack-earth-card';
        card.id = 'famelackEarthCard';
        card.innerHTML = `
          <div class="famelack-earth-hud-top">
            <div class="famelack-earth-selected"><span class="earth-dot-live"></span><span id="famelackSelectedCountryText">🌐 All Countries</span></div>
            <button type="button" class="famelack-earth-reset-btn" onclick="window.selectFamelackCountry && window.selectFamelackCountry('ALL')"><i class="fa-solid fa-globe"></i> All</button>
          </div>
          <div class="famelack-globe-wrap"><canvas id="famelackGlobeCanvas"></canvas><div class="famelack-earth-hint">Drag Earth • Tap a glowing country dot to filter</div></div>
          <div class="famelack-country-strip" id="famelackCountryBar"></div>
        `;
        if (heading && heading.nextSibling) heading.parentNode.insertBefore(card, heading.nextSibling);
        else liveView.prepend(card);
        const grid = document.getElementById('liveTvGrid');
        if (grid) grid.classList.add('famelack-channel-list');
      }
    };

    const hookFamelackLive = () => {
      ensureFamelackOtaUi();
      if (typeof window.initFamelackEarth === 'function') {
        window.initFamelackEarth();
      }
      if (typeof window.ensureFamelackCatalogLoaded === 'function') {
        window.ensureFamelackCatalogLoaded();
      }
    };
    setTimeout(hookFamelackLive, 600);
    setTimeout(hookFamelackLive, 2200);
  }
})();
