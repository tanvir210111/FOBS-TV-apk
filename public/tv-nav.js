/**
 * FOBS TV - Smart TV Remote (D-Pad) & PC Keyboard Navigation Engine v3.3.4
 * Full support for Android TV, Google TV, Mi Box, Fire TV, Tizen, webOS & PC:
 * - Any popup/modal (Announcements, Polls, Vote/Like/Comment/Close, Sign-In, DM Replies, Updates, Reports, Subtitles)
 * - Full Player remote control (Play/Pause, Seekbar, Vol -/Mute/Vol +, Prev/Next Episode, Audio, Quality, Speed, Subtitles)
 */
(function () {
  'use strict';

  let currentFocused = null;
  let isNavActive = false;

  const MODAL_SELECTORS = [
    '#simpleLoginModalOverlay',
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
    '#communityOverlay',
    '#fobsAuthModal',
    '.ls-side-drawer.open',
    '.bottom-sheet-overlay.open',
    '.details-modal.open',
    '.media-detail-overlay.open',
    '.mb-fullscreen-page-overlay'
  ];

  const FOCUSABLE_SELECTOR = [
    '.nav-tab-pill',
    '.nav-me-btn',
    '#searchInput',
    '.search-btn',
    '.btn-hero-watch',
    '.btn-hero-list',
    '.btn-hero-info',
    '.tv-nav-item',
    '.media-card',
    '.bottom-tab-item',
    '.category-pill',
    '.hero-peek-card',
    '.live-channel-card',
    '.channel-card',
    '.genre-card',
    '.action-btn',
    '.nav-icon-btn',
    '.search-input',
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
    '.mb-page-action-btn'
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
    return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
  }

  // Universal Smart TV Auto-Fit & Overscan Normalization
  // Normalizes any TV DPI / resolution (720p, 1080p, 4K, 24" to 75"+) to a clean ~1360x765 canvas
  // AND guarantees Smart TV NEVER falls back to portrait or mobile UI regardless of login/history state.
  function applyUniversalTvViewportFit() {
    if (!isSmartTvEnv()) return;
    const docEl = document.documentElement;
    if (!docEl) return;
    docEl.classList.add('fobs-tv-mode');
    if (document.body) document.body.classList.add('fobs-tv-mode');

    // Enforce landscape on Smart TV if native bridge ever drifted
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
    if (prevZoom !== zoomStr) {
      docEl.style.zoom = zoomStr;
    } else {
      docEl.style.zoom = prevZoom;
    }
  }

  applyUniversalTvViewportFit();
  window.addEventListener('resize', applyUniversalTvViewportFit);
  window.addEventListener('orientationchange', () => setTimeout(applyUniversalTvViewportFit, 150));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyUniversalTvViewportFit);
  }
  window.applyUniversalTvViewportFit = applyUniversalTvViewportFit;

  function isVisible(el) {
    if (!el || !document.body.contains(el)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isOverlayOpen(el) {
    if (!el || !isVisible(el)) return false;
    if (el.id === 'appUpdateModal' && el.classList.contains('hidden')) return false;
    const cs = window.getComputedStyle(el);
    if (cs.pointerEvents === 'none') return false;
    return true;
  }

  function getTopOpenModal() {
    const candidates = [];
    for (const sel of MODAL_SELECTORS) {
      document.querySelectorAll(sel).forEach(el => {
        if (isOverlayOpen(el)) {
          const z = parseInt(window.getComputedStyle(el).zIndex, 10);
          candidates.push({ el, z: Number.isFinite(z) ? z : 1000 });
        }
      });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.z - a.z);
    return candidates[0].el;
  }

  function getVisibleFocusables() {
    // 1. Top-most visible popup, poll, sign-in modal, or player side drawer captures D-Pad first
    const topModal = getTopOpenModal();
    if (topModal) {
      const items = Array.from(topModal.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isVisible);
      if (items.length > 0) return items;
    }

    // 2. If video player is open
    const playerOverlay = document.getElementById('playerOverlay');
    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         (playerOverlay && playerOverlay.classList.contains('open'));

    if (isPlayerOpen && playerOverlay && isVisible(playerOverlay)) {
      const isFs = document.body.classList.contains('is-fullscreen');
      const lsUi = document.getElementById('landscapePlayerUI');
      const lsControlsVisible = lsUi && isVisible(lsUi) && !lsUi.classList.contains('controls-hidden');
      if (isFs && lsControlsVisible) {
        const fsItems = Array.from(lsUi.querySelectorAll('button, .ls-action-pill, .ls-center-btn, .ls-icon-btn, .ls-mini-play-btn, .ls-header-action-btn, .ls-lock-pill-btn, #lsProgressWrapper, [tabindex="0"]'))
          .filter(isVisible);
        if (fsItems.length > 0) return fsItems;
      }
      const pItems = Array.from(playerOverlay.querySelectorAll(FOCUSABLE_SELECTOR + ', button, input, textarea, [tabindex="0"]'))
        .filter(isVisible);
      if (pItems.length > 0) return pItems;
    }

    // 3. Normal home / movies / series / liveTv / me view
    return Array.from(document.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isVisible);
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

  function setFocus(el) {
    if (!el) return;
    if (currentFocused && currentFocused !== el) {
      currentFocused.classList.remove('tv-focused');
    }
    currentFocused = el;
    currentFocused.classList.add('tv-focused');
    // Only natively focus non-text elements so TV software keyboard doesn't pop up during D-Pad scrolling
    if (!isEditableTarget(el)) {
      try { currentFocused.focus({ preventScroll: true }); } catch (_) {}
    } else if (document.activeElement && isEditableTarget(document.activeElement) && document.activeElement !== el) {
      try { document.activeElement.blur(); } catch (_) {}
    }

    try {
      currentFocused.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest'
      });
    } catch (_) {}
    isNavActive = true;
  }

  function findNextInDirection(direction) {
    const focusables = getVisibleFocusables();
    if (!focusables.length) return null;

    if (!currentFocused || !document.body.contains(currentFocused) || !isVisible(currentFocused) || !focusables.includes(currentFocused)) {
      // Pick logical initial focus inside modal/player/page
      const preferred = focusables.find(f => f.classList.contains('fobs-ann-poll-opt') || f.id === 'lsCenterPlayPauseBtn' || f.classList.contains('btn-hero-watch'));
      return preferred || focusables[0];
    }

    const curRect = currentFocused.getBoundingClientRect();
    const curX = curRect.left + curRect.width / 2;
    const curY = curRect.top + curRect.height / 2;

    let bestCandidate = null;
    let minDistance = Infinity;

    for (const el of focusables) {
      if (el === currentFocused) continue;
      const rect = el.getBoundingClientRect();
      const targetX = rect.left + rect.width / 2;
      const targetY = rect.top + rect.height / 2;

      const dx = targetX - curX;
      const dy = targetY - curY;

      let isValidDirection = false;
      let primaryDist = 0;
      let secondaryDist = 0;

      if (direction === 'right') {
        isValidDirection = targetX > curX + 8;
        primaryDist = dx;
        secondaryDist = Math.abs(dy);
      } else if (direction === 'left') {
        isValidDirection = targetX < curX - 8;
        primaryDist = -dx;
        secondaryDist = Math.abs(dy);
      } else if (direction === 'down') {
        isValidDirection = targetY > curY + 8;
        primaryDist = dy;
        secondaryDist = Math.abs(dx);
      } else if (direction === 'up') {
        isValidDirection = targetY < curY - 8;
        primaryDist = -dy;
        secondaryDist = Math.abs(dx);
      }

      if (isValidDirection) {
        const distance = Math.hypot(primaryDist, secondaryDist * 2.1);
        if (distance < minDistance) {
          minDistance = distance;
          bestCandidate = el;
        }
      }
    }

    return bestCandidate;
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
      const handled = window.handleAndroidBack();
      if (handled) return true;
    }

    const topModal = getTopOpenModal();
    if (topModal) {
      if (topModal.id === 'announcementPopupOverlay' && window._fobsPollVoteLocked) {
        if (typeof window.showToast === 'function') window.showToast('ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!');
        return true;
      }
      const closeBtn = topModal.querySelector('.announcement-close-btn, .announcement-dismiss-btn, .sheet-close-btn, .modal-close-btn, .ls-drawer-close, .details-close-btn, .mb-page-back-btn, #fobsReplyPopClose');
      if (closeBtn && isVisible(closeBtn)) {
        closeBtn.click();
      } else {
        topModal.classList.remove('open');
        topModal.style.display = 'none';
      }
      return true;
    }

    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         document.querySelector('.player-view-overlay.open');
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

  function handleKeyDown(e) {
    if (e.defaultPrevented) return;
    const key = e.key || '';
    const keyCode = e.keyCode || e.which;
    const activeEl = document.activeElement;

    // 1. Inside text input / textarea when actively editing
    if (isEditableTarget(activeEl)) {
      if (key === 'Escape' || keyCode === 27 || keyCode === 4) {
        try { activeEl.blur(); } catch (_) {}
        setFocus(activeEl);
        e.preventDefault();
        return;
      }
      if ((key === 'ArrowDown' || keyCode === 40) && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const next = findNextInDirection('down');
        if (next) setFocus(next);
        e.preventDefault();
        return;
      }
      if ((key === 'ArrowUp' || keyCode === 38) && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const prev = findNextInDirection('up');
        if (prev) setFocus(prev);
        e.preventDefault();
        return;
      }
      return;
    }

    if (e.ctrlKey || e.altKey || e.metaKey) return;

    // 2. On PC Desktop, let setupPlayerKeyboardShortcuts handle player shortcuts when fullscreen/playing
    const isPlayerActive = document.body.classList.contains('player-open') ||
                           document.body.classList.contains('is-fullscreen') ||
                           Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'));
    const topModal = getTopOpenModal();
    if (isPcDesktopEnv && isPlayerActive && !topModal) {
      return;
    }

    // 3. On Smart TV in Fullscreen when controls are HIDDEN:
    // OK / ArrowDown wakes OSD & focuses Play/Pause; Left/Right seeks; Up changes volume
    const isFs = document.body.classList.contains('is-fullscreen');
    const lsUi = document.getElementById('landscapePlayerUI');
    const controlsHidden = lsUi && lsUi.classList.contains('controls-hidden');
    if (isPlayerActive && !topModal && isFs && controlsHidden) {
      if (key === 'Enter' || key === ' ' || key === 'Select' || keyCode === 13 || keyCode === 23 || keyCode === 66 || key === 'ArrowDown' || keyCode === 40) {
        e.preventDefault();
        if (typeof window.resetLandscapeControlsTimer === 'function') window.resetLandscapeControlsTimer();
        const playBtn = document.getElementById('lsCenterPlayPauseBtn');
        if (playBtn) setFocus(playBtn);
        return;
      }
      if (key === 'ArrowRight' || keyCode === 39) {
        e.preventDefault();
        if (typeof window.seekRelative === 'function') window.seekRelative(10);
        return;
      }
      if (key === 'ArrowLeft' || keyCode === 37) {
        e.preventDefault();
        if (typeof window.seekRelative === 'function') window.seekRelative(-10);
        return;
      }
      if (key === 'ArrowUp' || keyCode === 38) {
        e.preventDefault();
        if (typeof window.adjustPlayerVolumeBy === 'function') window.adjustPlayerVolumeBy(0.05);
        return;
      }
    }

    // Keep player OSD timer awake during remote navigation
    if (isPlayerActive && !topModal && typeof window.resetLandscapeControlsTimer === 'function') {
      if ([37, 38, 39, 40, 13, 23, 66].includes(keyCode) || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Select'].includes(key)) {
        window.resetLandscapeControlsTimer();
      }
    }

    // If Progress Seekbar is focused in player, Left/Right seeks!
    if (currentFocused && (currentFocused.id === 'lsProgressWrapper' || currentFocused.id === 'portraitProgressWrapper')) {
      if (key === 'ArrowRight' || keyCode === 39) {
        if (typeof window.seekRelative === 'function') window.seekRelative(10);
        e.preventDefault();
        return;
      }
      if (key === 'ArrowLeft' || keyCode === 37) {
        if (typeof window.seekRelative === 'function') window.seekRelative(-10);
        e.preventDefault();
        return;
      }
    }

    // 4. D-Pad Arrow Navigation
    if (key === 'ArrowRight' || keyCode === 39) {
      const next = findNextInDirection('right');
      if (next) { setFocus(next); e.preventDefault(); }
    } else if (key === 'ArrowLeft' || keyCode === 37) {
      const next = findNextInDirection('left');
      if (next) { setFocus(next); e.preventDefault(); }
    } else if (key === 'ArrowDown' || keyCode === 40) {
      const next = findNextInDirection('down');
      if (next) { setFocus(next); e.preventDefault(); }
    } else if (key === 'ArrowUp' || keyCode === 38) {
      const next = findNextInDirection('up');
      if (next) { setFocus(next); e.preventDefault(); }
    } else if (key === 'Enter' || key === 'Select' || keyCode === 13 || keyCode === 23 || keyCode === 66 || (!isPcDesktopEnv && (key === ' ' || keyCode === 32))) {
      if (currentFocused && isVisible(currentFocused)) {
        triggerElementActivate(currentFocused);
        e.preventDefault();
      } else if (activeEl && activeEl !== document.body && activeEl !== document.documentElement && isVisible(activeEl)) {
        triggerElementActivate(activeEl);
        e.preventDefault();
      } else {
        const focusables = getVisibleFocusables();
        if (focusables.length > 0) {
          setFocus(focusables[0]);
          triggerElementActivate(focusables[0]);
          e.preventDefault();
        }
      }
    } else if (key === 'Escape' || keyCode === 27 || (!isPcDesktopEnv && (key === 'Backspace' || keyCode === 8)) || keyCode === 10009 || keyCode === 461 || keyCode === 4) {
      if (handleBackNavigation()) {
        e.preventDefault();
      }
    }
  }

  // Auto-focus inside newly opened popups / polls / modals on Smart TV
  let lastTopModalEl = null;
  function syncModalFocusOnTv() {
    if (!isSmartTvEnv() && !isNavActive) return;
    const topModal = getTopOpenModal();
    const needsFocusInsideModal = topModal && (
      topModal !== lastTopModalEl ||
      !currentFocused ||
      !topModal.contains(currentFocused) ||
      !isVisible(currentFocused)
    );
    if (needsFocusInsideModal) {
      lastTopModalEl = topModal;
      setTimeout(() => {
        const currentTop = getTopOpenModal();
        if (!currentTop) return;
        if (currentFocused && currentTop.contains(currentFocused) && isVisible(currentFocused)) return;
        const items = Array.from(currentTop.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isVisible);
        if (items.length > 0) {
          const preferred = items.find(i =>
            i.classList.contains('fobs-ann-poll-opt') ||
            i.id === 'simpleLoginNameInput' ||
            i.classList.contains('ls-speed-option') ||
            i.classList.contains('ls-lang-item') ||
            i.classList.contains('sheet-option-btn')
          );
          setFocus(preferred || items[0]);
        }
      }, 120);
    } else if (!topModal && lastTopModalEl) {
      lastTopModalEl = null;
      if (isSmartTvEnv()) {
        setTimeout(() => {
          const focusables = getVisibleFocusables();
          if (focusables.length > 0 && (!currentFocused || !isVisible(currentFocused))) {
            setFocus(focusables[0]);
          }
        }, 120);
      }
    }
  }

  try {
    const obs = new MutationObserver(() => syncModalFocusOnTv());
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
      });
    }
  } catch (_) {}

  // Initialize first focus cleanly on Smart TV
  if (isSmartTvEnv()) {
    setTimeout(() => {
      const items = getVisibleFocusables();
      if (items.length > 0 && !currentFocused) setFocus(items[0]);
    }, 1500);
  }

  // Remove focus highlight on mouse movement on PC so desktop mouse stays clean
  window.addEventListener('mousemove', function () {
    if (isNavActive && currentFocused && isPcDesktopEnv) {
      currentFocused.classList.remove('tv-focused');
      isNavActive = false;
    }
  }, { passive: true });

  // Sync currentFocused when native element receives focus on Smart TV
  document.addEventListener('focusin', function (e) {
    if (!isSmartTvEnv()) return;
    const t = e.target;
    if (t && t !== document.body && t !== document.documentElement && !isEditableTarget(t) && isVisible(t)) {
      if (currentFocused && currentFocused !== t) currentFocused.classList.remove('tv-focused');
      currentFocused = t;
      t.classList.add('tv-focused');
      isNavActive = true;
    }
  }, true);

  window.addEventListener('keydown', handleKeyDown);
  window.fobsTvNavSyncFocus = syncModalFocusOnTv;

  console.log('🎮 FOBS TV Remote & Keyboard D-Pad Navigation Engine v3.3.4 Active');
})();
