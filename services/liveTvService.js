/**
 * FOBS TV - Live TV Service
 * Powered by IPTV-ORG (https://github.com/iptv-org/iptv)
 * Provides verified Bangladesh, India, Sports, News and International Live TV channels with HLS streams.
 */

const axios = require('axios');
const https = require('https');

const IPTV_ORG_BASE = 'https://iptv-org.github.io/iptv';
const FAMELACK_BASE = 'https://raw.githubusercontent.com/famelack/famelack-data/main/tv/raw';
const liveProbeHttpsAgent = new https.Agent({ keepAlive: true, rejectUnauthorized: false, maxSockets: 40 });

class LiveTVService {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Parse M3U playlist into structured channel objects
   */
  _parseM3U(m3uContent, countryCode = 'bd') {
    const lines = m3uContent.split('\n');
    const channels = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXTINF:')) {
        const commaIdx = line.indexOf(',');
        const rawName = commaIdx !== -1 ? line.substring(commaIdx + 1).trim() : 'Unknown';
        const cleanName = rawName.replace(/\[.*?\]|\(.*?\)/g, '').trim() || rawName;

        const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
        const groupMatch = line.match(/group-title="([^"]+)"/i);
        const group = groupMatch ? groupMatch[1] : '';

        let url = '';
        for (let j = i + 1; j < lines.length; j++) {
          const next = lines[j].trim();
          if (next && !next.startsWith('#')) {
            url = next;
            i = j;
            break;
          }
        }

        if (url && url.startsWith('http')) {
          let category = countryCode === 'bd' ? 'Bangladesh' : 'Indian Live TV';
          const lowerGroup = group.toLowerCase();
          const lowerName = cleanName.toLowerCase();

          if (lowerGroup.includes('sport') || lowerName.includes('sport') || lowerName.includes('cricket')) {
            category = 'Sports';
          } else if (lowerGroup.includes('news') || lowerName.includes('news')) {
            category = 'News';
          } else if (lowerGroup.includes('music') || lowerName.includes('music')) {
            category = 'Music';
          } else if (countryCode === 'bd') {
            category = 'Bangladesh';
          }

          const id = `tv-${countryCode}-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`.replace(/_+/g, '_').slice(0, 50);

          channels.push({
            id,
            name: cleanName,
            title: cleanName,
            category,
            language: countryCode === 'bd' ? 'Bangla' : 'Hindi',
            country: countryCode,
            streamUrl: url,
            streamType: 'hls',
            logo: logoMatch ? logoMatch[1] : '',
            poster: logoMatch ? logoMatch[1] : '',
            badge: 'LIVE'
          });
        }
      }
    }

    return channels;
  }

  /**
   * Fetches channels for a given country code ('bd' for Bangladesh, 'in' for India, etc.)
   */
  async getChannelsByCountry(countryCode = 'bd') {
    const code = countryCode.toLowerCase();
    const cached = this.cache.get(code);
    if (cached && cached.expireAt > Date.now()) {
      return cached.channels;
    }

    // 1. Try IPTV-ORG (Primary high quality source)
    try {
      const res = await axios.get(`${IPTV_ORG_BASE}/countries/${code}.m3u`, {
        timeout: 10000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      });
      if (res.data && res.data.includes('#EXTINF:')) {
        const channels = this._parseM3U(res.data, code);
        if (channels.length > 0) {
          this.cache.set(code, {
            channels,
            expireAt: Date.now() + 6 * 60 * 60 * 1000
          });
          return channels;
        }
      }
    } catch (err) {
      console.warn(`IPTV-ORG country fetch (${code}) failed: ${err.message}. Trying fallback.`);
    }

    // 2. Fallback to famelack JSON
    try {
      const res = await axios.get(`${FAMELACK_BASE}/countries/${code}.json`, {
        timeout: 8000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      });
      const data = res.data || [];
      const channels = [];

      for (const c of data) {
        const name = c.name || 'Unknown Channel';
        const sources = c.sources || {};
        const iptvUrls = [
          ...(c.stream_urls || []),
          ...(sources.streams || [])
        ].filter(u => u && typeof u === 'string' && u.trim().startsWith('http'));

        const logo = c.logo || c.logo_url || c.image || '';

        if (iptvUrls.length > 0) {
          channels.push({
            id: `tv-${code}-${(c.nanoid || name.replace(/[^a-z0-9]/gi, '_')).toLowerCase()}`,
            name,
            title: name,
            category: code === 'bd' ? 'Bangladesh' : 'Indian Live TV',
            logo,
            poster: logo,
            streamUrl: iptvUrls[0],
            streamType: 'hls',
            badge: 'LIVE',
            country: code
          });
        }
      }

      this.cache.set(code, {
        channels,
        expireAt: Date.now() + 6 * 60 * 60 * 1000
      });
      return channels;
    } catch (err) {
      console.error(`LiveTVService getChannelsByCountry(${code}) error:`, err.message);
      return [];
    }
  }

  /**
   * Fetches live auto-updating Sports HLS channels from Rangdhonu public JSON feeds:
   * - Tapmad BD Live Sports
   * - SonyLIV Live Sports (Akamai HLS)
   * - FanCode Live Sports (Cricket / Football HLS)
   */
  async getRangdhonuLiveSports() {
    const cacheKey = '__rangdhonu_live_sports__';
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expireAt > Date.now()) {
      return cached.channels;
    }

    const TAPMAD_URL = 'https://gist.githubusercontent.com/albatr0ssss/3cff7a26be49b1d352c15f615067e7cd/raw/tapmad_bd.json';
    const SONYLIV_URL = 'https://raw.githubusercontent.com/sayanpal514-hue/SONYLIV-AUTO-UPDATED-PLAYLIST/main/sonyliv.json';
    const FANCODE_URL = 'https://rangdhonutv.tasinazadkafi99.workers.dev/fancode-api';
    const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' };

    const safeGet = (url) => axios.get(url, { timeout: 6000, headers }).then(r => r.data).catch(() => null);
    const [tapmadData, sonylivData, fancodeData] = await Promise.all([
      safeGet(TAPMAD_URL),
      safeGet(SONYLIV_URL),
      safeGet(FANCODE_URL)
    ]);

    const channels = [];
    const seenUrls = new Set();

    const pushChannel = (ch) => {
      if (!ch || !ch.streamUrl || !/^https?:\/\//i.test(ch.streamUrl)) return;
      const cleanUrl = ch.streamUrl.trim();
      if (seenUrls.has(cleanUrl)) return;
      seenUrls.add(cleanUrl);
      channels.push({ ...ch, streamUrl: cleanUrl, type: 'liveTv', streamType: 'hls', badge: 'LIVE' });
    };

    // 1. SonyLIV Live Matches
    if (sonylivData && Array.isArray(sonylivData.matches)) {
      for (const m of sonylivData.matches) {
        if (!m || !m.isLive) continue;
        const url = m.dai_url || m.pub_url || m.stream_url || '';
        if (!url || !/^https?:\/\//i.test(url)) continue;
        const name = (m.match_name || m.event_name || m.broadcast_channel || 'SonyLIV Live').trim();
        const logo = m.src || m.logo || '';
        pushChannel({
          id: `rangdhonu-sonyliv-${String(m.contentId || name).replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 42)}`,
          name: `${name} (SonyLIV)`,
          title: `${name} (SonyLIV)`,
          category: 'Sports',
          language: m.audioLanguageName || 'English',
          country: 'in',
          logo,
          poster: logo,
          streamUrl: url,
          source: 'rangdhonu-sonyliv'
        });
      }
    }

    // 2. Tapmad BD Live Matches
    if (tapmadData && Array.isArray(tapmadData.Matches)) {
      for (const m of tapmadData.Matches) {
        if (!m) continue;
        const rawStreams = Array.isArray(m.stream_url) ? m.stream_url : (typeof m.stream_url === 'string' ? [m.stream_url] : []);
        const url = rawStreams.find(u => typeof u === 'string' && /^https?:\/\//i.test(u));
        const isLive = String(m.Status || '').toUpperCase() === 'LIVE' || Boolean(url);
        if (!isLive || !url) continue;
        const name = (m.VideoName || m.CategoryName || 'Tapmad Live').trim();
        const logo = m.ThumbnailTV || m.ThumbnailStandard || '';
        pushChannel({
          id: `rangdhonu-tapmad-${String(m.EntityId || name).replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 42)}`,
          name: `${name} (Tapmad Live)`,
          title: `${name} (Tapmad Live)`,
          category: 'Sports',
          language: 'English',
          country: 'bd',
          logo,
          poster: logo,
          streamUrl: url,
          source: 'rangdhonu-tapmad'
        });
      }
    }

    // 3. FanCode Live Matches
    if (fancodeData && Array.isArray(fancodeData.matches)) {
      for (const m of fancodeData.matches) {
        if (!m) continue;
        const isLive = String(m.status || '').toUpperCase() === 'LIVE' || m.isLive === true;
        const url = m.stream_url || m.adfree_url || m.dai_url || '';
        if (!isLive || !url || !/^https?:\/\//i.test(url)) continue;
        const name = (m.match_name || m.title || 'FanCode Live').trim();
        const logo = m.logo || m.image || '';
        pushChannel({
          id: `rangdhonu-fancode-${String(m.match_id || name).replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 42)}`,
          name: `${name} (FanCode)`,
          title: `${name} (FanCode)`,
          category: 'Sports',
          language: m.language || 'English',
          country: 'in',
          logo,
          poster: logo,
          streamUrl: url,
          referer: m.referer || 'https://fancode.com/',
          userAgent: m['user-agent'] || '',
          source: 'rangdhonu-fancode'
        });
      }
    }

    this.cache.set(cacheKey, {
      channels,
      expireAt: Date.now() + 3 * 60 * 1000 // Refresh live matches every 3 minutes
    });
    return channels;
  }

  /**
   * 100% Dynamic Auto-Updating MovieBox Live Sports Matches (Football, Cricket, etc.)
   * Pulls upcoming & live matches with exact startTime timestamps, team logos, live scores & auto-removes ended matches!
   */
  async getMovieBoxLiveSports() {
    const cacheKey = 'moviebox_live_sports';
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expireAt > Date.now()) {
      return cached.matches;
    }

    const https = require('https');
    const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
      'Accept': 'application/json',
      'x-client-info': JSON.stringify({ timezone: 'Asia/Dhaka' })
    };

    const rawMatches = [];
    const seenIds = new Set();
    try {
      const r = await axios.get('https://h5.aoneroom.com/wefeed-h5-bff/web/home', {
        headers,
        httpsAgent: agent,
        timeout: 8000
      });
      const op = r.data?.data?.operatingList || [];
      for (const g of op) {
        if (g.type !== 'SPORT_LIVE' || !Array.isArray(g.liveList)) continue;
        for (const m of g.liveList) {
          const mid = String(m?.matchId || m?.id || '').trim();
          if (!mid || seenIds.has(mid)) continue;
          if (/ended|finish|cancel/i.test(String(m.status || ''))) continue;
          seenIds.add(mid);
          rawMatches.push(m);
        }
      }
    } catch (e) {
      console.warn('[LiveTVService] MovieBox sports home fetch warning:', e.message);
    }

    // Enrich top 12 matches in parallel with league & live status from match-detail
    const enriched = await Promise.all(rawMatches.slice(0, 12).map(async (m) => {
      const mid = String(m.matchId || m.id);
      let detail = null;
      try {
        const dr = await axios.get(`https://h5.aoneroom.com/wefeed-h5-bff/live/match-detail?id=${encodeURIComponent(mid)}`, {
          headers,
          httpsAgent: agent,
          timeout: 4500
        });
        detail = dr.data?.data || null;
      } catch (_) {}

      const status = String(detail?.status || m.status || 'MatchNotStart');
      if (/ended|finish|cancel/i.test(status)) return null;
      const isLive = detail?.statusLive === 'Live' || /ing|live/i.test(status);
      const t1 = detail?.team1 || m.team1 || {};
      const t2 = detail?.team2 || m.team2 || {};
      const startTime = Number(detail?.startTime || m.startTime || 0) || 0;

      return {
        id: `mbsport_${mid}`,
        matchId: mid,
        title: `${t1.name || 'Team 1'} vs ${t2.name || 'Team 2'}`,
        league: detail?.league || 'Live Sports',
        round: detail?.matchRound || '',
        sportType: detail?.type || t1.type || 'football',
        startTime,
        status,
        isLive,
        team1: {
          name: t1.name || 'Team 1',
          abbr: t1.abbreviation || (t1.name || 'T1').slice(0, 3).toUpperCase(),
          avatar: t1.avatar || '',
          score: String(t1.score ?? '0')
        },
        team2: {
          name: t2.name || 'Team 2',
          abbr: t2.abbreviation || (t2.name || 'T2').slice(0, 3).toUpperCase(),
          avatar: t2.avatar || '',
          score: String(t2.score ?? '0')
        },
        poster: m.image?.url || t1.avatar || '',
        streamEndpoint: `/api/mbsports/stream/${mid}`
      };
    }));

    const matches = enriched
      .filter(Boolean)
      .sort((a, b) => {
        if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
        return (a.startTime || 0) - (b.startTime || 0);
      });

    this.cache.set(cacheKey, {
      matches,
      expireAt: Date.now() + 60 * 1000 // Refresh every 60 seconds!
    });
    return matches;
  }

  /**
   * Resolve fresh live stream URLs for a MovieBox Sport matchId on demand
   */
  async getMovieBoxSportStream(matchId) {
    const mid = String(matchId || '').trim();
    if (!mid) throw new Error('matchId is required');
    const https = require('https');
    const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
    const dr = await axios.get(`https://h5.aoneroom.com/wefeed-h5-bff/live/match-detail?id=${encodeURIComponent(mid)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
        'Accept': 'application/json',
        'x-client-info': JSON.stringify({ timezone: 'Asia/Dhaka' })
      },
      httpsAgent: agent,
      timeout: 8000
    });
    const d = dr.data?.data;
    if (!d) throw new Error('Match not found');

    const isLive = d.statusLive === 'Live' || /ing|live/i.test(String(d.status || ''));
    const streams = [];
    const pushUrl = (label, rawUrl) => {
      const u = String(rawUrl || '').trim();
      if (u && /^https?:\/\//i.test(u) && !streams.some(s => s.url === u)) {
        streams.push({ name: label || `Server ${streams.length + 1}`, url: u });
      }
    };

    pushUrl('Server 1 (HD)', d.playPath);
    pushUrl('Server 2 (Live)', d.liveSourceUrl);
    if (Array.isArray(d.playSource)) {
      d.playSource.forEach((p, idx) => pushUrl(p?.name || p?.title || `Server ${idx + 1}`, p?.url || p?.playUrl || p?.path || p));
    }
    if (Array.isArray(d.liveLines)) {
      d.liveLines.forEach((l, idx) => pushUrl(l?.name || l?.label || `Line ${idx + 1}`, l?.url || l?.playUrl || l?.streamUrl || l?.path));
    }

    return {
      success: streams.length > 0,
      matchId: mid,
      title: `${d.team1?.name || 'Team 1'} vs ${d.team2?.name || 'Team 2'}`,
      league: d.league || 'Live Sports',
      isLive,
      status: d.status || '',
      startTime: Number(d.startTime || 0) || 0,
      streamUrl: streams[0]?.url || '',
      streams
    };
  }

  /**
   * Normalize a Live TV channel name for smart duplicate matching across sources
   * (e.g. "Somoy TV (720p) [HD]" -> "somoytv", "Star Sports 1 HD" -> "starsports1").
   */
  _normalizeChannelKey(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/\[.*?\]|\(.*?\)/g, ' ')
      .replace(/\b(hd|fhd|uhd|sd|4k|1080p|720p|480p|live|official|channel|stream)\b/g, ' ')
      .replace(/[^a-z0-9]/g, '')
      .trim();
  }

  /**
   * Auto-updating dynamic IPTV-ORG channels (BD, India, Sports, Kids, News).
   * Filters clean HTTPS .m3u8 streams, excludes geo-blocked/dead/YouTube embeds,
   * and caches for 6 hours (with instant non-blocking background refresh).
   */
  async getDynamicIptvOrgChannels() {
    const cacheKey = 'dynamic_iptv_org_all_v1';
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expireAt > Date.now()) {
      return cached.channels;
    }

    const sources = [
      { url: `${IPTV_ORG_BASE}/countries/bd.m3u`, defaultCat: 'Bangladesh', lang: 'Bangla', country: 'bd', limit: 60, requireLogo: false },
      { url: `${IPTV_ORG_BASE}/countries/in.m3u`, defaultCat: 'Indian TV', lang: 'Hindi', country: 'in', limit: 60, requireLogo: true },
      { url: `${IPTV_ORG_BASE}/categories/sports.m3u`, defaultCat: 'Sports', lang: 'English', country: 'int', limit: 45, requireLogo: true },
      { url: `${IPTV_ORG_BASE}/categories/kids.m3u`, defaultCat: 'Kids', lang: 'English', country: 'int', limit: 35, requireLogo: true },
      { url: `${IPTV_ORG_BASE}/categories/news.m3u`, defaultCat: 'News', lang: 'English', country: 'int', limit: 35, requireLogo: true }
    ];

    const results = await Promise.allSettled(sources.map(async (src) => {
      const res = await axios.get(src.url, {
        timeout: 9000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      });
      const text = String(res.data || '');
      if (!text.includes('#EXTINF:')) return [];

      const lines = text.split('\n');
      const picked = [];
      for (let i = 0; i < lines.length && picked.length < src.limit; i++) {
        const line = lines[i].trim();
        if (!line.startsWith('#EXTINF:')) continue;

        const commaIdx = line.indexOf(',');
        const rawName = commaIdx !== -1 ? line.substring(commaIdx + 1).trim() : '';
        if (!rawName || /\[geo-blocked\]|\[not 24\/7\]/i.test(rawName)) continue;

        const cleanName = rawName.replace(/\[.*?\]|\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
        if (!cleanName || cleanName.length < 2) continue;

        const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
        const logo = logoMatch ? logoMatch[1].trim() : '';
        if (src.requireLogo && !logo) continue;

        const groupMatch = line.match(/group-title="([^"]+)"/i);
        const group = (groupMatch ? groupMatch[1] : '').toLowerCase();

        let streamUrl = '';
        for (let j = i + 1; j < lines.length; j++) {
          const next = lines[j].trim();
          if (next && !next.startsWith('#')) {
            streamUrl = next;
            i = j;
            break;
          }
        }

        if (!streamUrl || !/^https:\/\//i.test(streamUrl)) continue;
        if (!/\.m3u8(\?|$|#)|\/hls\/|\/live\//i.test(streamUrl)) continue;
        if (/filex\.me|youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|facebook\.com|vimeo\.com/i.test(streamUrl)) continue;

        let category = src.defaultCat;
        const lowerName = cleanName.toLowerCase();
        if (src.country === 'bd' || src.country === 'in') {
          if (group.includes('sport') || lowerName.includes('sport') || lowerName.includes('cricket')) category = 'Sports';
          else if (group.includes('kids') || group.includes('cartoon') || lowerName.includes('cartoon') || lowerName.includes('kids')) category = 'Kids';
          else if (group.includes('news') || lowerName.includes('news')) category = 'News';
          else if (group.includes('music') || lowerName.includes('music')) category = 'Music';
        }

        const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 42);
        picked.push({
          id: `iptv-${src.country}-${slug}`,
          name: cleanName,
          title: cleanName,
          category,
          language: src.lang,
          country: src.country,
          streamUrl,
          streamType: 'hls',
          logo,
          poster: logo,
          badge: 'LIVE',
          type: 'liveTv',
          source: 'iptv-org'
        });
      }
      return picked;
    }));

    const allChannels = [];
    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        allChannels.push(...r.value);
      }
    }

    if (allChannels.length > 0) {
      this.cache.set(cacheKey, {
        channels: allChannels,
        expireAt: Date.now() + 6 * 60 * 60 * 1000
      });
    } else if (cached && Array.isArray(cached.channels)) {
      return cached.channels;
    }

    return allChannels;
  }

  async probeLiveStream(url, extraHeaders = {}, timeoutMs = 4000) {
    const clean = String(url || '').trim();
    if (!clean || !/^https?:\/\//i.test(clean)) return false;
    if (!this._healthCache) this._healthCache = new Map();
    const hit = this._healthCache.get(clean);
    if (hit && hit.expireAt > Date.now()) return hit.ok;

    let ok = false;
    try {
      const r = await axios.get(clean, {
        timeout: timeoutMs,
        httpsAgent: liveProbeHttpsAgent,
        maxRedirects: 4,
        responseType: 'stream',
        validateStatus: () => true,
        headers: {
          'User-Agent': 'VLC/3.0.18 LibVLC/3.0.18',
          'Accept': '*/*',
          ...extraHeaders
        }
      });
      ok = r.status >= 200 && r.status < 400;
      if (ok && /\.m3u8(\?|$|#)/i.test(clean)) {
        const sample = await new Promise((resolve) => {
          let buf = '';
          const tm = setTimeout(() => { try { r.data.destroy(); } catch (_) {} resolve(buf); }, 2500);
          r.data.on('data', (chunk) => {
            buf += chunk.toString('utf8');
            if (buf.length >= 64) { clearTimeout(tm); try { r.data.destroy(); } catch (_) {} resolve(buf); }
          });
          r.data.on('end', () => { clearTimeout(tm); resolve(buf); });
          r.data.on('error', () => { clearTimeout(tm); resolve(buf); });
        });
        if (sample && !/#EXTM3U/i.test(sample) && /<html|not found|forbidden|denied/i.test(sample)) {
          ok = false;
        }
      } else if (r.data && typeof r.data.destroy === 'function') {
        r.data.destroy();
      }
    } catch (_) {
      ok = false;
    }

    this._healthCache.set(clean, {
      ok,
      expireAt: Date.now() + (ok ? 12 * 60 * 1000 : 8 * 60 * 1000)
    });
    return ok;
  }

  async filterHealthyLiveChannels(channels) {
    const list = Array.isArray(channels) ? channels : [];
    if (list.length === 0) return [];
    const CONCURRENCY = 20;
    const healthy = [];

    for (let i = 0; i < list.length; i += CONCURRENCY) {
      const batch = list.slice(i, i + CONCURRENCY);
      const checked = await Promise.all(batch.map(async (ch) => {
        if (!ch) return null;
        const candidates = [];
        const pushCand = (srv) => {
          const u = typeof srv === 'string' ? srv : (srv?.url || '');
          if (u && /^https?:\/\//i.test(u) && !candidates.some(x => x.url === u)) {
            candidates.push(typeof srv === 'string' ? { name: `Server ${candidates.length + 1}`, url: u, isDirect: true } : { ...srv, url: u });
          }
        };
        if (ch.streamUrl) pushCand({ name: 'Server 1', url: ch.streamUrl, isDirect: true });
        if (Array.isArray(ch.servers)) ch.servers.forEach(pushCand);
        if (candidates.length === 0) return null;

        const extraHdrs = {};
        if (ch.referer) extraHdrs['Referer'] = ch.referer;
        if (ch.userAgent) extraHdrs['User-Agent'] = ch.userAgent;

        const probes = await Promise.all(candidates.map(c => this.probeLiveStream(c.url, extraHdrs, 3800)));
        const workingServers = candidates
          .filter((_, idx) => probes[idx])
          .map((srv, idx) => ({ ...srv, name: idx === 0 ? 'Server 1 (Live HD)' : `Server ${idx + 1}` }));

        if (workingServers.length === 0) return null;
        return {
          ...ch,
          streamUrl: workingServers[0].url,
          servers: workingServers
        };
      }));
      for (const item of checked) {
        if (item) healthy.push(item);
      }
    }
    return healthy;
  }

  /**
   * Merge dynamic IPTV-ORG channels into baseLiveTv:
   * - If a channel with the same normalized name ALREADY exists, append its stream as Server 2 / Server 3 / Server 4 (NO duplicate cards!).
   * - If it's a brand-new channel, add it cleanly (and merge any duplicate streams among incoming channels into Server 1 / Server 2 / Server 3).
   */
  mergeLiveTvChannelsWithServers(baseLiveTv, incomingChannels) {
    const base = Array.isArray(baseLiveTv) ? baseLiveTv : [];
    const incoming = Array.isArray(incomingChannels) ? incomingChannels : [];
    if (incoming.length === 0) return base;

    const merged = base.map(ch => {
      if (!ch) return ch;
      const cloned = { ...ch };
      const existingServers = Array.isArray(ch.servers) && ch.servers.length > 0
        ? ch.servers.map(s => ({ ...s }))
        : (ch.streamUrl ? [{ name: 'Server 1', url: ch.streamUrl, isDirect: true }] : []);
      cloned.servers = existingServers;
      return cloned;
    });

    const keyToChannel = new Map();
    for (const ch of merged) {
      if (!ch) continue;
      const k = this._normalizeChannelKey(ch.name || ch.title);
      if (k && !keyToChannel.has(k)) {
        keyToChannel.set(k, ch);
      }
    }

    for (const inc of incoming) {
      if (!inc || !inc.streamUrl) continue;
      const key = this._normalizeChannelKey(inc.name || inc.title);
      if (!key) continue;

      const existing = keyToChannel.get(key);
      if (existing) {
        if (!Array.isArray(existing.servers)) {
          existing.servers = existing.streamUrl ? [{ name: 'Server 1', url: existing.streamUrl, isDirect: true }] : [];
        }
        const alreadyHasUrl = existing.streamUrl === inc.streamUrl || existing.servers.some(s => s && s.url === inc.streamUrl);
        if (!alreadyHasUrl && existing.servers.length < 4) {
          existing.servers.push({
            name: `Server ${existing.servers.length + 1}`,
            url: inc.streamUrl,
            isDirect: true
          });
        }
        // Fill missing logo if existing had none
        if (!existing.logo && inc.logo) {
          existing.logo = inc.logo;
          existing.poster = existing.poster || inc.logo;
        }
      } else {
        const newCh = {
          ...inc,
          type: 'liveTv',
          servers: [{ name: 'Server 1', url: inc.streamUrl, isDirect: true }]
        };
        merged.push(newCh);
        keyToChannel.set(key, newCh);
      }
    }

    return merged;
  }
  /**
   * Fetch full Famelack Live TV catalog (v2 JSON: countries metadata + all channels with direct streams)
   * Cached in memory and disk for 2 hours.
   */
  async getFamelackCatalog(forceRefresh = false) {
    const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
    const now = Date.now();
    if (!forceRefresh && this._famelackCatalogCache && this._famelackCatalogCache.expireAt > now) {
      return this._famelackCatalogCache.data;
    }

    const fs = require('fs');
    const path = require('path');
    const cacheFile = path.join(__dirname, '..', 'data', 'famelack_catalog_cache.json');

    if (!forceRefresh && fs.existsSync(cacheFile)) {
      try {
        const stat = fs.statSync(cacheFile);
        if (now - stat.mtimeMs < CACHE_TTL_MS) {
          const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
          if (parsed && Array.isArray(parsed.channels) && parsed.channels.length > 0) {
            this._famelackCatalogCache = { data: parsed, expireAt: now + CACHE_TTL_MS };
            return parsed;
          }
        }
      } catch (_) {}
    }

    const FAMELACK_V2_ROOT = 'https://data.famelack.com/v2/tv';
    const [metaRes, allRes] = await Promise.all([
      axios.get(`${FAMELACK_V2_ROOT}/countries_metadata.json`, {
        timeout: 15000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      }),
      axios.get(`${FAMELACK_V2_ROOT}/categories/all.json`, {
        timeout: 25000,
        headers: { 'User-Agent': 'Mozilla/5.0 (FOBS-TV)' }
      })
    ]);

    const countriesMeta = (metaRes.data && typeof metaRes.data === 'object') ? metaRes.data : {};
    const rawChannels = Array.isArray(allRes.data) ? allRes.data : [];

    const langMap = {
      ben: 'Bangla', hin: 'Hindi', eng: 'English', urd: 'Urdu', ara: 'Arabic',
      spa: 'Spanish', fra: 'French', por: 'Portuguese', deu: 'German', rus: 'Russian',
      tur: 'Turkish', kor: 'Korean', jpn: 'Japanese', zho: 'Chinese', tam: 'Tamil',
      tel: 'Telugu', mal: 'Malayalam', kan: 'Kannada', pan: 'Punjabi', mar: 'Marathi',
      ind: 'Indonesian', msa: 'Malay', tha: 'Thai', vie: 'Vietnamese', fas: 'Persian'
    };

    const catDisplay = (rawCat, countryCode) => {
      const c = String(rawCat || '').toLowerCase();
      if (!c) {
        if (countryCode === 'bd') return 'Bangladesh';
        if (countryCode === 'in') return 'India';
        return 'Live TV';
      }
      if (c === 'religious') return 'Islamic / Religious';
      if (c === 'top-news') return 'News';
      return c.charAt(0).toUpperCase() + c.slice(1);
    };

    const channels = [];
    const categoryCounts = new Map();
    const countryCounts = new Map();

    for (const ch of rawChannels) {
      if (!ch || !ch.sources || !Array.isArray(ch.sources.streams) || ch.sources.streams.length === 0) continue;
      const validStreams = ch.sources.streams
        .map(s => (s && s.url ? String(s.url).trim() : ''))
        .filter(u => /^https?:\/\//i.test(u));
      if (validStreams.length === 0) continue;

      const cc = String(ch.country || '').toLowerCase();
      const meta = countriesMeta[cc.toUpperCase()] || {};
      const countryName = meta.country || cc.toUpperCase() || 'International';
      const rawCats = Array.isArray(ch.categories) ? ch.categories.map(x => String(x).toLowerCase()) : [];
      const primaryCat = catDisplay(rawCats[0], cc);
      const rawLang = Array.isArray(ch.languages) && ch.languages[0] ? String(ch.languages[0]).toLowerCase() : '';
      const language = langMap[rawLang] || (rawLang ? rawLang.toUpperCase() : 'Live');

      const servers = validStreams.slice(0, 4).map((u, idx) => ({
        name: `Server ${idx + 1}`,
        url: u,
        isDirect: true
      }));

      channels.push({
        id: `famelack-${ch.nanoid || channels.length}`,
        name: ch.name || 'Live Channel',
        title: ch.name || 'Live Channel',
        type: 'liveTv',
        country: cc,
        countryName,
        category: primaryCat,
        categories: rawCats,
        groupTitle: [countryName, ...rawCats].filter(Boolean).join(' '),
        language,
        streamUrl: validStreams[0],
        servers,
        streamType: 'hls',
        logo: '',
        poster: '',
        badge: 'LIVE',
        isFamelack: true
      });

      countryCounts.set(cc, (countryCounts.get(cc) || 0) + 1);
      for (const rc of rawCats) {
        categoryCounts.set(rc, (categoryCounts.get(rc) || 0) + 1);
      }
    }

    const countries = Object.entries(countriesMeta)
      .map(([code, info]) => {
        const lc = code.toLowerCase();
        const streamCount = countryCounts.get(lc) || 0;
        return {
          code: lc,
          upper: code,
          name: info.country || code,
          capital: info.capital || '',
          count: streamCount
        };
      })
      .filter(c => c.count > 0)
      .sort((a, b) => b.count - a.count);

    const categories = Array.from(categoryCounts.entries())
      .map(([slug, count]) => ({ slug, name: catDisplay(slug, ''), count }))
      .sort((a, b) => b.count - a.count);

    const payload = {
      updatedAt: new Date().toISOString(),
      total: channels.length,
      countries,
      categories,
      channels
    };

    this._famelackCatalogCache = { data: payload, expireAt: now + CACHE_TTL_MS };
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(payload));
    } catch (_) {}

    return payload;
  }
}

module.exports = new LiveTVService();
