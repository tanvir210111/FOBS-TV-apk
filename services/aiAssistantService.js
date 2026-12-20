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
