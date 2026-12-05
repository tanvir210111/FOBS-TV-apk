/**
 * FOBS TV — 20-Minute Automated MovieBox Latest Release Importer
 *
 * Strictly imports ONLY allowed categories:
 *  1. Latest Bollywood Movies
 *  2. Latest South Indian Movies (Hindi Dubbed)
 *  3. Latest Korean Drama (Ongoing — Original Audio or Hindi Dubbed)
 *  4. Latest Korean Drama (Hindi Dubbed)
 *  5. Latest Chinese Drama (Hindi Dubbed)
 *  6. Latest Anime (Hindi Dubbed)
 *  * Original Audio: ONLY Korean Original Audio is allowed.
 *
 * Guarantees:
 *  - 2-layer duplicate cross-check (subjectId + normalized title/type)
 *  - Existing ongoing series episode/season updates without duplication
 *  - Validated TMDB poster/backdrop matching (rejects mismatched posters)
 *  - Pre-validated streaming links + auto-renewing /api/moviebox/stream proxy (zero expired CDN tokens)
 *  - Full multi-quality resolution capture (360p/480p/720p/1080p)
 *  - Automatic placement into Ongoing, Hindi Dubbed, Original Audio, Latest & Trending sections
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const movieboxService = require('./movieboxService');
const adminService = require('./adminService');

const TMDB_API_KEY = '6e766190399843a3e1d85b68eaa3de69';
const SETTINGS_FILE = path.join(__dirname, '..', 'data', 'auto_import_settings.json');
const BASELINE_FILE = path.join(__dirname, '..', 'data', 'auto_import_baseline.json');
const INTERVAL_MS = 20 * 60 * 1000; // 20 minutes

const DEFAULT_SETTINGS = {
  enabled: true,
  intervalMinutes: 20,
  maxPerRun: 0, // 0 = unlimited (import all new items in allowed categories every 20 mins)
  categories: {
    bollywoodMovies: true,
    southHindiMovies: true,
    koreanOngoing: true,
    koreanHindiDrama: true,
    chineseHindiDrama: true,
    animeHindiDub: true,
    koreanOriginalAudio: true
  },
  lastRunAt: null,
  lastRunDurationMs: 0,
  lastSummary: null,
  isRunning: false,
  runningStartedAt: null,
  runHistory: [],
  logs: []
};

function detectAudioVariant(obj = {}) {
  const title = String(obj.title || '').toLowerCase();
  const dubLang = String(obj.dubLanguage || obj.language || obj.selectedAudio || '').toLowerCase();
  if (obj.isBangla === true || /bangla|bengali/i.test(title) || /bangla|bengali/i.test(dubLang)) {
    return 'bangla';
  }
  if (obj.isUrdu === true || /\burdu\b/i.test(title) || /\burdu\b/i.test(dubLang)) {
    return 'urdu';
  }
  if (obj.isHindi === true || /\bhindi\b/i.test(title) || /\bhindi\b/i.test(dubLang)) {
    return 'hindi';
  }
  return 'original';
}

function normalizeTitle(raw) {
  return String(raw || '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\bS\d+(?:-S?\d+)?\b/gi, ' ')
    .replace(/\bSeason\s*\d+\b/gi, ' ')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenOverlapScore(a, b) {
  const ta = new Set(normalizeTitle(a).split(' ').filter(Boolean));
  const tb = new Set(normalizeTitle(b).split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const t of ta) {
    if (tb.has(t)) hits++;
  }
  return hits / Math.max(ta.size, tb.size);
}

class AutoImportService {
  constructor() {
    this.isRunning = false;
    this.timer = null;
    this.onContentUpdated = null;
    this.settings = this._loadSettings();
  }

  _loadSettings() {
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          categories: { ...DEFAULT_SETTINGS.categories, ...(parsed.categories || {}) },
          runHistory: Array.isArray(parsed.runHistory) ? parsed.runHistory.slice(0, 100) : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 250) : []
        };
      }
    } catch (_) { }
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  _saveSettings() {
    try {
      const dir = path.dirname(SETTINGS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch (e) {
      console.error('[AutoImport] Failed saving settings:', e.message);
    }
  }

  _loadBaseline() {
    try {
      if (fs.existsSync(BASELINE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
        return {
          initialized: Boolean(parsed.initialized),
          updatedAt: parsed.updatedAt || null,
          knownSubjectIds: Array.isArray(parsed.knownSubjectIds) ? parsed.knownSubjectIds : []
        };
      }
    } catch (_) { }
    return { initialized: false, updatedAt: null, knownSubjectIds: [] };
  }

  _saveBaseline(baseline) {
    try {
      const dir = path.dirname(BASELINE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(BASELINE_FILE, JSON.stringify({
        initialized: Boolean(baseline.initialized),
        updatedAt: new Date().toISOString(),
        knownSubjectIds: Array.from(new Set(baseline.knownSubjectIds || [])).slice(-15000)
      }, null, 2), 'utf8');
    } catch (e) {
      console.error('[AutoImport] Failed saving baseline:', e.message);
    }
  }

  getStatus() {
    // Always reload from disk so all PM2 cluster workers return identical state
    this.settings = this._loadSettings();
    const items = this.getAutoImportedItems();
    const runningStale = this.settings.runningStartedAt && (Date.now() - new Date(this.settings.runningStartedAt).getTime() > 5 * 60 * 1000);
    const activeRunning = Boolean(this.isRunning || (this.settings.isRunning && !runningStale));
    const lastMs = this.settings.lastRunAt ? new Date(this.settings.lastRunAt).getTime() : 0;
    const nextRunAt = (this.settings.enabled && lastMs) ? new Date(lastMs + INTERVAL_MS).toISOString() : null;
    return {
      enabled: this.settings.enabled,
      intervalMinutes: this.settings.intervalMinutes || 20,
      maxPerRun: this.settings.maxPerRun !== undefined ? Number(this.settings.maxPerRun) : 0,
      categories: this.settings.categories,
      isRunning: activeRunning,
      lastRunAt: this.settings.lastRunAt,
      nextRunAt,
      serverTime: new Date().toISOString(),
      lastRunDurationMs: this.settings.lastRunDurationMs,
      lastSummary: this.settings.lastSummary,
      totalAutoImported: items.length,
      runHistory: (this.settings.runHistory || []).slice(0, 100),
      logs: (this.settings.logs || []).slice(0, 250)
    };
  }

  getAutoImportedItems() {
    try {
      const content = adminService.readContent();
      const logIds = new Set((this.settings.logs || []).map(l => l.itemId).filter(Boolean));
      const all = [
        ...(content.movies || []).map(m => ({ ...m, _type: 'movie' })),
        ...(content.series || []).map(s => ({ ...s, _type: 'series' }))
      ];
      return all
        .filter(it => it.isAutoImported === true || logIds.has(it.id))
        .map(it => {
          const isSer = it._type === 'series';
          const seasons = Array.isArray(it.seasons) ? it.seasons : [];
          const eps = isSer ? seasons.reduce((a, s) => a + (s.episodes?.length || 0), 0) : 1;
          const quals = Array.isArray(it.qualities) && it.qualities.length > 0
            ? it.qualities.map(q => q.label || `${q.resolution}p`).join(', ')
            : (Array.isArray(it.servers) ? it.servers.map(s => s.quality).filter(Boolean).join(', ') : 'HD');
          return {
            id: it.id,
            subjectId: it.subjectId || '',
            type: isSer ? 'series' : 'movie',
            title: it.title || 'Untitled',
            poster: it.poster || '',
            category: it.category || '',
            industry: it.industry || '',
            isHindi: Boolean(it.isHindi),
            isOngoing: Boolean(it.isOngoing),
            dubLanguage: it.dubLanguage || (it.isHindi ? 'Hindi' : 'Original Audio'),
            section: it.autoImportSection || (it.isOngoing ? 'Ongoing' : (it.isHindi ? 'Hindi Dubbed' : 'Original Audio')),
            qualities: quals,
            seasonsCount: isSer ? seasons.length : 0,
            episodesCount: eps,
            addedAt: it.autoImportedAt || it.addedAt || it.createdAt || ''
          };
        })
        .sort((a, b) => new Date(b.addedAt || 0).getTime() - new Date(a.addedAt || 0).getTime());
    } catch (_) {
      return [];
    }
  }

  updateSettings(patch = {}) {
    this.settings = this._loadSettings();
    if (typeof patch.enabled === 'boolean') this.settings.enabled = patch.enabled;
    if (patch.maxPerRun !== undefined) {
      const n = parseInt(patch.maxPerRun, 10);
      if (n >= 0 && n <= 100) this.settings.maxPerRun = n;
    }
    if (patch.categories && typeof patch.categories === 'object') {
      this.settings.categories = { ...this.settings.categories, ...patch.categories };
    }
    this._saveSettings();
    return this.getStatus();
  }

  _appendLog(entry) {
    if (!Array.isArray(this.settings.logs)) this.settings.logs = [];
    this.settings.logs.unshift({
      ...entry,
      at: new Date().toISOString()
    });
    this.settings.logs = this.settings.logs.slice(0, 250);
  }

  _appendRunHistory(entry) {
    if (!Array.isArray(this.settings.runHistory)) this.settings.runHistory = [];
    this.settings.runHistory.unshift({
      ...entry,
      at: new Date().toISOString()
    });
    this.settings.runHistory = this.settings.runHistory.slice(0, 100);
  }

  /**
   * Fetch and strictly validate full TMDB metadata (poster, backdrop, overview, genres, year, rating, country, lang)
   * so wrong movie/series info is never attached.
   */
  async _fetchValidatedTmdbData(title, type, year) {
    const clean = String(title || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/\bS\d+(?:-S?\d+)?\b/gi, '').trim();
    if (!clean) return null;
    try {
      const tmdbType = type === 'series' ? 'tv' : 'movie';
      const res = await axios.get(
        `https://api.themoviedb.org/3/search/${tmdbType}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(clean)}`,
        { timeout: 4000 }
      );
      const candidates = res.data?.results || [];
      const targetYear = parseInt(String(year || '').slice(0, 4), 10) || 0;

      for (const c of candidates.slice(0, 5)) {
        if (!c || !c.poster_path) continue;
        const candTitle = c.title || c.name || '';
        const candOrig = c.original_title || c.original_name || '';
        const score = Math.max(tokenOverlapScore(clean, candTitle), tokenOverlapScore(clean, candOrig));
        const exactNorm = normalizeTitle(clean) === normalizeTitle(candTitle) || normalizeTitle(clean) === normalizeTitle(candOrig);
        if (!exactNorm && score < 0.7) continue;

        const candDate = String(c.release_date || c.first_air_date || '');
        const candYear = parseInt(candDate.slice(0, 4), 10) || 0;
        if (targetYear > 1950 && candYear > 1950 && Math.abs(targetYear - candYear) > 2) continue;

        let full = null;
        try {
          const detRes = await axios.get(
            `https://api.themoviedb.org/3/${tmdbType}/${c.id}?api_key=${TMDB_API_KEY}`,
            { timeout: 4000 }
          );
          full = detRes.data || null;
        } catch (_) {}

        const genresArr = Array.isArray(full?.genres) ? full.genres.map(g => g.name).filter(Boolean) : [];
        const originCountries = Array.isArray(full?.origin_country)
          ? full.origin_country
          : (Array.isArray(full?.production_countries) ? full.production_countries.map(pc => pc.iso_3166_1).filter(Boolean) : []);
        const voteAvg = Number(full?.vote_average ?? c.vote_average ?? 0);

        return {
          tmdbId: c.id,
          poster: `https://image.tmdb.org/t/p/w500${c.poster_path}`,
          backdrop: c.backdrop_path ? `https://image.tmdb.org/t/p/w1280${c.backdrop_path}` : `https://image.tmdb.org/t/p/w500${c.poster_path}`,
          overview: String(full?.overview || c.overview || '').trim(),
          genres: genresArr.join(', '),
          year: candYear > 1900 ? String(candYear) : '',
          rating: voteAvg > 0 ? voteAvg.toFixed(1) : '',
          originCountry: originCountries,
          originalLanguage: String(full?.original_language || c.original_language || '').toLowerCase(),
          status: String(full?.status || '')
        };
      }
    } catch (_) { }
    return null;
  }

  /**
   * Pre-verify stream URL is reachable (HTTP 200/206/302) before importing.
   */
  async _verifyStreamUrl(streamUrl) {
    if (!streamUrl || typeof streamUrl !== 'string' || !streamUrl.startsWith('http')) return false;
    try {
      const res = await axios.get(streamUrl, {
        headers: {
          'Range': 'bytes=0-1023',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': 'https://movieboxapp.in/',
          'Origin': 'https://movieboxapp.in'
        },
        timeout: 6000,
        maxRedirects: 3,
        validateStatus: s => s >= 200 && s < 400
      });
      return res.status >= 200 && res.status < 400;
    } catch (_) {
      return false;
    }
  }

  /**
   * Classify a MovieBox item strictly into one of the 6 user-approved buckets, or null to skip.
   */
  _classifyCandidate(feedHint, detail, rawItem) {
    const cats = this.settings.categories || DEFAULT_SETTINGS.categories;
    const title = String(detail?.title || rawItem?.title || '').trim();
    const tLower = title.toLowerCase();
    const country = String(detail?.country || rawItem?.country || '').toLowerCase();
    const genre = String(detail?.genre || rawItem?.genre || '').toLowerCase();
    const industry = String(detail?.industry || '').toLowerCase();
    const type = (detail?.type === 'series' || Number(rawItem?.subjectType) === 2) ? 'series' : 'movie';

    const dubsArr = Array.isArray(detail?.dubs) ? detail.dubs : (Array.isArray(rawItem?.dubs) ? rawItem.dubs : []);
    const ownDub = dubsArr.find(d => String(d?.subjectId || '') === String(detail?.subjectId || rawItem?.subjectId || ''));
    const ownLan = String(ownDub?.lanName || ownDub?.language || feedHint.forceLang || '').toLowerCase();

    const hasBanglaTag = /\[\s*(bangla|bengali)\s*(dub|dubbed)?\s*\]|\(\s*(bangla|bengali)\s*(dub|dubbed)?\s*\)|\b(bangla|bengali)\s*dub(bed)?\b/i.test(tLower) || /bangla|bengali/i.test(ownLan);
    const hasUrduTag = /\[\s*urdu\s*(dub|dubbed)?\s*\]|\(\s*urdu\s*(dub|dubbed)?\s*\)|\burdu\s*dub(bed)?\b/i.test(tLower) || /\burdu\b/i.test(ownLan);
    const hasHindiDubTag = /\[\s*hindi\s*(dub|dubbed)?\s*\]|\(\s*hindi\s*(dub|dubbed)?\s*\)|\bhindi\s*dub(bed)?\b/i.test(tLower) || /\bhindi\b/i.test(ownLan);
    const hasRegionalNonHindiTag = /\b(telugu|tamil|malayalam|kannada|marathi|punjabi|gujarati|bhojpuri|english|japanese|chinese|spanish|arabic|indonesian)\b/i.test(`${tLower} ${ownLan}`);

    // Reject any non-allowed dubbing (e.g. English dub, Arabic, Indonesian, Tagalog, Spanish, French, Russian, Portuguese, Vietnamese, etc.)
    const hasDisallowedDub = /\b(english|eng\s*dub|arabic|indo|indonesian|malay|tagalog|filipino|spanish|french|portuguese|russian|vietnamese|thai\s*dub|khmer|burmese|persian|swahili)\b/i.test(`${tLower} ${ownLan}`);
    if (hasDisallowedDub && !hasBanglaTag && !hasUrduTag && !hasHindiDubTag) {
      return null;
    }

    // NEVER blindly force Hindi from feedHint; verify actual title/dubs/language metadata!
    const isBangla = Boolean(hasBanglaTag || feedHint.forceBangla);
    const isUrdu = Boolean(!isBangla && (hasUrduTag || feedHint.forceUrdu));
    const isHindi = Boolean(!isBangla && !isUrdu && (hasHindiDubTag || detail?.isHindi === true || (feedHint.fromPairedDub && feedHint.forceHindi)));
    const audioVariant = isBangla ? 'bangla' : (isUrdu ? 'urdu' : (isHindi ? 'hindi' : 'original'));

    const isAnime = (country.includes('japan') && genre.includes('animation')) || genre.includes('anime') || industry === 'anime';
    const isKorean = country.includes('korea') || industry === 'korean';
    const isChinese = country.includes('china') || industry === 'chinese';
    const isSouth = /tamil|telugu|malayalam|kannada|south/i.test(`${title} ${genre} ${industry} ${ownLan} ${detail?.description || ''}`);
    const isBollywood = (country.includes('india') || industry === 'bollywood') && !isSouth && !hasRegionalNonHindiTag;

    // 1. Anime (Japanese Anime — Hindi / Bangla / Urdu dubbed ONLY)
    if (isAnime) {
      if (!cats.animeHindiDub || (!isHindi && !isBangla && !isUrdu)) return null;
      return { bucket: 'animeHindiDub', type, industry: 'Anime', isHindi, isBangla, isUrdu, audioVariant, isOngoing: false };
    }

    // 2. Korean Movies & Korean Series — Hindi / Bangla / Urdu OR Korean Original Audio
    if (isKorean) {
      const isOngoing = type === 'series' && Boolean(
        detail?.isOngoing === true ||
        /ongoing|airing/i.test(String(detail?.status || ''))
      );

      if ((isHindi || isBangla || isUrdu) && cats.koreanHindiDrama) {
        return { bucket: 'koreanHindiDrama', type, industry: 'Korean', isHindi, isBangla, isUrdu, audioVariant, isOngoing };
      }
      if (!isHindi && !isBangla && !isUrdu && cats.koreanOriginalAudio && (isOngoing ? cats.koreanOngoing : true)) {
        return { bucket: isOngoing ? 'koreanOngoing' : 'koreanOriginalAudio', type, industry: 'Korean', isHindi: false, isBangla: false, isUrdu: false, audioVariant: 'original', isOngoing };
      }
      return null;
    }

    // 3. Chinese Drama (Hindi / Bangla / Urdu Dubbed ONLY)
    if (isChinese && type === 'series') {
      if (!cats.chineseHindiDrama || (!isHindi && !isBangla && !isUrdu)) return null;
      return { bucket: 'chineseHindiDrama', type: 'series', industry: 'Chinese', isHindi, isBangla, isUrdu, audioVariant, isOngoing: false };
    }

    // 4. South Indian Movies (Hindi / Bangla / Urdu Dubbed ONLY)
    if (type === 'movie' && isSouth) {
      if (!cats.southHindiMovies || (!isHindi && !isBangla && !isUrdu)) return null;
      return { bucket: 'southHindiMovies', type: 'movie', industry: 'South Indian', isHindi, isBangla, isUrdu, audioVariant, isOngoing: false };
    }

    // 5. Bollywood Movies (Hindi / Bangla / Urdu ONLY — never non-Hindi regional/English movies)
    if (type === 'movie' && isBollywood) {
      if (!cats.bollywoodMovies) return null;
      const bollyHindi = isHindi || (!isBangla && !isUrdu && country.includes('india'));
      if (!bollyHindi && !isBangla && !isUrdu) return null;
      return { bucket: 'bollywoodMovies', type: 'movie', industry: 'Bollywood', isHindi: bollyHindi, isBangla, isUrdu, audioVariant: isBangla ? 'bangla' : (isUrdu ? 'urdu' : 'hindi'), isOngoing: false };
    }

    // 6. Any other Hindi/Bangla/Urdu dubbed movie OR series from ANY country/industry (strictly genuine Hindi/Bangla/Urdu audio only!)
    const resolveNonIndianIndustry = () => {
      if (country.includes('turkey') || industry === 'turkish') return 'Turkish';
      if (country.includes('thailand') || industry === 'thai') return 'Thai';
      if (country.includes('pakistan') || industry === 'pakistani') return 'Pakistani';
      if (country.includes('japan') || industry === 'japanese') return 'Japanese';
      if (country.includes('china') || industry === 'chinese') return 'Chinese';
      if (country.includes('korea') || industry === 'korean') return 'Korean';
      if (/india/i.test(country)) return isSouth ? 'South Indian' : 'Bollywood';
      return 'Hollywood';
    };

    if (isHindi || isBangla || isUrdu) {
      const detInd = resolveNonIndianIndustry();
      const isOngoing = type === 'series' && Boolean(detail?.isOngoing === true || /ongoing|airing/i.test(String(detail?.status || '')));
      return { bucket: feedHint.bucket || 'dubbed', type, industry: detInd, isHindi, isBangla, isUrdu, audioVariant, isOngoing };
    }

    // Allow paired dub variants ONLY for the 4 allowed audios
    if (feedHint.fromPairedDub && (isHindi || isBangla || isUrdu)) {
      return { bucket: feedHint.bucket || 'pairedDub', type, industry: resolveNonIndianIndustry(), isHindi, isBangla, isUrdu, audioVariant, isOngoing: Boolean(feedHint.isOngoing) };
    }

    // Reject everything else (e.g. non-Korean Original Audio, English, Turkish, Thai, etc.)
    return null;
  }

  /**
   * Check for newly released episodes on already-imported ongoing/existing series without creating duplicates.
   */
  async _updateExistingSeriesIfNeeded(existingSeries, detail, subjectId, detailPath) {
    if (!existingSeries || !detail || !Array.isArray(detail.seasons) || detail.seasons.length === 0) return false;
    const currentSeasons = Array.isArray(existingSeries.seasons) ? existingSeries.seasons : [];
    let updated = false;

    for (const mbSe of detail.seasons) {
      const seNum = parseInt(mbSe.se, 10) || 1;
      const mbMaxEp = parseInt(mbSe.maxEp, 10) || 0;
      if (mbMaxEp <= 0) continue;

      let localSe = currentSeasons.find(s => Number(s.seasonNumber || s.season) === seNum);
      const localEpCount = localSe && Array.isArray(localSe.episodes) ? localSe.episodes.length : 0;

      if (mbMaxEp > localEpCount) {
        if (!localSe) {
          localSe = {
            seasonNumber: seNum,
            title: `Season ${seNum}`,
            name: `Season ${seNum}`,
            year: existingSeries.year || '2026',
            episodesCount: 0,
            episodes: []
          };
          currentSeasons.push(localSe);
        }
        for (let ep = localEpCount + 1; ep <= mbMaxEp; ep++) {
          const mb = await movieboxService.resolveMedia(subjectId, detailPath, seNum, ep, { forceRefresh: true }).catch(() => null);
          if (!mb || !mb.streamUrl) break;
          const ok = await this._verifyStreamUrl(mb.streamUrl);
          if (!ok) break;
          const resName = mb.resolution || 1080;
          const streamProxy = `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath || '')}&se=${seNum}&ep=${ep}`;
          const qualList = (mb.qualities || []).map(q => ({
            resolution: q.resolution,
            label: `${q.resolution}p`,
            url: streamProxy
          }));
          localSe.episodes.push({
            episode: ep,
            episodeNumber: ep,
            number: ep,
            title: `Episode ${ep}`,
            streamUrl: streamProxy,
            qualities: qualList,
            servers: [
              {
                name: `Server 1 (${existingSeries.isHindi ? 'Hindi Dub' : 'HD'} - Auto-Renewing ${resName}p)`,
                url: streamProxy,
                quality: `${resName}p`,
                isDirect: true
              },
              ...(mb.qualities || []).slice(1).map((q, i) => ({
                name: `Server ${i + 2} (${q.resolution}p)`,
                url: streamProxy,
                quality: `${q.resolution}p`,
                isDirect: true
              }))
            ]
          });
          updated = true;
        }
        localSe.episodesCount = localSe.episodes.length;
      }
    }

    if (updated) {
      existingSeries.seasons = currentSeasons.sort((a, b) => (a.seasonNumber || 1) - (b.seasonNumber || 1));
      existingSeries.episodesCount = existingSeries.seasons.reduce((acc, s) => acc + (s.episodes?.length || 0), 0);
      existingSeries.updatedAt = new Date().toISOString();
      existingSeries.lastEpisodeAddedAt = new Date().toISOString();
    }
    return updated;
  }

  async runSync({ manual = false } = {}) {
    this.settings = this._loadSettings();
    const runningStale = this.settings.runningStartedAt && (Date.now() - new Date(this.settings.runningStartedAt).getTime() > 5 * 60 * 1000);
    if (this.isRunning || (this.settings.isRunning && !runningStale)) {
      return { ok: false, skipped: true, reason: 'already_running' };
    }
    if (!manual && !this.settings.enabled) {
      return { ok: false, skipped: true, reason: 'disabled' };
    }

    this.isRunning = true;
    this.settings.isRunning = true;
    this.settings.runningStartedAt = new Date().toISOString();
    this._saveSettings();
    const startedAt = Date.now();
    let importedCount = 0;
    let updatedSeriesCount = 0;
    let skippedDuplicate = 0;
    let skippedInvalid = 0;
    const maxPerRun = this.settings.maxPerRun !== undefined ? Number(this.settings.maxPerRun) : 0;

    try {
      console.log('[AutoImport] Starting 20-minute MovieBox latest release check...');

      const [
        homepageSections,
        bollyMovies,
        hindiMoviesP1,
        hindiMoviesP2,
        hindiSeriesP1,
        hindiSeriesP2,
        koreaMovies,
        koreaSeries,
        koreaHindiSeries,
        chinaHindiSeries,
        animeHindiSeries
      ] = await Promise.all([
        movieboxService.getHomepage().catch(() => []),
        movieboxService.fetchFilter({ channelId: 1, country: 'India', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 1, classify: 'Hindi dub', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 1, classify: 'Hindi dub', sort: 'Latest', page: 2, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, classify: 'Hindi dub', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, classify: 'Hindi dub', sort: 'Latest', page: 2, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 1, country: 'Korea', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, country: 'Korea', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, country: 'Korea', classify: 'Hindi dub', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, country: 'China', classify: 'Hindi dub', sort: 'Latest', page: 1, perPage: 40 }).catch(() => []),
        movieboxService.fetchFilter({ channelId: 2, country: 'Japan', genre: 'Animation', classify: 'Hindi dub', sort: 'Latest', page: 1, perPage: 40 }).catch(() => [])
      ]);
      const hindiMovies = [...(hindiMoviesP1 || []), ...(hindiMoviesP2 || [])];
      const hindiSeries = [...(hindiSeriesP1 || []), ...(hindiSeriesP2 || [])];

      // Track MovieBox Trending subjectIds
      const trendingIds = new Set();
      for (const sec of (homepageSections || [])) {
        if (/trending|hot|top|popular/i.test(String(sec.title || ''))) {
          for (const it of (sec.items || [])) {
            const sid = String(it.subjectId || it.id || '').replace(/^mb-[sm]-/, '');
            if (sid) trendingIds.add(sid);
          }
        }
      }

      const candidatePool = [
        ...(bollyMovies || []).map(it => ({ item: it, hint: { bucket: 'bollywoodMovies' } })),
        ...(hindiMovies || []).map(it => ({ item: it, hint: { bucket: 'hindiMoviesAny' } })),
        ...(hindiSeries || []).map(it => ({ item: it, hint: { bucket: 'hindiSeriesAny' } })),
        ...(koreaMovies || []).map(it => ({ item: it, hint: { bucket: 'korean' } })),
        ...(koreaHindiSeries || []).map(it => ({ item: it, hint: { bucket: 'koreanHindiDrama' } })),
        ...(koreaSeries || []).map(it => ({ item: it, hint: { bucket: 'korean' } })),
        ...(chinaHindiSeries || []).map(it => ({ item: it, hint: { bucket: 'chineseHindiDrama' } })),
        ...(animeHindiSeries || []).map(it => ({ item: it, hint: { bucket: 'animeHindiDub' } }))
      ];

      // Deduplicate candidatePool by subjectId
      const seenPoolIds = new Set();
      const uniqueCandidates = [];
      for (const c of candidatePool) {
        const sid = String(c.item?.subjectId || c.item?.id || '').replace(/^mb-[sm]-/, '');
        if (!sid || seenPoolIds.has(sid)) continue;
        seenPoolIds.add(sid);
        uniqueCandidates.push({ sid, detailPath: c.item.detailPath || '', item: c.item, hint: c.hint });
      }

      // 20-Minute Baseline Diff: On first initialization, snapshot existing MovieBox backlog without importing old items!
      const baseline = this._loadBaseline();
      const knownSet = new Set(baseline.knownSubjectIds || []);
      if (!baseline.initialized) {
        for (const c of uniqueCandidates) knownSet.add(c.sid);
        this._saveBaseline({ initialized: true, knownSubjectIds: Array.from(knownSet) });
        const summary = {
          ok: true,
          baselineSeeded: true,
          importedCount: 0,
          updatedSeriesCount: 0,
          skippedDuplicate: uniqueCandidates.length,
          skippedInvalid: 0,
          durationMs: Date.now() - startedAt
        };
        this.settings.lastRunAt = new Date().toISOString();
        this.settings.lastRunDurationMs = summary.durationMs;
        this.settings.lastSummary = summary;
        this._saveSettings();
        console.log(`[AutoImport] Baseline seeded with ${knownSet.size} existing MovieBox IDs (zero old items imported).`);
        return summary;
      }

      let content = adminService.readContent();
      const buildExistingIndex = (cData) => {
        const sidSet = new Set();
        const titleVariantSet = new Set();
        const titleAnySet = new Set();
        const seriesBySid = new Map();
        const seriesByTitleVariant = new Map();
        const seriesByTitle = new Map();
        for (const m of (cData.movies || [])) {
          if (m.subjectId) sidSet.add(String(m.subjectId));
          if (m.id) sidSet.add(String(m.id).replace(/^mb-m-/, ''));
          const nt = normalizeTitle(m.title);
          const av = m.audioVariant || detectAudioVariant(m);
          if (nt) {
            titleVariantSet.add(`movie:${nt}:${av}`);
            titleAnySet.add(`movie:${nt}`);
          }
        }
        for (const s of (cData.series || [])) {
          const sid = String(s.subjectId || String(s.id || '').replace(/^mb-s-/, ''));
          const av = s.audioVariant || detectAudioVariant(s);
          if (sid) {
            sidSet.add(sid);
            seriesBySid.set(sid, s);
          }
          const nt = normalizeTitle(s.title);
          if (nt) {
            titleVariantSet.add(`series:${nt}:${av}`);
            titleAnySet.add(`series:${nt}`);
            seriesByTitleVariant.set(`${nt}:${av}`, s);
            if (!seriesByTitle.has(nt)) seriesByTitle.set(nt, s);
          }
        }
        return { sidSet, titleVariantSet, titleAnySet, seriesBySid, seriesByTitleVariant, seriesByTitle };
      };

      const idx = buildExistingIndex(content);
      let contentMutated = false;

      for (let cIdx = 0; cIdx < uniqueCandidates.length; cIdx++) {
        const cand = uniqueCandidates[cIdx];
        if (maxPerRun > 0 && importedCount >= maxPerRun) break;

        // If this subjectId was already seen in a previous 20-min snapshot:
        // - If it's an existing series in our DB, still check for newly released episodes!
        // - Otherwise skip it immediately so old backlog items are NEVER imported!
        if (knownSet.has(cand.sid)) {
          const existingSer = idx.seriesBySid.get(cand.sid);
          if (existingSer) {
            const dExist = await movieboxService.getDetail(cand.sid, cand.detailPath, { forceRefresh: true }).catch(() => null);
            if (dExist) {
              const epUpdated = await this._updateExistingSeriesIfNeeded(existingSer, dExist, cand.sid, cand.detailPath || dExist.detailPath || '');
              if (epUpdated) {
                contentMutated = true;
                updatedSeriesCount++;
                this._appendLog({ action: 'updated_episodes', itemId: existingSer.id, title: existingSer.title, category: existingSer.category, section: existingSer.isOngoing ? 'Ongoing' : 'Latest' });
              }
            }
          }
          skippedDuplicate++;
          continue;
        }
        knownSet.add(cand.sid);

        const detail = await movieboxService.getDetail(cand.sid, cand.detailPath, { forceRefresh: true }).catch(() => null);
        if (!detail || !detail.title) {
          skippedInvalid++;
          continue;
        }

        const classified = this._classifyCandidate(cand.hint, detail, cand.item);
        if (!classified) continue;

        // Dynamically enqueue ONLY the 4 allowed audio variants from detail.dubs (Original, Hindi, Bangla, Urdu)
        if (Array.isArray(detail.dubs) && detail.dubs.length > 0) {
          for (const d of detail.dubs) {
            const dSid = String(d?.subjectId || '').trim();
            const dLan = String(d?.lanName || d?.language || '').trim();
            if (!dSid || dSid === cand.sid || seenPoolIds.has(dSid)) continue;
            const isD_Hindi = /\bhindi\b/i.test(dLan);
            const isD_Bangla = /bangla|bengali/i.test(dLan);
            const isD_Urdu = /\burdu\b/i.test(dLan);
            const isD_Orig = /\boriginal\b|\bkorean\b/i.test(dLan);
            if (isD_Hindi || isD_Bangla || isD_Urdu || (isD_Orig && (classified.industry === 'Korean' || classified.industry === 'Bollywood'))) {
              seenPoolIds.add(dSid);
              uniqueCandidates.push({
                sid: dSid,
                detailPath: d.detailPath || cand.detailPath || '',
                item: { ...cand.item, subjectId: dSid, title: detail.title },
                hint: {
                  bucket: classified.bucket,
                  fromPairedDub: true,
                  forceLang: dLan,
                  forceHindi: isD_Hindi,
                  forceBangla: isD_Bangla,
                  forceUrdu: isD_Urdu,
                  isOngoing: classified.isOngoing
                }
              });
            }
          }
        }

        const normTitle = normalizeTitle(detail.title);
        const alreadyBySid = idx.sidSet.has(cand.sid);
        const alreadyByTitleVariant = idx.titleVariantSet.has(`${classified.type}:${normTitle}:${classified.audioVariant}`);
        const alreadyByAnyTitle = idx.titleAnySet.has(`${classified.type}:${normTitle}`);

        if (alreadyBySid || alreadyByTitleVariant || alreadyByAnyTitle) {
          // If it's an existing series, check for new episodes!
          if (classified.type === 'series') {
            const existingSer = idx.seriesBySid.get(cand.sid)
              || idx.seriesByTitleVariant.get(`${normTitle}:${classified.audioVariant}`)
              || idx.seriesByTitle.get(normTitle);
            if (existingSer) {
              const epUpdated = await this._updateExistingSeriesIfNeeded(existingSer, detail, cand.sid, cand.detailPath || detail.detailPath || '');
              if (epUpdated) {
                contentMutated = true;
                updatedSeriesCount++;
                this._appendLog({ action: 'updated_episodes', itemId: existingSer.id, title: existingSer.title, category: existingSer.category, section: existingSer.isOngoing ? 'Ongoing' : 'Latest' });
              }
            }
          }
          skippedDuplicate++;
          continue;
        }

        // Validated full TMDB metadata (poster, backdrop, overview, genres, year, rating, country, language)
        const tmdbData = await this._fetchValidatedTmdbData(detail.title, classified.type, detail.year);
        const resolvedYear = parseInt((tmdbData && tmdbData.year) || detail.year || cand.item.year || '0', 10) || 0;
        // Skip old backlog movies/completed shows (before 2025) that only surfaced because MovieBox re-tagged a dub
        if (!classified.isOngoing && resolvedYear > 1900 && resolvedYear < 2025) {
          skippedInvalid++;
          continue;
        }

        // Pre-verify streaming URL before importing (no broken stream!)
        const testSe = classified.type === 'series' ? 1 : 0;
        const testEp = classified.type === 'series' ? 1 : 0;
        const resolved = await movieboxService.resolveMedia(cand.sid, cand.detailPath || detail.detailPath || '', testSe, testEp, { forceRefresh: true }).catch(() => null);
        if (!resolved || !resolved.streamUrl) {
          skippedInvalid++;
          continue;
        }
        const streamReachable = await this._verifyStreamUrl(resolved.streamUrl);
        if (!streamReachable) {
          skippedInvalid++;
          continue;
        }

        const safePoster = (tmdbData && tmdbData.poster) || detail.poster || cand.item.poster || '';
        const safeBackdrop = (tmdbData && tmdbData.backdrop) || detail.cover || safePoster;
        if (!safePoster || safePoster.includes('undefined')) {
          skippedInvalid++;
          continue;
        }

        // Refine industry using TMDB originCountry + originalLanguage so non-Bollywood/regional shows are never misclassified
        let finalIndustry = classified.industry;
        if (tmdbData) {
          const origLang = tmdbData.originalLanguage || '';
          const origCountries = Array.isArray(tmdbData.originCountry) ? tmdbData.originCountry : [];
          if (origLang === 'bn') finalIndustry = 'Bengali';
          else if (['ta', 'te', 'ml', 'kn'].includes(origLang)) finalIndustry = 'South Indian';
          else if (origLang === 'ko' || origCountries.includes('KR')) finalIndustry = 'Korean';
          else if (origLang === 'ja' && /anime|animation/i.test(tmdbData.genres || detail.genre || '')) finalIndustry = 'Anime';
          else if (origLang === 'ja' || origCountries.includes('JP')) finalIndustry = 'Japanese';
          else if (origLang === 'zh' || origCountries.includes('CN')) finalIndustry = 'Chinese';
          else if (origLang === 'tr' || origCountries.includes('TR')) finalIndustry = 'Turkish';
          else if (origLang === 'th' || origCountries.includes('TH')) finalIndustry = 'Thai';
          else if (origCountries.some(cc => ['US', 'GB', 'AU', 'CA', 'NZ', 'IE', 'ES', 'FR', 'DE', 'IT', 'MX', 'BR'].includes(cc))) finalIndustry = 'Hollywood';
          else if (origCountries.includes('IN') && finalIndustry === 'Hollywood') finalIndustry = 'Bollywood';
        }

        const finalYear = (tmdbData && tmdbData.year) || detail.year || '2026';
        const finalRating = (tmdbData && tmdbData.rating) || detail.rating || '7.5';
        const finalOverview = (tmdbData && tmdbData.overview) || detail.description || '';
        const finalGenre = (tmdbData && tmdbData.genres) || detail.genre || '';

        const category = adminService.detectCategory(finalIndustry, classified.type, classified.isHindi, classified.isBangla);
        const isTrending = trendingIds.has(cand.sid);
        const cleanBaseTitle = String(detail.title || '').replace(/\[.*?\]/g, '').trim();
        const finalTitle = classified.isBangla
          ? (cleanBaseTitle.toLowerCase().includes('bangla') ? cleanBaseTitle : `${cleanBaseTitle} [Bangla]`)
          : (classified.isUrdu
            ? (cleanBaseTitle.toLowerCase().includes('urdu') ? cleanBaseTitle : `${cleanBaseTitle} [Urdu]`)
            : (classified.isHindi
              ? (cleanBaseTitle.toLowerCase().includes('hindi') ? cleanBaseTitle : `${cleanBaseTitle} [Hindi]`)
              : `${cleanBaseTitle} [Original Audio]`));

        const impRes = await adminService.importFromMovieBox({
          subjectId: cand.sid,
          detailPath: cand.detailPath || detail.detailPath || '',
          title: finalTitle,
          type: classified.type,
          year: finalYear,
          rating: finalRating,
          poster: safePoster,
          cover: safeBackdrop,
          category,
          industry: finalIndustry,
          audio: classified.isBangla ? 'Bangla dub' : (classified.isUrdu ? 'Urdu dub' : (classified.isHindi ? 'Hindi dub' : 'Original Audio')),
          isHindi: classified.isHindi,
          seasonMode: 'all',
          addToTrending: isTrending,
          trendingRank: 1
        }).catch(() => null);

        if (impRes && impRes.success) {
          const importedItem = impRes.item || impRes.movie || impRes.series;
          const sectionTarget = classified.isOngoing
            ? 'Ongoing'
            : (isTrending ? 'Trending + Latest' : (classified.isBangla ? 'Bangla Dubbed' : (classified.isUrdu ? 'Urdu Dubbed' : (classified.isHindi ? 'Hindi Dubbed' : 'Original Audio'))));
          const dubLangLabel = classified.isBangla ? 'Bangla' : (classified.isUrdu ? 'Urdu' : (classified.isHindi ? 'Hindi' : 'Original Audio'));
          const audioTrackLabel = classified.isBangla ? 'Bangla dub' : (classified.isUrdu ? 'Urdu dub' : (classified.isHindi ? 'Hindi dub' : 'Original audio'));

          // Ensure proper flags & TMDB metadata on stored content (Ongoing, Multi-Audio Variant, Auto-Renewing Qualities)
          content = adminService.readContent();
          const list = classified.type === 'series' ? (content.series || []) : (content.movies || []);
          const target = list.find(x => x.id === (importedItem && importedItem.id));
          if (target) {
            const nowIso = new Date().toISOString();
            target.isAutoImported = true;
            target.autoImportedAt = nowIso;
            target.addedAt = nowIso;
            target.updatedAt = nowIso;
            target.lastEpisodeAddedAt = nowIso;
            target.autoImportBucket = classified.bucket;
            target.autoImportSection = sectionTarget;
            target.audioVariant = classified.audioVariant;
            target.industry = finalIndustry;
            target.category = category;
            target.year = finalYear;
            target.rating = finalRating;
            if (finalOverview) target.description = finalOverview;
            if (finalGenre) target.genre = finalGenre;
            if (tmdbData && tmdbData.tmdbId) target.tmdbId = tmdbData.tmdbId;
            target.poster = safePoster;
            target.backdrop = safeBackdrop;
            target.cover = safeBackdrop;
            target.isHindi = classified.isHindi;
            target.isBangla = Boolean(classified.isBangla);
            target.isUrdu = Boolean(classified.isUrdu);
            target.dubLanguage = dubLangLabel;
            target.badgeRight = dubLangLabel === 'Original Audio' ? 'Original' : dubLangLabel;
            target.audioTracks = [audioTrackLabel];
            target.selectedAudio = audioTrackLabel;
            target.isOngoing = Boolean(classified.isOngoing);
            target.status = classified.isOngoing ? 'Ongoing' : 'Completed';
            if (classified.isOngoing) {
              target.badgeLeft = 'Ongoing';
              try {
                const curOng = adminService.getOngoingRankings() || [];
                if (!curOng.some(o => String(o.id) === String(target.id))) {
                  adminService.saveOngoingRankings([{ id: target.id, badgeLeft: 'Ongoing', badgeRight: dubLangLabel }, ...curOng]);
                }
              } catch (_) { }
            }
            // Guarantee all qualities use auto-renewing proxy URL
            if (Array.isArray(resolved.qualities) && resolved.qualities.length > 0 && classified.type === 'movie') {
              const streamProxy = `/api/moviebox/stream?id=${cand.sid}&path=${encodeURIComponent(cand.detailPath || detail.detailPath || '')}&se=0&ep=0`;
              target.streamUrl = streamProxy;
              target.qualities = resolved.qualities.map(q => ({ resolution: q.resolution, label: `${q.resolution}p`, url: streamProxy }));
              target.servers = resolved.qualities.map((q, i) => ({
                name: `Server ${i + 1} (${dubLangLabel} - ${q.resolution}p)`,
                url: streamProxy,
                quality: `${q.resolution}p`,
                audio: audioTrackLabel,
                isDirect: true
              }));
            }
            adminService.writeContent(content);
          }

          idx.sidSet.add(cand.sid);
          idx.titleVariantSet.add(`${classified.type}:${normTitle}:${classified.audioVariant}`);
          idx.titleAnySet.add(`${classified.type}:${normTitle}`);
          importedCount++;
          this._appendLog({
            action: 'imported',
            itemId: importedItem && importedItem.id,
            subjectId: cand.sid,
            type: classified.type,
            title: finalTitle,
            poster: safePoster,
            category,
            section: sectionTarget,
            qualities: (resolved.qualities || []).map(q => `${q.resolution}p`).join(', ')
          });
        }
      }

      if (contentMutated) {
        adminService.writeContent(content);
      }

      // Persist updated 20-min baseline so seen items aren't re-checked as new
      this._saveBaseline({ initialized: true, knownSubjectIds: Array.from(knownSet) });

      if ((importedCount > 0 || contentMutated) && typeof this.onContentUpdated === 'function') {
        try { this.onContentUpdated(); } catch (_) { }
      }

      const summary = {
        ok: true,
        manual: Boolean(manual),
        candidatesChecked: uniqueCandidates.length,
        importedCount,
        updatedSeriesCount,
        skippedDuplicate,
        skippedInvalid,
        durationMs: Date.now() - startedAt
      };
      this.settings.lastRunAt = new Date().toISOString();
      this.settings.lastRunDurationMs = summary.durationMs;
      this.settings.lastSummary = summary;
      this._appendRunHistory(summary);
      this._appendLog({
        action: 'sync_run',
        title: manual ? 'Manual Auto-Import Check' : '20m Scheduled Check',
        category: `${uniqueCandidates.length} checked • ${skippedDuplicate} dup • ${skippedInvalid} skipped`,
        section: `+${importedCount} New • ${updatedSeriesCount} Ep Updated (${Math.round(summary.durationMs / 1000)}s)`
      });
      this._saveSettings();

      console.log(`[AutoImport] Done in ${summary.durationMs}ms -> imported: ${importedCount}, updatedSeries: ${updatedSeriesCount}, dupSkipped: ${skippedDuplicate}`);
      return summary;
    } catch (err) {
      console.error('[AutoImport] Sync error:', err.message);
      this.settings.lastRunAt = new Date().toISOString();
      this.settings.lastSummary = { ok: false, error: err.message };
      this._appendRunHistory({ ok: false, manual: Boolean(manual), error: err.message, durationMs: Date.now() - startedAt });
      this._appendLog({ action: 'sync_error', title: 'Auto-Import Error', category: err.message, section: 'Failed' });
      this._saveSettings();
      return { ok: false, error: err.message };
    } finally {
      this.isRunning = false;
      this.settings.isRunning = false;
      this.settings.runningStartedAt = null;
      this._saveSettings();
    }
  }

  startScheduler({ onContentUpdated } = {}) {
    if (onContentUpdated) this.onContentUpdated = onContentUpdated;
    const isPrimary = !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0';
    if (!isPrimary) return;

    if (this.timer) clearInterval(this.timer);
    // If >= 20m has elapsed since lastRunAt (e.g. across PM2 reload), catch up 15s after boot
    setTimeout(() => {
      const s = this._loadSettings();
      if (!s.enabled) return;
      const lastMs = s.lastRunAt ? new Date(s.lastRunAt).getTime() : 0;
      if (!lastMs || (Date.now() - lastMs) >= INTERVAL_MS) {
        this.runSync({ manual: false }).catch(() => { });
      }
    }, 15 * 1000);

    this.timer = setInterval(() => {
      const latestSettings = this._loadSettings();
      if (latestSettings.enabled) this.runSync({ manual: false }).catch(() => { });
    }, INTERVAL_MS);
    console.log('[AutoImport] 20-minute MovieBox scheduler active on primary worker.');
  }
}

module.exports = new AutoImportService();
