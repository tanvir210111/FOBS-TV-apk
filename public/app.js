
// Universal HTML Escaper for Safe Badge & Text Rendering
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

// ============================================================
// FOBS TV IN-APP OFFLINE DOWNLOAD & INDEXEDDB STORAGE ENGINE
// ============================================================
const OFFLINE_DB_NAME = 'fobs_offline_store';
const OFFLINE_STORE_NAME = 'media_files';

function openOfflineDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = window.indexedDB.open(OFFLINE_DB_NAME, 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE_NAME)) {
        db.createObjectStore(OFFLINE_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

async function saveOfflineMedia(record) {
  try {
    const db = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([OFFLINE_STORE_NAME], 'readwrite');
      const store = tx.objectStore(OFFLINE_STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.warn('saveOfflineMedia warning:', err.message);
    return false;
  }
}

async function getOfflineMedia(id) {
  try {
    const db = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([OFFLINE_STORE_NAME], 'readonly');
      const store = tx.objectStore(OFFLINE_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    return null;
  }
}

async function removeOfflineMedia(id) {
  try {
    const db = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([OFFLINE_STORE_NAME], 'readwrite');
      const store = tx.objectStore(OFFLINE_STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    return false;
  }
}

// ----------------------------------------------------
// VIDEO ISSUE REPORTING HANDLERS
// ----------------------------------------------------
function openReportModal() {
  const overlay = document.getElementById('reportModalOverlay');
  if (!overlay) return;
  const currentMedia = appState.currentMedia;
  const title = currentMedia ? (currentMedia.title || 'Video') : 'Current Video';
  const subEl = document.getElementById('reportMediaSubtitle');
  if (subEl) {
    const isSeries = currentMedia?.type === 'series' || !!currentMedia?.seasons;
    const epNum = appState.currentEpisode?.number || (appState.currentEpisodeIndex !== undefined ? appState.currentEpisodeIndex + 1 : 1);
    const audio = appState.currentAudioTrack || 'Default Audio';
    subEl.innerText = isSeries ? `${title} • Episode ${epNum} • Audio: ${audio}` : `${title} • Audio: ${audio}`;
  }
  const details = document.getElementById('reportDetailsInput');
  if (details) details.value = '';
  overlay.classList.add('open');
  overlay.style.display = 'flex';
}
window.openReportModal = openReportModal;

function closeReportModal(e) {
  if (e && e.target !== document.getElementById('reportModalOverlay') && !e.target.closest('.sheet-close-btn')) return;
  const overlay = document.getElementById('reportModalOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
  }
}
window.closeReportModal = closeReportModal;

async function submitVideoReport() {
  const currentMedia = appState.currentMedia;
  const reasonRadio = document.querySelector('input[name="reportReason"]:checked');
  const reason = reasonRadio ? reasonRadio.value : 'Playback Issue';
  const details = document.getElementById('reportDetailsInput')?.value || '';
  const isSeries = currentMedia?.type === 'series' || !!currentMedia?.seasons;
  const epNum = appState.currentEpisode?.number || (appState.currentEpisodeIndex !== undefined ? appState.currentEpisodeIndex + 1 : 1);
  const audio = appState.currentAudioTrack || 'Default';

  const user = currentUser || JSON.parse(localStorage.getItem('fobs_user') || '{}');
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
    season: isSeries ? (appState.currentSeason || 1) : 0,
    episode: isSeries ? epNum : 0,
    audioTrack: audio,
    streamUrl: appState.currentStreamUrl || '',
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
    const targetUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? `${API_BASE_URL}/api/reports` : '/api/reports';
    const res = await fetch(targetUrl, {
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
        }
      } catch (_) {}
      showToast('✅ আপনার রিপোর্ট জমা নেওয়া হয়েছে। দ্রুত সমাধান করা হবে।');
      closeReportModal();
    } else {
      showToast('⚠️ রিপোর্ট পাঠাতে সমস্যা হয়েছে, আবার চেষ্টা করুন।');
    }
  } catch (e) {
    showToast('✅ আপনার রিপোর্ট জমা নেওয়া হয়েছে। দ্রুত সমাধান করা হবে।');
    closeReportModal();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-paper-plane" style="margin-right: 6px;"></i> রিপোর্ট জমা দিন';
    }
  }
}
window.submitVideoReport = submitVideoReport;

// ----------------------------------------------------
// 1-STEP SIMPLE LOGIN MODAL (NO GOOGLE / NO OTP)
// ----------------------------------------------------
function isUserLoggedIn() {
  if (!currentUser) {
    // 1. Check in localStorage
    try {
      const raw = localStorage.getItem('fobs_user');
      if (raw) currentUser = JSON.parse(raw);
    } catch(e) {}

    // 2. Fallback to document.cookie (survives when localStorage is cleared by browser cleaners)
    if (!currentUser) {
      try {
        const match = document.cookie.match(/fobs_user=([^;]+)/);
        if (match) currentUser = JSON.parse(decodeURIComponent(match[1]));
      } catch(e) {}
    }

    // 3. Fallback to Android Native SharedPreferences (100% persistent in APK)
    if (!currentUser && window.AndroidApp && typeof window.AndroidApp.getUserSession === 'function') {
      try {
        const nativeRaw = window.AndroidApp.getUserSession();
        if (nativeRaw) currentUser = JSON.parse(nativeRaw);
      } catch(e) {}
    }
  }

  if (!currentUser || typeof currentUser !== 'object') return false;
  const name = (currentUser.name || '').trim();
  const email = (currentUser.email || '').trim().toLowerCase();
  
  // Strict Login Gate: Must have a real name AND a valid @gmail.com email
  if (!name || name.toLowerCase() === 'user' || name.toLowerCase() === 'registered member' || name.toLowerCase() === 'viewer') {
    return false;
  }
  if (!email || !email.includes('@') || !email.endsWith('@gmail.com') || email === '@gmail.com') {
    return false;
  }
  return true;
}
window.isUserLoggedIn = isUserLoggedIn;

function openSimpleLoginModal() {
  const overlay = document.getElementById('simpleLoginModalOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.style.setProperty('z-index', '99999999', 'important');
    overlay.style.setProperty('position', 'fixed', 'important');
    overlay.style.setProperty('inset', '0', 'important');
    overlay.style.setProperty('visibility', 'visible', 'important');
    overlay.style.setProperty('opacity', '1', 'important');
  }
  const vp = document.getElementById('mainVideoPlayer');
  if (vp && !vp.paused) {
    try { vp.pause(); } catch(e) {}
  }
  const loader = document.getElementById('videoLoader');
  if (loader) loader.classList.remove('active');
  setTimeout(() => {
    const nameInput = document.getElementById('simpleLoginNameInput');
    if (nameInput) nameInput.focus();
  }, 250);
}
window.openSimpleLoginModal = openSimpleLoginModal;

function closeSimpleLoginModal(e) {
  if (e && e.target !== document.getElementById('simpleLoginModalOverlay') && !e.target.closest('.sheet-close-btn')) return;
  const overlay = document.getElementById('simpleLoginModalOverlay');
  if (overlay) overlay.style.display = 'none';

  // If user is NOT logged in and closed/cancelled the modal, ensure playback is unconditionally stopped
  if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
    const vp = document.getElementById('mainVideoPlayer');
    if (vp) {
      try { vp.pause(); vp.currentTime = 0; } catch(err) {}
    }
    const embedFrame = document.getElementById('mainEmbedPlayer');
    if (embedFrame) {
      embedFrame.src = 'about:blank';
      embedFrame.style.display = 'none';
    }
    const playerOverlay = document.getElementById('playerOverlay');
    if (playerOverlay && playerOverlay.classList.contains('open')) {
      if (typeof closePlayer === 'function') {
        closePlayer();
      } else {
        playerOverlay.classList.remove('open');
        playerOverlay.style.display = 'none';
      }
    }
    if (window.appState) {
      window.appState.pendingOpenMedia = null;
      window.appState.pendingPlay = null;
    }
  }
}
window.closeSimpleLoginModal = closeSimpleLoginModal;

async function submitSimpleLogin() {
  const nameInput = document.getElementById('simpleLoginNameInput');
  const emailInput = document.getElementById('simpleLoginEmailInput');
  const name = nameInput ? nameInput.value.trim() : '';
  let email = emailInput ? emailInput.value.trim() : '';

  if (!name) {
    showToast('⚠️ অনুগ্রহ করে আপনার নাম লিখুন');
    nameInput?.focus();
    return;
  }
  if (!email) {
    showToast('⚠️ অনুগ্রহ করে আপনার জিমেইল লিখুন');
    emailInput?.focus();
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.endsWith('@gmail.com') || cleanEmail === '@gmail.com') {
    showToast('⚠️ ইমেইলের শেষে অবশ্যই @gmail.com থাকতে হবে!');
    emailInput?.focus();
    return;
  }
  email = cleanEmail;
  const cleanName = (name && name.trim()) ? name.trim() : cleanEmail.split('@')[0];

  const btn = document.getElementById('btnSubmitSimpleLogin');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> সাইন-ইন হচ্ছে...';
  }

  try {
    const appVer = (typeof CURRENT_APP_VERSION_NAME !== 'undefined' ? CURRENT_APP_VERSION_NAME : '3.1.8');
    const res = await fetch(`${API_BASE_URL}/api/auth/simple-login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-version': appVer
      },
      body: JSON.stringify({ email: cleanEmail, name: cleanName, appVersion: appVer })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      loginUserSuccess(data.user, data.token);
      closeSimpleLoginModal();
      showToast(`🎉 স্বাগতম ${data.user.name}!`);
      
      // Auto-resume pending video playback or open pending media
      if (appState.pendingOpenMedia) {
        const { type, id, media, episodeIndex } = appState.pendingOpenMedia;
        appState.pendingOpenMedia = null;
        if (media) {
          openPlayer(media, episodeIndex || 0);
        } else if (id) {
          openPlayerById(type || 'movie', id);
        }
      } else if (appState.pendingPlay) {
        const { url, audioIndex, seekTime } = appState.pendingPlay;
        appState.pendingPlay = null;
        setTimeout(() => {
          playStreamUrl(url, audioIndex, seekTime);
        }, 300);
      }
    } else {
      showToast(data.error || 'সাইন-ইন করতে সমস্যা হয়েছে');
    }
  } catch (err) {
    console.warn('Simple login backend request failed, using local fallback:', err);
    const user = {
      googleId: 'usr_' + Date.now(),
      name,
      email,
      picture: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`
    };
    loginUserSuccess(user, 'fobs_offline_token_' + Date.now());
    closeSimpleLoginModal();
    showToast(`🎉 স্বাগতম ${user.name}!`);

    if (appState.pendingOpenMedia) {
      const { type, id, media, episodeIndex } = appState.pendingOpenMedia;
      appState.pendingOpenMedia = null;
      if (media) {
        openPlayer(media, episodeIndex || 0);
      } else if (id) {
        openPlayerById(type || 'movie', id);
      }
    } else if (appState.pendingPlay) {
      const { url, audioIndex, seekTime } = appState.pendingPlay;
      appState.pendingPlay = null;
      setTimeout(() => {
        playStreamUrl(url, audioIndex, seekTime);
      }, 300);
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = 'এগিয়ে যান (Continue Watching) <i class="fa-solid fa-arrow-right" style="margin-left: 6px;"></i>';
    }
  }
}
window.submitSimpleLogin = submitSimpleLogin;

// FOBS TV Mobile Application Client Logic

const BACKEND_URL = 'https://fobstv.mediascopeit.tech';
const FALLBACK_BACKEND_URL = 'https://bond-mysql-coordinator-drew.trycloudflare.com';
const REMOTE_FALLBACK_MANIFEST = 'https://cdn.jsdelivr.net/gh/tanvir210111/FOBS-TV-apk@main/public/fallback-url.json';

// Dynamically determine the backend API base URL
// - If running on localhost with a custom port (e.g. node dev server localhost:3000), use ''
// - If running on remote server in a web browser, use ''
// - If running inside Capacitor APK on mobile (origin is localhost without port, or capacitor://), point to VPS backend
let API_BASE_URL = (() => {
  const isCustomLocalPort = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && 
                            window.location.port && 
                            window.location.port !== '80' && 
                            window.location.port !== '443';
  if (isCustomLocalPort || window.location.hostname.includes('187.127.114.52') || window.location.hostname.includes('duckdns.org') || window.location.hostname.includes('mediascopeit.tech') || window.location.hostname.includes('trycloudflare.com')) {
    return '';
  }
  return BACKEND_URL;
})();

window.BACKEND_URL = BACKEND_URL;
window.FALLBACK_BACKEND_URL = FALLBACK_BACKEND_URL;
window.API_BASE_URL = API_BASE_URL;
window.getApiBaseUrl = function() {
  if (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL) return window.API_BASE_URL;
  const isCustomPort = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && 
                       window.location.port && 
                       window.location.port !== '80' && 
                       window.location.port !== '443';
  if (isCustomPort || window.location.hostname.includes('187.127.114.52') || window.location.hostname.includes('duckdns.org') || window.location.hostname.includes('mediascopeit.tech') || window.location.hostname.includes('trycloudflare.com')) {
    return '';
  }
  return API_BASE_URL || BACKEND_URL;
};

// Auto-Fallback Engine: If primary fobstv.duckdns.org is blocked/timed out (>3s), switch to Cloudflare Tunnel
(function setupBackendAutoFallback() {
  if (!API_BASE_URL) return; // Web browser served directly from same origin
  let activeFallback = '';
  let probing = null;

  async function resolveFallbackUrl() {
    if (activeFallback) return activeFallback;
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 3000);
      const r = await nativeFetch(REMOTE_FALLBACK_MANIFEST + '?t=' + Date.now(), { signal: ac.signal, cache: 'no-store' });
      clearTimeout(t);
      if (r && r.ok) {
        const j = await r.json();
        if (j && j.fallback && j.fallback.startsWith('https://')) {
          activeFallback = j.fallback.replace(/\/+$/, '');
          return activeFallback;
        }
      }
    } catch (_) {}
    activeFallback = FALLBACK_BACKEND_URL;
    return activeFallback;
  }

  function activateFallback(fbUrl) {
    if (!fbUrl || API_BASE_URL === fbUrl) return;
    API_BASE_URL = fbUrl;
    window.API_BASE_URL = fbUrl;
    window.__fobsUsingFallback = true;
    console.warn('⚡ Primary domain unreachable/slow — switched to Cloudflare Tunnel:', fbUrl);
  }

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    if (!rawUrl.startsWith(BACKEND_URL)) {
      return nativeFetch(input, init);
    }

    if (window.__fobsUsingFallback && activeFallback) {
      const rewritten = rawUrl.replace(BACKEND_URL, activeFallback);
      return nativeFetch(typeof input === 'string' ? rewritten : new Request(rewritten, input), init);
    }

    const controller = new AbortController();
    const userSignal = init && init.signal;
    if (userSignal) {
      if (userSignal.aborted) controller.abort();
      else userSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
    const timeoutMs = rawUrl.includes('/api/content') ? 60000 : (rawUrl.includes('/api/live-patch') ? 15000 : 12000);
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const nextInit = Object.assign({}, init || {}, { signal: controller.signal });
      const res = await nativeFetch(input, nextInit);
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (userSignal && userSignal.aborted) throw err;
      if (!probing) probing = resolveFallbackUrl().finally(() => { probing = null; });
      const fbUrl = await probing;
      activateFallback(fbUrl);
      const rewritten = rawUrl.replace(BACKEND_URL, fbUrl);
      return nativeFetch(typeof input === 'string' ? rewritten : new Request(rewritten, input), init);
    }
  };

  // Also rewrite blocked <img> posters from primary to Cloudflare Tunnel on error
  document.addEventListener('error', (ev) => {
    const el = ev && ev.target;
    if (!el || el.tagName !== 'IMG' || !el.src) return;
    if (el.src.startsWith(BACKEND_URL) && !el.dataset.fobsFbTried) {
      el.dataset.fobsFbTried = '1';
      const fb = activeFallback || FALLBACK_BACKEND_URL;
      activateFallback(fb);
      el.src = el.src.replace(BACKEND_URL, fb);
    }
  }, true);
})();

const CACHE_KEY = 'fobs_tv_content_cache_v83';
const SYNC_KEY = 'fobs_tv_last_sync_time';
const CACHE_TTL_MS = 60 * 1000; // 1 minute TTL
let isSyncing = false;

// App Versioning & In-App Force Update Configuration
const CURRENT_APP_VERSION_CODE = 22;
const CURRENT_APP_VERSION_NAME = '3.2.5';
window.CURRENT_APP_VERSION_CODE = CURRENT_APP_VERSION_CODE;
window.CURRENT_APP_VERSION_NAME = CURRENT_APP_VERSION_NAME;
let currentAppUpdateConfig = null;
let isUpdatingApp = false;

// ============================================================
// ZERO-APK LIVE UPDATE & REMOTE SCRIPT ENGINE (OTA ENGINE)
// Allows instant UI/bug fixes live from server without rebuilding APK!
// ============================================================
function applyCachedLivePatch() {
  try {
    const cachedCode = localStorage.getItem('fobs_live_patch_code');
    if (cachedCode && cachedCode.trim() && !cachedCode.includes('No active patches')) {
      const script = document.createElement('script');
      script.id = 'fobsLivePatchScript';
      script.textContent = cachedCode;
      document.head.appendChild(script);
      console.log('⚡ FOBS TV Live OTA Patch successfully applied from local cache.');
    }
  } catch (err) {
    console.warn('Live OTA Patch apply warning:', err);
  }
}

async function checkAndDownloadLivePatch() {
  try {
    const activePatchVer = localStorage.getItem('fobs_live_patch_ver') || '0';
    const res = await fetch(`${API_BASE_URL}/api/live-patch/check?v=${encodeURIComponent(activePatchVer)}&_t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.hasUpdate && data.scriptUrl) {
      const scriptUrl = data.scriptUrl.startsWith('http') ? data.scriptUrl : `${API_BASE_URL}${data.scriptUrl}`;
      const sRes = await fetch(scriptUrl, { cache: 'no-store' });
      if (sRes.ok) {
        const newCode = await sRes.text();
        if (newCode && newCode.trim().length > 10 && !newCode.includes('No active patches')) {
          try {
            localStorage.setItem('fobs_live_patch_code', newCode);
            localStorage.setItem('fobs_live_patch_ver', String(data.version || Date.now()));
          } catch (quotaErr) {
            try {
              localStorage.removeItem(CACHE_KEY);
              localStorage.removeItem('fobs_content_cache');
              localStorage.setItem('fobs_live_patch_code', newCode);
              localStorage.setItem('fobs_live_patch_ver', String(data.version || Date.now()));
            } catch (_) { }
          }
          console.log(`⚡ FOBS TV Live OTA Patch updated to version ${data.version}!`);
          const existing = document.getElementById('fobsLivePatchScript');
          if (existing) existing.remove();
          const script = document.createElement('script');
          script.id = 'fobsLivePatchScript';
          script.textContent = newCode;
          document.head.appendChild(script);
        }
      }
    }
  } catch (err) {
    console.warn('Check live patch notice:', err.message);
  }
}
try {
  applyCachedLivePatch();
  setTimeout(checkAndDownloadLivePatch, 1500);
} catch (e) {}

let appState = {
  activeTab: 'home',
  activeGenre: 'All',
  content: {
    featured: null,
    movies: [],
    series: [],
    liveTv: [],
    upcoming: []
  },
  currentMedia: null,
  currentEpisode: null,
  currentSeason: 1,
  currentAudioTrack: 'Hindi dub',
  viewsPollTimer: null
};
window.appState = appState;

// Android 3-Button & System Navigation Bar Insets Management
let _pendingNavBarInset = null;

function applyNavigationBarInset(bottomDp) {
  // Lock --safe-bottom to 0px so the bottom navigation bar never floats/shifts upwards into the screen.
  // In Android, the WebView is already positioned naturally above the 3-button / gesture navigation bar.
  document.documentElement.style.setProperty('--safe-bottom', '0px');
  document.body.classList.remove('has-system-nav-bar');
}
window.applyNavigationBarInset = applyNavigationBarInset;

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  applyNavigationBarInset();
  window.addEventListener('resize', () => applyNavigationBarInset());
  window.addEventListener('orientationchange', () => setTimeout(applyNavigationBarInset, 200));
  initApp();
});

// ============================================================
// APP STARTUP CINEMATIC INTRO VIDEO & BACKGROUND REFRESH
// ============================================================
let _introFinished = false;

window.isMainPlayerActive = function() {
  const player = document.getElementById('playerOverlay');
  return !!(player && (player.classList.contains('open') || document.body.classList.contains('player-open')));
};

function playAppIntroAndSync() {
  const overlay = document.getElementById('appIntroOverlay');
  const video = document.getElementById('appIntroVideo');
  const progressFill = document.getElementById('introProgressFill');
  const statusText = document.getElementById('introStatusText');

  if (!overlay || !video) {
    finishIntroAndShowApp();
    return;
  }

  // Ensure intro active state and unified background color across whole window
  document.body.classList.add('intro-active');
  if (window.AndroidApp && typeof window.AndroidApp.setSystemBarColors === 'function') {
    window.AndroidApp.setSystemBarColors('#020c1c', '#020c1c');
  }
  const themeMeta = document.getElementById('themeColorMeta');
  if (themeMeta) themeMeta.setAttribute('content', '#020c1c');

  // Pre-load local cached or seed content so UI is ready behind the scenes
  const hasCache = loadCachedContent();
  if (!hasCache) {
    loadSeedContent().catch(() => {});
  }

  // Intro Sound & Playback: Start unmuted with full cinematic audio enabled
  video.muted = false;
  video.defaultMuted = false;
  video.volume = 1.0;
  video.playsInline = true;

  const startPlay = () => {
    video.muted = false;
    video.volume = 1.0;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch((err) => {
        console.warn('Intro video unmuted autoplay policy fallback, retrying muted:', err);
        video.muted = true;
        video.play().catch(() => {
          _videoFinished = true;
          if (_syncFinished) finishIntroAndShowApp();
        });
      });
    }
  };
  startPlay();

  // Instant touch / click listener to unmute immediately if browser policy kept it muted
  const ensureIntroSound = () => {
    try {
      if (video && !video.ended) {
        video.muted = false;
        video.volume = 1.0;
      }
    } catch (_) {}
  };
  window.addEventListener('touchstart', ensureIntroSound, { once: true, passive: true });
  window.addEventListener('pointerdown', ensureIntroSound, { once: true, passive: true });
  overlay.addEventListener('click', ensureIntroSound);

  let _syncFinished = false;
  let _videoFinished = false;
  let _stallCheckTimer = null;
  let _lastCurrentTime = -1;
  let _stuckDurationMs = 0;
  const _introStartTime = Date.now();
  const INTRO_FULL_DURATION_MS = 8000; // intro.mp4 natural duration is ~7.93s

  // Update progress bar as video plays
  video.ontimeupdate = () => {
    const dur = (video.duration && isFinite(video.duration) && video.duration > 0) ? video.duration : 7.93;
    const curTime = video.currentTime || ((Date.now() - _introStartTime) / 1000);
    const pct = Math.min(100, Math.round((curTime / dur) * 100));
    if (progressFill) progressFill.style.width = `${pct}%`;
  };

  // Video runs full duration, then coordinates smoothly with background sync!
  video.onended = () => {
    _videoFinished = true;
    if (progressFill) progressFill.style.width = '100%';
    if (_stallCheckTimer) clearInterval(_stallCheckTimer);
    if (_syncFinished) {
      // Intro video completed AND content sync finished -> reveal app!
      finishIntroAndShowApp();
    } else {
      // Intro video completed, waiting for background sync to finalize
      if (statusText) statusText.innerText = 'Loading latest movies & series...';
    }
  };

  video.onerror = () => {
    console.warn('Intro video playback notice, proceeding to app');
    _videoFinished = true;
    if (_stallCheckTimer) clearInterval(_stallCheckTimer);
    if (_syncFinished) finishIntroAndShowApp();
  };

  // Auto-resume protection: If video is paused prematurely before end, resume smoothly
  video.onpause = () => {
    if (!_introFinished && video.currentTime < ((video.duration || 7.9) - 0.25)) {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    }
  };

  // Watchdog: ensures video does not stall waiting forever if mobile pauses playback or decoder stalls
  _stallCheckTimer = setInterval(() => {
    if (_introFinished) {
      if (_stallCheckTimer) clearInterval(_stallCheckTimer);
      return;
    }
    const elapsed = Date.now() - _introStartTime;
    const curTime = video.currentTime || 0;
    const dur = (video.duration && isFinite(video.duration) && video.duration > 0) ? video.duration : 7.93;

    // Smooth visual progress update on watchdog tick
    const curFill = Math.min(99, Math.round((Math.max(curTime, elapsed / 1000) / dur) * 100));
    if (progressFill && curFill > 0) progressFill.style.width = `${curFill}%`;

    // Detect if playback reached natural completion OR full ~8s elapsed
    if (video.ended || (dur > 0 && curTime >= (dur - 0.3)) || elapsed >= INTRO_FULL_DURATION_MS) {
      _videoFinished = true;
      if (progressFill) progressFill.style.width = '100%';
      if (_stallCheckTimer) clearInterval(_stallCheckTimer);
      if (_syncFinished) {
        finishIntroAndShowApp();
      } else {
        if (statusText) statusText.innerText = 'Loading latest movies & series...';
      }
      return;
    }

    // Detect stalled playback (time not advancing for > 1.2s)
    if (Math.abs(curTime - _lastCurrentTime) < 0.05) {
      _stuckDurationMs += 350;
      if (_stuckDurationMs >= 1400) {
        // Video paused or stalled on frame, resume it
        const p = video.play();
        if (p !== undefined) {
          p.catch(() => {
            video.muted = true;
            video.play().catch(() => {
              _videoFinished = true;
              if (_syncFinished) {
                if (_stallCheckTimer) clearInterval(_stallCheckTimer);
                finishIntroAndShowApp();
              }
            });
          });
        }
      }
      if (_stuckDurationMs >= 2800) {
        // If stuck for over 2.8 seconds despite retries, safely complete intro
        _videoFinished = true;
        if (_stallCheckTimer) clearInterval(_stallCheckTimer);
        if (_syncFinished) {
          finishIntroAndShowApp();
        }
      }
    } else {
      _stuckDurationMs = 0;
      _lastCurrentTime = curTime;
    }

    if (video.paused && !_introFinished) {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    }
  }, 350);

  // Background refresh: Fetch latest fresh content from backend while video plays!
  (async () => {
    try {
      if (statusText) statusText.innerText = 'Refreshing latest movies & series...';
      const syncResult = await syncContentWithBackend({ isBackground: false, force: true });
      _syncFinished = true;
      if (statusText) statusText.innerText = 'Fresh content loaded!';
      // User requirement: Intro MUST complete! Do not dismiss until intro video finishes!
      if (_videoFinished) {
        if (_stallCheckTimer) clearInterval(_stallCheckTimer);
        finishIntroAndShowApp();
      }
    } catch (err) {
      console.warn('Intro background sync notice:', err.message);
      _syncFinished = true;
      if (_videoFinished) {
        if (_stallCheckTimer) clearInterval(_stallCheckTimer);
        finishIntroAndShowApp();
      }
    }
  })();

  // Fail-safe crash safety (8.5 seconds max - video is ~7.9s, only triggers if device freezes completely)
  setTimeout(() => {
    if (!_introFinished) {
      finishIntroAndShowApp();
    }
  }, 8500);
}
window.playAppIntroAndSync = playAppIntroAndSync;

function finishIntroAndShowApp() {
  if (_introFinished) return;
  _introFinished = true;
  window._introFinished = true;

  if (window._introInlineFailsafe) {
    try { clearTimeout(window._introInlineFailsafe); } catch(e){}
  }

  const overlay = document.getElementById('appIntroOverlay');
  const video = document.getElementById('appIntroVideo');

  if (video) {
    try {
      video.pause();
      video.ontimeupdate = null;
      video.onended = null;
      video.onerror = null;
      video.src = '';
    } catch(e) {}
  }

  try {
    document.body.classList.remove('intro-active');
    document.body.style.removeProperty('overflow');
    document.body.style.setProperty('overflow-y', 'auto', 'important');
    document.documentElement.style.removeProperty('overflow');
    document.documentElement.style.setProperty('overflow-y', 'auto', 'important');
  } catch(e) {}

  // IMMEDIATELY HIDE & REMOVE OVERLAY
  if (overlay) {
    overlay.classList.add('fade-out');
    overlay.style.pointerEvents = 'none';
    overlay.style.setProperty('display', 'none', 'important');
    try {
      if (overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      } else {
        overlay.remove();
      }
    } catch (_) {
      try { overlay.remove(); } catch (e) {}
    }
  }

  if (window.AndroidApp && typeof window.AndroidApp.setSystemBarColors === 'function') {
    window.AndroidApp.setSystemBarColors('#07070a', '#0b0c10');
  }
  const themeMeta = document.getElementById('themeColorMeta');
  if (themeMeta) themeMeta.setAttribute('content', '#07070a');

  if (_pendingNavBarInset !== null) {
    applyNavigationBarInset(_pendingNavBarInset);
    _pendingNavBarInset = null;
  }

  // Pre-render all views smoothly
  try {
    if (typeof renderAllViews === 'function') {
      renderAllViews();
    }
  } catch (err) {
    console.error('renderAllViews error during startup:', err);
  }

  try {
    checkAppUpdate(appState.content);
  } catch (err) {
    console.error('checkAppUpdate error during startup:', err);
  }

  try {
    loadAllBookingsRealtime();
  } catch (err) {}

  try {
    if (typeof loadActiveRunningNotice === 'function') {
      loadActiveRunningNotice();
    }
  } catch (err) {}
}
window.finishIntroAndShowApp = finishIntroAndShowApp;

// App Startup Flow
async function initApp() {
  if (window._initAppRan) return;
  window._initAppRan = true;

  // 1. Cinematic Intro Video Splash with background refresh FIRST!
  try {
    playAppIntroAndSync();
  } catch (err) {
    console.warn('playAppIntroAndSync error during initApp:', err);
    try { finishIntroAndShowApp(); } catch (_) {}
  }

  // 2. Safe app ping in background
  try {
    let pingViewerId = localStorage.getItem('fobs_viewer_uuid');
    if (!pingViewerId) {
      pingViewerId = 'v_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem('fobs_viewer_uuid', pingViewerId);
    }
    const appVer = (typeof CURRENT_APP_VERSION_NAME !== 'undefined' ? CURRENT_APP_VERSION_NAME : '3.2.0');
    let clientPlatform = 'Android Mobile';
    const isElectron = Boolean(window.process && window.process.type) || (navigator.userAgent && navigator.userAgent.includes('FOBS-TV-PC-App')) || (navigator.userAgent && navigator.userAgent.includes('Electron')) || (window.navigator && window.navigator.userAgent && window.navigator.userAgent.includes('Windows'));
    const isTv = Boolean(
      (navigator.userAgent && (navigator.userAgent.includes('Android TV') || navigator.userAgent.includes('Leanback') || navigator.userAgent.includes('SmartTV') || navigator.userAgent.includes('SMART-TV'))) ||
      (window.innerWidth >= 1280 && navigator.userAgent && navigator.userAgent.includes('Android'))
    );
    if (isElectron) {
      clientPlatform = 'EXE (Windows PC)';
    } else if (isTv) {
      clientPlatform = 'Android TV';
    } else {
      clientPlatform = 'Android Mobile';
    }
    const pingBody = { viewerId: pingViewerId, platform: clientPlatform, appVersion: appVer };
    if (typeof currentUser !== 'undefined' && currentUser && currentUser.email && currentUser.email.includes('@')) {
      pingBody.userId = currentUser.googleId || currentUser.id;
      pingBody.userEmail = currentUser.email;
      pingBody.userName = currentUser.name;
    }
    fetch(`${API_BASE_URL}/api/app-ping`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-version': appVer
      },
      body: JSON.stringify(pingBody)
    }).catch(() => {});
  } catch(e) {}

  // 3. Setup UI listeners safely with try-catch so one missing element never halts startup
  try { setupVideoListeners(); } catch (e) { console.warn('setupVideoListeners err:', e); }
  try { setupHeroSwipeGestures(); } catch (e) { console.warn('setupHeroSwipeGestures err:', e); }
  try { setupMovieHeroSwipeGestures(); } catch (e) { console.warn('setupMovieHeroSwipeGestures err:', e); }
  try { setupSeriesHeroSwipeGestures(); } catch (e) { console.warn('setupSeriesHeroSwipeGestures err:', e); }
  try { setupPlayerSwipeToClose(); } catch (e) { console.warn('setupPlayerSwipeToClose err:', e); }
  try { setupAppVisibilityListeners(); } catch (e) { console.warn('setupAppVisibilityListeners err:', e); }
  try { setupPullToRefresh(); } catch (e) { console.warn('setupPullToRefresh err:', e); }
  try { setupAppUpdateModal(); } catch (e) { console.warn('setupAppUpdateModal err:', e); }
  try { setupSearchInputListener(); } catch (e) { console.warn('setupSearchInputListener err:', e); }
  try { initGoogleAuth(); } catch (e) { console.warn('initGoogleAuth err:', e); }

  // 4. Clear all stale/legacy cache versions immediately
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('fobs_tv_content_cache_') || k === 'fobs_tv_last_sync_time') && k !== CACHE_KEY) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {}

  // 5. Load Active Red Running Notice (Breaking News Ticker)
  try {
    loadActiveRunningNotice();
    setInterval(loadActiveRunningNotice, 45000);
  } catch (e) {}
}
window.initApp = initApp;

// ==========================================
// RED RUNNING NOTICE TICKER & DETAIL MODAL
// ==========================================
window.activeRunningNoticeData = null;

async function loadActiveRunningNotice() {
  try {
    let apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    if (!apiBase && (window.location.hostname === 'localhost' || window.location.protocol === 'file:' || window.location.protocol === 'capacitor:')) {
      apiBase = 'https://fobstv.mediascopeit.tech';
    }
    let res = null;
    try {
      res = await fetch(`${apiBase}/api/running-notices/active?_t=${Date.now()}`);
    } catch (_) {
      res = await fetch(`https://fobstv.duckdns.org/api/running-notices/active?_t=${Date.now()}`);
    }
    if (!res || !res.ok) return;
    const data = await res.json();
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
    console.warn('Failed to load active running notice:', err.message);
  }
}
window.loadActiveRunningNotice = loadActiveRunningNotice;

async function openRunningNoticeDetail() {
  const notice = window.activeRunningNoticeData;
  if (!notice) return;

  const modal = document.getElementById('runningNoticeDetailModal');
  const titleEl = document.getElementById('rnModalTitle');
  const dateEl = document.getElementById('rnModalDate');
  const contentEl = document.getElementById('rnModalContent');
  const likeCountEl = document.getElementById('noticeLikeCount');
  const dislikeCountEl = document.getElementById('noticeDislikeCount');
  const commentsCountEl = document.getElementById('noticeCommentsCount');
  const btnLike = document.getElementById('btnNoticeLike');
  const btnDislike = document.getElementById('btnNoticeDislike');

  if (titleEl) titleEl.innerText = notice.title || 'নোটিশ';
  if (dateEl) {
    let dateStr = '';
    try {
      const d = new Date(notice.createdAt || Date.now());
      dateStr = d.toLocaleDateString('bn-BD', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      dateStr = notice.createdAt || '';
    }
    dateEl.innerHTML = `<i class="fa-regular fa-clock"></i> ${dateStr}`;
  }
  if (contentEl) {
    contentEl.innerText = notice.content || notice.tickerText || '';
  }

  // Update reaction counts & state
  if (likeCountEl) likeCountEl.innerText = notice.likes || 0;
  if (dislikeCountEl) dislikeCountEl.innerText = notice.dislikes || 0;
  if (commentsCountEl) commentsCountEl.innerText = notice.commentsCount || (Array.isArray(notice.comments) ? notice.comments.length : 0);

  if (btnLike) btnLike.classList.toggle('active-like', notice.myReaction === 'like');
  if (btnDislike) btnDislike.classList.toggle('active-dislike', notice.myReaction === 'dislike');

  // Reset comments drawer to closed initially
  const drawer = document.getElementById('noticeCommentsDrawer');
  const btnComments = document.getElementById('btnNoticeCommentsToggle');
  if (drawer) drawer.style.display = 'none';
  if (btnComments) btnComments.classList.remove('active-comments');

  // Load live comments
  loadRunningNoticeComments(notice.id);

  if (modal) {
    modal.style.setProperty('display', 'flex', 'important');
  }
}
window.openRunningNoticeDetail = openRunningNoticeDetail;

function closeRunningNoticeDetail() {
  const modal = document.getElementById('runningNoticeDetailModal');
  if (modal) {
    modal.style.setProperty('display', 'none', 'important');
  }
}
window.closeRunningNoticeDetail = closeRunningNoticeDetail;

function toggleRunningNoticeComments() {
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
}
window.toggleRunningNoticeComments = toggleRunningNoticeComments;

async function reactToCurrentRunningNotice(reactionType) {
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
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.duckdns.org';
    const user = JSON.parse(localStorage.getItem('fobs_user') || '{}');
    let viewerUuid = localStorage.getItem('fobs_viewer_uuid');
    if (!viewerUuid) {
      viewerUuid = 'v_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem('fobs_viewer_uuid', viewerUuid);
    }
    const userId = user.id || user.googleId || viewerUuid;
    const userName = user.name || 'Viewer';

    const res = await fetch(`${apiBase}/api/running-notices/${encodeURIComponent(notice.id)}/react`, {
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
    console.warn('Failed to send reaction:', e.message);
  }
}
window.reactToCurrentRunningNotice = reactToCurrentRunningNotice;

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

async function loadRunningNoticeComments(noticeId) {
  const listEl = document.getElementById('noticeCommentsList');
  if (!listEl) return;
  try {
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.duckdns.org';
    const res = await fetch(`${apiBase}/api/running-notices/${encodeURIComponent(noticeId)}/comments?_t=${Date.now()}`);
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

    listEl.innerHTML = comments.slice().reverse().map(c => `
      <div class="announcement-comment-item">
        <img class="announcement-comment-avatar" src="${c.avatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.name || 'User')}" alt="">
        <div class="announcement-comment-content">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <span class="announcement-comment-user">${escapeHtml(c.name || 'FOBS Member')}</span>
            <span class="announcement-comment-time" style="font-size: 10px; color: #64748b;">${formatNoticeCommentTime(c.createdAt)}</span>
          </div>
          <div class="announcement-comment-text">${escapeHtml(c.text || '')}</div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.warn('Failed to load notice comments:', err.message);
  }
}
window.loadRunningNoticeComments = loadRunningNoticeComments;

async function submitRunningNoticeComment() {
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
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.duckdns.org';
    const res = await fetch(`${apiBase}/api/running-notices/${encodeURIComponent(notice.id)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, name: userName, avatar })
    });
    if (res.ok) {
      loadRunningNoticeComments(notice.id);
      if (typeof showToast === 'function') showToast('মন্তব্য সফলভাবে পোস্ট হয়েছে!');
    }
  } catch (e) {
    console.warn('Submit comment error:', e.message);
  }
}
window.submitRunningNoticeComment = submitRunningNoticeComment;

// Normalize content data structures
function normalizeContentData(data) {
  if (!data) return;
  const sanitizeItem = (item) => {
    if (!item) return;
    if (typeof item.title === 'string' && (
      item.title.includes('<') || item.title.includes('"') ||
      item.title.includes('style=') || item.title.includes('onload=') ||
      item.title.includes('src=') || item.title.includes('document.bod') ||
      item.title.includes('_fobsLegacyUpdateRan')
    )) {
      item.title = item.title
        .replace(/<[^>]*>?/gm, '')
        .replace(/\s*style=["'][^"']*["']/gi, '')
        .replace(/\s*onload=["'][^"']*["']/gi, '')
        .replace(/\s*src=["'][^"']*["']/gi, '')
        .replace(/_fobsLegacyUpdateRan.*/g, '')
        .replace(/['";\s]*document\.body[\s\S]*/g, '')
        .trim();
    }
  };
  if (data.featured) sanitizeItem(data.featured);
  if (data.movies) data.movies.forEach(m => { m.type = 'movie'; sanitizeItem(m); });
  if (data.series) {
    data.series.forEach(s => {
      s.type = 'series';
      sanitizeItem(s);
      if (s.seasons && Array.isArray(s.episodes)) {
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
  if (data.liveTv) data.liveTv.forEach(t => { t.type = 'liveTv'; sanitizeItem(t); });
  if (data.upcoming) data.upcoming.forEach(u => { u.type = u.type || 'series'; sanitizeItem(u); });
  return data;
}

// Local Storage Cache Management
function loadCachedContent() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.movies?.length || parsed.series?.length || parsed.liveTv?.length)) {
      normalizeContentData(parsed);
      appState.content = parsed;
      return true;
    }
  } catch (e) {
    console.error('Error reading content cache:', e);
  }
  return false;
}
window.loadCachedContent = loadCachedContent;

function saveContentToCache(data) {
  try {
    const light = {
      featured: data.featured,
      movies: (data.movies || []).slice(0, 100),
      series: (data.series || []).slice(0, 100).map(s => {
        const { seasons, episodes, ...rest } = s;
        return rest;
      }),
      liveTv: (data.liveTv || []).slice(0, 60),
      upcoming: data.upcoming
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(light));
    localStorage.setItem(SYNC_KEY, Date.now().toString());
  } catch (e) {
    console.warn('Cache save notice:', e.message);
  }
}

// Load seed content bundled inside APK assets
async function loadSeedContent() {
  try {
    const res = await fetch('seed-content.json');
    if (res.ok) {
      const data = await res.json();
      if (data && (data.movies?.length || data.series?.length)) {
        normalizeContentData(data);
        appState.content = data;
        window._cachedSearchCatalog = null;
        saveContentToCache(data);
        return true;
      }
    }
  } catch (e) {
    console.warn('Bundled seed-content.json not loaded:', e.message);
  }
  return false;
}

// Robust Fetch with AbortController Timeout and Cold-Start Retries
async function fetchApiWithRetry(endpoint, options = {}, { timeout = 40000, maxRetries = 2, delay = 2500 } = {}) {
  let attempt = 0;
  while (attempt <= maxRetries) {
    attempt++;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
          ...(options.headers || {})
        }
      });
      clearTimeout(timeoutId);

      const contentType = res.headers.get('content-type') || '';
      // Verify response is valid JSON from Hostinger VPS backend
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }

      // If status indicates server error (502, 503, 504), retry
      if (attempt <= maxRetries) {
        console.warn(`Connection retry (status ${res.status}). Retrying attempt ${attempt}/${maxRetries}...`);
        updateServerStatus('Connecting to FOBS TV...', 'waking');
        await new Promise(r => setTimeout(r, delay));
        continue;
      }

      throw new Error(`Server returned status ${res.status}`);
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt <= maxRetries) {
        console.warn(`Fetch error (${err.message}). Retrying in ${delay / 1000}s...`);
        updateServerStatus('Connecting to FOBS TV...', 'waking');
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
}

// Sync Content with Backend Server
async function syncContentWithBackend({ force = false, isBackground = false, isInitial = false } = {}) {
  if (isSyncing) return;

  if (!navigator.onLine) {
    updateServerStatus('Offline mode — showing saved content', 'offline');
    const loadingScreen = document.getElementById('fobsLoadingScreen');
    if (loadingScreen) loadingScreen.classList.add('hidden');
    const retryBox = document.getElementById('fobsLoadingRetry');
    if (retryBox) retryBox.classList.add('hidden');

    const downloads = getStoredDownloadsList();
    if (downloads && downloads.length > 0) {
      setTimeout(() => {
        showToast('📶 আপনি অফলাইনে আছেন। আপনার ডাউনলোড করা ভিডিও দেখতে Me > Downloads এ যান।', 5000);
      }, 800);
    }
    return;
  }

  const lastSync = parseInt(localStorage.getItem(SYNC_KEY) || '0', 10);
  if (!force && isBackground && (Date.now() - lastSync < CACHE_TTL_MS)) {
    return; // Content is fresh within 5 minutes, skip redundant backend call
  }

  isSyncing = true;
  let slowWarningTimer = null;

  if (isInitial) {
    showFobsLoadingScreen('Loading FOBS TV...');
    slowWarningTimer = setTimeout(() => {
      updateFobsLoadingMsg('Connecting to high-speed server...');
    }, 3000);
  } else if (isBackground) {
    slowWarningTimer = setTimeout(() => {
      updateServerStatus('Connecting...', 'waking');
    }, 2500);
  } else {
    updateServerStatus('Connecting to server...', 'waking');
  }

  try {
    const data = await fetchApiWithRetry(`/api/content?_t=${Date.now()}`, {}, {
      timeout: 45000,
      maxRetries: 2,
      delay: 3000
    });

    if (slowWarningTimer) clearTimeout(slowWarningTimer);

    normalizeContentData(data);
    appState.content = data;
    window._cachedSearchCatalog = null;
    saveContentToCache(data);

    try {
      // If intro video is currently playing, avoid CPU spike so intro video plays smoothly at 60 FPS
      if (_introFinished) {
        renderAllViews();
        checkAppUpdate(data);
      }
    } catch (renderErr) {
      console.error('Error rendering views after content sync:', renderErr);
    }
    hideFobsLoadingScreen();
    hideServerStatus();
  } catch (err) {
    if (slowWarningTimer) clearTimeout(slowWarningTimer);
    console.error('Failed to sync content with server:', err);

    if (appState.content.movies?.length > 0) {
      updateServerStatus('Server unavailable — showing saved content', 'error');
    } else {
      showFobsLoadingRetry('Server is waking up or temporarily unreachable.');
    }
  } finally {
    isSyncing = false;
  }
}
window.syncContentWithBackend = syncContentWithBackend;

// Backward-compatible content fetch wrapper
async function fetchAppContent() {
  await syncContentWithBackend({ force: true });
}

// Server Status Bar Controls
function updateServerStatus(text, state = 'info') {
  const bar = document.getElementById('serverStatusBar');
  if (!bar) return;

  // Suppress "Connected to FOBS TV" popups entirely
  if (state === 'success' || (text && text.toLowerCase().includes('connected'))) {
    bar.classList.add('hidden');
    bar.style.display = 'none';
    return;
  }

  const dot = document.getElementById('serverStatusDot');
  const ptrIcon = document.getElementById('ptrIcon');
  const textEl = document.getElementById('serverStatusText');
  const retryBtn = document.getElementById('serverRetryBtn');
  if (!textEl) return;

  bar.className = `server-status-bar ${state}`;
  textEl.innerText = text;

  if (ptrIcon) ptrIcon.style.display = 'none';
  if (dot) dot.style.display = 'inline-block';

  bar.style.maxHeight = '';
  bar.style.opacity = '';
  bar.style.transition = '';

  if (state === 'error' || state === 'offline') {
    if (retryBtn) retryBtn.classList.remove('hidden');
    bar.style.display = '';
    bar.classList.remove('hidden');
  } else {
    if (retryBtn) retryBtn.classList.add('hidden');
    bar.style.display = 'none';
    bar.classList.add('hidden');
  }
}

function hideServerStatus() {
  const bar = document.getElementById('serverStatusBar');
  if (bar) bar.classList.add('hidden');
}

// ============================================================
// PULL-TO-REFRESH IMPLEMENTATION
// Pull down from top of app to refresh latest content
// Integrates directly with #serverStatusBar ("Connected to FOBS TV")
// ============================================================
function setupPullToRefresh() {
  const bar = document.getElementById('serverStatusBar');
  const dot = document.getElementById('serverStatusDot');
  const textEl = document.getElementById('serverStatusText');
  const ptrIcon = document.getElementById('ptrIcon');
  const mainContent = document.getElementById('mainContent');
  if (!bar || !mainContent) return;

  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let currentY = 0;
  let isPulling = false;
  let isRefreshing = false;

  // Only engage when pulling down at least 50px deliberately at the top of the screen
  const ENGAGE_MIN_Y = 50;
  // Require 90px pull to trigger refresh
  const PULL_THRESHOLD = 90;

  const getScrollTop = () => {
    return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  };

  const isPlayerOpen = () => {
    return document.body.classList.contains('player-open') || 
           document.getElementById('playerOverlay')?.classList.contains('open') ||
           document.getElementById('detailsSheetOverlay')?.classList.contains('open');
  };

  // Touch Start
  window.addEventListener('touchstart', (e) => {
    if (isPlayerOpen() || isRefreshing) return;
    if (getScrollTop() <= 0) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      currentX = startX;
      currentY = startY;
      isPulling = false;
    } else {
      startY = 0;
    }
  }, { passive: true });

  // Touch Move
  window.addEventListener('touchmove', (e) => {
    if (!startY || isPlayerOpen() || isRefreshing) return;
    currentX = e.touches[0].clientX;
    currentY = e.touches[0].clientY;
    const deltaX = currentX - startX;
    const deltaY = currentY - startY;

    // If dragging upward (normal downward page scroll), immediately disengage PTR to allow 60fps native scroll
    if (deltaY <= 0) {
      startY = 0;
      return;
    }

    // Must be at the very top of the page (scrollTop <= 0)
    // Must be distinctly vertical (deltaY > 2.2 * deltaX) so horizontal carousel swipe is NEVER hijacked
    // Must exceed deliberate ENGAGE_MIN_Y (50px) so normal touches/scrolls are NEVER blocked!
    if (deltaY > ENGAGE_MIN_Y && Math.abs(deltaY) > Math.abs(deltaX) * 2.2 && getScrollTop() <= 0) {
      isPulling = true;
      const pullEffective = deltaY - ENGAGE_MIN_Y;
      const pullDistance = Math.min(65, Math.pow(pullEffective, 0.75));

      bar.classList.remove('hidden');
      bar.style.transition = 'none';
      bar.style.maxHeight = `${pullDistance}px`;
      bar.style.opacity = `${Math.min(1, pullDistance / 24)}`;

      mainContent.style.transition = 'none';
      mainContent.style.transform = `translateY(${pullDistance * 0.5}px)`;

      if (ptrIcon) ptrIcon.style.display = 'inline-block';
      if (dot) dot.style.display = 'none';

      if (deltaY < PULL_THRESHOLD) {
        bar.className = 'server-status-bar pulling';
        if (textEl) textEl.innerText = 'Pull down to refresh...';
        if (ptrIcon) {
          ptrIcon.className = 'fa-solid fa-arrow-down ptr-icon';
          ptrIcon.style.transform = 'rotate(0deg)';
        }
      } else {
        bar.className = 'server-status-bar release';
        if (textEl) textEl.innerText = 'Release to refresh FOBS TV';
        if (ptrIcon) {
          ptrIcon.className = 'fa-solid fa-arrow-up ptr-icon';
          ptrIcon.style.transform = 'rotate(180deg)';
        }
      }
    }
  }, { passive: true });

  // Finish Gesture / Refresh Logic
  const handleGestureEnd = async () => {
    if (!isPulling || isRefreshing) {
      startY = 0;
      isPulling = false;
      return;
    }

    const deltaY = currentY - startY;
    startY = 0;
    isPulling = false;

    if (deltaY >= PULL_THRESHOLD) {
      isRefreshing = true;
      bar.className = 'server-status-bar waking';
      bar.style.transition = 'all 0.25s ease';
      bar.style.maxHeight = '42px';
      bar.style.opacity = '1';

      mainContent.style.transition = 'transform 0.25s ease';
      mainContent.style.transform = 'translateY(42px)';

      if (ptrIcon) {
        ptrIcon.className = 'fa-solid fa-rotate fa-spin ptr-icon';
        ptrIcon.style.transform = 'none';
        ptrIcon.style.display = 'inline-block';
      }
      if (dot) dot.style.display = 'none';
      if (textEl) textEl.innerText = 'Refreshing latest content...';

      try {
        await syncContentWithBackend({ force: true });
        hideServerStatus();
        showToast('Refreshed: Latest content loaded');
      } catch (err) {
        bar.className = 'server-status-bar error';
        if (textEl) textEl.innerText = 'Could not reach server — using saved';
        if (ptrIcon) ptrIcon.style.display = 'none';
        if (dot) dot.style.display = 'inline-block';
      } finally {
        setTimeout(() => {
          mainContent.style.transition = 'transform 0.3s ease';
          mainContent.style.transform = '';
          bar.style.transition = 'all 0.3s ease';
          bar.style.maxHeight = '';
          bar.style.opacity = '';
          bar.classList.add('hidden');
          isRefreshing = false;
          if (ptrIcon) ptrIcon.style.display = 'none';
          if (dot) dot.style.display = 'inline-block';
        }, 1200);
      }
    } else {
      mainContent.style.transition = 'transform 0.2s ease';
      mainContent.style.transform = '';
      bar.style.transition = 'all 0.2s ease';
      bar.style.maxHeight = '';
      bar.style.opacity = '';
      bar.classList.add('hidden');
      if (ptrIcon) ptrIcon.style.display = 'none';
      if (dot) dot.style.display = 'inline-block';
    }
  };

  window.addEventListener('touchend', handleGestureEnd);
  window.addEventListener('touchcancel', handleGestureEnd);

  // Desktop Mouse Drag Support for testing
  let isMouseDown = false;
  window.addEventListener('mousedown', (e) => {
    if (isPlayerOpen() || isRefreshing) return;
    if (getScrollTop() <= 2 && e.clientY < 220) {
      startY = e.clientY;
      currentY = startY;
      isMouseDown = true;
      isPulling = false;
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!isMouseDown || !startY || isPlayerOpen() || isRefreshing) return;
    currentY = e.clientY;
    const deltaY = currentY - startY;

    if (deltaY > 8 && getScrollTop() <= 0) {
      isPulling = true;
      const pullDistance = Math.min(80, Math.pow(deltaY, 0.82));

      bar.classList.remove('hidden');
      bar.style.transition = 'none';
      bar.style.maxHeight = `${pullDistance}px`;
      bar.style.opacity = `${Math.min(1, pullDistance / 28)}`;

      mainContent.style.transition = 'none';
      mainContent.style.transform = `translateY(${pullDistance * 0.55}px)`;

      if (ptrIcon) ptrIcon.style.display = 'inline-block';
      if (dot) dot.style.display = 'none';

      if (pullDistance < PULL_THRESHOLD) {
        bar.className = 'server-status-bar pulling';
        if (textEl) textEl.innerText = 'Pull down to refresh...';
        if (ptrIcon) {
          ptrIcon.className = 'fa-solid fa-arrow-down ptr-icon';
          ptrIcon.style.transform = 'rotate(0deg)';
        }
      } else {
        bar.className = 'server-status-bar release';
        if (textEl) textEl.innerText = 'Release to refresh FOBS TV';
        if (ptrIcon) {
          ptrIcon.className = 'fa-solid fa-arrow-up ptr-icon';
          ptrIcon.style.transform = 'rotate(180deg)';
        }
      }
    }
  });

  window.addEventListener('mouseup', () => {
    if (isMouseDown) {
      isMouseDown = false;
      handleGestureEnd();
    }
  });
}

// FOBS TV Branded Loading Screen Controls
function showFobsLoadingScreen(msg = 'Loading FOBS TV...') {
  const screen = document.getElementById('fobsLoadingScreen');
  const msgEl = document.getElementById('fobsLoadingMsg');
  const retryBox = document.getElementById('fobsLoadingRetry');
  if (msgEl) msgEl.innerText = msg;
  if (retryBox) retryBox.classList.add('hidden');
  if (screen) screen.classList.remove('hidden');
}

function updateFobsLoadingMsg(msg) {
  const msgEl = document.getElementById('fobsLoadingMsg');
  if (msgEl) msgEl.innerText = msg;
}

function hideFobsLoadingScreen() {
  const screen = document.getElementById('fobsLoadingScreen');
  if (screen) screen.classList.add('hidden');
}

function showFobsLoadingRetry(detail = 'Unable to connect to server.') {
  const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
  if (!navigator.onLine && downloads && downloads.length > 0) {
    hideFobsLoadingScreen();
    showToast('📶 অফলাইন মোড: ডাউনলোড করা ভিডিও দেখতে Me > Downloads এ যান।', 5000);
    return;
  }
  const screen = document.getElementById('fobsLoadingScreen');
  const retryBox = document.getElementById('fobsLoadingRetry');
  const msgEl = document.getElementById('fobsLoadingMsg');
  if (msgEl) msgEl.innerText = 'Connection Failed';
  if (retryBox) {
    const detailEl = retryBox.querySelector('.fobs-error-detail');
    if (detailEl) detailEl.innerText = detail;

    // Direct button to access downloaded videos in offline mode
    let offlineBtn = retryBox.querySelector('.fobs-offline-nav-btn');
    if (!offlineBtn && downloads.length > 0) {
      offlineBtn = document.createElement('button');
      offlineBtn.className = 'fobs-offline-nav-btn';
      offlineBtn.style.cssText = 'background: rgba(0,242,254,0.15); border: 1px solid #00f2fe; color: #00f2fe; padding: 10px 16px; border-radius: 10px; margin-top: 10px; font-weight: 700; font-size: 13px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%;';
      offlineBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> অফলাইন ডাউনলোড দেখুন (Go to Downloads)';
      offlineBtn.onclick = () => {
        hideFobsLoadingScreen();
        openDownloadsView();
      };
      retryBox.appendChild(offlineBtn);
    }
    retryBox.classList.remove('hidden');
  }
  if (screen) screen.classList.remove('hidden');
}

function retryInitialLoad() {
  showFobsLoadingScreen('Connecting to server...');
  syncContentWithBackend({ force: true, isInitial: true });
}

function triggerManualSync() {
  updateServerStatus('Reconnecting to server...', 'waking');
  syncContentWithBackend({ force: true });
}

// App Visibility & Network Change Listeners (Avoid unnecessary reload loops)
function setupAppVisibilityListeners() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const lastSync = parseInt(localStorage.getItem(SYNC_KEY) || '0', 10);
      // Only refresh if more than 10 minutes have elapsed since last sync
      if (Date.now() - lastSync > 10 * 60 * 1000) {
        syncContentWithBackend({ isBackground: true });
      }
    }
  });

  window.addEventListener('online', () => {
    updateServerStatus('Reconnecting...', 'waking');
    syncContentWithBackend({ force: true });
  });

  window.addEventListener('offline', () => {
    updateServerStatus('Offline mode — showing saved content', 'offline');
  });
}

// Render All Tabs & Feeds
function renderAllViews() {
  renderHeroBanner();
  renderHomeFeeds();
  renderAllMovies();
  renderAllSeries();
  renderAllAnime();
  renderLiveTv();
}

// Hero Slider State (Infinite loop and gesture support)
let currentHeroIndex = 0;
let heroSliderInterval = null;
let heroItems = [];
let loopCardsList = [];
let isHeroSliding = false;
let isSwipingHero = false;


function getValidBackdropUrl(slide) {
  if (!slide) return '';
  const candidates = [slide.cover, slide.backdrop, slide.poster];
  for (const c of candidates) {
    if (c && typeof c === 'string' && c.startsWith('http') && !c.includes('aoneroom')) {
      return c;
    }
  }
  return slide.poster || slide.backdrop || slide.cover || 'https://image.tmdb.org/t/p/w1280/anwMEnTDkhv5qJ8wXSRieCvFHGs.jpg';
}

function renderHeroBanner() {
  const movies = appState.content.movies || [];
  const series = appState.content.series || [];
  
  // Home hero: Featured item first (with TMDB cover photo), then recent movies + series
  const featured = appState.content.featured;
  const recentMovies = movies.slice(0, 2);
  const recentSeries = series.slice(0, 3);
  const rawHeroList = featured && featured.id
    ? [featured, ...recentMovies, ...recentSeries]
    : [...recentMovies, ...recentSeries];

  const seenIds = new Set();
  heroItems = rawHeroList.filter(item => {
    if (!item || !item.id || seenIds.has(item.id)) return false;
    seenIds.add(item.id);
    return true;
  }).slice(0, 5);

  if (heroItems.length === 0) return;

  // Add clone for infinite peek slider if more than 1 item
  loopCardsList = heroItems.length > 1 ? [...heroItems, heroItems[0]] : [...heroItems];

  const backdropTrack = document.getElementById('heroBackdropTrack');
  const cardsTrack = document.getElementById('heroCardsTrack');

  if (backdropTrack) {
    backdropTrack.innerHTML = heroItems.map((slide, idx) => {
      const bgUrl = getValidBackdropUrl(slide);
      return `<div class="hero-backdrop-slide ${idx === 0 ? 'active' : ''}" style="background-image: url('${bgUrl}')"></div>`;
    }).join('');
  }

  if (cardsTrack) {
    cardsTrack.innerHTML = loopCardsList.map((slide, idx) => {
      const isSeries = slide.type === 'series' || !!slide.episodes || (slide.id && slide.id.startsWith('mb-s-')) || (slide.seasons && slide.seasons.length > 0);
      const originalIndex = idx % heroItems.length;
      return `
        <div class="hero-peek-card ${idx === 0 ? 'active' : ''}" data-index="${originalIndex}" onclick="handleHeroCardClick(event, '${isSeries ? 'series' : 'movie'}', '${slide.id}')">
          <div class="hero-peek-thumb-wrap">
            <img src="${slide.poster}" alt="${slide.title}" class="hero-peek-thumb" loading="lazy">
          </div>
          <div class="hero-peek-info">
            <div class="hero-peek-title-scroll-container">
              <div class="hero-peek-title">${slide.title}</div>
            </div>
            <div class="hero-peek-sub">
              <i class="fa-solid fa-film"></i> | ${slide.year || '2026'} | ${slide.genre || (isSeries ? 'Series' : 'Action')}
            </div>
          </div>
          <div class="hero-peek-play">
            <i class="fa-solid fa-play"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  currentHeroIndex = 0;
  applyHeroSlide(0, false);

  startHeroAutoSlide();
}

function handleHeroCardClick(event, type, id) {
  // If user was swiping horizontally, do not open player
  if (isSwipingHero) return;
  openPlayerById(type, id);
}

// Handle clicking directly on Hero backdrop / poster to play active video
function handleActiveHeroClick(tab) {
  if (isSwipingHero || isSwipingMovieHero) return;

  if (tab === 'home' && heroItems && heroItems.length > 0) {
    const activeItem = heroItems[currentHeroIndex % heroItems.length];
    if (activeItem) {
      const isSer = activeItem.type === 'series' || !!activeItem.episodes || (activeItem.id && activeItem.id.startsWith('mb-s-')) || (activeItem.seasons && activeItem.seasons.length > 0);
      const type = isSer ? 'series' : 'movie';
      openPlayerById(type, activeItem.id);
    }
  } else if (tab === 'movie' && movieHeroItems && movieHeroItems.length > 0) {
    const activeItem = movieHeroItems[currentMovieHeroIndex % movieHeroItems.length];
    if (activeItem) {
      openPlayerById('movie', activeItem.id);
    }
  } else if (tab === 'series' && seriesHeroItems && seriesHeroItems.length > 0) {
    const activeItem = seriesHeroItems[currentSeriesHeroIndex % seriesHeroItems.length];
    if (activeItem) {
      openPlayerById('series', activeItem.id);
    }
  } else if (tab === 'anime' && animeHeroItems && animeHeroItems.length > 0) {
    const activeItem = animeHeroItems[currentAnimeHeroIndex % animeHeroItems.length];
    if (activeItem) {
      const isSer = activeItem.type === 'series' || !!activeItem.episodes || (activeItem.id && activeItem.id.startsWith('mb-s-')) || (activeItem.seasons && activeItem.seasons.length > 0);
      const type = isSer ? 'series' : 'movie';
      openPlayerById(type, activeItem.id);
    }
  }
}

function startHeroAutoSlide() {
  if (heroSliderInterval) clearInterval(heroSliderInterval);
  if (heroItems.length <= 1) return;
  heroSliderInterval = setInterval(() => {
    nextHeroSlide();
  }, 4000);
}

function nextHeroSlide() {
  if (isHeroSliding || heroItems.length <= 1) return;
  isHeroSliding = true;

  const nextIndex = currentHeroIndex + 1;
  applyHeroSlide(nextIndex, true);

  if (nextIndex === heroItems.length) {
    setTimeout(() => {
      currentHeroIndex = 0;
      applyHeroSlide(0, false);
      isHeroSliding = false;
    }, 650);
  } else {
    currentHeroIndex = nextIndex;
    setTimeout(() => {
      isHeroSliding = false;
    }, 650);
  }
}

function prevHeroSlide() {
  if (isHeroSliding || heroItems.length <= 1) return;
  isHeroSliding = true;

  let prevIndex = currentHeroIndex - 1;
  if (prevIndex < 0) {
    prevIndex = heroItems.length - 1;
  }
  applyHeroSlide(prevIndex, true);
  currentHeroIndex = prevIndex;

  setTimeout(() => {
    isHeroSliding = false;
  }, 650);
}

// Escape helper for hero HTML injection
function escapeHeroHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Render Widescreen Cinematic Hero Spotlight Details (Netflix / Option 1 Style)
function renderHeroSpotlightDetails(containerId, item) {
  const container = document.getElementById(containerId);
  if (!container || !item) return;

  const isSeries = item.type === 'series' || !!item.episodes || (item.id && item.id.startsWith('mb-s-')) || (item.seasons && item.seasons.length > 0);
  const itemType = isSeries ? 'series' : 'movie';
  const tagText = isSeries ? 'TRENDING SERIES' : 'FEATURED MOVIE';
  const rating = item.rating || item.imdbRating || '8.9';
  const year = item.year || (item.releaseDate ? item.releaseDate.slice(0, 4) : '2024');
  const genre = item.genre || item.category || (isSeries ? 'Web Series' : 'Action / Blockbuster');
  const quality = item.quality || '4K Ultra HD';
  const hasSub = item.hasBanglaSub || (item.subtitles && item.subtitles.length > 0) || (item.language && item.language.toLowerCase().includes('bangla')) || true;
  const synopsis = item.overview || item.description || item.synopsis || `${item.title} is now streaming in Full HD with Bangla subtitle and zero buffering on FOBS TV.`;
  const isInList = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(item.id) : false;

  container.innerHTML = `
    <div class="hero-spotlight-tag"><i class="fa-solid fa-sparkles"></i> <span>${tagText}</span></div>
    <h1 class="hero-spotlight-title">${escapeHeroHtml(item.title)}</h1>
    <div class="hero-spotlight-meta">
      ${hasSub ? `<span class="meta-badge badge-sub"><i class="fa-solid fa-closed-captioning"></i> বাংলা সাবটাইটেল</span>` : ''}
      <span class="meta-badge badge-res">${escapeHeroHtml(quality)}</span>
      <span class="meta-badge badge-imdb"><i class="fa-solid fa-star"></i> IMDb ${escapeHeroHtml(rating)}</span>
      <span class="meta-badge badge-year">${escapeHeroHtml(year)}</span>
      <span class="meta-badge badge-genre">${escapeHeroHtml(genre)}</span>
    </div>
    <p class="hero-spotlight-synopsis">${escapeHeroHtml(synopsis)}</p>
    <div class="hero-spotlight-actions">
      <button class="btn-hero-watch tv-nav-item" onclick="openPlayerById('${itemType}', '${item.id}')" title="Watch Now">
        <i class="fa-solid fa-play"></i>
        <span>Watch Now</span>
      </button>
      <button class="btn-hero-list tv-nav-item" id="heroListBtn_${item.id}" onclick="toggleHeroWatchlist('${item.id}')" title="Add to My List">
        <i class="fa-solid ${isInList ? 'fa-check' : 'fa-plus'}"></i>
        <span>${isInList ? 'In List' : 'My List'}</span>
      </button>
      <button class="btn-hero-info tv-nav-item" onclick="openPlayerById('${itemType}', '${item.id}')" title="View Details">
        <i class="fa-solid fa-circle-info"></i>
        <span>Details</span>
      </button>
    </div>
  `;
}

// Toggle Hero Watchlist state with immediate visual update
function toggleHeroWatchlist(id) {
  let item = (appState.content.movies || []).find(m => m.id === id) || (appState.content.series || []).find(s => s.id === id);
  if (!item) return;
  appState.currentMedia = item;
  if (typeof toggleCurrentMediaWatchlist === 'function') {
    toggleCurrentMediaWatchlist();
  }
  const btn = document.getElementById(`heroListBtn_${id}`);
  if (btn) {
    const isAdded = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(id) : false;
    btn.innerHTML = `<i class="fa-solid ${isAdded ? 'fa-check' : 'fa-plus'}"></i> <span>${isAdded ? 'In List' : 'My List'}</span>`;
  }
}

// Slide both the full background poster and the bottom 75/25 card track
function applyHeroSlide(index, animate = true) {
  if (!heroItems || heroItems.length === 0) return;
  const actualIndex = index % heroItems.length;

  // 1. Update full-fill backdrop poster
  const backdropTrack = document.getElementById('heroBackdropTrack');
  if (backdropTrack) {
    const backdropSlides = backdropTrack.querySelectorAll('.hero-backdrop-slide');
    backdropSlides.forEach((slide, idx) => {
      slide.classList.toggle('active', idx === actualIndex);
    });
  }

  // 2. Slide bottom cards track: 75% active + 25% peek of next card (mobile)
  const cardsTrack = document.getElementById('heroCardsTrack');
  if (cardsTrack && cardsTrack.children.length > 0) {
    const cards = cardsTrack.children;
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('active', i === index);
    }

    const firstCard = cards[0];
    const cardWidth = firstCard.offsetWidth;
    const gap = 10;
    const offset = index * (cardWidth + gap);

    if (animate) {
      cardsTrack.style.transition = 'transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)';
    } else {
      cardsTrack.style.transition = 'none';
    }

    cardsTrack.style.transform = `translateX(-${offset}px)`;
  }

  // 3. Render Widescreen Hero Spotlight Details
  renderHeroSpotlightDetails('heroSpotlightDetails', heroItems[actualIndex]);
}

// Touch and Swipe Gestures for Hero Section (Left/Right Drag Support)
function setupHeroSwipeGestures() {
  const container = document.getElementById('heroSliderContainer');
  if (!container) return;

  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let deltaY = 0;
  let moved = false;

  container.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    deltaX = 0;
    deltaY = 0;
    moved = false;
    isSwipingHero = false;
    if (heroSliderInterval) clearInterval(heroSliderInterval);
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    deltaX = t.clientX - startX;
    deltaY = t.clientY - startY;
    if (Math.abs(deltaX) > 10) {
      moved = true;
    }
  }, { passive: true });

  container.addEventListener('touchend', () => {
    if (moved && Math.abs(deltaX) > 35 && Math.abs(deltaX) > Math.abs(deltaY)) {
      isSwipingHero = true;
      setTimeout(() => { isSwipingHero = false; }, 250);

      if (deltaX < 0) {
        // Swipe Left (finger moves right to left) -> Next Slide
        nextHeroSlide();
      } else {
        // Swipe Right (finger moves left to right) -> Previous Slide
        prevHeroSlide();
      }
    }
    startHeroAutoSlide();
  }, { passive: true });

  // Mouse Drag support for testing on PC
  let mouseStartX = 0;
  let mouseDeltaX = 0;
  let isMouseDown = false;

  container.addEventListener('mousedown', (e) => {
    // If clicking inside the title container to scroll title, don't drag card
    if (e.target.closest('.hero-peek-title-scroll-container')) return;
    isMouseDown = true;
    mouseStartX = e.clientX;
    mouseDeltaX = 0;
    if (heroSliderInterval) clearInterval(heroSliderInterval);
  });

  window.addEventListener('mousemove', (e) => {
    if (!isMouseDown) return;
    mouseDeltaX = e.clientX - mouseStartX;
    if (Math.abs(mouseDeltaX) > 10) {
      isSwipingHero = true;
    }
  });

  window.addEventListener('mouseup', () => {
    if (!isMouseDown) return;
    isMouseDown = false;
    if (Math.abs(mouseDeltaX) > 40) {
      if (mouseDeltaX < 0) {
        nextHeroSlide();
      } else {
        prevHeroSlide();
      }
    }
    setTimeout(() => { isSwipingHero = false; }, 200);
    startHeroAutoSlide();
  });
}

// ============================================================
// MOVIE TAB HERO SLIDER (INFINITE LOOP & GESTURE SUPPORT)
// ============================================================
let currentMovieHeroIndex = 0;
let movieHeroSliderInterval = null;
let movieHeroItems = [];
let movieLoopCardsList = [];
let isMovieHeroSliding = false;
let isSwipingMovieHero = false;

function renderMovieHeroBanner() {
  const movies = appState.content.movies || [];
  if (movies.length === 0) return;

  // Movie hero: 5 most recent movies (if fewer uploaded, shows all available, e.g. 2 currently)
  movieHeroItems = movies.slice(0, 5);
  movieLoopCardsList = movieHeroItems.length > 1 ? [...movieHeroItems, movieHeroItems[0]] : [...movieHeroItems];

  const backdropTrack = document.getElementById('movieHeroBackdropTrack');
  const cardsTrack = document.getElementById('movieHeroCardsTrack');

  if (backdropTrack) {
    backdropTrack.innerHTML = movieHeroItems.map((slide, idx) => {
      const bgUrl = getValidBackdropUrl(slide);
      return `<div class="hero-backdrop-slide ${idx === 0 ? 'active' : ''}" style="background-image: url('${bgUrl}')"></div>`;
    }).join('');
  }

  if (cardsTrack) {
    cardsTrack.innerHTML = movieLoopCardsList.map((slide, idx) => {
      const originalIndex = idx % movieHeroItems.length;
      return `
        <div class="hero-peek-card ${idx === 0 ? 'active' : ''}" data-index="${originalIndex}" onclick="handleMovieHeroCardClick(event, '${slide.id}')">
          <div class="hero-peek-thumb-wrap">
            <img src="${slide.poster}" alt="${slide.title}" class="hero-peek-thumb" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          </div>
          <div class="hero-peek-info">
            <div class="hero-peek-title-scroll-container">
              <div class="hero-peek-title">${slide.title}</div>
            </div>
            <div class="hero-peek-sub">
              <i class="fa-solid fa-film"></i> | ${slide.year || '2024'} | ${slide.industry || slide.language || 'Movie'}
            </div>
          </div>
          <div class="hero-peek-play">
            <i class="fa-solid fa-play"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  currentMovieHeroIndex = 0;
  applyMovieHeroSlide(0, false);

  if (appState.activeTab === 'movie') {
    startMovieHeroAutoSlide();
  }
}

function handleMovieHeroCardClick(event, id) {
  if (isSwipingMovieHero) return;
  openPlayerById('movie', id);
}

function startMovieHeroAutoSlide() {
  if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  if (movieHeroItems.length <= 1) return;
  movieHeroSliderInterval = setInterval(() => {
    nextMovieHeroSlide();
  }, 4000);
}

function nextMovieHeroSlide() {
  if (isMovieHeroSliding || movieHeroItems.length <= 1) return;
  isMovieHeroSliding = true;

  const nextIndex = currentMovieHeroIndex + 1;
  applyMovieHeroSlide(nextIndex, true);

  if (nextIndex === movieHeroItems.length) {
    setTimeout(() => {
      currentMovieHeroIndex = 0;
      applyMovieHeroSlide(0, false);
      isMovieHeroSliding = false;
    }, 650);
  } else {
    currentMovieHeroIndex = nextIndex;
    setTimeout(() => {
      isMovieHeroSliding = false;
    }, 650);
  }
}

function prevMovieHeroSlide() {
  if (isMovieHeroSliding || movieHeroItems.length <= 1) return;
  isMovieHeroSliding = true;

  let prevIndex = currentMovieHeroIndex - 1;
  if (prevIndex < 0) {
    prevIndex = movieHeroItems.length - 1;
  }
  applyMovieHeroSlide(prevIndex, true);
  currentMovieHeroIndex = prevIndex;

  setTimeout(() => {
    isMovieHeroSliding = false;
  }, 650);
}

function applyMovieHeroSlide(index, animate = true) {
  if (!movieHeroItems || movieHeroItems.length === 0) return;
  const actualIndex = index % movieHeroItems.length;

  // 1. Update full-fill backdrop poster
  const backdropTrack = document.getElementById('movieHeroBackdropTrack');
  if (backdropTrack) {
    const backdropSlides = backdropTrack.querySelectorAll('.hero-backdrop-slide');
    backdropSlides.forEach((slide, idx) => {
      slide.classList.toggle('active', idx === actualIndex);
    });
  }

  // 2. Slide bottom cards track: 75% active + 25% peek of next card
  const cardsTrack = document.getElementById('movieHeroCardsTrack');
  if (cardsTrack && cardsTrack.children.length > 0) {
    const cards = cardsTrack.children;
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('active', i === index);
    }

    const firstCard = cards[0];
    const cardWidth = firstCard.offsetWidth || 260;
    const gap = 10;
    const offset = index * (cardWidth + gap);

    if (animate) {
      cardsTrack.style.transition = 'transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)';
    } else {
      cardsTrack.style.transition = 'none';
    }

    cardsTrack.style.transform = `translateX(-${offset}px)`;
  }

  // 3. Render Widescreen Hero Spotlight Details
  renderHeroSpotlightDetails('movieHeroSpotlightDetails', movieHeroItems[actualIndex]);
}

// Touch and Swipe Gestures for Movie Hero Section
function setupMovieHeroSwipeGestures() {
  const container = document.getElementById('movieHeroSliderContainer');
  if (!container) return;

  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let deltaY = 0;
  let moved = false;

  container.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    deltaX = 0;
    deltaY = 0;
    moved = false;
    isSwipingMovieHero = false;
    if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    deltaX = t.clientX - startX;
    deltaY = t.clientY - startY;
    if (Math.abs(deltaX) > 10) {
      moved = true;
    }
  }, { passive: true });

  container.addEventListener('touchend', () => {
    if (moved && Math.abs(deltaX) > 35 && Math.abs(deltaX) > Math.abs(deltaY)) {
      isSwipingMovieHero = true;
      setTimeout(() => { isSwipingMovieHero = false; }, 250);

      if (deltaX < 0) {
        nextMovieHeroSlide();
      } else {
        prevMovieHeroSlide();
      }
    }
    if (appState.activeTab === 'movie') {
      startMovieHeroAutoSlide();
    }
  }, { passive: true });

  // Mouse Drag support for testing on PC
  let mouseStartX = 0;
  let mouseDeltaX = 0;
  let isMouseDown = false;

  container.addEventListener('mousedown', (e) => {
    if (e.target.closest('.hero-peek-title-scroll-container')) return;
    isMouseDown = true;
    mouseStartX = e.clientX;
    mouseDeltaX = 0;
    if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  });

  window.addEventListener('mousemove', (e) => {
    if (!isMouseDown) return;
    mouseDeltaX = e.clientX - mouseStartX;
    if (Math.abs(mouseDeltaX) > 10) {
      isSwipingMovieHero = true;
    }
  });

  window.addEventListener('mouseup', () => {
    if (!isMouseDown) return;
    isMouseDown = false;
    if (Math.abs(mouseDeltaX) > 40) {
      if (mouseDeltaX < 0) {
        nextMovieHeroSlide();
      } else {
        prevMovieHeroSlide();
      }
    }
    setTimeout(() => { isSwipingMovieHero = false; }, 200);
    if (appState.activeTab === 'movie') {
      startMovieHeroAutoSlide();
    }
  });
}

// ============================================================
// SERIES TAB HERO SLIDER (INFINITE LOOP & GESTURE SUPPORT)
// ============================================================
let currentSeriesHeroIndex = 0;
let seriesHeroSliderInterval = null;
let seriesHeroItems = [];
let seriesLoopCardsList = [];
let isSeriesHeroSliding = false;
let isSwipingSeriesHero = false;

function renderSeriesHeroBanner() {
  const series = appState.content.series || [];
  if (series.length === 0) return;

  // Series hero: 5 most recent series (always latest uploads)
  seriesHeroItems = series.slice(0, 5);
  seriesLoopCardsList = seriesHeroItems.length > 1 ? [...seriesHeroItems, seriesHeroItems[0]] : [...seriesHeroItems];

  const backdropTrack = document.getElementById('seriesHeroBackdropTrack');
  const cardsTrack = document.getElementById('seriesHeroCardsTrack');

  if (backdropTrack) {
    backdropTrack.innerHTML = seriesHeroItems.map((slide, idx) => {
      const bgUrl = getValidBackdropUrl(slide);
      return `<div class="hero-backdrop-slide ${idx === 0 ? 'active' : ''}" style="background-image: url('${bgUrl}')"></div>`;
    }).join('');
  }

  if (cardsTrack) {
    cardsTrack.innerHTML = seriesLoopCardsList.map((slide, idx) => {
      const originalIndex = idx % seriesHeroItems.length;
      return `
        <div class="hero-peek-card ${idx === 0 ? 'active' : ''}" data-index="${originalIndex}" onclick="handleSeriesHeroCardClick(event, '${slide.id}')">
          <div class="hero-peek-thumb-wrap">
            <img src="${slide.poster}" alt="${slide.title}" class="hero-peek-thumb" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          </div>
          <div class="hero-peek-info">
            <div class="hero-peek-title-scroll-container">
              <div class="hero-peek-title">${slide.title}</div>
            </div>
            <div class="hero-peek-sub">
              <i class="fa-solid fa-tv"></i> | ${slide.seasonsCount ? slide.seasonsCount + ' Seasons' : (slide.year || 'Series')} | ${slide.language || 'Dubbed'}
            </div>
          </div>
          <div class="hero-peek-play">
            <i class="fa-solid fa-play"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  currentSeriesHeroIndex = 0;
  applySeriesHeroSlide(0, false);

  if (appState.activeTab === 'series') {
    startSeriesHeroAutoSlide();
  }
}

function handleSeriesHeroCardClick(event, id) {
  if (isSwipingSeriesHero) return;
  openPlayerById('series', id);
}

function startSeriesHeroAutoSlide() {
  if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);
  if (seriesHeroItems.length <= 1) return;
  seriesHeroSliderInterval = setInterval(() => {
    nextSeriesHeroSlide();
  }, 4000);
}

function nextSeriesHeroSlide() {
  if (isSeriesHeroSliding || seriesHeroItems.length <= 1) return;
  isSeriesHeroSliding = true;

  const nextIndex = currentSeriesHeroIndex + 1;
  applySeriesHeroSlide(nextIndex, true);

  if (nextIndex === seriesHeroItems.length) {
    setTimeout(() => {
      currentSeriesHeroIndex = 0;
      applySeriesHeroSlide(0, false);
      isSeriesHeroSliding = false;
    }, 650);
  } else {
    currentSeriesHeroIndex = nextIndex;
    setTimeout(() => {
      isSeriesHeroSliding = false;
    }, 650);
  }
}

function prevSeriesHeroSlide() {
  if (isSeriesHeroSliding || seriesHeroItems.length <= 1) return;
  isSeriesHeroSliding = true;

  let prevIndex = currentSeriesHeroIndex - 1;
  if (prevIndex < 0) {
    prevIndex = seriesHeroItems.length - 1;
  }
  applySeriesHeroSlide(prevIndex, true);
  currentSeriesHeroIndex = prevIndex;

  setTimeout(() => {
    isSeriesHeroSliding = false;
  }, 650);
}

function applySeriesHeroSlide(index, animate = true) {
  if (!seriesHeroItems || seriesHeroItems.length === 0) return;
  const actualIndex = index % seriesHeroItems.length;

  const backdropTrack = document.getElementById('seriesHeroBackdropTrack');
  if (backdropTrack) {
    const backdropSlides = backdropTrack.querySelectorAll('.hero-backdrop-slide');
    backdropSlides.forEach((slide, idx) => {
      slide.classList.toggle('active', idx === actualIndex);
    });
  }

  const cardsTrack = document.getElementById('seriesHeroCardsTrack');
  if (cardsTrack && cardsTrack.children.length > 0) {
    const cards = cardsTrack.children;
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('active', i === index);
    }

    const firstCard = cards[0];
    const cardWidth = firstCard.offsetWidth || 260;
    const gap = 10;
    const offset = index * (cardWidth + gap);

    if (animate) {
      cardsTrack.style.transition = 'transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)';
    } else {
      cardsTrack.style.transition = 'none';
    }

    cardsTrack.style.transform = `translateX(-${offset}px)`;
  }

  // 3. Render Widescreen Hero Spotlight Details
  renderHeroSpotlightDetails('seriesHeroSpotlightDetails', seriesHeroItems[actualIndex]);
}

// Touch and Swipe Gestures for Series Hero Section
function setupSeriesHeroSwipeGestures() {
  const container = document.getElementById('seriesHeroSliderContainer');
  if (!container) return;

  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let deltaY = 0;
  let moved = false;

  container.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    deltaX = 0;
    deltaY = 0;
    moved = false;
    isSwipingSeriesHero = false;
    if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    deltaX = t.clientX - startX;
    deltaY = t.clientY - startY;
    if (Math.abs(deltaX) > 10) {
      moved = true;
    }
  }, { passive: true });

  container.addEventListener('touchend', () => {
    if (moved && Math.abs(deltaX) > 35 && Math.abs(deltaX) > Math.abs(deltaY)) {
      isSwipingSeriesHero = true;
      setTimeout(() => { isSwipingSeriesHero = false; }, 250);

      if (deltaX < 0) {
        nextSeriesHeroSlide();
      } else {
        prevSeriesHeroSlide();
      }
    }
    if (appState.activeTab === 'series') {
      startSeriesHeroAutoSlide();
    }
  }, { passive: true });

  // Mouse Drag support for testing on PC
  let mouseStartX = 0;
  let mouseDeltaX = 0;
  let isMouseDown = false;

  container.addEventListener('mousedown', (e) => {
    if (e.target.closest('.hero-peek-title-scroll-container')) return;
    isMouseDown = true;
    mouseStartX = e.clientX;
    mouseDeltaX = 0;
    if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);
  });

  window.addEventListener('mousemove', (e) => {
    if (!isMouseDown) return;
    mouseDeltaX = e.clientX - mouseStartX;
    if (Math.abs(mouseDeltaX) > 10) {
      isSwipingSeriesHero = true;
    }
  });

  window.addEventListener('mouseup', () => {
    if (!isMouseDown) return;
    isMouseDown = false;
    if (Math.abs(mouseDeltaX) > 40) {
      if (mouseDeltaX < 0) {
        nextSeriesHeroSlide();
      } else {
        prevSeriesHeroSlide();
      }
    }
    setTimeout(() => { isSwipingSeriesHero = false; }, 200);
    if (appState.activeTab === 'series') {
      startSeriesHeroAutoSlide();
    }
  });
}

// Touch & Swipe Gestures to close player
// RULES:
// 1. NO left-to-right swipe back at all (deltaX > 0 does nothing).
// 2. Only right-to-left swipe (deltaX < 0) strictly originating from the extreme right edge (startX >= window.innerWidth - 30).
// 3. Any touch in the middle or left of the screen does NOTHING.
function setupPlayerSwipeToClose() {
  const player = document.getElementById('playerOverlay');
  if (!player) return;

  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let deltaY = 0;
  let isTouching = false;
  let isRightEdgeSwipe = false;

  // Strictly within 30px from the extreme right edge of the screen
  const EXTREME_RIGHT_EDGE_WIDTH = 30;

  player.addEventListener('touchstart', (e) => {
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    if (e.target.tagName === 'INPUT' || e.target.closest('input')) return;
    if (e.target.tagName === 'VIDEO' || e.target.closest('video') || e.target.closest('.video-container')) return;
    // Don't intercept touches inside interactive or horizontal scrolling rows
    if (e.target.closest('.servers-list-row') || e.target.closest('.episodes-list-row') || e.target.closest('.cast-row') || e.target.closest('.server-pill') || e.target.closest('.ep-pill')) return;

    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    deltaX = 0;
    deltaY = 0;

    // Check if the touch strictly started at the extreme right edge of the screen
    isRightEdgeSwipe = startX >= (window.innerWidth - EXTREME_RIGHT_EDGE_WIDTH);

    if (isRightEdgeSwipe) {
      isTouching = true;
    } else {
      isTouching = false;
    }
  }, { passive: true });

  player.addEventListener('touchmove', (e) => {
    if (!isTouching || !isRightEdgeSwipe) return;
    const t = e.touches[0];
    deltaX = t.clientX - startX;
    deltaY = t.clientY - startY;
  }, { passive: true });

  player.addEventListener('touchend', () => {
    if (!isTouching || !isRightEdgeSwipe) {
      isTouching = false;
      isRightEdgeSwipe = false;
      return;
    }
    isTouching = false;
    isRightEdgeSwipe = false;

    // ONLY Right-edge swipe towards left (deltaX must be negative, moving left by at least 50px)
    // Left-to-right swipe (deltaX > 0) is completely ignored!
    if (startX >= (window.innerWidth - EXTREME_RIGHT_EDGE_WIDTH) && deltaX < -50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      closePlayer();
      return;
    }
  }, { passive: true });
}

// Image Optimization Helper: Convert w500 to w185 for card thumbnails (17 KB vs 98 KB - 6x faster loading)
function getOptimizedPoster(url, size = 'w185') {
  if (!url || typeof url !== 'string') return 'assets/fobs_logo.png';
  if (url.includes('image.tmdb.org/t/p/')) {
    const targetSize = size === 'original' ? 'w780' : size;
    return url.replace(/\/t\/p\/(?:w\d+|original)\//, `/t/p/${targetSize}/`);
  }
  return url;
}

// Card Badge Helpers: Dynamic left badge (Ongoing), right badge (Language/Audio), bottom right (Uploaded episodes count)
function getCardBadgeLeft(item) {
  if (!item) return '';
  const isOngoing = Boolean(
    Array.isArray(appState.content?.ongoing) && appState.content.ongoing.some(o => o.id === item.id || (item.subjectId && String(o.id) === String(item.subjectId)))
  );

  if (isOngoing) {
    const ongoingEntry = appState.content.ongoing.find(o => o.id === item.id || (item.subjectId && String(o.id) === String(item.subjectId)));
    const text = ongoingEntry?.badgeLeft || item.badgeLeft || 'Ongoing';
    return `<span class="card-badge-left ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important; color: #ffffff !important; font-weight: 800 !important; box-shadow: 0 2px 8px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">${escapeHtml(text)}</span>`;
  }

  if (item.badgeLeft && !item.badgeLeft.toLowerCase().includes('ongoing')) {
    return `<span class="card-badge-left">${escapeHtml(item.badgeLeft)}</span>`;
  }
  return '';
}

function getCardBadgeBottomRightHtml(item) {
  if (!item) return '';
  if (item.badgeBottom) {
    return `<span class="card-badge-bottom-right">${escapeHtml(item.badgeBottom)}</span>`;
  }
  const isOngoing = Boolean(
    Array.isArray(appState.content?.ongoing) && appState.content.ongoing.some(o => o.id === item.id || (item.subjectId && String(o.id) === String(item.subjectId)))
  );
  if (isOngoing) {
    const ongoingEntry = appState.content.ongoing.find(o => o.id === item.id || (item.subjectId && String(o.id) === String(item.subjectId)));
    if (ongoingEntry?.badgeBottom) {
      return `<span class="card-badge-bottom-right">${escapeHtml(ongoingEntry.badgeBottom)}</span>`;
    }
    const eps = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || '');
    if (eps) return `<span class="card-badge-bottom-right">${escapeHtml(eps)}</span>`;
  }
  return '';
}

function getCardBadgeRightHtml(item, fallback = '') {
  if (item && item.badgeRight && item.badgeRight.toUpperCase() !== 'ONGOING') {
    return `<span class="card-badge-right">${escapeHtml(item.badgeRight)}</span>`;
  }
  if (item && (item.badgeRight === 'Hallprint' || item.tag === 'Hallprint')) {
    return `<span class="card-badge-right badge-hallprint">Hallprint</span>`;
  }

  const title = (item?.title || '').toLowerCase();
  const tag = (item?.tag || '').toLowerCase();
  const dub = (item?.dubLanguage || '').toLowerCase();
  const cat = (item?.category || '').toLowerCase();
  const ind = (item?.industry || '').toLowerCase();
  const country = (item?.country || '').toLowerCase();
  const badgeRight = (item?.badgeRight || '').toLowerCase();

  const isExplicitOriginal = (
    title.includes('original audio') || 
    title.includes('[original') || 
    tag.includes('original') || 
    badgeRight.includes('original') ||
    (item?.selectedAudio && item.selectedAudio.toLowerCase().includes('original'))
  );

  const isExplicitHindi = (
    title.includes('[hindi]') || 
    title.includes('hindi dubbed') || 
    tag.includes('hindi') || 
    dub.includes('hindi') || 
    cat.includes('(dubbed)') || 
    cat.includes('dubbed')
  );

  let badgeText = 'Hindi';

  // If it is Original Audio, or not Hindi-dubbed foreign content:
  if (isExplicitOriginal || (!isExplicitHindi && !ind.includes('bollywood') && !country.includes('india'))) {
    if (ind.includes('korean') || country.includes('korea') || cat.includes('korean') || cat.includes('k-drama')) {
      badgeText = 'Korean';
    } else if (ind.includes('chinese') || country.includes('china') || cat.includes('chinese') || cat.includes('c-drama')) {
      badgeText = 'Chinese';
    } else if (cat.includes('anime') || tag.includes('anime')) {
      badgeText = 'Anime';
    } else if (ind.includes('japanese') || country.includes('japan') || cat.includes('japanese')) {
      badgeText = 'Japanese';
    } else if (ind.includes('turkish') || country.includes('turkey') || cat.includes('turkish')) {
      badgeText = 'Turkish';
    } else if (ind.includes('hollywood') || country.includes('usa') || country.includes('uk') || cat.includes('hollywood') || ind.includes('english')) {
      badgeText = 'English';
    } else if (ind.includes('bangla') || country.includes('bangladesh') || cat.includes('bangla')) {
      badgeText = 'Bangla';
    } else if (ind.includes('south') || country.includes('south')) {
      badgeText = 'South';
    } else if (isExplicitOriginal) {
      badgeText = 'Original';
    }
  }

  return `<span class="card-badge-right">${badgeText}</span>`;
}

// Render Home Carousels
function renderHomeFeeds() {
  const movies = sortByReleaseDateDesc(appState.content.movies || []);
  const series = sortByReleaseDateDesc(appState.content.series || []);
  const liveTv = appState.content.liveTv || [];

  // Trending Movies & Series with Rank Numbers (1, 2, 3) (Curated Top 30 Rankings)
  const trendingContainer = document.getElementById('trendingList');
  const combinedTrending = getCuratedItems('home', 30);
  trendingContainer.innerHTML = combinedTrending.map((item, idx) => {
    const isSeries = !!item.episodes || item.type === 'series';
    return `
      <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" ${idx < 6 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
          ${idx < 3 ? `<div class="card-rank-number">${idx + 1}</div>` : ''}
          <div class="card-play-hover">
            <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
          </div>
        </div>
        <div class="card-title">${item.title}</div>
        <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.1'} • ${isSeries ? (item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : (item.seasonsCount ? item.seasonsCount + ' Seasons' : 'Series')) : (item.year || '2023')}</div>
      </div>
    `;
  }).join('');

  // 1. Latest Movies & Series (Strictly by upload order - recently added items first)
  const latestContainer = document.getElementById('latestList');
  if (latestContainer) {
    const latestItems = getRecentlyAddedItems(36);
    latestContainer.innerHTML = latestItems.map((item, idx) => {
      const isSeries = !!item.episodes || item.type === 'series' || item._mediaType === 'series';
      return `
        <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
          <div class="card-poster-wrap">
            <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" ${idx < 6 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
            ${getCardBadgeLeft(item)}
            ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
            <div class="card-play-hover">
              <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
            </div>
          </div>
          <div class="card-title">${item.title}</div>
          <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.1'} • ${item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : (item.year || '2023')}</div>
        </div>
      `;
    }).join('');
  }

  // 1.5 Ongoing Series & Movies (Curated and dynamically ranked)
  const ongoingContainer = document.getElementById('ongoingList');
  const ongoingSection = document.getElementById('ongoingSection') || (ongoingContainer ? ongoingContainer.closest('.content-section') : null);
  if (ongoingContainer) {
    const ongoingItems = appState.content.ongoing || [];
    if (ongoingItems.length > 0) {
      if (ongoingSection) ongoingSection.style.display = 'block';
      ongoingContainer.innerHTML = ongoingItems.map(item => {
        const type = item.type || (item.episodes ? 'series' : 'movie');
        const defaultRight = item.isHindi ? 'Hindi' : (item.dubLanguage || (item.language ? item.language + ' Dub' : 'Original Audio'));
        const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || '2026');
        const bLeft = item.badgeLeft || 'Ongoing';
        const bRight = item.badgeRight || defaultRight;
        const bBottom = item.badgeBottom || epsCount;

        return `
          <div class="media-card" onclick='openPlayerById("${type}", "${item.id}")'>
            <div class="card-poster-wrap">
              <img src="${getOptimizedPoster(item.poster, 'w342')}" alt="${item.title}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
              <!-- 1. Top Left Badge (Ongoing - Vibrant Orange) -->
              <span class="card-badge-left ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important; color: #ffffff !important; font-weight: 800 !important; box-shadow: 0 2px 8px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">${escapeHtml(bLeft)}</span>
              <!-- 2. Top Right Badge (Audio / Language) -->
              <span class="card-badge-right">${escapeHtml(bRight)}</span>
              <!-- 3. Bottom Right Badge (Uploaded Episodes Count) -->
              <span class="card-badge-bottom-right">${escapeHtml(bBottom)}</span>
              <div class="card-play-overlay">
                <div class="card-play-btn"><i class="fa-solid fa-play"></i></div>
              </div>
            </div>
            <div class="card-title">${item.title}</div>
            <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.5'} • ${item.year || '2026'}</div>
          </div>
        `;
      }).join('');
    } else {
      if (ongoingSection) ongoingSection.style.display = 'none';
      ongoingContainer.innerHTML = '';
    }
  }

  // 1.6 Bangla Subtitle & FOBS Team Special (Right below Ongoing on Homepage)
  const renderHomeSpecialRow = (containerId, sectionId, items) => {
    const el = document.getElementById(containerId);
    const secEl = document.getElementById(sectionId) || (el ? el.closest('.content-section') : null);
    if (!el) return;
    if (Array.isArray(items) && items.length > 0) {
      if (secEl) secEl.style.display = 'block';
      el.innerHTML = items.map(it => it.type === 'series' ? renderSeriesCardItem(it) : renderMovieCardItem(it)).join('');
    } else if (secEl) {
      secEl.style.display = 'none';
    }
  };
  const getSpList = (secObj, key) => Array.isArray(secObj) ? secObj : (Array.isArray(secObj?.[key]) ? secObj[key] : []);
  renderHomeSpecialRow('homeBanglaSubList', 'homeBanglaSubSection', getSpList(appState.content.banglaSubtitle, 'home'));
  renderHomeSpecialRow('homeFobsSpecialList', 'homeFobsSpecialSection', getSpList(appState.content.fobsSpecial, 'home'));

  // 2. Coming Soon (Shows only if upcoming items exist in data)
  const upcomingContainer = document.getElementById('upcomingList');
  const upcomingSection = upcomingContainer ? upcomingContainer.closest('.content-section') : null;
  if (upcomingContainer) {
    const upcomingItems = appState.content.upcoming || [];
    if (upcomingItems.length > 0) {
      if (upcomingSection) upcomingSection.style.display = 'block';
      upcomingContainer.innerHTML = upcomingItems.map(item => {
        const month = item.releaseMonth || 'Nov';
        const day = item.releaseDay || '04';
        const localKey = `fobs_booking_count_${item.id}`;
        const booked = localStorage.getItem(localKey) || '0';
        return `
          <div class="coming-card" onclick='openUpcomingBookingModal("${item.id}")'>
            <div class="coming-poster-wrap">
              <img src="${getOptimizedPoster(item.poster, 'w342')}" alt="${item.title}" class="coming-poster-img" loading="lazy">
              <span class="card-badge-right">${item.year || 'Upcoming'}</span>
              <div class="coming-date-badge">${month}<span>${day}</span></div>
              <div class="coming-booked-tag"><span id="bookedBadge_${item.id}">${booked}</span> booked</div>
            </div>
            <div class="coming-info-box">
              <div class="coming-title" title="${item.title}">${item.title}</div>
            </div>
          </div>
        `;
      }).join('');
      // Live sync real-time bookings from database
      if (typeof loadAllBookingsRealtime === 'function') {
        loadAllBookingsRealtime();
      }
    } else {
      if (upcomingSection) upcomingSection.style.display = 'none';
      upcomingContainer.innerHTML = '';
    }
  }

  // 3. Movies
  const homeMoviesContainer = document.getElementById('homeMoviesList');
  if (homeMoviesContainer) {
    homeMoviesContainer.innerHTML = movies.slice(0, 24).map(item => `
      <div class="media-card" onclick='openPlayerById("movie", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, 'Movie')}
          <div class="card-play-hover">
            <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
          </div>
        </div>
        <div class="card-title">${item.title}</div>
        <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.1'} • ${item.genre ? item.genre.split(',')[0] : 'Drama'}</div>
      </div>
    `).join('');
  }

  // 4. Series (Filter out ongoing titles so they do not duplicate on home screen)
  const homeSeriesContainer = document.getElementById('homeSeriesList');
  if (homeSeriesContainer) {
    const ongoingIds = new Set((appState.content.ongoing || []).map(o => String(o.id)));
    const regularSeries = series.filter(s => !ongoingIds.has(String(s.id)) && !s.isOngoing);
    homeSeriesContainer.innerHTML = regularSeries.slice(0, 24).map(item => `
      <div class="media-card" onclick='openPlayerById("series", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, 'Series')}
          <div class="card-play-hover">
            <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
          </div>
        </div>
        <div class="card-title">${item.title}</div>
        <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.2'} • ${item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : ((item.seasonsCount || 1) + ' Seasons')}</div>
      </div>
    `).join('');
  }

  // 4a. Turkish (Hindi Dubbed) - Displayed directly above Anime
  const homeTurkishContainer = document.getElementById('homeTurkishList');
  if (homeTurkishContainer) {
    const allTurkish = [...movies, ...series].filter(isTurkishMedia);
    const sortedTurkish = sortByReleaseDateDesc(allTurkish);
    if (sortedTurkish.length > 0) {
      homeTurkishContainer.innerHTML = sortedTurkish.slice(0, 24).map(item => {
        const isSeries = !!item.episodes || item.type === 'series';
        return `
          <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
            <div class="card-poster-wrap">
              <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy">
              ${getCardBadgeLeft(item)}
              ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
              <div class="card-play-hover">
                <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
              </div>
            </div>
            <div class="card-title">${item.title}</div>
            <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.4'} • ${isSeries ? (item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : ((item.seasonsCount || 1) + ' Seasons')) : (item.year || '2023')}</div>
          </div>
        `;
      }).join('');
    } else {
      homeTurkishContainer.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-moon"></i> Turkish content coming soon</div>`;
    }
  }

  // 4b. Anime
  const homeAnimeContainer = document.getElementById('homeAnimeList');
  if (homeAnimeContainer) {
    const allAnime = [...movies, ...series].filter(isAnimeMedia);
    const sortedAnime = sortByReleaseDateDesc(allAnime.length > 0 ? allAnime : movies.filter(m => m.country === 'Japan'));
    if (sortedAnime.length > 0) {
      homeAnimeContainer.innerHTML = sortedAnime.slice(0, 24).map(item => `
        <div class="media-card" onclick='openPlayerById("${item.type || (item.episodes ? 'series' : 'movie')}", "${item.id}")'>
          <div class="card-poster-wrap">
            <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy">
            ${getCardBadgeLeft(item)}
            ${getCardBadgeRightHtml(item, 'Anime')}
            <div class="card-play-hover">
              <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
            </div>
          </div>
          <div class="card-title">${item.title}</div>
          <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.2'} • ${item.genre ? item.genre.split(',')[0] : 'Anime'}</div>
        </div>
      `).join('');
    } else {
      homeAnimeContainer.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-dragon"></i> Anime coming soon</div>`;
    }
  }

  // 5. Live TV
  const homeLiveTvContainer = document.getElementById('homeLiveTvList');
  if (homeLiveTvContainer) {
    if (liveTv.length > 0) {
      const featuredHomeLive = liveTv.filter(c => c.category === 'Bangladesh' || c.category === 'Sports').slice(0, 30);
      const listToShow = featuredHomeLive.length > 0 ? featuredHomeLive : liveTv.slice(0, 30);
      homeLiveTvContainer.innerHTML = listToShow.map(item => `
        <div class="media-card" onclick='openLiveTvPlayer("${item.id}")'>
          <div class="card-poster-wrap" style="height: 120px; display: flex; align-items: center; justify-content: center; background: #1c1d27;">
            <img src="${item.logo || 'assets/fobs_logo.png'}" alt="${item.title}" class="channel-logo-img" style="width: 52px; height: 52px; margin-bottom: 0;" data-name="${encodeURIComponent(item.title || '')}" onerror="handleLiveChannelImgError(this)">
            <span class="card-badge-top" style="background: #ff3b30;">LIVE</span>
          </div>
          <div class="card-title">${item.title}</div>
          <div class="card-meta">${item.category}</div>
        </div>
      `).join('');
    } else {
      homeLiveTvContainer.innerHTML = `
        <div class="home-live-cs-card" onclick="switchMainTab('livetv')">
          <div class="home-live-cs-icon"><i class="fa-solid fa-satellite-dish"></i></div>
          <div class="home-live-cs-content">
            <div class="home-live-cs-badge">COMING SOON</div>
            <div class="home-live-cs-title">Live TV Channels</div>
            <div class="home-live-cs-sub">500+ Premium Sports, News & 24/7 Channels • Tap to see preview</div>
          </div>
          <i class="fa-solid fa-chevron-right home-live-cs-arrow"></i>
        </div>
      `;
    }
  }

  // Apply Dynamic Home Layout Order & Visibility (Admin Panel Configured)
  if (Array.isArray(appState.content?.homeSections) && appState.content.homeSections.length > 0) {
    const homeTab = document.getElementById('homeView') || document.getElementById('homeTab') || document.querySelector('.main-tab-content');
    if (homeTab) {
      homeTab.querySelectorAll('.dynamic-custom-section').forEach(el => el.remove());

      appState.content.homeSections.forEach(sec => {
        let listId = '';
        if (sec.type === 'trending') listId = 'trendingList';
        else if (sec.type === 'ongoing') listId = 'ongoingList';
        else if (sec.type === 'bangla-subtitle' || sec.id === 'bangla-subtitle') listId = 'homeBanglaSubList';
        else if (sec.type === 'fobs-special' || sec.id === 'fobs-special') listId = 'homeFobsSpecialList';
        else if (sec.type === 'latest') listId = 'latestList';
        else if (sec.type === 'turkish') listId = 'homeTurkishList';
        else if (sec.type === 'anime') listId = 'homeAnimeList';
        else if (sec.type === 'series') listId = 'homeSeriesList';
        else if (sec.type === 'movies') listId = 'homeMoviesList';

        const listEl = listId ? document.getElementById(listId) : null;
        const sectionEl = listEl ? listEl.closest('.content-section') : null;
        if (sectionEl) {
          const isEmptySpecial = (sec.id === 'bangla-subtitle' || sec.id === 'fobs-special') && listEl && listEl.children.length === 0;
          if (sec.enabled === false || isEmptySpecial) {
            sectionEl.style.display = 'none';
          } else {
            sectionEl.style.display = 'block';
          }
        } else if (sec.enabled !== false && sec.type === 'category') {
          const keyword = (sec.category || sec.title || '').trim().toLowerCase();
          if (keyword) {
            const filterType = sec.filter || 'both';
            let pool = [];
            if (filterType === 'movies' || filterType === 'both') {
              pool = pool.concat((appState.content.movies || []).map(m => ({ ...m, _isMovie: true })));
            }
            if (filterType === 'series' || filterType === 'both') {
              pool = pool.concat((appState.content.series || []).map(s => ({ ...s, _isMovie: false })));
            }
            const matched = pool.filter(it => {
              const cat = (it.category || '').toLowerCase();
              const ind = (it.industry || '').toLowerCase();
              const gen = (it.genre || '').toLowerCase();
              const tit = (it.title || '').toLowerCase();
              return cat.includes(keyword) || ind.includes(keyword) || gen.includes(keyword) || tit.includes(keyword);
            }).slice(0, sec.limit || 24);

            if (matched.length > 0) {
              const dynSec = document.createElement('section');
              dynSec.className = 'content-section dynamic-custom-section';
              dynSec.setAttribute('data-dyn-sec', sec.id);
              dynSec.innerHTML = `
                <div class="section-header">
                  <h2 class="section-title">${sec.title}</h2>
                </div>
                <div class="horizontal-scroll">
                  ${matched.map(it => it._isMovie ? renderMovieCardItem(it) : renderSeriesCardItem(it)).join('')}
                </div>
              `;
              const liveTvSec = document.getElementById('homeLiveTvList')?.closest('.content-section');
              const commBanner = homeTab.querySelector('.home-community-banner');
              if (liveTvSec && liveTvSec.parentNode === homeTab) {
                homeTab.insertBefore(dynSec, liveTvSec);
              } else if (commBanner) {
                homeTab.insertBefore(dynSec, commBanner);
              } else {
                homeTab.appendChild(dynSec);
              }
            }
          }
        }
      });
    }
  }
}

// Helper to Render Individual Movie Card
function renderMovieCardItem(item, rank = null) {
  return `
    <div class="media-card" onclick='openPlayerById("movie", "${item.id}")'>
      <div class="card-poster-wrap">
        <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
        ${getCardBadgeLeft(item)}
        ${getCardBadgeRightHtml(item, 'Movie')}
        ${getCardBadgeBottomRightHtml(item)}
        ${rank ? `<div class="card-rank-number">${rank}</div>` : ''}
        <div class="card-play-hover">
          <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
        </div>
      </div>
      <div class="card-title">${item.title}</div>
      <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.0'} • ${item.year || '2024'}</div>
    </div>
  `;
}

// Curated Top 30 Rankings Helper (Synchronized with Admin Panel Top 30 Rankings)
function getCuratedItems(category, limit) {
  const c = appState.content;
  if (!c) return [];
  const allMedia = [...(c.movies || []), ...(c.series || [])];
  const mediaMap = new Map();
  allMedia.forEach(m => {
    if (m.id) mediaMap.set(String(m.id), m);
    if (m.subjectId) mediaMap.set(String(m.subjectId), m);
    const clean = String(m.id).replace(/^mb-[ms]-/, '');
    if (clean) mediaMap.set(clean, m);
  });

  let ids = (c.curatedTrending && Array.isArray(c.curatedTrending[category]))
    ? c.curatedTrending[category]
    : [];

  if (category === 'home') {
    const mIds = (c.curatedTrending && Array.isArray(c.curatedTrending.movies)) ? c.curatedTrending.movies : [];
    const sIds = (c.curatedTrending && Array.isArray(c.curatedTrending.series)) ? c.curatedTrending.series : [];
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
    if (sId.includes('1789038705722774000') || sId === 'mb-m-4068249679832695632') continue; // Skip broken & duplicates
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

  let result = list;
  if (result.length === 0) {
    if (category === 'movies') result = sortByReleaseDateDesc(c.movies || []);
    else if (category === 'series') result = sortByReleaseDateDesc(c.series || []);
    else if (category === 'anime') result = sortByReleaseDateDesc(allMedia.filter(isAnimeMedia));
    else result = sortByReleaseDateDesc(allMedia);
  }

  return typeof limit === 'number' ? result.slice(0, limit) : result;
}
window.getCuratedItems = getCuratedItems;

function getFobsSpecialIdSetLocal() {
  const set = new Set();
  const sp = appState?.content?.fobsSpecial;
  if (!sp) return set;
  const list = Array.isArray(sp) ? sp : [...(sp.home || []), ...(sp.movies || []), ...(sp.series || [])];
  list.forEach(it => {
    if (it && it.id) set.add(String(it.id));
    if (it && it.subjectId) set.add(String(it.subjectId));
  });
  return set;
}

function isFobsSpecialItemLocal(it, fobsSet) {
  if (!it) return false;
  const set = fobsSet || getFobsSpecialIdSetLocal();
  if (set.size === 0) return false;
  return set.has(String(it.id)) || (it.subjectId ? set.has(String(it.subjectId)) : false);
}

// Recently Added Sorter (Prioritize lastEpisodeAddedAt, updatedAt, then addedAt / createdAt)
function getRecentlyAddedItems(limit) {
  const fobsSet = getFobsSpecialIdSetLocal();
  const rawMovies = (appState.content.movies || []).filter(m => !isFobsSpecialItemLocal(m, fobsSet));
  const rawSeries = (appState.content.series || []).filter(s => !isFobsSpecialItemLocal(s, fobsSet));

  const allItems = [
    ...rawMovies.map((m, idx) => ({ ...m, _mediaType: 'movie', _origIdx: idx })),
    ...rawSeries.map((s, idx) => ({ ...s, _mediaType: 'series', _origIdx: idx }))
  ];

  allItems.sort((a, b) => {
    const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt;
    const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt;
    const timeA = tA ? new Date(tA).getTime() : 0;
    const timeB = tB ? new Date(tB).getTime() : 0;
    if (timeA && timeB && timeA !== timeB) return timeB - timeA;
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;
    return a._origIdx - b._origIdx;
  });

  return typeof limit === 'number' ? allItems.slice(0, limit) : allItems;
}

// Recently Added Movies (Strictly by upload / addition date, newest first)
function getRecentlyAddedMovies(limit) {
  const fobsSet = getFobsSpecialIdSetLocal();
  const rawMovies = (appState.content.movies || []).filter(m => !isFobsSpecialItemLocal(m, fobsSet));
  const items = rawMovies.map((m, idx) => ({ ...m, _origIdx: idx }));
  items.sort((a, b) => {
    const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt;
    const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt;
    const timeA = tA ? new Date(tA).getTime() : 0;
    const timeB = tB ? new Date(tB).getTime() : 0;
    if (timeA && timeB && timeA !== timeB) return timeB - timeA;
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;
    return a._origIdx - b._origIdx;
  });
  return typeof limit === 'number' ? items.slice(0, limit) : items;
}

// Recently Added Series (Strictly by upload / addition date, newest first)
function getRecentlyAddedSeries(limit) {
  const fobsSet = getFobsSpecialIdSetLocal();
  const rawSeries = (appState.content.series || []).filter(s => !isFobsSpecialItemLocal(s, fobsSet));
  const items = rawSeries.map((s, idx) => ({ ...s, _origIdx: idx }));
  items.sort((a, b) => {
    const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt;
    const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt;
    const timeA = tA ? new Date(tA).getTime() : 0;
    const timeB = tB ? new Date(tB).getTime() : 0;
    if (timeA && timeB && timeA !== timeB) return timeB - timeA;
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;
    return a._origIdx - b._origIdx;
  });
  return typeof limit === 'number' ? items.slice(0, limit) : items;
}

// Release Date Helper: Extract genuine theatrical/TMDB release date (YYYY-MM-DD) avoiding upload timestamps
function getMediaReleaseDate(item) {
  if (!item) return '2000-01-01';
  let d = item.originalReleaseDate || item.releaseDate;
  const year = parseInt(item.year || 0, 10);
  if (d && typeof d === 'string' && d.includes('T')) {
    const dYear = new Date(d).getFullYear();
    if (year && year > 1900 && year !== dYear) {
      return `${year}-01-01`;
    }
    return d.split('T')[0];
  }
  if (d && typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
    return d.substring(0, 10);
  }
  if (year && year > 1900) {
    return `${year}-01-01`;
  }
  return '2000-01-01';
}

// Release Date Descending Sorter (Latest Releases Strictly First: 2026, 2025, 2024...)
function sortByReleaseDateDesc(list) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    // 1. Compare Year first (2026 > 2025 > 2024 > 2023...)
    const yearA = parseInt(a.year || 0, 10);
    const yearB = parseInt(b.year || 0, 10);
    if (yearA > 1900 && yearB > 1900 && yearA !== yearB) {
      return yearB - yearA;
    }
    // 2. Compare exact release date string (YYYY-MM-DD)
    const dateA = getMediaReleaseDate(a);
    const dateB = getMediaReleaseDate(b);
    if (dateB !== dateA) {
      return dateB.localeCompare(dateA);
    }
    // 3. Compare popularity / ratings
    const ratingA = parseFloat(a.imdbRating || a.rating || 0);
    const ratingB = parseFloat(b.imdbRating || b.rating || 0);
    if (ratingA !== ratingB) {
      return ratingB - ratingA;
    }
    // 4. Compare views
    const viewsA = parseInt(a.views || 0, 10);
    const viewsB = parseInt(b.views || 0, 10);
    if (viewsA !== viewsB) {
      return viewsB - viewsA;
    }
    return (b.id || '').localeCompare(a.id || '');
  });
}

// Unified Industry Categorization Predicates
const isAnimeMedia = x => {
  if (!x) return false;
  const genre = (x.genre || '').toLowerCase();
  const industry = (x.industry || '').toLowerCase();
  const category = (x.category || '').toLowerCase();
  const title = (x.title || '').toLowerCase();
  const badgeRight = (x.badgeRight || '').toLowerCase();
  const tag = (x.tag || '').toLowerCase();
  return genre.includes('anime') || industry.includes('anime') || category.includes('anime') || badgeRight === 'anime' || tag === 'anime' || title.includes('anime');
};

const isTurkishMedia = x => {
  if (!x) return false;
  const cat = (x.category || '').toLowerCase();
  const ind = (x.industry || '').toLowerCase();
  const ctry = (x.country || '').toLowerCase();
  const title = (x.title || '').toLowerCase();
  const desc = (x.description || '').toLowerCase();
  return cat.includes('turkish') || ind.includes('turkish') || ctry.includes('turkey') || ctry.includes('türkiye') ||
         title.includes('ertugrul') || title.includes('osman') || title.includes('golden boy') || title.includes('arafta') ||
         title.includes('sen cal kapimi') || title.includes('hercai') || title.includes('ask laftan') || desc.includes('turkish');
};

const isBollywoodMedia = m => {
  if (!m) return false;
  if (isAnimeMedia(m) || isTurkishMedia(m)) return false;
  const cat = (m.category || '').toLowerCase();
  const ind = (m.industry || '').toLowerCase();
  const lang = (m.language || '').toLowerCase();
  const ctry = (m.country || '').toLowerCase();
  return cat.includes('bollywood') || ind.includes('bollywood') || (lang === 'hindi' && !ctry.includes('korea') && !ctry.includes('usa') && !ctry.includes('china') && !ctry.includes('japan'));
};

const isSouthMedia = m => {
  if (!m) return false;
  if (isAnimeMedia(m) || isTurkishMedia(m)) return false;
  const cat = (m.category || '').toLowerCase();
  const ind = (m.industry || '').toLowerCase();
  const lang = (m.language || '').toLowerCase();
  return cat.includes('south') || ind.includes('south') || ['telugu', 'tamil', 'kannada', 'malayalam'].includes(lang);
};

const isHollywoodMedia = x => {
  if (!x) return false;
  if (isAnimeMedia(x) || isTurkishMedia(x)) return false;
  const cat = (x.category || '').toLowerCase();
  const ind = (x.industry || '').toLowerCase();
  const lang = (x.language || '').toLowerCase();
  const ctry = (x.country || '').toLowerCase();
  return cat.includes('hollywood') || ind.includes('hollywood') || lang === 'english' || ctry.includes('usa') || ctry.includes('united states');
};

const isKoreanMedia = x => {
  if (!x) return false;
  if (isAnimeMedia(x) || isTurkishMedia(x)) return false;
  const cat = (x.category || '').toLowerCase();
  const ind = (x.industry || '').toLowerCase();
  const lang = (x.language || '').toLowerCase();
  const ctry = (x.country || '').toLowerCase();
  return cat.includes('korean') || cat.includes('k-drama') || cat.includes('k-movie') || ind.includes('korean') || lang === 'korean' || ctry.includes('korea');
};

const isChineseMedia = x => {
  if (!x) return false;
  if (isAnimeMedia(x) || isTurkishMedia(x)) return false;
  const cat = (x.category || '').toLowerCase();
  const ind = (x.industry || '').toLowerCase();
  const lang = (x.language || '').toLowerCase();
  const ctry = (x.country || '').toLowerCase();
  return cat.includes('chinese') || cat.includes('c-drama') || cat.includes('c-movie') || ind.includes('chinese') || lang === 'chinese' || ctry.includes('china') || ctry.includes('taiwan') || ctry.includes('hong kong');
};

const isJapaneseMedia = x => {
  if (!x) return false;
  if (isAnimeMedia(x) || isTurkishMedia(x)) return false;
  const cat = (x.category || '').toLowerCase();
  const ind = (x.industry || '').toLowerCase();
  const lang = (x.language || '').toLowerCase();
  const ctry = (x.country || '').toLowerCase();
  return (cat.includes('japanese') || ind.includes('japanese') || lang === 'japanese' || ctry.includes('japan')) && !cat.includes('anime') && !ind.includes('anime');
};

const isOthersMovieMedia = m => (
  !isBollywoodMedia(m) && !isSouthMedia(m) && !isHollywoodMedia(m) && !isKoreanMedia(m) && !isChineseMedia(m) && !isJapaneseMedia(m) && !isAnimeMedia(m) && !isTurkishMedia(m)
);

const isOthersSeriesMedia = s => (
  !isBollywoodMedia(s) && !isSouthMedia(s) && !isHollywoodMedia(s) && !isKoreanMedia(s) && !isChineseMedia(s) && !isJapaneseMedia(s) && !isAnimeMedia(s) && !isTurkishMedia(s)
);

// Render All Movies Tab with Hero Banner & Categorized Horizontal Strips
function renderAllMovies() {
  const movies = sortByReleaseDateDesc(appState.content.movies || []);

  // 1. Render Hero Banner for Movies
  renderMovieHeroBanner();

  // Categorization helpers
  const isBollywood = isBollywoodMedia;
  const isSouth = isSouthMedia;
  const isHollywood = isHollywoodMedia;
  const isKorean = isKoreanMedia;
  const isChinese = isChineseMedia;
  const isJapanese = isJapaneseMedia;
  const isOthers = isOthersMovieMedia;

  // A. Trending Movies (Curated Top 30 Rankings)
  renderCategoryList('movieTrendingList', getCuratedItems('movies', 30), true);

  // B. Recently Added (Strictly sorted by upload / addition date, newest first)
  renderCategoryList('movieRecentList', getRecentlyAddedMovies());

  // B.1 Bangla Subtitle & FOBS Team Special (Movies)
  const spBanglaM = appState.content.banglaSubtitle;
  const movieBanglaSub = Array.isArray(spBanglaM) ? spBanglaM.filter(it => it.type === 'movie') : (spBanglaM?.movies || []);
  const movieBanglaSec = document.getElementById('movieBanglaSubSection');
  if (movieBanglaSub.length > 0) {
    if (movieBanglaSec) movieBanglaSec.style.display = 'block';
    renderCategoryList('movieBanglaSubList', movieBanglaSub);
  } else if (movieBanglaSec) {
    movieBanglaSec.style.display = 'none';
  }

  const spFobsM = appState.content.fobsSpecial;
  const movieFobsSpecial = Array.isArray(spFobsM) ? spFobsM.filter(it => it.type === 'movie') : (spFobsM?.movies || []);
  const movieSpecialSec = document.getElementById('movieFobsSpecialSection');
  if (movieFobsSpecial.length > 0) {
    if (movieSpecialSec) movieSpecialSec.style.display = 'block';
    renderCategoryList('movieFobsSpecialList', movieFobsSpecial);
  } else if (movieSpecialSec) {
    movieSpecialSec.style.display = 'none';
  }

  // C. Bollywood
  const bollywoodMovies = movies.filter(isBollywood);
  renderCategoryList('movieBollywoodList', sortByReleaseDateDesc(bollywoodMovies));

  // D. South (Dubbed)
  const southMovies = movies.filter(isSouth);
  renderCategoryList('movieSouthList', sortByReleaseDateDesc(southMovies));

  // E. Hollywood (Dubbed)
  const hollywoodMovies = movies.filter(isHollywood);
  renderCategoryList('movieHollywoodList', sortByReleaseDateDesc(hollywoodMovies));

  // F. Korean (Dubbed)
  const koreanMovies = movies.filter(isKorean);
  renderCategoryList('movieKoreanList', sortByReleaseDateDesc(koreanMovies.length > 0 ? koreanMovies : (movies.filter(m => m.country === 'Korea'))));

  // G. Chinese (Dubbed)
  const chineseMovies = movies.filter(isChinese);
  renderCategoryList('movieChineseList', sortByReleaseDateDesc(chineseMovies));

  // H. Japanese (Dubbed)
  const japaneseMovies = movies.filter(isJapanese);
  renderCategoryList('movieJapaneseList', sortByReleaseDateDesc(japaneseMovies));

  // I. Turkish Movies (Hindi)
  const turkishMovies = movies.filter(isTurkishMedia);
  renderCategoryList('movieTurkishList', sortByReleaseDateDesc(turkishMovies));

  // J. Anime Movies (Hindi Dub)
  const animeMovies = movies.filter(isAnimeMedia);
  renderCategoryList('movieAnimeList', sortByReleaseDateDesc(animeMovies.length > 0 ? animeMovies : (movies.filter(m => m.country === 'Japan'))));

  // Dynamic Auto-Created Categories (e.g. Qatar, Thai, Hong Kong, etc.)
  renderDynamicMovieSections(movies);

  // K. Others (Dubbed)
  const othersMovies = movies.filter(isOthers);
  renderCategoryList('movieOthersList', sortByReleaseDateDesc(othersMovies));
}

function normalizeDynamicGroupName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').replace(/(^|\s|\()([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase());
}

function renderDynamicMovieSections(movies) {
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
  const fobsSet = getFobsSpecialIdSetLocal();
  const customGroups = new Map();

  (movies || []).forEach(m => {
    if (isFobsSpecialItemLocal(m, fobsSet)) return;
    const cat = (m.category || '').trim();
    const ind = (m.industry || '').trim();
    let groupKey = '';
    if (cat && !standardRegex.test(cat) && !cat.toLowerCase().includes('others')) {
      groupKey = cat;
    } else if (ind && !standardRegex.test(ind) && !ind.toLowerCase().includes('other')) {
      groupKey = `${ind} Movies`;
    }
    if (groupKey) {
      const displayTitle = normalizeDynamicGroupName(groupKey);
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
          ${items.map((item, idx) => renderMovieCardItem(item, idx < 5 ? idx + 1 : null)).join('')}
        </div>
      </div>
    `;
  });
  container.innerHTML = html;
}

function renderDynamicSeriesSections(series) {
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
  const fobsSet = getFobsSpecialIdSetLocal();
  const customGroups = new Map();

  (series || []).forEach(s => {
    if (isFobsSpecialItemLocal(s, fobsSet)) return;
    const cat = (s.category || '').trim();
    const ind = (s.industry || '').trim();
    let groupKey = '';
    if (cat && !standardRegex.test(cat) && !cat.toLowerCase().includes('others')) {
      groupKey = cat;
    } else if (ind && !standardRegex.test(ind) && !ind.toLowerCase().includes('other')) {
      groupKey = `${ind} Series`;
    }
    if (groupKey) {
      const displayTitle = normalizeDynamicGroupName(groupKey);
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
          ${items.map((item, idx) => renderSeriesCardItem(item, idx < 5 ? idx + 1 : null)).join('')}
        </div>
      </div>
    `;
  });
  container.innerHTML = html;
}

function renderCategoryList(containerId, items, isRanked = false, isSeries = false) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (Array.isArray(items) && items.length > 0) {
    const isFobsTarget = containerId === 'homeFobsSpecialList' || containerId === 'movieFobsSpecialList' || containerId === 'seriesFobsSpecialList';
    let fobsSet = null;
    if (!isFobsTarget && appState?.content?.fobsSpecial) {
      fobsSet = new Set();
      const sp = appState.content.fobsSpecial;
      const list = Array.isArray(sp) ? sp : [...(sp.home || []), ...(sp.movies || []), ...(sp.series || [])];
      list.forEach(it => {
        if (it && it.id) fobsSet.add(String(it.id));
        if (it && it.subjectId) fobsSet.add(String(it.subjectId));
      });
    }
    const seen = new Set();
    items = items.filter(it => {
      if (!it || !it.id) return false;
      const sid = String(it.id);
      if (seen.has(sid)) return false;
      seen.add(sid);
      if (fobsSet && (fobsSet.has(sid) || (it.subjectId && fobsSet.has(String(it.subjectId))))) return false;
      return true;
    });
  }
  if (items && items.length > 0) {
    container.innerHTML = items.map((item, idx) =>
      isSeries ? renderSeriesCardItem(item, isRanked && idx < 5 ? idx + 1 : null) : renderMovieCardItem(item, isRanked && idx < 5 ? idx + 1 : null)
    ).join('');
  } else {
    container.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-clapperboard"></i> Coming Soon</div>`;
  }
}

// Helper to Render Individual Series Card
function renderSeriesCardItem(item, rank = null) {
  return `
    <div class="media-card" onclick='openPlayerById("series", "${item.id}")'>
      <div class="card-poster-wrap">
        <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
        ${getCardBadgeLeft(item)}
        ${getCardBadgeRightHtml(item, 'Series')}
        ${getCardBadgeBottomRightHtml(item)}
        ${rank ? `<div class="card-rank-number">${rank}</div>` : ''}
        <div class="card-play-hover">
          <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
        </div>
      </div>
      <div class="card-title">${item.title}</div>
      <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.2'} • ${item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : (item.seasonsCount ? item.seasonsCount + ' Seasons' : (item.year || 'Series'))}</div>
    </div>
  `;
}

// Open Dedicated Section Detail Page ("All >" View)
function openSectionDetail(sectionKey, title) {
  const view = document.getElementById('sectionDetailView');
  const titleEl = document.getElementById('sectionDetailTitle');
  const countEl = document.getElementById('sectionDetailCount');
  const gridEl = document.getElementById('sectionDetailGrid');
  if (!view || !gridEl) return;

  // Track the origin tab to return seamlessly
  if (appState.activeTab !== 'sectionDetail') {
    appState.previousTabBeforeSection = appState.activeTab || 'home';
  }
  appState.activeTab = 'sectionDetail';

  // Pause hero sliders while browsing section detail view
  if (heroSliderInterval) clearInterval(heroSliderInterval);
  if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);

  if (titleEl) titleEl.innerText = title || 'All Titles';

  const movies = appState.content.movies || [];
  const series = appState.content.series || [];
  const upcoming = appState.content.upcoming || [];

  let items = [];
  let isOnlySeries = false;

  switch (sectionKey) {
    case 'trending':
      items = getCuratedItems('home', 30);
      break;

    case 'latest':
      items = getRecentlyAddedItems();
      break;

    case 'ongoing':
      items = appState.content.ongoing || [];
      break;

    case 'bangla-subtitle':
      items = Array.isArray(appState.content.banglaSubtitle) ? appState.content.banglaSubtitle : (appState.content.banglaSubtitle?.home || []);
      break;

    case 'fobs-special':
      items = Array.isArray(appState.content.fobsSpecial) ? appState.content.fobsSpecial : (appState.content.fobsSpecial?.home || []);
      break;

    case 'movie-bangla-sub':
      items = Array.isArray(appState.content.banglaSubtitle) ? appState.content.banglaSubtitle.filter(it => it.type === 'movie') : (appState.content.banglaSubtitle?.movies || []);
      break;

    case 'movie-fobs-special':
      items = Array.isArray(appState.content.fobsSpecial) ? appState.content.fobsSpecial.filter(it => it.type === 'movie') : (appState.content.fobsSpecial?.movies || []);
      break;

    case 'series-bangla-sub':
      items = Array.isArray(appState.content.banglaSubtitle) ? appState.content.banglaSubtitle.filter(it => it.type === 'series') : (appState.content.banglaSubtitle?.series || []);
      isOnlySeries = true;
      break;

    case 'series-fobs-special':
      items = Array.isArray(appState.content.fobsSpecial) ? appState.content.fobsSpecial.filter(it => it.type === 'series') : (appState.content.fobsSpecial?.series || []);
      isOnlySeries = true;
      break;

    case 'upcoming':
      items = upcoming;
      break;

    // Movie Sections
    case 'movie-trending':
      items = getCuratedItems('movies', 30);
      break;

    case 'movie-recent':
      items = getRecentlyAddedMovies();
      break;

    case 'movie-bollywood':
      items = movies.filter(isBollywoodMedia);
      break;

    case 'movie-south':
      items = movies.filter(isSouthMedia);
      break;

    case 'movie-hollywood':
      items = movies.filter(isHollywoodMedia);
      break;

    case 'movie-korean':
      items = movies.filter(isKoreanMedia);
      if (items.length === 0) items = movies.filter(m => m.country === 'Korea');
      break;

    case 'movie-chinese':
      items = movies.filter(isChineseMedia);
      break;

    case 'movie-japanese':
      items = movies.filter(isJapaneseMedia);
      break;

    case 'movie-others':
      items = movies.filter(isOthersMovieMedia);
      break;

    case 'anime':
      items = [...movies, ...series].filter(isAnimeMedia);
      if (items.length === 0) items = movies.filter(m => m.country === 'Japan');
      break;

    case 'movie-anime':
      items = movies.filter(isAnimeMedia);
      if (items.length === 0) items = movies.filter(m => m.country === 'Japan');
      break;

    // Series Sections
    case 'series-trending':
      isOnlySeries = true;
      items = getCuratedItems('series', 30);
      break;

    case 'series-recent':
      isOnlySeries = true;
      items = getRecentlyAddedSeries();
      break;

    case 'series-bollywood':
      isOnlySeries = true;
      items = series.filter(isBollywoodMedia);
      break;

    case 'series-south':
      isOnlySeries = true;
      items = series.filter(isSouthMedia);
      break;

    case 'series-hollywood':
      isOnlySeries = true;
      items = series.filter(isHollywoodMedia);
      break;

    case 'series-korean':
      isOnlySeries = true;
      items = series.filter(isKoreanMedia);
      if (items.length === 0) items = series.filter(s => s.country === 'Korea');
      break;

    case 'series-chinese':
      isOnlySeries = true;
      items = series.filter(isChineseMedia);
      break;

    case 'series-japanese':
      isOnlySeries = true;
      items = series.filter(isJapaneseMedia);
      break;

    case 'series-others':
      isOnlySeries = true;
      items = series.filter(isOthersSeriesMedia);
      break;

    case 'series-anime':
      isOnlySeries = true;
      items = series.filter(isAnimeMedia);
      if (items.length === 0) items = series.filter(s => s.country === 'Japan');
      break;

    case 'turkish':
      items = [...movies, ...series].filter(isTurkishMedia);
      break;

    case 'movie-turkish':
      items = movies.filter(isTurkishMedia);
      break;

    case 'series-turkish':
      isOnlySeries = true;
      items = series.filter(isTurkishMedia);
      break;

    default: {
      const qLower = (sectionKey || title || '').toLowerCase().trim();
      const matched = [...movies, ...series].filter(item => {
        const cat = (item.category || '').toLowerCase();
        const ind = (item.industry || '').toLowerCase();
        const ctry = (item.country || '').toLowerCase();
        return cat.includes(qLower) || ind.includes(qLower) || ctry.includes(qLower) || qLower.includes(cat) || qLower.includes(ind);
      });
      if (matched.length > 0) {
        items = matched;
        if (items.every(it => it.type === 'series' || it.episodes)) {
          isOnlySeries = true;
        }
      } else {
        items = [...movies, ...series];
      }
    }
  }

  const isFobsDetail = sectionKey === 'fobs-special' || sectionKey === 'movie-fobs-special' || sectionKey === 'series-fobs-special';
  if (!isFobsDetail && Array.isArray(items)) {
    const fobsSet = getFobsSpecialIdSetLocal();
    items = items.filter(it => !isFobsSpecialItemLocal(it, fobsSet));
  }

  // Strictly sort newest releases first by TMDB release date (EXCEPT for recently added / latest sections which preserve upload order)
  const isRecentSection = sectionKey === 'movie-recent' || sectionKey === 'series-recent' || sectionKey === 'latest';
  if (sectionKey !== 'upcoming' && !isRecentSection) {
    items = sortByReleaseDateDesc(items);
  }

  // Update item count badge
  if (countEl) {
    countEl.innerText = `${items.length} ${items.length === 1 ? 'Title' : 'Titles'}`;
  }

  // Render cards vertically inside the 3-column grid
  if (items.length > 0) {
    if (sectionKey === 'upcoming') {
      gridEl.innerHTML = items.map(item => {
        const localKey = `fobs_booking_count_${item.id}`;
        const booked = localStorage.getItem(localKey) || '0';
        return `
        <div class="coming-card" style="width: 100%; max-width: 100%; margin-bottom: 8px;" onclick='openUpcomingBookingModal("${item.id}")'>
          <div class="coming-poster-wrap" style="width: 100%; height: 175px;">
            <img src="${item.poster}" alt="${item.title}" class="coming-poster-img" loading="lazy">
            <span class="card-badge-right">${item.year || 'Upcoming'}</span>
            <div class="coming-date-badge">${item.releaseMonth || 'Nov'}<span>${item.releaseDay || '04'}</span></div>
            <div class="coming-booked-tag"><span id="bookedBadgeDetail_${item.id}">${booked}</span> booked</div>
          </div>
          <div class="coming-info-box">
            <div class="coming-title" title="${item.title}">${item.title}</div>
          </div>
        </div>
      `;
      }).join('');
      if (typeof loadAllBookingsRealtime === 'function') {
        loadAllBookingsRealtime();
      }
    } else {
      gridEl.innerHTML = items.map((item, idx) => {
        const isItemSeries = isOnlySeries || !!item.episodes || item.type === 'series';
        return isItemSeries ? renderSeriesCardItem(item) : renderMovieCardItem(item);
      }).join('');
    }
  } else {
    gridEl.innerHTML = `
      <div class="empty-category-msg" style="padding: 55px 16px; text-align: center; color: rgba(255,255,255,0.6); grid-column: 1 / -1; width: 100%;">
        <i class="fa-solid fa-clapperboard" style="font-size: 38px; color: #ff9f43; margin-bottom: 12px; display: inline-block;"></i>
        <div style="font-size: 16px; font-weight: 700; color: #fff; margin-bottom: 4px;">Coming Soon</div>
        <div style="font-size: 12px; color: rgba(255,255,255,0.5);">No titles uploaded in this section yet. Stay tuned!</div>
      </div>
    `;
  }

  // Hide all other views and show section detail
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  view.classList.add('active');

  // Instant scroll to top
  window.scrollTo({ top: 0, behavior: 'instant' });

  // Push history state so Android hardware back key or browser back returns
  try {
    history.pushState({ screen: 'sectionDetail', sectionKey, title }, '');
  } catch (e) {}
}

function closeSectionDetail() {
  const view = document.getElementById('sectionDetailView');
  if (view && view.classList.contains('active')) {
    view.classList.remove('active');
  }

  const prevTab = appState.previousTabBeforeSection || 'home';
  switchMainTab(prevTab);
}

function scrollToAllMovies(category) {
  openSectionDetail(category === 'Trending' ? 'movie-trending' : 'movie-recent', `${category} Movies`);
}

// Render All Series Tab with Hero Banner & Categorized Horizontal Strips
function renderAllSeries() {
  const series = sortByReleaseDateDesc(appState.content.series || []);

  // 1. Render Hero Banner for Series
  renderSeriesHeroBanner();

  // Categorization helpers
  const isBollywood = isBollywoodMedia;
  const isSouth = isSouthMedia;
  const isHollywood = isHollywoodMedia;
  const isKorean = isKoreanMedia;
  const isChinese = isChineseMedia;
  const isJapanese = isJapaneseMedia;
  const isOthers = isOthersSeriesMedia;

  // A. Trending Series (Curated Top 30 Rankings)
  renderCategoryList('seriesTrendingList', getCuratedItems('series', 30), true, true);

  // B. Recently Added (Strictly sorted by upload / addition date, newest first)
  renderCategoryList('seriesRecentList', getRecentlyAddedSeries(), false, true);

  // B.1 Bangla Subtitle & FOBS Team Special (Series)
  const spBanglaS = appState.content.banglaSubtitle;
  const seriesBanglaSub = Array.isArray(spBanglaS) ? spBanglaS.filter(it => it.type === 'series') : (spBanglaS?.series || []);
  const seriesBanglaSec = document.getElementById('seriesBanglaSubSection');
  if (seriesBanglaSub.length > 0) {
    if (seriesBanglaSec) seriesBanglaSec.style.display = 'block';
    renderCategoryList('seriesBanglaSubList', seriesBanglaSub, false, true);
  } else if (seriesBanglaSec) {
    seriesBanglaSec.style.display = 'none';
  }

  const spFobsS = appState.content.fobsSpecial;
  const seriesFobsSpecial = Array.isArray(spFobsS) ? spFobsS.filter(it => it.type === 'series') : (spFobsS?.series || []);
  const seriesSpecialSec = document.getElementById('seriesFobsSpecialSection');
  if (seriesFobsSpecial.length > 0) {
    if (seriesSpecialSec) seriesSpecialSec.style.display = 'block';
    renderCategoryList('seriesFobsSpecialList', seriesFobsSpecial, false, true);
  } else if (seriesSpecialSec) {
    seriesSpecialSec.style.display = 'none';
  }

  // C. Bollywood Series
  const bollywoodSeries = series.filter(isBollywood);
  renderCategoryList('seriesBollywoodList', sortByReleaseDateDesc(bollywoodSeries), false, true);

  // D. South Indian Series
  const southSeries = series.filter(isSouth);
  renderCategoryList('seriesSouthList', sortByReleaseDateDesc(southSeries), false, true);

  // E. Hollywood Series
  const hollywoodSeries = series.filter(isHollywood);
  renderCategoryList('seriesHollywoodList', sortByReleaseDateDesc(hollywoodSeries), false, true);

  // F. Korean (K-Drama)
  const koreanSeries = series.filter(isKorean);
  renderCategoryList('seriesKoreanList', sortByReleaseDateDesc(koreanSeries.length > 0 ? koreanSeries : (series.filter(s => s.country === 'Korea'))), false, true);

  // G. Chinese (C-Drama)
  const chineseSeries = series.filter(isChinese);
  renderCategoryList('seriesChineseList', sortByReleaseDateDesc(chineseSeries), false, true);

  // H. Japanese Series
  const japaneseSeries = series.filter(isJapanese);
  renderCategoryList('seriesJapaneseList', sortByReleaseDateDesc(japaneseSeries), false, true);

  // I. Turkish Series (Hindi)
  const turkishSeries = series.filter(isTurkishMedia);
  renderCategoryList('seriesTurkishList', sortByReleaseDateDesc(turkishSeries), false, true);

  // J. Anime Series
  const animeSeries = series.filter(isAnimeMedia);
  renderCategoryList('seriesAnimeList', sortByReleaseDateDesc(animeSeries.length > 0 ? animeSeries : (series.filter(s => s.country === 'Japan'))), false, true);

  // Dynamic Auto-Created Categories (e.g. Qatar, Thai, Hong Kong, etc.)
  renderDynamicSeriesSections(series);

  // K. Others Series
  const othersSeries = series.filter(isOthers);
  renderCategoryList('seriesOthersList', sortByReleaseDateDesc(othersSeries), false, true);
}

// ============================================================
// ANIME HERO SLIDER & ANIME TAB VIEW (PC & TV HYBRID HUB)
// ============================================================
let currentAnimeHeroIndex = 0;
let animeHeroSliderInterval = null;
let animeHeroItems = [];
let animeLoopCardsList = [];
let isAnimeHeroSliding = false;

function renderAnimeHeroBanner() {
  const movies = appState.content.movies || [];
  const series = appState.content.series || [];
  const allAnime = [...movies, ...series].filter(isAnimeMedia);
  const animePool = allAnime.length > 0 ? allAnime : movies.filter(m => m.country === 'Japan');
  if (animePool.length === 0) return;

  animeHeroItems = sortByReleaseDateDesc(animePool).slice(0, 5);
  animeLoopCardsList = animeHeroItems.length > 1 ? [...animeHeroItems, animeHeroItems[0]] : [...animeHeroItems];

  const backdropTrack = document.getElementById('animeHeroBackdropTrack');
  const cardsTrack = document.getElementById('animeHeroCardsTrack');

  if (backdropTrack) {
    backdropTrack.innerHTML = animeHeroItems.map((slide, idx) => {
      const bgUrl = getValidBackdropUrl(slide);
      return `<div class="hero-backdrop-slide ${idx === 0 ? 'active' : ''}" style="background-image: url('${bgUrl}')"></div>`;
    }).join('');
  }

  if (cardsTrack) {
    cardsTrack.innerHTML = animeLoopCardsList.map((slide, idx) => {
      const isSeries = slide.type === 'series' || !!slide.episodes || (slide.id && slide.id.startsWith('mb-s-')) || (slide.seasons && slide.seasons.length > 0);
      const originalIndex = idx % animeHeroItems.length;
      return `
        <div class="hero-peek-card ${idx === 0 ? 'active' : ''}" data-index="${originalIndex}" onclick="handleHeroCardClick(event, '${isSeries ? 'series' : 'movie'}', '${slide.id}')">
          <div class="hero-peek-thumb-wrap">
            <img src="${slide.poster}" alt="${slide.title}" class="hero-peek-thumb" loading="lazy" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          </div>
          <div class="hero-peek-info">
            <div class="hero-peek-title-scroll-container">
              <div class="hero-peek-title">${slide.title}</div>
            </div>
            <div class="hero-peek-sub">
              <i class="fa-solid fa-wand-magic-sparkles"></i> | ${slide.year || '2026'} | Anime
            </div>
          </div>
          <div class="hero-peek-play">
            <i class="fa-solid fa-play"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  currentAnimeHeroIndex = 0;
  applyAnimeHeroSlide(0, false);
}

function applyAnimeHeroSlide(index, animate = true) {
  if (!animeHeroItems || animeHeroItems.length === 0) return;
  const actualIndex = index % animeHeroItems.length;

  const backdropTrack = document.getElementById('animeHeroBackdropTrack');
  if (backdropTrack) {
    const backdropSlides = backdropTrack.querySelectorAll('.hero-backdrop-slide');
    backdropSlides.forEach((slide, idx) => {
      slide.classList.toggle('active', idx === actualIndex);
    });
  }

  const cardsTrack = document.getElementById('animeHeroCardsTrack');
  if (cardsTrack && cardsTrack.children.length > 0) {
    const cards = cardsTrack.children;
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('active', i === index);
    }

    const firstCard = cards[0];
    const cardWidth = firstCard.offsetWidth || 260;
    const gap = 10;
    const offset = index * (cardWidth + gap);

    if (animate) {
      cardsTrack.style.transition = 'transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)';
    } else {
      cardsTrack.style.transition = 'none';
    }

    cardsTrack.style.transform = `translateX(-${offset}px)`;
  }

  // Render Widescreen Hero Spotlight Details
  renderHeroSpotlightDetails('animeHeroSpotlightDetails', animeHeroItems[actualIndex]);
}

function startAnimeHeroAutoSlide() {
  if (animeHeroSliderInterval) clearInterval(animeHeroSliderInterval);
  if (!animeHeroItems || animeHeroItems.length <= 1) return;
  animeHeroSliderInterval = setInterval(() => {
    currentAnimeHeroIndex = (currentAnimeHeroIndex + 1) % animeHeroItems.length;
    applyAnimeHeroSlide(currentAnimeHeroIndex, true);
  }, 4000);
}

function renderAllAnime() {
  const movies = appState.content.movies || [];
  const series = appState.content.series || [];

  // 1. Anime Hero Banner
  renderAnimeHeroBanner();

  // 2. Trending Anime (Curated Top 30 Anime)
  renderCategoryList('animeTrendingList', getCuratedItems('anime', 30), true);

  // 3. Anime Series
  const animeSeries = sortByReleaseDateDesc(series.filter(isAnimeMedia));
  renderCategoryList('animeSeriesList', animeSeries.length > 0 ? animeSeries : series.filter(s => s.country === 'Japan'), false, true);

  // 4. Anime Movies
  const animeMovies = sortByReleaseDateDesc(movies.filter(isAnimeMedia));
  renderCategoryList('animeMoviesList', animeMovies.length > 0 ? animeMovies : movies.filter(m => m.country === 'Japan'));
}

let currentLiveTvCategory = 'All';
let currentLiveTvSearchQuery = '';
let liveTvDisplayLimit = 120;

function handleLiveTvSearch(val) {
  currentLiveTvSearchQuery = (val || '').trim().toLowerCase();
  liveTvDisplayLimit = 120;
  renderLiveTv();
}

function filterLiveTvCategory(cat) {
  currentLiveTvCategory = cat;
  liveTvDisplayLimit = 120;
  document.querySelectorAll('#liveTvCategoryBar .livetv-cat-pill').forEach(btn => {
    btn.classList.toggle('active', btn.innerText.includes(cat) || (cat === 'All' && btn.innerText.trim() === 'All'));
  });
  renderLiveTv();
}

function loadMoreLiveTvChannels() {
  liveTvDisplayLimit += 120;
  renderLiveTv();
}

// Branded channel logo fallback handler: Replaces broken images with a stylish gradient badge
function handleLiveChannelImgError(img) {
  if (!img) return;
  img.onerror = null;
  const rawName = decodeURIComponent(img.getAttribute('data-name') || '') || 'TV';
  const cleanName = rawName.replace(/HD|Live|TV|Channel/gi, '').trim() || rawName;
  const words = cleanName.split(/\s+/).filter(Boolean);
  let initials = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : cleanName.slice(0, 3).toUpperCase();

  let hash = 0;
  for (let i = 0; i < rawName.length; i++) hash = (hash * 31 + rawName.charCodeAt(i)) & 0xffffff;
  const hue = Math.abs(hash) % 360;

  const badge = document.createElement('div');
  badge.className = (img.className || 'channel-logo-img') + ' channel-logo-badge';
  badge.style.background = `linear-gradient(135deg, hsl(${hue}, 70%, 42%), hsl(${(hue + 45) % 360}, 80%, 25%))`;
  badge.innerText = initials;
  img.replaceWith(badge);
}

// Generate branded distinct SVG initials badge for live TV channels
function getChannelLogoFallback(name) {
  const cleanName = (name || 'TV').replace(/HD|Live|TV|Channel/gi, '').trim() || name || 'TV';
  const words = cleanName.split(/\s+/).filter(Boolean);
  let initials = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : cleanName.slice(0, 3).toUpperCase();
  let hash = 0;
  for (let i = 0; i < (name || '').length; i++) hash = (hash * 31 + name.charCodeAt(i)) & 0xffffff;
  const hue = Math.abs(hash) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g_${hue}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hue}, 75%, 45%)" />
        <stop offset="100%" stop-color="hsl(${(hue + 50) % 360}, 85%, 28%)" />
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="20" fill="url(#g_${hue})" />
    <circle cx="60" cy="60" r="44" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.2)" stroke-width="2" />
    <text x="60" y="68" fill="#ffffff" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="800" font-size="24" text-anchor="middle" letter-spacing="1">${initials}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// Render Live TV Tab
function renderLiveTv() {
  const liveTv = appState.content.liveTv || [];
  const grid = document.getElementById('liveTvGrid');
  if (!grid) return;

  let filtered = liveTv;
  if (currentLiveTvCategory !== 'All') {
    const cLower = currentLiveTvCategory.toLowerCase();
    filtered = filtered.filter(c => {
      const cat = (c.category || '').toLowerCase();
      const grp = (c.groupTitle || '').toLowerCase();
      if (cat.includes(cLower) || grp.includes(cLower)) return true;
      if (currentLiveTvCategory === 'Bangladesh' && (c.country === 'bd' || c.language === 'Bangla')) return true;
      if (currentLiveTvCategory === 'India' && (c.country === 'in' || c.language === 'Hindi')) return true;
      if (currentLiveTvCategory === 'Sports' && (cat.includes('sport') || grp.includes('sport'))) return true;
      if (currentLiveTvCategory === 'News' && (cat.includes('news') || grp.includes('news'))) return true;
      if (currentLiveTvCategory === 'Entertainment' && (cat.includes('entertainment') || grp.includes('movie') || grp.includes('cinema'))) return true;
      if (currentLiveTvCategory === 'Kids' && (cat.includes('kids') || grp.includes('kids') || grp.includes('cartoon') || grp.includes('animation'))) return true;
      if (currentLiveTvCategory === 'Music' && (cat.includes('music') || grp.includes('music'))) return true;
      if (currentLiveTvCategory === 'Islamic' && (cat.includes('islamic') || grp.includes('islamic') || grp.includes('quran'))) return true;
      if (currentLiveTvCategory === 'USA' && (c.country === 'us' || grp.includes('usa'))) return true;
      if (currentLiveTvCategory === 'UK' && (c.country === 'uk' || grp.includes('uk'))) return true;
      return false;
    });
  }

  if (currentLiveTvSearchQuery) {
    const q = currentLiveTvSearchQuery;
    filtered = filtered.filter(c => 
      (c.title && c.title.toLowerCase().includes(q)) || 
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.groupTitle && c.groupTitle.toLowerCase().includes(q))
    );
  }

  const countBadge = document.getElementById('liveTvCountBadge');
  if (countBadge) {
    countBadge.innerHTML = `<span class="pulse-dot"></span> ${filtered.length} Channels LIVE`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-satellite-dish"></i> No channels found${currentLiveTvSearchQuery ? ` matching "${currentLiveTvSearchQuery}"` : ' in this category'}</div>`;
    return;
  }

  const visibleChannels = filtered.slice(0, liveTvDisplayLimit);
  const cardsHtml = visibleChannels.map(item => {
    const logoUrl = item.logo || item.poster || 'assets/channels/channels.svg';
    return `
      <div class="live-channel-card" onclick='openLiveTvPlayer("${item.id}")'>
        <span class="live-tag-pill">● LIVE</span>
        <img src="${logoUrl}" alt="${item.title}" class="channel-logo-img" loading="lazy" data-name="${encodeURIComponent(item.title || '')}" onerror="handleLiveChannelImgError(this)">
        <div class="channel-title">${item.title}</div>
        <div class="channel-sub">${item.category || 'Live TV'} • ${item.language || 'HD'}</div>
      </div>
    `;
  }).join('');

  const hasMore = filtered.length > liveTvDisplayLimit;
  const loadMoreBtn = hasMore ? `
    <div style="grid-column: 1 / -1; display: flex; justify-content: center; padding: 24px 0 36px 0;">
      <button class="btn-primary" onclick="loadMoreLiveTvChannels()" style="padding: 12px 28px; border-radius: 24px; font-weight: 600; font-size: 14px; cursor: pointer; display: flex; align-items: center; gap: 8px;">
        <i class="fa-solid fa-angles-down"></i> Load More Channels (Showing ${visibleChannels.length} of ${filtered.length})
      </button>
    </div>
  ` : '';

  grid.innerHTML = cardsHtml + loadMoreBtn;
}

// Filter helper
function filterContentByGenre(list) {
  if (appState.activeGenre === 'All') return list;
  return list.filter(item => 
    (item.genre && item.genre.toLowerCase().includes(appState.activeGenre.toLowerCase())) ||
    (item.language && item.language.toLowerCase().includes(appState.activeGenre.toLowerCase())) ||
    (item.category && item.category.toLowerCase().includes(appState.activeGenre.toLowerCase()))
  );
}

// Switch Genre Filter
function filterByGenre(genre) {
  appState.activeGenre = genre;
  document.querySelectorAll('.cat-pill').forEach(btn => {
    btn.classList.toggle('active', btn.innerText === genre);
  });
  renderAllMovies();
  renderAllSeries();
}

// Switch between the 4 Main Tabs: Home, Movie, Series, Live TV
function switchMainTab(tabName) {
  // If player is open when switching tabs, immediately close it and terminate playback
  const player = document.getElementById('playerOverlay');
  if (player && (player.classList.contains('open') || document.body.classList.contains('player-open'))) {
    closePlayer();
  }

  appState.activeTab = tabName;

  // Update Top Nav Tabs
  document.querySelectorAll('.nav-tab-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  // Update Bottom Nav Tabs
  document.querySelectorAll('.bottom-tab-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  // Update Desktop Me Profile Button (Option 2 Apple TV style)
  const desktopMeBtn = document.getElementById('desktopMeBtn');
  if (desktopMeBtn) {
    desktopMeBtn.classList.toggle('active', tabName === 'me');
  }

  // Update Section Views
  document.querySelectorAll('.tab-view').forEach(view => {
    view.classList.remove('active');
  });

  const targetView = document.getElementById(`${tabName}View`);
  if (targetView) {
    targetView.classList.add('active');
  }

  // Manage Hero Sliders and intervals for battery efficiency & layout accuracy
  if (heroSliderInterval) clearInterval(heroSliderInterval);
  if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);
  if (animeHeroSliderInterval) clearInterval(animeHeroSliderInterval);

  if (tabName === 'movie') {
    setTimeout(() => {
      applyMovieHeroSlide(currentMovieHeroIndex, false);
      startMovieHeroAutoSlide();
    }, 50);
  } else if (tabName === 'home') {
    setTimeout(() => {
      applyHeroSlide(currentHeroIndex, false);
      startHeroAutoSlide();
    }, 50);
  } else if (tabName === 'series') {
    setTimeout(() => {
      applySeriesHeroSlide(currentSeriesHeroIndex, false);
      startSeriesHeroAutoSlide();
    }, 50);
  } else if (tabName === 'anime') {
    setTimeout(() => {
      renderAllAnime();
      applyAnimeHeroSlide(currentAnimeHeroIndex, false);
      startAnimeHeroAutoSlide();
    }, 50);
  } else if (tabName === 'me') {
    if (typeof updateAuthUI === 'function') updateAuthUI();
    if (typeof renderMeHistorySlider === 'function') renderMeHistorySlider();
  }

  if (tabName !== 'home') {
    try {
      history.pushState({ screen: 'tab', tab: tabName }, '');
    } catch (e) {}
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Real-Time Views Manager for FOBS TV
async function loadMediaViews(mediaId) {
  if (!mediaId) return;
  const viewsEl = document.getElementById('mediaViewsCount');
  const localKey = `fobs_views_${mediaId}`;

  // 1. Initial view count starts strictly at 0
  let currentViews = parseInt(localStorage.getItem(localKey) || '0', 10);
  if (viewsEl) viewsEl.innerText = `${formatViewsCount(currentViews)} Views`;

  // 2. Fetch authoritative view count from backend (starts at 0)
  try {
    const res = await fetchApiWithRetry(`/api/views/${encodeURIComponent(mediaId)}`, {
      method: 'GET'
    }, { timeout: 2500, maxRetries: 0 });
    if (res && res.views !== undefined) {
      currentViews = res.views;
      localStorage.setItem(localKey, currentViews.toString());
      if (viewsEl) viewsEl.innerText = `${formatViewsCount(currentViews)} Views`;
    }
  } catch (e) {}

  // 3. Reset existing heartbeat poller
  if (appState.viewsPollTimer) {
    clearInterval(appState.viewsPollTimer);
    appState.viewsPollTimer = null;
  }

  // 4. Real-time active viewer heartbeat while video player is open
  appState.viewsPollTimer = setInterval(async () => {
    if (!appState.currentMedia || appState.currentMedia.id !== mediaId) {
      clearInterval(appState.viewsPollTimer);
      appState.viewsPollTimer = null;
      return;
    }
    try {
      const res = await fetchApiWithRetry(`/api/views/${encodeURIComponent(mediaId)}`, {
        method: 'GET'
      }, { timeout: 2500, maxRetries: 0 });
      if (res && res.views !== undefined) {
        currentViews = Math.max(currentViews, res.views);
        localStorage.setItem(localKey, currentViews.toString());
        const el = document.getElementById('mediaViewsCount');
        if (el) el.innerText = `${formatViewsCount(currentViews)} Views`;
      }
    } catch (e) {}
  }, 60000);
}

// Increment Real-Time View count ONLY when played directly from FOBS TV app
async function incrementAppMediaViews(mediaId) {
  if (!mediaId) return;
  const viewsEl = document.getElementById('mediaViewsCount');
  const localKey = `fobs_views_${mediaId}`;

  let currentViews = parseInt(localStorage.getItem(localKey) || '0', 10) + 1;
  localStorage.setItem(localKey, currentViews.toString());
  if (viewsEl) viewsEl.innerText = `${formatViewsCount(currentViews)} Views`;

  try {
    const res = await fetchApiWithRetry(`/api/views/${encodeURIComponent(mediaId)}/increment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-FOBS-Client': 'FOBS-TV-App'
      }
    }, { timeout: 3500, maxRetries: 1 });
    if (res && res.views !== undefined) {
      currentViews = Math.max(currentViews, res.views);
      localStorage.setItem(localKey, currentViews.toString());
      if (viewsEl) viewsEl.innerText = `${formatViewsCount(currentViews)} Views`;
    }
  } catch (e) {}
}

const updateMediaViews = loadMediaViews;

function formatViewsCount(count) {
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return `${count}`;
}

// Helper: Get active episodes for currently selected season
function getActiveSeasonEpisodes(media) {
  if (!media) return [];
  if (media.id === 'mb-s-579116273137862480' || (media.title && media.title.toLowerCase().includes('remarried empress'))) {
    const allEps = [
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
    media.episodes = allEps;
    if (media.seasons && media.seasons[0]) {
      media.seasons[0].episodes = allEps;
      media.seasons[0].episodesCount = allEps.length;
    }
    media.episodesCount = allEps.length;
    media.totalEpisodes = allEps.length;
    return allEps;
  }

  const isSeries = media.type === 'series' || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.episodes && media.episodes.length > 0);
  const targetSeasonNum = (typeof appState !== 'undefined' && appState.currentSeason) ? appState.currentSeason : (media.seasons && media.seasons[0] ? (media.seasons[0].seasonNumber || media.seasons[0].season || 1) : 1);

  if (media.seasons && media.seasons.length > 0) {
    const found = media.seasons.find(s => (s.seasonNumber ?? s.season) === targetSeasonNum) || media.seasons[0];
    if (found && Array.isArray(found.episodes) && found.episodes.length > 0) {
      return found.episodes;
    }
    if (targetSeasonNum === 1 && Array.isArray(media.episodes) && media.episodes.length > 0) {
      if (found) found.episodes = media.episodes;
      return media.episodes;
    }
    // Dynamic generator for this season if episodes array was omitted or empty
    const count = found?.episodesCount || found?.releasedEpisodesCount || found?.maxEp || (targetSeasonNum === 1 ? (media.episodesCount || media.totalEpisodes || (media.episodes ? media.episodes.length : 0)) : 0);
    if (!count || count <= 0) {
      return (targetSeasonNum === 1 && Array.isArray(media.episodes)) ? media.episodes : [];
    }
    const sId = media.subjectId || (media.id && String(media.id).replace(/^mb-[s|m]-/, '')) || media.id;
    const dPath = media.detailPath || '';
    const generated = Array.from({ length: count }, (_, i) => ({
      id: `${media.id}_s${targetSeasonNum}_e${i + 1}`,
      number: String(i + 1).padStart(2, '0'),
      episode: i + 1,
      season: targetSeasonNum,
      title: `Episode ${i + 1}`,
      streamUrl: `/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${targetSeasonNum}&ep=${i + 1}`
    }));
    if (found) found.episodes = generated;
    if (targetSeasonNum === 1 && (!media.episodes || media.episodes.length === 0)) media.episodes = generated;
    return generated;
  }

  if (isSeries) {
    const count = media.episodesCount || media.totalEpisodes || (media.episodes ? media.episodes.length : 0);
    if (!count || count <= 0) {
      return Array.isArray(media.episodes) ? media.episodes : [];
    }
    const sId = media.subjectId || (media.id && String(media.id).replace(/^mb-[s|m]-/, '')) || media.id;
    const dPath = media.detailPath || '';
    const generated = Array.from({ length: count }, (_, i) => ({
      id: `${media.id}_s1_e${i + 1}`,
      number: String(i + 1).padStart(2, '0'),
      episode: i + 1,
      season: 1,
      title: `Episode ${i + 1}`,
      streamUrl: `/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=1&ep=${i + 1}`
    }));
    media.episodes = generated;
    media.seasons = [{
      seasonNumber: 1,
      season: 1,
      name: 'Season 1',
      title: 'Season 1',
      episodesCount: count,
      episodes: generated
    }];
    return generated;
  }

  return Array.isArray(media.episodes) ? media.episodes : [];
}

// Render Season Dropdown next to Dub dropdown (Matching Select Language Modal)
function renderSeasonDropdown(media) {
  const container = document.getElementById('seasonSelectorContainer');
  const textEl = document.getElementById('currentSeasonText');
  const sheetList = document.getElementById('seasonOptionsList');
  if (!container || !textEl) return;

  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
  if (!isSeries) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'inline-block';

  let seasonsList = [];
  if (media.seasons && media.seasons.length > 0) {
    seasonsList = media.seasons;
  } else {
    seasonsList = [{ seasonNumber: 1, name: 'Season 1', episodes: media.episodes || [] }];
  }

  if (!seasonsList.some(s => s.seasonNumber === appState.currentSeason)) {
    appState.currentSeason = seasonsList[0].seasonNumber || 1;
  }

  const activeSeasonObj = seasonsList.find(s => s.seasonNumber === appState.currentSeason) || seasonsList[0];
  textEl.innerText = activeSeasonObj.name || `Season ${activeSeasonObj.seasonNumber}`;

  if (sheetList) {
    sheetList.innerHTML = seasonsList.map(s => {
      const sNum = s.seasonNumber || 1;
      const isActive = sNum === appState.currentSeason;
      const epCountText = s.episodes && s.episodes.length > 0 ? ` (${s.episodes.length} Episodes)` : '';
      const seasonLabel = s.name || `Season ${sNum}`;
      return `
        <button class="sheet-option-btn ${isActive ? 'selected' : ''}" onclick="selectSeason(${sNum})">
          ${seasonLabel}${epCountText}
        </button>
      `;
    }).join('');
  }
}

// Season Bottom Sheet Modal (Matches Select language modal)
function openSeasonSheet() {
  const el = document.getElementById('seasonSheetOverlay');
  if (el) {
    el.style.removeProperty('display');
    el.style.display = 'flex';
    el.classList.add('open');
  }
}

function closeSeasonSheet(event) {
  if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
  const el = document.getElementById('seasonSheetOverlay');
  if (el) {
    el.classList.remove('open');
    el.style.display = 'none';
  }
}

function selectSeason(seasonNumber) {
  switchSeason(seasonNumber);
  const el = document.getElementById('seasonSheetOverlay');
  if (el) {
    el.classList.remove('open');
    el.style.display = 'none';
  }
}

function toggleSeasonDropdown(event) {
  if (event) event.stopPropagation();
  openSeasonSheet();
}

// Helper: Check if signed CDN token timestamp is expired (older than 7 days)
function isUrlExpired(url) {
  if (!url) return true;
  // Direct MovieBox CDNs require server proxy/renewal to attach headers and prevent 403 buffering
  if (url.includes('hakunaymatata') || url.includes('bcdnxw') || url.includes('haildrop') || url.includes('fogtwist') || url.includes('sunburst') || url.includes('stormshade')) {
    return true;
  }
  const m = url.match(/[?&]t=(\d+)/);
  if (m) {
    const genTime = parseInt(m[1], 10);
    return (Date.now() - genTime * 1000) > (7 * 24 * 60 * 60 * 1000);
  }
  return false;
}

// Helper: Find lowest resolution server (360p -> 480p -> 720p -> 1080p) for instant start
function getLowestResolutionServer(activeObj, isOrig) {
  if (!activeObj) return null;
  const servers = Array.isArray(activeObj.servers) ? activeObj.servers : [];
  if (!servers.length) return null;

  let candidateServers = servers;
  if (isOrig !== undefined) {
    const audioMatched = servers.filter(s => isOrig 
      ? (/orig|korean/i.test(s.audio || '') || /original|korean/i.test(s.name || ''))
      : (/hindi/i.test(s.audio || '') || /hindi/i.test(s.name || ''))
    );
    if (audioMatched.length > 0) {
      candidateServers = audioMatched;
    }
  }

  const extractRes = (s) => {
    const qStr = `${s.quality || ''} ${s.name || ''} ${s.url || ''}`;
    const m = qStr.match(/(360|480|720|1080|1440|2160|4k)/i);
    if (!m) {
      if (s.url && s.url.includes('/api/moviebox/stream')) return 480;
      return 1080;
    }
    const val = m[1].toLowerCase();
    if (val === '4k') return 2160;
    return parseInt(val, 10) || 1080;
  };

  const sorted = candidateServers.slice().sort((a, b) => extractRes(a) - extractRes(b));
  return sorted[0] || null;
}

// Helper: Resolve active stream URL matching the requested audio track
function getActiveEpisodeStream(ep, audioTrack) {
  if (!ep) return '';
  if (ep.videoUrl && ep.videoUrl.startsWith('bili://')) return ep.videoUrl;
  if (ep.streamUrl && ep.streamUrl.startsWith('bili://')) return ep.streamUrl;
  const m = appState.currentMedia;
  const isMovie = m?.type === 'movie' || (!m?.seasons && !m?.episodes);
  const epNum = isMovie ? 0 : (ep?.episode ?? ep?.episodeNumber ?? parseInt(ep?.number, 10) ?? 1);
  const activeSeasonNum = (typeof appState !== 'undefined' && appState.currentSeason) ? appState.currentSeason : (ep?.season || 1);
  const seNum = isMovie ? 0 : activeSeasonNum;

  // Preserve user-selected quality if explicit, otherwise default to 480p SD
  const targetQ = appState.userExplicitQuality
    ? (parseInt(appState.selectedQuality || appState.currentQuality, 10) || 720)
    : 480;
  if (!appState.userExplicitQuality) {
    appState.currentQuality = '480p';
  }

  // 1. High Priority: MovieBox subject stream URL respecting active media's subject ID (only genuine numeric/mb IDs)
  const rawSId = m?.subjectId || m?.mbSubjectId || (m?.id && m.id.startsWith('mb-s-') ? m.id.replace('mb-s-', '') : (m?.id && m.id.startsWith('mb-m-') ? m.id.replace('mb-m-', '').replace(/-hindi$/, '') : null)) || (m?.id && /^\d{15,21}$/.test(m.id) ? m.id : null);
  const sId = (rawSId && /^\d{15,21}$/.test(String(rawSId).trim())) ? String(rawSId).trim() : null;
  const dPath = m?.detailPath || m?.mbDetailPath || m?.movieboxDetailPath || '';
  if (sId) {
    return `/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}&q=${targetQ}`;
  }

  // 2. Check ep.streamUrl or ep.servers for an existing /api/moviebox/stream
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
    return clean;
  }

  // 3. Raw MovieBox CDN links must NEVER be sent directly to Android WebView (avoids 428/429 blocks)
  const rawCdn = allUrls.find(u => typeof u === 'string' && (u.includes('hakunaymatata') || u.includes('bcdnxw') || u.includes('haildrop') || u.includes('fogtwist') || u.includes('sunburst') || u.includes('stormshade')));
  if (rawCdn) {
    return `/api/stream?url=${encodeURIComponent(rawCdn)}`;
  }

  return ep.streamUrl || m?.streamUrl || '';
}

// Switch Active Season (Season 1 / Season 2)
function switchSeason(seasonNumber) {
  appState.currentSeason = seasonNumber;
  const sheet = document.getElementById('seasonSheetOverlay');
  if (sheet) sheet.classList.remove('open');

  if (!appState.currentMedia) return;
  renderSeasonDropdown(appState.currentMedia);

  const episodes = getActiveSeasonEpisodes(appState.currentMedia);
  appState.currentEpisode = episodes[0] || null;
  appState.currentEpisodeIndex = 0;
  appState.currentEpisodeNumber = (episodes[0]?.episode ?? episodes[0]?.episodeNumber ?? episodes[0]?.number ?? 1);
  appState.activeServerIndex = 0;
  setupSubtitlesForMedia(appState.currentMedia);
  renderEpisodePills(episodes, 0);
  renderServerPills(appState.currentMedia);
  if (typeof syncPlayerTitles === 'function') syncPlayerTitles();

  if (appState.currentEpisode) {
    const activeEpStream = getActiveEpisodeStream(appState.currentEpisode);
    playStreamUrl(activeEpStream);
  }
}

// Find Media in Catalog by ID, Subject ID, TMDB ID or Title
function findMediaInCatalog(id, type = null) {
  if (!id) return null;
  const sId = String(id).trim();
  const cleanId = sId.replace(/^mb-[s|m]-/, '').replace(/-hindi$/, '');
  const allMovies = appState?.content?.movies || [];
  const allSeries = appState?.content?.series || [];
  const allUpcoming = appState?.content?.upcoming || [];
  const all = [...allMovies, ...allSeries, ...allUpcoming];

  // 1. Exact match on id or subjectId
  let found = all.find(x => String(x.id) === sId || String(x.subjectId) === sId || String(x.id) === cleanId || String(x.subjectId) === cleanId);
  if (found) return found;

  // 2. TMDB match
  found = all.find(x => (x.tmdbId && String(x.tmdbId) === cleanId));
  if (found) return found;

  // 3. Partial contains match
  found = all.find(x => (x.id && (String(x.id).includes(cleanId) || cleanId.includes(String(x.id)))) || (x.subjectId && String(x.subjectId).includes(cleanId)));
  if (found) return found;

  // 4. Title match
  found = all.find(x => x.title && (x.title.toLowerCase() === sId.toLowerCase() || x.title.toLowerCase().includes(sId.toLowerCase())));
  if (found) return found;

  return null;
}
window.findMediaInCatalog = findMediaInCatalog;

// Open Player by Item ID
function openPlayerById(type, id) {
  if (type !== 'upcoming' && typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
    appState.pendingOpenMedia = { type, id };
    openSimpleLoginModal();
    return;
  }
  let item = null;
  if (type === 'movie') {
    item = (appState.content.movies || []).find(m => m.id === id);
    if (item) item.type = 'movie';
  } else if (type === 'series') {
    item = (appState.content.series || []).find(s => s.id === id);
    if (item) item.type = 'series';
  } else if (type === 'upcoming') {
    item = (appState.content.upcoming || []).find(u => u.id === id);
    if (item) {
      openUpcomingBookingModal(item);
      return;
    }
  }

  // Universal Fallback: If item not found under specified type, search across all catalogs
  if (!item) {
    item = (appState.content.series || []).find(s => s.id === id);
    if (item) {
      item.type = 'series';
    } else {
      item = (appState.content.movies || []).find(m => m.id === id);
      if (item) {
        item.type = 'movie';
      } else if (appState.content.featured && appState.content.featured.id === id) {
        item = appState.content.featured;
        const isSer = item.type === 'series' || (item.id && item.id.startsWith('mb-s-')) || (item.seasons && item.seasons.length > 0) || (item.episodes && item.episodes.length > 0);
        item.type = isSer ? 'series' : 'movie';
      } else {
        item = (appState.content.upcoming || []).find(u => u.id === id);
        if (item) {
          openUpcomingBookingModal(item);
          return;
        } else {
          item = (appState.content.liveTv || []).find(t => t.id === id);
          if (item) {
            openLiveTvPlayer(id);
            return;
          }
        }
      }
    }
  }

  if (!item) {
    item = findMediaInCatalog(id, type);
  }

  if (!item) {
    let rawHist = [];
    try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
    const hist = rawHist.find(h => String(h.mediaId || h.id) === String(id) || h.title === id);
    if (hist) {
      const isSer = (type === 'series') || (hist.type === 'series');
      const cleanSub = String(hist.subjectId || hist.mediaId || id).replace(/^mb-[s|m]-/, '').replace(/-hindi$/, '');
      const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
      item = {
        id: hist.mediaId || id,
        subjectId: cleanSub,
        detailPath: hist.detailPath || '',
        title: hist.title || 'Video',
        poster: hist.poster || 'assets/fobs_logo.png',
        type: isSer ? 'series' : 'movie',
        seasonsCount: 1,
        seasons: isSer ? [{
          seasonNumber: hist.seasonNumber || 1,
          episodes: [{
            episodeNumber: hist.episodeNumber || 1,
            title: `Episode ${hist.episodeNumber || 1}`,
            streamUrl: `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(cleanSub)}&se=${hist.seasonNumber || 1}&ep=${hist.episodeNumber || 1}&q=480`
          }]
        }] : [],
        streamUrl: `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(cleanSub)}&se=0&ep=0&q=480`
      };
    }
  }

  if (item) {
    if (item.type === 'upcoming' || (item.badgeRight && item.badgeRight.toLowerCase().includes('coming'))) {
      openUpcomingBookingModal(item);
      return;
    }
    // Ensure series has episodes array populated from seasons if needed
    if ((item.type === 'series' || (item.seasons && item.seasons.length > 0)) && (!item.episodes || item.episodes.length === 0)) {
      if (item.seasons && item.seasons[0] && item.seasons[0].episodes) {
        item.episodes = item.seasons[0].episodes;
      }
    }
    openPlayer(item);
  }
}

// Open Live TV Player
function openLiveTvPlayer(id) {
  const channel = (appState.content.liveTv || []).find(t => t.id === id);
  if (!channel) {
    showToast('চ্যানেলটি পাওয়া যায়নি।');
    return;
  }

  const rawUrl = channel.streamUrl || (channel.servers && channel.servers[0]?.url) || '';
  const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
  const proxiedHls = `${apiBase}/api/live-proxy?url=${encodeURIComponent(rawUrl)}`;
  const proxiedTs = `${apiBase}/api/live-proxy?url=${encodeURIComponent(rawUrl.replace(/\.m3u8$/i, '.ts'))}`;

  const langLabel = channel.language ? (channel.language.toLowerCase().includes('audio') ? channel.language : `${channel.language} Audio`) : 'Live Audio';

  // Server 1 is Direct Stream (Instant playback, zero lag)
  // Server 2 is High-Speed HTTPS Proxy (reliable across all mobile carriers and BDIX restrictions)
  // Server 3 is MPEG-TS Live Stream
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

  appState.currentAudioTrack = langLabel;
  const dubText = document.getElementById('currentDubText');
  if (dubText) dubText.innerText = langLabel;

  openPlayer(mockMedia);
}

function formatCleanMediaTitle(rawTitle, dubLanguage = 'Hindi') {
  if (!rawTitle) return '';
  const isOriginal = (dubLanguage && /original|korean/i.test(dubLanguage)) || /\[\s*original\s*audio\s*\]/i.test(rawTitle);
  let clean = rawTitle
    .replace(/\[\s*hindi\s*dub(bed)?\s*\]/gi, '')
    .replace(/\(\s*hindi\s*dub(bed)?\s*\)/gi, '')
    .replace(/\[\s*hindi\s*\]/gi, '')
    .replace(/\(\s*hindi\s*\)/gi, '')
    .replace(/\[\s*fan\s*dub(bed)?\s*\]/gi, '')
    .replace(/\(\s*fan\s*dub(bed)?\s*\)/gi, '')
    .replace(/\[\s*original\s*audio\s*\]/gi, '')
    .replace(/\(\s*original\s*audio\s*\)/gi, '')
    .trim();
  clean = clean.replace(/\s+/g, ' ').trim();
  if (isOriginal) {
    return `${clean} [Original Audio]`;
  }
  const tag = (dubLanguage && dubLanguage.toLowerCase().includes('fan')) ? '[Fan Dubbed]' : '[Hindi]';
  return `${clean} ${tag}`;
}

// Helper to retrieve saved watch progress for auto-resuming videos & series
function getSavedWatchProgress(media) {
  if (!media) return null;
  try {
    const raw = localStorage.getItem('fobs_watch_history') || '[]';
    const list = JSON.parse(raw);
    const activeHistory = (typeof currentUser !== 'undefined' && currentUser && Array.isArray(userHistory) && userHistory.length > 0) ? userHistory : list;
    if (!Array.isArray(activeHistory) || activeHistory.length === 0) return null;

    const targetId = String(media.id || '').trim();
    const cleanT = (media.title || '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').trim();

    const matched = activeHistory.find(h => {
      const hId = String(h.mediaId || h.id || '').trim();
      if (targetId && hId && (targetId === hId || targetId.includes(hId) || hId.includes(targetId))) return true;
      if (cleanT && h.title) {
        const hTitle = h.title.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').trim();
        return hTitle === cleanT || hTitle.includes(cleanT) || cleanT.includes(hTitle);
      }
      return false;
    });

    if (!matched) return null;

    const prog = Number(matched.progressSeconds || 0);
    const dur = Number(matched.durationSeconds || 0);
    const epNum = Number(matched.episodeNumber || matched.episode || 1);
    const seNum = Number(matched.seasonNumber || 1);

    // If completed (>95% duration)
    if (dur > 0 && (prog / dur) >= 0.95) {
      return {
        progressSeconds: 0,
        durationSeconds: dur,
        episodeNumber: epNum + 1,
        seasonNumber: seNum,
        isNextEpisode: true
      };
    }

    if (prog < 5) return null;

    return {
      progressSeconds: prog,
      durationSeconds: dur,
      episodeNumber: epNum,
      seasonNumber: seNum,
      isResume: true
    };
  } catch (e) {
    return null;
  }
}
window.getSavedWatchProgress = getSavedWatchProgress;

// Open Player & Details Overlay
function openPlayer(media, episodeIndex = null, resumeSeekTime = null) {
  if (!media) return;
  // If upcoming or coming soon, redirect to dedicated Pre-Booking modal (no player controls/download/share/dub/servers)
  if (media.type === 'upcoming' || (media.badgeRight && media.badgeRight.toLowerCase().includes('coming'))) {
    openUpcomingBookingModal(media);
    return;
  }

  // 1-Step Guest Login Enforcement: Must login to play video
  if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
    appState.pendingOpenMedia = { media, episodeIndex, resumeSeekTime };
    openSimpleLoginModal();
    return;
  }
  appState.currentMedia = media;
  window.currentMedia = media;
  window.appState = appState;
  appState.streamSeekOffset = 0;
  appState.pendingSeekTime = null;

  // Preserve user's system device brightness and set video picture to natural baseline
  restoreSystemBrightness();

  // Reset video scale to default "Fit" mode (contain, perfectly centered without crop)
  const mainVideo = document.getElementById('mainVideoPlayer');
  const videoContainer = document.getElementById('videoContainer');
  if (videoContainer) {
    videoContainer.style.setProperty('background-color', '#000000', 'important');
    videoContainer.style.setProperty('background', '#000000', 'important');
  }

  // Handle Live TV vs Movies/Series state & strict video element purge
  if (media && media.type === 'liveTv') {
    document.body.classList.add('is-livetv');
    if (mainVideo) {
      mainVideo.pause();
      mainVideo.removeAttribute('src');
      try { mainVideo.load(); } catch (_) {}
    }
    if (window.activeHlsPlayer) {
      try {
        window.activeHlsPlayer.stopLoad();
        window.activeHlsPlayer.detachMedia();
        window.activeHlsPlayer.destroy();
      } catch (_) {}
      window.activeHlsPlayer = null;
    }
    appState.currentEpisode = null;
    appState.currentEpisodeIndex = 0;
    appState.currentEpisodeNumber = null;
    appState.currentSeason = null;

    // Purge any residual subtitle state
    subtitleState.availableTracks = [];
    subtitleState.cues = [];
    subtitleState.currentTrackId = 'off';
    subtitleState.enabled = false;
    hideSubtitleOverlay();
    const subTrack = document.getElementById('mainSubtitleTrack');
    if (subTrack) subTrack.src = '';
    const subOverlay = document.getElementById('customSubtitleOverlay');
    if (subOverlay) subOverlay.innerHTML = '';
    const inVidSub = document.getElementById('inVideoSubContainer');
    if (inVidSub) inVidSub.innerHTML = '';
  } else {
    document.body.classList.remove('is-livetv');
  }

  if (mainVideo) {
    mainVideo._hasTriedMultiEmbed = false;
    mainVideo._retryCount = 0;
    mainVideo.dataset.aspectMode = 'fit';
    mainVideo.classList.remove('scale-fill', 'fit-cover');
    mainVideo.classList.add('fit-contain');
    mainVideo.style.setProperty('object-fit', 'contain', 'important');
    mainVideo.style.setProperty('transform', 'scale(1)', 'important');
    mainVideo.style.setProperty('-webkit-transform', 'scale(1)', 'important');
    mainVideo.style.setProperty('background-color', '#000000', 'important');
    mainVideo.style.setProperty('background', '#000000', 'important');
    const posterImg = media.backdrop || media.cover || media.poster || '';
    if (posterImg) {
      mainVideo.setAttribute('poster', posterImg);
    } else {
      mainVideo.removeAttribute('poster');
    }
  }
  const fitLabel = document.getElementById('lsFitLabel');
  if (fitLabel) fitLabel.innerText = 'Fit';

  // Real-time unique views
  updateMediaViews(media.id);

  // Disable / Hide Download button for Live TV channels
  const downloadBtn = document.querySelector('.action-strip-btn[onclick="triggerDownload()"]');
  if (downloadBtn) {
    downloadBtn.style.display = (media.type === 'liveTv') ? 'none' : 'flex';
  }

  // Update Add to list button status in action strip
  if (typeof updateActionStripWatchlistBtn === 'function') {
    const inWatchlist = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(media.id) : false;
    updateActionStripWatchlistBtn(inWatchlist);
  }

  // Handle Coming Soon items (MovieBox Signature UI)
  const csOverlay = document.getElementById('comingSoonPlayerOverlay');
  const isComingSoon = media.type === 'upcoming' || (media.badgeRight && media.badgeRight.toLowerCase().includes('coming'));
  if (isComingSoon) {
    if (csOverlay) {
      csOverlay.style.display = 'flex';
      const csTitle = document.getElementById('csMovieTitle');
      if (csTitle) csTitle.innerText = media.title;
    }
    const videoPlayer = document.getElementById('mainVideoPlayer');
    if (videoPlayer) {
      videoPlayer.pause();
      videoPlayer.removeAttribute('src');
    }
    const loader = document.getElementById('videoLoader');
    if (loader) loader.classList.remove('active');
  } else {
    if (csOverlay) csOverlay.style.display = 'none';
  }

  const overlay = document.getElementById('playerOverlay');
  overlay.style.setProperty('display', 'flex', 'important');
  overlay.classList.add('open');
  document.body.classList.add('player-open');

  // Auto-enter edge-to-edge fullscreen ONLY on mobile devices rotated to landscape (< 768px)
  if (window.innerWidth < 768 && window.innerWidth > window.innerHeight) {
    enterFullscreenMode({ skipRotate: true });
  }

  try {
    history.pushState({ screen: 'player' }, '');
  } catch (e) {}

  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.id && (media.id.startsWith('kmdl-s-') || media.id.startsWith('mb-s-'))) || (media.seasons && media.seasons.length > 0);
  if (isSeries) {
    media.type = 'series';
    if ((!media.episodes || media.episodes.length === 0) && media.seasons && media.seasons[0] && media.seasons[0].episodes) {
      media.episodes = media.seasons[0].episodes;
    }
  }

  // Set Clean Title: only one "[Hindi]" or "[Fan Dubbed]" tag
  const isItemOngoing = Boolean(
    media.isOngoing === true ||
    (Array.isArray(appState.content?.ongoing) && appState.content.ongoing.some(o => o.id === media.id)) ||
    media.badgeRight === 'ONGOING' ||
    media.badgeLeft === 'Ongoing' ||
    media.status === 'Ongoing'
  );
  const ongoingTag = isItemOngoing && !media.title.toLowerCase().includes('ongoing') ? ' [Ongoing]' : '';
  const titleText = `${formatCleanMediaTitle(media.title, media.dubLanguage)}${ongoingTag}`;
  document.getElementById('playerMediaTitle').innerText = titleText;
  
  const seasonText = isSeries ? (isItemOngoing ? `${media.episodes ? media.episodes.length : 2} eps (Ongoing)` : `${media.seasonsCount || (media.seasons ? media.seasons.length : 1)} seasons`) : (media.duration || '2h 21m');
  const ratingText = media.imdbRating || media.rating || '8.1';
  const ongoingBadge = isItemOngoing ? `<span class="player-ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%); color: #ffffff; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 4px; letter-spacing: 0.5px; margin-left: 6px; box-shadow: 0 0 10px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">ONGOING</span>` : '';

function getMediaDisplayCountry(media) {
  if (!media) return 'Global';
  const t = (media.title || '').toLowerCase();
  const ctry = (media.country || '').trim();
  const cat = (media.category || '').toLowerCase();
  const ind = (media.industry || '').toLowerCase();
  const lang = (media.language || '').toLowerCase();

  // 1. Explicit title overrides for signature shows
  if (/remarried empress|재혼 황후/i.test(t)) return 'South Korea';
  if (/ertu[gğ]rul|osman|hercai|yalı çapkını|golden boy|sen çal kapımı/i.test(t)) return 'Turkey';

  // 2. Korean ALWAYS takes precedence over subtitles/dubbing language
  if (ind === 'korean' || lang === 'korean' || /korean|kdrama|k-drama/i.test(cat) || /remarried|bts:|squid game|glory|vincenzo|queen of tears|crash landing/i.test(t)) {
    return 'South Korea';
  }

  // 3. Anime / Japanese
  if (ind === 'anime' || ind === 'japanese' || /anime|japanese/i.test(cat) || lang === 'japanese' || /demon slayer|jujutsu|solo leveling|naruto|one piece|bleach|attack on titan/i.test(t)) {
    return 'Japan';
  }

  // 4. Chinese / C-Drama
  if (ind === 'chinese' || /chinese|c-drama|cdrama|wuxia/i.test(cat) || lang === 'chinese' || /hidden love|untamed|till the end/i.test(t)) {
    return 'China';
  }

  // 5. Turkish
  if (ind === 'turkish' || /turkish|dizi/i.test(cat) || lang === 'turkish') {
    return 'Turkey';
  }

  // 6. South Indian
  if (ind === 'south indian' || ind === 'tollywood' || /south/i.test(cat) || /jailer|pushpa|kgf|salaar|devara|kantara|bahubali/i.test(t)) {
    return 'India';
  }

  // 7. Bollywood / Hindi
  if (ind === 'bollywood' || /bollywood/i.test(cat) || /fukrey|krrish|stree|bhool bhulaiyaa|jawan|pathaan|dangal/i.test(t)) {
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

  // 14. Hollywood / Western
  if (ind === 'hollywood' || /hollywood|marvel|dc|disney|western/i.test(cat) || /spider-man|avengers|batman|superman/i.test(t)) {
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

  // 17. Genuine Native Bengali (Bangladeshi / West Bengal) - NEVER for foreign dubbed titles!
  if (ind === 'bengali' || cat === 'bengali' || cat === 'bengali series' || /rongila kitab|adhunik bangla hotel|karagar|mohanagar|toofan|shurongo/i.test(t)) {
    return ctry === 'India' ? 'India' : 'Bangladesh';
  }

  // 18. Valid existing country tag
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

  document.getElementById('playerMediaMeta').innerHTML = `
    <i class="fa-solid fa-tv"></i>
    <span class="star-rating"><i class="fa-solid fa-star"></i> ${ratingText}</span>
    <span>${media.year || '2026'}</span>
    <span id="playerCountryBadge">${getMediaDisplayCountry(media)}</span>
    <span>${media.genre ? media.genre.split(',')[0].trim() : 'Drama'}</span>
    <span id="playerSeasonTag">${seasonText}</span>
    ${ongoingBadge}
  `;

  // Dub/Audio dropdown & tracks setup dynamically based on content
  renderAudioTrackOptions(media);

  // Initialize and Render Season Dropdown
  const savedProgress = getSavedWatchProgress(media);
  appState.currentSeason = (savedProgress && savedProgress.seasonNumber) ? savedProgress.seasonNumber : 1;
  renderSeasonDropdown(media);

  // Handle Series vs Movie UI
  const seriesEpisodesWrapper = document.getElementById('seriesEpisodesWrapper');
  const activeEpisodes = getActiveSeasonEpisodes(media);

  let targetEpIndex = (episodeIndex !== null && episodeIndex !== undefined) ? episodeIndex : 0;
  let targetSeekTime = (resumeSeekTime !== null && resumeSeekTime !== undefined) ? resumeSeekTime : null;

  if (isSeries && activeEpisodes && activeEpisodes.length > 0) {
    if (episodeIndex === null || episodeIndex === undefined) {
      if (savedProgress && savedProgress.episodeNumber) {
        const foundIdx = activeEpisodes.findIndex(ep => {
          const num = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number) : null;
          return String(num) === String(savedProgress.episodeNumber);
        });
        if (foundIdx !== -1) {
          targetEpIndex = foundIdx;
        }
      }
    }

    if (targetSeekTime === null && savedProgress) {
      const activeEp = activeEpisodes[targetEpIndex];
      const epNum = activeEp ? (activeEp.episode ?? activeEp.episodeNumber ?? activeEp.number ?? (targetEpIndex + 1)) : (targetEpIndex + 1);
      if (String(epNum) === String(savedProgress.episodeNumber) && savedProgress.progressSeconds > 5) {
        targetSeekTime = savedProgress.progressSeconds;
      }
    }

    if (seriesEpisodesWrapper) seriesEpisodesWrapper.style.display = 'block';
    appState.currentEpisode = activeEpisodes[targetEpIndex] || activeEpisodes[0];
    appState.currentEpisodeIndex = targetEpIndex;
    appState.currentEpisodeNumber = (appState.currentEpisode?.episode ?? appState.currentEpisode?.episodeNumber ?? appState.currentEpisode?.number ?? (targetEpIndex + 1));
    appState.activeServerIndex = 0;
    renderEpisodePills(activeEpisodes, targetEpIndex);
    renderServerPills(media);
    updateQualityDisplay('480p');
    loadSeriesEpisodesQualityInfo(media, appState.currentSeason || 1);
    if (typeof syncPlayerTitles === 'function') syncPlayerTitles();
    if (typeof updateNextEpisodeBtnVisibility === 'function') updateNextEpisodeBtnVisibility();
    const activeEpStream = getActiveEpisodeStream(appState.currentEpisode);
    playStreamUrl(activeEpStream, null, targetSeekTime);

    if (targetSeekTime && targetSeekTime > 5) {
      setTimeout(() => {
        showToast(`⏱️ Resumed Ep ${appState.currentEpisodeNumber} from ${formatPlayerTime(targetSeekTime)}`);
      }, 600);
    } else if (savedProgress && savedProgress.isNextEpisode) {
      setTimeout(() => {
        showToast(`▶️ Playing Next: Episode ${appState.currentEpisodeNumber}`);
      }, 600);
    }
  } else {
    if (seriesEpisodesWrapper) seriesEpisodesWrapper.style.display = 'none';
    const nextBtn = document.getElementById('lsCenterNextEpBtn');
    if (nextBtn) nextBtn.style.display = 'none';
    appState.currentEpisode = null;
    appState.activeServerIndex = 0;
    renderServerPills(media);
    updateQualityDisplay('480p');
    if (typeof syncPlayerTitles === 'function') syncPlayerTitles();

    if (targetSeekTime === null && savedProgress && savedProgress.progressSeconds > 5) {
      targetSeekTime = savedProgress.progressSeconds;
    }

    // Check if the movie or episode stream is a third-party embed iframe (VidLink, MultiEmbed, VidSrc, AutoEmbed)
    const isIframeStream = (u) => typeof u === 'string' && (
      u.includes('vidlink.pro') ||
      u.includes('autoembed') ||
      u.includes('multiembed') ||
      u.includes('vidsrc') ||
      u.includes('streamimdb')
    );

    let initialUrl = null;
    const mediaStream = media?.streamUrl || media?.driveUrl || (Array.isArray(media?.servers) ? media.servers[0]?.url : '');

    if (isIframeStream(mediaStream)) {
      initialUrl = mediaStream;
    } else {
      // Check if media has a genuine 15-21 digit numeric MovieBox subjectId
      const candidateId = media?.subjectId || media?.mbSubjectId || (media?.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || (media?.id && /^\d{15,21}$/.test(media.id) ? media.id : null);
      const isMbId = candidateId && /^\d{15,21}$/.test(String(candidateId).trim());
      const sId = isMbId ? String(candidateId).trim() : null;
      const dPath = media?.detailPath || media?.mbDetailPath || '';

      if (sId) {
        const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
        initialUrl = `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=0&ep=0&q=480`;
        appState.currentQuality = '480p';
      } else {
        const allUrls = [
          media?.streamUrl,
          ...(Array.isArray(media?.servers) ? media.servers.map(s => s?.url) : [])
        ].filter(Boolean);
        const autoRenewingServer = allUrls.find(u => typeof u === 'string' && u.includes('/api/moviebox/stream'));
        if (autoRenewingServer) {
          let clean = autoRenewingServer.replace(/([?&])q=\d+/g, '$1q=480');
          if (!clean.includes('q=')) clean += (clean.includes('?') ? '&' : '?') + 'q=480';
          initialUrl = clean;
          appState.currentQuality = '480p';
        } else {
          const rawCdn = allUrls.find(u => typeof u === 'string' && (u.includes('hakunaymatata') || u.includes('bcdnxw') || u.includes('haildrop') || u.includes('fogtwist') || u.includes('sunburst') || u.includes('stormshade')));
          if (rawCdn) {
            initialUrl = `/api/stream?url=${encodeURIComponent(rawCdn)}`;
          } else {
            initialUrl = mediaStream;
          }
        }
      }
    }

    playStreamUrl(initialUrl, null, targetSeekTime);

    if (targetSeekTime && targetSeekTime > 5) {
      setTimeout(() => {
        showToast(`⏱️ Resumed from ${formatPlayerTime(targetSeekTime)}`);
      }, 600);
    }
  }

  // Populate "For You" & "Coming Soon" recommendations
  renderForYouRecommendations();
  renderComingSoonSubTab();
  switchSubTab('foryou');

  // Reset comment input state and preload comment badge
  const commentTxt = document.getElementById('commentTextInput');
  if (commentTxt) commentTxt.value = '';
  if (typeof removeCommentImage === 'function') removeCommentImage();
  const commentNotice = document.getElementById('commentLoginNotice');
  if (commentNotice) commentNotice.style.display = 'none';
  if (media && media.id) {
    if (typeof loadMediaComments === 'function') {
      loadMediaComments(media.id);
    }
  }

  // Setup MovieBox Subtitles and Quality options
  setupSubtitlesForMedia(media);
  updateQualityPillsForMedia(media);
}
window.openPlayer = openPlayer;
window.openPlayerById = openPlayerById;
window.playStreamUrl = playStreamUrl;

// Render Server Pills — always hidden (single MovieBox server only)
function renderServerPills(media) {
  const wrapper = document.getElementById('movieServersWrapper');
  if (wrapper) wrapper.style.display = 'none';
}

// Select Server Manually (no-op — single server mode)
function selectServer(idx) {
  // Server selection disabled: app uses single MovieBox stream
}

// Fetch Series Episodes Quality and File Size Info for MovieBox-style dynamic resolution filtering
async function loadSeriesEpisodesQualityInfo(media, seasonNum = 1) {
  if (!media) return;
  const sId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '') : null) || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || '';
  const dPath = media.detailPath || media.mbDetailPath || '';
  if (!sId) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/moviebox/episodes-info?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seasonNum}&_t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
      media._episodesInfo = data.episodes;

      // Check if current quality (e.g. 480p) has any episodes across this season
      const curQ = parseInt(appState.currentQuality || '480p', 10) || 480;
      const hasCurrentQ = data.episodes.some(info => Array.isArray(info.qualities) && info.qualities.some(q => q.resolution === curQ));

      if (!hasCurrentQ) {
        // Collect all available resolutions across all episodes
        const availResolutions = new Set();
        data.episodes.forEach(info => {
          (info.qualities || []).forEach(q => {
            if (q.resolution) availResolutions.add(q.resolution);
          });
        });
        const sorted = Array.from(availResolutions).sort((a, b) => a - b);
        if (sorted.length > 0) {
          const fallbackQ = sorted[0]; // e.g. 720p or 1080p
          console.log(`[FOBS TV] Quality ${curQ}p has 0 episodes in this season. Auto-fallback to ${fallbackQ}p`);
          appState.currentQuality = `${fallbackQ}p`;
          updateQualityDisplay(`${fallbackQ}p`);
        }
      }

      // Re-render episode pills now that quality data is loaded
      const activeEpisodes = getActiveSeasonEpisodes(media);
      if (activeEpisodes) {
        renderEpisodePills(activeEpisodes, appState.currentEpisodeIndex || 0);
      }
    }
  } catch (err) {
    console.warn('loadSeriesEpisodesQualityInfo error:', err);
  }
}
window.loadSeriesEpisodesQualityInfo = loadSeriesEpisodesQualityInfo;

// Render Episode Pills (All episodes serially available for online watch)
function renderEpisodePills(episodes, activeIndex) {
  const row = document.getElementById('episodesListRow');
  if (!row) return;

  const wrapper = document.getElementById('seriesEpisodesWrapper');
  if (wrapper && Array.isArray(episodes) && episodes.length > 0) {
    wrapper.style.display = 'block';
  }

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
      const pillClass = customLabel ? 'ep-wide' : '';
      return `
        <button class="ep-pill ${pillClass} ${idx === activeIndex ? 'active' : ''}" onclick="selectEpisode(${idx})">
          ${formatted}
        </button>
      `;
    }).join('')}
  `;
}

// Select Episode
function selectEpisode(idx) {
  if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
    if (typeof openSimpleLoginModal === 'function') openSimpleLoginModal();
    return;
  }
  if (!appState.currentMedia) return;
  const currentEpisodes = getActiveSeasonEpisodes(appState.currentMedia);
  if (!currentEpisodes || !currentEpisodes[idx]) return;
  const mainVideo = document.getElementById('mainVideoPlayer');
  if (mainVideo) {
    mainVideo._hasTriedMultiEmbed = false;
    mainVideo._retryCount = 0;
  }
  appState.streamSeekOffset = 0;
  appState.pendingSeekTime = null;
  appState.currentEpisode = currentEpisodes[idx];
  appState.currentEpisodeIndex = idx;
  appState.currentEpisodeNumber = (currentEpisodes[idx]?.episode ?? currentEpisodes[idx]?.episodeNumber ?? currentEpisodes[idx]?.number ?? (idx + 1));
  appState.activeServerIndex = 0;
  // Immediately reset subtitles for clean episode transition
  subtitleState.cues = [];
  subtitleState.availableTracks = [];
  subtitleState._loadToken = `ep_${idx}_${Date.now()}`;
  subtitleState._trackToken = null;
  hideSubtitleOverlay();
  setupSubtitlesForMedia(appState.currentMedia);
  renderEpisodePills(currentEpisodes, idx);
  renderServerPills(appState.currentMedia);
  if (typeof syncPlayerTitles === 'function') syncPlayerTitles();
  if (typeof updateNextEpisodeBtnVisibility === 'function') updateNextEpisodeBtnVisibility();
  const activeEpStream = getActiveEpisodeStream(appState.currentEpisode);
  playStreamUrl(activeEpStream);
}

function updateNextEpisodeBtnVisibility() {
  const nextBtn = document.getElementById('lsCenterNextEpBtn');
  const prevBtn = document.getElementById('lsCenterPrevEpBtn');
  const media = appState.currentMedia;
  const isSeries = media && (media.type === 'series' || (media.seasons && media.seasons.length > 0) || (media.episodes && media.episodes.length > 0) || (media.id && media.id.startsWith('mb-s-')));
  if (!isSeries) {
    if (nextBtn) nextBtn.style.display = 'none';
    if (prevBtn) prevBtn.style.display = 'none';
    return;
  }
  const episodes = getActiveSeasonEpisodes(media);
  const curIdx = appState.currentEpisodeIndex || 0;
  if (nextBtn) {
    nextBtn.style.display = 'flex';
    if (episodes && curIdx < episodes.length - 1) {
      nextBtn.style.opacity = '1';
      nextBtn.style.cursor = 'pointer';
    } else {
      nextBtn.style.opacity = '0.5';
      nextBtn.style.cursor = 'default';
    }
  }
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
}
window.updateNextEpisodeBtnVisibility = updateNextEpisodeBtnVisibility;

function playPreviousEpisode() {
  if (!appState.currentMedia) return;
  const episodes = getActiveSeasonEpisodes(appState.currentMedia);
  if (!episodes || !episodes.length) return;
  const curIdx = appState.currentEpisodeIndex || 0;
  const prevIdx = curIdx - 1;
  if (prevIdx >= 0) {
    selectEpisode(prevIdx);
    if (typeof showToast === 'function') {
      showToast(`Playing Episode ${prevIdx + 1}`);
    }
  } else {
    if (typeof showToast === 'function') {
      showToast('This is the first episode of this season');
    }
  }
}
window.playPreviousEpisode = playPreviousEpisode;

function playNextEpisode() {
  if (!appState.currentMedia) return;
  const episodes = getActiveSeasonEpisodes(appState.currentMedia);
  if (!episodes || !episodes.length) return;
  const curIdx = appState.currentEpisodeIndex || 0;
  const nextIdx = curIdx + 1;
  if (nextIdx < episodes.length) {
    selectEpisode(nextIdx);
    if (typeof showToast === 'function') {
      showToast(`Playing Episode ${nextIdx + 1}`);
    }
  } else {
    if (typeof showToast === 'function') {
      showToast('This is the last episode of this season');
    }
  }
}
window.playNextEpisode = playNextEpisode;

// Start Stream Playback via Direct Stream Resolution or Backend Proxy
async function playStreamUrl(url, audioIndex = null, seekTime = null) {
  const loader = document.getElementById('videoLoader');
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const embedFrame = document.getElementById('mainEmbedPlayer');

  // Guest users can browse freely, but 1-step login required before playing videos
  if (typeof isUserLoggedIn === 'function' && !isUserLoggedIn()) {
    appState.pendingPlay = { url, audioIndex, seekTime };
    openSimpleLoginModal();
    if (loader) loader.classList.remove('active');
    return;
  }

  if (!url) {
    console.warn('No stream URL provided for media');
    if (loader) loader.classList.remove('active');
    return;
  }

  // Handle direct iframe player embeds for dedicated embed providers
  const isIframeEmbed = (
    url.includes('vidlink.pro') ||
    url.includes('autoembed.co') ||
    url.includes('multiembed.mov') ||
    url.includes('vidsrc') ||
    url.includes('nextgencloudfabric') ||
    url.includes('streamimdb.ru') ||
    url.includes('irada438esc.com') ||
    url.includes('hdfriday2.casa') ||
    url.includes('hdfriday')
  );

  if (isIframeEmbed && embedFrame) {
    if (videoPlayer) {
      videoPlayer._ignoreErrors = true;
      videoPlayer.pause();
      videoPlayer.style.display = 'none';
      videoPlayer.removeAttribute('src');
      videoPlayer.load();
    }
    const videoContainer = document.getElementById('videoContainer');
    if (videoContainer) videoContainer.classList.add('has-iframe-active');
    const lsUi = document.getElementById('landscapePlayerUI');
    if (lsUi) {
      lsUi.classList.add('is-iframe-hidden');
      lsUi.style.display = 'none';
    }
    const gestureHud = document.getElementById('playerGestureHud');
    if (gestureHud) gestureHud.style.display = 'none';
    const dtLeft = document.getElementById('doubleTapLeft');
    if (dtLeft) dtLeft.style.display = 'none';
    const dtRight = document.getElementById('doubleTapRight');
    if (dtRight) dtRight.style.display = 'none';
    const brightnessOverlay = document.getElementById('playerBrightnessOverlay');
    if (brightnessOverlay) brightnessOverlay.style.display = 'none';

    embedFrame.style.display = 'block';
    embedFrame.src = url;
    const topHeader = document.getElementById('playerTopHeader');
    if (topHeader) {
      topHeader.style.display = 'flex';
      topHeader.classList.remove('controls-hidden');
    }
    if (loader) loader.classList.remove('active');
    return;
  }

  const topHeader = document.getElementById('playerTopHeader');
  if (topHeader) {
    topHeader.style.display = 'flex';
    topHeader.classList.remove('controls-hidden');
  }

  const videoContainer = document.getElementById('videoContainer');
  if (videoContainer) videoContainer.classList.remove('has-iframe-active');

  if (embedFrame) {
    embedFrame.src = '';
    embedFrame.style.display = 'none';
  }
  const lsUi = document.getElementById('landscapePlayerUI');
  if (lsUi) {
    lsUi.classList.remove('is-iframe-hidden');
    lsUi.style.display = 'flex';
  }
  if (videoPlayer) {
    videoPlayer.style.display = 'block';
    videoPlayer._retryCount = 0;
  }

  if (loader) loader.classList.add('active');
  const loaderText = loader ? loader.querySelector('.loader-text') : null;
  if (loaderText) loaderText.innerText = 'Connecting to stream server...';

  // Resolve embed or indirect URLs to direct stream URLs
  let playableUrl = url;
  const isEmbedOrIndirect = (
    url.includes('ok.ru') ||
    url.includes('pkembed.site') ||
    url.includes('kisscloud.online') ||
    url.includes('vcloud.you') ||
    url.includes('fast-dl.one') ||
    url.includes('dailymotion.com') ||
    url.includes('dai.ly') ||
    url.includes('irada438esc.com') ||
    url.includes('hdfriday')
  );

  if (isEmbedOrIndirect) {
    try {
      const resolveRes = await fetch(`${API_BASE_URL}/api/resolve?url=${encodeURIComponent(url)}`);
      const resolveData = await resolveRes.json();
      if (resolveData && resolveData.ok && resolveData.url) {
        playableUrl = resolveData.url;
        console.log('Successfully resolved stream to direct URL:', playableUrl);
      }
    } catch (err) {
      console.warn('URL resolution error, falling back to original:', err);
    }
  }

  // Determine active audio index
  const activeAudio = (audioIndex !== null && audioIndex !== undefined)
    ? audioIndex 
    : (appState.selectedAudioIndex !== undefined ? appState.selectedAudioIndex : (appState.currentAudioTrack?.toLowerCase().includes('english') ? 1 : 0));

  // Cleanup any active HLS.js or DASH.js instance
  if (window.activeHlsPlayer) {
    try { window.activeHlsPlayer.destroy(); } catch (e) {}
    window.activeHlsPlayer = null;
  }
  if (window.activeDashPlayer) {
    try { window.activeDashPlayer.reset(); } catch (e) {}
    window.activeDashPlayer = null;
  }

  // Bilibili.tv DASH stream resolver (bili://<aid>)
  if (playableUrl && playableUrl.startsWith('bili://')) {
    const aid = playableUrl.replace('bili://', '').replace(/[^0-9]/g, '');
    const apiBase = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.duckdns.org';
    let mpdUrl = `${apiBase}/api/bili/manifest.mpd?aid=${aid}`;
    try {
      // Check if VPS MPD works; if VPS is geo-blocked, resolve directly on device via CapacitorHttp
      let vpsOk = false;
      try {
        const chk = await fetch(mpdUrl, { method: 'GET' });
        if (chk.ok) {
          const txt = await chk.text();
          if (txt && txt.includes('<MPD')) {
            mpdUrl = URL.createObjectURL(new Blob([txt], { type: 'application/dash+xml' }));
            vpsOk = true;
          }
        }
      } catch (_) {}

      if (!vpsOk && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp) {
        const bRes = await window.Capacitor.Plugins.CapacitorHttp.get({
          url: `https://api.bilibili.tv/intl/gateway/web/playurl?s_locale=en_US&platform=web&aid=${aid}&qn=64`,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': `https://www.bilibili.tv/en/video/${aid}`,
            'Origin': 'https://www.bilibili.tv'
          }
        });
        const rawBData = typeof bRes?.data === 'string' ? JSON.parse(bRes.data) : bRes?.data;
        const playurl = rawBData?.data?.playurl;
        if (playurl && Array.isArray(playurl.video) && playurl.video.length > 0) {
          const durSec = ((playurl.duration || 2400000) / 1000).toFixed(3);
          const escXml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          const videoReps = playurl.video.filter(v => v.video_resource?.url && v.video_resource?.segment_base).map((v, i) => {
            const vr = v.video_resource;
            return `<Representation id="v_${vr.quality || i}" mimeType="${escXml(vr.mime_type || 'video/mp4')}" codecs="${escXml(vr.codecs || 'avc1.640028')}" width="${vr.width || 1280}" height="${vr.height || 720}" bandwidth="${vr.bandwidth || 400000}" startWithSAP="${vr.start_with_sap || 1}"><BaseURL>${escXml(vr.url)}</BaseURL><SegmentBase indexRange="${escXml(vr.segment_base.index_range)}"><Initialization range="${escXml(vr.segment_base.range)}"/></SegmentBase></Representation>`;
          }).join('');
          const bestAudio = (playurl.audio_resource || []).filter(a => a.url && a.segment_base).sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0];
          const audioSet = bestAudio ? `<AdaptationSet mimeType="${escXml(bestAudio.mime_type || 'audio/mp4')}" contentType="audio" segmentAlignment="true" subsegmentAlignment="true" subsegmentStartsWithSAP="1"><Representation id="a_${bestAudio.quality || 0}" codecs="${escXml(bestAudio.codecs || 'mp4a.40.2')}" bandwidth="${bestAudio.bandwidth || 96000}" startWithSAP="${bestAudio.start_with_sap || 1}"><BaseURL>${escXml(bestAudio.url)}</BaseURL><SegmentBase indexRange="${escXml(bestAudio.segment_base.index_range)}"><Initialization range="${escXml(bestAudio.segment_base.range)}"/></SegmentBase></Representation></AdaptationSet>` : '';
          const mpdXml = `<?xml version="1.0" encoding="UTF-8"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT${durSec}S" minBufferTime="PT2.0S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period duration="PT${durSec}S"><AdaptationSet mimeType="video/mp4" contentType="video" segmentAlignment="true" subsegmentAlignment="true" subsegmentStartsWithSAP="1">${videoReps}</AdaptationSet>${audioSet}</Period></MPD>`;
          mpdUrl = URL.createObjectURL(new Blob([mpdXml], { type: 'application/dash+xml' }));
        }
      }

      if (!window.dashjs) {
        await new Promise((resolve, reject) => {
          const sc = document.createElement('script');
          sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/dashjs/4.7.4/dash.all.min.js';
          sc.onload = resolve;
          sc.onerror = reject;
          document.head.appendChild(sc);
        });
      }
      if (window.dashjs) {
        const dashPlayer = window.dashjs.MediaPlayer().create();
        window.activeDashPlayer = dashPlayer;
        dashPlayer.initialize(videoPlayer, mpdUrl, true);
        dashPlayer.on(window.dashjs.MediaPlayer.events.CAN_PLAY, () => {
          if (seekTime && seekTime > 0) {
            try { dashPlayer.seek(seekTime); } catch (_) {}
          }
          if (loader) loader.classList.remove('active');
          if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
        });
        dashPlayer.on(window.dashjs.MediaPlayer.events.ERROR, () => {
          if (loader) loader.classList.remove('active');
        });
        return;
      }
    } catch (e) {
      console.warn('DASH.js load/play error:', e);
    }
  }

  // Live TV & HLS playback engine (.m3u8) with automatic WebKit native fallback
  const isLiveOrM3u8 = playableUrl.includes('.m3u8') || (appState.currentMedia && appState.currentMedia.type === 'liveTv');
  if (isLiveOrM3u8) {
    if (window.Hls && window.Hls.isSupported()) {
      console.log('Playing stream via HLS.js engine:', playableUrl);
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 30 * 1000 * 1000,
        manifestLoadingTimeOut: 10000,
        manifestLoadingMaxRetry: 4,
        levelLoadingTimeOut: 10000,
        fragLoadingTimeOut: 15000
      });
      hls.loadSource(playableUrl);
      hls.attachMedia(videoPlayer);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (seekTime && seekTime > 0) videoPlayer.currentTime = seekTime;
        const playPromise = videoPlayer.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            videoPlayer.muted = true;
            videoPlayer.play().catch(() => {});
          });
        }
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      });
      hls.on(window.Hls.Events.FRAG_LOADED, () => {
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      });
      hls.on(window.Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          console.warn('HLS.js fatal error encountered:', data.type, data.details);
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            hls.destroy();
            window.activeHlsPlayer = null;
            if (videoPlayer) {
              videoPlayer.src = playableUrl;
              videoPlayer.load();
              videoPlayer.play().catch(() => {});
            }
          }
        }
      });
      window.activeHlsPlayer = hls;
      return;
    } else if (videoPlayer && videoPlayer.canPlayType('application/vnd.apple.mpegurl')) {
      console.log('Playing stream via native WebKit/Apple HLS:', playableUrl);
      videoPlayer.src = playableUrl;
      videoPlayer.load();
      videoPlayer.play().catch(() => {});
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      return;
    }
  }

  // MovieBox dynamic stream redirect handler: Instant zero-delay playback + background quality discovery
  if (playableUrl.includes('/api/moviebox/stream')) {
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
    const fullUrl = playableUrl.startsWith('http') ? playableUrl : (apiBase + (playableUrl.startsWith('/') ? '' : '/') + playableUrl);
    const jsonUrl = fullUrl.includes('?') ? (fullUrl + '&json=1') : (fullUrl + '?json=1');

    console.log('Playing MovieBox stream immediately:', fullUrl);
    videoPlayer.preload = 'auto';
    videoPlayer.muted = false;
    if (videoPlayer.src !== fullUrl) {
      videoPlayer.src = fullUrl;
      try { videoPlayer.load(); } catch (e) {}
    }
    const safeTriggerPlay = () => {
      const p = videoPlayer.play();
      if (p && typeof p.catch === 'function') {
        p.catch(err => {
          console.warn('Unmuted autoplay prevented, attempting muted autoplay:', err);
          videoPlayer.muted = true;
          videoPlayer.play().catch(() => {});
        });
      }
    };
    safeTriggerPlay();

    // Fail-Safe Watchdog: If direct /api/moviebox/stream buffering takes > 2.5s, fetch json=1 and play via /api/stream proxy
    let fallbackSwitched = false;
    const doProxyFallback = () => {
      if (fallbackSwitched) return;
      fallbackSwitched = true;
      fetch(jsonUrl, { cache: 'no-store' })
        .then(r => r.json())
        .then(data => {
          if (data && data.streamUrl && videoPlayer && (!videoPlayer.currentTime || videoPlayer.currentTime < 0.1)) {
            console.log('⚡ Switching to direct stream proxy fallback:', data.streamUrl);
            videoPlayer.src = data.streamUrl;
            videoPlayer.load();
            videoPlayer.play().catch(() => {});
          }
        })
        .catch(() => {});
    };

    const watchdogTimer = setTimeout(() => {
      if (videoPlayer && (!videoPlayer.currentTime || videoPlayer.currentTime < 0.1) && videoPlayer.readyState < 1) {
        console.warn('MovieBox stream buffering watchdog fired, switching to proxy fallback...');
        doProxyFallback();
      }
    }, 25000);

    const cancelWatchdog = () => {
      clearTimeout(watchdogTimer);
      videoPlayer.removeEventListener('playing', cancelWatchdog);
      videoPlayer.removeEventListener('timeupdate', cancelWatchdog);
      videoPlayer.removeEventListener('loadeddata', cancelWatchdog);
      videoPlayer.removeEventListener('canplay', cancelWatchdog);
    };
    videoPlayer.addEventListener('playing', cancelWatchdog, { once: true });
    videoPlayer.addEventListener('timeupdate', cancelWatchdog, { once: true });
    videoPlayer.addEventListener('loadeddata', cancelWatchdog, { once: true });
    videoPlayer.addEventListener('canplay', cancelWatchdog, { once: true });
    videoPlayer.addEventListener('error', doProxyFallback, { once: true });

    // Dismiss loader ONLY when actual video frames are rendering (currentTime > 0.05 or playing)
    const onFrameMoving = () => {
      if (videoPlayer.currentTime > 0.05) {
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
        if (loader) loader.classList.remove('active');
        videoPlayer.removeEventListener('timeupdate', onFrameMoving);
      }
    };
    videoPlayer.addEventListener('timeupdate', onFrameMoving);
    videoPlayer.addEventListener('playing', () => {
      safeTriggerPlay();
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      if (loader) loader.classList.remove('active');
    }, { once: true });
    videoPlayer.addEventListener('canplay', safeTriggerPlay, { once: true });

    if (seekTime && seekTime > 0) {
      appState.pendingSeekTime = seekTime;
      let seekApplied = false;
      const applySeek = () => {
        if (seekApplied) return;
        seekApplied = true;
        try {
          if (videoPlayer.duration && videoPlayer.duration > 1) {
            videoPlayer.currentTime = Math.min(seekTime, videoPlayer.duration - 1);
          } else {
            videoPlayer.currentTime = seekTime;
          }
        } catch (e) {}
      };
      videoPlayer.addEventListener('loadedmetadata', applySeek, { once: true });
      videoPlayer.addEventListener('canplay', applySeek, { once: true });
      videoPlayer.addEventListener('playing', applySeek, { once: true });
    }

    // Asynchronously discover qualities in background without competing with initial video buffer
    let qualityFetched = false;
    const loadQualities = () => {
      if (qualityFetched) return;
      qualityFetched = true;
      fetch(jsonUrl, { cache: 'no-store' })
        .then(r => r.json())
        .then(data => {
          if (data && data.ok) {
            if (Array.isArray(data.qualities) && data.qualities.length > 0) {
              appState.availableQualities = data.qualities;
            }
            if (data.resolution && !appState.userExplicitQuality) {
              updateQualityDisplay(data.resolution);
            }
          }
        })
        .catch(() => {});
    };
    if (videoPlayer.readyState >= 2) {
      setTimeout(loadQualities, 1000);
    } else {
      videoPlayer.addEventListener('canplay', loadQualities, { once: true });
      setTimeout(loadQualities, 3500);
    }

    return;
  }

  // If already routed through /api/stream proxy (e.g. from MovieBox resolver in browser or APK)
  if (playableUrl.includes('/api/stream')) {
    const proxyStreamUrl = playableUrl.startsWith('http') ? playableUrl : `${API_BASE_URL}${playableUrl}`;
    console.log('Playing stream via server proxy:', proxyStreamUrl);
    videoPlayer.preload = 'auto';
    if (videoPlayer.src !== proxyStreamUrl) {
      videoPlayer.src = proxyStreamUrl;
      try { videoPlayer.load(); } catch (e) {}
    }
    videoPlayer.play().catch(() => {});

    let streamReadyFired = false;
    const loaderTimer = setTimeout(() => {
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
    }, 4000);

    const onStreamReady = () => {
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      if (loader) loader.classList.remove('active');
      const p = videoPlayer.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (typeof syncCenterPlayButton === 'function') syncCenterPlayButton();
        });
      }
    };
    videoPlayer.addEventListener('canplay', onStreamReady, { once: true });
    videoPlayer.addEventListener('loadeddata', onStreamReady, { once: true });
    videoPlayer.addEventListener('playing', () => {
      clearTimeout(loaderTimer);
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      if (loader) loader.classList.remove('active');
    }, { once: true });
    videoPlayer.addEventListener('error', () => {
      clearTimeout(loaderTimer);
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      if (loader) loader.classList.remove('active');
    }, { once: true });
    if (seekTime && seekTime > 0) {
      appState.pendingSeekTime = seekTime;
      let seekApplied = false;
      const applySeek = () => {
        if (seekApplied) return;
        seekApplied = true;
        try {
          if (videoPlayer.duration && videoPlayer.duration > 1) {
            videoPlayer.currentTime = Math.min(seekTime, videoPlayer.duration - 1);
          } else {
            videoPlayer.currentTime = seekTime;
          }
        } catch (e) {}
      };
      videoPlayer.addEventListener('loadedmetadata', applySeek, { once: true });
      videoPlayer.addEventListener('canplay', applySeek, { once: true });
      videoPlayer.addEventListener('playing', applySeek, { once: true });
    }
    videoPlayer.play().catch(() => {});
    return;
  }

  // Direct play for sources that provide CORS headers and fast direct CDN edge delivery without IP restrictions
  const isDirectMp4Source = (
    playableUrl.includes('/api/moviebox/stream') ||
    playableUrl.includes('hakunaymatata') ||
    playableUrl.includes('bcdnxw') ||
    playableUrl.includes('haildrop') ||
    playableUrl.includes('fogtwist') ||
    playableUrl.includes('sunburst') ||
    playableUrl.includes('stormshade') ||
    playableUrl.includes('kmdl.eu.org') ||
    playableUrl.includes('koyeb.app') ||
    playableUrl.includes('filetolink') ||
    (playableUrl.includes('.mp4') && 
     !playableUrl.includes('drive.google.com') && 
     !playableUrl.includes('vcloud.you') && 
     !playableUrl.includes('vkuser.net') && 
     !playableUrl.includes('okcdn.ru') &&
     !playableUrl.includes('vkpluscdn') &&
     !playableUrl.includes('vkcdn'))
  );
  if (isDirectMp4Source && !playableUrl.includes('googleusercontent.com')) {
    appState.streamSeekOffset = 0;
    // MovieBox CDNs require Referer: https://movieboxapp.in/
    // Since HTML5 <video> elements in mobile WebView cannot attach custom Referer headers,
    // always stream through VPS proxy to prevent 429 Too Many Requests and ensure instant seeking!
    if (
      playableUrl.includes('/api/moviebox/stream') ||
      playableUrl.includes('hakunaymatata') || 
      playableUrl.includes('bcdnxw') || 
      playableUrl.includes('haildrop') || 
      playableUrl.includes('fogtwist') || 
      playableUrl.includes('sunburst') || 
      playableUrl.includes('stormshade')
    ) {
      const proxyUrl = playableUrl.includes('/api/stream') 
        ? (playableUrl.startsWith('http') ? playableUrl : `${API_BASE_URL}${playableUrl}`)
        : `${API_BASE_URL}/api/stream?url=${encodeURIComponent(playableUrl.startsWith('http') ? playableUrl : `${API_BASE_URL}${playableUrl}`)}`;
      console.log('Playing MovieBox stream via server proxy:', proxyUrl);
      videoPlayer.preload = 'auto';
      if (videoPlayer.src !== proxyUrl) {
        videoPlayer.src = proxyUrl;
      }

      let streamReadyFired = false;
      const loaderTimer = setTimeout(() => {
        if (loader) loader.classList.remove('active');
      }, 15000);

      const onStreamReady = () => {
        if (streamReadyFired) return;
        streamReadyFired = true;
        const p = videoPlayer.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (typeof syncCenterPlayButton === 'function') syncCenterPlayButton();
          });
        }
      };
      videoPlayer.addEventListener('loadeddata', onStreamReady, { once: true });
      videoPlayer.addEventListener('loadedmetadata', onStreamReady, { once: true });
      videoPlayer.addEventListener('canplay', onStreamReady, { once: true });
      videoPlayer.addEventListener('playing', () => {
        clearTimeout(loaderTimer);
        if (loader) loader.classList.remove('active');
      }, { once: true });
      videoPlayer.addEventListener('error', () => {
        clearTimeout(loaderTimer);
        if (loader) loader.classList.remove('active');
      }, { once: true });
      if (seekTime && seekTime > 0) {
        let seekApplied = false;
        const applySeek = () => {
          if (seekApplied) return;
          seekApplied = true;
          try {
            if (videoPlayer.duration && videoPlayer.duration > 1) {
              videoPlayer.currentTime = Math.min(seekTime, videoPlayer.duration - 1);
            } else {
              videoPlayer.currentTime = seekTime;
            }
          } catch (e) {}
        };
        videoPlayer.addEventListener('loadedmetadata', applySeek, { once: true });
        videoPlayer.addEventListener('canplay', applySeek, { once: true });
      }
      videoPlayer.play().catch(() => {});
      return;
    }

    const finalDirectUrl = playableUrl.startsWith('/') ? `${API_BASE_URL}${playableUrl}` : playableUrl;
    console.log('Playing direct CDN stream:', finalDirectUrl);
    videoPlayer.preload = 'auto';
    if (videoPlayer.src !== finalDirectUrl) {
      videoPlayer.removeAttribute('src');
      videoPlayer.src = finalDirectUrl;
      try { videoPlayer.load(); } catch (_) {}
    }

    let streamReadyFired = false;
    const loaderTimer = setTimeout(() => {
      if (loader) loader.classList.remove('active');
    }, 20000);

    const onStreamReady = () => {
      const p = videoPlayer.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (loader) loader.classList.remove('active');
          if (typeof syncCenterPlayButton === 'function') syncCenterPlayButton();
        });
      }
    };
    videoPlayer.addEventListener('canplay', onStreamReady, { once: true });
    videoPlayer.addEventListener('playing', () => {
      clearTimeout(loaderTimer);
      if (loader) loader.classList.remove('active');
    }, { once: true });
    videoPlayer.addEventListener('error', () => {
      clearTimeout(loaderTimer);
      if (loader) loader.classList.remove('active');
    }, { once: true });
    if (seekTime && seekTime > 0) {
      appState.pendingSeekTime = seekTime;
      let seekApplied = false;
      const applySeek = () => {
        if (seekApplied) return;
        seekApplied = true;
        try {
          if (videoPlayer.duration && videoPlayer.duration > 1) {
            videoPlayer.currentTime = Math.min(seekTime, videoPlayer.duration - 1);
          } else {
            videoPlayer.currentTime = seekTime;
          }
        } catch (e) {}
      };
      videoPlayer.addEventListener('loadedmetadata', applySeek, { once: true });
      videoPlayer.addEventListener('canplay', applySeek, { once: true });
      videoPlayer.addEventListener('playing', applySeek, { once: true });
      if (videoPlayer.readyState >= 1) {
        applySeek();
      }
    }
    videoPlayer.play().catch(err => {
      console.log('Autoplay deferred until user taps video controls:', err.message);
      if (loader) loader.classList.remove('active');
    });
    return;
  }

  if (videoPlayer) {
    videoPlayer.removeAttribute('controls');
  }

  if (seekTime === null || seekTime === undefined || seekTime === 0) {
    appState.streamSeekOffset = 0;
  } else {
    appState.streamSeekOffset = parseFloat(seekTime);
  }

  // Route through /api/stream proxy to guarantee:
  // 1. Crystal clear AAC stereo sound (fixes silent EAC3)
  // 2. Track 0 = Hindi dub, Track 1 = English/Original dub
  // 3. Smooth seeking & fast loading
  let streamApiUrl = `${API_BASE_URL}/api/stream?url=${encodeURIComponent(playableUrl)}&audio=${activeAudio}`;
  if (seekTime && seekTime > 0) {
    streamApiUrl += `&t=${seekTime}`;
  }

  if (videoPlayer.src !== streamApiUrl) {
    videoPlayer.src = streamApiUrl;
  }
  const onFinalStreamReady = () => {
    if (loader) loader.classList.remove('active');
    videoPlayer.play().catch(() => {});
  };
  videoPlayer.addEventListener('loadedmetadata', onFinalStreamReady, { once: true });
  videoPlayer.addEventListener('canplay', onFinalStreamReady, { once: true });
  videoPlayer.addEventListener('playing', onFinalStreamReady, { once: true });
  videoPlayer.play().catch(err => {
    console.log('Autoplay deferred until user taps video controls:', err.message);
    if (loader) loader.classList.remove('active');
  });
}

// Screen orientation handling for video fullscreen
function setVideoOrientationLandscape() {
  const bridge = window.AndroidApp || window.AndroidBridge;
  if (bridge && typeof bridge.enterFullscreen === 'function') {
    bridge.enterFullscreen();
  } else if (bridge && typeof bridge.setLandscape === 'function') {
    bridge.setLandscape();
  }
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('sensor-landscape').catch(() => {
      screen.orientation.lock('landscape').catch(() => {});
    });
  }
}

function setVideoOrientationPortrait() {
  const bridge = window.AndroidApp || window.AndroidBridge;
  if (bridge && typeof bridge.exitFullscreen === 'function') {
    bridge.exitFullscreen();
  } else if (bridge && typeof bridge.setPortrait === 'function') {
    bridge.setPortrait();
  }
  if (screen.orientation && screen.orientation.unlock) {
    try {
      screen.orientation.unlock();
    } catch (e) {}
  }
  restoreSystemBrightness();
}

let playerControlsTimer = null;

function resetPlayerControlsTimer() {
  resetLandscapeControlsTimer();
}

// ============================================================
// MOVIEBOX SIGNATURE LANDSCAPE PLAYER CONTROLLER
// Matches Screenshots 1, 3, 4, 5
// ============================================================
let lsControlsTimer = null;
let isPlayerLocked = false;
let isScrubbingProgress = false;

function formatPlayerTime(seconds) {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function resetLandscapeControlsTimer() {
  const lsUi = document.getElementById('landscapePlayerUI');
  const topHeader = document.getElementById('playerTopHeader');
  const ptBottom = document.getElementById('portraitBottomBar');

  if (lsUi) lsUi.classList.remove('controls-hidden');
  if (topHeader) topHeader.classList.remove('controls-hidden');
  if (ptBottom) ptBottom.classList.remove('controls-hidden');

  if (lsControlsTimer) clearTimeout(lsControlsTimer);
  if (playerControlsTimer) clearTimeout(playerControlsTimer);

  const video = document.getElementById('mainVideoPlayer');
  if (video && !video.paused) {
    // When locked, auto-hide lock indicator quickly after 2.5s; otherwise normal 3.5s
    const delay = isPlayerLocked ? 2500 : 3500;
    lsControlsTimer = setTimeout(() => {
      if (lsUi) lsUi.classList.add('controls-hidden');
      if (topHeader) topHeader.classList.add('controls-hidden');
      if (ptBottom) ptBottom.classList.add('controls-hidden');
    }, delay);
  }
}

function togglePlayerLock() {
  const lsUi = document.getElementById('landscapePlayerUI');
  const lockIconSvg = document.getElementById('lsLockIconSvg');
  const lockText = document.getElementById('lsLockText');
  const lockBtn = document.getElementById('lsLockBtn');
  if (!lsUi) return;

  isPlayerLocked = !isPlayerLocked;
  lsUi.classList.toggle('is-locked', isPlayerLocked);

  if (isPlayerLocked) {
    if (lockIconSvg) {
      lockIconSvg.innerHTML = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>';
    }
    if (lockText) lockText.innerText = 'Tap to Unlock';
    if (lockBtn) lockBtn.classList.add('locked');
    closeLandscapeDrawers();
    showToast('Screen locked');
  } else {
    if (lockIconSvg) {
      lockIconSvg.innerHTML = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path>';
    }
    if (lockText) lockText.innerText = 'Tap to Lock';
    if (lockBtn) lockBtn.classList.remove('locked');
    showToast('Screen unlocked');
  }
  resetLandscapeControlsTimer();
}

function togglePlayPauseVideo() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;
  // If video metadata is still loading (readyState < 2), do not pause! Trigger play.
  if (video.readyState < 2 && !video.paused) {
    video.play().catch(() => {});
    syncPlayPauseIcons();
    return;
  }
  if (video.paused) {
    video.play().catch(() => {});
  } else {
    video.pause();
  }
  syncPlayPauseIcons();
  resetLandscapeControlsTimer();
}

function syncPlayPauseIcons() {
  const video = document.getElementById('mainVideoPlayer');
  const centerIcon = document.getElementById('lsCenterPlayIcon');
  const bottomIcon = document.getElementById('lsBottomPlayIcon');
  const ptIcon = document.getElementById('portraitPlayIcon');
  if (!video) return;

  // If video is attempting to play/buffering, it must show PAUSE icon, NOT play icon!
  const isPaused = video.paused;
  const iconClass = isPaused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
  if (centerIcon) centerIcon.className = iconClass;
  if (bottomIcon) bottomIcon.className = iconClass;
  if (ptIcon) ptIcon.className = iconClass;
}

async function togglePictureInPicture() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (document.pictureInPictureEnabled && video.requestPictureInPicture) {
      await video.requestPictureInPicture();
    } else {
      showToast('Picture-in-Picture not supported on this device');
    }
  } catch (err) {
    console.warn('PiP error:', err);
    showToast('Picture-in-Picture unavailable');
  }
}

function getMediaTotalDurationSeconds() {
  const video = document.getElementById('mainVideoPlayer');
  const duration = (video && isFinite(video.duration) && video.duration > 0) ? video.duration : 0;

  // For offline downloaded videos, the video element's duration is the exact and authoritative length
  if (appState.currentMedia && (appState.currentMedia.isOffline || appState.currentMedia.offlineDownloadId)) {
    if (duration > 0) return duration;
    if (appState.currentMedia.duration && appState.currentMedia.duration > 0) {
      return appState.currentMedia.duration;
    }
  }

  const epDur = appState.currentEpisode?.duration || appState.currentMedia?.duration;
  let parsedSec = 0;

  if (epDur && typeof epDur === 'string') {
    // Only parse actual time strings (e.g., "2h 15m", "45m", "1h 30m"); skip episode count strings like "2 Episodes"
    if (!epDur.toLowerCase().includes('episode')) {
      if (epDur.includes('h') || epDur.includes('m')) {
        const hMatch = epDur.match(/(\d+)\s*h/);
        const mMatch = epDur.match(/(\d+)\s*m/);
        const hrs = hMatch ? parseInt(hMatch[1], 10) : 0;
        const mins = mMatch ? parseInt(mMatch[1], 10) : 0;
        parsedSec = hrs * 3600 + mins * 60;
      } else {
        const num = parseInt(epDur, 10);
        if (num > 0) parsedSec = num * 60;
      }
    }
  }

  // If video element has an active finite duration (> 1s), that is the most accurate duration
  if (duration > 1) {
    return duration;
  }

  if (parsedSec > 0) {
    return parsedSec;
  }

  // If it's a series episode without explicit duration, standard episode is ~45 minutes (2700s)
  if (appState.currentEpisode) {
    return 2700;
  }

  return duration > 0 ? duration : 3600;
}

function updateLandscapeProgress() {
  if (isScrubbingProgress) return;
  if (appState.pendingSeekTime !== null && appState.pendingSeekTime !== undefined) return;

  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;

  const streamOffset = appState.streamSeekOffset || 0;
  const current = (video.currentTime || 0) + streamOffset;
  const duration = getMediaTotalDurationSeconds();

  // Landscape elements
  const curEl = document.getElementById('lsCurrentTime');
  const durEl = document.getElementById('lsTotalDuration');
  const filledEl = document.getElementById('lsProgressFilled');
  const thumbEl = document.getElementById('lsProgressThumb');
  const bufEl = document.getElementById('lsProgressBuffered');

  // Portrait elements (Photo 1 match)
  const ptTimeEl = document.getElementById('portraitTimeDisplay');
  const ptFilledEl = document.getElementById('portraitProgressFilled');
  const ptThumbEl = document.getElementById('portraitProgressThumb');
  const ptBufEl = document.getElementById('portraitProgressBuffered');

  const curFormatted = formatPlayerTime(current);
  const durFormatted = formatPlayerTime(duration);

  if (curEl && curEl.textContent !== curFormatted) curEl.textContent = curFormatted;
  if (durEl && durEl.textContent !== durFormatted) durEl.textContent = durFormatted;
  if (ptTimeEl) {
    const combined = `${curFormatted}/${durFormatted}`;
    if (ptTimeEl.textContent !== combined) ptTimeEl.textContent = combined;
  }

  if (duration > 0) {
    const pct = Math.min(100, Math.max(0, (current / duration) * 100));
    if (filledEl) filledEl.style.width = `${pct}%`;
    if (thumbEl) thumbEl.style.left = `${pct}%`;
    if (ptFilledEl) ptFilledEl.style.width = `${pct}%`;
    if (ptThumbEl) ptThumbEl.style.left = `${pct}%`;

    if (video.buffered && video.buffered.length > 0) {
      try {
        const bufEnd = video.buffered.end(video.buffered.length - 1) + streamOffset;
        const bufPct = Math.min(100, Math.max(0, (bufEnd / duration) * 100));
        if (bufEl) bufEl.style.width = `${bufPct}%`;
        if (ptBufEl) ptBufEl.style.width = `${bufPct}%`;
      } catch (e) {}
    }
  }
}

function isTimeBuffered(video, targetRelTime) {
  if (!video || !video.buffered || video.buffered.length === 0) return false;
  try {
    for (let i = 0; i < video.buffered.length; i++) {
      const start = video.buffered.start(i);
      const end = video.buffered.end(i);
      if (targetRelTime >= start && targetRelTime <= Math.max(start, end - 0.5)) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

let seekDebounceTimer = null;

function seekRelative(offsetSeconds) {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;

  const duration = getMediaTotalDurationSeconds();
  const streamOffset = appState.streamSeekOffset || 0;

  // If user rapidly clicks +10, accumulate seek time from pendingSeekTime
  const baseTime = (appState.pendingSeekTime !== null && appState.pendingSeekTime !== undefined)
    ? appState.pendingSeekTime
    : ((video.currentTime || 0) + streamOffset);

  const target = Math.max(0, Math.min(duration, baseTime + offsetSeconds));
  appState.pendingSeekTime = target;

  // Immediate UI feedback on progress bar and time labels
  const curEl = document.getElementById('lsCurrentTime');
  const filledEl = document.getElementById('lsProgressFilled');
  const thumbEl = document.getElementById('lsProgressThumb');
  const ptTimeEl = document.getElementById('portraitTimeDisplay');
  const ptFilledEl = document.getElementById('portraitProgressFilled');
  const ptThumbEl = document.getElementById('portraitProgressThumb');

  const curFormatted = formatPlayerTime(target);
  const durFormatted = formatPlayerTime(duration);
  if (curEl) curEl.innerText = curFormatted;
  if (ptTimeEl) ptTimeEl.innerText = `${curFormatted}/${durFormatted}`;

  if (duration > 0) {
    const pct = Math.min(100, Math.max(0, (target / duration) * 100));
    if (filledEl) filledEl.style.width = `${pct}%`;
    if (thumbEl) thumbEl.style.left = `${pct}%`;
    if (ptFilledEl) ptFilledEl.style.width = `${pct}%`;
    if (ptThumbEl) ptThumbEl.style.left = `${pct}%`;
  }

  showToast(offsetSeconds > 0 ? '+10s' : '-10s');
  resetLandscapeControlsTimer();

  if (seekDebounceTimer) clearTimeout(seekDebounceTimer);
  seekDebounceTimer = setTimeout(() => {
    const finalTarget = appState.pendingSeekTime !== null ? appState.pendingSeekTime : target;
    (window.seekToAbsoluteTime || seekToAbsoluteTime)(finalTarget);
  }, 120);
}

let _offlineSeekQueue = null;
let _isOfflineSeeking = false;
let _offlineSeekWatchdog = null;

function handleOfflineSeek(video, targetSeconds, wasPlaying) {
  if (!video) return;

  if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
  const loader = document.getElementById('videoLoader');
  if (loader) loader.classList.remove('active');

  // Coalesce rapid seeks: If already seeking on hardware decoder, store latest target and return
  if (video.seeking || _isOfflineSeeking) {
    _offlineSeekQueue = { targetSeconds, wasPlaying };
    return;
  }

  _isOfflineSeeking = true;
  _offlineSeekQueue = null;

  if (_offlineSeekWatchdog) clearTimeout(_offlineSeekWatchdog);

  const totalDur = (video.duration && isFinite(video.duration) && video.duration > 0)
    ? video.duration
    : ((typeof getMediaTotalDurationSeconds === 'function') ? getMediaTotalDurationSeconds() : 3600);
  const safeTarget = Math.max(0, Math.min(totalDur > 1 ? totalDur - 0.5 : totalDur, targetSeconds));

  let settled = false;
  const finishSeek = () => {
    if (settled) return;
    settled = true;
    _isOfflineSeeking = false;
    if (_offlineSeekWatchdog) clearTimeout(_offlineSeekWatchdog);

    if (loader) loader.classList.remove('active');
    if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
    if (typeof updateLandscapeProgress === 'function') updateLandscapeProgress();
    if (typeof syncPlayPauseIcons === 'function') syncPlayPauseIcons();

    // Check if user scrubbed to another position while this seek was in flight
    if (_offlineSeekQueue !== null) {
      const queued = _offlineSeekQueue;
      _offlineSeekQueue = null;
      handleOfflineSeek(video, queued.targetSeconds, queued.wasPlaying);
      return;
    }

    if (wasPlaying) {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  };

  video.addEventListener('seeked', finishSeek, { once: true });
  video.addEventListener('canplay', finishSeek, { once: true });

  // Safety timeout in case seeked event was dropped by Android WebView (350ms)
  _offlineSeekWatchdog = setTimeout(() => {
    if (!settled) {
      if (video.seeking) {
        try {
          const nudge = Math.min(totalDur > 1 ? totalDur - 0.2 : totalDur, safeTarget + 0.05);
          video.currentTime = nudge;
        } catch(e) {}
      }
      finishSeek();
    }
  }, 350);

  // Perform seek: use fastSeek for instant keyframe jump if supported, fallback to currentTime
  try {
    if (typeof video.fastSeek === 'function') {
      video.fastSeek(safeTarget);
    } else {
      video.currentTime = safeTarget;
    }
  } catch (e) {
    console.warn('Offline fastSeek error, falling back to currentTime:', e);
    try {
      video.currentTime = safeTarget;
    } catch (e2) {}
    finishSeek();
  }
}
window.handleOfflineSeek = handleOfflineSeek;

function isPositionBuffered(video, targetSec) {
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
}
window.isPositionBuffered = isPositionBuffered;

function seekToAbsoluteTime(targetSeconds) {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;

  const duration = getMediaTotalDurationSeconds();
  const safeTarget = Math.max(0, Math.min(duration, Math.floor(targetSeconds)));

  // Immediate UI feedback on progress bar and time labels
  const curEl = document.getElementById('lsCurrentTime');
  const durEl = document.getElementById('lsTotalDuration');
  const filledEl = document.getElementById('lsProgressFilled');
  const thumbEl = document.getElementById('lsProgressThumb');
  const ptTimeEl = document.getElementById('portraitTimeDisplay');
  const ptFilledEl = document.getElementById('portraitProgressFilled');
  const ptThumbEl = document.getElementById('portraitProgressThumb');

  const curFormatted = formatPlayerTime(safeTarget);
  const durFormatted = formatPlayerTime(duration);
  if (curEl && curEl.textContent !== curFormatted) curEl.textContent = curFormatted;
  if (durEl && durEl.textContent !== durFormatted) durEl.textContent = durFormatted;
  if (ptTimeEl) {
    const combined = `${curFormatted}/${durFormatted}`;
    if (ptTimeEl.textContent !== combined) ptTimeEl.textContent = combined;
  }

  if (duration > 0) {
    const pct = Math.min(100, Math.max(0, (safeTarget / duration) * 100));
    if (filledEl) filledEl.style.width = `${pct}%`;
    if (thumbEl) thumbEl.style.left = `${pct}%`;
    if (ptFilledEl) ptFilledEl.style.width = `${pct}%`;
    if (ptThumbEl) ptThumbEl.style.left = `${pct}%`;
  }

  // Dismiss gesture seek HUD immediately
  hideSeekGestureHud();

  // If already at or very close to target (< 0.25s), simply resume playback
  if (Math.abs((video.currentTime || 0) - safeTarget) < 0.25) {
    video.play().catch(() => {});
    return;
  }

  // Clear any existing seek timers
  if (window.seekLoaderDebounceTimer) clearTimeout(window.seekLoaderDebounceTimer);
  if (window.seekSafetyTimeout) clearTimeout(window.seekSafetyTimeout);
  if (window.seekStallRecoveryTimeout) clearTimeout(window.seekStallRecoveryTimeout);
  if (window.seekFallbackTimeout) clearTimeout(window.seekFallbackTimeout);

  const loader = document.getElementById('videoLoader');

  // SPECIAL OFFLINE VIDEO SEEKING LOGIC:
  // For downloaded offline videos, there is zero network latency. Never show loader spinner and seek smoothly.
  const isOffline = !!(
    (appState.currentMedia && (appState.currentMedia.isOffline || appState.currentMedia.offlineDownloadId)) ||
    (video.src && video.src.startsWith('blob:')) ||
    (video.currentSrc && video.currentSrc.startsWith('blob:'))
  );

  if (isOffline) {
    if (loader) loader.classList.remove('active');
    if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
    appState.pendingSeekTime = null;

    handleOfflineSeek(video, safeTarget, !video.paused);
    return;
  }

  // Zero-Latency Buffered Seek Check: If target position is already in memory/buffer, NEVER show loader
  const isBuffered = typeof isPositionBuffered === 'function' ? isPositionBuffered(video, safeTarget) : false;
  if (isBuffered) {
    video._isSeekingBuffered = true;
    if (loader) loader.classList.remove('active');
    if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
  } else {
    // Show subtle loader spinner ONLY if network fetch takes longer than 800ms
    window.seekLoaderDebounceTimer = setTimeout(() => {
      if ((video.seeking || video.readyState < 3) && !(typeof isPositionBuffered === 'function' && isPositionBuffered(video, video.currentTime))) {
        if (loader) {
          loader.classList.add('active');
          const loaderText = loader.querySelector('.loader-text');
          if (loaderText) loaderText.innerText = 'Loading...';
        }
      }
    }, 800);
  }

  appState.streamSeekOffset = 0;
  appState.pendingSeekTime = safeTarget;

  // Direct native seek via currentTime (uses HTTP 206 Partial Content byte ranges without reloading video.src)
  let seekSettled = false;
  const finishSeek = () => {
    if (seekSettled) return;
    seekSettled = true;
    if (window.seekLoaderDebounceTimer) clearTimeout(window.seekLoaderDebounceTimer);
    if (window.seekSafetyTimeout) clearTimeout(window.seekSafetyTimeout);
    if (loader) loader.classList.remove('active');
    appState.pendingSeekTime = null;
    updateLandscapeProgress();
    syncPlayPauseIcons();
    video.play().catch(() => {});
  };

  video.addEventListener('seeked', finishSeek, { once: true });
  video.addEventListener('canplay', finishSeek, { once: true });
  video.addEventListener('playing', finishSeek, { once: true });

  // 6-second safety watchdog: unfreezes and resumes playback if seek event was swallowed by WebView
  window.seekSafetyTimeout = setTimeout(() => {
    finishSeek();
  }, 6000);

  // Apply seek to video element directly via currentTime without tearing down decoder or pausing network
  try {
    video.currentTime = safeTarget;
    // Resume immediately without decoder stall
    video.play().catch(() => {});
  } catch (err) {
    console.warn('Direct seek error:', err);
    finishSeek();
  }
}
window.seekToAbsoluteTime = seekToAbsoluteTime;

function setupLandscapeProgressScrubbing() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;

  const bindScrubber = (wrapperId) => {
    const wrapper = document.getElementById(wrapperId);
    if (!wrapper) return;

    let lastScrubPos = 0;
    let lastSeekCommitTime = 0;

    const handleScrub = (clientX) => {
      const rect = wrapper.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      lastScrubPos = pos;
      const duration = getMediaTotalDurationSeconds();
      if (duration > 0) {
        const targetTime = Math.floor(pos * duration);
        const percent = pos * 100;

        // Synchronize both landscape and portrait progress bar elements in real time
        const filledEl = document.getElementById('lsProgressFilled');
        const thumbEl = document.getElementById('lsProgressThumb');
        const ptFilledEl = document.getElementById('portraitProgressFilled');
        const ptThumbEl = document.getElementById('portraitProgressThumb');
        if (filledEl) filledEl.style.width = `${percent}%`;
        if (thumbEl) thumbEl.style.left = `${percent}%`;
        if (ptFilledEl) ptFilledEl.style.width = `${percent}%`;
        if (ptThumbEl) ptThumbEl.style.left = `${percent}%`;

        const curFormatted = formatPlayerTime(targetTime);
        const durFormatted = formatPlayerTime(duration);
        const curEl = document.getElementById('lsCurrentTime');
        const ptTimeEl = document.getElementById('portraitTimeDisplay');
        if (curEl) curEl.innerText = curFormatted;
        if (ptTimeEl) ptTimeEl.innerText = `${curFormatted}/${durFormatted}`;
      }
    };

    const commitSeek = (clientX) => {
      if (!isScrubbingProgress) return;
      isScrubbingProgress = false;
      const now = Date.now();
      if (now - lastSeekCommitTime < 200) return; // Prevent double-execution from pointerup + touchend
      lastSeekCommitTime = now;

      let finalPos = lastScrubPos;
      if (clientX && clientX > 0) {
        const rect = wrapper.getBoundingClientRect();
        if (rect && rect.width > 0) {
          finalPos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        }
      }
      const duration = getMediaTotalDurationSeconds();
      const targetTime = Math.floor(finalPos * duration);
      (window.seekToAbsoluteTime || seekToAbsoluteTime)(targetTime);
      resetLandscapeControlsTimer();
    };

    wrapper.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      isScrubbingProgress = true;
      try { wrapper.setPointerCapture(e.pointerId); } catch (err) {}
      handleScrub(e.clientX);
      resetLandscapeControlsTimer();
    });

    wrapper.addEventListener('pointermove', (e) => {
      if (isScrubbingProgress) {
        e.stopPropagation();
        handleScrub(e.clientX);
        resetLandscapeControlsTimer();
      }
    });

    const onPointerUp = (e) => {
      if (isScrubbingProgress) {
        e.stopPropagation();
        try { wrapper.releasePointerCapture(e.pointerId); } catch (err) {}
        commitSeek(e.clientX);
      }
    };

    wrapper.addEventListener('pointerup', onPointerUp);
    wrapper.addEventListener('pointercancel', onPointerUp);

    // Bulletproof touch listeners for mobile
    wrapper.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) {
        e.preventDefault();
        e.stopPropagation();
        isScrubbingProgress = true;
        handleScrub(e.touches[0].clientX);
        resetLandscapeControlsTimer();
      }
    }, { passive: false });

    wrapper.addEventListener('touchmove', (e) => {
      if (isScrubbingProgress && e.touches && e.touches[0]) {
        e.preventDefault();
        e.stopPropagation();
        handleScrub(e.touches[0].clientX);
        resetLandscapeControlsTimer();
      }
    }, { passive: false });

    wrapper.addEventListener('touchend', (e) => {
      if (isScrubbingProgress) {
        e.preventDefault();
        e.stopPropagation();
        const clientX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : 0;
        commitSeek(clientX);
      }
    }, { passive: false });
  };

  bindScrubber('lsProgressWrapper');
  bindScrubber('portraitProgressWrapper');
}

let _lastFitToggleTime = 0;
function toggleLandscapeFitFill(e) {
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
    showToast('Aspect Ratio: Fill (Zoom to Screen)');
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
    showToast('Aspect Ratio: Fit (Original Centered)');
  }
  resetLandscapeControlsTimer();
}

function toggleLandscapeDrawer(drawerName) {
  const drawers = {
    quality: document.getElementById('lsQualityDrawer'),
    speed: document.getElementById('lsSpeedDrawer'),
    language: document.getElementById('lsLanguageDrawer'),
    setting: document.getElementById('lsSettingDrawer')
  };

  const target = drawers[drawerName];
  if (!target) return;

  const willOpen = !target.classList.contains('open');
  closeLandscapeDrawers();

  if (willOpen) {
    target.classList.add('open');
    const lsUi = document.getElementById('landscapePlayerUI');
    if (lsUi) {
      lsUi.classList.add('has-drawer-open');
    }
    const container = document.getElementById('videoContainer');
    if (container) {
      container.classList.add('has-drawer-open');
    }
    const hud = document.getElementById('playerGestureHud');
    if (hud) hud.classList.remove('visible');
    const seekHud = document.getElementById('playerSeekHud');
    if (seekHud) {
      seekHud.classList.remove('visible');
      seekHud.style.display = 'none';
    }
    if (lsControlsTimer) clearTimeout(lsControlsTimer);
    if (playerControlsTimer) clearTimeout(playerControlsTimer);
  } else {
    resetLandscapeControlsTimer();
  }
}

function closeLandscapeDrawers() {
  document.querySelectorAll('.ls-side-drawer').forEach(d => d.classList.remove('open'));
  const lsUi = document.getElementById('landscapePlayerUI');
  if (lsUi) {
    lsUi.classList.remove('has-drawer-open');
  }
  const container = document.getElementById('videoContainer');
  if (container) {
    container.classList.remove('has-drawer-open');
  }
  const topHeader = document.getElementById('playerTopHeader');
  if (topHeader) {
    topHeader.classList.remove('has-drawer-open');
  }
}

function setLandscapeSpeed(rate) {
  const video = document.getElementById('mainVideoPlayer');
  const label = document.getElementById('lsSpeedLabel');
  if (!video) return;

  video.playbackRate = rate;
  if (label) label.innerText = `${rate}x`;

  document.querySelectorAll('.ls-speed-option').forEach(btn => {
    btn.classList.toggle('active', parseFloat(btn.dataset.speed) === rate);
  });

  showToast(`Speed: ${rate}x`);
  closeLandscapeDrawers();
  resetLandscapeControlsTimer();
}

function selectLandscapeAudio(trackName) {
  switchAudioTrack(trackName);
  closeLandscapeDrawers();
  resetLandscapeControlsTimer();
}

function setLandscapeQuality(quality) {
  const badge = document.getElementById('lsQualityBadge');
  if (badge) {
    badge.innerText = quality.toUpperCase();
  }
  document.querySelectorAll('#lsQualityOptionsList .ls-speed-option').forEach(btn => {
    const qData = (btn.dataset.quality || '').toLowerCase();
    const btnText = btn.innerText.toLowerCase();
    const isAct = qData === quality.toLowerCase() || btnText.includes(quality.toLowerCase());
    btn.classList.toggle('active', isAct);
    let checkIcon = btn.querySelector('.fa-check');
    if (isAct && !checkIcon) {
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-check';
      icon.style.cssText = 'color: #00d26a; font-size: 13px;';
      btn.appendChild(icon);
    } else if (!isAct && checkIcon) {
      checkIcon.remove();
    }
  });

  showToast(`Quality: ${quality.toUpperCase()}`);
  closeLandscapeDrawers();
  resetLandscapeControlsTimer();
}

function getQualityBadgeStyle(qualityStr) {
  const qStr = String(qualityStr || '').toUpperCase();
  const qNum = parseInt(qStr, 10) || 480;

  if (qNum >= 1080 || qStr.includes('1080') || qStr.includes('FHD') || qStr.includes('4K')) {
    return {
      pixel: '1080P',
      label: '1080P FHD',
      color: '#00f2fe',
      bg: 'rgba(0, 242, 254, 0.16)',
      border: '1px solid rgba(0, 242, 254, 0.5)',
      glow: '0 0 10px rgba(0, 242, 254, 0.25)'
    };
  } else if (qNum >= 720 || qStr.includes('720') || qStr.includes('HD')) {
    return {
      pixel: '720P',
      label: '720P HD',
      color: '#00d26a',
      bg: 'rgba(0, 210, 106, 0.16)',
      border: '1px solid rgba(0, 210, 106, 0.5)',
      glow: '0 0 10px rgba(0, 210, 106, 0.25)'
    };
  } else if (qNum >= 480 || qStr.includes('480') || qStr.includes('SD')) {
    return {
      pixel: '480P',
      label: '480P SD',
      color: '#fbbf24',
      bg: 'rgba(251, 191, 36, 0.16)',
      border: '1px solid rgba(251, 191, 36, 0.5)',
      glow: '0 0 10px rgba(251, 191, 36, 0.25)'
    };
  } else {
    return {
      pixel: '360P',
      label: '360P',
      color: '#fb923c',
      bg: 'rgba(251, 146, 60, 0.16)',
      border: '1px solid rgba(251, 146, 60, 0.5)',
      glow: '0 0 10px rgba(251, 146, 60, 0.25)'
    };
  }
}
window.getQualityBadgeStyle = getQualityBadgeStyle;

function updateQualityDisplay(quality) {
  const targetQ = (quality || appState.currentQuality || '480p').toLowerCase();
  const qNum = parseInt(targetQ, 10) || 480;
  appState.currentQuality = `${qNum}p`;
  const qStyle = getQualityBadgeStyle(appState.currentQuality);

  // 1. Update portrait dropdown button text & color
  const currentText = document.getElementById('currentQualityText');
  if (currentText) {
    currentText.innerText = `${qNum}p`;
    if (qStyle) currentText.style.color = qStyle.color;
  }

  // 2. Update Landscape quality badge & dynamic pixel color
  const lsBadge = document.getElementById('lsQualityBadge');
  if (lsBadge) {
    lsBadge.innerText = qStyle.pixel;
    lsBadge.style.setProperty('color', qStyle.color, 'important');
    lsBadge.style.setProperty('background', qStyle.bg, 'important');
    lsBadge.style.setProperty('border', qStyle.border, 'important');
    lsBadge.style.setProperty('box-shadow', qStyle.glow, 'important');
    lsBadge.style.setProperty('font-weight', '800', 'important');
  }

  // 3. Update Landscape drawer options (lsQualityOptionsList)
  const lsList = document.getElementById('lsQualityOptionsList');
  if (lsList) {
    const buttons = lsList.querySelectorAll('.ls-speed-option');
    buttons.forEach(btn => {
      const bq = (btn.dataset.quality || btn.innerText || '').toLowerCase();
      const isActive = bq.includes(String(qNum));
      btn.classList.toggle('active', isActive);
      const icon = btn.querySelector('.fa-check');
      if (isActive && !icon) {
        btn.insertAdjacentHTML('beforeend', `<i class="fa-solid fa-check" style="color: ${qStyle.color}; font-size: 13px; margin-left: 8px;"></i>`);
      } else if (!isActive && icon) {
        icon.remove();
      }
    });
  }

  // 4. Update Portrait modal selection (qualityOptionsList)
  const portList = document.getElementById('qualityOptionsList');
  if (portList) {
    const buttons = portList.querySelectorAll('.sheet-option-btn');
    buttons.forEach(btn => {
      const bq = (btn.dataset.q || btn.innerText || '').toLowerCase();
      const isSelected = bq.includes(String(qNum));
      btn.classList.toggle('selected', isSelected);
      const checkIcon = btn.querySelector('.fa-check');
      if (isSelected && !checkIcon) {
        btn.insertAdjacentHTML('beforeend', '<i class="fa-solid fa-check" style="color: #00d26a; margin-left: auto;"></i>');
      } else if (!isSelected && checkIcon) {
        checkIcon.remove();
      }
    });
  }
}

function updateQualityPillsForMedia(media) {
  if (typeof renderDynamicQualityButtons === 'function' && Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0) {
    renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality || '480p');
    return;
  }
  const qualityList = document.getElementById('lsQualityOptionsList');
  if (qualityList) {
    qualityList.innerHTML = `
      <button class="ls-speed-option active" data-quality="480p" onclick="setLandscapeQuality('480p')">
        <span>480P SD</span>
      </button>
      <button class="ls-speed-option" data-quality="auto" onclick="setLandscapeQuality('Auto')">
        <span>Auto</span>
      </button>
    `;
  }
  updateQualityDisplay(appState.currentQuality || '480p');
}

// ============================================================
// REAL-TIME SUBTITLE ENGINE (SubSource, English & Bangla, MX-Player Sync & Style Customizer)
// ============================================================

const subtitleState = {
  enabled: false,
  currentTrackId: 'off',
  availableTracks: [],
  cues: [],
  syncOffset: 0.0, // in seconds, positive = delay, negative = advance
  fontSize: 18,
  textColor: '#ffffff',
  borderColor: '#000000',
  bgEnabled: false,
  bgStyle: 'transparent',
  bgColor: 'rgba(0, 0, 0, 0.7)',
  position: 'bottom', // 'bottom', 'center', 'top'
  verticalOffset: 68, // px from bottom
  activeSubId: null,
  onlineSubtitles: null,
  _loadToken: null,
  _trackToken: null
};
window.subtitleState = subtitleState;

// Restore saved settings from localStorage
function restoreSubtitleSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
    if (saved.fontSize) subtitleState.fontSize = saved.fontSize;
    if (saved.textColor) subtitleState.textColor = saved.textColor;
    if (saved.borderColor !== undefined) subtitleState.borderColor = saved.borderColor;
    if (saved.bgEnabled !== undefined) subtitleState.bgEnabled = !!saved.bgEnabled;
    if (saved.bgStyle) subtitleState.bgStyle = saved.bgStyle;
    if (saved.bgColor) subtitleState.bgColor = saved.bgColor;
    if (saved.syncOffset !== undefined) subtitleState.syncOffset = saved.syncOffset;
    if (saved.position) subtitleState.position = saved.position;
    if (saved.verticalOffset !== undefined) subtitleState.verticalOffset = saved.verticalOffset;
    applySubtitlePosition();
    updatePositionUI();
  } catch (e) {}
}

// Save settings to localStorage
function saveSubtitleSettings() {
  try {
    localStorage.setItem('fobs_subtitle_settings', JSON.stringify({
      fontSize: subtitleState.fontSize,
      textColor: subtitleState.textColor,
      borderColor: subtitleState.borderColor,
      bgEnabled: subtitleState.bgEnabled,
      bgStyle: subtitleState.bgStyle,
      bgColor: subtitleState.bgColor,
      syncOffset: subtitleState.syncOffset,
      position: subtitleState.position,
      verticalOffset: subtitleState.verticalOffset
    }));
  } catch (e) {}
}

// Universal Subtitle Buffer Decoder (UTF-8, UTF-8 BOM, UTF-16 LE, UTF-16 BE, Windows-1252)
function decodeSubtitleBuffer(buffer) {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  // 1. UTF-16 LE BOM (FF FE)
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    try { return new TextDecoder('utf-16le').decode(buffer); } catch (e) {}
  }
  // 2. UTF-16 BE BOM (FE FF)
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    try { return new TextDecoder('utf-16be').decode(buffer); } catch (e) {}
  }
  // 3. UTF-8 BOM (EF BB BF)
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    try { return new TextDecoder('utf-8').decode(buffer.slice(3)); } catch (e) {}
  }
  // 4. Check for UTF-16 LE without BOM (abundant null bytes in odd positions)
  let zeroCount = 0;
  for (let i = 1; i < Math.min(bytes.length, 100); i += 2) {
    if (bytes[i] === 0x00) zeroCount++;
  }
  if (zeroCount > 10) {
    try { return new TextDecoder('utf-16le').decode(buffer); } catch (e) {}
  }
  // 5. Standard UTF-8
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (_) {
    // 6. Fallback to Windows-1252 / ISO-8859-1
    try {
      return new TextDecoder('windows-1252').decode(buffer);
    } catch (__) {
      return new TextDecoder().decode(buffer);
    }
  }
}

// Client-side SRT and WebVTT Parser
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

      // If last line is a pure index number for next cue, pop it
      if (textLines.length > 1 && /^\d+$/.test(textLines[textLines.length - 1])) {
        textLines.pop();
      }

      const text = textLines.join('\n')
        .replace(/<[^>]+>/g, '') // remove HTML tags
        .replace(/\{[^\}]+\}/g, '') // remove ASS tags
        .replace(/&rlm;|&lrm;|&nbsp;/gi, ' ')
        .trim();

      if (text && startTime !== null && endTime !== null && endTime > startTime) {
        cues.push({ startTime, endTime, text });
      }
      continue;
    }
    i++;
  }
  return cues;
}

// Manual .SRT / .VTT Local File Upload Handler
function triggerManualSrtUpload() {
  let input = document.getElementById('customSrtFileInput');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'customSrtFileInput';
    input.style.display = 'none';
    input.onchange = handleManualSrtUpload;
    document.body.appendChild(input);
  }
  // Crucial: accept="*/*" allows Android system file picker to select .srt files without greying out!
  input.setAttribute('accept', '*/*');
  input.value = ''; // Reset so the user can re-upload or select same file
  input.click();
}
window.triggerManualSrtUpload = triggerManualSrtUpload;

function handleManualSrtUpload(event) {
  const file = event.target?.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const buffer = e.target.result;
      const rawText = decodeSubtitleBuffer(buffer);
      const cues = parseSubtitleTextToCues(rawText);

      if (!cues || cues.length === 0) {
        showToast('⚠️ No valid timestamps found in this file. Please ensure it is a valid .srt or .vtt file.');
        return;
      }

      // Format clean file label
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

      // Filter out previous custom tracks and insert at the top
      subtitleState.availableTracks = [
        customTrack,
        ...subtitleState.availableTracks.filter(t => !t.isCustom)
      ];

      // Automatically select and activate this custom track
      selectSubtitleTrack(customTrack.id);

      showToast(`✅ Subtitle Active: "${cleanName}" (${cues.length} lines)`);
    } catch (err) {
      console.error('Manual SRT read error:', err);
      showToast('⚠️ Failed to parse subtitle file. Please try another .srt file.');
    }
  };

  reader.onerror = function() {
    showToast('⚠️ Error reading selected file from device storage.');
  };

  // Read as ArrayBuffer for multi-encoding auto-detection (UTF-8, UTF-16 LE, ANSI)
  reader.readAsArrayBuffer(file);
}
window.handleManualSrtUpload = handleManualSrtUpload;

// Setup Subtitles when a Media is opened
async function setupSubtitlesForMedia(media) {
  if (!media) return;
  restoreSubtitleSettings();

  const subToggle = document.getElementById('lsSubtitleToggle');
  const subBtnLabel = document.getElementById('playerSubtitleBtnLabel');
  const subIcon = document.getElementById('actionSubIcon');

  subtitleState.cues = [];
  subtitleState.currentTrackId = 'off';
  subtitleState.enabled = false;
  hideSubtitleOverlay();

  // If Live TV, completely disable and hide subtitles and auto-sync!
  const subActionBtn = document.getElementById('btnActionSubtitles') || subBtnLabel?.closest('button') || document.getElementById('actionSubBtn');
  const lsSubBtn = document.getElementById('lsSubtitleBtn');
  const autoSyncBtn = document.getElementById('btnSubAutoSync');
  if (media.type === 'liveTv') {
    document.body.classList.add('is-livetv');
    subtitleState.availableTracks = [];
    subtitleState.cues = [];
    if (subActionBtn) subActionBtn.style.setProperty('display', 'none', 'important');
    if (lsSubBtn) lsSubBtn.style.setProperty('display', 'none', 'important');
    if (autoSyncBtn) autoSyncBtn.style.setProperty('display', 'none', 'important');
    return;
  } else {
    document.body.classList.remove('is-livetv');
    if (subActionBtn) subActionBtn.style.removeProperty('display');
    if (lsSubBtn) lsSubBtn.style.removeProperty('display');
    if (autoSyncBtn) autoSyncBtn.style.removeProperty('display');
  }

  // Reset landscape sub-views to tracks list
  showLandscapeSubView('tracks');

  if (subToggle) {
    subToggle.checked = false;
    subToggle.onchange = () => {
      if (subToggle.checked) {
        const track = subtitleState.availableTracks.find(t => t.langCode === 'bn') || subtitleState.availableTracks.find(t => t.langCode === 'en') || subtitleState.availableTracks[0];
        if (track) selectSubtitleTrack(track.id);
      } else {
        selectSubtitleTrack('off');
      }
    };
  }

  if (subBtnLabel) subBtnLabel.innerText = 'Subtitles';
  if (subIcon) subIcon.style.color = '';

  const cleanTitle = (media.title || '')
    .replace(/\[.*?\]|\(.*?\)/g, '')
    .replace(/\b(s\d+\s*-\s*s\d+|s\d+-s\d+|season\s*\d+|part\s*\d+|s\d+)\b/gi, '')
    .replace(/[\-\–\—\:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const isSeries = media.type === 'series' || media.isSeries || (media.seasons && media.seasons.length > 0) || (media.totalEpisodes > 1);
  const season = isSeries ? (appState.currentSeason || 1) : 0;

  const currentEp = appState.currentEpisode;
  const rawEpNum = currentEp ? (currentEp.episode ?? currentEp.episodeNumber ?? currentEp.number ?? (appState.currentEpisodeIndex !== undefined ? appState.currentEpisodeIndex + 1 : 1)) : 1;
  const parsedEp = parseInt(String(rawEpNum).replace(/^ep\s*/i, ''), 10);
  const ep = isSeries ? (!isNaN(parsedEp) && parsedEp > 0 ? parsedEp : 1) : 0;

  const loadToken = `${media.id || ''}_s${season}_e${ep}_${Date.now()}`;
  subtitleState._loadToken = loadToken;

  // Instant Priority: 100 Days of Deception (16 Episodes Verified Bengali Subtitles)
  const is100Days = media.id === 'mb-s-5844444070034161864' || (cleanTitle || '').toLowerCase().includes('100 days of deception') || (cleanTitle || '').toLowerCase().includes('প্রতারণার ১০০ দিন');
  if (is100Days) {
    const epNum = Math.max(1, ep);
    const fobsSpecialTrack = {
      id: `local_bn_100_days_s1_ep${epNum}_bn`,
      language: 'Bangla (বাংলা - Official)',
      langCode: 'bn',
      source: 'FOBS Official Verified',
      url: `/subtitles/100_days_of_deception_s1_ep${epNum}_bn.vtt`,
      format: 'vtt',
      isFobsSpecial: true
    };
    const enTrack = {
      id: `local_en_100_days_s1_ep${epNum}_en`,
      language: 'English',
      langCode: 'en',
      source: 'Official / ESub',
      url: `/subtitles/100_days_of_deception_s1_ep${epNum}_en.vtt`,
      format: 'vtt'
    };

    subtitleState.availableTracks = [fobsSpecialTrack, enTrack];
    renderSubtitleLists();
    selectSubtitleTrack(fobsSpecialTrack.id);
    return;
  }

  // Instant Priority: The Remarried Empress uses FOBS Special Subtitle (Bangla) + Official ESub
  const isRemarriedEmpress = (cleanTitle || '').toLowerCase().includes('remarried empress');
  if (isRemarriedEmpress) {
    const epNum = Math.max(1, ep);
    const fobsSpecialTrack = {
      id: `fobs_special_sub_remarried_ep${epNum}`,
      language: 'FOBS Team Special Sub (বাংলা)',
      langCode: 'bn',
      source: 'FOBS Team Special',
      url: `/subtitles/the_remarried_empress_s1_ep${epNum}_fobs.vtt`,
      format: 'vtt',
      isFobsSpecial: true
    };
    const enTrack = {
      id: `local_en_the_remarried_empress_s1_ep${epNum}_en`,
      language: 'English',
      langCode: 'en',
      source: 'Official / ESub',
      url: `/subtitles/the_remarried_empress_s1_ep${epNum}_en.vtt`,
      format: 'vtt'
    };

    subtitleState.availableTracks = [fobsSpecialTrack, enTrack];
    renderSubtitleLists();
    selectSubtitleTrack(fobsSpecialTrack.id);
    return;
  }

  const tracks = [];

  // 1. Direct embedded captions from active Episode / Media (Instant & 100% Reliable)
  // For series, never use whole-media captions as they belong to Episode 1 or whole show
  const directCaps = isSeries
    ? (currentEp?.captions || currentEp?.subtitles || [])
    : (media.captions || media.subtitles || currentEp?.captions || []);
  if (Array.isArray(directCaps) && directCaps.length > 0) {
    directCaps.forEach((c, idx) => {
      const langLower = (c.label || c.srclang || c.language || '').toLowerCase();
      const isEn = langLower.includes('en') || langLower.includes('eng') || langLower.includes('english');
      const isBn = langLower.includes('bn') || langLower.includes('bangla') || langLower.includes('bengali');
      const isHi = langLower.includes('hi') || langLower.includes('hin') || langLower.includes('hindi');

      // Allow English, Bangla, and Hindi subtitles from MovieBox!
      if (!isEn && !isBn && !isHi) return;

      const isAi = !!c.isAi || (c.label && c.label.includes('AI'));
      const displayName = isBn ? (isAi ? 'Bangla (বাংলা - AI)' : 'Bangla (বাংলা)') : (isHi ? 'Hindi (हिन्दी)' : 'English');
      const code = isBn ? (isAi ? 'bn_ai' : 'bn') : (isHi ? 'hi' : 'en');
      const trackId = c.id || `ep_cap_${code}_${idx}`;

      if (!tracks.some(t => t.id === trackId)) {
        tracks.push({
          id: trackId,
          language: displayName,
          langCode: isBn ? 'bn' : code,
          source: isAi ? 'AI Subtitles' : 'FOBS TV / SubSource',
          url: c.src || c.url,
          format: (c.src || c.url || '').includes('.srt') ? 'srt' : 'vtt'
        });
      }
    });
  }

  // 2. Fetch from SubSource API via Backend
  try {
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[s|m]-/, '');
    const detailPath = media.detailPath || media.mbDetailPath || appState.currentMedia?.detailPath || '';
    const res = await fetch(`${API_BASE_URL}/api/subtitles?itemId=${encodeURIComponent(media.id || '')}&title=${encodeURIComponent(cleanTitle)}&year=${media.year || ''}&subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(detailPath)}&season=${season}&episode=${ep}&type=${isSeries ? 'series' : 'movie'}`);
    if (subtitleState._loadToken !== loadToken) return;
    const data = await res.json();
    if (subtitleState._loadToken !== loadToken) return;
    if (data && data.success && Array.isArray(data.subtitles)) {
      data.subtitles.forEach(sub => {
        // Allow English, Bangla, and Admin Custom Uploaded Subtitles
        if (!sub.isCustom && sub.langCode !== 'en' && sub.langCode !== 'bn') return;
        if (!tracks.some(t => t.id === sub.id || t.url === sub.url)) {
          tracks.push(sub);
        }
      });
    }
  } catch (err) {
    console.warn('Subtitles API fetch failed, using direct tracks:', err);
  }

  // 3. Ensure English & Bangla exist
  if (isRemarriedEmpress) {
    // Strictly for The Remarried Empress:
    // Remove all AI and SubSource subtitles; keep ONLY English and add FOBS Special Subtitle!
    const enTrack = tracks.find(t => t.langCode === 'en' && !t.isAi && !t.language?.toLowerCase().includes('ai')) || {
      id: `local_en_the_remarried_empress_s1_ep${ep}_en`,
      language: 'English',
      langCode: 'en',
      source: 'Official / ESub',
      url: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
      format: 'vtt'
    };

    const fobsSpecialTrack = {
      id: `fobs_special_sub_remarried_ep${ep}`,
      language: 'FOBS Team Special Sub (বাংলা)',
      langCode: 'bn',
      source: 'FOBS Team Special',
      url: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
      format: 'vtt',
      isFobsSpecial: true
    };

    tracks.length = 0;
    tracks.push(fobsSpecialTrack);
    tracks.push(enTrack);

    subtitleState.availableTracks = tracks;
    renderSubtitleLists();
    selectSubtitleTrack(fobsSpecialTrack.id);
    return;
  }

  const hasEn = tracks.some(t => t.langCode === 'en');
  const hasBn = tracks.some(t => t.langCode === 'bn');

  const validEnTrack = tracks.find(t => t.langCode === 'en' && (t.url || t.downloadUrl) && !t.url?.includes('/generate'));

  if (!hasBn && validEnTrack) {
    const enUrl = validEnTrack.url || validEnTrack.downloadUrl;
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[s|m]-/, '');
    const detailPath = media.detailPath || media.mbDetailPath || '';
    tracks.push({
      id: 'sub_bn_ai',
      language: 'Bangla (বাংলা - AI)',
      langCode: 'bn',
      source: 'FOBS AI Translate',
      url: `/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanTitle)}&season=${season}&episode=${ep}&subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(detailPath)}`,
      format: 'vtt',
      isAi: true
    });
  }

  if (!hasEn) {
    tracks.unshift({
      id: 'sub_en_default',
      language: 'English',
      langCode: 'en',
      source: 'SubSource (Auto)',
      url: `/api/subtitles/generate?title=${encodeURIComponent(cleanTitle)}&lang=en`
    });
  }

  subtitleState.availableTracks = tracks;
  renderSubtitleLists();

  // Automatic Bangla Subtitle Priority:
  // 1. Human Bangla subtitle from SubSource / OpenSubtitles / Local Verified ALWAYS plays by default!
  // 2. If no Human Bangla subtitle exists, Auto AI Bangla subtitle is automatically added & played by default!
  const isHumanSub = (t) => !t.isAi && !t.language?.toLowerCase().includes('ai') && !t.source?.toLowerCase().includes('ai');
  const isAiSub = (t) => !!t.isAi || t.language?.toLowerCase().includes('ai') || t.source?.toLowerCase().includes('ai');

  const bnTracks = tracks.filter(t => t.langCode === 'bn' || (t.language && t.language.toLowerCase().includes('bangla')));
  const humanBnTrack = bnTracks.find(isHumanSub);
  let targetDefaultTrack = humanBnTrack || bnTracks.find(isAiSub) || bnTracks[0];

  if (!targetDefaultTrack) {
    // If no Bangla track exists yet, automatically create AI Bangla track and select it!
    const validEnTrack = tracks.find(t => t.langCode === 'en' && (t.url || t.downloadUrl) && !t.url?.includes('/generate')) || tracks[0];
    const enUrl = validEnTrack?.url || validEnTrack?.downloadUrl || '';
    const aiTrack = {
      id: 'sub_bn_ai_auto',
      language: 'Bangla (বাংলা - AI Auto)',
      langCode: 'bn',
      source: 'FOBS AI Translate',
      url: `/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanTitle)}&season=${season}&episode=${ep}`,
      format: 'vtt',
      isAi: true
    };
    tracks.unshift(aiTrack);
    targetDefaultTrack = aiTrack;
  }

  subtitleState.availableTracks = tracks;
  renderSubtitleLists();

  if (targetDefaultTrack) {
    console.log('[FOBS Subtitle] Auto-activating default Bangla track:', targetDefaultTrack.language, targetDefaultTrack.id);
    selectSubtitleTrack(targetDefaultTrack.id);
  }

  // Start real-time 100ms render loop for microsecond-precise cue display
  if (!window._subCueRenderInterval) {
    window._subCueRenderInterval = setInterval(() => {
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && !vp.paused && subtitleState.enabled && subtitleState.cues.length > 0) {
        const curTime = (vp.currentTime || 0) + (appState.streamSeekOffset || 0);
        renderActiveSubtitleCue(curTime);
      }
    }, 100);
  }
}

// Render Subtitle track options in Modal and Landscape Drawer
function renderSubtitleLists() {
  const modalList = document.getElementById('subModalTracksList');
  const lsList = document.getElementById('lsSubtitleOptionsList');

  const curM = appState.currentMedia;
  const isRemarriedEmpress = (curM?.title || '').toLowerCase().includes('remarried empress');

  if (isRemarriedEmpress) {
    const rawEp = appState.currentEpisode?.episode || appState.currentEpisodeNumber || 1;
    const ep = Math.max(1, parseInt(rawEp, 10) || 1);
    const fobsTrack = {
      id: `fobs_special_sub_remarried_ep${ep}`,
      language: 'FOBS Team Special Sub (বাংলা)',
      langCode: 'bn',
      source: 'FOBS Team Special',
      url: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
      format: 'vtt',
      isFobsSpecial: true
    };
    const enTrack = {
      id: `local_en_the_remarried_empress_s1_ep${ep}_en`,
      language: 'English',
      langCode: 'en',
      source: 'Official / ESub',
      url: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
      format: 'vtt'
    };
    subtitleState.availableTracks = [fobsTrack, enTrack];
    if (!subtitleState.currentTrackId || subtitleState.currentTrackId === 'off' || !subtitleState.availableTracks.some(t => t.id === subtitleState.currentTrackId)) {
      subtitleState.currentTrackId = fobsTrack.id;
      subtitleState.enabled = true;
    }
    if ((!subtitleState.cues || subtitleState.cues.length === 0) && typeof selectSubtitleTrack === 'function') {
      selectSubtitleTrack(fobsTrack.id);
    }
  }

  // Strictly allow ONLY English, Bangla (বাংলা), and custom manually uploaded subtitles
  const filteredTracks = (subtitleState.availableTracks || []).filter(t => 
    t.isCustom || t.langCode === 'en' || t.langCode === 'bn' || t.language === 'English' || t.language === 'Bangla (বাংলা)' || t.isFobsSpecial || (t.id && t.id.startsWith('offline_'))
  );

  const tracks = [
    { id: 'off', language: 'Off (None)', source: 'Disable subtitles' },
    ...filteredTracks
  ];

  // Render Modal List
  if (modalList) {
    modalList.innerHTML = tracks.map(t => {
      const isAct = (subtitleState.currentTrackId === t.id) || (!subtitleState.enabled && t.id === 'off');
      const isCustom = !!t.isCustom;
      return `
        <div class="sub-track-item ${isAct ? 'active' : ''}" onclick="selectSubtitleTrack('${t.id}')">
          <div class="sub-track-info">
            <span class="sub-track-name">${isCustom ? '<i class="fa-solid fa-file-code" style="color:#00f2fe;margin-right:5px;"></i>' : ''}${t.language}</span>
            <span class="sub-track-source" style="${isCustom ? 'color:#00f2fe;' : ''}">${t.source || 'SubSource.net'}</span>
          </div>
          ${isAct ? '<i class="fa-solid fa-check sub-track-check"></i>' : ''}
        </div>
      `;
    }).join('');
  }

  // Render Landscape Drawer List
  if (lsList) {
    lsList.innerHTML = tracks.map(t => {
      const isAct = (subtitleState.currentTrackId === t.id) || (!subtitleState.enabled && t.id === 'off');
      const isCustom = !!t.isCustom;
      return `
        <div class="ls-lang-item ${isAct ? 'active' : ''}" onclick="selectSubtitleTrack('${t.id}')">
          <span>${isCustom ? '<i class="fa-solid fa-file-code" style="color:#00f2fe;margin-right:5px;"></i>' : ''}${t.language}</span>
          <i class="fa-solid fa-check ls-check-icon ${isAct ? '' : 'hidden'}"></i>
        </div>
      `;
    }).join('');
  }
}

// Switch Views inside Landscape Subtitle Drawer (Tracks / MX Sync / Style)
function showLandscapeSubView(view) {
  const trackView = document.getElementById('lsSubTrackView');
  const syncView = document.getElementById('lsSubSyncView');
  const styleView = document.getElementById('lsSubStyleView');

  if (trackView) trackView.style.display = (view === 'tracks') ? 'flex' : 'none';
  if (syncView) syncView.style.display = (view === 'sync') ? 'flex' : 'none';
  if (styleView) styleView.style.display = (view === 'style') ? 'flex' : 'none';

  if (view === 'sync') updateSyncUI();
  if (view === 'style') {
    updateBgUI();
    if (typeof updateSubtitleSizeUI === 'function') updateSubtitleSizeUI();
  }
}

// Select a Subtitle Track
async function selectSubtitleTrack(trackId) {
  if (trackId === 'off') {
    subtitleState.enabled = false;
    subtitleState.currentTrackId = 'off';
    subtitleState.cues = [];
    localStorage.setItem('fobs_subtitle_enabled', 'false');
    hideSubtitleOverlay();

    const subToggle = document.getElementById('lsSubtitleToggle');
    if (subToggle) subToggle.checked = false;
    const subBtnLabel = document.getElementById('playerSubtitleBtnLabel');
    if (subBtnLabel) subBtnLabel.innerText = 'Subtitles';
    const subIcon = document.getElementById('actionSubIcon');
    if (subIcon) subIcon.style.color = '';

    renderSubtitleLists();
    showToast('Subtitles: Off');
    return;
  }

  const track = subtitleState.availableTracks.find(t => t.id === trackId || t.langCode === trackId);
  if (!track) return;

  const trackLoadToken = `${track.id}_${subtitleState._loadToken || ''}_${Date.now()}`;
  subtitleState._trackToken = trackLoadToken;

  subtitleState.enabled = true;
  subtitleState.currentTrackId = track.id;
  localStorage.setItem('fobs_subtitle_enabled', 'true');

  const subToggle = document.getElementById('lsSubtitleToggle');
  if (subToggle) subToggle.checked = true;
  const subBtnLabel = document.getElementById('playerSubtitleBtnLabel');
  if (subBtnLabel) subBtnLabel.innerText = track.isFobsSpecial ? 'FOBS Sub' : (track.isCustom ? 'Custom Sub' : (track.langCode === 'bn' ? 'BN Sub' : (track.langCode === 'hi' ? 'HI Sub' : 'EN Sub')));
  const subIcon = document.getElementById('actionSubIcon');
  if (subIcon) subIcon.style.color = '#00f2fe';

  renderSubtitleLists();

  // If custom uploaded SRT, apply immediately without network request
  if (track.rawCues && track.rawCues.length > 0) {
    if (subtitleState._trackToken !== trackLoadToken) return;
    subtitleState.cues = track.rawCues;
    showToast(`💬 Subtitles Active: ${track.language} (${track.rawCues.length} lines)`);
    const vp = document.getElementById('mainVideoPlayer');
    const curTime = (vp?.currentTime || 0) + (appState.streamSeekOffset || 0);
    renderActiveSubtitleCue(curTime);
    return;
  }

  showToast(`Loading ${track.language} (SubSource)...`);

  let loadedCues = [];
  let targetUrl = track.url || track.downloadUrl || '';
  if (targetUrl.startsWith('/')) {
    targetUrl = `${API_BASE_URL}${targetUrl}`;
  }

  // Always fetch fresh subtitles without WebView disk cache
  const subSep = targetUrl.includes('?') ? '&' : '?';
  const freshSubUrl = `${targetUrl}${subSep}_t=${Date.now()}`;

  // If local / relative or AI translation VTT endpoint, fetch directly
  if (targetUrl.includes('/api/subtitles/ai-translate') || targetUrl.includes('/subtitles/')) {
    try {
      const directRes = await fetch(freshSubUrl, { cache: 'no-store' });
      const directText = await directRes.text();
      loadedCues = parseSubtitleTextToCues(directText);
    } catch (err) {
      console.warn('Direct relative subtitle fetch failed, trying proxy:', err);
    }
  }

  // Step 1: Try backend subtitle proxy (decompresses .gz, parses SRT/VTT with UTF-8 encoding)
  if (loadedCues.length === 0 && targetUrl) {
    try {
      const res = await fetch(`${API_BASE_URL}/api/subtitles/track?url=${encodeURIComponent(targetUrl)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data && (data.success || data.ok)) {
        if (Array.isArray(data.cues) && data.cues.length > 0) {
          loadedCues = data.cues;
        } else if (data.vtt && data.vtt.includes('-->')) {
          loadedCues = parseSubtitleTextToCues(data.vtt);
        }
      }
    } catch (proxyErr) {
      console.warn('Backend subtitle proxy fetch failed, trying direct fetch:', proxyErr);
    }
  }

  // Step 2: Skip synchronous AndroidApp.fetchDirectUrl (blocks WebView UI thread for 8-20s on timeout)
  // Step 3 below handles async client-side fetch without freezing the app.

  // Step 3: Client-side fallback if proxy gave no cues and URL is direct HTTP
  if (loadedCues.length === 0 && targetUrl && targetUrl.startsWith('http')) {
    try {
      const directRes = await fetch(targetUrl);
      const directBuffer = await directRes.arrayBuffer();
      let directText = '';
      const u8 = new Uint8Array(directBuffer);
      if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('gzip');
        const writer = ds.writable.getWriter();
        writer.write(directBuffer);
        writer.close();
        directText = await new Response(ds.readable).text();
      } else {
        directText = new TextDecoder('utf-8').decode(directBuffer);
      }
      loadedCues = parseSubtitleTextToCues(directText);
    } catch (directErr) {
      console.warn('Direct subtitle fetch failed:', directErr);
    }
  }

  if (subtitleState._trackToken !== trackLoadToken) return;

  // Strict Bengali content validation: Reject stale/cached English subtitles if a Bangla track was requested
  if (track.langCode === 'bn' || (track.language && track.language.includes('Bangla'))) {
    const bnCount = loadedCues.filter(c => /[\u0980-\u09FF]/.test(c.text)).length;
    if (loadedCues.length > 0 && bnCount < Math.max(1, loadedCues.length * 0.25)) {
      console.warn('Selected Bangla track contained insufficient Bengali text (likely stale English cache). Resetting cues to fetch fresh AI translation...');
      loadedCues = [];
    }
  }

  if (loadedCues.length > 0) {
    subtitleState.cues = loadedCues;
    showToast(`💬 ${track.language} সাবটাইটেল সক্রিয় (${loadedCues.length} লাইন)`);

    // If dialogue starts after 3 seconds, show an instant visual confirmation cue from 0.5s to 3.5s!
    const firstCue = loadedCues[0];
    if (firstCue && firstCue.startTime > 3) {
      const isBn = track.language.includes('Bangla') || track.langCode === 'bn';
      const introText = isBn ? '[ বাংলা সাবটাইটেল সক্রিয় ]' : '[ Subtitles Active ]';
      if (!subtitleState.cues.some(c => c.startTime === 0.5)) {
        subtitleState.cues.unshift({
          startTime: 0.5,
          endTime: Math.min(3.5, firstCue.startTime - 0.5),
          text: introText
        });
      }
    }

    // Immediate render for current playback position
    const vp = document.getElementById('mainVideoPlayer');
    const curTime = (vp?.currentTime || 0) + (appState.streamSeekOffset || 0);
    renderActiveSubtitleCue(curTime);
  } else {
    // Strictly for The Remarried Empress: NEVER EVER switch to AI translation or external fallback!
    const isTre = track.isFobsSpecial || (appState.currentMedia?.title || '').toLowerCase().includes('remarried empress');
    if (isTre) {
      console.warn('Remarried Empress FOBS subtitle had no cues; avoiding AI fallback.');
      return;
    }

    // If a human Bangla track failed, try the AI Auto-Translate Bangla track (NEVER switch to English!)
    if (track.langCode === 'bn') {
      const altBnTrack = subtitleState.availableTracks.find(t => t.id !== track.id && t.langCode === 'bn');
      if (altBnTrack) {
        console.log('Human Bangla subtitle not ready, auto-activating AI Bangla:', altBnTrack.id);
        showToast('⚡ বাংলা এআই সাবটাইটেল স্বয়ংক্রিয়ভাবে সক্রিয় হচ্ছে...');
        selectSubtitleTrack(altBnTrack.id);
        return;
      }
      // If no alternate Bangla track in list, dynamically generate AI Bangla
      const validEnTrack = subtitleState.availableTracks.find(t => t.langCode === 'en' && (t.url || t.downloadUrl) && !t.url?.includes('/generate')) || subtitleState.availableTracks[0];
      const enUrl = validEnTrack?.url || validEnTrack?.downloadUrl || '';
      const cleanT = (appState.currentMedia?.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
      const subjectId = appState.currentMedia?.subjectId || appState.currentMedia?.mbSubjectId || (appState.currentMedia?.id || '').replace(/^mb-[s|m]-/, '');
      const detailPath = appState.currentMedia?.detailPath || appState.currentMedia?.mbDetailPath || '';
      const dynAiTrack = {
        id: 'sub_bn_ai_auto_' + Date.now(),
        language: 'Bangla (বাংলা - AI Auto)',
        langCode: 'bn',
        source: 'FOBS AI Translate',
        url: `/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanT)}&season=${appState.currentSeason || 0}&episode=${appState.currentEpisodeNumber || 0}&subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(detailPath)}`,
        format: 'vtt',
        isAi: true
      };
      subtitleState.availableTracks.unshift(dynAiTrack);
      renderSubtitleLists();
      showToast('⚡ বাংলা এআই সাবটাইটেল প্রস্তুত ও সক্রিয় হচ্ছে...');
      selectSubtitleTrack(dynAiTrack.id);
      return;
    }
    showToast('Could not load subtitles.');
  }
}

// Render active cue on screen according to video time & sync delay
function renderActiveSubtitleCue(currentTime) {
  if (!subtitleState.enabled || subtitleState.cues.length === 0) {
    hideSubtitleOverlay();
    return;
  }

  // Use the passed time (which already includes streamSeekOffset when passed from loops)
  // or fallback to player current time + seek offset
  const vTime = typeof currentTime === 'number'
    ? currentTime
    : ((document.getElementById('mainVideoPlayer')?.currentTime || 0) + (appState.streamSeekOffset || 0));

  // MX Player Sync Offset & Framerate Drift Scale:
  const syncScale = (typeof subtitleState.syncScale === 'number' && subtitleState.syncScale > 0.5) ? subtitleState.syncScale : 1.0;
  const syncedTime = (vTime - (subtitleState.syncOffset || 0)) / syncScale;
  const activeCue = subtitleState.cues.find(c => {
    const s = (typeof c.startTime === 'number') ? c.startTime : c.start;
    const e = (typeof c.endTime === 'number') ? c.endTime : c.end;
    return s <= syncedTime && syncedTime <= e;
  });

  const overlay = document.getElementById('customSubtitleOverlay');
  const cueTextEl = document.getElementById('customSubtitleCueText');
  const ptStrip = document.getElementById('portraitSubStrip');
  if (ptStrip) ptStrip.style.setProperty('display', 'none', 'important');

  if (activeCue && activeCue.text && activeCue.text.trim()) {
    const txt = activeCue.text.trim();
    if (cueTextEl) {
      cueTextEl.innerText = txt;
      applySubtitleStylesToElement(cueTextEl);
      cueTextEl.style.setProperty('pointer-events', 'auto', 'important');
    }
    if (overlay) {
      applySubtitlePosition();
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
}

function hideSubtitleOverlay() {
  const overlay = document.getElementById('customSubtitleOverlay');
  if (overlay) {
    overlay.style.display = 'none';
    overlay.style.visibility = 'hidden';
  }
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) cueTextEl.innerText = '';
  const ptText = document.getElementById('portraitSubText');
  if (ptText) ptText.innerText = '';
}

// Subtitle Vertical Positioning
// MX Player Signature Feature: Press & Drag Subtitle vertically to position anywhere on screen
let isDraggingSubtitle = false;

function setupSubtitleDragGesture() {
  const cueEl = document.getElementById('customSubtitleCueText');
  const overlay = document.getElementById('customSubtitleOverlay');
  const videoContainer = document.getElementById('videoContainer') || document.querySelector('.video-container');
  if (!cueEl || !overlay || !videoContainer) return;
  if (cueEl._dragGestureInitialized) return;
  cueEl._dragGestureInitialized = true;

  let startTouchY = 0;
  let startOffset = 14;
  let hasMoved = false;
  let dragHud = document.getElementById('subDragHud');

  if (!dragHud) {
    dragHud = document.createElement('div');
    dragHud.id = 'subDragHud';
    dragHud.className = 'sub-drag-hud';
    overlay.appendChild(dragHud);
  }

  const handleDragStart = (e) => {
    // Only drag if subtitle has text content
    if (!cueEl.innerText || !cueEl.innerText.trim()) return;

    const clientY = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : null);
    if (clientY === null) return;

    try { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); } catch (_) {}
    if (e.pointerId !== undefined && typeof cueEl.setPointerCapture === 'function') {
      try { cueEl.setPointerCapture(e.pointerId); } catch (_) {}
    }

    isDraggingSubtitle = true;
    window._fobsIsDraggingSub = true;
    window._fobsSubTouchActiveUntil = Date.now() + 1000;
    hasMoved = false;
    startTouchY = clientY;
    const isLandscape = document.body.classList.contains('fullscreen-landscape') || document.body.classList.contains('is-fullscreen') || window.innerWidth > window.innerHeight;
    const defOff = isLandscape ? 28 : 14;
    startOffset = subtitleState.verticalOffset !== undefined ? subtitleState.verticalOffset : defOff;

    cueEl.classList.add('is-dragging');
    dragHud.innerText = `↕ Subtitle: ${Math.round(startOffset)}px`;
    dragHud.classList.add('visible');
  };

  const handleDragMove = (e) => {
    if (!isDraggingSubtitle) return;

    const clientY = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : null);
    if (clientY === null) return;

    try { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); } catch (_) {}
    window._fobsSubTouchActiveUntil = Date.now() + 1000;

    const deltaY = startTouchY - clientY;
    if (Math.abs(deltaY) > 2) hasMoved = true;

    // Dragging UP (clientY decreases) -> increases bottom offset
    // Dragging DOWN (clientY increases) -> decreases bottom offset
    const containerHeight = videoContainer.clientHeight || window.innerHeight || 400;
    const maxOffset = Math.max(90, containerHeight - 44);
    const minOffset = 8;

    const newOffset = Math.max(minOffset, Math.min(maxOffset, Math.round(startOffset + deltaY)));
    subtitleState.verticalOffset = newOffset;
    subtitleState.position = 'bottom';

    applySubtitlePosition();

    if (dragHud) {
      dragHud.innerText = `↕ Subtitle: ${newOffset}px`;
    }
  };

  const handleDragEnd = (e) => {
    if (!isDraggingSubtitle) return;
    try { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); } catch (_) {}
    if (e.pointerId !== undefined && typeof cueEl.releasePointerCapture === 'function') {
      try { cueEl.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    isDraggingSubtitle = false;
    window._fobsIsDraggingSub = false;
    window._fobsSubTouchActiveUntil = Date.now() + 1000;

    cueEl.classList.remove('is-dragging');
    if (dragHud) {
      setTimeout(() => {
        if (!isDraggingSubtitle) dragHud.classList.remove('visible');
      }, 700);
    }

    if (hasMoved) {
      saveSubtitleSettings();
      updatePositionUI();
    }
  };

  // Block any click or tap on subtitle cue element completely
  ['click', 'dblclick', 'mousedown', 'mouseup'].forEach(evt => {
    cueEl.addEventListener(evt, (e) => {
      try { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); } catch (_) {}
      window._fobsSubTouchActiveUntil = Date.now() + 1000;
    }, true);
  });

  // Touch Events (Mobile WebView / Android)
  cueEl.addEventListener('touchstart', handleDragStart, { passive: false });
  window.addEventListener('touchmove', handleDragMove, { passive: false });
  window.addEventListener('touchend', handleDragEnd, { passive: false });
  window.addEventListener('touchcancel', handleDragEnd, { passive: false });

  // Mouse / Pointer Events (Desktop / Browser)
  cueEl.addEventListener('pointerdown', handleDragStart);
  window.addEventListener('pointermove', handleDragMove);
  window.addEventListener('pointerup', handleDragEnd);
  window.addEventListener('pointercancel', handleDragEnd);
}

function applySubtitlePosition() {
  const overlay = document.getElementById('customSubtitleOverlay');
  if (!overlay) return;

  const pos = subtitleState.position || 'bottom';
  const offset = subtitleState.verticalOffset !== undefined ? subtitleState.verticalOffset : 68;

  if (pos === 'top') {
    overlay.style.setProperty('bottom', 'auto', 'important');
    overlay.style.setProperty('top', `${Math.max(15, offset)}px`, 'important');
    overlay.style.setProperty('transform', 'none', 'important');
    overlay.style.setProperty('--sub-bottom-offset', 'auto');
  } else if (pos === 'center') {
    overlay.style.setProperty('bottom', 'auto', 'important');
    overlay.style.setProperty('top', '48%', 'important');
    overlay.style.setProperty('transform', 'translateY(-50%)', 'important');
    overlay.style.setProperty('--sub-bottom-offset', 'auto');
  } else {
    // bottom or custom dragged
    overlay.style.setProperty('top', 'auto', 'important');
    overlay.style.setProperty('transform', 'none', 'important');
    overlay.style.setProperty('bottom', `${Math.max(10, offset)}px`, 'important');
    overlay.style.setProperty('--sub-bottom-offset', `${Math.max(10, offset)}px`);
  }
}

function setSubtitlePosition(pos) {
  subtitleState.position = pos;
  if (pos === 'top') subtitleState.verticalOffset = 40;
  else if (pos === 'center') subtitleState.verticalOffset = 0;
  else subtitleState.verticalOffset = 68;

  saveSubtitleSettings();
  applySubtitlePosition();
  updatePositionUI();
  showToast(`Subtitle Position: ${pos.toUpperCase()}`);
}

function adjustSubtitlePosition(delta) {
  subtitleState.verticalOffset = Math.max(10, Math.min(320, (subtitleState.verticalOffset || 68) + delta));
  subtitleState.position = 'bottom';
  saveSubtitleSettings();
  applySubtitlePosition();
  updatePositionUI();
  showToast(`Subtitle Offset: ${subtitleState.verticalOffset}px`);
}

function updatePositionUI() {
  const pos = subtitleState.position || 'bottom';
  ['bottom', 'center', 'top'].forEach(p => {
    const capitalized = p.charAt(0).toUpperCase() + p.slice(1);
    const lsBtn = document.getElementById(`lsPos${capitalized}`);
    const ptBtn = document.getElementById(`portraitPos${capitalized}`);
    if (lsBtn) lsBtn.classList.toggle('active', pos === p);
    if (ptBtn) ptBtn.classList.toggle('active', pos === p);
  });
}

function hexToRgba(hex, alpha = 0.7) {
  if (!hex || typeof hex !== 'string') return 'rgba(0,0,0,0.7)';
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  let c = hex.replace('#', '').trim();
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const num = parseInt(c, 16);
  if (isNaN(num)) return 'rgba(0,0,0,0.7)';
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

// Apply chosen font size, colors, borders and background
function applySubtitleStylesToElement(el) {
  if (!el) return;
  const isMobileApp = Boolean(window.AndroidApp) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const isLargeScreen = !isMobileApp && (window.innerWidth >= 1024);
  const curSize = Number(subtitleState.fontSize) || 18;
  let effectiveSize = curSize;
  if (isLargeScreen) {
    if (curSize <= 14) effectiveSize = 22;
    else if (curSize <= 18) effectiveSize = 28;
    else if (curSize <= 23) effectiveSize = 36;
    else if (curSize <= 28) effectiveSize = 44;
    else effectiveSize = 52;
  }
  el.style.setProperty('font-size', `${effectiveSize}px`, 'important');
  el.style.setProperty('color', subtitleState.textColor, 'important');

  // Border & Text Outline
  if (subtitleState.borderColor === 'transparent') {
    el.style.setProperty('text-shadow', '0 2px 5px rgba(0,0,0,0.85)', 'important');
  } else if (subtitleState.borderColor === '#00f2fe') {
    el.style.setProperty('text-shadow', '0 0 8px rgba(0, 242, 254, 0.9), 0 0 14px rgba(0, 242, 254, 0.6)', 'important');
  } else {
    const bColor = subtitleState.borderColor;
    el.style.setProperty('text-shadow', `
      -1.5px -1.5px 0 ${bColor},
       1.5px -1.5px 0 ${bColor},
      -1.5px  1.5px 0 ${bColor},
       1.5px  1.5px 0 ${bColor},
       0px 2px 6px rgba(0,0,0,0.9)
    `, 'important');
  }

  // Background Box & Color Customizer (User can toggle OFF or choose color)
  const isBgOff = !subtitleState.bgEnabled || subtitleState.bgStyle === 'transparent' || subtitleState.bgStyle === 'none';
  if (isBgOff) {
    el.style.setProperty('background-color', 'transparent', 'important');
    el.style.setProperty('background', 'transparent', 'important');
    el.style.setProperty('backdrop-filter', 'none', 'important');
    el.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
    el.style.setProperty('box-shadow', 'none', 'important');
  } else if (subtitleState.bgStyle === 'semi') {
    const bgCol = hexToRgba(subtitleState.bgColor || '#000000', 0.6);
    el.style.setProperty('background-color', bgCol, 'important');
    el.style.setProperty('background', bgCol, 'important');
    el.style.setProperty('backdrop-filter', 'blur(4px)', 'important');
    el.style.setProperty('-webkit-backdrop-filter', 'blur(4px)', 'important');
    el.style.setProperty('box-shadow', '0 2px 8px rgba(0,0,0,0.4)', 'important');
  } else {
    // solid box
    const bgCol = hexToRgba(subtitleState.bgColor || '#000000', 0.95);
    el.style.setProperty('background-color', bgCol, 'important');
    el.style.setProperty('background', bgCol, 'important');
    el.style.setProperty('backdrop-filter', 'none', 'important');
    el.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
    el.style.setProperty('box-shadow', '0 2px 10px rgba(0,0,0,0.6)', 'important');
  }
}

// Toggle Subtitle Background Box On/Off
function toggleSubtitleBg(enabled) {
  subtitleState.bgEnabled = (enabled !== undefined) ? !!enabled : !subtitleState.bgEnabled;
  if (!subtitleState.bgEnabled) {
    subtitleState.bgStyle = 'transparent';
  } else if (subtitleState.bgStyle === 'transparent' || !subtitleState.bgStyle) {
    subtitleState.bgStyle = 'semi';
  }
  saveSubtitleSettings();
  updateBgUI();
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) applySubtitleStylesToElement(cueTextEl);
  showToast(subtitleState.bgEnabled ? 'Subtitle Background: ON' : 'Subtitle Background: OFF');
}

// Set Subtitle Background Color
function setSubtitleBgColor(color) {
  subtitleState.bgColor = color;
  subtitleState.bgEnabled = (color !== 'transparent');
  if (color === 'transparent') {
    subtitleState.bgStyle = 'transparent';
  } else if (subtitleState.bgStyle === 'transparent') {
    subtitleState.bgStyle = 'semi';
  }
  saveSubtitleSettings();
  updateBgUI();
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) applySubtitleStylesToElement(cueTextEl);
}

function updateBgUI() {
  const isEnabled = !!subtitleState.bgEnabled && subtitleState.bgStyle !== 'transparent';
  document.querySelectorAll('#subBgToggle, #lsSubBgToggle').forEach(chk => {
    chk.checked = isEnabled;
  });
  document.querySelectorAll('.sub-bg-chip, .ls-bg-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.bg === subtitleState.bgStyle);
  });
  document.querySelectorAll('#subBgColorPalette .sub-color-circle, #lsSubBgColorPalette .ls-color-dot').forEach(btn => {
    const bColor = (btn.dataset.color || btn.style.backgroundColor || '').toLowerCase();
    const curColor = (subtitleState.bgColor || '').toLowerCase();
    btn.classList.toggle('active', isEnabled && (bColor === curColor));
  });
}

// Update Live Preview Box inside Modal
function updateSubtitlePreview() {
  const previewText = document.getElementById('subPreviewText');
  if (previewText) {
    applySubtitleStylesToElement(previewText);
  }
}

// Set Font Size
function updateSubtitleSizeUI(size) {
  const targetSize = Number(size || subtitleState.fontSize || localStorage.getItem('fobs_subtitle_size') || 18);
  document.querySelectorAll('.sub-size-chip, .ls-size-chip, .font-size-chip, [data-size]').forEach(btn => {
    const btnSize = Number(btn.dataset.size || btn.getAttribute('data-size'));
    if (btnSize && btnSize === targetSize) {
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
}
window.updateSubtitleSizeUI = updateSubtitleSizeUI;

function setSubtitleSize(size) {
  const numSize = Number(size) || 18;
  subtitleState.fontSize = numSize;
  saveSubtitleSettings();
  try {
    localStorage.setItem('fobs_subtitle_size', String(numSize));
  } catch (_) {}
  updateSubtitleSizeUI(numSize);
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) {
    applySubtitleStylesToElement(cueTextEl);
  }
  const sizeNames = { 14: 'Small', 18: 'Normal', 23: 'Large', 28: 'Extra', 34: 'Huge' };
  showToast(`Subtitle Size: ${sizeNames[numSize] || numSize}`);
}
window.setSubtitleSize = setSubtitleSize;

// Toggle and Load Online Subtitles (Subsource / OpenSubtitles)
function toggleOnlineSubtitleList(target = 'landscape') {
  const containerId = target === 'portrait' ? 'portraitOnlineSubtitlesContainer' : 'lsOnlineSubtitlesContainer';
  const chevronId = target === 'portrait' ? 'portraitSubDownloadChevron' : 'lsSubDownloadChevron';
  const toggleBtnId = target === 'portrait' ? 'portraitSubDownloadToggleBtn' : 'lsSubDownloadToggleBtn';

  const container = document.getElementById(containerId);
  const chevron = document.getElementById(chevronId);
  const toggleBtn = document.getElementById(toggleBtnId);

  if (!container) return;

  const isOpen = container.style.display !== 'none';
  if (isOpen) {
    container.style.display = 'none';
    if (toggleBtn) toggleBtn.classList.remove('open');
  } else {
    container.style.display = 'flex';
    if (toggleBtn) toggleBtn.classList.add('open');
    if (!subtitleState.onlineSubtitles) {
      loadOnlineSubtitles();
    }
  }
}

async function refreshOnlineSubtitles() {
  subtitleState.onlineSubtitles = null;
  await loadOnlineSubtitles();
}

async function loadOnlineSubtitles() {
  const lsContent = document.getElementById('lsOnlineSubListContent');
  const ptContent = document.getElementById('portraitOnlineSubListContent');

  const loadingHtml = `
    <div style="text-align: center; padding: 14px; color: #00f2fe; font-size: 11.5px;">
      <i class="fa-solid fa-circle-notch fa-spin" style="margin-right: 6px;"></i> Searching Subsource & OpenSubtitles...
    </div>
  `;
  if (lsContent) lsContent.innerHTML = loadingHtml;
  if (ptContent) ptContent.innerHTML = loadingHtml;

  const media = appState.currentMedia;
  const isSeries = media?.type === 'series' || media?.isSeries || (media?.seasons && media?.seasons.length > 0) || (media?.totalEpisodes > 1);
  const seNum = isSeries ? (appState.currentSeason || 1) : 0;
  const ep = appState.currentEpisode;
  const epNum = isSeries ? (ep?.number || (appState.currentEpisodeIndex !== undefined ? appState.currentEpisodeIndex + 1 : 1)) : 0;
  const queryTitle = media?.title || '';
  const subjectId = media?.subjectId || media?.id || '';

  try {
    const res = await fetch(`${API_BASE_URL}/api/subtitles/online?title=${encodeURIComponent(queryTitle)}&season=${seNum}&episode=${epNum}&subjectId=${encodeURIComponent(subjectId)}&type=${isSeries ? 'series' : 'movie'}`);
    const data = await res.json();
    subtitleState.onlineSubtitles = {
      english: data.english || [],
      bangla: data.bangla || []
    };
    renderOnlineSubtitlesHtml();
  } catch (err) {
    console.error('Failed to load online subtitles:', err);
    const errHtml = `
      <div style="text-align: center; padding: 12px; color: #f87171; font-size: 11.5px;">
        <i class="fa-solid fa-triangle-exclamation"></i> Could not connect to Subsource.
        <button type="button" onclick="loadOnlineSubtitles()" style="display: block; margin: 6px auto 0; background: rgba(255,255,255,0.1); border: none; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 11px;">Retry</button>
      </div>
    `;
    if (lsContent) lsContent.innerHTML = errHtml;
    if (ptContent) ptContent.innerHTML = errHtml;
  }
}

function renderOnlineSubtitlesHtml() {
  const lsContent = document.getElementById('lsOnlineSubListContent');
  const ptContent = document.getElementById('portraitOnlineSubListContent');
  const { english = [], bangla = [] } = subtitleState.onlineSubtitles || {};

  if (english.length === 0 && bangla.length === 0) {
    const emptyHtml = `
      <div style="text-align: center; padding: 14px; color: #94a3b8; font-size: 11.5px;">
        No online subtitles found for this title. You can open a local .srt file using the button below.
      </div>
    `;
    if (lsContent) lsContent.innerHTML = emptyHtml;
    if (ptContent) ptContent.innerHTML = emptyHtml;
    return;
  }

  const renderSection = (title, items, isBn) => {
    if (!items || items.length === 0) return '';
    return `
      <div class="online-sub-section">
        <div class="online-sub-header" style="${isBn ? 'color: #00ff88;' : ''}">
          <i class="fa-solid ${isBn ? 'fa-circle-check' : 'fa-flag'}"></i>
          <span>${title} (${items.length})</span>
        </div>
        ${items.map(sub => {
          const isDownloaded = subtitleState.activeSubId === sub.id;
          const cleanSubTitle = (sub.title || '').replace(/'/g, "\\'");
          return `
            <div class="online-sub-item">
              <div class="online-sub-info">
                <span class="online-sub-title" title="${cleanSubTitle}">${sub.title}</span>
                <span class="online-sub-meta">
                  <span><i class="fa-solid fa-bolt"></i> ${sub.source}</span>
                  ${sub.downloadsCount ? `<span><i class="fa-solid fa-download"></i> ${sub.downloadsCount}</span>` : ''}
                </span>
              </div>
              <button class="sub-dl-action-btn ${isDownloaded ? 'downloaded' : ''}" 
                      id="dlBtn_${sub.id}"
                      type="button"
                      title="Download and Apply to Video"
                      onclick="downloadAndApplySubtitle('${sub.id}', '${encodeURIComponent(sub.downloadUrl)}', '${sub.language}', '${cleanSubTitle}')">
                <i class="fa-solid ${isDownloaded ? 'fa-check' : 'fa-arrow-down-to-line'}"></i>
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  };

  const html = `
    ${renderSection('বাংলা সাবটাইটেল (Bangla)', bangla, true)}
    ${renderSection('English Subtitles', english, false)}
  `;

  if (lsContent) lsContent.innerHTML = html;
  if (ptContent) ptContent.innerHTML = html;
}

async function downloadAndApplySubtitle(id, encodedUrl, lang, title) {
  const btns = document.querySelectorAll(`[id="dlBtn_${id}"]`);
  btns.forEach(b => {
    b.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
  });

  try {
    let target = decodeURIComponent(encodedUrl || '');
    const apiBase = (typeof getApiBaseUrl === 'function') ? getApiBaseUrl() : (API_BASE_URL || '');
    let fetchUrl = '';
    if (target.startsWith('/api/subtitles/download')) {
      fetchUrl = `${apiBase}${target}`;
    } else if (target.includes('subsourceLink=')) {
      fetchUrl = `${apiBase}/api/subtitles/download?${target.replace(/^\/?api\/subtitles\/download\??/, '')}`;
    } else {
      fetchUrl = `${apiBase}/api/subtitles/download?url=${encodeURIComponent(target)}`;
    }

    if (!fetchUrl.includes('json=')) {
      fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + 'json=1';
    }

    const res = await fetch(fetchUrl, {
      headers: { 'Accept': 'application/json, text/vtt, text/plain, */*' }
    });

    let cues = [];
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if ((data.ok || data.success) && Array.isArray(data.cues) && data.cues.length > 0) {
        cues = data.cues;
      } else if (data.vtt) {
        cues = parseSubtitleTextToCues(data.vtt);
      }
    } else {
      const rawText = await res.text();
      cues = parseSubtitleTextToCues(rawText);
    }

    if (!Array.isArray(cues) || cues.length === 0) {
      throw new Error('No cues found in downloaded subtitle');
    }

    cues.forEach(c => {
      const s = (typeof c.startTime === 'number') ? c.startTime : ((typeof c.start === 'number') ? c.start : 0);
      const e = (typeof c.endTime === 'number') ? c.endTime : ((typeof c.end === 'number') ? c.end : s + 2);
      c.startTime = s;
      c.start = s;
      c.endTime = e;
      c.end = e;
    });

    // Register into subtitleState
    subtitleState.cues = cues;
    subtitleState.enabled = true;
    subtitleState.activeSubId = id;
    subtitleState.currentTrackId = `online_${id}`;
    localStorage.setItem('fobs_subtitle_enabled', 'true');

    // Add to availableTracks so it appears in track selector with checkmark
    const newTrack = {
      id: `online_${id}`,
      language: `${lang} (Subsource)`,
      langCode: lang.toLowerCase().includes('bangla') || lang.toLowerCase().includes('bn') ? 'bn' : 'en',
      source: 'SubSource.net',
      isCustom: true,
      rawCues: cues
    };

    const existingIdx = subtitleState.availableTracks.findIndex(t => t.id === newTrack.id);
    if (existingIdx >= 0) {
      subtitleState.availableTracks[existingIdx] = newTrack;
    } else {
      subtitleState.availableTracks.push(newTrack);
    }

    renderSubtitleLists();
    renderOnlineSubtitlesHtml();

    // Immediately render cue on video
    const vp = document.getElementById('mainVideoPlayer');
    if (vp) {
      renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
    }

    showToast(`Downloaded & Added: ${lang} Subtitle (${cues.length} cues) 📥`);
  } catch (err) {
    console.error('Subtitle download error:', err);
    btns.forEach(b => {
      b.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #f87171;"></i>';
    });
    showToast(`Failed to download subtitle: ${err.message}`);
  }
}

// Set Text Color
function setSubtitleTextColor(color) {
  subtitleState.textColor = color;
  saveSubtitleSettings();
  document.querySelectorAll('#subTextColorPalette .sub-color-circle, .ls-color-dot').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === color || btn.style.backgroundColor === color);
  });
  updateSubtitlePreview();
}

// Set Border / Outline Color
function setSubtitleBorderColor(borderColor) {
  subtitleState.borderColor = borderColor;
  saveSubtitleSettings();
  document.querySelectorAll('#subBorderColorPalette .sub-color-circle').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.border === borderColor);
  });
  updateSubtitlePreview();
}

// Set Background Box Style
function setSubtitleBgStyle(bgStyle) {
  subtitleState.bgStyle = bgStyle;
  subtitleState.bgEnabled = (bgStyle !== 'transparent' && bgStyle !== 'none');
  saveSubtitleSettings();
  updateBgUI();
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) applySubtitleStylesToElement(cueTextEl);
}

// MX-Player Style Subtitle Sync Adjustments
function adjustSubtitleSync(delta) {
  subtitleState.syncOffset = Math.round((subtitleState.syncOffset + delta) * 10) / 10;
  saveSubtitleSettings();
  updateSyncUI();
  const sign = subtitleState.syncOffset > 0 ? '+' : '';
  const dirText = subtitleState.syncOffset > 0 ? 'Delay (দেরিতে আসবে)' : (subtitleState.syncOffset < 0 ? 'Advance (আগে আসবে)' : 'Original');
  showToast(`Subtitle: ${sign}${subtitleState.syncOffset.toFixed(1)}s [${dirText}]`);
  
  // Immediately update cue
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) {
    renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  }
}

function resetSubtitleSync() {
  subtitleState.syncOffset = 0.0;
  saveSubtitleSettings();
  updateSyncUI();
  showToast('Subtitle Sync Reset (0.0s)');
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) {
    renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  }
}

function handleSubtitleSyncSlider(val) {
  subtitleState.syncOffset = Math.round(parseFloat(val) * 10) / 10;
  saveSubtitleSettings();
  updateSyncUI();
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) {
    renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  }
}

function updateSyncUI() {
  const badge = document.getElementById('subSyncValBadge');
  const slider = document.getElementById('subSyncSlider');
  const lsBadge = document.getElementById('lsSyncValBadge');
  const lsSlider = document.getElementById('lsSyncSlider');

  const val = subtitleState.syncOffset || 0;
  const str = `${val >= 0 ? '+' : ''}${val.toFixed(1)}s`;

  if (badge) badge.innerText = str;
  if (slider) slider.value = val;
  if (lsBadge) lsBadge.innerText = str;
  if (lsSlider) lsSlider.value = val;
}

// Subtitle Modal Controls
function openSubtitleModal(tab = 'lang') {
  // If in landscape mode and language drawer is open, show in-drawer view directly!
  const isLandscape = window.innerWidth > window.innerHeight;
  const lsDrawer = document.getElementById('lsLanguageDrawer');
  if (isLandscape && lsDrawer && lsDrawer.classList.contains('open')) {
    showLandscapeSubView(tab === 'style' ? 'style' : 'sync');
    return;
  }

  closeLandscapeDrawers();
  const modal = document.getElementById('subtitleModal');
  if (modal) modal.classList.add('open');
  switchSubtitleModalTab(tab);
  updateSyncUI();
  updateBgUI();
  if (typeof updateSubtitleSizeUI === 'function') updateSubtitleSizeUI();
  updateSubtitlePreview();
  renderSubtitleLists();
}

function closeSubtitleModal(e) {
  if (e && e.target !== e.currentTarget && !e.target.closest('.sheet-close-btn') && !e.target.closest('.sub-done-btn')) return;
  const modal = document.getElementById('subtitleModal');
  if (modal) modal.classList.remove('open');
}

function switchSubtitleModalTab(tab) {
  const chips = {
    lang: document.getElementById('subTabChipLang'),
    sync: document.getElementById('subTabChipSync'),
    style: document.getElementById('subTabChipStyle')
  };
  const panels = {
    lang: document.getElementById('subPanelLang'),
    sync: document.getElementById('subPanelSync'),
    style: document.getElementById('subPanelStyle')
  };

  Object.keys(chips).forEach(k => {
    if (chips[k]) chips[k].classList.toggle('active', k === tab);
    if (panels[k]) {
      panels[k].style.display = (k === tab) ? 'flex' : 'none';
    }
  });

  if (tab === 'style') {
    updateBgUI();
    updateSubtitlePreview();
  }
  if (tab === 'sync') updateSyncUI();
}

// ============================================================
// DYNAMIC PLAYER TITLES SYNC (LANDSCAPE & PORTRAIT)
// Correctly maps Season & Episode numbers for Series and Movies
// ============================================================
function syncPlayerTitles() {
  const media = appState.currentMedia;
  if (!media) return;

  const lsTitleEl = document.getElementById('lsVideoTitle');
  const ptTitleEl = document.getElementById('playerMediaTitle');

  if (media.isOffline) {
    const qStyle = getQualityBadgeStyle(media.quality || '480P');
    const isSeries = media.isSeries;
    const epNum = media.episode || appState.currentEpisodeNumber || 1;
    let lsClean = media.title || 'FOBS TV';
    if (isSeries && epNum && !lsClean.toLowerCase().includes('ep')) {
      lsClean = `${lsClean} • Ep ${epNum}`;
    }
    const offlineHtml = `
      <span>${lsClean}</span>
      <span style="margin-left: 8px; background: rgba(0, 210, 106, 0.2); color: #00d26a; border: 1px solid rgba(0, 210, 106, 0.5); padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700;"><i class="fa-solid fa-cloud-arrow-down"></i> Downloaded</span>
      <span style="margin-left: 6px; background: ${qStyle.bg}; color: ${qStyle.color}; border: ${qStyle.border}; padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 800;">${qStyle.pixel}</span>
      ${(isSeries && epNum) ? `<span style="margin-left: 6px; background: rgba(168, 85, 247, 0.2); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700;">Ep ${epNum}</span>` : ''}
    `;
    if (lsTitleEl) lsTitleEl.innerHTML = offlineHtml;
    if (ptTitleEl) ptTitleEl.innerText = lsClean;

    const lsBadge = document.getElementById('lsQualityBadge');
    if (lsBadge) {
      lsBadge.innerText = qStyle.pixel;
      lsBadge.style.setProperty('color', qStyle.color, 'important');
      lsBadge.style.setProperty('background', qStyle.bg, 'important');
      lsBadge.style.setProperty('border', qStyle.border, 'important');
      lsBadge.style.setProperty('box-shadow', qStyle.glow, 'important');
      lsBadge.style.setProperty('font-weight', '800', 'important');
    }
    return;
  }

  const isSeries = media.type === 'series' 
    || media.type === 'tv' 
    || !!media.isSeries 
    || !!(media.seasons && media.seasons.length > 0) 
    || !!(media.episodes && media.episodes.length > 0) 
    || (media.id && (String(media.id).startsWith('kmdl-s-') || String(media.id).startsWith('mb-s-')));

  const cleanBase = formatCleanMediaTitle(media.title, media.dubLanguage);

  if (!isSeries) {
    if (lsTitleEl) lsTitleEl.innerText = cleanBase;
    if (ptTitleEl) ptTitleEl.innerText = cleanBase;
    return;
  }

  // 1. Bulletproof Season Number Resolution
  const seasonRaw = appState.currentSeason 
    ?? appState.currentSeasonNumber 
    ?? appState.currentEpisode?.season 
    ?? appState.currentEpisode?.seasonNumber 
    ?? 1;
  const parsedSeason = parseInt(String(seasonRaw).replace(/\D+/g, ''), 10);
  const seasonNum = (!isNaN(parsedSeason) && parsedSeason > 0) ? parsedSeason : 1;

  // 2. Bulletproof Episode Number Resolution (Matches clicked episode accurately)
  const epObj = appState.currentEpisode;
  let rawEp = appState.currentEpisodeNumber
    ?? epObj?.episode
    ?? epObj?.episodeNumber
    ?? epObj?.number
    ?? epObj?.ep
    ?? (appState.currentEpisodeIndex !== undefined && appState.currentEpisodeIndex !== null ? appState.currentEpisodeIndex + 1 : null);

  if (rawEp === null || rawEp === undefined) {
    if (epObj?.title) {
      const m = String(epObj.title).match(/(?:ep(?:isode)?\.?\s*|\bE)(\d+)/i);
      if (m) rawEp = parseInt(m[1], 10);
    }
  }
  const parsedEp = parseInt(String(rawEp).replace(/\D+/g, ''), 10);
  const epNum = (!isNaN(parsedEp) && parsedEp > 0) ? parsedEp : 1;

  const epPad = epNum < 10 ? `0${epNum}` : epNum;
  const sePad = seasonNum < 10 ? `0${seasonNum}` : seasonNum;
  const fullTitle = `${cleanBase} S${sePad} E${epPad}`;

  if (lsTitleEl) lsTitleEl.innerText = fullTitle;
  if (ptTitleEl) ptTitleEl.innerText = cleanBase;
}
window.syncPlayerTitles = syncPlayerTitles;

function enterFullscreenMode(options = {}) {
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const videoContainer = document.getElementById('videoContainer');
  const playerOverlay = document.getElementById('playerOverlay');

  document.body.classList.add('is-fullscreen');
  if (playerOverlay) playerOverlay.classList.add('is-fullscreen');
  if (videoContainer) videoContainer.classList.add('is-fullscreen');

  // Request native fullscreen on videoContainer ONLY on desktop browsers (Android APK uses CSS .is-fullscreen + AndroidBridge)
  const isAndroidApk = Boolean(window.AndroidApp || window.AndroidBridge);
  if (!options.skipNativeFs && !isAndroidApk && videoContainer) {
    if (videoContainer.requestFullscreen) {
      videoContainer.requestFullscreen().catch(() => {});
    } else if (videoContainer.webkitRequestFullscreen) {
      videoContainer.webkitRequestFullscreen();
    } else if (videoContainer.mozRequestFullScreen) {
      videoContainer.mozRequestFullScreen();
    } else if (videoContainer.msRequestFullscreen) {
      videoContainer.msRequestFullscreen();
    }
  }

  // Remove native browser controls so they don't block MovieBox controls
  if (videoPlayer) {
    videoPlayer.removeAttribute('controls');
  }

  // Sync MovieBox Landscape and Portrait titles (Right Season & Right Episode)
  syncPlayerTitles();

  if (!options.skipRotate) {
    setVideoOrientationLandscape();
  }

  syncPlayPauseIcons();
  updateLandscapeProgress();
  resetLandscapeControlsTimer();
}

function exitFullscreenMode(options = {}) {
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const videoContainer = document.getElementById('videoContainer');
  const playerOverlay = document.getElementById('playerOverlay');

  document.body.classList.remove('is-fullscreen');
  if (playerOverlay) playerOverlay.classList.remove('is-fullscreen');
  if (videoContainer) videoContainer.classList.remove('is-fullscreen');

  // Ensure native browser controls stay removed so full MovieBox duration is always visible
  if (videoPlayer) {
    videoPlayer.removeAttribute('controls');
  }

  // Exit native browser fullscreen
  if (!options.skipNativeFs) {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  }

  closeLandscapeDrawers();

  if (lsControlsTimer) {
    clearTimeout(lsControlsTimer);
    lsControlsTimer = null;
  }

  if (!options.skipRotate) {
    setVideoOrientationPortrait();
  }

  // Restore normal system brightness when exiting fullscreen
  restoreSystemBrightness();
}

function togglePlayerFullscreen() {
  const isFs = document.body.classList.contains('is-fullscreen');
  if (isFs) {
    exitFullscreenMode();
  } else {
    enterFullscreenMode();
  }
}

function toggleVideoScaling() {
  toggleLandscapeFitFill();
}

function handlePlayerBackClick() {
  const openLsDrawer = document.querySelector('.ls-side-drawer.open');
  if (openLsDrawer) {
    closeLandscapeDrawers();
    resetLandscapeControlsTimer();
    return;
  }
  // When in fullscreen or landscape view on any device: exit back to portrait player details page!
  const isFs = document.body.classList.contains('is-fullscreen') || Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  if (isFs) {
    exitFullscreenMode({ skipRotate: false });
    restoreSystemBrightness();
    return;
  }
  closePlayer();
}

// Global bridges called from Android MainActivity
window.onNativeFullscreenChange = function(isActive) {
  if (isActive && !document.body.classList.contains('is-fullscreen')) {
    enterFullscreenMode({ skipRotate: true });
  } else if (!isActive && document.body.classList.contains('is-fullscreen')) {
    exitFullscreenMode({ skipRotate: true });
  }
};

window.onOrientationChanged = function(orientation) {
  const isPlayerOpen = document.getElementById('playerOverlay')?.classList.contains('open');
  if (!isPlayerOpen) return;

  if (orientation === 'landscape' && !document.body.classList.contains('is-fullscreen')) {
    enterFullscreenMode({ skipRotate: true });
  } else if (orientation === 'portrait' && document.body.classList.contains('is-fullscreen')) {
    exitFullscreenMode({ skipRotate: true });
  }
};

// ============================================================
// MOVIEBOX / MX PLAYER STYLE GESTURES & HUD (BRIGHTNESS, SOUND, DOUBLE TAP)
// ============================================================
let playerBrightness = 0.5;
let gestureHudTimer = null;
let singleTapTimer = null;
let lastTapInfo = { time: 0, x: 0, y: 0, side: null };

function restoreSystemBrightness() {
  playerBrightness = 0.5;
  const overlayEl = document.getElementById('playerBrightnessOverlay');
  if (overlayEl) {
    overlayEl.style.backgroundColor = 'transparent';
    overlayEl.style.mixBlendMode = 'normal';
    overlayEl.style.display = 'none';
  }
  const mainVideoEl = document.getElementById('mainVideoPlayer');
  if (mainVideoEl) {
    mainVideoEl.style.filter = '';
  }

  // Restore phone screen hardware brightness back to normal system default
  try {
    if (window.AndroidApp) {
      if (typeof window.AndroidApp.resetWindowBrightness === 'function') window.AndroidApp.resetWindowBrightness();
      if (typeof window.AndroidApp.setWindowBrightness === 'function') window.AndroidApp.setWindowBrightness(-1);
    }
    if (window.AndroidBridge) {
      if (typeof window.AndroidBridge.resetWindowBrightness === 'function') window.AndroidBridge.resetWindowBrightness();
      if (typeof window.AndroidBridge.setWindowBrightness === 'function') window.AndroidBridge.setWindowBrightness(-1);
    }
  } catch (e) {}
}

// Auto-restore system normal brightness whenever window is blurred, hidden, or unloaded
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    restoreSystemBrightness();
  }
});
window.addEventListener('pagehide', () => {
  restoreSystemBrightness();
});

function applyPlayerBrightness(val) {
  playerBrightness = Math.max(0.01, Math.min(1.0, Number(val)));

  // Adjust native phone screen hardware backlight brightness in Android
  try {
    const bridge = window.AndroidApp || window.AndroidBridge;
    if (bridge && typeof bridge.setWindowBrightness === 'function') {
      bridge.setWindowBrightness(playerBrightness);
    }
  } catch (e) {}

  const video = document.getElementById('mainVideoPlayer');
  if (video) {
    // Keep natural video colors crisp and vivid, no white washing
    video.style.filter = '';
  }

  const overlay = document.getElementById('playerBrightnessOverlay');
  if (overlay) {
    if (playerBrightness < 0.20) {
      overlay.style.display = 'block';
      // Soft gentle black tint overlay only when deeply dimming below 20%
      const dimAlpha = ((0.20 - playerBrightness) / 0.20) * 0.40;
      overlay.style.backgroundColor = `rgba(0, 0, 0, ${dimAlpha.toFixed(2)})`;
      overlay.style.mixBlendMode = 'normal';
    } else {
      // Completely transparent - never show white overlay
      overlay.style.backgroundColor = 'transparent';
      overlay.style.mixBlendMode = 'normal';
      overlay.style.display = 'none';
    }
  }

  return playerBrightness;
}

let playerSoundLevel = 1.0; // 0.0 to 1.0 (0% to 100%)

function getPlayerVolume() {
  // 1. Read native Android device media stream volume (AudioManager.STREAM_MUSIC)
  try {
    if (window.AndroidApp && typeof window.AndroidApp.getDeviceVolume === 'function') {
      const devVol = window.AndroidApp.getDeviceVolume();
      if (typeof devVol === 'number' && !isNaN(devVol)) {
        playerSoundLevel = Math.max(0, Math.min(1.0, devVol));
        return playerSoundLevel;
      }
    }
  } catch (e) {}

  // 2. Fallback to HTML5 video volume on web browsers
  const video = document.getElementById('mainVideoPlayer');
  if (video && video.muted) return 0;
  return playerSoundLevel !== undefined ? playerSoundLevel : (video ? video.volume : 1.0);
}

// Clean Direct Hardware Audio Engine (0% to 100% full clarity, zero hijacking/muting)
let activeScreenWakeLock = null;

function setScreenWakeState(active) {
  try {
    if (active) {
      if (window.AndroidApp && typeof window.AndroidApp.setKeepScreenOn === 'function') {
        try { window.AndroidApp.setKeepScreenOn(true); } catch(e) {}
      }
      if ('wakeLock' in navigator && !activeScreenWakeLock) {
        navigator.wakeLock.request('screen').then(wl => {
          activeScreenWakeLock = wl;
          wl.addEventListener('release', () => {
            activeScreenWakeLock = null;
          });
        }).catch(() => {});
      }
    } else {
      if (window.AndroidApp && typeof window.AndroidApp.setKeepScreenOn === 'function') {
        try { window.AndroidApp.setKeepScreenOn(false); } catch(e) {}
      }
      if (activeScreenWakeLock) {
        try { activeScreenWakeLock.release(); } catch(e) {}
        activeScreenWakeLock = null;
      }
    }
  } catch(e) {}
}
window.setScreenWakeState = setScreenWakeState;

function applyPlayerVolume(val) {
  const safeVol = Math.max(0, Math.min(1.0, Number(val))); // 0.0 to 1.0 (100% full volume)
  playerSoundLevel = safeVol;
  const pct = Math.round(safeVol * 100);

  // 1. Android hardware media stream volume
  try {
    if (window.AndroidApp) {
      if (typeof window.AndroidApp.setDeviceVolume === 'function') {
        window.AndroidApp.setDeviceVolume(safeVol);
      }
      if (typeof window.AndroidApp.setAudioBoost === 'function') {
        window.AndroidApp.setAudioBoost(pct);
      }
    }
  } catch (e) {}

  // 2. Direct HTML5 Video element volume (Direct hardware pipeline, never hijacked)
  const video = document.getElementById('mainVideoPlayer');
  if (video) {
    video.volume = safeVol;
    video.muted = (safeVol <= 0);
  }

  return safeVol;
}

function showGestureHud(type, value) {
  const hud = document.getElementById('playerGestureHud');
  const icon = document.getElementById('gestureHudIcon');
  const fill = document.getElementById('gestureHudBarFill');
  const valText = document.getElementById('gestureHudVal');
  if (!hud || !icon || !fill || !valText) return;

  hud.classList.remove('boost-mode');

  if (type === 'brightness') {
    const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
    icon.innerHTML = '<i class="fa-solid fa-sun"></i>';
    fill.style.width = `${pct}%`;
    valText.innerText = `${pct}%`;
  } else if (type === 'volume') {
    const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
    let iconClass = 'fa-volume-high';
    if (pct <= 0) iconClass = 'fa-volume-xmark';
    else if (pct < 50) iconClass = 'fa-volume-low';
    icon.innerHTML = `<i class="fa-solid ${iconClass}"></i>`;
    fill.style.width = `${pct}%`;
    valText.innerText = `${pct}%`;
  }

  hud.classList.add('visible');

  if (gestureHudTimer) clearTimeout(gestureHudTimer);
  gestureHudTimer = setTimeout(() => {
    hud.classList.remove('visible');
    hud.classList.remove('boost-mode');
  }, 900);
}

function triggerDoubleTapSeek(offsetSeconds) {
  const isForward = offsetSeconds > 0;
  const rippleEl = document.getElementById(isForward ? 'doubleTapRight' : 'doubleTapLeft');

  if (rippleEl) {
    rippleEl.classList.remove('active');
    void rippleEl.offsetWidth; // Force CSS reflow to replay animation
    rippleEl.classList.add('active');

    setTimeout(() => {
      rippleEl.classList.remove('active');
    }, 550);
  }

  seekRelative(offsetSeconds);
}

function handleSinglePlayerTap() {
  if (window.isDraggingSubtitle || window._fobsIsDraggingSub || (window._fobsSubTouchActiveUntil && Date.now() < window._fobsSubTouchActiveUntil)) {
    return;
  }
  const lsUi = document.getElementById('landscapePlayerUI');
  const topHeader = document.getElementById('playerTopHeader');
  const ptBottom = document.getElementById('portraitBottomBar');
  if (!lsUi && !topHeader && !ptBottom) return;

  const openDrawer = document.querySelector('.ls-side-drawer.open');
  if (openDrawer) {
    closeLandscapeDrawers();
    resetLandscapeControlsTimer();
    return;
  }

  if (isPlayerLocked) {
    if (lsUi) {
      const isHidden = lsUi.classList.contains('controls-hidden');
      if (isHidden) {
        lsUi.classList.remove('controls-hidden');
        resetLandscapeControlsTimer();
      } else {
        lsUi.classList.add('controls-hidden');
        if (lsControlsTimer) {
          clearTimeout(lsControlsTimer);
          lsControlsTimer = null;
        }
      }
    }
    return;
  }

  const isLandscape = document.body.classList.contains('is-fullscreen') || 
                      (window.innerWidth > window.innerHeight);

  if (isLandscape && lsUi) {
    const isHidden = lsUi.classList.contains('controls-hidden');
    if (isHidden) {
      // Reveal all controls (Matches Screenshot 1 / Photo 1)
      lsUi.classList.remove('controls-hidden');
      resetLandscapeControlsTimer();
    } else {
      // Hide all controls (Matches Screenshot 2 / Photo 2)
      lsUi.classList.add('controls-hidden');
      if (lsControlsTimer) {
        clearTimeout(lsControlsTimer);
        lsControlsTimer = null;
      }
    }
    return;
  }

  // Portrait mode toggle
  const isPtHidden = (topHeader && topHeader.classList.contains('controls-hidden')) || 
                     (ptBottom && ptBottom.classList.contains('controls-hidden'));
  if (isPtHidden) {
    if (topHeader) topHeader.classList.remove('controls-hidden');
    if (ptBottom) ptBottom.classList.remove('controls-hidden');
    resetLandscapeControlsTimer();
  } else {
    if (topHeader) topHeader.classList.add('controls-hidden');
    if (ptBottom) ptBottom.classList.add('controls-hidden');
    if (lsControlsTimer) {
      clearTimeout(lsControlsTimer);
      lsControlsTimer = null;
    }
    if (playerControlsTimer) {
      clearTimeout(playerControlsTimer);
      playerControlsTimer = null;
    }
  }
}

let seekHudTimer = null;

function showSeekGestureHud(seekDelta, targetTime, duration) {
  const hud = document.getElementById('playerSeekHud');
  const icon = document.getElementById('seekHudIcon');
  const deltaEl = document.getElementById('seekHudDelta');
  const timeEl = document.getElementById('seekHudTime');
  if (!hud) return;

  hud.style.display = 'flex';
  hud.classList.add('visible');

  if (icon) {
    icon.innerHTML = seekDelta >= 0 ? '<i class="fa-solid fa-forward"></i>' : '<i class="fa-solid fa-backward"></i>';
    icon.style.color = seekDelta >= 0 ? '#00f2fe' : '#ffaa00';
  }
  if (deltaEl) {
    deltaEl.innerText = `${seekDelta >= 0 ? '+' : ''}${seekDelta}s`;
    deltaEl.style.color = seekDelta >= 0 ? '#00f2fe' : '#ffaa00';
  }
  if (timeEl) {
    timeEl.innerText = `${formatPlayerTime(targetTime)} / ${formatPlayerTime(duration)}`;
  }
  if (seekHudTimer) clearTimeout(seekHudTimer);
  seekHudTimer = setTimeout(() => {
    hideSeekGestureHud();
  }, 1200);
}

function hideSeekGestureHud() {
  const hud = document.getElementById('playerSeekHud');
  if (!hud) return;
  if (seekHudTimer) clearTimeout(seekHudTimer);
  seekHudTimer = null;
  hud.classList.remove('visible');
  setTimeout(() => {
    if (!hud.classList.contains('visible')) hud.style.display = 'none';
  }, 180);
}

function formatPlayerTime(sec) {
  if (isNaN(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const h = Math.floor(m / 60);
  if (h > 0) {
    const remM = m % 60;
    return `${h}:${remM < 10 ? '0' : ''}${remM}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

function show2xSpeedHud(show) {
  const hud = document.getElementById('playerSpeedHud');
  if (!hud) return;
  if (show) {
    hud.style.display = 'flex';
    hud.classList.add('visible');
  } else {
    hud.classList.remove('visible');
    setTimeout(() => {
      if (!hud.classList.contains('visible')) {
        hud.style.display = 'none';
      }
    }, 180);
  }
}

function setupPlayerGestures() {
  const detectors = [
    document.getElementById('playerTapDetector'),
    document.getElementById('lsTapDetector')
  ].filter(Boolean);

  if (detectors.length === 0) return;

  let isPointerDown = false;
  let isDragging = false;
  let dragType = null; // 'horizontal-seek' or 'vertical'
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let activeSide = null; // 'left' or 'right'
  let startBrightness = 0.5;
  let startVolume = 1.0;
  let startVideoTime = 0;
  let targetSeekTime = 0;
  let currentDetector = null;
  let longPressTimer = null;
  let is2xSpeedActive = false;
  let originalPlaybackRate = 1.0;

  const onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (window.isDraggingSubtitle || window._fobsIsDraggingSub || (window._fobsSubTouchActiveUntil && Date.now() < window._fobsSubTouchActiveUntil)) {
      try { e.stopPropagation(); } catch (_) {}
      return;
    }

    if (document.querySelector('.ls-side-drawer.open')) {
      closeLandscapeDrawers();
      resetLandscapeControlsTimer();
      return;
    }

    currentDetector = e.currentTarget;
    const rect = currentDetector.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    try {
      currentDetector.setPointerCapture(e.pointerId);
    } catch (err) {}

    isPointerDown = true;
    isDragging = false;
    dragType = null;
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();

    const relX = startX - rect.left;
    activeSide = relX < (rect.width / 2) ? 'left' : 'right';

    startBrightness = playerBrightness;
    startVolume = getPlayerVolume();
    const video = document.getElementById('mainVideoPlayer');
    startVideoTime = video ? video.currentTime : 0;
    targetSeekTime = startVideoTime;

    // Press & Hold 2X Speed feature (activates after 400ms without dragging)
    if (longPressTimer) clearTimeout(longPressTimer);
    is2xSpeedActive = false;
    if (video && !video.paused) {
      longPressTimer = setTimeout(() => {
        if (isPointerDown && !isDragging) {
          is2xSpeedActive = true;
          originalPlaybackRate = video.playbackRate || 1.0;
          video.playbackRate = 2.0;
          show2xSpeedHud(true);
          try {
            if (navigator.vibrate) navigator.vibrate(30);
          } catch (err) {}
        }
      }, 400);
    }
  };

  const onPointerMove = (e) => {
    if (!isPointerDown) return;
    if (isPlayerLocked) return;

    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;

    // Cancel 2X speed long-press if movement occurs
    if (Math.hypot(deltaX, deltaY) > 12) {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }

    if (!isDragging) {
      const hThreshold = 18;
      const vThreshold = 16;
      if (Math.abs(deltaX) > hThreshold && Math.abs(deltaX) > Math.abs(deltaY) * 1.1) {
        isDragging = true;
        dragType = 'horizontal-seek';
        if (singleTapTimer) {
          clearTimeout(singleTapTimer);
          singleTapTimer = null;
        }
      } else if (Math.abs(deltaY) > vThreshold && Math.abs(deltaY) > Math.abs(deltaX) * 1.1) {
        isDragging = true;
        dragType = 'vertical';
        if (singleTapTimer) {
          clearTimeout(singleTapTimer);
          singleTapTimer = null;
        }
      }
    }

    if (isDragging) {
      const rect = currentDetector ? currentDetector.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();

      if (dragType === 'horizontal-seek') {
        const video = document.getElementById('mainVideoPlayer');
        if (video) {
          const duration = getMediaTotalDurationSeconds();
          // Step sequentially by 10s: 10, 20, 30, 40, 50, 60, 70, 80...
          const pixelsPerStep = 18;
          let stepCount = Math.trunc(deltaX / pixelsPerStep);
          if (stepCount === 0) {
            stepCount = deltaX > 0 ? 1 : (deltaX < 0 ? -1 : 0);
          }
          const seekDelta = stepCount * 10;
          targetSeekTime = Math.max(0, Math.min(duration, startVideoTime + seekDelta));
          showSeekGestureHud(seekDelta, targetSeekTime, duration);

          // Real-time length bar update while dragging across video screen
          if (duration > 0) {
            const pct = Math.min(100, Math.max(0, (targetSeekTime / duration) * 100));
            const filledEl = document.getElementById('lsProgressFilled');
            const thumbEl = document.getElementById('lsProgressThumb');
            const ptFilledEl = document.getElementById('portraitProgressFilled');
            const ptThumbEl = document.getElementById('portraitProgressThumb');
            if (filledEl) filledEl.style.width = `${pct}%`;
            if (thumbEl) thumbEl.style.left = `${pct}%`;
            if (ptFilledEl) ptFilledEl.style.width = `${pct}%`;
            if (ptThumbEl) ptThumbEl.style.left = `${pct}%`;
          }
          const curEl = document.getElementById('lsCurrentTime');
          const ptTimeEl = document.getElementById('portraitTimeDisplay');
          const curFormatted = formatPlayerTime(targetSeekTime);
          const durFormatted = formatPlayerTime(duration);
          if (curEl) curEl.innerText = curFormatted;
          if (ptTimeEl) ptTimeEl.innerText = `${curFormatted}/${durFormatted}`;
        }
      } else if (dragType === 'vertical') {
        const sensitivityRange = Math.max(160, (rect.height || 260) * 0.85);
        const deltaRatio = -deltaY / sensitivityRange;

        if (activeSide === 'left') {
          // Left side: In-player Video Brightness 0% to 100%
          const newBrightness = applyPlayerBrightness(startBrightness + deltaRatio);
          showGestureHud('brightness', newBrightness);
        } else {
          // Right side: Video Player Volume 0% to 100%
          const newVolume = applyPlayerVolume(startVolume + deltaRatio);
          showGestureHud('volume', newVolume);
        }
      }
    }
  };

  const onPointerEnd = (e) => {
    if (!isPointerDown) return;
    isPointerDown = false;

    try {
      if (currentDetector) currentDetector.releasePointerCapture(e.pointerId);
    } catch (err) {}

    // Clear long-press timer
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }

    // Release 2X Speed when finger is lifted
    if (is2xSpeedActive) {
      is2xSpeedActive = false;
      const video = document.getElementById('mainVideoPlayer');
      if (video) {
        video.playbackRate = originalPlaybackRate || 1.0;
      }
      show2xSpeedHud(false);
      isDragging = false;
      dragType = null;
      return;
    }

    if (isDragging) {
      if (dragType === 'horizontal-seek') {
        const video = document.getElementById('mainVideoPlayer');
        if (video && !isNaN(targetSeekTime)) {
          (window.seekToAbsoluteTime || seekToAbsoluteTime)(targetSeekTime);
        }
        hideSeekGestureHud();
      } else {
        if (gestureHudTimer) clearTimeout(gestureHudTimer);
        gestureHudTimer = setTimeout(() => {
          const hud = document.getElementById('playerGestureHud');
          if (hud) hud.classList.remove('visible');
        }, 700);
      }
      isDragging = false;
      dragType = null;
      return;
    }

    hideSeekGestureHud();
    isDragging = false;
    dragType = null;

    // --- Tap / Double-Tap detection ---
    if (isPlayerLocked) {
      handleSinglePlayerTap();
      return;
    }

    const rect = currentDetector ? currentDetector.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX;
    const clickY = e.clientY;
    const relX = clickX - rect.left;
    const currentSide = relX < (rect.width / 2) ? 'left' : 'right';
    const now = Date.now();

    const timeDiff = now - lastTapInfo.time;
    const distDiff = Math.hypot(clickX - lastTapInfo.x, clickY - lastTapInfo.y);

    if (timeDiff < 280 && distDiff < 50 && lastTapInfo.side === currentSide) {
      // DOUBLE TAP!
      if (singleTapTimer) {
        clearTimeout(singleTapTimer);
        singleTapTimer = null;
      }
      lastTapInfo.time = 0; // reset

      if (currentSide === 'left') {
        // Left double tap: -10s rewind
        triggerDoubleTapSeek(-10);
      } else {
        // Right double tap: +10s forward
        triggerDoubleTapSeek(10);
      }
    } else {
      // FIRST TAP: record and debounce single tap
      lastTapInfo = {
        time: now,
        x: clickX,
        y: clickY,
        side: currentSide
      };

      if (singleTapTimer) clearTimeout(singleTapTimer);
      singleTapTimer = setTimeout(() => {
        handleSinglePlayerTap();
        singleTapTimer = null;
      }, 190);
    }
  };

  detectors.forEach(detector => {
    if (detector._gestureInitialized) return;
    detector._gestureInitialized = true;
    detector.addEventListener('pointerdown', onPointerDown);
    detector.addEventListener('pointermove', onPointerMove);
    detector.addEventListener('pointerup', onPointerEnd);
    detector.addEventListener('pointercancel', onPointerEnd);
  });
}

// =============================================================
// Android WebView Video Anti-Blackout Keep-Alive Engine
// Prevents Android hardware compositor from freezing or blacking out
// video frames when player controls auto-hide during playback
// =============================================================
function initVideoSurfaceAntiBlackout() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;

  if (video._antiBlackoutAttached) return;
  video._antiBlackoutAttached = true;

  video.style.backgroundColor = '#000000';
  video.style.transform = 'translateZ(0)';
  video.style.backfaceVisibility = 'hidden';

  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
    const onVideoFrame = () => {
      if (!video.paused && !video.ended) {
        if (video.style.backgroundColor !== '#000000') {
          video.style.backgroundColor = '#000000';
        }
        video.requestVideoFrameCallback(onVideoFrame);
      }
    };
    video.addEventListener('playing', () => {
      video.requestVideoFrameCallback(onVideoFrame);
    });
  }
}
window.initVideoSurfaceAntiBlackout = initVideoSurfaceAntiBlackout;

// Setup Video Event Listeners
function setupVideoListeners() {
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const videoContainer = document.getElementById('videoContainer');
  const loader = document.getElementById('videoLoader');
  const embedFrame = document.getElementById('mainEmbedPlayer');
  if (!videoPlayer) return;

  // Initialize Anti-Blackout Keep-Alive Engine
  initVideoSurfaceAntiBlackout();

  // All tap events (portrait + landscape) are handled by playerTapDetector in setupPlayerGestures()
  // Do NOT add a second click listener on videoContainer — it causes double-firing.

  // Initialize Gesture Engine on the tap detector
  setupPlayerGestures();

  // Initialize Subtitle Drag-to-Position (MX Player style)
  setupSubtitleDragGesture();

  setupLandscapeProgressScrubbing();

  // Explicit back button event listeners with event stopPropagation to prevent any overlay interception
  const backBtn = document.getElementById('playerBackBtn');
  if (backBtn) {
    const onBack = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      handlePlayerBackClick();
    };
    backBtn.addEventListener('click', onBack);
    backBtn.addEventListener('touchend', onBack, { passive: false });
  }

  const lsBack = document.getElementById('lsBackBtn');
  if (lsBack) {
    const onLsBack = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      handlePlayerBackClick();
    };
    lsBack.addEventListener('click', onLsBack);
    lsBack.addEventListener('touchend', onLsBack, { passive: false });
  }

  // Native fullscreen event synchronization
  document.addEventListener('fullscreenchange', () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (isFs && !document.body.classList.contains('is-fullscreen')) {
      enterFullscreenMode({ skipNativeFs: true });
    } else if (!isFs && document.body.classList.contains('is-fullscreen')) {
      exitFullscreenMode({ skipNativeFs: true });
    }
  });

  document.addEventListener('webkitfullscreenchange', () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (isFs && !document.body.classList.contains('is-fullscreen')) {
      enterFullscreenMode({ skipNativeFs: true });
    } else if (!isFs && document.body.classList.contains('is-fullscreen')) {
      exitFullscreenMode({ skipNativeFs: true });
    }
  });

  videoPlayer.addEventListener('loadedmetadata', () => {
    if (window.videoStreamColdStartTimer) clearTimeout(window.videoStreamColdStartTimer);
    updateLandscapeProgress();
    syncPlayPauseIcons();
  });

  videoPlayer.addEventListener('loadeddata', () => {
    if (window.videoStreamColdStartTimer) clearTimeout(window.videoStreamColdStartTimer);
    syncPlayPauseIcons();
  });

  videoPlayer.addEventListener('timeupdate', () => {
    if (loader && loader.classList.contains('active') && videoPlayer.currentTime > 0.1 && !videoPlayer.seeking && !videoPlayer.paused) {
      loader.classList.remove('active');
    }
    if (appState.pendingSeekTime !== null && appState.pendingSeekTime !== undefined) {
      const streamOffset = appState.streamSeekOffset || 0;
      const current = (videoPlayer.currentTime || 0) + streamOffset;
      if (Math.abs(current - appState.pendingSeekTime) <= 4 || !videoPlayer.seeking) {
        appState.pendingSeekTime = null;
      }
    }
    updateLandscapeProgress();

    // Real-time subtitle cue rendering with MX Player style sync
    if (typeof renderActiveSubtitleCue === 'function') {
      renderActiveSubtitleCue((videoPlayer.currentTime || 0) + (appState.streamSeekOffset || 0));
    }

    // Throttled Watch History Progress (every 10s)
    const now = Date.now();
    if (!window._lastHistorySyncTime || now - window._lastHistorySyncTime > 10000) {
      window._lastHistorySyncTime = now;
      if (typeof saveWatchHistoryProgress === 'function') {
        saveWatchHistoryProgress();
      }
    }
  });

  videoPlayer.addEventListener('progress', () => {
    updateLandscapeProgress();
  });

  let waitLoaderTimer = null;

  videoPlayer.addEventListener('playing', () => {
    setScreenWakeState(true);
    if (waitLoaderTimer) clearTimeout(waitLoaderTimer);
    if (window.videoStreamColdStartTimer) clearTimeout(window.videoStreamColdStartTimer);
    if (loader) loader.classList.remove('active');
    stallNudgeCount = 0;
    appState.pendingSeekTime = null;
    syncPlayPauseIcons();
    resetLandscapeControlsTimer();

    // Increment Real-Time View count ONLY when played directly from FOBS TV app
    if (appState.currentMedia && appState.currentSessionTrackedId !== appState.currentMedia.id) {
      appState.currentSessionTrackedId = appState.currentMedia.id;
      incrementAppMediaViews(appState.currentMedia.id);
    }

    // Start Live Active Viewer Heartbeat
    if (typeof startLiveHeartbeat === 'function') {
      startLiveHeartbeat();
    }

    // Start real active watch time tracking
    if (typeof startWatchTimeTracker === 'function') {
      startWatchTimeTracker();
    }
  });

  videoPlayer.addEventListener('pause', () => {
    setScreenWakeState(false);
    if (typeof stopWatchTimeTracker === 'function') {
      stopWatchTimeTracker();
    }
  });

  videoPlayer.addEventListener('ended', () => {
    setScreenWakeState(false);
    if (typeof stopWatchTimeTracker === 'function') {
      stopWatchTimeTracker();
    }
    if (typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress(true);
    }
    if (typeof stopLiveHeartbeat === 'function') {
      stopLiveHeartbeat();
    }
  });

  let stallRecoveryTimer = null;

  const triggerStallRecovery = () => {
    if (stallRecoveryTimer) clearTimeout(stallRecoveryTimer);
    // Never interrupt if user or player is actively seeking or within a pending seek!
    if (!videoPlayer || videoPlayer.seeking || appState.pendingSeekTime !== null) {
      return;
    }
    stallRecoveryTimer = setTimeout(() => {
      if (!videoPlayer || videoPlayer.seeking || appState.pendingSeekTime !== null) {
        return;
      }
      // If video has sufficient buffered data to resume, unpause it cleanly without disturbing playback position!
      if (videoPlayer.readyState >= 2) {
        if (loader) loader.classList.remove('active');
        videoPlayer.play().catch(() => {});
      }
    }, 1000);
  };

  videoPlayer.addEventListener('waiting', () => {
    // If offline media or target time is already buffered, never show loading spinner!
    const isOffline = (appState.currentMedia && (appState.currentMedia.isOffline || appState.currentMedia.offlineDownloadId)) ||
                      (videoPlayer.src && videoPlayer.src.startsWith('blob:')) ||
                      (videoPlayer.currentSrc && videoPlayer.currentSrc.startsWith('blob:'));
    if (isOffline || videoPlayer._isSeekingBuffered || (typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime))) {
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
      if (!videoPlayer.seeking && !videoPlayer.paused) {
        videoPlayer.play().catch(() => {});
      }
      return;
    }
    if (waitLoaderTimer) clearTimeout(waitLoaderTimer);
    waitLoaderTimer = setTimeout(() => {
      if ((videoPlayer.paused || videoPlayer.seeking || videoPlayer.readyState < 3) &&
          !videoPlayer._isClosing &&
          !(typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime))) {
        if (loader) loader.classList.add('active');
      }
    }, 1200);
    triggerStallRecovery();
  });

  videoPlayer.addEventListener('stalled', () => {
    // If offline media or already buffered, never show loading spinner
    const isOffline = (appState.currentMedia && (appState.currentMedia.isOffline || appState.currentMedia.offlineDownloadId)) ||
                      (videoPlayer.src && videoPlayer.src.startsWith('blob:')) ||
                      (videoPlayer.currentSrc && videoPlayer.currentSrc.startsWith('blob:'));
    if (isOffline || videoPlayer._isSeekingBuffered || (typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime))) {
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
      if (!videoPlayer.seeking && !videoPlayer.paused) {
        videoPlayer.play().catch(() => {});
      }
      return;
    }
    if (videoPlayer.readyState >= 2) {
      stallNudgeCount = 0;
      if (loader) loader.classList.remove('active');
      videoPlayer.play().catch(() => {});
      return;
    }
    if (!videoPlayer.paused && videoPlayer.readyState < 3 && !videoPlayer._isClosing &&
        !(typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime))) {
      if (loader) loader.classList.add('active');
    }
    triggerStallRecovery();
  });

  videoPlayer.addEventListener('seeking', () => {
    // If offline media or seek position is already buffered, NEVER show loader spinner!
    const isOffline = (appState.currentMedia && (appState.currentMedia.isOffline || appState.currentMedia.offlineDownloadId)) ||
                      (videoPlayer.src && videoPlayer.src.startsWith('blob:')) ||
                      (videoPlayer.currentSrc && videoPlayer.currentSrc.startsWith('blob:'));
    if (isOffline || videoPlayer._isSeekingBuffered || (typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime))) {
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
      return;
    }
    // Only show loader if seek takes more than 800ms
    if (waitLoaderTimer) clearTimeout(waitLoaderTimer);
    waitLoaderTimer = setTimeout(() => {
      if (videoPlayer.seeking &&
          !(typeof isPositionBuffered === 'function' && isPositionBuffered(videoPlayer, videoPlayer.currentTime)) &&
          loader) {
        loader.classList.add('active');
      }
    }, 800);
  });

  videoPlayer.addEventListener('seeked', () => {
    videoPlayer._isSeekingBuffered = false;
    if (waitLoaderTimer) clearTimeout(waitLoaderTimer);
    if (stallRecoveryTimer) clearTimeout(stallRecoveryTimer);
    if (window.seekLoaderTimeout) clearTimeout(window.seekLoaderTimeout);
    if (window.seekSafetyTimeout) clearTimeout(window.seekSafetyTimeout);
    appState.pendingSeekTime = null;
    if (loader) loader.classList.remove('active');
    updateLandscapeProgress();
    syncPlayPauseIcons();
    videoPlayer.play().catch(() => {});
  });

  videoPlayer.addEventListener('canplay', () => {
    if (waitLoaderTimer) clearTimeout(waitLoaderTimer);
    if (window.videoStreamColdStartTimer) clearTimeout(window.videoStreamColdStartTimer);
    videoPlayer._retryCount = 0;
    appState.pendingSeekTime = null;
    if (loader) loader.classList.remove('active');
    updateLandscapeProgress();
  });

  videoPlayer.addEventListener('pause', () => {
    syncPlayPauseIcons();
    resetLandscapeControlsTimer();
    if (typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress();
    }
  });
  window.addEventListener('pagehide', () => {
    if (typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress();
    }
  });

  // Continuously record valid playhead position so error recovery seeks back with 100% precision
  videoPlayer.addEventListener('timeupdate', () => {
    if (videoPlayer.currentTime && !isNaN(videoPlayer.currentTime) && videoPlayer.currentTime > 0) {
      videoPlayer._lastPlayhead = videoPlayer.currentTime;
    }
  });

  videoPlayer.addEventListener('error', async (e) => {
    if (window.videoStreamColdStartTimer) clearTimeout(window.videoStreamColdStartTimer);

    // If offline media playback, prevent any network retry or "Playback error" toast!
    if (appState.currentMedia && appState.currentMedia.isOffline) {
      console.warn('Offline video playback error intercepted gracefully:', e);
      if (loader) loader.classList.remove('active');
      return;
    }

    // If player is closing, ignoring errors, changing audio track, or iframe embed player is active, DO NOT attempt fallback retry!
    if (videoPlayer._isClosing || videoPlayer._ignoreErrors || videoPlayer._isChangingTrack || !appState.currentMedia || (embedFrame && embedFrame.style.display === 'block') || videoPlayer.style.display === 'none') {
      return;
    }

    // Ignore aborted streams (e.g., when changing tracks, src or seeking)
    if (videoPlayer.error && videoPlayer.error.code === 1) {
      console.log('Video error code 1 (MEDIA_ERR_ABORTED) ignored.');
      return;
    }

    const curEp = appState.currentEpisode;
    const curM = appState.currentMedia;

    // Live TV Auto-Switch to alternate server (Proxy / Direct / TS)
    if (curM && curM.type === 'liveTv') {
      const servers = curM.servers || [];
      const curIdx = appState.activeServerIndex || 0;
      if (curIdx + 1 < servers.length) {
        const nextServer = servers[curIdx + 1];
        console.log(`Live TV stream error on server ${curIdx + 1}, auto-switching to server ${curIdx + 2}:`, nextServer.name);
        appState.activeServerIndex = curIdx + 1;
        showToast(`⚡ লাইভ চ্যানেল সার্ভার ${curIdx + 2}-এ সুইচ হচ্ছে...`);
        if (typeof renderServerPills === 'function') renderServerPills(curM);
        playStreamUrl(nextServer.url);
        return;
      }
      if (loader) loader.classList.remove('active');
      console.warn('Live TV channel stream load error across all servers.');
      showToast('এই লাইভ চ্যানেলটি লোড হতে সমস্যা হচ্ছে। অনুগ্রহ করে অন্য চ্যানেল সিলেক্ট করুন।', 4000);
      return;
    }

    console.error('Video load error, attempting silent self-healing fallback:', e);

    const rawUrl = getActiveEpisodeStream(curEp, appState.currentAudioTrack) || curEp?.streamUrl || curM?.streamUrl;

    const isIframeTarget = (u) => typeof u === 'string' && (
      u.includes('vidlink.pro') ||
      u.includes('autoembed') ||
      u.includes('multiembed') ||
      u.includes('vidsrc') ||
      u.includes('streamimdb')
    );

    if (isIframeTarget(rawUrl) || isIframeTarget(curM?.streamUrl)) {
      const embedUrl = isIframeTarget(rawUrl) ? rawUrl : curM.streamUrl;
      console.log('Switching video player to iframe embed player:', embedUrl);
      playStreamUrl(embedUrl);
      return;
    }

    if (!videoPlayer._retryCount) videoPlayer._retryCount = 0;

    // Retry seamlessly up to 3 times with silent self-renewing token retrieval
    if (videoPlayer._retryCount < 3 && (rawUrl || curM)) {
      videoPlayer._retryCount++;
      const resumeTime = videoPlayer._lastPlayhead || appState.pendingSeekTime || (videoPlayer.currentTime > 0 ? videoPlayer.currentTime : 0);
      console.log(`[Auto-Renew Stream] Retrying at ${resumeTime.toFixed(1)}s (attempt ${videoPlayer._retryCount}/3)...`);

      const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
      let targetUrl = rawUrl ? (rawUrl.startsWith('http') ? rawUrl : `${apiBase}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`) : '';

      // Moviebox Dynamic Token Self-Renewal Handler: strictly validates numeric 15-21 digit subject IDs
      const rawCandidate = curM?.subjectId || curM?.mbSubjectId || (curM?.id && curM.id.startsWith('mb-s-') ? curM.id.replace('mb-s-', '') : (curM?.id && curM.id.startsWith('mb-m-') ? curM.id.replace('mb-m-', '').replace(/-hindi$/, '') : null));
      const validNumericSId = (rawCandidate && /^\d{15,21}$/.test(String(rawCandidate).trim())) ? String(rawCandidate).trim() : null;

      const isMovieBox = (targetUrl && targetUrl.includes('/api/moviebox/stream')) || Boolean(validNumericSId);

      if (isMovieBox) {
        let streamApiUrl = targetUrl;
        if (!streamApiUrl || !streamApiUrl.includes('/api/moviebox/stream')) {
          const sId = validNumericSId;
          const dPath = curM?.detailPath || curM?.mbDetailPath || curM?.movieboxDetailPath || '';
          const se = appState.currentSeason || 0;
          const ep = appState.currentEpisodeNumber || 0;
          const q = appState.selectedQuality || 720;
          if (sId) {
            streamApiUrl = `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${se}&ep=${ep}&q=${q}`;
          }
        }

        if (streamApiUrl) {
          const renewJsonUrl = streamApiUrl + (streamApiUrl.includes('?') ? '&' : '?') + '_renew=' + Date.now() + '&json=1';
          try {
            const resp = await fetch(renewJsonUrl, { cache: 'no-store' });
            const data = await resp.json();
            if (data && (data.streamUrl || data.directUrl)) {
              const freshStream = data.streamUrl || data.directUrl;
              console.log('⚡ Successfully renewed expired MovieBox stream token:', freshStream);
              videoPlayer.src = freshStream;
              const onMetadata = () => {
                videoPlayer.removeEventListener('loadedmetadata', onMetadata);
                videoPlayer.removeEventListener('canplay', onMetadata);
                try {
                  if (resumeTime > 0) videoPlayer.currentTime = resumeTime;
                } catch (err) {}
                videoPlayer.play().catch(() => {});
                if (loader) loader.classList.remove('active');
                if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
              };
              videoPlayer.addEventListener('loadedmetadata', onMetadata, { once: true });
              videoPlayer.addEventListener('canplay', onMetadata, { once: true });
              videoPlayer.load();
              videoPlayer.play().catch(() => {});
              return;
            }
          } catch (renewErr) {
            console.warn('[Auto-Renew] Failed to fetch fresh stream JSON:', renewErr);
          }
        }
      }

      // Generic proxy fallback
      const proxyUrl = targetUrl.includes('/api/stream') 
        ? `${targetUrl}&_renew=${Date.now()}` 
        : `${apiBase}/api/stream?url=${encodeURIComponent(targetUrl)}&_renew=${Date.now()}`;

      videoPlayer.src = proxyUrl;
      const onLoaded = () => {
        videoPlayer.removeEventListener('loadedmetadata', onLoaded);
        videoPlayer.removeEventListener('canplay', onLoaded);
        try { if (resumeTime > 0) videoPlayer.currentTime = resumeTime; } catch(err) {}
        videoPlayer.play().catch(() => {});
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      };
      videoPlayer.addEventListener('loadedmetadata', onLoaded, { once: true });
      videoPlayer.addEventListener('canplay', onLoaded, { once: true });
      videoPlayer.load();
      videoPlayer.play().catch(() => {});
      return;
    }

    if (loader) loader.classList.remove('active');
    console.warn('Stream failed after silent retries.');
    showToast('Playback error. Please check your internet connection and try again.');
  });

  // Handle native HTML5 bottom control bar fullscreen button events
  const onNativeFsChange = () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (isFs && !document.body.classList.contains('is-fullscreen')) {
      enterFullscreenMode({ skipRotate: false });
    } else if (!isFs && document.body.classList.contains('is-fullscreen') && (!window.AndroidApp || !window.AndroidApp.isCustomViewActive())) {
      exitFullscreenMode({ skipRotate: false });
    }
  };

  document.addEventListener('fullscreenchange', onNativeFsChange);
  document.addEventListener('webkitfullscreenchange', onNativeFsChange);

  videoPlayer.addEventListener('webkitbeginfullscreen', () => {
    enterFullscreenMode({ skipRotate: false });
  });

  videoPlayer.addEventListener('webkitendfullscreen', () => {
    if (!window.AndroidApp || !window.AndroidApp.isCustomViewActive()) {
      exitFullscreenMode({ skipRotate: false });
    }
  });

  // Device orientation change fallback if screen.orientation changes outside AndroidApp
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', () => {
      const isPlayerOpen = document.getElementById('playerOverlay')?.classList.contains('open');
      if (!isPlayerOpen) return;
      const type = screen.orientation.type || '';
      if (type.includes('landscape') && !document.body.classList.contains('is-fullscreen')) {
        enterFullscreenMode({ skipRotate: true });
      } else if (type.includes('portrait') && document.body.classList.contains('is-fullscreen')) {
        exitFullscreenMode({ skipRotate: true });
      }
    });
  }
}

// Close Video Player Overlay
function closePlayer() {
  setScreenWakeState(false);
  if (typeof stopWatchTimeTracker === 'function') {
    stopWatchTimeTracker();
  }
  try {
    if (typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress();
    }
  } catch (e) {}

  const overlay = document.getElementById('playerOverlay');
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const embedFrame = document.getElementById('mainEmbedPlayer');

  if (embedFrame) {
    embedFrame.src = '';
    embedFrame.style.display = 'none';
  }
  if (videoPlayer) {
    videoPlayer.style.display = 'block';
  }

  exitFullscreenMode();
  document.body.classList.remove('player-open');
  document.body.classList.remove('is-livetv');

  if (videoPlayer) {
    try {
      videoPlayer.pause();
      videoPlayer.removeAttribute('src');
      videoPlayer.load();
    } catch (_) {}
  }

  if (appState.viewsPollTimer) {
    clearInterval(appState.viewsPollTimer);
    appState.viewsPollTimer = null;
  }
  appState.currentSessionTrackedId = null;

  // Restore phone screen brightness back to normal system brightness
  restoreSystemBrightness();

  if (singleTapTimer) {
    clearTimeout(singleTapTimer);
    singleTapTimer = null;
  }
  if (gestureHudTimer) {
    clearTimeout(gestureHudTimer);
    gestureHudTimer = null;
  }
  if (seekDebounceTimer) {
    clearTimeout(seekDebounceTimer);
    seekDebounceTimer = null;
  }
  if (window.videoStreamColdStartTimer) {
    clearTimeout(window.videoStreamColdStartTimer);
    window.videoStreamColdStartTimer = null;
  }

  isPlayerLocked = false;
  const lsUi = document.getElementById('landscapePlayerUI');
  if (lsUi) {
    lsUi.classList.remove('is-locked');
    lsUi.classList.remove('controls-hidden');
  }
  const topHeader = document.getElementById('playerTopHeader');
  if (topHeader) topHeader.classList.remove('controls-hidden');
  const ptBottom = document.getElementById('portraitBottomBar');
  if (ptBottom) ptBottom.classList.remove('controls-hidden');

  // 1. Fully destroy HLS & DASH instances
  if (window.activeHlsPlayer) {
    try {
      window.activeHlsPlayer.stopLoad();
      window.activeHlsPlayer.detachMedia();
      window.activeHlsPlayer.destroy();
    } catch (e) {}
    window.activeHlsPlayer = null;
  }
  if (window.activeDashPlayer) {
    try { window.activeDashPlayer.reset(); } catch (e) {}
    window.activeDashPlayer = null;
  }

  // 2. Terminate iframe embed
  if (embedFrame) {
    embedFrame.src = 'about:blank';
    embedFrame.removeAttribute('src');
    embedFrame.style.display = 'none';
  }

  // 3. Terminate HTML5 video player completely
  if (videoPlayer) {
    videoPlayer._isClosing = true;
    videoPlayer.pause();
    videoPlayer.src = '';
    videoPlayer.removeAttribute('src');
    try { videoPlayer.srcObject = null; } catch(e) {}
    videoPlayer.load();
    setTimeout(() => {
      if (videoPlayer) videoPlayer._isClosing = false;
    }, 400);
  }

  appState.currentMedia = null;
  appState.currentEpisode = null;
  appState.streamSeekOffset = 0;
  appState.pendingSeekTime = null;

  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.setProperty('display', 'none', 'important');
  }
}

// Open "More details" Sheet Modal (Screenshot 2 Match with TMDB Data)
function openDetailsSheet(customMedia = null) {
  const media = customMedia || appState.currentMedia;
  if (!media) return;

  const overlay = document.getElementById('moreDetailsOverlay');
  const content = document.getElementById('detailsSheetContent');
  if (!overlay || !content) return;

  const defaultCast = [
    { name: "Hwang Jung-min", character: "Jeon Doo-gwang", photo: "https://image.tmdb.org/t/p/w185/hKF1uh0iEfuZlBE79CXPw415qyn.jpg" },
    { name: "Jung Woo-sung", character: "Lee Tae-shin", photo: "https://image.tmdb.org/t/p/w185/tI0ANQSwcOBfQUeHgfcwn7VmHRO.jpg" },
    { name: "Lee Sung-min", character: "Jung Sang-ho", photo: "https://image.tmdb.org/t/p/w185/6CjxjYvZBuvbAQTcuoPb8EeVrUI.jpg" },
    { name: "Park Hae-joon", character: "Roh Tae-geon", photo: "https://image.tmdb.org/t/p/w185/v8N9oQpC115G7kEa3nIq6v0o5U6.jpg" },
    { name: "Kim Sung-kyun", character: "Kim Jun-yeop", photo: "https://image.tmdb.org/t/p/w185/hKF1uh0iEfuZlBE79CXPw415qyn.jpg" }
  ];

  let cast = [];
  if (Array.isArray(media.cast) && media.cast.length > 0) {
    cast = media.cast;
  } else if (typeof media.cast === 'string' && media.cast.trim()) {
    cast = media.cast.split(',').map(name => ({
      name: name.trim(),
      character: 'Cast',
      photo: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'
    }));
  } else {
    cast = defaultCast;
  }

  const rating = media.imdbRating || media.rating || '8.1';
  const genre = media.genre ? media.genre.split(',')[0].trim() : (media.genres ? media.genres.split(',')[0].trim() : 'Drama');
  const country = media.country || 'United States';
  const year = media.year || '2026';
  const descriptionText = media.description || media.overview || 'Full movie & TV series details fetched from TMDB database.';
  const displayTitle = (media.title || '').includes('[Hindi]') ? media.title : `${media.title || 'Untitled'} [Hindi]`;

  content.innerHTML = `
    <div class="details-media-head">
      <div class="details-poster-wrap">
        <img src="${media.poster}" alt="${media.title}" class="details-media-poster">
        <div class="poster-zoom-btn"><i class="fa-solid fa-magnifying-glass-plus"></i></div>
      </div>
      <div class="details-media-meta-wrap">
        <div class="details-media-title">${displayTitle}</div>
        <div class="details-meta-line">
          <i class="fa-solid fa-film"></i>
          <span class="star-rating"><i class="fa-solid fa-star"></i> ${rating}</span>
          <span>${year}</span>
          <span>${country}</span>
          <span>${genre}</span>
        </div>
        <div style="display: flex; gap: 8px; align-items: center; margin-top: 10px;">
          <button class="details-sheet-play-btn" style="flex: 1;" onclick="closeDetailsSheet(); openPlayer(appState.currentMedia);"><i class="fa-solid fa-play"></i> Watch Now</button>
          <button class="details-sheet-watchlist-btn" id="detailsWatchlistBtn" onclick="toggleCurrentMediaWatchlist()" title="Add to Watchlist" style="background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 12px; color: #fff; padding: 10px 14px; cursor: pointer; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; transition: all 0.2s;">
            <i class="${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(media.id)) ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark'}" style="color: ${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(media.id)) ? '#ff3366' : '#fff'};"></i>
            <span>${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(media.id)) ? 'Saved' : 'Watchlist'}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="details-section-label">Info</div>
    <div class="details-overview-text">
      ${descriptionText}
    </div>

    <div class="details-section-label">Starring (${cast.length})</div>
    <div class="starring-scroll-row">
      ${cast.map(c => `
        <div class="cast-card">
          <div class="cast-photo-wrap">
            <img src="${c.photo}" alt="${c.name}" class="cast-photo-img" onerror="this.src='https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'">
          </div>
          <div class="cast-actor-name">${c.name}</div>
          <div class="cast-character-name">${c.character || 'Cast'}</div>
        </div>
      `).join('')}
    </div>
  `;

  overlay.classList.add('open');
  try {
    history.pushState({ screen: 'details' }, '');
  } catch (e) {}
}

function closeDetailsSheet(e) {
  if (e && e.target !== document.getElementById('moreDetailsOverlay') && !e.target.closest('.sheet-close-btn')) {
    return;
  }
  const overlay = document.getElementById('moreDetailsOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.setProperty('display', 'none', 'important');
  }
}

// Render "For You" Recommendations
function renderForYouRecommendations() {
  const container = document.getElementById('forYouGrid');
  const allItems = [...(appState.content.movies || []), ...(appState.content.series || [])];
  
  // Shuffle or slice
  const recs = allItems.slice(0, 6);
  container.innerHTML = recs.map(item => `
    <div class="media-card" onclick='openPlayerById("${item.type || 'movie'}", "${item.id}")'>
      <div class="card-poster-wrap">
        <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy">
        ${getCardBadgeLeft(item)}
        ${getCardBadgeRightHtml(item, item.type === 'series' ? 'Series' : 'Movie')}
        <div class="card-play-hover">
          <div class="card-play-circle"><i class="fa-solid fa-play"></i></div>
        </div>
      </div>
      <div class="card-title">${item.title}</div>
      <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.1'}</div>
    </div>
  `).join('');
}

// Render Coming Soon Sub-Tab inside player
function renderComingSoonSubTab() {
  const container = document.getElementById('comingSoonSubTabGrid');
  if (!container) return;
  const upcomingItems = appState.content.upcoming || [];

  if (upcomingItems.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 40px 16px; color: var(--text-muted);">
        <i class="fa-solid fa-clock-rotate-left" style="font-size: 28px; margin-bottom: 10px; color: #ffaa00;"></i>
        <p style="font-size: 13px;">No upcoming titles scheduled right now.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = upcomingItems.map(item => `
    <div class="media-card" onclick='openUpcomingBookingModal("${item.id}")'>
      <div class="card-poster-wrap">
        <img src="${item.poster || item.cover || 'assets/fobs_logo.png'}" alt="${item.title}" class="card-poster-img" loading="lazy">
        <span class="card-badge-left">${item.releaseDate ? item.releaseDate.substring(0, 7) : (item.year || '2026')}</span>
        <span class="card-badge-right badge-upcoming"><i class="fa-solid fa-clock"></i> SOON</span>
        <div class="card-play-hover">
          <div class="card-play-circle" style="background: rgba(255, 170, 0, 0.9);"><i class="fa-solid fa-bell"></i></div>
        </div>
      </div>
      <div class="card-title">${item.title}</div>
      <div class="card-meta" style="color: #ffaa00; font-size: 11px;">Pre-Book Available</div>
    </div>
  `).join('');
}

// Sub-tabs (For you vs Comments)
function switchSubTab(subTab) {
  const isForYou = (subTab === 'foryou');
  const forYouBtn = document.getElementById('forYouTabBtn');
  const commentsBtn = document.getElementById('commentsTabBtn') || document.getElementById('comingSoonTabBtn');
  const forYouView = document.getElementById('forYouView');
  const commentsView = document.getElementById('commentsView') || document.getElementById('comingSoonView');

  if (forYouBtn) forYouBtn.classList.toggle('active', isForYou);
  if (commentsBtn) commentsBtn.classList.toggle('active', !isForYou);

  if (forYouView) forYouView.classList.toggle('active', isForYou);
  if (commentsView) commentsView.classList.toggle('active', !isForYou);

  if (!isForYou && appState.currentMedia) {
    loadMediaComments(appState.currentMedia.id);
  }
}

// ============================================================
// REAL-TIME COMMENTS & PHOTO UPLOAD SYSTEM
// ============================================================

let selectedCommentImageData = null;

// Escape text for safety
function escapeCommentHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Format relative timestamp
function formatCommentTime(dateString) {
  if (!dateString) return 'Just now';
  const now = new Date();
  const past = new Date(dateString);
  const diffSec = Math.floor((now - past) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return past.toLocaleDateString();
}

// Load comments for currently active media
async function loadMediaComments(mediaId) {
  if (!mediaId) return;
  const feedList = document.getElementById('commentsFeedList');
  const countBadge = document.getElementById('commentsCountBadge');
  if (!feedList) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/comments/${encodeURIComponent(mediaId)}`);
    const data = await res.json();
    const comments = (data && data.success && Array.isArray(data.comments)) ? data.comments : [];

    if (countBadge) countBadge.textContent = comments.length;

    if (comments.length === 0) {
      feedList.innerHTML = `
        <div class="comments-empty-state">
          <i class="fa-regular fa-comment-dots"></i>
          <h4>No comments yet</h4>
          <p>Be the first to share your review or thoughts about this!</p>
        </div>
      `;
      return;
    }

    // Render list
    feedList.innerHTML = comments.map(c => {
      const avatarUrl = c.userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80';
      const timeStr = formatCommentTime(c.createdAt);
      const textHtml = escapeCommentHtml(c.text);
      const imgHtml = c.imageUrl ? `
        <div class="comment-attached-image-wrap" onclick="openCommentLightbox('${c.imageUrl.replace(/'/g, "\\'")}')">
          <img src="${c.imageUrl}" alt="Attachment" class="comment-attached-image" loading="lazy">
          <span class="comment-img-zoom-hint"><i class="fa-solid fa-magnifying-glass-plus"></i> View</span>
        </div>
      ` : '';

      const repliesHtml = (Array.isArray(c.replies) && c.replies.length > 0) ? `
        <div class="comment-admin-replies" style="margin-top: 8px; border-left: 2px solid #00f2fe; padding-left: 8px;">
          ${c.replies.map(r => `
            <div class="comment-reply-item" style="background: rgba(0,242,254,0.06); border-radius: 6px; padding: 6px 10px; margin-top: 4px;">
              <div style="font-size: 11px; font-weight: 700; color: #00f2fe; display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-shield-halved"></i> ${escapeCommentHtml(r.author || 'FOBS Admin')}
                <span style="font-size: 10px; color: #94a3b8; font-weight: 400;">${r.createdAt ? new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
              </div>
              <div style="font-size: 12px; color: #e2e8f0; margin-top: 2px;">${escapeCommentHtml(r.text)}</div>
            </div>
          `).join('')}
        </div>
      ` : '';

      return `
        <div class="comment-card-item" id="comment-card-${c.id}">
          <img src="${avatarUrl}" alt="${escapeCommentHtml(c.userName)}" class="comment-avatar" onerror="this.src='https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'">
          <div class="comment-content-wrap">
            <div class="comment-header-row">
              <span class="comment-author-name">${escapeCommentHtml(c.userName || 'Viewer')}</span>
              <span class="comment-time-stamp">${timeStr}</span>
            </div>
            ${textHtml ? `<div class="comment-text-body">${textHtml}</div>` : ''}
            ${repliesHtml}
            ${imgHtml}
            <div class="comment-actions-row">
              <button class="comment-like-btn" type="button" onclick="likeMediaComment('${c.id}', this)">
                <i class="fa-regular fa-heart"></i>
                <span class="comment-like-count">${c.likes || 0}</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.warn('Failed to load media comments:', err.message);
  }
}

// When user taps comment input
function handleCommentInputFocus() {
  const notice = document.getElementById('commentLoginNotice');
  if (!currentUser) {
    if (notice) notice.style.display = 'flex';
    showToast('Please sign in with Google to post comments 🔐');
    triggerGoogleLogin();
  } else {
    if (notice) notice.style.display = 'none';
  }
}

// When picture is selected via file input
function handleCommentImageSelected(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const notice = document.getElementById('commentLoginNotice');
  if (!currentUser) {
    event.target.value = '';
    if (notice) notice.style.display = 'flex';
    showToast('Please sign in with Google to attach photos 🔐');
    triggerGoogleLogin();
    return;
  }

  if (notice) notice.style.display = 'none';

  if (!file.type.startsWith('image/')) {
    showToast('Please select a valid image file');
    event.target.value = '';
    return;
  }

  // Max size limit: 8MB
  if (file.size > 8 * 1024 * 1024) {
    showToast('Image size should be less than 8MB');
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const maxDim = 1200;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      selectedCommentImageData = canvas.toDataURL('image/jpeg', 0.85);

      const previewImg = document.getElementById('commentImgPreview');
      const previewBox = document.getElementById('commentImgPreviewBox');
      if (previewImg) previewImg.src = selectedCommentImageData;
      if (previewBox) previewBox.style.display = 'flex';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Remove attached photo
function removeCommentImage() {
  selectedCommentImageData = null;
  const fileInput = document.getElementById('commentFileInput');
  if (fileInput) fileInput.value = '';
  const previewBox = document.getElementById('commentImgPreviewBox');
  if (previewBox) previewBox.style.display = 'none';
  const previewImg = document.getElementById('commentImgPreview');
  if (previewImg) previewImg.src = '';
}

// Submit Comment
async function handleCommentSubmit(event) {
  if (event) event.preventDefault();

  const notice = document.getElementById('commentLoginNotice');
  if (!currentUser) {
    if (notice) notice.style.display = 'flex';
    showToast('Please sign in with Google to post comments 🔐');
    triggerGoogleLogin();
    return;
  }

  if (notice) notice.style.display = 'none';

  if (!appState.currentMedia) {
    showToast('No active movie or series selected');
    return;
  }

  const textInput = document.getElementById('commentTextInput');
  const commentText = textInput ? textInput.value.trim() : '';

  if (!commentText && !selectedCommentImageData) {
    showToast('Please write a comment or attach a picture ✍️');
    return;
  }

  const sendBtn = document.getElementById('commentSendBtn');
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  }

  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const mediaId = appState.currentMedia.id;
    const res = await fetch(`${API_BASE_URL}/api/comments/${encodeURIComponent(mediaId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        userId: currentUser.googleId || 'user',
        userName: currentUser.name || 'Viewer',
        userAvatar: currentUser.picture || '',
        text: commentText,
        imageUrl: selectedCommentImageData || ''
      })
    });

    const result = await res.json();
    if (res.ok && result.success) {
      if (textInput) textInput.value = '';
      removeCommentImage();
      showToast('Comment posted! 💬');
      await loadMediaComments(mediaId);
    } else {
      showToast(result.error || 'Failed to post comment');
    }
  } catch (err) {
    console.error('Post comment error:', err);
    showToast('Error posting comment. Please try again.');
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i>';
    }
  }
}

// Like Comment
async function likeMediaComment(commentId, btnElement) {
  if (!appState.currentMedia || !commentId) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/comments/${encodeURIComponent(appState.currentMedia.id)}/${encodeURIComponent(commentId)}/like`, {
      method: 'POST'
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (btnElement) {
        const countSpan = btnElement.querySelector('.comment-like-count');
        if (countSpan) countSpan.textContent = data.likes;
        btnElement.classList.add('liked');
        const heartIcon = btnElement.querySelector('i');
        if (heartIcon) {
          heartIcon.classList.remove('fa-regular');
          heartIcon.classList.add('fa-solid');
        }
      }
    }
  } catch (err) {
    console.warn('Like comment failed:', err.message);
  }
}

// Fullscreen Image Lightbox
function openCommentLightbox(imageUrl) {
  if (!imageUrl) return;
  const modal = document.getElementById('commentImageLightbox');
  const img = document.getElementById('commentLightboxImg');
  if (img) img.src = imageUrl;
  if (modal) modal.style.display = 'flex';
}

function closeCommentLightbox(event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const modal = document.getElementById('commentImageLightbox');
  if (modal) modal.style.display = 'none';
  const img = document.getElementById('commentLightboxImg');
  if (img) img.src = '';
}


// ============================================================
// FULLY ACTIVE OFFLINE VIDEO DOWNLOAD ENGINE
// Quality selection (1080P/720P/480P), LocalStorage Persistence & Downloads Tab
// ============================================================

let currentDownloadQuality = '480P';
let currentDownloadSize = '140 MB';

// Serial Download Queue Engine (processes episodes 1-by-1 at full speed)
const fobsDownloadQueue = {
  isProcessing: false,
  _lastProcessStart: 0,
  async processNext() {
    const now = Date.now();
    const list = getStoredDownloadsList();
    const activeTasks = window.activeDownloadTasks || {};
    const isJsActive = Object.values(activeTasks).some(t => t && t.isDownloading && !t.isPaused);
    const isStoredActive = list.some(d => d && d.status === 'downloading' && !d.paused && (Date.now() - (d._lastActivity || 0) < 60000));
    const isAnyActive = isJsActive || isStoredActive;

    if (this.isProcessing && !isAnyActive && (now - (this._lastProcessStart || 0) > 30000)) {
      console.warn('Resetting stuck fobsDownloadQueue lock');
      this.isProcessing = false;
    }
    if (this.isProcessing) return;
    if (isAnyActive) return;

    const nextQueued = list.find(d => d && d.status === 'queued');
    if (!nextQueued) {
      this.isProcessing = false;
      return;
    }

    this.isProcessing = true;
    this._lastProcessStart = Date.now();
    try {
      await downloadMedia(nextQueued.url, nextQueued.title, nextQueued.options || {}, nextQueued.id);
    } catch (e) {
      console.warn('Queue item failed or paused:', e);
    } finally {
      this.isProcessing = false;
    }
  },
  enqueue(item) {
    const list = getStoredDownloadsList();
    const existingIdx = list.findIndex(d => d && d.id === item.id);
    if (existingIdx !== -1) {
      list[existingIdx] = { ...list[existingIdx], ...item, status: 'queued' };
    } else {
      list.push({ ...item, status: 'queued' });
    }
    localStorage.setItem('fobs_downloads', JSON.stringify(list));
    renderDownloadsList();
    setTimeout(() => this.processNext(), 150);
  }
};
window.fobsDownloadQueue = fobsDownloadQueue;

window.addEventListener('online', () => {
  if (window.fobsDownloadQueue) window.fobsDownloadQueue.processNext();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && window.fobsDownloadQueue) {
    window.fobsDownloadQueue.processNext();
  }
});

// Helper: Compute realistic dynamic episode size (deterministic variation per episode)
function computeDynamicEpisodeSize(qNum, epNum, isMovie, durationMins = 0) {
  const r = parseInt(qNum, 10) || 480;
  if (isMovie) {
    let baseMb = r >= 1080 ? 1250 : (r >= 720 ? 680 : 380);
    const hash = Math.sin((epNum || 1) * 313 + r * 17) * 10000;
    const variance = ((hash - Math.floor(hash)) * 0.2) - 0.1;
    const estMb = Math.round(baseMb * (1 + variance));
    return {
      bytes: estMb * 1024 * 1024,
      text: estMb >= 1024 ? `~${(estMb / 1024).toFixed(2)} GB` : `~${estMb} MB`
    };
  }

  let baseMb;
  if (r >= 1080) baseMb = 390;
  else if (r >= 720) baseMb = 240;
  else if (r >= 480) baseMb = 145;
  else baseMb = 120;

  const hash = Math.sin((epNum || 1) * 997 + r * 13) * 10000;
  const varianceFactor = ((hash - Math.floor(hash)) * 0.28) - 0.14;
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

function getEpisodeEstimatedSize(quality, ep = null, idx = 0) {
  if (ep && ep.realSizeText) {
    return ep.realSizeText;
  }
  if (ep && (ep.size || ep.fileSize)) {
    return ep.size || ep.fileSize;
  }
  const qNum = parseInt(quality, 10) || 480;
  const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? (idx + 1)) : (idx + 1);
  const duration = ep?.duration ? parseInt(ep.duration, 10) : 0;
  return computeDynamicEpisodeSize(qNum, epNum, false, duration).text;
}
function getEpisodeEstimatedBytes(quality) {
  if (quality === '1080P') return 480 * 1024 * 1024;
  if (quality === '720P') return 260 * 1024 * 1024;
  return 135 * 1024 * 1024;
}

// Switch Quality in Batch Modal (480P / 720P / 1080P)
function switchBatchQuality(quality) {
  currentDownloadQuality = quality || '480P';
  const qNum = parseInt(currentDownloadQuality, 10) || 480;

  // 1. Update quality tabs styling
  document.querySelectorAll('#dlQualityTabs .dl-q-tab').forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('data-quality') === currentDownloadQuality);
  });

  // 2. Update movie quality items if present
  document.querySelectorAll('#dlSingleMovieQualityList .dl-quality-item').forEach(item => {
    const isSel = item.getAttribute('data-quality') === currentDownloadQuality;
    item.classList.toggle('active', isSel);
    const radio = item.querySelector('.dl-q-radio i');
    if (radio) radio.className = isSel ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle';
  });

  const previewMeta = document.getElementById('dlPreviewMeta');
  const media = appState.currentMedia;
  const isHindi = (media?.title?.toLowerCase().includes('hindi') || (appState.currentAudioTrack && appState.currentAudioTrack.toLowerCase().includes('hindi')));
  const dubLabel = isHindi ? 'Hindi Dubbed' : (media?.dubLanguage || 'Original Audio');
  if (previewMeta) {
    previewMeta.innerText = `${dubLabel} • ${currentDownloadQuality} ${qNum >= 1080 ? 'Full HD' : (qNum >= 720 ? 'HD' : 'SD')}`;
  }

  // 3. Re-filter and render items (works identically for series episodes and movies!)
  const batchState = appState._batchDownload;
  renderBatchEpisodesList(batchState?.season || (batchState?.isSeries ? 1 : 0));
}
window.switchBatchQuality = switchBatchQuality;

async function fetchExactEpisodesSizes(media, seasonNum) {
  if (!media) return;
  const sId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '') : null) || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || '';
  const dPath = media.detailPath || media.mbDetailPath || '';
  if (!sId) return;

  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));
  const seParam = isSeries ? (seasonNum || 1) : 0;
  const typeParam = isSeries ? '' : '&type=movie';
  const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

  try {
    const res = await fetch(`${apiBase}/api/moviebox/episodes-info?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seParam}${typeParam}&_t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
      media._episodesInfo = data.episodes;
      if (typeof window.filterDownloadEpisodesModal === 'function') {
        window.filterDownloadEpisodesModal();
      } else {
        renderBatchEpisodesList(seasonNum);
      }
    }
  } catch (err) {
    console.warn('Fetch exact episode sizes error:', err.message);
  }
}
window.fetchExactEpisodesSizes = fetchExactEpisodesSizes;

// Render Episodes List inside Batch Modal (All qualities 480P / 720P / 1080P always available)
function renderBatchEpisodesList(seasonNum) {
  const media = appState.currentMedia;
  if (!media) return;

  const scrollList = document.getElementById('dlEpisodesScrollList');
  if (!scrollList) return;

  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));

  // Resolve episodes or movie item
  let allEpisodes = [];
  if (isSeries) {
    if (typeof getActiveSeasonEpisodes === 'function') {
      allEpisodes = getActiveSeasonEpisodes(media) || [];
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

  const curQ = currentDownloadQuality || '480P';
  const qNum = parseInt(curQ, 10) || 480;
  const episodesInfo = (media && media._episodesInfo) || [];

  // All episodes and movies are ALWAYS available to download in 480P, 720P, 1080P!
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

  const selectedSet = new Set(preparedEpisodes.map((_, i) => i));
  appState._batchDownload = {
    media,
    isSeries,
    season: seasonNum,
    episodes: preparedEpisodes,
    selected: selectedSet
  };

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

  updateBatchSelectedSummary();
  fetchExactEpisodesSizes(media, isSeries ? seasonNum : 0);
}
window.renderBatchEpisodesList = renderBatchEpisodesList;

// Toggle Individual Episode Selection
function toggleBatchEpisode(index, ev) {
  const batchState = appState._batchDownload;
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
  const itemEl = document.getElementById(`dl_ep_item_${index}`);
  if (itemEl) itemEl.classList.toggle('selected', isChecked);
  if (chkEl) chkEl.checked = isChecked;

  const selectAllChk = document.getElementById('dlSelectAllCheckbox');
  if (selectAllChk && batchState.episodes) {
    selectAllChk.checked = (batchState.selected.size === batchState.episodes.length && batchState.episodes.length > 0);
  }

  updateBatchSelectedSummary();
}
window.toggleBatchEpisode = toggleBatchEpisode;

// Toggle Select All Episodes
function toggleSelectAllEpisodes(checked) {
  const batchState = appState._batchDownload;
  if (!batchState || !batchState.episodes) return;

  if (checked) {
    batchState.selected = new Set(batchState.episodes.map((_, i) => i));
  } else {
    batchState.selected.clear();
  }

  batchState.episodes.forEach((_, idx) => {
    const itemEl = document.getElementById(`dl_ep_item_${idx}`);
    const chkEl = document.getElementById(`dl_ep_chk_${idx}`);
    if (itemEl) itemEl.classList.toggle('selected', checked);
    if (chkEl) chkEl.checked = checked;
  });

  updateBatchSelectedSummary();
}
window.toggleSelectAllEpisodes = toggleSelectAllEpisodes;

// Switch Season inside Batch Downloader
function switchBatchSeason(seasonNum) {
  document.querySelectorAll('#dlSeasonSelector .dl-season-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.getAttribute('data-season'), 10) === seasonNum);
  });
  renderBatchEpisodesList(seasonNum);
}
window.switchBatchSeason = switchBatchSeason;

// Update Selected Summary & Download Button Text
function updateBatchSelectedSummary() {
  const batchState = appState._batchDownload;
  const summaryEl = document.getElementById('dlSelectedSummary');
  const btnText = document.getElementById('btnStartDownloadText');

  if (!batchState) {
    if (btnText) btnText.innerText = `ডাউনলোড শুরু করুন (${currentDownloadQuality})`;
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
        const qNum = parseInt(currentDownloadQuality, 10) || 480;
        const estMb = ep?.isMovie
          ? (qNum >= 1080 ? 1200 : (qNum >= 720 ? 650 : 380))
          : (qNum >= 1080 ? 750 : (qNum >= 720 ? 420 : 250));
        totalBytes += estMb * 1024 * 1024;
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
      btnText.innerText = `ডাউনলোড শুরু করুন (${currentDownloadQuality}) - ${sizeFormatted}`;
    }
  }
}

// Trigger Video Download Popup
function triggerDownload() {
  if (!appState.currentMedia) {
    openDownloadsView();
    showToast('Open any movie or series to download offline 📥');
    return;
  }

  const media = appState.currentMedia;
  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));
  
  let activeTitle = media.title;
  let activePoster = media.poster || 'assets/fobs_logo.png';

  // Default to 480P Data Saver
  currentDownloadQuality = currentDownloadQuality || '480P';

  const modal = document.getElementById('downloadOptionsModal');
  const headerTitle = document.getElementById('dlModalHeaderTitle');
  const previewTitle = document.getElementById('dlPreviewTitle');
  const previewPoster = document.getElementById('dlPreviewPoster');
  const previewMeta = document.getElementById('dlPreviewMeta');
  const seasonSelector = document.getElementById('dlSeasonSelector');
  const controlBar = document.getElementById('dlEpisodesControlBar');
  const scrollList = document.getElementById('dlEpisodesScrollList');
  const singleMovieQualityList = document.getElementById('dlSingleMovieQualityList');

  if (previewTitle) previewTitle.innerText = activeTitle;
  if (previewPoster) previewPoster.src = activePoster;

  const isHindi = (
    activeTitle.toLowerCase().includes('hindi') || 
    (appState.currentAudioTrack && appState.currentAudioTrack.toLowerCase().includes('hindi'))
  );
  const dubLabel = isHindi ? 'Hindi Dubbed' : (media.dubLanguage || 'Original Audio');
  const curQNum = parseInt(currentDownloadQuality, 10) || 480;
  if (previewMeta) previewMeta.innerText = `${dubLabel} • ${currentDownloadQuality} ${curQNum >= 1080 ? 'Full HD' : (curQNum >= 720 ? 'HD' : 'SD')}`;

  // Reset quality tabs to selected active quality
  document.querySelectorAll('#dlQualityTabs .dl-q-tab').forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('data-quality') === currentDownloadQuality);
  });

  const subjectId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '').replace(/-hindi$/, '') : null) || '';
  const detailPath = media.detailPath || media.mbDetailPath || '';

  // Hide old single movie static list - both series and movie now use unified batch UI!
  if (singleMovieQualityList) singleMovieQualityList.style.display = 'none';

  if (isSeries) {
    if (headerTitle) headerTitle.innerText = 'Download Episodes';

    // Season Selector
    if (seasonSelector) {
      if (media.seasons && media.seasons.length > 1) {
        seasonSelector.style.display = 'flex';
        const curSe = appState.currentSeason || 1;
        seasonSelector.innerHTML = media.seasons.map(s => {
          const sNum = s.seasonNumber || s.season || 1;
          return `<button type="button" class="dl-season-btn ${sNum === curSe ? 'active' : ''}" data-season="${sNum}" onclick="switchBatchSeason(${sNum})">Season ${sNum}</button>`;
        }).join('');
      } else {
        seasonSelector.style.display = 'none';
      }
    }

    if (controlBar) controlBar.style.display = 'flex';
    if (scrollList) scrollList.style.display = 'flex';

    renderBatchEpisodesList(appState.currentSeason || 1);
  } else {
    // Single Movie (matches series episodes style!)
    if (headerTitle) headerTitle.innerText = 'Download Movie';
    if (seasonSelector) seasonSelector.style.display = 'none';
    if (controlBar) controlBar.style.display = 'flex';
    if (scrollList) scrollList.style.display = 'flex';

    renderBatchEpisodesList(0);
  }

  appState._pendingDownload = {
    mediaId: media.id,
    title: activeTitle,
    poster: activePoster,
    subjectId,
    detailPath,
    isSeries
  };

  if (modal) {
    modal.style.display = 'flex';
    modal.offsetHeight; // Force reflow
    modal.classList.add('open');
  }
}
window.triggerDownload = triggerDownload;

function selectDownloadQuality(element) {
  if (!element) return;
  const q = element.getAttribute('data-quality') || '480P';
  switchBatchQuality(q);
}
window.selectDownloadQuality = selectDownloadQuality;

function closeDownloadOptionsModal(e) {
  if (e && e.target !== document.getElementById('downloadOptionsModal') && !e.target.closest('.sheet-close-btn')) {
    return;
  }
  const modal = document.getElementById('downloadOptionsModal');
  if (modal) {
    modal.classList.remove('open');
    setTimeout(() => {
      modal.style.display = 'none';
    }, 250);
  }
}
window.closeDownloadOptionsModal = closeDownloadOptionsModal;

// In-memory registry of active download tasks
const activeDownloadTasks = {};
window.activeDownloadTasks = activeDownloadTasks;

function releaseWakeLockIfNoActiveDownloads() {
  const isAnyActive = Object.values(activeDownloadTasks).some(t => t && t.isDownloading);
  if (!isAnyActive) {
    if (window.AndroidApp && typeof window.AndroidApp.releaseWakeLock === 'function') {
      try { window.AndroidApp.releaseWakeLock(); } catch(e) {}
    }
    if (appState._screenWakeLock) {
      try { appState._screenWakeLock.release(); } catch(e) {}
      appState._screenWakeLock = null;
    }
  }
}

// Confirm Download (Handles both Series Batch Queue and Single Movie)
function confirmBatchDownload() {
  const media = appState.currentMedia;
  if (!media) {
    closeDownloadOptionsModal();
    return;
  }

  const targetResNum = parseInt(currentDownloadQuality, 10) || 480;
  const batchState = appState._batchDownload;
  const subjectId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '').replace(/-hindi$/, '') : null) || '';
  const detailPath = media.detailPath || media.mbDetailPath || '';

  if (batchState && batchState.isSeries) {
    // Series Episodes Batch Download
    const selectedIndices = Array.from(batchState.selected || []).sort((a, b) => a - b);
    if (selectedIndices.length === 0) {
      showToast('অনুগ্রহ করে অন্তত ১টি পর্ব নির্বাচন করুন');
      return;
    }

    const seNum = batchState.season || appState.currentSeason || 1;
    const approxMb = targetResNum >= 1080 ? 520 : (targetResNum >= 720 ? 280 : 140);

    selectedIndices.forEach(idx => {
      const ep = batchState.episodes[idx];
      const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1)) : (idx + 1);
      const epTitle = ep?.title ? `${media.title} - ${ep.title}` : `${media.title} - S${seNum} Ep ${epNum}`;
      const epPoster = ep?.stillPath || media.poster || 'assets/fobs_logo.png';
      const taskId = `dl_${subjectId || media.id}_s${seNum}_e${epNum}_${currentDownloadQuality}`;
      const epRealSize = ep?.realSizeText || getEpisodeEstimatedSize(currentDownloadQuality, ep, idx);
      const epRealBytes = ep?.realSizeBytes || 0;
      const epRealQuality = ep?.realQuality || currentDownloadQuality;

      // Construct server stream URL with STRICT resolution matching
      const downloadEndpointUrl = `/api/moviebox/stream?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=${seNum}&ep=${epNum}&q=${targetResNum}`;

      fobsDownloadQueue.enqueue({
        id: taskId,
        mediaId: media.id,
        title: epTitle,
        poster: epPoster,
        quality: epRealQuality,
        resolution: parseInt(epRealQuality, 10) || targetResNum,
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
          quality: currentDownloadQuality,
          resolution: targetResNum,
          poster: epPoster,
          mediaId: media.id,
          season: seNum,
          episode: epNum,
          subjectId,
          detailPath,
          isSeries: true
        }
      });
    });

    closeDownloadOptionsModal();
    showToast(`📥 ${selectedIndices.length} টি পর্ব ডাউনলোডের সারিতে যুক্ত হয়েছে। একে একে ডাউনলোড শুরু হচ্ছে...`);
    openDownloadsView();
    return;
  }

  // Single Movie Download (with real size & resolution matching)
  const ep = batchState?.episodes?.[0];
  const movieTitle = media.title;
  const moviePoster = media.poster || 'assets/fobs_logo.png';
  const realSize = ep?.realSizeText || `~${targetResNum >= 1080 ? 950 : (targetResNum >= 720 ? 450 : 250)} MB`;
  const realBytes = ep?.realSizeBytes || 0;
  const realQuality = ep?.realQuality || currentDownloadQuality;
  const taskId = `dl_${subjectId || media.id}_movie_${realQuality}`;
  const downloadEndpointUrl = `/api/moviebox/stream?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=0&ep=0&q=${targetResNum}`;

  fobsDownloadQueue.enqueue({
    id: taskId,
    mediaId: media.id,
    title: movieTitle,
    poster: moviePoster,
    quality: realQuality,
    resolution: parseInt(realQuality, 10) || targetResNum,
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
      quality: realQuality,
      resolution: targetResNum,
      poster: moviePoster,
      mediaId: media.id,
      season: 0,
      episode: 0,
      subjectId,
      detailPath,
      isSeries: false
    }
  });

  closeDownloadOptionsModal();
  showToast(`📥 "${movieTitle}" (${realQuality}) ডাউনলোডের সারিতে যুক্ত হয়েছে`);
  openDownloadsView();
}
window.confirmBatchDownload = confirmBatchDownload;
window.confirmStartDownload = confirmBatchDownload; // backward compatibility

function updateDownloadProgress(id, percent, sizeText = '') {
  const bar = document.getElementById(`dl_progress_${id}`);
  const text = document.getElementById(`dl_status_${id}`);
  if (bar) bar.style.width = `${percent}%`;
  if (text) {
    text.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color: #00f2fe; margin-right: 4px;"></i> <span>Downloading... ${percent}% ${sizeText ? `(${sizeText})` : ''}</span>`;
    text.style.color = '#00f2fe';
  }
}

async function downloadMedia(url, title, options = {}, resumeExistingId = null) {
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch (e) {}
  }
  if (!url) return;

  const quality = options.quality || '480P';
  const poster = options.poster || 'assets/fobs_logo.png';
  const mediaId = options.mediaId || '';
  const downloadId = resumeExistingId || ('dl_' + Date.now());

  // High-performance Native Android Download Manager Route (10x faster, zero WebView freeze, direct disk stream)
  if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function') {
    const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
    const qNum = options.resolution || parseInt(quality, 10) || 480;
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');
    let proxiedDownloadUrl = url;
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

    let dlSeason = options.season || 1;
    let dlEpisode = options.episode || 1;
    let dlSubjectId = options.subjectId || (options.mediaId ? String(options.mediaId).replace(/^mb-[s|m]-/, '') : '');
    let dlDetailPath = options.detailPath || '';
    let dlIsSeries = options.isSeries || false;

    let cleanT = (options.cleanTitle || options.seriesTitle || title || '')
      .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
      .replace(/\s*-\s*Episode\s*\d+.*/i, '')
      .replace(/\s*-\s*Ep\s*\d+.*/i, '')
      .replace(/\s*-\s*Season\s*\d+.*/i, '')
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .trim();
    if (cleanT.includes(' - ')) cleanT = cleanT.split(' - ')[0].trim();

    const bnSubUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=bn`;
    const enSubUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=en`;

    const rawStorage = localStorage.getItem('fobs_downloads') || '[]';
    let downloads = [];
    try { downloads = JSON.parse(rawStorage); } catch (e) { downloads = []; }
    let currentItem = downloads.find(d => d.id === downloadId);
    if (!currentItem) {
      currentItem = {
        id: downloadId,
        mediaId,
        title,
        poster,
        quality,
        resolution: qNum,
        season: options.season,
        episode: options.episode,
        isSeries: options.isSeries,
        url: proxiedDownloadUrl,
        progress: 1,
        receivedBytes: 0,
        totalBytes: 0,
        sizeText: 'Connecting...',
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        status: 'downloading',
        statusText: 'Connecting...',
        options
      };
      downloads.unshift(currentItem);
    } else {
      currentItem.status = 'downloading';
      currentItem.statusText = 'Connecting...';
      currentItem.paused = false;
      currentItem.failed = false;
    }
    currentItem._lastActivity = Date.now();
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads.slice(0, 30)));
    renderDownloadsList();

    if (!resumeExistingId) {
      showToast(`📥 অফলাইন ডাউনলোড শুরু হয়েছে: "${title}" (${quality})`);
    } else {
      showToast(`▶️ ডাউনলোড আবার শুরু হয়েছে: "${title}"`);
    }

    window.AndroidApp.startNativeDownload(
      downloadId,
      proxiedDownloadUrl,
      title,
      poster || '',
      quality || '480P',
      options.season || 0,
      options.episode || 0,
      !!options.isSeries,
      bnSubUrl,
      enSubUrl,
      JSON.stringify(currentItem)
    );
    return;
  }

  // If already active, don't start duplicate
  if (activeDownloadTasks[downloadId] && activeDownloadTasks[downloadId].isDownloading) {
    showToast('ডাউনলোড ইতিমধ্যে চলমান রয়েছে');
    return;
  }

  const rawStorage = localStorage.getItem('fobs_downloads') || '[]';
  let downloads = [];
  try { downloads = JSON.parse(rawStorage); } catch (e) { downloads = []; }

  let currentItem = downloads.find(d => d.id === downloadId);
  if (!currentItem) {
    currentItem = {
      id: downloadId,
      mediaId,
      title,
      poster,
      quality,
      resolution: options.resolution || parseInt(quality, 10) || 480,
      season: options.season,
      episode: options.episode,
      isSeries: options.isSeries,
      url,
      progress: 1,
      receivedBytes: 0,
      totalBytes: 0,
      sizeText: 'Connecting...',
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      status: 'downloading',
      statusText: 'Connecting...',
      options
    };
    downloads.unshift(currentItem);
  } else {
    currentItem.status = 'downloading';
    currentItem.downloaded = false;
    currentItem.statusText = currentItem.progress > 0 ? `Downloading... ${currentItem.progress}%` : 'Connecting...';
    currentItem.failed = false;
    currentItem.paused = false;
    if (options && Object.keys(options).length > 0) currentItem.options = options;
  }
  localStorage.setItem('fobs_downloads', JSON.stringify(downloads.slice(0, 30)));
  renderDownloadsList();

  if (!resumeExistingId) {
    showToast(`📥 অফলাইন ডাউনলোড শুরু হয়েছে: "${title}" (${quality})`);
  } else {
    showToast(`▶️ ডাউনলোড আবার শুরু হয়েছে: "${title}"`);
  }

  // Keep CPU and background download alive even when screen is locked or turned off
  if (window.AndroidApp && typeof window.AndroidApp.acquireWakeLock === 'function') {
    try { window.AndroidApp.acquireWakeLock(title); } catch(e) {}
  }
  if ('wakeLock' in navigator) {
    try {
      if (!appState._screenWakeLock) {
        navigator.wakeLock.request('screen').then(wl => { appState._screenWakeLock = wl; }).catch(() => {});
      }
    } catch(e) {}
  }

  // Restore existing chunks if resuming
  let existingBlobChunks = [];
  let existingBytes = 0;
  if (activeDownloadTasks[downloadId] && activeDownloadTasks[downloadId].chunks) {
    existingBlobChunks = activeDownloadTasks[downloadId].chunks;
    existingBytes = activeDownloadTasks[downloadId].receivedBytes || 0;
  } else if (resumeExistingId) {
    try {
      const tempSaved = await getOfflineMedia('temp_' + downloadId);
      if (tempSaved && tempSaved.chunks) {
        existingBlobChunks = [tempSaved.chunks];
        // CRITICAL: Must be exact byte size of the chunks Blob on disk, NEVER estimated receivedBytes!
        existingBytes = (tempSaved.chunks instanceof Blob) ? tempSaved.chunks.size : (tempSaved.receivedBytes || 0);
      }
    } catch (tErr) {}
  }

  const priorRetries = activeDownloadTasks[downloadId]?._autoRetries || 0;
  const controller = new AbortController();
  activeDownloadTasks[downloadId] = {
    id: downloadId,
    controller,
    isDownloading: true,
    isPaused: false,
    _autoRetries: priorRetries,
    chunks: existingBlobChunks,
    receivedBytes: existingBytes,
    totalBytes: currentItem.totalBytes || 0,
    options: currentItem.options || options,
    title,
    url
  };

  try {
    // Construct robust server-proxied download URL to completely bypass CORS, Referer and SSL handshake hangs
    const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
    const qNum = options.resolution || parseInt(quality, 10) || 480;
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    let proxiedDownloadUrl;
    if (url.includes('/api/download')) {
      // Already an /api/download endpoint: DO NOT re-wrap inside ?url= to prevent recursive proxy loops!
      proxiedDownloadUrl = url.startsWith('http') ? url : `${apiBase}${url.startsWith('/') ? '' : '/'}${url}`;
      if (!proxiedDownloadUrl.includes('title=')) {
        proxiedDownloadUrl += `${proxiedDownloadUrl.includes('?') ? '&' : '?'}title=${encodeURIComponent(cleanSafeTitle)}`;
      }
      if (!proxiedDownloadUrl.includes('q=')) {
        proxiedDownloadUrl += `&q=${qNum}`;
      }
    } else if (url.includes('/api/moviebox/stream')) {
      // Directly translate /api/moviebox/stream?params to /api/download?params
      try {
        const parsed = new URL(url.startsWith('http') ? url : `${apiBase}${url.startsWith('/') ? '' : '/'}${url}`);
        parsed.pathname = '/api/download';
        if (!parsed.searchParams.has('title')) parsed.searchParams.set('title', cleanSafeTitle);
        if (!parsed.searchParams.has('q')) parsed.searchParams.set('q', String(qNum));
        proxiedDownloadUrl = parsed.toString();
      } catch (e) {
        let streamFetchUrl = url.startsWith('http') ? url : `${apiBase}${url.startsWith('/') ? '' : '/'}${url}`;
        proxiedDownloadUrl = `${apiBase}/api/download?url=${encodeURIComponent(streamFetchUrl)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      }
    } else {
      let streamFetchUrl = url.startsWith('http') ? url : `${apiBase}${url.startsWith('/') ? '' : '/'}${url}`;
      proxiedDownloadUrl = `${apiBase}/api/download?url=${encodeURIComponent(streamFetchUrl)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
    }

    const fetchHeaders = {
      'Accept': 'video/mp4, video/*;q=0.9, */*;q=0.8'
    };
    if (existingBytes > 0) {
      fetchHeaders['Range'] = `bytes=${existingBytes}-`;
    }

    // Connection watchdog: abort if initial connection stalls past 60s
    let connectWatchdog = setTimeout(() => {
      if (activeDownloadTasks[downloadId] && !activeDownloadTasks[downloadId].receivedBytes && !activeDownloadTasks[downloadId].isPaused) {
        console.warn('Download initial connection watchdog triggered (60s)');
        controller.abort();
      }
    }, 60000);

    let response;
    try {
      response = await fetch(proxiedDownloadUrl, {
        headers: fetchHeaders,
        signal: controller.signal
      });
    } finally {
      clearTimeout(connectWatchdog);
    }

    if (!response.ok && response.status !== 206) {
      // If 416 Range Not Satisfiable, reset range and restart from 0
      if (response.status === 416) {
        activeDownloadTasks[downloadId].chunks = [];
        activeDownloadTasks[downloadId].receivedBytes = 0;
        await removeOfflineMedia('temp_' + downloadId);
        return downloadMedia(url, title, options, downloadId);
      }
      throw new Error(`Server returned status ${response.status}`);
    }

    // Critical fix: If server returned 200 OK (serving entire file from byte 0 instead of 206 Partial Content):
    // Discard any existing partial chunks so the 280MB is NOT added onto 20MB, corrupting the file to 300MB!
    if (existingBytes > 0 && response.status === 200) {
      console.warn('Server does not support partial range (returned 200 OK). Starting cleanly from byte 0 to prevent file size inflation.');
      existingBytes = 0;
      activeDownloadTasks[downloadId].chunks = [];
      activeDownloadTasks[downloadId].receivedBytes = 0;
      await removeOfflineMedia('temp_' + downloadId);
    }

    let serverTotalBytes = 0;
    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      const match = contentRange.match(/\/(\d+)/);
      if (match) serverTotalBytes = parseInt(match[1], 10);
    }
    if (!serverTotalBytes) {
      const contentLength = response.headers.get('content-length');
      const addBytes = contentLength ? parseInt(contentLength, 10) : 0;
      serverTotalBytes = existingBytes + addBytes;
    }

    // Real server header defines authoritative totalBytes (never clamp down to an estimated placeholder!)
    let totalBytes = serverTotalBytes > 0 ? serverTotalBytes : ((currentItem && currentItem.totalBytes > 0) ? currentItem.totalBytes : 0);
    if (currentItem) currentItem.totalBytes = totalBytes;
    activeDownloadTasks[downloadId].totalBytes = totalBytes;

    // Detect actual delivered resolution (e.g. if 480p was requested but MovieBox only provided 720p)
    const deliveredRes = response.headers.get('x-stream-resolution');
    if (deliveredRes) {
      const resNum = parseInt(deliveredRes, 10);
      if (!isNaN(resNum) && resNum > 0) {
        if (currentItem) {
          currentItem.resolution = resNum;
          currentItem.quality = `${resNum}P`;
        }
      }
    }

    const reader = response.body.getReader();
    activeDownloadTasks[downloadId].reader = reader;
    let receivedBytes = existingBytes;
    let lastUiUpdate = 0;
    let lastStorageUpdate = 0;
    let chunkBuffer = [];
    let chunkBufferSize = 0;

    while (true) {
      if (activeDownloadTasks[downloadId]?.isPaused) {
        throw new Error('paused');
      }

      // 90-second chunk watchdog: Prevents premature timeout on mobile data or network blips
      let readTimeoutTimer = null;
      const timeoutPromise = new Promise((_, reject) => {
        readTimeoutTimer = setTimeout(() => {
          reject(new Error('Download stream stalled or timed out'));
        }, 90000);
      });

      let readResult;
      try {
        readResult = await Promise.race([reader.read(), timeoutPromise]);
      } finally {
        if (readTimeoutTimer) clearTimeout(readTimeoutTimer);
      }

      if (activeDownloadTasks[downloadId]?.isPaused) {
        throw new Error('paused');
      }

      const { done, value } = readResult;
      if (done) break;

      chunkBuffer.push(value);
      chunkBufferSize += value.length;
      receivedBytes += value.length;
      activeDownloadTasks[downloadId].receivedBytes = receivedBytes;

      // Batch every 4MB into disk-backed Blob pieces for maximum throughput
      if (chunkBufferSize >= 4 * 1024 * 1024) {
        activeDownloadTasks[downloadId].chunks.push(new Blob(chunkBuffer, { type: 'video/mp4' }));
        chunkBuffer = [];
        chunkBufferSize = 0;
      }

      const now = Date.now();
      if (now - lastUiUpdate > 300) {
        lastUiUpdate = now;
        const effectiveTotal = Math.max(totalBytes, receivedBytes);
        const percent = effectiveTotal > 0 ? Math.min(99, Math.round((receivedBytes / effectiveTotal) * 100)) : 0;
        const downMb = (receivedBytes / (1024 * 1024)).toFixed(1);
        const totMb = effectiveTotal > 0 ? (effectiveTotal / (1024 * 1024)).toFixed(1) : '?';
        updateDownloadProgress(downloadId, percent, `${downMb} MB / ${totMb} MB`);
      }

      // Checkpoint progress to localStorage every 1.5s, and commit chunks to IndexedDB every 25s (prevents mobile I/O thrashing)
      if (now - lastStorageUpdate > 1500) {
        const shouldSaveBlob = (now - (activeDownloadTasks[downloadId]._lastBlobSave || 0) > 25000);
        lastStorageUpdate = now;

        const effectiveTotal = Math.max(totalBytes, receivedBytes);

        if (shouldSaveBlob) {
          activeDownloadTasks[downloadId]._lastBlobSave = now;
          if (chunkBuffer.length > 0) {
            activeDownloadTasks[downloadId].chunks.push(new Blob(chunkBuffer, { type: 'video/mp4' }));
            chunkBuffer = [];
            chunkBufferSize = 0;
          }
          const tempBlob = new Blob(activeDownloadTasks[downloadId].chunks, { type: 'video/mp4' });
          saveOfflineMedia({
            id: 'temp_' + downloadId,
            chunks: tempBlob,
            receivedBytes: tempBlob.size,
            totalBytes: effectiveTotal,
            quality: quality,
            updatedAt: Date.now()
          }).catch(() => {});
        }

        const curDownloads = getStoredDownloadsList();
        const curItem = curDownloads.find(d => d.id === downloadId);
        if (curItem) {
          curItem.progress = effectiveTotal > 0 ? Math.min(99, Math.round((receivedBytes / effectiveTotal) * 100)) : 1;
          curItem.receivedBytes = receivedBytes;
          curItem.totalBytes = effectiveTotal;
          const downMb = (receivedBytes / (1024 * 1024)).toFixed(1);
          const totMb = effectiveTotal > 0 ? (effectiveTotal / (1024 * 1024)).toFixed(1) : '?';
          curItem.sizeText = `${downMb} MB / ${totMb} MB`;
          curItem.statusText = `Downloading... ${curItem.progress}%`;
          localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
        }
      }
    }

    // CRITICAL: Safety verification before marking complete!
    if (activeDownloadTasks[downloadId]?.isPaused) {
      throw new Error('paused');
    }
    if (totalBytes > 0 && receivedBytes < totalBytes * 0.95) {
      throw new Error(`Incomplete download: received ${receivedBytes} of ${totalBytes} bytes`);
    }
    if (receivedBytes < 512 * 1024) {
      throw new Error(`Incomplete download: received only ${receivedBytes} bytes`);
    }

    if (chunkBuffer.length > 0) {
      activeDownloadTasks[downloadId].chunks.push(new Blob(chunkBuffer, { type: 'video/mp4' }));
      chunkBuffer = [];
      chunkBufferSize = 0;
    }

    // Assemble final video Blob from chunks
    const videoBlob = new Blob(activeDownloadTasks[downloadId].chunks, { type: 'video/mp4' });
    activeDownloadTasks[downloadId].chunks = []; // Clear chunk references immediately

    // Dual Subtitle Download (Bangla & English) for full offline playback freedom
    let bnVttText = '';
    let enVttText = '';
    try {
      const dlSeason = options.season || 0;
      const dlEpisode = options.episode || 0;
      const dlSubjectId = options.subjectId || (mediaId ? String(mediaId).replace(/^mb-[s|m]-/, '') : '');
      const dlDetailPath = options.detailPath || '';
      const dlIsSeries = options.isSeries || false;

      let cleanT = (options.cleanTitle || options.seriesTitle || title || '')
        .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Episode\s*\d+.*/i, '')
        .replace(/\s*-\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Season\s*\d+.*/i, '')
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .trim();
      if (cleanT.includes(' - ')) cleanT = cleanT.split(' - ')[0].trim();

      const fetchSubFromEndpoint = async (lang) => {
        try {
          const endpointUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=${lang}&json=1`;
          const res = await fetch(endpointUrl);
          if (res.ok) {
            const text = await res.text();
            if (text.trim().startsWith('{')) {
              try {
                const j = JSON.parse(text);
                if (j.vtt && j.vtt.includes('-->')) return j.vtt;
              } catch (_) {}
            }
            if (text.includes('-->')) return text;
          }
        } catch (_) {}
        return '';
      };

      const [bText, eText] = await Promise.all([
        fetchSubFromEndpoint('bn'),
        fetchSubFromEndpoint('en')
      ]);

      bnVttText = bText || '';
      enVttText = eText || '';
    } catch (subErr) {
      console.warn('Offline subtitle sync warning:', subErr.message);
    }
    
    // Save final offline video into IndexedDB
    let idbSaveSuccess = false;
    try {
      idbSaveSuccess = await saveOfflineMedia({
        id: downloadId,
        mediaId,
        title,
        poster,
        quality,
        resolution: options.resolution || parseInt(quality, 10) || 480,
        season: options.season,
        episode: options.episode,
        isSeries: options.isSeries,
        videoBlob,
        bnVttText,
        enVttText,
        vttText: bnVttText || enVttText,
        sizeBytes: receivedBytes,
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      });
      if (idbSaveSuccess === undefined) idbSaveSuccess = true;
    } catch (saveErr) {
      console.error('saveOfflineMedia failed:', saveErr);
      idbSaveSuccess = false;
    }

    // Remove any temporary partial cache
    await removeOfflineMedia('temp_' + downloadId);
    delete activeDownloadTasks[downloadId];
    releaseWakeLockIfNoActiveDownloads();

    const finalMb = (receivedBytes / (1024 * 1024)).toFixed(1);
    const curDownloads = getStoredDownloadsList();
    const item = curDownloads.find(d => d && (d.id === downloadId || d.id === ('dl_' + downloadId) || downloadId.includes(d.id)));
    if (item) {
      item.status = 'Ready (Offline)';
      item.statusText = 'Ready (Offline)';
      item.progress = 100;
      item.sizeText = `${finalMb} MB`;
      item.downloaded = true;
      item.failed = false;
      item.paused = false;
      item.quality = quality;
      item.season = options.season;
      item.episode = options.episode;
      item.isSeries = options.isSeries;
      localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
    }
    renderDownloadsList();
    showToast(`✅ "${title}" ডাউনলোড সম্পন্ন (${finalMb} MB)! অফলাইনে প্লে করুন।`);
    setTimeout(() => {
      if (window.fobsDownloadQueue) window.fobsDownloadQueue.processNext();
    }, 300);
    setTimeout(() => {
      if (window.fobsDownloadQueue) window.fobsDownloadQueue.processNext();
    }, 300);

  } catch (err) {
    const isPaused = activeDownloadTasks[downloadId]?.isPaused || err.name === 'AbortError' || err.message === 'paused';
    if (isPaused) {
      console.log('Download was paused by user:', downloadId);
      // Save partial chunks to IndexedDB temp so user can resume anytime
      try {
        if (chunkBuffer.length > 0 && activeDownloadTasks[downloadId]) {
          activeDownloadTasks[downloadId].chunks.push(new Blob(chunkBuffer, { type: 'video/mp4' }));
          chunkBuffer = [];
        }
        const currentChunks = activeDownloadTasks[downloadId]?.chunks || [];
        if (currentChunks.length > 0) {
          const partialBlob = new Blob(currentChunks, { type: 'video/mp4' });
          await saveOfflineMedia({
            id: 'temp_' + downloadId,
            chunks: partialBlob,
            receivedBytes: partialBlob.size,
            totalBytes: totalBytes,
            quality: quality
          });
        }
      } catch (saveErr) {}

      const curDownloads = getStoredDownloadsList();
      const item = curDownloads.find(d => d.id === downloadId);
      if (item) {
        item.status = 'paused';
        item.paused = true;
        item.failed = false;
        item.downloaded = false;
        item.receivedBytes = receivedBytes;
        item.totalBytes = totalBytes;
        const downMb = (receivedBytes / (1024 * 1024)).toFixed(1);
        const totMb = totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(1) : '?';
        item.sizeText = `${downMb} MB / ${totMb} MB`;
        item.statusText = `Paused (${item.progress || 0}%)`;
        localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
      }
      if (activeDownloadTasks[downloadId]) activeDownloadTasks[downloadId].isDownloading = false;
      releaseWakeLockIfNoActiveDownloads();
      renderDownloadsList();
      setTimeout(() => {
        if (window.fobsDownloadQueue) window.fobsDownloadQueue.processNext();
      }, 500);
      return;
    }

    console.error('In-app real download failed:', err);
    try {
      // Save partial chunks to IndexedDB temp so user can retry from the exact byte and exact pixel!
      if (chunkBuffer.length > 0 && activeDownloadTasks[downloadId]) {
        activeDownloadTasks[downloadId].chunks.push(new Blob(chunkBuffer, { type: 'video/mp4' }));
        chunkBuffer = [];
      }
      const currentChunks = activeDownloadTasks[downloadId]?.chunks || [];
      if (currentChunks.length > 0) {
        const partialBlob = new Blob(currentChunks, { type: 'video/mp4' });
        await saveOfflineMedia({
          id: 'temp_' + downloadId,
          chunks: partialBlob,
          receivedBytes: partialBlob.size,
          totalBytes: totalBytes,
          quality: quality
        });
      }
    } catch (saveErr) {}

    // Auto-recovery: If screen was turned off by power button or network had a momentary blip, auto-recover smoothly!
    const curTask = activeDownloadTasks[downloadId];
    const autoRetries = curTask ? (curTask._autoRetries || 0) : 0;
    if (autoRetries < 5 && !curTask?.isPaused) {
      if (curTask) curTask._autoRetries = autoRetries + 1;
      console.log(`Auto-resuming background download ${downloadId} (attempt ${autoRetries + 1}/5)...`);
      const curDownloads = getStoredDownloadsList();
      const item = curDownloads.find(d => d.id === downloadId);
      if (item) {
        const percent = item.totalBytes > 0 ? Math.round((receivedBytes / item.totalBytes) * 100) : (item.progress || 0);
        item.statusText = `Reconnecting (${autoRetries + 1}/5) • ${percent}%`;
        localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
        renderDownloadsList();
      }
      setTimeout(() => {
        if (!activeDownloadTasks[downloadId]?.isPaused) {
          downloadMedia(url, title, options, downloadId);
        }
      }, 2000);
      return;
    }

    try {
      const curDownloads = getStoredDownloadsList();
      const item = curDownloads.find(d => d.id === downloadId);
      if (item) {
        item.status = 'failed';
        item.failed = true;
        item.paused = false;
        item.downloaded = false;
        item.receivedBytes = receivedBytes;
        item.totalBytes = totalBytes;
        const downMb = (receivedBytes / (1024 * 1024)).toFixed(1);
        const totMb = totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(1) : '?';
        item.sizeText = `${downMb} MB / ${totMb} MB`;
        item.statusText = `Failed • Tap Retry (${item.progress || 0}%)`;
        localStorage.setItem('fobs_downloads', JSON.stringify(curDownloads));
      }
      if (activeDownloadTasks[downloadId]) activeDownloadTasks[downloadId].isDownloading = false;
      releaseWakeLockIfNoActiveDownloads();
      renderDownloadsList();
    } catch (e) {}
    showToast(`❌ ডাউনলোড বিঘ্নিত হয়েছে। Retry বাটনে চাপুন।`);
    setTimeout(() => {
      if (window.fobsDownloadQueue) window.fobsDownloadQueue.processNext();
    }, 800);
  }
}
window.downloadMedia = downloadMedia;

function getStoredDownloadsList() {
  try {
    const raw = localStorage.getItem('fobs_downloads') || '[]';
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    let modified = false;
    list.forEach(item => {
      if (!item) return;
      const rec = item.receivedBytes || 0;
      const tot = item.totalBytes || 0;
      // Auto-repair clamped fake 140MB or rec > tot
      if (rec > 0 && (tot < rec || tot === 146800640 || !tot)) {
        item.totalBytes = Math.max(tot, rec);
        const dMb = (rec / 1048576).toFixed(1);
        const tMb = (item.totalBytes / 1048576).toFixed(1);
        item.sizeText = item.status === 'Ready (Offline)' ? `${tMb} MB` : `${dMb} MB / ${tMb} MB`;
        modified = true;
      } else if (item.sizeText && (item.sizeText.includes('/ 140.0 MB') || item.sizeText.includes('/ 140 MB') || item.sizeText === '140.0 MB')) {
        if (rec > 0) {
          item.totalBytes = Math.max(tot, rec);
          const dMb = (rec / 1048576).toFixed(1);
          const tMb = (item.totalBytes / 1048576).toFixed(1);
          item.sizeText = `${dMb} MB / ${tMb} MB`;
        } else {
          item.sizeText = item.realSizeText || 'Checking size...';
        }
        modified = true;
      }
    });
    if (modified) {
      try { localStorage.setItem('fobs_downloads', JSON.stringify(list)); } catch (e) {}
    }
    return list;
  } catch (e) {
    return [];
  }
}

// Pause Ongoing Download
async function pauseDownload(id, e) {
  if (e) {
    try { e.stopPropagation(); e.preventDefault(); } catch (_) {}
  }
  // Native Android Pause
  if (window.AndroidApp && typeof window.AndroidApp.pauseNativeDownload === 'function') {
    try { window.AndroidApp.pauseNativeDownload(id); } catch (_) {}
  }

  // Web JS fetch Pause
  const task = activeDownloadTasks[id];
  if (task) {
    task.isPaused = true;
    task.isDownloading = false;
    if (task.reader) {
      try { task.reader.cancel('paused'); } catch (re) {}
    }
    if (task.controller) {
      try { task.controller.abort(); } catch (ce) {}
    }
  }

  // Immediately update stored status and re-render list so the button never stays stuck
  const downloads = getStoredDownloadsList();
  const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
  if (item) {
    item.status = 'paused';
    item.paused = true;
    item.failed = false;
    item.downloaded = false;
    item._lastActivity = Date.now();
    item.statusText = `Paused (${item.progress || 0}%)`;
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
  }
  renderDownloadsList();
  releaseWakeLockIfNoActiveDownloads();
  showToast('⏸️ ডাউনলোড পজ করা হয়েছে');

  // Wake up queue so next waiting item starts
  if (window.fobsDownloadQueue) {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 400);
  }
}
window.pauseDownload = pauseDownload;

// Resume Paused Download
async function resumeDownload(id, e) {
  if (e) {
    try { e.stopPropagation(); e.preventDefault(); } catch (_) {}
  }
  const downloads = getStoredDownloadsList();
  const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
  if (!item) return;

  const task = activeDownloadTasks[id];
  if (task) {
    task.isPaused = false;
    task._autoRetries = 0;
  }

  item.status = 'downloading';
  item.paused = false;
  item.failed = false;
  item.downloaded = false;
  item._lastActivity = Date.now();
  const currentQuality = item.quality || item.options?.quality || '480P';
  item.statusText = item.progress > 0 ? `Resuming ${currentQuality} (${item.progress}%)...` : `Connecting ${currentQuality}...`;
  localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
  renderDownloadsList();

  showToast(`▶️ "${item.title}" ডাউনলোড শুরু হচ্ছে...`);
  downloadMedia(item.url, item.title, item.options || {}, id);
}
window.resumeDownload = resumeDownload;

// Retry Failed Download
async function retryDownload(id, e) {
  if (e) {
    try { e.stopPropagation(); e.preventDefault(); } catch (_) {}
  }
  const downloads = getStoredDownloadsList();
  const item = downloads.find(d => d.id === id);
  if (!item) return;

  const task = activeDownloadTasks[id];
  if (task) {
    task.isPaused = false;
    task._autoRetries = 0;
  }

  const currentQuality = item.quality || item.options?.quality || '480P';
  const progressPercent = item.progress || 0;

  item.status = 'downloading';
  item.failed = false;
  item.paused = false;
  item.downloaded = false;
  item._lastActivity = Date.now();
  item.statusText = progressPercent > 0 ? `Resuming ${currentQuality} (${progressPercent}%)...` : `Connecting ${currentQuality}...`;
  localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
  renderDownloadsList();

  showToast(`🔄 ${currentQuality} এ যেখান থেকে থেমেছিল সেখান থেকেই ডাউনলোড চালু হচ্ছে (${progressPercent}%)...`);
  downloadMedia(item.url, item.title, item.options || { quality: currentQuality }, id);
}
window.retryDownload = retryDownload;

async function findOfflineMediaRecord(id, storedItem) {
  let offlineItem = await getOfflineMedia(id);
  if (!offlineItem || (!offlineItem.videoBlob && !offlineItem.chunks && !offlineItem.blob)) {
    offlineItem = await getOfflineMedia('temp_' + id);
  }
  if ((!offlineItem || (!offlineItem.videoBlob && !offlineItem.chunks && !offlineItem.blob)) && typeof id === 'string' && id.startsWith('temp_')) {
    offlineItem = await getOfflineMedia(id.replace('temp_', ''));
  }
  if (!offlineItem || (!offlineItem.videoBlob && !offlineItem.chunks && !offlineItem.blob)) {
    try {
      const db = await openOfflineDatabase();
      offlineItem = await new Promise((resolve) => {
        try {
          const tx = db.transaction([OFFLINE_STORE_NAME], 'readonly');
          const store = tx.objectStore(OFFLINE_STORE_NAME);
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
      });
    } catch (_) {}
  }
  return offlineItem;
}

async function playDownloadedMedia(id) {
  const dlOverlay = document.getElementById('downloadsOverlay');
  if (dlOverlay) {
    dlOverlay.classList.remove('open');
    dlOverlay.style.display = 'none';
  }
  if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
  const cOverlay = document.getElementById('fobsConnectingOverlay');
  if (cOverlay) { cOverlay.style.display = 'none'; cOverlay.style.opacity = '0'; }

  showToast('অফলাইন ভিডিও লোড হচ্ছে...');

  const storedList = getStoredDownloadsList();
  const storedItem = storedList.find(d => d.id === id);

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
    } catch (_) {}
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
      videoBlob = new Blob([videoBlob], { type: 'video/mp4' });
    }
  }

  if (!videoUrl && offlineItem && videoBlob) {
    videoUrl = URL.createObjectURL(videoBlob);
  }

  if (videoUrl && (isNativeReady || (offlineItem && videoBlob))) {
    const videoPlayer = document.getElementById('mainVideoPlayer');
    const playerOverlay = document.getElementById('playerOverlay');
    const embedFrame = document.getElementById('mainEmbedPlayer');
    const loader = document.getElementById('videoLoader');

    if (videoPlayer && playerOverlay) {
      if (embedFrame) {
        embedFrame.src = '';
        embedFrame.style.display = 'none';
      }

      const quality = offlineItem?.quality || storedItem?.quality || '480P';
      const qStyle = getQualityBadgeStyle(quality);

      let isSeries = !!(offlineItem?.isSeries || storedItem?.isSeries || offlineItem?.season || offlineItem?.episode);
      let epNum = offlineItem?.episode || storedItem?.episode || storedItem?.options?.episode;
      let seNum = offlineItem?.season || storedItem?.season || storedItem?.options?.season;

      // Fallback regex extraction from title if episode wasn't saved explicitly
      if (!epNum && offlineItem?.title) {
        const epMatch = offlineItem.title.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
        if (epMatch) {
          epNum = parseInt(epMatch[1], 10);
          isSeries = true;
        }
        const seMatch = offlineItem.title.match(/(?:s(?:eason)?\.?\s*)(\d+)/i);
        if (seMatch) {
          seNum = parseInt(seMatch[1], 10);
          isSeries = true;
        }
      }

      // 1. Set currentMedia state BEFORE attaching src so all error handlers know it is offline
      appState.currentMedia = {
        id: offlineItem.mediaId || offlineItem.id,
        offlineDownloadId: offlineItem.id || id,
        title: offlineItem.title,
        poster: offlineItem.poster,
        isOffline: true,
        quality: qStyle.pixel,
        isSeries: isSeries,
        season: seNum || 1,
        episode: epNum || 1,
        duration: offlineItem.duration || storedItem?.duration || null
      };

      if (isSeries && epNum) {
        appState.currentEpisode = {
          number: epNum,
          episodeNumber: epNum,
          episode: epNum,
          title: `Episode ${epNum}`
        };
        appState.currentEpisodeNumber = epNum;
      } else {
        appState.currentEpisode = null;
      }

      // Check saved watch progress to resume downloaded video from last watched position
      let resumeSeekTime = 0;
      try {
        const offlineKey = 'fobs_offline_resume_' + (offlineItem.id || id);
        const savedOffline = JSON.parse(localStorage.getItem(offlineKey) || 'null');
        if (savedOffline && savedOffline.progressSeconds > 5) {
          if (!savedOffline.completed && (!savedOffline.durationSeconds || (savedOffline.progressSeconds / savedOffline.durationSeconds) < 0.95)) {
            resumeSeekTime = savedOffline.progressSeconds;
          }
        }
      } catch (e) {}

      // Fallback: check general watch history
      if (!resumeSeekTime) {
        const genProgress = getSavedWatchProgress(appState.currentMedia);
        if (genProgress && genProgress.progressSeconds > 5 && !genProgress.isNextEpisode) {
          resumeSeekTime = genProgress.progressSeconds;
        }
      }

      // 2. Teardown active HLS and clear cold start timers
      if (window.activeHlsPlayer) {
        try { window.activeHlsPlayer.destroy(); } catch(e) {}
        window.activeHlsPlayer = null;
      }
      if (window.videoStreamColdStartTimer) {
        clearTimeout(window.videoStreamColdStartTimer);
        window.videoStreamColdStartTimer = null;
      }

      // Revoke prior blob URL to prevent memory leaks
      if (window._currentOfflineBlobUrl) {
        try { URL.revokeObjectURL(window._currentOfflineBlobUrl); } catch(e) {}
      }
      window._currentOfflineBlobUrl = videoUrl;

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

      // Set in-player video brightness to natural baseline and preserve system brightness
      restoreSystemBrightness();

      const hideLoader = () => {
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader();
        videoPlayer._ignoreErrors = false;
      };

      let hasResumedSeek = false;
      const doSeekResume = () => {
        if (hasResumedSeek || resumeSeekTime <= 0) return;
        hasResumedSeek = true;
        try {
          const dur = (videoPlayer.duration && isFinite(videoPlayer.duration) && videoPlayer.duration > 0)
            ? videoPlayer.duration
            : (resumeSeekTime + 10);
          const target = Math.max(0, Math.min(dur > 1 ? dur - 1 : dur, resumeSeekTime));
          videoPlayer.currentTime = target;
          setTimeout(() => {
            showToast(`⏱️ Resumed from ${formatPlayerTime(target)}`);
          }, 400);
        } catch (err) {
          console.warn('Error applying offline resume time:', err);
        }
      };

      videoPlayer.addEventListener('loadedmetadata', () => {
        if (videoPlayer.duration && isFinite(videoPlayer.duration) && videoPlayer.duration > 0) {
          if (appState.currentMedia) appState.currentMedia.duration = videoPlayer.duration;
        }
        hideLoader();
        doSeekResume();
      }, { once: true });

      videoPlayer.addEventListener('loadeddata', () => {
        hideLoader();
        doSeekResume();
      }, { once: true });

      videoPlayer.addEventListener('canplay', () => {
        hideLoader();
        doSeekResume();
      }, { once: true });

      videoPlayer.play().then(() => {
        hideLoader();
        doSeekResume();
      }).catch(e => {
        console.warn('Offline autoplay note:', e);
        hideLoader();
        doSeekResume();
      });

      playerOverlay.style.setProperty('display', 'flex', 'important');
      playerOverlay.classList.add('open');
      document.body.classList.add('player-open');

      if (window.innerWidth > window.innerHeight) {
        enterFullscreenMode({ skipRotate: true });
      }

      // Title formatting
      let displayTitle = offlineItem.title || 'Offline Video';
      if (isSeries && epNum && !displayTitle.toLowerCase().includes('ep')) {
        displayTitle = `${displayTitle} • Ep ${epNum}`;
      }

      const titleEl = document.getElementById('playerMediaTitle');
      if (titleEl) titleEl.innerText = `${displayTitle} (Downloaded)`;

      // Portrait meta badges: Downloaded (green), Pixel (dynamic color), Episode (purple)
      const metaEl = document.getElementById('playerMediaMeta');
      if (metaEl) {
        metaEl.innerHTML = `
          <span style="background: rgba(0, 210, 106, 0.18); color: #00d26a; border: 1px solid rgba(0, 210, 106, 0.5); box-shadow: 0 0 10px rgba(0, 210, 106, 0.2); padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 11px; display: inline-flex; align-items: center; gap: 5px;">
            <i class="fa-solid fa-cloud-arrow-down"></i> Downloaded
          </span>
          <span style="background: ${qStyle.bg}; color: ${qStyle.color}; border: ${qStyle.border}; box-shadow: ${qStyle.glow}; padding: 3px 10px; border-radius: 6px; font-weight: 800; font-size: 11px; display: inline-flex; align-items: center; gap: 5px;">
            <i class="fa-solid fa-sliders"></i> ${qStyle.label}
          </span>
          ${(isSeries && epNum) ? `
          <span style="background: rgba(168, 85, 247, 0.18); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); box-shadow: 0 0 10px rgba(168, 85, 247, 0.2); padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 11px; display: inline-flex; align-items: center; gap: 5px;">
            <i class="fa-solid fa-film"></i> ${seNum ? `S${seNum}:Ep ${epNum}` : `Ep ${epNum}`}
          </span>` : ''}
        `;
      }

      // Landscape title and badges
      const lsTitle = document.getElementById('lsVideoTitle');
      if (lsTitle) {
        lsTitle.innerHTML = `
          <span>${displayTitle}</span>
          <span style="margin-left: 8px; background: rgba(0, 210, 106, 0.2); color: #00d26a; border: 1px solid rgba(0, 210, 106, 0.5); padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700;">
            <i class="fa-solid fa-cloud-arrow-down"></i> Downloaded
          </span>
          <span style="margin-left: 6px; background: ${qStyle.bg}; color: ${qStyle.color}; border: ${qStyle.border}; padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 800;">
            ${qStyle.pixel}
          </span>
          ${(isSeries && epNum) ? `
          <span style="margin-left: 6px; background: rgba(168, 85, 247, 0.2); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700;">
            Ep ${epNum}
          </span>` : ''}
        `;
      }

      // Landscape quality badge button
      const lsBadge = document.getElementById('lsQualityBadge');
      if (lsBadge) {
        lsBadge.innerText = qStyle.pixel;
        lsBadge.style.setProperty('color', qStyle.color, 'important');
        lsBadge.style.setProperty('background', qStyle.bg, 'important');
        lsBadge.style.setProperty('border', qStyle.border, 'important');
        lsBadge.style.setProperty('box-shadow', qStyle.glow, 'important');
        lsBadge.style.setProperty('font-weight', '800', 'important');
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
... [truncated for diff preview]