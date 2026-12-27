// FOBS TV Live OTA Patch v4.0.3 - Force Re-Login, Video-Click Sign-In & Clean Login Copy
// All previous OTA fixes (through v3.9.46) are compiled inside public/app-core-patch.js.
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '4.0.3';
  if (window._fobsForceReloginVer === '4.0.3') return;
  window._fobsForceReloginVer = '4.0.3';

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

  function promptSignInForVideo() {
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
  function hookVideoAuthGuards() {
    cleanLoginModalCopy();
    ['openPlayer', 'openPlayerById', 'playStreamUrl'].forEach((fn) => {
      if (typeof window[fn] === 'function' && !window[fn]._fobsAuthGuard402) {
        const origFn = window[fn];
        window[fn] = function () {
          if (!hasValidUserWithPhoto()) {
            promptSignInForVideo();
            return;
          }
          return origFn.apply(this, arguments);
        };
        window[fn]._fobsAuthGuard402 = true;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(hookVideoAuthGuards, 300), { once: true });
  } else {
    setTimeout(hookVideoAuthGuards, 300);
  }
  setTimeout(hookVideoAuthGuards, 1500);
})();
