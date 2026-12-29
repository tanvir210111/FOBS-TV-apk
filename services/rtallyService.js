'use strict';

/**
 * FOBS TV — Rtally (rtally.site) Latest Feed, Extractor & Auto-Renewing Stream/Download Resolver
 * - Fetches playable Movies & Series (containing hubcloud.mov / vcloud.my / hubdrive.blog) from Rtally Sanity CDN
 * - Resolves fresh direct CDN links (Cloudflare R2, S3, Workers.dev, Pixeldrain) on demand
 * - Caches resolved CDN URLs briefly in RAM and transparently refreshes expired tokens on playback/download
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const rtallyHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
const rtallyHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
const RTALLY_CACHE_FILE = path.join(__dirname, '..', 'data', 'rtally_stream_cache.json');
let _rtallyDiskCacheMtime = 0;

function syncRtallyDiskCache() {
  try {
    if (!fs.existsSync(RTALLY_CACHE_FILE)) return;
    const mt = fs.statSync(RTALLY_CACHE_FILE).mtimeMs || 0;
    if (mt <= _rtallyDiskCacheMtime) return;
    _rtallyDiskCacheMtime = mt;
    const parsed = JSON.parse(fs.readFileSync(RTALLY_CACHE_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed)) {
        if (v && Array.isArray(v.candidates) && v.candidates.length > 0 && now - (v.ts || 0) < STREAM_CACHE_TTL_MS) {
          resolvedUrlCache.set(k, v);
        }
      }
    }
  } catch (_) {}
}

function persistRtallyDiskCache() {
  try {
    const obj = {};
    const now = Date.now();
    for (const [k, v] of resolvedUrlCache.entries()) {
      if (v && now - (v.ts || 0) < STREAM_CACHE_TTL_MS) obj[k] = v;
    }
    const tmp = `${RTALLY_CACHE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, RTALLY_CACHE_FILE);
    _rtallyDiskCacheMtime = fs.statSync(RTALLY_CACHE_FILE).mtimeMs || Date.now();
  } catch (_) {}
}

const SANITY_QUERY_BASE = 'https://o38ds5mw.apicdn.sanity.io/v2024-01-01/data/query/rtally?query=';
const RTALLY_BASE = 'https://rtally.site';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
};

// In-memory caches
const feedCache = new Map();        // key -> { items, ts }
const postCache = new Map();        // slug -> { doc, ts }
const resolvedUrlCache = new Map(); // cacheKey -> { candidates: [...], filename, contentType, ts }
const FEED_CACHE_TTL_MS = 3 * 60 * 1000;
const POST_CACHE_TTL_MS = 15 * 60 * 1000;
const STREAM_CACHE_TTL_MS = 2.5 * 60 * 60 * 1000; // 2.5h (< 5h S3/R2 expiry)

const PLAYABLE_GROQ_FILTER = [
  'small match "*hubcloud*"', 'small match "*hubdrive*"',
  'medium match "*hubcloud*"', 'medium match "*hubdrive*"',
  'large match "*hubcloud*"', 'large match "*hubdrive*"',
  'extraLarge match "*hubcloud*"', 'extraLarge match "*hubdrive*"',
  'small_single match "*hubcloud*"', 'small_single match "*hubdrive*"',
  'medium_single match "*hubcloud*"', 'medium_single match "*hubdrive*"',
  'large_single match "*hubcloud*"', 'large_single match "*hubdrive*"',
  'extraLarge_single match "*hubcloud*"', 'extraLarge_single match "*hubdrive*"'
].join(' || ');

const POST_PROJECTION = `{
  _id, title, "slug": slug.current, _createdAt, _updatedAt, AIO, rating, duration, episodeCount, description,
  "poster": mainImage.asset->url,
  "years": year[]->title,
  "genres": genres[]->title,
  "languages": language[]->title,
  "types": type[]->title,
  small, medium, large, extraLarge,
  small_single, medium_single, large_single, extraLarge_single
}`;

async function fetchJson(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: DEFAULT_HEADERS, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, extraHeaders = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { ...DEFAULT_HEADERS, ...extraHeaders },
      redirect: 'follow',
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function extractSupportedHostLinks(rawField) {
  if (!rawField || typeof rawField !== 'string') return [];
  const matches = rawField.match(/https?:\/\/[^\s"'<>`,]+/gi) || [];
  // Skip vcloud.* (Cloudflare Turnstile anti-bot challenge gated); keep directly resolvable HubCloud / HubDrive mirrors
  return [...new Set(matches.filter(u => /hubcloud\.|hubdrive\./i.test(u)))];
}

function parseSeriesEpisodeGroups(rawField) {
  if (!rawField || typeof rawField !== 'string') return [];
  // Rtally series store comma-separated episodes, sometimes with backtick-separated mirrors per episode
  return rawField
    .split(',')
    .map(epChunk => extractSupportedHostLinks(epChunk))
    .filter(arr => arr.length > 0);
}

function isHubOrVCloudLink(url) {
  return typeof url === 'string' && /hubcloud\.|hubdrive\./i.test(url);
}

function buildQualityMapFromDoc(doc) {
  const slots = [
    { key: 'small', singleKey: 'small_single', res: 480, label: '480p' },
    { key: 'medium', singleKey: 'medium_single', res: 720, label: '720p' },
    { key: 'large', singleKey: 'large_single', res: 1080, label: '1080p' },
    { key: 'extraLarge', singleKey: 'extraLarge_single', res: 2160, label: '4K' }
  ];

  // Check if series (_single arrays with multiple comma-separated items or explicit series indicators)
  let maxSingleEps = 0;
  const singleEpSources = {};
  for (const s of slots) {
    const rawS = doc[s.singleKey];
    if (rawS && typeof rawS === 'string' && rawS.trim()) {
      const epList = rawS.split(',').map(chunk => extractSupportedHostLinks(chunk));
      const validEps = epList.filter(a => a.length > 0);
      if (epList.length > 1 || (/season|web series|tv/i.test(`${doc.title || ''} ${(doc.types || []).join(' ')}`) && validEps.length > 0)) {
        maxSingleEps = Math.max(maxSingleEps, epList.length);
        singleEpSources[s.res] = epList;
      }
    }
  }

  const isSeries = maxSingleEps > 0 || (Number(doc.episodeCount) > 1 && Object.keys(singleEpSources).length > 0);

  if (isSeries) {
    const epCount = Math.max(maxSingleEps, 1);
    const episodes = [];
    const availResSet = new Set();
    for (let idx = 0; idx < epCount; idx++) {
      const epSources = {};
      for (const s of slots) {
        const list = singleEpSources[s.res];
        if (list && Array.isArray(list[idx]) && list[idx].length > 0) {
          epSources[s.res] = list[idx];
          availResSet.add(s.res);
        }
      }
      if (Object.keys(epSources).length > 0) {
        episodes.push({
          episodeNumber: idx + 1,
          sources: epSources
        });
      }
    }
    const sortedRes = [...availResSet].sort((a, b) => a - b);
    return { isSeries: true, resolutions: sortedRes, episodes, movieSources: {} };
  }

  // Movie (or single-link post): read small/medium/large/extraLarge, falling back to *_single[0]
  const movieSources = {};
  const availResSet = new Set();
  for (const s of slots) {
    const links = extractSupportedHostLinks(doc[s.key] || '');
    const fallbackLinks = links.length > 0 ? links : extractSupportedHostLinks(doc[s.singleKey] || '');
    if (fallbackLinks.length > 0) {
      movieSources[s.res] = fallbackLinks;
      availResSet.add(s.res);
    }
  }
  const sortedRes = [...availResSet].sort((a, b) => a - b);
  return { isSeries: false, resolutions: sortedRes, episodes: [], movieSources };
}

function normalizeSanityDoc(doc) {
  if (!doc || !doc.slug) return null;
  const parsedMedia = buildQualityMapFromDoc(doc);
  if (parsedMedia.resolutions.length === 0) return null;

  const title = String(doc.title || doc.slug).trim();
  const langs = Array.isArray(doc.languages) ? doc.languages.filter(Boolean) : [];
  const langJoined = langs.join(' ');
  const isBangla = /bangla|bengali/i.test(`${langJoined} ${title}`);
  const isHindi = /hindi|dual-aud|dual audio/i.test(`${langJoined} ${title}`);
  const genres = Array.isArray(doc.genres) && doc.genres.length > 0 ? doc.genres : ['Action', 'Drama'];
  const year = Array.isArray(doc.years) && doc.years[0] ? String(doc.years[0]) : '2026';
  const durationMins = parseInt(doc.duration, 10);
  const durationStr = parsedMedia.isSeries
    ? `${durationMins > 0 ? durationMins : 45}m / ep`
    : (durationMins > 0 ? `${Math.floor(durationMins / 60)}h ${durationMins % 60}m` : '2h 10m');

  let audioSummary = langs[0] || 'Original Audio';
  if (isBangla && !/bangla/i.test(audioSummary)) audioSummary = 'Bangla Dubbed';
  else if (isHindi && !/hindi/i.test(audioSummary)) audioSummary = 'Hindi Dubbed';

  const seasonMatch = title.match(/Season\s*(\d+)/i);
  const seasonNumber = seasonMatch ? parseInt(seasonMatch[1], 10) : 1;

  return {
    id: `rtally-${parsedMedia.isSeries ? 's' : 'm'}-${doc.slug}`,
    rtallyId: doc._id,
    slug: doc.slug,
    source: 'rtally',
    sourceUrl: `${RTALLY_BASE}/post/${doc.slug}`,
    imdbId: doc.AIO && /^tt\d+$/i.test(String(doc.AIO).trim()) ? String(doc.AIO).trim() : '',
    title,
    year,
    rating: String(doc.rating || '8.2'),
    duration: durationStr,
    poster: doc.poster ? `${doc.poster}?w=600&auto=format` : '',
    backdrop: doc.poster ? `${doc.poster}?w=1200&auto=format` : '',
    description: String(doc.description || '').trim(),
    genre: genres.join(', '),
    languages: langs,
    audioSummary,
    isHindi,
    isBangla,
    isSeries: parsedMedia.isSeries,
    seasonNumber,
    episodesCount: parsedMedia.isSeries ? parsedMedia.episodes.length : 1,
    resolutions: parsedMedia.resolutions,
    qualities: parsedMedia.resolutions.map(r => (r >= 2160 ? '2160p' : `${r}p`)),
    movieSources: parsedMedia.movieSources,
    episodes: parsedMedia.episodes,
    updatedAt: doc._updatedAt || doc._createdAt || new Date().toISOString()
  };
}

async function fetchRtallyFeed({ filter = 'latest', limit = 40, offset = 0, force = false } = {}) {
  const cleanFilter = String(filter || 'latest').toLowerCase();
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 40, 1), 80);
  const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);
  const cacheKey = `${cleanFilter}:${safeLimit}:${safeOffset}`;

  if (!force && feedCache.has(cacheKey)) {
    const hit = feedCache.get(cacheKey);
    if (Date.now() - hit.ts < FEED_CACHE_TTL_MS) {
      return { success: true, items: hit.items, cached: true };
    }
  }

  let extraCond = '';
  if (cleanFilter === 'movies') {
    extraCond = ' && !defined(small_single) && !defined(medium_single) && !defined(large_single)';
  } else if (cleanFilter === 'series') {
    extraCond = ' && (defined(small_single) || defined(medium_single) || defined(large_single))';
  } else if (cleanFilter === 'hindi') {
    extraCond = ' && (count((language[]->title)[@ match "*Hindi*" || @ match "*Dual*"]) > 0 || title match "*Hindi*")';
  } else if (cleanFilter === 'bangla') {
    extraCond = ' && (count((language[]->title)[@ match "*Bangla*"]) > 0 || title match "*Bangla*")';
  }

  // Over-fetch slightly so after filtering/normalizing we return rich playable entries
  const endIdx = safeOffset + safeLimit + 15;
  const groq = `*[_type=="movie" && (${PLAYABLE_GROQ_FILTER})${extraCond}]|order(_updatedAt desc)[${safeOffset}..${endIdx}]${POST_PROJECTION}`;
  const data = await fetchJson(SANITY_QUERY_BASE + encodeURIComponent(groq), 12000);
  const docs = Array.isArray(data?.result) ? data.result : [];
  const items = [];
  for (const d of docs) {
    const norm = normalizeSanityDoc(d);
    if (norm) {
      postCache.set(norm.slug, { doc: norm, ts: Date.now() });
      items.push(norm);
    }
    if (items.length >= safeLimit) break;
  }

  feedCache.set(cacheKey, { items, ts: Date.now() });
  return { success: true, items, cached: false };
}

async function searchRtally(query, limit = 30) {
  const q = String(query || '').trim();
  if (!q) return fetchRtallyFeed({ filter: 'latest', limit });
  const safeQ = q.replace(/"/g, '').trim();
  const groq = `*[_type=="movie" && (title match "*${safeQ}*" || slug.current match "*${safeQ}*" || AIO=="${safeQ}") && (${PLAYABLE_GROQ_FILTER})]|order(_updatedAt desc)[0..${limit + 10}]${POST_PROJECTION}`;
  const data = await fetchJson(SANITY_QUERY_BASE + encodeURIComponent(groq), 12000);
  const docs = Array.isArray(data?.result) ? data.result : [];
  const items = [];
  for (const d of docs) {
    const norm = normalizeSanityDoc(d);
    if (norm) {
      postCache.set(norm.slug, { doc: norm, ts: Date.now() });
      items.push(norm);
    }
  }
  return { success: true, items };
}

async function getRtallyPostBySlug(inputSlugOrUrl, force = false) {
  let slug = String(inputSlugOrUrl || '').trim();
  const postM = slug.match(/\/post\/([a-z0-9-]+)/i);
  if (postM) slug = postM[1];
  slug = slug.replace(/^rtally-[ms]-/i, '').replace(/\/+$/, '');
  if (!slug) throw new Error('Invalid Rtally post slug or URL');

  if (!force && postCache.has(slug)) {
    const hit = postCache.get(slug);
    if (Date.now() - hit.ts < POST_CACHE_TTL_MS) return hit.doc;
  }

  const groq = `*[_type=="movie" && slug.current=="${slug.replace(/"/g, '')}"][0]${POST_PROJECTION}`;
  const data = await fetchJson(SANITY_QUERY_BASE + encodeURIComponent(groq), 10000);
  if (!data || !data.result) {
    throw new Error(`Rtally post "${slug}" not found`);
  }
  const norm = normalizeSanityDoc(data.result);
  if (!norm) {
    throw new Error(`Post "${data.result.title || slug}" does not contain supported HubCloud/HubDrive links (vcloud-only posts are Cloudflare-blocked)`);
  }
  postCache.set(slug, { doc: norm, ts: Date.now() });
  return norm;
}

function decodeBase64Flexible(str) {
  try {
    return Buffer.from(String(str || ''), 'base64').toString('utf8');
  } catch (_) {
    return '';
  }
}

function extractDirectMediaUrlsFromHtml(html) {
  const rawUrls = html.match(/https?:\/\/[^\s"'<>`)]+/gi) || [];
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (url, prio = 5) => {
    const clean = String(url || '').replace(/\\u0026/g, '&').replace(/&amp;/g, '&').trim();
    if (!clean || !/^https?:\/\//i.test(clean) || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({ url: clean, prio });
  };

  for (const u of rawUrls) {
    if (/play4u\.pages\.dev\/\?u=/i.test(u)) {
      try {
        const parsed = new URL(u.replace(/&amp;/g, '&'));
        const uParam = parsed.searchParams.get('u');
        if (uParam) {
          const decoded = decodeBase64Flexible(uParam);
          if (/^https?:\/\//i.test(decoded)) pushCandidate(decoded, 1); // Cloudflare R2 direct link!
        }
      } catch (_) {}
      continue;
    }
    if (/\.workers\.dev\/|r2\.cloudflarestorage\.com|pub-[a-z0-9]+\.r2\.dev/i.test(u)) {
      if (!/vegacloud\.gif$/i.test(u)) pushCandidate(u, 2);
      continue;
    }
    if (/\.s3\.|\.cloud\.ovh\.|fsl\.|hubcdn\.|cdn\.|amazonaws\.com/i.test(u) && /\.(mkv|mp4|webm|avi)/i.test(u)) {
      pushCandidate(u, 3);
      continue;
    }
    const pxM = u.match(/pixeldrain\.(?:dev|com|net)\/(?:u|api\/file)\/([a-zA-Z0-9]+)/i);
    if (pxM) {
      pushCandidate(`https://pixeldrain.dev/api/file/${pxM[1]}?download`, 4);
      continue;
    }
    if (/\.(mp4|mkv)(\?|$)/i.test(u) && !/hubcloud\.|vcloud\.|adsboosters/i.test(u)) {
      pushCandidate(u, 4);
    }
  }

  // Parse human size hint shown on HubCloud/VCloud page (e.g., "1.42 GB", "480 MB")
  let sizeText = '';
  let sizeBytes = 0;
  const sizeM = html.match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
  if (sizeM) {
    const val = parseFloat(sizeM[1]);
    const unit = sizeM[2].toUpperCase();
    sizeText = `${val} ${unit}`;
    sizeBytes = Math.round(val * (unit === 'GB' ? 1024 * 1024 * 1024 : 1024 * 1024));
  }

  let filename = '';
  const titleM = html.match(/<title>([^<]+)<\/title>/i);
  if (titleM && titleM[1]) {
    filename = titleM[1].replace(/\s*-\s*(HubCloud|VCloud).*$/i, '').trim();
  }

  candidates.sort((a, b) => a.prio - b.prio);
  return { candidates: candidates.map(c => c.url), sizeText, sizeBytes, filename };
}

async function resolveSingleHostUrl(hostUrl) {
  let target = String(hostUrl || '').trim();
  if (!target) return { candidates: [], sizeText: '', sizeBytes: 0, filename: '' };

  // 1. HubDrive -> extract inner hubcloud.mov link
  if (/hubdrive\./i.test(target)) {
    const hdHtml = await fetchText(target, {}, 9000);
    const hcMatch = hdHtml.match(/https?:\/\/hubcloud\.[^\s"'<>]+/i);
    if (!hcMatch) return { candidates: [], sizeText: '', sizeBytes: 0, filename: '' };
    target = hcMatch[0];
  }

  // 2. HubCloud -> extract gamerxyt.com/hubcloud.php?... OR hubcloud.mov/box/<id>?t=<token>
  if (/hubcloud\./i.test(target)) {
    const hcHtml = await fetchText(target, {}, 9000);
    const gxMatch = hcHtml.match(/https?:\/\/[^\s"'<>]*hubcloud\.php\?[^\s"'<>]+/i);
    const boxTokenMatch = hcHtml.match(/https?:\/\/[^\s"'<>]*hubcloud\.[^\s"'<>]+\?t=[a-zA-Z0-9]+/i)
      || hcHtml.match(/href=["'](\?t=[a-zA-Z0-9]+)["']/i);
    let step2Url = gxMatch ? gxMatch[0] : null;
    if (!step2Url && boxTokenMatch) {
      step2Url = boxTokenMatch[1] ? `${target.split('?')[0]}${boxTokenMatch[1]}` : boxTokenMatch[0];
    }
    const step2Html = step2Url ? await fetchText(step2Url, { Referer: target }, 10000) : hcHtml;
    return extractDirectMediaUrlsFromHtml(step2Html);
  }

  // 3. VCloud -> decode var url = atob(atob('...')) or direct ?token=
  if (/vcloud\./i.test(target)) {
    const vcHtml = await fetchText(target, {}, 9000);
    let step2Url = '';
    const dblM = vcHtml.match(/atob\(\s*atob\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)\s*\)/);
    if (dblM) {
      step2Url = decodeBase64Flexible(decodeBase64Flexible(dblM[1]));
    } else {
      const sglM = vcHtml.match(/var\s+url\s*=\s*['"](https?:\/\/[^'"]+)['"]/);
      if (sglM) step2Url = sglM[1];
    }
    if (step2Url && /^https?:\/\//i.test(step2Url)) {
      const step2Html = await fetchText(step2Url, { Referer: target }, 10000);
      return extractDirectMediaUrlsFromHtml(step2Html);
    }
    return extractDirectMediaUrlsFromHtml(vcHtml);
  }

  return { candidates: [], sizeText: '', sizeBytes: 0, filename: '' };
}

function pickSourceLinksForRequest(doc, qNum = 720, seNum = 1, epNum = 1) {
  let sourceMap = doc.movieSources || {};
  if (doc.isSeries) {
    const targetEp = (doc.episodes || []).find(e => Number(e.episodeNumber) === Number(epNum)) || (doc.episodes || [])[0];
    sourceMap = targetEp ? (targetEp.sources || {}) : {};
  }
  const availKeys = Object.keys(sourceMap).map(k => parseInt(k, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b);
  if (availKeys.length === 0) return { res: qNum, urls: [] };
  const exact = availKeys.find(r => r === Number(qNum));
  const bestRes = exact || availKeys.reduce((prev, cur) => (Math.abs(cur - qNum) < Math.abs(prev - qNum) ? cur : prev), availKeys[0]);
  return { res: bestRes, urls: sourceMap[bestRes] || [] };
}

async function resolvePlayableStreams(slug, { q = 480, se = 1, ep = 1, force = false } = {}) {
  const cleanSlug = String(slug || '').replace(/^rtally-[ms]-/i, '').trim();
  const qNum = parseInt(q, 10) || 480;
  const seNum = parseInt(se, 10) || 1;
  const epNum = parseInt(ep, 10) || 1;
  const cacheKey = `${cleanSlug}:s${seNum}:e${epNum}:q${qNum}`;

  if (!force) {
    if (!resolvedUrlCache.has(cacheKey)) syncRtallyDiskCache();
    if (resolvedUrlCache.has(cacheKey)) {
      const hit = resolvedUrlCache.get(cacheKey);
      if (Date.now() - hit.ts < STREAM_CACHE_TTL_MS && hit.candidates.length > 0) {
        return hit;
      }
    }
  }

  const doc = await getRtallyPostBySlug(cleanSlug, force);
  const { res: matchedRes, urls } = pickSourceLinksForRequest(doc, qNum, seNum, epNum);
  const allCandidates = [];
  let metaSizeText = '';
  let metaSizeBytes = 0;
  let metaFilename = '';

  // Try HubCloud first, then VCloud, then HubDrive — resolve ALL mirrors in parallel for faster playback start!
  const orderedHosts = [...urls].sort((a, b) => {
    const score = u => (/hubcloud\./i.test(u) ? 0 : (/vcloud\./i.test(u) ? 1 : 2));
    return score(a) - score(b);
  });

  const resolvedList = await Promise.allSettled(
    orderedHosts.slice(0, 4).map(hostUrl => resolveSingleHostUrl(hostUrl))
  );
  for (const r of resolvedList) {
    if (r.status !== 'fulfilled' || !r.value) continue;
    const resolved = r.value;
    if (resolved.candidates && resolved.candidates.length > 0) {
      allCandidates.push(...resolved.candidates);
      if (!metaSizeBytes && resolved.sizeBytes) metaSizeBytes = resolved.sizeBytes;
      if (!metaSizeText && resolved.sizeText) metaSizeText = resolved.sizeText;
      if (!metaFilename && resolved.filename) metaFilename = resolved.filename;
    }
  }

  const deduped = [...new Set(allCandidates)];
  if (deduped.length === 0) {
    throw new Error(`No active CDN streams resolved for ${cleanSlug} (${matchedRes}p ep ${epNum})`);
  }

  // Filter out .zip/.rar/.7z archive packs which cannot be played by HTML5 <video>
  const playableCandidates = deduped.filter(u => !/\.(zip|rar|7z)(\?|$)/i.test(u));
  if (playableCandidates.length === 0 || (metaFilename && /\.(zip|rar|7z)$/i.test(metaFilename.trim()))) {
    throw new Error(`Resolved source for ${cleanSlug} (${matchedRes}p ep ${epNum}) is a ZIP archive, not a video stream`);
  }

  const result = {
    slug: cleanSlug,
    title: doc.title,
    resolution: matchedRes,
    candidates: playableCandidates,
    sizeText: metaSizeText,
    sizeBytes: metaSizeBytes,
    filename: metaFilename || `${doc.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}_${matchedRes}p.mp4`,
    ts: Date.now()
  };
  resolvedUrlCache.set(cacheKey, result);
  persistRtallyDiskCache();
  return result;
}

async function getRtallyMediaInfo(slug, { se = 1, ep = 1 } = {}) {
  const doc = await getRtallyPostBySlug(slug, false);
  const seNum = parseInt(se, 10) || 1;
  const epNum = parseInt(ep, 10) || 1;

  // Probe all resolutions in parallel & include ONLY resolutions that have working CDN mirrors
  const probed = await Promise.all((doc.resolutions || []).map(async (r) => {
    const label = r >= 2160 ? '2160p' : `${r}p`;
    const cacheKey = `${doc.slug}:s${seNum}:e${epNum}:q${r}`;
    const cached = resolvedUrlCache.get(cacheKey);
    if (cached && cached.candidates && cached.candidates.length > 0) {
      return {
        resolution: r,
        label,
        sizeText: cached.sizeText || (r >= 2160 ? '4K UHD' : (r >= 1080 ? 'FHD' : (r >= 720 ? 'HD' : 'SD'))),
        sizeBytes: cached.sizeBytes || 0,
        working: true
      };
    }
    try {
      const resData = await resolvePlayableStreams(doc.slug, { q: r, se: seNum, ep: epNum, force: false });
      if (resData && Array.isArray(resData.candidates) && resData.candidates.length > 0) {
        return {
          resolution: r,
          label,
          sizeText: resData.sizeText || (r >= 2160 ? '4K UHD' : (r >= 1080 ? 'FHD' : (r >= 720 ? 'HD' : 'SD'))),
          sizeBytes: resData.sizeBytes || 0,
          working: true
        };
      }
    } catch (_) {}
    return null;
  }));

  const workingQualities = probed.filter(Boolean).sort((a, b) => a.resolution - b.resolution);
  const fallbackQualities = workingQualities.length > 0
    ? workingQualities
    : (doc.resolutions || []).map(r => ({
      resolution: r,
      label: r >= 2160 ? '2160p' : `${r}p`,
      sizeText: r >= 2160 ? '4K UHD' : (r >= 1080 ? 'FHD' : (r >= 720 ? 'HD' : 'SD')),
      sizeBytes: 0
    }));

  return {
    success: true,
    slug: doc.slug,
    title: doc.title,
    isSeries: doc.isSeries,
    qualities: fallbackQualities
  };
}

function probeAndOpenUpstream(upstreamUrl, reqHeaders = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const parsed = new URL(upstreamUrl);
    const isHttp = parsed.protocol === 'http:';
    const mod = isHttp ? http : https;
    const headers = {
      'User-Agent': DEFAULT_HEADERS['User-Agent'],
      'Accept': '*/*'
    };
    if (reqHeaders.range) headers['Range'] = reqHeaders.range;

    const req = mod.request(upstreamUrl, {
      method,
      headers,
      agent: isHttp ? rtallyHttpAgent : rtallyHttpsAgent,
      timeout: 7000,
      rejectUnauthorized: false
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, upstreamUrl).toString();
        probeAndOpenUpstream(nextUrl, reqHeaders, method).then(resolve).catch(reject);
        return;
      }
      resolve(res);
    });
    req.on('timeout', () => { req.destroy(new Error('Upstream timeout')); });
    req.on('error', reject);
    req.end();
  });
}

async function openWorkingUpstreamStream(slug, opts = {}, reqHeaders = {}, method = 'GET') {
  const requestedQ = parseInt(opts.q, 10) || 720;
  let info = null;
  let lastErr = null;

  try {
    info = await resolvePlayableStreams(slug, { ...opts, force: false });
  } catch (e) {
    lastErr = e;
    // Automatic quality fallback: if requested resolution has no active CDN mirrors, try nearest working resolution
    try {
      const doc = await getRtallyPostBySlug(slug, false);
      const others = (doc.resolutions || [])
        .filter(r => r !== requestedQ)
        .sort((a, b) => Math.abs(a - requestedQ) - Math.abs(b - requestedQ));
      for (const altQ of others) {
        try {
          info = await resolvePlayableStreams(slug, { ...opts, q: altQ, force: false });
          if (info && info.candidates && info.candidates.length > 0) break;
        } catch (_) {}
      }
    } catch (_) {}
  }

  if (!info || !info.candidates || info.candidates.length === 0) {
    throw lastErr || new Error('No active CDN streams resolved; please retry.');
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const candidateUrl of info.candidates) {
      try {
        const upRes = await probeAndOpenUpstream(candidateUrl, reqHeaders, method);
        if (upRes.statusCode >= 200 && upRes.statusCode < 400) {
          return { upRes, info, usedUrl: candidateUrl };
        }
        upRes.resume();
      } catch (_) {}
    }
    // If all cached candidates failed (expired token!), force fresh re-resolve once!
    if (pass === 0) {
      try {
        info = await resolvePlayableStreams(slug, { ...opts, q: info.resolution, force: true });
      } catch (_) {
        break;
      }
    }
  }
  throw new Error('All resolved CDN mirrors returned error; please retry.');
}

module.exports = {
  fetchRtallyFeed,
  searchRtally,
  getRtallyPostBySlug,
  resolvePlayableStreams,
  getRtallyMediaInfo,
  openWorkingUpstreamStream,
  isHubOrVCloudLink,
  resolveSingleHostUrl
};
