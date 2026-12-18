/**
 * FOBS TV - Live TV Service
 * Powered by IPTV-ORG (https://github.com/iptv-org/iptv)
 * Provides verified Bangladesh, India, Sports, News and International Live TV channels with HLS streams.
 */

const axios = require('axios');

const IPTV_ORG_BASE = 'https://iptv-org.github.io/iptv';
const FAMELACK_BASE = 'https://raw.githubusercontent.com/famelack/famelack-data/main/tv/raw';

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
}

module.exports = new LiveTVService();
