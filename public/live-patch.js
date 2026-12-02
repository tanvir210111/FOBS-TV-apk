// FOBS TV Live OTA Patch v3.2.1 - Thin Force-Update Only for Legacy Versions (< v3.3.4)
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '3.2.1';
  let vc = 0, vn = '';
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
      vc = Number(window.AndroidBridge.getAppVersionCode()) || 0;
      vn = String(window.AndroidBridge.getAppVersionName() || '');
    } else if (window.AndroidApp && typeof window.AndroidApp.getAppVersionCode === 'function') {
      vc = Number(window.AndroidApp.getAppVersionCode()) || 0;
      vn = String(window.AndroidApp.getAppVersionName() || '');
    } else if (typeof CURRENT_APP_VERSION_CODE !== 'undefined') {
      vc = Number(CURRENT_APP_VERSION_CODE) || 0;
    }
  } catch (_) {}

  if (vc >= 27 || vn === '3.3.4') {
    const m = document.getElementById('appUpdateModal');
    if (m) { m.classList.add('hidden'); m.style.setProperty('display', 'none', 'important'); }
    return;
  }

  function showLegacyForcePopup() {
    if (vc <= 0 || vc >= 27 || vn === '3.3.4') return;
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
    const t = document.getElementById('updateModalTitle');
    if (t) t.textContent = 'প্রিয়, সত্যিই অনেক Sorry! ❤️✨';
    const d = document.getElementById('updateModalDesc');
    if (d) d.textContent = 'আগের ভার্সনগুলোর কিছু সমস্যার জন্য মন থেকে অনেক Sorry! 🥰 আপনার জন্য একদম মাখনের মতো ফাস্ট ও নতুন FOBS TV v3.3.4 নিয়ে এসেছি—দয়া করে আগের অ্যাপটি Uninstall করে নতুন v3.3.4 ইনস্টল করে নিন, সব সমস্যা একদম ঠিক হয়ে গেছে! 💖🎬';
    const pill = document.getElementById('updateBadgePill');
    if (pill) pill.textContent = 'v3.3.4 Ready';
    const tag = document.getElementById('latestVersionTag');
    if (tag) tag.textContent = 'v3.3.4';
    const sz = document.getElementById('updateFileSize');
    if (sz) sz.textContent = '8.55 MB';
    const sb = document.querySelector('#btnStartUpdate span');
    if (sb) sb.textContent = 'Download New APK (v3.3.4)';
    const bb = document.getElementById('btnBrowserDownload');
    if (bb) {
      bb.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i> Download v3.3.4';
      bb.href = 'https://fobstv.duckdns.org/download/apk';
    }
    document.querySelectorAll('#btnLaterUpdate, #btnSkipUpdate, .update-close-btn, .btn-update-later, .update-notes-box, #updateNotesList, .update-notes-title').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
    });
  }

  setTimeout(showLegacyForcePopup, 2000);
  setTimeout(showLegacyForcePopup, 9000);
})();
