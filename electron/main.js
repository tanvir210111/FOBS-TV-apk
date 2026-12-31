const { app, BrowserWindow, Menu, session, shell, ipcMain, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');

const APP_VERSION = '3.3.5';

// Hardware Acceleration & Smooth 60-120fps Video Decode Switches
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,CanvasOopRasterization,SmoothScrolling,PlatformHEVCDecoderSupport');
app.commandLine.appendSwitch('disable-features', 'UseChromeOSDirectVideoDecoder,OutOfBlinkCors');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('high-dpi-support', '1');

// Ensure Windows Taskbar groups & shows official AppUserModelID
if (process.platform === 'win32') {
  app.setAppUserModelId('com.fobsmedia.tv.pc');
}

// Single-Instance Lock (prevents duplicate windows & IndexedDB lock conflicts)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

const SERVER_ORIGINS = [
  'https://fobstv.mediascopeit.tech',
  'https://tv.mediascopeit.tech',
  'https://fobstv.duckdns.org'
];

const FOBS_HOSTS = new Set([
  'fobstv.mediascopeit.tech',
  'tv.mediascopeit.tech',
  'fobstv.duckdns.org',
  'localhost',
  '127.0.0.1'
]);

const CLEAN_CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const FOBS_PC_UA = `${CLEAN_CHROME_UA} FOBS-TV-PC-App/${APP_VERSION} Electron/33.2.0`;

let mainWindow = null;
let activeOrigin = SERVER_ORIGINS[0];
let powerBlockerId = null;

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.width === 'number' && typeof parsed.height === 'number') {
      return {
        width: Math.max(960, parsed.width),
        height: Math.max(540, parsed.height),
        x: typeof parsed.x === 'number' ? parsed.x : undefined,
        y: typeof parsed.y === 'number' ? parsed.y : undefined,
        isMaximized: Boolean(parsed.isMaximized)
      };
    }
  } catch (_) {}
  return { width: 1366, height: 768, isMaximized: false };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? (win._lastNormalBounds || win.getNormalBounds()) : win.getBounds();
    fs.writeFileSync(getWindowStatePath(), JSON.stringify({
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized
    }), 'utf8');
  } catch (_) {}
}

function setKeepAwake(enable) {
  try {
    if (enable) {
      if (powerBlockerId === null || !powerSaveBlocker.isStarted(powerBlockerId)) {
        powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
      }
    } else if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
      powerBlockerId = null;
    }
  } catch (_) {}
}

function probeOrigin(origin, timeoutMs = 4500) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const req = https.get(`${origin}/api/health`, {
        timeout: timeoutMs,
        headers: {
          'User-Agent': FOBS_PC_UA,
          'X-FOBS-Client': 'pc-app'
        }
      }, (res) => {
        res.resume();
        done(res.statusCode >= 200 && res.statusCode < 500);
      });
      req.on('timeout', () => {
        try { req.destroy(); } catch (_) {}
        done(false);
      });
      req.on('error', () => done(false));
    } catch (_) {
      done(false);
    }
  });
}

async function resolveBestOrigin() {
  for (const origin of SERVER_ORIGINS) {
    const ok = await probeOrigin(origin, 4000);
    if (ok) return origin;
  }
  return null;
}

function getLoadingSplashDataUrl(statusText, isOfflineError = false) {
  const html = `<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="UTF-8">
<title>FOBS TV</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: radial-gradient(circle at 50% 35%, #0d1b36 0%, #05070e 70%);
    color: #f8fafc;
    font-family: "Segoe UI", system-ui, sans-serif;
    height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    user-select: none;
    overflow: hidden;
  }
  .box {
    text-align: center;
    max-width: 430px;
    padding: 36px 30px;
    border-radius: 24px;
    background: rgba(12, 19, 34, 0.85);
    border: 1px solid rgba(0, 242, 254, 0.25);
    box-shadow: 0 25px 60px rgba(0,0,0,0.75);
  }
  .logo {
    width: 68px;
    height: 68px;
    margin: 0 auto 16px;
    border-radius: 18px;
    background: linear-gradient(135deg, #00f2fe, #3b82f6);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 24px;
    color: #030712;
    box-shadow: 0 0 28px rgba(0, 242, 254, 0.4);
  }
  h1 {
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.5px;
    margin-bottom: 6px;
  }
  h1 span { color: #00f2fe; }
  .ver {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    color: #67e8f9;
    background: rgba(0, 242, 254, 0.12);
    border: 1px solid rgba(0, 242, 254, 0.3);
    padding: 3px 11px;
    border-radius: 999px;
    margin-bottom: 16px;
  }
  p {
    font-size: 13.5px;
    color: #94a3b8;
    line-height: 1.55;
    margin-bottom: 20px;
  }
  .spinner {
    width: 36px;
    height: 36px;
    margin: 0 auto;
    border-radius: 50%;
    border: 3px solid rgba(255,255,255,0.1);
    border-top-color: #00f2fe;
    animation: spin 0.85s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .btn {
    display: inline-block;
    padding: 12px 26px;
    border-radius: 12px;
    border: none;
    background: linear-gradient(135deg, #00f2fe, #3b82f6);
    color: #030712;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 8px 22px rgba(0, 242, 254, 0.3);
  }
  .btn:hover { opacity: 0.92; }
</style>
</head>
<body>
  <div class="box">
    <div class="logo">FTV</div>
    <h1>FOBS <span>TV</span></h1>
    <div class="ver">Windows Desktop v${APP_VERSION}</div>
    <p>${statusText}</p>
    ${isOfflineError
      ? `<button class="btn" onclick="window.FobsDesktop && window.FobsDesktop.reloadApp()">আবার চেষ্টা করুন (Retry Connection)</button>`
      : `<div class="spinner"></div>`}
  </div>
  ${isOfflineError ? `<script>window.addEventListener('online', () => { if (window.FobsDesktop) window.FobsDesktop.reloadApp(); });</script>` : ''}
</body>
</html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function isFobsHost(urlStr) {
  try {
    const u = new URL(urlStr);
    return FOBS_HOSTS.has(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

function isGoogleAuthHost(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return h.endsWith('google.com') || h.endsWith('googleapis.com') || h.endsWith('gstatic.com') || h.endsWith('googleusercontent.com');
  } catch (_) {
    return false;
  }
}

function configureSession() {
  const ses = session.defaultSession;

  // Grant media, fullscreen, storage & notifications cleanly for FOBS TV
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['media', 'fullscreen', 'notifications', 'persistent-storage', 'clipboard-sanitized-write', 'idle-detection'];
    callback(allowed.includes(permission));
  });

  // Scoped header injection:
  // 1) Official FOBS TV servers get PC signature & X-FOBS-Client: pc-app
  // 2) Google Auth gets clean Chrome UA so OAuth never blocks Electron
  // 3) Third-party video/HLS CDNs get clean Chrome UA & NO custom X-FOBS-* headers (fixes CDN 403/CORS!)
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders || {};
    if (isFobsHost(details.url)) {
      headers['User-Agent'] = FOBS_PC_UA;
      headers['X-FOBS-Client'] = 'pc-app';
    } else if (isGoogleAuthHost(details.url)) {
      headers['User-Agent'] = CLEAN_CHROME_UA;
      delete headers['X-FOBS-Client'];
      delete headers['x-fobs-client'];
    } else {
      headers['User-Agent'] = CLEAN_CHROME_UA;
      delete headers['X-FOBS-Client'];
      delete headers['x-fobs-client'];
    }
    callback({ cancel: false, requestHeaders: headers });
  });

  // Smooth native Windows file download progress on taskbar
  ses.on('will-download', (event, item) => {
    item.on('updated', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        const total = item.getTotalBytes();
        const rec = item.getReceivedBytes();
        if (total > 0) {
          mainWindow.setProgressBar(Math.min(1, rec / total));
        }
      }
    });
    item.once('done', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setProgressBar(-1);
      }
    });
  });
}

async function connectAndLoadApp(win) {
  if (!win || win.isDestroyed()) return;
  try {
    await win.loadURL(getLoadingSplashDataUrl('হাই-স্পিড স্ট্রিমিং সার্ভারের সাথে সংযোগ হচ্ছে...'));
  } catch (_) {}

  const best = await resolveBestOrigin();
  if (!win || win.isDestroyed()) return;

  if (!best) {
    try {
      await win.loadURL(getLoadingSplashDataUrl('ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। আপনার Wi-Fi বা ইন্টারনেট চালু করে Retry চাপুন।', true));
    } catch (_) {}
    return;
  }

  activeOrigin = best;
  try {
    await win.loadURL(`${activeOrigin}/?fobs_app=pc&v=${APP_VERSION}`, {
      userAgent: FOBS_PC_UA,
      extraHeaders: 'X-FOBS-Client: pc-app\n'
    });
  } catch (_) {
    if (!win.isDestroyed()) {
      win.loadURL(getLoadingSplashDataUrl('সার্ভার লোড করতে সমস্যা হয়েছে। দয়া করে আবার চেষ্টা করুন।', true)).catch(() => {});
    }
  }
}

function createWindow() {
  const winState = loadWindowState();
  const iconFile = fs.existsSync(path.join(__dirname, 'icon.ico'))
    ? path.join(__dirname, 'icon.ico')
    : path.join(__dirname, 'icon.png');

  mainWindow = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 960,
    minHeight: 560,
    backgroundColor: '#05070e',
    title: 'FOBS TV',
    icon: iconFile,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  if (winState.isMaximized) {
    mainWindow.maximize();
  }

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('resize', () => {
    if (mainWindow && !mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      mainWindow._lastNormalBounds = mainWindow.getBounds();
    }
  });

  mainWindow.on('move', () => {
    if (mainWindow && !mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      mainWindow._lastNormalBounds = mainWindow.getBounds();
    }
  });

  mainWindow.on('close', () => {
    saveWindowState(mainWindow);
    setKeepAwake(false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Automatically pause sleep blocker when audio stops/starts playing
  mainWindow.webContents.on('media-started-playing', () => setKeepAwake(true));
  mainWindow.webContents.on('media-paused', () => setKeepAwake(false));

  // Route external links (Telegram, WhatsApp, Facebook, Browser Downloads) to Windows OS browser,
  // while keeping Google OAuth sign-in popups inside a clean auth modal window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url) return { action: 'deny' };
    if (isGoogleAuthHost(url) || isFobsHost(url)) {
      if (url.includes('/download/') && (url.endsWith('.apk') || url.endsWith('.zip'))) {
        shell.openExternal(url).catch(() => {});
        return { action: 'deny' };
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          center: true,
          autoHideMenuBar: true,
          backgroundColor: '#070b14',
          icon: iconFile,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true
          }
        }
      };
    }
    if (/^https?:\/\/|^mailto:|^tg:|^whatsapp:/i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Prevent accidental top-level navigation away from FOBS TV onto external ad/social pages
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url || url.startsWith('data:')) return;
    if (!isFobsHost(url) && !isGoogleAuthHost(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });

  // Automatic failover recovery if main frame fails to load mid-session
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // Ignore aborted loads (-3)
    if (validatedURL && validatedURL.startsWith('data:')) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(getLoadingSplashDataUrl('নেটওয়ার্ক সংযোগ বিচ্ছিন্ন হয়েছে। ইন্টারনেট চেক করে Retry চাপুন।', true)).catch(() => {});
    }
  });

  // Native Desktop Keyboard Shortcuts (F11, Alt+Enter, F5 / Ctrl+R, Zoom, DevTools)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !mainWindow || mainWindow.isDestroyed()) return;

    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }

    if (input.key === 'F5' || (input.control && !input.shift && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      if (mainWindow.webContents.getURL().startsWith('data:')) {
        connectAndLoadApp(mainWindow);
      } else {
        mainWindow.webContents.reload();
      }
      return;
    }

    if (input.control && input.shift && input.key.toLowerCase() === 'r') {
      event.preventDefault();
      mainWindow.webContents.reloadIgnoringCache();
      return;
    }

    if (input.control && input.key === '0') {
      mainWindow.webContents.setZoomLevel(0);
    } else if (input.control && (input.key === '+' || input.key === '=')) {
      mainWindow.webContents.setZoomLevel(Math.min(3, mainWindow.webContents.getZoomLevel() + 0.5));
    } else if (input.control && input.key === '-') {
      mainWindow.webContents.setZoomLevel(Math.max(-2, mainWindow.webContents.getZoomLevel() - 0.5));
    }
  });

  connectAndLoadApp(mainWindow);
}

// IPC Handlers for Renderer Preload Bridge
ipcMain.handle('fobs:toggle-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('fobs:set-fullscreen', (_e, flag) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  mainWindow.setFullScreen(Boolean(flag));
  return mainWindow.isFullScreen();
});

ipcMain.handle('fobs:is-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isFullScreen();
});

ipcMain.on('fobs:keep-awake', (_e, active) => {
  setKeepAwake(Boolean(active));
});

ipcMain.handle('fobs:open-external', async (_e, url) => {
  if (url && /^https?:\/\/|^mailto:|^tg:|^whatsapp:/i.test(url)) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

ipcMain.on('fobs:reload-app', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    connectAndLoadApp(mainWindow);
  }
});

ipcMain.handle('fobs:clear-cache-reload', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    await session.defaultSession.clearCache();
    connectAndLoadApp(mainWindow);
    return true;
  }
  return false;
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  configureSession();
  // One-time cache clear when upgrading PC app version so fresh UI/JS/fonts load immediately
  try {
    const verFile = path.join(app.getPath('userData'), 'last-app-version.txt');
    const prevVer = fs.existsSync(verFile) ? fs.readFileSync(verFile, 'utf8').trim() : '';
    if (prevVer !== APP_VERSION) {
      await session.defaultSession.clearCache();
      fs.writeFileSync(verFile, APP_VERSION, 'utf8');
    }
  } catch (_) {}
  createWindow();
});

app.on('window-all-closed', () => {
  setKeepAwake(false);
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
