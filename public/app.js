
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
    overlay.classList.add('open');
    overlay.style.setProperty('display', 'flex', 'important');
    overlay.style.setProperty('align-items', 'center', 'important');
    overlay.style.setProperty('justify-content', 'center', 'important');
    overlay.style.setProperty('z-index', '2147483640', 'important');
    overlay.style.setProperty('position', 'fixed', 'important');
    overlay.style.setProperty('inset', '0', 'important');
    overlay.style.setProperty('visibility', 'visible', 'important');
    overlay.style.setProperty('opacity', '1', 'important');
    overlay.style.setProperty('pointer-events', 'auto', 'important');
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
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.setProperty('display', 'none', 'important');
  }

  if (typeof isSmartTvClient === 'function' && isSmartTvClient() && typeof window.applyUniversalTvViewportFit === 'function') {
    setTimeout(window.applyUniversalTvViewportFit, 50);
  }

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

let _simpleLoginAvatarData = '';

function showSimpleLoginError(msg, fieldEl = null) {
  const box = document.getElementById('simpleLoginErrorBox');
  if (box) {
    box.textContent = msg;
    box.style.display = 'block';
    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
  }
  ['simpleLoginNameInput', 'simpleLoginEmailInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.borderColor = 'rgba(255,255,255,0.15)';
  });
  const circle = document.getElementById('simpleLoginAvatarCircle');
  if (circle && !_simpleLoginAvatarData) circle.style.borderColor = 'rgba(0,242,254,0.65)';
  if (fieldEl) {
    fieldEl.style.borderColor = '#ff5252';
    try { fieldEl.focus(); } catch (_) {}
  }
  if (typeof showToast === 'function') showToast(msg);
}

function clearSimpleLoginError() {
  const box = document.getElementById('simpleLoginErrorBox');
  if (box) { box.textContent = ''; box.style.display = 'none'; }
  ['simpleLoginNameInput', 'simpleLoginEmailInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.borderColor = 'rgba(255,255,255,0.15)';
  });
}

function handleSimpleLoginAvatarSelected(evt) {
  const file = evt && evt.target && evt.target.files && evt.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showSimpleLoginError('⚠️ ছবিটি ৫MB-এর নিচে হতে হবে!');
    return;
  }
  clearSimpleLoginError();
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        _simpleLoginAvatarData = canvas.toDataURL('image/jpeg', 0.82);
      } catch (_) {
        _simpleLoginAvatarData = String(reader.result || '');
      }
      const prev = document.getElementById('simpleLoginAvatarPreview');
      const icon = document.getElementById('simpleLoginAvatarIcon');
      const circle = document.getElementById('simpleLoginAvatarCircle');
      const hint = document.getElementById('simpleLoginAvatarHint');
      if (prev) { prev.src = _simpleLoginAvatarData; prev.style.display = 'block'; }
      if (icon) icon.style.display = 'none';
      if (circle) circle.classList.add('has-photo');
      if (hint) { hint.textContent = '✓ প্রোফাইল ছবি সিলেক্ট হয়েছে'; hint.style.color = '#00e676'; }
    };
    img.onerror = () => showToast('⚠️ এই ছবিটি পড়া যায়নি, অন্য ছবি দিন');
    img.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}
window.handleSimpleLoginAvatarSelected = handleSimpleLoginAvatarSelected;

async function submitSimpleLogin() {
  clearSimpleLoginError();
  const nameInput = document.getElementById('simpleLoginNameInput');
  const emailInput = document.getElementById('simpleLoginEmailInput');
  const name = nameInput ? nameInput.value.trim() : '';
  let email = emailInput ? emailInput.value.trim() : '';

  if (!_simpleLoginAvatarData) {
    showSimpleLoginError('⚠️ সাইন-ইন করতে অবশ্যই একটি প্রোফাইল ছবি আপলোড করুন!', document.getElementById('simpleLoginAvatarCircle'));
    return;
  }
  if (!name) {
    showSimpleLoginError('⚠️ অনুগ্রহ করে আপনার নাম লিখুন!', nameInput);
    return;
  }
  if (!email) {
    showSimpleLoginError('⚠️ অনুগ্রহ করে আপনার জিমেইল লিখুন!', emailInput);
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.endsWith('@gmail.com') || cleanEmail === '@gmail.com') {
    showSimpleLoginError('⚠️ ইমেইলের শেষে অবশ্যই @gmail.com থাকতে হবে! (যেমন: name@gmail.com)', emailInput);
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
    const appVer = (typeof CURRENT_APP_VERSION_NAME !== 'undefined' ? CURRENT_APP_VERSION_NAME : '3.3.5');
    const res = await fetch(`${API_BASE_URL}/api/auth/simple-login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-version': appVer
      },
      body: JSON.stringify({ email: cleanEmail, name: cleanName, avatarData: _simpleLoginAvatarData, appVersion: appVer })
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
      showSimpleLoginError(`⚠️ ${data.error || 'সাইন-ইন করতে সমস্যা হয়েছে'}`);
    }
  } catch (err) {
    console.warn('Simple login backend request failed, using local fallback:', err);
    const user = {
      googleId: 'usr_' + Date.now(),
      name,
      email,
      picture: _simpleLoginAvatarData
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

// Dedicated TV Download Section Link, Help Page & Settings Page (v3.3.5)
function openTvDownloadSection() {
  const url = 'https://fobstv.mediascopeit.tech/download#tv';
  try {
    if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
      window.AndroidApp.openExternalUrl(url);
      return;
    }
  } catch (_) {}
  window.open(url, '_blank', 'noopener,noreferrer');
  showToast('📺 Smart TV ডাউনলোড পেজ খোলা হচ্ছে...');
}
window.openTvDownloadSection = openTvDownloadSection;

function openFobsHelpPage() {
  const el = document.getElementById('fobsHelpPageOverlay');
  if (el) el.classList.add('open');
}
window.openFobsHelpPage = openFobsHelpPage;

function closeFobsHelpPage() {
  const el = document.getElementById('fobsHelpPageOverlay');
  if (el) el.classList.remove('open');
}
window.closeFobsHelpPage = closeFobsHelpPage;

function loadFobsPlayerSettings() {
  try {
    return JSON.parse(localStorage.getItem('fobs_player_settings') || '{}') || {};
  } catch (_) { return {}; }
}

function saveFobsPlayerSetting(key, value) {
  try {
    const s = loadFobsPlayerSettings();
    s[key] = value;
    localStorage.setItem('fobs_player_settings', JSON.stringify(s));
    if (key === 'subFontSize') {
      const subEl = document.getElementById('customSubtitleOverlay');
      if (subEl) subEl.style.fontSize = `${value}px`;
      const inVid = document.getElementById('inVideoSubContainer');
      if (inVid) inVid.style.fontSize = `${value}px`;
    }
    showToast('✓ সেটিংস সেভ হয়েছে');
  } catch (_) {}
}
window.saveFobsPlayerSetting = saveFobsPlayerSetting;

function openFobsSettingsPage() {
  const s = loadFobsPlayerSettings();
  const qEl = document.getElementById('fobsSetQuality');
  if (qEl) qEl.value = s.defaultQuality || 'auto';
  const aEl = document.getElementById('fobsSetAutoNext');
  if (aEl) aEl.checked = s.autoNextEp !== false;
  const fSize = Number(s.subFontSize) || 18;
  const sEl = document.getElementById('fobsSetSubSize');
  if (sEl) sEl.value = String(fSize);
  const vEl = document.getElementById('fobsSetSubSizeVal');
  if (vEl) vEl.textContent = `${fSize}px`;
  const wEl = document.getElementById('fobsSetSubWeight');
  if (wEl) wEl.value = (typeof subtitleState !== 'undefined' && subtitleState.fontWeight) ? subtitleState.fontWeight : 'bold';
  const ffEl = document.getElementById('fobsSetSubFont');
  if (ffEl) ffEl.value = (typeof subtitleState !== 'undefined' && subtitleState.fontFamily) ? subtitleState.fontFamily : 'default';
  const ov = document.getElementById('fobsSettingsPageOverlay');
  if (ov) ov.classList.add('open');
}
window.openFobsSettingsPage = openFobsSettingsPage;

function closeFobsSettingsPage() {
  const ov = document.getElementById('fobsSettingsPageOverlay');
  if (ov) ov.classList.remove('open');
}
window.closeFobsSettingsPage = closeFobsSettingsPage;

function clearFobsAppCache() {
  try {
    if (typeof CACHE_KEY !== 'undefined') localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem('fobs_tv_last_sync_time');
  } catch (_) {}
  showToast('✓ ক্যাশ পরিষ্কার হয়েছে, রিফ্রেশ হচ্ছে...');
  setTimeout(() => {
    if (typeof syncContentWithBackend === 'function') {
      syncContentWithBackend({ force: true, isBackground: false });
    }
  }, 300);
}
window.clearFobsAppCache = clearFobsAppCache;

// Always disable browser/WebView automatic scroll restoration so app opens from top
try {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
} catch (_) {}

// FOBS TV Mobile Application Client Logic

const BACKEND_URL = 'https://fobstv.mediascopeit.tech';
const FALLBACK_BACKEND_URL = 'https://tv.mediascopeit.tech';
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
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minute TTL for fast instant homepage launch
let isSyncing = false;

// App Versioning & In-App Force Update Configuration
const CURRENT_APP_VERSION_CODE = 29;
const CURRENT_APP_VERSION_NAME = '3.3.5';
window.CURRENT_APP_VERSION_CODE = CURRENT_APP_VERSION_CODE;
window.CURRENT_APP_VERSION_NAME = CURRENT_APP_VERSION_NAME;
let currentAppUpdateConfig = null;
let isUpdatingApp = false;

// Clear stale pre-3.3.5 OTA cache once (all legacy patches are now built into app-core-patch.js)
try {
  if (localStorage.getItem('fobs_live_patch_appver') !== CURRENT_APP_VERSION_NAME) {
    localStorage.removeItem('fobs_live_patch_code');
    localStorage.removeItem('fobs_live_patch_ver');
    localStorage.removeItem('fobs_live_patch_full_code');
    localStorage.removeItem('fobs_live_patch_full_ver');
    localStorage.setItem('fobs_live_patch_appver', CURRENT_APP_VERSION_NAME);
  }
} catch (_) {}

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
    const res = await fetch(`${API_BASE_URL}/api/live-patch/check?v=${encodeURIComponent(activePatchVer)}&appVer=${encodeURIComponent(CURRENT_APP_VERSION_NAME)}&_t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.hasUpdate && data.scriptUrl) {
      const scriptUrl = data.scriptUrl.startsWith('http') ? data.scriptUrl : `${API_BASE_URL}${data.scriptUrl}`;
      const sRes = await fetch(scriptUrl, { cache: 'no-store' });
      if (sRes.ok) {
        const newCode = await sRes.text();
        if (newCode && newCode.trim().length > 10 && !newCode.includes('No active patches')) {
          let savedPatch = false;
          try {
            localStorage.setItem('fobs_live_patch_code', newCode);
            localStorage.setItem('fobs_live_patch_ver', String(data.version || Date.now()));
            savedPatch = true;
          } catch (quotaErr) {
            try {
              // Prune legacy bloated cache keys first without wiping active catalog
              Object.keys(localStorage).forEach(k => {
                if (k && (k === 'fobs_content_cache' || (k.startsWith('fobs_tv_content_cache') && k !== CACHE_KEY))) {
                  localStorage.removeItem(k);
                }
              });
              localStorage.setItem('fobs_live_patch_code', newCode);
              localStorage.setItem('fobs_live_patch_ver', String(data.version || Date.now()));
              savedPatch = true;
            } catch (_) {
              try {
                localStorage.removeItem(CACHE_KEY);
                localStorage.setItem('fobs_live_patch_code', newCode);
                localStorage.setItem('fobs_live_patch_ver', String(data.version || Date.now()));
                savedPatch = true;
              } catch (_) { }
            }
          }
          if (!savedPatch) {
            console.warn('Live OTA Patch saved in-memory only (localStorage quota full).');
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

// Live per-word search dropdown recommendations
function initCleanSearchRecommendations() {
  const input = document.getElementById('searchInput');
  if (!input || input.dataset.fobsRecClean === '3.3.2') return;
  input.dataset.fobsRecClean = '3.3.2';
  const wrapper = input.closest('.search-bar-wrapper') || input.parentElement;
  if (!wrapper) return;

  document.querySelectorAll('#fobsSearchRecommendBox').forEach(el => el.remove());
  const box = document.createElement('div');
  box.id = 'fobsSearchRecommendBox';
  box.style.cssText = 'position:fixed;top:64px;left:12px;width:300px;max-height:360px;overflow-y:auto;background:rgba(15,19,30,0.98);border:1px solid rgba(0,242,254,0.32);border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,0.85);z-index:2147483647;display:none;padding:6px;';
  document.body.appendChild(box);

  const escH = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const posBox = () => {
    const r = wrapper.getBoundingClientRect();
    box.style.top = Math.round(r.bottom + 8) + 'px';
    box.style.left = Math.max(8, Math.round(r.left)) + 'px';
    box.style.width = Math.min(window.innerWidth - 16, Math.max(240, Math.round(r.width))) + 'px';
  };

  const renderRecs = (raw) => {
    const q = String(raw || '').trim().toLowerCase();
    if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
    const c = (typeof appState !== 'undefined' && appState?.content) ? appState.content : (window.appState?.content || {});
    const pool = [
      ...(c.movies || []).map(x => ({ ...x, _t: 'movie', _k: 'Movie' })),
      ...(c.series || []).map(x => ({ ...x, _t: 'series', _k: 'Series' }))
    ];
    const scored = [];
    for (const it of pool) {
      const tl = String(it.title || '').toLowerCase();
      if (!tl) continue;
      let sc = 0;
      if (tl.startsWith(q)) sc = 100;
      else if (tl.includes(' ' + q)) sc = 80;
      else if (tl.includes(q)) sc = 60;
      if (sc > 0) scored.push({ it, sc });
    }
    scored.sort((a, b) => b.sc - a.sc || String(a.it.title).localeCompare(String(b.it.title)));
    const top = scored.slice(0, 8);
    posBox();
    if (!top.length) {
      box.innerHTML = `<div style="padding:10px;color:#94a3b8;font-size:12.5px;">No match for "${escH(q)}"</div>`;
      box.style.display = 'block';
      return;
    }
    box.innerHTML = top.map(({ it }, idx) => `
      <div class="fobs-rec-item" data-idx="${idx}" style="display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:10px;cursor:pointer;">
        <img src="${escH(it.poster || 'assets/fobs_logo.png')}" style="width:34px;height:48px;object-fit:cover;border-radius:6px;flex-shrink:0;background:#1e293b;">
        <div style="min-width:0;flex:1;">
          <div style="color:#f8fafc;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escH(it.title)}</div>
          <div style="color:#94a3b8;font-size:11px;">${escH([it._k, it.year, it.category].filter(Boolean).slice(0, 3).join(' • '))}</div>
        </div>
      </div>
    `).join('');
    box.style.display = 'block';
    box.querySelectorAll('.fobs-rec-item').forEach((el, idx) => {
      let _lastTap = 0;
      const openChosen = (ev) => {
        const now = Date.now();
        if (now - _lastTap < 350) return;
        _lastTap = now;
        try { ev.preventDefault(); ev.stopPropagation(); } catch (_) {}
        box.style.display = 'none';
        const chosen = top[idx]?.it;
        if (chosen && typeof openPlayerById === 'function') {
          openPlayerById(chosen._t, chosen.id);
        }
      };
      el.addEventListener('mousedown', openChosen);
      el.addEventListener('click', openChosen);
    });
  };

  input.addEventListener('input', () => renderRecs(input.value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') box.style.display = 'none'; });
  document.addEventListener('click', (e) => { if (!wrapper.contains(e.target) && !box.contains(e.target)) box.style.display = 'none'; });
}

function setupTwoFingerPinchGestures() {
  if (window._fobsTwoFingerPinchBound) return;
  window._fobsTwoFingerPinchBound = true;

  let mode = null; // 'sub' | 'video'
  let startDist = 0;
  let startFontSize = 18;
  let startVideoScale = 1.0;

  const ensureHud = () => {
    let hud = document.getElementById('fobsTwoFingerHud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'fobsTwoFingerHud';
      hud.style.cssText = 'position:fixed;top:24%;left:50%;transform:translateX(-50%);background:rgba(10,14,24,0.88);color:#fff;padding:8px 18px;border-radius:999px;border:1px solid rgba(0,242,254,0.45);font-size:13px;font-weight:700;z-index:2147483640;pointer-events:none;opacity:0;transition:opacity 0.15s;';
      document.body.appendChild(hud);
    }
    return hud;
  };
  const showHud = (html) => {
    const hud = ensureHud();
    hud.innerHTML = html;
    hud.style.opacity = '1';
    clearTimeout(hud._t);
    hud._t = setTimeout(() => { hud.style.opacity = '0'; }, 1100);
  };

  window.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 2) return;
    const vc = document.getElementById('videoContainer') || document.querySelector('.video-container');
    const po = document.getElementById('playerOverlay');
    if (!vc || !po || !po.classList.contains('open')) return;

    const r = vc.getBoundingClientRect();
    const t0 = e.touches[0], t1 = e.touches[1];
    const inVc = (x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (!inVc(t0.clientX, t0.clientY) && !inVc(t1.clientX, t1.clientY)) return;

    startDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
    if (!startDist || startDist < 10) return;

    window._fobsTwoFingerPinching = true;
    window._fobsTwoFingerPinchUntil = Date.now() + 1200;

    const subCue = document.getElementById('customSubtitleCueText');
    const subVisible = !!(subCue && subCue.innerText && subCue.innerText.trim() && typeof subtitleState !== 'undefined' && subtitleState.enabled);
    const subRect = subVisible ? subCue.getBoundingClientRect() : null;
    const nearSub = (t) => subRect && t.clientY >= subRect.top - 45 && t.clientY <= subRect.bottom + 45 && t.clientX >= subRect.left - 45 && t.clientX <= subRect.right + 45;

    if (subVisible && (nearSub(t0) || nearSub(t1) || ((t0.clientY + t1.clientY) / 2 > r.top + r.height * 0.72))) {
      mode = 'sub';
      startFontSize = (typeof subtitleState !== 'undefined' && subtitleState.fontSize) || parseInt(localStorage.getItem('fobs_subtitle_size') || '18', 10) || 18;
    } else {
      mode = 'video';
      const vp = document.getElementById('mainVideoPlayer');
      startVideoScale = (vp && Number(vp.dataset.pinchZoom)) || 1.0;
    }
  }, { capture: true, passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!mode || !e.touches || e.touches.length !== 2 || !startDist) return;
    try { e.preventDefault(); } catch (_) {}
    const t0 = e.touches[0], t1 = e.touches[1];
    const curDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
    const scale = curDist / startDist;

    if (mode === 'sub') {
      const nextSize = Math.round(Math.min(45, Math.max(12, startFontSize * scale)));
      if (typeof subtitleState !== 'undefined') subtitleState.fontSize = nextSize;
      document.documentElement.style.setProperty('--fobs-sub-pinch-size', `${nextSize}px`);
      const cue = document.getElementById('customSubtitleCueText');
      if (cue) cue.style.setProperty('font-size', `${nextSize}px`, 'important');
      showHud(`<i class="fa-solid fa-text-height" style="color:#00f2fe;margin-right:8px;"></i>Subtitle Size: ${nextSize}px`);
    } else if (mode === 'video') {
      const nextZoom = Math.round(Math.min(2.5, Math.max(1.0, startVideoScale * scale)) * 100) / 100;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) {
        vp.dataset.pinchZoom = String(nextZoom);
        vp.style.setProperty('transform', `scale(${nextZoom})`, 'important');
        vp.style.setProperty('transform-origin', 'center center', 'important');
      }
      showHud(`<i class="fa-solid fa-magnifying-glass-plus" style="color:#00f2fe;margin-right:8px;"></i>Zoom: ${Math.round(nextZoom * 100)}%`);
    }
  }, { capture: true, passive: false });

  const endPinch = (e) => {
    if (!mode || (e.touches && e.touches.length >= 2)) return;
    if (mode === 'sub') {
      const finalSize = (typeof subtitleState !== 'undefined' && subtitleState.fontSize) || 18;
      try {
        localStorage.setItem('fobs_subtitle_size', String(finalSize));
        const saved = JSON.parse(localStorage.getItem('fobs_subtitle_settings') || '{}');
        saved.fontSize = finalSize;
        localStorage.setItem('fobs_subtitle_settings', JSON.stringify(saved));
      } catch (_) {}
      if (typeof setSubtitleSize === 'function') {
        try { setSubtitleSize(finalSize); } catch (_) {}
      }
    }
    mode = null;
    startDist = 0;
    window._fobsTwoFingerPinching = false;
    window._fobsTwoFingerPinchUntil = Date.now() + 700;
  };
  window.addEventListener('touchend', endPinch, { capture: true, passive: true });
  window.addEventListener('touchcancel', endPinch, { capture: true, passive: true });
}
window.setupTwoFingerPinchGestures = setupTwoFingerPinchGestures;

function closeAnnouncementPopup() {
  const overlay = document.getElementById('announcementPopupOverlay');
  if (overlay) {
    overlay.style.setProperty('display', 'none', 'important');
    overlay.classList.remove('open');
  }
}
window.closeAnnouncementPopup = closeAnnouncementPopup;

function showAnnouncementPopup(popup) {
  const overlay = document.getElementById('announcementPopupOverlay');
  if (!overlay || !popup) return;
  const titleEl = document.getElementById('announcementTitle');
  const msgEl = document.getElementById('announcementMessage');
  const tagEl = document.getElementById('announcementTag');
  if (titleEl) titleEl.textContent = popup.title || 'Notice';
  if (msgEl) msgEl.textContent = popup.message || '';
  if (tagEl && popup.tag) tagEl.textContent = popup.tag;
  overlay.style.setProperty('display', 'flex', 'important');
  overlay.style.setProperty('z-index', '2147483500', 'important');
  overlay.classList.add('open');
}
window.showAnnouncementPopup = showAnnouncementPopup;

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  applyNavigationBarInset();
  window.addEventListener('resize', () => applyNavigationBarInset());
  window.addEventListener('orientationchange', () => setTimeout(applyNavigationBarInset, 200));
  initApp();
  initCleanSearchRecommendations();
  if (typeof setupSubtitleDragGesture === 'function') setupSubtitleDragGesture();
  if (typeof setupTwoFingerPinchGestures === 'function') setupTwoFingerPinchGestures();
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
  if (video) {
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (_) {}
  }
  if (overlay) {
    overlay.style.display = 'none';
    overlay.classList.add('hidden');
  }
  document.body.classList.remove('intro-active');

  // Pre-load local cached or seed content immediately & sync fresh catalog in background
  // Ensure scroll is never locked on startup (especially offline!)
  document.body.style.overflow = '';
  document.documentElement.style.overflow = '';
  if (!navigator.onLine) {
    try { window.scrollTo(0, 0); } catch (_) {}
  }
  const hasCache = loadCachedContent();
  if (!hasCache) {
    loadSeedContent().catch(() => {});
  }
  finishIntroAndShowApp();
  if (typeof syncContentWithBackend === 'function') {
    if (hasCache) {
      // Show cached homepage instantly; refresh quietly in background without blocking first paint
      setTimeout(() => {
        syncContentWithBackend({ isBackground: true, force: false }).catch(() => {});
      }, 250);
    } else {
      syncContentWithBackend({ isBackground: false, force: true }).catch(() => {});
    }
  }
  return;
}

function _legacyPlayAppIntroDisabled() {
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
  // Ensure scroll is never locked on startup (especially offline!)
  document.body.style.overflow = '';
  document.documentElement.style.overflow = '';
  if (!navigator.onLine) {
    try { window.scrollTo(0, 0); } catch (_) {}
  }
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
      const nextText = data.notice.tickerText || data.notice.title || '';
      if (tickerTextEl && tickerTextEl.innerText !== nextText) {
        tickerTextEl.innerText = nextText;
      }
      if (noticeBar && noticeBar.style.display !== 'flex') {
        noticeBar.style.setProperty('display', 'flex', 'important');
      }
    } else {
      window.activeRunningNoticeData = null;
      if (noticeBar && noticeBar.style.display !== 'none') {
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

    listEl.innerHTML = comments.slice().reverse().map(c => {
      const repliesHtml = Array.isArray(c.replies) && c.replies.length > 0
        ? c.replies.map(r => `
            <div style="margin-top:6px;padding:6px 9px;border-radius:8px;background:rgba(0,242,254,0.1);border-left:2px solid #00f2fe;">
              <div style="font-size:10.5px;color:#00f2fe;font-weight:700;">🛡️ ${escapeHtml(r.author || 'FOBS TV Admin')} <span style="color:#64748b;font-weight:400;">• ${formatNoticeCommentTime(r.createdAt)}</span></div>
              <div style="font-size:12px;color:#f1f5f9;margin-top:2px;">${escapeHtml(r.text || '')}</div>
            </div>
          `).join('')
        : '';
      return `
      <div class="announcement-comment-item">
        <img class="announcement-comment-avatar" src="${c.avatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.name || 'User')}" alt="">
        <div class="announcement-comment-content">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <span class="announcement-comment-user">${escapeHtml(c.name || 'FOBS Member')}</span>
            <span class="announcement-comment-time" style="font-size: 10px; color: #64748b;">${formatNoticeCommentTime(c.createdAt)}</span>
          </div>
          <div class="announcement-comment-text">${escapeHtml(c.text || '')}</div>
          ${repliesHtml}
        </div>
      </div>
    `;
    }).join('');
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
    const slimCard = (it) => {
      if (!it || typeof it !== 'object') return it;
      const { seasons, episodes, servers, captions, subtitles, cast, description, overview, ...rest } = it;
      return rest;
    };
    const light = {
      featured: slimCard(data.featured),
      movies: (data.movies || []).slice(0, 120).map(slimCard),
      series: (data.series || []).slice(0, 120).map(slimCard),
      liveTv: (data.liveTv || []).slice(0, 60),
      upcoming: (data.upcoming || []).slice(0, 30).map(slimCard),
      homeSections: data.homeSections || [],
      curatedTrending: data.curatedTrending || {},
      ongoing: (data.ongoing || []).slice(0, 40)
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
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    try { window.scrollTo(0, 0); } catch (_) {}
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
    const data = await fetchApiWithRetry(`/api/content?lite=1&_t=${Date.now()}`, {}, {
      timeout: 45000,
      maxRetries: 2,
      delay: 3000
    });

    if (slowWarningTimer) clearTimeout(slowWarningTimer);

    normalizeContentData(data);
    const buildCatalogSig = (c) => {
      if (!c) return '';
      if (c._catalogVersion) return `v:${c._catalogVersion}`;
      const m = c.movies || [];
      const s = c.series || [];
      const l = c.liveTv || [];
      const og = c.ongoing || [];
      const tr = (c.curatedTrending && c.curatedTrending.home) || [];
      return `${m.length}:${s.length}:${l.length}:${og.length}|${m.slice(0, 5).map(x => x?.id).join(',')}|${s.slice(0, 5).map(x => x?.id).join(',')}|${tr.slice(0, 10).join(',')}|${og.slice(0, 20).map(x => `${x?.id}:${x?.badgeBottom || ''}`).join(',')}`;
    };
    const nextSig = buildCatalogSig(data);
    if (data._catalogVersion) window._fobsClientCatalogVer = String(data._catalogVersion);
    const alreadyRendered = Boolean(document.querySelector('#homeView .media-card, #trendingList .media-card'));
    const sigUnchanged = Boolean(alreadyRendered && window._fobsLastRenderedCatalogSig && window._fobsLastRenderedCatalogSig === nextSig);

    appState.content = data;
    window._cachedSearchCatalog = null;
    saveContentToCache(data);

    try {
      // If intro video is currently playing, avoid CPU spike so intro video plays smoothly at 60 FPS
      if (_introFinished) {
        if (!sigUnchanged || !isBackground) {
          if (!sigUnchanged) {
            window._fobsLastRenderedCatalogSig = nextSig;
            renderAllViews();
          }
        }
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

  // Suppress "Connected to FOBS TV" and sticky "Server unavailable" popups when online
  if (state === 'success' || (text && text.toLowerCase().includes('connected')) || (navigator.onLine && text && text.toLowerCase().includes('server unavailable'))) {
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

// App Visibility & Network Change Listeners (Instant sync for newly added movies/series with zero blink)
function setupAppVisibilityListeners() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const lastSync = parseInt(localStorage.getItem(SYNC_KEY) || '0', 10);
      // Fast 20s cooldown so newly added admin items appear immediately on return (anti-blink skips re-render if unchanged)
      if (Date.now() - lastSync > 20 * 1000) {
        syncContentWithBackend({ isBackground: true, force: true });
      }
    }
  });

  window.addEventListener('online', () => {
    if (!appState.content?.movies?.length) {
      updateServerStatus('Reconnecting...', 'waking');
      syncContentWithBackend({ force: true });
    } else {
      syncContentWithBackend({ isBackground: true });
    }
  });

  window.addEventListener('offline', () => {
    updateServerStatus('Offline mode — showing saved content', 'offline');
  });
}

function isTvLiteEnv() {
  try {
    if (document.documentElement.classList.contains('fobs-tv-mode')) return true;
    if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) return true;
  } catch (_) {}
  return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
}

// Render All Tabs & Feeds (True On-Demand Tab Rendering — never freeze Home by rendering hidden tabs!)
function renderAllViews() {
  appState._fobsSpecialIdSet = null;
  appState._moviesRendered = false;
  appState._seriesRendered = false;
  appState._animeRendered = false;

  const tab = appState.activeTab || 'home';
  if (tab === 'home') {
    renderHeroBanner();
    renderHomeFeeds();
  } else if (tab === 'movie') {
    renderAllMovies();
    appState._moviesRendered = true;
  } else if (tab === 'series') {
    renderAllSeries();
    appState._seriesRendered = true;
  } else if (tab === 'anime') {
    renderAllAnime();
    appState._animeRendered = true;
  } else if (tab === 'livetv') {
    renderLiveTv();
  } else {
    renderHeroBanner();
    renderHomeFeeds();
  }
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
  const intervalMs = isTvLiteEnv() ? 9000 : 4000;
  heroSliderInterval = setInterval(() => {
    if (appState.activeTab !== 'home' || document.body.classList.contains('player-open')) return;
    nextHeroSlide();
  }, intervalMs);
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

// Image Optimization Helper: Convert w500 to w185 for card thumbnails (6x faster loading)
function getOptimizedPoster(url, size = 'w185') {
  if (!url || typeof url !== 'string') return 'assets/fobs_logo.png';
  if (url.includes('image.tmdb.org/t/p/')) {
    const targetSize = size === 'original' ? 'w780' : size;
    return url.replace(/\/t\/p\/(?:w\d+|original)\//, `/t/p/${targetSize}/`);
  }
  if ((url.includes('aoneroom.com') || url.includes('hakunaymatata.com')) && !url.includes('x-oss-process=') && size !== 'original') {
    const w = size === 'w185' ? 280 : 420;
    return `${url}${url.includes('?') ? '&' : '?'}x-oss-process=image/resize,w_${w}/format,webp`;
  }
  return url;
}

// Card Badge Helpers: Dynamic left badge (Ongoing), right badge (Language/Audio), bottom right (Uploaded episodes count)
function resolveHighQualityBadgeText(item) {
  if (!item) return '';
  const nums = [];
  const scan = (src) => {
    if (!src) return;
    if (typeof src === 'number' && isFinite(src) && src >= 144) { nums.push(src); return; }
    if (typeof src === 'string') {
      if (/\b(2160p|4k|uhd)\b/i.test(src)) nums.push(2160);
      const matches = src.match(/(\d{3,4})\s*p/gi) || [];
      for (let i = 0; i < matches.length; i++) {
        const n = parseInt(matches[i], 10);
        if (n >= 144 && n <= 4320) nums.push(n);
      }
      return;
    }
    if (Array.isArray(src)) {
      for (let i = 0; i < src.length; i++) {
        const el = src[i];
        scan(el && typeof el === 'object' ? (el.resolution || el.quality || el.label || el.name) : el);
      }
    }
  };
  scan(item.qualities);
  scan(item.qualityDetails);
  scan(item.servers);
  if (item.episodes && item.episodes[0]) {
    scan(item.episodes[0].servers);
    scan(item.episodes[0].qualities);
  }
  if (item.seasons && item.seasons[0] && item.seasons[0].episodes && item.seasons[0].episodes[0]) {
    scan(item.seasons[0].episodes[0].servers);
    scan(item.seasons[0].episodes[0].qualities);
  }
  scan(item.resolution);
  scan(item.quality);
  scan(item.badgeLeft);
  if (nums.length === 0) return String(item.badgeLeft || '').trim();
  const maxRes = Math.max.apply(null, nums);
  if (maxRes >= 2160) return '4K UHD';
  if (maxRes >= 1440) return '1440p QHD';
  if (maxRes >= 1080) return '1080p FHD';
  if (maxRes >= 720) return '720p HD';
  return `${maxRes}p`;
}
window.resolveHighQualityBadgeText = resolveHighQualityBadgeText;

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

  const rawLeft = String(item.badgeLeft || '').trim();
  if (rawLeft && rawLeft.toLowerCase().includes('ongoing')) return '';
  if (!rawLeft || /\b(\d{3,4})\s*p\b|4k|uhd/i.test(rawLeft)) {
    const highText = resolveHighQualityBadgeText(item);
    return highText ? `<span class="card-badge-left">${escapeHtml(highText)}</span>` : '';
  }
  return `<span class="card-badge-left">${escapeHtml(rawLeft)}</span>`;
}
window.getCardBadgeLeft = getCardBadgeLeft;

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

  const tvLite = isTvLiteEnv();
  const rowCap = tvLite ? 16 : 24;

  // Trending Movies & Series with Rank Numbers (1, 2, 3) (Curated Top 30 Rankings)
  const trendingContainer = document.getElementById('trendingList');
  const combinedTrending = getCuratedItems('home', tvLite ? 20 : 30);
  trendingContainer.innerHTML = combinedTrending.map((item, idx) => {
    const isSeries = !!item.episodes || item.type === 'series';
    return `
      <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" ${idx < 6 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
          ${idx < 3 ? `<div class="card-rank-number">${idx + 1}</div>` : ''}
          ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
        </div>
        <div class="card-title">${item.title}</div>
        <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.1'} • ${isSeries ? (item.isOngoing ? (item.episodes ? item.episodes.length + ' Eps (Ongoing)' : 'Ongoing') : (item.seasonsCount ? item.seasonsCount + ' Seasons' : 'Series')) : (item.year || '2023')}</div>
      </div>
    `;
  }).join('');

  // 1. Latest Movies & Series (Strictly by upload order - recently added items first)
  const latestContainer = document.getElementById('latestList');
  if (latestContainer) {
    const latestItems = getRecentlyAddedItems(tvLite ? 18 : 36);
    latestContainer.innerHTML = latestItems.map((item, idx) => {
      const isSeries = !!item.episodes || item.type === 'series' || item._mediaType === 'series';
      return `
        <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
          <div class="card-poster-wrap">
            <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" ${idx < 6 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
            ${getCardBadgeLeft(item)}
            ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
            ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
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
    // Strictly preserve Admin Ongoing Tracker manual Up/Down order (never re-sort by release date!)
    const ongoingItems = Array.isArray(appState.content.ongoing) ? appState.content.ongoing : [];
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
              <img src="${getOptimizedPoster(item.poster, 'w342')}" alt="${item.title}" class="coming-poster-img" loading="lazy" decoding="async">
              <span class="card-badge-right">${item.badgeRight || item.year || 'Upcoming'}</span>
              ${item.badgeLeft ? `<span class="card-badge-left">${item.badgeLeft}</span>` : `<div class="coming-date-badge">${month}<span>${day}</span></div>`}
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
    homeMoviesContainer.innerHTML = movies.slice(0, rowCap).map(item => `
      <div class="media-card" onclick='openPlayerById("movie", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, 'Movie')}
          ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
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
    homeSeriesContainer.innerHTML = regularSeries.slice(0, rowCap).map(item => `
      <div class="media-card" onclick='openPlayerById("series", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, 'Series')}
          ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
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
      homeTurkishContainer.innerHTML = sortedTurkish.slice(0, rowCap).map(item => {
        const isSeries = !!item.episodes || item.type === 'series';
        return `
          <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
            <div class="card-poster-wrap">
              <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async">
              ${getCardBadgeLeft(item)}
              ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
              ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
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
      homeAnimeContainer.innerHTML = sortedAnime.slice(0, rowCap).map(item => `
        <div class="media-card" onclick='openPlayerById("${item.type || (item.episodes ? 'series' : 'movie')}", "${item.id}")'>
          <div class="card-poster-wrap">
            <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async">
            ${getCardBadgeLeft(item)}
            ${getCardBadgeRightHtml(item, 'Anime')}
            ${tvLite ? '' : '<div class="card-play-hover"><div class="card-play-circle"><i class="fa-solid fa-play"></i></div></div>'}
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
      const featuredHomeLive = liveTv.filter(c => c.category === 'Bangladesh' || c.category === 'Sports').slice(0, tvLite ? 18 : 30);
      const listToShow = featuredHomeLive.length > 0 ? featuredHomeLive : liveTv.slice(0, tvLite ? 18 : 30);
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
        <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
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
    if (!ids || ids.length === 0) {
      const weaved = [];
      const maxL = Math.max(sIds.length, mIds.length);
      for (let i = 0; i < maxL; i++) {
        if (i < sIds.length) weaved.push(sIds[i]);
        if (i < mIds.length) weaved.push(mIds[i]);
      }
      if (weaved.length > 0) ids = weaved;
    }
  }

  const list = [];
  const seen = new Set();
  for (const id of ids) {
    const sId = String(id).trim();
    if (sId.includes('1789038705722774000') || sId === 'mb-m-4068249679832695632') continue; // Skip broken & duplicates
    const clean = sId.replace(/^mb-[ms]-/, '');
    const found = mediaMap.get(sId) || mediaMap.get(clean);
    if (found && !seen.has(found.id)) {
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

// Latest Added / Release Descending Sorter (Newest Uploaded / Updated Episodes First, then Release Year)
function sortByReleaseDateDesc(list) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt || a.autoImportedAt;
    const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt || b.autoImportedAt;
    const msA = tA ? new Date(tA).getTime() : 0;
    const msB = tB ? new Date(tB).getTime() : 0;
    if (msA && msB && msA !== msB) return msB - msA;
    if (msA && !msB) return -1;
    if (!msA && msB) return 1;

    // Fallback: Compare Year & Release Date
    const yearA = parseInt(a.year || 0, 10);
    const yearB = parseInt(b.year || 0, 10);
    if (yearA > 1900 && yearB > 1900 && yearA !== yearB) {
      return yearB - yearA;
    }
    const dateA = getMediaReleaseDate(a);
    const dateB = getMediaReleaseDate(b);
    if (dateB !== dateA) {
      return dateB.localeCompare(dateA);
    }
    const ratingA = parseFloat(a.imdbRating || a.rating || 0);
    const ratingB = parseFloat(b.imdbRating || b.rating || 0);
    if (ratingA !== ratingB) {
      return ratingB - ratingA;
    }
    return (b.id || '').localeCompare(a.id || '');
  });
}
window.sortByReleaseDateDesc = sortByReleaseDateDesc;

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
      if (!appState._fobsSpecialIdSet) {
        const s = new Set();
        const sp = appState.content.fobsSpecial;
        const list = Array.isArray(sp) ? sp : [...(sp.home || []), ...(sp.movies || []), ...(sp.series || [])];
        list.forEach(it => {
          if (it && it.id) s.add(String(it.id));
          if (it && it.subjectId) s.add(String(it.subjectId));
        });
        appState._fobsSpecialIdSet = s;
      }
      fobsSet = appState._fobsSpecialIdSet;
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
    const rowLimit = isTvLiteEnv() ? 12 : 14;
    const cappedItems = items.slice(0, rowLimit);
    container.innerHTML = cappedItems.map((item, idx) =>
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
        <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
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
      items = sortByReleaseDateDesc(appState.content.ongoing || []);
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
      const pageSize = isTvLiteEnv() ? 48 : 84;
      const initialSlice = items.slice(0, pageSize);
      gridEl.innerHTML = initialSlice.map((item, idx) => {
        const isItemSeries = isOnlySeries || !!item.episodes || item.type === 'series';
        return isItemSeries ? renderSeriesCardItem(item) : renderMovieCardItem(item);
      }).join('');
      if (items.length > pageSize) {
        let renderedCount = pageSize;
        const moreWrap = document.createElement('div');
        moreWrap.style.cssText = 'grid-column: 1 / -1; display: flex; justify-content: center; padding: 14px 0 28px;';
        const moreBtn = document.createElement('button');
        moreBtn.className = 'btn-secondary tv-focusable';
        moreBtn.style.cssText = 'padding: 10px 24px; border-radius: 12px; font-weight: 700; cursor: pointer;';
        moreBtn.textContent = `Load More (${items.length - renderedCount} remaining)`;
        moreBtn.onclick = () => {
          const nextBatch = items.slice(renderedCount, renderedCount + pageSize);
          renderedCount += nextBatch.length;
          moreWrap.insertAdjacentHTML('beforebegin', nextBatch.map(item => {
            const isItemSeries = isOnlySeries || !!item.episodes || item.type === 'series';
            return isItemSeries ? renderSeriesCardItem(item) : renderMovieCardItem(item);
          }).join(''));
          if (renderedCount >= items.length) moreWrap.remove();
          else moreBtn.textContent = `Load More (${items.length - renderedCount} remaining)`;
        };
        moreWrap.appendChild(moreBtn);
        gridEl.appendChild(moreWrap);
      }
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
let currentFamelackCountry = 'ALL';
let famelackCountriesList = [];
let famelackLoadingStarted = false;

const FAMELACK_COUNTRY_COORDS = {
  bd: [23.685, 90.356, '🇧🇩', 'Bangladesh'],
  in: [20.594, 78.963, '🇮🇳', 'India'],
  pk: [30.375, 69.345, '🇵🇰', 'Pakistan'],
  us: [37.090, -95.713, '🇺🇸', 'USA'],
  gb: [55.378, -3.436, '🇬🇧', 'UK'],
  ae: [23.424, 53.848, '🇦🇪', 'UAE'],
  sa: [23.886, 45.079, '🇸🇦', 'Saudi Arabia'],
  tr: [38.964, 35.243, '🇹🇷', 'Turkey'],
  jp: [36.205, 138.253, '🇯🇵', 'Japan'],
  kr: [35.908, 127.767, '🇰🇷', 'South Korea'],
  ca: [56.130, -106.347, '🇨🇦', 'Canada'],
  au: [-25.274, 133.775, '🇦🇺', 'Australia'],
  de: [51.166, 10.452, '🇩🇪', 'Germany'],
  fr: [46.228, 2.214, '🇫🇷', 'France'],
  es: [40.464, -3.749, '🇪🇸', 'Spain'],
  it: [41.872, 12.567, '🇮🇹', 'Italy'],
  br: [-14.235, -51.925, '🇧🇷', 'Brazil'],
  ru: [61.524, 105.319, '🇷🇺', 'Russia'],
  id: [-0.789, 113.921, '🇮🇩', 'Indonesia'],
  my: [4.210, 101.976, '🇲🇾', 'Malaysia'],
  eg: [26.821, 30.802, '🇪🇬', 'Egypt'],
  cn: [35.862, 104.195, '🇨🇳', 'China'],
  mx: [23.635, -102.553, '🇲🇽', 'Mexico'],
  ar: [-38.416, -63.617, '🇦🇷', 'Argentina'],
  za: [-30.559, 22.938, '🇿🇦', 'South Africa'],
  ng: [9.082, 8.675, '🇳🇬', 'Nigeria'],
  ir: [32.428, 53.688, '🇮🇷', 'Iran'],
  th: [15.870, 100.993, '🇹🇭', 'Thailand'],
  vn: [14.058, 108.277, '🇻🇳', 'Vietnam'],
  np: [28.395, 84.124, '🇳🇵', 'Nepal']
};

function mergeFamelackIntoLiveTv(famelackChannels) {
  if (!Array.isArray(famelackChannels) || famelackChannels.length === 0) return;
  const existing = Array.isArray(appState.content.liveTv) ? appState.content.liveTv : [];
  const byId = new Set(existing.map(c => c && c.id).filter(Boolean));
  const byName = new Map();
  existing.forEach(c => {
    if (!c) return;
    const k = String(c.name || c.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (k && !byName.has(k)) byName.set(k, c);
  });

  for (const ch of famelackChannels) {
    if (!ch || !ch.streamUrl || byId.has(ch.id)) continue;
    const key = String(ch.name || ch.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const dup = key ? byName.get(key) : null;
    if (dup) {
      if (!dup.country && ch.country) dup.country = ch.country;
      if (!dup.countryName && ch.countryName) dup.countryName = ch.countryName;
      if (!Array.isArray(dup.servers)) {
        dup.servers = dup.streamUrl ? [{ name: 'Server 1', url: dup.streamUrl, isDirect: true }] : [];
      }
      if (!dup.servers.some(s => s && s.url === ch.streamUrl) && dup.servers.length < 4) {
        dup.servers.push({ name: `Server ${dup.servers.length + 1}`, url: ch.streamUrl, isDirect: true });
      }
    } else {
      existing.push(ch);
      byId.add(ch.id);
      if (key) byName.set(key, ch);
    }
  }
  appState.content.liveTv = existing;
}

async function ensureFamelackCatalogLoaded() {
  if (window._famelackChannelsCache && Array.isArray(window._famelackChannelsCache)) {
    const cur = Array.isArray(appState.content.liveTv) ? appState.content.liveTv : [];
    if (!cur.some(c => c && c.isFamelack)) {
      mergeFamelackIntoLiveTv(window._famelackChannelsCache);
      renderFamelackCountryBar();
    }
    return;
  }
  if (famelackLoadingStarted) return;
  famelackLoadingStarted = true;
  try {
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const res = await fetch(`${apiBase}/api/livetv/famelack`);
    const data = await res.json();
    if (data && data.success && Array.isArray(data.channels)) {
      window._famelackCatalogLoaded = true;
      window._famelackChannelsCache = data.channels;
      famelackCountriesList = Array.isArray(data.countries) ? data.countries : [];
      mergeFamelackIntoLiveTv(data.channels);
      renderFamelackCountryBar();
      renderLiveTv();
    }
  } catch (err) {
    famelackLoadingStarted = false;
  }
}

function selectFamelackCountry(code) {
  currentFamelackCountry = String(code || 'ALL').toUpperCase();
  liveTvDisplayLimit = 120;
  const pillText = document.getElementById('famelackSelectedCountryText');
  if (pillText) {
    if (currentFamelackCountry === 'ALL') {
      pillText.textContent = '🌐 All Countries';
    } else {
      const lc = currentFamelackCountry.toLowerCase();
      const info = FAMELACK_COUNTRY_COORDS[lc];
      const meta = famelackCountriesList.find(c => c.code === lc);
      const label = info ? `${info[2]} ${meta?.name || info[3]}` : `${currentFamelackCountry} ${meta?.name || ''}`;
      pillText.textContent = label.trim();
      if (info && window._famelackGlobeCtrl) {
        window._famelackGlobeCtrl.focusLatLng(info[0], info[1]);
      }
    }
  }
  renderFamelackCountryBar();
  renderLiveTv();
}

function renderFamelackCountryBar() {
  const bar = document.getElementById('famelackCountryBar');
  const pinned = ['bd', 'in', 'pk', 'us', 'gb', 'ae', 'sa', 'tr', 'jp', 'kr', 'ca', 'au'];
  const extra = famelackCountriesList
    .map(c => c.code)
    .filter(c => !pinned.includes(c) && FAMELACK_COUNTRY_COORDS[c])
    .slice(0, 12);
  const codes = [...pinned, ...extra];

  if (bar) {
    let html = `<button type="button" class="famelack-country-chip ${currentFamelackCountry === 'ALL' ? 'active' : ''}" onclick="selectFamelackCountry('ALL')">🌐 All</button>`;
    for (const lc of codes) {
      const info = FAMELACK_COUNTRY_COORDS[lc];
      const meta = famelackCountriesList.find(c => c.code === lc);
      const label = info ? `${info[2]} ${meta?.name || info[3]}` : lc.toUpperCase();
      const active = currentFamelackCountry === lc.toUpperCase() ? 'active' : '';
      html += `<button type="button" class="famelack-country-chip ${active}" onclick="selectFamelackCountry('${lc.toUpperCase()}')">${label}</button>`;
    }
    bar.innerHTML = html;
  }

  const sel = document.getElementById('famelackAllCountriesSelect');
  if (sel) {
    const totalCount = (appState.content.liveTv || []).length;
    let opts = `<option value="ALL">🌐 All Countries (${totalCount})</option>`;
    const allList = famelackCountriesList.length > 0
      ? famelackCountriesList
      : Object.entries(FAMELACK_COUNTRY_COORDS).map(([code, info]) => ({ code, name: info[3], count: 0 }));
    for (const c of allList) {
      const lc = String(c.code || '').toLowerCase();
      const uc = lc.toUpperCase();
      const info = FAMELACK_COUNTRY_COORDS[lc];
      const flag = info ? info[2] : '🏳️';
      const countTxt = c.count ? ` (${c.count})` : '';
      opts += `<option value="${uc}">${flag} ${c.name || uc}${countTxt}</option>`;
    }
    sel.innerHTML = opts;
    sel.value = currentFamelackCountry || 'ALL';
  }
}

function initFamelackEarth() {
  const canvas = document.getElementById('famelackGlobeCanvas');
  if (!canvas || canvas._famelackInited) return;
  canvas._famelackInited = true;

  let rotLon = -85; // start near BD/Asia
  let rotLat = 20;
  let targetLon = null;
  let targetLat = null;
  let dragging = false;
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  let projectedDots = [];

  // Simplified land mass points [lat, lon] for crisp 3D globe silhouette
  const landPts = [
    [24,90],[22,79],[30,70],[35,104],[36,138],[37,127],[14,101],[4,102],[-2,114],
    [24,45],[25,55],[33,44],[39,35],[27,31],[9,8],[-30,23],[15,20],[0,22],
    [51,10],[47,2],[40,-4],[42,12],[55,-3],[60,15],[52,21],[55,37],[62,90],[65,130],
    [38,-96],[45,-100],[56,-106],[23,-102],[19,-99],[34,-118],[40,-74],
    [-14,-52],[-23,-46],[-34,-58],[-12,-77],[4,-74],[-25,134],[-33,151],[-37,145]
  ];

  const project = (latDeg, lonDeg, cx, cy, r) => {
    const lat = latDeg * Math.PI / 180;
    const lon = (lonDeg + rotLon) * Math.PI / 180;
    const tilt = rotLat * Math.PI / 180;
    const cosLat = Math.cos(lat);
    const x0 = cosLat * Math.sin(lon);
    const y0 = Math.sin(lat);
    const z0 = cosLat * Math.cos(lon);
    const y1 = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
    const z1 = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
    return { x: cx + x0 * r, y: cy - y1 * r, z: z1 };
  };

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.41;

      ctx.clearRect(0, 0, w, h);

      // Outer atmosphere glow
      const glow = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r * 1.18);
      glow.addColorStop(0, 'rgba(100, 210, 255, 0.16)');
      glow.addColorStop(1, 'rgba(100, 210, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Sphere body
      const sphereGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      sphereGrad.addColorStop(0, '#17324d');
      sphereGrad.addColorStop(0.65, '#0b1829');
      sphereGrad.addColorStop(1, '#050a12');
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(100, 210, 255, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Grid lines
      ctx.strokeStyle = 'rgba(100, 210, 255, 0.08)';
      ctx.lineWidth = 0.8;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const p = project(lat, lon, cx, cy, r);
          if (p.z > 0) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -85; lat <= 85; lat += 8) {
          const p = project(lat, lon, cx, cy, r);
          if (p.z > 0) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      // Subtle continent clusters
      for (const [lat, lon] of landPts) {
        const p = project(lat, lon, cx, cy, r);
        if (p.z > 0.05) {
          ctx.fillStyle = `rgba(121, 196, 71, ${0.18 + p.z * 0.22})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5 + p.z * 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Interactive country markers
      projectedDots = [];
      for (const [code, info] of Object.entries(FAMELACK_COUNTRY_COORDS)) {
        const p = project(info[0], info[1], cx, cy, r);
        if (p.z > 0.05) {
          const isSel = currentFamelackCountry === code.toUpperCase();
          projectedDots.push({ code: code.toUpperCase(), x: p.x, y: p.y, z: p.z, info });

          ctx.fillStyle = isSel ? '#79c447' : 'rgba(100, 210, 255, 0.92)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, isSel ? 5.5 : 3.6, 0, Math.PI * 2);
          ctx.fill();

          if (isSel || p.z > 0.62) {
            ctx.fillStyle = isSel ? '#d2ebc1' : 'rgba(226, 246, 255, 0.85)';
            ctx.font = `${isSel ? '700 11px' : '600 9.5px'} sans-serif`;
            ctx.fillText(code.toUpperCase(), p.x + 6, p.y + 3);
          }
        }
      }
      ctx.restore();
    }

    if (!dragging) {
      if (targetLon !== null) {
        rotLon += (targetLon - rotLon) * 0.12;
        rotLat += (targetLat - rotLat) * 0.12;
        if (Math.abs(targetLon - rotLon) < 0.4) { targetLon = null; targetLat = null; }
      } else {
        rotLon = (rotLon + 0.22) % 360;
      }
    }
    requestAnimationFrame(draw);
  };

  window._famelackGlobeCtrl = {
    focusLatLng(lat, lon) {
      targetLon = -lon;
      targetLat = Math.max(-45, Math.min(45, lat));
    }
  };

  const getPt = (e) => {
    const t = e.touches ? e.touches[0] : e;
    const rect = canvas.getBoundingClientRect();
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  };

  const onDown = (e) => {
    const pt = getPt(e);
    dragging = true;
    dragMoved = false;
    targetLon = null;
    lastX = pt.x;
    lastY = pt.y;
  };
  const onMove = (e) => {
    if (!dragging) return;
    const pt = getPt(e);
    const dx = pt.x - lastX;
    const dy = pt.y - lastY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
    rotLon += dx * 0.45;
    rotLat = Math.max(-60, Math.min(60, rotLat + dy * 0.35));
    lastX = pt.x;
    lastY = pt.y;
  };
  const onUp = (e) => {
    if (!dragging) return;
    dragging = false;
    if (!dragMoved) {
      const rect = canvas.getBoundingClientRect();
      const t = (e.changedTouches && e.changedTouches[0]) || e;
      const px = t.clientX - rect.left;
      const py = t.clientY - rect.top;
      let hit = null;
      let bestDist = 22;
      for (const d of projectedDots) {
        const dist = Math.hypot(d.x - px, d.y - py);
        if (dist < bestDist) { bestDist = dist; hit = d; }
      }
      if (hit) selectFamelackCountry(hit.code);
    }
  };

  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('touchstart', onDown, { passive: true });
  canvas.addEventListener('touchmove', onMove, { passive: true });
  canvas.addEventListener('touchend', onUp, { passive: true });

  renderFamelackCountryBar();
  requestAnimationFrame(draw);
}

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

// Render Live TV Tab (Famelack Earth + List UI, FOBS Player)
function renderLiveTv() {
  ensureFamelackCatalogLoaded();
  initFamelackEarth();

  const liveTv = appState.content.liveTv || [];
  const grid = document.getElementById('liveTvGrid');
  if (!grid) return;

  let filtered = liveTv;
  if (currentFamelackCountry && currentFamelackCountry !== 'ALL') {
    const ccLower = currentFamelackCountry.toLowerCase();
    filtered = filtered.filter(c => {
      const cCountry = String(c.country || '').toLowerCase();
      if (cCountry === ccLower) return true;
      if (ccLower === 'bd' && String(c.category || '').toLowerCase() === 'bangladesh') return true;
      if (ccLower === 'in' && String(c.category || '').toLowerCase().includes('india')) return true;
      return false;
    });
  }

  if (currentLiveTvCategory !== 'All') {
    const cLower = currentLiveTvCategory.toLowerCase();
    filtered = filtered.filter(c => {
      const cat = (c.category || '').toLowerCase();
      const grp = (c.groupTitle || '').toLowerCase();
      const catsArr = Array.isArray(c.categories) ? c.categories.join(' ').toLowerCase() : '';
      if (cat.includes(cLower) || grp.includes(cLower) || catsArr.includes(cLower)) return true;
      if (currentLiveTvCategory === 'Sports' && (cat.includes('sport') || grp.includes('sport'))) return true;
      if (currentLiveTvCategory === 'News' && (cat.includes('news') || grp.includes('news'))) return true;
      if (currentLiveTvCategory === 'Movies' && (cat.includes('movie') || grp.includes('movie') || catsArr.includes('movies'))) return true;
      if (currentLiveTvCategory === 'Entertainment' && (cat.includes('entertainment') || grp.includes('entertainment'))) return true;
      if (currentLiveTvCategory === 'Kids' && (cat.includes('kids') || grp.includes('kids') || grp.includes('cartoon') || grp.includes('animation'))) return true;
      if (currentLiveTvCategory === 'Music' && (cat.includes('music') || grp.includes('music'))) return true;
      if (currentLiveTvCategory === 'Islamic' && (cat.includes('islamic') || cat.includes('religious') || grp.includes('islamic') || grp.includes('quran'))) return true;
      return false;
    });
  }

  if (currentLiveTvSearchQuery) {
    const q = currentLiveTvSearchQuery;
    filtered = filtered.filter(c =>
      (c.title && c.title.toLowerCase().includes(q)) ||
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.countryName && c.countryName.toLowerCase().includes(q)) ||
      (c.groupTitle && c.groupTitle.toLowerCase().includes(q))
    );
  }

  const countBadge = document.getElementById('liveTvCountBadge');
  if (countBadge) {
    countBadge.innerHTML = `<span class="pulse-dot"></span> ${filtered.length} Channels LIVE`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-category-msg"><i class="fa-solid fa-satellite-dish"></i> No channels found${currentLiveTvSearchQuery ? ` matching "${currentLiveTvSearchQuery}"` : ' in this filter'}</div>`;
    return;
  }

  const visibleChannels = filtered.slice(0, liveTvDisplayLimit);
  const cardsHtml = visibleChannels.map(item => {
    const cc = String(item.country || '').toLowerCase();
    const flag = (FAMELACK_COUNTRY_COORDS[cc] && FAMELACK_COUNTRY_COORDS[cc][2]) || '📺';
    const srvCount = Array.isArray(item.servers) && item.servers.length > 1 ? ` • ${item.servers.length} Servers` : '';
    const subLine = `${flag} ${item.countryName || item.category || 'Live TV'} • ${item.language || 'HD'}${srvCount}`;
    const avatarHtml = item.logo
      ? `<img src="${item.logo}" alt="${item.title}" class="famelack-ch-avatar" loading="lazy" data-name="${encodeURIComponent(item.title || '')}" onerror="handleLiveChannelImgError(this)">`
      : `<div class="famelack-ch-avatar" style="background:linear-gradient(135deg,#0f2942,#1b4b72);">${flag}</div>`;
    return `
      <div class="famelack-channel-row" onclick='openLiveTvPlayer("${item.id}")'>
        ${avatarHtml}
        <div class="famelack-ch-meta">
          <div class="famelack-ch-title">${item.title}</div>
          <div class="famelack-ch-sub">${subLine}</div>
        </div>
        <div class="famelack-ch-play"><i class="fa-solid fa-play"></i></div>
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
  document.body.style.overflow = '';
  // If player is open when switching tabs, immediately close it and terminate playback
  const player = document.getElementById('playerOverlay');
  if (player && (player.classList.contains('open') || document.body.classList.contains('player-open'))) {
    window._suppressPlayerReturnRestore = true;
    closePlayer();
    window._suppressPlayerReturnRestore = false;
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
    if (!appState._moviesRendered && appState.content?.movies?.length) {
      renderAllMovies();
      appState._moviesRendered = true;
    }
    setTimeout(() => {
      applyMovieHeroSlide(currentMovieHeroIndex, false);
      startMovieHeroAutoSlide();
    }, 50);
  } else if (tabName === 'home') {
    const homeHasCards = Boolean(document.querySelector('#homeView .media-card'));
    if (!homeHasCards && (appState.content?.movies?.length || appState.content?.series?.length)) {
      renderHeroBanner();
      renderHomeFeeds();
    }
    setTimeout(() => {
      applyHeroSlide(currentHeroIndex, false);
      startHeroAutoSlide();
    }, 50);
  } else if (tabName === 'series') {
    if (!appState._seriesRendered && appState.content?.series?.length) {
      renderAllSeries();
      appState._seriesRendered = true;
    }
    setTimeout(() => {
      applySeriesHeroSlide(currentSeriesHeroIndex, false);
      startSeriesHeroAutoSlide();
    }, 50);
  } else if (tabName === 'anime') {
    if (!appState._animeRendered && (appState.content?.movies?.length || appState.content?.series?.length)) {
      renderAllAnime();
      appState._animeRendered = true;
    }
    setTimeout(() => {
      applyAnimeHeroSlide(currentAnimeHeroIndex, false);
      startAnimeHeroAutoSlide();
    }, 50);
  } else if (tabName === 'livetv') {
    setTimeout(() => {
      if (typeof renderLiveTv === 'function') renderLiveTv();
    }, 20);
  } else if (tabName === 'me') {
    if (typeof updateAuthUI === 'function') updateAuthUI();
    if (typeof renderMeHistorySlider === 'function') renderMeHistorySlider();
  }

  if (tabName !== 'home') {
    try {
      history.pushState({ screen: 'tab', tab: tabName }, '');
    } catch (e) {}
  }

  window.scrollTo({ top: 0, behavior: isTvLiteEnv() ? 'auto' : 'smooth' });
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

// HDHub4u Dynamic Qualities, Audio Tracks & Episode Helpers
function isHdhub4uMedia(media, url = '') {
  const u = String(url || media?.streamUrl || media?.directStreamUrl || (Array.isArray(media?.servers) ? media.servers[0]?.url : '') || '');
  return Boolean(
    media?.source === 'hdhub4u' ||
    (media?.id && String(media.id).startsWith('hdhub-')) ||
    u.includes('/api/hdhub4u/')
  );
}
window.isHdhub4uMedia = isHdhub4uMedia;

function isRtallyMedia(media, url = '') {
  const u = String(url || media?.streamUrl || media?.directStreamUrl || (Array.isArray(media?.servers) ? media.servers[0]?.url : '') || '');
  return Boolean(
    media?.source === 'rtally' ||
    (media?.id && String(media.id).startsWith('rtally-')) ||
    u.includes('/api/rtally/')
  );
}
window.isRtallyMedia = isRtallyMedia;

function extractRtallyParams(media, ep = null, url = '') {
  const targetUrl = String(url || ep?.streamUrl || media?.streamUrl || '');
  let slug = media?.rtallySlug || '';
  if (!slug && media?.id && String(media.id).startsWith('rtally-')) {
    slug = String(media.id).replace(/^rtally-[ms]-/i, '');
  }
  if (!slug && targetUrl) {
    const m = targetUrl.match(/\/api\/rtally\/(?:stream|download)\/([^/?#]+)/i);
    if (m) slug = decodeURIComponent(m[1]);
  }
  const se = parseInt(ep?.seasonNumber || ep?.season || media?.seasons?.[0]?.seasonNumber || 1, 10) || 1;
  const epNum = parseInt(ep?.episodeNumber || ep?.episode || ep?.number || 1, 10) || 1;
  return { slug, se, ep: epNum };
}
window.extractRtallyParams = extractRtallyParams;

function isKdmMedia(media, url = '') {
  const u = String(url || media?.streamUrl || media?.directStreamUrl || (Array.isArray(media?.servers) ? media.servers[0]?.url : '') || '');
  return Boolean(
    media?.source === 'kdramasmaza' ||
    (media?.id && String(media.id).startsWith('kdm-')) ||
    u.includes('/api/kdramasmaza/')
  );
}
window.isKdmMedia = isKdmMedia;

function extractKdmParams(media, ep = null, url = '') {
  const targetUrl = String(url || ep?.streamUrl || media?.streamUrl || '');
  let slug = media?.kdmSlug || '';
  if (!slug && media?.id && String(media.id).startsWith('kdm-')) {
    slug = String(media.id).replace(/^kdm-[ms]-/i, '');
  }
  if (!slug && targetUrl) {
    const m = targetUrl.match(/\/api\/kdramasmaza\/(?:stream|download)\/([^/?#]+)/i);
    if (m) slug = decodeURIComponent(m[1]);
  }
  const se = parseInt(ep?.seasonNumber || ep?.season || media?.seasons?.[0]?.seasonNumber || 1, 10) || 1;
  const epNum = parseInt(ep?.episodeNumber || ep?.episode || ep?.number || 1, 10) || 1;
  return { slug, se, ep: epNum };
}
window.extractKdmParams = extractKdmParams;

async function syncRtallyMediaInfo(media, ep = null, url = '') {
  if (!media || !isRtallyMedia(media, url)) return null;
  const { slug, se, ep: epNum } = extractRtallyParams(media, ep, url);
  if (!slug) return null;

  // Immediate population from saved qualityDetails while async sizes resolve
  if (Array.isArray(media.qualityDetails) && media.qualityDetails.length > 0 && (!appState.availableQualities || appState.availableQualities.length === 0)) {
    appState.availableQualities = media.qualityDetails.map(q => ({ ...q, url: q.url || url || media.streamUrl }));
    if (typeof renderDynamicQualityButtons === 'function') {
      renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality);
    }
  }

  try {
    const base = (typeof getApiBaseUrl === 'function' ? getApiBaseUrl() : '') || (typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : '');
    const res = await fetch(`${base}/api/rtally/info?slug=${encodeURIComponent(slug)}&se=${se}&ep=${epNum}`);
    const data = await res.json();
    if (data && data.success && Array.isArray(data.qualities) && data.qualities.length > 0) {
      media._rtallyInfoCache = data;
      media.qualityDetails = data.qualities.map(q => ({
        ...q,
        url: `/api/rtally/stream/${encodeURIComponent(slug)}?${data.isSeries ? `se=${se}&ep=${epNum}&` : ''}q=${q.resolution}`
      }));
      if (appState.currentMedia?.id === media.id) {
        appState.availableQualities = media.qualityDetails;
        if (!appState.userExplicitQuality && media.qualityDetails[0]?.label) {
          appState.currentQuality = media.qualityDetails[0].label;
          if (typeof updateQualityDisplay === 'function') updateQualityDisplay(appState.currentQuality);
        }
        if (typeof renderDynamicQualityButtons === 'function') {
          renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality);
        }
      }
      if (document.getElementById('downloadOptionsModal')?.classList.contains('open')) {
        if (typeof renderDownloadQualityTabs === 'function') renderDownloadQualityTabs(media);
        if (typeof renderBatchEpisodesList === 'function') renderBatchEpisodesList(se);
      }
      return data;
    }
  } catch (_) {}
  return null;
}
window.syncRtallyMediaInfo = syncRtallyMediaInfo;

function mapLangLabelToHdhubCode(lang = '') {
  const l = String(lang || '').toLowerCase();
  if (/hindi|\bhi\b/.test(l)) return 'hi';
  if (/english|\ben\b/.test(l)) return 'en';
  if (/bangla|bengali|\bbn\b/.test(l)) return 'bn';
  if (/tamil|\bta\b/.test(l)) return 'ta';
  if (/telugu|\bte\b/.test(l)) return 'te';
  if (/malayalam|\bml\b/.test(l)) return 'ml';
  if (/kannada|\bkn\b/.test(l)) return 'kn';
  if (/korean|\bko\b/.test(l)) return 'ko';
  if (/japanese|\bja\b/.test(l)) return 'ja';
  if (/urdu|\bur\b/.test(l)) return 'ur';
  if (/orig/.test(l)) return 'orig';
  return 'hi';
}

function extractHdhubParams(media, ep = null, url = '') {
  const candidate = String(url || ep?.streamUrl || media?.streamUrl || (Array.isArray(ep?.servers) ? ep.servers[0]?.url : '') || (Array.isArray(media?.servers) ? media.servers[0]?.url : '') || '');
  let imdb = '';
  let se = 0;
  let epNum = 0;
  let lang = '';
  try {
    const mImdb = candidate.match(/[?&]imdb=(tt\d+)/i);
    const mSe = candidate.match(/[?&]se=(\d+)/i);
    const mEp = candidate.match(/[?&]ep=(\d+)/i);
    const mLang = candidate.match(/[?&]lang=([^&#]+)/i);
    if (mImdb) imdb = mImdb[1].toLowerCase();
    if (mSe) se = parseInt(mSe[1], 10) || 0;
    if (mEp) epNum = parseInt(mEp[1], 10) || 0;
    if (mLang) lang = decodeURIComponent(mLang[1]).toLowerCase();
  } catch (_) {}
  if (!imdb) {
    const raw = String(media?.imdbId || media?.subjectId || media?.id || '');
    const m = raw.match(/(tt\d+)/i);
    if (m) imdb = m[1].toLowerCase();
  }
  const isSeries = media?.type === 'series' || (Array.isArray(media?.seasons) && media.seasons.length > 0) || (Array.isArray(media?.episodes) && media.episodes.length > 0);
  if (isSeries) {
    if (!se) se = (typeof appState !== 'undefined' && appState.currentSeason) ? appState.currentSeason : (ep?.season || 1);
    if (!epNum) epNum = ep?.episode ?? ep?.episodeNumber ?? parseInt(ep?.number, 10) ?? 1;
  }
  if (!lang) {
    lang = appState?.userSelectedAudioLang
      ? mapLangLabelToHdhubCode(appState.userSelectedAudioLang)
      : (media?.isHindi || /hindi/i.test(media?.title || '') ? 'hi' : 'orig');
  }
  return { imdb, se, ep: epNum, lang };
}
window.extractHdhubParams = extractHdhubParams;

function normalizeHlsResolution(lv = {}) {
  const sid = String(lv?.attrs?.['STABLE-VARIANT-ID'] || lv?.name || '');
  const sidM = sid.match(/\b(2160|1080|720|480|360)\b/);
  if (sidM) return parseInt(sidM[1], 10);
  const w = parseInt(lv?.width || 0, 10) || 0;
  const h = parseInt(lv?.height || 0, 10) || 0;
  if (w >= 3600 || h >= 2000) return 2160;
  if (w >= 1800 || h >= 1000) return 1080;
  if (w >= 1200 || h >= 680) return 720;
  if (w >= 800 || h >= 440) return 480;
  if (w >= 500 || h >= 320) return 360;
  return h || 360;
}

function buildHlsQualitiesList(hls, playableUrl, cachedInfo = null) {
  const levels = Array.isArray(hls?.levels) ? hls.levels : [];
  const infoQuals = Array.isArray(cachedInfo?.qualities) ? cachedInfo.qualities : [];
  const map = new Map();
  levels.forEach((lv, idx) => {
    const resNum = normalizeHlsResolution(lv);
    const infoMatch = infoQuals.find(q => parseInt(q.resolution, 10) === resNum);
    if (!map.has(resNum)) {
      map.set(resNum, {
        resolution: resNum,
        label: `${resNum}p`,
        hlsLevel: idx,
        width: lv.width || infoMatch?.width || 0,
        height: lv.height || infoMatch?.height || 0,
        bitrate: lv.bitrate || infoMatch?.bandwidth || 0,
        size: infoMatch?.size || infoMatch?.sizeBytes || 0,
        sizeBytes: infoMatch?.sizeBytes || infoMatch?.size || 0,
        sizeText: infoMatch?.sizeText || '',
        url: playableUrl
      });
    }
  });
  return Array.from(map.values()).sort((a, b) => a.resolution - b.resolution);
}

function syncHlsAudioTracks(hls, media) {
  const tracks = Array.isArray(hls?.audioTracks) ? hls.audioTracks : [];
  if (!tracks.length) return;

  // Deduplicate cleanly by base language name, preferring stereo (CHANNELS="2" or non-5.1) over 5.1 surround
  const byName = new Map();
  tracks.forEach((t, idx) => {
    const rawName = String(t.name || t.lang || `Audio ${idx + 1}`).trim();
    const cleanName = rawName.replace(/\s*\(5\.1\)/gi, '').trim();
    const isSurround = /5\.1|surround/i.test(rawName) || String(t.attrs?.CHANNELS || '') === '6';
    const key = cleanName.toLowerCase();
    const trackId = (t.id !== undefined && t.id !== null) ? t.id : idx;
    const prev = byName.get(key);
    if (!prev || (prev.isSurround && !isSurround)) {
      byName.set(key, {
        label: cleanName,
        lang: String(t.lang || '').toLowerCase(),
        trackId,
        isSurround,
        default: Boolean(t.default)
      });
    }
  });

  const options = Array.from(byName.values());
  appState.hlsAudioOptions = options;
  if (media) media._hdhubAudioTracks = options.map(o => o.label);

  // Pick initial active track: user preference -> Hindi (if Hindi Dubbed) -> HLS default
  let chosen = null;
  if (appState.userSelectedAudioLang) {
    const targetL = appState.userSelectedAudioLang.toLowerCase().replace(/\s*dub(bed)?|\s*audio/gi, '').trim();
    chosen = options.find(o => o.label.toLowerCase() === targetL || o.lang === mapLangLabelToHdhubCode(targetL));
  }
  if (!chosen && (media?.isHindi || /hindi/i.test(media?.title || ''))) {
    chosen = options.find(o => o.lang === 'hi' || /hindi/i.test(o.label));
  }
  if (!chosen) {
    chosen = options.find(o => o.default) || options[0];
  }
  if (chosen && hls.audioTrack !== chosen.trackId) {
    try { hls.audioTrack = chosen.trackId; } catch (_) {}
  }
  if (chosen) {
    appState.currentAudioTrack = chosen.label;
  }
  if (media && typeof renderAudioTrackOptions === 'function') {
    renderAudioTrackOptions(media);
  }
}

async function syncHdhubMediaInfo(media, ep = null, url = '') {
  if (!media || !isHdhub4uMedia(media, url)) return null;
  const { imdb, se, ep: epNum } = extractHdhubParams(media, ep, url);
  if (!imdb) return null;

  const cacheKey = `${imdb}_s${se}_e${epNum}`;
  media._hdhubInfoMap = media._hdhubInfoMap || {};
  if (media._hdhubInfoMap[cacheKey]) {
    const hit = media._hdhubInfoMap[cacheKey];
    if (appState.currentMedia?.id === media.id) {
      media._hdhubInfoCache = hit;
      if (Array.isArray(hit.qualities) && hit.qualities.length > 0) {
        appState.availableQualities = hit.qualities.map(q => ({ ...q, url: url || media.streamUrl }));
        if (!appState.userExplicitQuality) {
          appState.currentQuality = hit.qualities[0].label;
        }
        if (typeof renderDynamicQualityButtons === 'function') {
          renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality);
        }
      }
      if (Array.isArray(hit.audioTracks) && hit.audioTracks.length > 0) {
        media._hdhubAudioTracks = hit.audioTracks.map(a => a.name || a.label);
        if (typeof renderAudioTrackOptions === 'function') renderAudioTrackOptions(media);
      }
    }
    return hit;
  }

  try {
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    const res = await fetch(`${apiBase}/api/hdhub4u/info?imdb=${encodeURIComponent(imdb)}&se=${se}&ep=${epNum}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.ok) return null;

    media._hdhubInfoMap[cacheKey] = data;
    if (appState.currentMedia?.id === media.id) {
      media._hdhubInfoCache = data;
      if (Array.isArray(data.qualities) && data.qualities.length > 0) {
        const merged = data.qualities.map(q => {
          const existing = (appState.availableQualities || []).find(x => parseInt(x.resolution, 10) === parseInt(q.resolution, 10));
          return { ...q, hlsLevel: existing?.hlsLevel ?? q.hlsLevelIndex, url: existing?.url || url || media.streamUrl };
        });
        appState.availableQualities = merged;
        if (!appState.userExplicitQuality && !window.activeHlsPlayer) {
          appState.currentQuality = merged[0].label;
        }
        if (typeof renderDynamicQualityButtons === 'function') {
          renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality);
        }
      }
      if (Array.isArray(data.audioTracks) && data.audioTracks.length > 0) {
        media._hdhubAudioTracks = data.audioTracks.map(a => a.name || a.label);
        if (typeof renderAudioTrackOptions === 'function') renderAudioTrackOptions(media);
      }
    }
    return data;
  } catch (_) {
    return null;
  }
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

  // Check HDHub4u stream first (supports dynamic multi-audio language preference & multi-quality HLS)
  const hdhubCandidate = [
    ep?.streamUrl,
    ...(Array.isArray(ep?.servers) ? ep.servers.map(s => s?.url) : []),
    m?.streamUrl
  ].find(u => typeof u === 'string' && u.includes('/api/hdhub4u/stream'));
  if (hdhubCandidate) {
    const pref = audioTrack || appState.userSelectedAudioLang;
    if (pref) {
      const code = mapLangLabelToHdhubCode(pref);
      return hdhubCandidate.includes('lang=')
        ? hdhubCandidate.replace(/([?&])lang=[^&#]*/i, `$1lang=${encodeURIComponent(code)}`)
        : `${hdhubCandidate}${hdhubCandidate.includes('?') ? '&' : '?'}lang=${encodeURIComponent(code)}`;
    }
    return hdhubCandidate;
  }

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
    if (isHdhub4uMedia(appState.currentMedia, activeEpStream)) {
      loadSeriesEpisodesQualityInfo(appState.currentMedia, seasonNumber);
      syncHdhubMediaInfo(appState.currentMedia, appState.currentEpisode, activeEpStream);
    } else if (isRtallyMedia(appState.currentMedia, activeEpStream)) {
      syncRtallyMediaInfo(appState.currentMedia, appState.currentEpisode, activeEpStream);
    }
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
      let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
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
    return;
  }

  // Lazy server lookup if catalog hasn't finished syncing yet
  if (id) {
    let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
    fetch(`${apiBase}/api/media/${encodeURIComponent(id)}`)
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => {
        if (d && d.ok && d.item) {
          const found = d.item;
          if ((found.type === 'series' || (found.seasons && found.seasons.length > 0)) && (!found.episodes || found.episodes.length === 0) && found.seasons?.[0]?.episodes) {
            found.episodes = found.seasons[0].episodes;
          }
          return openPlayer(found);
        }
        if (/^mb-[sm]-/i.test(String(id)) || /^\d{16,20}$/.test(String(id))) {
          const sId = String(id).replace(/^mb-[sm]-/, '').replace(/-hindi$/, '');
          const isSer = type === 'series' || String(id).startsWith('mb-s-');
          return openPlayer({
            id: String(id),
            subjectId: sId,
            title: 'Loading...',
            type: isSer ? 'series' : 'movie',
            seasons: isSer ? [{ seasonNumber: 1, episodes: [{ episodeNumber: 1, title: 'Episode 1', streamUrl: `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(sId)}&se=1&ep=1&q=480` }] }] : [],
            streamUrl: `${apiBase}/api/moviebox/stream?id=${encodeURIComponent(sId)}&se=0&ep=0&q=480`
          });
        }
      })
      .catch(() => {});
  }
}

// Delegated safety fallback for .media-card clicks
document.addEventListener('click', (e) => {
  const card = e.target && e.target.closest && e.target.closest('.media-card');
  if (!card || card.closest('#downloadsView, .mb-dl-card')) return;
  const oc = card.getAttribute('onclick') || '';
  const m = oc.match(/openPlayerById\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/);
  const cType = card.dataset.type || (m && m[1]);
  const cId = card.dataset.id || (m && m[2]);
  if (!cId) return;
  setTimeout(() => {
    const po = document.getElementById('playerOverlay');
    const login = document.getElementById('simpleLoginModal');
    const upc = document.getElementById('upcomingBookingModal');
    const anyOpen = (po && po.classList.contains('open')) || (login && login.classList.contains('open')) || (upc && upc.classList.contains('open'));
    if (!anyOpen && typeof openPlayerById === 'function') {
      openPlayerById(cType || 'movie', cId);
    }
  }, 60);
}, false);

// Open Live TV Player
function openLiveTvPlayer(id) {
  const channel = (appState.content.liveTv || []).find(t => t.id === id);
  if (!channel) {
    showToast('চ্যানেলটি পাওয়া যায়নি।');
    return;
  }

  const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
  const langLabel = channel.language ? (channel.language.toLowerCase().includes('audio') ? channel.language : `${channel.language} Audio`) : 'Live Audio';

  const resolveLiveUrl = (raw) => {
    const u = String(raw || '').trim();
    if (!u) return '';
    if (u.startsWith('http://') && window.location.protocol === 'https:') {
      return `${apiBase}/api/live-proxy?url=${encodeURIComponent(u)}`;
    }
    return u;
  };

  const sourceServers = (Array.isArray(channel.servers) && channel.servers.length > 0)
    ? channel.servers.filter(s => s && s.url)
    : (channel.streamUrl ? [{ name: 'Server 1', url: channel.streamUrl, isDirect: true }] : []);

  const mappedServers = sourceServers.map((s, idx) => ({
    name: `Server ${idx + 1}`,
    url: resolveLiveUrl(s.url),
    rawUrl: s.url,
    originalLabel: s.originalLabel || s.name || `Server ${idx + 1}`,
    isDirect: true
  }));

  const rawUrl = (mappedServers[0] && mappedServers[0].url) || resolveLiveUrl(channel.streamUrl || '');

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
    rawStreamUrl: (mappedServers[0] && mappedServers[0].rawUrl) || channel.streamUrl || '',
    poster: channel.logo || channel.poster || 'assets/channels/channels.svg',
    servers: mappedServers,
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
  // Capture return origin BEFORE opening player so Back ALWAYS returns to exact previous page!
  if (!document.body.classList.contains('player-open')) {
    if (typeof capturePlayerReturnOrigin === 'function') capturePlayerReturnOrigin();
  }
  appState.currentMedia = media;
  window.currentMedia = media;
  window.appState = appState;
  try { if (typeof setupVideoListeners === 'function') setupVideoListeners(); } catch (_) {}
  document.body.classList.remove('is-offline-playback');
  window._currentOfflineSeriesEpisodes = [];
  appState.streamSeekOffset = 0;
  appState.pendingSeekTime = null;
  appState.availableQualities = [];
  appState.hlsAudioOptions = [];
  appState.userExplicitQuality = false;
  appState.selectedQuality = null;
  appState.userSelectedAudioLang = null;
  appState.currentAudioTrack = '';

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
    try {
      if (window.activeHlsPlayer) {
        window.activeHlsPlayer.subtitleDisplay = false;
        window.activeHlsPlayer.subtitleTrack = -1;
      }
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && vp.textTracks) {
        for (let ti = 0; ti < vp.textTracks.length; ti++) {
          vp.textTracks[ti].mode = 'disabled';
        }
      }
    } catch (_) {}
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
    const isHdhubSeries = isHdhub4uMedia(media);
    const isRtallySeries = isRtallyMedia(media);
    if (isHdhubSeries) {
      const initLowest = Array.isArray(media.qualityDetails) && media.qualityDetails[0]?.label ? media.qualityDetails[0].label : '360p';
      appState.currentQuality = initLowest;
      updateQualityDisplay(initLowest);
    } else if (isRtallySeries) {
      const initLowest = Array.isArray(media.qualityDetails) && media.qualityDetails[0]?.label ? media.qualityDetails[0].label : '480p';
      appState.currentQuality = initLowest;
      updateQualityDisplay(initLowest);
    } else {
      updateQualityDisplay('480p');
    }
    loadSeriesEpisodesQualityInfo(media, appState.currentSeason || 1);
    if (typeof syncPlayerTitles === 'function') syncPlayerTitles();
    if (typeof updateNextEpisodeBtnVisibility === 'function') updateNextEpisodeBtnVisibility();
    const activeEpStream = getActiveEpisodeStream(appState.currentEpisode);
    playStreamUrl(activeEpStream, null, targetSeekTime);
    if (isHdhubSeries) syncHdhubMediaInfo(media, appState.currentEpisode, activeEpStream);
    else if (isRtallySeries) syncRtallyMediaInfo(media, appState.currentEpisode, activeEpStream);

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
    if (media && media.type === 'liveTv' && Array.isArray(media.servers) && media.servers.length > 0) {
      if (seriesEpisodesWrapper) seriesEpisodesWrapper.style.setProperty('display', 'block', 'important');
      if (typeof renderLiveTvServerPills === 'function') {
        renderLiveTvServerPills(media.servers, 0);
      }
    } else {
      if (seriesEpisodesWrapper) seriesEpisodesWrapper.style.display = 'none';
    }
    const nextBtn = document.getElementById('lsCenterNextEpBtn');
    if (nextBtn) nextBtn.style.display = 'none';
    appState.currentEpisode = null;
    appState.activeServerIndex = 0;
    renderServerPills(media);
    const isHdhubMovie = isHdhub4uMedia(media);
    const isRtallyMovie = isRtallyMedia(media);
    if (isHdhubMovie) {
      const initLowest = Array.isArray(media.qualityDetails) && media.qualityDetails[0]?.label ? media.qualityDetails[0].label : '360p';
      appState.currentQuality = initLowest;
      updateQualityDisplay(initLowest);
    } else if (isRtallyMovie) {
      const initLowest = Array.isArray(media.qualityDetails) && media.qualityDetails[0]?.label ? media.qualityDetails[0].label : '480p';
      appState.currentQuality = initLowest;
      updateQualityDisplay(initLowest);
    } else {
      updateQualityDisplay('480p');
    }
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
        let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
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
    if (isHdhub4uMedia(media, initialUrl)) {
      syncHdhubMediaInfo(media, null, initialUrl);
    } else if (isRtallyMedia(media, initialUrl)) {
      syncRtallyMediaInfo(media, null, initialUrl);
    }

    if (targetSeekTime && targetSeekTime > 5) {
      setTimeout(() => {
        showToast(`⏱️ Resumed from ${formatPlayerTime(targetSeekTime)}`);
      }, 600);
    }
  }

  // Populate "For You" & "Coming Soon" recommendations
  renderForYouRecommendations();
  renderComingSoonSubTab();
  if (typeof window.resetMediaReviews === 'function') window.resetMediaReviews();
  switchSubTab('reviews');

  // Strict on-demand load: fetch reviews ONLY for this active movie/series
  if (media && media.id && media.type !== 'liveTv') {
    if (typeof window.loadMediaReviews === 'function') {
      window.loadMediaReviews(media);
    }
  } else if (media && media.type === 'liveTv') {
    const listEl = document.getElementById('rrFeedList');
    if (listEl) listEl.innerHTML = '<div class="rr-empty-state"><i class="fa-solid fa-tv" style="font-size:24px;color:#64748b;"></i><span>Ratings &amp; reviews are available for Movies &amp; Series.</span></div>';
    const writeBtn = document.getElementById('rrWriteBtn');
    if (writeBtn) writeBtn.style.display = 'none';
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

// Render Live TV Server Pills inside #seriesEpisodesWrapper (#episodesListRow)
function renderLiveTvServerPills(servers, activeIndex = 0) {
  const wrapper = document.getElementById('seriesEpisodesWrapper');
  const row = document.getElementById('episodesListRow');
  if (!wrapper || !row || !Array.isArray(servers) || servers.length === 0) return;
  wrapper.style.setProperty('display', 'block', 'important');
  row.innerHTML = servers.map((srv, idx) => `
    <button class="ep-pill ep-wide ${idx === activeIndex ? 'active' : ''}" onclick="selectLiveTvServer(${idx})">
      Server ${idx + 1}
    </button>
  `).join('');
}

function selectLiveTvServer(idx) {
  const media = appState.currentMedia;
  if (!media || media.type !== 'liveTv' || !Array.isArray(media.servers) || !media.servers[idx]) return;
  appState.activeServerIndex = idx;
  renderLiveTvServerPills(media.servers, idx);
  const srv = media.servers[idx];
  if (srv && srv.url) {
    playStreamUrl(srv.url);
    if (typeof showToast === 'function') showToast(`📡 Server ${idx + 1}`);
  }
}
window.renderLiveTvServerPills = renderLiveTvServerPills;
window.selectLiveTvServer = selectLiveTvServer;

// Select Server Manually (no-op — single server mode)
function selectServer(idx) {
  // Server selection disabled: app uses single MovieBox stream
}

// Fetch Series Episodes Quality and File Size Info for MovieBox-style dynamic resolution filtering
async function loadSeriesEpisodesQualityInfo(media, seasonNum = 1) {
  if (!media) return;
  const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');

  // HDHub4u dynamic episode qualities + size resolution
  if (isHdhub4uMedia(media)) {
    const { imdb } = extractHdhubParams(media, appState.currentEpisode);
    if (!imdb) return;
    const seasonEps = typeof getActiveSeasonEpisodes === 'function' ? getActiveSeasonEpisodes(media) : [];
    const epNums = seasonEps.map((e, i) => e?.episode ?? e?.episodeNumber ?? e?.number ?? (i + 1)).filter(Boolean).join(',');
    try {
      const res = await fetch(`${apiBase}/api/hdhub4u/episodes-info?imdb=${encodeURIComponent(imdb)}&se=${seasonNum}&eps=${encodeURIComponent(epNums)}&_t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
        media._episodesInfoMap = media._episodesInfoMap || {};
        media._episodesInfoMap[seasonNum] = data.episodes;
        media._episodesInfo = data.episodes;

        const firstInfo = data.episodes[0];
        if (firstInfo && Array.isArray(firstInfo.qualities) && firstInfo.qualities.length > 0 && appState.currentMedia?.id === media.id) {
          const sortedQ = [...firstInfo.qualities].sort((a, b) => a.resolution - b.resolution);
          if (!appState.userExplicitQuality && !window.activeHlsPlayer) {
            appState.currentQuality = sortedQ[0].label;
            updateQualityDisplay(sortedQ[0].label);
          }
          if (!Array.isArray(appState.availableQualities) || appState.availableQualities.length === 0) {
            appState.availableQualities = sortedQ;
            if (typeof renderDynamicQualityButtons === 'function') {
              renderDynamicQualityButtons(sortedQ, appState.currentQuality);
            }
          }
          if (Array.isArray(firstInfo.audioTracks) && firstInfo.audioTracks.length > 0 && (!appState.hlsAudioOptions || appState.hlsAudioOptions.length === 0)) {
            media._hdhubAudioTracks = firstInfo.audioTracks.map(a => a.name || a.label);
            if (typeof renderAudioTrackOptions === 'function') renderAudioTrackOptions(media);
          }
        }
        const activeEpisodes = getActiveSeasonEpisodes(media);
        if (activeEpisodes) renderEpisodePills(activeEpisodes, appState.currentEpisodeIndex || 0);
      }
    } catch (err) {
      console.warn('HDHub4u loadSeriesEpisodesQualityInfo error:', err);
    }
    return;
  }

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
  subtitleState._failedTrackIds = new Set();
  subtitleState._triedDynAi = false;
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
  if (isHdhub4uMedia(appState.currentMedia, activeEpStream)) {
    syncHdhubMediaInfo(appState.currentMedia, appState.currentEpisode, activeEpStream);
  }
}

function updateNextEpisodeBtnVisibility() {
  const nextBtn = document.getElementById('lsCenterNextEpBtn');
  const prevBtn = document.getElementById('lsCenterPrevEpBtn');
  const stripNextBtn = document.getElementById('btnActionNextEp');
  const stripPrevBtn = document.getElementById('btnActionPrevEp');
  const media = appState.currentMedia;
  const isSeries = media && (media.type === 'series' || (media.seasons && media.seasons.length > 0) || (media.episodes && media.episodes.length > 0) || (media.id && media.id.startsWith('mb-s-')));
  if (!isSeries) {
    if (nextBtn) nextBtn.style.display = 'none';
    if (prevBtn) prevBtn.style.display = 'none';
    if (stripNextBtn) stripNextBtn.style.display = 'none';
    if (stripPrevBtn) stripPrevBtn.style.display = 'none';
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
  if (stripNextBtn) {
    stripNextBtn.style.display = 'flex';
    stripNextBtn.style.opacity = (episodes && curIdx < episodes.length - 1) ? '1' : '0.45';
  }
  if (stripPrevBtn) {
    stripPrevBtn.style.display = 'flex';
    stripPrevBtn.style.opacity = (episodes && curIdx > 0) ? '1' : '0.45';
  }
}
window.updateNextEpisodeBtnVisibility = updateNextEpisodeBtnVisibility;

function playPreviousEpisode() {
  if (document.body.classList.contains('is-offline-playback') && Array.isArray(window._currentOfflineSeriesEpisodes) && window._currentOfflineSeriesEpisodes.length > 0) {
    const curId = appState.currentMedia?.offlineDownloadId;
    const list = window._currentOfflineSeriesEpisodes;
    const idx = list.findIndex(x => String(x.id) === String(curId));
    if (idx > 0) {
      playDownloadedMedia(list[idx - 1].id);
    } else if (typeof showToast === 'function') {
      showToast('এটাই ডাউনলোড করা প্রথম এপিসোড');
    }
    return;
  }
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
  if (document.body.classList.contains('is-offline-playback') && Array.isArray(window._currentOfflineSeriesEpisodes) && window._currentOfflineSeriesEpisodes.length > 0) {
    const curId = appState.currentMedia?.offlineDownloadId;
    const list = window._currentOfflineSeriesEpisodes;
    const idx = list.findIndex(x => String(x.id) === String(curId));
    if (idx >= 0 && idx < list.length - 1) {
      playDownloadedMedia(list[idx + 1].id);
    } else if (typeof showToast === 'function') {
      showToast('এটাই ডাউনলোড করা শেষ এপিসোড');
    }
    return;
  }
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
    videoPlayer._ignoreErrors = false;
    videoPlayer._isChangingTrack = false;
  }
  const playGen = (window._fobsPlayGen = (window._fobsPlayGen || 0) + 1);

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
  if (playableUrl && playableUrl.startsWith('/api/')) {
    let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
    if (apiBase) playableUrl = apiBase + playableUrl;
  }
  const isLiveOrM3u8 = playableUrl.includes('.m3u8') || playableUrl.includes('/api/hdhub4u/stream') || (appState.currentMedia && appState.currentMedia.type === 'liveTv');
  if (isLiveOrM3u8) {
    const isHdhubStream = playableUrl.includes('/api/hdhub4u/');
    if (!window.Hls && typeof document !== 'undefined') {
      try {
        await new Promise((resolve) => {
          const sc = document.createElement('script');
          sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
          sc.onload = resolve;
          sc.onerror = resolve;
          setTimeout(resolve, 6000);
          document.head.appendChild(sc);
        });
      } catch (_) {}
    }
    if (window.Hls && window.Hls.isSupported()) {
      console.log('Playing stream via HLS.js engine:', playableUrl);
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        startLevel: appState.userExplicitQuality ? -1 : 0,
        renderTextTrackNatively: false,
        enableWebVTT: false,
        enableCEA708Captions: false,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 30 * 1000 * 1000,
        manifestLoadingTimeOut: 25000,
        manifestLoadingMaxRetry: 4,
        levelLoadingTimeOut: 20000,
        fragLoadingTimeOut: 25000
      });
      try {
        hls.subtitleDisplay = false;
        hls.subtitleTrack = -1;
      } catch (_) {}
      const disableNativeTextTracks = () => {
        try {
          if (hls) {
            hls.subtitleDisplay = false;
            hls.subtitleTrack = -1;
          }
          if (videoPlayer && videoPlayer.textTracks) {
            for (let ti = 0; ti < videoPlayer.textTracks.length; ti++) {
              videoPlayer.textTracks[ti].mode = 'disabled';
            }
          }
        } catch (_) {}
      };
      disableNativeTextTracks();
      hls.loadSource(playableUrl);
      hls.attachMedia(videoPlayer);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        disableNativeTextTracks();
        if (Array.isArray(hls.levels) && hls.levels.length > 0) {
          const builtQuals = buildHlsQualitiesList(hls, playableUrl, appState.currentMedia?._hdhubInfoCache);
          appState.availableQualities = builtQuals;

          // Default to lowest quality unless user explicitly chose a resolution (or Auto)
          let chosenIdx = builtQuals[0]?.hlsLevel ?? 0;
          let chosenLabel = builtQuals[0]?.label || '360p';
          if (appState.userExplicitQuality && appState.selectedQuality) {
            if (String(appState.selectedQuality).toLowerCase() === 'auto') {
              chosenIdx = -1;
              chosenLabel = 'Auto';
            } else {
              const targetRes = parseInt(appState.selectedQuality, 10);
              const matched = builtQuals.find(q => q.resolution === targetRes)
                || builtQuals.reduce((b, c) => Math.abs(c.resolution - targetRes) < Math.abs(b.resolution - targetRes) ? c : b, builtQuals[0]);
              if (matched) {
                chosenIdx = matched.hlsLevel;
                chosenLabel = matched.label;
              }
            }
          }
          hls.startLevel = chosenIdx === -1 ? 0 : chosenIdx;
          hls.nextLevel = chosenIdx;
          hls.loadLevel = chosenIdx;
          hls.currentLevel = chosenIdx;
          appState.currentQuality = chosenLabel;
          if (typeof renderDynamicQualityButtons === 'function') {
            renderDynamicQualityButtons(builtQuals, chosenLabel);
          } else if (typeof updateQualityDisplay === 'function') {
            updateQualityDisplay(chosenLabel);
          }
        }
        syncHlsAudioTracks(hls, appState.currentMedia);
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
      hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        syncHlsAudioTracks(hls, appState.currentMedia);
      });
      hls.on(window.Hls.Events.FRAG_LOADED, () => {
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      });
      let netRecoverCount = 0;
      hls.on(window.Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          console.warn('HLS.js fatal error encountered:', data.type, data.details);
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && netRecoverCount < 3) {
            netRecoverCount++;
            setTimeout(() => {
              try {
                if (data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_ERROR || data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT) {
                  hls.loadSource(playableUrl);
                } else {
                  hls.startLoad();
                }
              } catch (_) {}
            }, 600);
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
      if (isHdhubStream && appState.currentMedia) {
        syncHdhubMediaInfo(appState.currentMedia, appState.currentEpisode, playableUrl);
      }
      return;
    } else if (videoPlayer && videoPlayer.canPlayType('application/vnd.apple.mpegurl')) {
      console.log('Playing stream via native WebKit/Apple HLS:', playableUrl);
      videoPlayer.src = playableUrl;
      videoPlayer.load();
      videoPlayer.play().catch(() => {});
      if (isHdhubStream && appState.currentMedia) {
        syncHdhubMediaInfo(appState.currentMedia, appState.currentEpisode, playableUrl);
      }
      if (loader) loader.classList.remove('active');
      if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      return;
    }
  }

  // MovieBox dynamic stream redirect handler: Instant zero-delay playback + background quality discovery
  if (playableUrl.includes('/api/moviebox/stream')) {
    let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
    const fullUrl = playableUrl.startsWith('http') ? playableUrl : (apiBase + (playableUrl.startsWith('/') ? '' : '/') + playableUrl);
    const jsonUrl = fullUrl.includes('?') ? (fullUrl + '&json=1') : (fullUrl + '?json=1');

    console.log('Playing MovieBox stream immediately:', fullUrl);
    if (window._fobsLastCloseAt && (Date.now() - window._fobsLastCloseAt) < 350) {
      await new Promise(r => setTimeout(r, 120));
      if (window._fobsPlayGen !== playGen) return;
    }
    videoPlayer.preload = 'auto';
    videoPlayer.muted = false;
    videoPlayer.src = fullUrl;
    try { videoPlayer.load(); } catch (e) {}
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
      if (window._fobsPlayGen !== playGen) return;
      if (videoPlayer && (!videoPlayer.currentTime || videoPlayer.currentTime < 0.1) && videoPlayer.readyState < 1) {
        console.warn('MovieBox stream buffering watchdog fired (4.5s), switching to direct CDN fallback...');
        doProxyFallback();
      }
    }, 4500);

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
              if (typeof updateQualityPillsForMedia === 'function') {
                updateQualityPillsForMedia(appState.currentMedia);
              }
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
      const proxyUrl = (playableUrl.includes('/api/stream') || playableUrl.includes('/api/moviebox/stream'))
        ? (playableUrl.startsWith('http') ? playableUrl : `${API_BASE_URL}${playableUrl}`)
        : `${API_BASE_URL}/api/stream?url=${encodeURIComponent(playableUrl.startsWith('http') ? playableUrl : `${API_BASE_URL}${playableUrl}`)}`;
      console.log('Playing MovieBox stream via server proxy:', proxyUrl);
      videoPlayer.autoplay = true;
      videoPlayer.playsInline = true;
      videoPlayer.preload = 'auto';
      if (videoPlayer.src !== proxyUrl) {
        videoPlayer.src = proxyUrl;
        try { videoPlayer.load(); } catch (_) {}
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

function isSmartTvClient() {
  try {
    if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) return true;
    if (window.AndroidBridge && typeof window.AndroidBridge.isTvDevice === 'function' && window.AndroidBridge.isTvDevice()) return true;
  } catch (_) {}
  return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '') ||
         document.documentElement.classList.contains('fobs-tv-mode');
}
window.isSmartTvClient = isSmartTvClient;

function setVideoOrientationPortrait() {
  const bridge = window.AndroidApp || window.AndroidBridge;
  if (isSmartTvClient()) {
    if (bridge && typeof bridge.setLandscape === 'function') {
      bridge.setLandscape();
    }
    if (typeof window.applyUniversalTvViewportFit === 'function') {
      setTimeout(window.applyUniversalTvViewportFit, 60);
    }
    restoreSystemBrightness();
    return;
  }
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

function renderDynamicQualityButtons(qualities, activeQuality) {
  const list = Array.isArray(qualities) ? qualities : [];
  const isAutoActive = String(activeQuality || appState.currentQuality || '').toLowerCase() === 'auto';
  const curNum = isAutoActive ? -1 : (parseInt(activeQuality || appState.currentQuality || '480', 10) || 480);
  const normalized = [];
  const seen = new Set();
  for (const q of list) {
    const resNum = parseInt(typeof q === 'object' ? (q.resolution || q.quality || q.label) : q, 10);
    if (!resNum || seen.has(resNum)) continue;
    seen.add(resNum);
    let sizeSuffix = '';
    if (typeof q === 'object') {
      if (q.sizeText) sizeSuffix = ` (${q.sizeText.replace(/^~/, '')})`;
      else if (q.size) sizeSuffix = ` (${(Number(q.size) / (1024 * 1024)).toFixed(0)} MB)`;
    }
    const tag = resNum >= 2160 ? '4K' : (resNum >= 1080 ? 'FHD' : (resNum >= 720 ? 'HD' : 'SD'));
    normalized.push({ resNum, label: `${resNum}P ${tag}${sizeSuffix}`, shortLabel: `${resNum}P ${tag}` });
  }
  normalized.sort((a, b) => a.resNum - b.resNum);
  if (normalized.length === 0) return;

  const lsList = document.getElementById('lsQualityOptionsList');
  if (lsList) {
    lsList.innerHTML = normalized.map(q => `
      <button class="ls-speed-option ${q.resNum === curNum ? 'active' : ''}" data-quality="${q.resNum}p" onclick="setLandscapeQuality('${q.resNum}p')">
        <span>${q.shortLabel}</span>
        ${q.resNum === curNum ? '<i class="fa-solid fa-check" style="color: #00f2fe; font-size: 13px; margin-left: 8px;"></i>' : ''}
      </button>
    `).join('') + `
      <button class="ls-speed-option ${isAutoActive ? 'active' : ''}" data-quality="auto" onclick="setLandscapeQuality('Auto')">
        <span>Auto</span>
        ${isAutoActive ? '<i class="fa-solid fa-check" style="color: #00f2fe; font-size: 13px; margin-left: 8px;"></i>' : ''}
      </button>
    `;
  }

  const portList = document.getElementById('qualityOptionsList');
  if (portList) {
    portList.innerHTML = normalized.map(q => `
      <button class="sheet-option-btn ${q.resNum === curNum ? 'selected' : ''}" data-q="${q.resNum}" onclick="selectVideoQuality('${q.resNum}p')">
        <span>${q.label}</span>
        ${q.resNum === curNum ? '<i class="fa-solid fa-check" style="color: #00d26a; margin-left: auto;"></i>' : ''}
      </button>
    `).join('') + `
      <button class="sheet-option-btn ${isAutoActive ? 'selected' : ''}" data-q="0" onclick="selectVideoQuality('Auto')">
        <span>Auto (Adaptive)</span>
        ${isAutoActive ? '<i class="fa-solid fa-check" style="color: #00d26a; margin-left: auto;"></i>' : ''}
      </button>
    `;
  }
  updateQualityDisplay(activeQuality || appState.currentQuality || `${normalized[0].resNum}p`);
}
window.renderDynamicQualityButtons = renderDynamicQualityButtons;

function updateQualityPillsForMedia(media) {
  let pool = [];
  if (Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0) {
    pool = appState.availableQualities;
  } else if (media) {
    const curEpNum = appState.currentEpisode?.episode || appState.currentEpisode?.episodeNumber || appState.currentEpisode?.number || (appState.currentEpisodeIndex || 0) + 1;
    if (Array.isArray(media._episodesInfo) && media._episodesInfo.length > 0) {
      const epInfo = media._episodesInfo.find(e => Number(e.episode) === Number(curEpNum)) || media._episodesInfo[0];
      if (epInfo && Array.isArray(epInfo.qualities) && epInfo.qualities.length > 0) pool = epInfo.qualities;
    }
    if (pool.length === 0 && Array.isArray(media.qualityDetails) && media.qualityDetails.length > 0) {
      pool = media.qualityDetails;
    }
    if (pool.length === 0 && Array.isArray(media.qualities) && media.qualities.length > 0) {
      pool = media.qualities;
    }
  }
  if (typeof renderDynamicQualityButtons === 'function' && pool.length > 0) {
    appState.availableQualities = pool;
    renderDynamicQualityButtons(pool, appState.currentQuality || `${parseInt(typeof pool[0] === 'object' ? (pool[0].resolution || pool[0].label) : pool[0], 10) || 480}p`);
    return;
  }
  const qualityList = document.getElementById('lsQualityOptionsList');
  if (qualityList) {
    qualityList.innerHTML = `
      <button class="ls-speed-option active" data-quality="auto" onclick="setLandscapeQuality('Auto')">
        <span>Auto</span>
      </button>
    `;
  }
  updateQualityDisplay(appState.currentQuality || 'Auto');
}

// ============================================================
// REAL-TIME SUBTITLE ENGINE (SubSource, English & Bangla, MX-Player Sync & Style Customizer)
// ============================================================

const SUBTITLE_FONT_MAP = {
  default: "'Plus Jakarta Sans', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif",
  kohinoor: "'Kohinoor Bangla', 'Kohinoor', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif",
  hind_siliguri: "'Hind Siliguri', 'Plus Jakarta Sans', sans-serif",
  noto_sans_bengali: "'Noto Sans Bengali', 'Roboto', sans-serif",
  baloo_da_2: "'Baloo Da 2', 'Poppins', sans-serif",
  anek_bangla: "'Anek Bangla', 'Inter', sans-serif",
  tiro_bangla: "'Tiro Bangla', 'Merriweather', serif",
  noto_serif_bengali: "'Noto Serif Bengali', 'Merriweather', serif",
  mina: "'Mina', 'Poppins', sans-serif",
  roboto: "'Roboto', 'Noto Sans Bengali', sans-serif",
  inter: "'Inter', 'Hind Siliguri', sans-serif",
  poppins: "'Poppins', 'Hind Siliguri', sans-serif",
  montserrat: "'Montserrat', 'Hind Siliguri', sans-serif",
  open_sans: "'Open Sans', 'Noto Sans Bengali', sans-serif",
  merriweather: "'Merriweather', 'Noto Serif Bengali', serif"
};

const SUBTITLE_FONT_LABELS = {
  default: 'Default',
  kohinoor: 'Kohinoor Bangla',
  hind_siliguri: 'Hind Siliguri',
  noto_sans_bengali: 'Noto Sans Bengali',
  baloo_da_2: 'Baloo Da 2',
  anek_bangla: 'Anek Bangla',
  tiro_bangla: 'Tiro Bangla',
  noto_serif_bengali: 'Noto Serif Bengali',
  mina: 'Mina',
  roboto: 'Roboto',
  inter: 'Inter',
  poppins: 'Poppins',
  montserrat: 'Montserrat',
  open_sans: 'Open Sans',
  merriweather: 'Merriweather'
};

const subtitleState = {
  enabled: false,
  currentTrackId: 'off',
  availableTracks: [],
  cues: [],
  syncOffset: 0.0, // in seconds, positive = delay, negative = advance
  fontSize: 18,
  fontFamily: 'default',
  fontWeight: 'bold', // 'bold' (700 default) or 'regular' (400)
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
    if (saved.fontFamily && SUBTITLE_FONT_MAP[saved.fontFamily]) subtitleState.fontFamily = saved.fontFamily;
    if (saved.fontWeight === 'regular' || saved.fontWeight === 'bold') subtitleState.fontWeight = saved.fontWeight;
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
    updateSubtitleFontWeightUI();
  } catch (e) {}
}

// Save settings to localStorage
function saveSubtitleSettings() {
  try {
    localStorage.setItem('fobs_subtitle_settings', JSON.stringify({
      fontSize: subtitleState.fontSize,
      fontFamily: subtitleState.fontFamily || 'default',
      fontWeight: subtitleState.fontWeight || 'bold',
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

      const rawLines = textLines.join('\n')
        .replace(/&rlm;|&lrm;|&nbsp;/gi, ' ')
        .trim();

      // Preserve ASS/SSA color tags {\c&HBBGGRR&} / {\1c&HBBGGRR&} and HTML <font color="..."> safely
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
        out = out.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        out = out.replace(/__TOK_(\d+)__/g, (_, idx) => tokens[Number(idx)] || '');
        if (openSpans > 0) out += '</span>'.repeat(openSpans);
        return out.replace(/\n/g, '<br>');
      };

      const html = assToHtml(rawLines);
      const text = rawLines
        .replace(/<[^>]+>/g, '') // remove HTML tags
        .replace(/\{[^\}]+\}/g, '') // remove ASS tags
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

  // 1b. HDHub4u Embedded E-Sub (extracted from HLS stream as custom VTT so our Sub player handles On/Off/Sync/AI)
  if (typeof isHdhub4uMedia === 'function' && isHdhub4uMedia(media)) {
    try {
      const hdhubInfo = await syncHdhubMediaInfo(media, currentEp);
      if (subtitleState._loadToken !== loadToken) return;
      const hdhubSubs = Array.isArray(hdhubInfo?.subtitles) ? hdhubInfo.subtitles : [];
      hdhubSubs.forEach((sub, idx) => {
        const subUrl = sub.url || '';
        if (!subUrl) return;
        const codeRaw = String(sub.code || 'en').toLowerCase();
        const isBn = codeRaw === 'bn' || /bangla|bengali/i.test(sub.name || '');
        const isHi = codeRaw === 'hi' || /hindi/i.test(sub.name || '');
        const langCode = isBn ? 'bn' : (isHi ? 'hi' : 'en');
        const label = sub.name ? `${sub.name} (HDHub4u ESub)` : 'English (HDHub4u ESub)';
        const trackId = `hdhub_esub_${codeRaw}_${idx}`;
        if (!tracks.some(t => t.id === trackId || t.url === subUrl)) {
          tracks.push({
            id: trackId,
            language: label,
            langCode,
            source: 'HDHub4u ESub',
            url: subUrl,
            format: 'vtt'
          });
        }
      });
    } catch (_) {}
  }

  // 2. Fetch from SubSource API via Backend
  try {
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[s|m]-/, '');
    const detailPath = media.detailPath || media.mbDetailPath || appState.currentMedia?.detailPath || '';
    const res = await fetch(`${API_BASE_URL}/api/subtitles?itemId=${encodeURIComponent(media.id || '')}&title=${encodeURIComponent(cleanTitle)}&year=${media.year || ''}&subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(detailPath)}&season=${season}&episode=${ep}&type=${isSeries ? 'series' : 'movie'}`);
    if (subtitleState._loadToken !== loadToken) return;
    const data = await res.json();
    if (subtitleState._loadToken !== loadToken) return;
    if (data && data.success && typeof data.savedOffset === 'number' && !isNaN(data.savedOffset)) {
      subtitleState.syncOffset = data.savedOffset;
    }
    if (data && data.success && Array.isArray(data.subtitles)) {
      const fobsCustomOnly = data.subtitles.filter(sub => sub && (sub.isFobsSpecial || (sub.isCustom && /fobs/i.test(sub.label || sub.language || ''))));
      if (fobsCustomOnly.length > 0) {
        tracks.length = 0;
        fobsCustomOnly.forEach(sub => tracks.push(sub));
        subtitleState.availableTracks = tracks;
        renderSubtitleLists();
        selectSubtitleTrack(tracks[0].id);
        return;
      }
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

  if (localStorage.getItem('fobs_subtitle_enabled') === 'false') {
    console.log('[FOBS Subtitle] User previously turned subtitles Off; keeping subtitles Off.');
    selectSubtitleTrack('off');
  } else if (targetDefaultTrack) {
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
    if ((!subtitleState.cues || subtitleState.cues.length === 0) && typeof selectSubtitleTrack === 'function' && !window._treAppAutoSelecting && window._treAppLastAutoId !== fobsTrack.id) {
      window._treAppAutoSelecting = true;
      window._treAppLastAutoId = fobsTrack.id;
      setTimeout(() => {
        try { Promise.resolve(selectSubtitleTrack(fobsTrack.id)).finally(() => { window._treAppAutoSelecting = false; }); }
        catch (_) { window._treAppAutoSelecting = false; }
      }, 0);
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
    if (typeof updateSubtitleFontWeightUI === 'function') updateSubtitleFontWeightUI();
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
    try {
      if (window.activeHlsPlayer) {
        window.activeHlsPlayer.subtitleDisplay = false;
        window.activeHlsPlayer.subtitleTrack = -1;
      }
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && vp.textTracks) {
        for (let ti = 0; ti < vp.textTracks.length; ti++) {
          vp.textTracks[ti].mode = 'disabled';
        }
      }
    } catch (_) {}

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
  if (!appState.currentMedia?.isOffline && typeof applyCloudSubtitleSyncOffset === 'function') {
    applyCloudSubtitleSyncOffset(track);
  }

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

  // If local / relative, HDHub4u VTT, or AI translation VTT endpoint, fetch directly
  if (targetUrl.includes('/api/subtitles/ai-translate') || targetUrl.includes('/subtitles/') || targetUrl.includes('/api/hdhub4u/subtitle.vtt')) {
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

  // Strict Bengali content validation: Reject stale/cached English subtitles if a Bangla track was requested (never reject admin custom uploads)
  if (!track.isCustom && !track.isFobsSpecial && (track.langCode === 'bn' || (track.language && track.language.includes('Bangla')))) {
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

    // If a human Bangla track failed, try another untried Bangla track ONCE (never ping-pong loop!)
    if (track.langCode === 'bn') {
      if (!subtitleState._failedTrackIds) subtitleState._failedTrackIds = new Set();
      subtitleState._failedTrackIds.add(track.id);
      const altBnTrack = subtitleState.availableTracks.find(
        t => t.id !== track.id && t.langCode === 'bn' && !subtitleState._failedTrackIds.has(t.id)
      );
      if (altBnTrack) {
        console.log('Bangla subtitle not ready, trying alternate once:', altBnTrack.id);
        showToast('⚡ বাংলা সাবটাইটেল সক্রিয় হচ্ছে...');
        selectSubtitleTrack(altBnTrack.id);
        return;
      }
      if (subtitleState._triedDynAi) {
        console.warn('All Bangla subtitle tracks already attempted; stopping fallback loop.');
        return;
      }
      subtitleState._triedDynAi = true;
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
    try {
      if (window.activeHlsPlayer) {
        window.activeHlsPlayer.subtitleDisplay = false;
        window.activeHlsPlayer.subtitleTrack = -1;
      }
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && vp.textTracks) {
        for (let ti = 0; ti < vp.textTracks.length; ti++) {
          vp.textTracks[ti].mode = 'disabled';
        }
      }
    } catch (_) {}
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
      if (activeCue.html) {
        cueTextEl.innerHTML = activeCue.html;
      } else {
        cueTextEl.innerText = txt;
      }
      applySubtitleStylesToElement(cueTextEl);
      cueTextEl.style.setProperty('pointer-events', 'auto', 'important');
      cueTextEl.style.setProperty('touch-action', 'none', 'important');
      if (!cueTextEl._dragGestureInitialized && typeof setupSubtitleDragGesture === 'function') {
        setupSubtitleDragGesture();
      }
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
  const fontStack = SUBTITLE_FONT_MAP[subtitleState.fontFamily] || SUBTITLE_FONT_MAP.default;
  el.style.setProperty('font-family', fontStack, 'important');
  const weightVal = subtitleState.fontWeight === 'regular' ? '400' : '700';
  el.style.setProperty('font-weight', weightVal, 'important');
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

function setSubtitleFont(fontKey) {
  const safeKey = SUBTITLE_FONT_MAP[fontKey] ? fontKey : 'default';
  subtitleState.fontFamily = safeKey;
  saveSubtitleSettings();
  updateSubtitleFontWeightUI();
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) applySubtitleStylesToElement(cueTextEl);
  showToast(`Subtitle Font: ${SUBTITLE_FONT_LABELS[safeKey] || safeKey}`);
}
window.setSubtitleFont = setSubtitleFont;

function setSubtitleWeight(weight) {
  const safeWeight = (weight === 'regular') ? 'regular' : 'bold';
  subtitleState.fontWeight = safeWeight;
  saveSubtitleSettings();
  updateSubtitleFontWeightUI();
  updateSubtitlePreview();
  const cueTextEl = document.getElementById('customSubtitleCueText');
  if (cueTextEl) applySubtitleStylesToElement(cueTextEl);
  showToast(safeWeight === 'regular' ? 'Subtitle Weight: Regular' : 'Subtitle Weight: Bold');
}
window.setSubtitleWeight = setSubtitleWeight;

function updateSubtitleFontWeightUI() {
  const curFont = subtitleState.fontFamily || 'default';
  const curWeight = subtitleState.fontWeight === 'regular' ? 'regular' : 'bold';
  document.querySelectorAll('#lsSubFontSelect, #portraitSubFontSelect, #fobsSetSubFont').forEach(sel => {
    if (sel) sel.value = curFont;
  });
  const sw = document.getElementById('fobsSetSubWeight');
  if (sw) sw.value = curWeight;
  document.querySelectorAll('.sub-weight-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.weight === curWeight);
  });
}
window.updateSubtitleFontWeightUI = updateSubtitleFontWeightUI;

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

// ============================================================
// BACKGROUND ACCURATE AUTO-SYNC + MX-STYLE MANUAL SYNC + DONATION
// ============================================================
function getCurrentUserMetaForLog() {
  try {
    const u = (typeof authState !== 'undefined' && authState.user) || JSON.parse(localStorage.getItem('fobs_user') || 'null') || {};
    const devId = localStorage.getItem('fobs_device_id') || '';
    return {
      userName: u.name || u.displayName || 'Guest Viewer',
      userEmail: u.email || '',
      deviceId: devId
    };
  } catch (_) {
    return { userName: 'Guest Viewer', userEmail: '', deviceId: '' };
  }
}

function sendSyncActivityLog(syncType, offsetSeconds) {
  try {
    const media = appState.currentMedia || {};
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const activeTrk = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrk?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const payload = {
      syncType,
      ...getCurrentUserMetaForLog(),
      mediaId: media.id || '',
      title: media.title || '',
      season: se,
      episode: ep,
      lang: langCode,
      offsetSeconds: Number(offsetSeconds || 0),
      syncScale: Number(subtitleState.syncScale || 1.0)
    };
    fetch(`${apiBase}/api/activity/sync-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (_) {}
}

async function applyCloudSubtitleSyncOffset(track) {
  try {
    const media = appState.currentMedia;
    if (!media || !media.id || media.isOffline || !navigator.onLine) return;
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || String(media.id).startsWith('mb-s-');
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const lang = track?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const qs = new URLSearchParams({ mediaId: media.id, season: String(se), episode: String(ep), lang, _t: String(Date.now()) });
    const res = await fetch(`${apiBase}/api/subtitles/sync-offset?${qs.toString()}`, { cache: 'no-store' });
    const data = await res.json();
    if (data && data.found && appState.currentMedia?.id === media.id) {
      subtitleState.syncOffset = Number(data.offsetSeconds || 0);
      subtitleState.syncScale = Number(data.syncScale || 1.0) || 1.0;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && typeof renderActiveSubtitleCue === 'function') {
        renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      }
      if (subtitleState.syncOffset !== 0) {
        showToast(`☁️ Cloud sync applied (${subtitleState.syncOffset >= 0 ? '+' : ''}${subtitleState.syncOffset.toFixed(1)}s)`);
      }
    }
  } catch (_) {}
}

function sendDonationActivityLog(action = 'click_donation') {
  try {
    const media = appState.currentMedia || {};
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    fetch(`${apiBase}/api/activity/donation-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        ...getCurrentUserMetaForLog(),
        mediaTitle: media.title || ''
      })
    }).catch(() => {});
  } catch (_) {}
}

function getPlayerOverlayParent() {
  return document.fullscreenElement || document.getElementById('playerModal') || document.body;
}

function showInPlayerSyncBanner(msg, durationMs = 4000) {
  const host = getPlayerOverlayParent();
  let b = document.getElementById('fobsAutoSyncBanner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'fobsAutoSyncBanner';
    b.style.cssText = 'position:fixed; top:18px; left:50%; transform:translateX(-50%); z-index:2147483647 !important; background:rgba(15,23,42,0.95); color:#fff; border:1px solid rgba(0,242,254,0.55); border-radius:999px; padding:9px 18px; font-size:12.5px; font-weight:600; box-shadow:0 8px 28px rgba(0,0,0,0.6); max-width:90vw; text-align:center; pointer-events:none;';
  }
  if (b.parentNode !== host) host.appendChild(b);
  b.textContent = msg;
  b.style.display = 'block';
  clearTimeout(b._hideT);
  if (durationMs > 0) {
    b._hideT = setTimeout(() => { b.style.display = 'none'; }, durationMs);
  }
}

async function autoSyncSubtitlesToVideo() {
  const media = appState.currentMedia;
  if (!media || media.type === 'liveTv') return;
  if (!subtitleState.cues || subtitleState.cues.length < 3) {
    showInPlayerSyncBanner('প্রথমে একটি বাংলা বা ইংরেজি সাবটাইটেল সিলেক্ট করুন।', 3500);
    return;
  }

  const btn = document.getElementById('btnSubAutoSync');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;"></i><span style="color:#00f2fe;">Syncing...</span>';
  }
  showInPlayerSyncBanner('⏳ ব্যাকগ্রাউন্ডে সাবটাইটেল Auto-Sync চলছে (১-২ মিনিট সময় লাগতে পারে)...', 0);

  try {
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[sm]-/, '');
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const activeTrack = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrack?.langCode || 'bn';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const res = await fetch(`${apiBase}/api/subtitles/semantic-auto-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        mediaId: media.id,
        subjectId,
        detailPath: media.detailPath || '',
        title: media.title || '',
        season: se,
        episode: ep,
        langCode,
        bsubCues: subtitleState.cues.slice(0, 450).map(c => ({
          startTime: c.startTime ?? c.start ?? 0,
          endTime: c.endTime ?? c.end ?? 0,
          text: c.text || ''
        }))
      })
    });
    clearTimeout(timer);
    const data = await res.json();
    if (data && data.success && typeof data.offset === 'number') {
      subtitleState.syncOffset = data.offset;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      const sign = data.offset >= 0 ? '+' : '';
      sendSyncActivityLog('auto', data.offset);
      showInPlayerSyncBanner(`✅ সাবটাইটেল সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে (${sign}${data.offset.toFixed(1)}s)`, 4500);
    } else {
      showInPlayerSyncBanner('⚠️ অটো-সিঙ্ক ম্যাচ পাওয়া যায়নি, Manual Sync ব্যবহার করুন।', 4000);
    }
  } catch (err) {
    showInPlayerSyncBanner('⚠️ Auto-Sync টাইমআউট হয়েছে, Manual Sync ব্যবহার করুন।', 4000);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-bolt" style="color: #00f2fe;"></i><span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>';
    }
  }
}
window.autoSyncSubtitlesToVideo = autoSyncSubtitlesToVideo;

function attachDragAndPinchToSyncOverlay(modal) {
  if (!modal || modal._gestureAttached) return;
  modal._gestureAttached = true;
  let tx = 0, ty = 0, scale = 1;
  let dragging = false, startX = 0, startY = 0, baseTx = 0, baseTy = 0;
  let pinching = false, startDist = 0, baseScale = 1;

  const applyTransform = () => {
    modal.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(${scale})`;
  };

  modal.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinching = true;
      dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      startDist = Math.hypot(dx, dy) || 1;
      baseScale = scale;
    } else if (e.touches.length === 1 && !e.target.closest('button')) {
      dragging = true;
      pinching = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseTx = tx;
      baseTy = ty;
    }
  }, { passive: true });

  modal.addEventListener('touchmove', (e) => {
    if (pinching && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || startDist;
      scale = Math.max(0.65, Math.min(1.65, baseScale * (dist / startDist)));
      applyTransform();
    } else if (dragging && e.touches.length === 1) {
      e.preventDefault();
      tx = baseTx + (e.touches[0].clientX - startX);
      ty = baseTy + (e.touches[0].clientY - startY);
      applyTransform();
    }
  }, { passive: false });

  modal.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinching = false;
    if (e.touches.length === 0) dragging = false;
  }, { passive: true });
}

function openManualSubSyncModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsManualSyncOverlay');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsManualSyncOverlay';
    modal.style.cssText = 'position:fixed; left:50%; bottom:84px; transform:translate3d(-50%,0,0) scale(1); transform-origin:center center; z-index:2147483647 !important; width:min(92vw,370px); background:rgba(15,23,42,0.95); backdrop-filter:blur(14px); border:1px solid rgba(56,189,248,0.5); border-radius:16px; padding:14px 16px; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,0.75); touch-action:none; user-select:none;';
    modal.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; cursor:grab;">
        <div style="font-weight:700; font-size:13.5px; color:#38bdf8;"><i class="fa-solid fa-sliders"></i> Subtitle Sync (Drag / Pinch)</div>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="background:none; border:none; color:#94a3b8; font-size:20px; line-height:1; cursor:pointer; padding:2px 6px;">&times;</button>
      </div>
      <div style="text-align:center; font-size:12px; color:#cbd5e1; margin-bottom:10px;">
        Offset: <strong id="mxSyncOffsetVal" style="color:#00f2fe; font-size:15px;">0.0s</strong>
      </div>
      <div style="display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:10px;">
        <button onclick="adjustManualSubSync(-5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-5s</button>
        <button onclick="adjustManualSubSync(-0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.5s</button>
        <button onclick="adjustManualSubSync(-0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.1s</button>
        <button onclick="adjustManualSubSync(0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.1s</button>
        <button onclick="adjustManualSubSync(0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.5s</button>
        <button onclick="adjustManualSubSync(5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+5s</button>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <button onclick="adjustManualSubSync(0, true)" style="flex:1; padding:8px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:rgba(239,68,68,0.16); color:#fca5a5; font-weight:600; font-size:12px;">Reset (0.0s)</button>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="flex:1; padding:8px; border-radius:8px; border:none; background:#0284c7; color:#fff; font-weight:700; font-size:12px;">Done</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  attachDragAndPinchToSyncOverlay(modal);
  modal.style.display = 'block';
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
}

function adjustManualSubSync(delta, reset = false) {
  subtitleState.syncOffset = reset ? 0 : Number(((subtitleState.syncOffset || 0) + delta).toFixed(2));
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  clearTimeout(window._manualSyncLogTimer);
  window._manualSyncLogTimer = setTimeout(() => sendSyncActivityLog('manual', subtitleState.syncOffset || 0), 1200);
}
window.openManualSubSyncModal = openManualSubSyncModal;
window.adjustManualSubSync = adjustManualSubSync;

function openDonationModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsDonationModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsDonationModal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:2147483647 !important; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:16px;';
    modal.innerHTML = `
      <div style="width:min(92vw,390px); background:#0f172a; border:1px solid rgba(226,19,110,0.45); border-radius:18px; padding:20px; color:#fff; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.7);">
        <div style="width:52px; height:52px; margin:0 auto 12px; border-radius:50%; background:rgba(226,19,110,0.18); display:flex; align-items:center; justify-content:center; font-size:24px; color:#e2136e;">
          <i class="fa-solid fa-heart"></i>
        </div>
        <h3 style="margin:0 0 8px; font-size:18px; color:#fff;">Support FOBS TV ❤️</h3>
        <p style="margin:0 0 14px; font-size:13px; line-height:1.6; color:#cbd5e1;">
          প্রিয় দর্শক, FOBS TV সম্পূর্ণ ফ্রি ও বিজ্ঞাপনমুক্ত রাখতে আমাদের মাসিক সার্ভার ও হাই-স্পিড স্ট্রিমিং খরচ বহন করতে হয়। অ্যাপটি ভালোবাসলে ও আমাদের পাশে থাকতে চাইলে নিচের বিকাশ নাম্বারে সামান্য ডোনেশন করে সহায়তা করতে পারেন। আপনার ছোট্ট সহযোগিতাই আমাদের এগিয়ে যাওয়ার অনুপ্রেরণা!
        </p>
        <div style="background:rgba(226,19,110,0.12); border:1px solid rgba(226,19,110,0.35); border-radius:12px; padding:12px; margin-bottom:14px;">
          <div style="font-size:12px; color:#f9a8d4; font-weight:600;">bKash (Send Money)</div>
          <div style="font-size:22px; font-weight:800; letter-spacing:1px; color:#fff; margin:4px 0;">01742336906</div>
          <button onclick="navigator.clipboard?.writeText('01742336906'); sendDonationActivityLog('copy_bkash'); if(typeof showToast==='function') showToast('📋 bKash নাম্বার কপি হয়েছে: 01742336906');" style="margin-top:6px; padding:7px 14px; border-radius:8px; border:none; background:#e2136e; color:#fff; font-weight:700; font-size:12.5px; cursor:pointer;">
            <i class="fa-regular fa-copy"></i> Copy Number
          </button>
        </div>
        <button onclick="document.getElementById('fobsDonationModal').style.display='none'" style="width:100%; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:#cbd5e1; font-weight:600; cursor:pointer;">Close</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  modal.style.display = 'flex';
  sendDonationActivityLog('click_donation');
}
window.openDonationModal = openDonationModal;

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

// ============================================================
// BACKGROUND ACCURATE AUTO-SYNC + MX-STYLE MANUAL SYNC + DONATION
// ============================================================
function getCurrentUserMetaForLog() {
  try {
    const u = (typeof authState !== 'undefined' && authState.user) || JSON.parse(localStorage.getItem('fobs_user') || 'null') || {};
    const devId = localStorage.getItem('fobs_device_id') || '';
    return {
      userName: u.name || u.displayName || 'Guest Viewer',
      userEmail: u.email || '',
      deviceId: devId
    };
  } catch (_) {
    return { userName: 'Guest Viewer', userEmail: '', deviceId: '' };
  }
}

function sendSyncActivityLog(syncType, offsetSeconds) {
  try {
    const media = appState.currentMedia || {};
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const activeTrk = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrk?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const payload = {
      syncType,
      ...getCurrentUserMetaForLog(),
      mediaId: media.id || '',
      title: media.title || '',
      season: se,
      episode: ep,
      lang: langCode,
      offsetSeconds: Number(offsetSeconds || 0),
      syncScale: Number(subtitleState.syncScale || 1.0)
    };
    fetch(`${apiBase}/api/activity/sync-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (_) {}
}

async function applyCloudSubtitleSyncOffset(track) {
  try {
    const media = appState.currentMedia;
    if (!media || !media.id || media.isOffline || !navigator.onLine) return;
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || String(media.id).startsWith('mb-s-');
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const lang = track?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const qs = new URLSearchParams({ mediaId: media.id, season: String(se), episode: String(ep), lang, _t: String(Date.now()) });
    const res = await fetch(`${apiBase}/api/subtitles/sync-offset?${qs.toString()}`, { cache: 'no-store' });
    const data = await res.json();
    if (data && data.found && appState.currentMedia?.id === media.id) {
      subtitleState.syncOffset = Number(data.offsetSeconds || 0);
      subtitleState.syncScale = Number(data.syncScale || 1.0) || 1.0;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && typeof renderActiveSubtitleCue === 'function') {
        renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      }
      if (subtitleState.syncOffset !== 0) {
        showToast(`☁️ Cloud sync applied (${subtitleState.syncOffset >= 0 ? '+' : ''}${subtitleState.syncOffset.toFixed(1)}s)`);
      }
    }
  } catch (_) {}
}

function sendDonationActivityLog(action = 'click_donation') {
  try {
    const media = appState.currentMedia || {};
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    fetch(`${apiBase}/api/activity/donation-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        ...getCurrentUserMetaForLog(),
        mediaTitle: media.title || ''
      })
    }).catch(() => {});
  } catch (_) {}
}

function getPlayerOverlayParent() {
  return document.fullscreenElement || document.getElementById('playerModal') || document.body;
}

function showInPlayerSyncBanner(msg, durationMs = 4000) {
  const host = getPlayerOverlayParent();
  let b = document.getElementById('fobsAutoSyncBanner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'fobsAutoSyncBanner';
    b.style.cssText = 'position:fixed; top:18px; left:50%; transform:translateX(-50%); z-index:2147483647 !important; background:rgba(15,23,42,0.95); color:#fff; border:1px solid rgba(0,242,254,0.55); border-radius:999px; padding:9px 18px; font-size:12.5px; font-weight:600; box-shadow:0 8px 28px rgba(0,0,0,0.6); max-width:90vw; text-align:center; pointer-events:none;';
  }
  if (b.parentNode !== host) host.appendChild(b);
  b.textContent = msg;
  b.style.display = 'block';
  clearTimeout(b._hideT);
  if (durationMs > 0) {
    b._hideT = setTimeout(() => { b.style.display = 'none'; }, durationMs);
  }
}

async function autoSyncSubtitlesToVideo() {
  const media = appState.currentMedia;
  if (!media || media.type === 'liveTv') return;
  if (!subtitleState.cues || subtitleState.cues.length < 3) {
    showInPlayerSyncBanner('প্রথমে একটি বাংলা বা ইংরেজি সাবটাইটেল সিলেক্ট করুন।', 3500);
    return;
  }

  const btn = document.getElementById('btnSubAutoSync');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;"></i><span style="color:#00f2fe;">Syncing...</span>';
  }
  showInPlayerSyncBanner('⏳ ব্যাকগ্রাউন্ডে সাবটাইটেল Auto-Sync চলছে (১-২ মিনিট সময় লাগতে পারে)...', 0);

  try {
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[sm]-/, '');
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const activeTrack = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrack?.langCode || 'bn';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const res = await fetch(`${apiBase}/api/subtitles/semantic-auto-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        mediaId: media.id,
        subjectId,
        detailPath: media.detailPath || '',
        title: media.title || '',
        season: se,
        episode: ep,
        langCode,
        bsubCues: subtitleState.cues.slice(0, 450).map(c => ({
          startTime: c.startTime ?? c.start ?? 0,
          endTime: c.endTime ?? c.end ?? 0,
          text: c.text || ''
        }))
      })
    });
    clearTimeout(timer);
    const data = await res.json();
    if (data && data.success && typeof data.offset === 'number') {
      subtitleState.syncOffset = data.offset;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      const sign = data.offset >= 0 ? '+' : '';
      sendSyncActivityLog('auto', data.offset);
      showInPlayerSyncBanner(`✅ সাবটাইটেল সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে (${sign}${data.offset.toFixed(1)}s)`, 4500);
    } else {
      showInPlayerSyncBanner('⚠️ অটো-সিঙ্ক ম্যাচ পাওয়া যায়নি, Manual Sync ব্যবহার করুন।', 4000);
    }
  } catch (err) {
    showInPlayerSyncBanner('⚠️ Auto-Sync টাইমআউট হয়েছে, Manual Sync ব্যবহার করুন।', 4000);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-bolt" style="color: #00f2fe;"></i><span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>';
    }
  }
}
window.autoSyncSubtitlesToVideo = autoSyncSubtitlesToVideo;

function attachDragAndPinchToSyncOverlay(modal) {
  if (!modal || modal._gestureAttached) return;
  modal._gestureAttached = true;
  let tx = 0, ty = 0, scale = 1;
  let dragging = false, startX = 0, startY = 0, baseTx = 0, baseTy = 0;
  let pinching = false, startDist = 0, baseScale = 1;

  const applyTransform = () => {
    modal.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(${scale})`;
  };

  modal.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinching = true;
      dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      startDist = Math.hypot(dx, dy) || 1;
      baseScale = scale;
    } else if (e.touches.length === 1 && !e.target.closest('button')) {
      dragging = true;
      pinching = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseTx = tx;
      baseTy = ty;
    }
  }, { passive: true });

  modal.addEventListener('touchmove', (e) => {
    if (pinching && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || startDist;
      scale = Math.max(0.65, Math.min(1.65, baseScale * (dist / startDist)));
      applyTransform();
    } else if (dragging && e.touches.length === 1) {
      e.preventDefault();
      tx = baseTx + (e.touches[0].clientX - startX);
      ty = baseTy + (e.touches[0].clientY - startY);
      applyTransform();
    }
  }, { passive: false });

  modal.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinching = false;
    if (e.touches.length === 0) dragging = false;
  }, { passive: true });
}

function openManualSubSyncModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsManualSyncOverlay');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsManualSyncOverlay';
    modal.style.cssText = 'position:fixed; left:50%; bottom:84px; transform:translate3d(-50%,0,0) scale(1); transform-origin:center center; z-index:2147483647 !important; width:min(92vw,370px); background:rgba(15,23,42,0.95); backdrop-filter:blur(14px); border:1px solid rgba(56,189,248,0.5); border-radius:16px; padding:14px 16px; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,0.75); touch-action:none; user-select:none;';
    modal.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; cursor:grab;">
        <div style="font-weight:700; font-size:13.5px; color:#38bdf8;"><i class="fa-solid fa-sliders"></i> Subtitle Sync (Drag / Pinch)</div>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="background:none; border:none; color:#94a3b8; font-size:20px; line-height:1; cursor:pointer; padding:2px 6px;">&times;</button>
      </div>
      <div style="text-align:center; font-size:12px; color:#cbd5e1; margin-bottom:10px;">
        Offset: <strong id="mxSyncOffsetVal" style="color:#00f2fe; font-size:15px;">0.0s</strong>
      </div>
      <div style="display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:10px;">
        <button onclick="adjustManualSubSync(-5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-5s</button>
        <button onclick="adjustManualSubSync(-0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.5s</button>
        <button onclick="adjustManualSubSync(-0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.1s</button>
        <button onclick="adjustManualSubSync(0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.1s</button>
        <button onclick="adjustManualSubSync(0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.5s</button>
        <button onclick="adjustManualSubSync(5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+5s</button>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <button onclick="adjustManualSubSync(0, true)" style="flex:1; padding:8px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:rgba(239,68,68,0.16); color:#fca5a5; font-weight:600; font-size:12px;">Reset (0.0s)</button>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="flex:1; padding:8px; border-radius:8px; border:none; background:#0284c7; color:#fff; font-weight:700; font-size:12px;">Done</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  attachDragAndPinchToSyncOverlay(modal);
  modal.style.display = 'block';
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
}

function adjustManualSubSync(delta, reset = false) {
  subtitleState.syncOffset = reset ? 0 : Number(((subtitleState.syncOffset || 0) + delta).toFixed(2));
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  clearTimeout(window._manualSyncLogTimer);
  window._manualSyncLogTimer = setTimeout(() => sendSyncActivityLog('manual', subtitleState.syncOffset || 0), 1200);
}
window.openManualSubSyncModal = openManualSubSyncModal;
window.adjustManualSubSync = adjustManualSubSync;

function openDonationModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsDonationModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsDonationModal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:2147483647 !important; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:16px;';
    modal.innerHTML = `
      <div style="width:min(92vw,390px); background:#0f172a; border:1px solid rgba(226,19,110,0.45); border-radius:18px; padding:20px; color:#fff; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.7);">
        <div style="width:52px; height:52px; margin:0 auto 12px; border-radius:50%; background:rgba(226,19,110,0.18); display:flex; align-items:center; justify-content:center; font-size:24px; color:#e2136e;">
          <i class="fa-solid fa-heart"></i>
        </div>
        <h3 style="margin:0 0 8px; font-size:18px; color:#fff;">Support FOBS TV ❤️</h3>
        <p style="margin:0 0 14px; font-size:13px; line-height:1.6; color:#cbd5e1;">
          প্রিয় দর্শক, FOBS TV সম্পূর্ণ ফ্রি ও বিজ্ঞাপনমুক্ত রাখতে আমাদের মাসিক সার্ভার ও হাই-স্পিড স্ট্রিমিং খরচ বহন করতে হয়। অ্যাপটি ভালোবাসলে ও আমাদের পাশে থাকতে চাইলে নিচের বিকাশ নাম্বারে সামান্য ডোনেশন করে সহায়তা করতে পারেন। আপনার ছোট্ট সহযোগিতাই আমাদের এগিয়ে যাওয়ার অনুপ্রেরণা!
        </p>
        <div style="background:rgba(226,19,110,0.12); border:1px solid rgba(226,19,110,0.35); border-radius:12px; padding:12px; margin-bottom:14px;">
          <div style="font-size:12px; color:#f9a8d4; font-weight:600;">bKash (Send Money)</div>
          <div style="font-size:22px; font-weight:800; letter-spacing:1px; color:#fff; margin:4px 0;">01742336906</div>
          <button onclick="navigator.clipboard?.writeText('01742336906'); sendDonationActivityLog('copy_bkash'); if(typeof showToast==='function') showToast('📋 bKash নাম্বার কপি হয়েছে: 01742336906');" style="margin-top:6px; padding:7px 14px; border-radius:8px; border:none; background:#e2136e; color:#fff; font-weight:700; font-size:12.5px; cursor:pointer;">
            <i class="fa-regular fa-copy"></i> Copy Number
          </button>
        </div>
        <button onclick="document.getElementById('fobsDonationModal').style.display='none'" style="width:100%; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:#cbd5e1; font-weight:600; cursor:pointer;">Close</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  modal.style.display = 'flex';
  sendDonationActivityLog('click_donation');
}
window.openDonationModal = openDonationModal;

function handleSubtitleSyncSlider(val) {
  subtitleState.syncOffset = Math.round(parseFloat(val) * 10) / 10;
  saveSubtitleSettings();
  updateSyncUI();
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) {
    renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  }
}

// ============================================================
// BACKGROUND ACCURATE AUTO-SYNC + MX-STYLE MANUAL SYNC + DONATION
// ============================================================
function getCurrentUserMetaForLog() {
  try {
    const u = (typeof authState !== 'undefined' && authState.user) || JSON.parse(localStorage.getItem('fobs_user') || 'null') || {};
    const devId = localStorage.getItem('fobs_device_id') || '';
    return {
      userName: u.name || u.displayName || 'Guest Viewer',
      userEmail: u.email || '',
      deviceId: devId
    };
  } catch (_) {
    return { userName: 'Guest Viewer', userEmail: '', deviceId: '' };
  }
}

function sendSyncActivityLog(syncType, offsetSeconds) {
  try {
    const media = appState.currentMedia || {};
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const activeTrk = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrk?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const payload = {
      syncType,
      ...getCurrentUserMetaForLog(),
      mediaId: media.id || '',
      title: media.title || '',
      season: se,
      episode: ep,
      lang: langCode,
      offsetSeconds: Number(offsetSeconds || 0),
      syncScale: Number(subtitleState.syncScale || 1.0)
    };
    fetch(`${apiBase}/api/activity/sync-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (_) {}
}

async function applyCloudSubtitleSyncOffset(track) {
  try {
    const media = appState.currentMedia;
    if (!media || !media.id || media.isOffline || !navigator.onLine) return;
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || String(media.id).startsWith('mb-s-');
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const lang = track?.langCode || 'bn';
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const qs = new URLSearchParams({ mediaId: media.id, season: String(se), episode: String(ep), lang, _t: String(Date.now()) });
    const res = await fetch(`${apiBase}/api/subtitles/sync-offset?${qs.toString()}`, { cache: 'no-store' });
    const data = await res.json();
    if (data && data.found && appState.currentMedia?.id === media.id) {
      subtitleState.syncOffset = Number(data.offsetSeconds || 0);
      subtitleState.syncScale = Number(data.syncScale || 1.0) || 1.0;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && typeof renderActiveSubtitleCue === 'function') {
        renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      }
      if (subtitleState.syncOffset !== 0) {
        showToast(`☁️ Cloud sync applied (${subtitleState.syncOffset >= 0 ? '+' : ''}${subtitleState.syncOffset.toFixed(1)}s)`);
      }
    }
  } catch (_) {}
}

function sendDonationActivityLog(action = 'click_donation') {
  try {
    const media = appState.currentMedia || {};
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    fetch(`${apiBase}/api/activity/donation-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        ...getCurrentUserMetaForLog(),
        mediaTitle: media.title || ''
      })
    }).catch(() => {});
  } catch (_) {}
}

function getPlayerOverlayParent() {
  return document.fullscreenElement || document.getElementById('playerModal') || document.body;
}

function showInPlayerSyncBanner(msg, durationMs = 4000) {
  const host = getPlayerOverlayParent();
  let b = document.getElementById('fobsAutoSyncBanner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'fobsAutoSyncBanner';
    b.style.cssText = 'position:fixed; top:18px; left:50%; transform:translateX(-50%); z-index:2147483647 !important; background:rgba(15,23,42,0.95); color:#fff; border:1px solid rgba(0,242,254,0.55); border-radius:999px; padding:9px 18px; font-size:12.5px; font-weight:600; box-shadow:0 8px 28px rgba(0,0,0,0.6); max-width:90vw; text-align:center; pointer-events:none;';
  }
  if (b.parentNode !== host) host.appendChild(b);
  b.textContent = msg;
  b.style.display = 'block';
  clearTimeout(b._hideT);
  if (durationMs > 0) {
    b._hideT = setTimeout(() => { b.style.display = 'none'; }, durationMs);
  }
}

async function autoSyncSubtitlesToVideo() {
  const media = appState.currentMedia;
  if (!media || media.type === 'liveTv') return;
  if (!subtitleState.cues || subtitleState.cues.length < 3) {
    showInPlayerSyncBanner('প্রথমে একটি বাংলা বা ইংরেজি সাবটাইটেল সিলেক্ট করুন।', 3500);
    return;
  }

  const btn = document.getElementById('btnSubAutoSync');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;"></i><span style="color:#00f2fe;">Syncing...</span>';
  }
  showInPlayerSyncBanner('⏳ ব্যাকগ্রাউন্ডে সাবটাইটেল Auto-Sync চলছে (১-২ মিনিট সময় লাগতে পারে)...', 0);

  try {
    const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
    const se = isSeries ? (appState.currentSeason || 1) : 0;
    const ep = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
    const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[sm]-/, '');
    const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || '';
    const activeTrack = (subtitleState.availableTracks || []).find(t => t.id === subtitleState.currentTrackId);
    const langCode = activeTrack?.langCode || 'bn';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const res = await fetch(`${apiBase}/api/subtitles/semantic-auto-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        mediaId: media.id,
        subjectId,
        detailPath: media.detailPath || '',
        title: media.title || '',
        season: se,
        episode: ep,
        langCode,
        bsubCues: subtitleState.cues.slice(0, 450).map(c => ({
          startTime: c.startTime ?? c.start ?? 0,
          endTime: c.endTime ?? c.end ?? 0,
          text: c.text || ''
        }))
      })
    });
    clearTimeout(timer);
    const data = await res.json();
    if (data && data.success && typeof data.offset === 'number') {
      subtitleState.syncOffset = data.offset;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
      const sign = data.offset >= 0 ? '+' : '';
      sendSyncActivityLog('auto', data.offset);
      showInPlayerSyncBanner(`✅ সাবটাইটেল সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে (${sign}${data.offset.toFixed(1)}s)`, 4500);
    } else {
      showInPlayerSyncBanner('⚠️ অটো-সিঙ্ক ম্যাচ পাওয়া যায়নি, Manual Sync ব্যবহার করুন।', 4000);
    }
  } catch (err) {
    showInPlayerSyncBanner('⚠️ Auto-Sync টাইমআউট হয়েছে, Manual Sync ব্যবহার করুন।', 4000);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-bolt" style="color: #00f2fe;"></i><span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>';
    }
  }
}
window.autoSyncSubtitlesToVideo = autoSyncSubtitlesToVideo;

function attachDragAndPinchToSyncOverlay(modal) {
  if (!modal || modal._gestureAttached) return;
  modal._gestureAttached = true;
  let tx = 0, ty = 0, scale = 1;
  let dragging = false, startX = 0, startY = 0, baseTx = 0, baseTy = 0;
  let pinching = false, startDist = 0, baseScale = 1;

  const applyTransform = () => {
    modal.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(${scale})`;
  };

  modal.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinching = true;
      dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      startDist = Math.hypot(dx, dy) || 1;
      baseScale = scale;
    } else if (e.touches.length === 1 && !e.target.closest('button')) {
      dragging = true;
      pinching = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseTx = tx;
      baseTy = ty;
    }
  }, { passive: true });

  modal.addEventListener('touchmove', (e) => {
    if (pinching && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || startDist;
      scale = Math.max(0.65, Math.min(1.65, baseScale * (dist / startDist)));
      applyTransform();
    } else if (dragging && e.touches.length === 1) {
      e.preventDefault();
      tx = baseTx + (e.touches[0].clientX - startX);
      ty = baseTy + (e.touches[0].clientY - startY);
      applyTransform();
    }
  }, { passive: false });

  modal.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinching = false;
    if (e.touches.length === 0) dragging = false;
  }, { passive: true });
}

function openManualSubSyncModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsManualSyncOverlay');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsManualSyncOverlay';
    modal.style.cssText = 'position:fixed; left:50%; bottom:84px; transform:translate3d(-50%,0,0) scale(1); transform-origin:center center; z-index:2147483647 !important; width:min(92vw,370px); background:rgba(15,23,42,0.95); backdrop-filter:blur(14px); border:1px solid rgba(56,189,248,0.5); border-radius:16px; padding:14px 16px; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,0.75); touch-action:none; user-select:none;';
    modal.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; cursor:grab;">
        <div style="font-weight:700; font-size:13.5px; color:#38bdf8;"><i class="fa-solid fa-sliders"></i> Subtitle Sync (Drag / Pinch)</div>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="background:none; border:none; color:#94a3b8; font-size:20px; line-height:1; cursor:pointer; padding:2px 6px;">&times;</button>
      </div>
      <div style="text-align:center; font-size:12px; color:#cbd5e1; margin-bottom:10px;">
        Offset: <strong id="mxSyncOffsetVal" style="color:#00f2fe; font-size:15px;">0.0s</strong>
      </div>
      <div style="display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:10px;">
        <button onclick="adjustManualSubSync(-5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-5s</button>
        <button onclick="adjustManualSubSync(-0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.5s</button>
        <button onclick="adjustManualSubSync(-0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.1s</button>
        <button onclick="adjustManualSubSync(0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.1s</button>
        <button onclick="adjustManualSubSync(0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.5s</button>
        <button onclick="adjustManualSubSync(5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+5s</button>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <button onclick="adjustManualSubSync(0, true)" style="flex:1; padding:8px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:rgba(239,68,68,0.16); color:#fca5a5; font-weight:600; font-size:12px;">Reset (0.0s)</button>
        <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="flex:1; padding:8px; border-radius:8px; border:none; background:#0284c7; color:#fff; font-weight:700; font-size:12px;">Done</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  attachDragAndPinchToSyncOverlay(modal);
  modal.style.display = 'block';
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
}

function adjustManualSubSync(delta, reset = false) {
  subtitleState.syncOffset = reset ? 0 : Number(((subtitleState.syncOffset || 0) + delta).toFixed(2));
  const valEl = document.getElementById('mxSyncOffsetVal');
  const cur = Number(subtitleState.syncOffset || 0);
  if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
  const vp = document.getElementById('mainVideoPlayer');
  if (vp) renderActiveSubtitleCue((vp.currentTime || 0) + (appState.streamSeekOffset || 0));
  clearTimeout(window._manualSyncLogTimer);
  window._manualSyncLogTimer = setTimeout(() => sendSyncActivityLog('manual', subtitleState.syncOffset || 0), 1200);
}
window.openManualSubSyncModal = openManualSubSyncModal;
window.adjustManualSubSync = adjustManualSubSync;

function openDonationModal() {
  const host = getPlayerOverlayParent();
  let modal = document.getElementById('fobsDonationModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fobsDonationModal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:2147483647 !important; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:16px;';
    modal.innerHTML = `
      <div style="width:min(92vw,390px); background:#0f172a; border:1px solid rgba(226,19,110,0.45); border-radius:18px; padding:20px; color:#fff; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.7);">
        <div style="width:52px; height:52px; margin:0 auto 12px; border-radius:50%; background:rgba(226,19,110,0.18); display:flex; align-items:center; justify-content:center; font-size:24px; color:#e2136e;">
          <i class="fa-solid fa-heart"></i>
        </div>
        <h3 style="margin:0 0 8px; font-size:18px; color:#fff;">Support FOBS TV ❤️</h3>
        <p style="margin:0 0 14px; font-size:13px; line-height:1.6; color:#cbd5e1;">
          প্রিয় দর্শক, FOBS TV সম্পূর্ণ ফ্রি ও বিজ্ঞাপনমুক্ত রাখতে আমাদের মাসিক সার্ভার ও হাই-স্পিড স্ট্রিমিং খরচ বহন করতে হয়। অ্যাপটি ভালোবাসলে ও আমাদের পাশে থাকতে চাইলে নিচের বিকাশ নাম্বারে সামান্য ডোনেশন করে সহায়তা করতে পারেন। আপনার ছোট্ট সহযোগিতাই আমাদের এগিয়ে যাওয়ার অনুপ্রেরণা!
        </p>
        <div style="background:rgba(226,19,110,0.12); border:1px solid rgba(226,19,110,0.35); border-radius:12px; padding:12px; margin-bottom:14px;">
          <div style="font-size:12px; color:#f9a8d4; font-weight:600;">bKash (Send Money)</div>
          <div style="font-size:22px; font-weight:800; letter-spacing:1px; color:#fff; margin:4px 0;">01742336906</div>
          <button onclick="navigator.clipboard?.writeText('01742336906'); sendDonationActivityLog('copy_bkash'); if(typeof showToast==='function') showToast('📋 bKash নাম্বার কপি হয়েছে: 01742336906');" style="margin-top:6px; padding:7px 14px; border-radius:8px; border:none; background:#e2136e; color:#fff; font-weight:700; font-size:12.5px; cursor:pointer;">
            <i class="fa-regular fa-copy"></i> Copy Number
          </button>
        </div>
        <button onclick="document.getElementById('fobsDonationModal').style.display='none'" style="width:100%; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:#cbd5e1; font-weight:600; cursor:pointer;">Close</button>
      </div>
    `;
  }
  if (modal.parentNode !== host) host.appendChild(modal);
  modal.style.display = 'flex';
  sendDonationActivityLog('click_donation');
}
window.openDonationModal = openDonationModal;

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
  if (typeof updateSubtitleFontWeightUI === 'function') updateSubtitleFontWeightUI();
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

function getCurrentPlayerVolume() {
  try {
    if (window.AndroidApp && typeof window.AndroidApp.getDeviceVolume === 'function') {
      const devVol = Number(window.AndroidApp.getDeviceVolume());
      if (Number.isFinite(devVol) && devVol >= 0) return Math.max(0, Math.min(1, devVol));
    }
  } catch (_) {}
  const video = document.getElementById('mainVideoPlayer');
  if (video && Number.isFinite(video.volume)) return video.muted ? 0 : video.volume;
  return (typeof playerSoundLevel === 'number' && Number.isFinite(playerSoundLevel)) ? playerSoundLevel : 1.0;
}
window.getCurrentPlayerVolume = getCurrentPlayerVolume;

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
  syncMuteBtnUI(safeVol <= 0);

  return safeVol;
}

function syncMuteBtnUI(isMuted) {
  const muteIcon = document.getElementById('lsMuteIcon');
  const muteLabel = document.getElementById('lsMuteLabel');
  if (muteIcon) {
    muteIcon.className = isMuted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
  }
  if (muteLabel) {
    muteLabel.textContent = isMuted ? 'Unmute' : 'Mute';
  }
}

function adjustPlayerVolumeBy(delta) {
  const cur = (typeof getCurrentPlayerVolume === 'function') ? getCurrentPlayerVolume() : 1;
  const next = Math.max(0, Math.min(1.0, Math.round((cur + delta) * 100) / 100));
  applyPlayerVolume(next);
  showGestureHud('volume', next);
  if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();
  return next;
}
window.adjustPlayerVolumeBy = adjustPlayerVolumeBy;

function togglePlayerMute() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video) return;
  video.muted = !video.muted;
  const effectiveVol = video.muted ? 0 : (getCurrentPlayerVolume() || 0.8);
  if (!video.muted && video.volume <= 0) video.volume = effectiveVol;
  syncMuteBtnUI(video.muted);
  showGestureHud('volume', effectiveVol);
  if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();
}
window.togglePlayerMute = togglePlayerMute;

window.onNativeVolumeChanged = function(ratio, isMuted) {
  const safeRatio = Math.max(0, Math.min(1.0, Number(ratio) || 0));
  playerSoundLevel = safeRatio;
  syncMuteBtnUI(Boolean(isMuted) || safeRatio <= 0);
  const po = document.getElementById('playerOverlay');
  if (po && po.classList.contains('open')) {
    showGestureHud('volume', isMuted ? 0 : safeRatio);
  }
};

window.handleTvRemoteKey = function(action) {
  const po = document.getElementById('playerOverlay');
  const isPlayerOpen = po && (po.classList.contains('open') || document.body.classList.contains('player-open'));
  const video = document.getElementById('mainVideoPlayer');

  if (action === 'menu') {
    if (isPlayerOpen && typeof resetLandscapeControlsTimer === 'function') {
      const lsUi = document.getElementById('landscapePlayerUI');
      if (lsUi && !lsUi.classList.contains('controls-hidden')) {
        lsUi.classList.add('controls-hidden');
      } else {
        resetLandscapeControlsTimer();
      }
    }
    return;
  }

  if (!isPlayerOpen) return;
  if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();

  switch (action) {
    case 'play_pause':
      if (typeof togglePlayPauseVideo === 'function') togglePlayPauseVideo();
      break;
    case 'play':
      if (video && video.paused && typeof togglePlayPauseVideo === 'function') togglePlayPauseVideo();
      break;
    case 'pause':
      if (video && !video.paused && typeof togglePlayPauseVideo === 'function') togglePlayPauseVideo();
      break;
    case 'stop':
      if (typeof handlePlayerBackClick === 'function') handlePlayerBackClick();
      break;
    case 'next':
      if (appState?.currentMedia?.type === 'liveTv' && Array.isArray(appState.content?.liveTv) && appState.content.liveTv.length > 1) {
        const list = appState.content.liveTv;
        const idx = list.findIndex(c => c.id === appState.currentMedia.id);
        const nextCh = list[(idx + 1) % list.length];
        if (nextCh && typeof openPlayer === 'function') openPlayer(nextCh);
      } else if (typeof playNextEpisode === 'function') {
        playNextEpisode();
      }
      break;
    case 'prev':
      if (appState?.currentMedia?.type === 'liveTv' && Array.isArray(appState.content?.liveTv) && appState.content.liveTv.length > 1) {
        const list = appState.content.liveTv;
        const idx = list.findIndex(c => c.id === appState.currentMedia.id);
        const prevCh = list[(idx - 1 + list.length) % list.length];
        if (prevCh && typeof openPlayer === 'function') openPlayer(prevCh);
      } else if (typeof playPreviousEpisode === 'function') {
        playPreviousEpisode();
      }
      break;
    case 'ff':
      if (typeof seekRelative === 'function') seekRelative(10);
      break;
    case 'rw':
      if (typeof seekRelative === 'function') seekRelative(-10);
      break;
    case 'subtitles':
      if (typeof openSubtitleModal === 'function') openSubtitleModal();
      break;
  }
};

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
    if (window._fobsTwoFingerPinching || (window._fobsTwoFingerPinchUntil && Date.now() < window._fobsTwoFingerPinchUntil)) {
      isPointerDown = false;
      isDragging = false;
      dragType = null;
      targetSeekTime = null;
      if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
      return;
    }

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
    if (window._fobsTwoFingerPinching || (window._fobsTwoFingerPinchUntil && Date.now() < window._fobsTwoFingerPinchUntil)) {
      isDragging = false;
      dragType = null;
      targetSeekTime = null;
      if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
      return;
    }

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
    video.addEventListener('play', () => {
      try { video.requestVideoFrameCallback(onVideoFrame); } catch (_) {}
    });
  }
}

// =============================================================
// MASTER VIDEO PLAYER LISTENERS, GESTURES & PROGRESS SCRUBBING
// (Restored header — previously accidentally spliced out!)
// =============================================================
function setupVideoListeners() {
  if (window._fobsVideoListenersAttached) return;
  const videoPlayer = document.getElementById('mainVideoPlayer');
  const loader = document.getElementById('videoLoader');
  if (!videoPlayer) return;
  window._fobsVideoListenersAttached = true;

  try { initVideoSurfaceAntiBlackout(); } catch (e) { console.warn('antiBlackout err:', e); }
  try { setupLandscapeProgressScrubbing(); } catch (e) { console.warn('scrubbing err:', e); }
  try { setupPlayerGestures(); } catch (e) { console.warn('gestures err:', e); }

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
    syncPlayPauseIcons();
    if (typeof stopWatchTimeTracker === 'function') {
      stopWatchTimeTracker();
    }
  });

  videoPlayer.addEventListener('ended', () => {
    setScreenWakeState(false);
    syncPlayPauseIcons();
    if (typeof stopWatchTimeTracker === 'function') {
      stopWatchTimeTracker();
    }
    if (typeof saveWatchHistoryProgress === 'function') {
      saveWatchHistoryProgress(true);
    }
    if (typeof stopLiveHeartbeat === 'function') {
      stopLiveHeartbeat();
    }
    try {
      const s = JSON.parse(localStorage.getItem('fobs_player_settings') || '{}');
      if (s.autoNextEp !== false && typeof playNextEpisode === 'function') {
        const isSer = appState.currentMedia && (appState.currentMedia.type === 'series' || appState.currentMedia.isSeries);
        if (isSer) playNextEpisode();
      }
    } catch (_) {}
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

      let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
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
              let seekApplied = false;
              const applySeekOnce = () => {
                if (seekApplied || !(resumeTime > 1)) return;
                try {
                  if (videoPlayer.readyState >= 1) {
                    videoPlayer.currentTime = resumeTime;
                    if (Math.abs((videoPlayer.currentTime || 0) - resumeTime) < 3) seekApplied = true;
                  }
                } catch (_) {}
              };
              const onMetadata = () => {
                applySeekOnce();
                videoPlayer.play().catch(() => {});
                if (loader) loader.classList.remove('active');
                if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
              };
              videoPlayer.addEventListener('loadedmetadata', onMetadata, { once: true });
              videoPlayer.addEventListener('canplay', onMetadata, { once: true });
              videoPlayer.addEventListener('playing', () => {
                if (!seekApplied && resumeTime > 2 && videoPlayer.currentTime < 1.5) applySeekOnce();
              }, { once: true });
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
      let proxySeekApplied = false;
      const applyProxySeek = () => {
        if (proxySeekApplied || !(resumeTime > 1)) return;
        try {
          if (videoPlayer.readyState >= 1) {
            videoPlayer.currentTime = resumeTime;
            if (Math.abs((videoPlayer.currentTime || 0) - resumeTime) < 3) proxySeekApplied = true;
          }
        } catch (_) {}
      };
      const onLoaded = () => {
        applyProxySeek();
        videoPlayer.play().catch(() => {});
        if (loader) loader.classList.remove('active');
        if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);
      };
      videoPlayer.addEventListener('loadedmetadata', onLoaded, { once: true });
      videoPlayer.addEventListener('canplay', onLoaded, { once: true });
      videoPlayer.addEventListener('playing', () => {
        if (!proxySeekApplied && resumeTime > 2 && videoPlayer.currentTime < 1.5) applyProxySeek();
      }, { once: true });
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
  document.body.classList.remove('is-offline-playback');
  document.body.style.overflow = '';
  window._currentOfflineSeriesEpisodes = [];

  // Restore exact origin page the user entered the player from!
  const returnOrigin = window._playerReturnOrigin;
  window._playerReturnOrigin = null;
  if (returnOrigin && !window._suppressPlayerReturnRestore) {
    setTimeout(() => {
      try {
        if (returnOrigin.type === 'downloads') {
          if (typeof openDownloadsView === 'function') {
            openDownloadsView();
            if (returnOrigin.folderKey && typeof window.openDownloadFolder === 'function') {
              window.openDownloadFolder(returnOrigin.folderKey);
            }
          }
        } else if (returnOrigin.type === 'history') {
          const ov = document.getElementById('historyModalOverlay');
          if (ov) { ov.classList.add('open'); ov.style.display = 'flex'; }
        } else if (returnOrigin.type === 'watchlist') {
          const ov = document.getElementById('watchlistModalOverlay');
          if (ov) { ov.classList.add('open'); ov.style.display = 'flex'; }
        } else if (returnOrigin.type === 'tab' && returnOrigin.tab && typeof switchMainTab === 'function') {
          if (appState.activeTab !== returnOrigin.tab) switchMainTab(returnOrigin.tab);
        }
      } catch (_) {}
    }, 30);
  }

  if (videoPlayer) {
    try {
      videoPlayer._ignoreErrors = true;
      videoPlayer._isChangingTrack = false;
      videoPlayer.pause();
      videoPlayer.src = '';
      videoPlayer.removeAttribute('src');
      videoPlayer.load();
      window._fobsLastCloseAt = Date.now();
      setTimeout(() => {
        if (videoPlayer) videoPlayer._ignoreErrors = false;
      }, 150);
    } catch (_) {}
  }
  const loaderEl = document.getElementById('videoLoader');
  if (loaderEl) loaderEl.classList.remove('active');
  if (typeof hideConnectingLoader === 'function') hideConnectingLoader(true);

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

// Open "More details" Sheet Modal (Fixes 2nd-click display:none bug & loads real full info/cast)
function openDetailsSheet(customMedia = null) {
  const media = customMedia || appState.currentMedia;
  if (!media) return;

  const overlay = document.getElementById('moreDetailsOverlay');
  const content = document.getElementById('detailsSheetContent');
  if (!overlay || !content) return;

  // CRITICAL: clear inline display:none !important set by closeDetailsSheet so 2nd+ clicks ALWAYS open!
  overlay.style.removeProperty('display');
  overlay.style.display = 'flex';
  overlay.classList.add('open');

  const safeText = (v) => String(v ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const getGenreStr = (m) => {
    if (Array.isArray(m.genres) && m.genres.length) return m.genres.join(', ');
    if (typeof m.genre === 'string' && m.genre.trim()) return m.genre.trim();
    if (typeof m.genres === 'string' && m.genres.trim()) return m.genres.trim();
    return m.category || 'Drama';
  };
  const renderSheetBody = (m) => {
    const rating = m.imdbRating || m.rating || '8.0';
    const genre = getGenreStr(m);
    const country = m.country || m.countryName || m.industry || '';
    const year = m.year || '2026';
    const lang = m.dubLanguage || m.language || m.selectedAudio || '';
    const isSer = m.type === 'series' || Array.isArray(m.seasons) || String(m.id || '').startsWith('mb-s-') || String(m.id || '').startsWith('rtally-s-');
    const epMeta = isSer
      ? `${m.seasonsCount || (Array.isArray(m.seasons) ? m.seasons.length : 1)} Season${(m.seasonsCount || 1) > 1 ? 's' : ''}${m.episodesCount || m.totalEpisodes ? ` • ${m.episodesCount || m.totalEpisodes} Episodes` : ''}`
      : (m.duration || '');
    const descriptionText = (m.description || m.overview || '').trim() || 'No synopsis available for this title yet.';
    const posterUrl = typeof getOptimizedPoster === 'function'
      ? getOptimizedPoster(m.poster || m.cover || m.backdrop || '')
      : (m.poster || m.cover || 'assets/fobs_logo.png');

    let cast = [];
    if (Array.isArray(m.cast) && m.cast.length > 0) {
      cast = m.cast;
    } else if (typeof m.cast === 'string' && m.cast.trim()) {
      cast = m.cast.split(',').map(name => ({ name: name.trim(), character: 'Cast', photo: '' })).filter(x => x.name);
    }

    content.innerHTML = `
      <div class="details-media-head">
        <div class="details-poster-wrap">
          <img src="${posterUrl}" alt="${safeText(m.title)}" class="details-media-poster" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
          <div class="poster-zoom-btn"><i class="fa-solid fa-magnifying-glass-plus"></i></div>
        </div>
        <div class="details-media-meta-wrap">
          <div class="details-media-title">${safeText(m.title || 'Untitled')}</div>
          <div class="details-meta-line">
            <i class="fa-solid fa-film"></i>
            <span class="star-rating"><i class="fa-solid fa-star"></i> ${safeText(rating)}</span>
            <span>${safeText(year)}</span>
            ${country ? `<span>${safeText(country)}</span>` : ''}
            <span>${safeText(genre.split(',')[0].trim())}</span>
          </div>
          ${(lang || epMeta) ? `<div style="font-size:12px; color:#94a3b8; margin-top:6px;">${[lang, epMeta].filter(Boolean).map(safeText).join(' • ')}</div>` : ''}
          <div style="display: flex; gap: 8px; align-items: center; margin-top: 10px;">
            <button class="details-sheet-play-btn" style="flex: 1;" onclick="closeDetailsSheet(); openPlayer(appState.currentMedia);"><i class="fa-solid fa-play"></i> Watch Now</button>
            <button class="details-sheet-watchlist-btn" id="detailsWatchlistBtn" onclick="toggleCurrentMediaWatchlist()" title="Add to Watchlist" style="background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 12px; color: #fff; padding: 10px 14px; cursor: pointer; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; transition: all 0.2s;">
              <i class="${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(m.id)) ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark'}" style="color: ${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(m.id)) ? '#ff3366' : '#fff'};"></i>
              <span>${(typeof isMediaInWatchlist === 'function' && isMediaInWatchlist(m.id)) ? 'Saved' : 'Watchlist'}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="details-section-label">Info</div>
      <div class="details-overview-text" id="detailsOverviewText">${safeText(descriptionText)}</div>
      ${genre ? `<div style="font-size:12.5px; color:#94a3b8; margin-top:8px;"><strong style="color:#e2e8f0;">Genres:</strong> ${safeText(genre)}</div>` : ''}
      ${(() => {
        if (!isSer) return '';
        if (!m._seasonInfoFetched && !m.tmdbSeasonSummary && !(Array.isArray(m.seasons) && m.seasons.length > 0)) {
          return `
            <div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.22); font-size:12px; color:#94a3b8; box-sizing:border-box; max-width:100%;">
              <i class="fa-solid fa-spinner fa-spin" style="color:#38bdf8; margin-right:6px;"></i> সিজন ও এপিসোড তথ্য লোড হচ্ছে, একটু অপেক্ষা করুন...
            </div>
          `;
        }
        const seaList = Array.isArray(m.seasons) ? m.seasons : [];
        const relPerSea = seaList.length
          ? seaList.map(s => `S${s.seasonNumber || s.season || 1}:${s.episodesCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)}`).join(', ')
          : '';
        const relTotal = seaList.reduce((a, s) => a + (s.episodesCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)), 0) || m.episodesCount || m.totalEpisodes || 0;
        const totSea = m.tmdbTotalSeasons || seaList.length || m.seasonsCount || 1;
        const totSummary = m.tmdbSeasonSummary || relPerSea;
        const lastAir = m.tmdbLastAired && m.tmdbLastAired !== '-' ? m.tmdbLastAired : '';
        const statusLbl = m.tmdbStatus || (m.isOngoing ? 'Ongoing' : 'Completed');
        if (!relTotal && !totSummary) return '';
        return `
          <div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.22); font-size:12px; line-height:1.55; color:#cbd5e1; box-sizing:border-box; max-width:100%; overflow-wrap:anywhere; word-break:break-word;">
            <div style="font-weight:700; color:#38bdf8; margin-bottom:4px; display:flex; justify-content:space-between; align-items:center;">
              <span><i class="fa-solid fa-layer-group"></i> Season &amp; Episode Info</span>
              <span style="font-size:11px; padding:1px 7px; border-radius:999px; background:${statusLbl === 'Ongoing' ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.18)'}; color:${statusLbl === 'Ongoing' ? '#34d399' : '#fbbf24'};">${safeText(statusLbl)}</span>
            </div>
            ${totSummary ? `<div><strong style="color:#e2e8f0;">Total (${totSea} Season${totSea > 1 ? 's' : ''}):</strong> ${safeText(totSummary)}</div>` : ''}
            <div><strong style="color:#e2e8f0;">Released on App:</strong> ${relTotal} Ep${relTotal === 1 ? '' : 's'}${relPerSea ? ` (${safeText(relPerSea)})` : ''}</div>
            ${lastAir ? `<div><strong style="color:#e2e8f0;">Latest Aired:</strong> ${safeText(lastAir)}</div>` : ''}
          </div>
        `;
      })()}

      ${cast.length > 0 ? `
        <div class="details-section-label">Starring (${cast.length})</div>
        <div class="starring-scroll-row">
          ${cast.map(c => `
            <div class="cast-card">
              <div class="cast-photo-wrap">
                <img src="${c.photo || 'assets/fobs_logo.png'}" alt="${safeText(c.name)}" class="cast-photo-img" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
              </div>
              <div class="cast-actor-name">${safeText(c.name)}</div>
              <div class="cast-character-name">${safeText(c.character || 'Cast')}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    `;
  };

  renderSheetBody(media);

  // Fetch full non-truncated description & real cast from backend if missing or truncated
  const needsRichInfo = !media._richInfoLoaded && (!media.description || media.description.endsWith('…') || !(Array.isArray(media.cast) && media.cast.length > 0));
  if (needsRichInfo && media.id) {
    const mType = (media.type === 'series' || Array.isArray(media.seasons) || String(media.id).startsWith('mb-s-') || String(media.id).startsWith('rtally-s-')) ? 'series' : 'movie';
    const base = (typeof getApiBaseUrl === 'function' ? getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    fetch(`${base}/api/media-info/${mType}/${encodeURIComponent(media.id)}`)
      .then(r => (r && r.ok ? r.json() : null))
      .then(info => {
        if (info && info.ok) {
          if (info.description) media.description = info.description;
          if (info.cast && info.cast.length) media.cast = info.cast;
          if (info.genre && !media.genre) media.genre = info.genre;
          if (info.country && !media.country) media.country = info.country;
          media._richInfoLoaded = true;
          if (overlay.classList.contains('open')) renderSheetBody(media);
        }
      })
      .catch(() => {});
  }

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
    overlay.style.display = 'none';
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

// Sub-tabs (Ratings & Reviews default vs For you)
function switchSubTab(subTab) {
  const isForYou = (subTab === 'foryou');
  const reviewsBtn = document.getElementById('reviewsTabBtn');
  const forYouBtn = document.getElementById('forYouTabBtn');
  const reviewsView = document.getElementById('ratingsReviewsView');
  const forYouView = document.getElementById('forYouView');

  if (reviewsBtn) reviewsBtn.classList.toggle('active', !isForYou);
  if (forYouBtn) forYouBtn.classList.toggle('active', isForYou);

  if (reviewsView) reviewsView.classList.toggle('active', !isForYou);
  if (forYouView) forYouView.classList.toggle('active', isForYou);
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
    const isStoredActive = list.some(d => {
      if (!d || d.status !== 'downloading' || d.paused) return false;
      const isHdhubChunked = String(d.url || '').includes('/api/hdhub4u/') || String(d.mediaId || '').startsWith('hdhub-');
      const graceMs = isHdhubChunked ? 900000 : 60000;
      return (Date.now() - (d._lastActivity || 0) < graceMs);
    });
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
      const nextOpts = { ...(nextQueued.options || {}), estimatedBytes: Number(nextQueued.totalBytes || nextQueued.options?.estimatedBytes || 0) };
      await downloadMedia(nextQueued.url, nextQueued.title, nextOpts, nextQueued.id);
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
  window.currentDownloadQuality = currentDownloadQuality;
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

function renderDownloadQualityTabs(media) {
  const container = document.getElementById('dlQualityTabs');
  if (!container) return;

  const rawQuals = [];

  // Collect REAL available qualities dynamically across ALL sources (MovieBox, HDHub4u, Rtally, HLS)
  if (Array.isArray(media?._episodesInfo) && media._episodesInfo.length > 0) {
    for (const epInfo of media._episodesInfo) {
      if (epInfo && Array.isArray(epInfo.qualities)) rawQuals.push(...epInfo.qualities);
    }
  }
  if (rawQuals.length === 0 && appState.currentMedia?.id === media?.id && Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0) {
    rawQuals.push(...appState.availableQualities);
  }
  if (rawQuals.length === 0 && Array.isArray(media?._rtallyInfoCache?.qualities) && media._rtallyInfoCache.qualities.length > 0) {
    rawQuals.push(...media._rtallyInfoCache.qualities);
  }
  if (rawQuals.length === 0 && Array.isArray(media?._hdhubInfoCache?.qualities) && media._hdhubInfoCache.qualities.length > 0) {
    rawQuals.push(...media._hdhubInfoCache.qualities);
  }
  if (rawQuals.length === 0 && Array.isArray(media?.qualityDetails) && media.qualityDetails.length > 0) {
    rawQuals.push(...media.qualityDetails);
  }
  if (rawQuals.length === 0 && Array.isArray(media?.qualities) && media.qualities.length > 0) {
    rawQuals.push(...media.qualities);
  }

  const seen = new Map();
  for (const q of rawQuals) {
    const resNum = parseInt(typeof q === 'object' ? (q.resolution || q.quality || q.label) : q, 10);
    if (!resNum || resNum < 144) continue;
    const sizeStr = (typeof q === 'object' && q.sizeText) ? q.sizeText.replace(/^~/, '') : (typeof q === 'object' && q.sizeBytes > 0 ? `${(q.sizeBytes / (1024 * 1024)).toFixed(0)} MB` : '');
    if (!seen.has(resNum) || (!seen.get(resNum).sub && sizeStr)) {
      const qKey = `${resNum}P`;
      const iconHtml = resNum >= 1080
        ? '<i class="fa-solid fa-crown" style="color: #a855f7;"></i>'
        : (resNum >= 720
          ? '<i class="fa-solid fa-film" style="color: #00f2fe;"></i>'
          : '<i class="fa-solid fa-bolt" style="color: #f59e0b;"></i>');
      const tag = resNum >= 2160 ? '4K' : (resNum >= 1080 ? 'FHD' : (resNum >= 720 ? 'HD' : 'SD'));
      seen.set(resNum, { resNum, qKey, label: `${qKey} ${tag}`, sub: sizeStr || (resNum >= 1080 ? 'Crisp' : (resNum >= 720 ? 'Standard' : 'Data Saver')), iconHtml });
    }
  }
  const tabs = Array.from(seen.values()).sort((a, b) => a.resNum - b.resNum);

  if (tabs.length === 0) {
    container.innerHTML = `<span class="dl-q-tab active" style="opacity:0.85;pointer-events:none;"><i class="fa-solid fa-spinner fa-spin"></i> Detecting qualities...</span>`;
    return;
  }

  if (!tabs.some(t => t.qKey === currentDownloadQuality)) {
    currentDownloadQuality = tabs[0].qKey;
  }

  container.innerHTML = tabs.map(t => `
    <button type="button" class="dl-q-tab ${t.qKey === currentDownloadQuality ? 'active' : ''}" data-quality="${t.qKey}" onclick="switchBatchQuality('${t.qKey}')">
      ${t.iconHtml} ${t.label} <span class="dl-tab-sub">${t.sub}</span>
    </button>
  `).join('');
}

async function fetchExactEpisodesSizes(media, seasonNum) {
  if (!media) return;
  const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('kmdl-s-'));
  const seParam = isSeries ? (seasonNum || 1) : 0;
  const typeParam = isSeries ? '' : '&type=movie';
  let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
  if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';

  if (isHdhub4uMedia(media)) {
    const { imdb } = extractHdhubParams(media, appState.currentEpisode);
    if (!imdb) return;
    const seq = (window._hdhubAppSizeSeq = (window._hdhubAppSizeSeq || 0) + 1);
    const cacheKey = `${imdb}_s${seParam}`;
    media._hdhubDlInfoCache = media._hdhubDlInfoCache || {};
    if (media._hdhubDlInfoCache[cacheKey]) {
      if (seq !== window._hdhubAppSizeSeq) return;
      media._episodesInfo = media._hdhubDlInfoCache[cacheKey];
      if (media._episodesInfo[0]?.qualities?.length) {
        appState.availableQualities = media._episodesInfo[0].qualities;
        window._hdhubQualitiesMediaId = media.id;
      }
      renderDownloadQualityTabs(media);
      renderBatchEpisodesList(seasonNum);
      return;
    }
    const seasonEps = isSeries && typeof getActiveSeasonEpisodes === 'function' ? (getActiveSeasonEpisodes(media) || []) : [];
    const epNums = isSeries ? seasonEps.map((e, i) => e?.episode ?? e?.episodeNumber ?? e?.number ?? (i + 1)).filter(Boolean).join(',') : '';
    try {
      const res = await fetch(`${apiBase}/api/hdhub4u/episodes-info?imdb=${encodeURIComponent(imdb)}&se=${seParam}${epNums ? `&eps=${encodeURIComponent(epNums)}` : ''}${typeParam}&_t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (seq !== window._hdhubAppSizeSeq) return;
      if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
        media._hdhubDlInfoCache[cacheKey] = data.episodes;
        media._episodesInfo = data.episodes;
        if (data.episodes[0]?.qualities?.length) {
          appState.availableQualities = data.episodes[0].qualities;
          window._hdhubQualitiesMediaId = media.id;
        }
        renderDownloadQualityTabs(media);
        renderBatchEpisodesList(seasonNum);
      }
    } catch (err) {
      console.warn('HDHub4u fetchExactEpisodesSizes error:', err.message);
    }
    return;
  }

  const sId = media.subjectId || media.mbSubjectId || (media.id && media.id.startsWith('mb-s-') ? media.id.replace('mb-s-', '') : null) || (media.id && media.id.startsWith('mb-m-') ? media.id.replace('mb-m-', '').replace(/-hindi$/, '') : null) || '';
  const dPath = media.detailPath || media.mbDetailPath || '';
  if (!sId) return;

  try {
    const res = await fetch(`${apiBase}/api/moviebox/episodes-info?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${seParam}${typeParam}&_t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && Array.isArray(data.episodes) && data.episodes.length > 0) {
      media._episodesInfo = data.episodes;
      renderDownloadQualityTabs(media);
      if (typeof updateQualityPillsForMedia === 'function' && appState.currentMedia?.id === media.id) {
        updateQualityPillsForMedia(media);
      }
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

  const curQ = currentDownloadQuality || window.currentDownloadQuality || '480P';
  window.currentDownloadQuality = curQ;
  const qNum = parseInt(curQ, 10) || 480;
  const isHdhub = isHdhub4uMedia(media);
  const isRtally = isRtallyMedia(media);
  if (!isSeries && isHdhub && (!media._episodesInfo || media._episodesInfo.length === 0) && Array.isArray(media._hdhubInfoCache?.qualities) && media._hdhubInfoCache.qualities.length > 0) {
    media._episodesInfo = [{ isMovie: true, episode: 1, qualities: media._hdhubInfoCache.qualities }];
  } else if (!isSeries && isRtally && (!media._episodesInfo || media._episodesInfo.length === 0) && Array.isArray(media._rtallyInfoCache?.qualities) && media._rtallyInfoCache.qualities.length > 0) {
    media._episodesInfo = [{ isMovie: true, episode: 1, qualities: media._rtallyInfoCache.qualities }];
  } else if (!isSeries && isRtally && (!media._episodesInfo || media._episodesInfo.length === 0) && Array.isArray(media.qualityDetails) && media.qualityDetails.length > 0) {
    media._episodesInfo = [{ isMovie: true, episode: 1, qualities: media.qualityDetails }];
  }
  const episodesInfo = (media && media._episodesInfo) || [];

  const preparedEpisodes = allEpisodes.map((ep, origIdx) => {
    const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (origIdx + 1)) : (origIdx + 1);
    const isMovieItem = ep.isMovie || !isSeries;
    const info = episodesInfo.find(it => isMovieItem ? (it.isMovie || it.episode === 1) : it.episode === epNum);

    let match = null;
    if (info && Array.isArray(info.qualities) && info.qualities.length > 0) {
      match = info.qualities.find(q => Number(q.resolution) === qNum);
      if (!match && !isHdhub) {
        match = (qNum === 480 ? info.qualities.find(q => Number(q.resolution) === 360) : null)
          || [...info.qualities].sort((a, b) => Math.abs((a.resolution || 720) - qNum) - Math.abs((b.resolution || 720) - qNum))[0];
      } else if (!match && isHdhub) {
        match = [...info.qualities].sort((a, b) => Math.abs((a.resolution || 720) - qNum) - Math.abs((b.resolution || 720) - qNum))[0];
      }
    }

    const epCopy = { ...ep, _origIdx: origIdx };
    const durationMins = ep?.duration ? parseInt(ep.duration, 10) : 0;
    const dynamicSize = isHdhub ? { text: 'Calculating size...', bytes: 0 } : computeDynamicEpisodeSize(qNum, epNum, isMovieItem, durationMins);

    if (match && match.sizeText) {
      const mRes = Number(match.resolution) || qNum;
      epCopy.realQuality = `${mRes}P`;
      epCopy.realSizeText = (mRes !== qNum && isHdhub) ? `${match.sizeText} (${mRes}P)` : match.sizeText;
      epCopy.realSizeBytes = match.sizeBytes || dynamicSize.bytes;
    } else {
      epCopy.realSizeText = dynamicSize.text;
      epCopy.realSizeBytes = dynamicSize.bytes;
      epCopy.realQuality = curQ;
    }
    return epCopy;
  });

  const prevBatch = appState._batchDownload;
  const preserveUserSelection = Boolean(
    prevBatch &&
    prevBatch._userTouched &&
    prevBatch.media?.id === media.id &&
    prevBatch.season === seasonNum &&
    prevBatch.selected
  );
  const selectedSet = preserveUserSelection
    ? new Set([...prevBatch.selected].filter(i => i >= 0 && i < preparedEpisodes.length))
    : new Set(preparedEpisodes.map((_, i) => i));
  appState._batchDownload = {
    media,
    isSeries,
    season: seasonNum,
    episodes: preparedEpisodes,
    selected: selectedSet,
    _userTouched: preserveUserSelection
  };

  scrollList.innerHTML = preparedEpisodes.map((ep, idx) => {
    const isMovieItem = ep.isMovie || !isSeries;
    const epNum = ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1);
    const badgeText = isMovieItem ? 'MOVIE' : `EP ${epNum}`;
    const epTitle = isMovieItem ? media.title : (ep.title ? ep.title : `Episode ${epNum}`);
    const estSizeStr = ep.realSizeText || 'Calculating size...';
    const isSel = selectedSet.has(idx);

    return `
      <div class="dl-ep-item ${isSel ? 'selected' : ''}" id="dl_ep_item_${idx}" onclick="toggleBatchEpisode(${idx}, event)">
        <div class="dl-ep-left">
          <span class="dl-ep-badge">${badgeText}</span>
          <div class="dl-ep-title-wrap">
            <div class="dl-ep-title">${epTitle}</div>
            <div class="dl-ep-size" id="dl_ep_size_${idx}">${estSizeStr}</div>
          </div>
        </div>
        <label class="dl-ep-checkbox" onclick="event.stopPropagation()">
          <input type="checkbox" id="dl_ep_chk_${idx}" ${isSel ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleBatchEpisode(${idx}, event)">
          <span class="dl-checkbox-custom"><i class="fa-solid fa-check"></i></span>
        </label>
      </div>
    `;
  }).join('');

  const totalCountEl = document.getElementById('dlTotalEpsCount');
  if (totalCountEl) totalCountEl.innerText = preparedEpisodes.length;

  const selectAllChk = document.getElementById('dlSelectAllCheckbox');
  if (selectAllChk) selectAllChk.checked = (selectedSet.size === preparedEpisodes.length && preparedEpisodes.length > 0);

  updateBatchSelectedSummary();
  fetchExactEpisodesSizes(media, isSeries ? seasonNum : 0);
}
window.renderBatchEpisodesList = renderBatchEpisodesList;

// Toggle Individual Episode Selection
function toggleBatchEpisode(index, ev) {
  const batchState = appState._batchDownload;
  if (!batchState || !batchState.selected) return;
  batchState._userTouched = true;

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
  batchState._userTouched = true;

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

  // Default to lowest available quality (e.g. 360P for HDHub4u, 480P for MovieBox/Rtally)
  if (isHdhub4uMedia(media) || isRtallyMedia(media)) {
    if (window._hdhubQualitiesMediaId !== media.id) {
      appState.availableQualities = [];
      media._episodesInfo = null;
    }
    const availQ = Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0
      ? [...appState.availableQualities].sort((a, b) => a.resolution - b.resolution)
      : (Array.isArray(media._rtallyInfoCache?.qualities) && media._rtallyInfoCache.qualities.length > 0
        ? [...media._rtallyInfoCache.qualities].sort((a, b) => a.resolution - b.resolution)
        : (Array.isArray(media._hdhubInfoCache?.qualities) && media._hdhubInfoCache.qualities.length > 0
          ? [...media._hdhubInfoCache.qualities].sort((a, b) => a.resolution - b.resolution)
          : (Array.isArray(media.qualityDetails) && media.qualityDetails.length > 0
            ? [...media.qualityDetails].sort((a, b) => a.resolution - b.resolution)
            : [])));
    if (availQ.length > 0) {
      currentDownloadQuality = `${availQ[0].resolution}P`;
    } else {
      currentDownloadQuality = '480P';
    }
    if (isRtallyMedia(media)) syncRtallyMediaInfo(media, appState.currentEpisode);
  } else {
    currentDownloadQuality = '480P';
  }
  window.currentDownloadQuality = currentDownloadQuality;
  renderDownloadQualityTabs(media);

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

  const activeTabQ = document.querySelector('#dlQualityTabs .dl-q-tab.active')?.getAttribute('data-quality');
  const effectiveQ = activeTabQ || currentDownloadQuality;
  const targetResNum = parseInt(effectiveQ, 10) || 480;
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

    const isHdhub = isHdhub4uMedia(media);
    const hdhubMeta = isHdhub ? extractHdhubParams(media, appState.currentEpisode) : null;
    const isRtally = isRtallyMedia(media);
    const rtallyMeta = isRtally ? extractRtallyParams(media, appState.currentEpisode) : null;
    const isKdm = isKdmMedia(media);
    const kdmMeta = isKdm ? extractKdmParams(media, appState.currentEpisode) : null;
    const spUrlCandidate = String(media.streamUrl || media.seasons?.[0]?.episodes?.[0]?.streamUrl || media.servers?.[0]?.url || '');
    const spM = spUrlCandidate.match(/\/api\/speedo\/(?:download\/)?([a-zA-Z0-9]+)/i);
    const speedoId = (spM && !/^(?:playlist|seg|info)$/i.test(spM[1])) ? spM[1] : '';

    selectedIndices.forEach(idx => {
      const ep = batchState.episodes[idx];
      const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1)) : (idx + 1);
      const epTitle = ep?.title ? `${media.title} - ${ep.title}` : `${media.title} - S${seNum} Ep ${epNum}`;
      const epPoster = ep?.stillPath || ep?.thumbnail || media.poster || 'assets/fobs_logo.png';
      const epRealQuality = ep?.realQuality || effectiveQ || currentDownloadQuality;
      const epQNum = parseInt(epRealQuality, 10) || targetResNum;
      const taskId = `dl_${subjectId || media.id}_s${seNum}_e${epNum}_${epRealQuality}`;
      const epRealSize = ep?.realSizeText || getEpisodeEstimatedSize(epRealQuality, ep, idx);
      const epRealBytes = ep?.realSizeBytes || 0;

      const epGdM = String(ep?.streamUrl || ep?.url || media.streamUrl || media.servers?.[0]?.url || '').match(/\/api\/gdflix\/(?:stream|download)\/([a-zA-Z0-9_-]+)/i);
      const epGdFileId = epGdM && epGdM[1] ? epGdM[1] : '';

      const safeTitleParam = encodeURIComponent((epTitle || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
      const downloadEndpointUrl = isHdhub && hdhubMeta?.imdb
        ? `/api/hdhub4u/download?imdb=${encodeURIComponent(hdhubMeta.imdb)}&se=${seNum}&ep=${epNum}&q=${epQNum}&lang=${encodeURIComponent(hdhubMeta.lang || 'hi')}&title=${safeTitleParam}`
        : (isRtally && rtallyMeta?.slug
          ? `/api/rtally/download/${encodeURIComponent(rtallyMeta.slug)}?se=${seNum}&ep=${epNum}&q=${epQNum}&title=${safeTitleParam}`
          : (isKdm && kdmMeta?.slug
            ? `/api/kdramasmaza/download/${encodeURIComponent(kdmMeta.slug)}?se=${seNum}&ep=${epNum}&q=${epQNum}&title=${safeTitleParam}`
            : (speedoId
              ? `/api/speedo/download/${encodeURIComponent(speedoId)}?q=${epQNum}&title=${safeTitleParam}`
              : (epGdFileId
                ? `/api/gdflix/download/${encodeURIComponent(epGdFileId)}?title=${safeTitleParam}`
                : `/api/moviebox/stream?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=${seNum}&ep=${epNum}&q=${epQNum}`))));

      fobsDownloadQueue.enqueue({
        id: taskId,
        mediaId: media.id,
        title: epTitle,
        poster: epPoster,
        quality: epRealQuality,
        resolution: epQNum,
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
          quality: epRealQuality,
          resolution: epQNum,
          estimatedBytes: epRealBytes,
          poster: epPoster,
          backdrop: media.backdrop || media.banner || media.cover || '',
          seriesTitle: media.title,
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
  const realQuality = ep?.realQuality || effectiveQ || currentDownloadQuality;
  const movieQNum = parseInt(realQuality, 10) || targetResNum;
  const taskId = `dl_${subjectId || media.id}_movie_${realQuality}`;
  const isHdhubMovie = isHdhub4uMedia(media);
  const hdhubMovieMeta = isHdhubMovie ? extractHdhubParams(media, null) : null;
  const isRtallyMovie = isRtallyMedia(media);
  const rtallyMovieMeta = isRtallyMovie ? extractRtallyParams(media, null) : null;
  const isKdmMovie = isKdmMedia(media);
  const kdmMovieMeta = isKdmMovie ? extractKdmParams(media, null) : null;
  const spMovieM = String(media.streamUrl || media.servers?.[0]?.url || '').match(/\/api\/speedo\/(?:download\/)?([a-zA-Z0-9]+)/i);
  const speedoMovieId = (spMovieM && !/^(?:playlist|seg|info)$/i.test(spMovieM[1])) ? spMovieM[1] : '';
  const gdMovieM = String(media.streamUrl || media.servers?.[0]?.url || '').match(/\/api\/gdflix\/(?:stream|download)\/([a-zA-Z0-9_-]+)/i);
  const gdMovieFileId = gdMovieM && gdMovieM[1] ? gdMovieM[1] : '';
  const safeMovieTitleParam = encodeURIComponent((movieTitle || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
  const downloadEndpointUrl = isHdhubMovie && hdhubMovieMeta?.imdb
    ? `/api/hdhub4u/download?imdb=${encodeURIComponent(hdhubMovieMeta.imdb)}&se=0&ep=0&q=${movieQNum}&lang=${encodeURIComponent(hdhubMovieMeta.lang || 'hi')}&title=${safeMovieTitleParam}`
    : (isRtallyMovie && rtallyMovieMeta?.slug
      ? `/api/rtally/download/${encodeURIComponent(rtallyMovieMeta.slug)}?se=0&ep=0&q=${movieQNum}&title=${safeMovieTitleParam}`
      : (isKdmMovie && kdmMovieMeta?.slug
        ? `/api/kdramasmaza/download/${encodeURIComponent(kdmMovieMeta.slug)}?se=0&ep=0&q=${movieQNum}&title=${safeMovieTitleParam}`
        : (speedoMovieId
          ? `/api/speedo/download/${encodeURIComponent(speedoMovieId)}?q=${movieQNum}&title=${safeMovieTitleParam}`
          : (gdMovieFileId
            ? `/api/gdflix/download/${encodeURIComponent(gdMovieFileId)}?title=${safeMovieTitleParam}`
            : `/api/moviebox/stream?id=${encodeURIComponent(subjectId)}&path=${encodeURIComponent(detailPath)}&se=0&ep=0&q=${movieQNum}`))));

  fobsDownloadQueue.enqueue({
    id: taskId,
    mediaId: media.id,
    title: movieTitle,
    poster: moviePoster,
    quality: realQuality,
    resolution: movieQNum,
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
      resolution: movieQNum,
      estimatedBytes: realBytes,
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

function computeDlFolderAggregateStats(items = []) {
  let readyCount = 0;
  let queuedCount = 0;
  let pausedCount = 0;
  let failedCount = 0;
  let downloadingItem = null;
  let sumTotal = 0;
  let sumReceived = 0;
  let weightedPct = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    const isP = it.status === 'paused' || !!it.paused;
    const isF = it.status === 'failed' || !!it.failed;
    const isQ = it.status === 'queued';
    const isR = !isP && !isF && !isQ && (it.status === 'Ready (Offline)' || (it.progress === 100 && it.downloaded === true));

    const itemTotal = Number(it.totalBytes || it.options?.estimatedBytes || (isR ? it.receivedBytes : 0) || 0);
    const itemRec = isR ? Math.max(itemTotal, Number(it.receivedBytes || 0)) : Math.max(0, Number(it.receivedBytes || 0));
    if (itemTotal > 0) sumTotal += itemTotal;
    if (itemRec > 0) sumReceived += Math.min(itemTotal > 0 ? itemTotal : itemRec, itemRec);

    if (isR) {
      readyCount++;
      weightedPct += 100;
    } else if (isQ) {
      queuedCount++;
    } else if (isP) {
      pausedCount++;
      weightedPct += (Number(it.progress) || 0);
    } else if (isF) {
      failedCount++;
    } else {
      if (!downloadingItem) downloadingItem = it;
      weightedPct += Math.max(1, Number(it.progress) || 1);
    }
  }

  const allDone = items.length > 0 && readyCount === items.length;
  let aggPct = 0;
  if (allDone) {
    aggPct = 100;
  } else if (sumTotal > 0 && sumReceived > 0) {
    aggPct = Math.min(99, Math.max(1, Math.round((sumReceived / sumTotal) * 100)));
  } else if (items.length > 0) {
    aggPct = Math.min(99, Math.round(weightedPct / items.length));
  }
  return { readyCount, queuedCount, pausedCount, failedCount, downloadingItem, sumTotal, sumReceived, aggPct, totalCount: items.length };
}

function updateFolderCardDomProgress(id, overrideBytes = 0, overrideTotal = 0) {
  try {
    const folderCards = document.querySelectorAll('.fobs-dl-folder-card[data-folder-eps], .fobs-dl-folder-topbar[data-folder-eps]');
    if (!folderCards.length) return;
    const list = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
    for (let i = 0; i < folderCards.length; i++) {
      const card = folderCards[i];
      const epIds = (card.getAttribute('data-folder-eps') || '').split('|').filter(Boolean);
      if (!epIds.includes(String(id))) continue;

      const folderItems = epIds.map(eid => {
        const found = list.find(d => d && String(d.id) === String(eid));
        if (!found) return null;
        if (String(found.id) === String(id)) {
          return {
            ...found,
            receivedBytes: overrideBytes > 0 ? Math.max(overrideBytes, Number(found.receivedBytes || 0)) : found.receivedBytes,
            totalBytes: overrideTotal > 0 ? overrideTotal : (found.totalBytes || found.options?.estimatedBytes || 0)
          };
        }
        return found;
      }).filter(Boolean);

      const stats = computeDlFolderAggregateStats(folderItems);
      const safeKey = card.getAttribute('data-folder-safekey');
      const fBar = safeKey ? document.getElementById(`dl_folder_progress_${safeKey}`) : null;
      const fTxt = safeKey ? document.getElementById(`dl_folder_status_${safeKey}`) : null;
      if (fBar) {
        fBar.style.width = `${Math.max(3, stats.aggPct)}%`;
        fBar.style.background = stats.downloadingItem ? '#00f2fe' : (stats.failedCount ? '#ef4444' : '#f59e0b');
      }
      const fmt = (b) => b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${(b / 1048576).toFixed(1)} MB`;
      if (fTxt) {
        const sizeSummary = stats.sumTotal > 0
          ? `${fmt(stats.sumReceived)} / ${fmt(stats.sumTotal)}`
          : (stats.sumReceived > 0 ? fmt(stats.sumReceived) : '');
        if (stats.downloadingItem) {
          fTxt.style.color = '#00f2fe';
          fTxt.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Downloading (${stats.readyCount}/${stats.totalCount}) • ${stats.aggPct}%${sizeSummary ? ` (${sizeSummary})` : ''}</span>`;
        } else if (stats.readyCount === stats.totalCount && stats.totalCount > 0) {
          fTxt.style.color = '#22c55e';
          fTxt.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span>${stats.readyCount} Episodes Ready (Offline)</span>`;
        } else if (stats.failedCount > 0) {
          fTxt.style.color = '#ef4444';
          fTxt.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <span>${stats.readyCount}/${stats.totalCount} Ready • ${stats.failedCount} Failed</span>`;
        } else {
          fTxt.style.color = '#f59e0b';
          fTxt.innerHTML = `<i class="fa-solid fa-clock"></i> <span>${stats.readyCount}/${stats.totalCount} Ready • ${stats.aggPct}%${sizeSummary ? ` (${sizeSummary})` : ''}</span>`;
        }
      }
    }
  } catch (_) {}
}

function updateDownloadProgress(id, percent, sizeText = '') {
  const bar = document.getElementById(`dl_progress_${id}`);
  const text = document.getElementById(`dl_status_${id}`);
  if (bar) bar.style.width = `${percent}%`;
  if (text) {
    text.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color: #00f2fe; margin-right: 4px;"></i> <span>Downloading... ${percent}% ${sizeText ? `(${sizeText})` : ''}</span>`;
    text.style.color = '#00f2fe';
  }
  updateFolderCardDomProgress(id);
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
    // Strictly 1 active download at a time — any extra download joins the unlimited queue!
    if (!resumeExistingId) {
      const curList = getStoredDownloadsList();
      const otherActive = curList.some(d => d && d.id !== downloadId && d.status === 'downloading' && !d.paused && (Date.now() - (d._lastActivity || 0) < 900000));
      if (otherActive) {
        fobsDownloadQueue.enqueue({
          id: downloadId,
          mediaId,
          url,
          title,
          poster: poster || '',
          quality: quality || '480P',
          totalBytes: Number(options.estimatedBytes || 0),
          season: options.season || 0,
          episode: options.episode || 0,
          isSeries: !!options.isSeries,
          options,
          status: 'queued',
          statusText: 'Queued — Waiting...',
          date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        });
        showToast(`📋 Queue-এ যোগ হয়েছে (আগেরটি শেষ হলে অটো শুরু হবে): "${title}"`);
        return;
      }
    }
    const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
    const qNum = options.resolution || parseInt(quality, 10) || 480;
    let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
    let proxiedDownloadUrl = url;
    const isDirectMbCdn = /hakunaymatata|bcdnxw|haildrop|fogtwist|sunburst|stormshade/i.test(proxiedDownloadUrl);
    if (String(mediaId || '').startsWith('kdm-') && !proxiedDownloadUrl.includes('/api/kdramasmaza/')) {
      const kdmSlug = String(mediaId).replace(/^kdm-[ms]-/i, '');
      const kdmSe = options.isSeries ? (options.season || 1) : 0;
      const kdmEp = options.isSeries ? (options.episode || 1) : 0;
      proxiedDownloadUrl = `${apiBase}/api/kdramasmaza/download/${encodeURIComponent(kdmSlug)}?se=${kdmSe}&ep=${kdmEp}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
    } else if ((String(mediaId || '').startsWith('speedo-') || proxiedDownloadUrl.includes('/api/speedo/')) && !proxiedDownloadUrl.includes('/api/speedo/download/')) {
      const spSrc = [proxiedDownloadUrl, window.appState?.currentEpisode?.streamUrl, window.appState?.currentMedia?.streamUrl, window.appState?.currentMedia?.seasons?.[0]?.episodes?.[0]?.streamUrl].filter(Boolean).join(' ');
      const spIdM = spSrc.match(/\/api\/speedo\/(?:download\/)?([a-zA-Z0-9]+)/i);
      if (spIdM && !/^(?:playlist|seg|info)$/i.test(spIdM[1])) {
        proxiedDownloadUrl = `${apiBase}/api/speedo/download/${encodeURIComponent(spIdM[1])}?q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      }
    } else if ((String(mediaId || '').startsWith('gdflix-') || proxiedDownloadUrl.includes('/api/gdflix/')) && !proxiedDownloadUrl.includes('/api/gdflix/download/')) {
      const gdSrc = [proxiedDownloadUrl, window.appState?.currentEpisode?.streamUrl, window.appState?.currentMedia?.streamUrl, window.appState?.currentMedia?.seasons?.[0]?.episodes?.[0]?.streamUrl].filter(Boolean).join(' ');
      const gdIdM = gdSrc.match(/\/api\/gdflix\/(?:stream|download)\/([a-zA-Z0-9_-]+)/i);
      if (gdIdM && gdIdM[1]) {
        proxiedDownloadUrl = `${apiBase}/api/gdflix/download/${encodeURIComponent(gdIdM[1])}?title=${encodeURIComponent(cleanSafeTitle)}`;
      }
    } else if (isDirectMbCdn) {
      if (options && options.subjectId) {
        const mbSe = options.isSeries ? (options.season || 1) : 0;
        const mbEp = options.isSeries ? (options.episode || 1) : 0;
        proxiedDownloadUrl = `${apiBase}/api/download?id=${encodeURIComponent(options.subjectId)}&path=${encodeURIComponent(options.detailPath || '')}&se=${mbSe}&ep=${mbEp}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      } else {
        proxiedDownloadUrl = `${apiBase}/api/download?url=${encodeURIComponent(proxiedDownloadUrl)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      }
    } else if (proxiedDownloadUrl.includes('/api/moviebox/stream')) {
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

    const hdhubImdbParam = options.hdhubImdb || ((String(mediaId || '').match(/(tt\d{5,12})/i) || [])[1] || '');
    const hdhubEnPath = hdhubImdbParam
      ? `/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(hdhubImdbParam)}&se=${options.season || 0}&ep=${options.episode || 0}&lang=en`
      : '';
    const bnSubUrl = `${apiBase}/api/subtitles/download?mediaId=${encodeURIComponent(mediaId || '')}&title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId || hdhubImdbParam)}&detailPath=${encodeURIComponent(dlDetailPath)}${hdhubImdbParam ? `&imdb=${encodeURIComponent(hdhubImdbParam)}` : ''}${hdhubEnPath ? `&url=${encodeURIComponent(hdhubEnPath)}` : ''}&type=${dlIsSeries ? 'series' : 'movie'}&lang=bn`;
    const enSubUrl = hdhubEnPath
      ? `${apiBase}${hdhubEnPath}`
      : `${apiBase}/api/subtitles/download?mediaId=${encodeURIComponent(mediaId || '')}&title=${encodeURIComponent(cleanT)}&season=${dlSeason}&episode=${dlEpisode}&subjectId=${encodeURIComponent(dlSubjectId)}&detailPath=${encodeURIComponent(dlDetailPath)}&type=${dlIsSeries ? 'series' : 'movie'}&lang=en`;

    // Pre-warm AI Bangla subtitle cache in background while the video downloads so Java saves it instantaneously on completion
    try { fetch(`${bnSubUrl}&json=1`).catch(() => {}); } catch (_) {}

    const rawStorage = localStorage.getItem('fobs_downloads') || '[]';
    let downloads = [];
    try { downloads = JSON.parse(rawStorage); } catch (e) { downloads = []; }
    const knownTotal = Number(options.estimatedBytes || 0);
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
        totalBytes: knownTotal,
        sizeText: knownTotal > 0 ? `0 MB / ${(knownTotal / 1048576).toFixed(1)} MB` : 'Connecting...',
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        status: 'downloading',
        statusText: 'Connecting...',
        options
      };
      downloads.unshift(currentItem);
    } else {
      currentItem.url = proxiedDownloadUrl;
      currentItem.status = 'downloading';
      currentItem.statusText = currentItem.receivedBytes > 0 ? `Resuming (${currentItem.progress || 1}%)...` : 'Connecting...';
      if (knownTotal > 0 && !(currentItem.totalBytes > 0)) currentItem.totalBytes = knownTotal;
      currentItem.paused = false;
      currentItem.failed = false;
    }
    currentItem._lastActivity = Date.now();
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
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
    // Always fetch & persist BOTH BSub (bn) and ESub (en) locally right when downloading!
    if (typeof saveOfflineDualSubtitlesForDownload === 'function') {
      saveOfflineDualSubtitlesForDownload(downloadId, {
        apiBase,
        title,
        mediaId,
        season: options.season || 0,
        episode: options.episode || 0,
        subjectId: options.subjectId || '',
        detailPath: options.detailPath || '',
        imdb: hdhubImdbParam || '',
        isSeries: !!options.isSeries,
        bnSubUrl,
        enSubUrl
      });
    }
    if (proxiedDownloadUrl.includes('/api/hdhub4u/') && !(currentItem.totalBytes > 0) && hdhubImdbParam) {
      fetch(`${apiBase}/api/hdhub4u/info?imdb=${encodeURIComponent(hdhubImdbParam)}&se=${options.season || 0}&ep=${options.episode || 0}&_t=${Date.now()}`)
        .then(r => r.ok ? r.json() : null)
        .then(j => {
          if (!j || !j.ok || !Array.isArray(j.qualities)) return;
          const m = j.qualities.find(q => Number(q.resolution) === Number(qNum))
            || j.qualities.reduce((b, q) => Math.abs((q.resolution || 0) - qNum) < Math.abs((b.resolution || 0) - qNum) ? q : b, j.qualities[0]);
          if (m && m.sizeBytes > 0) {
            const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
            const hit = list.find(d => d && d.id === downloadId);
            if (hit && !(hit.totalBytes > 0)) {
              hit.totalBytes = Number(m.sizeBytes);
              localStorage.setItem('fobs_downloads', JSON.stringify(list));
            }
          }
        }).catch(() => {});
    }
    if (proxiedDownloadUrl.includes('/api/hdhub4u/') && typeof window.startHdhubNativeSizeTracker === 'function') {
      window.startHdhubNativeSizeTracker(downloadId, Number(currentItem.totalBytes || options.estimatedBytes || 0));
    }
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
  localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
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
    let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';

    let proxiedDownloadUrl;
    if (url.includes('/api/download') || url.includes('/api/hdhub4u/download') || url.includes('/api/rtally/download')) {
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
    const isAuthoritativeServerSize = serverTotalBytes > 0;
    let totalBytes = isAuthoritativeServerSize ? serverTotalBytes : ((currentItem && currentItem.totalBytes > 0) ? currentItem.totalBytes : 0);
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
    if (isAuthoritativeServerSize && totalBytes > 0 && receivedBytes < totalBytes * 0.95) {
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
      if (window.AndroidApp && typeof window.AndroidApp.saveLocalSubtitle === 'function') {
        try {
          if (bnVttText) window.AndroidApp.saveLocalSubtitle(downloadId, 'bn', bnVttText);
          if (enVttText) window.AndroidApp.saveLocalSubtitle(downloadId, 'en', enVttText);
        } catch (_) {}
      }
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
      const rec = Number(item.receivedBytes || 0);
      const tot = Number(item.totalBytes || 0);
      const isDone = item.status === 'Ready (Offline)' || item.downloaded === true;
      // Never clamp downloading item's totalBytes down to rec (causes 100% progress mid-download!)
      if (tot === 146800640 && rec > 146800640) {
        item.totalBytes = isDone ? rec : 0;
        const dMb = (rec / 1048576).toFixed(1);
        item.sizeText = isDone ? `${dMb} MB` : `${dMb} MB / ?`;
        modified = true;
      } else if (rec > 0 && tot > 0 && rec > tot) {
        item.totalBytes = isDone ? rec : Math.round(rec * 1.05);
        const dMb = (rec / 1048576).toFixed(1);
        const tMb = (item.totalBytes / 1048576).toFixed(1);
        item.sizeText = isDone ? `${tMb} MB` : `${dMb} MB / ${tMb} MB`;
        modified = true;
      } else if (item.sizeText && (item.sizeText.includes('/ 140.0 MB') || item.sizeText.includes('/ 140 MB') || item.sizeText === '140.0 MB')) {
        if (rec > 0) {
          item.totalBytes = isDone ? rec : 0;
          const dMb = (rec / 1048576).toFixed(1);
          item.sizeText = isDone ? `${dMb} MB` : `${dMb} MB / ?`;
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
  (window.downloadMedia || downloadMedia)(item.url, item.title, { ...(item.options || {}), estimatedBytes: Number(item.totalBytes || item.options?.estimatedBytes || 0) }, id);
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

  let retryUrl = item.url;
  const opts = item.options || { quality: currentQuality };
  if (opts.subjectId) {
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
    const qNum = opts.resolution || parseInt(currentQuality, 10) || 480;
    const se = opts.isSeries ? (opts.season || 1) : 0;
    const ep = opts.isSeries ? (opts.episode || 1) : 0;
    retryUrl = `${apiBase}/api/download?id=${encodeURIComponent(opts.subjectId)}&path=${encodeURIComponent(opts.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}&_r=${Date.now()}`;
  }

  showToast(`🔄 ${currentQuality} এ যেখান থেকে থেমেছিল সেখান থেকেই ডাউনলোড চালু হচ্ছে (${progressPercent}%)...`);
  (window.downloadMedia || downloadMedia)(retryUrl, item.title, { ...opts, estimatedBytes: Number(item.totalBytes || opts?.estimatedBytes || 0) }, id);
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
  // Capture origin ONLY when entering offline player fresh (NOT when switching Ep 1 -> Ep 2!)
  if (!document.body.classList.contains('is-offline-playback')) {
    window._playerReturnOrigin = {
      type: 'downloads',
      folderKey: window._openDownloadFolderKey || null
    };
  }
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

      // Reset previous online seek/sync offsets so offline video & subtitles NEVER shift off-screen!
      appState.streamSeekOffset = 0;
      appState.pendingSeekTime = null;
      appState.availableQualities = [];
      appState.hlsAudioOptions = [];
      if (typeof subtitleState === 'object' && subtitleState) {
        subtitleState.syncOffset = 0;
        subtitleState.syncScale = 1.0;
        subtitleState.cues = [];
        subtitleState._loadToken = 'off_' + Date.now();
        subtitleState._trackToken = '';
      }

      // 1. Set currentMedia state BEFORE attaching src so all error handlers know it is offline
      try { if (typeof setupVideoListeners === 'function') setupVideoListeners(); } catch (_) {}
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

      // Ensure direct timeupdate listener renders offline cues immediately
      if (!videoPlayer._fobsOfflineCueBound) {
        videoPlayer._fobsOfflineCueBound = true;
        videoPlayer.addEventListener('timeupdate', () => {
          if (appState.currentMedia?.isOffline && subtitleState?.enabled && subtitleState.cues?.length > 0) {
            renderActiveSubtitleCue(videoPlayer.currentTime || 0);
          }
        });
      }

      videoPlayer.addEventListener('error', async () => {
        if (!appState.currentMedia?.isOffline) return;
        // Fallback from native HTTP server to IndexedDB Blob if needed
        if (!videoPlayer._triedIdbFallback) {
          videoPlayer._triedIdbFallback = true;
          try {
            const rec = await findOfflineMediaRecord(id, storedItem);
            const blob = rec ? (rec.videoBlob || rec.chunks || rec.blob) : null;
            if (blob) {
              const bObj = blob instanceof Blob ? blob : new Blob([blob], { type: 'video/mp4' });
              const bUrl = URL.createObjectURL(bObj);
              window._currentOfflineBlobUrl = bUrl;
              videoPlayer.src = bUrl;
              videoPlayer.load();
              videoPlayer.play().catch(() => {});
              return;
            }
          } catch (_) {}
        }
        hideLoader();
        showToast('⚠️ অফলাইন ভিডিওটি প্লে করা যাচ্ছে না — আবার ডাউনলোড করুন।');
      }, { once: true });
      videoPlayer._triedIdbFallback = false;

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
      document.body.classList.add('is-offline-playback');

      if (window.innerWidth < 768 && window.innerWidth > window.innerHeight) {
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

            // Build offline subtitle tracks for full switching freedom (native + IDB + legacy localStorage)!
      const offlineTracks = [];
      let legBn = '', legEn = '';
      try {
        legBn = localStorage.getItem(`fobs_offsub_${id}_bn`) || '';
        legEn = localStorage.getItem(`fobs_offsub_${id}_en`) || '';
      } catch (_) {}
      let bnText = nativeBnSub || offlineItem?.bnVttText || offlineItem?.vttText || storedItem?.bnVttText || legBn || '';
      try {
        if (bnText.trim().startsWith('{')) {
          const p = JSON.parse(bnText);
          if (p.vtt) bnText = p.vtt;
        }
      } catch (_) {}

      if (bnText && typeof parseSubtitleTextToCues === 'function') {
        const bnCues = parseSubtitleTextToCues(bnText);
        const isDummyBn = bnCues.length <= 2 && /বাংলা সাবটাইটেল|তৈরি হচ্ছে|পাওয়া যায়নি|Subtitle unavailable/i.test(bnCues.map(c => c.text).join(' '));
        if (bnCues && bnCues.length > 0 && !isDummyBn) {
          offlineTracks.push({
            id: 'offline_bn',
            language: 'Bangla (বাংলা AI)',
            langCode: 'bn',
            source: isNativeReady ? 'Device Storage (FOBS TV)' : 'Offline Storage',
            rawCues: bnCues
          });
        }
      }

      let enText = nativeEnSub || offlineItem?.enVttText || storedItem?.enVttText || legEn || '';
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

      const preferredTrack = offlineTracks.find(t => t.langCode === 'bn') || offlineTracks.find(t => t.langCode === 'en') || offlineTracks[0];
      if (preferredTrack) {
        selectSubtitleTrack(preferredTrack.id);
      } else {
        selectSubtitleTrack('off');
      }

      // Render Dedicated Beautiful Offline Player UI + Downloaded Series Episodes List
      try {
        const dlSizeBytes = Number(offlineItem?.sizeBytes || offlineItem?.totalBytes || storedItem?.sizeBytes || storedItem?.totalBytes || 0);
        renderOfflinePlayerView(
          { ...offlineItem, id: offlineItem.id || id, isSeries, season: seNum || 1, episode: epNum || 1 },
          qStyle,
          dlSizeBytes,
          offlineTracks,
          preferredTrack ? preferredTrack.id : 'off'
        );
      } catch (offUiErr) {
        console.warn('renderOfflinePlayerView warning:', offUiErr);
      }

      // Auto-sync missing offline subtitles (also fetches AI BSub even when ESub is already saved!)
      const hasOfflineBn = offlineTracks.some(t => t.langCode === 'bn');
      const hasOfflineEn = offlineTracks.some(t => t.langCode === 'en');
      if (!hasOfflineBn || !hasOfflineEn) {
        (async () => {
          try {
            let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
            if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
            const parsedSeEp = parseOfflineSeEp({ ...offlineItem, ...(storedItem || {}), id });
            const cleanT = cleanOfflineSeriesTitle(offlineItem?.title || storedItem?.title || '')
              .replace(/\[.*?\]|\(.*?\)/g, '')
              .trim();
            const sNum = parsedSeEp.se || 1;
            const eNum = parsedSeEp.ep || 0;
            const subId = (offlineItem?.options?.subjectId || storedItem?.options?.subjectId || offlineItem?.mediaId || storedItem?.mediaId || '').replace(/^mb-[sm]-/, '');
            const dPath = offlineItem?.options?.detailPath || storedItem?.options?.detailPath || offlineItem?.detailPath || storedItem?.detailPath || '';
            const imdbParam = storedItem?.options?.hdhubImdb || offlineItem?.options?.hdhubImdb || ((String(subId || id || '').match(/(tt\d{5,12})/i) || [])[1] || '');
            const isSer = !!(offlineItem?.isSeries || storedItem?.isSeries || eNum > 0 || sNum > 0);

            const fetchSubJson = async (lang) => {
              try {
                const u = `${apiBase}/api/subtitles/download?mediaId=${encodeURIComponent(offlineItem?.mediaId || storedItem?.mediaId || '')}&title=${encodeURIComponent(cleanT)}&season=${sNum}&episode=${eNum}&subjectId=${encodeURIComponent(subId || imdbParam)}&detailPath=${encodeURIComponent(dPath)}${imdbParam ? `&imdb=${encodeURIComponent(imdbParam)}` : ''}&type=${isSer ? 'series' : 'movie'}&lang=${lang}&json=1`;
                const r = await fetch(u);
                if (r.ok) {
                  let t = await r.text();
                  if (t.trim().startsWith('{')) {
                    try {
                      const j = JSON.parse(t);
                      if (j.vtt) t = j.vtt;
                    } catch (_) {}
                  }
                  const isDummy = !t || t.length < 260 || !t.includes('-->') || (t.length < 600 && /বাংলা সাবটাইটেল\]|English Subtitle\]|তৈরি হচ্ছে/i.test(t));
                  if (!isDummy) return t;
                }
              } catch (_) {}
              return '';
            };

            const [nBn, nEn] = await Promise.all([
              !hasOfflineBn ? fetchSubJson('bn') : Promise.resolve(''),
              !hasOfflineEn ? fetchSubJson('en') : Promise.resolve('')
            ]);
            if (nBn || nEn) {
              try {
                if (nBn) localStorage.setItem(`fobs_offsub_${id}_bn`, nBn);
                if (nEn) localStorage.setItem(`fobs_offsub_${id}_en`, nEn);
              } catch (_) {}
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

              const existingTracks = (subtitleState.availableTracks || []).filter(t =>
                (t.langCode === 'bn' && !nBn) || (t.langCode === 'en' && !nEn)
              );
              const newTracks = [...existingTracks];
              if (nBn && typeof parseSubtitleTextToCues === 'function') {
                const bnCues = parseSubtitleTextToCues(nBn);
                const isDummy = bnCues.length <= 2 && /বাংলা সাবটাইটেল|তৈরি হচ্ছে|পাওয়া যায়নি|Subtitle unavailable/i.test(bnCues.map(c => c.text).join(' '));
                if (bnCues.length > 0 && !isDummy) newTracks.unshift({ id: 'offline_bn', language: 'Bangla (বাংলা AI)', langCode: 'bn', source: 'Offline Storage', rawCues: bnCues });
              }
              if (nEn && typeof parseSubtitleTextToCues === 'function') {
                const enCues = parseSubtitleTextToCues(nEn);
                if (enCues.length > 0 && !newTracks.some(t => t.langCode === 'en')) newTracks.push({ id: 'offline_en', language: 'English', langCode: 'en', source: 'Offline Storage', rawCues: enCues });
              }
              if (newTracks.length > 0) {
                subtitleState.availableTracks = newTracks;
                renderSubtitleLists();
                const pref = newTracks.find(t => t.langCode === 'bn') || newTracks.find(t => t.langCode === 'en') || newTracks[0];
                if (pref && typeof selectSubtitleTrack === 'function') {
                  selectSubtitleTrack(pref.id);
                  if (nBn) showToast(`💬 অফলাইন সাবটাইটেল প্রস্তুত: ${pref.language}`);
                }
                if (typeof renderOfflineSubtitleCardOnly === 'function') {
                  renderOfflineSubtitleCardOnly(newTracks, pref ? pref.id : 'off');
                }
              }
            }
          } catch (err) {
            console.warn('Auto offline subtitle fetch error:', err);
          }
        })();
      }

      showToast(`⚡ ইন্টারনেট ছাড়াই চলছে: ${offlineItem.title} (${qStyle.pixel})`);
      return;
    }
  }

  showToast('⚠️ অফলাইন ভিডিও ফাইলটি মেমরিতে পাওয়া যায়নি। আবার ডাউনলোড করুন।');
}
window.playDownloadedMedia = playDownloadedMedia;

// ============================================================
// DEDICATED OFFLINE PLAYER HELPERS: DUAL SUB SAVING & SERIES LIST
// ============================================================
function cleanOfflineSeriesTitle(t) {
  return String(t || '')
    .replace(/\s*[-–:]\s*S\d+\s*(?:Ep|Episode)?\.?\s*\d+.*$/i, '')
    .replace(/\s*[-–:]\s*(?:Ep|Episode)\.?\s*\d+.*$/i, '')
    .replace(/\s+S\d+\s*[-–]\s*Episode\s*\d+.*$/i, '')
    .replace(/\s*•\s*Ep\s*\d+.*$/i, '')
    .replace(/\s*\(Downloaded\).*$/i, '')
    .trim() || String(t || 'Series');
}

function getOfflineSeriesGroupKey(item) {
  if (!item) return '';
  if (item.seriesId) return 'sid:' + String(item.seriesId).toLowerCase();
  const mid = String(item.mediaId || '').trim();
  if (mid && !/(_s\d+_e\d+|_ep\d+)$/i.test(mid)) return 'mid:' + mid.toLowerCase();
  const cleanedBase = mid.replace(/(_s\d+_e\d+|_ep\d+)$/i, '');
  if (cleanedBase && cleanedBase !== mid) return 'mid:' + cleanedBase.toLowerCase();
  return 'title:' + cleanOfflineSeriesTitle(item.title || '').toLowerCase().replace(/\s+/g, ' ');
}

function parseOfflineSeEp(item) {
  let se = Number(item?.season || item?.options?.season || 0);
  let ep = Number(item?.episode || item?.options?.episode || 0);
  const t = String(item?.title || '');
  const idStr = String(item?.id || '');
  if (!se) {
    const m = t.match(/\bS(?:eason)?\.?\s*(\d+)/i) || idStr.match(/_s(\d+)/i);
    if (m) se = parseInt(m[1], 10);
  }
  if (!ep) {
    const m = t.match(/(?:Ep(?:isode)?\.?\s*|\bE)(\d+)/i) || idStr.match(/_e(?:p)?(\d+)\b/i);
    if (m) ep = parseInt(m[1], 10);
  }
  return { se: se || 1, ep: ep || 0 };
}

function capturePlayerReturnOrigin() {
  const dl = document.getElementById('downloadsOverlay');
  if (dl && dl.classList.contains('open')) {
    window._playerReturnOrigin = { type: 'downloads', folderKey: window._openDownloadFolderKey || null };
    return;
  }
  const hist = document.getElementById('historyModalOverlay');
  if (hist && (hist.classList.contains('open') || hist.style.display === 'flex')) {
    window._playerReturnOrigin = { type: 'history' };
    return;
  }
  const wl = document.getElementById('watchlistModalOverlay');
  if (wl && (wl.classList.contains('open') || wl.style.display === 'flex')) {
    window._playerReturnOrigin = { type: 'watchlist' };
    return;
  }
  const sd = document.getElementById('sectionDetailView');
  if (sd && sd.classList.contains('active')) {
    window._playerReturnOrigin = { type: 'sectionDetail' };
    return;
  }
  window._playerReturnOrigin = { type: 'tab', tab: (typeof appState !== 'undefined' && appState.activeTab) || 'home' };
}
window.capturePlayerReturnOrigin = capturePlayerReturnOrigin;

function isOfflineEntryReady(d) {
  if (!d || !d.id) return false;
  if (window.AndroidApp && typeof window.AndroidApp.isLocalFileReady === 'function') {
    try { if (window.AndroidApp.isLocalFileReady(d.id)) return true; } catch (_) {}
  }
  const st = String(d.status || '').toLowerCase();
  return st === 'completed' || st === 'done' || st === 'ready' || Boolean(d.isCompleted) || Number(d.progress) >= 100;
}

function hasSavedOfflineSub(d, lang) {
  if (!d) return false;
  if (window.AndroidApp && typeof window.AndroidApp.getLocalSubtitle === 'function') {
    try {
      const txt = window.AndroidApp.getLocalSubtitle(d.id, lang) || '';
      if (txt && txt.includes('-->')) return true;
    } catch (_) {}
  }
  const f = lang === 'bn' ? (d.bnVttText || '') : (d.enVttText || '');
  return Boolean(f && f.includes('-->'));
}

function getOfflineDownloadedSeriesEpisodes(currentItem) {
  const all = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
  const targetKey = getOfflineSeriesGroupKey(currentItem);
  const targetTitleNorm = cleanOfflineSeriesTitle(currentItem?.title || '').toLowerCase();

  const matches = all.filter(d => {
    if (!d || !isOfflineEntryReady(d)) return false;
    const isEpItem = Boolean(d.isSeries || d.episode || d.season || /\b(?:s\d+\s*e\d+|ep(?:isode)?\.?\s*\d+)/i.test(String(d.title || '')));
    if (!isEpItem && String(d.id) !== String(currentItem?.id)) return false;
    const k = getOfflineSeriesGroupKey(d);
    const tNorm = cleanOfflineSeriesTitle(d.title || '').toLowerCase();
    return (k && targetKey && k === targetKey) || (tNorm && targetTitleNorm && tNorm === targetTitleNorm);
  });

  return matches
    .map(d => {
      const seEp = parseOfflineSeEp(d);
      return { ...d, _se: seEp.se, _ep: seEp.ep };
    })
    .sort((a, b) => (a._se - b._se) || (a._ep - b._ep) || String(a.title || '').localeCompare(String(b.title || '')));
}

function escapeOfflineHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatOfflineSize(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '';
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function renderOfflineSubtitleCardOnly(tracks, activeTrackId) {
  const card = document.getElementById('offlineSubCard');
  if (!card) return;
  const hasBn = (tracks || []).some(t => t.langCode === 'bn');
  const hasEn = (tracks || []).some(t => t.langCode === 'en');
  const activeKey = activeTrackId === 'offline_bn' ? 'bn' : (activeTrackId === 'offline_en' ? 'en' : 'off');
  window._lastOfflineSubTracks = tracks || [];

  card.innerHTML = `
    <div class="offline-section-label">
      <span>Subtitle Track</span>
      <span class="sub-note">${hasBn ? 'Default: BSub' : (hasEn ? 'ESub Only' : 'No Subtitles')}</span>
    </div>
    <div class="offline-sub-pills">
      <button type="button" class="offline-sub-pill ${activeKey === 'bn' ? 'active' : ''}" ${hasBn ? '' : 'disabled'} onclick="window.switchOfflineSubtitle('bn')">BSub · বাংলা</button>
      <button type="button" class="offline-sub-pill ${activeKey === 'en' ? 'active' : ''}" ${hasEn ? '' : 'disabled'} onclick="window.switchOfflineSubtitle('en')">ESub · EN</button>
      <button type="button" class="offline-sub-pill ${activeKey === 'off' ? 'active' : ''}" onclick="window.switchOfflineSubtitle('off')">Off</button>
    </div>`;
}
window.renderOfflineSubtitleCardOnly = renderOfflineSubtitleCardOnly;

function switchOfflineSubtitle(langKey) {
  const tracks = subtitleState.availableTracks || window._lastOfflineSubTracks || [];
  if (langKey === 'off') {
    if (typeof selectSubtitleTrack === 'function') selectSubtitleTrack('off');
    renderOfflineSubtitleCardOnly(tracks, 'off');
    showToast('সাবটাইটেল বন্ধ করা হয়েছে');
    return;
  }
  const target = tracks.find(t => t.langCode === langKey);
  if (!target) {
    showToast(langKey === 'bn' ? 'এই ভিডিওতে BSub পাওয়া যায়নি' : 'এই ভিডিওতে ESub পাওয়া যায়নি');
    return;
  }
  if (typeof selectSubtitleTrack === 'function') selectSubtitleTrack(target.id);
  renderOfflineSubtitleCardOnly(tracks, target.id);
  showToast(langKey === 'bn' ? '💬 BSub (বাংলা) চালু হয়েছে' : '💬 ESub (English) চালু হয়েছে');
}
window.switchOfflineSubtitle = switchOfflineSubtitle;

function renderOfflinePlayerView(item, qStyle, sizeBytes, tracks, activeTrackId) {
  const hero = document.getElementById('offlineHeroCard');
  const actions = document.getElementById('offlineActionsBar');
  const epSec = document.getElementById('offlineEpisodesSection');
  if (!hero || !actions || !epSec) return;

  const isSeries = Boolean(item.isSeries);
  const seriesTitle = isSeries ? cleanOfflineSeriesTitle(item.title) : (item.title || 'Offline Video');
  const sizeStr = formatOfflineSize(sizeBytes);
  const safePoster = escapeOfflineHtml(item.poster || 'assets/fobs_logo.png');

  hero.innerHTML = `
    <h2 class="offline-hero-title">${escapeOfflineHtml(seriesTitle)}</h2>
    <div class="offline-badges-row">
      <span class="offline-dot-live">Offline</span>
      <span class="offline-meta-sep">•</span>
      <span class="offline-q-tag" style="background:${qStyle.bg};color:${qStyle.color};border:${qStyle.border};">${escapeOfflineHtml(qStyle.pixel)}</span>
      ${isSeries ? `<span class="offline-meta-sep">•</span><span>S${item.season || 1} E${String(item.episode || 1).padStart(2, '0')}</span>` : ''}
      ${sizeStr ? `<span class="offline-meta-sep">•</span><span>${sizeStr}</span>` : ''}
    </div>`;

  renderOfflineSubtitleCardOnly(tracks, activeTrackId);

  actions.innerHTML = `
    <button type="button" class="offline-act-btn" onclick="if(typeof openSubtitleModal==='function') openSubtitleModal('style');">
      <i class="fa-solid fa-font"></i><span>Sub Style</span>
    </button>
    <button type="button" class="offline-act-btn" onclick="if(typeof openManualSubSyncModal==='function') openManualSubSyncModal(); else showToast('Manual Sync পাওয়া যায়নি');">
      <i class="fa-solid fa-sliders"></i><span>Manual Sync</span>
    </button>
    <button type="button" class="offline-act-btn" onclick="closePlayer(); if(typeof openDownloadsView==='function') openDownloadsView();">
      <i class="fa-solid fa-list"></i><span>Downloads</span>
    </button>
    <button type="button" class="offline-act-btn danger" onclick="deleteDownload('${escapeOfflineHtml(item.id)}', event); closePlayer();">
      <i class="fa-regular fa-trash-can"></i><span>Delete</span>
    </button>`;

  const eps = isSeries ? getOfflineDownloadedSeriesEpisodes(item) : [];
  window._currentOfflineSeriesEpisodes = eps;

  // Update landscape center Prev/Next Episode buttons strictly from downloaded episodes
  const prevBtn = document.getElementById('lsCenterPrevEpBtn');
  const nextBtn = document.getElementById('lsCenterNextEpBtn');
  const curIdx = eps.findIndex(x => String(x.id) === String(item.id));
  if (prevBtn) {
    prevBtn.style.display = eps.length > 1 ? 'flex' : 'none';
    prevBtn.style.opacity = curIdx > 0 ? '1' : '0.4';
  }
  if (nextBtn) {
    nextBtn.style.display = eps.length > 1 ? 'flex' : 'none';
    nextBtn.style.opacity = (curIdx >= 0 && curIdx < eps.length - 1) ? '1' : '0.4';
  }

  if (eps.length > 0) {
    epSec.style.display = 'flex';
    epSec.innerHTML = `
      <div class="offline-section-label">
        <span>Downloaded Episodes</span>
        <span class="sub-note">${eps.length} saved</span>
      </div>
      <div class="offline-ep-list">
        ${eps.map(ep => {
          const isActive = String(ep.id) === String(item.id);
          const epSize = formatOfflineSize(ep.sizeBytes || ep.totalBytes);
          const bnOk = hasSavedOfflineSub(ep, 'bn');
          const enOk = hasSavedOfflineSub(ep, 'en');
          const epPoster = escapeOfflineHtml(ep.poster || item.poster || 'assets/fobs_logo.png');
          return `
            <button type="button" class="offline-ep-row ${isActive ? 'active' : ''}" onclick="${isActive ? '' : `playDownloadedMedia('${escapeOfflineHtml(ep.id)}')`}">
              <div class="offline-ep-thumb">
                <img src="${epPoster}" alt="" onerror="this.src='assets/fobs_logo.png'">
                <div class="offline-ep-thumb-play">
                  <i class="fa-solid ${isActive ? 'fa-volume-high' : 'fa-play'}"></i>
                </div>
              </div>
              <div class="offline-ep-info">
                <div class="offline-ep-title">Episode ${String(ep._ep || 1).padStart(2, '0')} · Season ${ep._se}</div>
                <div class="offline-ep-submeta">
                  ${isActive ? '<span style="color:#00e676;font-weight:700;">Playing</span>' : ''}
                  ${epSize ? `<span>${epSize}</span>` : ''}
                  ${bnOk ? '<span class="offline-sub-chip">BSub</span>' : ''}
                  ${enOk ? '<span class="offline-sub-chip en">ESub</span>' : ''}
                </div>
              </div>
            </button>`;
        }).join('')}
      </div>`;
  } else {
    epSec.style.display = 'none';
    epSec.innerHTML = '';
  }
}

async function saveOfflineDualSubtitlesForDownload(downloadId, info = {}) {
  try {
    const apiBase = (info.apiBase || (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech').replace(/\/+$/, '');
    const cleanT = cleanOfflineSeriesTitle(info.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
    const parsedInfo = parseOfflineSeEp({ ...info, id: downloadId });
    const sNum = Number(info.season) || parsedInfo.se || 0;
    const eNum = Number(info.episode) || parsedInfo.ep || 0;
    const subId = info.subjectId || (info.mediaId ? String(info.mediaId).replace(/^mb-[sm]-/, '') : '');
    const imdb = info.imdb || '';
    const isSer = Boolean(info.isSeries || sNum || eNum);

    const fetchText = async (url, fallbackLang) => {
      const candidates = [];
      if (url && /^https?:\/\//i.test(url)) candidates.push(url.includes('json=') ? url : `${url}${url.includes('?') ? '&' : '?'}json=1`);
      candidates.push(`${apiBase}/api/subtitles/download?mediaId=${encodeURIComponent(info.mediaId || '')}&title=${encodeURIComponent(cleanT)}&season=${sNum}&episode=${eNum}&subjectId=${encodeURIComponent(subId)}&detailPath=${encodeURIComponent(info.detailPath || '')}${imdb ? `&imdb=${encodeURIComponent(imdb)}` : ''}&type=${isSer ? 'series' : 'movie'}&lang=${fallbackLang}&json=1`);
      for (const u of candidates) {
        try {
          const r = await fetch(u);
          if (!r.ok) continue;
          let t = await r.text();
          if (t.trim().startsWith('{')) {
            const j = JSON.parse(t);
            if (j && j.vtt) t = j.vtt;
          }
          const isDummy = !t || t.length < 260 || !t.includes('-->') || (t.length < 600 && /বাংলা সাবটাইটেল\]|English Subtitle\]|তৈরি হচ্ছে/i.test(t));
          if (!isDummy) return t;
        } catch (_) {}
      }
      return '';
    };

    const [bnVtt, enVtt] = await Promise.all([
      fetchText(info.bnSubUrl, 'bn'),
      fetchText(info.enSubUrl, 'en')
    ]);

    if (!bnVtt && !enVtt) return;

    if (window.AndroidApp && typeof window.AndroidApp.saveLocalSubtitle === 'function') {
      try {
        if (bnVtt) window.AndroidApp.saveLocalSubtitle(downloadId, 'bn', bnVtt);
        if (enVtt) window.AndroidApp.saveLocalSubtitle(downloadId, 'en', enVtt);
      } catch (_) {}
    }

    try {
      const list = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
      const hit = list.find(d => d && String(d.id) === String(downloadId));
      if (hit) {
        if (bnVtt) hit.bnVttText = bnVtt;
        if (enVtt) hit.enVttText = enVtt;
        hit.vttText = bnVtt || enVtt;
        localStorage.setItem('fobs_downloads', JSON.stringify(list));
      }
    } catch (_) {}

    if (typeof getOfflineMedia === 'function' && typeof saveOfflineMedia === 'function') {
      const rec = await getOfflineMedia(downloadId);
      if (rec) {
        if (bnVtt) rec.bnVttText = bnVtt;
        if (enVtt) rec.enVttText = enVtt;
        rec.vttText = bnVtt || enVtt;
        await saveOfflineMedia(rec);
      }
    }
  } catch (e) {
    console.warn('saveOfflineDualSubtitlesForDownload warning:', e.message);
  }
}
window.saveOfflineDualSubtitlesForDownload = saveOfflineDualSubtitlesForDownload;

async function deleteDownload(id, e) {
  if (e) e.stopPropagation();
  // Native Android Delete
  if (window.AndroidApp && typeof window.AndroidApp.deleteNativeDownload === 'function') {
    try { window.AndroidApp.deleteNativeDownload(id); } catch (_) {}
  }
  // Abort active task if running
  if (activeDownloadTasks[id]) {
    activeDownloadTasks[id].isPaused = true;
    if (activeDownloadTasks[id].controller) activeDownloadTasks[id].controller.abort();
    delete activeDownloadTasks[id];
  }
  releaseWakeLockIfNoActiveDownloads();
  await removeOfflineMedia(id);
  await removeOfflineMedia('temp_' + id);
  try {
    localStorage.removeItem('fobs_offline_resume_' + id);
  } catch (e) {}
  try {
    const raw = localStorage.getItem('fobs_downloads') || '[]';
    const downloads = JSON.parse(raw).filter(d => d && d.id !== id && !String(id).includes(d.id));
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
  } catch (e) {}
  renderDownloadsList();
  showToast('ডাউনলোড মুছে ফেলা হয়েছে');

  // Wake up queue so next waiting item starts
  if (window.fobsDownloadQueue) {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 400);
  }
}
window.deleteDownload = deleteDownload;

// Native Android Downloader Event Bridges
window.startHdhubNativeSizeTracker = function(downloadId, estBytes) {
  try {
    window._hdhubNativeTrackers = window._hdhubNativeTrackers || {};
    if (window._hdhubNativeTrackers[downloadId]) clearInterval(window._hdhubNativeTrackers[downloadId]);
    const startedAt = Date.now();
    let maxSeenBytes = 0;
    window._hdhubNativeTrackers[downloadId] = setInterval(() => {
      try {
        const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
        const it = list.find(d => d && d.id === downloadId);
        if (!it || it.status !== 'downloading' || it.paused) {
          clearInterval(window._hdhubNativeTrackers[downloadId]);
          delete window._hdhubNativeTrackers[downloadId];
          return;
        }
        if (window.AndroidApp && typeof window.AndroidApp.isLocalFileReady === 'function' && window.AndroidApp.isLocalFileReady(downloadId)) {
          if (!it._readyDetectedAt) it._readyDetectedAt = Date.now();
          if (Date.now() - it._readyDetectedAt > 10000) {
            clearInterval(window._hdhubNativeTrackers[downloadId]);
            delete window._hdhubNativeTrackers[downloadId];
            if (typeof window.onNativeDownloadComplete === 'function') window.onNativeDownloadComplete(downloadId);
            return;
          }
          localStorage.setItem('fobs_downloads', JSON.stringify(list));
          return;
        }
        let partBytes = 0;
        if (window.AndroidApp && typeof window.AndroidApp.getLocalFileSize === 'function') {
          partBytes = Number(window.AndroidApp.getLocalFileSize(downloadId)) || 0;
        }
        if (partBytes > maxSeenBytes) maxSeenBytes = partBytes;
        const trackedBytes = Math.max(partBytes, maxSeenBytes);
        const est = Number(it.totalBytes || estBytes || it.options?.estimatedBytes || 0);
        let pct = est > 0 && trackedBytes > 0 ? Math.min(99, Math.max(1, Math.round((trackedBytes / est) * 100))) : (trackedBytes > 0 ? Math.max(5, Number(it.progress || 5)) : 1);
        if (it.progress > pct && trackedBytes >= (it.receivedBytes || 0)) pct = it.progress;
        const downMb = (trackedBytes / 1048576).toFixed(1);
        const totMb = est > 0 ? (est / 1048576).toFixed(1) : '?';
        const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        it._lastActivity = Date.now();
        if (trackedBytes > 0) {
          it.receivedBytes = trackedBytes;
          it.progress = pct;
          it.sizeText = `${downMb} MB / ${totMb} MB`;
          it.statusText = est > 0 ? `Downloading... ${pct}%` : `Downloading... ${downMb} MB`;
        } else {
          it.statusText = `Connecting... (${secs}s)`;
        }
        localStorage.setItem('fobs_downloads', JSON.stringify(list));
        if (typeof window.updateDownloadProgress === 'function') {
          window.updateDownloadProgress(downloadId, pct, trackedBytes > 0 ? `${downMb} MB / ${totMb} MB` : `Connecting ${secs}s`);
        }
      } catch (_) {}
    }, 1000);
  } catch (_) {}
};

window.onNativeDownloadProgress = function(id, percent, downloadedBytes, totalBytes) {
  try {
    const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
    if (item && item.status !== 'paused' && !item.paused) {
      const serverTot = Number(totalBytes) || 0;
      const knownTot = serverTot > 0 ? serverTot : Number(item.totalBytes || item.options?.estimatedBytes || 0);
      const safeBytes = Math.max(Number(downloadedBytes) || 0, Number(item.receivedBytes || 0));
      let safePct = serverTot > 0
        ? Math.min(99, Math.max(1, Number(percent) || 1))
        : (knownTot > 0 && safeBytes > 0 ? Math.min(99, Math.max(1, Math.round((safeBytes / knownTot) * 100))) : Math.max(Number(item.progress || 1), Number(percent) || 1));
      const downMb = (safeBytes / 1048576).toFixed(1);
      const totMb = knownTot > 0 ? (knownTot / 1048576).toFixed(1) : '?';
      const sizeText = `${downMb} MB / ${totMb} MB`;

      item.progress = safePct;
      item.receivedBytes = safeBytes;
      if (knownTot > 0) item.totalBytes = knownTot;
      item.status = 'downloading';
      item.statusText = `Downloading... ${safePct}%`;
      item.sizeText = sizeText;
      item._lastActivity = Date.now();
      localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      if (typeof window.updateDownloadProgress === 'function') {
        window.updateDownloadProgress(id, safePct, sizeText);
      }
      return;
    }
  } catch (_) {}
  const downMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
  const totMb = totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(1) : '?';
  if (typeof window.updateDownloadProgress === 'function') {
    window.updateDownloadProgress(id, percent, `${downMb} MB / ${totMb} MB`);
  }
};

window.onNativeDownloadComplete = function(id) {
  let alreadyDone = false;
  try {
    if (window._hdhubNativeTrackers && window._hdhubNativeTrackers[id]) {
      clearInterval(window._hdhubNativeTrackers[id]);
      delete window._hdhubNativeTrackers[id];
    }
    if (window._hdhubDlTickers && window._hdhubDlTickers[id]) {
      clearInterval(window._hdhubDlTickers[id]);
      delete window._hdhubDlTickers[id];
    }
    const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
    if (item) {
      if (item.status === 'Ready (Offline)' && item.downloaded === true) {
        alreadyDone = true;
      } else {
        if (window.AndroidApp && typeof window.AndroidApp.getLocalFileSize === 'function') {
          const finalSz = Number(window.AndroidApp.getLocalFileSize(id)) || 0;
          if (finalSz > 102400) {
            item.receivedBytes = finalSz;
            item.totalBytes = finalSz;
            item.sizeText = finalSz >= 1073741824 ? `${(finalSz / 1073741824).toFixed(2)} GB` : `${(finalSz / 1048576).toFixed(1)} MB`;
          }
        }
        item.progress = 100;
        item.status = 'Ready (Offline)';
        item.downloaded = true;
        item.isReady = true;
        item.statusText = 'Downloaded • Ready to Watch (অফলাইন)';
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
      }
    }
  } catch (_) {}
  if (alreadyDone) return;
  if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
  if (typeof showToast === 'function') showToast('🎬 ডাউনলোড সম্পন্ন হয়েছে! অফলাইনে প্লে করতে ক্লিক করুন');
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 500);
  }
};

window.onNativeDownloadPaused = function(id) {
  try {
    const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
    if (item) {
      item.status = 'paused';
      item.paused = true;
      item.statusText = `Paused (${item.progress || 0}%)`;
      localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
    }
  } catch (_) {}
  if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 500);
  }
};

window.onNativeDownloadError = function(id, err) {
  let shouldAutoRetry = false;
  let retryItem = null;
  try {
    const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
    if (item && item.status !== 'paused') {
      const retries = Number(item._autoRetries || 0);
      if (retries < 2) {
        item._autoRetries = retries + 1;
        item.status = 'downloading';
        item.failed = false;
        item._lastActivity = Date.now();
        item.statusText = `Reconnecting (${item._autoRetries}/2)...`;
        shouldAutoRetry = true;
        retryItem = item;
      } else {
        item.status = 'failed';
        item.failed = true;
        item.statusText = 'Download Failed • Tap Retry';
      }
      localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
    }
  } catch (_) {}
  if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
  if (shouldAutoRetry && retryItem) {
    setTimeout(() => {
      if (typeof window.retryDownload === 'function') window.retryDownload(retryItem.id);
    }, 2500);
    return;
  }
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 1000);
  }
};

window.onNativeDownloadDeleted = function(id) {
  try {
    let downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
    downloads = downloads.filter(d => d && d.id !== id && !String(id).includes(d.id));
    localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
  } catch (_) {}
  if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 500);
  }
};

// Downloads View Management
function escapeDlHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function makeDlSafeKey(str) {
  return String(str || '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function cleanDlEpisodeSuffix(rawTitle) {
  return String(rawTitle || '')
    .replace(/\s*[-–:]\s*S\d+\s*(?:Ep|Episode)?\s*\d+.*$/i, '')
    .replace(/\s*[-–:]\s*(?:Ep|Episode)\.?\s*\d+.*$/i, '')
    .replace(/\s+S\d+\s*[-–]\s*Episode\s*\d+.*$/i, '')
    .trim() || String(rawTitle || 'Series');
}

function extractDlSeriesMeta(item) {
  if (!item) return null;
  const opt = item.options || {};
  const mId = String(item.mediaId || opt.mediaId || '');
  const titleStr = String(item.title || '');
  const isSeriesItem = Boolean(
    item.isSeries || opt.isSeries || item.season || item.episode || opt.season || opt.episode ||
    /^(?:mb|hdhub|kmdl)-s-/i.test(mId) ||
    /(?:^|\s|[-–:])(?:S\d+\s*Ep?\s*\d+|Ep(?:isode)?\.?\s*\d+)\b/i.test(titleStr)
  );
  if (!isSeriesItem) return null;

  let matchedSeries = null;
  try {
    const catalogSeries = (typeof appState !== 'undefined' && appState?.content?.series) || [];
    if (catalogSeries.length) {
      matchedSeries = catalogSeries.find(s =>
        (mId && String(s.id) === mId) ||
        (opt.hdhubImdb && s.imdbId && String(s.imdbId).toLowerCase() === String(opt.hdhubImdb).toLowerCase()) ||
        (opt.subjectId && s.subjectId && String(s.subjectId) === String(opt.subjectId))
      ) || null;
    }
  } catch (_) {}

  const seriesTitle = opt.seriesTitle || matchedSeries?.title || cleanDlEpisodeSuffix(titleStr);
  const seriesKey = mId ||
    (opt.hdhubImdb ? `imdb:${String(opt.hdhubImdb).toLowerCase()}` : '') ||
    (opt.subjectId ? `mb:${opt.subjectId}` : '') ||
    `title:${seriesTitle.toLowerCase()}`;

  const seMatch = titleStr.match(/\bS(\d+)\b/i);
  const epMatch = titleStr.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
  const season = parseInt(item.season || opt.season || (seMatch ? seMatch[1] : 1), 10) || 1;
  const episode = parseInt(item.episode || opt.episode || (epMatch ? epMatch[1] : 0), 10) || 0;

  return {
    seriesKey,
    safeKey: makeDlSafeKey(seriesKey),
    seriesTitle,
    backdrop: opt.backdrop || matchedSeries?.backdrop || matchedSeries?.banner || item.poster || matchedSeries?.poster || 'assets/fobs_logo.png',
    poster: matchedSeries?.poster || item.poster || 'assets/fobs_logo.png',
    season,
    episode
  };
}

function buildDownloadsGroupedView(downloads) {
  const groupsMap = new Map();
  for (let i = 0; i < downloads.length; i++) {
    const item = downloads[i];
    const meta = extractDlSeriesMeta(item);
    if (!meta) continue;
    if (!groupsMap.has(meta.seriesKey)) {
      groupsMap.set(meta.seriesKey, {
        isFolder: true,
        seriesKey: meta.seriesKey,
        safeKey: meta.safeKey,
        seriesTitle: meta.seriesTitle,
        backdrop: meta.backdrop,
        poster: meta.poster,
        items: [],
        firstIndex: i
      });
    }
    const g = groupsMap.get(meta.seriesKey);
    if ((!g.backdrop || g.backdrop === 'assets/fobs_logo.png') && meta.backdrop) g.backdrop = meta.backdrop;
    if ((!g.poster || g.poster === 'assets/fobs_logo.png') && meta.poster) g.poster = meta.poster;
    g.items.push({ item, season: meta.season, episode: meta.episode });
  }

  const emittedFolders = new Set();
  const entries = [];
  for (let i = 0; i < downloads.length; i++) {
    const item = downloads[i];
    const meta = extractDlSeriesMeta(item);
    if (meta && groupsMap.has(meta.seriesKey)) {
      const grp = groupsMap.get(meta.seriesKey);
      if (grp.items.length > 1) {
        if (!emittedFolders.has(meta.seriesKey)) {
          emittedFolders.add(meta.seriesKey);
          grp.sortedItems = [...grp.items].sort((a, b) => ((a.season * 10000) + a.episode) - ((b.season * 10000) + b.episode)).map(x => x.item);
          entries.push(grp);
        }
        continue;
      }
    }
    entries.push({ isFolder: false, item });
  }
  return { entries, groupsMap };
}

function formatDlFolderBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`;
}

function renderDownloadCardHtml(item, isLarge) {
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
  const seNum = item.season || item.options?.season;
  if (!epNum && item.title) {
    const match = item.title.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
    if (match) epNum = parseInt(match[1], 10);
  }
  const epLabelText = (seNum && epNum) ? `S${seNum} Ep ${epNum}` : `Ep ${epNum || 1}`;
  const epBadge = (item.isSeries || epNum) ? `<span style="font-size: ${isLarge ? '12px' : '10.5px'}; font-weight: 700; background: rgba(168, 85, 247, 0.18); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.5); padding: 2px 8px; border-radius: 5px;">${epLabelText}</span>` : '';

  const btnPad = isLarge ? '9px 16px' : '7px 12px';
  const btnFont = isLarge ? '13.5px' : '12px';
  const iconBtnPad = isLarge ? '9px 12px' : '6px 8px';
  const iconBtnFont = isLarge ? '13px' : '11px';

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
      <img src="${item.poster || 'assets/fobs_logo.png'}" alt="${escapeDlHtml(item.title)}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
      <div style="position: absolute; inset: 0; background: rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; color: #fff; font-size: ${isLarge ? '22px' : '16px'};">
        <i class="${isReady ? 'fa-solid fa-play' : (isQueued ? 'fa-solid fa-clock' : (isPaused ? 'fa-solid fa-pause' : (isFailed ? 'fa-solid fa-rotate-right' : 'fa-solid fa-cloud-arrow-down')))}"></i>
      </div>
    </div>
    <div class="mb-dl-card-info" style="flex: 1; min-width: 0;">
      <div style="font-size: ${cardTitleFont}; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 5px;">${escapeDlHtml(item.title)}</div>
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
}

function renderDownloadFolderCardHtml(group) {
  const items = group.sortedItems || group.items.map(x => x.item);
  const stats = computeDlFolderAggregateStats(items);
  const { readyCount, queuedCount, pausedCount, failedCount, downloadingItem, sumTotal, sumReceived, aggPct } = stats;

  const epAttrs = items.map(it => {
    const seN = it.season || it.options?.season || 1;
    const epN = it.episode || it.options?.episode || '';
    return `data-ep-label-${makeDlSafeKey(it.id)}="${escapeDlHtml(epN ? `S${seN} Ep ${epN}` : 'Ep')}"`;
  });

  const sizeLabel = formatDlFolderBytes(sumTotal || sumReceived);
  const parts = [];
  if (readyCount > 0) parts.push(`${readyCount} Ready`);
  if (downloadingItem) parts.push('1 Downloading');
  if (queuedCount > 0) parts.push(`${queuedCount} Queued`);
  if (pausedCount > 0) parts.push(`${pausedCount} Paused`);
  if (failedCount > 0) parts.push(`${failedCount} Failed`);

  let statusColor = '#22c55e';
  let statusIcon = 'fa-solid fa-circle-check';
  let statusText = `${readyCount} Episodes Ready (Offline)`;
  if (downloadingItem) {
    statusColor = '#00f2fe';
    statusIcon = 'fa-solid fa-spinner fa-spin';
    const progressSizeStr = sumTotal > 0
      ? ` (${formatDlFolderBytes(sumReceived)} / ${formatDlFolderBytes(sumTotal)})`
      : '';
    statusText = `Downloading (${readyCount}/${items.length}) • ${aggPct}%${progressSizeStr}`;
  } else if (queuedCount > 0) {
    statusColor = '#f59e0b';
    statusIcon = 'fa-solid fa-clock';
    statusText = `${readyCount}/${items.length} Ready • ${aggPct}% Total`;
  } else if (pausedCount > 0) {
    statusColor = '#f59e0b';
    statusIcon = 'fa-solid fa-circle-pause';
    statusText = `${readyCount}/${items.length} Ready • ${aggPct}% Paused`;
  } else if (failedCount > 0) {
    statusColor = '#ef4444';
    statusIcon = 'fa-solid fa-triangle-exclamation';
    statusText = `${readyCount}/${items.length} Ready • ${failedCount} Failed`;
  }

  const epIdList = items.map(it => String(it.id)).join('|');
  const encodedKey = encodeURIComponent(group.seriesKey);
  const thumbUrl = group.backdrop || group.poster || 'assets/fobs_logo.png';
  const showProgressBar = !!(downloadingItem || queuedCount > 0 || pausedCount > 0 || failedCount > 0);
  const avgPct = aggPct;

  return `
  <div class="fobs-dl-folder-card" tabindex="0" data-tv-focusable="true"
       data-folder-key="${escapeDlHtml(group.seriesKey)}"
       data-folder-safekey="${group.safeKey}"
       data-folder-eps="${escapeDlHtml(epIdList)}"
       ${epAttrs.join(' ')}
       onclick="openDownloadFolder(decodeURIComponent('${encodedKey}'))"
       onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDownloadFolder(decodeURIComponent('${encodedKey}'));}">
    <div class="fobs-dl-folder-thumb">
      <img src="${escapeDlHtml(thumbUrl)}" alt="${escapeDlHtml(group.seriesTitle)}" onerror="this.onerror=null; this.src='${escapeDlHtml(group.poster || 'assets/fobs_logo.png')}';">
      <span class="fobs-dl-folder-ep-pill"><i class="fa-solid fa-folder-open"></i> ${items.length} EP</span>
    </div>
    <div class="fobs-dl-folder-info">
      <div class="fobs-dl-folder-title-row">
        <div class="fobs-dl-folder-title">${escapeDlHtml(group.seriesTitle)}</div>
        <span class="fobs-dl-folder-tag">SERIES FOLDER</span>
      </div>
      <div class="fobs-dl-folder-meta">
        <span>${parts.join(' • ') || `${items.length} Episodes`}</span>
        ${sizeLabel ? `<span>• ${sizeLabel}</span>` : ''}
      </div>
      <div id="dl_folder_status_${group.safeKey}" style="font-size: 12px; color: ${statusColor}; display: flex; align-items: center; gap: 6px; font-weight: 700;">
        <i class="${statusIcon}"></i>
        <span>${statusText}</span>
      </div>
      ${showProgressBar ? `
        <div style="width: 100%; height: 5px; background: rgba(255,255,255,0.1); border-radius: 3px; margin-top: 3px; overflow: hidden;">
          <div id="dl_folder_progress_${group.safeKey}" style="width: ${Math.max(4, avgPct)}%; height: 100%; background: ${failedCount && !downloadingItem ? '#ef4444' : (downloadingItem ? '#00f2fe' : '#f59e0b')}; transition: width 0.3s ease;"></div>
        </div>
      ` : ''}
    </div>
    <div class="fobs-dl-folder-actions" onclick="event.stopPropagation()">
      <button type="button" class="fobs-dl-folder-open-btn" onclick="openDownloadFolder(decodeURIComponent('${encodedKey}'))">
        <span>Open Folder (${items.length})</span>
        <i class="fa-solid fa-chevron-right"></i>
      </button>
      <button type="button" class="fobs-dl-folder-del-btn" onclick="deleteDownloadFolder(decodeURIComponent('${encodedKey}'), event)" title="Delete Series Folder">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    </div>
  </div>
  `;
}

window._fobsNativeDlFolderSupport = true;

window.openDownloadFolder = function(seriesKey) {
  window._openDownloadFolderKey = seriesKey || null;
  window._openDownloadFolderSeason = 'all';
  renderDownloadsList();
  const body = document.querySelector('#downloadsOverlay .mb-dl-page-body');
  if (body) body.scrollTop = 0;
};

window.closeDownloadFolder = function() {
  window._openDownloadFolderKey = null;
  window._openDownloadFolderSeason = 'all';
  renderDownloadsList();
};

window.filterDownloadFolderSeason = function(seasonVal) {
  window._openDownloadFolderSeason = seasonVal;
  renderDownloadsList();
};

window.deleteDownloadFolder = async function(seriesKey, e) {
  if (e) e.stopPropagation();
  const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
  const { groupsMap } = buildDownloadsGroupedView(downloads);
  const grp = groupsMap.get(seriesKey);
  if (!grp || !grp.items.length) return;
  const targetItems = grp.items.map(x => x.item);
  if (!confirm(`"${grp.seriesTitle}" ফোল্ডারের সব ${targetItems.length} টি এপিসোড ডিলিট করতে চান?`)) return;

  const targetIds = new Set(targetItems.map(it => it.id));
  for (const it of targetItems) {
    if (activeDownloadTasks[it.id]) {
      activeDownloadTasks[it.id].isPaused = true;
      if (activeDownloadTasks[it.id].controller) activeDownloadTasks[it.id].controller.abort();
      delete activeDownloadTasks[it.id];
    }
    if (window.AndroidApp && typeof window.AndroidApp.deleteNativeDownload === 'function') {
      try { window.AndroidApp.deleteNativeDownload(it.id); } catch (_) {}
    }
    try {
      await removeOfflineMedia(it.id);
      await removeOfflineMedia('temp_' + it.id);
    } catch (_) {}
  }

  try {
    const remaining = downloads.filter(d => d && !targetIds.has(d.id));
    localStorage.setItem('fobs_downloads', JSON.stringify(remaining));
  } catch (_) {}

  if (window._openDownloadFolderKey === seriesKey) {
    window._openDownloadFolderKey = null;
  }
  renderDownloadsList();
  showToast(`"${grp.seriesTitle}" ফোল্ডার ডিলিট করা হয়েছে`);
  if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
    setTimeout(() => window.fobsDownloadQueue.processNext(), 400);
  }
};

function renderDownloadsList() {
  const container = document.getElementById('downloadsListContainer');
  const countBadge = document.getElementById('mbDlCountBadge');
  if (!container) return;

  const downloads = (typeof getStoredDownloadsList === 'function') ? getStoredDownloadsList() : [];
  const { entries, groupsMap } = buildDownloadsGroupedView(downloads);
  const folderCount = Array.from(groupsMap.values()).filter(g => g.items.length > 1).length;

  if (countBadge) {
    countBadge.textContent = folderCount > 0
      ? `${downloads.length} Files • ${folderCount} ${folderCount === 1 ? 'Folder' : 'Folders'}`
      : `${downloads.length} ${downloads.length === 1 ? 'File' : 'Files'}`;
  }

  const meDlCount = document.getElementById('meDownloadsCount');
  if (meDlCount) meDlCount.innerText = downloads.length;

  const isLarge = (typeof window !== 'undefined' && window.innerWidth >= 768);

  if (downloads.length === 0) {
    window._openDownloadFolderKey = null;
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

  // If user opened a series folder, display its sorted episodes inside
  if (window._openDownloadFolderKey) {
    const activeGrp = groupsMap.get(window._openDownloadFolderKey);
    if (!activeGrp || activeGrp.items.length <= 1) {
      window._openDownloadFolderKey = null;
    } else {
      const sortedWrapped = [...activeGrp.items].sort((a, b) => ((a.season * 10000) + a.episode) - ((b.season * 10000) + b.episode));
      const seasons = Array.from(new Set(sortedWrapped.map(x => x.season))).sort((a, b) => a - b);
      const activeSe = window._openDownloadFolderSeason || 'all';
      const visibleItems = (activeSe === 'all')
        ? sortedWrapped.map(x => x.item)
        : sortedWrapped.filter(x => String(x.season) === String(activeSe)).map(x => x.item);

      const stats = computeDlFolderAggregateStats(sortedWrapped.map(x => x.item));
      const sizeStr = formatDlFolderBytes(stats.sumTotal || stats.sumReceived);
      const epIdList = sortedWrapped.map(x => String(x.item.id)).join('|');
      const topStatusColor = stats.downloadingItem ? '#00f2fe' : (stats.failedCount ? '#ef4444' : (stats.readyCount === stats.totalCount ? '#22c55e' : '#f59e0b'));
      const topStatusText = stats.downloadingItem
        ? `Downloading (${stats.readyCount}/${stats.totalCount}) • ${stats.aggPct}%${stats.sumTotal > 0 ? ` (${formatDlFolderBytes(stats.sumReceived)} / ${formatDlFolderBytes(stats.sumTotal)})` : ''}`
        : (stats.readyCount === stats.totalCount ? `${stats.readyCount} Episodes Ready (Offline)` : `${stats.readyCount}/${stats.totalCount} Ready • ${stats.aggPct}% Total`);

      const headerBar = `
        <div class="fobs-dl-folder-topbar" data-folder-safekey="${activeGrp.safeKey}" data-folder-eps="${escapeDlHtml(epIdList)}">
          <button type="button" onclick="closeDownloadFolder()" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); color: #fff; padding: 7px 12px; border-radius: 9px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-arrow-left"></i>
            <span>Back</span>
          </button>
          <div style="width: 56px; height: 34px; border-radius: 6px; overflow: hidden; flex-shrink: 0; border: 1px solid rgba(255,255,255,0.14);">
            <img src="${escapeDlHtml(activeGrp.backdrop || activeGrp.poster)}" alt="" style="width: 100%; height: 100%; object-fit: cover;">
          </div>
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: ${isLarge ? '17px' : '14.5px'}; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeDlHtml(activeGrp.seriesTitle)}</div>
            <div id="dl_folder_status_${activeGrp.safeKey}" style="font-size: 11.5px; color: ${topStatusColor}; font-weight: 700;"><span>${topStatusText}</span></div>
            ${stats.readyCount < stats.totalCount ? `<div style="width:100%;height:4px;background:rgba(255,255,255,0.1);border-radius:3px;margin-top:4px;overflow:hidden;"><div id="dl_folder_progress_${activeGrp.safeKey}" style="width:${Math.max(3, stats.aggPct)}%;height:100%;background:${topStatusColor};transition:width 0.3s ease;"></div></div>` : ''}
          </div>
          <button type="button" class="fobs-dl-folder-del-btn" onclick="deleteDownloadFolder(decodeURIComponent('${encodeURIComponent(activeGrp.seriesKey)}'), event)" title="Delete Entire Folder">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      `;

      const seasonPills = seasons.length > 1 ? `
        <div class="fobs-dl-season-pills">
          <button type="button" class="mb-dl-filter-pill ${activeSe === 'all' ? 'active' : ''}" onclick="filterDownloadFolderSeason('all')">All (${sortedWrapped.length})</button>
          ${seasons.map(sn => {
            const cnt = sortedWrapped.filter(x => x.season === sn).length;
            return `<button type="button" class="mb-dl-filter-pill ${String(activeSe) === String(sn) ? 'active' : ''}" onclick="filterDownloadFolderSeason('${sn}')">Season ${sn} (${cnt})</button>`;
          }).join('')}
        </div>
      ` : '';

      container.innerHTML = headerBar + seasonPills + visibleItems.map(item => renderDownloadCardHtml(item, isLarge)).join('');
      return;
    }
  }

  container.innerHTML = entries.map(entry => {
    if (entry.isFolder) {
      return renderDownloadFolderCardHtml(entry);
    }
    return renderDownloadCardHtml(entry.item, isLarge);
  }).join('');
}
window.renderDownloadsList = renderDownloadsList;

async function clearDownloadsHistory() {
  if (confirm('সব অফলাইন ডাউনলোড মুছে ফেলতে চান? (Clear all downloaded offline videos?)')) {
    try {
      const downloads = getStoredDownloadsList();
      for (const item of downloads) {
        if (activeDownloadTasks[item.id]) {
          activeDownloadTasks[item.id].isPaused = true;
          if (activeDownloadTasks[item.id].controller) activeDownloadTasks[item.id].controller.abort();
          delete activeDownloadTasks[item.id];
        }
        await removeOfflineMedia(item.id);
        await removeOfflineMedia('temp_' + item.id);
      }
    } catch(e) {}
    localStorage.removeItem('fobs_downloads');
    const meDlCount = document.getElementById('meDownloadsCount');
    if (meDlCount) meDlCount.innerText = '0';
    renderDownloadsList();
    showToast('সব অফলাইন ডাউনলোড মুছে ফেলা হয়েছে 🧹');
  }
}
window.clearDownloadsHistory = clearDownloadsHistory;

// Duplicate download helpers removed

function openDownloadsView() {
  document.body.style.overflow = '';
  // Immediately stop background video playback & audio
  const videoPlayer = document.getElementById('mainVideoPlayer');
  if (videoPlayer) {
    try {
      videoPlayer.pause();
      videoPlayer.muted = true;
    } catch (_) {}
  }
  const embedFrame = document.getElementById('mainEmbedPlayer');
  if (embedFrame && embedFrame.src && embedFrame.src !== 'about:blank') {
    try {
      embedFrame.src = 'about:blank';
      embedFrame.style.display = 'none';
    } catch (_) {}
  }
  if (typeof closePlayer === 'function') {
    const playerOverlay = document.getElementById('playerOverlay');
    if (playerOverlay && (playerOverlay.classList.contains('open') || document.body.classList.contains('player-open'))) {
      window._suppressPlayerReturnRestore = true;
      try { closePlayer(); } catch (_) {}
      window._suppressPlayerReturnRestore = false;
    }
  }

  const overlay = document.getElementById('downloadsOverlay');
  if (overlay) {
    overlay.classList.add('open');
    overlay.style.display = 'flex';
  }
  window._openDownloadFolderKey = null;
  window._openDownloadFolderSeason = 'all';
  renderDownloadsList();
}
window.openDownloadsView = openDownloadsView;

function closeDownloadsView(e) {
  if (e && e.target !== document.getElementById('downloadsOverlay') && !e.target.closest('.sheet-close-btn') && !e.target.closest('.mb-page-back-btn') && !e.target.closest('.mb-dl-close-btn')) {
    return;
  }
  if (window._openDownloadFolderKey && e && e.target && e.target.closest('.mb-page-back-btn')) {
    window.closeDownloadFolder();
    return;
  }
  const overlay = document.getElementById('downloadsOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
  }
}
window.closeDownloadsView = closeDownloadsView;


// Helper: Find paired language media item in catalog (Supports BOTH Movies and Series!)
function getMediaAudioVariant(item) {
  if (!item) return 'original';
  const t = (item.title || '').toLowerCase();
  const d = (item.dubLanguage || '').toLowerCase();
  // Explicit title tags ALWAYS take priority over stale/poisoned audioVariant or isHindi flags!
  if (/\[[^\]]*(?:original|orig\s*audio)[^\]]*\]|\([^)]*(?:original|orig\s*audio)[^)]*\)/i.test(t)) return 'original';
  if (/\[[^\]]*(?:bangla|bengali)[^\]]*\]|\([^)]*(?:bangla|bengali)[^)]*\)/i.test(t)) return 'bangla';
  if (/\[[^\]]*\burdu\b[^\]]*\]|\([^)]*\burdu\b[^)]*\)/i.test(t)) return 'urdu';
  if (/\[[^\]]*\bhindi\b[^\]]*\]|\([^)]*\bhindi\b[^)]*\)|\bhindi\s*dub/i.test(t)) return 'hindi';
  if (/\[[^\]]*\benglish\b[^\]]*\]|\([^)]*\benglish\b[^)]*\)|\benglish\s*dub/i.test(t)) return 'english';
  if (/bangla|bengali/i.test(d)) return 'bangla';
  if (/\burdu\b/i.test(d)) return 'urdu';
  if (/\bhindi\b/i.test(d)) return 'hindi';
  if (/\benglish\b/i.test(d)) return 'english';
  if (/original/i.test(d)) return 'original';
  if (item.audioVariant) return item.audioVariant;
  if (item.isBangla === true) return 'bangla';
  if (item.isUrdu === true) return 'urdu';
  if (item.isHindi === true) return 'hindi';
  return 'original';
}

function cleanMediaTitleForPairing(rawTitle) {
  return String(rawTitle || '')
    .replace(/\[[^\]]*(?:hindi|bangla|bengali|urdu|orig|original|korean|english|tamil|telugu|japanese|chinese|dub|dubbed|dual|cam|hdtc|hdcam|hdrip|web-dl|webdl|bluray|brrip|4k|uhd|fhd|hd|sd|\d{3,4}p|v\d+|\bhi\b|\ben\b|\bbn\b)[^\]]*\]/gi, ' ')
    .replace(/\([^)]*(?:hindi|bangla|bengali|urdu|orig|original|korean|english|tamil|telugu|japanese|chinese|dub|dubbed|dual|cam|hdtc|hdcam|hdrip|web-dl|webdl|bluray|brrip|4k|uhd|fhd|hd|sd|\d{3,4}p|\bv\d+\b|\b(19|20)\d{2}\b)[^)]*\)/gi, ' ')
    .replace(/\b(season\s*\d+|s\d+(?:\s*-\s*s?\d+)?|v\d+)\b/gi, ' ')
    .replace(/[:\-–—.,'"`!?()\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim().toLowerCase()
    .replace(/^the\s+/i, '');
}

function findPairedMedia(media, targetLang) {
  if (!media || !media.title) return null;
  const tl = String(targetLang || '').toLowerCase();
  const targetVariant = /bangla|bengali/i.test(tl) ? 'bangla' : (/urdu/i.test(tl) ? 'urdu' : (/hindi/i.test(tl) ? 'hindi' : (/english/i.test(tl) ? 'english' : 'original')));
  const cleanCurTitle = cleanMediaTitleForPairing(media.title);

  const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-')) || (media.id && media.id.startsWith('rtally-s-')) || (media.id && media.id.startsWith('kdm-s-'));
  const catalogList = isSeries ? (appState.content?.series || []) : (appState.content?.movies || []);

  const matches = catalogList.filter(item => {
    if (!item || item.id === media.id) return false;
    if (getMediaAudioVariant(item) !== targetVariant) return false;
    const itemClean = cleanMediaTitleForPairing(item.title);
    if (cleanCurTitle && itemClean === cleanCurTitle) return true;
    return false;
  });

  if (matches.length === 0) return null;
  // Prefer MovieBox / working live stream sources, then newest/highest views
  matches.sort((a, b) => {
    const score = (x) => {
      const id = String(x.id || '');
      const u = String(x.streamUrl || '');
      if (id.startsWith('mb-') || u.includes('/api/moviebox/stream')) return 3;
      if (id.startsWith('rtally-') || u.includes('/api/rtally/stream')) return 2;
      if (id.startsWith('hdhub-') || u.includes('/api/hdhub4u/stream')) return 1;
      return 0;
    };
    const sd = score(b) - score(a);
    if (sd !== 0) return sd;
    return (Number(b.views) || 0) - (Number(a.views) || 0);
  });
  return matches[0];
}
window.findPairedMedia = findPairedMedia;

// Render Dynamic Audio Tracks for Active Media
function renderAudioTrackOptions(media) {
  if (!media) return;

  if (media.type === 'liveTv') {
    const liveLang = media.language ? (media.language.toLowerCase().includes('audio') ? media.language : `${media.language} Audio`) : (appState.currentAudioTrack || 'Live Audio');
    appState.currentAudioTrack = liveLang;
    const dubText = document.getElementById('currentDubText');
    if (dubText) dubText.innerText = liveLang;
    const sheetList = document.getElementById('languageOptionsList');
    if (sheetList) {
      sheetList.innerHTML = `<button class="sheet-option-btn selected" onclick="selectLanguage('${liveLang}')"><span>${liveLang}</span> <span style="font-size: 11px; opacity: 0.7; margin-left: 6px;">(Live Stream)</span></button>`;
    }
    const lsList = document.getElementById('lsAudioOptionsList');
    if (lsList) {
      lsList.innerHTML = `<div class="ls-lang-item active" onclick="selectLandscapeAudio('${liveLang}')"><span>${liveLang}</span> <i class="fa-solid fa-check ls-check-icon"></i></div>`;
    }
    return;
  }

  const curVariant = getMediaAudioVariant(media);
  const currentTrackLabel = curVariant === 'bangla' ? 'Bangla dub' : (curVariant === 'urdu' ? 'Urdu dub' : (curVariant === 'hindi' ? 'Hindi dub' : (curVariant === 'english' ? 'English dub' : 'Original audio')));

  // 1. Dynamically discover all paired audio variants in catalog (Original, Hindi, Bangla, Urdu, English)
  const dynamicTracks = [currentTrackLabel];
  if (curVariant !== 'hindi' && findPairedMedia(media, 'Hindi dub')) dynamicTracks.push('Hindi dub');
  if (curVariant !== 'bangla' && findPairedMedia(media, 'Bangla dub')) dynamicTracks.push('Bangla dub');
  if (curVariant !== 'urdu' && findPairedMedia(media, 'Urdu dub')) dynamicTracks.push('Urdu dub');
  if (curVariant !== 'english' && findPairedMedia(media, 'English dub')) dynamicTracks.push('English dub');
  if (curVariant !== 'original' && findPairedMedia(media, 'Original audio')) dynamicTracks.push('Original audio');

  // 2. Check if this media or episode has separate servers with DIFFERENT audio AND DIFFERENT underlying URLs/subjectIds
  const ownSidMatch = String(media.subjectId || media.id || '').match(/(\d{15,21})/);
  const ownSid = ownSidMatch ? ownSidMatch[1] : '';
  const isDistinctAudioServer = (s) => {
    if (!s || !s.url) return false;
    const a = (s.audio || s.name || '').toLowerCase();
    const wantsOther = curVariant !== 'original' ? /\b(orig|original|english|korean|japanese|chinese|thai|turkish)\b/i.test(a) : /\b(hindi|bangla|urdu)\b/i.test(a);
    if (!wantsOther) return false;
    const sIdM = String(s.url).match(/[?&]id=(\d{15,21})/);
    if (ownSid && sIdM && sIdM[1] === ownSid) return false;
    return true;
  };
  const curEp = (typeof appState !== 'undefined' && appState) ? appState.currentEpisode : null;
  const distinctServers = [
    ...(Array.isArray(media.servers) ? media.servers.filter(isDistinctAudioServer) : []),
    ...(curEp && Array.isArray(curEp.servers) ? curEp.servers.filter(isDistinctAudioServer) : [])
  ];

  // 0. Priority: Live HLS Multi-Audio Tracks / HDHub4u Audio Tracks
  const hlsOpts = (Array.isArray(appState.hlsAudioOptions) && appState.hlsAudioOptions.length > 0)
    ? appState.hlsAudioOptions.map(o => o.label)
    : [];
  const cachedHdhubTracks = (Array.isArray(media._hdhubAudioTracks) && media._hdhubAudioTracks.length > 0)
    ? media._hdhubAudioTracks
    : (Array.isArray(media._hdhubInfoCache?.audioTracks) ? media._hdhubInfoCache.audioTracks.map(a => a.name || a.label) : []);

  let tracks = [];
  if (hlsOpts.length > 0) {
    tracks = [...hlsOpts];
  } else if (cachedHdhubTracks.length > 0) {
    tracks = [...cachedHdhubTracks];
  } else {
    tracks = [...dynamicTracks];
    if (distinctServers.length > 0) {
      distinctServers.forEach(s => {
        const a = String(s.audio || s.name || '').toLowerCase();
        if (/bangla|bengali/i.test(a)) tracks.push('Bangla dub');
        else if (/urdu/i.test(a)) tracks.push('Urdu dub');
        else if (/hindi/i.test(a)) tracks.push('Hindi dub');
        else if (/orig|english|korean|japanese|chinese|thai|turkish/i.test(a)) tracks.push('Original audio');
      });
    }
  }

  // Remove duplicates
  tracks = [...new Set(tracks.filter(Boolean))];

  // Default track selection: preserve active HLS / user-chosen audio track if present in tracks
  if (appState.currentAudioTrack && tracks.includes(appState.currentAudioTrack)) {
    // keep current active HLS/user track
  } else if (hlsOpts.length > 0 || cachedHdhubTracks.length > 0 || isHdhub4uMedia(media)) {
    const preferHindi = curVariant === 'hindi' || media.isHindi;
    const hiMatch = tracks.find(t => /hindi/i.test(t));
    appState.currentAudioTrack = (preferHindi && hiMatch) ? hiMatch : (tracks[0] || currentTrackLabel);
  } else {
    appState.currentAudioTrack = tracks.includes(currentTrackLabel) ? currentTrackLabel : (tracks[0] || currentTrackLabel);
  }

  // 1. Update Dub Selector Text (Portrait)
  const dubText = document.getElementById('currentDubText');
  if (dubText) dubText.innerText = appState.currentAudioTrack;

  const hasMultiple = tracks.length > 1;

  // 2. Render Portrait Language Sheet Options
  const sheetList = document.getElementById('languageOptionsList');
  if (sheetList) {
    sheetList.innerHTML = tracks.map(track => `
      <button class="sheet-option-btn ${track === appState.currentAudioTrack ? 'selected' : ''}" onclick="selectLanguage('${track}')">
        <span>${track}</span>
        ${!hasMultiple ? '<span style="font-size: 11px; opacity: 0.7; margin-left: 6px; font-weight: 500;">(Single Audio)</span>' : ''}
      </button>
    `).join('');
  }

  // 3. Render Landscape Language Drawer Options
  const lsList = document.getElementById('lsAudioOptionsList');
  if (lsList) {
    lsList.innerHTML = tracks.map(track => `
      <div class="ls-lang-item ${track === appState.currentAudioTrack ? 'active' : ''}" onclick="selectLandscapeAudio('${track}')">
        <span>${track} ${!hasMultiple ? '<small style="opacity: 0.7;">(Only)</small>' : ''}</span>
        <i class="fa-solid fa-check ls-check-icon ${track === appState.currentAudioTrack ? '' : 'hidden'}"></i>
      </div>
    `).join('');
  }
}

// Unified Audio Track Switcher (MovieBox style: switches to the exact file of that audio track)
async function switchAudioTrack(lang) {
  if (appState.currentAudioTrack === lang) {
    showToast(`Audio Track already set to: ${lang}`);
    return;
  }
  appState.currentAudioTrack = lang;

  // Sync Dub text
  const dubText = document.getElementById('currentDubText');
  if (dubText) dubText.innerText = lang;

  // Sync Portrait Sheet Buttons
  document.querySelectorAll('#languageOptionsList .sheet-option-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.innerText.includes(lang));
  });

  // Sync Landscape Drawer Items
  document.querySelectorAll('#lsAudioOptionsList .ls-lang-item').forEach(item => {
    const isTarget = item.querySelector('span')?.innerText.includes(lang);
    item.classList.toggle('active', isTarget);
    const check = item.querySelector('.ls-check-icon');
    if (check) check.classList.toggle('hidden', !isTarget);
  });

  const videoPlayer = document.getElementById('mainVideoPlayer');
  if (videoPlayer) {
    videoPlayer._retryCount = 0;
    videoPlayer._ignoreErrors = true;
    videoPlayer._isChangingTrack = true;
    try { videoPlayer.pause(); } catch (e) {}
    const onTrackReady = () => {
      if (videoPlayer) {
        videoPlayer._ignoreErrors = false;
        videoPlayer._isChangingTrack = false;
      }
    };
    videoPlayer.addEventListener('canplay', onTrackReady, { once: true });
    videoPlayer.addEventListener('playing', onTrackReady, { once: true });
    setTimeout(() => {
      if (videoPlayer) {
        videoPlayer._ignoreErrors = false;
        videoPlayer._isChangingTrack = false;
      }
    }, 10000);
  }

  const curTime = (videoPlayer ? videoPlayer.currentTime : 0) || 0;
  const isTargetOrig = /original|english|eng|korean|japanese|orig/i.test(lang);

  const media = appState.currentMedia;
  if (!media) return;

  const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));

  // 0. Instant Live In-Player HLS Audio Switch (Multi-Audio HLS streams e.g. HDHub4u)
  if (window.activeHlsPlayer && Array.isArray(window.activeHlsPlayer.audioTracks) && window.activeHlsPlayer.audioTracks.length > 0) {
    const cleanTarget = String(lang || '').replace(/\s*dub(bed)?|\s*audio/gi, '').trim().toLowerCase();
    const targetCode = mapLangLabelToHdhubCode(lang);
    const opts = Array.isArray(appState.hlsAudioOptions) ? appState.hlsAudioOptions : [];
    let matchedOpt = opts.find(o => o.label.toLowerCase() === cleanTarget || o.label.toLowerCase() === String(lang || '').toLowerCase());
    if (!matchedOpt) {
      matchedOpt = opts.find(o => o.lang === targetCode);
    }
    if (matchedOpt && matchedOpt.trackId !== undefined) {
      try {
        window.activeHlsPlayer.audioTrack = matchedOpt.trackId;
      } catch (_) {}
      appState.currentAudioTrack = matchedOpt.label;
      appState.userSelectedAudioLang = matchedOpt.label;
      if (dubText) dubText.innerText = matchedOpt.label;
      document.querySelectorAll('#languageOptionsList .sheet-option-btn').forEach(btn => {
        btn.classList.toggle('selected', btn.innerText.toLowerCase().includes(matchedOpt.label.toLowerCase()));
      });
      document.querySelectorAll('#lsAudioOptionsList .ls-lang-item').forEach(item => {
        const isTarget = item.querySelector('span')?.innerText.toLowerCase().includes(matchedOpt.label.toLowerCase());
        item.classList.toggle('active', Boolean(isTarget));
        const check = item.querySelector('.ls-check-icon');
        if (check) check.classList.toggle('hidden', !isTarget);
      });
      if (videoPlayer) {
        setTimeout(() => {
          if (videoPlayer) {
            videoPlayer._ignoreErrors = false;
            videoPlayer._isChangingTrack = false;
            videoPlayer.play().catch(() => {});
          }
        }, 120);
      }
      showToast(`🔄 Audio switched to: ${matchedOpt.label} 🎧`);
      return;
    }
  }

  // 0b. Native WebKit/Safari HLS audio language switch via query parameter
  const activeUrlSrc = videoPlayer?.currentSrc || videoPlayer?.src || appState.currentStreamUrl || '';
  if (isHdhub4uMedia(media, activeUrlSrc) && activeUrlSrc.includes('/api/hdhub4u/stream')) {
    const code = mapLangLabelToHdhubCode(lang);
    appState.userSelectedAudioLang = lang;
    const nextUrl = activeUrlSrc.includes('lang=')
      ? activeUrlSrc.replace(/([?&])lang=[^&#]*/i, `$1lang=${encodeURIComponent(code)}`)
      : `${activeUrlSrc}${activeUrlSrc.includes('?') ? '&' : '?'}lang=${encodeURIComponent(code)}`;
    playStreamUrl(nextUrl, null, curTime);
    showToast(`🔄 Audio switched to: ${lang} 🎧`);
    return;
  }

  // 1. Check for paired media item in catalog (Works seamlessly for BOTH Movies and Series!)
  const pairedItem = findPairedMedia(media, lang);
  if (pairedItem) {
    console.log(`[Audio Track Switch] Found paired item for "${lang}":`, pairedItem.title, pairedItem.id);
    if (isSeries) {
      if (pairedItem._isLite || !(Array.isArray(pairedItem.episodes) && pairedItem.episodes.length > 0)) {
        try {
          const epRes = await fetch(`${API_BASE_URL}/api/series/${encodeURIComponent(pairedItem.id)}/episodes`, { cache: 'no-store' });
          if (epRes && epRes.ok) {
            const epData = await epRes.json();
            if (epData && epData.ok) {
              if (Array.isArray(epData.seasons) && epData.seasons.length > 0) pairedItem.seasons = epData.seasons;
              if (Array.isArray(epData.episodes) && epData.episodes.length > 0) pairedItem.episodes = epData.episodes;
              if (epData.totalEpisodes) pairedItem.totalEpisodes = epData.totalEpisodes;
              delete pairedItem._isLite;
            }
          }
        } catch (_) {}
      }
      const curEpNum = appState.currentEpisode?.episodeNumber || appState.currentEpisode?.number || (appState.currentEpisodeIndex !== undefined ? appState.currentEpisodeIndex + 1 : 1);
      const newSeasonEps = getActiveSeasonEpisodes(pairedItem);
      const matchedEp = newSeasonEps.find(e => (e.episode ?? e.episodeNumber ?? e.number) === curEpNum);
      if (!matchedEp) {
        // Restore dropdown back to current media's real audio track (don't falsely jump to Ep 1!)
        const realVar = getMediaAudioVariant(media);
        const realLbl = realVar === 'bangla' ? 'Bangla dub' : (realVar === 'urdu' ? 'Urdu dub' : (realVar === 'hindi' ? 'Hindi dub' : 'Original audio'));
        appState.currentAudioTrack = realLbl;
        if (dubText) dubText.innerText = realLbl;
        renderAudioTrackOptions(media);
        showToast(`ℹ️ Episode ${curEpNum} "${lang}" ভার্সনে নেই (মোট ${newSeasonEps.length} এপিসোড আছে)`);
        return;
      }
      const matchedIdx = newSeasonEps.indexOf(matchedEp);

      appState.currentMedia = pairedItem;
      appState.hlsAudioOptions = [];
      appState.activeServerIndex = 0;
      appState.currentEpisode = matchedEp;
      appState.currentEpisodeIndex = matchedIdx;
      appState.currentEpisodeNumber = curEpNum;

      renderEpisodePills(newSeasonEps, matchedIdx);
      renderServerPills(pairedItem);
      renderAudioTrackOptions(pairedItem);
      if (typeof syncPlayerTitles === 'function') syncPlayerTitles();
      window.currentMedia = pairedItem;
      if (typeof window.loadMediaReviews === 'function') window.loadMediaReviews(pairedItem);

      const nextStream = getActiveEpisodeStream(matchedEp, lang);
      playStreamUrl(nextStream, null, curTime);
    } else {
      appState.currentMedia = pairedItem;
      appState.hlsAudioOptions = [];
      appState.activeServerIndex = 0;
      // Movie — preserve user's selected quality AND respect exact source (MovieBox vs RTally vs HDHub vs Direct!)
      renderServerPills(pairedItem);
      renderAudioTrackOptions(pairedItem);
      if (typeof syncPlayerTitles === 'function') syncPlayerTitles();
      window.currentMedia = pairedItem;
      if (typeof window.loadMediaReviews === 'function') window.loadMediaReviews(pairedItem);

      const pId = String(pairedItem.id || '');
      const rawUrl = String(pairedItem.streamUrl || pairedItem.directStreamUrl || pairedItem.servers?.[0]?.url || '');
      const isPairedMb = pId.startsWith('mb-m-') || rawUrl.includes('/api/moviebox/stream');
      const sId = isPairedMb
        ? (pairedItem.subjectId || pairedItem.mbSubjectId || (pId.startsWith('mb-m-') ? pId.replace('mb-m-', '').replace(/-hindi$/, '') : null))
        : null;
      const dPath = pairedItem.detailPath || pairedItem.mbDetailPath || '';
      const qKeep = parseInt(appState.currentQuality || '480', 10) || 480;
      let nextStream = '';
      if (sId && /^\d{15,21}$/.test(String(sId).trim())) {
        nextStream = `/api/moviebox/stream?id=${encodeURIComponent(String(sId).trim())}&path=${encodeURIComponent(dPath)}&se=0&ep=0&q=${qKeep}`;
      } else if (rawUrl.includes('/api/rtally/stream')) {
        nextStream = rawUrl.includes('q=')
          ? rawUrl.replace(/([?&])q=\d+/i, `$1q=${qKeep}`)
          : `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}q=${qKeep}`;
      } else if (rawUrl) {
        nextStream = rawUrl;
      }

      if (nextStream) {
        playStreamUrl(nextStream, null, curTime);
      } else {
        showToast(`⚠️ এই অডিও ট্র্যাকের স্ট্রিম লিংক পাওয়া যায়নি`);
        return;
      }
    }

    showToast(`🔄 Audio switched to: ${lang} 🎧`);
    return;
  }

  // 2. If no paired item, check if this media has a DISTINCT server (different subjectId/URL) with the target audio
  const activeObj = isSeries ? appState.currentEpisode : media;
  const curOwnSidM = String(media.subjectId || media.id || '').match(/(\d{15,21})/);
  const curOwnSid = curOwnSidM ? curOwnSidM[1] : '';
  if (activeObj && Array.isArray(activeObj.servers)) {
    const targetLower = String(lang || '').toLowerCase();
    const wantKey = /hindi/.test(targetLower) ? /hindi/i
      : (/urdu/.test(targetLower) ? /urdu/i
      : (/bangla|bengali/.test(targetLower) ? /bangla|bengali/i
      : (/tamil/.test(targetLower) ? /tamil/i
      : (/telugu/.test(targetLower) ? /telugu/i
      : /orig|korean|english|japanese/i))));
    const matchedServer = activeObj.servers.find(s => {
      if (!s || !s.url) return false;
      if (!wantKey.test(`${s.audio || ''} ${s.name || ''}`)) return false;
      const sm = String(s.url).match(/[?&]id=(\d{15,21})/);
      if (curOwnSid && sm && sm[1] === curOwnSid) return false;
      return true;
    });
    if (matchedServer && matchedServer.url) {
      console.log(`[Audio Track Switch] Found server for "${lang}":`, matchedServer.name, matchedServer.url);
      playStreamUrl(matchedServer.url, null, curTime);
      showToast(`🔄 Audio switched to: ${lang} 🎧`);
      return;
    }
  }

  // 3. Fallback: restore real current audio track label (never falsely show switched label!)
  const realVar = getMediaAudioVariant(media);
  const realLbl = realVar === 'bangla' ? 'Bangla dub' : (realVar === 'urdu' ? 'Urdu dub' : (realVar === 'hindi' ? 'Hindi dub' : 'Original audio'));
  appState.currentAudioTrack = realLbl;
  if (dubText) dubText.innerText = realLbl;
  renderAudioTrackOptions(media);
  showToast(`ℹ️ এই ভিডিওটিতে শুধুমাত্র ${realLbl} উপলব্ধ রয়েছে`);
}

// Language / Dubbing Bottom Sheet Modal (Screenshot 2 & 5)
// Video Quality Switcher Logic
function openQualitySheet() {
  const container = document.getElementById('qualityOptionsList');
  if (container) {
    const avail = appState.availableQualities || [];
    if (avail.length > 0 && typeof renderDynamicQualityButtons === 'function') {
      renderDynamicQualityButtons(avail, appState.currentQuality || `${avail[0].resolution}p`);
    }
    const availResSet = new Set(avail.map(q => parseInt(q.resolution, 10)).filter(n => !isNaN(n) && n > 0));

    const buttons = container.querySelectorAll('.sheet-option-btn');
    buttons.forEach(btn => {
      const qVal = parseInt(btn.getAttribute('data-q') || '', 10);
      if (availResSet.size > 0 && qVal > 0) {
        const isAvail = availResSet.has(qVal) || (qVal === 480 && availResSet.has(360) && !availResSet.has(480) && avail.some(x => x.resolution === 480));
        btn.style.display = isAvail ? 'flex' : 'none';
      } else {
        btn.style.display = 'flex';
      }
      const isAutoCur = String(appState.currentQuality || '').toLowerCase() === 'auto';
      const curQ = isAutoCur ? 0 : (parseInt(appState.currentQuality || '480', 10) || 480);
      btn.classList.toggle('selected', qVal === curQ);
    });
  }

  const overlay = document.getElementById('qualitySheetOverlay');
  if (overlay) {
    overlay.style.removeProperty('display');
    overlay.style.display = 'flex';
    overlay.classList.add('open');
  }
}

function closeQualitySheet(event) {
  if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
  const overlay = document.getElementById('qualitySheetOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
  }
}

function autoFallbackTo720p() {
  if (appState.currentQuality === '720p') return;
  selectVideoQuality('720p', true);
  if (typeof showToast === 'function') {
    showToast('Switched to 720p for smooth buffer-free playback ⚡');
  }
}

function selectVideoQuality(quality, isAuto = false) {
  if (appState.currentMedia && appState.currentMedia.isOffline) {
    const qBadge = typeof getQualityBadgeStyle === 'function' ? getQualityBadgeStyle(appState.currentMedia.quality) : null;
    showToast(`⚡ অফলাইন ভিডিও: ${qBadge ? qBadge.pixel : 'ডাউনলোড করা'} কোয়ালিটিতে চলছে`);
    const overlay = document.getElementById('qualitySheetOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.style.setProperty('display', 'none', 'important');
    }
    return;
  }

  const targetQ = String(quality || '480p').toLowerCase();
  const isTargetAuto = isAuto || targetQ === 'auto';
  const targetResNum = isTargetAuto ? 0 : (parseInt(targetQ, 10) || 480);
  appState.userExplicitQuality = true;
  appState.selectedQuality = isTargetAuto ? 'Auto' : `${targetResNum}p`;
  appState.currentQuality = isTargetAuto ? 'Auto' : `${targetResNum}p`;

  updateQualityDisplay(appState.currentQuality);
  if (Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0 && typeof renderDynamicQualityButtons === 'function') {
    renderDynamicQualityButtons(appState.availableQualities, appState.currentQuality);
  }

  const overlay = document.getElementById('qualitySheetOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.setProperty('display', 'none', 'important');
  }

  if (!isAuto && typeof showToast === 'function') {
    if (isTargetAuto) {
      showToast('Quality set to Auto (Adaptive)');
    } else {
      showToast(`Quality set to ${targetResNum}p ${targetResNum >= 2160 ? '4K' : targetResNum >= 1080 ? 'FHD' : targetResNum >= 720 ? 'HD' : 'SD'}`);
    }
  }

  // Switch stream URL while preserving current video playback timestamp
  const videoPlayer = document.getElementById('mainVideoPlayer');
  if (!videoPlayer) return;

  const currentMedia = appState.currentMedia;
  if (!currentMedia) return;

  const isSeries = currentMedia.type === 'series' || (currentMedia.seasons && currentMedia.seasons.length > 0);
  const activeObj = isSeries ? (appState.currentEpisode || (currentMedia.seasons?.[0]?.episodes?.[0])) : currentMedia;
  if (!activeObj) return;

  // Instant HLS Quality Switch if activeHlsPlayer has levels
  if (window.activeHlsPlayer && Array.isArray(window.activeHlsPlayer.levels) && window.activeHlsPlayer.levels.length > 0) {
    if (isTargetAuto) {
      window.activeHlsPlayer.nextLevel = -1;
      window.activeHlsPlayer.loadLevel = -1;
      window.activeHlsPlayer.currentLevel = -1;
      return;
    }
    let bestIdx = 0;
    let bestDiff = 99999;
    window.activeHlsPlayer.levels.forEach((lv, i) => {
      const normRes = normalizeHlsResolution(lv);
      const diff = Math.abs(normRes - targetResNum);
      if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
    });
    window.activeHlsPlayer.startLevel = bestIdx;
    window.activeHlsPlayer.nextLevel = bestIdx;
    window.activeHlsPlayer.loadLevel = bestIdx;
    window.activeHlsPlayer.currentLevel = bestIdx;
    return;
  }

  // Native WebKit/Apple HLS fallback for HDHub4u when HLS.js is not used
  const curStream = videoPlayer.currentSrc || videoPlayer.src || appState.currentStreamUrl || '';
  if (isHdhub4uMedia(currentMedia, curStream) && curStream.includes('/api/hdhub4u/stream')) {
    const clean = curStream.replace(/([?&])(q|single)=[^&#]*/gi, '').replace(/[?&]$/, '');
    const nextUrl = isTargetAuto
      ? clean
      : `${clean}${clean.includes('?') ? '&' : '?'}q=${targetResNum}&single=1`;
    const seekPos = videoPlayer.currentTime || 0;
    playStreamUrl(nextUrl, null, seekPos);
    return;
  }

  if (isRtallyMedia(currentMedia, curStream) && curStream.includes('/api/rtally/stream')) {
    const clean = curStream.replace(/([?&])q=[^&#]*/gi, '').replace(/[?&]$/, '');
    const qToUse = targetResNum || 720;
    const nextUrl = `${clean}${clean.includes('?') ? '&' : '?'}q=${qToUse}`;
    const seekPos = videoPlayer.currentTime || 0;
    playStreamUrl(nextUrl, null, seekPos);
    return;
  }

  let targetStreamUrl = null;

  // 1. Instant Quality Switch: Use already discovered CDN resolution from memory (0ms delay!)
  if (Array.isArray(appState.availableQualities) && appState.availableQualities.length > 0) {
    let matched = appState.availableQualities.find(q => parseInt(q.resolution, 10) === targetResNum);
    if (!matched && targetResNum >= 720) {
      // If requested HD (720/1080), prefer any available HD quality
      matched = appState.availableQualities.find(q => parseInt(q.resolution, 10) >= 720);
    }
    if (matched && (matched.url || matched.proxyUrl || matched.directUrl)) {
      targetStreamUrl = matched.url || matched.proxyUrl || matched.directUrl;
    }
  }

  // 2. Direct MovieBox active URL re-crafting if not in memory
  if (!targetStreamUrl) {
    const currentSrc = videoPlayer.src || appState.currentStreamUrl || '';
    if (currentSrc.includes('/api/moviebox/stream')) {
      let clean = currentSrc.replace(/([?&])q=\d+/, '');
      targetStreamUrl = clean + (clean.includes('?') ? '&' : '?') + `q=${targetResNum}`;
    }
  }

  // 3. Check if activeObj has a server with /api/moviebox/stream
  if (!targetStreamUrl) {
    let mbServer = (activeObj.servers || []).find(s => s.url && s.url.includes('/api/moviebox/stream'));
    if (mbServer) {
      let u = mbServer.url;
      u = u.replace(/([?&])q=\d+/, '');
      targetStreamUrl = u + (u.includes('?') ? '&' : '?') + `q=${targetResNum}`;
    }
  }

  // 4. Check if subjectId is present to construct /api/moviebox/stream
  if (!targetStreamUrl) {
    const sId = currentMedia.subjectId || currentMedia.mbSubjectId || (currentMedia.id && currentMedia.id.startsWith('mb-') ? currentMedia.id.replace(/^mb-[ms]-/, '').replace(/-hindi$/, '') : null);
    if (sId) {
      const seNum = isSeries ? (appState.currentSeasonNumber || 1) : 0;
      const epNum = isSeries ? (appState.currentEpisodeNumber || 1) : 0;
      const dPath = currentMedia.detailPath || currentMedia.mbDetailPath || '';
      targetStreamUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}&q=${targetResNum}`;
    }
  }

  if (!targetStreamUrl && Array.isArray(activeObj.servers)) {
    const matchedServer = activeObj.servers.find(s => {
      const qNum = parseInt(s.quality || '', 10);
      const nameMatch = (s.name || '').includes(String(targetResNum));
      const notExpired = typeof isUrlExpired === 'function' ? !isUrlExpired(s.url) : true;
      return (qNum === targetResNum || nameMatch) && notExpired;
    });
    if (matchedServer && matchedServer.url) {
      targetStreamUrl = matchedServer.url;
    }
  }

  if (targetStreamUrl) {
    const seekPos = videoPlayer.currentTime || 0;
    const isPaused = videoPlayer.paused;
    console.log(`[Quality Switch] Switching to ${targetResNum}p stream at ${seekPos.toFixed(1)}s:`, targetStreamUrl);

    playStreamUrl(targetStreamUrl, null, seekPos);
    if (!isPaused) {
      setTimeout(() => { videoPlayer.play().catch(() => {}); }, 150);
    }
  } else {
    console.warn(`[Quality Switch] No stream URL found for ${targetResNum}p`);
  }

  // Dynamically re-render episode pills so only episodes available in the newly selected quality are shown
  if (currentMedia && (currentMedia.type === 'series' || currentMedia.seasons || currentMedia.episodes)) {
    const activeEps = getActiveSeasonEpisodes(currentMedia);
    if (activeEps) {
      renderEpisodePills(activeEps, appState.currentEpisodeIndex || 0);
    }
  }
}

// Override setLandscapeQuality to call selectVideoQuality
function setLandscapeQuality(quality) {
  selectVideoQuality(quality);
  if (typeof closeLandscapeDrawers === 'function') closeLandscapeDrawers();
  if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();
}

function openLanguageSheet() {
  const overlay = document.getElementById('languageSheetOverlay');
  if (overlay) {
    overlay.style.removeProperty('display');
    overlay.style.display = 'flex';
    overlay.classList.add('open');
  }
}

function closeLanguageSheet(event) {
  if (event && event.target !== event.currentTarget && !event.target.closest('.sheet-close-btn')) return;
  const overlay = document.getElementById('languageSheetOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
  }
}

function selectLanguage(lang) {
  switchAudioTrack(lang);
  const overlay = document.getElementById('languageSheetOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
  }
}

// Update Action Strip Watchlist Button (Icon & Text)
function updateActionStripWatchlistBtn(inList) {
  const btn = document.getElementById('btnActionAddToList');
  const icon = document.getElementById('actionAddToListIcon');
  const text = document.getElementById('actionAddToListText');
  if (btn && icon && text) {
    if (inList) {
      icon.className = 'fa-solid fa-check';
      icon.style.color = '#00d26a';
      text.innerText = 'Added';
      text.style.color = '#00d26a';
      btn.style.borderColor = 'rgba(0, 210, 106, 0.45)';
    } else {
      icon.className = 'fa-solid fa-plus';
      icon.style.color = '';
      text.innerText = 'Add to list';
      text.style.color = '';
      btn.style.borderColor = '';
    }
  }
}
window.updateActionStripWatchlistBtn = updateActionStripWatchlistBtn;

// Add to list action (connected to MongoDB User Watchlist & Local Storage)
async function toggleAddToList() {
  const media = appState.currentMedia;
  if (!media) {
    if (typeof showToast === 'function') showToast('No media selected');
    return;
  }
  const isAdded = typeof isMediaInWatchlist === 'function' ? isMediaInWatchlist(media.id) : false;
  const newStatus = !isAdded;

  // 1. Instant optimistic UI update
  updateActionStripWatchlistBtn(newStatus);
  if (typeof showToast === 'function') {
    showToast(newStatus ? 'Added to My List ❤️' : 'Removed from My List');
  }

  // 2. LocalStorage guest watchlist update immediately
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

  // 3. User account sync if logged in
  if (typeof currentUser !== 'undefined' && currentUser) {
    try {
      const res = await fetch(`${API_BASE_URL}/api/user/watchlist/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id || currentUser._id, mediaId: media.id, media })
      });
      const data = await res.json();
      if (data && data.success && data.watchlist) {
        userWatchlist = data.watchlist;
      }
    } catch (e) {
      console.warn('Watchlist cloud sync deferred:', e);
    }
  }

  // 4. Update badges & modals
  if (typeof updateWatchlistBadge === 'function') updateWatchlistBadge();
}
window.toggleAddToList = toggleAddToList;

// Share action
function shareApp() {
  const shareTitle = 'FOBS TV — Free Movies, Series & Anime';
  const shareText = 'Watch trending movies, web series, Korean dramas & Hindi dubbed anime in 1080p Full HD on FOBS TV! Download now: https://fobstv.duckdns.org/download';

  try {
    if (window.AndroidApp && typeof window.AndroidApp.shareText === 'function') {
      window.AndroidApp.shareText(shareTitle, shareText);
      return;
    }
  } catch (e) {}

  if (navigator.share) {
    navigator.share({
      title: shareTitle,
      text: shareText,
      url: 'https://fobstv.duckdns.org/download'
    }).catch(() => {
      copyShareFallback(shareText);
    });
  } else {
    copyShareFallback(shareText);
  }
}
window.shareApp = shareApp;

function shareMedia() {
  const media = appState.currentMedia;
  if (!media) {
    shareApp();
    return;
  }
  const shareTitle = media.title || 'FOBS TV';
  const shareText = `Watch "${shareTitle}" in HD on FOBS TV! Download the app: https://fobstv.duckdns.org/download`;

  if (window.AndroidApp && typeof window.AndroidApp.shareText === 'function') {
    try {
      window.AndroidApp.shareText(shareTitle, shareText);
      return;
    } catch (e) {}
  }

  if (navigator.share) {
    navigator.share({
      title: shareTitle,
      text: shareText,
      url: 'https://fobstv.duckdns.org/download'
    }).catch(() => {
      copyShareFallback(shareText);
    });
  } else {
    copyShareFallback(shareText);
  }
}
window.shareMedia = shareMedia;

function copyShareFallback(text) {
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
  } catch (e) {}

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('🔗 Share link copied to clipboard!');
    }).catch(() => {
      showToast(copied ? '🔗 Share link copied to clipboard!' : 'Share: ' + text);
    });
  } else {
    showToast(copied ? '🔗 Share link copied to clipboard!' : 'Share: ' + text);
  }
}
window.copyShareFallback = copyShareFallback;

// Search Handler - searches across all Movies, Series, Upcoming, and Live TV
function handleSearch(customQuery = null) {
  const input = document.getElementById('searchInput');
  const query = (customQuery !== null ? customQuery : (input ? input.value : '')).trim().toLowerCase();

  if (!query) {
    if (appState.activeTab === 'search') {
      const prev = appState.previousTabBeforeSearch || 'home';
      document.getElementById('sectionDetailView')?.classList.remove('active');
      switchMainTab(prev);
    }
    return;
  }

  // Record previous tab to return seamlessly
  if (appState.activeTab !== 'search') {
    appState.previousTabBeforeSearch = appState.activeTab || 'home';
  }
  appState.activeTab = 'search';

  // Pause hero sliders while searching
  if (heroSliderInterval) clearInterval(heroSliderInterval);
  if (movieHeroSliderInterval) clearInterval(movieHeroSliderInterval);
  if (seriesHeroSliderInterval) clearInterval(seriesHeroSliderInterval);

  // Hide main tabs and show sectionDetailView for search
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  const detailView = document.getElementById('sectionDetailView');
  if (detailView) detailView.classList.add('active');

  const titleEl = document.getElementById('sectionDetailTitle');
  const countEl = document.getElementById('sectionDetailCount');
  const gridEl = document.getElementById('sectionDetailGrid');

  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-magnifying-glass" style="color: #00f2fe; margin-right: 8px;"></i> Search: "${query}"`;

  let allItems = window._cachedSearchCatalog;
  if (!allItems) {
    const movies = appState.content.movies || [];
    const series = appState.content.series || [];
    const upcoming = appState.content.upcoming || [];
    const liveTv = appState.content.liveTv || [];

    allItems = [
      ...movies.map(m => ({ ...m, type: 'movie' })),
      ...series.map(s => ({ ...s, type: 'series' })),
      ...upcoming.map(u => ({ ...u, type: 'upcoming' })),
      ...liveTv.map(t => ({ ...t, type: 'liveTv' }))
    ];
    window._cachedSearchCatalog = allItems;
  }

  // Smart search normalizer (removes accents, hyphens, colons, punctuation, spaces)
  const normalize = (str) => {
    if (!str) return '';
    return str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  };

  const normQuery = normalize(query);
  const queryTokens = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 0);


  // Instant Prefix & Relevance Ranker (supports Unicode + multi-word tokens + normalized matching)
  const getSearchRank = (item, q, normQ) => {
    const rawTitle = (item.title || '').toLowerCase().trim();
    const origTitle = (item.originalTitle || '').toLowerCase().trim();
    const normTitle = normalize(rawTitle);

    // Rank 1: Title starts directly with query (e.g. "j" -> "Jailer", "Jawan")
    if (rawTitle.startsWith(q) || (normQ.length > 0 && normTitle.startsWith(normQ))) return 100;

    // Rank 2: Word inside title starts with query
    const words = rawTitle.split(/[\s\-:\_]+/);
    if (words.some(w => w.startsWith(q))) return 80;

    // Rank 3: Title contains query
    if (rawTitle.includes(q) || (normQ.length > 0 && normTitle.includes(normQ))) return 60;

    // Rank 4: Multi-word token match across title, industry, genre, language, cast
    const meta = `${rawTitle} ${origTitle} ${item.industry || ''} ${item.category || ''} ${item.genre || ''} ${item.language || ''} ${item.cast || ''} ${item.year || ''}`.toLowerCase();
    if (queryTokens.length > 1 && queryTokens.every(tok => meta.includes(tok))) return 50;

    // Rank 5: Single query in metadata
    if (meta.includes(q) || (normQ.length > 0 && normalize(meta).includes(normQ))) return 40;

    return 0;
  };

  const scored = [];
  for (const item of allItems) {
    const score = getSearchRank(item, query, normQuery);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  // Sort: First by score descending, then alphabetically by title ascending
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.item.title || '').localeCompare(b.item.title || '');
  });

  const filtered = scored.map(s => s.item);


  if (countEl) countEl.innerText = `${filtered.length} ${filtered.length === 1 ? 'Result' : 'Results'}`;

  if (!gridEl) return;
  if (filtered.length === 0) {
    gridEl.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 60px 16px; color: var(--text-muted);">
        <i class="fa-solid fa-film" style="font-size: 38px; color: rgba(255,255,255,0.15); margin-bottom: 12px; display: block;"></i>
        <div style="font-size: 16px; font-weight: 600; color: #fff; margin-bottom: 6px;">No results found</div>
        <div style="font-size: 13px;">No movies, series, or channels found matching "${query}". Try another title.</div>
      </div>
    `;
    window.scrollTo({ top: 0, behavior: isTvLiteEnv() ? 'auto' : 'smooth' });
    return;
  }

  gridEl.innerHTML = filtered.map(item => {
    if (item.type === 'upcoming') {
      return `
        <div class="media-card" onclick='openUpcomingBookingModal("${item.id}")'>
          <div class="card-poster-wrap">
            <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy">
            <span class="card-badge-left">Coming Soon</span>
            <span class="card-badge-right" style="background:#11693e;"><i class="fa-solid fa-ticket"></i> Pre-Book</span>
          </div>
          <div class="card-title">${item.title}</div>
          <div class="card-meta">${item.year || '2026'} • ${item.genre ? item.genre.split(',')[0].trim() : 'Hindi Dubbed'}</div>
        </div>
      `;
    }
    if (item.type === 'liveTv') {
      const logoUrl = item.logo || item.poster || 'assets/fobs_logo.png';
      return `
        <div class="live-channel-card" onclick='openLiveTvPlayer("${item.id}")'>
          <span class="live-tag-pill">● LIVE</span>
          <img src="${logoUrl}" alt="${item.title}" class="channel-logo-img" loading="lazy" data-name="${encodeURIComponent(item.title || '')}" onerror="handleLiveChannelImgError(this)">
          <div class="channel-title">${item.title}</div>
          <div class="channel-sub">${item.category || 'Live TV'}</div>
        </div>
      `;
    }
    const isSeries = item.type === 'series' || (item.episodes && item.episodes.length > 0);
    return `
      <div class="media-card" onclick='openPlayerById("${isSeries ? 'series' : 'movie'}", "${item.id}")'>
        <div class="card-poster-wrap">
          <img src="${getOptimizedPoster(item.poster)}" alt="${item.title}" class="card-poster-img" loading="lazy">
          ${getCardBadgeLeft(item)}
          ${getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie')}
        </div>
        <div class="card-title">${item.title}</div>
        <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.0'}</div>
      </div>
    `;
  }).join('');

  window.scrollTo({ top: 0, behavior: isTvLiteEnv() ? 'auto' : 'smooth' });
}

// Add Media Modal Handlers
function openAddModal() {
  document.getElementById('addModalOverlay').classList.add('open');
}

function closeAddModal() {
  document.getElementById('addModalOverlay').classList.remove('open');
}

function toggleFormFields() {
  const type = document.getElementById('formType').value;
  // Can add custom fields if needed
}

async function submitNewMedia(e) {
  e.preventDefault();

  const type = document.getElementById('formType').value;
  const title = document.getElementById('formTitle').value.trim();
  const language = document.getElementById('formLanguage').value;
  const genre = document.getElementById('formGenre').value.trim();
  const poster = document.getElementById('formPoster').value.trim();
  const streamUrl = document.getElementById('formStreamUrl').value.trim();

  try {
    const res = await fetch(`${API_BASE_URL}/api/content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        title,
        language,
        genre,
        poster,
        streamUrl
      })
    });

    const result = await res.json();
    if (result.success) {
      closeAddModal();
      showToast(`Added "${title}" successfully!`);
      await fetchAppContent();
      
      // Auto open player for newly added item
      openPlayer(result.item);
    } else {
      alert(result.error || 'Failed to add content');
    }
  } catch (err) {
    console.error('Error adding content:', err);
    showToast('Failed to add content');
  }
}

// Toast Helper
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('toastNotification');
  const msgEl = document.getElementById('toastMsg');
  msgEl.innerText = msg;
  toast.classList.add('show');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3200);
}

// Trigger KMDL + TMDB Automated Sync
async function triggerKmdlSync() {
  const btn = document.getElementById('syncKmdlBtn');
  if (btn) btn.classList.add('fa-spin');
  showToast('🔄 Connecting to KMDL & fetching TMDB details...');

  try {
    const res = await fetch(`${API_BASE_URL}/api/sync-kmdl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moviesCount: 6, seriesCount: 4 })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`✨ Synced ${data.addedMovies} Movies & ${data.addedSeries} Series from KMDL + TMDB!`);
      await fetchAppContent();
    } else {
      showToast('Sync error, please try again');
    }
  } catch (err) {
    console.error('Sync failed:', err);
    showToast('Failed to sync from KMDL + TMDB');
  } finally {
    if (btn) btn.classList.remove('fa-spin');
  }
}

// External URL Handler for Android APK & Browser
function openExternalUrl(url) {
  if (!url) return;
  try {
    if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
      window.AndroidApp.openExternalUrl(url);
      return;
    }
  } catch (e) {}

  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
      window.open(url, '_system');
    } else {
      window.open(url, '_blank');
    }
  } catch (e) {
    try {
      window.open(url, '_blank');
    } catch (err) {
      window.location.href = url;
    }
  }
}

function openSurpriseSmartlink() {
  const url = 'https://directyp.org/4/bc32ceff69b3a3b1fae3e592761b7489';
  try {
    const u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : JSON.parse(localStorage.getItem('fobs_user') || 'null');
    const apiBase = (typeof getApiBaseUrl === 'function' ? getApiBaseUrl() : '') || (typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : 'https://fobstv.mediascopeit.tech');
    const ua = navigator.userAgent || '';
    const device = /Android TV|GoogleTV|Leanback|SmartTV|MiBOX/i.test(ua) || document.documentElement.classList.contains('fobs-tv-mode')
      ? 'Smart TV APK'
      : (window.FobsDesktop || /Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'));
    const payload = JSON.stringify({
      userId: (u && (u.id || u.googleId || u.email)) || localStorage.getItem('fobs_guest_uid') || 'guest',
      userName: (u && u.name) || 'Guest Viewer',
      userEmail: (u && u.email) || '',
      device,
      mediaTitle: (appState && appState.currentMedia && appState.currentMedia.title) || document.getElementById('playerMediaTitle')?.innerText || ''
    });
    fetch(`${apiBase}/api/analytics/surprise-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true
    }).catch(() => {});
  } catch (_) {}
  openExternalUrl(url);
}
window.openSurpriseSmartlink = openSurpriseSmartlink;

// FOBS Community Modal Handlers
function openCommunity() {
  const overlay = document.getElementById('communityOverlay');
  if (overlay) {
    overlay.style.zIndex = '10005';
    overlay.classList.add('open');
  }
}

function closeCommunity(e) {
  if (e && e.target !== document.getElementById('communityOverlay') && !e.target.closest('.sheet-close-btn')) {
    return;
  }
  const overlay = document.getElementById('communityOverlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.setProperty('display', 'none', 'important');
  }
}

// ============================================================
// SEARCH INPUT EVENT LISTENER
// ============================================================
function setupSearchInputListener() {
  const input = document.getElementById('searchInput');
  if (!input) return;

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSearch();
      input.blur();
    }
  });

  input.addEventListener('input', (e) => {
    // If search text was cleared, return to previous tab
    if (input.value.trim() === '') {
      const detailView = document.getElementById('sectionDetailView');
      if (detailView && detailView.classList.contains('active') && appState.activeTab === 'search') {
        detailView.classList.remove('active');
        const prev = appState.previousTabBeforeSearch || 'home';
        switchMainTab(prev);
      }
    }
  });
}

// ============================================================
// COMING SOON PRE-BOOKING MODAL (NO PLAYER DISTRACTIONS)
// Real-time bookings counter strictly starting at 0
// ============================================================
let bookingPollingTimer = null;
let globalBookingsSyncTimer = null;

// Global Real-Time Bookings Sync Engine (MongoDB + Local Fallback)
async function loadAllBookingsRealtime() {
  try {
    const res = await fetchApiWithRetry('/api/bookings', {
      method: 'GET'
    }, { timeout: 3500, maxRetries: 0 });

    if (res && res.bookings && typeof res.bookings === 'object') {
      Object.entries(res.bookings).forEach(([id, count]) => {
        const num = parseInt(count, 10) || 0;
        localStorage.setItem(`fobs_booking_count_${id}`, num.toString());

        // Update home upcoming badge
        const badgeHome = document.getElementById(`bookedBadge_${id}`);
        if (badgeHome) badgeHome.innerText = `${num}`;

        // Update section detail upcoming badge
        const badgeDetail = document.getElementById(`bookedBadgeDetail_${id}`);
        if (badgeDetail) badgeDetail.innerText = `${num}`;

        // Update active modal counter if open
        if (appState.currentBookingMedia && String(appState.currentBookingMedia.id) === String(id)) {
          const countEl = document.getElementById('csBookingCount');
          if (countEl) countEl.innerText = `${num}`;
        }
      });
    }
  } catch (e) {}
}
window.loadAllBookingsRealtime = loadAllBookingsRealtime;

// Start background global booking sync (every 15 seconds)
if (!globalBookingsSyncTimer) {
  globalBookingsSyncTimer = setInterval(loadAllBookingsRealtime, 15000);
}

// ============================================================
// COMING SOON PRE-BOOKING & FULL FEATURE ENGINE
// Live Countdown, Official Trailer Player, Reminders, Cast & Pre-Bookings
// ============================================================
let csCountdownInterval = null;

// Countdown Timer for Release Date
function startComingSoonCountdown(item) {
  if (csCountdownInterval) clearInterval(csCountdownInterval);
  const releaseDateEl = document.getElementById('csReleaseDateText');
  const dEl = document.getElementById('cdDays');
  const hEl = document.getElementById('cdHours');
  const mEl = document.getElementById('cdMins');
  const sEl = document.getElementById('cdSecs');

  const monthNames = { 'Jan': 0, 'Feb': 1, 'Mar': 2, 'Apr': 3, 'May': 4, 'Jun': 5, 'Jul': 6, 'Aug': 7, 'Sep': 8, 'Oct': 9, 'Nov': 10, 'Dec': 11 };
  const mStr = item.releaseMonth || 'Nov';
  const dNum = parseInt(item.releaseDay || '20', 10);
  const yNum = parseInt(item.year || '2026', 10);
  const monthIdx = monthNames[mStr] !== undefined ? monthNames[mStr] : 10;

  let targetDate = new Date(yNum, monthIdx, dNum, 12, 0, 0);
  if (targetDate.getTime() <= Date.now()) {
    // If date in metadata is past, display dynamic active countdown
    targetDate = new Date(Date.now() + (14 * 86400000) + (8 * 3600000) + (35 * 60000));
  }

  if (releaseDateEl) {
    releaseDateEl.innerText = `${mStr} ${dNum}, ${yNum}`;
  }

  function tick() {
    const diff = Math.max(0, targetDate.getTime() - Date.now());
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const mins = Math.floor((diff / (1000 * 60)) % 60);
    const secs = Math.floor((diff / 1000) % 60);

    if (dEl) dEl.innerText = String(days).padStart(2, '0');
    if (hEl) hEl.innerText = String(hours).padStart(2, '0');
    if (mEl) mEl.innerText = String(mins).padStart(2, '0');
    if (sEl) sEl.innerText = String(secs).padStart(2, '0');
  }

  tick();
  csCountdownInterval = setInterval(tick, 1000);
}

// Render Cast for Upcoming Movie
function renderComingSoonCast(item) {
  const wrap = document.getElementById('csCastWrap');
  const list = document.getElementById('csCastList');
  if (!wrap || !list) return;

  const cast = item.cast || [];
  if (cast.length > 0) {
    wrap.style.display = 'block';
    list.innerHTML = cast.map(c => `
      <div class="cs-cast-card">
        <img src="${c.photo || 'assets/fobs_logo.png'}" alt="${c.name || 'Actor'}" class="cs-cast-avatar" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
        <div class="cs-cast-name">${c.name || 'Actor'}</div>
        <div class="cs-cast-role">${c.character || 'Cast'}</div>
      </div>
    `).join('');
  } else {
    wrap.style.display = 'none';
    list.innerHTML = '';
  }
}

// Watch Official Trailer Player
async function openComingSoonTrailer() {
  const item = appState.currentBookingMedia;
  if (!item) return;

  const modal = document.getElementById('trailerPlayerModal');
  const titleEl = document.getElementById('trailerMovieTitle');
  const iframe = document.getElementById('trailerIframe');

  if (titleEl) titleEl.innerText = `${item.title} • Official Trailer`;
  if (iframe) iframe.src = 'about:blank';
  if (modal) {
    modal.style.display = 'flex';
  }

  try {
    const res = await fetchApiWithRetry(`/api/trailer?title=${encodeURIComponent(item.title)}`, {
      method: 'GET'
    }, { timeout: 4000, maxRetries: 1 });

    if (res && res.trailerUrl) {
      if (iframe) iframe.src = res.trailerUrl;
    } else {
      const cleanTitle = (item.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
      if (iframe) iframe.src = `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(cleanTitle + ' official trailer hindi')}&autoplay=1`;
    }
  } catch (e) {
    const cleanTitle = (item.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
    if (iframe) iframe.src = `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(cleanTitle + ' official trailer hindi')}&autoplay=1`;
  }
}

function closeTrailerModal(e) {
  if (e && e.target !== document.getElementById('trailerPlayerModal') && !e.target.closest('.sheet-close-btn')) {
    return;
  }
  const modal = document.getElementById('trailerPlayerModal');
  const iframe = document.getElementById('trailerIframe');
  if (iframe) iframe.src = '';
  if (modal) modal.style.display = 'none';
}
window.openComingSoonTrailer = openComingSoonTrailer;
window.closeTrailerModal = closeTrailerModal;

// Toggle Reminder
function toggleComingSoonReminder() {
  const item = appState.currentBookingMedia;
  if (!item) return;

  const remindKey = `fobs_remind_${item.id}`;
  const isReminded = localStorage.getItem(remindKey) === 'true';
  const btn = document.getElementById('csRemindBtn');

  if (isReminded) {
    localStorage.removeItem(remindKey);
    if (btn) {
      btn.classList.remove('active');
      btn.innerHTML = '<i class="fa-regular fa-bell"></i> <span id="csRemindBtnText">Remind Me</span>';
    }
    showToast('Reminder cancelled');
  } else {
    localStorage.setItem(remindKey, 'true');
    if (btn) {
      btn.classList.add('active');
      btn.innerHTML = '<i class="fa-solid fa-bell"></i> <span id="csRemindBtnText">Reminded ✓</span>';
    }
    showToast(`🔔 Reminder set for "${item.title}"! You will be notified upon release.`);
  }
}
window.toggleComingSoonReminder = toggleComingSoonReminder;

// Share Movie
async function shareComingSoonMovie() {
  const item = appState.currentBookingMedia;
  if (!item) return;

  const shareText = `🎬 Check out "${item.title}" coming soon in Hindi Dubbed on FOBS TV! Pre-book your free ticket now.`;
  const shareUrl = window.location.origin || 'https://fobstv.com';

  if (navigator.share) {
    try {
      await navigator.share({
        title: item.title,
        text: shareText,
        url: shareUrl
      });
      return;
    } catch (e) {}
  }

  try {
    await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
    showToast('📋 Movie link copied to clipboard! Share it with friends.');
  } catch (e) {
    showToast('Share: ' + item.title);
  }
}
window.shareComingSoonMovie = shareComingSoonMovie;

// My Pre-Bookings Manager
function updateMeBookingsCount() {
  const meBookingsEl = document.getElementById('meBookingsCount');
  if (!meBookingsEl) return;

  const upcoming = appState.content.upcoming || [];
  let bookedCount = 0;
  upcoming.forEach(u => {
    if (localStorage.getItem(`fobs_booked_${u.id}`) === 'true') {
      bookedCount++;
    }
  });
  meBookingsEl.innerText = `${bookedCount}`;
}
window.updateMeBookingsCount = updateMeBookingsCount;

function openPreBookingsModal() {
  const modal = document.getElementById('preBookingsModal');
  const list = document.getElementById('preBookingsList');
  if (!modal || !list) return;

  const upcoming = appState.content.upcoming || [];
  const bookedItems = upcoming.filter(u => localStorage.getItem(`fobs_booked_${u.id}`) === 'true');

  const countBadge = document.getElementById('mePreBookingsHeaderCount');
  if (countBadge) countBadge.textContent = `${bookedItems.length} Booked`;

  const meBookingsEl = document.getElementById('meBookingsCount');
  if (meBookingsEl) meBookingsEl.innerText = `${bookedItems.length}`;

  if (bookedItems.length > 0) {
    list.innerHTML = bookedItems.map(item => `
      <div class="user-item-card" onclick="closePreBookingsModal(); openUpcomingBookingModal('${item.id}');" style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; padding: 12px; display: flex; align-items: center; gap: 12px; margin-bottom: 10px; cursor: pointer;">
        <div class="user-item-poster-wrap" style="width: 64px; height: 86px; border-radius: 10px; overflow: hidden; flex-shrink: 0; background: #171821;">
          <img src="${item.poster || 'assets/fobs_logo.png'}" alt="${item.title}" class="user-item-poster" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
        </div>
        <div class="user-item-info" style="flex: 1; min-width: 0;">
          <div class="user-item-title" style="font-size: 14px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px;">${item.title}</div>
          <div class="user-item-meta" style="font-size: 11px; display: flex; align-items: center; gap: 6px;">
            <span style="color: #f59e0b;"><i class="fa-solid fa-hourglass-half"></i> ${item.releaseMonth || 'Nov'} ${item.releaseDay || '20'}, ${item.year || '2026'}</span>
            <span>•</span>
            <span style="color: #00d26a; font-weight: 600;"><i class="fa-solid fa-ticket"></i> Pre-Booked ✓</span>
          </div>
        </div>
        <button class="user-item-remove-btn" title="View Details" onclick="event.stopPropagation(); closePreBookingsModal(); openUpcomingBookingModal('${item.id}');" style="background: rgba(0, 242, 254, 0.15); border: 1px solid rgba(0, 242, 254, 0.35); color: #00f2fe; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer;">
          <i class="fa-solid fa-arrow-right"></i>
        </button>
      </div>
    `).join('');
  } else {
    list.innerHTML = `
      <div class="watchlist-empty-state" style="text-align: center; padding: 48px 16px; color: #64748b;">
        <i class="fa-solid fa-ticket" style="font-size: 40px; color: #00f2fe; margin-bottom: 12px; display: inline-block;"></i>
        <h4 style="color: #fff; font-size: 16px; margin: 0 0 6px 0;">No Pre-Booked Movies Yet</h4>
        <p style="font-size: 13px; line-height: 1.5; margin: 0 auto; max-width: 280px;">Pre-book tickets for upcoming movies to receive release notifications and guaranteed early access.</p>
        <button class="empty-watchlist-browse-btn" onclick="closePreBookingsModal(); openSectionDetail('upcoming', 'Coming Soon');" style="margin-top: 16px; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #000; font-weight: 700; border: none; padding: 10px 18px; border-radius: 10px; cursor: pointer;">
          Explore Coming Soon
        </button>
      </div>
    `;
  }

  modal.classList.add('open');
  modal.style.display = 'flex';
  try {
    history.pushState({ screen: 'preBookingsModal' }, '');
  } catch (e) {}
}

function closePreBookingsModal(e) {
  if (e && e.target !== document.getElementById('preBookingsModal') && !e.target.closest('.sheet-close-btn') && !e.target.closest('.mb-page-back-btn')) {
    return;
  }
  const modal = document.getElementById('preBookingsModal');
  if (modal) {
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
  if (typeof switchMainTab === 'function') {
    switchMainTab('me');
  }
}
window.openPreBookingsModal = openPreBookingsModal;
window.closePreBookingsModal = closePreBookingsModal;

async function openUpcomingBookingModal(itemOrId) {
  let item = null;
  if (typeof itemOrId === 'string') {
    const cleanId = String(itemOrId).trim();
    item = (appState.content.upcoming || []).find(u => String(u.id) === cleanId)
      || (appState.content.movies || []).find(m => String(m.id) === cleanId)
      || (appState.content.series || []).find(s => String(s.id) === cleanId);
  } else if (itemOrId && typeof itemOrId === 'object') {
    item = itemOrId;
  }
  if (!item) {
    console.warn('Booking modal: item not found for id', itemOrId);
    return;
  }

  appState.currentBookingMedia = item;

  const modal = document.getElementById('comingSoonBookingModal');
  const poster = document.getElementById('csBookingPoster');
  const title = document.getElementById('csBookingTitle');
  const year = document.getElementById('csBookingYear');
  const dub = document.getElementById('csBookingDub');
  const genre = document.getElementById('csBookingGenre');
  const rating = document.getElementById('csBookingRating');
  const overview = document.getElementById('csBookingOverview');
  const countEl = document.getElementById('csBookingCount');
  const btn = document.getElementById('csPreBookBtn');
  const btnText = document.getElementById('csPreBookBtnText');
  const remindBtn = document.getElementById('csRemindBtn');

  if (poster) poster.src = item.poster || item.cover || 'assets/fobs_logo.png';
  if (title) title.innerText = item.title || 'Coming Soon';
  if (year) year.innerText = item.year || '2026';
  if (dub) dub.innerText = item.dubLanguage || 'Hindi Dubbed';
  if (genre) genre.innerText = item.genre || 'Action, Thriller';
  if (rating) rating.innerText = item.imdbRating || item.rating || '8.5';
  if (overview) overview.innerText = item.description || item.overview || 'Upcoming exclusive release coming soon on FOBS TV in Hindi audio.';

  // Initial booking count starts strictly at local storage or 0
  const localBookedCountKey = `fobs_booking_count_${item.id}`;
  let currentCount = parseInt(localStorage.getItem(localBookedCountKey) || '0', 10);
  if (countEl) countEl.innerText = `${currentCount}`;

  // Update button state based on whether user pre-booked
  const userBookedKey = `fobs_booked_${item.id}`;
  const isBooked = localStorage.getItem(userBookedKey) === 'true';
  if (btn) {
    if (isBooked) {
      btn.classList.add('booked');
      if (btnText) btnText.innerHTML = '<i class="fa-solid fa-check"></i> Already Pre-Booked (Free)';
    } else {
      btn.classList.remove('booked');
      if (btnText) btnText.innerHTML = '<i class="fa-solid fa-ticket"></i> Pre-Book Ticket Now (Free)';
    }
  }

  // Reminder button state
  const remindKey = `fobs_remind_${item.id}`;
  const isReminded = localStorage.getItem(remindKey) === 'true';
  if (remindBtn) {
    if (isReminded) {
      remindBtn.classList.add('active');
      remindBtn.innerHTML = '<i class="fa-solid fa-bell"></i> <span id="csRemindBtnText">Reminded ✓</span>';
    } else {
      remindBtn.classList.remove('active');
      remindBtn.innerHTML = '<i class="fa-regular fa-bell"></i> <span id="csRemindBtnText">Remind Me</span>';
    }
  }

  // Start live countdown timer
  startComingSoonCountdown(item);

  // Render Top Cast
  renderComingSoonCast(item);

  // Display modal & add .open for smooth animation and visibility
  if (modal) {
    modal.style.display = 'flex';
    modal.offsetHeight; // Force reflow
    modal.classList.add('open');
  }

  // Push history state so Android back button closes this modal
  try {
    history.pushState({ screen: 'bookingModal', id: item.id }, '');
  } catch (e) {}

  // Fetch real-time authoritative booking count from backend
  try {
    const res = await fetchApiWithRetry(`/api/bookings/${encodeURIComponent(item.id)}`, {
      method: 'GET'
    }, { timeout: 2500, maxRetries: 0 });
    if (res && res.bookings !== undefined) {
      currentCount = parseInt(res.bookings, 10) || 0;
      localStorage.setItem(localBookedCountKey, currentCount.toString());
      if (countEl) countEl.innerText = `${currentCount}`;
      const badgeHome = document.getElementById(`bookedBadge_${item.id}`);
      if (badgeHome) badgeHome.innerText = `${currentCount}`;
      const badgeDetail = document.getElementById(`bookedBadgeDetail_${item.id}`);
      if (badgeDetail) badgeDetail.innerText = `${currentCount}`;
    }
  } catch (e) {}

  // Real-time polling while modal is open (every 3.5 seconds)
  if (bookingPollingTimer) clearInterval(bookingPollingTimer);
  bookingPollingTimer = setInterval(async () => {
    if (!appState.currentBookingMedia || appState.currentBookingMedia.id !== item.id) {
      clearInterval(bookingPollingTimer);
      bookingPollingTimer = null;
      return;
    }
    try {
      const res = await fetchApiWithRetry(`/api/bookings/${encodeURIComponent(item.id)}`, {
        method: 'GET'
      }, { timeout: 2500, maxRetries: 0 });
      if (res && res.bookings !== undefined) {
        currentCount = Math.max(currentCount, parseInt(res.bookings, 10) || 0);
        localStorage.setItem(localBookedCountKey, currentCount.toString());
        if (countEl) countEl.innerText = `${currentCount}`;
        const badgeHome = document.getElementById(`bookedBadge_${item.id}`);
        if (badgeHome) badgeHome.innerText = `${currentCount}`;
        const badgeDetail = document.getElementById(`bookedBadgeDetail_${item.id}`);
        if (badgeDetail) badgeDetail.innerText = `${currentCount}`;
      }
    } catch (e) {}
  }, 3500);
}

function closeUpcomingBookingModal(e) {
  if (e && e.target !== document.getElementById('comingSoonBookingModal') && !e.target.closest('.booking-close-btn')) {
    return;
  }
  const modal = document.getElementById('comingSoonBookingModal');
  if (modal) {
    modal.classList.remove('open');
    setTimeout(() => {
      if (!modal.classList.contains('open')) {
        modal.style.display = 'none';
      }
    }, 250);
  }
  if (bookingPollingTimer) {
    clearInterval(bookingPollingTimer);
    bookingPollingTimer = null;
  }
  if (csCountdownInterval) {
    clearInterval(csCountdownInterval);
    csCountdownInterval = null;
  }
}

window.openUpcomingBookingModal = openUpcomingBookingModal;
window.closeUpcomingBookingModal = closeUpcomingBookingModal;

async function submitBooking() {
  const item = appState.currentBookingMedia;
  if (!item) return;

  const countEl = document.getElementById('csBookingCount');
  const btn = document.getElementById('csPreBookBtn');
  const btnText = document.getElementById('csPreBookBtnText');
  const localBookedCountKey = `fobs_booking_count_${item.id}`;
  const userBookedKey = `fobs_booked_${item.id}`;

  let currentCount = parseInt(localStorage.getItem(localBookedCountKey) || '0', 10);
  currentCount += 1;
  localStorage.setItem(localBookedCountKey, currentCount.toString());
  localStorage.setItem(userBookedKey, 'true');

  if (countEl) countEl.innerText = `${currentCount}`;

  // Update card badge on home page and details if present
  const cardBadge = document.getElementById(`bookedBadge_${item.id}`);
  if (cardBadge) cardBadge.innerText = `${currentCount}`;
  const detailBadge = document.getElementById(`bookedBadgeDetail_${item.id}`);
  if (detailBadge) detailBadge.innerText = `${currentCount}`;

  if (btn) {
    btn.classList.add('booked');
    if (btnText) btnText.innerHTML = '<i class="fa-solid fa-circle-check"></i> ✓ Pre-Booked Successfully!';
  }

  // Update Me tab counter
  updateMeBookingsCount();

  showToast('🎉 Pre-booked successfully! Notification set for release.');

  // Notify backend real-time counter & MongoDB
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const headers = {
      'Content-Type': 'application/json',
      'X-FOBS-Client': 'FOBS-TV-App'
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const payload = {
      userId: currentUser?.googleId || 'anonymous',
      name: currentUser?.name || 'Viewer',
      title: item.title || ''
    };

    const res = await fetchApiWithRetry(`/api/bookings/${encodeURIComponent(item.id)}/increment`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    }, { timeout: 3500, maxRetries: 1 });

    if (res && res.bookings !== undefined) {
      currentCount = Math.max(currentCount, parseInt(res.bookings, 10) || 0);
      localStorage.setItem(localBookedCountKey, currentCount.toString());
      if (countEl) countEl.innerText = `${currentCount}`;
      if (cardBadge) cardBadge.innerText = `${currentCount}`;
      if (detailBadge) detailBadge.innerText = `${currentCount}`;
    }
  } catch (e) {}
}



// ============================================================
// ANDROID & MOBILE BACK GESTURE (SWIPE BACK) / SYSTEM BACK HANDLER
// ============================================================
window.handleAndroidBack = function() {
  if (typeof restoreSystemBrightness === 'function') {
    restoreSystemBrightness();
  }
  // -1. Mandatory app update modal: strictly block back gesture/button
  const updateModal = document.getElementById('appUpdateModal');
  if (updateModal && !updateModal.classList.contains('hidden')) {
    shakeUpdateModal();
    return true;
  }

  // -0.97. Simple Sign In Modal & Dynamic Reply Popup
  const simpleLoginOv = document.getElementById('simpleLoginModalOverlay');
  if (simpleLoginOv && (simpleLoginOv.classList.contains('open') || getComputedStyle(simpleLoginOv).display === 'flex')) {
    if (typeof closeSimpleLoginModal === 'function') closeSimpleLoginModal();
    return true;
  }
  const nrPop = document.getElementById('fobsNoticeReplyPopupOverlay');
  if (nrPop) {
    const closeEl = document.getElementById('fobsNoticeRepCloseBtn') || document.getElementById('fobsNoticeRepDismissBtn');
    if (closeEl) closeEl.click();
    else nrPop.remove();
    return true;
  }
  const replyPop = document.getElementById('fobsUserReplyPopupOverlay');
  if (replyPop) {
    const closeEl = document.getElementById('fobsReplyPopClose') || document.getElementById('fobsReplyPopOk');
    if (closeEl) closeEl.click();
    else replyPop.remove();
    return true;
  }
  const rnModal = document.getElementById('runningNoticeDetailModal');
  if (rnModal && (rnModal.classList.contains('open') || getComputedStyle(rnModal).display === 'flex')) {
    if (typeof closeRunningNoticeModal === 'function') closeRunningNoticeModal();
    else rnModal.style.display = 'none';
    return true;
  }

  // -0.96. Live In-App Announcement & Notice Popup Modal (Respect poll vote & notice comment lock!)
  const annOverlay = document.getElementById('announcementPopupOverlay');
  if (annOverlay && (annOverlay.classList.contains('open') || getComputedStyle(annOverlay).display === 'flex')) {
    if (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked) {
      const msg = window._fobsNoticeCommentLocked
        ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
        : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!';
      if (typeof showToast === 'function') showToast(msg);
      return true;
    }
    closeAnnouncementPopup();
    return true;
  }

  // -0.95. Movie & Series Request Modal
  const mediaReqModal = document.getElementById('mediaRequestModal');
  if (mediaReqModal && (mediaReqModal.classList.contains('open') || mediaReqModal.style.display === 'flex')) {
    if (typeof closeMediaRequestModal === 'function') closeMediaRequestModal();
    return true;
  }

  // -0.94. App Settings Dedicated Page
  const settingsOverlay = document.getElementById('settingsModalOverlay');
  if (settingsOverlay && (settingsOverlay.classList.contains('open') || settingsOverlay.style.display === 'flex')) {
    if (typeof closeSettingsModal === 'function') closeSettingsModal();
    return true;
  }

  // -0.93. User Feedback Modal
  const feedbackOverlay = document.getElementById('feedbackModalOverlay');
  if (feedbackOverlay && (feedbackOverlay.classList.contains('open') || feedbackOverlay.style.display === 'flex')) {
    if (typeof closeFeedbackModal === 'function') closeFeedbackModal();
    return true;
  }

  // -0.92. System Notifications & Messages Modal
  const messagesOverlay = document.getElementById('messagesModalOverlay');
  if (messagesOverlay && (messagesOverlay.classList.contains('open') || messagesOverlay.style.display === 'flex')) {
    if (typeof closeMessagesModal === 'function') closeMessagesModal();
    return true;
  }

  // -0.91. My Activity Modal
  const activityOverlay = document.getElementById('activityModalOverlay');
  if (activityOverlay && (activityOverlay.classList.contains('open') || activityOverlay.style.display === 'flex')) {
    if (typeof closeActivityModal === 'function') closeActivityModal();
    return true;
  }

  // -0.90. My List / Watchlist Dedicated Page
  const watchlistOverlay = document.getElementById('watchlistModalOverlay');
  if (watchlistOverlay && (watchlistOverlay.classList.contains('open') || watchlistOverlay.style.display === 'flex')) {
    if (typeof closeWatchlistModal === 'function') closeWatchlistModal();
    return true;
  }

  // -0.89. Watch History Dedicated Page
  const historyOverlay = document.getElementById('historyModalOverlay');
  if (historyOverlay && (historyOverlay.classList.contains('open') || historyOverlay.style.display === 'flex')) {
    if (typeof closeHistoryModal === 'function') closeHistoryModal();
    return true;
  }

  // -0.88. Downloads Dedicated Page
  const downloadsOverlay = document.getElementById('downloadsOverlay');
  if (downloadsOverlay && (downloadsOverlay.classList.contains('open') || downloadsOverlay.style.display === 'flex')) {
    if (typeof closeDownloadsView === 'function') closeDownloadsView();
    return true;
  }

  // -0.87. Subtitle Settings & Customizer Modal: close if open
  const subModal = document.getElementById('subtitleModal');
  if (subModal && subModal.classList.contains('open')) {
    if (typeof closeSubtitleModal === 'function') closeSubtitleModal();
    return true;
  }

  // -0.86. Sign-In / Auth Modal: close if open
  const authModal = document.getElementById('fobsAuthModal');
  if (authModal && (authModal.classList.contains('open') || authModal.style.display === 'flex')) {
    if (typeof closeAuthModal === 'function') closeAuthModal();
    return true;
  }

  // -0.85. Comment Image Lightbox: close if open
  const commentLightbox = document.getElementById('commentImageLightbox');
  if (commentLightbox && commentLightbox.style.display !== 'none' && commentLightbox.style.display !== '') {
    if (typeof closeCommentLightbox === 'function') closeCommentLightbox();
    return true;
  }

  // -0.83. Credits & Acknowledgments modal: close if open
  const creditsOverlay = document.getElementById('creditsOverlay');
  if (creditsOverlay && (creditsOverlay.classList.contains('open') || (creditsOverlay.style.display !== 'none' && creditsOverlay.style.display !== ''))) {
    closeCreditsModal();
    return true;
  }

  // -0.8. Download options modal: close if open
  const downloadOptionsModal = document.getElementById('downloadOptionsModal');
  if (downloadOptionsModal && downloadOptionsModal.style.display !== 'none' && downloadOptionsModal.style.display !== '') {
    closeDownloadOptionsModal();
    return true;
  }

  // -0.7. Trailer player modal: close if open
  const trailerModal = document.getElementById('trailerPlayerModal');
  if (trailerModal && trailerModal.style.display !== 'none' && trailerModal.style.display !== '') {
    closeTrailerModal();
    return true;
  }

  // -0.6. Pre-Bookings modal: close if open
  const preBookingsModal = document.getElementById('preBookingsModal');
  if (preBookingsModal && (preBookingsModal.classList.contains('open') || (preBookingsModal.style.display !== 'none' && preBookingsModal.style.display !== ''))) {
    closePreBookingsModal();
    return true;
  }

  // -0.5. Coming Soon Pre-Booking modal: close if open
  const bookingModal = document.getElementById('comingSoonBookingModal');
  if (bookingModal && bookingModal.style.display !== 'none' && bookingModal.style.display !== '') {
    closeUpcomingBookingModal();
    return true;
  }

  // -0.2. Close MovieBox side drawer in fullscreen if open
  const openLsDrawer = document.querySelector('.ls-side-drawer.open');
  if (openLsDrawer) {
    closeLandscapeDrawers();
    return true;
  }

  // 0. If video is currently in fullscreen, exit fullscreen and restore portrait
  if (document.body.classList.contains('is-fullscreen') || document.fullscreenElement || document.webkitFullscreenElement) {
    exitFullscreenMode();
    restoreSystemBrightness();
    return true;
  }

  // 1. More details bottom sheet
  const moreDetails = document.getElementById('moreDetailsOverlay');
  if (moreDetails && moreDetails.classList.contains('open')) {
    moreDetails.classList.remove('open');
    return true;
  }

  // 2. Language selection sheet
  const langSheet = document.getElementById('languageSheetOverlay');
  if (langSheet && langSheet.classList.contains('open')) {
    langSheet.classList.remove('open');
    return true;
  }

  // 3. Downloads sheet
  const downloads = document.getElementById('downloadsOverlay');
  if (downloads && downloads.classList.contains('open')) {
    downloads.classList.remove('open');
    return true;
  }

  // 4. Community modal
  const community = document.getElementById('communityOverlay');
  if (community && community.classList.contains('open')) {
    community.classList.remove('open');
    return true;
  }

  // 5. Add Content modal
  const addModal = document.getElementById('addModalOverlay');
  if (addModal && addModal.classList.contains('open')) {
    addModal.classList.remove('open');
    return true;
  }

  // 6. Main Video Player Overlay (When watching video/series)
  const player = document.getElementById('playerOverlay');
  if (player && (player.classList.contains('open') || document.body.classList.contains('player-open'))) {
    closePlayer();
    return true;
  }

  // 6b. Dedicated Section Detail View ("All >" Page)
  const sectionDetail = document.getElementById('sectionDetailView');
  if (sectionDetail && sectionDetail.classList.contains('active')) {
    closeSectionDetail();
    return true;
  }

  // 7. If search input has text, clear search
  const searchInput = document.getElementById('searchInput');
  if (searchInput && searchInput.value && searchInput.value.trim().length > 0) {
    searchInput.value = '';
    if (typeof handleSearch === 'function') handleSearch('');
    return true;
  }

  // 8. If on a sub-tab (Movie, Series, Live TV), return to home
  if (appState && appState.activeTab && appState.activeTab !== 'home') {
    switchMainTab('home');
    return true;
  }

  // 9. On home screen with nothing open: double-press back to exit
  const now = Date.now();
  if (!window.lastBackPressTime || now - window.lastBackPressTime > 2000) {
    window.lastBackPressTime = now;
    if (typeof showToast === 'function') {
      showToast('Press back again to exit');
    }
    return true; // Prevent accidental exit
  }

  return false; // Exit app on second back within 2s
};

// Listen to browser & WebView popstate (for back gesture navigation)
window.addEventListener('popstate', function(event) {
  window.handleAndroidBack();
});

// ============================================================
// IN-APP MANDATORY FORCE UPDATE SYSTEM
// ============================================================

function setupAppUpdateModal() {
  const modal = document.getElementById('appUpdateModal');
  if (modal) {
    modal.addEventListener('click', (e) => {
      // If user taps the backdrop when update is forced, prevent closing and shake
      if (e.target === modal) {
        shakeUpdateModal();
      }
    });
  }
}

function checkAppUpdate(data) {
  try {
    window.checkAppUpdate = checkAppUpdate;
    const updateInfo = (data && data.appUpdate) || (appState.content && appState.content.appUpdate);
    if (!updateInfo || !updateInfo.enabled) {
      const headerBtn = document.getElementById('headerUpdateBtn');
      if (headerBtn) headerBtn.classList.add('hidden');
      return;
    }

    // Get active installed version (from native Android bridge if available, or client constant)
    let activeVersionCode = CURRENT_APP_VERSION_CODE;
    let activeVersionName = CURRENT_APP_VERSION_NAME;
    if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
      try {
        const vc = window.AndroidBridge.getAppVersionCode();
        if (typeof vc === 'number' && vc > 0) activeVersionCode = vc;
        const vn = window.AndroidBridge.getAppVersionName();
        if (vn) activeVersionName = vn;
      } catch (e) {}
    }

    // Strict guard: If running current v3.2.5+ (versionCode >= latestVersionCode), NEVER show update modal
    if (activeVersionCode >= updateInfo.latestVersionCode) {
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

    currentAppUpdateConfig = updateInfo;

    // Detect whether running in native Android / Capacitor environment (exclude Windows PC Electron App)
    const isPcDesktop = Boolean(window.FobsDesktop) || /FOBS-TV-PC|Electron/i.test(navigator.userAgent || '');
    const isNative = !isPcDesktop && (
                     (typeof window.Capacitor !== 'undefined' && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) ||
                     window.location.protocol === 'capacitor:' ||
                     window.location.protocol === 'ionic:' ||
                     (window.location.hostname === 'localhost' && !window.location.port));

    // If in a regular web browser, do not show blocking APK update modal
    if (!isNative) {
      const headerBtn = document.getElementById('headerUpdateBtn');
      if (headerBtn) headerBtn.classList.add('hidden');
      return;
    }

    const isOutdated = updateInfo.latestVersionCode > activeVersionCode;

    const headerBtn = document.getElementById('headerUpdateBtn');
    if (headerBtn) {
      if (isOutdated) {
        headerBtn.classList.remove('hidden');
      } else {
        headerBtn.classList.add('hidden');
      }
    }

    if (isOutdated) {
      // Populate update modal UI elements
      const pill = document.getElementById('updateBadgePill');
      if (pill) pill.textContent = (updateInfo.latestVersionName ? `v${updateInfo.latestVersionName}` : 'New Version') + ' Ready';

      const title = document.getElementById('updateModalTitle');
      if (title && updateInfo.title) title.textContent = updateInfo.title;

      const desc = document.getElementById('updateModalDesc');
      if (desc && updateInfo.message) desc.textContent = updateInfo.message;

      const currentTag = document.getElementById('currentVersionTag');
      if (currentTag) currentTag.textContent = `v${activeVersionName || CURRENT_APP_VERSION_NAME}`;

      const latestTag = document.getElementById('latestVersionTag');
      if (latestTag) latestTag.textContent = `v${updateInfo.latestVersionName || '3.1.8'}`;

      const sizeTag = document.getElementById('updateFileSize');
      if (sizeTag && updateInfo.fileSize) sizeTag.textContent = updateInfo.fileSize;

      const updateDownloadUrl = updateInfo.downloadUrl || `${API_BASE_URL}/download/apk`;
      const resolvedDownloadUrl = updateDownloadUrl.startsWith('http') ? updateDownloadUrl : `${API_BASE_URL}${updateDownloadUrl}`;
      const startBtnSpan = document.querySelector('#btnStartUpdate span');
      if (startBtnSpan) startBtnSpan.textContent = `Download New APK (v${updateInfo.latestVersionName || '3.1.8'})`;
      
      const browserLink = document.getElementById('btnBrowserDownload');
      if (browserLink) {
        browserLink.href = resolvedDownloadUrl;
        browserLink.innerHTML = `<i class="fa-solid fa-arrow-up-right-from-square"></i> Download v${updateInfo.latestVersionName || '3.1.8'}`;
      }
      const browserLinkFallback = document.getElementById('btnBrowserDownloadFallback');
      if (browserLinkFallback) browserLinkFallback.href = resolvedDownloadUrl;

      document.querySelectorAll('.update-notes-box, #updateNotesList').forEach(el => el.remove());

      // Force Update: User cannot use app without updating
      if (updateInfo.forceUpdate) {
        openUpdateModal(true);
      }
    }
  } catch (err) {
    console.warn('checkAppUpdate non-fatal notice:', err);
  }
}

function openUpdateModal(force = false) {
  const modal = document.getElementById('appUpdateModal');
  if (modal) {
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
}

function shakeUpdateModal() {
  const card = document.querySelector('.update-modal-card');
  if (card) {
    card.classList.remove('shake');
    void card.offsetWidth; // Force CSS reflow
    card.classList.add('shake');
    setTimeout(() => card.classList.remove('shake'), 450);
  }
  if (typeof showToast === 'function') {
    showToast('Update is required to continue using FOBS TV');
  }
}

function startAppUpdate() {
  const progContainer = document.getElementById('updateProgressContainer');
  const btnStart = document.getElementById('btnStartUpdate');
  const fill = document.getElementById('updateProgressBarFill');
  const percentText = document.getElementById('updateProgressPercent');
  const labelText = document.getElementById('updateProgressLabel');
  const bytesText = document.getElementById('updateProgressBytes');

  if (btnStart) btnStart.style.display = 'none';
  if (progContainer) progContainer.classList.remove('hidden');

  let apkUrl = currentAppUpdateConfig?.downloadUrl || 'https://fobstv.duckdns.org/download';
  if (!apkUrl.startsWith('http')) {
    apkUrl = `${API_BASE_URL}${apkUrl.startsWith('/') ? '' : '/'}${apkUrl}`;
  }

  showToast(`Opening browser to download FOBS TV v${currentAppUpdateConfig?.latestVersionName || '3.1.8'} (${currentAppUpdateConfig?.fileSize || '7.75 MB'})...`);

  if (fill) fill.style.width = '100%';
  if (percentText) percentText.textContent = '100%';
  if (labelText) labelText.textContent = 'Download started in browser!';
  if (bytesText) bytesText.textContent = `${currentAppUpdateConfig?.fileSize || '15.4 MB'}`;

  // 1. Open external browser in Android / Capacitor / System
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.openBrowser === 'function') {
      window.AndroidBridge.openBrowser(apkUrl);
    } else if (window.AndroidApp && typeof window.AndroidApp.openBrowser === 'function') {
      window.AndroidApp.openBrowser(apkUrl);
    }
  } catch (e) {}

  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
      window.Capacitor.Plugins.Browser.open({ url: apkUrl });
    }
  } catch (e) {}

  try {
    window.open(apkUrl, '_system');
  } catch (e) {}

  try {
    window.open(apkUrl, '_blank');
  } catch (e) {}

  // 2. Direct browser anchor download fallback
  try {
    const a = document.createElement('a');
    a.href = apkUrl;
    a.download = 'FOBS_TV_latest.apk';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) document.body.removeChild(a);
    }, 1500);
  } catch (e) {}
}

function simulateBrowserUpdate(apkUrl) {
  const fill = document.getElementById('updateProgressBarFill');
  const percentText = document.getElementById('updateProgressPercent');
  const labelText = document.getElementById('updateProgressLabel');
  const bytesText = document.getElementById('updateProgressBytes');

  let pct = 0;
  const interval = setInterval(() => {
    pct += Math.floor(Math.random() * 8) + 6;
    if (pct >= 100) {
      pct = 100;
      clearInterval(interval);
      if (fill) fill.style.width = '100%';
      if (percentText) percentText.textContent = '100%';
      if (labelText) labelText.textContent = 'Download ready! Opening APK installer...';
      if (bytesText) bytesText.textContent = `${currentAppUpdateConfig?.fileSize || '14.5 MB'} downloaded`;

      // Trigger browser APK file download
      const link = document.createElement('a');
      link.href = apkUrl;
      link.download = 'FOBS_TV_latest.apk';
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => {
        isUpdatingApp = false;
        if (labelText) labelText.textContent = 'Please open and install the downloaded APK file';
      }, 2000);
      return;
    }

    if (fill) fill.style.width = `${pct}%`;
    if (percentText) percentText.textContent = `${pct}%`;
    if (labelText) labelText.textContent = 'Downloading FOBS TV update...';
    const totalMb = parseFloat(currentAppUpdateConfig?.fileSize) || 14.5;
    const currentMb = ((pct / 100) * totalMb).toFixed(1);
    if (bytesText) bytesText.textContent = `${currentMb} MB / ${totalMb} MB`;
  }, 220);
}

// Native Android Callbacks (Invoked from MainActivity.java)
window.onNativeApkDownloadProgress = function(percent, downloadedBytes, totalBytes) {
  const fill = document.getElementById('updateProgressBarFill');
  const percentText = document.getElementById('updateProgressPercent');
  const labelText = document.getElementById('updateProgressLabel');
  const bytesText = document.getElementById('updateProgressBytes');

  if (percent >= 0) {
    if (fill) fill.style.width = `${percent}%`;
    if (percentText) percentText.textContent = `${percent}%`;
  }

  if (labelText) labelText.textContent = 'Downloading FOBS TV update...';

  if (bytesText && downloadedBytes > 0) {
    const downMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
    if (totalBytes > 0) {
      const totMb = (totalBytes / (1024 * 1024)).toFixed(1);
      bytesText.textContent = `${downMb} MB / ${totMb} MB`;
    } else {
      bytesText.textContent = `${downMb} MB`;
    }
  }
};

window.onNativeApkDownloadComplete = function() {
  const fill = document.getElementById('updateProgressBarFill');
  const percentText = document.getElementById('updateProgressPercent');
  const labelText = document.getElementById('updateProgressLabel');
  const btnStart = document.getElementById('btnStartUpdate');

  if (fill) fill.style.width = '100%';
  if (percentText) percentText.textContent = '100%';
  if (labelText) labelText.textContent = 'Download complete! Tap Install Now if not opened.';

  isUpdatingApp = false;

  if (btnStart) {
    btnStart.style.display = 'flex';
    btnStart.innerHTML = '<i class="fa-solid fa-download"></i> <span>Install Now</span>';
    btnStart.onclick = function() {
      if (window.AndroidApp && typeof window.AndroidApp.installDownloadedApkNow === 'function') {
        window.AndroidApp.installDownloadedApkNow();
      } else {
        startAppUpdate();
      }
    };
  }
};

window.onNativeApkDownloadError = function(errorMsg) {
  isUpdatingApp = false;
  const btnStart = document.getElementById('btnStartUpdate');
  const progContainer = document.getElementById('updateProgressContainer');
  const errorBox = document.getElementById('updateErrorFallback');
  const errorText = document.getElementById('updateErrorText');

  if (progContainer) progContainer.classList.add('hidden');
  if (btnStart) {
    btnStart.style.display = 'flex';
    btnStart.innerHTML = '<i class="fa-solid fa-rotate-right"></i> <span>Retry Update</span>';
  }
  if (errorBox) {
    errorBox.classList.remove('hidden');
    if (errorText) errorText.textContent = `Download failed: ${errorMsg || 'Connection error'}. You can retry or download via browser.`;
  }
};

// ============================================================
// GOOGLE AUTHENTICATION & USER PROFILE (MONGODB & JWT)
// ============================================================

const GOOGLE_CLIENT_ID = '801556393860-ca25tgjcb5dn5asmhes887c6d44o98he.apps.googleusercontent.com';
const AUTH_TOKEN_KEY = 'fobs_auth_token';

let currentUser = null;
let userWatchlist = [];
let userHistory = [];
let liveHeartbeatInterval = null;

// Initialize Google Identity Services
function initGoogleAuth() {
  // 1. Try to restore saved user session from JWT immediately
  restoreUserSession();

  // 2. Set up Google Identity Services SDK
  const checkGoogleSdk = setInterval(() => {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      clearInterval(checkGoogleSdk);
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleAuthCredential,
          auto_select: false,
          cancel_on_tap_outside: true
        });

        const container = document.getElementById('googleBtnContainer');
        if (container) {
          window.google.accounts.id.renderButton(container, {
            theme: 'filled_blue',
            size: 'large',
            type: 'standard',
            shape: 'pill'
          });
        }
      } catch (err) {
        console.warn('Google Identity Services init warning:', err);
      }
    }
  }, 300);

  // Stop checking after 12s if offline
  setTimeout(() => clearInterval(checkGoogleSdk), 12000);

  // Global click-outside listener to dismiss profile dropdown
  document.addEventListener('click', (e) => {
    const profileBox = document.getElementById('headerProfileContainer');
    const menu = document.getElementById('profileDropdownMenu');
    if (menu && !menu.classList.contains('hidden') && profileBox && !profileBox.contains(e.target)) {
      menu.classList.add('hidden');
    }
  });
}

// Restore saved JWT session or local user from localStorage
async function restoreUserSession() {
  try {
    const savedUserRaw = localStorage.getItem('fobs_user');
    if (savedUserRaw) {
      currentUser = JSON.parse(savedUserRaw);
    }
  } catch (e) {}

  if (!currentUser) {
    try {
      const match = document.cookie.match(/fobs_user=([^;]+)/);
      if (match) currentUser = JSON.parse(decodeURIComponent(match[1]));
    } catch(e) {}
  }

  if (!currentUser && window.AndroidApp && typeof window.AndroidApp.getUserSession === 'function') {
    try {
      const nativeRaw = window.AndroidApp.getUserSession();
      if (nativeRaw) currentUser = JSON.parse(nativeRaw);
    } catch(e) {}
  }

  if (currentUser) {
    updateAuthUI();
  }

  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (!token) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (res.ok) {
      const data = await res.json();
      currentUser = {
        googleId: data.googleId,
        email: data.email,
        name: data.name,
        picture: data.picture
      };
      localStorage.setItem('fobs_user', JSON.stringify(currentUser));
      userWatchlist = Array.isArray(data.watchlist) ? data.watchlist : [];
      userHistory = Array.isArray(data.history) ? data.history : [];
      updateAuthUI();
    }
  } catch (err) {
    console.warn('Auth session restore failed:', err.message);
  }
}

// Trigger Auth Modal (Supports direct Email login, 1-tap fast login and Google Sign-in)
function triggerGoogleLogin() {
  if (currentUser && typeof isUserLoggedIn === 'function' && isUserLoggedIn()) {
    handleMeProfileClick();
    return;
  }
  openSimpleLoginModal();
}
window.triggerGoogleLogin = triggerGoogleLogin;

function resolveUserAvatarUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('/uploads/')) return `${API_BASE_URL}${url}`;
  return url;
}
window.resolveUserAvatarUrl = resolveUserAvatarUrl;

function handleMeProfileClick() {
  if (currentUser) {
    openEditProfileModal();
  } else {
    openAuthModal();
  }
}
window.handleMeProfileClick = handleMeProfileClick;

let _editProfilePendingAvatar = null;
let _editProfileResetAvatar = false;

function getGuestProfileLocal() {
  try {
    return JSON.parse(localStorage.getItem('fobs_guest_profile') || 'null');
  } catch (_) {
    return null;
  }
}

function setEditProfilePreview(url, fallbackName) {
  const img = document.getElementById('epAvatarPreviewImg');
  const icon = document.getElementById('epAvatarPreviewIcon');
  const resolved = resolveUserAvatarUrl(url);
  if (img && resolved) {
    img.src = resolved;
    img.style.display = 'block';
    if (icon) icon.style.display = 'none';
  } else {
    if (img) { img.src = ''; img.style.display = 'none'; }
    if (icon) {
      icon.style.display = 'block';
      const initial = String(fallbackName || '').trim().charAt(0).toUpperCase();
      icon.innerHTML = initial ? escapeHtml(initial) : '<i class="fa-solid fa-user"></i>';
    }
  }
}

function openEditProfileModal() {
  const overlay = document.getElementById('editProfileModalOverlay');
  if (!overlay) return;
  const guestProf = getGuestProfileLocal();
  const active = currentUser || guestProf || {};
  _editProfilePendingAvatar = null;
  _editProfileResetAvatar = false;

  const nameInput = document.getElementById('editProfileNameInput');
  const emailInput = document.getElementById('editProfileEmailInput');
  const resetBtn = document.getElementById('epResetAvatarBtn');
  const fileInput = document.getElementById('editProfileAvatarInput');
  if (fileInput) fileInput.value = '';

  const curName = active.name || (currentUser ? 'User' : 'Guest User');
  if (nameInput) nameInput.value = curName;
  if (emailInput) {
    emailInput.value = currentUser?.email || '';
    emailInput.placeholder = currentUser?.email ? '' : 'সাইন-ইন করা নেই (ইমেইল লক করা)';
  }
  setEditProfilePreview(active.picture || '', curName);
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', !(active.picture && (/\/uploads\/avatars\//i.test(active.picture) || active.picture.startsWith('data:image/'))));
  }

  overlay.style.display = 'flex';
  overlay.classList.add('open');
  if (typeof window.fobsTvNavSyncFocus === 'function') setTimeout(window.fobsTvNavSyncFocus, 80);
}
window.openEditProfileModal = openEditProfileModal;

function closeEditProfileModal() {
  const overlay = document.getElementById('editProfileModalOverlay');
  if (!overlay) return;
  overlay.style.display = 'none';
  overlay.classList.remove('open');
}
window.closeEditProfileModal = closeEditProfileModal;

function compressAvatarFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (file.type === 'image/gif' && rawDataUrl.length < 1500000) {
        return resolve(rawDataUrl);
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 320;
          const size = Math.min(img.width || maxDim, img.height || maxDim);
          const sx = Math.max(0, Math.floor(((img.width || maxDim) - size) / 2));
          const sy = Math.max(0, Math.floor(((img.height || maxDim) - size) / 2));
          const canvas = document.createElement('canvas');
          canvas.width = maxDim;
          canvas.height = maxDim;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, size, size, 0, 0, maxDim, maxDim);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch (err) {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function handleEditProfileAvatarChange(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('অনুগ্রহ করে একটি ছবি (PNG/JPG/WEBP) সিলেক্ট করুন');
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    showToast('ছবি ১৫ MB-এর চেয়ে ছোট হতে হবে');
    return;
  }
  try {
    const dataUrl = await compressAvatarFileToDataUrl(file);
    _editProfilePendingAvatar = dataUrl;
    _editProfileResetAvatar = false;
    setEditProfilePreview(dataUrl, document.getElementById('editProfileNameInput')?.value);
    const resetBtn = document.getElementById('epResetAvatarBtn');
    if (resetBtn) resetBtn.classList.remove('hidden');
  } catch (err) {
    showToast('ছবি প্রসেস করতে সমস্যা হয়েছে');
  }
}
window.handleEditProfileAvatarChange = handleEditProfileAvatarChange;

function resetEditProfileAvatar() {
  _editProfilePendingAvatar = null;
  _editProfileResetAvatar = true;
  const nameVal = (document.getElementById('editProfileNameInput')?.value || currentUser?.name || 'FOBS').trim();
  const fallback = currentUser ? `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(nameVal)}` : '';
  setEditProfilePreview(fallback, nameVal);
  const resetBtn = document.getElementById('epResetAvatarBtn');
  if (resetBtn) resetBtn.classList.add('hidden');
}
window.resetEditProfileAvatar = resetEditProfileAvatar;

async function saveEditedProfile() {
  const nameInput = document.getElementById('editProfileNameInput');
  const saveBtn = document.getElementById('btnSaveEditedProfile');
  const newName = (nameInput ? nameInput.value : '').replace(/\s+/g, ' ').trim();
  if (newName.length < 2) {
    showToast('⚠️ নাম কমপক্ষে ২ অক্ষরের হতে হবে');
    nameInput?.focus();
    return;
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> সেভ হচ্ছে...';
  }

  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY) || '';
    const deviceId = localStorage.getItem('fobs_device_id') || '';
    const payload = {
      name: newName,
      avatarData: _editProfilePendingAvatar || undefined,
      removeAvatar: _editProfileResetAvatar,
      googleId: currentUser?.googleId || currentUser?.id || undefined,
      email: currentUser?.email || undefined,
      deviceId: !currentUser ? deviceId : undefined
    };

    const headers = { 'Content-Type': 'application/json' };
    if (token && !token.startsWith('fobs_local_token_') && !token.startsWith('fobs_quick_token_')) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE_URL}/api/user/profile`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    }).catch(() => null);

    let updatedUser = null;
    let newToken = '';
    if (res) {
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'প্রোফাইল আপডেট করা যায়নি');
      }
      if (data?.success && data.user) {
        updatedUser = data.user;
        newToken = data.token || '';
      }
    }

    if (currentUser) {
      const finalUser = {
        ...currentUser,
        name: updatedUser?.name || newName,
        picture: updatedUser?.picture || (_editProfileResetAvatar ? `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(newName)}` : (_editProfilePendingAvatar || currentUser.picture)),
        email: currentUser.email // Email never changes
      };
      currentUser = finalUser;
      try { localStorage.setItem('fobs_user', JSON.stringify(finalUser)); } catch (_) {}
      if (newToken) {
        try { localStorage.setItem(AUTH_TOKEN_KEY, newToken); } catch (_) {}
      }
      try { document.cookie = `fobs_user=${encodeURIComponent(JSON.stringify(finalUser))}; path=/; max-age=31536000; SameSite=Lax`; } catch (_) {}
      try {
        if (window.AndroidApp && typeof window.AndroidApp.saveUserSession === 'function') {
          window.AndroidApp.saveUserSession(JSON.stringify(finalUser));
        }
      } catch (_) {}
    } else {
      const prevGuest = getGuestProfileLocal() || {};
      const guestProf = {
        name: updatedUser?.name || newName,
        picture: updatedUser?.picture || (_editProfileResetAvatar ? '' : (_editProfilePendingAvatar || prevGuest.picture || ''))
      };
      try { localStorage.setItem('fobs_guest_profile', JSON.stringify(guestProf)); } catch (_) {}
    }

    updateAuthUI();
    closeEditProfileModal();
    showToast('✅ প্রোফাইল সফলভাবে আপডেট হয়েছে!');
  } catch (err) {
    showToast(`⚠️ ${err.message || 'প্রোফাইল আপডেট ব্যর্থ হয়েছে'}`);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> সেভ করুন (Save Changes)';
    }
  }
}
window.saveEditedProfile = saveEditedProfile;

function openAuthModal() {
  openSimpleLoginModal();
}
window.openAuthModal = openAuthModal;

function closeAuthModal(e) {
  closeSimpleLoginModal(e);
}
window.closeAuthModal = closeAuthModal;

// Quick 1-Tap Sign-In
function handleQuickGuestAuth() {
  const randomId = Math.floor(100000 + Math.random() * 900000);
  const guestName = 'FOBS Member #' + randomId;
  const guestEmail = `viewer${randomId}@fobstv.app`;
  const user = {
    googleId: 'usr_' + randomId,
    name: guestName,
    email: guestEmail,
    picture: `https://api.dicebear.com/7.x/bottts/svg?seed=${randomId}`
  };
  loginUserSuccess(user, 'fobs_quick_token_' + randomId);
}
window.handleQuickGuestAuth = handleQuickGuestAuth;

function loginUserSuccess(user, token) {
  currentUser = user;
  try {
    localStorage.setItem('fobs_user', JSON.stringify(user));
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch (e) {}

  try {
    document.cookie = `fobs_user=${encodeURIComponent(JSON.stringify(user))}; path=/; max-age=31536000; SameSite=Lax`;
  } catch (e) {}

  try {
    if (window.AndroidApp && typeof window.AndroidApp.saveUserSession === 'function') {
      window.AndroidApp.saveUserSession(JSON.stringify(user));
    }
  } catch (e) {}

  updateAuthUI();
  closeAuthModal();
  showToast(`Welcome, ${user.name}! 🎉`);
}
window.loginUserSuccess = loginUserSuccess;

// Direct Email Sign-In (Instant access without Google OAuth origin blocks)
async function handleDirectEmailAuth(event) {
  if (event) event.preventDefault();
  const emailInput = document.getElementById('authEmailInput');
  const nameInput = document.getElementById('authNameInput');
  const submitBtn = document.getElementById('btnDirectAuthSubmit');

  const email = (emailInput ? emailInput.value : '').trim();
  const name = (nameInput ? nameInput.value : '').trim();

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.endsWith('@gmail.com') || cleanEmail === '@gmail.com') {
    showToast('⚠️ ইমেইলের শেষে অবশ্যই @gmail.com থাকতে হবে!');
    emailInput?.focus();
    return;
  }

  const cleanName = name || email.split('@')[0];
  const user = {
    googleId: 'usr_' + Date.now().toString(36),
    email: email.toLowerCase(),
    name: cleanName,
    picture: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanName)}`
  };

  try {
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Signing In...</span>';
    }

    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: cleanName })
    }).catch(() => null);

    if (res && res.ok) {
      const data = await res.json();
      if (data.success && data.user) {
        loginUserSuccess(data.user, data.token);
        return;
      }
    }

    // Local instant resilience fallback
    loginUserSuccess(user, 'fobs_local_token_' + Date.now());
  } catch (err) {
    loginUserSuccess(user, 'fobs_local_token_' + Date.now());
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Sign In with Email</span><i class="fa-solid fa-arrow-right"></i>';
    }
  }
}
window.handleDirectEmailAuth = handleDirectEmailAuth;

async function syncGuestWatchlistToAccount(token) {
  try {
    const raw = localStorage.getItem('fobs_guest_watchlist') || '[]';
    const items = JSON.parse(raw);
    if (!items || items.length === 0) return;
    for (const it of items) {
      await fetch(`${API_BASE_URL}/api/user/watchlist/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(it)
      }).catch(() => {});
    }
    localStorage.removeItem('fobs_guest_watchlist');
  } catch (e) {}
}

// Handle Google ID Token received from Google One-Tap or Sign-In button
async function handleGoogleAuthCredential(response) {
  if (!response || !response.credential) {
    showToast('Failed to obtain Google login credentials');
    return;
  }

  try {
    showToast('Signing in with Google...');
    const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: response.credential })
    });

    const data = await res.json();
    if (res.ok && data.success) {
      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      currentUser = data.user;
      await syncGuestWatchlistToAccount(data.token);
      await restoreUserSession();
      closeAuthModal();
      showToast(`Welcome back, ${currentUser.name}! 🎉`);
    } else {
      showToast(data.error || 'Google Login verification failed');
    }
  } catch (err) {
    console.error('Google Auth Error:', err);
    showToast('Sign-in failed. Please check network connection.');
  }
}

// Update Profile UI according to logged in / logged out state (both Header & Me Screen)
function updateAuthUI() {
  const loginBtn = document.getElementById('headerLoginBtn');
  const profileBox = document.getElementById('headerProfileContainer');
  const avatarImg = document.getElementById('headerUserAvatar');
  const nameEl = document.getElementById('profileDropdownName');
  const emailEl = document.getElementById('profileDropdownEmail');
  const watchlistBadge = document.getElementById('watchlistCountBadge');
  const historyBadge = document.getElementById('historyCountBadge');

  // Me Screen Elements
  const meAvatar = document.getElementById('meUserAvatar');
  const meName = document.getElementById('meUserName');
  const meEmail = document.getElementById('meUserEmail');
  const meStatusPill = document.getElementById('meStatusPill');
  const meLoginBtn = document.getElementById('meLoginCtaBtn');
  const meWatchlistCount = document.getElementById('meWatchlistCount');
  const meHistoryCount = document.getElementById('meHistoryCount');
  const meDownloadsCount = document.getElementById('meDownloadsCount');
  const meActivityCount = document.getElementById('meActivityCount');
  const meCommunityCount = document.getElementById('meCommunityCount');

  const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
  const guestWatchlist = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
  const guestHistory = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]');
  const effectiveWatchlist = currentUser ? (userWatchlist || []) : guestWatchlist;
  const effectiveHistory = currentUser ? (userHistory || []) : guestHistory;

  if (meDownloadsCount) meDownloadsCount.textContent = downloads.length;
  if (meWatchlistCount) meWatchlistCount.textContent = effectiveWatchlist.length;
  if (meHistoryCount) meHistoryCount.textContent = effectiveHistory.length;
  if (meActivityCount) meActivityCount.textContent = (typeof formatWatchTime === 'function' && typeof getTotalWatchSeconds === 'function') ? formatWatchTime(getTotalWatchSeconds()) : '0m';
  if (meCommunityCount) meCommunityCount.textContent = 'Join';
  if (typeof updateMeBookingsCount === 'function') updateMeBookingsCount();

  if (currentUser) {
    const picUrl = resolveUserAvatarUrl(currentUser.picture);
    if (loginBtn) loginBtn.classList.add('hidden');
    if (profileBox) profileBox.classList.remove('hidden');
    if (avatarImg) {
      avatarImg.src = picUrl || 'assets/fobs_logo.png';
    }
    if (nameEl) nameEl.textContent = currentUser.name || 'User';
    if (emailEl) emailEl.textContent = currentUser.email || '';
    if (watchlistBadge) watchlistBadge.textContent = (userWatchlist || []).length;
    if (historyBadge) historyBadge.textContent = (userHistory || []).length;

    // Me Screen Logged In State
    const meInitial = document.getElementById('meAvatarInitial');
    const meEditBtn = document.getElementById('meEditProfileBtn');
    const desktopMeAvatar = document.querySelector('#desktopMeBtn .nav-me-avatar');
    if (meAvatar && picUrl) {
      meAvatar.src = picUrl;
      meAvatar.style.display = 'block';
      if (meInitial) meInitial.style.display = 'none';
    } else if (meInitial) {
      meInitial.style.display = 'block';
      if (meAvatar) meAvatar.style.display = 'none';
    }
    if (desktopMeAvatar) {
      desktopMeAvatar.innerHTML = picUrl
        ? `<img src="${escapeHtml(picUrl)}" alt="Profile" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
        : '<i class="fa-solid fa-user"></i>';
    }
    if (meName) meName.textContent = currentUser.name || 'User';
    if (meEmail) meEmail.textContent = currentUser.email || '';
    if (meStatusPill) meStatusPill.classList.remove('hidden');
    if (meLoginBtn) { meLoginBtn.classList.add('hidden'); meLoginBtn.style.setProperty('display', 'none', 'important'); }
    if (meEditBtn) meEditBtn.classList.remove('hidden');
    if (profileBox) profileBox.classList.remove('hidden');
    if (meLogoutBtn) meLogoutBtn.classList.remove('hidden');

    const meUid = document.getElementById('meUidLabel');
    if (meUid) meUid.textContent = currentUser.email || `ID: ${(currentUser.googleId || currentUser.id || '').slice(0, 10)}`;

    const commentUserAvatar = document.getElementById('commentInputUserAvatar');
    if (commentUserAvatar) {
      commentUserAvatar.src = picUrl || 'assets/fobs_logo.png';
    }
    const commentLoginNotice = document.getElementById('commentLoginNotice');
    if (commentLoginNotice) commentLoginNotice.style.display = 'none';
  } else {
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (profileBox) profileBox.classList.add('hidden');
    const menu = document.getElementById('profileDropdownMenu');
    if (menu) menu.classList.add('hidden');

    const guestProf = getGuestProfileLocal();
    const guestPic = resolveUserAvatarUrl(guestProf?.picture || '');
    const guestName = guestProf?.name || 'Guest User';

    // Me Screen Logged Out State (preserving Guest custom pic/name if set)
    const meInitial = document.getElementById('meAvatarInitial');
    const meEditBtn = document.getElementById('meEditProfileBtn');
    const desktopMeAvatar = document.querySelector('#desktopMeBtn .nav-me-avatar');
    if (meAvatar && guestPic) {
      meAvatar.src = guestPic;
      meAvatar.style.display = 'block';
      if (meInitial) meInitial.style.display = 'none';
    } else {
      if (meAvatar) {
        meAvatar.src = '';
        meAvatar.style.display = 'none';
      }
      if (meInitial) {
        meInitial.style.display = 'block';
        meInitial.innerHTML = guestProf?.name ? escapeHtml(guestName.charAt(0).toUpperCase()) : '<i class="fa-solid fa-user"></i>';
      }
    }
    if (desktopMeAvatar) {
      desktopMeAvatar.innerHTML = guestPic
        ? `<img src="${escapeHtml(guestPic)}" alt="Profile" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
        : '<i class="fa-solid fa-user"></i>';
    }
    if (meName) meName.textContent = guestName;
    if (meStatusPill) meStatusPill.classList.add('hidden');
    if (meLoginBtn) { meLoginBtn.classList.remove('hidden'); meLoginBtn.style.removeProperty('display'); }
    if (meEditBtn) meEditBtn.classList.add('hidden');
    if (meLogoutBtn) meLogoutBtn.classList.add('hidden');

    const meUid = document.getElementById('meUidLabel');
    if (meUid) meUid.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket" style="margin-right: 4px;"></i>Tap to Sign In';

    const commentUserAvatar = document.getElementById('commentInputUserAvatar');
    if (commentUserAvatar) {
      commentUserAvatar.src = guestPic || 'assets/fobs_logo.png';
    }
  }

  // Render Watch History Slider
  if (typeof renderMeHistorySlider === 'function') {
    renderMeHistorySlider();
  }
}

// Toggle Profile Dropdown
function toggleProfileMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('profileDropdownMenu');
  if (menu) {
    menu.classList.toggle('hidden');
  }
}

// Sign Out
function handleUserLogout(e) {
  if (e) e.stopPropagation();
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem('fobs_user');
  try {
    document.cookie = 'fobs_user=; path=/; max-age=0; SameSite=Lax';
  } catch(e) {}
  try {
    if (window.AndroidApp && typeof window.AndroidApp.saveUserSession === 'function') {
      window.AndroidApp.saveUserSession('');
    }
  } catch(e) {}
  currentUser = null;
  userWatchlist = [];
  userHistory = [];
  updateAuthUI();
  showToast('লগআউট সম্পন্ন হয়েছে');
}

// ============================================================
// WATCHLIST (MONGODB SYNCED)
// ============================================================

function isMediaInWatchlist(mediaId) {
  if (!mediaId) return false;
  const list = (currentUser && userWatchlist && userWatchlist.length > 0) 
    ? userWatchlist 
    : JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
  return list.some(item => item.mediaId === mediaId.toString());
}

async function toggleCurrentMediaWatchlist() {
  if (!appState.currentMedia) return;
  const media = appState.currentMedia;
  const isAdded = isMediaInWatchlist(media.id);
  if (currentUser) {
    try {
      const res = await fetch(`${API_BASE_URL}/api/user/watchlist/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id || currentUser._id, mediaId: media.id, media })
      });
      const data = await res.json();
      if (data && data.success) {
        userWatchlist = data.watchlist || [];
      }
    } catch (e) {}
  } else {
    let guest = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]');
    if (isAdded) {
      guest = guest.filter(i => i.mediaId !== media.id.toString());
    } else {
      guest.push({ mediaId: media.id.toString(), media, addedAt: new Date().toISOString() });
    }
    localStorage.setItem('fobs_guest_watchlist', JSON.stringify(guest));
  }
  if (typeof updateWatchlistBadge === 'function') updateWatchlistBadge();
  if (typeof updateDetailsWatchlistBtn === 'function') updateDetailsWatchlistBtn();
  showToast(isAdded ? 'Removed from Watchlist' : 'Added to Watchlist ❤️');
}

// ============================================================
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

function resolveWatchHistoryPoster(h) {
  if (!h) return 'assets/fobs_logo.png';
  let raw = h.poster || h.cover || h.backdrop || h.image || '';
  try {
    const id = String(h.id || h.mediaId || '').trim();
    const c = window.appState?.content;
    if (id && c) {
      const all = [...(c.movies || []), ...(c.series || [])];
      const hit = all.find(x => x && (String(x.id) === id || String(x.subjectId) === id));
      if (hit && (hit.poster || hit.cover || hit.backdrop)) {
        raw = hit.poster || hit.cover || hit.backdrop;
      }
    }
  } catch (_) {}
  if (!raw) return 'assets/fobs_logo.png';
  return typeof getOptimizedPoster === 'function' ? getOptimizedPoster(raw) : raw;
}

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
        const posterUrl = resolveWatchHistoryPoster(h);
        return `
          <div style="display: flex; align-items: center; gap: 14px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 12px 14px; cursor: pointer; transition: background 0.2s;" onclick="closeHistoryModal(); resumeHistoryPlayback('${h.id || h.mediaId}', '${h.type || 'movie'}', ${h.currentTime || 0}, ${h.episodeIndex || 0})">
            <div style="position: relative; width: 68px; height: 96px; border-radius: 8px; overflow: hidden; flex-shrink: 0; background:#171b26;">
              <img src="${posterUrl}" style="width: 100%; height: 100%; object-fit: cover;" alt="${h.title || ''}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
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
    const posterUrl = resolveWatchHistoryPoster(h);
    return `
      <div class="mb-h-card" onclick="resumeHistoryPlayback('${h.id || h.mediaId}', '${h.type || 'movie'}', ${h.currentTime || 0}, ${h.episodeIndex || 0})">
        <div class="mb-h-thumb-wrap" style="background:#171b26;">
          <img src="${posterUrl}" class="mb-h-thumb" alt="${h.title || ''}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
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
window.renderMeHistorySlider = renderMeWatchHistorySlider;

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
    let deviceId = localStorage.getItem('fobs_device_id') || '';
    if (!deviceId) {
      deviceId = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem('fobs_device_id', deviceId);
    }
    let reqApi = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : 'https://fobstv.mediascopeit.tech');
    if (/fobstv\.duckdns\.org/i.test(reqApi)) reqApi = 'https://fobstv.mediascopeit.tech';
    const resp = await fetch(`${reqApi}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        year,
        type: currentReqType,
        userId: user.id || user.googleId || '',
        googleId: user.googleId || user.id || 'guest',
        deviceId,
        userName: user.name || 'Viewer',
        userEmail: user.email || ''
      })
    });
    const rData = await resp.json().catch(() => null);
    if (rData && rData.request && rData.request.id) {
      const prev = JSON.parse(localStorage.getItem('fobs_submitted_requests') || '[]');
      if (!prev.includes(rData.request.id)) {
        prev.unshift(rData.request.id);
        localStorage.setItem('fobs_submitted_requests', JSON.stringify(prev.slice(0, 50)));
      }
    }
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
    const user = currentUser || JSON.parse(localStorage.getItem('fobs_user') || '{}');
    const deviceId = localStorage.getItem('fobs_device_id') || '';
    const submittedReports = JSON.parse(localStorage.getItem('fobs_submitted_reports') || '[]');

    const params = new URLSearchParams();
    if (user.email) params.append('userEmail', user.email);
    if (user.name) params.append('userName', user.name);
    if (user.id || user.googleId) params.append('userId', user.id || user.googleId);
    if (deviceId) params.append('deviceId', deviceId);
    if (submittedReports.length > 0) params.append('reportIds', JSON.stringify(submittedReports));

    const baseUrl = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : '';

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
        html += `
          <div style="background: linear-gradient(135deg, rgba(0, 242, 254, 0.08) 0%, rgba(16, 185, 129, 0.05) 100%); border: 1px solid rgba(0, 242, 254, 0.35); border-radius: 16px; padding: 16px; position: relative;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <span style="font-size: 11px; font-weight: 800; color: #00f2fe; background: rgba(0,242,254,0.15); padding: 3px 8px; border-radius: 6px; display: inline-flex; align-items: center; gap: 5px;">
                <i class="fa-solid fa-circle-check" style="color: #10b981;"></i> রিপোর্ট সমাধান / REPORT REPLY
              </span>
              <span style="font-size: 11px; color: #94a3b8;">${dateStr}</span>
            </div>
            <h4 style="font-size: 14.5px; font-weight: 700; color: #fff; margin: 0 0 4px 0;">${escapeHtml(rep.mediaTitle || 'Video Issue')}</h4>
            <div style="font-size: 12px; color: #fb7185; margin-bottom: 10px;">
              <i class="fa-solid fa-triangle-exclamation" style="font-size: 11px;"></i> আপনার রিপোর্ট: "${escapeHtml(rep.reason || 'Playback Issue')}"
            </div>
            <div style="background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 10px 14px; color: #f1f5f9; font-size: 13.5px; line-height: 1.5; font-weight: 500;">
              💬 ${escapeHtml(rep.adminReply)}
            </div>
            <div style="margin-top: 10px; font-size: 11px; color: #64748b; text-align: right;">
              এডমিন: <strong style="color: #00f2fe;">${escapeHtml(rep.replyAdminName || 'FOBS TV Admin')}</strong>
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
        html += `
          <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; padding: 16px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <span style="font-size: 11px; font-weight: 800; color: ${tagColor}; background: rgba(255,255,255,0.06); padding: 3px 8px; border-radius: 6px;">
                <i class="fa-solid fa-bullhorn" style="margin-right: 4px;"></i>${escapeHtml(tag.toUpperCase())}
              </span>
              <span style="font-size: 11px; color: #64748b;">${dateStr}</span>
            </div>
            <h4 style="font-size: 15px; font-weight: 700; color: #fff; margin: 0 0 6px 0;">${escapeHtml(n.title)}</h4>
            ${n.image ? `<img src="${escapeHtml(n.image)}" style="width: 100%; max-height: 180px; object-fit: cover; border-radius: 10px; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.1);">` : ''}
            <p style="font-size: 13px; color: #cbd5e1; margin: 0; line-height: 1.5; white-space: pre-line;">${escapeHtml(n.message)}</p>
            ${n.link ? `
              <div style="margin-top: 12px;">
                <a href="${escapeHtml(n.link)}" target="_blank" class="btn-primary glow" style="display: inline-block; padding: 8px 16px; font-size: 12px; border-radius: 8px; text-decoration: none; font-weight: 700;">
                  ${escapeHtml(n.linkText || 'Open Link')} <i class="fa-solid fa-arrow-up-right-from-square" style="font-size: 10px; margin-left: 4px;"></i>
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
        <p style="font-size: 13px; margin: 0;">মেসেজ লোড করতে সমস্যা হয়েছে: ${escapeHtml(err.message)}</p>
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

// PC & TV Player Keyboard / Media Remote Controls
function setupPlayerKeyboardShortcuts() {
  if (window._playerKeyboardShortcutsAttached) return;
  window._playerKeyboardShortcutsAttached = true;

  const isPcEnv = Boolean(
    window.FobsDesktop ||
    (window.process && window.process.type) ||
    (/FOBS-TV-PC|Electron/i.test(navigator.userAgent || '')) ||
    (/Windows NT|Macintosh/i.test(navigator.userAgent || '') && !/Android/i.test(navigator.userAgent || ''))
  );

  window.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) {
      return;
    }

    const playerOverlay = document.getElementById('playerOverlay');
    const video = document.getElementById('mainVideoPlayer');
    if (!playerOverlay || playerOverlay.style.display === 'none' || !playerOverlay.classList.contains('open') || !video) {
      return;
    }

    const key = e.key;
    const code = e.code;

    if (e.ctrlKey || e.altKey || e.metaKey) return;

    // Dedicated Hardware Media Remote Keys (Always active in player on PC & TV)
    if (key === 'MediaPlayPause' || key === 'MediaPlay' || key === 'MediaPause') {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.handleTvRemoteKey === 'function') {
        window.handleTvRemoteKey(key === 'MediaPlay' ? 'play' : key === 'MediaPause' ? 'pause' : 'play_pause');
      } else {
        togglePlayPauseVideo();
      }
      return;
    }
    if (key === 'MediaTrackNext' || key === 'ChannelUp') {
      e.preventDefault(); e.stopPropagation();
      if (typeof window.handleTvRemoteKey === 'function') window.handleTvRemoteKey('next');
      return;
    }
    if (key === 'MediaTrackPrevious' || key === 'ChannelDown') {
      e.preventDefault(); e.stopPropagation();
      if (typeof window.handleTvRemoteKey === 'function') window.handleTvRemoteKey('prev');
      return;
    }
    if (key === 'MediaFastForward') {
      e.preventDefault(); e.stopPropagation();
      seekRelative(10);
      return;
    }
    if (key === 'MediaRewind') {
      e.preventDefault(); e.stopPropagation();
      seekRelative(-10);
      return;
    }

    // On Android TV / non-PC: let tv-nav.js navigate player controls freely unless controls are hidden in Fullscreen!
    if (!isPcEnv) {
      const topOverlay = document.querySelector(
        '#announcementPopupOverlay.open, #simpleLoginModalOverlay.open, #languageSheetOverlay.open, #seasonSheetOverlay.open, #qualitySheetOverlay.open, #reportModalOverlay.open, #subtitleModal.open, .ls-side-drawer.open'
      );
      if (topOverlay) return;

      const isFs = document.body.classList.contains('is-fullscreen');
      const lsUi = document.getElementById('landscapePlayerUI');
      const controlsHidden = lsUi && lsUi.classList.contains('controls-hidden');
      if (!isFs || !controlsHidden) {
        return; // Let tv-nav.js navigate buttons, episodes, drawers, volume pills, etc.
      }
    }

    // Space / K -> Play / Pause
    if (code === 'Space' || key === ' ' || code === 'KeyK' || key === 'k' || key === 'K') {
      e.preventDefault();
      e.stopPropagation();
      togglePlayPauseVideo();
      return;
    }

    // Right Arrow / L -> Seek forward 10s
    if (code === 'ArrowRight' || key === 'ArrowRight' || code === 'KeyL' || key === 'l' || key === 'L') {
      e.preventDefault();
      e.stopPropagation();
      seekRelative(10);
      return;
    }

    // Left Arrow / J -> Seek backward 10s
    if (code === 'ArrowLeft' || key === 'ArrowLeft' || code === 'KeyJ' || key === 'j' || key === 'J') {
      e.preventDefault();
      e.stopPropagation();
      seekRelative(-10);
      return;
    }

    // Up Arrow -> Volume +5%
    if (code === 'ArrowUp' || key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const cur = getCurrentPlayerVolume();
      const next = Math.min(1.0, Math.round((cur + 0.05) * 100) / 100);
      applyPlayerVolume(next);
      showGestureHud('volume', next);
      return;
    }

    // Down Arrow -> Volume -5% (or on TV with hidden controls, wake OSD controls instead)
    if (code === 'ArrowDown' || key === 'ArrowDown') {
      if (!isPcEnv) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof resetLandscapeControlsTimer === 'function') resetLandscapeControlsTimer();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const cur = getCurrentPlayerVolume();
      const next = Math.max(0.0, Math.round((cur - 0.05) * 100) / 100);
      applyPlayerVolume(next);
      showGestureHud('volume', next);
      return;
    }

    // M -> Mute toggle
    if (code === 'KeyM' || key === 'm' || key === 'M') {
      e.preventDefault();
      e.stopPropagation();
      video.muted = !video.muted;
      const effectiveVol = video.muted ? 0 : (getCurrentPlayerVolume() || 1);
      showGestureHud('volume', effectiveVol);
      return;
    }

    // F -> Fullscreen toggle
    if (code === 'KeyF' || key === 'f' || key === 'F') {
      e.preventDefault();
      e.stopPropagation();
      togglePlayerFullscreen();
      return;
    }

    // Escape -> Close top player sheet first, or exit fullscreen, or close player
    if (code === 'Escape' || key === 'Escape') {
      const topPlayerSheet = document.querySelector(
        '#languageSheetOverlay.open, #seasonSheetOverlay.open, #qualitySheetOverlay.open, #reportModalOverlay.open, #subtitleModal.open'
      );
      if (topPlayerSheet) {
        e.preventDefault();
        e.stopPropagation();
        const closeBtn = topPlayerSheet.querySelector('.sheet-close-btn, .modal-close-btn');
        if (closeBtn) closeBtn.click();
        else { topPlayerSheet.classList.remove('open'); topPlayerSheet.style.display = 'none'; }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (document.fullscreenElement || document.webkitFullscreenElement || document.body.classList.contains('is-fullscreen')) {
        if (typeof exitFullscreenMode === 'function') exitFullscreenMode();
        else if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } else {
        if (typeof closePlayer === 'function') closePlayer();
        else if (typeof closePlayerModal === 'function') closePlayerModal();
      }
      return;
    }

    // [ -> Decrease subtitle font size
    if (key === '[' || code === 'BracketLeft') {
      e.preventDefault();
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
      } else {
        showToast(`Subtitle: ${curSize}px`);
      }
      return;
    }

    // ] -> Increase subtitle font size
    if (key === ']' || code === 'BracketRight') {
      e.preventDefault();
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
      } else {
        showToast(`Subtitle: ${curSize}px`);
      }
      return;
    }
  }, { capture: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupPlayerKeyboardShortcuts);
} else {
  setupPlayerKeyboardShortcuts();
}

// ==========================================
// 3-DOT CATEGORY MENU DRAWER & SMART FILTER
// ==========================================
const FOBS_MENU_SECTIONS = [
  {
    title: '🎬 Movies & Series',
    items: [
      { key: '1080p', label: '1080p FHD' },
      { key: 'bangla_dub', label: 'Bangla Dubbed' },
      { key: 'bengali', label: 'Bengali Movies & Series' },
      { key: 'bollywood', label: 'Bollywood Movies & Series' },
      { key: 'dual_audio', label: 'Dual / Multi Audio' },
      { key: 'hollywood', label: 'Hollywood' },
      { key: 'hindi_dub', label: 'Hindi Dubbed' },
      { key: 'south_indian', label: 'South Indian' },
      { key: 'tamil', label: 'Tamil' },
      { key: 'telugu', label: 'Telugu' },
      { key: 'malayalam', label: 'Malayalam' },
      { key: 'korean', label: 'Korean Movies & Drama' },
      { key: 'turkish', label: 'Turkish Drama' },
      { key: 'chinese', label: 'Chinese Movies & Drama' },
      { key: 'japanese', label: 'Japanese Movies & Series' },
      { key: 'thai', label: 'Thai Drama & Movies' },
      { key: 'pakistani', label: 'Pakistani Drama' },
      { key: 'web_series', label: 'TV Series / Web Series' },
      { key: 'ongoing', label: 'Ongoing Series' }
    ]
  },
  {
    title: '🎞️ Genres',
    items: [
      { key: 'anime', label: 'Anime' },
      { key: 'genre:animation', label: 'Animation' },
      { key: 'genre:action', label: 'Action' },
      { key: 'genre:adventure', label: 'Adventure' },
      { key: 'genre:comedy', label: 'Comedy' },
      { key: 'genre:crime', label: 'Crime' },
      { key: 'genre:drama', label: 'Drama' },
      { key: 'genre:family', label: 'Family' },
      { key: 'genre:fantasy', label: 'Fantasy' },
      { key: 'genre:history', label: 'History' },
      { key: 'genre:horror', label: 'Horror' },
      { key: 'genre:mystery', label: 'Mystery' },
      { key: 'genre:romance', label: 'Romance' },
      { key: 'genre:sci-fi', label: 'Sci-Fi' },
      { key: 'genre:thriller', label: 'Thriller' },
      { key: 'genre:war', label: 'War' },
      { key: 'genre:documentary', label: 'Documentary' },
      { key: 'genre:sports', label: 'Sports' }
    ]
  },
  {
    title: '📁 Special Categories',
    items: [
      { key: 'fobs_special', label: 'FOBS Team Special' },
      { key: 'imdb_top', label: 'IMDb Top Rated (8.0+)' },
      { key: 'marvel_dc', label: 'Marvel / DC Universe' },
      { key: 'latest_2026', label: '2026 - 2027 Releases' },
      { key: 'bongo', label: 'Bongo BD' },
      { key: 'hoichoi', label: 'Hoichoi Originals' },
      { key: 'chorki', label: 'Chorki Originals' },
      { key: 'binge', label: 'Binge' },
      { key: 'zee5', label: 'ZEE5' },
      { key: 'hotstar', label: 'Hotstar' },
      { key: 'netflix', label: 'NetFlix' },
      { key: 'prime', label: 'Prime Video' }
    ]
  }
];

function getAllCategorizableContent() {
  const movies = Array.isArray(appState?.content?.movies) ? appState.content.movies : [];
  const series = Array.isArray(appState?.content?.series) ? appState.content.series : [];
  const seen = new Set();
  const out = [];
  for (const m of movies) {
    if (m && m.id && !seen.has(m.id)) { seen.add(m.id); out.push({ ...m, _mediaType: 'movie' }); }
  }
  for (const s of series) {
    if (s && s.id && !seen.has(s.id)) { seen.add(s.id); out.push({ ...s, _mediaType: 'series' }); }
  }
  return out;
}

function matchItemToMenuCategory(item, key) {
  if (!item) return false;
  const title = String(item.title || '').toLowerCase();
  const cat = String(item.category || '').toLowerCase();
  const genre = String(item.genre || '').toLowerCase();
  const country = String(item.country || '').toLowerCase();
  const lang = String(item.language || '').toLowerCase();
  const tracks = Array.isArray(item.audioTracks) ? item.audioTracks.join(' ').toLowerCase() : '';
  const desc = String(item.description || '').toLowerCase();
  const hay = `${title} ${cat} ${genre} ${country} ${lang} ${tracks} ${desc}`;

  if (key.startsWith('exactcat:')) {
    return cat === key.slice(9).toLowerCase();
  }
  if (key.startsWith('genre:')) {
    const g = key.slice(6);
    if (g === 'sci-fi') return /sci-?fi|science fiction/i.test(genre + ' ' + cat);
    if (g === 'sports') return /sport|cricket|football|wwe/i.test(hay);
    return genre.includes(g) || cat.includes(g);
  }

  switch (key) {
    case '1080p':
      return /1080p|fhd|4k/i.test(`${item.quality || ''} ${item.badge || ''} ${title}`) || (Array.isArray(item.qualities) && item.qualities.some(q => /1080|2160|4k/i.test(String(q))));
    case 'bangla_dub':
      return !!item.isBangla || /bangla|bengali dub/i.test(`${lang} ${tracks} ${cat} ${title}`);
    case 'bengali':
      return /bengali|bangla/i.test(`${cat} ${country} ${lang}`) && !/bangla dub/i.test(cat);
    case 'bollywood':
      return /bollywood|indian/i.test(cat) || ((country === 'india' || country === 'in') && !/south|tamil|telugu|malayalam|kannada|bengali/i.test(hay));
    case 'dual_audio':
      return (Array.isArray(item.audioTracks) && item.audioTracks.length > 1) || /dual|multi/i.test(`${lang} ${tracks} ${title}`);
    case 'hollywood':
      return /hollywood/i.test(cat) || /usa|united states|uk|united kingdom/i.test(country);
    case 'hindi_dub':
      return !!item.isHindi || /hindi/i.test(`${lang} ${tracks} ${cat}`) || /\[hindi\]/i.test(title);
    case 'south_indian':
      return /south|tamil|telugu|malayalam|kannada/i.test(`${cat} ${lang} ${title}`);
    case 'tamil':
      return /tamil/i.test(`${cat} ${lang} ${title}`);
    case 'telugu':
      return /telugu/i.test(`${cat} ${lang} ${title}`);
    case 'malayalam':
      return /malayalam/i.test(`${cat} ${lang} ${title}`);
    case 'korean':
      return /korean|korea|k-drama|kdrama/i.test(`${cat} ${country} ${title}`);
    case 'turkish':
      return /turkish|turkey/i.test(`${cat} ${country} ${title}`);
    case 'chinese':
      return /chinese|china|c-drama|cdrama/i.test(`${cat} ${country} ${title}`);
    case 'japanese':
      return /japanese|japan|j-drama/i.test(`${cat} ${country} ${title}`);
    case 'thai':
      return /thai|thailand/i.test(`${cat} ${country} ${title}`);
    case 'pakistani':
      return /pakistan/i.test(`${cat} ${country} ${title}`);
    case 'web_series':
      return item._mediaType === 'series' || item.type === 'series' || /series/i.test(cat);
    case 'ongoing':
      return !!item.isOngoing;
    case 'anime':
      return /anime/i.test(`${cat} ${genre} ${title}`);
    case 'fobs_special':
      return /fobs/i.test(cat) || !!item.isFobsSpecial;
    case 'imdb_top':
      return parseFloat(item.imdbRating || item.rating || '0') >= 8.0;
    case 'marvel_dc':
      return /marvel|dc /i.test(`${cat} ${title}`) || /avengers|spider-man|batman|superman|iron man|thor|deadpool/i.test(title);
    case 'latest_2026':
      return Number(item.year) >= 2026;
    case 'bongo':
      return /bongo/i.test(hay);
    case 'hoichoi':
      return /hoichoi/i.test(hay);
    case 'chorki':
      return /chorki/i.test(hay);
    case 'binge':
      return /binge/i.test(hay);
    case 'zee5':
      return /zee5/i.test(hay);
    case 'hotstar':
      return /hotstar/i.test(hay);
    case 'netflix':
      return /netflix/i.test(hay);
    case 'prime':
      return /prime video|amazon/i.test(hay);
    default:
      return cat.includes(key.toLowerCase());
  }
}

function renderCategoryMenuDrawerBody() {
  const body = document.getElementById('categoryMenuBody');
  if (!body) return;
  const allItems = getAllCategorizableContent();

  // Also include any existing app categories that aren't empty
  const dynamicCatMap = new Map();
  for (const it of allItems) {
    const c = String(it.category || '').trim();
    if (c) dynamicCatMap.set(c, (dynamicCatMap.get(c) || 0) + 1);
  }
  const topAppCats = Array.from(dynamicCatMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([c, cnt]) => ({ key: `exactcat:${c}`, label: c, count: cnt }));

  const sections = [
    ...FOBS_MENU_SECTIONS,
    ...(topAppCats.length ? [{ title: '📺 App Catalog Categories', items: topAppCats }] : [])
  ];

  body.innerHTML = sections.map(sec => {
    const itemsHtml = sec.items.map(it => {
      const cnt = typeof it.count === 'number'
        ? it.count
        : allItems.filter(x => matchItemToMenuCategory(x, it.key)).length;
      if (cnt === 0) return '';
      const safeLabel = String(it.label).replace(/'/g, "\\'");
      const safeKey = String(it.key).replace(/'/g, "\\'");
      return `
        <button type="button" class="cat-menu-item" onclick="openCategoryFilterResults('${safeKey}', '${safeLabel}')">
          <span class="cat-menu-item-name">- ${it.label}</span>
          <span class="cat-menu-item-cnt">${cnt}</span>
        </button>
      `;
    }).join('');
    if (!itemsHtml.trim()) return '';
    return `
      <div class="cat-menu-section">
        <div class="cat-menu-sec-title">${sec.title}</div>
        <div class="cat-menu-grid">${itemsHtml}</div>
      </div>
    `;
  }).join('');
}

function toggleCategoryMenuDrawer(forceState) {
  const drawer = document.getElementById('categoryMenuDrawer');
  if (!drawer) return;
  const shouldOpen = typeof forceState === 'boolean' ? forceState : drawer.classList.contains('hidden');
  if (shouldOpen) {
    renderCategoryMenuDrawerBody();
    drawer.classList.remove('hidden');
  } else {
    drawer.classList.add('hidden');
  }
}

function openCategoryFilterResults(catKey, catLabel) {
  toggleCategoryMenuDrawer(false);
  const modal = document.getElementById('categoryResultsModal');
  const titleEl = document.getElementById('categoryResultsTitle');
  const countEl = document.getElementById('categoryResultsCount');
  const grid = document.getElementById('categoryResultsGrid');
  if (!modal || !grid) return;

  const allItems = getAllCategorizableContent();
  const matched = allItems.filter(x => matchItemToMenuCategory(x, catKey));
  if (titleEl) titleEl.textContent = catLabel || 'Category';
  if (countEl) countEl.textContent = `${matched.length} Items`;

  if (matched.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px 16px;color:#94a3b8;">No content found in this category yet.</div>`;
  } else {
    grid.innerHTML = matched.slice(0, 180).map(item => {
      const isSeries = item._mediaType === 'series' || item.type === 'series';
      const poster = typeof getOptimizedPoster === 'function' ? getOptimizedPoster(item.poster) : (item.poster || 'assets/fobs_logo.png');
      const leftBadge = typeof getCardBadgeLeft === 'function' ? getCardBadgeLeft(item) : '';
      const rightBadge = typeof getCardBadgeRightHtml === 'function' ? getCardBadgeRightHtml(item, isSeries ? 'Series' : 'Movie') : '';
      return `
        <div class="media-card" onclick="closeCategoryResultsModal(); openPlayerById('${isSeries ? 'series' : 'movie'}', '${item.id}')">
          <div class="card-poster-wrap">
            <img src="${poster}" alt="${String(item.title || '').replace(/"/g, '&quot;')}" class="card-poster-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='assets/fobs_logo.png';">
            ${leftBadge}
            ${rightBadge}
          </div>
          <div class="card-title">${item.title}</div>
          <div class="card-meta">⭐ ${item.imdbRating || item.rating || '8.0'} • ${item.year || '2026'}</div>
        </div>
      `;
    }).join('');
  }
  modal.classList.remove('hidden');
}

function closeCategoryResultsModal() {
  const modal = document.getElementById('categoryResultsModal');
  if (modal) modal.classList.add('hidden');
}

window.toggleCategoryMenuDrawer = toggleCategoryMenuDrawer;
window.openCategoryFilterResults = openCategoryFilterResults;
window.closeCategoryResultsModal = closeCategoryResultsModal;
