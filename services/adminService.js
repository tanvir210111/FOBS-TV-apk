const axios = require('axios');
/**
 * FOBS TV - Web Admin Panel Service
 * Secure management for Content, MovieBox Recent Importer, Live TV, Views & User Requests
 */

const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const movieboxService = require('./movieboxService');
const hdhub4uService = require('./hdhub4uService');
const rtallyService = require('./rtallyService');
const kdramasmazaService = require('./kdramasmazaService');
const dbService = require('./dbService');

const CONTENT_FILE = path.join(__dirname, '..', 'data', 'content.json');
const CONTENT_BACKUP_FILE = path.join(__dirname, '..', 'data', 'content.backup.json');
const CONTENT_LOCAL_FILE = path.join(__dirname, '..', 'data', 'content.local.json');
const VIEWS_FILE = path.join(__dirname, '..', 'data', 'views.json');
const REQUESTS_FILE = path.join(__dirname, '..', 'data', 'requests.json');
const NOTIFICATIONS_FILE = path.join(__dirname, '..', 'data', 'notifications.json');
const NOTIFICATIONS_LOCAL_FILE = path.join(__dirname, '..', 'data', 'notifications.local.json');
const RUNNING_NOTICES_FILE = path.join(__dirname, '..', 'data', 'running_notices.json');
const RUNNING_NOTICES_LOCAL_FILE = path.join(__dirname, '..', 'data', 'running_notices.local.json');
const REQUESTS_LOCAL_FILE = path.join(__dirname, '..', 'data', 'requests.local.json');
const VIEWS_LOCAL_FILE = path.join(__dirname, '..', 'data', 'views.local.json');
const CUSTOM_CATALOG_FILE = path.join(__dirname, '..', 'data', 'custom_catalog.local.json');
const CUSTOM_CATALOG_BACKUP = path.join(__dirname, '..', 'data', 'custom_catalog.backup.json');
const DELETED_IDS_FILE = path.join(__dirname, '..', 'data', 'deleted_ids.local.json');
const RECENT_UPSERTS_FILE = path.join(__dirname, '..', 'data', 'recent_upserts.local.json');
const CATALOG_VERSION_FILE = path.join(__dirname, '..', 'data', 'catalog_version.txt');

let _cachedCatalogVersion = '';
let _cachedCatalogVerMtime = 0;

function bumpCatalogVersion() {
  const v = String(Date.now());
  try {
    const tmp = `${CATALOG_VERSION_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, v, 'utf8');
    fs.renameSync(tmp, CATALOG_VERSION_FILE);
    _cachedCatalogVersion = v;
    _cachedCatalogVerMtime = fs.statSync(CATALOG_VERSION_FILE).mtimeMs || Date.now();
  } catch (_) {
    _cachedCatalogVersion = v;
  }
  return v;
}

function getCatalogVersion() {
  try {
    if (fs.existsSync(CATALOG_VERSION_FILE)) {
      const mt = fs.statSync(CATALOG_VERSION_FILE).mtimeMs || 0;
      if (_cachedCatalogVersion && mt > 0 && mt === _cachedCatalogVerMtime) {
        return _cachedCatalogVersion;
      }
      const txt = fs.readFileSync(CATALOG_VERSION_FILE, 'utf8').trim();
      if (txt) {
        _cachedCatalogVersion = txt;
        _cachedCatalogVerMtime = mt;
        return txt;
      }
    }
  } catch (_) {}
  if (!_cachedCatalogVersion) _cachedCatalogVersion = String(Date.now());
  return _cachedCatalogVersion;
}

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'fobs2026admin';
const JWT_SECRET = process.env.JWT_SECRET || 'fobs_tv_admin_secret_key_2026';

// Shared quality badge helpers: always show highest available resolution in left badge while keeping fast-start server lowest-res
function extractResolutionNumbers(source, out = []) {
  if (!source) return out;
  if (typeof source === 'number' && Number.isFinite(source) && source >= 144) {
    out.push(source);
    return out;
  }
  if (typeof source === 'string') {
    if (/\b(2160p|4k|uhd)\b/i.test(source)) out.push(2160);
    const matches = source.matchAll(/(\d{3,4})\s*p/gi);
    for (const m of matches) {
      const n = parseInt(m[1], 10);
      if (n >= 144 && n <= 4320) out.push(n);
    }
    if (/^\d{3,4}$/.test(source.trim())) {
      const n = parseInt(source.trim(), 10);
      if (n >= 144 && n <= 4320) out.push(n);
    }
    return out;
  }
  if (Array.isArray(source)) {
    for (const entry of source) {
      if (entry && typeof entry === 'object') {
        extractResolutionNumbers(entry.resolution || entry.quality || entry.label || entry.name, out);
      } else {
        extractResolutionNumbers(entry, out);
      }
    }
  }
  return out;
}

function formatQualityBadgeLabel(maxRes) {
  const n = parseInt(maxRes, 10) || 1080;
  if (n >= 2160) return '4K UHD';
  if (n >= 1440) return '1440p QHD';
  if (n >= 1080) return '1080p FHD';
  if (n >= 720) return '720p HD';
  return `${n}p`;
}

function resolveHighestQualityBadge(item = {}, media = null, fallback = '1080p FHD') {
  const candidates = [];
  if (media) {
    extractResolutionNumbers(media.qualities, candidates);
    extractResolutionNumbers(media.downloads, candidates);
    extractResolutionNumbers(media.resolution, candidates);
  }
  if (item && typeof item === 'object') {
    extractResolutionNumbers(item.qualities, candidates);
    extractResolutionNumbers(item.qualityDetails, candidates);
    extractResolutionNumbers(item.servers, candidates);
    extractResolutionNumbers(item.episodes?.[0]?.servers, candidates);
    extractResolutionNumbers(item.episodes?.[0]?.qualities, candidates);
    extractResolutionNumbers(item.seasons?.[0]?.episodes?.[0]?.servers, candidates);
    extractResolutionNumbers(item.seasons?.[0]?.episodes?.[0]?.qualities, candidates);
    extractResolutionNumbers(item.resolution, candidates);
    extractResolutionNumbers(item.quality, candidates);
    extractResolutionNumbers(item.badgeLeft, candidates);
  }
  if (candidates.length === 0) return fallback;
  return formatQualityBadgeLabel(Math.max(...candidates));
}

function normalizeSavedBadgeLeft(item = {}, existingItem = null) {
  const raw = String(item.badgeLeft || '').trim();
  const resPattern = /\b(\d{3,4})\s*p\b|4k|uhd/i;
  if (raw) {
    if (/ongoing/i.test(raw)) return raw;
    if (resPattern.test(raw)) return resolveHighestQualityBadge(item, null, raw);
    return raw;
  }
  const prev = String(existingItem?.badgeLeft || '').trim();
  if (prev && !/\b(240|360|480)\s*p\b/i.test(prev)) {
    return resPattern.test(prev) ? resolveHighestQualityBadge({ ...existingItem, ...item }, null, prev) : prev;
  }
  return resolveHighestQualityBadge(item, null, '1080p FHD');
}

// High-Speed In-Memory Caches for Instant UI Response
const tmdbLookupCache = new Map();
const MB_FEED_CACHE_FILE = path.join(__dirname, '..', 'data', 'mb_feed_cache.local.json');
const MB_FEED_LEGACY_FILE = path.join(__dirname, '..', 'data', 'mb_feed_cache.json');
let mbFeedCache = { timestamp: 0, sections: null, specialized: {} };
let _mbFeedCacheDiskMtime = 0;

function reloadFeedCacheFromDiskIfNewer() {
  try {
    if (!fs.existsSync(MB_FEED_CACHE_FILE)) return;
    const mtime = fs.statSync(MB_FEED_CACHE_FILE).mtimeMs || 0;
    if (mtime > _mbFeedCacheDiskMtime) {
      const parsed = JSON.parse(fs.readFileSync(MB_FEED_CACHE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        mbFeedCache = parsed;
        if (!mbFeedCache.specialized) mbFeedCache.specialized = {};
        _mbFeedCacheDiskMtime = mtime;
      }
    }
  } catch (_) {}
}

function loadFeedCacheFromDisk() {
  try {
    const fileToRead = fs.existsSync(MB_FEED_CACHE_FILE) ? MB_FEED_CACHE_FILE : (fs.existsSync(MB_FEED_LEGACY_FILE) ? MB_FEED_LEGACY_FILE : null);
    if (fileToRead) {
      const parsed = JSON.parse(fs.readFileSync(fileToRead, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        mbFeedCache = parsed;
        if (!mbFeedCache.specialized) mbFeedCache.specialized = {};
      }
    }
  } catch (_) { }
}
loadFeedCacheFromDisk();

function saveFeedCacheToDisk() {
  try {
    atomicWriteFile(MB_FEED_CACHE_FILE, JSON.stringify(mbFeedCache, null, 2));
  } catch (_) { }
}

function atomicWriteFile(targetFile, dataStr) {
  const dir = path.dirname(targetFile);
  const tmpFile = path.join(dir, `.${path.basename(targetFile)}.tmp.${Date.now()}.${Math.random().toString(36).substring(2, 8)}`);
  fs.writeFileSync(tmpFile, dataStr, 'utf8');
  fs.renameSync(tmpFile, targetFile);
}

function dedupeByIdFast(arr, isSeries = false) {
  if (!Array.isArray(arr) || arr.length < 2) return Array.isArray(arr) ? arr : [];
  const seen = new Map();
  const out = [];
  for (const item of arr) {
    if (!item) continue;
    const id = item.id ? String(item.id) : '';
    if (!id) {
      out.push(item);
      continue;
    }
    if (!seen.has(id)) {
      seen.set(id, out.length);
      out.push(item);
    } else if (isSeries) {
      const prevIdx = seen.get(id);
      const prev = out[prevIdx];
      const prevEps = prev.episodesCount || (Array.isArray(prev.episodes) ? prev.episodes.length : 0);
      const curEps = item.episodesCount || (Array.isArray(item.episodes) ? item.episodes.length : 0);
      if (curEps > prevEps) out[prevIdx] = item;
    }
  }
  return out;
}

function normalizeCatalog(raw) {
  if (!raw) return { movies: [], series: [], liveTv: [], upcoming: [] };
  if (Array.isArray(raw)) {
    const norm = { movies: [], series: [], liveTv: [], upcoming: [] };
    for (const item of raw) {
      if (!item) continue;
      if (item.type === 'movie' || (!item.seasons && !item.episodes)) {
        norm.movies.push(item);
      } else {
        norm.series.push(item);
      }
    }
    norm.movies = dedupeByIdFast(norm.movies, false);
    norm.series = dedupeByIdFast(norm.series, true);
    return norm;
  }
  return {
    movies: dedupeByIdFast(Array.isArray(raw.movies) ? raw.movies : [], false),
    series: dedupeByIdFast(Array.isArray(raw.series) ? raw.series : [], true),
    liveTv: Array.isArray(raw.liveTv) ? raw.liveTv : [],
    upcoming: Array.isArray(raw.upcoming) ? raw.upcoming : []
  };
}

/**
 * Ironclad Deep Union Merge for Series & Episodes
 * Guarantees that episodes, seasons, subtitles, and streams can NEVER be truncated, downgraded, or wiped.
 */
function isForeignSeriesEpisode(seriesId, ep, extraSid = '') {
  if (!ep || typeof ep !== 'object') return true;
  const sidStr = String(seriesId || '');
  const u = String(ep.streamUrl || ep.directStreamUrl || ep.url || '');
  const eid = String(ep.id || '');

  // Protect Rtally series from MovieBox / HDHub4u cross-contamination
  if (sidStr.startsWith('rtally-s-')) {
    if (u && !/\/api\/rtally\//i.test(u)) return true;
    if (/mb-s-|hdhub-s-/i.test(eid)) return true;
    return false;
  }
  // Protect HDHub4u series from MovieBox / Rtally cross-contamination
  if (sidStr.startsWith('hdhub-s-')) {
    if (/\/api\/moviebox\/|bcdnxw\.hakunaymatata\.com|\/api\/rtally\//i.test(u)) return true;
    if (/mb-s-|rtally-s-/i.test(eid)) return true;
    return false;
  }

  // Protect Turkish series from MovieBox / HDHub4u / Rtally cross-contamination
  if (sidStr.startsWith('turkish-s-')) {
    if (/\/api\/moviebox\/|\/api\/rtally\/|hdhub-s-|mb-s-|rtally-s-/i.test(u + ' ' + eid)) return true;
    return false;
  }

  // Protect ALL MovieBox / TMDB / custom mb-s-* series (both numeric IDs AND non-numeric like tmdb-70934 / aot-hindi)
  const m = sidStr.match(/^mb-s-(.+)$/);
  if (!m) return false;
  const ownSid = m[1];
  const altSid = extraSid ? String(extraSid).trim() : '';
  const isOwnSid = (val) => val === ownSid || (altSid && val === altSid);
  const idM = u.match(/[?&]id=([^&]+)/);
  if (idM && idM[1] && !isOwnSid(decodeURIComponent(idM[1]))) return true;
  const eidM = eid.match(/(?:^|_)mb-s-(.+?)_s\d+_e\d+/i);
  if (eidM && eidM[1] && !isOwnSid(eidM[1])) return true;
  // Block hardcoded Attack on Titan multiembed bleed into any non-AOT series
  if (/multiembed\.mov\/\?video_id=1429\b/i.test(u) && ownSid !== 'aot-hindi') return true;
  if (/\/api\/rtally\//i.test(u)) return true;
  return false;
}

function deepMergeSeries(existing, incoming) {
  if (!existing && !incoming) return null;
  if (!existing) return { ...incoming };
  if (!incoming) return { ...existing };

  // Never cross-merge two different series IDs or different providers (rtally vs mb vs hdhub vs turkish)
  const exId = String(existing.id || '').trim();
  const inId = String(incoming.id || '').trim();
  if (exId && inId && exId !== inId) {
    return { ...existing };
  }

  const merged = { ...existing, ...incoming };
  const targetSeriesId = merged.id || existing.id || incoming.id || '';

  const isMbSeries = String(targetSeriesId || '').startsWith('mb-s-');
  const hasMbStreamUrl = (obj) => {
    const checkArr = (arr) => Array.isArray(arr) && arr.some(e => /\/api\/moviebox\/stream/i.test(String(e?.streamUrl || e?.url || '')));
    if (checkArr(obj?.episodes)) return true;
    return Array.isArray(obj?.seasons) && obj.seasons.some(sea => checkArr(sea?.episodes));
  };
  const rejectLegacyBcdn = isMbSeries && (hasMbStreamUrl(existing) || hasMbStreamUrl(incoming));
  const ownSubjectId = merged.subjectId || existing.subjectId || incoming.subjectId || '';
  const isBadSeriesEp = (ep, expectedSeasonNum) => {
    if (isForeignSeriesEpisode(targetSeriesId, ep, ownSubjectId)) return true;
    const u = String(ep?.streamUrl || ep?.url || '');
    if (rejectLegacyBcdn && /bcdnxw\.hakunaymatata\.com/i.test(u)) return true;
    if (isMbSeries && expectedSeasonNum) {
      const seM = u.match(/[?&]se=(\d+)/i);
      if (seM && parseInt(seM[1], 10) !== expectedSeasonNum) return true;
    }
    return false;
  };

  const existingSeasons = Array.isArray(existing.seasons) ? existing.seasons : [];
  const incomingSeasons = Array.isArray(incoming.seasons) ? incoming.seasons : [];

  const seasonMap = new Map();

  // 1. Index existing seasons (strictly stripping any foreign, legacy bcdnxw, or wrong-season episodes)
  for (const s of existingSeasons) {
    const sNum = parseInt(s.seasonNumber || s.season || 1, 10);
    const cleanEps = (Array.isArray(s.episodes) ? s.episodes : []).filter(ep => !isBadSeriesEp(ep, sNum));
    if (cleanEps.length === 0) continue;
    seasonMap.set(sNum, {
      ...s,
      seasonNumber: sNum,
      episodes: cleanEps,
      episodesCount: cleanEps.length
    });
  }

  // 2. Merge incoming seasons & individual episodes
  for (const s of incomingSeasons) {
    const sNum = parseInt(s.seasonNumber || s.season || 1, 10);
    const cleanInEps = (Array.isArray(s.episodes) ? s.episodes : []).filter(ep => !isBadSeriesEp(ep, sNum));
    if (cleanInEps.length === 0) continue;
    if (!seasonMap.has(sNum)) {
      seasonMap.set(sNum, {
        ...s,
        seasonNumber: sNum,
        episodes: cleanInEps,
        episodesCount: cleanInEps.length
      });
    } else {
      const targetSeason = seasonMap.get(sNum);
      const epMap = new Map();
      for (const ep of (targetSeason.episodes || [])) {
        const epNum = parseInt(ep.episode || ep.episodeNumber || ep.number, 10);
        if (epNum) epMap.set(epNum, ep);
      }
      for (const ep of cleanInEps) {
        const epNum = parseInt(ep.episode || ep.episodeNumber || ep.number, 10);
        if (epNum) {
          if (!epMap.has(epNum)) {
            epMap.set(epNum, ep);
          } else {
            const oldEp = epMap.get(epNum);
            epMap.set(epNum, {
              ...oldEp,
              ...ep,
              streamUrl: ep.streamUrl || oldEp.streamUrl,
              directStreamUrl: ep.directStreamUrl || oldEp.directStreamUrl,
              captions: (Array.isArray(ep.captions) && ep.captions.length > 0) ? ep.captions : (oldEp.captions || [])
            });
          }
        }
      }
      targetSeason.episodes = Array.from(epMap.values()).sort((a, b) => (a.episode || parseInt(a.number, 10) || 0) - (b.episode || parseInt(b.number, 10) || 0));
      targetSeason.episodesCount = targetSeason.episodes.length;
    }
  }

  // Also harvest any loose flat episodes from incoming or existing (rejecting foreign/legacy/wrong-season episodes!)
  const looseEps = [...(Array.isArray(existing.episodes) ? existing.episodes : []), ...(Array.isArray(incoming.episodes) ? incoming.episodes : [])];
  for (const lep of looseEps) {
    const sNum = parseInt(lep.seasonNumber || lep.season || 1, 10);
    if (isBadSeriesEp(lep, sNum)) continue;
    const epNum = parseInt(lep.episode || lep.episodeNumber || lep.number, 10);
    if (epNum) {
      if (!seasonMap.has(sNum)) {
        seasonMap.set(sNum, { seasonNumber: sNum, name: `Season ${sNum}`, episodes: [] });
      }
      const sObj = seasonMap.get(sNum);
      if (!Array.isArray(sObj.episodes)) sObj.episodes = [];
      const hasEp = sObj.episodes.some(e => parseInt(e.episode || e.episodeNumber || e.number, 10) === epNum);
      if (!hasEp) {
        sObj.episodes.push(lep);
        sObj.episodes.sort((a, b) => (a.episode || parseInt(a.number, 10) || 0) - (b.episode || parseInt(b.number, 10) || 0));
        sObj.episodesCount = sObj.episodes.length;
      }
    }
  }

  const allSeasons = Array.from(seasonMap.values())
    .filter(sea => Array.isArray(sea.episodes) && sea.episodes.length > 0)
    .sort((a, b) => (a.seasonNumber || 1) - (b.seasonNumber || 1));
  merged.seasons = allSeasons;
  merged.seasonsCount = allSeasons.length;

  // Flatten top-level episodes
  const allEps = [];
  for (const s of allSeasons) {
    for (const ep of (s.episodes || [])) {
      allEps.push({ ...ep, season: s.seasonNumber || 1 });
    }
  }
  merged.episodes = allEps;
  merged.episodesCount = allEps.length;

  return merged;
}

let _customCatalogCache = null;
let _customCatalogMtimeMs = 0;

function readCustomCatalog() {
  try {
    if (fs.existsSync(CUSTOM_CATALOG_FILE)) {
      const st = fs.statSync(CUSTOM_CATALOG_FILE);
      if (_customCatalogCache && st.mtimeMs > 0 && st.mtimeMs === _customCatalogMtimeMs) {
        return _customCatalogCache;
      }
      const data = JSON.parse(fs.readFileSync(CUSTOM_CATALOG_FILE, 'utf8'));
      const norm = normalizeCatalog(data);
      _customCatalogCache = norm;
      _customCatalogMtimeMs = st.mtimeMs;
      return norm;
    }
  } catch (e) { }

  const merged = { movies: [], series: [], liveTv: [], upcoming: [] };
  const mergeIn = (source) => {
    const norm = normalizeCatalog(source);
    for (const m of norm.movies) {
      if (!m || !m.id) continue;
      const idx = merged.movies.findIndex(x => x && x.id === m.id);
      if (idx >= 0) merged.movies[idx] = { ...merged.movies[idx], ...m };
      else merged.movies.push(m);
    }
    for (const s of norm.series) {
      if (!s || !s.id) continue;
      const idx = merged.series.findIndex(x => x && x.id === s.id);
      if (idx >= 0) {
        merged.series[idx] = deepMergeSeries(merged.series[idx], s);
      } else {
        merged.series.push(s);
      }
    }
    for (const t of norm.liveTv) {
      if (!t || !t.id) continue;
      const idx = merged.liveTv.findIndex(x => x.id === t.id);
      if (idx >= 0) merged.liveTv[idx] = { ...merged.liveTv[idx], ...t };
      else merged.liveTv.push(t);
    }
    for (const u of norm.upcoming) {
      if (!u || !u.id) continue;
      const idx = merged.upcoming.findIndex(x => x.id === u.id);
      if (idx >= 0) merged.upcoming[idx] = { ...merged.upcoming[idx], ...u };
      else merged.upcoming.push(u);
    }
  };

  // Fallback to backup only if primary file is missing or unreadable
  try {
    if (fs.existsSync(CUSTOM_CATALOG_BACKUP)) {
      const data = JSON.parse(fs.readFileSync(CUSTOM_CATALOG_BACKUP, 'utf8'));
      mergeIn(data);
    }
  } catch (e) { }

  _customCatalogCache = merged;
  return merged;
}

let _diskWriteChain = Promise.resolve();
function enqueueAtomicDiskWrite(targets, jsonStr, onAfter = null) {
  _diskWriteChain = _diskWriteChain.then(async () => {
    for (const target of targets) {
      if (!target) continue;
      try {
        const dir = path.dirname(target);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const tmpFile = `${target}.${process.pid}.${Date.now()}.tmp`;
        await fs.promises.writeFile(tmpFile, jsonStr, 'utf8');
        await fs.promises.rename(tmpFile, target);
        if (onAfter) {
          try { onAfter(target); } catch (_) {}
        }
      } catch (err) {
        console.warn('[AsyncDiskWrite] Warning for', path.basename(target), ':', err.message);
      }
    }
  }).catch(() => {});
  return _diskWriteChain;
}

function writeCustomCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object') return;
  const norm = normalizeCatalog(catalog);
  _customCatalogCache = norm;
  _customCatalogMtimeMs = Date.now();
  try {
    const jsonStr = JSON.stringify(norm);
    const bDir = path.join(__dirname, '..', 'data', 'backups');
    const bPath = path.join(bDir, `custom_catalog_${new Date().toISOString().split('T')[0]}.json`);
    enqueueAtomicDiskWrite([CUSTOM_CATALOG_FILE, CUSTOM_CATALOG_BACKUP, bPath], jsonStr, (t) => {
      if (t === CUSTOM_CATALOG_FILE) {
        try { _customCatalogMtimeMs = fs.statSync(CUSTOM_CATALOG_FILE).mtimeMs; } catch (_) {}
      }
    });
  } catch (e) {
    console.error('[writeCustomCatalog] Error saving custom catalog:', e.message);
  }
}

let _cachedContentData = null;
let _cachedMtimeMs = 0;

let _cachedDeletedIdsMtime = 0;
let _cachedDeletedIdsSet = new Set();

function readDeletedIdsSet() {
  try {
    if (!fs.existsSync(DELETED_IDS_FILE)) return new Set();
    const mtime = fs.statSync(DELETED_IDS_FILE).mtimeMs || 0;
    if (mtime > 0 && mtime === _cachedDeletedIdsMtime) return _cachedDeletedIdsSet;
    const raw = JSON.parse(fs.readFileSync(DELETED_IDS_FILE, 'utf8'));
    _cachedDeletedIdsSet = new Set(Array.isArray(raw) ? raw.map(String) : []);
    _cachedDeletedIdsMtime = mtime;
    return _cachedDeletedIdsSet;
  } catch (_) {
    return new Set();
  }
}

function addDeletedId(id) {
  const s = String(id || '').trim();
  if (!s) return;
  try {
    const set = new Set(readDeletedIdsSet());
    set.add(s);
    const tmp = `${DELETED_IDS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify([...set]));
    fs.renameSync(tmp, DELETED_IDS_FILE);
    _cachedDeletedIdsSet = set;
    _cachedDeletedIdsMtime = fs.statSync(DELETED_IDS_FILE).mtimeMs || Date.now();
    bumpCatalogVersion();
  } catch (e) {
    console.warn('[deletedIds] Failed to persist deleted ID:', e.message);
  }
}

function removeDeletedId(id) {
  const s = String(id || '').trim();
  if (!s) return;
  try {
    const set = new Set(readDeletedIdsSet());
    if (!set.has(s)) return;
    set.delete(s);
    const tmp = `${DELETED_IDS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify([...set]));
    fs.renameSync(tmp, DELETED_IDS_FILE);
    _cachedDeletedIdsSet = set;
    _cachedDeletedIdsMtime = fs.statSync(DELETED_IDS_FILE).mtimeMs || Date.now();
    bumpCatalogVersion();
  } catch (_) {}
}

let _cachedRecentUpsertsMtime = 0;
let _cachedRecentUpserts = { movies: [], series: [] };

function readRecentUpserts() {
  try {
    if (!fs.existsSync(RECENT_UPSERTS_FILE)) return { movies: [], series: [] };
    const mtime = fs.statSync(RECENT_UPSERTS_FILE).mtimeMs || 0;
    if (mtime > 0 && mtime === _cachedRecentUpsertsMtime) return _cachedRecentUpserts;
    const raw = JSON.parse(fs.readFileSync(RECENT_UPSERTS_FILE, 'utf8'));
    _cachedRecentUpserts = {
      movies: Array.isArray(raw?.movies) ? raw.movies : [],
      series: Array.isArray(raw?.series) ? raw.series : []
    };
    _cachedRecentUpsertsMtime = mtime;
    return _cachedRecentUpserts;
  } catch (_) {
    return { movies: [], series: [] };
  }
}

function recordRecentUpsert(type, item) {
  if (!item || !item.id) return;
  try {
    const cur = readRecentUpserts();
    const next = {
      movies: [...(cur.movies || [])],
      series: [...(cur.series || [])]
    };
    const key = type === 'series' ? 'series' : 'movies';
    next[key] = next[key].filter(x => x && String(x.id) !== String(item.id));
    next[key].unshift(item);
    if (next[key].length > 40) next[key] = next[key].slice(0, 40);
    const tmp = `${RECENT_UPSERTS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, RECENT_UPSERTS_FILE);
    _cachedRecentUpserts = next;
    _cachedRecentUpsertsMtime = fs.statSync(RECENT_UPSERTS_FILE).mtimeMs || Date.now();
    bumpCatalogVersion();
  } catch (e) {
    console.warn('[recentUpserts] Failed to persist:', e.message);
  }
}

let _cachedBaseMtimeMs = 0;

function getBaseCatalogDiskMtimeMs() {
  let maxMtime = 0;
  for (const f of [CONTENT_FILE, CONTENT_LOCAL_FILE, CUSTOM_CATALOG_FILE]) {
    try {
      if (fs.existsSync(f)) {
        const m = fs.statSync(f).mtimeMs || 0;
        if (m > maxMtime) maxMtime = m;
      }
    } catch (_) {}
  }
  return maxMtime;
}

function getCombinedContentDiskMtimeMs() {
  let maxMtime = getBaseCatalogDiskMtimeMs();
  for (const f of [DELETED_IDS_FILE, RECENT_UPSERTS_FILE]) {
    try {
      if (fs.existsSync(f)) {
        const m = fs.statSync(f).mtimeMs || 0;
        if (m > maxMtime) maxMtime = m;
      }
    } catch (_) {}
  }
  return maxMtime;
}

function readJsonSafe(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.error('Error reading JSON in adminService:', path.basename(filePath), err.message);
  }
  return null;
}

function mergeCatalogArraysInto(target, source) {
  if (!source || typeof source !== 'object') return;
  if (Array.isArray(source.movies) && source.movies.length > 0) {
    const mIdMap = new Map();
    const rebuildMovieMaps = () => {
      mIdMap.clear();
      target.movies.forEach((m, i) => {
        if (m?.id) mIdMap.set(String(m.id), i);
      });
    };
    rebuildMovieMaps();
    for (const cm of source.movies) {
      if (!cm || !cm.id) continue;
      const idx = mIdMap.get(String(cm.id));
      if (idx !== undefined) {
        const cur = target.movies[idx];
        const curTs = new Date(cur.updatedAt || cur.addedAt || cur.createdAt || 0).getTime() || 0;
        const incTs = new Date(cm.updatedAt || cm.addedAt || cm.createdAt || 0).getTime() || 0;
        target.movies[idx] = incTs >= curTs ? { ...cur, ...cm } : { ...cm, ...cur };
      } else {
        target.movies.unshift(cm);
        rebuildMovieMaps();
      }
    }
  }
  if (Array.isArray(source.series) && source.series.length > 0) {
    const sIdMap = new Map();
    const rebuildSeriesMaps = () => {
      sIdMap.clear();
      target.series.forEach((s, i) => {
        if (s?.id) sIdMap.set(String(s.id), i);
      });
    };
    rebuildSeriesMaps();
    for (const cs of source.series) {
      if (!cs || !cs.id) continue;
      const idx = sIdMap.get(String(cs.id));
      if (idx !== undefined) {
        target.series[idx] = deepMergeSeries(target.series[idx], cs);
      } else {
        target.series.unshift(cs);
        rebuildSeriesMaps();
      }
    }
  }
  if (Array.isArray(target.movies)) target.movies = dedupeByIdFast(target.movies, false);
  if (Array.isArray(target.series)) target.series = dedupeByIdFast(target.series, true);
}

function readContent() {
  const baseMtime = getBaseCatalogDiskMtimeMs();
  const diskMtime = getCombinedContentDiskMtimeMs();
  if (_cachedContentData && diskMtime > 0 && diskMtime === _cachedMtimeMs) {
    return _cachedContentData;
  }

  // ULTRA-FAST DELTA PATH (<1ms, 0 MB RAM spike!):
  // If base 66MB files haven't changed and ONLY recent_upserts or deleted_ids changed, apply delta in-place!
  if (_cachedContentData && baseMtime > 0 && baseMtime === _cachedBaseMtimeMs) {
    try {
      const recent = readRecentUpserts();
      if (recent.movies.length > 0 || recent.series.length > 0) {
        mergeCatalogArraysInto(_cachedContentData, recent);
      }
      const delSet = readDeletedIdsSet();
      if (delSet.size > 0) {
        _cachedContentData.movies = (_cachedContentData.movies || []).filter(m => m && !delSet.has(String(m.id)));
        _cachedContentData.series = (_cachedContentData.series || []).filter(s => s && !delSet.has(String(s.id)));
        _cachedContentData.upcoming = (_cachedContentData.upcoming || []).filter(u => u && !delSet.has(String(u.id)));
      }
      _cachedMtimeMs = diskMtime || Date.now();
      return _cachedContentData;
    } catch (_) {}
  }

  const fileData = readJsonSafe(CONTENT_FILE);
  const localData = readJsonSafe(CONTENT_LOCAL_FILE);
  const backupData = (!fileData && !localData) ? readJsonSafe(CONTENT_BACKUP_FILE) : null;

  const fileCount = (fileData?.movies?.length || 0) + (fileData?.series?.length || 0);
  const localCount = (localData?.movies?.length || 0) + (localData?.series?.length || 0);
  let mainData = (localCount > fileCount ? localData : fileData) || fileData || localData || backupData || { featured: {}, movies: [], series: [], liveTv: [], categories: [], industries: [], upcoming: [] };
  mainData = {
    ...mainData,
    movies: Array.isArray(mainData.movies) ? [...mainData.movies] : [],
    series: Array.isArray(mainData.series) ? [...mainData.series] : [],
    liveTv: Array.isArray(mainData.liveTv) ? [...mainData.liveTv] : [],
    upcoming: Array.isArray(mainData.upcoming) ? [...mainData.upcoming] : []
  };

  if (localCount > fileCount && fileData) {
    mergeCatalogArraysInto(mainData, fileData);
  } else if (localData && mainData !== localData) {
    mergeCatalogArraysInto(mainData, localData);
  }

  // ALWAYS merge permanent custom catalog so admin additions are 100% resilient across git pull/restart!
  try {
    const custom = readCustomCatalog();
    mergeCatalogArraysInto(mainData, custom);
    if (Array.isArray(custom.liveTv) && custom.liveTv.length > 0) {
      const validLiveTv = custom.liveTv.filter(t => {
        const u = t.streamUrl || (t.servers && t.servers[0]?.url) || '';
        return !u.includes('filex.me');
      });
      for (const ct of validLiveTv) {
        const idx = mainData.liveTv.findIndex(t => t.id === ct.id || (ct.name && t.name && t.name.trim().toLowerCase() === ct.name.trim().toLowerCase()));
        if (idx >= 0) {
          mainData.liveTv[idx] = { ...mainData.liveTv[idx], ...ct };
        }
      }
    }
    if (Array.isArray(custom.upcoming) && custom.upcoming.length > 0) {
      for (const cu of custom.upcoming) {
        const idx = mainData.upcoming.findIndex(u => u.id === cu.id || (cu.title && u.title && u.title.trim().toLowerCase() === cu.title.trim().toLowerCase()));
        if (idx >= 0) {
          mainData.upcoming[idx] = { ...mainData.upcoming[idx], ...cu };
        } else {
          mainData.upcoming.unshift(cu);
        }
      }
    }
  } catch (e) {
    console.warn('[readContent] Merge custom catalog error:', e.message);
  }

  // Merge instant cross-worker recent upserts (<2ms delta) so ALL 8 PM2 workers see newly added items immediately!
  try {
    const recent = readRecentUpserts();
    if (recent.movies.length > 0 || recent.series.length > 0) {
      mergeCatalogArraysInto(mainData, recent);
    }
  } catch (_) {}

  // Permanently filter out all admin-deleted IDs so static content.json / custom_catalog / Mongo can NEVER resurrect them!
  try {
    const delSet = readDeletedIdsSet();
    if (delSet.size > 0) {
      mainData.movies = (mainData.movies || []).filter(m => m && !delSet.has(String(m.id)));
      mainData.series = (mainData.series || []).filter(s => s && !delSet.has(String(s.id)));
      mainData.upcoming = (mainData.upcoming || []).filter(u => u && !delSet.has(String(u.id)));
    }
  } catch (_) {}

  _cachedBaseMtimeMs = baseMtime || Date.now();
  _cachedMtimeMs = diskMtime || Date.now();
  _cachedContentData = mainData;
  return mainData;
}

function writeContent(content, options = {}) {
  if (!content || (!content.movies && !content.series)) {
    console.error('[writeContent] Refusing to write empty or invalid content');
    return false;
  }

  const deletedIdSet = new Set(Array.isArray(options.deletedIds) ? options.deletedIds.map(String) : []);
  if (deletedIdSet.size > 0) {
    if (!global._fobsPendingDeletedIds) global._fobsPendingDeletedIds = new Set();
    deletedIdSet.forEach(dId => global._fobsPendingDeletedIds.add(dId));
  }

  // Safety latch: prevent accidental downgrade of catalog
  try {
    const current = _cachedContentData || readContent();
    if (deletedIdSet.size === 0 && current.movies?.length > 20 && content.movies?.length < current.movies.length - 10) {
      console.warn(`[writeContent] Blocked suspicious reduction in movies: from ${current.movies.length} down to ${content.movies.length}`);
      return false;
    }
    // Deep-merge all series from current on-disk catalog strictly by ID (never by title!)
    // (Skip any series explicitly deleted via deleteSeries!)
    if (Array.isArray(current.series) && Array.isArray(content.series)) {
      const curById = new Map();
      for (const cur of current.series) {
        if (!cur || !cur.id) continue;
        if (deletedIdSet.has(String(cur.id))) continue;
        curById.set(String(cur.id), cur);
      }
      const presentIds = new Set();
      for (let i = 0; i < content.series.length; i++) {
        const s = content.series[i];
        if (!s) continue;
        const cur = s.id ? curById.get(String(s.id)) : null;
        if (cur && cur !== s) {
          content.series[i] = deepMergeSeries(cur, s);
        }
        if (content.series[i]?.id) presentIds.add(String(content.series[i].id));
      }
      for (const cur of current.series) {
        if (!cur || !cur.id || deletedIdSet.has(String(cur.id))) continue;
        if (!presentIds.has(String(cur.id))) {
          content.series.unshift(cur);
          presentIds.add(String(cur.id));
        }
      }
    }
  } catch (e) { }

  try {
    if (Array.isArray(content.movies)) content.movies = dedupeByIdFast(content.movies, false);
    if (Array.isArray(content.series)) content.series = dedupeByIdFast(content.series, true);
    _cachedContentData = content;
    _cachedMtimeMs = Date.now();
    global._fobsAdminStatsCache = null;
    bumpCatalogVersion();

    // Defer heavy custom_catalog sync + JSON.stringify + atomic disk write off the HTTP request path so 1-click imports return in <50ms
    if (global._fobsWriteContentTimer) clearTimeout(global._fobsWriteContentTimer);
    global._fobsPendingWriteContent = content;

    global._fobsWriteContentTimer = setTimeout(() => {
      global._fobsWriteContentTimer = null;
      const snap = global._fobsPendingWriteContent;
      global._fobsPendingWriteContent = null;
      if (!snap) return;
      try {
        // Auto-sync custom/newly added movies and series to custom_catalog.local.json in background
        const pendingDelIds = global._fobsPendingDeletedIds ? new Set(global._fobsPendingDeletedIds) : new Set();
        global._fobsPendingDeletedIds = new Set();
        let customSnap = null;
        try {
          const custom = readCustomCatalog();
          if (!Array.isArray(custom.movies)) custom.movies = [];
          if (!Array.isArray(custom.series)) custom.series = [];
          let customChanged = false;

          if (pendingDelIds.size > 0) {
            const bm = custom.movies.length;
            const bs = custom.series.length;
            custom.movies = custom.movies.filter(m => !(m && pendingDelIds.has(String(m.id))));
            custom.series = custom.series.filter(s => !(s && pendingDelIds.has(String(s.id))));
            if (custom.movies.length !== bm || custom.series.length !== bs) customChanged = true;
          }

          if (Array.isArray(snap.movies)) {
            const cMap = new Map();
            custom.movies.forEach((x, idx) => {
              if (x?.id) cMap.set(String(x.id), idx);
            });
            for (const m of snap.movies) {
              if (!m || !m.id) continue;
              const isCustom = m.isCustom ||
                (String(m.id).startsWith('movie_') || String(m.id).startsWith('mb-m-') || String(m.id).startsWith('hdhub-') || String(m.id).startsWith('rtally-') || String(m.id).startsWith('custom_'));
              if (!isCustom) continue;
              const idx = cMap.get(String(m.id));
              if (idx !== undefined) {
                const ex = custom.movies[idx];
                if (ex !== m && (ex.updatedAt !== m.updatedAt || ex.streamUrl !== m.streamUrl || ex.title !== m.title)) {
                  custom.movies[idx] = { ...ex, ...m, isCustom: true };
                  customChanged = true;
                }
              } else {
                custom.movies.unshift({ ...m, isCustom: true });
                cMap.set(String(m.id), 0);
                customChanged = true;
              }
            }
          }

          if (Array.isArray(snap.series)) {
            const sMap = new Map();
            custom.series.forEach((x, idx) => {
              if (x?.id) sMap.set(String(x.id), idx);
            });
            for (let i = 0; i < snap.series.length; i++) {
              const s = snap.series[i];
              if (!s || !s.id) continue;
              const isCustom = s.isCustom ||
                (String(s.id).startsWith('series_') || String(s.id).startsWith('mb-s-') || String(s.id).startsWith('hdhub-') || String(s.id).startsWith('rtally-') || String(s.id).startsWith('custom_'));
              if (!isCustom) continue;
              const idx = sMap.get(String(s.id));
              if (idx !== undefined) {
                const ex = custom.series[idx];
                const exEpLen = Array.isArray(ex?.episodes) ? ex.episodes.length : 0;
                const sEpLen = Array.isArray(s?.episodes) ? s.episodes.length : 0;
                if (ex !== s && (ex.updatedAt !== s.updatedAt || exEpLen !== sEpLen || ex.title !== s.title)) {
                  const merged = deepMergeSeries(ex, s);
                  merged.isCustom = true;
                  custom.series[idx] = merged;
                  snap.series[i] = merged;
                  customChanged = true;
                }
              } else {
                custom.series.unshift({ ...s, isCustom: true });
                sMap.set(String(s.id), 0);
                customChanged = true;
              }
            }
          }

          if (customChanged) {
            custom.movies = dedupeByIdFast(custom.movies, false);
            custom.series = dedupeByIdFast(custom.series, true);
            customSnap = custom;
          }
        } catch (e) {
          console.warn('[writeContent] Custom catalog auto-sync warning:', e.message);
        }

        if (Array.isArray(snap.movies)) snap.movies = dedupeByIdFast(snap.movies, false);
        if (Array.isArray(snap.series)) snap.series = dedupeByIdFast(snap.series, true);
        const jsonStr = JSON.stringify(snap);
        const nowTs = Date.now();
        const shouldWriteBackups = !global._fobsLastBackupWriteTs || (nowTs - global._fobsLastBackupWriteTs > 5 * 60 * 1000);
        const targets = shouldWriteBackups ? [CONTENT_FILE, CONTENT_BACKUP_FILE, CONTENT_LOCAL_FILE] : [CONTENT_FILE, CONTENT_LOCAL_FILE];
        if (shouldWriteBackups) global._fobsLastBackupWriteTs = nowTs;
        enqueueAtomicDiskWrite(targets, jsonStr, (t) => {
          if (t === CONTENT_FILE || t === CONTENT_LOCAL_FILE) {
            try {
              const mt = fs.statSync(t).mtimeMs;
              if (mt > _cachedBaseMtimeMs) _cachedBaseMtimeMs = mt;
              if (mt > _cachedMtimeMs) _cachedMtimeMs = mt;
              if (t === CONTENT_LOCAL_FILE) bumpCatalogVersion();
            } catch (_) {}
          }
        });
        if (customSnap) {
          setImmediate(() => writeCustomCatalog(customSnap));
        }
        // Throttle full-catalog Mongo bulk upsert to avoid flooding DB on rapid imports
        if (typeof dbService.bulkUpsertCatalogMongo === 'function') {
          if (!global._fobsLastMongoBulkTs || (nowTs - global._fobsLastMongoBulkTs > 30000)) {
            global._fobsLastMongoBulkTs = nowTs;
            dbService.bulkUpsertCatalogMongo(snap).catch(e => console.warn('[writeContent] Mongo sync error:', e.message));
          }
        }
      } catch (bgErr) {
        console.error('[writeContent] Deferred disk write error:', bgErr.message);
      }
    }, 2500);

    return true;
  } catch (err) {
    console.error('Error writing content.json in adminService:', err);
    throw err;
  }
}

function getContentFileMtimeMs() {
  return getCombinedContentDiskMtimeMs() || _cachedMtimeMs || 0;
}

// Shared mtime-cached JSON reader so high-frequency 15s client polls never stall on synchronous disk JSON.parse
function createMtimeJsonCache(primaryFile, secondaryFile, defaultVal, fallbackFn = null) {
  let cached = null;
  let cachedFile = '';
  let cachedMtime = 0;

  const getFile = (filePath) => {
    try {
      if (!filePath || !fs.existsSync(filePath)) return null;
      const stat = fs.statSync(filePath);
      if (cached !== null && cachedFile === filePath && stat.mtimeMs > 0 && stat.mtimeMs === cachedMtime) {
        return { data: cached, fromCache: true };
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return { data: parsed, mtimeMs: stat.mtimeMs, file: filePath, fromCache: false };
    } catch (_) {
      return null;
    }
  };

  return {
    read(isNonEmpty = null) {
      const p = getFile(primaryFile);
      if (p) {
        const ok = isNonEmpty ? isNonEmpty(p.data) : Boolean(p.data);
        if (ok) {
          if (!p.fromCache) { cached = p.data; cachedFile = p.file; cachedMtime = p.mtimeMs; }
          return p.data;
        }
      }
      const s = getFile(secondaryFile);
      if (s) {
        const ok = isNonEmpty ? isNonEmpty(s.data) : Boolean(s.data);
        if (ok) {
          if (!s.fromCache) { cached = s.data; cachedFile = s.file; cachedMtime = s.mtimeMs; }
          return s.data;
        }
      }
      const fb = fallbackFn ? fallbackFn() : null;
      return fb || (Array.isArray(defaultVal) ? [] : {});
    },
    invalidate(nextData = null, statFile = null) {
      cached = nextData;
      cachedFile = statFile || primaryFile || '';
      try {
        cachedMtime = (cachedFile && fs.existsSync(cachedFile)) ? fs.statSync(cachedFile).mtimeMs : Date.now();
      } catch (_) {
        cachedMtime = Date.now();
      }
    }
  };
}

const _notifCache = createMtimeJsonCache(NOTIFICATIONS_LOCAL_FILE, NOTIFICATIONS_FILE, [], () => dbService.getSystemNotifications());
const _runningCache = createMtimeJsonCache(RUNNING_NOTICES_LOCAL_FILE, RUNNING_NOTICES_FILE, []);
const _requestsCache = createMtimeJsonCache(REQUESTS_FILE, REQUESTS_LOCAL_FILE, [], () => dbService.getMediaRequests());
const _viewsCache = createMtimeJsonCache(VIEWS_LOCAL_FILE, VIEWS_FILE, {});

function readNotifications() {
  return _notifCache.read(d => Array.isArray(d) && d.length > 0);
}

function writeNotifications(list) {
  try {
    const str = JSON.stringify(list, null, 2);
    fs.writeFileSync(NOTIFICATIONS_FILE, str, 'utf8');
    fs.writeFileSync(NOTIFICATIONS_LOCAL_FILE, str, 'utf8');
    _notifCache.invalidate(list, NOTIFICATIONS_LOCAL_FILE);
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('notifications', list).catch(() => {});
    return true;
  } catch (e) {
    console.error('Error writing notifications.json:', e);
  }
  return false;
}

function readRunningNotices() {
  return _runningCache.read(d => Array.isArray(d));
}

function writeRunningNotices(list) {
  try {
    const str = JSON.stringify(list, null, 2);
    fs.writeFileSync(RUNNING_NOTICES_FILE, str, 'utf8');
    fs.writeFileSync(RUNNING_NOTICES_LOCAL_FILE, str, 'utf8');
    _runningCache.invalidate(list, RUNNING_NOTICES_LOCAL_FILE);
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('running_notices', list).catch(() => {});
    return true;
  } catch (e) {
    console.error('Error writing running_notices.json:', e);
  }
  return false;
}

function readRequests() {
  return _requestsCache.read(d => Array.isArray(d) && d.length > 0);
}

function writeRequests(list) {
  try {
    const str = JSON.stringify(list, null, 2);
    fs.writeFileSync(REQUESTS_FILE, str, 'utf8');
    fs.writeFileSync(REQUESTS_LOCAL_FILE, str, 'utf8');
    _requestsCache.invalidate(list, REQUESTS_FILE);
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('requests', list).catch(() => {});
    return true;
  } catch (e) {
    console.error('Error writing requests.json:', e);
  }
  return false;
}

function readViewsMap() {
  return _viewsCache.read(d => d && typeof d === 'object' && Object.keys(d).length > 0);
}

function writeViewsMap(map) {
  try {
    const str = JSON.stringify(map, null, 2);
    fs.writeFileSync(VIEWS_LOCAL_FILE, str, 'utf8');
    fs.writeFileSync(VIEWS_FILE, str, 'utf8');
    _viewsCache.invalidate(map, VIEWS_LOCAL_FILE);
    return true;
  } catch (e) {
    console.error('Error writing views.json:', e);
  }
  return false;
}

class AdminService {
  readContent() {
    return readContent();
  }
  writeContent(data) {
    return writeContent(data);
  }
  getContentFileMtimeMs() {
    return getContentFileMtimeMs();
  }
  getCatalogVersion() {
    return getCatalogVersion();
  }
  bumpCatalogVersion() {
    return bumpCatalogVersion();
  }
  /**
   * Verify password & issue JWT
   */
  login(password) {
    if (!password || password !== ADMIN_PASSWORD) {
      return { success: false, error: 'Invalid admin password' };
    }
    const token = jwt.sign({ role: 'admin', loggedInAt: Date.now() }, JWT_SECRET, { expiresIn: '7d' });
    return { success: true, token, expires: '7 days' };
  }

  isAdminRequest(req) {
    try {
      const authHeader = req?.headers?.['authorization'];
      const token = (authHeader && authHeader.split(' ')[1])
        ? authHeader.split(' ')[1]
        : (req?.headers?.['x-admin-token'] || req?.cookies?.adminToken || req?.query?.admin_token || '');
      if (!token) return false;
      const decoded = jwt.verify(token, JWT_SECRET);
      return Boolean(decoded && decoded.role === 'admin');
    } catch (_) {
      return false;
    }
  }

  /**
   * Express middleware for protecting admin routes
   */
  authenticate(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = (authHeader && authHeader.split(' ')[1]) ? authHeader.split(' ')[1] : (req.cookies?.adminToken || req.query.admin_token || req.query.token);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Admin access required. Please login.' });
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.role === 'admin') {
        req.admin = decoded;
        return next();
      }
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges' });
    } catch (err) {
      return res.status(401).json({ success: false, error: 'Session expired. Please log in again.' });
    }
  }

  /**
   * Dashboard Stats
   */
  async getStats() {
    const nowTs = Date.now();
    if (global._fobsAdminStatsCache && (nowTs - global._fobsAdminStatsCache.ts < 15000)) {
      const cached = global._fobsAdminStatsCache.data;
      const mem = process.memoryUsage();
      cached.stats.uptimeSeconds = Math.floor(process.uptime());
      cached.stats.memoryMb = Math.round(mem.rss / (1024 * 1024));
      return cached;
    }

    const content = readContent();
    const viewsMap = readViewsMap();

    // Canonical, strictly deduplicated views calculation
    let totalViews = 0;
    const accounted = new Set();

    for (const m of content.movies || []) {
      accounted.add(m.id);
      if (m.subjectId) {
        accounted.add(String(m.subjectId));
        accounted.add(`mb-m-${m.subjectId}`);
      }
      const val = viewsMap[m.id] ?? (m.subjectId ? viewsMap[m.subjectId] : undefined) ?? (m.subjectId ? viewsMap[`mb-m-${m.subjectId}`] : undefined) ?? m.views ?? 0;
      totalViews += Math.max(0, parseInt(val, 10) || 0);
    }

    for (const s of content.series || []) {
      accounted.add(s.id);
      if (s.subjectId) {
        accounted.add(String(s.subjectId));
        accounted.add(`mb-s-${s.subjectId}`);
      }
      const val = viewsMap[s.id] ?? (s.subjectId ? viewsMap[s.subjectId] : undefined) ?? (s.subjectId ? viewsMap[`mb-s-${s.subjectId}`] : undefined) ?? s.views ?? 0;
      totalViews += Math.max(0, parseInt(val, 10) || 0);
    }

    for (const [k, v] of Object.entries(viewsMap)) {
      if (!accounted.has(k) && !k.startsWith('mb-')) {
        accounted.add(k);
        totalViews += Math.max(0, parseInt(v, 10) || 0);
      }
    }

    const requests = readRequests();
    const notifications = readNotifications();

    const withTimeout = (p, ms, fallback) => Promise.race([
      Promise.resolve(p).catch(() => fallback),
      new Promise(r => setTimeout(() => r(fallback), ms))
    ]);

    const [userStats, allReports] = await Promise.all([
      withTimeout(dbService.getUserStats(), 2000, { totalUsers: 1, totalRegistered: 0, totalDevices: 1 }),
      withTimeout(dbService.getAllReports(), 2000, [])
    ]);

    const totalReports = Array.isArray(allReports) ? allReports.length : 0;
    const pendingReports = Array.isArray(allReports)
      ? allReports.filter(r => (r.status || 'pending').toLowerCase() === 'pending').length
      : 0;

    const mem = process.memoryUsage();
    const result = {
      success: true,
      stats: {
        totalMovies: (content.movies || []).length,
        totalSeries: (content.series || []).length,
        totalChannels: (content.liveTv || []).length,
        totalViews: Math.max(totalViews, 0),
        totalUsers: userStats.totalUsers || 1,
        totalRegistered: userStats.totalRegistered || 0,
        totalDevices: userStats.totalDevices || 1,
        pendingRequests: requests.filter(r => (r.status || '').toLowerCase() === 'pending').length,
        totalRequests: requests.length,
        pendingReports,
        totalReports,
        totalNotifications: notifications.length,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: Math.round(mem.rss / (1024 * 1024)),
        nodeVersion: process.version
      }
    };
    global._fobsAdminStatsCache = { ts: Date.now(), data: result };
    return result;
  }

  /**
   * Get all content with real-time views attached
   */
  getContent(options = {}) {
    const content = readContent();
    const viewsMap = readViewsMap();

    const movies = (content.movies || []).map(m => {
      const count = viewsMap[m.id] ||
        (m.subjectId ? viewsMap[m.subjectId] : 0) ||
        (m.subjectId ? viewsMap[`mb-m-${m.subjectId}`] : 0) ||
        m.views || 0;
      if (options.summary !== false) {
        return {
          id: m.id,
          subjectId: m.subjectId,
          rtallySlug: m.rtallySlug,
          imdbId: m.imdbId,
          title: m.title,
          year: m.year,
          rating: m.rating || m.imdbRating,
          poster: m.poster,
          cover: m.cover || m.backdrop,
          backdrop: m.backdrop,
          genre: m.genre,
          duration: m.duration,
          dubLanguage: m.dubLanguage || m.audio,
          audio: m.audio || m.dubLanguage,
          language: m.language,
          isHindi: m.isHindi,
          hasBanglaSub: m.hasBanglaSub,
          badgeLeft: m.badgeLeft,
          badgeRight: m.badgeRight,
          streamUrl: m.streamUrl,
          downloadUrl: m.downloadUrl,
          source: m.source,
          overview: (m.overview || m.description || '').slice(0, 260),
          views: count,
          industry: m.industry,
          category: m.category,
          isCustom: m.isCustom,
          isFeatured: m.isFeatured,
          updatedAt: m.updatedAt,
          addedAt: m.addedAt
        };
      }
      return { ...m, views: count };
    });

    const series = (content.series || []).map(s => {
      const count = viewsMap[s.id] ||
        (s.subjectId ? viewsMap[s.subjectId] : 0) ||
        (s.subjectId ? viewsMap[`mb-s-${s.subjectId}`] : 0) ||
        s.views || 0;
      const seasonsArr = Array.isArray(s.seasons) ? s.seasons : [];
      const seasonsCount = s.seasonsCount || (seasonsArr.length > 0 ? seasonsArr.length : 1);
      const episodesCount = s.episodesCount || (seasonsArr.length > 0 ? seasonsArr.reduce((acc, x) => acc + (Array.isArray(x?.episodes) ? x.episodes.length : 0), 0) : (Array.isArray(s.episodes) ? s.episodes.length : 0));

      // Lightweight representation for fast table rendering (drops multi-megabyte episode arrays)
      if (options.summary !== false) {
        return {
          id: s.id,
          subjectId: s.subjectId,
          title: s.title,
          year: s.year,
          rating: s.rating || s.imdbRating,
          poster: s.poster,
          cover: s.cover || s.backdrop,
          backdrop: s.backdrop,
          genre: s.genre,
          dubLanguage: s.dubLanguage || s.audio,
          audio: s.audio || s.dubLanguage,
          overview: s.overview || s.description,
          views: count,
          industry: s.industry,
          category: s.category,
          isCustom: s.isCustom,
          isFeatured: s.isFeatured,
          seasonsCount,
          episodesCount
        };
      }
      return { ...s, views: count, seasonsCount, episodesCount };
    });

    return {
      success: true,
      data: {
        movies,
        series,
        liveTv: content.liveTv || [],
        categories: content.categories || [],
        industries: content.industries || []
      }
    };
  }

  /**
   * Update or Set Media Views Count
   */
  updateMediaViews(id, newViews) {
    const count = Math.max(parseInt(newViews, 10) || 0, 0);
    const viewsMap = readViewsMap();
    viewsMap[id] = count;

    const content = readContent();
    const movie = (content.movies || []).find(m => m.id === id || m.subjectId === id);
    if (movie) {
      movie.views = count;
      if (movie.subjectId) viewsMap[movie.subjectId] = count;
      viewsMap[movie.id] = count;
    }

    const s = (content.series || []).find(s => s.id === id || s.subjectId === id);
    if (s) {
      s.views = count;
      if (s.subjectId) viewsMap[s.subjectId] = count;
      viewsMap[s.id] = count;
    }

    writeViewsMap(viewsMap);
    writeContent(content);

    return { success: true, id, views: count };
  }

  /**
   * Get Recent & Trending Releases from MovieBox Live Feed
   */
  normTitle(t) {
    return (t || '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
  }

  detectIndustry(title = '', section = '', countryName = '', genre = '', isBangla = false, lang = '', originCountry = '') {
    // Support invocation via options object: detectIndustry({ title, section, countryName, genre, isBangla, lang, originCountry })
    if (typeof title === 'object' && title !== null) {
      const opts = title;
      title = opts.title || '';
      section = opts.section || '';
      countryName = opts.countryName || opts.country || '';
      genre = opts.genre || '';
      isBangla = !!opts.isBangla;
      lang = opts.lang || opts.originalLanguage || opts.original_language || '';
      originCountry = opts.originCountry || opts.origin_country || '';
    }
    // Handle historical misaligned 3rd parameter where isBangla boolean was passed as countryName
    if (typeof countryName === 'boolean') {
      isBangla = countryName;
      countryName = '';
    }

    const tLower = (title || '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
    const secLower = (section || '').toLowerCase();
    const cName = (countryName || '').toLowerCase();
    const gLower = (genre || '').toLowerCase();
    const lLower = (lang || '').toLowerCase().trim();
    const oCountry = (originCountry || '').toUpperCase().trim();

    // 1. Anime / Japanese Animation vs Japanese Live-Action
    const isJapaneseOrigin = lLower === 'ja' || oCountry === 'JP' || cName.includes('japan');
    const isAnimeKeyword = /anime|manga|goblin slayer|jujutsu|solo leveling|demon slayer|naruto|one piece|bleach|attack on titan|dragon ball|slime|death note|haikyu|kuroko|chainsaw|demon's crest|demons' crest|grand blue|bass x machina|godzilla|kujo|viral hit|golden boy anime|street fighter|demon city|kaiju|wind breaker|dandadan|spy x family|blue lock|tokyo ghoul|your name|suzume|weathering with you|spirited away/i.test(tLower);
    const isExplicitAnime = isAnimeKeyword || secLower.includes('anime') || (gLower.includes('animation') && (isJapaneseOrigin || isAnimeKeyword));
    if (isExplicitAnime) {
      return 'Anime';
    }
    if (isJapaneseOrigin || secLower.includes('japanese') || /japanese|j-drama|jdrama/i.test(tLower)) {
      return 'Japanese';
    }

    // 2. Turkish Series & Cinema (Dizi)
    const isTurkish = lLower === 'tr' || oCountry === 'TR' || cName.includes('turkey') || cName.includes('türkiye') || secLower.includes('turkish');
    const isTurkishKeyword = /turkish|turkey|dizi|ertugrul|osman|kurulus|sen cal|hercai|yali capkini|hudutsuz|kardeslerim|arafta|baskalarinin|ask laftan|golden boy|bambaska|aile|sahmeran/i.test(tLower);
    if (isTurkish || isTurkishKeyword) {
      return 'Turkish';
    }

    // 3. Korean / K-Drama
    const isKorean = lLower === 'ko' || oCountry === 'KR' || cName.includes('korea') || secLower.includes('k-drama') || secLower.includes('korean');
    const isKoreanKeyword = /korean|k-drama|kdrama|remarried|squid game|glory|vincenzo|queen of tears|crash landing|sweet home|dead-end job|happy anding|what a boss|make me tingle|tingle|female hostel|possible love|my bias|boyfriend on demand|dive to you|perfect crown|seven first kisses|7 first kisses|gyeongseong|nine tailed|love in disguise|all of us are dead|itaewon|goblin|descendants of the sun|strong girl|business proposal|king the land|marry my husband|lovely runner/i.test(tLower);
    if (isKorean || isKoreanKeyword) {
      return 'Korean';
    }

    // 4. Chinese / C-Drama
    const isChinese = ['zh', 'cn', 'yue'].includes(lLower) || ['CN', 'TW', 'HK'].includes(oCountry) || cName.includes('china') || cName.includes('taiwan') || cName.includes('hong kong') || secLower.includes('c-drama') || secLower.includes('chinese');
    const isChineseKeyword = /chinese|c-drama|cdrama|wuxia|miracles of the er|hidden love|untamed|till the end|donghua|tamed|kitchen soldier|love other than yours|filing for love|you are my glory|immortal cultivation/i.test(tLower);
    if (isChinese || isChineseKeyword) {
      return 'Chinese';
    }

    // 5. Bengali / Bangladesh / Tollywood Bangla
    const isBengaliLangOrCountry = lLower === 'bn' || oCountry === 'BD' || cName.includes('bangladesh');
    const isBengaliKeyword = /bangla|bengali|saptadingar|nishir daak|gerakol|bohurupi|tekka|khadaan|babli|hubba|toofan|shurongo|mujib|raghu dakat|shwetkali|killbill society|mirza|pisach|bahir mahal|kothamrito|tollywood focus|pallichattambi|becoming light|tumi ami shudhu/i.test(tLower);
    if (isBengaliLangOrCountry || isBengaliKeyword || (isBangla && (cName.includes('india') || cName.includes('bangladesh') || !cName))) {
      return 'Bengali';
    }

    // 6. South Indian (Telugu, Tamil, Malayalam, Kannada)
    const isSouthLang = ['te', 'ta', 'ml', 'kn'].includes(lLower);
    const isSouthKeyword = /tamil|telugu|malayalam|kannada|kollywood|tollywood|mollywood/i.test(tLower + ' ' + secLower + ' ' + gLower) ||
      /baahubali|bahubali|pushpa|kgf|salaar|devara|kantara|vinaya vidheya|bharath ane nenu|duvvada jagannadham|iddarammayilatho|ala vaikunthapurramuloo|jailer|mandaadi|mookuthi|akka|pratap|pritam pedro|ranabaali|karuppu|nagabandham|mathagam|lik: love insurance|dhootha|vishwanath|jana nayagan|rana naidu|game changer|goat|leo|vikram|ponniyin selvan|hanuman|kalki 2898|kalki|lucky baskhar|amaran|veera dheera/i.test(tLower);
    if (isSouthLang || isSouthKeyword) {
      return 'South Indian';
    }

    // 7. Bollywood / Hindi / Indian Regional (Non-South, Non-Bengali)
    const isHindiLang = ['hi', 'pa', 'mr', 'bho', 'gu', 'ur'].includes(lLower);
    const isBollywoodKeyword = /bollywood|punjabi|marathi|bhojpuri|gujarati|ramayana|tum mere ho|scene|dilwali diwali|blind game|kankaan de ohle|drishyam|dangal|gajab raat|adarsh baal vidyalaya|musafir cafe|the paradise|ordinary jackpot|hunkkaar|sardar 2|dhurandhar|war 2|brahmastra|om shanti om|hum aapke|dilwale|scoop|bigg boss|visionquest|brindavihari|pehla pyaar|tu hai meri kiran|chaar yaar|duniya ki thain|bebe main badmash|stree 2|stree|bhool bhulaiyaa|singham|fighter|crew|shaitaan/i.test(tLower);
    if (isHindiLang || isBollywoodKeyword || ((oCountry === 'IN' || cName.includes('india')) && !isSouthKeyword && !isBengaliKeyword)) {
      return 'Bollywood';
    }

    // 8. Thai Cinema & Lakorn
    const isThai = lLower === 'th' || oCountry === 'TH' || cName.includes('thailand') || cName.includes('thai') || secLower.includes('thai');
    const isThaiKeyword = /thai|thailand|lakorn|bangkok|bad genius|girl from nowhere|hormones|pee mak|2gether/i.test(tLower);
    if (isThai || isThaiKeyword) {
      return 'Thai';
    }

    // 9. Hong Kong Cinema & TVB
    const isHongKong = oCountry === 'HK' || cName.includes('hong kong') || cName.includes('hongkong') || lLower === 'yue' || secLower.includes('hong kong');
    const isHongKongKeyword = /hong kong|hongkong|cantonese|tvb|stephen chow|jackie chan|wong kar|ip man|infernal affairs/i.test(tLower);
    if (isHongKong || isHongKongKeyword) {
      return 'Hong Kong';
    }

    // 10. Dynamic Country / Industry Auto-Detection (e.g. Qatar, Spain, France, Indonesia, etc.)
    const DYNAMIC_COUNTRY_MAP = {
      QA: 'Qatar', TH: 'Thai', HK: 'Hong Kong', TW: 'Taiwan', SG: 'Singapore', MY: 'Malaysia',
      ID: 'Indonesian', PH: 'Filipino', VN: 'Vietnamese', ES: 'Spanish', FR: 'French', DE: 'German',
      IT: 'Italian', RU: 'Russian', BR: 'Brazilian', MX: 'Mexican', EG: 'Egyptian', SA: 'Saudi',
      AE: 'Emirati', PK: 'Pakistani', NP: 'Nepali', NG: 'Nigerian', ZA: 'South African',
      SE: 'Swedish', NO: 'Norwegian', DK: 'Danish', IR: 'Iranian'
    };
    if (oCountry && DYNAMIC_COUNTRY_MAP[oCountry]) {
      return DYNAMIC_COUNTRY_MAP[oCountry];
    }
    // If countryName has a specific country that is not Anglo/Hollywood
    if (cName && !/united states|united kingdom|canada|australia|new zealand/i.test(cName)) {
      const cleanCountry = (countryName || '').split(/[,/]/)[0].trim();
      if (cleanCountry && cleanCountry.length > 2) {
        return cleanCountry.charAt(0).toUpperCase() + cleanCountry.slice(1);
      }
    }

    // 11. Western / Hollywood Cinema (Default)
    return 'Hollywood';
  }

  /**
   * Determine exact standard catalog Category matching app schema
   */
  detectCategory(industry = 'Hollywood', type = 'movie', isHindi = false, isBangla = false) {
    const isSeries = type === 'series' || type === 'tv';
    const ind = industry || 'Hollywood';
    if (isSeries) {
      if (ind === 'Korean') return isHindi ? 'Korean (Dubbed) Series' : (isBangla ? 'Korean Series Bangla Dubbed' : 'Korean Series');
      if (ind === 'Japanese') return isHindi ? 'Japanese (Dubbed) Series' : (isBangla ? 'Japanese Series Bangla Dubbed' : 'Japanese Series');
      if (ind === 'Chinese') return isHindi ? 'Chinese (Dubbed) Series' : 'Chinese Drama';
      if (ind === 'Thai') return isHindi ? 'Thai (Dubbed) Series' : 'Thai Series';
      if (ind === 'Hong Kong') return isHindi ? 'Hong Kong (Dubbed) Series' : 'Hong Kong Series';
      if (ind === 'Turkish') return isHindi ? 'Turkish Drama' : 'Turkish Series';
      if (ind === 'Anime') return isHindi ? 'Anime Series (Hindi Dub)' : 'Anime';
      if (ind === 'Bollywood') return 'Bollywood Series';
      if (ind === 'South Indian') return 'South Indian Series';
      if (ind === 'Bengali') return isBangla ? 'Bengali Series' : 'Bengali (Dubbed) Series';
      if (ind === 'Hollywood') return isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
      // Auto dynamic category creation (e.g. Qatar -> Qatar Series)
      return isHindi ? `${ind} (Dubbed) Series` : (isBangla ? `${ind} Series Bangla Dubbed` : `${ind} Series`);
    } else {
      if (ind === 'Korean') return isHindi ? 'Korean (Dubbed) Movies' : 'Korean Movie';
      if (ind === 'Japanese') return isHindi ? 'Japanese (Dubbed) Movies' : 'Japanese Movies';
      if (ind === 'Chinese') return isHindi ? 'Chinese (Dubbed) Movies' : 'Chinese Movies';
      if (ind === 'Thai') return isHindi ? 'Thai (Dubbed) Movies' : 'Thai Movies';
      if (ind === 'Hong Kong') return isHindi ? 'Hong Kong (Dubbed) Movies' : 'Hong Kong Movies';
      if (ind === 'Turkish') return isHindi ? 'Turkish Movies (Hindi)' : 'Turkish Movies';
      if (ind === 'Anime') return isHindi ? 'Anime Movies (Hindi Dub)' : 'Anime Movies';
      if (ind === 'Bollywood') return 'Bollywood Movies';
      if (ind === 'South Indian') return 'South (Dubbed) Movies';
      if (ind === 'Bengali') return 'Bengali';
      if (ind === 'Hollywood') return isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
      // Auto dynamic category creation (e.g. Qatar -> Qatar Movies)
      return isHindi ? `${ind} (Dubbed) Movies` : (isBangla ? `${ind} Movies Bangla Dubbed` : `${ind} Movies`);
    }
  }

  /**
   * Helper to fetch and cache specialized regional/language feeds from MovieBox
   */
  async fetchSpecializedFeedItems(key, queries, defaults = {}, force = false) {
    if (!mbFeedCache.specialized) mbFeedCache.specialized = {};
    const cached = mbFeedCache.specialized[key];
    if (!force && cached && (Date.now() - cached.timestamp < 300000) && Array.isArray(cached.items) && cached.items.length > 0) {
      return cached.items;
    }

    const garbageRegex = /\b(dj song|music video|official song|official music|bangla song|dance song|rhymes|shorts video|nwollywood|kids video|baby song|বাউল গান|ফোক গান|নাচ|ভিডিও গান|concert|mp3|folk song|tiny desk|mixtape|wrestling|worship songs)\b/i;

    const merged = [];
    const seen = new Set();
    for (const q of queries) {
      try {
        const items = await movieboxService.search(q);
        if (Array.isArray(items)) {
          for (const it of items) {
            if (!it.id || seen.has(it.id)) continue;
            const title = it.title || '';
            if (garbageRegex.test(title)) continue;
            // Ensure relevance for Bangla: title must contain bengali, bangla, or tollywood, or Bengali script
            if (defaults.isBangla && !/\[bengali\]|\[bangla\]|\bbengali\b|\bbangla\b|[\u0980-\u09FF]/i.test(title) && !/bengali|bangla/i.test(it.genre || '')) {
              continue;
            }
            seen.add(it.id);
            merged.push({
              ...it,
              ...defaults
            });
          }
        }
      } catch (_) { }
      if (merged.length >= 45) break;
    }

    if (merged.length > 0) {
      mbFeedCache.specialized[key] = { timestamp: Date.now(), items: merged };
      saveFeedCacheToDisk();
      return merged;
    }
    return cached?.items || [];
  }

  /**
   * Get Recent & Trending Releases from MovieBox Live Feed (with smart deduplication)
   */
  async getMovieBoxRecent(filter = 'all', hideImported = false) {
    let sections;
    if (mbFeedCache.sections && (Date.now() - mbFeedCache.timestamp < 300000)) {
      sections = JSON.parse(JSON.stringify(mbFeedCache.sections));
    } else {
      sections = await movieboxService.getHomepage();
      mbFeedCache.sections = JSON.parse(JSON.stringify(sections || []));
      mbFeedCache.timestamp = Date.now();
      saveFeedCacheToDisk();
    }

    // Dynamic category content enrichment: fetch specialized content when a specific feed is selected
    const extraSections = [];
    try {
      if (filter === 'kdrama-hindi' || filter === 'korean' || filter === 'kdrama') {
        const items = await this.fetchSpecializedFeedItems('kdrama-hindi', ['korean drama hindi', 'kdrama hindi', 'korean hindi'], {
          industry: 'Korean',
          isHindi: true,
          audioTag: 'Hindi Dubbed',
          section: 'Korean Drama (Hindi)'
        });
        if (items.length > 0) extraSections.push({ title: 'Korean Drama (Hindi)', items });
      } else if (filter === 'cdrama-hindi' || filter === 'chinese' || filter === 'cdrama') {
        const items = await this.fetchSpecializedFeedItems('cdrama-hindi', ['chinese drama hindi', 'cdrama hindi', 'chinese hindi'], {
          industry: 'Chinese',
          isHindi: true,
          audioTag: 'Hindi Dubbed',
          section: 'Chinese Drama (Hindi)'
        });
        if (items.length > 0) extraSections.push({ title: 'Chinese Drama (Hindi)', items });
      } else if (filter === 'turkish-hindi' || filter === 'turkish') {
        const items = await this.fetchSpecializedFeedItems('turkish-hindi', ['turkish hindi', 'turkish drama hindi', 'turkish series hindi'], {
          industry: 'Turkish',
          isHindi: true,
          audioTag: 'Hindi Dubbed',
          section: 'Turkish Series (Hindi)'
        });
        if (items.length > 0) extraSections.push({ title: 'Turkish Series (Hindi)', items });
      } else if (filter === 'japanese' || filter === 'jdrama') {
        const items = await this.fetchSpecializedFeedItems('japanese', ['japanese drama', 'japanese movie', 'japanese series'], {
          industry: 'Japanese',
          section: 'Japanese Drama & Movies'
        });
        if (items.length > 0) extraSections.push({ title: 'Japanese Drama & Movies', items });
      } else if (filter === 'bollywood' || filter === 'hindi') {
        const items = await this.fetchSpecializedFeedItems('bollywood', ['bollywood', 'hindi dubbed', 'hindi movies'], {
          industry: 'Bollywood',
          isHindi: true,
          audioTag: 'Hindi Dubbed',
          section: 'Bollywood & Hindi'
        });
        if (items.length > 0) extraSections.push({ title: 'Bollywood & Hindi', items });
      } else if (filter === 'anime') {
        const items = await this.fetchSpecializedFeedItems('anime', ['anime', 'anime hindi', 'solo leveling'], {
          industry: 'Anime',
          section: 'Anime & Japanese'
        });
        if (items.length > 0) extraSections.push({ title: 'Anime & Japanese', items });
      } else if (filter === 'trending') {
        const items = await this.fetchSpecializedFeedItems('trending-hindi', ['trending hindi', 'hindi dubbed', 'bollywood'], {
          section: 'Trending Hindi',
          isHindi: true,
          audioTag: 'Hindi Dubbed',
          industry: 'Bollywood'
        });
        if (items.length > 0) extraSections.push({ title: 'Trending Hindi', items });
      } else if (filter === 'all') {
        // Seamlessly merge any cached specialized regional and dubbed categories into All Feeds
        if (mbFeedCache.specialized) {
          for (const [sKey, sVal] of Object.entries(mbFeedCache.specialized)) {
            if (sVal?.items?.length > 0) {
              const secName = sVal.items[0]?.section || sKey;
              extraSections.push({ title: secName, items: sVal.items });
            }
          }
        }
      }
    } catch (_) { }

    const allSections = [...extraSections, ...(sections || [])];
    const content = readContent();

    const existingIds = new Set();
    const existingDetailPaths = new Set();
    const existingExactTitles = new Set();
    const existingCleanTitles = new Set();

    const allCatalog = [...(content.movies || []), ...(content.series || [])];
    for (const m of allCatalog) {
      if (m.id) existingIds.add(String(m.id));
      if (m.subjectId) {
        existingIds.add(String(m.subjectId));
        existingIds.add(`mb-m-${m.subjectId}`);
        existingIds.add(`mb-s-${m.subjectId}`);
      }
      if (m.detailPath) {
        existingDetailPaths.add(m.detailPath.trim().toLowerCase());
      }
      if (m.title) {
        const rawT = m.title.trim().toLowerCase();
        existingExactTitles.add(rawT);
        const cleanT = rawT.replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        if (cleanT) {
          const isH = rawT.includes('hindi') || (m.dubLanguage && m.dubLanguage.toLowerCase().includes('hindi'));
          existingCleanTitles.add(`${cleanT}_${isH ? 'hi' : 'orig'}`);
        }
      }
    }

    const seen = new Set();
    const allItems = [];

    for (const sec of allSections) {
      for (const it of (sec.items || [])) {
        if (!it.id || seen.has(it.id)) continue;
        seen.add(it.id);

        const sid = String(it.subjectId || it.id || '');
        const itPath = (it.detailPath || '').trim().toLowerCase();
        const titleExact = (it.title || '').trim().toLowerCase();

        const tLower = (it.title || '').toLowerCase();
        const secLower = (sec.title || '').toLowerCase();
        const isEnglish = /\[\s*english\s*\]|\(\s*english\s*\)|\benglish\s*dub(bed)?\b/i.test(it.title || '') || it.corner === 'English';
        const isBangla = /\[\s*bangla\s*\]|\[\s*bengali\s*\]|\(\s*bangla\s*\)|\bbangla\s*dub(bed)?\b/i.test(tLower) || it.corner === 'Bengali' || it.corner === 'Bangla' || secLower.includes('bengali dubbed');
        const isHindi = !isEnglish && !isBangla && (/\[\s*hindi\s*\]|\(\s*hindi\s*\)|\bhindi\s*dub(bed)?\b/i.test(tLower) || it.corner === 'Hindi' || it.isHindiDub === true || secLower.includes('hindi dubbed') || secLower.includes('hindi dub'));

        let audioTag = 'Original Audio';
        if (isHindi) audioTag = 'Hindi Dubbed';
        else if (isEnglish) audioTag = 'English Dubbed';
        else if (isBangla) audioTag = 'Bangla Dubbed';

        const baseTitle = (it.title || '')
          .toLowerCase()
          .replace(/\[.*?\]|\(.*?\)/g, '')
          .replace(/\b(s\d+|season\s*\d+|part\s*\d+|s\d+-s\d+)\b/gi, '')
          .replace(/['’]s\b/gi, '')
          .replace(/\bofficials\b/gi, 'official')
          .replace(/[^a-z0-9]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        const itClean = titleExact.replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        const itAudioKey = `${itClean}_${isHindi ? 'hi' : 'orig'}`;

        const alreadyImported = (sid && existingIds.has(sid)) ||
          (sid && existingIds.has(`mb-m-${sid}`)) ||
          (sid && existingIds.has(`mb-s-${sid}`)) ||
          (itPath && existingDetailPaths.has(itPath)) ||
          existingExactTitles.has(titleExact) ||
          (itClean && existingCleanTitles.has(itAudioKey));

        let industry = it.industry || this.detectIndustry(it.title, sec.title, '', '', isBangla);
        if (secLower.includes('korean')) industry = 'Korean';
        else if (secLower.includes('chinese')) industry = 'Chinese';
        else if (secLower.includes('turkish')) industry = 'Turkish';
        else if (secLower.includes('bollywood')) industry = 'Bollywood';
        else if (secLower.includes('anime')) industry = 'Anime';
        else if (secLower.includes('south')) industry = 'South Indian';
        else if (secLower.includes('bengali') || secLower.includes('bangla')) industry = 'Bengali';

        let category = this.detectCategory(industry, it.type, isHindi, isBangla);

        let itemYear = it.year || '2026';
        let itemMonth = '01';
        const mMatch = (it.poster || '').match(/\/(\d{4})\/(\d{2})\//);
        if (mMatch) {
          if (!it.year) itemYear = mMatch[1];
          itemMonth = mMatch[2];
        }

        allItems.push({
          ...it,
          section: it.section || sec.title,
          alreadyImported,
          isHindi,
          isBangla,
          isEnglish,
          audioTag,
          baseTitle,
          industry,
          category,
          year: itemYear,
          month: itemMonth
        });
      }
    }

    let filtered = allItems;
    if (filter === 'trending') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('trending') || (i.section || '').toLowerCase().includes('top') || (i.section || '').toLowerCase().includes('hot') || (i.section || '').toLowerCase().includes('hindi') || i.isHindi);
    } else if (filter === 'movies' || filter === 'cinema') {
      filtered = allItems.filter(i => i.type === 'movie' || (i.section || '').toLowerCase().includes('cinema') || (i.section || '').toLowerCase().includes('movie'));
    } else if (filter === 'series' || filter === 'tv') {
      filtered = allItems.filter(i => i.type === 'series' || (i.section || '').toLowerCase().includes('series') || (i.section || '').toLowerCase().includes('drama') || (i.section || '').toLowerCase().includes('show'));
    } else if (filter === 'kdrama-hindi') {
      filtered = allItems.filter(i => i.industry === 'Korean' || /korean|kdrama|k-drama/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'cdrama-hindi') {
      filtered = allItems.filter(i => i.industry === 'Chinese' || /chinese|cdrama|c-drama|wuxia/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'turkish-hindi') {
      filtered = allItems.filter(i => i.industry === 'Turkish' || /turkish|turkey|dizi/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'kdrama' || filter === 'korean') {
      filtered = allItems.filter(i => i.industry === 'Korean' || /korean|kdrama|k-drama/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'cdrama' || filter === 'chinese') {
      filtered = allItems.filter(i => i.industry === 'Chinese' || /chinese|cdrama|c-drama/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'turkish') {
      filtered = allItems.filter(i => i.industry === 'Turkish' || /turkish|turkey|dizi/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'japanese' || filter === 'jdrama') {
      filtered = allItems.filter(i => (i.industry === 'Japanese' || /japanese|jdrama|j-drama/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || ''))) && !/anime|manga/i.test((i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'thai') {
      filtered = allItems.filter(i => i.industry === 'Thai' || /thai|thailand|lakorn/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'hongkong') {
      filtered = allItems.filter(i => i.industry === 'Hong Kong' || /hong kong|hongkong|cantonese/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'hindi' || filter === 'bollywood') {
      filtered = allItems.filter(i => i.industry === 'Bollywood' || i.isHindi || /hindi|bollywood/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'hollywood') {
      filtered = allItems.filter(i => i.industry === 'Hollywood' || /hollywood|western/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    } else if (filter === 'anime') {
      filtered = allItems.filter(i => i.industry === 'Anime' || /anime|japan|manga|donghua/i.test((i.section || '') + ' ' + (i.category || '') + ' ' + (i.title || '')));
    }

    const unimportedCount = filtered.filter(i => !i.alreadyImported).length;
    let listToPair = hideImported ? filtered.filter(i => !i.alreadyImported) : filtered;

    // Group & pair Original and Hindi versions of the same title so they ALWAYS appear together!
    const grouped = new Map();
    for (const item of listToPair) {
      const bKey = item.baseTitle || item.title.toLowerCase();
      if (!grouped.has(bKey)) grouped.set(bKey, []);
      grouped.get(bKey).push(item);
    }

    const pairedItems = [];
    for (const [_, grp] of grouped) {
      // Sort within the group: Original first, then Hindi, then Bangla
      grp.sort((a, b) => {
        if (!a.isHindi && b.isHindi) return -1;
        if (a.isHindi && !b.isHindi) return 1;
        return 0;
      });
      pairedItems.push(...grp);
    }

    return {
      success: true,
      filter,
      hideImported,
      totalCount: allItems.length,
      filteredCount: filtered.length,
      unimportedCount,
      alreadyImportedCount: filtered.length - unimportedCount,
      items: pairedItems
    };
  }

  /**
   * Dedicated Live Feed of Latest Additions on MovieBox:
   * Categorized by Audio (Original, Hindi Dubbed, Bangla Dubbed)
   * And by Industry (Hollywood, Bollywood, South Indian, Korean, Chinese, Turkish, Anime, Bengali)
   * Tracks:
   * 1. Brand New Titles
   * 2. New Episodes Released for Ongoing Series
   * 3. New Dubbing Added (Hindi/Bangla)
   */
  /**
   * Dedicated Fetcher for "Latest MovieBox Add" Feature (Admin Panel)
   * Connects directly to MovieBox backend database filter feed (/wefeed-h5api-bff/subject/filter)
   * Retrieves genuine chronological uploads across Original Audio, Hindi Dubbed & Bangla Dubbed.
   */
  async getLatestMovieBoxAdditions(query = {}) {
    const audioFilter = String(query.audio || 'all').toLowerCase(); // 'all', 'original', 'hindi', 'bangla'
    const industryFilter = String(query.industry || 'all').toLowerCase(); // 'all', 'hollywood', 'bollywood', etc.
    const typeFilter = String(query.type || 'all').toLowerCase(); // 'all', 'movie', 'series'
    const updateFilter = String(query.update || 'all').toLowerCase(); // 'all', 'new_episodes', 'new_dub', 'unimported'
    const searchQuery = String(query.search || '').trim().toLowerCase();
    const forceRefresh = query.refresh === 'true' || query.force === 'true';

    // 1. Fetch live chronological additions directly from MovieBox backend database + Official MovieBox Home Page (Global + BD)
    reloadFeedCacheFromDiskIfNewer();
    let allSections;
    if (!forceRefresh && mbFeedCache.backendLatestSections && mbFeedCache.backendLatestSections.length > 0 && (Date.now() - (mbFeedCache.backendLatestTimestamp || 0) < 180000)) {
      allSections = JSON.parse(JSON.stringify(mbFeedCache.backendLatestSections));
    } else {
      const [backendSecs, homeFeed] = await Promise.all([
        movieboxService.getBackendLatestFeed({ forceRefresh }).catch(() => null),
        this.getMovieBoxHomePageFeed({ refresh: forceRefresh ? 'true' : 'false' }).catch(() => null)
      ]);
      const combinedSecs = [];
      if (Array.isArray(backendSecs) && backendSecs.length > 0) {
        combinedSecs.push(...backendSecs);
      }
      if (homeFeed && Array.isArray(homeFeed.items) && homeFeed.items.length > 0) {
        // Group Homepage Global + BD items by section so Avengers, Dune, Ramayana, BD Trending are always included
        const bySec = new Map();
        for (const hItem of homeFeed.items) {
          const st = hItem.sectionTitle || 'Official MovieBox Home';
          if (!bySec.has(st)) bySec.set(st, []);
          bySec.get(st).push(hItem);
        }
        for (const [title, items] of bySec.entries()) {
          combinedSecs.push({ title, items });
        }
      }
      if (combinedSecs.length > 0) {
        allSections = combinedSecs;
        mbFeedCache.backendLatestSections = JSON.parse(JSON.stringify(allSections));
        mbFeedCache.backendLatestTimestamp = Date.now();
        saveFeedCacheToDisk();
      } else if (mbFeedCache.backendLatestSections && mbFeedCache.backendLatestSections.length > 0) {
        allSections = JSON.parse(JSON.stringify(mbFeedCache.backendLatestSections));
      } else {
        const hp = await movieboxService.getHomepage().catch(() => []);
        allSections = Array.isArray(hp) && hp.length > 0 ? hp : [];
      }
    }

    const content = readContent();
    const existingSeries = content.series || [];
    const existingMovies = content.movies || [];

    // Map existing catalog for fast O(1) matching
    const seriesBySubjectId = new Map();
    const seriesByDetailPath = new Map();
    const seriesByTitleAndAudio = new Map();

    for (const s of existingSeries) {
      if (s.subjectId) seriesBySubjectId.set(String(s.subjectId), s);
      if (s.detailPath) seriesByDetailPath.set(s.detailPath.trim().toLowerCase(), s);
      if (s.title) {
        const cTitle = s.title.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        const sIsHindi = s.isHindi || /hindi/i.test(s.title) || /hindi/i.test(s.dubLanguage || s.audio || '');
        const sIsBangla = s.isBangla || /bangla|bengali/i.test(s.title) || /bangla|bengali/i.test(s.dubLanguage || s.audio || '');
        const sAudio = sIsBangla ? 'bangla' : (sIsHindi ? 'hindi' : 'original');
        if (cTitle) {
          seriesByTitleAndAudio.set(`${cTitle}_${sAudio}`, s);
          // Only fallback to base title if no specific audio
          if (!seriesByTitleAndAudio.has(cTitle)) seriesByTitleAndAudio.set(cTitle, s);
        }
      }
    }

    const moviesBySubjectId = new Map();
    const moviesByDetailPath = new Map();
    const moviesByTitleAndAudio = new Map();

    for (const m of existingMovies) {
      if (m.subjectId) moviesBySubjectId.set(String(m.subjectId), m);
      if (m.detailPath) moviesByDetailPath.set(m.detailPath.trim().toLowerCase(), m);
      if (m.title) {
        const cTitle = m.title.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        const mIsHindi = m.isHindi || /hindi/i.test(m.title) || /hindi/i.test(m.dubLanguage || m.audio || '');
        const mIsBangla = m.isBangla || /bangla|bengali/i.test(m.title) || /bangla|bengali/i.test(m.dubLanguage || m.audio || '');
        const mAudio = mIsBangla ? 'bangla' : (mIsHindi ? 'hindi' : 'original');
        if (cTitle) {
          moviesByTitleAndAudio.set(`${cTitle}_${mAudio}`, m);
          if (!moviesByTitleAndAudio.has(cTitle)) moviesByTitleAndAudio.set(cTitle, m);
        }
      }
    }

    const seen = new Set();
    const processedItems = [];

    // Today's date for relative upload labeling
    const todayDateStr = new Date().toISOString().split('T')[0];
    const yesterdayDate = new Date(Date.now() - 86400000);
    const yesterdayDateStr = yesterdayDate.toISOString().split('T')[0];

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatUploadDateBadge = (dateStr) => {
      if (!dateStr || dateStr.length < 10) return 'New Release';
      if (dateStr > todayDateStr) return 'Coming Soon';
      if (dateStr === todayDateStr) return 'Added Today';
      if (dateStr === yesterdayDateStr) return 'Added Yesterday';
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const mIdx = parseInt(parts[1], 10) - 1;
        const mName = months[mIdx] || parts[1];
        return `Added ${parseInt(parts[2], 10)} ${mName}`;
      }
      return dateStr;
    };

    for (const sec of allSections) {
      const secTitle = sec.title || '';
      const secLower = secTitle.toLowerCase();

      for (const it of (sec.items || [])) {
        if (!it.id || seen.has(it.id)) continue;
        seen.add(it.id);

        const sid = String(it.subjectId || it.id || '');
        const itPath = (it.detailPath || '').trim().toLowerCase();
        const tLower = (it.title || '').toLowerCase();

        // Filter out promotional non-media clips / songs / trailers / low-quality UGC / sports reviews / Nollywood clips
        if (/\b(nollywood|nwollywood|yoruba|yoruba movie|hausa|african yoruba|african movie|it's showtime|showtime|dj song|music video|official song|official music|bangla song|dance song|rhymes|shorts video|kids video|baby song|বাউল গান|ফোক গান|নাচ|ভিডিও গান|গজল|gojol|লুঙ্গি|নাটক|natok|concert|mp3|folk song|tiny desk|mixtape|wrestling|wwe|raw|smackdown|highlights|review|reaction|vlog|gameplay|worship songs)\b/i.test(tLower)) {
          continue;
        }

        // 1. Audio detection (Accurate Dubbed vs Original Audio distinction)
        const isExplicitEnglishDub = /\[english\]|\(english\)|\benglish\s*dub(bed)?\b/i.test(tLower) || it.corner === 'English';
        const isExplicitBanglaDub = /\[bengali\]|\[bangla\]|\bbengali\s*dub(bed)?\b|\bbangla\s*dub(bed)?\b/i.test(tLower) ||
          it.corner === 'Bengali' || it.corner === 'Bangla' || it.isBanglaDub === true || secLower.includes('bengali dubbed');
        const isExplicitHindiDub = /\[hindi\]|\(hindi\)|\bhindi\s*dub(bed)?\b/i.test(tLower) ||
          it.corner === 'Hindi' || it.isHindiDub === true ||
          secLower.includes('hindi dubbed') || secLower.includes('hindi dub');

        let audioCategory = 'original';
        let audioTag = 'Original Audio';
        if (isExplicitBanglaDub) {
          audioCategory = 'bangla';
          audioTag = 'Bangla Dubbed';
        } else if (isExplicitHindiDub) {
          audioCategory = 'hindi';
          audioTag = 'Hindi Dubbed';
        } else if (isExplicitEnglishDub) {
          audioCategory = 'english';
          audioTag = 'English Dubbed';
        } else {
          audioCategory = 'original';
          audioTag = 'Original Audio';
        }

        // 2. Accurate Industry detection (Origin Country / Production Culture)
        const industry = this.detectIndustry(it.title, secTitle, it.countryName, it.genre, isExplicitBanglaDub);

        // 3. Extract Genuine MovieBox Ingestion & Upload Date (Strictly MovieBox upload date, NOT theatrical release date)
        const posterUrl = it.poster || it.cover?.url || '';
        const trailerUrl = it.trailer?.cover?.url || it.trailer?.videoAddress?.url || '';
        const posterMatch = posterUrl.match(/\/image\/(\d{4})\/(\d{2})\/(\d{2})\//);
        const trailerMatch = trailerUrl.match(/\/vone\/(\d{4})\/(\d{2})\/(\d{2})\//);

        const pDate = posterMatch ? `${posterMatch[1]}-${posterMatch[2]}-${posterMatch[3]}` : '';
        const tDate = trailerMatch ? `${trailerMatch[1]}-${trailerMatch[2]}-${trailerMatch[3]}` : '';
        let relDate = (it.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(it.releaseDate.substring(0, 10))) ? it.releaseDate.substring(0, 10) : '';

        let uploadDate = '';
        if (pDate && pDate <= todayDateStr) {
          // If poster date is valid and in past/today, compare with releaseDate
          if (relDate && relDate <= todayDateStr && relDate > pDate) {
            uploadDate = relDate; // Video/dub released on or after poster ingestion
          } else {
            uploadDate = pDate; // Asset ingested on MovieBox CDN on this date
          }
        } else if (relDate && relDate <= todayDateStr) {
          uploadDate = relDate;
        } else if (tDate && tDate <= todayDateStr) {
          uploadDate = tDate;
        } else if (pDate) {
          uploadDate = todayDateStr; // Capped future date
        } else {
          uploadDate = relDate || todayDateStr;
        }

        const uploadTimestamp = new Date(`${uploadDate}T12:00:00Z`).getTime();
        const isFutureRelease = uploadDate > todayDateStr;

        // 4. Catalog cross-match (language-aware so Hindi/Bangla dubs don't falsely match Original Audio)
        const cleanT = tLower.replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        const matchedSeries = (sid && seriesBySubjectId.get(sid)) ||
          (itPath && seriesByDetailPath.get(itPath)) ||
          (cleanT && seriesByTitleAndAudio.get(`${cleanT}_${audioCategory}`));

        const matchedMovie = (sid && moviesBySubjectId.get(sid)) ||
          (itPath && moviesByDetailPath.get(itPath)) ||
          (cleanT && moviesByTitleAndAudio.get(`${cleanT}_${audioCategory}`));

        const alreadyImported = !!(matchedSeries || matchedMovie);
        const matchedItem = matchedSeries || matchedMovie;

        const isComingSoon = it.hasResource === false ||
          it.hasResource === 0 ||
          (it.appointmentDate && String(it.appointmentDate).trim() !== '') ||
          (it.releaseDate && it.releaseDate.substring(0, 10) > todayDateStr) ||
          /coming soon|upcoming/i.test(secTitle) ||
          /coming soon|upcoming/i.test(it.corner || '') ||
          /coming soon|upcoming/i.test(it.title || '');

        let updateType = isComingSoon ? 'upcoming' : 'new_title';
        let updateBadge = isComingSoon ? 'Coming Soon' : formatUploadDateBadge(uploadDate);
        let hasNewEpisodes = false;
        let newEpisodesCount = 0;
        let fobsEpisodesCount = 0;
        let mbEpisodesTotal = it.episodesCount || it.totalEpisodes || 0;

        if (matchedSeries) {
          let epCount = 0;
          if (Array.isArray(matchedSeries.episodes) && matchedSeries.episodes.length > 0) {
            epCount = Math.max(epCount, matchedSeries.episodes.length);
          }
          if (Array.isArray(matchedSeries.seasons)) {
            const sumSeasons = matchedSeries.seasons.reduce((sum, sea) => sum + (Array.isArray(sea.episodes) ? sea.episodes.length : (sea.episodesCount || sea.episodeCount || 0)), 0);
            epCount = Math.max(epCount, sumSeasons);
          }
          if (matchedSeries.episodesCount) {
            epCount = Math.max(epCount, matchedSeries.episodesCount);
          }
          fobsEpisodesCount = epCount;
          if (mbEpisodesTotal > fobsEpisodesCount && fobsEpisodesCount > 0) {
            newEpisodesCount = mbEpisodesTotal - fobsEpisodesCount;
            hasNewEpisodes = true;
            updateType = 'new_episode';
            updateBadge = `Ep ${fobsEpisodesCount + 1}-${mbEpisodesTotal} Released!`;
          } else if (fobsEpisodesCount >= mbEpisodesTotal && mbEpisodesTotal > 0) {
            hasNewEpisodes = false;
            updateType = 'already_synced';
            updateBadge = matchedSeries.isOngoing ? `Ongoing (Ep ${fobsEpisodesCount})` : 'Synced';
          } else if (fobsEpisodesCount === 0 && mbEpisodesTotal > 0) {
            hasNewEpisodes = false;
            updateType = 'new_title';
            updateBadge = formatUploadDateBadge(uploadDate);
          } else {
            hasNewEpisodes = false;
            updateType = 'already_synced';
            updateBadge = matchedSeries.isOngoing ? `Ongoing (Ep ${fobsEpisodesCount})` : 'Synced';
          }
        } else if (matchedMovie) {
          hasNewEpisodes = false;
          updateType = 'already_synced';
          updateBadge = 'Synced';
        }

        // Determine accurate media type: check subjectType, seasons, episodes, or title
        const isSeriesItem = it.type === 'series' || it.subjectType === 2 || (it.episodesCount && it.episodesCount > 1) || !!matchedSeries;
        const itemType = isSeriesItem ? 'series' : 'movie';

        processedItems.push({
          id: it.id,
          subjectId: sid,
          title: it.title,
          type: itemType,
          poster: it.poster,
          rating: it.rating || '7.8',
          year: it.year || uploadDate.substring(0, 4) || '2026',
          detailPath: it.detailPath,
          section: secTitle,
          audioCategory,
          audioTag,
          industry,
          countryName: it.countryName || industry,
          alreadyImported,
          fobsId: matchedItem ? matchedItem.id : null,
          updateType,
          updateBadge,
          uploadDate,
          uploadTimestamp,
          hasNewEpisodes,
          newEpisodesCount,
          fobsEpisodesCount,
          mbEpisodesTotal,
          hasResource: it.hasResource !== false && it.hasResource !== 0,
          isComingSoon
        });
      }
    }

    // 5. Smart Newest-Release-First Chronological Sort:
    // 1. Playable released content first, Coming Soon / future releases at the bottom
    // 2. Strictly newest release/upload date FIRST (e.g. 2026-12-19 -> 2026-12-18 -> 2026-12-17...)
    // 3. Within same date: newly released episodes & high-interest content (Bangla/Hindi/Bollywood/South/K-Drama/Anime)
    // 4. Unimported before imported
    processedItems.sort((a, b) => {
      // 1. Separate released vs future/coming soon releases (playable content comes first!)
      const isPendingA = (a.isComingSoon || a.uploadDate > todayDateStr) ? 1 : 0;
      const isPendingB = (b.isComingSoon || b.uploadDate > todayDateStr) ? 1 : 0;
      if (isPendingA !== isPendingB) {
        return isPendingA - isPendingB; // Playable released items first, Coming Soon at the bottom
      }

      // 2. Strict newest release/upload date FIRST, with MovieBox Home Banner / Trending headliners
      // from the last 3 days boosted right alongside today's releases (so Avengers: Doomsday, Dune: Part Three, Ramayana appear on Page 1!)
      const relA = (a.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(a.releaseDate) && a.releaseDate.substring(0, 10) <= todayDateStr)
        ? new Date(`${a.releaseDate.substring(0, 10)}T12:00:00Z`).getTime()
        : 0;
      const relB = (b.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(b.releaseDate) && b.releaseDate.substring(0, 10) <= todayDateStr)
        ? new Date(`${b.releaseDate.substring(0, 10)}T12:00:00Z`).getTime()
        : 0;
      const effA = Math.max(a.uploadTimestamp || 0, relA);
      const effB = Math.max(b.uploadTimestamp || 0, relB);

      const threeDaysAgoMs = Date.now() - 3 * 24 * 60 * 60 * 1000;
      const isRecentHeadliner = (it, effTs) => effTs >= threeDaysAgoMs && /banner|trending movies|🔥cinema|trending india|recently added/i.test(String(it.section || ''));
      const headA = isRecentHeadliner(a, effA) ? 1 : 0;
      const headB = isRecentHeadliner(b, effB) ? 1 : 0;
      if (headB !== headA) return headB - headA;

      if (effB !== effA) {
        return effB - effA;
      }

      // 3. Within the same date: newly updated episodes first
      const epRankA = a.hasNewEpisodes ? 1 : 0;
      const epRankB = b.hasNewEpisodes ? 1 : 0;
      if (epRankB !== epRankA) return epRankB - epRankA;

      // 4. Within the same date: prioritize high-interest industry & audio
      const getPriorityScore = (item) => {
        let score = 0;
        const ind = (item.industry || '').toLowerCase();
        const aud = (item.audioCategory || '').toLowerCase();
        if (aud === 'bangla' || aud === 'hindi') score += 20;
        if (ind.includes('bollywood') || ind.includes('south')) score += 15;
        if (ind.includes('korean') || ind.includes('anime')) score += 10;
        if (ind.includes('hollywood')) score += 8;
        if (!item.alreadyImported) score += 5;
        return score;
      };

      const scoreDiff = getPriorityScore(b) - getPriorityScore(a);
      if (scoreDiff !== 0) return scoreDiff;

      // 5. Unimported before imported
      const rankA = !a.alreadyImported ? 1 : 0;
      const rankB = !b.alreadyImported ? 1 : 0;
      return rankB - rankA;
    });

    // 5. Apply filters
    let filtered = processedItems;

    if (audioFilter !== 'all') {
      filtered = filtered.filter(i => i.audioCategory === audioFilter);
    }

    if (industryFilter !== 'all') {
      const indLower = industryFilter.replace(/-/g, ' ');
      filtered = filtered.filter(i => (i.industry || '').toLowerCase().includes(indLower));
    }

    if (typeFilter !== 'all') {
      filtered = filtered.filter(i => i.type === typeFilter);
    }

    if (updateFilter === 'new_episodes') {
      filtered = filtered.filter(i => i.hasNewEpisodes || i.updateType === 'new_episode');
    } else if (updateFilter === 'new_dub') {
      filtered = filtered.filter(i => i.updateType === 'new_dubbing');
    } else if (updateFilter === 'unimported') {
      filtered = filtered.filter(i => !i.alreadyImported);
    } else if (updateFilter === 'coming_soon') {
      filtered = filtered.filter(i => i.isComingSoon || i.updateType === 'upcoming');
    } else if (updateFilter === 'playable') {
      filtered = filtered.filter(i => !i.isComingSoon && i.updateType !== 'upcoming');
    }

    if (searchQuery) {
      filtered = filtered.filter(i => (i.title || '').toLowerCase().includes(searchQuery) ||
        (i.industry || '').toLowerCase().includes(searchQuery) ||
        (i.section || '').toLowerCase().includes(searchQuery));
    }

    return {
      success: true,
      totalCount: processedItems.length,
      filteredCount: filtered.length,
      counts: {
        all: processedItems.length,
        original: processedItems.filter(i => i.audioCategory === 'original').length,
        hindi: processedItems.filter(i => i.audioCategory === 'hindi').length,
        english: processedItems.filter(i => i.audioCategory === 'english').length,
        bangla: processedItems.filter(i => i.audioCategory === 'bangla').length,
        newEpisodes: processedItems.filter(i => i.hasNewEpisodes || i.updateType === 'new_episode').length,
        unimported: processedItems.filter(i => !i.alreadyImported).length,
        comingSoon: processedItems.filter(i => i.isComingSoon || i.updateType === 'upcoming').length,
        playable: processedItems.filter(i => !i.isComingSoon && i.updateType !== 'upcoming').length
      },
      items: filtered
    };
  }

  async _old_getMovieBoxRecent(filter = 'all') {
    const sections = await movieboxService.getHomepage();
    const content = readContent();

    const existingIds = new Set([
      ...(content.movies || []).map(m => String(m.subjectId || m.id)),
      ...(content.series || []).map(s => String(s.subjectId || s.id))
    ]);

    const seen = new Set();
    const allItems = [];

    for (const sec of sections) {
      for (const it of sec.items) {
        if (!it.id || seen.has(it.id)) continue;
        seen.add(it.id);

        const alreadyImported = existingIds.has(String(it.subjectId || it.id)) ||
          existingIds.has(`mb-m-${it.subjectId || it.id}`) ||
          existingIds.has(`mb-s-${it.subjectId || it.id}`);

        allItems.push({
          ...it,
          section: sec.title,
          alreadyImported
        });
      }
    }

    let filtered = allItems;
    if (filter === 'trending') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('trending') || (i.section || '').toLowerCase().includes('top') || (i.section || '').toLowerCase().includes('hot'));
    } else if (filter === 'movies' || filter === 'cinema') {
      filtered = allItems.filter(i => i.type === 'movie' || (i.section || '').toLowerCase().includes('cinema') || (i.section || '').toLowerCase().includes('movie'));
    } else if (filter === 'series' || filter === 'tv') {
      filtered = allItems.filter(i => i.type === 'series' || (i.section || '').toLowerCase().includes('series') || (i.section || '').toLowerCase().includes('drama') || (i.section || '').toLowerCase().includes('show'));
    } else if (filter === 'kdrama-hindi') {
      filtered = allItems.filter(i => {
        const text = ((i.section || '') + ' ' + (i.title || '')).toLowerCase();
        return (text.includes('korean') || text.includes('kdrama') || text.includes('k-drama')) && text.includes('hindi');
      });
    } else if (filter === 'cdrama-hindi') {
      filtered = allItems.filter(i => {
        const text = ((i.section || '') + ' ' + (i.title || '')).toLowerCase();
        return (text.includes('chinese') || text.includes('cdrama') || text.includes('c-drama')) && text.includes('hindi');
      });
    } else if (filter === 'turkish-hindi') {
      filtered = allItems.filter(i => {
        const text = ((i.section || '') + ' ' + (i.title || '')).toLowerCase();
        return (text.includes('turkish') || text.includes('turkey')) && text.includes('hindi');
      });
    } else if (filter === 'kdrama' || filter === 'korean') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('korean') || (i.section || '').toLowerCase().includes('kdrama') || (i.section || '').toLowerCase().includes('k-drama') || (i.title || '').toLowerCase().includes('korean'));
    } else if (filter === 'cdrama' || filter === 'chinese') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('chinese') || (i.section || '').toLowerCase().includes('c-drama') || (i.section || '').toLowerCase().includes('cdrama') || (i.title || '').toLowerCase().includes('chinese'));
    } else if (filter === 'turkish') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('turkish') || (i.section || '').toLowerCase().includes('turkey') || (i.title || '').toLowerCase().includes('turkish'));
    } else if (filter === 'japanese' || filter === 'jdrama') {
      filtered = allItems.filter(i => ((i.section || '').toLowerCase().includes('japanese') || (i.title || '').toLowerCase().includes('japanese') || i.industry === 'Japanese') && !((i.section || '').toLowerCase().includes('anime') || (i.title || '').toLowerCase().includes('anime') || i.industry === 'Anime'));
    } else if (filter === 'thai') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('thai') || (i.title || '').toLowerCase().includes('thai') || i.industry === 'Thai');
    } else if (filter === 'hongkong') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('hong kong') || (i.section || '').toLowerCase().includes('hongkong') || (i.title || '').toLowerCase().includes('hong kong') || i.industry === 'Hong Kong');
    } else if (filter === 'hindi') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('hindi') || (i.title || '').toLowerCase().includes('hindi'));
    } else if (filter === 'bollywood') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('bollywood') || (i.section || '').toLowerCase().includes('south') || (i.section || '').toLowerCase().includes('hindi') || (i.title || '').toLowerCase().includes('hindi'));
    } else if (filter === 'hollywood') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('hollywood') || (i.section || '').toLowerCase().includes('western'));
    } else if (filter === 'anime') {
      filtered = allItems.filter(i => (i.section || '').toLowerCase().includes('anime') || (i.title || '').toLowerCase().includes('anime'));
    }

    return {
      success: true,
      filter,
      totalCount: allItems.length,
      filteredCount: filtered.length,
      unimportedCount: filtered.filter(i => !i.alreadyImported).length,
      items: filtered
    };
  }

  /**
   * Search MovieBox API directly for admin importer
   * Always searches Original and Hindi/Dubbed versions in parallel,
   * tags audio/category/dates, and pairs them side-by-side!
   */
  async searchMovieBox(query) {
    if (!query) return { success: true, items: [] };
    let cleanQ = query.trim();

    // Auto-correct common typos: 'officals' -> 'official', 'officials' -> 'official', 'offical' -> 'official'
    cleanQ = cleanQ.replace(/\boffic?als?\b/gi, 'official');
    cleanQ = cleanQ.replace(/['’]s\b/gi, '');

    const qLower = cleanQ
      .toLowerCase()
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(s\d+|season\s*\d+|part\s*\d+|s\d+-s\d+)\b/gi, '')
      .replace(/['’]s\b/gi, '')
      .replace(/\boffic?als?\b/gi, 'official')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const qWords = qLower.split(/\s+/).filter(w => w.length > 1 && w !== 'hindi' && w !== 'dubbed' && w !== 'bangla');

    // Known global aliases and alternative titles
    const KNOWN_ALIASES = [
      { triggers: ['goblin', 'dokkebbi', 'dokkebi', 'dokkaebi'], aliases: ['guardian the lonely and great god', 'guardian lonely and great god'] },
      { triggers: ['guardian the lonely and great god', 'guardian lonely and great god'], aliases: ['goblin'] },
      { triggers: ['cloy', 'crash landing'], aliases: ['crash landing on you'] },
      { triggers: ['crash landing on you'], aliases: ['cloy'] },
      { triggers: ['dots'], aliases: ['descendants of the sun'] },
      { triggers: ['descendants of the sun'], aliases: ['dots'] },
      { triggers: ['aot'], aliases: ['attack on titan', 'shingeki no kyojin'] },
      { triggers: ['attack on titan', 'shingeki no kyojin'], aliases: ['aot'] },
      { triggers: ['jujutsu'], aliases: ['jujutsu kaisen'] },
      { triggers: ['solo leveling'], aliases: ['ore dake level up'] },
      { triggers: ['ore dake level up'], aliases: ['solo leveling'] },
      { triggers: ['tre', 'remarried empress'], aliases: ['the remarried empress'] },
      { triggers: ['the remarried empress'], aliases: ['remarried empress', 'tre'] },
      { triggers: ['squid game'], aliases: ['ojingeo geim'] },
      { triggers: ['itaewon'], aliases: ['itaewon class'] },
      { triggers: ['demon slayer'], aliases: ['kimetsu no yaiba'] },
      { triggers: ['kimetsu no yaiba'], aliases: ['demon slayer'] },
      { triggers: ['one spring night', 'spring night'], aliases: ['bombam'] },
      { triggers: ['bombam'], aliases: ['one spring night'] },
      { triggers: ['something in the rain'], aliases: ['pretty noona who buys me food'] },
      { triggers: ['hotel del luna'], aliases: ['hotel delluna'] },
      { triggers: ['strong woman do bong soon'], aliases: ['strong girl bong-soon'] },
      { triggers: ['heaven official', 'heaven officials', 'heaven official blessing'], aliases: ["heaven official's blessing", "tian guan ci fu"] }
    ];

    const aliasQueries = [];
    const aliasPhrases = [];
    const aliasWords = new Set();

    for (const entry of KNOWN_ALIASES) {
      if (entry.triggers.some(t => qLower.includes(t)) || entry.aliases.some(a => qLower.includes(a))) {
        for (const al of entry.aliases) {
          if (!aliasQueries.includes(al)) {
            aliasQueries.push(al);
            aliasQueries.push(`${al} hindi`);
          }
          aliasPhrases.push(al);
          al.split(/\s+/).forEach(w => { if (w.length > 2 && w !== 'the' && w !== 'and') aliasWords.add(w); });
        }
        for (const tr of entry.triggers) {
          aliasPhrases.push(tr);
          tr.split(/\s+/).forEach(w => { if (w.length > 2 && w !== 'the' && w !== 'and') aliasWords.add(w); });
        }
      }
    }

    const allowedWords = new Set([...qWords, ...aliasWords]);

    const isHindiQuery = /\bhindi\b/i.test(cleanQ);
    const isBanglaQuery = /\bbangla\b|\bbengali\b/i.test(cleanQ);
    const isGenericHindi = cleanQ.toLowerCase() === 'hindi' || cleanQ.toLowerCase() === 'hindi movies' || cleanQ.toLowerCase() === 'hindi series' || cleanQ.toLowerCase() === 'hindi dubbed';
    const hasSeasonInQuery = /\b(s\d+|season\s*\d+|part\s*\d+)\b/i.test(cleanQ);
    const cleanBaseWithoutSeason = cleanQ
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(s\d+|season\s*\d+|part\s*\d+|s\d+-s\d+)\b/gi, '')
      .replace(/['’]s\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    // 1. Run primary query first (Direct MovieBox results for user query are always preserved)
    const primaryItems = await movieboxService.search(cleanQ);
    const seenMap = new Map();

    if (Array.isArray(primaryItems)) {
      for (const it of primaryItems) {
        const sid = String(it.subjectId || it.id || '');
        if (!sid) continue;
        if (!seenMap.has(sid)) {
          seenMap.set(sid, it);
        } else if (hasSeasonInQuery) {
          const existing = seenMap.get(sid);
          const tLower = (it.title || '').toLowerCase();
          const qSeasonMatch = cleanQ.toLowerCase().match(/\b(s\d+|season\s*\d+)\b/);
          if (qSeasonMatch && tLower.includes(qSeasonMatch[1])) {
            seenMap.set(sid, { ...existing, ...it });
          }
        }
      }
    }

    // 2. Query targeted dubbed & alias variants in secondary pass (capped to prevent 429 rate limit)
    const secondaryQueries = [];
    if (isGenericHindi) {
      secondaryQueries.push('hindi dubbed', 'bollywood');
    } else if (!isHindiQuery) {
      secondaryQueries.push(`${cleanQ} hindi`);
    }

    if (hasSeasonInQuery && cleanBaseWithoutSeason) {
      if (isHindiQuery && !secondaryQueries.includes(cleanBaseWithoutSeason)) {
        secondaryQueries.push(cleanBaseWithoutSeason);
      }
      const hindiBase = `${cleanBaseWithoutSeason.replace(/\bhindi\b/gi, '').trim()} hindi`;
      if (!secondaryQueries.includes(hindiBase) && hindiBase !== cleanQ.toLowerCase()) {
        secondaryQueries.push(hindiBase);
      }
    }

    for (const aq of aliasQueries) {
      if (secondaryQueries.length < 4 && !secondaryQueries.includes(aq) && aq !== cleanQ) {
        secondaryQueries.push(aq);
      }
    }

    if (secondaryQueries.length > 0) {
      const secondaryResults = await Promise.allSettled(
        secondaryQueries.map(async q => {
          const isHQ = /\bhindi\b/i.test(q);
          const res = await movieboxService.search(q);
          if (Array.isArray(res) && isHQ) {
            return res.map(item => {
              const tLower = (item.title || '').toLowerCase();
              const dLower = (item.detailPath || '').toLowerCase();
              const hasHindiDub = Array.isArray(item.dubs) && item.dubs.some(d => /hindi/i.test(d.lanName || d.language || d.name || ''));
              const actuallyHindi = item.isHindi === true || tLower.includes('hindi') || dLower.includes('hindi') || hasHindiDub;
              return {
                ...item,
                isHindi: actuallyHindi,
                audioTag: actuallyHindi ? 'Hindi Dubbed' : (item.audioTag || 'Original Audio')
              };
            });
          }
          return res;
        })
      );

      for (const res of secondaryResults) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const it of res.value) {
            const sid = String(it.subjectId || it.id || '');
            if (!sid) continue;
            if (seenMap.has(sid)) {
              if (hasSeasonInQuery) {
                const existing = seenMap.get(sid);
                const tLower = (it.title || '').toLowerCase();
                const qSeasonMatch = cleanQ.toLowerCase().match(/\b(s\d+|season\s*\d+)\b/);
                if (qSeasonMatch && tLower.includes(qSeasonMatch[1])) {
                  seenMap.set(sid, { ...existing, ...it });
                }
              }
              continue;
            }

            const titleLower = (it.title || '').toLowerCase();
            const itBase = titleLower
              .replace(/\[.*?\]|\(.*?\)/g, '')
              .replace(/[^a-z0-9]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();

            // For secondary queries only: filter out completely unrelated fallback noise
            if (!isGenericHindi && allowedWords.size > 0) {
              const hasMatch = Array.from(allowedWords).some(w => titleLower.includes(w) || itBase.includes(w)) ||
                aliasPhrases.some(ap => titleLower.includes(ap) || itBase.includes(ap));
              if (!hasMatch) {
                continue; // Drop unrelated fallback noise
              }
            }

            seenMap.set(sid, it);
          }
        }
      }
    }

    const content = readContent();
    const existingIds = new Set();
    const existingDetailPaths = new Set();
    const existingExactTitles = new Set();
    const existingCleanTitles = new Set();

    const allCatalog = [...(content.movies || []), ...(content.series || [])];
    for (const m of allCatalog) {
      if (m.id) existingIds.add(String(m.id));
      if (m.subjectId) {
        existingIds.add(String(m.subjectId));
        existingIds.add(`mb-m-${m.subjectId}`);
        existingIds.add(`mb-s-${m.subjectId}`);
      }
      if (m.detailPath) {
        existingDetailPaths.add(m.detailPath.trim().toLowerCase());
      }
      if (m.title) {
        const rawT = m.title.trim().toLowerCase();
        existingExactTitles.add(rawT);
        const cleanT = rawT.replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        if (cleanT) {
          const isH = rawT.includes('hindi') || (m.dubLanguage && m.dubLanguage.toLowerCase().includes('hindi'));
          existingCleanTitles.add(`${cleanT}_${isH ? 'hi' : 'orig'}`);
        }
      }
    }

    // Also include matching existing titles from catalog if user searched for them
    const qCleanTokens = cleanQ.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').split(/\s+/).filter(w => w.length > 2 && w !== 'hindi' && w !== 'dubbed');
    if (qCleanTokens.length > 0) {
      for (const m of allCatalog) {
        const mt = (m.title || '').toLowerCase();
        if (qCleanTokens.every(tk => mt.includes(tk))) {
          const sid = String(m.subjectId || m.id || '');
          if (sid && !seenMap.has(sid)) {
            const isH = mt.includes('hindi') || (m.dubLanguage && /hindi/i.test(m.dubLanguage));
            seenMap.set(sid, {
              id: sid,
              subjectId: sid,
              title: m.title,
              type: m.episodes ? 'series' : (m.type || 'movie'),
              year: m.year || '2026',
              rating: String(m.rating || '8.5'),
              poster: m.poster,
              backdrop: m.cover || m.poster,
              detailPath: m.detailPath || '',
              isHindi: !!isH,
              audioTag: isH ? 'Hindi Dubbed' : 'Original Audio',
              industry: m.industry || 'Hollywood',
              category: m.category || (isH ? 'Hindi Dubbed' : 'Original Audio'),
              alreadyImported: true
            });
          }
        }
      }
    }

    const items = Array.from(seenMap.values());

    // Enrich top items with official TMDb HD poster & backdrop using in-memory cache
    const enriched = await Promise.all(items.slice(0, 50).map(async it => {
      let poster = it.poster;
      let backdrop = it.backdrop || it.cover;
      let tmdbRating = it.rating;
      let tmdbOverview = '';
      let tmdbYear = it.year || '';
      let tmdbMonth = '';
      let tmdbReleaseDate = '';
      let tmdbTitle = '';

      const tLower = (it.title || '').toLowerCase();
      const isEnglish = /\[\s*english\s*\]|\(\s*english\s*\)|\benglish\s*dub(bed)?\b/i.test(it.title || '') || it.corner === 'English';
      const isBangla = /\[\s*bangla\s*\]|\[\s*bengali\s*\]|\(\s*bangla\s*\)|\bbangla\s*dub(bed)?\b/i.test(tLower) || it.corner === 'Bengali' || it.corner === 'Bangla';
      const isHindi = !isEnglish && !isBangla && (/\[\s*hindi\s*\]|\(\s*hindi\s*\)|\bhindi\s*dub(bed)?\b/i.test(tLower) || it.corner === 'Hindi' || it.isHindiDub === true || (it.audioTag && /hindi dubbed/i.test(it.audioTag)));
      let audioTag = 'Original Audio';
      if (isHindi) audioTag = 'Hindi Dubbed';
      else if (isEnglish) audioTag = 'English Dubbed';
      else if (isBangla) audioTag = 'Bangla Dubbed';
      const baseTitle = (it.title || '')
        .toLowerCase()
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .replace(/\b(s\d+|season\s*\d+|part\s*\d+|s\d+-s\d+)\b/gi, '')
        .replace(/['’]s\b/gi, '')
        .replace(/\bofficials\b/gi, 'official')
        .replace(/[^a-z0-9]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      try {
        const cleanName = (it.title || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
        const tmdbType = it.type === 'series' ? 'tv' : 'movie';
        const cacheKey = `${tmdbType}_${cleanName.toLowerCase()}`;
        let tmdbItem = null;
        if (tmdbLookupCache.has(cacheKey)) {
          tmdbItem = tmdbLookupCache.get(cacheKey);
        } else {
          try {
            const tmdbRes = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}?api_key=6e766190399843a3e1d85b68eaa3de69&query=${encodeURIComponent(cleanName)}`, { timeout: 2000 });
            tmdbItem = tmdbRes.data?.results?.[0] || null;
            if (tmdbLookupCache.size > 500) {
              const firstK = tmdbLookupCache.keys().next().value;
              tmdbLookupCache.delete(firstK);
            }
            tmdbLookupCache.set(cacheKey, tmdbItem);
          } catch (_) { }
        }
        if (tmdbItem) {
          if (tmdbItem.poster_path) {
            poster = `https://image.tmdb.org/t/p/w500${tmdbItem.poster_path}`;
          }
          if (tmdbItem.backdrop_path) {
            backdrop = `https://image.tmdb.org/t/p/original${tmdbItem.backdrop_path}`;
          }
          if (tmdbItem.title || tmdbItem.name) {
            tmdbTitle = tmdbItem.title || tmdbItem.name || '';
          }
          if (tmdbItem.vote_average) {
            tmdbRating = tmdbItem.vote_average.toFixed(1);
          }
          if (tmdbItem.overview) {
            tmdbOverview = tmdbItem.overview;
          }
          const relDate = tmdbItem.release_date || tmdbItem.first_air_date || '';
          if (relDate) {
            tmdbReleaseDate = relDate;
            const parts = relDate.split('-');
            if (parts[0]) tmdbYear = parts[0];
            if (parts[1]) tmdbMonth = parts[1];
          }
        }
      } catch (e) { }

      let industry = this.detectIndustry(tmdbTitle || it.title, '', '', '', isBangla);
      let category = this.detectCategory(industry, it.type, isHindi, isBangla);

      let itemYear = tmdbYear || it.year || '2026';
      let itemMonth = tmdbMonth || '01';
      const mMatch = (it.poster || '').match(/\/(\d{4})\/(\d{2})\//);
      if (mMatch && !tmdbMonth) {
        if (!tmdbYear && !it.year) itemYear = mMatch[1];
        itemMonth = mMatch[2];
      }

      const sid = String(it.subjectId || it.id || '');
      const itPath = (it.detailPath || '').trim().toLowerCase();
      const titleExact = (it.title || '').trim().toLowerCase();
      const itClean = titleExact.replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
      const itAudioKey = `${itClean}_${isHindi ? 'hi' : 'orig'}`;

      const alreadyImported = (sid && existingIds.has(sid)) ||
        (sid && existingIds.has(`mb-m-${sid}`)) ||
        (sid && existingIds.has(`mb-s-${sid}`)) ||
        (itPath && existingDetailPaths.has(itPath)) ||
        existingExactTitles.has(titleExact) ||
        (itClean && existingCleanTitles.has(itAudioKey));

      const isComingSoon = it.isComingSoon ||
        it.hasResource === false ||
        it.hasResource === 0 ||
        (it.appointmentDate && String(it.appointmentDate).trim() !== '') ||
        (it.releaseDate && it.releaseDate.substring(0, 10) > new Date().toISOString().split('T')[0]) ||
        /coming soon|upcoming/i.test(it.corner || '') ||
        /coming soon|upcoming/i.test(it.title || '');

      const finalTitle = tmdbTitle ? (isHindi ? `${tmdbTitle} [Hindi]` : (isBangla ? `${tmdbTitle} [Bengali]` : (isEnglish ? `${tmdbTitle} [English]` : tmdbTitle))) : it.title;

      return {
        ...it,
        title: finalTitle,
        originalMbTitle: it.title,
        tmdbTitle,
        poster: poster || it.poster,
        backdrop: backdrop || it.backdrop || poster || it.poster,
        cover: backdrop || it.backdrop || poster || it.poster,
        rating: tmdbRating || it.rating || '8.5',
        overview: tmdbOverview || it.description || '',
        year: itemYear,
        month: itemMonth,
        releaseDate: tmdbReleaseDate || '',
        isHindi,
        isBangla,
        isEnglish,
        audioTag,
        baseTitle,
        industry,
        category,
        alreadyImported,
        isComingSoon: !!isComingSoon,
        hasResource: (it.hasResource !== false && it.hasResource !== 0)
      };
    }));

    // Score relevance so the exact show and its Hindi Dubbed version appear at the very top!
    const scored = enriched.map(it => {
      const tLower = (it.title || '').toLowerCase();
      const tmLower = (it.tmdbTitle || '').toLowerCase();
      const bTitle = it.baseTitle || '';
      let score = 0;

      // Exact match with query or alias or tmdbTitle
      if (bTitle === qLower || aliasPhrases.some(ap => bTitle === ap) || tmLower === qLower || tLower === qLower) {
        score += 6000;
      } else if (bTitle.startsWith(qLower) || aliasPhrases.some(ap => bTitle.startsWith(ap)) || tmLower.startsWith(qLower) || tLower.startsWith(qLower)) {
        score += 3500;
      } else if (tLower.includes(qLower) || aliasPhrases.some(ap => tLower.includes(ap)) || tmLower.includes(qLower)) {
        score += 2000;
      }

      for (const w of qWords) {
        if (tLower.includes(w)) score += 300;
      }
      for (const aw of aliasWords) {
        if (tLower.includes(aw)) score += 200;
      }

      // Heavily penalize AMVs, music videos, fan covers, and songs so actual series/movies are first
      const isMusicOrOst = /amv|music video|official video|official audio|cover|ost|remix|lyrics|song|orchestra ver|fmv\b/i.test(tLower);
      if (isMusicOrOst) {
        score -= 8000;
      }

      // Check if it matches any query or alias word
      let hasAnyWord = false;
      for (const w of allowedWords) {
        if (tLower.includes(w)) { hasAnyWord = true; break; }
      }
      if (!hasAnyWord && allowedWords.size > 0 && !isGenericHindi) {
        score -= 10000;
      }

      // Bonus for real series or movie
      if (it.type === 'series' || it.type === 'movie') {
        score += 200;
      }

      return { ...it, score };
    });

    // Group by baseTitle so Original & Hindi versions ALWAYS pair together side by side!
    const grouped = new Map();
    for (const item of scored) {
      const bKey = item.baseTitle || item.title.toLowerCase();
      if (!grouped.has(bKey)) grouped.set(bKey, []);
      grouped.get(bKey).push(item);
    }

    // Sort groups by highest scoring item
    const sortedGroups = Array.from(grouped.entries()).sort((a, b) => {
      const maxA = Math.max(...a[1].map(x => x.score));
      const maxB = Math.max(...b[1].map(x => x.score));
      return maxB - maxA;
    });

    const pairedItems = [];
    const hasPositiveMatches = sortedGroups.some(([_, grp]) => Math.max(...grp.map(x => x.score)) > 0);

    for (const [_, grp] of sortedGroups) {
      const maxScore = Math.max(...grp.map(x => x.score));
      // If we have positive matching series/movies, skip heavily penalized songs or unrelated items
      if (hasPositiveMatches && maxScore < -3000) {
        continue;
      }

      // Within group: Original first, then Hindi Dubbed
      grp.sort((a, b) => {
        if (!a.isHindi && b.isHindi) return -1;
        if (a.isHindi && !b.isHindi) return 1;
        return 0;
      });
      pairedItems.push(...grp);
    }

    return { success: true, items: pairedItems };
  }

  /**
   * Unified Auto-Detect Engine:
   * Combines TMDb (Official Title, HD Poster, Backdrop, Year, Rating, Genres, Overview)
   * with MovieBox (Subject ID, DetailPath, Stream URL, Seasons/Episodes)
   */
  async autoDetectMedia(query, type = 'movie', subjectId = '', detailPath = '') {
    if (!query && !subjectId) throw new Error('Query or Subject ID is required');
    const cleanQ = (query || '').trim();
    const explicitSubjectId = subjectId ? String(subjectId).trim() : (/^\d+$/.test(cleanQ) ? cleanQ : '');
    const explicitDetailPath = detailPath ? String(detailPath).trim() : '';

    let mbItem = null;
    let mbDetail = null;
    let searchTitle = cleanQ;

    if (explicitSubjectId) {
      try { movieboxService.invalidateCache(explicitSubjectId); } catch (_) { }
      mbDetail = await movieboxService.getDetail(explicitSubjectId, explicitDetailPath, { forceRefresh: true });
      if (mbDetail) {
        searchTitle = cleanQ || mbDetail.title || '';
        mbItem = {
          subjectId: explicitSubjectId,
          title: cleanQ || mbDetail.title || '',
          detailPath: explicitDetailPath || mbDetail.detailPath || '',
          type: mbDetail.type || type
        };
      }
    } else {
      // Search MovieBox for best stream match
      try {
        let mbResults = await movieboxService.search(cleanQ);
        let list = Array.isArray(mbResults) ? mbResults : (mbResults?.items || []);
        if ((!list || list.length === 0) && /\b(s\d+|season\s*\d+)\b/i.test(cleanQ)) {
          const strippedQ = cleanQ.replace(/\b(s\d+|season\s*\d+)\b/gi, '').replace(/\s+/g, ' ').trim();
          const fallbackMb = await movieboxService.search(strippedQ);
          list = Array.isArray(fallbackMb) ? fallbackMb : (fallbackMb?.items || []);
        }
        if (list && list.length > 0) {
          const isHindiReq = /hindi/i.test(cleanQ);
          const isBanglaReq = /bangla|bengali/i.test(cleanQ);
          let matched = list.find(it => {
            const t = (it.title || '').toLowerCase();
            const matchesType = type === 'series' ? (it.type === 'series') : (it.type === 'movie');
            if (!matchesType) return false;
            if (isHindiReq) return t.includes('hindi');
            if (isBanglaReq) return t.includes('bangla') || t.includes('bengali');
            return !t.includes('hindi') && !t.includes('bangla');
          });
          if (!matched) {
            matched = list.find(it => type === 'series' ? (it.type === 'series') : (it.type === 'movie'));
          }
          mbItem = matched || list[0];
          if (mbItem && mbItem.subjectId) {
            try { movieboxService.invalidateCache(mbItem.subjectId); } catch (_) { }
            mbDetail = await movieboxService.getDetail(mbItem.subjectId, mbItem.detailPath, { forceRefresh: true });
            if (mbDetail?.title) {
              searchTitle = cleanQ || mbDetail.title;
            }
          }
        }
      } catch (e) { }
    }

    // Clean searchTitle for TMDb (strip [Hindi], [Bangla], season tags, special chars)
    const cleanName = (cleanQ || searchTitle || '')
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(s\d+|season\s*\d+|part\s*\d+|s\d+-s\d+)\b/gi, '')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const tmdbType = (type === 'series' || (mbItem && mbItem.type === 'series')) ? 'tv' : 'movie';

    let tmdbData = null;
    try {
      const tmdbSearch = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}`, {
        params: {
          api_key: '6e766190399843a3e1d85b68eaa3de69',
          query: cleanName || cleanQ
        },
        timeout: 4500
      });
      let match = tmdbSearch.data?.results?.[0];
      if (!match && /to you/i.test(cleanName)) {
        try {
          const altRes = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}`, {
            params: { api_key: '6e766190399843a3e1d85b68eaa3de69', query: cleanName.replace(/to you/i, 'into you') },
            timeout: 3000
          });
          match = altRes.data?.results?.[0];
        } catch (_) { }
      }
      if (!match) {
        const words = cleanName.split(/\s+/);
        if (words.length > 2) {
          try {
            const shortRes = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}`, {
              params: { api_key: '6e766190399843a3e1d85b68eaa3de69', query: words.slice(0, 3).join(' ') },
              timeout: 3000
            });
            match = shortRes.data?.results?.[0];
          } catch (_) { }
        }
      }
      if (match) {
        const tmdbDetails = await axios.get(`https://api.themoviedb.org/3/${tmdbType}/${match.id}`, {
          params: {
            api_key: '6e766190399843a3e1d85b68eaa3de69',
            append_to_response: 'credits'
          },
          timeout: 4500
        });
        tmdbData = tmdbDetails.data;
      }
    } catch (e) { }

    // Combine metadata
    const isHindiReq = /hindi/i.test(cleanQ) || (mbDetail && mbDetail.isHindi) || (mbItem && mbItem.isHindi);
    const isBanglaReq = /bangla|bengali/i.test(cleanQ) || (mbDetail && mbDetail.isBangla) || (mbItem && mbItem.isBangla);
    let finalTitle = tmdbData?.name || tmdbData?.title || mbDetail?.title || mbItem?.title || cleanName;
    if (isHindiReq && !finalTitle.toLowerCase().includes('hindi')) {
      finalTitle = `${finalTitle} [Hindi]`;
    } else if (isBanglaReq && !finalTitle.toLowerCase().includes('bangla')) {
      finalTitle = `${finalTitle} [Bangla]`;
    }
    const sTagMatch = cleanQ.match(/\b(s\d+|season\s*\d+)\b/i);
    if (sTagMatch && !finalTitle.toLowerCase().includes(sTagMatch[1].toLowerCase())) {
      finalTitle = `${finalTitle} ${sTagMatch[1].toUpperCase()}`;
    }
    const finalYear = (tmdbData?.first_air_date || tmdbData?.release_date || '').split('-')[0] || mbDetail?.year || mbItem?.year || '2026';
    const finalRating = tmdbData?.vote_average ? tmdbData.vote_average.toFixed(1) : (mbDetail?.rating || mbItem?.rating || '8.5');
    const finalGenres = (tmdbData?.genres || []).map(g => g.name).join(', ') || mbDetail?.genre || 'Drama';

    let finalPoster = '';
    if (tmdbData?.poster_path) {
      finalPoster = `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}`;
    } else if (mbDetail?.poster) {
      finalPoster = mbDetail.poster;
    } else if (mbItem?.poster) {
      finalPoster = mbItem.poster;
    }

    let finalBackdrop = '';
    if (tmdbData?.backdrop_path) {
      finalBackdrop = `https://image.tmdb.org/t/p/original${tmdbData.backdrop_path}`;
    } else if (mbDetail?.cover || mbDetail?.backdrop) {
      finalBackdrop = mbDetail.cover || mbDetail.backdrop;
    } else if (finalPoster) {
      finalBackdrop = finalPoster;
    }

    const finalOverview = tmdbData?.overview || mbDetail?.description || '';

    // Detect Industry & Category with Full TMDb Origin + Language Awareness
    const origLang = (tmdbData?.original_language || '').toLowerCase().trim();
    const originCountries = Array.isArray(tmdbData?.origin_country) ? tmdbData.origin_country : [];
    const prodCountries = (tmdbData?.production_countries || []).map(p => p.name || p.iso_3166_1 || '');
    const countryStr = prodCountries.join(' ');
    const primaryCountry = originCountries[0] || (prodCountries[0] || '');

    const isHindiDubbed = /hindi/i.test(cleanQ) || /hindi/i.test(finalTitle) || !!(mbDetail && mbDetail.isHindi) || !!(mbItem && mbItem.isHindi);
    const isBanglaDubbed = /bangla|bengali/i.test(cleanQ) || /bangla|bengali/i.test(finalTitle) || !!(mbDetail && mbDetail.isBangla) || !!(mbItem && mbItem.isBangla);

    const detectedIndustry = this.detectIndustry({
      title: cleanName || finalTitle,
      countryName: countryStr,
      genre: `${finalGenres} ${finalOverview}`,
      isBangla: isBanglaDubbed,
      lang: origLang,
      originCountry: primaryCountry
    });

    const detectedCategory = this.detectCategory(detectedIndustry, type, isHindiDubbed, isBanglaDubbed);

    const isSubjectId = !!explicitSubjectId; const sId = mbItem?.subjectId || mbDetail?.subjectId || (isSubjectId ? cleanQ : '');
    const dPath = mbItem?.detailPath || mbDetail?.detailPath || '';
    const streamUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}` : '';

    let finalSeasons = [];
    const tmdbEps = parseInt(tmdbData?.number_of_episodes, 10) || 0;
    const mbEps = parseInt(mbDetail?.totalEpisodes, 10) || 0;
    let detectedTotalEps = mbEps || tmdbEps;

    let isOngoing = false;
    let totalReleasedEps = 0;
    let totalPlannedEps = 0;

    if (tmdbType === 'tv') {
      const seasonMap = new Map();

      // Check if user specifically queried a single season (e.g. "Arcane [Hindi] S1" -> Season 1 only)
      const requestedSeasonMatch = cleanQ.match(/\b(?:s|season\s*)(\d+)\b/i);
      const requestedSeasonNum = requestedSeasonMatch ? parseInt(requestedSeasonMatch[1], 10) : null;

      // 1. Add MovieBox seasons if available with real released episode counts
      const mbSeasonsList = (mbDetail && Array.isArray(mbDetail.seasons) && mbDetail.seasons.length > 0)
        ? mbDetail.seasons
        : ((mbDetail && (mbDetail.totalEpisodes || mbEps)) ? [{ se: 1, maxEp: mbDetail.totalEpisodes || mbEps || 1 }] : []);

      if (mbSeasonsList.length > 0) {
        for (const s of mbSeasonsList) {
          const seNum = parseInt(s.se, 10) || 1;
          if (requestedSeasonNum && seNum !== requestedSeasonNum) continue;

          let mEp = parseInt(s.maxEp, 10) || 0;
          if (s.allEp) {
            const sc = s.allEp.split(',').filter(Boolean).length;
            if (sc > mEp) mEp = sc;
          }
          if (Array.isArray(s.resolutions)) {
            for (const r of s.resolutions) {
              if (r.epNum && r.epNum > mEp) mEp = r.epNum;
            }
          }
          seasonMap.set(seNum, {
            se: seNum,
            title: `Season ${seNum}`,
            releasedMaxEp: mEp || 1,
            plannedMaxEp: mEp || 1,
            hasMbEpisodes: mEp > 0
          });
        }
      }

      // 2. Enrich with TMDb for plannedMaxEp without inventing nonexistent seasons or fake released episodes
      if (Array.isArray(tmdbData?.seasons) && tmdbData.seasons.length > 0) {
        const validTmdbSeasons = tmdbData.seasons.filter(s => s.season_number > 0);
        for (const ts of validTmdbSeasons) {
          const seNum = ts.season_number;
          const epCount = ts.episode_count || 10;
          if (seasonMap.has(seNum)) {
            const existing = seasonMap.get(seNum);
            if (ts.name) existing.title = ts.name;
            // Planned count can come from TMDb (e.g. 9 or 12 or 16 planned)
            existing.plannedMaxEp = Math.max(epCount, existing.releasedMaxEp || 0);
            // If series is already Ended/Completed on TMDb and MovieBox returned fallback 1, use TMDb's full epCount!
            const isTmdbEnded = tmdbData?.status === 'Ended' || tmdbData?.status === 'Canceled' || (ts.air_date && new Date(ts.air_date).getFullYear() < new Date().getFullYear());
            if (isTmdbEnded && existing.releasedMaxEp <= 1 && epCount > 1) {
              existing.releasedMaxEp = epCount;
            }
          } else {
            // Always include valid TMDb seasons unless user specifically filtered by season
            if (!requestedSeasonNum || requestedSeasonNum === seNum) {
              seasonMap.set(seNum, {
                se: seNum,
                title: ts.name || `Season ${seNum}`,
                releasedMaxEp: epCount,
                plannedMaxEp: epCount
              });
            }
          }
        }
      }

      // 3. Fallback if no seasons found
      if (seasonMap.size === 0) {
        const fallbackEps = detectedTotalEps || tmdbEps || 1;
        seasonMap.set(1, {
          se: 1,
          title: 'Season 1',
          releasedMaxEp: fallbackEps,
          plannedMaxEp: fallbackEps
        });
      }

      for (const [_, s] of seasonMap) {
        totalReleasedEps += (s.releasedMaxEp || 0);
        totalPlannedEps += (s.plannedMaxEp || 0);
      }
      isOngoing = (totalPlannedEps > 0 && totalReleasedEps > 0 && totalReleasedEps < totalPlannedEps && (totalPlannedEps - totalReleasedEps >= 1));

      const sortedSeasons = Array.from(seasonMap.values()).sort((a, b) => a.se - b.se);

      finalSeasons = sortedSeasons.map(s => {
        const seNum = s.se;
        // Prefer actual playable MovieBox episode count when available so TMDb split-episode counts (e.g. 48 vs 24) don't invent broken episodes
        const maxEp = (s.hasMbEpisodes && s.releasedMaxEp > 0)
          ? parseInt(s.releasedMaxEp, 10)
          : Math.max(parseInt(s.plannedMaxEp, 10) || 0, parseInt(s.releasedMaxEp, 10) || 0, 1);
        const eps = [];
        for (let ep = 1; ep <= maxEp; ep++) {
          const epUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${ep}` : '';
          eps.push({
            number: String(ep).padStart(2, '0'),
            episode: ep,
            season: seNum,
            title: `Episode ${ep}`,
            duration: '45 min',
            still: finalPoster,
            streamUrl: epUrl,
            servers: [
              { name: `Server 1 (${isHindiDubbed ? 'Hindi Dub' : 'HD'})`, url: epUrl, quality: '1080p', isDirect: true },
              { name: 'Server 2 (Auto Failover)', url: epUrl, quality: '1080p', isDirect: true }
            ]
          });
        }
        return {
          seasonNumber: seNum,
          title: s.title || `Season ${seNum}`,
          name: s.title || `Season ${seNum}`,
          releasedEpisodesCount: eps.length,
          plannedEpisodesCount: s.plannedMaxEp || eps.length,
          episodesCount: eps.length,
          episodes: eps
        };
      });
      detectedTotalEps = finalSeasons.reduce((sum, s) => sum + s.episodesCount, 0);
    }

    if (!detectedTotalEps) {
      detectedTotalEps = finalSeasons.length > 0 ? finalSeasons.reduce((sum, s) => sum + s.episodesCount, 0) : (tmdbType === 'tv' ? 16 : 1);
    }

    return {
      success: true,
      data: {
        title: finalTitle,
        year: finalYear,
        rating: finalRating,
        genre: finalGenres,
        industry: detectedIndustry,
        category: detectedCategory,
        poster: finalPoster,
        backdrop: finalBackdrop,
        cover: finalBackdrop,
        description: finalOverview,
        duration: tmdbData?.runtime ? `${tmdbData.runtime} min` : '120 min',
        subjectId: sId,
        detailPath: dPath,
        streamUrl: streamUrl,
        isHindi: isHindiDubbed,
        type: tmdbType === 'tv' ? 'series' : 'movie',
        isOngoing,
        releasedEpisodesCount: totalReleasedEps || detectedTotalEps,
        plannedEpisodesCount: totalPlannedEps || detectedTotalEps,
        status: isOngoing ? 'Ongoing' : 'Completed',
        seasonsCount: finalSeasons.length || 1,
        totalEpisodes: detectedTotalEps,
        seasons: finalSeasons,
        episodes: finalSeasons[0]?.episodes || []
      }
    };
  }

  /**
   * Resolve live MovieBox stream & qualities
   */
  async resolveMovieBox(subjectId, detailPath, season = 0, episode = 0) {
    movieboxService.invalidateCache();
    const res = await movieboxService.resolveMedia(subjectId, detailPath, season, episode);
    return { success: !!res, data: res };
  }

  /**
   * 1-Click Import Movie or Series from Moviebox
   */
  async importFromMovieBox(payload) {
    let {
      subjectId,
      detailPath = '',
      title,
      type = 'movie',
      year = '2026',
      rating = '8.0',
      poster = '',
      category = 'Hollywood Movies',
      industry = 'Hollywood',
      audio = 'Hindi dub',
      isHindi = false,
      episodesCount
    } = payload;

    if (!subjectId) {
      throw new Error('subjectId is required for import');
    }

    // Auto-fetch full metadata, total uploaded episodes, and categories from MovieBox
    try { movieboxService.invalidateCache(subjectId); } catch (_) { }
    const autoDetail = await movieboxService.getDetail(subjectId, detailPath, { forceRefresh: true });
    if (autoDetail) {
      if (!title) title = autoDetail.title;
      if (payload.type) type = payload.type;
      else if (autoDetail.type) type = autoDetail.type;
      if (!detailPath) detailPath = autoDetail.detailPath;
      if (!year || year === '2026') year = autoDetail.year || year || '2026';
      if (!rating || rating === '8.0') rating = autoDetail.rating || rating || '8.2';
      if (!industry || industry === 'Hollywood') industry = autoDetail.industry || industry;
      if (!category || category === 'Hollywood Movies') category = autoDetail.category || category;
      if (!poster) poster = autoDetail.poster;
      if (!payload.cover || payload.cover.includes('aoneroom')) payload.cover = autoDetail.cover && !autoDetail.cover.includes('aoneroom') ? autoDetail.cover : undefined;
      if (payload.isHindi === undefined) isHindi = autoDetail.isHindi;
      if (!episodesCount || episodesCount <= 0) episodesCount = autoDetail.totalEpisodes;
    }

    if (!title) title = 'Untitled Content';
    if (!episodesCount || episodesCount <= 0) episodesCount = type === 'series' ? (autoDetail?.totalEpisodes || 16) : 1;

    const content = readContent();

    // Fetch optimized lightweight TMDB poster (50-100KB) instead of raw 7.5MB uncompressed images
    let optPoster = poster;
    let optBackdrop = poster;
    try {
      const cleanName = title.replace(/\[.*?\]|\(.*?\)/g, '').trim();
      const tmdbType = type === 'series' ? 'tv' : 'movie';
      const yearParam = /^\d{4}$/.test(String(year || ''))
        ? (tmdbType === 'tv' ? `&first_air_date_year=${year}` : `&year=${year}`)
        : '';
      const tmdbRes = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}?api_key=6e766190399843a3e1d85b68eaa3de69&query=${encodeURIComponent(cleanName)}${yearParam}`, { timeout: 3000 });
      const tmdbItem = tmdbRes.data?.results?.[0];
      if (tmdbItem && tmdbItem.poster_path) {
        optPoster = `https://image.tmdb.org/t/p/w500${tmdbItem.poster_path}`;
        optBackdrop = tmdbItem.backdrop_path ? `https://image.tmdb.org/t/p/w1280${tmdbItem.backdrop_path}` : (payload.cover || optPoster);
      }
    } catch (e) { }

    if (type === 'movie') {
      const mb = await movieboxService.resolveMedia(subjectId, detailPath, 0, 0);
      if (!mb || !mb.streamUrl) {
        throw new Error('Could not resolve stream URL from MovieBox for this movie');
      }

      const formattedCaptions = (mb.captions || []).map((c, i) => ({
        id: `mb_sub_${c.language}_${i}`,
        label: c.language === 'en' ? 'English' : (c.language === 'hi' ? 'हिन्दी' : c.language),
        language: c.language,
        srclang: c.language,
        src: c.url,
        url: c.url,
        format: c.url && c.url.includes('.srt') ? 'srt' : 'vtt'
      }));

      const finalTitle = isHindi && !title.toLowerCase().includes('hindi') ? `${title} [Hindi]` : title;
      const resName = mb.resolution || 1080;
      const mbQualities = Array.isArray(mb.qualities) ? mb.qualities : [];
      const highBadge = (payload.badgeLeft && /ongoing/i.test(payload.badgeLeft))
        ? payload.badgeLeft
        : resolveHighestQualityBadge({ badgeLeft: payload.badgeLeft && !/^\s*trending\s*$/i.test(payload.badgeLeft) ? payload.badgeLeft : '', quality: payload.quality }, mb, '1080p FHD');

      const newMovie = {
        id: `mb-m-${subjectId}`,
        subjectId,
        detailPath,
        title: finalTitle,
        year: String(year),
        rating: String(rating),
        imdbRating: String(rating),
        poster: optPoster || poster || mb.poster || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=600&q=80',
        backdrop: payload.cover || optBackdrop || poster || mb.poster,
        cover: payload.cover || optBackdrop || poster || mb.poster,
        genre: 'Action, Thriller',
        duration: '2h 00m',
        category,
        industry,
        language: isHindi ? 'Hindi' : 'English',
        dubLanguage: isHindi ? 'Hindi' : 'Original',
        audioTracks: isHindi ? ['Hindi dub', 'Original Audio'] : ['Original Audio'],
        selectedAudio: isHindi ? 'Hindi dub' : 'Original Audio',
        streamUrl: `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=0&ep=0`,
        addedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastEpisodeAddedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        releaseDate: year ? (year + '-10-25') : new Date().toISOString().split('T')[0],
        originalReleaseDate: year ? (year + '-01-01') : '2026-01-01',
        badgeLeft: highBadge,
        badgeRight: isHindi ? 'Hindi' : industry,
        qualities: mbQualities.map(q => `${q.resolution}p`),
        views: 1250,
        servers: [
          {
            name: `Server 1 (${isHindi ? 'Hindi Dub' : 'HD'} - Auto-Renewing ${resName}p)`,
            url: `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=0&ep=0`,
            quality: `${resName}p`,
            audio: isHindi ? 'Hindi dub' : 'Original Audio',
            isDirect: true
          },
          {
            name: 'Server 2 (Direct Fast CDN)',
            url: mb.streamUrl,
            quality: `${resName}p`,
            audio: isHindi ? 'Hindi dub' : 'Original Audio',
            isDirect: true
          },
          ...mbQualities
            .filter(q => parseInt(q.resolution, 10) !== parseInt(resName, 10))
            .map((q, i) => ({
              name: `Server ${i + 3} (${q.resolution}p${q.resolution >= 1080 ? ' FHD' : q.resolution >= 720 ? ' HD' : ''})`,
              url: q.url,
              quality: `${q.resolution}p`,
              audio: isHindi ? 'Hindi dub' : 'Original Audio',
              isDirect: true
            }))
        ],
        captions: formattedCaptions,
        subtitles: formattedCaptions,
        description: `${finalTitle} - Available in high definition on FOBS TV.`,
        isCustom: true
      };

      content.movies = (content.movies || []).filter(m => m.id !== newMovie.id && m.subjectId !== subjectId);
      content.movies.unshift(newMovie);
      if (payload.isFeatured) {
        content.featured = { ...newMovie };
      }
      // Instant cross-worker sync (<2ms) so ALL 8 PM2 workers & apps see this newly imported movie immediately!
      removeDeletedId(newMovie.id);
      recordRecentUpsert('movie', newMovie);
      try {
        const custom = readCustomCatalog();
        if (!Array.isArray(custom.movies)) custom.movies = [];
        const cIdx = custom.movies.findIndex(m => m && m.id === newMovie.id);
        if (cIdx >= 0) custom.movies[cIdx] = { ...custom.movies[cIdx], ...newMovie, isCustom: true };
        else custom.movies.unshift(newMovie);
        writeCustomCatalog(custom);
      } catch (e) { }
      writeContent(content);

      if (payload.addToTrending) {
        try {
          const rank = Math.max(1, Math.min(30, parseInt(payload.trendingRank, 10) || 1));
          this.insertIntoCuratedTrending(newMovie.id, 'movies', rank);
          if ((newMovie.category || '').toLowerCase().includes('anime') || (newMovie.industry || '').toLowerCase() === 'anime') {
            this.insertIntoCuratedTrending(newMovie.id, 'anime', rank);
          }
        } catch (_) { }
      }

      return { success: true, item: newMovie };
    } else {
      // Import Series (Full Multi-Season Support)
      const finalTitle = isHindi && !title.toLowerCase().includes('hindi') ? `${title} [Hindi]` : title;
      const seasonMode = payload.seasonMode || 'all';

      // Determine seasons to import
      const seasons = [];
      let totalEpisodesImported = 0;

      if (Array.isArray(payload.seasons) && payload.seasons.length > 0) {
        // Admin reviewed, added, or removed episodes/seasons in the detailed preview
        for (const ps of payload.seasons) {
          const seNum = ps.seasonNumber !== undefined ? parseInt(ps.seasonNumber, 10) : 1;
          const eps = Array.isArray(ps.episodes) ? ps.episodes : [];
          seasons.push({
            seasonNumber: seNum,
            title: ps.title || `Season ${seNum}`,
            name: ps.title || `Season ${seNum}`,
            year: String(year),
            episodesCount: eps.length,
            episodes: eps
          });
          totalEpisodesImported += eps.length;
        }
      } else {
        let targetSeasons = [];
        if (autoDetail && Array.isArray(autoDetail.seasons) && autoDetail.seasons.length > 0) {
          if (seasonMode !== 'all') {
            const seNum = parseInt(seasonMode, 10);
            const found = autoDetail.seasons.find(s => s.se === seNum);
            if (found) {
              let mEp = parseInt(found.maxEp, 10) || 0;
              if (found.allEp) {
                const sc = found.allEp.split(',').filter(Boolean).length;
                if (sc > mEp) mEp = sc;
              }
              if (Array.isArray(found.resolutions)) {
                for (const r of found.resolutions) {
                  if (r.epNum && r.epNum > mEp) mEp = r.epNum;
                }
              }
              targetSeasons = [{ se: found.se, maxEp: Math.max(mEp, 1) || 16 }];
            } else {
              targetSeasons = [{ se: seNum, maxEp: episodesCount || autoDetail.totalEpisodes || 16 }];
            }
          } else {
            targetSeasons = autoDetail.seasons.map(s => {
              let mEp = parseInt(s.maxEp, 10) || 0;
              if (s.allEp) {
                const sc = s.allEp.split(',').filter(Boolean).length;
                if (sc > mEp) mEp = sc;
              }
              if (Array.isArray(s.resolutions)) {
                for (const r of s.resolutions) {
                  if (r.epNum && r.epNum > mEp) mEp = r.epNum;
                }
              }
              return { se: s.se, maxEp: Math.max(mEp, 1) || 16 };
            });
          }
        } else {
          // If autoDetail had no seasons, probe MovieBox for distinct seasons 1..8
          const probed = [];
          let s1Stream = null;
          for (let s = 1; s <= 8; s++) {
            if (seasonMode !== 'all' && s !== parseInt(seasonMode, 10)) continue;
            try {
              const p = await movieboxService.resolveMedia(subjectId, detailPath, s, 1).catch(() => null);
              if (s === 1) {
                s1Stream = p?.streamUrl;
                let mEp = 1;
                for (let ep = 2; ep <= 30; ep++) {
                  const epP = await movieboxService.resolveMedia(subjectId, detailPath, 1, ep).catch(() => null);
                  if (epP && epP.streamUrl) mEp = ep;
                  else break;
                }
                probed.push({ se: 1, maxEp: Math.max(mEp, episodesCount || (autoDetail ? autoDetail.totalEpisodes : 10) || 10) });
              } else if (p && p.streamUrl && p.streamUrl !== s1Stream) {
                let mEp = 1;
                for (let ep = 2; ep <= 30; ep++) {
                  const epP = await movieboxService.resolveMedia(subjectId, detailPath, s, ep).catch(() => null);
                  if (epP && epP.streamUrl) mEp = ep;
                  else break;
                }
                probed.push({ se: s, maxEp: mEp });
              } else {
                break;
              }
            } catch (_) {
              break;
            }
          }
          targetSeasons = probed.length > 0 ? probed : [{ se: 1, maxEp: episodesCount || 16 }];
        }

        for (const sInfo of targetSeasons) {
          const seNum = sInfo.se;
          const maxEp = Math.max(parseInt(sInfo.maxEp, 10) || 1, 1);
          const seasonEpisodes = [];

          // Pre-resolve episode 1 of this season for resolution, sample duration, and subtitle tracks
          let sampleRes = 1080;
          let sampleQualities = [];
          let sampleDuration = '45 min';
          let sampleCaptions = [];
          let directSampleUrl = '';
          try {
            const sampleMb = await Promise.race([
              movieboxService.resolveMedia(subjectId, detailPath, seNum, 1),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Sample timeout')), 6000))
            ]);
            if (sampleMb) {
              if (sampleMb.resolution) sampleRes = sampleMb.resolution;
              if (Array.isArray(sampleMb.qualities)) sampleQualities = sampleMb.qualities;
              if (sampleMb.duration) sampleDuration = sampleMb.duration;
              if (sampleMb.streamUrl) directSampleUrl = sampleMb.streamUrl;
              if (Array.isArray(sampleMb.captions)) {
                sampleCaptions = sampleMb.captions.map((c, i) => {
                  const l = (c.language || 'en').toLowerCase();
                  const label = l === 'en' ? 'English' : (l === 'hi' ? 'Hindi (हिन्दी)' : (l === 'bn' ? 'Bangla (বাংলা)' : (c.language || 'Subtitle')));
                  return {
                    id: `s${seNum}ep1_sub_${l}_${i}`,
                    label,
                    language: l,
                    srclang: l,
                    src: c.url,
                    url: c.url,
                    format: c.url && c.url.includes('.srt') ? 'srt' : 'vtt'
                  };
                });
              }
            }
          } catch (e) { }

          for (let ep = 1; ep <= maxEp; ep++) {
            const autoRenewEpUrl = `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=${seNum}&ep=${ep}`;
            const epCaptions = sampleCaptions.map((c, idx) => ({
              ...c,
              id: `s${seNum}ep${ep}_sub_${c.language}_${idx}`
            }));

            seasonEpisodes.push({
              number: String(ep).padStart(2, '0'),
              episode: ep,
              season: seNum,
              title: `Episode ${ep}`,
              duration: sampleDuration,
              still: poster,
              stillPath: poster,
              streamUrl: autoRenewEpUrl,
              qualities: sampleQualities.map(q => ({ resolution: q.resolution, label: `${q.resolution}p`, url: autoRenewEpUrl })),
              servers: [
                {
                  name: `Server 1 (${isHindi ? 'Hindi Dub' : 'Original Audio'} - Auto-Renewing ${sampleRes}p)`,
                  url: autoRenewEpUrl,
                  quality: `${sampleRes}p`,
                  audio: isHindi ? 'Hindi dub' : 'Original Audio',
                  isDirect: true
                },
                {
                  name: ep === 1 && directSampleUrl ? 'Server 2 (Direct Fast CDN)' : 'Server 2 (Auto Failover)',
                  url: ep === 1 && directSampleUrl ? directSampleUrl : autoRenewEpUrl,
                  quality: `${sampleRes}p`,
                  audio: isHindi ? 'Hindi dub' : 'Original Audio',
                  isDirect: true
                },
                ...sampleQualities
                  .filter(q => parseInt(q.resolution, 10) !== parseInt(sampleRes, 10))
                  .map((q, idx) => ({
                    name: `Server ${idx + 3} (${q.resolution}p${q.resolution >= 1080 ? ' FHD' : q.resolution >= 720 ? ' HD' : ''})`,
                    url: autoRenewEpUrl,
                    quality: `${q.resolution}p`,
                    audio: isHindi ? 'Hindi dub' : 'Original Audio',
                    isDirect: true
                  }))
              ]
            });
          }

          totalEpisodesImported += seasonEpisodes.length;
          seasons.push({
            seasonNumber: seNum,
            title: `Season ${seNum}`,
            name: `Season ${seNum}`,
            year: String(year),
            episodesCount: seasonEpisodes.length,
            episodes: seasonEpisodes
          });
        }
      }

      if (seasons.length === 0 || totalEpisodesImported === 0) {
        throw new Error('No episodes could be imported for this series');
      }

      const firstSeason = seasons[0];
      const firstEp = firstSeason.episodes[0];
      const durationStr = seasons.length > 1
        ? `${seasons.length} Seasons (${totalEpisodesImported} Episodes)`
        : `${totalEpisodesImported} Episodes`;

      const newSeries = {
        id: `mb-s-${subjectId}`,
        subjectId,
        detailPath,
        title: finalTitle,
        year: String(year),
        rating: String(rating),
        imdbRating: String(rating),
        poster: optPoster || poster || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=600&q=80',
        backdrop: payload.cover || optBackdrop || poster,
        cover: payload.cover || optBackdrop || poster,
        duration: durationStr,
        streamUrl: firstEp.streamUrl,
        servers: firstEp.servers,
        episodesCount: totalEpisodesImported,
        category,
        industry,
        language: isHindi ? 'Hindi' : 'English',
        dubLanguage: isHindi ? 'Hindi' : 'Original',
        audioTracks: isHindi ? ['Hindi dub', 'Original Audio'] : ['Original Audio'],
        selectedAudio: isHindi ? 'Hindi dub' : 'Original Audio',
        seasonsCount: seasons.length,
        addedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastEpisodeAddedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        releaseDate: year ? (year + '-10-25') : new Date().toISOString().split('T')[0],
        originalReleaseDate: year ? (year + '-01-01') : '2026-01-01',
        badgeLeft: (payload.badgeLeft && /ongoing/i.test(payload.badgeLeft))
          ? payload.badgeLeft
          : resolveHighestQualityBadge({ badgeLeft: payload.badgeLeft && !/^\s*trending\s*$/i.test(payload.badgeLeft) ? payload.badgeLeft : '', quality: payload.quality, servers: firstEp.servers, qualities: firstEp.qualities }, null, '1080p FHD'),
        badgeRight: isHindi ? 'Hindi' : industry,
        views: 1250,
        seasons,
        episodes: firstSeason.episodes,
        description: `${finalTitle} - ${durationStr} streaming in HD on FOBS TV.`,
        isCustom: true
      };

      content.series = (content.series || []).filter(s => s.id !== newSeries.id && s.subjectId !== subjectId);
      content.series.unshift(newSeries);
      if (payload.isFeatured) {
        content.featured = { ...newSeries };
      }
      // Instant cross-worker sync (<2ms) so ALL 8 PM2 workers & apps see this newly imported series immediately!
      removeDeletedId(newSeries.id);
      recordRecentUpsert('series', newSeries);
      // Custom catalog persistence is handled asynchronously inside writeContent(content)
      try {
        if (typeof dbService.upsertSeries === 'function') {
          dbService.upsertSeries(newSeries).catch(() => {});
        }
      } catch (_) {}
      writeContent(content);

      if (payload.addToTrending) {
        try {
          const rank = Math.max(1, Math.min(30, parseInt(payload.trendingRank, 10) || 1));
          this.insertIntoCuratedTrending(newSeries.id, 'series', rank);
          if ((newSeries.category || '').toLowerCase().includes('anime') || (newSeries.industry || '').toLowerCase() === 'anime') {
            this.insertIntoCuratedTrending(newSeries.id, 'anime', rank);
          }
        } catch (_) { }
      }

      return { success: true, item: newSeries };
    }
  }

  /**
   * Auto-Batch Import Top N Unimported Recent Items
   */
  async batchImportRecent(count = 5, filter = 'trending') {
    const recent = await this.getMovieBoxRecent(filter);
    const unimported = (recent.items || []).filter(i => !i.alreadyImported).slice(0, count);

    const results = [];
    for (const item of unimported) {
      try {
        const isSeries = item.type === 'series';
        const isHindi = (item.title || '').toLowerCase().includes('hindi') || (item.section || '').toLowerCase().includes('hindi');

        let category = 'Hollywood Movies';
        let industry = 'Hollywood';
        if (isSeries) {
          category = 'Web Series';
        } else if ((item.section || '').toLowerCase().includes('bollywood')) {
          category = 'Bollywood Movies';
          industry = 'Bollywood';
        } else if ((item.section || '').toLowerCase().includes('south')) {
          category = 'South Indian Hindi Dubbed';
          industry = 'Tollywood';
        }

        const res = await this.importFromMovieBox({
          subjectId: item.subjectId || item.id,
          detailPath: item.detailPath || '',
          title: item.title,
          year: item.year || '2026',
          rating: item.rating || '8.0',
          poster: item.poster,
          type: item.type,
          category,
          industry,
          isHindi,
          episodesCount: isSeries ? undefined : 1
        });
        results.push({ id: item.id, title: item.title, success: true });
      } catch (e) {
        results.push({ id: item.id, title: item.title, success: false, error: e.message });
      }
    }

    return {
      success: true,
      requestedCount: count,
      importedCount: results.filter(r => r.success).length,
      results
    };
  }

  /**
   * Save or Update Movie
   */
  saveMovie(movie) {
    if (!movie.title) throw new Error('Movie title is required');
    const content = readContent();
    if (!movie.id) {
      movie.id = `movie_${Date.now()}`;
    }
    removeDeletedId(movie.id);

    const existingMovie = (content.movies || []).find(m => m.id === movie.id);
    const now = new Date().toISOString();
    movie.addedAt = movie.addedAt || existingMovie?.addedAt || now;
    movie.createdAt = movie.createdAt || existingMovie?.createdAt || now;
    movie.releaseDate = movie.releaseDate || (movie.year ? (movie.year + '-10-25') : now.split('T')[0]);
    movie.badgeLeft = normalizeSavedBadgeLeft(movie, existingMovie);
    movie.views = movie.views !== undefined ? parseInt(movie.views, 10) : 1250;
    movie.isCustom = true;
    movie.type = 'movie';
    movie.cover = movie.cover || movie.backdrop || movie.poster;
    movie.backdrop = movie.backdrop || movie.cover;

    if (movie.views !== undefined) {
      const viewsMap = readViewsMap();
      viewsMap[movie.id] = parseInt(movie.views, 10) || 0;
      writeViewsMap(viewsMap);
    }

    if (movie.isFeatured) {
      content.featured = { ...movie };
    }

    const idx = existingMovie ? (content.movies || []).findIndex(m => m.id === movie.id) : -1;
    if (idx >= 0) {
      content.movies[idx] = { ...content.movies[idx], ...movie };
    } else {
      content.movies.unshift(movie);
    }

    // Custom catalog persistence is handled asynchronously inside writeContent(content) so HTTP returns in <20ms

    // Instant cross-worker visibility (<2ms) so all 8 PM2 workers serve this movie immediately
    recordRecentUpsert('movie', movie);

    // Persist to MongoDB for absolute permanence
    try {
      if (typeof dbService.upsertMovie === 'function') {
        dbService.upsertMovie(movie).catch(e => console.warn('[adminService] Mongo upsertMovie error:', e.message));
      }
    } catch (e) { }

    writeContent(content);
    return { success: true, movie };
  }

  /**
   * Delete Movie
   */
  deleteMovie(id) {
    const targetId = String(id || '').trim();
    addDeletedId(targetId);
    const content = readContent();
    content.movies = (content.movies || []).filter(m => m && String(m.id) !== targetId);

    try {
      if (typeof dbService.deleteMovie === 'function') {
        dbService.deleteMovie(targetId).catch(e => console.warn('[adminService] Mongo deleteMovie error:', e.message));
      }
    } catch (e) { }

    writeContent(content, { deletedIds: [targetId] });
    return { success: true };
  }

  /**
   * Save or Update Series
   */
  saveSeries(series) {
    if (!series.title) throw new Error('Series title is required');
    const content = readContent();
    if (!series.id) {
      series.id = `series_${Date.now()}`;
    }
    removeDeletedId(series.id);

    // Check if series already exists to preserve existing multi-season episodes if not passed in payload
    const existingSeries = (content.series || []).find(s => s.id === series.id || (series.subjectId && (s.subjectId === series.subjectId || s.id === `mb-s-${series.subjectId}`)));
    const now = new Date().toISOString();
    series.addedAt = series.addedAt || existingSeries?.addedAt || now;
    series.createdAt = series.createdAt || existingSeries?.createdAt || now;
    series.releaseDate = series.releaseDate || (series.year ? (series.year + '-10-25') : now.split('T')[0]);
    series.badgeLeft = normalizeSavedBadgeLeft(series, existingSeries);
    series.views = series.views !== undefined ? parseInt(series.views, 10) : 1250;
    series.isCustom = true;
    series.type = 'series';
    if (existingSeries) {
      if (!series.subjectId && existingSeries.subjectId) series.subjectId = existingSeries.subjectId;
      if (!series.detailPath && existingSeries.detailPath) series.detailPath = existingSeries.detailPath;
    }
    if (existingSeries && Array.isArray(existingSeries.seasons) && existingSeries.seasons.length > 0) {
      if (!Array.isArray(series.seasons) || series.seasons.length === 0) {
        series.seasons = existingSeries.seasons;
        series.seasonsCount = existingSeries.seasonsCount || existingSeries.seasons.length;
      }
      if (!Array.isArray(series.episodes) || series.episodes.length === 0) {
        series.episodes = existingSeries.episodes || series.seasons[0]?.episodes || [];
        series.episodesCount = existingSeries.episodesCount || series.seasons.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
      }
      if (!series.streamUrl && existingSeries.streamUrl) {
        series.streamUrl = existingSeries.streamUrl;
      }
    }

    // Auto-repair episodes if subjectId exists (MovieBox only) and episodes are missing or empty
    const isHdhubSeries = series.source === 'hdhub4u' || String(series.id || '').startsWith('hdhub-');
    if (!isHdhubSeries && series.subjectId && (!series.episodes || series.episodes.length === 0)) {
      const sId = series.subjectId;
      const dPath = series.detailPath || '';
      if (!Array.isArray(series.seasons) || series.seasons.length === 0) {
        series.seasons = [{ seasonNumber: 1, title: 'Season 1', episodesCount: 16, episodes: [] }];
      }
      series.seasons.forEach((season, sIdx) => {
        const seNum = season.seasonNumber || (sIdx + 1);
        if (!Array.isArray(season.episodes) || season.episodes.length === 0) {
          const maxEp = Math.max(parseInt(season.maxEp || season.episodesCount, 10) || 16, 1);
          season.episodes = [];
          for (let ep = 1; ep <= maxEp; ep++) {
            const epUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${ep}`;
            season.episodes.push({
              number: String(ep).padStart(2, '0'),
              episode: ep,
              season: seNum,
              title: `Episode ${ep}`,
              duration: '45 min',
              still: series.poster,
              streamUrl: epUrl,
              servers: [
                { name: 'Server 1 (Auto-Renewing HD)', url: epUrl, quality: '1080p', isDirect: true },
                { name: 'Server 2 (Auto Failover)', url: epUrl, quality: '1080p', isDirect: true }
              ]
            });
          }
          season.episodesCount = season.episodes.length;
        }
      });
      series.episodes = series.seasons[0]?.episodes || [];
      series.streamUrl = series.episodes[0]?.streamUrl || '';
      series.seasonsCount = series.seasons.length;
      series.episodesCount = series.seasons.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
    }

    if (series.views !== undefined) {
      const viewsMap = readViewsMap();
      viewsMap[series.id] = parseInt(series.views, 10) || 0;
      writeViewsMap(viewsMap);
    }

    if (series.isFeatured) {
      content.featured = { ...series };
    }

    const idx = (content.series || []).findIndex(s => s.id === series.id);
    if (idx >= 0) {
      content.series[idx] = { ...content.series[idx], ...series };
    } else {
      content.series.unshift(series);
    }

    // Custom catalog persistence is handled asynchronously inside writeContent(content) so HTTP returns in <20ms

    // Instant cross-worker visibility (<2ms) so all 8 PM2 workers serve this series immediately
    recordRecentUpsert('series', series);

    // Persist to MongoDB for absolute permanence
    try {
      if (typeof dbService.upsertSeries === 'function') {
        dbService.upsertSeries(series).catch(e => console.warn('[adminService] Mongo upsertSeries error:', e.message));
      }
    } catch (e) { }

    writeContent(content);
    return { success: true, series };
  }

  /**
   * Delete Series
   */
  deleteSeries(id) {
    const targetId = String(id || '').trim();
    addDeletedId(targetId);
    const content = readContent();
    content.series = (content.series || []).filter(s => s && String(s.id) !== targetId);

    try {
      if (typeof dbService.deleteSeries === 'function') {
        dbService.deleteSeries(targetId).catch(e => console.warn('[adminService] Mongo deleteSeries error:', e.message));
      }
    } catch (e) { }

    writeContent(content, { deletedIds: [targetId] });
    return { success: true };
  }

  /**
   * Save Live TV Channel
   */
  saveChannel(channel) {
    if (!channel.name || !channel.streamUrl) throw new Error('Channel name and streamUrl required');
    const content = readContent();
    if (!content.liveTv) content.liveTv = [];

    if (!channel.id) {
      channel.id = `ch_${Date.now()}`;
    }

    const idx = content.liveTv.findIndex(c => c.id === channel.id);
    if (idx >= 0) {
      content.liveTv[idx] = { ...content.liveTv[idx], ...channel };
    } else {
      content.liveTv.push(channel);
    }

    // Persist to git-immune custom catalog
    try {
      const custom = readCustomCatalog();
      if (!Array.isArray(custom.liveTv)) custom.liveTv = [];
      const cIdx = custom.liveTv.findIndex(t => t.id === channel.id || (t.name && t.name.trim().toLowerCase() === channel.name.trim().toLowerCase()));
      if (cIdx >= 0) custom.liveTv[cIdx] = { ...custom.liveTv[cIdx], ...channel };
      else custom.liveTv.push(channel);
      writeCustomCatalog(custom);
    } catch (e) { }

    writeContent(content);
    return { success: true, channel };
  }

  /**
   * Delete Live TV Channel
   */
  deleteChannel(id) {
    const content = readContent();
    content.liveTv = (content.liveTv || []).filter(c => c.id !== id);
    try {
      const custom = readCustomCatalog();
      if (Array.isArray(custom.liveTv)) {
        custom.liveTv = custom.liveTv.filter(t => t.id !== id);
        writeCustomCatalog(custom);
      }
    } catch (e) { }
    writeContent(content);
    return { success: true };
  }

  /**
   * Get User Requests
   */
  saveRequest(req) {
    if (!req.title) throw new Error('Title is required');
    const list = readRequests();
    const newReq = {
      id: req.id || `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      googleId: req.googleId || 'guest',
      userName: req.userName || req.userEmail || 'FOBS TV App User',
      title: req.title.trim(),
      type: req.type || 'Movie',
      year: req.year || '',
      language: req.language || 'Hindi Dubbed',
      notes: req.notes || '',
      status: req.status || 'Pending',
      createdAt: req.createdAt || new Date().toISOString()
    };
    list.unshift(newReq);
    writeRequests(list);
    return { success: true, request: newReq };
  }

  getRequests() {
    return { success: true, requests: readRequests() };
  }

  /**
   * Update Request Status
   */
  updateRequestStatus(id, status) {
    const list = readRequests();
    const idx = list.findIndex(r => r.id === id || String(r._id) === String(id));
    if (idx >= 0) {
      const stLower = String(status || '').toLowerCase();
      list[idx].status = status;
      list[idx].updatedAt = new Date().toISOString();
      if (stLower === 'approved' || stLower === 'added') {
        list[idx].popupPending = true;
        list[idx].approvedAt = new Date().toISOString();
        list[idx].fbWarningPending = false;
        list[idx].fbRejectDeadline = null;
      } else if (stLower === 'rejected') {
        list[idx].fbWarningPending = false;
      }
      writeRequests(list);
      return { success: true, request: list[idx] };
    }
    throw new Error('Request not found');
  }

  warnRequestFbPost(id) {
    const list = readRequests();
    const idx = list.findIndex(r => r.id === id || String(r._id) === String(id));
    if (idx >= 0) {
      const now = Date.now();
      list[idx].fbWarnedAt = new Date(now).toISOString();
      list[idx].fbWarningPending = true;
      list[idx].updatedAt = new Date(now).toISOString();
      writeRequests(list);
      return { success: true, request: list[idx] };
    }
    throw new Error('Request not found');
  }

  getMyRequestUpdates({ userId, googleId, deviceId, userEmail, userName, requestIds } = {}) {
    const list = readRequests();
    const idList = Array.isArray(requestIds) ? requestIds.map(String) : [];
    const uId = userId ? String(userId).trim() : '';
    const gId = googleId && googleId !== 'guest' ? String(googleId).trim() : '';
    const dId = deviceId ? String(deviceId).trim() : '';
    const email = userEmail ? String(userEmail).trim().toLowerCase() : '';
    const name = userName ? String(userName).trim().toLowerCase() : '';

    return list.filter(r => {
      const st = String(r.status || 'pending').toLowerCase();
      const isStatusUpdate = (st === 'approved' || st === 'added') && r.popupPending === true;
      const isFbWarning = st === 'pending' && r.fbWarningPending === true;
      if (!isStatusUpdate && !isFbWarning) return false;
      const rId = String(r.id || '');
      if (idList.length > 0 && idList.includes(rId)) return true;
      if (email && r.userEmail && String(r.userEmail).trim().toLowerCase() === email) return true;
      if (gId && r.googleId && String(r.googleId) === gId) return true;
      if (uId && r.userId && String(r.userId) === uId) return true;
      if (dId && r.deviceId && String(r.deviceId) === dId) return true;
      if (name && name !== 'viewer' && name !== 'guest' && r.userName && String(r.userName).trim().toLowerCase() === name) return true;
      return false;
    });
  }

  getMyRequestHistory({ userId, googleId, deviceId, userEmail, userName, requestIds } = {}) {
    const list = readRequests();
    const idList = Array.isArray(requestIds) ? requestIds.map(String) : [];
    const uId = userId ? String(userId).trim() : '';
    const gId = googleId && googleId !== 'guest' ? String(googleId).trim() : '';
    const dId = deviceId ? String(deviceId).trim() : '';
    const email = userEmail ? String(userEmail).trim().toLowerCase() : '';
    const name = userName ? String(userName).trim().toLowerCase() : '';

    const matched = list.filter(r => {
      if (!r) return false;
      const rId = String(r.id || r._id || '');
      if (idList.length > 0 && rId && idList.includes(rId)) return true;
      if (email && r.userEmail && String(r.userEmail).trim().toLowerCase() === email) return true;
      if (gId && r.googleId && String(r.googleId) === gId) return true;
      if (uId && r.userId && String(r.userId) === uId) return true;
      if (dId && r.deviceId && String(r.deviceId) === dId) return true;
      if (name && name !== 'viewer' && name !== 'guest' && name !== 'fobs tv app user' && r.userName && String(r.userName).trim().toLowerCase() === name) return true;
      return false;
    });

    return matched.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()).slice(0, 60);
  }

  ackRequestUpdate(id) {
    const list = readRequests();
    const idx = list.findIndex(r => String(r.id) === String(id) || String(r._id) === String(id));
    if (idx >= 0) {
      list[idx].popupPending = false;
      list[idx].fbWarningPending = false;
      list[idx].popupAckAt = new Date().toISOString();
      writeRequests(list);
      return { success: true };
    }
    return { success: false, error: 'Request not found' };
  }

  /**
   * System Notifications & In-App Announcements
   */
  getNotifications() {
    return { success: true, notifications: readNotifications() };
  }

  saveNotification(notif) {
    const isPoll = !!(notif.poll && notif.poll.enabled);
    if (!notif.title || (!notif.message && !isPoll)) throw new Error('Title and message (or poll options) are required');
    const list = readNotifications();
    const id = notif.id || `notif_${Date.now()}`;
    const existingIndex = list.findIndex(n => n.id === id);
    const existing = existingIndex !== -1 ? list[existingIndex] : null;

    let pollData = null;
    if (notif.poll && notif.poll.enabled && Array.isArray(notif.poll.options)) {
      const cleanOpts = notif.poll.options
        .map((o, idx) => ({
          id: String(o?.id || `opt_${idx + 1}`).trim(),
          text: String(typeof o === 'string' ? o : (o?.text || '')).trim()
        }))
        .filter(o => o.text.length > 0)
        .slice(0, 6);
      if (cleanOpts.length >= 2) {
        const prevUserVotes = (existing?.poll?.userVotes && typeof existing.poll.userVotes === 'object') ? existing.poll.userVotes : {};
        const validIds = new Set(cleanOpts.map(o => o.id));
        const filteredUserVotes = {};
        const counts = {};
        cleanOpts.forEach(o => { counts[o.id] = 0; });
        Object.entries(prevUserVotes).forEach(([uid, v]) => {
          const optId = typeof v === 'string' ? v : v?.optionId;
          if (optId && validIds.has(optId)) {
            filteredUserVotes[uid] = v;
            counts[optId] = (counts[optId] || 0) + 1;
          }
        });
        pollData = {
          enabled: true,
          question: String(notif.poll.question || '').trim(),
          options: cleanOpts.map(o => ({ id: o.id, text: o.text, votes: counts[o.id] || 0 })),
          userVotes: filteredUserVotes
        };
      }
    }

    const newNotif = {
      id,
      title: notif.title.trim(),
      message: (notif.message || '').trim(),
      tag: notif.tag || 'Notice',
      isPopup: notif.isPopup !== undefined ? !!notif.isPopup : true,
      image: (notif.image || '').trim(),
      link: (notif.link || '').trim(),
      linkText: (notif.linkText || '').trim(),
      poll: pollData,
      active: notif.active !== undefined ? !!notif.active : true,
      likes: existing?.likes || 0,
      dislikes: existing?.dislikes || 0,
      userReactions: existing?.userReactions || {},
      comments: existing?.comments || [],
      time: 'Just now',
      unread: true,
      createdAt: existing?.createdAt || new Date().toISOString()
    };

    if (existingIndex !== -1) {
      list[existingIndex] = { ...list[existingIndex], ...newNotif };
    } else {
      list.unshift(newNotif);
    }

    writeNotifications(list);
    return { success: true, notification: newNotif };
  }

  deleteNotification(id) {
    let list = readNotifications();
    list = list.filter(n => n.id !== id);
    writeNotifications(list);
    return { success: true };
  }

  toggleNotificationPopup(id) {
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };
    item.isPopup = !item.isPopup;
    writeNotifications(list);
    return { success: true, isPopup: item.isPopup };
  }

  // ==========================================
  // RUNNING NOTICE (BREAKING NEWS TICKER)
  // ==========================================
  getRunningNotices() {
    return { success: true, notices: readRunningNotices() };
  }

  getActiveRunningNotice(userId = null) {
    const list = readRunningNotices();
    const active = list.find(n => n.isActive === true);
    if (!active) return { success: true, notice: null };
    let myReaction = null;
    if (userId && active.userReactions && active.userReactions[userId]) {
      const r = active.userReactions[userId];
      myReaction = typeof r === 'string' ? r : r.type;
    }
    return {
      success: true,
      notice: {
        ...active,
        likes: typeof active.likes === 'number' ? active.likes : 0,
        dislikes: typeof active.dislikes === 'number' ? active.dislikes : 0,
        commentsCount: Array.isArray(active.comments) ? active.comments.length : 0,
        myReaction
      }
    };
  }

  reactToRunningNotice(id, userId, reactionType, userName = '') {
    if (!id || !userId || !['like', 'dislike'].includes(reactionType)) {
      return { success: false, error: 'Invalid reaction parameters' };
    }
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Notice not found' };

    if (!item.userReactions) item.userReactions = {};
    if (typeof item.likes !== 'number') item.likes = 0;
    if (typeof item.dislikes !== 'number') item.dislikes = 0;

    const prev = item.userReactions[userId];
    const prevType = typeof prev === 'string' ? prev : prev?.type;
    let myReaction = null;

    if (prevType === reactionType) {
      delete item.userReactions[userId];
      if (reactionType === 'like') item.likes = Math.max(0, item.likes - 1);
      if (reactionType === 'dislike') item.dislikes = Math.max(0, item.dislikes - 1);
      myReaction = null;
    } else {
      if (prevType === 'like') item.likes = Math.max(0, item.likes - 1);
      if (prevType === 'dislike') item.dislikes = Math.max(0, item.dislikes - 1);

      item.userReactions[userId] = {
        type: reactionType,
        userName: userName || ('User_' + String(userId).slice(-4)),
        userId,
        time: new Date().toISOString()
      };
      if (reactionType === 'like') item.likes += 1;
      if (reactionType === 'dislike') item.dislikes += 1;
      myReaction = reactionType;
    }

    writeRunningNotices(list);
    return {
      success: true,
      likes: item.likes,
      dislikes: item.dislikes,
      myReaction
    };
  }

  getRunningNoticeComments(id) {
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Notice not found', comments: [] };
    return {
      success: true,
      comments: Array.isArray(item.comments) ? item.comments : []
    };
  }

  addRunningNoticeComment(id, commentData) {
    if (!id || !commentData || !commentData.text) {
      return { success: false, error: 'Comment text is required' };
    }
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Notice not found' };

    if (!Array.isArray(item.comments)) item.comments = [];
    const newComment = {
      id: `c_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      userId: commentData.userId ? String(commentData.userId) : '',
      name: (commentData.name || 'FOBS Member').trim(),
      avatar: commentData.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(commentData.name || 'User')}`,
      text: commentData.text.trim().substring(0, 500),
      createdAt: new Date().toISOString()
    };

    item.comments.push(newComment);
    writeRunningNotices(list);
    return {
      success: true,
      comment: newComment,
      commentsCount: item.comments.length
    };
  }

  addRunningNoticeCommentReply(id, commentId, replyText, author = 'FOBS TV Admin') {
    if (!id || !commentId || !replyText) {
      return { success: false, error: 'Notice ID, comment ID, and reply text are required' };
    }
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Running notice not found' };

    const comment = (item.comments || []).find(c => c.id === commentId);
    if (!comment) return { success: false, error: 'Comment not found' };

    if (!Array.isArray(comment.replies)) comment.replies = [];
    const replyObj = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      author: author || 'FOBS TV Admin',
      role: 'admin',
      text: replyText.trim(),
      createdAt: new Date().toISOString()
    };
    comment.replies.push(replyObj);
    writeRunningNotices(list);
    return {
      success: true,
      reply: replyObj,
      comment
    };
  }

  deleteRunningNoticeComment(id, commentId) {
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Running notice not found' };
    const before = (item.comments || []).length;
    item.comments = (item.comments || []).filter(c => c.id !== commentId);
    if (item.comments.length !== before) {
      writeRunningNotices(list);
    }
    return { success: true, commentsCount: item.comments.length };
  }

  saveRunningNotice(notice) {
    if (!notice.title || !notice.tickerText) throw new Error('Title and Ticker Headline are required');
    const list = readRunningNotices();
    const id = notice.id || `rn_${Date.now()}`;
    const existingIndex = list.findIndex(n => n.id === id);
    const existing = existingIndex !== -1 ? list[existingIndex] : null;

    const isActive = notice.isActive !== undefined ? !!notice.isActive : true;

    // If making active, deactivate other notices so only one runs on the ticker
    if (isActive) {
      list.forEach(n => { n.isActive = false; });
    }

    const newNotice = {
      id,
      title: notice.title.trim(),
      tickerText: notice.tickerText.trim(),
      content: (notice.content || notice.details || '').trim(),
      isActive,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existingIndex !== -1) {
      list[existingIndex] = { ...list[existingIndex], ...newNotice };
    } else {
      list.unshift(newNotice);
    }

    writeRunningNotices(list);
    return { success: true, notice: newNotice };
  }

  deleteRunningNotice(id) {
    let list = readRunningNotices();
    list = list.filter(n => n.id !== id);
    writeRunningNotices(list);
    return { success: true };
  }

  toggleRunningNotice(id, forcedStatus = null) {
    const list = readRunningNotices();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Notice not found' };

    const targetStatus = forcedStatus !== null ? !!forcedStatus : !item.isActive;
    if (targetStatus) {
      // Deactivate all others so only one is active at a time
      list.forEach(n => { n.isActive = false; });
      item.isActive = true;
    } else {
      item.isActive = false;
    }

    writeRunningNotices(list);
    return { success: true, isActive: item.isActive, id: item.id };
  }

  reactToNotification(id, userId, reactionType, userName = '') {
    if (!id || !userId || !['like', 'dislike'].includes(reactionType)) {
      return { success: false, error: 'Invalid reaction parameters' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };

    if (!item.userReactions) item.userReactions = {};
    if (typeof item.likes !== 'number') item.likes = 0;
    if (typeof item.dislikes !== 'number') item.dislikes = 0;

    const prev = item.userReactions[userId];
    const prevType = typeof prev === 'string' ? prev : prev?.type;
    let myReaction = null;

    if (prevType === reactionType) {
      delete item.userReactions[userId];
      if (reactionType === 'like') item.likes = Math.max(0, item.likes - 1);
      if (reactionType === 'dislike') item.dislikes = Math.max(0, item.dislikes - 1);
      myReaction = null;
    } else {
      if (prevType === 'like') item.likes = Math.max(0, item.likes - 1);
      if (prevType === 'dislike') item.dislikes = Math.max(0, item.dislikes - 1);

      item.userReactions[userId] = {
        type: reactionType,
        userName: userName || ('User_' + String(userId).slice(-4)),
        userId,
        time: new Date().toISOString()
      };
      if (reactionType === 'like') item.likes += 1;
      if (reactionType === 'dislike') item.dislikes += 1;
      myReaction = reactionType;
    }

    writeNotifications(list);
    return {
      success: true,
      likes: item.likes,
      dislikes: item.dislikes,
      myReaction
    };
  }

  getNotificationReactions(id) {
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found', likes: [], dislikes: [] };

    const likes = [];
    const dislikes = [];
    if (item.userReactions && typeof item.userReactions === 'object') {
      for (const [uid, r] of Object.entries(item.userReactions)) {
        const type = typeof r === 'string' ? r : r.type;
        const name = (typeof r === 'object' && r.userName) ? r.userName : ('User ' + String(uid).slice(-4));
        const time = (typeof r === 'object' && r.time) ? r.time : (item.createdAt || new Date().toISOString());
        const entry = {
          userId: uid,
          userName: name,
          time,
          avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`
        };
        if (type === 'like') likes.push(entry);
        else if (type === 'dislike') dislikes.push(entry);
      }
    }

    return {
      success: true,
      id: item.id,
      title: item.title,
      totalLikes: item.likes || likes.length,
      totalDislikes: item.dislikes || dislikes.length,
      likes,
      dislikes
    };
  }

  _extractReactionBreakdown(reactionsMap, fallbackTime = null) {
    const likes = [];
    const dislikes = [];
    if (reactionsMap && typeof reactionsMap === 'object') {
      for (const [uid, r] of Object.entries(reactionsMap)) {
        const type = typeof r === 'string' ? r : r?.type;
        const name = (typeof r === 'object' && r?.userName) ? r.userName : ('User ' + String(uid).slice(-4));
        const time = (typeof r === 'object' && r?.time) ? r.time : (fallbackTime || new Date().toISOString());
        const avatar = (typeof r === 'object' && r?.avatar)
          ? r.avatar
          : `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`;
        const entry = { userId: uid, userName: name, time, avatar };
        if (type === 'like') likes.push(entry);
        else if (type === 'dislike') dislikes.push(entry);
      }
    }
    return { likes, dislikes };
  }

  _formatCommentForClient(comment, userId = null) {
    const uidStr = userId ? String(userId) : '';
    const reactionsMap = (comment.userReactions && typeof comment.userReactions === 'object') ? comment.userReactions : null;
    let likes = Number(comment.likes) || 0;
    let dislikes = Number(comment.dislikes) || 0;
    let myReaction = null;
    if (reactionsMap) {
      let l = 0;
      let d = 0;
      for (const [k, v] of Object.entries(reactionsMap)) {
        const t = typeof v === 'string' ? v : v?.type;
        if (t === 'like') l++;
        else if (t === 'dislike') d++;
        if (uidStr && String(k) === uidStr) myReaction = t || null;
      }
      likes = l;
      dislikes = d;
    }
    const replies = Array.isArray(comment.replies)
      ? comment.replies.map(r => ({
          id: r.id,
          role: r.role === 'user' ? 'user' : 'admin',
          author: r.author || (r.role === 'user' ? (comment.name || 'Viewer') : 'FOBS TV Admin'),
          avatar: r.avatar || '',
          text: r.text || '',
          createdAt: r.createdAt || ''
        }))
      : [];
    return {
      id: comment.id,
      name: comment.name || 'FOBS Member',
      avatar: comment.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(comment.name || 'User')}`,
      text: comment.text || '',
      createdAt: comment.createdAt || '',
      likes,
      dislikes,
      myReaction,
      isOwner: Boolean(uidStr && comment.userId && String(comment.userId) === uidStr),
      replies
    };
  }

  addNotificationCommentReply(id, commentId, replyText, author = 'FOBS TV Admin') {
    if (!id || !commentId || !replyText) {
      return { success: false, error: 'Notice ID, comment ID, and reply text are required' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };

    const comment = (item.comments || []).find(c => c.id === commentId);
    if (!comment) return { success: false, error: 'Comment not found' };

    if (!Array.isArray(comment.replies)) comment.replies = [];
    const replyObj = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      author: author || 'FOBS TV Admin',
      role: 'admin',
      text: replyText.trim(),
      createdAt: new Date().toISOString()
    };
    comment.replies.push(replyObj);

    writeNotifications(list);
    return {
      success: true,
      reply: replyObj,
      comment
    };
  }

  addNotificationUserCommentReply(id, commentId, userId, replyText, userName = '', avatar = '') {
    if (!id || !commentId || !replyText || !String(replyText).trim()) {
      return { success: false, status: 400, error: 'Reply text is required' };
    }
    if (!userId) {
      return { success: false, status: 403, error: 'User identity is required' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, status: 404, error: 'Announcement not found' };

    const comment = (item.comments || []).find(c => c.id === commentId);
    if (!comment) return { success: false, status: 404, error: 'Comment not found' };

    if (!comment.userId || String(comment.userId) !== String(userId)) {
      return { success: false, status: 403, error: 'শুধুমাত্র নিজের কমেন্টের অ্যাডমিন রিপ্লাইয়েই আপনি রিপ্লাই দিতে পারবেন!' };
    }

    const hasAdminReply = Array.isArray(comment.replies) && comment.replies.some(r => !r.role || r.role === 'admin');
    if (!hasAdminReply) {
      return { success: false, status: 400, error: 'অ্যাডমিন রিপ্লাই দেওয়ার পরই এখানে রিপ্লাই দেওয়া যাবে।' };
    }

    if (!Array.isArray(comment.replies)) comment.replies = [];
    const displayName = (userName || comment.name || 'FOBS Viewer').trim();
    const replyObj = {
      id: `urep_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      role: 'user',
      userId: String(userId),
      author: displayName,
      avatar: avatar || comment.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(displayName)}`,
      text: String(replyText).trim().substring(0, 500),
      createdAt: new Date().toISOString()
    };
    comment.replies.push(replyObj);
    const adminReplies = comment.replies.filter(r => !r.role || r.role === 'admin');
    if (adminReplies.length > 0) {
      comment.userSeenAdminReplyId = adminReplies[adminReplies.length - 1].id || '';
    }
    writeNotifications(list);

    return {
      success: true,
      reply: replyObj,
      comment: this._formatCommentForClient(comment, userId),
      comments: (item.comments || []).map(c => this._formatCommentForClient(c, userId))
    };
  }

  reactToNotificationComment(id, commentId, userId, type, userName = 'Viewer', avatar = '') {
    if (!id || !commentId || !userId || !['like', 'dislike'].includes(type)) {
      return { success: false, error: 'Invalid comment reaction parameters' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };

    const comment = (item.comments || []).find(c => c.id === commentId);
    if (!comment) return { success: false, error: 'Comment not found' };

    if (!comment.userReactions || typeof comment.userReactions !== 'object') {
      comment.userReactions = {};
    }
    const uidStr = String(userId);
    const existing = comment.userReactions[uidStr];
    const prevType = typeof existing === 'string' ? existing : existing?.type;

    let myReaction = null;
    if (prevType === type) {
      delete comment.userReactions[uidStr];
      myReaction = null;
    } else {
      const displayName = (userName || 'Viewer').trim();
      comment.userReactions[uidStr] = {
        type,
        userName: displayName,
        avatar: avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(displayName)}`,
        time: new Date().toISOString()
      };
      myReaction = type;
    }

    let likes = 0;
    let dislikes = 0;
    for (const v of Object.values(comment.userReactions)) {
      const t = typeof v === 'string' ? v : v?.type;
      if (t === 'like') likes++;
      else if (t === 'dislike') dislikes++;
    }
    comment.likes = likes;
    comment.dislikes = dislikes;
    writeNotifications(list);

    return {
      success: true,
      likes,
      dislikes,
      myReaction,
      comment: this._formatCommentForClient(comment, uidStr)
    };
  }

  addNotificationComment(id, commentData) {
    if (!id || !commentData || !commentData.text) {
      return { success: false, error: 'Comment text is required' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };

    if (!Array.isArray(item.comments)) item.comments = [];
    const uidStr = commentData.userId ? String(commentData.userId) : '';
    const newComment = {
      id: `c_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      userId: uidStr,
      name: (commentData.name || 'FOBS Member').trim(),
      avatar: commentData.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(commentData.name || 'User')}`,
      text: commentData.text.trim().substring(0, 500),
      likes: 0,
      dislikes: 0,
      userReactions: {},
      replies: [],
      createdAt: new Date().toISOString()
    };

    item.comments.push(newComment);
    writeNotifications(list);
    return {
      success: true,
      comment: this._formatCommentForClient(newComment, uidStr),
      comments: item.comments.map(c => this._formatCommentForClient(c, uidStr)),
      commentsCount: item.comments.length
    };
  }

  getNotificationComments(id, userId = null) {
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found', comments: [] };
    return {
      success: true,
      comments: (item.comments || []).map(c => this._formatCommentForClient(c, userId))
    };
  }

  getAdminNotificationComments(id) {
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found', comments: [] };
    const comments = (item.comments || []).map(c => {
      const { likes, dislikes } = this._extractReactionBreakdown(c.userReactions, c.createdAt);
      return {
        ...c,
        likes: likes.length || Number(c.likes) || 0,
        dislikes: dislikes.length || Number(c.dislikes) || 0,
        likesList: likes,
        dislikesList: dislikes
      };
    });
    return { success: true, comments };
  }

  getUnreadNotificationAdminReplies(userId) {
    if (!userId) return { success: true, replies: [] };
    const uidStr = String(userId);
    const list = readNotifications();
    const unread = [];

    for (const item of list) {
      if (!item || !Array.isArray(item.comments)) continue;
      for (const comment of item.comments) {
        if (!comment || !comment.userId || String(comment.userId) !== uidStr) continue;
        const replies = Array.isArray(comment.replies) ? comment.replies : [];
        if (replies.length === 0) continue;

        const lastReply = replies[replies.length - 1];
        // Only treat as unread notification if the latest message in thread is from Admin
        if (lastReply && lastReply.role === 'user') continue;

        const adminReplies = replies.filter(r => !r.role || r.role === 'admin');
        if (adminReplies.length === 0) continue;
        const latestAdminReply = adminReplies[adminReplies.length - 1];
        if (!latestAdminReply || !latestAdminReply.id) continue;
        if (comment.userSeenAdminReplyId && String(comment.userSeenAdminReplyId) === String(latestAdminReply.id)) continue;

        unread.push({
          noticeId: item.id,
          noticeTitle: item.title || 'Notice',
          noticeTag: item.tag || 'Notice',
          commentId: comment.id,
          commentText: comment.text || '',
          commentCreatedAt: comment.createdAt || '',
          latestAdminReply: {
            id: latestAdminReply.id,
            author: latestAdminReply.author || 'FOBS TV Admin',
            text: latestAdminReply.text || '',
            createdAt: latestAdminReply.createdAt || ''
          },
          replies: replies.map(r => ({
            id: r.id,
            role: r.role === 'user' ? 'user' : 'admin',
            author: r.author || (r.role === 'user' ? (comment.name || 'You') : 'FOBS TV Admin'),
            text: r.text || '',
            createdAt: r.createdAt || ''
          }))
        });
      }
    }

    unread.sort((a, b) => new Date(b.latestAdminReply.createdAt || 0) - new Date(a.latestAdminReply.createdAt || 0));
    return { success: true, replies: unread };
  }

  ackNotificationAdminReply(id, commentId, userId, replyId = null) {
    if (!id || !commentId || !userId) {
      return { success: false, error: 'Notice ID, comment ID, and userId are required' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };

    const comment = (item.comments || []).find(c => c.id === commentId);
    if (!comment) return { success: false, error: 'Comment not found' };
    if (!comment.userId || String(comment.userId) !== String(userId)) {
      return { success: false, status: 403, error: 'Forbidden' };
    }

    const adminReplies = (Array.isArray(comment.replies) ? comment.replies : []).filter(r => !r.role || r.role === 'admin');
    const latestAdminId = adminReplies.length > 0 ? adminReplies[adminReplies.length - 1].id : '';
    const seenId = replyId ? String(replyId) : String(latestAdminId || '');
    if (seenId) {
      comment.userSeenAdminReplyId = seenId;
      writeNotifications(list);
    }
    return { success: true, userSeenAdminReplyId: comment.userSeenAdminReplyId || '' };
  }

  deleteNotificationComment(id, commentId) {
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item) return { success: false, error: 'Announcement not found' };
    item.comments = (item.comments || []).filter(c => c.id !== commentId);
    writeNotifications(list);
    return { success: true };
  }

  _formatPollForClient(poll, userId = null) {
    if (!poll || !poll.enabled || !Array.isArray(poll.options)) return null;
    const totalVotes = poll.options.reduce((sum, o) => sum + (Number(o.votes) || 0), 0);
    const rawVote = (userId && poll.userVotes && poll.userVotes[userId]) ? poll.userVotes[userId] : null;
    const myVote = typeof rawVote === 'string' ? rawVote : (rawVote?.optionId || null);
    return {
      enabled: true,
      question: poll.question || '',
      totalVotes,
      myVote,
      options: poll.options.map(o => {
        const v = Number(o.votes) || 0;
        return {
          id: o.id,
          text: o.text,
          votes: v,
          percent: totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0
        };
      })
    };
  }

  voteNotificationPoll(id, userId, optionId, userName = '') {
    if (!id || !userId || !optionId) {
      return { success: false, error: 'Invalid poll vote parameters' };
    }
    const list = readNotifications();
    const item = list.find(n => n.id === id);
    if (!item || !item.poll || !item.poll.enabled || !Array.isArray(item.poll.options)) {
      return { success: false, error: 'Poll not found on this notice' };
    }
    const targetOpt = item.poll.options.find(o => o.id === optionId);
    if (!targetOpt) {
      return { success: false, error: 'Poll option not found' };
    }
    if (!item.poll.userVotes) item.poll.userVotes = {};
    const prevRaw = item.poll.userVotes[userId];
    const prevOptId = typeof prevRaw === 'string' ? prevRaw : prevRaw?.optionId;
    if (prevOptId !== optionId) {
      item.poll.userVotes[userId] = {
        optionId,
        userName: userName || 'Viewer',
        at: new Date().toISOString()
      };
      const counts = {};
      item.poll.options.forEach(o => { counts[o.id] = 0; });
      Object.values(item.poll.userVotes).forEach(v => {
        const oid = typeof v === 'string' ? v : v?.optionId;
        if (oid && counts[oid] !== undefined) counts[oid]++;
      });
      item.poll.options.forEach(o => { o.votes = counts[o.id] || 0; });
      writeNotifications(list);
    }
    return { success: true, poll: this._formatPollForClient(item.poll, userId) };
  }

  getActivePopupNotification(userId = null) {
    const list = readNotifications();
    const item = list.find(n => n.isPopup && n.active !== false);
    if (!item) return { success: true, announcement: null };

    const rawReaction = (userId && item.userReactions && item.userReactions[userId]) ? item.userReactions[userId] : null;
    const myReaction = typeof rawReaction === 'string' ? rawReaction : (rawReaction?.type || null);
    const uidStr = userId ? String(userId) : '';
    const myCommented = Boolean(
      uidStr &&
      Array.isArray(item.comments) &&
      item.comments.some(c => c && String(c.userId || '') === uidStr)
    );

    return {
      success: true,
      announcement: {
        id: item.id,
        title: item.title,
        message: item.message,
        tag: item.tag || 'Notice',
        isPopup: item.isPopup,
        image: item.image || '',
        link: item.link || '',
        linkText: item.linkText || '',
        poll: this._formatPollForClient(item.poll, userId),
        likes: item.likes || 0,
        dislikes: item.dislikes || 0,
        myReaction,
        myCommented,
        commentsCount: (item.comments || []).length,
        comments: (item.comments || []).map(c => this._formatCommentForClient(c, userId)),
        createdAt: item.createdAt || ''
      }
    };
  }

  /**
   * Get Active Featured Spotlight
   */
  getFeatured() {
    const content = readContent();
    return content.featured || null;
  }

  /**
   * Set or Update Featured Spotlight Banner
   */
  setFeatured(payload) {
    if (!payload) throw new Error('Featured payload is required');
    const content = readContent();

    let featuredItem = null;
    if (payload.id) {
      const movie = (content.movies || []).find(m => m.id === payload.id);
      const series = (content.series || []).find(s => s.id === payload.id);
      const base = movie || series;
      if (base) {
        const itemType = payload.type || (movie ? 'movie' : 'series');
        featuredItem = {
          ...base,
          ...payload,
          type: itemType,
          cover: payload.cover || payload.backdrop || base.cover || base.backdrop || base.poster,
          backdrop: payload.cover || payload.backdrop || base.backdrop || base.cover || base.poster,
          poster: payload.poster || base.poster
        };
        if (itemType === 'series' && (!featuredItem.episodes || featuredItem.episodes.length === 0) && base.seasons && base.seasons[0] && base.seasons[0].episodes) {
          featuredItem.episodes = base.seasons[0].episodes;
        }
      }
    }

    if (!featuredItem) {
      if (!payload.title) throw new Error('Title is required for featured item');
      featuredItem = {
        id: payload.id || `feat_${Date.now()}`,
        title: payload.title,
        type: payload.type || 'movie',
        year: payload.year || '2026',
        rating: payload.rating || '8.5',
        poster: payload.poster || '',
        cover: payload.cover || payload.backdrop || payload.poster || '',
        backdrop: payload.cover || payload.backdrop || payload.poster || '',
        description: payload.description || '',
        streamUrl: payload.streamUrl || '',
        badgeLeft: payload.badgeLeft || 'Featured',
        badgeRight: payload.badgeRight || '4K Ultra HD',
        servers: payload.servers || (payload.streamUrl ? [{ name: 'Server 1 (Fast HD)', url: payload.streamUrl, isDirect: true }] : [])
      };
    }

    content.featured = featuredItem;
    writeContent(content);
    return { success: true, featured: featuredItem };
  }

  /**
   * Automated CDN Token Auto-Refresh Engine (Fast Active Items Only)
   * Refreshes active featured spotlight & ongoing items in seconds, NEVER overwriting disk with stale content.
   */
  async refreshAllCdnTokens() {
    console.log('[CDN Refresher] ⚡ Refreshing active spotlight & ongoing MovieBox CDN streams...');
    let refreshedMovies = 0;
    let refreshedEpisodes = 0;

    const content = readContent();
    const tasks = [];

    // 1. Featured Spotlight
    if (content.featured) {
      const feat = content.featured;
      const sId = feat.subjectId || (feat.id && (feat.id.startsWith('mb-m-') || feat.id.startsWith('mb-s-')) ? feat.id.replace(/^mb-[sm]-/, '') : null);
      if (sId) {
        tasks.push(async () => {
          const isSer = feat.type === 'series' || (feat.seasons && feat.seasons.length > 0);
          const media = await movieboxService.resolveMedia(sId, feat.detailPath || '', isSer ? 1 : 0, isSer ? 1 : 0);
          if (media && media.streamUrl) {
            feat.streamUrl = media.streamUrl;
            feat.directStreamUrl = media.streamUrl;
            const autoUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(feat.detailPath || '')}&se=${isSer ? 1 : 0}&ep=${isSer ? 1 : 0}`;
            feat.servers = [
              { name: 'Server 1 (Direct Fast CDN)', url: media.streamUrl, quality: '1080p', audio: feat.dubLanguage || 'Hindi dub', isDirect: true },
              { name: 'Server 2 (HD - Auto-Renewing 1080p)', url: autoUrl, quality: '1080p', audio: feat.dubLanguage || 'Hindi dub', isDirect: true }
            ];
          }
        });
      }
    }

    // 2. Active Ongoing items (only refresh latest episode of currently active ongoing series)
    try {
      const ongoing = this.getOngoingRankings();
      for (const oItem of (ongoing || [])) {
        const oId = String(oItem.id || oItem).replace(/^mb-s-/, '');
        const targetSeries = (content.series || []).find(s => s.id === oItem.id || String(s.id).replace(/^mb-s-/, '') === oId || String(s.subjectId) === oId);
        if (targetSeries && Array.isArray(targetSeries.seasons) && targetSeries.seasons.length > 0) {
          const lastSeason = targetSeries.seasons[targetSeries.seasons.length - 1];
          if (Array.isArray(lastSeason.episodes) && lastSeason.episodes.length > 0) {
            const lastEp = lastSeason.episodes[lastSeason.episodes.length - 1];
            const sNum = lastSeason.seasonNumber || 1;
            const epNum = lastEp.episode || lastEp.number || 1;
            tasks.push(async () => {
              const media = await movieboxService.resolveMedia(oId, targetSeries.detailPath || '', sNum, epNum);
              if (media && media.streamUrl) {
                lastEp.streamUrl = media.streamUrl;
                lastEp.directStreamUrl = media.streamUrl;
                refreshedEpisodes++;
              }
            });
          }
        }
      }
    } catch (_) { }

    // Execute in fast parallel batch
    for (let i = 0; i < tasks.length; i += 6) {
      await Promise.all(tasks.slice(i, i + 6).map(fn => fn().catch(() => null)));
    }

    // Always re-read fresh content from disk to avoid stale data race conditions!
    const fresh = readContent();
    if (content.featured) fresh.featured = content.featured;
    writeContent(fresh);

    console.log(`[CDN Refresher] ✅ Finished refresh: ${refreshedMovies} movies & ${refreshedEpisodes} episodes refreshed at ${new Date().toLocaleTimeString()}`);
    return { success: true, refreshedMovies, refreshedEpisodes };
  }

  repairAllPlaybackStreams() {
    const content = readContent();
    let repairedSeries = 0;
    let repairedEpisodes = 0;
    let repairedMovies = 0;

    const movieBoxIdMap = {
      'tmdb-m-1654581': { sId: '2978700976560953208', path: 'daldal-hindi-s6e4P5Tt2y3' },
      'tmdb-m-1451944': { sId: '4615851813508628976', path: 'lust-stories-hindi-Otol6FjEYu5' },
      'tmdb-m-1423191': { sId: '4192178861456740576', path: 'resident-evil-M6HaKKRdGZ4' },
      'tmdb-m-1234139': { sId: '2838322006842639760', path: 'jailer-indonesian-YCa3PBMxFn3' },
      'tmdb-m-969681': { sId: '1321879841695749848', path: 'spider-man-brand-new-day-hindi-full-movie-iHD2LTRdEz1' },
      'tmdb-m-1153576': { sId: '1050173597374890184', path: 'street-fighter-cam-2DhSc6ZNzf1' },
      'tmdb-m-1101383': { sId: '774020224193544440', path: 'the-dark-end-of-the-street-6P6Gp6i1bV' },
      'turkish-m-785534': { sId: '331534456928489048', path: 'paper-lives-MOrS12Kquo' },
      'turkish-m-637920': { sId: '2593580836368859088', path: 'miracle-in-cell-no-7-CpdPy3VCA53' },
      'turkish-m-375784': { sId: '6754139210678502168', path: 'adini-feriha-koydum-hindi-sUF1ZoO1W28' }
    };

    function isExpiringCdn(url) {
      if (!url) return true;
      return url.includes('hakunaymatata') || url.includes('bcdnxw') || url.includes('haildrop') ||
        url.includes('fogtwist') || url.includes('sunburst') || url.includes('stormshade') ||
        url.includes('.mp4?s=') || url.includes('.mp4?sign=');
    }

    // 1. Repair Series & All Season Episodes (Covering all categories: Korean, Turkish, Anime, Hollywood, Bollywood, etc.)
    for (const s of content.series || []) {
      let sId = s.subjectId || s.mbSubjectId;
      if (!sId && s.id && s.id.startsWith('mb-s-')) {
        sId = s.id.replace('mb-s-', '');
        s.subjectId = sId;
      }
      const dPath = s.detailPath || s.mbDetailPath || s.movieboxDetailPath || '';

      if (sId) {
        let seriesTouched = false;

        // Parent streamUrl
        if (!s.streamUrl || isExpiringCdn(s.streamUrl)) {
          s.streamUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=1&ep=1`;
          s.servers = [{ name: 'Fast Server (Auto-Renew)', url: s.streamUrl, isDirect: true }];
          seriesTouched = true;
        }

        // Season episodes
        if (Array.isArray(s.seasons)) {
          s.seasons.forEach((season, sIdx) => {
            const seNum = season.seasonNumber || season.season || (sIdx + 1);
            if (Array.isArray(season.episodes)) {
              season.episodes.forEach((ep, epIdx) => {
                const epNum = ep.episode || parseInt(ep.number, 10) || (epIdx + 1);
                const autoRenewUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}`;

                if (!ep.streamUrl || isExpiringCdn(ep.streamUrl)) {
                  ep.streamUrl = autoRenewUrl;
                  ep.servers = [
                    { name: 'Server 1 (Fast HD Auto-Renew)', url: autoRenewUrl, isDirect: true },
                    { name: 'Server 2 (Auto Failover)', url: autoRenewUrl, isDirect: true }
                  ];
                  repairedEpisodes++;
                  seriesTouched = true;
                }

                if (ep.audioTracks && typeof ep.audioTracks === 'object') {
                  for (const k of Object.keys(ep.audioTracks)) {
                    if (isExpiringCdn(ep.audioTracks[k])) {
                      ep.audioTracks[k] = autoRenewUrl;
                      seriesTouched = true;
                    }
                  }
                }
              });
            }
          });
        }

        // Top-level episodes
        if (Array.isArray(s.episodes)) {
          s.episodes.forEach((ep, epIdx) => {
            const epNum = ep.episode || parseInt(ep.number, 10) || (epIdx + 1);
            const seNum = ep.season || 1;
            const autoRenewUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${epNum}`;

            if (!ep.streamUrl || isExpiringCdn(ep.streamUrl)) {
              ep.streamUrl = autoRenewUrl;
              ep.servers = [
                { name: 'Server 1 (Fast HD Auto-Renew)', url: autoRenewUrl, isDirect: true },
                { name: 'Server 2 (Auto Failover)', url: autoRenewUrl, isDirect: true }
              ];
              seriesTouched = true;
            }

            if (ep.audioTracks && typeof ep.audioTracks === 'object') {
              for (const k of Object.keys(ep.audioTracks)) {
                if (isExpiringCdn(ep.audioTracks[k])) {
                  ep.audioTracks[k] = autoRenewUrl;
                  seriesTouched = true;
                }
              }
            }
          });
        }

        if (seriesTouched) repairedSeries++;
      }
    }

    // 2. Repair Movies (All categories: Hollywood, Bollywood, South, Anime, Turkish, etc.)
    for (const m of content.movies || []) {
      // Map known unlinked movies to their MovieBox counterparts
      if (movieBoxIdMap[m.id]) {
        m.subjectId = movieBoxIdMap[m.id].sId;
        m.detailPath = movieBoxIdMap[m.id].path;
      }

      let sId = m.subjectId || m.mbSubjectId;
      if (!sId && m.id && m.id.startsWith('mb-m-')) {
        sId = m.id.replace('mb-m-', '');
        m.subjectId = sId;
      }
      const dPath = m.detailPath || m.mbDetailPath || m.movieboxDetailPath || '';

      if (sId && (!m.streamUrl || isExpiringCdn(m.streamUrl))) {
        m.streamUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=0&ep=0`;
        m.servers = [
          { name: 'Server 1 (Fast HD Auto-Renew)', url: m.streamUrl, isDirect: true },
          { name: 'Server 2 (Direct Fast CDN)', url: m.streamUrl, isDirect: true }
        ];
        repairedMovies++;
      }
    }

    // 3. Repair Featured Hero Spotlight
    if (content.featured) {
      const feat = content.featured;
      let sId = feat.subjectId || feat.mbSubjectId;
      if (!sId && feat.id && (feat.id.startsWith('mb-m-') || feat.id.startsWith('mb-s-'))) {
        sId = feat.id.replace('mb-m-', '').replace('mb-s-', '');
        feat.subjectId = sId;
      }
      if (sId && (!feat.streamUrl || isExpiringCdn(feat.streamUrl))) {
        const isSeries = feat.type === 'series' || (feat.seasons && feat.seasons.length > 0);
        feat.streamUrl = `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(feat.detailPath || '')}&se=${isSeries ? 1 : 0}&ep=${isSeries ? 1 : 0}`;
        feat.servers = [
          { name: 'Server 1 (Fast HD Auto-Renew)', url: feat.streamUrl, isDirect: true }
        ];
      }
    }

    writeContent(content);
    return {
      success: true,
      repairedSeries,
      repairedEpisodes,
      repairedMovies,
      totalSeries: (content.series || []).length,
      totalMovies: (content.movies || []).length,
      timestamp: new Date().toISOString()
    };
  }

  async syncSeriesEpisodes(identifier) {
    const content = readContent();
    const seriesList = content.series || [];
    const target = seriesList.find(s => s.id === identifier || s.subjectId === identifier || String(s.subjectId) === String(identifier));
    if (!target) {
      throw new Error('Series not found in database');
    }

    const sId = target.subjectId || (target.id && target.id.startsWith('mb-s-') ? target.id.replace('mb-s-', '') : null);
    if (!sId) {
      throw new Error('This series was manually added without a MovieBox subjectId');
    }

    try { movieboxService.invalidateCache(sId); } catch (_) { }
    const autoDetail = await movieboxService.getDetail(sId, target.detailPath || '', { forceRefresh: true });
    if (!autoDetail) {
      throw new Error('Could not fetch latest details from MovieBox');
    }

    const existingViews = target.views || 0;
    const isFeatured = content.featured && (content.featured.id === target.id || content.featured.subjectId === sId);

    const prevEpsCount = target.episodesCount || (target.seasons ? target.seasons.reduce((acc, s) => acc + (s.episodes ? s.episodes.length : 0), 0) : 0);
    const prevSeasonsCount = target.seasonsCount || (target.seasons ? target.seasons.length : 1);

    const result = await this.importFromMovieBox({
      subjectId: sId,
      detailPath: target.detailPath || autoDetail.detailPath,
      title: target.title || autoDetail.title,
      type: 'series',
      year: target.year || autoDetail.year,
      rating: target.rating || autoDetail.rating,
      category: target.category || autoDetail.category,
      industry: target.industry || autoDetail.industry,
      isHindi: target.isHindi !== undefined ? target.isHindi : autoDetail.isHindi,
      cover: target.cover || target.backdrop,
      seasonMode: 'all',
      isFeatured
    });

    if (result.success && result.item) {
      const updated = result.item;
      // Preserve original views and bump update timestamp so new episodes appear at top of Recently Added
      updated.views = existingViews;
      updated.updatedAt = new Date().toISOString();
      updated.lastEpisodeAddedAt = new Date().toISOString();
      updated.addedAt = new Date().toISOString();
      const newEpsCount = updated.episodesCount || 0;
      const newSeasonsCount = updated.seasonsCount || 1;
      const diffEps = newEpsCount - prevEpsCount;
      const diffSeasons = newSeasonsCount - prevSeasonsCount;

      const latestContent = readContent();
      const idx = (latestContent.series || []).findIndex(s => s.id === updated.id);
      if (idx !== -1) {
        latestContent.series[idx].views = existingViews;
        writeContent(latestContent);
      }

      // Also update custom_catalog if this series exists in custom_catalog
      try {
        const customFile = path.join(__dirname, '..', 'data', 'custom_catalog.local.json');
        if (fs.existsSync(customFile)) {
          const customData = JSON.parse(fs.readFileSync(customFile, 'utf8'));
          if (Array.isArray(customData.series)) {
            const cIdx = customData.series.findIndex(s => s.id === updated.id || (s.title && s.title.trim().toLowerCase() === updated.title.trim().toLowerCase()));
            if (cIdx >= 0) {
              customData.series[cIdx] = { ...customData.series[cIdx], ...updated, views: existingViews };
              fs.writeFileSync(customFile, JSON.stringify(customData, null, 2), 'utf8');
            }
          }
        }
      } catch (_) { }

      return {
        success: true,
        series: updated,
        prevEpsCount,
        newEpsCount,
        diffEps: Math.max(diffEps, 0),
        diffSeasons: Math.max(diffSeasons, 0),
        isUpdated: diffEps > 0 || diffSeasons > 0,
        message: (diffEps > 0 || diffSeasons > 0)
          ? `🎉 Updated "${updated.title}"! Added ${diffEps > 0 ? `${diffEps} new episode(s)` : ''}${diffSeasons > 0 ? ` ${diffSeasons} new season(s)` : ''}. Total: ${newEpsCount} episodes.`
          : `✓ "${updated.title}" is already up-to-date with MovieBox (${newEpsCount} episodes across ${newSeasonsCount} season(s)).`
      };
    }

    return result;
  }

  /**
   * Auto-scan all series in FOBS TV and sync any that have new episodes on MovieBox
   */
  async autoSyncAllSeries() {
    const content = readContent();
    const seriesList = content.series || [];
    const updatedSeries = [];

    for (const s of seriesList) {
      const sId = s.subjectId || (s.id && s.id.startsWith('mb-s-') ? s.id.replace('mb-s-', '') : null);
      if (!sId) continue;

      try {
        try { movieboxService.invalidateCache(sId); } catch (_) { }
        const d = await movieboxService.getDetail(sId, s.detailPath || '', { forceRefresh: true });
        if (!d) continue;

        let dTotal = d.totalEpisodes || 0;
        if (Array.isArray(d.seasons)) {
          let sSum = 0;
          for (const sea of d.seasons) {
            let mEp = parseInt(sea.maxEp, 10) || 0;
            if (sea.allEp) {
              const count = sea.allEp.split(',').filter(Boolean).length;
              if (count > mEp) mEp = count;
            }
            sSum += mEp;
          }
          if (sSum > dTotal) dTotal = sSum;
        }
        if (!dTotal && !d.seasonsCount) continue;

        const curEps = s.episodesCount || (s.seasons ? s.seasons.reduce((acc, sea) => acc + (sea.episodes ? sea.episodes.length : 0), 0) : 0);
        const curSeasons = s.seasonsCount || (s.seasons ? s.seasons.length : 1);

        if (dTotal > curEps || (d.seasonsCount && d.seasonsCount > curSeasons)) {
          console.log(`[Auto-Sync] Detected new release for ${s.title}: ${curEps} -> ${dTotal} eps`);
          const syncRes = await this.syncSeriesEpisodes(s.id);
          if (syncRes.success && syncRes.isUpdated) {
            updatedSeries.push({
              title: s.title,
              oldEps: curEps,
              newEps: dTotal,
              added: syncRes.diffEps
            });
          }
        }
      } catch (err) {
        console.error(`Failed to check series ${s.title}:`, err.message);
      }
    }

    return {
      success: true,
      updatedCount: updatedSeries.length,
      updatedSeries,
      message: updatedSeries.length > 0
        ? `🎉 Auto-sync completed! Updated ${updatedSeries.length} series with new episodes: ${updatedSeries.map(u => `${u.title} (+${u.added} eps)`).join(', ')}`
        : '✓ All TV series are currently up-to-date with MovieBox releases.'
    };
  }

  /**
   * Real-time Check for newly released episodes on MovieBox for a specific series
   */
  async checkSeriesUpdates(identifier) {
    const content = readContent();
    const seriesList = content.series || [];
    const cleanId = String(identifier || '').replace(/^mb-s-/, '');
    let target = seriesList.find(s =>
      s.id === identifier ||
      String(s.id).replace(/^mb-s-/, '') === cleanId ||
      s.subjectId === identifier ||
      String(s.subjectId) === String(identifier) ||
      String(s.subjectId) === cleanId
    );

    // If still not found, check custom catalog
    if (!target) {
      try {
        const custom = readCustomCatalog();
        target = (custom.series || []).find(s =>
          s.id === identifier ||
          String(s.id).replace(/^mb-s-/, '') === cleanId ||
          s.subjectId === identifier ||
          String(s.subjectId) === String(identifier) ||
          String(s.subjectId) === cleanId
        );
      } catch (_) { }
    }

    if (!target) throw new Error('Series not found in database');

    const sId = target.subjectId || (target.id && target.id.startsWith('mb-s-') ? target.id.replace('mb-s-', '') : null);
    if (!sId) throw new Error('This series does not have a MovieBox Subject ID linked');

    try { movieboxService.invalidateCache(sId); } catch (_) { }
    const autoDetail = await movieboxService.getDetail(sId, target.detailPath || '', { forceRefresh: true });
    if (!autoDetail) throw new Error('Could not fetch latest details from MovieBox API');

    // Existing episodes currently stored in FOBS TV (collect from BOTH seasons array and flat episodes array)
    const existingKeys = new Set();

    // 1. Collect from seasons array (including any nested episodes)
    if (Array.isArray(target.seasons)) {
      for (const s of target.seasons) {
        const seNum = parseInt(s.seasonNumber || s.season || s.se, 10) || 1;
        if (Array.isArray(s.episodes)) {
          for (const ep of s.episodes) {
            const epNum = parseInt(ep.episode || ep.episodeNumber || ep.number || ep.epNum || ep.ep, 10);
            if (epNum) {
              existingKeys.add(`s${seNum}_e${epNum}`);
              existingKeys.add(`s${seNum}_e${String(epNum).padStart(2, '0')}`);
              existingKeys.add(`e${epNum}`);
            }
          }
        }
      }
    }

    // 2. Collect from flat episodes array (common when series are imported or synced)
    if (Array.isArray(target.episodes)) {
      for (const ep of target.episodes) {
        const seNum = parseInt(ep.seasonNumber || ep.season || ep.se, 10) || 1;
        const epNum = parseInt(ep.episode || ep.episodeNumber || ep.number || ep.epNum || ep.ep, 10);
        if (epNum) {
          existingKeys.add(`s${seNum}_e${epNum}`);
          existingKeys.add(`s${seNum}_e${String(epNum).padStart(2, '0')}`);
          existingKeys.add(`e${epNum}`);
        }
      }
    }

    // Determine current episodes total
    const distinctEpisodes = new Set();
    for (const k of existingKeys) {
      const m = k.match(/^s(\d+)_e(\d+)$/);
      if (m) distinctEpisodes.add(`s${parseInt(m[1], 10)}_e${parseInt(m[2], 10)}`);
    }

    let currentEpisodesTotal = Math.max(
      distinctEpisodes.size,
      Array.isArray(target.episodes) ? target.episodes.length : 0,
      target.episodesCount || 0
    );

    // If target has seasons with episodesCount, sum them up as a floor
    if (Array.isArray(target.seasons)) {
      const sumSeasons = target.seasons.reduce((sum, sea) => sum + (Array.isArray(sea.episodes) ? sea.episodes.length : (sea.episodesCount || sea.episodeCount || 0)), 0);
      if (sumSeasons > currentEpisodesTotal) currentEpisodesTotal = sumSeasons;
    }

    // MovieBox released episodes
    const mbSeasons = Array.isArray(autoDetail.seasons) && autoDetail.seasons.length > 0
      ? autoDetail.seasons
      : [{ se: 1, maxEp: autoDetail.totalEpisodes || 1 }];

    const newEpisodes = [];
    let mbReleasedTotal = 0;

    for (const mbs of mbSeasons) {
      const seNum = parseInt(mbs.se, 10) || 1;
      let mEp = parseInt(mbs.maxEp, 10) || 0;
      if (mbs.allEp) {
        const count = mbs.allEp.split(',').filter(Boolean).length;
        if (count > mEp) mEp = count;
      }
      if (Array.isArray(mbs.resolutions)) {
        for (const r of mbs.resolutions) {
          if (r.epNum && r.epNum > mEp) mEp = r.epNum;
        }
      }
      mbReleasedTotal += mEp;

      for (let epNum = 1; epNum <= mEp; epNum++) {
        const key1 = `s${seNum}_e${epNum}`;
        const key2 = `s${seNum}_e${String(epNum).padStart(2, '0')}`;
        const alreadyHas = existingKeys.has(key1) || existingKeys.has(key2) || (seNum === 1 && existingKeys.has(`e${epNum}`));
        if (!alreadyHas) {
          newEpisodes.push({
            seasonNumber: seNum,
            episode: epNum,
            episodeNumber: epNum,
            number: String(epNum).padStart(2, '0'),
            title: `Episode ${epNum}`,
            season: seNum,
            streamUrl: `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(target.detailPath || autoDetail.detailPath || '')}&se=${seNum}&ep=${epNum}`,
            duration: '45 min'
          });
        }
      }
    }

    return {
      success: true,
      seriesId: target.id,
      title: target.title,
      poster: target.poster || autoDetail.poster,
      cover: target.cover || target.backdrop || autoDetail.cover,
      currentEpisodesTotal,
      mbReleasedTotal,
      newEpisodesCount: newEpisodes.length,
      newEpisodes,
      isOngoing: target.isOngoing || (mbReleasedTotal > currentEpisodesTotal)
    };
  }

  /**
   * Sync and append newly released episodes to an existing series
   */
  async syncNewSeriesEpisodes(identifier, episodesToAdd) {
    if (!Array.isArray(episodesToAdd) || episodesToAdd.length === 0) {
      throw new Error('No episodes provided to add');
    }
    const content = readContent();
    const seriesList = content.series || [];
    const cleanId = String(identifier || '').replace(/^mb-s-/, '');
    let target = seriesList.find(s =>
      s.id === identifier ||
      String(s.id).replace(/^mb-s-/, '') === cleanId ||
      String(s.subjectId) === String(identifier) ||
      String(s.subjectId) === cleanId
    );

    if (!target) {
      try {
        const custom = readCustomCatalog();
        target = (custom.series || []).find(s =>
          s.id === identifier ||
          String(s.id).replace(/^mb-s-/, '') === cleanId ||
          String(s.subjectId) === String(identifier) ||
          String(s.subjectId) === cleanId
        );
      } catch (_) { }
    }

    if (!target) throw new Error('Series not found in database');

    if (!Array.isArray(target.seasons) || target.seasons.length === 0) {
      target.seasons = [{
        seasonNumber: 1,
        title: 'Season 1',
        name: 'Season 1',
        episodes: Array.isArray(target.episodes) ? [...target.episodes] : []
      }];
    }

    // Ensure season.episodes is populated if target.episodes had them
    if (Array.isArray(target.episodes) && target.episodes.length > 0) {
      for (const s of target.seasons) {
        const seNum = parseInt(s.seasonNumber || 1, 10);
        if (!Array.isArray(s.episodes) || s.episodes.length === 0) {
          s.episodes = target.episodes.filter(e => (parseInt(e.seasonNumber || e.season || 1, 10)) === seNum);
        }
      }
    }

    if (!Array.isArray(target.episodes)) {
      target.episodes = [];
    }

    let addedCount = 0;
    for (const newEp of episodesToAdd) {
      const seNum = parseInt(newEp.seasonNumber || newEp.season, 10) || 1;
      let season = target.seasons.find(s => (s.seasonNumber || 1) === seNum);
      if (!season) {
        season = {
          seasonNumber: seNum,
          title: `Season ${seNum}`,
          name: `Season ${seNum}`,
          episodes: []
        };
        target.seasons.push(season);
      }
      if (!Array.isArray(season.episodes)) season.episodes = [];
      const existingEpNums = new Set(season.episodes.map(e => e.episode || parseInt(e.number, 10)));
      const epNum = parseInt(newEp.episode || newEp.number, 10);
      if (!existingEpNums.has(epNum)) {
        const newEpObj = {
          episode: epNum,
          episodeNumber: epNum,
          number: String(epNum).padStart(2, '0'),
          title: newEp.title || `Episode ${epNum}`,
          season: seNum,
          streamUrl: newEp.streamUrl,
          duration: newEp.duration || '45 min'
        };
        season.episodes.push(newEpObj);
        season.episodes.sort((a, b) => (a.episode || 0) - (b.episode || 0));
        season.episodesCount = season.episodes.length;

        const flatIdx = target.episodes.findIndex(e => (e.episode || parseInt(e.number, 10)) === epNum && (e.season || 1) === seNum);
        if (flatIdx === -1) {
          target.episodes.push(newEpObj);
        } else {
          target.episodes[flatIdx] = newEpObj;
        }
        addedCount++;
      }
    }

    target.episodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || ((a.episode || 0) - (b.episode || 0)));
    target.seasons.sort((a, b) => (a.seasonNumber || 1) - (b.seasonNumber || 1));
    target.seasonsCount = target.seasons.length;
    target.episodesCount = target.episodes.length;
    target.updatedAt = new Date().toISOString();
    target.lastEpisodeAddedAt = new Date().toISOString();

    const idx = content.series.findIndex(s => s.id === target.id || s.subjectId === target.subjectId);
    if (idx !== -1) {
      content.series[idx] = target;
    } else {
      content.series.unshift(target);
    }
    writeContent(content);

    try {
      const custom = readCustomCatalog();
      if (!Array.isArray(custom.series)) custom.series = [];
      const cIdx = custom.series.findIndex(s => s.id === target.id || s.subjectId === target.subjectId);
      if (cIdx !== -1) {
        custom.series[cIdx] = { ...custom.series[cIdx], ...target, isCustom: true };
      } else {
        custom.series.unshift({ ...target, isCustom: true });
      }
      writeCustomCatalog(custom);
    } catch (_) { }

    return {
      success: true,
      addedCount,
      totalEpisodes: target.episodesCount,
      totalSeasons: target.seasonsCount,
      series: target,
      message: `🎉 Successfully synced ${addedCount} new episode(s)! Total: ${target.episodesCount} episodes.`
    };
  }

  /**
   * App Settings & Remote Config
   */
  getAppSettings() {
    const content = readContent();
    let localSettings = {};
    const settingsFile = path.join(__dirname, '..', 'data', 'app_settings.local.json');
    if (fs.existsSync(settingsFile)) {
      try {
        localSettings = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {};
      } catch (_) { }
    }

    const appUpdate = localSettings.appUpdate || content.appUpdate || {
      enabled: true,
      latestVersionCode: 17,
      latestVersionName: "3.2.0",
      minVersionCode: 17,
      forceUpdate: true,
      title: "জরুরি আপডেট: FOBS TV v3.2.0",
      message: "নতুন v3.2.0 ভার্সনে ডাউনলোড পজ, রেজ্যুম এবং স্মার্ট সিরিয়াল কিউ ইঞ্জিন সম্পূর্ণ ঠিক করা হয়েছে। এখনই আপডেট করুন!",
      releaseNotes: [
        "⚡ নতুন অফলাইন ডাউনলোড পজ এবং রেজ্যুম সিস্টেম",
        "📥 স্মার্ট ব্যাকগ্রাউন্ড সিরিয়াল ডাউনলোড কিউ ইঞ্জিন",
        "🎬 বাংলা ও ইংলিশ ডুয়াল সাবটাইটেল সাপোর্ট",
        "🛡️ সম্পূর্ণ ক্লিন প্যাকেজ ও গুগল প্লে প্রোটেক্ট ভেরিফাইড"
      ],
      downloadUrl: "https://fobstv.duckdns.org/download/apk",
      fallbackUrl: "https://fobs-apk-download.vercel.app/",
      fileSize: "7.75 MB"
    };

    const settings = localSettings.settings || content.settings || {
      appName: 'FOBS TV',
      appTagline: 'Infinite Entertainment Stream',
      marqueeNotice: '🔥 Welcome to FOBS TV! Watch Movies, Series & Live TV in HD without buffering.',
      maintenanceMode: false,
      maintenanceMessage: 'System maintenance in progress. We will be back shortly!',
      supportTelegram: 'https://t.me/fobs_support',
      supportWhatsApp: '',
      officialApkUrl: 'http://187.127.114.52/download/apk',
      defaultAudioLang: 'Hindi'
    };

    return { success: true, appUpdate, settings };
  }

  saveAppSettings({ appUpdate, settings }) {
    const content = readContent();
    if (appUpdate && typeof appUpdate === 'object') {
      content.appUpdate = {
        ...(content.appUpdate || {}),
        ...appUpdate
      };
      if (content.appUpdate.latestVersionCode !== undefined) {
        content.appUpdate.latestVersionCode = parseInt(content.appUpdate.latestVersionCode, 10) || 9;
      }
      if (content.appUpdate.minVersionCode !== undefined) {
        content.appUpdate.minVersionCode = parseInt(content.appUpdate.minVersionCode, 10) || 9;
      }
      if (typeof content.appUpdate.forceUpdate === 'string') {
        content.appUpdate.forceUpdate = content.appUpdate.forceUpdate === 'true';
      }
      if (typeof content.appUpdate.enabled === 'string') {
        content.appUpdate.enabled = content.appUpdate.enabled === 'true';
      }
      if (typeof content.appUpdate.releaseNotes === 'string') {
        content.appUpdate.releaseNotes = content.appUpdate.releaseNotes.split('\n').map(s => s.trim()).filter(Boolean);
      }
    }

    if (settings && typeof settings === 'object') {
      content.settings = {
        ...(content.settings || {}),
        ...settings
      };
      if (typeof content.settings.maintenanceMode === 'string') {
        content.settings.maintenanceMode = content.settings.maintenanceMode === 'true';
      }
    }

    const settingsFile = path.join(__dirname, '..', 'data', 'app_settings.local.json');
    const settingsObj = {
      appUpdate: content.appUpdate,
      settings: content.settings,
      updatedAt: new Date().toISOString()
    };
    try {
      atomicWriteFile(settingsFile, JSON.stringify(settingsObj, null, 2));
    } catch (_) { }
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('app_settings', settingsObj).catch(() => {});

    writeContent(content);
    return { success: true, appUpdate: content.appUpdate, settings: content.settings };
  }

  /**
   * Upcoming Management
   */
  getUpcoming() {
    const content = readContent();
    return content.upcoming || [];
  }

  saveUpcoming(item) {
    if (!item || !item.title) throw new Error('Upcoming title is required');
    const content = readContent();
    if (!content.upcoming) content.upcoming = [];
    if (!item.id) {
      item.id = `up_${Date.now()}`;
    }
    removeDeletedId(item.id);
    item.mediaType = item.mediaType || (item.type && item.type !== 'upcoming' ? item.type : 'movie');
    item.type = item.mediaType;
    item.cover = item.cover || item.poster || '';
    item.backdrop = item.backdrop || item.poster || '';
    const idx = content.upcoming.findIndex(u => String(u.id) === String(item.id));
    if (idx >= 0) {
      content.upcoming[idx] = { ...content.upcoming[idx], ...item };
    } else {
      content.upcoming.unshift(item);
    }
    writeContent(content);
    return { success: true, item };
  }

  deleteUpcoming(id) {
    const targetId = String(id || '').trim();
    addDeletedId(targetId);
    const content = readContent();
    content.upcoming = (content.upcoming || []).filter(u => u && String(u.id) !== targetId);
    writeContent(content, { deletedIds: [targetId] });
    return { success: true };
  }

  /**
   * Deep Season & Episode Studio Management
   */
  getSeriesDetails(id) {
    const content = readContent();
    const series = (content.series || []).find(s => s.id === id);
    if (!series) throw new Error(`Series not found with ID: ${id}`);
    return { success: true, series };
  }

  saveSeriesEpisodes(seriesId, seasons) {
    if (!Array.isArray(seasons)) throw new Error('Seasons must be an array');
    const content = readContent();
    const series = (content.series || []).find(s => s.id === seriesId);
    if (!series) throw new Error(`Series not found with ID: ${seriesId}`);

    let totalEps = 0;
    seasons.forEach((season, sIdx) => {
      season.seasonNumber = season.seasonNumber !== undefined ? parseInt(season.seasonNumber, 10) : (sIdx + 1);
      season.title = season.title || `Season ${season.seasonNumber}`;
      season.name = season.name || season.title;
      if (Array.isArray(season.episodes)) {
        totalEps += season.episodes.length;
        season.episodesCount = season.episodes.length;
        season.episodes.forEach((ep, eIdx) => {
          ep.episode = ep.episode !== undefined ? parseInt(ep.episode, 10) : (eIdx + 1);
          ep.episodeNumber = ep.episode;
          ep.number = ep.number || String(ep.episode).padStart(2, '0');
          ep.id = ep.id || `s_${series.id}_s${season.seasonNumber}_e${ep.episode}`;
          ep.title = ep.title || `Episode ${ep.episode}`;
          ep.season = season.seasonNumber;
          if (!ep.servers || !Array.isArray(ep.servers) || ep.servers.length === 0) {
            if (ep.streamUrl) {
              ep.servers = [{ name: 'Server 1 (HD)', url: ep.streamUrl, quality: '1080p', isDirect: true }];
            }
          }
        });
      } else {
        season.episodes = [];
        season.episodesCount = 0;
      }
    });

    series.seasons = seasons;
    series.seasonsCount = seasons.length;
    series.episodesCount = totalEps;
    series.totalEpisodes = totalEps;
    if (seasons.length > 0 && seasons[0].episodes && seasons[0].episodes.length > 0) {
      series.episodes = seasons[0].episodes;
      series.streamUrl = series.episodes[0].streamUrl || series.streamUrl;
      series.servers = series.episodes[0].servers || series.servers;
    }
    series.duration = seasons.length > 1 ? `${seasons.length} Seasons (${totalEps} Episodes)` : `${totalEps} Episodes`;

    try {
      const custom = readCustomCatalog();
      if (Array.isArray(custom.series)) {
        const cIdx = custom.series.findIndex(s => s.id === seriesId);
        if (cIdx >= 0) {
          custom.series[cIdx] = { ...custom.series[cIdx], ...series };
          writeCustomCatalog(custom);
        }
      }
    } catch (e) { }

    writeContent(content);

    try {
      if (typeof dbService.upsertSeries === 'function') {
        dbService.upsertSeries(series).catch(e => console.warn('[adminService] Mongo upsertSeries error:', e.message));
      }
    } catch (_) { }

    return { success: true, series, totalEpisodes: totalEps, seasonsCount: seasons.length };
  }

  /**
   * Backup & Restore
   */
  getBackupCatalog() {
    return readContent();
  }

  restoreBackupCatalog(catalogData) {
    if (!catalogData || typeof catalogData !== 'object') {
      throw new Error('Invalid catalog data');
    }
    if (!Array.isArray(catalogData.movies) || !Array.isArray(catalogData.series)) {
      throw new Error('Backup data must contain movies and series arrays');
    }
    catalogData.movies = catalogData.movies || [];
    catalogData.series = catalogData.series || [];
    catalogData.liveTv = Array.isArray(catalogData.liveTv) ? catalogData.liveTv : [];
    catalogData.upcoming = Array.isArray(catalogData.upcoming) ? catalogData.upcoming : [];
    writeContent(catalogData);
    return {
      success: true,
      stats: {
        movies: catalogData.movies.length,
        series: catalogData.series.length,
        liveTv: catalogData.liveTv.length,
        upcoming: catalogData.upcoming.length
      }
    };
  }

  /**
   * Top 30 Curated Trending & Ranking System
   */
  getCuratedFileMtimeMs() {
    try {
      const localCuratorFile = path.join(__dirname, '..', 'data', 'curated_trending.local.json');
      const curatorFile = path.join(__dirname, '..', 'data', 'curated_trending.json');
      const target = fs.existsSync(localCuratorFile) ? localCuratorFile : curatorFile;
      if (fs.existsSync(target)) return fs.statSync(target).mtimeMs;
    } catch (_) {}
    return 0;
  }

  getCuratedTrending() {
    const localCuratorFile = path.join(__dirname, '..', 'data', 'curated_trending.local.json');
    const curatorFile = path.join(__dirname, '..', 'data', 'curated_trending.json');
    const targetReadFile = fs.existsSync(localCuratorFile) ? localCuratorFile : curatorFile;
    if (fs.existsSync(targetReadFile)) {
      try {
        const raw = fs.readFileSync(targetReadFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            movies: Array.isArray(parsed.movies) ? parsed.movies.slice(0, 30) : [],
            series: Array.isArray(parsed.series) ? parsed.series.slice(0, 30) : [],
            anime: Array.isArray(parsed.anime) ? parsed.anime.slice(0, 30) : [],
            home: Array.isArray(parsed.home) ? parsed.home.slice(0, 30) : [],
            updatedAt: parsed.updatedAt || new Date().toISOString()
          };
        }
      } catch (_) { }
    }

    // Auto-seed from catalog if not created yet
    const content = readContent();
    const movies = (content.movies || []).slice(0, 30).map(m => m.id);
    const series = (content.series || []).slice(0, 30).map(s => s.id);
    const anime = [...(content.movies || []), ...(content.series || [])]
      .filter(x => (x.category || '').toLowerCase().includes('anime') || (x.industry || '').toLowerCase() === 'anime')
      .slice(0, 30)
      .map(a => a.id);
    const home = [...movies.slice(0, 10), ...series.slice(0, 10)];

    const initial = {
      movies,
      series,
      anime,
      home,
      updatedAt: new Date().toISOString()
    };

    try {
      fs.writeFileSync(curatorFile, JSON.stringify(initial, null, 2), 'utf8');
    } catch (_) { }

    return initial;
  }

  saveCuratedTrending(rankings) {
    if (!rankings || typeof rankings !== 'object') {
      throw new Error('Invalid rankings payload');
    }

    const curatorFile = path.join(__dirname, '..', 'data', 'curated_trending.json');
    const movies = Array.isArray(rankings.movies) ? rankings.movies.filter(id => id !== 'mb-m-4068249679832695632').slice(0, 30) : [];
    const series = Array.isArray(rankings.series) ? rankings.series.slice(0, 30) : [];
    const anime = Array.isArray(rankings.anime) ? rankings.anime.slice(0, 30) : [];

    // Only weave series+movies automatically when home list is completely empty
    let home = Array.isArray(rankings.home) ? rankings.home.filter(id => id !== 'mb-m-4068249679832695632') : [];
    if (home.length === 0) {
      // Auto-weave top series and top movies so both appear prominently on Home Screen!
      const weaved = [];
      const seen = new Set();
      const maxLen = Math.max(series.length, movies.length);
      for (let i = 0; i < maxLen; i++) {
        if (i < series.length && !seen.has(series[i])) { seen.add(series[i]); weaved.push(series[i]); }
        if (i < movies.length && !seen.has(movies[i])) { seen.add(movies[i]); weaved.push(movies[i]); }
      }
      home = weaved.slice(0, 30);
    }

    const sanitized = {
      movies,
      series,
      anime,
      home: home.slice(0, 30),
      updatedAt: new Date().toISOString()
    };

    const localCuratorFile = path.join(__dirname, '..', 'data', 'curated_trending.local.json');
    const jsonStr = JSON.stringify(sanitized, null, 2);
    try { atomicWriteFile(localCuratorFile, jsonStr); } catch (_) { }
    fs.writeFileSync(curatorFile, jsonStr, 'utf8');
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('curated_trending', sanitized).catch(() => {});
    bumpCatalogVersion();
    return { success: true, rankings: sanitized, message: '🎉 Top 30 Trending rankings successfully saved!' };
  }

  insertIntoCuratedTrending(id, category = 'movies', rank = 1) {
    const curator = this.getCuratedTrending();
    if (!curator[category]) curator[category] = [];
    const list = curator[category].filter(x => String(x) !== String(id));
    const targetIdx = Math.max(0, Math.min(list.length, rank - 1));
    list.splice(targetIdx, 0, String(id));
    curator[category] = list.slice(0, 30);

    // If inserted into movies or series, also put into home if rank <= 10
    if (category === 'movies' || category === 'series') {
      const homeList = (curator.home || []).filter(x => String(x) !== String(id));
      const homeIdx = Math.max(0, Math.min(homeList.length, rank - 1));
      homeList.splice(homeIdx, 0, String(id));
      curator.home = homeList.slice(0, 30);
    }

    return this.saveCuratedTrending(curator);
  }

  /**
   * Ongoing Series & Movies Ranking System
   */
  getOngoingRankings() {
    // Always prioritize git-immune ongoing.local.json so deploys NEVER wipe your curated Ongoing list & order!
    const candidates = [
      path.join(__dirname, '..', 'data', 'ongoing.local.json'),
      path.join(__dirname, '..', 'data', 'ongoing.backup.json'),
      path.join(__dirname, '..', 'data', 'ongoing.json')
    ];
    for (const file of candidates) {
      if (!fs.existsSync(file)) continue;
      try {
        const raw = fs.readFileSync(file, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(item => {
            if (!item) return null;
            if (typeof item === 'string') {
              return { id: item.trim(), badgeLeft: 'Ongoing', badgeRight: '', badgeBottom: '' };
            }
            if (typeof item === 'object' && item.id) {
              return {
                id: String(item.id).trim(),
                badgeLeft: item.badgeLeft || 'Ongoing',
                badgeRight: item.badgeRight || '',
                badgeBottom: item.badgeBottom || ''
              };
            }
            return null;
          }).filter(Boolean);
        }
      } catch (_) { }
    }

    return [];
  }

  saveOngoingRankings(items) {
    if (!Array.isArray(items)) {
      throw new Error('Invalid ongoing payload: expected array of IDs or objects');
    }

    const ongoingFile = path.join(__dirname, '..', 'data', 'ongoing.json');
    const content = readContent();
    const all = [...(content.series || []), ...(content.movies || [])];
    const catMap = new Map();
    all.forEach(it => {
      if (it.id) catMap.set(String(it.id), it);
      if (it.subjectId) catMap.set(String(it.subjectId), it);
    });

    const sanitized = items.map(entry => {
      if (!entry) return null;
      let id = '';
      let badgeLeft = 'Ongoing';
      let badgeRight = '';
      let badgeBottom = '';

      if (typeof entry === 'string') {
        id = entry.trim();
      } else if (typeof entry === 'object' && entry.id) {
        id = String(entry.id).trim();
        badgeLeft = String(entry.badgeLeft || 'Ongoing').trim();
        badgeRight = String(entry.badgeRight || '').trim();
        badgeBottom = String(entry.badgeBottom || '').trim();
      }

      if (!id) return null;
      const ref = catMap.get(id);
      if (ref) {
        if (!badgeRight) {
          badgeRight = ref.isHindi ? 'Hindi' : (ref.dubLanguage || (ref.language ? ref.language + ' Dub' : 'Original Audio'));
        }
        if (!badgeBottom) {
          badgeBottom = ref.episodes ? `${ref.episodes.length} Episodes` : (ref.duration || 'Full Movie');
        }
      }

      return {
        id,
        badgeLeft: badgeLeft || 'Ongoing',
        badgeRight: badgeRight || 'Original Audio',
        badgeBottom: badgeBottom || 'Full Series'
      };
    }).filter(Boolean);

    const ongoingBackup = path.join(__dirname, '..', 'data', 'ongoing.backup.json');
    const ongoingLocal = path.join(__dirname, '..', 'data', 'ongoing.local.json');
    fs.writeFileSync(ongoingFile, JSON.stringify(sanitized, null, 2), 'utf8');
    try { fs.writeFileSync(ongoingBackup, JSON.stringify(sanitized, null, 2), 'utf8'); } catch (_) { }
    try { atomicWriteFile(ongoingLocal, JSON.stringify(sanitized, null, 2)); } catch (_) { }
    bumpCatalogVersion();
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('ongoing', sanitized).catch(() => {});

    // Also mark isOngoing = true / false and update badges on content items & custom catalog
    try {
      let updated = false;
      const onSet = new Map();
      sanitized.forEach(x => {
        onSet.set(String(x.id), x);
        if (x.id.startsWith('mb-s-')) onSet.set(x.id.replace('mb-s-', ''), x);
        if (x.id.startsWith('mb-m-')) onSet.set(x.id.replace('mb-m-', ''), x);
      });

      [...(content.series || []), ...(content.movies || [])].forEach(item => {
        const conf = onSet.get(String(item.id)) || onSet.get(String(item.subjectId));
        const shouldBeOngoing = Boolean(conf);
        if (item.isOngoing !== shouldBeOngoing) {
          item.isOngoing = shouldBeOngoing;
          updated = true;
        }
        if (conf) {
          item.badgeLeft = conf.badgeLeft;
          item.badgeRight = conf.badgeRight;
          item.badgeBottom = conf.badgeBottom;
          updated = true;
        }
      });
      if (updated) {
        writeContent(content);
      }
    } catch (_) { }

    return { success: true, ongoing: sanitized, count: sanitized.length, message: '🎉 Ongoing items successfully saved & live!' };
  }

  getOngoingItems() {
    const rawItems = this.getOngoingRankings();
    const content = readContent();
    const all = [...(content.series || []), ...(content.movies || [])];
    const map = new Map();
    all.forEach(item => {
      if (item.id) map.set(String(item.id), item);
      if (item.subjectId) map.set(String(item.subjectId), item);
      if (item.id && item.id.startsWith('mb-s-')) {
        map.set(item.id.replace('mb-s-', ''), item);
      }
      if (item.id && item.id.startsWith('mb-m-')) {
        map.set(item.id.replace('mb-m-', ''), item);
      }
    });

    const result = [];
    const seen = new Set();
    rawItems.forEach(entry => {
      const sId = String(entry.id || entry).trim();
      const found = map.get(sId);
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        const clone = { ...found, isOngoing: true };
        const conf = (typeof entry === 'object' && entry) ? entry : {};
        clone.badgeLeft = conf.badgeLeft || clone.badgeLeft || 'Ongoing';
        clone.badgeRight = conf.badgeRight || clone.badgeRight || (clone.isHindi ? 'Hindi' : (clone.dubLanguage || 'Original Audio'));
        const epsCount = clone.episodes ? `${clone.episodes.length} Episodes` : (clone.duration || 'Full Movie');
        clone.badgeBottom = conf.badgeBottom || clone.badgeBottom || epsCount;
        result.push(clone);
      }
    });

    // Strictly return ONLY the admin-curated Ongoing list in exact Up/Down order (never auto-dump random catalog shows!)
    return result;
  }

  /**
   * Mark one or more Ongoing items as Completed and transfer them cleanly into their native Series/Movie category
   */
  completeOngoingItems(targetIds = []) {
    const idList = (Array.isArray(targetIds) ? targetIds : [targetIds])
      .map(x => String(x || '').trim())
      .filter(Boolean);
    if (idList.length === 0) return { success: false, error: 'At least one item ID is required' };
    const idSet = new Set(idList);

    const curRankings = this.getOngoingRankings();
    const removedMetaMap = new Map();
    const nextRankings = [];
    for (const entry of curRankings) {
      const eid = String(entry.id || entry).trim();
      if (idSet.has(eid)) {
        removedMetaMap.set(eid, entry);
      } else {
        nextRankings.push(entry);
      }
    }

    const content = readContent();
    const all = [...(content.series || []), ...(content.movies || [])];
    const transferred = [];

    const inferNativeCategory = (item, ogMeta) => {
      const curCat = String(item.category || '').trim();
      const curInd = String(item.industry || '').trim();
      if (curCat && !/^ongoing$/i.test(curCat)) return { category: curCat, industry: curInd || curCat };
      if (curInd && !/^ongoing$/i.test(curInd)) return { category: curInd, industry: curInd };
      const hint = `${ogMeta?.badgeRight || ''} ${item.dubLanguage || ''} ${item.language || ''} ${item.title || ''} ${item.genre || ''}`.toLowerCase();
      if (/anime/i.test(hint)) return { category: 'Anime', industry: 'Anime' };
      if (/korean|kdrama|k-drama/i.test(hint)) return { category: 'Korean Drama', industry: 'Korean' };
      if (/chinese|cdrama|c-drama/i.test(hint)) return { category: 'Chinese Drama', industry: 'Chinese' };
      if (/japanese|jdrama|j-drama/i.test(hint)) return { category: 'Japanese Drama', industry: 'Japanese' };
      if (/turkish/i.test(hint)) return { category: 'Turkish Drama', industry: 'Turkish' };
      if (/bollywood/i.test(hint)) return { category: 'Bollywood', industry: 'Bollywood' };
      if (/south/i.test(hint)) return { category: 'South Indian', industry: 'South Indian' };
      if (/hindi/i.test(hint)) return { category: 'Hindi Dubbed', industry: 'Hindi Dubbed' };
      return { category: 'Web Series', industry: 'Hollywood' };
    };

    for (const item of all) {
      if (!item || !item.id) continue;
      const sid = String(item.id).trim();
      if (!idSet.has(sid)) continue;

      const ogMeta = removedMetaMap.get(sid) || {};
      const native = inferNativeCategory(item, ogMeta);
      item.isOngoing = false;
      item.status = 'Completed';
      item.category = native.category;
      item.industry = native.industry;

      // Replace Ongoing/Complete badgeLeft with highest resolution badge
      const curLeft = String(item.badgeLeft || '').trim();
      if (!curLeft || /^(ongoing|complete|completed)$/i.test(curLeft)) {
        item.badgeLeft = this.resolveHighestQualityBadge(item, null, '1080p FHD');
      }
      if (item.badgeBottom && /ongoing/i.test(String(item.badgeBottom))) {
        delete item.badgeBottom;
      }

      transferred.push({
        id: item.id,
        title: item.title,
        category: item.category,
        industry: item.industry,
        badgeLeft: item.badgeLeft
      });
    }

    // Save updated ongoing rankings (removes completed items from ongoing.local.json, ongoing.json, ongoing.backup.json, MongoDB)
    this.saveOngoingRankings(nextRankings);
    writeContent(content);

    return {
      success: true,
      transferredCount: transferred.length,
      transferred,
      remainingOngoingCount: nextRankings.length
    };
  }

  /**
   * App Layout & Category Dynamic Configuration (Saved permanently in layout.local.json)
   */
  getHomeLayout() {
    const layoutFile = path.join(__dirname, '..', 'data', 'layout.local.json');
    let layout = null;
    if (fs.existsSync(layoutFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(layoutFile, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) layout = parsed;
      } catch (_) { }
    }
    if (!layout) {
      const content = readContent();
      if (Array.isArray(content.homeSections) && content.homeSections.length > 0) {
        layout = content.homeSections;
      }
    }
    if (!layout) {
      layout = [
        { id: 'trending', title: 'Top 30 Trending', type: 'trending', enabled: true, limit: 30 },
        { id: 'ongoing', title: 'Ongoing Series & Movies', type: 'ongoing', enabled: true, limit: 24 },
        { id: 'bangla-subtitle', title: 'Bangla Subtitle', type: 'bangla-subtitle', enabled: true, limit: 24 },
        { id: 'fobs-special', title: 'FOBS Team Special', type: 'fobs-special', enabled: true, limit: 24 },
        { id: 'latest', title: 'Latest Added Content', type: 'latest', enabled: true, limit: 36 },
        { id: 'korean-drama', title: 'K-Drama (Hindi Dubbed)', type: 'category', category: 'K-Drama (Hindi Dubbed)', enabled: true, limit: 24 },
        { id: 'turkish', title: 'Turkish (Hindi Dubbed)', type: 'turkish', enabled: true, limit: 24 },
        { id: 'anime', title: 'Anime Series & Movies', type: 'anime', enabled: true, limit: 24 },
        { id: 'hollywood-movies', title: 'Hollywood Movies', type: 'category', category: 'Hollywood Movies', enabled: true, limit: 24 },
        { id: 'bollywood-movies', title: 'Bollywood Movies', type: 'category', category: 'Bollywood Movies', enabled: true, limit: 24 },
        { id: 'series', title: 'Web Series Collection', type: 'series', enabled: true, limit: 24 },
        { id: 'movies', title: 'Cinema Movies', type: 'movies', enabled: true, limit: 24 }
      ];
    } else {
      // Ensure bangla-subtitle & fobs-special exist right below ongoing if not yet present
      const hasBangla = layout.some(s => s.id === 'bangla-subtitle' || s.type === 'bangla-subtitle');
      const hasSpecial = layout.some(s => s.id === 'fobs-special' || s.type === 'fobs-special');
      if (!hasBangla || !hasSpecial) {
        const ongoingIdx = layout.findIndex(s => s.type === 'ongoing' || s.id === 'ongoing');
        let insertAt = ongoingIdx >= 0 ? ongoingIdx + 1 : 2;
        if (!hasBangla) {
          layout.splice(insertAt, 0, { id: 'bangla-subtitle', title: 'Bangla Subtitle', type: 'bangla-subtitle', enabled: true, limit: 24 });
          insertAt++;
        }
        if (!hasSpecial) {
          layout.splice(insertAt, 0, { id: 'fobs-special', title: 'FOBS Team Special', type: 'fobs-special', enabled: true, limit: 24 });
        }
      }
    }
    return layout;
  }

  /**
   * Special Curated Sections: Bangla Subtitle & FOBS Team Special
   * Unified list in Admin -> Auto-splits into Homepage (All), Movies Tab, Series Tab!
   * Stored permanently in data/special_sections.local.json (git-immune)
   */
  getSpecialSections() {
    const specialFile = path.join(__dirname, '..', 'data', 'special_sections.local.json');
    const content = readContent();
    const allItems = [
      ...(content.movies || []).map(m => ({ ...m, type: 'movie' })),
      ...(content.series || []).map(s => ({ ...s, type: 'series' }))
    ];
    const itemMap = new Map(allItems.map(it => [String(it.id), it]));

    let saved = {
      banglaSubtitle: [],
      fobsSpecial: [],
      badges: { banglaSubtitle: {}, fobsSpecial: {} }
    };
    let fileExists = false;
    let hasAdminUpdated = false;
    let needsSave = false;

    const normalizeList = (rawVal) => {
      if (Array.isArray(rawVal)) {
        return [...new Set(rawVal.map(String))];
      }
      if (rawVal && typeof rawVal === 'object') {
        needsSave = true;
        const combined = [
          ...(Array.isArray(rawVal.home) ? rawVal.home : []),
          ...(Array.isArray(rawVal.movies) ? rawVal.movies : []),
          ...(Array.isArray(rawVal.series) ? rawVal.series : [])
        ];
        return [...new Set(combined.map(String))];
      }
      return [];
    };

    if (fs.existsSync(specialFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(specialFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          saved.banglaSubtitle = normalizeList(parsed.banglaSubtitle);
          saved.fobsSpecial = normalizeList(parsed.fobsSpecial);
          saved.badges = (parsed.badges && typeof parsed.badges === 'object')
            ? {
                banglaSubtitle: parsed.badges.banglaSubtitle || {},
                fobsSpecial: parsed.badges.fobsSpecial || {}
              }
            : { banglaSubtitle: {}, fobsSpecial: {} };
          hasAdminUpdated = Boolean(parsed.updatedAt);
          fileExists = true;
        }
      } catch (_) { }
    }

    // Auto-seed Bangla Subtitle & FOBS Team Special if not yet customized by admin
    if (!fileExists || (!hasAdminUpdated && (saved.banglaSubtitle.length === 0 || saved.fobsSpecial.length === 0))) {
      if (saved.banglaSubtitle.length === 0) {
        saved.banglaSubtitle = allItems
          .filter(it => it.hasBanglaSub || (it.title || '').toLowerCase().includes('bangla') || (it.id === 'mb-s-579116273137862480'))
          .slice(0, 20)
          .map(it => String(it.id));
        needsSave = true;
      }
      if (saved.fobsSpecial.length === 0) {
        saved.fobsSpecial = allItems
          .slice(0, 10)
          .map(it => String(it.id));
        needsSave = true;
      }
    }

    if (needsSave) {
      try {
        atomicWriteFile(specialFile, JSON.stringify(saved, null, 2));
      } catch (_) { }
    }

    const resolveIds = (ids, sectionKey, defaultBadge) => {
      const badgeMap = saved.badges[sectionKey] || {};
      return ids.map(id => {
        const it = itemMap.get(String(id));
        if (!it) return null;
        const bEntry = badgeMap[String(id)];
        const bObj = typeof bEntry === 'string' ? { badgeLeft: bEntry } : (bEntry && typeof bEntry === 'object' ? bEntry : {});
        const defaultRight = it.badgeRight || (it.isHindi ? 'Hindi' : (it.dubLanguage || 'Original Audio'));
        const defaultBottom = it.badgeBottom || (it.episodes ? `${it.episodes.length} Episodes` : (it.duration || it.year || '2026'));
        return {
          ...it,
          badgeLeft: bObj.badgeLeft !== undefined && bObj.badgeLeft !== '' ? bObj.badgeLeft : (it.badgeLeft || defaultBadge),
          badgeRight: bObj.badgeRight !== undefined && bObj.badgeRight !== '' ? bObj.badgeRight : defaultRight,
          badgeBottom: bObj.badgeBottom !== undefined && bObj.badgeBottom !== '' ? bObj.badgeBottom : defaultBottom
        };
      }).filter(Boolean);
    };

    const fobsIdSet = new Set((saved.fobsSpecial || []).map(String));
    const banglaResolved = resolveIds(saved.banglaSubtitle, 'banglaSubtitle', 'Bangla Sub')
      .filter(it => !fobsIdSet.has(String(it.id)));
    const fobsResolved = resolveIds(saved.fobsSpecial, 'fobsSpecial', 'FOBS Special');

    return {
      banglaSubtitleIds: (saved.banglaSubtitle || []).filter(id => !fobsIdSet.has(String(id))),
      fobsSpecialIds: saved.fobsSpecial,
      badges: saved.badges,
      banglaSubtitle: {
        home: banglaResolved,
        movies: banglaResolved.filter(it => it.type === 'movie'),
        series: banglaResolved.filter(it => it.type === 'series')
      },
      fobsSpecial: {
        home: fobsResolved,
        movies: fobsResolved.filter(it => it.type === 'movie'),
        series: fobsResolved.filter(it => it.type === 'series')
      }
    };
  }

  isFobsSpecialItem(itemId = '', subjectId = '') {
    try {
      const specialFile = path.join(__dirname, '..', 'data', 'special_sections.local.json');
      if (!fs.existsSync(specialFile)) return false;
      const parsed = JSON.parse(fs.readFileSync(specialFile, 'utf8'));
      const list = Array.isArray(parsed.fobsSpecial) ? parsed.fobsSpecial : (Array.isArray(parsed.fobsSpecialIds) ? parsed.fobsSpecialIds : []);
      const set = new Set(list.map(x => String(x && typeof x === 'object' ? x.id : x)));
      if (itemId && set.has(String(itemId))) return true;
      if (subjectId) {
        const s = String(subjectId).replace(/^mb-[sm]-/, '');
        if (set.has(s) || set.has(`mb-s-${s}`) || set.has(`mb-m-${s}`)) return true;
      }
    } catch (_) { }
    return false;
  }

  saveSpecialSections({ banglaSubtitleIds, fobsSpecialIds, badges }) {
    const specialFile = path.join(__dirname, '..', 'data', 'special_sections.local.json');
    const current = this.getSpecialSections();
    const toList = (val, fallback) => {
      if (Array.isArray(val)) return [...new Set(val.map(String))];
      if (val && typeof val === 'object') {
        return [...new Set([...(val.home || []), ...(val.movies || []), ...(val.series || [])].map(String))];
      }
      return fallback;
    };
    const next = {
      banglaSubtitle: toList(banglaSubtitleIds, current.banglaSubtitleIds),
      fobsSpecial: toList(fobsSpecialIds, current.fobsSpecialIds),
      badges: badges && typeof badges === 'object' ? {
        banglaSubtitle: { ...(current.badges?.banglaSubtitle || {}), ...(badges.banglaSubtitle || {}) },
        fobsSpecial: { ...(current.badges?.fobsSpecial || {}), ...(badges.fobsSpecial || {}) }
      } : current.badges,
      updatedAt: new Date().toISOString()
    };
    atomicWriteFile(specialFile, JSON.stringify(next, null, 2));
    bumpCatalogVersion();
    try {
      if (typeof dbService.saveSpecialSectionsMongo === 'function') {
        dbService.saveSpecialSectionsMongo(next).catch(e => console.warn('[adminService] Mongo saveSpecialSections error:', e.message));
      }
    } catch (_) { }
    return this.getSpecialSections();
  }

  addItemToSpecialSection(sectionKey, itemId) {
    if (!itemId || (sectionKey !== 'banglaSubtitle' && sectionKey !== 'fobsSpecial')) return null;
    const current = this.getSpecialSections();
    const idKey = `${sectionKey}Ids`;
    const list = Array.isArray(current[idKey]) ? [...current[idKey]] : [];
    const sid = String(itemId);

    if (!list.includes(sid)) list.unshift(sid);

    return this.saveSpecialSections({
      [idKey]: list
    });
  }

  /**
   * Custom Manual Subtitles Management (Admin Uploaded .srt / .vtt with Custom Name)
   * Saved permanently in data/custom_subtitles.local.json & public/subtitles/
   */
  _readCustomSubtitlesMap() {
    const file = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
    if (fs.existsSync(file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (_) { }
    }
    return {};
  }

  uploadCustomSubtitle({ itemId, subjectId, season = 0, episode = 0, label, filename, content }) {
    if (!itemId || !content) throw new Error('Item ID and subtitle content are required');
    const cleanLabel = (label || 'Bangla (FOBS Admin)').trim();
    const ext = (filename || '').toLowerCase().endsWith('.vtt') ? 'vtt' : 'srt';
    const se = parseInt(season, 10) || 0;
    const ep = parseInt(episode, 10) || 0;

    const subDir = path.join(__dirname, '..', 'public', 'subtitles');
    if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true });

    const safeId = String(itemId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const outName = `custom_${safeId}_s${se}_e${ep}_${Date.now()}.${ext}`;
    const outPath = path.join(subDir, outName);
    fs.writeFileSync(outPath, String(content), 'utf8');

    const map = this._readCustomSubtitlesMap();
    const key = String(itemId);
    if (!Array.isArray(map[key])) map[key] = [];
    const entry = {
      id: `csub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      itemId: key,
      subjectId: subjectId ? String(subjectId) : '',
      season: se,
      episode: ep,
      label: cleanLabel,
      url: `/subtitles/${outName}`,
      format: ext,
      uploadedAt: new Date().toISOString()
    };
    map[key].unshift(entry);

    const file = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
    atomicWriteFile(file, JSON.stringify(map, null, 2));
    // Cloud save to MongoDB so all users & restarts keep custom/AI BSub subtitles permanently
    if (typeof dbService.saveAppConfigMongo === 'function') {
      dbService.saveAppConfigMongo('custom_subtitles', map).catch(() => {});
    }

    // Also mark item hasBanglaSub = true in content
    try {
      const cData = readContent();
      const target = [...(cData.movies || []), ...(cData.series || [])].find(x => String(x.id) === key);
      if (target) {
        target.hasBanglaSub = true;
        writeContent(cData);
      }
    } catch (_) { }

    bumpCatalogVersion();
    return entry;
  }

  /**
   * 1-Click AI BSub Translator:
   * Translates any uploaded, SubSource, or auto-fetched English (ESub) subtitle into natural Bangla (AI BSub),
   * attaches it to the Movie/Series episode, saves permanently to disk + MongoDB Cloud, and makes it live for ALL users!
   */
  async translateSubtitleToAiBsub({ itemId, subjectId = '', subId = '', url = '', season = 0, episode = 0, label = '' } = {}) {
    if (!itemId) throw new Error('itemId is required');
    const subtitleService = require('./subtitleService');
    const se = parseInt(season, 10) || 0;
    const ep = parseInt(episode, 10) || 0;
    let rawText = '';

    // 1. Resolve raw subtitle text from local custom/SubSource file or URL
    let targetUrl = String(url || '').trim();
    if (subId && !targetUrl) {
      const map = this._readCustomSubtitlesMap();
      const list = Array.isArray(map[String(itemId)]) ? map[String(itemId)] : [];
      const found = list.find(x => x && String(x.id) === String(subId));
      if (found && found.url) targetUrl = found.url;
    }

    if (targetUrl.startsWith('/subtitles/')) {
      const localPath = path.join(__dirname, '..', 'public', targetUrl.replace(/^\/+/, ''));
      if (fs.existsSync(localPath)) {
        rawText = fs.readFileSync(localPath, 'utf8');
      }
    } else if (targetUrl) {
      const absUrl = targetUrl.startsWith('/') ? `http://127.0.0.1:${process.env.PORT || 7000}${targetUrl}` : targetUrl;
      const r = await axios.get(absUrl, {
        responseType: 'text',
        timeout: 15000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      });
      rawText = String(r.data || '');
    }

    if (!rawText || rawText.trim().length < 20) {
      throw new Error('Subtitle content could not be loaded for translation.');
    }

    // 2. Convert SRT -> VTT and parse timed cues
    const vttText = subtitleService.srtToVtt(rawText);
    const cues = [];
    const blocks = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\s*\n/);
    const parseTs = (ts) => {
      const parts = String(ts || '').trim().replace(',', '.').split(':');
      if (parts.length === 3) return (parseFloat(parts[0]) || 0) * 3600 + (parseFloat(parts[1]) || 0) * 60 + (parseFloat(parts[2]) || 0);
      if (parts.length === 2) return (parseFloat(parts[0]) || 0) * 60 + (parseFloat(parts[1]) || 0);
      return parseFloat(parts[0]) || 0;
    };
    for (const blk of blocks) {
      const lines = blk.split('\n').map(l => l.trim()).filter(Boolean);
      const timeIdx = lines.findIndex(l => l.includes('-->'));
      if (timeIdx === -1) continue;
      const [sStr, eStr] = lines[timeIdx].split('-->').map(p => p.trim().split(/\s+/)[0]);
      const text = lines.slice(timeIdx + 1).join(' ').trim();
      if (!text) continue;
      cues.push({ startTime: parseTs(sStr), endTime: parseTs(eStr), text });
    }

    if (cues.length === 0) {
      throw new Error('No valid subtitle lines found to translate.');
    }

    // 3. Translate all cues to natural Bangla
    const translatedCues = await subtitleService.translateCuesToBangla(cues);
    const banglaVtt = subtitleService.cuesToVtt(translatedCues);

    // 4. Permanently save as Bangla (AI BSub) to disk + MongoDB Cloud & attach to Movie/Series
    const finalLabel = (label && label.trim()) ? label.trim() : 'Bangla (AI BSub)';
    const savedEntry = this.uploadCustomSubtitle({
      itemId,
      subjectId,
      season: se,
      episode: ep,
      label: finalLabel,
      filename: `ai_bsub_${Date.now()}.vtt`,
      content: banglaVtt
    });

    return {
      success: true,
      subtitle: savedEntry,
      cuesTranslated: translatedCues.length,
      message: `🤖 AI BSub তৈরি ও Cloud-এ সেভ হয়েছে (${translatedCues.length} লাইন) — এখন সব ইউজার দেখতে পাবে!`
    };
  }

  /**
   * 1-Click Batch AI BSub Translator:
   * Translates ALL uploaded / SubSource episodes for an item (e.g. a 30-episode ZIP!) into Bangla (AI BSub)
   * and saves every translated episode permanently to disk + MongoDB Cloud!
   */
  async translateAllUploadedSubsToAiBsub({ itemId, subjectId = '', season = 0, label = 'Bangla (AI BSub)' } = {}) {
    if (!itemId) throw new Error('itemId is required');
    const key = String(itemId);
    const map = this._readCustomSubtitlesMap();
    const list = Array.isArray(map[key]) ? map[key] : [];
    const targetSeason = parseInt(season, 10) || 0;

    // Pick non-AI-BSub uploaded tracks (skip already translated AI BSub tracks so re-clicking never duplicates)
    const candidates = list.filter(s => {
      if (!s || !s.url) return false;
      if (/ai bsub/i.test(String(s.label || ''))) return false;
      if (targetSeason > 0 && s.season && Number(s.season) !== targetSeason) return false;
      return true;
    });

    if (candidates.length === 0) {
      throw new Error('No untranslated uploaded subtitles found for this media.');
    }

    // Deduplicate by season+episode so each episode is translated once
    const bySeEp = new Map();
    for (const c of candidates) {
      const k = `${Number(c.season) || 0}_${Number(c.episode) || 0}`;
      if (!bySeEp.has(k)) bySeEp.set(k, c);
    }
    const queue = Array.from(bySeEp.values()).sort((a, b) => (Number(a.season) - Number(b.season)) || (Number(a.episode) - Number(b.episode)));

    let translatedCount = 0;
    let failedCount = 0;
    const CONCURRENCY = 3;
    for (let i = 0; i < queue.length; i += CONCURRENCY) {
      const batch = queue.slice(i, i + CONCURRENCY);
      const resArr = await Promise.allSettled(batch.map(sub =>
        this.translateSubtitleToAiBsub({
          itemId: key,
          subjectId: subjectId || sub.subjectId || '',
          subId: sub.id,
          url: sub.url,
          season: sub.season || 0,
          episode: sub.episode || 0,
          label: label || 'Bangla (AI BSub)'
        })
      ));
      for (const r of resArr) {
        if (r.status === 'fulfilled' && r.value?.success) translatedCount++;
        else failedCount++;
      }
    }

    return {
      success: translatedCount > 0,
      translatedCount,
      failedCount,
      total: queue.length,
      message: `🎉 মোট ${translatedCount}/${queue.length}টি এপিসোডের AI BSub তৈরি ও Cloud-এ সেভ হয়েছে — এখন সব ইউজার দেখতে পাবে!`
    };
  }

  getCustomSubtitlesForMedia(itemId = '', subjectId = '', season = 0, episode = 0) {
    const map = this._readCustomSubtitlesMap();
    const se = parseInt(season, 10) || 0;
    const ep = parseInt(episode, 10) || 0;
    const candidates = [];

    const keysToCheck = new Set();
    if (itemId) keysToCheck.add(String(itemId));
    if (subjectId) {
      const cleanSId = String(subjectId).replace(/^mb-[s|m]-/, '');
      keysToCheck.add(cleanSId);
      keysToCheck.add(`mb-m-${cleanSId}`);
      keysToCheck.add(`mb-s-${cleanSId}`);
    }

    for (const k of keysToCheck) {
      if (Array.isArray(map[k])) {
        candidates.push(...map[k]);
      }
    }

    // Also scan by subjectId property if needed
    if (subjectId && candidates.length === 0) {
      const cleanSId = String(subjectId).replace(/^mb-[s|m]-/, '');
      for (const arr of Object.values(map)) {
        if (!Array.isArray(arr)) continue;
        for (const sub of arr) {
          if (sub.subjectId && String(sub.subjectId).replace(/^mb-[s|m]-/, '') === cleanSId) {
            candidates.push(sub);
          }
        }
      }
    }

    return candidates.filter(sub => {
      if (se === 0 && ep === 0) return true;
      return (sub.season === 0 && sub.episode === 0) || (sub.season === se && sub.episode === ep);
    }).map(sub => ({
      id: sub.id,
      language: sub.label,
      langCode: 'bn',
      isCustom: true,
      isFobsSpecial: true,
      source: 'FOBS Official Upload',
      url: sub.url,
      format: sub.format || 'srt'
    }));
  }

  deleteCustomSubtitle(itemId, subId) {
    const map = this._readCustomSubtitlesMap();
    const key = String(itemId);
    if (Array.isArray(map[key])) {
      map[key] = map[key].filter(s => s.id !== subId);
      const file = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
      atomicWriteFile(file, JSON.stringify(map, null, 2));
    }
    return { success: true };
  }

  renameCustomSubtitle(itemId, subId, newLabel) {
    const map = this._readCustomSubtitlesMap();
    const key = String(itemId);
    if (Array.isArray(map[key])) {
      const target = map[key].find(s => s.id === subId);
      if (target && newLabel) {
        target.label = String(newLabel).trim();
        const file = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
        atomicWriteFile(file, JSON.stringify(map, null, 2));
      }
    }
    return { success: true };
  }

  _readSubtitleOverrides() {
    const file = path.join(__dirname, '..', 'data', 'subtitle_overrides.local.json');
    if (fs.existsSync(file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (_) {}
    }
    return {};
  }

  _saveSubtitleOverrides(map) {
    const file = path.join(__dirname, '..', 'data', 'subtitle_overrides.local.json');
    atomicWriteFile(file, JSON.stringify(map, null, 2));
  }

  getSubtitleOverrideForMedia(itemId = '', subjectId = '') {
    const map = this._readSubtitleOverrides();
    const keys = [itemId, subjectId, subjectId ? `mb-s-${String(subjectId).replace(/^mb-[s|m]-/, '')}` : '', subjectId ? `mb-m-${String(subjectId).replace(/^mb-[s|m]-/, '')}` : ''].filter(Boolean);
    const merged = { disabledKeys: [], renames: {} };
    for (const k of keys) {
      const entry = map[String(k)];
      if (entry) {
        if (Array.isArray(entry.disabledKeys)) merged.disabledKeys.push(...entry.disabledKeys);
        if (entry.renames && typeof entry.renames === 'object') Object.assign(merged.renames, entry.renames);
      }
    }
    merged.disabledKeys = [...new Set(merged.disabledKeys)];
    return merged;
  }

  saveAppSubtitleOverride({ itemId, subjectId, trackKey, disabled, rename }) {
    if (!itemId || !trackKey) throw new Error('itemId and trackKey are required');
    const map = this._readSubtitleOverrides();
    const key = String(itemId);
    if (!map[key]) map[key] = { disabledKeys: [], renames: {} };
    if (!Array.isArray(map[key].disabledKeys)) map[key].disabledKeys = [];
    if (!map[key].renames || typeof map[key].renames !== 'object') map[key].renames = {};

    if (typeof disabled === 'boolean') {
      if (disabled) {
        if (!map[key].disabledKeys.includes(trackKey)) map[key].disabledKeys.push(trackKey);
      } else {
        map[key].disabledKeys = map[key].disabledKeys.filter(k => k !== trackKey);
      }
    }
    if (typeof rename === 'string' && rename.trim()) {
      map[key].renames[trackKey] = rename.trim();
    }
    this._saveSubtitleOverrides(map);
    return { success: true, override: map[key] };
  }

  applySubtitleOverrides(itemId = '', subjectId = '', tracks = []) {
    const ov = this.getSubtitleOverrideForMedia(itemId, subjectId);
    const disabledSet = new Set(ov.disabledKeys);
    return (tracks || []).filter(t => {
      const k1 = String(t.id || '');
      const k2 = String(t.url || '');
      return !disabledSet.has(k1) && !disabledSet.has(k2);
    }).map(t => {
      const k1 = String(t.id || '');
      const k2 = String(t.url || '');
      const customName = ov.renames[k1] || ov.renames[k2];
      return customName ? { ...t, language: customName } : t;
    });
  }

  _parseSeasonEpisodeFromName(fileName, fallbackSeason = 1, fallbackEpisode = 0) {
    const base = String(fileName || '').replace(/\.[^.]+$/, '');
    const seMatch = base.match(/\bs(?:eason)?\s*0?(\d{1,2})\s*[\._\-\s]*e(?:p|pisode)?\s*0?(\d{1,3})\b/i);
    if (seMatch) {
      return { season: parseInt(seMatch[1], 10), episode: parseInt(seMatch[2], 10) };
    }
    const xMatch = base.match(/\b(\d{1,2})x0?(\d{1,3})\b/i);
    if (xMatch) {
      return { season: parseInt(xMatch[1], 10), episode: parseInt(xMatch[2], 10) };
    }
    const epMatch = base.match(/\b(?:episode|ep|e)\s*[\._\-\s]*0?(\d{1,3})\b/i);
    if (epMatch) {
      return { season: parseInt(fallbackSeason, 10) || 1, episode: parseInt(epMatch[1], 10) };
    }
    const numMatch = base.match(/(?:^|[\s\._\-])0?(\d{1,2})(?:$|[\s\._\-])/);
    if (numMatch) {
      return { season: parseInt(fallbackSeason, 10) || 1, episode: parseInt(numMatch[1], 10) };
    }
    return { season: parseInt(fallbackSeason, 10) || 0, episode: parseInt(fallbackEpisode, 10) || 0 };
  }

  uploadCustomSubtitleZip({ itemId, subjectId, defaultSeason = 1, defaultEpisode = 0, label, zipBase64, isSeries = false }) {
    if (!itemId || !zipBase64) throw new Error('Item ID and ZIP file are required');
    const cleanBase64 = String(zipBase64).replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanBase64, 'base64');
    const subtitleService = require('./subtitleService');
    const files = subtitleService.extractAllZipSubtitles(buf);
    if (!files || files.length === 0) {
      throw new Error('No .srt or .vtt subtitle files found inside the ZIP archive');
    }

    const uploaded = [];
    for (const f of files) {
      let se = 0;
      let ep = 0;
      if (isSeries || files.length > 1) {
        const parsed = this._parseSeasonEpisodeFromName(f.fileName, defaultSeason || 1, defaultEpisode || 1);
        se = parsed.season;
        ep = parsed.episode;
      } else {
        se = parseInt(defaultSeason, 10) || 0;
        ep = parseInt(defaultEpisode, 10) || 0;
      }
      const entry = this.uploadCustomSubtitle({
        itemId,
        subjectId,
        season: se,
        episode: ep,
        label,
        filename: f.fileName,
        content: f.text
      });
      uploaded.push({ ...entry, sourceFile: f.fileName });
    }
    return { success: true, count: uploaded.length, subtitles: uploaded };
  }

  async importSubsourceFromUrl({ itemId, subjectId, subsourceUrl, translator = '', label, defaultSeason = 1, defaultEpisode = 0, isSeries = false }) {
    if (!itemId || !subsourceUrl) throw new Error('Item ID and SubSource URL are required');
    const subtitleService = require('./subtitleService');
    const files = await subtitleService.fetchSubsourceBengaliEntries(subsourceUrl, translator);
    if (!files || files.length === 0) {
      throw new Error('No Bengali subtitle files could be extracted from that SubSource link');
    }

    // Deduplicate by (season, episode) so each episode gets at most 1 subtitle file
    const seenEpKeys = new Set();
    const uploaded = [];
    for (const f of files) {
      let se = 0;
      let ep = 0;
      if (isSeries || files.length > 1) {
        const parsed = this._parseSeasonEpisodeFromName(f.fileName, defaultSeason || 1, defaultEpisode || 1);
        se = parsed.season;
        ep = parsed.episode;
        const epKey = `s${se}_e${ep}`;
        if (seenEpKeys.has(epKey)) continue;
        seenEpKeys.add(epKey);
      } else {
        se = parseInt(defaultSeason, 10) || 0;
        ep = parseInt(defaultEpisode, 10) || 0;
      }
      const entry = this.uploadCustomSubtitle({
        itemId,
        subjectId,
        season: se,
        episode: ep,
        label: label || 'Bangla (SubSource)',
        filename: f.fileName,
        content: f.text
      });
      uploaded.push({ ...entry, sourceFile: f.fileName });
    }
    return { success: true, count: uploaded.length, subtitles: uploaded };
  }

  saveHomeLayout(sections) {
    if (!Array.isArray(sections)) {
      throw new Error('Sections must be an array');
    }
    const layoutFile = path.join(__dirname, '..', 'data', 'layout.local.json');
    try {
      atomicWriteFile(layoutFile, JSON.stringify(sections, null, 2));
    } catch (_) { }
    if (typeof dbService.saveAppConfigMongo === 'function') dbService.saveAppConfigMongo('home_layout', sections).catch(() => {});
    const content = readContent();
    content.homeSections = sections;
    writeContent(content);
    return { success: true, count: sections.length, homeSections: sections };
  }

  /**
   * 1-Click Cloud Deployment to VPS
   */
  async triggerVpsDeploy() {
    try {
      const deployUrl = process.env.VPS_DEPLOY_URL || 'https://fobstv.duckdns.org/api/deploy';
      const resp = await axios.post(deployUrl, {
        secret: process.env.DEPLOY_SECRET || 'fobs_deploy_2026'
      }, {
        headers: { 'x-deploy-secret': process.env.DEPLOY_SECRET || 'fobs_deploy_2026' },
        timeout: 45000
      });
      return { success: true, data: resp.data };
    } catch (err) {
      return {
        success: false,
        error: err.response?.data?.error || err.message || 'VPS deployment request failed'
      };
    }
  }

  /**
   * Extract Movie/Series metadata, 1080p stream and subtitles from any MovieBox link or share message
   */
  async extractMovieBoxLink(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') {
      throw new Error('Please enter a valid MovieBox link or subject ID');
    }

    const text = rawInput.trim();
    const urlMatch = text.match(/https?:\/\/[^\s"\'<>]+/i);
    let targetUrl = urlMatch ? urlMatch[0] : (text.startsWith('http') ? text : '');

    let subjectId = '';
    let detailPath = '';
    let hintType = '';

    // Extract text hints (e.g. "Dhurandhar: The Revenge ,rating:8.2")
    let textTitleHint = '';
    let textRatingHint = '';
    const ratingMatch = text.match(/rating:\s*([0-9.]+)/i);
    if (ratingMatch) textRatingHint = ratingMatch[1];
    const titleBeforeRating = text.split(/,?\s*rating:/i)[0];
    if (titleBeforeRating && !titleBeforeRating.startsWith('http') && titleBeforeRating.length < 80) {
      textTitleHint = titleBeforeRating.trim();
    }

    if (targetUrl) {
      let currentHop = targetUrl;
      let finalUrl = targetUrl;
      let lastHtml = '';

      const parseUrlParams = (rawUrl) => {
        try {
          const u = new URL(rawUrl);
          const sId = u.searchParams.get('id') || u.searchParams.get('subjectId') || '';
          let dPath = '';
          let hType = '';
          const rawType = decodeURIComponent(u.searchParams.get('type') || '');
          if (rawType.includes('series') || rawType.includes('tv')) hType = 'series';
          else if (rawType.includes('movie') && !rawUrl.includes('appShare')) hType = 'movie';

          const pathParts = u.pathname.split('/').filter(Boolean);
          const detailIdx = pathParts.findIndex(p => p === 'detail' || p === 'movies' || p === 'series');
          if (detailIdx !== -1 && pathParts[detailIdx + 1]) {
            dPath = pathParts[detailIdx + 1];
            if (!hType) {
              if (pathParts[detailIdx] === 'series') hType = 'series';
              else if (pathParts[detailIdx] === 'movies' && !rawUrl.includes('appShare')) hType = 'movie';
            }
          }
          return { sId, dPath, hType };
        } catch (_) {
          return { sId: '', dPath: '', hType: '' };
        }
      };

      // Check initial URL first
      const initParsed = parseUrlParams(currentHop);
      subjectId = initParsed.sId;
      detailPath = initParsed.dPath;
      hintType = initParsed.hType;

      // Follow short-link redirects hop-by-hop (e.g. v.moviebox.ph -> movie-box.co -> moviebox01.com)
      // Stop immediately once subjectId is found in any redirect Location header!
      for (let hop = 0; hop < 8 && !subjectId; hop++) {
        try {
          const resp = await axios.get(currentHop, {
            maxRedirects: 0,
            family: 4,
            timeout: 8000,
            validateStatus: (status) => status >= 200 && status < 400,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
            }
          });
          if (resp.status >= 300 && resp.status < 400 && resp.headers?.location) {
            currentHop = new URL(resp.headers.location, currentHop).href;
            finalUrl = currentHop;
            const p = parseUrlParams(currentHop);
            if (p.sId) subjectId = p.sId;
            if (p.dPath) detailPath = p.dPath;
            if (p.hType && !hintType) hintType = p.hType;
            continue;
          }
          finalUrl = resp.request?.res?.responseUrl || currentHop;
          if (typeof resp.data === 'string') lastHtml = resp.data;
          break;
        } catch (e) {
          const loc = e.response?.headers?.location;
          if (loc) {
            currentHop = new URL(loc, currentHop).href;
            finalUrl = currentHop;
            const p = parseUrlParams(currentHop);
            if (p.sId) subjectId = p.sId;
            if (p.dPath) detailPath = p.dPath;
            if (p.hType && !hintType) hintType = p.hType;
            continue;
          }
          if (typeof e.response?.data === 'string') lastHtml = e.response.data;
          break;
        }
      }

      if (!subjectId && finalUrl) {
        const p = parseUrlParams(finalUrl);
        if (p.sId) subjectId = p.sId;
        if (p.dPath && !detailPath) detailPath = p.dPath;
        if (p.hType && !hintType) hintType = p.hType;
      }

      if (!subjectId && lastHtml) {
        const htmlIdMatch = lastHtml.match(/(?:subjectId|&id=|\?id=)[\s"':=]*(\d{15,20})/i);
        if (htmlIdMatch) subjectId = htmlIdMatch[1];
        if (!detailPath) {
          const ogMatch = lastHtml.match(/property=["']og:url["'][^>]*content=["'][^"']*\/detail\/([^"'?#]+)/i);
          if (ogMatch) detailPath = ogMatch[1];
        }
      }
    }

    if (!subjectId) {
      const idMatch = text.match(/\b\d{16,20}\b/);
      if (idMatch) subjectId = idMatch[0];
    }

    if (!subjectId) {
      throw new Error('Could not detect MovieBox Subject ID from link or text');
    }

    // Clean baseTitle from detailPath or hint
    let baseTitle = textTitleHint;
    if (!baseTitle && detailPath) {
      const cleanSlug = detailPath.replace(/-[a-zA-Z0-9]{8,15}$/, '').replace(/-/g, ' ');
      baseTitle = cleanSlug.replace(/\b\w/g, l => l.toUpperCase()).trim();
    }
    if (!baseTitle) baseTitle = `MovieBox Title (${subjectId.slice(-6)})`;

    // Try MovieBox getDetail
    const mbDetail = await movieboxService.getDetail(subjectId, detailPath, { forceRefresh: true }).catch(() => null);

    // Accurately detect if this item is a TV Series vs Movie
    let isSeries = hintType === 'series' || mbDetail?.type === 'series' || (mbDetail?.totalEpisodes && mbDetail.totalEpisodes > 1);
    let totalEpisodesFound = mbDetail?.totalEpisodes || 1;

    // Only probe episode 2 if mbDetail did not confirm series/movie type
    if (!isSeries && (!mbDetail || !mbDetail.seasons || mbDetail.seasons.length === 0)) {
      try {
        const ep2Probe = await movieboxService.resolveMedia(subjectId, detailPath, 1, 2).catch(() => null);
        if (ep2Probe && ep2Probe.streamUrl) {
          isSeries = true;
          totalEpisodesFound = Math.max(totalEpisodesFound, 2);
        }
      } catch (_) { }
    }

    const finalType = isSeries ? 'series' : (hintType || mbDetail?.type || 'movie');

    // Try Media Resolution
    const media = await movieboxService.resolveMedia(subjectId, detailPath, isSeries ? 1 : 0, isSeries ? 1 : 0).catch(() => null);

    // Search TMDB for official rich metadata (posters, overview, rating, year)
    let tmdbData = null;
    const tmdbType = finalType === 'series' ? 'tv' : 'movie';
    const cleanSearchTitle = baseTitle
      .replace(/\b(hindi|tamil|telugu|kannada|malayalam|bengali|bangla|english|dubbed|dub|cam|camrip|hdcam|hdts|hq|clean|webrip|season\s*\d+|s\d+|ep\s*\d+)\b/gi, '')
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    try {
      const q = cleanSearchTitle;
      if (q && q.length >= 2) {
        const tmdbSearch = await axios.get(`https://api.themoviedb.org/3/search/${tmdbType}`, {
          params: {
            api_key: '6e766190399843a3e1d85b68eaa3de69',
            query: q
          },
          timeout: 4500
        });
        const normT = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
        const qWords = new Set(normT(q).split(' ').filter(Boolean));
        const match = (tmdbSearch.data?.results || []).find(c => {
          const ct = normT(c?.name || c?.title || c?.original_name || c?.original_title || '');
          if (!ct || qWords.size === 0) return false;
          const cw = new Set(ct.split(' ').filter(Boolean));
          let hits = 0;
          for (const w of qWords) if (cw.has(w)) hits++;
          return (hits / Math.max(qWords.size, cw.size)) >= 0.7;
        });
        if (match) {
          const details = await axios.get(`https://api.themoviedb.org/3/${tmdbType}/${match.id}`, {
            params: {
              api_key: '6e766190399843a3e1d85b68eaa3de69',
              append_to_response: 'credits'
            },
            timeout: 4500
          });
          tmdbData = details.data;
        }
      }
    } catch (_) { }

    // Consolidate final extracted metadata (always prefer MovieBox's real title over TMDB!)
    let title = mbDetail?.title || tmdbData?.name || tmdbData?.title || baseTitle;
    const isHindi = Boolean(mbDetail?.isHindi) || /hindi/i.test(mbDetail?.title || '') || /hindi/i.test(detailPath) || /hindi/i.test(text);
    if (isHindi && !title.toLowerCase().includes('hindi')) {
      title = `${title} [Hindi]`;
    }

    const year = (tmdbData?.first_air_date || tmdbData?.release_date || '').split('-')[0] || mbDetail?.year || '2026';
    const rating = textRatingHint || (tmdbData?.vote_average ? tmdbData.vote_average.toFixed(1) : (mbDetail?.rating || '8.2'));
    const genre = (tmdbData?.genres || []).map(g => g.name).join(', ') || mbDetail?.genre || (isSeries ? 'Crime, Drama, Mystery' : 'Action, Drama');
    const description = tmdbData?.overview || mbDetail?.description || 'Watch now on FOBS TV in high definition with multi-audio and subtitles.';

    let poster = '';
    if (tmdbData?.poster_path) poster = `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}`;
    else if (mbDetail?.poster) poster = mbDetail.poster;

    // Fallback: Check existing catalog for poster with matching title keywords
    if (!poster) {
      try {
        const content = readContent();
        const allItems = [...(content.movies || []), ...(content.series || [])];
        const firstWord = (cleanSearchTitle || baseTitle).split(' ')[0].toLowerCase();
        if (firstWord && firstWord.length > 2) {
          const existing = allItems.find(it => it.poster && it.title && it.title.toLowerCase().includes(firstWord));
          if (existing) {
            poster = existing.poster;
          }
        }
      } catch (_) { }
    }

    let backdrop = '';
    if (tmdbData?.backdrop_path) backdrop = `https://image.tmdb.org/t/p/original${tmdbData.backdrop_path}`;
    else if (mbDetail?.backdrop || mbDetail?.cover) backdrop = mbDetail.backdrop || mbDetail.cover;
    else backdrop = poster;

    // Stream & Subtitle analysis (always report HIGHEST quality for left badge, even though fast-start stream uses lowest resolution)
    const hasStream = !!(media?.streamUrl);
    const resolution = resolveHighestQualityBadge(null, media, '1080p FHD');
    const qualities = Array.isArray(media?.qualities)
      ? [...new Set(media.qualities.map(q => parseInt(q.resolution, 10)).filter(Boolean))].sort((a, b) => b - a).map(n => `${n}p`)
      : [];
    let fileSizeStr = '';
    const sizeBytes = parseInt(media?.qualities?.[0]?.size, 10) || 0;
    if (sizeBytes > 0) {
      fileSizeStr = (sizeBytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }

    const captions = media?.captions || [];
    const hasBanglaSub = captions.some(c => c.lan === 'bn' || (c.language && c.language.includes('বাংলা')));
    const subtitleLanguages = captions.map(c => c.lanName || c.language || c.lan).filter(Boolean);

    // Industry / Category detection (Unified with autoDetectMedia)
    const origLang = (tmdbData?.original_language || '').toLowerCase().trim();
    const originCountries = Array.isArray(tmdbData?.origin_country) ? tmdbData.origin_country : [];
    const prodCountries = (tmdbData?.production_countries || []).map(p => p.name || p.iso_3166_1 || '');
    const primaryCountry = originCountries[0] || (prodCountries[0] || '');
    const isBanglaDubbed = /bangla|bengali/i.test(title) || /bangla|bengali/i.test(text);

    const industry = mbDetail?.industry && mbDetail.industry !== 'Hollywood'
      ? mbDetail.industry
      : this.detectIndustry({
        title,
        countryName: prodCountries.join(' '),
        genre: `${genre} ${description}`,
        isBangla: isBanglaDubbed,
        lang: origLang,
        originCountry: primaryCountry
      });

    const category = this.detectCategory(industry, finalType, isHindi, isBanglaDubbed);

    // Check if already in catalog
    const content = readContent();
    const all = [...(content.movies || []), ...(content.series || [])];
    const alreadyImported = all.some(m => String(m.subjectId) === String(subjectId) || m.id === `mb-m-${subjectId}` || m.id === `mb-s-${subjectId}`);

    let detectedSeasons = [];
    if (finalType === 'series') {
      const seasonMap = new Map();

      // 1. Primary: Seed from MovieBox native resource seasons if available
      if (Array.isArray(mbDetail?.seasons) && mbDetail.seasons.length > 0) {
        for (const mbs of mbDetail.seasons) {
          const sNum = parseInt(mbs.se, 10) || 1;
          let maxEp = parseInt(mbs.maxEp, 10) || 0;
          if (mbs.allEp) {
            const sc = mbs.allEp.split(',').filter(Boolean).length;
            if (sc > maxEp) maxEp = sc;
          }
          if (Array.isArray(mbs.resolutions)) {
            for (const r of mbs.resolutions) {
              if (r.epNum && r.epNum > maxEp) maxEp = r.epNum;
            }
          }
          if (maxEp < 1) maxEp = totalEpisodesFound || 10;
          seasonMap.set(sNum, {
            seasonNumber: sNum,
            title: `Season ${sNum}`,
            episodesCount: maxEp
          });
        }
      }

      if (seasonMap.size === 0) {
        const s1Count = totalEpisodesFound || 10;
        seasonMap.set(1, {
          seasonNumber: 1,
          title: 'Season 1',
          episodesCount: s1Count
        });
      }

      // Probe season 1..maxSeasonsAllowed ONLY for episode 1 if mbDetail didn't already list them
      const maxSeasonsAllowed = Math.min(tmdbData?.number_of_seasons || tmdbData?.seasons?.filter(s => s.season_number > 0)?.length || 5, 10);
      if (seasonMap.size <= 1 && maxSeasonsAllowed > 1) {
        for (let s = 2; s <= maxSeasonsAllowed; s++) {
          if (seasonMap.has(s)) continue;
          const tmdbSea = Array.isArray(tmdbData?.seasons) ? tmdbData.seasons.find(ts => ts.season_number === s && (ts.episode_count || 0) > 0) : null;
          if (tmdbSea) {
            seasonMap.set(s, {
              seasonNumber: s,
              title: tmdbSea.name || `Season ${s}`,
              episodesCount: tmdbSea.episode_count || 10
            });
          }
        }
      }

      // Merge TMDb seasons only if they have real episodes
      if (Array.isArray(tmdbData?.seasons) && tmdbData.seasons.length > 0) {
        const validTmdbSeasons = tmdbData.seasons.filter(s => s.season_number > 0 && (s.episode_count || 0) > 0);
        for (const ts of validTmdbSeasons) {
          const sNum = ts.season_number;
          const tmdbCount = ts.episode_count || 10;
          if (seasonMap.has(sNum)) {
            const existing = seasonMap.get(sNum);
            if (ts.name) existing.title = ts.name;
            existing.episodesCount = Math.max(existing.episodesCount, tmdbCount);
          } else if (sNum <= (seasonMap.size + 1)) {
            // Also include if adjacent released season
            seasonMap.set(sNum, {
              seasonNumber: sNum,
              title: ts.name || `Season ${sNum}`,
              episodesCount: tmdbCount
            });
          }
        }
      }

      // Generate episodes for each season
      const sortedNums = Array.from(seasonMap.keys()).sort((a, b) => a - b);
      detectedSeasons = sortedNums.map(sNum => {
        const sData = seasonMap.get(sNum);
        const count = Math.max(sData.episodesCount || 10, 1);
        const eps = [];
        for (let ep = 1; ep <= count; ep++) {
          const epUrl = `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=${sNum}&ep=${ep}`;
          eps.push({
            id: `mb-s-${subjectId}_s${sNum}_e${ep}`,
            number: String(ep).padStart(2, '0'),
            episode: ep,
            season: sNum,
            title: `Episode ${ep}`,
            streamUrl: epUrl,
            servers: [
              {
                name: `Server 1 (${isHindi ? 'Hindi Dub' : 'HD'} - Auto-Renewing 1080p)`,
                url: epUrl,
                quality: '1080p',
                audio: isHindi ? 'Hindi dub' : 'Original Audio',
                isDirect: true
              },
              {
                name: 'Server 2 (Auto Failover)',
                url: `${epUrl}&q=720`,
                quality: '720p',
                audio: isHindi ? 'Hindi dub' : 'Original Audio',
                isDirect: true
              }
            ]
          });
        }
        return {
          seasonNumber: sNum,
          season: sNum,
          title: sData.title || `Season ${sNum}`,
          name: sData.title || `Season ${sNum}`,
          year: String(year),
          episodesCount: eps.length,
          episodes: eps
        };
      });
    }

    const totalEpsAcrossSeasons = detectedSeasons.length > 0
      ? detectedSeasons.reduce((acc, s) => acc + s.episodesCount, 0)
      : (isSeries ? (totalEpisodesFound || 10) : 1);

    const durationDisplay = finalType === 'series'
      ? (detectedSeasons.length > 1
        ? `${detectedSeasons.length} Seasons (${totalEpsAcrossSeasons} Episodes)`
        : `${totalEpsAcrossSeasons} Episodes`)
      : (tmdbData?.runtime ? `${Math.floor(tmdbData.runtime / 60)}h ${tmdbData.runtime % 60}m` : '2h 15m');

    return {
      success: true,
      item: {
        subjectId,
        detailPath: detailPath || mbDetail?.detailPath || '',
        title,
        originalTitle: tmdbData?.original_title || tmdbData?.original_name || title,
        year,
        rating,
        type: finalType,
        industry,
        category,
        genre,
        poster,
        backdrop,
        cover: backdrop || poster,
        description,
        duration: durationDisplay,
        hasStream,
        streamUrl: isSeries
          ? `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=1&ep=1`
          : `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=0&ep=0`,
        directStreamUrl: media?.streamUrl || '',
        resolution,
        qualities,
        fileSize: fileSizeStr,
        hasBanglaSub,
        subtitlesCount: captions.length,
        subtitleLanguages: subtitleLanguages.slice(0, 8),
        captions: captions.map((c, i) => ({
          id: `mb_sub_${c.lan || i}_${i}`,
          label: c.lanName || c.language || 'Subtitle',
          language: c.lanName || c.language || 'Subtitle',
          srclang: c.lan || 'en',
          src: c.url,
          url: c.url,
          format: 'srt'
        })),
        alreadyImported,
        isHindi,
        episodesCount: totalEpsAcrossSeasons,
        totalEpisodes: totalEpsAcrossSeasons,
        seasonsCount: detectedSeasons.length || 1,
        seasons: detectedSeasons
      }
    };
  }

  // ==========================================
  // HDHUB4U TV (hdplay4u.tv) LIVE FEED, EXTRACTOR & 1-CLICK IMPORTER
  // ==========================================
  buildCatalogLookupSet() {
    const content = readContent();
    const all = [...(content.movies || []), ...(content.series || [])];
    const idSet = new Set();
    const cleanHindiSet = new Set();
    const cleanOrigSet = new Set();

    for (const m of all) {
      if (m.id) idSet.add(String(m.id).toLowerCase());
      if (m.imdbId) {
        const im = String(m.imdbId).toLowerCase();
        idSet.add(im);
        idSet.add(`hdhub-m-${im}`);
        idSet.add(`hdhub-s-${im}`);
      }
      const norm = this.normTitle(m.cleanTitle || m.originalTitle || m.title || '');
      if (norm) {
        const isH = Boolean(m.isHindi || /hindi/i.test(m.title || '') || /hindi/i.test(m.dubLanguage || '') || /hindi/i.test(m.category || ''));
        if (isH) cleanHindiSet.add(`${m.type || 'movie'}:${norm}`);
        else cleanOrigSet.add(`${m.type || 'movie'}:${norm}`);
      }
    }
    return { idSet, cleanHindiSet, cleanOrigSet };
  }

  decorateHdhub4uItem(item, lookup) {
    if (!item) return null;
    const type = item.type === 'series' ? 'series' : 'movie';
    const isBolly = item.industry === 'Bollywood';
    const isHindi = Boolean(item.isHindi);
    const isHindiDubbed = isHindi && !isBolly;
    const industry = item.industry || 'Hollywood';
    const category = item.category || this.detectCategory(industry, type, isHindi, false);
    const imdbLower = String(item.imdbId || '').toLowerCase();
    const norm = this.normTitle(item.cleanTitle || item.title || '');

    const alreadyImported = Boolean(
      (item.id && lookup.idSet.has(String(item.id).toLowerCase())) ||
      (imdbLower && (lookup.idSet.has(imdbLower) || lookup.idSet.has(`hdhub-${type === 'series' ? 's' : 'm'}-${imdbLower}`))) ||
      (norm && (isHindi ? lookup.cleanHindiSet.has(`${type}:${norm}`) : lookup.cleanOrigSet.has(`${type}:${norm}`)))
    );

    const displayTitle = item.displayTitle || ((isHindiDubbed && !/\[hindi\]/i.test(item.title || ''))
      ? `${item.title} [Hindi]`
      : item.title);

    return {
      ...item,
      title: displayTitle,
      cleanTitle: item.cleanTitle || item.title,
      industry,
      category,
      isHindi,
      alreadyImported
    };
  }

  async getHdhub4uFeed(options = {}) {
    const rawItems = await hdhub4uService.getLatestFeed({
      filter: options.filter || 'latest',
      pages: options.pages || 3,
      force: options.force === true || options.force === 'true'
    });
    const lookup = this.buildCatalogLookupSet();
    const items = rawItems.map(it => this.decorateHdhub4uItem(it, lookup)).filter(Boolean);
    return {
      success: true,
      total: items.length,
      counts: {
        all: items.length,
        hindi: items.filter(i => i.hasHindi || i.isHindi).length,
        original: items.filter(i => !i.hasHindi && !i.isHindi).length
      },
      items
    };
  }

  async searchHdhub4u(query, page = 1) {
    const rawItems = await hdhub4uService.searchTitles(query, page);
    const lookup = this.buildCatalogLookupSet();
    const items = rawItems.map(it => this.decorateHdhub4uItem(it, lookup)).filter(Boolean);
    return { success: true, total: items.length, items };
  }

  async extractHdhub4uLink(input) {
    const extracted = await hdhub4uService.extractLinkOrId(input);
    const lookup = this.buildCatalogLookupSet();
    const decorated = this.decorateHdhub4uItem(extracted, lookup);
    return { success: true, item: decorated };
  }

  async importHdhub4uItem(payload = {}) {
    if (!payload || (!payload.imdbId && !payload.sourceUrl && !payload.title)) {
      throw new Error('Valid HDHub4u TV item or IMDb ID is required');
    }

    // If importing a series from feed (without resolved seasons/episodes) or missing streamUrl, extract full metadata & episodes first
    let item = { ...payload };
    const isSeries = item.type === 'series' || String(item.watchPath || '').startsWith('/series/');
    const needsFullExtract = (isSeries && (!Array.isArray(item.seasons) || item.seasons.length === 0)) || (!isSeries && !item.streamUrl);

    if (needsFullExtract) {
      const targetRef = item.sourceUrl || item.watchPath || item.imdbId;
      const fullExtracted = await hdhub4uService.extractLinkOrId(targetRef);
      item = {
        ...fullExtracted,
        ...item,
        seasons: Array.isArray(fullExtracted.seasons) && fullExtracted.seasons.length > 0 ? fullExtracted.seasons : item.seasons,
        seasonsCount: fullExtracted.seasonsCount || item.seasonsCount,
        episodesCount: fullExtracted.episodesCount || item.episodesCount,
        streamUrl: fullExtracted.streamUrl || item.streamUrl,
        description: item.description || fullExtracted.description || ''
      };
    }

    const imdbId = String(item.imdbId || item.subjectId || '').toLowerCase();
    const industry = item.industry || 'Hollywood';
    const isHindi = item.isHindi !== undefined ? !!item.isHindi : Boolean(item.hasHindi);
    const isBangla = !!item.addToBanglaSubtitle || !!item.hasBangla;
    const finalType = isSeries ? 'series' : 'movie';
    const category = item.category || this.detectCategory(industry, finalType, isHindi, false);
    const cleanTitle = (item.cleanTitle || item.originalTitle || item.title || 'Untitled').replace(/\s*\[hindi\]/gi, '').trim();
    const finalTitle = (isHindi && industry !== 'Bollywood' && !/\[hindi\]/i.test(item.title || ''))
      ? `${cleanTitle} [Hindi]`
      : (item.title || cleanTitle);
    const audioLangLabel = isHindi ? 'Hindi Dubbed' : 'Original Audio';
    const langParam = isHindi ? 'hi' : 'orig';

    if (finalType === 'series') {
      const seasons = (Array.isArray(item.seasons) && item.seasons.length > 0 ? item.seasons : [{ seasonNumber: 1, title: 'Season 1', episodes: [{ episode: 1, title: 'Episode 1' }] }]).map(s => {
        const seNum = s.seasonNumber || s.season || 1;
        const eps = (Array.isArray(s.episodes) ? s.episodes : []).map(ep => {
          const epNum = ep.episodeNumber || ep.episode || 1;
          const primaryStream = `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&se=${seNum}&ep=${epNum}&lang=${langParam}`;
          const epServers = [
            {
              name: `Server 1 (HDHub4u 1080p ${isHindi ? 'Hindi' : 'HD'})`,
              url: primaryStream,
              quality: '1080p',
              audio: audioLangLabel,
              isDirect: true
            }
          ];
          if (item.isMultiAudio && isHindi) {
            epServers.push({
              name: 'Server 2 (Original Audio 1080p)',
              url: `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&se=${seNum}&ep=${epNum}&lang=orig`,
              quality: '1080p',
              audio: 'Original Audio',
              isDirect: true
            });
          }
          return {
            ...ep,
            id: ep.id || `hdhub-s-${imdbId}_s${seNum}_e${epNum}`,
            episode: epNum,
            episodeNumber: epNum,
            number: String(epNum).padStart(2, '0'),
            season: seNum,
            seasonNumber: seNum,
            title: ep.title || `Episode ${epNum}`,
            still: ep.still || ep.thumbnail || item.backdrop || item.poster || '',
            thumbnail: ep.thumbnail || ep.still || item.backdrop || item.poster || '',
            streamUrl: primaryStream,
            servers: epServers
          };
        });
        return {
          season: seNum,
          seasonNumber: seNum,
          title: s.title || `Season ${seNum}`,
          episodesCount: eps.length,
          episodes: eps
        };
      });

      const firstEps = seasons[0]?.episodes || [];
      const seriesObj = {
        id: `hdhub-s-${imdbId}`,
        imdbId,
        tmdbId: item.tmdbId || null,
        subjectId: imdbId,
        source: 'hdhub4u',
        sourceUrl: item.sourceUrl || `https://hdplay4u.tv/series/${imdbId}`,
        title: finalTitle,
        cleanTitle,
        originalTitle: cleanTitle,
        year: String(item.year || '2026'),
        rating: String(item.rating || '8.5'),
        imdbRating: String(item.rating || '8.5'),
        poster: item.poster || '',
        backdrop: item.backdrop || item.cover || item.poster || '',
        cover: item.cover || item.backdrop || item.poster || '',
        genre: item.genre || 'Drama, Action',
        industry,
        category,
        language: isHindi ? 'Hindi' : 'Original',
        dubLanguage: audioLangLabel,
        isHindi,
        hasBanglaSub: isBangla,
        audioTracks: (Array.isArray(item.audioTracks) && item.audioTracks.length > 0)
          ? item.audioTracks
          : (Array.isArray(item.langLabels) && item.langLabels.length > 0
            ? item.langLabels
            : (item.isMultiAudio ? ['Hindi Dubbed', 'Original Audio'] : [audioLangLabel])),
        qualities: Array.isArray(item.qualities) && item.qualities.length > 0 ? item.qualities : ['360p', '720p', '1080p'],
        qualityDetails: Array.isArray(item.qualityDetails) ? item.qualityDetails : [],
        selectedAudio: audioLangLabel,
        badgeLeft: resolveHighestQualityBadge(item, null, '1080p FHD'),
        badgeRight: isBangla ? 'Bangla Sub' : (isHindi ? 'Hindi Dub' : 'Original'),
        description: item.description || item.overview || '',
        seasonsCount: seasons.length,
        episodesCount: seasons.reduce((sum, x) => sum + x.episodes.length, 0),
        seasons,
        episodes: firstEps,
        streamUrl: firstEps[0]?.streamUrl || `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&se=1&ep=1&lang=${langParam}`,
        isCustom: true,
        isFeatured: !!item.isFeatured,
        type: 'series'
      };

      const saveResult = this.saveSeries(seriesObj);
      if (item.addToBanglaSubtitle) this.addItemToSpecialSection('banglaSubtitle', seriesObj.id, 'series');
      if (item.addToFobsSpecial) this.addItemToSpecialSection('fobsSpecial', seriesObj.id, 'series');
      return { success: true, item: seriesObj, saveResult };
    }

    const primaryMovieUrl = `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&lang=${langParam}`;
    const movieServers = [
      {
        name: `Server 1 (HDHub4u 1080p ${isHindi ? 'Hindi' : 'HD'})`,
        url: primaryMovieUrl,
        quality: '1080p',
        audio: audioLangLabel,
        isDirect: true
      }
    ];
    if (item.isMultiAudio && isHindi) {
      movieServers.push({
        name: 'Server 2 (Original Audio 1080p)',
        url: `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&lang=orig`,
        quality: '1080p',
        audio: 'Original Audio',
        isDirect: true
      });
    }

    const movieObj = {
      id: `hdhub-m-${imdbId}`,
      imdbId,
      tmdbId: item.tmdbId || null,
      subjectId: imdbId,
      source: 'hdhub4u',
      sourceUrl: item.sourceUrl || `https://hdplay4u.tv/watch/${imdbId}`,
      title: finalTitle,
      cleanTitle,
      originalTitle: cleanTitle,
      year: String(item.year || '2026'),
      rating: String(item.rating || '8.4'),
      imdbRating: String(item.rating || '8.4'),
      poster: item.poster || '',
      backdrop: item.backdrop || item.cover || item.poster || '',
      cover: item.cover || item.backdrop || item.poster || '',
      genre: item.genre || 'Action, Drama',
      duration: item.duration || '2h 10m',
      industry,
      category,
      language: isHindi ? 'Hindi' : 'Original',
      dubLanguage: audioLangLabel,
      isHindi,
      hasBanglaSub: isBangla,
      audioTracks: (Array.isArray(item.audioTracks) && item.audioTracks.length > 0)
        ? item.audioTracks
        : (Array.isArray(item.langLabels) && item.langLabels.length > 0
          ? item.langLabels
          : (item.isMultiAudio ? ['Hindi Dubbed', 'Original Audio'] : [audioLangLabel])),
      qualities: Array.isArray(item.qualities) && item.qualities.length > 0 ? item.qualities : ['360p', '720p', '1080p'],
      qualityDetails: Array.isArray(item.qualityDetails) ? item.qualityDetails : [],
      selectedAudio: audioLangLabel,
      streamUrl: primaryMovieUrl,
      directStreamUrl: primaryMovieUrl,
      releaseDate: item.releaseDate || `${item.year || '2026'}-01-01`,
      badgeLeft: resolveHighestQualityBadge(item, null, '1080p FHD'),
      badgeRight: isBangla ? 'Bangla Sub' : (isHindi ? 'Hindi Dub' : 'Original'),
      views: 1500,
      servers: movieServers,
      description: item.description || item.overview || '',
      isCustom: true,
      isFeatured: !!item.isFeatured,
      type: 'movie'
    };

    const saveResult = this.saveMovie(movieObj);
    if (item.addToBanglaSubtitle) this.addItemToSpecialSection('banglaSubtitle', movieObj.id, 'movie');
    if (item.addToFobsSpecial) this.addItemToSpecialSection('fobsSpecial', movieObj.id, 'movie');
    return { success: true, item: movieObj, saveResult };
  }

  resolveHighestQualityBadge(item = {}, media = null, fallback = '1080p FHD') {
    return resolveHighestQualityBadge(item, media, fallback);
  }

  // ===========================================================================
  // RTALLY.SITE LATEST FEED, LINK EXTRACTOR & 1-CLICK IMPORTER
  // ===========================================================================
  _inferRtallyMeta(item = {}) {
    const title = String(item.title || '');
    const genre = String(item.genre || '');
    const langJoined = Array.isArray(item.languages) ? item.languages.join(' ') : String(item.audioSummary || '');
    const low = `${title} ${genre} ${langJoined}`.toLowerCase();

    const isBangla = Boolean(item.isBangla || /bangla|bengali/i.test(low));
    const isHindi = Boolean(item.isHindi || /hindi|dual-aud|dual audio/i.test(low));

    let industry = item.industry || 'Hollywood';
    if (/bengali|kolkata|dhaka|bangla/i.test(low) && !/bangla dubbed|dubbed/i.test(low)) industry = 'Bangla';
    else if (/bollywood|hindi movie/i.test(low) && !/dubbed/i.test(low)) industry = 'Bollywood';
    else if (/tamil|telugu|malayalam|kannada|south/i.test(low)) industry = 'South Indian';
    else if (/korean|k-drama|kdrama/i.test(low)) industry = 'Korean';
    else if (/japanese|anime|crunchyroll/i.test(low)) industry = 'Anime';
    else if (/chinese|cdrama|c-drama/i.test(low)) industry = 'Chinese';
    else if (/turkish|dizi/i.test(low)) industry = 'Turkish';

    let category = item.category || '';
    if (!category) {
      if (industry === 'Anime') category = 'Anime';
      else if (isBangla) category = 'Bangla Dubbed';
      else if (isHindi) category = 'Hindi Dubbed';
      else category = item.isSeries ? 'Web Series' : 'Movies';
    }
    return { industry, category, isBangla, isHindi };
  }

  _markRtallyImportedFlags(items = []) {
    const content = this.readContent();
    const allSaved = [...(content.movies || []), ...(content.series || [])];
    const idSet = new Set();
    const slugSet = new Set();
    const imdbSet = new Set();
    const titleSet = new Set();
    const norm = (val) => (typeof this.normTitle === 'function' ? this.normTitle(val) : String(val || '').toLowerCase().replace(/[^a-z0-9]+/g, ''));
    allSaved.forEach(x => {
      if (!x) return;
      if (x.id) idSet.add(String(x.id).toLowerCase());
      if (x.rtallySlug) slugSet.add(String(x.rtallySlug).toLowerCase());
      if (x.imdbId) imdbSet.add(String(x.imdbId).toLowerCase());
      if (x.title) titleSet.add(norm(x.title));
    });

    return items.map(it => {
      const slug = String(it.slug || '').toLowerCase();
      const normKey = norm(it.title || '');
      const meta = this._inferRtallyMeta(it);
      const alreadyImported = Boolean(
        idSet.has(String(it.id || '').toLowerCase()) ||
        (slug && slugSet.has(slug)) ||
        (it.imdbId && imdbSet.has(String(it.imdbId).toLowerCase())) ||
        (normKey && titleSet.has(normKey))
      );
      return { ...it, ...meta, alreadyImported };
    });
  }

  async getRtallyFeed(opts = {}) {
    const res = await rtallyService.fetchRtallyFeed(opts);
    return {
      ...res,
      items: this._markRtallyImportedFlags(res.items || [])
    };
  }

  async searchRtally(query = '') {
    const q = String(query || '').trim();
    if (/rtally\.site\/post\/|\/post\/[a-z0-9-]+/i.test(q)) {
      const doc = await rtallyService.getRtallyPostBySlug(q, false);
      return { success: true, items: this._markRtallyImportedFlags([doc]) };
    }
    const res = await rtallyService.searchRtally(q);
    return {
      ...res,
      items: this._markRtallyImportedFlags(res.items || [])
    };
  }

  async extractRtallyLink(input) {
    const doc = await rtallyService.getRtallyPostBySlug(input, true);
    const items = this._markRtallyImportedFlags([doc]);
    return { success: true, item: items[0] };
  }

  async importRtallyItem(rawItem = {}) {
    let item = rawItem;
    if (!item || (!item.movieSources && !item.episodes && (item.slug || item.sourceUrl))) {
      item = await rtallyService.getRtallyPostBySlug(item.slug || item.sourceUrl, true);
    }
    if (!item || !item.slug) throw new Error('Valid Rtally item or slug is required');

    const slug = String(item.slug).trim();
    const marked = this._markKdramasmazaImportedFlags([item])[0];
    if (marked && marked.alreadyImported && !rawItem.forceImport && marked.alreadyAddedIn && marked.alreadyAddedIn !== 'KDramasMaza') {
      return {
        success: false,
        alreadyAdded: true,
        error: `"${item.title}" ইতিমধ্যেই ক্যাটালগে (${marked.alreadyAddedIn}) অ্যাড করা আছে!`
      };
    }
    const { industry, category, isBangla, isHindi } = this._inferRtallyMeta(item);
    const audioLangLabel = isBangla ? 'Bangla Dubbed' : (isHindi ? 'Hindi Dubbed' : (item.audioSummary || 'Original Audio'));

    const resNums = (Array.isArray(item.resolutions) && item.resolutions.length > 0)
      ? [...item.resolutions].map(n => parseInt(n, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b)
      : [480, 720, 1080];
    const lowestRes = resNums[0] || 480;
    const highestRes = resNums[resNums.length - 1] || 1080;
    const highBadge = highestRes >= 2160 ? '4K UHD' : (highestRes >= 1080 ? '1080p FHD' : `${highestRes}p HD`);
    const qualLabels = resNums.map(r => (r >= 2160 ? '2160p' : `${r}p`));

    const proxyImg = (u) => (u && /kdramasmaza\.net/i.test(u) && !u.includes('/api/kdramasmaza/image'))
      ? `https://fobstv.mediascopeit.tech/api/kdramasmaza/image?url=${encodeURIComponent(u)}`
      : (u && u.startsWith('/api/kdramasmaza/image') ? `https://fobstv.mediascopeit.tech${u}` : (u || ''));
    const safePoster = proxyImg(item.poster || '');
    const safeBackdrop = proxyImg(item.backdrop || item.poster || '');

    if (item.isSeries) {
      const srcEps = Array.isArray(item.episodes) && item.episodes.length > 0 ? item.episodes : [{ episodeNumber: 1 }];
      const seNum = parseInt(item.seasonNumber, 10) || 1;
      const eps = srcEps.map((ep, idx) => {
        const epNum = parseInt(ep.episodeNumber, 10) || (idx + 1);
        const epResList = ep.sources ? Object.keys(ep.sources).map(k => parseInt(k, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b) : resNums;
        const epLow = epResList[0] || lowestRes;
        const primaryUrl = `/api/rtally/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${epLow}`;
        const epQualityDetails = epResList.map(r => ({
          label: r >= 2160 ? '2160p' : `${r}p`,
          resolution: r,
          url: `/api/rtally/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`,
          downloadUrl: `/api/rtally/download/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`
        }));
        const epServers = epResList.map((r, sIdx) => ({
          name: `Server ${sIdx + 1} (${r >= 2160 ? '4K' : r + 'p'} ${isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'HD')})`,
          url: `/api/rtally/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`,
          quality: r >= 2160 ? '2160p' : `${r}p`,
          audio: audioLangLabel,
          isDirect: true
        }));
        return {
          id: `rtally-s-${slug}_s${seNum}_e${epNum}`,
          episode: epNum,
          episodeNumber: epNum,
          number: String(epNum).padStart(2, '0'),
          season: seNum,
          seasonNumber: seNum,
          title: `Episode ${epNum}`,
          still: safeBackdrop,
          thumbnail: safeBackdrop,
          streamUrl: primaryUrl,
          downloadUrl: `/api/rtally/download/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${epLow}`,
          qualities: epResList.map(r => (r >= 2160 ? '2160p' : `${r}p`)),
          qualityDetails: epQualityDetails,
          servers: epServers
        };
      });

      const seasonObj = {
        season: seNum,
        seasonNumber: seNum,
        title: `Season ${seNum}`,
        episodesCount: eps.length,
        episodes: eps
      };

      const seriesObj = {
        id: `rtally-s-${slug}`,
        rtallySlug: slug,
        imdbId: item.imdbId || '',
        source: 'rtally',
        sourceUrl: item.sourceUrl || `https://rtally.site/post/${slug}`,
        title: item.title,
        cleanTitle: item.title,
        originalTitle: item.title,
        year: String(item.year || '2026'),
        rating: String(item.rating || '8.5'),
        imdbRating: String(item.rating || '8.5'),
        poster: safePoster,
        backdrop: safeBackdrop,
        cover: safeBackdrop,
        genre: item.genre || 'Drama, Action',
        industry,
        category,
        language: isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'Original'),
        dubLanguage: audioLangLabel,
        isHindi,
        hasBanglaSub: isBangla,
        audioTracks: [audioLangLabel],
        selectedAudio: audioLangLabel,
        qualities: qualLabels,
        qualityDetails: eps[0]?.qualityDetails || [],
        badgeLeft: highBadge,
        badgeRight: isBangla ? 'Bangla Dub' : (isHindi ? 'Hindi Dub' : 'Original'),
        description: item.description || '',
        seasonsCount: 1,
        episodesCount: eps.length,
        seasons: [seasonObj],
        episodes: eps,
        streamUrl: eps[0]?.streamUrl || `/api/rtally/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=1&q=${lowestRes}`,
        isCustom: true,
        isFeatured: !!item.isFeatured,
        type: 'series'
      };

      const saveResult = this.saveSeries(seriesObj);
      return { success: true, item: seriesObj, saveResult };
    }

    const movieQualityDetails = resNums.map(r => ({
      label: r >= 2160 ? '2160p' : `${r}p`,
      resolution: r,
      url: `/api/rtally/stream/${encodeURIComponent(slug)}?q=${r}`,
      downloadUrl: `/api/rtally/download/${encodeURIComponent(slug)}?q=${r}`
    }));
    const movieServers = resNums.map((r, idx) => ({
      name: `Server ${idx + 1} (${r >= 2160 ? '4K UHD' : r + 'p'} ${isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'HD')})`,
      url: `/api/rtally/stream/${encodeURIComponent(slug)}?q=${r}`,
      quality: r >= 2160 ? '2160p' : `${r}p`,
      audio: audioLangLabel,
      isDirect: true
    }));
    const primaryMovieUrl = `/api/rtally/stream/${encodeURIComponent(slug)}?q=${lowestRes}`;

    const movieObj = {
      id: `rtally-m-${slug}`,
      rtallySlug: slug,
      imdbId: item.imdbId || '',
      source: 'rtally',
      sourceUrl: item.sourceUrl || `https://rtally.site/post/${slug}`,
      title: item.title,
      cleanTitle: item.title,
      originalTitle: item.title,
      year: String(item.year || '2026'),
      rating: String(item.rating || '8.4'),
      imdbRating: String(item.rating || '8.4'),
      poster: safePoster,
      backdrop: safeBackdrop,
      cover: safeBackdrop,
      genre: item.genre || 'Action, Drama',
      duration: item.duration || '2h 10m',
      industry,
      category,
      language: isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'Original'),
      dubLanguage: audioLangLabel,
      isHindi,
      hasBanglaSub: isBangla,
      audioTracks: [audioLangLabel],
      selectedAudio: audioLangLabel,
      qualities: qualLabels,
      qualityDetails: movieQualityDetails,
      streamUrl: primaryMovieUrl,
      directStreamUrl: primaryMovieUrl,
      downloadUrl: `/api/rtally/download/${encodeURIComponent(slug)}?q=${lowestRes}`,
      releaseDate: `${item.year || '2026'}-01-01`,
      badgeLeft: highBadge,
      badgeRight: isBangla ? 'Bangla Dub' : (isHindi ? 'Hindi Dub' : 'Original'),
      views: 1500,
      servers: movieServers,
      description: item.description || '',
      isCustom: true,
      isFeatured: !!item.isFeatured,
      type: 'movie'
    };

    const saveResult = this.saveMovie(movieObj);
    return { success: true, item: movieObj, saveResult };
  }

  // ============================================================
  // KDRAMASMAZA.NET LATEST FEED, LINK EXTRACTOR & 1-CLICK IMPORTER
  // ============================================================
  _markKdramasmazaImportedFlags(items = []) {
    const content = this.readContent();
    const curMovies = content.movies || [];
    const curSeries = content.series || [];
    const slugSet = new Set();
    const idSet = new Set();
    const titleLangMap = new Map();
    const normTitle = (t = '') => String(t || '')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\([^\)]*\)/g, ' ')
      .replace(/\b(?:season|part|vol|s)\s*0?\d+\b/gi, ' ')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/^(?:the|a|an)\s+/i, '');
    const getLangKey = (x) => {
      const t = String(x.title || '').toLowerCase();
      if (x.isUrdu || /\[urdu\]|\(urdu\)/i.test(t)) return 'urdu';
      if (x.isHindi || /\[hindi\]|\(hindi\)/i.test(t)) return 'hindi';
      if (x.isBangla || /\[bangla|bengali\]/i.test(t)) return 'bangla';
      return 'orig';
    };

    for (const x of [...curMovies, ...curSeries]) {
      if (!x) continue;
      if (x.kdmSlug) slugSet.add(String(x.kdmSlug).toLowerCase());
      if (x.id) idSet.add(String(x.id).toLowerCase());
      const nt = normTitle(x.title);
      const isSer = x.type === 'series' || (Array.isArray(x.seasons) && x.seasons.length > 0) || /^mb-s-|^rtally-s-|^kdm-s-|^turkish-s-/i.test(String(x.id || ''));
      if (nt) titleLangMap.set(`${isSer ? 's' : 'm'}|${nt}|${getLangKey(x)}`, x);
    }
    const proxyImg = (u) => (u && /kdramasmaza\.net/i.test(u) && !u.includes('/api/kdramasmaza/image'))
      ? `https://fobstv.mediascopeit.tech/api/kdramasmaza/image?url=${encodeURIComponent(u)}`
      : (u && u.startsWith('/api/kdramasmaza/image') ? `https://fobstv.mediascopeit.tech${u}` : (u || ''));
    return (items || []).map(it => {
      const sl = String(it.slug || '').toLowerCase();
      const bySlug = slugSet.has(sl) || idSet.has(`kdm-s-${sl}`) || idSet.has(`kdm-m-${sl}`);
      const nt = normTitle(it.title);
      const lk = it.isUrdu ? 'urdu' : (it.isHindi ? 'hindi' : (it.isBangla ? 'bangla' : 'orig'));
      const tk = it.isSeries ? 's' : 'm';
      const isDualUrduHindi = /urdu\s*hindi|hindi\s*urdu/i.test(String(it.rawTitle || ''));
      const matchedExisting = nt
        ? (titleLangMap.get(`${tk}|${nt}|${lk}`) || (isDualUrduHindi ? (titleLangMap.get(`${tk}|${nt}|urdu`) || titleLangMap.get(`${tk}|${nt}|hindi`)) : null))
        : null;
      const alreadyImported = bySlug || !!matchedExisting;
      return {
        ...it,
        poster: proxyImg(it.poster || ''),
        backdrop: proxyImg(it.backdrop || it.poster || ''),
        alreadyImported,
        alreadyAddedIn: bySlug ? 'KDramasMaza' : (matchedExisting ? (matchedExisting.source || 'Catalog') : '')
      };
    });
  }

  async getKdramasmazaFeed(opts = {}) {
    const res = await kdramasmazaService.fetchFeed(opts);
    return {
      success: true,
      items: this._markKdramasmazaImportedFlags(res.items || [])
    };
  }

  async searchKdramasmaza(query = '') {
    const res = await kdramasmazaService.search(query);
    return {
      success: true,
      items: this._markKdramasmazaImportedFlags(res.items || [])
    };
  }

  async importKdramasmazaItem(rawItem = {}) {
    let item = rawItem;
    if (!item || (!item.episodes && !item.movieSources && (item.slug || item.sourceUrl))) {
      item = await kdramasmazaService.getPostBySlug(item.slug || item.sourceUrl, true);
    }
    if (!item || !item.slug) throw new Error('Valid KDramasMaza item or slug is required');

    const slug = String(item.slug).trim();
    const marked = this._markKdramasmazaImportedFlags([item])[0];
    if (marked && marked.alreadyImported && !rawItem.forceImport && marked.alreadyAddedIn && marked.alreadyAddedIn !== 'KDramasMaza') {
      return {
        success: false,
        alreadyAdded: true,
        error: `"${item.title}" ইতিমধ্যেই ক্যাটালগে (${marked.alreadyAddedIn}) অ্যাড করা আছে!`
      };
    }
    const isHindi = !!item.isHindi;
    const isUrdu = !!item.isUrdu;
    const isBangla = !!item.isBangla;
    const audioLangLabel = isBangla ? 'Bangla Dubbed' : (isUrdu ? 'Urdu Dubbed' : (isHindi ? 'Hindi Dubbed' : 'Original Audio'));
    const resNums = (Array.isArray(item.resolutions) && item.resolutions.length > 0)
      ? [...item.resolutions].map(n => parseInt(n, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b)
      : [720];
    const lowestRes = resNums[0] || 720;
    const highestRes = resNums[resNums.length - 1] || 720;
    const highBadge = highestRes >= 1080 ? '1080p FHD' : `${highestRes}p HD`;
    const qualLabels = resNums.map(r => (r >= 2160 ? '2160p' : `${r}p`));

    const proxyImg = (u) => (u && /kdramasmaza\.net/i.test(u) && !u.includes('/api/kdramasmaza/image'))
      ? `https://fobstv.mediascopeit.tech/api/kdramasmaza/image?url=${encodeURIComponent(u)}`
      : (u && u.startsWith('/api/kdramasmaza/image') ? `https://fobstv.mediascopeit.tech${u}` : (u || ''));
    const safePoster = proxyImg(item.poster || '');
    const safeBackdrop = proxyImg(item.backdrop || item.poster || '');

    if (item.isSeries) {
      const srcEps = Array.isArray(item.episodes) && item.episodes.length > 0 ? item.episodes : [{ episodeNumber: 1 }];
      const seNum = parseInt(item.seasonNumber, 10) || 1;
      const eps = srcEps.map((ep, idx) => {
        const epNum = parseInt(ep.episodeNumber, 10) || (idx + 1);
        const epResList = ep.sources ? Object.keys(ep.sources).map(k => parseInt(k, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b) : resNums;
        const epLow = epResList[0] || lowestRes;
        const primaryUrl = `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${epLow}`;
        const epQualityDetails = epResList.map(r => ({
          label: r >= 2160 ? '2160p' : `${r}p`,
          resolution: r,
          url: `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`,
          downloadUrl: `/api/kdramasmaza/download/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`
        }));
        const epServers = epResList.map((r, sIdx) => ({
          name: `Server ${sIdx + 1} (${r}p ${isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'HD')})`,
          url: `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${r}`,
          quality: `${r}p`,
          audio: audioLangLabel,
          isDirect: true
        }));
        return {
          id: `kdm-s-${slug}_s${seNum}_e${epNum}`,
          episode: epNum,
          episodeNumber: epNum,
          number: String(epNum).padStart(2, '0'),
          season: seNum,
          seasonNumber: seNum,
          title: `Episode ${epNum}`,
          still: safeBackdrop,
          thumbnail: safeBackdrop,
          streamUrl: primaryUrl,
          downloadUrl: `/api/kdramasmaza/download/${encodeURIComponent(slug)}?se=${seNum}&ep=${epNum}&q=${epLow}`,
          qualities: epResList.map(r => `${r}p`),
          qualityDetails: epQualityDetails,
          captions: Array.isArray(item.captions) ? item.captions : [],
          servers: epServers
        };
      });

      const seasonObj = {
        season: seNum,
        seasonNumber: seNum,
        title: `Season ${seNum}`,
        episodesCount: eps.length,
        episodes: eps
      };

      const seriesObj = {
        id: `kdm-s-${slug}`,
        kdmSlug: slug,
        source: 'kdramasmaza',
        sourceUrl: item.sourceUrl || `https://kdramasmaza.net/${slug}/`,
        title: item.title,
        cleanTitle: item.title,
        originalTitle: item.title,
        year: String(item.year || '2026'),
        rating: String(item.rating || '8.2'),
        imdbRating: String(item.rating || '8.2'),
        poster: safePoster,
        backdrop: safeBackdrop,
        cover: safeBackdrop,
        genre: item.genre || 'Drama, Romance',
        industry: item.industry || 'Korean',
        country: item.industry || 'Korean',
        category: item.category || 'Korean (Dubbed) Series',
        language: isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'Original'),
        dubLanguage: audioLangLabel,
        isHindi,
        isUrdu,
        audioTracks: [audioLangLabel],
        selectedAudio: audioLangLabel,
        qualities: qualLabels,
        qualityDetails: eps[0]?.qualityDetails || [],
        badgeLeft: highBadge,
        badgeRight: isUrdu ? 'Urdu Dub' : (isHindi ? 'Hindi Dub' : 'Original'),
        description: item.description || '',
        uploadedBy: 'FOBS TV',
        seasonsCount: 1,
        episodesCount: eps.length,
        seasons: [seasonObj],
        episodes: eps,
        streamUrl: eps[0]?.streamUrl || `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?se=${seNum}&ep=1&q=${lowestRes}`,
        isCustom: true,
        type: 'series'
      };

      const saveResult = this.saveSeries(seriesObj);
      return { success: true, item: seriesObj, saveResult };
    }

    const movieQualityDetails = resNums.map(r => ({
      label: `${r}p`,
      resolution: r,
      url: `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?q=${r}`,
      downloadUrl: `/api/kdramasmaza/download/${encodeURIComponent(slug)}?q=${r}`
    }));
    const movieServers = resNums.map((r, idx) => ({
      name: `Server ${idx + 1} (${r}p ${isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'HD')})`,
      url: `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?q=${r}`,
      quality: `${r}p`,
      audio: audioLangLabel,
      isDirect: true
    }));
    const primaryMovieUrl = `/api/kdramasmaza/stream/${encodeURIComponent(slug)}?q=${lowestRes}`;

    const movieObj = {
      id: `kdm-m-${slug}`,
      kdmSlug: slug,
      source: 'kdramasmaza',
      sourceUrl: item.sourceUrl || `https://kdramasmaza.net/${slug}/`,
      title: item.title,
      cleanTitle: item.title,
      originalTitle: item.title,
      year: String(item.year || '2026'),
      rating: String(item.rating || '8.2'),
      imdbRating: String(item.rating || '8.2'),
      poster: safePoster,
      backdrop: safeBackdrop,
      cover: safeBackdrop,
      genre: item.genre || 'Drama, Romance',
      industry: item.industry || 'Korean',
      country: item.industry || 'Korean',
      category: item.category || 'Korean (Dubbed) Movies',
      language: isUrdu ? 'Urdu' : (isHindi ? 'Hindi' : 'Original'),
      dubLanguage: audioLangLabel,
      isHindi,
      isUrdu,
      audioTracks: [audioLangLabel],
      selectedAudio: audioLangLabel,
      qualities: qualLabels,
      qualityDetails: movieQualityDetails,
      streamUrl: primaryMovieUrl,
      directStreamUrl: primaryMovieUrl,
      downloadUrl: `/api/kdramasmaza/download/${encodeURIComponent(slug)}?q=${lowestRes}`,
      badgeLeft: highBadge,
      badgeRight: isUrdu ? 'Urdu Dub' : (isHindi ? 'Hindi Dub' : 'Original'),
      servers: movieServers,
      captions: Array.isArray(item.captions) ? item.captions : [],
      uploadedBy: 'FOBS TV',
      description: item.description || '',
      isCustom: true,
      type: 'movie'
    };

    const saveResult = this.saveMovie(movieObj);
    return { success: true, item: movieObj, saveResult };
  }

  async hydrateCatalogFromMongo() {
    try {
      for (let i = 0; i < 30 && (!dbService.isMongoConnected || !dbService.isMongoConnected()); i++) {
        await new Promise(r => setTimeout(r, 300));
      }
      if (!dbService.isMongoConnected || !dbService.isMongoConnected()) {
        return { ok: false, reason: 'mongo_offline' };
      }
      const [mongoMovies, mongoSeries] = await Promise.all([
        dbService.getAllMoviesFromMongo().catch(() => []),
        dbService.getAllSeriesFromMongo().catch(() => [])
      ]);
      const content = readContent();
      const beforeM = (content.movies || []).length;
      const beforeS = (content.series || []).length;

      const mIdMap = new Map((content.movies || []).map((m, i) => [m?.id, i]));
      const sIdMap = new Map((content.series || []).map((s, i) => [s?.id, i]));
      let changed = 0;

      for (const mm of (mongoMovies || [])) {
        if (!mm || !mm.id) continue;
        const cleanM = { ...mm };
        delete cleanM._id;
        delete cleanM.__v;
        cleanM.badgeLeft = normalizeSavedBadgeLeft(cleanM, null);
        const idx = mIdMap.get(cleanM.id);
        if (idx === undefined) {
          content.movies.unshift(cleanM);
          mIdMap.clear();
          content.movies.forEach((m, i) => { if (m?.id) mIdMap.set(m.id, i); });
          changed++;
        } else {
          const cur = content.movies[idx];
          const curTs = new Date(cur.updatedAt || cur.addedAt || cur.createdAt || 0).getTime() || 0;
          const mmTs = new Date(cleanM.updatedAt || cleanM.addedAt || cleanM.createdAt || 0).getTime() || 0;
          if (mmTs > curTs) {
            content.movies[idx] = { ...cur, ...cleanM, badgeLeft: normalizeSavedBadgeLeft({ ...cur, ...cleanM }, cur) };
            changed++;
          }
        }
      }

      for (const ms of (mongoSeries || [])) {
        if (!ms || !ms.id) continue;
        const cleanS = { ...ms };
        delete cleanS._id;
        delete cleanS.__v;
        cleanS.badgeLeft = normalizeSavedBadgeLeft(cleanS, null);
        const idx = sIdMap.get(cleanS.id);
        if (idx === undefined) {
          content.series.unshift(cleanS);
          sIdMap.clear();
          content.series.forEach((s, i) => { if (s?.id) sIdMap.set(s.id, i); });
          changed++;
        } else {
          const cur = content.series[idx];
          const curEps = Array.isArray(cur.episodes) ? cur.episodes.length : 0;
          const msEps = Array.isArray(cleanS.episodes) ? cleanS.episodes.length : 0;
          const curTs = new Date(cur.lastEpisodeAddedAt || cur.updatedAt || cur.addedAt || 0).getTime() || 0;
          const msTs = new Date(cleanS.lastEpisodeAddedAt || cleanS.updatedAt || cleanS.addedAt || 0).getTime() || 0;
          if (msTs > curTs || msEps > curEps) {
            const merged = deepMergeSeries(cur, cleanS);
            merged.badgeLeft = normalizeSavedBadgeLeft(merged, cur);
            content.series[idx] = merged;
            changed++;
          }
        }
      }

      content.movies = dedupeByIdFast(content.movies || [], false);
      content.series = dedupeByIdFast(content.series || [], true);

      if (changed > 0) {
        writeContent(content);
      }
      return {
        ok: true,
        changed,
        addedMovies: content.movies.length - beforeM,
        addedSeries: content.series.length - beforeS,
        totalMovies: content.movies.length,
        totalSeries: content.series.length
      };
    } catch (err) {
      console.warn('[adminService] hydrateCatalogFromMongo warning:', err.message);
      return { ok: false, error: err.message };
    }
  }

  /**
   * Live MovieBox App/Web Home Page Latest Feed (exact BD/Dhaka Home Banner, Trending Movies, Trending Drama & Recently Added first!)
   */
  async getMovieBoxHomePageFeed(query = {}) {
    const forceRefresh = query.refresh === 'true' || query.refresh === '1';
    const now = Date.now();
    if (!forceRefresh && this._mbHomeFeedCache && (now - this._mbHomeFeedCache.ts) < 120000) {
      return this._mbHomeFeedCache.data;
    }

    // Fetch BOTH Bangladesh Home Page (BD Banner, Trending Now, Bollywood, South, Bangla)
    // AND Global/English Home Page (Home Banner: Avengers Doomsday, Dune Part Three, Trending Movies, Recently Added) in parallel!
    const rawSections = [];
    const seenSecTitles = new Set();
    try {
      const https = require('https');
      const agentV4 = new https.Agent({ keepAlive: true, rejectUnauthorized: false, family: 4 });
      const agentDefault = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
      const fetchHomeOp = async (headers, httpsAgent, extra = {}) => {
        try {
          const resp = await axios.get('https://h5.aoneroom.com/wefeed-h5-bff/web/home', {
            headers,
            httpsAgent,
            timeout: 8000,
            ...extra
          });
          return resp.data?.data?.operatingList || [];
        } catch (_) { return []; }
      };

      const [bdOp, globalOp] = await Promise.all([
        fetchHomeOp({
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
          'Accept': 'application/json',
          'Accept-Language': 'en-BD,en-US;q=0.9,bn-BD;q=0.8',
          'X-Forwarded-For': '103.106.238.12',
          'X-Real-IP': '103.106.238.12',
          'CF-IPCountry': 'BD',
          'X-Country-Code': 'BD',
          'x-client-info': JSON.stringify({ timezone: 'Asia/Dhaka' })
        }, agentV4, { family: 4 }),
        fetchHomeOp({
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
          'Accept': 'application/json',
          'x-client-info': JSON.stringify({ timezone: 'Asia/Dhaka' })
        }, agentDefault)
      ]);

      const combinedOp = [...globalOp, ...bdOp];
      for (const g of combinedOp) {
        const rawTitle = String(g.title || (g.type === 'BANNER' ? 'Home Banner' : '')).trim();
        if (!rawTitle || /update required|join us|update now|hot short tv|short tv|nollywood|africa|songs|football live|categories/i.test(rawTitle)) continue;
        const srcArr = (Array.isArray(g.subjects) && g.subjects.length > 0)
          ? g.subjects
          : (Array.isArray(g.banner?.items) ? g.banner.items : []);
        if (srcArr.length === 0) continue;

        const parsedItems = srcArr.map(rawIt => {
          const it = (rawIt && rawIt.subject && typeof rawIt.subject === 'object') ? { ...rawIt.subject, image: rawIt.image || rawIt.subject.cover } : rawIt;
          if (!it) return null;
          const sid = String(it.subjectId || rawIt?.subjectId || it.id || '').trim();
          if (!sid || sid === '0') return null;
          const isSeries = it.subjectType === 2;
          const poster = it.cover?.url || it.image?.url || rawIt?.image?.url || '';
          const title = String(it.title || rawIt?.title || '').trim();
          if (!title) return null;
          return {
            id: sid,
            subjectId: sid,
            title,
            type: isSeries ? 'series' : 'movie',
            subjectType: isSeries ? 2 : 1,
            releaseDate: it.releaseDate || '',
            countryName: it.countryName || '',
            genre: it.genre || '',
            year: it.releaseDate ? String(it.releaseDate).slice(0, 4) : '2026',
            rating: String(it.imdbRatingValue || '7.8'),
            poster,
            detailPath: it.detailPath || rawIt?.detailPath || '',
            corner: it.corner || '',
            dubs: Array.isArray(it.dubs) ? it.dubs : []
          };
        }).filter(Boolean);

        if (parsedItems.length > 0 && !seenSecTitles.has(rawTitle.toLowerCase())) {
          seenSecTitles.add(rawTitle.toLowerCase());
          rawSections.push({ title: rawTitle, items: parsedItems });
        }
      }
    } catch (_) {}

    // Fallback to movieboxService.getHomepage() if direct Dhaka fetch failed
    if (rawSections.length === 0) {
      const fb = await movieboxService.getHomepage();
      for (const s of (fb || [])) {
        if (s && s.title && !/hot short tv|short tv/i.test(s.title)) rawSections.push(s);
      }
    }
    const content = readContent();
    const movieMap = new Map();
    const seriesMap = new Map();
    for (const m of (content.movies || [])) {
      if (m?.id) movieMap.set(String(m.id), m);
      if (m?.subjectId) movieMap.set(String(m.subjectId), m);
    }
    for (const s of (content.series || [])) {
      if (s?.id) seriesMap.set(String(s.id), s);
      if (s?.subjectId) seriesMap.set(String(s.subjectId), s);
    }

    const sections = [];
    const flatItems = [];
    const seenIds = new Set();

    for (const sec of (rawSections || [])) {
      const secTitle = String(sec.title || 'Home').trim();
      const secItems = [];
      for (const it of (sec.items || [])) {
        const sid = String(it.subjectId || it.id || '').trim();
        if (!sid) continue;
        const isSer = it.type === 'series' || it.subjectType === 2;
        const fobsMatch = isSer
          ? (seriesMap.get(`mb-s-${sid}`) || seriesMap.get(sid))
          : (movieMap.get(`mb-m-${sid}`) || movieMap.get(sid));

        const dubNames = Array.isArray(it.dubs)
          ? it.dubs.map(d => String(typeof d === 'string' ? d : (d?.lanName || d?.language || d?.name || '')).trim()).filter(Boolean)
          : [];
        const combinedMeta = `${it.title || ''} ${dubNames.join(' ')} ${secTitle} ${it.countryName || ''} ${it.corner || ''}`;
        const hasBangla = /\b(bangla|bengali)\b/i.test(combinedMeta);
        const hasHindi = /\b(hindi|bollywood)\b|\[hindi\]|\(hindi\)/i.test(`${it.title || ''} ${dubNames.join(' ')} ${secTitle}`);
        const isIndianOrigin = /\b(india|indian|bollywood|tollywood|kollywood)\b/i.test(`${it.countryName || ''} ${secTitle}`);
        let audioCategory = 'original';
        let audioTag = 'Original Audio';
        if (hasBangla) {
          audioCategory = 'bangla';
          audioTag = 'Bangla Dub';
        } else if (hasHindi) {
          audioCategory = 'hindi';
          audioTag = /dub/i.test(`${it.title || ''} ${secTitle}`) || dubNames.some(n => /hindi/i.test(n)) ? 'Hindi Dub' : 'Hindi';
        } else if (isIndianOrigin && /bollywood/i.test(secTitle)) {
          audioCategory = 'hindi';
          audioTag = 'Hindi';
        }

        const formatted = {
          id: sid,
          subjectId: sid,
          title: it.title || 'Untitled',
          type: isSer ? 'series' : 'movie',
          subjectType: isSer ? 2 : 1,
          year: it.year || (it.releaseDate ? String(it.releaseDate).slice(0, 4) : '2026'),
          releaseDate: it.releaseDate || '',
          rating: String(it.rating || '7.8'),
          countryName: it.countryName || '',
          genre: it.genre || '',
          poster: it.poster || (it.cover?.url || ''),
          detailPath: it.detailPath || '',
          corner: it.corner || '',
          dubs: Array.isArray(it.dubs) ? it.dubs : [],
          audioCategory,
          audioTag,
          sectionTitle: secTitle,
          alreadyImported: Boolean(fobsMatch),
          fobsId: fobsMatch ? fobsMatch.id : '',
          fobsEpisodesCount: fobsMatch && isSer ? (fobsMatch.episodesCount || fobsMatch.totalEpisodes || (fobsMatch.episodes?.length || 0)) : 0
        };
        secItems.push(formatted);
        if (!seenIds.has(sid)) {
          seenIds.add(sid);
          flatItems.push(formatted);
        }
      }
      if (secItems.length > 0) {
        sections.push({ title: secTitle, count: secItems.length });
      }
    }

    const importedCount = flatItems.filter(x => x.alreadyImported).length;
    const payload = {
      success: true,
      sections,
      items: flatItems,
      counts: {
        all: flatItems.length,
        movies: flatItems.filter(x => x.type === 'movie').length,
        series: flatItems.filter(x => x.type === 'series').length,
        imported: importedCount,
        unimported: flatItems.length - importedCount
      }
    };
    this._mbHomeFeedCache = { ts: now, data: payload };
    return payload;
  }

  /**
   * Fetch the complete paginated Upcoming / Coming Soon list from MovieBox
   * (Primary: officialmoviebox.com, Failover: h5-api.aoneroom.com).
   */
  async _fetchAllMovieBoxUpcomingPages() {
    const hosts = ['https://officialmoviebox.com', 'https://h5-api.aoneroom.com'];
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const collected = [];
    const seenIds = new Set();

    for (const host of hosts) {
      let ok = false;
      let page = 1;
      const maxPages = 15; // up to 300 upcoming items
      while (page <= maxPages) {
        try {
          const url = `${host}/wefeed-h5api-bff/upcoming-subject-list?page=${page}&perPage=20&category=all`;
          const res = await axios.get(url, {
            headers: {
              'User-Agent': ua,
              Referer: `${host}/upcoming`,
              Origin: host,
              'Accept-Language': 'en-US,en;q=0.9',
              'x-client-info': '{"timezone":"Asia/Dhaka"}'
            },
            timeout: 12000
          });
          const data = res.data?.data || {};
          const subjects = Array.isArray(data.subjects) ? data.subjects : [];
          if (subjects.length === 0) break;
          ok = true;
          for (const s of subjects) {
            const sid = String(s?.subjectId || '').trim();
            if (!sid || seenIds.has(sid)) continue;
            seenIds.add(sid);
            collected.push(s);
          }
          const pager = data.pager || {};
          if (!pager.hasMore) break;
          const nextPage = parseInt(pager.nextPage || String(page + 1), 10);
          if (!Number.isFinite(nextPage) || nextPage <= page) break;
          page = nextPage;
        } catch (err) {
          console.warn(`[ComingSoon Sync] ${host} page ${page} failed:`, err.message);
          break;
        }
      }
      if (ok && collected.length > 0) break; // Primary succeeded; no need to hit failover
    }
    return collected;
  }

  /**
   * Dynamically auto-sync ALL Coming Soon items from officialmoviebox.com/upcoming
   * (+ failover h5-api.aoneroom.com & Home Page Coming Soon) into local catalog.
   * Respects deleted_ids.local.json (never resurrects deleted/released items) & preserves admin-edited badges!
   */
  async syncComingSoonFromMovieBox() {
    const [upcomingRaw, homeFeed] = await Promise.all([
      this._fetchAllMovieBoxUpcomingPages().catch(() => []),
      this.getMovieBoxHomePageFeed({ refresh: 'true' }).catch(() => ({ items: [] }))
    ]);

    const combined = [];
    const seenSid = new Set();

    // 1. All paginated items from officialmoviebox.com/upcoming (136+ items)
    for (const s of upcomingRaw) {
      const sid = String(s?.subjectId || '').trim();
      const title = String(s?.title || '').trim();
      if (!sid || !title || seenSid.has(sid)) continue;
      seenSid.add(sid);
      const isSeries = Number(s.subjectType) === 2;
      const isHindi = /\[hindi\]|\(hindi\)|\bhindi\b/i.test(title);
      const isBangla = /\[bangla\]|\(bangla\)|\bbengali\b|\bbangla\b/i.test(title);
      const rel = String(s.releaseDate || '').trim();
      const yearMatch = rel.match(/^(\d{4})/);
      combined.push({
        subjectId: sid,
        detailPath: s.detailPath || '',
        title,
        type: isSeries ? 'series' : 'movie',
        year: yearMatch ? yearMatch[1] : '2026',
        releaseDate: rel,
        rating: String(s.imdbRatingValue || '8.0'),
        genre: String(s.genre || 'Action, Drama').replace(/,/g, ', '),
        audioCategory: isHindi ? 'hindi' : (isBangla ? 'bangla' : 'original'),
        audioTag: isHindi ? 'Hindi' : (isBangla ? 'Bangla' : 'Original Audio'),
        poster: s.cover?.url || s.poster || '',
        description: String(s.description || '').trim()
      });
    }

    // 2. Also merge any Coming Soon items from Global + BD Home Page
    const homeItems = Array.isArray(homeFeed?.items) ? homeFeed.items : [];
    for (const it of homeItems) {
      if (!/coming soon/i.test(String(it.sectionTitle || ''))) continue;
      const sid = String(it.subjectId || it.id || '').trim();
      if (!sid || seenSid.has(sid)) continue;
      seenSid.add(sid);
      combined.push(it);
    }

    if (combined.length === 0) {
      return { success: true, added: 0, total: (readContent().upcoming || []).length, message: 'No new Coming Soon items found on MovieBox.' };
    }

    const delSet = readDeletedIdsSet();
    const content = readContent();
    if (!Array.isArray(content.upcoming)) content.upcoming = [];

    const existingById = new Map();
    const existingByTitle = new Map();
    for (const u of content.upcoming) {
      if (!u) continue;
      if (u.id) existingById.set(String(u.id), u);
      if (u.subjectId) existingById.set(String(u.subjectId), u);
      if (u.title) existingByTitle.set(String(u.title).trim().toLowerCase(), u);
    }

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const newlyAdded = [];

    for (const it of combined) {
      const sid = String(it.subjectId || it.id || '').trim();
      if (!sid) continue;
      const upId = `up_mb_${sid}`;
      if (delSet.has(upId) || delSet.has(sid)) continue;

      const tKey = String(it.title || '').trim().toLowerCase();
      if (existingById.has(upId) || existingById.has(sid) || (tKey && existingByTitle.has(tKey))) {
        continue; // Already exists (preserve any admin edits to badges/dates!)
      }

      const rel = String(it.releaseDate || '').trim();
      let releaseMonth = 'Soon';
      let releaseDay = '';
      if (/^\d{4}-\d{2}-\d{2}/.test(rel)) {
        const dt = new Date(rel);
        if (!isNaN(dt.getTime())) {
          releaseMonth = months[dt.getMonth()] || 'Soon';
          releaseDay = String(dt.getDate()).padStart(2, '0');
        }
      }

      const newUp = {
        id: upId,
        subjectId: sid,
        detailPath: it.detailPath || '',
        title: it.title,
        mediaType: it.type === 'series' ? 'series' : 'movie',
        type: it.type === 'series' ? 'series' : 'movie',
        year: it.year || '2026',
        releaseDate: rel || 'Coming Soon',
        releaseMonth,
        releaseDay,
        rating: String(it.rating || '8.0'),
        genre: it.genre || 'Action, Drama',
        language: it.audioTag || 'Original Audio',
        badgeLeft: releaseDay ? `${releaseMonth} ${releaseDay}` : 'Coming Soon',
        badgeRight: it.audioCategory === 'hindi' ? 'Hindi' : (it.audioCategory === 'bangla' ? 'Bangla' : (it.year || '2026')),
        poster: it.poster || '',
        cover: it.poster || '',
        backdrop: it.poster || '',
        description: it.description || `${it.title} — Coming soon on FOBS TV.`,
        source: 'moviebox',
        addedAt: new Date().toISOString()
      };

      newlyAdded.push(newUp);
      existingById.set(upId, newUp);
      if (tKey) existingByTitle.set(tKey, newUp);
    }

    if (newlyAdded.length > 0) {
      // Append newly added items preserving their official release-date order
      content.upcoming.push(...newlyAdded);
      writeContent(content);
    }
    return {
      success: true,
      added: newlyAdded.length,
      fetched: combined.length,
      total: content.upcoming.length,
      message: newlyAdded.length > 0
        ? `🎉 ${newlyAdded.length}টি নতুন Coming Soon আইটেম MovieBox Upcoming থেকে অটো-অ্যাড করা হয়েছে! (মোট: ${content.upcoming.length}টি)`
        : `সব MovieBox Coming Soon আইটেম ইতিমধ্যেই অ্যাড করা আছে (মোট: ${content.upcoming.length}টি)।`
    };
  }

  /**
   * Full Official MovieBox (https://officialmoviebox.com/) Native Mirror Browser for Admin Panel.
   * Supports: home (Hero Banners + all horizontal sections), trending, movies, series, anime, search!
   * Failover: officialmoviebox.com -> h5-api.aoneroom.com.
   */
  async browseOfficialMovieBox(query = {}) {
    const mode = String(query.mode || 'home').toLowerCase();
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const sort = String(query.sort || 'Latest').trim() || 'Latest';
    const region = String(query.region || 'bd_in').toLowerCase(); // 'bd_in', 'bd', 'in'
    const keyword = String(query.keyword || '').trim();
    const refresh = query.refresh === 'true';

    if (!this._officialMbBrowseCache) this._officialMbBrowseCache = new Map();
    const cacheKey = `${mode}:${region}:${page}:${sort}:${keyword.toLowerCase()}`;
    const cached = this._officialMbBrowseCache.get(cacheKey);
    if (!refresh && cached && (Date.now() - cached.ts < 5 * 60 * 1000)) {
      return cached.data;
    }

    // Build fast O(1) lookup of already-imported movies & series in FOBS TV (by ID, subjectId, AND normalized title+audio!)
    const content = readContent();
    const movieMap = new Map();
    const seriesMap = new Map();
    const movieTitleMap = new Map();
    const seriesTitleMap = new Map();
    const normTitleKey = (t) => String(t || '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
    const detectItemAudio = (item) => {
      const raw = `${item?.title || ''} ${item?.dubLanguage || ''} ${item?.audio || ''}`;
      if (item?.isBangla || /bangla|bengali/i.test(raw)) return 'bangla';
      if (item?.isHindi || /hindi/i.test(raw)) return 'hindi';
      return 'original';
    };
    for (const m of (content.movies || [])) {
      if (m?.id) movieMap.set(String(m.id), m);
      if (m?.subjectId) movieMap.set(String(m.subjectId), m);
      const tk = normTitleKey(m?.title);
      if (tk) {
        movieTitleMap.set(`${tk}_${detectItemAudio(m)}`, m);
        if (!movieTitleMap.has(tk)) movieTitleMap.set(tk, m);
      }
    }
    for (const s of (content.series || [])) {
      if (s?.id) seriesMap.set(String(s.id), s);
      if (s?.subjectId) seriesMap.set(String(s.subjectId), s);
      const tk = normTitleKey(s?.title);
      if (tk) {
        seriesTitleMap.set(`${tk}_${detectItemAudio(s)}`, s);
        if (!seriesTitleMap.has(tk)) seriesTitleMap.set(tk, s);
      }
    }

    const formatOfficialItem = (it, sectionTitle = '') => {
      if (!it) return null;
      const sid = String(it.subjectId || it.id || '').trim();
      const title = String(it.title || '').trim();
      if (!sid || !title) return null;
      const isSer = it.type === 'series' || Number(it.subjectType) === 2;

      const titleAndCorner = `${title} ${it.corner || ''}`;
      const dubNames = Array.isArray(it.dubs)
        ? it.dubs.map(d => String(typeof d === 'string' ? d : (d?.lanName || d?.language || d?.name || '')).trim()).filter(Boolean)
        : [];
      const isBangla = /\[bangla\]|\[bengali\]|\(bangla\)|\(bengali\)|\bbengali\b|\bbangla\b/i.test(titleAndCorner) || dubNames.some(n => /bangla|bengali/i.test(n));
      const isHindi = !isBangla && (/\[hindi\]|\(hindi\)|\bhindi\b/i.test(titleAndCorner) || dubNames.some(n => /hindi/i.test(n)));
      const audioCategory = isBangla ? 'bangla' : (isHindi ? 'hindi' : 'original');
      const audioTag = isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'Original Audio');

      const tk = normTitleKey(title);
      const fobsMatch = isSer
        ? (seriesMap.get(`mb-s-${sid}`) || seriesMap.get(sid) || (tk && seriesTitleMap.get(`${tk}_${audioCategory}`)))
        : (movieMap.get(`mb-m-${sid}`) || movieMap.get(sid) || (tk && movieTitleMap.get(`${tk}_${audioCategory}`)));
      const rel = String(it.releaseDate || '').trim();
      const year = it.year || (rel ? rel.slice(0, 4) : '2026');
      const poster = it.poster || it.cover?.url || it.image?.url || '';

      return {
        id: sid,
        subjectId: sid,
        title,
        type: isSer ? 'series' : 'movie',
        subjectType: isSer ? 2 : 1,
        year,
        releaseDate: rel,
        rating: String(it.rating || it.imdbRatingValue || '7.8'),
        countryName: it.countryName || '',
        genre: it.genre || '',
        poster,
        backdrop: it.backdrop || it.cover?.url || poster,
        detailPath: it.detailPath || '',
        corner: it.corner || '',
        audioCategory,
        audioTag,
        sectionTitle: sectionTitle || mode,
        alreadyImported: Boolean(fobsMatch),
        fobsId: fobsMatch ? fobsMatch.id : ''
      };
    };

    // 1. HOME mode: Exact officialmoviebox.com/wefeed-h5api-bff/home for BD, India, or BD + India combined
    if (mode === 'home') {
      const hosts = ['https://officialmoviebox.com', 'https://h5-api.aoneroom.com'];
      const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
      const regionConfigs = {
        bd: { ip: '103.106.238.12', cc: 'BD', tz: 'Asia/Dhaka', lang: 'en-US,en;q=0.9,bn;q=0.8' },
        in: { ip: '49.36.128.10', cc: 'IN', tz: 'Asia/Kolkata', lang: 'en-IN,en;q=0.9,hi;q=0.8' }
      };
      const targetRegions = region === 'bd' ? ['bd'] : (region === 'in' ? ['in'] : ['bd', 'in']);

      const fetchRegionHome = async (regKey) => {
        const cfg = regionConfigs[regKey];
        for (const host of hosts) {
          try {
            const r = await axios.get(`${host}/wefeed-h5api-bff/home`, {
              headers: {
                'User-Agent': ua,
                Referer: `${host}/`,
                Origin: host,
                'Accept-Language': cfg.lang,
                'x-client-info': JSON.stringify({ timezone: cfg.tz }),
                'X-Forwarded-For': cfg.ip,
                'CF-IPCountry': cfg.cc
              },
              timeout: 10000
            });
            const list = r.data?.data?.operatingList || [];
            if (list.length > 0) return { regKey, list };
          } catch (err) {
            console.warn(`[OfficialMB Home ${regKey.toUpperCase()}] ${host} failed:`, err.message);
          }
        }
        return { regKey, list: [] };
      };

      const fetchedRegions = await Promise.all(targetRegions.map(fetchRegionHome));

      const heroBanners = [];
      const sectionsByKey = new Map();
      const orderedKeys = [];
      const normSecKey = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');

      for (const { list: opList } of fetchedRegions) {
        for (const op of opList) {
          if (!op) continue;
          const rawTitle = String(op.title || '').trim();
          if (op.type === 'BANNER' && Array.isArray(op.banner?.items)) {
            for (const b of op.banner.items) {
              const sub = b.subject || b;
              const fmt = formatOfficialItem({
                ...sub,
                title: sub.title || b.title,
                poster: b.image?.url || sub.cover?.url || '',
                backdrop: b.image?.url || sub.cover?.url || ''
              }, rawTitle || 'Featured');
              if (fmt && !heroBanners.some(h => h.id === fmt.id)) heroBanners.push(fmt);
            }
            continue;
          }

          const rawList = Array.isArray(op.subjects) ? op.subjects : [];
          if (rawList.length === 0 || !rawTitle) continue;
          const secKey = normSecKey(rawTitle);
          if (!secKey) continue;

          const formattedList = rawList.map(x => formatOfficialItem(x.subject || x, rawTitle)).filter(Boolean);
          if (formattedList.length === 0) continue;

          if (!sectionsByKey.has(secKey)) {
            sectionsByKey.set(secKey, { title: rawTitle, items: [], seenIds: new Set() });
            orderedKeys.push(secKey);
          }
          const bucket = sectionsByKey.get(secKey);
          for (const f of formattedList) {
            if (!bucket.seenIds.has(f.id)) {
              bucket.seenIds.add(f.id);
              bucket.items.push(f);
            }
          }

          if (heroBanners.length < 6 && /trending|cinema|free now/i.test(rawTitle)) {
            for (const f of formattedList) {
              if (heroBanners.length >= 6) break;
              if (f.poster && !heroBanners.some(h => h.id === f.id)) heroBanners.push(f);
            }
          }
        }
      }

      const sections = orderedKeys.map(k => {
        const b = sectionsByKey.get(k);
        return { title: b.title, items: b.items };
      });
      const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);

      const result = {
        success: true,
        mode: 'home',
        region,
        heroBanners: heroBanners.slice(0, 6),
        sections,
        totalItems
      };
      this._officialMbBrowseCache.set(cacheKey, { ts: Date.now(), data: result });
      return result;
    }

    // 2. SEARCH mode: Full MovieBox Catalog Search
    if (mode === 'search') {
      if (!keyword) return { success: true, mode: 'search', page: 1, hasMore: false, items: [] };
      const rawResults = await movieboxService.search(keyword, page).catch(() => []);
      const list = (Array.isArray(rawResults) ? rawResults : []).map(x => formatOfficialItem(x, `Search: ${keyword}`)).filter(Boolean);
      return {
        success: true,
        mode: 'search',
        keyword,
        page,
        hasMore: list.length >= 16,
        items: list
      };
    }

    // 3. TRENDING / MOVIES / SERIES / ANIME modes via officialmoviebox.com (failover: h5-api.aoneroom.com)
    const hosts = ['https://officialmoviebox.com', 'https://h5-api.aoneroom.com'];
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const channelMap = { movies: 1, series: 2, anime: 1006 };

    for (const host of hosts) {
      try {
        const hdrs = {
          'User-Agent': ua,
          Referer: `${host}/`,
          Origin: host,
          'Accept-Language': 'en-US,en;q=0.9',
          'x-client-info': '{"timezone":"Asia/Dhaka"}'
        };

        let rawList = [];
        let hasMore = false;
        if (mode === 'trending') {
          const r = await axios.get(`${host}/wefeed-h5api-bff/subject/trending?page=${page - 1}&perPage=24`, { headers: hdrs, timeout: 10000 });
          rawList = r.data?.data?.subjectList || [];
          hasMore = Boolean(r.data?.data?.pager?.hasMore ?? rawList.length >= 20);
        } else {
          const channelId = channelMap[mode] || 1;
          const r = await axios.post(`${host}/wefeed-h5api-bff/subject/filter`, {
            page,
            perPage: 24,
            channelId,
            sort
          }, { headers: { ...hdrs, 'Content-Type': 'application/json' }, timeout: 10000 });
          rawList = r.data?.data?.items || [];
          hasMore = Boolean(r.data?.data?.pager?.hasMore ?? rawList.length >= 18);
        }

        const formatted = rawList.map(x => formatOfficialItem(x, mode.toUpperCase())).filter(Boolean);
        const result = {
          success: true,
          mode,
          page,
          sort,
          hasMore,
          items: formatted
        };
        this._officialMbBrowseCache.set(cacheKey, { ts: Date.now(), data: result });
        return result;
      } catch (err) {
        console.warn(`[OfficialMB Browse] ${host} mode=${mode} failed:`, err.message);
      }
    }

    return { success: false, mode, page, hasMore: false, items: [], error: 'Unable to reach officialmoviebox.com' };
  }

}

module.exports = new AdminService();
