// FOBS TV Live OTA Bootstrapper v3.0.0 (<2KB: immune to 3.2s APK timeout)
(function () {
  var VER = '4.1.15';
  var APP_VER = '3.3.5';
  window.FOBS_LIVE_PATCH_VERSION = VER;
  var BASE = (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) ? API_BASE_URL : 'https://fobstv.mediascopeit.tech';
  if (BASE.indexOf('fobstv.duckdns.org') !== -1) BASE = 'https://fobstv.mediascopeit.tech';

  // 1. Immediately bypass 3.2s AbortController in bundled app.js for /api/content & /api/series
  if (!window._fobsContentXhrFetchPatched && typeof window.fetch === 'function') {
    window._fobsContentXhrFetchPatched = true;
    var prevFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      if ((u.indexOf('/api/content') !== -1 || u.indexOf('/api/series/') !== -1 || u.indexOf('/api/auth/') !== -1) && (!init || !init.method || init.method.toUpperCase() === 'GET' || u.indexOf('/api/auth/') !== -1)) {
        return new Promise(function (resolve, reject) {
          try {
            var xhr = new XMLHttpRequest();
            xhr.open((init && init.method) ? init.method.toUpperCase() : 'GET', u, true);
            xhr.timeout = 60000;
            if (init && init.headers) {
              try {
                var h = init.headers;
                if (typeof h.forEach === 'function') h.forEach(function (v, k) { xhr.setRequestHeader(k, v); });
                else Object.keys(h).forEach(function (k) { xhr.setRequestHeader(k, h[k]); });
              } catch (_) {}
            } else {
              xhr.setRequestHeader('Accept', 'application/json');
            }
            xhr.onload = function () {
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(new Response(xhr.responseText, { status: xhr.status, statusText: 'OK', headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
              } else { reject(new Error('HTTP ' + xhr.status)); }
            };
            xhr.onerror = function () { reject(new Error('Network error')); };
            xhr.ontimeout = function () { reject(new Error('Timeout')); };
            if (init && init.signal) {
              if (init.signal.aborted) { xhr.abort(); return reject(new DOMException('Aborted', 'AbortError')); }
              init.signal.addEventListener('abort', function () { try { xhr.abort(); } catch (_) {} }, { once: true });
            }
            xhr.send(init && init.body ? init.body : null);
          } catch (e) { prevFetch(input, init).then(resolve, reject); }
        });
      }
      return prevFetch(input, init);
    };
  }

  // 2. Immediately suppress sticky "Server unavailable" when online
  if (typeof window.updateServerStatus === 'function' && !window.updateServerStatus._fobsPatched) {
    var origStatus = window.updateServerStatus;
    window.updateServerStatus = function (text, state) {
      if (navigator.onLine && text && String(text).toLowerCase().indexOf('server unavailable') !== -1) {
        var b = document.getElementById('serverStatusBar');
        if (b) { b.classList.add('hidden'); b.style.display = 'none'; }
        return;
      }
      return origStatus.apply(this, arguments);
    };
    window.updateServerStatus._fobsPatched = true;
  }
  try {
    var bar = document.getElementById('serverStatusBar');
    if (bar && navigator.onLine && (bar.textContent || '').toLowerCase().indexOf('server unavailable') !== -1) {
      bar.classList.add('hidden'); bar.style.display = 'none';
    }
  } catch (_) {}

  // 3. Execute cached full OTA synchronously if version matches, or fetch via 60s XHR
  function execFull(code) {
    if (!code || code.length < 100) return;
    var old = document.getElementById('fobsLivePatchFullScript');
    if (old) old.remove();
    var s = document.createElement('script');
    s.id = 'fobsLivePatchFullScript';
    s.textContent = code;
    document.head.appendChild(s);
  }

  var hasCached = false;
  try {
    var cVer = localStorage.getItem('fobs_live_patch_full_ver') || localStorage.getItem('fobs_live_patch_ver') || '0';
    var cCode = localStorage.getItem('fobs_live_patch_full_code') || localStorage.getItem('fobs_live_patch_code');
    if (cCode && cCode.length > 1000) {
      execFull(cCode);
      hasCached = true;
    }
    if (cVer === VER && hasCached) {
      // Still check in background in case server bumped past VER
    }
  } catch (_) {}

  try {
    var fx = new XMLHttpRequest();
    fx.open('GET', BASE + '/api/live-patch/full.js?v=' + encodeURIComponent(VER) + '&appVer=' + encodeURIComponent(APP_VER) + '&_t=' + Date.now(), true);
    fx.timeout = 60000;
    fx.onload = function () {
      if (fx.status >= 200 && fx.status < 300 && fx.responseText && fx.responseText.length > 1000) {
        try {
          var prevCode = localStorage.getItem('fobs_live_patch_full_code');
          localStorage.setItem('fobs_live_patch_full_code', fx.responseText);
          localStorage.setItem('fobs_live_patch_full_ver', VER);
          localStorage.setItem('fobs_live_patch_code', fx.responseText);
          if (!hasCached || prevCode !== fx.responseText) execFull(fx.responseText);
        } catch (_) {
          execFull(fx.responseText);
        }
      }
    };
    fx.send();
  } catch (_) {}
})();
