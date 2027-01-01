const axios = require('axios');
const fs = require('fs');
const path = require('path');
const rtallyService = require('./rtallyService');

const KDM_API_BASE = 'https://kdramasmaza.net/wp-json/wp/v2';
const STREAM_CACHE_FILE = path.join(__dirname, '..', 'data', 'kdramasmaza_stream_cache.json');
const STREAM_CACHE_TTL_MS = 45 * 60 * 1000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

let _feedCache = { items: [], timestamp: 0, filter: '' };
const _postCache = new Map();
const _resolvedEpCache = new Map();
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
  else if (/philippine|filipino/i.test(decoded)) industry = 'Philippines';
  else if (/pakistani/i.test(decoded)) industry = 'Pakistan';

  const seMatch = decoded.match(/\b(?:Season|S)\s*0?(\d+)\b/i) || decoded.match(/\bPart\s*0?(\d+)\b/i);
  const seasonNumber = seMatch ? (parseInt(seMatch[1], 10) || 1) : 1;

  // Clean display title
  let clean = decoded
    .replace(/\s*[–—-]\s*(?:Complete|All\s*Episodes|Episode\s*\d+[^–—]*|Ep\s*\d+[^–—]*|KDramas\s*Maza).*$/i, '')
    .replace(/\s*[–—-]\s*KDramas\s*Maza.*$/i, '')
    .replace(/\[(?:Korean|Turkish|Chinese|Japanese|Thai|Philippines?|Filipino|Pakistani)\s*Drama\]/gi, '')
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
  const re = /<a[^>]+href=["'](https?:\/\/kdramasmaza\.com\.pk\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const u = m[1];
    const linkText = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).trim();
    const ctxStart = Math.max(0, m.index - 180);
    const ctx = decodeHtml(html.slice(ctxStart, m.index + m[0].length).replace(/<[^>]+>/g, ' '));
    const resM = (linkText + ' ' + ctx).match(/\b(480|720|1080|2160)p\b/i);
    if (!seen.has(u)) {
      seen.add(u);
      urls.push({ url: u, hintRes: resM ? parseInt(resM[1], 10) : 0, hintText: linkText });
    }
  }
  if (urls.length === 0) {
    const simpleRe = /href=["'](https?:\/\/kdramasmaza\.com\.pk\/[^"']+)["']/gi;
    while ((m = simpleRe.exec(html)) !== null) {
      if (!seen.has(m[1])) {
        seen.add(m[1]);
        urls.push({ url: m[1], hintRes: 0, hintText: '' });
      }
    }
  }
  return urls;
}

function cleanPublicFilename(rawName = '', fallbackTitle = 'FOBS_TV') {
  const base = String(rawName || '')
    .replace(/\.by\.kdramasdekho\.com/gi, '')
    .replace(/kdramasdekho\.com/gi, '')
    .replace(/kdramasmaza(?:\.net|\.com\.pk)?/gi, '')
    .replace(/\[[^\]]*(?:kdramas|dekho|maza)[^\]]*\]/gi, '')
    .replace(/\.+/g, '.')
    .replace(/\._+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .trim();
  if (!base || base.length < 5) {
    return `${String(fallbackTitle || 'FOBS_TV').replace(/[^a-zA-Z0-9_-]+/g, '_')}_FOBS_TV.mkv`;
  }
  if (!/fobs/i.test(base)) {
    return base.replace(/(\.(?:mkv|mp4|avi|webm))$/i, '_FOBS_TV$1');
  }
  return base;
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

async function fetchArchiveEpisodes(archiveEntry) {
  const archiveUrl = typeof archiveEntry === 'string' ? archiveEntry : archiveEntry.url;
  const hintRes = typeof archiveEntry === 'object' ? (archiveEntry.hintRes || 0) : 0;
  try {
    const res = await axios.get(archiveUrl, {
      headers: { 'User-Agent': UA, Accept: 'text/html' },
      timeout: 12000
    });
    const html = String(res.data || '');
    const titleM = html.match(/<title>([^<]+)<\/title>/i);
    const pageTitle = decodeHtml(titleM ? titleM[1] : '');
    const h1M = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    const pageHeading = decodeHtml(h1M ? h1M[1] : '');
    const pageResM = (pageTitle + ' ' + pageHeading).match(/\b(480|720|1080|2160)p\b/i);
    const defaultRes = hintRes || (pageResM ? parseInt(pageResM[1], 10) : 720);

    // Extract any subtitles (.srt / .vtt) if linked on archive
    const captions = [];
    const subRe = /href=["'](https?:\/\/[^"']+\.(?:srt|vtt)(?:\?[^"']*)?)["']/gi;
    let sm;
    while ((sm = subRe.exec(html)) !== null) {
      captions.push({ lang: 'English', label: 'English Sub', url: sm[1] });
    }

    // Extract labeled links:
    // Pattern A: <span class="ep-no">Episode 01</span> ... ALL href="(gdflix|hubcloud|vcloud)..." in that row
    const epLinks = [];
    const seenUrls = new Set();
    const hostPat = '(?:gdflix\\.vip|new\\d*\\.gdflix\\.io|hubcloud\\.[a-z0-9.]+|vcloud\\.[a-z0-9.]+|hubdrive\\.[a-z0-9.]+)';
    const rowRe = /<span[^>]*class=["'][^"']*ep-no[^"']*["'][^>]*>([^<]+)<\/span>([\s\S]*?)(?=<span[^>]*class=["'][^"']*ep-no|<\/section|$)/gi;
    const rowLinkRe = new RegExp(`href=["'](https?:\\/\\/${hostPat}\\/[^"']+)["']`, 'gi');
    let m;
    while ((m = rowRe.exec(html)) !== null) {
      const label = decodeHtml(m[1]).trim();
      const rowBody = String(m[2] || '').slice(0, 1200);
      const isRangeBatch = /(?:Episode|Ep|E)\s*0*\d+\s*[-–~]+\s*0*\d+/i.test(label) || /\b(zip|batch)\b/i.test(label + ' ' + pageTitle);
      const epM = !isRangeBatch ? label.match(/(?:Episode|Ep)\s*0*(\d+)/i) : null;
      const qM = label.match(/(\d{3,4})p/i);
      const resNum = qM ? parseInt(qM[1], 10) : defaultRes;
      const rowUrls = [];
      let lm;
      rowLinkRe.lastIndex = 0;
      while ((lm = rowLinkRe.exec(rowBody)) !== null) {
        const u = lm[1].trim();
        if (!seenUrls.has(u)) {
          seenUrls.add(u);
          rowUrls.push(u);
        }
      }
      // Prefer GDFlix mirrors before HubCloud/VCloud for faster multi-CDN resolution
      rowUrls.sort((a, b) => (/gdflix/i.test(b) ? 1 : 0) - (/gdflix/i.test(a) ? 1 : 0));
      for (const targetUrl of rowUrls) {
        if (epM) {
          epLinks.push({ episodeNumber: parseInt(epM[1], 10), resolution: resNum, label, url: targetUrl, isZip: false });
        } else {
          const isZip = isRangeBatch || /\d+\s*gb/i.test(label + ' ' + pageTitle);
          epLinks.push({ episodeNumber: 0, resolution: resNum, label, url: targetUrl, isZip });
        }
      }
    }

    // Pattern B: <a href="(gdflix|hubcloud|vcloud)...">...<button>Episode 01</button>...</a>
    if (epLinks.length === 0) {
      const anchorRe = new RegExp(`<a[^>]+href=["'](https?:\\/\\/${hostPat}\\/[^"']+)["'][^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
      while ((m = anchorRe.exec(html)) !== null) {
        const targetUrl = m[1].trim();
        if (seenUrls.has(targetUrl)) continue;
        seenUrls.add(targetUrl);
        const label = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        const isRangeBatch = /(?:Episode|Ep|E)\s*0*\d+\s*[-–~]+\s*0*\d+/i.test(label) || /\b(zip|batch)\b/i.test(label + ' ' + pageTitle);
        const epM = !isRangeBatch ? label.match(/(?:Episode|Ep)\s*0*(\d+)/i) : null;
        const qM = label.match(/(\d{3,4})p/i);
        const resNum = qM ? parseInt(qM[1], 10) : defaultRes;
        if (epM) {
          epLinks.push({ episodeNumber: parseInt(epM[1], 10), resolution: resNum, label, url: targetUrl, isZip: false });
        } else {
          const isZip = isRangeBatch || /\d+\s*gb/i.test(label + ' ' + pageTitle);
          epLinks.push({ episodeNumber: 0, resolution: resNum, label, url: targetUrl, isZip });
        }
      }
    }

    if (epLinks.length === 0) {
      const gdRe = new RegExp(`href=["'](https?:\\/\\/${hostPat}\\/[^"']+)["']`, 'gi');
      let idx = 1;
      while ((m = gdRe.exec(html)) !== null) {
        if (!seenUrls.has(m[1])) {
          seenUrls.add(m[1]);
          epLinks.push({ episodeNumber: 0, resolution: defaultRes, label: `Link ${idx++}`, url: m[1], isZip: /zip|batch/i.test(pageTitle) });
        }
      }
    }
    return { archiveUrl, pageTitle, items: epLinks, captions };
  } catch (err) {
    return { archiveUrl, pageTitle: '', items: [], captions: [], error: err.message };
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

async function getPostBySlug(slugOrUrl, resolveEpisodes = true, forceRefresh = false) {
  let slug = String(slugOrUrl || '').trim();
  const urlM = slug.match(/kdramasmaza\.net\/([^/?#]+)/i);
  if (urlM) slug = urlM[1];
  slug = slug.replace(/^\/+|\/+$/g, '');

  const cacheKey = `post|${slug}|${resolveEpisodes ? '1' : '0'}`;
  let cachedPost = _postCache.get(cacheKey);
  if (!forceRefresh && !cachedPost) {
    try {
      const disk = JSON.parse(fs.readFileSync(STREAM_CACHE_FILE, 'utf8')) || {};
      if (disk[cacheKey] && (Date.now() - disk[cacheKey].ts) < 30 * 60 * 1000) {
        cachedPost = disk[cacheKey];
        _postCache.set(cacheKey, cachedPost);
      }
    } catch (_) {}
  }
  if (!forceRefresh && cachedPost && (Date.now() - cachedPost.ts) < 30 * 60 * 1000) {
    return cachedPost.data;
  }

  const res = await axios.get(`${KDM_API_BASE}/posts?slug=${encodeURIComponent(slug)}&_embed=1`, {
    headers: { 'User-Agent': UA },
    timeout: 15000
  });
  const post = Array.isArray(res.data) ? res.data[0] : null;
  if (!post) throw new Error(`KDramasMaza post not found: ${slug}`);

  const summary = mapWpPostSummary(post);
  if (!resolveEpisodes) return summary;

  // Fetch archive pages in parallel (up to 20 archives so all resolutions & episodes are included)
  const archives = await Promise.all(summary.archiveUrls.slice(0, 20).map(u => fetchArchiveEpisodes(u)));
  const epMap = new Map();
  const nonZipFallback = [];
  const allCaptions = [];
  for (const arc of archives) {
    if (Array.isArray(arc.captions) && arc.captions.length > 0) allCaptions.push(...arc.captions);
  }
  summary.captions = allCaptions;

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
  const postEntry = { data: summary, ts: Date.now() };
  _postCache.set(cacheKey, postEntry);
  _streamCache[cacheKey] = postEntry;
  saveStreamCache();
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

  // 3. Fallback: /cflare/... or /cloud/... on GDFlix (strip HTML comments first so commented /cflare/ is skipped)
  const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, '');
  const baseOriginM = (res.request?.res?.responseUrl || key).match(/^(https?:\/\/[^/]+)/i);
  const origin = baseOriginM ? baseOriginM[1] : 'https://new12.gdflix.io';
  const cfPathM = cleanHtml.match(/href=["'](\/(?:cflare|cloud)\/[^"']+)["']/i) || html.match(/href=["'](\/(?:cflare|cloud)\/[^"']+)["']/i);
  if (cfPathM && cfPathM[1]) {
    const cfPageUrl = `${origin}${cfPathM[1]}`;
    const workerRx = /href=["'](https:\/\/(?:cloud-dl\.[^"']+\.workers\.dev|quick\.cloudpaglu\.site)\/[^"']+)["']/i;
    const cfRes = await axios.get(cfPageUrl, {
      headers: { 'User-Agent': UA, Referer: key },
      timeout: 15000
    });
    let cfHtml = String(cfRes.data || '');
    let workerM = cfHtml.match(workerRx);

    if (!workerM) {
      const keyM = cfHtml.match(/formData\.append\(\s*["']key["']\s*,\s*["']([^"']+)["']\s*\)/i);
      if (keyM && keyM[1]) {
        try {
          const originHost = origin.replace(/^https?:\/\//i, '');
          const fd = new FormData();
          fd.append('action', 'cloud');
          fd.append('key', keyM[1]);
          fd.append('action_token', '');
          const postRes = await fetch(cfPageUrl, {
            method: 'POST',
            headers: { 'User-Agent': UA, 'x-token': originHost, Referer: cfPageUrl },
            body: fd
          });
          const postData = await postRes.json().catch(() => null);
          if (postData && postData.url) {
            const nextUrl = postData.url.startsWith('http') ? postData.url : `${origin}${postData.url}`;
            if (/workers\.dev|cloudpaglu\.site/i.test(nextUrl)) {
              workerM = [nextUrl, nextUrl];
            } else {
              // Trigger upload & poll cfPageUrl briefly up to 4 times (2.5s each)
              await fetch(nextUrl, { headers: { 'User-Agent': UA, Referer: cfPageUrl } }).catch(() => {});
              for (let attempt = 0; attempt < 4 && !workerM; attempt++) {
                await new Promise(r => setTimeout(r, 2500));
                const pollRes = await axios.get(cfPageUrl, {
                  headers: { 'User-Agent': UA, Referer: key },
                  timeout: 12000
                });
                cfHtml = String(pollRes.data || '');
                workerM = cfHtml.match(workerRx);
              }
            }
          }
        } catch (_) {}
      }
    }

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

async function resolveAnySourceUrl(targetUrl, forceRefresh = false) {
  if (rtallyService.isHubOrVCloudLink(targetUrl)) {
    const key = String(targetUrl || '').trim();
    const cached = _streamCache[key];
    if (!forceRefresh && cached && cached.url && Array.isArray(cached.urls) && (Date.now() - cached.ts) < STREAM_CACHE_TTL_MS) {
      return cached;
    }
    const res = await rtallyService.resolveSingleHostUrl(key);
    const list = (res?.candidates || res?.urls || []).map(c => (typeof c === 'string' ? c : c?.url)).filter(Boolean);
    const nonZip = list.filter(u => !/\.zip\b/i.test(u));
    const ordered = nonZip.length > 0 ? nonZip : list;
    const best = ordered[0];
    if (!best) throw new Error('No playable stream found in HubCloud link');
    const out = { url: best, urls: ordered, filename: res.filename || 'video.mkv', host: 'hubcloud', ts: Date.now() };
    _streamCache[key] = out;
    saveStreamCache();
    return out;
  }
  const gd = await resolveGdflixUrl(targetUrl, forceRefresh);
  return { ...gd, urls: [gd.url] };
}

async function getStreamMediaInfo(slug, { se = 1, ep = 1, q = 720, forceRefresh = false } = {}) {
  const epKey = `ep|${slug}|${se}|${ep}|${q}`;
  let epCached = _resolvedEpCache.get(epKey);
  if (!forceRefresh && !epCached) {
    // Check shared disk cache (across all 8 PM2 workers)
    try {
      const disk = JSON.parse(fs.readFileSync(STREAM_CACHE_FILE, 'utf8')) || {};
      if (disk[epKey] && (Date.now() - disk[epKey].ts) < STREAM_CACHE_TTL_MS) {
        epCached = { data: disk[epKey].data, ts: disk[epKey].ts };
        _resolvedEpCache.set(epKey, epCached);
      }
    } catch (_) {}
  }
  if (!forceRefresh && epCached && (Date.now() - epCached.ts) < STREAM_CACHE_TTL_MS) {
    return epCached.data;
  }

  const post = await getPostBySlug(slug, true, forceRefresh);
  let targetUrls = [];
  let chosenRes = parseInt(q, 10) || 720;

  if (!post.isSeries && post.movieSources) {
    const keys = Object.keys(post.movieSources).map(Number).sort((a, b) => a - b);
    chosenRes = keys.includes(chosenRes) ? chosenRes : (keys[0] || 720);
    targetUrls = post.movieSources[String(chosenRes)] || [];
  } else {
    const epNum = parseInt(ep, 10) || 1;
    const epObj = (post.episodes || []).find(e => e.episodeNumber === epNum) || (post.episodes || [])[0];
    if (!epObj) throw new Error(`Episode ${epNum} not found for ${slug}`);
    const keys = Object.keys(epObj.sources || {}).map(Number).sort((a, b) => a - b);
    chosenRes = keys.includes(chosenRes) ? chosenRes : (keys[0] || 720);
    targetUrls = epObj.sources[String(chosenRes)] || [];
  }

  if (targetUrls.length === 0) throw new Error(`No stream URL found for ${slug} E${ep}`);
  let resolved = null;
  let usedSourceUrl = targetUrls[0];
  for (const candUrl of targetUrls) {
    try {
      const r = await resolveAnySourceUrl(candUrl, forceRefresh);
      if (r && r.url && !/\.zip\b/i.test(r.filename || '') && !/\.zip\b/i.test(r.url)) {
        resolved = r;
        usedSourceUrl = candUrl;
        break;
      }
      if (!resolved) {
        resolved = r;
        usedSourceUrl = candUrl;
      }
    } catch (_) {}
  }
  if (!resolved || !resolved.url) throw new Error(`Failed to resolve stream for ${slug} E${ep}`);
  const infoObj = {
    url: resolved.url,
    urls: Array.isArray(resolved.urls) && resolved.urls.length > 0 ? resolved.urls : [resolved.url],
    filename: cleanPublicFilename(resolved.filename, post.title),
    resolution: chosenRes,
    host: resolved.host,
    title: post.title,
    gdflixUrl: usedSourceUrl
  };
  const nowTs = Date.now();
  _resolvedEpCache.set(epKey, { data: infoObj, ts: nowTs });
  _streamCache[epKey] = { data: infoObj, ts: nowTs };
  saveStreamCache();
  return infoObj;
}

async function openWorkingUpstreamStream(slug, { se = 1, ep = 1, q = 720 } = {}, { range = '' } = {}) {
  const https = require('https');
  const http = require('http');
  const streamAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15000, family: 4, rejectUnauthorized: false, timeout: 0 });

  const openOnce = (targetUrl) => new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const mod = parsed.protocol === 'http:' ? http : https;
    const headers = { 'User-Agent': UA, 'Accept': '*/*' };
    if (range) headers['Range'] = range;
    let settled = false;
    const connectTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        req.destroy(new Error('Upstream connect timeout'));
      }
    }, 6000);
    const req = mod.request(targetUrl, {
      method: 'GET',
      headers,
      agent: parsed.protocol === 'https:' ? streamAgent : undefined
    }, (res) => {
      clearTimeout(connectTimer);
      req.setTimeout(0);
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        return openOnce(nextUrl).then(resolve, reject);
      }
      if (!settled) {
        settled = true;
        resolve(res);
      }
    });
    req.on('error', (err) => {
      clearTimeout(connectTimer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    req.end();
  });

  // Try all candidate URLs (pass 0: cached/fresh, pass 1: force-refresh on failure)
  let info = null;
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      if (info?.gdflixUrl) delete _streamCache[info.gdflixUrl];
      _resolvedEpCache.delete(`ep|${slug}|${se}|${ep}|${q}`);
    }
    info = await getStreamMediaInfo(slug, { se, ep, q, forceRefresh: pass === 1 });
    const candList = Array.isArray(info.urls) && info.urls.length > 0 ? info.urls : [info.url];
    for (const candUrl of candList) {
      try {
        const upRes = await openOnce(candUrl);
        if (upRes.statusCode === 416 || (upRes.statusCode >= 200 && upRes.statusCode < 400)) {
          info.url = candUrl;
          return { upRes, info, usedUrl: candUrl };
        }
        upRes.destroy();
      } catch (_) {}
    }
  }
  throw new Error('All resolved upstream mirrors returned 404/error; please retry');
}

async function openDirectGdflixStream(fileId, { range = '' } = {}) {
  const https = require('https');
  const http = require('http');
  const streamAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15000, family: 4, rejectUnauthorized: false, timeout: 0 });
  const gdUrl = `https://gdflix.vip/file/${String(fileId || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const openOnce = (targetUrl) => new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const mod = parsed.protocol === 'http:' ? http : https;
    const headers = { 'User-Agent': UA, 'Accept': '*/*' };
    if (range) headers['Range'] = range;
    let settled = false;
    const connectTimer = setTimeout(() => {
      if (!settled) { settled = true; req.destroy(new Error('Upstream connect timeout')); }
    }, 6000);
    const req = mod.request(targetUrl, {
      method: 'GET',
      headers,
      agent: parsed.protocol === 'https:' ? streamAgent : undefined
    }, (res) => {
      clearTimeout(connectTimer);
      req.setTimeout(0);
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        return openOnce(new URL(res.headers.location, targetUrl).toString()).then(resolve, reject);
      }
      if (!settled) { settled = true; resolve(res); }
    });
    req.on('error', (err) => {
      clearTimeout(connectTimer);
      if (!settled) { settled = true; reject(err); }
    });
    req.end();
  });

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) delete _streamCache[gdUrl];
    const resolved = await resolveGdflixUrl(gdUrl);
    const candList = Array.isArray(resolved.urls) && resolved.urls.length > 0 ? resolved.urls : [resolved.url];
    for (const candUrl of candList) {
      try {
        const upRes = await openOnce(candUrl);
        if (upRes.statusCode === 416 || (upRes.statusCode >= 200 && upRes.statusCode < 400)) {
          return { upRes, info: resolved, usedUrl: candUrl };
        }
        upRes.destroy();
      } catch (_) {}
    }
  }
  throw new Error('All GDFlix upstream mirrors returned 404/error; please retry');
}

module.exports = {
  fetchFeed,
  search,
  getPostBySlug,
  resolveGdflixUrl,
  getStreamMediaInfo,
  openWorkingUpstreamStream,
  openDirectGdflixStream
};
