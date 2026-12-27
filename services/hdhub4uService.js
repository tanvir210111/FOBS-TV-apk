/**
 * FOBS TV — HDHub4u TV (hdplay4u.tv) Live Feed, Link Extractor & Multi-Audio HLS Resolver Service
 * - Fetches latest movies & multi-season web series from hdplay4u.tv (powered by HDHub4u)
 * - Extracts direct HLS master m3u8 (`pa!~` XOR + Base64 seal) without ads or external WebViews
 * - Discovers all seasons & episodes for multi-season series automatically
 */

const https = require('https');
const axios = require('axios');

const HDHUB_BASE = 'https://hdplay4u.net';
const DEFAULT_SEAL_KEY = 'pa4u-stream-seal-v1';

const hdhubAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 32,
  family: 4,
  rejectUnauthorized: false
});

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Referer': 'https://hdplay4u.net/',
  'Origin': 'https://hdplay4u.net',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
};

const feedCache = new Map();
const streamResolveCache = new Map();
const streamInfoCache = new Map();
const subtitleVttCache = new Map();

function decodeHtmlEntities(str = '') {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&middot;/g, '·')
    .trim();
}

/**
 * Unseal `pa!~<url-safe-base64>` using XOR with `sealKey` (default `pa4u-stream-seal-v1`)
 */
function unsealPaUrl(sealed, sealKey = DEFAULT_SEAL_KEY) {
  if (!sealed || typeof sealed !== 'string') return '';
  if (/^https?:\/\//i.test(sealed)) return sealed;
  if (!sealed.startsWith('pa!~')) return '';
  try {
    let b64 = sealed.slice(4).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const raw = Buffer.from(b64, 'base64');
    const keyBuf = Buffer.from(sealKey || DEFAULT_SEAL_KEY, 'utf8');
    const out = Buffer.alloc(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = raw[i] ^ keyBuf[i % keyBuf.length];
    }
    const decoded = out.toString('utf8').trim();
    return /^https?:\/\//i.test(decoded) ? decoded : '';
  } catch (_) {
    return '';
  }
}

async function fetchHtml(urlPath, timeoutMs = 14000) {
  const fullUrl = urlPath.startsWith('http') ? urlPath : `${HDHUB_BASE}${urlPath.startsWith('/') ? '' : '/'}${urlPath}`;
  const resp = await axios.get(fullUrl, {
    httpsAgent: hdhubAgent,
    headers: DEFAULT_HEADERS,
    timeout: timeoutMs,
    maxRedirects: 5,
    responseType: 'text',
    validateStatus: s => s >= 200 && s < 400
  });
  const finalUrl = resp.request?.res?.responseUrl || fullUrl;
  return { html: String(resp.data || ''), finalUrl };
}

async function fetchJson(urlPath, timeoutMs = 12000) {
  const fullUrl = urlPath.startsWith('http') ? urlPath : `${HDHUB_BASE}${urlPath.startsWith('/') ? '' : '/'}${urlPath}`;
  const resp = await axios.get(fullUrl, {
    httpsAgent: hdhubAgent,
    headers: { ...DEFAULT_HEADERS, Accept: 'application/json' },
    timeout: timeoutMs,
    maxRedirects: 5,
    validateStatus: s => s >= 200 && s < 400
  });
  return resp.data;
}

function mapLangCodeToName(code = '') {
  const c = String(code || '').toLowerCase().trim();
  const map = {
    hi: 'Hindi',
    en: 'English',
    bn: 'Bangla',
    ta: 'Tamil',
    te: 'Telugu',
    ml: 'Malayalam',
    kn: 'Kannada',
    ko: 'Korean',
    ja: 'Japanese',
    zh: 'Chinese',
    tr: 'Turkish',
    th: 'Thai',
    es: 'Spanish',
    fr: 'French',
    de: 'German',
    pa: 'Punjabi',
    mr: 'Marathi',
    gu: 'Gujarati',
    ur: 'Urdu'
  };
  return map[c] || c.toUpperCase();
}

function inferIndustryFromLangsAndTags(langs = [], industries = [], genres = [], title = '') {
  const indStr = industries.join(' ').toLowerCase();
  const langSet = new Set(langs.map(l => String(l || '').toLowerCase().trim()));
  const gStr = genres.join(' ').toLowerCase();
  const tLower = String(title || '').toLowerCase();

  if (gStr.includes('animation') && (langSet.has('ja') || indStr.includes('japanese') || /anime/i.test(tLower))) return 'Anime';
  if (indStr.includes('korean') || (langSet.has('ko') && !indStr.includes('hollywood'))) return 'Korean';
  if (indStr.includes('japanese') || (langSet.has('ja') && !indStr.includes('hollywood'))) return 'Japanese';
  if (indStr.includes('chinese') || langSet.has('zh')) return 'Chinese';
  if (indStr.includes('turkish') || langSet.has('tr')) return 'Turkish';
  if (indStr.includes('thai') || langSet.has('th')) return 'Thai';
  if (indStr.includes('bengali') || (langSet.has('bn') && langSet.size === 1)) return 'Bengali';
  if (indStr.includes('south') || (!langSet.has('en') && (langSet.has('ta') || langSet.has('te') || langSet.has('ml') || langSet.has('kn')))) {
    return 'South Indian';
  }
  if (indStr.includes('bollywood')) return 'Bollywood';
  if (indStr.includes('hollywood') || indStr.includes('british')) return 'Hollywood';
  // If Hindi-only (single language HI) -> Bollywood; if EN + HI -> Hollywood (Hindi Dubbed)
  if (langSet.has('hi') && !langSet.has('en') && !langSet.has('ko') && !langSet.has('ja') && !langSet.has('zh') && !langSet.has('tr')) {
    if (langSet.has('ta') || langSet.has('te') || langSet.has('ml') || langSet.has('kn')) return 'South Indian';
    return 'Bollywood';
  }
  return 'Hollywood';
}

/**
 * Parse `<article class="poster-card" ...>` cards from any hdplay4u.tv listing page
 */
function parsePosterCardsFromHtml(html = '', defaultHints = {}) {
  const items = [];
  const seen = new Set();
  const cardRegex = /<article\s+class="poster-card"([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const block = match[0];
    const hrefMatch = block.match(/<a[^>]+class="poster-link"[^>]+href="([^"]+)"/i);
    if (!hrefMatch) continue;
    const href = hrefMatch[1].trim();
    const imdbMatch = href.match(/\/(watch|series)\/(tt\d+)/i);
    if (!imdbMatch) continue;

    const routeType = imdbMatch[1].toLowerCase();
    const imdbId = imdbMatch[2].toLowerCase();
    const isSeries = routeType === 'series';
    const uniqKey = `${isSeries ? 's' : 'm'}_${imdbId}`;
    if (seen.has(uniqKey)) continue;
    seen.add(uniqKey);

    const rawTitle = decodeHtmlEntities(
      (block.match(/data-title="([^"]+)"/i) || [])[1] ||
      (block.match(/<span\s+class="poster-name">([\s\S]*?)<\/span>/i) || [])[1] ||
      imdbId
    );
    const year = ((block.match(/data-year="([^"]*)"/i) || [])[1] || '2026').trim() || '2026';
    const quality = ((block.match(/data-quality="([^"]*)"/i) || [])[1] || '1080p').trim() || '1080p';
    const genresRaw = ((block.match(/data-genres="([^"]*)"/i) || [])[1] || '').split(',').map(s => s.trim()).filter(Boolean);
    const langsRaw = ((block.match(/data-langs="([^"]*)"/i) || [])[1] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const posterImg = ((block.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '').replace(/\/t\/p\/w342\//, '/t/p/w500/');
    const subMeta = decodeHtmlEntities((block.match(/<span\s+class="poster-sub">([\s\S]*?)<\/span>/i) || [])[1] || '');
    const epBadge = decodeHtmlEntities((block.match(/<span\s+class="badge-chip\s+badge-(?:new-ep|season)">([\s\S]*?)<\/span>/i) || [])[1] || '');

    const hasHindi = langsRaw.includes('hi') || !!defaultHints.forceHindi;
    const hasBangla = langsRaw.includes('bn');
    const hasEnglish = langsRaw.includes('en');
    const langLabels = langsRaw.map(mapLangCodeToName);

    const industry = defaultHints.industry || inferIndustryFromLangsAndTags(langsRaw, [], genresRaw, rawTitle);
    const isBollywoodNative = industry === 'Bollywood' && langsRaw.length <= 1 && hasHindi;
    const isHindiDubbed = hasHindi && !isBollywoodNative;

    items.push({
      id: `hdhub-${isSeries ? 's' : 'm'}-${imdbId}`,
      imdbId,
      subjectId: imdbId,
      source: 'hdhub4u',
      watchPath: isSeries ? `/series/${imdbId}` : `/watch/${imdbId}`,
      sourceUrl: `${HDHUB_BASE}${isSeries ? `/series/${imdbId}` : `/watch/${imdbId}`}`,
      title: rawTitle,
      type: isSeries ? 'series' : 'movie',
      year,
      quality,
      resolution: quality.toUpperCase().includes('1080') ? '1080p FHD' : quality,
      poster: posterImg,
      cover: posterImg,
      backdrop: posterImg,
      genres: genresRaw.map(g => g.charAt(0).toUpperCase() + g.slice(1)),
      genre: genresRaw.length ? genresRaw.map(g => g.charAt(0).toUpperCase() + g.slice(1)).join(', ') : 'Drama, Action',
      langs: langsRaw,
      langLabels,
      audioSummary: langLabels.length ? langLabels.join(' • ') : (hasHindi ? 'Hindi' : 'Original'),
      hasHindi,
      hasBangla,
      hasEnglish,
      isMultiAudio: langsRaw.length > 1,
      isHindi: hasHindi,
      industry,
      subMeta,
      seriesBadge: epBadge,
      tag: defaultHints.tag || ''
    });
  }
  return items;
}

/**
 * Normalize a JSON item from `/api/search.php`
 */
function normalizeSearchApiItem(e) {
  if (!e) return null;
  const imdbId = String(e.imdb_id || e.imdb || e.key || '').trim().toLowerCase();
  if (!imdbId || !imdbId.startsWith('tt')) return null;
  const isSeries = e.media_type === 'series' || e.media_type === 'tv' || String(e.watch || '').startsWith('/series/');
  const langsRaw = (Array.isArray(e.langs) ? e.langs : (Array.isArray(e.languages) ? e.languages : []))
    .map(l => String(l || '').toLowerCase().trim()).filter(Boolean);
  const genres = Array.isArray(e.genre_names) ? e.genre_names : [];
  const industries = Array.isArray(e.industry_names) ? e.industry_names : [];
  const tags = Array.isArray(e.tag_names) ? e.tag_names : [];
  const hasHindi = langsRaw.includes('hi');
  const hasBangla = langsRaw.includes('bn');
  const hasEnglish = langsRaw.includes('en');
  const langLabels = langsRaw.map(mapLangCodeToName);
  const industry = inferIndustryFromLangsAndTags(langsRaw, industries, genres, e.title || '');
  const quality = e.quality || (Array.isArray(e.qualities) && e.qualities.includes('1080p') ? '1080p' : '1080p');

  return {
    id: `hdhub-${isSeries ? 's' : 'm'}-${imdbId}`,
    imdbId,
    tmdbId: e.tmdb_id || null,
    subjectId: imdbId,
    source: 'hdhub4u',
    watchPath: isSeries ? `/series/${imdbId}` : `/watch/${imdbId}`,
    sourceUrl: `${HDHUB_BASE}${isSeries ? `/series/${imdbId}` : `/watch/${imdbId}`}`,
    title: e.title || 'Untitled',
    overview: e.overview || '',
    description: e.overview || '',
    type: isSeries ? 'series' : 'movie',
    year: String(e.year || '2026'),
    duration: e.runtime || (e.runtime_minutes ? `${e.runtime_minutes}m` : ''),
    quality,
    resolution: quality.toUpperCase().includes('1080') ? '1080p FHD' : quality,
    poster: e.poster || e.poster_sm || e.poster_url || '',
    cover: e.backdrop || e.poster || '',
    backdrop: e.backdrop || e.poster || '',
    genres,
    genre: genres.length ? genres.join(', ') : 'Drama, Action',
    langs: langsRaw,
    langLabels,
    audioSummary: langLabels.length ? langLabels.join(' • ') : (hasHindi ? 'Hindi' : 'Original'),
    hasHindi,
    hasBangla,
    hasEnglish,
    isMultiAudio: langsRaw.length > 1,
    isHindi: hasHindi,
    industry,
    ottTags: tags,
    seriesBadge: e.series_badge || '',
    seasonsCount: e.series_season || (isSeries ? 1 : 0),
    episodesCount: e.series_episode || 0,
    isOngoing: !!e.series_ongoing
  };
}

/**
 * Fetch Latest HDHub4u TV Feed across categories/pages (cached 3 min unless force=true)
 */
async function getLatestFeed(options = {}) {
  const filter = String(options.filter || 'latest').toLowerCase();
  const pageCount = Math.min(Math.max(parseInt(options.pages || '3', 10) || 3, 1), 6);
  const force = options.force === true || options.force === 'true';
  const cacheKey = `${filter}_p${pageCount}`;

  const cached = feedCache.get(cacheKey);
  if (!force && cached && (Date.now() - cached.ts < 180000) && cached.items.length > 0) {
    return cached.items;
  }

  let pathsToFetch = [];
  let hints = {};

  if (filter === 'latest' || filter === 'all') {
    for (let p = 1; p <= pageCount; p++) {
      pathsToFetch.push({ path: `/?cat=latest${p > 1 ? `&page=${p}` : ''}`, hints: {} });
    }
    pathsToFetch.push({ path: '/?type=series', hints: {} });
  } else if (filter === 'movie' || filter === 'movies') {
    for (let p = 1; p <= pageCount; p++) pathsToFetch.push({ path: `/?type=movie${p > 1 ? `&page=${p}` : ''}`, hints: {} });
  } else if (filter === 'series') {
    for (let p = 1; p <= pageCount; p++) pathsToFetch.push({ path: `/?type=series${p > 1 ? `&page=${p}` : ''}`, hints: {} });
  } else if (['bollywood', 'hollywood', 'korean', 'japanese', 'chinese', 'bengali'].includes(filter)) {
    const indMap = { bollywood: 'Bollywood', hollywood: 'Hollywood', korean: 'Korean', japanese: 'Japanese', chinese: 'Chinese', bengali: 'Bengali' };
    for (let p = 1; p <= 2; p++) pathsToFetch.push({ path: `/?industry=${filter}${p > 1 ? `&page=${p}` : ''}`, hints: { industry: indMap[filter] } });
  } else if (filter === 'south') {
    for (let p = 1; p <= 2; p++) pathsToFetch.push({ path: `/?tag=south${p > 1 ? `&page=${p}` : ''}`, hints: { industry: 'South Indian' } });
  } else if (['netflix', 'prime-video', 'jiohotstar', 'zee5', 'sonyliv'].includes(filter)) {
    for (let p = 1; p <= 2; p++) pathsToFetch.push({ path: `/?tag=${filter}${p > 1 ? `&page=${p}` : ''}`, hints: { tag: filter } });
  } else if (filter === 'hindi') {
    for (let p = 1; p <= pageCount; p++) pathsToFetch.push({ path: `/?lang=hi${p > 1 ? `&page=${p}` : ''}`, hints: { forceHindi: true } });
  } else {
    pathsToFetch.push({ path: '/?cat=latest', hints });
  }

  const settled = await Promise.allSettled(pathsToFetch.map(x => fetchHtml(x.path).then(r => ({ html: r.html, hints: x.hints }))));
  const merged = [];
  const seen = new Set();

  for (const res of settled) {
    if (res.status !== 'fulfilled' || !res.value?.html) continue;
    const cards = parsePosterCardsFromHtml(res.value.html, res.value.hints);
    for (const c of cards) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        merged.push(c);
      }
    }
  }

  if (merged.length > 0) {
    feedCache.set(cacheKey, { ts: Date.now(), items: merged });
  }
  return merged;
}

/**
 * Search HDHub4u TV via official JSON searchdb `/api/search.php`
 */
async function searchTitles(query, page = 1) {
  const q = String(query || '').trim();
  if (!q) return [];
  const data = await fetchJson(`/api/search.php?q=${encodeURIComponent(q)}&per_page=30&page=${Math.max(1, parseInt(page, 10) || 1)}`);
  const rawList = Array.isArray(data?.items) ? data.items : [];
  return rawList.map(normalizeSearchApiItem).filter(Boolean);
}

/**
 * Parse `window.__PA_PLAY__` and `window.__PA_SEAL_KEY__` from a movie or episode watch page
 */
function parsePaPlayFromHtml(html = '') {
  const keyMatch = html.match(/window\.__PA_SEAL_KEY__\s*=\s*["']([^"']+)["']/);
  const sealKey = (keyMatch && keyMatch[1]) ? keyMatch[1] : DEFAULT_SEAL_KEY;

  const idx = html.indexOf('window.__PA_PLAY__');
  if (idx === -1) return { paPlay: null, sealKey };
  const eqIdx = html.indexOf('=', idx);
  if (eqIdx === -1) return { paPlay: null, sealKey };

  // Brace-balanced JSON object extraction (bulletproof against semicolons inside strings)
  let start = html.indexOf('{', eqIdx);
  if (start === -1) return { paPlay: null, sealKey };
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
  }
  if (end === -1) return { paPlay: null, sealKey };
  try {
    return { paPlay: JSON.parse(html.slice(start, end)), sealKey };
  } catch (_) {
    return { paPlay: null, sealKey };
  }
}

/**
 * Parse episode links from `#epList` on a series episode page
 */
function parseEpisodesFromSeriesHtml(html = '', imdbId = '', fallbackSeason = 1) {
  const episodes = [];
  const seenEp = new Set();
  const epRegex = /<a\s+class="ep\b[^"]*"[\s\S]*?data-s="(\d+)"\s+data-ep="(\d+)"\s+href="([^"]+)"[\s\S]*?<\/a>/gi;
  let m;
  while ((m = epRegex.exec(html)) !== null) {
    const block = m[0];
    const seNum = parseInt(m[1], 10) || fallbackSeason;
    const epNum = parseInt(m[2], 10);
    if (!epNum || seenEp.has(`${seNum}_${epNum}`)) continue;
    seenEp.add(`${seNum}_${epNum}`);

    const epTitleRaw = (block.match(/<h3>(?:\s*<span[^>]*>\d+<\/span>)?([\s\S]*?)<\/h3>/i) || [])[1] || '';
    const epTitle = decodeHtmlEntities(epTitleRaw.replace(/<[^>]+>/g, '')) || `Episode ${epNum}`;
    const stillUrl = ((block.match(/background-image:url\(['"]?([^'")]+)['"]?\)/i) || [])[1] || '')
      .replace(/\/t\/p\/original\//, '/t/p/w500/');
    const runtime = decodeHtmlEntities((block.match(/<div\s+class="rt">([\s\S]*?)<\/div>/i) || [])[1] || '');

    episodes.push({
      episode: epNum,
      episodeNumber: epNum,
      season: seNum,
      seasonNumber: seNum,
      title: epTitle,
      thumbnail: stillUrl,
      duration: runtime,
      watchPath: m[3]
    });
  }
  episodes.sort((a, b) => a.episode - b.episode);
  return episodes;
}

/**
 * Parse available seasons from `#seasonChips` or `.season-card`
 */
function parseSeasonPathsFromSeriesHtml(html = '', imdbId = '') {
  const seasonMap = new Map();
  const addSeason = (sNum, href) => {
    const n = parseInt(sNum, 10);
    if (n > 0 && href && !seasonMap.has(n)) {
      seasonMap.set(n, decodeHtmlEntities(href));
    }
  };

  // 1. Match any <a> tag linking to /series/.../s-XX (independent of attribute order or CSS classes)
  const anchorRegex = /<a\b([^>]+)>/gi;
  let m;
  while ((m = anchorRegex.exec(html)) !== null) {
    const attrs = m[1];
    const hrefM = attrs.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefM) continue;
    const href = hrefM[1];
    if (!/\/series\//i.test(href)) continue;
    const sAttr = attrs.match(/\bdata-(?:season|s)=["'](\d+)["']/i);
    const sPath = href.match(/\/s-0*(\d+)(?:\/|$|\?|#)/i);
    const sNum = sAttr ? sAttr[1] : (sPath ? sPath[1] : null);
    if (sNum) addSeason(sNum, href);
  }

  // 2. Also scan raw paths /series/tt.../s-XX in inline JSON/scripts/onclicks
  const cleanId = String(imdbId || '').toLowerCase();
  const pathRegex = cleanId
    ? new RegExp(`(/series/${cleanId}/s-0*(\\d+)(?:/ep-0*\\d+)?)`, 'gi')
    : /\/series\/tt\d+\/s-0*(\d+)(?:\/ep-0*\d+)?/gi;
  let pm;
  while ((pm = pathRegex.exec(html)) !== null) {
    const fullHref = pm[0];
    const sNum = cleanId ? pm[2] : pm[1];
    if (sNum) addSeason(sNum, fullHref);
  }

  return Array.from(seasonMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([seasonNumber, href]) => ({ seasonNumber, href }));
}

/**
 * Resolve live unsealed `.m3u8` master stream URL + available audio languages for any IMDb ID (Movie or Series S/E)
 */
async function resolveHlsStream(imdbId, season = 0, episode = 0, options = {}) {
  const cleanImdb = String(imdbId || '').trim().toLowerCase();
  if (!/^tt\d+$/.test(cleanImdb)) return null;

  const seNum = parseInt(season || '0', 10) || 0;
  const epNum = parseInt(episode || '0', 10) || 0;
  const isSeries = seNum > 0 || epNum > 0 || options.type === 'series';
  const cacheKey = `${cleanImdb}_s${seNum}_e${epNum}`;

  if (!options.forceRefresh && streamResolveCache.has(cacheKey)) {
    const hit = streamResolveCache.get(cacheKey);
    if (Date.now() - hit.ts < 20 * 60 * 1000) return hit.data;
  }

  let targetPath;
  if (isSeries) {
    const sPad = String(Math.max(1, seNum)).padStart(2, '0');
    const ePad = String(Math.max(1, epNum)).padStart(2, '0');
    targetPath = `/series/${cleanImdb}/s-${sPad}/ep-${ePad}`;
  } else {
    targetPath = `/watch/${cleanImdb}`;
  }

  const { html, finalUrl } = await fetchHtml(targetPath);
  const { paPlay, sealKey } = parsePaPlayFromHtml(html);
  if (!paPlay || !paPlay.ok) return null;

  const streams = Array.isArray(paPlay.streams) ? paPlay.streams : [];
  const unsealedStreams = [];

  for (const st of streams) {
    const m3u8Url = unsealPaUrl(st.m3u8_url, sealKey);
    if (m3u8Url) {
      unsealedStreams.push({
        id: st.id,
        label: st.label || st.version_slug || '1080p Multi-Audio HLS',
        m3u8Url,
        languages: Array.isArray(st.languages) ? st.languages : []
      });
    }
  }

  if (unsealedStreams.length === 0 && paPlay.item?.video_url) {
    const fallbackUrl = unsealPaUrl(paPlay.item.video_url, sealKey);
    if (fallbackUrl) {
      unsealedStreams.push({
        id: paPlay.item.id || 1,
        label: '1080p HLS',
        m3u8Url: fallbackUrl,
        languages: []
      });
    }
  }

  if (unsealedStreams.length === 0) return null;

  const data = {
    imdbId: cleanImdb,
    isSeries,
    season: isSeries ? Math.max(1, seNum) : 0,
    episode: isSeries ? Math.max(1, epNum) : 0,
    finalUrl,
    masterM3u8Url: unsealedStreams[0].m3u8Url,
    streams: unsealedStreams,
    languages: unsealedStreams[0].languages || [],
    paPlay
  };

  streamResolveCache.set(cacheKey, { ts: Date.now(), data });
  return data;
}

function normalizeHlsResolution(width = 0, height = 0, stableId = '') {
  const sid = String(stableId || '');
  const sidM = sid.match(/\b(2160|1080|720|480|360)\b/);
  if (sidM) return parseInt(sidM[1], 10);
  const w = parseInt(width || 0, 10) || 0;
  const h = parseInt(height || 0, 10) || 0;
  if (w >= 3600 || h >= 2000) return 2160;
  if (w >= 1800 || h >= 1000) return 1080;
  if (w >= 1200 || h >= 680) return 720;
  if (w >= 800 || h >= 440) return 480;
  if (w >= 500 || h >= 320) return 360;
  return h || 360;
}

function formatHdhubSizeText(bytes = 0) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '';
  const mb = b / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.max(1, Math.round(mb))} MB`;
}

function resolveHdhubAbsUrl(rel, baseOrigin, basePath) {
  const t = String(rel || '').trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  if (t.startsWith('//')) return `https:${t}`;
  if (t.startsWith('/')) return `${baseOrigin}${t}`;
  return `${baseOrigin}${basePath}${t}`;
}

function parseHlsMasterMetadata(m3u8Text = '', upstreamMasterUrl = '') {
  const parsed = new URL(upstreamMasterUrl);
  const baseOrigin = parsed.origin;
  const basePath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);
  const lines = String(m3u8Text || '').split(/\r?\n/);

  const rawVariants = [];
  const rawAudio = [];
  const rawSubs = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (/^#EXT-X-MEDIA:/i.test(line) && /TYPE=SUBTITLES/i.test(line)) {
      const name = (line.match(/NAME="([^"]+)"/i) || [])[1] || 'English';
      const lang = ((line.match(/LANGUAGE="([^"]+)"/i) || [])[1] || 'en').toLowerCase();
      const uri = ((line.match(/URI="([^"]+)"/i) || [])[1] || '').trim();
      const isDefault = /DEFAULT=YES/i.test(line);
      if (uri) {
        rawSubs.push({
          code: lang || 'en',
          name: name.trim(),
          label: name.trim(),
          isDefault,
          uri: resolveHdhubAbsUrl(uri, baseOrigin, basePath)
        });
      }
    } else if (/^#EXT-X-MEDIA:/i.test(line) && /TYPE=AUDIO/i.test(line)) {
      const name = (line.match(/NAME="([^"]+)"/i) || [])[1] || 'Audio';
      const lang = ((line.match(/LANGUAGE="([^"]+)"/i) || [])[1] || '').toLowerCase();
      const channels = ((line.match(/CHANNELS="([^"]+)"/i) || [])[1] || '2').trim();
      const uri = ((line.match(/URI="([^"]+)"/i) || [])[1] || '').trim();
      const isDefault = /DEFAULT=YES/i.test(line);
      if (uri) {
        rawAudio.push({
          name: name.trim(),
          cleanName: name.replace(/\s*\(5\.1\)/gi, '').trim(),
          lang: lang || 'und',
          channels,
          isDefault,
          uri: resolveHdhubAbsUrl(uri, baseOrigin, basePath)
        });
      }
    } else if (/^#EXT-X-STREAM-INF:/i.test(line)) {
      const bw = parseInt((line.match(/\bBANDWIDTH=(\d+)/i) || [])[1] || '0', 10) || 0;
      const avgBw = parseInt((line.match(/AVERAGE-BANDWIDTH=(\d+)/i) || [])[1] || '0', 10) || bw;
      const codecs = (line.match(/CODECS="([^"]+)"/i) || [])[1] || '';
      const resM = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      const width = resM ? parseInt(resM[1], 10) : 0;
      const height = resM ? parseInt(resM[2], 10) : 0;
      const stableId = (line.match(/STABLE-VARIANT-ID="([^"]+)"/i) || [])[1] || '';
      const nextUriLine = (lines[i + 1] || '').trim();
      if (nextUriLine && !nextUriLine.startsWith('#')) {
        const resolution = normalizeHlsResolution(width, height, stableId);
        rawVariants.push({
          resolution,
          label: `${resolution}p`,
          width,
          height,
          codecs,
          bandwidth: bw,
          avgBandwidth: avgBw,
          stableId,
          url: resolveHdhubAbsUrl(nextUriLine, baseOrigin, basePath)
        });
      }
    }
  }

  // Deduplicate variants by normalized resolution (preferring avc1 H.264 if duplicates exist), sorted ascending
  const varByRes = new Map();
  for (const v of rawVariants) {
    const prev = varByRes.get(v.resolution);
    if (!prev || (/^avc1/i.test(v.codecs) && !/^avc1/i.test(prev.codecs))) {
      varByRes.set(v.resolution, v);
    }
  }
  const variants = Array.from(varByRes.values()).sort((a, b) => a.resolution - b.resolution);

  // Deduplicate audio tracks by clean language name, preferring stereo (CHANNELS="2") over 5.1
  const audioMap = new Map();
  for (const a of rawAudio) {
    const key = `${a.lang}_${a.cleanName.toLowerCase()}`;
    const existing = audioMap.get(key);
    if (!existing || (existing.channels !== '2' && a.channels === '2')) {
      audioMap.set(key, {
        code: a.lang,
        name: a.cleanName,
        label: a.cleanName,
        channels: a.channels,
        isDefault: a.isDefault,
        uri: a.uri
      });
    }
  }
  const audioTracks = Array.from(audioMap.values());

  const subMap = new Map();
  for (const sb of rawSubs) {
    const k = `${sb.code}_${sb.name.toLowerCase()}`;
    if (!subMap.has(k)) subMap.set(k, sb);
  }
  const subtitles = Array.from(subMap.values());

  return { variants, audioTracks, subtitles };
}

/**
 * Resolve full HLS quality variants, real duration-based file sizes, and audio tracks for any HDHub4u Movie or Episode
 */
async function getStreamInfo(imdbId, season = 0, episode = 0, options = {}) {
  const cleanImdb = String(imdbId || '').trim().toLowerCase();
  if (!/^tt\d+$/.test(cleanImdb)) return null;

  const seNum = parseInt(season || '0', 10) || 0;
  const epNum = parseInt(episode || '0', 10) || 0;
  const cacheKey = `${cleanImdb}_s${seNum}_e${epNum}`;

  if (!options.forceRefresh && streamInfoCache.has(cacheKey)) {
    const hit = streamInfoCache.get(cacheKey);
    if (Date.now() - hit.ts < 20 * 60 * 1000) return hit.data;
  }

  const resolved = await resolveHlsStream(cleanImdb, seNum, epNum, options);
  if (!resolved || !resolved.masterM3u8Url) return null;

  const fetchText = async (u) => {
    const resp = await axios.get(u, {
      httpsAgent: hdhubAgent,
      headers: DEFAULT_HEADERS,
      timeout: 12000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: s => s >= 200 && s < 400
    });
    return { text: String(resp.data || ''), finalUrl: resp.request?.res?.responseUrl || u };
  };

  let masterResp;
  try {
    masterResp = await fetchText(resolved.masterM3u8Url);
  } catch (err) {
    const refreshed = await resolveHlsStream(cleanImdb, seNum, epNum, { ...options, forceRefresh: true });
    if (!refreshed || !refreshed.masterM3u8Url) throw err;
    masterResp = await fetchText(refreshed.masterM3u8Url);
  }

  const { variants, audioTracks, subtitles } = parseHlsMasterMetadata(masterResp.text, masterResp.finalUrl);

  // Measure real media duration by fetching the lowest variant playlist (#EXTINF sum)
  let durationSeconds = 0;
  const sampleVariant = variants[0];
  if (sampleVariant?.url) {
    try {
      const vp = await fetchText(sampleVariant.url);
      const matches = vp.text.match(/#EXTINF:([0-9.]+)/g) || [];
      durationSeconds = matches.reduce((sum, m) => sum + (parseFloat(m.split(':')[1]) || 0), 0);
    } catch (_) {}
  }

  if (!durationSeconds || durationSeconds <= 0) {
    const runtimeMin = resolved.paPlay?.movie?.runtime_minutes || 0;
    durationSeconds = runtimeMin > 0 ? runtimeMin * 60 : ((seNum > 0 || epNum > 0) ? 2400 : 7200);
  }

  // HLS BANDWIDTH / AVERAGE-BANDWIDTH already includes the AUDIO rendition bitrate; multiply by ~0.96 for TS->MP4 container framing reduction
  const fallbackAudioBps = audioTracks.length > 0 ? 128000 : 0;
  const qualities = variants.map((v, idx) => {
    const streamBps = v.avgBandwidth || v.bandwidth || ((v.resolution >= 2160 ? 6000000 : v.resolution >= 1080 ? 2500000 : v.resolution >= 720 ? 1300000 : 700000) + fallbackAudioBps);
    const estBytes = Math.max(5 * 1024 * 1024, Math.round((streamBps / 8) * durationSeconds * 0.96));
    return {
      resolution: v.resolution,
      label: `${v.resolution}p`,
      width: v.width,
      height: v.height,
      bandwidth: v.bandwidth,
      avgBandwidth: v.avgBandwidth,
      size: estBytes,
      sizeBytes: estBytes,
      sizeText: formatHdhubSizeText(estBytes),
      hlsLevelIndex: idx,
      url: v.url
    };
  });

  const info = {
    ok: true,
    imdbId: cleanImdb,
    season: resolved.season,
    episode: resolved.episode,
    durationSeconds: Math.round(durationSeconds),
    qualities,
    audioTracks,
    subtitles,
    masterM3u8Url: masterResp.finalUrl
  };

  streamInfoCache.set(cacheKey, { ts: Date.now(), data: info });
  return info;
}

/**
 * Download & merge embedded HLS WebVTT subtitle playlist into a clean standalone WEBVTT string
 * so FOBS TV's custom Subtitle Player controls On/Off, Sync, Styling & AI Bangla Translation.
 */
async function fetchSubtitleVtt(imdbId, season = 0, episode = 0, targetLang = 'en') {
  const cleanImdb = String(imdbId || '').trim().toLowerCase();
  if (!/^tt\d+$/.test(cleanImdb)) return null;
  const seNum = parseInt(season || '0', 10) || 0;
  const epNum = parseInt(episode || '0', 10) || 0;
  const langKey = String(targetLang || 'en').trim().toLowerCase();
  const cacheKey = `${cleanImdb}_s${seNum}_e${epNum}_${langKey}`;

  if (subtitleVttCache.has(cacheKey)) {
    const hit = subtitleVttCache.get(cacheKey);
    if (Date.now() - hit.ts < 20 * 60 * 1000 && hit.vtt) return hit.vtt;
  }

  const info = await getStreamInfo(cleanImdb, seNum, epNum);
  const subs = Array.isArray(info?.subtitles) ? info.subtitles : [];
  if (!subs.length) return null;

  const chosen = subs.find(s => s.code === langKey || s.name.toLowerCase().includes(langKey))
    || subs.find(s => s.code === 'en' || /english/i.test(s.name))
    || subs[0];
  if (!chosen?.uri) return null;

  const fetchTxt = async (u) => {
    const resp = await axios.get(u, {
      httpsAgent: hdhubAgent,
      headers: DEFAULT_HEADERS,
      timeout: 15000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: s => s >= 200 && s < 400
    });
    return { text: String(resp.data || ''), finalUrl: resp.request?.res?.responseUrl || u };
  };

  const plResp = await fetchTxt(chosen.uri);
  const plText = plResp.text;

  // Check if chosen.uri is directly a WEBVTT file instead of a playlist
  if (/^\s*WEBVTT/i.test(plText)) {
    subtitleVttCache.set(cacheKey, { ts: Date.now(), vtt: plText });
    return plText;
  }

  const parsedPl = new URL(plResp.finalUrl);
  const baseOrigin = parsedPl.origin;
  const basePath = parsedPl.pathname.substring(0, parsedPl.pathname.lastIndexOf('/') + 1);
  const chunkUrls = plText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(l => resolveHdhubAbsUrl(l, baseOrigin, basePath));

  if (!chunkUrls.length) return null;

  const chunkTexts = await Promise.all(
    chunkUrls.slice(0, 100).map(u => fetchTxt(u).then(r => r.text).catch(() => ''))
  );

  const mergedParts = [];
  for (let i = 0; i < chunkTexts.length; i++) {
    let txt = String(chunkTexts[i] || '').replace(/^\uFEFF/, '').trim();
    if (!txt) continue;
    if (i > 0) {
      txt = txt.replace(/^WEBVTT[^\n]*(?:\r?\n)+(?:X-TIMESTAMP-MAP=[^\n]+(?:\r?\n)+)?/i, '');
    } else if (!/^WEBVTT/i.test(txt)) {
      txt = 'WEBVTT\n\n' + txt;
    }
    mergedParts.push(txt);
  }

  const finalVtt = mergedParts.join('\n\n').trim();
  if (!finalVtt || !finalVtt.includes('-->')) return null;

  subtitleVttCache.set(cacheKey, { ts: Date.now(), vtt: finalVtt });
  return finalVtt;
}

/**
 * Fetch per-episode quality + size info for an HDHub4u Movie (se=0) or Series Season (bounded concurrency)
 */
async function getEpisodesInfo(imdbId, season = 1, epNumbers = [], options = {}) {
  const cleanImdb = String(imdbId || '').trim().toLowerCase();
  if (!/^tt\d+$/.test(cleanImdb)) return [];

  const seNum = parseInt(season || '0', 10) || 0;
  const isMovie = seNum === 0 || options.isMovie === true;
  if (isMovie) {
    const info = await getStreamInfo(cleanImdb, 0, 0, options).catch(() => null);
    if (!info) return [];
    return [{
      isMovie: true,
      episode: 1,
      durationSeconds: info.durationSeconds,
      qualities: info.qualities,
      audioTracks: info.audioTracks
    }];
  }

  let targets = Array.isArray(epNumbers)
    ? epNumbers.map(n => parseInt(n, 10)).filter(n => n > 0)
    : [];

  if (targets.length === 0) {
    try {
      const sPad = String(Math.max(1, seNum)).padStart(2, '0');
      const { html } = await fetchHtml(`/series/${cleanImdb}/s-${sPad}/ep-01`);
      const eps = parseEpisodesFromSeriesHtml(html, cleanImdb, seNum);
      targets = eps.map(e => e.episode).filter(Boolean);
    } catch (_) {}
  }

  if (targets.length === 0) targets = [1];
  targets = [...new Set(targets)].slice(0, 30);

  const results = new Array(targets.length);
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const epNum = targets[idx];
      const info = await getStreamInfo(cleanImdb, seNum, epNum, options).catch(() => null);
      if (info) {
        results[idx] = {
          isMovie: false,
          season: seNum,
          episode: epNum,
          durationSeconds: info.durationSeconds,
          qualities: info.qualities,
          audioTracks: info.audioTracks
        };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
  return results.filter(Boolean);
}

/**
 * Full extraction for any HDHub4u TV / hdplay4u.tv link, IMDb ID, or title query!
 * Returns complete movie or multi-season series metadata ready for 1-Click Import into FOBS TV.
 */
async function extractLinkOrId(rawInput = '') {
  const input = String(rawInput || '').trim();
  if (!input) throw new Error('Please paste an HDHub4u TV (hdplay4u.tv) link or IMDb ID');

  let targetPath = '';
  let knownSearchMeta = null;

  // 1. Direct URL or path match (e.g. https://hdplay4u.tv/watch/tt0892769 or /series/tt5753856/s-01/ep-01)
  const urlPathMatch = input.match(/\/(watch|series)\/(tt\d+)(?:\/s-0*(\d+)\/ep-0*(\d+))?/i);
  const bareImdbMatch = !urlPathMatch ? input.match(/\b(tt\d{5,12})\b/i) : null;

  if (urlPathMatch) {
    const kind = urlPathMatch[1].toLowerCase();
    const imdb = urlPathMatch[2].toLowerCase();
    targetPath = kind === 'series' ? `/series/${imdb}` : `/watch/${imdb}`;
    try {
      const hits = await searchTitles(imdb, 1);
      knownSearchMeta = hits.find(h => h.imdbId === imdb) || null;
    } catch (_) {}
  } else if (bareImdbMatch) {
    const imdb = bareImdbMatch[1].toLowerCase();
    const hits = await searchTitles(imdb, 1).catch(() => []);
    knownSearchMeta = hits.find(h => h.imdbId === imdb) || hits[0] || null;
    if (knownSearchMeta) {
      targetPath = knownSearchMeta.watchPath;
    } else {
      // Probe /watch/tt... first, fallback to /series/tt...
      targetPath = `/watch/${imdb}`;
    }
  } else {
    // Plain title search fallback
    const hits = await searchTitles(input, 1);
    if (!hits.length) {
      throw new Error(`No matching title found on HDHub4u TV for "${input}"`);
    }
    knownSearchMeta = hits[0];
    targetPath = knownSearchMeta.watchPath;
  }

  let fetched;
  try {
    fetched = await fetchHtml(targetPath);
  } catch (err) {
    if (bareImdbMatch && targetPath.startsWith('/watch/')) {
      targetPath = `/series/${bareImdbMatch[1].toLowerCase()}`;
      fetched = await fetchHtml(targetPath);
    } else {
      throw new Error(`Could not load HDHub4u TV page (${targetPath}): ${err.message}`);
    }
  }

  const { html, finalUrl } = fetched;
  const { paPlay, sealKey } = parsePaPlayFromHtml(html);
  if (!paPlay || !paPlay.ok) {
    throw new Error('No playable stream payload found on this HDHub4u TV page');
  }

  const isSeries = finalUrl.includes('/series/') || Boolean(paPlay.item && !paPlay.movie);
  const streams = Array.isArray(paPlay.streams) ? paPlay.streams : [];
  const firstStream = streams[0] || {};
  const streamLangs = Array.isArray(firstStream.languages) ? firstStream.languages : [];
  const langsCodes = streamLangs.length > 0
    ? streamLangs.map(l => String(l.code || '').toLowerCase()).filter(Boolean)
    : (knownSearchMeta?.langs || []);
  const langNames = streamLangs.length > 0
    ? streamLangs.map(l => l.name || mapLangCodeToName(l.code))
    : (knownSearchMeta?.langLabels || []);

  const hasHindi = langsCodes.includes('hi') || langNames.some(n => /hindi/i.test(n));
  const hasBangla = langsCodes.includes('bn') || langNames.some(n => /bangla|bengali/i.test(n));
  const hasEnglish = langsCodes.includes('en') || langNames.some(n => /english/i.test(n));
  const unsealedMaster = unsealPaUrl(firstStream.m3u8_url || paPlay.item?.video_url || '', sealKey);
  if (!unsealedMaster) {
    throw new Error('Failed to unseal HDHub4u TV HLS stream token');
  }

  // Probe live HLS variants & audio tracks best-effort so extracted item knows all qualities & tracks upfront
  const probeImdb = String((isSeries ? (paPlay.item?.imdb_id || paPlay.item?.key) : paPlay.movie?.imdb_id) || knownSearchMeta?.imdbId || '').toLowerCase();
  let probedInfo = null;
  if (/^tt\d+$/.test(probeImdb)) {
    probedInfo = await Promise.race([
      getStreamInfo(probeImdb, isSeries ? 1 : 0, isSeries ? 1 : 0).catch(() => null),
      new Promise(r => setTimeout(() => r(null), 5000))
    ]);
  }
  const probedQualities = (probedInfo?.qualities?.length ? probedInfo.qualities.map(q => q.label) : ['360p', '720p', '1080p']);
  const probedLangNames = (probedInfo?.audioTracks?.length ? probedInfo.audioTracks.map(a => a.name) : []);
  const finalLangNames = probedLangNames.length > 0 ? probedLangNames : langNames;

  if (!isSeries) {
    const mv = paPlay.movie || {};
    const imdbId = String(mv.imdb_id || knownSearchMeta?.imdbId || '').toLowerCase();
    const rawTitle = (mv.title || knownSearchMeta?.title || 'Untitled').trim();
    const year = (mv.release_date ? String(mv.release_date).slice(0, 4) : '') || knownSearchMeta?.year || '2026';
    const genres = knownSearchMeta?.genres?.length ? knownSearchMeta.genres : ['Action', 'Drama'];
    const industry = knownSearchMeta?.industry || inferIndustryFromLangsAndTags(langsCodes, [], genres, rawTitle);
    const isBollywoodNative = industry === 'Bollywood' && langsCodes.length <= 1 && hasHindi;
    const isHindi = hasHindi;
    const displayTitle = (isHindi && !isBollywoodNative && !/\[hindi\]/i.test(rawTitle))
      ? `${rawTitle} [Hindi]`
      : rawTitle;
    const poster = (mv.poster_url || knownSearchMeta?.poster || '').replace(/\/t\/p\/original\//, '/t/p/w500/');
    const backdrop = (mv.cover_url || knownSearchMeta?.backdrop || poster).replace(/\/t\/p\/original\//, '/t/p/w1280/');
    const runtimeMin = mv.runtime_minutes || 0;
    const duration = runtimeMin > 0
      ? `${Math.floor(runtimeMin / 60)}h ${runtimeMin % 60}m`
      : (knownSearchMeta?.duration || '2h 10m');

    return {
      id: `hdhub-m-${imdbId}`,
      imdbId,
      tmdbId: mv.tmdb_id || knownSearchMeta?.tmdbId || null,
      subjectId: imdbId,
      source: 'hdhub4u',
      sourceUrl: `${HDHUB_BASE}/watch/${imdbId}`,
      type: 'movie',
      title: displayTitle,
      cleanTitle: rawTitle,
      originalTitle: rawTitle,
      year,
      releaseDate: mv.release_date || `${year}-01-01`,
      duration,
      rating: '8.4',
      resolution: '1080p FHD',
      poster,
      cover: backdrop || poster,
      backdrop: backdrop || poster,
      genre: genres.join(', '),
      genres,
      industry,
      langs: langsCodes,
      langLabels: finalLangNames,
      audioTracks: finalLangNames.length ? finalLangNames : (isHindi ? ['Hindi'] : ['Original']),
      audioSummary: finalLangNames.length ? finalLangNames.join(' • ') : (isHindi ? 'Hindi' : 'Original'),
      qualities: probedQualities,
      qualityDetails: probedInfo?.qualities || [],
      hasHindi,
      hasBangla,
      hasEnglish,
      isMultiAudio: langsCodes.length > 1,
      isHindi,
      isBollywoodNative,
      description: mv.overview || knownSearchMeta?.overview || '',
      streamUrl: `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}${isHindi ? '&lang=hi' : '&lang=orig'}`,
      altOriginalStreamUrl: (langsCodes.length > 1 && hasHindi)
        ? `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&lang=orig`
        : ''
    };
  }

  // Multi-Season Series Extraction: Discover all seasons & episodes
  const it = paPlay.item || {};
  const imdbId = String(it.imdb_id || it.key || knownSearchMeta?.imdbId || '').toLowerCase();
  const rawTitle = (it.show_title || knownSearchMeta?.title || String(it.title || '').replace(/\s*S\d+\s*-\s*EP\d+.*/i, '') || 'Untitled Series').trim();
  const yearMatch = (html.match(/<meta\s+property="video:release_date"\s+content="(\d{4})"/i) || [])[1];
  const year = yearMatch || knownSearchMeta?.year || '2026';
  const genres = Array.isArray(it.categories) && it.categories.length ? it.categories : (knownSearchMeta?.genres || ['Drama']);
  const industry = knownSearchMeta?.industry || inferIndustryFromLangsAndTags(langsCodes, [], genres, rawTitle);
  const isBollywoodNative = industry === 'Bollywood' && langsCodes.length <= 1 && hasHindi;
  const isHindi = hasHindi;
  const displayTitle = (isHindi && !isBollywoodNative && !/\[hindi\]/i.test(rawTitle))
    ? `${rawTitle} [Hindi]`
    : rawTitle;
  const poster = (it.poster || it.portrait || knownSearchMeta?.poster || '').replace(/\/t\/p\/original\//, '/t/p/w500/');
  const backdrop = (it.cover || it.landscape || knownSearchMeta?.backdrop || poster).replace(/\/t\/p\/original\//, '/t/p/w1280/');

  // Determine which season `html` currently rendered, and fetch ALL remaining seasons in parallel
  const curUrlSeasonMatch = finalUrl.match(/\/s-0*(\d+)(?:\/|$)/i);
  const currentRenderedSeason = curUrlSeasonMatch ? parseInt(curUrlSeasonMatch[1], 10) : 1;
  const seasonEntries = parseSeasonPathsFromSeriesHtml(html, imdbId);

  // Ensure current rendered season and any range implied by series_badge (e.g. "S01-S05") are included
  const existingSeasonNums = new Set(seasonEntries.map(s => s.seasonNumber));
  if (!existingSeasonNums.has(currentRenderedSeason)) {
    seasonEntries.push({ seasonNumber: currentRenderedSeason, href: `/series/${imdbId}/s-${String(currentRenderedSeason).padStart(2, '0')}/ep-01` });
    existingSeasonNums.add(currentRenderedSeason);
  }
  const badgeRangeMatch = String(knownSearchMeta?.seriesBadge || '').match(/S0*(\d+)\s*-\s*S0*(\d+)/i);
  if (badgeRangeMatch) {
    const sStart = parseInt(badgeRangeMatch[1], 10) || 1;
    const sEnd = Math.min(parseInt(badgeRangeMatch[2], 10) || sStart, 25);
    for (let sn = sStart; sn <= sEnd; sn++) {
      if (!existingSeasonNums.has(sn)) {
        seasonEntries.push({ seasonNumber: sn, href: `/series/${imdbId}/s-${String(sn).padStart(2, '0')}/ep-01` });
        existingSeasonNums.add(sn);
      }
    }
  }
  seasonEntries.sort((a, b) => a.seasonNumber - b.seasonNumber);

  const seasonsData = [];
  const otherSeasons = seasonEntries.filter(s => s.seasonNumber !== currentRenderedSeason);
  const currentEps = parseEpisodesFromSeriesHtml(html, imdbId, currentRenderedSeason);
  seasonsData.push({ seasonNumber: currentRenderedSeason, rawEpisodes: currentEps });

  if (otherSeasons.length > 0) {
    const fetchedSeasons = await Promise.allSettled(
      otherSeasons.map(s => fetchHtml(s.href).then(r => ({
        seasonNumber: s.seasonNumber,
        rawEpisodes: parseEpisodesFromSeriesHtml(r.html, imdbId, s.seasonNumber)
      })))
    );
    for (const fsRes of fetchedSeasons) {
      if (fsRes.status === 'fulfilled' && fsRes.value.rawEpisodes.length > 0) {
        seasonsData.push(fsRes.value);
      }
    }
  }

  seasonsData.sort((a, b) => a.seasonNumber - b.seasonNumber);

  const formattedSeasons = seasonsData.map(sObj => {
    const sNum = sObj.seasonNumber;
    const eps = (sObj.rawEpisodes.length > 0 ? sObj.rawEpisodes : [{ episode: 1, title: 'Episode 1', season: sNum }]).map(ep => {
      const eNum = ep.episode;
      const primaryUrl = `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&se=${sNum}&ep=${eNum}${isHindi ? '&lang=hi' : '&lang=orig'}`;
      const servers = [
        {
          name: `Server 1 (HDHub4u 1080p ${isHindi ? 'Hindi' : 'HD'})`,
          url: primaryUrl,
          quality: '1080p',
          audio: isHindi ? 'Hindi Dubbed' : 'Original Audio',
          isDirect: true
        }
      ];
      if (langsCodes.length > 1 && hasHindi) {
        servers.push({
          name: 'Server 2 (Original Audio 1080p)',
          url: `/api/hdhub4u/stream/master.m3u8?imdb=${encodeURIComponent(imdbId)}&se=${sNum}&ep=${eNum}&lang=orig`,
          quality: '1080p',
          audio: 'Original Audio',
          isDirect: true
        });
      }
      return {
        id: `hdhub-s-${imdbId}_s${sNum}_e${eNum}`,
        episode: eNum,
        episodeNumber: eNum,
        season: sNum,
        seasonNumber: sNum,
        title: ep.title || `Episode ${eNum}`,
        thumbnail: ep.thumbnail || backdrop || poster,
        duration: ep.duration || '',
        streamUrl: primaryUrl,
        servers
      };
    });

    return {
      season: sNum,
      seasonNumber: sNum,
      title: `Season ${sNum}`,
      episodes: eps
    };
  });

  const totalEpisodes = formattedSeasons.reduce((sum, s) => sum + s.episodes.length, 0);

  return {
    id: `hdhub-s-${imdbId}`,
    imdbId,
    tmdbId: it.tmdb_id || knownSearchMeta?.tmdbId || null,
    subjectId: imdbId,
    source: 'hdhub4u',
    sourceUrl: `${HDHUB_BASE}/series/${imdbId}`,
    type: 'series',
    title: displayTitle,
    cleanTitle: rawTitle,
    originalTitle: rawTitle,
    year,
    rating: '8.5',
    resolution: '1080p FHD',
    poster,
    cover: backdrop || poster,
    backdrop: backdrop || poster,
    genre: genres.join(', '),
    genres,
    industry,
    langs: langsCodes,
    langLabels: finalLangNames,
    audioTracks: finalLangNames.length ? finalLangNames : (isHindi ? ['Hindi'] : ['Original']),
    audioSummary: finalLangNames.length ? finalLangNames.join(' • ') : (isHindi ? 'Hindi' : 'Original'),
    qualities: probedQualities,
    qualityDetails: probedInfo?.qualities || [],
    hasHindi,
    hasBangla,
    hasEnglish,
    isMultiAudio: langsCodes.length > 1,
    isHindi,
    isBollywoodNative,
    description: it.overview || knownSearchMeta?.overview || '',
    seasonsCount: formattedSeasons.length,
    episodesCount: totalEpisodes,
    seasons: formattedSeasons
  };
}

module.exports = {
  HDHUB_BASE,
  DEFAULT_HEADERS,
  hdhubAgent,
  unsealPaUrl,
  getLatestFeed,
  searchTitles,
  resolveHlsStream,
  getStreamInfo,
  getEpisodesInfo,
  fetchSubtitleVtt,
  extractLinkOrId
};
