const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
const https = require('https');
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { Transform } = require('stream');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');

const compression = require('compression');

const streamHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15000,       // Send TCP keepalive probes every 15s to prevent CDN idle-timeout
  maxSockets: 300,
  maxFreeSockets: 100,
  timeout: 60000,              // Increased: 60s socket-level idle timeout (was 15s — caused mid-stream drop)
  family: 4, // Force IPv4 to prevent 18-second IPv6 timeout on VPS
  rejectUnauthorized: false
});
const app = express();
const PORT = process.env.PORT || 7000;

const movieboxService = require('./services/movieboxService');
const hdhub4uService = require('./services/hdhub4uService');
const rtallyService = require('./services/rtallyService');
const movieboxStreamCache = new Map(); // key -> { media, timestamp }
const movieboxResolvingMap = new Map(); // key -> in-flight promise for deduplication
const streamFirstChunkCache = new Map(); // cleanUrlHash -> { buffer, contentType, totalLength }
const STREAM_CACHE_FILE = path.join(__dirname, 'data', 'moviebox_stream_cache.json');
const STREAM_CACHE_DIR = path.join(__dirname, 'data', 'stream_cache');
if (!fs.existsSync(STREAM_CACHE_DIR)) {
  try { fs.mkdirSync(STREAM_CACHE_DIR, { recursive: true }); } catch (_) { }
}

function extractMovieBoxExpiry(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const u = new URL(urlStr);
    const tParam = u.searchParams.get('t');
    if (tParam) {
      const expSec = parseInt(tParam, 10);
      if (!isNaN(expSec) && expSec > 0) {
        // MovieBox CDN token generation timestamp. Expiry is 4 hours (14400s) after generation.
        return (expSec + 14400) * 1000;
      }
    }
    const policyParam = u.searchParams.get('Policy');
    if (policyParam) {
      try {
        const decoded = Buffer.from(policyParam, 'base64').toString('utf8');
        const match = decoded.match(/"EpochTime":\s*(\d+)/);
        if (match) return parseInt(match[1], 10) * 1000;
      } catch (_) { }
    }
  } catch (_) { }
  return null;
}

function isMovieBoxUrlExpired(urlStr, bufferMs = 15 * 60 * 1000) {
  if (!urlStr || typeof urlStr !== 'string') return true;
  const expMs = extractMovieBoxExpiry(urlStr);
  if (expMs) {
    return (expMs - Date.now() < bufferMs);
  }
  return false;
}

function getValidCachedMovieBoxMedia(cacheKey) {
  const cachedEntry = movieboxStreamCache.get(cacheKey);
  if (!cachedEntry) {
    const mbCached = movieboxService.cache?.get(cacheKey);
    if (mbCached && mbCached.expireAt > Date.now() && !isMovieBoxUrlExpired(mbCached.data?.streamUrl)) {
      movieboxStreamCache.set(cacheKey, { media: mbCached.data, timestamp: Date.now() });
      return mbCached.data;
    }
    // Cross-worker disk cache check so all 8 PM2 workers share resolved URLs in < 0.5ms
    try {
      const safeKey = String(cacheKey).replace(/[^a-zA-Z0-9_.-]/g, '_');
      const mediaFile = path.join(STREAM_CACHE_DIR, `${safeKey}.media.json`);
      if (fs.existsSync(mediaFile)) {
        const diskEntry = JSON.parse(fs.readFileSync(mediaFile, 'utf8'));
        if (diskEntry && diskEntry.media && (Date.now() - (diskEntry.timestamp || 0)) < 210 * 60 * 1000 && !isMovieBoxUrlExpired(diskEntry.media.streamUrl)) {
          movieboxStreamCache.set(cacheKey, { media: diskEntry.media, timestamp: diskEntry.timestamp });
          return diskEntry.media;
        }
      }
    } catch (_) { }
    return null;
  }
  if (Date.now() - cachedEntry.timestamp >= 210 * 60 * 1000) {
    movieboxStreamCache.delete(cacheKey);
    return null;
  }
  if (isMovieBoxUrlExpired(cachedEntry.media?.streamUrl)) {
    movieboxStreamCache.delete(cacheKey);
    return null;
  }
  return cachedEntry.media;
}

function setValidCachedMovieBoxMedia(cacheKey, media) {
  if (!cacheKey || !media) return;
  const now = Date.now();
  movieboxStreamCache.set(cacheKey, { media, timestamp: now });
  try {
    const safeKey = String(cacheKey).replace(/[^a-zA-Z0-9_.-]/g, '_');
    const mediaFile = path.join(STREAM_CACHE_DIR, `${safeKey}.media.json`);
    fs.writeFile(mediaFile, JSON.stringify({ media, timestamp: now }), () => { });
  } catch (_) { }
  try {
    if (movieboxService && movieboxService.cache) {
      movieboxService.cache.set(cacheKey, { data: media, expireAt: now + 6 * 3600 * 1000 });
      if (typeof movieboxService._saveDiskCache === 'function') {
        movieboxService._saveDiskCache();
      }
    }
  } catch (_) { }
}

function getFirstChunkFromCache(cleanUrlHash) {
  if (streamFirstChunkCache.has(cleanUrlHash)) {
    return streamFirstChunkCache.get(cleanUrlHash);
  }
  try {
    const chunkPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_first.bin`);
    const chunkMetaPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_first.json`);
    if (fs.existsSync(chunkPath) && fs.existsSync(chunkMetaPath)) {
      const meta = JSON.parse(fs.readFileSync(chunkMetaPath, 'utf8'));
      const buffer = fs.readFileSync(chunkPath);
      const entry = {
        buffer,
        contentType: meta.contentType || 'video/mp4',
        totalLength: meta.totalLength
      };
      if (streamFirstChunkCache.size > 250) {
        const oldest = streamFirstChunkCache.keys().next().value;
        streamFirstChunkCache.delete(oldest);
      }
      streamFirstChunkCache.set(cleanUrlHash, entry);
      return entry;
    }
  } catch (_) { }
  return null;
}

function saveFirstChunkToCache(cleanUrlHash, buffer, contentType, totalLength) {
  if (!cleanUrlHash || !buffer || buffer.length === 0) return;
  const entry = {
    buffer,
    contentType: contentType || 'video/mp4',
    totalLength: totalLength || null
  };
  if (streamFirstChunkCache.size > 250) {
    const oldest = streamFirstChunkCache.keys().next().value;
    streamFirstChunkCache.delete(oldest);
  }
  streamFirstChunkCache.set(cleanUrlHash, entry);
  try {
    const chunkPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_first.bin`);
    const chunkMetaPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_first.json`);
    fs.writeFile(chunkPath, buffer, () => { });
    fs.writeFile(chunkMetaPath, JSON.stringify({ contentType: entry.contentType, totalLength: entry.totalLength }), () => { });
  } catch (_) { }
}

async function prewarmStreamFirstChunk(url, referer = 'https://movieboxapp.in/') {
  if (!url || typeof url !== 'string' || !url.startsWith('http')) return;
  const cleanHash = crypto.createHash('md5').update(url.split('?')[0]).digest('hex');
  if (streamFirstChunkCache.has(cleanHash)) return;
  const chunkPath = path.join(STREAM_CACHE_DIR, `${cleanHash}_first.bin`);
  if (fs.existsSync(chunkPath)) return;

  try {
    const res = await axios({
      method: 'GET',
      url,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Referer': referer,
        'Origin': referer.replace(/\/$/, ''),
        'Range': 'bytes=0-4194303'
      },
      httpsAgent: streamHttpsAgent,
      responseType: 'arraybuffer',
      timeout: 15000,
      validateStatus: (s) => s === 206 || s === 200
    });

    if (res.status === 206 || res.status === 200) {
      const buffer = Buffer.from(res.data);
      const cr = res.headers['content-range'];
      let totalLen = null;
      if (cr) {
        const m = cr.match(/bytes\s+\d+-\d+\/(\d+)/);
        if (m) totalLen = parseInt(m[1], 10);
      } else if (res.headers['content-length']) {
        totalLen = parseInt(res.headers['content-length'], 10);
      }
      const cType = res.headers['content-type'] || 'video/mp4';
      saveFirstChunkToCache(cleanHash, buffer, cType, totalLen);
    }
  } catch (_) { }
}

// Continuous Full-Video Background Downloader (Netflix/YouTube-style VPS RAM/SSD Cache)
const activeFullDownloads = new Map();
const MAX_FULL_CACHE_BYTES = 40 * 1024 * 1024 * 1024; // 40 GB cap on 366 GB free SSD
let lastFullCacheCleanupAt = 0;

function cleanupFullVideoCacheIfNeeded() {
  const now = Date.now();
  if (now - lastFullCacheCleanupAt < 10 * 60 * 1000) return;
  lastFullCacheCleanupAt = now;
  fs.readdir(STREAM_CACHE_DIR, (err, files) => {
    if (err || !Array.isArray(files)) return;
    const binFiles = files.filter(f => f.endsWith('_full.bin'));
    const stats = [];
    let totalSize = 0;
    for (const f of binFiles) {
      try {
        const fp = path.join(STREAM_CACHE_DIR, f);
        const st = fs.statSync(fp);
        totalSize += st.size;
        stats.push({ name: f, path: fp, size: st.size, mtime: st.mtimeMs });
      } catch (_) { }
    }
    if (totalSize <= MAX_FULL_CACHE_BYTES) return;
    stats.sort((a, b) => a.mtime - b.mtime);
    for (const item of stats) {
      if (totalSize <= MAX_FULL_CACHE_BYTES * 0.85) break;
      try {
        fs.unlinkSync(item.path);
        const metaP = item.path.replace(/_full\.bin$/, '_full.json');
        if (fs.existsSync(metaP)) fs.unlinkSync(metaP);
        totalSize -= item.size;
      } catch (_) { }
    }
  });
}

function startFullVideoBackgroundDownload(cleanHash, streamUrl, baseHeaders = {}) {
  if (!cleanHash || !streamUrl || !streamUrl.startsWith('http')) return;
  if (activeFullDownloads.has(cleanHash)) return;

  const fullBinPath = path.join(STREAM_CACHE_DIR, `${cleanHash}_full.bin`);
  const fullMetaPath = path.join(STREAM_CACHE_DIR, `${cleanHash}_full.json`);
  const lockPath = path.join(STREAM_CACHE_DIR, `${cleanHash}_full.lock`);

  // Check if already completely cached on disk
  try {
    if (fs.existsSync(fullMetaPath) && fs.existsSync(fullBinPath)) {
      const meta = JSON.parse(fs.readFileSync(fullMetaPath, 'utf-8'));
      const st = fs.statSync(fullBinPath);
      if (meta && meta.done && meta.totalLength > 0 && st.size >= meta.totalLength) {
        return;
      }
    }
    // Cluster coordination: skip if another PM2 worker is actively downloading this video
    if (fs.existsSync(lockPath)) {
      const lockStat = fs.statSync(lockPath);
      if (Date.now() - lockStat.mtimeMs < 12000) return;
    }
  } catch (_) { }

  cleanupFullVideoCacheIfNeeded();

  const state = { downloadedBytes: 0, totalLength: 0, contentType: 'video/mp4', done: false };
  activeFullDownloads.set(cleanHash, state);

  (async () => {
    let retries = 0;
    const maxRetries = 15;
    try {
      while (!state.done && retries <= maxRetries) {
        let startOffset = 0;
        try {
          if (fs.existsSync(fullBinPath)) {
            startOffset = fs.statSync(fullBinPath).size;
          }
          if (fs.existsSync(fullMetaPath)) {
            const existingMeta = JSON.parse(fs.readFileSync(fullMetaPath, 'utf-8'));
            if (existingMeta.totalLength > 0) state.totalLength = existingMeta.totalLength;
            if (existingMeta.contentType) state.contentType = existingMeta.contentType;
            if (existingMeta.done && state.totalLength > 0 && startOffset >= state.totalLength) {
              state.downloadedBytes = startOffset;
              state.done = true;
              break;
            }
          }
        } catch (_) { }

        state.downloadedBytes = startOffset;
        try { fs.writeFileSync(lockPath, String(process.pid)); } catch (_) { }

        const reqHeaders = {
          'User-Agent': baseHeaders['User-Agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept': '*/*',
          'Referer': baseHeaders['Referer'] || 'https://movieboxapp.in/',
          'Origin': baseHeaders['Origin'] || 'https://movieboxapp.in',
          'Range': `bytes=${startOffset}-`
        };

        let resp;
        try {
          resp = await axios({
            method: 'GET',
            url: streamUrl,
            headers: reqHeaders,
            httpsAgent: streamHttpsAgent,
            responseType: 'stream',
            maxRedirects: 5,
            timeout: 20000,
            validateStatus: (s) => s === 200 || s === 206 || s === 416
          });
        } catch (err) {
          retries++;
          await new Promise(r => setTimeout(r, 600));
          continue;
        }

        if (resp.status === 416) {
          if (state.totalLength > 0 && startOffset >= state.totalLength) {
            state.done = true;
            try {
              fs.writeFileSync(fullMetaPath, JSON.stringify({
                totalLength: state.totalLength,
                contentType: state.contentType,
                downloadedBytes: startOffset,
                done: true,
                updatedAt: Date.now()
              }));
            } catch (_) { }
          }
          try { resp.data.destroy(); } catch (_) { }
          break;
        }

        const cr = resp.headers['content-range'];
        if (cr) {
          const m = cr.match(/bytes\s+\d+-\d+\/(\d+)/);
          if (m) state.totalLength = parseInt(m[1], 10);
        } else if (resp.headers['content-length'] && startOffset === 0) {
          state.totalLength = parseInt(resp.headers['content-length'], 10);
        }
        if (resp.headers['content-type'] && resp.headers['content-type'] !== 'application/octet-stream') {
          state.contentType = resp.headers['content-type'];
        }

        // If upstream returned 200 instead of 206, restart file from 0
        const writeFlags = (resp.status === 200 || startOffset === 0) ? 'w' : 'a';
        if (writeFlags === 'w') state.downloadedBytes = 0;

        try {
          fs.writeFileSync(fullMetaPath, JSON.stringify({
            totalLength: state.totalLength,
            contentType: state.contentType,
            downloadedBytes: state.downloadedBytes,
            done: false,
            updatedAt: Date.now()
          }));
        } catch (_) { }

        const ws = fs.createWriteStream(fullBinPath, { flags: writeFlags });
        const firstChunks = [];
        let firstBytes = 0;
        const needFirstChunk = (writeFlags === 'w' && !streamFirstChunkCache.has(cleanHash));
        let lastLockUpdate = Date.now();

        await new Promise((resolve) => {
          let settled = false;
          const finish = (isRetryable) => {
            if (settled) return;
            settled = true;
            try { ws.end(); } catch (_) { }
            if (needFirstChunk && firstChunks.length > 0 && !streamFirstChunkCache.has(cleanHash)) {
              try {
                saveFirstChunkToCache(cleanHash, Buffer.concat(firstChunks), state.contentType, state.totalLength || null);
              } catch (_) { }
            }
            if (state.totalLength > 0 && state.downloadedBytes >= state.totalLength) {
              state.done = true;
            } else if (isRetryable) {
              retries++;
            }
            try {
              fs.writeFileSync(fullMetaPath, JSON.stringify({
                totalLength: state.totalLength,
                contentType: state.contentType,
                downloadedBytes: state.downloadedBytes,
                done: state.done,
                updatedAt: Date.now()
              }));
            } catch (_) { }
            resolve();
          };

          resp.data.on('data', (chunk) => {
            ws.write(chunk);
            state.downloadedBytes += chunk.length;
            if (needFirstChunk && firstBytes < 4 * 1024 * 1024) {
              firstChunks.push(chunk);
              firstBytes += chunk.length;
              if (firstBytes >= 4 * 1024 * 1024) {
                try {
                  saveFirstChunkToCache(cleanHash, Buffer.concat(firstChunks), state.contentType, state.totalLength || null);
                } catch (_) { }
              }
            }
            const nowTs = Date.now();
            if (nowTs - lastLockUpdate > 3000) {
              lastLockUpdate = nowTs;
              try { fs.utimesSync(lockPath, new Date(), new Date()); } catch (_) { }
            }
          });

          resp.data.on('end', () => finish(true));
          resp.data.on('error', () => finish(true));
          ws.on('error', () => finish(false));
        });

        if (!state.done) {
          await new Promise(r => setTimeout(r, 400));
        }
      }
    } catch (_) {
    } finally {
      try { if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath); } catch (_) { }
      activeFullDownloads.delete(cleanHash);
    }
  })();
}

function selectResolutionMatch(qualities, requestedQ) {
  if (!Array.isArray(qualities) || qualities.length === 0) return null;
  const qNum = parseInt(requestedQ, 10) || 0;
  if (qNum <= 0) {
    return qualities.find(q => parseInt(q.resolution, 10) === 480)
      || qualities.find(q => parseInt(q.resolution, 10) === 360)
      || qualities.find(q => parseInt(q.resolution, 10) === 720)
      || qualities[0];
  }

  // 1. Exact resolution match
  const exact = qualities.find(q => parseInt(q.resolution, 10) === qNum);
  if (exact && exact.url) return exact;

  // 2. If user requested HD (720p or 1080p), strictly prioritize HD over SD
  if (qNum >= 720) {
    if (qNum === 720) {
      const fhd = qualities.find(q => parseInt(q.resolution, 10) === 1080);
      if (fhd && fhd.url) return fhd;
    }
    if (qNum === 1080) {
      const hd = qualities.find(q => parseInt(q.resolution, 10) === 720);
      if (hd && hd.url) return hd;
    }
    const sortedDesc = [...qualities].sort((a, b) => (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0));
    return sortedDesc[0];
  }

  // 3. For SD (480p / 360p)
  if (qNum === 480) {
    const q360 = qualities.find(q => parseInt(q.resolution, 10) === 360);
    if (q360 && q360.url) return q360;
  }
  if (qNum === 360) {
    const q480 = qualities.find(q => parseInt(q.resolution, 10) === 480);
    if (q480 && q480.url) return q480;
  }

  const sorted = [...qualities].sort((a, b) => {
    return Math.abs((parseInt(a.resolution, 10) || 0) - qNum) - Math.abs((parseInt(b.resolution, 10) || 0) - qNum);
  });
  return sorted[0];
}
const liveTvService = require('./services/liveTvService');
const syncService = require('./services/syncService');
const dbService = require('./services/dbService');
const authService = require('./services/authService');
const subtitleService = require('./services/subtitleService');
const adminService = require('./services/adminService');
const autoImportService = require('./services/autoImportService');

const ALLOWED_API_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'fobstv.duckdns.org',
  'www.fobstv.duckdns.org',
  'fobstv.mediascopeit.tech',
  'www.fobstv.mediascopeit.tech',
  'tv.mediascopeit.tech'
]);

const ALLOWED_API_ORIGINS = new Set([
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost:7000',
  'http://127.0.0.1:7000',
  'https://fobstv.duckdns.org',
  'http://fobstv.duckdns.org',
  'https://www.fobstv.duckdns.org',
  'https://fobstv.mediascopeit.tech',
  'http://fobstv.mediascopeit.tech',
  'https://www.fobstv.mediascopeit.tech',
  'https://tv.mediascopeit.tech',
  'http://tv.mediascopeit.tech',
  'file://'
]);

function isAllowedOriginHeader(origin) {
  if (!origin) return true;
  const o = String(origin).trim();
  if (ALLOWED_API_ORIGINS.has(o)) return true;
  try {
    const u = new URL(o);
    return ALLOWED_API_HOSTS.has(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

function isAllowedRefererHeader(referer) {
  if (!referer) return true;
  try {
    const u = new URL(String(referer).trim());
    return ALLOWED_API_HOSTS.has(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

function getAllowedCorsOrigin(req) {
  const origin = req && req.headers ? req.headers.origin : '';
  if (origin && isAllowedOriginHeader(origin)) return origin;
  return '';
}

function applySafeCorsHeaders(req, res) {
  const allowed = getAllowedCorsOrigin(req);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', allowed);
    res.setHeader('Vary', 'Origin');
  }
}

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || isAllowedOriginHeader(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'Accept', 'Origin', 'X-Requested-With', 'X-FOBS-Client', 'X-Viewer-Id', 'X-App-Version', 'X-User-Id']
}));

// Global Security Headers + Anti-Scraping & Third-Party API Abuse Shield
const _apiRateBuckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of _apiRateBuckets.entries()) {
    if (now > b.resetAt) _apiRateBuckets.delete(k);
  }
}, 60000).unref();

function checkApiRateLimit(ip, bucketKey, maxReq, windowMs) {
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  let b = _apiRateBuckets.get(key);
  if (!b || now > b.resetAt) {
    b = { count: 1, resetAt: now + windowMs };
    _apiRateBuckets.set(key, b);
    return true;
  }
  b.count++;
  return b.count <= maxReq;
}

const SCRAPER_UA_REGEX = /curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|scrapy|puppeteer|playwright|selenium|headlesschrome|phantomjs|go-http-client|axios\/|node-fetch|undici|postmanruntime|insomnia|libwww-perl|httrack|webcopier|sqlmap|nikto/i;
const BLOCKED_PROXY_IP_REGEX = /^(185\.27\.134\.|185\.27\.132\.)/;

app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const p = req.path || '';
  if (!p.startsWith('/api') && p !== '/health') {
    return next();
  }

  const rawIp = String(req.headers['x-forwarded-for'] || req.ip || req.connection?.remoteAddress || '').split(',')[0].trim();
  const isLocalServer = rawIp === '127.0.0.1' || rawIp === '::1' || rawIp === '::ffff:127.0.0.1';
  if (isLocalServer) return next();

  // 0. Block known third-party PHP/hosting proxy server IPs (e.g. InfinityFree/byzar.freedev.app)
  if (BLOCKED_PROXY_IP_REGEX.test(rawIp)) {
    return res.status(403).json({ success: false, error: 'Forbidden: proxy server IP blocked' });
  }

  const origin = req.headers.origin || '';
  const referer = req.headers.referer || '';
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const ua = String(req.headers['user-agent'] || '');

  // 1. Block unauthorized Origin (blocks external sites like byzar.freedev.app)
  if (origin && !isAllowedOriginHeader(origin)) {
    return res.status(403).json({ success: false, error: 'Forbidden: unauthorized origin' });
  }

  // 2. Block unauthorized Referer
  if (referer && !isAllowedRefererHeader(referer)) {
    return res.status(403).json({ success: false, error: 'Forbidden: unauthorized referer' });
  }

  // 3. Block third-party sites that strip Referer (<meta name="referrer" content="no-referrer">) on JSON/API endpoints
  // (Allow media stream endpoints if Referer was omitted by Android WebView/ExoPlayer native <video> stack)
  const isMediaStreamRoute = (p.startsWith('/api/moviebox/stream') && req.query.json !== '1') || p.startsWith('/api/hdhub4u/stream') || p.startsWith('/api/hdhub4u/proxy') || p.startsWith('/api/hdhub4u/download') || p.startsWith('/api/hdhub4u/subtitle.vtt') || p.startsWith('/api/rtally/stream') || p.startsWith('/api/rtally/download') || p.startsWith('/api/kdramasmaza/stream') || p.startsWith('/api/kdramasmaza/download') || p.startsWith('/api/kdramasmaza/image') || p.startsWith('/api/gdflix/') || p.startsWith('/api/request-badge/download') || p.startsWith('/api/stream') || p.startsWith('/api/live-proxy') || p.startsWith('/api/speedo');
  if (secFetchSite === 'cross-site' && !origin && !referer && !isMediaStreamRoute) {
    return res.status(403).json({ success: false, error: 'Forbidden: cross-site hotlinking blocked' });
  }

  // 3b. Block server-to-server PHP/cURL proxies (empty Origin & empty Referer) on JSON/catalog/subtitle APIs
  const isPcElectron = ua.includes('Electron') || ua.includes('FOBS-TV-PC') || req.headers['x-fobs-client'] === 'pc-app';
  const requiresAppOriginOrReferer = !isMediaStreamRoute && !p.startsWith('/api/download') && !p.startsWith('/api/health') && p !== '/health';
  if (requiresAppOriginOrReferer && !origin && !referer && !isPcElectron) {
    return res.status(403).json({ success: false, error: 'Forbidden: missing app origin' });
  }

  // 4. Block automated scrapers / CLI tools / headless browsers
  if (SCRAPER_UA_REGEX.test(ua)) {
    return res.status(403).json({ success: false, error: 'Forbidden: automated scraping blocked' });
  }

  // 5. Per-IP Sliding-Window Rate Limiting
  if (p === '/api/content') {
    if (!checkApiRateLimit(rawIp, 'content', 15, 5 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/hdhub4u/stream') || p.startsWith('/api/hdhub4u/proxy')) {
    if (!checkApiRateLimit(rawIp, 'hdhubhls', 500, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/hdhub4u/info') || p.startsWith('/api/hdhub4u/episodes-info') || p.startsWith('/api/hdhub4u/subtitle.vtt')) {
    if (!checkApiRateLimit(rawIp, 'hdhubinfo', 120, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/hdhub4u/download')) {
    if (!checkApiRateLimit(rawIp, 'hdhubdl', 25, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/moviebox/stream') || p.startsWith('/api/subtitles')) {
    if (!checkApiRateLimit(rawIp, 'mbstream', 80, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/stream') || p.startsWith('/api/live-proxy') || p.startsWith('/api/speedo')) {
    if (!checkApiRateLimit(rawIp, 'streamproxy', 200, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  } else if (p.startsWith('/api/search') || p.startsWith('/api/media') || p.startsWith('/api/series')) {
    if (!checkApiRateLimit(rawIp, 'catalog', 70, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
  }

  next();
});
app.use(compression({
  threshold: 1024,
  level: 6,
  filter: (req, res) => {
    // Never compress video streaming or download routes - preserves HTTP 206 byte-ranges & zero-buffering
    if (req.path.includes('/stream') || req.path.includes('/download')) {
      return false;
    }
    return compression.filter(req, res);
  }
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
// Prevent browser caching for admin panel assets so updates are immediate
app.use((req, res, next) => {
  if (req.path.startsWith('/admin') || req.path.endsWith('.html') || req.path.endsWith('.js') || req.path.endsWith('.css')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// ============================================================
// BROWSER ACCESS PROHIBITION & OFFICIAL APP PROTECTION
// Redirects standard external web browsers to /download page
// Allows official PC App (Electron), TV Apps, Android Mobile App, Admin, & APIs
// ============================================================
app.use((req, res, next) => {
  const p = req.path;
  // Always allow admin, APIs, download portal, ads, static files, and verification bots
  if (
    p.startsWith('/admin') ||
    p.startsWith('/ai-admin') ||
    p.startsWith('/api') ||
    p.startsWith('/download') ||
    p.startsWith('/ads') ||
    p.startsWith('/uploads') ||
    p === '/health' ||
    p === '/sw.js' ||
    p === '/live-patch.js' ||
    p.endsWith('.js') ||
    p.endsWith('.css') ||
    p.endsWith('.json') ||
    p.endsWith('.png') ||
    p.endsWith('.jpg') ||
    p.endsWith('.jpeg') ||
    p.endsWith('.webp') ||
    p.endsWith('.svg') ||
    p.endsWith('.ico') ||
    p.endsWith('.m3u8') ||
    p.endsWith('.ts') ||
    p.endsWith('.mp4') ||
    p.endsWith('.srt') ||
    p.endsWith('.vtt') ||
    p.endsWith('.txt')
  ) {
    return next();
  }

  const ua = req.headers['user-agent'] || '';
  const clientHeader = req.headers['x-fobs-client'] || '';
  const requestedWith = req.headers['x-requested-with'] || '';
  const appParam = req.query.fobs_app || req.query.app;

  // 1. Official PC Desktop App (Electron sends FOBS-TV-PC-App / Electron in UA and X-FOBS-Client: pc-app)
  const isPcApp = ua.includes('FOBS-TV-PC') ||
    ua.includes('Electron') ||
    clientHeader === 'pc-app';

  // 2. Official TV Apps (Android TV, Fire TV, Smart TV, Tizen, WebOS, Leanback, AppleTV)
  const isTvApp = /Android TV|GoogleTV|Leanback|SmartTV|Tizen|Web0S|BRAVIA|AFT|AppleTV|HbbTV|CrKey/i.test(ua) ||
    clientHeader === 'tv-app';

  // 3. Official Android Mobile App (Capacitor / Native WebView)
  const isMobileApp = requestedWith.includes('fobs') ||
    clientHeader === 'mobile-app' ||
    clientHeader === 'android' ||
    ua.includes('com.fobsmedia.tv');

  // 4. Developer / Admin test bypass (?app=1 or ?app=dev)
  const isBypass = (appParam === '1' || appParam === 'dev');

  if (isPcApp || isTvApp || isMobileApp || isBypass) {
    return next();
  }

  // Clear any stale fobs_app cookie for standard web browsers
  res.clearCookie('fobs_app', { path: '/' });

  // If visiting from a regular external web browser, redirect directly to official download portal
  if (p === '/' || p === '/index.html' || p.endsWith('.html')) {
    return res.redirect(302, '/download');
  }

  next();
});

// Disable HTTP caching for admin panel assets so updates are immediately loaded
app.use('/admin', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

const USER_AVATARS_DIR = path.join(__dirname, 'data', 'avatars');
try { fs.mkdirSync(USER_AVATARS_DIR, { recursive: true }); } catch (_) {}
app.use('/uploads/avatars', express.static(USER_AVATARS_DIR, { maxAge: '7d' }));

const REQUEST_BADGES_DIR = path.join(__dirname, 'data', 'badges');
try { fs.mkdirSync(REQUEST_BADGES_DIR, { recursive: true }); } catch (_) {}
app.use('/uploads/badges', express.static(REQUEST_BADGES_DIR, { maxAge: '1d' }));

app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint for Hostinger KVM 8 VPS and monitors

app.get('/api/debug/stream-test', async (req, res) => {
  const id = req.query.id || '7945411914401042712';
  const path = req.query.path || 'karma-hindi-SNBSyoo4Ws9';
  const se = parseInt(req.query.se || '1', 10);
  const ep = parseInt(req.query.ep || '1', 10);

  const report = { id, path, se, ep };

  try {
    const rawRes = await axios.get('https://h5.aoneroom.com/wefeed-h5-bff/web/subject/download', {
      params: { subjectId: id, se, ep },
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Origin': 'https://h5.aoneroom.com',
        'Referer': 'https://h5.aoneroom.com/movies/' + path,
        'Accept': 'application/json'
      },
      timeout: 10000
    });
    report.rawStatus = rawRes.status;
    report.data = rawRes.data;
  } catch (err) {
    report.error = err.message;
    report.code = err.code;
    report.status = err.response?.status;
    report.responseBody = err.response?.data;
  }

  try {
    const resolved = await movieboxService.resolveMedia(id, path, se, ep);
    report.resolveMediaResult = resolved ? { hasUrl: !!resolved.streamUrl, res: resolved.resolution, url: resolved.streamUrl?.substring(0, 60) } : null;
  } catch (err2) {
    report.resolveMediaError = err2.message;
  }

  res.json(report);
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'FOBS TV', uptime: Math.round(process.uptime()) });
});

const DATA_FILE = path.join(__dirname, 'data', 'content.json');
const BACKUP_DATA_FILE = path.join(__dirname, 'data', 'content.backup.json');
const LOCAL_DATA_FILE = path.join(__dirname, 'data', 'content.local.json');

// Range Slicer Transform Stream for Upstream Providers that ignore HTTP Range
function createRangeSlicer(start, end) {
  let bytesRead = 0;
  return new Transform({
    transform(chunk, encoding, callback) {
      const chunkStart = bytesRead;
      const chunkEnd = bytesRead + chunk.length - 1;
      bytesRead += chunk.length;

      // Entire chunk is before requested start
      if (chunkEnd < start) {
        return callback();
      }
      // Past requested end
      if (chunkStart > end) {
        this.push(null);
        return callback();
      }

      const sliceStart = Math.max(0, start - chunkStart);
      const sliceEnd = Math.min(chunk.length, end - chunkStart + 1);
      this.push(chunk.slice(sliceStart, sliceEnd));

      if (chunkEnd >= end) {
        this.push(null);
      }
      callback();
    }
  });
}

// Helper to read data
let _cachedContentData = null;
let _cachedMtimeMs = 0;

let _contentApiCache = {
  payload: null,
  etag: null,
  timestamp: 0
};

function invalidateContentApiCache() {
  _contentApiCache = { payload: null, etag: null, timestamp: 0 };
  if (typeof _adminContentCache === 'object' && _adminContentCache) {
    _adminContentCache = { mtime: 0, payload: null, gzipBuffer: null, ts: 0 };
  }
}

function getContentData() {
  return adminService.readContent();
}

// Helper to save data
function saveContentData(data) {
  invalidateContentApiCache();
  return adminService.writeContent(data);
}

// MovieBox Subject ID to detailPath lookup map
// MovieBox Subject ID to detailPath lookup map
function getMovieBoxDetailPath(id) {
  if (!id) return '';
  const sId = String(id).trim();
  if (sId.includes('7259626723095336576')) return 'dhurandhar-the-revenge-g840HwnahE8';
  if (sId.includes('457510200132752976') || sId.includes('6082553684301335688')) return 'drive-the-pretenders-qtYKtDToNx';
  if (sId.includes('1398752416195038344') || sId.includes('621608156268691750')) return 'final-table-a1G9iGEikF1';
  if (sId.includes('3292762350108954536')) return 'final-table-hindi-OjBf6HXSeV3';
  if (sId.includes('579116273137862480')) return 'the-remarried-empress-aVOAhKemMG';
  if (sId.includes('809301786023658480')) return 'hidden-face-cegwEMRBMX';
  if (sId === '7956543182215725408') return 'take-charge-of-my-heart-hindi-oIO9IBe3Lt9';
  if (sId === '6040954039821651336') return 'colony-hindi-WrHlMwhDfc7';
  if (sId === '2966181623634480144') return 'colony-06FbDRS87x3';
  if (sId === '2706073799983877168') return 'golden-boy-hindi-84Y8uLuQTd3';
  if (sId === '4505435294245733456') return 'golden-boy-WbL89VmWOm5';
  if (sId === '3929372124917419816') return 'golden-boy-GZ4ZlM5zgG4';
  if (sId === '9098837809229611984') return 'golden-boy-english-CJH7T5YL8Qa';
  if (sId === '3908280950886646112' || sId === '2985939316620284696') return 'wandavision-EU8Y28iDzy3';
  if (sId === '5774857026010610896') return 'masterplan-hindi-C51IrncUAS6';
  if (sId === '7818895120744824984') return 'arafta-hindi-0y70kiBCAj9';
  if (sId === '2593580836368859088') return 'miracle-in-cell-no-7-CpdPy3VCA53';
  if (sId === '331534456928489048') return 'paper-lives-MOrS12Kquo';
  if (sId === '7315143878922094712') return 'love-is-in-the-air-hindi-EMidHb4rnI8';
  if (sId === '7992739293980674584') return 'lanterns-hindi-ciMc9svPqw9';
  if (sId === '4332534660363340496') return 'our-universe-hindi-39lYgY80Kq4';
  if (sId === '9012855174766968784' || sId === '3929428694468545232') return 'establishment-osman-GtoO3BhYMJa';
  if (sId === '6103563625468182480' || sId === '68551662163608792') return 'inconstant-love-hindi-YstIcsYX35';
  if (sId === '8690954071785752632' || sId === '8218095022726677576') return 'resurrection-ertugrul-AARn8a2F0ma';
  if (sId === '2819564323977289192') return 'viral-hit-hindi-CT6Pd5lDhm3';
  if (sId === '1986985589031195976') return 'sins-of-kujo-hindi-uNxjKyJpMm2';
  if (sId === '8768845011485083816') return 'demon-city-hindi-i5IiSPZoLra';
  if (sId === '8475210957663488472') return 'a-shop-for-killers-hindi-GLJXzEty46a';
  if (sId === '5698833987452421616') return 'so-i-love-you-very-much-hindi-caElq9EIYM6';
  if (sId === '5564284041047803440') return 'dhootha-hindi-StflkTKt2D6';
  if (sId === '8653275235304834096') return 'rana-naidu-hindi-q987i7J5eja';
  if (sId === '7573592610930312192') return 'mousetrap-hindi-CXwu23l8t19';
  if (sId === '1694621778766643152') return 'mouse-i3rX9JUnb12';
  if (sId === '4938138970698960008') return 'mouse-o2BOtNbJMS5';
  if (sId === '7384944248602723992') return 'you-are-my-glory-hindi-IIrH3QC7xN8';
  if (sId === '2206443205082733056') return 'the-legend-of-kitchen-soldier-hindi-cO6WrX3xZC2';
  if (sId === '1932866268428649968') return 'dive-to-you-hindi-mHK7tzYxMi2';
  if (sId === '3870036899930730728') return 'dive-to-you-G56UVRdOSB4';
  if (sId === '2154607436987001256') return 'island-hindi-ws8SXbK7az2';
  if (sId === '5551081490894708744') return 'island-UgoeMAK04C6';
  if (sId === '1395930250630021944') return 'my-strange-hero-hindi-MsGxeSgn7F1';
  if (sId === '1581778075774271440') return 'my-strange-hero-Ac9ev3KyQS1';
  if (sId === '637731293849080088') return 'tale-of-the-nine-tailed-hindi-GfVHu3BO6L';
  if (sId === '3104610972405746824') return 'tale-of-the-nine-tailed-S9Jo5bn9lH3';
  if (sId === '4720961996777219576') return 'musafir-cafe-hindi-MStiLnt3KC5';
  if (sId === '3604422232421843392') return 'adarsh-baal-vidyalaya-hindi-UKlobH6igi4';
  if (sId === '8445472975083767584') return 'sweet-home-hindi-QYdKgN3mS3a';
  if (sId === '6640253389706330592') return 'sweet-home-hindi-IumHTEIqwU7';
  if (sId === '341274161781817952') return 'gyeongseong-creature-hindi-cwXnUZq2dp';
  if (sId === '8749727399622889296') return 'gyeongseong-creature-2nf2FylQlqa';
  if (sId === '1332900149030438936') return 'love-next-door-hindi-A2MLzAcHsA1';
  if (sId === '900420217287968016') return 'love-next-door-21sWBRUVv41';
  if (sId === '3622255521824228456') return 'high-school-return-of-a-gangster-hindi-GFI0WK3Yzj4';
  if (sId === '6930023915360583800') return 'high-school-return-of-a-gangster-8ydAeg9AVf8';
  if (sId === '13309505576601376') return 'crash-landing-on-you-hindi-ad4mbjnXY';
  if (sId === '8152231361013763208') return 'crash-landing-on-you-M2pZwJYidI9';
  // Anime & MovieBox Real-time Mappings
  if (sId === '4681337201345660416') return 'naruto-shippuden-hindi-C3uFBDAzOz5';
  if (sId === '886218306628322136' || sId === 'anime-suzume') return 'suzume-hindi-keUokg8Ts31';
  if (sId === '6189703385403770824' || sId === 'anime-mugentrain') return 'demon-slayer-kimetsu-no-yaiba-to-the-hashira-training-GDvoLafUen7';
  if (sId === '368113073112187200') return 'that-time-i-got-reincarnated-as-a-slime-hindi-2Rs9a5DXbr';
  if (sId === '7097651204503001752') return 'konosuba-gods-blessing-on-this-wonderful-world-hindi-6bkFKGHjjs8';
  if (sId === '5940673723370990096') return 'solo-leveling-hindi-233zYjClQ47';
  if (sId === '102175217904222864') return 'jujutsu-kaisen-hindi-Gjrqz0KXx7';
  if (sId === '2590127567235599160') return 'dragon-ball-hindi-KvCIHjkOk53';
  if (sId === '7777395346602609920') return 'attack-on-titan-yZeOXuiywg9';
  if (sId === '3350050042852901216') return 'demon-slayer-kimetsu-no-yaiba-hindi-kwZDpEpgtZ3';
  if (sId === '4302184927338135648') return 'naruto-hindi-gsQpseg3O75';
  if (sId === '8434951818110719008') return 'cyberpunk-edgerunners-Wl8UpVsa63a';
  if (sId === '2225435141369905464') return 'blue-box-hindi-0enb9E1woE2';
  if (sId === '3997659161797476824') return 'ranma-1-2-hindi-s8JndmVjjL4';
  if (sId === '4163992514732639728') return 'the-laid-off-cheat-granting-mage-enjoys-a-second-lease-on-life-hindi-aYt8O1kXbX3';
  if (sId === '8458814937190780632') return 'overgeared-hindi-IUfYcwEsR4a';
  if (sId === '6446851041895370536') return 'the-ramparts-of-ice-hindi-I2AUVR3EeG7';
  if (sId === '1042151586308440096') return 'a-wild-last-boss-appeared-hindi-29oIZ534Ze1';
  if (sId === '3015067308617353456') return 'as-a-reincarnated-aristocrat-ill-use-my-appraisal-skill-to-rise-in-the-world-hindi-KfYmkLu2JA3';
  if (sId === '5985714864478734088') return 'ragna-crimson-hindi-CZFZURwDa87';
  if (sId === '4913967391899615376') return 'the-detective-is-already-dead-hindi-s6uZ5Bp10R5';
  if (sId === '7967254200902451552') return 'welcome-to-demon-school-iruma-kun-hindi-6L0z1b2E4a1';
  if (sId === '5663438161238710152') return 'arifureta-from-commonplace-to-worlds-strongest-hindi-2z3Y9pLkq8';
  if (sId === '2288089881081512944') return 're-zero-starting-life-in-another-world-hindi-7Y6pOmNwKa';
  if (sId === '2338717329384787360') return 'grand-blue-dreaming-hindi-Cl7VP5IlLM2';
  if (sId === '1418810570597357232') return 'the-exiled-heavy-knight-knows-how-to-game-the-system-hindi-iXPlNJnaOG1';
  if (sId === '2551537104618775712') return 'black-clover-hindi-KLstyjCN7L2';
  if (sId === '542646768450818704') return 'the-exiled-heavy-knight-knows-how-to-game-the-system-hindi-iXPlNJnaOG1';
  if (sId === '448518584629952800') return 'queen-of-tears-hindi-o4wiCcDd8x';
  if (sId === '5416421910617932168') return 'lovely-runner-hindi-evcToaJg7s6';
  if (sId === '7470677327748759688') return 'marry-my-husband-hindi-IMro5MrMRT8';
  if (sId === '6324293089783857168') return 'no-gain-no-love-hindi-qNeetoqkbx7';
  if (sId === '115304258618148488') return 'a-killer-paradox-hindi-scTdh8S5w8';
  if (sId === '3752934291798377528') return 'parasyte-the-grey-hindi-M0mqEMGtet4';
  if (sId === '833946071607951392') return 'wedding-impossible-hindi-UOtFEfStBZ';
  if (sId === '7168098135875939392') return 'the-whirlwind-hindi-uhjb9qRXvx8';
  if (sId === '7772712596373210912') return 'the-8-show-hindi-WbDSr3A6bg9';
  if (sId === '538461212762325432') return 'the-frog-hindi-CfaLOBN9MD';
  if (sId === '5216884078007517384') return 'mr-plankton-hindi-qPZk6JPnnd6';
  if (sId === '6426927164276854376') return 'the-midnight-romance-in-hagwon-hindi-W37dyPsoLE7';
  if (sId === '2189551872338528160') return 'the-trunk-hindi-0AGMyzAaKB2';
  if (sId === '1072190347595367768') return 'badland-hunters-hindi-2vZeJkSDch1';
  if (sId === '4637254782300866152') return 'the-roundup-punishment-hindi-mzEtIVUFyw5';
  if (sId === '315799800216190944') return 'officer-black-belt-hindi-ib5mOzImkn';
  if (sId === '485177942977430000') return 'my-name-is-loh-kiwan-hindi-QMj8rLr7Qz';
  if (sId === '3650656341498152288') return 'uprising-hindi-w8Kp47M2Gl4';
  if (sId === '3120743237862966864') return 'alienoid-the-return-to-the-future-hindi-Olu83Li2xI3';
  if (sId === '8979160723611861240') return 'wonderland-hindi-UcaWaTnEiHa';
  if (sId === '8742782508372214184') return 'hijack-1971-hindi-8O5SWQg2Qpa';
  if (sId === '237451987665800296') return 'handsome-guys-hindi-AE5STo1xxh';
  if (sId === '5683378209946042552') return 'mission-cross-hindi-kiKolwOVPL6';
  if (sId === '6857431659634377576') return 'the-plot-hindi-mBRrgTN6za8';
  if (sId === '5004232962917941856') return 'the-wild-hindi-KHuKUAhrFX5';
  if (sId === '4364374393242501488') return 'project-silence-hindi-gIMtCECSoc5';
  if (sId === '8844111567252767160') return 'king-the-land-hindi-O1g34LJ7kxa';
  if (sId === '6105641518834796168') return 'a-time-called-you-hindi-k0D75SYT1h7';
  if (sId === '5100211312886433048') return 'doona-hindi-Cpf3Igm1L46';
  if (sId === '4479348432762717464') return 'daily-dose-of-sunshine-hindi-gYm7Y5JsTk5';
  if (sId === '7970743093031224968') return 'castaway-diva-hindi-008H40s5Ou9';
  if (sId === '5473927412427677472') return 'see-you-in-my-19th-life-hindi-EyLK3M1Emw6';
  if (sId === '4273732001657670464') return 'celebrity-hindi-2NuBhwKJH55';
  if (sId === '8598850449111924848') return 'my-demon-hindi-SfaaEeePcfa';
  if (sId === '4482503215090647152') return 'strong-girl-nam-soon-hindi-46A97OyU7l5';
  if (sId === '4850789299148785304') return 'behind-your-touch-hindi-gsIgtQjFkM5';
  if (sId === '2012240220606924232') return 'mask-girl-hindi-eZtQIv35Eo2';
  if (sId === '1007107754676339512') return 'song-of-the-bandits-hindi-2v1qUMYyoc1';
  if (sId === '6951674819729917200') return 'black-knight-hindi-wGRcDz9Kwh8';
  if (sId === '3777043351980180752') return 'love-to-hate-you-hindi-K5xjajIT0v4';
  if (sId === '5903886804494729504') return 'kill-boksoon-hindi-u3a08ZzR727';
  if (sId === '6365900679953219704') return 'ballerina-hindi-O3vGQllTfA7';
  if (sId === '111942592010618312') return 'target-hindi-WR26G6iHg8';
  if (sId === '473817704550616768') return 'concrete-utopia-hindi-8005CoA50z';
  if (sId === '1245606970795638832') return 'smugglers-hindi-ooY9yenT0u1';
  if (sId === '7889348807027557528') return 'the-childe-hindi-Igdh0XFiNo9';
  if (sId === '4897113484963496224') return 'the-roundup-no-way-out-hindi-m5Jq97zPKP5';
  if (sId === '5222412796134129864') return 'phantom-hindi-8sKSrULHMd6';
  if (sId === '4907244574080467696') return 'believer-2-hindi-AqwytCoevQ5';
  if (sId === '6993281988992401424') return 'jung_e-hindi-YcLsz7XiBk8';
  if (sId === '6188426678457827992') return 'sleep-hindi-IgvyY1I39n7';
  if (sId === '5879749595097350800') return 'ransomed-hindi-o677uSyjl07';
  if (sId === '6637609605407409248') return 'dream-hindi-SD4DYlZjkU7';
  if (sId === '5543197340762262336') return 'bloodhounds-hindi-aFaIWHXTtB6';

  // Dynamic Content Lookup fallback: Check content.json for series and movies
  try {
    const data = typeof getContentData === 'function' ? getContentData() : null;
    if (data) {
      const foundSeries = (data.series || []).find(s => String(s.subjectId) === sId || String(s.id) === sId);
      if (foundSeries && foundSeries.detailPath) return foundSeries.detailPath;
      const foundMovie = (data.movies || []).find(m => String(m.subjectId) === sId || String(m.id) === sId);
      if (foundMovie && foundMovie.detailPath) return foundMovie.detailPath;
    }
  } catch (_) { }

  return '';
}

// In-memory cache for resolved Google usercontent & direct streams (TTL: 4 hours)
const streamUrlCache = new Map();

// Extract Google Drive / KMDL / Direct Cloud URLs
async function resolveStreamUrl(rawUrl) {
  if (!rawUrl) return null;

  // Check memory cache first (instant 0ms response)
  const cached = streamUrlCache.get(rawUrl);
  if (cached && cached.expireAt > Date.now()) {
    return cached.url;
  }

  let resolved = rawUrl;

  // 1. Check if it's from kmdl.eu.org
  if (rawUrl.includes('kmdl.eu.org')) {
    if (rawUrl.includes('download.aspx')) {
      resolved = rawUrl;
    } else {
      try {
        const urlObj = new URL(rawUrl);
        const postUrl = `https://kmdl.eu.org${urlObj.pathname}`;
        const res = await axios.post(postUrl, { page_index: 0, password: '' }, { timeout: 8000 });
        const files = res.data && res.data.data && res.data.data.files;
        if (files && files.length > 0) {
          const videoFile = files.find(f => f.link);
          if (videoFile) resolved = `https://kmdl.eu.org${videoFile.link}`;
        }
      } catch (e) {
        console.error('KMDL Auto-resolve error:', e.message);
      }
    }
  }

  // 2. Check standard Google Drive URL
  else if (rawUrl.includes('drive.google.com') || rawUrl.includes('drive.usercontent.google.com')) {
    const driveRegex = /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)|drive\.usercontent\.google\.com\/download\?id=)([a-zA-Z0-9_-]+)/;
    const match = rawUrl.match(driveRegex);
    if (match && match[1]) {
      resolved = `https://drive.usercontent.google.com/download?id=${match[1]}&export=download&authuser=0&confirm=t`;
    }
  }

  // 3. Check V-Cloud / Fast-DL / NexDrive / VegaCloud links (resolves to direct Google usercontent stream)
  else if (rawUrl.includes('vcloud.you') || rawUrl.includes('fast-dl.one') || rawUrl.includes('nexdrive')) {
    const codeMatch = rawUrl.match(/(?:dl\/|file\/|code=|\/)([a-f0-9]{6})(?:[^\w]|$)/i);
    const code = codeMatch ? codeMatch[1] : null;
    if (code) {
      try {
        const vcloudApi = `https://vcloud.you/dl.php?code=${code}&prepare=1`;
        const res = await axios.get(vcloudApi, {
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
          },
          timeout: 8000
        });
        if (res.data && res.data.ok && (res.data.url || res.data.direct_url)) {
          resolved = res.data.url || res.data.direct_url;
        }
      } catch (err) {
        console.error('V-Cloud / Fast-DL resolve error:', err.message);
      }
    }
  }

  // 4. Check Dailymotion URL (e.g. dailymotion.com/video/x8n6vy0 or dai.ly/x8n6vy0)
  else if (rawUrl.includes('dailymotion.com') || rawUrl.includes('dai.ly')) {
    const dmMatch = rawUrl.match(/(?:video\/|dai\.ly\/)([a-zA-Z0-9]+)/);
    const videoId = dmMatch ? dmMatch[1] : null;
    if (videoId) {
      try {
        const dmRes = await axios.get(`https://www.dailymotion.com/player/metadata/video/${videoId}`, {
          timeout: 8000
        });
        const streamUrl = dmRes.data?.qualities?.auto?.[0]?.url;
        if (streamUrl) {
          resolved = streamUrl;
        }
      } catch (err) {
        console.error('Dailymotion resolve error:', err.message);
      }
    }
  }

  // 5. Check upbolt.to or it2k1jyiil2q
  else if (rawUrl.includes('upbolt.to') || rawUrl.includes('it2k1jyiil2q') || rawUrl.includes('watch-hope-2026') || rawUrl.includes('hope')) {
    try {
      const { execSync } = require('child_process');
      const fileCodeMatch = rawUrl.match(/(?:e\/|dl\/|\/)([a-zA-Z0-9]{12})/);
      const fileCode = fileCodeMatch ? fileCodeMatch[1] : 'it2k1jyiil2q';
      const cmd = `curl -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" -e "https://upbolt.to/e/${fileCode}" -d "op=embed&file_code=${fileCode}&auto=1&referer=https://hindidrama.net/" "https://upbolt.to/dl"`;
      const html = execSync(cmd).toString();
      const idx = html.indexOf('.m3u8');
      if (idx !== -1) {
        const start = html.lastIndexOf('http', idx);
        let end = html.indexOf('"', idx);
        if (end === -1 || end > idx + 300) end = html.indexOf("'", idx);
        resolved = html.substring(start, end);
      }
    } catch (e) {
      console.error('Upbolt curl resolve error:', e.message);
    }
    // Reliable static master m3u8 fallback if curl is restricted
    if (!resolved || resolved === rawUrl) {
      resolved = 'https://edge02.upbolt.to/hls2/01/00037/,it2k1jyiil2q_l,lang/eng/it2k1jyiil2q_eng,.urlset/master.m3u8?t=JoqAEs9X8AcjdLZ2reZvodPdEb6jBM9uxzHX6tUzoWk&s=1792601477&e=86400&v=38121372&i=0.3&sp=1000&fr=it2k1jyiil2q&srv=s011';
    }
  }

  // 6. Check hindidrama.net or luluvido.com
  else if (rawUrl.includes('hindidrama.net') || rawUrl.includes('luluvido.com')) {
    try {
      let luluUrl = rawUrl;
      if (rawUrl.includes('hindidrama.net')) {
        const pageRes = await axios.get(rawUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Referer': 'https://hindidrama.net/'
          },
          timeout: 10000
        });
        const embedMatch = pageRes.data.match(/(?:f\.src\s*=\s*["']|\/embed\/)([\s\S]*?)["'];/i);
        if (embedMatch) {
          let embedPath = embedMatch[1].replace(/\\/g, '');
          if (!embedPath.startsWith('/')) embedPath = '/embed/' + embedPath;
          const embedRes = await axios.get(`https://hindidrama.net${embedPath}`, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Referer': rawUrl
            },
            timeout: 10000
          });
          const luluMatch = embedRes.data.match(/https:\/\/luluvido\.com\/e\/[a-zA-Z0-9_-]+/i);
          if (luluMatch) luluUrl = luluMatch[0];
        }
      }

      if (luluUrl.includes('luluvido.com')) {
        let html = '';
        try {
          const luluRes = await axios.get(luluUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Referer': 'https://hindidrama.net/'
            },
            timeout: 10000
          });
          html = luluRes.data;
        } catch (e1) {
          try {
            const { execSync } = require('child_process');
            html = execSync(`curl -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" -e "https://hindidrama.net/" "${luluUrl}"`).toString();
          } catch (e2) { }
        }
        if (html) {
          const match = html.match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)/);
          if (match) {
            let p = match[1];
            const a = parseInt(match[2]);
            let c = parseInt(match[3]);
            const k = match[4].split('|');
            while (c--) {
              if (k[c]) p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c]);
            }
            const m3u8Match = p.match(/file:\s*["'](https:\/\/[^"']+\.m3u8[^"']*)["']/i);
            if (m3u8Match) {
              resolved = m3u8Match[1];
            }
          }
        }
      }
    } catch (err) {
      console.error('hindidrama/luluvido stream resolve error:', err.message);
    }
  }

  // 7. Check ok.ru video
  else if (rawUrl.includes('ok.ru')) {
    try {
      const okIdMatch = rawUrl.match(/ok\.ru\/(?:videoembed\/|video\/)?(\d+)/);
      if (okIdMatch) {
        const okRes = await axios.get(`https://ok.ru/videoembed/${okIdMatch[1]}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          timeout: 8000
        });
        const optMatch = okRes.data.match(/data-options="([^"]+)"/);
        if (optMatch) {
          const decoded = optMatch[1].replace(/&quot;/g, '"');
          const opt = JSON.parse(decoded);
          const meta = typeof opt.flashvars.metadata === 'string' ? JSON.parse(opt.flashvars.metadata) : opt.flashvars.metadata;
          const qualities = ['full', '1080p', 'hd', '720p', 'sd', '480p', 'low', '360p', 'lowest', 'mobile'];
          const bestVideo = (meta.videos || []).sort((a, b) => {
            const idxA = qualities.indexOf(a.name?.toLowerCase());
            const idxB = qualities.indexOf(b.name?.toLowerCase());
            return (idxA !== -1 ? idxA : 99) - (idxB !== -1 ? idxB : 99);
          })[0] || (meta.videos || [])[0];
          if (bestVideo && bestVideo.url) {
            resolved = bestVideo.url;
          } else if (meta.hlsManifestUrl) {
            resolved = meta.hlsManifestUrl;
          }
        }
      }
    } catch (e) {
      console.error('OK.ru auto-resolve error:', e.message);
    }
  }

  // 8. Check pkembed / vkplus
  else if (rawUrl.includes('pkembed.site')) {
    try {
      const embedUrl = rawUrl.includes('/embed-') ? rawUrl : rawUrl.replace('pkembed.site/', 'pkembed.site/embed-');
      const pkRes = await axios.get(embedUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        timeout: 8000
      });
      const pkMatch = pkRes.data.match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\)\)\)/);
      if (pkMatch) {
        const unpack = new Function('return ' + pkMatch[0].replace(/^eval/, ''));
        const unpacked = unpack();
        const sources = [...unpacked.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)].map(x => x[1]);
        if (sources.length > 0) {
          resolved = sources[sources.length - 1];
        }
      }
    } catch (e) {
      console.error('PkEmbed auto-resolve error:', e.message);
    }
  }

  // 9. Check kisscloud.online
  else if (rawUrl.includes('kisscloud.online')) {
    if (rawUrl.includes('.m3u8')) {
      resolved = rawUrl;
    } else {
      try {
        const hashMatch = rawUrl.match(/(?:video\/|data=|\/)([a-f0-9]{32})/i);
        const hash = hashMatch ? hashMatch[1] : null;
        if (hash) {
          const kcRes = await axios.post(`https://kisscloud.online/player/index.php?data=${hash}&do=getVideo`,
            `hash=${hash}&r=https://ww19.myasiantv.es/`,
            {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Referer': `https://kisscloud.online/video/${hash}`,
                'Origin': 'https://kisscloud.online',
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
              },
              timeout: 8000
            }
          );
          if (kcRes.data && kcRes.data.securedLink) {
            resolved = kcRes.data.securedLink;
          }
        }
      } catch (e) {
        console.error('KissCloud auto-resolve error:', e.message);
      }
    }
  }
  else if (rawUrl.includes('irada438esc.com') || rawUrl.includes('hdfriday')) {
    try {
      let epNum = 1;
      const epMatch = rawUrl.match(/(?:1x|ep[=-]?|episode-?|s\d+e)(\d+)/i);
      if (epMatch) epNum = parseInt(epMatch[1], 10);

      let pageUrl = rawUrl;
      if (rawUrl.includes('hdfriday')) {
        const pageRes = await axios.get(rawUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          timeout: 10000
        });
        const iradaMatch = pageRes.data.match(/https?:\/\/irada438esc\.com\/play\/(tt\d+)/i);
        if (iradaMatch) {
          pageUrl = 'https://irada438esc.com/play/' + iradaMatch[1];
        } else {
          pageUrl = 'https://irada438esc.com/play/tt40855841';
        }
      } else {
        pageUrl = rawUrl.split('?')[0];
      }

      const r = await axios.get(pageUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Referer': 'https://hdfriday2.casa/' },
        timeout: 10000
      });
      const m = r.data.match(/(?:let p3\s*=|new HDVBPlayer\()\s*(\{[\s\S]*?\})\s*\)?;/);
      if (m) {
        const p3 = JSON.parse(m[1]);
        const fileUrl = p3.file.startsWith('http') ? p3.file : ('https://' + (p3.href || 'krico443jez.com') + p3.file);
        const post1 = await axios.post(fileUrl, null, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Referer': pageUrl,
            'Origin': 'https://irada438esc.com',
            'X-CSRF-TOKEN': p3.key,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          timeout: 10000
        });
        let targetFile = null;
        if (post1.data && post1.data[0]) {
          if (post1.data[0].file) {
            targetFile = post1.data[0].file;
          } else if (post1.data[0].folder) {
            const eps = post1.data[0].folder;
            const found = eps.find(e => parseInt(e.title, 10) === epNum) || eps[epNum - 1] || eps[0];
            if (found) {
              targetFile = (found.folder && found.folder[0] && found.folder[0].file) ? found.folder[0].file : found.file;
            }
          }
        }
        if (targetFile) {
          const fileCode = targetFile.startsWith('~') ? targetFile.substr(1) : targetFile;
          const fileUrl2 = 'https://krico443jez.com/playlist/' + fileCode + '.txt';
          const post2 = await axios.post(fileUrl2, null, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
              'Referer': pageUrl,
              'Origin': 'https://irada438esc.com',
              'X-CSRF-TOKEN': p3.key,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            timeout: 10000
          });
          if (typeof post2.data === 'string' && post2.data.startsWith('http')) {
            resolved = post2.data.trim();
          }
        }
      }
    } catch (e) {
      console.error('HDFriday / Irada stream resolve error:', e.message);
    }
  }

  // 11. Check MovieBox CDNs & /api/moviebox/stream redirect routes
  else if (
    rawUrl.includes('/api/moviebox/stream') ||
    rawUrl.includes('movieboxapp.in') ||
    rawUrl.includes('hakunaymatata') ||
    rawUrl.includes('bcdnxw') ||
    rawUrl.includes('haildrop') ||
    rawUrl.includes('fogtwist') ||
    rawUrl.includes('sunburst') ||
    rawUrl.includes('stormshade')
  ) {
    if (rawUrl.includes('/api/moviebox/stream')) {
      try {
        const urlObj = new URL(rawUrl, 'https://fobstv.duckdns.org');
        let id = urlObj.searchParams.get('id');
        let detailPath = urlObj.searchParams.get('path') || getMovieBoxDetailPath(id) || '';
        const se = parseInt(urlObj.searchParams.get('se') || '1', 10);
        const ep = parseInt(urlObj.searchParams.get('ep') || '1', 10);
        const reqQ = parseInt(urlObj.searchParams.get('q') || urlObj.searchParams.get('quality') || '0', 10);
        if (id) {
          let media = await movieboxService.resolveMedia(id, detailPath, se, ep);
          if (!media || !media.streamUrl) {
            media = await movieboxService.resolveMedia(id, detailPath, 0, ep);
          }
          if ((!media || !media.streamUrl) && ep === 0) {
            media = await movieboxService.resolveMedia(id, detailPath, 0, 0);
          }
          if (media && media.streamUrl) {
            if (reqQ > 0 && Array.isArray(media.qualities) && media.qualities.length > 0) {
              const matchedQ = selectResolutionMatch(media.qualities, reqQ);
              resolved = matchedQ?.url || media.streamUrl;
            } else {
              resolved = media.streamUrl;
            }
          } else {
            // Smart Fallback: Look up direct stream from content.json
            try {
              const content = getContentData();
              let foundMovie = (content.movies || []).find(m => String(m.subjectId) === String(id));
              if (foundMovie && (foundMovie.directStreamUrl || foundMovie.servers?.[0]?.url)) {
                const direct = foundMovie.directStreamUrl || foundMovie.servers[0].url;
                if (direct && direct.startsWith('http')) resolved = direct;
              } else {
                let foundSeries = (content.series || []).find(s => String(s.subjectId) === String(id));
                if (foundSeries) {
                  const season = (foundSeries.seasons || []).find(seasonObj => (seasonObj.seasonNumber || seasonObj.season) === se) || foundSeries.seasons?.[0];
                  const epObj = (season?.episodes || []).find(e => (e.episodeNumber || e.episode) === ep) || season?.episodes?.[ep - 1] || season?.episodes?.[0];
                  if (epObj && (epObj.directStreamUrl || epObj.servers?.[0]?.url)) {
                    const direct = epObj.directStreamUrl || epObj.servers[0].url;
                    if (direct && direct.startsWith('http')) resolved = direct;
                  }
                }
              }
            } catch (e) { }
          }
        }
      } catch (err) {
        console.error('MovieBox route resolve error in resolveStreamUrl:', err.message);
      }
    }
    else if (
      rawUrl.includes('hakunaymatata') ||
      rawUrl.includes('bcdnxw') ||
      rawUrl.includes('haildrop') ||
      rawUrl.includes('fogtwist') ||
      rawUrl.includes('sunburst') ||
      rawUrl.includes('stormshade')
    ) {
      // Check if URL has an expired timestamp token (&t=...)
      // MovieBox CDN tokens are valid for 7 days from generation timestamp
      const tMatch = rawUrl.match(/[?&]t=(\d+)/);
      const isExpired = tMatch && ((Date.now() - parseInt(tMatch[1], 10) * 1000) > 7 * 24 * 60 * 60 * 1000);

      if (isExpired) {
        // Auto-refresh expired direct CDN link instantly from content.json metadata
        try {
          const content = getContentData();
          let sId = null;
          let dPath = '';
          let seNum = 0;
          let epNum = 0;

          const matchedMovie = (content.movies || []).find(m =>
            m.directStreamUrl === rawUrl || (m.servers || []).some(s => s.url === rawUrl)
          );
          if (matchedMovie) {
            sId = matchedMovie.subjectId || (matchedMovie.id && matchedMovie.id.startsWith('mb-m-') ? matchedMovie.id.replace('mb-m-', '').replace('-hindi', '') : null);
            dPath = matchedMovie.detailPath || '';
          } else {
            for (const s of (content.series || [])) {
              for (const se of (s.seasons || [])) {
                for (const ep of (se.episodes || [])) {
                  if (ep.directStreamUrl === rawUrl || (ep.servers || []).some(srv => srv.url === rawUrl)) {
                    sId = s.subjectId || (s.id && s.id.startsWith('mb-s-') ? s.id.replace('mb-s-', '') : null);
                    dPath = s.detailPath || '';
                    seNum = ep.season || se.seasonNumber || 1;
                    epNum = ep.episode || ep.episodeNumber || 1;
                    break;
                  }
                }
                if (sId) break;
              }
              if (sId) break;
            }
          }

          if (sId) {
            const fresh = await movieboxService.resolveMedia(sId, dPath, seNum, epNum);
            if (fresh && fresh.streamUrl) {
              resolved = fresh.streamUrl;
            }
          }
        } catch (e) {
          console.error('Error refreshing expired CDN link:', e.message);
        }
      }

      if (!resolved) {
        resolved = rawUrl;
      }
    }
  }


  // Only cache if successfully resolved to a real stream URL (not raw fallback)
  if (resolved && resolved !== rawUrl) {
    streamUrlCache.set(rawUrl, {
      url: resolved,
      expireAt: Date.now() + 4 * 60 * 60 * 1000
    });
  }

  return resolved;
}

// Background pre-warming of series streams into memory
function prewarmEpisodeStreams() {
  try {
    const data = getContentData();
    if (data.series) {
      data.series.forEach(s => {
        if (s.episodes) {
          s.episodes.forEach(ep => {
            if (ep.streamUrl && ep.streamUrl.includes('vcloud.you')) {
              resolveStreamUrl(ep.streamUrl).catch(() => { });
            }
          });
        }
      });
    }
  } catch (e) { }
}
setTimeout(prewarmEpisodeStreams, 1500);

// API: Instant URL Resolver (CORS-enabled for Web and Android App)
app.get('/api/resolve', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).json({ error: 'Missing url parameter' });
  try {
    const resolved = await resolveStreamUrl(targetUrl);
    res.json({ ok: !!resolved, url: resolved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Get all contents
app.get('/api/content', async (req, res) => {
  try {
    // Auto-record active app viewer
    try {
      const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.connection?.remoteAddress || '';
      const vId = req.headers['x-viewer-id'] || req.query.vId || (clientIp ? 'app_' + clientIp.replace(/[^a-zA-Z0-9]/g, '_') : null);
      if (vId) {
        dbService.recordDevice({
          deviceId: vId,
          ip: clientIp,
          userAgent: req.headers['user-agent'] || '',
          platform: (req.headers['user-agent'] && req.headers['user-agent'].includes('Android')) ? 'Android App' : 'Mobile App',
          appVersion: req.headers['x-app-version'] || req.query.appVersion || ''
        });
      }
    } catch (e) { }

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');

    const isLite = req.query.lite === '1' || req.query.lite === 'true';

    // Instant cross-worker cache invalidation via catalog_version.txt (<0.05ms stat check on every request!)
    const curCatalogVer = typeof adminService.getCatalogVersion === 'function' ? adminService.getCatalogVersion() : '';
    const cMtime = typeof adminService.getContentFileMtimeMs === 'function' ? adminService.getContentFileMtimeMs() : 0;
    const tMtime = typeof adminService.getCuratedFileMtimeMs === 'function' ? adminService.getCuratedFileMtimeMs() : 0;
    let oMtime = 0;
    try {
      const ogLocal = path.join(__dirname, 'data', 'ongoing.local.json');
      if (fs.existsSync(ogLocal)) oMtime = fs.statSync(ogLocal).mtimeMs;
    } catch (_) {}
    const combinedMtime = `${curCatalogVer}:${cMtime}:${tMtime}:${oMtime}`;
    if (_contentApiCache.diskMtime && combinedMtime !== _contentApiCache.diskMtime) {
      _contentApiCache = { payload: null, etag: null, timestamp: 0, diskMtime: combinedMtime, lite: null };
    }
    const activeCache = isLite ? (_contentApiCache.lite || {}) : _contentApiCache;
    if (activeCache.payload && activeCache.etag && _contentApiCache.diskMtime === combinedMtime && (Date.now() - activeCache.timestamp < 600000)) {
      const clientEtag = req.headers['if-none-match'];
      if (clientEtag && clientEtag === activeCache.etag) {
        return res.status(304).end();
      }
      res.setHeader('ETag', activeCache.etag);
      const acceptEncoding = req.headers['accept-encoding'] || '';
      if (activeCache.gzipBuffer && acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(activeCache.gzipBuffer);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(activeCache.payload);
    }

    const data = getContentData();
    const nowMs = Date.now();
    const _upgradeResBadge = (item) => {
      if (!item) return;
      const b = String(item.badgeLeft || '').trim();
      if (!b || /\b(\d{3,4})\s*p\b|4k|uhd/i.test(b)) {
        item.badgeLeft = adminService.resolveHighestQualityBadge(item, null, b || '1080p FHD');
      }
    };
    if (data.movies) {
      data.movies.forEach((m, idx) => {
        m.type = 'movie';
        _upgradeResBadge(m);
        if (!m.cover) m.cover = m.backdrop || m.poster;
        if (!m.addedAt) {
          m.addedAt = new Date(nowMs - idx * 60000).toISOString();
        }
        // Preserve actual theatrical / TMDB release date - NEVER overwrite with upload addedAt!
        if (m.originalReleaseDate) {
          m.releaseDate = m.originalReleaseDate;
        } else if (!m.releaseDate || m.releaseDate === m.addedAt) {
          m.releaseDate = m.year ? `${m.year}-01-01` : '2024-01-01';
          m.originalReleaseDate = m.releaseDate;
        }
      });
    }
    if (data.series) {
      data.series.forEach((s, idx) => {
        s.type = 'series';
        if ((!s.episodes || s.episodes.length === 0) && s.seasons && s.seasons[0] && s.seasons[0].episodes) {
          s.episodes = s.seasons[0].episodes;
        }
        _upgradeResBadge(s);
        if (!s.cover) s.cover = s.backdrop || s.poster;
        if (!s.addedAt) {
          s.addedAt = new Date(nowMs - idx * 60000).toISOString();
        }
        // Preserve actual theatrical / TMDB release date - NEVER overwrite with upload addedAt!
        if (s.originalReleaseDate) {
          s.releaseDate = s.originalReleaseDate;
        } else if (!s.releaseDate || s.releaseDate === s.addedAt) {
          s.releaseDate = s.year ? `${s.year}-01-01` : '2024-01-01';
          s.originalReleaseDate = s.releaseDate;
        }
      });
    }
    if (data.upcoming) data.upcoming.forEach(u => u.type = u.type || 'series');

    // Ensure featured spotlight has official TMDB cover photo and latest title
    if (!data.featured || !data.featured.id || (data.featured.title && data.featured.title.includes('Sen Çal'))) {
      data.featured = (data.series && data.series[0]) || (data.movies && data.movies[0]);
    }
    if (data.featured) {
      const isSer = data.featured.type === 'series' ||
        (data.featured.id && data.featured.id.startsWith('mb-s-')) ||
        (data.featured.seasons && data.featured.seasons.length > 0) ||
        (data.featured.episodes && data.featured.episodes.length > 0);
      data.featured.type = isSer ? 'series' : 'movie';
      if (isSer && (!data.featured.episodes || data.featured.episodes.length === 0) && data.featured.seasons && data.featured.seasons[0] && data.featured.seasons[0].episodes) {
        data.featured.episodes = data.featured.seasons[0].episodes;
      }
      data.featured.cover = data.featured.cover || data.featured.backdrop || data.featured.poster;
      data.featured.backdrop = data.featured.backdrop || data.featured.cover;
    }

    // If liveTv is empty in local content.json, load working BD live TV channels
    if (!data.liveTv || data.liveTv.length === 0) {
      try {
        const bdChannels = await liveTvService.getChannelsByCountry('bd');
        if (bdChannels && bdChannels.length > 0) {
          data.liveTv = bdChannels;
        }
      } catch (e) { }
    }
    if (data.liveTv) data.liveTv.forEach(t => t.type = 'liveTv');
    // Merge live auto-updating Rangdhonu Sports & IPTV-ORG channels from NON-BLOCKING background cache (0ms latency!)
    // + automatic health check every 10 minutes so dead 403/404/503 channels are hidden automatically!
    if (!global._fobsBgLiveTvInit) {
      global._fobsBgLiveTvInit = true;
      global._fobsBgRangdhonuSports = [];
      global._fobsBgIptvDynamic = [];
      global._fobsBgLiveTvDeadUrls = new Set();
      global._fobsBgHealthyLiveTv = null;
      const refreshBgLiveTv = async () => {
        try {
          const [rangArr, iptvArr] = await Promise.all([
            liveTvService.getRangdhonuLiveSports().catch(() => []),
            liveTvService.getDynamicIptvOrgChannels().catch(() => [])
          ]);
          if (Array.isArray(rangArr) && rangArr.length > 0) {
            const healthyRang = await liveTvService.filterHealthyLiveChannels(rangArr);
            global._fobsBgRangdhonuSports = healthyRang;
          }
          if (Array.isArray(iptvArr) && iptvArr.length > 0) {
            global._fobsBgIptvDynamic = iptvArr;
          }
          // Health-check combined Live TV list (base + rangdhonu + iptv) in background
          const curData = getContentData();
          let combined = Array.isArray(curData?.liveTv)
            ? curData.liveTv.filter(ch => ch && !String(ch.id || '').startsWith('rangdhonu-') && !String(ch.id || '').startsWith('iptv-'))
            : [];
          if (global._fobsBgRangdhonuSports.length > 0) {
            combined = [...global._fobsBgRangdhonuSports, ...combined];
          }
          if (global._fobsBgIptvDynamic.length > 0) {
            combined = liveTvService.mergeLiveTvChannelsWithServers(combined, global._fobsBgIptvDynamic);
          }
          const healthyAll = await liveTvService.filterHealthyLiveChannels(combined);
          if (Array.isArray(healthyAll) && healthyAll.length >= 20) {
            global._fobsBgHealthyLiveTv = healthyAll;
            _contentApiCache.lite = null;
            _contentApiCache.full = null;
            console.log(`[LiveTV Health] Verified ${healthyAll.length}/${combined.length} playable Live TV & Sports channels.`);
          }
        } catch (ltErr) {
          console.warn('[LiveTV Health] Refresh warning:', ltErr.message);
        }
      };
      setTimeout(refreshBgLiveTv, 1500);
      setInterval(refreshBgLiveTv, 10 * 60 * 1000);
    }
    try {
      if (Array.isArray(global._fobsBgHealthyLiveTv) && global._fobsBgHealthyLiveTv.length > 0) {
        data.liveTv = global._fobsBgHealthyLiveTv;
      } else {
        const rangdhonuSports = global._fobsBgRangdhonuSports || [];
        if (Array.isArray(rangdhonuSports) && rangdhonuSports.length > 0) {
          const baseLive = Array.isArray(data.liveTv) ? data.liveTv.filter(ch => !String(ch?.id || '').startsWith('rangdhonu-')) : [];
          data.liveTv = [...rangdhonuSports, ...baseLive];
        }
        const iptvDynamic = global._fobsBgIptvDynamic || [];
        if (Array.isArray(iptvDynamic) && iptvDynamic.length > 0) {
          const baseLive = Array.isArray(data.liveTv) ? data.liveTv.filter(ch => !String(ch?.id || '').startsWith('iptv-')) : [];
          data.liveTv = liveTvService.mergeLiveTvChannelsWithServers(baseLive, iptvDynamic);
        }
      }
    } catch (_) {}

    // Guarantee: The Remarried Empress (Korean Original Audio, 5 Episodes) is ALWAYS #1 in series and featured
    if (Array.isArray(data.series)) {
      // Filter out any Hindi duplicate of Remarried Empress
      data.series = data.series.filter(s => s.id !== 'mb-s-1789038705722774000' && !(s.title && s.title.toLowerCase().includes('remarried empress') && s.title.toLowerCase().includes('hindi')));

      const treIdx = data.series.findIndex(s => s.id === 'mb-s-579116273137862480' || (s.title && s.title.toLowerCase().includes('remarried empress')));
      if (treIdx >= 0) {
        const [tre] = data.series.splice(treIdx, 1);
        tre.addedAt = '2099-01-01T00:00:00.000Z';
        tre.createdAt = '2099-01-01T00:00:00.000Z';

        const ALL_REMARRIED_EPISODES = [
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
        tre.episodes = ALL_REMARRIED_EPISODES;

        if (tre.seasons && tre.seasons[0]) {
          tre.seasons[0].episodes = ALL_REMARRIED_EPISODES;
          tre.seasons[0].episodesCount = ALL_REMARRIED_EPISODES.length;
        } else {
          tre.seasons = [{
            seasonNumber: 1,
            season: 1,
            title: 'Season 1',
            name: 'Season 1',
            year: '2026',
            episodesCount: ALL_REMARRIED_EPISODES.length,
            episodes: ALL_REMARRIED_EPISODES
          }];
        }
        tre.totalEpisodes = ALL_REMARRIED_EPISODES.length;
        tre.episodesCount = ALL_REMARRIED_EPISODES.length;
        tre.duration = `${ALL_REMARRIED_EPISODES.length} Episodes`;

        data.series.unshift(tre);
        data.featured = JSON.parse(JSON.stringify(tre));
      }
    }

    // Optimization: Skip heavy per-episode streamUrl reconstruction when building ?lite=1 catalog
    if (!isLite && Array.isArray(data.series)) {
      data.series.forEach(s => {
        if (Array.isArray(s.seasons) && s.seasons.length > 0) {
          s.seasons = s.seasons.map(sea => {
            const sNum = sea.seasonNumber || sea.season || 1;
            let eps = Array.isArray(sea.episodes) && sea.episodes.length > 0 ? sea.episodes : [];
            // If season has no episodes but s has episodes and it's season 1
            if (eps.length === 0 && sNum === 1 && Array.isArray(s.episodes) && s.episodes.length > 0) {
              eps = s.episodes;
            }
            if (eps.length === 0) {
              const count = sea.episodesCount || (sNum === 1 ? s.episodesCount : 0) || (Array.isArray(sea.episodes) ? sea.episodes.length : 0) || 0;
              if (count > 0) {
                const sId = s.subjectId || String(s.id).replace(/^mb-[s|m]-/, '');
                const dPath = s.detailPath || s.movieBoxDetailPath || '';
                eps = Array.from({ length: count }, (_, i) => ({
                  id: `${s.id}_s${sNum}_e${i + 1}`,
                  number: String(i + 1).padStart(2, '0'),
                  episode: i + 1,
                  season: sNum,
                  title: `Episode ${i + 1}`,
                  streamUrl: `/api/moviebox/stream?id=${encodeURIComponent(sId)}&path=${encodeURIComponent(dPath)}&se=${sNum}&ep=${i + 1}`
                }));
              }
            }
            const cleanEps = eps.map(ep => ({
              id: ep.id || `s_${s.id}_s${sNum}_e${ep.episode || ep.episodeNumber || 1}`,
              episode: ep.episode || ep.episodeNumber || 1,
              season: sNum,
              title: ep.title || `Episode ${ep.episode || ep.episodeNumber || 1}`,
              streamUrl: ep.streamUrl || `/api/moviebox/stream?id=${encodeURIComponent(s.subjectId || String(s.id).replace(/^mb-[s|m]-/, ''))}&path=${encodeURIComponent(s.detailPath || '')}&se=${sNum}&ep=${ep.episode || ep.episodeNumber || 1}`
            }));
            return {
              ...sea,
              seasonNumber: sNum,
              season: sNum,
              episodesCount: cleanEps.length || sea.episodesCount || 0,
              episodes: cleanEps
            };
          });
          if (s.seasons[0] && Array.isArray(s.seasons[0].episodes) && s.seasons[0].episodes.length > 0) {
            s.episodes = s.seasons[0].episodes;
          }
        } else if (Array.isArray(s.episodes)) {
          s.episodes = s.episodes.map(ep => ({
            id: ep.id || `s_${s.id}_s1_e${ep.episode || ep.episodeNumber || 1}`,
            episode: ep.episode || ep.episodeNumber || 1,
            season: 1,
            title: ep.title || `Episode ${ep.episode || ep.episodeNumber || 1}`,
            streamUrl: ep.streamUrl || ep.videoUrl || ''
          }));
        }
      });
    }

    try {
      const special = adminService.getSpecialSections();
      const fobsIdSet = new Set((special.fobsSpecialIds || []).map(String));
      const curated = adminService.getCuratedTrending();
      if (curated && typeof curated === 'object') {
        for (const k of Object.keys(curated)) {
          if (Array.isArray(curated[k])) {
            curated[k] = curated[k].filter(id => !fobsIdSet.has(String(id)));
          }
        }
      }
      data.curatedTrending = curated;
      const ongoing = adminService.getOngoingItems();
      data.ongoing = Array.isArray(ongoing) ? ongoing : [];
      data.homeSections = adminService.getHomeLayout();
      data.banglaSubtitle = special.banglaSubtitle;
      data.fobsSpecial = special.fobsSpecial;
    } catch (_) { }

    const verEnd = typeof adminService.getCatalogVersion === 'function' ? adminService.getCatalogVersion() : '';
    const cMtimeEnd = typeof adminService.getContentFileMtimeMs === 'function' ? adminService.getContentFileMtimeMs() : 0;
    const tMtimeEnd = typeof adminService.getCuratedFileMtimeMs === 'function' ? adminService.getCuratedFileMtimeMs() : 0;
    let oMtimeEnd = 0;
    try {
      const ogLocalEnd = path.join(__dirname, 'data', 'ongoing.local.json');
      if (fs.existsSync(ogLocalEnd)) oMtimeEnd = fs.statSync(ogLocalEnd).mtimeMs;
    } catch (_) {}
    const combinedEndMtime = `${verEnd}:${cMtimeEnd}:${tMtimeEnd}:${oMtimeEnd}`;
    data._catalogVersion = verEnd;

    const stripLiteItem = (item) => {
      if (!item || typeof item !== 'object') return item;
      const isSeriesItem = item.type === 'series' || Array.isArray(item.seasons) || Array.isArray(item.episodes);
      if (!isSeriesItem) {
        const { subtitles, captions, cast, credits, raw, servers, description, overview, actors, director, trailer, banner, dubs, ...rest } = item;
        return rest;
      }
      const { episodes, subtitles, captions, cast, credits, raw, servers, qualityDetails, description, overview, actors, director, trailer, banner, dubs, ...rest } = item;
      const liteSeasons = Array.isArray(item.seasons)
        ? item.seasons.map(sea => ({
          seasonNumber: sea?.seasonNumber || sea?.season || 1,
          title: sea?.title || sea?.name || `Season ${sea?.seasonNumber || 1}`,
          episodesCount: sea?.episodesCount || (Array.isArray(sea?.episodes) ? sea.episodes.length : 0)
        }))
        : [];
      return {
        ...rest,
        _isLite: true,
        seasons: liteSeasons,
        seasonsCount: liteSeasons.length || item.seasonsCount || 1,
        totalEpisodes: item.totalEpisodes || item.episodesCount || (Array.isArray(item.episodes) ? item.episodes.length : 0)
      };
    };

    const stripSpecialGroup = (grp) => {
      if (!grp || typeof grp !== 'object') return grp;
      if (Array.isArray(grp)) return grp.map(stripLiteItem);
      const out = { ...grp };
      if (Array.isArray(out.home)) out.home = out.home.map(stripLiteItem);
      if (Array.isArray(out.movies)) out.movies = out.movies.map(stripLiteItem);
      if (Array.isArray(out.series)) out.series = out.series.map(stripLiteItem);
      if (Array.isArray(out.items)) out.items = out.items.map(stripLiteItem);
      return out;
    };

    // Always build ultra-lightweight catalog first (~100ms, never blocks on 348MB full JSON.stringify)
    let liteEntry = null;
    try {
      const liteData = {
        ...data,
        _isLite: true,
        movies: (data.movies || []).map(stripLiteItem),
        series: (data.series || []).map(stripLiteItem),
        ongoing: Array.isArray(data.ongoing) ? data.ongoing.map(stripLiteItem) : [],
        banglaSubtitle: stripSpecialGroup(data.banglaSubtitle),
        fobsSpecial: stripSpecialGroup(data.fobsSpecial)
      };
      const liteStr = JSON.stringify(liteData);
      const liteHash = crypto.createHash('md5').update(liteStr).digest('hex');
      let liteGzip = null;
      try { liteGzip = zlib.gzipSync(Buffer.from(liteStr, 'utf8'), { level: 6 }); } catch (_) { }
      liteEntry = {
        payload: liteStr,
        gzipBuffer: liteGzip,
        etag: `"${liteHash}"`,
        timestamp: Date.now()
      };
    } catch (_) { }

    if (isLite && liteEntry) {
      _contentApiCache = {
        ..._contentApiCache,
        diskMtime: combinedEndMtime,
        lite: liteEntry
      };
      res.setHeader('ETag', liteEntry.etag);
      const acceptEncoding = req.headers['accept-encoding'] || '';
      if (liteEntry.gzipBuffer && acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(liteEntry.gzipBuffer);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(liteEntry.payload);
    }

    const jsonString = JSON.stringify(data);
    const hash = crypto.createHash('md5').update(jsonString).digest('hex');
    let gzipBuffer = null;
    try {
      gzipBuffer = zlib.gzipSync(Buffer.from(jsonString, 'utf8'), { level: 6 });
    } catch (_) { }

    _contentApiCache = {
      payload: jsonString,
      gzipBuffer: gzipBuffer,
      etag: `"${hash}"`,
      timestamp: Date.now(),
      diskMtime: combinedEndMtime,
      lite: liteEntry || _contentApiCache.lite || null
    };

    const chosen = isLite && _contentApiCache.lite ? _contentApiCache.lite : _contentApiCache;
    res.setHeader('ETag', chosen.etag);
    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (chosen.gzipBuffer && acceptEncoding.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(chosen.gzipBuffer);
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(chosen.payload);
  } catch (err) {
    console.error('Error serving /api/content:', err);
    res.status(500).json({ error: err.message });
  }
});

// Lazy-load episodes & seasons for a single series (used with /api/content?lite=1)
app.get('/api/series/:id/episodes', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const data = getContentData();
    const series = (data.series || []).find(s => String(s.id) === id || String(s.subjectId) === id);
    if (!series) return res.status(404).json({ ok: false, error: 'Series not found' });
    let eps = Array.isArray(series.episodes) && series.episodes.length > 0 ? series.episodes : [];
    if (eps.length === 0 && Array.isArray(series.seasons) && series.seasons[0]?.episodes) {
      eps = series.seasons[0].episodes;
    }
    res.json({
      ok: true,
      id: series.id,
      episodes: eps,
      seasons: Array.isArray(series.seasons) ? series.seasons : [],
      totalEpisodes: series.totalEpisodes || eps.length
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Single-item lazy lookup so card clicks never fail even before full /api/content finishes
app.get('/api/media/:id', (req, res) => {
  try {
    const rawId = String(req.params.id || '').trim();
    const cleanId = rawId.replace(/^mb-[sm]-/i, '').replace(/-hindi$/i, '');
    const data = getContentData();
    const match = (x) => x && (
      String(x.id) === rawId ||
      String(x.subjectId || '') === rawId ||
      String(x.id) === cleanId ||
      String(x.subjectId || '') === cleanId
    );
    const pool = [
      ...(data.movies || []).map(x => ({ ...x, type: x.type || 'movie' })),
      ...(data.series || []).map(x => ({ ...x, type: x.type || 'series' })),
      ...(data.upcoming || []).map(x => ({ ...x, type: x.type || 'upcoming' })),
      ...(data.liveTv || []).map(x => ({ ...x, type: x.type || 'liveTv' })),
      ...(data.featured ? [data.featured] : [])
    ];
    const item = pool.find(match);
    if (!item) return res.status(404).json({ ok: false, error: 'Media not found' });
    res.json({ ok: true, item });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: MovieBox Trending & Categories
app.get('/api/moviebox/home', async (req, res) => {
  try {
    const rawSections = await movieboxService.getHomepage();
    const sections = (rawSections || []).map(sec => {
      if (sec && Array.isArray(sec.items)) {
        return {
          ...sec,
          items: sec.items.filter(it => it && it.id !== '1789038705722774000' && !(it.title && it.title.toLowerCase().includes('remarried empress') && it.title.toLowerCase().includes('hindi')))
        };
      }
      return sec;
    });
    res.json({ ok: true, sections });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: MovieBox Search
app.get('/api/moviebox/search', async (req, res) => {
  const q = req.query.q || req.query.query;
  if (!q) return res.json({ ok: true, results: [] });
  try {
    const results = await movieboxService.search(q);
    res.json({ ok: true, results });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: MovieBox Media Stream Resolver (JSON)
app.get('/api/moviebox/resolve', async (req, res) => {
  const { id, path, se, ep } = req.query;
  if (!id) return res.status(400).json({ error: 'Missing id parameter' });
  try {
    const media = await movieboxService.resolveMedia(
      id,
      path || '',
      parseInt(se || '0', 10),
      parseInt(ep || '0', 10)
    );
    if (!media) return res.status(404).json({ ok: false, error: 'Media stream not found' });
    res.json({ ok: true, media });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: HDHub4u TV (hdplay4u.tv) Auto-Renewing HLS Master & Segment Proxy
// Unseals `pa!~` on demand and rewrites master/media playlists + TS segments with proper MIME types
function encodeHdhubTarget(rawUrl) {
  return Buffer.from(String(rawUrl || ''), 'utf8').toString('base64url');
}

function decodeHdhubTarget(b64u, fallbackRaw) {
  if (b64u) {
    try {
      const decoded = Buffer.from(String(b64u), 'base64url').toString('utf8');
      if (/^https?:\/\//i.test(decoded)) return decoded;
    } catch (_) {}
  }
  if (fallbackRaw && /^https?:\/\//i.test(String(fallbackRaw))) return String(fallbackRaw);
  return '';
}

function buildHdhubAbsoluteUri(rawLine, baseOrigin, basePath) {
  const trimmed = String(rawLine || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${baseOrigin}${trimmed}`;
  return `${baseOrigin}${basePath}${trimmed}`;
}

function rewriteHdhubMasterPlaylist(m3u8Text, upstreamMasterUrl, req, prefLang = 'hi', singleQuality = 0) {
  const parsed = new URL(upstreamMasterUrl);
  const baseOrigin = parsed.origin;
  const basePath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'fobstv.mediascopeit.tech';
  const plProxyBase = `${proto}://${host}/api/hdhub4u/proxy/playlist.m3u8?b64u=`;

  let lines = String(m3u8Text || '').split(/\r?\n/);

  // Optional single-variant filtering when native WebKit/Safari explicitly picks a resolution
  if (singleQuality > 0) {
    const streamIndices = [];
    for (let i = 0; i < lines.length; i++) {
      if (/^#EXT-X-STREAM-INF:/i.test(lines[i].trim())) {
        const resM = lines[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const sidM = lines[i].match(/STABLE-VARIANT-ID="([^"]+)"/i);
        const w = resM ? parseInt(resM[1], 10) : 0;
        const h = resM ? parseInt(resM[2], 10) : 0;
        const sidNum = sidM ? parseInt((sidM[1].match(/\d+/) || ['0'])[0], 10) : 0;
        const norm = sidNum || (w >= 1800 ? 1080 : w >= 1200 ? 720 : w >= 800 ? 480 : w >= 500 ? 360 : (h || 360));
        streamIndices.push({ i, norm });
      }
    }
    if (streamIndices.length > 1) {
      const keep = streamIndices.reduce((best, cur) =>
        Math.abs(cur.norm - singleQuality) < Math.abs(best.norm - singleQuality) ? cur : best, streamIndices[0]);
      const dropSet = new Set();
      for (const s of streamIndices) {
        if (s.i !== keep.i) {
          dropSet.add(s.i);
          if (lines[s.i + 1] && !lines[s.i + 1].trim().startsWith('#')) dropSet.add(s.i + 1);
        }
      }
      lines = lines.filter((_, idx) => !dropSet.has(idx));
    }
  }

  // Strip embedded HLS SUBTITLES tracks from master.m3u8 so native <video>/HLS.js never renders
  // hardcoded captions directly on video; FOBS TV exposes them cleanly inside the custom Sub Player.
  lines = lines.filter(line => !(/^#EXT-X-MEDIA:/i.test(line) && /TYPE=SUBTITLES/i.test(line)));

  // Deduplicate redundant 5.1 surround audio lines when a mobile/WebView-safe Stereo (CHANNELS="2") track exists
  const stereoLangSet = new Set();
  lines.forEach(line => {
    if (/^#EXT-X-MEDIA:/i.test(line) && /TYPE=AUDIO/i.test(line)) {
      const langM = line.match(/LANGUAGE="([^"]+)"/i);
      const chM = line.match(/CHANNELS="([^"]+)"/i);
      const nameM = line.match(/NAME="([^"]+)"/i);
      const langKey = (langM ? langM[1] : '').toLowerCase() || (nameM ? nameM[1].replace(/\s*\(5\.1\)/gi, '').trim().toLowerCase() : '');
      const ch = chM ? chM[1] : '2';
      if (ch === '2' && langKey) stereoLangSet.add(langKey);
    }
  });
  if (stereoLangSet.size > 0) {
    lines = lines.filter(line => {
      if (/^#EXT-X-MEDIA:/i.test(line) && /TYPE=AUDIO/i.test(line)) {
        const langM = line.match(/LANGUAGE="([^"]+)"/i);
        const chM = line.match(/CHANNELS="([^"]+)"/i);
        const nameM = line.match(/NAME="([^"]+)"/i);
        const langKey = (langM ? langM[1] : '').toLowerCase() || (nameM ? nameM[1].replace(/\s*\(5\.1\)/gi, '').trim().toLowerCase() : '');
        const ch = chM ? chM[1] : '2';
        if (ch !== '2' && stereoLangSet.has(langKey)) return false;
      }
      return true;
    });
  }

  // Pick which audio line should get DEFAULT=YES based on prefLang (`hi` vs `orig`)
  const audioLineIndices = [];
  lines.forEach((line, idx) => {
    if (/^#EXT-X-MEDIA:/i.test(line) && /TYPE=AUDIO/i.test(line)) {
      const langM = line.match(/LANGUAGE="([^"]+)"/i);
      const chM = line.match(/CHANNELS="([^"]+)"/i);
      const nameM = line.match(/NAME="([^"]+)"/i);
      audioLineIndices.push({
        idx,
        lang: (langM ? langM[1] : '').toLowerCase(),
        channels: chM ? chM[1] : '2',
        name: (nameM ? nameM[1] : '').toLowerCase()
      });
    }
  });

  let preferredAudioIdx = -1;
  if (audioLineIndices.length > 0) {
    const wantHindi = /^hi/i.test(String(prefLang || ''));
    if (wantHindi) {
      const hiStereo = audioLineIndices.find(a => a.lang === 'hi' && a.channels === '2');
      const hiAny = audioLineIndices.find(a => a.lang === 'hi' || a.name.includes('hindi'));
      preferredAudioIdx = (hiStereo || hiAny)?.idx ?? -1;
    } else if (/^orig/i.test(String(prefLang || ''))) {
      // Non-Hindi stereo preferred; if non-English original (ko/ja/zh/tr/ta/te/bn) exists use it, else en stereo
      const nonHiNonEnStereo = audioLineIndices.find(a => a.lang && a.lang !== 'hi' && a.lang !== 'en' && a.channels === '2');
      const enStereo = audioLineIndices.find(a => a.lang === 'en' && a.channels === '2');
      const nonHiStereo = audioLineIndices.find(a => a.lang !== 'hi' && a.channels === '2');
      const nonHiAny = audioLineIndices.find(a => a.lang !== 'hi');
      preferredAudioIdx = (nonHiNonEnStereo || enStereo || nonHiStereo || nonHiAny)?.idx ?? -1;
    } else {
      const targetL = String(prefLang || '').toLowerCase().slice(0, 2);
      const exactStereo = audioLineIndices.find(a => a.lang === targetL && a.channels === '2');
      const exactAny = audioLineIndices.find(a => a.lang === targetL);
      preferredAudioIdx = (exactStereo || exactAny)?.idx ?? -1;
    }
  }

  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('#')) {
      let updated = line;
      if (/^#EXT-X-STREAM-INF:/i.test(updated)) {
        updated = updated.replace(/,?\s*SUBTITLES="[^"]*"/gi, '');
      }
      if (preferredAudioIdx !== -1 && /^#EXT-X-MEDIA:/i.test(updated) && /TYPE=AUDIO/i.test(updated)) {
        const isPref = idx === preferredAudioIdx;
        if (/DEFAULT=(YES|NO)/i.test(updated)) {
          updated = updated.replace(/DEFAULT=(YES|NO)/gi, `DEFAULT=${isPref ? 'YES' : 'NO'}`);
        } else {
          updated += `,DEFAULT=${isPref ? 'YES' : 'NO'}`;
        }
        if (isPref) {
          updated = updated.replace(/AUTOSELECT=(YES|NO)/gi, 'AUTOSELECT=YES');
        }
      }
      updated = updated.replace(/URI="([^"]+)"/gi, (_, uriVal) => {
        const abs = buildHdhubAbsoluteUri(uriVal, baseOrigin, basePath);
        return `URI="${plProxyBase}${encodeHdhubTarget(abs)}"`;
      });
      return updated;
    }
    const abs = buildHdhubAbsoluteUri(trimmed, baseOrigin, basePath);
    return `${plProxyBase}${encodeHdhubTarget(abs)}`;
  }).join('\n');
}

app.all(['/api/hdhub4u/stream', '/api/hdhub4u/stream/master.m3u8'], async (req, res) => {
  applySafeCorsHeaders(req, res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, Origin');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const imdb = String(req.query.imdb || req.query.id || '').trim().toLowerCase();
  const se = parseInt(req.query.se || req.query.season || '0', 10) || 0;
  const ep = parseInt(req.query.ep || req.query.episode || '0', 10) || 0;
  const prefLang = String(req.query.lang || 'hi').trim().toLowerCase();
  const singleQ = req.query.single === '1' ? (parseInt(req.query.q || '0', 10) || 0) : 0;
  if (!/^tt\d+$/.test(imdb)) {
    return res.status(400).json({ ok: false, error: 'Valid IMDb ID (imdb=tt...) is required' });
  }

  try {
    let resolved = await hdhub4uService.resolveHlsStream(imdb, se, ep);
    if (!resolved || !resolved.masterM3u8Url) {
      return res.status(404).send('HDHub4u stream not found');
    }

    if (req.query.json === '1') {
      return res.json({
        ok: true,
        imdbId: resolved.imdbId,
        season: resolved.season,
        episode: resolved.episode,
        languages: resolved.languages,
        m3u8Url: `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdb)}${se ? `&se=${se}&ep=${ep}` : ''}&lang=${encodeURIComponent(prefLang)}`
      });
    }

    let m3u8Resp;
    try {
      m3u8Resp = await axios.get(resolved.masterM3u8Url, {
        httpsAgent: hdhub4uService.hdhubAgent,
        headers: hdhub4uService.DEFAULT_HEADERS,
        timeout: 12000,
        maxRedirects: 5,
        responseType: 'text',
        validateStatus: s => s >= 200 && s < 400
      });
    } catch (firstErr) {
      // Force refresh unsealed token if cached upstream URL expired
      resolved = await hdhub4uService.resolveHlsStream(imdb, se, ep, { forceRefresh: true });
      if (!resolved || !resolved.masterM3u8Url) throw firstErr;
      m3u8Resp = await axios.get(resolved.masterM3u8Url, {
        httpsAgent: hdhub4uService.hdhubAgent,
        headers: hdhub4uService.DEFAULT_HEADERS,
        timeout: 12000,
        maxRedirects: 5,
        responseType: 'text',
        validateStatus: s => s >= 200 && s < 400
      });
    }

    const finalMasterUrl = m3u8Resp.request?.res?.responseUrl || resolved.masterM3u8Url;
    const rewritten = rewriteHdhubMasterPlaylist(m3u8Resp.data, finalMasterUrl, req, prefLang, singleQ);

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    res.setHeader('X-Accel-Buffering', 'no');
    if (req.method === 'HEAD') return res.end();
    return res.send(rewritten);
  } catch (err) {
    console.warn(`[HDHub4u Stream] Error (${imdb} s${se}e${ep}):`, err.message);
    if (!res.headersSent) return res.status(502).send('HDHub4u upstream stream error');
  }
});

app.all(['/api/hdhub4u/proxy', '/api/hdhub4u/proxy/playlist.m3u8', '/api/hdhub4u/proxy/seg.ts'], async (req, res) => {
  applySafeCorsHeaders(req, res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, Origin');
  res.setHeader('X-Accel-Buffering', 'no');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const targetUrl = decodeHdhubTarget(req.query.b64u, req.query.u || req.query.url);
  if (!targetUrl) return res.status(400).send('Missing valid target url');

  const isPlaylist = req.path.endsWith('playlist.m3u8') || req.query.pl === '1';

  try {
    if (isPlaylist) {
      const m3u8Resp = await axios.get(targetUrl, {
        httpsAgent: hdhub4uService.hdhubAgent,
        headers: hdhub4uService.DEFAULT_HEADERS,
        timeout: 12000,
        maxRedirects: 5,
        responseType: 'text',
        validateStatus: s => s >= 200 && s < 400
      });
      const finalUrl = m3u8Resp.request?.res?.responseUrl || targetUrl;
      const parsed = new URL(finalUrl);
      const baseOrigin = parsed.origin;
      const basePath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host') || 'fobstv.mediascopeit.tech';
      const segProxyBase = `${proto}://${host}/api/hdhub4u/proxy/seg.ts?b64u=`;

      const rewritten = String(m3u8Resp.data || '').split(/\r?\n/).map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/gi, (_, uriVal) => {
            const abs = buildHdhubAbsoluteUri(uriVal, baseOrigin, basePath);
            return `URI="${segProxyBase}${encodeHdhubTarget(abs)}"`;
          });
        }
        const abs = buildHdhubAbsoluteUri(trimmed, baseOrigin, basePath);
        return `${segProxyBase}${encodeHdhubTarget(abs)}`;
      }).join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      if (req.method === 'HEAD') return res.end();
      return res.send(rewritten);
    }

    // Binary TS / fMP4 segment or VTT subtitle chunk
    const upHeaders = { ...hdhub4uService.DEFAULT_HEADERS };
    if (req.headers.range) upHeaders['Range'] = req.headers.range;

    const segResp = await axios.get(targetUrl, {
      httpsAgent: hdhub4uService.hdhubAgent,
      headers: upHeaders,
      timeout: 20000,
      maxRedirects: 5,
      responseType: 'stream',
      validateStatus: s => (s >= 200 && s < 400) || s === 416
    });

    const rawCt = String(segResp.headers['content-type'] || '').toLowerCase();
    let outCt = 'video/mp2t';
    if (rawCt.includes('vtt') || targetUrl.includes('.vtt')) outCt = 'text/vtt; charset=utf-8';
    else if (rawCt.includes('mp4') && !rawCt.includes('text/')) outCt = 'video/mp4';

    res.status(segResp.status === 206 ? 206 : (segResp.status === 416 ? 416 : 200));
    res.setHeader('Content-Type', outCt);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (segResp.headers['content-length']) res.setHeader('Content-Length', segResp.headers['content-length']);
    if (segResp.headers['content-range']) res.setHeader('Content-Range', segResp.headers['content-range']);

    req.on('close', () => {
      try { segResp.data.destroy(); } catch (_) {}
    });
    segResp.data.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).send('HDHub4u proxy error: ' + err.message);
    }
  }
});

// API: HDHub4u Single Stream Metadata (Qualities, Duration-based Sizes, Audio Tracks)
app.get('/api/hdhub4u/info', async (req, res) => {
  applySafeCorsHeaders(req, res);
  const imdb = String(req.query.imdb || req.query.id || '').trim().toLowerCase();
  const se = parseInt(req.query.se || req.query.season || '0', 10) || 0;
  const ep = parseInt(req.query.ep || req.query.episode || '0', 10) || 0;
  if (!/^tt\d+$/.test(imdb)) {
    return res.status(400).json({ ok: false, error: 'Valid IMDb ID is required' });
  }
  try {
    const info = await hdhub4uService.getStreamInfo(imdb, se, ep);
    if (!info) return res.status(404).json({ ok: false, error: 'Stream metadata not found' });
    return res.json({
      ok: true,
      imdbId: info.imdbId,
      season: info.season,
      episode: info.episode,
      durationSeconds: info.durationSeconds,
      qualities: info.qualities.map(q => ({
        resolution: q.resolution,
        label: q.label,
        width: q.width,
        height: q.height,
        bandwidth: q.bandwidth,
        size: q.size,
        sizeBytes: q.sizeBytes,
        sizeText: q.sizeText,
        hlsLevelIndex: q.hlsLevelIndex
      })),
      audioTracks: info.audioTracks.map(a => ({
        code: a.code,
        name: a.name,
        label: a.label,
        channels: a.channels,
        isDefault: a.isDefault
      })),
      subtitles: (info.subtitles || []).map(s => ({
        code: s.code,
        name: s.name,
        label: s.label,
        url: `/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(info.imdbId)}&se=${info.season || 0}&ep=${info.episode || 0}&lang=${encodeURIComponent(s.code || 'en')}`
      }))
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// API: HDHub4u Extracted WebVTT Subtitles for FOBS TV Custom Subtitle Player (On/Off, Sync & AI Translate)
app.get('/api/hdhub4u/subtitle.vtt', async (req, res) => {
  applySafeCorsHeaders(req, res);
  const imdb = String(req.query.imdb || req.query.id || '').trim().toLowerCase();
  const se = parseInt(req.query.se || req.query.season || '0', 10) || 0;
  const ep = parseInt(req.query.ep || req.query.episode || '0', 10) || 0;
  const lang = String(req.query.lang || 'en').trim().toLowerCase();
  if (!/^tt\d+$/.test(imdb)) {
    return res.status(400).send('Valid IMDb ID is required');
  }
  try {
    const vtt = await hdhub4uService.fetchSubtitleVtt(imdb, se, ep, lang);
    if (!vtt) return res.status(404).send('Subtitle track not found');
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1200');
    return res.send(vtt);
  } catch (err) {
    return res.status(502).send('HDHub4u subtitle error: ' + err.message);
  }
});

// API: HDHub4u Episodes / Movie Dynamic Quality & File-Size Info (mirrors /api/moviebox/episodes-info)
app.get('/api/hdhub4u/episodes-info', async (req, res) => {
  applySafeCorsHeaders(req, res);
  const imdb = String(req.query.imdb || req.query.id || '').trim().toLowerCase();
  const se = parseInt(req.query.se || req.query.season || '0', 10) || 0;
  const isMovie = req.query.type === 'movie' || se === 0;
  const epsParam = String(req.query.eps || '').trim();
  const epNumbers = epsParam ? epsParam.split(',').map(x => parseInt(x.trim(), 10)).filter(n => n > 0) : [];

  if (!/^tt\d+$/.test(imdb)) {
    return res.status(400).json({ ok: false, error: 'Valid IMDb ID is required' });
  }
  try {
    const episodes = await hdhub4uService.getEpisodesInfo(imdb, isMovie ? 0 : se, epNumbers, { isMovie });
    const sanitized = episodes.map(item => ({
      isMovie: item.isMovie,
      season: item.season,
      episode: item.episode,
      durationSeconds: item.durationSeconds,
      qualities: (item.qualities || []).map(q => ({
        resolution: q.resolution,
        label: q.label,
        size: q.size,
        sizeBytes: q.sizeBytes,
        sizeText: q.sizeText,
        hlsLevelIndex: q.hlsLevelIndex
      })),
      audioTracks: (item.audioTracks || []).map(a => ({
        code: a.code,
        name: a.name,
        label: a.label,
        channels: a.channels
      }))
    }));
    return res.json({ ok: true, episodes: sanitized });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// API: HDHub4u Direct MP4 Download (remuxes chosen HLS video resolution + audio track via ffmpeg)
app.get('/api/hdhub4u/download', async (req, res) => {
  applySafeCorsHeaders(req, res);
  req.setTimeout(3600000);
  res.setTimeout(3600000);

  const imdb = String(req.query.imdb || req.query.id || '').trim().toLowerCase();
  const se = parseInt(req.query.se || req.query.season || '0', 10) || 0;
  const ep = parseInt(req.query.ep || req.query.episode || '0', 10) || 0;
  const reqQ = parseInt(req.query.q || req.query.resolution || '0', 10) || 0;
  const prefLang = String(req.query.lang || 'hi').trim().toLowerCase();
  const singleQ = req.query.single === '1' ? (parseInt(req.query.q || '0', 10) || 0) : 0;
  const rawTitle = String(req.query.title || imdb || 'FOBS_TV_Video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_').trim();

  if (!/^tt\d+$/.test(imdb)) {
    return res.status(400).json({ ok: false, error: 'Valid IMDb ID is required' });
  }

  try {
    const info = await hdhub4uService.getStreamInfo(imdb, se, ep);
    if (!info || !Array.isArray(info.qualities) || info.qualities.length === 0) {
      return res.status(404).send('HDHub4u downloadable stream not found');
    }

    // Default to lowest quality if reqQ is 0/omitted, otherwise closest matching variant
    let chosenVariant = info.qualities[0];
    if (reqQ > 0) {
      chosenVariant = info.qualities.reduce((best, cur) =>
        Math.abs(cur.resolution - reqQ) < Math.abs(best.resolution - reqQ) ? cur : best, info.qualities[0]);
    }

    // Pick stereo audio track matching prefLang
    const tracks = Array.isArray(info.audioTracks) ? info.audioTracks : [];
    let chosenAudio = null;
    if (tracks.length > 0) {
      if (/^hi/i.test(prefLang)) {
        chosenAudio = tracks.find(t => t.code === 'hi' || /hindi/i.test(t.name));
      } else if (/^orig/i.test(prefLang)) {
        chosenAudio = tracks.find(t => t.code && t.code !== 'hi' && t.code !== 'en') || tracks.find(t => t.code !== 'hi');
      } else {
        chosenAudio = tracks.find(t => t.code === prefLang || t.name.toLowerCase().includes(prefLang));
      }
      if (!chosenAudio) chosenAudio = tracks[0];
    }

    return streamHdhub4uRemux(req, res, { imdb, se, ep, chosenVariant, chosenAudio, rawTitle });
  } catch (err) {
    console.warn(`[HDHub4u Download] Error (${imdb}):`, err.message);
    if (!res.headersSent) res.status(502).send('HDHub4u download error: ' + err.message);
  }
});

// API: MovieBox Stream Redirect — resolves CDN URL and redirects to it
// Use this as a direct video src: /api/moviebox/stream?id=X&se=1&ep=1
// The video player follows the 302 redirect to the real CDN mp4/hls stream
const MY_DEAR_GUARDIAN_EP_OVERRIDES = {
  13: { url: 'https://archive.org/download/my-dear-guardian-13/My%20Dear%20Guardian13.mp4', size: '418850152' },
  14: { url: 'https://archive.org/download/my-dear-guardian-14/My%20Dear%20Guardian14.mp4', size: '246833557' },
  16: { url: 'https://archive.org/download/my-dear-guardian-16a/My%20Dear%20Guardian16a.mp4', size: '437956985' }
};

app.get('/api/moviebox/stream', async (req, res) => {
  let { id, path: detailPath, se, ep } = req.query;
  if (!id) return res.status(400).send('Missing id parameter');
  try {
    if (id === 'anime-suzume') id = '886218306628322136';
    if (id === 'anime-mugentrain') id = '6189703385403770824';
    let resolvedPath = detailPath || getMovieBoxDetailPath(id) || '';
    if (String(id).includes('809301786023658480')) {
      id = '809301786023658480';
      resolvedPath = 'hidden-face-cegwEMRBMX';
    }
    if (String(id).includes('3292762350108954536') || String(id).includes('316702')) {
      id = '3292762350108954536';
      resolvedPath = 'final-table-hindi-OjBf6HXSeV3';
    }
    if (String(id).includes('579116273137862480')) {
      id = '579116273137862480';
      resolvedPath = 'the-remarried-empress-aVOAhKemMG';
    }
    if (String(id).includes('457510200132752976') || String(id).includes('6082553684301335688')) {
      id = '457510200132752976';
      resolvedPath = 'drive-the-pretenders-qtYKtDToNx';
    }
    if (String(id).includes('621608156268691750') || String(id).includes('1398752416195038344')) {
      id = '1398752416195038344';
      resolvedPath = 'final-table-a1G9iGEikF1';
    }
    if (String(id).includes('3292762350108954536')) {
      id = '3292762350108954536';
      resolvedPath = 'final-table-hindi-OjBf6HXSeV3';
    }
    if (String(id).includes('7723849637673029968')) {
      id = '7723849637673029968';
      resolvedPath = 'dhurandhar-hindi-iRsvvgqjzc9';
    }
    if (String(id).includes('6839204557164627720')) {
      id = '6839204557164627720';
      resolvedPath = 'dhurandhar-wij2Vw1Dd98';
    }
    if (String(id).includes('3469402542222757000')) {
      id = '3469402542222757000';
      resolvedPath = 'aelliseu-6nWJHkPTh84';
    }
    if (String(id).includes('8922850033385488856')) {
      id = '8922850033385488856';
      resolvedPath = 'alice-sodJQBmK8Da';
    }
    const seNum = (se !== undefined && se !== null && se !== '') ? parseInt(se, 10) : 0;
    const epNum = (ep !== undefined && ep !== null && ep !== '') ? parseInt(ep, 10) : 0;

    // Arcane: 2587437118653956672 only has 2 Hindi dub episodes on MovieBox.
    // Episodes 3-9 of Season 1 and all of Season 2 are in subject 8350263472579564576.
    if (String(id).includes('2587437118653956672')) {
      if (epNum > 2 || seNum > 1) {
        id = '8350263472579564576';
        resolvedPath = 'arcane-cSoWT6jiQW9';
      } else {
        resolvedPath = 'arcane-hindi-8EA7Dslu853';
      }
    }
    if (String(id).includes('8350263472579564576')) {
      id = '8350263472579564576';
      resolvedPath = 'arcane-cSoWT6jiQW9';
    }
    if (!resolvedPath) {
      try {
        const autoD = await movieboxService.getDetail(id);
        if (autoD && autoD.detailPath) {
          resolvedPath = autoD.detailPath;
        }
      } catch (e) { }
    }
    if (!resolvedPath) {
      // Golden Boy (Yalı Çapkını) - Turkish series
      if (id === '2706073799983877168') resolvedPath = 'golden-boy-hindi-84Y8uLuQTd3';
      else if (id === '4505435294245733456') resolvedPath = 'golden-boy-WbL89VmWOm5';
      else if (id === '3929372124917419816') resolvedPath = 'golden-boy-GZ4ZlM5zgG4';
      else if (id === '9098837809229611984') resolvedPath = 'golden-boy-english-CJH7T5YL8Qa';
      // VisionQuest (Marvel Vision series) -> streams WandaVision (Vision's series)
      else if (id === '3908280950886646112') {
        id = '2985939316620284696';
        resolvedPath = 'wandavision-EU8Y28iDzy3';
      }
      // Masterplan [Hindi]
      else if (id === '5774857026010610896') resolvedPath = 'masterplan-hindi-C51IrncUAS6';
      // Arafta [Hindi] - Turkish series
      else if (id === '7818895120744824984') resolvedPath = 'arafta-hindi-0y70kiBCAj9';
      // Miracle in Cell No.7 (Turkish 2019)
      else if (id === '2593580836368859088') resolvedPath = 'miracle-in-cell-no-7-CpdPy3VCA53';
      // Paper Lives (Turkish)
      else if (id === '331534456928489048') resolvedPath = 'paper-lives-MOrS12Kquo';
      // Sen Çal Kapımı (Love Is in the Air) [Hindi]
      else if (id === '7315143878922094712') resolvedPath = 'love-is-in-the-air-hindi-EMidHb4rnI8';
      // Lanterns [Hindi]
      else if (id === '7992739293980674584') resolvedPath = 'lanterns-hindi-ciMc9svPqw9';
      // Our Universe [Hindi]
      else if (id === '4332534660363340496') resolvedPath = 'our-universe-hindi-39lYgY80Kq4';
      // Kuruluş: Osman (Establishment: Osman)
      else if (id === '9012855174766968784' || id === '3929428694468545232') resolvedPath = 'establishment-osman-GtoO3BhYMJa';
      // Hercai (Inconstant Love)
      else if (id === '6103563625468182480' || id === '68551662163608792') resolvedPath = 'inconstant-love-hindi-YstIcsYX35';
      // Diriliş: Ertuğrul (Resurrection: Ertugrul)
      else if (id === '8690954071785752632' || id === '8218095022726677576') resolvedPath = 'resurrection-ertugrul-AARn8a2F0ma';
      // Viral Hit [Hindi] (2026 Japanese Series)
      else if (id === '2819564323977289192') resolvedPath = 'viral-hit-hindi-CT6Pd5lDhm3';
      // Sins of Kujo [Hindi] (2026 Japanese Series)
      else if (id === '1986985589031195976') resolvedPath = 'sins-of-kujo-hindi-uNxjKyJpMm2';
      // Demon City [Hindi] (Japanese Movie)
      else if (id === '8768845011485083816') resolvedPath = 'demon-city-hindi-i5IiSPZoLra';
      // A Shop for Killers [Hindi] (Korean Series - Season 1 & 2)
      else if (id === '8475210957663488472') resolvedPath = 'a-shop-for-killers-hindi-GLJXzEty46a';
      // Crush (So I Love You Very Much) [Hindi] (Chinese Series)
      else if (id === '5698833987452421616') resolvedPath = 'so-i-love-you-very-much-hindi-caElq9EIYM6';
      // Dhootha [Hindi] (South Indian Series)
      else if (id === '5564284041047803440') resolvedPath = 'dhootha-hindi-StflkTKt2D6';
      // Rana Naidu [Hindi] (Action Crime Series - Season 1 & 2)
      else if (id === '8653275235304834096') resolvedPath = 'rana-naidu-hindi-q987i7J5eja';
      // Mouse / Mousetrap [Hindi] (Korean Series)
      else if (id === '7573592610930312192') resolvedPath = 'mousetrap-hindi-CXwu23l8t19';
      else if (id === '1694621778766643152') resolvedPath = 'mouse-i3rX9JUnb12';
      else if (id === '4938138970698960008') resolvedPath = 'mouse-o2BOtNbJMS5';
      // You Are My Glory [Hindi] (Chinese Series)
      else if (id === '7384944248602723992') resolvedPath = 'you-are-my-glory-hindi-IIrH3QC7xN8';
      // The Legend of Kitchen Soldier [Hindi] (Korean Series)
      else if (id === '2206443205082733056') resolvedPath = 'the-legend-of-kitchen-soldier-hindi-cO6WrX3xZC2';
      // Dive to You [Hindi] (Korean Series)
      else if (id === '1932866268428649968') resolvedPath = 'dive-to-you-hindi-mHK7tzYxMi2';
      else if (id === '3870036899930730728') resolvedPath = 'dive-to-you-G56UVRdOSB4';
      // Island [Hindi] (Korean Series)
      else if (id === '2154607436987001256') resolvedPath = 'island-hindi-ws8SXbK7az2';
      else if (id === '5551081490894708744') resolvedPath = 'island-UgoeMAK04C6';
      // My Strange Hero [Hindi] (Korean Series)
      else if (id === '1395930250630021944') resolvedPath = 'my-strange-hero-hindi-MsGxeSgn7F1';
      else if (id === '1581778075774271440') resolvedPath = 'my-strange-hero-Ac9ev3KyQS1';
      // Tale of the Nine Tailed [Hindi] (Korean Series - Season 1 & 2)
      else if (id === '637731293849080088') resolvedPath = 'tale-of-the-nine-tailed-hindi-GfVHu3BO6L';
      else if (id === '3104610972405746824') resolvedPath = 'tale-of-the-nine-tailed-S9Jo5bn9lH3';
      // Musafir Cafe [Hindi] (Bollywood Series)
      else if (id === '4720961996777219576') resolvedPath = 'musafir-cafe-hindi-MStiLnt3KC5';
      // Adarsh Baal Vidyalaya [Hindi] (Bollywood Series)
      else if (id === '3604422232421843392') resolvedPath = 'adarsh-baal-vidyalaya-hindi-UKlobH6igi4';
      // Sweet Home [Hindi] (Korean Series - Seasons 1, 2, 3)
      else if (id === '8445472975083767584') resolvedPath = 'sweet-home-hindi-QYdKgN3mS3a';
      else if (id === '6640253389706330592') resolvedPath = 'sweet-home-hindi-IumHTEIqwU7';
      // Gyeongseong Creature [Hindi] (Korean Series - Seasons 1 & 2)
      else if (id === '341274161781817952') resolvedPath = 'gyeongseong-creature-hindi-cwXnUZq2dp';
      else if (id === '8749727399622889296') resolvedPath = 'gyeongseong-creature-2nf2FylQlqa';
      // I Hear Your Voice [Hindi]
      else if (id === '827989737410544464') resolvedPath = 'i-hear-your-voice-K51RdEvcaZ';
      // Connect [Hindi] (Korean Drama Series)
      else if (id === '307765624728603424') resolvedPath = 'connect-YQLyApkzJm';
      // Love Next Door [Hindi] (Korean Series - Season 1)
      else if (id === '1332900149030438936') resolvedPath = 'love-next-door-hindi-A2MLzAcHsA1';
      else if (id === '900420217287968016') resolvedPath = 'love-next-door-21sWBRUVv41';
      // High School Return of a Gangster [Hindi] (Korean Series - Season 1)
      else if (id === '3622255521824228456') resolvedPath = 'high-school-return-of-a-gangster-hindi-GFI0WK3Yzj4';
      else if (id === '6930023915360583800') resolvedPath = 'high-school-return-of-a-gangster-8ydAeg9AVf8';
      // Crash Landing on You [Hindi] (Korean Series - Season 1)
      else if (id === '13309505576601376') resolvedPath = 'crash-landing-on-you-hindi-ad4mbjnXY';
      else if (id === '8152231361013763208') resolvedPath = 'crash-landing-on-you-M2pZwJYidI9';
      // Heaven Official's Blessing (Chinese Animation / Series)
      else if (id === '6484471729350922232') resolvedPath = 'heaven-officials-blessing-67QMvaRW0J7';
      else if (id === '2404784540335106472') resolvedPath = 'heaven-officials-blessing-hindi-O7ZIjocWDR2';
      // Japanese Dramas
      else if (id === '2723239920440591184') resolvedPath = 'vivant-GftSsWZsaf3';
      else if (id === '7087255722031205080') resolvedPath = 'gannibal-ka0bfoNHxr8';
      else if (id === '6536416339434061776') resolvedPath = 'an-incurable-case-of-love-8mTLT95RQM7';
      else if (id === '8676306869654277928') resolvedPath = 'rurouni-kenshin-Kna6hXNzVka';
      else if (id === '1866743088148874256') resolvedPath = 'tokyo-swindlers-hindi-qLjxXTAHTd2';
      else if (id === '5107354711083157136') resolvedPath = 'tokyo-swindlers-kAbLDNNJh56';
      else if (id === '5374509463669983144') resolvedPath = 'house-of-ninjas-hindi-K3Wtc2fj1p6';
      else if (id === '4217661549353338168') resolvedPath = 'house-of-ninjas-yRM6pLWVy15';
      else if (id === '1372737044979613864') resolvedPath = 'alice-in-borderland-hindi-EQwrWtj9pD1';
      else if (id === '4873167462814077984') resolvedPath = 'alice-in-borderland-axeQWXP9ZN5';
      else if (id === '3038612373557889200') resolvedPath = 'first-love-hindi-EYwQMPmSsC3';
      else if (id === '9031119355689454368') resolvedPath = 'first-love-cIXgcKAC8La';
      else if (id === '5464301025991477936') resolvedPath = 'rurouni-kenshin-final-chapter-part-i-the-final-CJf1jQvyEv6';
      else if (id === '2792737851409056592') resolvedPath = 'rurouni-kenshin-the-legend-ends-aDTVqZFLik3';
    }

    // Auto-discover subjectId & detailPath from content.json catalog if not explicitly supplied
    let cleanId = String(id).replace(/^mb-[s|m]-/, '');
    if (!resolvedPath || !/^\d{16,20}$/.test(cleanId)) {
      try {
        const cData = getContentData();
        const foundM = (cData.movies || []).find(x => String(x.subjectId) === cleanId || String(x.id).includes(cleanId) || (x.tmdbId && String(x.tmdbId) === cleanId));
        if (foundM) {
          if (foundM.subjectId) cleanId = String(foundM.subjectId);
          if (foundM.detailPath && !resolvedPath) resolvedPath = foundM.detailPath;
        } else {
          const foundS = (cData.series || []).find(x => String(x.subjectId) === cleanId || String(x.id).includes(cleanId) || (x.tmdbId && String(x.tmdbId) === cleanId));
          if (foundS) {
            if (foundS.subjectId) cleanId = String(foundS.subjectId);
            if (!resolvedPath) resolvedPath = foundS.detailPath || foundS.movieBoxDetailPath || '';
          }
        }
      } catch (_) { }
    }

    const requestedQ = parseInt(req.query.q || req.query.quality || '0', 10);
    // Unified cache key across all bitrates so all qualities/probes share one instant resolution
    const mediaCacheKey = `${cleanId}_s${seNum}_e${epNum}`;
    let media = (cleanId === '3430007696655877520' && seNum === 1 && MY_DEAR_GUARDIAN_EP_OVERRIDES[epNum])
      ? {
          streamUrl: MY_DEAR_GUARDIAN_EP_OVERRIDES[epNum].url,
          resolution: 720,
          size: MY_DEAR_GUARDIAN_EP_OVERRIDES[epNum].size,
          qualities: [{ resolution: 720, url: MY_DEAR_GUARDIAN_EP_OVERRIDES[epNum].url, size: MY_DEAR_GUARDIAN_EP_OVERRIDES[epNum].size }]
        }
      : getValidCachedMovieBoxMedia(mediaCacheKey);
    if (!media) {
      if (movieboxResolvingMap.has(mediaCacheKey)) {
        media = await movieboxResolvingMap.get(mediaCacheKey);
      } else {
        const resolveTask = (async () => {
          let reqSe = seNum;
          let reqEp = epNum;
          if (cleanId === '3430007696655877520' && reqSe === 1 && MY_DEAR_GUARDIAN_EP_OVERRIDES[reqEp]) {
            const ov = MY_DEAR_GUARDIAN_EP_OVERRIDES[reqEp];
            return { streamUrl: ov.url, resolution: 720, size: ov.size, qualities: [{ resolution: 720, url: ov.url, size: ov.size }] };
          }
          // If a TV series was requested with se=0 & ep=0, auto-correct to Season 1 Episode 1
          if (reqSe === 0 && reqEp === 0) {
            try {
              const cData = getContentData();
              const isSer = (cData.series || []).some(x => String(x.subjectId) === cleanId || String(x.id).includes(cleanId));
              if (isSer) {
                reqSe = 1;
                reqEp = 1;
              }
            } catch (_) { }
          }
          let m = await movieboxService.resolveMedia(cleanId, resolvedPath || '', reqSe, reqEp);
          if ((!m || !m.streamUrl || isMovieBoxUrlExpired(m.streamUrl)) && reqSe === 0) {
            if (reqEp > 0) {
              m = await movieboxService.resolveMedia(cleanId, resolvedPath || '', 0, reqEp);
            } else {
              m = await movieboxService.resolveMedia(cleanId, resolvedPath || '', 0, 0);
            }
          }
          if (!m || !m.streamUrl || isMovieBoxUrlExpired(m.streamUrl)) {
            if (cleanId === '2587437118653956672' || String(cleanId).includes('arcane')) {
              m = await movieboxService.resolveMedia('8350263472579564576', 'arcane-cSoWT6jiQW9', seNum, epNum);
            }
          }
          if (!m || !m.streamUrl || isMovieBoxUrlExpired(m.streamUrl)) {
            m = await movieboxService.resolveMedia(cleanId, resolvedPath || '', seNum, epNum, { forceRefresh: true });
          }
          return m;
        })();
        movieboxResolvingMap.set(mediaCacheKey, resolveTask);
        try {
          media = await resolveTask;
        } finally {
          movieboxResolvingMap.delete(mediaCacheKey);
        }
        if (media && media.streamUrl && !isMovieBoxUrlExpired(media.streamUrl)) {
          setValidCachedMovieBoxMedia(mediaCacheKey, media);
        }
      }
    }
    if (!media || !media.streamUrl) {
      // Fallback: Look up permanent non-expired servers from content.json
      try {
        const content = getContentData();
        let foundMovie = (content.movies || []).find(m => String(m.subjectId) === String(id));
        if (foundMovie && (foundMovie.directStreamUrl || foundMovie.servers?.[0]?.url)) {
          const direct = foundMovie.directStreamUrl || foundMovie.servers[0].url;
          // Do not use expired hakunaymatata CDN links
          if (direct && direct.startsWith('http') && !direct.includes('hakunaymatata') && !direct.includes('bcdnxw')) {
            media = { streamUrl: direct, resolution: 1080 };
            setValidCachedMovieBoxMedia(mediaCacheKey, media);
          }
        } else {
          let foundSeries = (content.series || []).find(s => String(s.subjectId) === String(id));
          if (foundSeries) {
            const season = (foundSeries.seasons || []).find(seasonObj => (seasonObj.seasonNumber || seasonObj.season) === seNum) || foundSeries.seasons?.[0];
            const epObj = (season?.episodes || []).find(e => (e.episodeNumber || e.episode) === epNum);
            if (epObj && (epObj.directStreamUrl || epObj.servers?.[0]?.url)) {
              const direct = epObj.directStreamUrl || epObj.servers[0].url;
              if (direct && direct.startsWith('http') && !direct.includes('hakunaymatata') && !direct.includes('bcdnxw')) {
                media = { streamUrl: direct, resolution: 1080 };
                setValidCachedMovieBoxMedia(mediaCacheKey, media);
              }
            }
          }
        }
      } catch (fbErr) {
        console.error('Fallback lookup error in /api/moviebox/stream:', fbErr.message);
      }
    }

    // Auto-Healing: If stream failed to resolve by ID, search MovieBox by title from catalog
    if (!media || !media.streamUrl) {
      try {
        const content = getContentData();
        const catalogItem = (content.movies || []).find(m => String(m.subjectId) === String(cleanId) || String(m.id).includes(cleanId))
          || (content.series || []).find(s => String(s.subjectId) === String(cleanId) || String(s.id).includes(cleanId));
        if (catalogItem && catalogItem.title) {
          const rawT = catalogItem.title;
          const searchQ = rawT.replace(/\[.*?\]|\(.*?\)/g, '').replace(/\b(s\d+|season\s*\d+|part\s*\d+)\b/gi, '').trim();
          if (searchQ.length >= 3) {
            const searchItems = await movieboxService.search(searchQ);
            if (Array.isArray(searchItems) && searchItems.length > 0) {
              const isHindiItem = rawT.toLowerCase().includes('hindi');
              const bestMatch = searchItems.find(it => {
                const itHindi = (it.title || '').toLowerCase().includes('hindi') || !!it.isHindi;
                return isHindiItem ? itHindi : !itHindi;
              }) || (!isHindiItem ? searchItems[0] : null);

              if (bestMatch && (bestMatch.id || bestMatch.subjectId)) {
                const newSid = String(bestMatch.id || bestMatch.subjectId);
                const newDPath = bestMatch.detailPath || '';
                media = await movieboxService.resolveMedia(newSid, newDPath, seNum, epNum);
                if (!media || !media.streamUrl) media = await movieboxService.resolveMedia(newSid, newDPath, 0, epNum);
                // STRICT CHECK: For series episodes (epNum > 0), NEVER fall back to (0,0) which returns Episode 1!
                if ((!media || !media.streamUrl) && epNum === 0 && seNum === 0) {
                  media = await movieboxService.resolveMedia(newSid, newDPath, 0, 0);
                }
                if (media && media.streamUrl) {
                  setValidCachedMovieBoxMedia(mediaCacheKey, media);
                }
              }
            }
          }
        }
      } catch (healErr) {
        console.warn('Auto-heal lookup failed:', healErr.message);
      }
    }
    if (!media || !media.streamUrl) {
      return res.status(404).send('Stream not available for this episode yet');
    }
    const host = req.get('x-forwarded-host') || req.get('host') || 'fobstv.duckdns.org';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const baseUrl = `${proto}://${host}`;
    let chosenStream = media.streamUrl;
    let chosenRes = media.resolution || 480;
    let chosenSize = media.size || 0;
    if (Array.isArray(media.qualities) && media.qualities.length > 0) {
      const matchQ = selectResolutionMatch(media.qualities, requestedQ);
      if (matchQ && matchQ.url) {
        chosenStream = matchQ.url;
        chosenRes = matchQ.resolution || requestedQ || 480;
        chosenSize = matchQ.size || chosenSize;
      }
    }
    const proxiedStreamUrl = `/api/stream?url=${encodeURIComponent(chosenStream)}`;
    const fullProxiedStreamUrl = `${baseUrl}${proxiedStreamUrl}`;

    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Stream-Resolution', String(chosenRes));
    res.setHeader('Cache-Control', 'public, max-age=86400, no-transform');

    if (req.query.json === '1') {
      if (req.query.prewarm === '1' && chosenStream && chosenStream.startsWith('http')) {
        const cleanHash = crypto.createHash('md5').update(chosenStream.split('?')[0]).digest('hex');
        prewarmStreamFirstChunk(chosenStream);
        startFullVideoBackgroundDownload(cleanHash, chosenStream, {
          'Referer': 'https://movieboxapp.in/',
          'Origin': 'https://movieboxapp.in'
        });
      }
      return res.json({
        ok: true,
        streamUrl: fullProxiedStreamUrl,
        directCdnUrl: chosenStream,
        resolution: chosenRes,
        size: chosenSize,
        qualities: (media.qualities || []).map(q => ({
          resolution: q.resolution,
          url: `${baseUrl}/api/moviebox/stream?id=${encodeURIComponent(id)}&path=${encodeURIComponent(resolvedPath || '')}&se=${seNum}&ep=${epNum}&q=${q.resolution}`,
          proxyUrl: `${baseUrl}/api/stream?url=${encodeURIComponent(q.url)}&id=${encodeURIComponent(id)}&path=${encodeURIComponent(resolvedPath || '')}&se=${seNum}&ep=${epNum}&q=${q.resolution}`,
          directUrl: q.url,
          size: q.size
        }))
      });
    }
    // Direct Zero-Redirect Streaming: Stream chosen CDN URL immediately in the same connection!
    const mbContext = {
      id,
      detailPath: resolvedPath || '',
      se: seNum,
      ep: epNum,
      targetRes: chosenRes
    };
    return streamMediaDirect(req, res, chosenStream, mbContext);
  } catch (err) {
    console.error('MovieBox stream redirect error:', err.message);
    res.status(500).json({ error: 'Stream resolution failed', details: err.message, stack: err.stack });
  }
});

// API: Get Real Episode Sizes & Available Qualities for Batch Download Modal (Series & Movies)
const movieboxEpisodesInfoCache = new Map();

app.get('/api/moviebox/episodes-info', async (req, res) => {
  const { id, path: detailPath, se, type } = req.query;
  if (!id) return res.status(400).json({ ok: false, error: 'Missing id parameter' });
  const rawId = String(id).trim();
  const hdhubImdb = rawId.replace(/^hdhub-[s|m]-/i, '').toLowerCase();
  if (/^hdhub-[sm]-/i.test(rawId) || /^tt\d+$/i.test(hdhubImdb)) {
    try {
      const seNumH = parseInt(se || '0', 10) || 0;
      const isMovieH = type === 'movie' || /^hdhub-m-/i.test(rawId) || seNumH === 0;
      if (isMovieH) {
        const info = await hdhub4uService.getStreamInfo(hdhubImdb, 0, 0);
        if (info && info.qualities) {
          return res.json({
            ok: true,
            subjectId: hdhubImdb,
            isMovie: true,
            season: 0,
            episodes: [{ isMovie: true, episode: 1, durationSeconds: info.durationSeconds, qualities: info.qualities, audioTracks: info.audioTracks }]
          });
        }
      } else {
        const content = getContentData();
        const sObj = (content.series || []).find(s => String(s.id).includes(hdhubImdb) || String(s.imdbId || '').toLowerCase() === hdhubImdb);
        const targetSe = Math.max(1, seNumH);
        const sMatch = sObj?.seasons?.find(s => Number(s.seasonNumber || s.season) === targetSe) || sObj?.seasons?.[0];
        const epNums = Array.isArray(sMatch?.episodes) ? sMatch.episodes.map((e, idx) => e?.episode ?? e?.episodeNumber ?? e?.number ?? (idx + 1)).filter(Boolean) : [];
        const episodes = await hdhub4uService.getEpisodesInfo(hdhubImdb, targetSe, epNums, { isMovie: false });
        if (Array.isArray(episodes) && episodes.length > 0) {
          return res.json({ ok: true, subjectId: hdhubImdb, isMovie: false, season: targetSe, episodes });
        }
      }
      return res.status(404).json({ ok: false, error: 'HDHub4u episode info unavailable' });
    } catch (hErr) {
      return res.status(502).json({ ok: false, error: hErr.message });
    }
  }
  let cleanId = rawId.replace(/^mb-[s|m]-/, '');
  const seNum = parseInt(se || '1', 10);
  let resolvedPath = detailPath || getMovieBoxDetailPath(cleanId) || '';

  const cacheKey = `${cleanId}_se${seNum}_${type || 'auto'}`;
  const cached = movieboxEpisodesInfoCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < 2 * 60 * 60 * 1000)) {
    return res.json(cached.data);
  }

  try {
    const content = getContentData();
    const series = (content.series || []).find(s => String(s.subjectId) === cleanId || String(s.id).includes(cleanId) || (s.tmdbId && String(s.tmdbId) === cleanId));
    const movie = (content.movies || []).find(m => String(m.subjectId) === cleanId || String(m.id).includes(cleanId) || (m.tmdbId && String(m.tmdbId) === cleanId));
    if (movie && movie.subjectId) {
      cleanId = String(movie.subjectId);
      if (!resolvedPath && movie.detailPath) resolvedPath = movie.detailPath;
    } else if (series && series.subjectId) {
      cleanId = String(series.subjectId);
      if (!resolvedPath) resolvedPath = series.detailPath || series.movieBoxDetailPath || '';
    }
    const isMovie = type === 'movie' || (!series && (movie || seNum === 0 || String(id).startsWith('mb-m-')));

    const formatBytes = (bytes) => {
      const b = parseInt(bytes, 10);
      if (!b || isNaN(b) || b <= 0) return null;
      if (b >= 1024 * 1024 * 1024) return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      return (b / (1024 * 1024)).toFixed(1) + ' MB';
    };

    if (isMovie) {
      // Resolve single movie qualities and exact sizes
      try {
        const media = await movieboxService.resolveMedia(cleanId, resolvedPath, 0, 0);
        let qualities = [];
        if (media && Array.isArray(media.qualities) && media.qualities.length > 0) {
          qualities = media.qualities.map(q => ({
            resolution: parseInt(q.resolution, 10) || 720,
            sizeBytes: parseInt(q.size, 10) || 0,
            sizeText: formatBytes(q.size)
          }));
        } else if (media && media.streamUrl) {
          qualities = [{ resolution: parseInt(media.resolution, 10) || 720, sizeBytes: 0, sizeText: null }];
        }
        if (qualities.length === 0 && movie && Array.isArray(movie.servers) && movie.servers.length > 0) {
          qualities = movie.servers.map(s => ({
            resolution: parseInt(s.quality || '720', 10) || 720,
            sizeBytes: 0,
            sizeText: null
          }));
        }
        const result = {
          ok: true,
          subjectId: cleanId,
          isMovie: true,
          season: 0,
          episodes: [
            {
              episode: 1,
              isMovie: true,
              title: movie?.title || media?.title || 'Full Movie',
              qualities
            }
          ]
        };
        movieboxEpisodesInfoCache.set(cacheKey, { data: result, timestamp: Date.now() });
        return res.json(result);
      } catch (err) {
        let fallbackQualities = [];
        if (movie && Array.isArray(movie.servers)) {
          fallbackQualities = movie.servers.map(s => ({
            resolution: parseInt(s.quality || '720', 10) || 720,
            sizeBytes: 0,
            sizeText: null
          }));
        }
        const result = {
          ok: true,
          subjectId: cleanId,
          isMovie: true,
          season: 0,
          episodes: [
            {
              episode: 1,
              isMovie: true,
              title: movie?.title || 'Full Movie',
              qualities: fallbackQualities
            }
          ]
        };
        return res.json(result);
      }
    }

    // Series Handling
    const season = series?.seasons?.find(s => (s.seasonNumber || s.season) === seNum) || series?.seasons?.[0];
    const epCount = season?.episodes?.length || series?.totalEpisodes || 12;

    const estimateEpisodeQualities = (epNum, durationMins = 0) => {
      const resolutions = [1080, 720, 480, 360];
      return resolutions.map(r => {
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
        const sizeBytes = estMb * 1024 * 1024;
        const sizeText = estMb >= 1024 ? `${(estMb / 1024).toFixed(2)} GB` : `${estMb} MB`;
        return { resolution: r, sizeBytes, sizeText };
      });
    };

    const epsToFetch = Math.min(epCount, 40);
    const epPromises = [];

    for (let i = 1; i <= epsToFetch; i++) {
      const epNum = i;
      epPromises.push((async () => {
        let cleanIdForEp = cleanId;
        let resolvedPathForEp = resolvedPath;
        if (String(cleanId).includes('2587437118653956672')) {
          if (epNum > 2 || seNum > 1) {
            cleanIdForEp = '8350263472579564576';
            resolvedPathForEp = 'arcane-cSoWT6jiQW9';
          }
        }

        const epData = season?.episodes?.find(e => (e.episodeNumber || e.episode) === epNum);
        const epDuration = epData?.duration ? parseInt(epData.duration, 10) : 0;

        try {
          const media = await movieboxService.resolveMedia(cleanIdForEp, resolvedPathForEp, seNum, epNum);
          if (media && Array.isArray(media.qualities) && media.qualities.length > 0) {
            const hasRealSizes = media.qualities.some(q => q.size && parseInt(q.size, 10) > 0);
            if (hasRealSizes) {
              return {
                episode: epNum,
                qualities: media.qualities.map(q => ({
                  resolution: parseInt(q.resolution, 10) || 720,
                  sizeBytes: parseInt(q.size, 10) || 0,
                  sizeText: formatBytes(q.size) || estimateEpisodeQualities(epNum, epDuration).find(eq => eq.resolution === (parseInt(q.resolution, 10) || 720))?.sizeText
                }))
              };
            }
          }
        } catch (_) { }

        // Episode-specific dynamic quality with distinct sizes per episode
        return {
          episode: epNum,
          qualities: estimateEpisodeQualities(epNum, epDuration)
        };
      })());
    }

    const resolvedEps = await Promise.all(epPromises);

    // If epCount > epsToFetch (e.g. 50+ episodes series like Sen Çal Kapımı or Bigg Boss), populate remaining with unique dynamic sizes
    if (epCount > epsToFetch) {
      for (let i = epsToFetch + 1; i <= epCount; i++) {
        const epData = season?.episodes?.find(e => (e.episodeNumber || e.episode) === i);
        const epDuration = epData?.duration ? parseInt(epData.duration, 10) : 0;
        resolvedEps.push({
          episode: i,
          qualities: estimateEpisodeQualities(i, epDuration)
        });
      }
    }

    const result = {
      ok: true,
      subjectId: cleanId,
      isMovie: false,
      season: seNum,
      episodes: resolvedEps
    };
    movieboxEpisodesInfoCache.set(cacheKey, { data: result, timestamp: Date.now() });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: Live TV Channels by Country (bd, in, etc.)
app.get('/api/tv/channels', async (req, res) => {
  const country = req.query.country || 'bd';
  try {
    const channels = await liveTvService.getChannelsByCountry(country);
    res.json({ ok: true, country, channels });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// API: Get app update status
app.get('/api/app-update', (req, res) => {
  const data = getContentData();
  const defaultUpdate = {
    enabled: true,
    latestVersionCode: 29,
    latestVersionName: '3.3.5',
    minVersionCode: 29,
    forceUpdate: true,
    title: 'জরুরি আপডেট: FOBS TV v3.3.5 🚀',
    message: 'নতুন FOBS TV v3.3.5 রিলিজ হয়েছে! এতে থাকছে Ratings & Reviews, ১৪টি বাংলা ও ইংরেজি সাবটাইটেল ফন্ট (Bold/Regular), সুপার ফাস্ট ডাউনলোড, অফলাইন BSub/ESub ফিক্স ও সঠিক অডিও ট্র্যাক সুইচিং। অনুগ্রহ করে এখনই v3.3.5 ডাউনলোড করে আপডেট করে নিন!',
    releaseNotes: [],
    downloadUrl: 'https://fobstv.mediascopeit.tech/download/apk',
    fallbackUrl: 'https://fobstv.mediascopeit.tech/download',
    fileSize: '15.24 MB'
  };
  res.json(data.appUpdate || defaultUpdate);
});

// API: Configure app update info dynamically
app.post('/api/app-update', (req, res) => {
  try {
    const data = getContentData();
    data.appUpdate = {
      ...(data.appUpdate || {}),
      ...req.body
    };
    saveContentData(data);
    res.json({ success: true, appUpdate: data.appUpdate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Public Download Landing Page
app.get(['/download', '/download/'], (req, res) => {
  return res.sendFile(path.join(__dirname, 'public', 'download', 'index.html'));
});

// Direct APK Download route
app.get('/download/apk', (req, res) => {
  const candidates = [
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.5.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.4.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.3.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.2.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.1.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.3.0.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.2.5.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.2.3.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.2.2.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_latest.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.2.1.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_v3.2.0.apk'),
    path.join(__dirname, 'public', 'download', 'app-release.apk'),
    path.join(__dirname, 'public', 'download', 'fobs-tv-debug.apk'),
    path.join(__dirname, 'public', 'apk', 'fobs-tv-debug.apk'),
    path.join(__dirname, 'public', 'download', 'app-debug.apk')
  ];
  for (const apkPath of candidates) {
    if (fs.existsSync(apkPath)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="FOBS_TV_v3.3.5.apk"');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile(apkPath);
    }
  }
  const data = getContentData();
  const directApkUrl = (data.appUpdate && data.appUpdate.downloadUrl && !data.appUpdate.downloadUrl.includes('/download/apk'))
    ? data.appUpdate.downloadUrl
    : 'https://fobstv.duckdns.org/download';
  return res.redirect(directApkUrl);
});

// Direct Smart TV v3.3.5 APK Download route
app.get('/download/tv-apk', (req, res) => {
  const candidates = [
    path.join(__dirname, 'public', 'download', 'FOBS_TV_SmartTV_v3.3.5.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_SmartTV_v3.4.0.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_SmartTV_v3.3.4.apk'),
    path.join(__dirname, 'public', 'download', 'FOBS_TV_TV_and_Mobile.apk')
  ];
  for (const apkPath of candidates) {
    if (fs.existsSync(apkPath)) {
      const fileName = path.basename(apkPath);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile(apkPath);
    }
  }
  return res.redirect('/download');
});

// API: Add new content (Movie / Series / Live TV)
app.post('/api/content', (req, res) => {
  const { type, title, language, genre, poster, streamUrl, rating, year, seasonsCount, episodes } = req.body;
  if (!title || !streamUrl) {
    return res.status(400).json({ error: 'Title and Stream URL are required' });
  }

  const data = getContentData();
  const newId = `${type === 'series' ? 's' : type === 'liveTv' ? 'tv' : 'm'}-${Date.now()}`;

  const newItem = {
    id: newId,
    title,
    language: language || 'Hindi',
    genre: genre || 'Action',
    poster: poster || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=600&q=80',
    rating: rating || '7.5',
    year: year || '2025',
    streamUrl,
    tag: 'HD',
    audioTracks: ['Hindi dub', 'Original Audio'],
    addedAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };

  if (type === 'series') {
    newItem.seasonsCount = seasonsCount || 1;
    newItem.episodes = episodes && episodes.length > 0 ? episodes : [
      { number: '01', title: 'Episode 1', duration: '45m', streamUrl }
    ];
    data.series.unshift(newItem);
  } else if (type === 'liveTv') {
    newItem.badge = 'LIVE';
    newItem.category = genre || 'Sports';
    newItem.logo = newItem.poster;
    data.liveTv.unshift(newItem);
  } else {
    newItem.category = 'Trending Movies';
    data.movies.unshift(newItem);
  }

  saveContentData(data);
  res.json({ success: true, item: newItem });
});

/**
 * Resilient Stream Pipe:
 * Keeps client response connection alive and automatically resumes upstream
 * streaming from the exact byte offset if upstream CDN drops connection or encounters socket timeout.
 * Also handles TCP backpressure correctly so upstream CDN never sees an idle connection.
 * Re-authenticates MovieBox CDN tokens if 403 occurs.
 */
function pipeResilientStream(req, res, initialResponse, fetchUrl, requestHeaders, mbContext, start, end, totalLen, cleanUrlHash = null, contentType = 'video/mp4') {
  let currentResponse = initialResponse;
  let bytesTransferred = 0;
  const initialStart = typeof start === 'number' && !isNaN(start) ? start : 0;
  const hasEnd = typeof end === 'number' && !isNaN(end);
  const expectedBytes = hasEnd ? (end - initialStart + 1) : (typeof totalLen === 'number' && !isNaN(totalLen) ? (totalLen - initialStart) : 0);
  let activeUrl = fetchUrl;
  let isClientClosed = false;
  let retryCount = 0;
  const maxRetries = 20;

  try { if (typeof res.setMaxListeners === 'function') res.setMaxListeners(32); } catch (_) {}

  // In-memory Fast-Start RAM cache accumulator (first 2MB for instant moov atom delivery)
  const isCapturingFirstChunk = (initialStart === 0 && cleanUrlHash && !streamFirstChunkCache.has(cleanUrlHash));
  const firstChunkChunks = [];
  let firstChunkBytes = 0;
  const MAX_FIRST_CHUNK = 4 * 1024 * 1024; // 4MB instant RAM delivery

  function saveFirstChunk() {
    if (!isCapturingFirstChunk || firstChunkChunks.length === 0 || streamFirstChunkCache.has(cleanUrlHash)) return;
    try {
      const combined = Buffer.concat(firstChunkChunks);
      saveFirstChunkToCache(cleanUrlHash, combined, contentType || 'video/mp4', totalLen);
    } catch (_) { }
  }

  const cleanupListeners = () => {
    try { req.off ? req.off('close', onClientClose) : req.removeListener('close', onClientClose); } catch (_) {}
    try { res.off ? res.off('close', onClientClose) : res.removeListener('close', onClientClose); } catch (_) {}
    try { req.off ? req.off('error', onClientClose) : req.removeListener('error', onClientClose); } catch (_) {}
    try { res.off ? res.off('error', onClientClose) : res.removeListener('error', onClientClose); } catch (_) {}
  };

  const onClientClose = () => {
    isClientClosed = true;
    saveFirstChunk();
    cleanupListeners();
    try {
      if (currentResponse && currentResponse.data) {
        try { currentResponse.data.unpipe(res); } catch (_) {}
        try { currentResponse.data.removeAllListeners(); } catch (_) {}
        if (typeof currentResponse.data.destroy === 'function') currentResponse.data.destroy();
      }
      if (currentResponse && currentResponse.socket && typeof currentResponse.socket.destroy === 'function') {
        currentResponse.socket.destroy();
      }
    } catch (_) { }
  };

  req.on('aborted', onClientClose);
  res.on('close', () => { if (!res.writableEnded) onClientClose(); });
  req.on('error', onClientClose);
  res.on('error', onClientClose);

  function detachUpstream(upstream) {
    if (!upstream) return;
    try { upstream.unpipe(res); } catch (_) {}
    try { upstream.removeAllListeners('data'); } catch (_) {}
    try { upstream.removeAllListeners('error'); } catch (_) {}
    try { upstream.removeAllListeners('end'); } catch (_) {}
    try { if (typeof upstream.destroy === 'function') upstream.destroy(); } catch (_) {}
  }

  function attachStream(resp) {
    currentResponse = resp;
    const upstream = resp.data;
    let settled = false;

    upstream.on('data', (chunk) => {
      bytesTransferred += chunk.length;
      if (isCapturingFirstChunk && firstChunkBytes < MAX_FIRST_CHUNK) {
        firstChunkChunks.push(chunk);
        firstChunkBytes += chunk.length;
        if (firstChunkBytes >= MAX_FIRST_CHUNK) {
          saveFirstChunk();
        }
      }
    });

    upstream.on('error', (err) => {
      if (settled) return;
      settled = true;
      console.warn(`[ResilientStream] Upstream socket error after ${bytesTransferred} bytes: ${err.message}`);
      saveFirstChunk();
      detachUpstream(upstream);
      if (!isClientClosed && !res.writableEnded && !res.destroyed) {
        attemptResume();
      }
    });

    upstream.on('end', () => {
      if (settled) return;
      settled = true;
      saveFirstChunk();
      detachUpstream(upstream);
      const reachedEnd = expectedBytes > 0 && bytesTransferred >= expectedBytes;
      if (!reachedEnd && !isClientClosed && !res.writableEnded && !res.destroyed) {
        console.log(`[ResilientStream] Upstream closed early (${bytesTransferred}/${expectedBytes || 'unknown'}). Auto-resuming seamlessly...`);
        attemptResume();
      } else {
        cleanupListeners();
        if (!res.writableEnded) {
          res.end();
        }
      }
    });

    upstream.pipe(res, { end: false });
  }

  async function attemptResume() {
    if (isClientClosed || res.writableEnded || res.destroyed) return;
    if (retryCount >= maxRetries) {
      console.warn(`[ResilientStream] Max auto-resume retries (${maxRetries}) reached.`);
      if (!res.writableEnded) res.end();
      return;
    }
    retryCount++;

    const resumeByte = initialStart + bytesTransferred;
    const resumeRange = hasEnd ? `bytes=${resumeByte}-${end}` : `bytes=${resumeByte}-`;
    console.log(`[ResilientStream] Resuming stream at ${resumeRange} (retry ${retryCount}/${maxRetries})...`);

    // Brief pause before retry to let CDN settle
    await new Promise(r => setTimeout(r, 300));
    if (isClientClosed || res.writableEnded || res.destroyed) return;

    try {
      let resp = await axios({
        method: 'GET',
        url: activeUrl,
        headers: {
          ...requestHeaders,
          Range: resumeRange
        },
        httpsAgent: streamHttpsAgent,
        responseType: 'stream',
        timeout: 30000,
        validateStatus: (s) => (s >= 200 && s < 400) || s === 403 || s === 416
      });

      // Handle token expiration on upstream CDN
      if (resp.status === 403 && mbContext && mbContext.id) {
        console.log(`[ResilientStream] Upstream 403 token expired. Refreshing token via movieboxService...`);
        try {
          const refreshed = await movieboxService.resolveMedia(
            mbContext.id,
            mbContext.detailPath,
            mbContext.se,
            mbContext.ep,
            { forceRefresh: true }
          );
          if (refreshed && refreshed.streamUrl) {
            activeUrl = refreshed.streamUrl;
            if (mbContext && mbContext.targetRes && Array.isArray(refreshed.qualities) && refreshed.qualities.length > 0) {
              const qMatch = selectResolutionMatch(refreshed.qualities, mbContext.targetRes);
              if (qMatch?.url) activeUrl = qMatch.url;
            }
            resp = await axios({
              method: 'GET',
              url: activeUrl,
              headers: {
                ...requestHeaders,
                Range: resumeRange
              },
              httpsAgent: streamHttpsAgent,
              responseType: 'stream',
              timeout: 30000,
              validateStatus: (s) => (s >= 200 && s < 400) || s === 416
            });
          }
        } catch (rfErr) {
          console.warn(`[ResilientStream] Token refresh failed:`, rfErr.message);
        }
      }

      if (resp.status === 416) {
        if (!res.writableEnded) res.end();
        return;
      }

      if (resp.status >= 200 && resp.status < 400) {
        retryCount = 0; // Reset counter on successful stream resumption
        attachStream(resp);
      } else {
        throw new Error(`Upstream status ${resp.status}`);
      }
    } catch (e) {
      console.warn(`[ResilientStream] Resume failed: ${e.message}`);
      if (retryCount < maxRetries && !isClientClosed && !res.writableEnded && !res.destroyed) {
        // Exponential backoff: 500ms, 1s, 2s... max 5s
        const backoff = Math.min(500 * Math.pow(1.5, retryCount - 1), 5000);
        setTimeout(attemptResume, backoff);
      } else {
        if (!res.writableEnded) res.end();
      }
    }
  }

  attachStream(initialResponse);
}

// Direct Stream Pipeline: Handles Range, MovieBox CDNs, Google Drive, V-Cloud with zero-delay continuous streaming
async function streamMediaDirect(req, res, inputTargetUrl, mbContext = null) {
  req.setTimeout(3600000);
  res.setTimeout(3600000);
  if (req.socket) {
    try { req.socket.setTimeout(3600000); } catch (e) { }
    try { req.socket.setNoDelay(true); } catch (e) { }
    try { req.socket.setKeepAlive(true, 10000); } catch (e) { }
  }
  if (res.socket) {
    try { res.socket.setTimeout(3600000); } catch (e) { }
    try { res.socket.setNoDelay(true); } catch (e) { }
    try { res.socket.setKeepAlive(true, 10000); } catch (e) { }
  }

  let targetUrl = inputTargetUrl || req.query.url;
  const allowedOrigin = getAllowedCorsOrigin(req);
  const standardStreamCorsHeaders = {
    ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin, 'Vary': 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, X-Requested-With, Origin, Authorization',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, Content-Type, X-Stream-Resolution',
    'Content-Disposition': 'inline',
    'Cache-Control': 'public, max-age=86400, no-transform',
    'X-Accel-Buffering': 'no'
  };

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, X-Requested-With, Origin, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Type, X-Stream-Resolution');
  res.setHeader('X-Accel-Buffering', 'no');
  if (mbContext && mbContext.targetRes) {
    res.setHeader('X-Stream-Resolution', String(mbContext.targetRes));
  }
  res.setHeader('Cache-Control', 'public, max-age=86400, no-transform');

  if (req.socket && typeof req.socket.setNoDelay === 'function') {
    try { req.socket.setNoDelay(true); } catch (e) { }
  }
  if (res.socket && typeof res.socket.setNoDelay === 'function') {
    try { res.socket.setNoDelay(true); } catch (e) { }
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!targetUrl || targetUrl === 'undefined' || targetUrl === 'null') {
    return res.status(400).send('Missing video URL parameter');
  }

  // Prevent double-proxy loops: unwrap any nested /api/stream?url=
  while (typeof targetUrl === 'string' && targetUrl.includes('/api/stream?url=')) {
    try {
      const urlObj = new URL(targetUrl, 'https://fobstv.duckdns.org');
      const inner = urlObj.searchParams.get('url');
      if (inner && inner !== targetUrl) {
        targetUrl = decodeURIComponent(inner);
      } else {
        break;
      }
    } catch (e) {
      break;
    }
  }

  // Direct resolve if targetUrl is /api/moviebox/stream to avoid double proxying
  if (typeof targetUrl === 'string' && targetUrl.includes('/api/moviebox/stream')) {
    try {
      const urlObj = new URL(targetUrl, 'https://fobstv.duckdns.org');
      const mbId = urlObj.searchParams.get('id');
      const mbPath = urlObj.searchParams.get('path') || getMovieBoxDetailPath(mbId) || '';
      const mbSe = parseInt(urlObj.searchParams.get('se') || '1', 10);
      const mbEp = parseInt(urlObj.searchParams.get('ep') || '1', 10);
      const mbQ = parseInt(urlObj.searchParams.get('q') || urlObj.searchParams.get('quality') || '0', 10);
      if (mbId) {
        let media = await movieboxService.resolveMedia(mbId, mbPath, mbSe, mbEp);
        if (!media || !media.streamUrl) media = await movieboxService.resolveMedia(mbId, mbPath, 0, mbEp);
        // STRICT CHECK: For series episodes (mbEp > 0), NEVER fall back to (0,0) which returns Episode 1!
        if ((!media || !media.streamUrl) && mbEp === 0 && mbSe === 0) {
          media = await movieboxService.resolveMedia(mbId, mbPath, 0, 0);
        }
        if (media && media.streamUrl) {
          if (mbQ > 0 && Array.isArray(media.qualities) && media.qualities.length > 0) {
            const matchedQ = selectResolutionMatch(media.qualities, mbQ);
            targetUrl = matchedQ?.url || media.streamUrl;
          } else {
            const nonBtQ = (media.qualities || []).filter(q => !q.url.includes('/bt/'));
            const poolQ = nonBtQ.length > 0 ? nonBtQ : (media.qualities || []);
            const bestQ = selectResolutionMatch(poolQ, 0);
            targetUrl = bestQ?.url || media.streamUrl;
          }
        }
      }
    } catch (e) {
      console.warn('MovieBox unwrap inside /api/stream error:', e.message);
    }
  }

  // Fast-path: if inputTargetUrl is already a resolved CDN stream, use directly
  let resolvedUrl = (inputTargetUrl && inputTargetUrl.startsWith('http') && !inputTargetUrl.includes('/api/'))
    ? inputTargetUrl
    : await resolveStreamUrl(targetUrl);

  if (!resolvedUrl) {
    return res.status(404).send('Failed to resolve stream URL');
  }

  const range = req.headers.range;
  const isHead = req.method === 'HEAD';
  const audioIndex = parseInt(req.query.audio, 10) || 0;
  const seekTime = req.query.t ? parseFloat(req.query.t) : 0;

  // Live FFmpeg Remuxer: Handles seek to timestamp t, fixes EAC3, and remuxes to fragmented MP4
  const isKoyebOrTelegram = (
    targetUrl.includes('koyeb.app') ||
    targetUrl.includes('filetolink') ||
    targetUrl.includes('royalfiletolink')
  );

  const isDirectFastCdn = (
    isKoyebOrTelegram ||
    targetUrl.includes('/api/moviebox/stream') ||
    targetUrl.includes('hakunaymatata') ||
    targetUrl.includes('bcdnxw') ||
    targetUrl.includes('haildrop') ||
    targetUrl.includes('fogtwist') ||
    targetUrl.includes('sunburst') ||
    targetUrl.includes('stormshade') ||
    targetUrl.includes('kmdl.eu.org') ||
    resolvedUrl.includes('hakunaymatata') ||
    resolvedUrl.includes('bcdnxw') ||
    resolvedUrl.includes('haildrop') ||
    resolvedUrl.includes('fogtwist') ||
    resolvedUrl.includes('sunburst') ||
    resolvedUrl.includes('stormshade')
  );

  // Fast CDNs support native HTTP byte-range streaming without FFmpeg
  const isMkvOrEac3 = !isDirectFastCdn && (
    targetUrl.includes('vcloud.you') ||
    targetUrl.includes('fast-dl') ||
    targetUrl.includes('.mkv') ||
    targetUrl.includes('.m3u8') ||
    targetUrl.includes('hindidrama.net') ||
    targetUrl.includes('luluvido') ||
    targetUrl.includes('upbolt') ||
    targetUrl.includes('it2k1jyiil2q') ||
    ((targetUrl.includes('.mkv') || targetUrl.includes('matroska')) && req.query.audio !== undefined && parseInt(req.query.audio, 10) > 0)
  );

  if (isMkvOrEac3 && ffmpegPath) {
    res.writeHead(200, {
      ...standardStreamCorsHeaders,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'none'
    });

    if (isHead) return res.end();

    let refererHeader = 'Referer: https://luluvido.com/\r\n';
    if (resolvedUrl.includes('upbolt.to') || targetUrl.includes('upbolt') || targetUrl.includes('it2k1jyiil2q')) {
      refererHeader = 'Referer: https://upbolt.to/\r\n';
    } else if (resolvedUrl.includes('vkuser.net') || targetUrl.includes('ok.ru')) {
      refererHeader = 'Referer: https://ok.ru/\r\n';
    } else if (resolvedUrl.includes('vkpluscdn') || resolvedUrl.includes('vkcdn') || targetUrl.includes('pkembed') || targetUrl.includes('pkspeed')) {
      refererHeader = 'Referer: https://pkembed.site/\r\n';
    } else if (resolvedUrl.includes('kisscloud.online') || targetUrl.includes('kisscloud')) {
      refererHeader = 'Referer: https://kisscloud.online/\r\n';
    } else if (resolvedUrl.includes('krico443jez.com') || targetUrl.includes('irada438esc.com') || targetUrl.includes('hdfriday')) {
      refererHeader = 'Referer: https://irada438esc.com/\r\n';
    } else if (
      resolvedUrl.includes('hakunaymatata') ||
      resolvedUrl.includes('bcdnxw') ||
      resolvedUrl.includes('haildrop') ||
      resolvedUrl.includes('fogtwist') ||
      resolvedUrl.includes('sunburst') ||
      resolvedUrl.includes('stormshade') ||
      targetUrl.includes('moviebox')
    ) {
      refererHeader = 'Referer: https://movieboxapp.in/\r\n';
    }

    const ffmpegArgs = [
      '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      '-headers', refererHeader,
      '-probesize', '524288',
      '-analyzeduration', '500000',
    ];

    if (seekTime > 0) {
      ffmpegArgs.push('-ss', String(seekTime));
    }

    ffmpegArgs.push(
      '-i', resolvedUrl,
      '-map', '0:v:0',
      '-map', `0:a:${audioIndex}?`,
      '-c:v', 'copy'
    );

    // Fast copy audio without re-encoding for Telegram file-to-link MP4s or direct CDNs
    if (isKoyebOrTelegram || isDirectFastCdn) {
      ffmpegArgs.push('-c:a', 'copy');
    } else {
      ffmpegArgs.push('-c:a', 'aac', '-ac', '2', '-b:a', '128k');
    }

    ffmpegArgs.push(
      '-avoid_negative_ts', 'make_zero',
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    );

    const ff = spawn(ffmpegPath, ffmpegArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
    ff.stdout.pipe(res);

    req.on('close', () => {
      try { ff.kill(); } catch (e) { }
    });

    ff.on('error', (err) => {
      console.error('FFmpeg streaming error:', err.message);
    });

    return;
  }

  // Fast path: serve from continuous VPS NVMe/RAM full-video cache (works for both partial & complete downloads!)
  const cleanUrlHash = crypto.createHash('md5').update((resolvedUrl || targetUrl).split('?')[0]).digest('hex');
  const fullBinPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_full.bin`);
  const fullMetaPath = path.join(STREAM_CACHE_DIR, `${cleanUrlHash}_full.json`);

  let cachedMeta = null;
  if (fs.existsSync(fullMetaPath)) {
    try {
      cachedMeta = JSON.parse(fs.readFileSync(fullMetaPath, 'utf-8'));
    } catch (e) { }
  }

  if (cachedMeta && cachedMeta.totalLength > 0 && fs.existsSync(fullBinPath)) {
    try {
      const stat = fs.statSync(fullBinPath);
      const totalLength = cachedMeta.totalLength;
      const contentType = cachedMeta.contentType || 'video/mp4';

      if (isHead) {
        res.writeHead(200, {
          ...standardStreamCorsHeaders,
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(totalLength)
        });
        return res.end();
      }

      const parts = range ? range.replace(/bytes=/, '').split('-') : ['0', ''];
      const reqStart = parseInt(parts[0], 10) || 0;
      const hasEnd = Boolean(parts[1] && parts[1].trim().length > 0);
      const reqEnd = hasEnd ? parseInt(parts[1], 10) : (totalLength - 1);

      // Serve directly from VPS RAM/SSD if:
      // 1) file is complete, OR
      // 2) requested explicit range is already downloaded, OR
      // 3) open-ended request has at least 256 KB buffered ahead on disk
      const isComplete = cachedMeta.done && stat.size >= totalLength;
      const hasExplicitRange = hasEnd && reqEnd < stat.size;
      const hasBufferedAhead = !hasEnd && reqStart < stat.size && (stat.size - reqStart >= 262144);

      if (reqStart < stat.size && (isComplete || hasExplicitRange || hasBufferedAhead)) {
        const serveEnd = Math.min(reqEnd, stat.size - 1);
        const chunkLength = serveEnd - reqStart + 1;

        res.writeHead(206, {
          ...standardStreamCorsHeaders,
          'Content-Range': `bytes ${reqStart}-${serveEnd}/${totalLength}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkLength),
          'Content-Type': contentType
        });

        const fileStream = fs.createReadStream(fullBinPath, { start: reqStart, end: serveEnd });
        fileStream.pipe(res);
        req.on('close', () => fileStream.destroy());
        return;
      }
    } catch (err) {
      console.warn('Full cache read error, falling back to network:', err.message);
    }
  }

  const requestHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': '*/*'
  };

  if (resolvedUrl.includes('vkuser.net') || (targetUrl && targetUrl.includes('ok.ru'))) {
    requestHeaders['Referer'] = 'https://ok.ru/';
  } else if (resolvedUrl.includes('vkpluscdn') || resolvedUrl.includes('vkcdn') || (targetUrl && (targetUrl.includes('pkembed') || targetUrl.includes('pkspeed')))) {
    requestHeaders['Referer'] = 'https://pkembed.site/';
  } else if (resolvedUrl.includes('kisscloud.online') || (targetUrl && targetUrl.includes('kisscloud'))) {
    requestHeaders['Referer'] = 'https://kisscloud.online/';
  } else if (resolvedUrl.includes('krico443jez.com') || (targetUrl && (targetUrl.includes('irada438esc.com') || targetUrl.includes('hdfriday')))) {
    requestHeaders['Referer'] = 'https://irada438esc.com/';
  } else if (
    resolvedUrl.includes('hakunaymatata') ||
    resolvedUrl.includes('bcdnxw') ||
    resolvedUrl.includes('haildrop') ||
    resolvedUrl.includes('fogtwist') ||
    resolvedUrl.includes('sunburst') ||
    resolvedUrl.includes('stormshade') ||
    (targetUrl && targetUrl.includes('moviebox'))
  ) {
    requestHeaders['Referer'] = 'https://movieboxapp.in/';
    requestHeaders['Origin'] = 'https://movieboxapp.in';
  }

  // Bounded Chunk Range Streaming (16 MB):
  // Eliminates TCP ZeroWindow backpressure and prevents cloud CDNs from abruptly dropping idle sockets!
  const CHUNK_SIZE = 16 * 1024 * 1024; // 16 MB chunk (~40-80s of buffered video)
  let start = 0;
  let requestedEnd = null;
  let isExplicitEnd = false;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    start = parseInt(parts[0], 10) || 0;
    if (parts[1] && parts[1].trim().length > 0) {
      requestedEnd = parseInt(parts[1], 10);
      isExplicitEnd = true;
    }
  }

  // Fast-Start RAM Delivery: Instantly serve initial metadata/moov probes and open-ended starts (< 4MB) from RAM/disk in < 0.1ms
  if (start === 0) {
    const cachedChunk = getFirstChunkFromCache(cleanUrlHash);
    if (cachedChunk) {
      if (isHead) {
        res.writeHead(200, {
          ...standardStreamCorsHeaders,
          'Content-Type': cachedChunk.contentType || 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Length': cachedChunk.totalLength ? String(cachedChunk.totalLength) : ''
        });
        return res.end();
      }
      if (isExplicitEnd && requestedEnd !== null && requestedEnd < cachedChunk.buffer.length) {
        const slice = cachedChunk.buffer.subarray(start, requestedEnd + 1);
        res.writeHead(206, {
          ...standardStreamCorsHeaders,
          'Content-Type': cachedChunk.contentType || 'video/mp4',
          'Content-Range': `bytes ${start}-${requestedEnd}/${cachedChunk.totalLength || '*'}`,
          'Content-Length': slice.length,
          'Accept-Ranges': 'bytes'
        });
        return res.end(slice);
      }
      // Instant Fast-Start for open-ended requests (Range: bytes=0-) or full video playback:
      // Instantly write HTTP 206 and the first 2MB to the client socket in < 0.1ms while streaming the remainder upstream!
      if (cachedChunk.totalLength && cachedChunk.buffer && cachedChunk.buffer.length > 0) {
        const serveEnd = (isExplicitEnd && requestedEnd !== null) ? requestedEnd : (cachedChunk.totalLength - 1);
        const chunkTotal = cachedChunk.totalLength;
        const initialChunkLen = Math.min(cachedChunk.buffer.length, serveEnd + 1);

        res.writeHead(206, {
          ...standardStreamCorsHeaders,
          'Content-Type': cachedChunk.contentType || 'video/mp4',
          'Content-Range': `bytes 0-${serveEnd}/${chunkTotal}`,
          'Content-Length': String(serveEnd + 1),
          'Accept-Ranges': 'bytes'
        });
        if (typeof res.flushHeaders === 'function') res.flushHeaders();

        // Write first 2MB instantly from memory in < 0.001ms
        res.write(cachedChunk.buffer.subarray(0, initialChunkLen));

        if (initialChunkLen >= (serveEnd + 1)) {
          return res.end();
        }

        // Seamlessly continue streaming from upstream starting at byte offset initialChunkLen!
        start = initialChunkLen;
      }
    }
  }

  let upstreamRange = 'bytes=0-';
  if (isHead) {
    upstreamRange = 'bytes=0-0';
  } else if (isExplicitEnd && requestedEnd !== null) {
    upstreamRange = `bytes=${start}-${requestedEnd}`;
  } else {
    // Open-ended request (bytes=start-): pass full open-ended range to upstream CDN
    // Eliminates video freezing, buffer stalls, and truncated 16MB file cuts!
    upstreamRange = `bytes=${start}-`;
  }

  requestHeaders['Range'] = upstreamRange;

  let streamFetchUrl = resolvedUrl;

  // Trigger continuous full-video background download to VPS NVMe/RAM cache
  if (!isHead && streamFetchUrl && streamFetchUrl.startsWith('http')) {
    startFullVideoBackgroundDownload(cleanUrlHash, streamFetchUrl, requestHeaders);
  }

  // Proactive Token Expiration Check: If MovieBox CDN token is expired or expiring in < 15 mins, renew IMMEDIATELY before requesting!
  if (isMovieBoxUrlExpired(streamFetchUrl)) {
    const isMb = (
      (mbContext && mbContext.id) ||
      (targetUrl && targetUrl.includes('/api/moviebox/stream')) ||
      (targetUrl && targetUrl.includes('movieboxapp.in')) ||
      streamFetchUrl.includes('hakunaymatata') ||
      streamFetchUrl.includes('bcdnxw') ||
      streamFetchUrl.includes('haildrop') ||
      streamFetchUrl.includes('fogtwist') ||
      streamFetchUrl.includes('sunburst') ||
      streamFetchUrl.includes('stormshade')
    );
    if (isMb && mbContext && mbContext.id) {
      console.log(`[StreamMediaDirect] Token expired or expiring in stream URL. Proactively refreshing before request...`);
      const cacheKey = `${mbContext.id}_s${mbContext.se}_e${mbContext.ep}`;
      movieboxStreamCache.delete(cacheKey);
      try {
        const freshMedia = await movieboxService.resolveMedia(
          mbContext.id,
          mbContext.detailPath || '',
          mbContext.se,
          mbContext.ep,
          { forceRefresh: true }
        );
        if (freshMedia && freshMedia.streamUrl) {
          streamFetchUrl = freshMedia.streamUrl;
          if (mbContext.targetRes && Array.isArray(freshMedia.qualities) && freshMedia.qualities.length > 0) {
            const qMatch = selectResolutionMatch(freshMedia.qualities, mbContext.targetRes);
            if (qMatch?.url) streamFetchUrl = qMatch.url;
          }
          setValidCachedMovieBoxMedia(cacheKey, freshMedia);
        }
      } catch (prErr) {
        console.warn(`[StreamMediaDirect] Proactive token refresh failed:`, prErr.message);
      }
    }
  }

  let response;
  try {
    try {
      const connectAc = new AbortController();
      const connectTimer = setTimeout(() => connectAc.abort(), 7000);
      try {
        response = await axios({
          method: 'GET',
          url: streamFetchUrl,
          headers: requestHeaders,
          httpsAgent: streamHttpsAgent,
          responseType: 'stream',
          signal: connectAc.signal,
          maxRedirects: 5,
          timeout: 0,
          validateStatus: (status) => (status >= 200 && status < 400) || status === 416
        });
      } finally {
        clearTimeout(connectTimer);
      }
    } catch (initialErr) {
      const isTimeout = initialErr.code === 'ECONNABORTED' || initialErr.code === 'ERR_CANCELED' || initialErr.code === 'ETIMEDOUT' || /timeout|aborted|canceled/i.test(initialErr.message || '');
      const isMb = (
        (mbContext && mbContext.id) ||
        targetUrl.includes('/api/moviebox/stream') ||
        targetUrl.includes('movieboxapp.in') ||
        streamFetchUrl.includes('hakunaymatata') ||
        streamFetchUrl.includes('bcdnxw') ||
        streamFetchUrl.includes('haildrop') ||
        streamFetchUrl.includes('fogtwist') ||
        streamFetchUrl.includes('sunburst') ||
        streamFetchUrl.includes('stormshade')
      );
      if (isTimeout && !isMb && streamFetchUrl && streamFetchUrl.startsWith('http') && !res.headersSent) {
        console.warn(`[StreamMediaDirect] Upstream connect timeout (${initialErr.message}), redirecting client directly: ${streamFetchUrl.slice(0, 80)}`);
        return res.redirect(302, streamFetchUrl);
      }
      if (isMb) {
        console.warn(`MovieBox stream fetch failed (${initialErr.message}). Invalidating cache and retrying with fresh token...`);
        requestHeaders['Referer'] = 'https://movieboxapp.in/';
        requestHeaders['Origin'] = 'https://movieboxapp.in';

        let freshUrl = null;
        if (mbContext && mbContext.id) {
          movieboxService.invalidateCache(mbContext.id);
          const cacheKey = `${mbContext.id}_s${mbContext.se}_e${mbContext.ep}`;
          movieboxStreamCache.delete(cacheKey);
          try {
            const freshMedia = await movieboxService.resolveMedia(
              mbContext.id,
              mbContext.detailPath || '',
              mbContext.se,
              mbContext.ep,
              { forceRefresh: true }
            );
            if (freshMedia && freshMedia.streamUrl) {
              freshUrl = freshMedia.streamUrl;
              if (mbContext.targetRes && Array.isArray(freshMedia.qualities) && freshMedia.qualities.length > 0) {
                const qMatch = selectResolutionMatch(freshMedia.qualities, mbContext.targetRes);
                if (qMatch?.url) freshUrl = qMatch.url;
              }
              setValidCachedMovieBoxMedia(cacheKey, freshMedia);
            }
          } catch (rErr) {
            console.error('Failed to auto-refresh expired MovieBox token:', rErr.message);
          }
        }

        if (!freshUrl) {
          movieboxService.invalidateCache();
          streamUrlCache.delete(targetUrl);

          // Reverse-lookup expired CDN URL from catalog content.json to find its parent subjectId and season/episode
          try {
            const content = getContentData();
            const targetHash = (targetUrl.match(/([a-f0-9]{24,40}\.mp4)/i) || [])[1] || '';
            const matchesUrl = (u) => {
              if (!u) return false;
              if (u === targetUrl) return true;
              if (targetHash && u.includes(targetHash)) return true;
              const uClean = u.split('?')[0];
              const tClean = targetUrl.split('?')[0];
              return uClean && tClean && (uClean === tClean || uClean.endsWith(tClean) || tClean.endsWith(uClean));
            };

            // 1. Check movies
            for (const m of (content.movies || [])) {
              if (matchesUrl(m.streamUrl) || matchesUrl(m.directStreamUrl) || (m.servers && m.servers.some(s => matchesUrl(s.url)))) {
                const cleanId = String(m.subjectId || m.id).replace(/^mb-[s|m]-/, '');
                let mRes = await movieboxService.resolveMedia(cleanId, m.detailPath || '', 0, 0, { forceRefresh: true });
                if (!mRes && m.title) {
                  const sResults = await movieboxService.search(m.title.replace(/\[.*?\]|\(.*?\)/g, '').trim());
                  if (sResults && sResults[0]) {
                    mRes = await movieboxService.resolveMedia(sResults[0].id || sResults[0].subjectId, sResults[0].detailPath, 0, 0, { forceRefresh: true });
                  }
                }
                if (mRes && mRes.streamUrl) {
                  freshUrl = mRes.streamUrl;
                  if (mbContext?.targetRes && Array.isArray(mRes.qualities)) {
                    const qM = selectResolutionMatch(mRes.qualities, mbContext.targetRes);
                    if (qM?.url) freshUrl = qM.url;
                  }
                  m.directStreamUrl = freshUrl;
                  break;
                }
              }
            }
            // 2. Check series
            if (!freshUrl) {
              for (const s of (content.series || [])) {
                for (const se of (s.seasons || [])) {
                  for (const ep of (se.episodes || [])) {
                    if (matchesUrl(ep.streamUrl) || matchesUrl(ep.directStreamUrl) || (ep.servers && ep.servers.some(srv => matchesUrl(srv.url)))) {
                      const cleanId = String(s.subjectId || s.id).replace(/^mb-[s|m]-/, '');
                      const seNum = se.seasonNumber || se.season || 1;
                      const epNum = ep.episodeNumber || ep.episode || 1;
                      let sRes = await movieboxService.resolveMedia(cleanId, s.detailPath || s.movieBoxDetailPath || '', seNum, epNum, { forceRefresh: true });
                      if (!sRes && s.title) {
                        const sResults = await movieboxService.search(s.title.replace(/\[.*?\]|\(.*?\)/g, '').trim());
                        if (sResults && sResults[0]) {
                          sRes = await movieboxService.resolveMedia(sResults[0].id || sResults[0].subjectId, sResults[0].detailPath, seNum, epNum, { forceRefresh: true });
                        }
                      }
                      if (sRes && sRes.streamUrl) {
                        freshUrl = sRes.streamUrl;
                        if (mbContext?.targetRes && Array.isArray(sRes.qualities)) {
                          const qM = selectResolutionMatch(sRes.qualities, mbContext.targetRes);
                          if (qM?.url) freshUrl = qM.url;
                        }
                        ep.directStreamUrl = freshUrl;
                        break;
                      }
                    }
                  }
                  if (freshUrl) break;
                }
                if (freshUrl) break;
              }
            }
          } catch (rlErr) {
            console.error('Catalog reverse-lookup auto-refresh error:', rlErr.message);
          }

          if (!freshUrl) {
            freshUrl = await resolveStreamUrl(targetUrl);
          }
        }

        if (freshUrl && freshUrl !== streamFetchUrl) {
          streamFetchUrl = freshUrl;
          response = await axios({
            method: 'GET',
            url: streamFetchUrl,
            headers: requestHeaders,
            httpsAgent: streamHttpsAgent,
            responseType: 'stream',
            maxRedirects: 5,
            timeout: 0, // No arbitrary stream abort timeout for smooth continuous streaming and download
            validateStatus: (status) => (status >= 200 && status < 400) || status === 416
          });
        } else {
          throw initialErr;
        }
      } else {
        throw initialErr;
      }
    }

    let contentType = response.headers['content-type'];
    if (!contentType || contentType === 'application/octet-stream') {
      contentType = (targetUrl && (targetUrl.includes('.mkv') || targetUrl.includes('matroska'))) ? 'video/x-matroska' : 'video/mp4';
    }

    // Handle 416 Range Not Satisfiable gracefully (e.g. video EOF or suffix probe)
    if (response.status === 416) {
      res.writeHead(416, {
        ...standardStreamCorsHeaders,
        'Content-Type': contentType,
        'Content-Range': response.headers['content-range'] || 'bytes */*',
        'Content-Length': '0'
      });
      try { response.data.destroy(); } catch (e) { }
      return res.end();
    }

    if (isHead) {
      const totalLen = response.headers['content-range']
        ? (response.headers['content-range'].split('/')[1] || '')
        : (response.headers['content-length'] || '');
      res.writeHead(200, {
        ...standardStreamCorsHeaders,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': totalLen
      });
      try { response.data.destroy(); } catch (e) { }
      return res.end();
    }

    // Upstream returned 206 natively (e.g. KMDL or Range-supporting servers)
    if (response.status === 206) {
      const isRangeReq = Boolean(req.headers.range);
      const headersToSend = {
        ...standardStreamCorsHeaders,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes'
      };
      if (isRangeReq && response.headers['content-range']) headersToSend['Content-Range'] = response.headers['content-range'];
      if (response.headers['content-length']) headersToSend['Content-Length'] = response.headers['content-length'];

      if (!res.headersSent) {
        res.writeHead(isRangeReq ? 206 : 200, headersToSend);
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
      }

      let rangeStart = start || 0;
      let rangeEnd = null;
      let rangeTotal = null;
      const cr = response.headers['content-range'];
      if (cr) {
        const m = cr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/);
        if (m) {
          rangeStart = parseInt(m[1], 10);
          rangeEnd = parseInt(m[2], 10);
          if (m[3] !== '*') {
            rangeTotal = parseInt(m[3], 10);
          }
        }
      } else if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        rangeStart = parseInt(parts[0], 10) || 0;
        if (parts[1]) rangeEnd = parseInt(parts[1], 10);
      }

      pipeResilientStream(
        req,
        res,
        response,
        streamFetchUrl,
        requestHeaders,
        mbContext,
        rangeStart,
        rangeEnd,
        rangeTotal,
        cleanUrlHash,
        contentType
      );
      return;
    }

    // Upstream returned 200 (e.g. Google usercontent which ignores Range header)
    const totalLength = parseInt(response.headers['content-length'], 10);

    if (range && !isNaN(totalLength)) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10) || 0;
      const end = parts[1] ? parseInt(parts[1], 10) : totalLength - 1;
      const chunkLength = end - start + 1;

      if (!res.headersSent) {
        res.writeHead(206, {
          ...standardStreamCorsHeaders,
          'Content-Range': `bytes ${start}-${end}/${totalLength}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkLength,
          'Content-Type': contentType
        });
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
      }

      if (isHead) return res.end();

      if (start === 0 && end === totalLength - 1) {
        pipeResilientStream(
          req,
          res,
          response,
          streamFetchUrl,
          requestHeaders,
          mbContext,
          0,
          totalLength - 1,
          totalLength,
          cleanUrlHash,
          contentType
        );
      } else {
        const slicer = createRangeSlicer(start, end);
        response.data.pipe(slicer).pipe(res);
      }
    } else {
      const headersToSend = {
        ...standardStreamCorsHeaders,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes'
      };
      if (!isNaN(totalLength)) {
        headersToSend['Content-Range'] = `bytes 0-${totalLength - 1}/${totalLength}`;
        headersToSend['Content-Length'] = totalLength;
        res.writeHead(206, headersToSend);
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
      } else {
        res.writeHead(200, headersToSend);
      }
      if (isHead) return res.end();
      pipeResilientStream(
        req,
        res,
        response,
        streamFetchUrl,
        requestHeaders,
        mbContext,
        0,
        !isNaN(totalLength) ? totalLength - 1 : null,
        !isNaN(totalLength) ? totalLength : null,
        cleanUrlHash,
        contentType
      );
    }

    req.on('close', () => {
      if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
      }
    });

  } catch (error) {
    console.error('Stream proxy error:', error.message);
    if (!res.headersSent) {
      if (
        resolvedUrl.includes('hakunaymatata') ||
        resolvedUrl.includes('bcdnxw') ||
        resolvedUrl.includes('haildrop') ||
        resolvedUrl.includes('fogtwist') ||
        resolvedUrl.includes('sunburst') ||
        resolvedUrl.includes('stormshade')
      ) {
        res.status(502).json({ error: 'Upstream CDN error', message: error.message });
      } else {
        res.redirect(302, resolvedUrl);
      }
    }
  }
}

// Stream Proxy: Handles Google Drive, V-Cloud, and Direct links with Range (Byte-level Seeking)
app.all('/api/stream', async (req, res) => {
  const rawU = String(req.query.url || '');
  if (rawU && /\/api\/(?:rtally|kdramasmaza|gdflix)\/(?:download|stream)\//i.test(rawU)) {
    try {
      const parsedR = new URL(rawU.startsWith('http') ? rawU : `http://127.0.0.1${rawU.startsWith('/') ? '' : '/'}${rawU}`);
      const slugM = parsedR.pathname.match(/\/api\/(rtally|kdramasmaza|gdflix)\/(download|stream)\/([^/?#]+)/i);
      if (slugM && slugM[3]) {
        const isDl = slugM[2].toLowerCase() === 'download';
        if (parsedR.searchParams.get('title') && !req.query.title) req.query.title = parsedR.searchParams.get('title');
        if (slugM[1].toLowerCase() === 'gdflix') {
          req.params = { ...(req.params || {}), fileId: decodeURIComponent(slugM[3]) };
          return handleGdflixStreamOrDownload(req, res, isDl);
        }
        req.params = { ...(req.params || {}), slug: decodeURIComponent(slugM[3]) };
        req.query.q = req.query.q || parsedR.searchParams.get('q') || '720';
        req.query.se = parsedR.searchParams.get('se') || req.query.se || '1';
        req.query.ep = parsedR.searchParams.get('ep') || req.query.ep || '1';
        if (slugM[1].toLowerCase() === 'kdramasmaza') {
          return handleKdramasmazaStreamOrDownload(req, res, isDl);
        }
        return handleRtallyStreamOrDownload(req, res, isDl);
      }
    } catch (_) {}
  }
  let mbContext = null;
  if (req.query.id || req.query.subjectId) {
    mbContext = {
      id: req.query.id || req.query.subjectId,
      detailPath: req.query.detailPath || '',
      se: parseInt(req.query.se || req.query.season || '0', 10),
      ep: parseInt(req.query.ep || req.query.episode || '0', 10),
      targetRes: parseInt(req.query.q || req.query.quality || '0', 10)
    };
  }
  return streamMediaDirect(req, res, req.query.url, mbContext);
});

// ============================================================
// HIGH-SPEED LIVE TV PROXY & HLS M3U8 REWRITER ENGINE
// Bridges HTTP Xtream-Codes streams to HTTPS-compliant HLS
// ============================================================
app.all('/api/live-proxy', async (req, res) => {
  let targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).send('Missing url parameter');

  applySafeCorsHeaders(req, res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, Origin');
  res.setHeader('X-Accel-Buffering', 'no');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const upstreamHeaders = {
    'User-Agent': 'VLC/3.0.18 LibVLC/3.0.18',
    'Accept': '*/*'
  };

  try {
    const isM3u8Request = targetUrl.includes('.m3u8') || (req.headers.accept && req.headers.accept.includes('mpegurl'));

    if (isM3u8Request) {
      // Fetch M3U8 text and rewrite relative segment URLs & URI="..." attributes to proxied HTTPS URLs
      const m3u8Resp = await axios.get(targetUrl, {
        headers: upstreamHeaders,
        httpsAgent: streamHttpsAgent,
        timeout: 10000,
        maxRedirects: 5,
        responseType: 'text',
        validateStatus: (s) => s >= 200 && s < 400
      });

      const finalUrl = m3u8Resp.request?.res?.responseUrl || targetUrl;
      const parsed = new URL(finalUrl);
      const finalOrigin = parsed.origin;
      const finalBasePath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');

      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host') || 'fobstv.duckdns.org';
      const proxyBase = `${protocol}://${host}/api/live-proxy?url=`;

      const toProxyUrl = (raw) => {
        let segUrl = raw;
        if (raw.startsWith('/')) segUrl = `${finalOrigin}${raw}`;
        else if (!raw.startsWith('http')) segUrl = `${finalOrigin}${finalBasePath}${raw}`;
        return `${proxyBase}${encodeURIComponent(segUrl)}`;
      };

      const lines = String(m3u8Resp.data).split('\n');
      const rewritten = lines.map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/gi, (_, u) => `URI="${toProxyUrl(u)}"`);
        }
        return toProxyUrl(trimmed);
      }).join('\n');

      return res.send(rewritten);
    } else {
      // Continuous TS stream or individual TS segment: stream directly to client
      const streamResp = await axios.get(targetUrl, {
        headers: upstreamHeaders,
        httpsAgent: streamHttpsAgent,
        timeout: 15000,
        maxRedirects: 5,
        responseType: 'stream',
        validateStatus: (s) => s >= 200 && s < 400
      });

      res.setHeader('Content-Type', streamResp.headers['content-type'] || 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=120');
      if (streamResp.headers['content-length']) {
        res.setHeader('Content-Length', streamResp.headers['content-length']);
      }

      const stopUp = () => { try { streamResp.data.destroy(); } catch (_) {} };
      req.on('aborted', stopUp);
      res.on('close', () => { if (!res.writableEnded) stopUp(); });

      streamResp.data.pipe(res);
    }
  } catch (err) {
    if (!res.headersSent) {
      console.warn(`[LiveProxy] Stream error (${targetUrl.slice(0, 80)}):`, err.message);
      res.status(502).send('Live stream upstream error: ' + err.message);
    }
  }
});

// Active Running Notice API for FOBS TV App Ticker
app.get('/api/running-notices/active', (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    const userId = req.query.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.getActiveRunningNotice(userId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// React (Like / Dislike) to Running Notice
app.post('/api/running-notices/:id/react', (req, res) => {
  try {
    const { id } = req.params;
    const { type, userId, userName } = req.body;
    const effectiveUserId = userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.reactToRunningNotice(id, effectiveUserId, type, userName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get comments for a running notice
app.get('/api/running-notices/:id/comments', (req, res) => {
  try {
    const { id } = req.params;
    const result = adminService.getRunningNoticeComments(id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Post comment on a running notice
app.post('/api/running-notices/:id/comments', (req, res) => {
  try {
    const { id } = req.params;
    const result = adminService.addRunningNoticeComment(id, req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// ZERO-APK LIVE UPDATE & REMOTE SCRIPT ENGINE (OTA API)
// Allows instant UI/bug fixes live from server without rebuilding APK!
// ============================================================
let livePatchConfig = {
  enabled: true,
  version: "4.0.0",
  scriptUrl: "/api/live-patch/bundle.js"
};

function parseSemverParts(v) {
  const m = String(v || '').trim().match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
}

function isLegacyPre335(req) {
  const raw = String(req.query.appVer || req.headers['x-fobs-app-version'] || '').trim();
  if (!raw) return true; // Older v3.3.4 APKs don't send appVer -> keep legacy OTA alive for them
  const [maj, min, pat] = parseSemverParts(raw);
  if (maj > 3) return false;
  if (maj < 3) return true;
  if (min > 3) return false;
  if (min < 3) return true;
  return pat < 5;
}

function getPatchFileForRequest(req) {
  if (isLegacyPre335(req)) {
    const legacyPath = path.join(__dirname, 'public', 'legacy-ota-334.js');
    if (fs.existsSync(legacyPath)) return legacyPath;
  }
  return path.join(__dirname, 'public', 'live-patch.js');
}

app.get('/api/live-patch/check', (req, res) => {
  let ver = livePatchConfig.version;
  try {
    const patchPath = getPatchFileForRequest(req);
    if (fs.existsSync(patchPath)) {
      const firstLine = fs.readFileSync(patchPath, 'utf8').slice(0, 120);
      const match = firstLine.match(/v(\d+\.\d+\.\d+)/);
      if (match) ver = match[1];
    }
  } catch (e) { }
  const clientVer = req.query.v || '0';
  const hasUpdate = livePatchConfig.enabled && clientVer !== ver;
  const appVerParam = req.query.appVer ? `?appVer=${encodeURIComponent(String(req.query.appVer))}` : '';
  res.json({
    hasUpdate,
    version: ver,
    scriptUrl: `${livePatchConfig.scriptUrl}${appVerParam}`
  });
});

app.get('/api/live-patch/bundle.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const patchFilePath = getPatchFileForRequest(req);
  if (fs.existsSync(patchFilePath)) {
    return res.sendFile(patchFilePath);
  }
  const minPatchPath = path.join(__dirname, 'public', 'live-patch.min.js');
  if (fs.existsSync(minPatchPath)) {
    return res.sendFile(minPatchPath);
  }
  res.send('// FOBS TV Live OTA Patch: No active patches.');
});

app.get('/api/live-patch/full.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const patchFilePath = getPatchFileForRequest(req);
  if (fs.existsSync(patchFilePath)) {
    return res.sendFile(patchFilePath);
  }
  res.send('// FOBS TV Live OTA Patch: No active patches.');
});

// Semantic Subtitle Auto-Sync Endpoint (Aligns BSub dialogue with ESub dialogue runtime)
app.post('/api/subtitles/semantic-auto-sync', async (req, res) => {
  try {
    const { mediaId, subjectId, detailPath, title, season = 0, episode = 0, bsubCues = [] } = req.body || {};
    if (!Array.isArray(bsubCues) || bsubCues.length === 0) {
      return res.status(400).json({ success: false, error: 'No BSub cues provided' });
    }

    let esubCues = [];
    const sNum = parseInt(season, 10) || 0;
    const eNum = parseInt(episode, 10) || 0;

    // 1. Check local subtitle first if Remarried Empress or local verified exists
    if (String(mediaId).includes('remarried') || String(title).toLowerCase().includes('remarried empress')) {
      const epVal = Math.max(1, eNum || 1);
      const localEn = path.join(__dirname, 'public', 'subtitles', `the_remarried_empress_s1_ep${epVal}_en.vtt`);
      if (fs.existsSync(localEn)) {
        esubCues = subtitleService.parseCues(fs.readFileSync(localEn, 'utf8'));
      }
    }

    // 2. Resolve ESub from MovieBox captions
    if (esubCues.length < 3) {
      const sId = String(subjectId || mediaId || '').replace(/^mb-[sm]-/, '');
      if (sId) {
        try {
          const mb = await movieboxService.resolveMedia(sId, detailPath || '', sNum, eNum);
          const enCap = (mb?.captions || []).find(c => (c.language || c.lan || '').toLowerCase().startsWith('en') && c.url)
            || (mb?.captions || []).find(c => (c.language || c.lan || c.lanName || '').toLowerCase().includes('en') && c.url);
          if (enCap && enCap.url) {
            const dl = await subtitleService.downloadSubtitle(enCap.url);
            esubCues = dl?.cues || [];
          }
        } catch (_) { }
      }
    }

    // 3. Fallback: Search online subtitles for English
    if (esubCues.length < 3) {
      try {
        const online = await subtitleService.searchOnlineSubtitles({ title, season: sNum, episode: eNum });
        const enSub = (online?.english || [])[0];
        if (enSub && enSub.downloadUrl) {
          const dl = await subtitleService.downloadSubtitle(enSub.downloadUrl);
          esubCues = dl?.cues || [];
        }
      } catch (_) { }
    }

    if (esubCues.length < 3) {
      return res.json({ success: false, error: 'Could not fetch reference English subtitle' });
    }

    // Sample up to 90 dialogue cues distributed across start, middle & end for accurate consensus sync
    const nonCreditB = bsubCues.filter(c => c && c.text && !subtitleService.isCreditOrNonDialogue(c.text));
    const sampleB = [];
    if (nonCreditB.length <= 90) {
      sampleB.push(...nonCreditB);
    } else {
      const step = nonCreditB.length / 90;
      for (let k = 0; k < 90; k++) {
        sampleB.push(nonCreditB[Math.floor(k * step)]);
      }
    }
    const sampleEnLines = (req.body?.langCode === 'en')
      ? sampleB.map(c => String(c.text || '').replace(/<[^>]*>/g, ' ').trim())
      : await subtitleService.translateBnBatchToEn(sampleB.map(c => c.text));
    const match = subtitleService.findBestSemanticSyncOffset(esubCues, sampleB, sampleEnLines);

    if (!match || match.score < 0.25) {
      return res.json({ success: false, error: 'Dialogue match confidence too low', match });
    }

    const finalOffset = Number(match.offset.toFixed(2));
    const cloudKey = String(mediaId || subjectId || '').trim();
    if (cloudKey) {
      try {
        await dbService.saveSubtitleOffset(cloudKey, sNum, eNum, finalOffset);
      } catch (_) { }
    }

    return res.json({
      success: true,
      offset: finalOffset,
      appliedToCloud: Boolean(cloudKey),
      match: {
        score: match.score,
        hits: match.hits || 1,
        eText: match.eText,
        bEn: match.bEn,
        eStart: match.eStart,
        bStart: match.bStart
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Disk cache + HTTP 206 Range resume + live-tail HLS-to-MP4 remux streamer
const HDHUB_DL_CACHE_DIR = path.join(require('os').tmpdir(), 'hdhub_dl_cache');
let _lastHdhubCacheSweep = 0;

function cleanupHdhubDlCache() {
  const now = Date.now();
  if (now - _lastHdhubCacheSweep < 180000) return;
  _lastHdhubCacheSweep = now;
  try {
    if (!fs.existsSync(HDHUB_DL_CACHE_DIR)) return;
    const entries = fs.readdirSync(HDHUB_DL_CACHE_DIR).map(name => {
      const fp = path.join(HDHUB_DL_CACHE_DIR, name);
      try {
        const st = fs.statSync(fp);
        return { name, fp, size: st.size, mtimeMs: st.mtimeMs };
      } catch (_) { return null; }
    }).filter(Boolean);

    const completed = [];
    for (const ent of entries) {
      if (ent.name.endsWith('.mp4')) {
        if (now - ent.mtimeMs > 45 * 60 * 1000) {
          try { fs.unlinkSync(ent.fp); } catch (_) {}
        } else {
          completed.push(ent);
        }
      } else if (now - ent.mtimeMs > 15 * 60 * 1000) {
        try { fs.unlinkSync(ent.fp); } catch (_) {}
      }
    }
    let totalBytes = completed.reduce((s, e) => s + e.size, 0);
    const MAX_CACHE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB cap
    if (totalBytes > MAX_CACHE_BYTES) {
      completed.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const ent of completed) {
        if (totalBytes <= 6 * 1024 * 1024 * 1024) break;
        try { fs.unlinkSync(ent.fp); totalBytes -= ent.size; } catch (_) {}
      }
    }
  } catch (_) {}
}

function isPidAlive(pid) {
  const p = parseInt(pid, 10);
  if (!p || p <= 0) return false;
  try { process.kill(p, 0); return true; } catch (_) { return false; }
}

function readHdhubWriterState(lockFile) {
  try {
    if (!fs.existsSync(lockFile)) return { alive: false, error: null, data: null };
    const st = fs.statSync(lockFile);
    const raw = fs.readFileSync(lockFile, 'utf8');
    const data = JSON.parse(raw || '{}');
    if (data.error) return { alive: false, error: String(data.error), data };
    const fresh = (Date.now() - Math.max(st.mtimeMs, data.updatedAt || 0)) < 20000;
    return { alive: Boolean(fresh && isPidAlive(data.pid)), error: null, data };
  } catch (_) {
    return { alive: false, error: null, data: null };
  }
}

function streamHdhub4uRemux(req, res, { imdb, se = 0, ep = 0, chosenVariant, chosenAudio, rawTitle }) {
  try { fs.mkdirSync(HDHUB_DL_CACHE_DIR, { recursive: true }); } catch (_) {}
  cleanupHdhubDlCache();

  const seNum = parseInt(se || '0', 10) || 0;
  const epNum = parseInt(ep || '0', 10) || 0;
  const resNum = parseInt(chosenVariant?.resolution || '0', 10) || 720;
  const audioTag = String(chosenAudio?.code || 'def').replace(/[^a-z0-9]/gi, '') || 'def';
  const cacheKey = `${imdb}_s${seNum}_e${epNum}_q${resNum}_${audioTag}`.replace(/[^a-zA-Z0-9_-]/g, '_');

  const finalFile = path.join(HDHUB_DL_CACHE_DIR, `${cacheKey}.mp4`);
  const partFile = path.join(HDHUB_DL_CACHE_DIR, `${cacheKey}.mp4.part`);
  const lockFile = path.join(HDHUB_DL_CACHE_DIR, `${cacheKey}.lock.json`);
  const touchFile = path.join(HDHUB_DL_CACHE_DIR, `${cacheKey}.reader`);
  const safeFile = `${rawTitle || `HDHub4u_${imdb}`}_${resNum}p.mp4`;

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Stream-Resolution', String(resNum));
  if (chosenVariant.sizeBytes > 0) {
    res.setHeader('X-Estimated-Size', String(chosenVariant.sizeBytes));
  }

  if (req.method === 'HEAD') {
    try {
      if (fs.existsSync(finalFile)) {
        res.setHeader('Content-Length', String(fs.statSync(finalFile).size));
      }
    } catch (_) {}
    return res.status(200).end();
  }

  const rangeHdr = String(req.headers.range || '').trim();
  const rangeM = rangeHdr.match(/^bytes=(\d+)-(\d*)$/i);
  let hasRange = Boolean(rangeM);
  let reqStart = rangeM ? parseInt(rangeM[1], 10) : 0;
  const reqEnd = (rangeM && rangeM[2]) ? parseInt(rangeM[2], 10) : null;
  if (isNaN(reqStart) || reqStart < 0) reqStart = 0;

  const serveCompletedFile = () => {
    let total = 0;
    try { total = fs.statSync(finalFile).size; } catch (_) { return false; }
    if (total <= 0) return false;
    try { fs.utimesSync(finalFile, new Date(), new Date()); } catch (_) {}

    if (hasRange) {
      if (reqStart >= total) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return true;
      }
      const end = (reqEnd !== null && !isNaN(reqEnd) && reqEnd < total) ? Math.max(reqStart, reqEnd) : (total - 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${reqStart}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - reqStart + 1));
      const rs = fs.createReadStream(finalFile, { start: reqStart, end });
      req.on('close', () => { try { rs.destroy(); } catch (_) {} });
      rs.on('error', () => { try { res.destroy(); } catch (_) {} });
      rs.pipe(res);
      return true;
    }

    res.status(200);
    res.setHeader('Content-Length', String(total));
    const rs = fs.createReadStream(finalFile);
    req.on('close', () => { try { rs.destroy(); } catch (_) {} });
    rs.on('error', () => { try { res.destroy(); } catch (_) {} });
    rs.pipe(res);
    return true;
  };

  if (fs.existsSync(finalFile) && serveCompletedFile()) {
    return;
  }

  const touchReader = () => {
    try { fs.writeFileSync(touchFile, String(Date.now())); } catch (_) {}
  };

  const spawnDiskWriter = () => {
    if (fs.existsSync(finalFile)) return;
    const state = readHdhubWriterState(lockFile);
    if (state.alive) return;

    // Atomically acquire exclusive lock so two PM2 workers never mux the same item at once
    try { fs.unlinkSync(lockFile); } catch (_) {}
    try {
      fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, startedAt: Date.now(), updatedAt: Date.now(), error: null }), { flag: 'wx' });
    } catch (_) {
      return; // Another worker just grabbed the lock
    }
    try { if (fs.existsSync(partFile)) fs.unlinkSync(partFile); } catch (_) {}
    touchReader();

    const httpMod = require('http');
    const ffmpegBin = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : (ffmpegPath || 'ffmpeg');
    const trackUrls = { v: chosenVariant.url };
    if (chosenAudio?.uri) trackUrls.a = chosenAudio.uri;
    const segUrls = { v: [], a: [] };
    const segCache = { v: new Map(), a: new Map() };
    const abortCtrl = new AbortController();
    let closed = false;
    let ff = null;
    let heartbeat = null;

    const finishCleanup = (errMsg = null) => {
      if (closed) return;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      try { abortCtrl.abort(); } catch (_) {}
      segCache.v.clear();
      segCache.a.clear();
      try { if (ff && ff.exitCode === null) ff.kill('SIGKILL'); } catch (_) {}
      try { localSrv.close(); } catch (_) {}
      if (errMsg) {
        try { fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, updatedAt: Date.now(), error: errMsg })); } catch (_) {}
        try { if (fs.existsSync(partFile)) fs.unlinkSync(partFile); } catch (_) {}
        setTimeout(() => { try { fs.unlinkSync(lockFile); } catch (_) {} }, 5000);
      } else {
        try { fs.unlinkSync(lockFile); } catch (_) {}
        try { fs.unlinkSync(touchFile); } catch (_) {}
      }
    };

    const fetchWithRetry = async (targetUrl, responseType = 'arraybuffer', tries = 3) => {
      let lastErr = null;
      for (let attempt = 1; attempt <= tries; attempt++) {
        if (closed) throw new Error('closed');
        try {
          return await axios.get(targetUrl, {
            httpsAgent: hdhub4uService.hdhubAgent,
            headers: hdhub4uService.DEFAULT_HEADERS,
            timeout: 15000,
            maxRedirects: 5,
            responseType,
            signal: abortCtrl.signal,
            validateStatus: s => s >= 200 && s < 400
          });
        } catch (err) {
          lastErr = err;
          if (closed || attempt === tries) throw err;
          await new Promise(r => setTimeout(r, 250 * attempt));
        }
      }
      throw lastErr;
    };

    const getSegPromise = (trackKey, idx) => {
      const cacheMap = segCache[trackKey];
      if (cacheMap.has(idx)) return cacheMap.get(idx);
      const upUrl = segUrls[trackKey][idx];
      if (!upUrl) return Promise.reject(new Error('Missing segment'));
      const p = fetchWithRetry(upUrl, 'arraybuffer', 3).then(r => Buffer.from(r.data));
      p.catch(() => { cacheMap.delete(idx); });
      cacheMap.set(idx, p);
      return p;
    };

    const prefetchAhead = (trackKey, curIdx) => {
      const list = segUrls[trackKey];
      const maxLookahead = Math.min(list.length - 1, curIdx + 20);
      for (let j = curIdx + 1; j <= maxLookahead; j++) {
        if (closed) break;
        if (!segCache[trackKey].has(j)) getSegPromise(trackKey, j).catch(() => {});
      }
    };

    const buildLocalPlaylist = async (trackKey, port) => {
      let plUrl = trackUrls[trackKey];
      let resp = await fetchWithRetry(plUrl, 'text', 3);
      let finalUrl = resp.request?.res?.responseUrl || plUrl;
      let text = String(resp.data || '');

      if (/#EXT-X-STREAM-INF:/i.test(text)) {
        const lines = text.split(/\r?\n/);
        const subLine = lines.find(l => l.trim() && !l.trim().startsWith('#'));
        if (subLine) {
          plUrl = new URL(subLine.trim(), finalUrl).toString();
          resp = await fetchWithRetry(plUrl, 'text', 3);
          finalUrl = resp.request?.res?.responseUrl || plUrl;
          text = String(resp.data || '');
        }
      }

      const parsed = new URL(finalUrl);
      const baseOrigin = parsed.origin;
      const basePath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);
      const list = [];
      const rewritten = text.split(/\r?\n/).map(line => {
        const t = line.trim();
        if (!t) return line;
        if (t.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/gi, (_, uriVal) => {
            const abs = buildHdhubAbsoluteUri(uriVal, baseOrigin, basePath);
            const idx = list.length;
            list.push(abs);
            return `URI="http://127.0.0.1:${port}/seg/${trackKey}/${idx}.ts"`;
          });
        }
        const abs = buildHdhubAbsoluteUri(t, baseOrigin, basePath);
        const idx = list.length;
        list.push(abs);
        return `http://127.0.0.1:${port}/seg/${trackKey}/${idx}.ts`;
      }).join('\n');

      segUrls[trackKey] = list;
      prefetchAhead(trackKey, -1);
      return rewritten;
    };

    const localSrv = httpMod.createServer(async (lReq, lRes) => {
      if (closed) { lRes.statusCode = 499; return lRes.end(); }
      try {
        const addr = localSrv.address();
        const port = addr && typeof addr === 'object' ? addr.port : 0;
        const u = (lReq.url || '').split('?')[0];

        if (u === '/v.m3u8' || u === '/a.m3u8') {
          const key = u.startsWith('/v') ? 'v' : 'a';
          const body = await buildLocalPlaylist(key, port);
          lRes.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8' });
          return lRes.end(body);
        }

        const segM = u.match(/^\/seg\/(v|a)\/(\d+)\.ts$/);
        if (segM) {
          const key = segM[1];
          const idx = parseInt(segM[2], 10);
          prefetchAhead(key, idx);
          const buf = await getSegPromise(key, idx);
          segCache[key].delete(idx);
          if (closed) { lRes.statusCode = 499; return lRes.end(); }
          lRes.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': String(buf.length) });
          return lRes.end(buf);
        }

        lRes.statusCode = 404;
        lRes.end('Not found');
      } catch (e) {
        if (!lRes.headersSent) lRes.writeHead(502);
        lRes.end();
      }
    });

    heartbeat = setInterval(() => {
      if (closed) return;
      try {
        const partBytes = fs.existsSync(partFile) ? fs.statSync(partFile).size : 0;
        fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, updatedAt: Date.now(), size: partBytes, error: null }));
        if (fs.existsSync(touchFile)) {
          const lastReader = fs.statSync(touchFile).mtimeMs;
          // Keep ffmpeg running up to 90s even if reader drops/switches WiFi-4G so resume hits 206 seamlessly
          if (Date.now() - lastReader > 90000) {
            finishCleanup('No active readers for 90s');
          }
        }
      } catch (_) {}
    }, 1500);

    localSrv.listen(0, '127.0.0.1', () => {
      if (closed) return;
      const addr = localSrv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      const args = [
        '-y', '-loglevel', 'error',
        '-f', 'hls', '-http_persistent', '1', '-allowed_extensions', 'ALL', '-i', `http://127.0.0.1:${port}/v.m3u8`
      ];
      if (trackUrls.a) {
        args.push('-f', 'hls', '-http_persistent', '1', '-allowed_extensions', 'ALL', '-i', `http://127.0.0.1:${port}/a.m3u8`);
        args.push('-map', '0:v:0', '-map', '1:a:0');
      } else {
        args.push('-map', '0:v:0', '-map', '0:a:0?');
      }
      args.push(
        '-c', 'copy',
        '-bsf:a', 'aac_adtstoasc',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
        '-f', 'mp4',
        partFile
      );

      ff = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let errTail = '';
      ff.stderr.on('data', chunk => { errTail = (errTail + chunk.toString()).slice(-800); });
      ff.on('error', err => {
        console.warn('[HDHub4u Download] ffmpeg spawn error:', err.message);
        finishCleanup(err.message);
      });
      ff.on('close', code => {
        if (closed) return;
        try {
          if (code === 0 && fs.existsSync(partFile) && fs.statSync(partFile).size >= 102400) {
            fs.renameSync(partFile, finalFile);
            finishCleanup(null);
            return;
          }
        } catch (rErr) {
          errTail = rErr.message;
        }
        console.warn(`[HDHub4u Download] ffmpeg exited ${code}:`, errTail);
        finishCleanup(errTail || `ffmpeg exited ${code}`);
      });
    });

    localSrv.on('error', err => {
      console.warn('[HDHub4u Download] local prefetch server error:', err.message);
      finishCleanup(err.message);
    });
  };

  // If client sent Range > 0 and neither finalFile nor an active writer exists on VPS,
  // start cleanly from byte 0 (200 OK) so NativeDownloadManager doesn't splice mismatched bytes.
  const initialWriter = readHdhubWriterState(lockFile);
  if (hasRange && reqStart > 0 && !fs.existsSync(finalFile) && !initialWriter.alive) {
    hasRange = false;
    reqStart = 0;
  }

  if (!fs.existsSync(finalFile) && !initialWriter.alive) {
    spawnDiskWriter();
  }

  let reqClosed = false;
  req.on('close', () => { reqClosed = true; });

  (async () => {
    const startWaitAt = Date.now();
    let lastTouch = 0;
    const maybeTouch = () => {
      const now = Date.now();
      if (now - lastTouch > 2000) {
        lastTouch = now;
        touchReader();
      }
    };

    // Phase 1: wait up to 25s for finalFile or partFile reaching reqStart + 1 byte
    while (!reqClosed) {
      maybeTouch();
      if (fs.existsSync(finalFile)) {
        serveCompletedFile();
        return;
      }
      let partSize = 0;
      try { if (fs.existsSync(partFile)) partSize = fs.statSync(partFile).size; } catch (_) {}
      if (partSize > reqStart) break;

      const wState = readHdhubWriterState(lockFile);
      if (wState.error) {
        if (!res.headersSent) res.status(502).send('HDHub4u remux failed: ' + wState.error);
        return;
      }
      if (!wState.alive && (Date.now() - startWaitAt > 2500)) {
        // Re-check finalFile once in case writer finished right between stats
        if (fs.existsSync(finalFile)) { serveCompletedFile(); return; }
        if (!res.headersSent) res.status(502).send('HDHub4u writer stopped unexpectedly');
        return;
      }
      if (Date.now() - startWaitAt > 25000) {
        if (!res.headersSent) res.status(504).send('HDHub4u stream startup timeout');
        return;
      }
      await new Promise(r => setTimeout(r, 150));
    }
    if (reqClosed) return;

    // Phase 2: send headers (206 if resuming live/partial, 200 if fresh) & tail file smoothly
    if (hasRange && reqStart > 0) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${reqStart}-*/*`);
    } else {
      res.status(200);
    }

    let fh = null;
    try {
      const openTarget = fs.existsSync(finalFile) ? finalFile : partFile;
      fh = await fs.promises.open(openTarget, 'r');
      let cursor = reqStart;
      const chunkBuf = Buffer.allocUnsafe(256 * 1024);

      while (!reqClosed) {
        maybeTouch();
        const isDone = fs.existsSync(finalFile);
        const activePath = isDone ? finalFile : partFile;
        let availSize = 0;
        try { if (fs.existsSync(activePath)) availSize = fs.statSync(activePath).size; } catch (_) {}

        if (cursor < availSize) {
          const toRead = Math.min(chunkBuf.length, availSize - cursor);
          const { bytesRead } = await fh.read(chunkBuf, 0, toRead, cursor);
          if (bytesRead > 0) {
            cursor += bytesRead;
            const ok = res.write(chunkBuf.subarray(0, bytesRead));
            if (!ok && !reqClosed) {
              await new Promise(resolve => {
                const onDone = () => {
                  res.removeListener('drain', onDone);
                  res.removeListener('close', onDone);
                  resolve();
                };
                res.once('drain', onDone);
                res.once('close', onDone);
              });
            }
            continue;
          }
        }

        if (isDone) {
          let finalSize = 0;
          try { finalSize = fs.statSync(finalFile).size; } catch (_) {}
          if (cursor >= finalSize) {
            if (!res.writableEnded) res.end();
            return;
          }
          // Re-open finalFile in case earlier handle missed rename boundary
          try { await fh.close(); } catch (_) {}
          fh = await fs.promises.open(finalFile, 'r');
          continue;
        }

        const wState = readHdhubWriterState(lockFile);
        if (!wState.alive || wState.error) {
          // One final check for rename completion before declaring aborted
          if (fs.existsSync(finalFile)) continue;
          try { res.destroy(new Error(wState.error || 'Writer aborted mid-stream')); } catch (_) {}
          return;
        }

        await new Promise(r => setTimeout(r, 120));
      }
    } catch (tailErr) {
      if (!reqClosed) {
        try { res.destroy(tailErr); } catch (_) {}
      }
    } finally {
      if (fh) { try { await fh.close(); } catch (_) {} }
    }
  })();
}

async function serveHdhub4uByParams(req, res, { imdb, se = 0, ep = 0, q = 0, lang = '', title = '' }) {
  const cleanImdb = String(imdb || '').replace(/^hdhub-[sm]-/i, '').trim().toLowerCase();
  const streamData = await hdhub4uService.getStreamInfo(cleanImdb, parseInt(se, 10) || 0, parseInt(ep, 10) || 0);
  if (!streamData || !Array.isArray(streamData.qualities) || !streamData.qualities.length) {
    return res.status(404).send('HDHub4u stream not found');
  }
  const reqRes = parseInt(q, 10) || 0;
  let chosenVariant = reqRes > 0
    ? (streamData.qualities.find(v => v.resolution === reqRes) || streamData.qualities.reduce((best, v) => Math.abs(v.resolution - reqRes) < Math.abs(best.resolution - reqRes) ? v : best, streamData.qualities[0]))
    : streamData.qualities[0];
  let chosenAudio = null;
  const tracks = streamData.audioTracks || [];
  if (tracks.length) {
    const prefLang = String(lang || '').toLowerCase();
    if (prefLang) {
      chosenAudio = tracks.find(t => t.code === prefLang || (t.name || '').toLowerCase().includes(prefLang));
    }
    if (!chosenAudio) chosenAudio = tracks[0];
  }
  const rawTitle = String(title || `HDHub4u_${cleanImdb}`).replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
  return streamHdhub4uRemux(req, res, { imdb: cleanImdb, se, ep, chosenVariant, chosenAudio, rawTitle });
}

// Parallel Range Prefetch Queue for /api/download (#4)
// Streams 4MB chunks strictly in order with up to 4 concurrent upstream range requests.
// If any chunk gets 403/429/timeout/abort, ONLY that chunk retries (with single-flight token refresh).
// Keeps downloads fast AND prevents mid-file truncation / failed resumes!
const _mbRefreshInFlight = new Map();
async function refreshMovieBoxDownloadUrl(mbContext, fallbackUrl) {
  if (!mbContext || !mbContext.id) return fallbackUrl;
  const key = `${mbContext.id}_s${mbContext.se || 0}_e${mbContext.ep || 0}_q${mbContext.targetRes || 0}`;
  if (_mbRefreshInFlight.has(key)) {
    return _mbRefreshInFlight.get(key);
  }
  const p = (async () => {
    try {
      movieboxService.invalidateCache(mbContext.id);
      const freshMedia = await movieboxService.resolveMedia(
        mbContext.id, mbContext.detailPath || '', mbContext.se || 0, mbContext.ep || 0, { forceRefresh: true }
      );
      if (freshMedia) {
        let freshUrl = freshMedia.streamUrl;
        if (mbContext.targetRes > 0 && Array.isArray(freshMedia.qualities) && freshMedia.qualities.length > 0) {
          const sortedDesc = [...freshMedia.qualities].sort((a, b) => (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0));
          const matchedQ = (mbContext.targetRes <= 480)
            ? (sortedDesc.find(q => parseInt(q.resolution, 10) === 480) || sortedDesc.find(q => parseInt(q.resolution, 10) === 360) || sortedDesc[sortedDesc.length - 1])
            : (sortedDesc.find(q => parseInt(q.resolution, 10) === mbContext.targetRes) || sortedDesc.find(q => parseInt(q.resolution, 10) <= mbContext.targetRes) || sortedDesc[0]);
          if (matchedQ?.url) freshUrl = matchedQ.url;
        }
        if (freshUrl && freshUrl.startsWith('http')) {
          try {
            setValidCachedMovieBoxMedia(`${mbContext.id}_s${mbContext.se || 0}_e${mbContext.ep || 0}`, freshMedia);
          } catch (_) {}
          return freshUrl;
        }
      }
    } catch (e) {
      console.warn('[ParallelDL] Token refresh failed:', e.message);
    } finally {
      setTimeout(() => _mbRefreshInFlight.delete(key), 2500);
    }
    return fallbackUrl;
  })();
  _mbRefreshInFlight.set(key, p);
  return p;
}

async function pipeParallelRangeDownload(req, res, initialResponse, initialUrl, baseHeaders, mbContext, reqStart, finalEnd, totalLen) {
  const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB per chunk (halves upstream round-trips on large 1080p/4K files)
  let concurrency = 6; // Adaptive: drops down on 429 pressure
  const MAX_RETRIES = 6;

  let activeUrl = initialUrl;
  let closed = false;
  const activeControllers = new Set();

  const onClose = () => {
    if (closed) return;
    closed = true;
    for (const ac of activeControllers) {
      try { ac.abort(); } catch (_) {}
    }
    activeControllers.clear();
  };
  req.on('aborted', onClose);
  req.on('error', onClose);
  res.on('error', onClose);
  res.on('close', () => { if (!res.writableEnded) onClose(); });

  // Build chunk list starting AFTER initialResponse's delivered range
  let nextOffset = reqStart;
  const initialCr = initialResponse?.headers?.['content-range'] || '';
  const initialM = initialCr.match(/bytes\s+(\d+)-(\d+)\//);
  let initialExpectedEnd = initialM ? parseInt(initialM[2], 10) : -1;

  // Helper to fetch one chunk [cStart, cEnd] into a Buffer with resilient retry + token refresh
  const fetchChunkBuffer = async (cStart, cEnd) => {
    const expected = cEnd - cStart + 1;
    let lastErr = null;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      if (closed) throw new Error('client_closed');
      const ac = new AbortController();
      activeControllers.add(ac);
      const timer = setTimeout(() => ac.abort(), 30000);
      try {
        const hdrs = { ...baseHeaders, Range: `bytes=${cStart}-${cEnd}` };
        const resp = await axios({
          method: 'GET',
          url: activeUrl,
          httpsAgent: streamHttpsAgent,
          responseType: 'arraybuffer',
          signal: ac.signal,
          maxRedirects: 5,
          timeout: 30000,
          headers: hdrs,
          validateStatus: (s) => (s >= 200 && s < 300) || s === 403 || s === 429 || s >= 500
        });
        if (resp.status === 403) {
          if (mbContext && mbContext.id) {
            activeUrl = await refreshMovieBoxDownloadUrl(mbContext, activeUrl);
          }
          throw new Error('upstream_403');
        }
        if (resp.status === 429) {
          concurrency = Math.max(1, concurrency - 1);
          if (attempt >= 2 && mbContext && mbContext.id) {
            activeUrl = await refreshMovieBoxDownloadUrl(mbContext, activeUrl);
          }
          throw new Error('upstream_429');
        }
        if (resp.status >= 500) {
          throw new Error(`upstream_${resp.status}`);
        }
        let buf = Buffer.from(resp.data);
        // Guard: if upstream ignored Range and returned 200 with full file
        if (resp.status === 200 && buf.length > expected) {
          buf = buf.subarray(cStart, cEnd + 1);
        }
        if (buf.length === 0) throw new Error('empty_chunk');
        if (buf.length < expected && attempt < MAX_RETRIES) {
          throw new Error(`short_chunk_${buf.length}_${expected}`);
        }
        return buf;
      } catch (err) {
        lastErr = err;
        if (closed) throw err;
        const delayMs = Math.min(8000, (err.message === 'upstream_429' ? 1400 : 700) * attempt + Math.floor(Math.random() * 400));
        await new Promise(r => setTimeout(r, delayMs));
      } finally {
        clearTimeout(timer);
        activeControllers.delete(ac);
      }
    }
    throw lastErr || new Error('chunk_failed');
  };

  // Helper to write buffer respecting TCP backpressure
  const writeBuf = async (buf) => {
    if (closed || res.destroyed || res.writableEnded) return false;
    if (!res.write(buf)) {
      await new Promise((resolve) => {
        const done = () => { res.off('drain', done); res.off('close', done); res.off('error', done); resolve(); };
        res.once('drain', done);
        res.once('close', done);
        res.once('error', done);
      });
    }
    return !closed && !res.destroyed && !res.writableEnded;
  };

  // 1. Stream initialResponse (Chunk 0) immediately so TTFB is instant!
  try {
    let chunk0Bytes = 0;
    await new Promise((resolve) => {
      const upstream = initialResponse.data;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try { upstream.destroy(); } catch (_) {}
        resolve();
      };
      upstream.on('data', (chunk) => {
        if (closed || res.destroyed || res.writableEnded) return finish();
        chunk0Bytes += chunk.length;
        if (!res.write(chunk)) {
          upstream.pause();
          const onDrain = () => { upstream.resume(); };
          res.once('drain', onDrain);
          res.once('close', () => { res.off('drain', onDrain); finish(); });
        }
      });
      upstream.on('end', finish);
      upstream.on('error', (err) => {
        console.warn(`[ParallelDL] Chunk 0 stream ended early after ${chunk0Bytes} bytes (${err.message}); resuming via parallel queue...`);
        finish();
      });
      res.once('close', () => { if (!res.writableEnded) finish(); });
    });
    nextOffset = reqStart + chunk0Bytes;
  } catch (_) {}

  if (closed || res.destroyed || res.writableEnded || nextOffset > finalEnd) {
    if (!res.writableEnded && !res.destroyed && nextOffset > finalEnd) {
      try { res.end(); } catch (_) {}
    }
    return;
  }

  // 2. Build remaining chunks list and run bounded ordered parallel prefetch queue
  const chunks = [];
  for (let pos = nextOffset; pos <= finalEnd; pos += CHUNK_SIZE) {
    chunks.push({ start: pos, end: Math.min(pos + CHUNK_SIZE - 1, finalEnd) });
  }

  const inflight = new Map(); // chunkIdx -> Promise<Buffer>
  const schedule = (writeIdx) => {
    for (let i = writeIdx; i < chunks.length && inflight.size < concurrency && (i - writeIdx) < concurrency; i++) {
      if (!inflight.has(i)) {
        const c = chunks[i];
        const p = fetchChunkBuffer(c.start, c.end);
        // Attach immediate no-op rejection handler so aborting remaining prefetches on client close
        // NEVER triggers Node.js unhandledRejection / PM2 circular-JSON worker crash!
        p.catch(() => {});
        inflight.set(i, p);
      }
    }
  };

  try {
    for (let idx = 0; idx < chunks.length; idx++) {
      if (closed || res.destroyed || res.writableEnded) break;
      schedule(idx);
      const buf = await inflight.get(idx);
      inflight.delete(idx);
      // Kick off next chunk immediately while writing current chunk
      schedule(idx + 1);
      const ok = await writeBuf(buf);
      if (!ok) break;
    }
    if (!closed && !res.destroyed && !res.writableEnded) {
      res.end();
    }
  } catch (err) {
    if (!closed) {
      console.warn(`[ParallelDL] Aborted after chunk failure: ${err.message}`);
    }
    onClose();
    if (!res.writableEnded && !res.destroyed) {
      try { res.destroy(); } catch (_) {}
    }
  }
}

// Download endpoint
app.get('/api/download', async (req, res) => {
  req.setTimeout(3600000); // 1 hour download timeout
  res.setTimeout(3600000);
  if (req.socket && typeof req.socket.setTimeout === 'function') {
    try { req.socket.setTimeout(3600000); } catch (e) { }
  }

  let targetUrl = req.query.url || req.query.streamUrl;
  let explicitId = req.query.id || req.query.subjectId;
  let reqQ = parseInt(req.query.q || req.query.resolution || req.query.quality || '0', 10);
  let explicitDetail = req.query.path || req.query.detailPath || '';
  let explicitSe = (req.query.se !== undefined && req.query.se !== null && req.query.se !== '') ? parseInt(req.query.se, 10) : (parseInt(req.query.season, 10) || 0);
  let explicitEp = (req.query.ep !== undefined && req.query.ep !== null && req.query.ep !== '') ? parseInt(req.query.ep, 10) : (parseInt(req.query.episode, 10) || 0);
  let explicitLang = req.query.lang || '';

  // 0. Direct Rtally / KDramasMaza / SpeedoStream Unwrap: delegate directly!
  if (targetUrl && /\/api\/speedo\//i.test(String(targetUrl))) {
    const spM = String(targetUrl).match(/\/api\/speedo\/(?:download\/)?([a-zA-Z0-9]+)/i);
    if (spM && spM[1] && spM[1] !== 'playlist' && spM[1] !== 'seg' && spM[1] !== 'info') {
      req.params = { ...(req.params || {}), id: spM[1] };
      return handleSpeedoDownload(req, res);
    }
  }
  if (targetUrl && /\/api\/(?:rtally|kdramasmaza|gdflix)\/(?:download|stream)\//i.test(String(targetUrl))) {
    try {
      const parsedR = new URL(String(targetUrl).startsWith('http') ? String(targetUrl) : `http://127.0.0.1${String(targetUrl).startsWith('/') ? '' : '/'}${String(targetUrl)}`);
      const slugM = parsedR.pathname.match(/\/api\/(rtally|kdramasmaza|gdflix)\/(?:download|stream)\/([^/?#]+)/i);
      if (slugM && slugM[2]) {
        if (parsedR.searchParams.get('title') && !req.query.title) req.query.title = parsedR.searchParams.get('title');
        if (slugM[1].toLowerCase() === 'gdflix') {
          req.params = { ...(req.params || {}), fileId: decodeURIComponent(slugM[2]) };
          return handleGdflixStreamOrDownload(req, res, true);
        }
        req.params = { ...(req.params || {}), slug: decodeURIComponent(slugM[2]) };
        req.query.q = req.query.q || parsedR.searchParams.get('q') || String(reqQ || 720);
        req.query.se = parsedR.searchParams.get('se') || req.query.se || '1';
        req.query.ep = parsedR.searchParams.get('ep') || req.query.ep || '1';
        if (slugM[1].toLowerCase() === 'kdramasmaza') {
          return handleKdramasmazaStreamOrDownload(req, res, true);
        }
        return handleRtallyStreamOrDownload(req, res, true);
      }
    } catch (_) {}
  }

  // 1. Recursive Unwrapping: unpack any nested /api/download?url= or /api/stream?url= to prevent proxy loops
  let unwrapCount = 0;
  while (typeof targetUrl === 'string' && unwrapCount < 5 && (targetUrl.includes('/api/download') || targetUrl.includes('/api/stream?url='))) {
    unwrapCount++;
    try {
      const urlObj = new URL(targetUrl, 'https://fobstv.duckdns.org');
      if (urlObj.searchParams.has('url')) {
        targetUrl = decodeURIComponent(urlObj.searchParams.get('url'));
      } else {
        if (!explicitId && urlObj.searchParams.get('id')) explicitId = urlObj.searchParams.get('id');
        if (!explicitId && urlObj.searchParams.get('imdb')) explicitId = urlObj.searchParams.get('imdb');
        if (!explicitDetail && urlObj.searchParams.get('path')) explicitDetail = urlObj.searchParams.get('path');
        if (urlObj.searchParams.get('se')) explicitSe = parseInt(urlObj.searchParams.get('se'), 10);
        if (urlObj.searchParams.get('ep')) explicitEp = parseInt(urlObj.searchParams.get('ep'), 10);
        if (reqQ === 0 && urlObj.searchParams.get('q')) reqQ = parseInt(urlObj.searchParams.get('q'), 10);
        if (!explicitLang && urlObj.searchParams.get('lang')) explicitLang = urlObj.searchParams.get('lang');
        if (!req.query.title && urlObj.searchParams.get('title')) req.query.title = urlObj.searchParams.get('title');
        targetUrl = null;
        break;
      }
    } catch (e) {
      break;
    }
  }

  // 1b. Delegate HDHub4u URLs or tt-IMDb IDs transparently (supports old unpatched APKs)
  if ((targetUrl && String(targetUrl).includes('/api/hdhub4u/')) || (explicitId && /^(?:hdhub-[sm]-)?tt\d{5,}$/i.test(String(explicitId).trim()))) {
    try {
      let hImdb = explicitId || '';
      let hSe = explicitSe;
      let hEp = explicitEp;
      let hQ = reqQ;
      let hLang = explicitLang;
      let hTitle = req.query.title || '';
      if (targetUrl && String(targetUrl).includes('/api/hdhub4u/')) {
        const hUrl = new URL(targetUrl, 'https://fobstv.mediascopeit.tech');
        hImdb = hUrl.searchParams.get('imdb') || hImdb;
        if (hUrl.searchParams.has('se')) hSe = parseInt(hUrl.searchParams.get('se'), 10) || 0;
        if (hUrl.searchParams.has('ep')) hEp = parseInt(hUrl.searchParams.get('ep'), 10) || 0;
        if (hUrl.searchParams.has('q')) hQ = parseInt(hUrl.searchParams.get('q'), 10) || hQ;
        if (hUrl.searchParams.get('lang')) hLang = hUrl.searchParams.get('lang');
        if (!hTitle && hUrl.searchParams.get('title')) hTitle = hUrl.searchParams.get('title');
      }
      if (/^(?:hdhub-[sm]-)?tt\d{5,}$/i.test(String(hImdb).trim())) {
        return await serveHdhub4uByParams(req, res, { imdb: hImdb, se: hSe, ep: hEp, q: hQ, lang: hLang, title: hTitle });
      }
    } catch (hdErr) {
      console.warn('[Download] HDHub4u delegation error:', hdErr.message);
      if (!res.headersSent) return res.status(502).send('HDHub4u download error: ' + hdErr.message);
      return;
    }
  }

  // 2. If targetUrl points to /api/moviebox/stream, extract parameters directly instead of nested fetching
  if (targetUrl && targetUrl.includes('/api/moviebox/stream')) {
    try {
      const urlObj = new URL(targetUrl, 'https://fobstv.duckdns.org');
      if (!explicitId) explicitId = urlObj.searchParams.get('id');
      if (!explicitDetail) explicitDetail = urlObj.searchParams.get('path') || '';
      const rawSe = urlObj.searchParams.get('se');
      const rawEp = urlObj.searchParams.get('ep');
      if (rawSe !== null && rawSe !== undefined && rawSe !== '') explicitSe = parseInt(rawSe, 10);
      if (rawEp !== null && rawEp !== undefined && rawEp !== '') explicitEp = parseInt(rawEp, 10);
      const urlQ = parseInt(urlObj.searchParams.get('q') || urlObj.searchParams.get('quality') || '0', 10);
      if (urlQ > 0 && reqQ === 0) reqQ = urlQ;
      targetUrl = null;
    } catch (e) { }
  }

  const filename = req.query.title ? `${req.query.title.replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_')}.mp4` : 'video.mp4';
  const targetRes = reqQ > 0 ? reqQ : 480;
  let actualDeliveredResolution = targetRes;
  let resolvedUrl = null;
  let mbParams = null;

  // 2b. My Dear Guardian (3430007696655877520) Ep 13, 14, 16 override (MovieBox uploaded wrong videos for these slots)
  if (explicitId && String(explicitId).includes('3430007696655877520') && explicitSe === 1 && MY_DEAR_GUARDIAN_EP_OVERRIDES[explicitEp]) {
    targetUrl = MY_DEAR_GUARDIAN_EP_OVERRIDES[explicitEp].url;
    explicitId = null;
  }

  // 3. Direct MovieBox resolution
  if (explicitId) {
    let cleanId = String(explicitId).replace(/^mb-[s|m]-/, '');
    if (cleanId === 'anime-suzume') cleanId = '886218306628322136';
    if (cleanId === 'anime-mugentrain') cleanId = '6189703385403770824';
    if (String(cleanId).includes('2587437118653956672')) {
      if (explicitEp > 2 || explicitSe > 1) {
        cleanId = '8350263472579564576';
        explicitDetail = 'arcane-cSoWT6jiQW9';
      } else {
        explicitDetail = 'arcane-hindi-8EA7Dslu853';
      }
    }
    let resolvedPath = explicitDetail || getMovieBoxDetailPath(cleanId) || '';
    if (!resolvedPath || !/^\d{16,20}$/.test(cleanId)) {
      try {
        const cData = getContentData();
        const foundM = (cData.movies || []).find(x => String(x.subjectId) === cleanId || String(x.id).includes(cleanId) || (x.tmdbId && String(x.tmdbId) === cleanId));
        if (foundM) {
          if (foundM.subjectId) cleanId = String(foundM.subjectId);
          if (foundM.detailPath && !resolvedPath) resolvedPath = foundM.detailPath;
        } else {
          const foundS = (cData.series || []).find(x => String(x.subjectId) === cleanId || String(x.id).includes(cleanId) || (x.tmdbId && String(x.tmdbId) === cleanId));
          if (foundS) {
            if (foundS.subjectId) cleanId = String(foundS.subjectId);
            if (!resolvedPath) resolvedPath = foundS.detailPath || foundS.movieBoxDetailPath || '';
          }
        }
      } catch (_) { }
    }

    mbParams = { id: cleanId, detailPath: resolvedPath, se: explicitSe, ep: explicitEp, targetRes };

    const mediaCacheKey = `${cleanId}_s${explicitSe}_e${explicitEp}`;
    let media = getValidCachedMovieBoxMedia(mediaCacheKey);
    if (!media) {
      try {
        media = await movieboxService.resolveMedia(cleanId, resolvedPath || '', explicitSe, explicitEp);
        if (!media || !media.streamUrl || isMovieBoxUrlExpired(media.streamUrl)) {
          if (explicitEp > 0) {
            media = await movieboxService.resolveMedia(cleanId, resolvedPath || '', 0, explicitEp);
          } else {
            media = await movieboxService.resolveMedia(cleanId, resolvedPath || '', 0, 0);
          }
        }
        if (!media || !media.streamUrl || isMovieBoxUrlExpired(media.streamUrl)) {
          media = await movieboxService.resolveMedia(cleanId, resolvedPath || '', explicitSe, explicitEp, { forceRefresh: true });
        }
        if (media && media.streamUrl && !isMovieBoxUrlExpired(media.streamUrl)) {
          setValidCachedMovieBoxMedia(mediaCacheKey, media);
        }
      } catch (mErr) {
        console.warn('MovieBox resolution failed in /api/download:', mErr.message);
      }
    }

    // Direct fallback from content.json if media not resolved
    if (!media || !media.streamUrl) {
      try {
        const content = getContentData();
        let foundMovie = (content.movies || []).find(m => String(m.subjectId) === cleanId || String(m.id).includes(cleanId));
        if (foundMovie && (foundMovie.directStreamUrl || foundMovie.servers?.[0]?.url)) {
          const direct = foundMovie.directStreamUrl || foundMovie.servers[0].url;
          if (direct && direct.startsWith('http')) {
            media = { streamUrl: direct, resolution: 1080 };
          }
        } else {
          let foundSeries = (content.series || []).find(s => String(s.subjectId) === cleanId || String(s.id).includes(cleanId));
          if (foundSeries) {
            const season = (foundSeries.seasons || []).find(seasonObj => (seasonObj.seasonNumber || seasonObj.season) === explicitSe) || foundSeries.seasons?.[0];
            const epObj = (season?.episodes || []).find(e => (e.episodeNumber || e.episode) === explicitEp);
            if (epObj && (epObj.directStreamUrl || epObj.servers?.[0]?.url)) {
              const direct = epObj.directStreamUrl || epObj.servers[0].url;
              if (direct && direct.startsWith('http')) {
                media = { streamUrl: direct, resolution: 1080 };
              }
            }
          }
        }
      } catch (_) { }
    }

    if (media) {
      if (Array.isArray(media.qualities) && media.qualities.length > 0) {
        // Sort descending: 1080, 720, 480, 360
        const sortedDesc = [...media.qualities].sort((a, b) => (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0));
        let matchedQ = null;
        if (targetRes <= 480) {
          matchedQ = sortedDesc.find(q => parseInt(q.resolution, 10) === 480)
            || sortedDesc.find(q => parseInt(q.resolution, 10) === 360)
            || sortedDesc[sortedDesc.length - 1];
        } else {
          matchedQ = sortedDesc.find(q => parseInt(q.resolution, 10) === targetRes)
            || sortedDesc.find(q => Math.abs(parseInt(q.resolution, 10) - targetRes) <= 120)
            || sortedDesc.find(q => parseInt(q.resolution, 10) <= targetRes)
            || sortedDesc[0];
        }
        if (matchedQ && matchedQ.resolution) actualDeliveredResolution = matchedQ.resolution;
        resolvedUrl = matchedQ?.url || media.streamUrl;
      } else if (media.streamUrl) {
        if (media.resolution) actualDeliveredResolution = media.resolution;
        resolvedUrl = media.streamUrl;
      }
    }
  }

  // 4. If targetUrl was passed (e.g. direct stream url or external stream)
  if (!resolvedUrl && targetUrl) {
    resolvedUrl = await resolveStreamUrl(targetUrl);
    if (resolvedUrl && resolvedUrl.includes('/api/stream?url=')) {
      try {
        const urlObj = new URL(resolvedUrl, 'https://fobstv.duckdns.org');
        resolvedUrl = decodeURIComponent(urlObj.searchParams.get('url') || resolvedUrl);
      } catch (e) { }
    }
  }

  if (!resolvedUrl || !resolvedUrl.startsWith('http')) {
    return res.status(404).json({ error: 'Download stream not available', message: 'Could not resolve stream URL for this item' });
  }

  const DL_PROBE_CHUNK = 8 * 1024 * 1024;
  const rawRangeHeader = String(req.headers.range || '').trim();
  const isSuffixRange = /^bytes=-\d+$/i.test(rawRangeHeader);
  let reqRangeStart = 0;
  let reqRangeEnd = null;
  let hasExplicitRange = false;
  if (rawRangeHeader && !isSuffixRange) {
    const rm = rawRangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
    if (rm) {
      hasExplicitRange = true;
      reqRangeStart = parseInt(rm[1], 10) || 0;
      if (rm[2]) reqRangeEnd = parseInt(rm[2], 10);
    }
  }

  const downloadHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  };
  if (isSuffixRange) {
    downloadHeaders['Range'] = rawRangeHeader;
  } else {
    // Request a 4MB probe chunk first so upstream returns 206 + exact total size in 1 round-trip with zero wasted bytes!
    const probeEnd = (reqRangeEnd !== null && reqRangeEnd < reqRangeStart + DL_PROBE_CHUNK)
      ? reqRangeEnd
      : (reqRangeStart + DL_PROBE_CHUNK - 1);
    downloadHeaders['Range'] = `bytes=${reqRangeStart}-${probeEnd}`;
  }
  const isMbStream = (
    (resolvedUrl && (
      resolvedUrl.includes('hakunaymatata') ||
      resolvedUrl.includes('bcdnxw') ||
      resolvedUrl.includes('haildrop') ||
      resolvedUrl.includes('fogtwist') ||
      resolvedUrl.includes('sunburst') ||
      resolvedUrl.includes('stormshade') ||
      resolvedUrl.includes('moviebox')
    )) ||
    (typeof targetUrl === 'string' && targetUrl.includes('moviebox')) ||
    (mbParams && mbParams.id)
  );
  if (isMbStream) {
    downloadHeaders['Referer'] = 'https://movieboxapp.in/';
    downloadHeaders['Origin'] = 'https://movieboxapp.in';
  } else if (resolvedUrl.includes('upbolt.to') || (typeof targetUrl === 'string' && targetUrl.includes('upbolt'))) {
    downloadHeaders['Referer'] = 'https://upbolt.to/';
  } else if (resolvedUrl.includes('vkuser.net') || (typeof targetUrl === 'string' && targetUrl.includes('ok.ru'))) {
    downloadHeaders['Referer'] = 'https://ok.ru/';
  } else if (resolvedUrl.includes('vkpluscdn') || resolvedUrl.includes('vkcdn') || (typeof targetUrl === 'string' && targetUrl.includes('pkembed'))) {
    downloadHeaders['Referer'] = 'https://pkembed.site/';
  }

  // Disable Nginx proxy buffering so Wi-Fi clients receive chunks immediately without 16MB buffer stalls
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');

  if (req.socket && typeof req.socket.setNoDelay === 'function') {
    try { req.socket.setNoDelay(true); } catch (e) { }
  }
  if (res.socket && typeof res.socket.setNoDelay === 'function') {
    try { res.socket.setNoDelay(true); } catch (e) { }
  }

  let downloadFetchUrl = resolvedUrl;
  let response;
  const attemptUpstreamDownload = async (targetStreamUrl) => {
    const dlAc = new AbortController();
    const dlTimer = setTimeout(() => dlAc.abort(), 25000);
    try {
      return await axios({
        method: 'GET',
        url: targetStreamUrl,
        httpsAgent: streamHttpsAgent,
        responseType: 'stream',
        signal: dlAc.signal,
        maxRedirects: 5,
        timeout: 25000,
        headers: downloadHeaders,
        validateStatus: (status) => (status >= 200 && status < 400) || status === 416
      });
    } finally {
      clearTimeout(dlTimer);
    }
  };

  try {
    try {
      response = await attemptUpstreamDownload(downloadFetchUrl);
    } catch (initialErr) {
      const isTimeout = initialErr.code === 'ECONNABORTED' || initialErr.code === 'ERR_CANCELED' || initialErr.code === 'ETIMEDOUT' || /timeout|aborted|canceled/i.test(initialErr.message || '');
      const isMb = (
        (targetUrl && targetUrl.includes('/api/moviebox/stream')) ||
        downloadFetchUrl.includes('hakunaymatata') ||
        downloadFetchUrl.includes('bcdnxw') ||
        downloadFetchUrl.includes('haildrop') ||
        downloadFetchUrl.includes('fogtwist') ||
        downloadFetchUrl.includes('sunburst') ||
        downloadFetchUrl.includes('stormshade') ||
        (targetUrl && targetUrl.includes('moviebox'))
      );
      if (isTimeout && !isMb && downloadFetchUrl && downloadFetchUrl.startsWith('http') && !res.headersSent) {
        console.warn(`[Download] Upstream connect timeout (${initialErr.message}), redirecting client directly: ${downloadFetchUrl.slice(0, 80)}`);
        return res.redirect(302, downloadFetchUrl);
      }
      if (isMb) {
        let lastMbErr = initialErr;
        for (let attempt = 1; attempt <= 3; attempt++) {
          await new Promise(r => setTimeout(r, attempt * 1200));
          let freshUrl = null;
          if (mbParams && mbParams.id) {
            try {
              movieboxService.invalidateCache(mbParams.id);
              const freshMedia = await movieboxService.resolveMedia(mbParams.id, mbParams.detailPath, mbParams.se, mbParams.ep, { forceRefresh: true });
              if (freshMedia) {
                if (mbParams.targetRes > 0 && Array.isArray(freshMedia.qualities) && freshMedia.qualities.length > 0) {
                  const matchedQ = freshMedia.qualities.find(q => parseInt(q.resolution, 10) === mbParams.targetRes)
                    || freshMedia.qualities.find(q => parseInt(q.resolution, 10) <= mbParams.targetRes)
                    || freshMedia.qualities[freshMedia.qualities.length - 1];
                  freshUrl = matchedQ?.url || freshMedia.streamUrl;
                } else if (freshMedia.streamUrl) {
                  freshUrl = freshMedia.streamUrl;
                }
              }
            } catch (e) { }
          }
          if (!freshUrl) {
            movieboxService.invalidateCache();
            freshUrl = await resolveStreamUrl(targetUrl).catch(() => null);
          }
          if (freshUrl) downloadFetchUrl = freshUrl;
          try {
            response = await attemptUpstreamDownload(downloadFetchUrl);
            lastMbErr = null;
            break;
          } catch (retryErr) {
            lastMbErr = retryErr;
          }
        }
        if (lastMbErr) throw lastMbErr;
      } else {
        throw initialErr;
      }
    }

    if (response.status === 416) {
      const h416 = {
        'Content-Type': response.headers['content-type'] || 'video/mp4',
        'Content-Range': response.headers['content-range'] || 'bytes */*',
        'Content-Length': '0'
      };
      const ao416 = getAllowedCorsOrigin(req);
      if (ao416) { h416['Access-Control-Allow-Origin'] = ao416; h416['Vary'] = 'Origin'; }
      res.writeHead(416, h416);
      try { response.data.destroy(); } catch (e) { }
      return res.end();
    }

    const totalLengthHeader = parseInt(response.headers['content-length'], 10);
    const contentType = response.headers['content-type'] || 'video/mp4';
    const contentRangeHdr = String(response.headers['content-range'] || '');
    const crMatch = contentRangeHdr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    const exactTotalLen = (crMatch && crMatch[3] !== '*')
      ? parseInt(crMatch[3], 10)
      : (!isNaN(totalLengthHeader) && response.status === 200 ? totalLengthHeader : null);

    // Stable ETag based on media identity + size (NOT rotating signed CDN URL!) so Android DownloadManager & browsers ALWAYS allow Pause/Resume!
    const etagKey = `${mbParams?.id || resolvedUrl.split('?')[0]}|s${mbParams?.se || 0}|e${mbParams?.ep || 0}|q${actualDeliveredResolution}|${exactTotalLen || 0}`;
    const stableEtag = `"fobs-${crypto.createHash('sha1').update(etagKey).digest('hex').slice(0, 20)}"`;

    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', stableEtag);
    res.setHeader('Last-Modified', 'Wed, 01 Jan 2025 00:00:00 GMT');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, If-Range, X-Stream-Resolution');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified, X-Stream-Resolution');
    res.setHeader('X-Stream-Resolution', String(actualDeliveredResolution));
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Keep-Alive', 'timeout=120, max=1000');

    // FAST PATH (#4): Parallel 6x8MB Range Prefetch Queue for Range-supporting files!
    if (!isSuffixRange && response.status === 206 && exactTotalLen && exactTotalLen > 0) {
      const finalEnd = (reqRangeEnd !== null) ? Math.min(reqRangeEnd, exactTotalLen - 1) : (exactTotalLen - 1);
      if (reqRangeStart > finalEnd) {
        try { response.data.destroy(); } catch (_) {}
        res.status(416);
        res.setHeader('Content-Range', `bytes */${exactTotalLen}`);
        res.setHeader('Content-Length', '0');
        return res.end();
      }
      const deliverLen = finalEnd - reqRangeStart + 1;
      if (hasExplicitRange) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${reqRangeStart}-${finalEnd}/${exactTotalLen}`);
      } else {
        res.status(200);
      }
      res.setHeader('Content-Length', String(deliverLen));
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const baseHeaders = { ...downloadHeaders };
      delete baseHeaders.Range;
      await pipeParallelRangeDownload(
        req, res, response, downloadFetchUrl, baseHeaders, mbParams, reqRangeStart, finalEnd, exactTotalLen
      );
      return;
    }

    // RESILIENT FALLBACK: Upstream ignored Range (200) or suffix probe -> use pipeResilientStream (auto-resumes on socket abort/403!)
    const range = req.headers.range;
    const totalLength = totalLengthHeader;
    if (range && !isNaN(totalLength) && !isSuffixRange) {
      const end = reqRangeEnd !== null ? Math.min(reqRangeEnd, totalLength - 1) : totalLength - 1;
      const chunkLength = Math.max(0, end - reqRangeStart + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${reqRangeStart}-${end}/${totalLength}`);
      res.setHeader('Content-Length', String(chunkLength));
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      if (reqRangeStart === 0 && end === totalLength - 1) {
        pipeResilientStream(req, res, response, downloadFetchUrl, downloadHeaders, mbParams, 0, end, totalLength, null, contentType);
      } else {
        const slicer = createRangeSlicer(reqRangeStart, end);
        req.on('aborted', () => { try { response.data.destroy(); slicer.destroy(); } catch (_) {} });
        res.on('close', () => { if (!res.writableEnded) { try { response.data.destroy(); slicer.destroy(); } catch (_) {} } });
        response.data.on('error', () => { try { slicer.destroy(); } catch (_) {} });
        response.data.pipe(slicer).pipe(res);
      }
    } else {
      res.status(response.status || 200);
      if (response.headers['content-range']) res.setHeader('Content-Range', response.headers['content-range']);
      if (response.headers['content-length']) res.setHeader('Content-Length', response.headers['content-length']);
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      pipeResilientStream(
        req, res, response, downloadFetchUrl, downloadHeaders, mbParams,
        crMatch ? parseInt(crMatch[1], 10) : 0,
        crMatch ? parseInt(crMatch[2], 10) : (exactTotalLen ? exactTotalLen - 1 : null),
        exactTotalLen,
        null,
        contentType
      );
    }
  } catch (err) {
    console.error('Download error:', err.message);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Download stream failed', message: err.message });
    }
  }
});

const { syncFromKmdlAndTmdb } = require('./services/kmdlSync');

// API: Sync KMDL Content with TMDB Posters and Metadata
app.post('/api/sync-kmdl', async (req, res) => {
  try {
    const { moviesCount = 6, seriesCount = 4 } = req.body || {};
    const synced = await syncFromKmdlAndTmdb(moviesCount, seriesCount);

    const currentData = getContentData();

    // Merge without duplicates
    for (const m of synced.movies) {
      if (!currentData.movies.some(item => item.title === m.title)) {
        currentData.movies.unshift(m);
      }
    }

    for (const s of synced.series) {
      if (!currentData.series.some(item => item.title === s.title)) {
        currentData.series.unshift(s);
      }
    }

    saveContentData(currentData);
    res.json({ success: true, addedMovies: synced.movies.length, addedSeries: synced.series.length });
  } catch (err) {
    console.error('Sync KMDL + TMDB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// API: Get Full TMDB Details including Overview and Starring Cast (Screenshot 2 Match)
const TMDB_API_KEY = '6e766190399843a3e1d85b68eaa3de69';

// API: Fast TMDB Multi-Search Autocomplete for Movie & Series Request Form (10m in-memory cache)
const _tmdbSearchCache = new Map();
app.get('/api/tmdb-search', async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || '').trim();
    if (q.length < 2) return res.json({ success: true, results: [] });

    const cacheKey = q.toLowerCase();
    const cached = _tmdbSearchCache.get(cacheKey);
    if (cached && (Date.now() - cached.ts < 10 * 60 * 1000)) {
      return res.json({ success: true, results: cached.results });
    }

    const searchRes = await axios.get('https://api.themoviedb.org/3/search/multi', {
      params: {
        api_key: TMDB_API_KEY,
        query: q,
        include_adult: false,
        page: 1
      },
      timeout: 5000
    });

    const raw = Array.isArray(searchRes.data?.results) ? searchRes.data.results : [];
    const results = raw
      .filter(it => it && (it.media_type === 'movie' || it.media_type === 'tv'))
      .slice(0, 8)
      .map(it => {
        const isTv = it.media_type === 'tv';
        const genreIds = Array.isArray(it.genre_ids) ? it.genre_ids : [];
        const isAnime = genreIds.includes(16) && (it.original_language === 'ja' || isTv);
        const relDate = isTv ? (it.first_air_date || '') : (it.release_date || '');
        const year = relDate ? String(relDate).slice(0, 4) : '';
        return {
          tmdbId: String(it.id),
          title: isTv ? (it.name || it.original_name || '') : (it.title || it.original_title || ''),
          originalTitle: isTv ? (it.original_name || '') : (it.original_title || ''),
          type: isAnime ? 'Anime' : (isTv ? 'Web Series' : 'Movie'),
          mediaType: isTv ? 'tv' : 'movie',
          year,
          rating: it.vote_average ? Number(it.vote_average).toFixed(1) : '',
          originalLanguage: it.original_language || '',
          poster: it.poster_path ? `https://image.tmdb.org/t/p/w185${it.poster_path}` : '',
          backdrop: it.backdrop_path ? `https://image.tmdb.org/t/p/w780${it.backdrop_path}` : '',
          overview: String(it.overview || '').trim().slice(0, 260)
        };
      })
      .filter(x => x.title);

    if (_tmdbSearchCache.size > 500) _tmdbSearchCache.clear();
    _tmdbSearchCache.set(cacheKey, { ts: Date.now(), results });
    res.json({ success: true, results });
  } catch (err) {
    res.json({ success: false, results: [], error: err.message });
  }
});

app.get('/api/tmdb-details', async (req, res) => {
  const { title, type, year } = req.query;
  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }

  // Clean title: remove [Hindi], tags, emojis
  const cleanTitle = title.replace(/\[.*?\]|\(.*?\)/g, '').trim();
  const isTv = type === 'series' || type === 'tv';

  try {
    const searchEndpoint = isTv ? 'https://api.themoviedb.org/3/search/tv' : 'https://api.themoviedb.org/3/search/movie';
    const searchRes = await axios.get(searchEndpoint, {
      params: {
        api_key: TMDB_API_KEY,
        query: cleanTitle,
        year: (!isTv && year) ? year : undefined,
        first_air_date_year: (isTv && year) ? year : undefined
      },
      timeout: 7000
    });

    const match = searchRes.data?.results?.[0];
    if (!match) {
      return res.json({
        title,
        overview: 'No detailed overview available on TMDB.',
        rating: '7.5',
        year: year || '2026',
        cast: []
      });
    }

    // Fetch credits & details
    const detailsEndpoint = isTv
      ? `https://api.themoviedb.org/3/tv/${match.id}`
      : `https://api.themoviedb.org/3/movie/${match.id}`;

    const detailsRes = await axios.get(detailsEndpoint, {
      params: {
        api_key: TMDB_API_KEY,
        append_to_response: 'credits'
      },
      timeout: 7000
    });

    const data = detailsRes.data;
    const cast = (data.credits?.cast || []).slice(0, 10).map(c => ({
      name: c.name,
      character: c.character || 'Cast',
      photo: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'
    }));

    res.json({
      title: data.title || data.name || cleanTitle,
      overview: data.overview || 'Synopsis not available.',
      rating: data.vote_average ? data.vote_average.toFixed(1) : match.vote_average?.toFixed(1) || '7.5',
      year: (data.release_date || data.first_air_date || '').split('-')[0] || year || '2026',
      country: data.production_countries?.[0]?.name || (data.origin_country?.[0] === 'KR' ? 'Korea' : 'India'),
      genres: data.genres?.map(g => g.name).join(', ') || 'Drama',
      poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : null,
      backdrop: data.backdrop_path ? `https://image.tmdb.org/t/p/original${data.backdrop_path}` : (data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : null),
      cast
    });
  } catch (err) {
    console.error('TMDB details error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

const isPrimaryWorker = !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0';

// ============================================================
// GOOGLE AUTHENTICATION & USER PROFILE (MONGODB)
// ============================================================


// ============================================================
// VIDEO ISSUE REPORTING & SIMPLE 1-STEP AUTH APIS
// ============================================================
app.post('/api/reports', async (req, res) => {
  try {
    const reportData = {
      mediaId: req.body.mediaId,
      mediaTitle: req.body.mediaTitle,
      reason: req.body.reason,
      details: req.body.details,
      season: req.body.season,
      episode: req.body.episode,
      audioTrack: req.body.audioTrack,
      streamUrl: req.body.streamUrl,
      userEmail: req.body.userEmail,
      userName: req.body.userName,
      userId: req.body.userId,
      deviceId: req.body.deviceId,
      ip: req.ip || req.connection?.remoteAddress
    };

    const saved = await dbService.saveReport(reportData);
    res.json({ success: true, report: saved });
  } catch (err) {
    console.error('Save report error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/reports', adminService.authenticate, async (req, res) => {
  try {
    const reports = await dbService.getAllReports();
    res.json({ success: true, reports });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reports/:id/resolve', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.resolveReport(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reports/:id/reply', adminService.authenticate, async (req, res) => {
  try {
    const { replyMessage, adminName } = req.body;
    if (!replyMessage || !replyMessage.trim()) {
      return res.status(400).json({ success: false, error: 'Reply message is required' });
    }
    const result = await dbService.replyReport(req.params.id, replyMessage.trim(), adminName || 'FOBS TV Admin');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/reports/unread-replies', async (req, res) => {
  try {
    const { userId, deviceId, reportIds, userEmail, userName } = req.query;
    let parsedReportIds = [];
    if (reportIds) {
      try {
        parsedReportIds = JSON.parse(reportIds);
      } catch (_) {
        parsedReportIds = String(reportIds).split(',').map(s => s.trim()).filter(Boolean);
      }
    }
    const unread = await dbService.getUnreadReportReplies({
      userId: userId || req.headers['x-user-id'],
      deviceId: deviceId || req.headers['x-device-id'],
      userEmail: userEmail || req.headers['x-user-email'],
      userName: userName || req.headers['x-user-name'],
      reportIds: parsedReportIds
    });
    res.json({ success: true, replies: unread });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/reports/my-replies', async (req, res) => {
  try {
    const { userId, deviceId, reportIds, userEmail, userName } = req.query;
    let parsedReportIds = [];
    if (reportIds) {
      try {
        parsedReportIds = JSON.parse(reportIds);
      } catch (_) {
        parsedReportIds = String(reportIds).split(',').map(s => s.trim()).filter(Boolean);
      }
    }
    const replies = await dbService.getAllUserReportReplies({
      userId: userId || req.headers['x-user-id'],
      deviceId: deviceId || req.headers['x-device-id'],
      userEmail: userEmail || req.headers['x-user-email'],
      userName: userName || req.headers['x-user-name'],
      reportIds: parsedReportIds
    });
    res.json({ success: true, replies });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reports/:id/ack-reply', async (req, res) => {
  try {
    const result = await dbService.markReportReplyRead(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reports/:id/user-reply', async (req, res) => {
  try {
    const { reply, text, userId, userName } = req.body || {};
    const result = await dbService.addReportUserReply(req.params.id, { text: reply || text, userId, userName });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/reports/:id', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.deleteReport(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// TOP 30 TRENDING CURATOR & MANUAL RANKINGS
app.get('/api/admin/trending-curator', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.getCuratedTrending();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/trending-curator', adminService.authenticate, (req, res) => {
  try {
    const { rankings } = req.body;
    const result = adminService.saveCuratedTrending(rankings);
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/trending-curator', (req, res) => {
  try {
    const data = adminService.getCuratedTrending();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ONGOING SERIES & MOVIES MANAGER
app.get('/api/admin/ongoing', adminService.authenticate, (req, res) => {
  try {
    const ids = adminService.getOngoingRankings();
    const items = adminService.getOngoingItems();
    res.json({ success: true, ids, items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ongoing', adminService.authenticate, (req, res) => {
  try {
    const items = req.body.items || req.body.ids;
    const result = adminService.saveOngoingRankings(items);
    if (typeof invalidateContentApiCache === 'function') invalidateContentApiCache();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ongoing/complete', adminService.authenticate, (req, res) => {
  try {
    const ids = req.body.ids || (req.body.id ? [req.body.id] : []);
    const result = adminService.completeOngoingItems(ids);
    if (typeof invalidateContentApiCache === 'function') invalidateContentApiCache();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// App Layout & Homepage Category Management
app.get('/api/admin/layout', adminService.authenticate, (req, res) => {
  try {
    const sections = adminService.getHomeLayout();
    res.json({ success: true, sections });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/layout', adminService.authenticate, (req, res) => {
  try {
    const { sections } = req.body || {};
    const result = adminService.saveHomeLayout(sections);
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Special Sections: Bangla Subtitle & FOBS Team Special
app.get('/api/admin/special-sections', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.getSpecialSections();
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/special-sections', adminService.authenticate, (req, res) => {
  try {
    const { banglaSubtitleIds, fobsSpecialIds, badges } = req.body || {};
    const result = adminService.saveSpecialSections({ banglaSubtitleIds, fobsSpecialIds, badges });
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Custom Subtitle Upload & Management
app.get('/api/admin/subtitles/subsource-translators', adminService.authenticate, async (req, res) => {
  try {
    const translators = await subtitleService.listSubsourceTranslators(req.query.url || '');
    res.json({ success: true, translators });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/subtitles/:itemId/all', adminService.authenticate, async (req, res) => {
  try {
    const itemId = req.params.itemId;
    const { subjectId = '', title = '', season = 0, episode = 0, type = 'series' } = req.query;
    const customSubs = adminService.getCustomSubtitlesForMedia(itemId, subjectId, season, episode);
    let autoSubs = [];
    try {
      autoSubs = await subtitleService.getSubtitles({ itemId, subjectId, title, season, episode, type });
    } catch (_) { }
    const ov = adminService.getSubtitleOverrideForMedia(itemId, subjectId);
    const disabledSet = new Set(ov.disabledKeys || []);
    const mappedAuto = (autoSubs || []).map(t => {
      const k = String(t.id || t.url || '');
      const isDisabled = disabledSet.has(k) || disabledSet.has(String(t.url || ''));
      const renamed = ov.renames[k] || ov.renames[String(t.url || '')];
      return {
        ...t,
        trackKey: k,
        disabled: isDisabled,
        language: renamed || t.language
      };
    });
    res.json({ success: true, customSubs, autoSubs: mappedAuto });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/subtitles/override', adminService.authenticate, (req, res) => {
  try {
    const { itemId, subjectId, trackKey, isCustom, disabled, rename } = req.body || {};
    if (isCustom && rename) {
      adminService.renameCustomSubtitle(itemId, trackKey, rename);
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
      return res.json({ success: true });
    }
    const result = adminService.saveAppSubtitleOverride({ itemId, subjectId, trackKey, disabled, rename });
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/subtitles/:itemId', adminService.authenticate, (req, res) => {
  try {
    const subs = adminService.getCustomSubtitlesForMedia(req.params.itemId, '', 0, 0);
    res.json({ success: true, subtitles: subs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/subtitles/upload', adminService.authenticate, (req, res) => {
  try {
    const entry = adminService.uploadCustomSubtitle(req.body || {});
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json({ success: true, subtitle: entry });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/subtitles/upload-zip', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.uploadCustomSubtitleZip(req.body || {});
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/subtitles/subsource-import', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.importSubsourceFromUrl(req.body || {});
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 1-Click AI BSub Translation & Cloud Save (for Uploaded / SubSource / Auto-Fetched ESubs)
app.post('/api/admin/subtitles/ai-bsub', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.translateSubtitleToAiBsub(req.body || {});
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 1-Click Batch AI BSub Translation for ALL uploaded ZIP episodes at once
app.post('/api/admin/subtitles/ai-bsub-all', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.translateAllUploadedSubsToAiBsub(req.body || {});
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin Panel Built-in FOBS AI Assistant (Gemini Function Calling + Persistent Chat History)
app.get('/api/admin/ai-chat/history', adminService.authenticate, (req, res) => {
  try {
    const aiAssistant = require('./services/aiAssistantService');
    res.json({ success: true, history: aiAssistant.readChatHistory() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/ai-chat/history', adminService.authenticate, (req, res) => {
  try {
    const aiAssistant = require('./services/aiAssistantService');
    res.json(aiAssistant.clearChatHistory());
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai-chat', adminService.authenticate, async (req, res) => {
  try {
    const aiAssistant = require('./services/aiAssistantService');
    const { message, history, attachments } = req.body || {};
    const result = await aiAssistant.chatWithAdminAI({ message, history, attachments });
    if (Array.isArray(result.actionsExecuted) && result.actionsExecuted.length > 0) {
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/subtitles/:itemId/:subId', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteCustomSubtitle(req.params.itemId, req.params.subId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/ongoing', (req, res) => {
  try {
    const items = adminService.getOngoingItems();
    res.json({ success: true, count: items.length, ongoing: items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/simple-login', async (req, res) => {
  try {
    const { email, name, avatarData, appVersion } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.endsWith('@gmail.com') || cleanEmail === '@gmail.com') {
      return res.status(400).json({ error: 'অ্যাকাউন্ট তৈরি করতে ইমেইলের শেষে অবশ্যই @gmail.com থাকতে হবে!' });
    }
    const cleanName = (name && name.trim()) ? name.trim() : cleanEmail.split('@')[0];
    const googleId = 'usr_' + crypto.createHash('md5').update(cleanEmail).digest('hex').substring(0, 16);

    let uploadedPictureUrl = '';
    if (typeof avatarData === 'string' && avatarData.startsWith('data:image/')) {
      const m = avatarData.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
      if (m) {
        const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) {
          const safeId = googleId.replace(/[^a-zA-Z0-9_-]/g, '');
          const filename = `av_${safeId}_${Date.now()}.${ext}`;
          try {
            const existingFiles = fs.readdirSync(USER_AVATARS_DIR);
            for (const f of existingFiles) {
              if (f.startsWith(`av_${safeId}_`)) {
                try { fs.unlinkSync(path.join(USER_AVATARS_DIR, f)); } catch (_) {}
              }
            }
          } catch (_) {}
          fs.writeFileSync(path.join(USER_AVATARS_DIR, filename), buf);
          const publicBase = 'https://fobstv.mediascopeit.tech';
          uploadedPictureUrl = `${publicBase}/uploads/avatars/${filename}`;
        }
      }
    }

    const reqVer = String(appVersion || req.headers['x-app-version'] || '3.2.0');
    const requireRealPhoto = /^3\.3\.[5-9]|^3\.[4-9]|^[4-9]\./.test(reqVer);
    if (requireRealPhoto && !uploadedPictureUrl) {
      // Allow returning users who already uploaded a real photo
      const existingUsers = typeof dbService.getAllUsers === 'function' ? await dbService.getAllUsers() : [];
      const existing = Array.isArray(existingUsers) ? existingUsers.find(u => u && (u.googleId === googleId || u.email === cleanEmail)) : null;
      const hasRealPic = existing && existing.picture && !/dicebear\.com/i.test(existing.picture);
      if (!hasRealPic) {
        return res.status(400).json({ error: 'সাইন-ইন করতে অবশ্যই একটি প্রোফাইল ছবি আপলোড করুন!' });
      }
    }

    const picture = uploadedPictureUrl || '';
    const user = await dbService.findOrCreateUser({
      googleId,
      email: cleanEmail,
      name: cleanName,
      picture,
      appVersion: reqVer
    });
    if (uploadedPictureUrl && typeof dbService.updateUserProfile === 'function') {
      try {
        await dbService.updateUserProfile({ googleId, email: cleanEmail, name: cleanName, picture: uploadedPictureUrl, customAvatarSet: true });
        user.picture = uploadedPictureUrl;
      } catch (_) {}
    }
    const token = authService.generateAppToken(user);

    res.json({
      success: true,
      token,
      user: {
        googleId: user.googleId,
        email: user.email,
        name: user.name,
        picture: user.picture && !/dicebear\.com/i.test(user.picture) ? user.picture : (uploadedPictureUrl || ''),
        appVersion: user.appVersion || reqVer,
        watchlistCount: user.watchlist ? user.watchlist.length : 0,
        historyCount: user.history ? user.history.length : 0,
        history: user.history || [],
        watchlist: user.watchlist || []
      }
    });
  } catch (err) {
    console.error('Simple Login Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/user/sync', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    const googleId = String(req.query.googleId || '').trim() || (email ? 'usr_' + crypto.createHash('md5').update(email).digest('hex').substring(0, 16) : '');
    if (!googleId && !email) return res.json({ success: false, history: [], watchlist: [] });
    const user = await dbService.findOrCreateUser({
      googleId,
      email: email || `${googleId}@user.local`,
      name: '',
      picture: '',
      appVersion: req.headers['x-app-version'] || '3.2.1'
    });
    res.json({
      success: true,
      history: user.history || [],
      watchlist: user.watchlist || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 1. Google One-Tap & Sign-In verification endpoint
app.post('/api/auth/google', async (req, res) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ error: 'Missing idToken' });
    }

    const googleUser = await authService.verifyGoogleToken(idToken);
    const user = await dbService.findOrCreateUser(googleUser);
    const token = authService.generateAppToken(user);

    res.json({
      success: true,
      token,
      user: {
        googleId: user.googleId,
        email: user.email,
        name: user.name,
        picture: user.picture,
        watchlistCount: user.watchlist ? user.watchlist.length : 0,
        historyCount: user.history ? user.history.length : 0
      }
    });
  } catch (err) {
    console.error('Google Auth Error:', err.message);
    res.status(401).json({ error: err.message });
  }
});

// Direct Email / Account Login & Registration (Instant sign-in without Google origin_mismatch)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, name } = req.body;
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.endsWith('@gmail.com') || cleanEmail === '@gmail.com') {
      return res.status(400).json({ error: 'অ্যাকাউন্ট তৈরি করতে ইমেইলের শেষে অবশ্যই @gmail.com থাকতে হবে!' });
    }
    const cleanName = (name && name.trim()) ? name.trim() : cleanEmail.split('@')[0];
    const googleId = 'usr_' + crypto.createHash('md5').update(cleanEmail).digest('hex').substring(0, 16);
    const picture = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanName)}`;

    const user = await dbService.findOrCreateUser({
      googleId,
      email: cleanEmail,
      name: cleanName,
      picture,
      appVersion: req.body.appVersion || req.headers['x-app-version'] || '3.2.0'
    });
    const token = authService.generateAppToken(user);

    res.json({
      success: true,
      token,
      user: {
        googleId: user.googleId,
        email: user.email,
        name: user.name,
        picture: user.picture,
        appVersion: user.appVersion || '3.1.1',
        watchlistCount: user.watchlist ? user.watchlist.length : 0,
        historyCount: user.history ? user.history.length : 0
      }
    });
  } catch (err) {
    console.error('Direct Login Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// 2. Current User Profile & Data (Requires JWT)
app.get('/api/auth/me', authService.authenticateToken, async (req, res) => {
  try {
    const user = await dbService.getUserById(req.user.googleId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    const reqVer = req.headers['x-app-version'] || req.query.v || '';
    if (reqVer && user.email) {
      dbService.syncUserEmail({ userId: user.googleId, email: user.email, name: user.name, appVersion: reqVer }).catch(() => {});
    }
    res.json({
      googleId: user.googleId,
      email: user.email,
      name: user.name,
      picture: user.picture,
      watchlist: user.watchlist || [],
      history: user.history || []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. Update User Profile (Name & Avatar Upload - Email is strictly immutable)
app.post('/api/user/profile', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const body = req.body || {};
    const { name, avatarData, removeAvatar, googleId, userId, email, currentEmail, deviceId } = body;

    const cleanEmailHint = String(req.user?.email || email || currentEmail || '').trim().toLowerCase();
    let targetId = String(req.user?.googleId || req.user?.id || googleId || userId || '').trim();
    if (!targetId && cleanEmailHint && cleanEmailHint.includes('@')) {
      targetId = 'usr_' + crypto.createHash('md5').update(cleanEmailHint).digest('hex').substring(0, 16);
    }
    if (!targetId && deviceId) {
      targetId = 'guest_' + String(deviceId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    }
    if (!targetId) {
      return res.status(400).json({ success: false, error: 'অ্যাকাউন্ট শনাক্ত করা যায়নি। অনুগ্রহ করে আগে সাইন ইন করুন।' });
    }

    const cleanName = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (name !== undefined && cleanName.length < 2) {
      return res.status(400).json({ success: false, error: 'নাম কমপক্ষে ২ অক্ষরের হতে হবে।' });
    }

    let uploadedPictureUrl = undefined;
    if (typeof avatarData === 'string' && avatarData.startsWith('data:image/')) {
      const m = avatarData.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
      if (!m) {
        return res.status(400).json({ success: false, error: 'সঠিক ছবি ফরম্যাট নয় (PNG, JPG, WEBP বা GIF দিন)।' });
      }
      const extRaw = m[1].toLowerCase();
      const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
      const buf = Buffer.from(m[2], 'base64');
      if (!buf || buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        return res.status(400).json({ success: false, error: 'ছবির সাইজ ৫ MB-এর কম হতে হবে।' });
      }
      // Verify magic bytes for security
      const isPng = buf.length > 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
      const isJpg = buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
      const isGif = buf.length > 4 && buf.slice(0, 3).toString('ascii') === 'GIF';
      const isWebp = buf.length > 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
      if (!isPng && !isJpg && !isGif && !isWebp) {
        return res.status(400).json({ success: false, error: 'অবৈধ ইমেজ ফাইল!' });
      }

      const safePrefix = targetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36);
      try {
        const existingFiles = fs.readdirSync(USER_AVATARS_DIR);
        for (const f of existingFiles) {
          if (f.startsWith(`${safePrefix}_`)) {
            try { fs.unlinkSync(path.join(USER_AVATARS_DIR, f)); } catch (_) {}
          }
        }
      } catch (_) {}

      const filename = `${safePrefix}_${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(USER_AVATARS_DIR, filename), buf);

      const fwdHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const fwdProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const publicBase = (fwdHost && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(fwdHost))
        ? `${fwdProto}://${fwdHost}`
        : 'https://fobstv.mediascopeit.tech';
      uploadedPictureUrl = `${publicBase}/uploads/avatars/${filename}`;
    }

    const updatedUser = await dbService.updateUserProfile({
      googleId: targetId,
      email: req.user?.email || cleanEmailHint,
      name: cleanName || undefined,
      picture: uploadedPictureUrl,
      removeAvatar: Boolean(removeAvatar && !uploadedPictureUrl)
    });

    const token = authService.generateAppToken(updatedUser);
    res.json({
      success: true,
      token,
      user: {
        googleId: updatedUser.googleId,
        email: updatedUser.email,
        name: updatedUser.name,
        picture: updatedUser.picture,
        customNameSet: !!updatedUser.customNameSet,
        customAvatarSet: !!updatedUser.customAvatarSet
      }
    });
  } catch (err) {
    console.error('Update Profile Error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Watchlist Toggle (Add / Remove)
app.post('/api/user/watchlist/toggle', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const { mediaId, title, poster, type, rating, year, googleId, userId, email, userEmail } = req.body;
    if (!mediaId) return res.status(400).json({ error: 'mediaId is required' });

    const targetUser = req.user?.googleId || req.user?.id || googleId || userId || email || userEmail;
    if (!targetUser) return res.status(401).json({ error: 'Authentication required' });

    const result = await dbService.toggleWatchlist(targetUser, {
      mediaId: String(mediaId), title, poster, type, rating, year
    });
    res.json({ success: true, ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Update Playback Progress (Continue Watching History)
app.post('/api/user/history', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const { mediaId, title, poster, type, seasonNumber, episodeNumber, progressSeconds, durationSeconds, userId, googleId, userEmail } = req.body;
    if (!mediaId) return res.status(400).json({ error: 'mediaId is required' });

    const targetUser = req.user?.googleId || req.user?.id || googleId || userId || userEmail;
    if (!targetUser) {
      return res.status(400).json({ error: 'User identifier required' });
    }

    const history = await dbService.updateWatchHistory(targetUser, {
      mediaId, title, poster, type, seasonNumber, episodeNumber, progressSeconds, durationSeconds, userEmail: userEmail || req.user?.email || ''
    });
    res.json({ success: true, history });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Submit User Feedback or Bug Report (MongoDB Persistence)
app.post('/api/feedback', async (req, res) => {
  try {
    const { name, email, type, message, rating, googleId } = req.body;
    if (!message || message.trim() === '') {
      return res.status(400).json({ error: 'Message is required' });
    }

    const saved = await dbService.saveFeedback({
      googleId: googleId || 'guest',
      name: name || 'User',
      email: email || '',
      type: type || 'feedback',
      message: message.trim(),
      rating: rating || 5
    });

    res.json({ success: true, feedback: saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5b. Movie & Series Request Endpoint (Express 5 compatible)
const handleMediaRequestPost = async (req, res) => {
  try {
    const {
      title, type, year, language, notes,
      googleId, userId, deviceId, userName, userEmail,
      tmdbId, poster, backdrop, rating, overview
    } = req.body || {};
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const saved = await dbService.saveMediaRequest({
      googleId: googleId || userId || 'guest',
      userId: userId || '',
      deviceId: deviceId || req.headers['x-device-id'] || '',
      userEmail: userEmail || '',
      userName: userName || userEmail || 'FOBS TV App User',
      title: title.trim(),
      type: type || 'Movie',
      year: year || '',
      language: language || 'Hindi Dubbed',
      notes: notes || '',
      tmdbId: tmdbId ? String(tmdbId) : '',
      poster: poster || '',
      backdrop: backdrop || '',
      rating: rating ? String(rating) : '',
      overview: overview || '',
      status: 'Pending',
      createdAt: new Date().toISOString()
    });

    res.json({ success: true, request: saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const handleMediaRequestGet = (req, res) => {
  try {
    const { googleId, userId, deviceId, userEmail, userName, requestIds } = req.query;
    if (userId || deviceId || userEmail || requestIds) {
      let parsedIds = [];
      if (requestIds) {
        try { parsedIds = JSON.parse(requestIds); } catch (_) { parsedIds = String(requestIds).split(',').map(s => s.trim()).filter(Boolean); }
      }
      const list = adminService.getMyRequestHistory({
        userId: userId || req.headers['x-user-id'],
        googleId,
        deviceId: deviceId || req.headers['x-device-id'],
        userEmail: userEmail || req.headers['x-user-email'],
        userName: userName || req.headers['x-user-name'],
        requestIds: parsedIds
      });
      return res.json({ success: true, requests: list });
    }
    const list = dbService.getMediaRequests(googleId);
    res.json({ success: true, requests: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

app.post('/api/request', handleMediaRequestPost);
app.post('/api/requests', handleMediaRequestPost);
app.get('/api/requests', handleMediaRequestGet);
app.get('/api/request', handleMediaRequestGet);

app.get('/api/poster-proxy', async (req, res) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !/^https:\/\/image\.tmdb\.org\//i.test(rawUrl)) {
      return res.status(400).send('Invalid poster URL');
    }
    const resp = await axios.get(rawUrl, { responseType: 'arraybuffer', timeout: 15000 });
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Type', resp.headers['content-type'] || 'image/jpeg');
    res.send(Buffer.from(resp.data));
  } catch (err) {
    res.status(502).send('Poster proxy failed');
  }
});

app.post('/api/request-badge/save', (req, res) => {
  try {
    const { imageData, fileName } = req.body || {};
    const m = String(imageData || '').match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(400).json({ success: false, error: 'Invalid PNG payload' });
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > 8 * 1024 * 1024) return res.status(413).json({ success: false, error: 'Badge too large' });
    const baseClean = String(fileName || 'fobs-request-badge').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'fobs_badge';
    const outName = `${baseClean}_${Date.now()}.png`;
    const outPath = path.join(REQUEST_BADGES_DIR, outName);
    fs.writeFileSync(outPath, buf);
    setTimeout(() => {
      try {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        for (const f of fs.readdirSync(REQUEST_BADGES_DIR)) {
          const fp = path.join(REQUEST_BADGES_DIR, f);
          const st = fs.statSync(fp);
          if (st.mtimeMs < cutoff) fs.unlinkSync(fp);
        }
      } catch (_) {}
    }, 50);
    res.json({
      success: true,
      url: `/uploads/badges/${outName}`,
      downloadUrl: `/api/request-badge/download/${encodeURIComponent(outName)}`,
      fileName: outName
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/request-badge/download/:fileName', (req, res) => {
  try {
    const safeName = path.basename(String(req.params.fileName || '')).replace(/[^a-zA-Z0-9_.-]/g, '');
    if (!safeName || !safeName.endsWith('.png')) {
      return res.status(400).send('Invalid file name');
    }
    const fp = path.join(REQUEST_BADGES_DIR, safeName);
    if (!fs.existsSync(fp)) {
      return res.status(404).send('Badge not found or expired');
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fp);
  } catch (err) {
    res.status(500).send('Download error');
  }
});

app.get('/api/requests/my-history', (req, res) => {
  try {
    const { userId, googleId, deviceId, userEmail, userName, requestIds } = req.query;
    let parsedIds = [];
    if (requestIds) {
      try { parsedIds = JSON.parse(requestIds); } catch (_) { parsedIds = String(requestIds).split(',').map(s => s.trim()).filter(Boolean); }
    }
    const requests = adminService.getMyRequestHistory({
      userId: userId || req.headers['x-user-id'],
      googleId,
      deviceId: deviceId || req.headers['x-device-id'],
      userEmail: userEmail || req.headers['x-user-email'],
      userName: userName || req.headers['x-user-name'],
      requestIds: parsedIds
    });
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/requests/my-updates', (req, res) => {
  try {
    const { userId, googleId, deviceId, userEmail, userName, requestIds } = req.query;
    let parsedIds = [];
    if (requestIds) {
      try { parsedIds = JSON.parse(requestIds); } catch (_) { parsedIds = String(requestIds).split(',').map(s => s.trim()).filter(Boolean); }
    }
    const updates = adminService.getMyRequestUpdates({
      userId: userId || req.headers['x-user-id'],
      googleId,
      deviceId: deviceId || req.headers['x-device-id'],
      userEmail: userEmail || req.headers['x-user-email'],
      userName: userName || req.headers['x-user-name'],
      requestIds: parsedIds
    });
    res.json({ success: true, updates });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/requests/:id/ack', (req, res) => {
  try {
    const result = adminService.ackRequestUpdate(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Get Broadcast System Notifications (Live from Admin Panel Announcements)
app.get('/api/notifications', (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    let list = [];
    try {
      const result = adminService.getNotifications();
      if (result && Array.isArray(result.notifications) && result.notifications.length > 0) {
        list = result.notifications;
      }
    } catch (e) { }

    if (!list || list.length === 0) {
      list = dbService.getSystemNotifications();
    }

    res.json({ success: true, notifications: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Active Announcement Popup for In-App Broadcast
app.get('/api/announcements/popup', (req, res) => {
  try {
    const userId = req.query.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.getActivePopupNotification(userId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Poll unread Admin replies to this user's Notice/Poll comments
app.get('/api/announcements/unread-replies', (req, res) => {
  try {
    const userId = req.query.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.getUnreadNotificationAdminReplies(userId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// React (Like / Dislike) to Announcement
app.post('/api/announcements/:id/react', (req, res) => {
  try {
    const { id } = req.params;
    const { type, userId, userName } = req.body;
    const effectiveUserId = userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.reactToNotification(id, effectiveUserId, type, userName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Vote on Announcement Poll
app.post('/api/announcements/:id/poll-vote', (req, res) => {
  try {
    const { id } = req.params;
    const { optionId, userId, userName } = req.body || {};
    const effectiveUserId = userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.voteNotificationPoll(id, effectiveUserId, optionId, userName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get comments for an announcement
app.get('/api/announcements/:id/comments', (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.query.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.getNotificationComments(id, userId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Post comment on an announcement
app.post('/api/announcements/:id/comments', (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const effectiveUserId = body.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.addNotificationComment(id, { ...body, userId: effectiveUserId });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// User follow-up reply to Admin reply (strictly restricted to original comment owner)
app.post('/api/announcements/:id/comments/:commentId/user-reply', (req, res) => {
  try {
    const { id, commentId } = req.params;
    const body = req.body || {};
    const effectiveUserId = body.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.addNotificationUserCommentReply(
      id,
      commentId,
      effectiveUserId,
      body.text || body.reply,
      body.name || body.userName,
      body.avatar
    );
    if (!result.success && result.status) {
      return res.status(result.status).json(result);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Acknowledge/mark seen for an Admin reply on user's notice comment
app.post('/api/announcements/:id/comments/:commentId/ack-reply', (req, res) => {
  try {
    const { id, commentId } = req.params;
    const body = req.body || {};
    const effectiveUserId = body.userId || req.query.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.ackNotificationAdminReply(id, commentId, effectiveUserId, body.replyId);
    if (!result.success && result.status) {
      return res.status(result.status).json(result);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// React (Like / Dislike) to an announcement comment
app.post('/api/announcements/:id/comments/:commentId/react', (req, res) => {
  try {
    const { id, commentId } = req.params;
    const body = req.body || {};
    const effectiveUserId = body.userId || req.headers['x-user-id'] || req.ip;
    const result = adminService.reactToNotificationComment(
      id,
      commentId,
      effectiveUserId,
      body.type,
      body.userName || body.name,
      body.avatar
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// REAL-TIME VIEW ENGINE & ACTIVE VIEWERS (REDIS)
// ============================================================

// 5. Real-Time Heartbeat: updates live active viewers in Redis
app.post('/api/views/heartbeat', async (req, res) => {
  try {
    const { mediaId, viewerId } = req.body;
    if (!mediaId) return res.status(400).json({ error: 'mediaId is required' });

    const vId = viewerId || req.ip || 'anon_' + Math.random().toString(36).substring(7);
    const viewStats = await dbService.recordViewerHeartbeat(mediaId, vId);

    res.json({
      mediaId,
      activeViewers: viewStats.activeViewers,
      totalViews: viewStats.totalViews
    });
  } catch (err) {
    res.json({ activeViewers: 1, totalViews: 1 });
  }
});

// 6. Get View Stats
app.get('/api/views/:id', async (req, res) => {
  try {
    const mediaId = req.params.id;
    const viewStats = await dbService.getMediaViews(mediaId);
    const fallbackViews = syncService.getMediaViews(mediaId);

    res.json({
      id: mediaId,
      activeViewers: viewStats.activeViewers,
      totalViews: Math.max(viewStats.totalViews, fallbackViews),
      views: Math.max(viewStats.totalViews, fallbackViews)
    });
  } catch (err) {
    const views = syncService.getMediaViews(req.params.id);
    res.json({ id: req.params.id, views, activeViewers: 1, totalViews: views });
  }
});

app.post('/api/views/:id/increment', (req, res) => {
  const views = syncService.incrementMediaViews(req.params.id);
  res.json({ id: req.params.id, views });
});

// Real-Time Pre-Bookings API (Coming Soon Content)
// 1. Get all real-time booking counts at once
app.get('/api/bookings', async (req, res) => {
  try {
    const bookings = await dbService.getAllBookings();
    res.json({ success: true, bookings });
  } catch (err) {
    res.json({ success: true, bookings: syncService.getBookingsMap ? syncService.getBookingsMap() : {} });
  }
});

// 2. Get booking count for specific media item
app.get('/api/bookings/:id', async (req, res) => {
  try {
    const bookings = await dbService.getMediaBookings(req.params.id);
    res.json({ id: req.params.id, bookings });
  } catch (err) {
    const bookings = syncService.getMediaBookings(req.params.id);
    res.json({ id: req.params.id, bookings });
  }
});

// 3. Increment booking count with user tracking
app.post('/api/bookings/:id/increment', async (req, res) => {
  try {
    let { userId, name, title } = req.body || {};

    // Check Authorization Bearer token if provided
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = authService.verifyToken(authHeader.split(' ')[1]);
        if (decoded && decoded.googleId) {
          userId = userId || decoded.googleId;
          name = name || decoded.name;
        }
      } catch (e) { }
    }

    const bookings = await dbService.recordMediaBooking(req.params.id, {
      userId: userId || 'anonymous',
      name: name || 'Viewer',
      title: title || ''
    });

    res.json({ success: true, id: req.params.id, bookings });
  } catch (err) {
    const bookings = syncService.incrementMediaBookings(req.params.id);
    res.json({ success: true, id: req.params.id, bookings });
  }
});

// Official Trailer Fetcher Endpoint (TMDB + YouTube Embed Fallback)
app.get('/api/trailer', async (req, res) => {
  try {
    const rawTitle = req.query.title || '';
    const cleanTitle = rawTitle.replace(/\[.*?\]|\(.*?\)/g, '').trim();
    if (!cleanTitle) return res.json({ success: false, error: 'Title required' });

    // 1. Search TMDB
    const searchRes = await axios.get(`https://api.themoviedb.org/3/search/multi?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}`, { timeout: 3500 }).catch(() => null);
    const first = searchRes && searchRes.data && searchRes.data.results ? searchRes.data.results[0] : null;

    if (first && first.id) {
      const mediaType = first.media_type === 'tv' ? 'tv' : 'movie';
      const vidRes = await axios.get(`https://api.themoviedb.org/3/${mediaType}/${first.id}/videos?api_key=${TMDB_API_KEY}`, { timeout: 3500 }).catch(() => null);
      const videos = vidRes && vidRes.data && vidRes.data.results ? vidRes.data.results : [];
      const trailer = videos.find(v => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')) || videos.find(v => v.site === 'YouTube');

      if (trailer && trailer.key) {
        return res.json({
          success: true,
          title: cleanTitle,
          trailerKey: trailer.key,
          trailerUrl: `https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0&modestbranding=1`
        });
      }
    }

    // 2. High-reliability fallback embed search
    return res.json({
      success: true,
      title: cleanTitle,
      trailerUrl: `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(cleanTitle + ' official trailer hindi')}&autoplay=1`
    });
  } catch (err) {
    const cleanTitle = (req.query.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
    return res.json({
      success: true,
      title: cleanTitle,
      trailerUrl: `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(cleanTitle + ' official trailer hindi')}&autoplay=1`
    });
  }
});

// ============================================================
// REAL-TIME COMMENTS & REVIEWS API
// ============================================================

// 1. Get comments for a media item
app.get('/api/comments/:mediaId', async (req, res) => {
  try {
    const comments = await dbService.getMediaComments(req.params.mediaId);
    res.json({ success: true, comments });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Post a new comment (with photo upload)
app.post('/api/comments/:mediaId', async (req, res) => {
  try {
    let { userId, userName, userAvatar, text, imageUrl } = req.body || {};

    // Check Authorization Bearer token if provided
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = authService.verifyToken(authHeader.split(' ')[1]);
        if (decoded && decoded.googleId) {
          userId = decoded.googleId;
          const dbU = await dbService.getUserById(decoded.googleId).catch(() => null);
          userName = (dbU && dbU.name) || decoded.name || userName;
          userAvatar = (dbU && dbU.picture) || decoded.picture || userAvatar;
        }
      } catch (e) { }
    }

    if ((!text || !text.trim()) && !imageUrl) {
      return res.status(400).json({ success: false, error: 'Please enter a comment or attach an image' });
    }

    const comment = await dbService.addMediaComment(req.params.mediaId, {
      userId: userId || 'anonymous',
      userName: userName || 'Viewer',
      userAvatar: userAvatar || '',
      text: (text || '').trim(),
      imageUrl: imageUrl || ''
    });

    res.json({ success: true, comment });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Like a comment
app.post('/api/comments/:mediaId/:commentId/like', async (req, res) => {
  try {
    const result = await dbService.likeComment(req.params.mediaId, req.params.commentId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// MDL-STYLE RATINGS & REVIEWS API (STRICT ON-DEMAND PER MEDIA)
// Never bundled into /api/content — fetched only for active media!
// ============================================================
function resolveReviewIdentity(req) {
  const b = req.body || {};
  if (req.user && (req.user.googleId || req.user.id || req.user.email)) {
    return {
      userId: String(req.user.googleId || req.user.id || req.user.email).trim(),
      userName: String(req.user.name || b.userName || 'Viewer').trim(),
      userEmail: String(req.user.email || b.userEmail || '').trim(),
      userAvatar: String(req.user.picture || req.user.avatar || b.userAvatar || '').trim()
    };
  }
  return {
    userId: String(b.userId || req.query.viewerId || '').trim(),
    userName: String(b.userName || 'Viewer').trim(),
    userEmail: String(b.userEmail || '').trim(),
    userAvatar: String(b.userAvatar || '').trim()
  };
}

app.get('/api/reviews/:mediaId', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const identity = resolveReviewIdentity(req);
    const data = await dbService.getMediaReviews(req.params.mediaId, {
      sort: req.query.sort || 'helpful',
      hideSpoilers: req.query.hideSpoilers === '1' || req.query.hideSpoilers === 'true',
      page: req.query.page || 1,
      limit: req.query.limit || 10,
      viewerId: identity.userId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/:mediaId', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const b = req.body || {};
    const rawIp = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    if (!checkApiRateLimit(rawIp, 'reviews_post', 20, 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many review requests. Please wait a moment.' });
    }
    const result = await dbService.upsertMediaReview(req.params.mediaId, {
      ...identity,
      mode: b.mode || '',
      mediaTitle: b.mediaTitle || '',
      mediaType: b.mediaType || 'movie',
      rating: b.rating,
      subRatings: b.subRatings || {},
      status: b.status || 'completed',
      headline: b.headline || '',
      text: b.text || '',
      imageUrl: b.imageUrl || '',
      isSpoiler: Boolean(b.isSpoiler)
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/reviews/:mediaId/:reviewId', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const b = req.body || {};
    const result = await dbService.upsertMediaReview(req.params.mediaId, {
      ...identity,
      mode: b.mode || '',
      mediaTitle: b.mediaTitle || '',
      mediaType: b.mediaType || 'movie',
      rating: b.rating,
      subRatings: b.subRatings || {},
      status: b.status || 'completed',
      headline: b.headline || '',
      text: b.text || '',
      imageUrl: b.imageUrl,
      isSpoiler: Boolean(b.isSpoiler)
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/reviews/:mediaId/:reviewId', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const isAdmin = String(identity.userEmail || '').toLowerCase() === 'admin@gmail.com';
    const result = await dbService.deleteMediaReview(req.params.mediaId, req.params.reviewId, identity.userId, isAdmin);
    if (!result.success) return res.status(403).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/:mediaId/:reviewId/react', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const result = await dbService.reactToMediaReview(req.params.mediaId, req.params.reviewId, identity.userId, req.body?.type);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/:mediaId/:reviewId/comment', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const result = await dbService.addReviewComment(req.params.mediaId, req.params.reviewId, {
      ...identity,
      text: req.body?.text || ''
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/:mediaId/:reviewId/comment/:commentId/reply', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const result = await dbService.addReviewCommentReply(req.params.mediaId, req.params.reviewId, req.params.commentId, {
      ...identity,
      text: req.body?.text || '',
      replyToName: req.body?.replyToName || ''
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/reviews/:mediaId/:reviewId/comment/:commentId', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const isAdmin = String(identity.userEmail || '').toLowerCase() === 'admin@gmail.com';
    const result = await dbService.deleteReviewComment(req.params.mediaId, req.params.reviewId, req.params.commentId, identity.userId, isAdmin);
    if (!result.success) return res.status(403).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/:mediaId/:reviewId/report', authService.optionalAuthenticateToken, async (req, res) => {
  try {
    const identity = resolveReviewIdentity(req);
    const result = await dbService.reportMediaReview(req.params.mediaId, req.params.reviewId, {
      userId: identity.userId || 'guest',
      reason: req.body?.reason || 'Spam / Inappropriate'
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Ratings & Reviews Moderation APIs
app.get('/api/admin/reviews', adminService.authenticate, async (req, res) => {
  try {
    const data = await dbService.getAllReviewsForAdmin({
      filter: req.query.filter || 'all',
      q: req.query.q || '',
      limit: parseInt(req.query.limit, 10) || 200
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/reviews/:mediaId/:reviewId', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.deleteMediaReview(req.params.mediaId, req.params.reviewId, 'admin', true);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reviews/:mediaId/:reviewId/hide', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.toggleHideMediaReview(req.params.mediaId, req.params.reviewId, req.body?.isHidden);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reviews/:mediaId/:reviewId/reply', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.addReviewComment(req.params.mediaId, req.params.reviewId, {
      userId: 'admin',
      userName: 'FOBS TV Admin',
      text: req.body?.text || '',
      role: 'admin'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/reviews/:mediaId/:reviewId/comment/:commentId', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.deleteReviewComment(req.params.mediaId, req.params.reviewId, req.params.commentId, 'admin', true);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reviews/ban-user', adminService.authenticate, (req, res) => {
  try {
    const result = dbService.toggleReviewUserBan(req.body?.identifier || req.body?.userId || req.body?.userEmail, req.body?.banned !== false);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// REAL-TIME SUBTITLE API (Subsource, MovieBox & OpenSubtitles)
// Supports English & Bangla (বাংলা), live MX-Player sync & custom cues
// ============================================================

// 1. Get default subtitle tracks for active media
app.get('/api/subtitles', async (req, res) => {
  try {
    const itemId = req.query.itemId || '';
    const subjectId = req.query.subjectId || '';
    const customSubs = adminService.getCustomSubtitlesForMedia(
      itemId,
      subjectId,
      req.query.season || 0,
      req.query.episode || 0
    );
    const list = await subtitleService.getSubtitles(req.query);

    // Strictly restrict FOBS Team Special items with custom uploaded subtitles to ONLY "FOBS Team Special"
    if (adminService.isFobsSpecialItem(itemId, subjectId) && Array.isArray(customSubs) && customSubs.length > 0) {
      let savedFobsOffset = 0.0;
      try {
        savedFobsOffset = await dbService.getSubtitleOffset(itemId || subjectId, req.query.season || 0, req.query.episode || 0);
      } catch (_) { }
      const fobsSpecialSubs = [customSubs[0]].map((s) => ({
        ...s,
        label: s.label || 'FOBS Team Special',
        language: s.label || 'FOBS Team Special',
        source: 'FOBS Team Special',
        langCode: 'bn',
        isCustom: true,
        isDefault: true,
        isFobsSpecial: true
      }));
      return res.json({ success: true, subtitles: fobsSpecialSubs, savedOffset: savedFobsOffset });
    }

    const combined = [...customSubs, ...(list || [])];
    const finalSubs = adminService.applySubtitleOverrides(itemId, subjectId, combined);
    let savedOffset = 0.0;
    try {
      savedOffset = await dbService.getSubtitleOffset(itemId || subjectId, req.query.season || 0, req.query.episode || 0);
    } catch (_) { }
    res.json({ success: true, subtitles: finalSubs, savedOffset });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Search Online Subtitles from Subsource & OpenSubtitles for English and Bangla
app.get('/api/subtitles/online', async (req, res) => {
  try {
    const results = await subtitleService.searchOnlineSubtitles(req.query);
    res.json({ success: true, ...results });
  } catch (err) {
    console.warn('Online subtitle search error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Download, decompress and parse subtitle into WebVTT text or structured cues
app.get('/api/subtitles/download', async (req, res) => {
  try {
    let { url, subsourceLink, title, season, episode, lang = 'bn', subjectId, detailPath, type, imdb, mediaId, itemId } = req.query;

    const cleanImdb = (() => {
      const candidates = [imdb, subjectId].map(v => String(v || '').trim().toLowerCase());
      for (const c of candidates) {
        const m = c.match(/(tt\d{5,12})/i);
        if (m) return m[1].toLowerCase();
      }
      return '';
    })();
    const isBn = (lang === 'bn' || lang === 'ben' || lang === 'bangla');
    const seInt = parseInt(season || '0', 10) || 0;
    const epInt = parseInt(episode || '0', 10) || 0;
    let subVtt = '';

    // 0. Always check Admin-uploaded FOBS Team Special / custom subtitles FIRST for requested episode!
    if (typeof adminService.getCustomSubtitlesForMedia === 'function') {
      try {
        const resolvedItemId = String(itemId || mediaId || (subjectId ? `${type === 'series' ? 'mb-s-' : 'mb-m-'}${subjectId}` : '')).trim();
        const customSubs = adminService.getCustomSubtitlesForMedia(resolvedItemId, subjectId || '', seInt, epInt);
        if (Array.isArray(customSubs) && customSubs.length > 0) {
          const picked = isBn
            ? (customSubs.find(s => /^(bn|ben|bangla)/i.test(String(s.langCode || s.lang || '')))
              || customSubs.find(s => /bangla|bengali|fobs\s*team\s*special/i.test(String(s.language || s.label || '')))
              || customSubs.find(s => !/^(en|eng|english)/i.test(String(s.langCode || s.lang || ''))))
            : (customSubs.find(s => /^(en|eng|english)/i.test(String(s.langCode || s.lang || '')))
              || customSubs.find(s => /english/i.test(String(s.language || s.label || ''))));
          const cUrl = picked ? (picked.url || picked.downloadUrl || '') : '';
          if (cUrl) {
            const relPath = decodeURIComponent(cUrl.split('?')[0]).replace(/^\/+/, '');
            const publicRoot = path.resolve(__dirname, 'public');
            const diskPath = path.resolve(publicRoot, relPath);
            if (diskPath.startsWith(publicRoot + path.sep) && fs.existsSync(diskPath)) {
              const rawText = fs.readFileSync(diskPath, 'utf8');
              if (rawText && rawText.includes('-->')) {
                subVtt = rawText.trim().startsWith('WEBVTT')
                  ? rawText
                  : subtitleService.convertSrtToVtt
                    ? subtitleService.convertSrtToVtt(rawText)
                    : ('WEBVTT\n\n' + rawText.replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'));
              }
            }
          }
        }
      } catch (custErr) {
        console.warn('Custom sub lookup in /api/subtitles/download warn:', custErr.message);
      }
    }

    // Handle subsourceLink directly or extracted from url
    if (!subVtt && !subsourceLink && url && (url.includes('subsourceLink=') || url.includes('subsource.net'))) {
      const match = url.match(/[?&]subsourceLink=([^&]+)/);
      if (match) subsourceLink = decodeURIComponent(match[1]);
      else if (url.includes('subsource.net/subtitle/')) subsourceLink = url.replace(/^https?:\/\/subsource\.net\/subtitle\//, '');
    }

    if (!subVtt && subsourceLink) {
      try {
        const sResult = await subtitleService.downloadSubsourceByLink(subsourceLink, epInt);
        if (sResult && sResult.vtt && sResult.vtt.trim().length > 20) {
          subVtt = sResult.vtt;
        }
      } catch (err) {
        console.warn('Subsource link download failed, falling back to alternative sources:', err.message);
      }
    }

    let targetUrl = url;
    if (!subVtt && targetUrl) {
      if (targetUrl.startsWith('/api/subtitles/ai-translate') || targetUrl.includes('ai-translate')) {
        const enSource = targetUrl.match(/[?&]url=([^&]+)/);
        const actualEnUrl = enSource ? decodeURIComponent(enSource[1]) : '';
        subVtt = await subtitleService.getOrTranslateToBangla(actualEnUrl, `ai_${cleanImdb || title || 'sub'}_s${seInt}_e${epInt}`, { subjectId, detailPath, season: seInt, episode: epInt, title });
      } else if (isBn && targetUrl.includes('/api/hdhub4u/subtitle.vtt')) {
        const absHdhubSub = targetUrl.startsWith('http') ? targetUrl : `http://127.0.0.1:${PORT}${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;
        subVtt = await subtitleService.getOrTranslateToBangla(absHdhubSub, `ai_${cleanImdb || title || 'sub'}_s${seInt}_e${epInt}`, { subjectId, detailPath, season: seInt, episode: epInt, title });
      } else {
        const result = await subtitleService.downloadSubtitle(targetUrl);
        if (result && result.vtt && result.vtt.trim().length > 20) {
          subVtt = result.vtt;
        }
      }
    }

    // If no direct url provided or it yielded no cues, resolve the best subtitle for the requested language
    if (!subVtt || subVtt.trim().length < 20) {
      const subList = await subtitleService.getSubtitles({
        title,
        season: seInt,
        episode: epInt,
        subjectId: /^tt\d+$/i.test(String(subjectId || '')) ? '' : subjectId,
        detailPath,
        type,
        imdbId: cleanImdb
      });

      if (Array.isArray(subList) && subList.length > 0) {
        if (isBn) {
          // Prefer verified human Bangla -> AI translated Bangla
          const bnSub = subList.find(s => s.langCode === 'bn' && !s.isAi)
            || subList.find(s => s.langCode === 'bn');
          if (bnSub) {
            const rawBnUrl = bnSub.downloadUrl || bnSub.url;
            if (rawBnUrl && rawBnUrl.includes('/api/subtitles/ai-translate')) {
              const enM = rawBnUrl.match(/[?&]url=([^&]+)/);
              const enSrc = enM ? decodeURIComponent(enM[1]) : '';
              const absEn = enSrc.startsWith('/api/') ? `http://127.0.0.1:${PORT}${enSrc}` : enSrc;
              subVtt = await subtitleService.getOrTranslateToBangla(absEn, `ai_${cleanImdb || title || 'sub'}_s${seInt}_e${epInt}`, { subjectId, detailPath, season: seInt, episode: epInt, title });
            } else {
              const r = await subtitleService.downloadSubtitle(rawBnUrl);
              if (r && r.vtt && r.vtt.trim().length > 20) {
                subVtt = r.vtt;
              }
            }
          }

          // If still no Bangla subtitle, auto-translate available English subtitle to Bangla!
          if (!subVtt || subVtt.trim().length < 20) {
            const enSub = subList.find(s => s.langCode === 'en' && !s.isAi)
              || subList.find(s => s.langCode === 'en');
            if (enSub) {
              const enUrl = enSub.downloadUrl || enSub.url;
              const absEn = enUrl && enUrl.startsWith('/api/') ? `http://127.0.0.1:${PORT}${enUrl}` : enUrl;
              subVtt = await subtitleService.getOrTranslateToBangla(absEn, `ai_${cleanImdb || title || 'sub'}_s${seInt}_e${epInt}`, { subjectId, detailPath, season: seInt, episode: epInt, title });
            }
          }
        } else {
          // English
          const enSub = subList.find(s => s.langCode === 'en' && !s.isAi)
            || subList.find(s => s.langCode === 'en');
          if (enSub) {
            const r = await subtitleService.downloadSubtitle(enSub.downloadUrl || enSub.url);
            if (r && r.vtt && r.vtt.trim().length > 20) {
              subVtt = r.vtt;
            }
          }
        }
      }
    }

    // HDHub4u ESub direct & AI Bangla fallback when MovieBox/SubSource had no match
    if ((!subVtt || subVtt.trim().length < 20 || (isBn && /সাবটাইটেল তৈরি হচ্ছে|Subtitle unavailable/i.test(subVtt))) && cleanImdb) {
      try {
        const localHdhubEnUrl = `http://127.0.0.1:${PORT}/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(cleanImdb)}&se=${seInt}&ep=${epInt}&lang=en`;
        if (isBn) {
          const translated = await subtitleService.getOrTranslateToBangla(localHdhubEnUrl, `ai_${cleanImdb}_s${seInt}_e${epInt}`, { season: seInt, episode: epInt, title });
          if (translated && translated.trim().length > 30 && !/তৈরি হচ্ছে/.test(translated)) {
            subVtt = translated;
          }
        } else {
          const vttEn = await hdhub4uService.fetchSubtitleVtt(cleanImdb, seInt, epInt, 'en');
          if (vttEn && vttEn.trim().length > 20) subVtt = vttEn;
        }
      } catch (_) {}
    }

    // Fallback if still empty
    if (!subVtt || subVtt.trim().length < 20) {
      subVtt = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\n[${title || 'Media'} - ${isBn ? 'বাংলা সাবটাইটেল' : 'English Subtitle'}]`;
    }

    // Replace any MovieBox branding/watermarks inside subtitle text with FOBS TV
    if (typeof subVtt === 'string' && subVtt) {
      subVtt = subVtt
        .replace(/https?:\/\/(?:www\.)?(?:official)?moviebox[^\s<"']*/gi, 'FOBS TV')
        .replace(/\bmovie\s*box\b/gi, 'FOBS TV');
    }

    // If client requested JSON
    if (req.query.json === '1' || req.query.format === 'json' || req.headers.accept?.includes('application/json')) {
      const cues = subtitleService.parseCues(subVtt);
      return res.json({ success: cues.length > 0, ok: cues.length > 0, vtt: subVtt, cues, cuesCount: cues.length });
    }

    // Default: Return raw WebVTT with UTF-8 charset so Android NativeDownloadManager saves clean .vtt
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${(title || 'subtitle').replace(/[^a-zA-Z0-9_-]/g, '_')}_${lang}.vtt"`);
    res.send(subVtt);
  } catch (err) {
    console.warn('Subtitle download error:', err.message);
    if (req.query.json === '1' || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, ok: false, error: err.message });
    }
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.send(`WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\n[${req.query.lang === 'en' ? 'Subtitle unavailable' : 'সাবটাইটেল পাওয়া যায়নি'}]`);
  }
});

// Dynamic Crowd-Sourced Subtitle Offset Storage (Cloud & Local Sync)
app.post('/api/subtitles/offset', async (req, res) => {
  try {
    const { mediaId, season = 0, episode = 0, offsetSeconds = 0, scale = 1.0, syncedBy = 'user' } = req.body || {};
    if (!mediaId) {
      return res.status(400).json({ success: false, message: 'mediaId is required' });
    }
    const off = parseFloat(offsetSeconds);
    if (isNaN(off)) {
      return res.status(400).json({ success: false, message: 'Invalid offsetSeconds' });
    }
    const sc = parseFloat(scale) || 1.0;
    const record = await dbService.saveSubtitleOffset(mediaId, season, episode, off, sc, syncedBy);
    res.json({ success: true, data: record });
  } catch (err) {
    console.warn('saveSubtitleOffset error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/subtitles/offset', async (req, res) => {
  try {
    const { mediaId, season = 0, episode = 0 } = req.query || {};
    if (!mediaId) {
      return res.json({ success: true, offsetSeconds: 0.0, scale: 1.0 });
    }
    const data = await dbService.getSubtitleOffset(mediaId, season, episode);
    const off = (data && typeof data === 'object') ? data.offsetSeconds : (data || 0.0);
    const sc = (data && typeof data === 'object') ? (data.scale || 1.0) : 1.0;
    res.json({ success: true, offsetSeconds: off, scale: sc });
  } catch (err) {
    res.json({ success: true, offsetSeconds: 0.0, scale: 1.0 });
  }
});

// 4. Fetch subtitle content, parse cues, and return WebVTT / JSON
app.get('/api/subtitles/track', async (req, res) => {
  const fallbackCues = [{ start: 0, end: 0.05, text: '' }];
  try {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'URL is required' });

    const result = await subtitleService.downloadSubtitle(url);
    const hasCues = result && Array.isArray(result.cues) && result.cues.length > 0;
    // Always return at least 1 harmless cue so v3.2.5 APK never falls back to synchronous AndroidApp.fetchDirectUrl
    res.json({
      success: true,
      vtt: hasCues ? result.vtt : 'WEBVTT\n\n',
      cues: hasCues ? result.cues : fallbackCues,
      error: hasCues ? null : (result && result.error ? result.error : 'Empty subtitle')
    });
  } catch (err) {
    console.warn('Subtitle track fetch error:', err.message);
    res.json({ success: true, vtt: 'WEBVTT\n\n', cues: fallbackCues, error: err.message });
  }
});

// 5. FOBS AI Subtitle Auto-Translation (Translates English subtitle to natural Bengali and caches to disk)
app.get('/api/subtitles/ai-translate', async (req, res) => {
  try {
    const { url, title, season, episode, subjectId, detailPath } = req.query;
    if (!url) {
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.send('WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.000\nMissing subtitle URL');
    }

    let resolvedSubUrl = String(url || '').trim();
    if (resolvedSubUrl.startsWith('/api/hdhub4u/subtitle.vtt')) {
      resolvedSubUrl = `http://127.0.0.1:${PORT}${resolvedSubUrl}`;
    } else if (/^https?:\/\/[^/]+\/api\/hdhub4u\/subtitle\.vtt/i.test(resolvedSubUrl)) {
      resolvedSubUrl = resolvedSubUrl.replace(/^https?:\/\/[^/]+/i, `http://127.0.0.1:${PORT}`);
    }

    const vtt = await subtitleService.getOrTranslateToBangla(resolvedSubUrl, `ai_${title || 'sub'}_s${season || 0}_e${episode || 0}`, { subjectId, detailPath, season, episode, title });
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.send(vtt);
  } catch (err) {
    console.warn('AI subtitle translate route error:', err.message);
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.send('WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\n[বাংলা সাবটাইটেল প্রস্তুত হচ্ছে...]');
  }
});

app.get('/api/subtitles/generate', (req, res) => {
  const { title = 'Media', lang = 'en' } = req.query;
  const isBn = lang === 'bn';

  const cuesText = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n[${isBn ? 'বাংলা সাবটাইটেল সক্রিয়' : 'Subtitles Active'}]`;

  res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
  res.send(cuesText.trim());
});

app.post('/api/moviebox/sync', async (req, res) => {
  syncService.runMovieBoxSync().catch(() => { });
  res.json({ success: true, message: 'MovieBox hourly sync initiated' });
});


// ============================================================
// WEB ADMIN PANEL & MANAGEMENT APIS
// ============================================================

// Static Admin Entry with Anti-Cache Headers so admin UI updates immediately
app.use('/admin', express.static(path.join(__dirname, 'public', 'admin'), {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));
app.get(['/admin', '/admin/', '/admin/index.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// Standalone Installable PWA App for FOBS AI Admin (/ai-admin)
app.use('/ai-admin', express.static(path.join(__dirname, 'public', 'ai-admin'), {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  }
}));
app.get(['/ai-admin', '/ai-admin/', '/ai-admin/index.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'public', 'ai-admin', 'index.html'));
});

// Admin Auth
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  const result = adminService.login(password);
  if (!result.success) {
    return res.status(401).json(result);
  }
  res.json(result);
});

// Admin Protected Endpoints
app.get('/api/admin/verify', adminService.authenticate, (req, res) => {
  res.json({ success: true, ok: true });
});

app.get('/api/admin/stats', adminService.authenticate, async (req, res) => {
  res.json(await adminService.getStats());
});

// Admin Users list & audience analytics
app.get('/api/admin/users', adminService.authenticate, async (req, res) => {
  try {
    const data = await dbService.getUserStats();
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// App Launch & Continuous Real-Time Heartbeat Ping
app.post('/api/app-ping', async (req, res) => {
  try {
    let { viewerId, platform, appVersion, userId, userEmail, userName, currentMedia } = req.body;
    const vId = viewerId || req.headers['x-viewer-id'] || ('v_' + Math.random().toString(36).substring(2, 10));
    const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.connection?.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || '';

    // Check if user or device or IP is blocked
    if (typeof dbService.isBlocked === 'function' && dbService.isBlocked(userId || vId, clientIp)) {
      return res.json({ success: false, blocked: true, reason: 'Your access has been suspended by administrator.' });
    }

    // Auto-detect and classify platform: PC (EXE), Android TV, or Android Mobile
    if (req.headers['x-fobs-client'] === 'pc-app' || userAgent.includes('FOBS-TV-PC-App') || userAgent.includes('Electron') || (platform && (platform.toLowerCase().includes('exe') || platform.toLowerCase().includes('pc') || platform.toLowerCase().includes('win')))) {
      platform = 'EXE (Windows PC)';
    } else if (userAgent.includes('Android TV') || userAgent.includes('Leanback') || userAgent.includes('SmartTV') || (platform && platform.toLowerCase().includes('tv'))) {
      platform = 'Android TV';
    } else if (!platform || platform === 'Android') {
      platform = 'Android Mobile';
    }

    dbService.recordDevice({
      deviceId: vId,
      ip: clientIp,
      userAgent: userAgent,
      platform: platform,
      appVersion: appVersion || req.headers['x-app-version'] || '',
      userId: userId || '',
      userEmail: userEmail || '',
      userName: userName || ''
    });

    // Record Real-Time Presence & Live Watching Status
    if (typeof dbService.recordPresence === 'function') {
      dbService.recordPresence({
        viewerId: vId,
        userId: userId || '',
        userEmail: userEmail || '',
        userName: userName || '',
        platform,
        appVersion: appVersion || '3.2.0',
        currentMedia: currentMedia || null,
        ip: clientIp
      });
    }

    if (userEmail && userEmail.includes('@')) {
      const effectiveUid = userId || ('usr_' + crypto.createHash('md5').update(userEmail.trim().toLowerCase()).digest('hex').substring(0, 16));
      await dbService.syncUserEmail({
        userId: effectiveUid,
        email: userEmail,
        name: userName,
        appVersion: appVersion || req.headers['x-app-version'] || ''
      }).catch(() => { });
    }

    // Check for pending in-app alerts sent by Admin (cluster-safe across all IDs)
    let pendingAlerts = [];
    if (typeof dbService.popPendingAlerts === 'function') {
      pendingAlerts = dbService.popPendingAlerts([userId, vId, userEmail]);
    }

    res.json({
      success: true,
      viewerId: vId,
      alerts: pendingAlerts,
      blocked: false
    });
  } catch (e) {
    res.json({ success: true });
  }
});

// Direct Message Fetch & User Reply Endpoints
app.get('/api/user/direct-messages', (req, res) => {
  try {
    const { userId, viewerId, userEmail } = req.query || {};
    const alerts = typeof dbService.getPendingAlerts === 'function'
      ? dbService.getPendingAlerts([userId, viewerId, userEmail])
      : [];
    res.json({ success: true, alerts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/user/direct-messages/:id/ack', (req, res) => {
  try {
    const result = typeof dbService.ackUserAlert === 'function'
      ? dbService.ackUserAlert(req.params.id)
      : { success: true };
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/user/direct-messages/:id/reply', (req, res) => {
  try {
    const { id } = req.params;
    const { reply, text, userId, userName } = req.body || {};
    const result = dbService.replyToUserAlert(id, { text: reply || text, userId, userName });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// App Leave / Background / Disconnect Ping
app.post('/api/app-leave', (req, res) => {
  try {
    const { viewerId, userId } = req.body || {};
    if (typeof dbService.recordLeave === 'function') {
      dbService.recordLeave({ viewerId, userId });
    }
  } catch (e) { }
  res.json({ success: true });
});

// Real-Time Server-Sent Events (SSE) Stream for Admin Dashboard
app.get('/api/admin/live-presence-stream', adminService.authenticate, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // Send initial presence snapshot
  try {
    const initialList = [];
    if (dbService.userPresenceMap) {
      for (const pres of dbService.userPresenceMap.values()) {
        if (pres && pres.isOnline) initialList.push(pres);
      }
    }
    res.write(`data: ${JSON.stringify({ type: 'initial_snapshot', onlineUsers: initialList, timestamp: Date.now() })}\n\n`);
  } catch (e) { }

  const onUpdate = (presenceData) => {
    try {
      res.write(`data: ${JSON.stringify({ type: 'presence_update', presence: presenceData, timestamp: Date.now() })}\n\n`);
    } catch (_) { }
  };

  if (dbService.presenceEmitter) {
    dbService.presenceEmitter.on('presence_update', onUpdate);
  }

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch (e) {
      clearInterval(keepAlive);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    if (dbService.presenceEmitter) {
      dbService.presenceEmitter.off('presence_update', onUpdate);
    }
  });
});

// Admin Direct In-App Alert to Specific User
app.post('/api/admin/users/:id/alert', adminService.authenticate, async (req, res) => {
  try {
    const { title, message, type, extraTargets, targetName } = req.body;
    if (!message) return res.status(400).json({ success: false, error: 'Message content is required' });
    const targetId = req.params.id;
    const alertItem = dbService.sendUserAlert(targetId, { title, message, type, extraTargets, targetName });
    res.json({ success: true, alert: alertItem });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Get Direct Message Thread & User Replies for a User
app.get('/api/admin/users/:id/alerts', adminService.authenticate, (req, res) => {
  try {
    const extra = String(req.query.extra || '').split(',').filter(Boolean);
    const messages = dbService.getUserAlertsHistory([req.params.id, ...extra]);
    res.json({ success: true, messages });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Kick / Block Toggle for Specific User / Device
app.post('/api/admin/users/:id/toggle-block', adminService.authenticate, async (req, res) => {
  try {
    const { blocked, reason } = req.body;
    const result = dbService.toggleBlockUser(req.params.id, blocked !== false, reason);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Get Full User Watch & Browsing History
app.get('/api/admin/users/:id/history', adminService.authenticate, async (req, res) => {
  try {
    const history = await dbService.getUserHistory(req.params.id);
    res.json({ success: true, history: history || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin manual user email update
app.post('/api/admin/users/:id/update-email', adminService.authenticate, async (req, res) => {
  try {
    const { email, name } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address required' });
    }
    const cleanEmail = email.trim().toLowerCase();
    const success = await dbService.syncUserEmail({
      userId: req.params.id,
      email: cleanEmail,
      name
    });
    res.json({ success: true, email: cleanEmail });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Track "Click For Surprise" Adsterra Smartlink Clicks
app.post('/api/analytics/surprise-click', async (req, res) => {
  try {
    const body = req.body || {};
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    const userAgent = (req.headers['user-agent'] || '').toString();
    const entry = await dbService.recordSurpriseClick({
      userId: body.userId || 'guest',
      userName: body.userName || 'Guest Viewer',
      userEmail: body.userEmail || '',
      device: body.device || (/Android TV|Leanback|SmartTV|MiBOX/i.test(userAgent) ? 'Smart TV' : (/Electron|FOBS-TV-PC/i.test(userAgent) ? 'PC App' : (/Android/i.test(userAgent) ? 'Mobile APK' : 'Web'))),
      mediaTitle: body.mediaTitle || '',
      ip,
      userAgent
    });
    res.json({ success: true, recorded: entry });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Get "Click For Surprise" Click Logs
app.get('/api/admin/surprise-clicks', adminService.authenticate, async (req, res) => {
  try {
    const data = await dbService.getSurpriseClicks(500);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// ADS POP UP CONFIG & MANDATORY CLICK TRACKING (20-MIN / ENTRY)
// ============================================================
app.get('/api/ads-popup', async (req, res) => {
  try {
    const maint = await dbService.getServerMaintenanceConfig();
    if (maint && maint.isActive && !adminService.isAdminRequest(req)) {
      return res.json({
        success: true,
        popup: null,
        actionGate: {
          adUrl: '',
          download: { enabled: false, cooldownMinutes: 7 },
          auto_sync: { enabled: false, cooldownMinutes: 7 },
          manual_sync: { enabled: false, cooldownMinutes: 7 }
        }
      });
    }
    const cfg = await dbService.getAdsPopupConfig();
    const clampM = (v) => Math.min(Math.max(parseInt(v, 10) || 7, 1), 1440);
    const actionGate = {
      adUrl: (cfg && cfg.adUrl) || 'https://directyp.org/4/bc32ceff69b3a3b1fae3e592761b7489',
      download: {
        enabled: cfg ? cfg.downloadGateEnabled !== false : true,
        cooldownMinutes: clampM(cfg?.downloadGateCooldownMinutes)
      },
      auto_sync: {
        enabled: cfg ? cfg.autoSyncGateEnabled !== false : true,
        cooldownMinutes: clampM(cfg?.autoSyncGateCooldownMinutes)
      },
      manual_sync: {
        enabled: cfg ? cfg.manualSyncGateEnabled !== false : true,
        cooldownMinutes: clampM(cfg?.manualSyncGateCooldownMinutes)
      }
    };
    if (!cfg || !cfg.isActive || !cfg.adUrl) {
      return res.json({ success: true, popup: null, actionGate });
    }
    res.json({ success: true, popup: cfg, actionGate });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/ads-popup/click', async (req, res) => {
  try {
    const b = req.body || {};
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    const ua = (req.headers['user-agent'] || '').toString();
    const popupId = String(b.popupId || 'adpop_default');
    const inferredSource = popupId.startsWith('action_') ? popupId.replace(/^action_/, '') : 'popup';
    const recorded = await dbService.recordAdsPopupClick({
      popupId,
      source: b.source || inferredSource,
      mediaTitle: b.mediaTitle || '',
      userId: b.userId || 'guest',
      userName: b.userName || 'Guest Viewer',
      userEmail: b.userEmail || '',
      device: b.device || (/Android TV|Leanback|SmartTV|MiBOX/i.test(ua) ? 'Smart TV' : (/Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'))),
      ip
    });
    res.json({ success: true, recorded });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ads-popup', adminService.authenticate, async (req, res) => {
  try {
    const [config, stats] = await Promise.all([
      dbService.getAdsPopupConfig(),
      dbService.getAdsPopupStats(5000)
    ]);
    res.json({ success: true, config, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ads-popup', adminService.authenticate, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.isActive && (!body.adUrl || !/^https?:\/\//i.test(String(body.adUrl).trim()))) {
      return res.status(400).json({ success: false, error: 'Ads Pop Up চালু করতে সঠিক http/https অ্যাড লিংক দিন' });
    }
    const config = await dbService.saveAdsPopupConfig(body);
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// SERVER MAINTENANCE / APP OFF NOTICE & NOTIFY ME CLICK TRACKING
// ============================================================
app.get('/api/server-maintenance', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const maintenance = await dbService.getServerMaintenanceConfig();
    if (maintenance && maintenance.isActive && adminService.isAdminRequest(req)) {
      return res.json({
        success: true,
        maintenance: { ...maintenance, isActive: false, bypassedForAdmin: true }
      });
    }
    res.json({ success: true, maintenance });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/server-maintenance/notify', async (req, res) => {
  try {
    const b = req.body || {};
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    const ua = (req.headers['user-agent'] || '').toString();
    const recorded = await dbService.recordServerNotifyClick({
      userId: b.userId || 'guest',
      userName: b.userName || 'Guest Viewer',
      userEmail: b.userEmail || '',
      device: b.device || (/Android TV|Leanback|SmartTV|MiBOX/i.test(ua) ? 'Smart TV' : (/Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'))),
      ip
    });
    res.json({ success: true, recorded });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/server-maintenance', adminService.authenticate, async (req, res) => {
  try {
    const [config, stats] = await Promise.all([
      dbService.getServerMaintenanceConfig(),
      dbService.getServerNotifyStats(5000)
    ]);
    res.json({ success: true, config, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/server-maintenance', adminService.authenticate, async (req, res) => {
  try {
    const config = await dbService.saveServerMaintenanceConfig(req.body || {});
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/diagnostic', adminService.authenticate, async (req, res) => {
  const { execSync } = require('child_process');
  let nginxConf = '';
  let pm2Logs = '';
  let curlTest = '';
  let mbTest = null;
  let mbError = null;

  try {
    nginxConf = execSync('cat /etc/nginx/sites-enabled/* 2>/dev/null || cat /etc/nginx/conf.d/* 2>/dev/null', { timeout: 4000 }).toString();
  } catch (e) { nginxConf = e.message; }
  try {
    pm2Logs = execSync('pm2 logs fobs-tv --lines 30 --nostream 2>&1', { timeout: 6000 }).toString();
  } catch (e) { pm2Logs = e.message; }
  try {
    curlTest = execSync('curl -s -i "https://h5.aoneroom.com/wefeed-h5-bff/web/subject/download?subjectId=4739676182898271776&se=0&ep=0" -H "Referer: https://h5.aoneroom.com/movies/boss-hindi-YwdCI7zL7E5" -H "Origin: https://h5.aoneroom.com" -H "User-Agent: Mozilla/5.0" | head -n 25', { timeout: 6000 }).toString();
  } catch (e) { curlTest = e.message; }

  let mbDebug = [];
  try {
    const res = await movieboxService.resolveMedia('2404784540335106472', 'heaven-officials-blessing-hindi-O7ZIjocWDR2', 1, 1);
    mbDebug.push({ title: 'Heaven Officials Blessing Hindi', url: res ? res.streamUrl : null });
  } catch (e) {
    mbDebug.push({ title: 'Heaven Officials Blessing Hindi', err: e.message });
  }
  try {
    mbTest = await movieboxService.resolveMedia('4739676182898271776', 'boss-hindi-YwdCI7zL7E5', 0, 0);
  } catch (e) {
    mbError = { message: e.message, stack: e.stack };
  }

  res.json({ success: true, nginxConf, pm2Logs, curlTest, mbTest, mbError, mbDebug });
});

// Purge Older Version Users & Devices (Keep v3.2.0)
app.post('/api/admin/users/purge-old', adminService.authenticate, async (req, res) => {
  try {
    const targetVersion = req.body?.version || req.query?.version || '3.2.0';
    const result = await dbService.purgeOldVersionUsers(targetVersion);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

let _adminContentCache = { mtime: 0, payload: null, gzipBuffer: null, ts: 0 };
app.get('/api/admin/content', adminService.authenticate, (req, res) => {
  const isFull = req.query.full === '1';
  if (!isFull) {
    const curMtime = typeof adminService.getContentFileMtimeMs === 'function' ? adminService.getContentFileMtimeMs() : 0;
    if (_adminContentCache.payload && _adminContentCache.mtime === curMtime && (Date.now() - _adminContentCache.ts < 120000)) {
      const acceptEnc = req.headers['accept-encoding'] || '';
      if (_adminContentCache.gzipBuffer && acceptEnc.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(_adminContentCache.gzipBuffer);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(_adminContentCache.payload);
    }
    const result = adminService.getContent({ summary: true });
    const cData = result.data || {};
    const str = JSON.stringify({
      success: true,
      movies: cData.movies || [],
      series: cData.series || [],
      liveTv: cData.liveTv || [],
      categories: cData.categories || [],
      industries: cData.industries || []
    });
    let gz = null;
    try { gz = zlib.gzipSync(Buffer.from(str, 'utf8'), { level: 5 }); } catch (_) {}
    _adminContentCache = { mtime: curMtime, payload: str, gzipBuffer: gz, ts: Date.now() };
    const acceptEnc = req.headers['accept-encoding'] || '';
    if (gz && acceptEnc.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(gz);
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(str);
  }
  const result = adminService.getContent({ summary: false });
  const cData = result.data || {};
  res.json({
    success: true,
    movies: cData.movies || [],
    series: cData.series || [],
    liveTv: cData.liveTv || [],
    categories: cData.categories || [],
    industries: cData.industries || []
  });
});

// Dedicated Latest MovieBox Additions Monitor
app.get('/api/admin/moviebox/latest-additions', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.getLatestMovieBoxAdditions(req.query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// MovieBox App/Web Home Page Latest Feed
app.get('/api/admin/moviebox/homepage-feed', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.getMovieBoxHomePageFeed(req.query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Full Official MovieBox (officialmoviebox.com) Native Mirror Browser for Admin Panel
app.get('/api/admin/moviebox/official-browse', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.browseOfficialMovieBox(req.query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// MovieBox Recent & Trending Live Feed & Importer
app.get('/api/admin/moviebox/recent', adminService.authenticate, async (req, res) => {
  try {
    const { filter, hide_imported } = req.query;
    const hide = hide_imported === 'true'; // Default to false so all items are sent to frontend filter
    const result = await adminService.getMovieBoxRecent(filter || 'all', hide);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/moviebox/batch-import', adminService.authenticate, async (req, res) => {
  try {
    const { count, filter } = req.body;
    const result = await adminService.batchImportRecent(count ? parseInt(count, 10) : 5, filter || 'trending');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// MovieBox Admin Search & Live Resolve & Importer
app.get('/api/admin/moviebox/search', adminService.authenticate, async (req, res) => {
  try {
    const { q } = req.query;
    const result = await adminService.searchMovieBox(q);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/moviebox/detail', adminService.authenticate, async (req, res) => {
  try {
    const { id, subjectId, path, detailPath } = req.query;
    const sId = subjectId || id;
    const dPath = path || detailPath || '';
    if (!sId) return res.status(400).json({ success: false, error: 'subjectId is required' });
    try { movieboxService.invalidateCache(sId); } catch (_) { }
    const detail = await movieboxService.getDetail(sId, dPath, { forceRefresh: true });
    if (!detail) return res.status(404).json({ success: false, error: 'Detail not found on MovieBox' });
    res.json({ success: true, detail });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/moviebox/resolve', adminService.authenticate, async (req, res) => {
  try {
    const { id, path: detailPath, se, ep } = req.query;
    const result = await adminService.resolveMovieBox(id, detailPath, se ? parseInt(se, 10) : 0, ep ? parseInt(ep, 10) : 0);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/moviebox/import', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.importFromMovieBox(req.body);
    if (result && result.success) {
      const itemId = result.item?.id || result.movie?.id || result.series?.id || `${req.body.type === 'series' ? 'mb-s-' : 'mb-m-'}${req.body.subjectId}`;
      const itemType = req.body.type === 'series' ? 'series' : 'movie';
      if (req.body.addToBanglaSubtitle) adminService.addItemToSpecialSection('banglaSubtitle', itemId, itemType);
      if (req.body.addToFobsSpecial) adminService.addItemToSpecialSection('fobsSpecial', itemId, itemType);
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Extract Movie/Series details & 1080p stream from any MovieBox link or share message
app.post('/api/admin/moviebox/extract-link', adminService.authenticate, async (req, res) => {
  try {
    const { link, url, query, q } = req.body || {};
    const input = link || url || query || q || req.query.url || req.query.link;
    if (!input) {
      return res.status(400).json({ success: false, error: 'MovieBox link, URL, or share text is required' });
    }
    const result = await adminService.extractMovieBoxLink(input);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 1-Click Quick Import from Link Extractor
app.post('/api/admin/moviebox/quick-import', adminService.authenticate, async (req, res) => {
  try {
    const item = req.body;
    if (!item || !item.subjectId) {
      return res.status(400).json({ success: false, error: 'Valid item with subjectId is required' });
    }

    if (item.type === 'series') {
      const result = await adminService.importFromMovieBox({
        subjectId: item.subjectId,
        detailPath: item.detailPath || '',
        title: item.title,
        type: 'series',
        year: item.year || '2026',
        rating: item.rating || '8.2',
        poster: item.poster || '',
        cover: item.backdrop || item.cover || item.poster || '',
        industry: item.industry || 'Hollywood',
        category: item.category || 'Web Series',
        isHindi: !!item.isHindi,
        seasonMode: 'all',
        isFeatured: !!item.isFeatured,
        seasons: Array.isArray(item.seasons) && item.seasons.length > 0 ? item.seasons : undefined
      });
      if (result && result.success) {
        const sid = result.item?.id || result.series?.id || `mb-s-${item.subjectId}`;
        if (item.addToBanglaSubtitle) adminService.addItemToSpecialSection('banglaSubtitle', sid, 'series');
        if (item.addToFobsSpecial) adminService.addItemToSpecialSection('fobsSpecial', sid, 'series');
        _contentApiCache = { payload: null, etag: null, timestamp: 0 };
      }
      return res.json(result);
    }

    // Import Movie with dual streams & full subtitles
    const movieObj = {
      id: `mb-m-${item.subjectId}`,
      subjectId: item.subjectId,
      detailPath: item.detailPath || '',
      title: item.title,
      originalTitle: item.originalTitle || item.title,
      year: item.year || '2026',
      rating: item.rating || '8.2',
      imdbRating: item.rating || '8.2',
      poster: item.poster || '',
      backdrop: item.backdrop || item.poster || '',
      cover: item.cover || item.backdrop || item.poster || '',
      genre: item.genre || 'Action, Drama',
      duration: item.duration || '2h 15m',
      category: item.category || 'Hollywood Movies',
      industry: item.industry || 'Hollywood',
      language: item.isHindi ? 'Hindi' : 'Original',
      dubLanguage: item.isHindi ? 'Hindi Dubbed' : 'Original Audio',
      hasBanglaSub: !!item.hasBanglaSub,
      audioTracks: [item.isHindi ? 'Hindi Dubbed' : 'Original Audio'],
      selectedAudio: item.isHindi ? 'Hindi Dubbed' : 'Original Audio',
      streamUrl: item.streamUrl || `/api/moviebox/stream?id=${item.subjectId}&path=${item.detailPath || ''}&se=0&ep=0`,
      directStreamUrl: item.directStreamUrl || '',
      addedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      releaseDate: item.releaseDate || `${item.year || '2026'}-01-01`,
      badgeLeft: adminService.resolveHighestQualityBadge(item, null, '1080p FHD'),
      badgeRight: item.hasBanglaSub ? 'Bangla Sub' : (item.isHindi ? 'Hindi Dub' : 'Original'),
      qualities: Array.isArray(item.qualities) && item.qualities.length > 0 ? item.qualities : undefined,
      views: 3500,
      servers: Array.isArray(item.servers) && item.servers.length > 0 ? item.servers : [
        ...(item.directStreamUrl ? [{
          name: 'Server 1 (Direct Fast CDN 1080p)',
          url: item.directStreamUrl,
          quality: '1080p',
          audio: item.isHindi ? 'Hindi Dubbed' : 'Original Audio',
          isDirect: true
        }] : []),
        {
          name: 'Server 2 (HD Auto-Renewing 1080p)',
          url: item.streamUrl || `/api/moviebox/stream?id=${item.subjectId}&path=${item.detailPath || ''}&se=0&ep=0`,
          quality: '1080p',
          audio: item.isHindi ? 'Hindi Dubbed' : 'Original Audio',
          isDirect: true
        }
      ],
      captions: Array.isArray(item.captions) ? item.captions : [],
      description: item.description || '',
      isCustom: true,
      type: 'movie'
    };

    const saveResult = adminService.saveMovie(movieObj);
    if (item.addToBanglaSubtitle) adminService.addItemToSpecialSection('banglaSubtitle', movieObj.id, 'movie');
    if (item.addToFobsSpecial) adminService.addItemToSpecialSection('fobsSpecial', movieObj.id, 'movie');
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json({ success: true, item: movieObj, saveResult });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// HDHUB4U TV (hdplay4u.tv) ADMIN FEED, SEARCH, LINK EXTRACTOR & 1-CLICK IMPORTER
// ============================================================
app.get('/api/admin/hdhub4u/feed', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.getHdhub4uFeed({
      filter: req.query.filter || 'latest',
      pages: req.query.pages || 3,
      force: req.query.refresh === 'true' || req.query.force === 'true'
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/hdhub4u/search', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.searchHdhub4u(req.query.q || '', req.query.page || 1);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/hdhub4u/extract-link', adminService.authenticate, async (req, res) => {
  try {
    const { link, url, query, q } = req.body || {};
    const input = link || url || query || q || req.query.url || req.query.link;
    if (!input) {
      return res.status(400).json({ success: false, error: 'HDHub4u TV (hdplay4u.tv) link or IMDb ID is required' });
    }
    const result = await adminService.extractHdhub4uLink(input);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/hdhub4u/import', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.importHdhub4uItem(req.body || {});
    if (result && result.success) {
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// RTALLY.SITE AUTO-RENEWING STREAM/DOWNLOAD PROXY & ADMIN FEED
// ============================================================
async function handleRtallyStreamOrDownload(req, res, isDownload = false) {
  try {
    const slug = req.params.slug || req.query.slug;
    if (!slug) return res.status(400).send('Rtally slug required');
    const q = parseInt(req.query.q, 10) || 480;
    const se = parseInt(req.query.se, 10) || 1;
    const ep = parseInt(req.query.ep, 10) || 1;
    const isHead = req.method === 'HEAD';
    const rawRange = String(req.headers.range || '').trim();
    const isSuffixRange = /^bytes=-\d+$/i.test(rawRange);
    let reqStart = 0;
    let reqEnd = null;
    let hasExplicitRange = false;
    if (rawRange && !isSuffixRange) {
      const rm = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
      if (rm) {
        hasExplicitRange = true;
        reqStart = parseInt(rm[1], 10) || 0;
        if (rm[2]) reqEnd = parseInt(rm[2], 10);
      }
    }

    // For downloads, probe with a 4MB Range so upstream returns 206 + exact total size in 1 round-trip!
    const DL_PROBE_CHUNK = 8 * 1024 * 1024;
    let probeRange = rawRange;
    if (isDownload && !isHead && !isSuffixRange) {
      const probeEnd = (reqEnd !== null && reqEnd < reqStart + DL_PROBE_CHUNK)
        ? reqEnd
        : (reqStart + DL_PROBE_CHUNK - 1);
      probeRange = `bytes=${reqStart}-${probeEnd}`;
    } else if (isHead && !probeRange) {
      probeRange = 'bytes=0-0';
    }

    const { upRes, info, usedUrl } = await rtallyService.openWorkingUpstreamStream(
      slug,
      { q, se, ep },
      { range: probeRange },
      isHead ? 'GET' : 'GET'
    );

    const upStatus = upRes.statusCode || 200;
    const upHeaders = upRes.headers || {};

    if (upStatus === 416) {
      try { upRes.destroy(); } catch (_) {}
      res.writeHead(416, {
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
        'Content-Range': upHeaders['content-range'] || 'bytes */0',
        'Content-Length': '0'
      });
      return res.end();
    }
    const crHdr = String(upHeaders['content-range'] || '');
    const crM = crHdr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    const upCl = parseInt(upHeaders['content-length'], 10);
    const exactTotalLen = (crM && crM[3] !== '*')
      ? parseInt(crM[3], 10)
      : (!isNaN(upCl) && upStatus === 200 ? upCl : (info.sizeBytes > 0 ? info.sizeBytes : null));

    const etagKey = `rtally|${slug}|s${se}|e${ep}|q${info.resolution || q}|${exactTotalLen || 0}`;
    const stableEtag = `"fobs-rt-${crypto.createHash('sha1').update(etagKey).digest('hex').slice(0, 18)}"`;
    const rawCt = String(upHeaders['content-type'] || '').toLowerCase();

    const outHeaders = {
      'Accept-Ranges': 'bytes',
      'ETag': stableEtag,
      'Last-Modified': 'Wed, 01 Jan 2025 00:00:00 GMT',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, If-Range',
      'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified, X-Resolved-Resolution',
      'X-Resolved-Resolution': String(info.resolution || q),
      'X-Accel-Buffering': 'no',
      'Cache-Control': isDownload ? 'no-cache, no-transform' : 'no-store'
    };

    if (isDownload) {
      const baseTitle = req.query.title ? String(req.query.title).replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '_') : (info.filename || slug);
      const ext = (info.filename && /\.mkv$/i.test(info.filename)) || rawCt.includes('matroska') ? 'mkv' : 'mp4';
      const dlName = /\.(mp4|mkv)$/i.test(baseTitle) ? baseTitle : `${baseTitle}_${info.resolution}p.${ext}`;
      outHeaders['Content-Type'] = rawCt && !rawCt.includes('text/html') ? upHeaders['content-type'] : 'video/mp4';
      outHeaders['Content-Disposition'] = `attachment; filename="${dlName}"`;
    } else {
      outHeaders['Content-Type'] = (rawCt.includes('video/mp4') || rawCt.includes('video/webm')) ? upHeaders['content-type'] : 'video/mp4';
    }

    // Instant HEAD response with accurate Content-Length so Android DownloadManager & modals ALWAYS display exact file size!
    if (isHead) {
      try { upRes.destroy(); } catch (_) {}
      if (exactTotalLen) outHeaders['Content-Length'] = String(exactTotalLen);
      res.writeHead(200, outHeaders);
      return res.end();
    }

    // Fast 4x4MB Parallel Range Prefetch Queue for Rtally downloads!
    if (isDownload && !isSuffixRange && upStatus === 206 && exactTotalLen && exactTotalLen > 0 && usedUrl) {
      const finalEnd = (reqEnd !== null) ? Math.min(reqEnd, exactTotalLen - 1) : (exactTotalLen - 1);
      if (reqStart > finalEnd) {
        try { upRes.destroy(); } catch (_) {}
        res.writeHead(416, { ...outHeaders, 'Content-Range': `bytes */${exactTotalLen}`, 'Content-Length': '0' });
        return res.end();
      }
      const deliverLen = finalEnd - reqStart + 1;
      if (hasExplicitRange) {
        outHeaders['Content-Range'] = `bytes ${reqStart}-${finalEnd}/${exactTotalLen}`;
        res.writeHead(206, { ...outHeaders, 'Content-Length': String(deliverLen) });
      } else {
        res.writeHead(200, { ...outHeaders, 'Content-Length': String(deliverLen) });
      }
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const baseHeaders = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', 'Accept': '*/*' };
      await pipeParallelRangeDownload(
        req, res, { data: upRes, headers: upHeaders }, usedUrl, baseHeaders, null, reqStart, finalEnd, exactTotalLen
      );
      return;
    }

    // Standard streaming (player playback or non-Range fallback) with Node v22 safe cleanup
    if (upHeaders['content-length']) outHeaders['Content-Length'] = upHeaders['content-length'];
    else if (!hasExplicitRange && exactTotalLen) outHeaders['Content-Length'] = String(exactTotalLen);
    if (upHeaders['content-range']) outHeaders['Content-Range'] = upHeaders['content-range'];

    res.writeHead(upStatus, outHeaders);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    upRes.pipe(res);
    const killUp = () => { try { upRes.destroy(); } catch (_) {} };
    req.on('aborted', killUp);
    res.on('close', () => { if (!res.writableEnded) killUp(); });
    upRes.on('error', () => { try { if (!res.writableEnded) res.end(); } catch (_) {} });
  } catch (err) {
    console.error('[Rtally Proxy Error]', err.message);
    if (!res.headersSent) res.status(502).json({ success: false, error: err.message });
  }
}

app.get('/api/rtally/stream/:slug', (req, res) => handleRtallyStreamOrDownload(req, res, false));
app.get('/api/rtally/download/:slug', (req, res) => handleRtallyStreamOrDownload(req, res, true));
app.get('/api/rtally/info', async (req, res) => {
  try {
    const slug = req.query.slug || req.query.id;
    if (!slug) return res.status(400).json({ success: false, error: 'slug is required' });
    const data = await rtallyService.getRtallyMediaInfo(slug, {
      se: req.query.se || 1,
      ep: req.query.ep || 1
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/rtally/feed', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.getRtallyFeed({
      filter: req.query.filter || 'latest',
      limit: req.query.limit || 40,
      offset: req.query.offset || 0,
      force: req.query.refresh === 'true' || req.query.force === 'true'
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/rtally/search', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.searchRtally(req.query.q || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/rtally/extract-link', adminService.authenticate, async (req, res) => {
  try {
    const input = req.body?.link || req.body?.url || req.body?.slug || req.query.url;
    if (!input) return res.status(400).json({ success: false, error: 'Rtally link or slug is required' });
    const result = await adminService.extractRtallyLink(input);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/rtally/import', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.importRtallyItem(req.body || {});
    if (result && result.success) {
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// KDRAMASMAZA.NET PROXY STREAM, DOWNLOAD & ADMIN IMPORTER
// ============================================================
const kdramasmazaService = require('./services/kdramasmazaService');

async function handleKdramasmazaStreamOrDownload(req, res, isDownload = false) {
  try {
    const slug = req.params.slug;
    const se = parseInt(req.query.se || '1', 10) || 1;
    const ep = parseInt(req.query.ep || '1', 10) || 1;
    const q = parseInt(req.query.q || '720', 10) || 720;
    const isHead = req.method === 'HEAD';

    const rawRange = req.headers.range || '';
    const isSuffixRange = /^bytes=-/i.test(rawRange);
    let reqStart = 0;
    let reqEnd = null;
    let hasExplicitRange = false;
    if (rawRange && !isSuffixRange) {
      const rm = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
      if (rm) {
        hasExplicitRange = true;
        reqStart = parseInt(rm[1], 10) || 0;
        if (rm[2]) reqEnd = parseInt(rm[2], 10);
      }
    }

    const DL_PROBE_CHUNK = 8 * 1024 * 1024;
    let probeRange = rawRange;
    if (isDownload && !isHead && !isSuffixRange) {
      const probeEnd = (reqEnd !== null && reqEnd < reqStart + DL_PROBE_CHUNK)
        ? reqEnd
        : (reqStart + DL_PROBE_CHUNK - 1);
      probeRange = `bytes=${reqStart}-${probeEnd}`;
    } else if (isHead && !probeRange) {
      probeRange = 'bytes=0-0';
    }

    const { upRes, info, usedUrl } = await kdramasmazaService.openWorkingUpstreamStream(
      slug,
      { se, ep, q },
      { range: probeRange }
    );

    const upStatus = upRes.statusCode || 200;
    const upHeaders = upRes.headers || {};

    if (upStatus === 416) {
      try { upRes.destroy(); } catch (_) {}
      res.writeHead(416, {
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
        'Content-Range': upHeaders['content-range'] || 'bytes */0',
        'Content-Length': '0'
      });
      return res.end();
    }
    const crHdr = String(upHeaders['content-range'] || '');
    const crM = crHdr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    const upCl = parseInt(upHeaders['content-length'], 10);
    const exactTotalLen = (crM && crM[3] !== '*')
      ? parseInt(crM[3], 10)
      : (!isNaN(upCl) && upStatus === 200 ? upCl : null);

    const etagKey = `kdm|${slug}|s${se}|e${ep}|q${info.resolution || q}|${exactTotalLen || 0}`;
    const stableEtag = `"fobs-kdm-${crypto.createHash('sha1').update(etagKey).digest('hex').slice(0, 18)}"`;
    const rawCt = String(upHeaders['content-type'] || '').toLowerCase();

    const outHeaders = {
      'Accept-Ranges': 'bytes',
      'ETag': stableEtag,
      'Last-Modified': 'Wed, 01 Jan 2025 00:00:00 GMT',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, If-Range',
      'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified, X-Resolved-Resolution',
      'X-Resolved-Resolution': String(info.resolution || q),
      'X-Accel-Buffering': 'no',
      'Cache-Control': isDownload ? 'no-cache, no-transform' : 'public, max-age=3600'
    };

    if (isDownload) {
      const cleanBase = String(info.title || slug).replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '_').replace(/\s+/g, '_');
      const ext = (info.filename && /\.mp4$/i.test(info.filename)) ? 'mp4' : 'mkv';
      const dlName = `${cleanBase}_S${String(se).padStart(2, '0')}E${String(ep).padStart(2, '0')}_${info.resolution || q}p_FOBS_TV.${ext}`;
      outHeaders['Content-Type'] = rawCt && !rawCt.includes('text/html') ? upHeaders['content-type'] : 'video/mp4';
      outHeaders['Content-Disposition'] = `attachment; filename="${dlName}"`;
    } else {
      outHeaders['Content-Type'] = (rawCt.includes('matroska') || /\.mkv$/i.test(info.filename || ''))
        ? 'video/x-matroska'
        : ((rawCt.includes('video/mp4') || rawCt.includes('video/webm')) ? upHeaders['content-type'] : 'video/mp4');
    }

    if (isHead) {
      try { upRes.destroy(); } catch (_) {}
      if (exactTotalLen) outHeaders['Content-Length'] = String(exactTotalLen);
      res.writeHead(200, outHeaders);
      return res.end();
    }

    // Fast parallel range download (same 4x chunk engine as Rtally)
    if (isDownload && !isSuffixRange && upStatus === 206 && exactTotalLen && exactTotalLen > 0 && usedUrl) {
      const finalEnd = (reqEnd !== null) ? Math.min(reqEnd, exactTotalLen - 1) : (exactTotalLen - 1);
      if (reqStart > finalEnd) {
        try { upRes.destroy(); } catch (_) {}
        res.writeHead(416, { ...outHeaders, 'Content-Range': `bytes */${exactTotalLen}`, 'Content-Length': '0' });
        return res.end();
      }
      const deliverLen = finalEnd - reqStart + 1;
      if (hasExplicitRange) {
        outHeaders['Content-Range'] = `bytes ${reqStart}-${finalEnd}/${exactTotalLen}`;
        res.writeHead(206, { ...outHeaders, 'Content-Length': String(deliverLen) });
      } else {
        res.writeHead(200, { ...outHeaders, 'Content-Length': String(deliverLen) });
      }
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const baseHeaders = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', 'Accept': '*/*' };
      await pipeParallelRangeDownload(
        req, res, { data: upRes, headers: upHeaders }, usedUrl, baseHeaders, null, reqStart, finalEnd, exactTotalLen
      );
      return;
    }

    if (upHeaders['content-length']) outHeaders['Content-Length'] = upHeaders['content-length'];
    else if (!hasExplicitRange && exactTotalLen) outHeaders['Content-Length'] = String(exactTotalLen);
    if (upHeaders['content-range']) outHeaders['Content-Range'] = upHeaders['content-range'];

    res.writeHead(upStatus, outHeaders);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    upRes.pipe(res);
    const killUp = () => { try { upRes.destroy(); } catch (_) {} };
    req.on('aborted', killUp);
    res.on('close', () => { if (!res.writableEnded) killUp(); });
    upRes.on('error', () => { try { if (!res.writableEnded) res.end(); } catch (_) {} });
  } catch (err) {
    console.error('[KDramasMaza Proxy Error]', err.message);
    if (!res.headersSent) res.status(502).json({ success: false, error: err.message });
  }
}

app.get('/api/kdramasmaza/stream/:slug', (req, res) => handleKdramasmazaStreamOrDownload(req, res, false));
app.get('/api/kdramasmaza/download/:slug', (req, res) => handleKdramasmazaStreamOrDownload(req, res, true));

// ============================================================
// JOYA9LINKS / GDFLIX DIRECT AUTO-RENEWING STREAM & EXTRACTOR
// ============================================================
async function handleGdflixStreamOrDownload(req, res, isDownload = false) {
  try {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!fileId) return res.status(400).send('Missing fileId');
    const isHead = req.method === 'HEAD';
    const rawRange = req.headers.range || '';
    const isSuffixRange = /^bytes=-/i.test(rawRange);
    let reqStart = 0;
    let reqEnd = null;
    let hasExplicitRange = false;
    if (rawRange && !isSuffixRange) {
      const rm = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
      if (rm) {
        hasExplicitRange = true;
        reqStart = parseInt(rm[1], 10) || 0;
        if (rm[2]) reqEnd = parseInt(rm[2], 10);
      }
    }
    const DL_PROBE_CHUNK = 8 * 1024 * 1024;
    let probeRange = rawRange;
    if (isDownload && !isHead && !isSuffixRange) {
      const probeEnd = (reqEnd !== null && reqEnd < reqStart + DL_PROBE_CHUNK) ? reqEnd : (reqStart + DL_PROBE_CHUNK - 1);
      probeRange = `bytes=${reqStart}-${probeEnd}`;
    } else if (isHead && !probeRange) {
      probeRange = 'bytes=0-0';
    }

    const { upRes, info, usedUrl } = await kdramasmazaService.openDirectGdflixStream(fileId, { range: probeRange });
    const upStatus = upRes.statusCode || 200;
    const upHeaders = upRes.headers || {};

    if (upStatus === 416) {
      try { upRes.destroy(); } catch (_) {}
      res.writeHead(416, {
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
        'Content-Range': upHeaders['content-range'] || 'bytes */0',
        'Content-Length': '0'
      });
      return res.end();
    }

    const crHdr = String(upHeaders['content-range'] || '');
    const crM = crHdr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    const upCl = parseInt(upHeaders['content-length'], 10);
    const exactTotalLen = (crM && crM[3] !== '*') ? parseInt(crM[3], 10) : (!isNaN(upCl) && upStatus === 200 ? upCl : null);
    const stableEtag = `"fobs-gd-${crypto.createHash('sha1').update(`${fileId}|${exactTotalLen || 0}`).digest('hex').slice(0, 18)}"`;
    const rawCt = String(upHeaders['content-type'] || '').toLowerCase();
    const isZipArchive = rawCt.includes('zip') || /\.zip(?:\?|$)/i.test(String(usedUrl || ''));

    if (isZipArchive) {
      if (isHead) {
        try { upRes.destroy(); } catch (_) {}
        const zHead = {
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache, no-transform',
          'Content-Type': 'video/x-matroska'
        };
        if (isDownload) {
          const cleanBase = String(req.query.title || info.filename || fileId).replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '_').replace(/\s+/g, '_');
          zHead['Content-Disposition'] = `attachment; filename="${cleanBase}_FOBS_TV.mkv"`;
        }
        res.writeHead(200, zHead);
        return res.end();
      }

      // Stream-unzip inner MKV/MP4 from ZIP archive on the fly
      let zipStream = upRes;
      if (reqStart > 0 || upStatus === 206) {
        try { upRes.destroy(); } catch (_) {}
        const fullOpen = await kdramasmazaService.openDirectGdflixStream(fileId, { range: '' });
        zipStream = fullOpen.upRes;
      }

      const zHeaders = {
        'Access-Control-Allow-Origin': '*',
        'X-Accel-Buffering': 'no',
        'Cache-Control': 'no-cache, no-transform',
        'Content-Type': 'video/x-matroska'
      };
      if (isDownload) {
        const cleanBase = String(req.query.title || info.filename || fileId).replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '_').replace(/\s+/g, '_');
        zHeaders['Content-Disposition'] = `attachment; filename="${cleanBase}_FOBS_TV.mkv"`;
      }
      res.writeHead(200, zHeaders);

      let hdrBuf = Buffer.alloc(0);
      let dataOffset = -1;
      let method = 0;
      let outPipe = null;
      const cleanupZip = () => {
        try { zipStream.destroy(); } catch (_) {}
        try { if (outPipe) outPipe.destroy(); } catch (_) {}
      };
      req.on('close', cleanupZip);

      zipStream.on('data', (chunk) => {
        if (dataOffset === -1) {
          hdrBuf = Buffer.concat([hdrBuf, chunk]);
          if (hdrBuf.length < 30) return;
          if (hdrBuf.readUInt32LE(0) !== 0x04034b50) {
            cleanupZip();
            if (!res.writableEnded) res.end();
            return;
          }
          method = hdrBuf.readUInt16LE(8);
          const fnLen = hdrBuf.readUInt16LE(26);
          const exLen = hdrBuf.readUInt16LE(28);
          const totalHdr = 30 + fnLen + exLen;
          if (hdrBuf.length < totalHdr) return;
          dataOffset = totalHdr;
          const payload = hdrBuf.slice(totalHdr);
          hdrBuf = null;
          if (method === 8) {
            outPipe = require('zlib').createInflateRaw();
            outPipe.on('error', () => { if (!res.writableEnded) res.end(); });
            outPipe.pipe(res);
            if (payload.length > 0) outPipe.write(payload);
          } else {
            if (payload.length > 0) res.write(payload);
          }
        } else {
          if (outPipe) {
            if (!outPipe.write(chunk)) {
              zipStream.pause();
              outPipe.once('drain', () => zipStream.resume());
            }
          } else {
            if (!res.write(chunk)) {
              zipStream.pause();
              res.once('drain', () => zipStream.resume());
            }
          }
        }
      });
      zipStream.on('end', () => {
        if (outPipe) outPipe.end();
        else if (!res.writableEnded) res.end();
      });
      zipStream.on('error', () => {
        cleanupZip();
        if (!res.writableEnded) res.end();
      });
      return;
    }

    const outHeaders = {
      'Accept-Ranges': 'bytes',
      'ETag': stableEtag,
      'Last-Modified': 'Wed, 01 Jan 2025 00:00:00 GMT',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, If-Range',
      'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified',
      'X-Accel-Buffering': 'no',
      'Cache-Control': isDownload ? 'no-cache, no-transform' : 'public, max-age=3600'
    };

    if (isDownload) {
      const cleanBase = String(req.query.title || info.filename || fileId).replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '_').replace(/\s+/g, '_');
      const ext = (info.filename && /\.mp4$/i.test(info.filename)) ? 'mp4' : 'mkv';
      outHeaders['Content-Type'] = rawCt && !rawCt.includes('text/html') ? upHeaders['content-type'] : 'video/mp4';
      outHeaders['Content-Disposition'] = `attachment; filename="${cleanBase}_FOBS_TV.${ext}"`;
    } else {
      outHeaders['Content-Type'] = (rawCt.includes('matroska') || /\.mkv$/i.test(info.filename || ''))
        ? 'video/x-matroska'
        : ((rawCt.includes('video/mp4') || rawCt.includes('video/webm')) ? upHeaders['content-type'] : 'video/mp4');
    }

    if (isHead) {
      try { upRes.destroy(); } catch (_) {}
      if (exactTotalLen) outHeaders['Content-Length'] = String(exactTotalLen);
      res.writeHead(200, outHeaders);
      return res.end();
    }

    if (isDownload && !isSuffixRange && upStatus === 206 && exactTotalLen > 0) {
      const finalEnd = (reqEnd !== null && reqEnd < exactTotalLen) ? reqEnd : (exactTotalLen - 1);
      if (reqStart >= exactTotalLen || reqStart > finalEnd) {
        try { upRes.destroy(); } catch (_) {}
        res.writeHead(416, { 'Content-Range': `bytes */${exactTotalLen}`, 'Content-Length': '0' });
        return res.end();
      }
      outHeaders['Content-Length'] = String(finalEnd - reqStart + 1);
      if (hasExplicitRange) outHeaders['Content-Range'] = `bytes ${reqStart}-${finalEnd}/${exactTotalLen}`;
      res.writeHead(hasExplicitRange ? 206 : 200, outHeaders);
      return pipeParallelRangeDownload(req, res, usedUrl, upRes, reqStart, finalEnd, {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      });
    }

    if (upStatus === 206 && upHeaders['content-range']) {
      outHeaders['Content-Range'] = upHeaders['content-range'];
      if (upHeaders['content-length']) outHeaders['Content-Length'] = upHeaders['content-length'];
    } else if (upHeaders['content-length']) {
      outHeaders['Content-Length'] = upHeaders['content-length'];
    }
    res.writeHead(upStatus === 206 ? 206 : 200, outHeaders);
    req.on('close', () => { try { upRes.destroy(); } catch (_) {} });
    upRes.pipe(res);
  } catch (err) {
    console.error('[GDFlix Proxy Error]', err.message);
    if (!res.headersSent) res.status(502).json({ success: false, error: err.message });
  }
}

app.get('/api/gdflix/stream/:fileId', (req, res) => handleGdflixStreamOrDownload(req, res, false));
app.get('/api/gdflix/download/:fileId', (req, res) => handleGdflixStreamOrDownload(req, res, true));
app.head('/api/gdflix/download/:fileId', (req, res) => handleGdflixStreamOrDownload(req, res, true));

app.post('/api/admin/joya9/extract-link', adminService.authenticate, async (req, res) => {
  try {
    const raw = String(req.body?.link || req.body?.url || '').trim();
    if (!raw) return res.status(400).json({ success: false, error: 'Joya9Links or GDFlix URL is required' });

    let entries = [];
    const directGd = raw.match(/gdflix\.(?:vip|io|dad)\/file\/([a-zA-Z0-9_-]+)/i);
    if (/joya9links\.com\/view\//i.test(raw)) {
      const pageRes = await axios.get(raw, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 12000
      });
      const html = String(pageRes.data || '');
      const gdRe = /href=["'](https?:\/\/(?:new\d*\.)?gdflix\.[^"']+\/file\/([a-zA-Z0-9_-]+))["']/gi;
      const seen = new Set();
      let m;
      while ((m = gdRe.exec(html)) !== null) {
        const fId = m[2];
        if (seen.has(fId)) continue;
        seen.add(fId);
        const before = html.slice(Math.max(0, m.index - 400), m.index);
        const pMatches = [...before.matchAll(/<p[^>]*>([^<]+)<\/p>/gi)];
        const label = pMatches.length ? pMatches[pMatches.length - 1][1].trim() : '';
        const epM = label.match(/(?:Episode|Ep|E)\s*0*(\d+)/i);
        const qM = label.match(/(\d{3,4})p/i);
        entries.push({
          fileId: fId,
          gdUrl: m[1],
          label,
          episodeNumber: epM ? parseInt(epM[1], 10) : 0,
          resolution: qM ? parseInt(qM[1], 10) : 1080
        });
      }
    } else if (directGd) {
      entries.push({ fileId: directGd[1], gdUrl: raw, label: '', episodeNumber: 1, resolution: 1080 });
    }

    if (entries.length === 0) {
      return res.status(404).json({ success: false, error: 'No GDFlix links found on this page' });
    }

    const firstResolved = await kdramasmazaService.resolveGdflixUrl(`https://gdflix.vip/file/${entries[0].fileId}`);
    const fname = String(firstResolved.filename || '').replace(/\.[^.]+$/, '');
    const seasonM = fname.match(/S0*(\d+)\s*E0*\d+/i) || fname.match(/Season\s*0*(\d+)/i);
    const seasonNumber = seasonM ? parseInt(seasonM[1], 10) : 1;
    const isSeries = entries.length > 1 || /S\d+E\d+|Episode/i.test(fname + ' ' + entries[0].label);
    const yearM = fname.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearM ? yearM[1] : '2026';
    const isBangla = /bengali|bangla|bongobd/i.test(fname);
    const isHindi = /\bhindi\b/i.test(fname);
    const isUrdu = /\burdu\b/i.test(fname);

    let baseTitle = fname
      .replace(/^[a-z0-9.-]+\.com-/i, '')
      .replace(/\(?\b(?:19|20)\d{2}\)?/g, ' ')
      .replace(/S0*\d+\s*E0*\d+/gi, ' ')
      .replace(/Season\s*0*\d+/gi, ' ')
      .replace(/\b(?:Bengali|Bangla|Hindi|Urdu|English|Dual\s*Audio|Dubbed|ORG|BongoBD|WEB-DL|WEBRip|HDRip|BluRay|H264|x264|x265|HEVC|AAC|10bit|480p|720p|1080p|2160p)\b/gi, ' ')
      .replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Joya9 Title';

    const content = getContentData();
    const pool = isSeries ? (content.series || []) : (content.movies || []);

    const BANG_TO_TMDB_ALIASES = [
      [/ananta\s*(?:b|v)halobasha/i, 'Kara Sevda'],
      [/sultan\s*salahuddin/i, 'Salahuddin Ayyubi'],
      [/kurulus\s*osman/i, 'Kurulus Osman'],
      [/dirilis\s*ertugrul/i, 'Dirilis Ertugrul'],
      [/alparslan/i, 'Alparslan Buyuk Selcuklu'],
      [/barbaros/i, 'Barbaroslar'],
      [/destan/i, 'Destan'],
      [/yali\s*capkini/i, 'Yali Capkini'],
      [/kizilcik\s*serbeti/i, 'Kizilcik Serbeti'],
      [/uzak\s*sehir/i, 'Uzak Sehir'],
      [/esref\s*ruya/i, 'Esref Ruya']
    ];

    const searchTmdbBest = async (q) => {
      try {
        const tmdbRes = await axios.get('https://api.themoviedb.org/3/search/multi', {
          params: { api_key: TMDB_API_KEY, query: q, include_adult: false, page: 1 },
          timeout: 6000
        });
        const list = (tmdbRes.data?.results || []).filter(x => x && (x.media_type === 'movie' || x.media_type === 'tv'));
        return list.find(x => isSeries ? x.media_type === 'tv' : x.media_type === 'movie') || list[0] || null;
      } catch (_) { return null; }
    };

    let tmdbMatch = await searchTmdbBest(baseTitle);
    if (!tmdbMatch) {
      for (const [rx, alias] of BANG_TO_TMDB_ALIASES) {
        if (rx.test(baseTitle)) {
          tmdbMatch = await searchTmdbBest(alias);
          if (tmdbMatch) break;
        }
      }
    }

    let fallbackPoster = '';
    let fallbackBackdrop = '';
    if (!tmdbMatch || !tmdbMatch.poster_path) {
      const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const bNorm = norm(baseTitle);
      const localMatch = [...(content.series || []), ...(content.movies || [])].find(x => {
        if (!x || !x.poster) return false;
        const xt = norm(x.title);
        return xt.includes(bNorm) || (bNorm.includes('ananta') && /endless love|kara sevda/i.test(x.title || ''));
      });
      if (localMatch && localMatch.poster) {
        fallbackPoster = localMatch.poster;
        fallbackBackdrop = localMatch.backdrop || localMatch.poster;
      }
    }

    if ((!tmdbMatch || !tmdbMatch.poster_path) && !fallbackPoster) {
      try {
        const bingRes = await axios.get('https://www.bing.com/images/search', {
          params: { q: `${baseTitle} ${isSeries ? 'series' : 'movie'} poster` },
          timeout: 6000,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        const m = String(bingRes.data || '').match(/murl&quot;:&quot;(https?:\/\/[^&"]+\.(?:jpg|jpeg|png|webp)[^&"]*)/i);
        if (m && m[1]) fallbackPoster = m[1];
      } catch (_) {}
    }

    const finalBase = tmdbMatch ? (tmdbMatch.name || tmdbMatch.title || baseTitle) : baseTitle;
    const suffix = isBangla ? ' [Bangla]' : (isUrdu ? ' [Urdu]' : (isHindi ? ' [Hindi]' : ''));
    const displayTitle = `${finalBase}${suffix}`;
    const langLabel = isBangla ? 'Bangla' : (isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'Original'));

    entries.forEach((e, idx) => {
      if (!e.episodeNumber) e.episodeNumber = entries.length - idx;
    });
    entries.sort((a, b) => a.episodeNumber - b.episodeNumber);

    const slug = finalBase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + (suffix ? `-${langLabel.toLowerCase()}` : '');
    const id = `gdflix-${isSeries ? 's' : 'm'}-${slug}`;
    const normTitle = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const baseNorm = normTitle(finalBase);
    const existing = pool.find(x => x && (
      x.id === id ||
      normTitle(x.title) === normTitle(displayTitle) ||
      (baseNorm.length >= 5 && normTitle(x.title).includes(baseNorm))
    ));

    res.json({
      success: true,
      item: {
        id,
        title: displayTitle,
        baseTitle: finalBase,
        type: isSeries ? 'series' : 'movie',
        seasonNumber,
        year: (tmdbMatch && (tmdbMatch.first_air_date || tmdbMatch.release_date)) ? String(tmdbMatch.first_air_date || tmdbMatch.release_date).slice(0, 4) : year,
        rating: tmdbMatch?.vote_average ? Number(tmdbMatch.vote_average).toFixed(1) : '8.0',
        poster: tmdbMatch?.poster_path ? `https://image.tmdb.org/t/p/w500${tmdbMatch.poster_path}` : fallbackPoster,
        backdrop: tmdbMatch?.backdrop_path ? `https://image.tmdb.org/t/p/w780${tmdbMatch.backdrop_path}` : (tmdbMatch?.poster_path ? `https://image.tmdb.org/t/p/w500${tmdbMatch.poster_path}` : (fallbackBackdrop || fallbackPoster)),
        description: tmdbMatch?.overview || '',
        country: tmdbMatch?.original_language === 'tr' ? 'Turkey' : (tmdbMatch?.original_language === 'ko' ? 'South Korea' : 'International'),
        category: isSeries ? (isBangla ? 'Turkish (Bangla Dubbed) Series' : 'Web Series') : 'Movies',
        language: langLabel,
        isBangla,
        isHindi,
        isUrdu,
        episodes: entries,
        alreadyAdded: existing ? { existingId: existing.id, existingTitle: existing.title } : null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/joya9/import', adminService.authenticate, async (req, res) => {
  try {
    const b = req.body || {};
    const episodes = Array.isArray(b.episodes) ? b.episodes : [];
    if (!b.title || episodes.length === 0) {
      return res.status(400).json({ success: false, error: 'Title and at least 1 GDFlix episode/file are required' });
    }
    const isSeries = b.type !== 'movie';
    const seasonNum = parseInt(b.seasonNumber || '1', 10) || 1;
    const rawLang = String(b.language || '');
    const isBng = /bangla|bengali/i.test(rawLang) || !!b.isBangla;
    const isUrd = /urdu/i.test(rawLang) || !!b.isUrdu;
    const isHin = /hindi/i.test(rawLang) || !!b.isHindi;
    const cleanLang = isBng ? 'Bangla' : (isUrd ? 'Urdu' : (isHin ? 'Hindi' : 'Original'));
    const audioTrack = isBng ? 'Bangla Dub' : (isUrd ? 'Urdu Dub' : (isHin ? 'Hindi Dub' : 'Original Audio'));
    const nowIso = new Date().toISOString();
    const d = getContentData();
    const listKey = isSeries ? 'series' : 'movies';
    if (!Array.isArray(d[listKey])) d[listKey] = [];

    const itemId = String(b.id || `gdflix-${isSeries ? 's' : 'm'}-${Date.now()}`);
    const existingIdx = d[listKey].findIndex(x => x && x.id === itemId);
    const replaceTargetId = b.alreadyAdded && b.alreadyAdded.existingId ? String(b.alreadyAdded.existingId) : '';
    const mappedEps = episodes.map((ep, idx) => {
      const epNum = parseInt(ep.episodeNumber || (idx + 1), 10) || (idx + 1);
      const streamUrl = `/api/gdflix/stream/${ep.fileId}`;
      const resLabel = `${ep.resolution || 1080}p`;
      return {
        id: `${itemId}_s${seasonNum}_e${epNum}`,
        episodeNumber: epNum,
        seasonNumber: seasonNum,
        title: `Episode ${epNum}`,
        streamUrl,
        servers: [{ name: `Server 1 (${resLabel} Auto-Renewing)`, url: streamUrl, quality: resLabel, audio: audioTrack, isDirect: true }]
      };
    });

    let finalSeasons = [{ seasonNumber: seasonNum, title: `Season ${seasonNum}`, name: `Season ${seasonNum}`, episodes: mappedEps }];
    if (isSeries && existingIdx >= 0 && !b.replaceExisting) {
      const prevSeasons = Array.isArray(d[listKey][existingIdx].seasons) ? [...d[listKey][existingIdx].seasons] : [];
      const sIdx = prevSeasons.findIndex(s => Number(s.seasonNumber) === seasonNum);
      if (sIdx >= 0) prevSeasons[sIdx] = finalSeasons[0];
      else prevSeasons.push(finalSeasons[0]);
      prevSeasons.sort((a, b2) => Number(a.seasonNumber) - Number(b2.seasonNumber));
      finalSeasons = prevSeasons;
    }

    const totalEpisodes = finalSeasons.reduce((acc, s) => acc + (s.episodes?.length || 0), 0);
    const newItem = {
      id: itemId,
      title: String(b.title).trim(),
      year: String(b.year || '2026'),
      rating: String(b.rating || '8.0'),
      imdbRating: String(b.rating || '8.0'),
      poster: b.poster || '',
      backdrop: b.backdrop || b.poster || '',
      cover: b.poster || '',
      description: b.description || '',
      country: b.country || 'Turkey',
      genre: b.genre || 'Drama',
      category: b.category || (isSeries ? 'Web Series' : 'Movies'),
      language: cleanLang,
      audioTracks: [audioTrack],
      isBangla: isBng,
      isHindi: isHin,
      isUrdu: isUrd,
      isCustom: true,
      addedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastEpisodeAddedAt: nowIso,
      type: isSeries ? 'series' : 'movie',
      ...(isSeries ? { seasons: finalSeasons, totalEpisodes } : {
        streamUrl: mappedEps[0].streamUrl,
        servers: mappedEps[0].servers
      })
    };

    d[listKey] = d[listKey].filter(x => x && x.id !== itemId && (!b.replaceExisting || !replaceTargetId || x.id !== replaceTargetId));
    d[listKey].unshift(newItem);
    d._catalogVersion = Date.now();
    adminService.writeContent(d);
    invalidateContentApiCache();

    res.json({ success: true, item: newItem });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
app.get('/api/kdramasmaza/image', async (req, res) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !/^https:\/\/kdramasmaza\.net\//i.test(rawUrl)) {
      return res.status(400).send('Invalid image URL');
    }
    const resp = await axios.get(rawUrl, {
      responseType: 'arraybuffer',
      timeout: 12000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    res.setHeader('Content-Type', resp.headers['content-type'] || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(Buffer.from(resp.data));
  } catch (_) {
    res.status(502).send('Image proxy failed');
  }
});

app.get('/api/admin/kdramasmaza/feed', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.getKdramasmazaFeed({
      filter: req.query.filter || 'latest',
      limit: req.query.limit || 24,
      force: req.query.refresh === 'true' || req.query.force === 'true'
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/kdramasmaza/search', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.searchKdramasmaza(req.query.q || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/kdramasmaza/import', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.importKdramasmazaItem(req.body || {});
    if (result && result.success) {
      _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// SpeedoStream Link Extractor & 1-Click Importer (speedostream1.com)
function extractSpeedoIdFromInput(input) {
  const raw = String(input || '').trim();
  const m = raw.match(/(?:embed-|\/api\/speedo\/|speedostream\d*\.[a-z]+\/(?:embed-)?)([a-zA-Z0-9]{6,24})/i);
  if (m) return m[1];
  if (/^[a-zA-Z0-9]{8,20}$/.test(raw)) return raw;
  return '';
}

app.post('/api/admin/speedo/extract-link', adminService.authenticate, async (req, res) => {
  try {
    const raw = (req.body && (req.body.link || req.body.url)) || '';
    const speedoId = extractSpeedoIdFromInput(raw);
    if (!speedoId) {
      return res.status(400).json({ success: false, error: 'Valid SpeedoStream link or ID is required (e.g. https://speedostream1.com/mjuwfxxx28g3.html)' });
    }

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://prmovies.moe/'
    };
    const [pageRes, embedRes] = await Promise.all([
      axios.get(`https://speedostream1.com/${speedoId}.html`, { headers, timeout: 12000 }).catch(() => ({ data: '' })),
      axios.get(`https://speedostream1.com/embed-${speedoId}.html`, { headers, timeout: 12000 })
    ]);

    const embedHtml = String(embedRes.data || '');
    const m3u8Match = embedHtml.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i);
    if (!m3u8Match) {
      return res.status(404).json({ success: false, error: 'No playable .m3u8 stream found in this SpeedoStream link' });
    }
    _speedoMasterCache.set(speedoId, { masterUrl: m3u8Match[0], expiresAt: Date.now() + 30 * 60 * 1000 });

    const pageHtml = String(pageRes.data || '');
    const titleM = pageHtml.match(/<title>([^<]+)<\/title>/i);
    let rawTitle = (titleM ? titleM[1] : '')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, '&')
      .trim();

    const isHindi = /\bhindi\b/i.test(rawTitle);
    const isBangla = /\bbangla|bengali\b/i.test(rawTitle);
    const isUrdu = /\burdu\b/i.test(rawTitle);
    const yearM = rawTitle.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearM ? yearM[1] : '2026';

    let baseTitle = rawTitle
      .replace(/^Watch\s+/i, '')
      .replace(/^Prmovies\s+/i, '')
      .replace(/\[.*?\]|\{.*?\}|\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
      .replace(/\b(?:Hindi|Bangla|Bengali|Urdu|English|Tamil|Telugu|Dual\s*Audio|Multi\s*Audio)\s*(?:Dubbed|Dub|Org|Line)?\b/gi, ' ')
      .replace(/\b(?:480p|720p|1080p|2160p|4K|HD|FHD|HQ|CAMRip|CAM|PreDVD|DVDRip|WEBRip|WEB-DL|HDRip|BluRay|HDTS|TS|TC|x264|x265|HEVC|10bit|ESub|MSub|UNCUT|Extended|Clean|Full\s*Movie|Full\s*Series)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || `Speedo Title ${speedoId}`;

    let tmdbMatch = null;
    try {
      const tmdbRes = await axios.get('https://api.themoviedb.org/3/search/multi', {
        params: { api_key: TMDB_API_KEY, query: baseTitle, include_adult: false, page: 1 },
        timeout: 6000
      });
      const list = (tmdbRes.data?.results || []).filter(x => x && (x.media_type === 'movie' || x.media_type === 'tv'));
      tmdbMatch = list.find(x => String((x.first_air_date || x.release_date || '')).startsWith(year)) || list[0] || null;
      if (!tmdbMatch && baseTitle.includes(':')) {
        const shortQ = baseTitle.split(':')[0].trim();
        const r2 = await axios.get('https://api.themoviedb.org/3/search/multi', {
          params: { api_key: TMDB_API_KEY, query: shortQ, include_adult: false, page: 1 },
          timeout: 6000
        });
        const l2 = (r2.data?.results || []).filter(x => x && (x.media_type === 'movie' || x.media_type === 'tv'));
        tmdbMatch = l2[0] || null;
      }
    } catch (_) {}

    let mbFallback = null;
    if (!tmdbMatch || !tmdbMatch.poster_path) {
      try {
        const mbRes = await movieboxService.search(baseTitle, 1);
        const mbList = Array.isArray(mbRes?.items) ? mbRes.items : (Array.isArray(mbRes) ? mbRes : []);
        mbFallback = mbList[0] || null;
      } catch (_) {}
    }

    const isTv = tmdbMatch ? tmdbMatch.media_type === 'tv' : (mbFallback ? mbFallback.type === 'series' : false);
    const finalBase = tmdbMatch ? (tmdbMatch.name || tmdbMatch.title || baseTitle) : (mbFallback?.title ? String(mbFallback.title).replace(/\[.*?\]/g, '').trim() : baseTitle);
    const audioSuffix = isBangla ? ' [Bangla]' : (isUrdu ? ' [Urdu]' : (isHindi ? ' [Hindi]' : ''));
    const displayTitle = `${finalBase}${audioSuffix}`;
    const langLabel = isBangla ? 'Bangla' : (isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'Original'));

    const content = getContentData();
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const pool = isTv ? (content.series || []) : (content.movies || []);
    const existingMatches = pool.filter(x => norm(x.title) === norm(displayTitle) || String(x.id || '').includes(speedoId));

    const finalPoster = tmdbMatch?.poster_path
      ? `https://image.tmdb.org/t/p/w500${tmdbMatch.poster_path}`
      : (mbFallback?.poster || '');
    const finalBackdrop = tmdbMatch?.backdrop_path
      ? `https://image.tmdb.org/t/p/w780${tmdbMatch.backdrop_path}`
      : (mbFallback?.backdrop || finalPoster);

    res.json({
      success: true,
      item: {
        speedoId,
        id: `speedo-${isTv ? 's' : 'm'}-${speedoId}`,
        title: displayTitle,
        baseTitle: finalBase,
        type: isTv ? 'series' : 'movie',
        year: (tmdbMatch && (tmdbMatch.first_air_date || tmdbMatch.release_date)) ? String(tmdbMatch.first_air_date || tmdbMatch.release_date).slice(0, 4) : (mbFallback?.year || year),
        rating: tmdbMatch?.vote_average ? Number(tmdbMatch.vote_average).toFixed(1) : (mbFallback?.rating || '8.0'),
        poster: finalPoster,
        backdrop: finalBackdrop,
        description: tmdbMatch?.overview || mbFallback?.description || '',
        country: tmdbMatch?.original_language === 'ko' ? 'South Korea' : (tmdbMatch?.original_language === 'zh' ? 'China' : (tmdbMatch?.original_language === 'tr' ? 'Turkey' : 'International')),
        category: isTv ? (isHindi ? 'Korean (Dubbed) Series' : 'Web Series') : (isHindi ? 'Hindi Dubbed Movies' : 'Movies'),
        language: langLabel,
        isHindi,
        streamUrl: `/api/speedo/${speedoId}.m3u8`,
        alreadyAdded: existingMatches.length > 0,
        existingCount: existingMatches.length
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/speedo/import', adminService.authenticate, async (req, res) => {
  try {
    const b = req.body || {};
    const speedoId = extractSpeedoIdFromInput(b.speedoId || b.streamUrl || b.link);
    if (!speedoId || !b.title) {
      return res.status(400).json({ success: false, error: 'Valid speedoId and title are required' });
    }
    const isSeries = b.type !== 'movie';
    const streamPath = `/api/speedo/${speedoId}.m3u8`;
    const audioTrack = b.language === 'Bangla' ? 'Bangla Dub' : (b.language === 'Urdu' ? 'Urdu Dub' : (b.language === 'Hindi' || b.isHindi ? 'Hindi Dub' : 'Original Audio'));
    const d = getContentData();
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const listKey = isSeries ? 'series' : 'movies';
    if (!Array.isArray(d[listKey])) d[listKey] = [];
    const removedIds = [];

    if (b.replaceExisting) {
      for (const x of d[listKey]) {
        if (x && x.id && x.id !== `speedo-${isSeries ? 's' : 'm'}-${speedoId}` && norm(x.title) === norm(b.title)) {
          removedIds.push(x.id);
        }
      }
      d[listKey] = d[listKey].filter(x => !removedIds.includes(x.id) && x.id !== `speedo-${isSeries ? 's' : 'm'}-${speedoId}`);
    } else {
      d[listKey] = d[listKey].filter(x => x.id !== `speedo-${isSeries ? 's' : 'm'}-${speedoId}`);
    }

    const nowIso = new Date().toISOString();
    const newItem = {
      id: `speedo-${isSeries ? 's' : 'm'}-${speedoId}`,
      title: String(b.title).trim(),
      year: String(b.year || '2026'),
      rating: String(b.rating || '8.0'),
      imdbRating: String(b.rating || '8.0'),
      poster: b.poster || '',
      backdrop: b.backdrop || b.poster || '',
      cover: b.poster || '',
      description: b.description || '',
      country: b.country || 'South Korea',
      genre: b.genre || 'Drama',
      category: b.category || (isSeries ? 'Web Series' : 'Movies'),
      language: b.language || (b.isHindi ? 'Hindi' : 'Original'),
      audioTracks: [audioTrack],
      isHindi: !!(b.isHindi || b.language === 'Hindi'),
      isCustom: true,
      addedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      type: isSeries ? 'series' : 'movie',
      ...(isSeries ? {
        seasons: [{
          seasonNumber: 1,
          title: 'Season 1',
          episodes: [{
            id: `speedo-s-${speedoId}_s1_e1`,
            episodeNumber: 1,
            seasonNumber: 1,
            title: `Full ${audioTrack} (720p HD)`,
            streamUrl: streamPath,
            streamType: 'hls',
            servers: [{ name: 'Server 1 (720p HD Auto-Renewing)', url: streamPath, quality: '720p', audio: audioTrack, isDirect: true }]
          }]
        }],
        totalEpisodes: 1
      } : {
        streamUrl: streamPath,
        streamType: 'hls',
        servers: [{ name: 'Server 1 (720p HD Auto-Renewing)', url: streamPath, quality: '720p', audio: audioTrack, isDirect: true }]
      })
    };

    d[listKey].unshift(newItem);
    const newVer = Date.now();
    d._catalogVersion = newVer;
    adminService.writeContent(d, removedIds.length ? { deletedIds: removedIds } : {});
    invalidateContentApiCache();

    res.json({ success: true, item: newItem });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Unified Auto-Detect for Add Movie & Add Series Modals
app.get('/api/admin/auto-detect', adminService.authenticate, async (req, res) => {
  try {
    const { q, type, subjectId, detailPath } = req.query;
    if (!q && !subjectId) return res.status(400).json({ success: false, error: 'Query or Subject ID is required' });
    const result = await adminService.autoDetectMedia(q || '', type || 'movie', subjectId || '', detailPath || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// High-Speed Cached Image Proxy for slow CDNs (e.g. pbcdnw.aoneroom.com)
// Uses RAM LRU + Shared Disk Cache (across all PM2 workers) + In-Flight Coalescing
const imageProxyCache = new Map();
const imageProxyInFlight = new Map();
const IMAGE_CACHE_DIR = path.join(__dirname, 'data', 'image_cache');
const imageProxyAgent = new https.Agent({ keepAlive: true, maxSockets: 48, family: 4, rejectUnauthorized: false });

app.get('/api/proxy/image', async (req, res) => {
  const rawUrl = req.query.url;
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return res.status(400).send('Valid URL required');

  const sendCached = (buffer, contentType) => {
    res.set('Content-Type', contentType || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=2592000, immutable');
    return res.send(buffer);
  };

  if (imageProxyCache.has(rawUrl)) {
    const cached = imageProxyCache.get(rawUrl);
    return sendCached(cached.buffer, cached.contentType);
  }

  const hash = crypto.createHash('md5').update(rawUrl).digest('hex');
  const diskBin = path.join(IMAGE_CACHE_DIR, `${hash}.bin`);
  const diskMeta = path.join(IMAGE_CACHE_DIR, `${hash}.json`);

  try {
    if (fs.existsSync(diskBin) && fs.existsSync(diskMeta)) {
      const meta = JSON.parse(fs.readFileSync(diskMeta, 'utf8'));
      const buffer = fs.readFileSync(diskBin);
      if (imageProxyCache.size > 1000) {
        imageProxyCache.delete(imageProxyCache.keys().next().value);
      }
      imageProxyCache.set(rawUrl, { buffer, contentType: meta.contentType || 'image/jpeg' });
      return sendCached(buffer, meta.contentType);
    }
  } catch (_) { }

  try {
    let fetchPromise = imageProxyInFlight.get(rawUrl);
    if (!fetchPromise) {
      fetchPromise = (async () => {
        const response = await axios.get(rawUrl, {
          responseType: 'arraybuffer',
          timeout: 5000,
          httpsAgent: imageProxyAgent,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Referer': 'https://moviebox.ph/'
          }
        });
        const contentType = response.headers['content-type'] || 'image/jpeg';
        const buffer = Buffer.from(response.data);
        if (imageProxyCache.size > 1000) {
          imageProxyCache.delete(imageProxyCache.keys().next().value);
        }
        imageProxyCache.set(rawUrl, { buffer, contentType });
        try {
          if (!fs.existsSync(IMAGE_CACHE_DIR)) fs.mkdirSync(IMAGE_CACHE_DIR, { recursive: true });
          fs.writeFileSync(diskBin, buffer);
          fs.writeFileSync(diskMeta, JSON.stringify({ contentType }));
        } catch (_) { }
        return { buffer, contentType };
      })();
      imageProxyInFlight.set(rawUrl, fetchPromise);
    }

    const result = await fetchPromise;
    imageProxyInFlight.delete(rawUrl);
    return sendCached(result.buffer, result.contentType);
  } catch (_) {
    imageProxyInFlight.delete(rawUrl);
    res.redirect(rawUrl);
  }
});

// Update Media Views Count
app.post('/api/admin/media/:id/views', adminService.authenticate, (req, res) => {
  try {
    const { views } = req.body;
    const result = adminService.updateMediaViews(req.params.id, views);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Movie CRUD
// 1-Click Stream & Playback Repair
app.post('/api/admin/repair-streams', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.repairAllPlaybackStreams();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Featured Spotlight Management
app.get('/api/admin/featured', adminService.authenticate, (req, res) => {
  try {
    const featured = adminService.getFeatured();
    res.json({ success: true, featured });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/featured', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.setFeatured(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/movie', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.saveMovie(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/movie/:id', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteMovie(req.params.id);
    if (typeof invalidateContentApiCache === 'function') invalidateContentApiCache();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Series CRUD
app.post('/api/admin/series', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.saveSeries(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/series/:id', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteSeries(req.params.id);
    if (typeof invalidateContentApiCache === 'function') invalidateContentApiCache();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Live TV CRUD
app.post('/api/admin/channel', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.saveChannel(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/channel/:id', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteChannel(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// User Media Requests Management
app.get('/api/admin/requests', adminService.authenticate, (req, res) => {
  res.json(adminService.getRequests());
});

app.post('/api/admin/requests/:id/status', adminService.authenticate, (req, res) => {
  try {
    const { status } = req.body;
    const result = adminService.updateRequestStatus(req.params.id, status);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/requests/:id/warn-fb', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.warnRequestFbPost(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// System Broadcast Notifications Management
app.get('/api/admin/notifications', adminService.authenticate, (req, res) => {
  res.json(adminService.getNotifications());
});

app.post('/api/admin/notifications', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.saveNotification(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/notifications/:id', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteNotification(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Toggle Popup active on/off
app.patch('/api/admin/notifications/:id/toggle-popup', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.toggleNotificationPopup(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// RUNNING NOTICE ADMIN ENDPOINTS
// ==========================================
app.get('/api/admin/running-notices', adminService.authenticate, (req, res) => {
  res.json(adminService.getRunningNotices());
});

app.post('/api/admin/running-notices', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.saveRunningNotice(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/running-notices/:id', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteRunningNotice(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/running-notices/:id/toggle', adminService.authenticate, (req, res) => {
  try {
    const forced = (req.body && req.body.isActive !== undefined) ? req.body.isActive : null;
    const result = adminService.toggleRunningNotice(req.params.id, forced);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin reply to a running notice comment
app.post('/api/admin/running-notices/:id/comments/:commentId/reply', adminService.authenticate, (req, res) => {
  try {
    const { reply, author } = req.body;
    if (!reply) return res.status(400).json({ success: false, error: 'Reply text is required' });
    const result = adminService.addRunningNoticeCommentReply(req.params.id, req.params.commentId, reply, author);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin delete a running notice comment
app.delete('/api/admin/running-notices/:id/comments/:commentId', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteRunningNoticeComment(req.params.id, req.params.commentId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete comment on announcement
app.delete('/api/admin/notifications/:id/comments/:commentId', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.deleteNotificationComment(req.params.id, req.params.commentId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin view who reacted (likes & dislikes) on an announcement
app.get('/api/admin/notifications/:id/reactions', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.getNotificationReactions(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin view comments with full reaction details (who liked/disliked each comment)
app.get('/api/admin/notifications/:id/comments', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.getAdminNotificationComments(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin reply to an announcement comment
app.post('/api/admin/notifications/:id/comments/:commentId/reply', adminService.authenticate, (req, res) => {
  try {
    const { reply, author } = req.body;
    if (!reply) return res.status(400).json({ success: false, error: 'Reply text is required' });
    const result = adminService.addNotificationCommentReply(req.params.id, req.params.commentId, reply, author);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get all media user comments & reviews across app
app.get('/api/admin/comments', adminService.authenticate, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 150;
    const comments = await dbService.getAllMediaComments(limit);

    // Attach media titles for convenient admin display
    const content = adminService.readContent();
    const mediaMap = new Map();
    (content.movies || []).forEach(m => mediaMap.set(String(m.id), m.title));
    (content.series || []).forEach(s => mediaMap.set(String(s.id), s.title));

    const enriched = comments.map(c => ({
      ...c,
      mediaTitle: mediaMap.get(String(c.mediaId)) || c.mediaTitle || `Media #${c.mediaId}`
    }));

    res.json({ success: true, comments: enriched, total: enriched.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete media comment
app.delete('/api/admin/comments/:mediaId/:commentId', adminService.authenticate, async (req, res) => {
  try {
    const result = await dbService.deleteMediaComment(req.params.mediaId, req.params.commentId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin reply to a media comment
app.post('/api/admin/comments/:mediaId/:commentId/reply', adminService.authenticate, async (req, res) => {
  try {
    const { reply, author } = req.body;
    if (!reply) return res.status(400).json({ success: false, error: 'Reply text is required' });
    const result = await dbService.addMediaCommentReply(req.params.mediaId, req.params.commentId, reply, author);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});


// Sync Series Episodes from MovieBox
app.post('/api/admin/series/sync', adminService.authenticate, async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) return res.status(400).json({ success: false, error: 'Series ID is required' });
    const result = await adminService.syncSeriesEpisodes(id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Auto-Sync All Series in Database
// Trigger 15-Minute CDN Auto-Refresh manually
app.all('/api/admin/refresh-cdn', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.refreshAllCdnTokens();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/series/sync-all', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.autoSyncAllSeries();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Sync Ongoing Series from Ongoing Tracker Panel (updates new episodes & adds ongoing titles)
app.post('/api/admin/ongoing/sync', adminService.authenticate, async (req, res) => {
  try {
    const syncRes = await adminService.autoSyncAllSeries().catch(() => ({ updatedCount: 0 }));
    const content = adminService.readContent();
    const curOng = adminService.getOngoingRankings() || [];
    const ongSet = new Set(curOng.map(o => String(o.id)));
    let addedCount = 0;

    // Add any series marked isOngoing=true in catalog that isn't yet in ongoing.json
    for (const s of (content.series || [])) {
      if (s && s.isOngoing === true && !ongSet.has(String(s.id))) {
        const eps = (s.seasons || []).reduce((a, se) => a + (se.episodes?.length || 0), 0);
        curOng.unshift({
          id: s.id,
          badgeLeft: 'Ongoing',
          badgeRight: s.isHindi ? 'Hindi' : (s.dubLanguage || 'Original Audio'),
          badgeBottom: eps > 0 ? `${eps} Episodes` : 'Ongoing'
        });
        ongSet.add(String(s.id));
        addedCount++;
      }
    }

    // Refresh episode counts on existing ongoing items
    const seriesMap = new Map((content.series || []).map(s => [String(s.id), s]));
    const refreshedOng = curOng.map(o => {
      const s = seriesMap.get(String(o.id));
      if (!s) return o;
      const eps = (s.seasons || []).reduce((a, se) => a + (se.episodes?.length || 0), 0);
      return {
        ...o,
        badgeBottom: eps > 0 ? `${eps} Episodes` : (o.badgeBottom || 'Ongoing')
      };
    });
    adminService.saveOngoingRankings(refreshedOng);
    invalidateContentApiCache();

    res.json({
      success: true,
      updatedEpisodesSeries: syncRes?.updatedCount || 0,
      addedOngoing: addedCount,
      totalOngoing: refreshedOng.length
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 20-Minute Automated MovieBox Latest Release Importer APIs
app.get('/api/admin/auto-import/status', adminService.authenticate, (req, res) => {
  try {
    res.json({ success: true, ...autoImportService.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/auto-import/settings', adminService.authenticate, (req, res) => {
  try {
    const status = autoImportService.updateSettings(req.body || {});
    res.json({ success: true, ...status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/auto-import/run', adminService.authenticate, async (req, res) => {
  try {
    const result = await autoImportService.runSync({ manual: true });
    res.json({ success: true, result, ...autoImportService.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/auto-import/items', adminService.authenticate, (req, res) => {
  try {
    res.json({ success: true, items: autoImportService.getAutoImportedItems() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// USER SUBTITLE SYNC & DONATION ACTIVITY LOGS
// ==========================================
const ACTIVITY_LOG_FILE = path.join(__dirname, 'data', 'user_activity_logs.json');
function readActivityLogs() {
  try {
    if (fs.existsSync(ACTIVITY_LOG_FILE)) {
      const d = JSON.parse(fs.readFileSync(ACTIVITY_LOG_FILE, 'utf8'));
      return {
        autoSync: Array.isArray(d.autoSync) ? d.autoSync : [],
        manualSync: Array.isArray(d.manualSync) ? d.manualSync : [],
        donation: Array.isArray(d.donation) ? d.donation : []
      };
    }
  } catch (_) { }
  return { autoSync: [], manualSync: [], donation: [] };
}
function writeActivityLogs(data) {
  try {
    fs.writeFileSync(ACTIVITY_LOG_FILE, JSON.stringify({
      autoSync: (data.autoSync || []).slice(0, 500),
      manualSync: (data.manualSync || []).slice(0, 500),
      donation: (data.donation || []).slice(0, 500)
    }, null, 2), 'utf8');
  } catch (_) { }
}

// ============================================================
// CLOUD SUBTITLE SYNC OFFSETS (Shared across ALL users permanently!)
// Whenever ANY user runs Auto Sync or Manual Sync, the exact offset is
// saved to data/subtitle_sync_offsets.local.json so the next user gets it!
// ============================================================
const SUB_SYNC_OFFSETS_FILE = path.join(__dirname, 'data', 'subtitle_sync_offsets.local.json');

function readSubSyncOffsets() {
  try {
    if (fs.existsSync(SUB_SYNC_OFFSETS_FILE)) {
      const d = JSON.parse(fs.readFileSync(SUB_SYNC_OFFSETS_FILE, 'utf8'));
      return (d && typeof d === 'object') ? d : {};
    }
  } catch (_) {}
  return {};
}

function saveSubSyncOffsetEntry({ mediaId, season = 0, episode = 0, lang = 'bn', offsetSeconds = 0, syncScale = 1.0, syncType = 'manual', userName = 'Viewer' }) {
  const cleanId = String(mediaId || '').trim();
  if (!cleanId) return null;
  const se = parseInt(season, 10) || 0;
  const ep = parseInt(episode, 10) || 0;
  const lng = String(lang || 'bn').toLowerCase().slice(0, 8);
  const off = Number(Number(offsetSeconds || 0).toFixed(2));
  const scl = (Number(syncScale) >= 0.5 && Number(syncScale) <= 2.0) ? Number(Number(syncScale).toFixed(4)) : 1.0;
  const map = readSubSyncOffsets();
  const entry = {
    mediaId: cleanId,
    season: se,
    episode: ep,
    lang: lng,
    offsetSeconds: off,
    syncScale: scl,
    syncType: syncType === 'auto' ? 'auto' : 'manual',
    updatedBy: String(userName || 'Viewer').slice(0, 60),
    updatedAt: new Date().toISOString()
  };
  map[`${cleanId}_s${se}_e${ep}_${lng}`] = entry;
  map[`${cleanId}_s${se}_e${ep}`] = entry;
  try {
    fs.writeFileSync(SUB_SYNC_OFFSETS_FILE, JSON.stringify(map, null, 2));
  } catch (_) {}
  return entry;
}

app.get('/api/subtitles/sync-offset', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cleanId = String(req.query.mediaId || '').trim();
  if (!cleanId) return res.json({ success: true, found: false });
  const se = parseInt(req.query.season, 10) || 0;
  const ep = parseInt(req.query.episode, 10) || 0;
  const lng = String(req.query.lang || 'bn').toLowerCase().slice(0, 8);
  const map = readSubSyncOffsets();
  const hit = map[`${cleanId}_s${se}_e${ep}_${lng}`] || map[`${cleanId}_s${se}_e${ep}`] || null;
  if (!hit) return res.json({ success: true, found: false });
  return res.json({ success: true, found: true, ...hit });
});

app.post('/api/subtitles/sync-offset', (req, res) => {
  try {
    const b = req.body || {};
    const saved = saveSubSyncOffsetEntry({
      mediaId: b.mediaId,
      season: b.season,
      episode: b.episode,
      lang: b.lang || b.langCode || 'bn',
      offsetSeconds: b.offsetSeconds,
      syncScale: b.syncScale,
      syncType: b.syncType || 'manual',
      userName: b.userName || 'Viewer'
    });
    if (!saved) return res.status(400).json({ success: false, error: 'mediaId required' });
    return res.json({ success: true, ...saved });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/activity/sync-log', (req, res) => {
  try {
    const b = req.body || {};
    const syncType = b.syncType === 'auto' ? 'auto' : 'manual';
    const entry = {
      id: `slog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      syncType,
      userName: String(b.userName || b.name || 'Guest Viewer').slice(0, 80),
      userEmail: String(b.userEmail || b.email || '').slice(0, 120),
      deviceId: String(b.deviceId || '').slice(0, 80),
      mediaId: String(b.mediaId || ''),
      title: String(b.title || 'Unknown Title').slice(0, 160),
      season: parseInt(b.season, 10) || 0,
      episode: parseInt(b.episode, 10) || 0,
      offsetSeconds: Number(Number(b.offsetSeconds || 0).toFixed(2)),
      status: String(b.status || 'synced'),
      at: new Date().toISOString()
    };
    const logs = readActivityLogs();
    if (syncType === 'auto') logs.autoSync.unshift(entry);
    else logs.manualSync.unshift(entry);
    writeActivityLogs(logs);
    // Also persist offset in cloud so the NEXT user automatically gets this synced timing!
    if (entry.mediaId) {
      saveSubSyncOffsetEntry({
        mediaId: entry.mediaId,
        season: entry.season,
        episode: entry.episode,
        lang: b.lang || b.langCode || 'bn',
        offsetSeconds: entry.offsetSeconds,
        syncScale: b.syncScale,
        syncType,
        userName: entry.userName
      });
    }
    res.json({ success: true, entry });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/activity/donation-log', (req, res) => {
  try {
    const b = req.body || {};
    const entry = {
      id: `dlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      action: String(b.action || 'click_donation'),
      userName: String(b.userName || b.name || 'Guest Viewer').slice(0, 80),
      userEmail: String(b.userEmail || b.email || '').slice(0, 120),
      deviceId: String(b.deviceId || '').slice(0, 80),
      mediaTitle: String(b.mediaTitle || '').slice(0, 160),
      at: new Date().toISOString()
    };
    const logs = readActivityLogs();
    logs.donation.unshift(entry);
    writeActivityLogs(logs);
    res.json({ success: true, entry });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/activity/sync-logs', adminService.authenticate, (req, res) => {
  const logs = readActivityLogs();
  res.json({ success: true, autoLogs: logs.autoSync, manualLogs: logs.manualSync });
});

app.get('/api/admin/activity/donation-logs', adminService.authenticate, (req, res) => {
  const logs = readActivityLogs();
  res.json({ success: true, logs: logs.donation });
});

app.post('/api/admin/auto-import/trending', adminService.authenticate, (req, res) => {
  try {
    const { id, type } = req.body || {};
    if (!id) return res.status(400).json({ success: false, error: 'id is required' });
    const listType = type === 'series' ? 'series' : 'movies';
    adminService.insertIntoCuratedTrending(id, listType, 1);
    _contentApiCache = { payload: null, etag: null, timestamp: 0 };
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// NEW ADMIN & APP CONTROL ENDPOINTS
// ==========================================

// Public App Settings (used by mobile app & web player)
app.get('/api/app-settings', (req, res) => {
  try {
    const data = adminService.getAppSettings();
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin App Settings CRUD
app.get('/api/admin/app-settings', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.getAppSettings();
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/app-settings', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.saveAppSettings(req.body);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Series Episodes Studio
app.get('/api/admin/series/:id', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.getSeriesDetails(req.params.id);
    res.json(data);
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/series/:id/episodes', adminService.authenticate, (req, res) => {
  try {
    const { seasons } = req.body;
    const data = adminService.saveSeriesEpisodes(req.params.id, seasons);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Check & Sync New Episodes for Series
app.get('/api/admin/series/:id/check-updates', adminService.authenticate, async (req, res) => {
  try {
    const data = await adminService.checkSeriesUpdates(req.params.id);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/series/:id/sync-new-episodes', adminService.authenticate, async (req, res) => {
  try {
    let episodes = req.body?.episodes;
    if (!episodes && typeof req.body === 'string') {
      try { episodes = JSON.parse(req.body).episodes || JSON.parse(req.body); } catch (_) { }
    }
    if (!episodes && Array.isArray(req.body)) {
      episodes = req.body;
    }
    const data = await adminService.syncNewSeriesEpisodes(req.params.id, episodes);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Ultra-lightweight (<1ms, 30 bytes) Catalog Version endpoint for instant live app sync
app.get('/api/catalog-version', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const v = typeof adminService.getCatalogVersion === 'function' ? adminService.getCatalogVersion() : String(Date.now());
  res.json({ v });
});

// 100% Dynamic Auto-Updating Live Sports Matches (Countdown Timer + Live Scores + Fresh Streams)
app.get('/api/mbsports/matches', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    const matches = await liveTvService.getMovieBoxLiveSports();
    res.json({ success: true, matches, serverTime: Date.now() });
  } catch (err) {
    res.status(500).json({ success: false, matches: [], error: err.message });
  }
});

app.get('/api/mbsports/stream/:matchId', async (req, res) => {
  try {
    const info = await liveTvService.getMovieBoxSportStream(req.params.matchId);
    res.json(info);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Full Famelack Live TV Catalog (176+ countries, ~6,750+ direct .m3u8 channels)
app.get('/api/livetv/famelack', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=300');
    const force = req.query.refresh === '1';
    const catalog = await liveTvService.getFamelackCatalog(force);
    res.json({ success: true, ...catalog });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message, countries: [], categories: [], channels: [] });
  }
});

// Admin Upcoming Releases CRUD
app.get('/api/admin/upcoming', adminService.authenticate, async (req, res) => {
  try {
    const data = adminService.getUpcoming();
    let bookingsMap = {};
    try { bookingsMap = await dbService.getAllBookings(); } catch (_) {}
    const enriched = (data || []).map(u => ({
      ...u,
      bookingsCount: bookingsMap[u.id] || 0
    }));
    res.json({ success: true, upcoming: enriched });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Auto-Sync Coming Soon dynamically from MovieBox
app.post('/api/admin/upcoming/sync-moviebox', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.syncComingSoonFromMovieBox();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Background auto-sync MovieBox Coming Soon (every 6h) + Latest Feed (every 15m) — worker 0 only so cluster workers never race
if (!process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0') {
  setTimeout(() => {
    adminService.getLatestMovieBoxAdditions({ refresh: 'true' }).catch(() => {});
  }, 30000);
  setInterval(() => {
    adminService.getLatestMovieBoxAdditions({ refresh: 'true' }).catch(() => {});
  }, 15 * 60 * 1000);

  setTimeout(() => {
    adminService.syncComingSoonFromMovieBox().catch(() => {});
  }, 45000);
  setInterval(() => {
    adminService.syncComingSoonFromMovieBox().catch(() => {});
  }, 6 * 60 * 60 * 1000);
}

// Admin Upcoming Pre-Bookings User Tracker
app.get('/api/admin/upcoming/:id/bookings', adminService.authenticate, async (req, res) => {
  try {
    const detail = await dbService.getMediaBookingsDetailed(req.params.id);
    res.json({ success: true, id: req.params.id, ...detail });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Mark Coming Soon as Released -> Notify ALL booked users + Remove from Coming Soon immediately!
app.post('/api/admin/upcoming/:id/release', adminService.authenticate, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const upcomingList = adminService.getUpcoming() || [];
    const item = upcomingList.find(u => u && String(u.id) === id);
    const title = (req.body && req.body.title) || (item && item.title) || id;
    const customMsg = (req.body && req.body.message && String(req.body.message).trim()) || '';

    // 1. Gather all unique booked users for this Coming Soon item
    const detail = await dbService.getMediaBookingsDetailed(id);
    const records = Array.isArray(detail.records) ? detail.records : [];
    const seenUsers = new Set();
    let notifiedUsers = 0;

    for (const r of records) {
      const uid = String(r.userId || '').trim();
      const email = String(r.email || '').trim().toLowerCase();
      const primaryTarget = (uid && uid !== 'anonymous') ? uid : email;
      if (!primaryTarget) continue;
      const dedupeKey = email || primaryTarget.toLowerCase();
      if (seenUsers.has(dedupeKey)) continue;
      seenUsers.add(dedupeKey);

      const extraTargets = [email, uid].filter(x => x && x !== 'anonymous' && x !== primaryTarget);
      const sent = dbService.sendUserAlert(primaryTarget, {
        extraTargets,
        targetName: r.name || 'Viewer',
        title: `🎉 রিলিজ হয়ে গেছে: ${title}`,
        message: customMsg || `আপনার বুকিং করা "${title}" এখন FOBS TV-তে রিলিজ হয়ে গেছে! এখনই অ্যাপে গিয়ে উপভোগ করুন।`,
        type: 'success'
      });
      if (sent) notifiedUsers++;
    }

    // 2. Permanently remove from Coming Soon (instant tombstone + catalog_version bump)
    adminService.deleteUpcoming(id);

    res.json({
      success: true,
      id,
      title,
      totalBookings: detail.totalCount || records.length,
      notifiedUsers,
      message: `🎉 "${title}" Coming Soon থেকে বাদ দেওয়া হয়েছে এবং বুকিং করা ${notifiedUsers} জন ইউজারকে রিলিজ নোটিফিকেশন পাঠানো হয়েছে!`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Public Full Media Info Endpoint (used by Player Info Sheet for full synopsis & cast)
app.get('/api/media-info/:type/:id', (req, res) => {
  try {
    const type = String(req.params.type || '').toLowerCase();
    const id = String(req.params.id || '').trim();
    const data = getContentData();
    const list = type === 'series' ? (data.series || []) : (data.movies || []);
    let item = list.find(x => x && (String(x.id) === id || String(x.subjectId) === id));
    if (!item) {
      const other = type === 'series' ? (data.movies || []) : (data.series || []);
      item = other.find(x => x && (String(x.id) === id || String(x.subjectId) === id));
    }
    if (!item) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({
      ok: true,
      id: item.id,
      title: item.title,
      type: item.type || type,
      year: item.year || '',
      rating: item.imdbRating || item.rating || '',
      country: item.country || item.countryName || item.industry || '',
      genre: Array.isArray(item.genres) ? item.genres.join(', ') : (item.genre || item.genres || ''),
      language: item.dubLanguage || item.language || '',
      duration: item.duration || '',
      seasonsCount: item.seasonsCount || (Array.isArray(item.seasons) ? item.seasons.length : 0),
      episodesCount: item.episodesCount || item.totalEpisodes || (Array.isArray(item.episodes) ? item.episodes.length : 0),
      seasons: Array.isArray(item.seasons) ? item.seasons.map(s => ({
        seasonNumber: s.seasonNumber || s.season || 1,
        episodesCount: s.episodesCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)
      })) : [],
      tmdbTotalSeasons: item.tmdbTotalSeasons || 0,
      tmdbSeasonSummary: item.tmdbSeasonSummary || '',
      tmdbLastAired: item.tmdbLastAired || '',
      tmdbStatus: item.tmdbStatus || '',
      poster: item.poster || item.cover || '',
      backdrop: item.backdrop || item.poster || '',
      description: item.description || item.overview || '',
      cast: item.cast || []
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/upcoming', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.saveUpcoming(req.body);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/upcoming/:id', adminService.authenticate, (req, res) => {
  try {
    const data = adminService.deleteUpcoming(req.params.id);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Database Full Backup Download & Restore
app.get('/api/admin/backup/download', adminService.authenticate, (req, res) => {
  try {
    const catalog = adminService.getBackupCatalog();
    const filename = `fobs_tv_catalog_backup_${new Date().toISOString().split('T')[0]}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(catalog, null, 2));
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/backup/restore', adminService.authenticate, (req, res) => {
  try {
    const result = adminService.restoreBackupCatalog(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 1-Click Trigger VPS Deployment from Admin
app.post('/api/admin/deploy-vps', adminService.authenticate, async (req, res) => {
  try {
    const result = await adminService.triggerVpsDeploy();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Bilibili.tv Dynamic MPEG-DASH MPD Manifest Resolver
const _biliMpdCache = new Map();
function buildBiliMpdXml(playurl) {
  const durSec = ((playurl.duration || 2400000) / 1000).toFixed(3);
  const escXml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const videoReps = playurl.video
    .filter(v => v.video_resource && v.video_resource.url && v.video_resource.segment_base)
    .map((v, i) => {
      const vr = v.video_resource;
      const sb = vr.segment_base;
      return `
      <Representation id="v_${vr.quality || i}" mimeType="${escXml(vr.mime_type || 'video/mp4')}" codecs="${escXml(vr.codecs || 'avc1.640028')}" width="${vr.width || 1280}" height="${vr.height || 720}" bandwidth="${vr.bandwidth || 400000}" startWithSAP="${vr.start_with_sap || 1}">
        <BaseURL>${escXml(vr.url)}</BaseURL>
        <SegmentBase indexRange="${escXml(sb.index_range)}">
          <Initialization range="${escXml(sb.range)}"/>
        </SegmentBase>
      </Representation>`;
    }).join('');
  const audioList = Array.isArray(playurl.audio_resource) ? playurl.audio_resource : [];
  const bestAudio = audioList
    .filter(a => a.url && a.segment_base)
    .sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0];
  const audioSet = bestAudio ? `
    <AdaptationSet mimeType="${escXml(bestAudio.mime_type || 'audio/mp4')}" contentType="audio" segmentAlignment="true" subsegmentAlignment="true" subsegmentStartsWithSAP="1">
      <Representation id="a_${bestAudio.quality || 0}" codecs="${escXml(bestAudio.codecs || 'mp4a.40.2')}" bandwidth="${bestAudio.bandwidth || 96000}" startWithSAP="${bestAudio.start_with_sap || 1}">
        <BaseURL>${escXml(bestAudio.url)}</BaseURL>
        <SegmentBase indexRange="${escXml(bestAudio.segment_base.index_range)}">
          <Initialization range="${escXml(bestAudio.segment_base.range)}"/>
        </SegmentBase>
      </Representation>
    </AdaptationSet>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT${durSec}S" minBufferTime="PT2.0S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">
  <Period duration="PT${durSec}S">
    <AdaptationSet mimeType="video/mp4" contentType="video" segmentAlignment="true" subsegmentAlignment="true" subsegmentStartsWithSAP="1">${videoReps}
    </AdaptationSet>${audioSet}
  </Period>
</MPD>`;
}

app.post('/api/bili/build-mpd', (req, res) => {
  try {
    const playurl = req.body?.playurl;
    if (!playurl || !Array.isArray(playurl.video) || playurl.video.length === 0) {
      return res.status(400).json({ ok: false, error: 'Invalid playurl' });
    }
    const key = 'bili_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const mpd = buildBiliMpdXml(playurl);
    const os = require('os');
    const tmpFile = path.join(os.tmpdir(), `${key}.mpd`);
    fs.writeFileSync(tmpFile, mpd, 'utf8');
    _biliMpdCache.set(key, { mpd, exp: Date.now() + 6 * 3600 * 1000 });
    res.json({ ok: true, mpdPath: `/api/bili/cached-mpd/${key}.mpd` });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/bili/cached-mpd/:filename', (req, res) => {
  const key = String(req.params.filename || '').replace(/\.mpd$/i, '').replace(/[^a-zA-Z0-9_]/g, '');
  if (!key) return res.status(404).send('Invalid MPD key');
  const os = require('os');
  const tmpFile = path.join(os.tmpdir(), `${key}.mpd`);
  let mpd = null;
  if (fs.existsSync(tmpFile)) {
    try { mpd = fs.readFileSync(tmpFile, 'utf8'); } catch (_) { }
  } else {
    const entry = _biliMpdCache.get(key);
    if (entry && Date.now() <= entry.exp) mpd = entry.mpd;
  }
  if (!mpd) {
    return res.status(404).send('MPD expired');
  }
  applySafeCorsHeaders(req, res);
  res.setHeader('Content-Type', 'application/dash+xml');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(mpd);
});

app.get('/api/bili/manifest.mpd', async (req, res) => {
  try {
    const aid = String(req.query.aid || '').replace(/[^0-9]/g, '');
    if (!aid) return res.status(400).send('Missing aid');
    const qn = String(req.query.qn || '64');
    const apiUrl = `https://api.bilibili.tv/intl/gateway/web/playurl?s_locale=en_US&platform=web&aid=${aid}&qn=${qn}`;
    const r = await axios.get(apiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': `https://www.bilibili.tv/en/video/${aid}`,
        'Origin': 'https://www.bilibili.tv',
        'Accept': 'application/json, text/plain, */*'
      },
      timeout: 12000
    });
    const playurl = r.data?.data?.playurl;
    if (!playurl || !Array.isArray(playurl.video) || playurl.video.length === 0) {
      return res.status(404).send(`Bilibili stream unavailable (${r.data?.code}: ${r.data?.message || 'empty'})`);
    }
    const mpd = buildBiliMpdXml(playurl);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/dash+xml');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(mpd);
  } catch (err) {
    res.status(500).send('Bilibili MPD error: ' + err.message);
  }
});

// SpeedoStream Dynamic HLS Proxy (/api/speedo/:id.m3u8)
app.get('/api/speedo/playlist.m3u8', async (req, res) => {
  try {
    const targetUrl = String(req.query.url || '');
    if (!targetUrl.startsWith('http')) return res.status(400).send('Invalid url');
    const r = await axios.get(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://speedostream1.com/'
      },
      timeout: 12000
    });
    const baseUrl = targetUrl.substring(0, targetUrl.lastIndexOf('/') + 1);
    const rewritten = String(r.data || '').split('\n').map(line => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_, u) => {
          const abs = u.startsWith('http') ? u : new URL(u, baseUrl).href;
          return `URI="/api/speedo/seg?url=${encodeURIComponent(abs)}"`;
        });
      }
      const abs = t.startsWith('http') ? t : new URL(t, baseUrl).href;
      return `/api/speedo/seg?url=${encodeURIComponent(abs)}`;
    }).join('\n');
    applySafeCorsHeaders(req, res);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(rewritten);
  } catch (err) {
    res.status(500).send('Speedo playlist error: ' + err.message);
  }
});

app.get('/api/speedo/seg', async (req, res) => {
  try {
    const targetUrl = String(req.query.url || '');
    if (!targetUrl.startsWith('http')) return res.status(400).send('Invalid url');
    const r = await axios.get(targetUrl, {
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://speedostream1.com/'
      },
      timeout: 20000
    });
    applySafeCorsHeaders(req, res);
    if (r.headers['content-type']) res.setHeader('Content-Type', r.headers['content-type']);
    if (r.headers['content-length']) res.setHeader('Content-Length', r.headers['content-length']);
    r.data.pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(502).send('Segment error');
  }
});

const _speedoMasterCache = new Map();
const _speedoInfoCache = new Map();

async function getSpeedoMasterData(rawId) {
  const id = String(rawId || '').replace(/\.m3u8$/i, '').replace(/[^a-zA-Z0-9]/g, '');
  if (!id) throw new Error('Missing Speedo id');
  let masterUrl = '';
  const cached = _speedoMasterCache.get(id);
  if (cached && cached.expiresAt > Date.now()) {
    masterUrl = cached.masterUrl;
  } else {
    const embedRes = await axios.get(`https://speedostream1.com/embed-${id}.html`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://prmovies.moe/'
      },
      timeout: 12000
    });
    const m = String(embedRes.data || '').match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i);
    if (!m) throw new Error('Speedo stream not found');
    masterUrl = m[0];
    _speedoMasterCache.set(id, { masterUrl, expiresAt: Date.now() + 30 * 60 * 1000 });
  }
  const masterRes = await axios.get(masterUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Referer': 'https://speedostream1.com/'
    },
    timeout: 12000
  });
  const baseUrl = masterUrl.substring(0, masterUrl.lastIndexOf('/') + 1);
  const lines = String(masterRes.data || '').split('\n');
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith('#EXT-X-STREAM-INF:')) {
      const bwM = t.match(/BANDWIDTH=(\d+)/i);
      const resM = t.match(/RESOLUTION=\d+x(\d+)/i);
      const nextUrl = (lines[i + 1] || '').trim();
      if (nextUrl && !nextUrl.startsWith('#')) {
        const abs = nextUrl.startsWith('http') ? nextUrl : new URL(nextUrl, baseUrl).href;
        variants.push({
          resolution: resM ? parseInt(resM[1], 10) : 720,
          bandwidth: bwM ? parseInt(bwM[1], 10) : 900000,
          url: abs
        });
      }
    }
  }
  return { id, masterUrl, baseUrl, rawMaster: String(masterRes.data || ''), variants };
}

app.get('/api/speedo/info/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').replace(/\.m3u8$/i, '').replace(/[^a-zA-Z0-9]/g, '');
    if (!id) return res.status(400).json({ success: false, error: 'Missing id' });
    const cached = _speedoInfoCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.payload);
    }
    const data = await getSpeedoMasterData(id);
    const variants = data.variants.length > 0 ? data.variants : [{ resolution: 720, bandwidth: 950000, url: data.masterUrl }];
    const sampleUrl = variants[variants.length - 1].url;
    const plRes = await axios.get(sampleUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://speedostream1.com/' },
      timeout: 12000
    });
    let durationSec = 0;
    const durRe = /#EXTINF:([\d.]+)/g;
    let dm;
    while ((dm = durRe.exec(String(plRes.data || ''))) !== null) {
      durationSec += parseFloat(dm[1]) || 0;
    }
    const qualities = variants.map(v => {
      const bytes = durationSec > 0 ? Math.round((v.bandwidth * durationSec) / 8) : 0;
      const mb = bytes > 0 ? (bytes / (1024 * 1024)) : 0;
      const sizeText = mb >= 1024 ? `~${(mb / 1024).toFixed(2)} GB` : (mb > 0 ? `~${Math.round(mb)} MB` : 'HD');
      return { resolution: v.resolution, sizeBytes: bytes, sizeText };
    }).sort((a, b) => a.resolution - b.resolution);
    const payload = { success: true, id, durationSec: Math.round(durationSec), qualities };
    _speedoInfoCache.set(id, { payload, expiresAt: Date.now() + 30 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

async function handleSpeedoDownload(req, res) {
  try {
    const id = String(req.params.id || '').replace(/\.m3u8$/i, '').replace(/[^a-zA-Z0-9]/g, '');
    if (!id) return res.status(400).send('Missing id');
    const reqQ = parseInt(req.query.q || req.query.resolution || '720', 10) || 720;
    const rawTitle = String(req.query.title || `Speedo_${id}`).replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_').trim();
    const safeFilename = `${rawTitle.replace(/\s+/g, '_')}_FOBS_TV.mp4`;

    const data = await getSpeedoMasterData(id);
    const variants = [...data.variants].sort((a, b) => a.resolution - b.resolution);
    const chosen = variants.find(v => v.resolution === reqQ)
      || variants.sort((a, b) => Math.abs(a.resolution - reqQ) - Math.abs(b.resolution - reqQ))[0]
      || { url: data.masterUrl };

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') return res.status(200).end();

    req.setTimeout(3600000);
    res.setTimeout(3600000);
    const localPlaylist = `http://127.0.0.1:${PORT}/api/speedo/playlist.m3u8?url=${encodeURIComponent(chosen.url)}`;
    const { spawn } = require('child_process');
    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', localPlaylist,
      '-c', 'copy', '-bsf:a', 'aac_adtstoasc',
      '-movflags', 'frag_keyframe+empty_moov',
      '-f', 'mp4', 'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    ff.stdout.pipe(res);
    let errBuf = '';
    ff.stderr.on('data', chunk => { if (errBuf.length < 1000) errBuf += chunk.toString(); });
    ff.on('error', err => {
      if (!res.headersSent) res.status(500).send('FFmpeg error: ' + err.message);
      else res.end();
    });
    ff.on('close', code => {
      if (code !== 0 && errBuf && !res.headersSent) {
        res.status(502).send('Stream remux error: ' + errBuf);
      }
    });
    res.on('close', () => {
      try { ff.kill('SIGKILL'); } catch (_) {}
    });
  } catch (err) {
    if (!res.headersSent) res.status(500).send('Speedo download error: ' + err.message);
  }
}

app.get('/api/speedo/download/:id', handleSpeedoDownload);
app.head('/api/speedo/download/:id', handleSpeedoDownload);

app.get('/api/speedo/:id', async (req, res) => {
  try {
    const data = await getSpeedoMasterData(req.params.id);
    const rewritten = data.rawMaster.split('\n').map(line => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return line;
      const abs = t.startsWith('http') ? t : new URL(t, data.baseUrl).href;
      return `/api/speedo/playlist.m3u8?url=${encodeURIComponent(abs)}`;
    }).join('\n');
    applySafeCorsHeaders(req, res);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(rewritten);
  } catch (err) {
    res.status(err.message === 'Speedo stream not found' ? 404 : 500).send('Speedo master error: ' + err.message);
  }
});

// One-Click / Webhook Auto-Deploy to VPS
app.all('/api/deploy', (req, res) => {
  const secret = req.query.secret || req.body?.secret || req.headers['x-deploy-secret'];
  if (secret !== 'fobs_deploy_2026') {
    return res.status(403).json({ success: false, error: 'Unauthorized secret' });
  }

  const { exec } = require('child_process');
  console.log('🚀 Triggering automated git pull & PM2 restart...');
  exec('git fetch origin main && git reset --hard origin/main && node scripts/restore_custom_catalog.js && ([ -f data/content.local.json ] || cp -f data/content.json data/content.local.json) && cp -f data/content.json data/content.backup.json', { cwd: __dirname }, (error, stdout, stderr) => {
    if (error) {
      console.error('❌ Deploy execution error:', error.message);
      if (!res.headersSent) res.status(500).json({ success: false, error: error.message, stderr, stdout });
      return;
    }
    console.log('✅ Deploy output:\n', stdout);
    try { movieboxService.invalidateCache(); subtitleService.cache.clear(); } catch (_) { }
    if (!res.headersSent) res.json({ success: true, message: 'Deploy completed successfully', stdout, stderr });
    setTimeout(() => {
      exec('pm2 reload all || pm2 restart all || true', { cwd: __dirname }, () => {
        setTimeout(() => process.exit(0), 400);
      });
    }, 800);
  });
});

// Automated 1-Hour MovieBox Sync Engine is disabled as requested by user
// Content will only be synced when explicitly requested
// syncService.startHourlySyncTimer();

app.listen(PORT, () => {
  console.log(`🎬 FOBS TV Streaming App running at http://localhost:${PORT}`);
});

if (isPrimaryWorker) setTimeout(async () => {
  try {
    const res = await adminService.hydrateCatalogFromMongo();
    if (res && res.changed > 0) {
      invalidateContentApiCache();
      console.log(`[MongoHydrate] ✓ Restored/synced ${res.changed} items (+${res.addedMovies}M, +${res.addedSeries}S)`);
    }
  } catch (e) {
    console.warn('[MongoHydrate] warning:', e.message);
  }
}, 2500);


// ============================================================
// AUTOMATIC CDN TOKEN AUTO-REFRESH WORKER (DISABLED - ON-DEMAND AUTO-RENEW ACTIVE)
// Streams are dynamically renewed on-demand via /api/moviebox/stream.
// Automatic multi-hour batch cycles are disabled to prevent database overwrite race conditions.
// ============================================================

// Pre-seed MovieBox importer regional & trending feeds for instantaneous admin tab browsing
if (isPrimaryWorker) setTimeout(async () => {
  try {
    console.log('[MovieBox Feeds] ⚡ Pre-seeding regional & dubbed feeds into memory...');
    const feeds = ['kdrama-hindi', 'cdrama-hindi', 'turkish-hindi', 'bollywood', 'anime', 'trending', 'all'];
    for (const f of feeds) {
      try {
        await adminService.getMovieBoxRecent(f, false);
      } catch (_) { }
    }
    console.log('[MovieBox Feeds] ✓ All regional & dubbed feeds cached and ready.');
  } catch (e) {
    console.error('[MovieBox Feeds] Pre-seed warning:', e.message);
  }
}, 1000);

// In-Memory Active Stream Token Keeper + Top-15 First-Chunk RAM Pre-Warmer
setInterval(async () => {
  try {
    for (const [cacheKey, entry] of movieboxStreamCache.entries()) {
      const url = entry?.media?.streamUrl;
      if (url && isMovieBoxUrlExpired(url, 45 * 60 * 1000)) {
        const m = cacheKey.match(/^(.+)_s(\d+)_e(\d+)$/);
        if (!m) continue;
        try {
          const fresh = await movieboxService.resolveMedia(m[1], '', parseInt(m[2], 10), parseInt(m[3], 10), { forceRefresh: true });
          if (fresh && fresh.streamUrl) {
            setValidCachedMovieBoxMedia(cacheKey, fresh);
            if (typeof prefetchFirstChunk === 'function') {
              const h = crypto.createHash('md5').update(fresh.streamUrl.split('?')[0]).digest('hex');
              prefetchFirstChunk(fresh.streamUrl, { 'Referer': 'https://movieboxapp.in/', 'Origin': 'https://movieboxapp.in' }, h).catch(() => { });
            }
          }
        } catch (_) { }
      }
    }
  } catch (_) { }
}, 15 * 60 * 1000);

setTimeout(async () => {
  try {
    const c = getContentData();
    const hot = [...(c.series || []).slice(0, 8), ...(c.movies || []).slice(0, 7)];
    for (const item of hot) {
      const sid = item.subjectId || String(item.id || '').replace(/^mb-[s|m]-/, '');
      if (!sid) continue;
      const isSer = item.type === 'series' || (item.id || '').startsWith('mb-s-');
      const se = isSer ? 1 : 0;
      const ep = isSer ? 1 : 0;
      const ck = `${sid}_s${se}_e${ep}`;
      try {
        let media = getValidCachedMovieBoxMedia(ck);
        if (!media) {
          media = await movieboxService.resolveMedia(sid, item.detailPath || '', se, ep);
          if (media && media.streamUrl) setValidCachedMovieBoxMedia(ck, media);
        }
        if (media && media.streamUrl && typeof prefetchFirstChunk === 'function') {
          const h = crypto.createHash('md5').update(media.streamUrl.split('?')[0]).digest('hex');
          prefetchFirstChunk(media.streamUrl, { 'Referer': 'https://movieboxapp.in/', 'Origin': 'https://movieboxapp.in' }, h).catch(() => { });
        }
      } catch (_) { }
    }
  } catch (_) { }
}, 5000);

// Pre-warm /api/content?lite=1 cache per worker 2.5s after boot so first user hits ~25ms instead of 3.8s
setTimeout(() => {
  try {
    const http = require('http');
    http.get(`http://127.0.0.1:${PORT}/api/content?lite=1`, { headers: { 'Accept-Encoding': 'gzip' } }, r => r.resume()).on('error', () => {});
  } catch (_) {}
}, 2500);

module.exports = app;
