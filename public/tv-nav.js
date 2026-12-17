/**
 * FOBS TV - Smart TV Remote (D-Pad) & PC Keyboard Navigation Engine v3.8.0
 * Zero-lag row-aware & band-aware spatial navigation for Android TV, Google TV, Mi Box, Fire TV, Tizen, webOS & PC.
 * Fixes:
 * - Capture-phase interception prevents Android WebView native focus/scroll double-handling & D-pad queuing
 * - Eliminates 600-node getComputedStyle layout thrashing & MutationObserver class-toggle feedback loops
 * - Disables content-visibility:auto & smooth-scroll lag in TV mode
 * - Strict horizontal band/container lock for Right/Left so Right NEVER jumps upward into the header
 */
(function () {
  'use strict';

  if (window._fobsTvNavEngineVer === '3.8.0') return;
  window._fobsTvNavEngineVer = '3.8.0';

  let currentFocused = null;
  let isNavActive = false;
  let lastRepeatNavTs = 0;

  const MODAL_SELECTORS = [
    '#simpleLoginModalOverlay',
    '#fobsNoticeReplyPopupOverlay',
    '#fobsUserReplyPopupOverlay',
    '#announcementPopupOverlay',
    '#runningNoticeDetailModal',
    '#appUpdateModal',
    '#subtitleModal',
    '#reportModalOverlay',
    '#languageSheetOverlay',
    '#seasonSheetOverlay',
    '#qualitySheetOverlay',
    '#downloadOptionsModal',
    '#comingSoonBookingModal',
    '#trailerPlayerModal',
    '#preBookingsModal',
    '#moreDetailsOverlay',
    '#mediaRequestModal',
    '#settingsModalOverlay',
    '#feedbackModalOverlay',
    '#messagesModalOverlay',
    '#activityModalOverlay',
    '#watchlistModalOverlay',
    '#historyModalOverlay',
    '#creditsOverlay',
    '#downloadsOverlay',
    '#downloadFolderModal',
    '#communityOverlay',
    '#fobsAuthModal',
    '.ls-side-drawer.open',
    '.bottom-sheet-overlay.open',
    '.details-modal.open',
    '.media-detail-overlay.open',
    '.mb-fullscreen-page-overlay'
  ];

  const ROW_CONTAINER_SELECTOR = [
    '.desktop-nav-menu',
    '.hero-spotlight-actions',
    '.hero-actions',
    '.horizontal-scroll',
    '.category-pills',
    '.episodes-scroll-row',
    '.action-strip',
    '.player-action-strip',
    '.ls-top-bar',
    '.ls-top-actions',
    '.ls-center-controls',
    '.ls-bottom-actions',
    '.ls-quick-pills',
    '.dl-quality-tabs',
    '.dl-season-selector',
    '.fobs-dl-seasons-bar',
    '.fobs-ann-actions',
    '.fobs-ann-poll-opts',
    '.mb-history-slider',
    '.fobs-dl-folder-grid',
    '.fobs-dl-eps-list',
    '.grid-3-col',
    '.channels-grid'
  ].join(', ');

  const SINGLE_ROW_SELECTOR = [
    '.desktop-nav-menu',
    '.hero-spotlight-actions',
    '.hero-actions',
    '.horizontal-scroll',
    '.category-pills',
    '.episodes-scroll-row',
    '.action-strip',
    '.player-action-strip',
    '.ls-center-controls',
    '.ls-bottom-actions',
    '.ls-quick-pills',
    '.dl-quality-tabs',
    '.dl-season-selector',
    '.fobs-dl-seasons-bar',
    '.fobs-ann-actions',
    '.mb-history-slider'
  ].join(', ');

  const FOCUSABLE_SELECTOR = [
    '.brand-logo',
    '.nav-tab-pill',
    '#searchInput',
    '.search-btn',
    '.nav-me-btn',
    '#headerUpdateBtn',
    '#runningNoticeBar',
    '.btn-hero-watch',
    '.btn-hero-list',
    '.btn-hero-info',
    '.category-pill',
    '.media-card',
    '.hero-peek-card',
    '.live-channel-card',
    '.channel-card',
    '.genre-card',
    '.action-btn',
    '.nav-icon-btn',
    '.tv-nav-item',
    '.bottom-tab-item',
    '.player-nav-btn',
    '.player-header-action-btn',
    '.pt-mini-play-btn',
    '.pt-action-btn',
    '.ls-icon-btn',
    '.ls-header-action-btn',
    '.ls-lock-pill-btn',
    '.ls-center-btn',
    '.ls-mini-play-btn',
    '.ls-action-pill',
    '.ls-speed-option',
    '.ls-lang-item',
    '.ls-drawer-close',
    '.player-control-btn',
    '.action-strip-btn',
    '.dub-dropdown-btn',
    '.season-dropdown-btn',
    '.cyan-community-pill',
    '.sub-tab-btn',
    '.sheet-option-btn',
    '.sheet-close-btn',
    '.ep-pill',
    '.episode-item',
    '.server-btn',
    '.subtitle-option',
    '.details-close-btn',
    '.modal-close-btn',
    '.mb-profile-header',
    '.mb-header-login-btn',
    '.mb-h-card',
    '.mb-history-header',
    '.mb-menu-row',
    '.mb-menu-item',
    '.mb-stat-box',
    '.mb-logout-btn',
    '.mb-page-back-btn',
    '.mb-page-action-btn',
    '.fobs-dl-folder-card',
    '.mb-dl-card',
    '.fobs-dl-season-pill',
    '.fobs-dl-play-btn',
    '.fobs-dl-action-btn',
    '.dl-q-tab',
    '.dl-season-btn',
    '.dl-ep-item'
  ].join(', ');

  const MODAL_INTERACTIVE_SELECTOR = [
    'button:not([disabled])',
    'a[href]',
    'input:not([type="hidden"]):not([disabled])',
    'textarea:not([disabled])',
    'select:not([disabled])',
    '.fobs-ann-poll-opt',
    '.announcement-react-btn',
    '.announcement-dismiss-btn',
    '.announcement-close-btn',
    '.announcement-comment-send',
    '.dl-q-tab',
    '.dl-season-btn',
    '.dl-ep-item',
    '.fobs-dl-folder-card',
    '.fobs-dl-season-pill',
    '.fobs-dl-play-btn',
    '.fobs-dl-action-btn',
    '.mb-dl-card',
    '.sheet-option-btn',
    '.sheet-close-btn',
    '.modal-close-btn',
    '.ls-speed-option',
    '.ls-lang-item',
    '.ls-drawer-close',
    '.sub-tab-btn',
    '.sub-track-item',
    '.sub-color-circle',
    '.sub-done-btn',
    '.subtitle-option-btn',
    '.mb-page-back-btn',
    '.mb-page-action-btn',
    '[onclick]',
    '[tabindex="0"]'
  ].join(', ');

  const isPcDesktopEnv = Boolean(
    window.FobsDesktop ||
    (window.process && window.process.type) ||
    /FOBS-TV-PC|Electron/i.test(navigator.userAgent || '') ||
    (/Windows NT|Macintosh/i.test(navigator.userAgent || '') && !/Android/i.test(navigator.userAgent || ''))
  );

  function isSmartTvEnv() {
    if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function') {
      try { if (window.AndroidApp.isTvDevice()) return true; } catch (_) {}
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.isTvDevice === 'function') {
      try { if (window.AndroidBridge.isTvDevice()) return true; } catch (_) {}
    }
    return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '') ||
           document.documentElement.classList.contains('fobs-tv-mode');
  }

  function injectTvPerfStyles() {
    if (document.getElementById('fobsTvRemotePerfStyles')) return;
    const st = document.createElement('style');
    st.id = 'fobsTvRemotePerfStyles';
    st.textContent = `
      html.fobs-tv-mode, html.fobs-tv-mode body,
      html.fobs-tv-mode .horizontal-scroll,
      html.fobs-tv-mode .grid-3-col,
      html.fobs-tv-mode .mb-fullscreen-page {
        scroll-behavior: auto !important;
      }
      html.fobs-tv-mode *, html.fobs-tv-mode *::before, html.fobs-tv-mode *::after {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      html.fobs-tv-mode .media-card,
      html.fobs-tv-mode .media-card:hover {
        contain: layout style paint !important;
        will-change: auto !important;
        box-shadow: none !important;
        transition: none !important;
        transform: none !important;
      }
      html.fobs-tv-mode .card-play-hover,
      html.fobs-tv-mode .hero-ambient-glow,
      html.fobs-tv-mode .glow-orb {
        display: none !important;
      }
      html.fobs-tv-mode .status-pulse-dot,
      html.fobs-tv-mode .update-pulse-badge,
      html.fobs-tv-mode .rn-dot {
        animation: none !important;
      }
      html.fobs-tv-mode .tv-focused {
        outline: 3px solid #00f2fe !important;
        outline-offset: 2px !important;
        box-shadow: none !important;
      }
      .tv-focused,
      .brand-logo.tv-focused,
      .search-btn.tv-focused,
      .fobs-dl-folder-card.tv-focused,
      .dl-q-tab.tv-focused,
      .dl-season-btn.tv-focused,
      .dl-ep-item.tv-focused,
      .fobs-dl-season-pill.tv-focused,
      .fobs-dl-play-btn.tv-focused,
      .fobs-dl-action-btn.tv-focused {
        outline: 3px solid #00f2fe !important;
        outline-offset: 2px !important;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }
  injectTvPerfStyles();

  // Universal Smart TV Auto-Fit & Overscan Normalization
  function applyUniversalTvViewportFit() {
    if (!isSmartTvEnv()) return;
    const docEl = document.documentElement;
    if (!docEl) return;
    docEl.classList.add('fobs-tv-mode');
    if (document.body) document.body.classList.add('fobs-tv-mode');

    try {
      const bridge = window.AndroidApp || window.AndroidBridge;
      if (bridge && typeof bridge.setLandscape === 'function' && window.innerHeight > window.innerWidth) {
        bridge.setLandscape();
      }
    } catch (_) {}

    const prevZoom = docEl.style.zoom;
    docEl.style.zoom = '1';
    const rawW = Math.max(window.innerWidth || 0, docEl.clientWidth || 0) || 1280;
    const rawH = Math.max(window.innerHeight || 0, docEl.clientHeight || 0) || 720;
    const landscapeW = Math.max(rawW, rawH);
    const landscapeH = Math.min(rawW, rawH);
    const rawScale = Math.min(landscapeW / 1360, landscapeH / 765);
    const scale = Math.max(0.45, Math.min(1.15, rawScale));
    const zoomStr = scale.toFixed(3);
    docEl.style.zoom = (prevZoom !== zoomStr) ? zoomStr : prevZoom;
  }

  applyUniversalTvViewportFit();
  window.addEventListener('resize', applyUniversalTvViewportFit);
  window.addEventListener('orientationchange', () => setTimeout(applyUniversalTvViewportFit, 150));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectTvPerfStyles();
      applyUniversalTvViewportFit();
    });
  }
  window.applyUniversalTvViewportFit = applyUniversalTvViewportFit;

  // Fast visibility check (no expensive getComputedStyle per card!)
  function isFastVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.disabled || el.getAttribute('aria-hidden') === 'true') return false;
    if (el.classList.contains('hidden')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isStyleVisible(el) {
    if (!isFastVisible(el)) return false;
    const cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  function isOverlayOpen(el) {
    if (!el || !isFastVisible(el)) return false;
    if (el.id === 'appUpdateModal' && el.classList.contains('hidden')) return false;
    const cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0' && cs.pointerEvents !== 'none';
  }

  function getTopOpenModal() {
    const candidates = [];
    for (const sel of MODAL_SELECTORS) {
      const list = document.querySelectorAll(sel);
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (isOverlayOpen(el)) {
          const z = parseInt(window.getComputedStyle(el).zIndex, 10);
          candidates.push({ el, z: Number.isFinite(z) ? z : 1000 });
        }
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.z - a.z);
    return candidates[0].el;
  }

  function getActiveFocusables() {
    const topModal = getTopOpenModal();
    if (topModal) {
      return Array.from(topModal.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isFastVisible);
    }

    const playerOverlay = document.getElementById('playerOverlay');
    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         (playerOverlay && playerOverlay.classList.contains('open'));

    if (isPlayerOpen && playerOverlay && isFastVisible(playerOverlay)) {
      const isFs = document.body.classList.contains('is-fullscreen');
      const lsUi = document.getElementById('landscapePlayerUI');
      const lsControlsVisible = lsUi && isStyleVisible(lsUi) && !lsUi.classList.contains('controls-hidden');
      if (isFs && lsControlsVisible) {
        const fsItems = Array.from(lsUi.querySelectorAll('button, .ls-action-pill, .ls-center-btn, .ls-icon-btn, .ls-mini-play-btn, .ls-header-action-btn, .ls-lock-pill-btn, #lsProgressWrapper, [tabindex="0"]'))
          .filter(isFastVisible);
        if (fsItems.length > 0) return fsItems;
      }
      const pItems = Array.from(playerOverlay.querySelectorAll(FOCUSABLE_SELECTOR + ', button:not([disabled]), input:not([type="hidden"]), [tabindex="0"]'))
        .filter(isFastVisible);
      if (pItems.length > 0) return pItems;
    }

    return Array.from(document.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isFastVisible);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = (el.type || '').toLowerCase();
      return type !== 'button' && type !== 'submit' && type !== 'checkbox' && type !== 'radio' && type !== 'range';
    }
    return Boolean(el.isContentEditable);
  }

  function scrollElementIntoViewFast(el) {
    if (!el) return;
    // Scroll horizontal row container immediately without smooth-scroll lag
    try {
      const row = el.closest('.horizontal-scroll, .episodes-scroll-row, .mb-history-slider, .dl-quality-tabs, .dl-season-selector, .category-pills, .fobs-dl-seasons-bar');
      if (row) {
        const rowRect = row.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const pad = 42;
        if (elRect.left < rowRect.left + pad) {
          row.scrollLeft += (elRect.left - rowRect.left - pad);
        } else if (elRect.right > rowRect.right - pad) {
          row.scrollLeft += (elRect.right - rowRect.right + pad);
        }
      }
    } catch (_) {}

    // Instant scrollIntoView so coordinates stay valid immediately on next D-pad tap
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    } catch (_) {
      try { el.scrollIntoView(false); } catch (__) {}
    }
  }

  function setFocus(el) {
    if (!el) return;
    if (currentFocused && currentFocused !== el) {
      currentFocused.classList.remove('tv-focused');
    }
    currentFocused = el;
    currentFocused.classList.add('tv-focused');

    // Keep native focus off non-input elements OR stale active buttons so WebView doesn't stick on old header buttons
    const tag = (el.tagName || '').toUpperCase();
    if (isEditableTarget(el)) {
      if (document.activeElement && document.activeElement !== el) {
        try { document.activeElement.blur(); } catch (_) {}
      }
    } else if (tag === 'BUTTON' || tag === 'A') {
      try { el.focus({ preventScroll: true }); } catch (_) {}
    } else {
      if (document.activeElement && document.activeElement !== document.body) {
        try { document.activeElement.blur(); } catch (_) {}
      }
    }

    scrollElementIntoViewFast(el);
    isNavActive = true;
  }

  function pickPreferredInitial(focusables) {
    return focusables.find(f =>
      f.classList.contains('fobs-ann-poll-opt') ||
      f.id === 'lsCenterPlayPauseBtn' ||
      f.classList.contains('btn-hero-watch') ||
      (f.classList.contains('nav-tab-pill') && f.classList.contains('active'))
    ) || focusables[0];
  }

  function findNextInDirection(direction) {
    const focusables = getActiveFocusables();
    if (!focusables.length) return null;

    if (!currentFocused || !currentFocused.isConnected || !isFastVisible(currentFocused) || !focusables.includes(currentFocused)) {
      return pickPreferredInitial(focusables);
    }

    // 1. Strict same-row horizontal stepping for carousels / strips / tabs / hero action buttons
    if (direction === 'right' || direction === 'left') {
      const singleRow = currentFocused.closest(SINGLE_ROW_SELECTOR);
      if (singleRow) {
        const siblings = focusables.filter(el => singleRow.contains(el));
        const idx = siblings.indexOf(currentFocused);
        if (idx !== -1) {
          if (direction === 'right' && idx + 1 < siblings.length) {
            return siblings[idx + 1];
          }
          if (direction === 'left' && idx - 1 >= 0) {
            return siblings[idx - 1];
          }
        }
      }
    }

    // Read all geometry upfront in one batch (prevents interleaved layout thrashing)
    const curRect = currentFocused.getBoundingClientRect();
    const curX = curRect.left + curRect.width / 2;
    const curY = curRect.top + curRect.height / 2;
    const curRowBox = currentFocused.closest(ROW_CONTAINER_SELECTOR);

    const rects = new Map();
    for (let i = 0; i < focusables.length; i++) {
      const el = focusables[i];
      if (el !== currentFocused) rects.set(el, el.getBoundingClientRect());
    }

    // 2. For Right/Left outside single-row (e.g. Header bar across nav pills -> search -> Me, or Grids):
    // STRICTLY require vertical band overlap so pressing Right NEVER jumps upward to Header or another row!
    if (direction === 'right' || direction === 'left') {
      let best = null;
      let bestScore = Infinity;

      for (const el of focusables) {
        if (el === currentFocused) continue;
        const r = rects.get(el);
        if (!r) continue;
        const tx = r.left + r.width / 2;
        const ty = r.top + r.height / 2;
        const dx = tx - curX;
        const dy = Math.abs(ty - curY);

        if (direction === 'right' && !(tx > curX + 6)) continue;
        if (direction === 'left' && !(tx < curX - 6)) continue;

        // Must share vertical overlap OR be within +/- 65% of element height (+16px margin)
        const vOverlap = Math.min(curRect.bottom, r.bottom) - Math.max(curRect.top, r.top);
        const yBand = Math.max(curRect.height, r.height) * 0.65 + 16;
        if (vOverlap <= 0 && dy > yBand) continue;

        const primary = direction === 'right' ? dx : -dx;
        const score = primary + dy * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      return best; // Stay put cleanly if at rightmost/leftmost item of that row!
    }

    // 3. For Down/Up: Find closest vertical row band first, then pick closest X within that band
    const candidates = [];
    for (const el of focusables) {
      if (el === currentFocused) continue;
      // If inside a single horizontal row (e.g. Header or a carousel), don't move to another card in same single-row on Up/Down
      if (curRowBox && curRowBox.matches(SINGLE_ROW_SELECTOR) && curRowBox.contains(el)) continue;

      const r = rects.get(el);
      if (!r) continue;
      const tx = r.left + r.width / 2;
      const ty = r.top + r.height / 2;

      if (direction === 'down') {
        if (!(ty > curY + 8 && r.bottom > curRect.bottom - 2)) continue;
        const primary = Math.max(1, r.top - curRect.bottom + 20, ty - curY);
        candidates.push({ el, r, tx, ty, primary, dx: Math.abs(tx - curX) });
      } else {
        if (!(ty < curY - 8 && r.top < curRect.top + 2)) continue;
        const primary = Math.max(1, curRect.top - r.bottom + 20, curY - ty);
        candidates.push({ el, r, tx, ty, primary, dx: Math.abs(tx - curX) });
      }
    }

    if (!candidates.length) return null;

    // Pick minimum vertical distance to identify the next row band
    let minPrimary = Infinity;
    for (const c of candidates) {
      if (c.primary < minPrimary) minPrimary = c.primary;
    }
    const bandSlack = Math.max(56, curRect.height * 0.55);

    let best = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      if (c.primary > minPrimary + bandSlack) continue;
      // Prefer horizontal X alignment inside that next row; also reward X overlap
      const hOverlap = Math.max(0, Math.min(curRect.right, c.r.right) - Math.max(curRect.left, c.r.left));
      const score = (c.dx * 1.6) + (c.primary * 0.9) - (hOverlap * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = c.el;
      }
    }
    return best;
  }

  function triggerElementActivate(el) {
    if (!el) return;
    if (isEditableTarget(el)) {
      try {
        el.focus();
        el.click();
      } catch (_) {}
      return;
    }
    el.click();
  }

  function handleBackNavigation() {
    if (typeof window.handleAndroidBack === 'function') {
      if (window.handleAndroidBack()) return true;
    }

    const topModal = getTopOpenModal();
    if (topModal) {
      if (topModal.id === 'announcementPopupOverlay' && (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked)) {
        const msg = window._fobsNoticeCommentLocked
          ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
          : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!';
        if (typeof window.showToast === 'function') window.showToast(msg);
        return true;
      }
      const closeBtn = topModal.querySelector('.announcement-close-btn, .announcement-dismiss-btn, .sheet-close-btn, .modal-close-btn, .ls-drawer-close, .details-close-btn, .mb-page-back-btn, #fobsReplyPopClose, #fobsNoticeRepCloseBtn');
      if (closeBtn && isFastVisible(closeBtn)) {
        closeBtn.click();
      } else {
        topModal.classList.remove('open');
        topModal.style.display = 'none';
      }
      return true;
    }

    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'));
    if (isPlayerOpen) {
      const closeBtn = document.getElementById('lsBackBtn') || document.getElementById('playerBackBtn');
      if (closeBtn) closeBtn.click();
      return true;
    }

    const homeTab = document.querySelector('.nav-tab-pill[data-tab="home"]') || document.querySelector('.bottom-tab-item[data-tab="home"]');
    if (homeTab && !homeTab.classList.contains('active')) {
      homeTab.click();
      setFocus(homeTab);
      return true;
    }
    return false;
  }

  function consumeKeyEvent(e) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
  }

  function handleKeyDown(e) {
    if (window._fobsTvNavEngineReplaced) return;
    if (!e || e.ctrlKey || e.altKey || e.metaKey) return;

    const key = e.key || '';
    const keyCode = e.keyCode || e.which;
    const activeEl = document.activeElement;

    const isDirRight = key === 'ArrowRight' || keyCode === 39 || keyCode === 22;
    const isDirLeft = key === 'ArrowLeft' || keyCode === 37 || keyCode === 21;
    const isDirDown = key === 'ArrowDown' || keyCode === 40 || keyCode === 20;
    const isDirUp = key === 'ArrowUp' || keyCode === 38 || keyCode === 19;
    const isEnterKey = key === 'Enter' || key === 'Select' || keyCode === 13 || keyCode === 23 || keyCode === 66 || (!isPcDesktopEnv && (key === ' ' || keyCode === 32));
    const isBackKey = key === 'Escape' || keyCode === 27 || (!isPcDesktopEnv && (key === 'Backspace' || keyCode === 8)) || keyCode === 10009 || keyCode === 461 || keyCode === 4;

    if (!isDirRight && !isDirLeft && !isDirDown && !isDirUp && !isEnterKey && !isBackKey) {
      return;
    }

    // 1. Inside text input / textarea when actively typing
    if (isEditableTarget(activeEl)) {
      if (isBackKey) {
        try { activeEl.blur(); } catch (_) {}
        setFocus(activeEl);
        consumeKeyEvent(e);
        return;
      }
      if (isDirDown && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const next = findNextInDirection('down');
        if (next) setFocus(next);
        consumeKeyEvent(e);
        return;
      }
      if (isDirUp && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const prev = findNextInDirection('up');
        if (prev) setFocus(prev);
        consumeKeyEvent(e);
        return;
      }
      return;
    }

    // Throttle key-hold repeats smoothly (never delay single taps!)
    if (e.repeat && (isDirRight || isDirLeft || isDirDown || isDirUp)) {
      const now = Date.now();
      if (now - lastRepeatNavTs < 85) {
        consumeKeyEvent(e);
        return;
      }
      lastRepeatNavTs = now;
    }

    // 2. On PC Desktop in active video player (with no modal open), let keyboard shortcuts handle seek/volume/play
    const isPlayerActive = document.body.classList.contains('player-open') ||
                           document.body.classList.contains('is-fullscreen') ||
                           Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'));
    const topModal = getTopOpenModal();
    if (isPcDesktopEnv && isPlayerActive && !topModal) {
      return;
    }

    // 3. On Smart TV in Fullscreen when controls are HIDDEN
    const isFs = document.body.classList.contains('is-fullscreen');
    const lsUi = document.getElementById('landscapePlayerUI');
    const controlsHidden = lsUi && lsUi.classList.contains('controls-hidden');
    if (isPlayerActive && !topModal && isFs && controlsHidden) {
      if (isEnterKey || isDirDown) {
        consumeKeyEvent(e);
        if (typeof window.resetLandscapeControlsTimer === 'function') window.resetLandscapeControlsTimer();
        const playBtn = document.getElementById('lsCenterPlayPauseBtn');
        if (playBtn) setFocus(playBtn);
        return;
      }
      if (isDirRight) {
        consumeKeyEvent(e);
        if (typeof window.seekRelative === 'function') window.seekRelative(10);
        return;
      }
      if (isDirLeft) {
        consumeKeyEvent(e);
        if (typeof window.seekRelative === 'function') window.seekRelative(-10);
        return;
      }
      if (isDirUp) {
        consumeKeyEvent(e);
        if (typeof window.adjustPlayerVolumeBy === 'function') window.adjustPlayerVolumeBy(0.05);
        return;
      }
    }

    // Keep player OSD awake while navigating controls
    if (isPlayerActive && !topModal && typeof window.resetLandscapeControlsTimer === 'function') {
      if (isDirRight || isDirLeft || isDirDown || isDirUp || isEnterKey) {
        window.resetLandscapeControlsTimer();
      }
    }

    // Seekbar focus shortcut
    if (currentFocused && (currentFocused.id === 'lsProgressWrapper' || currentFocused.id === 'portraitProgressWrapper')) {
      if (isDirRight) {
        if (typeof window.seekRelative === 'function') window.seekRelative(10);
        consumeKeyEvent(e);
        return;
      }
      if (isDirLeft) {
        if (typeof window.seekRelative === 'function') window.seekRelative(-10);
        consumeKeyEvent(e);
        return;
      }
    }

    // 4. D-Pad Arrow Navigation (always consume so Chromium spatial nav NEVER runs behind us!)
    if (isDirRight || isDirLeft || isDirDown || isDirUp) {
      consumeKeyEvent(e);
      const dir = isDirRight ? 'right' : (isDirLeft ? 'left' : (isDirDown ? 'down' : 'up'));
      const next = findNextInDirection(dir);
      if (next) setFocus(next);
      return;
    }

    if (isEnterKey) {
      consumeKeyEvent(e);
      if (currentFocused && isFastVisible(currentFocused)) {
        triggerElementActivate(currentFocused);
      } else if (activeEl && activeEl !== document.body && activeEl !== document.documentElement && isFastVisible(activeEl)) {
        triggerElementActivate(activeEl);
      } else {
        const focusables = getActiveFocusables();
        if (focusables.length > 0) {
          const initEl = pickPreferredInitial(focusables);
          setFocus(initEl);
          triggerElementActivate(initEl);
        }
      }
      return;
    }

    if (isBackKey) {
      if (handleBackNavigation()) {
        consumeKeyEvent(e);
      }
    }
  }

  // Throttled modal/overlay sync (only checks modal open/close transitions, NEVER runs on card class changes!)
  let lastTopModalEl = null;
  let syncModalTimer = null;
  function syncModalFocusOnTv() {
    if (!isSmartTvEnv() && !isNavActive) return;
    if (syncModalTimer) return;
    syncModalTimer = setTimeout(() => {
      syncModalTimer = null;
      const topModal = getTopOpenModal();
      const needsFocusInsideModal = topModal && (
        topModal !== lastTopModalEl ||
        !currentFocused ||
        !topModal.contains(currentFocused) ||
        !isFastVisible(currentFocused)
      );
      if (needsFocusInsideModal) {
        lastTopModalEl = topModal;
        const items = Array.from(topModal.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isFastVisible);
        if (items.length > 0) {
          const preferred = items.find(i =>
            i.classList.contains('fobs-ann-poll-opt') ||
            i.id === 'simpleLoginNameInput' ||
            i.classList.contains('ls-speed-option') ||
            i.classList.contains('ls-lang-item') ||
            i.classList.contains('sheet-option-btn') ||
            i.classList.contains('dl-q-tab')
          );
          setFocus(preferred || items[0]);
        }
      } else if (!topModal && lastTopModalEl) {
        lastTopModalEl = null;
        if (isSmartTvEnv()) {
          const focusables = getActiveFocusables();
          if (focusables.length > 0 && (!currentFocused || !isFastVisible(currentFocused))) {
            setFocus(pickPreferredInitial(focusables));
          }
        }
      }
    }, 90);
  }

  // Only watch childList on document.body + modal class mutations (NOT every .tv-focused toggle inside cards!)
  try {
    const obs = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'childList') {
          syncModalFocusOnTv();
          return;
        }
        if (m.type === 'attributes' && m.target && m.target !== currentFocused) {
          const t = m.target;
          if (t.classList && (t.classList.contains('open') || t.id?.includes('Modal') || t.id?.includes('Overlay') || t.classList.contains('ls-side-drawer') || t.classList.contains('bottom-sheet-overlay'))) {
            syncModalFocusOnTv();
            return;
          }
        }
      }
    });
    const attachObs = () => {
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    };
    if (document.body) attachObs();
    else document.addEventListener('DOMContentLoaded', attachObs);
  } catch (_) {}

  if (isSmartTvEnv()) {
    setTimeout(() => {
      const items = getActiveFocusables();
      if (items.length > 0 && !currentFocused) setFocus(pickPreferredInitial(items));
    }, 1200);
  }

  window.addEventListener('mousemove', function () {
    if (isNavActive && currentFocused && isPcDesktopEnv) {
      currentFocused.classList.remove('tv-focused');
      isNavActive = false;
    }
  }, { passive: true });

  // Capture-phase keydown on window ensures old listeners and WebView native spatial nav NEVER hijack or queue D-pad keys!
  window.addEventListener('keydown', handleKeyDown, true);
  window._fobsTeardownLegacyTvNav = function () {
    try { window.removeEventListener('keydown', handleKeyDown, true); } catch (_) {}
  };
  window.fobsTvNavSyncFocus = syncModalFocusOnTv;

  console.log('🎮 FOBS TV Remote & Keyboard D-Pad Navigation Engine v3.8.0 Active');
})();
