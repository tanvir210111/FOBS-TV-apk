const axios = require('axios');
const fs = require('fs');
const path = require('path');

const KDM_API_BASE = 'https://kdramasmaza.net/wp-json/wp/v2';
const STREAM_CACHE_FILE = path.join(__dirname, '..', 'data', 'kdramasmaza_stream_cache.json');
const STREAM_CACHE_TTL_MS = 45 * 60 * 1000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

let _feedCache = { items: [], timestamp: 0, filter: '' };
let _streamCache = {};
try {
  if (fs.existsSync(STREAM_CACHE_FILE)) {
    _streamCache = JSON.parse(fs.readFileSync(STREAM_CACHE_FILE, 'utf8')) || {};
  }
} catch (_) { _streamCache = {}; }

function saveStreamCache() {
  try {
    fs.writeFileSync(STREAM_CACHE_FILE, JSON.stringify(_streamCache, null, 2), 'utf8');
  } catch (_) {}
}

function decodeHtml(str = '') {
  return String(str || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function parseTitleMeta(rawTitle = '') {
  const decoded = decodeHtml(rawTitle).trim();
  const isHindi = /\bhindi\b/i.test(decoded);
  const isUrdu = !isHindi && /\burdu\b/i.test(decoded);
  const isBangla = /\bbangla|bengali\b/i.test(decoded);

  let industry = 'Korean';
  if (/turkish/i.test(decoded)) industry = 'Turkish';
  else if (/chinese/i.test(decoded)) industry = 'Chinese';
  else if (/japanese/i.test(decoded)) industry = 'Japanese';
  else if (/thai\b/i.test(decoded)) industry = 'Thai';

  const seMatch = decoded.match(/\b(?:Season|S)\s*0?(\d+)\b/i) || decoded.match(/\bPart\s*0?(\d+)\b/i);
  const seasonNumber = seMatch ? (parseInt(seMatch[1], 10) || 1) : 1;

  // Clean display title
  let clean = decoded
    .replace(/\s*[–—-]\s*(?:Complete|All\s*Episodes|Episode\s*\d+[^–—]*|Ep\s*\d+[^–—]*|KDramas\s*Maza).*$/i, '')
    .replace(/\s*[–—-]\s*KDramas\s*Maza.*$/i, '')
    .replace(/\[(?:Korean|Turkish|Chinese|Japanese|Thai)\s*Drama\]/gi, '')
    .replace(/\bin\s+(?:Urdu\s*Hindi|Hindi\s*Urdu|Hindi|Urdu)\s*Dubbed\b/gi, '')
    .replace(/\bAll\s*Parts\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isHindi && !/\[hindi\]/i.test(clean)) clean = `${clean} [Hindi]`;
  else if (isUrdu && !/\[urdu\]/i.test(clean)) clean = `${clean} [Urdu]`;

  return {
    rawTitle: decoded,
    title: clean || decoded,
    industry,
    isHindi,
    isUrdu,
    isBangla,
    seasonNumber,
    isSeries: /drama|season|episode|ep\s*\d+|\bs\d+\b|complete/i.test(decoded)
  };
}

function extractArchiveUrls(html = '') {
  const urls = [];
  const seen = new Set();
  const re = /href=["'](https?:\/\/kdramasmaza\.com\.pk\/[^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const u = m[1];
    if (!seen.has(u)) {
      seen.add(u);
      urls.push(u);
    }
  }
  return urls;
}

function extractPosterFromWp(post) {
  try {
    const media = post?._embedded?.['wp:featuredmedia']?.[0];
    if (media?.source_url) return media.source_url;
  } catch (_) {}
  const html = post?.content?.rendered || '';
  const m = html.match(/<img[^>]+src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return m ? m[1] : '';
}

function mapWpPostSummary(post) {
  const meta = parseTitleMeta(post?.title?.rendered || '');
  const html = post?.content?.rendered || '';
  const archiveUrls = extractArchiveUrls(html);
  const poster = extractPosterFromWp(post);
  const slug = String(post?.slug || '').trim();
  const desc = decodeHtml(String(post?.excerpt?.rendered || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const yrM = String(post?.date || '').match(/^(\d{4})/);

  return {
    id: `kdm-${meta.isSeries ? 's' : 'm'}-${slug}`,
    kdmSlug: slug,
    slug,
    source: 'kdramasmaza',
    sourceUrl: post?.link || `https://kdramasmaza.net/${slug}/`,
    wpId: post?.id,
    title: meta.title,
    rawTitle: meta.rawTitle,
    year: yrM ? yrM[1] : '2026',
    rating: '8.2',
    poster,
    backdrop: poster,
    description: desc,
    industry: meta.industry,
    category: meta.isSeries
      ? `${meta.industry}${meta.isHindi || meta.isUrdu ? ' (Dubbed)' : ''} Series`
      : `${meta.industry}${meta.isHindi || meta.isUrdu ? ' (Dubbed)' : ''} Movies`,
    isHindi: meta.isHindi,
    isUrdu: meta.isUrdu,
    isBangla: meta.isBangla,
    isSeries: meta.isSeries,
    seasonNumber: meta.seasonNumber,
    audioSummary: meta.isHindi ? 'Hindi Dub' : (meta.isUrdu ? 'Urdu Dub' : 'Original'),
    qualities: ['720p', '1080p'],
    archiveUrls,
    updatedAt: post?.modified || post?.date || new Date().toISOString()
  };
}

async function fetchArchiveEpisodes(archiveUrl) {
  try {
    const res = await axios.get(archiveUrl, {
      headers: { 'User-Agent': UA, Accept: 'text/html' },
      timeout: 12000
    });
    const html = String(res.data || '');
    const titleM = html.match(/<title>([^<]+)<\/title>/i);
    const pageTitle = decodeHtml(titleM ? titleM[1] : '');

    // Extract labeled links: <span class="ep-no">Episode 01</span> ... href="https://gdflix.vip/file/..."
    const epLinks = [];
    const blockRe = /<span[^>]*class=["'][^"']*ep-no[^"']*["'][^>]*>([^<]+)<\/span>[\s\S]{0,600}?href=["'](https?:\/\/(?:gdflix\.vip|new\d*\.gdflix\.io)\/file\/[^"']+)["']/gi;
    let m;
    while ((m = blockRe.exec(html)) !== null) {
      const label = decodeHtml(m[1]).trim();
      const gdUrl = m[2].trim();
      const epM = label.match(/(?:Episode|Ep)\s*0*(\d+)/i);
      const qM = label.match(/(\d{3,4})p/i);
      const resNum = qM ? parseInt(qM[1], 10) : (/\b1080\b/i.test(pageTitle) ? 1080 : 720);
      if (epM) {
        epLinks.push({ episodeNumber: parseInt(epM[1], 10), resolution: resNum, label, url: gdUrl, isZip: false });
      } else {
        // Might be a batch zip or single movie quality
        const isZip = /zip|batch|\d+\s*gb/i.test(label + ' ' + pageTitle);
        epLinks.push({ episodeNumber: 0, resolution: resNum, label, url: gdUrl, isZip });
      }
    }

    // Fallback: any gdflix.vip/file/... if ep-no wasn't matched
    if (epLinks.length === 0) {
      const gdRe = /href=["'](https?:\/\/(?:gdflix\.vip|new\d*\.gdflix\.io)\/file\/[^"']+)["']/gi;
      let idx = 1;
      while ((m = gdRe.exec(html)) !== null) {
        epLinks.push({ episodeNumber: idx++, resolution: 720, label: `Part ${idx - 1}`, url: m[1], isZip: false });
      }
    }
    return { archiveUrl, pageTitle, items: epLinks };
  } catch (err) {
    return { archiveUrl, pageTitle: '', items: [], error: err.message };
  }
}

async function fetchFeed({ filter = 'latest', limit = 30, force = false } = {}) {
  const now = Date.now();
  if (!force && _feedCache.items.length > 0 && _feedCache.filter === filter && (now - _feedCache.timestamp) < 180000) {
    return { success: true, items: _feedCache.items };
  }
  const perPage = Math.min(40, Math.max(10, parseInt(limit, 10) || 24));
  let searchParam = '';
  if (filter === 'korean') searchParam = '&search=Korean+Drama';
  else if (filter === 'turkish') searchParam = '&search=Turkish+Drama';
  else if (filter === 'chinese') searchParam = '&search=Chinese+Drama';

  const url = `${KDM_API_BASE}/posts?per_page=${perPage}&_embed=1${searchParam}`;
  const res = await axios.get(url, { headers: { 'User-Agent': UA }, timeout: 15000 });
  const posts = Array.isArray(res.data) ? res.data : [];
  const mapped = posts.map(mapWpPostSummary).filter(x => x.archiveUrls.length > 0);
  _feedCache = { items: mapped, timestamp: now, filter };
  return { success: true, items: mapped };
}

async function search(query = '') {
  const q = String(query || '').trim();
  if (!q) return fetchFeed({ filter: 'latest', force: true });

  // Direct URL paste support
  if (/kdramasmaza\.net\//i.test(q)) {
    const post = await getPostBySlug(q, true);
    return { success: true, items: [post] };
  }

  const url = `${KDM_API_BASE}/posts?search=${encodeURIComponent(q)}&per_page=25&_embed=1`;
  const res = await axios.get(url, { headers: { 'User-Agent': UA }, timeout: 15000 });
  const posts = Array.isArray(res.data) ? res.data : [];
  return { success: true, items: posts.map(mapWpPostSummary).filter(x => x.archiveUrls.length > 0) };
}

async function getPostBySlug(slugOrUrl, resolveEpisodes = true) {
  let slug = String(slugOrUrl || '').trim();
  const urlM = slug.match(/kdramasmaza\.net\/([^/?#]+)/i);
  if (urlM) slug = urlM[1];
  slug = slug.replace(/^\/+|\/+$/g, '');

  const res = await axios.get(`${KDM_API_BASE}/posts?slug=${encodeURIComponent(slug)}&_embed=1`, {
    headers: { 'User-Agent': UA },
    timeout: 15000
  });
  const post = Array.isArray(res.data) ? res.data[0] : null;
  if (!post) throw new Error(`KDramasMaza post not found: ${slug}`);

  const summary = mapWpPostSummary(post);
  if (!resolveEpisodes) return summary;

  // Fetch archive pages in parallel (up to 12 archives)
  const archives = await Promise.all(summary.archiveUrls.slice(0, 12).map(u => fetchArchiveEpisodes(u)));
  const epMap = new Map();
  const nonZipFallback = [];

  for (const arc of archives) {
    for (const it of arc.items) {
      if (it.episodeNumber > 0) {
        if (!epMap.has(it.episodeNumber)) {
          epMap.set(it.episodeNumber, { episodeNumber: it.episodeNumber, sources: {} });
        }
        const epEntry = epMap.get(it.episodeNumber);
        const rKey = String(it.resolution || 720);
        if (!epEntry.sources[rKey]) epEntry.sources[rKey] = [];
        if (!epEntry.sources[rKey].includes(it.url)) epEntry.sources[rKey].push(it.url);
      } else if (!it.isZip) {
        nonZipFallback.push(it);
      }
    }
  }

  let episodes = [...epMap.values()].sort((a, b) => a.episodeNumber - b.episodeNumber);
  if (episodes.length === 0 && nonZipFallback.length > 0) {
    // Movie or single-file release
    const movieSources = {};
    for (const f of nonZipFallback) {
      const k = String(f.resolution || 720);
      if (!movieSources[k]) movieSources[k] = [];
      movieSources[k].push(f.url);
    }
    summary.isSeries = false;
    summary.movieSources = movieSources;
    summary.resolutions = Object.keys(movieSources).map(Number).sort((a, b) => a - b);
    summary.qualities = summary.resolutions.map(r => (r >= 2160 ? '2160p' : `${r}p`));
    summary.episodesCount = 1;
    summary.episodes = [];
    return summary;
  }

  // Fallback if only batch zips existed (still expose as episodes/sources so user knows)
  if (episodes.length === 0 && archives.length > 0 && archives[0].items.length > 0) {
    const firstNonZipOrAny = archives.flatMap(a => a.items).slice(0, 10);
    episodes = firstNonZipOrAny.map((it, i) => ({
      episodeNumber: i + 1,
      sources: { [String(it.resolution || 720)]: [it.url] }
    }));
  }

  const allRes = new Set();
  episodes.forEach(ep => Object.keys(ep.sources || {}).forEach(r => allRes.add(parseInt(r, 10))));
  const resSorted = [...allRes].filter(n => !isNaN(n)).sort((a, b) => a - b);

  summary.episodes = episodes;
  summary.episodesCount = episodes.length;
  summary.resolutions = resSorted.length > 0 ? resSorted : [720];
  summary.qualities = summary.resolutions.map(r => (r >= 2160 ? '2160p' : `${r}p`));
  return summary;
}

async function resolveGdflixUrl(gdUrl, forceRefresh = false) {
  const key = String(gdUrl || '').trim();
  const cached = _streamCache[key];
  if (!forceRefresh && cached && cached.url && (Date.now() - cached.ts) < STREAM_CACHE_TTL_MS) {
    return cached;
  }

  const res = await axios.get(key, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    timeout: 15000
  });
  const html = String(res.data || '');
  const titleM = html.match(/<title>([^<]+)<\/title>/i);
  const rawTitle = decodeHtml(titleM ? titleM[1] : '').replace(/^GDFlix\s*\|\s*/i, '').trim();
  const isZipFile = /\.zip$/i.test(rawTitle);

  // 1. Direct Cloudflare R2 link (inside page or fastcdn-dl.pages.dev/?url=...)
  const r2DirectM = html.match(/https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^\s"'<>]+/i);
  if (r2DirectM && !isZipFile) {
    const out = { url: r2DirectM[0], filename: rawTitle || 'video.mkv', host: 'r2', ts: Date.now() };
    _streamCache[key] = out;
    saveStreamCache();
    return out;
  }

  const fastCdnM = html.match(/https:\/\/fastcdn-dl\.pages\.dev\/\?url=([^"'<>\s]+)/i);
  if (fastCdnM && !isZipFile) {
    try {
      const decoded = decodeURIComponent(fastCdnM[1]);
      if (/^https?:\/\//i.test(decoded)) {
        const out = { url: decoded, filename: rawTitle || 'video.mkv', host: 'fastcdn', ts: Date.now() };
        _streamCache[key] = out;
        saveStreamCache();
        return out;
      }
    } catch (_) {}
  }

  // 2. Pixeldrain direct file API (/u/<id> -> /api/file/<id>)
  const pdM = html.match(/https?:\/\/pixeldrain\.(?:dev|com|net)\/u\/([a-zA-Z0-9]+)/i);
  if (pdM && pdM[1] && !isZipFile) {
    const pdUrl = `https://pixeldrain.dev/api/file/${pdM[1]}`;
    const out = { url: pdUrl, filename: rawTitle || 'video.mkv', host: 'pixeldrain', ts: Date.now() };
    _streamCache[key] = out;
    saveStreamCache();
    return out;
  }

  // 3. Fallback: /cflare/... or /cloud/... on GDFlix
  const baseOriginM = (res.request?.res?.responseUrl || key).match(/^(https?:\/\/[^/]+)/i);
  const origin = baseOriginM ? baseOriginM[1] : 'https://new12.gdflix.io';
  const cfPathM = html.match(/href=["'](\/(?:cflare|cloud)\/[^"']+)["']/i);
  if (cfPathM && cfPathM[1]) {
    const cfRes = await axios.get(`${origin}${cfPathM[1]}`, {
      headers: { 'User-Agent': UA, Referer: key },
      timeout: 15000
    });
    const cfHtml = String(cfRes.data || '');
    const workerM = cfHtml.match(/href=["'](https:\/\/(?:cloud-dl\.[^"']+\.workers\.dev|quick\.cloudpaglu\.site)\/[^"']+)["']/i);
    if (workerM && workerM[1]) {
      const out = { url: workerM[1], filename: rawTitle || 'video.mkv', host: 'cflare', ts: Date.now() };
      _streamCache[key] = out;
      saveStreamCache();
      return out;
    }
  }

  // If R2/Pixeldrain existed even on a zip, return Pixeldrain/R2 as last resort
  if (r2DirectM) return { url: r2DirectM[0], filename: rawTitle, host: 'r2', ts: Date.now() };
  if (pdM && pdM[1]) return { url: `https://pixeldrain.dev/api/file/${pdM[1]}`, filename: rawTitle, host: 'pixeldrain', ts: Date.now() };

  throw new Error('No playable stream found in GDFlix link');
}

async function getStreamMediaInfo(slug, { se = 1, ep = 1, q = 720, forceRefresh = false } = {}) {
  const post = await getPostBySlug(slug, true);
  let targetGdUrl = '';
  let chosenRes = parseInt(q, 10) || 720;

  if (!post.isSeries && post.movieSources) {
    const keys = Object.keys(post.movieSources).map(Number).sort((a, b) => a - b);
    chosenRes = keys.includes(chosenRes) ? chosenRes : (keys[0] || 720);
    targetGdUrl = post.movieSources[String(chosenRes)]?.[0] || '';
  } else {
    const epNum = parseInt(ep, 10) || 1;
    const epObj = (post.episodes || []).find(e => e.episodeNumber === epNum) || (post.episodes || [])[0];
    if (!epObj) throw new Error(`Episode ${epNum} not found for ${slug}`);
    const keys = Object.keys(epObj.sources || {}).map(Number).sort((a, b) => a - b);
    chosenRes = keys.includes(chosenRes) ? chosenRes : (keys[0] || 720);
    targetGdUrl = epObj.sources[String(chosenRes)]?.[0] || '';
  }

  if (!targetGdUrl) throw new Error(`No GDFlix URL found for ${slug} E${ep}`);
  const resolved = await resolveGdflixUrl(targetGdUrl, forceRefresh);
  return {
    url: resolved.url,
    filename: resolved.filename,
    resolution: chosenRes,
    host: resolved.host,
    title: post.title,
    gdflixUrl: targetGdUrl
  };
}

async function openWorkingUpstreamStream(slug, { se = 1, ep = 1, q = 720 } = {}, { range = '' } = {}) {
  const https = require('https');
  const http = require('http');
  const streamAgent = new https.Agent({ keepAlive: true, family: 4, rejectUnauthorized: false, timeout: 60000 });

  const openOnce = (targetUrl) => new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const mod = parsed.protocol === 'http:' ? http : https;
    const headers = { 'User-Agent': UA, 'Accept': '*/*' };
    if (range) headers['Range'] = range;
    const req = mod.request(targetUrl, {
      method: 'GET',
      headers,
      agent: parsed.protocol === 'https:' ? streamAgent : undefined,
      timeout: 18000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        return openOnce(nextUrl).then(resolve, reject);
      }
      resolve(res);
    });
    req.on('timeout', () => { req.destroy(new Error('Upstream timeout')); });
    req.on('error', reject);
    req.end();
  });

  // Attempt 1: cached or fresh
  let info = await getStreamMediaInfo(slug, { se, ep, q, forceRefresh: false });
  let upRes = null;
  try {
    upRes = await openOnce(info.url);
    if (upRes.statusCode >= 400) {
      upRes.destroy();
      upRes = null;
    }
  } catch (_) {
    upRes = null;
  }

  // Attempt 2: Auto-renew! Bypass cache & re-resolve fresh R2/Pixeldrain/cflare token
  if (!upRes) {
    if (info.gdflixUrl) delete _streamCache[info.gdflixUrl];
    info = await getStreamMediaInfo(slug, { se, ep, q, forceRefresh: true });
    upRes = await openOnce(info.url);
    if (upRes.statusCode >= 400) {
      const code = upRes.statusCode;
      upRes.destroy();
      throw new Error(`Upstream returned HTTP ${code} after auto-renew`);
    }
  }

  return { upRes, info, usedUrl: info.url };
}

module.exports = {
  fetchFeed,
  search,
  getPostBySlug,
  resolveGdflixUrl,
  getStreamMediaInfo,
  openWorkingUpstreamStream
};
