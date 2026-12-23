/**
 * FOBS TV Admin AI Assistant (Powered by Google Gemini Function Calling)
 * Allows the Admin to control FOBS TV in Bengali, Banglish, or English:
 * Search & Import from MovieBox, Delete Media, Sync/Release Coming Soon,
 * Approve/Reject User Requests, Update Running Notice, Configure Ads Pop Up,
 * AI Translate Subtitles (AI BSub), and Check Live Stats.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const axios = require('axios');
const adminService = require('./adminService');
const movieboxService = require('./movieboxService');
const dbService = require('./dbService');

const geminiKeepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 16 });

const WRITE_TOOLS_ALWAYS_CONFIRM = new Set([
  'import_from_moviebox',
  'delete_media',
  'edit_media',
  'sync_coming_soon',
  'update_request_status',
  'set_running_notice',
  'update_ads_popup',
  'ai_translate_subtitles',
  'import_subsource_subtitle',
  'upload_subtitle_from_attachment',
  'sync_subtitle_offset'
]);

const WRITE_ACTIONS_BY_TOOL = {
  manage_ongoing: new Set(['add', 'complete']),
  manage_trending: new Set(['set_rank']),
  manage_coming_soon: new Set(['add', 'edit', 'release']),
  manage_popup_notice: new Set(['create', 'delete']),
  manage_live_tv: new Set(['add', 'delete']),
  manage_fobs_special: new Set(['add', 'remove']),
  manage_app_control: new Set(['update'])
};

const HEAVY_TOOLS = new Set([
  'import_from_moviebox',
  'sync_coming_soon',
  'ai_translate_subtitles',
  'import_subsource_subtitle',
  'upload_subtitle_from_attachment'
]);

function isWriteToolCall(name, args = {}) {
  if (WRITE_TOOLS_ALWAYS_CONFIRM.has(name)) return true;
  const actionSet = WRITE_ACTIONS_BY_TOOL[name];
  if (!actionSet) return false;
  return actionSet.has(String(args.action || '').trim().toLowerCase());
}

function isExplicitConfirmation(userText, lastModelText, toolName) {
  const txt = String(userText || '').trim().toLowerCase();
  if (!txt) return false;
  // Pure punctuation / confusion queries are NEVER confirmations
  if (/^[\s\?\!\.\,।]+$/.test(txt)) return false;
  if (/\b(error\??|kemon|keno|kno|why|what|ki|কেন|কী|কি|সমস্যা)\b/.test(txt) && txt.length < 30 && !/\b(confirm|koro|হ্যাঁ|কনফার্ম)\b/.test(txt)) {
    return false;
  }

  const strongConfirmRe = /(হ্যাঁ|হ্যা|হা\b|কনফার্ম|করে দাও|করে দেও|করে দেন|করো|অ্যাড করো|এড করো|ইমপোর্ট করো|ডিলিট করো|রি-ইমপোর্ট|রিমুভ করো|সিঙ্ক করো|আপডেট করো|বদলিয়ে দাও|চালু করো|বন্ধ করো|পাঠিয়ে দাও|বসিয়ে দাও|\byes\b|\byep\b|\byeah\b|\bconfirm\b|\bconfirmed\b|\bok\b|\bokay\b|\bproceed\b|\bdo it\b|\bgo ahead\b|\bkoro\b|\bkore dao\b|\bkore deo\b|\badd koro\b|\bimport koro\b|\bdelete koro\b|\bremove koro\b|\bre-?import\b|\bsync koro\b|\bupdate koro\b|\bapply koro\b|\bon koro\b|\boff koro\b|\bapprove koro\b|\breject koro\b)/i;
  if (strongConfirmRe.test(txt)) return true;

  // Numbered choice like "1", "3,4", "১, ২", "1 number ta" — allowed ONLY when previous model msg listed choices/asked confirmation (and never for delete_media)
  if (toolName !== 'delete_media') {
    const isNumberPick = /^[\s\d০-৯,\-\+andওনম্বরনাম্বারnumbertaটিটাকর]+$/i.test(txt) && /[\d০-৯]/.test(txt);
    const prevHadListOrPrompt = /(১\.|1\.|কনফার্ম|কোনটি|অ্যাড করব|ইমপোর্ট করব|confirm|which one)/i.test(String(lastModelText || ''));
    if (isNumberPick && prevHadListOrPrompt) return true;
  }

  return false;
}

function withTimeout(promise, ms, label = 'Operation') {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
    })
  ]);
}

function buildCompactToolSummary(toolName, toolArgs, toolResult) {
  if (!toolResult || typeof toolResult !== 'object') return '';
  if (toolResult.blockedByGuard) return `${toolName}:BLOCKED(confirmation_required)`;
  if (toolResult.success === false) return `${toolName}:FAIL(${String(toolResult.error || '').slice(0, 80)})`;
  if (toolName === 'search_moviebox' && Array.isArray(toolResult.items)) {
    return `${toolName}:[` + toolResult.items.slice(0, 6).map(it =>
      `{sid:${it.subjectId},path:${it.detailPath || ''},title:${it.title},type:${it.type},yr:${it.year || ''},inApp:${it.alreadyInFobsTv ? 1 : 0}}`
    ).join(',') + ']';
  }
  if (toolName === 'search_catalog' && Array.isArray(toolResult.items)) {
    return `${toolName}:[` + toolResult.items.slice(0, 6).map(it =>
      `{id:${it.id},sid:${it.subjectId || ''},title:${it.title},type:${it.type},eps:${it.episodesCount || 0}}`
    ).join(',') + ']';
  }
  if (toolName === 'inspect_moviebox_details') {
    return `${toolName}:{sid:${toolResult.subjectId},path:${toolResult.detailPath || ''},title:${toolResult.title},type:${toolResult.type},mbEps:${toolResult.movieboxTotalEpisodes || 0},tmdbEps:${toolResult.tmdb?.tmdbTotalEpisodes || 0}}`;
  }
  if (toolName === 'search_subsource' && Array.isArray(toolResult.results)) {
    return `${toolName}:[` + toolResult.results.slice(0, 3).map(r =>
      `{title:${r.title},url:${r.url},bn:${r.bengaliCount ?? '?'},en:${r.englishCount ?? '?'}}`
    ).join(',') + ']';
  }
  if (toolName === 'import_from_moviebox') {
    return `${toolName}:OK{id:${toolResult.id},title:${toolResult.title},eps:${toolResult.episodesCount || 0}}`;
  }
  if (toolName === 'delete_media') {
    return `${toolName}:OK{id:${toolArgs?.id}}`;
  }
  if (toolName === 'get_pending_requests' && Array.isArray(toolResult.requests)) {
    return `${toolName}:[` + toolResult.requests.slice(0, 5).map(r => `{id:${r.id},title:${r.title}}`).join(',') + ']';
  }
  if (toolName === 'get_dashboard_stats') {
    return `${toolName}:{m:${toolResult.movies},s:${toolResult.series},up:${toolResult.upcoming},req:${toolResult.pendingRequests}}`;
  }
  return `${toolName}:OK`;
}

function readEnvFallback(varName) {
  if (process.env[varName]) return String(process.env[varName]).trim();
  try {
    const envPath = path.join(__dirname, '..', '.env');
    if (fs.existsSync(envPath)) {
      const raw = fs.readFileSync(envPath, 'utf8');
      const m = raw.match(new RegExp(`^${varName}\\s*=\\s*(.+)$`, 'm'));
      if (m && m[1]) return m[1].trim().replace(/^['"]|['"]$/g, '');
    }
  } catch (_) {}
  return '';
}

const CHAT_HISTORY_FILE = path.join(__dirname, '..', 'data', 'ai_chat_history.local.json');
const AI_UPLOADS_DIR = path.join(__dirname, '..', 'data', 'ai_uploads');
const TMDB_API_KEY = '6e766190399843a3e1d85b68eaa3de69';

function saveAiUploadTemp(name, mimeType, base64Data) {
  try {
    if (!fs.existsSync(AI_UPLOADS_DIR)) fs.mkdirSync(AI_UPLOADS_DIR, { recursive: true });
    const safeExt = path.extname(String(name || '')).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
    const uploadId = `aiup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${safeExt}`;
    const fullPath = path.join(AI_UPLOADS_DIR, uploadId);
    const cleanB64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    fs.writeFileSync(fullPath, buf);
    return { uploadId, fullPath, size: buf.length, name: String(name || uploadId), mimeType: String(mimeType || '') };
  } catch (e) {
    return null;
  }
}

function shiftSrtOrVttTimestamps(rawText, offsetSeconds) {
  const delta = parseFloat(offsetSeconds) || 0;
  if (!delta) return String(rawText || '');
  const fmt = (sec, useComma) => {
    const clamped = Math.max(0, sec);
    const h = String(Math.floor(clamped / 3600)).padStart(2, '0');
    const m = String(Math.floor((clamped % 3600) / 60)).padStart(2, '0');
    const s = String(Math.floor(clamped % 60)).padStart(2, '0');
    const ms = String(Math.round((clamped - Math.floor(clamped)) * 1000)).padStart(3, '0').slice(0, 3);
    return `${h}:${m}:${s}${useComma ? ',' : '.'}${ms}`;
  };
  const parse = (h, m, s, ms) => (parseInt(h, 10) * 3600) + (parseInt(m, 10) * 60) + parseInt(s, 10) + (parseInt(ms, 10) / 1000);
  return String(rawText || '').replace(
    /(\d{2}):(\d{2}):(\d{2})([,.])(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})([,.])(\d{3})/g,
    (_, h1, m1, s1, sep1, ms1, h2, m2, s2, sep2, ms2) => {
      const t1 = parse(h1, m1, s1, ms1) + delta;
      const t2 = parse(h2, m2, s2, ms2) + delta;
      return `${fmt(t1, sep1 === ',')} --> ${fmt(t2, sep2 === ',')}`;
    }
  );
}

function readChatHistory() {
  try {
    if (fs.existsSync(CHAT_HISTORY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CHAT_HISTORY_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

function writeChatHistory(list) {
  try {
    const trimmed = (Array.isArray(list) ? list : []).slice(-80);
    const tmp = `${CHAT_HISTORY_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf8');
    fs.renameSync(tmp, CHAT_HISTORY_FILE);
  } catch (_) {}
}

function clearChatHistory() {
  writeChatHistory([]);
  return { success: true };
}

const SYSTEM_INSTRUCTION = `You are FOBS AI Assistant, built into the FOBS TV Admin Panel.
Reply concisely in Bengali/Banglish matching the user.

CRITICAL RULES:
1. Read-only tools (stats, search_catalog, search_moviebox, inspect_moviebox_details, search_subsource, list_subsource_translators, list_media_subtitles, get_pending_requests, get_reports_and_users, list/get actions) may be called IMMEDIATELY.
2. NEVER call ANY write/import/delete/edit/sync/settings tool unless the user EXPLICITLY confirmed in their latest message (e.g. "হ্যাঁ", "কনফার্ম", "করো", "ok", "yes", "koro"). A vague message like "??", a complaint, or a UI suggestion is NEVER confirmation!
3. Before importing a movie/series: call search_moviebox + search_catalog first, then inspect_moviebox_details on top match(es). Show exact Title, Year, Audio/Dub, Qualities, MovieBox vs TMDB Episodes, and whether already in FOBS TV. Then ask confirmation.
4. Before deleting/editing: show exact item (id, title, type, year, episodes) and ask confirmation.
5. NEVER invent/guess subjectId, id, or detailPath! ONLY use exact IDs returned by tool results or "[Verified data: ...]" in history.
6. For subtitle requests: use search_subsource first (and list_media_subtitles if itemId is known) so you report real Bengali/English subtitle availability honestly. Never claim you lack SubSource access.
7. Never invent errors or fake successes — report exact tool results honestly.`;

const TOOL_DECLARATIONS = [
  {
    name: 'get_dashboard_stats',
    description: 'Get live FOBS TV catalog stats: total movies, series, upcoming/coming soon, live TV channels, pending requests, today ads popup clicks, total ads popup clicks, and surprise clicks.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'search_catalog',
    description: 'Search movies, series, or upcoming items currently inside the FOBS TV catalog by title.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Title keyword to search in FOBS TV catalog' },
        type: { type: 'STRING', description: 'Optional filter: all, movie, series, or upcoming' }
      },
      required: ['query']
    }
  },
  {
    name: 'search_moviebox',
    description: 'Search MovieBox live catalog to find all matching movies or series (including different years/audios).',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Movie or series title to search on MovieBox' }
      },
      required: ['query']
    }
  },
  {
    name: 'inspect_moviebox_details',
    description: 'Fetch COMPLETE details of a MovieBox movie or series BEFORE importing: exact year, rating, available audio/dubs, available video qualities (360p/480p/720p/1080p/4K), MovieBox seasons & episode count, AND TMDB official seasons & episode count + overview.',
    parameters: {
      type: 'OBJECT',
      properties: {
        subjectId: { type: 'STRING', description: 'MovieBox subjectId' },
        detailPath: { type: 'STRING', description: 'MovieBox detailPath slug (optional)' },
        title: { type: 'STRING', description: 'Title for TMDB lookup' },
        type: { type: 'STRING', description: 'movie or series' }
      },
      required: ['subjectId', 'title', 'type']
    }
  },
  {
    name: 'import_from_moviebox',
    description: 'Import a Movie or Series from MovieBox into FOBS TV using its subjectId, detailPath, title, and type (movie or series).',
    parameters: {
      type: 'OBJECT',
      properties: {
        subjectId: { type: 'STRING', description: 'MovieBox subjectId' },
        detailPath: { type: 'STRING', description: 'MovieBox detailPath slug' },
        title: { type: 'STRING', description: 'Title of the movie or series' },
        type: { type: 'STRING', description: 'movie or series' }
      },
      required: ['subjectId', 'title', 'type']
    }
  },
  {
    name: 'delete_media',
    description: 'Permanently delete a movie, series, or upcoming item from FOBS TV by its exact id and type.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'Exact FOBS TV item id (e.g. mb-m-..., mb-s-..., up_mb_...)' },
        type: { type: 'STRING', description: 'movie, series, or upcoming' }
      },
      required: ['id', 'type']
    }
  },
  {
    name: 'sync_coming_soon',
    description: 'Auto-sync all latest Coming Soon movies and series from officialmoviebox.com/upcoming into FOBS TV.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_pending_requests',
    description: 'List pending Movie & Series requests submitted by FOBS TV users.',
    parameters: {
      type: 'OBJECT',
      properties: {
        limit: { type: 'INTEGER', description: 'Max number of requests to return (default 15)' }
      }
    }
  },
  {
    name: 'update_request_status',
    description: 'Approve or Reject a user media request by its request id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'Request ID (e.g. req_...)' },
        status: { type: 'STRING', description: 'Approved or Rejected' }
      },
      required: ['id', 'status']
    }
  },
  {
    name: 'set_running_notice',
    description: 'Add or update the live Running Notice ticker text shown at the top of FOBS TV apps.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'The running notice text in Bengali or English' },
        title: { type: 'STRING', description: 'Optional short notice title' }
      },
      required: ['text']
    }
  },
  {
    name: 'update_ads_popup',
    description: 'Update Ads Pop Up configuration (enable/disable, interval minutes, ad link URL, title, message).',
    parameters: {
      type: 'OBJECT',
      properties: {
        enabled: { type: 'BOOLEAN', description: 'Turn Ads Pop Up on (true) or off (false)' },
        intervalMinutes: { type: 'INTEGER', description: 'Repeat interval in minutes (e.g. 7, 10, 20)' },
        adUrl: { type: 'STRING', description: 'Adsterra Smartlink or ad URL' },
        title: { type: 'STRING', description: 'Popup title' },
        message: { type: 'STRING', description: 'Popup description message' }
      }
    }
  },
  {
    name: 'ai_translate_subtitles',
    description: 'Run 1-Click AI BSub (Bangla) translation on all uploaded/SubSource subtitles for a movie or series and save to Cloud.',
    parameters: {
      type: 'OBJECT',
      properties: {
        itemId: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        season: { type: 'INTEGER', description: 'Optional season number (0 for all)' }
      },
      required: ['itemId']
    }
  },
  {
    name: 'search_subsource',
    description: 'Search subsource.net by movie or series title, get the real SubSource URL, and check exact Bengali and English subtitle counts.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Movie or series title (clean, without [Hindi] tags)' },
        type: { type: 'STRING', description: 'Optional: movie or series' }
      },
      required: ['query']
    }
  },
  {
    name: 'list_subsource_translators',
    description: 'Inspect a subsource.net movie or series page URL and list all available Bengali/English translators and subtitle releases.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'Full subsource.net URL (e.g. https://subsource.net/subtitles/...)' }
      },
      required: ['url']
    }
  },
  {
    name: 'import_subsource_subtitle',
    description: 'Import subtitles from a subsource.net URL directly into a FOBS TV movie or series (and optionally auto-translate to Bangla AI BSub & Cloud Save).',
    parameters: {
      type: 'OBJECT',
      properties: {
        itemId: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        subjectId: { type: 'STRING', description: 'Optional MovieBox subjectId' },
        subsourceUrl: { type: 'STRING', description: 'Full subsource.net URL' },
        translator: { type: 'STRING', description: 'Optional translator name from list_subsource_translators' },
        label: { type: 'STRING', description: 'Subtitle display label e.g. Bangla (SubSource)' },
        defaultSeason: { type: 'INTEGER', description: 'Season number (default 1)' },
        defaultEpisode: { type: 'INTEGER', description: 'Episode number (0 for all / ZIP auto-match)' },
        isSeries: { type: 'BOOLEAN', description: 'true for series, false for movie' },
        autoAiBsub: { type: 'BOOLEAN', description: 'If true, also translate imported ESub to Bangla (AI BSub) & save to Cloud' }
      },
      required: ['itemId', 'subsourceUrl']
    }
  },
  {
    name: 'upload_subtitle_from_attachment',
    description: 'Upload a .srt, .vtt, or .zip subtitle file that the admin attached in this chat directly into a FOBS TV movie or series (and optionally run AI BSub).',
    parameters: {
      type: 'OBJECT',
      properties: {
        uploadId: { type: 'STRING', description: 'The uploadId of the attached file provided in the user message' },
        itemId: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        subjectId: { type: 'STRING', description: 'Optional MovieBox subjectId' },
        season: { type: 'INTEGER', description: 'Season number (0 for movie, 1+ for series)' },
        episode: { type: 'INTEGER', description: 'Episode number (0 for movie or ZIP auto-match)' },
        label: { type: 'STRING', description: 'Display name e.g. Bangla (FOBS Special) or English' },
        isSeries: { type: 'BOOLEAN', description: 'true for series, false for movie' },
        autoAiBsub: { type: 'BOOLEAN', description: 'If true, also translate to Bangla (AI BSub) & save to Cloud' }
      },
      required: ['uploadId', 'itemId']
    }
  },
  {
    name: 'list_media_subtitles',
    description: 'List all uploaded, SubSource, and AI BSub subtitles currently saved for a movie or series in FOBS TV.',
    parameters: {
      type: 'OBJECT',
      properties: {
        itemId: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        season: { type: 'INTEGER', description: 'Optional season filter (0 for all)' },
        episode: { type: 'INTEGER', description: 'Optional episode filter (0 for all)' }
      },
      required: ['itemId']
    }
  },
  {
    name: 'sync_subtitle_offset',
    description: 'Permanently sync/shift timestamps of uploaded/SubSource/AI BSub subtitles for a movie or series by +X or -X seconds (e.g. +2.5 delays subtitles by 2.5s, -1.5 makes them appear 1.5s earlier) and push live to all users.',
    parameters: {
      type: 'OBJECT',
      properties: {
        itemId: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        subId: { type: 'STRING', description: 'Specific subtitle id (optional — omit to shift all matching season/episode subs)' },
        season: { type: 'INTEGER', description: 'Optional season number filter (0 for all)' },
        episode: { type: 'INTEGER', description: 'Optional episode number filter (0 for all)' },
        offsetSeconds: { type: 'NUMBER', description: 'Seconds to shift timestamps (positive = later, negative = earlier, e.g. 2.5 or -1.8)' }
      },
      required: ['itemId', 'offsetSeconds']
    }
  },
  {
    name: 'edit_media',
    description: 'Edit any existing movie or series in FOBS TV (change title, category, year, rating, badgeLeft, badgeRight, poster, isFeatured, hasBanglaSub) and push live to the app immediately.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'Exact FOBS TV movie or series id' },
        type: { type: 'STRING', description: 'movie or series' },
        title: { type: 'STRING', description: 'New title (optional)' },
        category: { type: 'STRING', description: 'New category e.g. Bollywood, South Indian, Hollywood, K-Drama, Anime, Bangla (optional)' },
        year: { type: 'STRING', description: 'New release year (optional)' },
        rating: { type: 'STRING', description: 'New rating (optional)' },
        badgeLeft: { type: 'STRING', description: 'New left badge text e.g. 4K, 1080p FHD, Hindi Dub (optional)' },
        badgeRight: { type: 'STRING', description: 'New right badge text e.g. Hindi, Bangla, Ongoing (optional)' },
        poster: { type: 'STRING', description: 'New poster URL (optional)' },
        isFeatured: { type: 'BOOLEAN', description: 'Feature this item in the Hero Banner at top of Home screen' },
        hasBanglaSub: { type: 'BOOLEAN', description: 'Mark as having Bangla Subtitle' }
      },
      required: ['id', 'type']
    }
  },
  {
    name: 'manage_ongoing',
    description: 'View Ongoing series list, add a series to Ongoing, or mark an Ongoing series as Completed (remove from Ongoing and move to its main category).',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list, add, or complete' },
        id: { type: 'STRING', description: 'Series ID (required for add or complete)' },
        category: { type: 'STRING', description: 'Target category when completing e.g. K-Drama, Anime, Hollywood Series (optional)' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_trending',
    description: 'View Top 30 Curated Trending rankings or pin/rank any movie or series at a specific position (1-30) in movies, series, anime, or home trending.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list or set_rank' },
        id: { type: 'STRING', description: 'Movie or series ID (required for set_rank)' },
        category: { type: 'STRING', description: 'movies, series, anime, or home' },
        rank: { type: 'INTEGER', description: 'Position 1 to 30 (default 1)' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_coming_soon',
    description: 'Manage Coming Soon items: add a new Coming Soon item, edit badges/releaseDate, check pre-bookings (who booked it), or mark as Released & notify all booked users.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'add, edit, bookings, or release' },
        id: { type: 'STRING', description: 'Coming Soon ID (for edit, bookings, release)' },
        title: { type: 'STRING', description: 'Title (for add/edit)' },
        mediaType: { type: 'STRING', description: 'movie or series' },
        releaseDate: { type: 'STRING', description: 'Release date e.g. 2026-12-25' },
        badgeLeft: { type: 'STRING', description: 'Left badge text' },
        badgeRight: { type: 'STRING', description: 'Right badge text' },
        poster: { type: 'STRING', description: 'Poster URL' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_popup_notice',
    description: 'List, create, or delete an in-app Popup Notice / Announcement shown to all FOBS TV app users.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list, create, or delete' },
        id: { type: 'STRING', description: 'Notice ID (for delete)' },
        title: { type: 'STRING', description: 'Popup title (for create)' },
        message: { type: 'STRING', description: 'Popup body message (for create)' },
        type: { type: 'STRING', description: 'info, update, warning, or promo' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_live_tv',
    description: 'List, add, or delete a Live TV channel in FOBS TV.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list, add, or delete' },
        id: { type: 'STRING', description: 'Channel ID (for delete)' },
        name: { type: 'STRING', description: 'Channel name (for add)' },
        category: { type: 'STRING', description: 'Category e.g. Sports, Bangladesh, News, Kids, Indian TV' },
        streamUrl: { type: 'STRING', description: 'Direct .m3u8 HLS stream URL (for add)' },
        logo: { type: 'STRING', description: 'Channel logo URL (optional)' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_fobs_special',
    description: 'List, add, or remove a movie/series in FOBS Team Special section in the app.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list, add, or remove' },
        id: { type: 'STRING', description: 'Movie or series ID (for add/remove)' }
      },
      required: ['action']
    }
  },
  {
    name: 'manage_app_control',
    description: 'Read or update FOBS TV Remote App Control settings: maintenanceMode, maintenanceMessage, forceUpdate, latestVersion, downloadUrl, supportTelegram, etc.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'get or update' },
        maintenanceMode: { type: 'BOOLEAN', description: 'Turn app maintenance mode on/off' },
        maintenanceMessage: { type: 'STRING', description: 'Maintenance screen message' },
        forceUpdate: { type: 'BOOLEAN', description: 'Require mandatory APK update' },
        latestVersion: { type: 'STRING', description: 'Latest app version string e.g. 3.3.4' },
        officialApkUrl: { type: 'STRING', description: 'APK download URL' },
        supportTelegram: { type: 'STRING', description: 'Telegram support link' }
      },
      required: ['action']
    }
  },
  {
    name: 'get_reports_and_users',
    description: 'Check recent Video Issue Reports submitted by users, top Ads Pop Up clickers, or Surprise button click stats.',
    parameters: {
      type: 'OBJECT',
      properties: {
        section: { type: 'STRING', description: 'reports, ads_clicks, or surprise_clicks' }
      },
      required: ['section']
    }
  }
];

async function executeAdminTool(name, args = {}) {
  switch (name) {
    case 'get_dashboard_stats': {
      const c = adminService.readContent();
      const rawReqs = typeof adminService.getRequests === 'function' ? adminService.getRequests() : [];
      const reqs = Array.isArray(rawReqs) ? rawReqs : (Array.isArray(rawReqs?.requests) ? rawReqs.requests : []);
      const pendingReqs = reqs.filter(r => String(r?.status || 'Pending').toLowerCase() === 'pending').length;
      const adsStats = typeof dbService.getAdsPopupStats === 'function'
        ? await dbService.getAdsPopupStats().catch(() => null)
        : null;
      const surpriseStats = typeof dbService.getSurpriseClickStats === 'function'
        ? await dbService.getSurpriseClickStats().catch(() => null)
        : null;
      return {
        success: true,
        movies: (c.movies || []).length,
        series: (c.series || []).length,
        upcoming: (c.upcoming || []).length,
        liveTv: (c.liveTv || []).length,
        pendingRequests: pendingReqs,
        adsPopupTotalClicks: adsStats?.totalClicks ?? 0,
        adsPopupTodayClicks: adsStats?.todayClicks ?? 0,
        surpriseTotalClicks: surpriseStats?.totalClicks ?? 0,
        surpriseTodayClicks: surpriseStats?.todayClicks ?? 0
      };
    }

    case 'search_catalog': {
      const q = String(args.query || '').trim().toLowerCase();
      const type = String(args.type || 'all').toLowerCase();
      const c = adminService.readContent();
      const results = [];
      if (type === 'all' || type === 'movie') {
        (c.movies || []).filter(m => String(m?.title || '').toLowerCase().includes(q)).slice(0, 10).forEach(m => {
          results.push({ id: m.id, type: 'movie', title: m.title, year: m.year, category: m.category, rating: m.rating || '', poster: m.poster || m.cover || '', subjectId: m.subjectId || '' });
        });
      }
      if (type === 'all' || type === 'series') {
        (c.series || []).filter(s => String(s?.title || '').toLowerCase().includes(q)).slice(0, 10).forEach(s => {
          results.push({ id: s.id, type: 'series', title: s.title, year: s.year, category: s.category, rating: s.rating || '', poster: s.poster || s.cover || '', episodesCount: s.episodesCount || (s.episodes?.length || 0), subjectId: s.subjectId || '' });
        });
      }
      if (type === 'all' || type === 'upcoming') {
        (c.upcoming || []).filter(u => String(u?.title || '').toLowerCase().includes(q)).slice(0, 8).forEach(u => {
          results.push({ id: u.id, type: 'upcoming', title: u.title, releaseDate: u.releaseDate, poster: u.poster || u.cover || '' });
        });
      }
      return { count: results.length, items: results };
    }

    case 'search_moviebox': {
      const q = String(args.query || '').trim();
      if (!q) return { count: 0, items: [] };
      const hasLangHint = /\b(hindi|bangla|bengali|urdu|tamil|telugu|english)\b/i.test(q);
      const searches = hasLangHint
        ? [withTimeout(movieboxService.search(q, 1), 6000, 'MovieBox search').catch(() => [])]
        : [
            withTimeout(movieboxService.search(q, 1), 6000, 'MovieBox search').catch(() => []),
            withTimeout(movieboxService.search(`${q} hindi`, 1), 6000, 'MovieBox Hindi search').catch(() => [])
          ];
      const rawLists = await Promise.all(searches);
      const mergedRaw = [];
      const seenSid = new Set();
      for (const lst of rawLists) {
        for (const it of (Array.isArray(lst) ? lst : [])) {
          const sid = String(it?.subjectId || it?.id || '').trim();
          if (!sid || seenSid.has(sid)) continue;
          seenSid.add(sid);
          mergedRaw.push(it);
        }
      }

      // Filter out irrelevant foreign dubs (Indonesian/Arabic/Russian/French/Spanish/Thai) unless user explicitly searched for them
      const foreignDubRe = /\[(indonesian|arabic|russian|french|spanish|thai|vietnamese|tagalog|filipino|turkish|portuguese|kurdish|persian)\]/i;
      const userAskedForeign = foreignDubRe.test(q);
      const filtered = userAskedForeign ? mergedRaw : mergedRaw.filter(it => !foreignDubRe.test(String(it?.title || '')));
      const finalPool = filtered.length > 0 ? filtered : mergedRaw;

      const c = adminService.readContent();
      const existingIds = new Set([
        ...(c.movies || []).map(x => String(x?.subjectId || x?.id || '')),
        ...(c.series || []).map(x => String(x?.subjectId || x?.id || ''))
      ]);
      const items = finalPool.slice(0, 12).map(it => {
        const sid = String(it.subjectId || it.id || '');
        const t = String(it.title || '');
        const isHindi = /\[hindi\]|\(hindi\)|\bhindi\b/i.test(t);
        const isBangla = /\[bangla\]|\[bengali\]|\bbangla\b|\bbengali\b/i.test(t);
        return {
          subjectId: sid,
          detailPath: it.detailPath || '',
          title: t,
          type: (it.type === 'series' || Number(it.subjectType) === 2) ? 'series' : 'movie',
          year: it.year || (it.releaseDate ? String(it.releaseDate).slice(0, 4) : ''),
          rating: it.rating || it.imdbRatingValue || '',
          poster: it.poster || it.cover?.url || '',
          audioHint: isBangla ? 'Bangla' : (isHindi ? 'Hindi' : 'Original Audio'),
          alreadyInFobsTv: existingIds.has(sid) || existingIds.has(`mb-m-${sid}`) || existingIds.has(`mb-s-${sid}`)
        };
      });
      return { count: items.length, items };
    }

    case 'inspect_moviebox_details': {
      const sid = String(args.subjectId || '').trim();
      const dPath = String(args.detailPath || '').trim();
      const rawTitle = String(args.title || '').trim();
      const isSer = String(args.type || '').toLowerCase() === 'series';
      const cleanTitle = rawTitle.replace(/\[.*?\]|\(.*?\)/g, '').replace(/\s+/g, ' ').trim();

      const [mbDetail, mbStream, tmdbData] = await Promise.all([
        withTimeout(movieboxService.getDetail(sid, dPath), 5000, 'MovieBox detail').catch(() => null),
        withTimeout(movieboxService.resolveMedia(sid, dPath, isSer ? 1 : 0, isSer ? 1 : 0), 5000, 'MovieBox stream').catch(() => null),
        (async () => {
          try {
            const mediaEndpoint = isSer ? 'tv' : 'movie';
            const sr = await axios.get(`https://api.themoviedb.org/3/search/${mediaEndpoint}`, {
              params: { api_key: TMDB_API_KEY, query: cleanTitle, page: 1 },
              timeout: 4000
            });
            const hit = sr.data?.results?.[0];
            if (!hit?.id) return null;
            const dr = await axios.get(`https://api.themoviedb.org/3/${mediaEndpoint}/${hit.id}`, {
              params: { api_key: TMDB_API_KEY },
              timeout: 4000
            });
            const d = dr.data || {};
            return {
              tmdbId: d.id,
              title: isSer ? d.name : d.title,
              year: String(isSer ? (d.first_air_date || '') : (d.release_date || '')).slice(0, 4),
              rating: d.vote_average ? Number(d.vote_average).toFixed(1) : '',
              status: d.status || '',
              tmdbSeasonsCount: isSer ? (d.number_of_seasons || 0) : 0,
              tmdbTotalEpisodes: isSer ? (d.number_of_episodes || 0) : 0,
              tmdbSeasonsBreakdown: isSer && Array.isArray(d.seasons)
                ? d.seasons.filter(s => s.season_number > 0).map(s => ({ season: s.season_number, episodes: s.episode_count }))
                : [],
              genres: Array.isArray(d.genres) ? d.genres.map(g => g.name).join(', ') : '',
              originalLanguage: d.original_language || ''
            };
          } catch (_) { return null; }
        })()
      ]);

      const sub = mbDetail?.subject || mbDetail || {};
      const mbSeasonsRaw = mbDetail?.resource?.seasons || mbDetail?.seasons || [];
      const mbSeasons = Array.isArray(mbSeasonsRaw)
        ? mbSeasonsRaw.map(s => ({ season: s.se || s.seasonNumber || 1, episodes: s.maxEp || s.episodesCount || 0 }))
        : [];
      const mbTotalEpisodes = mbSeasons.reduce((sum, s) => sum + (Number(s.episodes) || 0), 0);
      const dubs = Array.isArray(sub.dubs)
        ? sub.dubs.map(d => d?.lanName || d?.language || d?.name || '').filter(Boolean)
        : [];
      const qualities = Array.isArray(mbStream?.qualities)
        ? mbStream.qualities.map(q => (q?.resolution ? `${q.resolution}p` : (q?.label || q))).filter(Boolean)
        : [];
      const uniqueQualities = [...new Set(qualities)];

      return {
        success: true,
        subjectId: sid,
        detailPath: sub.detailPath || dPath,
        title: sub.title || rawTitle,
        type: isSer ? 'series' : 'movie',
        year: String(sub.releaseDate || '').slice(0, 4) || tmdbData?.year || '',
        rating: sub.imdbRatingValue || tmdbData?.rating || '',
        poster: sub.cover?.url || sub.poster || '',
        country: sub.countryName || '',
        genre: sub.genre || tmdbData?.genres || '',
        audioDubs: dubs.length > 0 ? dubs : [(/\[hindi\]/i.test(rawTitle) ? 'Hindi' : (/\[bangla\]|\[bengali\]/i.test(rawTitle) ? 'Bangla' : 'Original Audio'))],
        availableQualities: uniqueQualities.length > 0 ? uniqueQualities : ['480p', '720p', '1080p'],
        movieboxSeasons: mbSeasons,
        movieboxTotalEpisodes: mbTotalEpisodes,
        tmdb: tmdbData
      };
    }

    case 'import_from_moviebox': {
      const sid = String(args.subjectId || '').trim();
      if (!sid || !/^\d{8,}$/.test(sid)) {
        return {
          success: false,
          error: `Invalid MovieBox subjectId "${sid}". Call search_moviebox first and use the EXACT subjectId returned by MovieBox.`
        };
      }
      const res = await adminService.importFromMovieBox({
        subjectId: sid,
        detailPath: String(args.detailPath || ''),
        title: String(args.title || ''),
        type: args.type === 'series' ? 'series' : 'movie'
      });
      return {
        success: Boolean(res?.success),
        id: res?.item?.id || '',
        title: res?.item?.title || args.title,
        type: res?.item?.type || args.type,
        episodesCount: res?.item?.episodesCount || 0
      };
    }

    case 'delete_media': {
      const id = String(args.id || '').trim();
      const type = String(args.type || 'movie').toLowerCase();
      if (!id) return { success: false, error: 'id is required' };
      if (type === 'series') return adminService.deleteSeries(id);
      if (type === 'upcoming') return adminService.deleteUpcoming(id);
      return adminService.deleteMovie(id);
    }

    case 'sync_coming_soon': {
      return await adminService.syncComingSoonFromMovieBox();
    }

    case 'get_pending_requests': {
      const limit = Math.min(30, parseInt(args.limit, 10) || 15);
      const rawReqs = typeof adminService.getRequests === 'function' ? adminService.getRequests() : [];
      const list = Array.isArray(rawReqs) ? rawReqs : (Array.isArray(rawReqs?.requests) ? rawReqs.requests : []);
      const pending = list
        .filter(r => String(r?.status || 'Pending').toLowerCase() === 'pending')
        .slice(0, limit)
        .map(r => ({
          id: r.id,
          title: r.title,
          type: r.type,
          year: r.year,
          language: r.language,
          userName: r.userName,
          createdAt: r.createdAt
        }));
      return { count: pending.length, requests: pending };
    }

    case 'update_request_status': {
      return adminService.updateRequestStatus(String(args.id || ''), String(args.status || 'Approved'));
    }

    case 'set_running_notice': {
      const text = String(args.text || '').trim();
      if (!text) return { success: false, error: 'Notice text is required' };
      const title = String(args.title || 'নোটিশ').trim();
      const res = await adminService.saveRunningNotice({
        title,
        text,
        message: text,
        active: true,
        enabled: true
      });
      return { success: true, notice: res?.notice || { title, text } };
    }

    case 'update_ads_popup': {
      const current = typeof adminService.getAdsPopupConfig === 'function' ? (adminService.getAdsPopupConfig() || {}) : {};
      const next = {
        ...current,
        ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
        ...(args.intervalMinutes ? { intervalMinutes: Math.max(1, parseInt(args.intervalMinutes, 10)) } : {}),
        ...(args.adUrl ? { adUrl: String(args.adUrl).trim() } : {}),
        ...(args.title ? { title: String(args.title).trim() } : {}),
        ...(args.message ? { message: String(args.message).trim() } : {})
      };
      const saved = adminService.saveAdsPopupConfig(next);
      return { success: true, config: saved?.config || next };
    }

    case 'ai_translate_subtitles': {
      return await adminService.translateAllUploadedSubsToAiBsub({
        itemId: String(args.itemId || ''),
        season: parseInt(args.season, 10) || 0,
        label: 'Bangla (AI BSub)'
      });
    }

    case 'search_subsource': {
      const q = String(args.query || '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
      if (!q) return { success: false, error: 'query is required' };
      const sRes = await axios.post('https://api.subsource.net/v1/movie/search', { query: q }, {
        family: 4,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': 'https://subsource.net/'
        },
        timeout: 7000
      });
      const raw = Array.isArray(sRes.data?.results) ? sRes.data.results : [];
      const wantedType = String(args.type || '').toLowerCase();
      const sorted = wantedType === 'series'
        ? [...raw.filter(r => r.type === 'tvseries' || r.type === 'series'), ...raw.filter(r => r.type === 'movie')]
        : (wantedType === 'movie'
            ? [...raw.filter(r => r.type === 'movie'), ...raw.filter(r => r.type !== 'movie')]
            : raw);
      const top = sorted.slice(0, 4).map(r => ({
        title: r.title,
        type: r.type,
        year: r.releaseYear || r.year || '',
        subtitleCount: r.subtitleCount || 0,
        url: r.link ? `https://subsource.net${r.link.startsWith('/') ? '' : '/'}${r.link}` : ''
      }));
      if (top[0]?.url) {
        const slugMatch = top[0].url.match(/subsource\.net\/(?:subtitles|series|movie)\/([^\/\?#]+)/i);
        if (slugMatch) {
          const slug = slugMatch[1];
          const [bnRes, enRes] = await Promise.all([
            axios.get(`https://api.subsource.net/v1/subtitles/${slug}/bengali`, {
              family: 4, headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://subsource.net/' }, timeout: 5000
            }).catch(() => null),
            axios.get(`https://api.subsource.net/v1/subtitles/${slug}/english`, {
              family: 4, headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://subsource.net/' }, timeout: 5000
            }).catch(() => null)
          ]);
          const bnList = bnRes?.data?.subs || bnRes?.data?.subtitles || bnRes?.data?.data || [];
          const enList = enRes?.data?.subs || enRes?.data?.subtitles || enRes?.data?.data || [];
          top[0].bengaliCount = Array.isArray(bnList) ? bnList.length : 0;
          top[0].englishCount = Array.isArray(enList) ? enList.length : 0;
          if (top[0].bengaliCount > 0) {
            top[0].bengaliTranslators = [...new Set(bnList.map(x => x.uploader_displayname).filter(Boolean))].slice(0, 8);
          }
          if (top[0].englishCount > 0) {
            top[0].englishSamples = enList.slice(0, 5).map(x => ({ release: x.release_info || x.title || '', uploader: x.uploader_displayname || '' }));
          }
        }
      }
      return { success: true, count: top.length, results: top };
    }

    case 'list_subsource_translators': {
      const subtitleService = require('./subtitleService');
      const translators = await subtitleService.listSubsourceTranslators(String(args.url || '').trim());
      return { success: true, count: (translators || []).length, translators: (translators || []).slice(0, 20) };
    }

    case 'import_subsource_subtitle': {
      const res = await adminService.importSubsourceFromUrl({
        itemId: String(args.itemId || ''),
        subjectId: String(args.subjectId || ''),
        subsourceUrl: String(args.subsourceUrl || ''),
        translator: String(args.translator || ''),
        label: String(args.label || 'Bangla (SubSource)'),
        defaultSeason: parseInt(args.defaultSeason, 10) || 1,
        defaultEpisode: parseInt(args.defaultEpisode, 10) || 0,
        isSeries: Boolean(args.isSeries)
      });
      let aiRes = null;
      if (args.autoAiBsub && res?.success) {
        aiRes = await adminService.translateAllUploadedSubsToAiBsub({
          itemId: String(args.itemId || ''),
          subjectId: String(args.subjectId || ''),
          season: parseInt(args.defaultSeason, 10) || 0,
          label: 'Bangla (AI BSub)'
        }).catch(e => ({ success: false, error: e.message }));
      }
      return { success: Boolean(res?.success), importResult: res, aiBsubResult: aiRes };
    }

    case 'upload_subtitle_from_attachment': {
      const uploadId = path.basename(String(args.uploadId || ''));
      const fullPath = path.join(AI_UPLOADS_DIR, uploadId);
      if (!uploadId || !fs.existsSync(fullPath)) {
        return { success: false, error: 'Attached file not found on server. Please re-attach the file.' };
      }
      const isZip = uploadId.toLowerCase().endsWith('.zip');
      let uploadRes;
      if (isZip) {
        const b64 = fs.readFileSync(fullPath).toString('base64');
        uploadRes = adminService.uploadCustomSubtitleZip({
          itemId: String(args.itemId || ''),
          subjectId: String(args.subjectId || ''),
          defaultSeason: parseInt(args.season, 10) || 1,
          defaultEpisode: parseInt(args.episode, 10) || 0,
          label: String(args.label || 'Bangla (FOBS Special)'),
          zipBase64: `data:application/zip;base64,${b64}`,
          isSeries: Boolean(args.isSeries)
        });
      } else {
        const textContent = fs.readFileSync(fullPath, 'utf8');
        uploadRes = {
          success: true,
          subtitle: adminService.uploadCustomSubtitle({
            itemId: String(args.itemId || ''),
            subjectId: String(args.subjectId || ''),
            season: parseInt(args.season, 10) || 0,
            episode: parseInt(args.episode, 10) || 0,
            label: String(args.label || 'Bangla (FOBS Special)'),
            filename: uploadId,
            content: textContent
          })
        };
      }
      let aiRes = null;
      if (args.autoAiBsub && uploadRes?.success !== false) {
        aiRes = await adminService.translateAllUploadedSubsToAiBsub({
          itemId: String(args.itemId || ''),
          subjectId: String(args.subjectId || ''),
          season: parseInt(args.season, 10) || 0,
          label: 'Bangla (AI BSub)'
        }).catch(e => ({ success: false, error: e.message }));
      }
      return { success: true, uploadResult: uploadRes, aiBsubResult: aiRes };
    }

    case 'list_media_subtitles': {
      const itemId = String(args.itemId || '').trim();
      const mapFile = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
      const map = fs.existsSync(mapFile) ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : {};
      let list = Array.isArray(map[itemId]) ? map[itemId] : [];
      const se = parseInt(args.season, 10) || 0;
      const ep = parseInt(args.episode, 10) || 0;
      if (se > 0) list = list.filter(x => Number(x.season) === se);
      if (ep > 0) list = list.filter(x => Number(x.episode) === ep);
      return {
        success: true,
        count: list.length,
        subtitles: list.slice(0, 40).map(s => ({ id: s.id, label: s.label, season: s.season, episode: s.episode, format: s.format, url: s.url }))
      };
    }

    case 'sync_subtitle_offset': {
      const itemId = String(args.itemId || '').trim();
      const subId = String(args.subId || '').trim();
      const se = parseInt(args.season, 10) || 0;
      const ep = parseInt(args.episode, 10) || 0;
      const offsetSeconds = parseFloat(args.offsetSeconds);
      if (!itemId || !Number.isFinite(offsetSeconds) || offsetSeconds === 0) {
        return { success: false, error: 'Valid itemId and non-zero offsetSeconds are required.' };
      }
      const mapFile = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
      const map = fs.existsSync(mapFile) ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : {};
      const list = Array.isArray(map[itemId]) ? map[itemId] : [];
      const targets = list.filter(s => {
        if (!s || !s.url || !s.url.startsWith('/subtitles/')) return false;
        if (subId && String(s.id) !== subId) return false;
        if (se > 0 && Number(s.season) !== se) return false;
        if (ep > 0 && Number(s.episode) !== ep) return false;
        return true;
      });
      if (targets.length === 0) {
        return { success: false, error: 'No matching uploaded/AI BSub subtitle files found to sync.' };
      }
      let shiftedCount = 0;
      for (const t of targets) {
        const p = path.join(__dirname, '..', 'public', t.url.replace(/^\/+/, ''));
        if (fs.existsSync(p)) {
          const orig = fs.readFileSync(p, 'utf8');
          const shifted = shiftSrtOrVttTimestamps(orig, offsetSeconds);
          fs.writeFileSync(p, shifted, 'utf8');
          shiftedCount++;
        }
      }
      // Bump catalog_version so apps fetch fresh shifted subtitles
      try { fs.writeFileSync(path.join(__dirname, '..', 'data', 'catalog_version.txt'), String(Date.now())); } catch (_) {}
      return {
        success: shiftedCount > 0,
        shiftedCount,
        offsetSeconds,
        message: `✅ ${shiftedCount}টি সাবটাইটেল ফাইল ${offsetSeconds > 0 ? '+' : ''}${offsetSeconds}s সিঙ্ক করে সেভ করা হয়েছে!`
      };
    }

    case 'edit_media': {
      const id = String(args.id || '').trim();
      const type = String(args.type || 'movie').toLowerCase();
      const c = adminService.readContent();
      const list = type === 'series' ? (c.series || []) : (c.movies || []);
      const existing = list.find(x => x && String(x.id) === id);
      if (!existing) return { success: false, error: `Media not found: ${id}` };
      const updated = {
        ...existing,
        ...(args.title ? { title: String(args.title).trim() } : {}),
        ...(args.category ? { category: String(args.category).trim() } : {}),
        ...(args.year ? { year: String(args.year).trim() } : {}),
        ...(args.rating ? { rating: String(args.rating).trim() } : {}),
        ...(args.badgeLeft !== undefined ? { badgeLeft: String(args.badgeLeft) } : {}),
        ...(args.badgeRight !== undefined ? { badgeRight: String(args.badgeRight) } : {}),
        ...(args.poster ? { poster: String(args.poster).trim(), cover: String(args.poster).trim() } : {}),
        ...(typeof args.isFeatured === 'boolean' ? { isFeatured: args.isFeatured } : {}),
        ...(typeof args.hasBanglaSub === 'boolean' ? { hasBanglaSub: args.hasBanglaSub } : {})
      };
      const saved = type === 'series' ? adminService.saveSeries(updated) : adminService.saveMovie(updated);
      return { success: true, item: { id: updated.id, title: updated.title, category: updated.category, badgeLeft: updated.badgeLeft, badgeRight: updated.badgeRight }, saved: Boolean(saved) };
    }

    case 'manage_ongoing': {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const items = typeof adminService.getOngoingItems === 'function' ? (adminService.getOngoingItems() || []) : [];
        return { success: true, count: items.length, items: items.slice(0, 25).map(x => ({ id: x.id, title: x.title, category: x.category })) };
      }
      const id = String(args.id || '').trim();
      if (!id) return { success: false, error: 'Series id is required' };
      const current = typeof adminService.getOngoingRankings === 'function' ? (adminService.getOngoingRankings() || []) : [];
      const ids = Array.isArray(current) ? current.map(x => (typeof x === 'string' ? x : x?.id)).filter(Boolean) : [];
      if (action === 'add') {
        const next = [id, ...ids.filter(x => String(x) !== id)];
        adminService.saveOngoingRankings(next);
        return { success: true, message: `Added ${id} to Ongoing`, count: next.length };
      }
      if (action === 'complete') {
        const next = ids.filter(x => String(x) !== id);
        adminService.saveOngoingRankings(next);
        if (args.category) {
          const c = adminService.readContent();
          const ser = (c.series || []).find(s => s && String(s.id) === id);
          if (ser) adminService.saveSeries({ ...ser, category: String(args.category).trim(), isOngoing: false, ongoingStatus: 'Completed' });
        }
        return { success: true, message: `Marked ${id} as Completed & removed from Ongoing`, remaining: next.length };
      }
      return { success: false, error: 'Invalid ongoing action' };
    }

    case 'manage_trending': {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const cur = typeof adminService.getCuratedTrending === 'function' ? adminService.getCuratedTrending() : {};
        return { success: true, trending: cur };
      }
      const id = String(args.id || '').trim();
      const cat = String(args.category || 'movies').toLowerCase();
      const rank = Math.max(1, Math.min(30, parseInt(args.rank, 10) || 1));
      if (!id) return { success: false, error: 'Media id is required' };
      adminService.insertIntoCuratedTrending(id, cat, rank);
      return { success: true, message: `Ranked ${id} at #${rank} in ${cat} Trending` };
    }

    case 'manage_coming_soon': {
      const action = String(args.action || 'bookings').toLowerCase();
      if (action === 'bookings') {
        const detail = await dbService.getMediaBookingsDetailed(String(args.id || ''));
        return { success: true, id: args.id, ...detail };
      }
      if (action === 'release') {
        const id = String(args.id || '').trim();
        const list = adminService.getUpcoming() || [];
        const item = list.find(u => u && String(u.id) === id);
        if (!item) return { success: false, error: 'Coming Soon item not found' };
        const detail = await dbService.getMediaBookingsDetailed(id);
        let notified = 0;
        for (const u of (detail.users || [])) {
          await dbService.sendUserAlert({
            userId: u.userId || '',
            userEmail: u.userEmail || '',
            deviceId: u.deviceId || '',
            title: `🎉 Released: ${item.title}`,
            message: `${item.title} এখন FOBS TV-তে রিলিজ হয়ে গেছে! এখনই দেখুন।`,
            type: 'release'
          }).catch(() => {});
          notified++;
        }
        adminService.deleteUpcoming(id);
        return { success: true, title: item.title, notifiedUsers: notified, message: `${item.title} Released হিসেবে মার্ক করা হয়েছে এবং ${notified} জন বুকিং ইউজারকে নোটিফাই করা হয়েছে!` };
      }
      if (action === 'add' || action === 'edit') {
        const saved = adminService.saveUpcoming({
          id: args.id || undefined,
          title: args.title || 'Untitled',
          mediaType: args.mediaType || 'movie',
          type: args.mediaType || 'movie',
          releaseDate: args.releaseDate || 'Coming Soon',
          badgeLeft: args.badgeLeft || 'Coming Soon',
          badgeRight: args.badgeRight || '2026',
          poster: args.poster || ''
        });
        return { success: true, item: saved };
      }
      return { success: false, error: 'Invalid coming soon action' };
    }

    case 'manage_popup_notice': {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const res = adminService.getNotifications();
        const list = Array.isArray(res?.notifications) ? res.notifications : [];
        return { success: true, count: list.length, notices: list.slice(0, 10).map(n => ({ id: n.id, title: n.title, message: n.message, active: n.active })) };
      }
      if (action === 'create') {
        const res = adminService.saveNotification({
          title: String(args.title || 'FOBS TV Notice'),
          message: String(args.message || ''),
          type: args.type || 'info',
          active: true
        });
        return { success: true, notice: res?.notification || res };
      }
      if (action === 'delete') {
        return adminService.deleteNotification(String(args.id || ''));
      }
      return { success: false, error: 'Invalid popup notice action' };
    }

    case 'manage_live_tv': {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const c = adminService.readContent();
        const list = c.liveTv || [];
        return { success: true, count: list.length, sample: list.slice(0, 15).map(ch => ({ id: ch.id, name: ch.name, category: ch.category })) };
      }
      if (action === 'add') {
        const saved = adminService.saveChannel({
          name: String(args.name || '').trim(),
          title: String(args.name || '').trim(),
          category: String(args.category || 'Bangladesh').trim(),
          streamUrl: String(args.streamUrl || '').trim(),
          logo: String(args.logo || '').trim(),
          streamType: 'hls'
        });
        return { success: true, channel: saved };
      }
      if (action === 'delete') {
        return adminService.deleteChannel(String(args.id || ''));
      }
      return { success: false, error: 'Invalid live tv action' };
    }

    case 'manage_fobs_special': {
      const action = String(args.action || 'list').toLowerCase();
      const cur = typeof adminService.getSpecialSections === 'function' ? adminService.getSpecialSections() : {};
      const ids = Array.isArray(cur?.fobsSpecialIds) ? [...cur.fobsSpecialIds] : [];
      if (action === 'list') return { success: true, count: ids.length, ids: ids.slice(0, 25) };
      const id = String(args.id || '').trim();
      if (!id) return { success: false, error: 'Media id is required' };
      const next = action === 'remove' ? ids.filter(x => String(x) !== id) : [id, ...ids.filter(x => String(x) !== id)];
      if (typeof adminService.saveSpecialSections === 'function') {
        adminService.saveSpecialSections({
          banglaSubtitle: cur?.banglaSubtitleIds || [],
          fobsSpecial: next,
          badges: cur?.badges || {}
        });
      }
      return { success: true, action, id, totalFobsSpecial: next.length };
    }

    case 'manage_app_control': {
      const action = String(args.action || 'get').toLowerCase();
      if (action === 'get') {
        return adminService.getAppSettings();
      }
      const settings = {};
      const appUpdate = {};
      if (typeof args.maintenanceMode === 'boolean') settings.maintenanceMode = args.maintenanceMode;
      if (args.maintenanceMessage !== undefined) settings.maintenanceMessage = String(args.maintenanceMessage);
      if (args.officialApkUrl) settings.officialApkUrl = String(args.officialApkUrl);
      if (args.supportTelegram) settings.supportTelegram = String(args.supportTelegram);
      if (typeof args.forceUpdate === 'boolean') appUpdate.forceUpdate = args.forceUpdate;
      if (args.latestVersion) appUpdate.latestVersion = String(args.latestVersion);
      return adminService.saveAppSettings({
        appUpdate: Object.keys(appUpdate).length ? appUpdate : undefined,
        settings: Object.keys(settings).length ? settings : undefined
      });
    }

    case 'get_reports_and_users': {
      const section = String(args.section || 'reports').toLowerCase();
      if (section === 'ads_clicks') {
        const st = await dbService.getAdsPopupStats().catch(() => ({}));
        return { success: true, totalClicks: st.totalClicks || 0, todayClicks: st.todayClicks || 0, uniqueUsers: st.uniqueUsers || 0, topUsers: (st.groupedUsers || []).slice(0, 10) };
      }
      if (section === 'surprise_clicks') {
        const st = await dbService.getSurpriseClickStats().catch(() => ({}));
        return { success: true, totalClicks: st.totalClicks || 0, todayClicks: st.todayClicks || 0, recent: (st.clicks || []).slice(0, 10) };
      }
      const reps = typeof dbService.getVideoReports === 'function' ? await dbService.getVideoReports().catch(() => []) : [];
      return { success: true, count: (reps || []).length, reports: (reps || []).slice(0, 12) };
    }

    default:
      return { success: false, error: `Unknown tool: ${name}` };
  }
}

async function callGemini(contents, { allowTools = true, timeoutMs = 12000 } = {}) {
  const apiKey = readEnvFallback('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server .env');
  }
  const primaryModel = readEnvFallback('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  // Only fast, verified non-thinking flash-lite models — never fall back to slow/timing-out gemini-flash-latest!
  const modelsToTry = [...new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'])];

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 }
      };
      if (allowTools) {
        body.tools = [{ functionDeclarations: TOOL_DECLARATIONS }];
      }
      const res = await axios.post(url, body, {
        timeout: timeoutMs,
        httpsAgent: geminiKeepAliveAgent
      });
      return res.data;
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      if (status && status !== 404 && status !== 429 && status !== 503 && status !== 500) {
        throw new Error(err.response?.data?.error?.message || err.message);
      }
    }
  }
  throw new Error(lastErr?.response?.data?.error?.message || lastErr?.message || 'Gemini API request failed');
}

async function chatWithAdminAI({ message, history = [], attachments = [] } = {}) {
  const startedAt = Date.now();
  const TOTAL_DEADLINE_MS = 28000;
  const userText = String(message || '').trim();
  const attList = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
  if (!userText && attList.length === 0) throw new Error('Message or file attachment is required');

  const persisted = readChatHistory();
  // Prefer server-persisted history so toolSummary (real IDs) is NEVER lost when client sends stripped history!
  const baseHistory = persisted.length > 0 ? persisted : (Array.isArray(history) ? history : []);
  const lastModelMsg = [...baseHistory].reverse().find(h => h && h.role === 'model');
  const lastModelText = String(lastModelMsg?.text || '');

  const contents = [];
  for (const h of baseHistory.slice(-10)) {
    if (!h || !h.text) continue;
    let txt = String(h.text).slice(0, 1200);
    if (h.role === 'model' && h.toolSummary) {
      txt += `\n[Verified data: ${String(h.toolSummary).slice(0, 700)}]`;
    }
    contents.push({
      role: h.role === 'model' ? 'model' : 'user',
      parts: [{ text: txt }]
    });
  }

  // Build multimodal user turn parts (text + inline images + saved subtitle/zip/text attachments)
  const userParts = [];
  const savedAttachmentMeta = [];
  let extraFileContext = '';

  for (const att of attList) {
    if (!att || !att.dataBase64) continue;
    const name = String(att.name || 'file');
    const mime = String(att.mimeType || 'application/octet-stream');
    const cleanB64 = String(att.dataBase64).replace(/^data:[^;]+;base64,/, '');

    if (/^image\//i.test(mime)) {
      userParts.push({ inlineData: { mimeType: mime, data: cleanB64 } });
      savedAttachmentMeta.push({ name, mimeType: mime, isImage: true, previewUrl: `data:${mime};base64,${cleanB64.slice(0, 200000)}` });
      extraFileContext += `\n[Attached Image: ${name} (${mime})]`;
    } else {
      const saved = saveAiUploadTemp(name, mime, cleanB64);
      if (saved) {
        savedAttachmentMeta.push({ name: saved.name, mimeType: mime, uploadId: saved.uploadId, size: saved.size, isImage: false });
        const isTextLike = /\.(txt|json|csv|srt|vtt|log|md)$/i.test(name) || /^text\//i.test(mime);
        let previewSnippet = '';
        if (isTextLike && saved.size < 200000) {
          try {
            previewSnippet = fs.readFileSync(saved.fullPath, 'utf8').slice(0, 4000);
          } catch (_) {}
        }
        extraFileContext += `\n[Attached File: name="${saved.name}", uploadId="${saved.uploadId}", size=${saved.size} bytes, mime="${mime}"]`;
        if (previewSnippet && !/\.(srt|vtt)$/i.test(name)) {
          extraFileContext += `\n--- File Content Preview ---\n${previewSnippet}\n--- End Preview ---`;
        }
      }
    }
  }

  const combinedPrompt = `${userText || 'এই অ্যাটাচ করা ছবি/ফাইলটি দেখো এবং কী করতে হবে বলো।'}${extraFileContext}`.trim();
  userParts.unshift({ text: combinedPrompt });
  contents.push({ role: 'user', parts: userParts });

  const actionsExecuted = [];
  const toolSummaryParts = [];
  const mediaCardsMap = new Map();
  let finalReply = '';

  const collectMediaCard = (obj) => {
    if (!obj || !obj.poster || !obj.title) return;
    const key = String(obj.subjectId || obj.id || obj.title).toLowerCase();
    if (!mediaCardsMap.has(key) && mediaCardsMap.size < 6) {
      mediaCardsMap.set(key, {
        title: obj.title,
        poster: obj.poster,
        year: obj.year || '',
        type: obj.type || 'movie',
        rating: obj.rating || '',
        audio: Array.isArray(obj.audioDubs) ? obj.audioDubs.join(', ') : (obj.audioHint || '')
      });
    }
  };

  // Up to 4 fast turns with parallel tool execution + total deadline
  for (let step = 0; step < 4; step++) {
    const elapsed = Date.now() - startedAt;
    if (step > 0 && elapsed > TOTAL_DEADLINE_MS) {
      break;
    }
    const perCallTimeout = Math.max(5000, Math.min(12000, TOTAL_DEADLINE_MS - elapsed + 4000));
    const data = await callGemini(contents, { allowTools: true, timeoutMs: perCallTimeout });
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const fnCalls = parts.filter(p => p && p.functionCall);

    if (fnCalls.length === 0) {
      finalReply = parts.map(p => (p && !p.thought ? (p.text || '') : '')).join('\n').trim();
      break;
    }

    contents.push({ role: 'model', parts });

    // Execute all tool calls in this turn IN PARALLEL with hard confirmation guard & per-tool timeout
    const responseParts = await Promise.all(fnCalls.map(async (fcPart) => {
      const fnName = fcPart.functionCall.name;
      const fnArgs = fcPart.functionCall.args || {};
      let toolResult;

      if (isWriteToolCall(fnName, fnArgs) && !isExplicitConfirmation(userText, lastModelText, fnName)) {
        toolResult = {
          success: false,
          blockedByGuard: true,
          error: 'CONFIRMATION_REQUIRED: User did not explicitly confirm this write/delete/sync action. Show exact details clearly in Bengali and ask for confirmation first.'
        };
      } else {
        try {
          const toolTimeout = HEAVY_TOOLS.has(fnName) ? 25000 : 10000;
          toolResult = await withTimeout(executeAdminTool(fnName, fnArgs), toolTimeout, fnName);
        } catch (toolErr) {
          toolResult = { success: false, error: toolErr.message };
        }
      }

      if (fnName === 'inspect_moviebox_details' && toolResult?.poster) {
        collectMediaCard(toolResult);
      } else if ((fnName === 'search_moviebox' || fnName === 'search_catalog') && Array.isArray(toolResult?.items)) {
        toolResult.items.slice(0, 4).forEach(collectMediaCard);
      }

      actionsExecuted.push({
        tool: fnName,
        args: fnArgs,
        ok: toolResult?.success !== false,
        ...(toolResult?.blockedByGuard ? { blocked: true } : {}),
        ...(toolResult?.success === false && toolResult?.error ? { error: String(toolResult.error).slice(0, 140) } : {})
      });
      const summary = buildCompactToolSummary(fnName, fnArgs, toolResult);
      if (summary) toolSummaryParts.push(summary);

      return {
        functionResponse: {
          name: fnName,
          response: { result: toolResult }
        }
      };
    }));

    contents.push({ role: 'user', parts: responseParts });
  }

  // If loop hit step/deadline cap after running tools with no final text, do 1 fast summary-only call (no tools)
  if (!finalReply && actionsExecuted.length > 0) {
    try {
      const sumData = await callGemini([
        ...contents,
        { role: 'user', parts: [{ text: 'Summarize the exact tool results above clearly in concise Bengali. Do not claim anything succeeded if it failed or was blocked.' }] }
      ], { allowTools: false, timeoutMs: 8000 });
      finalReply = (sumData?.candidates?.[0]?.content?.parts || [])
        .map(p => (p && !p.thought ? (p.text || '') : ''))
        .join('\n').trim();
    } catch (_) {}
  }

  const replyText = finalReply || (
    actionsExecuted.length
      ? actionsExecuted.map(a => `${a.ok ? '✅' : '⚠️'} ${a.tool}${a.error ? `: ${a.error}` : ''}`).join('\n')
      : 'দুঃখিত, এই মুহূর্তে উত্তর তৈরি করতে পারিনি। আরেকবার চেষ্টা করুন।'
  );
  const mediaCards = Array.from(mediaCardsMap.values());
  const nowIso = new Date().toISOString();
  const historyUserText = userText || (savedAttachmentMeta.length ? `📎 ${savedAttachmentMeta.map(a => a.name).join(', ')}` : '');
  persisted.push({
    role: 'user',
    text: historyUserText,
    attachments: savedAttachmentMeta.map(a => ({ name: a.name, isImage: a.isImage, uploadId: a.uploadId || '' })),
    ts: nowIso
  });
  persisted.push({
    role: 'model',
    text: replyText,
    actions: actionsExecuted,
    toolSummary: toolSummaryParts.join(' | ').slice(0, 900),
    mediaCards,
    ts: nowIso
  });
  writeChatHistory(persisted);

  return {
    success: true,
    reply: replyText,
    actionsExecuted,
    mediaCards,
    elapsedMs: Date.now() - startedAt,
    history: persisted.slice(-50)
  };
}

module.exports = { chatWithAdminAI, readChatHistory, clearChatHistory };
