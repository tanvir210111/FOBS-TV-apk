/**
 * FOBS TV — Automated content.st Monetization & Upload Service
 *
 * Rules:
 *  - ONLY Hindi Dubbed, Urdu Dubbed, Bangla Dubbed, and Bollywood movies/series are uploaded to content.st.
 *  - Original Audio content (Korean/Chinese/Japanese/Anime/English Original) stays on FOBS Player
 *    so live Sub Sync, Resize, Up/Down, and FOBS/AI/SubSource subtitles continue working 100%.
 *  - Preserves subjectId & detailPath so In-App Offline Download still works seamlessly.
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const adminService = require('./adminService');
const dbService = require('./dbService');

const SETTINGS_FILE = path.join(__dirname, '..', 'data', 'content_st_settings.json');
const API_BASE = 'https://content.st/api';

const DEFAULT_SETTINGS = {
  enabled: true,
  autoUploadOnImport: true,
  apiKey: '7742c1e041637c4b1ccd9d5028ce71879f884cdf437bf2d8',
  publicBaseUrl: 'https://fobstv.mediascopeit.tech'
};

function isEligibleForContentSt(item = {}) {
  if (!item || typeof item !== 'object') return false;
  const title = String(item.title || '');
  const cat = String(item.category || '');
  const ind = String(item.industry || '');
  const dub = String(item.dubLanguage || item.selectedAudio || item.audio || '');
  const av = String(item.audioVariant || '').toLowerCase();
  const tracks = Array.isArray(item.audioTracks) ? item.audioTracks.join(' ') : '';
  const combined = `${title} ${cat} ${ind} ${dub} ${tracks}`;

  if (/original\s*audio/i.test(title) || av === 'original') {
    // Unless explicitly Bollywood Indian Hindi movie
    if (/bollywood/i.test(ind) || /bollywood/i.test(cat)) return true;
    return false;
  }

  if (item.isHindi === true || item.isBangla === true || item.isUrdu === true) return true;
  if (av === 'hindi' || av === 'bangla' || av === 'urdu') return true;
  if (/bollywood/i.test(ind) || /bollywood/i.test(cat)) return true;
  if (/\b(hindi|urdu|bangla|bengali)\b/i.test(combined) && !/\b(bangla\s*sub|bsub|subtitle)\b/i.test(combined)) {
    return true;
  }
  return false;
}

class ContentStService {
  constructor() {
    this.settings = this._loadSettings();
    this.queue = [];
    this.isQueueRunning = false;
    this.stopRequested = false;
    this.currentTask = null;
    this.stats = {
      processed: 0,
      uploadedEpisodes: 0,
      failed: 0,
      lastError: null,
      lastUpdatedAt: null
    };
    this.folderCache = new Map();
    this.onContentUpdated = null;
  }

  init({ onContentUpdated } = {}) {
    if (onContentUpdated) this.onContentUpdated = onContentUpdated;
  }

  _loadSettings() {
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch (_) { }
    return { ...DEFAULT_SETTINGS };
  }

  _saveSettings() {
    try {
      const dir = path.dirname(SETTINGS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch (e) {
      console.error('[ContentSt] Failed saving settings:', e.message);
    }
  }

  updateSettings(patch = {}) {
    this.settings = this._loadSettings();
    if (typeof patch.enabled === 'boolean') this.settings.enabled = patch.enabled;
    if (typeof patch.autoUploadOnImport === 'boolean') this.settings.autoUploadOnImport = patch.autoUploadOnImport;
    if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) this.settings.apiKey = patch.apiKey.trim();
    if (typeof patch.publicBaseUrl === 'string' && patch.publicBaseUrl.trim()) {
      this.settings.publicBaseUrl = patch.publicBaseUrl.trim().replace(/\/+$/, '');
    }
    this._saveSettings();
    return this.settings;
  }

  _headers() {
    this.settings = this._loadSettings();
    return { 'X-Api-Key': this.settings.apiKey };
  }

  async getAccountInfo() {
    try {
      const res = await axios.get(`${API_BASE}/account/info`, {
        headers: this._headers(),
        timeout: 10000
      });
      return res.data?.result || null;
    } catch (e) {
      return { error: e.message };
    }
  }

  async ensureFolder(name) {
    const cleanName = String(name || 'FOBS TV').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'FOBS TV';
    if (this.folderCache.has(cleanName)) return this.folderCache.get(cleanName);
    try {
      const listRes = await axios.get(`${API_BASE}/folder/list`, {
        headers: this._headers(),
        timeout: 10000
      });
      const folders = listRes.data?.result?.folders || [];
      const found = folders.find(f => String(f.name || '').toLowerCase() === cleanName.toLowerCase());
      if (found && found.fld_id) {
        this.folderCache.set(cleanName, found.fld_id);
        return found.fld_id;
      }
      const createRes = await axios.get(`${API_BASE}/folder/create`, {
        headers: this._headers(),
        params: { name: cleanName },
        timeout: 10000
      });
      const newId = createRes.data?.result?.fld_id;
      if (newId) {
        this.folderCache.set(cleanName, newId);
        return newId;
      }
    } catch (e) {
      console.warn('[ContentSt] ensureFolder warning:', e.message);
    }
    return 0;
  }

  async uploadRemoteUrlAndAwait(downloadUrl, title, fldId = 0) {
    const params = { url: downloadUrl, title: String(title || 'Video').slice(0, 140) };
    if (fldId) params.fld_id = fldId;

    const upRes = await axios.get(`${API_BASE}/upload/url`, {
      headers: this._headers(),
      params,
      timeout: 20000
    });
    const fileCode = upRes.data?.result?.file_code;
    if (!fileCode) {
      throw new Error(upRes.data?.msg || 'content.st /upload/url did not return file_code');
    }

    // Poll /file/status up to ~6 minutes (72 * 5s)
    for (let i = 0; i < 72; i++) {
      if (this.stopRequested) throw new Error('Stopped by admin');
      await new Promise(r => setTimeout(r, 5000));
      try {
        const stRes = await axios.get(`${API_BASE}/file/status`, {
          headers: this._headers(),
          params: { file_code: fileCode },
          timeout: 10000
        });
        const status = stRes.data?.result?.status;
        if (status === 'ready') {
          return { file_code: fileCode, embedUrl: `https://content.st/e/${fileCode}` };
        }
        if (status === 'failed') {
          throw new Error(`content.st processing failed for ${fileCode}`);
        }
      } catch (pollErr) {
        if (/failed/i.test(pollErr.message)) throw pollErr;
      }
    }
    // Even if still processing after 6m, return embedUrl (content.st finishes processing on their end)
    return { file_code: fileCode, embedUrl: `https://content.st/e/${fileCode}` };
  }

  _buildSourceDownloadUrl(item, se = 0, ep = 0, rawStreamUrl = '') {
    const base = this.settings.publicBaseUrl || DEFAULT_SETTINGS.publicBaseUrl;
    const subId = item.subjectId || (String(item.id || '').startsWith('mb-') ? String(item.id).replace(/^mb-[sm]-/, '') : '');
    const dPath = item.detailPath || '';
    if (subId) {
      const qNum = 720;
      return `${base}/api/download?id=${encodeURIComponent(subId)}&path=${encodeURIComponent(dPath)}&se=${se}&ep=${ep}&q=${qNum}`;
    }
    if (rawStreamUrl && rawStreamUrl.startsWith('http') && !rawStreamUrl.includes('content.st')) {
      return `${base}/api/download?url=${encodeURIComponent(rawStreamUrl)}`;
    }
    return null;
  }

  async syncItem(id, type = 'movie') {
    this.settings = this._loadSettings();
    if (!this.settings.enabled || !this.settings.apiKey) {
      return { success: false, error: 'content.st is disabled or API key missing' };
    }
    const content = adminService.readContent();
    const isSeries = type === 'series';
    const list = isSeries ? (content.series || []) : (content.movies || []);
    const item = list.find(x => String(x.id) === String(id));
    if (!item) return { success: false, error: 'Item not found' };
    if (!isEligibleForContentSt(item)) {
      return { success: false, skipped: true, reason: 'not_eligible_original_audio' };
    }

    let uploadedCount = 0;
    if (!isSeries) {
      if (String(item.streamUrl || '').includes('content.st/e/')) {
        return { success: true, skipped: true, reason: 'already_on_content_st', embedUrl: item.streamUrl };
      }
      const dlUrl = this._buildSourceDownloadUrl(item, 0, 0, item.streamUrl);
      if (!dlUrl) return { success: false, error: 'No downloadable source URL' };

      const fldId = await this.ensureFolder(item.category || 'Movies');
      const res = await this.uploadRemoteUrlAndAwait(dlUrl, item.title, fldId);
      item.contentStCode = res.file_code;
      item.contentStEmbedUrl = res.embedUrl;
      item.streamUrl = res.embedUrl;
      item.directStreamUrl = '';
      item.contentStSyncedAt = new Date().toISOString();
      item.servers = [{ name: 'FOBS Player (HD)', url: res.embedUrl, quality: 'HD', isEmbed: true, isContentSt: true }];
      item.updatedAt = new Date().toISOString();
      uploadedCount = 1;

      adminService.writeContent(content);
      dbService.upsertMovie(item).catch(() => {});
    } else {
      const fldId = await this.ensureFolder(item.title || 'Series');
      const seasons = Array.isArray(item.seasons) && item.seasons.length > 0
        ? item.seasons
        : [{ seasonNumber: 1, episodes: Array.isArray(item.episodes) ? item.episodes : [] }];

      for (const se of seasons) {
        const seNum = parseInt(se.seasonNumber || se.season || 1, 10) || 1;
        const eps = Array.isArray(se.episodes) ? se.episodes : [];
        for (const ep of eps) {
          if (this.stopRequested) break;
          const epNum = parseInt(ep.episodeNumber || ep.episode || ep.number || 1, 10) || 1;
          if (String(ep.streamUrl || '').includes('content.st/e/')) continue;

          const dlUrl = this._buildSourceDownloadUrl(item, seNum, epNum, ep.streamUrl);
          if (!dlUrl) continue;

          const epTitle = `${item.title} S${String(seNum).padStart(2, '0')}E${String(epNum).padStart(2, '0')}`;
          const res = await this.uploadRemoteUrlAndAwait(dlUrl, epTitle, fldId);
          ep.contentStCode = res.file_code;
          ep.contentStEmbedUrl = res.embedUrl;
          ep.streamUrl = res.embedUrl;
          ep.directStreamUrl = '';
          ep.contentStSyncedAt = new Date().toISOString();
          ep.servers = [{ name: 'FOBS Player (HD)', url: res.embedUrl, quality: 'HD', isEmbed: true, isContentSt: true }];
          uploadedCount++;
          this.stats.uploadedEpisodes++;
          this.stats.lastUpdatedAt = new Date().toISOString();

          // Save progress after every episode
          if (seasons[0] && Array.isArray(seasons[0].episodes)) {
            item.episodes = seasons[0].episodes;
          }
          item.updatedAt = new Date().toISOString();
          adminService.writeContent(content);
          dbService.upsertSeries(item).catch(() => {});
          if (typeof this.onContentUpdated === 'function') {
            try { this.onContentUpdated(); } catch (_) { }
          }
        }
      }
      if (uploadedCount > 0) {
        item.contentStSynced = true;
        adminService.writeContent(content);
        dbService.upsertSeries(item).catch(() => {});
      }
    }

    if (uploadedCount > 0 && typeof this.onContentUpdated === 'function') {
      try { this.onContentUpdated(); } catch (_) { }
    }
    return { success: true, uploadedCount };
  }

  enqueueItem(id, type = 'movie', title = '') {
    this.settings = this._loadSettings();
    if (!this.settings.enabled || !this.settings.autoUploadOnImport) return false;
    if (this.queue.some(q => String(q.id) === String(id) && q.type === type)) return false;
    this.queue.push({ id, type, title });
    this._runQueue();
    return true;
  }

  startBatchSync() {
    this.settings = this._loadSettings();
    if (!this.settings.enabled || !this.settings.apiKey) {
      return { success: false, error: 'content.st is disabled or API key missing' };
    }
    this.stopRequested = false;
    const content = adminService.readContent();
    let queued = 0;

    for (const m of (content.movies || [])) {
      if (isEligibleForContentSt(m) && !String(m.streamUrl || '').includes('content.st/e/')) {
        if (!this.queue.some(q => q.id === m.id && q.type === 'movie')) {
          this.queue.push({ id: m.id, type: 'movie', title: m.title });
          queued++;
        }
      }
    }
    for (const s of (content.series || [])) {
      if (!isEligibleForContentSt(s)) continue;
      const seasons = Array.isArray(s.seasons) && s.seasons.length > 0 ? s.seasons : [{ episodes: s.episodes || [] }];
      const hasPendingEp = seasons.some(se => (se.episodes || []).some(ep => !String(ep.streamUrl || '').includes('content.st/e/')));
      if (hasPendingEp && !this.queue.some(q => q.id === s.id && q.type === 'series')) {
        this.queue.push({ id: s.id, type: 'series', title: s.title });
        queued++;
      }
    }

    this._runQueue();
    return { success: true, queued, queueLength: this.queue.length };
  }

  stopBatchSync() {
    this.stopRequested = true;
    this.queue = [];
    return { success: true };
  }

  async _runQueue() {
    if (this.isQueueRunning) return;
    this.isQueueRunning = true;
    this.stopRequested = false;
    try {
      while (this.queue.length > 0 && !this.stopRequested) {
        const job = this.queue.shift();
        this.currentTask = job;
        try {
          await this.syncItem(job.id, job.type);
          this.stats.processed++;
        } catch (err) {
          this.stats.failed++;
          this.stats.lastError = `${job.title || job.id}: ${err.message}`;
          console.warn('[ContentSt] Queue job error:', this.stats.lastError);
        }
        this.stats.lastUpdatedAt = new Date().toISOString();
        await new Promise(r => setTimeout(r, 1200));
      }
    } finally {
      this.currentTask = null;
      this.isQueueRunning = false;
    }
  }

  async getRemoteFilesMap() {
    const map = new Map();
    try {
      for (let page = 1; page <= 5; page++) {
        const res = await axios.get(`${API_BASE}/file/list`, {
          headers: this._headers(),
          params: { page, per_page: 100 },
          timeout: 12000
        });
        const files = res.data?.result?.files || [];
        for (const f of files) {
          if (f && f.file_code) map.set(String(f.file_code), f);
        }
        const totalPages = parseInt(res.data?.result?.pages || 1, 10) || 1;
        if (page >= totalPages || files.length === 0) break;
      }
    } catch (e) {
      console.warn('[ContentSt] getRemoteFilesMap warning:', e.message);
    }
    return map;
  }

  async getStatus() {
    this.settings = this._loadSettings();
    const content = adminService.readContent();
    const [account, remoteFilesMap] = await Promise.all([
      this.getAccountInfo(),
      this.getRemoteFilesMap()
    ]);

    const extractCode = (u) => {
      const m = String(u || '').match(/content\.st\/(?:e|v)\/([a-zA-Z0-9_-]+)/i);
      return m ? m[1] : '';
    };

    let eligibleMovies = 0, syncedMovies = 0, eligibleSeries = 0, syncedSeries = 0;
    const history = [];

    for (const m of (content.movies || [])) {
      const isElig = isEligibleForContentSt(m);
      if (isElig) eligibleMovies++;
      const code = m.contentStCode || extractCode(m.streamUrl);
      if (code) {
        if (isElig) syncedMovies++;
        const rf = remoteFilesMap.get(code);
        history.push({
          id: m.id,
          type: 'movie',
          title: m.title,
          poster: m.poster || '',
          category: m.category || '',
          fileCode: code,
          embedUrl: `https://content.st/e/${code}`,
          episodesSynced: 1,
          episodesTotal: 1,
          views: rf ? Number(rf.views || 0) : 0,
          remoteStatus: rf ? (rf.status || 'ready') : 'synced',
          syncedAt: (rf && rf.uploaded) || m.contentStSyncedAt || m.updatedAt || ''
        });
      }
    }

    for (const s of (content.series || [])) {
      const isElig = isEligibleForContentSt(s);
      if (isElig) eligibleSeries++;
      const seasons = Array.isArray(s.seasons) && s.seasons.length > 0 ? s.seasons : [{ episodes: s.episodes || [] }];
      let totalEps = 0, syncedEps = 0, totalViews = 0;
      let firstCode = '', latestAt = s.updatedAt || '', lastStatus = 'ready';
      for (const se of seasons) {
        for (const ep of (se.episodes || [])) {
          totalEps++;
          const code = ep.contentStCode || extractCode(ep.streamUrl);
          if (code) {
            syncedEps++;
            if (!firstCode) firstCode = code;
            const rf = remoteFilesMap.get(code);
            if (rf) {
              totalViews += Number(rf.views || 0);
              if (rf.uploaded && (!latestAt || rf.uploaded > latestAt)) latestAt = rf.uploaded;
              if (rf.status === 'processing') lastStatus = 'processing';
            }
          }
        }
      }
      if (syncedEps > 0) {
        if (isElig && syncedEps >= totalEps) syncedSeries++;
        history.push({
          id: s.id,
          type: 'series',
          title: s.title,
          poster: s.poster || '',
          category: s.category || '',
          fileCode: firstCode,
          embedUrl: firstCode ? `https://content.st/e/${firstCode}` : '',
          episodesSynced: syncedEps,
          episodesTotal: totalEps,
          views: totalViews,
          remoteStatus: lastStatus,
          syncedAt: latestAt
        });
      }
    }

    history.sort((a, b) => new Date(b.syncedAt || 0).getTime() - new Date(a.syncedAt || 0).getTime());

    return {
      success: true,
      enabled: this.settings.enabled,
      autoUploadOnImport: this.settings.autoUploadOnImport,
      hasApiKey: Boolean(this.settings.apiKey),
      apiKeyMasked: this.settings.apiKey ? `${this.settings.apiKey.slice(0, 6)}...${this.settings.apiKey.slice(-4)}` : '',
      account,
      isQueueRunning: this.isQueueRunning,
      queueLength: this.queue.length,
      currentTask: this.currentTask,
      stats: this.stats,
      counts: { eligibleMovies, syncedMovies, eligibleSeries, syncedSeries },
      history
    };
  }
}

module.exports = new ContentStService();
module.exports.isEligibleForContentSt = isEligibleForContentSt;
