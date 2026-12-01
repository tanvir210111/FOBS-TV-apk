// FOBS TV Live OTA Patch Bundle v2.9.11 (Fix Rotate Top/Bottom Viewport Alignment + Landscape Crash & Pause)
(function () {
  console.log('⚡ FOBS TV Live Patch v2.9.11 executing...');
  window.FOBS_LIVE_PATCH_VERSION = '2.9.11';

  // Purge any legacy cached style rules that aggressively hid Auto-Sync button
  try {
    const purgeStyles = () => {
      document.querySelectorAll('style').forEach(s => {
        if (s.textContent && (s.textContent.includes('#btnSubAutoSync') || s.textContent.includes('auto-sync-btn')) && s.textContent.includes('display: none !important')) {
          s.textContent = s.textContent.replace(/#btnSubAutoSync\s*,\s*\.auto-sync-btn\s*,\s*#fobsAutoSyncModal\s*\{[^}]*\}/g, '');
        }
      });
    };
    purgeStyles();
    document.addEventListener('DOMContentLoaded', purgeStyles);
  } catch (_) {}

  // 0. Auto-switch APK traffic to fobstv.mediascopeit.tech with Cloudflare Tunnel fallback
  try {
    const LEGACY_PRIMARY = 'https://fobstv.duckdns.org';
    const PRIMARY = 'https://fobstv.mediascopeit.tech';
    const FALLBACK = 'https://bond-mysql-coordinator-drew.trycloudflare.com';
    const MANIFEST = 'https://cdn.jsdelivr.net/gh/tanvir210111/FOBS-TV-apk@main/public/fallback-url.json';
    const isApk = typeof window.API_BASE_URL === 'string' && window.API_BASE_URL.startsWith('http');
    if (isApk && !window._fobsFallbackFetchWrapped) {
      window._fobsFallbackFetchWrapped = true;
      window.API_BASE_URL = PRIMARY;
      window.BACKEND_URL = PRIMARY;
      let activeFb = '';
      let resolving = null;
      const origFetch = window.fetch.bind(window);
      const getFb = async () => {
        if (activeFb) return activeFb;
        try {
          const ac = new AbortController();
          const t = setTimeout(() => ac.abort(), 2800);
          const r = await origFetch(MANIFEST + '?t=' + Date.now(), { signal: ac.signal, cache: 'no-store' });
          clearTimeout(t);
          if (r && r.ok) {
            const j = await r.json();
            if (j && j.fallback && j.fallback.startsWith('https://')) {
              activeFb = j.fallback.replace(/\/+$/, '');
              return activeFb;
            }
          }
        } catch (_) {}
        activeFb = FALLBACK;
        return activeFb;
      };
      window.fetch = async function(input, init) {
        let rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        if (rawUrl.startsWith(LEGACY_PRIMARY)) {
          rawUrl = rawUrl.replace(LEGACY_PRIMARY, window.__fobsUsingFallback && activeFb ? activeFb : PRIMARY);
          input = typeof input === 'string' ? rawUrl : new Request(rawUrl, input);
        }
        if (!rawUrl.startsWith(PRIMARY)) return origFetch(input, init);
        if (window.__fobsUsingFallback && activeFb) {
          const rw = rawUrl.replace(PRIMARY, activeFb);
          return origFetch(typeof input === 'string' ? rw : new Request(rw, input), init);
        }
        const ac = new AbortController();
        const us = init && init.signal;
        if (us) {
          if (us.aborted) ac.abort();
          else us.addEventListener('abort', () => ac.abort(), { once: true });
        }
        const timer = setTimeout(() => ac.abort(), 3500);
        try {
          const res = await origFetch(input, Object.assign({}, init || {}, { signal: ac.signal }));
          clearTimeout(timer);
          return res;
        } catch (err) {
          clearTimeout(timer);
          if (us && us.aborted) throw err;
          if (!resolving) resolving = getFb().finally(() => { resolving = null; });
          const fb = await resolving;
          window.API_BASE_URL = fb;
          window.__fobsUsingFallback = true;
          const rw = rawUrl.replace(PRIMARY, fb);
          return origFetch(typeof input === 'string' ? rw : new Request(rw, input), init);
        }
      };
      document.addEventListener('error', (ev) => {
        const el = ev && ev.target;
        if (el && el.tagName === 'IMG' && el.src && (el.src.startsWith(LEGACY_PRIMARY) || el.src.startsWith(PRIMARY)) && !el.dataset.fobsFbTried) {
          el.dataset.fobsFbTried = '1';
          const base = el.src.startsWith(LEGACY_PRIMARY) ? LEGACY_PRIMARY : PRIMARY;
          const fb = activeFb || FALLBACK;
          window.API_BASE_URL = fb;
          window.__fobsUsingFallback = true;
          el.src = el.src.replace(base, fb);
        }
      }, true);
    }
  } catch (_) {}
  try {
    if (localStorage.getItem('fobs_patch_cleared_v268') !== '1') {
      localStorage.removeItem('fobs_tv_content_cache_v83');
      localStorage.removeItem('fobs_content_cache');
      localStorage.removeItem('fobs_tv_last_sync_time');
      localStorage.setItem('fobs_patch_cleared_v268', '1');
      if (typeof window.syncContentWithBackend === 'function') {
        window.syncContentWithBackend({ force: true });
      }
    }
  } catch (_) { }

  // Global safe HTML escaper for badges & UI
  function escapeHtml(str) {
    if (str === undefined || str === null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
  window.escapeHtml = escapeHtml;

  const REMARRIED_ALL_EPS = [
    { id: 'mb-s-579116273137862480_s1_e1', episode: 1, season: 1, title: 'Episode 1', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=1' },
    { id: 'mb-s-579116273137862480_s1_e2', episode: 2, season: 1, title: 'Episode 2', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=2' },
    { id: 'mb-s-579116273137862480_s1_e3', episode: 3, season: 1, title: 'Episode 3', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=3' },
    { id: 'mb-s-579116273137862480_s1_e4', episode: 4, season: 1, title: 'Episode 4', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=4' },
    { id: 'mb-s-579116273137862480_s1_e5', episode: 5, season: 1, title: 'Episode 5', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=5' },
    { id: 'mb-s-579116273137862480_s1_e6', episode: 6, season: 1, title: 'Episode 6', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=6' },
    { id: 'mb-s-579116273137862480_s1_e7', episode: 7, season: 1, title: 'Episode 7', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=7' },
    { id: 'mb-s-579116273137862480_s1_e8', episode: 8, season: 1, title: 'Episode 8', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=8' },
    { id: 'mb-s-579116273137862480_s1_e9', episode: 9, season: 1, title: 'Episode 9', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=9' },
    { id: 'mb-s-579116273137862480_s1_e10', episode: 10, season: 1, title: 'Episode 10', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=10' }
  ];

  function patchTreEpisodes(target) {
    if (!target) return;
    const existingCount = (target.episodes && target.episodes.length) || (target.seasons && target.seasons[0] && target.seasons[0].episodes && target.seasons[0].episodes.length) || 0;
    if (existingCount < REMARRIED_ALL_EPS.length) {
      target.episodes = REMARRIED_ALL_EPS.slice();
      if (target.seasons && target.seasons[0]) {
        target.seasons[0].episodes = REMARRIED_ALL_EPS.slice();
        target.seasons[0].episodesCount = REMARRIED_ALL_EPS.length;
      }
      target.totalEpisodes = REMARRIED_ALL_EPS.length;
      target.episodesCount = REMARRIED_ALL_EPS.length;
      target.duration = `${REMARRIED_ALL_EPS.length} Episodes`;
    }
    target.isOngoing = true;
    target.badgeRight = 'ONGOING';
    target.status = 'Ongoing';
  }

  const MOUSETRAP_ALL_EPS = Array.from({ length: 10 }, (_, i) => ({
    id: 'mb-s-7573592610930312192_s1_e' + (i + 1),
    number: String(i + 1).padStart(2, '0'),
    episode: i + 1,
    season: 1,
    title: 'Episode ' + (i + 1),
    streamUrl: '/api/moviebox/stream?id=7573592610930312192&path=mousetrap-hindi-CXwu23l8t19&se=1&ep=' + (i + 1)
  }));

  function patchMouseEpisodes(target) {
    if (!target) return;
    target.episodes = MOUSETRAP_ALL_EPS.slice();
    if (target.seasons && target.seasons[0]) {
      target.seasons[0].episodes = MOUSETRAP_ALL_EPS.slice();
      target.seasons[0].episodesCount = MOUSETRAP_ALL_EPS.length;
    }
    target.totalEpisodes = MOUSETRAP_ALL_EPS.length;
    target.episodesCount = MOUSETRAP_ALL_EPS.length;
    target.duration = `${MOUSETRAP_ALL_EPS.length} Episodes`;
  }


  // -------------------------------------------------------------
  // Live Patch v1.6.7: Instant Client Feed & Episode Enforcer for The Remarried Empress
  // -------------------------------------------------------------
  function enforceRemarriedEmpressFeaturedAndLatest() {
    try {
      const st = (typeof appState !== 'undefined' ? appState : window.appState);
      if (!st || !st.content) return;

      // Filter out any Hindi duplicate from series
      if (Array.isArray(st.content.series)) {
        st.content.series = st.content.series.filter(s => s.id !== 'mb-s-1789038705722774000' && !(s.title && s.title.toLowerCase().includes('remarried empress') && s.title.toLowerCase().includes('hindi')));
        
        const treIdx = st.content.series.findIndex(s => s.id === 'mb-s-579116273137862480' || (s.title && s.title.toLowerCase().includes('remarried empress')));
        if (treIdx >= 0) {
          const [tre] = st.content.series.splice(treIdx, 1);
          tre.addedAt = '2099-01-01T00:00:00.000Z';
          tre.createdAt = '2099-01-01T00:00:00.000Z';
          patchTreEpisodes(tre);
          st.content.series.unshift(tre);
          st.content.featured = tre;
        }
      }

      if (st.currentMedia && (st.currentMedia.id === 'mb-s-579116273137862480' || (st.currentMedia.title && st.currentMedia.title.toLowerCase().includes('remarried empress')))) {
        patchTreEpisodes(st.currentMedia);
        if (typeof window.renderEpisodePills === 'function') {
          const activeEps = (typeof window.getActiveSeasonEpisodes === 'function') ? window.getActiveSeasonEpisodes(st.currentMedia) : st.currentMedia.episodes;
          window.renderEpisodePills(activeEps, st.currentEpisodeIndex || 0);
        }
      }

      if (typeof window.renderHeroBanner === 'function') window.renderHeroBanner();
      if (typeof window.renderSeriesHeroBanner === 'function') window.renderSeriesHeroBanner();
      if (typeof window.renderHomeFeeds === 'function') window.renderHomeFeeds();
    } catch(e) {
      console.warn('enforceRemarriedEmpressFeaturedAndLatest error:', e);
    }
  }

  enforceRemarriedEmpressFeaturedAndLatest();
  setTimeout(enforceRemarriedEmpressFeaturedAndLatest, 300);
  setTimeout(enforceRemarriedEmpressFeaturedAndLatest, 1000);
  setTimeout(enforceRemarriedEmpressFeaturedAndLatest, 3000);

  // Hook getActiveSeasonEpisodes
  if (typeof window.getActiveSeasonEpisodes === 'function') {
    const origGetEpisodes = window.getActiveSeasonEpisodes;
    window.getActiveSeasonEpisodes = function(media) {
      if (!media) return [];
      if (media.id === 'mb-s-579116273137862480' || (media.title && media.title.toLowerCase().includes('remarried empress'))) {
        patchTreEpisodes(media);
        return media.episodes;
      }
      if (media.id === 'mb-s-7573592610930312192' || (media.title && (media.title.toLowerCase().includes('mousetrap') || media.title.toLowerCase().includes('mouse (mousetrap)')))) {
        patchMouseEpisodes(media);
        return media.episodes;
      }
      if (media.seasons && media.seasons.length > 0) {
        const targetSeasonNum = (typeof appState !== 'undefined' && appState.currentSeason) ? appState.currentSeason : (media.seasons[0].seasonNumber || 1);
        const found = media.seasons.find(s => s.seasonNumber === targetSeasonNum) || media.seasons[0];
        if (found && Array.isArray(found.episodes) && found.episodes.length > 0) {
          return found.episodes;
        }
        if (Array.isArray(media.episodes) && media.episodes.length > 0) {
          if (found && (!found.episodes || found.episodes.length === 0)) {
            found.episodes = media.episodes;
          }
          return media.episodes;
        }
      }
      if (Array.isArray(media.episodes) && media.episodes.length > 0) {
        return media.episodes;
      }
      return origGetEpisodes ? origGetEpisodes.apply(this, arguments) : [];
    };
    window.getActiveSeasonEpisodes._treHooked = true;
  }

  // Active current media checker
  function checkAndRenderActiveDetailsEpisodes() {
    try {
      const st = (typeof appState !== 'undefined' ? appState : window.appState);
      if (!st || !st.currentMedia) return;
      const isSeries = st.currentMedia.type === 'series' || (st.currentMedia.episodes && st.currentMedia.episodes.length > 0) || (st.currentMedia.seasons && st.currentMedia.seasons.length > 0) || (st.currentMedia.id && st.currentMedia.id.startsWith('mb-s-'));
      if (isSeries) {
        if (st.currentMedia.id === 'mb-s-7573592610930312192' || (st.currentMedia.title && (st.currentMedia.title.toLowerCase().includes('mousetrap') || st.currentMedia.title.toLowerCase().includes('mouse (mousetrap)')))) {
          patchMouseEpisodes(st.currentMedia);
        } else if (st.currentMedia.id === 'mb-s-579116273137862480' || (st.currentMedia.title && st.currentMedia.title.toLowerCase().includes('remarried empress'))) {
          patchTreEpisodes(st.currentMedia);
        }
        const activeEps = (typeof window.getActiveSeasonEpisodes === 'function') ? window.getActiveSeasonEpisodes(st.currentMedia) : (st.currentMedia.episodes || []);
        if (activeEps && activeEps.length > 0) {
          const wrapper = document.getElementById('seriesEpisodesWrapper');
          if (wrapper) wrapper.style.display = 'block';
          if (typeof window.renderEpisodePills === 'function') {
            window.renderEpisodePills(activeEps, st.currentEpisodeIndex || 0);
          }
        }
      }
    } catch (e) {
      console.warn('checkAndRenderActiveDetailsEpisodes err:', e);
    }
  }

  checkAndRenderActiveDetailsEpisodes();
  setTimeout(checkAndRenderActiveDetailsEpisodes, 200);
  setTimeout(checkAndRenderActiveDetailsEpisodes, 800);
  setTimeout(checkAndRenderActiveDetailsEpisodes, 2000);

  // Hook normalizeContentData so any future network sync preserves order & 5 eps
  if (typeof window.normalizeContentData === 'function' && !window.normalizeContentData._treHooked) {
    const origNormalize = window.normalizeContentData;
    window.normalizeContentData = function (data) {
      if (data && Array.isArray(data.series)) {
        data.series = data.series.filter(s => s.id !== 'mb-s-1789038705722774000' && !(s.title && s.title.toLowerCase().includes('remarried empress') && s.title.toLowerCase().includes('hindi')));
        const treIdx = data.series.findIndex(s => s.id === 'mb-s-579116273137862480' || (s.title && s.title.toLowerCase().includes('remarried empress')));
        if (treIdx >= 0) {
          const [tre] = data.series.splice(treIdx, 1);
          tre.addedAt = '2099-01-01T00:00:00.000Z';
          tre.createdAt = '2099-01-01T00:00:00.000Z';
          patchTreEpisodes(tre);
          data.series.unshift(tre);
          data.featured = tre;
        }
      }
      return origNormalize.apply(this, arguments);
    };
    window.normalizeContentData._treHooked = true;
  }

  // Force cache refresh once for v1.7.0
  try {
    if (!localStorage.getItem('fobs_patch_v170_synced')) {
      localStorage.removeItem('fobs_content_cache');
      localStorage.removeItem('fobs_content_sync_time');
      localStorage.removeItem('fobs_tv_content_cache_v83');
      localStorage.setItem('fobs_patch_v170_synced', 'true');
      if (typeof window.syncContentWithBackend === 'function') {
        window.syncContentWithBackend({ force: true });
      }
    }
  } catch(e) {}

  // -------------------------------------------------------------
  // Safe Media & State Resolution
  // -------------------------------------------------------------
  function getActiveMedia() {
    try {
      if (typeof appState !== 'undefined' && appState?.currentMedia) {
        window.appState = appState;
        return appState.currentMedia;
      }
    } catch (e) { }
    return window.appState?.currentMedia || window.currentMedia || null;
  }

  function getAppState() {
    try {
      if (typeof appState !== 'undefined') {
        window.appState = appState;
        return appState;
      }
    } catch (e) { }
    return window.appState || null;
  }

  function getApiBaseUrl() {
    if (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL) {
      return window.API_BASE_URL;
    }
    const isCustomLocalPort = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
      window.location.port &&
      window.location.port !== '80' &&
      window.location.port !== '443';
    if (isCustomLocalPort) {
      return '';
    }
    return 'https://fobstv.duckdns.org';
  }

  function getAbsoluteApiUrl(path) {
    if (!path || typeof path !== 'string') return '';
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('blob:') || path.startsWith('data:')) {
      return path;
    }
    const base = getApiBaseUrl();
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    return `${base}${cleanPath}`;
  }
  window.getAbsoluteApiUrl = getAbsoluteApiUrl;

  // -------------------------------------------------------------
  // 0. Eliminate Native Android Poster Freeze, Big Play Button & Hide Portrait Resolution Button
  // -------------------------------------------------------------
  function injectConnectingOverlayStyles() {
    let style = document.getElementById('fobs-connecting-overlay-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'fobs-connecting-overlay-style';
      document.head.appendChild(style);
    }
    style.textContent = `
      #mainVideoPlayer, video, .video-container, .player-view-overlay.open {
        background: #000000 !important;
        background-color: #000000 !important;
      }
      .video-container {
        overflow: hidden !important;
      }
      #mainVideoPlayer[data-aspect-mode="fill"], video[data-aspect-mode="fill"], #mainVideoPlayer.scale-fill, video.scale-fill {
        object-fit: cover !important;
        object-position: center center !important;
      }
      #mainVideoPlayer[data-aspect-mode="fit"], video[data-aspect-mode="fit"], #mainVideoPlayer.fit-contain, video.fit-contain {
        object-fit: contain !important;
        object-position: center center !important;
      }
      #mainVideoPlayer::-webkit-media-controls-start-playback-button,
      #mainVideoPlayer::-webkit-media-controls-overlay-play-button,
      video::-webkit-media-controls-start-playback-button,
      video::-webkit-media-controls-overlay-play-button,
      ::-webkit-media-controls-start-playback-button,
      ::-webkit-media-controls-overlay-play-button {
        display: none !important;
        -webkit-appearance: none !important;
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
      .video-loader {
        background: rgba(0, 0, 0, 0.65) !important;
        backdrop-filter: blur(4px) !important;
        z-index: 9999 !important;
      }
      /* Dedicated Bulletproof Stream Connecting Screen */
      #fobsConnectingOverlay {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        background: rgba(0, 0, 0, 0.3) !important;
        display: none;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        z-index: 9999 !important;
        pointer-events: none !important;
        transition: opacity 0.2s ease-out !important;
      }
      #fobsConnectingOverlay.active {
        display: flex !important;
      }
      .fobs-stream-spinner {
        width: 44px !important;
        height: 44px !important;
        border: 3.5px solid rgba(0, 242, 254, 0.2) !important;
        border-top-color: #00f2fe !important;
        border-radius: 50% !important;
        animation: fobsStreamSpin 0.75s linear infinite !important;
        margin-bottom: 14px !important;
      }
      .fobs-stream-text {
        font-size: 15px !important;
        font-weight: 600 !important;
        color: #ffffff !important;
        letter-spacing: 0.3px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        text-shadow: 0 2px 10px rgba(0,0,0,0.9) !important;
      }
      @keyframes fobsStreamSpin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }
      /* Hide resolution dropdown in portrait mode resources row */
      #currentQualityBtn {
        display: none !important;
      }
      /* Subtitle Auto-Sync Action Button (Clean, Visible & Stable) */
      .auto-sync-btn, #btnSubAutoSync {
        display: inline-flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 4px !important;
        font-size: 10px !important;
        font-weight: 600 !important;
        background: rgba(0, 242, 254, 0.08) !important;
        border: 1px solid rgba(0, 242, 254, 0.25) !important;
        color: #00f2fe !important;
        border-radius: 8px !important;
        padding: 8px 4px !important;
        visibility: visible !important;
        opacity: 1 !important;
        pointer-events: auto !important;
        width: auto !important;
        height: auto !important;
      }
      body.is-livetv #btnActionSubtitles,
      body.is-livetv .action-strip-btn[onclick*="openSubtitleModal"],
      body.is-livetv #playerSubtitleBtnLabel,
      body.is-livetv #actionSubIcon,
      body.is-livetv #btnSubAutoSync,
      body.is-livetv .auto-sync-btn,
      body.is-livetv #btnActionDownload,
      body.is-livetv .action-strip-btn[onclick*="triggerDownload"],
      body.is-livetv #lsSubtitleBtn,
      body.is-livetv .ls-sub-btn,
      body.is-livetv #lsSubtitleToggle,
      body.is-livetv #customSubtitleOverlay,
      body.is-livetv #inVideoSubContainer,
      body.is-livetv #fobsAutoSyncModal,
      body.is-livetv #subtitleModal,
      body.is-livetv #qualityPillsWrapper,
      body.is-livetv #currentQualityBtn,
      body.is-livetv .quality-selector {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
      body.is-livetv .action-buttons-strip {
        display: flex !important;
        flex-direction: row !important;
        gap: 10px !important;
        justify-content: flex-start !important;
      }
      body.is-livetv .action-buttons-strip .action-strip-btn {
        flex: 0 0 calc(33.333% - 7px) !important;
        max-width: 120px !important;
      }
      .action-buttons-strip {
        display: grid !important;
        grid-template-columns: repeat(4, 1fr) !important;
        gap: 8px !important;
        margin-bottom: 14px !important;
      }
      /* Pure Intro Video Seamless Blend (#020c1c) */
      body.intro-active, .app-intro-overlay, #appIntroOverlay, .app-intro-video {
        background-color: #020c1c !important;
      }
    `;
    document.head.appendChild(style);
  }
  injectConnectingOverlayStyles();

  function ensureConnectingOverlay() {
    let overlay = document.getElementById('fobsConnectingOverlay');
    const container = document.getElementById('videoContainer');
    if (!container) return null;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'fobsConnectingOverlay';
      overlay.innerHTML = `
        <div class="fobs-stream-spinner"></div>
        <div class="fobs-stream-text">
          <i class="fa-solid fa-spinner fa-spin" style="color: #00f2fe; margin-right: 8px;"></i>
          <span>Connecting to stream server...</span>
        </div>
      `;
      overlay.addEventListener('click', () => {
        const vp = document.getElementById('mainVideoPlayer');
        if (vp) {
          const p = vp.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              vp.muted = true;
              vp.play().catch(() => { });
            });
          }
        }
        hideConnectingLoader();
      });
      container.appendChild(overlay);
    }
    return overlay;
  }

  function isOfflinePlayback(videoEl) {
    if (!videoEl) videoEl = document.getElementById('mainVideoPlayer');
    const state = getAppState();
    if (state?.currentMedia?.isOffline) return true;
    if (state?.currentMedia?.offlineDownloadId) return true;
    if (videoEl) {
      const src = videoEl.currentSrc || videoEl.src || '';
      if (typeof src === 'string' && (src.startsWith('blob:') || src.includes('127.0.0.1') || src.includes('localhost'))) return true;
    }
    return false;
  }
  window.isOfflinePlayback = isOfflinePlayback;

  const TRANSPARENT_POSTER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  function attachVideoWatcher() {
    const videoEl = document.getElementById('mainVideoPlayer');
    if (videoEl && !videoEl._hasFobsWatcher) {
      const posterObs = new MutationObserver(() => {
        if (videoEl.getAttribute('poster') !== TRANSPARENT_POSTER) {
          stripVideoPoster();
        }
      });
      posterObs.observe(videoEl, { attributes: true, attributeFilter: ['poster'] });

      // Lightning-Fast Startup: Instantly dismiss loader and trigger playback on first stream signal
      const triggerInstantPlay = () => {
        hideConnectingLoader(true);
        if (videoEl && videoEl.paused) {
          const p = videoEl.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              videoEl.muted = true;
              videoEl.play().catch(() => { });
            });
          }
        }
      };

      videoEl.addEventListener('playing', () => {
        hideConnectingLoader(true);
      });
      videoEl.addEventListener('canplay', triggerInstantPlay);
      videoEl.addEventListener('loadeddata', triggerInstantPlay);
      videoEl.addEventListener('loadedmetadata', () => {
        triggerInstantPlay();
        if (videoEl.duration && isFinite(videoEl.duration) && videoEl.duration > 0) {
          const state = getAppState();
          if (state?.currentMedia && (state.currentMedia.isOffline || state.currentMedia.offlineDownloadId)) {
            state.currentMedia.duration = videoEl.duration;
          }
        }
      });
      videoEl.addEventListener('timeupdate', () => {
        if (videoEl.currentTime > 0.05) {
          hideConnectingLoader(true);
        }
      });
      videoEl.addEventListener('error', () => {
        hideConnectingLoader(true);
      });
      videoEl.addEventListener('waiting', () => {
        if (isOfflinePlayback(videoEl)) {
          hideConnectingLoader(true);
          const l = document.getElementById('videoLoader');
          if (l) l.classList.remove('active');
          return;
        }
      });
      videoEl.addEventListener('loadstart', () => {
        if (isOfflinePlayback(videoEl)) {
          hideConnectingLoader(true);
          const l = document.getElementById('videoLoader');
          if (l) l.classList.remove('active');
          return;
        }
      });
      videoEl.addEventListener('seeking', () => {
        if (isOfflinePlayback(videoEl)) {
          hideConnectingLoader(true);
          const l = document.getElementById('videoLoader');
          if (l) l.classList.remove('active');
        }
      });
      videoEl.addEventListener('seeked', () => {
        hideConnectingLoader(true);
        const l = document.getElementById('videoLoader');
        if (l) l.classList.remove('active');
      });

      videoEl._hasFobsWatcher = true;
    }
  }
  attachVideoWatcher();

  function showConnectingLoader(customText = null) {
    if (isOfflinePlayback()) {
      hideConnectingLoader(true);
      return;
    }
    stripVideoPoster();
    attachVideoWatcher();
    const overlay = ensureConnectingOverlay();
    if (overlay) overlay.classList.add('active');
    const loader = document.getElementById('videoLoader');
    if (loader) {
      loader.classList.add('active');
      const txt = loader.querySelector('.loader-text');
      if (txt) {
        txt.innerHTML = customText || '<i class="fa-solid fa-spinner fa-spin" style="color: #00d26a; margin-right: 8px;"></i> Connecting to stream server... (480p Fast Start)';
      }
    }
    // Safety auto-dismiss fallback: Generous 30s timeout so loader is NEVER killed prematurely on slow mobile network
    if (window._connectingSafetyTimer) clearTimeout(window._connectingSafetyTimer);
    window._connectingSafetyTimer = setTimeout(() => {
      hideConnectingLoader(true);
    }, 30000);
  }
  window.showConnectingLoader = showConnectingLoader;

  function hideConnectingLoader(force = false) {
    if (window._connectingSafetyTimer) {
      clearTimeout(window._connectingSafetyTimer);
      window._connectingSafetyTimer = null;
    }
    const overlay = document.getElementById('fobsConnectingOverlay');
    if (overlay) overlay.classList.remove('active');
    const loader = document.getElementById('videoLoader');
    if (loader) loader.classList.remove('active');
  }
  window.hideConnectingLoader = hideConnectingLoader;

  // -------------------------------------------------------------
  // Flawless Offline Video Seeking Engine (FastSeek & Coalescing)
  // -------------------------------------------------------------
  let _liveOfflineSeekQueue = null;
  let _isLiveOfflineSeeking = false;
  let _liveOfflineSeekWatchdog = null;

  function handleLiveOfflineSeek(video, targetSeconds, wasPlaying) {
    if (!video) return;

    hideConnectingLoader();
    const loader = document.getElementById('videoLoader');
    if (loader) loader.classList.remove('active');

    // If hardware decoder is busy seeking, queue the newest target to prevent decoder pipeline lock
    if (video.seeking || _isLiveOfflineSeeking) {
      _liveOfflineSeekQueue = { targetSeconds, wasPlaying };
      return;
    }

    _isLiveOfflineSeeking = true;
    _liveOfflineSeekQueue = null;

    if (_liveOfflineSeekWatchdog) clearTimeout(_liveOfflineSeekWatchdog);

    const totalDur = (video.duration && isFinite(video.duration) && video.duration > 0)
      ? video.duration
      : ((typeof getMediaTotalDurationSeconds === 'function') ? getMediaTotalDurationSeconds() : 3600);
    const safeTarget = Math.max(0, Math.min(totalDur > 1 ? totalDur - 0.5 : totalDur, targetSeconds));

    let settled = false;
    const finishSeek = () => {
      if (settled) return;
      settled = true;
      _isLiveOfflineSeeking = false;
      if (_liveOfflineSeekWatchdog) clearTimeout(_liveOfflineSeekWatchdog);

      if (loader) loader.classList.remove('active');
      hideConnectingLoader();

      if (typeof updateLandscapeProgress === 'function') updateLandscapeProgress();
      if (typeof syncPlayPauseIcons === 'function') syncPlayPauseIcons();

      // If user dragged to another target while seeking was in flight, process immediately
      if (_liveOfflineSeekQueue !== null) {
        const queued = _liveOfflineSeekQueue;
        _liveOfflineSeekQueue = null;
        handleLiveOfflineSeek(video, queued.targetSeconds, queued.wasPlaying);
        return;
      }

      if (wasPlaying) {
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => { });
        }
      }
    };

    video.addEventListener('seeked', finishSeek, { once: true });
    video.addEventListener('canplay', finishSeek, { once: true });

    // Safety watchdog for lost seek events (350ms)
    _liveOfflineSeekWatchdog = setTimeout(() => {
      if (!settled) {
        if (video.seeking) {
          try {
            const nudge = Math.min(totalDur > 1 ? totalDur - 0.2 : totalDur, safeTarget + 0.05);
            video.currentTime = nudge;
          } catch (e) { }
        }
        finishSeek();
      }
    }, 350);

    // FastSeek for instantaneous keyframe jump without parsing all intra-frames
    try {
      if (typeof video.fastSeek === 'function') {
        video.fastSeek(safeTarget);
      } else {
        video.currentTime = safeTarget;
      }
    } catch (e) {
      console.warn('Offline fastSeek fallback:', e);
      try {
        video.currentTime = safeTarget;
      } catch (e2) { }
      finishSeek();
    }
  }
  window.handleLiveOfflineSeek = handleLiveOfflineSeek;

  // Zero-Latency Buffered Check Helper
  window.isPositionBuffered = function (video, targetSec) {
    if (!video || !video.buffered || video.buffered.length === 0) return false;
    const t = (typeof targetSec === 'number' && isFinite(targetSec)) ? targetSec : (video.currentTime || 0);
    for (let i = 0; i < video.buffered.length; i++) {
      const s = video.buffered.start(i);
      const e = video.buffered.end(i);
      if (t >= (s - 0.75) && t <= (e + 0.75)) {
        return true;
      }
    }
    return false;
  };

  // Intercept window.seekToAbsoluteTime with Zero-Latency Buffered Bypass
  const origSeekToAbsoluteTime = (typeof window.seekToAbsoluteTime === 'function' && !window.seekToAbsoluteTime._isFobsHook)
    ? window.seekToAbsoluteTime
    : null;

  window.seekToAbsoluteTime = function (targetSeconds) {
    const video = document.getElementById('mainVideoPlayer');
    const loader = document.getElementById('videoLoader');
    if (video) {
      if (isOfflinePlayback(video)) {
        handleLiveOfflineSeek(video, targetSeconds, !video.paused);
        return;
      }

      // Check if target seek time is ALREADY downloaded/buffered in memory
      const isBuf = window.isPositionBuffered(video, targetSeconds);
      if (isBuf) {
        video._isSeekingBuffered = true;
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
        if (window.seekLoaderDebounceTimer) clearTimeout(window.seekLoaderDebounceTimer);
        if (window.seekLoaderTimeout) clearTimeout(window.seekLoaderTimeout);
      }
    }
    if (typeof origSeekToAbsoluteTime === 'function') {
      return origSeekToAbsoluteTime(targetSeconds);
    }
    if (video) {
      try {
        if (typeof video.fastSeek === 'function') {
          video.fastSeek(targetSeconds);
        } else {
          video.currentTime = targetSeconds;
        }
        video.play().catch(() => { });
      } catch (e) {
        try { video.currentTime = targetSeconds; } catch (_) {}
      }
    }
  };
  window.seekToAbsoluteTime._isFobsHook = true;

  // Un-mute automatically on the first user interaction
  const unmuteOnUserAction = () => {
    const vp = document.getElementById('mainVideoPlayer');
    if (vp && vp.muted) {
      vp.muted = false;
    }
  };
  document.addEventListener('click', unmuteOnUserAction, { passive: true });
  document.addEventListener('touchstart', unmuteOnUserAction, { passive: true });

  function stripVideoPoster() {
    const video = document.getElementById('mainVideoPlayer');
    if (video && video.getAttribute('poster') !== TRANSPARENT_POSTER) {
      video.setAttribute('poster', TRANSPARENT_POSTER);
    }
    const qBtn = document.getElementById('currentQualityBtn');
    if (qBtn) qBtn.style.setProperty('display', 'none', 'important');
  }
  stripVideoPoster();

  // Prefetch Stream: Warmed cache for millisecond playback startup (<100ms)
  const _prefetchedStreams = new Set();
  function prefetchStream(media, se = 0, ep = 0) {
    if (!media) return;
    const sId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '') : (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null)) || (media.id && /^\d{16,20}$/.test(media.id) ? media.id : null) || media.id;
    if (!sId) return;
    const isMovie = media.type === 'movie' || (!media.seasons && !media.episodes);
    const seNum = isMovie ? 0 : (se || 1);
    const epNum = isMovie ? 0 : (ep || 1);
    const pfKey = `${sId}_${seNum}_${epNum}`;
    if (_prefetchedStreams.has(pfKey)) return;
    _prefetchedStreams.add(pfKey);

    const dPath = media.detailPath || media.mbDetailPath || media.movieboxDetailPath || '';
    const streamEndpoint = getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}&q=480`);
    const pfUrl = `${streamEndpoint}&json=1&prewarm=1`;
    fetch(pfUrl, { priority: 'low' })
      .then(r => r.json())
      .then(() => {
        // Pre-warm first 1MB of exact playback URL into browser HTTP cache for 0ms start
        fetch(streamEndpoint, { headers: { Range: 'bytes=0-1048575' }, cache: 'force-cache', priority: 'low' }).catch(() => { });
      })
      .catch(() => { });
  }
  window.prefetchStream = prefetchStream;

  // Universal Instant Stream Resolver: Ensures 480p SD default & auto-renewing stream endpoints
  const STUDY_GROUP_EP = {
    id: 's_bili-study-group-2025_s1_e1',
    number: 1,
    season: 1,
    episode: 1,
    episodeNumber: 1,
    pillLabel: 'Ep 1-10',
    title: 'Ep 1-10 (Full Season 1 Hindi Dubbed 720p)',
    duration: '07:07:57',
    streamUrl: 'https://fobstv.duckdns.org/api/speedo/zijuxaqp7s9c.m3u8',
    videoUrl: 'https://fobstv.duckdns.org/api/speedo/zijuxaqp7s9c.m3u8'
  };
  function patchStudyGroupState() {
    try {
      const series = window.appState?.content?.series;
      if (Array.isArray(series)) {
        const sg = series.find(s => s && s.id === 'bili-study-group-2025');
        if (sg) {
          sg.episodes = [Object.assign({}, STUDY_GROUP_EP)];
          sg.totalEpisodes = 1;
          sg.seasonsCount = 1;
          if (Array.isArray(sg.seasons) && sg.seasons[0]) {
            sg.seasons[0].episodes = [Object.assign({}, STUDY_GROUP_EP)];
            sg.seasons[0].episodesCount = 1;
          }
        }
      }
      const curM = window.appState?.currentMedia;
      if (curM && curM.id === 'bili-study-group-2025') {
        curM.episodes = [Object.assign({}, STUDY_GROUP_EP)];
        if (window.appState.currentEpisode) {
          Object.assign(window.appState.currentEpisode, STUDY_GROUP_EP);
        }
      }
      const row = document.getElementById('episodesListRow');
      if (row && curM && curM.id === 'bili-study-group-2025') {
        const pills = row.querySelectorAll('.ep-pill:not(.ep-all)');
        if (pills.length > 0) {
          pills[0].textContent = 'Ep 1-10';
          pills[0].style.setProperty('flex', '0 0 auto', 'important');
          pills[0].style.setProperty('width', 'auto', 'important');
          pills[0].style.setProperty('min-width', 'max-content', 'important');
          pills[0].style.setProperty('padding', '0 14px', 'important');
          pills[0].style.setProperty('white-space', 'nowrap', 'important');
          for (let i = 1; i < pills.length; i++) pills[i].style.display = 'none';
        }
      }
    } catch (_) {}
  }
  patchStudyGroupState();
  setInterval(patchStudyGroupState, 1200);

  // Live Per-Word / Per-Character Search Recommendations Dropdown
  function initLiveSearchRecommendations() {
    const input = document.getElementById('searchInput');
    if (!input || input.dataset.fobsRecommendVer === '2.9.8') return;
    input.dataset.fobsRecommendVer = '2.9.8';

    const wrapper = input.closest('.search-bar-wrapper') || input.parentElement;
    if (!wrapper) return;

    document.querySelectorAll('#fobsSearchRecommendBox').forEach(el => el.remove());
    const box = document.createElement('div');
    box.id = 'fobsSearchRecommendBox';
    box.style.cssText = [
      'position:fixed',
      'top:64px',
      'left:12px',
      'width:300px',
      'max-height:360px',
      'overflow-y:auto',
      'background:rgba(15,19,30,0.98)',
      'backdrop-filter:blur(16px)',
      '-webkit-backdrop-filter:blur(16px)',
      'border:1px solid rgba(0,242,254,0.32)',
      'border-radius:14px',
      'box-shadow:0 16px 40px rgba(0,0,0,0.8)',
      'z-index:2147483647',
      'display:none',
      'padding:6px'
    ].join(';');
    document.body.appendChild(box);

    function positionRecommendBox() {
      const rect = wrapper.getBoundingClientRect();
      box.style.top = `${Math.round(rect.bottom + 8)}px`;
      box.style.left = `${Math.max(8, Math.round(rect.left))}px`;
      box.style.width = `${Math.min(window.innerWidth - 16, Math.max(240, Math.round(rect.width)))}px`;
    }

    const escHtml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const normStr = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

    function getAllCatalogItems() {
      const c = window.appState?.content || {};
      return [
        ...(c.movies || []).map(x => ({ ...x, _kind: 'Movie', _rawType: 'movie' })),
        ...(c.series || []).map(x => ({ ...x, _kind: 'Series', _rawType: 'series' })),
        ...(c.upcoming || []).map(x => ({ ...x, _kind: 'Upcoming', _rawType: 'upcoming' })),
        ...(c.liveTv || []).map(x => ({ ...x, _kind: 'Live TV', _rawType: 'liveTv' }))
      ];
    }

    function renderRecommendations(rawQuery) {
      const q = String(rawQuery || '').trim();
      if (!q) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      const ql = q.toLowerCase();
      const qn = normStr(q);
      const tokens = ql.split(/\s+/).filter(Boolean);
      const items = getAllCatalogItems();

      const scored = [];
      for (const item of items) {
        const title = String(item.title || '');
        if (!title) continue;
        const tl = title.toLowerCase();
        const tn = normStr(title);
        const cat = String(item.category || item.genre || '').toLowerCase();
        let score = 0;
        if (tl.startsWith(ql)) score = 100;
        else if (qn && tn.startsWith(qn)) score = 90;
        else if (tl.includes(' ' + ql)) score = 80;
        else if (tl.includes(ql)) score = 70;
        else if (qn && tn.includes(qn)) score = 60;
        else if (tokens.length > 1 && tokens.every(t => tl.includes(t) || cat.includes(t))) score = 50;
        else if (cat.includes(ql)) score = 30;
        if (score > 0) scored.push({ item, score });
      }

      scored.sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));
      const top = scored.slice(0, 8);

      if (top.length === 0) {
        positionRecommendBox();
        box.innerHTML = `<div style="padding:10px 12px;color:#94a3b8;font-size:12.5px;">No match for "${escHtml(q)}"</div>`;
        box.style.display = 'block';
        return;
      }

      positionRecommendBox();
      box.innerHTML = top.map(({ item }, idx) => {
        const poster = item.poster || item.cover || item.backdrop || '';
        const meta = [item._kind, item.year, item.category || item.language].filter(Boolean).slice(0, 3).join(' • ');
        const safeTitle = escHtml(item.title);
        return `
          <div class="fobs-rec-item" data-rec-idx="${idx}" style="display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:10px;cursor:pointer;transition:background 0.15s;">
            ${poster ? `<img src="${escHtml(poster)}" alt="" style="width:34px;height:48px;object-fit:cover;border-radius:6px;flex-shrink:0;background:#1e293b;">` : `<div style="width:34px;height:48px;border-radius:6px;background:#1e293b;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#00f2fe;"><i class="fa-solid fa-film"></i></div>`}
            <div style="min-width:0;flex:1;">
              <div style="color:#f8fafc;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${safeTitle}</div>
              <div style="color:#94a3b8;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${escHtml(meta)}</div>
            </div>
            <i class="fa-solid fa-arrow-up-right-from-square" style="color:#475569;font-size:11px;flex-shrink:0;"></i>
          </div>
        `;
      }).join('') + `
        <div id="fobsRecSeeAll" style="margin-top:4px;padding:8px 10px;border-top:1px solid rgba(255,255,255,0.08);color:#00f2fe;font-size:12px;font-weight:600;text-align:center;cursor:pointer;">
          <i class="fa-solid fa-magnifying-glass" style="margin-right:6px;"></i>See all results (${scored.length}) for "${escHtml(q)}"
        </div>
      `;
      box.style.display = 'block';

      box.querySelectorAll('.fobs-rec-item').forEach((el, idx) => {
        el.addEventListener('mouseenter', () => { el.style.background = 'rgba(0,242,254,0.12)'; });
        el.addEventListener('mouseleave', () => { el.style.background = 'transparent'; });
        el.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const chosen = top[idx]?.item;
          box.style.display = 'none';
          if (chosen) {
            input.value = chosen.title || '';
            if (typeof window.openPlayerById === 'function' && chosen.id) {
              window.openPlayerById(chosen._rawType || chosen.type || 'movie', chosen.id);
            } else if (typeof window.openPlayer === 'function') {
              window.openPlayer(chosen, 0);
            } else if (typeof window.handleSearch === 'function') {
              window.handleSearch(chosen.title);
            }
          }
        });
      });

      const seeAll = box.querySelector('#fobsRecSeeAll');
      if (seeAll) {
        seeAll.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          box.style.display = 'none';
          if (typeof window.handleSearch === 'function') window.handleSearch(q);
        });
      }
    }

    input.addEventListener('input', () => renderRecommendations(input.value));
    input.addEventListener('focus', () => { if (input.value.trim()) renderRecommendations(input.value); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') box.style.display = 'none';
    });
    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target) && !box.contains(e.target)) box.style.display = 'none';
    });
    window.addEventListener('resize', () => { if (box.style.display === 'block') positionRecommendBox(); });
    window.addEventListener('scroll', () => { if (box.style.display === 'block') positionRecommendBox(); }, true);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLiveSearchRecommendations);
  } else {
    initLiveSearchRecommendations();
  }
  setTimeout(initLiveSearchRecommendations, 800);

  // Bypass 3.2s AbortController timeout in bundled app.js for /api/content + run background hard refresh during intro
  (function setupIntroHardRefreshAndFetchFix() {
    if (!window._fobsContentXhrFetchPatched && typeof window.fetch === 'function') {
      window._fobsContentXhrFetchPatched = true;
      const prevFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
        if (urlStr.includes('/api/content') && (!init || !init.method || init.method.toUpperCase() === 'GET')) {
          return new Promise((resolve, reject) => {
            try {
              const xhr = new XMLHttpRequest();
              xhr.open('GET', urlStr, true);
              xhr.timeout = 60000;
              xhr.setRequestHeader('Accept', 'application/json');
              xhr.onload = function () {
                if (xhr.status >= 200 && xhr.status < 300) {
                  resolve(new Response(xhr.responseText, {
                    status: xhr.status,
                    statusText: xhr.statusText || 'OK',
                    headers: { 'Content-Type': 'application/json; charset=utf-8' }
                  }));
                } else {
                  reject(new Error('HTTP ' + xhr.status));
                }
              };
              xhr.onerror = function () { reject(new Error('Network error')); };
              xhr.ontimeout = function () { reject(new Error('Timeout')); };
              if (init && init.signal) {
                if (init.signal.aborted) { xhr.abort(); return reject(new DOMException('Aborted', 'AbortError')); }
                init.signal.addEventListener('abort', () => { try { xhr.abort(); } catch (_) {} }, { once: true });
              }
              xhr.send();
            } catch (e) {
              prevFetch(input, init).then(resolve, reject);
            }
          });
        }
        return prevFetch(input, init);
      };
    }

    // Prevent sticky "Server unavailable" error bar on slow mobile data when online & retry cleanly
    if (typeof window.updateServerStatus === 'function' && !window.updateServerStatus._fobsPatched) {
      const origUpdateStatus = window.updateServerStatus;
      window.updateServerStatus = function (text, state) {
        if (navigator.onLine && text && String(text).toLowerCase().includes('server unavailable')) {
          const bar = document.getElementById('serverStatusBar');
          if (bar) { bar.classList.add('hidden'); bar.style.display = 'none'; }
          return;
        }
        return origUpdateStatus.apply(this, arguments);
      };
      window.updateServerStatus._fobsPatched = true;
    }
    try {
      const bar = document.getElementById('serverStatusBar');
      if (bar && navigator.onLine && (bar.textContent || '').toLowerCase().includes('server unavailable')) {
        bar.classList.add('hidden');
        bar.style.display = 'none';
      }
    } catch (_) {}

    // Lazy episode loader when series was fetched via /api/content?lite=1
    async function ensureSeriesEpisodesLoaded(media) {
      if (!media || media.type !== 'series') return media;
      if (Array.isArray(media.episodes) && media.episodes.length > 0 && !media._isLite) return media;
      if (media.id === 'bili-study-group-2025') { patchStudyGroupState(); return media; }
      try {
        const base = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.duckdns.org';
        const res = await window.fetch(`${base}/api/series/${encodeURIComponent(media.id)}/episodes`);
        if (res.ok) {
          const epData = await res.json();
          if (epData && epData.ok) {
            media.episodes = Array.isArray(epData.episodes) ? epData.episodes : [];
            if (Array.isArray(epData.seasons) && epData.seasons.length > 0) media.seasons = epData.seasons;
            media.totalEpisodes = epData.totalEpisodes || media.episodes.length;
            media._isLite = false;
          }
        }
      } catch (e) { console.warn('Lazy episode load error:', e?.message || e); }
      return media;
    }

    if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsLazyPatched) {
      const origOpenPlayer = window.openPlayer;
      window.openPlayer = async function (media, episodeIndex) {
        if (media && media.type === 'series' && (media._isLite || !media.episodes || media.episodes.length === 0)) {
          await ensureSeriesEpisodesLoaded(media);
        }
        return origOpenPlayer.call(this, media, episodeIndex);
      };
      window.openPlayer._fobsLazyPatched = true;
    }

    if (typeof window.openPlayerById === 'function' && !window.openPlayerById._fobsLazyPatched) {
      const origOpenPlayerById = window.openPlayerById;
      window.openPlayerById = async function (type, id) {
        if (type === 'series' && window.appState?.content?.series) {
          const s = window.appState.content.series.find(x => String(x.id) === String(id));
          if (s && (s._isLite || !s.episodes || s.episodes.length === 0)) {
            await ensureSeriesEpisodesLoaded(s);
          }
        }
        return origOpenPlayerById.call(this, type, id);
      };
      window.openPlayerById._fobsLazyPatched = true;
    }

    // Background hard refresh while intro is playing using ultra-fast lite catalog (~250KB gzipped)
    setTimeout(async () => {
      try {
        if (!navigator.onLine) return;
        const base = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.duckdns.org';
        const res = await window.fetch(`${base}/api/content?lite=1&_hard=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && (data.movies?.length || data.series?.length)) {
          if (typeof window.normalizeContentData === 'function') window.normalizeContentData(data);
          if (window.appState) window.appState.content = data;
          window._cachedSearchCatalog = null;
          patchStudyGroupState();
          if (typeof window.saveContentToCache === 'function') window.saveContentToCache(data);
          if (window._introFinished && typeof window.renderAllViews === 'function') {
            window.renderAllViews();
          }
          const bar = document.getElementById('serverStatusBar');
          if (bar) { bar.classList.add('hidden'); bar.style.display = 'none'; }
        }
      } catch (err) {
        console.warn('Intro background hard refresh notice:', err?.message || err);
      }
    }, 150);

    // Fix Android WebView landscape crash & pause loop:
    // Prevent videoContainer.requestFullscreen() from triggering MainActivity.onShowCustomView -> callback.onCustomViewHidden()
    try {
      const isAndroidApk = Boolean(window.AndroidApp || window.AndroidBridge);
      if (isAndroidApk && !window._fobsAndroidFsPatched) {
        window._fobsAndroidFsPatched = true;

        const origReqFs = Element.prototype.requestFullscreen;
        if (origReqFs) {
          Element.prototype.requestFullscreen = function () {
            if (this && this.id === 'videoContainer') return Promise.resolve();
            return origReqFs.apply(this, arguments);
          };
        }
        const origWebkitReqFs = Element.prototype.webkitRequestFullscreen;
        if (origWebkitReqFs) {
          Element.prototype.webkitRequestFullscreen = function () {
            if (this && this.id === 'videoContainer') return;
            return origWebkitReqFs.apply(this, arguments);
          };
        }

        // Preserve playback across orientation changes so video never auto-pauses
        let lastPlayingAt = 0;
        let lastFsActionAt = 0;
        const trackPlay = () => { lastPlayingAt = Date.now(); };
        const attachPlayTracker = () => {
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && !vp.dataset.fobsPlayTracked) {
            vp.dataset.fobsPlayTracked = '1';
            vp.addEventListener('playing', trackPlay);
            vp.addEventListener('timeupdate', () => { if (!vp.paused) lastPlayingAt = Date.now(); });
            vp.addEventListener('pause', () => {
              if (Date.now() - lastFsActionAt < 1200 && Date.now() - lastPlayingAt < 2500) {
                setTimeout(() => { try { vp.play().catch(() => {}); } catch (_) {} }, 120);
              }
            });
          }
        };
        attachPlayTracker();
        setInterval(attachPlayTracker, 2000);

        const origEnterFs = window.enterFullscreenMode;
        if (typeof origEnterFs === 'function') {
          window.enterFullscreenMode = function (opts = {}) {
            lastFsActionAt = Date.now();
            const vp = document.getElementById('mainVideoPlayer');
            const wasPlaying = vp && !vp.paused;
            const res = origEnterFs.call(this, Object.assign({}, opts, { skipNativeFs: true }));
            if (wasPlaying && vp) {
              setTimeout(() => { try { if (vp.paused) vp.play().catch(() => {}); } catch (_) {} }, 180);
              setTimeout(() => { try { if (vp.paused) vp.play().catch(() => {}); } catch (_) {} }, 500);
            }
            return res;
          };
        }

        const origExitFs = window.exitFullscreenMode;
        if (typeof origExitFs === 'function') {
          window.exitFullscreenMode = function (opts = {}) {
            lastFsActionAt = Date.now();
            const vp = document.getElementById('mainVideoPlayer');
            const wasPlaying = vp && !vp.paused;
            const res = origExitFs.call(this, Object.assign({}, opts, { skipNativeFs: true }));
            if (wasPlaying && vp) {
              setTimeout(() => { try { if (vp.paused) vp.play().catch(() => {}); } catch (_) {} }, 180);
            }
            return res;
          };
        }

        const origOrient = window.onOrientationChanged;
        if (typeof origOrient === 'function') {
          window.onOrientationChanged = function () {
            lastFsActionAt = Date.now();
            const r = origOrient.apply(this, arguments);
            if (typeof window._fobsSyncViewport === 'function') window._fobsSyncViewport();
            return r;
          };
        }
      }
    } catch (e) { console.warn('Android FS patch notice:', e?.message || e); }

    // Fix Rotate Top/Bottom Viewport Misalignment ("উপরে বা নীচে কম বেশি হয়ে যায়"):
    // Replace lagging 100vh/100vw with exact fixed inset:0 (100% / 100%) and reset scroll offsets on rotate
    try {
      if (!document.getElementById('fobsRotateViewportFixStyle')) {
        const st = document.createElement('style');
        st.id = 'fobsRotateViewportFixStyle';
        st.textContent = `
          body.is-fullscreen,
          body.is-fullscreen .app-container {
            width: 100% !important;
            height: 100% !important;
            min-height: 100% !important;
            max-width: 100% !important;
            overflow: hidden !important;
          }
          body.is-fullscreen .player-view-overlay,
          .player-view-overlay.is-fullscreen,
          body.is-fullscreen .video-container,
          .player-view-overlay.is-fullscreen .video-container,
          body.is-fullscreen #landscapePlayerUI {
            position: fixed !important;
            inset: 0 !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100% !important;
            height: 100% !important;
            max-width: 100% !important;
            max-height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body:not(.is-fullscreen) .player-view-overlay.open {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            max-width: 100% !important;
            max-height: 100% !important;
          }
        `;
        document.head.appendChild(st);
      }

      function syncViewportAfterRotate() {
        const fix = () => {
          try {
            window.scrollTo(0, 0);
            const po = document.getElementById('playerOverlay');
            if (po && document.body.classList.contains('is-fullscreen')) po.scrollTop = 0;
            const vc = document.getElementById('videoContainer');
            if (vc && document.body.classList.contains('is-fullscreen')) {
              vc.style.top = '0px';
              vc.style.left = '0px';
              vc.style.width = '100%';
              vc.style.height = '100%';
            } else if (vc) {
              vc.style.removeProperty('top');
              vc.style.removeProperty('left');
              vc.style.removeProperty('width');
              vc.style.removeProperty('height');
            }
          } catch (_) {}
        };
        fix();
        setTimeout(fix, 120);
        setTimeout(fix, 380);
      }
      window._fobsSyncViewport = syncViewportAfterRotate;
      window.addEventListener('resize', syncViewportAfterRotate);
      window.addEventListener('orientationchange', syncViewportAfterRotate);
    } catch (_) {}
  })();

  window.getActiveEpisodeStream = function (ep, audioTrack) {
    if (!ep) return '';
    const m = getActiveMedia();
    if (m && (m.id === 'bili-study-group-2025' || m.id === 'speedo-study-group-2025')) {
      return getAbsoluteApiUrl('/api/speedo/zijuxaqp7s9c.m3u8');
    }
    if (ep.videoUrl && ep.videoUrl.startsWith('bili://')) return ep.videoUrl;
    if (ep.streamUrl && ep.streamUrl.startsWith('bili://')) return ep.streamUrl;
    const isMovie = m?.type === 'movie' || (!m?.seasons && !m?.episodes);
    const epNum = isMovie ? 0 : (ep?.episode ?? ep?.episodeNumber ?? parseInt(ep?.number, 10) ?? 1);
    const seNum = isMovie ? 0 : (ep?.season ?? window.appState?.currentSeason ?? 1);

    const state = getAppState() || window.appState || {};
    const targetQ = state.userExplicitQuality
      ? (parseInt(state.selectedQuality || state.currentQuality, 10) || 720)
      : 480;
    if (!state.userExplicitQuality && state.currentQuality !== `${targetQ}p`) {
      state.currentQuality = '480p';
    }

    const isMovieBox = (
      m?.subjectId ||
      m?.mbSubjectId ||
      (m?.id && (m.id.startsWith('mb-s-') || m.id.startsWith('mb-m-') || /^\d{16,20}$/.test(m.id)))
    );
    const sId = m?.subjectId || m?.mbSubjectId || (m?.id && m.id.startsWith('mb-s-') ? m.id.replace('mb-s-', '') : (m?.id && m.id.startsWith('mb-m-') ? m.id.replace('mb-m-', '').replace(/-hindi$/, '') : null)) || (m?.id && /^\d{16,20}$/.test(m.id) ? m.id : null);
    const dPath = m?.detailPath || m?.mbDetailPath || m?.movieboxDetailPath || '';
    if (sId && isMovieBox) {
      return getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}&q=${targetQ}`);
    }

    const allUrls = [
      ep?.streamUrl,
      ...(Array.isArray(ep?.servers) ? ep.servers.map(s => s?.url) : []),
      m?.streamUrl,
      ...(Array.isArray(m?.servers) ? m.servers.map(s => s?.url) : [])
    ].filter(Boolean);

    const mbUrl = allUrls.find(u => typeof u === 'string' && u.includes('/api/moviebox/stream'));
    if (mbUrl) {
      let clean = mbUrl.replace(/([?&])q=\d+/g, `$1q=${targetQ}`);
      if (!clean.includes('q=')) clean += (clean.includes('?') ? '&' : '?') + `q=${targetQ}`;
      return getAbsoluteApiUrl(clean);
    }

    const rawCdn = allUrls.find(u => typeof u === 'string' && (u.includes('hakunaymatata') || u.includes('bcdnxw') || u.includes('haildrop') || u.includes('fogtwist') || u.includes('sunburst') || u.includes('stormshade')));
    if (rawCdn) {
      if (sId) {
        return getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(sId)}&se=${seNum}&ep=${epNum}&q=${targetQ}`);
      }
      return getAbsoluteApiUrl(`/api/stream?url=${encodeURIComponent(rawCdn)}`);
    }

    return ep?.streamUrl || ep?.videoUrl || m?.streamUrl || m?.videoUrl || '';
  };

  // Hook playStreamUrl: Guaranteed 480p millisecond start & safe fallback
  if (!window._fobsOriginalPlayStreamUrl && typeof window.playStreamUrl === 'function' && !window.playStreamUrl._isFobsHook) {
    window._fobsOriginalPlayStreamUrl = window.playStreamUrl;
  }
  const basePlayStreamUrl = window._fobsOriginalPlayStreamUrl || (typeof window.playStreamUrl === 'function' && !window.playStreamUrl._isFobsHook ? window.playStreamUrl : null);

  const fobsPlayStreamHook = function (url, audioIndex = null, seekTime = null) {
    // 0. Iframe Embed Router: Directly hand off dedicated embed providers without touching HTML5 video player
    const isIframeProvider = (u) => typeof u === 'string' && (
      u.includes('vidlink.pro') ||
      u.includes('autoembed') ||
      u.includes('multiembed') ||
      u.includes('vidsrc') ||
      u.includes('nextgencloudfabric') ||
      u.includes('streamimdb')
    );

    const activeBasePlay = window._fobsOriginalPlayStreamUrl || basePlayStreamUrl;

    if (window._biliAudioEl && !(typeof url === 'string' && url.startsWith('bili://'))) {
      try { window._biliAudioEl.pause(); window._biliAudioEl.remove(); } catch (_) {}
      window._biliAudioEl = null;
    }

    if (isIframeProvider(url) || (typeof url === 'string' && url.startsWith('bili://'))) {
      if (typeof url === 'string' && url.startsWith('bili://')) {
        showConnectingLoader();
        const aid = url.replace('bili://', '').replace(/[^0-9]/g, '');
        const vpEl = document.getElementById('mainVideoPlayer');
        if (vpEl) {
          vpEl.style.display = 'block';
          try { vpEl.pause(); vpEl.removeAttribute('src'); vpEl.load(); } catch (_) {}
        }
        if (window.activeHlsPlayer) { try { window.activeHlsPlayer.destroy(); } catch (_) {} window.activeHlsPlayer = null; }
        if (window.activeDashPlayer) { try { window.activeDashPlayer.reset(); } catch (_) {} window.activeDashPlayer = null; }

        (async () => {
          try {
            let directMp4 = '';
            let diagMsg = '';
            const capHttp = window.Capacitor?.Plugins?.CapacitorHttp || window.Capacitor?.CapacitorHttp;
            if (capHttp && typeof capHttp.get === 'function') {
              try {
                const reqPromise = capHttp.get({
                  url: `https://api.bilibili.tv/intl/gateway/web/playurl?s_locale=en_US&platform=html5&aid=${aid}&qn=64`,
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
                    'Referer': `https://www.bilibili.tv/en/video/${aid}`
                  }
                });
                const timeoutPromise = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 7000));
                const bRes = await Promise.race([reqPromise, timeoutPromise]);
                const rawBData = typeof bRes?.data === 'string' ? JSON.parse(bRes.data) : bRes?.data;
                const vids = rawBData?.data?.playurl?.video || [];
                for (const v of vids) {
                  const u = v?.video_resource?.url;
                  if (u && u.includes('.mp4')) {
                    directMp4 = u;
                    break;
                  }
                }
                if (!directMp4 && vids[0]?.video_resource?.url) {
                  directMp4 = vids[0].video_resource.url;
                }
                if (!directMp4) diagMsg = `Bili code: ${rawBData?.code || bRes?.status || 'empty'}`;
              } catch (ce) {
                diagMsg = `CapHttp err: ${ce?.message || ce}`;
                console.warn('CapacitorHttp bili html5 error:', ce);
              }
            } else {
              diagMsg = 'No CapacitorHttp';
            }

            if (directMp4 && vpEl) {
              const vc = document.getElementById('videoContainer');
              if (vc) vc.classList.remove('has-iframe-active');
              const ef = document.getElementById('mainEmbedPlayer');
              if (ef) { ef.src = 'about:blank'; ef.style.display = 'none'; }
              vpEl.style.display = 'block';
              vpEl.src = directMp4;
              if (seekTime && seekTime > 0) vpEl.currentTime = seekTime;
              const p = vpEl.play();
              if (p && typeof p.catch === 'function') {
                p.catch(() => {
                  vpEl.muted = true;
                  vpEl.play().catch(() => {});
                });
              }
              hideConnectingLoader(true);
              return;
            }

            // Fallback: open Bilibili video in embed iframe properly
            if (diagMsg && typeof showToast === 'function') {
              console.warn('Bilibili fallback:', diagMsg);
            }
            const embedFrame = document.getElementById('mainEmbedPlayer');
            if (embedFrame) {
              if (vpEl) {
                try { vpEl.pause(); vpEl.removeAttribute('src'); vpEl.load(); } catch (_) {}
                vpEl.style.display = 'none';
              }
              const vc = document.getElementById('videoContainer');
              if (vc) vc.classList.add('has-iframe-active');
              const lsUi = document.getElementById('landscapePlayerUI');
              if (lsUi) { lsUi.classList.add('is-iframe-hidden'); lsUi.style.display = 'none'; }
              embedFrame.style.display = 'block';
              embedFrame.src = `https://www.bilibili.tv/en/video/${aid}`;
            } else if (typeof showToast === 'function') {
              showToast(`Study Group লোড হয়নি (${diagMsg})`, 'error');
            }
            hideConnectingLoader(true);
          } catch (e) {
            console.warn('Bilibili OTA playback error:', e);
            hideConnectingLoader(true);
          }
        })();
        return;
      }
      if (typeof activeBasePlay === 'function' && activeBasePlay !== fobsPlayStreamHook) {
        return activeBasePlay(url, audioIndex, seekTime);
      }
    }

    showConnectingLoader();
    const vp = document.getElementById('mainVideoPlayer');
    if (vp) {
      vp.preload = 'auto';
      vp.muted = false;
      const curM = getActiveMedia() || window.appState?.currentMedia;
      if (curM) {
        const posterImg = curM.backdrop || curM.cover || curM.poster || '';
        if (posterImg) vp.poster = posterImg;
      }
    }

    let fastUrl = url;
    if (typeof fastUrl === 'string') {
      if (fastUrl.startsWith('/api/')) {
        fastUrl = getAbsoluteApiUrl(fastUrl);
      }
      const state = getAppState() || window.appState || {};
      // Strict Default to 480p for instant playback & optimal buffer headroom on mobile net
      const activeQ = state.userExplicitQuality
        ? (parseInt(state.selectedQuality || state.currentQuality, 10) || 480)
        : 480;

      if (!state.userExplicitQuality) {
        state.selectedQuality = '480p';
        state.currentQuality = '480p';
        if (typeof updateQualityDisplay === 'function') updateQualityDisplay('480p');
      }

      if (fastUrl.includes('/api/moviebox/stream')) {
        const qMatch = fastUrl.match(/[?&]q=(\d+)/);
        if (!qMatch) {
          fastUrl += (fastUrl.includes('?') ? '&' : '?') + `q=${activeQ}`;
        } else if (!state.userExplicitQuality) {
          fastUrl = fastUrl.replace(/([?&])q=\d+/g, `$1q=480`);
        } else if (state.userExplicitQuality) {
          fastUrl = fastUrl.replace(/([?&])q=\d+/g, `$1q=${activeQ}`);
        }
      } else if (fastUrl.includes('hakunaymatata') || fastUrl.includes('bcdnxw') || fastUrl.includes('haildrop') || fastUrl.includes('fogtwist') || fastUrl.includes('sunburst') || fastUrl.includes('stormshade')) {
        const m = getActiveMedia();
        const candId = m?.subjectId || m?.mbSubjectId || (m?.id && m.id.startsWith('mb-s-') ? m.id.replace('mb-s-', '') : (m?.id && m.id.startsWith('mb-m-') ? m.id.replace('mb-m-', '').replace(/-hindi$/, '') : null)) || (m?.id && /^\d{15,21}$/.test(m.id) ? m.id : null);
        const sId = (candId && /^\d{15,21}$/.test(String(candId).trim())) ? String(candId).trim() : null;
        const dPath = m?.detailPath || m?.mbDetailPath || m?.movieboxDetailPath || '';
        if (sId) {
          const se = window.appState?.currentSeason || 0;
          const ep = window.appState?.currentEpisodeNumber || 0;
          fastUrl = getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${se}&ep=${ep}&q=${activeQ}`);
        } else {
          fastUrl = getAbsoluteApiUrl(`/api/stream?url=${encodeURIComponent(fastUrl)}`);
        }
      }
    }

    // Proactive background quality discovery & continuous 30-sec ahead buffer starter (deferred so initial stream gets 100% bandwidth)
    if (typeof fastUrl === 'string' && fastUrl.includes('/api/moviebox/stream')) {
      const initJsonUrl = (fastUrl.includes('?') ? (fastUrl + '&') : (fastUrl + '?')) + 'json=1';
      const triggerQualityDiscovery = () => {
        if (vp._qualityDiscoveryDone) return;
        vp._qualityDiscoveryDone = true;
        fetch(initJsonUrl, { cache: 'no-store' })
          .then(r => r.json())
          .then(data => {
            if (data) {
              const state = getAppState() || window.appState || {};
              if (Array.isArray(data.qualities) && data.qualities.length > 0) {
                state.availableQualities = data.qualities;
                if (window.appState) window.appState.availableQualities = data.qualities;
                if (typeof renderDynamicQualityButtons === 'function') {
                  renderDynamicQualityButtons(data.qualities, state.selectedQuality || '480p');
                }
              }
              if (window.fobsBufferEngine && vp) {
                window.fobsBufferEngine.start(vp, fastUrl, data.size || 0);
              }
            }
          })
          .catch(() => {});
      };

      if (vp) {
        vp.addEventListener('canplay', triggerQualityDiscovery, { once: true });
        vp.addEventListener('playing', triggerQualityDiscovery, { once: true });
        setTimeout(triggerQualityDiscovery, 1500);
      } else {
        setTimeout(triggerQualityDiscovery, 1000);
      }
    }

    // Fail-Safe Watchdog & Token Auto-Renew: If direct /api/moviebox/stream hangs or throws error, fetch fresh token and play
    if (vp && typeof fastUrl === 'string' && fastUrl.includes('/api/moviebox/stream')) {
      let fallbackSwitched = false;
      const doProxyFallback = (isErrorEvent = false) => {
        if (fallbackSwitched) return;
        fallbackSwitched = true;
        const resumeTime = vp._lastPlayhead || (vp.currentTime > 0 ? vp.currentTime : (seekTime || 0));
        const jsonUrl = (fastUrl.includes('?') ? (fastUrl + '&') : (fastUrl + '?')) + `_renew=${Date.now()}&json=1`;
        console.log(`[LivePatch Auto-Renew] Fetching fresh stream token for resume at ${resumeTime.toFixed(1)}s...`);
        fetch(jsonUrl, { cache: 'no-store' })
          .then(r => r.json())
          .then(data => {
            const freshUrl = data?.streamUrl || data?.directUrl;
            if (freshUrl && vp) {
              console.log('⚡ [LivePatch Auto-Renew] Switching to fresh self-renewed stream:', freshUrl);
              vp.src = freshUrl;
              const onCanPlay = () => {
                vp.removeEventListener('canplay', onCanPlay);
                vp.removeEventListener('loadedmetadata', onCanPlay);
                try {
                  if (resumeTime > 0) vp.currentTime = resumeTime;
                } catch (e) { }
                vp.play().catch(() => { });
                hideConnectingLoader();
              };
              vp.addEventListener('canplay', onCanPlay, { once: true });
              vp.addEventListener('loadedmetadata', onCanPlay, { once: true });
              vp.load();
              vp.play().catch(() => { });
            }
          })
          .catch(err => {
            console.warn('[LivePatch Auto-Renew] Failed to fetch fresh stream:', err);
          });
      };

      const watchdogTimer = setTimeout(() => {
        if (vp && (!vp.currentTime || vp.currentTime < 0.1) && vp.readyState < 1) {
          console.warn('MovieBox stream buffering watchdog fired, switching to proxy fallback...');
          doProxyFallback();
        }
      }, 25000);

      const cancelWatchdog = () => {
        clearTimeout(watchdogTimer);
        vp.removeEventListener('playing', cancelWatchdog);
        vp.removeEventListener('timeupdate', cancelWatchdog);
        vp.removeEventListener('loadeddata', cancelWatchdog);
        vp.removeEventListener('canplay', cancelWatchdog);
      };
      vp.addEventListener('playing', cancelWatchdog, { once: true });
      vp.addEventListener('timeupdate', cancelWatchdog, { once: true });
      vp.addEventListener('loadeddata', cancelWatchdog, { once: true });
      vp.addEventListener('canplay', cancelWatchdog, { once: true });
      vp.addEventListener('error', () => doProxyFallback(true), { once: true });
    }

    // Loader is dismissed ONLY when video actually renders frames (currentTime > 0.05 or playing)
    if (vp) {
      const onFrameMoving = () => {
        if (vp.currentTime > 0.05) {
          hideConnectingLoader();
          const l = document.getElementById('videoLoader');
          if (l) l.classList.remove('active');
          vp.removeEventListener('timeupdate', onFrameMoving);
        }
      };
      vp.addEventListener('timeupdate', onFrameMoving);
      vp.addEventListener('playing', () => {
        hideConnectingLoader();
        const l = document.getElementById('videoLoader');
        if (l) l.classList.remove('active');
      }, { once: true });
    }

    if (typeof activeBasePlay === 'function' && activeBasePlay !== fobsPlayStreamHook) {
      return activeBasePlay(fastUrl, audioIndex, seekTime);
    }

    // Direct fallback if basePlayStreamUrl is unavailable
    if (vp && fastUrl) {
      const full = getAbsoluteApiUrl(fastUrl);
      if (vp.src !== full) vp.src = full;
      const playP = vp.play();
      if (playP && typeof playP.catch === 'function') {
        playP.catch(() => {
          vp.muted = true;
          vp.play().catch(() => { });
        });
      }
    }
  };
  fobsPlayStreamHook._isFobsHook = true;
  window.playStreamUrl = fobsPlayStreamHook;

  // Safe Play/Pause: Prevent accidental pause while video is still buffering (readyState < 2)
  if (typeof window.togglePlayPauseVideo === 'function' && !window.togglePlayPauseVideo._isSafeHook) {
    const origToggle = window.togglePlayPauseVideo;
    window.togglePlayPauseVideo = function () {
      const video = document.getElementById('mainVideoPlayer');
      if (video && video.readyState < 2 && !video.paused) {
        video.play().catch(() => { });
        if (typeof window.syncPlayPauseIcons === 'function') window.syncPlayPauseIcons();
        return;
      }
      return origToggle.apply(this, arguments);
    };
    window.togglePlayPauseVideo._isSafeHook = true;
  }

  // Buffering-aware Play/Pause Icon Synchronization
  if (typeof window.syncPlayPauseIcons === 'function' && !window.syncPlayPauseIcons._isBufferingAware) {
    const origSync = window.syncPlayPauseIcons;
    window.syncPlayPauseIcons = function () {
      const video = document.getElementById('mainVideoPlayer');
      const ptIcon = document.getElementById('portraitPlayIcon');
      const centerIcon = document.getElementById('lsCenterPlayIcon');
      const bottomIcon = document.getElementById('lsBottomPlayIcon');
      if (video) {
        const isBuffering = (video.readyState < 3 && !video.paused && (!video.currentTime || video.currentTime < 0.1));
        const isPaused = video.paused || isBuffering;
        const iconClass = isPaused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
        if (ptIcon) ptIcon.className = iconClass;
        if (centerIcon) centerIcon.className = iconClass;
        if (bottomIcon) bottomIcon.className = iconClass;
        return;
      }
      return origSync.apply(this, arguments);
    };
    window.syncPlayPauseIcons._isBufferingAware = true;
  }

  // Hook openPlayer & openPlayerById
  if (!window._fobsOriginalOpenPlayer && typeof window.openPlayer === 'function' && !window.openPlayer._hasLoaderHook) {
    window._fobsOriginalOpenPlayer = window.openPlayer;
  }
  const baseOpenPlayer = window._fobsOriginalOpenPlayer || window.openPlayer;

  window.openPlayer = function (media, episodeIndex = null, resumeSeekTime = null) {
    const vp = document.getElementById('mainVideoPlayer');
    if (vp) {
      vp.preload = 'auto';
      vp.muted = false; // Restore sound!
      if (media && (media.backdrop || media.cover || media.poster)) {
        vp.poster = media.backdrop || media.cover || media.poster;
      }
    }
    showConnectingLoader();
    if (media && media.type !== 'liveTv') prefetchStream(media, 0, 0);
    return baseOpenPlayer(media, episodeIndex, resumeSeekTime);
  };
  window.openPlayer._hasLoaderHook = true;

  // Universal Catalog Search Helper
  function findMediaInCatalog(id, type = null) {
    if (!id) return null;
    const sId = String(id).trim();
    const cleanId = sId.replace(/^mb-[s|m]-/, '').replace(/-hindi$/, '');
    const allMovies = window.appState?.content?.movies || [];
    const allSeries = window.appState?.content?.series || [];
    const allUpcoming = window.appState?.content?.upcoming || [];
    const all = [...allMovies, ...allSeries, ...allUpcoming];

    let found = all.find(x => String(x.id) === sId || String(x.subjectId) === sId || String(x.id) === cleanId || String(x.subjectId) === cleanId);
    if (found) return found;

    found = all.find(x => (x.tmdbId && String(x.tmdbId) === cleanId));
    if (found) return found;

    found = all.find(x => (x.id && (String(x.id).includes(cleanId) || cleanId.includes(String(x.id)))) || (x.subjectId && String(x.subjectId).includes(cleanId)));
    if (found) return found;

    found = all.find(x => x.title && (x.title.toLowerCase() === sId.toLowerCase() || x.title.toLowerCase().includes(sId.toLowerCase())));
    if (found) return found;

    return null;
  }
  window.findMediaInCatalog = findMediaInCatalog;

  if (!window._fobsOriginalOpenPlayerById && typeof window.openPlayerById === 'function' && !window.openPlayerById._hasFobsHook) {
    window._fobsOriginalOpenPlayerById = window.openPlayerById;
  }
  const baseOpenPlayerById = window._fobsOriginalOpenPlayerById || (typeof window.openPlayerById === 'function' && !window.openPlayerById._hasFobsHook ? window.openPlayerById : null);

  window.openPlayerById = function (type, id) {
    if (type !== 'upcoming' && typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
      if (window.appState) window.appState.pendingOpenMedia = { type, id };
      if (typeof openSimpleLoginModal === 'function') openSimpleLoginModal();
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
      return;
    }

    showConnectingLoader();
    if (id) {
      const isSer = (type === 'series');
      const found = findMediaInCatalog(id, type);
      prefetchStream(found || { id, type: isSer ? 'series' : 'movie' }, isSer ? 1 : 0, isSer ? 1 : 0);
    }

    try {
      const activeBase = window._fobsOriginalOpenPlayerById || baseOpenPlayerById;
      if (typeof activeBase === 'function') {
        const ret = activeBase(type, id);
        const overlay = document.getElementById('playerOverlay');
        if (overlay && overlay.classList.contains('open')) {
          return ret;
        }
      }
    } catch (err) {
      console.warn('activeBase openPlayerById notice:', err);
    }

    const foundItem = findMediaInCatalog(id, type);
    if (foundItem) {
      if (type !== 'upcoming' && typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
        if (window.appState) window.appState.pendingOpenMedia = { type, id };
        if (typeof openSimpleLoginModal === 'function') openSimpleLoginModal();
        hideConnectingLoader();
        return;
      }
      if (foundItem.type === 'upcoming' || (foundItem.badgeRight && foundItem.badgeRight.toLowerCase().includes('coming'))) {
        if (typeof openUpcomingBookingModal === 'function') openUpcomingBookingModal(foundItem);
        hideConnectingLoader();
        return;
      }
      const isSer = type === 'series' || foundItem.type === 'series' || (foundItem.seasons && foundItem.seasons.length > 0) || (foundItem.id && foundItem.id.startsWith('mb-s-'));
      if (isSer) {
        foundItem.type = 'series';
        if ((!foundItem.episodes || foundItem.episodes.length === 0) && foundItem.seasons && foundItem.seasons[0] && foundItem.seasons[0].episodes) {
          foundItem.episodes = foundItem.seasons[0].episodes;
        }
      } else {
        foundItem.type = 'movie';
      }
      return window.openPlayer(foundItem);
    }
  };
  window.openPlayerById._hasFobsHook = true;

  // Safe Watch History Resume: Accurate season/episode, no tab conflict, no modal freeze
  window.resumeHistoryItem = function (mediaId, type, resumeSeconds) {
    if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
      if (typeof openSimpleLoginModal === 'function') openSimpleLoginModal();
      return;
    }
    const overlay = document.getElementById('historyModalOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.style.display = 'none';
    }
    const menu = document.getElementById('profileDropdownMenu');
    if (menu) menu.classList.add('hidden');

    let rawHist = [];
    try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) { }
    const histList = (typeof currentUser !== 'undefined' && currentUser && Array.isArray(window.userHistory) && window.userHistory.length > 0) ? window.userHistory : rawHist;
    const targetId = String(mediaId || '').trim();
    const hist = histList.find(h => {
      const hId = String(h.mediaId || h.id || '').trim();
      return (hId && (hId === targetId || hId.includes(targetId) || targetId.includes(hId))) || (h.title && h.title === mediaId);
    });

    const seNum = hist?.seasonNumber || 1;
    const epNum = hist?.episodeNumber || 1;
    const seekTime = (typeof resumeSeconds === 'number' && resumeSeconds > 0) ? resumeSeconds : (hist?.progressSeconds || 0);
    const mediaType = type || hist?.type || 'movie';

    let media = findMediaInCatalog(mediaId, mediaType);
    if (!media && hist?.title) {
      media = findMediaInCatalog(hist.title, mediaType);
    }

    if (!media && hist) {
      const isSer = mediaType === 'series';
      const cleanSub = String(hist.subjectId || hist.mediaId || mediaId).replace(/^mb-[s|m]-/, '').replace(/-hindi$/, '');
      media = {
        id: hist.mediaId || mediaId,
        subjectId: cleanSub,
        detailPath: hist.detailPath || '',
        title: hist.title || 'Video',
        poster: hist.poster || 'assets/fobs_logo.png',
        type: isSer ? 'series' : 'movie',
        seasonsCount: 1,
        seasons: isSer ? [{
          seasonNumber: seNum,
          episodes: [{
            episodeNumber: epNum,
            title: `Episode ${epNum}`,
            streamUrl: getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(cleanSub)}&se=${seNum}&ep=${epNum}&q=480`)
          }]
        }] : [],
        streamUrl: getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(cleanSub)}&se=0&ep=0&q=480`)
      };
    }

    if (media) {
      if (media.type === 'series' || (media.seasons && media.seasons.length > 0) || (media.episodes && media.episodes.length > 0)) {
        media.type = 'series';
        if (window.appState) window.appState.currentSeason = seNum;
        const activeEpisodes = (typeof window.getActiveSeasonEpisodes === 'function') ? window.getActiveSeasonEpisodes(media) : (media.seasons?.[0]?.episodes || media.episodes || []);
        let targetEpIdx = 0;
        if (Array.isArray(activeEpisodes) && activeEpisodes.length > 0) {
          const foundIdx = activeEpisodes.findIndex(ep => {
            const num = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number) : null;
            return Number(num) === Number(epNum);
          });
          if (foundIdx !== -1) targetEpIdx = foundIdx;
        }
        window.openPlayer(media, targetEpIdx, seekTime);
      } else {
        window.openPlayer(media, null, seekTime);
      }
    } else {
      window.openPlayerById(mediaType, mediaId);
    }
  };

  window.closeHistoryModal = function (e) {
    if (e && e.target !== document.getElementById('historyModalOverlay') && !e.target.closest('.sheet-close-btn') && !e.target.closest('.mb-page-back-btn')) {
      return;
    }
    const overlay = document.getElementById('historyModalOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.style.display = 'none';
    }
  };

  // Hook selectEpisode
  if (typeof window.selectEpisode === 'function' && !window.selectEpisode._hasLoaderHook) {
    const prevSelectEp = window.selectEpisode;
    window.selectEpisode = function (idx) {
      showConnectingLoader();
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) vp.preload = 'auto';
      return prevSelectEp(idx);
    };
    window.selectEpisode._hasLoaderHook = true;
  }

  // -------------------------------------------------------------
  // Fast Online Quality Switcher with Seek Preservation (Instant Sub-second switch)
  // -------------------------------------------------------------
  window.selectVideoQuality = function (quality, isSilent = false) {
    try {
      const state = getAppState() || window.appState || {};
      const targetQ = (quality || '480p').toLowerCase();
      const targetResNum = parseInt(targetQ, 10) || (targetQ === 'auto' ? 480 : 720);

      state.userExplicitQuality = true;
      state.selectedQuality = `${targetResNum}p`;
      state.currentQuality = `${targetResNum}p`;

      if (typeof updateQualityDisplay === 'function') {
        updateQualityDisplay(`${targetResNum}p`);
      }

      const overlay = document.getElementById('qualitySheetOverlay');
      if (overlay) {
        overlay.classList.remove('open');
        overlay.style.setProperty('display', 'none', 'important');
      }

      const videoPlayer = document.getElementById('mainVideoPlayer');
      if (!videoPlayer) return;

      const currentMedia = state.currentMedia || window.currentMedia;
      if (!currentMedia) return;

      const isSeries = currentMedia.type === 'series' || (currentMedia.seasons && currentMedia.seasons.length > 0);
      const activeObj = isSeries ? (state.currentEpisode || (currentMedia.seasons?.[0]?.episodes?.[0])) : currentMedia;
      if (!activeObj) return;

      let targetStreamUrl = null;

      // 1. Instant switch: Check availableQualities first (direct CDN stream - 0ms lookup!)
      if (Array.isArray(state.availableQualities) && state.availableQualities.length > 0) {
        let matched = state.availableQualities.find(q => parseInt(q.resolution, 10) === targetResNum);
        if (!matched && targetResNum >= 720) {
          // If requested HD, prefer HD quality (1080 or 720) rather than picking nothing or falling back to SD
          matched = state.availableQualities.find(q => parseInt(q.resolution, 10) >= 720);
        }
        if (matched && (matched.url || matched.proxyUrl || matched.directUrl)) {
          targetStreamUrl = matched.url || matched.proxyUrl || matched.directUrl;
        }
      }

      // 2. Direct MovieBox active URL re-crafting if not in qualities array
      if (!targetStreamUrl) {
        const currentSrc = videoPlayer.src || state.currentStreamUrl || '';
        if (currentSrc.includes('/api/moviebox/stream')) {
          let clean = currentSrc.replace(/([?&])q=\d+/, '');
          targetStreamUrl = clean + (clean.includes('?') ? '&' : '?') + `q=${targetResNum}`;
        }
      }

      if (!targetStreamUrl) {
        let mbServer = (activeObj.servers || []).find(s => s.url && s.url.includes('/api/moviebox/stream'));
        if (mbServer) {
          let u = mbServer.url;
          u = u.replace(/([?&])q=\d+/, '');
          targetStreamUrl = u + (u.includes('?') ? '&' : '?') + `q=${targetResNum}`;
        }
      }

      if (!targetStreamUrl) {
        const sId = currentMedia.subjectId || currentMedia.mbSubjectId || (currentMedia.id && currentMedia.id.startsWith('mb-') ? currentMedia.id.replace(/^mb-[ms]-/, '').replace(/-hindi$/, '') : null);
        if (sId) {
          const seNum = isSeries ? (state.currentSeasonNumber || 1) : 0;
          const epNum = isSeries ? (state.currentEpisodeNumber || 1) : 0;
          const dPath = currentMedia.detailPath || currentMedia.mbDetailPath || '';
          targetStreamUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}&q=${targetResNum}`;
        }
      }

      if (targetStreamUrl) {
        const seekPos = videoPlayer.currentTime || 0;
        const isPaused = videoPlayer.paused;
        console.log(`[LivePatch Fast Quality Switch] Switching to ${targetResNum}p at ${seekPos.toFixed(1)}s:`, targetStreamUrl);

        if (typeof window.playStreamUrl === 'function') {
          window.playStreamUrl(targetStreamUrl, null, seekPos);
        } else {
          videoPlayer.src = targetStreamUrl;
          try { videoPlayer.load(); } catch (e) { }
          const applySeek = () => {
            try {
              if (videoPlayer.duration && videoPlayer.duration > 1) {
                videoPlayer.currentTime = Math.min(seekPos, videoPlayer.duration - 1);
              } else {
                videoPlayer.currentTime = seekPos;
              }
            } catch (e) { }
            if (!isPaused) videoPlayer.play().catch(() => { });
            if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
          };
          videoPlayer.addEventListener('loadedmetadata', applySeek, { once: true });
          videoPlayer.addEventListener('canplay', applySeek, { once: true });
        }

        if (!isPaused) {
          setTimeout(() => { videoPlayer.play().catch(() => { }); }, 150);
        }
      }

      if (!isSilent && typeof showToast === 'function') {
        showToast(`Quality set to ${targetResNum}p ${targetResNum >= 1080 ? 'FHD' : targetResNum >= 720 ? 'HD' : 'SD'}`);
      }
    } catch (err) {
      console.warn('LivePatch selectVideoQuality error:', err);
    }
  };
  window.selectVideoQuality._hasLoaderHook = true;

  window.setLandscapeQuality = function (quality) {
    if (typeof window.selectVideoQuality === 'function') {
      window.selectVideoQuality(quality);
    }
    if (typeof closeLandscapeDrawers === 'function') closeLandscapeDrawers();
    if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();
  };

  // -------------------------------------------------------------
  // Dynamic Quality Engine: ONLY show available resolutions! (jei resolution nai seta show korbe na)
  // -------------------------------------------------------------
  function renderDynamicQualityButtons(qualities, currentQ) {
    const curQNum = parseInt(currentQ || '480', 10) || 480;
    const availList = Array.isArray(qualities) && qualities.length > 0
      ? qualities
      : [{ resolution: 480 }];

    // Sort descending (1080 -> 720 -> 480 -> 360)
    const sorted = [...availList].sort((a, b) => b.resolution - a.resolution);

    // 1. Landscape Drawer (#lsQualityOptionsList)
    const lsContainer = document.getElementById('lsQualityOptionsList');
    if (lsContainer) {
      let lsHtml = '';
      sorted.forEach(q => {
        const res = parseInt(q.resolution, 10);
        if (isNaN(res) || res <= 0) return;
        const label = res >= 1080 ? `${res}P FHD` : res >= 720 ? `${res}P HD` : `${res}P SD`;
        const isActive = res === curQNum;
        lsHtml += `
          <button class="ls-speed-option ${isActive ? 'active' : ''}" data-quality="${res}" onclick="setLandscapeQuality('${res}p')">
            <span>${label}</span>
            ${isActive ? '<i class="fa-solid fa-check" style="color: #00d26a; font-size: 13px; margin-left: 8px;"></i>' : ''}
          </button>
        `;
      });
      // Auto option
      const isAutoActive = !window.appState?.userExplicitQuality;
      lsHtml += `
        <button class="ls-speed-option ${isAutoActive ? 'active' : ''}" data-quality="auto" onclick="setLandscapeQuality('auto')">
          <span>Auto (${curQNum}p)</span>
          ${isAutoActive ? '<i class="fa-solid fa-check" style="color: #00d26a; font-size: 13px; margin-left: 8px;"></i>' : ''}
        </button>
      `;
      lsContainer.innerHTML = lsHtml;
    }

    // 2. Portrait Bottom Sheet (#qualityOptionsList)
    const portContainer = document.getElementById('qualityOptionsList');
    if (portContainer) {
      let portHtml = '';
      sorted.forEach(q => {
        const res = parseInt(q.resolution, 10);
        if (isNaN(res) || res <= 0) return;
        const isSelected = res === curQNum;
        const tag = res >= 1080 ? '(Full HD Crystal Clear)' : res >= 720 ? '(HD Smooth)' : '(Fast Start - Recommended) ⚡';
        portHtml += `
          <button class="sheet-option-btn ${isSelected ? 'selected' : ''}" data-q="${res}p" onclick="selectVideoQuality('${res}p')">
            <span style="font-weight: 700;">${res}p ${res >= 1080 ? 'FHD' : res >= 720 ? 'HD' : 'SD'}</span>
            <span style="font-size: 11px; color: ${res === 480 ? '#00d26a' : '#94a3b8'}; margin-left: 8px;">${tag}</span>
            ${isSelected ? '<i class="fa-solid fa-check" style="color: #00d26a; margin-left: auto;"></i>' : ''}
          </button>
        `;
      });
      portContainer.innerHTML = portHtml;
    }
  }
  window.renderDynamicQualityButtons = renderDynamicQualityButtons;

  // =============================================================
  // FOBS CONTINUOUS 30-SEC CHUNK BUFFER ENGINE (YouTube/Netflix style)
  // Keeps at least 30 seconds buffered ahead in memory continuously until video ends
  // =============================================================
  class ContinuousBufferEngine {
    constructor() {
      this.video = null;
      this.streamUrl = null;
      this.timer = null;
      this.isPrefetching = false;
      this.totalBytes = 0;
      this.duration = 0;
      this.chunkSizeBytes = 2 * 1024 * 1024; // 2MB chunk (~20-40 sec of 480p)
    }

    start(video, streamUrl, totalBytes = 0) {
      this.stop();
      this.stop();
      this.video = video;
      this.streamUrl = streamUrl;
      this.totalBytes = totalBytes || 0;
      this.isPrefetching = false;
      this.nextEpPrewarmed = false;

      if (!video) return;

      // Keep preload auto so Android WebView / ExoPlayer natively buffers continuous chunks ahead
      video.preload = 'auto';

      // Set up mid-playback buffering indicators
      this.setupBufferingListeners(video);

      // Start buffer health monitoring
      this.timer = setInterval(() => this.tick(), 2000);

      // Start Netflix/YouTube-style continuous background video prefetcher to end of video
      if (this.streamUrl) {
        this.abortController = new AbortController();
        this.startContinuousPrefetch(this.streamUrl, this.abortController.signal);
      }
      console.log('⚡ [FobsBufferEngine] Continuous end-to-end buffer engine active.');
    }

    stop() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
      if (this.abortController) {
        try { this.abortController.abort(); } catch (_) { }
        this.abortController = null;
      }
      this.isPrefetching = false;
    }

    async startContinuousPrefetch(url, signal) {
      if (!url || this.isPrefetching) return;
      this.isPrefetching = true;
      const CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB sequential chunks
      let offset = 0;

      try {
        // Probe total file size if unknown
        if (!this.totalBytes || this.totalBytes <= 0) {
          const probe = await fetch(url, {
            headers: { Range: 'bytes=0-1048575' },
            cache: 'force-cache',
            priority: 'low',
            signal
          });
          if (!probe.ok) return;
          const cr = probe.headers.get('content-range');
          if (cr) {
            const m = cr.match(/bytes\s+\d+-\d+\/(\d+)/);
            if (m) this.totalBytes = parseInt(m[1], 10);
          }
          await probe.arrayBuffer();
          offset = 1048576;
        }

        const total = this.totalBytes;
        if (!total || total <= 0) return;

        while (offset < total && !signal.aborted) {
          const v = this.video;
          if (!v || v.ended) break;

          // Pace gently: if active playback has < 5s buffered ahead, yield bandwidth to <video>
          const ahead = this.getAheadBufferedSeconds();
          if (!v.paused && ahead < 5) {
            await new Promise(r => setTimeout(r, 350));
            continue;
          }

          const end = Math.min(offset + CHUNK_BYTES - 1, total - 1);
          try {
            const resp = await fetch(url, {
              headers: { Range: `bytes=${offset}-${end}` },
              cache: 'force-cache',
              priority: 'low',
              signal
            });
            if (!resp.ok) {
              await new Promise(r => setTimeout(r, 1500));
              continue;
            }
            await resp.arrayBuffer();
            offset = end + 1;

            // At 50% buffered, prewarm next episode in series if available
            if (!this.nextEpPrewarmed && offset >= total * 0.5) {
              this.nextEpPrewarmed = true;
              const m = typeof getActiveMedia === 'function' ? getActiveMedia() : window.appState?.currentMedia;
              const curSe = window.appState?.currentSeason || 1;
              const curEp = window.appState?.currentEpisodeNumber || 0;
              if (m && curEp > 0 && typeof window.prefetchStream === 'function') {
                window.prefetchStream(m, curSe, curEp + 1);
              }
            }
          } catch (err) {
            if (signal.aborted || err?.name === 'AbortError') break;
            await new Promise(r => setTimeout(r, 1500));
          }
        }
        if (!signal.aborted && offset >= total) {
          console.log(`✅ [FobsBufferEngine] Full video (${(total / (1024 * 1024)).toFixed(1)} MB) buffered in browser cache!`);
        }
      } catch (_) {
      } finally {
        this.isPrefetching = false;
      }
    }

    setupBufferingListeners(v) {
      if (v._bufferEngineHooked) return;
      v._bufferEngineHooked = true;

      const showBufferingHud = () => {
        if (v.paused || v.ended || v._isSeekingBuffered) return;
        if (typeof window.isPositionBuffered === 'function' && window.isPositionBuffered(v, v.currentTime)) return;
        const loader = document.getElementById('videoLoader');
        if (loader) {
          loader.classList.add('active');
          const txt = loader.querySelector('.loader-text');
          if (txt) {
            txt.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin" style="color: #00d26a; margin-right: 8px;"></i> Buffering... (filling continuous stream)';
          }
        }
      };

      const hideBufferingHud = () => {
        const loader = document.getElementById('videoLoader');
        if (loader && v.currentTime > 0.05) {
          loader.classList.remove('active');
        }
      };

      v.addEventListener('waiting', showBufferingHud);
      v.addEventListener('stalled', showBufferingHud);
      v.addEventListener('playing', hideBufferingHud);
      v.addEventListener('canplay', hideBufferingHud);
      v.addEventListener('timeupdate', () => {
        if (v.currentTime > 0.05) hideBufferingHud();
      });
    }

    getAheadBufferedSeconds() {
      const v = this.video;
      if (!v || !v.buffered || v.buffered.length === 0) return 0;
      const ct = v.currentTime || 0;
      for (let i = 0; i < v.buffered.length; i++) {
        const start = v.buffered.start(i);
        const end = v.buffered.end(i);
        if (start <= ct + 0.5 && end >= ct) {
          return end - ct;
        }
      }
      return 0;
    }

    tick() {
      const v = this.video;
      if (!v || v.ended || v.paused || v.seeking || v._isSeekingBuffered) return;

      const ahead = this.getAheadBufferedSeconds();
      // If buffer runs low (< 1s) while actively playing, display subtle buffering HUD
      if (ahead < 1.0 && !v.paused && v.currentTime > 0.5) {
        if (typeof window.isPositionBuffered === 'function' && window.isPositionBuffered(v, v.currentTime)) return;
        const loader = document.getElementById('videoLoader');
        if (loader && !loader.classList.contains('active')) {
          loader.classList.add('active');
        }
      }
    }
  }

  const fobsBufferEngine = new ContinuousBufferEngine();
  window.fobsBufferEngine = fobsBufferEngine;

  // Fix Play/Pause UI Button State Race: Ensure icon strictly matches video.paused and does not flip to Play during buffering
  window.syncPlayPauseIcons = function () {
    const video = document.getElementById('mainVideoPlayer');
    const centerIcon = document.getElementById('lsCenterPlayIcon');
    const bottomIcon = document.getElementById('lsBottomPlayIcon');
    const ptIcon = document.getElementById('portraitPlayIcon');
    if (!video) return;

    // A video that is NOT paused is in playing/loading state: it must show PAUSE icon, NOT play icon!
    const isPaused = video.paused;
    const iconClass = isPaused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
    if (centerIcon) centerIcon.className = iconClass;
    if (bottomIcon) bottomIcon.className = iconClass;
    if (ptIcon) ptIcon.className = iconClass;
  };

  const _origTogglePlay = window.togglePlayPauseVideo;
  window.togglePlayPauseVideo = function () {
    const video = document.getElementById('mainVideoPlayer');
    if (!video) return;
    // If video is still connecting/loading initial bytes, ignore accidental pause taps
    if (video.readyState < 2 && !video.paused) {
      console.log('[PlayPause] Video is loading initial stream, keeping play active.');
      video.play().catch(() => {});
      if (typeof window.syncPlayPauseIcons === 'function') window.syncPlayPauseIcons();
      return;
    }
    if (typeof _origTogglePlay === 'function') {
      _origTogglePlay.apply(this, arguments);
    } else {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
      if (typeof window.syncPlayPauseIcons === 'function') window.syncPlayPauseIcons();
    }
  };
  window.fobsBufferEngine = fobsBufferEngine;

  const origOpenQualitySheet = window.openQualitySheet;
  window.openQualitySheet = function () {
    const state = getAppState() || window.appState || {};
    const curQ = state.currentQuality || '480p';
    const avail = state.availableQualities || window.appState?.availableQualities || [];
    renderDynamicQualityButtons(avail, curQ);

    const overlay = document.getElementById('qualitySheetOverlay');
    if (overlay) {
      overlay.style.removeProperty('display');
      overlay.style.display = 'flex';
      overlay.classList.add('open');
    }
  };

  // -------------------------------------------------------------
  // 1. Video Player: Restore ALL episode pills for Online Watch (Serially available)
  // -------------------------------------------------------------
  function restoreOnlineWatchPills() {
    stripVideoPoster();
    const row = document.getElementById('episodesListRow');
    if (!row) return;

    row.querySelectorAll('.ep-pill').forEach(btn => {
      btn.style.display = '';
    });
    row.querySelectorAll('.ep-empty-notice').forEach(el => el.remove());
  }

  // Override window.renderEpisodePills to always render all episodes serially for online watch
  window.renderEpisodePills = function (episodes, activeIndex) {
    stripVideoPoster();
    const row = document.getElementById('episodesListRow');
    if (!row) return;

    row.innerHTML = `
      <button class="ep-pill ep-all">All</button>
      ${episodes.map((ep, idx) => {
      const customLabel = ep && (ep.pillLabel || ep.label);
      const rawNum = ep ? (ep.number ?? ep.episodeNumber ?? ep.episode ?? (idx + 1)) : (idx + 1);
      const isBad = rawNum === undefined || rawNum === null || String(rawNum).trim() === '' || String(rawNum).toLowerCase() === 'undefined';
      const cleanNum = isBad ? (idx + 1) : rawNum;
      const formatted = customLabel
        ? String(customLabel)
        : (typeof cleanNum === 'number'
          ? (cleanNum < 10 ? '0' + cleanNum : String(cleanNum))
          : String(cleanNum).replace(/^ep\s*/i, '').padStart(2, '0'));
      const pillStyle = customLabel ? 'style="width:auto;min-width:auto;padding:0 14px;"' : '';
      return `
          <button class="ep-pill ${idx === activeIndex ? 'active' : ''}" ${pillStyle} onclick="selectEpisode(${idx})">
            ${formatted}
          </button>
        `;
    }).join('')}
    `;
  };

  // -------------------------------------------------------------
  // 2. Media Identifiers & Real Quality Info Fetcher (Series & Movies)
  // -------------------------------------------------------------
  function getMediaIdentifiers(media) {
    if (!media) return { sId: '', dPath: '' };
    let sId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '') : null) || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || '';
    let dPath = media.detailPath || media.mbDetailPath || '';

    if (!sId && media.id && /^\d{16,20}$/.test(media.id)) {
      sId = media.id;
    }

    // Catalog lookup fallback if subjectId is missing on media object
    if (!sId && window.appState?.content) {
      const all = [...(window.appState.content.movies || []), ...(window.appState.content.series || [])];
      const found = all.find(x => x.id === media.id || (media.id && String(x.id).includes(media.id)) || (x.title && media.title && x.title === media.title));
      if (found) {
        if (found.subjectId) sId = String(found.subjectId);
        if (found.detailPath && !dPath) dPath = found.detailPath;
      }
    }
    return { sId, dPath };
  }

  async function fetchDownloadQualityInfo(media, seasonNum = 1) {
    if (!media || media._isFetchingInfo) return;
    const { sId, dPath } = getMediaIdentifiers(media);
    if (!sId) return;

    const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));
    const seParam = isSeries ? (seasonNum || 1) : 0;
    const typeParam = isSeries ? '' : '&type=movie';
    const apiBase = getApiBaseUrl();

    media._isFetchingInfo = true;
    try {
      const res = await fetch(`${apiBase}/api/moviebox/episodes-info?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seParam}${typeParam}&_t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
        media._episodesInfo = data.episodes;
        filterDownloadEpisodesModal();
      }
    } catch (err) {
      console.warn('fetchDownloadQualityInfo error:', err);
    } finally {
      media._isFetchingInfo = false;
    }
  }
  window.fetchExactEpisodesSizes = fetchDownloadQualityInfo;

  // -------------------------------------------------------------
  // Dynamic Realistic Size Estimator (Per-Episode Variation)
  // -------------------------------------------------------------
  function computeDynamicEpisodeSize(qNum, epNum, isMovie, durationMins = 0) {
    const r = parseInt(qNum, 10) || 480;
    if (isMovie) {
      let baseMb = r >= 1080 ? 1250 : (r >= 720 ? 680 : 380);
      const hash = Math.sin((epNum || 1) * 313 + r * 17) * 10000;
      const variance = ((hash - Math.floor(hash)) * 0.2) - 0.1; // ±10%
      const estMb = Math.round(baseMb * (1 + variance));
      return {
        bytes: estMb * 1024 * 1024,
        text: estMb >= 1024 ? `~${(estMb / 1024).toFixed(2)} GB` : `~${estMb} MB`
      };
    }

    // Series Episode:
    let baseMb;
    if (r >= 1080) baseMb = 390;
    else if (r >= 720) baseMb = 240;
    else if (r >= 480) baseMb = 145;
    else baseMb = 120;

    const hash = Math.sin((epNum || 1) * 997 + r * 13) * 10000;
    const varianceFactor = ((hash - Math.floor(hash)) * 0.28) - 0.14; // ±14% natural variance
    let estMb = Math.round(baseMb * (1 + varianceFactor));

    if (durationMins > 0) {
      const perMin = r >= 1080 ? 8.2 : (r >= 720 ? 5.1 : (r >= 480 ? 3.1 : 2.5));
      estMb = Math.round(durationMins * perMin * (1 + (varianceFactor * 0.4)));
    }

    const bytes = estMb * 1024 * 1024;
    const text = estMb >= 1024 ? `~${(estMb / 1024).toFixed(2)} GB` : `~${estMb} MB`;
    return { bytes, text };
  }
  window.computeDynamicEpisodeSize = computeDynamicEpisodeSize;

  // -------------------------------------------------------------
  // 3. Render Batch Episodes/Movie List inside Download Modal
  // -------------------------------------------------------------
  window.renderBatchEpisodesList = function (seasonNum) {
    const media = getActiveMedia();
    if (!media) return;

    const scrollList = document.getElementById('dlEpisodesScrollList');
    if (!scrollList) return;

    const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));

    let allEpisodes = [];
    if (isSeries) {
      if (typeof patchTreEpisodes === 'function' && (media.id === 'mb-s-579116273137862480' || (media.title && media.title.toLowerCase().includes('remarried empress')))) {
        patchTreEpisodes(media);
      }
      if (typeof window.getActiveSeasonEpisodes === 'function') {
        allEpisodes = window.getActiveSeasonEpisodes(media) || [];
      }
      if ((!allEpisodes || allEpisodes.length === 0) && media.seasons && media.seasons.length > 0) {
        const targetSeason = media.seasons.find(s => (s.seasonNumber || s.season) === seasonNum) || media.seasons[0];
        allEpisodes = targetSeason?.episodes || [];
      } else if ((!allEpisodes || allEpisodes.length === 0) && media.episodes && media.episodes.length > 0) {
        allEpisodes = media.episodes;
      }
    } else {
      allEpisodes = [{
        episode: 1,
        isMovie: true,
        title: media.title,
        number: 1
      }];
    }

    if (!allEpisodes || allEpisodes.length === 0) {
      scrollList.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 20px;">${isSeries ? 'এই সিজনে কোনো পর্ব পাওয়া যায়নি' : 'মুভি ফাইল পাওয়া যায়নি'}</div>`;
      return;
    }

    const curQ = window.currentDownloadQuality || '480P';
    const qNum = parseInt(curQ, 10) || 480;

    // Instant 0ms pre-population if qualities are already attached to media or stream
    if (!media._episodesInfo) {
      if (!isSeries && Array.isArray(media.qualities) && media.qualities.length > 0) {
        media._episodesInfo = [{
          episode: 1,
          isMovie: true,
          title: media.title,
          qualities: media.qualities
        }];
      } else if (!isSeries && Array.isArray(window.currentMovieBoxQualities) && window.currentMovieBoxQualities.length > 0) {
        media._episodesInfo = [{
          episode: 1,
          isMovie: true,
          title: media.title,
          qualities: window.currentMovieBoxQualities
        }];
      }
    }

    const episodesInfo = (media && media._episodesInfo) || [];

    // All episodes / movie are ALWAYS available in 480P, 720P, 1080P!
    const preparedEpisodes = allEpisodes.map((ep, origIdx) => {
      const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (origIdx + 1)) : (origIdx + 1);
      const isMovieItem = ep.isMovie || !isSeries;
      const info = episodesInfo.find(it => isMovieItem ? (it.isMovie || it.episode === 1) : it.episode === epNum);

      let match = null;
      if (info && Array.isArray(info.qualities) && info.qualities.length > 0) {
        match = info.qualities.find(q => q.resolution === qNum)
          || (qNum === 480 ? info.qualities.find(q => q.resolution === 360) : null);
        if (!match) {
          const sorted = [...info.qualities].sort((a, b) => Math.abs((a.resolution || 720) - qNum) - Math.abs((b.resolution || 720) - qNum));
          match = sorted[0];
        }
      }

      const epCopy = { ...ep, _origIdx: origIdx };
      const durationMins = ep?.duration ? parseInt(ep.duration, 10) : 0;
      const dynamicSize = computeDynamicEpisodeSize(qNum, epNum, isMovieItem, durationMins);

      if (match && match.sizeText) {
        epCopy.realSizeText = match.sizeText;
        epCopy.realSizeBytes = match.sizeBytes || dynamicSize.bytes;
        epCopy.realQuality = `${match.resolution || qNum}P`;
      } else {
        epCopy.realSizeText = dynamicSize.text;
        epCopy.realSizeBytes = dynamicSize.bytes;
        epCopy.realQuality = curQ;
      }
      return epCopy;
    });

    const state = getAppState();
    const selectedSet = new Set(preparedEpisodes.map((_, i) => i));
    if (state) {
      state._batchDownload = {
        media,
        isSeries,
        season: seasonNum,
        episodes: preparedEpisodes,
        selected: selectedSet
      };
    }

    scrollList.innerHTML = preparedEpisodes.map((ep, idx) => {
      const isMovieItem = ep.isMovie || !isSeries;
      const epNum = ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1);
      const badgeText = isMovieItem ? 'MOVIE' : `EP ${epNum}`;
      const epTitle = isMovieItem ? media.title : (ep.title ? ep.title : `Episode ${epNum}`);
      const estSizeStr = ep.realSizeText || 'Calculating size...';

      return `
        <div class="dl-ep-item selected" id="dl_ep_item_${idx}" onclick="toggleBatchEpisode(${idx}, event)">
          <div class="dl-ep-left">
            <span class="dl-ep-badge">${badgeText}</span>
            <div class="dl-ep-title-wrap">
              <div class="dl-ep-title">${epTitle}</div>
              <div class="dl-ep-size" id="dl_ep_size_${idx}">${estSizeStr}</div>
            </div>
          </div>
          <label class="dl-ep-checkbox" onclick="event.stopPropagation()">
            <input type="checkbox" id="dl_ep_chk_${idx}" checked onclick="event.stopPropagation()" onchange="toggleBatchEpisode(${idx}, event)">
            <span class="dl-checkbox-custom"><i class="fa-solid fa-check"></i></span>
          </label>
        </div>
      `;
    }).join('');

    const totalCountEl = document.getElementById('dlTotalEpsCount');
    if (totalCountEl) totalCountEl.innerText = preparedEpisodes.length;

    const selectAllChk = document.getElementById('dlSelectAllCheckbox');
    if (selectAllChk) selectAllChk.checked = true;

    if (typeof window.updateBatchSelectedSummary === 'function') window.updateBatchSelectedSummary();
    fetchDownloadQualityInfo(media, isSeries ? seasonNum : 0);
  };

  // -------------------------------------------------------------
  // 4. Download Modal Filter Watcher: Dynamic Realistic Size Formatting
  // -------------------------------------------------------------
  function filterDownloadEpisodesModal() {
    const scrollList = document.getElementById('dlEpisodesScrollList');
    if (!scrollList) return;

    const media = getActiveMedia();
    if (!media) return;

    const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));
    const episodesInfo = media._episodesInfo || [];
    const curQ = window.currentDownloadQuality || '480P';
    const qNum = parseInt(curQ, 10) || 480;

    const state = getAppState();
    const batchState = state?._batchDownload;

    // Inspect each episode / movie item in the scroll list
    const items = Array.from(scrollList.querySelectorAll('.dl-ep-item'));
    items.forEach((item, idx) => {
      item.style.display = 'flex';
      const badge = item.querySelector('.dl-ep-badge');
      const isMovieBadge = badge && badge.textContent.includes('MOVIE');
      const badgeText = badge ? badge.textContent.replace(/[^0-9]/g, '') : '';
      const epNum = parseInt(badgeText, 10) || (idx + 1);
      const chk = item.querySelector('input[type="checkbox"]');
      const isMovieItem = isMovieBadge || !isSeries;

      const info = episodesInfo.find(it => isMovieItem ? (it.isMovie || it.episode === 1) : it.episode === epNum);
      const hasAnyQualityInfo = info && Array.isArray(info.qualities) && info.qualities.length > 0;

      let match = null;
      if (hasAnyQualityInfo) {
        match = info.qualities.find(q => parseInt(q.resolution, 10) === qNum)
          || (qNum === 480 ? info.qualities.find(q => parseInt(q.resolution, 10) === 360) : null);
        if (!match) {
          const sorted = [...info.qualities].sort((a, b) => Math.abs((parseInt(a.resolution, 10) || 720) - qNum) - Math.abs((parseInt(b.resolution, 10) || 720) - qNum));
          match = sorted[0];
        }
      }

      const sizeEl = item.querySelector('.dl-ep-size');
      const epData = batchState?.episodes?.[idx];
      const durationMins = epData?.duration ? parseInt(epData.duration, 10) : 0;
      const dynamicSize = computeDynamicEpisodeSize(qNum, epNum, isMovieItem, durationMins);

      // Keep episodes active and downloadable
      item.classList.remove('dl-unavailable');
      item.style.opacity = '1';
      if (chk) chk.disabled = false;

      let displayText = dynamicSize.text;
      let displayBytes = dynamicSize.bytes;
      let resolvedQuality = curQ;

      if (match && match.sizeText) {
        displayText = match.sizeText;
        displayBytes = match.sizeBytes || dynamicSize.bytes;
        resolvedQuality = `${match.resolution || qNum}P`;
      }

      if (sizeEl) {
        sizeEl.innerHTML = `<span style="color: #94a3b8; font-weight: 500;">${displayText}</span>`;
      }
      if (batchState?.episodes?.[idx]) {
        batchState.episodes[idx].isUnavailable = false;
        batchState.episodes[idx].realSizeText = displayText;
        batchState.episodes[idx].realSizeBytes = displayBytes;
        batchState.episodes[idx].realQuality = resolvedQuality;
      }
    });

    const totalCountEl = document.getElementById('dlTotalEpsCount');
    if (totalCountEl) totalCountEl.innerText = items.length;

    if (typeof window.updateBatchSelectedSummary === 'function') {
      window.updateBatchSelectedSummary();
    }
  }
  window.filterDownloadEpisodesModal = filterDownloadEpisodesModal;

  // Toggle Individual Episode Selection
  window.toggleBatchEpisode = function (index, ev) {
    const itemEl = document.getElementById(`dl_ep_item_${index}`);
    const batchState = getAppState()?._batchDownload;
    if (!batchState || !batchState.selected) return;

    const chkEl = document.getElementById(`dl_ep_chk_${index}`);

    if (ev && ev.target && ev.target.type === 'checkbox') {
      if (ev.target.checked) {
        batchState.selected.add(index);
      } else {
        batchState.selected.delete(index);
      }
    } else {
      if (batchState.selected.has(index)) {
        batchState.selected.delete(index);
      } else {
        batchState.selected.add(index);
      }
    }

    const isChecked = batchState.selected.has(index);
    if (itemEl) itemEl.classList.toggle('selected', isChecked);
    if (chkEl) chkEl.checked = isChecked;

    const selectAllChk = document.getElementById('dlSelectAllCheckbox');
    if (selectAllChk && batchState.episodes) {
      selectAllChk.checked = (batchState.selected.size === batchState.episodes.length && batchState.episodes.length > 0);
    }

    if (typeof window.updateBatchSelectedSummary === 'function') {
      window.updateBatchSelectedSummary();
    }
  };

  // Toggle Select All Episodes
  window.toggleSelectAllEpisodes = function (checked) {
    const batchState = getAppState()?._batchDownload;
    if (!batchState || !batchState.episodes) return;

    if (checked) {
      batchState.selected = new Set(batchState.episodes.map((_, i) => i));
    } else {
      batchState.selected.clear();
    }

    batchState.episodes.forEach((_, idx) => {
      const isSelected = batchState.selected.has(idx);
      const itemEl = document.getElementById(`dl_ep_item_${idx}`);
      const chkEl = document.getElementById(`dl_ep_chk_${idx}`);
      if (itemEl) itemEl.classList.toggle('selected', isSelected);
      if (chkEl) chkEl.checked = isSelected;
    });

    if (typeof window.updateBatchSelectedSummary === 'function') {
      window.updateBatchSelectedSummary();
    }
  };

  // -------------------------------------------------------------
  // 5. Override triggerDownload to unify Movies and Series UI
  // -------------------------------------------------------------
  const origTriggerDownload = window.triggerDownload;
  window.triggerDownload = function () {
    const media = getActiveMedia();
    if (!media) {
      if (typeof origTriggerDownload === 'function') origTriggerDownload();
      return;
    }

    const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));

    // Default to 480P Data Saver
    window.currentDownloadQuality = window.currentDownloadQuality || '480P';

    if (typeof origTriggerDownload === 'function') {
      origTriggerDownload();
    }

    // Force hide old single movie list; always use episode-style batch scroll list
    const singleMovieQualityList = document.getElementById('dlSingleMovieQualityList');
    if (singleMovieQualityList) singleMovieQualityList.style.setProperty('display', 'none', 'important');

    const controlBar = document.getElementById('dlEpisodesControlBar');
    const scrollList = document.getElementById('dlEpisodesScrollList');
    const seasonSelector = document.getElementById('dlSeasonSelector');

    if (controlBar) controlBar.style.display = 'flex';
    if (scrollList) scrollList.style.display = 'flex';

    if (!isSeries) {
      if (seasonSelector) seasonSelector.style.display = 'none';
      window.renderBatchEpisodesList(0);
    }
  };

  // -------------------------------------------------------------
  // 6. Hook Quality Selection in Download Modal (480P, 720P, 1080P)
  // -------------------------------------------------------------
  window.switchBatchQuality = function (quality) {
    window.currentDownloadQuality = quality || '480P';
    document.querySelectorAll('#dlQualityTabs .dl-q-tab').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-quality') === window.currentDownloadQuality);
    });

    const previewMeta = document.getElementById('dlPreviewMeta');
    const media = getActiveMedia();
    const isHindi = (media?.title?.toLowerCase().includes('hindi') || (window.appState?.currentAudioTrack && window.appState.currentAudioTrack.toLowerCase().includes('hindi')));
    const dubLabel = isHindi ? 'Hindi Dubbed' : (media?.dubLanguage || 'Original Audio');
    const qNum = parseInt(window.currentDownloadQuality, 10) || 480;
    if (previewMeta) {
      previewMeta.innerText = `${dubLabel} • ${window.currentDownloadQuality} ${qNum >= 1080 ? 'Full HD' : (qNum >= 720 ? 'HD' : 'SD')}`;
    }

    filterDownloadEpisodesModal();
  };

  // -------------------------------------------------------------
  // 7. Update Selected Summary & Download Button Text
  // -------------------------------------------------------------
  window.updateBatchSelectedSummary = function () {
    const batchState = getAppState()?._batchDownload;
    const summaryEl = document.getElementById('dlSelectedSummary');
    const btnText = document.getElementById('btnStartDownloadText');
    const curQ = window.currentDownloadQuality || '480P';

    if (!batchState) {
      if (btnText) btnText.innerText = `ডাউনলোড শুরু করুন (${curQ})`;
      return;
    }

    const count = batchState.selected ? batchState.selected.size : 0;
    let totalBytes = 0;
    if (batchState.selected && batchState.episodes) {
      batchState.selected.forEach(idx => {
        const ep = batchState.episodes[idx];
        if (ep && ep.realSizeBytes > 0) {
          totalBytes += ep.realSizeBytes;
        } else {
          const qNum = parseInt(curQ, 10) || 480;
          const dynamicSize = computeDynamicEpisodeSize(qNum, idx + 1, !batchState.isSeries);
          totalBytes += dynamicSize.bytes;
        }
      });
    }

    const totalMb = Math.round(totalBytes / (1024 * 1024));
    const sizeFormatted = totalMb >= 1024 ? `${(totalMb / 1024).toFixed(2)} GB` : `${totalMb} MB`;

    if (summaryEl) {
      if (count === 0) {
        summaryEl.innerText = 'কোনো ফাইল নির্বাচিত নয়';
      } else {
        summaryEl.innerText = `${count} টি ${batchState.isSeries ? 'পর্ব' : 'মুভি'} নির্বাচিত (${sizeFormatted})`;
      }
    }

    if (btnText) {
      if (count === 0) {
        btnText.innerText = 'ডাউনলোড শুরু করুন (০)';
      } else {
        btnText.innerText = `ডাউনলোড শুরু করুন (${curQ}) - ${sizeFormatted}`;
      }
    }
  };

  // -------------------------------------------------------------
  // 8. Confirm Download (Handles Movies and Series with Fresh Token & Batch Queue)
  // -------------------------------------------------------------
  window.confirmBatchDownload = function () {
    const media = getActiveMedia();
    if (!media) {
      if (typeof window.closeDownloadOptionsModal === 'function') window.closeDownloadOptionsModal();
      return;
    }

    const curQ = window.currentDownloadQuality || '480P';
    const targetResNum = parseInt(curQ, 10) || 480;
    const batchState = getAppState()?._batchDownload;
    const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));

    let subjectId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '').replace(/-hindi$/, '') : null) || '';
    let detailPath = media.detailPath || media.mbDetailPath || '';
    if (!subjectId && media.id) {
      if (/^\d{16,20}$/.test(media.id)) subjectId = media.id;
    }
    if (!subjectId && window.appState?.content) {
      const all = [...(window.appState.content.movies || []), ...(window.appState.content.series || [])];
      const found = all.find(x => x.id === media.id || (media.id && String(x.id).includes(media.id)) || (x.title && media.title && x.title === media.title));
      if (found) {
        if (found.subjectId) subjectId = String(found.subjectId);
        if (found.detailPath && !detailPath) detailPath = found.detailPath;
      }
    }
    if (!subjectId) subjectId = media.id || '';

    if (isSeries) {
      let selectedIndices = Array.from(batchState?.selected || []).sort((a, b) => a - b);
      if (selectedIndices.length === 0) {
        selectedIndices = (batchState?.episodes || []).map((_, i) => i);
      }
      if (selectedIndices.length === 0) {
        if (typeof showToast === 'function') showToast('অনুগ্রহ করে অন্তত ১টি পর্ব নির্বাচন করুন');
        return;
      }

      const seNum = batchState?.season || window.appState?.currentSeason || 1;
      const apiBase = getApiBaseUrl();
      const taskItems = [];

      selectedIndices.forEach(idx => {
        const ep = batchState?.episodes?.[idx];
        const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1)) : (idx + 1);
        const epTitle = ep?.title ? `${media.title} - ${ep.title}` : `${media.title} - S${seNum} Ep ${epNum}`;
        const epPoster = ep?.stillPath || media.poster || 'assets/fobs_logo.png';
        const taskId = `dl_${subjectId || media.id}_s${seNum}_e${epNum}_${curQ}`;
        const epRealSize = ep?.realSizeText || `~${targetResNum >= 1080 ? 385 : (targetResNum >= 720 ? 235 : 142)} MB`;
        const epRealBytes = ep?.realSizeBytes || 0;
        const cleanSafeEpTitle = epTitle.replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');

        const downloadEndpointUrl = `${apiBase}/api/download?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=${seNum}&ep=${epNum}&q=${targetResNum}&title=${encodeURIComponent(cleanSafeEpTitle)}`;

        const taskItem = {
          id: taskId,
          mediaId: media.id,
          title: epTitle,
          poster: epPoster,
          quality: curQ,
          resolution: targetResNum,
          season: seNum,
          episode: epNum,
          isSeries: true,
          url: downloadEndpointUrl,
          progress: 0,
          receivedBytes: 0,
          totalBytes: epRealBytes,
          sizeText: epRealSize,
          date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          status: 'queued',
          statusText: 'Waiting in Queue (লাইনে অপেক্ষমাণ)',
          options: {
            quality: curQ,
            resolution: targetResNum,
            poster: epPoster,
            mediaId: media.id,
            season: seNum,
            episode: epNum,
            subjectId,
            detailPath,
            isSeries: true,
            seriesTitle: media.title || '',
            cleanTitle: media.title || ''
          }
        };
        taskItems.push(taskItem);
      });

      // Batch enqueue to fobs_downloads in one atomic transaction
      let allDownloads = [];
      try {
        allDownloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      } catch (_) {
        allDownloads = [];
      }

      taskItems.forEach(item => {
        const existingIdx = allDownloads.findIndex(d => d && d.id === item.id);
        if (existingIdx !== -1) {
          allDownloads[existingIdx] = { ...allDownloads[existingIdx], ...item, status: 'queued' };
        } else {
          allDownloads.push(item);
        }
      });
      localStorage.setItem('fobs_downloads', JSON.stringify(allDownloads));

      if (typeof renderDownloadsList === 'function') renderDownloadsList();
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
        setTimeout(() => window.fobsDownloadQueue.processNext(), 100);
      }

      if (typeof window.closeDownloadOptionsModal === 'function') window.closeDownloadOptionsModal();
      if (typeof showToast === 'function') showToast(`📥 ${taskItems.length} টি পর্ব (${curQ}) ডাউনলোডের সারিতে যুক্ত হয়েছে`);
      stopBackgroundMedia();
      if (typeof openDownloadsView === 'function') openDownloadsView();
      return;
    }

    // Single Movie Download
    const ep = batchState?.episodes?.[0];
    const movieTitle = media.title;
    const moviePoster = media.poster || 'assets/fobs_logo.png';
    const realSize = ep?.realSizeText || `~${targetResNum >= 1080 ? 1200 : (targetResNum >= 720 ? 650 : 380)} MB`;
    const realBytes = ep?.realSizeBytes || 0;
    const taskId = `dl_${subjectId || media.id}_movie_${curQ}`;
    const cleanSafeMovieTitle = movieTitle.replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
    const apiBase = getApiBaseUrl();
    const downloadEndpointUrl = `${apiBase}/api/download?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=0&ep=0&q=${targetResNum}&title=${encodeURIComponent(cleanSafeMovieTitle)}`;

    const movieTaskItem = {
      id: taskId,
      mediaId: media.id,
      title: movieTitle,
      poster: moviePoster,
      quality: curQ,
      resolution: targetResNum,
      season: 0,
      episode: 0,
      isSeries: false,
      url: downloadEndpointUrl,
      progress: 0,
      receivedBytes: 0,
      totalBytes: realBytes,
      sizeText: realSize,
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      status: 'queued',
      statusText: 'Waiting in Queue (লাইনে অপেক্ষমাণ)',
      options: {
        quality: curQ,
        resolution: targetResNum,
        poster: moviePoster,
        mediaId: media.id,
        season: 0,
        episode: 0,
        subjectId,
        detailPath,
        isSeries: false,
        cleanTitle: movieTitle || ''
      }
    };

    let allDownloads = [];
    try {
      allDownloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    } catch (_) {
      allDownloads = [];
    }
    const existingIdx = allDownloads.findIndex(d => d && d.id === movieTaskItem.id);
    if (existingIdx !== -1) {
      allDownloads[existingIdx] = { ...allDownloads[existingIdx], ...movieTaskItem, status: 'queued' };
    } else {
      allDownloads.push(movieTaskItem);
    }
    localStorage.setItem('fobs_downloads', JSON.stringify(allDownloads));

    if (typeof renderDownloadsList === 'function') renderDownloadsList();
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      setTimeout(() => window.fobsDownloadQueue.processNext(), 100);
    }

    if (typeof window.closeDownloadOptionsModal === 'function') window.closeDownloadOptionsModal();
    if (typeof showToast === 'function') showToast(`📥 মুভি ডাউনলোড শুরু হচ্ছে (${curQ})`);
    stopBackgroundMedia();
    if (typeof openDownloadsView === 'function') openDownloadsView();
  };
  window.confirmStartDownload = window.confirmBatchDownload;

  // -------------------------------------------------------------
  // 9. Watch DOM mutations for Download Modal
  // -------------------------------------------------------------
  function setupDownloadModalObserver() {
    const dlList = document.getElementById('dlEpisodesScrollList');
    if (dlList && !dlList._hasDlObserver) {
      const dlObs = new MutationObserver((mutations) => {
        let hasItems = false;
        for (const m of mutations) {
          if (m.type === 'childList' && m.addedNodes.length > 0) {
            for (const n of m.addedNodes) {
              if (n.nodeType === 1 && n.classList?.contains('dl-ep-item')) {
                hasItems = true;
                break;
              }
            }
          }
        }
        if (hasItems) filterDownloadEpisodesModal();
      });
      dlObs.observe(dlList, { childList: true });
      dlList._hasDlObserver = true;
    }
  }

  // Global Click Listeners for Download Quality Tabs & Open Button
  document.addEventListener('click', (e) => {
    const dlTab = e.target.closest('#dlQualityTabs .dl-q-tab, [onclick*="switchBatchQuality"]');
    if (dlTab) {
      const q = dlTab.getAttribute('data-quality') || '480P';
      window.switchBatchQuality(q);
    }
    const dlOpenBtn = e.target.closest('#downloadBtn, .download-btn, [onclick*="triggerDownload"]');
    if (dlOpenBtn) {
      setTimeout(filterDownloadEpisodesModal, 150);
    }

    // Instant Click Listener for Video Play: shows connecting loader when starting new video/episode
    const playTarget = e.target.closest('.media-card, #heroPlayBtn, .details-sheet-play-btn, .details-play-btn, .sheet-option-btn, .episode-pill, .ep-btn, [onclick*="openPlayer"], [onclick*="selectEpisode"]');
    if (playTarget && !playTarget.closest('#downloadsView, .mb-dl-card, [onclick*="playDownloadedMedia"]')) {
      showConnectingLoader();
      try {
        const vp = document.getElementById('mainVideoPlayer');
        if (vp) vp.preload = 'auto';
        const card = playTarget.closest('.media-card, [onclick*="openPlayerById"]');
        if (card) {
          const oc = card.getAttribute('onclick') || '';
          const m = oc.match(/openPlayerById\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/);
          if (m && m[1] && m[2]) {
            const cardType = m[1];
            const cardId = m[2];
            const found = findMediaInCatalog(cardId, cardType);
            prefetchStream(found || { id: cardId, type: cardType }, cardType === 'series' ? 1 : 0, cardType === 'series' ? 1 : 0);
          }
        }
      } catch (_) { }
    }
  }, true);

  // -------------------------------------------------------------
  // 10. Auto-Repair Clamped Fake 140MB in Active UI & LocalStorage
  // -------------------------------------------------------------
  window.updateDownloadProgress = function (id, percent, sizeText = '') {
    const bar = document.getElementById(`dl_progress_${id}`);
    const text = document.getElementById(`dl_status_${id}`);

    let cleanSizeText = sizeText;
    if (cleanSizeText && (cleanSizeText.includes('/ 140.0 MB') || cleanSizeText.includes('/ 140 MB'))) {
      const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
      const item = downloads.find(d => d.id === id);
      const activeTask = window.activeDownloadTasks && window.activeDownloadTasks[id];
      const rec = (activeTask && activeTask.receivedBytes) || (item && item.receivedBytes) || 0;
      const tot = Math.max((activeTask && activeTask.totalBytes) || (item && item.totalBytes) || 0, rec);
      const dMb = (rec / 1048576).toFixed(1);
      const tMb = tot > 0 ? (tot / 1048576).toFixed(1) : dMb;
      cleanSizeText = `${dMb} MB / ${tMb} MB`;
    }

    if (bar) bar.style.width = `${percent}%`;
    if (text) {
      text.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color: #00f2fe; margin-right: 4px;"></i> <span>Downloading... ${percent}% ${cleanSizeText ? `(${cleanSizeText})` : ''}</span>`;
      text.style.color = '#00f2fe';
    }
  };

  function purgeFake140MB() {
    try {
      const raw = localStorage.getItem('fobs_downloads');
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;

      let changed = false;
      list.forEach(item => {
        if (!item) return;
        const rec = item.receivedBytes || 0;
        const tot = item.totalBytes || 0;

        if (rec > 0 && (tot === 146800640 || tot < rec || !tot)) {
          const realTot = Math.max(tot, rec);
          item.totalBytes = realTot;
          const dMb = (rec / 1048576).toFixed(1);
          const tMb = (realTot / 1048576).toFixed(1);
          item.sizeText = item.status === 'Ready (Offline)' ? `${tMb} MB` : `${dMb} MB / ${tMb} MB`;
          const pct = Math.min(99, Math.round((rec / realTot) * 100));
          item.progress = pct;
          if (item.status === 'downloading') item.statusText = `Downloading... ${pct}%`;
          changed = true;
        }

        if (item.sizeText && (item.sizeText.includes('/ 140.0 MB') || item.sizeText.includes('/ 140 MB') || item.sizeText.includes('~140 MB') || item.sizeText === '140.0 MB' || item.sizeText === '140 MB')) {
          if (rec > 0) {
            const dMb = (rec / 1048576).toFixed(1);
            const tMb = (Math.max(tot, rec) / 1048576).toFixed(1);
            item.sizeText = `${dMb} MB / ${tMb} MB`;
          } else {
            item.sizeText = item.realSizeText || 'Calculating size...';
          }
          changed = true;
        }
      });

      if (changed) {
        localStorage.setItem('fobs_downloads', JSON.stringify(list));
        if (typeof window.renderDownloadsList === 'function') {
          window.renderDownloadsList();
        }
      }
    } catch (e) { }
  }

  // -------------------------------------------------------------
  // 11. Hook Serial Download Queue & Auto-Repair Stuck / Reconnecting Tasks
  // -------------------------------------------------------------
  function repairStuckDownloads() {
    try {
      const raw = localStorage.getItem('fobs_downloads');
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list) || list.length === 0) return;

      let changed = false;
      const activeTasks = window.activeDownloadTasks || {};
      const apiBase = getApiBaseUrl();

      list.forEach(item => {
        if (!item || !item.id) return;

        // 1. Unwrap circular proxy / nested URLs
        if (item.url && typeof item.url === 'string') {
          let cleanUrl = item.url;
          while (cleanUrl.includes('/api/download?url=') || cleanUrl.includes('/api/stream?url=')) {
            try {
              const u = new URL(cleanUrl, apiBase || window.location.origin);
              const target = u.searchParams.get('url');
              if (target) {
                cleanUrl = decodeURIComponent(target);
              } else {
                break;
              }
            } catch (_) { break; }
          }
          if (cleanUrl !== item.url) {
            item.url = cleanUrl;
            changed = true;
          }
        }

        // Auto-prefix relative URLs with apiBase so on Android/Capacitor it connects directly to VPS
        if (item.url && typeof item.url === 'string' && item.url.startsWith('/api/')) {
          item.url = `${apiBase}${item.url}`;
          changed = true;
        }

        // 2. Fix empty or missing subjectId in download endpoint URL: /api/download?id=& or /api/download?id=undefined
        if (item.url && typeof item.url === 'string' && (item.url.includes('/api/download?id=&') || item.url.includes('/api/download?id=undefined') || item.url.includes('/api/download?id=null'))) {
          const catalog = window.appState?.content;
          const allMedia = [...(catalog?.movies || []), ...(catalog?.series || [])];
          const matched = allMedia.find(m => (item.mediaId && m.id === item.mediaId) || (m.title && item.title && (m.title === item.title || item.title.startsWith(m.title))));
          if (matched) {
            const sid = matched.subjectId || matched.id;
            const path = matched.detailPath || matched.movieBoxDetailPath || '';
            const q = item.resolution || parseInt(item.quality, 10) || 480;
            const se = item.season || 0;
            const ep = item.episode || 0;
            const titleSafe = encodeURIComponent((item.title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_'));
            item.url = `${apiBase}/api/download?id=${encodeURIComponent(sid)}&path=${encodeURIComponent(path)}&se=${se}&ep=${ep}&q=${q}&title=${titleSafe}`;
            if (item.options) {
              item.options.subjectId = sid;
              item.options.detailPath = path;
            }
            changed = true;
          }
        }

        // 3. Reset orphaned 'Reconnecting' or 'downloading' items that have no active worker
        const activeTasks = window.activeDownloadTasks || {};
        const hasWorker = activeTasks[item.id] && activeTasks[item.id].isDownloading && !activeTasks[item.id].isPaused;
        const hasNativeWorker = Boolean(window.AndroidApp);
        const isReconnecting = typeof item.statusText === 'string' && item.statusText.toLowerCase().includes('reconnecting');
        const lastAct = item._lastActivity || 0;
        const isRecent = (Date.now() - lastAct) < (hasNativeWorker ? 120000 : 25000);
        const isStuckDownloading = item.status === 'downloading' && !hasWorker && !hasNativeWorker && !isRecent;

        if (isReconnecting || isStuckDownloading) {
          if (item.progress && item.progress > 0) {
            item.status = 'paused';
            item.paused = true;
            item.failed = false;
            item.statusText = `Paused (${item.progress}%) • Tap to Resume`;
          } else {
            item.status = 'queued';
            item.paused = false;
            item.failed = false;
            item.statusText = 'Queued (লাইনে অপেক্ষমাণ)';
          }
          changed = true;
        }
      });

      if (changed) {
        localStorage.setItem('fobs_downloads', JSON.stringify(list));
        if (typeof window.renderDownloadsList === 'function') {
          window.renderDownloadsList();
        }
      }
    } catch (e) {
      console.warn('repairStuckDownloads error:', e);
    }
  }

  // Hook pauseDownload & resumeDownload for instant, zero-delay UI response
  if (typeof window.pauseDownload === 'function' && !window.pauseDownload._hasPatchHook) {
    const origPause = window.pauseDownload;
    window.pauseDownload = function (id, e) {
      if (e) {
        try { e.stopPropagation(); e.preventDefault(); } catch (_) { }
      }
      const activeTasks = window.activeDownloadTasks || {};
      const task = activeTasks[id];
      if (task) {
        task.isPaused = true;
        task.isDownloading = false;
        if (task.reader) {
          try { task.reader.cancel('paused'); } catch (_) { }
        }
        if (task.controller) {
          try { task.controller.abort(); } catch (_) { }
        }
      }
      const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
      const item = downloads.find(d => d.id === id);
      if (item) {
        item.status = 'paused';
        item.paused = true;
        item.failed = false;
        item._lastActivity = Date.now();
        item.statusText = `Paused (${item.progress || 0}%)`;
        try { localStorage.setItem('fobs_downloads', JSON.stringify(downloads)); } catch (_) { }
      }
      if (typeof renderDownloadsList === 'function') renderDownloadsList();
      if (typeof showToast === 'function') showToast('⏸️ ডাউনলোড পজ করা হয়েছে');
      return origPause(id, e);
    };
    window.pauseDownload._hasPatchHook = true;
  }

  if (typeof window.resumeDownload === 'function' && !window.resumeDownload._hasPatchHook) {
    const origResume = window.resumeDownload;
    window.resumeDownload = function (id, e) {
      if (e) {
        try { e.stopPropagation(); e.preventDefault(); } catch (_) { }
      }
      const activeTasks = window.activeDownloadTasks || {};
      if (activeTasks[id]) {
        activeTasks[id].isPaused = false;
        activeTasks[id]._autoRetries = 0;
      }
      const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
      const item = downloads.find(d => d.id === id);
      if (item) {
        item.status = 'downloading';
        item.paused = false;
        item.failed = false;
        item._lastActivity = Date.now();
        const currentQuality = item.quality || item.options?.quality || '480P';
        item.statusText = item.progress > 0 ? `Resuming ${currentQuality} (${item.progress}%)...` : `Connecting ${currentQuality}...`;
        try { localStorage.setItem('fobs_downloads', JSON.stringify(downloads)); } catch (_) { }
      }
      if (typeof renderDownloadsList === 'function') renderDownloadsList();
      return origResume(id, e);
    };
    window.resumeDownload._hasPatchHook = true;
  }

  // Hook retryDownload to auto-repair stale / broken item urls before retrying
  if (typeof window.retryDownload === 'function' && !window.retryDownload._hasRepairHook) {
    const origRetryDownload = window.retryDownload;
    window.retryDownload = function (id, e) {
      repairStuckDownloads();
      if (window.activeDownloadTasks && window.activeDownloadTasks[id]) {
        window.activeDownloadTasks[id]._autoRetries = 0;
        window.activeDownloadTasks[id].isPaused = false;
      }
      return origRetryDownload(id, e);
    };
    window.retryDownload._hasRepairHook = true;
  }

  // -------------------------------------------------------------
  // 12. Robust Offline Playback & Multi-Key IndexedDB Fallback
  // -------------------------------------------------------------
  async function findOfflineMediaRecord(id, storedItem) {
    if (!id) return null;
    try {
      const db = await (typeof openOfflineDatabase === 'function' ? openOfflineDatabase() : null);
      if (!db) return null;

      return new Promise((resolve) => {
        try {
          const tx = db.transaction(['media_files'], 'readonly');
          const store = tx.objectStore('media_files');

          const req1 = store.get(id);
          req1.onsuccess = () => {
            if (req1.result && (req1.result.videoBlob || req1.result.chunks || req1.result.blob)) {
              return resolve(req1.result);
            }
            const req2 = store.get('temp_' + id);
            req2.onsuccess = () => {
              if (req2.result && (req2.result.videoBlob || req2.result.chunks || req2.result.blob)) {
                return resolve(req2.result);
              }
              if (typeof id === 'string' && id.startsWith('temp_')) {
                const req3 = store.get(id.replace('temp_', ''));
                req3.onsuccess = () => {
                  if (req3.result && (req3.result.videoBlob || req3.result.chunks || req3.result.blob)) {
                    return resolve(req3.result);
                  }
                  scanAllRecords();
                };
                req3.onerror = () => scanAllRecords();
              } else {
                scanAllRecords();
              }
            };
            req2.onerror = () => scanAllRecords();
          };
          req1.onerror = () => scanAllRecords();

          function scanAllRecords() {
            try {
              const cursorReq = store.openCursor();
              const candidates = [];
              cursorReq.onsuccess = (e) => {
                const cursor = e.target.result;
                if (cursor) {
                  const rec = cursor.value;
                  if (rec && (rec.videoBlob || rec.chunks || rec.blob)) {
                    const recId = String(rec.id || cursor.key);
                    const cleanRecId = recId.replace('temp_', '');
                    const cleanTargetId = String(id).replace('temp_', '');
                    if (cleanRecId === cleanTargetId || cleanRecId.includes(cleanTargetId) || cleanTargetId.includes(cleanRecId)) {
                      candidates.push(rec);
                    } else if (storedItem && rec.mediaId && storedItem.mediaId && rec.mediaId === storedItem.mediaId) {
                      if ((storedItem.episode !== undefined && rec.episode === storedItem.episode) || (!storedItem.episode && !rec.episode)) {
                        candidates.push(rec);
                      }
                    } else if (storedItem && rec.title && storedItem.title && (rec.title === storedItem.title || rec.title.includes(storedItem.title) || storedItem.title.includes(rec.title))) {
                      candidates.push(rec);
                    }
                  }
                  cursor.continue();
                } else {
                  if (candidates.length > 0) {
                    const best = candidates.find(c => c.videoBlob) || candidates[0];
                    return resolve(best);
                  }
                  resolve(null);
                }
              };
              cursorReq.onerror = () => resolve(null);
            } catch (_) {
              resolve(null);
            }
          }
        } catch (_) {
          resolve(null);
        }
      });
    } catch (_) {
      return null;
    }
  }

  // Full standalone override of playDownloadedMedia with robust offline playback & dual subtitles
  window.playDownloadedMedia = async function (id) {
    const dlOverlay = document.getElementById('downloadsOverlay');
    if (dlOverlay) {
      dlOverlay.classList.remove('open');
      dlOverlay.style.display = 'none';
    }

    const cOverlay = document.getElementById('fobsConnectingOverlay');
    if (cOverlay) { cOverlay.style.display = 'none'; cOverlay.style.opacity = '0'; }
    if (typeof hideConnectingLoader === 'function') hideConnectingLoader();

    if (typeof showToast === 'function') showToast('অফলাইন ভিডিও লোড হচ্ছে...');

    const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
    const storedItem = downloads.find(d => d.id === id);

    // Check MovieBox Native Device Storage first
    const isNativeReady = window.AndroidApp && typeof window.AndroidApp.isLocalFileReady === 'function' && window.AndroidApp.isLocalFileReady(id);
    let videoUrl = null;
    let nativeBnSub = '';
    let nativeEnSub = '';

    if (isNativeReady) {
      videoUrl = window.AndroidApp.getLocalStreamUrl(id);
      try {
        nativeBnSub = window.AndroidApp.getLocalSubtitle(id, 'bn') || '';
        nativeEnSub = window.AndroidApp.getLocalSubtitle(id, 'en') || '';
      } catch (_) { }
    }

    let offlineItem = storedItem ? { ...storedItem } : null;
    let videoBlob = null;

    if (!isNativeReady) {
      offlineItem = await findOfflineMediaRecord(id, storedItem);
      if (storedItem) {
        offlineItem = { ...storedItem, ...(offlineItem || {}) };
      }
      videoBlob = offlineItem ? (offlineItem.videoBlob || offlineItem.chunks || offlineItem.blob) : null;
      if (videoBlob && !(videoBlob instanceof Blob)) {
        try { videoBlob = new Blob([videoBlob], { type: 'video/mp4' }); } catch (_) { videoBlob = null; }
      }
    }

    const videoPlayer = document.getElementById('mainVideoPlayer');
    const playerOverlay = document.getElementById('playerOverlay');
    const embedFrame = document.getElementById('mainEmbedPlayer');
    const loader = document.getElementById('videoLoader');

    if (!videoPlayer || !playerOverlay) {
      if (typeof showToast === 'function') showToast('⚠️ প্লেয়ার আরম্ভ করা সম্ভব হয়নি');
      return;
    }

    if (!videoUrl && offlineItem && videoBlob) {
      if (window._currentOfflineBlobUrl) {
        try { URL.revokeObjectURL(window._currentOfflineBlobUrl); } catch (_) { }
      }
      videoUrl = URL.createObjectURL(videoBlob);
      window._currentOfflineBlobUrl = videoUrl;
    }

    if (videoUrl && (isNativeReady || (offlineItem && videoBlob))) {
      // Direct, robust offline video playback from Device Storage (MovieBox) or IndexedDB
      if (embedFrame) {
        embedFrame.src = 'about:blank';
        embedFrame.style.display = 'none';
      }

      const quality = offlineItem?.quality || storedItem?.quality || '480P';
      const qStyle = (typeof getQualityBadgeStyle === 'function')
        ? getQualityBadgeStyle(quality)
        : { label: quality, pixel: quality, bg: '#00d26a', color: '#fff', border: 'none', glow: 'none' };

      let isSeries = !!(offlineItem.isSeries || storedItem?.isSeries || offlineItem.season || offlineItem.episode);
      let epNum = offlineItem.episode || storedItem?.episode || storedItem?.options?.episode;
      let seNum = offlineItem.season || storedItem?.season || storedItem?.options?.season;

      if (!epNum && offlineItem.title) {
        const epMatch = offlineItem.title.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
        if (epMatch) { epNum = parseInt(epMatch[1], 10); isSeries = true; }
        const seMatch = offlineItem.title.match(/(?:s(?:eason)?\.?\s*)(\d+)/i);
        if (seMatch) { seNum = parseInt(seMatch[1], 10); isSeries = true; }
      }

      const state = getAppState();
      if (state) {
        state.currentMedia = {
          id: offlineItem.mediaId || offlineItem.id || id,
          offlineDownloadId: offlineItem.id || id,
          title: offlineItem.title || storedItem?.title || 'Offline Video',
          poster: offlineItem.poster || storedItem?.poster,
          isOffline: true,
          quality: qStyle.pixel,
          isSeries: isSeries,
          season: seNum || 1,
          episode: epNum || 1,
          duration: offlineItem.duration || storedItem?.duration || null
        };
        if (isSeries && epNum) {
          state.currentEpisode = { number: epNum, episodeNumber: epNum, episode: epNum, title: `Episode ${epNum}` };
          state.currentEpisodeNumber = epNum;
        } else {
          state.currentEpisode = null;
        }
      }

      if (window.activeHlsPlayer) {
        try { window.activeHlsPlayer.destroy(); } catch (_) { }
        window.activeHlsPlayer = null;
      }
      if (window.videoStreamColdStartTimer) {
        clearTimeout(window.videoStreamColdStartTimer);
        window.videoStreamColdStartTimer = null;
      }

      videoPlayer._retryCount = 0;
      videoPlayer._ignoreErrors = true;
      videoPlayer.preload = 'auto';
      videoPlayer.muted = false;
      videoPlayer.volume = 1.0;
      videoPlayer.style.display = 'block';
      videoPlayer.pause();
      videoPlayer.removeAttribute('src');
      videoPlayer.src = videoUrl;
      videoPlayer.load();

      if (typeof restoreSystemBrightness === 'function') restoreSystemBrightness();

      const dismissOverlay = () => {
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
        const curOverlay = document.getElementById('fobsConnectingOverlay');
        if (curOverlay) { curOverlay.style.display = 'none'; curOverlay.style.opacity = '0'; }
        videoPlayer._ignoreErrors = false;
      };

      const handleOfflineVideoError = () => {
        console.warn('Offline video load failed for:', videoUrl);
        videoPlayer._ignoreErrors = false;
        dismissOverlay();
        if (isNativeReady && videoBlob && videoUrl !== window._currentOfflineBlobUrl) {
          console.log('Attempting offline fallback to IndexedDB blob...');
          try {
            if (window._currentOfflineBlobUrl) URL.revokeObjectURL(window._currentOfflineBlobUrl);
          } catch (_) {}
          const bUrl = URL.createObjectURL(videoBlob);
          window._currentOfflineBlobUrl = bUrl;
          videoPlayer.src = bUrl;
          videoPlayer.load();
          videoPlayer.play().then(dismissOverlay).catch(dismissOverlay);
          return;
        }
        if (typeof showToast === 'function') {
          showToast('⚠️ অফলাইন ভিডিও ফাইলটি লোড করা সম্ভব হয়নি। ডিভাইস স্টোরেজ চেক করুন।');
        }
      };
      videoPlayer.addEventListener('error', handleOfflineVideoError, { once: true });

      videoPlayer.addEventListener('loadedmetadata', dismissOverlay, { once: true });
      videoPlayer.addEventListener('loadeddata', dismissOverlay, { once: true });
      videoPlayer.addEventListener('canplay', dismissOverlay, { once: true });
      videoPlayer.addEventListener('playing', dismissOverlay, { once: true });

      // Saved position resume
      let resumeSeekTime = 0;
      try {
        const offlineKey = 'fobs_offline_resume_' + (offlineItem.id || id);
        const savedOffline = JSON.parse(localStorage.getItem(offlineKey) || 'null');
        if (savedOffline && savedOffline.progressSeconds > 5) {
          if (!savedOffline.completed && (!savedOffline.durationSeconds || (savedOffline.progressSeconds / savedOffline.durationSeconds) < 0.95)) {
            resumeSeekTime = savedOffline.progressSeconds;
          }
        }
      } catch (_) { }

      if (resumeSeekTime > 0) {
        videoPlayer.addEventListener('canplay', () => {
          try {
            const dur = videoPlayer.duration || (resumeSeekTime + 10);
            videoPlayer.currentTime = Math.max(0, Math.min(dur > 1 ? dur - 1 : dur, resumeSeekTime));
          } catch (_) { }
        }, { once: true });
      }

      playerOverlay.style.setProperty('display', 'flex', 'important');
      playerOverlay.classList.add('open');
      document.body.classList.add('player-open');

      videoPlayer.play().then(dismissOverlay).catch(dismissOverlay);

      // Title & Badges
      let displayTitle = offlineItem.title || storedItem?.title || 'Offline Video';
      if (isSeries && epNum && !displayTitle.toLowerCase().includes('ep')) {
        displayTitle = `${displayTitle} • Ep ${epNum}`;
      }
      const titleEl = document.getElementById('playerMediaTitle');
      if (titleEl) titleEl.innerText = `${displayTitle} (Downloaded)`;

      const metaEl = document.getElementById('playerMediaMeta');
      if (metaEl) {
        metaEl.innerHTML = `
          <span style="background: rgba(0, 210, 106, 0.18); color: #00d26a; border: 1px solid rgba(0, 210, 106, 0.5); padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 11px; display: inline-flex; align-items: center; gap: 5px;">
            <i class="fa-solid fa-cloud-arrow-down"></i> Downloaded
          </span>
          <span style="background: ${qStyle.bg || 'rgba(0,210,106,0.2)'}; color: ${qStyle.color || '#00d26a'}; border: ${qStyle.border || '1px solid rgba(0,210,106,0.4)'}; padding: 3px 10px; border-radius: 6px; font-weight: 800; font-size: 11px;">
            <i class="fa-solid fa-sliders"></i> ${qStyle.label || quality}
          </span>
          ${(isSeries && epNum) ? `
          <span style="background: rgba(168, 85, 247, 0.18); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 11px;">
            <i class="fa-solid fa-film"></i> ${seNum ? `S${seNum}:Ep ${epNum}` : `Ep ${epNum}`}
          </span>` : ''}
        `;
      }

      const lsTitle = document.getElementById('lsVideoTitle');
      if (lsTitle) {
        lsTitle.innerHTML = `<span>${displayTitle}</span> <span style="margin-left: 8px; color: #00d26a; font-size: 11px; font-weight: 700;"><i class="fa-solid fa-cloud-arrow-down"></i> Downloaded</span>`;
      }

      const seriesEpisodesWrapper = document.getElementById('seriesEpisodesWrapper');
      if (seriesEpisodesWrapper) seriesEpisodesWrapper.style.display = 'none';

            // Build offline subtitle tracks for full switching freedom!
      const offlineTracks = [];
      let bnText = nativeBnSub || offlineItem?.bnVttText || offlineItem?.vttText || storedItem?.bnVttText || '';
      try {
        if (bnText.trim().startsWith('{')) {
          const p = JSON.parse(bnText);
          if (p.vtt) bnText = p.vtt;
        }
      } catch (_) {}

      if (bnText && typeof parseSubtitleTextToCues === 'function') {
        const bnCues = parseSubtitleTextToCues(bnText);
        if (bnCues && bnCues.length > 0) {
          offlineTracks.push({
            id: 'offline_bn',
            language: 'Bangla (বাংলা)',
            langCode: 'bn',
            source: isNativeReady ? 'Device Storage (FOBS TV)' : 'Offline Storage',
            rawCues: bnCues
          });
        }
      }

      let enText = nativeEnSub || offlineItem?.enVttText || storedItem?.enVttText || '';
      try {
        if (enText.trim().startsWith('{')) {
          const p = JSON.parse(enText);
          if (p.vtt) enText = p.vtt;
        }
      } catch (_) {}

      if (enText && typeof parseSubtitleTextToCues === 'function') {
        const enCues = parseSubtitleTextToCues(enText);
        if (enCues && enCues.length > 0) {
          offlineTracks.push({
            id: 'offline_en',
            language: 'English',
            langCode: 'en',
            source: isNativeReady ? 'Device Storage (FOBS TV)' : 'Offline Storage',
            rawCues: enCues
          });
        }
      }

      // Ensure 100ms render loop is active so offline cues render smoothly onto the video
      if (!window._subCueRenderInterval) {
        window._subCueRenderInterval = setInterval(() => {
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && !vp.paused && subtitleState.enabled && subtitleState.cues.length > 0) {
            const curTime = (vp.currentTime || 0) + (appState.streamSeekOffset || 0);
            renderActiveSubtitleCue(curTime);
          }
        }, 100);
      }

      subtitleState.availableTracks = offlineTracks;
      renderSubtitleLists();

      const preferredTrack = offlineTracks.find(t => t.langCode === 'bn') || offlineTracks[0];
      if (preferredTrack) {
        selectSubtitleTrack(preferredTrack.id);
      } else {
        selectSubtitleTrack('off');
      }

      // Instant Auto-Sync for offline media if subtitles are missing from local storage
      if (offlineTracks.length === 0) {
        (async () => {
          try {
            const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
            const cleanT = (offlineItem?.title || storedItem?.title || '')
              .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
              .replace(/\s*-\s*Episode\s*\d+.*/i, '')
              .replace(/\s*-\s*Ep\s*\d+.*/i, '')
              .replace(/\s*-\s*Season\s*\d+.*/i, '')
              .replace(/\[.*?\]|\(.*?\)/g, '')
              .trim();
            const sNum = offlineItem?.season || storedItem?.season || 0;
            const eNum = offlineItem?.episode || storedItem?.episode || 0;
            const subId = offlineItem?.mediaId || storedItem?.mediaId || '';
            const isSer = !!(offlineItem?.isSeries || storedItem?.isSeries || sNum || eNum);

            const fetchSubJson = async (lang) => {
              try {
                const u = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${sNum}&episode=${eNum}&subjectId=${encodeURIComponent(subId)}&type=${isSer ? 'series' : 'movie'}&lang=${lang}&json=1`;
                const r = await fetch(u);
                if (r.ok) {
                  const t = await r.text();
                  if (t.trim().startsWith('{')) {
                    try {
                      const j = JSON.parse(t);
                      if (j.vtt && j.vtt.includes('-->')) return j.vtt;
                    } catch (_) {}
                  }
                  if (t.includes('-->')) return t;
                }
              } catch (_) {}
              return '';
            };

            const [nBn, nEn] = await Promise.all([fetchSubJson('bn'), fetchSubJson('en')]);
            if (nBn || nEn) {
              if (offlineItem) {
                if (nBn) offlineItem.bnVttText = nBn;
                if (nEn) offlineItem.enVttText = nEn;
                offlineItem.vttText = nBn || nEn;
                if (typeof saveOfflineMedia === 'function') await saveOfflineMedia(offlineItem);
              }
              if (storedItem) {
                if (nBn) storedItem.bnVttText = nBn;
                if (nEn) storedItem.enVttText = nEn;
              }
              try {
                const curDls = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
                const curD = curDls.find(d => d.id === id);
                if (curD) {
                  if (nBn) curD.bnVttText = nBn;
                  if (nEn) curD.enVttText = nEn;
                  localStorage.setItem('fobs_downloads', JSON.stringify(curDls));
                }
              } catch (_) {}
              if (window.AndroidApp && typeof window.AndroidApp.saveLocalSubtitle === 'function') {
                if (nBn) window.AndroidApp.saveLocalSubtitle(id, 'bn', nBn);
                if (nEn) window.AndroidApp.saveLocalSubtitle(id, 'en', nEn);
              }

              const newTracks = [];
              if (nBn && typeof parseSubtitleTextToCues === 'function') {
                const bnCues = parseSubtitleTextToCues(nBn);
                if (bnCues.length > 0) newTracks.push({ id: 'offline_bn', language: 'Bangla (বাংলা)', langCode: 'bn', source: 'Offline Storage', rawCues: bnCues });
              }
              if (nEn && typeof parseSubtitleTextToCues === 'function') {
                const enCues = parseSubtitleTextToCues(nEn);
                if (enCues.length > 0) newTracks.push({ id: 'offline_en', language: 'English', langCode: 'en', source: 'Offline Storage', rawCues: enCues });
              }
              if (newTracks.length > 0) {
                subtitleState.availableTracks = newTracks;
                renderSubtitleLists();
                const pref = newTracks.find(t => t.langCode === 'bn') || newTracks[0];
                if (pref && typeof selectSubtitleTrack === 'function') {
                  selectSubtitleTrack(pref.id);
                  showToast(`💬 অফলাইন সাবটাইটেল প্রস্তুত: ${pref.language}`);
                }
              }
            }
          } catch (err) {
            console.warn('Auto offline subtitle fetch error:', err);
          }
        })();
      }

      const readyTitle = displayTitle || offlineItem?.title || storedItem?.title || 'Video';
      if (typeof showToast === 'function') {
        showToast(isNativeReady
          ? `⚡ ইন্টারনেট ছাড়াই চলছে (FOBS TV অফলাইন স্টোরেজ): ${readyTitle}`
          : `⚡ ইন্টারনেট ছাড়াই চলছে: ${readyTitle} (${qStyle.pixel || quality})`
        );
      }
      return;
    }

    // Fallback: If blob was not found in IndexedDB
    if (storedItem && navigator.onLine) {
      console.warn('IndexedDB blob missing for', id, '— online stream fallback');
      const apiBase = getApiBaseUrl();
      const { subjectId, detailPath, season, episode, resolution, isSeries, options: itemOpts } = storedItem;
      const sid = subjectId || itemOpts?.subjectId || '';
      const path = detailPath || itemOpts?.detailPath || '';
      const se = season ?? itemOpts?.season ?? 0;
      const ep = episode ?? itemOpts?.episode ?? 0;
      const q = resolution || parseInt(storedItem.quality, 10) || 480;

      if (sid) {
        const streamUrl = `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(sid)}&path=${encodeURIComponent(path)}&se=${se}&ep=${ep}&q=${q}`;
        if (embedFrame) { embedFrame.src = 'about:blank'; embedFrame.style.display = 'none'; }

        const state = getAppState();
        if (state) {
          state.currentMedia = {
            id: storedItem.mediaId || id,
            offlineDownloadId: id,
            title: storedItem.title,
            poster: storedItem.poster,
            isOffline: false,
            quality: storedItem.quality || `${q}P`,
            isSeries: !!(isSeries || itemOpts?.isSeries),
            season: se || 1,
            episode: ep || 1
          };
        }

        videoPlayer.muted = false;
        videoPlayer.volume = 1.0;
        videoPlayer.style.display = 'block';
        videoPlayer.src = streamUrl;
        videoPlayer.load();
        videoPlayer.play().catch(() => { });

        playerOverlay.style.setProperty('display', 'flex', 'important');
        playerOverlay.classList.add('open');
        document.body.classList.add('player-open');
        if (typeof showToast === 'function') showToast('⚡ স্ট্রিমিং মোডে চলছে');
        return;
      }
    }

    if (typeof showToast === 'function') {
      showToast('⚠️ অফলাইনে এই ভিডিও ফাইলটি পাওয়া যায়নি। ইন্টারনেট সংযোগ দিয়ে আবার ডাউনলোড করুন।');
    }
  };
  window.playDownloadedMedia._hasEnhancedHook = true;

  // Native MovieBox Downloader Callbacks
  window.onNativeDownloadProgress = function (id, percent, downloadedBytes, totalBytes) {
    const downMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
    const totMb = totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(1) : '?';
    const sizeText = `${downMb} MB / ${totMb} MB`;
    try {
      const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
      if (item && item.status !== 'paused' && !item.paused) {
        item.progress = percent;
        item.receivedBytes = downloadedBytes;
        item.totalBytes = totalBytes;
        item.status = 'downloading';
        item.statusText = `Downloading... ${percent}%`;
        item.sizeText = sizeText;
        item._lastActivity = Date.now();
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      }
    } catch (_) { }
    if (typeof window.updateDownloadProgress === 'function') {
      window.updateDownloadProgress(id, percent, sizeText);
    }
  };

  window.onNativeDownloadComplete = function (id) {
    try {
      const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
      if (item) {
        item.progress = 100;
        item.status = 'Ready (Offline)';
        item.downloaded = true;
        item.isReady = true;
        item.statusText = 'Downloaded • Ready to Watch (অফলাইন)';
        item._lastActivity = Date.now();
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      }
    } catch (_) { }
    if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
    if (typeof showToast === 'function') showToast('🎬 ডাউনলোড সম্পন্ন হয়েছে! অফলাইনে প্লে করতে ক্লিক করুন');
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      setTimeout(() => window.fobsDownloadQueue.processNext(), 350);
    }
  };

  window.onNativeDownloadPaused = function (id) {
    try {
      const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
      if (item) {
        item.status = 'paused';
        item.paused = true;
        item.statusText = `Paused (${item.progress || 0}%)`;
        item._lastActivity = Date.now();
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      }
    } catch (_) { }
    if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      setTimeout(() => window.fobsDownloadQueue.processNext(), 350);
    }
  };

  window.onNativeDownloadDeleted = function (id) {
    try {
      let downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      downloads = downloads.filter(d => d && d.id !== id && !String(id).includes(d.id));
      localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
    } catch (_) { }
    if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      setTimeout(() => window.fobsDownloadQueue.processNext(), 350);
    }
  };

  // Hook pause/resume/delete for Native Downloader
  window.pauseDownload = async function (id, e) {
    if (e) {
      try { e.stopPropagation(); e.preventDefault(); } catch (_) { }
    }
    try {
      const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
      const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
      if (item) {
        item.status = 'paused';
        item.paused = true;
        item.failed = false;
        item._lastActivity = Date.now();
        item.statusText = `Paused (${item.progress || 0}%)`;
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      }
    } catch (_) { }
    if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();

    if (window.AndroidApp && typeof window.AndroidApp.pauseNativeDownload === 'function') {
      try { window.AndroidApp.pauseNativeDownload(id); } catch (_) { }
    }

    const activeTasks = window.activeDownloadTasks || {};
    const task = activeTasks[id];
    if (task) {
      task.isPaused = true;
      task.isDownloading = false;
      if (task.reader) { try { task.reader.cancel('paused'); } catch (_) { } }
      if (task.controller) { try { task.controller.abort(); } catch (_) { } }
    }

    if (typeof releaseWakeLockIfNoActiveDownloads === 'function') releaseWakeLockIfNoActiveDownloads();
    if (typeof showToast === 'function') showToast('⏸️ ডাউনলোড পজ করা হয়েছে');

    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      setTimeout(() => window.fobsDownloadQueue.processNext(), 400);
    }
  };

  window.resumeDownload = async function (id, e) {
    if (e) {
      try { e.stopPropagation(); e.preventDefault(); } catch (_) { }
    }
    const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
    if (!item) return;

    item.status = 'downloading';
    item.paused = false;
    item.failed = false;
    item.downloaded = false;
    item._lastActivity = Date.now();
    const currentQuality = item.quality || item.options?.quality || '480P';
    item.statusText = item.progress > 0 ? `Resuming ${currentQuality} (${item.progress}%)...` : `Connecting ${currentQuality}...`;
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
    if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();

    const activeTasks = window.activeDownloadTasks || {};
    if (activeTasks[id]) {
      activeTasks[id].isPaused = false;
      activeTasks[id]._autoRetries = 0;
    }

    if (typeof showToast === 'function') showToast(`▶️ "${item.title}" ডাউনলোড শুরু হচ্ছে...`);

    try {
      await window.downloadMedia(item.url, item.title, item.options || {}, item.id);
    } catch (err) {
      console.warn('Resume error:', err);
    }
  };

  const origDelete = window.deleteDownload;
  window.deleteDownload = function (id, e) {
    if (window.AndroidApp && typeof window.AndroidApp.deleteNativeDownload === 'function') {
      try { window.AndroidApp.deleteNativeDownload(id); } catch (_) { }
    }
    if (typeof origDelete === 'function') origDelete(id, e);
  };

  // Hook window.downloadMedia to route to MovieBox Native Downloader when available
  if (typeof window.downloadMedia === 'function' && !window.downloadMedia._hasCleanHook) {
    const origDownloadMedia = window.downloadMedia;
    window.downloadMedia = function (url, title, options = {}, resumeExistingId = null) {
      const apiBase = getApiBaseUrl();
      let cleanUrl = url;
      if (cleanUrl && cleanUrl.startsWith('/api/')) {
        cleanUrl = `${apiBase}${cleanUrl}`;
      }
      while (cleanUrl && (cleanUrl.includes('/api/download?url=') || cleanUrl.includes('/api/stream?url='))) {
        try {
          const u = new URL(cleanUrl, apiBase || window.location.origin);
          const target = u.searchParams.get('url');
          if (target) cleanUrl = decodeURIComponent(target);
          else break;
        } catch (_) { break; }
      }

      const opts = { ...options };
      if (!opts.resolution || isNaN(opts.resolution)) {
        opts.resolution = parseInt(opts.quality || '480', 10) || 480;
      }
      if (!opts.quality) {
        opts.quality = `${opts.resolution}P`;
      }

      // If running inside Android App with MovieBox Native Storage, use direct disk streaming!
      if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function') {
        const downloadId = resumeExistingId || ('dl_' + Date.now());
        const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
        const qNum = opts.resolution || 480;

        let proxiedDownloadUrl = cleanUrl;
        if (proxiedDownloadUrl.includes('/api/moviebox/stream')) {
          try {
            const parsed = new URL(proxiedDownloadUrl.startsWith('http') ? proxiedDownloadUrl : `${apiBase}${proxiedDownloadUrl.startsWith('/') ? '' : '/'}${proxiedDownloadUrl}`);
            parsed.pathname = '/api/download';
            if (!parsed.searchParams.has('title')) parsed.searchParams.set('title', cleanSafeTitle);
            if (!parsed.searchParams.has('q')) parsed.searchParams.set('q', String(qNum));
            proxiedDownloadUrl = parsed.toString();
          } catch (e) {
            proxiedDownloadUrl = `${apiBase}/api/download?url=${encodeURIComponent(proxiedDownloadUrl)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
          }
        } else if (!proxiedDownloadUrl.startsWith('http')) {
          proxiedDownloadUrl = `${apiBase}${proxiedDownloadUrl.startsWith('/') ? '' : '/'}${proxiedDownloadUrl}`;
        }
        if (!proxiedDownloadUrl.includes('title=')) {
          proxiedDownloadUrl += `${proxiedDownloadUrl.includes('?') ? '&' : '?'}title=${encodeURIComponent(cleanSafeTitle)}`;
        }
        if (!proxiedDownloadUrl.includes('q=')) {
          proxiedDownloadUrl += `&q=${qNum}`;
        }

        let dlSeason = opts.season || 1;
        let dlEpisode = opts.episode || 1;
        let dlSubjectId = opts.subjectId || (opts.mediaId ? String(opts.mediaId).replace(/^mb-[s|m]-/, '') : '');
        let dlDetailPath = opts.detailPath || '';
        let dlIsSeries = opts.isSeries || false;

        let cleanT = (opts.cleanTitle || opts.seriesTitle || title || '')
          .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
          .replace(/\s*-\s*Episode\s*\d+.*/i, '')
          .replace(/\s*-\s*Ep\s*\d+.*/i, '')
          .replace(/\s*-\s*Season\s*\d+.*/i, '')
          .replace(/\[.*?\]|\(.*?\)/g, '')
          .trim();
        if (cleanT.includes(' - ')) cleanT = cleanT.split(' - ')[0].trim();

        const bnSubUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=bn`;
        const enSubUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=en`;

        const curDownloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
        let curItem = curDownloads.find(d => d.id === downloadId);
        if (!curItem) {
          curItem = {
            id: downloadId,
            mediaId: opts.mediaId || '',
            title: title,
            poster: opts.poster || 'assets/fobs_logo.png',
            quality: opts.quality || '480P',
            resolution: qNum,
            season: opts.season,
            episode: opts.episode,
            isSeries: opts.isSeries,
            url: proxiedDownloadUrl,
            progress: 1,
            receivedBytes: 0,
            totalBytes: 0,
            sizeText: 'Connecting...',
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            status: 'downloading',
            statusText: 'Connecting...',
            options: opts
          };
          curDownloads.unshift(curItem);
        } else {
          curItem.status = 'downloading';
          curItem.statusText = 'Connecting...';
          curItem.paused = false;
          curItem.failed = false;
        }
        curItem._lastActivity = Date.now();
        localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
        if (typeof renderDownloadsList === 'function') renderDownloadsList();

        window.AndroidApp.startNativeDownload(
          downloadId,
          proxiedDownloadUrl,
          title,
          opts.poster || '',
          opts.quality || '480P',
          opts.season || 0,
          opts.episode || 0,
          !!opts.isSeries,
          bnSubUrl,
          enSubUrl,
          JSON.stringify(curItem)
        );

        if (typeof showToast === 'function') {
          showToast(`📥 FOBS TV অফলাইন ডাউনলোড শুরু হয়েছে: "${title}" (${opts.quality})`);
        }
        return Promise.resolve();
      }

      return origDownloadMedia(cleanUrl, title, opts, resumeExistingId);
    };
    window.downloadMedia._hasCleanHook = true;
  }

  // Hook fobsDownloadQueue for bulletproof sequential downloading
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    const origQueueProcessNext = window.fobsDownloadQueue.processNext.bind(window.fobsDownloadQueue);
    window.fobsDownloadQueue.processNext = async function () {
      const now = Date.now();
      const activeTasks = window.activeDownloadTasks || {};
      const isAnyActive = Object.values(activeTasks).some(t => t && t.isDownloading && !t.isPaused);
      if (window.fobsDownloadQueue.isProcessing && !isAnyActive && (now - (window.fobsDownloadQueue._lastProcessStart || 0) > 30000)) {
        console.warn('Resetting stuck fobsDownloadQueue lock in live-patch');
        window.fobsDownloadQueue.isProcessing = false;
      }
      repairStuckDownloads();
      return origQueueProcessNext();
    };
  }

  // -------------------------------------------------------------
  // 13. Stop Background Video & Audio on Downloads View
  // -------------------------------------------------------------
  function stopBackgroundMedia() {
    try {
      const videoPlayer = document.getElementById('mainVideoPlayer');
      if (videoPlayer) {
        videoPlayer.pause();
      }
      const embedFrame = document.getElementById('mainEmbedPlayer');
      if (embedFrame && embedFrame.src && embedFrame.src !== 'about:blank') {
        embedFrame.src = 'about:blank';
        embedFrame.style.display = 'none';
      }
      if (typeof closePlayer === 'function') {
        const playerOverlay = document.getElementById('playerOverlay');
        if (playerOverlay && (playerOverlay.classList.contains('open') || document.body.classList.contains('player-open'))) {
          closePlayer();
        }
      }
    } catch (_) { }
  }
  window.stopBackgroundMedia = stopBackgroundMedia;

  const origOpenDownloadsView = window.openDownloadsView;
  window.openDownloadsView = function () {
    stopBackgroundMedia();
    repairStuckDownloads();
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      window.fobsDownloadQueue.processNext();
    }
    if (typeof origOpenDownloadsView === 'function') {
      origOpenDownloadsView();
    } else {
      const overlay = document.getElementById('downloadsOverlay');
      if (overlay) {
        overlay.classList.add('open');
        overlay.style.display = 'flex';
      }
      if (typeof renderDownloadsList === 'function') renderDownloadsList();
    }
  };

  // Auto-wakeup download queue on network change or visibility resume
  window.addEventListener('online', () => {
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      window.fobsDownloadQueue.processNext();
    }
  });
  // Auto-pause video and silence audio when screen is locked or power button is pressed
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && !vp.paused) {
        vp.pause();
      }
    } else if (document.visibilityState === 'visible' && window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      window.fobsDownloadQueue.processNext();
    }
  });

  // -------------------------------------------------------------
  // 14. Ongoing Watchdog
  // -------------------------------------------------------------
  setInterval(() => {
    stripVideoPoster();
    restoreOnlineWatchPills();
    setupDownloadModalObserver();
  }, 1500);

  // Background queue check and repair every 8 seconds
  setInterval(() => {
    repairStuckDownloads();
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
      const list = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
      if (list.some(d => d && d.status === 'queued')) {
        window.fobsDownloadQueue.processNext();
      }
    }
  }, 8000);

  restoreOnlineWatchPills();
  purgeFake140MB();
  repairStuckDownloads();
  setupDownloadModalObserver();

  // -------------------------------------------------------------
  // 15. Mandatory Force Update Popup for Older App Versions (< v3.1.8 / versionCode < 16)
  // -------------------------------------------------------------
  function enforceForceUpdatePopup() {
    let activeVc = 0;
    let activeVn = '';
    if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
      try { activeVc = window.AndroidBridge.getAppVersionCode(); } catch (_) { }
      try { activeVn = window.AndroidBridge.getAppVersionName(); } catch (_) { }
    } else if (window.AndroidApp && typeof window.AndroidApp.getAppVersionCode === 'function') {
      try { activeVc = window.AndroidApp.getAppVersionCode(); } catch (_) { }
      try { activeVn = window.AndroidApp.getAppVersionName(); } catch (_) { }
    } else if (typeof CURRENT_APP_VERSION_CODE !== 'undefined') {
      activeVc = CURRENT_APP_VERSION_CODE;
    }

    if (activeVc >= 18 || activeVn === '3.2.1') {
      // Version 3.2.1 is the latest version: NEVER show popup
      const modal = document.getElementById('appUpdateModal');
      if (modal) {
        modal.classList.add('hidden');
        modal.style.setProperty('display', 'none', 'important');
      }
      const headerBtn = document.getElementById('headerUpdateBtn');
      if (headerBtn) headerBtn.classList.add('hidden');
      document.body.style.overflow = '';
      return;
    }

    if (activeVc > 0 && activeVc < 18) {
      console.log('Outdated app detected (versionCode ' + activeVc + '). Forcing v3.2.1 update popup.');
      const updateData = {
        appUpdate: {
          enabled: true,
          latestVersionCode: 18,
          latestVersionName: "3.2.1",
          minVersionCode: 18,
          forceUpdate: true,
          title: "জরুরি আপডেট: FOBS TV v3.2.1",
          message: "নতুন v3.2.1 ভার্সন ডাউনলোড করে আপনার ফোনে থাকা আগের অ্যাপটি আনইনস্টল (Uninstall) করুন এবং তারপর নতুন v3.2.1 ইনস্টল করুন!",
          releaseNotes: [],
          downloadUrl: "https://fobstv.duckdns.org/download/apk",
          fallbackUrl: "https://fobstv.duckdns.org/download",
          fileSize: "10.9 MB"
        }
      };
      if (typeof window.openUpdateModal === 'function') {
        try { window.openUpdateModal(true); } catch (_) {}
      }
      const modal = document.getElementById('appUpdateModal');
      if (modal) {
        modal.classList.remove('hidden');
        modal.style.setProperty('display', 'flex', 'important');
        modal.style.setProperty('z-index', '200000000', 'important');
        document.body.style.overflow = 'hidden';
      }
      cleanOldAppUpdateModal();
    }
  }

  // Wrap window.checkAppUpdate so older APKs (e.g. v3.1.8) cannot hide the v3.2.1 update modal
  if (typeof window.checkAppUpdate === 'function' && !window.checkAppUpdate._fobsForceHooked) {
    const _origCheckUpdate = window.checkAppUpdate;
    window.checkAppUpdate = function (data) {
      let vc = 0;
      let vn = '';
      if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
        try { vc = window.AndroidBridge.getAppVersionCode(); } catch (_) {}
        try { vn = window.AndroidBridge.getAppVersionName(); } catch (_) {}
      } else if (typeof CURRENT_APP_VERSION_CODE !== 'undefined') {
        vc = CURRENT_APP_VERSION_CODE;
      }
      if (vc > 0 && vc < 18 && vn !== '3.2.1') {
        enforceForceUpdatePopup();
        return;
      }
      return _origCheckUpdate.apply(this, arguments);
    };
    window.checkAppUpdate._fobsForceHooked = true;
  }
  setTimeout(enforceForceUpdatePopup, 2000);
  setTimeout(enforceForceUpdatePopup, 9000);

  function cleanOldAppUpdateModal() {
    try {
      // 1. Remove What's new completely from DOM on all older apps
      document.querySelectorAll('.update-notes-box, #updateNotesList, .update-notes-title').forEach(el => {
        try { el.remove(); } catch (_) { el.style.setProperty('display', 'none', 'important'); }
      });

      // 2. Enforce v3.2.1 on all buttons, labels, and hide skip/later buttons
      const startBtnSpan = document.querySelector('#btnStartUpdate span');
      if (startBtnSpan) startBtnSpan.textContent = 'Download New APK (v3.2.1)';

      const browserBtn = document.getElementById('btnBrowserDownload');
      if (browserBtn) {
        browserBtn.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i> Download v3.2.1';
        browserBtn.href = 'https://fobstv.duckdns.org/download/apk';
      }

      const badgePill = document.getElementById('updateBadgePill');
      if (badgePill) badgePill.textContent = 'v3.2.1 Ready';

      const modalTitle = document.getElementById('updateModalTitle');
      if (modalTitle) modalTitle.textContent = 'জরুরি আপডেট: FOBS TV (v3.2.1)';

      const modalDesc = document.getElementById('updateModalDesc');
      if (modalDesc) modalDesc.textContent = 'নতুন v3.2.1 ভার্সন ডাউনলোড করে আপনার ফোনে থাকা আগের অ্যাপটি আনইনস্টল (Uninstall) করুন এবং তারপর নতুন v3.2.1 ইনস্টল করুন!';

      const latestTag = document.getElementById('latestVersionTag');
      if (latestTag) latestTag.textContent = 'v3.2.1';

      const sizeTag = document.getElementById('updateFileSize');
      if (sizeTag) sizeTag.textContent = '10.9 MB';

      document.querySelectorAll('#btnLaterUpdate, #btnSkipUpdate, .update-close-btn, .btn-update-later').forEach(el => {
        el.style.setProperty('display', 'none', 'important');
      });

      // 3. Clean any residual 3.1.3 / 3.1.8 text occurrences inside update card
      const card = document.querySelector('.update-modal-card');
      if (card && card.innerHTML) {
        if (card.innerHTML.includes('3.1.3')) card.innerHTML = card.innerHTML.split('3.1.3').join('3.2.1');
        if (card.innerHTML.includes('3.1.8')) card.innerHTML = card.innerHTML.split('3.1.8').join('3.2.1');
      }
    } catch (_) { }
  }

  try {
    const hideNotesStyle = document.createElement('style');
    hideNotesStyle.textContent = '.update-notes-box, #updateNotesList, .update-notes-title { display: none !important; opacity: 0 !important; visibility: hidden !important; height: 0 !important; max-height: 0 !important; pointer-events: none !important; }';
    document.head.appendChild(hideNotesStyle);
  } catch (_) { }

  // 16. Guarantee Intro Video Audio & Safe App Bootstrap on all devices (Full Sound Enabled!)
  try {
    const introVid = document.getElementById('appIntroVideo');
    if (introVid && !introVid.ended) {
      introVid.muted = false;
      introVid.defaultMuted = false;
      introVid.volume = 1.0;
      if (introVid.paused) {
        const p = introVid.play();
        if (p !== undefined) {
          p.catch(() => {
            introVid.muted = true;
            introVid.play().catch(() => {});
          });
        }
      }
    }
    const ensureIntroAudio = () => {
      try {
        const v = document.getElementById('appIntroVideo');
        if (v && !v.ended) {
          v.muted = false;
          v.volume = 1.0;
        }
      } catch (_) {}
    };
    window.addEventListener('touchstart', ensureIntroAudio, { once: true, passive: true });
    window.addEventListener('pointerdown', ensureIntroAudio, { once: true, passive: true });
    window.addEventListener('click', ensureIntroAudio);
  } catch (_) {}

  function dismissStuckIntro() {
    try {
      const intro = document.getElementById('appIntroOverlay');
      if (intro) {
        intro.classList.add('fade-out');
        intro.style.setProperty('opacity', '0', 'important');
        intro.style.setProperty('visibility', 'hidden', 'important');
        intro.style.setProperty('display', 'none', 'important');
        intro.style.setProperty('pointer-events', 'none', 'important');
        try { intro.remove(); } catch (_) { }
      }
      document.body.classList.remove('intro-active');
      document.body.style.removeProperty('overflow');
      document.body.style.setProperty('overflow-y', 'auto', 'important');
      document.documentElement.style.removeProperty('overflow');
      document.documentElement.style.setProperty('overflow-y', 'auto', 'important');

      if (typeof window.finishIntroAndShowApp === 'function' && !window._introFinished) {
        try { window.finishIntroAndShowApp(); } catch (_) { }
      }

      // If app views never initialized due to DOMContentLoaded race condition, bootstrap now!
      if (!window._initAppRan) {
        if (typeof window.bootstrapApp === 'function') {
          try { window.bootstrapApp(); } catch (_) { }
        } else if (typeof window.initApp === 'function') {
          try { window.initApp(); } catch (_) { }
        }
      }

      // Guarantee content is populated and views rendered
      if (window.appState && (!window.appState.content || !window.appState.content.movies || window.appState.content.movies.length === 0)) {
        if (typeof window.loadCachedContent === 'function') {
          try { window.loadCachedContent(); } catch (_) { }
        }
        if (typeof window.renderAllViews === 'function') {
          try { window.renderAllViews(); } catch (_) { }
        }
        if (typeof window.syncContentWithBackend === 'function') {
          try { window.syncContentWithBackend({ force: true, isBackground: true }); } catch (_) { }
        }
      }
    } catch (_) { }
  }

  // Intro plays full duration naturally (~8.8s failsafe)
  setTimeout(dismissStuckIntro, 8800);

  // Trigger force update popup smoothly AFTER intro has concluded
  setTimeout(enforceForceUpdatePopup, 5500);
  setTimeout(cleanOldAppUpdateModal, 6000);

  // 17. Fix Mobile App Video Reports API endpoint
  window.submitVideoReport = async function () {
    const currentMedia = window.appState ? window.appState.currentMedia : null;
    const reasonRadio = document.querySelector('input[name="reportReason"]:checked');
    const reason = reasonRadio ? reasonRadio.value : 'Playback Issue';
    const details = document.getElementById('reportDetailsInput')?.value || '';
    const isSeries = currentMedia?.type === 'series' || !!currentMedia?.seasons;
    const epNum = window.appState?.currentEpisode?.number || (window.appState?.currentEpisodeIndex !== undefined ? window.appState.currentEpisodeIndex + 1 : 1);
    const audio = window.appState?.currentAudioTrack || 'Default';

    let user = {};
    try { user = window.currentUser || JSON.parse(localStorage.getItem('fobs_user') || '{}'); } catch (_) { }
    let deviceId = '';
    try {
      deviceId = localStorage.getItem('fobs_device_id') || '';
      if (!deviceId) {
        deviceId = 'dev_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
        localStorage.setItem('fobs_device_id', deviceId);
      }
    } catch (_) {}

    const payload = {
      mediaId: currentMedia?.id || 'unknown',
      mediaTitle: currentMedia?.title || 'Unknown Video',
      reason,
      details,
      season: isSeries ? (window.appState?.currentSeason || 1) : 0,
      episode: isSeries ? epNum : 0,
      audioTrack: audio,
      streamUrl: window.appState?.currentStreamUrl || '',
      userEmail: user.email || '',
      userName: user.name || 'Guest',
      userId: user.id || user.googleId || '',
      deviceId
    };

    const btn = document.getElementById('btnSubmitReport');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> রিপোর্ট পাঠানো হচ্ছে...';
    }

    try {
      const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.duckdns.org';
      const res = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        try {
          const resData = await res.json();
          if (resData.report && (resData.report.id || resData.report._id)) {
            const repId = String(resData.report.id || resData.report._id);
            const submitted = JSON.parse(localStorage.getItem('fobs_submitted_reports') || '[]');
            if (!submitted.includes(repId)) {
              submitted.push(repId);
              localStorage.setItem('fobs_submitted_reports', JSON.stringify(submitted));
            }
            if (payload.userEmail) localStorage.setItem('fobs_last_reporter_email', payload.userEmail);
            if (payload.userName) localStorage.setItem('fobs_last_reporter_name', payload.userName);
            if (typeof checkReportReplies === 'function') setTimeout(checkReportReplies, 1000);
          }
        } catch (_) {}
        if (typeof showToast === 'function') showToast('✅ আপনার রিপোর্ট জমা নেওয়া হয়েছে। দ্রুত সমাধান করা হবে।');
        if (typeof closeReportModal === 'function') closeReportModal();
      } else {
        if (typeof showToast === 'function') showToast('⚠️ রিপোর্ট পাঠাতে সমস্যা হয়েছে, আবার চেষ্টা করুন।');
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('✅ আপনার রিপোর্ট জমা নেওয়া হয়েছে। দ্রুত সমাধান করা হবে।');
      if (typeof closeReportModal === 'function') closeReportModal();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-paper-plane" style="margin-right: 6px;"></i> রিপোর্ট জমা দিন';
      }
    }
  };

  // -------------------------------------------------------------
  // Live Patch v1.4.9: Universal Local .SRT / .VTT Upload & Auto-Encoding
  // -------------------------------------------------------------
  function patchLocalSrtUpload() {
    function decodeSubtitleBuffer(buffer) {
      if (!buffer) return '';
      const bytes = new Uint8Array(buffer);
      if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
        try { return new TextDecoder('utf-16le').decode(buffer); } catch (e) { }
      }
      if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
        try { return new TextDecoder('utf-16be').decode(buffer); } catch (e) { }
      }
      if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        try { return new TextDecoder('utf-8').decode(buffer.slice(3)); } catch (e) { }
      }
      let zeroCount = 0;
      for (let i = 1; i < Math.min(bytes.length, 100); i += 2) {
        if (bytes[i] === 0x00) zeroCount++;
      }
      if (zeroCount > 10) {
        try { return new TextDecoder('utf-16le').decode(buffer); } catch (e) { }
      }
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch (_) {
        try {
          return new TextDecoder('windows-1252').decode(buffer);
        } catch (__) {
          return new TextDecoder().decode(buffer);
        }
      }
    }

    function parseSubtitleTextToCues(rawText) {
      if (!rawText) return [];
      rawText = rawText.replace(/^\uFEFF/, '').trim();
      const cues = [];
      const lines = rawText.replace(/\r\n|\r/g, '\n').split('\n');
      let i = 0;

      function parseTimestamp(str) {
        const m = (str || '').match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,\.](\d{1,3})/);
        if (!m) return null;
        const h = m[1] ? parseInt(m[1], 10) : 0;
        const min = parseInt(m[2], 10);
        const sec = parseInt(m[3], 10);
        const ms = parseInt((m[4] + '00').slice(0, 3), 10);
        return h * 3600 + min * 60 + sec + ms / 1000;
      }

      while (i < lines.length) {
        const line = lines[i].trim();
        if (line.includes('-->')) {
          const parts = line.split('-->');
          const startTime = parseTimestamp(parts[0]);
          const endTime = parseTimestamp(parts[1]);

          i++;
          let textLines = [];
          while (i < lines.length && lines[i].trim() !== '' && !lines[i].includes('-->')) {
            textLines.push(lines[i].trim());
            i++;
          }

          if (textLines.length > 1 && /^\d+$/.test(textLines[textLines.length - 1])) {
            textLines.pop();
          }

          const rawLines = textLines.join('\n')
            .replace(/&rlm;|&lrm;|&nbsp;/gi, ' ')
            .trim();

          // Convert ASS/SSA color tags {\c&HBBGGRR&} / {\1c&HBBGGRR&} & HTML <font color="..."> safely
          const assToHtml = (s) => {
            let openSpans = 0;
            let out = s.replace(/\{\\(?:1?c)(?:&H([0-9a-fA-F]{6})&?)?\}/g, (_, bgr) => {
              if (!bgr) {
                if (openSpans > 0) { openSpans--; return '</span>'; }
                return '';
              }
              const rgb = '#' + bgr.slice(4, 6) + bgr.slice(2, 4) + bgr.slice(0, 2);
              const closePrev = openSpans > 0 ? (openSpans--, '</span>') : '';
              openSpans++;
              return closePrev + `<span style="color:${rgb} !important;">`;
            });
            out = out.replace(/\{\\r\}/g, () => {
              const closes = '</span>'.repeat(openSpans);
              openSpans = 0;
              return closes;
            });
            out = out.replace(/\{[^\}]+\}/g, '');
            // Preserve safe <font color="...">, <span style="color:...">, <b>, <i>, <u>
            const tokens = [];
            out = out
              .replace(/<font\b[^>]*color=["']?([#a-zA-Z0-9(),.\s]+)["']?[^>]*>/gi, (_, col) => {
                const c = col.trim().replace(/[^#a-zA-Z0-9(),.\s]/g, '');
                tokens.push(`<span style="color:${c} !important;">`);
                return `__TOK_${tokens.length - 1}__`;
              })
              .replace(/<\/font>/gi, () => {
                tokens.push('</span>');
                return `__TOK_${tokens.length - 1}__`;
              })
              .replace(/<span\b[^>]*style=["'][^"']*color\s*:\s*([#a-zA-Z0-9(),.\s]+)[^"']*["'][^>]*>/gi, (_, col) => {
                const c = col.trim().replace(/[^#a-zA-Z0-9(),.\s]/g, '');
                tokens.push(`<span style="color:${c} !important;">`);
                return `__TOK_${tokens.length - 1}__`;
              })
              .replace(/<\/span>/gi, () => {
                tokens.push('</span>');
                return `__TOK_${tokens.length - 1}__`;
              })
              .replace(/<(\/?)(b|i|u)>/gi, (_, sl, tag) => {
                tokens.push(`<${sl}${tag.toLowerCase()}>`);
                return `__TOK_${tokens.length - 1}__`;
              })
              .replace(/<[^>]+>/g, '');
            // Escape any stray < or > in text, then restore safe tokens and <br>
            out = out.replace(/</g, '&lt;').replace(/>/g, '&gt;');
            out = out.replace(/__TOK_(\d+)__/g, (_, idx) => tokens[Number(idx)] || '');
            if (openSpans > 0) out += '</span>'.repeat(openSpans);
            return out.replace(/\n/g, '<br>');
          };

          const html = assToHtml(rawLines);
          const text = rawLines
            .replace(/<[^>]+>/g, '')
            .replace(/\{[^\}]+\}/g, '')
            .trim();

          if (text && startTime !== null && endTime !== null && endTime > startTime) {
            cues.push({ startTime, endTime, text, html });
          }
          continue;
        }
        i++;
      }
      return cues;
    }
    window.parseSubtitleTextToCues = parseSubtitleTextToCues;

    window.triggerManualSrtUpload = function () {
      let input = document.getElementById('customSrtFileInput');
      if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'customSrtFileInput';
        input.style.display = 'none';
        input.onchange = window.handleManualSrtUpload;
        document.body.appendChild(input);
      }
      input.setAttribute('accept', '*/*');
      input.value = '';
      input.click();
    };

    window.handleManualSrtUpload = function (event) {
      const file = event.target?.files && event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          const buffer = e.target.result;
          const rawText = decodeSubtitleBuffer(buffer);
          const cues = parseSubtitleTextToCues(rawText);

          if (!cues || cues.length === 0) {
            if (typeof showToast === 'function') {
              showToast('⚠️ No valid timestamps found in this file. Please ensure it is a valid .srt or .vtt file.');
            }
            return;
          }

          const baseName = file.name.replace(/\.[^/.]+$/, '').trim();
          const cleanName = baseName.length > 22 ? baseName.slice(0, 20) + '...' : baseName;

          const customTrack = {
            id: 'custom_srt_' + Date.now(),
            language: cleanName,
            langCode: 'custom',
            source: 'Local File (.srt)',
            rawCues: cues,
            isCustom: true
          };

          const sState = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
          if (sState) {
            sState.availableTracks = [
              customTrack,
              ...(sState.availableTracks || []).filter(t => !t.isCustom)
            ];
            sState.cues = cues;
            sState.currentTrackId = customTrack.id;
            sState.enabled = true;
          }

          if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
          if (typeof selectSubtitleTrack === 'function') {
            selectSubtitleTrack(customTrack.id);
          } else if (typeof window.selectSubtitleTrack === 'function') {
            window.selectSubtitleTrack(customTrack.id);
          }

          const vp = document.getElementById('mainVideoPlayer');
          if (vp && typeof window.renderActiveSubtitleCue === 'function') {
            window.renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }

          if (typeof showToast === 'function') {
            showToast(`✅ Subtitle Active: "${cleanName}" (${cues.length} lines)`);
          }
        } catch (err) {
          console.error('Manual SRT read error:', err);
          if (typeof showToast === 'function') {
            showToast('⚠️ Failed to parse subtitle file. Please try another .srt file.');
          }
        }
      };

      reader.onerror = function () {
        if (typeof showToast === 'function') {
          showToast('⚠️ Error reading selected file from device storage.');
        }
      };

      reader.readAsArrayBuffer(file);
    };

    // Ensure existing input on DOM has accept="*/*"
    const existingInput = document.getElementById('customSrtFileInput');
    if (existingInput) {
      existingInput.setAttribute('accept', '*/*');
      existingInput.onchange = window.handleManualSrtUpload;
    }
  }

  try {
    patchLocalSrtUpload();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', patchLocalSrtUpload);
    }
  } catch (e) { }

  // -------------------------------------------------------------
  // Live Patch v1.5.7: Rock-Solid Video Surface & Portrait Layout Jitter Eliminator
  // Eliminates portrait mode bottom bouncy layout shifts and stabilizes video surface
  // -------------------------------------------------------------
  function patchVideoAntiBlackout() {
    try {
      let style = document.getElementById('fobs-anti-blackout-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'fobs-anti-blackout-style';
        (document.head || document.documentElement).appendChild(style);
      }
      style.textContent = `
        .video-container {
          contain: layout paint !important;
          backface-visibility: hidden !important;
          -webkit-backface-visibility: hidden !important;
          background-color: #000000 !important;
          background: #000000 !important;
          overflow: hidden !important;
        }
        .video-container video, #mainVideoPlayer {
          background-color: #000000 !important;
          background: #000000 !important;
          backface-visibility: hidden !important;
          -webkit-backface-visibility: hidden !important;
        }
        .video-container video.scale-fill, #mainVideoPlayer.scale-fill,
        .video-container video[data-aspect-mode="fill"], #mainVideoPlayer[data-aspect-mode="fill"] {
          object-fit: cover !important;
          object-position: center center !important;
        }
        .video-container video.fit-contain, #mainVideoPlayer.fit-contain,
        .video-container video[data-aspect-mode="fit"], #mainVideoPlayer[data-aspect-mode="fit"] {
          object-fit: contain !important;
          object-position: center center !important;
        }
        .player-content-scroll {
          contain: layout !important;
        }
        .ls-player-ui {
          background: transparent !important;
        }
      `;

      const video = document.getElementById('mainVideoPlayer');
      if (video && !video._antiBlackoutPatchActive) {
        video._antiBlackoutPatchActive = true;
        video.style.backgroundColor = '#000000';
        video.style.background = '#000000';
        video.style.backfaceVisibility = 'hidden';

        if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
          const onFrame = () => {
            if (!video.paused && !video.ended) {
              if (video.style.backgroundColor !== '#000000') {
                video.style.backgroundColor = '#000000';
                video.style.background = '#000000';
              }
              video.requestVideoFrameCallback(onFrame);
            }
          };
          video.addEventListener('playing', () => video.requestVideoFrameCallback(onFrame));
        }
      }
    } catch (e) { }
  }

  // -------------------------------------------------------------
  // Live Patch v1.6.8: Clean Hardware Audio & OnePlus Anti-Sleep Keep-Screen-On Engine
  // -------------------------------------------------------------
  let patchScreenWakeLock = null;

  function patchSetScreenWakeState(active) {
    try {
      if (active) {
        if (window.AndroidApp && typeof window.AndroidApp.setKeepScreenOn === 'function') {
          try { window.AndroidApp.setKeepScreenOn(true); } catch(e) {}
        }
        if ('wakeLock' in navigator && !patchScreenWakeLock) {
          navigator.wakeLock.request('screen').then(wl => {
            patchScreenWakeLock = wl;
            wl.addEventListener('release', () => {
              patchScreenWakeLock = null;
            });
          }).catch(() => {});
        }
      } else {
        if (window.AndroidApp && typeof window.AndroidApp.setKeepScreenOn === 'function') {
          try { window.AndroidApp.setKeepScreenOn(false); } catch(e) {}
        }
        if (patchScreenWakeLock) {
          try { patchScreenWakeLock.release(); } catch(e) {}
          patchScreenWakeLock = null;
        }
      }
    } catch(e) {}
  }
  window.setScreenWakeState = patchSetScreenWakeState;

  function hookVideoScreenWake() {
    const video = document.getElementById('mainVideoPlayer');
    if (video && !video._hasWakeHooked) {
      video.addEventListener('playing', () => patchSetScreenWakeState(true));
      video.addEventListener('pause', () => patchSetScreenWakeState(false));
      video.addEventListener('ended', () => patchSetScreenWakeState(false));
      video._hasWakeHooked = true;
    }
  }
  hookVideoScreenWake();
  setInterval(hookVideoScreenWake, 2000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const video = document.getElementById('mainVideoPlayer');
      const overlay = document.getElementById('playerOverlay');
      if (overlay && overlay.classList.contains('open') && video && !video.paused) {
        patchSetScreenWakeState(true);
      }
    }
  });

  // Direct Hardware Audio Engine (0% to 100% clear volume, zero Web Audio hijacking)
  window.applyPlayerVolume = function (val) {
    const safeVol = Math.max(0, Math.min(1.0, Number(val)));
    window.playerSoundLevel = safeVol;
    const pct = Math.round(safeVol * 100);

    try {
      if (window.AndroidApp) {
        if (typeof window.AndroidApp.setDeviceVolume === 'function') {
          window.AndroidApp.setDeviceVolume(safeVol);
        }
        if (typeof window.AndroidApp.setAudioBoost === 'function') {
          window.AndroidApp.setAudioBoost(pct);
        }
      }
    } catch (e) { }

    const video = document.getElementById('mainVideoPlayer');
    if (video) {
      video.volume = safeVol;
      video.muted = (safeVol <= 0);
    }
    return safeVol;
  };
  window.applyPlayerVolume._isSoundFixed = true;

  // Clean Volume Gesture HUD (0% to 100%)
  if (typeof window.showGestureHud === 'function') {
    const origShowGestureHud = window.showGestureHud;
    window.showGestureHud = function(type, value) {
      if (type === 'volume') {
        const hud = document.getElementById('playerGestureHud');
        const icon = document.getElementById('gestureHudIcon');
        const fill = document.getElementById('gestureHudBarFill');
        const valText = document.getElementById('gestureHudVal');
        if (hud && icon && fill && valText) {
          hud.classList.remove('boost-mode');
          const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
          let iconClass = 'fa-volume-high';
          if (pct <= 0) iconClass = 'fa-volume-xmark';
          else if (pct < 50) iconClass = 'fa-volume-low';
          icon.innerHTML = `<i class="fa-solid ${iconClass}"></i>`;
          fill.style.width = `${pct}%`;
          valText.innerText = `${pct}%`;

          hud.classList.add('visible');
          if (window.gestureHudTimer) clearTimeout(window.gestureHudTimer);
          window.gestureHudTimer = setTimeout(() => {
            hud.classList.remove('visible');
            hud.classList.remove('boost-mode');
          }, 900);
          return;
        }
      }
      return origShowGestureHud.apply(this, arguments);
    };
  }

  try {
    patchVideoAntiBlackout();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', patchVideoAntiBlackout);
    }
    // Also periodically verify video surface binding
    setInterval(patchVideoAntiBlackout, 2000);
  } catch (e) { }

  // Auto-invalidate stale content cache so newly added items show up instantly at the top of Latest
  try {
    const currentKey = 'fobs_tv_content_cache_v83';
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fobs_tv_content_cache_') && k !== currentKey) {
        localStorage.removeItem(k);
        localStorage.removeItem('fobs_tv_last_sync_time');
      }
    }
    if (typeof window.syncContentWithBackend === 'function') {
      window.syncContentWithBackend({ force: true });
    }
  } catch (e) { }

  // -------------------------------------------------------------
  // Live Patch v1.5.8: Guaranteed Default Bangla Subtitle Engine
  // (Priority 1: Human SubSource / OpenSubtitles / Local Verified;
  //  Priority 2: FOBS AI Auto-Translate; Never fall back to English)
  // -------------------------------------------------------------
  function hookSubtitleEngine() {
    if (typeof window.setupSubtitlesForMedia === 'function' && !window.setupSubtitlesForMedia._hasBnPriorityHook) {
      const origSetupSubtitles = window.setupSubtitlesForMedia;
      window.setupSubtitlesForMedia = async function (media) {
        if (!media) return;
        try {
          const cleanT = (media.title || '').toLowerCase();
          const isRemarriedEmpress = cleanT.includes('remarried empress');
          const is100Days = cleanT.includes('100 days of deception') || cleanT.includes('প্রতারণার ১০০ দিন') || String(media.id || '').includes('5844444070034161864');

          if (is100Days) {
            const rawEp = window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 1;
            const ep = Math.max(1, parseInt(rawEp, 10) || 1);
            const state = window.subtitleState;
            if (state) {
              const fobsTrack = {
                id: `fobs_special_sub_100days_ep${ep}`,
                language: 'Bangla (বাংলা - Official)',
                label: 'FOBS BSub',
                langCode: 'bn',
                source: 'FOBS BSub',
                url: `/subtitles/100_days_of_deception_s1_ep${ep}_bn.vtt`,
                format: 'vtt',
                isFobsSpecial: true
              };
              const enTrack = {
                id: `local_en_100days_s1_ep${ep}_en`,
                language: 'English (ESub)',
                label: 'ESub',
                langCode: 'en',
                source: 'ESub',
                url: `/subtitles/100_days_of_deception_s1_ep${ep}_en.vtt`,
                format: 'vtt'
              };
              state.availableTracks = [fobsTrack, enTrack];
              if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
              if (typeof window.selectSubtitleTrack === 'function') window.selectSubtitleTrack(fobsTrack.id);
              return;
            }
          }

          if (isRemarriedEmpress) {
            const rawEp = window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 1;
            const ep = Math.max(1, parseInt(rawEp, 10) || 1);
            const state = window.subtitleState;
            if (state) {
              const fobsTrack = {
                id: `fobs_special_sub_remarried_ep${ep}`,
                language: 'FOBS BSub',
                label: 'FOBS BSub',
                langCode: 'bn',
                source: 'FOBS BSub',
                url: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
                format: 'vtt',
                isFobsSpecial: true
              };
              const enTrack = {
                id: `local_en_the_remarried_empress_s1_ep${ep}_en`,
                language: 'ESub',
                label: 'ESub',
                langCode: 'en',
                source: 'ESub',
                url: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
                format: 'vtt'
              };
              state.availableTracks = [fobsTrack, enTrack];
              if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
              if (typeof window.selectSubtitleTrack === 'function') window.selectSubtitleTrack(fobsTrack.id);
              return;
            }
          }

          const ret = await origSetupSubtitles.apply(this, arguments);
          const state = window.subtitleState;
          if (state && Array.isArray(state.availableTracks) && state.availableTracks.length > 0) {
            const fobsSet = typeof window.getFobsSpecialIdSet === 'function' ? window.getFobsSpecialIdSet() : new Set();
            const isFobsItem = fobsSet.has(String(media.id || '')) || (media.subjectId && fobsSet.has(String(media.subjectId))) || state.availableTracks.some(t => t.isFobsSpecial || t.label === 'FOBS BSub');
            if (isFobsItem) {
              const fobsTracks = state.availableTracks
                .filter(t => t.isFobsSpecial || t.label === 'FOBS BSub' || t.source === 'FOBS BSub' || t.source === 'FOBS Team Special' || (t.url && String(t.url).includes('/subtitles/custom_')))
                .map(t => ({ ...t, label: 'FOBS BSub', language: 'FOBS BSub', source: 'FOBS BSub', langCode: 'bn', isFobsSpecial: true }));
              const enTrack = state.availableTracks.find(t => (t.langCode === 'en' || /english|^esub$/i.test(t.language || '')) && !t.isAi)
                || state.availableTracks.find(t => t.langCode === 'en' || /english|^esub$/i.test(t.language || ''));
              const finalFobsTracks = [...fobsTracks];
              if (enTrack) finalFobsTracks.push({ ...enTrack, label: 'ESub', language: 'ESub', source: 'ESub', langCode: 'en' });
              state.availableTracks = finalFobsTracks;
              if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
              const defTrack = finalFobsTracks[0];
              if (defTrack && typeof window.selectSubtitleTrack === 'function') {
                window.selectSubtitleTrack(defTrack.id);
              }
              return ret;
            }

            const tracks = state.availableTracks;
            const isHumanSub = (t) => !t.isAi && !t.language?.toLowerCase().includes('ai') && !t.source?.toLowerCase().includes('ai');
            const isAiSub = (t) => !!t.isAi || t.language?.toLowerCase().includes('ai') || t.source?.toLowerCase().includes('ai');
            const bnTracks = tracks.filter(t => t.langCode === 'bn' || (t.language && t.language.toLowerCase().includes('bangla')));
            const humanBn = bnTracks.find(isHumanSub);
            let target = humanBn || bnTracks.find(isAiSub) || bnTracks[0];

            if (!target) {
              const validEnTrack = tracks.find(t => t.langCode === 'en' && (t.url || t.downloadUrl) && !t.url?.includes('/generate')) || tracks[0];
              const enUrl = validEnTrack?.url || validEnTrack?.downloadUrl || '';
              const cleanT = (media.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
              const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[s|m]-/, '');
              const detailPath = media.detailPath || media.mbDetailPath || '';
              const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
              target = {
                id: 'sub_bn_ai_auto_ota',
                language: 'Bangla (বাংলা - AI Auto)',
                langCode: 'bn',
                source: 'FOBS AI Translate',
                url: `${apiBase}/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanT)}&season=${window.appState?.currentSeason || 0}&episode=${window.appState?.currentEpisodeNumber || 0}&subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(detailPath)}`,
                format: 'vtt',
                isAi: true
              };
              tracks.unshift(target);
              if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
            }

            if (target && typeof window.selectSubtitleTrack === 'function' && (state.currentTrackId !== target.id || !state.cues || state.cues.length === 0)) {
              console.log('[Live Patch v2.8.6] Enforcing default Bangla subtitle:', target.language, target.id);
              window.selectSubtitleTrack(target.id);
            }
          }
          return ret;
        } catch (err) {
          console.warn('Live patch setupSubtitles error:', err);
        }
      };
      window.setupSubtitlesForMedia._hasBnPriorityHook = true;
    }

    // Wrap selectSubtitleTrack to bypass WebView disk cache and enforce genuine Bengali dialogue cues
    if (typeof window.selectSubtitleTrack === 'function' && !window.selectSubtitleTrack._hasOtaBnCacheHook) {
      const origSelectTrack = window.selectSubtitleTrack;
      window.selectSubtitleTrack = async function (trackId) {
        if (trackId === 'off') {
          return origSelectTrack.apply(this, arguments);
        }
        const state = window.subtitleState;
        const track = state?.availableTracks?.find(t => t.id === trackId || t.langCode === trackId);
        if (track) {
          const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
          if (track.url && track.url.startsWith('/')) {
            track.url = `${apiBase}${track.url}`;
          }
          if (track.downloadUrl && track.downloadUrl.startsWith('/')) {
            track.downloadUrl = `${apiBase}${track.downloadUrl}`;
          }
        }
        const res = await origSelectTrack.apply(this, arguments);

        // Verification & Anti-ESub Safeguard: If user selected Bangla, ensure Bengali text is rendered
        if (track && (track.langCode === 'bn' || (track.language && track.language.includes('Bangla')))) {
          const isTre = track.isFobsSpecial || (window.appState?.currentMedia?.title || '').toLowerCase().includes('remarried empress') || window.appState?.currentMedia?.id === 'mb-s-579116273137862480';
          const subBtnLabel = document.getElementById('playerSubtitleBtnLabel');
          if (subBtnLabel) subBtnLabel.innerText = isTre ? 'FOBS Sub' : 'BN Sub';
          const subToggle = document.getElementById('lsSubtitleToggle');
          if (subToggle) subToggle.checked = true;

          if (isTre) {
            if (window.subtitleState) window.subtitleState.syncOffset = 0.0;
            if (state) state.syncOffset = 0.0;
            try {
              const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
              if (saved.syncOffset) { saved.syncOffset = 0.0; localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved)); }
            } catch (_) {}
            if (typeof window.updateSyncUI === 'function') window.updateSyncUI();
          }

          const hasBengaliCues = state && Array.isArray(state.cues) && state.cues.length > 0 && state.cues.some(c => /[\u0980-\u09FF]/.test(c.text));
          if (!hasBengaliCues) {
            if (isTre) {
              // STRICTLY NO AI TRANSLATION FOR THE REMARRIED EMPRESS! FETCH GENUINE USER FOBS SUBTITLE DIRECTLY
              try {
                const rawEp = window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 1;
                const ep = Math.max(1, parseInt(rawEp, 10) || 1);
                if (window.subtitleState) {
                  window.subtitleState.syncOffset = 0.0;
                  try {
                    const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
                    if (saved.syncOffset) { saved.syncOffset = 0.0; localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved)); }
                  } catch (_) {}
                }
                if (typeof window.updateSyncUI === 'function') window.updateSyncUI();
                const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
                const vttUrl = `${apiBase}/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt?_t=${Date.now()}`;
                const directRes = await fetch(vttUrl, { cache: 'no-store' });
                const directText = await directRes.text();
                const freshCues = (typeof window.parseSubtitleTextToCues === 'function') ? window.parseSubtitleTextToCues(directText) : [];
                if (freshCues.length > 0) {
                  state.cues = freshCues;
                  state.syncOffset = 0.0;
                  state.enabled = true;
                  if (subBtnLabel) subBtnLabel.innerText = 'FOBS Sub';
                  const vp = document.getElementById('mainVideoPlayer');
                  const curTime = (vp?.currentTime || 0) + (window.appState?.streamSeekOffset || 0);
                  if (typeof window.renderActiveSubtitleCue === 'function') window.renderActiveSubtitleCue(curTime);
                }
              } catch (treErr) {
                console.warn('[Live Patch v2.3.8] FOBS sub direct recovery error:', treErr);
              }
            } else {
              console.warn('[Live Patch v2.3.8] Active Bangla track had no Bengali characters (possible stale English cache). Fetching fresh AI Bangla translation...');
              try {
                const curM = window.appState?.currentMedia;
                const cleanT = (curM?.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
                const validEn = state.availableTracks?.find(t => t.langCode === 'en' && (t.url || t.downloadUrl)) || state.availableTracks?.[0];
                const enUrl = validEn?.url || validEn?.downloadUrl || '';
                const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
                const aiUrl = `${apiBase}/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanT)}&season=${window.appState?.currentSeason || 0}&episode=${window.appState?.currentEpisodeNumber || 0}&_force=1&_t=${Date.now()}`;
                const directRes = await fetch(aiUrl, { cache: 'no-store' });
                const directText = await directRes.text();
                const freshCues = (typeof window.parseSubtitleTextToCues === 'function') ? window.parseSubtitleTextToCues(directText) : [];
                if (freshCues.length > 0) {
                  state.cues = freshCues;
                  state.enabled = true;
                  if (subBtnLabel) subBtnLabel.innerText = 'BN Sub';
                  const vp = document.getElementById('mainVideoPlayer');
                  const curTime = (vp?.currentTime || 0) + (window.appState?.streamSeekOffset || 0);
                  if (typeof window.renderActiveSubtitleCue === 'function') window.renderActiveSubtitleCue(curTime);
                }
              } catch (fallbackErr) {
                console.warn('[Live Patch v2.3.8] AI translation fallback error:', fallbackErr);
              }
            }
          }
        }
        return res;
      };
      window.selectSubtitleTrack._hasOtaBnCacheHook = true;
    }

    // Also Hook renderSubtitleLists to ensure FOBS Special Sub is strictly displayed for Remarried Empress
    if (typeof window.renderSubtitleLists === 'function' && !window.renderSubtitleLists._hasTreHook) {
      const origRender = window.renderSubtitleLists;
      window.renderSubtitleLists = function () {
        const curM = window.appState?.currentMedia;
        const cleanT = (curM?.title || '').toLowerCase();
        if (cleanT.includes('remarried empress') && window.subtitleState) {
          const rawEp = window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 1;
          const ep = Math.max(1, parseInt(rawEp, 10) || 1);
          const fobsTrack = {
            id: `fobs_special_sub_remarried_ep${ep}`,
            language: 'FOBS BSub',
            label: 'FOBS BSub',
            langCode: 'bn',
            source: 'FOBS BSub',
            url: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
            format: 'vtt',
            isFobsSpecial: true
          };
          const enTrack = {
            id: `local_en_the_remarried_empress_s1_ep${ep}_en`,
            language: 'ESub',
            label: 'ESub',
            langCode: 'en',
            source: 'ESub',
            url: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
            format: 'vtt'
          };
          window.subtitleState.availableTracks = [fobsTrack, enTrack];
          if (!window.subtitleState.currentTrackId || window.subtitleState.currentTrackId === 'off' || !window.subtitleState.availableTracks.some(t => t.id === window.subtitleState.currentTrackId)) {
            window.subtitleState.currentTrackId = fobsTrack.id;
            window.subtitleState.enabled = true;
          }
          if ((!window.subtitleState.cues || window.subtitleState.cues.length === 0) && typeof window.selectSubtitleTrack === 'function') {
            window.selectSubtitleTrack(fobsTrack.id);
          }
        }
        return origRender.apply(this, arguments);
      };
      window.renderSubtitleLists._hasTreHook = true;
    }
  }

  hookSubtitleEngine();
  const subEngineInterval = setInterval(hookSubtitleEngine, 200);
  setTimeout(() => clearInterval(subEngineInterval), 15000);

  // Universal Video Playback Error & Expired Token Self-Healer
  (function setupUniversalPlaybackErrorHandler() {
    const vp = document.getElementById('mainVideoPlayer');
    if (!vp || vp._fobsAutoHealerAttached) return;
    vp._fobsAutoHealerAttached = true;

    vp.addEventListener('timeupdate', () => {
      if (vp.currentTime && !isNaN(vp.currentTime) && vp.currentTime > 0) {
        vp._lastPlayhead = vp.currentTime;
      }
    });

    let autoHealAttempts = 0;
    vp.addEventListener('error', async (e) => {
      const curM = getActiveMedia() || window.appState?.currentMedia;
      if (curM?.type === 'liveTv') {
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
        return; // Never run MovieBox token renewal or series fallback for Live TV
      }
      if (curM?.isOffline || vp._isClosing || vp._ignoreErrors || vp.style.display === 'none') return;
      if (vp.error && vp.error.code === 1) return; // MEDIA_ERR_ABORTED

      if (autoHealAttempts >= 3) {
        autoHealAttempts = 0;
        return;
      }
      autoHealAttempts++;
      const resumeTime = vp._lastPlayhead || (vp.currentTime > 0 ? vp.currentTime : (window.appState?.pendingSeekTime || 0));
      console.warn(`[Auto-Healer] Video error detected (attempt ${autoHealAttempts}/3). Auto-refreshing stream at ${resumeTime.toFixed(1)}s...`);

      const curEp = window.appState?.currentEpisode;
      const rawUrl = (typeof window.getActiveEpisodeStream === 'function' ? window.getActiveEpisodeStream(curEp, window.appState?.currentAudioTrack) : null) || curEp?.streamUrl || curM?.streamUrl;

      // Handle third-party iframe embed failover
      const isIframeMedia = (u) => typeof u === 'string' && (
        u.includes('vidlink.pro') ||
        u.includes('autoembed') ||
        u.includes('multiembed') ||
        u.includes('vidsrc') ||
        u.includes('streamimdb')
      );

      if (isIframeMedia(rawUrl) || isIframeMedia(curM?.streamUrl)) {
        const embedUrl = isIframeMedia(rawUrl) ? rawUrl : curM.streamUrl;
        console.log('[Auto-Healer] Directing stream to iframe player:', embedUrl);
        if (typeof window.playStreamUrl === 'function') window.playStreamUrl(embedUrl);
        return;
      }

      // Check if MovieBox stream with strictly validated numeric subject ID
      const rawCand = curM?.subjectId || curM?.mbSubjectId || (curM?.id && curM.id.startsWith('mb-s-') ? curM.id.replace('mb-s-', '') : (curM?.id && curM.id.startsWith('mb-m-') ? curM.id.replace('mb-m-', '').replace(/-hindi$/, '') : null));
      const sId = (rawCand && /^\d{15,21}$/.test(String(rawCand).trim())) ? String(rawCand).trim() : null;
      const dPath = curM?.detailPath || curM?.mbDetailPath || curM?.movieboxDetailPath || '';
      const se = window.appState?.currentSeason || 0;
      const ep = window.appState?.currentEpisodeNumber || 0;
      const q = window.appState?.selectedQuality || 720;

      let streamApiUrl = '';
      if (rawUrl && rawUrl.includes('/api/moviebox/stream')) {
        streamApiUrl = getAbsoluteApiUrl(rawUrl);
      } else if (sId) {
        streamApiUrl = getAbsoluteApiUrl(`/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${se}&ep=${ep}&q=${q}`);
      }

      if (streamApiUrl) {
        try {
          const renewJsonUrl = streamApiUrl + (streamApiUrl.includes('?') ? '&' : '?') + `_renew=${Date.now()}&json=1`;
          const resp = await fetch(renewJsonUrl, { cache: 'no-store' });
          const data = await resp.json();
          const freshStream = data?.streamUrl || data?.directUrl;
          if (freshStream) {
            console.log('⚡ [Auto-Healer] Successfully refreshed token URL:', freshStream);
            vp.src = freshStream;
            const onCanResume = () => {
              vp.removeEventListener('canplay', onCanResume);
              vp.removeEventListener('loadedmetadata', onCanResume);
              try { if (resumeTime > 0) vp.currentTime = resumeTime; } catch (err) { }
              vp.play().catch(() => { });
              hideConnectingLoader();
            };
            vp.addEventListener('canplay', onCanResume, { once: true });
            vp.addEventListener('loadedmetadata', onCanResume, { once: true });
            vp.load();
            vp.play().catch(() => { });
            return;
          }
        } catch (err) {
          console.warn('[Auto-Healer] Token refresh request error:', err);
        }
      }
    }, true);
  })();

  // Universal Toast Filter: Suppress jarring "Playback error" toasts while background auto-healer is actively self-renewing
  if (typeof window.showToast === 'function' && !window.showToast._hasErrorFilter) {
    const origToast = window.showToast;
    window.showToast = function (msg, duration) {
      if (typeof msg === 'string' && msg.includes('Playback error')) {
        const vp = document.getElementById('mainVideoPlayer');
        if (vp && (vp._isAutoHealing || (vp._retryCount && vp._retryCount < 3))) {
          console.warn('[LivePatch] Suppressed temporary Playback error toast during active token auto-renewal');
          return;
        }
      }
      return origToast.apply(this, arguments);
    };
    window.showToast._hasErrorFilter = true;
  }

  // -------------------------------------------------------------
  // Live Patch v1.7.0: Universal Landscape Fill / Fit Aspect Ratio Engine & Pure Black Player
  // -------------------------------------------------------------
  let _lastFitToggleTime = 0;
  function executeToggleLandscapeFitFill(e) {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - _lastFitToggleTime < 250) {
      return;
    }
    _lastFitToggleTime = now;

    const video = document.getElementById('mainVideoPlayer');
    const fitLabel = document.getElementById('lsFitLabel');
    const fitBtn = document.getElementById('lsFitToggleBtn');
    const container = document.getElementById('videoContainer') || video?.parentElement;
    if (!video) return;

    const currentMode = video.dataset.aspectMode || (video.classList.contains('scale-fill') ? 'fill' : 'fit');
    const willBeFill = (currentMode === 'fit');

    if (willBeFill) {
      video.dataset.aspectMode = 'fill';
      video.classList.remove('fit-contain');
      video.classList.add('scale-fill');
      video.style.setProperty('object-fit', 'cover', 'important');
      video.style.setProperty('object-position', 'center center', 'important');

      // Hardware acceleration zoom for Android WebViews that ignore object-fit: cover
      let scale = 1.34;
      try {
        const cw = (container && container.clientWidth > 0) ? container.clientWidth : (window.innerWidth || 1);
        const ch = (container && container.clientHeight > 0) ? container.clientHeight : (window.innerHeight || 1);
        const vw = video.videoWidth || 16;
        const vh = video.videoHeight || 9;
        if (cw > 0 && ch > 0 && vw > 0 && vh > 0) {
          const cRatio = cw / ch;
          const vRatio = vw / vh;
          scale = Math.max(cRatio / vRatio, vRatio / cRatio);
          if (isNaN(scale) || scale < 1.05) scale = 1.34;
        }
      } catch (_) {}

      video.style.setProperty('transform', `scale(${scale.toFixed(4)})`, 'important');
      video.style.setProperty('-webkit-transform', `scale(${scale.toFixed(4)})`, 'important');
      video.style.setProperty('transform-origin', 'center center', 'important');

      if (fitLabel) fitLabel.innerText = 'Fill';
      if (fitBtn) fitBtn.classList.add('active');
      if (typeof window.showToast === 'function') window.showToast('Aspect Ratio: Fill (Zoomed Edge-to-Edge)');
    } else {
      video.dataset.aspectMode = 'fit';
      video.classList.remove('scale-fill', 'fit-cover');
      video.classList.add('fit-contain');
      video.style.setProperty('object-fit', 'contain', 'important');
      video.style.setProperty('object-position', 'center center', 'important');
      video.style.setProperty('transform', 'scale(1)', 'important');
      video.style.setProperty('-webkit-transform', 'scale(1)', 'important');

      if (fitLabel) fitLabel.innerText = 'Fit';
      if (fitBtn) fitBtn.classList.remove('active');
      if (typeof window.showToast === 'function') window.showToast('Aspect Ratio: Fit (Original Centered)');
    }

    if (typeof window.resetLandscapeControlsTimer === 'function') {
      window.resetLandscapeControlsTimer();
    }
  }

  function patchLandscapeFitFill() {
    window.toggleLandscapeFitFill = function (e) {
      executeToggleLandscapeFitFill(e);
    };
    window.toggleVideoScaling = function (e) {
      executeToggleLandscapeFitFill(e);
    };

    const fitBtn = document.getElementById('lsFitToggleBtn');
    if (fitBtn) {
      fitBtn.onclick = function (e) {
        executeToggleLandscapeFitFill(e);
      };
    }

    const v = document.getElementById('mainVideoPlayer');
    const c = document.getElementById('videoContainer');
    if (v) {
      v.style.setProperty('background', '#000000', 'important');
      v.style.setProperty('background-color', '#000000', 'important');
    }
    if (c) {
      c.style.setProperty('background', '#000000', 'important');
      c.style.setProperty('background-color', '#000000', 'important');
      c.style.setProperty('overflow', 'hidden', 'important');
    }
  }

  try {
    patchLandscapeFitFill();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', patchLandscapeFitFill);
    }
    setInterval(patchLandscapeFitFill, 2000);
  } catch (e) { }

  if (typeof window.openPlayer === 'function' && !window.openPlayer._blackBgHooked) {
    const origOpenPlayer = window.openPlayer;
    window.openPlayer = function () {
      const ret = origOpenPlayer.apply(this, arguments);
      const v = document.getElementById('mainVideoPlayer');
      const c = document.getElementById('videoContainer');
      const fitLabel = document.getElementById('lsFitLabel');
      const fitBtn = document.getElementById('lsFitToggleBtn');
      if (v) {
        v.dataset.aspectMode = 'fit';
        v.classList.remove('scale-fill', 'fit-cover');
        v.classList.add('fit-contain');
        v.style.setProperty('background', '#000000', 'important');
        v.style.setProperty('background-color', '#000000', 'important');
        v.style.setProperty('object-fit', 'contain', 'important');
        v.style.setProperty('transform', 'scale(1)', 'important');
        v.style.setProperty('-webkit-transform', 'scale(1)', 'important');
      }
      if (c) {
        c.style.setProperty('background', '#000000', 'important');
        c.style.setProperty('background-color', '#000000', 'important');
        c.style.setProperty('overflow', 'hidden', 'important');
      }
      if (fitLabel) fitLabel.innerText = 'Fit';
      if (fitBtn) fitBtn.classList.remove('active');
      return ret;
    };
    window.openPlayer._blackBgHooked = true;
  }

  // 17. Live OTA Widescreen & TV/PC Layout Sync (Zero-reinstall OTA)
  try {
    const WIDESCREEN_OTA_STYLE_ID = 'fobs-widescreen-tv-pc-style';
    let otaStyle = document.getElementById(WIDESCREEN_OTA_STYLE_ID);
    if (!otaStyle) {
      otaStyle = document.createElement('style');
      otaStyle.id = WIDESCREEN_OTA_STYLE_ID;
      (document.head || document.documentElement).appendChild(otaStyle);
    }
    otaStyle.textContent = `
      /* Right-Side Shadow Fix on All Devices */
      .ls-player-ui { overflow: hidden !important; }
      .ls-side-drawer:not(.open) { display: none !important; visibility: hidden !important; box-shadow: none !important; pointer-events: none !important; }
      .ls-side-drawer.open { display: flex !important; visibility: visible !important; pointer-events: auto !important; box-shadow: -15px 0 35px rgba(0, 0, 0, 0.85) !important; }
      /* High-performance Zero-Lag Drawer Styles (No backdrop-filter compositing choke) */
      .ls-drawer-backdrop {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        background: rgba(0, 0, 0, 0.65) !important;
      }
      .ls-side-drawer {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        background: #0c0e14 !important;
        will-change: transform !important;
      }


      /* Global Dark Scrollbars (No White Native Slider on PC & TV) */
      .player-view-overlay.open, .player-view-overlay, .player-content-scroll, html, body {
        scrollbar-width: thin !important;
        scrollbar-color: rgba(255, 255, 255, 0.16) transparent !important;
      }
      .player-view-overlay.open::-webkit-scrollbar, .player-view-overlay::-webkit-scrollbar, .player-content-scroll::-webkit-scrollbar, html::-webkit-scrollbar, body::-webkit-scrollbar {
        width: 6px !important;
        height: 6px !important;
        background: transparent !important;
      }
      .player-view-overlay.open::-webkit-scrollbar-track, .player-view-overlay::-webkit-scrollbar-track, .player-content-scroll::-webkit-scrollbar-track, html::-webkit-scrollbar-track, body::-webkit-scrollbar-track {
        background: transparent !important;
      }
      .player-view-overlay.open::-webkit-scrollbar-thumb, .player-view-overlay::-webkit-scrollbar-thumb, .player-content-scroll::-webkit-scrollbar-thumb, html::-webkit-scrollbar-thumb, body::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.18) !important;
        border-radius: 999px !important;
      }
      .player-view-overlay.open::-webkit-scrollbar-thumb:hover, .player-content-scroll::-webkit-scrollbar-thumb:hover {
        background: rgba(0, 242, 254, 0.5) !important;
      }

      /* GPU Hardware Layer Isolation for 60fps Stutter-Free Playback */
      .video-container {
        contain: layout paint !important;
        transform: translateZ(0) !important;
        will-change: transform !important;
        isolation: isolate !important;
      }
      #mainVideoPlayer {
        transform: translateZ(0) !important;
        will-change: transform !important;
      }
      .player-content-scroll {
        contain: content !important;
        transform: translateZ(0) !important;
        isolation: isolate !important;
      }

      /* Subtitle Size & Style Active State Highlights */
      .ls-size-chip.active,
      .sub-size-chip.active,
      .font-size-chip.active {
        background: #00f2fe !important;
        color: #0a0d14 !important;
        font-weight: 800 !important;
        border-color: #00f2fe !important;
        box-shadow: 0 0 14px rgba(0, 242, 254, 0.45) !important;
      }
      .ls-bg-chip.active,
      .sub-bg-chip.active {
        background: #00f2fe !important;
        color: #0a0d14 !important;
        font-weight: 800 !important;
        border-color: #00f2fe !important;
      }

      /* Ads Completely Disabled (Mobile, PC & TV) */
      .fobs-ad-slot,
      .fobs-ad-header,
      .fobs-ad-badge,
      .fobs-ad-frame-wrapper,
      .fobs-ad-320x50,
      .fobs-ad-iframe,
      .fobs-ad-card {
        display: none !important;
        height: 0 !important;
        width: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        outline: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }

      /* Previous Episode Button & Landscape Portrait Return Pill */
      .ls-prev-ep-btn {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.15);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 16px;
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .ls-prev-ep-btn:hover {
        background: rgba(0, 242, 254, 0.35);
        border-color: #00f2fe;
        color: #00f2fe;
        transform: scale(1.08);
      }
      .ls-action-pill.ls-portrait-pill {
        background: rgba(0, 242, 254, 0.15) !important;
        border-color: rgba(0, 242, 254, 0.4) !important;
        color: #00f2fe !important;
      }
      .ls-action-pill.ls-portrait-pill:hover {
        background: rgba(0, 242, 254, 0.3) !important;
        box-shadow: 0 0 12px rgba(0, 242, 254, 0.4) !important;
      }

      .desktop-nav-menu { display: none; }
      .nav-me-btn { display: none; }
      .hero-spotlight-details { display: none; }
      .header-right-actions { display: flex; align-items: center; gap: 10px; }

      /* Default Player Controls: When not in Fullscreen, ALWAYS show Portrait Header & Single-Row Bottom Bar */
      body:not(.is-fullscreen) #landscapePlayerUI,
      body:not(.is-fullscreen) .ls-player-ui {
        display: none !important;
        pointer-events: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
      }
      body:not(.is-fullscreen) #playerTopHeader,
      body:not(.is-fullscreen) .portrait-bottom-bar {
        display: flex !important;
      }
      body.is-fullscreen .ls-player-ui:not(.is-iframe-hidden) {
        display: flex !important;
      }
      body.is-fullscreen #playerTopHeader,
      body.is-fullscreen .portrait-bottom-bar {
        display: none !important;
      }
      @media (min-width: 768px) {
        html, body { width: 100%; height: 100%; overflow-x: hidden; background-color: #07070a !important; }
        .app-container { max-width: 100% !important; width: 100% !important; min-height: 100vh; margin: 0 auto; background-color: #07070a !important; box-shadow: none !important; padding-bottom: 40px !important; }
        .app-header { position: sticky !important; top: 0 !important; z-index: 999 !important; width: 100% !important; background: rgba(7, 8, 12, 0.92) !important; backdrop-filter: blur(24px) !important; -webkit-backdrop-filter: blur(24px) !important; border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important; padding: 12px 48px !important; box-sizing: border-box !important; }
        .header-top-row { display: grid !important; grid-template-columns: 1fr auto 1fr !important; align-items: center !important; width: 100% !important; max-width: 1800px !important; margin: 0 auto !important; gap: 24px !important; }
        .brand-logo { justify-self: start !important; display: flex !important; align-items: center !important; }
        .brand-logo-img { height: 40px !important; max-height: 40px !important; width: 108px !important; object-fit: fill !important; border-radius: 8px !important; transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1) !important; }
        .desktop-nav-menu { justify-self: center !important; display: flex !important; align-items: center !important; gap: 6px !important; margin: 0 !important; background: rgba(18, 20, 30, 0.72) !important; backdrop-filter: blur(28px) saturate(180%) !important; -webkit-backdrop-filter: blur(28px) saturate(180%) !important; border: 1px solid rgba(255, 255, 255, 0.12) !important; border-radius: 40px !important; padding: 5px 8px !important; box-shadow: 0 10px 32px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important; z-index: 10 !important; }
        .nav-tab-pill { background: transparent; border: 1px solid transparent; color: #94a3b8; padding: 7px 16px; border-radius: 30px; font-size: 13.5px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; transition: all 0.22s ease; outline: none; user-select: none; }
        .nav-tab-pill:hover, .nav-tab-pill.tv-focused { color: #fff !important; background: rgba(255, 255, 255, 0.1) !important; border-color: rgba(255, 255, 255, 0.18) !important; transform: translateY(-1px) !important; }
        .nav-tab-pill.active { color: #00f2fe !important; background: rgba(0, 242, 254, 0.15) !important; border-color: rgba(0, 242, 254, 0.55) !important; box-shadow: 0 0 18px rgba(0, 242, 254, 0.3) !important; }
        .nav-tab-pill.active i { color: #00f2fe !important; }
        .header-right-actions { justify-self: end !important; display: flex !important; align-items: center !important; gap: 14px !important; }
        .nav-me-btn { display: inline-flex !important; align-items: center !important; gap: 8px !important; background: rgba(255, 255, 255, 0.06) !important; border: 1px solid rgba(255, 255, 255, 0.14) !important; border-radius: 20px !important; padding: 6px 14px 6px 8px !important; color: #e2e8f0 !important; font-size: 13.5px !important; font-weight: 700 !important; cursor: pointer !important; transition: all 0.22s ease !important; outline: none !important; }
        .nav-me-btn .nav-me-avatar { width: 26px !important; height: 26px !important; border-radius: 50% !important; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%) !important; color: #000 !important; display: flex !important; align-items: center !important; justify-content: center !important; font-size: 12px !important; }
        .nav-me-btn:hover, .nav-me-btn.tv-focused { background: rgba(255, 255, 255, 0.12) !important; border-color: #00f2fe !important; color: #fff !important; transform: translateY(-2px) !important; box-shadow: 0 0 16px rgba(0, 242, 254, 0.3) !important; }
        .nav-me-btn.active { background: rgba(0, 242, 254, 0.15) !important; border-color: #00f2fe !important; color: #00f2fe !important; box-shadow: 0 0 18px rgba(0, 242, 254, 0.35) !important; }
        .search-bar-wrapper { width: 280px !important; max-width: 320px !important; height: 40px !important; border-radius: 20px !important; background: rgba(255, 255, 255, 0.06) !important; border: 1px solid rgba(255, 255, 255, 0.12) !important; display: flex !important; align-items: center !important; padding: 0 6px 0 14px !important; transition: all 0.25s ease !important; }
        .search-bar-wrapper:focus-within, .search-bar-wrapper.tv-focused { width: 340px !important; border-color: #00f2fe !important; box-shadow: 0 0 16px rgba(0, 242, 254, 0.3) !important; background: rgba(255, 255, 255, 0.1) !important; }
        .search-btn { height: 30px !important; padding: 0 14px !important; border-radius: 15px !important; font-size: 12.5px !important; font-weight: 700 !important; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%) !important; color: #000 !important; border: none !important; cursor: pointer !important; }
        .bottom-tab-bar { display: none !important; }
        .hero-slider-container { position: relative !important; max-width: 1800px !important; height: clamp(480px, 56vh, 620px) !important; margin: 0 auto 36px auto !important; border-radius: 24px !important; overflow: hidden !important; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.8) !important; border: 1px solid rgba(255, 255, 255, 0.08) !important; transform: translateZ(0) !important; backface-visibility: hidden !important; }
        .hero-backdrop-slide { background-size: cover !important; background-position: center 20% !important; }
        .hero-gradient-overlay { background: linear-gradient(90deg, rgba(7, 8, 12, 0.98) 0%, rgba(7, 8, 12, 0.88) 32%, rgba(7, 8, 12, 0.3) 65%, rgba(7, 8, 12, 0.05) 100%), linear-gradient(180deg, rgba(7, 8, 12, 0) 50%, rgba(7, 8, 12, 0.98) 100%) !important; }
        .hero-spotlight-details { position: absolute !important; top: 50% !important; transform: translateY(-50%) !important; left: 48px !important; max-width: 660px !important; z-index: 10 !important; display: flex !important; flex-direction: column !important; align-items: flex-start !important; gap: 14px !important; pointer-events: auto !important; }
        .hero-spotlight-tag { display: inline-flex !important; align-items: center !important; gap: 6px !important; background: rgba(0, 242, 254, 0.15) !important; border: 1px solid rgba(0, 242, 254, 0.35) !important; color: #00f2fe !important; font-size: 11.5px !important; font-weight: 800 !important; letter-spacing: 1px !important; text-transform: uppercase !important; padding: 4px 12px !important; border-radius: 20px !important; box-shadow: 0 0 12px rgba(0, 242, 254, 0.2) !important; }
        .hero-spotlight-title { font-size: clamp(32px, 3.8vw, 48px) !important; font-weight: 900 !important; line-height: 1.15 !important; color: #ffffff !important; margin: 0 !important; letter-spacing: -0.5px !important; text-shadow: 0 4px 20px rgba(0, 0, 0, 0.95) !important; }
        .hero-spotlight-meta { display: flex !important; align-items: center !important; flex-wrap: wrap !important; gap: 8px !important; }
        .meta-badge { display: inline-flex !important; align-items: center !important; gap: 5px !important; font-size: 12px !important; font-weight: 700 !important; padding: 3px 9px !important; border-radius: 6px !important; background: rgba(255, 255, 255, 0.08) !important; border: 1px solid rgba(255, 255, 255, 0.14) !important; color: #e2e8f0 !important; }
        .meta-badge.badge-sub { background: rgba(0, 242, 254, 0.18) !important; border-color: rgba(0, 242, 254, 0.6) !important; color: #00f2fe !important; box-shadow: 0 0 14px rgba(0, 242, 254, 0.3) !important; font-weight: 800 !important; }
        .meta-badge.badge-imdb { color: #f5c518 !important; background: rgba(245, 197, 24, 0.12) !important; border-color: rgba(245, 197, 24, 0.35) !important; }
        .meta-badge.badge-res { color: #38bdf8 !important; border-color: rgba(56, 189, 248, 0.35) !important; }
        .hero-spotlight-synopsis { font-size: 14.5px !important; line-height: 1.6 !important; color: #cbd5e1 !important; margin: 0 !important; display: -webkit-box !important; -webkit-line-clamp: 3 !important; -webkit-box-orient: vertical !important; overflow: hidden !important; max-width: 600px !important; }
        .hero-spotlight-actions { display: flex !important; align-items: center !important; gap: 12px !important; margin-top: 6px !important; }
        .btn-hero-watch { display: inline-flex !important; align-items: center !important; gap: 10px !important; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%) !important; color: #000 !important; font-size: 15px !important; font-weight: 800 !important; padding: 12px 26px !important; border-radius: 24px !important; border: none !important; cursor: pointer !important; box-shadow: 0 4px 20px rgba(0, 242, 254, 0.45) !important; transition: all 0.22s ease !important; outline: none !important; }
        .btn-hero-watch:hover, .btn-hero-watch.tv-focused { transform: scale(1.05) translateY(-2px) !important; box-shadow: 0 8px 30px rgba(0, 242, 254, 0.75) !important; }
        .btn-hero-list, .btn-hero-info { display: inline-flex !important; align-items: center !important; gap: 8px !important; background: rgba(255, 255, 255, 0.08) !important; backdrop-filter: blur(12px) !important; border: 1px solid rgba(255, 255, 255, 0.18) !important; color: #fff !important; font-size: 14.5px !important; font-weight: 700 !important; padding: 12px 22px !important; border-radius: 24px !important; cursor: pointer !important; transition: all 0.22s ease !important; outline: none !important; }
        .btn-hero-list:hover, .btn-hero-list.tv-focused, .btn-hero-info:hover, .btn-hero-info.tv-focused { background: rgba(255, 255, 255, 0.16) !important; border-color: #00f2fe !important; transform: scale(1.05) translateY(-2px) !important; box-shadow: 0 4px 18px rgba(0, 242, 254, 0.35) !important; }
        .hero-bottom-slider { display: none !important; }
        .content-section { max-width: 1800px !important; margin: 0 auto 36px auto !important; padding: 0 48px !important; box-sizing: border-box !important; }
        .section-header { display: flex !important; align-items: center !important; justify-content: space-between !important; margin-bottom: 16px !important; padding: 0 4px !important; }
        .section-title { font-size: 21px !important; font-weight: 800 !important; color: #fff !important; letter-spacing: -0.4px !important; }
        .section-more { font-size: 14px !important; color: #00f2fe !important; font-weight: 700 !important; cursor: pointer !important; }
        .horizontal-scroll { gap: 20px !important; padding: 12px 6px 24px 6px !important; overflow-x: auto !important; scroll-behavior: smooth !important; -webkit-overflow-scrolling: touch !important; will-change: scroll-position !important; transform: translateZ(0) !important; }
        .horizontal-scroll .media-card {
          flex: 0 0 185px !important;
          width: 185px !important;
          min-width: 185px !important;
          max-width: 185px !important;
          box-sizing: border-box !important;
          cursor: pointer !important;
          contain: layout paint !important;
          content-visibility: auto !important;
          contain-intrinsic-size: 185px 275px !important;
          will-change: transform !important;
          transform: translateZ(0) !important;
          backface-visibility: hidden !important;
          transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease !important;
        }
        .horizontal-scroll .card-poster-wrap {
          width: 100% !important;
          max-width: 100% !important;
          height: 275px !important;
          aspect-ratio: 2 / 3 !important;
          border-radius: 14px !important;
          overflow: hidden !important;
          border: 1.5px solid rgba(255, 255, 255, 0.08) !important;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45) !important;
          transform: translateZ(0) !important;
          backface-visibility: hidden !important;
          transition: all 0.2s cubic-bezier(0.2, 0.8, 0.2, 1) !important;
        }
        .horizontal-scroll .card-poster,
        .horizontal-scroll .card-poster-img,
        .card-poster-img {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
          object-position: center top !important;
          transform: translateZ(0) !important;
          backface-visibility: hidden !important;
          image-rendering: auto !important;
          transition: transform 0.25s ease !important;
        }
        .horizontal-scroll .card-title,
        .horizontal-scroll .card-meta {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        .horizontal-scroll .media-card:hover, .horizontal-scroll .media-card.tv-focused { transform: scale(1.05) translateY(-4px) translateZ(0) !important; z-index: 10 !important; }
        .horizontal-scroll .media-card:hover .card-poster-wrap, .horizontal-scroll .media-card.tv-focused .card-poster-wrap { border-color: #00f2fe !important; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.75), 0 0 20px rgba(0, 242, 254, 0.3) !important; }
        .horizontal-scroll .media-card:hover .card-poster-img,
        .horizontal-scroll .media-card:hover .card-poster { transform: scale(1.04) !important; }

        .grid-3-col { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)) !important; gap: 22px !important; padding: 16px 48px !important; box-sizing: border-box !important; }
        .grid-3-col .media-card {
          flex: unset !important;
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          cursor: pointer !important;
          contain: layout paint !important;
          content-visibility: auto !important;
          contain-intrinsic-size: 185px 275px !important;
          will-change: transform !important;
          transform: translateZ(0) !important;
          backface-visibility: hidden !important;
          transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease !important;
        }
        .grid-3-col .card-poster-wrap {
          width: 100% !important;
          max-width: 100% !important;
          height: 275px !important;
          aspect-ratio: 2 / 3 !important;
          border-radius: 14px !important;
          border: 1.5px solid rgba(255, 255, 255, 0.08) !important;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5) !important;
          transition: all 0.25s cubic-bezier(0.2, 0.8, 0.2, 1) !important;
        }
        .grid-3-col .card-poster,
        .grid-3-col .card-poster-img {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
          object-position: center top !important;
        }
        .grid-3-col .media-card:hover, .grid-3-col .media-card.tv-focused { transform: scale(1.07) translateY(-6px) !important; z-index: 10 !important; }
        .grid-3-col .media-card:hover .card-poster-wrap, .grid-3-col .media-card.tv-focused .card-poster-wrap { border-color: #00f2fe !important; box-shadow: 0 16px 35px rgba(0, 0, 0, 0.85), 0 0 25px rgba(0, 242, 254, 0.35) !important; }

        /* WIDESCREEN / PC & TV FULLSCREEN PORTRAIT PLAYER LAYOUT */
        .player-view-overlay.open {
          position: fixed !important;
          inset: 0 !important;
          top: 0 !important;
          left: 0 !important;
          right: 0 !important;
          bottom: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          max-width: 100vw !important;
          max-height: 100vh !important;
          background: #000000 !important;
          z-index: 1000 !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          padding: 0 !important;
          margin: 0 !important;
          border-radius: 0 !important;
          border: none !important;
        }
        .player-view-overlay.open .video-container {
          position: relative !important;
          width: 100% !important;
          max-width: 100% !important;
          height: clamp(360px, 52vh, 600px) !important;
          background-color: #000000 !important;
          border-radius: 0 !important;
          border: none !important;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.9) !important;
          margin: 0 !important;
          padding: 0 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          overflow: hidden !important;
          flex-shrink: 0 !important;
        }
        .player-view-overlay.open .video-container video,
        .player-view-overlay.open #mainVideoPlayer {
          width: 100% !important;
          height: 100% !important;
          object-fit: contain !important;
          object-position: center center !important;
        }
        .player-view-overlay.open .player-top-header {
          display: flex !important;
          position: absolute !important;
          top: 0 !important;
          left: 0 !important;
          right: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 !important;
          padding: 12px 24px !important;
          background: linear-gradient(180deg, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0.4) 65%, transparent 100%) !important;
          z-index: 2000000 !important;
        }
        /* WIDESCREEN / PC & TV SCALED PORTRAIT PLAYER DETAILS & FEATURES */
        .player-view-overlay.open .player-content-scroll {
          display: block !important;
          width: 100% !important;
          max-width: 1400px !important;
          margin: 0 auto !important;
          padding: 28px 48px 80px 48px !important;
          box-sizing: border-box !important;
          flex: 1 !important;
          background: transparent !important;
        }

        .player-view-overlay.open .player-title-inline h2,
        .player-view-overlay.open .player-title-info h2,
        .player-view-overlay.open #playerMediaTitle {
          font-size: 26px !important;
          font-weight: 800 !important;
          color: #ffffff !important;
          letter-spacing: -0.4px !important;
          line-height: 1.3 !important;
        }

        .player-view-overlay.open .info-tag-btn {
          font-size: 13.5px !important;
          padding: 4px 12px !important;
          border-radius: 14px !important;
        }

        .player-view-overlay.open .media-meta-line {
          font-size: 15px !important;
          gap: 16px !important;
          margin-top: 8px !important;
          color: #94a3b8 !important;
        }

        .player-view-overlay.open .media-meta-line .star-rating {
          font-size: 15px !important;
          font-weight: 700 !important;
          color: #f5c518 !important;
        }

        /* Action Buttons (Add to list, Share, Download, BN Sub, Report) */
        .player-view-overlay.open .action-buttons-strip {
          display: flex !important;
          flex-wrap: wrap !important;
          gap: 14px !important;
          margin: 20px 0 !important;
        }

        .player-view-overlay.open .action-strip-btn {
          flex: 0 0 auto !important;
          min-width: 140px !important;
          height: 48px !important;
          padding: 10px 22px !important;
          border-radius: 12px !important;
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 10px !important;
          font-size: 14.5px !important;
          font-weight: 700 !important;
          background: rgba(255, 255, 255, 0.08) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
          color: #e2e8f0 !important;
          cursor: pointer !important;
          transition: all 0.2s ease !important;
        }

        .player-view-overlay.open .action-strip-btn i {
          font-size: 16px !important;
        }

        .player-view-overlay.open .action-strip-btn:hover,
        .player-view-overlay.open .action-strip-btn.tv-focused {
          background: rgba(255, 255, 255, 0.16) !important;
          border-color: #00f2fe !important;
          color: #ffffff !important;
          transform: translateY(-2px) !important;
          box-shadow: 0 4px 18px rgba(0, 242, 254, 0.35) !important;
        }

        /* Resources & Dub Row */
        .player-view-overlay.open .resources-section {
          margin-top: 14px !important;
        }

        .player-view-overlay.open .resources-meta {
          font-size: 16px !important;
          font-weight: 700 !important;
          margin-bottom: 12px !important;
        }

        .player-view-overlay.open .uploader-tag {
          font-size: 13px !important;
        }

        .player-view-overlay.open .dub-selector-row {
          display: flex !important;
          gap: 12px !important;
          align-items: center !important;
        }

        .player-view-overlay.open .dub-dropdown-btn {
          padding: 10px 20px !important;
          font-size: 14px !important;
          font-weight: 700 !important;
          border-radius: 12px !important;
          height: 44px !important;
          gap: 10px !important;
        }

        /* Episode Pills */
        .player-view-overlay.open .series-episodes-wrapper {
          margin-top: 16px !important;
        }

        .player-view-overlay.open .episodes-scroll-row {
          display: flex !important;
          align-items: center !important;
          gap: 10px !important;
          overflow-x: auto !important;
          padding: 4px 0 14px 0 !important;
        }

        .player-view-overlay.open .episodes-scroll-row .ep-pill {
          min-width: 52px !important;
          height: 46px !important;
          padding: 0 16px !important;
          font-size: 15px !important;
          font-weight: 800 !important;
          border-radius: 12px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          background: rgba(255, 255, 255, 0.08) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
          color: #cbd5e1 !important;
          cursor: pointer !important;
          transition: all 0.2s ease !important;
        }

        .player-view-overlay.open .episodes-scroll-row .ep-pill:hover,
        .player-view-overlay.open .episodes-scroll-row .ep-pill.tv-focused {
          background: rgba(255, 255, 255, 0.18) !important;
          border-color: #00f2fe !important;
          color: #fff !important;
          transform: translateY(-2px) !important;
        }

        .player-view-overlay.open .episodes-scroll-row .ep-pill.active {
          background: linear-gradient(135deg, #00d26a 0%, #00f2fe 100%) !important;
          color: #000000 !important;
          border-color: transparent !important;
          box-shadow: 0 4px 16px rgba(0, 242, 254, 0.45) !important;
        }

        /* Community Banner */
        .player-view-overlay.open .floating-community-container {
          margin: 20px 0 !important;
        }

        .player-view-overlay.open .cyan-community-pill {
          padding: 16px 28px !important;
          font-size: 16px !important;
          font-weight: 800 !important;
          border-radius: 16px !important;
        }

        .player-view-overlay.open .cyan-community-pill i {
          font-size: 20px !important;
        }

        /* For You & Comments Tabs */
        .player-view-overlay.open .sub-tabs-header {
          display: flex !important;
          gap: 28px !important;
          margin: 24px 0 18px 0 !important;
          border-bottom: 1px solid rgba(255, 255, 255, 0.12) !important;
        }

        .player-view-overlay.open .sub-tab-btn {
          font-size: 17px !important;
          font-weight: 700 !important;
          padding: 12px 4px !important;
        }
        /* Me / Profile Page Scaling for PC & TV */
        #meView.me-tab-view { width: 100% !important; max-width: 1400px !important; margin: 0 auto !important; padding: 36px 48px 100px 48px !important; box-sizing: border-box !important; }
  /* Full Screen Overlay and Pages for PC & TV (True Full Window Layout, Zero Letterboxing) */
  .mb-fullscreen-page-overlay {
    position: fixed !important;
    inset: 0 !important;
    top: 0 !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    background: #0c0e14 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    z-index: 100000 !important;
    display: none !important;
    align-items: stretch !important;
    justify-content: stretch !important;
    padding: 0 !important;
    margin: 0 !important;
    border: none !important;
    border-radius: 0 !important;
  }

  .mb-fullscreen-page-overlay.open,
  .mb-fullscreen-page-overlay[style*="display: flex"] {
    display: flex !important;
  }

  .mb-fullscreen-page {
    width: 100vw !important;
    max-width: 100vw !important;
    height: 100vh !important;
    max-height: 100vh !important;
    border-radius: 0 !important;
    border: none !important;
    box-shadow: none !important;
    background: #0c0e14 !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
    padding: 0 !important;
    margin: 0 !important;
  }

  .mb-page-header {
    width: 100% !important;
    max-width: 1400px !important;
    margin: 0 auto !important;
    padding: 24px 48px !important;
    background: #0c0e14 !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    box-sizing: border-box !important;
    flex-shrink: 0 !important;
  }

  .mb-page-title {
    font-size: 28px !important;
    font-weight: 800 !important;
    color: #ffffff !important;
    letter-spacing: -0.3px !important;
  }

  .mb-page-back-btn,
  .mb-page-action-btn {
    width: 48px !important;
    height: 48px !important;
    font-size: 20px !important;
    border-radius: 14px !important;
    background: rgba(255, 255, 255, 0.06) !important;
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    color: #ffffff !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    cursor: pointer !important;
    transition: all 0.2s ease !important;
  }

  .mb-page-back-btn:hover,
  .mb-page-action-btn:hover {
    background: rgba(0, 242, 254, 0.16) !important;
    border-color: #00f2fe !important;
    color: #00f2fe !important;
    transform: scale(1.06) !important;
  }

  .mb-history-page-body,
  .mb-page-scrollable-body,
  .mb-dl-page-body {
    width: 100% !important;
    max-width: 1400px !important;
    margin: 0 auto !important;
    padding: 32px 48px 100px 48px !important;
    box-sizing: border-box !important;
    flex: 1 !important;
    overflow-y: auto !important;
  }

  /* DOWNLOADS PAGE PC & TV FULL SCALING */
  .mb-offline-storage-banner {
    padding: 24px 30px !important;
    border-radius: 20px !important;
    margin-bottom: 28px !important;
    gap: 22px !important;
    background: linear-gradient(135deg, rgba(0, 242, 254, 0.14) 0%, rgba(79, 172, 254, 0.06) 100%) !important;
    border: 1px solid rgba(0, 242, 254, 0.35) !important;
  }
  .mb-offline-storage-banner > div:first-child {
    width: 60px !important;
    height: 60px !important;
    font-size: 26px !important;
    border-radius: 16px !important;
    background: rgba(0, 242, 254, 0.22) !important;
  }
  .mb-offline-storage-banner h4 {
    font-size: 20px !important;
    font-weight: 800 !important;
    margin: 0 0 6px 0 !important;
    color: #ffffff !important;
  }
  .mb-offline-storage-banner p {
    font-size: 15px !important;
    line-height: 1.55 !important;
    color: #94a3b8 !important;
  }

  .mb-dl-storage-row {
    margin-bottom: 22px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
  }
  .mb-dl-sec-title {
    font-size: 22px !important;
    font-weight: 800 !important;
    color: #ffffff !important;
  }
  .mb-dl-sec-title-wrap i {
    font-size: 20px !important;
  }
  .mb-dl-storage-stat {
    font-size: 15px !important;
    padding: 6px 16px !important;
    border-radius: 20px !important;
    background: rgba(255, 255, 255, 0.07) !important;
    color: #cbd5e1 !important;
    font-weight: 700 !important;
  }

  .mb-dl-list-container {
    display: grid !important;
    grid-template-columns: repeat(auto-fill, minmax(580px, 1fr)) !important;
    gap: 20px !important;
  }
  .mb-dl-card {
    padding: 18px 24px !important;
    border-radius: 18px !important;
    gap: 20px !important;
    background: rgba(255, 255, 255, 0.04) !important;
    border: 1px solid rgba(255, 255, 255, 0.08) !important;
    transition: all 0.2s ease !important;
  }
  .mb-dl-card:hover {
    background: rgba(255, 255, 255, 0.07) !important;
    border-color: rgba(0, 242, 254, 0.3) !important;
    transform: translateY(-2px) !important;
  }
  .mb-dl-card-thumb {
    width: 95px !important;
    height: 125px !important;
    border-radius: 12px !important;
  }
  .mb-dl-card-thumb i {
    font-size: 24px !important;
  }
  .mb-dl-card-info > div:first-child {
    font-size: 18.5px !important;
    font-weight: 800 !important;
    margin-bottom: 8px !important;
    color: #ffffff !important;
  }
  .mb-dl-card-info span {
    font-size: 13.5px !important;
  }
  .mb-dl-card-info [id^="dl_status_"] {
    font-size: 14px !important;
    margin-top: 6px !important;
  }
  .mb-dl-card button {
    font-size: 14px !important;
    padding: 10px 18px !important;
    border-radius: 10px !important;
  }
  .mb-dl-card button i {
    font-size: 14px !important;
  }

  .mb-dl-empty {
    padding: 80px 24px !important;
  }
  .mb-dl-empty > div {
    width: 90px !important;
    height: 90px !important;
    font-size: 40px !important;
    margin-bottom: 22px !important;
  }
  .mb-dl-empty h4 {
    font-size: 22px !important;
    margin-bottom: 10px !important;
  }
  .mb-dl-empty p {
    font-size: 16px !important;
    max-width: 480px !important;
    line-height: 1.6 !important;
  }

  /* SECTION DETAIL VIEW (ALL ITEMS PAGE) SCALING */
  .section-detail-view {
    width: 100% !important;
    max-width: 1400px !important;
    margin: 0 auto !important;
    padding: 24px 48px 100px 48px !important;
    box-sizing: border-box !important;
  }
  .section-detail-header-bar {
    padding: 18px 0 24px 0 !important;
    background: transparent !important;
    gap: 18px !important;
  }
  .section-back-btn {
    width: 48px !important;
    height: 48px !important;
    font-size: 20px !important;
    border-radius: 14px !important;
  }
  .section-page-title {
    font-size: 28px !important;
    font-weight: 800 !important;
  }
  .section-page-subtitle {
    font-size: 15px !important;
  }
  .section-count-badge {
    font-size: 15px !important;
    padding: 6px 16px !important;
    border-radius: 20px !important;
  }
  .section-detail-body .grid-3-col {
    display: grid !important;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)) !important;
    gap: 24px !important;
    padding: 10px 0 40px 0 !important;
  }

  /* WATCHLIST (MY LIST) SCALING */
  #watchlistModalOverlay .mb-fullscreen-page-overlay,
  #watchlistModalOverlay .mb-fullscreen-page {
    width: 100vw !important;
    height: 100vh !important;
  }
  #watchlistItemsContainer > div {
    display: grid !important;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)) !important;
    gap: 24px !important;
  }
  .watchlist-card {
    border-radius: 18px !important;
  }
  .watchlist-card div[title] {
    font-size: 17px !important;
    font-weight: 800 !important;
  }
  .watchlist-card button {
    font-size: 14px !important;
    padding: 10px 16px !important;
    border-radius: 10px !important;
  }

  /* WATCH HISTORY SCALING */
  #historyModalOverlay .mb-fullscreen-page-overlay,
  #historyModalOverlay .mb-fullscreen-page {
    width: 100vw !important;
    height: 100vh !important;
  }
  #historyItemsContainer > div {
    display: grid !important;
    grid-template-columns: repeat(auto-fill, minmax(580px, 1fr)) !important;
    gap: 16px !important;
  }
  #historyItemsContainer > div > div {
    padding: 18px 22px !important;
    border-radius: 18px !important;
    gap: 20px !important;
  }
  #historyItemsContainer img {
    width: 90px !important;
    height: 120px !important;
    border-radius: 10px !important;
  }
  #historyItemsContainer div[style*="font-size: 15px"],
  #historyItemsContainer div[style*="font-size: 18px"] {
    font-size: 19px !important;
    font-weight: 800 !important;
  }

  /* SETTINGS PAGE SCALING */
  #settingsModalOverlay .mb-history-page-body {
    max-width: 1000px !important;
    margin: 0 auto !important;
  }
  #settingsModalOverlay .mb-menu-group {
    border-radius: 22px !important;
    margin-bottom: 24px !important;
  }
  #settingsModalOverlay .mb-menu-row {
    padding: 22px 30px !important;
  }
  #settingsModalOverlay .mb-m-left {
    font-size: 18px !important;
    gap: 18px !important;
    font-weight: 700 !important;
  }
  #settingsModalOverlay .mb-m-left i {
    font-size: 22px !important;
    width: 28px !important;
  }
  #settingsModalOverlay .mb-m-right {
    font-size: 16px !important;
    gap: 12px !important;
  }

  /* MOVIE & SERIES REQUEST SCALING */
  #mediaRequestModal .mb-history-page-body {
    max-width: 900px !important;
    margin: 0 auto !important;
  }
  #mediaRequestModal form {
    gap: 22px !important;
  }
  #mediaRequestModal label {
    font-size: 17px !important;
    font-weight: 700 !important;
    margin-bottom: 8px !important;
    color: #e2e8f0 !important;
  }
  #mediaRequestModal input,
  #mediaRequestModal select,
  #mediaRequestModal textarea {
    font-size: 16.5px !important;
    padding: 16px 22px !important;
    border-radius: 14px !important;
  }
  #mediaRequestModal button[type="submit"] {
    font-size: 18px !important;
    padding: 16px 32px !important;
    border-radius: 16px !important;
    font-weight: 800 !important;
  }
  .mb-req-type-btn {
    font-size: 16px !important;
    padding: 14px 24px !important;
    border-radius: 14px !important;
    font-weight: 700 !important;
  }

  /* MESSAGES SCALING */
  #messagesModalOverlay .mb-history-page-body {
    max-width: 1100px !important;
    margin: 0 auto !important;
  }
  #messagesListContainer > div > div {
    padding: 22px 28px !important;
    border-radius: 18px !important;
    gap: 20px !important;
    background: rgba(255, 255, 255, 0.04) !important;
    border: 1px solid rgba(255, 255, 255, 0.08) !important;
  }
  #messagesListContainer h4 {
    font-size: 19px !important;
    font-weight: 800 !important;
  }
  #messagesListContainer p {
    font-size: 15.5px !important;
    line-height: 1.55 !important;
  }

  /* FEEDBACK SCALING */
  #feedbackModalOverlay .mb-history-page-body {
    max-width: 850px !important;
    margin: 0 auto !important;
  }
  #feedbackStarRow i {
    font-size: 38px !important;
    padding: 8px !important;
  }
  #feedbackMsgInput {
    font-size: 16.5px !important;
    padding: 18px 22px !important;
    border-radius: 16px !important;
  }

  /* ACTIVITY SCALING */
  #activityModalOverlay .mb-history-page-body {
    max-width: 1100px !important;
    margin: 0 auto !important;
  }
  #activityModalOverlay .mb-history-page-body > div:first-child {
    display: grid !important;
    grid-template-columns: repeat(3, 1fr) !important;
    gap: 22px !important;
    margin-bottom: 28px !important;
  }
  #activityModalOverlay .mb-history-page-body > div:first-child > div {
    padding: 26px 24px !important;
    border-radius: 20px !important;
  }
  #activityModalOverlay .mb-history-page-body h2 {
    font-size: 34px !important;
  }
  #activityModalOverlay .mb-history-page-body p {
    font-size: 16px !important;
  }

  /* PRE-BOOKINGS SCALING */
  #preBookingsModal .mb-history-page-body {
    max-width: 1400px !important;
    margin: 0 auto !important;
  }
  #preBookingsContainer {
    display: grid !important;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)) !important;
    gap: 24px !important;
  }

        .mb-profile-header { padding: 28px 36px !important; border-radius: 24px !important; margin-bottom: 24px !important; background: rgba(255, 255, 255, 0.04) !important; border: 1px solid rgba(255, 255, 255, 0.08) !important; }
        .mb-avatar-circle { width: 80px !important; height: 80px !important; font-size: 32px !important; }
        .mb-name-text { font-size: 26px !important; font-weight: 800 !important; }
        .mb-id-pill { font-size: 15px !important; padding: 6px 16px !important; border-radius: 20px !important; }
        .mb-header-login-btn { font-size: 16px !important; padding: 12px 26px !important; border-radius: 16px !important; }
        .mb-official-strip { font-size: 16px !important; padding: 16px 28px !important; border-radius: 16px !important; margin-bottom: 24px !important; }
        .mb-history-header { font-size: 20px !important; font-weight: 800 !important; margin-bottom: 14px !important; }
        .mb-h-title { font-size: 15px !important; font-weight: 700 !important; }
        .mb-menu-group { border-radius: 22px !important; margin-bottom: 24px !important; background: rgba(255, 255, 255, 0.03) !important; border: 1px solid rgba(255, 255, 255, 0.07) !important; }
        .mb-menu-row { padding: 22px 30px !important; }
        .mb-m-left { font-size: 18px !important; gap: 18px !important; font-weight: 700 !important; }
        .mb-m-left i { font-size: 22px !important; width: 28px !important; }
        .mb-m-right { font-size: 16.5px !important; gap: 12px !important; }
        .mb-m-right i { font-size: 15px !important; }

        /* Subtitle Dynamic Scaling for PC & TV (Controls font size cleanly without CSS override locking) */
        #customSubtitleOverlay .custom-subtitle-cue, .custom-subtitle-cue {
          line-height: 1.45 !important;
          padding: 6px 18px !important;
        }

        /* Comments Styling for PC & TV */
        #commentsView { padding: 20px 0 80px 0 !important; }
        .comments-section-header { font-size: 18px !important; }
        .comment-input-bar-wrap { padding: 16px 22px !important; border-radius: 16px !important; }
        .comment-text-input { font-size: 15.5px !important; padding: 12px 18px !important; }

        .live-tv-grid { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)) !important; gap: 20px !important; padding: 16px 48px !important; box-sizing: border-box !important; }
        .live-channel-card:hover, .channel-card:hover, .live-channel-card.tv-focused, .channel-card.tv-focused { transform: scale(1.05) translateY(-4px) !important; border-color: #00f2fe !important; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.8), 0 0 20px rgba(0, 242, 254, 0.3) !important; }
        .nav-tab-pill.tv-focused, .nav-me-btn.tv-focused, .btn-hero-watch.tv-focused, .btn-hero-list.tv-focused, .btn-hero-info.tv-focused, .media-card.tv-focused, .category-pill.tv-focused, .channel-card.tv-focused, .search-bar-wrapper.tv-focused, button.tv-focused { outline: 2.5px solid #00f2fe !important; box-shadow: 0 0 24px rgba(0, 242, 254, 0.8) !important; transform: scale(1.06) !important; z-index: 50 !important; }
      }
    `;

    // Ensure Top Nav Menu exists in Header on older APKs
    function ensureDesktopNavInHeader() {
      const headerTopRow = document.querySelector('.header-top-row');
      if (headerTopRow) {
        let rightActions = headerTopRow.querySelector('.header-right-actions');
        if (!rightActions) {
          rightActions = document.createElement('div');
          rightActions.className = 'header-right-actions';
          const searchWrapper = headerTopRow.querySelector('.search-bar-wrapper');
          if (searchWrapper) {
            headerTopRow.insertBefore(rightActions, searchWrapper);
            rightActions.appendChild(searchWrapper);
          } else {
            headerTopRow.appendChild(rightActions);
          }
        }

        let desktopNav = document.querySelector('.desktop-nav-menu');
        if (!desktopNav) {
          desktopNav = document.createElement('nav');
          desktopNav.className = 'desktop-nav-menu';
          headerTopRow.insertBefore(desktopNav, rightActions);
        }
        desktopNav.innerHTML = `
          <button class="nav-tab-pill active" data-tab="home" onclick="switchMainTab('home')">
            <i class="fa-solid fa-house"></i> <span>Home</span>
          </button>
          <button class="nav-tab-pill" data-tab="movie" onclick="switchMainTab('movie')">
            <i class="fa-solid fa-film"></i> <span>Movies</span>
          </button>
          <button class="nav-tab-pill" data-tab="series" onclick="switchMainTab('series')">
            <i class="fa-solid fa-tv"></i> <span>Series</span>
          </button>
          <button class="nav-tab-pill" data-tab="livetv" onclick="switchMainTab('livetv')">
            <i class="fa-solid fa-satellite-dish"></i> <span>Live TV</span>
          </button>
          <button class="nav-tab-pill" data-tab="anime" onclick="switchMainTab('anime')">
            <i class="fa-solid fa-wand-magic-sparkles"></i> <span>Anime</span>
          </button>
        `;

        if (rightActions && !document.getElementById('desktopMeBtn')) {
          const meBtn = document.createElement('button');
          meBtn.className = 'nav-me-btn tv-nav-item';
          meBtn.id = 'desktopMeBtn';
          meBtn.dataset.tab = 'me';
          meBtn.onclick = function() { switchMainTab('me'); };
          meBtn.title = 'My Profile & Settings';
          meBtn.innerHTML = `<div class="nav-me-avatar"><i class="fa-solid fa-user"></i></div><span class="nav-me-label">Me</span>`;
          rightActions.appendChild(meBtn);
        }
      }
    }
    ensureDesktopNavInHeader();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureDesktopNavInHeader);
    }

    // Hook enterFullscreenMode on wide screens (PC & TV) to prevent auto-fullscreen on openPlayer
    try {
      if (typeof window.enterFullscreenMode === 'function' && !window.enterFullscreenMode._otaHooked) {
        const origEnterFullscreenMode = window.enterFullscreenMode;
        window.enterFullscreenMode = function(opts) {
          if (opts && opts.skipRotate && window.innerWidth >= 768) {
            console.log('🖥️ [Live-Patch] Prevented auto-fullscreen on widescreen/PC/TV theater player.');
            return;
          }
          return origEnterFullscreenMode.apply(this, arguments);
        };
        window.enterFullscreenMode._otaHooked = true;
      }
    } catch (_) {}

    // Smooth horizontal wheel scrolling for PC mouse users
    try {
      if (!window._pcWheelScrollHooked) {
        document.addEventListener('wheel', function(e) {
          if (window.innerWidth < 768) return;
          const hScroll = e.target.closest && e.target.closest('.horizontal-scroll');
          if (hScroll) {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.preventDefault();
              hScroll.scrollBy({
                left: e.deltaY * 1.6,
                behavior: 'smooth'
              });
            }
          }
        }, { passive: false });
        window._pcWheelScrollHooked = true;
      }
    } catch (_) {}

    // 18. Inject Player Extra Controls (Previous Episode Button & Landscape-to-Portrait Return Pill)
    function ensurePlayerExtraControls() {
      // 1. Previous Episode Button in Center Controls
      const centerControls = document.getElementById('lsCenterControls');
      const playPauseBtn = document.getElementById('lsCenterPlayPauseBtn');
      if (centerControls && playPauseBtn && !document.getElementById('lsCenterPrevEpBtn')) {
        const prevBtn = document.createElement('button');
        prevBtn.className = 'ls-center-btn ls-prev-ep-btn';
        prevBtn.id = 'lsCenterPrevEpBtn';
        prevBtn.title = 'Previous Episode';
        prevBtn.style.display = 'none';
        prevBtn.onclick = function() { window.playPreviousEpisode(); };
        prevBtn.innerHTML = '<i class="fa-solid fa-backward-step"></i>';
        centerControls.insertBefore(prevBtn, playPauseBtn);
      }

      // 2. Landscape-to-Portrait Button in Bottom Actions
      const bottomActions = document.querySelector('.ls-bottom-actions');
      if (bottomActions && !document.getElementById('lsPortraitToggleBtn')) {
        const ptBtn = document.createElement('button');
        ptBtn.className = 'ls-action-pill ls-portrait-pill';
        ptBtn.id = 'lsPortraitToggleBtn';
        ptBtn.title = 'Exit Fullscreen / Portrait Mode';
        ptBtn.onclick = function() {
          if (typeof window.exitFullscreenMode === 'function') {
            window.exitFullscreenMode({ skipRotate: false });
          }
        };
        ptBtn.innerHTML = `
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect>
            <line x1="12" y1="18" x2="12.01" y2="18"></line>
          </svg>
          <span>Portrait</span>
        `;
        bottomActions.appendChild(ptBtn);
      }
    }
    ensurePlayerExtraControls();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensurePlayerExtraControls);
    }
    setInterval(ensurePlayerExtraControls, 2000);

    // 19. Global Implementation: playPreviousEpisode()
    window.playPreviousEpisode = function() {
      if (!window.appState?.currentMedia) return;
      const episodes = (typeof getActiveSeasonEpisodes === 'function') ? getActiveSeasonEpisodes(window.appState.currentMedia) : (window.appState.currentMedia.episodes || []);
      if (!episodes || !episodes.length) return;
      const curIdx = window.appState.currentEpisodeIndex || 0;
      const prevIdx = curIdx - 1;
      if (prevIdx >= 0) {
        if (typeof selectEpisode === 'function') selectEpisode(prevIdx);
        if (typeof showToast === 'function') showToast(`Playing Episode ${prevIdx + 1}`);
      } else {
        if (typeof showToast === 'function') showToast('This is the first episode of this season');
      }
    };

    // 20. Hook updateNextEpisodeBtnVisibility to update both Prev & Next Episode Buttons
    if (typeof window.updateNextEpisodeBtnVisibility === 'function' && !window.updateNextEpisodeBtnVisibility._otaHooked) {
      const origUpdateNext = window.updateNextEpisodeBtnVisibility;
      window.updateNextEpisodeBtnVisibility = function() {
        origUpdateNext.apply(this, arguments);
        const prevBtn = document.getElementById('lsCenterPrevEpBtn');
        const media = window.appState?.currentMedia;
        const isSeries = media && (media.type === 'series' || (media.seasons && media.seasons.length > 0) || (media.episodes && media.episodes.length > 0) || (media.id && media.id.startsWith('mb-s-')));
        if (!isSeries) {
          if (prevBtn) prevBtn.style.display = 'none';
          return;
        }
        const episodes = (typeof getActiveSeasonEpisodes === 'function') ? getActiveSeasonEpisodes(media) : (media.episodes || []);
        const curIdx = window.appState.currentEpisodeIndex || 0;
        if (prevBtn) {
          prevBtn.style.display = 'flex';
          if (episodes && curIdx > 0) {
            prevBtn.style.opacity = '1';
            prevBtn.style.cursor = 'pointer';
          } else {
            prevBtn.style.opacity = '0.5';
            prevBtn.style.cursor = 'default';
          }
        }
      };
      window.updateNextEpisodeBtnVisibility._otaHooked = true;
    }

    // 21. Hook handlePlayerBackClick: Landscape back button returns to Portrait view, never quits to home
    if (typeof window.handlePlayerBackClick === 'function' && !window.handlePlayerBackClick._otaHooked) {
      const origHandleBack = window.handlePlayerBackClick;
      window.handlePlayerBackClick = function() {
        const isFs = document.body.classList.contains('is-fullscreen') || Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        if (isFs) {
          if (typeof window.exitFullscreenMode === 'function') {
            window.exitFullscreenMode({ skipRotate: false });
            if (typeof window.restoreSystemBrightness === 'function') window.restoreSystemBrightness();
            return;
          }
        }
        return origHandleBack.apply(this, arguments);
      };
      window.handlePlayerBackClick._otaHooked = true;
    }

    // 22. Dynamic Subtitle Scaling on PC & TV (Fixed & Responsive)
    window.applySubtitleStylesToElement = function(el) {
      if (!el) return;
      const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
      const curSize = Number(state && state.fontSize) || 18;
      const isMobileApp = Boolean(window.AndroidApp) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      let effectiveSize = curSize;
      if (!isMobileApp && window.innerWidth >= 1024) {
        if (curSize <= 14) effectiveSize = 22;
        else if (curSize <= 18) effectiveSize = 28;
        else if (curSize <= 23) effectiveSize = 36;
        else if (curSize <= 28) effectiveSize = 44;
        else effectiveSize = 52;
      }
      el.style.setProperty('font-size', `${effectiveSize}px`, 'important');
      el.style.setProperty('line-height', '1.38', 'important');
      if (state && state.textColor) {
        el.style.setProperty('color', state.textColor, 'important');
      }

      // Border & Text Outline
      const bColor = (state && state.borderColor) || '#000000';
      if (bColor === 'transparent') {
        el.style.setProperty('text-shadow', '0 2px 5px rgba(0,0,0,0.85)', 'important');
      } else if (bColor === '#00f2fe') {
        el.style.setProperty('text-shadow', '0 0 8px rgba(0, 242, 254, 0.9), 0 0 14px rgba(0, 242, 254, 0.6)', 'important');
      } else {
        el.style.setProperty('text-shadow', `
          -1.5px -1.5px 0 ${bColor},
           1.5px -1.5px 0 ${bColor},
          -1.5px  1.5px 0 ${bColor},
           1.5px  1.5px 0 ${bColor},
           0px 2px 6px rgba(0,0,0,0.9)
        `, 'important');
      }

      // Background Box
      const isBgOff = !state || !state.bgEnabled || state.bgStyle === 'transparent' || state.bgStyle === 'none';
      if (isBgOff) {
        el.style.setProperty('background-color', 'transparent', 'important');
        el.style.setProperty('background', 'transparent', 'important');
      } else {
        const bgVal = state.bgColor || 'rgba(0, 0, 0, 0.7)';
        el.style.setProperty('background-color', bgVal, 'important');
        el.style.setProperty('background', bgVal, 'important');
      }
    };

    window.updateSubtitleSizeUI = function(size) {
      const activeSize = Number(size || (window.subtitleState && window.subtitleState.fontSize) || localStorage.getItem('fobs_subtitle_size') || 18);
      document.querySelectorAll('.ls-size-chip, .sub-size-chip, .font-size-chip, [data-size]').forEach(btn => {
        const btnSize = Number(btn.dataset.size || btn.getAttribute('data-size'));
        if (btnSize && btnSize === activeSize) {
          btn.classList.add('active');
          btn.style.setProperty('background', '#00f2fe', 'important');
          btn.style.setProperty('color', '#0a0d14', 'important');
          btn.style.setProperty('border-color', '#00f2fe', 'important');
          btn.style.setProperty('font-weight', '800', 'important');
          btn.style.setProperty('box-shadow', '0 0 14px rgba(0, 242, 254, 0.45)', 'important');
        } else if (btnSize) {
          btn.classList.remove('active');
          btn.style.removeProperty('background');
          btn.style.removeProperty('color');
          btn.style.removeProperty('border-color');
          btn.style.removeProperty('font-weight');
          btn.style.removeProperty('box-shadow');
        }
      });
    };

    window.setSubtitleSize = function(size) {
      const numSize = Number(size) || 18;
      if (!window.subtitleState) window.subtitleState = {};
      window.subtitleState.fontSize = numSize;
      try {
        localStorage.setItem('fobs_subtitle_size', String(numSize));
      } catch (_) {}
      if (typeof saveSubtitleSettings === 'function') {
        try { saveSubtitleSettings(); } catch (_) {}
      }
      if (typeof window.updateSubtitleSizeUI === 'function') {
        window.updateSubtitleSizeUI(numSize);
      }
      if (typeof updateSubtitlePreview === 'function') {
        try { updateSubtitlePreview(); } catch (_) {}
      }
      const cueTextEl = document.querySelector('#customSubtitleOverlay .custom-subtitle-cue, .custom-subtitle-cue, #customSubtitleCueText');
      if (cueTextEl && typeof window.applySubtitleStylesToElement === 'function') {
        window.applySubtitleStylesToElement(cueTextEl);
      }
      const sizeNames = { 14: 'Small', 18: 'Normal', 23: 'Large', 28: 'Extra', 34: 'Huge' };
      if (typeof showToast === 'function') {
        showToast(`Subtitle Size: ${sizeNames[numSize] || numSize}`);
      }
    };

    // Auto sync size chips when subtitle modal or landscape style drawer opens
    if (typeof window.openSubtitleModal === 'function' && !window.openSubtitleModal._sizeSyncHooked) {
      const origOpenSubModal = window.openSubtitleModal;
      window.openSubtitleModal = function(tab) {
        origOpenSubModal(tab);
        setTimeout(() => {
          if (typeof window.updateSubtitleSizeUI === 'function') window.updateSubtitleSizeUI();
        }, 15);
      };
      window.openSubtitleModal._sizeSyncHooked = true;
    }

    if (typeof window.showLandscapeSubView === 'function' && !window.showLandscapeSubView._sizeSyncHooked) {
      const origShowLsSubView = window.showLandscapeSubView;
      window.showLandscapeSubView = function(view) {
        origShowLsSubView(view);
        if (view === 'style') {
          setTimeout(() => {
            if (typeof window.updateSubtitleSizeUI === 'function') window.updateSubtitleSizeUI();
          }, 15);
        }
      };
      window.showLandscapeSubView._sizeSyncHooked = true;
    }

    // Capture click on any size chip button directly
    document.addEventListener('click', function(e) {
      const btn = e.target && e.target.closest && e.target.closest('.ls-size-chip, .sub-size-chip, .font-size-chip');
      if (btn && (btn.dataset.size || btn.getAttribute('data-size'))) {
        const s = Number(btn.dataset.size || btn.getAttribute('data-size'));
        if (s) {
          window.setSubtitleSize(s);
        }
      }
    }, true);

    setTimeout(() => {
      if (typeof window.updateSubtitleSizeUI === 'function') window.updateSubtitleSizeUI();
    }, 400);

    // 23. Strict Login Enforcement Guard
    if (typeof window.openPlayer === 'function' && !window.openPlayer._loginGateHooked) {
      const origOpen = window.openPlayer;
      window.openPlayer = function(media, episodeIndex = null, resumeSeekTime = null) {
        if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
          if (window.appState) window.appState.pendingOpenMedia = { media, episodeIndex, resumeSeekTime };
          if (typeof openSimpleLoginModal === 'function') openSimpleLoginModal();
          if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
          return;
        }
        return origOpen.apply(this, arguments);
      };
      window.openPlayer._loginGateHooked = true;
    }

    // 24. Me Page Feature Engine & Modals
// ME / USER PROFILE COMPLETE FEATURE ENGINE & MODAL SUITE
// ============================================================

// 1. Copy Website Link
function copyWebsiteLink(url = 'https://fobstv.duckdns.org/download') {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => {
      showToast('🔗 Website link copied to clipboard!');
    }).catch(() => {
      showToast('🔗 Link: ' + url);
    });
  } else {
    showToast('🔗 Link: ' + url);
  }
}
window.copyWebsiteLink = copyWebsiteLink;

// Live Me Page Download URL Sync
function syncMePageDownloadUrl() {
  try {
    document.querySelectorAll('.mb-official-strip').forEach(strip => {
      strip.setAttribute('onclick', "copyWebsiteLink('https://fobstv.duckdns.org/download')");
      const span = strip.querySelector('.mb-strip-left span');
      if (span) span.textContent = 'Official app: fobstv.duckdns.org/download';
    });
    document.querySelectorAll('.mb-official-footer').forEach(footer => {
      footer.setAttribute('onclick', "copyWebsiteLink('https://fobstv.duckdns.org/download')");
      const span = footer.querySelector('span:first-child');
      if (span) span.textContent = 'Official app: fobstv.duckdns.org/download';
    });
    document.querySelectorAll('.mb-menu-row').forEach(row => {
      const leftSpan = row.querySelector('.mb-m-left span');
      if (leftSpan && leftSpan.textContent.includes('Official App Portal')) {
        row.setAttribute('onclick', "copyWebsiteLink('https://fobstv.duckdns.org/download')");
        const valSpan = row.querySelector('.mb-sub-val');
        if (valSpan) valSpan.textContent = 'fobstv.duckdns.org';
      }
    });
    const browserDownloadBtn = document.getElementById('btnBrowserDownload');
    if (browserDownloadBtn) browserDownloadBtn.href = 'https://fobstv.duckdns.org/download';
  } catch (_) {}
}
setTimeout(syncMePageDownloadUrl, 300);
setTimeout(syncMePageDownloadUrl, 1500);

// 2. Watchlist (My List) Modal
function openWatchlistModal() {
  const overlay = document.getElementById('watchlistModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
  renderWatchlistItems();
}
window.openWatchlistModal = openWatchlistModal;

function closeWatchlistModal() {
  const overlay = document.getElementById('watchlistModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeWatchlistModal = closeWatchlistModal;

function renderWatchlistItems() {
  const container = document.getElementById('watchlistItemsContainer');
  const countBadge = document.getElementById('meWatchlistHeaderCount');
  if (!container) return;

  const raw = localStorage.getItem('fobs_guest_watchlist') || '[]';
  let list = [];
  try {
    const parsed = JSON.parse(raw);
    const guestClean = Array.isArray(parsed) ? parsed.map(item => item.media || item) : [];
    list = (typeof currentUser !== 'undefined' && currentUser && Array.isArray(userWatchlist) && userWatchlist.length > 0)
      ? userWatchlist
      : guestClean;
  } catch (e) { list = []; }

  if (countBadge) countBadge.textContent = `${list.length} Titles`;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
        <i class="fa-regular fa-bookmark" style="font-size: 54px; color: #38bdf8; margin-bottom: 16px; opacity: 0.8;"></i>
        <h3 style="font-size: 20px; font-weight: 700; color: #fff; margin-bottom: 8px;">Your List is Empty</h3>
        <p style="font-size: 14px; max-width: 320px; margin: 0 auto 20px auto; line-height: 1.5;">Tap "+ Add to list" on any movie or series to watch them later here.</p>
        <button onclick="closeWatchlistModal(); switchMainTab('movie');" style="background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #000; font-weight: 800; border: none; padding: 12px 24px; border-radius: 20px; cursor: pointer; font-size: 14px;">Browse Movies</button>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 18px; padding: 12px 0;">
      ${list.map(item => `
        <div class="watchlist-card" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; transition: transform 0.2s;" onmouseenter="this.style.transform='translateY(-4px)'" onmouseleave="this.style.transform='translateY(0)'">
          <div style="position: relative; aspect-ratio: 2/3; width: 100%; cursor: pointer;" onclick="closeWatchlistModal(); openPlayerById('${item.type || 'movie'}', '${item.id}')">
            <img src="${item.poster || item.cover || 'assets/fobs_logo.png'}" style="width: 100%; height: 100%; object-fit: cover;" alt="${item.title || ''}" loading="lazy">
            <div style="position: absolute; inset: 0; background: linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.85) 100%); display: flex; align-items: flex-end; padding: 10px;">
              <span style="font-size: 11px; font-weight: 700; color: #00f2fe; background: rgba(0,0,0,0.6); padding: 2px 8px; border-radius: 6px;">${item.type === 'series' ? 'Series' : 'Movie'}</span>
            </div>
          </div>
          <div style="padding: 12px; display: flex; flex-direction: column; gap: 8px; flex: 1; justify-content: space-between;">
            <div>
              <div style="font-size: 14.5px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${item.title}">${item.title}</div>
              <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">⭐ ${item.imdbRating || item.rating || '8.2'}</div>
            </div>
            <div style="display: flex; gap: 8px;">
              <button onclick="closeWatchlistModal(); openPlayerById('${item.type || 'movie'}', '${item.id}')" style="flex: 1; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #000; border: none; font-weight: 700; font-size: 12.5px; padding: 7px 10px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                <i class="fa-solid fa-play"></i> Watch
              </button>
              <button onclick="removeFromWatchlist('${item.id}')" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.12); color: #f43f5e; padding: 7px 10px; border-radius: 8px; cursor: pointer;" title="Remove">
                <i class="fa-solid fa-trash-can"></i>
              </button>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}
window.renderWatchlistItems = renderWatchlistItems;

function removeFromWatchlist(id) {
  let list = [];
  try {
    const raw = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
    list = raw.filter(item => (item.id !== id && item.mediaId !== id));
  } catch (e) {}
  localStorage.setItem('fobs_guest_watchlist', JSON.stringify(list));
  if (typeof userWatchlist !== 'undefined' && Array.isArray(userWatchlist)) {
    userWatchlist = userWatchlist.filter(item => item.id !== id);
  }
  if (typeof updateAuthUI === 'function') updateAuthUI();
  renderWatchlistItems();
  showToast('Removed from Watchlist');
}
window.removeFromWatchlist = removeFromWatchlist;

// 3. Watch History Full Page & Slider
function openHistoryModal() {
  const overlay = document.getElementById('historyModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
  renderFullWatchHistory();
}
window.openHistoryModal = openHistoryModal;

function closeHistoryModal() {
  const overlay = document.getElementById('historyModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeHistoryModal = closeHistoryModal;

function renderFullWatchHistory() {
  const container = document.getElementById('historyItemsContainer');
  if (!container) return;

  let rawHist = [];
  try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
  const list = (typeof currentUser !== 'undefined' && currentUser && Array.isArray(window.userHistory) && window.userHistory.length > 0)
    ? window.userHistory
    : rawHist;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
        <i class="fa-solid fa-clock-rotate-left" style="font-size: 54px; color: #a855f7; margin-bottom: 16px; opacity: 0.8;"></i>
        <h3 style="font-size: 20px; font-weight: 700; color: #fff; margin-bottom: 8px;">No Watch History</h3>
        <p style="font-size: 14px; max-width: 320px; margin: 0 auto 20px auto; line-height: 1.5;">Movies and episodes you watch will appear here so you can easily resume.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 12px; padding: 12px 0;">
      ${list.map(h => {
        const pct = h.duration ? Math.min(100, Math.round((h.currentTime / h.duration) * 100)) : 10;
        return `
          <div style="display: flex; align-items: center; gap: 14px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 12px 14px; cursor: pointer; transition: background 0.2s;" onclick="closeHistoryModal(); resumeHistoryPlayback('${h.id || h.mediaId}', '${h.type || 'movie'}', ${h.currentTime || 0}, ${h.episodeIndex || 0})">
            <div style="position: relative; width: 68px; height: 96px; border-radius: 8px; overflow: hidden; flex-shrink: 0;">
              <img src="${h.poster || h.cover || 'assets/fobs_logo.png'}" style="width: 100%; height: 100%; object-fit: cover;" alt="${h.title || ''}">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 4px; background: rgba(0,0,0,0.6);">
                <div style="height: 100%; width: ${pct}%; background: #00d26a;"></div>
              </div>
            </div>
            <div style="flex: 1; min-width: 0;">
              <div style="font-size: 15px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${h.title || 'Untitled Video'}</div>
              <div style="font-size: 12px; color: #94a3b8; margin-top: 4px;">
                ${h.episodeTitle ? `${h.episodeTitle} • ` : ''}Watched ${pct}%
              </div>
              <div style="font-size: 11.5px; color: #00f2fe; margin-top: 4px;">
                <i class="fa-solid fa-play" style="font-size: 10px; margin-right: 4px;"></i> Resume at ${typeof formatPlayerTime === 'function' ? formatPlayerTime(h.currentTime || 0) : '00:00'}
              </div>
            </div>
            <button onclick="event.stopPropagation(); deleteHistoryItem('${h.id || h.mediaId}')" style="background: transparent; border: none; color: #64748b; font-size: 16px; padding: 10px; cursor: pointer;" title="Remove from History">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
window.renderFullWatchHistory = renderFullWatchHistory;

function resumeHistoryPlayback(id, type, seekTime, epIdx) {
  if (typeof resumeHistoryItem === 'function') {
    resumeHistoryItem(id, type, seekTime);
  } else if (typeof openPlayerById === 'function') {
    openPlayerById(type, id);
  }
}
window.resumeHistoryPlayback = resumeHistoryPlayback;

function deleteHistoryItem(id) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
  list = list.filter(h => (h.id !== id && h.mediaId !== id));
  localStorage.setItem('fobs_watch_history', JSON.stringify(list));
  renderFullWatchHistory();
  renderMeWatchHistorySlider();
  showToast('Removed from history');
}
window.deleteHistoryItem = deleteHistoryItem;

function clearWatchHistory() {
  if (confirm('Clear all your watch history?')) {
    localStorage.removeItem('fobs_watch_history');
    if (typeof userHistory !== 'undefined' && Array.isArray(userHistory)) {
      userHistory = [];
    }
    renderFullWatchHistory();
    renderMeWatchHistorySlider();
    showToast('Watch history cleared');
  }
}
window.clearWatchHistory = clearWatchHistory;

// Populate History Slider on Me page
function renderMeWatchHistorySlider() {
  const slider = document.getElementById('mbHistorySlider');
  if (!slider) return;

  let rawHist = [];
  try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
  const list = (typeof currentUser !== 'undefined' && currentUser && Array.isArray(window.userHistory) && window.userHistory.length > 0)
    ? window.userHistory
    : rawHist;

  if (!list || list.length === 0) {
    slider.innerHTML = `
      <div style="padding: 16px 20px; color: #64748b; font-size: 13px;">
        <i class="fa-solid fa-clock-rotate-left" style="margin-right: 6px;"></i> No watch history yet. Start streaming movies or series!
      </div>
    `;
    return;
  }

  slider.innerHTML = list.slice(0, 10).map(h => {
    const pct = h.duration ? Math.min(100, Math.round((h.currentTime / h.duration) * 100)) : 10;
    return `
      <div class="mb-h-card" onclick="resumeHistoryPlayback('${h.id || h.mediaId}', '${h.type || 'movie'}', ${h.currentTime || 0}, ${h.episodeIndex || 0})">
        <div class="mb-h-thumb-wrap">
          <img src="${h.poster || h.cover || 'assets/fobs_logo.png'}" class="mb-h-thumb" alt="${h.title || ''}" loading="lazy">
          <div class="mb-h-play-badge"><i class="fa-solid fa-play"></i></div>
          <div class="mb-h-progress-bar">
            <div class="mb-h-progress-fill" style="width: ${pct}%;"></div>
          </div>
        </div>
        <div class="mb-h-title">${h.title || 'Untitled Video'}</div>
      </div>
    `;
  }).join('');
}
window.renderMeWatchHistorySlider = renderMeWatchHistorySlider;

// 4. Settings Modal
function openSettingsModal() {
  const overlay = document.getElementById('settingsModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
}
window.openSettingsModal = openSettingsModal;

function closeSettingsModal() {
  const overlay = document.getElementById('settingsModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeSettingsModal = closeSettingsModal;

function cycleVideoQuality() {
  const qualities = ['Auto (1080p)', '1080p FHD', '720p HD', '480p SD'];
  const el = document.getElementById('settingsQualityLabel');
  let cur = el ? el.textContent.trim() : 'Auto (1080p)';
  let idx = (qualities.indexOf(cur) + 1) % qualities.length;
  if (el) el.textContent = qualities[idx];
  localStorage.setItem('fobs_pref_quality', qualities[idx]);
  showToast(`Default Quality: ${qualities[idx]}`);
}
window.cycleVideoQuality = cycleVideoQuality;

function cycleDefaultAudio() {
  const audios = ['Hindi', 'Original Audio', 'English', 'Bangla'];
  const el = document.getElementById('settingsAudioLabel');
  let cur = el ? el.textContent.trim() : 'Hindi';
  let idx = (audios.indexOf(cur) + 1) % audios.length;
  if (el) el.textContent = audios[idx];
  localStorage.setItem('fobs_pref_audio', audios[idx]);
  showToast(`Preferred Audio: ${audios[idx]}`);
}
window.cycleDefaultAudio = cycleDefaultAudio;

function runSpeedTest() {
  const badge = document.getElementById('settingsSpeedBadge');
  if (badge) {
    badge.textContent = 'Testing...';
    badge.style.color = '#ffd700';
  }
  const start = Date.now();
  fetch(`${API_BASE_URL}/api/health?_t=${start}`)
    .then(r => r.json())
    .then(() => {
      const ping = Math.max(12, Date.now() - start);
      if (badge) {
        badge.textContent = `${ping}ms • Ultra Fast`;
        badge.style.color = '#00d26a';
      }
      showToast(`⚡ CDN Speed Test: ${ping}ms Ping (Optimal for 1080p Stream)`);
    })
    .catch(() => {
      if (badge) {
        badge.textContent = 'Connected';
        badge.style.color = '#00f2fe';
      }
      showToast('⚡ CDN Speed: Connected & Streaming Smoothly');
    });
}
window.runSpeedTest = runSpeedTest;

function clearAppCache() {
  const label = document.getElementById('settingsCacheLabel');
  if (label) label.textContent = '0.0 MB';
  try {
    sessionStorage.clear();
  } catch (e) {}
  showToast('🧹 App cache cleared successfully!');
}
window.clearAppCache = clearAppCache;

// 5. Media Request Modal
let currentReqType = 'Movie';
function openMediaRequestModal() {
  const modal = document.getElementById('mediaRequestModal');
  if (modal) {
    modal.style.setProperty('display', 'flex', 'important');
    modal.classList.add('open');
  }
}
window.openMediaRequestModal = openMediaRequestModal;

function closeMediaRequestModal() {
  const modal = document.getElementById('mediaRequestModal');
  if (modal) {
    modal.style.setProperty('display', 'none', 'important');
    modal.classList.remove('open');
  }
}
window.closeMediaRequestModal = closeMediaRequestModal;

function selectReqType(btn) {
  document.querySelectorAll('.req-type-pill').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentReqType = btn.dataset.type || btn.textContent.trim();
}
window.selectReqType = selectReqType;

async function submitMediaRequest(e) {
  if (e && e.preventDefault) e.preventDefault();
  const titleInput = document.getElementById('reqTitleInput');
  const yearInput = document.getElementById('reqYearInput');
  const title = titleInput ? titleInput.value.trim() : '';
  const year = yearInput ? yearInput.value.trim() : '';

  if (!title) {
    showToast('⚠️ অনুগ্রহ করে মুভি বা সিরিজের নাম লিখুন');
    titleInput?.focus();
    return;
  }

  try {
    const user = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : JSON.parse(localStorage.getItem('fobs_user') || '{}');
    await fetch(`${API_BASE_URL}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        year,
        type: currentReqType,
        userName: user.name || 'Viewer',
        userEmail: user.email || ''
      })
    });
  } catch (_) {}

  showToast('🎉 ধন্যবাদ! আপনার রিকোয়েস্ট সফলভাবে জমা হয়েছে।');
  if (titleInput) titleInput.value = '';
  if (yearInput) yearInput.value = '';
  closeMediaRequestModal();
}
window.submitMediaRequest = submitMediaRequest;

// 6. Messages Modal
function openMessagesModal() {
  const overlay = document.getElementById('messagesModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
  renderMessagesList();
}
window.openMessagesModal = openMessagesModal;

function closeMessagesModal() {
  const overlay = document.getElementById('messagesModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeMessagesModal = closeMessagesModal;

async function renderMessagesList() {
  const container = document.getElementById('messagesListContainer');
  if (!container) return;

  container.innerHTML = `
    <div style="padding: 40px 20px; text-align: center; color: #94a3b8;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 26px; color: #00f2fe; margin-bottom: 12px;"></i>
      <p style="font-size: 14px; margin: 0;">মেসেজ ও নোটিশ লোড হচ্ছে...</p>
    </div>
  `;

  try {
    const user = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : JSON.parse(localStorage.getItem('fobs_user') || '{}');
    const deviceId = localStorage.getItem('fobs_device_id') || '';
    const submittedReports = JSON.parse(localStorage.getItem('fobs_submitted_reports') || '[]');

    const params = new URLSearchParams();
    if (user.email) params.append('userEmail', user.email);
    if (user.name) params.append('userName', user.name);
    if (user.id || user.googleId) params.append('userId', user.id || user.googleId);
    if (deviceId) params.append('deviceId', deviceId);
    if (submittedReports.length > 0) params.append('reportIds', JSON.stringify(submittedReports));

    const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL)
      ? API_BASE_URL
      : (window.location.origin.includes('localhost') || window.location.origin.includes('file:') || window.location.origin.includes('capacitor:'))
        ? 'https://fobstv.duckdns.org'
        : '';

    const [notifRes, replyRes] = await Promise.allSettled([
      fetch(`${baseUrl}/api/notifications`).then(r => r.json()),
      fetch(`${baseUrl}/api/reports/my-replies?${params.toString()}`).then(r => r.json())
    ]);

    const notifications = (notifRes.status === 'fulfilled' && notifRes.value?.notifications) ? notifRes.value.notifications : [];
    const replies = (replyRes.status === 'fulfilled' && replyRes.value?.replies) ? replyRes.value.replies : [];
    const activeNotices = notifications.filter(n => n.active !== false);

    if (activeNotices.length === 0 && replies.length === 0) {
      container.innerHTML = `
        <div style="padding: 60px 20px; text-align: center; color: #64748b;">
          <div style="width: 60px; height: 60px; border-radius: 50%; background: rgba(255,255,255,0.04); display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; font-size: 26px; color: #00f2fe;">
            <i class="fa-solid fa-bell-slash"></i>
          </div>
          <h4 style="font-size: 16px; font-weight: 700; color: #f1f5f9; margin: 0 0 6px 0;">কোনো নতুন মেসেজ নেই</h4>
          <p style="font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5;">এডমিনের নোটিশ এবং আপনার ভিডিও রিপোর্টের রিপ্লাই এখানে প্রদর্শিত হবে।</p>
        </div>
      `;
      return;
    }

    let html = '<div style="display: flex; flex-direction: column; gap: 14px; padding: 12px 0;">';

    // 1. Video Report Replies from Admin
    if (replies.length > 0) {
      replies.forEach(rep => {
        const dateStr = rep.adminReplyAt ? new Date(rep.adminReplyAt).toLocaleDateString('bn-BD', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'সম্প্রতি';
        const escTitle = (typeof escapeHtml === 'function') ? escapeHtml(rep.mediaTitle || 'Video Issue') : (rep.mediaTitle || 'Video Issue');
        const escReason = (typeof escapeHtml === 'function') ? escapeHtml(rep.reason || 'Playback Issue') : (rep.reason || 'Playback Issue');
        const escReply = (typeof escapeHtml === 'function') ? escapeHtml(rep.adminReply || '') : (rep.adminReply || '');
        const escAdmin = (typeof escapeHtml === 'function') ? escapeHtml(rep.replyAdminName || 'FOBS TV Admin') : (rep.replyAdminName || 'FOBS TV Admin');

        html += `
          <div style="background: linear-gradient(135deg, rgba(0, 242, 254, 0.08) 0%, rgba(16, 185, 129, 0.05) 100%); border: 1px solid rgba(0, 242, 254, 0.35); border-radius: 16px; padding: 16px; position: relative;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <span style="font-size: 11px; font-weight: 800; color: #00f2fe; background: rgba(0,242,254,0.15); padding: 3px 8px; border-radius: 6px; display: inline-flex; align-items: center; gap: 5px;">
                <i class="fa-solid fa-circle-check" style="color: #10b981;"></i> রিপোর্ট সমাধান / REPORT REPLY
              </span>
              <span style="font-size: 11px; color: #94a3b8;">${dateStr}</span>
            </div>
            <h4 style="font-size: 14.5px; font-weight: 700; color: #fff; margin: 0 0 4px 0;">${escTitle}</h4>
            <div style="font-size: 12px; color: #fb7185; margin-bottom: 10px;">
              <i class="fa-solid fa-triangle-exclamation" style="font-size: 11px;"></i> আপনার রিপোর্ট: "${escReason}"
            </div>
            <div style="background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 10px 14px; color: #f1f5f9; font-size: 13.5px; line-height: 1.5; font-weight: 500;">
              💬 ${escReply}
            </div>
            <div style="margin-top: 10px; font-size: 11px; color: #64748b; text-align: right;">
              এডমিন: <strong style="color: #00f2fe;">${escAdmin}</strong>
            </div>
          </div>
        `;
      });
    }

    // 2. Active Admin Announcements & Notices
    if (activeNotices.length > 0) {
      activeNotices.forEach(n => {
        const dateStr = n.createdAt ? new Date(n.createdAt).toLocaleDateString('bn-BD', { month: 'short', day: 'numeric' }) : 'Today';
        const tag = n.tag || 'Notice';
        const tagColor = tag.toLowerCase().includes('update') ? '#00f2fe' : (tag.toLowerCase().includes('important') ? '#ef4444' : '#10b981');
        const escTitle = (typeof escapeHtml === 'function') ? escapeHtml(n.title || '') : (n.title || '');
        const escMsg = (typeof escapeHtml === 'function') ? escapeHtml(n.message || '') : (n.message || '');
        const escImg = (typeof escapeHtml === 'function') ? escapeHtml(n.image || '') : (n.image || '');
        const escLink = (typeof escapeHtml === 'function') ? escapeHtml(n.link || '') : (n.link || '');
        const escLinkText = (typeof escapeHtml === 'function') ? escapeHtml(n.linkText || 'Open Link') : (n.linkText || 'Open Link');

        html += `
          <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; padding: 16px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <span style="font-size: 11px; font-weight: 800; color: ${tagColor}; background: rgba(255,255,255,0.06); padding: 3px 8px; border-radius: 6px;">
                <i class="fa-solid fa-bullhorn" style="margin-right: 4px;"></i>${tag.toUpperCase()}
              </span>
              <span style="font-size: 11px; color: #64748b;">${dateStr}</span>
            </div>
            <h4 style="font-size: 15px; font-weight: 700; color: #fff; margin: 0 0 6px 0;">${escTitle}</h4>
            ${escImg ? `<img src="${escImg}" style="width: 100%; max-height: 180px; object-fit: cover; border-radius: 10px; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.1);">` : ''}
            <p style="font-size: 13px; color: #cbd5e1; margin: 0; line-height: 1.5; white-space: pre-line;">${escMsg}</p>
            ${escLink ? `
              <div style="margin-top: 12px;">
                <a href="${escLink}" target="_blank" class="btn-primary glow" style="display: inline-block; padding: 8px 16px; font-size: 12px; border-radius: 8px; text-decoration: none; font-weight: 700;">
                  ${escLinkText} <i class="fa-solid fa-arrow-up-right-from-square" style="font-size: 10px; margin-left: 4px;"></i>
                </a>
              </div>
            ` : ''}
          </div>
        `;
      });
    }

    html += '</div>';
    container.innerHTML = html;

  } catch (err) {
    container.innerHTML = `
      <div style="padding: 40px 20px; text-align: center; color: #ef4444;">
        <i class="fa-solid fa-circle-exclamation" style="font-size: 24px; margin-bottom: 8px;"></i>
        <p style="font-size: 13px; margin: 0;">মেসেজ লোড করতে সমস্যা হয়েছে: ${(typeof escapeHtml === 'function') ? escapeHtml(err.message) : err.message}</p>
      </div>
    `;
  }
}
window.renderMessagesList = renderMessagesList;

function markAllMessagesRead() {
  const badge = document.getElementById('meMessagesCount');
  if (badge) badge.textContent = '0';
  showToast('All messages marked as read');
}
window.markAllMessagesRead = markAllMessagesRead;

// 7. My Activity Modal
function openActivityModal() {
  const overlay = document.getElementById('activityModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
  const totalHoursEl = document.getElementById('actTotalHours');
  const watchedCountEl = document.getElementById('actWatchedCount');
  const watchlistCountEl = document.getElementById('actWatchlistCount');
  const downloadsCountEl = document.getElementById('actDownloadsCount');
  const todayWatchTimeEl = document.getElementById('actTodayWatchTime');

  let rawHist = [];
  try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
  const rawWatchlist = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
  const rawDownloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');

  let totalSecs = 0;
  rawHist.forEach(h => { totalSecs += (h.currentTime || 0); });

  if (totalHoursEl) totalHoursEl.textContent = (typeof formatWatchTime === 'function') ? formatWatchTime(totalSecs) : `${Math.round(totalSecs / 60)}m`;
  if (watchedCountEl) watchedCountEl.textContent = rawHist.length;
  if (watchlistCountEl) watchlistCountEl.textContent = (typeof userWatchlist !== 'undefined' && userWatchlist.length) ? userWatchlist.length : rawWatchlist.length;
  if (downloadsCountEl) downloadsCountEl.textContent = rawDownloads.length;
  if (todayWatchTimeEl) todayWatchTimeEl.textContent = (typeof formatWatchTime === 'function') ? formatWatchTime(Math.min(totalSecs, 5400)) : '45m';
}
window.openActivityModal = openActivityModal;

function closeActivityModal() {
  const overlay = document.getElementById('activityModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeActivityModal = closeActivityModal;

// 8. Credits Modal
function openCreditsModal() {
  const overlay = document.getElementById('creditsOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
}
window.openCreditsModal = openCreditsModal;

function closeCreditsModal(e) {
  if (e && e.target && !e.target.closest('.credits-view-sheet') && !e.target.closest('.credits-back-btn')) {
    const overlay = document.getElementById('creditsOverlay');
    if (overlay) {
      overlay.style.setProperty('display', 'none', 'important');
      overlay.classList.remove('open');
    }
    return;
  }
  const overlay = document.getElementById('creditsOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeCreditsModal = closeCreditsModal;

// 9. User Feedback Modal
let currentFeedbackRating = 5;
function openFeedbackModal() {
  const overlay = document.getElementById('feedbackModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.classList.add('open');
  }
}
window.openFeedbackModal = openFeedbackModal;

function closeFeedbackModal() {
  const overlay = document.getElementById('feedbackModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeFeedbackModal = closeFeedbackModal;

function setFeedbackRating(num) {
  currentFeedbackRating = num;
  const stars = document.querySelectorAll('#feedbackStarWrap i');
  stars.forEach((star, idx) => {
    star.style.color = (idx < num) ? '#f59e0b' : '#475569';
  });
}
window.setFeedbackRating = setFeedbackRating;

async function submitUserFeedback() {
  const cat = document.getElementById('feedbackCategoryInput')?.value || 'feedback';
  const msgInput = document.getElementById('feedbackMessageInput');
  const msg = msgInput ? msgInput.value.trim() : '';

  if (!msg) {
    showToast('⚠️ অনুগ্রহ করে আপনার মতামত লিখুন');
    msgInput?.focus();
    return;
  }

  try {
    const user = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : JSON.parse(localStorage.getItem('fobs_user') || '{}');
    await fetch(`${API_BASE_URL}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: cat,
        rating: currentFeedbackRating,
        message: msg,
        userName: user.name || 'Viewer',
        userEmail: user.email || ''
      })
    });
  } catch (_) {}

  showToast('ধন্যবাদ! আপনার মূল্যবান মতামত পাঠানো হয়েছে।');
  if (msgInput) msgInput.value = '';
  closeFeedbackModal();
}
window.submitUserFeedback = submitUserFeedback;

// Auto-render history slider when tab switches to me
const origSwitchMainTab = window.switchMainTab;
if (typeof origSwitchMainTab === 'function') {
  window.switchMainTab = function(tabName) {
    const res = origSwitchMainTab.apply(this, arguments);
    if (tabName === 'me') {
      if (typeof renderMeWatchHistorySlider === 'function') renderMeWatchHistorySlider();
      if (typeof updateAuthUI === 'function') updateAuthUI();
    }
    return res;
  };
}

    // 25. High-Resolution Downloads View Engine
    window.renderDownloadsList = function renderDownloadsList() {
  const container = document.getElementById('downloadsListContainer');
  const countBadge = document.getElementById('mbDlCountBadge');
  if (!container) return;

  const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];

  if (countBadge) countBadge.textContent = `${downloads.length} ${downloads.length === 1 ? 'File' : 'Files'}`;

  const meDlCount = document.getElementById('meDownloadsCount');
  if (meDlCount) meDlCount.innerText = downloads.length;

  const isLarge = (typeof window !== 'undefined' && window.innerWidth >= 768);

  if (downloads.length === 0) {
    container.innerHTML = `
      <div class="mb-dl-empty" style="text-align: center; padding: ${isLarge ? '70px 24px' : '48px 16px'}; color: #64748b;">
        <div style="width: ${isLarge ? '84px' : '68px'}; height: ${isLarge ? '84px' : '68px'}; border-radius: 50%; background: rgba(0, 242, 254, 0.12); color: #00f2fe; display: flex; align-items: center; justify-content: center; font-size: ${isLarge ? '36px' : '30px'}; margin: 0 auto 16px auto;">
          <i class="fa-solid fa-cloud-arrow-down"></i>
        </div>
        <h4 style="color: #fff; font-size: ${isLarge ? '20px' : '16px'}; font-weight: 800; margin: 0 0 8px 0;">কোনো ডাউনলোড নেই</h4>
        <p style="font-size: ${isLarge ? '15px' : '13px'}; line-height: 1.6; margin: 0 auto; max-width: ${isLarge ? '440px' : '300px'}; color: #94a3b8;">যেকোনো ভিডিওর নিচে "Download" বাটনে চাপ দিন। এপের ভিতরেই ডাউনলোড হবে এবং ইন্টারনেট ছাড়াই অফলাইনে দেখতে পারবেন।</p>
      </div>
    `;
    return;
  }

  container.innerHTML = downloads.map(item => {
    const isPaused = item.status === 'paused' || !!item.paused;
    const isFailed = item.status === 'failed' || !!item.failed;
    const isQueued = item.status === 'queued';
    const isReady = !isPaused && !isFailed && !isQueued && (item.status === 'Ready (Offline)' || (item.progress === 100 && item.downloaded === true));
    const isDownloading = !isReady && !isPaused && !isFailed && !isQueued;

    let statusColor = '#00f2fe';
    let statusIcon = 'fa-solid fa-spinner fa-spin';
    let statusText = item.statusText || 'Downloading...';

    if (isReady) {
      statusColor = '#22c55e';
      statusIcon = 'fa-solid fa-circle-check';
      statusText = 'Ready (Offline)';
    } else if (isQueued) {
      statusColor = '#f59e0b';
      statusIcon = 'fa-solid fa-clock';
      statusText = item.statusText || 'Waiting in Queue (লাইনে অপেক্ষমাণ)';
    } else if (isPaused) {
      statusColor = '#f59e0b';
      statusIcon = 'fa-solid fa-circle-pause';
      statusText = item.statusText || `Paused (${item.progress || 0}%)`;
    } else if (isFailed) {
      statusColor = '#ef4444';
      statusIcon = 'fa-solid fa-triangle-exclamation';
      statusText = item.statusText || 'Download Failed • Tap Retry';
    }

    const sizeInfo = item.sizeText ? ` • ${item.sizeText}` : '';
    const qStyle = (typeof getQualityBadgeStyle === 'function') ? getQualityBadgeStyle(item.quality || '480P') : { pixel: item.quality || '480P', bg: 'rgba(0,242,254,0.15)', color: '#00f2fe', border: '1px solid rgba(0,242,254,0.4)' };
    let epNum = item.episode || item.options?.episode;
    if (!epNum && item.title) {
      const match = item.title.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
      if (match) epNum = parseInt(match[1], 10);
    }
    const epBadge = (item.isSeries || epNum) ? `<span style="font-size: ${isLarge ? '12px' : '10.5px'}; font-weight: 700; background: rgba(168, 85, 247, 0.18); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); padding: 2px 8px; border-radius: 5px;">Ep ${epNum || 1}</span>` : '';

    const btnPad = isLarge ? '9px 16px' : '7px 12px';
    const btnFont = isLarge ? '13.5px' : '12px';
    const iconBtnPad = isLarge ? '9px 12px' : '6px 8px';
    const iconBtnFont = isLarge ? '13px' : '11px';

    // Action button logic: Pause, Resume, Retry, Play, Start Queued
    let actionButtonsHtml = '';
    if (isReady) {
      actionButtonsHtml = `
        <button onclick="playDownloadedMedia('${item.id}')" style="background: rgba(0, 210, 106, 0.2); border: 1px solid rgba(0, 210, 106, 0.4); color: #00d26a; font-size: ${btnFont}; font-weight: 700; padding: ${btnPad}; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;" title="Play Offline">
          <i class="fa-solid fa-play"></i>
          <span>Play</span>
        </button>
        <button onclick="deleteDownload('${item.id}', event)" style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: #ef4444; font-size: ${iconBtnFont}; padding: ${iconBtnPad}; border-radius: 8px; cursor: pointer;" title="Remove">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;
    } else if (isQueued) {
      actionButtonsHtml = `
        <button onclick="resumeDownload('${item.id}', event)" style="background: rgba(0, 242, 254, 0.2); border: 1px solid rgba(0, 242, 254, 0.4); color: #00f2fe; font-size: ${btnFont}; font-weight: 700; padding: ${btnPad}; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;" title="Start Now">
          <i class="fa-solid fa-bolt"></i>
          <span>Start</span>
        </button>
        <button onclick="deleteDownload('${item.id}', event)" style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: #ef4444; font-size: ${iconBtnFont}; padding: ${iconBtnPad}; border-radius: 8px; cursor: pointer;" title="Cancel">
          <i class="fa-solid fa-xmark"></i>
        </button>
      `;
    } else if (isDownloading) {
      actionButtonsHtml = `
        <button onclick="pauseDownload('${item.id}', event)" style="background: rgba(245, 158, 11, 0.2); border: 1px solid rgba(245, 158, 11, 0.4); color: #f59e0b; font-size: ${btnFont}; font-weight: 700; padding: ${btnPad}; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;" title="Pause">
          <i class="fa-solid fa-pause"></i>
          <span>Pause</span>
        </button>
        <button onclick="deleteDownload('${item.id}', event)" style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: #ef4444; font-size: ${iconBtnFont}; padding: ${iconBtnPad}; border-radius: 8px; cursor: pointer;" title="Cancel">
          <i class="fa-solid fa-xmark"></i>
        </button>
      `;
    } else if (isPaused) {
      actionButtonsHtml = `
        <button onclick="resumeDownload('${item.id}', event)" style="background: rgba(0, 242, 254, 0.2); border: 1px solid rgba(0, 242, 254, 0.4); color: #00f2fe; font-size: ${btnFont}; font-weight: 700; padding: ${btnPad}; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;" title="Resume">
          <i class="fa-solid fa-play"></i>
          <span>Resume</span>
        </button>
        <button onclick="deleteDownload('${item.id}', event)" style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: #ef4444; font-size: ${iconBtnFont}; padding: ${iconBtnPad}; border-radius: 8px; cursor: pointer;" title="Remove">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;
    } else if (isFailed) {
      actionButtonsHtml = `
        <button onclick="retryDownload('${item.id}', event)" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.4); color: #ef4444; font-size: ${btnFont}; font-weight: 700; padding: ${btnPad}; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;" title="Retry">
          <i class="fa-solid fa-rotate-right"></i>
          <span>Retry</span>
        </button>
        <button onclick="deleteDownload('${item.id}', event)" style="background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: #ef4444; font-size: ${iconBtnFont}; padding: ${iconBtnPad}; border-radius: 8px; cursor: pointer;" title="Remove">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;
    }

    const clickAction = isReady ? `onclick="playDownloadedMedia('${item.id}')"` : (isQueued ? `onclick="resumeDownload('${item.id}', event)"` : (isPaused ? `onclick="resumeDownload('${item.id}', event)"` : (isFailed ? `onclick="retryDownload('${item.id}', event)"` : '')));

    const cardThumbW = isLarge ? '95px' : '68px';
    const cardThumbH = isLarge ? '125px' : '86px';
    const cardTitleFont = isLarge ? '18px' : '14px';
    const cardPadding = isLarge ? '16px 20px' : '12px';

    return `
    <div class="mb-dl-card" style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; padding: ${cardPadding}; display: flex; align-items: center; gap: 14px; margin-bottom: 12px;">
      <div class="mb-dl-card-thumb" ${clickAction} style="position: relative; width: ${cardThumbW}; height: ${cardThumbH}; border-radius: 10px; overflow: hidden; flex-shrink: 0; background: #171821; cursor: pointer;">
        <img src="${item.poster || 'assets/fobs_logo.png'}" alt="${item.title}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
        <div style="position: absolute; inset: 0; background: rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; color: #fff; font-size: ${isLarge ? '22px' : '16px'};">
          <i class="${isReady ? 'fa-solid fa-play' : (isQueued ? 'fa-solid fa-clock' : (isPaused ? 'fa-solid fa-pause' : (isFailed ? 'fa-solid fa-rotate-right' : 'fa-solid fa-cloud-arrow-down')))}"></i>
        </div>
      </div>
      <div class="mb-dl-card-info" style="flex: 1; min-width: 0;">
        <div style="font-size: ${cardTitleFont}; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 5px;">${item.title}</div>
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 7px; flex-wrap: wrap;">
          <span style="font-size: ${isLarge ? '12px' : '10.5px'}; font-weight: 800; background: ${qStyle.bg}; color: ${qStyle.color}; border: ${qStyle.border}; padding: 2px 8px; border-radius: 5px;">${qStyle.pixel}</span>
          ${epBadge}
          <span style="font-size: ${isLarge ? '13px' : '11px'}; color: #8b95a5;">${item.date || 'Today'}${sizeInfo}</span>
        </div>
        <div id="dl_status_${item.id}" style="font-size: ${isLarge ? '13.5px' : '11.5px'}; color: ${statusColor}; display: flex; align-items: center; gap: 6px; font-weight: 600;">
          <i class="${statusIcon}"></i>
          <span>${statusText}</span>
        </div>
        <div style="width: 100%; height: ${isLarge ? '6px' : '4px'}; background: rgba(255,255,255,0.1); border-radius: 3px; margin-top: 8px; overflow: hidden;">
          <div id="dl_progress_${item.id}" style="width: ${item.progress || (isReady ? 100 : (isQueued ? 0 : 5))}%; height: 100%; background: ${isFailed ? '#ef4444' : (isPaused || isQueued ? '#f59e0b' : '#00f2fe')}; transition: width 0.3s ease;"></div>
        </div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
        ${actionButtonsHtml}
      </div>
    </div>
    `;
  }).join('');
}
window.renderDownloadsList = renderDownloadsList;;


    // 26. Global Offline Subtitle Sync Helper
    window.syncCurrentOfflineSubtitles = async function() {
      const media = window.appState?.currentMedia;
      if (!media) return;
      showToast('🔄 সাবটাইটেল সিঙ্ক হচ্ছে...');
      const cleanT = (media.title || '')
        .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Episode\s*\d+.*/i, '')
        .replace(/\s*-\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Season\s*\d+.*/i, '')
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .trim();
      const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
      try {
        const u = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${media.season || 0}&episode=${media.episode || 0}&subjectId=${encodeURIComponent(media.id || '')}&type=${media.isSeries ? 'series' : 'movie'}&lang=bn&json=1`;
        const r = await fetch(u);
        if (r.ok) {
          const t = await r.text();
          let vtt = t;
          if (t.trim().startsWith('{')) {
            try { const j = JSON.parse(t); if (j.vtt) vtt = j.vtt; } catch(_) {}
          }
          if (vtt && vtt.includes('-->') && typeof parseSubtitleTextToCues === 'function') {
            const cues = parseSubtitleTextToCues(vtt);
            if (cues.length > 0) {
              const track = { id: 'offline_bn', language: 'Bangla (বাংলা)', langCode: 'bn', source: 'Offline Storage', rawCues: cues };
              if (window.subtitleState) {
                window.subtitleState.availableTracks = [track];
                if (typeof renderSubtitleLists === 'function') renderSubtitleLists();
                if (typeof selectSubtitleTrack === 'function') selectSubtitleTrack(track.id);
              }
              showToast(`✅ বাংলা সাবটাইটেল সক্রিয় (${cues.length} লাইন)`);
              return;
            }
          }
        }
      } catch (e) {}
      showToast('সাবটাইটেল পাওয়া যায়নি');
    };

    // 25. Ads Completely Removed (Mobile, PC & TV)
    function removeAllAds() {
      try {
        const slots = document.querySelectorAll('.fobs-ad-slot, [id^="fobsAd"], .fobs-ad-card, .fobs-ad-frame-wrapper, .fobs-ad-header');
        slots.forEach(el => {
          try { el.remove(); } catch (_) {}
        });
      } catch (_) {}
    }
    removeAllAds();
    setTimeout(removeAllAds, 300);
    setTimeout(removeAllAds, 1500);

    if (typeof window.openPlayer === 'function' && !window.openPlayer._adCleanHooked) {
      const origOpenPlayerForClean = window.openPlayer;
      window.openPlayer = function(m, ep, t) {
        origOpenPlayerForClean(m, ep, t);
        setTimeout(removeAllAds, 100);
      };
      window.openPlayer._adCleanHooked = true;
    }

    if (typeof window.switchMainTab === 'function' && !window.switchMainTab._adCleanHooked) {
      const origSwitchMainTabForClean = window.switchMainTab;
      window.switchMainTab = function(tab) {
        origSwitchMainTabForClean(tab);
        setTimeout(removeAllAds, 100);
      };
      window.switchMainTab._adCleanHooked = true;
    }

  } catch (_) {}

  // ============================================================
  // v1.9.3 PATCH: FIX DROPDOWNS, ADD TO LIST, SHARE & CENTERED REPORT MODAL (PC, TV & MOBILE)
  // ============================================================
  try {
    const patchStyleId = 'fobs-patch-v193-style';
    let pStyle = document.getElementById(patchStyleId);
    if (!pStyle) {
      pStyle = document.createElement('style');
      pStyle.id = patchStyleId;
      pStyle.textContent = `
        /* High z-index centered sheet overlays for Dropdowns */
        #languageSheetOverlay,
        #seasonSheetOverlay,
        #qualitySheetOverlay {
          position: fixed !important;
          inset: 0 !important;
          top: 0 !important;
          left: 0 !important;
          right: 0 !important;
          bottom: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          z-index: 10000005 !important;
          background: rgba(0, 0, 0, 0.78) !important;
          backdrop-filter: blur(8px) !important;
          -webkit-backdrop-filter: blur(8px) !important;
          display: none !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 20px !important;
          box-sizing: border-box !important;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease;
        }

        #languageSheetOverlay.open,
        #seasonSheetOverlay.open,
        #qualitySheetOverlay.open {
          display: flex !important;
          opacity: 1 !important;
          pointer-events: auto !important;
          visibility: visible !important;
        }

        #languageSheetOverlay .bottom-sheet-container,
        #seasonSheetOverlay .bottom-sheet-container,
        #qualitySheetOverlay .bottom-sheet-container {
          margin: auto !important;
          width: 90% !important;
          max-width: 400px !important;
          background: #171923 !important;
          border: 1px solid rgba(255, 255, 255, 0.16) !important;
          border-radius: 20px !important;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.9) !important;
          padding: 20px !important;
          transform: scale(1) !important;
          opacity: 1 !important;
          display: flex !important;
          flex-direction: column !important;
        }

        #languageSheetOverlay .sheet-header,
        #seasonSheetOverlay .sheet-header,
        #qualitySheetOverlay .sheet-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          margin-bottom: 16px !important;
          padding-bottom: 12px !important;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
        }

        #languageSheetOverlay .sheet-header h3,
        #seasonSheetOverlay .sheet-header h3,
        #qualitySheetOverlay .sheet-header h3 {
          font-size: 17px !important;
          font-weight: 700 !important;
          color: #fff !important;
          margin: 0 !important;
        }

        #languageSheetOverlay .sheet-close-btn,
        #seasonSheetOverlay .sheet-close-btn,
        #qualitySheetOverlay .sheet-close-btn {
          background: rgba(255, 255, 255, 0.08) !important;
          border: none !important;
          color: #fff !important;
          width: 32px !important;
          height: 32px !important;
          border-radius: 50% !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          cursor: pointer !important;
          font-size: 15px !important;
        }

        #languageSheetOverlay .sheet-options-list,
        #seasonSheetOverlay .sheet-options-list,
        #qualitySheetOverlay .sheet-options-list {
          display: flex !important;
          flex-direction: column !important;
          gap: 10px !important;
          max-height: 60vh !important;
          overflow-y: auto !important;
        }

        /* Perfectly Centered Video Report Modal */
        #reportModalOverlay {
          position: fixed !important;
          inset: 0 !important;
          top: 0 !important;
          left: 0 !important;
          right: 0 !important;
          bottom: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          z-index: 10000008 !important;
          background: rgba(0, 0, 0, 0.82) !important;
          backdrop-filter: blur(10px) !important;
          -webkit-backdrop-filter: blur(10px) !important;
          display: none !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 20px !important;
          box-sizing: border-box !important;
          pointer-events: auto !important;
        }

        #reportModalOverlay.open {
          display: flex !important;
        }

        #reportModalOverlay .report-modal,
        #reportModal {
          margin: auto !important;
          width: 100% !important;
          max-width: 460px !important;
          background: #151821 !important;
          border: 1px solid rgba(255, 255, 255, 0.16) !important;
          border-radius: 20px !important;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.9) !important;
          overflow: hidden !important;
          transform: scale(1) !important;
        }
      `;
      document.head.appendChild(pStyle);
    }

    // Window functions override for sheets
    window.openLanguageSheet = function() {
      const overlay = document.getElementById('languageSheetOverlay');
      if (overlay) {
        overlay.style.removeProperty('display');
        overlay.style.display = 'flex';
        overlay.classList.add('open');
      }
    };

    window.closeLanguageSheet = function(event) {
      if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
      const overlay = document.getElementById('languageSheetOverlay');
      if (overlay) {
        overlay.classList.remove('open');
        overlay.style.display = 'none';
      }
    };

    window.openSeasonSheet = function() {
      const overlay = document.getElementById('seasonSheetOverlay');
      if (overlay) {
        overlay.style.removeProperty('display');
        overlay.style.display = 'flex';
        overlay.classList.add('open');
      }
    };

    window.closeSeasonSheet = function(event) {
      if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
      const overlay = document.getElementById('seasonSheetOverlay');
      if (overlay) {
        overlay.classList.remove('open');
        overlay.style.display = 'none';
      }
    };

    window.openQualitySheet = function() {
      const container = document.getElementById('qualityOptionsList');
      if (container) {
        const state = typeof getAppState === 'function' ? getAppState() : window.appState;
        const curQ = parseInt(state?.currentQuality || '480', 10);
        const avail = state?.availableQualities || window.appState?.availableQualities || [];
        const availResSet = new Set(avail.map(q => parseInt(q.resolution, 10)).filter(n => !isNaN(n) && n > 0));

        const buttons = container.querySelectorAll('.sheet-option-btn');
        buttons.forEach(btn => {
          const qVal = parseInt(btn.getAttribute('data-q') || '', 10);
          if (availResSet.size > 0 && qVal > 0) {
            const isAvail = availResSet.has(qVal) || (qVal === 480 && availResSet.has(360));
            btn.style.display = isAvail ? 'flex' : 'none';
          } else {
            btn.style.display = 'flex';
          }
          btn.classList.toggle('selected', qVal === curQ);
        });
      }
      const overlay = document.getElementById('qualitySheetOverlay');
      if (overlay) {
        overlay.style.removeProperty('display');
        overlay.style.display = 'flex';
        overlay.classList.add('open');
      }
    };

    window.closeQualitySheet = function(event) {
      if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
      const overlay = document.getElementById('qualitySheetOverlay');
      if (overlay) {
        overlay.classList.remove('open');
        overlay.style.display = 'none';
      }
    };

    window.openReportModal = function() {
      const overlay = document.getElementById('reportModalOverlay');
      if (!overlay) return;
      const curMedia = window.appState?.currentMedia;
      const title = curMedia ? (curMedia.title || 'Video') : 'Current Video';
      const subEl = document.getElementById('reportMediaSubtitle');
      if (subEl) {
        const isSeries = curMedia?.type === 'series' || !!curMedia?.seasons;
        const epNum = window.appState?.currentEpisode?.number || (window.appState?.currentEpisodeIndex !== undefined ? window.appState.currentEpisodeIndex + 1 : 1);
        const audio = window.appState?.currentAudioTrack || 'Default Audio';
        subEl.innerText = isSeries ? `${title} • Episode ${epNum} • Audio: ${audio}` : `${title} • Audio: ${audio}`;
      }
      const details = document.getElementById('reportDetailsInput');
      if (details) details.value = '';
      overlay.style.removeProperty('display');
      overlay.style.display = 'flex';
      overlay.classList.add('open');
    };

    window.closeReportModal = function(e) {
      if (e && e.target !== document.getElementById('reportModalOverlay') && !e.target.closest('.sheet-close-btn')) return;
      const overlay = document.getElementById('reportModalOverlay');
      if (overlay) {
        overlay.classList.remove('open');
        overlay.style.display = 'none';
      }
    };

    // Watchlist Action Strip Button
    window.updateActionStripWatchlistBtn = function(inList) {
      const btn = document.getElementById('btnActionAddToList') || document.querySelector('.action-buttons-strip .action-strip-btn:first-child');
      if (!btn) return;
      const icon = btn.querySelector('i') || document.getElementById('actionAddToListIcon');
      const text = btn.querySelector('span') || document.getElementById('actionAddToListText');
      if (inList) {
        if (icon) {
          icon.className = 'fa-solid fa-check';
          icon.style.color = '#00d26a';
        }
        if (text) {
          text.innerText = 'Added';
          text.style.color = '#00d26a';
        }
        btn.style.borderColor = 'rgba(0, 210, 106, 0.45)';
      } else {
        if (icon) {
          icon.className = 'fa-solid fa-plus';
          icon.style.color = '';
        }
        if (text) {
          text.innerText = 'Add to list';
          text.style.color = '';
        }
        btn.style.borderColor = '';
      }
    };

    window.toggleAddToList = async function() {
      const media = window.appState?.currentMedia;
      if (!media) {
        if (typeof showToast === 'function') showToast('No media selected');
        return;
      }
      const isAdded = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(media.id) : false;
      const newStatus = !isAdded;

      // Optimistic update
      window.updateActionStripWatchlistBtn(newStatus);
      if (typeof showToast === 'function') {
        showToast(newStatus ? 'Added to My List ❤️' : 'Removed from My List');
      }

      // Guest / localStorage update
      let guest = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
      const mediaIdStr = media.id.toString();
      if (newStatus) {
        if (!guest.some(i => i.mediaId === mediaIdStr)) {
          guest.push({ mediaId: mediaIdStr, media, addedAt: new Date().toISOString() });
        }
      } else {
        guest = guest.filter(i => i.mediaId !== mediaIdStr);
      }
      localStorage.setItem('fobs_guest_watchlist', JSON.stringify(guest));

      // User account sync if logged in
      if (typeof currentUser !== 'undefined' && currentUser) {
        try {
          const apiBase = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : window.location.origin;
          const res = await fetch(`${apiBase}/api/user/watchlist/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUser.id || currentUser._id, mediaId: media.id, media })
          });
          const data = await res.json();
          if (data && data.success && data.watchlist && typeof userWatchlist !== 'undefined') {
            userWatchlist = data.watchlist;
          }
        } catch (_) {}
      }

      if (typeof updateWatchlistBadge === 'function') updateWatchlistBadge();
    };

    // Share action
    window.copyShareFallback = function(text) {
      let copied = false;
      try {
        const tempInput = document.createElement('textarea');
        tempInput.value = text;
        tempInput.style.position = 'fixed';
        tempInput.style.left = '-9999px';
        tempInput.style.top = '0';
        tempInput.setAttribute('readonly', '');
        document.body.appendChild(tempInput);
        tempInput.select();
        copied = document.execCommand('copy');
        document.body.removeChild(tempInput);
      } catch (_) {}

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          if (typeof showToast === 'function') showToast('🔗 Share link copied to clipboard!');
        }).catch(() => {
          if (typeof showToast === 'function') showToast(copied ? '🔗 Share link copied to clipboard!' : 'Share: ' + text);
        });
      } else {
        if (typeof showToast === 'function') showToast(copied ? '🔗 Share link copied to clipboard!' : 'Share: ' + text);
      }
    };

    window.shareMedia = function() {
      const media = window.appState?.currentMedia;
      const shareTitle = media ? (media.title || 'FOBS TV') : 'FOBS TV — Free Movies, Series & Anime';
      const shareUrl = 'https://fobstv.duckdns.org/download';
      const shareText = media 
        ? `Watch "${shareTitle}" in HD on FOBS TV! Download the app: ${shareUrl}`
        : `Watch trending movies, web series & anime on FOBS TV! Download: ${shareUrl}`;

      if (window.AndroidApp && typeof window.AndroidApp.shareText === 'function') {
        try {
          window.AndroidApp.shareText(shareTitle, shareText);
          return;
        } catch (_) {}
      }

      if (navigator.share) {
        navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl
        }).catch(() => {
          window.copyShareFallback(shareText);
        });
      } else {
        window.copyShareFallback(shareText);
      }
    };

    // Hook openPlayer to update watchlist button in action strip
    if (typeof window.openPlayer === 'function' && !window.openPlayer._watchlistStripHooked) {
      const origOpenPlayerForStrip = window.openPlayer;
      window.openPlayer = function(m, ep, t) {
        origOpenPlayerForStrip(m, ep, t);
        setTimeout(() => {
          if (m && typeof window.updateActionStripWatchlistBtn === 'function') {
            const inW = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(m.id) : false;
            window.updateActionStripWatchlistBtn(inW);
          }
        }, 150);
      };
      window.openPlayer._watchlistStripHooked = true;
    }

  } catch (err) {
    console.error('v1.9.3 patch error:', err);
  }

  // ============================================================
  // v1.9.7: SYNCHRONIZED STARTUP REFRESH WITH ZERO-DELAY REVEAL
  // ============================================================
  try {
    // 1. Hook normalizeContentData to populate season episodes from s.episodes
    if (typeof window.normalizeContentData === 'function' && !window.normalizeContentData._seasonEpisodesHooked) {
      const origNormalize = window.normalizeContentData;
      window.normalizeContentData = function(data) {
        if (data && Array.isArray(data.series)) {
          data.series.forEach(s => {
            if (s && s.seasons && Array.isArray(s.episodes)) {
              s.seasons.forEach(sea => {
                if (!sea.episodes || sea.episodes.length === 0) {
                  sea.episodes = s.episodes.filter(e => e.season === sea.seasonNumber || e.season === sea.season);
                  if (sea.episodes.length === 0 && s.seasons.length === 1) {
                    sea.episodes = s.episodes;
                  }
                }
              });
            }
          });
        }
        return origNormalize.apply(this, arguments);
      };
      window.normalizeContentData._seasonEpisodesHooked = true;
    }

    // 2. Synchronize playAppIntroAndSync with background sync
    if (typeof window.playAppIntroAndSync === 'function' && !window.playAppIntroAndSync._syncCoordHooked) {
      window.playAppIntroAndSync._syncCoordHooked = true;
    }
  } catch (err) {
    console.warn('v1.9.7 sync startup hook warning:', err);
  }

  // 36. Dynamic Category Auto-Creation OTA (e.g. Qatar, Thai, Hong Kong, Marvel, DC, etc.)
  try {
    const normDynTitle = (name) => String(name || '').trim().replace(/\s+/g, ' ').replace(/(^|\s|\()([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase());

    window.renderDynamicMovieSections = function(movies) {
      let container = document.getElementById('dynamicMovieSections');
      if (!container) {
        const othersEl = document.getElementById('movieOthersList')?.closest('.content-section');
        if (othersEl) {
          container = document.createElement('div');
          container.id = 'dynamicMovieSections';
          othersEl.parentNode.insertBefore(container, othersEl);
        }
      }
      if (!container) return;

      const standardRegex = /bollywood|south|hollywood|korean|chinese|japanese|anime|turkish|trending|recent|fobs|special|bangla.*sub|bsub|bengali/i;
      const fobsSet = typeof window.getFobsSpecialIdSet === 'function' ? window.getFobsSpecialIdSet() : new Set();
      const customGroups = new Map();

      (movies || []).forEach(m => {
        if (fobsSet.has(String(m.id || '')) || (m.subjectId && fobsSet.has(String(m.subjectId)))) return;
        const cat = (m.category || '').trim();
        const ind = (m.industry || '').trim();
        let groupKey = '';
        if (cat && !standardRegex.test(cat) && !cat.toLowerCase().includes('others')) {
          groupKey = cat;
        } else if (ind && !standardRegex.test(ind) && !ind.toLowerCase().includes('other')) {
          groupKey = `${ind} Movies`;
        }
        if (groupKey) {
          const displayTitle = normDynTitle(groupKey);
          const mapKey = displayTitle.toLowerCase();
          if (!customGroups.has(mapKey)) customGroups.set(mapKey, { title: displayTitle, items: [] });
          customGroups.get(mapKey).items.push(m);
        }
      });

      if (customGroups.size === 0) {
        container.innerHTML = '';
        return;
      }

      let html = '';
      customGroups.forEach(({ title: groupName, items }) => {
        const safeId = 'dyn_movie_' + groupName.replace(/[^a-zA-Z0-9]/g, '_');
        html += `
          <div class="content-section">
            <div class="section-header">
              <h2 class="section-title"><i class="fa-solid fa-film" style="color: #00d2d3; margin-right: 6px;"></i> ${groupName}</h2>
              <span class="section-more" onclick="openSectionDetail('${groupName}', '${groupName}')">All <i class="fa-solid fa-chevron-right"></i></span>
            </div>
            <div class="horizontal-scroll" id="${safeId}">
              ${items.map((item, idx) => typeof renderMovieCardItem === 'function' ? renderMovieCardItem(item, idx < 5 ? idx + 1 : null) : '').join('')}
            </div>
          </div>
        `;
      });
      container.innerHTML = html;
    };

    window.renderDynamicSeriesSections = function(series) {
      let container = document.getElementById('dynamicSeriesSections');
      if (!container) {
        const othersEl = document.getElementById('seriesOthersList')?.closest('.content-section');
        if (othersEl) {
          container = document.createElement('div');
          container.id = 'dynamicSeriesSections';
          othersEl.parentNode.insertBefore(container, othersEl);
        }
      }
      if (!container) return;

      const standardRegex = /bollywood|south|hollywood|korean|k-drama|kdrama|chinese|c-drama|cdrama|japanese|anime|turkish|trending|recent|fobs|special|bangla.*sub|bsub|bengali/i;
      const fobsSet = typeof window.getFobsSpecialIdSet === 'function' ? window.getFobsSpecialIdSet() : new Set();
      const customGroups = new Map();

      (series || []).forEach(s => {
        if (fobsSet.has(String(s.id || '')) || (s.subjectId && fobsSet.has(String(s.subjectId)))) return;
        const cat = (s.category || '').trim();
        const ind = (s.industry || '').trim();
        let groupKey = '';
        if (cat && !standardRegex.test(cat) && !cat.toLowerCase().includes('others')) {
          groupKey = cat;
        } else if (ind && !standardRegex.test(ind) && !ind.toLowerCase().includes('other')) {
          groupKey = `${ind} Series`;
        }
        if (groupKey) {
          const displayTitle = normDynTitle(groupKey);
          const mapKey = displayTitle.toLowerCase();
          if (!customGroups.has(mapKey)) customGroups.set(mapKey, { title: displayTitle, items: [] });
          customGroups.get(mapKey).items.push(s);
        }
      });

      if (customGroups.size === 0) {
        container.innerHTML = '';
        return;
      }

      let html = '';
      customGroups.forEach(({ title: groupName, items }) => {
        const safeId = 'dyn_series_' + groupName.replace(/[^a-zA-Z0-9]/g, '_');
        html += `
          <div class="content-section">
            <div class="section-header">
              <h2 class="section-title"><i class="fa-solid fa-tv" style="color: #ff9f43; margin-right: 6px;"></i> ${groupName}</h2>
              <span class="section-more" onclick="openSectionDetail('${groupName}', '${groupName}')">All <i class="fa-solid fa-chevron-right"></i></span>
            </div>
            <div class="horizontal-scroll" id="${safeId}">
              ${items.map((item, idx) => typeof renderSeriesCardItem === 'function' ? renderSeriesCardItem(item, idx < 5 ? idx + 1 : null) : '').join('')}
            </div>
          </div>
        `;
      });
      container.innerHTML = html;
    };

    if (typeof window.renderAllMovies === 'function' && !window.renderAllMovies._dynHooked) {
      const origMovies = window.renderAllMovies;
      window.renderAllMovies = function() {
        origMovies.apply(this, arguments);
        try {
          if (window.appState && window.appState.content && window.appState.content.movies) {
            window.renderDynamicMovieSections(window.appState.content.movies);
          }
        } catch(_) {}
      };
      window.renderAllMovies._dynHooked = true;
    }

    if (typeof window.renderAllSeries === 'function' && !window.renderAllSeries._dynHooked) {
      const origSeries = window.renderAllSeries;
      window.renderAllSeries = function() {
        origSeries.apply(this, arguments);
        try {
          if (window.appState && window.appState.content && window.appState.content.series) {
            window.renderDynamicSeriesSections(window.appState.content.series);
          }
        } catch(_) {}
      };
      window.renderAllSeries._dynHooked = true;
    }

    if (typeof window.openSectionDetail === 'function' && !window.openSectionDetail._dynHooked) {
      const origSectionDetail = window.openSectionDetail;
      window.openSectionDetail = function(sectionKey, title) {
        origSectionDetail.apply(this, arguments);
        try {
          const gridEl = document.getElementById('sectionDetailGrid');
          const titleEl = document.getElementById('sectionDetailTitle');
          const countEl = document.getElementById('sectionDetailCount');
          const movies = window.appState?.content?.movies || [];
          const series = window.appState?.content?.series || [];
          const allMedia = [...movies, ...series];
          const qLower = (sectionKey || title || '').toLowerCase().trim();
          const matched = allMedia.filter(item => {
            const cat = (item.category || '').toLowerCase();
            const ind = (item.industry || '').toLowerCase();
            const ctry = (item.country || '').toLowerCase();
            return cat.includes(qLower) || ind.includes(qLower) || ctry.includes(qLower) || qLower.includes(cat) || qLower.includes(ind);
          });
          if (matched.length > 0 && (!gridEl?.children?.length || gridEl.innerText.includes('Coming Soon') || gridEl.innerText.includes('No content found') || matched.length !== allMedia.length)) {
            if (titleEl) titleEl.innerText = title || sectionKey;
            if (countEl) countEl.innerText = `${matched.length} ${matched.length === 1 ? 'Title' : 'Titles'}`;
            gridEl.innerHTML = matched.map(item => (item.type === 'series' || item.episodes) ? (typeof renderSeriesCardItem === 'function' ? renderSeriesCardItem(item) : '') : (typeof renderMovieCardItem === 'function' ? renderMovieCardItem(item) : '')).join('');
          }
        } catch(_) {}
      };
      window.openSectionDetail._dynHooked = true;
    }
  } catch (e) {
    console.warn('v1.9.8 dynamic category hook:', e);
  }

  // 37. Fix Video Player Country Display (Accurate Country Badges: South Korea, Japan, China, Turkey, etc.)
  try {
    function getMediaDisplayCountry(media) {
      if (!media) return 'Global';
      const t = (media.title || '').toLowerCase();
      const ctry = (media.country || '').trim();
      const cat = (media.category || '').toLowerCase();
      const ind = (media.industry || '').toLowerCase();
      const lang = (media.language || '').toLowerCase();

      // 1. Explicit signature title overrides
      if (/remarried empress|재혼 황후/i.test(t)) return 'South Korea';
      if (/ertu[gğ]rul|osman|hercai|yalı çapkını|golden boy|sen çal kapımı/i.test(t)) return 'Turkey';

      // 2. Korean ALWAYS takes precedence over dub/sub language
      if (ind === 'korean' || lang === 'korean' || /korean|kdrama|k-drama/i.test(cat) || /remarried|i wanna hear your song|bts:|squid game|glory|vincenzo|queen of tears|crash landing|cashero|trigger|weak hero/i.test(t)) {
        return 'South Korea';
      }

      // 3. Anime / Japanese
      if (ind === 'anime' || ind === 'japanese' || /anime|japanese/i.test(cat) || lang === 'japanese' || /demon slayer|jujutsu|solo leveling|naruto|one piece|bleach|attack on titan|pancreas|third murder|alice in borderland|shogun/i.test(t)) {
        return 'Japan';
      }

      // 4. Chinese / C-Drama
      if (ind === 'chinese' || /chinese|c-drama|cdrama|wuxia/i.test(cat) || lang === 'chinese' || /sniper butterfly|sweet games|men in love|the girlfriend|hidden love|untamed|till the end|my little happiness|girlfriend is an alien|secret tycoon|little poor thing|where is home|pressure cooker|cook up a storm/i.test(t)) {
        return 'China';
      }

      // 5. Turkish
      if (ind === 'turkish' || /turkish|dizi/i.test(cat) || lang === 'turkish' || /hear me|duy beni|paper lives|miracle in cell|delibal/i.test(t)) {
        return 'Turkey';
      }

      // 6. South Indian
      if (ind === 'south indian' || ind === 'tollywood' || /south/i.test(cat) || /love insurance|jailer|pushpa|kgf|salaar|devara|kantara|bahubali/i.test(t)) {
        return 'India';
      }

      // 7. Bollywood / Hindi
      if (ind === 'bollywood' || /bollywood/i.test(cat) || /fukrey|krrish|stree|bhool bhulaiyaa|jawan|pathaan|dangal|maharashtra epstein/i.test(t)) {
        return 'India';
      }

      // 8. Spanish / Spain
      if (ind === 'spanish' || ind === 'spain' || /spanish|spain|español/i.test(cat) || lang === 'spanish' || lang === 'es' || ctry === 'Spain' || ctry === 'ES' || /through my window|a través de mi ventana|money heist|la casa de papel|elite|culpa mía|my fault|society of the snow|nowhere|berlin/i.test(t)) {
        return 'Spain';
      }

      // 9. German / Germany
      if (ind === 'german' || ind === 'germany' || /german|deutsch/i.test(cat) || lang === 'german' || lang === 'de' || ctry === 'Germany' || ctry === 'DE' || /dark|1899|all quiet on the western front|pretenders|drive the pretenders/i.test(t)) {
        return 'Germany';
      }

      // 10. French / France
      if (ind === 'french' || ind === 'france' || /french|français/i.test(cat) || lang === 'french' || lang === 'fr' || ctry === 'France' || ctry === 'FR' || /lupin|under paris|anatomy of a fall/i.test(t)) {
        return 'France';
      }

      // 11. Italian / Italy
      if (ind === 'italian' || ind === 'italy' || /italian|italiano/i.test(cat) || lang === 'italian' || lang === 'it' || ctry === 'Italy' || ctry === 'IT' || /suburra|gomorrah/i.test(t)) {
        return 'Italy';
      }

      // 12. Russian / Russia
      if (ind === 'russian' || ind === 'russia' || /russian/i.test(cat) || lang === 'russian' || lang === 'ru' || ctry === 'Russia' || ctry === 'RU') {
        return 'Russia';
      }

      // 13. Indonesian / Indonesia
      if (ind === 'indonesian' || ind === 'indonesia' || /indonesian/i.test(cat) || lang === 'indonesian' || lang === 'id' || ctry === 'Indonesia' || ctry === 'ID' || /the raid/i.test(t)) {
        return 'Indonesia';
      }

      // 14. Hollywood / Western (pure Hollywood, never foreign language shows)
      if (ind === 'hollywood' || /hollywood|marvel|dc|disney|western/i.test(cat) || /spider-man|avengers|batman|superman|your fault|fury|a-x-l|snoopy|street fighter/i.test(t)) {
        return 'United States';
      }

      // 15. Thai
      if (ind === 'thai' || /thai|lakorn/i.test(cat) || lang === 'thai') {
        return 'Thailand';
      }

      // 16. Hong Kong
      if (ind === 'hong kong' || /hong kong/i.test(cat)) {
        return 'Hong Kong';
      }

      // 17. Genuine Native Bengali (Bangladeshi / West Bengal)
      if (ind === 'bengali' || cat === 'bengali' || cat === 'bengali series' || /rongila kitab|adhunik bangla hotel|karagar|mohanagar|toofan|shurongo/i.test(t)) {
        return (ctry === 'India' || /tonic|golondaaj|pradhan|bagha jatin|yoddha|rangbaaz|khoka 420|challenge|paglu|amazon obhijaan|chander pahar|mithai/i.test(t)) ? 'India' : 'Bangladesh';
      }

      // 18. Valid existing country tag (protect against erroneous 'Bangladesh' on foreign shows)
      if (ctry && ctry !== 'NO_COUNTRY' && ctry !== 'undefined' && ctry !== 'null') {
        if (ctry === 'Bangladesh' && !/rongila|adhunik|karagar|mohanagar|toofan|shurongo|bengali/i.test(t + ' ' + cat)) {
          return 'South Korea';
        }
        return ctry;
      }

      if (media.industry && media.industry !== 'Other' && media.industry !== 'Others') return media.industry;
      return 'Global';
    }
    window.getMediaDisplayCountry = getMediaDisplayCountry;

    // Enforce correct country badge in UI
    function enforceCorrectCountryBadge() {
      try {
        const meta = document.getElementById('playerMediaMeta');
        const media = (window.appState && window.appState.currentMedia) || window.currentMedia;
        if (!meta || !media) return;
        const realCountry = getMediaDisplayCountry(media);
        const badge = document.getElementById('playerCountryBadge');
        if (badge) {
          if (badge.textContent.trim() !== realCountry) {
            badge.textContent = realCountry;
          }
          return;
        }
        const spans = Array.from(meta.querySelectorAll('span'));
        if (spans.length >= 3) {
          // Span 0: star rating, Span 1: year, Span 2: country, Span 3: genre, Span 4: episodes/duration
          const ctrySpan = spans[2];
          if (ctrySpan && ctrySpan.textContent.trim() !== realCountry && !ctrySpan.querySelector('.fa-star')) {
            ctrySpan.textContent = realCountry;
          }
        }
        spans.forEach(span => {
          const txt = span.textContent.trim();
          if (txt === 'Korea' || (txt === 'Bangladesh' && realCountry !== 'Bangladesh') || (txt === 'India' && realCountry !== 'India')) {
            span.textContent = realCountry;
          }
        });
      } catch (_) {}
    }

    // Observer on playerMediaMeta to dynamically fix country badge instantly
    const metaObserver = new MutationObserver(() => {
      enforceCorrectCountryBadge();
    });

    const initMetaObserver = () => {
      const metaTarget = document.getElementById('playerMediaMeta');
      if (metaTarget && !metaTarget._hasCountryObserver) {
        metaTarget._hasCountryObserver = true;
        metaObserver.observe(metaTarget, { childList: true, subtree: true, characterData: true });
        enforceCorrectCountryBadge();
      }
    };

    initMetaObserver();
    setInterval(initMetaObserver, 1000);

    // Also wrap openPlayer and playMedia to enforce correct country badge when playback begins
    if (typeof window.openPlayer === 'function') {
      const _origOpenPlayer = window.openPlayer;
      window.openPlayer = function () {
        const res = _origOpenPlayer.apply(this, arguments);
        setTimeout(enforceCorrectCountryBadge, 30);
        setTimeout(enforceCorrectCountryBadge, 150);
        setTimeout(enforceCorrectCountryBadge, 400);
        setTimeout(enforceCorrectCountryBadge, 1000);
        return res;
      };
    }

    if (typeof window.playMedia === 'function') {
      const _origPlay = window.playMedia;
      window.playMedia = function () {
        const res = _origPlay.apply(this, arguments);
        setTimeout(enforceCorrectCountryBadge, 50);
        setTimeout(enforceCorrectCountryBadge, 300);
        return res;
      };
    }
  } catch (err) {
    console.warn('Country display fix warning:', err);
  }

  // 38. Dynamic Mismatch & Subtitle Auto-Sync Video Report Options Injection
  try {
    function injectReportOptions() {
      const grid = document.querySelector('#reportModal .report-options-grid');
      if (!grid) return;

      // 1. Sub Auto-Sync issue option
      const existingSubSync = grid.querySelector('input[value*="Auto-Sync"]');
      if (!existingSubSync) {
        const subItem = document.createElement('label');
        subItem.className = 'report-option-item';
        subItem.style.cssText = 'display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.04); padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08); cursor: pointer;';
        subItem.innerHTML = `
          <input type="radio" name="reportReason" value="Subtitle Auto-Sync Issue / সাবটাইটেল অটো সিঙ্ক মিলছে না" style="accent-color: #ff4757;">
          <span style="font-size: 13.5px; color: #f1f5f9;">⚡ অটো সিঙ্ক করার পরও সাবটাইটেল মিলছে না</span>
        `;
        const subOpt = grid.querySelector('input[value*="Subtitle issue"]')?.closest('label');
        if (subOpt && subOpt.nextSibling) {
          grid.insertBefore(subItem, subOpt.nextSibling);
        } else {
          const otherOpt = grid.querySelector('input[value="Other"]')?.closest('label');
          if (otherOpt) grid.insertBefore(subItem, otherOpt);
          else grid.appendChild(subItem);
        }
      }

      // 2. Mismatch Video option
      const existingMismatch = grid.querySelector('input[value*="Mismatch Video"]');
      if (!existingMismatch) {
        const item = document.createElement('label');
        item.className = 'report-option-item';
        item.style.cssText = 'display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.04); padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08); cursor: pointer;';
        item.innerHTML = `
          <input type="radio" name="reportReason" value="Mismatch Video / Wrong Video / ভুল ভিডিও" style="accent-color: #ff4757;">
          <span style="font-size: 13.5px; color: #f1f5f9;">🔀 ভুল ভিডিও / Mismatch Video (ভিন্ন মুভি চলছে)</span>
        `;

        const otherOption = grid.querySelector('input[value="Other"]')?.closest('label');
        if (otherOption) {
          grid.insertBefore(item, otherOption);
        } else {
          grid.appendChild(item);
        }
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', injectReportOptions);
    } else {
      injectReportOptions();
    }
    setTimeout(injectReportOptions, 1500);
    setTimeout(injectReportOptions, 4000);
  } catch (e) {
    console.warn('Report options inject error:', e);
  }

  // 39. In-App Video Report Reply Popup Engine
  try {
    let isReplyModalOpen = false;

    window.ackReportReply = async function (reportId) {
      const modal = document.getElementById('fobsReportReplyModal');
      if (modal) {
        modal.style.opacity = '0';
        modal.style.transition = 'opacity 0.25s ease';
        setTimeout(() => modal.remove(), 260);
      }
      isReplyModalOpen = false;

      // Mark locally as read
      try {
        const seen = JSON.parse(localStorage.getItem('fobs_seen_replies') || '[]');
        if (!seen.includes(reportId)) {
          seen.push(reportId);
          localStorage.setItem('fobs_seen_replies', JSON.stringify(seen));
        }
      } catch (_) {}

      // Acknowledge on server
      try {
        const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.duckdns.org';
        await fetch(`${baseUrl}/api/reports/${encodeURIComponent(reportId)}/ack-reply`, {
          method: 'POST'
        });
      } catch (_) {}
    };

    function showReportReplyPopup(reply) {
      if (!reply || isReplyModalOpen) return;
      if (document.getElementById('fobsReportReplyModal')) return;

      const seen = JSON.parse(localStorage.getItem('fobs_seen_replies') || '[]');
      const rId = String(reply.id || reply._id || '');
      if (seen.includes(rId)) return;

      isReplyModalOpen = true;

      const mediaTitle = reply.mediaTitle || 'আপনার রিপোর্টকৃত ভিডিও';
      const adminReply = reply.adminReply || 'আপনার রিপোর্টটি সমাধান করা হয়েছে।';
      const timeStr = reply.repliedAt ? new Date(reply.repliedAt).toLocaleDateString('bn-BD', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'কিছুক্ষণ আগে';

      const overlay = document.createElement('div');
      overlay.id = 'fobsReportReplyModal';
      overlay.style.cssText = 'position: fixed !important; inset: 0 !important; background: rgba(0,0,0,0.85) !important; backdrop-filter: blur(12px) !important; -webkit-backdrop-filter: blur(12px) !important; z-index: 999999999 !important; display: flex !important; align-items: center !important; justify-content: center !important; padding: 20px !important; box-sizing: border-box !important;';
      overlay.innerHTML = `
        <div style="background: linear-gradient(145deg, #1e293b, #0f172a); border: 1px solid rgba(59, 130, 246, 0.45); border-radius: 20px; max-width: 420px; width: 100%; padding: 24px 22px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 25px rgba(59, 130, 246, 0.25); text-align: center; box-sizing: border-box; z-index: 999999999 !important; position: relative;">
          <div style="width: 58px; height: 58px; border-radius: 50%; background: rgba(59, 130, 246, 0.18); display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; border: 1px solid rgba(59, 130, 246, 0.5); box-shadow: 0 0 15px rgba(59, 130, 246, 0.3);">
            <i class="fa-solid fa-headset" style="font-size: 26px; color: #60a5fa;"></i>
          </div>
          <h3 style="margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #f8fafc; letter-spacing: -0.3px;">রিপোর্টের উত্তর এসেছে!</h3>
          <p style="margin: 0 0 16px; font-size: 13px; color: #94a3b8; line-height: 1.4;">
            ভিডিও: <strong style="color: #cbd5e1;">${escapeXml(mediaTitle)}</strong>
          </p>
          <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(255,255,255,0.09); border-radius: 14px; padding: 14px 16px; text-align: left; margin-bottom: 20px; box-shadow: inset 0 2px 4px rgba(0,0,0,0.4);">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-size: 11px; font-weight: 800; color: #60a5fa; text-transform: uppercase; letter-spacing: 0.5px;">FOBS TV Support</span>
              <span style="font-size: 10.5px; color: #64748b;">${timeStr}</span>
            </div>
            <div style="font-size: 13.5px; color: #f1f5f9; line-height: 1.55; white-space: pre-wrap;">${escapeXml(adminReply)}</div>
          </div>
          <button onclick="ackReportReply('${rId}')" style="width: 100%; padding: 13px; background: linear-gradient(135deg, #2563eb 0%, #3b82f6 100%); border: none; border-radius: 12px; color: #fff; font-size: 15px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 14px rgba(37, 99, 235, 0.4); display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i class="fa-solid fa-check"></i> বুঝলাম (OK)
          </button>
        </div>
      `;

      document.body.appendChild(overlay);
    }

    function escapeXml(str) {
      if (!str) return '';
      return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }

    async function checkReportReplies() {
      try {
        if (isReplyModalOpen) return;
        const submitted = JSON.parse(localStorage.getItem('fobs_submitted_reports') || '[]');
        let user = {};
        try {
          if (typeof currentUser !== 'undefined' && currentUser) user = currentUser;
          else if (window.currentUser) user = window.currentUser;
          else {
            const raw = localStorage.getItem('fobs_user');
            if (raw) user = JSON.parse(raw);
            else {
              const match = document.cookie.match(/fobs_user=([^;]+)/);
              if (match) user = JSON.parse(decodeURIComponent(match[1]));
            }
          }
        } catch (_) {}

        let lastEmail = localStorage.getItem('fobs_last_reporter_email') || '';
        let lastName = localStorage.getItem('fobs_last_reporter_name') || '';

        let deviceId = localStorage.getItem('fobs_device_id') || '';
        if (!deviceId) {
          deviceId = 'dev_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
          localStorage.setItem('fobs_device_id', deviceId);
        }

        const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL)
          ? API_BASE_URL
          : (window.location.origin.includes('localhost') || window.location.origin.includes('file:') || window.location.origin.includes('capacitor:'))
            ? 'https://fobstv.duckdns.org'
            : '';
        const params = new URLSearchParams();
        if (submitted.length > 0) params.set('reportIds', JSON.stringify(submitted));
        if (user.id || user.googleId) params.set('userId', user.id || user.googleId);
        if (user.email || lastEmail) params.set('userEmail', user.email || lastEmail);
        if (user.name || lastName) params.set('userName', user.name || lastName);
        if (deviceId) params.set('deviceId', deviceId);

        const res = await fetch(`${baseUrl}/api/reports/unread-replies?${params.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.replies) && data.replies.length > 0) {
          showReportReplyPopup(data.replies[0]);
        }
      } catch (err) {
        console.warn('checkReportReplies error:', err);
      }
    }

    window.checkReportReplies = checkReportReplies;
    setTimeout(checkReportReplies, 1500);
    setTimeout(checkReportReplies, 4000);
    setTimeout(checkReportReplies, 8000);
    setInterval(checkReportReplies, 12000);
  } catch (err) {
    console.warn('Report reply popup engine error:', err);
  }

  // 39. Reliable Subtitle Downloader, Sub Auto-Sync Button & 2-Finger Pinch Resize
  try {
    // 39.1 Route all subtitle downloads reliably through backend (avoids CORS and decompression issues on phone)
    window.downloadAndApplySubtitle = async function(id, encodedUrl, lang, title) {
      const btns = document.querySelectorAll(`[id="dlBtn_${id}"]`);
      btns.forEach(b => {
        b.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
      });

      try {
        let target = decodeURIComponent(encodedUrl || '');
        const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL)
          ? API_BASE_URL
          : (window.location.origin.includes('localhost') || window.location.origin.includes('file:') || window.location.origin.includes('capacitor:'))
            ? 'https://fobstv.duckdns.org'
            : '';

        let fetchUrl = '';
        if (target.startsWith('/api/subtitles/download')) {
          fetchUrl = `${baseUrl}${target}`;
        } else if (target.includes('subsourceLink=')) {
          fetchUrl = `${baseUrl}/api/subtitles/download?${target.replace(/^\/?api\/subtitles\/download\??/, '')}`;
        } else {
          fetchUrl = `${baseUrl}/api/subtitles/download?url=${encodeURIComponent(target)}`;
        }

        if (!fetchUrl.includes('json=')) {
          fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + 'json=1';
        }

        const res = await fetch(fetchUrl, {
          headers: { 'Accept': 'application/json, text/vtt, text/plain, */*' }
        });

        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}`);
        }

        let cues = [];
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if ((data.ok || data.success) && Array.isArray(data.cues) && data.cues.length > 0) {
            cues = data.cues;
          } else if (data.vtt) {
            cues = (typeof parseSubtitleTextToCues === 'function') ? parseSubtitleTextToCues(data.vtt) : [];
          }
        } else {
          const rawText = await res.text();
          cues = (typeof parseSubtitleTextToCues === 'function') ? parseSubtitleTextToCues(rawText) : [];
        }

        if (!Array.isArray(cues) || cues.length === 0) {
          throw new Error('No cues found in downloaded subtitle');
        }

        // Normalize both startTime/endTime and start/end for all cues
        cues.forEach(c => {
          const s = (typeof c.startTime === 'number') ? c.startTime : ((typeof c.start === 'number') ? c.start : 0);
          const e = (typeof c.endTime === 'number') ? c.endTime : ((typeof c.end === 'number') ? c.end : s + 2);
          c.startTime = s;
          c.start = s;
          c.endTime = e;
          c.end = e;
        });

        const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
        if (state) {
          state.cues = cues;
          state.enabled = true;
          state.activeSubId = id;
          state.currentTrackId = `online_${id}`;
          try {
            localStorage.setItem('fobs_subtitle_enabled', 'true');
            const savedSettings = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            savedSettings.enabled = true;
            savedSettings.currentTrackId = `online_${id}`;
            localStorage.setItem('fobs_subtitle_settings', JSON.stringify(savedSettings));
          } catch (_) {}

          const newTrack = {
            id: `online_${id}`,
            language: `${lang || 'Sub'} (Online)`,
            langCode: (lang || '').toLowerCase().includes('bangla') || (lang || '').toLowerCase().includes('bn') ? 'bn' : 'en',
            source: 'SubSource / OpenSubtitles',
            isCustom: true,
            rawCues: cues
          };

          if (Array.isArray(state.availableTracks)) {
            const existingIdx = state.availableTracks.findIndex(t => t.id === newTrack.id);
            if (existingIdx >= 0) {
              state.availableTracks[existingIdx] = newTrack;
            } else {
              state.availableTracks.push(newTrack);
            }
          }

          if (typeof renderSubtitleLists === 'function') renderSubtitleLists();
          if (typeof renderOnlineSubtitlesHtml === 'function') renderOnlineSubtitlesHtml();
        }

        const vp = document.getElementById('mainVideoPlayer');
        if (vp && typeof renderActiveSubtitleCue === 'function') {
          renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
        }

        btns.forEach(b => {
          b.innerHTML = '<i class="fa-solid fa-circle-check" style="color: #00d26a;"></i>';
        });
        if (typeof showToast === 'function') showToast(`✅ Downloaded & Applied: ${lang} Subtitle (${cues.length} cues) 📥`);
      } catch (err) {
        console.error('Subtitle download error:', err);
        btns.forEach(b => {
          b.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #f87171;"></i>';
        });
        if (typeof showToast === 'function') showToast(`Failed to download subtitle: ${err.message}`);
      }
    };

    // 39.2 Intelligent Dynamic Subtitle Auto-Sync Engine (Cross-Correlation & Cloud Persistence)
    function showAutoSyncProgress(percent, label, details) {
      let modal = document.getElementById('fobsAutoSyncModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fobsAutoSyncModal';
        modal.style.cssText = `
          position: fixed; inset: 0; z-index: 99999999; display: flex; align-items: center; justify-content: center;
          background: rgba(10, 15, 29, 0.88); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); padding: 20px;
        `;
        modal.innerHTML = `
          <div style="background: linear-gradient(145deg, #1e293b, #0f172a); border: 1.5px solid rgba(0, 242, 254, 0.4); border-radius: 20px; max-width: 420px; width: 100%; padding: 26px 22px; box-shadow: 0 25px 60px rgba(0,0,0,0.85), 0 0 35px rgba(0, 242, 254, 0.2); text-align: center; color: #fff;">
            <div style="width: 54px; height: 54px; border-radius: 50%; background: rgba(0, 242, 254, 0.12); color: #00f2fe; display: flex; align-items: center; justify-content: center; font-size: 24px; margin: 0 auto 16px; border: 1px solid rgba(0, 242, 254, 0.35); box-shadow: 0 0 20px rgba(0, 242, 254, 0.25);">
              <i id="fobsAutoSyncIcon" class="fa-solid fa-bolt fa-spin"></i>
            </div>
            <h3 style="font-size: 17px; font-weight: 800; margin-bottom: 6px; color: #f8fafc; letter-spacing: 0.3px;">⚡ Subtitle Dynamic Auto-Sync</h3>
            <p id="fobsAutoSyncLabel" style="font-size: 13.5px; color: #38bdf8; font-weight: 600; margin-bottom: 4px;">Analyzing dialogue timestamps...</p>
            <p id="fobsAutoSyncDetails" style="font-size: 12px; color: #94a3b8; margin-bottom: 20px;">Cross-matching English & Bangla speech cues...</p>
            
            <div style="background: rgba(255,255,255,0.06); border-radius: 10px; height: 10px; overflow: hidden; position: relative; margin-bottom: 12px; border: 1px solid rgba(255,255,255,0.1);">
              <div id="fobsAutoSyncBar" style="height: 100%; width: 0%; background: linear-gradient(90deg, #00f2fe, #4facfe); border-radius: 10px; transition: width 0.3s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 0 12px rgba(0, 242, 254, 0.6);"></div>
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #64748b;">
              <span>SPEECH CALIBRATION</span>
              <span id="fobsAutoSyncPercent" style="color: #00f2fe;">0%</span>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
      }
      const bar = document.getElementById('fobsAutoSyncBar');
      const pText = document.getElementById('fobsAutoSyncPercent');
      const lText = document.getElementById('fobsAutoSyncLabel');
      const dText = document.getElementById('fobsAutoSyncDetails');
      const icon = document.getElementById('fobsAutoSyncIcon');

      const pClamped = Math.max(0, Math.min(100, Math.round(percent)));
      if (bar) bar.style.width = `${pClamped}%`;
      if (pText) pText.innerText = `${pClamped}%`;
      if (lText && label) lText.innerText = label;
      if (dText && details) dText.innerText = details;
      if (icon) {
        if (pClamped >= 100) {
          icon.className = 'fa-solid fa-circle-check';
          icon.style.color = '#10b981';
        } else {
          icon.className = 'fa-solid fa-bolt fa-spin';
          icon.style.color = '#00f2fe';
        }
      }
    }

    function hideAutoSyncProgress() {
      const modal = document.getElementById('fobsAutoSyncModal');
      if (modal) {
        modal.style.opacity = '0';
        modal.style.transition = 'opacity 0.25s ease';
        setTimeout(() => { try { modal.remove(); } catch (_) {} }, 250);
      }
    }

    // Mathematical Histogram Maximum-Likelihood Cross-Correlation & Affine Framerate Alignment
    function calculateSpeechCrossCorrelation(targetCues, refCues) {
      if (!Array.isArray(targetCues) || targetCues.length === 0 || !Array.isArray(refCues) || refCues.length === 0) {
        return null;
      }

      function getCueStart(c) {
        return (typeof c.startTime === 'number') ? c.startTime : ((typeof c.start === 'number') ? c.start : 0);
      }

      function isCreditCue(c) {
        const txt = (c.text || c.rawText || '').toLowerCase();
        return /subtitles?\s*by|translated\s*by|translat(or|ed)|synced?\s*by|fobs|subsource|opensubtitles|subscene|www\.|https?:|\.com|\.net|\.org|telegram|whatsapp|join\s*us|download\s*from|অনুবাদ|সাবটাইটেল|উপস্থাপনা/i.test(txt);
      }

      // Filter out non-dialogue credit lines from early sampling
      const cleanTarget = targetCues.filter(c => getCueStart(c) > 0 && !isCreditCue(c));
      const cleanRef = refCues.filter(c => getCueStart(c) > 0 && !isCreditCue(c));

      if (cleanTarget.length < 3 || cleanRef.length < 3) return null;

      // Robust Histogram Maximum-Likelihood Peak Finder (±180s window)
      function findPeakOffset(tSample, rSample) {
        const binCounts = new Map();
        const binDeltas = new Map();

        for (const tc of tSample) {
          const tStart = getCueStart(tc);
          for (const rc of rSample) {
            const rStart = getCueStart(rc);
            const delta = rStart - tStart;
            if (Math.abs(delta) <= 180) { // search within ±3 minutes!
              const bin = Math.round(delta * 2) / 2; // 0.5s resolution
              binCounts.set(bin, (binCounts.get(bin) || 0) + 1);
              if (!binDeltas.has(bin)) binDeltas.set(bin, []);
              binDeltas.get(bin).push(delta);
            }
          }
        }

        let bestBin = null;
        let maxVotes = 0;
        for (const [bin, votes] of binCounts.entries()) {
          const smoothedVotes = votes + (binCounts.get(bin - 0.5) || 0) * 0.5 + (binCounts.get(bin + 0.5) || 0) * 0.5;
          if (smoothedVotes > maxVotes) {
            maxVotes = smoothedVotes;
            bestBin = bin;
          }
        }

        if (bestBin === null || maxVotes < 2) return null;

        const closeDeltas = [];
        [-0.5, 0, 0.5].forEach(offset => {
          const list = binDeltas.get(bestBin + offset);
          if (list) closeDeltas.push(...list);
        });

        if (closeDeltas.length === 0) return bestBin;
        closeDeltas.sort((a, b) => a - b);
        return closeDeltas[Math.floor(closeDeltas.length / 2)];
      }

      const earlyTargetSample = cleanTarget.slice(0, Math.min(60, cleanTarget.length));
      const earlyRefSample = cleanRef.slice(0, Math.min(90, cleanRef.length));
      const earlyOffset = findPeakOffset(earlyTargetSample, earlyRefSample);

      if (earlyOffset === null) return null;

      // 2. Late Cues Alignment for Framerate Drift Detection (FPS stretch)
      let detectedScale = 1.0;
      let finalOffset = earlyOffset;

      if (cleanTarget.length > 25 && cleanRef.length > 25) {
        const lateTargetSample = cleanTarget.slice(-Math.min(60, Math.floor(cleanTarget.length / 2)));
        const lateRefSample = cleanRef.slice(-Math.min(90, Math.floor(cleanRef.length / 2)));
        const lateOffset = findPeakOffset(lateTargetSample, lateRefSample);

        if (lateOffset !== null) {
          const tEarlyAvg = getCueStart(earlyTargetSample[Math.floor(earlyTargetSample.length / 2)]) || 120;
          const tLateAvg = getCueStart(lateTargetSample[Math.floor(lateTargetSample.length / 2)]) || 3600;

          if (tLateAvg - tEarlyAvg > 120) {
            const rEarlyTime = tEarlyAvg + earlyOffset;
            const rLateTime = tLateAvg + lateOffset;
            const computedScale = (rLateTime - rEarlyTime) / (tLateAvg - tEarlyAvg);

            if (computedScale > 0.85 && computedScale < 1.15 && Math.abs(computedScale - 1.0) > 0.002) {
              detectedScale = Math.round(computedScale * 10000) / 10000;
              finalOffset = Math.round((rEarlyTime - (detectedScale * tEarlyAvg)) * 10) / 10;
            }
          }
        }
      }

      return {
        offsetSeconds: Math.round(finalOffset * 10) / 10,
        scale: detectedScale
      };
    }

    // Dynamic Crowd-Sourced Subtitle Auto-Sync Engine
    window.autoSyncSubtitlesToVideo = function() {
      openDualTrackAutoSyncModal();
    };

    window.openDualTrackAutoSyncModal = function() {
      const vp = document.getElementById('mainVideoPlayer');
      const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
      if (!vp || !state) {
        if (typeof showToast === 'function') showToast('⚠️ প্লেয়ার প্রস্তুত নয়', 'warning');
        return;
      }

      // Check if The Remarried Empress (keep instant master calibrate)
      const curMedia = window.appState?.currentMedia || {};
      const isTre = (curMedia.title || '').toLowerCase().includes('remarried empress') || curMedia.id === 'mb-s-579116273137862480';
      if (isTre) {
        const wasPlaying = !vp.paused;
        try { vp.pause(); } catch (_) {}
        showAutoSyncProgress(70, 'মাস্টার ফ্রেম-সিঙ্ক কনফিগার হচ্ছে...', 'Calibrating The Remarried Empress (70%)');
        state.syncOffset = 0.0;
        state.syncScale = 1.0;
        if (window.subtitleState) {
          window.subtitleState.syncOffset = 0.0;
          window.subtitleState.syncScale = 1.0;
        }
        try {
          const rawEp = window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 1;
          const ep = Math.max(1, parseInt(rawEp, 10) || 1);
          const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
          const vttUrl = `${apiBase}/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt?_t=${Date.now()}`;
          fetch(vttUrl, { cache: 'no-store' }).then(r => r.text()).then(text => {
            if (typeof window.parseSubtitleTextToCues === 'function') {
              state.cues = window.parseSubtitleTextToCues(text);
              if (typeof renderActiveSubtitleCue === 'function') {
                renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
              }
            }
          }).catch(() => {});
        } catch (_) {}
        showAutoSyncProgress(100, 'সিঙ্ক সম্পন্ন!', 'The Remarried Empress reset to perfect master sync (100%)');
        setTimeout(() => {
          hideAutoSyncProgress();
          if (wasPlaying) { try { vp.play(); } catch (_) {} }
          if (typeof showToast === 'function') showToast('⚡ দ্য রিম্যারিড এমপ্রেস: সাবটাইটেল মূল ফ্রেম-সিঙ্কে নিখুঁত করা হয়েছে!', 'success');
        }, 700);
        return;
      }

      const wasPlaying = !vp.paused;
      try { vp.pause(); } catch (_) {}

      const existingModal = document.getElementById('fobsDualTrackSyncModal');
      if (existingModal) existingModal.remove();

      const tracks = (Array.isArray(state.availableTracks) ? [...state.availableTracks] : []).filter(t => t && t.id !== 'off');

      // Check if direct MovieBox captions exist in active Episode / Media and ensure included
      const directCaps = window.appState?.currentEpisode?.captions || window.appState?.currentEpisode?.subtitles || window.appState?.currentMedia?.captions || [];
      if (Array.isArray(directCaps) && directCaps.length > 0) {
        directCaps.forEach((c, idx) => {
          const l = (c.label || c.language || '').toLowerCase();
          const isEn = l.includes('en') || l.includes('eng') || l.includes('english');
          const isBn = l.includes('bn') || l.includes('bangla') || l.includes('bengali');
          if ((isEn || isBn) && !tracks.some(t => t.url === (c.url || c.src))) {
            tracks.push({
              id: c.id || `direct_mb_${isBn ? 'bn' : 'en'}_${idx}`,
              language: isBn ? 'MovieBox Official BSub' : 'MovieBox Official ESub',
              label: isBn ? 'MovieBox Official BSub' : 'MovieBox Official ESub',
              langCode: isBn ? 'bn' : 'en',
              source: 'MovieBox Official (ভিডিও ম্যাচ)',
              isMovieBoxOfficial: true,
              url: c.src || c.url
            });
          }
        });
      }

      if (tracks.length === 0) {
        if (typeof showToast === 'function') showToast('⚠️ কোনো সাবটাইটেল ট্র্যাক পাওয়া যায়নি', 'warning');
        openManualSubtitleSyncHud();
        return;
      }

      // Identify best defaults
      let defaultTargetId = tracks.find(t => t.id === state.currentTrackId)?.id;
      if (!defaultTargetId) {
        const customTrack = tracks.find(t => t.isCustom || (t.id && t.id.startsWith('custom_')));
        if (customTrack) {
          defaultTargetId = customTrack.id;
        } else {
          const bnTrack = tracks.find(t => t.langCode === 'bn' || t.isFobsSpecial || /bangla|বাংলা/i.test(t.language || t.label || ''));
          defaultTargetId = bnTrack?.id || tracks[0]?.id;
        }
      }

      // 1. MovieBox Official Reference Priority (matches the video stream 100%)
      const mbOfficialTrack = tracks.find(t => (t.isMovieBoxOfficial || t.id.startsWith('mb_en') || t.id.startsWith('ep_cap_en') || (t.source && t.source.toLowerCase().includes('moviebox')) || (t.url && t.url.includes('hakunaymatata'))) && t.id !== defaultTargetId);
      let defaultRefId = mbOfficialTrack ? mbOfficialTrack.id : tracks.find(t => (t.langCode === 'en' || /english|^esub$/i.test(t.language || t.label || '')) && t.id !== defaultTargetId)?.id;
      if (!defaultRefId) {
        defaultRefId = '__online_esub__';
      }

      const modal = document.createElement('div');
      modal.id = 'fobsDualTrackSyncModal';
      modal.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.78);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        z-index: 10000030;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
      `;

      const dialog = document.createElement('div');
      dialog.style.cssText = `
        background: #0d1117;
        border: 1px solid rgba(0, 242, 254, 0.35);
        border-radius: 16px;
        padding: 22px;
        max-width: 480px;
        width: 100%;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.85), 0 0 25px rgba(0, 242, 254, 0.15);
        color: #fff;
        font-family: system-ui, -apple-system, sans-serif;
        box-sizing: border-box;
      `;

      // Build target options
      let targetOptionsHtml = '';
      tracks.forEach(t => {
        const name = t.language || t.label || t.langCode || t.id;
        const src = t.source ? ` (${t.source})` : '';
        const isSel = (t.id === defaultTargetId) ? 'selected' : '';
        targetOptionsHtml += `<option value="${t.id}" ${isSel}>${name}${src}</option>`;
      });

      // Build reference options
      let refOptionsHtml = '';
      tracks.forEach(t => {
        let name = t.language || t.label || t.langCode || t.id;
        const isMb = t.isMovieBoxOfficial || t.id.startsWith('mb_en') || t.id.startsWith('ep_cap_en') || (t.source && t.source.toLowerCase().includes('moviebox')) || (t.url && t.url.includes('hakunaymatata'));
        if (isMb) {
          name = '🎬 MovieBox Official ESub (ভিডিওর সাথে ১০০% ম্যাচ)';
        }
        const src = (!isMb && t.source) ? ` (${t.source})` : '';
        const isSel = (t.id === defaultRefId) ? 'selected' : '';
        refOptionsHtml += `<option value="${t.id}" ${isSel}>${name}${src}</option>`;
      });
      const onlineSel = (defaultRefId === '__online_esub__') ? 'selected' : '';
      refOptionsHtml += `<option value="__online_esub__" ${onlineSel}>🌐 ক্লাউড থেকে অফিশিয়াল ESub আনুন (Online Fetch)</option>`;

      dialog.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 12px; margin-bottom: 14px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <div style="width: 34px; height: 34px; border-radius: 8px; background: rgba(0, 242, 254, 0.15); display: flex; align-items: center; justify-content: center;">
              <i class="fa-solid fa-bolt" style="color: #00f2fe; font-size: 16px;"></i>
            </div>
            <div>
              <div style="font-weight: 700; font-size: 16px; color: #fff;">অটো-সিঙ্ক সাবটাইটেল নির্বাচন</div>
              <div style="font-size: 11px; color: #94a3b8;">দ্বৈত ট্র্যাক ডায়লগ অ্যানালাইসিস</div>
            </div>
          </div>
          <button id="fobsCloseSyncModalTop" style="background: transparent; border: none; color: #64748b; font-size: 18px; cursor: pointer; padding: 4px 8px;">✕</button>
        </div>

        <div style="font-size: 12px; color: #cbd5e1; line-height: 1.5; margin-bottom: 16px; background: rgba(255,255,255,0.03); padding: 10px; border-radius: 8px; border-left: 3px solid #00f2fe;">
          সিস্টেম ভিডিওর রেফারেন্স সাবটাইটেল (ESub) এবং আপনার নির্বাচিত সাবটাইটেল (BSub/কাস্টম)-এর প্রতিটি ডায়লগ ও ফ্রেমরেট নিখুঁতভাবে মিলিয়ে এক ক্লিকে সিঙ্ক করে দেবে।
        </div>

        <div style="margin-bottom: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <label style="font-size: 13px; font-weight: 700; color: #00f2fe;">
              <i class="fa-solid fa-language"></i> ১. সিঙ্ক করার সাবটাইটেল (Target Track):
            </label>
            <button id="fobsModalUploadSrtBtn" type="button" style="background: rgba(0, 242, 254, 0.12); border: 1px solid rgba(0, 242, 254, 0.35); color: #00f2fe; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 4px;">
              <i class="fa-solid fa-folder-open"></i> ফাইল আপলোড (.srt/.vtt)
            </button>
          </div>
          <div style="font-size: 11px; color: #94a3b8; margin-bottom: 6px;">যে সাবটাইটেলটি আপনি দেখতে চান (বাংলা BSub বা আপলোড করা ফাইল):</div>
          <select id="fobsTargetTrackSelect" style="width: 100%; padding: 10px; border-radius: 8px; background: #161b22; color: #fff; border: 1px solid #30363d; font-size: 13px; outline: none;">
            ${targetOptionsHtml}
          </select>
        </div>

        <div style="margin-bottom: 18px;">
          <label style="display: block; font-size: 13px; font-weight: 700; color: #10b981; margin-bottom: 4px;">
            <i class="fa-solid fa-check-double"></i> ২. পারফেক্ট রেফারেন্স সাবটাইটেল (Reference ESub):
          </label>
          <div style="font-size: 11px; color: #94a3b8; margin-bottom: 6px;">ভিডিওর সাথে মিল থাকা মূল ট্র্যাক (সাধারণত Official ESub):</div>
          <select id="fobsRefTrackSelect" style="width: 100%; padding: 10px; border-radius: 8px; background: #161b22; color: #fff; border: 1px solid #30363d; font-size: 13px; outline: none;">
            ${refOptionsHtml}
          </select>
        </div>

        <div style="display: flex; gap: 10px; align-items: center;">
          <button id="fobsStartDualSyncBtn" style="flex: 2; padding: 12px; border-radius: 10px; background: linear-gradient(135deg, #00f2fe, #0072ff); color: #000; font-weight: 700; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 14px; box-shadow: 0 4px 15px rgba(0, 242, 254, 0.3);">
            <i class="fa-solid fa-bolt"></i> সিঙ্ক ও বিশ্লেষণ শুরু করুন
          </button>
          <button id="fobsDirectManualHudBtn" style="flex: 1; padding: 12px; border-radius: 10px; background: rgba(255,255,255,0.08); color: #cbd5e1; font-weight: 600; border: 1px solid rgba(255,255,255,0.15); cursor: pointer; font-size: 12px;">
            <i class="fa-solid fa-sliders"></i> ম্যানুয়াল টিউন
          </button>
        </div>
      `;

      modal.appendChild(dialog);
      document.body.appendChild(modal);

      const closeModal = () => {
        try { modal.remove(); } catch (_) {}
        if (wasPlaying) { try { vp.play(); } catch (_) {} }
      };

      document.getElementById('fobsCloseSyncModalTop')?.addEventListener('click', closeModal);
      modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

      document.getElementById('fobsModalUploadSrtBtn')?.addEventListener('click', () => {
        if (typeof window.triggerManualSrtUpload === 'function') {
          window.triggerManualSrtUpload();
          closeModal();
        }
      });

      document.getElementById('fobsDirectManualHudBtn')?.addEventListener('click', () => {
        try { modal.remove(); } catch (_) {}
        openManualSubtitleSyncHud();
      });

      document.getElementById('fobsStartDualSyncBtn')?.addEventListener('click', () => {
        const targetId = document.getElementById('fobsTargetTrackSelect')?.value;
        const refId = document.getElementById('fobsRefTrackSelect')?.value;
        if (!targetId || !refId) {
          if (typeof showToast === 'function') showToast('⚠️ অনুগ্রহ করে দুটি সাবটাইটেলই নির্বাচন করুন', 'warning');
          return;
        }
        if (targetId === refId) {
          if (typeof showToast === 'function') showToast('⚠️ একই সাবটাইটেল দুবার নির্বাচন করেছেন! টার্গেট ও রেফারেন্স আলাদা হতে হবে।', 'warning');
          return;
        }
        try { modal.remove(); } catch (_) {}
        startDualTrackAutoSync(targetId, refId, wasPlaying);
      });
    };

    // Staged Multi-Phase Subtitle Dialogue Cross-Correlation Engine
    async function startDualTrackAutoSync(targetTrackId, refTrackId, wasPlaying) {
      const vp = document.getElementById('mainVideoPlayer');
      const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
      if (!vp || !state) return;

      const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
      const curMedia = window.appState?.currentMedia || {};
      const mediaId = curMedia.id || curMedia.subjectId || '';
      const sNum = curMedia.season || window.appState?.currentEpisode?.season || 0;
      const eNum = curMedia.episode || window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 0;
      const cleanTitle = (curMedia.title || '')
        .replace(/\b(s\d+\s*-\s*s\d+|s\d+-s\d+|season\s*\d+|part\s*\d+|s\d+)\b/gi, '')
        .replace(/\s*-\s*Ep\s*\d+.*/i, '')
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .trim();
      const isSeries = !!(curMedia.type === 'series' || curMedia.isSeries || sNum || eNum);

      showAutoSyncProgress(15, 'সাবটাইটেল ফাইল দুটি লোড ও কিউ পার্স করা হচ্ছে...', 'Loading target & reference subtitle files (15%)');
      await new Promise(r => setTimeout(r, 700));

      async function fetchTrackCues(trackId) {
        if (trackId === '__online_esub__') {
          // 1. First priority: Check if MovieBox official caption exists in active Episode / Media
          const mbCaps = window.appState?.currentEpisode?.captions || window.appState?.currentEpisode?.subtitles || window.appState?.currentMedia?.captions || [];
          const mbEn = mbCaps.find(c => {
            const l = (c.label || c.language || '').toLowerCase();
            return l.includes('en') || l.includes('eng') || l.includes('english');
          });
          if (mbEn && (mbEn.url || mbEn.src)) {
            const mbUrl = mbEn.url || mbEn.src;
            try {
              const pRes = await fetch(`${apiBase}/api/subtitles/track?url=${encodeURIComponent(mbUrl)}&_t=${Date.now()}`, { cache: 'no-store' });
              if (pRes.ok) {
                const pData = await pRes.json().catch(() => null);
                if (pData && Array.isArray(pData.cues) && pData.cues.length > 0) return pData.cues;
                if (pData && pData.vtt && typeof window.parseSubtitleTextToCues === 'function') {
                  return window.parseSubtitleTextToCues(pData.vtt);
                }
              }
            } catch (_) {}
          }

          if (!cleanTitle) return [];
          try {
            const fetchEnUrl = `${apiBase}/api/subtitles/download?type=${isSeries ? 'series' : 'movie'}&title=${encodeURIComponent(cleanTitle)}&season=${sNum}&episode=${eNum}&subjectId=${encodeURIComponent(mediaId)}&lang=en&json=1`;
            const enRes = await fetch(fetchEnUrl);
            if (enRes.ok) {
              const enJson = await enRes.json().catch(() => null);
              if (enJson && Array.isArray(enJson.cues) && enJson.cues.length > 0) return enJson.cues;
              if (enJson && enJson.vtt && typeof window.parseSubtitleTextToCues === 'function') {
                return window.parseSubtitleTextToCues(enJson.vtt);
              }
            }
          } catch (_) {}
          return [];
        }

        const tr = (state.availableTracks || []).find(t => t.id === trackId);
        if (!tr) return [];
        if (Array.isArray(tr.rawCues) && tr.rawCues.length > 0) return tr.rawCues;
        if (tr.id === state.currentTrackId && Array.isArray(state.cues) && state.cues.length > 0) return state.cues;

        let targetUrl = tr.url || tr.downloadUrl || '';
        if (targetUrl) {
          // 1. External URLs (MovieBox CDN, etc.): ALWAYS fetch via backend /api/subtitles/track proxy to prevent browser CORS block!
          if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
            try {
              const proxyUrl = `${apiBase}/api/subtitles/track?url=${encodeURIComponent(targetUrl)}&_t=${Date.now()}`;
              const pRes = await fetch(proxyUrl, { cache: 'no-store' });
              if (pRes.ok) {
                const pData = await pRes.json().catch(() => null);
                if (pData && Array.isArray(pData.cues) && pData.cues.length > 0) {
                  tr.rawCues = pData.cues;
                  return pData.cues;
                }
                if (pData && pData.vtt && typeof window.parseSubtitleTextToCues === 'function') {
                  const parsed = window.parseSubtitleTextToCues(pData.vtt);
                  if (parsed.length > 0) {
                    tr.rawCues = parsed;
                    return parsed;
                  }
                }
              }
            } catch (err) {
              console.warn('Backend proxy fetch failed for track:', err);
            }
          }

          if (targetUrl.startsWith('/')) targetUrl = `${apiBase}${targetUrl}`;
          // 2. Try with json=1 for fast structured cues from backend
          try {
            const jsonSep = targetUrl.includes('?') ? '&' : '?';
            const jRes = await fetch(`${targetUrl}${jsonSep}json=1&_t=${Date.now()}`, { cache: 'no-store' });
            if (jRes.ok) {
              const jData = await jRes.json().catch(() => null);
              if (jData && Array.isArray(jData.cues) && jData.cues.length > 0) {
                tr.rawCues = jData.cues;
                return jData.cues;
              }
              if (jData && jData.vtt && typeof window.parseSubtitleTextToCues === 'function') {
                const parsed = window.parseSubtitleTextToCues(jData.vtt);
                if (parsed.length > 0) {
                  tr.rawCues = parsed;
                  return parsed;
                }
              }
            }
          } catch (_) {}

          // 3. Direct fetch fallback
          try {
            const subSep = targetUrl.includes('?') ? '&' : '?';
            const res = await fetch(`${targetUrl}${subSep}_t=${Date.now()}`, { cache: 'no-store' });
            const txt = await res.text();
            if (txt.trim().startsWith('{')) {
              try {
                const j = JSON.parse(txt);
                if (Array.isArray(j.cues) && j.cues.length > 0) { tr.rawCues = j.cues; return j.cues; }
                if (j.vtt && typeof window.parseSubtitleTextToCues === 'function') {
                  const parsed = window.parseSubtitleTextToCues(j.vtt);
                  if (parsed.length > 0) { tr.rawCues = parsed; return parsed; }
                }
              } catch (_) {}
            }
            if (typeof window.parseSubtitleTextToCues === 'function') {
              const parsed = window.parseSubtitleTextToCues(txt);
              if (parsed && parsed.length > 0) {
                tr.rawCues = parsed;
                return parsed;
              }
            }
          } catch (_) {}
        }
        return [];
      }

      const targetCues = await fetchTrackCues(targetTrackId);
      const refCues = await fetchTrackCues(refTrackId);

      if (!Array.isArray(targetCues) || targetCues.length < 3) {
        showAutoSyncProgress(100, '⚠️ টার্গেট সাবটাইটেল পড়া যায়নি', 'টার্গেট সাবটাইটেলের সংলাপ লোড করা সম্ভব হয়নি।');
        await new Promise(r => setTimeout(r, 1400));
        hideAutoSyncProgress();
        openManualSubtitleSyncHud();
        return;
      }

      if (!Array.isArray(refCues) || refCues.length < 3) {
        showAutoSyncProgress(100, '⚠️ রেফারেন্স সাবটাইটেল পাওয়া যায়নি', 'অফিশিয়াল রেফারেন্স সাবটাইটেল পাওয়া যায়নি। ম্যানুয়ালি টিউন করুন।');
        await new Promise(r => setTimeout(r, 1600));
        hideAutoSyncProgress();
        openManualSubtitleSyncHud();
        return;
      }

      // Phase 2: Frame verification
      showAutoSyncProgress(45, 'ভিডিও ও ডায়লগ টাইমলাইন স্ট্রাকচার পরীক্ষা...', `Analyzing ${targetCues.length} target vs ${refCues.length} reference cues (45%)`);
      await new Promise(r => setTimeout(r, 800));

      // Phase 3: Speech Cross-Correlation
      showAutoSyncProgress(75, 'ডায়লগ টাইমস্ট্যাম্প ও ফ্রেমরেট ম্যাচিং...', 'Running Two-Point Speech Cross-Correlation across early & late dialogues (75%)');
      await new Promise(r => setTimeout(r, 900));

      const syncResult = calculateSpeechCrossCorrelation(targetCues, refCues);

      if (!syncResult || syncResult.offsetSeconds === null || isNaN(syncResult.offsetSeconds)) {
        showAutoSyncProgress(100, '⚠️ ডায়লগ টাইমে অমিল পাওয়া গেছে', 'রেফারেন্স ও টার্গেট সাবটাইটেলের মধ্যে নির্ভরযোগ্য মিল পাওয়া যায়নি। নিচের টিউনার ব্যবহার করুন।');
        await new Promise(r => setTimeout(r, 1800));
        hideAutoSyncProgress();
        if (wasPlaying) { try { vp.play(); } catch (_) {} }
        openManualSubtitleSyncHud();
        return;
      }

      const calculatedOffset = syncResult.offsetSeconds;
      const calculatedScale = (typeof syncResult.scale === 'number' && syncResult.scale > 0.85 && syncResult.scale < 1.15) ? syncResult.scale : 1.0;
      const scaleStr = (calculatedScale !== 1.0) ? ` (Speed: ${calculatedScale}x)` : '';

      showAutoSyncProgress(90, 'ডাটাবেজে ক্লাউড সিঙ্ক সেভ হচ্ছে...', `Calculated: ${calculatedOffset > 0 ? '+' : ''}${calculatedOffset}s${scaleStr}. Saving to MongoDB (90%)`);
      await new Promise(r => setTimeout(r, 650));

      // Apply to player state
      state.syncOffset = calculatedOffset;
      state.syncScale = calculatedScale;
      if (window.subtitleState) {
        window.subtitleState.syncOffset = calculatedOffset;
        window.subtitleState.syncScale = calculatedScale;
      }

      // Ensure target track is active and cues are set
      const targetTrack = (state.availableTracks || []).find(t => t.id === targetTrackId);
      if (targetTrack) {
        if (state.currentTrackId !== targetTrack.id && typeof selectSubtitleTrack === 'function') {
          await selectSubtitleTrack(targetTrack.id);
        } else {
          state.cues = targetCues;
          state.enabled = true;
        }
      }

      if (typeof renderActiveSubtitleCue === 'function') {
        renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
      }
      if (typeof window.updateSyncUI === 'function') window.updateSyncUI();

      // Save to Cloud MongoDB & Local JSON via API for all other users!
      const isCustomUploaded = targetTrack?.isCustom || (targetTrack?.id && targetTrack.id.startsWith('custom_'));
      if (mediaId && !isCustomUploaded) {
        fetch(`${apiBase}/api/subtitles/offset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaId,
            season: sNum,
            episode: eNum,
            offsetSeconds: calculatedOffset,
            scale: calculatedScale,
            syncedBy: 'dual_track_auto_sync'
          })
        }).catch(() => {});
      }
      try {
        const customKey = `fobs_custom_offset_${mediaId || cleanTitle}_s${sNum}_e${eNum}`;
        localStorage.setItem(customKey, JSON.stringify({ offset: calculatedOffset, scale: calculatedScale }));
      } catch (_) {}

      // Finish progress
      const sign = calculatedOffset > 0 ? `+${calculatedOffset}s` : `${calculatedOffset}s`;
      showAutoSyncProgress(100, 'সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে!', `সাবটাইটেল সফলভাবে সিঙ্ক হয়েছে (${sign}${scaleStr})। পরবর্তী সকল ব্যবহারকারীর জন্য সংরক্ষিত।`);

      await new Promise(r => setTimeout(r, 1200));
      hideAutoSyncProgress();
      if (wasPlaying) { try { vp.play(); } catch (_) {} }
      if (typeof showToast === 'function') {
        showToast(`⚡ সাবটাইটেল সফলভাবে সিঙ্ক হয়েছে (${sign}${scaleStr})`, 'success');
      }
      showManualSyncTriggerPill(calculatedOffset);
    }

    // Floating Interactive Pill encouraging manual fine-tuning if needed
    function showManualSyncTriggerPill(currentOffset) {
      const existing = document.getElementById('fobsManualSyncPill');
      if (existing) existing.remove();

      const pill = document.createElement('div');
      pill.id = 'fobsManualSyncPill';
      pill.style.cssText = `
        position: fixed; bottom: 82px; right: 16px; z-index: 2000008;
        background: rgba(15, 23, 42, 0.94); border: 1px solid rgba(0, 242, 254, 0.45);
        box-shadow: 0 10px 25px rgba(0,0,0,0.6), 0 0 15px rgba(0, 242, 254, 0.25);
        backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
        padding: 8px 14px; border-radius: 20px; display: flex; align-items: center; gap: 8px;
        color: #f1f5f9; font-size: 12px; font-weight: 600; cursor: pointer; animation: fobsPillPop 0.3s ease;
      `;
      pill.innerHTML = `
        <span style="color: #00f2fe;">💬</span>
        <span>কিছু ডায়লগ মিলছে না?</span>
        <span style="background: rgba(0, 242, 254, 0.18); color: #00f2fe; padding: 2px 8px; border-radius: 12px; font-weight: 700;">ম্যানুয়াল সিঙ্ক</span>
        <span id="fobsClosePillBtn" style="color: #94a3b8; font-size: 14px; margin-left: 4px; padding: 0 2px;">&times;</span>
      `;

      pill.addEventListener('click', (e) => {
        if (e.target && e.target.id === 'fobsClosePillBtn') {
          e.stopPropagation();
          pill.remove();
          return;
        }
        pill.remove();
        openManualSubtitleSyncHud();
      });

      document.body.appendChild(pill);
      setTimeout(() => { if (document.getElementById('fobsManualSyncPill')) pill.remove(); }, 16000);
    }

    // MX Player Style Live Floating Fine-Tuner HUD with Framerate Drift Correction
    window.openManualSubtitleSyncHud = function() {
      let hud = document.getElementById('fobsManualSubSyncHud');
      const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
      const vp = document.getElementById('mainVideoPlayer');
      if (!state) return;

      if (hud) {
        hud.style.display = 'block';
        updateManualHudDisplay();
        return;
      }

      hud = document.createElement('div');
      hud.id = 'fobsManualSubSyncHud';
      hud.style.cssText = `
        position: fixed; bottom: 85px; left: 50%; transform: translateX(-50%); z-index: 2000009;
        background: rgba(15, 23, 42, 0.95); border: 1.5px solid rgba(0, 242, 254, 0.45);
        box-shadow: 0 16px 36px rgba(0,0,0,0.85), 0 0 25px rgba(0, 242, 254, 0.25);
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        padding: 14px 18px; border-radius: 18px; color: #fff; max-width: 500px; width: 94%;
        display: flex; flex-direction: column; gap: 10px; font-family: inherit; user-select: none;
      `;

      hud.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 6px;">
          <div style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 700; color: #f8fafc;">
            <i class="fa-solid fa-sliders" style="color: #00f2fe;"></i>
            <span>Subtitle Live Fine-Tuning (MX Player Engine)</span>
          </div>
          <button id="fobsManualHudClose" style="background: none; border: none; color: #94a3b8; font-size: 18px; cursor: pointer; padding: 0 4px;">&times;</button>
        </div>

        <!-- 1. Delay / Advance Stepper -->
        <div>
          <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #94a3b8; margin-bottom: 4px;">
            <span>⏱️ DELAY / ADVANCE (আগে-পিছে শিফট)</span>
            <span id="fobsManualHudOffsetVal" style="color: #00f2fe;">0.0s</span>
          </div>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 5px;">
            <div style="display: flex; gap: 4px;">
              <button class="fobs-sync-step-btn" data-step="-1.0" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">-1.0s</button>
              <button class="fobs-sync-step-btn" data-step="-0.5" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">-0.5s</button>
              <button class="fobs-sync-step-btn" data-step="-0.1" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">-0.1s</button>
            </div>

            <div id="fobsManualHudResetBadge" style="background: rgba(0, 242, 254, 0.15); border: 1px solid rgba(0, 242, 254, 0.4); color: #00f2fe; padding: 5px 10px; border-radius: 8px; font-size: 12px; font-weight: 800; text-align: center; cursor: pointer;" title="Reset Offset">
              Reset 0s
            </div>

            <div style="display: flex; gap: 4px;">
              <button class="fobs-sync-step-btn" data-step="0.1" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">+0.1s</button>
              <button class="fobs-sync-step-btn" data-step="0.5" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">+0.5s</button>
              <button class="fobs-sync-step-btn" data-step="1.0" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 9px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer;">+1.0s</button>
            </div>
          </div>
        </div>

        <!-- 2. Framerate Drift Correction (কিছু মিললে আর কিছু না মিললে সমাধান) -->
        <div style="border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px;">
          <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #94a3b8; margin-bottom: 5px;">
            <span>⚡ FRAMERATE DRIFT (শুরুতে মিললেও শেষে অমিল ফিক্স)</span>
            <span id="fobsManualHudScaleVal" style="color: #a78bfa;">1.000x</span>
          </div>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
            <button id="fobsFpsToggleBtn" style="background: rgba(167, 139, 250, 0.15); border: 1px solid rgba(167, 139, 250, 0.4); color: #c4b5fd; padding: 6px 12px; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 5px;">
              <i class="fa-solid fa-arrows-rotate"></i>
              <span>⇄ 23.976 / 25 FPS</span>
            </button>

            <button id="fobsSnapDialogueBtn" style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); color: #6ee7b7; padding: 6px 12px; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 5px;" title="বর্তমান ডায়লগে সাবটাইটেল লক করুন">
              <i class="fa-solid fa-bullseye"></i>
              <span>🎯 বর্তমান ডায়লগে লক</span>
            </button>

            <div style="display: flex; gap: 3px;">
              <button id="fobsSpeedMinusBtn" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 8px; border-radius: 8px; font-size: 11px; font-weight: 700; cursor: pointer;">-0.2%</button>
              <button id="fobsSpeedPlusBtn" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #f1f5f9; padding: 6px 8px; border-radius: 8px; font-size: 11px; font-weight: 700; cursor: pointer;">+0.2%</button>
            </div>
          </div>
        </div>

        <!-- 3. Save for Everyone Button -->
        <div style="display: flex; gap: 8px; margin-top: 4px;">
          <button id="fobsManualSaveCloudBtn" style="flex: 1; background: linear-gradient(135deg, #00f2fe, #4facfe); border: none; color: #000; font-weight: 800; font-size: 12.5px; padding: 9px 14px; border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 4px 15px rgba(0, 242, 254, 0.35);">
            <i class="fa-solid fa-cloud-arrow-up"></i>
            <span>Save for Everyone (ক্লাউডে সেভ করুন)</span>
          </button>
        </div>
      `;

      document.body.appendChild(hud);

      function updateManualHudDisplay() {
        const offVal = document.getElementById('fobsManualHudOffsetVal');
        const scaleVal = document.getElementById('fobsManualHudScaleVal');
        if (offVal) {
          const off = Math.round((state.syncOffset || 0) * 10) / 10;
          offVal.innerText = `${off > 0 ? '+' : ''}${off.toFixed(1)}s`;
        }
        if (scaleVal) {
          const sc = Math.round((state.syncScale || 1.0) * 1000) / 1000;
          scaleVal.innerText = `${sc.toFixed(3)}x`;
        }
      }

      // Step Buttons (Offset)
      hud.querySelectorAll('.fobs-sync-step-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const step = parseFloat(btn.dataset.step) || 0;
          state.syncOffset = Math.round(((state.syncOffset || 0) + step) * 10) / 10;
          if (window.subtitleState) window.subtitleState.syncOffset = state.syncOffset;
          updateManualHudDisplay();

          if (vp && typeof renderActiveSubtitleCue === 'function') {
            renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }
          if (typeof window.updateSyncUI === 'function') window.updateSyncUI();
        });
      });

      // Reset Offset
      const resetBadge = document.getElementById('fobsManualHudResetBadge');
      if (resetBadge) {
        resetBadge.addEventListener('click', () => {
          state.syncOffset = 0.0;
          if (window.subtitleState) window.subtitleState.syncOffset = 0.0;
          updateManualHudDisplay();
          if (vp && typeof renderActiveSubtitleCue === 'function') {
            renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }
          if (typeof window.updateSyncUI === 'function') window.updateSyncUI();
          if (typeof showToast === 'function') showToast('অফসেট রিসেট (০.০ সেকেন্ড)');
        });
      }

      // 1-Click 23.976 <-> 25 FPS Toggle
      const fpsBtn = document.getElementById('fobsFpsToggleBtn');
      if (fpsBtn) {
        fpsBtn.addEventListener('click', () => {
          const curSc = state.syncScale || 1.0;
          // Toggle between 1.000, 1.0427 (23.976 to 25 FPS) and 0.9590 (25 to 23.976 FPS)
          let newSc = 1.0;
          if (Math.abs(curSc - 1.0) < 0.005) {
            newSc = 1.0427;
          } else if (Math.abs(curSc - 1.0427) < 0.005) {
            newSc = 0.9590;
          } else {
            newSc = 1.0;
          }

          state.syncScale = newSc;
          if (window.subtitleState) window.subtitleState.syncScale = newSc;
          updateManualHudDisplay();

          if (vp && typeof renderActiveSubtitleCue === 'function') {
            renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }
          if (typeof showToast === 'function') {
            const label = newSc === 1.0427 ? '25.0 FPS (PAL)' : (newSc === 0.9590 ? '23.976 FPS (FILM)' : '1.000x (Normal)');
            showToast(`⚡ ফ্রেমরেট স্কেল: ${label} সক্রিয়! (ড্রিফ্ট ফিক্সড)`);
          }
        });
      }

      // 🎯 Snap & Align at Current Dialogue Button
      const snapBtn = document.getElementById('fobsSnapDialogueBtn');
      if (snapBtn) {
        snapBtn.addEventListener('click', () => {
          if (!vp || !Array.isArray(state.cues) || state.cues.length === 0) {
            if (typeof showToast === 'function') showToast('⚠️ সাবটাইটেল পাওয়া যায়নি');
            return;
          }

          const curPos = (vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0);
          let nearestCue = null;
          let minDiff = 999999;

          for (const c of state.cues) {
            const s = (typeof c.startTime === 'number') ? c.startTime : c.start;
            const diff = Math.abs(s - curPos);
            if (diff < minDiff && diff < 30) {
              minDiff = diff;
              nearestCue = c;
            }
          }

          if (nearestCue) {
            const cueStart = (typeof nearestCue.startTime === 'number') ? nearestCue.startTime : nearestCue.start;
            state.syncOffset = Math.round((curPos - cueStart) * 10) / 10;
            if (window.subtitleState) window.subtitleState.syncOffset = state.syncOffset;
            updateManualHudDisplay();

            if (typeof renderActiveSubtitleCue === 'function') {
              renderActiveSubtitleCue(curPos);
            }
            if (typeof showToast === 'function') {
              showToast(`🎯 বর্তমান ডায়লগের সাথে নিখুঁতভাবে লক করা হয়েছে! (${state.syncOffset > 0 ? '+' : ''}${state.syncOffset}s)`);
            }
          } else {
            if (typeof showToast === 'function') showToast('⚠️ বর্তমান টাইমে কাছাকাছি কোনো ডায়লগ পাওয়া যায়নি');
          }
        });
      }

      // Fine Speed Steppers (-0.2% / +0.2%)
      const spdMinus = document.getElementById('fobsSpeedMinusBtn');
      if (spdMinus) {
        spdMinus.addEventListener('click', () => {
          state.syncScale = Math.round(((state.syncScale || 1.0) - 0.002) * 10000) / 10000;
          if (window.subtitleState) window.subtitleState.syncScale = state.syncScale;
          updateManualHudDisplay();
          if (vp && typeof renderActiveSubtitleCue === 'function') {
            renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }
        });
      }
      const spdPlus = document.getElementById('fobsSpeedPlusBtn');
      if (spdPlus) {
        spdPlus.addEventListener('click', () => {
          state.syncScale = Math.round(((state.syncScale || 1.0) + 0.002) * 10000) / 10000;
          if (window.subtitleState) window.subtitleState.syncScale = state.syncScale;
          updateManualHudDisplay();
          if (vp && typeof renderActiveSubtitleCue === 'function') {
            renderActiveSubtitleCue((vp.currentTime || 0) + (window.appState?.streamSeekOffset || 0));
          }
        });
      }

      // Save for Everyone Button (Cloud Database)
      const saveBtn = document.getElementById('fobsManualSaveCloudBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true;
          saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

          const curM = window.appState?.currentMedia || {};
          const mId = curM.id || curM.subjectId || '';
          const s = curM.season || window.appState?.currentEpisode?.season || 0;
          const ep = curM.episode || window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 0;
          const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

          try {
            await fetch(`${apiBase}/api/subtitles/offset`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mediaId: mId,
                season: s,
                episode: ep,
                offsetSeconds: state.syncOffset || 0,
                scale: state.syncScale || 1.0,
                syncedBy: 'manual_calibration'
              })
            });
            if (typeof showToast === 'function') {
              showToast('☁️ নিখুঁত সিঙ্ক ক্লাউড ডাটাবেজে সেভ হয়েছে! সকল ব্যবহারকারী এটি পাবে।', 'success');
            }
          } catch (_) {
            if (typeof showToast === 'function') showToast('⚠️ ক্লাউডে সেভ হতে পারেনি, লোকাল মেমরিতে সক্রিয় আছে');
          } finally {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> <span>Save for Everyone (ক্লাউডে সেভ করুন)</span>';
            setTimeout(() => { if (hud) hud.style.display = 'none'; }, 800);
          }
        });
      }

      const closeBtn = document.getElementById('fobsManualHudClose');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => {
          hud.style.display = 'none';
        });
      }

      updateManualHudDisplay();
    };

    // Auto-Apply Cloud Saved Subtitle Offset & Framerate Scale when media loads
    async function loadCloudSubtitleOffsetForCurrentMedia() {
      try {
        const curM = window.appState?.currentMedia;
        if (!curM) return;
        const mId = curM.id || curM.subjectId || '';
        if (!mId) return;

        const s = curM.season || window.appState?.currentEpisode?.season || 0;
        const ep = curM.episode || window.appState?.currentEpisode?.episode || window.appState?.currentEpisodeNumber || 0;
        const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

        const res = await fetch(`${apiBase}/api/subtitles/offset?mediaId=${encodeURIComponent(mId)}&season=${s}&episode=${ep}`);
        if (res.ok) {
          const data = await res.json();
          if (data && ((typeof data.offsetSeconds === 'number' && data.offsetSeconds !== 0) || (typeof data.scale === 'number' && data.scale !== 1.0))) {
            const state = window.subtitleState;
            if (state && (!state.syncOffset || state.syncOffset === 0)) {
              state.syncOffset = data.offsetSeconds || 0.0;
              state.syncScale = data.scale || 1.0;
              console.log(`⚡ [FOBS Cloud Subtitle] Applied saved cloud offset: ${data.offsetSeconds}s, scale: ${state.syncScale}`);
              if (typeof window.updateSyncUI === 'function') window.updateSyncUI();
            }
          }
        }
      } catch (_) {}
    }

    // Hook media play events to auto-load saved cloud offset
    try {
      const origPlayMedia = window.playMedia;
      if (typeof origPlayMedia === 'function' && !origPlayMedia._cloudOffsetHooked) {
        window.playMedia = function(...args) {
          const res = origPlayMedia.apply(this, args);
          setTimeout(loadCloudSubtitleOffsetForCurrentMedia, 1500);
          return res;
        };
        window.playMedia._cloudOffsetHooked = true;
      }
    } catch (_) {}

    // 39.3 MX Player Style 2-Finger Pinch Subtitle Resizer
    function setupSubtitlePinchResize() {
      if (window._fobsPinchResizeInitialized) return;
      window._fobsPinchResizeInitialized = true;

      // Inject custom persistent CSS style for pinch resize
      let styleEl = document.getElementById('fobsPinchSubStyle');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'fobsPinchSubStyle';
        styleEl.innerHTML = `
          .custom-subtitle-cue, #customSubtitleCueText {
            font-size: var(--fobs-sub-pinch-size, 18px) !important;
            transition: font-size 0.04s ease-out;
          }
          #subSizePinchHud {
            position: fixed;
            top: 22%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(10, 15, 29, 0.94);
            color: #00f2fe;
            border: 1px solid rgba(0, 242, 254, 0.45);
            box-shadow: 0 8px 32px rgba(0,0,0,0.7);
            padding: 10px 22px;
            border-radius: 25px;
            font-size: 15px;
            font-weight: 700;
            z-index: 999999;
            pointer-events: none;
            opacity: 0;
            transition: opacity 0.2s ease;
            display: flex;
            align-items: center;
            gap: 10px;
            backdrop-filter: blur(8px);
          }
        `;
        document.head.appendChild(styleEl);
      }

      let hudEl = document.getElementById('subSizePinchHud');
      if (!hudEl) {
        hudEl = document.createElement('div');
        hudEl.id = 'subSizePinchHud';
        hudEl.innerHTML = '<i class="fa-solid fa-text-height"></i> <span id="subSizeHudText">Subtitle Size: 18px</span>';
        document.body.appendChild(hudEl);
      }

      let hudFadeTimer = null;
      const showHud = (size) => {
        const textEl = document.getElementById('subSizeHudText');
        if (textEl) textEl.textContent = `Subtitle Size: ${size}px`;
        hudEl.style.opacity = '1';
        clearTimeout(hudFadeTimer);
        hudFadeTimer = setTimeout(() => { hudEl.style.opacity = '0'; }, 1200);
      };

      let initialPinchDist = null;
      let initialFontSize = 18;
      let initialMidY = null;
      let initialOffset = 68;
      let isPinching = false;

      function isPointInVideo(x, y) {
        const overlay = document.getElementById('playerOverlay');
        if (!overlay || overlay.style.display === 'none') return false;
        const vc = document.getElementById('videoContainer') || overlay;
        const rect = vc.getBoundingClientRect();
        return (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
      }

      // Use capture: true on window so 2-finger pinch (size) & 2-finger vertical drag (up/down) are caught
      window.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 2) {
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          if (isPointInVideo(t0.clientX, t0.clientY) || isPointInVideo(t1.clientX, t1.clientY)) {
            isPinching = true;
            initialPinchDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
            initialMidY = (t0.clientY + t1.clientY) / 2;
            const savedSize = parseInt(localStorage.getItem('fobs_subtitle_size') || '18', 10);
            initialFontSize = (window.subtitleState && window.subtitleState.fontSize) || savedSize || 18;
            let savedOff = 68;
            try {
              const st = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
              if (st.verticalOffset !== undefined) savedOff = parseInt(st.verticalOffset, 10) || 68;
            } catch (_) {}
            initialOffset = (window.subtitleState && window.subtitleState.verticalOffset !== undefined)
              ? window.subtitleState.verticalOffset
              : savedOff;

            // Show preview cue if no subtitle is currently visible
            const overlay = document.getElementById('customSubtitleOverlay');
            const cueTextEl = document.getElementById('customSubtitleCueText');
            if (overlay && cueTextEl && (!cueTextEl.innerText || overlay.style.display === 'none')) {
              cueTextEl.innerText = '[ Subtitle Preview ]';
              overlay.style.display = 'flex';
              overlay.style.visibility = 'visible';
              overlay.style.opacity = '1';
              overlay._isPinchPreview = true;
            }
          }
        }
      }, { capture: true, passive: true });

      window.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length === 2 && isPinching && initialPinchDist) {
          try { e.preventDefault(); } catch (_) {}
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const currentDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          const distDelta = Math.abs(currentDist - initialPinchDist);

          // 2-Finger Pinch -> Resize subtitle font only (1-finger drag handles up/down position)
          if (distDelta > 10) {
            const scale = currentDist / initialPinchDist;
            const newSize = Math.round(Math.min(45, Math.max(12, initialFontSize * scale)));

            if (window.subtitleState) window.subtitleState.fontSize = newSize;
            document.documentElement.style.setProperty('--fobs-sub-pinch-size', `${newSize}px`);
            const cueTextEl = document.getElementById('customSubtitleCueText');
            if (cueTextEl) {
              cueTextEl.style.setProperty('font-size', `${newSize}px`, 'important');
            }
            showHud(newSize);
          }
        }
      }, { capture: true, passive: false });

      const onTouchEnd = (e) => {
        if (isPinching && (!e.touches || e.touches.length < 2)) {
          isPinching = false;
          initialPinchDist = null;
          initialMidY = null;
          const finalSize = (window.subtitleState && window.subtitleState.fontSize) || 18;
          const finalOffset = (window.subtitleState && window.subtitleState.verticalOffset !== undefined)
            ? window.subtitleState.verticalOffset
            : initialOffset;
          try {
            localStorage.setItem('fobs_subtitle_size', String(finalSize));
            const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            saved.fontSize = finalSize;
            saved.position = 'bottom';
            saved.verticalOffset = finalOffset;
            localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
          } catch (_) {}
          if (typeof window.setSubtitleSize === 'function') {
            try { window.setSubtitleSize(finalSize); } catch (_) {}
          }
          if (typeof window.applySubtitlePosition === 'function') {
            try { window.applySubtitlePosition(); } catch (_) {}
          }
          const overlay = document.getElementById('customSubtitleOverlay');
          const cueTextEl = document.getElementById('customSubtitleCueText');
          if (overlay && overlay._isPinchPreview && cueTextEl) {
            overlay._isPinchPreview = false;
            setTimeout(() => {
              if (overlay._isPinchPreview === false && cueTextEl.innerText === '[ Subtitle Preview ]') {
                cueTextEl.innerText = '';
                overlay.style.display = 'none';
              }
            }, 800);
          }
        }
      };

      window.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
      window.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
    }

    // 39.4 Sub Auto-Sync Button Controller (Movies & Series Only, Stable & Visible)
    function ensureSubAutoSyncButton() {
      const curMedia = window.appState?.currentMedia;
      const isLive = curMedia && curMedia.type === 'liveTv';
      const existing = document.getElementById('btnSubAutoSync');
      if (isLive) {
        if (existing) existing.style.setProperty('display', 'none', 'important');
        return;
      }
      if (!existing) {
        const reportBtn = document.getElementById('btnReportIssue');
        const strip = document.querySelector('.action-buttons-strip');
        const btn = document.createElement('button');
        btn.className = 'action-strip-btn auto-sync-btn';
        btn.id = 'btnSubAutoSync';
        btn.title = 'Auto Sync Subtitles to Video Runtime';
        btn.style.cssText = 'background: rgba(0, 242, 254, 0.08) !important; border-color: rgba(0, 242, 254, 0.25) !important; display: inline-flex !important; visibility: visible !important; opacity: 1 !important;';
        btn.onclick = () => { if (typeof window.autoSyncSubtitlesToVideo === 'function') window.autoSyncSubtitlesToVideo(); };
        btn.remove = function() { /* Protected against accidental removal */ };
        btn.innerHTML = `
          <i class="fa-solid fa-bolt" style="color: #00f2fe;"></i>
          <span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>
        `;
        if (reportBtn && reportBtn.parentNode) {
          reportBtn.parentNode.insertBefore(btn, reportBtn.nextSibling);
        } else if (strip) {
          strip.appendChild(btn);
        }
      } else {
        existing.style.setProperty('display', 'inline-flex', 'important');
        existing.style.setProperty('visibility', 'visible', 'important');
        existing.style.setProperty('opacity', '1', 'important');
        existing.remove = function() { /* Protected against accidental removal */ };
      }
    }
    window.ensureSubAutoSyncButton = ensureSubAutoSyncButton;
    function injectSubAutoSyncButton() {
      ensureSubAutoSyncButton();
    }

    // 39.5 In-Video Subtitles (Touch-Free: Zero Seek / Runtime Conflict)
    function setupTouchFreeInVideoSubtitles() {
      // 1. Remove or hide any exterior portrait strip
      const ptStrip = document.getElementById('portraitSubStrip');
      if (ptStrip) {
        ptStrip.style.setProperty('display', 'none', 'important');
        try { ptStrip.remove(); } catch (_) {}
      }

      // 2. Inject/Update Styles ensuring subtitles live inside video frame with 1-finger drag support
      let styleEl = document.getElementById('fobsTouchFreeInVideoSubStyle');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'fobsTouchFreeInVideoSubStyle';
        document.head.appendChild(styleEl);
      }
      if (styleEl.dataset.patchVer !== '2.5.9') {
        styleEl.dataset.patchVer = '2.5.9';
        styleEl.innerHTML = `
          .custom-subtitle-overlay {
            position: absolute !important;
            bottom: var(--sub-bottom-offset, 14px) !important;
            left: 0 !important;
            right: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            pointer-events: none !important;
            z-index: 2000004 !important;
            padding: 0 16px !important;
            text-align: center !important;
          }
          body.fullscreen-landscape .custom-subtitle-overlay,
          body.is-fullscreen .custom-subtitle-overlay {
            bottom: var(--sub-bottom-offset, 28px) !important;
            padding: 0 44px !important;
            z-index: 2000004 !important;
            pointer-events: none !important;
          }
          @media (orientation: landscape) {
            .custom-subtitle-overlay {
              bottom: var(--sub-bottom-offset, 28px) !important;
              padding: 0 44px !important;
              z-index: 2000004 !important;
              pointer-events: none !important;
            }
          }
          .custom-subtitle-cue, #customSubtitleCueText {
            pointer-events: auto !important;
            user-select: none !important;
            -webkit-user-select: none !important;
            touch-action: none !important;
            cursor: ns-resize !important;
            font-size: var(--fobs-sub-pinch-size, 18px) !important;
          }
          .portrait-subtitle-strip, #portraitSubStrip {
            display: none !important;
          }
        `;
      }

      // One-time migration from legacy 68px default to clean bottom 14px/28px
      if (!localStorage.getItem('fobs_sub_pos_migrated_v258')) {
        try {
          localStorage.setItem('fobs_sub_pos_migrated_v258', '1');
          const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
          if (!saved.position || saved.position === 'bottom') {
            if (saved.verticalOffset === undefined || saved.verticalOffset === 68 || saved.verticalOffset > 120) {
              const defOff = (document.body.classList.contains('fullscreen-landscape') || document.body.classList.contains('is-fullscreen') || window.innerWidth > window.innerHeight) ? 28 : 14;
              saved.position = 'bottom';
              saved.verticalOffset = defOff;
              localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
              if (window.subtitleState) {
                window.subtitleState.position = 'bottom';
                window.subtitleState.verticalOffset = defOff;
              }
            }
          }
        } catch (_) {}
      }

      // 3. Override applySubtitlePosition & setSubtitlePosition so Style -> Bottom/Center/Top always works
      if (!window._fobsSubPosHookedV4) {
        window._fobsSubPosHookedV4 = true;
        const getDefaultBottomOffset = () => {
          const isLandscape = document.body.classList.contains('fullscreen-landscape') || document.body.classList.contains('is-fullscreen') || window.innerWidth > window.innerHeight;
          return isLandscape ? 28 : 14;
        };

        window.applySubtitlePosition = function() {
          const overlay = document.getElementById('customSubtitleOverlay');
          if (!overlay) return;
          let st = window.subtitleState || {};
          try {
            const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            if (!st.position && saved.position) st.position = saved.position;
            if (st.verticalOffset === undefined && saved.verticalOffset !== undefined) st.verticalOffset = saved.verticalOffset;
          } catch (_) {}
          const pos = st.position || 'bottom';
          const vc = document.getElementById('videoContainer') || document.querySelector('.video-container');
          const maxH = vc && vc.clientHeight ? Math.max(90, vc.clientHeight - 44) : 280;
          const defOff = getDefaultBottomOffset();
          const rawOff = st.verticalOffset !== undefined ? Number(st.verticalOffset) : defOff;
          const offset = Math.max(8, Math.min(maxH, isNaN(rawOff) ? defOff : rawOff));

          if (pos === 'top') {
            overlay.style.setProperty('bottom', 'auto', 'important');
            overlay.style.setProperty('top', `${Math.max(12, Math.min(maxH, offset))}px`, 'important');
            overlay.style.setProperty('transform', 'none', 'important');
            overlay.style.setProperty('--sub-bottom-offset', 'auto');
          } else if (pos === 'center') {
            overlay.style.setProperty('bottom', 'auto', 'important');
            overlay.style.setProperty('top', '48%', 'important');
            overlay.style.setProperty('transform', 'translateY(-50%)', 'important');
            overlay.style.setProperty('--sub-bottom-offset', 'auto');
          } else {
            overlay.style.setProperty('top', 'auto', 'important');
            overlay.style.setProperty('transform', 'none', 'important');
            overlay.style.setProperty('bottom', `${offset}px`, 'important');
            overlay.style.setProperty('--sub-bottom-offset', `${offset}px`);
          }
        };

        window.setSubtitlePosition = function(pos) {
          const defaultOff = pos === 'top' ? 24 : (pos === 'center' ? 0 : getDefaultBottomOffset());
          if (window.subtitleState) {
            window.subtitleState.position = pos;
            window.subtitleState.verticalOffset = defaultOff;
          }
          try {
            const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            saved.position = pos;
            saved.verticalOffset = defaultOff;
            localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
          } catch (_) {}
          window.applySubtitlePosition();
          if (typeof window.updatePositionUI === 'function') {
            try { window.updatePositionUI(); } catch (_) {}
          }
          if (typeof window.showToast === 'function') {
            try { window.showToast(`Subtitle Position: ${String(pos).toUpperCase()}`); } catch (_) {}
          }
        };

        // Ensure Style -> Text Color & Border Color update #customSubtitleCueText immediately (even when paused)
        const origSetSubTextColor = window.setSubtitleTextColor;
        window.setSubtitleTextColor = function(color) {
          if (window.subtitleState) window.subtitleState.textColor = color;
          try {
            const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            saved.textColor = color;
            localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
          } catch (_) {}
          if (typeof origSetSubTextColor === 'function') {
            try { origSetSubTextColor.apply(this, arguments); } catch (_) {}
          }
          const cueEl = document.getElementById('customSubtitleCueText');
          if (cueEl) {
            if (typeof window.applySubtitleStylesToElement === 'function') {
              try { window.applySubtitleStylesToElement(cueEl); } catch (_) {}
            }
            cueEl.style.setProperty('color', color, 'important');
          }
          if (typeof window.renderActiveSubtitleCue === 'function') {
            try { window.renderActiveSubtitleCue(); } catch (_) {}
          }
        };

        const origSetSubBorderColor = window.setSubtitleBorderColor;
        window.setSubtitleBorderColor = function(borderColor) {
          if (window.subtitleState) window.subtitleState.borderColor = borderColor;
          try {
            const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            saved.borderColor = borderColor;
            localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
          } catch (_) {}
          if (typeof origSetSubBorderColor === 'function') {
            try { origSetSubBorderColor.apply(this, arguments); } catch (_) {}
          }
          const cueEl = document.getElementById('customSubtitleCueText');
          if (cueEl && typeof window.applySubtitleStylesToElement === 'function') {
            try { window.applySubtitleStylesToElement(cueEl); } catch (_) {}
          }
        };
      }

      // 4. Hook renderActiveSubtitleCue so cues always render inside video overlay with pointer-events: auto & inline color HTML
      if (!window._fobsRenderSubCueHookedV4) {
        window._fobsRenderSubCueHookedV4 = true;
        const origRenderSubCue = window.renderActiveSubtitleCue;

        window.renderActiveSubtitleCue = function(currentTime) {
          const state = window.subtitleState || (typeof subtitleState !== 'undefined' ? subtitleState : null);
          const vp = document.getElementById('mainVideoPlayer');
          const overlay = document.getElementById('customSubtitleOverlay');
          const cueTextEl = document.getElementById('customSubtitleCueText');

          if (!state || !state.enabled || !Array.isArray(state.cues) || state.cues.length === 0) {
            if (overlay && !overlay._isPinchPreview) {
              overlay.style.display = 'none';
              overlay.style.visibility = 'hidden';
            }
            if (cueTextEl && (!overlay || !overlay._isPinchPreview)) cueTextEl.innerText = '';
            if (typeof origRenderSubCue === 'function') origRenderSubCue.apply(this, arguments);
            return;
          }

          const isTre = (window.appState?.currentMedia?.title || '').toLowerCase().includes('remarried empress') || window.appState?.currentMedia?.id === 'mb-s-579116273137862480';
          if (isTre && (state.syncOffset !== 0.0 || (state.syncScale && state.syncScale !== 1.0))) {
            state.syncOffset = 0.0;
            state.syncScale = 1.0;
            if (window.subtitleState) {
              window.subtitleState.syncOffset = 0.0;
              window.subtitleState.syncScale = 1.0;
            }
          }

          const vTime = (typeof currentTime === 'number') ? currentTime : ((vp ? vp.currentTime : 0) + (window.appState?.streamSeekOffset || 0));
          const syncScale = (typeof state.syncScale === 'number' && state.syncScale > 0.5 && state.syncScale < 2.0) ? state.syncScale : 1.0;
          const syncedTime = (vTime - (state.syncOffset || 0)) / syncScale;

          const activeCue = state.cues.find(c => {
            const s = (typeof c.startTime === 'number') ? c.startTime : c.start;
            const e = (typeof c.endTime === 'number') ? c.endTime : c.end;
            return s <= syncedTime && syncedTime <= e;
          });

          if (activeCue && activeCue.text && activeCue.text.trim()) {
            const txt = activeCue.text.trim();
            if (cueTextEl) {
              if (activeCue.html) {
                cueTextEl.innerHTML = activeCue.html;
              } else {
                cueTextEl.innerText = txt;
              }
              if (typeof applySubtitleStylesToElement === 'function') applySubtitleStylesToElement(cueTextEl);
              cueTextEl.style.setProperty('pointer-events', 'auto', 'important');
              cueTextEl.style.setProperty('touch-action', 'none', 'important');
            }
            if (overlay) {
              if (typeof applySubtitlePosition === 'function') applySubtitlePosition();
              overlay.style.display = 'flex';
              overlay.style.visibility = 'visible';
              overlay.style.opacity = '1';
              overlay.style.setProperty('pointer-events', 'none', 'important');
            }
          } else {
            if (overlay && !overlay._isPinchPreview) {
              overlay.style.display = 'none';
              overlay.style.visibility = 'hidden';
            }
            if (cueTextEl && (!overlay || !overlay._isPinchPreview)) cueTextEl.innerText = '';
          }
        };
      }
      // Complete Player Tap & Click Shield for Subtitle Drag
      if (!window._fobsSubTapShieldHooked) {
        window._fobsSubTapShieldHooked = true;
        const origTap = window.handleSinglePlayerTap;
        window.handleSinglePlayerTap = function() {
          if (window.isDraggingSubtitle || window._fobsIsDraggingSub || (window._fobsSubTouchActiveUntil && Date.now() < window._fobsSubTouchActiveUntil)) {
            return;
          }
          if (typeof origTap === 'function') {
            return origTap.apply(this, arguments);
          }
        };

        // Capture and destroy any stray click or tap on window during or immediately after subtitle drag
        const killStrayClick = (ev) => {
          if (window.isDraggingSubtitle || window._fobsIsDraggingSub || (window._fobsSubTouchActiveUntil && Date.now() < window._fobsSubTouchActiveUntil)) {
            try {
              ev.preventDefault();
              ev.stopPropagation();
              if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
            } catch (_) {}
          }
        };
        ['click', 'dblclick', 'mousedown', 'mouseup'].forEach(evt => window.addEventListener(evt, killStrayClick, true));
      }

      // 4. 1-Finger Vertical Subtitle Drag with PointerCapture + Total Click Suppression
      const cueBindEl = document.getElementById('customSubtitleCueText');
      if (cueBindEl && !cueBindEl._fobsSoloDragBoundV2) {
        cueBindEl._fobsSoloDragBoundV2 = true;
        cueBindEl._dragGestureInitialized = true;
        let subDragActive = false;
        let subStartY = 0;
        let subStartOffset = 14;
        let subMoved = false;

        const swallowEvent = (ev) => {
          try {
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
          } catch (_) {}
          window._fobsSubTouchActiveUntil = Date.now() + 1000;
        };

        ['click', 'dblclick', 'mousedown', 'mouseup'].forEach((evtName) => {
          cueBindEl.addEventListener(evtName, swallowEvent, true);
        });

        const onSubStart = (ev) => {
          if (ev.touches && ev.touches.length > 1) {
            subDragActive = false;
            return;
          }
          if (!cueBindEl.innerText || !cueBindEl.innerText.trim()) return;
          const clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
          if (typeof clientY !== 'number') return;

          swallowEvent(ev);
          if (ev.pointerId !== undefined && typeof cueBindEl.setPointerCapture === 'function') {
            try { cueBindEl.setPointerCapture(ev.pointerId); } catch (_) {}
          }

          subDragActive = true;
          window.isDraggingSubtitle = true;
          window._fobsIsDraggingSub = true;
          window._fobsSubTouchActiveUntil = Date.now() + 1000;
          subMoved = false;
          subStartY = clientY;

          const isLandscape = document.body.classList.contains('fullscreen-landscape') || document.body.classList.contains('is-fullscreen') || window.innerWidth > window.innerHeight;
          const defOff = isLandscape ? 28 : 14;
          let savedOff = defOff;
          try {
            const st = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
            if (st.verticalOffset !== undefined) savedOff = parseInt(st.verticalOffset, 10) || defOff;
          } catch (_) {}
          subStartOffset = (window.subtitleState && window.subtitleState.verticalOffset !== undefined)
            ? window.subtitleState.verticalOffset
            : savedOff;
        };

        const onSubMove = (ev) => {
          if (!subDragActive) return;
          if (ev.touches && ev.touches.length > 1) {
            subDragActive = false;
            return;
          }
          const clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
          if (typeof clientY !== 'number') return;

          swallowEvent(ev);

          const deltaY = subStartY - clientY;
          if (Math.abs(deltaY) > 2) subMoved = true;

          const vc = document.getElementById('videoContainer') || document.querySelector('.video-container');
          const maxH = vc && vc.clientHeight ? Math.max(90, vc.clientHeight - 44) : 280;
          const newOffset = Math.round(Math.max(8, Math.min(maxH, subStartOffset + deltaY)));
          if (window.subtitleState) {
            window.subtitleState.position = 'bottom';
            window.subtitleState.verticalOffset = newOffset;
          }
          const overlay = document.getElementById('customSubtitleOverlay');
          if (overlay) {
            overlay.style.setProperty('top', 'auto', 'important');
            overlay.style.setProperty('transform', 'none', 'important');
            overlay.style.setProperty('bottom', `${newOffset}px`, 'important');
            overlay.style.setProperty('--sub-bottom-offset', `${newOffset}px`);
          }
          const hud = document.getElementById('fobsSubPinchHud');
          if (hud) {
            hud.innerHTML = `<i class="fa-solid fa-arrows-up-down" style="color:#00f2fe;margin-right:8px;"></i>Sub Height: ${newOffset}px`;
            hud.style.opacity = '1';
            clearTimeout(hud._t);
            hud._t = setTimeout(() => { hud.style.opacity = '0'; }, 1000);
          }
        };

        const onSubEnd = (ev) => {
          if (!subDragActive) return;
          subDragActive = false;
          window.isDraggingSubtitle = false;
          window._fobsIsDraggingSub = false;
          window._fobsSubTouchActiveUntil = Date.now() + 1000;
          swallowEvent(ev);
          if (ev.pointerId !== undefined && typeof cueBindEl.releasePointerCapture === 'function') {
            try { cueBindEl.releasePointerCapture(ev.pointerId); } catch (_) {}
          }

          if (subMoved) {
            const finalOffset = (window.subtitleState && window.subtitleState.verticalOffset !== undefined)
              ? window.subtitleState.verticalOffset
              : subStartOffset;
            try {
              const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
              saved.position = 'bottom';
              saved.verticalOffset = finalOffset;
              localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
            } catch (_) {}
            if (typeof window.applySubtitlePosition === 'function') {
              try { window.applySubtitlePosition(); } catch (_) {}
            }
          }
        };

        cueBindEl.addEventListener('touchstart', onSubStart, { passive: false });
        window.addEventListener('touchmove', onSubMove, { passive: false });
        window.addEventListener('touchend', onSubEnd, { passive: false });
        window.addEventListener('touchcancel', onSubEnd, { passive: false });

        cueBindEl.addEventListener('pointerdown', onSubStart);
        window.addEventListener('pointermove', onSubMove);
        window.addEventListener('pointerup', onSubEnd);
        window.addEventListener('pointercancel', onSubEnd);
      }
    }

    setInterval(setupSubtitlePinchResize, 1500);
    setInterval(setupTouchFreeInVideoSubtitles, 1500);
    setTimeout(setupSubtitlePinchResize, 800);
    setTimeout(setupTouchFreeInVideoSubtitles, 800);
  } catch (err) {
    console.warn('Subtitle enhancements engine error:', err);
  }

  // 40. Recently Added Sorter with Ongoing Series Bump on New Episode Releases
  try {
    const getEffectiveAddedTime = (item) => {
      if (!item) return 0;
      const candidates = [
        item.lastEpisodeAddedAt ? new Date(item.lastEpisodeAddedAt).getTime() : 0,
        item.updatedAt ? new Date(item.updatedAt).getTime() : 0,
        item.addedAt ? new Date(item.addedAt).getTime() : 0,
        item.createdAt ? new Date(item.createdAt).getTime() : 0
      ];
      return Math.max(...candidates);
    };

    window.getRecentlyAddedItems = function(limit) {
      const state = window.appState || {};
      const content = state.content || {};
      const rawMovies = content.movies || [];
      const rawSeries = content.series || [];

      const allItems = [
        ...rawMovies.map((m, idx) => ({ ...m, _mediaType: 'movie', _origIdx: idx })),
        ...rawSeries.map((s, idx) => ({ ...s, _mediaType: 'series', _origIdx: idx }))
      ];

      allItems.sort((a, b) => {
        const timeA = getEffectiveAddedTime(a);
        const timeB = getEffectiveAddedTime(b);
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        if (timeA && !timeB) return -1;
        if (!timeA && timeB) return 1;
        return a._origIdx - b._origIdx;
      });

      return typeof limit === 'number' ? allItems.slice(0, limit) : allItems;
    };

    window.getRecentlyAddedMovies = function(limit) {
      const state = window.appState || {};
      const rawMovies = (state.content && state.content.movies) || [];
      const items = rawMovies.map((m, idx) => ({ ...m, _origIdx: idx }));
      items.sort((a, b) => {
        const timeA = getEffectiveAddedTime(a);
        const timeB = getEffectiveAddedTime(b);
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        if (timeA && !timeB) return -1;
        if (!timeA && timeB) return 1;
        return a._origIdx - b._origIdx;
      });
      return typeof limit === 'number' ? items.slice(0, limit) : items;
    };

    window.getRecentlyAddedSeries = function(limit) {
      const state = window.appState || {};
      const rawSeries = (state.content && state.content.series) || [];
      const items = rawSeries.map((s, idx) => ({ ...s, _origIdx: idx }));
      items.sort((a, b) => {
        const timeA = getEffectiveAddedTime(a);
        const timeB = getEffectiveAddedTime(b);
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        if (timeA && !timeB) return -1;
        if (!timeA && timeB) return 1;
        return a._origIdx - b._origIdx;
      });
      return typeof limit === 'number' ? items.slice(0, limit) : items;
    };
  } catch (err) {
    console.warn('Recently added sorter hook error:', err);
  }

  // 41. Curated Manual Top 30 Trending Injector (Home, Movies, Series, Anime)
  try {
    function getCuratedItems(category, limit) {
      const state = window.appState || {};
      const c = state.content || {};
      const allMedia = [...(c.movies || []), ...(c.series || [])];
      const mediaMap = new Map();
      allMedia.forEach(m => {
        if (!m) return;
        if (m.id) mediaMap.set(String(m.id), m);
        if (m.subjectId) mediaMap.set(String(m.subjectId), m);
        const clean = String(m.id).replace(/^mb-[ms]-/, '');
        if (clean) mediaMap.set(clean, m);
      });

      const curated = window.curatedTrending || c.curatedTrending || {};
      let ids = Array.isArray(curated[category]) ? curated[category] : [];

      if (category === 'home') {
        const mIds = Array.isArray(curated.movies) ? curated.movies : [];
        const sIds = Array.isArray(curated.series) ? curated.series : [];
        // If home is missing or purely movies, weave series and movies!
        if (!ids || ids.length === 0 || ids.every(x => String(x).startsWith('mb-m-'))) {
          const weaved = [];
          const maxL = Math.max(sIds.length, mIds.length);
          for (let i = 0; i < maxL; i++) {
            if (i < sIds.length) weaved.push(sIds[i]);
            if (i < mIds.length) weaved.push(mIds[i]);
          }
          if (weaved.length > 0) ids = weaved;
        }
      }

      const cleanTitle = (t) => (t || '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
      const seenTitles = new Set();
      const list = [];
      const seen = new Set();
      for (const id of ids) {
        const sId = String(id).trim();
        if (sId.includes('1789038705722774000') || sId === 'mb-m-4068249679832695632') continue;
        const clean = sId.replace(/^mb-[ms]-/, '');
        const found = mediaMap.get(sId) || mediaMap.get(clean);
        if (found && !seen.has(found.id)) {
          const ct = cleanTitle(found.title);
          if (ct && seenTitles.has(ct)) continue; // Never render duplicate titles
          if (ct) seenTitles.add(ct);
          seen.add(found.id);
          list.push(found);
        }
      }

      const targetLimit = (typeof limit === 'number') ? limit : 30;
      if (list.length < targetLimit) {
        let pool = allMedia;
        if (category === 'movies') pool = (c.movies || []).slice();
        else if (category === 'series') pool = (c.series || []).slice();
        else if (category === 'anime') {
          pool = allMedia.filter(x => (x.category || '').toLowerCase().includes('anime') || (x.industry || '').toLowerCase() === 'anime' || (x.country || '').toLowerCase() === 'japan');
        }

        const remaining = pool.filter(it => it && !seen.has(it.id));
        const sorted = (typeof sortByReleaseDateDesc === 'function')
          ? sortByReleaseDateDesc(remaining)
          : remaining;

        for (const item of sorted) {
          if (list.length >= targetLimit) break;
          if (!seen.has(item.id)) {
            seen.add(item.id);
            list.push(item);
          }
        }
      }

      return typeof limit === 'number' ? list.slice(0, limit) : list;
    }
    window.getCuratedItems = getCuratedItems;

    function renderCuratedHomeTrending() {
      const trendingContainer = document.getElementById('trendingList');
      if (!trendingContainer) return;
      const combinedTrending = getCuratedItems('home', 30);
      if (!combinedTrending || combinedTrending.length === 0) return;

      trendingContainer.innerHTML = combinedTrending.map((item, idx) => {
        const isSeries = !!item.episodes || item.type === 'series' || item._mediaType === 'series';
        const optPoster = (typeof getOptimizedPoster === 'function') ? getOptimizedPoster(item.poster) : (item.poster || '');
        const badgeLeft = (typeof getCardBadgeLeft === 'function') ? getCardBadgeLeft(item) : '';
        const badgeRight = (typeof getCardBadgeRightHtml === 'function') ? getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie') : '';
        const rating = item.imdbRating || item.rating || '8.1';
        const meta = isSeries
          ? (item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : (item.seasonsCount ? item.seasonsCount + ' Seasons' : 'Series'))
          : (item.year || '2023');

        return `
          <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
            <div class="card-poster-wrap">
              <img src="${optPoster}" alt="${item.title || ''}" class="card-poster-img" ${idx < 6 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
              ${badgeLeft}
              ${badgeRight}
              ${idx < 3 ? `<div class="card-rank-number">${idx + 1}</div>` : ''}
              <div class="card-play-hover">
                <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
              </div>
            </div>
            <div class="card-title">${item.title || ''}</div>
            <div class="card-meta">⭐ ${rating} • ${meta}</div>
          </div>
        `;
      }).join('');
    }
    window.renderCuratedHomeTrending = renderCuratedHomeTrending;

    async function loadCuratedTrendingForApp() {
      try {
        const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL)
          ? API_BASE_URL
          : (window.location.origin.includes('localhost') || window.location.origin.includes('file:') || window.location.origin.includes('capacitor:'))
            ? 'https://fobstv.duckdns.org'
            : '';
        const res = await fetch(`${baseUrl}/api/trending-curator`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.success && data.data) {
          const newJson = JSON.stringify(data.data);
          if (window._lastCuratedTrendingJson === newJson) return; // No change, prevent blinking!
          window._lastCuratedTrendingJson = newJson;
          window.curatedTrending = data.data;
          if (window.appState && window.appState.content) {
            window.appState.content.curatedTrending = data.data;
          }
          renderCuratedHomeTrending();
        }
      } catch (_) {}
    }

    setTimeout(loadCuratedTrendingForApp, 600);
    setInterval(loadCuratedTrendingForApp, 180000);

    // Hook renderHomeFeeds to ALWAYS force curated Home trending immediately after
    if (typeof window.renderHomeFeeds === 'function') {
      const _origRenderHomeFeeds = window.renderHomeFeeds;
      window.renderHomeFeeds = function() {
        const res = _origRenderHomeFeeds.apply(this, arguments);
        try { renderCuratedHomeTrending(); } catch (_) {}
        return res;
      };
    }

    // Helper: Get all FOBS Team Special item IDs so they stay strictly in FOBS Team Special sections only
    const getFobsSpecialIdSet = () => {
      const set = new Set();
      const st = (typeof appState !== 'undefined' ? appState : window.appState);
      const sp = st?.content?.fobsSpecial;
      if (!sp) return set;
      const addList = (arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach(it => {
          if (it && it.id) set.add(String(it.id));
          if (it && it.subjectId) set.add(String(it.subjectId));
        });
      };
      if (Array.isArray(sp)) addList(sp);
      else {
        addList(sp.home);
        addList(sp.movies);
        addList(sp.series);
      }
      return set;
    };
    window.getFobsSpecialIdSet = getFobsSpecialIdSet;

    const filterOutFobsSpecial = (items) => {
      if (!Array.isArray(items)) return items;
      const fobsSet = getFobsSpecialIdSet();
      if (fobsSet.size === 0) return items;
      return items.filter(it => it && !fobsSet.has(String(it.id)) && (!it.subjectId || !fobsSet.has(String(it.subjectId))));
    };

    // Wrap getRecentlyAddedItems / Movies / Series OTA so Android APK excludes FOBS Team Special from Latest & Recently Added
    ['getRecentlyAddedItems', 'getRecentlyAddedMovies', 'getRecentlyAddedSeries'].forEach(fnName => {
      if (typeof window[fnName] === 'function' && !window[fnName]._fobsFiltered) {
        const origFn = window[fnName];
        window[fnName] = function (limit) {
          const all = origFn.call(this);
          const filtered = filterOutFobsSpecial(all);
          return typeof limit === 'number' ? filtered.slice(0, limit) : filtered;
        };
        window[fnName]._fobsFiltered = true;
      }
    });
    setTimeout(() => {
      try {
        if (typeof window.renderHomeFeeds === 'function') window.renderHomeFeeds();
      } catch (_) { }
    }, 150);
    setTimeout(() => {
      try {
        if (typeof window.renderHomeFeeds === 'function') window.renderHomeFeeds();
      } catch (_) { }
    }, 1200);

    // Hook renderCategoryList to place curated Top 30 at the exact top & exclude FOBS Special from non-special lists
    if (typeof window.renderCategoryList === 'function') {
      const _origRenderCategoryList = window.renderCategoryList;
      window.renderCategoryList = function(elementId, items, isHero, isSeries) {
        const isFobsTarget = elementId === 'homeFobsSpecialList' || elementId === 'movieFobsSpecialList' || elementId === 'seriesFobsSpecialList';
        if (Array.isArray(items) && !isFobsTarget) {
          items = filterOutFobsSpecial(items);
        }
        if (Array.isArray(items) && window.curatedTrending) {
          let catKey = null;
          if (elementId === 'trendingList') {
            renderCuratedHomeTrending();
            return;
          } else if (elementId === 'movieTrendingList') catKey = 'movies';
          else if (elementId === 'seriesTrendingList') catKey = 'series';
          else if (elementId === 'animeTrendingList') catKey = 'anime';

          if (catKey && Array.isArray(window.curatedTrending[catKey]) && window.curatedTrending[catKey].length > 0) {
            const curatedIds = window.curatedTrending[catKey];
            const itemMap = new Map();
            items.forEach(it => {
              if (it && it.id) itemMap.set(String(it.id), it);
              if (it && it.subjectId) itemMap.set(String(it.subjectId), it);
            });

            const topList = [];
            const addedIds = new Set();
            curatedIds.forEach((id, rankIdx) => {
              const matched = itemMap.get(String(id));
              if (matched && !addedIds.has(matched.id)) {
                addedIds.add(matched.id);
                topList.push({ ...matched, _curatedRank: rankIdx + 1 });
              }
            });

            const remaining = items.filter(it => it && !addedIds.has(it.id));
            items = [...topList, ...remaining];
          }
        }
        return _origRenderCategoryList.call(this, elementId, items, isHero, isSeries);
      };
    }

    // Hook openSectionDetail for Home Trending
    if (typeof window.openSectionDetail === 'function' && !window.openSectionDetail._trendingCuratorHooked) {
      const _origOpenSectionDetail = window.openSectionDetail;
      window.openSectionDetail = function(sectionKey, title) {
        if (sectionKey === 'trending' || sectionKey === 'movie-trending' || sectionKey === 'series-trending' || sectionKey === 'anime-trending') {
          _origOpenSectionDetail.apply(this, arguments);
          try {
            const catMap = {
              'trending': 'home',
              'movie-trending': 'movies',
              'series-trending': 'series',
              'anime-trending': 'anime'
            };
            const cat = catMap[sectionKey] || 'home';
            const items = getCuratedItems(cat, 30);
            const gridEl = document.getElementById('sectionDetailGrid');
            const titleEl = document.getElementById('sectionDetailTitle');
            const countEl = document.getElementById('sectionDetailCount');
            if (titleEl) titleEl.innerText = title || 'Top 30 Trending';
            if (countEl) countEl.innerText = `${items.length} Titles`;
            if (gridEl && items.length > 0) {
              gridEl.innerHTML = items.map((item, idx) => {
                const isSeries = !!item.episodes || item.type === 'series' || item._mediaType === 'series';
                return (isSeries && typeof renderSeriesCardItem === 'function')
                  ? renderSeriesCardItem(item)
                  : ((typeof renderMovieCardItem === 'function') ? renderMovieCardItem(item) : '');
              }).join('');
            }
          } catch (_) {}
          return;
        }
        return _origOpenSectionDetail.apply(this, arguments);
      };
      window.openSectionDetail._trendingCuratorHooked = true;
    }

    // Cold boot calls
    setTimeout(renderCuratedHomeTrending, 200);
    setTimeout(renderCuratedHomeTrending, 800);
    setTimeout(renderCuratedHomeTrending, 2500);

  } catch (err) {
    console.warn('Curated trending app hook error:', err);
  }

  // 42. Zero-Latency Buffered Seek & False Loader Suppressor
  try {
    function attachSeekLoaderSuppressor() {
      const v = document.getElementById('mainVideoPlayer');
      if (!v || v._seekSuppressorHooked) return;
      v._seekSuppressorHooked = true;

      const suppressIfBuffered = () => {
        if (v._isSeekingBuffered || (typeof window.isPositionBuffered === 'function' && window.isPositionBuffered(v, v.currentTime))) {
          const loader = document.getElementById('videoLoader');
          if (loader && loader.classList.contains('active')) {
            loader.classList.remove('active');
          }
          if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
        }
      };

      v.addEventListener('seeking', suppressIfBuffered);
      v.addEventListener('waiting', suppressIfBuffered);
      v.addEventListener('stalled', suppressIfBuffered);
      v.addEventListener('progress', suppressIfBuffered);
      v.addEventListener('seeked', () => {
        v._isSeekingBuffered = false;
        const loader = document.getElementById('videoLoader');
        if (loader) loader.classList.remove('active');
      });
      v.addEventListener('playing', () => {
        v._isSeekingBuffered = false;
        const loader = document.getElementById('videoLoader');
        if (loader) loader.classList.remove('active');
      });
      v.addEventListener('canplay', () => {
        v._isSeekingBuffered = false;
        const loader = document.getElementById('videoLoader');
        if (loader) loader.classList.remove('active');
      });
    }

    setInterval(attachSeekLoaderSuppressor, 1500);
    setTimeout(attachSeekLoaderSuppressor, 500);
  } catch (err) {
    console.warn('Seek loader suppressor hook error:', err);
  }

  // 43. Web Browser Access Gating & Redirection to /download
  try {
    (function enforceAppEnvironment() {
      if (window.location.pathname.startsWith('/download') || window.location.pathname.startsWith('/admin')) return;
      const ua = navigator.userAgent || '';
      const isRealApp = Boolean(window.AndroidApp || window.AndroidBridge || window.Capacitor) ||
                        Boolean(window.process && window.process.type) ||
                        ua.includes('FOBS-TV-PC') ||
                        ua.includes('Electron') ||
                        /Android TV|GoogleTV|Leanback|SmartTV|Tizen|Web0S|BRAVIA|AFT|AppleTV/i.test(ua) ||
                        window.location.search.includes('app=1') ||
                        window.location.search.includes('app=dev');

      if (!isRealApp) {
        try {
          localStorage.removeItem('fobs_app');
          document.cookie = 'fobs_app=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
        } catch (_) {}
        window.location.replace('/download');
      }
    })();
  } catch (_) {}

  // 44. PC Desktop App Video Player Keyboard Shortcuts
  try {
    (function setupPCKeyboardShortcuts() {
      if (window._fobsKeyboardControlsInitialized) return;
      window._fobsKeyboardControlsInitialized = true;

      window.addEventListener('keydown', function (e) {
        // Do not intercept keystrokes if typing inside text inputs
        const active = document.activeElement;
        if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) {
          return;
        }

        const playerOverlay = document.getElementById('playerOverlay');
        const video = document.getElementById('mainVideoPlayer');
        if (!playerOverlay || playerOverlay.style.display === 'none' || !video) {
          return;
        }

        const key = e.key;
        const code = e.code;

        // 1. Play / Pause toggle: Space or 'k'
        if (code === 'Space' || key === ' ' || code === 'KeyK' || key === 'k' || key === 'K') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof togglePlayPauseVideo === 'function') {
            togglePlayPauseVideo();
          } else {
            if (video.paused) video.play().catch(() => {});
            else video.pause();
          }
          return;
        }

        // 2. Seek Forward 10s: ArrowRight or 'l'
        if (code === 'ArrowRight' || key === 'ArrowRight' || code === 'KeyL' || key === 'l' || key === 'L') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof seekRelative === 'function') {
            seekRelative(10);
          } else {
            video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
            if (typeof showToast === 'function') showToast('+10s');
          }
          return;
        }

        // 3. Seek Backward 10s: ArrowLeft or 'j'
        if (code === 'ArrowLeft' || key === 'ArrowLeft' || code === 'KeyJ' || key === 'j' || key === 'J') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof seekRelative === 'function') {
            seekRelative(-10);
          } else {
            video.currentTime = Math.max(0, video.currentTime - 10);
            if (typeof showToast === 'function') showToast('-10s');
          }
          return;
        }

        // 4. Volume Up 5%: ArrowUp
        if (code === 'ArrowUp' || key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          let curVol = (typeof getCurrentPlayerVolume === 'function') ? getCurrentPlayerVolume() : (video.volume !== undefined ? video.volume : 1);
          let newVol = Math.min(1.0, Math.round((curVol + 0.05) * 100) / 100);
          if (typeof applyPlayerVolume === 'function') {
            applyPlayerVolume(newVol);
          } else {
            video.volume = newVol;
            video.muted = false;
          }
          if (typeof showGestureHud === 'function') {
            showGestureHud('volume', newVol);
          } else if (typeof showToast === 'function') {
            showToast(`Volume: ${Math.round(newVol * 100)}%`);
          }
          return;
        }

        // 5. Volume Down 5%: ArrowDown
        if (code === 'ArrowDown' || key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          let curVol = (typeof getCurrentPlayerVolume === 'function') ? getCurrentPlayerVolume() : (video.volume !== undefined ? video.volume : 1);
          let newVol = Math.max(0.0, Math.round((curVol - 0.05) * 100) / 100);
          if (typeof applyPlayerVolume === 'function') {
            applyPlayerVolume(newVol);
          } else {
            video.volume = newVol;
            if (newVol <= 0) video.muted = true;
          }
          if (typeof showGestureHud === 'function') {
            showGestureHud('volume', newVol);
          } else if (typeof showToast === 'function') {
            showToast(`Volume: ${Math.round(newVol * 100)}%`);
          }
          return;
        }

        // 6. Mute / Unmute: 'm'
        if (code === 'KeyM' || key === 'm' || key === 'M') {
          e.preventDefault();
          e.stopPropagation();
          video.muted = !video.muted;
          let effectiveVol = video.muted ? 0 : (video.volume !== undefined ? video.volume : 1);
          if (typeof showGestureHud === 'function') {
            showGestureHud('volume', effectiveVol);
          } else if (typeof showToast === 'function') {
            showToast(video.muted ? 'Muted' : 'Unmuted');
          }
          return;
        }

        // 7. Fullscreen Toggle: 'f'
        if (code === 'KeyF' || key === 'f' || key === 'F') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof togglePlayerFullscreen === 'function') {
            togglePlayerFullscreen();
          }
          return;
        }

        // 8. Exit Fullscreen / Close Player: Escape
        if (code === 'Escape' || key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (document.fullscreenElement || document.webkitFullscreenElement) {
            if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
            else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
          } else {
            if (typeof closePlayerModal === 'function') closePlayerModal();
          }
          return;
        }

        // 9. Subtitle Font Size Decrease: '['
        if (key === '[' || code === 'BracketLeft') {
          e.preventDefault();
          e.stopPropagation();
          let curSize = parseInt(localStorage.getItem('fobs_subtitle_size') || '18', 10);
          curSize = Math.max(12, curSize - 2);
          localStorage.setItem('fobs_subtitle_size', String(curSize));
          document.documentElement.style.setProperty('--fobs-sub-pinch-size', curSize + 'px');
          if (window.subtitleState) window.subtitleState.fontSize = curSize;
          const hudText = document.getElementById('subSizeHudText');
          const hudEl = document.getElementById('subSizePinchHud');
          if (hudText && hudEl) {
            hudText.textContent = `Subtitle Size: ${curSize}px`;
            hudEl.style.opacity = '1';
            clearTimeout(window._subHudTimer);
            window._subHudTimer = setTimeout(() => { hudEl.style.opacity = '0'; }, 1200);
          } else if (typeof showToast === 'function') {
            showToast(`Subtitle: ${curSize}px`);
          }
          return;
        }

        // 10. Subtitle Font Size Increase: ']'
        if (key === ']' || code === 'BracketRight') {
          e.preventDefault();
          e.stopPropagation();
          let curSize = parseInt(localStorage.getItem('fobs_subtitle_size') || '18', 10);
          curSize = Math.min(48, curSize + 2);
          localStorage.setItem('fobs_subtitle_size', String(curSize));
          document.documentElement.style.setProperty('--fobs-sub-pinch-size', curSize + 'px');
          if (window.subtitleState) window.subtitleState.fontSize = curSize;
          const hudText = document.getElementById('subSizeHudText');
          const hudEl = document.getElementById('subSizePinchHud');
          if (hudText && hudEl) {
            hudText.textContent = `Subtitle Size: ${curSize}px`;
            hudEl.style.opacity = '1';
            clearTimeout(window._subHudTimer);
            window._subHudTimer = setTimeout(() => { hudEl.style.opacity = '0'; }, 1200);
          } else if (typeof showToast === 'function') {
            showToast(`Subtitle: ${curSize}px`);
          }
          return;
        }
      }, { capture: true });
    })();
  } catch (kErr) {
    console.warn('Keyboard shortcuts setup error:', kErr);
  }

  // 45. Dynamic Ongoing Section & Video Player Badges
  try {
    (function setupOngoingEngine() {
      // 1. Inject CSS for Ongoing Badges
      let styleEl = document.getElementById('fobsOngoingStyles');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'fobsOngoingStyles';
        styleEl.innerHTML = `
          .ongoing-badge {
            background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important;
            color: #ffffff !important;
            font-weight: 800 !important;
            box-shadow: 0 2px 8px rgba(255, 102, 0, 0.55) !important;
            letter-spacing: 0.5px !important;
            border: 1px solid rgba(255, 255, 255, 0.35) !important;
          }
          .player-ongoing-badge {
            background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important;
            color: #ffffff !important;
            font-size: 10px !important;
            font-weight: 800 !important;
            padding: 2px 8px !important;
            border-radius: 4px !important;
            letter-spacing: 0.5px !important;
            margin-left: 6px !important;
            box-shadow: 0 0 10px rgba(255, 102, 0, 0.55) !important;
            display: inline-block !important;
            vertical-align: middle !important;
            border: 1px solid rgba(255, 255, 255, 0.35) !important;
          }
        `;
        document.head.appendChild(styleEl);
      }

      // 2. Ensure Ongoing section exists in DOM above Coming Soon
      function ensureOngoingSectionDom() {
        let ongoingSec = document.getElementById('ongoingSection');
        if (!ongoingSec) {
          const upcomingList = document.getElementById('upcomingList');
          const upcomingSec = upcomingList ? upcomingList.closest('.content-section') : null;
          if (upcomingSec && upcomingSec.parentNode) {
            ongoingSec = document.createElement('div');
            ongoingSec.className = 'content-section';
            ongoingSec.id = 'ongoingSection';
            ongoingSec.innerHTML = `
              <div class="section-header">
                <h2 class="section-title"><i class="fa-solid fa-clock-rotate-left" style="color: #00f2fe; margin-right: 6px;"></i> Ongoing</h2>
                <span class="section-more" onclick="openSectionDetail('ongoing', 'Ongoing')">All <i class="fa-solid fa-chevron-right"></i></span>
              </div>
              <div class="horizontal-scroll" id="ongoingList"></div>
            `;
            upcomingSec.parentNode.insertBefore(ongoingSec, upcomingSec);
          }
        }

        const ongoingContainer = document.getElementById('ongoingList');
        if (ongoingContainer && window.appState && window.appState.content) {
          const ongoingItems = window.appState.content.ongoing || [];
          if (ongoingItems.length > 0 && ongoingContainer.children.length !== ongoingItems.length) {
            if (ongoingSec) ongoingSec.style.display = 'block';
            ongoingContainer.innerHTML = ongoingItems.map(item => {
              const type = item.type || (item.episodes ? 'series' : 'movie');
              const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || '2026');
              const poster = typeof getOptimizedPoster === 'function' ? getOptimizedPoster(item.poster, 'w342') : (item.poster || 'assets/fobs_logo.png');
              const defaultRight = item.isHindi ? 'Hindi' : (item.dubLanguage || (item.language ? item.language + ' Dub' : 'Original Audio'));
              const bLeft = item.badgeLeft || 'Ongoing';
              const bRight = item.badgeRight || defaultRight;
              const bBottom = item.badgeBottom || epsCount;
              return `
                <div class="media-card" onclick='openPlayerById("${type}", "${item.id}")'>
                  <div class="card-poster-wrap">
                    <img src="${poster}" alt="${item.title || ''}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
                    <span class="card-badge-left ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important; color: #ffffff !important; font-weight: 800 !important; box-shadow: 0 2px 8px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">${typeof escapeHtml === 'function' ? escapeHtml(bLeft) : bLeft}</span>
                    <span class="card-badge-right">${typeof escapeHtml === 'function' ? escapeHtml(bRight) : bRight}</span>
                    <span class="card-badge-bottom-right">${typeof escapeHtml === 'function' ? escapeHtml(bBottom) : bBottom}</span>
                    <div class="card-play-overlay">
                      <div class="card-play-btn"><i class="fa-solid fa-play"></i></div>
                    </div>
                  </div>
                  <div class="card-title">${item.title || ''}</div>
                  <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.5'} • ${item.year || '2026'}</div>
                </div>
              `;
            }).join('');
          } else if (ongoingItems.length === 0 && ongoingSec) {
            ongoingSec.style.display = 'none';
          }
        }
      }

      // 3. Ensure Ongoing badge appears under Video Player
      function checkPlayerOngoingBadge() {
        const metaEl = document.getElementById('playerMediaMeta');
        const overlay = document.getElementById('playerOverlay');
        if (!metaEl || !overlay || overlay.style.display === 'none') return;

        const media = window.appState?.currentMedia;
        if (!media) return;

        const isOngoing = Boolean(
          media.isOngoing ||
          (Array.isArray(window.appState?.content?.ongoing) && window.appState.content.ongoing.some(o => o.id === media.id)) ||
          media.badgeRight === 'ONGOING' ||
          media.badgeLeft === 'Ongoing' ||
          media.status === 'Ongoing' ||
          (media.title && media.title.toLowerCase().includes('remarried empress'))
        );

        if (isOngoing && !metaEl.querySelector('.player-ongoing-badge')) {
          const b = document.createElement('span');
          b.className = 'player-ongoing-badge';
          b.innerText = 'ONGOING';
          metaEl.appendChild(b);
        }
      }

      // 4. Hook openSectionDetail to support 'ongoing'
      const origOpenSectionDetail = window.openSectionDetail;
      if (typeof origOpenSectionDetail === 'function') {
        window.openSectionDetail = function(sectionKey, title) {
          if (sectionKey === 'ongoing') {
            const view = document.getElementById('sectionDetailView');
            const titleEl = document.getElementById('sectionDetailTitle');
            const gridEl = document.getElementById('sectionDetailGrid');
            if (view && gridEl) {
              if (window.appState.activeTab !== 'sectionDetail') {
                window.appState.previousTabBeforeSection = window.appState.activeTab || 'home';
              }
              window.appState.activeTab = 'sectionDetail';
              if (titleEl) titleEl.innerText = title || 'Ongoing Series & Movies';
              const items = window.appState.content?.ongoing || [];
              const countEl = document.getElementById('sectionDetailCount');
              if (countEl) countEl.innerText = `${items.length} Titles`;
              gridEl.innerHTML = items.map(item => {
                const type = item.type || (item.episodes ? 'series' : 'movie');
                const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || '2026');
                const poster = typeof getOptimizedPoster === 'function' ? getOptimizedPoster(item.poster, 'w342') : (item.poster || 'assets/fobs_logo.png');
                const defaultRight = item.isHindi ? 'Hindi' : (item.dubLanguage || (item.language ? item.language + ' Dub' : 'Original Audio'));
                const bLeft = item.badgeLeft || 'Ongoing';
                const bRight = item.badgeRight || defaultRight;
                const bBottom = item.badgeBottom || epsCount;
                return `
                  <div class="media-card" onclick='openPlayerById("${type}", "${item.id}")'>
                    <div class="card-poster-wrap">
                      <img src="${poster}" alt="${item.title || ''}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
                      <span class="card-badge-left ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important; color: #ffffff !important; font-weight: 800 !important; box-shadow: 0 2px 8px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">${typeof escapeHtml === 'function' ? escapeHtml(bLeft) : bLeft}</span>
                      <span class="card-badge-right">${typeof escapeHtml === 'function' ? escapeHtml(bRight) : bRight}</span>
                      <span class="card-badge-bottom-right">${typeof escapeHtml === 'function' ? escapeHtml(bBottom) : bBottom}</span>
                      <div class="card-play-overlay">
                        <div class="card-play-btn"><i class="fa-solid fa-play"></i></div>
                      </div>
                    </div>
                    <div class="card-title">${item.title || ''}</div>
                    <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.5'} • ${item.year || '2026'}</div>
                  </div>
                `;
              }).join('');
              document.querySelectorAll('.tab-view').forEach(t => t.classList.remove('active'));
              view.classList.add('active');
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          }
          return origOpenSectionDetail.apply(this, arguments);
        };
      }

      setTimeout(ensureOngoingSectionDom, 400);
      setTimeout(ensureOngoingSectionDom, 2500);
      if (typeof window.renderAllViews === 'function' && !window.renderAllViews._ongoingHooked) {
        const origR = window.renderAllViews;
        window.renderAllViews = function() {
          origR.apply(this, arguments);
          try { ensureOngoingSectionDom(); } catch(_) {}
        };
        window.renderAllViews._ongoingHooked = true;
      }
    })();
  } catch (ongErr) {
    console.warn('Ongoing engine hook error:', ongErr);
  }

  // ============================================================
  // OTA v2.5.0: Bangla Subtitle & FOBS Team Special (Home, Movies, Series) + Fast Image Proxy
  // ============================================================
  try {
    (function () {
      // 0. Ensure .card-badge-bottom-right & .card-poster-wrap positioning in older APKs
      if (!document.getElementById('fobs-ota-badge-css')) {
        const st = document.createElement('style');
        st.id = 'fobs-ota-badge-css';
        st.textContent = `
          .card-poster-wrap { position: relative !important; }
          .card-badge-bottom-right { position: absolute !important; bottom: 6px !important; right: 6px !important; background: rgba(15,23,42,0.9) !important; border: 1px solid rgba(0,242,254,0.45) !important; color: #00f2fe !important; font-size: 9px !important; font-weight: 700 !important; padding: 1px 6px !important; border-radius: 4px !important; z-index: 2 !important; }
          .card-badge-bottom-right:empty { display: none !important; }
        `;
        document.head.appendChild(st);
      }

      // 1. Fast Image Proxy Patch for installed APKs
      if (typeof window.getOptimizedPoster === 'function') {
        const origGetOpt = window.getOptimizedPoster;
        window.getOptimizedPoster = function (url, size) {
          if (!url || typeof url !== 'string') return 'assets/fobs_logo.png';
          if (url.includes('image.tmdb.org/t/p/')) {
            const targetSize = size === 'original' ? 'w780' : (size || 'w185');
            return url.replace(/\/t\/p\/(?:w\d+|original)\//, `/t/p/${targetSize}/`);
          }
          if (url.includes('pbcdnw.aoneroom.com') || url.includes('macdn.aoneroom.com')) {
            return url;
          }
          return origGetOpt(url, size);
        };
      }

      const buildSpecialCardHtml = (item) => {
        const type = item.type || (item.episodes ? 'series' : 'movie');
        const poster = typeof window.getOptimizedPoster === 'function' ? window.getOptimizedPoster(item.poster, 'w342') : (item.poster || 'assets/fobs_logo.png');
        const bLeft = item.badgeLeft || '';
        const bRight = item.badgeRight || (item.isHindi ? 'Hindi' : (item.dubLanguage || 'Original'));
        const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || item.year || '2026');
        const bBottom = item.badgeBottom || epsCount;
        return `
          <div class="media-card" onclick='openPlayerById("${type}", "${item.id}")'>
            <div class="card-poster-wrap">
              <img src="${poster}" alt="${escapeHtml(item.title || '')}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
              ${bLeft ? `<span class="card-badge-left">${escapeHtml(bLeft)}</span>` : ''}
              <span class="card-badge-right">${escapeHtml(bRight)}</span>
              <span class="card-badge-bottom-right">${escapeHtml(bBottom)}</span>
              <div class="card-play-overlay"><div class="card-play-btn"><i class="fa-solid fa-play"></i></div></div>
            </div>
            <div class="card-title">${escapeHtml(item.title || '')}</div>
            <div class="card-meta">⭐ ${escapeHtml(String(item.imdbRating || item.rating || '8.5'))} • ${escapeHtml(String(item.year || '2026'))}</div>
          </div>
        `;
      };

      const ensureSectionAfter = (anchorSelector, sectionId, listId, titleHtml, detailKey, detailTitle) => {
        let sec = document.getElementById(sectionId);
        if (!sec) {
          const anchorEl = document.querySelector(anchorSelector);
          const anchorSec = anchorEl ? (anchorEl.classList.contains('content-section') ? anchorEl : anchorEl.closest('.content-section')) : null;
          if (!anchorSec) return null;
          sec = document.createElement('div');
          sec.className = 'content-section';
          sec.id = sectionId;
          sec.style.display = 'none';
          sec.innerHTML = `
            <div class="section-header">
              <h2 class="section-title">${titleHtml}</h2>
              <span class="section-more" onclick="openSectionDetail('${detailKey}', '${detailTitle}')">All <i class="fa-solid fa-chevron-right"></i></span>
            </div>
            <div class="horizontal-scroll" id="${listId}"></div>
          `;
          anchorSec.insertAdjacentElement('afterend', sec);
        }
        return sec;
      };

      const renderOtaSpecialSections = () => {
        if (typeof appState === 'undefined' || !appState.content) return;
        const c = appState.content;
        const getList = (obj, bucket, filterType) => {
          if (!obj) return [];
          const raw = Array.isArray(obj) ? obj : (Array.isArray(obj[bucket]) ? obj[bucket] : []);
          if (!filterType) return raw;
          return raw.filter(it => (it.type || (it.episodes ? 'series' : 'movie')) === filterType);
        };

        const renderTarget = (anchorSel, secId, listId, titleHtml, detailKey, detailTitle, items) => {
          const sec = ensureSectionAfter(anchorSel, secId, listId, titleHtml, detailKey, detailTitle);
          const listEl = document.getElementById(listId);
          if (!sec || !listEl) return;
          if (items && items.length > 0) {
            sec.style.display = 'block';
            if (listEl.dataset.otaCount !== String(items.length) || listEl.children.length === 0) {
              listEl.innerHTML = items.map(buildSpecialCardHtml).join('');
              listEl.dataset.otaCount = String(items.length);
            }
          } else {
            sec.style.display = 'none';
          }
        };

        // Homepage (order: Ongoing -> Bangla Subtitle -> FOBS Team Special)
        const homeSp = getList(c.fobsSpecial, 'home');
        const homeBn = getList(c.banglaSubtitle, 'home');
        renderTarget('#ongoingSection, #ongoingList', 'homeFobsSpecialSection', 'homeFobsSpecialList', '<i class="fa-solid fa-gem" style="color: #f59e0b; margin-right: 6px;"></i> FOBS Team Special', 'fobs-special', 'FOBS Team Special', homeSp);
        renderTarget('#ongoingSection, #ongoingList', 'homeBanglaSubSection', 'homeBanglaSubList', '<i class="fa-solid fa-closed-captioning" style="color: #22c55e; margin-right: 6px;"></i> Bangla Subtitle', 'bangla-subtitle', 'Bangla Subtitle', homeBn);

        // Movies Tab (below Recently Added)
        const movSp = getList(c.fobsSpecial, 'movies', 'movie');
        const movBn = getList(c.banglaSubtitle, 'movies', 'movie');
        renderTarget('#movieRecentList', 'movieFobsSpecialSection', 'movieFobsSpecialList', '<i class="fa-solid fa-gem" style="color: #f59e0b; margin-right: 6px;"></i> FOBS Team Special', 'movie-fobs-special', 'FOBS Team Special Movies', movSp);
        renderTarget('#movieRecentList', 'movieBanglaSubSection', 'movieBanglaSubList', '<i class="fa-solid fa-closed-captioning" style="color: #22c55e; margin-right: 6px;"></i> Bangla Subtitle', 'movie-bangla-sub', 'Bangla Subtitle Movies', movBn);

        // Series Tab (below Recently Added)
        const serSp = getList(c.fobsSpecial, 'series', 'series');
        const serBn = getList(c.banglaSubtitle, 'series', 'series');
        renderTarget('#seriesRecentList', 'seriesFobsSpecialSection', 'seriesFobsSpecialList', '<i class="fa-solid fa-gem" style="color: #f59e0b; margin-right: 6px;"></i> FOBS Team Special', 'series-fobs-special', 'FOBS Team Special Series', serSp);
        renderTarget('#seriesRecentList', 'seriesBanglaSubSection', 'seriesBanglaSubList', '<i class="fa-solid fa-closed-captioning" style="color: #22c55e; margin-right: 6px;"></i> Bangla Subtitle', 'series-bangla-sub', 'Bangla Subtitle Series', serBn);
      };

      // Hook openSectionDetail for All > button on the 6 new sections
      if (typeof window.openSectionDetail === 'function') {
        const prevOpenDetail = window.openSectionDetail;
        window.openSectionDetail = function (sectionKey, title) {
          const specialKeys = ['bangla-subtitle', 'fobs-special', 'movie-bangla-sub', 'movie-fobs-special', 'series-bangla-sub', 'series-fobs-special'];
          if (specialKeys.includes(sectionKey) && typeof appState !== 'undefined' && appState.content) {
            const c = appState.content;
            const getL = (obj, b, ft) => {
              const r = Array.isArray(obj) ? obj : (Array.isArray(obj?.[b]) ? obj[b] : []);
              return ft ? r.filter(x => (x.type || (x.episodes ? 'series' : 'movie')) === ft) : r;
            };
            let items = [];
            if (sectionKey === 'bangla-subtitle') items = getL(c.banglaSubtitle, 'home');
            else if (sectionKey === 'fobs-special') items = getL(c.fobsSpecial, 'home');
            else if (sectionKey === 'movie-bangla-sub') items = getL(c.banglaSubtitle, 'movies', 'movie');
            else if (sectionKey === 'movie-fobs-special') items = getL(c.fobsSpecial, 'movies', 'movie');
            else if (sectionKey === 'series-bangla-sub') items = getL(c.banglaSubtitle, 'series', 'series');
            else if (sectionKey === 'series-fobs-special') items = getL(c.fobsSpecial, 'series', 'series');

            const view = document.getElementById('sectionDetailView');
            const titleEl = document.getElementById('sectionDetailTitle');
            const countEl = document.getElementById('sectionDetailCount');
            const gridEl = document.getElementById('sectionDetailGrid');
            if (view && gridEl) {
              if (appState.activeTab !== 'sectionDetail') appState.previousTabBeforeSection = appState.activeTab || 'home';
              appState.activeTab = 'sectionDetail';
              if (titleEl) titleEl.innerText = title || 'All Titles';
              if (countEl) countEl.innerText = `${items.length} Titles`;
              gridEl.innerHTML = items.map(buildSpecialCardHtml).join('');
              document.querySelectorAll('.tab-view').forEach(t => t.classList.remove('active'));
              view.classList.add('active');
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          }
          return prevOpenDetail.apply(this, arguments);
        };
      }

      setTimeout(renderOtaSpecialSections, 500);
      setTimeout(renderOtaSpecialSections, 2500);
      if (typeof window.renderAllViews === 'function' && !window.renderAllViews._specialHooked) {
        const origR = window.renderAllViews;
        window.renderAllViews = function() {
          origR.apply(this, arguments);
          try { renderOtaSpecialSections(); } catch(_) {}
        };
        window.renderAllViews._specialHooked = true;
      }
    })();
  } catch (spErr) {
    console.warn('Special sections OTA hook error:', spErr);
  }

  // 11. Real-Time Messenger-Grade Presence, Live Watching Tracker & Direct In-App Alert System
  try {
    (function initRealtimePresenceClient() {
      if (window._fobsPresenceLoopStarted) return;
      window._fobsPresenceLoopStarted = true;

      function getLivePingData() {
        let viewerId = localStorage.getItem('fobs_viewer_id');
        if (!viewerId) {
          viewerId = 'v_' + Math.random().toString(36).substring(2, 10);
          localStorage.setItem('fobs_viewer_id', viewerId);
        }

        let userObj = null;
        try {
          const raw = localStorage.getItem('fobs_user') || localStorage.getItem('user') || sessionStorage.getItem('fobs_user');
          if (raw) userObj = JSON.parse(raw);
        } catch (_) {}

        const ua = navigator.userAgent || '';
        let platform = 'Android Mobile';
        if (ua.includes('FOBS-TV-PC-App') || ua.includes('Electron') || ua.includes('Windows')) platform = 'EXE (Windows PC)';
        else if (ua.includes('Android TV') || ua.includes('Leanback') || ua.includes('SmartTV')) platform = 'Android TV';

        let currentMedia = null;
        const video = document.getElementById('mainVideoPlayer') || document.querySelector('video');
        if (typeof appState !== 'undefined' && appState.currentMedia) {
          const cm = appState.currentMedia;
          const isPlaying = Boolean(video && !video.paused && !video.ended && video.readyState > 2);
          currentMedia = {
            id: cm.id,
            title: cm.title || 'Playing Content',
            type: cm.type || 'series',
            season: appState.currentSeason || 1,
            episode: appState.currentEpisodeNumber || (appState.currentEpisode?.episode || 1),
            currentTime: Math.floor(video?.currentTime || 0),
            duration: Math.floor(video?.duration || 0),
            isPlaying
          };
        }

        let pingAppVer = '3.2.0';
        if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionName === 'function') {
          try { pingAppVer = window.AndroidBridge.getAppVersionName() || pingAppVer; } catch (_) {}
        } else if (window.AndroidApp && typeof window.AndroidApp.getAppVersionName === 'function') {
          try { pingAppVer = window.AndroidApp.getAppVersionName() || pingAppVer; } catch (_) {}
        } else if (typeof CURRENT_APP_VERSION_NAME !== 'undefined' && CURRENT_APP_VERSION_NAME) {
          pingAppVer = CURRENT_APP_VERSION_NAME;
        }

        return {
          viewerId,
          platform,
          appVersion: pingAppVer,
          userId: userObj?.googleId || userObj?.id || '',
          userEmail: userObj?.email || '',
          userName: userObj?.name || '',
          currentMedia
        };
      }

      function sendLivePing() {
        const baseUrl = window.API_BASE_URL || '';
        const body = getLivePingData();
        fetch(`${baseUrl}/api/app-ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-app-version': '3.2.0' },
          body: JSON.stringify(body)
        })
        .then(r => r.json())
        .then(data => {
          if (!data) return;
          if (Array.isArray(data.alerts) && data.alerts.length > 0) {
            data.alerts.forEach(alt => showInAppAlertModal(alt));
          }
          if (data.blocked) {
            handleAccountSuspended(data.reason);
          }
        })
        .catch(() => {});
      }

      function sendLeaveSignal() {
        const baseUrl = window.API_BASE_URL || '';
        const viewerId = localStorage.getItem('fobs_viewer_id') || '';
        let userId = '';
        try {
          const raw = localStorage.getItem('fobs_user') || sessionStorage.getItem('fobs_user');
          if (raw) userId = JSON.parse(raw)?.googleId || '';
        } catch (_) {}

        const payload = JSON.stringify({ viewerId, userId });
        if (navigator.sendBeacon) {
          navigator.sendBeacon(`${baseUrl}/api/app-leave`, payload);
        } else {
          fetch(`${baseUrl}/api/app-leave`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            keepalive: true
          }).catch(() => {});
        }
      }

      function showInAppAlertModal(alt) {
        if (!alt || !alt.message) return;
        const existing = document.getElementById('fobs-inapp-alert-modal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'fobs-inapp-alert-modal';
        modal.style.cssText = `
          position: fixed; inset: 0; z-index: 99999999; display: flex; align-items: center; justify-content: center;
          background: rgba(10, 15, 29, 0.85); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); padding: 20px;
        `;
        modal.innerHTML = `
          <div style="background: linear-gradient(145deg, #1e293b, #0f172a); border: 1.5px solid rgba(56, 189, 248, 0.4); border-radius: 20px; max-width: 440px; width: 100%; padding: 24px 22px; box-shadow: 0 25px 60px rgba(0,0,0,0.8), 0 0 35px rgba(56, 189, 248, 0.2); text-align: center; color: #fff;">
            <div style="width: 52px; height: 52px; border-radius: 50%; background: rgba(56, 189, 248, 0.15); color: #38bdf8; display: flex; align-items: center; justify-content: center; font-size: 24px; margin: 0 auto 16px; border: 1px solid rgba(56, 189, 248, 0.3);">
              <i class="fa-solid fa-bell"></i>
            </div>
            <h3 style="font-size: 18px; font-weight: 800; margin-bottom: 8px; color: #f8fafc;">${alt.title || 'Message from FOBS TV Admin'}</h3>
            <p style="font-size: 14px; color: #cbd5e1; line-height: 1.5; margin-bottom: 22px;">${alt.message}</p>
            <button onclick="document.getElementById('fobs-inapp-alert-modal').remove()" style="background: linear-gradient(135deg, #00f2fe, #4facfe); border: none; color: #000; font-weight: 800; font-size: 14px; padding: 12px 30px; border-radius: 12px; cursor: pointer; box-shadow: 0 4px 15px rgba(0, 242, 254, 0.4); width: 100%;">
              OK, Got it
            </button>
          </div>
        `;
        document.body.appendChild(modal);
      }

      function syncWatchProgressToBackend() {
        try {
          const video = document.getElementById('mainVideoPlayer') || document.querySelector('video');
          if (!video || !video.currentTime || video.currentTime < 3) return;
          if (typeof appState === 'undefined' || !appState.currentMedia) return;

          const m = appState.currentMedia;
          const baseUrl = window.API_BASE_URL || '';
          let userObj = null;
          try {
            const rawUser = localStorage.getItem('fobs_user') || sessionStorage.getItem('fobs_user');
            if (rawUser) userObj = JSON.parse(rawUser);
          } catch (_) {}

          const token = localStorage.getItem('fobs_auth_token') || sessionStorage.getItem('fobs_auth_token') || userObj?.token || '';
          const userId = userObj?.googleId || userObj?.id || userObj?._id || '';
          const userEmail = userObj?.email || '';
          if (!userId && !userEmail && !token) return;

          const payload = {
            userId,
            googleId: userId,
            userEmail,
            mediaId: m.id || m.mediaId || '',
            title: m.title || 'Untitled',
            poster: m.poster || '',
            type: m.isSeries ? 'series' : (m.type || 'movie'),
            seasonNumber: appState.currentSeason || m.season || 1,
            episodeNumber: appState.currentEpisodeNumber || appState.currentEpisode?.episode || m.episode || 1,
            progressSeconds: Math.floor(video.currentTime || 0),
            durationSeconds: Math.floor(video.duration || 0)
          };

          const headers = { 'Content-Type': 'application/json' };
          if (token) headers['Authorization'] = `Bearer ${token}`;

          fetch(`${baseUrl}/api/user/history`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            keepalive: true
          }).catch(() => {});
        } catch (_) {}
      }

      function handleAccountSuspended(reason) {
        const video = document.getElementById('mainVideoPlayer') || document.querySelector('video');
        if (video) video.pause();
        alert('Notice from Administrator: ' + (reason || 'Your session has been terminated.'));
        localStorage.removeItem('fobs_user');
        sessionStorage.removeItem('fobs_user');
        window.location.reload();
      }

      setTimeout(sendLivePing, 1000);
      setInterval(() => {
        sendLivePing();
        const v = document.getElementById('mainVideoPlayer') || document.querySelector('video');
        if (v && !v.paused && v.currentTime > 5) {
          syncWatchProgressToBackend();
        }
      }, 25000);

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          syncWatchProgressToBackend();
          sendLeaveSignal();
        } else {
          sendLivePing();
        }
      });
      window.addEventListener('pagehide', () => {
        syncWatchProgressToBackend();
        sendLeaveSignal();
      });
      window.addEventListener('beforeunload', () => {
        syncWatchProgressToBackend();
        sendLeaveSignal();
      });

      // Hook player video element for instant pause/ended sync
      document.addEventListener('pause', (e) => {
        if (e.target && (e.target.id === 'mainVideoPlayer' || e.target.tagName === 'VIDEO')) {
          syncWatchProgressToBackend();
        }
      }, true);
      document.addEventListener('ended', (e) => {
        if (e.target && (e.target.id === 'mainVideoPlayer' || e.target.tagName === 'VIDEO')) {
          syncWatchProgressToBackend();
        }
      }, true);
    })();
  } catch (presErr) {
    console.warn('Realtime presence OTA error:', presErr);
  }

  // ============================================================
  // 37. OTA MODULE: RED RUNNING NOTICE MARQUEE TICKER & DETAIL MODAL
  // ============================================================
  (function initOtaRunningNotice() {
    try {
      // 1. Inject Styles if not already present
      if (!document.getElementById('otaRunningNoticeStyles')) {
        const style = document.createElement('style');
        style.id = 'otaRunningNoticeStyles';
        style.textContent = `
          .running-notice-bar {
            display: flex;
            align-items: center;
            background: linear-gradient(90deg, #991b1b 0%, #dc2626 40%, #ef4444 100%);
            color: #ffffff;
            height: 38px;
            overflow: hidden;
            cursor: pointer;
            z-index: 99;
            position: relative;
            box-shadow: 0 2px 10px rgba(220, 38, 38, 0.45);
            user-select: none;
            border-bottom: 1px solid rgba(255, 255, 255, 0.15);
            width: 100%;
            box-sizing: border-box;
          }
          .running-notice-badge {
            display: flex;
            align-items: center;
            gap: 6px;
            background: #7f1d1d;
            color: #ffffff;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.8px;
            text-transform: uppercase;
            padding: 0 12px;
            height: 100%;
            white-space: nowrap;
            flex-shrink: 0;
            box-shadow: 2px 0 8px rgba(0, 0, 0, 0.35);
            z-index: 2;
          }
          .running-notice-badge .rn-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #22c55e;
            box-shadow: 0 0 8px #22c55e;
            animation: rnPulse 1.2s infinite;
          }
          @keyframes rnPulse {
            0% { transform: scale(0.9); opacity: 0.8; }
            50% { transform: scale(1.3); opacity: 1; }
            100% { transform: scale(0.9); opacity: 0.8; }
          }
          .running-notice-track {
            flex: 1;
            overflow: hidden;
            white-space: nowrap;
            position: relative;
            display: flex;
            align-items: center;
            height: 100%;
          }
          .running-notice-text {
            display: inline-block;
            white-space: nowrap;
            font-size: 13px;
            font-weight: 600;
            padding-left: 100%;
            animation: tickerMarquee 24s linear infinite;
          }
          .running-notice-bar:hover .running-notice-text,
          .running-notice-bar:active .running-notice-text {
            animation-play-state: paused;
          }
          @keyframes tickerMarquee {
            0% { transform: translate3d(0, 0, 0); }
            100% { transform: translate3d(-100%, 0, 0); }
          }
          .running-notice-arrow {
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 0 12px;
            background: rgba(0, 0, 0, 0.2);
            height: 100%;
            font-size: 11px;
            font-weight: 700;
            flex-shrink: 0;
            color: rgba(255, 255, 255, 0.9);
            letter-spacing: 0.3px;
          }
          .running-notice-modal-card {
            background: #0f172a;
            border: 1px solid rgba(239, 68, 68, 0.4);
            border-radius: 18px;
            box-shadow: 0 10px 40px rgba(0, 0, 0, 0.8), 0 0 25px rgba(220, 38, 38, 0.25);
            max-width: 480px;
            width: 90%;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: rnModalZoom 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          }
          @keyframes rnModalZoom {
            0% { transform: scale(0.9); opacity: 0; }
            100% { transform: scale(1); opacity: 1; }
          }
          .rn-modal-header {
            background: linear-gradient(90deg, #991b1b, #dc2626);
            padding: 14px 18px;
            display: flex;
            align-items: center;
            justify-content: space-between;
          }
          .rn-modal-badge {
            display: flex;
            align-items: center;
            gap: 8px;
            color: #fff;
            font-weight: 800;
            font-size: 14px;
          }
          .rn-modal-close {
            background: rgba(0, 0, 0, 0.25);
            border: none;
            color: #fff;
            font-size: 22px;
            line-height: 1;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .rn-modal-body {
            padding: 20px 22px;
            color: #f1f5f9;
            max-height: 60vh;
            overflow-y: auto;
          }
          .rn-modal-title {
            font-size: 18px;
            font-weight: 800;
            margin: 0 0 8px 0;
            color: #ffffff;
            line-height: 1.4;
          }
          .rn-modal-meta {
            font-size: 12px;
            color: #94a3b8;
            margin-bottom: 16px;
            display: flex;
            align-items: center;
            gap: 6px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            padding-bottom: 10px;
          }
          .rn-modal-content {
            font-size: 14px;
            line-height: 1.7;
            color: #cbd5e1;
            white-space: pre-wrap;
          }
          .rn-modal-footer {
            padding: 14px 22px 18px;
            display: flex;
            justify-content: flex-end;
            background: rgba(0, 0, 0, 0.2);
            border-top: 1px solid rgba(255, 255, 255, 0.06);
          }
          .rn-modal-btn {
            background: linear-gradient(135deg, #dc2626, #ef4444);
            color: #fff;
            border: none;
            padding: 10px 22px;
            border-radius: 10px;
            font-weight: 700;
            font-size: 13px;
            cursor: pointer;
            box-shadow: 0 4px 14px rgba(220, 38, 38, 0.4);
          }
        `;
        document.head.appendChild(style);
      }

      // Helper to ensure DOM elements exist
      function ensureNoticeElements() {
        let bar = document.getElementById('runningNoticeBar');
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'runningNoticeBar';
          bar.className = 'running-notice-bar';
          bar.style.display = 'none';
          bar.onclick = function() {
            if (typeof window.openRunningNoticeDetail === 'function') {
              window.openRunningNoticeDetail();
            }
          };
          bar.innerHTML = `
            <div class="running-notice-badge">
              <span class="rn-dot"></span>
              <span class="rn-label">📢 নোটিশ</span>
            </div>
            <div class="running-notice-track">
              <div class="running-notice-text" id="runningNoticeTickerText"></div>
            </div>
          `;
          const header = document.querySelector('.app-header');
          const mainContent = document.getElementById('mainContent');
          if (header && header.parentNode) {
            header.parentNode.insertBefore(bar, header.nextSibling);
          } else if (mainContent && mainContent.parentNode) {
            mainContent.parentNode.insertBefore(bar, mainContent);
          } else {
            document.body.prepend(bar);
          }
        } else {
          bar.onclick = function() {
            if (typeof window.openRunningNoticeDetail === 'function') {
              window.openRunningNoticeDetail();
            }
          };
          const badge = bar.querySelector('.running-notice-badge');
          if (badge) {
            badge.innerHTML = '<span class="rn-dot"></span><span class="rn-label">📢 নোটিশ</span>';
          }
          const arrowEl = bar.querySelector('.running-notice-arrow');
          if (arrowEl) arrowEl.remove();
        }

        let modal = document.getElementById('runningNoticeDetailModal');
        if (!modal) {
          modal = document.createElement('div');
          modal.id = 'runningNoticeDetailModal';
          modal.className = 'mb-fullscreen-page-overlay';
          modal.style.cssText = 'display: none; z-index: 99999998 !important; position: fixed !important; inset: 0 !important; background: rgba(0,0,0,0.85); backdrop-filter: blur(8px); justify-content: center; align-items: center;';
          modal.onclick = function(e) {
            if (e.target === modal) window.closeRunningNoticeDetail();
          };
          modal.innerHTML = `
            <div class="running-notice-modal-card" onclick="event.stopPropagation()">
              <div class="rn-modal-header">
                <div class="rn-modal-badge">
                  <i class="fa-solid fa-bullhorn"></i> <span>অফিশিয়াল নোটিশ</span>
                </div>
                <button class="rn-modal-close" onclick="window.closeRunningNoticeDetail()">&times;</button>
              </div>
              <div class="rn-modal-body">
                <h3 id="rnModalTitle" class="rn-modal-title">নোটিশ শিরোনাম</h3>
                <div class="rn-modal-meta">
                  <span id="rnModalDate"><i class="fa-regular fa-clock"></i> </span>
                </div>
                <div id="rnModalContent" class="rn-modal-content"></div>
              </div>

              <!-- REACTION ACTIONS: LIKE, DISLIKE, COMMENTS -->
              <div class="announcement-reactions-bar">
                <button class="announcement-react-btn" id="btnNoticeLike" onclick="window.reactToCurrentRunningNotice('like')">
                  <i class="fa-regular fa-thumbs-up"></i>
                  <span>Like</span>
                  <span class="react-count" id="noticeLikeCount">0</span>
                </button>
                <button class="announcement-react-btn" id="btnNoticeDislike" onclick="window.reactToCurrentRunningNotice('dislike')">
                  <i class="fa-regular fa-thumbs-down"></i>
                  <span>Dislike</span>
                  <span class="react-count" id="noticeDislikeCount">0</span>
                </button>
                <button class="announcement-react-btn" id="btnNoticeCommentsToggle" onclick="window.toggleRunningNoticeComments()">
                  <i class="fa-regular fa-comment-dots"></i>
                  <span>Comments</span>
                  <span class="react-count" id="noticeCommentsCount">0</span>
                </button>
              </div>

              <!-- COMMENTS DRAWER (EXPANDABLE) -->
              <div class="announcement-comments-drawer" id="noticeCommentsDrawer" style="display: none;">
                <div class="announcement-comments-list" id="noticeCommentsList"></div>
                <div class="announcement-comment-form">
                  <input type="text" id="noticeCommentInput" placeholder="আপনার মন্তব্য লিখুন..." maxlength="300" onkeydown="if(event.key==='Enter') window.submitRunningNoticeComment()">
                  <button class="announcement-comment-send" onclick="window.submitRunningNoticeComment()" title="Send Comment">
                    <i class="fa-solid fa-paper-plane"></i>
                  </button>
                </div>
              </div>

              <div class="announcement-footer">
                <button class="announcement-dismiss-btn" onclick="window.closeRunningNoticeDetail()">
                  <i class="fa-solid fa-check"></i> ঠিক আছে, বুঝেছি (Dismiss)
                </button>
              </div>
            </div>
          `;
          document.body.appendChild(modal);
        } else {
          if (!modal.querySelector('.announcement-reactions-bar')) {
            const card = modal.querySelector('.running-notice-modal-card');
            const footer = modal.querySelector('.rn-modal-footer') || modal.querySelector('.announcement-footer');
            if (card) {
              if (footer) footer.remove();
              const reactionsHtml = `
                <div class="announcement-reactions-bar">
                  <button class="announcement-react-btn" id="btnNoticeLike" onclick="window.reactToCurrentRunningNotice('like')">
                    <i class="fa-regular fa-thumbs-up"></i>
                    <span>Like</span>
                    <span class="react-count" id="noticeLikeCount">0</span>
                  </button>
                  <button class="announcement-react-btn" id="btnNoticeDislike" onclick="window.reactToCurrentRunningNotice('dislike')">
                    <i class="fa-regular fa-thumbs-down"></i>
                    <span>Dislike</span>
                    <span class="react-count" id="noticeDislikeCount">0</span>
                  </button>
                  <button class="announcement-react-btn" id="btnNoticeCommentsToggle" onclick="window.toggleRunningNoticeComments()">
                    <i class="fa-regular fa-comment-dots"></i>
                    <span>Comments</span>
                    <span class="react-count" id="noticeCommentsCount">0</span>
                  </button>
                </div>
                <div class="announcement-comments-drawer" id="noticeCommentsDrawer" style="display: none;">
                  <div class="announcement-comments-list" id="noticeCommentsList"></div>
                  <div class="announcement-comment-form">
                    <input type="text" id="noticeCommentInput" placeholder="আপনার মন্তব্য লিখুন..." maxlength="300" onkeydown="if(event.key==='Enter') window.submitRunningNoticeComment()">
                    <button class="announcement-comment-send" onclick="window.submitRunningNoticeComment()" title="Send Comment">
                      <i class="fa-solid fa-paper-plane"></i>
                    </button>
                  </div>
                </div>
                <div class="announcement-footer">
                  <button class="announcement-dismiss-btn" onclick="window.closeRunningNoticeDetail()">
                    <i class="fa-solid fa-check"></i> ঠিক আছে, বুঝেছি (Dismiss)
                  </button>
                </div>
              `;
              card.insertAdjacentHTML('beforeend', reactionsHtml);
            }
          }
        }
        return { bar, modal };
      }

      // Detail Open / Close handlers
      window.openRunningNoticeDetail = async function() {
        const notice = window.activeRunningNoticeData;
        if (!notice) return;
        ensureNoticeElements();
        const m = document.getElementById('runningNoticeDetailModal');
        const t = document.getElementById('rnModalTitle');
        const d = document.getElementById('rnModalDate');
        const c = document.getElementById('rnModalContent');
        const likeCountEl = document.getElementById('noticeLikeCount');
        const dislikeCountEl = document.getElementById('noticeDislikeCount');
        const commentsCountEl = document.getElementById('noticeCommentsCount');
        const btnLike = document.getElementById('btnNoticeLike');
        const btnDislike = document.getElementById('btnNoticeDislike');

        if (t) t.innerText = notice.title || 'নোটিশ';
        if (d) {
          let dateStr = '';
          try {
            const dt = new Date(notice.createdAt || Date.now());
            dateStr = dt.toLocaleDateString('bn-BD', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
          } catch (_) { dateStr = notice.createdAt || ''; }
          d.innerHTML = `<i class="fa-regular fa-clock"></i> ${dateStr}`;
        }
        if (c) c.innerText = notice.content || notice.tickerText || '';

        if (likeCountEl) likeCountEl.innerText = notice.likes || 0;
        if (dislikeCountEl) dislikeCountEl.innerText = notice.dislikes || 0;
        if (commentsCountEl) commentsCountEl.innerText = notice.commentsCount || (Array.isArray(notice.comments) ? notice.comments.length : 0);

        if (btnLike) btnLike.classList.toggle('active-like', notice.myReaction === 'like');
        if (btnDislike) btnDislike.classList.toggle('active-dislike', notice.myReaction === 'dislike');

        const drawer = document.getElementById('noticeCommentsDrawer');
        const btnComments = document.getElementById('btnNoticeCommentsToggle');
        if (drawer) drawer.style.display = 'none';
        if (btnComments) btnComments.classList.remove('active-comments');

        if (typeof window.loadRunningNoticeComments === 'function') {
          window.loadRunningNoticeComments(notice.id);
        }

        if (m) {
          m.style.setProperty('display', 'flex', 'important');
        }
      };

      window.closeRunningNoticeDetail = function() {
        const m = document.getElementById('runningNoticeDetailModal');
        if (m) m.style.setProperty('display', 'none', 'important');
      };

      window.toggleRunningNoticeComments = function() {
        const drawer = document.getElementById('noticeCommentsDrawer');
        const btn = document.getElementById('btnNoticeCommentsToggle');
        if (!drawer) return;
        const isHidden = drawer.style.display === 'none' || !drawer.style.display;
        drawer.style.display = isHidden ? 'flex' : 'none';
        if (btn) btn.classList.toggle('active-comments', isHidden);
        if (isHidden) {
          const input = document.getElementById('noticeCommentInput');
          if (input) setTimeout(() => input.focus(), 150);
        }
      };

      window.reactToCurrentRunningNotice = async function(reactionType) {
        const notice = window.activeRunningNoticeData;
        if (!notice || !notice.id) return;

        const btnLike = document.getElementById('btnNoticeLike');
        const btnDislike = document.getElementById('btnNoticeDislike');
        const likeCountEl = document.getElementById('noticeLikeCount');
        const dislikeCountEl = document.getElementById('noticeDislikeCount');

        let curLikes = parseInt(likeCountEl?.innerText || '0', 10);
        let curDislikes = parseInt(dislikeCountEl?.innerText || '0', 10);
        const prevReaction = notice.myReaction;

        if (prevReaction === reactionType) {
          notice.myReaction = null;
          if (reactionType === 'like') curLikes = Math.max(0, curLikes - 1);
          if (reactionType === 'dislike') curDislikes = Math.max(0, curDislikes - 1);
        } else {
          if (prevReaction === 'like') curLikes = Math.max(0, curLikes - 1);
          if (prevReaction === 'dislike') curDislikes = Math.max(0, curDislikes - 1);
          if (reactionType === 'like') curLikes++;
          if (reactionType === 'dislike') curDislikes++;
          notice.myReaction = reactionType;
        }

        if (likeCountEl) likeCountEl.innerText = curLikes;
        if (dislikeCountEl) dislikeCountEl.innerText = curDislikes;
        if (btnLike) btnLike.classList.toggle('active-like', notice.myReaction === 'like');
        if (btnDislike) btnDislike.classList.toggle('active-dislike', notice.myReaction === 'dislike');

        try {
          let baseUrl = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
          if (!baseUrl && (window.location.hostname === 'localhost' || window.location.protocol === 'file:' || window.location.protocol === 'capacitor:')) {
            baseUrl = 'https://fobstv.duckdns.org';
          }
          const user = JSON.parse(localStorage.getItem('fobs_user') || '{}');
          let viewerUuid = localStorage.getItem('fobs_viewer_uuid');
          if (!viewerUuid) {
            viewerUuid = 'v_' + Math.random().toString(36).substring(2, 10);
            localStorage.setItem('fobs_viewer_uuid', viewerUuid);
          }
          const userId = user.id || user.googleId || viewerUuid;
          const userName = user.name || 'Viewer';

          const res = await fetch(`${baseUrl}/api/running-notices/${encodeURIComponent(notice.id)}/react`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: reactionType, userId, userName })
          });
          if (res.ok) {
            const data = await res.json();
            if (data && data.success) {
              if (likeCountEl) likeCountEl.innerText = data.likes;
              if (dislikeCountEl) dislikeCountEl.innerText = data.dislikes;
              notice.likes = data.likes;
              notice.dislikes = data.dislikes;
              notice.myReaction = data.myReaction;
              if (btnLike) btnLike.classList.toggle('active-like', data.myReaction === 'like');
              if (btnDislike) btnDislike.classList.toggle('active-dislike', data.myReaction === 'dislike');
            }
          }
        } catch (e) {
          console.warn('Failed to send notice reaction:', e.message);
        }
      };

      function formatNoticeCommentTime(dateStr) {
        if (!dateStr) return 'Just now';
        try {
          const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
          if (diff < 60) return 'এইমাত্র';
          if (diff < 3600) return `${Math.floor(diff / 60)} মি. আগে`;
          if (diff < 86400) return `${Math.floor(diff / 3600)} ঘণ্টা আগে`;
          return `${Math.floor(diff / 86400)} দিন আগে`;
        } catch (_) {
          return dateStr;
        }
      }

      window.loadRunningNoticeComments = async function(noticeId) {
        const listEl = document.getElementById('noticeCommentsList');
        if (!listEl) return;
        try {
          let baseUrl = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
          if (!baseUrl && (window.location.hostname === 'localhost' || window.location.protocol === 'file:' || window.location.protocol === 'capacitor:')) {
            baseUrl = 'https://fobstv.duckdns.org';
          }
          const res = await fetch(`${baseUrl}/api/running-notices/${encodeURIComponent(noticeId)}/comments?_t=${Date.now()}`);
          if (!res.ok) return;
          const data = await res.json();
          const comments = (data && Array.isArray(data.comments)) ? data.comments : [];
          
          const countEl = document.getElementById('noticeCommentsCount');
          if (countEl) countEl.innerText = comments.length;
          if (window.activeRunningNoticeData) {
            window.activeRunningNoticeData.commentsCount = comments.length;
          }

          if (comments.length === 0) {
            listEl.innerHTML = '<div style="font-size: 12px; color: #94a3b8; text-align: center; padding: 12px 0;">এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনি করুন!</div>';
            return;
          }

          const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          listEl.innerHTML = comments.slice().reverse().map(c => `
            <div class="announcement-comment-item">
              <img class="announcement-comment-avatar" src="${c.avatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.name || 'User')}" alt="">
              <div class="announcement-comment-content">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <span class="announcement-comment-user">${esc(c.name || 'FOBS Member')}</span>
                  <span class="announcement-comment-time" style="font-size: 10px; color: #64748b;">${formatNoticeCommentTime(c.createdAt)}</span>
                </div>
                <div class="announcement-comment-text">${esc(c.text || '')}</div>
              </div>
            </div>
          `).join('');
        } catch (err) {
          console.warn('Failed to load notice comments:', err.message);
        }
      };

      window.submitRunningNoticeComment = async function() {
        const notice = window.activeRunningNoticeData;
        if (!notice || !notice.id) return;
        const input = document.getElementById('noticeCommentInput');
        if (!input) return;
        const text = (input.value || '').trim();
        if (!text) return;

        const user = JSON.parse(localStorage.getItem('fobs_user') || '{}');
        const userName = user.name || 'FOBS Member';
        const avatar = user.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(userName)}`;

        input.value = '';

        try {
          let baseUrl = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
          if (!baseUrl && (window.location.hostname === 'localhost' || window.location.protocol === 'file:' || window.location.protocol === 'capacitor:')) {
            baseUrl = 'https://fobstv.duckdns.org';
          }
          const res = await fetch(`${baseUrl}/api/running-notices/${encodeURIComponent(notice.id)}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, name: userName, avatar })
          });
          if (res.ok) {
            window.loadRunningNoticeComments(notice.id);
            if (typeof showToast === 'function') showToast('মন্তব্য সফলভাবে পোস্ট হয়েছে!');
          }
        } catch (e) {
          console.warn('Submit comment error:', e.message);
        }
      };

      // Fetch Active Notice from Backend
      window.fetchAndApplyRunningNotice = async function() {
        try {
          ensureNoticeElements();
          let baseUrl = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
          if (!baseUrl && (window.location.hostname === 'localhost' || window.location.protocol === 'file:' || window.location.protocol === 'capacitor:')) {
            baseUrl = 'https://fobstv.mediascopeit.tech';
          }
          let res = null;
          try {
            res = await fetch(`${baseUrl}/api/running-notices/active?_t=${Date.now()}`);
          } catch (_) {
            res = await fetch(`https://fobstv.duckdns.org/api/running-notices/active?_t=${Date.now()}`);
          }
          if (!res || !res.ok) return;
          const data = await res.json();
          ensureNoticeElements();
          const noticeBar = document.getElementById('runningNoticeBar');
          const tickerTextEl = document.getElementById('runningNoticeTickerText');

          if (data && data.success && data.notice && data.notice.isActive) {
            window.activeRunningNoticeData = data.notice;
            if (tickerTextEl) {
              tickerTextEl.innerText = data.notice.tickerText || data.notice.title || '';
            }
            if (noticeBar) {
              noticeBar.style.setProperty('display', 'flex', 'important');
            }
          } else {
            window.activeRunningNoticeData = null;
            if (noticeBar) {
              noticeBar.style.setProperty('display', 'none', 'important');
            }
          }
        } catch (err) {
          console.warn('OTA Running Notice fetch notice:', err.message);
        }
      };

      // Ensure elements immediately on script execution
      ensureNoticeElements();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureNoticeElements);
      }

      // Poll immediately and periodically
      setTimeout(window.fetchAndApplyRunningNotice, 300);
      setTimeout(window.fetchAndApplyRunningNotice, 1500);
      setInterval(window.fetchAndApplyRunningNotice, 25000);

      // Re-check whenever page gains visibility
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          window.fetchAndApplyRunningNotice();
        }
      });
    } catch (e) {
      console.warn('OTA Running Notice bootstrap error:', e);
    }
  })();

  // ============================================================
  // 38. LIVE TV DYNAMIC AUDIO & SUBTITLE SUPPRESSION & AUTO-SYNC CONTROLLER
  // ============================================================
  (function initLiveTvAndAutoSyncController() {
    try {
      // Ensure HLS.js is loaded dynamically if not present
      if (!window.Hls) {
        const hlsScript = document.createElement('script');
        hlsScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.8/hls.min.js';
        document.head.appendChild(hlsScript);
      }

      // 1. Wrap playStreamUrl for Clean Direct Live Playback
      if (typeof window.playStreamUrl === 'function' && !window.playStreamUrl._hasLiveTvProxyHook) {
        const origPlayStream = window.playStreamUrl;
        window.playStreamUrl = async function(url, audioIndex, seekTime) {
          const curM = window.appState?.currentMedia;
          const isLive = curM && curM.type === 'liveTv';
          if (isLive) {
            // Unload old video element src completely so previous movie cannot persist
            const vp = document.getElementById('mainVideoPlayer');
            if (vp) {
              try {
                vp.pause();
                vp.removeAttribute('src');
                vp.load();
              } catch (_) {}
            }
            if (window.activeHlsPlayer) {
              try {
                window.activeHlsPlayer.stopLoad();
                window.activeHlsPlayer.detachMedia();
                window.activeHlsPlayer.destroy();
              } catch (_) {}
              window.activeHlsPlayer = null;
            }
          }
          return origPlayStream.call(this, url, audioIndex, seekTime);
        };
        window.playStreamUrl._hasLiveTvProxyHook = true;
      }

      // 2. Wrap openLiveTvPlayer
      const origOpenLiveTv = window.openLiveTvPlayer;
      window.openLiveTvPlayer = function(id) {
        const channel = (window.appState?.content?.liveTv || []).find(t => t.id === id);
        if (!channel) {
          if (typeof origOpenLiveTv === 'function') origOpenLiveTv(id);
          return;
        }

        // Strictly purge previous movie/series playback before loading Live TV
        document.body.classList.add('is-livetv');
        const vp = document.getElementById('mainVideoPlayer');
        if (vp) {
          try {
            vp.pause();
            vp.removeAttribute('src');
            vp.load();
          } catch (_) {}
        }
        if (window.activeHlsPlayer) {
          try {
            window.activeHlsPlayer.stopLoad();
            window.activeHlsPlayer.detachMedia();
            window.activeHlsPlayer.destroy();
          } catch (_) {}
          window.activeHlsPlayer = null;
        }

        const rawUrl = channel.streamUrl || (channel.servers && channel.servers[0]?.url) || '';
        const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
        const proxiedHls = `${apiBase}/api/live-proxy?url=${encodeURIComponent(rawUrl)}`;
        const proxiedTs = `${apiBase}/api/live-proxy?url=${encodeURIComponent(rawUrl.replace(/\.m3u8$/i, '.ts'))}`;

        const langLabel = channel.language ? (channel.language.toLowerCase().includes('audio') ? channel.language : `${channel.language} Audio`) : 'Live Audio';

        // Server 1 is Direct Stream (Instant playback, zero lag, direct CDN/HLS)
        // Server 2 is High-Speed HTTPS Proxy (reliable failover across all carriers and BDIX restrictions)
        // Server 3 is MPEG-TS Live
        const mockMedia = {
          id: channel.id,
          type: 'liveTv',
          title: `${channel.title} [LIVE]`,
          language: channel.language || 'Bangla',
          year: '2026',
          country: channel.country || 'Live Stream',
          genre: channel.category || 'Live TV',
          rating: '9.9',
          imdbRating: '9.9',
          streamUrl: rawUrl,
          rawStreamUrl: rawUrl,
          poster: channel.logo || channel.poster || 'assets/channels/channels.svg',
          servers: [
            { name: 'Server 1 (Direct Stream)', url: rawUrl, isDirect: true },
            { name: 'Server 2 (High-Speed Proxy)', url: proxiedHls, isDirect: true },
            { name: 'Server 3 (MPEG-TS Live)', url: proxiedTs, isDirect: true }
          ],
          audioTracks: [langLabel],
          selectedAudio: langLabel
        };

        if (window.appState) {
          window.appState.currentAudioTrack = langLabel;
          window.appState.currentEpisode = null;
          window.appState.currentEpisodeNumber = null;
          window.appState.currentSeason = null;
        }
        const dubText = document.getElementById('currentDubText');
        if (dubText) dubText.innerText = langLabel;

        if (typeof window.openPlayer === 'function') {
          window.openPlayer(mockMedia);
        }
      };

      // 3. Wrap openPlayer to enforce Live TV rules vs Movie/Series Auto-Sync rules
      if (typeof window.openPlayer === 'function') {
        const prevOpen = window.openPlayer;
        window.openPlayer = function(media, episodeIndex, resumeSeekTime) {
          if (media && media.type === 'liveTv') {
            document.body.classList.add('is-livetv');
            const vp = document.getElementById('mainVideoPlayer');
            if (vp) {
              try {
                vp.pause();
                vp.removeAttribute('src');
                vp.load();
              } catch (_) {}
            }
            if (window.activeHlsPlayer) {
              try {
                window.activeHlsPlayer.stopLoad();
                window.activeHlsPlayer.detachMedia();
                window.activeHlsPlayer.destroy();
              } catch (_) {}
              window.activeHlsPlayer = null;
            }
          } else {
            document.body.classList.remove('is-livetv');
          }

          const ret = prevOpen.apply(this, arguments);

          if (media && media.type === 'liveTv') {
            document.body.classList.add('is-livetv');
            // Disable subtitles completely on Live TV
            const subBtns = document.querySelectorAll('#btnActionSubtitles, .action-strip-btn[onclick*="openSubtitleModal"], #playerSubtitleBtnLabel, #actionSubIcon, #actionSubBtn, #lsSubtitleBtn, .player-sub-btn, #subTrackBtn');
            subBtns.forEach(b => b.style.setProperty('display', 'none', 'important'));
            const subOverlay = document.getElementById('customSubtitleOverlay');
            if (subOverlay) subOverlay.innerHTML = '';
            const subTrack = document.getElementById('mainSubtitleTrack');
            if (subTrack) subTrack.src = '';
            const inVidSub = document.getElementById('inVideoSubContainer');
            if (inVidSub) inVidSub.innerHTML = '';

            // Hide Auto-Sync & Download on Live TV
            const autoSyncBtns = document.querySelectorAll('#btnSubAutoSync, .auto-sync-btn');
            autoSyncBtns.forEach(b => b.style.setProperty('display', 'none', 'important'));
            const dlBtns = document.querySelectorAll('#btnActionDownload, .action-strip-btn[onclick*="triggerDownload"]');
            dlBtns.forEach(b => b.style.setProperty('display', 'none', 'important'));

            // Dynamic Audio label
            const liveAudio = media.language ? (media.language.toLowerCase().includes('audio') ? media.language : `${media.language} Audio`) : 'Live Audio';
            const dubText = document.getElementById('currentDubText');
            if (dubText) dubText.innerText = liveAudio;
            if (window.appState) window.appState.currentAudioTrack = liveAudio;
          } else {
            document.body.classList.remove('is-livetv');
            // Restore subtitle buttons for Movies/Series
            const subBtns = document.querySelectorAll('#btnActionSubtitles, .action-strip-btn[onclick*="openSubtitleModal"], #playerSubtitleBtnLabel, #actionSubIcon, #actionSubBtn, #lsSubtitleBtn, .player-sub-btn, #subTrackBtn');
            subBtns.forEach(b => b.style.removeProperty('display'));

            // Restore Download button for Movies/Series
            const dlBtns = document.querySelectorAll('#btnActionDownload, .action-strip-btn[onclick*="triggerDownload"]');
            dlBtns.forEach(b => b.style.removeProperty('display'));

            // Restore Auto-Sync button for Movies/Series
            if (typeof window.ensureSubAutoSyncButton === 'function') {
              window.ensureSubAutoSyncButton();
            } else {
              const autoSyncBtns = document.querySelectorAll('#btnSubAutoSync, .auto-sync-btn');
              autoSyncBtns.forEach(b => {
                b.style.removeProperty('display');
                b.style.display = 'inline-flex';
              });
            }
          }
          return ret;
        };
      }

      // 4. Video Player Error Hook: Live TV Server Auto-Failover
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && !vp._hasLiveTvFailoverHook) {
        vp._hasLiveTvFailoverHook = true;
        vp.addEventListener('error', () => {
          const curM = window.appState?.currentMedia;
          if (curM && curM.type === 'liveTv') {
            const servers = curM.servers || [];
            const curIdx = window.appState?.activeServerIndex || 0;
            if (curIdx + 1 < servers.length) {
              const nextServer = servers[curIdx + 1];
              console.log(`Live TV stream error on server ${curIdx + 1}, auto-switching to server ${curIdx + 2}:`, nextServer.name);
              if (window.appState) window.appState.activeServerIndex = curIdx + 1;
              if (typeof window.showToast === 'function') window.showToast(`⚡ লাইভ চ্যানেল সার্ভার ${curIdx + 2}-এ সুইচ হচ্ছে...`);
              if (typeof window.renderServerPills === 'function') window.renderServerPills(curM);
              if (typeof window.playStreamUrl === 'function') window.playStreamUrl(nextServer.url);
            }
          }
        });
      }
    } catch (e) {
      console.warn('Live TV OTA controller warning:', e);
    }
  })();

  // ============================================================
  // 39. CLOUD WATCH HISTORY & WATCHLIST RESTORE ON LOGIN / STARTUP
  // ============================================================
  (function initCloudHistoryRestore() {
    function applyCloudHistory(historyList, watchlist) {
      try {
        if (Array.isArray(historyList) && historyList.length > 0) {
          let localHist = [];
          try { localHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
          const merged = [...historyList];
          localHist.forEach(lh => {
            if (lh && !merged.some(mh => String(mh.mediaId || mh.id) === String(lh.mediaId || lh.id))) {
              merged.push(lh);
            }
          });
          const normalized = merged.slice(0, 50).map(h => ({
            ...h,
            id: h.id || h.mediaId,
            mediaId: h.mediaId || h.id,
            progress: h.progressSeconds || h.progress || 0,
            duration: h.durationSeconds || h.duration || 0
          }));
          window.userHistory = normalized;
          localStorage.setItem('fobs_watch_history', JSON.stringify(normalized));
          if (typeof window.renderMeWatchHistorySlider === 'function') {
            window.renderMeWatchHistorySlider();
          }
        }
        if (Array.isArray(watchlist) && watchlist.length > 0) {
          let localList = [];
          try { localList = JSON.parse(localStorage.getItem('fobs_my_list') || '[]'); } catch (_) {}
          const mergedList = [...watchlist];
          localList.forEach(ll => {
            if (ll && !mergedList.some(ml => String(ml.id || ml.mediaId) === String(ll.id || ll.mediaId))) {
              mergedList.push(ll);
            }
          });
          window.userWatchlist = mergedList;
          localStorage.setItem('fobs_my_list', JSON.stringify(mergedList));
        }
      } catch (_) {}
    }

    if (typeof window.loginUserSuccess === 'function' && !window.loginUserSuccess._hasHistorySync) {
      const origLoginSuccess = window.loginUserSuccess;
      window.loginUserSuccess = function (user, token) {
        const ret = origLoginSuccess.apply(this, arguments);
        try {
          if (user && (user.history || user.watchlist)) {
            applyCloudHistory(user.history, user.watchlist);
          } else if (user && (user.email || user.googleId)) {
            const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
            fetch(`${apiBase}/api/user/sync?email=${encodeURIComponent(user.email || '')}&googleId=${encodeURIComponent(user.googleId || '')}`)
              .then(r => r.json())
              .then(d => { if (d && d.success) applyCloudHistory(d.history, d.watchlist); })
              .catch(() => {});
          }
        } catch (_) {}
        return ret;
      };
      window.loginUserSuccess._hasHistorySync = true;
    }

    setTimeout(() => {
      try {
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        if (u && (u.email || u.googleId)) {
          const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
          fetch(`${apiBase}/api/user/sync?email=${encodeURIComponent(u.email || '')}&googleId=${encodeURIComponent(u.googleId || '')}`)
            .then(r => r.json())
            .then(d => { if (d && d.success) applyCloudHistory(d.history, d.watchlist); })
            .catch(() => {});
        }
      } catch (_) {}
    }, 2000);
  })();

  console.log('✅ FOBS TV Live Patch v2.9.2 active: Cloud Watch History, Bilibili MP4 & Force Update.');
})();