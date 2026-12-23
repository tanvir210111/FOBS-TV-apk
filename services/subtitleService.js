const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
/**
 * FOBS TV - Subtitle Service
 * Integrates SubSource, OpenSubtitles & MovieBox Captions
 * Supports English & Bangla subtitles, automatic Gzip decompression, SRT/VTT parsing & UTF-8 encoding
 */

const axios = require('axios');
const zlib = require('zlib');
const movieboxService = require('./movieboxService');

function extractAllZipSubtitles(buf) {
  const results = [];
  if (!buf || buf.length < 30) return results;

  let cdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      cdOffset = buf.readUInt32LE(i + 16);
      break;
    }
  }

  if (cdOffset >= 0 && cdOffset < buf.length) {
    let cur = cdOffset;
    while (cur < buf.length - 46 && buf.readUInt32LE(cur) === 0x02014b50) {
      const compMethod = buf.readUInt16LE(cur + 10);
      const compSize = buf.readUInt32LE(cur + 20);
      const nameLen = buf.readUInt16LE(cur + 28);
      const extraLen = buf.readUInt16LE(cur + 30);
      const commentLen = buf.readUInt16LE(cur + 32);
      const localHeaderOffset = buf.readUInt32LE(cur + 42);
      const fileName = buf.toString('utf8', cur + 46, cur + 46 + nameLen);

      const lower = fileName.toLowerCase();
      const isSub = !lower.includes('__macosx') && (lower.endsWith('.srt') || lower.endsWith('.vtt'));
      if (isSub && localHeaderOffset < buf.length - 30 && buf.readUInt32LE(localHeaderOffset) === 0x04034b50) {
        const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
        const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
        const dataOffset = localHeaderOffset + 30 + lNameLen + lExtraLen;
        const slice = (compSize > 0) ? buf.subarray(dataOffset, dataOffset + compSize) : buf.subarray(dataOffset);
        let text = '';
        try {
          if (compMethod === 8) text = zlib.inflateRawSync(slice).toString('utf8');
          else if (compMethod === 0) text = slice.toString('utf8');
        } catch (_) {
          try { text = zlib.inflateRawSync(buf.subarray(dataOffset)).toString('utf8'); } catch (_) {}
        }
        if (text && text.trim().length > 10) {
          results.push({ fileName: path.basename(fileName), fullPath: fileName, text: text.replace(/^\uFEFF/, '').trim() });
        }
      }
      cur += 46 + nameLen + extraLen + commentLen;
    }
  }

  if (results.length > 0) return results;

  // Fallback: Local Header scan
  let offset = 0;
  while (offset < buf.length - 30) {
    if (buf.readUInt32LE(offset) === 0x04034b50) {
      const compMethod = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const fileName = buf.toString('utf8', offset + 30, offset + 30 + nameLen);
      const dataOffset = offset + 30 + nameLen + extraLen;
      const lower = fileName.toLowerCase();
      const isSub = !lower.includes('__macosx') && (lower.endsWith('.srt') || lower.endsWith('.vtt'));
      if (isSub && compSize > 0 && dataOffset + compSize <= buf.length) {
        const slice = buf.subarray(dataOffset, dataOffset + compSize);
        let text = '';
        try {
          if (compMethod === 8) text = zlib.inflateRawSync(slice).toString('utf8');
          else if (compMethod === 0) text = slice.toString('utf8');
        } catch (_) {}
        if (text && text.trim().length > 10) {
          results.push({ fileName: path.basename(fileName), fullPath: fileName, text: text.replace(/^\uFEFF/, '').trim() });
        }
      }
      offset = dataOffset + Math.max(compSize, 1);
    } else {
      offset++;
    }
  }
  return results;
}

function extractZipSubtitle(buf) {
  if (!buf || buf.length < 30) return null;

  // Method 1: Scan for .srt / .vtt / .ass files via Central Directory (always accurate compSize & offset)
  let cdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { // End of Central Directory
      cdOffset = buf.readUInt32LE(i + 16);
      break;
    }
  }

  if (cdOffset >= 0 && cdOffset < buf.length) {
    let cur = cdOffset;
    while (cur < buf.length - 46 && buf.readUInt32LE(cur) === 0x02014b50) {
      const compMethod = buf.readUInt16LE(cur + 10);
      const compSize = buf.readUInt32LE(cur + 20);
      const nameLen = buf.readUInt16LE(cur + 28);
      const extraLen = buf.readUInt16LE(cur + 30);
      const commentLen = buf.readUInt16LE(cur + 32);
      const localHeaderOffset = buf.readUInt32LE(cur + 42);
      const fileName = buf.toString('utf8', cur + 46, cur + 46 + nameLen);

      const isSub = fileName.toLowerCase().endsWith('.srt') ||
                    fileName.toLowerCase().endsWith('.vtt') ||
                    fileName.toLowerCase().endsWith('.ass');

      if (isSub && localHeaderOffset < buf.length - 30) {
        if (buf.readUInt32LE(localHeaderOffset) === 0x04034b50) {
          const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
          const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
          const dataOffset = localHeaderOffset + 30 + lNameLen + lExtraLen;
          const slice = (compSize > 0) ? buf.subarray(dataOffset, dataOffset + compSize) : buf.subarray(dataOffset);
          let text = '';
          try {
            if (compMethod === 8) text = zlib.inflateRawSync(slice).toString('utf8');
            else if (compMethod === 0) text = slice.toString('utf8');
          } catch (_) {
            try { text = zlib.inflateRawSync(buf.subarray(dataOffset)).toString('utf8'); } catch (_) {}
          }
          if (text && text.trim().length > 10) {
            return { fileName, text };
          }
        }
      }
      cur += 46 + nameLen + extraLen + commentLen;
    }
  }

  // Method 2: Scan local headers directly (fallback)
  let offset = 0;
  while (offset < buf.length - 30) {
    if (buf.readUInt32LE(offset) === 0x04034b50) {
      const compMethod = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const fileName = buf.toString('utf8', offset + 30, offset + 30 + nameLen);
      const dataOffset = offset + 30 + nameLen + extraLen;

      const isSub = fileName.toLowerCase().endsWith('.srt') ||
                    fileName.toLowerCase().endsWith('.vtt') ||
                    fileName.toLowerCase().endsWith('.ass');

      if (isSub) {
        let text = '';
        try {
          if (compMethod === 8) {
            const slice = compSize > 0 ? buf.subarray(dataOffset, dataOffset + compSize) : buf.subarray(dataOffset);
            try { text = zlib.inflateRawSync(slice).toString('utf8'); } catch (_) {
              text = zlib.inflateRawSync(buf.subarray(dataOffset)).toString('utf8');
            }
          } else if (compMethod === 0) {
            text = (compSize > 0 ? buf.subarray(dataOffset, dataOffset + compSize) : buf.subarray(dataOffset)).toString('utf8');
          }
        } catch (_) {}
        if (text && text.trim().length > 10) {
          return { fileName, text };
        }
      }
      offset = (compSize > 0) ? (dataOffset + compSize) : (dataOffset + 1);
    } else {
      offset++;
    }
  }
  return null;
}

const SUBSOURCE_BASE = 'https://api.subsource.net/v1';
const SUBSOURCE_KEY = process.env.SUBSOURCE_API_KEY || '';

class SubtitleService {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Search subtitles for a title across MovieBox, SubSource and OpenSubtitles
   * @param {Object} query - { title, year, imdbId, season, episode, detailPath, subjectId }
   */
  async getSubtitles(query = {}) {
    const { title, year, season = 0, episode = 0, subjectId, detailPath, type } = query;
    const cleanTitle = (title || '')
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(s\d+\s*-\s*s\d+|s\d+-s\d+|season\s*\d+|part\s*\d+|s\d+)\b/gi, '')
      .replace(/[\-\–\—\:]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const isMovie = type === 'movie' || (!query.isSeries && (parseInt(season, 10) === 0 || !query.season));
    const seNum = isMovie ? 0 : (parseInt(season, 10) || 0);
    const epNum = isMovie ? 0 : (parseInt(episode, 10) || 0);

    // Strictly for The Remarried Empress:
    // Remove all AI and SubSource bangla subtitles; keep ONLY English (ESub) and FOBS Team Special Sub!
    const isRemarriedEmpress = cleanTitle.toLowerCase().includes('remarried empress');
    if (isRemarriedEmpress) {
      const rawEp = parseInt(query.episode || query.ep || episode || 1, 10) || 1;
      const ep = Math.max(1, rawEp);
      return [
        {
          id: `fobs_special_sub_remarried_ep${ep}`,
          language: 'FOBS Team Special Sub (বাংলা)',
          langCode: 'bn',
          source: 'FOBS Team Special',
          url: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
          downloadUrl: `/subtitles/the_remarried_empress_s1_ep${ep}_fobs.vtt`,
          format: 'vtt',
          isFobsSpecial: true,
          isHuman: true
        },
        {
          id: `local_en_the_remarried_empress_s1_ep${ep}_en`,
          language: 'English',
          langCode: 'en',
          source: 'Official / ESub',
          url: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
          downloadUrl: `/subtitles/the_remarried_empress_s1_ep${ep}_en.vtt`,
          format: 'vtt'
        }
      ];
    }
    const cacheKey = `sub_${cleanTitle}_s${seNum}_e${epNum}`;

    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expireAt > Date.now()) {
        if (Array.isArray(cached.data) && cached.data.length > 0) {
          return cached.data;
        }
      }
    }

    const availableSubtitles = [];

    // 0. Check local bundled subtitles
    const normalizedName = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const localBnFiles = isMovie
      ? [
          `${normalizedName}_${year || ''}_bn.vtt`.replace(/__+/g, '_'),
          `${normalizedName}_bn.vtt`
        ]
      : [
          `${normalizedName}_s${seNum}_ep${epNum}_bn.vtt`,
          `${normalizedName}_s${seNum}_e${epNum}_bn.vtt`,
          `${normalizedName}_ep${epNum}_bn.vtt`,
          `${normalizedName}_e${epNum}_bn.vtt`
        ];
    for (const f of localBnFiles) {
      const p = path.join(__dirname, '..', 'public', 'subtitles', f);
      if (fs.existsSync(p)) {
        availableSubtitles.push({
          id: `local_bn_${f}`,
          language: 'Bangla (বাংলা)',
          langCode: 'bn',
          source: 'SubSource / Verified',
          url: `/subtitles/${f}`,
          format: 'vtt'
        });
        break;
      }
    }

    const localEnFiles = isMovie
      ? [
          `${normalizedName}_${year || ''}_en.vtt`.replace(/__+/g, '_'),
          `${normalizedName}_en.vtt`
        ]
      : [
          `${normalizedName}_s${seNum}_ep${epNum}_en.vtt`,
          `${normalizedName}_s${seNum}_e${epNum}_en.vtt`,
          `${normalizedName}_ep${epNum}_en.vtt`,
          `${normalizedName}_e${epNum}_en.vtt`
        ];
    for (const f of localEnFiles) {
      const p = path.join(__dirname, '..', 'public', 'subtitles', f);
      if (fs.existsSync(p)) {
        availableSubtitles.push({
          id: `local_en_${f}`,
          language: 'English',
          langCode: 'en',
          source: 'SubSource / Verified',
          url: `/subtitles/${f}`,
          format: 'vtt'
        });
        break;
      }
    }

    // 1 & 2. Run MovieBox Captions AND SubSource/OpenSubtitles IN PARALLEL with a strict 1.8s cap
    // so slow SubSource 12s timeouts NEVER delay AI BSub or official captions!
    const cleanSubjectId = subjectId ? String(subjectId).replace(/^mb-[s|m]-/, '') : '';
    const mbPromise = cleanSubjectId
      ? movieboxService.resolveMedia(cleanSubjectId, detailPath, isMovie ? 0 : (seNum || 1), isMovie ? 0 : (epNum || 1), { requireCaptions: true }).catch((e) => {
          console.warn('MovieBox caption fetch warning:', e.message);
          return null;
        })
      : Promise.resolve(null);

    const onlinePromise = this.searchOnlineSubtitles({ title: cleanTitle, season: seNum, episode: epNum, year, type: isMovie ? 'movie' : 'series' }).catch((e) => {
      console.warn('Online subtitle prefetch warning:', e.message);
      return { english: [], bangla: [] };
    });

    const mbMedia = await mbPromise;
    if (mbMedia && Array.isArray(mbMedia.captions)) {
      for (const cap of mbMedia.captions) {
        const lan = (cap.lan || '').toLowerCase();
        const langLower = (cap.language || '').toLowerCase();
        const lanName = (cap.lanName || '').toLowerCase();

        const isEnglish = lan === 'en' || langLower.includes('en') || langLower.includes('eng') || lanName.includes('english');
        const isBangla = lan === 'bn' || langLower.includes('bn') || langLower.includes('bangla') || langLower.includes('bengali') || (cap.language || '').includes('বাংলা') || (cap.lanName || '').includes('বাংলা');

        if (isEnglish || isBangla) {
          const code = isBangla ? 'bn' : 'en';
          const isAiSub = cap.url && cap.url.includes('/msubt/');
          const label = isBangla
            ? (isAiSub ? 'Bangla (বাংলা) - MovieBox AI Sub' : 'Bangla (বাংলা) - Official Sub')
            : (isAiSub ? 'English - MovieBox AI Sub' : 'English - Official Sub');

          if (!availableSubtitles.some(s => s.url === cap.url)) {
            availableSubtitles.unshift({
              id: `mb_${code}_${availableSubtitles.length + 1}`,
              language: label,
              langCode: code,
              source: isAiSub ? 'MovieBox (AI)' : 'MovieBox (Official)',
              url: cap.url,
              downloadUrl: cap.url,
              format: (cap.url && (cap.url.includes('.srt') || cap.url.endsWith('.srt'))) ? 'srt' : 'vtt',
              isAi: isAiSub
            });
          }
        }
      }
    }

    // Wait at most 900ms if we already have MovieBox/local captions (or 2200ms if we have none yet)
    const onlineWaitMs = availableSubtitles.length > 0 ? 900 : 2200;
    const onlineResults = await Promise.race([
      onlinePromise,
      new Promise(resolve => setTimeout(() => resolve({ english: [], bangla: [] }), onlineWaitMs))
    ]);

    if (onlineResults && onlineResults.english && onlineResults.english.length > 0) {
      onlineResults.english.slice(0, 2).forEach(en => {
        const subUrl = en.url || en.downloadUrl;
        if (subUrl && !availableSubtitles.some(s => s.url === subUrl || s.downloadUrl === subUrl)) {
          availableSubtitles.push({
            ...en,
            url: subUrl,
            downloadUrl: subUrl,
            language: en.language.includes('Human') ? en.language : `${en.language} - ${en.source || 'SubSource'} (Human)`
          });
        }
      });
    }
    if (onlineResults && onlineResults.bangla && onlineResults.bangla.length > 0) {
      onlineResults.bangla.slice(0, 2).forEach(bn => {
        const subUrl = bn.url || bn.downloadUrl;
        if (subUrl && !availableSubtitles.some(s => s.url === subUrl || s.downloadUrl === subUrl)) {
          availableSubtitles.push({
            ...bn,
            url: subUrl,
            downloadUrl: subUrl,
            language: bn.language.includes('Human') ? bn.language : `${bn.language} - SubSource (Human)`
          });
        }
      });
    }

    // 3. FOBS AI Auto-Translate fallback if user wants AI subtitle
    const enSub = availableSubtitles.find(s => s.langCode === 'en' && !s.isAi && s.url && s.url.includes('hakunaymatata'))
               || availableSubtitles.find(s => s.langCode === 'en' && !s.isAi)
               || availableSubtitles.find(s => s.langCode === 'en');
    if (enSub) {
      const enUrl = enSub.url || enSub.downloadUrl;
      if (enUrl && !availableSubtitles.some(s => s.id && s.id.startsWith('ai_bn_'))) {
        availableSubtitles.push({
          id: `ai_bn_generated`,
          language: 'Bangla (বাংলা) - AI Auto-Translate',
          langCode: 'bn',
          source: 'FOBS AI Translate',
          url: `/api/subtitles/ai-translate?url=${encodeURIComponent(enUrl)}&title=${encodeURIComponent(cleanTitle)}&season=${seNum}&episode=${epNum}`,
          format: 'vtt',
          isAi: true
        });
        // Pre-warm translation in background
        this.getOrTranslateToBangla(enUrl, `ai_${cleanTitle}_s${seNum}_e${epNum}`).catch(() => {});
      }
    }

    // Sort subtitles with strict user priority:
    // 1. Human Bangla (SubSource / OpenSubtitles / Local Verified)
    // 2. AI Bangla (MovieBox AI / FOBS AI Auto-Translate)
    // 3. English Subtitles (Human, then AI)
    availableSubtitles.sort((a, b) => {
      const isBnA = a.langCode === 'bn' || (a.language && a.language.toLowerCase().includes('bangla'));
      const isBnB = b.langCode === 'bn' || (b.language && b.language.toLowerCase().includes('bangla'));
      const isAiA = !!a.isAi || (a.language && a.language.toLowerCase().includes('ai')) || (a.source && a.source.toLowerCase().includes('ai'));
      const isAiB = !!b.isAi || (b.language && b.language.toLowerCase().includes('ai')) || (b.source && b.source.toLowerCase().includes('ai'));

      const isHumanBnA = isBnA && !isAiA;
      const isHumanBnB = isBnB && !isAiB;
      if (isHumanBnA && !isHumanBnB) return -1;
      if (!isHumanBnA && isHumanBnB) return 1;

      const isAiBnA = isBnA && isAiA;
      const isAiBnB = isBnB && isAiB;
      if (isAiBnA && !isAiBnB) return -1;
      if (!isAiBnA && isAiBnB) return 1;

      const isEnA = a.langCode === 'en' || (a.language && a.language.toLowerCase().includes('english'));
      const isEnB = b.langCode === 'en' || (b.language && b.language.toLowerCase().includes('english'));
      if (isEnA && !isEnB) return -1;
      if (!isEnA && isEnB) return 1;

      return 0;
    });

    // Cache for 2 hours
    this.cache.set(cacheKey, {
      data: availableSubtitles,
      expireAt: Date.now() + 2 * 60 * 60 * 1000
    });

    return availableSubtitles;
  }

  /**
   * Search Online Subtitles (English and Bangla) from Subsource / OpenSubtitles / Moviebox
   * Returns: { english: [...], bangla: [...] }
   */
  async searchOnlineSubtitles(query = {}) {
    const { title = '', season = 0, episode = 0, year = '', subjectId, detailPath, type } = query;
    const cleanTitle = (title || '')
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(s\d+\s*-\s*s\d+|s\d+-s\d+|season\s*\d+|part\s*\d+|s\d+)\b/gi, '')
      .replace(/[\-\–\—\:]+$/, '')
      .replace(/[^\w\s\-\:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const results = {
      english: [],
      bangla: []
    };

    if (!cleanTitle) return results;

    // The Remarried Empress uses only FOBS Special Sub + ESub
    if (cleanTitle.toLowerCase().includes('remarried empress')) {
      return results;
    }

    const isMovie = type === 'movie' || (!query.isSeries && (parseInt(season, 10) === 0 || !query.season));
    const seNum = isMovie ? 0 : parseInt(season || 0, 10);
    const epNum = isMovie ? 0 : parseInt(episode || 0, 10);

    // 0. Check local verified files in public/subtitles
    const normalizedName = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const localBn = isMovie
      ? [
          `${normalizedName}_${year || ''}_bn.vtt`.replace(/__+/g, '_'),
          `${normalizedName}_bn.vtt`
        ]
      : [
          `${normalizedName}_s${seNum}_ep${epNum}_bn.vtt`,
          `${normalizedName}_s${seNum}_e${epNum}_bn.vtt`,
          `${normalizedName}_ep${epNum}_bn.vtt`,
          `${normalizedName}_e${epNum}_bn.vtt`
        ];
    for (const f of localBn) {
      const p = path.join(__dirname, '..', 'public', 'subtitles', f);
      if (fs.existsSync(p)) {
        results.bangla.push({
          id: `local_${f}`,
          title: `${cleanTitle} - Verified Bangla Subtitle (বাংলা)`,
          language: 'Bangla (বাংলা)',
          langCode: 'bn',
          source: 'SubSource / FOBS Verified',
          url: `/subtitles/${f}`,
          downloadUrl: `/subtitles/${f}`,
          downloadsCount: 5000,
          rating: '10.0',
          format: 'vtt'
        });
        break;
      }
    }

    // 1. Moviebox Captions
    const cleanSubjectId = subjectId ? String(subjectId).replace(/^mb-[s|m]-/, '') : '';
    if (cleanSubjectId) {
      try {
        const mbMedia = await movieboxService.resolveMedia(cleanSubjectId, detailPath, isMovie ? 0 : (seNum || 1), isMovie ? 0 : (epNum || 1));
        if (mbMedia && Array.isArray(mbMedia.captions)) {
          mbMedia.captions.forEach((cap, idx) => {
            const langStr = `${cap.language || ''} ${cap.lan || ''} ${cap.lanName || ''}`.toLowerCase();
            const isEn = langStr.includes('en') || langStr.includes('english');
            const isBn = langStr.includes('bn') || langStr.includes('bangla') || langStr.includes('bengali') || langStr.includes('বাংলা');
            if (isEn || isBn) {
              const item = {
                id: `mb_sub_${cleanSubjectId}_${idx}`,
                title: `${cleanTitle} - MovieBox Official (${isBn ? 'বাংলা' : 'English'})`,
                language: isBn ? 'Bangla (বাংলা)' : 'English',
                langCode: isBn ? 'bn' : 'en',
                source: 'MovieBox / CDN',
                url: cap.url,
                downloadUrl: cap.url,
                format: cap.url && cap.url.endsWith('.srt') ? 'srt' : 'vtt'
              };
              if (isBn) results.bangla.push(item);
              else results.english.push(item);
            }
          });
        }
      } catch (e) {}
    }

    // 2. SubSource API (Free, high-quality, genuine community Bangla & English subtitles)
    try {
      const sRes = await axios.post('https://api.subsource.net/v1/movie/search', { query: cleanTitle }, {
        family: 4,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://subsource.net/'
        },
        timeout: 12000
      });
      const resultsList = sRes.data?.results || [];
      if (resultsList.length > 0) {
        const normQ = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
        const targetYear = parseInt(String(year || '').slice(0, 4), 10) || 0;
        const isCorrectType = (r) => {
          const isTv = (r.type === 'tvseries' || r.type === 'series');
          return isMovie ? (r.type === 'movie') : isTv;
        };
        const isYearOk = (r) => {
          const ry = parseInt(String(r.releaseYear || r.year || '').slice(0, 4), 10) || 0;
          if (!targetYear || !ry) return true;
          return Math.abs(targetYear - ry) <= 1;
        };

        // Priority 1: Exact title + type + year
        let match = resultsList.find(r => {
          const rTitle = (r.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return isCorrectType(r) && isYearOk(r) && rTitle === normQ;
        });

        // Priority 2: Substring title + strict type + year
        if (!match) {
          match = resultsList.find(r => {
            const rTitle = (r.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            return isCorrectType(r) && isYearOk(r) && (rTitle.includes(normQ) || normQ.includes(rTitle));
          });
        }

        // Priority 3: Word overlap match (strict type + year, all significant words for short titles)
        if (!match) {
          const qWords = cleanTitle.toLowerCase().split(/\s+/).filter(w => w.length > 2);
          if (qWords.length > 0) {
            match = resultsList.find(r => {
              if (!isCorrectType(r) || !isYearOk(r)) return false;
              const rTitle = (r.title || '').toLowerCase();
              const hit = qWords.filter(w => rTitle.includes(w));
              return hit.length >= (qWords.length <= 2 ? qWords.length : Math.min(2, qWords.length));
            });
          }
        }

        if (match && match.link) {
          const slug = match.link.replace(/^\/(subtitles|series|movie)\//, '');
          const [bnRes, enRes] = await Promise.allSettled([
            axios.get(`https://api.subsource.net/v1/subtitles/${slug}/bengali`, { family: 4, timeout: 12000 }),
            axios.get(`https://api.subsource.net/v1/subtitles/${slug}/english`, { family: 4, timeout: 12000 })
          ]);

          const filterForEp = (list) => {
            if (!Array.isArray(list) || list.length === 0) return [];
            if (isMovie || epNum <= 0) return list;
            const epRegex = new RegExp(`(?:s0*${seNum || 1}[\\s._-]*e0*${epNum}|(?:episode|ep|e)[\\s._-]*0*${epNum})(?:[^0-9]|$)`, 'i');
            const seasonMentionRegex = /(?:season|s)[\s._-]*0*(\d+)/i;
            const exact = list.filter(s => {
              const info = String(s.release_info || '');
              const sm = info.match(seasonMentionRegex);
              if (sm && seNum > 0 && parseInt(sm[1], 10) !== seNum) return false;
              if (s.episode && parseInt(s.episode, 10) === epNum) return true;
              return epRegex.test(info);
            });
            return exact; // Never return mismatched episodes or seasons!
          };

          if (bnRes.status === 'fulfilled' && Array.isArray(bnRes.value.data?.subtitles)) {
            const subs = filterForEp(bnRes.value.data.subtitles);
            subs.forEach(s => {
              results.bangla.push({
                id: `subsource_${s.id}`,
                title: s.release_info || `${cleanTitle} (Bangla)`,
                language: 'Bangla (বাংলা)',
                langCode: 'bn',
                source: 'SubSource.net',
                url: `/api/subtitles/download?subsourceLink=${encodeURIComponent(s.link)}&id=${s.id}`,
                downloadUrl: `/api/subtitles/download?subsourceLink=${encodeURIComponent(s.link)}&id=${s.id}`,
                subsourceLink: s.link,
                downloadsCount: s.downloads || 0,
                rating: s.rating === 'good' ? '9.8' : '8.5',
                format: 'srt'
              });
            });
          }

          if (enRes.status === 'fulfilled' && Array.isArray(enRes.value.data?.subtitles)) {
            const subs = filterForEp(enRes.value.data.subtitles);
            subs.forEach(s => {
              results.english.push({
                id: `subsource_${s.id}`,
                title: s.release_info || `${cleanTitle} (English)`,
                language: 'English',
                langCode: 'en',
                source: 'SubSource.net',
                url: `/api/subtitles/download?subsourceLink=${encodeURIComponent(s.link)}&id=${s.id}`,
                downloadUrl: `/api/subtitles/download?subsourceLink=${encodeURIComponent(s.link)}&id=${s.id}`,
                subsourceLink: s.link,
                downloadsCount: s.downloads || 0,
                rating: s.rating === 'good' ? '9.8' : '8.5',
                format: 'srt'
              });
            });
          }
        }
      }
    } catch (ssErr) {
      console.warn('SubSource search warning:', ssErr.message);
    }

    // 3. OpenSubtitles REST API (Secondary fallback)
    const searchOs = async (sublang, withSeason = true) => {
      try {
        let osUrl = `https://rest.opensubtitles.org/search/query-${encodeURIComponent(cleanTitle)}`;
        if (withSeason && seNum > 0 && epNum > 0) {
          osUrl += `/season-${seNum}/episode-${epNum}`;
        }
        osUrl += `/sublanguageid-${sublang}`;

        const res = await axios.get(osUrl, {
          family: 4,
          headers: {
            'User-Agent': 'TemporaryUserAgent'
          },
          timeout: 12000
        });

        if (Array.isArray(res.data)) {
          let list = res.data;
          // For series, strictly filter out any files that belong to a different episode!
          if (!isMovie && epNum > 0) {
            const filtered = list.filter(s => {
              if (s.SeriesEpisode !== undefined && s.SeriesEpisode !== null && s.SeriesEpisode !== '') {
                return parseInt(s.SeriesEpisode, 10) === epNum;
              }
              // Also check filename for episode number (e.g. E02, Ep02, 1x02)
              const fn = (s.SubFileName || '').toLowerCase();
              const epRegex = new RegExp(`(?:e|ep|episode)[0._-]?0*${epNum}(?:[^0-9]|$)`, 'i');
              return epRegex.test(fn);
            });
            if (filtered.length > 0) {
              list = filtered;
            }
          }

          return list.map(s => ({
            id: `os_${s.IDSubtitleFile || s.IDSubtitle}`,
            title: s.SubFileName || `${cleanTitle} (${sublang === 'ben' ? 'Bangla' : 'English'})`,
            language: sublang === 'ben' ? 'Bangla (বাংলা)' : 'English',
            langCode: sublang === 'ben' ? 'bn' : 'en',
            source: 'SubSource / OpenSubtitles',
            url: s.SubDownloadLink,
            downloadUrl: s.SubDownloadLink,
            downloadsCount: s.SubDownloadsCnt || 0,
            rating: s.SubRating || '',
            format: 'srt'
          }));
        }
      } catch (err) {
        console.warn(`OpenSubtitles search (${sublang}) error:`, err.message);
      }
      return [];
    };

    if (results.bangla.length === 0 || results.english.length === 0) {
      try {
        const [engSubs, benSubs] = await Promise.all([
          results.english.length === 0 ? searchOs('eng', !isMovie && seNum > 0) : Promise.resolve([]),
          results.bangla.length === 0 ? searchOs('ben', !isMovie && seNum > 0) : Promise.resolve([])
        ]);

        if (engSubs && engSubs.length > 0) {
          results.english.push(...engSubs);
        }
        if (benSubs && benSubs.length > 0) {
          results.bangla.push(...benSubs);
        }
      } catch (e) {}
    }

    // Deduplicate and limit to top 15 results per language
    const unique = (arr) => {
      const seen = new Set();
      return arr.filter(item => {
        const k = item.title?.toLowerCase() || item.downloadUrl || item.url;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).slice(0, 15);
    };

    results.english = unique(results.english);
    results.bangla = unique(results.bangla);

    return results;
  }

  /**
   * Download, unzip and parse subtitle directly from Subsource by page link
   */
  async downloadSubsourceByLink(subsourceLink, epHint = 0) {
    if (!subsourceLink) throw new Error('Missing subsource link');
    const safeHash = crypto.createHash('md5').update(`${subsourceLink}_ep${epHint || 0}`).digest('hex');
    const cacheFile = path.join(__dirname, '..', 'data', 'subtitles', `subsource_${safeHash}.vtt`);
    if (fs.existsSync(cacheFile)) {
      const text = fs.readFileSync(cacheFile, 'utf8');
      if (text && text.trim().length > 30) {
        const cues = this.parseCues(text);
        return { ok: true, success: true, cues, vtt: text, cuesCount: cues.length };
      }
    }

    // Step 1: Fetch Subsource subtitle page to extract download token
    const pageUrl = subsourceLink.startsWith('http') ? subsourceLink : `https://subsource.net/subtitle/${subsourceLink}`;
    let downloadToken = '';
    try {
      const pageRes = await axios.get(pageUrl, {
        family: 4,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://subsource.net/'
        },
        timeout: 9000
      });
      const tokenMatch = String(pageRes.data).match(/download_token[\\"\s:]+([a-f0-9]{32,64})/i);
      if (tokenMatch) {
        downloadToken = tokenMatch[1];
      }
    } catch (e) {
      console.warn('Failed to fetch Subsource page token:', e.message);
    }

    if (!downloadToken) {
      throw new Error('Could not find Subsource download token');
    }

    // Step 2: Download ZIP payload using token
    const dlRes = await axios.get(`https://api.subsource.net/v1/subtitle/download/${downloadToken}`, {
      family: 4,
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://subsource.net/'
      },
      timeout: 12000
    });

    const rawBuf = Buffer.from(dlRes.data);
    let rawText = '';

    // Check if ZIP archive (0x04034b50 / PK)
    const allSubs = extractAllZipSubtitles(rawBuf);
    if (Array.isArray(allSubs) && allSubs.length > 0) {
      if (epHint > 0) {
        const epRegex = new RegExp(`(?:episode|ep|e)[\\s._-]*0*${epHint}(?:[^0-9]|$)`, 'i');
        const matched = allSubs.find(s => epRegex.test(s.fileName) || epRegex.test(s.fullPath));
        rawText = matched ? matched.text : allSubs[0].text;
      } else {
        allSubs.sort((a, b) => (b.text?.length || 0) - (a.text?.length || 0));
        rawText = allSubs[0].text;
      }
    } else {
      const zipExtracted = extractZipSubtitle(rawBuf);
      if (zipExtracted && zipExtracted.text) {
        rawText = zipExtracted.text;
      } else if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        rawText = zlib.gunzipSync(rawBuf).toString('utf8');
      } else {
        rawText = rawBuf.toString('utf8');
      }
    }

    rawText = rawText.replace(/^\uFEFF/, '').trim();
    const vtt = this.srtToVtt(rawText);
    const cues = this.parseCues(rawText.includes('-->') ? rawText : vtt);

    if (cues.length > 0) {
      try {
        const subDir = path.join(__dirname, '..', 'data', 'subtitles');
        if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true });
        fs.writeFileSync(cacheFile, vtt, 'utf8');
      } catch (_) {}
    }

    return {
      ok: cues.length > 0,
      success: cues.length > 0,
      cues,
      vtt,
      cuesCount: cues.length
    };
  }

  /**
   * Download, unzip and parse subtitle into WebVTT and structured cues
   * @param {string} url - Subtitle direct download URL (supports .srt, .vtt, .gz, Subsource, OpenSubtitles)
   */
  async downloadSubtitle(url) {
    if (!url) throw new Error('Missing subtitle URL');

    // 1. If it's a Subsource link or proxy download link:
    if (url.includes('subsourceLink=') || url.includes('/api/subtitles/download?subsourceLink=')) {
      const match = url.match(/[?&]subsourceLink=([^&]+)/);
      const link = match ? decodeURIComponent(match[1]) : '';
      const epM = url.match(/[?&]episode=([^&]+)/);
      const epHint = epM ? parseInt(epM[1], 10) : 0;
      if (link) {
        return await this.downloadSubsourceByLink(link, epHint);
      }
    }
    if (url.includes('subsource.net/subtitle/')) {
      const link = url.replace(/^https?:\/\/subsource\.net\/subtitle\//, '');
      const epM = url.match(/[?&]episode=([^&]+)/);
      const epHint = epM ? parseInt(epM[1], 10) : 0;
      return await this.downloadSubsourceByLink(link, epHint);
    }

    // 2. If it's an AI translate endpoint
    if (url.includes('/api/subtitles/ai-translate') || url.includes('ai-translate')) {
      const match = url.match(/[?&]url=([^&]+)/);
      const enUrl = match ? decodeURIComponent(match[1]) : '';
      const titleMatch = url.match(/[?&]title=([^&]+)/);
      const title = titleMatch ? decodeURIComponent(titleMatch[1]) : '';
      const seMatch = url.match(/[?&]season=([^&]+)/);
      const epMatch = url.match(/[?&]episode=([^&]+)/);
      const subIdMatch = url.match(/[?&]subjectId=([^&]+)/);
      const detailPathMatch = url.match(/[?&]detailPath=([^&]+)/);
      const subjectId = subIdMatch ? decodeURIComponent(subIdMatch[1]) : '';
      const detailPath = detailPathMatch ? decodeURIComponent(detailPathMatch[1]) : '';
      const vtt = await this.getOrTranslateToBangla(enUrl, `ai_${title || 'sub'}_s${seMatch ? seMatch[1] : 0}_e${epMatch ? epMatch[1] : 0}`, { title, season: seMatch ? seMatch[1] : 0, episode: epMatch ? epMatch[1] : 0, subjectId, detailPath });
      const cues = this.parseCues(vtt);
      return { ok: cues.length > 0, success: cues.length > 0, cuesCount: cues.length, cues, vtt };
    }

    // 3. If it's a download proxy with url=
    if (url.includes('/api/subtitles/download?url=')) {
      const match = url.match(/[?&]url=([^&]+)/);
      if (match) return await this.downloadSubtitle(decodeURIComponent(match[1]));
    }

    // 4. If URL points to local disk subtitles folder (whether relative or absolute with domain)
    const localSubMatch = url.match(/\/subtitles\/([a-zA-Z0-9_\-\.]+)/);
    if (localSubMatch) {
      const fileName = localSubMatch[1];
      const fullPath = path.join(__dirname, '..', 'public', 'subtitles', fileName);
      if (fs.existsSync(fullPath)) {
        const rawText = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '').trim();
        const vtt = this.srtToVtt(rawText);
        const cues = this.parseCues(rawText.includes('-->') ? rawText : vtt);
        return { ok: true, success: true, cuesCount: cues.length, cues, vtt };
      }
    }

    let rawBuffer = null;
    if (url.startsWith('/subtitles/') || url.startsWith('subtitles/')) {
      const cleanPath = url.replace(/^\//, '');
      const fullPath = path.join(__dirname, '..', 'public', cleanPath);
      if (fs.existsSync(fullPath)) {
        const rawText = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '').trim();
        const vtt = this.srtToVtt(rawText);
        const cues = this.parseCues(rawText.includes('-->') ? rawText : vtt);
        return { ok: true, success: true, cuesCount: cues.length, cues, vtt };
      }
    }

    const downloadHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };

    if (url.includes('opensubtitles.org')) {
      downloadHeaders['User-Agent'] = 'TemporaryUserAgent';
    } else if (url.includes('subsource.net')) {
      downloadHeaders['Referer'] = 'https://subsource.net/';
    } else if (url.includes('hakunaymatata.com') || url.includes('moviebox')) {
      downloadHeaders['Referer'] = 'https://movieboxapp.in/';
      downloadHeaders['Origin'] = 'https://movieboxapp.in';
    }

    let response;
    try {
      response = await axios.get(url, {
        family: 4,
        responseType: 'arraybuffer',
        headers: downloadHeaders,
        timeout: 12000,
        maxRedirects: 10
      });
      rawBuffer = Buffer.from(response.data);
    } catch (dlErr) {
      try {
        const retryHeaders = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8'
        };
        response = await axios.get(url, {
          family: 4,
          responseType: 'arraybuffer',
          headers: retryHeaders,
          timeout: 12000,
          maxRedirects: 10
        });
        rawBuffer = Buffer.from(response.data);
      } catch (retryErr) {
        console.warn(`Subtitle download failed for ${url} (${dlErr.message})`);
        return { ok: false, success: false, cuesCount: 0, cues: [], vtt: 'WEBVTT\n\n', error: dlErr.message };
      }
    }

    let rawText = '';
    // Check if buffer is ZIP compressed (Magic bytes 0x50 0x4B)
    const zipExtracted = extractZipSubtitle(rawBuffer);
    if (zipExtracted && zipExtracted.text) {
      rawText = zipExtracted.text;
    } else if (rawBuffer.length >= 2 && rawBuffer[0] === 0x1f && rawBuffer[1] === 0x8b) {
      try {
        rawText = zlib.gunzipSync(rawBuffer).toString('utf-8');
      } catch (gzErr) {
        rawText = zlib.inflateSync(rawBuffer).toString('utf-8');
      }
    } else {
      rawText = rawBuffer.toString('utf-8');
    }

    // Normalize BOM and special whitespace
    rawText = rawText.replace(/^\uFEFF/, '').trim();

    const vtt = this.srtToVtt(rawText);
    const cues = this.parseCues(rawText.includes('-->') ? rawText : vtt);

    return {
      ok: cues.length > 0,
      success: cues.length > 0,
      cuesCount: cues.length,
      cues,
      vtt
    };
  }

  /**
   * Convert SRT formatted text into standard WebVTT format
   */
  srtToVtt(srtText) {
    if (!srtText) return 'WEBVTT\n\n';
    const trimmed = srtText.trim();
    if (trimmed.startsWith('WEBVTT')) {
      return trimmed.replace(/\r\n|\r/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    }
    let vtt = 'WEBVTT\n\n' + srtText
      .replace(/\r\n|\r/g, '\n')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'); // replace comma with period for milliseconds
    return vtt;
  }

  /**
   * Parse WebVTT or SRT text into structured JSON cues for precise custom rendering & live sync
   */

  /**
   * Translate a single text with multi-engine fallback
   */
  async translateSingle(text) {
    if (!text || !text.trim() || !/[a-zA-Z]/.test(text)) return text;
    const clean = text
      .replace(/\r\n|\r|\n/g, ' ')
      .replace(/\.{2,}/g, '.')
      .replace(/[♪♫♩♬]/g, '')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!clean) return text;

    // 1. Try clients5 GET
    try {
      const res = await axios.get('https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=bn&q=' + encodeURIComponent(clean), {
        family: 4,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 4000
      });
      if (res.data && res.data[0] && /[\u0980-\u09FF]/.test(res.data[0])) {
        return res.data[0].trim();
      }
    } catch (_) {}

    // 2. Try clients3 GET
    try {
      const res = await axios.get('https://clients3.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=bn&q=' + encodeURIComponent(clean), {
        family: 4,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 4000
      });
      if (res.data && res.data[0] && /[\u0980-\u09FF]/.test(res.data[0])) {
        return res.data[0].trim();
      }
    } catch (_) {}

    // 3. Try MyMemory API
    try {
      const res = await axios.get('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(clean) + '&langpair=en|bn', {
        family: 4,
        timeout: 4000
      });
      const trans = res.data?.responseData?.translatedText;
      if (trans && /[\u0980-\u09FF]/.test(trans)) {
        return trans.trim();
      }
    } catch (_) {}

    return text;
  }

  /**
   * Translate WebVTT / SRT cues into natural Bengali using Google batch engine
   * @param {Array} cues - Structured cues array [{ startTime, endTime, text }]
   */
  async translateCuesToBangla(cues = []) {
    if (!Array.isArray(cues) || cues.length === 0) return [];
    
    const BATCH_SIZE = 25;
    const translatedCues = new Array(cues.length);

    for (let i = 0; i < cues.length; i += BATCH_SIZE) {
      const chunk = cues.slice(i, i + BATCH_SIZE);
      const cleaned = chunk.map(c => {
        let t = (c.text || '')
          .replace(/\r\n|\r|\n/g, ' ')
          .replace(/\.{2,}/g, '.') // remove 2 or more dots ... so Google never blanks out batch
          .replace(/[♪♫♩♬]/g, '') // remove music notes
          .replace(/<[^>]+>/g, '') // remove HTML tags
          .trim();
        return t || '-';
      });

      const qs = cleaned.map(t => 'q=' + encodeURIComponent(t)).join('&');
      let resList = [];
      try {
        const res = await axios.post(
          'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=bn',
          qs,
          {
            family: 4,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            timeout: 7000
          }
        );
        if (Array.isArray(res.data)) resList = res.data;
      } catch (_) {}

      for (let idx = 0; idx < chunk.length; idx++) {
        const cue = chunk[idx];
        let t = resList[idx] ? resList[idx].trim() : '';
        // If translation is empty or failed to translate English cue, use fallback
        if (!t || t === '-' || (!/[\u0980-\u09FF]/.test(t) && /[a-zA-Z]/.test(cue.text))) {
          t = await this.translateSingle(cue.text);
        }
        translatedCues[i + idx] = {
          startTime: cue.startTime,
          endTime: cue.endTime,
          text: (t && t !== '-') ? t : cue.text
        };
      }

      if (i + BATCH_SIZE < cues.length) {
        await new Promise(res => setTimeout(res, 40));
      }
    }

    return translatedCues.filter(Boolean);
  }

  /**
   * Format cues array back to standard WebVTT string
   */
  cuesToVtt(cues = []) {
    let vtt = 'WEBVTT\n\n';
    const formatTime = (secs) => {
      const pad = (n, z = 2) => String(Math.floor(n)).padStart(z, '0');
      const h = pad(secs / 3600);
      const m = pad((secs % 3600) / 60);
      const s = pad(secs % 60);
      const ms = String(Math.floor((secs % 1) * 1000)).padStart(3, '0');
      return `${h}:${m}:${s}.${ms}`;
    };

    cues.forEach((cue, idx) => {
      vtt += `${idx + 1}\n${formatTime(cue.startTime)} --> ${formatTime(cue.endTime)}\n${cue.text}\n\n`;
    });

    return vtt;
  }

  /**
   * Get cached Bangla subtitle or translate from English source URL
   */
  async getOrTranslateToBangla(sourceUrl, cacheKey, meta = {}) {
    const subtitlesDir = path.join(__dirname, '..', 'data', 'subtitles');
    if (!fs.existsSync(subtitlesDir)) fs.mkdirSync(subtitlesDir, { recursive: true });

    const safeHash = crypto.createHash('md5').update(`${cacheKey || ''}__${sourceUrl || 'unknown'}`).digest('hex');
    const diskFile = path.join(subtitlesDir, `bn_ai_${safeHash}.vtt`);

    if (fs.existsSync(diskFile)) {
      const existing = fs.readFileSync(diskFile, 'utf8');
      if (existing && existing.trim().length > 30) {
        // Strict verification: ensure the cached file actually contains Bengali text (not corrupt English)
        let bnChars = 0;
        let enChars = 0;
        for (let i = 0; i < existing.length; i++) {
          const code = existing.charCodeAt(i);
          if (code >= 0x0980 && code <= 0x09FF) bnChars++;
          if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) enChars++;
        }
        if (bnChars > 20 && bnChars >= (enChars * 0.4)) {
          return existing;
        } else {
          try { fs.unlinkSync(diskFile); } catch (e) {}
        }
      } else {
        try { fs.unlinkSync(diskFile); } catch (e) {}
      }
    }

    // Download and parse original source
    let downloaded = null;
    if (sourceUrl && !sourceUrl.includes('/generate')) {
      try {
        downloaded = await this.downloadSubtitle(sourceUrl);
      } catch (_) {}
    }

    if ((!downloaded || !downloaded.cues || downloaded.cues.length === 0) && meta.subjectId) {
      try {
        const mbMedia = await movieboxService.resolveMedia(meta.subjectId, meta.detailPath || '', meta.season || 0, meta.episode || 0, { forceRefresh: true });
        const freshEn = mbMedia?.captions?.find(c => (c.language || '').toLowerCase().includes('en'));
        if (freshEn && freshEn.url) {
          downloaded = await this.downloadSubtitle(freshEn.url);
        }
      } catch (_) {}
    }

    if (!downloaded || !downloaded.cues || downloaded.cues.length === 0) {
      // Try searching online English subtitle from Subsource
      try {
        const titleForSearch = meta.title || (cacheKey || '').replace(/^ai_/, '').replace(/_s\d+_e\d+.*$/, '');
        if (titleForSearch) {
          const searchRes = await this.searchOnlineSubtitles({ title: titleForSearch, season: meta.season, episode: meta.episode });
          const bestEn = searchRes.english && searchRes.english[0];
          if (bestEn) {
            downloaded = await this.downloadSubtitle(bestEn.downloadUrl || bestEn.url);
          }
        }
      } catch (_) {}
    }

    if (!downloaded || !downloaded.cues || downloaded.cues.length === 0) {
      return downloaded?.vtt || 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\n[বাংলা সাবটাইটেল তৈরি হচ্ছে...]';
    }

    // Translate to Bangla
    const bnCues = await this.translateCuesToBangla(downloaded.cues);
    const bnVtt = this.cuesToVtt(bnCues);

    // Save permanently to disk only if non-empty
    if (bnCues.length > 0) {
      fs.writeFileSync(diskFile, bnVtt, 'utf8');
    }
    return bnVtt;
  }

  parseCues(rawText) {
    if (!rawText) return [];
    const cues = [];
    const lines = rawText.replace(/\r\n|\r/g, '\n').split('\n');
    let i = 0;

    const parseTime = (timeStr) => {
      const parts = (timeStr || '').trim().split(':');
      if (parts.length === 3) {
        const [h, m, s] = parts;
        return parseFloat(h) * 3600 + parseFloat(m) * 60 + parseFloat(s.replace(',', '.'));
      } else if (parts.length === 2) {
        const [m, s] = parts;
        return parseFloat(m) * 60 + parseFloat(s.replace(',', '.'));
      }
      return 0;
    };

    while (i < lines.length) {
      const line = lines[i].trim();
      // Match timestamp arrow: 00:01:20.000 --> 00:01:24.000
      if (line.includes('-->')) {
        const [startStr, endStr] = line.split('-->');
        const startTime = parseTime(startStr);
        const endTime = parseTime(endStr);

        i++;
        let textLines = [];
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i].trim());
          i++;
        }

        const text = textLines.join('\n')
          .replace(/<[^>]+>/g, '') // strip html tags
          .replace(/\{[^\}]+\}/g, '') // strip ASS/SSA styling tags
          .replace(/&rlm;|&lrm;|&nbsp;/gi, ' ')
          .trim();

        // Only register if cue has actual dialogue and valid non-zero duration
        if (text && endTime > startTime) {
          cues.push({ startTime, endTime, text });
        }
      }
      i++;
    }

    return cues;
  }

  extractAllZipSubtitles(buf) {
    return extractAllZipSubtitles(buf);
  }

  /**
   * List available Bengali translators (uploader_displayname) from a SubSource URL
   */
  async listSubsourceTranslators(subsourceUrl) {
    if (!subsourceUrl || typeof subsourceUrl !== 'string') return [];
    const slugMatch = subsourceUrl.trim().match(/subsource\.net\/(?:subtitles|series|movie)\/([^\/\?#]+)/i);
    if (!slugMatch) return [];
    const slug = slugMatch[1];

    const res = await axios.get(`https://api.subsource.net/v1/subtitles/${slug}/bengali`, {
      family: 4,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Referer': 'https://subsource.net/' },
      timeout: 10000
    });
    const subsList = res.data?.subs || res.data?.subtitles || res.data?.data || [];
    if (!Array.isArray(subsList)) return [];

    const counts = new Map();
    for (const s of subsList) {
      const name = (s.uploader_displayname || 'Unknown').trim();
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }

  /**
   * Extract all Bengali (BSub) subtitle files from a SubSource series/movie/subtitle URL
   * Supports optional translatorFilter (uploader_displayname / release_info) and deduplicates episodes!
   */
  async fetchSubsourceBengaliEntries(subsourceUrl, translatorFilter = '') {
    if (!subsourceUrl || typeof subsourceUrl !== 'string') {
      throw new Error('Valid SubSource URL is required');
    }
    const cleanUrl = subsourceUrl.trim();
    const collected = [];

    const downloadFromSubtitlePage = async (pageUrl) => {
      const pageRes = await axios.get(pageUrl, {
        family: 4,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://subsource.net/'
        },
        timeout: 10000
      });
      const tokenMatch = String(pageRes.data).match(/download_token[\\"\s:]+([a-f0-9]{32,64})/i);
      if (!tokenMatch) return [];

      const dlRes = await axios.get(`https://api.subsource.net/v1/subtitle/download/${tokenMatch[1]}`, {
        family: 4,
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': 'https://subsource.net/'
        },
        timeout: 15000
      });
      const rawBuf = Buffer.from(dlRes.data);
      const zipFiles = extractAllZipSubtitles(rawBuf);
      if (zipFiles.length > 0) return zipFiles;

      let rawText = '';
      if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        rawText = zlib.gunzipSync(rawBuf).toString('utf8');
      } else {
        rawText = rawBuf.toString('utf8');
      }
      rawText = rawText.replace(/^\uFEFF/, '').trim();
      if (rawText.includes('-->')) {
        return [{ fileName: 'subtitle.srt', text: rawText }];
      }
      return [];
    };

    // Case 1: Single subtitle page link (/subtitle/...)
    if (cleanUrl.includes('/subtitle/')) {
      const files = await downloadFromSubtitlePage(cleanUrl);
      collected.push(...files);
      return collected;
    }

    // Case 2: Series or Movie page link (/subtitles/<slug> or /subtitles/<slug>/season-1)
    const slugMatch = cleanUrl.match(/subsource\.net\/subtitles\/([^\/\?#]+)/i);
    if (!slugMatch) {
      throw new Error('Could not parse SubSource series/movie slug from URL');
    }
    const slug = slugMatch[1];

    const listRes = await axios.get(`https://api.subsource.net/v1/subtitles/${slug}/bengali`, {
      family: 4,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://subsource.net/'
      },
      timeout: 10000
    });

    let subsList = listRes.data?.subs || listRes.data?.subtitles || listRes.data?.data || [];
    if (!Array.isArray(subsList) || subsList.length === 0) {
      throw new Error('No Bengali (BSub) subtitles found on this SubSource page');
    }

    // Filter by requested translator (অনুবাদক) if specified!
    const tFilter = (translatorFilter || '').trim().toLowerCase();
    if (tFilter) {
      const filtered = subsList.filter(s => {
        const hay = `${s.uploader_displayname || ''} ${s.release_info || ''} ${s.caption || ''}`.toLowerCase();
        return hay.includes(tFilter);
      });
      if (filtered.length === 0) {
        const available = [...new Set(subsList.map(s => s.uploader_displayname).filter(Boolean))].slice(0, 8).join(', ');
        throw new Error(`Translator "${translatorFilter}" not found. Available: ${available || 'None'}`);
      }
      subsList = filtered;
    }

    // Sort: prefer packs first, then keep same translator grouped together
    const sorted = [...subsList].sort((a, b) => {
      const aName = String(a.release_info || a.releaseName || '').toLowerCase();
      const bName = String(b.release_info || b.releaseName || '').toLowerCase();
      const aPack = /complete|full|pack|all|s\d+\s*e01-e|e01-e\d+/i.test(aName) ? 1 : 0;
      const bPack = /complete|full|pack|all|s\d+\s*e01-e|e01-e\d+/i.test(bName) ? 1 : 0;
      if (aPack !== bPack) return bPack - aPack;
      return (b.downloads || 0) - (a.downloads || 0);
    });

    // If no translatorFilter was provided and there is no pack, pick the single translator with the most uploads
    let targetEntries = sorted;
    if (!tFilter && sorted.length > 1) {
      const topIsPack = /complete|full|pack|all|s\d+\s*e01-e|e01-e\d+/i.test(String(sorted[0].release_info || ''));
      if (!topIsPack) {
        const counts = new Map();
        for (const s of sorted) {
          const u = s.uploader_displayname || '';
          if (u) counts.set(u, (counts.get(u) || 0) + 1);
        }
        let bestUploader = '';
        let bestCount = 0;
        for (const [u, c] of counts.entries()) {
          if (c > bestCount) { bestUploader = u; bestCount = c; }
        }
        if (bestUploader && bestCount > 1) {
          targetEntries = sorted.filter(s => s.uploader_displayname === bestUploader);
        }
      }
    }

    for (const s of targetEntries.slice(0, 60)) {
      if (!s.link) continue;
      const pageUrl = s.link.startsWith('http') ? s.link : `https://subsource.net/subtitle/${s.link}`;
      try {
        const files = await downloadFromSubtitlePage(pageUrl);
        for (const f of files) {
          const relHint = s.release_info || s.releaseName || '';
          const nameHint = (f.fileName === 'subtitle.srt' && relHint) ? `${relHint}.srt` : f.fileName;
          collected.push({ fileName: nameHint, text: f.text, uploader: s.uploader_displayname || '' });
        }
        if (files.length > 1) break;
      } catch (_) {}
    }

    return collected;
  }

  isCreditOrNonDialogue(text) {
    const raw = String(text || '').trim();
    if (!raw) return true;
    if (/^[\[\(].*[\]\)]$/s.test(raw)) return true;
    const t = raw.toLowerCase();
    return /subtitles?\s*by|translated\s*by|translat(or|ed)|synced?\s*by|fobs\s*team|funds\s*of\s*bangla|subsource|opensubtitles|www\.|https?:|\.com|\.net|\.org|telegram|whatsapp|join\s*us|download\s*from|fictional\s*story|guidelines|অনুবাদ|সাবটাইটেল|ফোবস/i.test(t);
  }

  normWords(text) {
    const stop = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'am', 'be', 'to', 'of', 'and', 'in', 'it', 'that', 'this', 'for', 'on', 'with', 'as', 'at', 'by', 'from', 'or', 'but', 'not']);
    return String(text || '')
      .toLowerCase()
      .replace(/\[.*?\]|\(.*?\)/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1 && !stop.has(w));
  }

  textSimilarity(a, b) {
    const wa = this.normWords(a);
    const wb = this.normWords(b);
    if (wa.length === 0 || wb.length === 0) return 0;
    const setB = new Set(wb);
    let hits = 0;
    for (const w of wa) {
      if (setB.has(w)) hits++;
    }
    const jaccard = hits / (new Set([...wa, ...wb]).size || 1);
    const sa = wa.join(' ');
    const sb = wb.join(' ');
    const containsBonus = (sa.length >= 5 && sb.includes(sa)) || (sb.length >= 5 && sa.includes(sb)) ? 0.35 : 0;
    return Math.min(1, jaccard + containsBonus);
  }

  async translateBnBatchToEn(lines) {
    if (!lines || lines.length === 0) return [];
    const parseIndexedTranslation = (fullEn, len) => {
      const out = new Array(len).fill('');
      const parts = String(fullEn || '').split(/\[(\d+)\]\s*/);
      for (let i = 1; i < parts.length; i += 2) {
        const idx = parseInt(parts[i], 10);
        if (!isNaN(idx) && idx >= 0 && idx < len) {
          out[idx] = (parts[i + 1] || '').trim();
        }
      }
      return out;
    };

    const translateChunk = async (chunk) => {
      const joined = chunk.map((l, idx) => `[${idx}] ${String(l || '').replace(/<[^>]*>/g, ' ').replace(/\n+/g, ' ').trim().slice(0, 120)}`).join('\n');
      try {
        const res = await axios.get('https://clients5.google.com/translate_a/single', {
          params: { client: 'dict-chrome-ex', sl: 'bn', tl: 'en', dt: 't', q: joined },
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0' },
          timeout: 8000
        });
        const fullEn = Array.isArray(res.data?.[0]) ? res.data[0].map(seg => seg[0] || '').join('') : '';
        if (fullEn.trim().length > 3) return parseIndexedTranslation(fullEn, chunk.length);
      } catch (_) {}

      try {
        const res = await axios.get('https://translate.googleapis.com/translate_a/single', {
          params: { client: 'gtx', sl: 'bn', tl: 'en', dt: 't', q: joined },
          timeout: 8000
        });
        const fullEn = Array.isArray(res.data?.[0]) ? res.data[0].map(seg => seg[0] || '').join('') : '';
        if (fullEn.trim().length > 3) return parseIndexedTranslation(fullEn, chunk.length);
      } catch (_) {}

      return chunk.map(() => '');
    };

    // Chunk into groups of 18 lines so Google Translate GET URL never exceeds length limit (414)
    const results = [];
    for (let i = 0; i < lines.length; i += 18) {
      const chunkOut = await translateChunk(lines.slice(i, i + 18));
      results.push(...chunkOut);
    }
    return results;
  }

  findBestSemanticSyncOffset(esubCues, bsubCues, bsubEnLines) {
    const eList = (esubCues || [])
      .filter(c => c && c.text && !this.isCreditOrNonDialogue(c.text))
      .slice(0, 350)
      .map(c => ({ start: Number(c.startTime ?? c.start ?? 0), text: c.text }));

    const bList = (bsubCues || []).map((c, idx) => ({
      start: Number(c.startTime ?? c.start ?? 0),
      text: c.text,
      en: bsubEnLines[idx] || '',
      isCredit: !c?.text || this.isCreditOrNonDialogue(c.text) || this.isCreditOrNonDialogue(bsubEnLines[idx] || '')
    }));

    const candidates = [];
    for (let ei = 0; ei < eList.length; ei++) {
      for (let bi = 0; bi < bList.length; bi++) {
        if (bList[bi].isCredit || !bList[bi].en) continue;
        const sim1 = this.textSimilarity(eList[ei].text, bList[bi].en);
        if (sim1 < 0.22) continue;

        const offset1 = eList[ei].start - bList[bi].start;
        if (isNaN(offset1) || Math.abs(offset1) > 600) continue;

        let pairBonus = 0;
        if (ei + 1 < eList.length && bi + 1 < bList.length && !bList[bi + 1].isCredit) {
          const sim2 = this.textSimilarity(eList[ei + 1].text, bList[bi + 1].en);
          const offset2 = eList[ei + 1].start - bList[bi + 1].start;
          if (sim2 >= 0.18 && Math.abs(offset2 - offset1) < 2.5) {
            pairBonus = 0.65 + sim2;
          }
        }
        candidates.push({
          score: sim1 + pairBonus,
          sim1,
          offset: offset1,
          eText: eList[ei].text,
          bEn: bList[bi].en,
          eStart: eList[ei].start,
          bStart: bList[bi].start
        });
      }
    }

    if (candidates.length === 0) return null;

    // Consensus RANSAC clustering: group candidate offsets within ±1.5s and pick strongest consensus
    let bestCluster = null;
    for (const c of candidates) {
      const members = candidates.filter(m => Math.abs(m.offset - c.offset) <= 1.5);
      const totalScore = members.reduce((acc, m) => acc + m.score, 0);
      if (!bestCluster || totalScore > bestCluster.totalScore) {
        const avgOffset = members.reduce((acc, m) => acc + m.offset * m.score, 0) / Math.max(0.01, totalScore);
        const topMember = members.slice().sort((a, b) => b.score - a.score)[0];
        bestCluster = {
          totalScore,
          hits: members.length,
          offset: avgOffset,
          score: Math.min(1.5, topMember.score + Math.min(0.4, (members.length - 1) * 0.08)),
          eText: topMember.eText,
          bEn: topMember.bEn,
          eStart: topMember.eStart,
          bStart: topMember.bStart
        };
      }
    }
    return bestCluster;
  }
}

module.exports = new SubtitleService();
