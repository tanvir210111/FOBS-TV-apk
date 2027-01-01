// FOBS TV Live OTA Patch v4.2.7 - Add Header 3-Dot Category Drawer & Smart Filter for Bundled APKs
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.2.7';
  if (window._fobsForceReloginVer === '4.2.7') return;
  window._fobsForceReloginVer = '4.2.7';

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

  // 10. OTA v4.2.2: Self-contained Famelack Earth + List Live TV UI & Catalog for Bundled APKs
  if (!window._fobsFamelackLiveTv422) {
    window._fobsFamelackLiveTv422 = true;
    const COORDS = {
      bd:[23.685,90.356,'🇧🇩','Bangladesh'], in:[20.594,78.963,'🇮🇳','India'], pk:[30.375,69.345,'🇵🇰','Pakistan'],
      us:[37.090,-95.713,'🇺🇸','USA'], gb:[55.378,-3.436,'🇬🇧','UK'], ae:[23.424,53.848,'🇦🇪','UAE'],
      sa:[23.886,45.079,'🇸🇦','Saudi Arabia'], tr:[38.964,35.243,'🇹🇷','Turkey'], jp:[36.205,138.253,'🇯🇵','Japan'],
      kr:[35.908,127.767,'🇰🇷','South Korea'], ca:[56.130,-106.347,'🇨🇦','Canada'], au:[-25.274,133.775,'🇦🇺','Australia'],
      de:[51.166,10.452,'🇩🇪','Germany'], fr:[46.228,2.214,'🇫🇷','France'], es:[40.464,-3.749,'🇪🇸','Spain'],
      it:[41.872,12.567,'🇮🇹','Italy'], br:[-14.235,-51.925,'🇧🇷','Brazil'], ru:[61.524,105.319,'🇷🇺','Russia'],
      id:[-0.789,113.921,'🇮🇩','Indonesia'], my:[4.210,101.976,'🇲🇾','Malaysia'], eg:[26.821,30.802,'🇪🇬','Egypt'],
      cn:[35.862,104.195,'🇨🇳','China'], mx:[23.635,-102.553,'🇲🇽','Mexico'], ar:[-38.416,-63.617,'🇦🇷','Argentina'],
      za:[-30.559,22.938,'🇿🇦','South Africa'], ng:[9.082,8.675,'🇳🇬','Nigeria'], ir:[32.428,53.688,'🇮🇷','Iran'],
      th:[15.870,100.993,'🇹🇭','Thailand'], vn:[14.058,108.277,'🇻🇳','Vietnam'], np:[28.395,84.124,'🇳🇵','Nepal']
    };
    let selCountry = 'ALL';
    let countriesList = [];
    let catalogLoading = false;
    let displayLimit = 120;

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

    const renderBars = () => {
      const bar = document.getElementById('famelackCountryBar');
      const pinned = ['bd', 'in', 'pk', 'us', 'gb', 'ae', 'sa', 'tr', 'jp', 'kr', 'ca', 'au'];
      const extra = countriesList.map(c => c.code).filter(c => !pinned.includes(c) && COORDS[c]).slice(0, 12);
      const codes = [...pinned, ...extra];
      if (bar) {
        let html = `<button type="button" class="famelack-country-chip ${selCountry === 'ALL' ? 'active' : ''}" onclick="window.selectFamelackCountry('ALL')">🌐 All</button>`;
        for (const lc of codes) {
          const info = COORDS[lc];
          const meta = countriesList.find(c => c.code === lc);
          const label = info ? `${info[2]} ${meta?.name || info[3]}` : lc.toUpperCase();
          html += `<button type="button" class="famelack-country-chip ${selCountry === lc.toUpperCase() ? 'active' : ''}" onclick="window.selectFamelackCountry('${lc.toUpperCase()}')">${label}</button>`;
        }
        bar.innerHTML = html;
      }
      const sel = document.getElementById('famelackAllCountriesSelect');
      if (sel) {
        const total = (window.appState?.content?.liveTv || []).length;
        let opts = `<option value="ALL">🌐 All Countries (${total})</option>`;
        const allList = countriesList.length > 0 ? countriesList : Object.entries(COORDS).map(([code, info]) => ({ code, name: info[3], count: 0 }));
        for (const c of allList) {
          const lc = String(c.code || '').toLowerCase();
          const uc = lc.toUpperCase();
          const info = COORDS[lc];
          opts += `<option value="${uc}">${info ? info[2] : '🏳️'} ${c.name || uc}${c.count ? ' (' + c.count + ')' : ''}</option>`;
        }
        sel.innerHTML = opts;
        sel.value = selCountry || 'ALL';
      }
    };

    const selectCountry = (code) => {
      selCountry = String(code || 'ALL').toUpperCase();
      displayLimit = 120;
      const pill = document.getElementById('famelackSelectedCountryText');
      if (pill) {
        if (selCountry === 'ALL') pill.textContent = '🌐 All Countries';
        else {
          const lc = selCountry.toLowerCase();
          const info = COORDS[lc];
          const meta = countriesList.find(c => c.code === lc);
          pill.textContent = (info ? `${info[2]} ${meta?.name || info[3]}` : `${selCountry} ${meta?.name || ''}`).trim();
          if (info && window._famelackGlobeCtrl) window._famelackGlobeCtrl.focusLatLng(info[0], info[1]);
        }
      }
      renderBars();
      if (typeof window.renderLiveTv === 'function') window.renderLiveTv();
    };
    if (typeof window.selectFamelackCountry !== 'function') window.selectFamelackCountry = selectCountry;

    const initEarthOta = () => {
      const canvas = document.getElementById('famelackGlobeCanvas');
      if (!canvas || canvas._famelackInited) return;
      canvas._famelackInited = true;
      let rotLon = -85, rotLat = 20, targetLon = null, targetLat = null, dragging = false, dragMoved = false, lastX = 0, lastY = 0, dots = [];
      const land = [[24,90],[22,79],[30,70],[35,104],[36,138],[37,127],[14,101],[4,102],[-2,114],[24,45],[25,55],[33,44],[39,35],[27,31],[9,8],[-30,23],[15,20],[0,22],[51,10],[47,2],[40,-4],[42,12],[55,-3],[60,15],[52,21],[55,37],[62,90],[65,130],[38,-96],[45,-100],[56,-106],[23,-102],[19,-99],[34,-118],[40,-74],[-14,-52],[-23,-46],[-34,-58],[-12,-77],[4,-74],[-25,134],[-33,151],[-37,145]];
      const proj = (la, lo, cx, cy, r) => {
        const lat = la * Math.PI / 180, lon = (lo + rotLon) * Math.PI / 180, tilt = rotLat * Math.PI / 180;
        const c = Math.cos(lat), x0 = c * Math.sin(lon), y0 = Math.sin(lat), z0 = c * Math.cos(lon);
        return { x: cx + x0 * r, y: cy - (y0 * Math.cos(tilt) - z0 * Math.sin(tilt)) * r, z: y0 * Math.sin(tilt) + z0 * Math.cos(tilt) };
      };
      const draw = () => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
            canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
          }
          const ctx = canvas.getContext('2d');
          ctx.save(); ctx.scale(dpr, dpr);
          const w = rect.width, h = rect.height, cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.41;
          ctx.clearRect(0, 0, w, h);
          const sg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
          sg.addColorStop(0, '#17324d'); sg.addColorStop(0.65, '#0b1829'); sg.addColorStop(1, '#050a12');
          ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(100,210,255,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
          for (const [la, lo] of land) {
            const p = proj(la, lo, cx, cy, r);
            if (p.z > 0.05) { ctx.fillStyle = `rgba(121,196,71,${0.18 + p.z * 0.22})`; ctx.beginPath(); ctx.arc(p.x, p.y, 4.5 + p.z * 3.5, 0, Math.PI * 2); ctx.fill(); }
          }
          dots = [];
          for (const [code, info] of Object.entries(COORDS)) {
            const p = proj(info[0], info[1], cx, cy, r);
            if (p.z > 0.05) {
              const isSel = selCountry === code.toUpperCase();
              dots.push({ code: code.toUpperCase(), x: p.x, y: p.y });
              ctx.fillStyle = isSel ? '#79c447' : 'rgba(100,210,255,0.92)';
              ctx.beginPath(); ctx.arc(p.x, p.y, isSel ? 5.5 : 3.6, 0, Math.PI * 2); ctx.fill();
              if (isSel || p.z > 0.62) { ctx.fillStyle = isSel ? '#d2ebc1' : 'rgba(226,246,255,0.85)'; ctx.font = '700 10px sans-serif'; ctx.fillText(code.toUpperCase(), p.x + 6, p.y + 3); }
            }
          }
          ctx.restore();
        }
        if (!dragging) {
          if (targetLon !== null) {
            rotLon += (targetLon - rotLon) * 0.12; rotLat += (targetLat - rotLat) * 0.12;
            if (Math.abs(targetLon - rotLon) < 0.4) { targetLon = null; targetLat = null; }
          } else rotLon = (rotLon + 0.22) % 360;
        }
        requestAnimationFrame(draw);
      };
      window._famelackGlobeCtrl = { focusLatLng(la, lo) { targetLon = -lo; targetLat = Math.max(-45, Math.min(45, la)); } };
      const getPt = e => { const t = e.touches ? e.touches[0] : e, rect = canvas.getBoundingClientRect(); return { x: t.clientX - rect.left, y: t.clientY - rect.top }; };
      const onDown = e => { const pt = getPt(e); dragging = true; dragMoved = false; targetLon = null; lastX = pt.x; lastY = pt.y; };
      const onMove = e => { if (!dragging) return; const pt = getPt(e), dx = pt.x - lastX, dy = pt.y - lastY; if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true; rotLon += dx * 0.45; rotLat = Math.max(-60, Math.min(60, rotLat + dy * 0.35)); lastX = pt.x; lastY = pt.y; };
      const onUp = e => {
        if (!dragging) return; dragging = false;
        if (!dragMoved) {
          const rect = canvas.getBoundingClientRect(), t = (e.changedTouches && e.changedTouches[0]) || e;
          const px = t.clientX - rect.left, py = t.clientY - rect.top;
          let hit = null, best = 22;
          for (const d of dots) { const dist = Math.hypot(d.x - px, d.y - py); if (dist < best) { best = dist; hit = d; } }
          if (hit) selectCountry(hit.code);
        }
      };
      canvas.addEventListener('mousedown', onDown); window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
      canvas.addEventListener('touchstart', onDown, { passive: true }); canvas.addEventListener('touchmove', onMove, { passive: true }); canvas.addEventListener('touchend', onUp, { passive: true });
      renderBars();
      requestAnimationFrame(draw);
    };

    const mergeFamelackOta = (channels) => {
      if (!Array.isArray(channels) || !window.appState || !window.appState.content) return;
      const existing = Array.isArray(window.appState.content.liveTv) ? window.appState.content.liveTv : [];
      if (existing.some(c => c && c.isFamelack)) return;
      const byId = new Set(existing.map(c => c && c.id).filter(Boolean));
      for (const ch of channels) {
        if (ch && ch.streamUrl && !byId.has(ch.id)) { existing.push(ch); byId.add(ch.id); }
      }
      window.appState.content.liveTv = existing;
    };

    const loadCatalogOta = async () => {
      if (window._famelackChannelsCache && Array.isArray(window._famelackChannelsCache)) {
        mergeFamelackOta(window._famelackChannelsCache);
        renderBars();
        return;
      }
      if (catalogLoading) return;
      catalogLoading = true;
      try {
        const res = await fetch('https://fobstv.mediascopeit.tech/api/livetv/famelack');
        const data = await res.json();
        if (data && data.success && Array.isArray(data.channels)) {
          window._famelackCatalogLoaded = true;
          window._famelackChannelsCache = data.channels;
          countriesList = Array.isArray(data.countries) ? data.countries : [];
          mergeFamelackOta(data.channels);
          renderBars();
          if (typeof window.renderLiveTv === 'function') window.renderLiveTv();
        }
      } catch (_) { catalogLoading = false; }
    };

    const hookFamelackLive = () => {
      ensureFamelackOtaUi();
      if (typeof window.initFamelackEarth === 'function') window.initFamelackEarth();
      else initEarthOta();

      if (typeof window.ensureFamelackCatalogLoaded === 'function') window.ensureFamelackCatalogLoaded();
      else loadCatalogOta();

      if (typeof window.renderLiveTv === 'function' && !window.renderLiveTv._fobsFamelack422) {
        const origRender = window.renderLiveTv;
        window.renderLiveTv = function () {
          ensureFamelackOtaUi();
          if (typeof window.initFamelackEarth === 'function') window.initFamelackEarth();
          else initEarthOta();
          if (typeof window.ensureFamelackCatalogLoaded === 'function') window.ensureFamelackCatalogLoaded();
          else loadCatalogOta();

          if (typeof window.initFamelackEarth !== 'function') {
            const liveTv = window.appState?.content?.liveTv || [];
            const grid = document.getElementById('liveTvGrid');
            if (!grid) return;
            grid.classList.add('famelack-channel-list');
            let filtered = liveTv;
            if (selCountry && selCountry !== 'ALL') {
              const ccL = selCountry.toLowerCase();
              filtered = filtered.filter(c => String(c.country || '').toLowerCase() === ccL || (ccL === 'bd' && String(c.category || '').toLowerCase() === 'bangladesh') || (ccL === 'in' && String(c.category || '').toLowerCase().includes('india')));
            }
            const activeCatEl = document.querySelector('#liveTvCategoryBar .livetv-cat-pill.active');
            const rawCat = activeCatEl ? activeCatEl.innerText.replace(/[^\x00-\x7F]/g, '').trim().toLowerCase() : (window.currentLiveTvCategory || 'all').toLowerCase();
            const cat = rawCat || 'all';
            if (cat !== 'all') {
              filtered = filtered.filter(c => (c.category || '').toLowerCase().includes(cat) || (c.groupTitle || '').toLowerCase().includes(cat) || (Array.isArray(c.categories) && c.categories.join(' ').toLowerCase().includes(cat)));
            }
            const q = (document.getElementById('liveTvSearchInput')?.value || '').trim().toLowerCase();
            if (q) {
              filtered = filtered.filter(c => (c.title || '').toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q) || (c.countryName || '').toLowerCase().includes(q));
            }
            const badge = document.getElementById('liveTvCountBadge');
            if (badge) badge.innerHTML = `<span class="pulse-dot"></span> ${filtered.length} Channels LIVE`;
            if (filtered.length === 0) {
              grid.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-satellite-dish"></i> No channels found</div>`;
              return;
            }
            const vis = filtered.slice(0, displayLimit);
            grid.innerHTML = vis.map(item => {
              const cc = String(item.country || '').toLowerCase();
              const flag = (COORDS[cc] && COORDS[cc][2]) || '📺';
              const sub = `${flag} ${item.countryName || item.category || 'Live TV'} • ${item.language || 'HD'}`;
              return `<div class="famelack-channel-row" onclick='openLiveTvPlayer("${item.id}")'><div class="famelack-ch-avatar" style="background:linear-gradient(135deg,#0f2942,#1b4b72);">${flag}</div><div class="famelack-ch-meta"><div class="famelack-ch-title">${item.title}</div><div class="famelack-ch-sub">${sub}</div></div><div class="famelack-ch-play"><i class="fa-solid fa-play"></i></div></div>`;
            }).join('') + (filtered.length > displayLimit ? `<div style="padding:16px 0;text-align:center;"><button class="btn-primary" onclick="window._famelackMore422()" style="padding:10px 24px;border-radius:20px;font-weight:600;">Load More (${vis.length}/${filtered.length})</button></div>` : '');
            return;
          }
          return origRender.apply(this, arguments);
        };
        window.renderLiveTv._fobsFamelack422 = true;
        window._famelackMore422 = () => { displayLimit += 120; window.renderLiveTv(); };
      }
      renderBars();
    };
    setTimeout(hookFamelackLive, 600);
    setTimeout(hookFamelackLive, 2200);
  }

  // 11. OTA v4.2.7: Header 3-Dot Category Drawer & Smart Content Matcher
  if (!window._fobsCatDrawer427) {
    window._fobsCatDrawer427 = true;
    const ensureCatDrawerOta = () => {
      if (!document.getElementById('fobsCatDrawerOtaCss')) {
        const st = document.createElement('style');
        st.id = 'fobsCatDrawerOtaCss';
        st.textContent = `
          .header-three-dot-btn{width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.08);border:1px solid rgba(0,242,254,.25);color:#e2f6ff;display:inline-flex;align-items:center;justify-content:center;font-size:16px;cursor:pointer;flex-shrink:0}
          .cat-menu-drawer{position:fixed;inset:0;z-index:9500;background:rgba(4,7,14,.86);backdrop-filter:blur(10px);display:flex;justify-content:flex-end}
          .cat-menu-drawer.hidden,.cat-results-modal.hidden{display:none!important}
          .cat-menu-panel{width:100%;max-width:460px;height:100%;background:#0d111a;border-left:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column}
          .cat-menu-topbar{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(15,23,42,.8)}
          .cat-menu-brand{font-size:15px;font-weight:800;color:#00f2fe;display:flex;align-items:center;gap:8px}
          .cat-menu-close{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.08);border:none;color:#fff;font-size:16px;cursor:pointer}
          .cat-menu-scroll{flex:1;overflow-y:auto;padding:14px 16px 32px 16px}
          .cat-menu-section{margin-bottom:20px}
          .cat-menu-sec-title{font-size:14.5px;font-weight:800;color:#fff;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,.08)}
          .cat-menu-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px}
          .cat-menu-item{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:8px 10px;color:#cbd5e1;font-size:12.5px;font-weight:600;text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:6px}
          .cat-menu-item-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
          .cat-menu-item-cnt{font-size:10.5px;color:#64d2ff;background:rgba(100,210,255,.12);padding:2px 6px;border-radius:999px;flex-shrink:0}
          .cat-results-modal{position:fixed;inset:0;z-index:9600;background:#080b12;display:flex;flex-direction:column}
          .cat-results-header{display:flex;align-items:center;gap:10px;padding:12px 16px;background:rgba(15,23,42,.95);border-bottom:1px solid rgba(255,255,255,.09)}
          .cat-results-back{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.08);border:none;color:#fff;cursor:pointer}
          .cat-results-header h3{flex:1;margin:0;font-size:15px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
          .cat-results-count{font-size:12px;font-weight:700;color:#00f2fe;background:rgba(0,242,254,.14);padding:4px 10px;border-radius:999px}
          .cat-results-grid{flex:1;overflow-y:auto;padding:14px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-content:start}
        `;
        document.head.appendChild(st);
      }
      if (!document.getElementById('headerCategoryMenuBtn')) {
        const sb = document.querySelector('.header-right-actions .search-bar-wrapper');
        if (sb && sb.parentNode) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.id = 'headerCategoryMenuBtn';
          btn.className = 'header-three-dot-btn';
          btn.title = 'Categories Menu';
          btn.innerHTML = '<i class="fa-solid fa-ellipsis-vertical"></i>';
          btn.onclick = () => window.toggleCategoryMenuDrawer && window.toggleCategoryMenuDrawer();
          if (sb.nextSibling) sb.parentNode.insertBefore(btn, sb.nextSibling);
          else sb.parentNode.appendChild(btn);
        }
      }
      if (!document.getElementById('categoryMenuDrawer')) {
        const d = document.createElement('div');
        d.id = 'categoryMenuDrawer';
        d.className = 'cat-menu-drawer hidden';
        d.onclick = (e) => { if (e.target === d && window.toggleCategoryMenuDrawer) window.toggleCategoryMenuDrawer(false); };
        d.innerHTML = `<div class="cat-menu-panel"><div class="cat-menu-topbar"><div class="cat-menu-brand"><i class="fa-solid fa-layer-group"></i> All Categories</div><button type="button" class="cat-menu-close" onclick="window.toggleCategoryMenuDrawer(false)"><i class="fa-solid fa-xmark"></i></button></div><div class="cat-menu-scroll" id="categoryMenuBody"></div></div>`;
        document.body.appendChild(d);
      }
      if (!document.getElementById('categoryResultsModal')) {
        const m = document.createElement('div');
        m.id = 'categoryResultsModal';
        m.className = 'cat-results-modal hidden';
        m.innerHTML = `<div class="cat-results-header"><button type="button" class="cat-results-back" onclick="window.closeCategoryResultsModal()"><i class="fa-solid fa-arrow-left"></i></button><h3 id="categoryResultsTitle">Category</h3><span id="categoryResultsCount" class="cat-results-count">0</span></div><div id="categoryResultsGrid" class="cat-results-grid"></div>`;
        document.body.appendChild(m);
      }
    };

    const getAllContentOta = () => {
      const movies = Array.isArray(window.appState?.content?.movies) ? window.appState.content.movies : [];
      const series = Array.isArray(window.appState?.content?.series) ? window.appState.content.series : [];
      const seen = new Set(), out = [];
      for (const m of movies) if (m && m.id && !seen.has(m.id)) { seen.add(m.id); out.push({ ...m, _mediaType: 'movie' }); }
      for (const s of series) if (s && s.id && !seen.has(s.id)) { seen.add(s.id); out.push({ ...s, _mediaType: 'series' }); }
      return out;
    };

    const matchOta = (item, key) => {
      if (!item) return false;
      const title = String(item.title || '').toLowerCase();
      const cat = String(item.category || '').toLowerCase();
      const genre = String(item.genre || '').toLowerCase();
      const country = String(item.country || '').toLowerCase();
      const lang = String(item.language || '').toLowerCase();
      const tracks = Array.isArray(item.audioTracks) ? item.audioTracks.join(' ').toLowerCase() : '';
      const hay = `${title} ${cat} ${genre} ${country} ${lang} ${tracks}`;
      if (key.startsWith('exactcat:')) return cat === key.slice(9).toLowerCase();
      if (key.startsWith('genre:')) {
        const g = key.slice(6);
        if (g === 'sci-fi') return /sci-?fi|science fiction/i.test(genre + ' ' + cat);
        if (g === 'sports') return /sport|cricket|football|wwe/i.test(hay);
        return genre.includes(g) || cat.includes(g);
      }
      switch (key) {
        case '1080p': return /1080p|fhd|4k/i.test(`${item.quality || ''} ${item.badge || ''} ${title}`);
        case 'bangla_dub': return !!item.isBangla || /bangla|bengali dub/i.test(`${lang} ${tracks} ${cat} ${title}`);
        case 'bengali': return /bengali|bangla/i.test(`${cat} ${country} ${lang}`) && !/bangla dub/i.test(cat);
        case 'bollywood': return /bollywood|indian/i.test(cat) || ((country === 'india' || country === 'in') && !/south|tamil|telugu|malayalam|kannada|bengali/i.test(hay));
        case 'dual_audio': return (Array.isArray(item.audioTracks) && item.audioTracks.length > 1) || /dual|multi/i.test(`${lang} ${tracks} ${title}`);
        case 'hollywood': return /hollywood/i.test(cat) || /usa|united states|uk|united kingdom/i.test(country);
        case 'hindi_dub': return !!item.isHindi || /hindi/i.test(`${lang} ${tracks} ${cat}`) || /\[hindi\]/i.test(title);
        case 'south_indian': return /south|tamil|telugu|malayalam|kannada/i.test(`${cat} ${lang} ${title}`);
        case 'korean': return /korean|korea|k-drama|kdrama/i.test(`${cat} ${country} ${title}`);
        case 'turkish': return /turkish|turkey/i.test(`${cat} ${country} ${title}`);
        case 'chinese': return /chinese|china|c-drama|cdrama/i.test(`${cat} ${country} ${title}`);
        case 'japanese': return /japanese|japan|j-drama/i.test(`${cat} ${country} ${title}`);
        case 'thai': return /thai|thailand/i.test(`${cat} ${country} ${title}`);
        case 'pakistani': return /pakistan/i.test(`${cat} ${country} ${title}`);
        case 'web_series': return item._mediaType === 'series' || item.type === 'series' || /series/i.test(cat);
        case 'ongoing': return !!item.isOngoing;
        case 'anime': return /anime/i.test(`${cat} ${genre} ${title}`);
        case 'fobs_special': return /fobs/i.test(cat) || !!item.isFobsSpecial;
        case 'imdb_top': return parseFloat(item.imdbRating || item.rating || '0') >= 8.0;
        case 'marvel_dc': return /marvel|dc /i.test(`${cat} ${title}`) || /avengers|spider-man|batman|superman/i.test(title);
        case 'latest_2026': return Number(item.year) >= 2026;
        case 'bongo': return /bongo/i.test(hay);
        case 'hoichoi': return /hoichoi/i.test(hay);
        case 'chorki': return /chorki/i.test(hay);
        case 'binge': return /binge/i.test(hay);
        case 'zee5': return /zee5/i.test(hay);
        case 'hotstar': return /hotstar/i.test(hay);
        case 'netflix': return /netflix/i.test(hay);
        case 'prime': return /prime video|amazon/i.test(hay);
        default: return cat.includes(key.toLowerCase());
      }
    };

    const SECTIONS_OTA = [
      { title: '🎬 Movies & Series', items: [
        { key: '1080p', label: '1080p FHD' }, { key: 'bangla_dub', label: 'Bangla Dubbed' },
        { key: 'bengali', label: 'Bengali Movies & Series' }, { key: 'bollywood', label: 'Bollywood Movies & Series' },
        { key: 'dual_audio', label: 'Dual / Multi Audio' }, { key: 'hollywood', label: 'Hollywood' },
        { key: 'hindi_dub', label: 'Hindi Dubbed' }, { key: 'south_indian', label: 'South Indian' },
        { key: 'korean', label: 'Korean Movies & Drama' }, { key: 'turkish', label: 'Turkish Drama' },
        { key: 'chinese', label: 'Chinese Movies & Drama' }, { key: 'japanese', label: 'Japanese Movies & Series' },
        { key: 'thai', label: 'Thai Drama & Movies' }, { key: 'pakistani', label: 'Pakistani Drama' },
        { key: 'web_series', label: 'TV Series / Web Series' }, { key: 'ongoing', label: 'Ongoing Series' }
      ]},
      { title: '🎞️ Genres', items: [
        { key: 'anime', label: 'Anime' }, { key: 'genre:animation', label: 'Animation' },
        { key: 'genre:action', label: 'Action' }, { key: 'genre:adventure', label: 'Adventure' },
        { key: 'genre:comedy', label: 'Comedy' }, { key: 'genre:crime', label: 'Crime' },
        { key: 'genre:drama', label: 'Drama' }, { key: 'genre:family', label: 'Family' },
        { key: 'genre:fantasy', label: 'Fantasy' }, { key: 'genre:history', label: 'History' },
        { key: 'genre:horror', label: 'Horror' }, { key: 'genre:mystery', label: 'Mystery' },
        { key: 'genre:romance', label: 'Romance' }, { key: 'genre:sci-fi', label: 'Sci-Fi' },
        { key: 'genre:thriller', label: 'Thriller' }, { key: 'genre:war', label: 'War' },
        { key: 'genre:documentary', label: 'Documentary' }, { key: 'genre:sports', label: 'Sports' }
      ]},
      { title: '📁 Special Categories', items: [
        { key: 'fobs_special', label: 'FOBS Team Special' }, { key: 'imdb_top', label: 'IMDb Top Rated (8.0+)' },
        { key: 'marvel_dc', label: 'Marvel / DC Universe' }, { key: 'latest_2026', label: '2026 - 2027 Releases' },
        { key: 'bongo', label: 'Bongo BD' }, { key: 'hoichoi', label: 'Hoichoi Originals' },
        { key: 'chorki', label: 'Chorki Originals' }, { key: 'binge', label: 'Binge' },
        { key: 'zee5', label: 'ZEE5' }, { key: 'hotstar', label: 'Hotstar' },
        { key: 'netflix', label: 'NetFlix' }, { key: 'prime', label: 'Prime Video' }
      ]}
    ];

    if (typeof window.toggleCategoryMenuDrawer !== 'function') {
      window.toggleCategoryMenuDrawer = (force) => {
        ensureCatDrawerOta();
        const drawer = document.getElementById('categoryMenuDrawer');
        const body = document.getElementById('categoryMenuBody');
        if (!drawer) return;
        const open = typeof force === 'boolean' ? force : drawer.classList.contains('hidden');
        if (open && body) {
          const all = getAllContentOta();
          const dynMap = new Map();
          for (const it of all) { const c = String(it.category || '').trim(); if (c) dynMap.set(c, (dynMap.get(c) || 0) + 1); }
          const dyn = Array.from(dynMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([c, cnt]) => ({ key: `exactcat:${c}`, label: c, count: cnt }));
          const secs = [...SECTIONS_OTA, ...(dyn.length ? [{ title: '📺 App Catalog Categories', items: dyn }] : [])];
          body.innerHTML = secs.map(s => {
            const ih = s.items.map(it => {
              const cnt = typeof it.count === 'number' ? it.count : all.filter(x => matchOta(x, it.key)).length;
              if (!cnt) return '';
              return `<button type="button" class="cat-menu-item" onclick="window.openCategoryFilterResults('${it.key.replace(/'/g, "\\'")}','${it.label.replace(/'/g, "\\'")}')"><span class="cat-menu-item-name">- ${it.label}</span><span class="cat-menu-item-cnt">${cnt}</span></button>`;
            }).join('');
            return ih ? `<div class="cat-menu-section"><div class="cat-menu-sec-title">${s.title}</div><div class="cat-menu-grid">${ih}</div></div>` : '';
          }).join('');
          drawer.classList.remove('hidden');
        } else drawer.classList.add('hidden');
      };
      window.openCategoryFilterResults = (key, label) => {
        window.toggleCategoryMenuDrawer(false);
        ensureCatDrawerOta();
        const modal = document.getElementById('categoryResultsModal'), titleEl = document.getElementById('categoryResultsTitle'), cntEl = document.getElementById('categoryResultsCount'), grid = document.getElementById('categoryResultsGrid');
        if (!modal || !grid) return;
        const matched = getAllContentOta().filter(x => matchOta(x, key));
        if (titleEl) titleEl.textContent = label || 'Category';
        if (cntEl) cntEl.textContent = `${matched.length} Items`;
        grid.innerHTML = matched.length === 0
          ? `<div style="grid-column:1/-1;text-align:center;padding:40px 16px;color:#94a3b8;">No content found.</div>`
          : matched.slice(0, 180).map(item => {
              const isS = item._mediaType === 'series' || item.type === 'series';
              const poster = typeof window.getOptimizedPoster === 'function' ? window.getOptimizedPoster(item.poster) : (item.poster || 'assets/fobs_logo.png');
              return `<div class="media-card" onclick="window.closeCategoryResultsModal(); openPlayerById('${isS ? 'series' : 'movie'}','${item.id}')"><div class="card-poster-wrap"><img src="${poster}" class="card-poster-img" loading="lazy" onerror="this.onerror=null;this.src='assets/fobs_logo.png';"></div><div class="card-title">${item.title}</div><div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.0'} • ${item.year || '2026'}</div></div>`;
            }).join('');
        modal.classList.remove('hidden');
      };
      window.closeCategoryResultsModal = () => {
        const m = document.getElementById('categoryResultsModal');
        if (m) m.classList.add('hidden');
      };
    }
    setTimeout(ensureCatDrawerOta, 650);
    setTimeout(ensureCatDrawerOta, 2200);
  }
})();
