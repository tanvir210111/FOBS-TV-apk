/**
 * FOBS TV Admin AI Assistant (Powered by Google Gemini Function Calling)
 * Allows the Admin to control FOBS TV in Bengali, Banglish, or English:
 * Search & Import from MovieBox, Delete Media, Sync/Release Coming Soon,
 * Approve/Reject User Requests, Update Running Notice, Configure Ads Pop Up,
 * AI Translate Subtitles (AI BSub), and Check Live Stats.
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const adminService = require('./adminService');
const movieboxService = require('./movieboxService');
const dbService = require('./dbService');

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

const SYSTEM_INSTRUCTION = `You are FOBS AI Assistant — the built-in autonomous Admin Assistant inside the FOBS TV Master Control Panel.
You help the FOBS TV owner manage their entire streaming platform directly using the provided tools.

Rules:
1. Reply concisely in friendly Bengali / Banglish (matching the user's language).
2. Whenever the user asks to perform an action (stats, search, import, delete, sync coming soon, approve/reject requests, update notice, update ads popup, AI translate subtitles), CALL THE APPROPRIATE TOOL immediately instead of saying you cannot do it.
3. For importing a movie or series by name: first call search_moviebox to get the exact subjectId, detailPath, title, and type, then call import_from_moviebox (if there is an obvious top match, import it right away; if multiple distinct languages exist like Hindi vs Original and user didn't specify, import the best match or list top 3 clearly).
4. For deleting a movie/series by name: first call search_catalog to find its exact id and type, then call delete_media.
5. Never invent numbers or claim an action succeeded unless the tool actually returned success.
6. Keep answers short, structured, and easy to read with bullet points.`;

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
    description: 'Search MovieBox live catalog to find movies or series to import into FOBS TV.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Movie or series title to search on MovieBox' }
      },
      required: ['query']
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
          results.push({ id: m.id, type: 'movie', title: m.title, year: m.year, category: m.category, subjectId: m.subjectId || '' });
        });
      }
      if (type === 'all' || type === 'series') {
        (c.series || []).filter(s => String(s?.title || '').toLowerCase().includes(q)).slice(0, 10).forEach(s => {
          results.push({ id: s.id, type: 'series', title: s.title, year: s.year, category: s.category, episodesCount: s.episodesCount || (s.episodes?.length || 0), subjectId: s.subjectId || '' });
        });
      }
      if (type === 'all' || type === 'upcoming') {
        (c.upcoming || []).filter(u => String(u?.title || '').toLowerCase().includes(q)).slice(0, 8).forEach(u => {
          results.push({ id: u.id, type: 'upcoming', title: u.title, releaseDate: u.releaseDate });
        });
      }
      return { count: results.length, items: results };
    }

    case 'search_moviebox': {
      const q = String(args.query || '').trim();
      if (!q) return { count: 0, items: [] };
      const raw = await movieboxService.search(q, 1).catch(() => []);
      const items = (Array.isArray(raw) ? raw : []).slice(0, 8).map(it => ({
        subjectId: String(it.subjectId || it.id || ''),
        detailPath: it.detailPath || '',
        title: it.title || '',
        type: (it.type === 'series' || Number(it.subjectType) === 2) ? 'series' : 'movie',
        year: it.year || (it.releaseDate ? String(it.releaseDate).slice(0, 4) : ''),
        rating: it.rating || it.imdbRatingValue || ''
      }));
      return { count: items.length, items };
    }

    case 'import_from_moviebox': {
      const res = await adminService.importFromMovieBox({
        subjectId: String(args.subjectId || ''),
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

    default:
      return { success: false, error: `Unknown tool: ${name}` };
  }
}

async function callGemini(contents) {
  const apiKey = readEnvFallback('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server .env');
  }
  const primaryModel = readEnvFallback('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  const modelsToTry = [...new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-flash-latest'])];

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await axios.post(url, {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 1024 }
      }, { timeout: 25000 });
      return res.data;
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      if (status && status !== 404 && status !== 429 && status !== 503) {
        throw new Error(err.response?.data?.error?.message || err.message);
      }
    }
  }
  throw new Error(lastErr?.response?.data?.error?.message || lastErr?.message || 'Gemini API request failed');
}

async function chatWithAdminAI({ message, history = [] } = {}) {
  const userText = String(message || '').trim();
  if (!userText) throw new Error('Message is required');

  const contents = [];
  if (Array.isArray(history)) {
    for (const h of history.slice(-10)) {
      if (!h || !h.text) continue;
      contents.push({
        role: h.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(h.text).slice(0, 2000) }]
      });
    }
  }
  contents.push({ role: 'user', parts: [{ text: userText }] });

  const actionsExecuted = [];
  let finalReply = '';

  // Allow up to 4 sequential tool-calling turns (e.g. search -> import -> reply)
  for (let step = 0; step < 4; step++) {
    const data = await callGemini(contents);
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const fnCalls = parts.filter(p => p && p.functionCall);

    if (fnCalls.length === 0) {
      finalReply = parts.map(p => p.text || '').join('\n').trim();
      break;
    }

    // Push model's functionCall turn
    contents.push({ role: 'model', parts });

    // Execute every requested tool and collect functionResponses
    const responseParts = [];
    for (const fcPart of fnCalls) {
      const fnName = fcPart.functionCall.name;
      const fnArgs = fcPart.functionCall.args || {};
      let toolResult;
      try {
        toolResult = await executeAdminTool(fnName, fnArgs);
      } catch (toolErr) {
        toolResult = { success: false, error: toolErr.message };
      }
      actionsExecuted.push({ tool: fnName, args: fnArgs, ok: toolResult?.success !== false });
      responseParts.push({
        functionResponse: {
          name: fnName,
          response: { result: toolResult }
        }
      });
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    success: true,
    reply: finalReply || 'কাজটি সম্পন্ন হয়েছে।',
    actionsExecuted
  };
}

module.exports = { chatWithAdminAI };
