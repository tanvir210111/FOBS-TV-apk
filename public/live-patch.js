// FOBS TV Live OTA Patch v4.0.1 - Force Re-Login & Mandatory Profile Photo Guard
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.0.1';
  if (window._fobsForceReloginVer === '4.0.1') return;
  window._fobsForceReloginVer = '4.0.1';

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

  function enforceLoginModal() {
    const ov = document.getElementById('simpleLoginModalOverlay');
    if (ov) {
      const closeBtn = ov.querySelector('.sheet-close-btn');
      if (closeBtn) closeBtn.style.display = hasValidUserWithPhoto() ? '' : 'none';
    }
    if (!hasValidUserWithPhoto()) {
      clearUserSession();
      if (typeof window.openSimpleLoginModal === 'function') {
        try { window.openSimpleLoginModal(); } catch (_) {}
      }
    }
  }

  // 1. One-time force logout for all existing users so everyone must log in again with a real photo
  try {
    if (!localStorage.getItem('fobs_forced_relogin_v335_1')) {
      clearUserSession();
      localStorage.setItem('fobs_forced_relogin_v335_1', '1');
    }
  } catch (_) {}

  // 2. Prevent closing the login modal or playing content without a valid login + real profile photo
  function hookAuthGuards() {
    if (typeof window.closeSimpleLoginModal === 'function' && !window.closeSimpleLoginModal._fobsLocked401) {
      const origClose = window.closeSimpleLoginModal;
      window.closeSimpleLoginModal = function () {
        if (!hasValidUserWithPhoto()) {
          enforceLoginModal();
          return;
        }
        return origClose.apply(this, arguments);
      };
      window.closeSimpleLoginModal._fobsLocked401 = true;
    }

    ['openPlayer', 'openPlayerById'].forEach((fn) => {
      if (typeof window[fn] === 'function' && !window[fn]._fobsAuthGuard401) {
        const origFn = window[fn];
        window[fn] = function () {
          if (!hasValidUserWithPhoto()) {
            enforceLoginModal();
            return;
          }
          return origFn.apply(this, arguments);
        };
        window[fn]._fobsAuthGuard401 = true;
      }
    });

    enforceLoginModal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(hookAuthGuards, 400), { once: true });
  } else {
    setTimeout(hookAuthGuards, 400);
  }
  setTimeout(hookAuthGuards, 1500);
  setInterval(() => {
    if (!hasValidUserWithPhoto()) enforceLoginModal();
  }, 4000);
})();
