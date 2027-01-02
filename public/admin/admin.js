/**
 * FOBS TV — v3.3.5 Master Control Center Client
 * Handles full administration: permanent catalog, v3.3.5 audience, video reports, popups, and community.
 */

const API_BASE = '';
let authToken = sessionStorage.getItem('fobs_admin_jwt') || localStorage.getItem('fobs_admin_jwt') || '';

// App State
const state = {
  activeTab: 'overview',
  stats: {},
  movies: [],
  series: [],
  channels: [],
  reports: [],
  announcements: [],
  runningNotices: [],
  comments: [],
  users: [],
  requests: [],
  currentEpisodesStudio: null,
  activeSeasonIndex: 0,
  ongoingItems: []
};

// ============================================================
// INITIALIZATION & AUTHENTICATION
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  setupNavigation();
});

function initAuth() {
  const loginForm = document.getElementById('login-form');
  const togglePwdBtn = document.getElementById('btn-toggle-pwd');
  const pwdInput = document.getElementById('admin-password');

  if (togglePwdBtn && pwdInput) {
    togglePwdBtn.addEventListener('click', () => {
      const isPwd = pwdInput.type === 'password';
      pwdInput.type = isPwd ? 'text' : 'password';
      togglePwdBtn.innerHTML = isPwd ? '<i class="fa-regular fa-eye-slash"></i>' : '<i class="fa-regular fa-eye"></i>';
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pwd = pwdInput.value.trim();
      const errEl = document.getElementById('login-error');
      errEl.innerText = '';

      try {
        const res = await fetch(`${API_BASE}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pwd })
        });
        const data = await res.json();
        if (data.success && data.token) {
          authToken = data.token;
          sessionStorage.setItem('fobs_admin_jwt', authToken);
          localStorage.setItem('fobs_admin_jwt', authToken);
          showApp();
        } else {
          errEl.innerText = data.error || 'Invalid password. Access denied.';
        }
      } catch (err) {
        errEl.innerText = 'Server error or network failure.';
      }
    });
  }

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      authToken = '';
      sessionStorage.removeItem('fobs_admin_jwt');
      localStorage.removeItem('fobs_admin_jwt');
      location.reload();
    });
  }

  // Auto-login immediately if token exists (instant UI, verify JWT in background via 0ms /api/admin/verify)
  if (authToken) {
    showApp();
    verifySession();
  }
}

async function verifySession() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/verify`);
    if (!res.ok) {
      document.getElementById('login-modal').classList.add('active');
      document.getElementById('app').style.display = 'none';
    }
  } catch (e) {
    // Only kick to login on explicit 401/403 (handled inside authFetch), not on transient network hiccups
  }
}

function showApp() {
  document.getElementById('login-modal').classList.remove('active');
  document.getElementById('app').style.display = 'flex';
  let initialHash = (window.location.hash || '').replace('#', '').trim();
  if (initialHash === 'running_notices') initialHash = 'running-notices';
  const validTabs = [
    'overview', 'movies', 'series', 'livetv', 'reports', 'announcements',
    'running-notices', 'comments', 'users', 'requests', 'importer',
    'appcontrol', 'ai-assistant', 'latest-mb', 'official-mb', 'mb-home-feed', 'sub-sync-logs', 'organize', 'curator',
    'ongoing', 'upcoming', 'bangla-subtitle', 'fobs-special',
    'hdhub4u-feed', 'hdhub4u-extractor',
    'rtally-feed', 'kdramasmaza-feed', 'surprise-clicks', 'ads-popup', 'server-maintenance'
  ];
  if (initialHash && validTabs.includes(initialHash)) {
    switchAdminTab(initialHash);
  } else {
    loadDashboardData();
  }
}

function authHeaders(headers = {}) {
  return {
    ...headers,
    'Authorization': `Bearer ${authToken}`
  };
}

async function authFetch(url, options = {}) {
  const headers = authHeaders(options.headers || {});
  if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  options.headers = headers;
  const res = await fetch(url, options);
  if (res.status === 401 || res.status === 403) {
    authToken = '';
    sessionStorage.removeItem('fobs_admin_jwt');
    localStorage.removeItem('fobs_admin_jwt');
    document.getElementById('login-modal').classList.add('active');
    document.getElementById('app').style.display = 'none';
    throw new Error('Unauthorized');
  }
  return res;
}

// ============================================================
// NAVIGATION & TAB SWITCHING
// ============================================================

function setupNavigation() {
  const navItems = document.querySelectorAll('.sidebar-nav .nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const tab = item.getAttribute('data-tab');
      if (tab) {
        if (window.location.hash !== `#${tab}`) {
          window.location.hash = tab;
        }
        switchAdminTab(tab);
      }
    });
  });

  window.addEventListener('hashchange', () => {
    const hash = (window.location.hash || '').replace('#', '').trim();
    if (hash && hash !== state.activeTab) {
      switchAdminTab(hash);
    }
  });

  const sidebarToggle = document.getElementById('sidebar-toggle');
  const sidebarClose = document.getElementById('sidebar-close');
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');

  function openSidebarMobile() {
    if (sidebar) sidebar.classList.add('open');
    if (sidebarBackdrop) sidebarBackdrop.classList.add('active');
    document.body.classList.add('sidebar-open-locked');
  }

  function closeSidebarMobile() {
    if (sidebar) sidebar.classList.remove('open');
    if (sidebarBackdrop) sidebarBackdrop.classList.remove('active');
    document.body.classList.remove('sidebar-open-locked');
  }
  window.openSidebarMobile = openSidebarMobile;
  window.closeSidebarMobile = closeSidebarMobile;

  if (sidebarToggle) {
    sidebarToggle.addEventListener('click', openSidebarMobile);
  }
  if (sidebarClose) {
    sidebarClose.addEventListener('click', closeSidebarMobile);
  }
}

function filterAdminSidebarMenu(query) {
  const q = String(query || '').trim().toLowerCase();
  const nav = document.querySelector('.sidebar-nav');
  if (!nav) return;
  const items = nav.querySelectorAll('.nav-item');
  items.forEach(item => {
    const label = (item.textContent || '').toLowerCase();
    const tab = (item.getAttribute('data-tab') || '').toLowerCase();
    const match = !q || label.includes(q) || tab.includes(q);
    item.style.display = match ? '' : 'none';
  });
  const sections = nav.querySelectorAll('.nav-section-label');
  sections.forEach(sec => {
    let next = sec.nextElementSibling;
    let hasVisible = false;
    while (next && !next.classList.contains('nav-section-label')) {
      if (next.classList.contains('nav-item') && next.style.display !== 'none') {
        hasVisible = true;
        break;
      }
      next = next.nextElementSibling;
    }
    sec.style.display = (!q || hasVisible) ? '' : 'none';
  });
}
window.filterAdminSidebarMenu = filterAdminSidebarMenu;

function switchAdminTab(tabName) {
  if (tabName === 'mb-home-feed') tabName = 'latest-mb';
  state.activeTab = tabName;
  if (window.location.hash !== `#${tabName}`) {
    history.replaceState(null, '', `#${tabName}`);
  }

  // Close mobile sidebar
  if (typeof closeSidebarMobile === 'function') {
    closeSidebarMobile();
  } else {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.remove('open');
  }

  // Update nav highlight
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('data-tab') === tabName);
  });

  // Update mobile bottom dock highlight
  document.querySelectorAll('.mobile-bottom-dock .dock-btn[data-dock-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-dock-tab') === tabName);
  });

  // Update tabs display
  document.querySelectorAll('.tab-content').forEach(el => {
    el.classList.toggle('active', el.id === `tab-${tabName}`);
  });

  if (window.innerWidth <= 768) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Update topbar title
  const titleEl = document.getElementById('page-title');
  const subEl = document.getElementById('page-subtitle');
  const titles = {
    overview: { title: 'Dashboard Overview', sub: 'Real-time FOBS TV v3.3.5 System Status & Streaming Network' },
    movies: { title: 'Movies Management', sub: 'Manage permanent catalog, fast CDN streams, and audio dubbing' },
    series: { title: 'Series & TV Studio', sub: 'Manage seasons, episode streams, and subtitles' },
    livetv: { title: 'Live TV Channels', sub: 'Manage regional, sports, and international streaming channels' },
    reports: { title: 'Video Issue Reports & Diagnostics', sub: 'Live player stream issue reports submitted by viewers' },
    announcements: { title: 'Popup Notices & Polls', sub: 'Create popup notices (likes, dislikes & comments) or interactive polls (votes & comments)' },
    'running-notices': { title: 'রানিং নোটিশ (Running Notice)', sub: 'অ্যাপের শীর্ষে লাইভ নোটিশ বার ও বিস্তারিত পপআপ নিয়ন্ত্রণ' },
    comments: { title: 'User Comments & Community', sub: 'Moderate viewer comments across movies and series' },
    users: { title: 'v3.3.5 Verified Audience', sub: 'Active devices and registered members running FOBS TV v3.3.5' },
    requests: { title: 'User Requests & Pre-Bookings', sub: 'Viewer submitted requests for movies and series' },
    'ai-assistant': { title: 'FOBS AI Assistant', sub: 'Full Admin & Live App Control — Inspects MovieBox + TMDB details & asks confirmation before any change' },
    'latest-mb': { title: 'Latest MovieBox Add', sub: 'Real-time monitor of latest titles, new ongoing episodes & new dubbing on MovieBox' },
    'official-mb': { title: 'Official MovieBox (officialmoviebox.com)', sub: 'Browse the full Official MovieBox catalog — click any Movie or Series for instant 1-Click Auto-Detect Import' },
    'mb-home-feed': { title: 'MovieBox Latest Feed', sub: 'Live Official MovieBox Home Banner, Trending, Recently Added & BD Releases (1-Click Import)' },
    'hdhub4u-feed': { title: 'Latest HDHub4u TV Feed', sub: 'Auto-synced Bollywood, Hollywood, South & Web Series from HDHub4u TV (1-Click Import)' },
    'hdhub4u-extractor': { title: 'HDHub4u TV Link Extractor', sub: 'Paste any hdplay4u.tv movie/series link or IMDb ID for instant 1-Click Import' },
    'rtally-feed': { title: 'Rtally Latest Feed', sub: 'Auto-renewing HubCloud / VCloud movies & series from rtally.site (1-Click Import)' },
    'kdramasmaza-feed': { title: 'KDramas Maza Feed', sub: 'Hindi & Urdu dubbed Korean, Turkish & Chinese dramas from kdramasmaza.net (1-Click Import & Sync)' },
    'surprise-clicks': { title: 'Surprise Clicks Tracker', sub: 'Monitor viewer clicks on the Click For Surprise button across Mobile, TV & PC' },
    'ads-popup': { title: 'Ads Pop Up Manager', sub: 'Configure mandatory click-to-close ads popup (repeats every 20m & on app entry)' },
    'server-maintenance': { title: 'Server Off / Maintenance Notice', sub: 'Block app with non-dismissible server notice & track Notify Me clicks' },
    'sub-sync-logs': { title: 'Auto & Manual Sync Logs', sub: 'See which user synced which drama/movie and exact seconds shifted' },
    importer: { title: 'MovieBox 1-Click Importer', sub: 'Import trending titles with auto-renewing streams' },
    curator: { title: 'Top 30 Trending & Ranking Curator', sub: 'Manually sort and rank Top 30 Movies, Series, Anime & Home Screen in FOBS TV' },
    organize: { title: 'App Layout & Categories', sub: 'Dynamically control, reorder and customize homepage sections and categories' },
    ongoing: { title: 'Ongoing Series & Movies Manager', sub: 'Curate, rank, and organize the official Ongoing section on the FOBS TV homepage' },
    upcoming: { title: 'Coming Soon Manager', sub: 'Add, edit, and delete Upcoming / Coming Soon movies and series in FOBS TV' },
    'bangla-subtitle': { title: 'Bangla Subtitle Studio', sub: 'Curate and upload official Bangla subtitles across movies and series' },
    'fobs-special': { title: 'FOBS Team Special', sub: 'Manage exclusive FOBS Team Special curated & translated releases' },
    appcontrol: { title: 'v3.3.5 App Control & Remote Config', sub: 'Configure target version, mandatory updates, and server maintenance' }
  };

  if (titles[tabName]) {
    titleEl.innerText = titles[tabName].title;
    subEl.innerText = titles[tabName].sub;
  }

  // Load tab-specific data
  switch (tabName) {
    case 'overview':
      loadDashboardData();
      break;
    case 'ai-assistant':
      loadFobsAiHistory();
      setTimeout(() => document.getElementById('fobs-ai-page-input')?.focus(), 80);
      break;
    case 'latest-mb':
      loadLatestMovieBoxAdd();
      break;
    case 'official-mb':
      loadOfficialMovieBoxBrowser(1, false);
      break;
    case 'mb-home-feed':
      loadMovieBoxHomeFeed();
      break;
    case 'upcoming':
      loadUpcomingTab();
      break;
    case 'hdhub4u-feed':
      loadHdhub4uFeed();
      break;
    case 'hdhub4u-extractor':
      setTimeout(() => document.getElementById('hdhub-link-input')?.focus(), 80);
      break;
    case 'rtally-feed':
      loadRtallyFeed();
      break;
    case 'kdramasmaza-feed':
      loadKdramasmazaFeed();
      break;
    case 'sub-sync-logs':
      loadSubSyncLogsTab();
      break;
    case 'movies':
      loadMovies();
      break;
    case 'series':
      loadSeries();
      break;
    case 'livetv':
      loadChannels();
      break;
    case 'reports':
      loadReports();
      break;
    case 'announcements':
      loadAnnouncements();
      break;
    case 'running-notices':
      loadRunningNotices();
      break;
    case 'reviews':
      loadAdminReviews();
      break;
    case 'comments':
      loadAllComments();
      break;
    case 'surprise-clicks':
      loadSurpriseClicks();
      break;
    case 'ads-popup':
      loadAdsPopupTab();
      break;
    case 'server-maintenance':
      loadServerMaintenanceTab();
      break;
    case 'users':
      loadUsers();
      initPresenceStream();
      break;
    case 'requests':
      loadRequests();
      break;
    case 'importer':
      loadMovieBoxRecent('all');
      break;
    case 'curator':
      loadTrendingCurator();
      break;
    case 'organize':
      loadHomeLayout();
      break;
    case 'bangla-subtitle':
    case 'fobs-special':
      loadSpecialSections();
      break;
    case 'ongoing':
      loadOngoingData();
      break;
    case 'appcontrol':
      loadAppSettings();
      break;
  }
}

// ============================================================
// DASHBOARD OVERVIEW & STATS
// ============================================================

function applySidebarAndStatsBadges(stats) {
  if (!stats || typeof stats !== 'object') return;
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
  setTxt('stat-movies', stats.totalMovies || 0);
  setTxt('stat-series', stats.totalSeries || 0);
  setTxt('stat-users', stats.totalUsers || 0);
  setTxt('stat-views', (stats.totalViews || 0).toLocaleString());
  setTxt('badge-movies-count', stats.totalMovies || 0);
  setTxt('badge-series-count', stats.totalSeries || 0);
  setTxt('badge-channels-count', stats.totalChannels || 0);
  setTxt('badge-requests-count', stats.pendingRequests || 0);
  setTxt('badge-users-count', stats.totalUsers || 0);
  setTxt('stat-reports', stats.pendingReports || 0);
  setTxt('badge-reports-count', stats.pendingReports || 0);
}

async function loadDashboardData() {
  try {
    const cachedRaw = localStorage.getItem('fobs_admin_stats_cache');
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (cached) applySidebarAndStatsBadges(cached);
    }
  } catch (_) {}

  try {
    const res = await authFetch(`${API_BASE}/api/admin/stats`);
    const data = await res.json();
    if (data.success && data.stats) {
      state.stats = data.stats;
      try { localStorage.setItem('fobs_admin_stats_cache', JSON.stringify(data.stats)); } catch (_) {}
      applySidebarAndStatsBadges(data.stats);
      if (typeof loadSpecialSections === 'function') loadSpecialSections().catch(() => {});

      const ramEl = document.getElementById('ram-usage');
      if (ramEl) ramEl.innerText = `${data.stats.memoryMb || 0} MB`;
      const uptimeEl = document.getElementById('status-uptime');
      if (uptimeEl) {
        const uptimeHours = Math.floor((data.stats.uptimeSeconds || 0) / 3600);
        const uptimeMins = Math.floor(((data.stats.uptimeSeconds || 0) % 3600) / 60);
        uptimeEl.innerText = `Uptime: ${uptimeHours}h ${uptimeMins}m`;
      }
    }

    loadOverviewPopupPreview();
    loadOverviewRecentComments();
    loadOverviewRequests();
  } catch (err) {
    console.error('Error loading dashboard stats:', err);
  }
}

async function loadOverviewPopupPreview() {
  const container = document.getElementById('overview-popup-card');
  const badge = document.getElementById('overview-popup-badge');
  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications`);
    const data = await res.json();
    const list = data.notifications || [];
    const activePopup = list.find(n => n.isPopup && n.active !== false);

    if (activePopup) {
      badge.style.display = 'inline-block';
      const likes = activePopup.likes || 0;
      const dislikes = activePopup.dislikes || 0;
      const commentsCount = Array.isArray(activePopup.comments) ? activePopup.comments.length : 0;

      container.innerHTML = `
        <div style="display: flex; gap: 16px; align-items: flex-start;">
          ${activePopup.image ? `<img src="${activePopup.image}" style="width: 110px; height: 75px; object-fit: cover; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);">` : ''}
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
              <span class="tag-pill">${escapeHtml(activePopup.tag || 'NOTICE')}</span>
              <strong style="font-size: 15px; color: #fff;">${escapeHtml(activePopup.title)}</strong>
            </div>
            <p style="font-size: 13px; color: #94a3b8; line-height: 1.4; margin-bottom: 12px;">${escapeHtml(activePopup.message)}</p>
            <div style="display: flex; gap: 12px; align-items: center; font-size: 12px;">
              <span style="color: #38bdf8;"><i class="fa-solid fa-thumbs-up"></i> ${likes} Likes</span>
              <span style="color: #f43f5e;"><i class="fa-solid fa-thumbs-down"></i> ${dislikes} Dislikes</span>
              <span style="color: #a855f7; cursor: pointer;" onclick="openNoticeCommentsModal('${activePopup.id}')"><i class="fa-solid fa-comments"></i> ${commentsCount} Comments</span>
            </div>
          </div>
        </div>
      `;
    } else {
      badge.style.display = 'none';
      container.innerHTML = `
        <div class="empty-state-mini">
          <p>No popup notice is currently active for v3.3.5 launch.</p>
          <button class="btn-sm-primary" style="margin-top: 10px;" onclick="switchAdminTab('announcements')">
            <i class="fa-solid fa-plus"></i> Set Active Popup Notice
          </button>
        </div>
      `;
    }
  } catch (e) {
    container.innerHTML = '<div class="empty-state-mini">Unable to load popup preview.</div>';
  }
}

async function loadOverviewRecentComments() {
  const container = document.getElementById('overview-recent-comments');
  try {
    const res = await authFetch(`${API_BASE}/api/admin/comments?limit=3`);
    const data = await res.json();
    const list = data.comments || [];

    if (list.length === 0) {
      container.innerHTML = '<div class="empty-state-mini">No user comments posted yet.</div>';
      return;
    }

    container.innerHTML = list.map(c => `
      <div class="comment-item" style="padding: 10px 12px; margin-bottom: 8px;">
        <img class="comment-avatar" src="${c.userAvatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.userName || 'User')}" alt="">
        <div class="comment-content">
          <div style="display: flex; justify-content: space-between; align-items: baseline;">
            <span class="comment-user-name">${escapeHtml(c.userName || 'Viewer')}</span>
            <span class="comment-time">${formatTimeAgo(c.createdAt)}</span>
          </div>
          <div style="font-size: 11px; color: var(--primary); margin: 2px 0;">On: ${escapeHtml(c.mediaTitle || 'Media')}</div>
          <div class="comment-text" style="font-size: 12.5px;">${escapeHtml(c.text)}</div>
        </div>
      </div>
    `).join('');
  } catch (e) {
    container.innerHTML = '<div class="empty-state-mini">Unable to load comments feed.</div>';
  }
}

async function loadOverviewRequests() {
  const tbody = document.getElementById('overview-requests-tbody');
  try {
    const res = await authFetch(`${API_BASE}/api/admin/requests`);
    const data = await res.json();
    const list = (data.requests || []).filter(r => (r.status || '').toLowerCase() === 'pending').slice(0, 5);

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 24px; color: #64748b;">No pending user requests. All caught up!</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(r => `
      <tr>
        <td class="table-title-bold">${escapeHtml(r.title || 'Untitled')}</td>
        <td><span class="badge-tag">${escapeHtml(r.type || 'Media')}</span></td>
        <td>${escapeHtml(r.userName || r.userEmail || 'Anonymous')}</td>
        <td>${formatDate(r.createdAt)}</td>
        <td><span class="badge-tag" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Pending</span></td>
        <td class="row-actions">
          <button class="btn-action-icon" style="color: #34d399;" onclick="updateRequestStatus('${r.id}', 'added')" title="Mark as Added"><i class="fa-solid fa-check"></i></button>
          <button class="btn-action-icon danger" onclick="updateRequestStatus('${r.id}', 'rejected')" title="Reject"><i class="fa-solid fa-xmark"></i></button>
        </td>
      </tr>
    `).join('');
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center">Error loading requests.</td></tr>';
  }
}

// ============================================================
// MOVIES MANAGEMENT
// ============================================================

async function loadMovies() {
  const tbody = document.getElementById('movies-tbody');
  tbody.innerHTML = '<tr><td colspan="7" class="text-center">Loading movies catalog...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/content`);
    const data = await res.json();
    state.movies = data.movies || (data.data && data.data.movies) || [];
    const mb = document.getElementById('badge-movies-count');
    if (mb) mb.innerText = state.movies.length;
    updateCategoryDatalists();
    renderMoviesTable(state.movies);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center error-text">Failed to load movies.</td></tr>';
  }
}

function renderMoviesTable(moviesList) {
  const tbody = document.getElementById('movies-tbody');
  if (!moviesList || moviesList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding: 30px; color: #64748b;">No movies found. Click "Add New Movie" above.</td></tr>';
    return;
  }

  // Ensure newest added movies appear at row #1
  const sorted = [...moviesList].sort((a, b) => {
    const timeA = a.addedAt ? new Date(a.addedAt).getTime() : 0;
    const timeB = b.addedAt ? new Date(b.addedAt).getTime() : 0;
    return timeB - timeA;
  });

  tbody.innerHTML = sorted.map(m => `
    <tr>
      <td>
        <img class="table-poster" src="${m.poster || '/assets/fobs_logo.png'}" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="">
      </td>
      <td>
        <div class="table-title-bold">${escapeHtml(m.title)}</div>
        <div class="table-meta-sub">${m.year || '2025'} • ⭐ ${m.rating || m.imdbRating || '8.2'}</div>
      </td>
      <td>
        <span class="badge-tag quality">${escapeHtml(m.quality || '1080p')}</span>
        <span class="badge-tag" style="margin-left: 4px;">${escapeHtml(m.dubLanguage || m.audio || 'Hindi')}</span>
      </td>
      <td>${escapeHtml(m.genre || 'Action')}</td>
      <td><i class="fa-solid fa-eye" style="color: #64748b;"></i> ${(m.views || 0).toLocaleString()}</td>
      <td>
        ${m.isComingSoon || (!m.streamUrl && (!m.servers || m.servers.length === 0))
          ? '<span class="badge-tag coming-soon"><i class="fa-solid fa-hourglass-half"></i> Coming Soon</span>'
          : `<span class="badge-tag permanent" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3);"><i class="fa-solid fa-shield-check"></i> ${m.streamUrl && (m.streamUrl.includes('hakunaymatata') || m.streamUrl.includes('moviebox') || m.streamUrl.includes('bcdn')) ? 'CDN' : 'Permanent'}</span>`
        }
      </td>
      <td class="row-actions">
        <button class="btn-action-icon edit" onclick="quickRenameTitle('${m.id}', 'movie')" title="Quick Rename Title" style="color:#38bdf8;"><i class="fa-solid fa-i-cursor"></i></button>
        <button class="btn-action-icon edit" onclick="openEditMovieModal('${m.id}')" title="Edit Movie"><i class="fa-solid fa-pen-to-square"></i></button>
        <button class="btn-action-icon danger" data-id="${escapeHtml(m.id)}" data-title="${escapeHtml(m.title)}" onclick="confirmDeleteMovie(this.dataset.id, this.dataset.title)"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    </tr>
  `).join('');
}

function filterMoviesTable() {
  const query = document.getElementById('movies-search-input').value.trim().toLowerCase();
  const industry = document.getElementById('movies-industry-filter').value;

  const filtered = state.movies.filter(m => {
    const matchQ = !query || (m.title && m.title.toLowerCase().includes(query)) || (m.genre && m.genre.toLowerCase().includes(query)) || (m.year && String(m.year).includes(query));
    const matchInd = industry === 'all' || (m.industry && m.industry.toLowerCase() === industry.toLowerCase()) || (m.genre && m.genre.toLowerCase().includes(industry));
    return matchQ && matchInd;
  });

  renderMoviesTable(filtered);
}

function ensureIndustryOption(selectId, industryName) {
  if (!industryName || industryName === '__custom__') return;
  const select = document.getElementById(selectId);
  if (!select) return;
  const exists = Array.from(select.options).some(opt => opt.value.toLowerCase() === industryName.toLowerCase());
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = industryName;
    opt.textContent = industryName;
    const customOpt = select.querySelector('option[value="__custom__"]') || select.querySelector('option[value="Other"]');
    if (customOpt) {
      select.insertBefore(opt, customOpt);
    } else {
      select.appendChild(opt);
    }
  }
}
window.ensureIndustryOption = ensureIndustryOption;

function updateCategoryDatalists() {
  const catSet = new Set([
    'Hollywood Movies', 'Hollywood (Dubbed) Movies', 'Bollywood Movies', 'South (Dubbed) Movies',
    'Korean Movie', 'Korean (Dubbed) Movies', 'Japanese Movies', 'Japanese (Dubbed) Movies',
    'Chinese Movies', 'Chinese (Dubbed) Movies', 'Thai Movies', 'Thai (Dubbed) Movies',
    'Hong Kong Movies', 'Hong Kong (Dubbed) Movies', 'Anime Movies', 'Anime Movies (Hindi Dub)',
    'Turkish Movies', 'Turkish Movies (Hindi)', 'Bengali',
    'Korean Series', 'Korean (Dubbed) Series', 'Japanese Series', 'Japanese (Dubbed) Series',
    'Chinese Drama', 'Chinese (Dubbed) Series', 'Thai Series', 'Thai (Dubbed) Series',
    'Hong Kong Series', 'Hong Kong (Dubbed) Series', 'Turkish Series', 'Turkish Drama',
    'Anime', 'Anime Series (Hindi Dub)', 'Hollywood Series', 'Hollywood (Dubbed) Series',
    'Bollywood Series', 'South Indian Series', 'Bengali Series', 'Bengali (Dubbed) Series'
  ]);

  (state.movies || []).forEach(m => {
    if (m.category && m.category.trim()) catSet.add(m.category.trim());
    if (m.industry && m.industry.trim() && m.industry !== 'Other') {
      catSet.add(`${m.industry.trim()} Movies`);
      catSet.add(`${m.industry.trim()} (Dubbed) Movies`);
      ensureIndustryOption('movie-industry', m.industry.trim());
      ensureIndustryOption('imp-industry', m.industry.trim());
    }
  });

  (state.series || []).forEach(s => {
    if (s.category && s.category.trim()) catSet.add(s.category.trim());
    if (s.industry && s.industry.trim() && s.industry !== 'Other') {
      catSet.add(`${s.industry.trim()} Series`);
      catSet.add(`${s.industry.trim()} (Dubbed) Series`);
      ensureIndustryOption('series-industry', s.industry.trim());
      ensureIndustryOption('imp-industry', s.industry.trim());
    }
  });

  const optsHtml = Array.from(catSet).sort().map(c => `<option value="${c}">`).join('');
  const mList = document.getElementById('movie-category-list');
  if (mList) mList.innerHTML = optsHtml;
  const sList = document.getElementById('series-category-list');
  if (sList) sList.innerHTML = optsHtml;
  const impList = document.getElementById('imp-category-list');
  if (impList) impList.innerHTML = optsHtml;
}
window.updateCategoryDatalists = updateCategoryDatalists;

function syncMovieCategoryFromIndustry() {
  const select = document.getElementById('movie-industry');
  let ind = select?.value || 'Hollywood';
  if (ind === '__custom__') {
    const custom = prompt('Enter Custom Country or Industry (e.g. Qatar, Spain, France, Indonesia):');
    if (custom && custom.trim()) {
      ind = custom.trim();
      ensureIndustryOption('movie-industry', ind);
      if (select) select.value = ind;
    } else {
      ind = 'Hollywood';
      if (select) select.value = 'Hollywood';
    }
  }
  const dub = (document.getElementById('movie-dub')?.value || '').toLowerCase();
  const isHindi = dub.includes('hindi');
  let cat = 'Hollywood Movies';
  if (ind === 'Korean') cat = isHindi ? 'Korean (Dubbed) Movies' : 'Korean Movie';
  else if (ind === 'Japanese') cat = isHindi ? 'Japanese (Dubbed) Movies' : 'Japanese Movies';
  else if (ind === 'Chinese') cat = isHindi ? 'Chinese (Dubbed) Movies' : 'Chinese Movies';
  else if (ind === 'Thai') cat = isHindi ? 'Thai (Dubbed) Movies' : 'Thai Movies';
  else if (ind === 'Hong Kong') cat = isHindi ? 'Hong Kong (Dubbed) Movies' : 'Hong Kong Movies';
  else if (ind === 'Turkish') cat = isHindi ? 'Turkish Movies (Hindi)' : 'Turkish Movies';
  else if (ind === 'Anime') cat = isHindi ? 'Anime Movies (Hindi Dub)' : 'Anime Movies';
  else if (ind === 'Bollywood') cat = 'Bollywood Movies';
  else if (ind === 'South Indian') cat = 'South (Dubbed) Movies';
  else if (ind === 'Bengali') cat = 'Bengali';
  else if (ind === 'Hollywood') cat = isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
  else if (ind && ind !== 'Other') {
    cat = isHindi ? `${ind} (Dubbed) Movies` : `${ind} Movies`;
  }
  const catEl = document.getElementById('movie-category');
  if (catEl) catEl.value = cat;
}
window.syncMovieCategoryFromIndustry = syncMovieCategoryFromIndustry;

function openAddMovieModal() {
  document.getElementById('movie-form').reset();
  document.getElementById('movie-id').value = '';
  if (document.getElementById('movie-industry')) document.getElementById('movie-industry').value = 'Hollywood';
  if (document.getElementById('movie-category')) document.getElementById('movie-category').value = 'Hollywood Movies';
  document.getElementById('movie-modal-title').innerHTML = '<i class="fa-solid fa-film"></i> Add New Movie';
  openModal('movie-modal');
}

function openEditMovieModal(id) {
  const movie = state.movies.find(m => m.id === id);
  if (!movie) return;

  document.getElementById('movie-id').value = movie.id || '';
  document.getElementById('movie-title').value = movie.title || '';
  document.getElementById('movie-year').value = movie.year || '';
  document.getElementById('movie-rating').value = movie.rating || movie.imdbRating || '';
  document.getElementById('movie-poster').value = movie.poster || '';
  document.getElementById('movie-backdrop').value = movie.cover || movie.backdrop || '';
  document.getElementById('movie-quality').value = movie.quality || '1080p Full HD';
  document.getElementById('movie-dub').value = movie.dubLanguage || movie.audio || 'Hindi Dubbed';
  document.getElementById('movie-genre').value = movie.genre || '';
  if (movie.industry) ensureIndustryOption('movie-industry', movie.industry);
  if (document.getElementById('movie-industry')) document.getElementById('movie-industry').value = movie.industry || 'Hollywood';
  if (document.getElementById('movie-category')) document.getElementById('movie-category').value = movie.category || 'Hollywood Movies';
  document.getElementById('movie-overview').value = movie.overview || movie.description || '';
  document.getElementById('movie-stream').value = movie.directStreamUrl || movie.streamUrl || '';
  document.getElementById('movie-stream-backup').value = (movie.servers && movie.servers[1] ? movie.servers[1].url : '');
  document.getElementById('movie-featured').checked = !!movie.isFeatured;

  document.getElementById('movie-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Movie';
  openModal('movie-modal');
}

async function triggerAutoDetectMovie() {
  const query = (document.getElementById('m-autodetect-input')?.value || document.getElementById('movie-title')?.value || '').trim();
  if (!query) {
    showToast('Enter a movie title or MovieBox subjectId to auto-detect', 'warning');
    return;
  }

  showToast(`Auto-detecting movie "${query}" from TMDb & MovieBox...`, 'info', 2500);

  try {
    const res = await authFetch(`${API_BASE}/api/admin/auto-detect?q=${encodeURIComponent(query)}&type=movie`);
    const data = await res.json();
    if (!data.success || !data.data) throw new Error(data.error || 'No matching metadata found');
    const d = data.data;

    if (d.subjectId) document.getElementById('movie-subject-id').value = d.subjectId;
    if (d.detailPath) document.getElementById('movie-detail-path').value = d.detailPath;
    document.getElementById('movie-title').value = d.title || query;
    document.getElementById('movie-year').value = d.year || '2026';
    document.getElementById('movie-rating').value = d.rating || '8.5';
    document.getElementById('movie-poster').value = d.poster || '';
    document.getElementById('movie-backdrop').value = d.backdrop || d.poster || '';
    document.getElementById('movie-genre').value = d.genre || 'Action, Thriller';
    document.getElementById('movie-dub').value = d.isHindi ? 'Hindi Dubbed' : (d.dubLanguage || 'Original Audio');
    if (d.industry && document.getElementById('movie-industry')) {
      ensureIndustryOption('movie-industry', d.industry);
      document.getElementById('movie-industry').value = d.industry;
    }
    if (d.category && document.getElementById('movie-category')) document.getElementById('movie-category').value = d.category;
    document.getElementById('movie-overview').value = d.overview || '';
    if (d.streamUrl) document.getElementById('movie-stream-url').value = d.streamUrl;

    previewImage('movie-poster-preview', d.poster || '');
    previewImage('movie-backdrop-preview', d.backdrop || d.poster || '');

    showToast(`✨ Auto-detected: "${d.title}" (${d.year}) • ${d.industry} • ${d.isHindi ? 'Hindi Dubbed' : 'Original'}!`, 'success', 4000);
  } catch (err) {
    showToast(`Auto-detect error: ${err.message}`, 'error', 4000);
  }
}

async function handleMovieSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('movie-id').value.trim();
  const streamUrl = document.getElementById('movie-stream').value.trim();
  const backupStream = document.getElementById('movie-stream-backup').value.trim();
  const dub = document.getElementById('movie-dub').value.trim() || 'Hindi Dubbed';

  const servers = [
    { name: 'Server 1 (Direct Fast CDN)', url: streamUrl, quality: '1080p', audio: dub, isDirect: true }
  ];
  if (backupStream) {
    servers.push({ name: 'Server 2 (Backup Stream)', url: backupStream, quality: '1080p', audio: dub, isDirect: true });
  }

  const payload = {
    id: id || `movie_${Date.now()}`,
    title: document.getElementById('movie-title').value.trim(),
    year: document.getElementById('movie-year').value.trim() || '2025',
    rating: document.getElementById('movie-rating').value.trim() || '8.2',
    poster: document.getElementById('movie-poster').value.trim(),
    backdrop: document.getElementById('movie-backdrop').value.trim(),
    cover: document.getElementById('movie-backdrop').value.trim() || document.getElementById('movie-poster').value.trim(),
    quality: document.getElementById('movie-quality').value.trim() || '1080p Full HD',
    dubLanguage: dub,
    audio: dub,
    industry: document.getElementById('movie-industry')?.value || 'Hollywood',
    category: document.getElementById('movie-category')?.value.trim() || 'Hollywood Movies',
    genre: document.getElementById('movie-genre').value.trim() || 'Action',
    overview: document.getElementById('movie-overview').value.trim(),
    description: document.getElementById('movie-overview').value.trim(),
    streamUrl,
    directStreamUrl: streamUrl,
    servers,
    isFeatured: document.getElementById('movie-featured').checked,
    isCustom: true
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/movie`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal('movie-modal');
      showToast('Movie saved and permanently stored in catalog!');
      loadMovies();
      loadDashboardData();
    } else {
      showToast(data.error || 'Failed to save movie', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteMovie(id, title) {
  if (!confirm(`Are you sure you want to permanently delete "${title}"?`)) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/movie/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Movie deleted permanently.');
      loadMovies();
      loadDashboardData();
    } else {
      showToast(data.error || 'Delete failed', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// SERIES & EPISODES STUDIO
// ============================================================

async function loadSeries() {
  const tbody = document.getElementById('series-tbody');
  tbody.innerHTML = '<tr><td colspan="7" class="text-center">Loading series catalog...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/content`);
    const data = await res.json();
    state.series = data.series || (data.data && data.data.series) || [];
    updateCategoryDatalists();
    renderSeriesTable(state.series);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center error-text">Failed to load series.</td></tr>';
  }
}

function renderSeriesTable(seriesList) {
  const tbody = document.getElementById('series-tbody');
  if (!seriesList || seriesList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding: 30px; color: #64748b;">No series found. Click "Add New Series" above.</td></tr>';
    return;
  }

  // Ensure newest added series appear at the very top
  const sorted = [...seriesList].sort((a, b) => {
    const timeA = a.addedAt ? new Date(a.addedAt).getTime() : 0;
    const timeB = b.addedAt ? new Date(b.addedAt).getTime() : 0;
    return timeB - timeA;
  });

  tbody.innerHTML = sorted.map(s => {
    const seasonsCount = s.seasonsCount || (s.seasons ? s.seasons.length : 1);
    const epsCount = s.episodesCount || (s.seasons ? s.seasons.reduce((acc, x) => acc + (x.episodes?.length || 0), 0) : 0);

    return `
      <tr>
        <td>
          <img class="table-poster" src="${s.poster || '/assets/fobs_logo.png'}" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="">
        </td>
        <td>
          <div class="table-title-bold">${escapeHtml(s.title)}</div>
          <div class="table-meta-sub">${s.year || '2025'} • ${escapeHtml(s.genre || 'Series')}</div>
        </td>
        <td>
          <span class="badge-tag quality">${seasonsCount} Season${seasonsCount > 1 ? 's' : ''}</span>
          <span class="badge-tag" style="margin-left: 4px;">${epsCount} Episodes</span>
        </td>
        <td>⭐ ${s.rating || s.imdbRating || '8.4'}</td>
        <td><i class="fa-solid fa-eye" style="color: #64748b;"></i> ${(s.views || 0).toLocaleString()}</td>
        <td>
          ${(() => {
            const hasEps = (Array.isArray(s.episodes) && s.episodes.length > 0) ||
              (Array.isArray(s.seasons) && s.seasons.some(sn => Array.isArray(sn.episodes) && sn.episodes.length > 0));
            if (s.isComingSoon || !hasEps) {
              return '<span class="badge-tag coming-soon"><i class="fa-solid fa-hourglass-half"></i> Coming Soon</span>';
            }
            const isCDN = s.streamUrl && (s.streamUrl.includes('hakunaymatata') || s.streamUrl.includes('moviebox') || s.streamUrl.includes('bcdn'));
            return `<span class="badge-tag permanent" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3);"><i class="fa-solid fa-shield-check"></i> ${isCDN ? 'Permanent (CDN)' : 'Permanent'}</span>`;
          })()}
        </td>
        <td class="row-actions">
          <button class="btn-sm-secondary" style="margin-right: 6px; color: #00f2fe; border-color: rgba(0, 242, 254, 0.4);" onclick="checkSeriesUpdates('${s.id}')" title="Check &amp; Sync New Released Episodes">
            <i class="fa-solid fa-cloud-arrow-down"></i> Sync
          </button>
          <button class="btn-sm-primary" style="margin-right: 6px;" onclick="openEpisodesStudio('${s.id}')" title="Episodes Studio">
            <i class="fa-solid fa-clapperboard"></i> Studio
          </button>
          <button class="btn-action-icon edit" onclick="quickRenameTitle('${s.id}', 'series')" title="Quick Rename Title" style="color:#38bdf8;"><i class="fa-solid fa-i-cursor"></i></button>
          <button class="btn-action-icon edit" onclick="openEditSeriesModal('${s.id}')" title="Edit Series"><i class="fa-solid fa-pen-to-square"></i></button>
          <button class="btn-action-icon danger" data-id="${escapeHtml(s.id)}" data-title="${escapeHtml(s.title)}" onclick="confirmDeleteSeries(this.dataset.id, this.dataset.title)"><i class="fa-solid fa-trash-can"></i></button>
        </td>
      </tr>
    `;
  }).join('');
}

function filterSeriesTable() {
  const query = (document.getElementById('series-search-input')?.value || '').trim().toLowerCase();
  const industry = (document.getElementById('series-industry-filter')?.value || 'all').toLowerCase();
  const filtered = state.series.filter(s => {
    const matchQ = !query || (s.title && s.title.toLowerCase().includes(query)) || (s.genre && s.genre.toLowerCase().includes(query));
    const sInd = (s.industry || '').toLowerCase();
    const sCat = (s.category || '').toLowerCase();
    const matchInd = industry === 'all' || sInd === industry || sCat.includes(industry);
    return matchQ && matchInd;
  });
  renderSeriesTable(filtered);
}

function syncSeriesCategoryFromIndustry() {
  const select = document.getElementById('series-industry');
  let ind = select?.value || 'Korean';
  if (ind === '__custom__') {
    const custom = prompt('Enter Custom Country or Industry (e.g. Qatar, Spain, France, Indonesia):');
    if (custom && custom.trim()) {
      ind = custom.trim();
      ensureIndustryOption('series-industry', ind);
      if (select) select.value = ind;
    } else {
      ind = 'Korean';
      if (select) select.value = 'Korean';
    }
  }
  const dub = (document.getElementById('series-dub')?.value || '').toLowerCase();
  const isHindi = dub.includes('hindi');
  let cat = 'Korean Series';
  if (ind === 'Korean') cat = isHindi ? 'Korean (Dubbed) Series' : 'Korean Series';
  else if (ind === 'Japanese') cat = isHindi ? 'Japanese (Dubbed) Series' : 'Japanese Series';
  else if (ind === 'Chinese') cat = isHindi ? 'Chinese (Dubbed) Series' : 'Chinese Drama';
  else if (ind === 'Thai') cat = isHindi ? 'Thai (Dubbed) Series' : 'Thai Series';
  else if (ind === 'Hong Kong') cat = isHindi ? 'Hong Kong (Dubbed) Series' : 'Hong Kong Series';
  else if (ind === 'Turkish') cat = isHindi ? 'Turkish Drama' : 'Turkish Series';
  else if (ind === 'Anime') cat = isHindi ? 'Anime Series (Hindi Dub)' : 'Anime';
  else if (ind === 'Bollywood') cat = 'Bollywood Series';
  else if (ind === 'South Indian') cat = 'South Indian Series';
  else if (ind === 'Bengali') cat = isHindi ? 'Bengali (Dubbed) Series' : 'Bengali Series';
  else if (ind === 'Hollywood') cat = isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
  else if (ind && ind !== 'Other') {
    cat = isHindi ? `${ind} (Dubbed) Series` : `${ind} Series`;
  }
  const catEl = document.getElementById('series-category');
  if (catEl) catEl.value = cat;
}
window.syncSeriesCategoryFromIndustry = syncSeriesCategoryFromIndustry;

function openAddSeriesModal() {
  document.getElementById('series-form').reset();
  document.getElementById('series-id').value = '';
  if (document.getElementById('series-subject-id')) document.getElementById('series-subject-id').value = '';
  if (document.getElementById('series-detail-path')) document.getElementById('series-detail-path').value = '';
  state.lastDetectedSeriesSeasons = null;
  renderSeriesEpisodesPreview([]);
  if (document.getElementById('series-industry')) document.getElementById('series-industry').value = 'Korean';
  if (document.getElementById('series-category')) document.getElementById('series-category').value = 'Korean Series';
  document.getElementById('series-modal-title').innerHTML = '<i class="fa-solid fa-tv"></i> Add New Series';
  openModal('series-modal');
}

async function quickRenameTitle(id, type) {
  const list = type === 'series' ? (state.series || []) : (state.movies || []);
  const item = list.find(x => x.id === id);
  if (!item) return;
  const nextTitle = prompt(`নতুন টাইটেল লিখুন (${type === 'series' ? 'Series' : 'Movie'}):`, item.title || '');
  if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === item.title) return;
  try {
    const ep = type === 'series' ? 'series' : 'movie';
    const payload = { ...item, title: nextTitle.trim() };
    const res = await authFetch(`${API_BASE}/api/admin/${ep}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const d = await res.json();
    if (d && d.success) {
      item.title = nextTitle.trim();
      showToast(`✅ টাইটেল আপডেট হয়েছে: ${nextTitle.trim()}`);
      if (type === 'series' && typeof renderSeriesTable === 'function') renderSeriesTable(state.series);
      else if (typeof renderMoviesTable === 'function') renderMoviesTable(state.movies);
    } else {
      showToast(d.error || 'Rename failed', 'error');
    }
  } catch (e) {
    showToast('Rename failed', 'error');
  }
}
window.quickRenameTitle = quickRenameTitle;

function openEditSeriesModal(id) {
  const series = state.series.find(s => s.id === id);
  if (!series) return;

  state.lastDetectedSeriesSeasons = null;
  renderSeriesEpisodesPreview([]);

  const fallbackSubId = (!series.subjectId && /^mb-s-(\d+)$/.test(String(series.id || '')))
    ? String(series.id).replace('mb-s-', '')
    : '';
  let fallbackPath = '';
  if (!series.detailPath && series.streamUrl && series.streamUrl.includes('path=')) {
    try { fallbackPath = decodeURIComponent((series.streamUrl.match(/[?&]path=([^&]+)/) || [])[1] || ''); } catch (_) {}
  }

  document.getElementById('series-id').value = series.id || '';
  if (document.getElementById('series-subject-id')) document.getElementById('series-subject-id').value = series.subjectId || fallbackSubId || '';
  if (document.getElementById('series-detail-path')) document.getElementById('series-detail-path').value = series.detailPath || fallbackPath || '';
  document.getElementById('series-title').value = series.title || '';
  document.getElementById('series-year').value = series.year || '';
  document.getElementById('series-rating').value = series.rating || series.imdbRating || '';
  document.getElementById('series-poster').value = series.poster || '';
  document.getElementById('series-backdrop').value = series.cover || series.backdrop || '';
  document.getElementById('series-dub').value = series.dubLanguage || series.audio || '';
  document.getElementById('series-genre').value = series.genre || '';
  if (series.industry) ensureIndustryOption('series-industry', series.industry);
  if (document.getElementById('series-industry')) document.getElementById('series-industry').value = series.industry || 'Korean';
  if (document.getElementById('series-category')) document.getElementById('series-category').value = series.category || 'Korean Series';
  document.getElementById('series-overview').value = series.overview || series.description || '';

  document.getElementById('series-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Series';
  openModal('series-modal');
}

async function triggerAutoDetectSeries() {
  const query = (document.getElementById('s-autodetect-input')?.value || document.getElementById('series-title')?.value || '').trim();
  if (!query) {
    showToast('Enter a series title or MovieBox subjectId to auto-detect', 'warning');
    return;
  }

  showToast(`Auto-detecting series "${query}" from TMDb & MovieBox...`, 'info', 2500);

  try {
    const res = await authFetch(`${API_BASE}/api/admin/auto-detect?q=${encodeURIComponent(query)}&type=series`);
    const data = await res.json();
    if (!data.success || !data.data) throw new Error(data.error || 'No matching metadata found');
    const d = data.data;

    if (d.subjectId) document.getElementById('series-subject-id').value = d.subjectId;
    if (d.detailPath) document.getElementById('series-detail-path').value = d.detailPath;
    document.getElementById('series-title').value = d.title || query;
    document.getElementById('series-year').value = d.year || '2026';
    document.getElementById('series-rating').value = d.rating || '8.8';
    document.getElementById('series-poster').value = d.poster || '';
    document.getElementById('series-backdrop').value = d.backdrop || d.poster || '';
    document.getElementById('series-genre').value = d.genre || 'Drama, Mystery';
    document.getElementById('series-dub').value = d.isHindi ? 'Hindi Dubbed' : (d.dubLanguage || 'Korean / Original');
    if (d.industry && document.getElementById('series-industry')) {
      ensureIndustryOption('series-industry', d.industry);
      document.getElementById('series-industry').value = d.industry;
    }
    if (d.category && document.getElementById('series-category')) document.getElementById('series-category').value = d.category;
    document.getElementById('series-overview').value = d.overview || '';

    // Cache detected seasons & episodes so handleSeriesSubmit attaches them automatically!
    if (Array.isArray(d.seasons) && d.seasons.length > 0) {
      state.lastDetectedSeriesSeasons = JSON.parse(JSON.stringify(d.seasons));
      renderSeriesEpisodesPreview(state.lastDetectedSeriesSeasons);
    } else {
      renderSeriesEpisodesPreview([]);
    }

    const seCount = d.seasons ? d.seasons.length : 1;
    const epCount = d.totalEpisodes || (d.seasons ? d.seasons.reduce((sum, s) => sum + (s.episodes?.length || s.maxEp || 0), 0) : 16);

    showToast(`✨ Auto-detected: "${d.title}" (${d.year}) • ${seCount} Season(s), ${epCount} Episodes • ${d.industry} (${d.isHindi ? 'Hindi Dubbed' : 'Original'})!`, 'success', 5000);
  } catch (err) {
    showToast(`Auto-detect error: ${err.message}`, 'error', 4000);
  }
}

function renderSeriesEpisodesPreview(seasons) {
  const box = document.getElementById('series-episodes-preview-box');
  const tabsEl = document.getElementById('series-preview-seasons-tabs');
  const tableEl = document.getElementById('series-preview-episodes-table');
  const totalCountEl = document.getElementById('series-preview-total-eps');
  if (!box || !tabsEl || !tableEl) return;

  if (!Array.isArray(seasons) || seasons.length === 0) {
    box.style.display = 'none';
    return;
  }

  box.style.display = 'block';
  const totalEps = seasons.reduce((sum, s) => sum + (Array.isArray(s.episodes) ? s.episodes.length : 0), 0);
  if (totalCountEl) totalCountEl.innerText = `${seasons.length} Seasons • ${totalEps} Episodes`;

  if (state.activeSeriesPreviewSeasonIdx === undefined || state.activeSeriesPreviewSeasonIdx >= seasons.length) {
    state.activeSeriesPreviewSeasonIdx = 0;
  }

  tabsEl.innerHTML = seasons.map((s, idx) => `
    <button type="button" class="btn-sm-secondary ${idx === state.activeSeriesPreviewSeasonIdx ? 'btn-sm-primary' : ''}" onclick="selectSeriesPreviewSeason(${idx})" style="padding: 5px 10px; font-size: 12px;">
      ${escapeHtml(s.title || `Season ${s.seasonNumber || (idx + 1)}`)} (${s.episodes?.length || 0})
    </button>
  `).join('');

  const activeSeason = seasons[state.activeSeriesPreviewSeasonIdx] || seasons[0];
  const eps = activeSeason.episodes || [];

  if (eps.length === 0) {
    tableEl.innerHTML = '<div style="color: #64748b; font-size: 12px; padding: 10px 0;">No episodes in this season.</div>';
    return;
  }

  tableEl.innerHTML = `
    <table class="data-table" style="font-size: 12px; margin-top: 6px;">
      <thead>
        <tr>
          <th style="width: 45px;">Ep</th>
          <th>Title</th>
          <th>Stream URL</th>
          <th style="width: 40px; text-align: right;">Action</th>
        </tr>
      </thead>
      <tbody>
        ${eps.map((ep, eIdx) => `
          <tr>
            <td><strong>${ep.episode || (eIdx + 1)}</strong></td>
            <td>
              <input type="text" class="custom-input-sm" value="${escapeHtml(ep.title || `Episode ${ep.episode || (eIdx + 1)}`)}" onchange="updateSeriesPreviewEp(${state.activeSeriesPreviewSeasonIdx}, ${eIdx}, 'title', this.value)" style="padding: 4px 8px; font-size: 12px;">
            </td>
            <td>
              <input type="text" class="custom-input-sm" value="${escapeHtml(ep.streamUrl || '')}" onchange="updateSeriesPreviewEp(${state.activeSeriesPreviewSeasonIdx}, ${eIdx}, 'streamUrl', this.value)" style="padding: 4px 8px; font-size: 11px;">
            </td>
            <td style="text-align: right;">
              <button type="button" class="btn-action-icon danger" onclick="deleteSeriesPreviewEp(${state.activeSeriesPreviewSeasonIdx}, ${eIdx})" style="padding: 3px 6px; font-size: 11px;"><i class="fa-solid fa-trash-can"></i></button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function selectSeriesPreviewSeason(idx) {
  state.activeSeriesPreviewSeasonIdx = idx;
  renderSeriesEpisodesPreview(state.lastDetectedSeriesSeasons);
}

function updateSeriesPreviewEp(sIdx, eIdx, field, val) {
  if (state.lastDetectedSeriesSeasons && state.lastDetectedSeriesSeasons[sIdx] && state.lastDetectedSeriesSeasons[sIdx].episodes[eIdx]) {
    state.lastDetectedSeriesSeasons[sIdx].episodes[eIdx][field] = val;
  }
}

function deleteSeriesPreviewEp(sIdx, eIdx) {
  if (state.lastDetectedSeriesSeasons && state.lastDetectedSeriesSeasons[sIdx] && state.lastDetectedSeriesSeasons[sIdx].episodes) {
    state.lastDetectedSeriesSeasons[sIdx].episodes.splice(eIdx, 1);
    state.lastDetectedSeriesSeasons[sIdx].episodesCount = state.lastDetectedSeriesSeasons[sIdx].episodes.length;
    renderSeriesEpisodesPreview(state.lastDetectedSeriesSeasons);
  }
}

async function handleSeriesSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('series-id').value.trim();
  const subjectId = document.getElementById('series-subject-id')?.value.trim() || '';
  const detailPath = document.getElementById('series-detail-path')?.value.trim() || '';

  const payload = {
    id: id || (subjectId ? `mb-s-${subjectId}` : `series_${Date.now()}`),
    subjectId,
    detailPath,
    title: document.getElementById('series-title').value.trim(),
    year: document.getElementById('series-year').value.trim() || '2025',
    rating: document.getElementById('series-rating').value.trim() || '8.5',
    poster: document.getElementById('series-poster').value.trim(),
    backdrop: document.getElementById('series-backdrop').value.trim(),
    cover: document.getElementById('series-backdrop').value.trim() || document.getElementById('series-poster').value.trim(),
    dubLanguage: document.getElementById('series-dub').value.trim(),
    industry: document.getElementById('series-industry')?.value || 'Korean',
    category: document.getElementById('series-category')?.value.trim() || 'Korean Series',
    genre: document.getElementById('series-genre').value.trim() || 'Drama',
    overview: document.getElementById('series-overview').value.trim(),
    description: document.getElementById('series-overview').value.trim(),
    isCustom: true
  };

  // If seasons were detected/customized via Auto-Detect, attach them
  if (state.lastDetectedSeriesSeasons && state.lastDetectedSeriesSeasons.length > 0) {
    payload.seasons = state.lastDetectedSeriesSeasons;
    payload.episodes = state.lastDetectedSeriesSeasons[0]?.episodes || [];
    payload.seasonsCount = payload.seasons.length;
    payload.episodesCount = payload.seasons.reduce((sum, s) => sum + (s.episodes?.length || s.maxEp || 0), 0);
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/series`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      state.lastDetectedSeriesSeasons = null;
      closeModal('series-modal');
      showToast('Series saved permanently in catalog!');
      loadSeries();
      loadDashboardData();
    } else {
      showToast(data.error || 'Failed to save series', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteSeries(id, title) {
  if (!confirm(`Are you sure you want to permanently delete "${title}" and all its episodes?`)) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Series deleted permanently.');
      loadSeries();
      loadDashboardData();
    } else {
      showToast(data.error || 'Delete failed', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// EPISODES STUDIO MODAL
async function openEpisodesStudio(seriesId) {
  showToast('Loading full seasons and episodes...', 'info', 1500);
  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${encodeURIComponent(seriesId)}`);
    const data = await res.json();
    if (!data.success || !data.series) throw new Error(data.error || 'Failed to load series details');
    const series = data.series;

    state.currentEpisodesStudio = JSON.parse(JSON.stringify(series));
    if (!Array.isArray(state.currentEpisodesStudio.seasons) || state.currentEpisodesStudio.seasons.length === 0) {
      if (Array.isArray(state.currentEpisodesStudio.episodes) && state.currentEpisodesStudio.episodes.length > 0) {
        state.currentEpisodesStudio.seasons = [{
          seasonNumber: 1,
          title: 'Season 1',
          episodes: state.currentEpisodesStudio.episodes
        }];
      } else {
        state.currentEpisodesStudio.seasons = [{
          seasonNumber: 1,
          title: 'Season 1',
          episodes: []
        }];
      }
    }
    state.activeSeasonIndex = 0;

    document.getElementById('episodes-modal-series-title').innerHTML = `<i class="fa-solid fa-clapperboard"></i> ${escapeHtml(series.title)}`;
    renderSeasonsList();
    renderEpisodesTable();
    openModal('episodes-modal');
  } catch (err) {
    showToast(`Error opening Episodes Studio: ${err.message}`, 'error');
  }
}

function deleteCurrentSeason() {
  const seasons = state.currentEpisodesStudio?.seasons;
  if (!seasons || seasons.length <= 1) {
    showToast('Cannot delete the only season in the series.', 'warning');
    return;
  }
  const cur = seasons[state.activeSeasonIndex];
  if (!confirm(`Delete ${cur.title || ('Season ' + (state.activeSeasonIndex + 1))} and all its episodes?`)) return;
  seasons.splice(state.activeSeasonIndex, 1);
  state.activeSeasonIndex = Math.max(0, state.activeSeasonIndex - 1);
  renderSeasonsList();
  renderEpisodesTable();
  showToast('Season removed. Click Save All Episodes to persist changes.', 'info');
}

async function reDetectEpisodesFromStudio() {
  const s = state.currentEpisodesStudio;
  if (!s) return;
  const q = s.subjectId || s.title;
  if (!q) {
    showToast('No Subject ID or title found to re-detect from MovieBox', 'warning');
    return;
  }

  showToast(`Re-detecting latest episodes for "${s.title}" from MovieBox...`, 'info', 3000);
  try {
    const sId = s.subjectId || (s.id && s.id.startsWith('mb-s-') ? s.id.replace('mb-s-', '') : '');
    const dPath = s.detailPath || s.movieBoxDetailPath || '';
    const res = await authFetch(`${API_BASE}/api/admin/auto-detect?q=${encodeURIComponent(q)}&subjectId=${encodeURIComponent(sId)}&detailPath=${encodeURIComponent(dPath)}&type=series`);
    const data = await res.json();
    if (!data.success || !data.data) throw new Error(data.error || 'Failed to fetch latest episodes');
    const d = data.data;

    if (!Array.isArray(d.seasons) || d.seasons.length === 0) {
      showToast('No seasons detected from MovieBox.', 'warning');
      return;
    }

    if (!Array.isArray(s.seasons)) s.seasons = [];
    let addedCount = 0;

    for (const detSeason of d.seasons) {
      const seNum = detSeason.seasonNumber || 1;
      let existingSeason = s.seasons.find(x => (x.seasonNumber || 1) === seNum);
      if (!existingSeason) {
        s.seasons.push(detSeason);
        addedCount += (detSeason.episodes?.length || 0);
      } else {
        if (!Array.isArray(existingSeason.episodes)) existingSeason.episodes = [];
        const existingEpNums = new Set(existingSeason.episodes.map(e => e.episode || parseInt(e.number, 10)));
        for (const ep of (detSeason.episodes || [])) {
          const epNum = ep.episode || parseInt(ep.number, 10);
          if (!existingEpNums.has(epNum)) {
            existingSeason.episodes.push(ep);
            existingEpNums.add(epNum);
            addedCount++;
          }
        }
        existingSeason.episodes.sort((a, b) => (a.episode || 0) - (b.episode || 0));
        existingSeason.episodesCount = existingSeason.episodes.length;
      }
    }

    s.seasons.sort((a, b) => (a.seasonNumber || 1) - (b.seasonNumber || 1));
    renderSeasonsList();
    renderEpisodesTable();
    showToast(`✨ Re-detect complete! Added / updated ${addedCount} episode(s). Click "Save All Episodes" to confirm.`, 'success', 5000);
  } catch (err) {
    showToast(`Re-detect error: ${err.message}`, 'error');
  }
}

function renderSeasonsList() {
  const seasons = state.currentEpisodesStudio.seasons;
  const listEl = document.getElementById('seasons-list');
  listEl.innerHTML = seasons.map((s, idx) => `
    <div class="season-nav-item ${idx === state.activeSeasonIndex ? 'active' : ''}" onclick="selectSeason(${idx})">
      ${escapeHtml(s.title || `Season ${s.seasonNumber || (idx + 1)}`)}
      <span style="font-size: 11px; opacity: 0.8; float: right;">(${s.episodes?.length || 0})</span>
    </div>
  `).join('');
}

function selectSeason(index) {
  state.activeSeasonIndex = index;
  renderSeasonsList();
  renderEpisodesTable();
}

function addNewSeason() {
  const seasons = state.currentEpisodesStudio.seasons;
  const nextNum = seasons.length + 1;
  seasons.push({
    seasonNumber: nextNum,
    title: `Season ${nextNum}`,
    episodes: []
  });
  state.activeSeasonIndex = seasons.length - 1;
  renderSeasonsList();
  renderEpisodesTable();
}

function renderEpisodesTable() {
  const seasons = state.currentEpisodesStudio.seasons;
  const activeSeason = seasons[state.activeSeasonIndex];
  if (!activeSeason) return;

  document.getElementById('current-season-title').innerText = `${activeSeason.title || 'Season'} (${activeSeason.episodes?.length || 0} Episodes)`;

  const container = document.getElementById('episodes-list');
  const eps = activeSeason.episodes || [];

  if (eps.length === 0) {
    container.innerHTML = '<div class="empty-state-mini"><p>No episodes added to this season yet.</p><button class="btn-sm-primary" onclick="addNewEpisode()"><i class="fa-solid fa-plus"></i> Add Episode 1</button></div>';
    return;
  }

  container.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 50px;">Ep</th>
          <th>Episode Title</th>
          <th>Direct Stream URL (.mp4 / .m3u8)</th>
          <th style="width: 50px; text-align: right;">Action</th>
        </tr>
      </thead>
      <tbody>
        ${eps.map((ep, idx) => `
          <tr>
            <td>
              <input type="number" class="custom-input-sm" value="${ep.episode || (idx + 1)}" onchange="updateEpisodeField(${idx}, 'episode', this.value)" style="width: 50px; padding: 6px;">
            </td>
            <td>
              <input type="text" class="custom-input-sm" value="${escapeHtml(ep.title || `Episode ${ep.episode || (idx + 1)}`)}" onchange="updateEpisodeField(${idx}, 'title', this.value)">
            </td>
            <td>
              <input type="url" class="custom-input-sm" value="${escapeHtml(ep.streamUrl || '')}" placeholder="https://..." onchange="updateEpisodeField(${idx}, 'streamUrl', this.value)">
            </td>
            <td style="text-align: right;">
              <button class="btn-action-icon danger" onclick="deleteEpisode(${idx})"><i class="fa-solid fa-trash-can"></i></button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function updateEpisodeField(idx, field, value) {
  const season = state.currentEpisodesStudio.seasons[state.activeSeasonIndex];
  if (season && season.episodes[idx]) {
    season.episodes[idx][field] = value;
    if (field === 'streamUrl') {
      season.episodes[idx].servers = [
        { name: 'Server 1 (Direct Fast CDN)', url: value, quality: '1080p', isDirect: true }
      ];
    }
  }
}

function addNewEpisode() {
  const season = state.currentEpisodesStudio.seasons[state.activeSeasonIndex];
  if (!season) return;
  if (!Array.isArray(season.episodes)) season.episodes = [];
  const nextNum = season.episodes.length + 1;
  season.episodes.push({
    episode: nextNum,
    episodeNumber: nextNum,
    number: String(nextNum).padStart(2, '0'),
    title: `Episode ${nextNum}`,
    season: season.seasonNumber || (state.activeSeasonIndex + 1),
    streamUrl: '',
    duration: '45 min'
  });
  renderEpisodesTable();
  renderSeasonsList();
}

function deleteEpisode(idx) {
  const season = state.currentEpisodesStudio.seasons[state.activeSeasonIndex];
  if (season && season.episodes) {
    season.episodes.splice(idx, 1);
    renderEpisodesTable();
    renderSeasonsList();
  }
}

async function saveEpisodesStudioChanges() {
  const s = state.currentEpisodesStudio;
  if (!s || !s.id) return;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${s.id}/episodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seasons: s.seasons })
    });
    const data = await res.json();
    if (data.success) {
      closeModal('episodes-modal');
      showToast('All seasons and episodes saved permanently!');
      loadSeries();
    } else {
      showToast(data.error || 'Failed to save episodes', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// LIVE TV CHANNELS
// ============================================================

async function loadChannels() {
  const tbody = document.getElementById('channels-tbody');
  tbody.innerHTML = '<tr><td colspan="5" class="text-center">Loading channels...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/content`);
    const data = await res.json();
    const content = data.data ? { ...data, ...data.data } : data;
    state.channels = content.liveTv || [];
    renderChannelsTable(state.channels);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center error-text">Failed to load channels.</td></tr>';
  }
}

function renderChannelsTable(channelsList) {
  const tbody = document.getElementById('channels-tbody');
  if (!channelsList || channelsList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding: 30px; color: #64748b;">No channels configured. Click "Add Channel".</td></tr>';
    return;
  }

  tbody.innerHTML = channelsList.map(c => `
    <tr>
      <td>
        <img class="table-poster" style="height: 44px; object-fit: contain; background: #000;" src="${c.logo || c.image || '/assets/fobs_logo.png'}" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="">
      </td>
      <td class="table-title-bold">${escapeHtml(c.name)}</td>
      <td><span class="badge-tag quality">${escapeHtml(c.category || 'General')}</span></td>
      <td style="font-family: var(--font-mono); font-size: 11px; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
        ${escapeHtml(c.streamUrl || '')}
      </td>
      <td class="row-actions">
        <button class="btn-action-icon edit" onclick="openEditChannelModal('${c.id}')"><i class="fa-solid fa-pen-to-square"></i></button>
        <button class="btn-action-icon danger" onclick="confirmDeleteChannel('${c.id}', '${escapeHtml(c.name)}')"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    </tr>
  `).join('');
}

function filterChannelsTable() {
  const query = document.getElementById('channel-search-input').value.trim().toLowerCase();
  const filtered = state.channels.filter(c => !query || (c.name && c.name.toLowerCase().includes(query)));
  renderChannelsTable(filtered);
}

function openAddChannelModal() {
  document.getElementById('channel-form').reset();
  document.getElementById('channel-id').value = '';
  document.getElementById('channel-modal-title').innerHTML = '<i class="fa-solid fa-tower-broadcast"></i> Add Live Channel';
  openModal('channel-modal');
}

function openEditChannelModal(id) {
  const ch = state.channels.find(c => c.id === id);
  if (!ch) return;

  document.getElementById('channel-id').value = ch.id;
  document.getElementById('channel-name').value = ch.name || '';
  document.getElementById('channel-category').value = ch.category || 'Bangladesh';
  document.getElementById('channel-logo').value = ch.logo || ch.image || '';
  document.getElementById('channel-stream').value = ch.streamUrl || '';

  document.getElementById('channel-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Channel';
  openModal('channel-modal');
}

async function handleChannelSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('channel-id').value.trim();
  const payload = {
    id: id || `ch_${Date.now()}`,
    name: document.getElementById('channel-name').value.trim(),
    category: document.getElementById('channel-category').value,
    logo: document.getElementById('channel-logo').value.trim(),
    image: document.getElementById('channel-logo').value.trim(),
    streamUrl: document.getElementById('channel-stream').value.trim(),
    isCustom: true
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/channel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal('channel-modal');
      showToast('Live Channel saved permanently!');
      loadChannels();
      loadDashboardData();
    } else {
      showToast(data.error || 'Failed to save channel', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteChannel(id, name) {
  if (!confirm(`Are you sure you want to delete "${name}"?`)) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/channel/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Channel deleted.');
      loadChannels();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// POPUP NOTICES & ANNOUNCEMENTS
// ============================================================

async function loadAnnouncements() {
  const container = document.getElementById('announcements-cards-grid');
  container.innerHTML = '<div class="empty-state">Loading notices & popup announcements...</div>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications`);
    const data = await res.json();
    state.announcements = data.notifications || [];
    renderAnnouncements(state.announcements);
  } catch (err) {
    container.innerHTML = '<div class="empty-state error-text">Failed to load notices.</div>';
  }
}

function renderAnnouncements(list) {
  const container = document.getElementById('announcements-cards-grid');
  if (!list || list.length === 0) {
    container.innerHTML = '<div class="empty-state"><p>No notices created yet.</p><button class="btn-primary" onclick="openAddNotificationModal()"><i class="fa-solid fa-plus"></i> Create Notice</button></div>';
    return;
  }

  container.innerHTML = list.map(item => {
    const likes = item.likes || 0;
    const dislikes = item.dislikes || 0;
    const commentsCount = Array.isArray(item.comments) ? item.comments.length : 0;
    const isPopup = !!item.isPopup;
    const hasPoll = !!(item.poll && item.poll.enabled && Array.isArray(item.poll.options));
    const totalVotes = hasPoll ? item.poll.options.reduce((s, o) => s + (Number(o.votes) || 0), 0) : 0;

    return `
      <div class="card glass announcement-card">
        ${item.image ? `<img class="announcement-banner" src="${item.image}" alt="">` : ''}
        <div class="announcement-body">
          <div class="announcement-tags-row">
            <span class="tag-pill">${escapeHtml(item.tag || (hasPoll ? 'POLL' : 'NOTICE'))}</span>
            <span class="announcement-date">${formatDate(item.createdAt)}</span>
          </div>
          <h4>${escapeHtml(item.title)}</h4>
          ${item.message ? `<p>${escapeHtml(item.message)}</p>` : ''}

          ${hasPoll ? `
            <div style="margin: 10px 0; padding: 10px 12px; border-radius: 10px; background: rgba(0,242,254,0.06); border: 1px solid rgba(0,242,254,0.2);">
              <div style="font-size: 12px; font-weight: 700; color: #00f2fe; margin-bottom: 8px; display:flex; justify-content:space-between;">
                <span><i class="fa-solid fa-square-poll-vertical"></i> ${escapeHtml(item.poll.question || 'Viewer Poll')}</span>
                <span style="color:#94a3b8; font-weight:600;">${totalVotes} votes</span>
              </div>
              ${item.poll.options.map(opt => {
                const v = Number(opt.votes) || 0;
                const pct = totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0;
                return `
                  <div style="margin-bottom: 6px;">
                    <div style="display:flex; justify-content:space-between; font-size:11.5px; color:#e2e8f0; margin-bottom:2px;">
                      <span>${escapeHtml(opt.text)}</span>
                      <span style="color:#38bdf8; font-weight:600;">${pct}% (${v})</span>
                    </div>
                    <div style="height:6px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;">
                      <div style="height:100%; width:${pct}%; background:linear-gradient(90deg,#00f2fe,#4facfe); border-radius:99px;"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}

          <div class="announcement-reactions-row">
            ${hasPoll ? `
              <span class="reaction-pill-badge like" onclick="openPollVotersModal('${item.id}')" style="cursor:pointer; background:rgba(0,242,254,0.14); color:#00f2fe;" title="Click to see who voted for which option">
                <i class="fa-solid fa-square-poll-vertical"></i> ${totalVotes} Votes (View Voters)
              </span>
            ` : `
              <span class="reaction-pill-badge like"><i class="fa-solid fa-thumbs-up"></i> ${likes} Likes</span>
              <span class="reaction-pill-badge dislike"><i class="fa-solid fa-thumbs-down"></i> ${dislikes} Dislikes</span>
            `}
            <span class="reaction-pill-badge comments" onclick="openNoticeCommentsModal('${item.id}')" title="Click to view & reply to comments">
              <i class="fa-solid fa-comments"></i> ${commentsCount} Comments${hasPoll ? ' &amp; Reply' : ''}
            </span>
          </div>
        </div>

        <div class="announcement-actions-bar">
          <label class="toggle-control" title="Toggle active popup on app launch">
            <input type="checkbox" ${isPopup ? 'checked' : ''} onchange="toggleNoticePopup('${item.id}')">
            <span class="toggle-slider"></span>
            <span class="toggle-label" style="font-size: 11.5px;">${isPopup ? (hasPoll ? 'Active Poll' : 'Active Popup') : (hasPoll ? 'Closed Poll' : 'Normal Notice')}</span>
          </label>
          <div style="display: flex; gap: 6px;">
            <button class="btn-action-icon edit" onclick="openEditNotificationModal('${item.id}')" title="Edit"><i class="fa-solid fa-pen-to-square"></i></button>
            <button class="btn-action-icon danger" onclick="confirmDeleteNotification('${item.id}', '${escapeHtml(item.title)}')"><i class="fa-solid fa-trash-can"></i></button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function toggleAdminPollFields(enabled) {
  const builder = document.getElementById('notif-poll-builder');
  if (!builder) return;
  builder.style.display = enabled ? 'block' : 'none';
  if (enabled) {
    const listEl = document.getElementById('notif-poll-options-list');
    if (listEl && listEl.children.length < 2) {
      renderAdminPollOptions([]);
    }
  }
}

function addAdminPollOptionInput(value = '', optId = '') {
  const listEl = document.getElementById('notif-poll-options-list');
  if (!listEl) return;
  if (listEl.children.length >= 6) {
    showToast('Maximum 6 poll options allowed', 'error');
    return;
  }
  const idx = listEl.children.length + 1;
  const row = document.createElement('div');
  row.className = 'admin-poll-opt-row';
  row.style.cssText = 'display:flex; gap:8px; align-items:center;';
  row.innerHTML = `
    <input type="text" class="admin-poll-opt-input" data-opt-id="${escapeHtml(optId || ('opt_' + Date.now() + '_' + idx))}" value="${escapeHtml(value)}" placeholder="Option ${idx}" style="flex:1;">
    <button type="button" class="btn-action-icon danger" onclick="this.parentElement.remove()" title="Remove Option"><i class="fa-solid fa-xmark"></i></button>
  `;
  listEl.appendChild(row);
}

function renderAdminPollOptions(options = []) {
  const listEl = document.getElementById('notif-poll-options-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  const items = Array.isArray(options) && options.length >= 2 ? options : [{ text: '' }, { text: '' }];
  items.slice(0, 6).forEach((o, i) => addAdminPollOptionInput(o.text || '', o.id || `opt_${i + 1}`));
}

window.toggleAdminPollFields = toggleAdminPollFields;
window.addAdminPollOptionInput = addAdminPollOptionInput;

function openPollVotersModal(notifId) {
  const notif = (state.announcements || []).find(n => n.id === notifId);
  if (!notif || !notif.poll) return;

  const titleEl = document.getElementById('poll-voters-modal-title');
  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-square-poll-vertical" style="color:#00f2fe;"></i> Voters: ${escapeHtml(notif.poll.question || notif.title || 'Poll')}`;

  const opts = Array.isArray(notif.poll.options) ? notif.poll.options : [];
  const optMap = {};
  opts.forEach(o => { optMap[o.id] = o.text; });

  const userVotes = (notif.poll.userVotes && typeof notif.poll.userVotes === 'object') ? notif.poll.userVotes : {};
  const entries = Object.entries(userVotes).map(([uid, val]) => {
    const optId = typeof val === 'string' ? val : val?.optionId;
    const uName = typeof val === 'object' && val?.userName ? val.userName : 'Viewer';
    const at = typeof val === 'object' && val?.at ? val.at : '';
    return { uid, uName, optId, optText: optMap[optId] || optId || 'Unknown', at };
  }).sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

  const sumEl = document.getElementById('poll-voters-summary');
  if (sumEl) {
    sumEl.innerHTML = `<div style="display:flex; flex-wrap:wrap; gap:8px;">` + opts.map(o =>
      `<span style="padding:4px 10px; border-radius:99px; background:rgba(0,242,254,0.12); border:1px solid rgba(0,242,254,0.28); color:#e2e8f0; font-size:12px;">${escapeHtml(o.text)}: <strong style="color:#00f2fe;">${Number(o.votes) || 0}</strong></span>`
    ).join('') + `</div>`;
  }

  const tbody = document.getElementById('poll-voters-tbody');
  if (tbody) {
    if (entries.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:24px; color:#94a3b8;">No votes recorded yet.</td></tr>';
    } else {
      tbody.innerHTML = entries.map(e => `
        <tr>
          <td style="color:#fff; font-weight:600;">${escapeHtml(e.uName)} <span style="color:#64748b; font-size:11px;">(${escapeHtml(e.uid)})</span></td>
          <td><span style="padding:3px 10px; border-radius:99px; background:rgba(56,189,248,0.16); color:#38bdf8; font-size:12px; font-weight:600;">${escapeHtml(e.optText)}</span></td>
          <td style="font-size:11.5px; color:#94a3b8;">${e.at ? new Date(e.at).toLocaleString() : '—'}</td>
        </tr>
      `).join('');
    }
  }

  openModal('poll-voters-modal');
}
window.openPollVotersModal = openPollVotersModal;

function openAddNotificationModal() {
  document.getElementById('notification-form').reset();
  document.getElementById('notif-id').value = '';
  document.getElementById('notif-tag').value = 'NOTICE';
  document.getElementById('notif-ispopup').checked = true;
  const pollChk = document.getElementById('notif-poll-enabled');
  if (pollChk) pollChk.checked = false;
  const pollQ = document.getElementById('notif-poll-question');
  if (pollQ) pollQ.value = '';
  renderAdminPollOptions([]);
  toggleAdminPollFields(false);
  const subBtn = document.getElementById('notif-submit-btn');
  if (subBtn) subBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publish Notice';
  document.getElementById('notification-modal-title').innerHTML = '<i class="fa-solid fa-bullhorn"></i> Create In-App Popup Notice';
  openModal('notification-modal');
}

function openAddPollModal() {
  document.getElementById('notification-form').reset();
  document.getElementById('notif-id').value = '';
  document.getElementById('notif-tag').value = 'POLL';
  document.getElementById('notif-ispopup').checked = true;
  const pollChk = document.getElementById('notif-poll-enabled');
  if (pollChk) pollChk.checked = true;
  const pollQ = document.getElementById('notif-poll-question');
  if (pollQ) pollQ.value = '';
  renderAdminPollOptions([]);
  toggleAdminPollFields(true);
  const subBtn = document.getElementById('notif-submit-btn');
  if (subBtn) subBtn.innerHTML = '<i class="fa-solid fa-square-poll-vertical"></i> Publish Poll';
  document.getElementById('notification-modal-title').innerHTML = '<i class="fa-solid fa-square-poll-vertical" style="color:#00f2fe;"></i> Create In-App Poll';
  openModal('notification-modal');
}
window.openAddPollModal = openAddPollModal;

function openEditNotificationModal(id) {
  const notif = state.announcements.find(n => n.id === id);
  if (!notif) return;

  document.getElementById('notif-id').value = notif.id;
  document.getElementById('notif-title').value = notif.title || '';
  document.getElementById('notif-tag').value = notif.tag || 'NOTICE';
  document.getElementById('notif-message').value = notif.message || '';
  document.getElementById('notif-image').value = notif.image || '';
  document.getElementById('notif-linktext').value = notif.linkText || '';
  document.getElementById('notif-link').value = notif.link || '';
  document.getElementById('notif-ispopup').checked = !!notif.isPopup;

  const pollEnabled = !!(notif.poll && notif.poll.enabled && Array.isArray(notif.poll.options) && notif.poll.options.length >= 2);
  const pollChk = document.getElementById('notif-poll-enabled');
  if (pollChk) pollChk.checked = pollEnabled;
  const pollQ = document.getElementById('notif-poll-question');
  if (pollQ) pollQ.value = pollEnabled ? (notif.poll.question || '') : '';
  renderAdminPollOptions(pollEnabled ? notif.poll.options : []);
  toggleAdminPollFields(pollEnabled);

  document.getElementById('notification-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Popup Notice';
  openModal('notification-modal');
}

async function handleNotificationSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('notif-id').value.trim();
  const pollEnabled = !!document.getElementById('notif-poll-enabled')?.checked;
  let poll = null;
  if (pollEnabled) {
    const q = (document.getElementById('notif-poll-question')?.value || '').trim();
    const opts = Array.from(document.querySelectorAll('#notif-poll-options-list .admin-poll-opt-input'))
      .map((inp, idx) => ({
        id: inp.dataset.optId || `opt_${idx + 1}`,
        text: inp.value.trim()
      }))
      .filter(o => o.text.length > 0);
    if (opts.length < 2) {
      showToast('Please enter at least 2 poll options', 'error');
      return;
    }
    poll = { enabled: true, question: q, options: opts };
  }
  const payload = {
    id: id || `notif_${Date.now()}`,
    title: document.getElementById('notif-title').value.trim(),
    tag: document.getElementById('notif-tag').value.trim() || 'NOTICE',
    message: document.getElementById('notif-message').value.trim(),
    image: document.getElementById('notif-image').value.trim(),
    linkText: document.getElementById('notif-linktext').value.trim(),
    link: document.getElementById('notif-link').value.trim(),
    poll,
    isPopup: document.getElementById('notif-ispopup').checked,
    active: true
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal('notification-modal');
      showToast('Notice published successfully! Pop-up status updated.');
      loadAnnouncements();
      loadDashboardData();
    } else {
      showToast(data.error || 'Failed to save notice', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleNoticePopup(id) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications/${id}/toggle-popup`, { method: 'PATCH' });
    const data = await res.json();
    if (data.success) {
      showToast(`Popup notice status: ${data.isPopup ? 'Active on App Launch' : 'Disabled'}`);
      loadAnnouncements();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteNotification(id, title) {
  if (!confirm(`Are you sure you want to delete notice "${title}"?`)) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Notice deleted.');
      loadAnnouncements();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// RUNNING NOTICE (BREAKING NEWS MARQUEE TICKER) MANAGEMENT
// ============================================================

async function loadRunningNotices() {
  const tbody = document.getElementById('running-notices-tbody');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 24px; color: #94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading running notices...</td></tr>';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices`);
    const data = await res.json();
    state.runningNotices = (data && data.notices) || [];
    renderRunningNotices(state.runningNotices);
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 24px; color: #ef4444;">Failed to load running notices.</td></tr>';
    }
  }
}

function renderRunningNotices(list) {
  const tbody = document.getElementById('running-notices-tbody');
  const countBadge = document.getElementById('running-notices-total-badge');
  const previewContainer = document.getElementById('active-running-notice-preview');
  const navBadge = document.getElementById('badge-running-active');

  if (countBadge) {
    countBadge.innerText = `${list.length} Notices`;
  }

  const activeNotice = list.find(n => n.isActive === true);

  if (navBadge) {
    navBadge.style.display = activeNotice ? 'inline-block' : 'none';
  }

  // Render preview card
  if (previewContainer) {
    if (activeNotice) {
      previewContainer.innerHTML = `
        <div style="background: rgba(220, 38, 38, 0.15); border: 1px solid rgba(220, 38, 38, 0.4); border-radius: 12px; padding: 14px 18px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
            <strong style="color: #ffffff; font-size: 15px;">${escapeHtml(activeNotice.title)}</strong>
            <span style="font-size: 11.5px; color: #fca5a5;">${formatDate(activeNotice.createdAt)}</span>
          </div>
          <div style="background: rgba(0,0,0,0.3); border-left: 3px solid #ef4444; padding: 8px 12px; border-radius: 6px; font-size: 13px; color: #fecaca; margin-bottom: 8px; font-family: monospace;">
            <i class="fa-solid fa-bullhorn" style="margin-right: 6px; color: #ef4444;"></i>${escapeHtml(activeNotice.tickerText)}
          </div>
          ${activeNotice.content ? `<p style="font-size: 13px; color: #cbd5e1; margin: 0; line-height: 1.5; white-space: pre-wrap;">${escapeHtml(activeNotice.content)}</p>` : ''}
        </div>
      `;
    } else {
      previewContainer.innerHTML = `
        <div style="text-align: center; padding: 16px; color: #94a3b8;">
          <i class="fa-solid fa-bell-slash" style="font-size: 20px; margin-bottom: 6px; display: block; opacity: 0.5;"></i>
          <span>No running notice is currently active on the ticker. Toggle one active below.</span>
        </div>
      `;
    }
  }

  if (!tbody) return;

  if (!list || list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 36px 16px; color: #94a3b8;">
          <p style="margin-bottom: 12px; font-size: 14px;">No running notices created yet.</p>
          <button class="btn-primary" onclick="openNewRunningNoticeModal()" style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);">
            <i class="fa-solid fa-plus"></i> Create First Running Notice
          </button>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(item => {
    const isActive = !!item.isActive;
    return `
      <tr style="${isActive ? 'background: rgba(239, 68, 68, 0.08);' : ''}">
        <td style="text-align: center; vertical-align: middle;">
          <label style="cursor: pointer; display: inline-flex; align-items: center; justify-content: center;">
            <input type="checkbox" ${isActive ? 'checked' : ''} onchange="toggleRunningNoticeActive('${item.id}', this.checked)" style="width: 18px; height: 18px; accent-color: #ef4444; cursor: pointer;">
          </label>
        </td>
        <td style="vertical-align: middle;">
          <strong style="color: #ffffff; font-size: 13.5px; display: block;">${escapeHtml(item.title)}</strong>
          ${isActive ? '<span style="display: inline-block; font-size: 10.5px; font-weight: 800; background: #dc2626; color: #fff; padding: 1px 6px; border-radius: 4px; margin-top: 3px;">ACTIVE ON TICKER</span>' : ''}
        </td>
        <td style="vertical-align: middle; color: #e2e8f0; font-size: 13px;">
          <div style="max-width: 380px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${escapeHtml(item.tickerText)}
          </div>
          ${item.content ? `<small style="color: #94a3b8; font-size: 11.5px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(item.content)}</small>` : ''}
        </td>
        <td style="vertical-align: middle; color: #94a3b8; font-size: 12.5px;">
          ${formatDate(item.createdAt)}
        </td>
        <td style="text-align: right; vertical-align: middle;">
          <div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
            <button class="btn-sm-secondary" onclick="openRunningNoticeCommentsModal('${item.id}')" title="View &amp; Reply Comments" style="padding: 6px 10px; border-radius: 6px; background: rgba(56,189,248,0.18); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); cursor: pointer;">
              <i class="fa-solid fa-comments"></i> ${Array.isArray(item.comments) ? item.comments.length : 0}
            </button>
            <button class="btn-sm-secondary" onclick="openEditRunningNoticeModal('${item.id}')" title="Edit Notice" style="padding: 6px 10px; border-radius: 6px; background: rgba(255,255,255,0.08); color: #fff; border: none; cursor: pointer;">
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button class="btn-sm-danger" onclick="deleteRunningNotice('${item.id}')" title="Delete Notice" style="padding: 6px 10px; border-radius: 6px; background: rgba(239,68,68,0.2); color: #fca5a5; border: 1px solid rgba(239,68,68,0.3); cursor: pointer;">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function openRunningNoticeCommentsModal(noticeId) {
  const notice = (state.runningNotices || []).find(n => n.id === noticeId);
  if (!notice) return;
  let modal = document.getElementById('running-notice-comments-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'running-notice-comments-modal';
    modal.className = 'modal-overlay';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);display:none;align-items:center;justify-content:center;z-index:9999;padding:16px;';
    modal.innerHTML = `
      <div class="glass" style="width:100%;max-width:600px;max-height:85vh;overflow-y:auto;border-radius:16px;padding:20px;border:1px solid rgba(255,255,255,0.12);background:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 id="rnCommentsModalTitle" style="margin:0;color:#fff;font-size:16px;">Running Notice Comments</h3>
          <button onclick="document.getElementById('running-notice-comments-modal').style.display='none'" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">&times;</button>
        </div>
        <div id="rnCommentsModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
  }
  document.getElementById('rnCommentsModalTitle').textContent = `Comments: ${notice.title || 'Running Notice'}`;
  renderRunningNoticeCommentsModalBody(notice);
  modal.style.display = 'flex';
}
window.openRunningNoticeCommentsModal = openRunningNoticeCommentsModal;

function renderRunningNoticeCommentsModalBody(notice) {
  const body = document.getElementById('rnCommentsModalBody');
  if (!body) return;
  const comments = Array.isArray(notice.comments) ? notice.comments : [];
  if (comments.length === 0) {
    body.innerHTML = '<div style="text-align:center;padding:30px;color:#94a3b8;">No comments on this running notice yet.</div>';
    return;
  }
  body.innerHTML = comments.slice().reverse().map(c => {
    const repliesHtml = Array.isArray(c.replies) && c.replies.length > 0
      ? c.replies.map(r => `
          <div style="margin-top:6px;padding:7px 10px;border-radius:8px;background:rgba(0,242,254,0.1);border-left:3px solid #00f2fe;">
            <div style="font-size:11px;color:#00f2fe;font-weight:700;">${escapeHtml(r.author || 'FOBS TV Admin')} <span style="color:#64748b;font-weight:400;">• ${formatDate(r.createdAt)}</span></div>
            <div style="font-size:12.5px;color:#f1f5f9;margin-top:2px;">${escapeHtml(r.text || '')}</div>
          </div>
        `).join('')
      : '';
    return `
      <div style="padding:12px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="color:#38bdf8;font-size:13px;">${escapeHtml(c.name || 'FOBS Member')}</strong>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="font-size:11px;color:#64748b;">${formatDate(c.createdAt)}</span>
            <button onclick="deleteRunningNoticeAdminComment('${notice.id}','${c.id}')" style="background:rgba(239,68,68,0.18);color:#f87171;border:none;border-radius:5px;padding:3px 7px;cursor:pointer;font-size:11px;" title="Delete"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
        <div style="color:#e2e8f0;font-size:13px;margin:6px 0;">${escapeHtml(c.text || '')}</div>
        ${repliesHtml}
        <div style="display:flex;gap:8px;margin-top:8px;">
          <input type="text" id="rn-reply-input-${c.id}" placeholder="Write admin reply..." style="flex:1;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(15,23,42,0.8);color:#fff;font-size:12.5px;" />
          <button onclick="sendRunningNoticeCommentReply('${notice.id}','${c.id}')" class="btn-primary" style="padding:6px 12px;font-size:12px;">Reply</button>
        </div>
      </div>
    `;
  }).join('');
}

async function sendRunningNoticeCommentReply(noticeId, commentId) {
  const input = document.getElementById(`rn-reply-input-${commentId}`);
  const replyText = input ? input.value.trim() : '';
  if (!replyText) { showToast('Please type a reply message', 'warning'); return; }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices/${encodeURIComponent(noticeId)}/comments/${encodeURIComponent(commentId)}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: replyText, author: 'FOBS TV Admin' })
    });
    const data = await res.json();
    if (data.success) {
      showToast('Running notice reply sent!');
      const notice = (state.runningNotices || []).find(n => n.id === noticeId);
      if (notice && Array.isArray(notice.comments)) {
        const c = notice.comments.find(x => x.id === commentId);
        if (c) {
          if (!Array.isArray(c.replies)) c.replies = [];
          c.replies.push(data.reply);
          renderRunningNoticeCommentsModalBody(notice);
        }
      }
    } else {
      showToast(data.error || 'Failed to reply', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}
window.sendRunningNoticeCommentReply = sendRunningNoticeCommentReply;

async function deleteRunningNoticeAdminComment(noticeId, commentId) {
  if (!confirm('Delete this comment?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices/${encodeURIComponent(noticeId)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Comment deleted');
      const notice = (state.runningNotices || []).find(n => n.id === noticeId);
      if (notice && Array.isArray(notice.comments)) {
        notice.comments = notice.comments.filter(x => x.id !== commentId);
        renderRunningNoticeCommentsModalBody(notice);
        renderRunningNotices(state.runningNotices);
      }
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}
window.deleteRunningNoticeAdminComment = deleteRunningNoticeAdminComment;

function openNewRunningNoticeModal() {
  const form = document.getElementById('running-notice-form');
  if (form) form.reset();
  document.getElementById('rn-id').value = '';
  document.getElementById('rn-is-active').checked = true;
  document.getElementById('running-notice-modal-title').innerHTML = '<i class="fa-solid fa-newspaper" style="color: #ef4444;"></i> Create Running Notice';
  openModal('running-notice-modal');
}

function openEditRunningNoticeModal(id) {
  const notice = (state.runningNotices || []).find(n => n.id === id);
  if (!notice) return;

  document.getElementById('rn-id').value = notice.id;
  document.getElementById('rn-title').value = notice.title || '';
  document.getElementById('rn-ticker-text').value = notice.tickerText || '';
  document.getElementById('rn-content').value = notice.content || notice.details || '';
  document.getElementById('rn-is-active').checked = !!notice.isActive;
  document.getElementById('running-notice-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square" style="color: #ef4444;"></i> Edit Running Notice';
  openModal('running-notice-modal');
}

async function handleSaveRunningNotice(e) {
  e.preventDefault();
  const id = document.getElementById('rn-id').value.trim();
  const title = document.getElementById('rn-title').value.trim();
  const tickerText = document.getElementById('rn-ticker-text').value.trim();
  const content = document.getElementById('rn-content').value.trim();
  const isActive = document.getElementById('rn-is-active').checked;

  if (!title || !tickerText) {
    showToast('Title and Ticker Headline are required', 'error');
    return;
  }

  const payload = {
    id: id || undefined,
    title,
    tickerText,
    content,
    isActive
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data && data.success) {
      showToast('Running Notice saved successfully!');
      closeModal('running-notice-modal');
      loadRunningNotices();
    } else {
      showToast(data.error || 'Failed to save notice', 'error');
    }
  } catch (err) {
    showToast('Error saving notice: ' + err.message, 'error');
  }
}

async function toggleRunningNoticeActive(id, forcedStatus) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices/${id}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: forcedStatus })
    });
    const data = await res.json();
    if (data && data.success) {
      showToast(forcedStatus ? 'Notice set as active on ticker!' : 'Notice deactivated.');
      loadRunningNotices();
    } else {
      showToast(data.error || 'Failed to toggle status', 'error');
      loadRunningNotices();
    }
  } catch (err) {
    showToast('Error updating status: ' + err.message, 'error');
    loadRunningNotices();
  }
}

async function deleteRunningNotice(id) {
  if (!confirm('Are you sure you want to delete this running notice?')) return;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/running-notices/${id}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (data && data.success) {
      showToast('Notice deleted successfully.');
      loadRunningNotices();
    } else {
      showToast(data.error || 'Failed to delete notice', 'error');
    }
  } catch (err) {
    showToast('Error deleting notice: ' + err.message, 'error');
  }
}

// NOTICE COMMENTS & ENGAGEMENT MODAL
let currentNoticeReactionsData = null;

async function openNoticeCommentsModal(notifId) {
  const notif = state.announcements.find(n => n.id === notifId);
  if (!notif) return;
  state.activeNoticeId = notifId;

  const likes = notif.likes || 0;
  const dislikes = notif.dislikes || 0;
  const total = likes + dislikes;
  const ratio = total > 0 ? Math.round((likes / total) * 100) : 50;

  document.getElementById('notice-comments-modal-title').innerHTML = `<i class="fa-solid fa-comments"></i> ${escapeHtml(notif.title)}`;
  document.getElementById('modal-likes-count').innerText = likes;
  document.getElementById('modal-dislikes-count').innerText = dislikes;
  document.getElementById('modal-ratio-fill').style.width = `${ratio}%`;
  document.getElementById('modal-ratio-text').innerText = `${ratio}% Positive Reactions`;

  switchNoticeModalTab('comments');
  renderNoticeCommentsList(notif.comments || []);
  openModal('notice-comments-modal');

  // Refresh latest comments (including user replies & comment likers) + notice reactions from server
  try {
    const [reactRes, cmtRes] = await Promise.all([
      authFetch(`${API_BASE}/api/admin/notifications/${encodeURIComponent(notifId)}/reactions`),
      authFetch(`${API_BASE}/api/admin/notifications/${encodeURIComponent(notifId)}/comments`)
    ]);
    const rData = await reactRes.json().catch(() => null);
    if (rData && rData.success) {
      currentNoticeReactionsData = rData;
      const lCount = rData.totalLikes || (rData.likes ? rData.likes.length : 0);
      const dCount = rData.totalDislikes || (rData.dislikes ? rData.dislikes.length : 0);
      const tot = lCount + dCount;
      const rat = tot > 0 ? Math.round((lCount / tot) * 100) : 50;

      document.getElementById('modal-likes-count').innerText = lCount;
      document.getElementById('modal-dislikes-count').innerText = dCount;
      document.getElementById('modal-ratio-fill').style.width = `${rat}%`;
      document.getElementById('modal-ratio-text').innerText = `${rat}% Positive Reactions`;

      renderNoticeReactionsList(rData);
    }
    const cData = await cmtRes.json().catch(() => null);
    if (cData && cData.success && Array.isArray(cData.comments)) {
      notif.comments = cData.comments;
      renderNoticeCommentsList(cData.comments);
    }
  } catch (_) {}
}

function switchNoticeModalTab(tab) {
  const btnComments = document.getElementById('btn-tab-notice-comments');
  const btnReactions = document.getElementById('btn-tab-notice-reactions');
  const viewComments = document.getElementById('notice-tab-content-comments');
  const viewReactions = document.getElementById('notice-tab-content-reactions');

  if (tab === 'comments') {
    if (btnComments) btnComments.className = 'btn-sm-primary';
    if (btnReactions) btnReactions.className = 'btn-sm-secondary';
    if (viewComments) viewComments.style.display = 'block';
    if (viewReactions) viewReactions.style.display = 'none';
  } else {
    if (btnComments) btnComments.className = 'btn-sm-secondary';
    if (btnReactions) btnReactions.className = 'btn-sm-primary';
    if (viewComments) viewComments.style.display = 'none';
    if (viewReactions) viewReactions.style.display = 'block';
  }
}

function renderNoticeReactionsList(data) {
  const likesList = document.getElementById('notice-likes-list');
  const dislikesList = document.getElementById('notice-dislikes-list');
  const likeBadge = document.getElementById('notice-reactions-like-count');
  const dislikeBadge = document.getElementById('notice-reactions-dislike-count');

  const likes = data.likes || [];
  const dislikes = data.dislikes || [];
  if (likeBadge) likeBadge.innerText = likes.length;
  if (dislikeBadge) dislikeBadge.innerText = dislikes.length;

  if (likesList) {
    if (likes.length === 0) {
      likesList.innerHTML = '<div style="color: #64748b; font-size: 12px; padding: 10px 0;">No likes yet.</div>';
    } else {
      likesList.innerHTML = likes.map(u => `
        <div style="display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.03); padding: 8px 10px; border-radius: 8px;">
          <img src="${u.avatar}" style="width: 28px; height: 28px; border-radius: 50%;" alt="">
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 12.5px; font-weight: 600; color: #10b981;">${escapeHtml(u.userName || 'User')}</div>
            <div style="font-size: 11px; color: #64748b;">${formatDate(u.time)}</div>
          </div>
        </div>
      `).join('');
    }
  }

  if (dislikesList) {
    if (dislikes.length === 0) {
      dislikesList.innerHTML = '<div style="color: #64748b; font-size: 12px; padding: 10px 0;">No dislikes yet.</div>';
    } else {
      dislikesList.innerHTML = dislikes.map(u => `
        <div style="display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.03); padding: 8px 10px; border-radius: 8px;">
          <img src="${u.avatar}" style="width: 28px; height: 28px; border-radius: 50%;" alt="">
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 12.5px; font-weight: 600; color: #ef4444;">${escapeHtml(u.userName || 'User')}</div>
            <div style="font-size: 11px; color: #64748b;">${formatDate(u.time)}</div>
          </div>
        </div>
      `).join('');
    }
  }
}

function extractCommentReactorsForAdmin(c) {
  if (Array.isArray(c.likesList) || Array.isArray(c.dislikesList)) {
    return {
      likes: Array.isArray(c.likesList) ? c.likesList : [],
      dislikes: Array.isArray(c.dislikesList) ? c.dislikesList : []
    };
  }
  const likes = [];
  const dislikes = [];
  if (c.userReactions && typeof c.userReactions === 'object') {
    for (const [uid, r] of Object.entries(c.userReactions)) {
      const type = typeof r === 'string' ? r : r?.type;
      const userName = (typeof r === 'object' && r?.userName) ? r.userName : ('User ' + String(uid).slice(-4));
      const time = (typeof r === 'object' && r?.time) ? r.time : c.createdAt;
      const avatar = (typeof r === 'object' && r?.avatar) ? r.avatar : ('https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(userName));
      const entry = { userId: uid, userName, time, avatar };
      if (type === 'like') likes.push(entry);
      else if (type === 'dislike') dislikes.push(entry);
    }
  }
  return { likes, dislikes };
}

function toggleCommentReactorsDrawer(commentId) {
  const el = document.getElementById(`notice-comment-reactors-${commentId}`);
  if (!el) return;
  el.style.display = (el.style.display === 'none' || !el.style.display) ? 'block' : 'none';
}

function renderNoticeCommentsList(comments) {
  const listEl = document.getElementById('modal-comments-list');
  const countBadge = document.getElementById('modal-comments-count-badge') || document.getElementById('modal-comments-count');
  if (countBadge) countBadge.innerText = comments.length;
  if (!listEl) return;

  if (comments.length === 0) {
    listEl.innerHTML = '<div class="empty-state-mini">No comments posted on this announcement yet.</div>';
    return;
  }

  listEl.innerHTML = comments.map(c => {
    const reactors = extractCommentReactorsForAdmin(c);
    const likesCount = reactors.likes.length || Number(c.likes) || 0;
    const dislikesCount = reactors.dislikes.length || Number(c.dislikes) || 0;

    const repliesHtml = (Array.isArray(c.replies) && c.replies.length > 0) ? `
      <div style="margin-top: 8px; margin-left: 12px; border-left: 2px solid #00f2fe; padding-left: 8px;">
        ${c.replies.map(r => {
          const isUserRep = r.role === 'user';
          return `
            <div style="background: ${isUserRep ? 'rgba(99,102,241,0.12)' : 'rgba(0,242,254,0.08)'}; border-radius: 6px; padding: 6px 10px; margin-top: 4px;">
              <div style="font-size: 11px; font-weight: 700; color: ${isUserRep ? '#a5b4fc' : '#00f2fe'};">
                ${isUserRep
                  ? `<i class="fa-solid fa-user"></i> ${escapeHtml(r.author || c.name || 'Viewer')} <span style="font-size:9.5px; padding:1px 5px; border-radius:4px; background:rgba(165,180,252,0.16); color:#c7d2fe; margin-left:4px;">User Reply</span>`
                  : `<i class="fa-solid fa-shield-halved"></i> ${escapeHtml(r.author || 'FOBS TV Admin')}`
                }
                <span style="font-size: 10px; color: #94a3b8; font-weight: 400;"> • ${formatDate(r.createdAt)}</span>
              </div>
              <div style="font-size: 12px; color: #fff; margin-top: 2px;">${escapeHtml(r.text)}</div>
            </div>
          `;
        }).join('')}
      </div>
    ` : '';

    const reactorsListHtml = `
      <div id="notice-comment-reactors-${c.id}" style="display: none; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: rgba(15,23,42,0.85); border: 1px solid rgba(56,189,248,0.2);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-size:11px; font-weight:700; color:#cbd5e1;">
          <span>Comment Reactions Breakdown</span>
          <span style="color:#10b981;">👍 ${likesCount}</span>
          <span style="color:#ef4444;">👎 ${dislikesCount}</span>
        </div>
        ${(reactors.likes.length === 0 && reactors.dislikes.length === 0)
          ? '<div style="font-size: 11.5px; color: #64748b;">No likes or dislikes on this comment yet.</div>'
          : `
            <div style="display: flex; flex-direction: column; gap: 5px; max-height: 150px; overflow-y: auto;">
              ${reactors.likes.map(u => `
                <div style="display:flex; align-items:center; gap:8px; background:rgba(16,185,129,0.08); padding:5px 8px; border-radius:6px;">
                  <img src="${escapeHtml(u.avatar || '')}" style="width:22px; height:22px; border-radius:50%;" alt="">
                  <span style="font-size:12px; font-weight:600; color:#34d399; flex:1;">${escapeHtml(u.userName || 'Viewer')}</span>
                  <span style="font-size:10px; color:#10b981; font-weight:700;">👍 Liked</span>
                  <span style="font-size:10px; color:#64748b;">${formatDate(u.time)}</span>
                </div>
              `).join('')}
              ${reactors.dislikes.map(u => `
                <div style="display:flex; align-items:center; gap:8px; background:rgba(239,68,68,0.08); padding:5px 8px; border-radius:6px;">
                  <img src="${escapeHtml(u.avatar || '')}" style="width:22px; height:22px; border-radius:50%;" alt="">
                  <span style="font-size:12px; font-weight:600; color:#f87171; flex:1;">${escapeHtml(u.userName || 'Viewer')}</span>
                  <span style="font-size:10px; color:#ef4444; font-weight:700;">👎 Disliked</span>
                  <span style="font-size:10px; color:#64748b;">${formatDate(u.time)}</span>
                </div>
              `).join('')}
            </div>
          `
        }
      </div>
    `;

    return `
      <div class="comment-item" style="flex-direction: column; align-items: stretch;">
        <div style="display: flex; gap: 10px;">
          <img class="comment-avatar" src="${c.avatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.name || 'User')}" alt="">
          <div class="comment-content" style="flex: 1;">
            <div style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
              <div>
                <span class="comment-user-name">${escapeHtml(c.name || 'Viewer')}</span>
                <span class="comment-time">${formatDate(c.createdAt)}</span>
              </div>
              <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                <button class="btn-sm-secondary" style="padding: 2px 8px; font-size: 11px; color: #34d399; border-color: rgba(16,185,129,0.3);" onclick="toggleCommentReactorsDrawer('${c.id}')" title="Click to view who liked/disliked this comment">
                  👍 ${likesCount} &nbsp; 👎 ${dislikesCount}
                </button>
                <button class="btn-sm-primary" style="padding: 2px 7px; font-size: 11px;" onclick="toggleNoticeReplyBox('${c.id}')"><i class="fa-solid fa-reply"></i> Reply</button>
                <button class="btn-action-icon danger" onclick="deleteNoticeComment('${state.activeNoticeId}', '${c.id}')" title="Delete comment"><i class="fa-solid fa-trash-can"></i></button>
              </div>
            </div>
            <div class="comment-text">${escapeHtml(c.text)}</div>
            ${reactorsListHtml}
            ${repliesHtml}
            <div id="notice-reply-box-${c.id}" style="display: none; margin-top: 8px; margin-left: 12px; gap: 6px;">
              <input type="text" id="notice-reply-input-${c.id}" class="custom-input-sm" placeholder="Write reply to ${escapeHtml(c.name || 'viewer')} as Admin..." style="flex: 1;" onkeypress="if(event.key==='Enter') sendNoticeCommentReply('${state.activeNoticeId}', '${c.id}')">
              <button class="btn-sm-primary" onclick="sendNoticeCommentReply('${state.activeNoticeId}', '${c.id}')"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function toggleNoticeReplyBox(commentId) {
  const box = document.getElementById(`notice-reply-box-${commentId}`);
  if (!box) return;
  const isHidden = box.style.display === 'none' || !box.style.display;
  box.style.display = isHidden ? 'flex' : 'none';
  if (isHidden) {
    const input = document.getElementById(`notice-reply-input-${commentId}`);
    if (input) setTimeout(() => input.focus(), 100);
  }
}

async function sendNoticeCommentReply(noticeId, commentId) {
  const input = document.getElementById(`notice-reply-input-${commentId}`);
  if (!input) return;
  const replyText = input.value.trim();
  if (!replyText) {
    showToast('Please type a reply message', 'warning');
    return;
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications/${encodeURIComponent(noticeId)}/comments/${encodeURIComponent(commentId)}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: replyText, author: 'FOBS TV Admin' })
    });
    const data = await res.json();
    if (data.success) {
      showToast('Reply published successfully!');
      input.value = '';
      const notif = state.announcements.find(n => n.id === noticeId);
      if (notif && notif.comments) {
        const c = notif.comments.find(x => x.id === commentId);
        if (c) {
          if (!Array.isArray(c.replies)) c.replies = [];
          c.replies.push(data.reply);
          renderNoticeCommentsList(notif.comments);
        }
      }
    } else {
      showToast(data.error || 'Failed to send reply', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteNoticeComment(notifId, commentId) {
  if (!confirm('Delete this user comment?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/notifications/${notifId}/comments/${commentId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Comment deleted.');
      // Refresh local cache and UI
      await loadAnnouncements();
      openNoticeCommentsModal(notifId);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// MEDIA COMMENTS & COMMUNITY REVIEWS
// ============================================================

async function loadAllComments() {
  const tbody = document.getElementById('comments-tbody');
  tbody.innerHTML = '<tr><td colspan="6" class="text-center">Loading user comments stream...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/comments?limit=150`);
    const data = await res.json();
    state.comments = data.comments || [];
    renderCommentsTable(state.comments);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center error-text">Failed to load comments feed.</td></tr>';
  }
}

function renderCommentsTable(commentsList) {
  const tbody = document.getElementById('comments-tbody');
  if (!commentsList || commentsList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 30px; color: #64748b;">No comments found.</td></tr>';
    return;
  }

  tbody.innerHTML = commentsList.map(c => {
    const repliesHtml = (Array.isArray(c.replies) && c.replies.length > 0) ? `
      <div style="margin-top: 6px;">
        ${c.replies.map(r => `
          <div style="background: rgba(0,242,254,0.08); border-left: 2px solid #00f2fe; padding: 4px 8px; border-radius: 4px; margin-top: 4px; font-size: 12px;">
            <span style="color: #00f2fe; font-weight: 700;"><i class="fa-solid fa-shield-halved"></i> ${escapeHtml(r.author || 'Admin')}:</span>
            <span style="color: #cbd5e1;">${escapeHtml(r.text)}</span>
            <span style="color: #64748b; font-size: 10px; margin-left: 6px;">${formatDate(r.createdAt)}</span>
          </div>
        `).join('')}
      </div>
    ` : '';

    return `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 10px;">
            <img class="comment-avatar" src="${c.userAvatar || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.userName || 'User')}" alt="">
            <div>
              <div class="table-title-bold" style="font-size: 13.5px;">${escapeHtml(c.userName || 'Viewer')}</div>
              <div class="table-meta-sub">${escapeHtml(c.userId || 'Guest')}</div>
            </div>
          </div>
        </td>
        <td>
          <strong style="color: var(--primary); font-size: 13px;">${escapeHtml(c.mediaTitle || 'Media')}</strong>
        </td>
        <td style="max-width: 380px;">
          <div style="font-size: 13px; color: #e2e8f0; line-height: 1.4;">${escapeHtml(c.text)}</div>
          ${c.imageUrl ? `<a href="${c.imageUrl}" target="_blank"><img class="comment-photo-preview" src="${c.imageUrl}" alt="Attached photo"></a>` : ''}
          ${repliesHtml}
        </td>
        <td><span style="color: #38bdf8; font-weight: 700;"><i class="fa-solid fa-thumbs-up"></i> ${c.likes || 0}</span></td>
        <td style="font-size: 12px; color: #94a3b8;">${formatDate(c.createdAt)}</td>
        <td class="row-actions">
          <button class="btn-action-icon edit" onclick="openCommentReplyModal('${c.mediaId}', '${c.id}', '${escapeHtml(c.userName || 'Viewer')}', '${escapeHtml(c.text || '')}')" title="Reply to viewer comment" style="margin-right: 4px;">
            <i class="fa-solid fa-reply"></i>
          </button>
          <button class="btn-action-icon danger" onclick="confirmDeleteMediaComment('${c.mediaId}', '${c.id}')" title="Delete comment"><i class="fa-solid fa-trash-can"></i></button>
        </td>
      </tr>
    `;
  }).join('');
}

function openCommentReplyModal(mediaId, commentId, userName, commentText) {
  document.getElementById('reply-media-id').value = mediaId || '';
  document.getElementById('reply-comment-id').value = commentId || '';
  document.getElementById('reply-modal-meta').innerText = `Replying to ${userName || 'Viewer'}`;
  document.getElementById('reply-modal-quote').innerText = `"${commentText || ''}"`;
  document.getElementById('reply-text').value = '';
  openModal('comment-reply-modal');
  setTimeout(() => document.getElementById('reply-text').focus(), 150);
}

async function handleCommentReplySubmit(e) {
  e.preventDefault();
  const mediaId = document.getElementById('reply-media-id').value;
  const commentId = document.getElementById('reply-comment-id').value;
  const replyText = document.getElementById('reply-text').value.trim();
  if (!replyText) return;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/comments/${encodeURIComponent(mediaId)}/${encodeURIComponent(commentId)}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: replyText, author: 'FOBS TV Admin' })
    });
    const data = await res.json();
    if (data.success) {
      closeModal('comment-reply-modal');
      showToast('Admin reply saved & visible to viewer!');
      loadAllComments();
    } else {
      showToast(data.error || 'Failed to post reply', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function filterCommentsTable() {
  const query = document.getElementById('comments-search-input').value.trim().toLowerCase();
  const filtered = state.comments.filter(c => {
    return !query || (c.userName && c.userName.toLowerCase().includes(query)) ||
      (c.text && c.text.toLowerCase().includes(query)) ||
      (c.mediaTitle && c.mediaTitle.toLowerCase().includes(query));
  });
  renderCommentsTable(filtered);
}

async function confirmDeleteMediaComment(mediaId, commentId) {
  if (!confirm('Are you sure you want to delete this comment?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/comments/${mediaId}/${commentId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Comment removed.');
      loadAllComments();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// v3.3.5 APP AUDIENCE & ACTIVE DEVICES
// ============================================================

let userAudienceFilter = 'registered';
let userVersionFilter = '3.3.5'; // Default to v3.3.5 & Registered Members

function setUserVersionFilter(ver) {
  userVersionFilter = ver;
  updateUserStatsCounts();
  filterUsersTable();
}

function setUserVersionFilterQuick(ver) {
  const sel = document.getElementById('users-version-filter');
  if (sel) sel.value = ver;
  setUserVersionFilter(ver);
}

function getUserCategory(u) {
  if (!u) return 'app';
  const plat = (u.platform || '').toLowerCase();
  const model = (u.deviceModel || '').toLowerCase();
  const ua = (u.userAgent || '').toLowerCase();

  const isExe = plat.includes('exe') || plat.includes('pc') || plat.includes('win') || plat.includes('electron') ||
                model.includes('pc') || model.includes('exe') || model.includes('windows') ||
                ua.includes('fobs-tv-pc-app') || ua.includes('electron') || ua.includes('windows');
  if (isExe) return 'exe';

  const isTv = plat.includes('tv') || model.includes('tv') ||
               ua.includes('android tv') || ua.includes('leanback') || ua.includes('smarttv') || ua.includes('smart-tv') || ua.includes('mitv') || ua.includes('aft');
  if (isTv) return 'tv';

  return 'app';
}

function updateUserStatsCounts() {
  let list = state.users || [];
  if (userVersionFilter === '3.3.5') {
    list = list.filter(u => u.appVersion === '3.3.5' || (u.appVersion && u.appVersion.includes('3.3.5')));
  } else if (userVersionFilter === 'older') {
    list = list.filter(u => !(u.appVersion === '3.3.5' || (u.appVersion && u.appVersion.includes('3.3.5'))));
  }

  const appCount = list.filter(u => getUserCategory(u) === 'app').length;
  const tvCount = list.filter(u => getUserCategory(u) === 'tv').length;
  const exeCount = list.filter(u => getUserCategory(u) === 'exe').length;
  const regCount = list.filter(u => u.type === 'Registered Member' || (u.email && u.email.includes('@') && u.email !== 'Google User' && !u.email.includes('@placeholder.'))).length;
  const onlineCount = list.filter(u => u.isOnline || u.status === 'Online Now').length;

  if (document.getElementById('users-stat-devices')) document.getElementById('users-stat-devices').innerText = list.length;
  if (document.getElementById('users-stat-app')) document.getElementById('users-stat-app').innerText = appCount;
  if (document.getElementById('users-stat-tv')) document.getElementById('users-stat-tv').innerText = tvCount;
  if (document.getElementById('users-stat-exe')) document.getElementById('users-stat-exe').innerText = exeCount;
  if (document.getElementById('users-stat-registered')) document.getElementById('users-stat-registered').innerText = regCount;
  if (document.getElementById('users-stat-online')) document.getElementById('users-stat-online').innerText = onlineCount;

  if (document.getElementById('chip-count-all')) document.getElementById('chip-count-all').innerText = list.length;
  if (document.getElementById('chip-count-app')) document.getElementById('chip-count-app').innerText = appCount;
  if (document.getElementById('chip-count-tv')) document.getElementById('chip-count-tv').innerText = tvCount;
  if (document.getElementById('chip-count-exe')) document.getElementById('chip-count-exe').innerText = exeCount;
  if (document.getElementById('chip-count-registered')) document.getElementById('chip-count-registered').innerText = regCount;
  if (document.getElementById('chip-count-online')) document.getElementById('chip-count-online').innerText = onlineCount;

  // Sync mobile category dropdown options
  const mSelect = document.getElementById('users-mobile-category-select');
  if (mSelect) {
    const opts = mSelect.options;
    if (opts[0]) opts[0].text = `🌐 All Audience (${list.length})`;
    if (opts[1]) opts[1].text = `📱 Mobile App (${appCount})`;
    if (opts[2]) opts[2].text = `📺 Android TV (${tvCount})`;
    if (opts[3]) opts[3].text = `💻 Windows PC (${exeCount})`;
    if (opts[4]) opts[4].text = `🛡️ Members (${regCount})`;
    if (opts[5]) opts[5].text = `🟢 Online Now (${onlineCount})`;
  }
}

async function loadUsers() {
  const tbody = document.getElementById('users-tbody');
  tbody.innerHTML = '<tr><td colspan="9" class="text-center">Loading v3.3.5 audience...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/users`);
    const data = await res.json();
    state.users = data.users || data.devices || [];

    updateUserStatsCounts();
    filterUsersTable();
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="9" class="text-center error-text">Failed to load v3.3.5 audience.</td></tr>';
  }
}

let usersCurrentPage = 1;
const USERS_PAGE_SIZE = 10;

function changeUsersPage(delta) {
  usersCurrentPage += delta;
  if (usersCurrentPage < 1) usersCurrentPage = 1;
  filterUsersTable(false);
}
window.changeUsersPage = changeUsersPage;

function toggleUserRowDetails(userId) {
  const drawer = document.getElementById(`drawer-${userId}`);
  const btn = document.getElementById(`btn-toggle-${userId}`);
  if (!drawer) return;
  const isHidden = (drawer.style.display === 'none' || !drawer.style.display);
  drawer.style.display = isHidden ? 'block' : 'none';
  if (btn) {
    const icon = btn.querySelector('i');
    if (icon) icon.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
  }
}
window.toggleUserRowDetails = toggleUserRowDetails;

function toggleUserActionDropdown(event, userId) {
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }
  const menu = document.getElementById(`user-actions-menu-${userId}`);
  if (!menu) return;
  const isAlreadyActive = menu.classList.contains('active');
  closeAllUserActionDropdowns();
  if (!isAlreadyActive) {
    const btn = event ? (event.currentTarget || event.target) : null;
    if (btn && btn.getBoundingClientRect) {
      const rect = btn.getBoundingClientRect();
      if (rect.bottom + 230 > window.innerHeight) {
        menu.classList.add('dropup');
      } else {
        menu.classList.remove('dropup');
      }
    }
    menu.classList.add('active');
  }
}
window.toggleUserActionDropdown = toggleUserActionDropdown;

function closeAllUserActionDropdowns() {
  document.querySelectorAll('.user-actions-dropdown-menu.active').forEach(m => {
    m.classList.remove('active');
  });
}
window.closeAllUserActionDropdowns = closeAllUserActionDropdowns;

// Global outside-click dismiss for user action menus
document.addEventListener('click', (e) => {
  if (!e.target.closest('.user-action-dropdown-wrap')) {
    closeAllUserActionDropdowns();
  }
});

function handleUserAction(action, userId) {
  closeAllUserActionDropdowns();
  if (action === 'history') {
    openUserHistoryModal(userId);
  } else if (action === 'alert') {
    openSendUserAlertModal(userId);
  } else if (action === 'email') {
    adminEditUserEmail(userId);
  } else if (action === 'block') {
    confirmToggleBlockUser(userId);
  } else if (action === 'copy') {
    const u = (state.users || []).find(x => String(x.id) === String(userId) || String(x.googleId) === String(userId)) || {};
    const textToCopy = (u.email && u.email.includes('@') && u.email !== 'Google User')
      ? u.email
      : (u.ip || u.id || u.googleId || userId);
    copyToClipboard(textToCopy);
  }
}
window.handleUserAction = handleUserAction;

function getUserCategoryLabel(u) {
  const cat = getUserCategory(u);
  if (cat === 'exe') return '<i class="fa-brands fa-windows" style="color: #c084fc;"></i> EXE';
  if (cat === 'tv') return '<i class="fa-solid fa-tv" style="color: #fbbf24;"></i> TV';
  return '<i class="fa-brands fa-android" style="color: #38bdf8;"></i> App';
}
window.getUserCategoryLabel = getUserCategoryLabel;

function setUserAudienceFilter(type) {
  userAudienceFilter = type;
  document.querySelectorAll('#tab-users .btn-filter-chip').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.getElementById(`chip-users-${type}`);
  if (activeBtn) activeBtn.classList.add('active');
  const mSelect = document.getElementById('users-mobile-category-select');
  if (mSelect && mSelect.value !== type) mSelect.value = type;
  filterUsersTable(true);
}

function setUserVersionFilter(val) {
  userVersionFilter = val;
  const dSelect = document.getElementById('users-version-filter');
  const mSelect = document.getElementById('users-mobile-version-select');
  if (dSelect && dSelect.value !== val) dSelect.value = val;
  if (mSelect && mSelect.value !== val) mSelect.value = val;
  filterUsersTable(true);
}
window.setUserVersionFilter = setUserVersionFilter;

function filterUsersTable(resetPage = true) {
  if (resetPage) usersCurrentPage = 1;
  const query = (document.getElementById('users-search-input')?.value || '').trim().toLowerCase();
  const filtered = (state.users || []).filter(u => {
    // Version filter
    if (userVersionFilter === '3.3.5') {
      const isV320 = u.appVersion === '3.3.5' || (u.appVersion && u.appVersion.includes('3.3.5'));
      if (!isV320) return false;
    } else if (userVersionFilter === 'older') {
      const isV320 = u.appVersion === '3.3.5' || (u.appVersion && u.appVersion.includes('3.3.5'));
      if (isV320) return false;
    }

    // Platform / Audience filter
    if (userAudienceFilter === 'app' && getUserCategory(u) !== 'app') return false;
    if (userAudienceFilter === 'tv' && getUserCategory(u) !== 'tv') return false;
    if (userAudienceFilter === 'exe' && getUserCategory(u) !== 'exe') return false;
    if (userAudienceFilter === 'registered') {
      const isReg = u.type === 'Registered Member' || (u.email && u.email.includes('@') && u.email !== 'Google User' && !u.email.includes('@placeholder.'));
      if (!isReg) return false;
    }
    if (userAudienceFilter === 'devices' && u.type === 'Registered Member') return false;
    if (userAudienceFilter === 'online' && !u.isOnline && u.status !== 'Online Now') return false;

    // Search query
    if (!query) return true;
    return (u.name && u.name.toLowerCase().includes(query)) ||
      (u.id && String(u.id).toLowerCase().includes(query)) ||
      (u.googleId && String(u.googleId).toLowerCase().includes(query)) ||
      (u.email && u.email.toLowerCase().includes(query)) ||
      (u.ip && u.ip.toLowerCase().includes(query)) ||
      (u.deviceModel && u.deviceModel.toLowerCase().includes(query)) ||
      (u.platform && u.platform.toLowerCase().includes(query)) ||
      (u.appVersion && u.appVersion.toLowerCase().includes(query));
  });

  renderUsersTable(filtered);
}

function renderUsersTable(usersList) {
  const tbody = document.getElementById('users-tbody');
  const paginationBar = document.getElementById('users-pagination-bar');
  const paginationInfo = document.getElementById('users-pagination-info');
  const pageIndicator = document.getElementById('users-page-indicator');
  const btnPrev = document.getElementById('btn-users-prev');
  const btnNext = document.getElementById('btn-users-next');

  if (!usersList || usersList.length === 0) {
    let emptyMsg = 'No audience records matching this filter.';
    if (userAudienceFilter === 'app') emptyMsg = 'No Mobile App audience found on this filter.';
    else if (userAudienceFilter === 'tv') emptyMsg = 'No Android TV audience found on this filter.';
    else if (userAudienceFilter === 'exe') emptyMsg = 'No Windows PC (EXE) audience found on this filter.';
    else if (userAudienceFilter === 'registered') emptyMsg = 'No registered Google accounts found on v3.3.5.';
    else if (userAudienceFilter === 'online') emptyMsg = 'No users online in the last 10 minutes.';
    tbody.innerHTML = `<tr><td colspan="9" class="text-center" style="padding: 36px; color: #64748b;">${emptyMsg}</td></tr>`;
    if (paginationBar) paginationBar.style.display = 'none';
    return;
  }

  const total = usersList.length;
  const totalPages = Math.ceil(total / USERS_PAGE_SIZE) || 1;
  if (usersCurrentPage > totalPages) usersCurrentPage = totalPages;
  if (usersCurrentPage < 1) usersCurrentPage = 1;

  const startIdx = (usersCurrentPage - 1) * USERS_PAGE_SIZE;
  const endIdx = Math.min(startIdx + USERS_PAGE_SIZE, total);
  const pagedList = usersList.slice(startIdx, endIdx);

  if (paginationBar) {
    paginationBar.style.display = 'flex';
    if (paginationInfo) paginationInfo.textContent = `Showing ${startIdx + 1}–${endIdx} of ${total} audience records`;
    if (pageIndicator) pageIndicator.textContent = `Page ${usersCurrentPage} of ${totalPages}`;
    if (btnPrev) btnPrev.disabled = (usersCurrentPage <= 1);
    if (btnNext) btnNext.disabled = (usersCurrentPage >= totalPages);
  }

  tbody.innerHTML = pagedList.map(u => {
    const isOnline = Boolean(u.isOnline || u.status === 'Online Now');
    const isReg = u.type === 'Registered Member' || u.type === 'App Member';
    const hasEmail = Boolean(u.email && u.email.includes('@') && u.email !== 'Google User' && !u.email.includes('@placeholder.'));
    const displayEmail = hasEmail ? u.email : '';
    const rawIp = u.ip || (u.email && (u.email.includes('.') && !u.email.includes('@')) ? u.email.replace('IP: ', '') : '');
    const displayName = (u.name && u.name !== 'User' && u.name !== 'App Member' && u.name !== 'Mobile App User')
      ? u.name
      : (displayEmail ? displayEmail.split('@')[0] : (isReg ? 'Registered Member' : (u.deviceModel || 'App Device')));

    const avatarHtml = isReg && u.picture
      ? `<div style="position: relative; display: inline-block;">
           <img src="${escapeHtml(u.picture)}" alt="${escapeHtml(displayName)}" style="width: 36px; height: 36px; border-radius: 50%; object-fit: cover; border: 1.5px solid #c084fc;">
           ${isOnline ? '<span class="pulse-dot-green" style="position: absolute; bottom: 0; right: 0; border: 1.5px solid #0f172a;"></span>' : ''}
         </div>`
      : `<div style="position: relative; display: inline-block;">
           <div style="width: 36px; height: 36px; border-radius: 50%; background: ${isReg ? 'linear-gradient(135deg, #a855f7, #6366f1)' : 'rgba(56, 189, 248, 0.15)'}; color: ${isReg ? '#fff' : '#38bdf8'}; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; border: 1px solid ${isReg ? 'rgba(168,85,247,0.4)' : 'rgba(56,189,248,0.3)'};">
             <i class="${isReg ? 'fa-solid fa-user' : 'fa-brands fa-android'}"></i>
           </div>
           ${isOnline ? '<span class="pulse-dot-green" style="position: absolute; bottom: 0; right: 0; border: 1.5px solid #0f172a;"></span>' : ''}
         </div>`;

    const devicesCount = u.linkedDevices ? u.linkedDevices.length : (u.devicesCount || 1);
    const rawVer = u.appVersion || u.version || '3.3.5';
    const cleanVer = String(rawVer).startsWith('v') ? rawVer : ('v' + rawVer);
    const isV320 = String(rawVer).includes('3.3.5');
    const safeUserId = String(u.id || u.googleId || '').replace(/['"]/g, '');

    return `
      <tr id="user-row-${escapeHtml(safeUserId)}" class="user-data-row">
        <!-- MOBILE CARD VIEW (Active on screens <= 768px) -->
        <td class="user-mobile-card-td" colspan="9">
          <div class="user-mobile-card-header" onclick="toggleUserRowDetails('${escapeHtml(safeUserId)}')">
            <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
              ${avatarHtml}
              <div style="min-width: 0; flex: 1;">
                <div class="table-title-bold" style="font-size: 13.5px; color: ${isReg ? '#f8fafc' : '#e2e8f0'}; display: flex; align-items: center; gap: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  <span style="overflow: hidden; text-overflow: ellipsis;">${escapeHtml(displayName)}</span>
                  ${u.isBlocked ? '<span style="font-size: 9px; background: rgba(239, 68, 68, 0.2); color: #f87171; padding: 1px 5px; border-radius: 4px; font-weight: 800;">BANNED</span>' : ''}
                </div>
                <div style="display: flex; align-items: center; gap: 6px; margin-top: 3px; flex-wrap: wrap;">
                  <span class="badge-tag" style="background: ${isV320 ? 'rgba(34, 197, 94, 0.15)' : 'rgba(234, 179, 8, 0.15)'}; color: ${isV320 ? '#4ade80' : '#facc15'}; border: 1px solid ${isV320 ? 'rgba(34, 197, 94, 0.35)' : 'rgba(234, 179, 8, 0.35)'}; font-size: 10px; padding: 1px 6px;">
                    ${escapeHtml(cleanVer)}
                  </span>
                  <span class="badge-tag" style="font-size: 10px; padding: 1px 6px;">
                    ${getUserCategoryLabel(u)}
                  </span>
                </div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
              <span class="user-mobile-status-pill">
                ${isOnline
                  ? '<span class="status-pill-online" style="padding: 3px 8px; font-size: 11px;"><span class="pulse-dot-green"></span> Online</span>'
                  : '<span class="status-pill-offline" style="padding: 3px 8px; font-size: 11px;">Offline</span>'}
              </span>
              <button type="button" class="btn-accordion-toggle" id="btn-toggle-${escapeHtml(safeUserId)}" style="width: 28px; height: 28px; border-radius: 6px; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.1); color: #94a3b8; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                <i class="fa-solid fa-chevron-down" style="font-size: 11px; transition: transform 0.2s;"></i>
              </button>
            </div>
          </div>

          <!-- Active Media strip on mobile -->
          <div class="user-mobile-media-strip" style="margin-top: 8px; padding: 6px 10px; background: rgba(0, 0, 0, 0.25); border-radius: 6px; font-size: 11.5px;">
            ${u.currentMedia ? `
              <span style="color: #38bdf8; font-weight: 700;">
                <i class="fa-solid fa-play" style="font-size: 9.5px; color: #00f2fe; margin-right: 4px;"></i>
                ${escapeHtml(u.currentMedia.title)} ${u.currentMedia.season ? 'S' + u.currentMedia.season : ''}${u.currentMedia.episode ? 'E' + u.currentMedia.episode : ''}
              </span>
              <span style="color: #94a3b8; font-size: 10.5px; margin-left: 6px;">(${u.currentMedia.isPlaying ? 'Watching' : 'Paused'})</span>
            ` : `
              <span style="color: #64748b;">
                <i class="fa-regular fa-compass" style="font-size: 10px; margin-right: 4px;"></i> Browsing Catalog
              </span>
            `}
          </div>

          <!-- Collapsible Dropdown Details (Toggled on click) -->
          <div class="user-mobile-drawer" id="drawer-${escapeHtml(safeUserId)}" style="display: none; margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255, 255, 255, 0.08);">
            <div style="display: grid; grid-template-columns: 1fr; gap: 8px; font-size: 12px; margin-bottom: 12px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="color: #94a3b8;"><i class="fa-solid fa-envelope" style="color: #c084fc; width: 16px;"></i> Email:</span>
                <span style="font-weight: 600; color: #f1f5f9; user-select: all;">${escapeHtml(displayEmail || 'Guest Profile')}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="color: #94a3b8;"><i class="fa-solid fa-network-wired" style="color: #38bdf8; width: 16px;"></i> IP &amp; Device:</span>
                <span style="color: #cbd5e1; font-family: var(--font-mono); font-size: 11px;">${escapeHtml(rawIp || 'Direct')} &bull; ${escapeHtml(u.deviceModel || 'Mobile')}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="color: #94a3b8;"><i class="fa-solid fa-clock" style="color: #fbbf24; width: 16px;"></i> Last Active:</span>
                <span class="user-mobile-last-active-text" style="color: #cbd5e1;">${u.lastActiveAgo || formatTimeAgo(u.lastActive)}</span>
              </div>
            </div>

            <!-- Touch Action Buttons on Mobile -->
            <div class="user-mobile-actions-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(65px, 1fr)); gap: 6px;">
              <button type="button" class="btn-mobile-act" onclick="handleUserAction('history', '${escapeHtml(safeUserId)}')" style="background: rgba(168, 85, 247, 0.15); border: 1px solid rgba(168, 85, 247, 0.35); color: #c084fc; border-radius: 8px; padding: 7px 4px; font-size: 11px; font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer;">
                <i class="fa-solid fa-clock-rotate-left" style="font-size: 13px;"></i>
                <span>History</span>
              </button>
              <button type="button" class="btn-mobile-act" onclick="handleUserAction('alert', '${escapeHtml(safeUserId)}')" style="background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; border-radius: 8px; padding: 7px 4px; font-size: 11px; font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer;">
                <i class="fa-solid fa-paper-plane" style="font-size: 13px;"></i>
                <span>Message</span>
              </button>
              ${isReg ? `
                <button type="button" class="btn-mobile-act" onclick="handleUserAction('email', '${escapeHtml(safeUserId)}')" style="background: rgba(192, 132, 252, 0.15); border: 1px solid rgba(192, 132, 252, 0.35); color: #e9d5ff; border-radius: 8px; padding: 7px 4px; font-size: 11px; font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer;">
                  <i class="fa-solid fa-user-pen" style="font-size: 13px;"></i>
                  <span>Edit</span>
                </button>
              ` : ''}
              <button type="button" class="btn-mobile-act" onclick="handleUserAction('block', '${escapeHtml(safeUserId)}')" style="background: ${u.isBlocked ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)'}; border: 1px solid ${u.isBlocked ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)'}; color: ${u.isBlocked ? '#4ade80' : '#f87171'}; border-radius: 8px; padding: 7px 4px; font-size: 11px; font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer;">
                <i class="fa-solid ${u.isBlocked ? 'fa-unlock' : 'fa-ban'}" style="font-size: 13px;"></i>
                <span>${u.isBlocked ? 'Unblock' : 'Suspend'}</span>
              </button>
              <button type="button" class="btn-mobile-act" onclick="handleUserAction('copy', '${escapeHtml(safeUserId)}')" style="background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); color: #cbd5e1; border-radius: 8px; padding: 7px 4px; font-size: 11px; font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer;">
                <i class="fa-regular fa-copy" style="font-size: 13px;"></i>
                <span>Copy</span>
              </button>
            </div>
          </div>
        </td>

        <!-- DESKTOP CELLS (Hidden <= 768px) -->
        <td class="desktop-only-cell">
          <div style="display: flex; align-items: center; gap: 12px;">
            ${avatarHtml}
            <div>
              <div class="table-title-bold" style="font-size: 13.5px; color: ${isReg ? '#f8fafc' : '#e2e8f0'}; font-weight: 700; display: flex; align-items: center; gap: 6px;">
                ${escapeHtml(displayName)}
                ${u.isBlocked ? '<span style="font-size: 10px; background: rgba(239, 68, 68, 0.2); color: #f87171; padding: 2px 6px; border-radius: 4px; font-weight: 800;">SUSPENDED</span>' : ''}
              </div>
              ${hasEmail ? `
                <div style="font-size: 11.5px; color: #c084fc; font-weight: 600; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                  <i class="fa-regular fa-envelope" style="font-size: 10.5px;"></i> ${escapeHtml(displayEmail)}
                </div>
              ` : (isReg ? `
                <div style="font-size: 11px; color: #fbbf24; font-weight: 600; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                  <i class="fa-solid fa-envelope-circle-check" style="font-size: 10px;"></i>
                  ${displayEmail ? escapeHtml(displayEmail) : 'Registered Member'}
                </div>
              ` : `
                <div class="table-meta-sub" style="font-family: var(--font-mono); font-size: 11px; color: #64748b;">
                  ID: ${escapeHtml((u.id || u.deviceId || '').substring(0, 18))}...
                </div>
              `)}
            </div>
          </div>
        </td>
        <td class="desktop-only-cell">
          <div style="display: flex; flex-direction: column; gap: 3px;">
            ${hasEmail ? `
              <div style="font-size: 13px; font-weight: 700; color: #f1f5f9; display: flex; align-items: center; gap: 6px;">
                <i class="fa-solid fa-envelope" style="color: #c084fc; font-size: 12px;"></i>
                <span style="user-select: all; color: #e9d5ff;">${escapeHtml(displayEmail)}</span>
              </div>
              <div class="table-meta-sub" style="font-size: 11px; color: #94a3b8;">
                <i class="fa-solid fa-network-wired" style="color: #38bdf8; margin-right: 3px;"></i> IP: ${escapeHtml(rawIp || 'Direct')} &bull; ${escapeHtml(u.deviceModel || 'Mobile')}
              </div>
            ` : `
              <span style="font-weight: 600; font-size: 12.5px; color: #cbd5e1;">${escapeHtml(u.deviceModel || 'Android Phone')}</span>
              <span style="font-family: var(--font-mono); font-size: 11.5px; color: #38bdf8;">
                <i class="fa-solid fa-network-wired" style="font-size: 10px; margin-right: 3px;"></i>
                ${escapeHtml(rawIp || 'Direct Connection')}
              </span>
            `}
          </div>
        </td>
        <td class="desktop-only-cell">
          <span class="badge-tag" style="background: ${isV320 ? 'rgba(34, 197, 94, 0.15)' : 'rgba(234, 179, 8, 0.15)'}; color: ${isV320 ? '#4ade80' : '#facc15'}; border: 1px solid ${isV320 ? 'rgba(34, 197, 94, 0.35)' : 'rgba(234, 179, 8, 0.35)'}; font-weight: 700; font-size: 11px;">
            <i class="fa-solid fa-code-branch" style="font-size: 9.5px; margin-right: 3px;"></i>${escapeHtml(cleanVer)}
          </span>
        </td>
        <td class="desktop-only-cell">
          <div style="display: flex; flex-direction: column; gap: 4px;">
            <span class="badge-tag" style="background: ${isReg ? 'rgba(168, 85, 247, 0.18)' : 'rgba(56, 189, 248, 0.12)'}; color: ${isReg ? '#c084fc' : '#38bdf8'}; font-weight: 700; border: 1px solid ${isReg ? 'rgba(168, 85, 247, 0.35)' : 'rgba(56, 189, 248, 0.25)'}; width: fit-content;">
              ${isReg ? '<i class="fa-solid fa-user-shield"></i> Member' : '<i class="fa-brands fa-android"></i> Guest'}
            </span>
            ${devicesCount > 1 ? `
              <span class="badge-tag" style="background: rgba(14, 165, 233, 0.15); color: #38bdf8; font-size: 10.5px; width: fit-content;" title="${(u.linkedDevices || []).map(d => d.model + ' (' + d.platform + ')').join(', ')}">
                <i class="fa-solid fa-mobile-screen"></i> ${devicesCount} Linked Devices
              </span>
            ` : ''}
          </div>
        </td>
        <td class="desktop-only-cell user-live-media-cell">
          ${u.currentMedia ? `
            <div style="font-size: 12px; color: #38bdf8; font-weight: 700; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-play" style="color: #00f2fe; font-size: 10px;"></i>
              <span style="max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                ${escapeHtml(u.currentMedia.title)} ${u.currentMedia.season ? 'S' + u.currentMedia.season : ''}${u.currentMedia.episode ? 'E' + u.currentMedia.episode : ''}
              </span>
            </div>
            <div class="table-meta-sub" style="font-size: 10.5px; color: #94a3b8; margin-top: 2px;">
              ${u.currentMedia.isPlaying ? '🟢 Watching Now' : '⏸ Paused'}
            </div>
          ` : `
            <span style="font-size: 11.5px; color: #64748b;">
              <i class="fa-regular fa-compass" style="font-size: 10.5px; margin-right: 3px;"></i> Browsing Catalog
            </span>
          `}
        </td>
        <td class="desktop-only-cell">
          ${(() => {
            const cat = getUserCategory(u);
            if (cat === 'exe') {
              return `<span class="badge-tag" style="background: rgba(192, 132, 252, 0.18); color: #c084fc; border: 1px solid rgba(192, 132, 252, 0.4);"><i class="fa-brands fa-windows"></i> EXE (PC)</span>`;
            } else if (cat === 'tv') {
              return `<span class="badge-tag" style="background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4);"><i class="fa-solid fa-tv"></i> Android TV</span>`;
            } else {
              return `<span class="badge-tag" style="background: rgba(56, 189, 248, 0.18); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);"><i class="fa-brands fa-android"></i> App (Mobile)</span>`;
            }
          })()}
        </td>
        <td class="desktop-only-cell">
          <div style="font-size: 12.5px; font-weight: 600; color: #f1f5f9;" title="${u.lastActive}">${u.lastActiveAgo || formatTimeAgo(u.lastActive)}</div>
          <div class="table-meta-sub" style="font-size: 10.5px;">${formatDate(u.lastActive)}</div>
        </td>
        <td class="desktop-only-cell user-live-status-cell">
          ${isOnline
            ? '<span class="status-pill-online"><span class="pulse-dot-green"></span> Online Now</span>'
            : (u.status === 'Active Recently'
                ? '<span class="status-pill-recent"><i class="fa-solid fa-clock"></i> Recent</span>'
                : '<span class="status-pill-offline">Offline</span>')}
        </td>
        <td class="desktop-only-cell" style="text-align: right; position: relative;">
          <div class="user-action-dropdown-wrap">
            <button type="button" class="btn-action-dropdown-trigger" onclick="toggleUserActionDropdown(event, '${escapeHtml(safeUserId)}')" title="User Actions">
              <i class="fa-solid fa-ellipsis-vertical" style="color: #38bdf8;"></i>
              <span>Action</span>
              <i class="fa-solid fa-chevron-down" style="font-size: 9px; opacity: 0.75;"></i>
            </button>
            <div id="user-actions-menu-${escapeHtml(safeUserId)}" class="user-actions-dropdown-menu">
              <button type="button" class="user-actions-item" onclick="handleUserAction('history', '${escapeHtml(safeUserId)}')">
                <i class="fa-solid fa-clock-rotate-left" style="color: #c084fc; width: 16px;"></i>
                <span>Watch History</span>
              </button>
              <button type="button" class="user-actions-item" onclick="handleUserAction('alert', '${escapeHtml(safeUserId)}')">
                <i class="fa-solid fa-paper-plane" style="color: #38bdf8; width: 16px;"></i>
                <span>Direct Message</span>
              </button>
              ${isReg ? `
                <button type="button" class="user-actions-item" onclick="handleUserAction('email', '${escapeHtml(safeUserId)}')">
                  <i class="fa-solid fa-user-pen" style="color: #e9d5ff; width: 16px;"></i>
                  <span>Edit Email</span>
                </button>
              ` : ''}
              <button type="button" class="user-actions-item ${u.isBlocked ? 'unblock' : 'danger'}" onclick="handleUserAction('block', '${escapeHtml(safeUserId)}')">
                <i class="fa-solid ${u.isBlocked ? 'fa-unlock' : 'fa-ban'}" style="width: 16px; color: ${u.isBlocked ? '#4ade80' : '#f87171'};"></i>
                <span>${u.isBlocked ? 'Unblock User' : 'Suspend / Kick'}</span>
              </button>
              <button type="button" class="user-actions-item" onclick="handleUserAction('copy', '${escapeHtml(safeUserId)}')">
                <i class="fa-regular fa-copy" style="color: #94a3b8; width: 16px;"></i>
                <span>Copy ID / Email</span>
              </button>
            </div>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function adminEditUserEmail(userId) {
  const u = (state.users || []).find(x => String(x.id) === String(userId) || String(x.googleId) === String(userId)) || {};
  const userName = u.name || 'Member';
  const currentEmail = (u.email && u.email.includes('@') && u.email !== 'Google User') ? u.email : '';
  const newEmail = prompt(`Enter/Update Google Email for ${userName}:`, currentEmail);
  if (!newEmail || !newEmail.trim()) return;
  const clean = newEmail.trim().toLowerCase();
  if (!clean.includes('@') || !clean.endsWith('@gmail.com')) {
    alert('Please enter a valid Gmail address (ending in @gmail.com)');
    return;
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/users/${encodeURIComponent(userId)}/update-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clean, name: userName })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Email updated to ${clean} for ${userName}! 🎉`);
      u.email = clean;
      filterUsersTable(false);
    } else {
      showToast(data.error || 'Failed to update email', 'error');
    }
  } catch(e) {
    showToast(e.message, 'error');
  }
}
window.adminEditUserEmail = adminEditUserEmail;

async function purgeOldVersions() {
  if (!confirm('This will purge all legacy user sessions and devices older than v3.3.5, keeping strictly v3.3.5 verified users. Continue?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/users/purge-old`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: '3.3.5' })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Purged older records. Kept ${data.keptDevices} v3.3.5 devices and ${data.keptUsers} members.`);
      loadUsers();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ----------------------------------------------------
// LIVE USER PRESENCE STREAM & REAL-TIME ACTIONS
// ----------------------------------------------------
let _presenceEventSource = null;

function initPresenceStream() {
  if (_presenceEventSource) return;
  if (document.readyState !== 'complete') {
    if (!window._fobsPresenceDeferred) {
      window._fobsPresenceDeferred = true;
      window.addEventListener('load', () => setTimeout(initPresenceStream, 400), { once: true });
    }
    return;
  }
  try {
    const token = authToken || sessionStorage.getItem('fobs_admin_jwt') || localStorage.getItem('fobs_admin_jwt') || '';
    const es = new EventSource(`${API_BASE}/api/admin/live-presence-stream?token=${encodeURIComponent(token)}`);
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'presence_update' && payload.presence) {
          const p = payload.presence;
          const target = (state.users || []).find(u => String(u.id) === String(p.id) || String(u.googleId) === String(p.id) || String(u.deviceId) === String(p.id));
          if (target) {
            target.isOnline = p.isOnline;
            target.lastActive = p.lastActive;
            target.currentMedia = p.currentMedia;
            target.status = p.isOnline ? 'Online Now' : 'Offline';
            target.lastActiveAgo = p.isOnline ? 'Active Now' : formatTimeAgo(p.lastActive);

            // Micro-DOM update for the specific row without re-rendering the whole table:
            const safeRowId = String(target.id || target.googleId || p.id).replace(/['"]/g, '');
            const row = document.getElementById(`user-row-${safeRowId}`);
            if (row) {
              const statusCol = row.querySelector('.user-live-status-cell');
              if (statusCol) {
                statusCol.innerHTML = p.isOnline
                  ? '<span class="status-pill-online"><span class="pulse-dot-green"></span> Online Now</span>'
                  : '<span class="status-pill-offline">Offline</span>';
              }
              const mediaCol = row.querySelector('.user-live-media-cell');
              if (mediaCol) {
                if (p.currentMedia) {
                  mediaCol.innerHTML = `
                    <div style="font-size: 12px; color: #38bdf8; font-weight: 700; display: flex; align-items: center; gap: 6px;">
                      <i class="fa-solid fa-play" style="color: #00f2fe; font-size: 10px;"></i>
                      <span style="max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                        ${escapeHtml(p.currentMedia.title)} ${p.currentMedia.season ? 'S' + p.currentMedia.season : ''}${p.currentMedia.episode ? 'E' + p.currentMedia.episode : ''}
                      </span>
                    </div>
                    <div class="table-meta-sub" style="font-size: 10.5px; color: #94a3b8; margin-top: 2px;">
                      ${p.currentMedia.isPlaying ? '🟢 Watching Now' : '⏸ Paused'}
                    </div>
                  `;
                } else {
                  mediaCol.innerHTML = `
                    <span style="font-size: 11.5px; color: #64748b;">
                      <i class="fa-regular fa-compass" style="font-size: 10.5px; margin-right: 3px;"></i> Browsing Catalog
                    </span>
                  `;
                }
              }

              // Mobile card updates:
              const mobStatus = row.querySelector('.user-mobile-status-pill');
              if (mobStatus) {
                mobStatus.innerHTML = p.isOnline
                  ? '<span class="status-pill-online" style="padding: 3px 8px; font-size: 11px;"><span class="pulse-dot-green"></span> Online</span>'
                  : '<span class="status-pill-offline" style="padding: 3px 8px; font-size: 11px;">Offline</span>';
              }
              const mobMedia = row.querySelector('.user-mobile-media-strip');
              if (mobMedia) {
                if (p.currentMedia) {
                  mobMedia.innerHTML = `
                    <span style="color: #38bdf8; font-weight: 700;">
                      <i class="fa-solid fa-play" style="font-size: 9.5px; color: #00f2fe; margin-right: 4px;"></i>
                      ${escapeHtml(p.currentMedia.title)} ${p.currentMedia.season ? 'S' + p.currentMedia.season : ''}${p.currentMedia.episode ? 'E' + p.currentMedia.episode : ''}
                    </span>
                    <span style="color: #94a3b8; font-size: 10.5px; margin-left: 6px;">(${p.currentMedia.isPlaying ? 'Watching' : 'Paused'})</span>
                  `;
                } else {
                  mobMedia.innerHTML = `
                    <span style="color: #64748b;">
                      <i class="fa-regular fa-compass" style="font-size: 10px; margin-right: 4px;"></i> Browsing Catalog
                    </span>
                  `;
                }
              }
              const mobLastActive = row.querySelector('.user-mobile-last-active-text');
              if (mobLastActive) {
                mobLastActive.textContent = p.isOnline ? 'Active Now' : formatTimeAgo(p.lastActive);
              }
            }
          }
          // Update live metrics counts smoothly
          updateUserStatsCounts();
        }
      } catch (err) {}
    };
    es.onerror = () => {
      try { es.close(); } catch (_) {}
      _presenceEventSource = null;
      setTimeout(initPresenceStream, 15000);
    };
    _presenceEventSource = es;
  } catch (e) {}
}

let _activeAlertExtraTargets = [];

async function loadUserAlertThread() {
  const targetId = document.getElementById('alert-target-id')?.value || '';
  const box = document.getElementById('alert-thread-box');
  if (!box || !targetId) return;
  try {
    const extraParam = encodeURIComponent(_activeAlertExtraTargets.join(','));
    const res = await authFetch(`${API_BASE}/api/admin/users/${encodeURIComponent(targetId)}/alerts?extra=${extraParam}`);
    const data = await res.json();
    const list = (data && data.success && Array.isArray(data.messages)) ? data.messages : [];
    if (list.length === 0) {
      box.innerHTML = '<div style="color:#64748b; text-align:center; padding:10px;">No direct messages sent to this user yet.</div>';
      return;
    }
    box.innerHTML = list.map(m => {
      const replies = Array.isArray(m.replies) ? m.replies : [];
      return `
        <div style="padding:9px 11px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.2);">
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:4px;">
            <strong style="color:#e2e8f0;">${escapeHtml(m.title || 'Admin Message')}</strong>
            <span style="font-size:10.5px; color:${m.delivered ? '#34d399' : '#fbbf24'};">${m.delivered ? 'Delivered' : 'Pending'}</span>
          </div>
          <div style="color:#cbd5e1; margin-bottom:6px;">${escapeHtml(m.message || '')}</div>
          ${replies.length > 0 ? replies.map(r => `
            <div style="margin-top:6px; padding:6px 9px; border-radius:8px; background:rgba(16,185,129,0.12); border-left:3px solid #10b981;">
              <div style="font-size:11px; font-weight:700; color:#34d399;">User Reply (${escapeHtml(r.userName || 'Viewer')}):</div>
              <div style="color:#f8fafc;">${escapeHtml(r.text || '')}</div>
            </div>
          `).join('') : '<div style="font-size:11px; color:#64748b;">No reply yet</div>'}
        </div>
      `;
    }).join('');
  } catch (_) {
    box.innerHTML = '<div style="color:#f87171;">Failed to load messages.</div>';
  }
}
window.loadUserAlertThread = loadUserAlertThread;

function openSendUserAlertModal(userId) {
  const modal = document.getElementById('modal-user-alert');
  if (!modal) return;
  const u = (state.users || []).find(x => String(x.id) === String(userId) || String(x.googleId) === String(userId)) || {};
  const targetName = u.name || (u.email ? u.email.split('@')[0] : (u.deviceModel || 'Viewer'));
  _activeAlertExtraTargets = [u.id, u.googleId, u.email, u.deviceId, u.viewerId].filter(Boolean).map(String);
  const targetIdInput = document.getElementById('alert-target-id');
  const targetNameInput = document.getElementById('alert-target-name');
  const titleInput = document.getElementById('alert-msg-title');
  const bodyInput = document.getElementById('alert-msg-body');
  if (targetIdInput) targetIdInput.value = userId || '';
  if (targetNameInput) targetNameInput.value = targetName;
  if (titleInput) titleInput.value = '';
  if (bodyInput) bodyInput.value = '';
  openModal('modal-user-alert');
  loadUserAlertThread();
}
window.openSendUserAlertModal = openSendUserAlertModal;

function closeUserAlertModal() {
  closeModal('modal-user-alert');
}
window.closeUserAlertModal = closeUserAlertModal;

async function submitSendUserAlert() {
  const targetId = document.getElementById('alert-target-id').value;
  const targetName = document.getElementById('alert-target-name')?.value || '';
  const title = (document.getElementById('alert-msg-title').value || '').trim();
  const message = (document.getElementById('alert-msg-body').value || '').trim();
  const type = document.getElementById('alert-msg-type').value;

  if (!message) {
    alert('Please enter a message content');
    return;
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/users/${encodeURIComponent(targetId)}/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, message, type, extraTargets: _activeAlertExtraTargets, targetName })
    });
    const data = await res.json();
    if (data.success) {
      showToast('Notification sent! It will pop up directly in their app. 🚀', 'success');
      document.getElementById('alert-msg-body').value = '';
      loadUserAlertThread();
    } else {
      showToast(data.error || 'Failed to send alert', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}
window.submitSendUserAlert = submitSendUserAlert;

async function confirmToggleBlockUser(userId) {
  const u = (state.users || []).find(x => String(x.id) === String(userId) || String(x.googleId) === String(userId)) || {};
  const blockAction = !u.isBlocked;
  const userName = u.name || (u.email ? u.email.split('@')[0] : (u.deviceModel || 'this user'));
  const actionText = blockAction ? 'BLOCK / SUSPEND' : 'UNBLOCK';
  if (!confirm(`Are you sure you want to ${actionText} ${userName}? ${blockAction ? 'Their app playback will be stopped immediately.' : ''}`)) return;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/users/${encodeURIComponent(userId)}/toggle-block`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocked: blockAction })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`User ${userName} successfully ${blockAction ? 'suspended' : 're-activated'}!`, 'success');
      u.isBlocked = blockAction;
      filterUsersTable(false);
    } else {
      showToast(data.error || 'Failed to update user status', 'error');
    }
  } catch (e) {
    showToast(e.message, 'error');
  }
}
window.confirmToggleBlockUser = confirmToggleBlockUser;

// ============================================================
// AUDIENCE FULLSCREEN & USER WATCH HISTORY
// ============================================================

function toggleUsersFullscreen() {
  const section = document.getElementById('tab-users');
  const btn = document.getElementById('btn-users-fullscreen');
  if (!section) return;
  section.classList.toggle('users-fullscreen');
  const isFull = section.classList.contains('users-fullscreen');
  if (btn) {
    btn.innerHTML = isFull 
      ? '<i class="fa-solid fa-compress"></i> <span>Exit Full Screen</span>' 
      : '<i class="fa-solid fa-expand"></i> <span>Full Screen</span>';
    btn.classList.toggle('btn-primary', isFull);
    btn.classList.toggle('btn-secondary', !isFull);
  }
}
window.toggleUsersFullscreen = toggleUsersFullscreen;

async function openUserHistoryModal(userId) {
  const modal = document.getElementById('modal-user-history');
  const titleEl = document.getElementById('modal-user-history-title');
  const subEl = document.getElementById('modal-user-history-subtitle');
  const bodyEl = document.getElementById('modal-user-history-body');
  const countEl = document.getElementById('modal-user-history-count');
  if (!modal || !bodyEl) return;

  const u = (state.users || []).find(x => String(x.id) === String(userId) || String(x.googleId) === String(userId)) || {};
  const userName = u.name || (u.email ? u.email.split('@')[0] : (u.deviceModel || 'User'));
  const userEmail = (u.email && u.email.includes('@') && u.email !== 'Google User') ? u.email : '';

  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-clock-rotate-left" style="color: #a855f7; margin-right: 6px;"></i> Watch History: ${escapeHtml(userName)}`;
  if (subEl) subEl.textContent = userEmail ? `Account: ${userEmail} • ID: ${userId}` : `User ID: ${userId}`;
  if (countEl) countEl.textContent = 'Loading history...';
  bodyEl.innerHTML = `
    <div style="text-align: center; padding: 40px; color: #94a3b8;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 24px; color: #38bdf8; margin-bottom: 12px;"></i>
      <p>Fetching viewing history from database...</p>
    </div>
  `;
  openModal('modal-user-history');

  try {
    const res = await authFetch(`${API_BASE}/api/admin/users/${encodeURIComponent(userId)}/history`);
    const data = await res.json();
    const history = (data && data.success && Array.isArray(data.history)) ? data.history : [];

    countEl.textContent = `${history.length} watched title${history.length === 1 ? '' : 's'} recorded`;

    if (history.length === 0) {
      bodyEl.innerHTML = `
        <div style="text-align: center; padding: 48px 20px; color: #64748b;">
          <div style="width: 52px; height: 52px; border-radius: 50%; background: rgba(255, 255, 255, 0.04); display: flex; align-items: center; justify-content: center; margin: 0 auto 14px; font-size: 20px; color: #475569;">
            <i class="fa-regular fa-clock"></i>
          </div>
          <h4 style="font-size: 14px; color: #94a3b8; margin: 0 0 6px;">No Watch History Found</h4>
          <p style="font-size: 12px; color: #64748b; margin: 0;">This member hasn't watched any movies or series episodes yet.</p>
        </div>
      `;
      return;
    }

    bodyEl.innerHTML = history.map(item => {
      const isMovie = item.type === 'movie' || (!item.seasonNumber && !item.episodeNumber && item.type !== 'series');
      const itemTitle = item.title || item.mediaTitle || 'Untitled Media';
      const posterUrl = item.poster || item.posterUrl || '/images/default-poster.jpg';
      const seasonText = item.seasonNumber ? `S${item.seasonNumber}` : (item.season ? `S${item.season}` : '');
      const episodeText = item.episodeNumber ? `E${item.episodeNumber}` : (item.episode ? `E${item.episode}` : '');
      const epLabel = (seasonText || episodeText) ? `${seasonText} ${episodeText}`.trim() : '';

      const progressSec = Number(item.progressSeconds || item.currentTime || 0);
      const durationSec = Number(item.durationSeconds || item.duration || 0);
      let pct = 0;
      if (item.percentage) pct = Math.min(100, Math.max(0, Math.round(item.percentage)));
      else if (durationSec > 0) pct = Math.min(100, Math.max(0, Math.round((progressSec / durationSec) * 100)));
      
      const isCompleted = Boolean(item.completed || pct >= 92);
      const timeAgo = item.updatedAt ? formatTimeAgo(item.updatedAt) : (item.watchedAt ? formatTimeAgo(item.watchedAt) : 'Recently');
      const fullDate = item.updatedAt ? formatDate(item.updatedAt) : (item.watchedAt ? formatDate(item.watchedAt) : '');

      return `
        <div class="history-item-card">
          <img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(itemTitle)}" class="history-poster" onerror="this.src='/images/default-poster.jpg'">
          <div class="history-info">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <span class="history-title" title="${escapeHtml(itemTitle)}">${escapeHtml(itemTitle)}</span>
              <span style="font-size: 11px; color: #64748b; white-space: nowrap;" title="${escapeHtml(fullDate)}">${escapeHtml(timeAgo)}</span>
            </div>
            <div class="history-sub">
              <span class="badge-tag" style="background: ${isMovie ? 'rgba(56, 189, 248, 0.15)' : 'rgba(245, 158, 11, 0.15)'}; color: ${isMovie ? '#38bdf8' : '#fbbf24'}; border: 1px solid ${isMovie ? 'rgba(56, 189, 248, 0.3)' : 'rgba(245, 158, 11, 0.3)'}; font-size: 10.5px;">
                ${isMovie ? '🎬 Movie' : '📺 Series'}
              </span>
              ${epLabel ? `<span style="font-weight: 700; color: #e2e8f0; font-size: 11.5px;">${escapeHtml(epLabel)}</span>` : ''}
              ${item.episodeTitle ? `<span style="color: #94a3b8; font-size: 11px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">&bull; ${escapeHtml(item.episodeTitle)}</span>` : ''}
              ${isCompleted ? `
                <span class="badge-tag" style="background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.3); font-size: 10.5px;">
                  <i class="fa-solid fa-check"></i> Completed
                </span>
              ` : `
                <span style="font-size: 11px; color: #38bdf8; font-weight: 600;">${pct}% watched</span>
              `}
            </div>
            ${!isCompleted && pct > 0 ? `
              <div class="history-bar-container">
                <div class="history-bar-fill" style="width: ${pct}%;"></div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    bodyEl.innerHTML = `
      <div style="text-align: center; padding: 36px; color: #ef4444;">
        <i class="fa-solid fa-triangle-exclamation" style="font-size: 24px; margin-bottom: 8px;"></i>
        <p>Failed to load user watch history: ${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}
window.openUserHistoryModal = openUserHistoryModal;

function closeUserHistoryModal() {
  closeModal('modal-user-history');
}
window.closeUserHistoryModal = closeUserHistoryModal;

// ============================================================
// VIDEO REPORTS & STREAM DIAGNOSTICS
// ============================================================

let reportsFilter = 'all';

async function loadReports() {
  const tbody = document.getElementById('reports-tbody');
  tbody.innerHTML = '<tr><td colspan="8" class="text-center">Loading video reports...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/reports`);
    const data = await res.json();
    state.reports = data.reports || [];

    const total = state.reports.length;
    const pending = state.reports.filter(r => (r.status || 'pending').toLowerCase() === 'pending').length;
    const resolved = state.reports.filter(r => (r.status || '').toLowerCase() === 'resolved').length;

    if (document.getElementById('stat-rep-total')) document.getElementById('stat-rep-total').innerText = total;
    if (document.getElementById('stat-rep-pending')) document.getElementById('stat-rep-pending').innerText = pending;
    if (document.getElementById('stat-rep-resolved')) document.getElementById('stat-rep-resolved').innerText = resolved;

    if (document.getElementById('chip-rep-count-all')) document.getElementById('chip-rep-count-all').innerText = total;
    if (document.getElementById('chip-rep-count-pending')) document.getElementById('chip-rep-count-pending').innerText = pending;
    if (document.getElementById('chip-rep-count-resolved')) document.getElementById('chip-rep-count-resolved').innerText = resolved;

    if (document.getElementById('badge-reports-count')) document.getElementById('badge-reports-count').innerText = pending;
    if (document.getElementById('stat-reports')) document.getElementById('stat-reports').innerText = pending;

    filterReportsTable();
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center error-text">Failed to load reports.</td></tr>';
  }
}

function setReportsFilter(type) {
  reportsFilter = type;
  document.querySelectorAll('#tab-reports .btn-filter-chip').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.getElementById(`chip-rep-${type}`);
  if (activeBtn) activeBtn.classList.add('active');
  filterReportsTable();
}

function filterReportsTable() {
  const query = (document.getElementById('reports-search-input')?.value || '').trim().toLowerCase();
  const filtered = (state.reports || []).filter(r => {
    // Status filter
    const status = (r.status || 'pending').toLowerCase();
    if (reportsFilter === 'pending' && status !== 'pending') return false;
    if (reportsFilter === 'resolved' && status !== 'resolved') return false;

    // Search query
    if (!query) return true;
    return (r.mediaTitle && r.mediaTitle.toLowerCase().includes(query)) ||
      (r.reason && r.reason.toLowerCase().includes(query)) ||
      (r.details && r.details.toLowerCase().includes(query)) ||
      (r.userName && r.userName.toLowerCase().includes(query)) ||
      (r.userEmail && r.userEmail.toLowerCase().includes(query)) ||
      (r.ip && r.ip.toLowerCase().includes(query));
  });

  renderReportsTable(filtered);
}

function getReasonBadgeClass(reason) {
  const r = (reason || '').toLowerCase();
  if (r.includes('auto-sync') || r.includes('auto sync') || r.includes('সিঙ্ক')) return 'buffering';
  if (r.includes('mismatch') || r.includes('wrong') || r.includes('ভুল')) return 'audio-sync';
  if (r.includes('play') || r.includes('black') || r.includes('error')) return 'not-playing';
  if (r.includes('audio') || r.includes('sound') || r.includes('sync')) return 'audio-sync';
  if (r.includes('sub') || r.includes('bangla')) return 'sub-missing';
  if (r.includes('buffer') || r.includes('stuck') || r.includes('slow')) return 'buffering';
  return 'not-playing';
}

function renderReportsTable(reportsList) {
  const tbody = document.getElementById('reports-tbody');
  if (!reportsList || reportsList.length === 0) {
    const emptyMsg = reportsFilter === 'pending'
      ? '🎉 No pending video issue reports! All streams are working smoothly.'
      : 'No video reports matching this filter.';
    tbody.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 36px; color: #64748b;">${emptyMsg}</td></tr>`;
    return;
  }

  tbody.innerHTML = reportsList.map(r => {
    const isPending = (r.status || 'pending').toLowerCase() === 'pending';
    const reasonClass = getReasonBadgeClass(r.reason);
    const seasonEp = (r.season > 0 || r.episode > 0) ? `S${r.season || 1} : E${r.episode || 1}` : 'Single Movie';
    const cleanIp = (r.ip || '').replace('::ffff:', '');
    const hasReply = !!(r.adminReply && r.adminReply.trim());

    return `
      <tr>
        <td>
          <div style="font-weight: 700; color: #f8fafc; font-size: 13.5px;">${escapeHtml(r.mediaTitle || 'Unknown Video')}</div>
          <div class="table-meta-sub" style="font-size: 11px; color: #64748b;">ID: ${escapeHtml(r.mediaId || '')}</div>
        </td>
        <td>
          <span class="badge-tag" style="background: rgba(255,255,255,0.06); color: #e2e8f0; font-weight: 600;">
            ${seasonEp}
          </span>
          ${r.audioTrack ? `<div class="table-meta-sub" style="font-size: 10.5px; margin-top: 3px;">Audio: ${escapeHtml(r.audioTrack)}</div>` : ''}
        </td>
        <td>
          <span class="report-reason-badge ${reasonClass}">
            <i class="fa-solid fa-triangle-exclamation"></i>
            ${escapeHtml(r.reason || 'Playback Issue')}
          </span>
        </td>
        <td>
          ${r.details ? `<div class="report-user-quote">${escapeHtml(r.details)}</div>` : '<span style="color: #64748b; font-size: 12px; font-style: italic;">No extra details provided</span>'}
          ${hasReply ? `
            <div style="margin-top: 6px; padding: 6px 10px; background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(59, 130, 246, 0.35); border-radius: 6px; font-size: 11.5px; color: #93c5fd; display: flex; align-items: flex-start; gap: 6px;">
              <i class="fa-solid fa-reply" style="margin-top: 2px;"></i>
              <div>
                <strong>Admin Reply:</strong> ${escapeHtml(r.adminReply)}
                ${r.replyRead ? '<span style="color: #34d399; margin-left: 6px; font-size: 10.5px;"><i class="fa-solid fa-check-double"></i> Seen by user</span>' : '<span style="color: #fbbf24; margin-left: 6px; font-size: 10.5px;"><i class="fa-solid fa-paper-plane"></i> Sent to app</span>'}
              </div>
            </div>
          ` : ''}
        </td>
        <td>
          <div style="font-size: 12.5px; font-weight: 600; color: #e2e8f0;">${escapeHtml(r.userName || 'Viewer')}</div>
          <div class="table-meta-sub" style="font-size: 11px; color: #94a3b8;">${escapeHtml(r.userEmail || cleanIp || 'Mobile App')}</div>
        </td>
        <td>
          <div style="font-size: 12.5px; color: #f1f5f9;">${formatTimeAgo(r.createdAt)}</div>
          <div class="table-meta-sub" style="font-size: 10.5px;">${formatDate(r.createdAt)}</div>
        </td>
        <td>
          ${isPending
            ? '<span class="badge-tag" style="background: rgba(239, 68, 68, 0.18); color: #f87171; font-weight: 700; border: 1px solid rgba(239, 68, 68, 0.4);"><i class="fa-solid fa-clock"></i> Pending</span>'
            : '<span class="badge-tag" style="background: rgba(16, 185, 129, 0.18); color: #34d399; font-weight: 700; border: 1px solid rgba(16, 185, 129, 0.4);"><i class="fa-solid fa-check-double"></i> Resolved</span>'}
        </td>
        <td style="text-align: right;">
          <div style="display: flex; gap: 6px; justify-content: flex-end;">
            <button class="btn-action-icon reply" onclick="openReportReplyModal('${r.id || r._id}')" title="Reply to User (In-App Popup)" style="color: #60a5fa; border-color: rgba(96, 165, 250, 0.3);">
              <i class="fa-solid fa-reply"></i>
            </button>
            ${isPending ? `
              <button class="btn-action-icon resolve" onclick="resolveReport('${r.id || r._id}')" title="Mark Resolved">
                <i class="fa-solid fa-check"></i>
              </button>
            ` : ''}
            ${r.streamUrl ? `
              <button class="btn-action-icon test" onclick="window.open('${escapeHtml(r.streamUrl)}', '_blank')" title="Test Stream URL">
                <i class="fa-solid fa-play"></i>
              </button>
            ` : ''}
            <button class="btn-action-icon delete" onclick="deleteReport('${r.id || r._id}')" title="Delete Report">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function resolveReport(reportId) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reports/${reportId}/resolve`, {
      method: 'POST'
    });
    const data = await res.json();
    if (data.success) {
      showToast('Report marked as resolved!');
      loadReports();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteReport(reportId) {
  if (!confirm('Are you sure you want to permanently delete this report?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reports/${reportId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (data.success) {
      showToast('Report deleted.');
      loadReports();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openReportReplyModal(reportId) {
  const report = (state.reports || []).find(r => (String(r.id) === String(reportId) || String(r._id) === String(reportId)));
  if (!report) {
    showToast('Report details not found.', 'error');
    return;
  }

  const idEl = document.getElementById('report-reply-id');
  const metaEl = document.getElementById('report-reply-meta');
  const quoteEl = document.getElementById('report-reply-quote');
  const textEl = document.getElementById('report-reply-text');

  if (idEl) idEl.value = report.id || report._id;
  if (metaEl) metaEl.textContent = `To: ${report.userName || 'Viewer'} (${report.userEmail || 'In-App User'}) • Media: ${report.mediaTitle || 'Video'}`;
  if (quoteEl) quoteEl.textContent = `Report: "${report.reason || ''} ${report.details ? '- ' + report.details : ''}"`;
  const urBox = document.getElementById('report-user-replies-box');
  if (urBox) {
    const uReplies = Array.isArray(report.userReplies) ? report.userReplies : [];
    if (uReplies.length > 0) {
      urBox.style.display = 'block';
      urBox.innerHTML = `<div style="font-size:11.5px; color:#34d399; font-weight:700; margin-bottom:6px;">User Replies (${uReplies.length}):</div>` + uReplies.map(ur => `
        <div style="padding:7px 10px; border-radius:8px; background:rgba(16,185,129,0.12); border-left:3px solid #10b981; margin-bottom:6px; font-size:12px;">
          <div style="color:#34d399; font-weight:700; font-size:11px;">${escapeHtml(ur.userName || 'Viewer')} • ${ur.at ? new Date(ur.at).toLocaleString() : ''}</div>
          <div style="color:#f8fafc;">${escapeHtml(ur.text || '')}</div>
        </div>
      `).join('');
    } else {
      urBox.style.display = 'none';
      urBox.innerHTML = '';
    }
  }
  if (textEl) textEl.value = report.adminReply || 'সমস্যাটি সমাধান করা হয়েছে। দয়া করে আবার প্লে করে দেখুন। ধন্যবাদ!';
  openModal('report-reply-modal');
}

async function handleReportReplySubmit(event) {
  event.preventDefault();
  const reportId = document.getElementById('report-reply-id').value;
  const replyMessage = document.getElementById('report-reply-text').value.trim();
  const btn = document.getElementById('btn-submit-report-reply');

  if (!replyMessage) {
    showToast('Please enter a reply message.', 'error');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending to app...';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/reports/${reportId}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replyMessage,
        adminName: (typeof currentUser !== 'undefined' && currentUser?.name) ? currentUser.name : 'FOBS TV Admin'
      })
    });
    const data = await res.json();
    if (data.success) {
      showToast('✅ Reply sent! The user will see a popup next time their app checks for updates.', 'success');
      closeModal('report-reply-modal');
      loadReports();
    } else {
      showToast(data.error || 'Failed to send reply', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Send Reply to App';
  }
}

function copyToClipboard(text) {
  if (!text) return;
  const str = String(text).trim();
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(str).then(() => {
      showToast('Copied to clipboard: ' + str);
    }).catch(() => fallbackCopy(str));
  } else {
    fallbackCopy(str);
  }
}
window.copyToClipboard = copyToClipboard;

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    const successful = document.execCommand('copy');
    if (successful) {
      showToast('Copied to clipboard: ' + text);
    } else {
      prompt('Copy value:', text);
    }
  } catch (err) {
    prompt('Copy value:', text);
  }
  document.body.removeChild(ta);
}
window.fallbackCopy = fallbackCopy;

// ============================================================
// USER REQUESTS & PRE-BOOKINGS
// ============================================================

async function loadRequests() {
  const tbody = document.getElementById('requests-tbody');
  tbody.innerHTML = '<tr><td colspan="7" class="text-center">Loading requests...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/requests`);
    const data = await res.json();
    state.requests = data.requests || [];
    renderRequestsTable(state.requests);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center error-text">Failed to load requests.</td></tr>';
  }
}

function renderRequestsTable(list) {
  const tbody = document.getElementById('requests-tbody');
  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding: 30px; color: #64748b;">No user requests found.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(r => {
    const status = (r.status || 'pending').toLowerCase();
    let badgeColor = 'rgba(245, 158, 11, 0.15); color: #fbbf24;';
    if (status === 'added') badgeColor = 'rgba(16, 185, 129, 0.15); color: #34d399;';
    if (status === 'rejected') badgeColor = 'rgba(239, 68, 68, 0.15); color: #f87171;';

    const stLow = String(status || 'pending').toLowerCase();
    let fbBadge = '';
    if (stLow === 'pending' && r.fbWarnedAt) {
      fbBadge = `<div style="margin-top:4px;"><span class="badge-tag" style="background:#f59e0b;color:#111827;font-size:10px;">⚠️ FB Warned</span></div>`;
    }
    const warnBtn = stLow === 'pending'
      ? `<button class="btn-action-icon" style="color: #fbbf24; width: auto; padding: 0 7px; font-size: 11px; font-weight: 700; gap: 4px;" onclick="warnRequestFbPost('${r.id}')" title="Warn user to post on FB within 24h"><i class="fa-solid fa-triangle-exclamation"></i> Warn FB</button>`
      : '';
    return `
      <tr>
        <td class="table-title-bold">${escapeHtml(r.title || 'Untitled')}</td>
        <td><span class="badge-tag">${escapeHtml(r.type || 'Media')}</span></td>
        <td>
          <div>${escapeHtml(r.userName || 'Anonymous')}</div>
          <div class="table-meta-sub">${escapeHtml(r.userEmail || '')}</div>
        </td>
        <td style="max-width: 250px; font-size: 12.5px; color: #cbd5e1;">${escapeHtml(r.note || r.comment || '')}</td>
        <td>${formatDate(r.createdAt)}</td>
        <td><span class="badge-tag" style="background: ${badgeColor}">${escapeHtml(status.toUpperCase())}</span>${fbBadge}</td>
        <td class="row-actions">
          ${warnBtn}
          <button class="btn-action-icon" style="color: #34d399;" onclick="updateRequestStatus('${r.id}', 'added')" title="Mark Added"><i class="fa-solid fa-check"></i></button>
          <button class="btn-action-icon edit" onclick="updateRequestStatus('${r.id}', 'approved')" title="Approve"><i class="fa-solid fa-thumbs-up"></i></button>
          <button class="btn-action-icon danger" onclick="updateRequestStatus('${r.id}', 'rejected')" title="Reject"><i class="fa-solid fa-xmark"></i></button>
        </td>
      </tr>
    `;
  }).join('');
}

async function updateRequestStatus(id, status) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/requests/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Request marked as ${status}`);
      loadRequests();
      loadDashboardData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function warnRequestFbPost(id) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/requests/${id}/warn-fb`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    if (data.success) {
      showToast('Facebook post warning sent to user!');
      loadRequests();
    } else {
      showToast(data.error || 'Failed to send FB warning', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================
// MOVIEBOX 1-CLICK IMPORTER & MULTI-CRITERIA FILTER ENGINE
// ============================================================

state.movieboxRawItems = [];

// ============================================================
// MOVIEBOX DIRECT LINK EXTRACTOR & 1-CLICK IMPORT
// ============================================================
let currentExtractedItem = null;

function handleExtractorInput(val) {
  const clearBtn = document.getElementById('btn-clear-link');
  if (clearBtn) {
    clearBtn.style.display = (val && val.trim().length > 0) ? 'block' : 'none';
  }
}

function clearLinkExtractor() {
  const inputEl = document.getElementById('mb-link-input');
  if (inputEl) inputEl.value = '';
  const clearBtn = document.getElementById('btn-clear-link');
  if (clearBtn) clearBtn.style.display = 'none';
  const container = document.getElementById('link-extract-preview-container');
  if (container) {
    container.style.display = 'none';
    container.innerHTML = '';
  }
  currentExtractedItem = null;
}

async function handleLinkExtract() {
  const inputEl = document.getElementById('mb-link-input');
  const rawInput = (inputEl ? inputEl.value : '').trim();
  if (/speedostream/i.test(rawInput)) {
    if (typeof switchTab === 'function') switchTab('speedo-extractor');
    const spIn = document.getElementById('speedo-link-input');
    if (spIn) spIn.value = rawInput;
    handleSpeedoExtractorInput(rawInput);
    return handleSpeedoLinkExtract();
  }
  if (/joya9links|gdflix/i.test(rawInput)) {
    if (typeof switchTab === 'function') switchTab('joya9-extractor');
    const j9In = document.getElementById('joya9-link-input');
    if (j9In) j9In.value = rawInput;
    handleJoya9ExtractorInput(rawInput);
    return handleJoya9LinkExtract();
  }
  if (!rawInput) {
    showToast('Please enter or paste a MovieBox link or share message', 'warning');
    return;
  }

  const btnEl = document.getElementById('btn-extract-link');
  const container = document.getElementById('link-extract-preview-container');
  if (!container) return;

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting...';
  }

  container.style.display = 'block';
  container.innerHTML = `
    <div class="extractor-loading-state">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 26px; color: #00f2fe;"></i>
      <div>
        <div style="font-weight: 600; font-size: 14px; color: #f8fafc; margin-bottom: 4px;">Resolving MovieBox Link &amp; Metadata...</div>
        <div style="font-size: 12px; color: var(--text-muted, #94a3b8);">Testing 1080p CDN stream, fetching TMDB poster &amp; detecting Bangla subtitles...</div>
      </div>
    </div>
  `;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/extract-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: rawInput })
    });
    const data = await res.json();
    if (!data.success || !data.item) {
      throw new Error(data.error || 'Failed to extract MovieBox link');
    }

    currentExtractedItem = data.item;
    renderLinkExtractPreview(data.item);
    showToast(`Found: "${data.item.title}" (${data.item.year})`, 'success');
  } catch (err) {
    container.innerHTML = `
      <div class="extractor-error-state">
        <i class="fa-solid fa-circle-exclamation" style="font-size: 22px; color: #ef4444;"></i>
        <div>
          <div style="font-weight: 600; font-size: 13.5px; color: #fca5a5;">Extraction Failed</div>
          <div style="font-size: 12px; color: var(--text-dim, #94a3b8); margin-top: 2px;">${escapeHtml(err.message || 'Could not resolve MovieBox link.')}</div>
        </div>
      </div>
    `;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extract &amp; Preview';
    }
  }
}

function renderLinkExtractPreview(item) {
  const container = document.getElementById('link-extract-preview-container');
  if (!container) return;

  const isSeries = item.type === 'series';
  const posterUrl = item.poster || '/assets/fobs_logo.png';
  const ratingBadge = `<span class="card-badge-rating"><i class="fa-solid fa-star"></i> ${escapeHtml(item.rating || '8.2')}</span>`;
  const typeBadge = `<span class="card-badge-top-right"><i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? ((item.seasonsCount > 1 || (item.seasons && item.seasons.length > 1)) ? `${item.seasonsCount || item.seasons.length} Seasons` : 'Series') : 'Movie'}</span>`;

  let audioBadge = '<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> Original Audio</span>';
  if (item.isHindi) {
    audioBadge = '<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> Hindi Dubbed</span>';
  } else if (item.hasBanglaSub) {
    audioBadge = '<span class="card-badge-top-left badge-audio-bangla"><i class="fa-solid fa-closed-captioning"></i> Bangla Sub</span>';
  }

  const getHighPreviewBadge = (it) => {
    const nums = [];
    const scan = (src) => {
      if (!src) return;
      if (typeof src === 'number') { if (src >= 144) nums.push(src); return; }
      if (typeof src === 'string') {
        if (/\b(2160p|4k|uhd)\b/i.test(src)) nums.push(2160);
        for (const m of src.matchAll(/(\d{3,4})\s*p/gi)) { const n = parseInt(m[1], 10); if (n >= 144 && n <= 4320) nums.push(n); }
        return;
      }
      if (Array.isArray(src)) src.forEach(x => scan(x && typeof x === 'object' ? (x.resolution || x.quality || x.label || x.name) : x));
    };
    scan(it.qualities); scan(it.servers); scan(it.resolution); scan(it.quality);
    if (nums.length === 0) return it.resolution || '1080p FHD';
    const maxR = Math.max(...nums);
    return maxR >= 2160 ? '4K UHD' : (maxR >= 1440 ? '1440p QHD' : (maxR >= 1080 ? '1080p FHD' : (maxR >= 720 ? '720p HD' : `${maxR}p`)));
  };
  const highResLabel = getHighPreviewBadge(item);
  const resBadge = `<span class="card-badge-top-left" style="top: auto; bottom: 8px; left: 8px; background: rgba(0,242,254,0.25); color: #00f2fe; border: 1px solid rgba(0,242,254,0.5);"><i class="fa-solid fa-circle-play"></i> ${escapeHtml(highResLabel)}</span>`;

  const subLine = [
    item.year || '2026',
    item.industry || item.category || (isSeries ? 'Series' : 'Cinema'),
    item.fileSize ? `💾 ${item.fileSize}` : ''
  ].filter(Boolean).join(' • ');

  const importBtnHtml = item.alreadyImported
    ? `
      <div class="importer-card-imported-bar">
        <span class="badge-already-imported"><i class="fa-solid fa-check-double"></i> Already Imported</span>
        <button type="button" class="btn-primary glow" id="btn-quick-import" onclick="quickImportExtractedItem()" style="padding: 5px 12px; font-size: 11px;">
          <i class="fa-solid fa-rotate"></i> Re-Import
        </button>
      </div>
    `
    : `
      <button type="button" class="btn-primary glow importer-card-btn" id="btn-quick-import" onclick="quickImportExtractedItem()" style="margin-top: 10px;">
        <i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import
      </button>
    `;

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 10px 0;">
      <div style="font-size: 12px; color: #38bdf8; font-weight: 700; margin-bottom: 12px; display: inline-flex; align-items: center; gap: 7px; background: rgba(0, 242, 254, 0.08); padding: 5px 14px; border-radius: 20px; border: 1px solid rgba(0, 242, 254, 0.25);">
        <i class="fa-solid fa-circle-check" style="color: #10b981;"></i> Link Extracted (Compact Search-Style Card)
      </div>
      <div class="importer-card" style="width: 230px; box-shadow: 0 10px 30px rgba(0,0,0,0.65); border: 1.5px solid rgba(0, 242, 254, 0.45); background: rgba(15, 23, 42, 0.95); position: relative; overflow: hidden;">
        <div class="importer-card-poster-wrap">
          <img src="${getOptimizedImageUrl(posterUrl)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${audioBadge}
          ${typeBadge}
          ${ratingBadge}
          ${resBadge}
        </div>
        <div class="importer-card-info" style="padding: 12px;">
          <div class="importer-card-title" title="${escapeHtml(item.title)}" style="font-size: 13.5px; font-weight: 700; line-height: 1.25;">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub" style="font-size: 11px; color: #94a3b8; margin-bottom: 8px;">${escapeHtml(subLine)}</div>
          ${item.hasBanglaSub ? '<div style="font-size: 10px; color: #4ade80; font-weight: 700; margin-bottom: 8px; display: inline-flex; align-items: center; gap: 4px; background: rgba(34,197,94,0.12); padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(34,197,94,0.3);"><i class="fa-solid fa-closed-captioning"></i> Bangla Subtitle Ready</div>' : ''}
          <div style="display: flex; gap: 6px; margin: 8px 0;">
            <button type="button" onclick="toggleExtractedHindi(true)" style="flex: 1; padding: 5px 6px; font-size: 10.5px; font-weight: 700; border-radius: 6px; border: 1px solid ${item.isHindi ? '#ff7a00' : 'rgba(255,255,255,0.15)'}; background: ${item.isHindi ? 'linear-gradient(135deg, #ff7a00, #ff3d00)' : 'rgba(255,255,255,0.06)'}; color: #fff; cursor: pointer;">
              <i class="fa-solid fa-volume-high"></i> Hindi Dub
            </button>
            <button type="button" onclick="toggleExtractedHindi(false)" style="flex: 1; padding: 5px 6px; font-size: 10.5px; font-weight: 700; border-radius: 6px; border: 1px solid ${!item.isHindi ? '#00f2fe' : 'rgba(255,255,255,0.15)'}; background: ${!item.isHindi ? 'rgba(0,242,254,0.2)' : 'rgba(255,255,255,0.06)'}; color: ${!item.isHindi ? '#00f2fe' : '#94a3b8'}; cursor: pointer;">
              <i class="fa-solid fa-headphones"></i> Original
            </button>
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px; margin: 8px 0; background: rgba(255,255,255,0.03); padding: 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:11px; color:#4ade80; cursor:pointer; font-weight:600;">
              <span><i class="fa-solid fa-closed-captioning"></i> Bangla Subtitle</span>
              <input type="checkbox" id="ext-toggle-bangla-sub" ${item.addToBanglaSubtitle ? 'checked' : ''} onchange="if(currentExtractedItem) currentExtractedItem.addToBanglaSubtitle = this.checked;" style="accent-color:#22c55e; width:15px; height:15px; cursor:pointer;">
            </label>
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:11px; color:#fbbf24; cursor:pointer; font-weight:600;">
              <span><i class="fa-solid fa-gem"></i> FOBS Team Special</span>
              <input type="checkbox" id="ext-toggle-fobs-special" ${item.addToFobsSpecial ? 'checked' : ''} onchange="if(currentExtractedItem) currentExtractedItem.addToFobsSpecial = this.checked;" style="accent-color:#f59e0b; width:15px; height:15px; cursor:pointer;">
            </label>
          </div>
          ${importBtnHtml}
          <div style="display: flex; gap: 6px; margin-top: 8px;">
            <button type="button" class="btn-secondary" onclick="customizeExtractedItem()" style="flex: 1; padding: 6px 0; font-size: 11px; border-radius: 8px;">
              <i class="fa-solid fa-sliders"></i> Edit Details
            </button>
            <button type="button" class="btn-ghost" onclick="clearLinkExtractor()" title="Dismiss" style="padding: 6px 10px; font-size: 11px; border-radius: 8px;">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

window.toggleExtractedHindi = function(isH) {
  if (!currentExtractedItem) return;
  currentExtractedItem.isHindi = isH;
  if (isH) {
    currentExtractedItem.dubLanguage = 'Hindi';
    currentExtractedItem.selectedAudio = 'Hindi dub';
    currentExtractedItem.badgeRight = 'Hindi Dub';
    if (!currentExtractedItem.title.toLowerCase().includes('hindi')) {
      currentExtractedItem.title = `${currentExtractedItem.title.replace(/\s*\[.*?\]/g, '').trim()} [Hindi]`;
    }
  } else {
    currentExtractedItem.dubLanguage = 'Original';
    currentExtractedItem.selectedAudio = 'Original audio';
    currentExtractedItem.badgeRight = 'Original';
    currentExtractedItem.title = currentExtractedItem.title.replace(/\s*\[hindi\]/gi, '').trim();
  }
  renderLinkExtractPreview(currentExtractedItem);
};

async function quickImportExtractedItem() {
  if (!currentExtractedItem) return;
  const btn = document.getElementById('btn-quick-import');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing to Catalog...';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/quick-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentExtractedItem)
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'Failed to import item');
    }

    showToast(`✅ "${currentExtractedItem.title}" successfully imported to FOBS TV!`, 'success', 5000);
    currentExtractedItem.alreadyImported = true;

    if (btn) {
      btn.className = 'btn-success glow';
      btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Successfully Imported!';
      btn.disabled = true;
    }

    // Refresh background state and catalog
    if (typeof loadMovies === 'function') loadMovies();
    if (typeof loadSeries === 'function') loadSeries();
    if (typeof loadDashboardData === 'function') loadDashboardData();
  } catch (err) {
    showToast(`Import error: ${err.message}`, 'error', 4500);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-bolt-lightning"></i> Retry 1-Click Import';
    }
  }
}

function customizeExtractedItem() {
  if (!currentExtractedItem) return;
  openImportModal(currentExtractedItem);
}

// ==========================================
// SPEEDOSTREAM LINK EXTRACTOR & 1-CLICK IMPORTER
// ==========================================
let currentSpeedoExtracted = null;

function handleSpeedoExtractorInput(val) {
  const btn = document.getElementById('btn-clear-speedo-link');
  if (btn) btn.style.display = val && val.trim() ? 'flex' : 'none';
}

function clearSpeedoLinkExtractor() {
  const inp = document.getElementById('speedo-link-input');
  const btn = document.getElementById('btn-clear-speedo-link');
  const prev = document.getElementById('speedo-extract-preview-container');
  if (inp) inp.value = '';
  if (btn) btn.style.display = 'none';
  if (prev) { prev.style.display = 'none'; prev.innerHTML = ''; }
  currentSpeedoExtracted = null;
}

async function handleSpeedoLinkExtract() {
  const inputEl = document.getElementById('speedo-link-input');
  const rawInput = (inputEl ? inputEl.value : '').trim();
  if (!rawInput) {
    showToast('Please paste a SpeedoStream link', 'warning');
    return;
  }
  const btnEl = document.getElementById('btn-extract-speedo-link');
  const container = document.getElementById('speedo-extract-preview-container');
  if (!container) return;

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting...';
  }
  container.style.display = 'block';
  container.innerHTML = `
    <div class="extractor-loading-state">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 26px; color: #34d399;"></i>
      <div>
        <div style="font-weight: 600; font-size: 14px; color: #f8fafc; margin-bottom: 4px;">Extracting SpeedoStream HLS &amp; TMDB Metadata...</div>
        <div style="font-size: 12px; color: var(--text-muted, #94a3b8);">Resolving 720p stream and matching poster &amp; details...</div>
      </div>
    </div>
  `;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/speedo/extract-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: rawInput })
    });
    const data = await res.json();
    if (!data.success || !data.item) throw new Error(data.error || 'Failed to extract SpeedoStream link');
    currentSpeedoExtracted = data.item;
    renderSpeedoExtractPreview(data.item);
    showToast(`Extracted: "${data.item.title}"`, 'success');
  } catch (err) {
    container.innerHTML = `<div style="padding:14px;color:#fda4af;font-size:13px;"><i class="fa-solid fa-triangle-exclamation"></i> ${err.message}</div>`;
    showToast(err.message, 'error');
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extract &amp; Preview';
    }
  }
}

function renderSpeedoExtractPreview(item) {
  const container = document.getElementById('speedo-extract-preview-container');
  if (!container) return;
  const poster = item.poster || 'https://via.placeholder.com/140x210?text=No+Poster';
  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:16px;padding:16px;background:rgba(15,23,42,0.7);border:1px solid rgba(255,255,255,0.12);border-radius:14px;margin-top:12px;">
      <img src="${poster}" alt="" style="width:105px;height:155px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,0.14);flex-shrink:0;">
      <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(52,211,153,0.18);color:#34d399;">HLS 720p Ready</span>
          <span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.16);color:#38bdf8;">${item.streamUrl}</span>
          ${item.alreadyAdded ? `<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(245,158,11,0.2);color:#fbbf24;">Already in catalog (${item.existingCount})</span>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;">
          <input type="text" id="sp-ext-title" value="${String(item.title || '').replace(/"/g, '&quot;')}" placeholder="Title" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.3);color:#fff;font-size:13px;">
          <select id="sp-ext-type" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:#0f172a;color:#fff;font-size:13px;">
            <option value="series" ${item.type === 'series' ? 'selected' : ''}>Series</option>
            <option value="movie" ${item.type === 'movie' ? 'selected' : ''}>Movie</option>
          </select>
          <select id="sp-ext-lang" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:#0f172a;color:#fff;font-size:13px;">
            <option value="Hindi" ${item.language === 'Hindi' ? 'selected' : ''}>Hindi Dub</option>
            <option value="Bangla" ${item.language === 'Bangla' ? 'selected' : ''}>Bangla Dub</option>
            <option value="Urdu" ${item.language === 'Urdu' ? 'selected' : ''}>Urdu Dub</option>
            <option value="Original" ${item.language === 'Original' ? 'selected' : ''}>Original Audio</option>
          </select>
          <input type="text" id="sp-ext-year" value="${item.year || '2026'}" placeholder="Year" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.3);color:#fff;font-size:13px;">
        </div>
        <input type="text" id="sp-ext-poster" value="${String(item.poster || '').replace(/"/g, '&quot;')}" placeholder="Poster URL (auto-fetched or paste custom)" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.3);color:#fff;font-size:12.5px;">
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#cbd5e1;cursor:pointer;">
          <input type="checkbox" id="sp-ext-replace" ${item.alreadyAdded ? 'checked' : ''}>
          <span>Replace existing "${String(item.title || '').replace(/</g, '&lt;')}" entries in catalog</span>
        </label>
        <div style="display:flex;gap:10px;margin-top:4px;">
          <button type="button" id="btn-speedo-quick-import" class="btn-primary glow" onclick="quickImportSpeedoExtracted()" style="padding:9px 18px;font-size:13px;">
            <i class="fa-solid fa-plus"></i> Add to App Now
          </button>
        </div>
      </div>
    </div>
  `;
}

async function quickImportSpeedoExtracted() {
  if (!currentSpeedoExtracted) return;
  const btn = document.getElementById('btn-speedo-quick-import');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Adding...'; }
  try {
    const payload = {
      ...currentSpeedoExtracted,
      title: document.getElementById('sp-ext-title')?.value.trim() || currentSpeedoExtracted.title,
      type: document.getElementById('sp-ext-type')?.value || currentSpeedoExtracted.type,
      language: document.getElementById('sp-ext-lang')?.value || currentSpeedoExtracted.language,
      year: document.getElementById('sp-ext-year')?.value.trim() || currentSpeedoExtracted.year,
      poster: document.getElementById('sp-ext-poster')?.value.trim() || currentSpeedoExtracted.poster,
      backdrop: document.getElementById('sp-ext-poster')?.value.trim() || currentSpeedoExtracted.backdrop,
      replaceExisting: !!document.getElementById('sp-ext-replace')?.checked
    };
    const res = await authFetch(`${API_BASE}/api/admin/speedo/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Import failed');
    showToast(`✅ "${payload.title}" added to app!`, 'success');
    clearSpeedoLinkExtractor();
  } catch (err) {
    showToast(err.message, 'error');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add to App Now'; }
  }
}

let currentJoya9Extracted = null;

function handleJoya9ExtractorInput(val) {
  const clearBtn = document.getElementById('btn-clear-joya9-link');
  if (clearBtn) clearBtn.style.display = val && val.trim() ? 'flex' : 'none';
}

function clearJoya9LinkExtractor() {
  const input = document.getElementById('joya9-link-input');
  const clearBtn = document.getElementById('btn-clear-joya9-link');
  const preview = document.getElementById('joya9-extract-preview-container');
  if (input) input.value = '';
  if (clearBtn) clearBtn.style.display = 'none';
  if (preview) {
    preview.innerHTML = '';
    preview.style.display = 'none';
  }
  currentJoya9Extracted = null;
}

async function handleJoya9LinkExtract() {
  const inputEl = document.getElementById('joya9-link-input');
  const rawInput = (inputEl ? inputEl.value : '').trim();
  if (!rawInput) {
    showToast('Please paste a Joya9Links or GDFlix URL', 'error');
    return;
  }

  const btn = document.getElementById('btn-extract-joya9-link');
  const preview = document.getElementById('joya9-extract-preview-container');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting...';
  }
  if (preview) {
    preview.style.display = 'block';
    preview.innerHTML = '<div style="padding:18px;color:var(--text-muted);text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> Resolving Joya9Links / GDFlix &amp; fetching TMDB metadata...</div>';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/joya9/extract-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: rawInput })
    });
    const data = await res.json();
    if (!data.success || !data.item) throw new Error(data.error || 'Extraction failed');
    currentJoya9Extracted = data.item;
    renderJoya9ExtractPreview(data.item);
  } catch (err) {
    if (preview) {
      preview.innerHTML = `<div style="padding:16px;color:#ef4444;background:rgba(239,68,68,0.1);border-radius:10px;">❌ ${err.message}</div>`;
    }
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extract &amp; Preview';
    }
  }
}

function renderJoya9ExtractPreview(item) {
  const preview = document.getElementById('joya9-extract-preview-container');
  if (!preview) return;
  const eps = Array.isArray(item.episodes) ? item.episodes : [];
  const epCount = eps.length;
  const posterHtml = `<div id="joya9-poster-preview-wrap" style="width:92px;height:134px;border-radius:8px;background:rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:11px;flex-shrink:0;overflow:hidden;">${
    item.poster
      ? `<img src="${item.poster}" style="width:100%;height:100%;object-fit:cover;" onerror="this.parentNode.innerHTML='No Poster'">`
      : 'No Poster'
  }</div>`;

  const alreadyBanner = item.alreadyAdded
    ? `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);color:#fbbf24;font-size:12px;">
         <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
           <input type="checkbox" id="joya9-replace-existing" checked>
           <span>Already in catalog (${item.alreadyAdded.existingTitle || item.title}). Check to update/replace existing entry.</span>
         </label>
       </div>`
    : '';

  const epListPreview = eps.slice(0, 8).map(ep =>
    `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:rgba(16,185,129,0.12);color:#34d399;font-size:11px;margin:2px;">Ep ${ep.episode || ep.episodeNumber || '?'} (${ep.quality || '1080p'})</span>`
  ).join('') + (epCount > 8 ? `<span style="font-size:11px;color:var(--text-muted);margin-left:4px;">+${epCount - 8} more</span>` : '');

  preview.style.display = 'block';
  preview.innerHTML = `
    <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:16px;">
      <div style="display:flex;gap:14px;align-items:flex-start;">
        ${posterHtml}
        <div style="flex:1;min-width:0;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;">
            <span style="padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.16);color:#38bdf8;font-size:11px;font-weight:600;">GDFlix Direct Auto-Renew</span>
            <span style="padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.16);color:#34d399;font-size:11px;font-weight:600;">${epCount} Episode${epCount === 1 ? '' : 's'} Ready</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 110px;gap:8px;margin-bottom:8px;">
            <input id="joya9-edit-title" type="text" value="${String(item.title || '').replace(/"/g, '&quot;')}" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:13px;" placeholder="Title">
            <select id="joya9-edit-type" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:13px;">
              <option value="series" ${item.type !== 'movie' ? 'selected' : ''}>Series</option>
              <option value="movie" ${item.type === 'movie' ? 'selected' : ''}>Movie</option>
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 90px 90px;gap:8px;margin-bottom:8px;">
            <select id="joya9-edit-lang" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:13px;">
              <option value="Bangla Dub" ${item.isBangla || /bangla/i.test(item.language || '') ? 'selected' : ''}>Bangla Dub</option>
              <option value="Hindi Dub" ${item.isHindi || /hindi/i.test(item.language || '') ? 'selected' : ''}>Hindi Dub</option>
              <option value="Urdu Dub" ${item.isUrdu || /urdu/i.test(item.language || '') ? 'selected' : ''}>Urdu Dub</option>
              <option value="Original" ${!item.isBangla && !item.isHindi && !item.isUrdu ? 'selected' : ''}>Original</option>
            </select>
            <input id="joya9-edit-season" type="number" min="1" value="${item.seasonNumber || 1}" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:13px;" title="Season">
            <input id="joya9-edit-year" type="number" value="${item.year || new Date().getFullYear()}" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:13px;" title="Year">
          </div>
          <input id="joya9-edit-poster" type="text" value="${String(item.poster || '').replace(/"/g, '&quot;')}" oninput="(function(v){var w=document.getElementById('joya9-poster-preview-wrap');if(w)w.innerHTML=v?'<img src=&quot;'+v+'&quot; style=&quot;width:100%;height:100%;object-fit:cover;&quot; onerror=&quot;this.parentNode.innerHTML=\'No Poster\'&quot;>':'No Poster';})(this.value.trim())" style="width:100%;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.28);color:#fff;font-size:12px;margin-bottom:8px;" placeholder="Poster URL (auto-fetched or paste custom)">
          <div style="margin-bottom:8px;">${epListPreview}</div>
          ${alreadyBanner}
          <div style="margin-top:12px;display:flex;gap:8px;">
            <button id="btn-import-joya9-extracted" class="btn-primary" onclick="quickImportJoya9Extracted()" style="padding:9px 16px;border-radius:8px;font-weight:600;cursor:pointer;">
              <i class="fa-solid fa-plus"></i> Add to App Now
            </button>
          </div>
        </div>
      </div>
    </div>`;
}

async function quickImportJoya9Extracted() {
  if (!currentJoya9Extracted) return;
  const btn = document.getElementById('btn-import-joya9-extracted');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing...';
  }
  try {
    const replaceEl = document.getElementById('joya9-replace-existing');
    const payload = {
      ...currentJoya9Extracted,
      title: (document.getElementById('joya9-edit-title')?.value || currentJoya9Extracted.title || '').trim(),
      type: document.getElementById('joya9-edit-type')?.value || currentJoya9Extracted.type || 'series',
      language: document.getElementById('joya9-edit-lang')?.value || currentJoya9Extracted.language || 'Original',
      seasonNumber: Number(document.getElementById('joya9-edit-season')?.value || currentJoya9Extracted.seasonNumber || 1),
      year: Number(document.getElementById('joya9-edit-year')?.value || currentJoya9Extracted.year || new Date().getFullYear()),
      poster: (document.getElementById('joya9-edit-poster')?.value || currentJoya9Extracted.poster || '').trim(),
      replaceExisting: replaceEl ? !!replaceEl.checked : false
    };
    const res = await authFetch(`${API_BASE}/api/admin/joya9/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Import failed');
    showToast(`✅ "${payload.title}" added to app!`, 'success');
    clearJoya9LinkExtractor();
  } catch (err) {
    showToast(err.message, 'error');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add to App Now'; }
  }
}

// Live typing search debounce for importer
let importerSearchDebounceTimer = null;
let importerSearchSeq = 0;
function handleImporterSearchInput(val) {
  clearTimeout(importerSearchDebounceTimer);
  const q = (val || '').trim();

  // If user pasted a MovieBox link or share message into the main search box, redirect to Link Extractor!
  if (/https?:\/\/[^\s]+moviebox|v\.moviebox\.ph|movie-box\.co|moviebox01\.com|rating:\s*[0-9.]+/i.test(q)) {
    const mbInput = document.getElementById('mb-link-input');
    if (mbInput) {
      mbInput.value = q;
      handleExtractorInput(q);
      handleLinkExtract();
      document.querySelector('.link-extractor-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
  }

  if (q.length >= 3) {
    importerSearchDebounceTimer = setTimeout(() => {
      searchMovieBox();
    }, 650);
  } else if (q.length === 0) {
    loadMovieBoxRecent('all');
  }
}

async function loadMovieBoxRecent(filter = 'all', btnEl) {
  importerSearchSeq++;
  clearTimeout(importerSearchDebounceTimer);
  document.querySelectorAll('.importer-tab-btn').forEach(b => {
    b.classList.remove('active');
    if (btnEl && b === btnEl) {
      b.classList.add('active');
    } else if (!btnEl && b.getAttribute('onclick')?.includes(`'${filter}'`)) {
      b.classList.add('active');
    }
  });

  // Clear search input so user doesn't see old search text when browsing a feed!
  const inputEl = document.getElementById('importer-search-input');
  if (inputEl) inputEl.value = '';

  // Auto-reset dropdown filters so newly loaded feed items are immediately visible!
  const elKw = document.getElementById('imp-filter-keyword');
  if (elKw) elKw.value = '';
  const elAudio = document.getElementById('imp-filter-audio');
  if (elAudio) elAudio.value = 'all';
  const elCat = document.getElementById('imp-filter-category');
  if (elCat) elCat.value = 'all';
  const elType = document.getElementById('imp-filter-type');
  if (elType) elType.value = 'all';
  const elYear = document.getElementById('imp-filter-year');
  if (elYear) elYear.value = 'all';
  const elMonth = document.getElementById('imp-filter-month');
  if (elMonth) elMonth.value = 'all';
  const elStatus = document.getElementById('imp-filter-status');
  if (elStatus) elStatus.value = 'all';
  const elSort = document.getElementById('imp-filter-sort');
  if (elSort) elSort.value = 'default';

  const grid = document.getElementById('importer-results-grid');
  grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:24px; color:var(--primary); margin-bottom:12px; display:block;"></i>Loading MovieBox feeds & pairing Original + Hindi titles...</div>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/recent?filter=${encodeURIComponent(filter)}&hide_imported=false`);
    const data = await res.json();
    state.movieboxRawItems = data.items || [];
    applyImporterFilters();
  } catch (err) {
    grid.innerHTML = '<div class="empty-state error-text">Failed to fetch MovieBox items. Please try again.</div>';
  }
}

async function searchMovieBox() {
  clearTimeout(importerSearchDebounceTimer);
  const currentSeq = ++importerSearchSeq;
  const inputEl = document.getElementById('importer-search-input');
  const query = (inputEl ? inputEl.value : '').trim();
  if (!query) {
    showToast('Please enter a movie or series title to search', 'warning');
    return;
  }

  // If query is a direct MovieBox link or share message, redirect to Link Extractor!
  if (/https?:\/\/[^\s]+moviebox|v\.moviebox\.ph|movie-box\.co|moviebox01\.com|rating:\s*[0-9.]+/i.test(query)) {
    const mbInput = document.getElementById('mb-link-input');
    if (mbInput) {
      mbInput.value = query;
      handleExtractorInput(query);
      handleLinkExtract();
      document.querySelector('.link-extractor-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
  }

  const grid = document.getElementById('importer-results-grid');
  grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:24px; color:var(--primary); margin-bottom:12px; display:block;"></i>Searching MovieBox & pairing Original + Hindi titles for "${escapeHtml(query)}"...</div>`;

  // Auto-reset filters on new search so search results are NEVER hidden by leftover dropdowns!
  const elKw = document.getElementById('imp-filter-keyword');
  if (elKw) elKw.value = '';
  const elAudio = document.getElementById('imp-filter-audio');
  if (elAudio) elAudio.value = 'all';
  const elCat = document.getElementById('imp-filter-category');
  if (elCat) elCat.value = 'all';
  const elType = document.getElementById('imp-filter-type');
  if (elType) elType.value = 'all';
  const elYear = document.getElementById('imp-filter-year');
  if (elYear) elYear.value = 'all';
  const elMonth = document.getElementById('imp-filter-month');
  if (elMonth) elMonth.value = 'all';
  const elStatus = document.getElementById('imp-filter-status');
  if (elStatus) elStatus.value = 'all';

  document.querySelectorAll('.importer-tab-btn').forEach(b => b.classList.remove('active'));

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/search?q=${encodeURIComponent(query)}`);
    if (currentSeq !== importerSearchSeq) return; // Discard superseded out-of-order responses
    const data = await res.json();
    if (currentSeq !== importerSearchSeq) return;
    if (!data.success) {
      throw new Error(data.error || 'Failed to search MovieBox');
    }
    state.movieboxRawItems = data.items || [];
    applyImporterFilters();
  } catch (err) {
    if (currentSeq !== importerSearchSeq) return;
    grid.innerHTML = `<div class="empty-state error-text"><i class="fa-solid fa-triangle-exclamation" style="font-size:24px; color:#ef4444; margin-bottom:10px; display:block;"></i>Search failed: ${escapeHtml(err.message || 'Network error')}. Please try again.<br><button type="button" class="btn-secondary" onclick="searchMovieBox()" style="margin-top:12px; font-size:12px;"><i class="fa-solid fa-rotate-right"></i> Retry Search</button></div>`;
  }
}

function applyImporterFilters() {
  const raw = state.movieboxRawItems || [];
  const audio = document.getElementById('imp-filter-audio')?.value || 'all';
  const category = document.getElementById('imp-filter-category')?.value || 'all';
  const type = document.getElementById('imp-filter-type')?.value || 'all';
  const year = document.getElementById('imp-filter-year')?.value || 'all';
  const month = document.getElementById('imp-filter-month')?.value || 'all';
  const status = document.getElementById('imp-filter-status')?.value || 'all';
  const sort = document.getElementById('imp-filter-sort')?.value || 'default';
  const keyword = (document.getElementById('imp-filter-keyword')?.value || '').trim().toLowerCase();

  let filtered = raw.filter(item => {
    const tLower = (item.title || '').toLowerCase();
    const isEnglish = /\[\s*english\s*\]|\(\s*english\s*\)|\benglish\s*dub(bed)?\b/i.test(item.title || '') ||
                      item.corner === 'English' || (item.audioTag && /english/i.test(item.audioTag));

    const isBangla = /\[\s*bangla\s*\]|\[\s*bengali\s*\]|\(\s*bangla\s*\)|\bbangla\s*dub(bed)?\b/i.test(tLower) ||
                     item.corner === 'Bengali' || item.corner === 'Bangla' ||
                     (item.audioTag && /bangla dubbed|bengali dubbed/i.test(item.audioTag));

    const isHindi = !isEnglish && !isBangla && (
      /\[\s*hindi\s*\]|\(\s*hindi\s*\)|\bhindi\s*dub(bed)?\b/i.test(tLower) ||
      item.corner === 'Hindi' ||
      (item.audioTag && /hindi dubbed/i.test(item.audioTag)) ||
      (item.section && /hindi dubbed/i.test(item.section))
    );

    const isSeries = item.type === 'series' || (item.category && item.category.toLowerCase().includes('series'));

    // 1. Audio Filter
    if (audio === 'original' && (isHindi || isBangla || isEnglish)) return false;
    if (audio === 'hindi' && !isHindi) return false;
    if (audio === 'english' && !isEnglish) return false;
    if (audio === 'bangla' && !isBangla) return false;

    // 2. Category / Industry Filter
    if (category !== 'all') {
      const catLower = ((item.category || '') + ' ' + (item.industry || '') + ' ' + (item.section || '') + ' ' + tLower).toLowerCase();
      if (category === 'hollywood') {
        const isHwood = item.industry === 'Hollywood' || /hollywood|western|cinema|marvel|dc|disney|netflix|english/i.test(catLower);
        if (!isHwood) return false;
      } else if (category === 'bollywood') {
        const isBwood = (item.industry === 'Bollywood' || /bollywood/i.test(catLower)) && !/korean|kdrama|turkish|anime|chinese/i.test(catLower);
        if (!isBwood) return false;
      } else if (category === 'tollywood') {
        const isTwood = item.industry === 'Tollywood' || /tollywood|south indian|tamil|telugu|malayalam|kannada|kolkata|bangla/i.test(catLower);
        if (!isTwood) return false;
      } else if (category === 'korean') {
        const isKdrama = item.industry === 'Korean' || /korean|kdrama|k-drama|korea/i.test(catLower);
        if (!isKdrama) return false;
      } else if (category === 'japanese') {
        const isJdrama = item.industry === 'Japanese' || (/japan|japanese/i.test(catLower) && !/anime|manga/i.test(catLower));
        if (!isJdrama) return false;
      } else if (category === 'turkish') {
        const isTurkish = item.industry === 'Turkish' || /turkish|turkey|dizi/i.test(catLower);
        if (!isTurkish) return false;
      } else if (category === 'anime') {
        const isAnime = item.industry === 'Anime' || /anime|japan|manga|donghua|heaven official|blessing|arcane/i.test(catLower);
        if (!isAnime) return false;
      } else if (category === 'chinese') {
        const isCdrama = item.industry === 'Chinese' || /chinese|cdrama|c-drama|wuxia|heaven official|blessing|donghua/i.test(catLower);
        if (!isCdrama) return false;
      } else if (category === 'thai') {
        const isThai = item.industry === 'Thai' || /thai|thailand|lakorn/i.test(catLower);
        if (!isThai) return false;
      } else if (category === 'hongkong' || category === 'hong-kong') {
        const isHk = item.industry === 'Hong Kong' || /hong kong|hongkong|cantonese/i.test(catLower);
        if (!isHk) return false;
      } else if (category === 'series') {
        if (!isSeries && !catLower.includes('series') && !catLower.includes('drama') && !catLower.includes('show') && !catLower.includes('tv')) return false;
      } else if (category && category !== 'all') {
        if (!catLower.includes(category) && (item.industry || '').toLowerCase() !== category) return false;
      }
    }

    // 3. Media Type Filter
    if (type === 'movie' && isSeries) return false;
    if (type === 'series' && !isSeries) return false;

    // 4. Year Filter
    if (year !== 'all') {
      const itemYearStr = String(item.year || '');
      const itemYearNum = parseInt(item.year, 10) || 0;
      if (year === 'older') {
        if (itemYearNum > 2020) return false;
      } else {
        if (!itemYearStr.includes(year)) return false;
      }
    }

    // 5. Month Filter
    if (month !== 'all') {
      const itemMonth = String(item.month || '').padStart(2, '0');
      const relMonth = item.releaseDate ? item.releaseDate.split('-')[1] : '';
      if (itemMonth !== month && relMonth !== month) return false;
    }

    // 6. Import Status Filter
    const isImported = isItemAlreadyImported(item);
    if (status === 'unimported' && isImported) return false;
    if (status === 'imported' && !isImported) return false;
    const isCS = !!item.isComingSoon || item.hasResource === false;
    if (status === 'coming_soon' && !isCS) return false;
    if (status === 'playable' && isCS) return false;

    // 7. Instant In-Page Search Keyword
    if (keyword) {
      const searchable = [
        item.title,
        item.type,
        isSeries ? 'series tv drama show' : 'movie cinema film',
        item.year,
        isHindi ? 'hindi dubbed' : '',
        isEnglish ? 'english dubbed' : '',
        isBangla ? 'bangla dubbed' : '',
        (!isHindi && !isEnglish && !isBangla) ? 'original audio' : '',
        item.audioTag,
        item.category,
        item.industry,
        item.section
      ].filter(Boolean).join(' ').toLowerCase();
      if (!searchable.includes(keyword)) return false;
    }

    return true;
  });

  // Sorting
  if (sort === 'rating-desc') {
    filtered.sort((a, b) => parseFloat(b.rating || 0) - parseFloat(a.rating || 0));
  } else if (sort === 'year-desc') {
    filtered.sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));
  } else if (sort === 'year-asc') {
    filtered.sort((a, b) => (parseInt(a.year, 10) || 0) - (parseInt(b.year, 10) || 0));
  } else if (sort === 'title-asc') {
    filtered.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  } else {
    // Default: Keep Original + Hindi paired side by side & preserve server relevance order
    const grouped = new Map();
    for (const item of filtered) {
      const bKey = item.baseTitle || (item.title || '').replace(/\[.*?hindi.*?\]|\(.*?\bhindi\b.*?\)|\[.*?bangla.*?\]|\(.*?\bbangla\b.*?\)/gi, '').trim().toLowerCase();
      if (!grouped.has(bKey)) grouped.set(bKey, []);
      grouped.get(bKey).push(item);
    }
    const sortedGroups = Array.from(grouped.entries()).sort((a, b) => {
      const maxA = Math.max(...a[1].map(x => (x.score !== undefined ? x.score : 0)));
      const maxB = Math.max(...b[1].map(x => (x.score !== undefined ? x.score : 0)));
      return maxB - maxA;
    });
    const paired = [];
    for (const [_, grp] of sortedGroups) {
      grp.sort((a, b) => {
        if (!a.isHindi && b.isHindi) return -1;
        if (a.isHindi && !b.isHindi) return 1;
        return 0;
      });
      paired.push(...grp);
    }
    filtered = paired;
  }

  // Update summary badge
  const countShownEl = document.getElementById('imp-count-shown');
  const countTotalEl = document.getElementById('imp-count-total');
  if (countShownEl) countShownEl.textContent = filtered.length;
  if (countTotalEl) countTotalEl.textContent = raw.length;

  renderImporterGrid(filtered);
}

function resetImporterFilters() {
  const elAudio = document.getElementById('imp-filter-audio');
  const elCat = document.getElementById('imp-filter-category');
  const elType = document.getElementById('imp-filter-type');
  const elYear = document.getElementById('imp-filter-year');
  const elMonth = document.getElementById('imp-filter-month');
  const elStatus = document.getElementById('imp-filter-status');
  const elSort = document.getElementById('imp-filter-sort');
  const elKw = document.getElementById('imp-filter-keyword');

  if (elAudio) elAudio.value = 'all';
  if (elCat) elCat.value = 'all';
  if (elType) elType.value = 'all';
  if (elYear) elYear.value = 'all';
  if (elMonth) elMonth.value = 'all';
  if (elStatus) elStatus.value = 'all';
  if (elSort) elSort.value = 'default';
  if (elKw) elKw.value = '';

  if (!state.movieboxRawItems || state.movieboxRawItems.length === 0) {
    loadMovieBoxRecent('all');
    return;
  }
  applyImporterFilters();
}

function isItemAlreadyImported(item) {
  if (!item) return false;
  if (item.alreadyImported) return true;

  const sid = String(item.subjectId || item.id || '').trim();
  const dPath = String(item.detailPath || '').trim();
  const rawTitle = String(item.title || '').trim();
  const cleanTitle = rawTitle
    .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
    .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
    .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
    .toLowerCase().trim();
  const isHindi = !!(item.isHindi || rawTitle.toLowerCase().includes('hindi'));

  // 1. Cross-check against state.series
  if (Array.isArray(state.series)) {
    for (const s of state.series) {
      const sSid = String(s.subjectId || '').trim();
      const sId = String(s.id || '').trim();
      const sDPath = String(s.detailPath || s.movieBoxDetailPath || '').trim();
      const sTitle = String(s.title || '').trim();
      const sClean = sTitle
        .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
        .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
        .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
        .toLowerCase().trim();
      const sIsHindi = !!(s.isHindi || sTitle.toLowerCase().includes('hindi'));

      if (sid && (sSid === sid || sId === sid || sId === `mb-s-${sid}`)) return true;
      if (dPath && sDPath && dPath === sDPath) return true;
      if (cleanTitle && sClean === cleanTitle && isHindi === sIsHindi) return true;
    }
  }

  // 2. Cross-check against state.movies
  if (Array.isArray(state.movies)) {
    for (const m of state.movies) {
      const mSid = String(m.subjectId || '').trim();
      const mId = String(m.id || '').trim();
      const mDPath = String(m.detailPath || m.movieBoxDetailPath || '').trim();
      const mTitle = String(m.title || '').trim();
      const mClean = mTitle
        .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
        .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
        .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
        .toLowerCase().trim();
      const mIsHindi = !!(m.isHindi || mTitle.toLowerCase().includes('hindi'));

      if (sid && (mSid === sid || mId === sid || mId === `mb-m-${sid}`)) return true;
      if (dPath && mDPath && dPath === mDPath) return true;
      if (cleanTitle && mClean === cleanTitle && isHindi === mIsHindi) return true;
    }
  }

  return false;
}

function getOptimizedImageUrl(url) {
  if (!url) return '/assets/fobs_logo.png';
  if (url.includes('image.tmdb.org/t/p/')) {
    return url.replace(/\/t\/p\/(?:w\d+|original)\//, '/t/p/w342/');
  }
  if (url.includes('pbcdnw.aoneroom.com') || url.includes('macdn.aoneroom.com')) {
    return `/api/proxy/image?url=${encodeURIComponent(url)}`;
  }
  return url;
}

function renderImporterGrid(items) {
  state.lastMovieBoxItems = items || [];
  const grid = document.getElementById('importer-results-grid');
  if (!items || items.length === 0) {
    const rawTotal = (state.movieboxRawItems || []).length;
    const currentAudio = document.getElementById('imp-filter-audio')?.value || 'all';
    const currentSearch = (document.getElementById('importer-search-input')?.value || '').trim();
    if (rawTotal > 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-filter-circle-xmark" style="font-size:32px; color:var(--text-dim); margin-bottom:12px; display:block;"></i>
          No matching titles found for the selected filters out of ${rawTotal} available titles.<br>
          <div style="display:inline-flex; gap:8px; margin-top:14px; flex-wrap:wrap; justify-content:center;">
            ${currentAudio !== 'all' ? `<button type="button" class="btn-primary" onclick="document.getElementById('imp-filter-audio').value='all'; applyImporterFilters();" style="font-size:12px;"><i class="fa-solid fa-volume-high"></i> Show All Audio Versions (${rawTotal})</button>` : ''}
            <button type="button" class="btn-secondary" onclick="resetImporterFilters()" style="font-size:12px;"><i class="fa-solid fa-rotate-left"></i> Reset All Filters</button>
          </div>
        </div>
      `;
    } else if (currentSearch) {
      grid.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-magnifying-glass" style="font-size:32px; color:var(--text-dim); margin-bottom:12px; display:block;"></i>
          No titles found matching "<strong>${escapeHtml(currentSearch)}</strong>".<br>
          <div style="margin-top:14px; display:flex; gap:10px; justify-content:center;">
            <button type="button" class="btn-primary" onclick="searchMovieBox()" style="font-size:12px;"><i class="fa-solid fa-rotate-right"></i> Retry Search</button>
            <button type="button" class="btn-secondary" onclick="loadMovieBoxRecent('all')" style="font-size:12px;"><i class="fa-solid fa-globe"></i> Load All Feeds</button>
          </div>
        </div>
      `;
    } else {
      grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-magnifying-glass" style="font-size:32px; color:var(--text-dim); margin-bottom:12px; display:block;"></i>No titles available in this feed. Try searching or switching to another feed tab.<br><button type="button" class="btn-secondary" onclick="loadMovieBoxRecent(\'all\')" style="margin-top:12px; font-size:12px;"><i class="fa-solid fa-globe"></i> Load All Feeds</button></div>';
    }
    return;
  }

  const monthsMap = {
    '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr',
    '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Aug',
    '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
  };

  grid.innerHTML = items.map((item, idx) => {
    const isSeries = item.type === 'series' || (item.category && item.category.toLowerCase().includes('series'));
    const tLower = (item.title || '').toLowerCase();
    const isEnglish = /\[\s*english\s*\]|\(\s*english\s*\)|\benglish\s*dub(bed)?\b/i.test(item.title || '') ||
                      item.corner === 'English' || (item.audioTag && /english/i.test(item.audioTag));

    const isBangla = /\[\s*bangla\s*\]|\[\s*bengali\s*\]|\(\s*bangla\s*\)|\bbangla\s*dub(bed)?\b/i.test(tLower) ||
                     item.corner === 'Bengali' || item.corner === 'Bangla' ||
                     (item.audioTag && /bangla dubbed|bengali dubbed/i.test(item.audioTag));

    const isHindi = !isEnglish && !isBangla && (
      /\[\s*hindi\s*\]|\(\s*hindi\s*\)|\bhindi\s*dub(bed)?\b/i.test(tLower) ||
      item.corner === 'Hindi' ||
      (item.audioTag && /hindi dubbed/i.test(item.audioTag)) ||
      (item.section && /hindi dubbed/i.test(item.section))
    );

    let audioBadgeHtml = '';
    if (isHindi) {
      audioBadgeHtml = '<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> Hindi Dubbed</span>';
    } else if (isEnglish) {
      audioBadgeHtml = '<span class="card-badge-top-left badge-audio-english"><i class="fa-solid fa-volume-high"></i> English Dubbed</span>';
    } else if (isBangla) {
      audioBadgeHtml = '<span class="card-badge-top-left badge-audio-bangla"><i class="fa-solid fa-volume-high"></i> Bangla Dubbed</span>';
    } else {
      audioBadgeHtml = '<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> Original Audio</span>';
    }

    const typeBadgeHtml = isSeries
      ? '<span class="card-badge-top-right"><i class="fa-solid fa-tv"></i> Series</span>'
      : '<span class="card-badge-top-right"><i class="fa-solid fa-film"></i> Movie</span>';

    const ratingBadgeHtml = `<span class="card-badge-rating"><i class="fa-solid fa-star"></i> ${escapeHtml(item.rating || '8.5')}</span>`;

    const monthName = item.month && monthsMap[item.month] ? monthsMap[item.month] + ' ' : '';
    const dateSub = `${monthName}${item.year || '2026'}`;
    const indSub = item.industry ? ` &bull; ${escapeHtml(item.industry)}` : '';

    const isImported = isItemAlreadyImported(item);
    if (isImported) item.alreadyImported = true;
    const isComingSoon = !!item.isComingSoon || item.hasResource === false;
    const comingSoonBadgeHtml = isComingSoon ? '<span class="card-badge-coming-soon"><i class="fa-solid fa-hourglass-half"></i> Coming Soon</span>' : '';

    const actionHtml = isImported
      ? `<div class="importer-card-imported-bar">
          <span class="badge-already-imported"><i class="fa-solid fa-circle-check"></i> Already Imported</span>
          <button type="button" class="btn-importer-update" onclick="event.stopPropagation(); openImporterItemUpdate(${idx})" title="Update / Check for new episodes">
            <i class="fa-solid fa-arrows-rotate"></i> Update
          </button>
        </div>`
      : (isComingSoon
        ? `<button type="button" class="btn-secondary importer-card-btn" style="background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.35);" onclick="event.stopPropagation(); openImportModalByIndex(${idx})">
            <i class="fa-solid fa-hourglass-half"></i> Coming Soon
          </button>`
        : `<button type="button" class="btn-primary glow importer-card-btn" onclick="event.stopPropagation(); openImportModalByIndex(${idx})">
            <i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import
          </button>`);

    return `
      <div class="importer-card" onclick="openImporterCardClick(${idx})" style="cursor: pointer; position:relative;">
        <div class="importer-card-poster-wrap">
          <img src="${getOptimizedImageUrl(item.poster)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${comingSoonBadgeHtml || audioBadgeHtml}
          ${typeBadgeHtml}
          ${ratingBadgeHtml}
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub">${dateSub}${indSub}</div>
          ${item.type === 'series' ? `<div style="font-size: 10.5px; color: #38bdf8; font-weight: 600; margin: 2px 0 4px 0;"><i class="fa-solid fa-layer-group"></i> Multi-Season Series (All Seasons Available)</div>` : ''}
          ${actionHtml}
        </div>
      </div>
    `;
  }).join('');
}

function openImporterCardClick(idx) {
  const item = state.lastMovieBoxItems?.[idx];
  if (!item) return;
  if (isItemAlreadyImported(item)) {
    openImporterItemUpdate(idx);
  } else {
    openImportModal(item);
  }
}

function openImporterItemUpdate(idx) {
  const item = state.lastMovieBoxItems?.[idx];
  if (!item) return;
  const isSeries = item.type === 'series' || (item.category && item.category.toLowerCase().includes('series'));
  if (isSeries) {
    checkSeriesUpdatesByItem(item);
  } else {
    // If it's a movie, check if it's already in state.movies
    const sid = String(item.subjectId || item.id || '').trim();
    const dPath = String(item.detailPath || '').trim();
    const cleanTitle = (item.title || '')
      .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
      .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
      .toLowerCase().trim();
    const isHindi = !!(item.isHindi || (item.title || '').toLowerCase().includes('hindi'));

    const existingMovie = (state.movies || []).find(m => {
      if (sid && (String(m.subjectId) === sid || m.id === `mb-m-${sid}` || m.id === sid)) return true;
      if (dPath && (m.detailPath === dPath || m.movieBoxDetailPath === dPath)) return true;
      const mClean = (m.title || '')
        .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
        .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
        .toLowerCase().trim();
      const mIsHindi = !!(m.isHindi || (m.title || '').toLowerCase().includes('hindi'));
      return mClean === cleanTitle && mIsHindi === isHindi;
    });

    if (existingMovie && typeof openEditMovieModal === 'function') {
      openEditMovieModal(existingMovie.id);
    } else {
      openImportModal(item);
    }
  }
}

function openImportModalByIndex(idx) {
  const item = state.lastMovieBoxItems?.[idx];
  if (!item) return;
  if (isItemAlreadyImported(item)) {
    openImporterItemUpdate(idx);
  } else {
    openImportModal(item);
  }
}

function syncImportCategoryFromIndustry() {
  const select = document.getElementById('imp-industry');
  let ind = select?.value || 'Hollywood';
  if (ind === '__custom__') {
    const custom = prompt('Enter Custom Country or Industry (e.g. Qatar, Spain, France, Indonesia):');
    if (custom && custom.trim()) {
      ind = custom.trim();
      ensureIndustryOption('imp-industry', ind);
      if (select) select.value = ind;
    } else {
      ind = 'Hollywood';
      if (select) select.value = 'Hollywood';
    }
  }
  const isSeries = document.getElementById('imp-type')?.value === 'series';
  const isHindi = !!document.getElementById('imp-ishindi')?.checked;
  let cat = 'Hollywood Movies';
  if (isSeries) {
    if (ind === 'Korean') cat = isHindi ? 'Korean (Dubbed) Series' : 'Korean Series';
    else if (ind === 'Japanese') cat = isHindi ? 'Japanese (Dubbed) Series' : 'Japanese Series';
    else if (ind === 'Chinese') cat = isHindi ? 'Chinese (Dubbed) Series' : 'Chinese Drama';
    else if (ind === 'Thai') cat = isHindi ? 'Thai (Dubbed) Series' : 'Thai Series';
    else if (ind === 'Hong Kong') cat = isHindi ? 'Hong Kong (Dubbed) Series' : 'Hong Kong Series';
    else if (ind === 'Turkish') cat = isHindi ? 'Turkish Drama' : 'Turkish Series';
    else if (ind === 'Anime') cat = isHindi ? 'Anime Series (Hindi Dub)' : 'Anime';
    else if (ind === 'Bollywood') cat = 'Bollywood Series';
    else if (ind === 'South Indian') cat = 'South Indian Series';
    else if (ind === 'Bengali') cat = isHindi ? 'Bengali (Dubbed) Series' : 'Bengali Series';
    else if (ind === 'Hollywood') cat = isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
    else if (ind && ind !== 'Other') cat = isHindi ? `${ind} (Dubbed) Series` : `${ind} Series`;
  } else {
    if (ind === 'Korean') cat = isHindi ? 'Korean (Dubbed) Movies' : 'Korean Movie';
    else if (ind === 'Japanese') cat = isHindi ? 'Japanese (Dubbed) Movies' : 'Japanese Movies';
    else if (ind === 'Chinese') cat = isHindi ? 'Chinese (Dubbed) Movies' : 'Chinese Movies';
    else if (ind === 'Thai') cat = isHindi ? 'Thai (Dubbed) Movies' : 'Thai Movies';
    else if (ind === 'Hong Kong') cat = isHindi ? 'Hong Kong (Dubbed) Movies' : 'Hong Kong Movies';
    else if (ind === 'Turkish') cat = isHindi ? 'Turkish Movies (Hindi)' : 'Turkish Movies';
    else if (ind === 'Anime') cat = isHindi ? 'Anime Movies (Hindi Dub)' : 'Anime Movies';
    else if (ind === 'Bollywood') cat = 'Bollywood Movies';
    else if (ind === 'South Indian') cat = 'South (Dubbed) Movies';
    else if (ind === 'Bengali') cat = 'Bengali';
    else if (ind === 'Hollywood') cat = isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
    else if (ind && ind !== 'Other') cat = isHindi ? `${ind} (Dubbed) Movies` : `${ind} Movies`;
  }
  const catEl = document.getElementById('imp-category');
  if (catEl) catEl.value = cat;
}
window.syncImportCategoryFromIndustry = syncImportCategoryFromIndustry;

function toggleImportType(type) {
  const row = document.getElementById('imp-series-row');
  if (row) row.style.display = (type === 'series') ? 'flex' : 'none';
}

async function openImportModal(item) {
  const isSeries = item.type === 'series' || (item.category && item.category.toLowerCase().includes('series'));
  const sId = String(item.subjectId || item.id || '');
  const dPath = item.detailPath || '';
  const tLower = (item.title || '').toLowerCase();
  const isHindi = item.audioCategory === 'hindi' || !!item.isHindi || tLower.includes('[hindi]') || tLower.includes('hindi dubbed');
  const isBangla = item.audioCategory === 'bangla' || !!item.isBangla || tLower.includes('[bengali]') || tLower.includes('[bangla]');

  let detectedInd = item.industry || 'Hollywood';
  if (detectedInd === 'Tollywood') detectedInd = 'South Indian';
  if (detectedInd) ensureIndustryOption('imp-industry', detectedInd);

  // Suggest accurate catalog category matching app schema
  let suggestedCat = '';
  if (isSeries) {
    if (detectedInd === 'Korean') suggestedCat = isHindi ? 'Korean (Dubbed) Series' : 'Korean Series';
    else if (detectedInd === 'Japanese') suggestedCat = isHindi ? 'Japanese (Dubbed) Series' : 'Japanese Series';
    else if (detectedInd === 'Chinese') suggestedCat = isHindi ? 'Chinese (Dubbed) Series' : 'Chinese Drama';
    else if (detectedInd === 'Thai') suggestedCat = isHindi ? 'Thai (Dubbed) Series' : 'Thai Series';
    else if (detectedInd === 'Hong Kong') suggestedCat = isHindi ? 'Hong Kong (Dubbed) Series' : 'Hong Kong Series';
    else if (detectedInd === 'Turkish') suggestedCat = isHindi ? 'Turkish Drama' : 'Turkish Series';
    else if (detectedInd === 'Anime') suggestedCat = isHindi ? 'Anime Series (Hindi Dub)' : 'Anime';
    else if (detectedInd === 'Bollywood') suggestedCat = 'Bollywood Series';
    else if (detectedInd === 'South Indian') suggestedCat = 'South Indian Series';
    else if (detectedInd === 'Bengali') suggestedCat = isBangla ? 'Bengali Series' : 'Bengali (Dubbed) Series';
    else if (detectedInd === 'Hollywood') suggestedCat = isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
    else if (detectedInd && detectedInd !== 'Other') suggestedCat = isHindi ? `${detectedInd} (Dubbed) Series` : `${detectedInd} Series`;
    else suggestedCat = isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
  } else {
    if (detectedInd === 'Korean') suggestedCat = isHindi ? 'Korean (Dubbed) Movies' : 'Korean Movie';
    else if (detectedInd === 'Japanese') suggestedCat = isHindi ? 'Japanese (Dubbed) Movies' : 'Japanese Movies';
    else if (detectedInd === 'Chinese') suggestedCat = isHindi ? 'Chinese (Dubbed) Movies' : 'Chinese Movies';
    else if (detectedInd === 'Thai') suggestedCat = isHindi ? 'Thai (Dubbed) Movies' : 'Thai Movies';
    else if (detectedInd === 'Hong Kong') suggestedCat = isHindi ? 'Hong Kong (Dubbed) Movies' : 'Hong Kong Movies';
    else if (detectedInd === 'Turkish') suggestedCat = isHindi ? 'Turkish Movies (Hindi)' : 'Turkish Movies';
    else if (detectedInd === 'Anime') suggestedCat = isHindi ? 'Anime Movies (Hindi Dub)' : 'Anime Movies';
    else if (detectedInd === 'Bollywood') suggestedCat = 'Bollywood Movies';
    else if (detectedInd === 'South Indian') suggestedCat = 'South (Dubbed) Movies';
    else if (detectedInd === 'Bengali') suggestedCat = 'Bengali';
    else if (detectedInd === 'Hollywood') suggestedCat = isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
    else if (detectedInd && detectedInd !== 'Other') suggestedCat = isHindi ? `${detectedInd} (Dubbed) Movies` : `${detectedInd} Movies`;
    else suggestedCat = isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
  }

  document.getElementById('imp-subjectId').value = sId;
  document.getElementById('imp-detailPath').value = dPath;
  document.getElementById('imp-poster').value = item.poster || '';
  document.getElementById('imp-cover').value = item.backdrop || item.cover || item.poster || '';
  document.getElementById('imp-title').value = item.title || '';
  document.getElementById('imp-year').value = item.year || '2026';
  document.getElementById('imp-rating').value = item.rating || '8.5';
  document.getElementById('imp-type').value = isSeries ? 'series' : 'movie';
  document.getElementById('imp-industry').value = detectedInd;
  document.getElementById('imp-category').value = item.category || suggestedCat;
  document.getElementById('imp-ishindi').checked = isHindi;
  document.getElementById('imp-featured').checked = false;
  if (document.getElementById('imp-add-bangla-sub')) document.getElementById('imp-add-bangla-sub').checked = Boolean(item.hasBanglaSub);
  if (document.getElementById('imp-add-fobs-special')) document.getElementById('imp-add-fobs-special').checked = false;
  toggleImportType(isSeries ? 'series' : 'movie');

  const trackerBox = document.getElementById('imp-ongoing-tracker-box');
  if (trackerBox) trackerBox.style.display = 'none';

  const seasonSel = document.getElementById('imp-season-mode');
  if (seasonSel) {
    seasonSel.innerHTML = '<option value="all">🌟 All Seasons (Auto-Detecting...)</option>';
  }

  const statusText = document.getElementById('imp-autodetect-status');
  statusText.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color: #00f2fe;"></i> Auto-detecting real released episodes, stream URLs &amp; metadata from MovieBox &amp; TMDb...';

  openModal('import-modal');

  // Query unified Auto-Detect Engine
  try {
    let d = null;
    let autoErr = '';
    try {
      const autoRes = await authFetch(`${API_BASE}/api/admin/auto-detect?q=${encodeURIComponent(item.title || '')}&subjectId=${encodeURIComponent(sId)}&detailPath=${encodeURIComponent(dPath)}&type=${isSeries ? 'series' : 'movie'}`);
      const autoData = await autoRes.json();
      if (autoData && autoData.success && autoData.data) {
        d = autoData.data;
      } else if (autoData && autoData.error) {
        autoErr = autoData.error;
      }
    } catch (e) {
      autoErr = e.message;
    }

    // Fallback directly to moviebox detail if auto-detect didn't return
    if (!d) {
      try {
        const data = await authFetch(`${API_BASE}/api/admin/moviebox/detail?subjectId=${encodeURIComponent(sId)}&detailPath=${encodeURIComponent(dPath)}`);
        const res = await data.json();
        if (res && res.success && res.detail) {
          d = res.detail;
          // Ensure totalEpisodes & releasedEpisodesCount are properly derived from seasons
          if (Array.isArray(d.seasons) && d.seasons.length > 0) {
            let calcTotal = 0;
            d.seasons.forEach(s => {
              const epC = Math.max(parseInt(s.maxEp, 10) || 0, s.allEp ? s.allEp.split(',').filter(Boolean).length : 0, s.episodesCount || 0, s.episodes?.length || 0);
              calcTotal += epC;
            });
            if (calcTotal > 0) {
              d.releasedEpisodesCount = calcTotal;
              d.totalEpisodes = calcTotal;
            }
          }
        }
      } catch (e) {
        if (!autoErr) autoErr = e.message;
      }
    }

    if (!d && autoErr) {
      showToast(`Auto-detect warning: ${autoErr}`, 'warning');
    }

    if (d) {
      if (d.title && !document.getElementById('imp-title').value.includes(d.title)) {
        document.getElementById('imp-title').value = d.title;
      }
      const finalType = isSeries ? 'series' : (d.type || document.getElementById('imp-type').value || 'movie');
      document.getElementById('imp-type').value = finalType;
      toggleImportType(finalType);

      state.isImportOngoing = !!d.isOngoing;
      state.importPlannedEps = Math.max(d.plannedEpisodesCount || 0, d.totalEpisodes || 0, d.releasedEpisodesCount || 0, 1);
      state.importReleasedEps = d.isOngoing
        ? Math.max(d.releasedEpisodesCount || d.totalEpisodes || 0, 1)
        : Math.max(d.releasedEpisodesCount || 0, d.totalEpisodes || 0, state.importPlannedEps, 1);

      const trackerBox = document.getElementById('imp-ongoing-tracker-box');
      const relCountEl = document.getElementById('imp-ongoing-released-count');
      const planCountEl = document.getElementById('imp-ongoing-planned-count');
      const ongoingTitleEl = document.getElementById('imp-ongoing-status-title');
      const ongoingDescEl = document.getElementById('imp-ongoing-status-desc');

      if (trackerBox && (isSeries || d.type === 'series')) {
        trackerBox.style.display = 'flex';
        if (relCountEl) relCountEl.textContent = state.importReleasedEps;
        if (planCountEl) planCountEl.textContent = state.importPlannedEps;
        if (d.isOngoing || state.importReleasedEps < state.importPlannedEps) {
          if (ongoingTitleEl) ongoingTitleEl.innerHTML = '<i class="fa-solid fa-clock-rotate-left"></i> Ongoing Series Real-Time Tracking';
          if (ongoingDescEl) ongoingDescEl.textContent = `${state.importReleasedEps} of ${state.importPlannedEps} Episode(s) currently released in MovieBox. Working streams ready.`;
        } else {
          if (ongoingTitleEl) ongoingTitleEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> Completed Series';
          if (ongoingDescEl) ongoingDescEl.textContent = `All ${state.importReleasedEps} Episode(s) fully released and ready to import.`;
        }
      } else if (trackerBox) {
        trackerBox.style.display = 'none';
      }

      if (seasonSel) {
        seasonSel.innerHTML = '';
        if (d.seasons && d.seasons.length > 0) {
          const allOpt = document.createElement('option');
          allOpt.value = 'all';
          allOpt.textContent = `🌟 All Seasons (${d.seasons.length} Seasons • ${state.importReleasedEps} Episodes)`;
          seasonSel.appendChild(allOpt);

          d.seasons.forEach(s => {
            const opt = document.createElement('option');
            opt.value = String(s.seasonNumber || s.se);
            const epC = Math.max(s.episodesCount || 0, s.episodes?.length || 0, s.plannedEpisodesCount || 0, s.releasedEpisodesCount || 0, s.maxEp || 0, 1);
            opt.textContent = `Season ${s.seasonNumber || s.se} (${epC} Episodes)`;
            seasonSel.appendChild(opt);
          });
        } else {
          const detectedEp = state.importReleasedEps;
          const opt = document.createElement('option');
          opt.value = 'all';
          opt.textContent = `🌟 Season 1 (${detectedEp} Episode${detectedEp > 1 ? 's' : ''})`;
          seasonSel.appendChild(opt);
        }
      }

      if (state.importReleasedEps) document.getElementById('imp-episodes').value = state.importReleasedEps;
      if (d.year) document.getElementById('imp-year').value = d.year;
      if (d.rating) document.getElementById('imp-rating').value = d.rating;
      if (d.industry) document.getElementById('imp-industry').value = d.industry;
      if (d.category) document.getElementById('imp-category').value = d.category;
      if (typeof d.isHindi === 'boolean') document.getElementById('imp-ishindi').checked = d.isHindi;
      if (d.cover) document.getElementById('imp-cover').value = d.cover;
      if (d.backdrop && !document.getElementById('imp-cover').value) document.getElementById('imp-cover').value = d.backdrop;

      if (d.seasons && d.seasons.length > 1) {
        const breakdown = d.seasons.map(s => `S${s.seasonNumber || s.se}: ${Math.max(s.episodesCount || 0, s.episodes?.length || 0, s.maxEp || 0)} eps`).join(' • ');
        statusText.innerHTML = `<i class="fa-solid fa-circle-check text-emerald" style="color: #10b981;"></i> <strong>Auto-Detected:</strong> ${d.seasons.length} Seasons (${state.importReleasedEps} Episodes) &bull; ${d.industry} (${d.category})<br><small style="color: #64748b;">${breakdown}</small>`;
      } else {
        statusText.innerHTML = `<i class="fa-solid fa-circle-check text-emerald" style="color: #10b981;"></i> <strong>Auto-Detected:</strong> ${state.importReleasedEps} Episode(s) Loaded &bull; ${d.industry} (${d.category})`;
      }

      // Initialize detailed seasons & episodes preview for import
      if (isSeries || d.type === 'series') {
        state.importPreviewSeasons = (Array.isArray(d.seasons) && d.seasons.length > 0)
          ? JSON.parse(JSON.stringify(d.seasons))
          : [];

        // Ensure every season has its full episodes generated
        state.importPreviewSeasons.forEach(season => {
          const seNum = parseInt(season.seasonNumber || season.se, 10) || 1;
          const targetEpCount = Math.max(
            parseInt(season.plannedEpisodesCount, 10) || 0,
            parseInt(season.releasedEpisodesCount, 10) || 0,
            parseInt(season.episodesCount, 10) || 0,
            parseInt(season.maxEp, 10) || 0,
            Array.isArray(season.episodes) ? season.episodes.length : 0,
            1
          );

          if (!Array.isArray(season.episodes) || season.episodes.length < targetEpCount) {
            const eps = Array.isArray(season.episodes) ? season.episodes : [];
            for (let ep = eps.length + 1; ep <= targetEpCount; ep++) {
              const epUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${ep}` : '';
              eps.push({
                number: String(ep).padStart(2, '0'),
                episode: ep,
                season: seNum,
                title: `Episode ${ep}`,
                streamUrl: epUrl,
                duration: '45 min'
              });
            }
            season.episodes = eps;
            season.episodesCount = eps.length;
          }
        });

        if (state.importPreviewSeasons.length === 0) {
          const epCount = state.importReleasedEps || 16;
          const eps = [];
          for (let ep = 1; ep <= epCount; ep++) {
            const epUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=1&ep=${ep}` : '';
            eps.push({
              number: String(ep).padStart(2, '0'),
              episode: ep,
              season: 1,
              title: `Episode ${ep}`,
              streamUrl: epUrl,
              duration: '45 min'
            });
          }
          state.importPreviewSeasons = [{ seasonNumber: 1, title: 'Season 1', episodesCount: eps.length, episodes: eps }];
        }

        const totalEpsAllSeasons = state.importPreviewSeasons.reduce((acc, s) => acc + (s.episodesCount || s.episodes?.length || 0), 0);
        if (totalEpsAllSeasons) document.getElementById('imp-episodes').value = totalEpsAllSeasons;

        const titleSeasonMatch = (item.title || d.title || '').match(/\b(?:s|season\s*)(\d+)\b/i);
        const targetSeasonNum = titleSeasonMatch ? parseInt(titleSeasonMatch[1], 10) : null;
        if (targetSeasonNum && d.seasons && d.seasons.some(s => (s.seasonNumber || s.se) === targetSeasonNum)) {
          if (seasonSel) seasonSel.value = String(targetSeasonNum);
          const matchIdx = state.importPreviewSeasons.findIndex(s => (s.seasonNumber || s.se) === targetSeasonNum);
          if (matchIdx !== -1) {
            state.activeImportPreviewSeasonIdx = matchIdx;
            const targetSeason = state.importPreviewSeasons[matchIdx];
            const epCount = targetSeason?.episodesCount || targetSeason?.episodes?.length;
            if (epCount) document.getElementById('imp-episodes').value = epCount;
          }
        } else {
          if (seasonSel) seasonSel.value = 'all';
          state.activeImportPreviewSeasonIdx = 0;
        }

        renderImportEpisodesPreview();
      } else {
        state.importPreviewSeasons = [];
        renderImportEpisodesPreview();
      }
    }
  } catch (err) {
    statusText.innerHTML = '<i class="fa-solid fa-circle-check text-emerald" style="color: #10b981;"></i> Auto-detect loaded standard metadata. Ready to import.';
  }
}

function renderImportEpisodesPreview() {
  const box = document.getElementById('imp-episodes-preview-box');
  const tabsEl = document.getElementById('imp-preview-seasons-tabs');
  const tableEl = document.getElementById('imp-preview-episodes-table');
  const totalCountEl = document.getElementById('imp-preview-total-eps');
  if (!box || !tabsEl || !tableEl) return;

  const seasons = state.importPreviewSeasons || [];
  if (seasons.length === 0) {
    box.style.display = 'none';
    return;
  }

  box.style.display = 'block';
  const totalEps = seasons.reduce((sum, s) => sum + (Array.isArray(s.episodes) ? s.episodes.length : 0), 0);
  if (totalCountEl) totalCountEl.innerText = `${seasons.length} Seasons • ${totalEps} Episodes`;

  if (state.activeImportPreviewSeasonIdx === undefined || state.activeImportPreviewSeasonIdx >= seasons.length) {
    state.activeImportPreviewSeasonIdx = 0;
  }

  tabsEl.innerHTML = seasons.map((s, idx) => `
    <button type="button" class="btn-sm-secondary ${idx === state.activeImportPreviewSeasonIdx ? 'btn-sm-primary' : ''}" onclick="selectImportPreviewSeason(${idx})" style="padding: 5px 10px; font-size: 12px;">
      ${escapeHtml(s.title || `Season ${s.seasonNumber || (idx + 1)}`)} (${s.episodes?.length || 0})
    </button>
  `).join('');

  const activeSeason = seasons[state.activeImportPreviewSeasonIdx] || seasons[0];
  const eps = activeSeason.episodes || [];

  if (eps.length === 0) {
    tableEl.innerHTML = '<div style="color: #64748b; font-size: 12px; padding: 10px 0;">No episodes in this season. <button type="button" class="btn-sm-primary" onclick="addCustomEpisodeToImport()"><i class="fa-solid fa-plus"></i> Add Episode 1</button></div>';
    return;
  }

  tableEl.innerHTML = `
    <table class="data-table" style="font-size: 12px; margin-top: 6px;">
      <thead>
        <tr>
          <th style="width: 45px;">Ep</th>
          <th>Title</th>
          <th>Stream URL</th>
          <th style="width: 40px; text-align: right;">Action</th>
        </tr>
      </thead>
      <tbody>
        ${eps.map((ep, eIdx) => `
          <tr>
            <td><strong>${ep.episode || (eIdx + 1)}</strong></td>
            <td>
              <input type="text" class="custom-input-sm" value="${escapeHtml(ep.title || `Episode ${ep.episode || (eIdx + 1)}`)}" onchange="updateImportPreviewEp(${state.activeImportPreviewSeasonIdx}, ${eIdx}, 'title', this.value)" style="padding: 4px 8px; font-size: 12px;">
            </td>
            <td>
              <input type="text" class="custom-input-sm" value="${escapeHtml(ep.streamUrl || '')}" onchange="updateImportPreviewEp(${state.activeImportPreviewSeasonIdx}, ${eIdx}, 'streamUrl', this.value)" style="padding: 4px 8px; font-size: 11px;">
            </td>
            <td style="text-align: right;">
              <button type="button" class="btn-action-icon danger" onclick="deleteImportPreviewEp(${state.activeImportPreviewSeasonIdx}, ${eIdx})" style="padding: 3px 6px; font-size: 11px;"><i class="fa-solid fa-trash-can"></i></button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function selectImportPreviewSeason(idx) {
  state.activeImportPreviewSeasonIdx = idx;
  renderImportEpisodesPreview();
}

function updateImportPreviewEp(sIdx, eIdx, field, val) {
  if (state.importPreviewSeasons && state.importPreviewSeasons[sIdx] && state.importPreviewSeasons[sIdx].episodes[eIdx]) {
    state.importPreviewSeasons[sIdx].episodes[eIdx][field] = val;
  }
}

function deleteImportPreviewEp(sIdx, eIdx) {
  if (state.importPreviewSeasons && state.importPreviewSeasons[sIdx] && state.importPreviewSeasons[sIdx].episodes) {
    state.importPreviewSeasons[sIdx].episodes.splice(eIdx, 1);
    state.importPreviewSeasons[sIdx].episodesCount = state.importPreviewSeasons[sIdx].episodes.length;
    renderImportEpisodesPreview();
  }
}

function addCustomEpisodeToImport() {
  if (!state.importPreviewSeasons || state.importPreviewSeasons.length === 0) {
    state.importPreviewSeasons = [{ seasonNumber: 1, title: 'Season 1', episodes: [] }];
    state.activeImportPreviewSeasonIdx = 0;
  }
  const season = state.importPreviewSeasons[state.activeImportPreviewSeasonIdx];
  if (!season) return;
  if (!Array.isArray(season.episodes)) season.episodes = [];
  const nextNum = season.episodes.length + 1;
  const sId = document.getElementById('imp-subjectId')?.value || '';
  const dPath = document.getElementById('imp-detailPath')?.value || '';
  const seNum = season.seasonNumber || 1;
  const epUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${nextNum}` : '';

  season.episodes.push({
    episode: nextNum,
    episodeNumber: nextNum,
    number: String(nextNum).padStart(2, '0'),
    title: `Episode ${nextNum}`,
    season: seNum,
    streamUrl: epUrl,
    duration: '45 min'
  });
  season.episodesCount = season.episodes.length;
  renderImportEpisodesPreview();
}

function addCustomSeasonToImport() {
  if (!state.importPreviewSeasons) state.importPreviewSeasons = [];
  const nextSe = state.importPreviewSeasons.length + 1;
  state.importPreviewSeasons.push({
    seasonNumber: nextSe,
    title: `Season ${nextSe}`,
    episodes: []
  });
  state.activeImportPreviewSeasonIdx = state.importPreviewSeasons.length - 1;
  renderImportEpisodesPreview();
}

function filterImportPreviewSeason(val) {
  if (val === 'all') {
    state.activeImportPreviewSeasonIdx = 0;
    const totalEpsAllSeasons = (state.importPreviewSeasons || []).reduce((acc, s) => acc + (s.episodesCount || s.episodes?.length || 0), 0);
    if (totalEpsAllSeasons) document.getElementById('imp-episodes').value = totalEpsAllSeasons;
  } else {
    const seNum = parseInt(val, 10);
    const idx = (state.importPreviewSeasons || []).findIndex(s => (s.seasonNumber || s.se) === seNum);
    if (idx !== -1) {
      state.activeImportPreviewSeasonIdx = idx;
      const targetSeason = state.importPreviewSeasons[idx];
      const epCount = targetSeason.episodesCount || targetSeason.episodes?.length || 0;
      if (epCount) document.getElementById('imp-episodes').value = epCount;
    }
  }
  renderImportEpisodesPreview();
}

function loadAllPlannedEpisodesToImport() {
  if (!state.importPreviewSeasons || state.importPreviewSeasons.length === 0) return;
  const plannedTotal = state.importPlannedEps || 12;
  const sId = document.getElementById('imp-subjectId')?.value || '';
  const dPath = document.getElementById('imp-detailPath')?.value || '';

  const season = state.importPreviewSeasons[state.activeImportPreviewSeasonIdx || 0];
  if (!season) return;
  if (!Array.isArray(season.episodes)) season.episodes = [];

  const seNum = season.seasonNumber || 1;
  const currentCount = season.episodes.length;

  for (let ep = currentCount + 1; ep <= plannedTotal; ep++) {
    const epUrl = sId ? `/api/moviebox/stream?id=${sId}&path=${encodeURIComponent(dPath)}&se=${seNum}&ep=${ep}` : '';
    season.episodes.push({
      number: String(ep).padStart(2, '0'),
      episode: ep,
      season: seNum,
      title: `Episode ${ep}`,
      streamUrl: epUrl,
      duration: '45 min'
    });
  }
  season.episodesCount = season.episodes.length;
  renderImportEpisodesPreview();
  showToast(`Loaded placeholder slots for all ${plannedTotal} planned episodes.`, 'info');
}

// ============================================================
// REAL-TIME ONGOING DRAMA & NEW EPISODES SYNC ENGINE
// ============================================================

state.currentNewEpisodesToSync = [];
state.updatingSeriesId = null;

async function checkSeriesUpdates(seriesId) {
  if (!seriesId) return;
  state.updatingSeriesId = seriesId;

  // Reset modal UI
  const titleEl = document.getElementById('series-update-title');
  const statusEl = document.getElementById('series-update-status-line');
  const posterEl = document.getElementById('series-update-poster');
  const alertEl = document.getElementById('series-update-alert-box');
  const listBox = document.getElementById('series-update-list-box');
  const btnSync = document.getElementById('btn-sync-new-episodes');

  if (titleEl) titleEl.textContent = 'Checking updates...';
  if (statusEl) statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-cyan"></i> Connecting to MovieBox API & checking newly released episodes...';
  if (alertEl) alertEl.innerHTML = '';
  if (listBox) listBox.style.display = 'none';
  if (btnSync) btnSync.style.display = 'none';

  openModal('series-update-modal');

  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${encodeURIComponent(seriesId)}/check-updates`);
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to check updates');

    if (titleEl) titleEl.textContent = data.title || 'Series';
    if (posterEl) posterEl.src = data.poster || '/assets/fobs_logo.png';
    if (statusEl) {
      statusEl.innerHTML = `Current in FOBS TV: <strong>${data.currentEpisodesTotal} Episodes</strong> &bull; Released on MovieBox: <strong>${data.mbReleasedTotal} Episodes</strong> ${data.isOngoing ? '<span class="badge-tag" style="background:rgba(245,158,11,0.2); color:#fbbf24; border:1px solid rgba(245,158,11,0.4); margin-left:6px;"><i class="fa-solid fa-clock"></i> Ongoing Drama</span>' : ''}`;
    }

    state.currentNewEpisodesToSync = JSON.parse(JSON.stringify(data.newEpisodes || []));

    if (data.newEpisodesCount > 0) {
      if (alertEl) {
        alertEl.innerHTML = `
          <div style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); padding: 12px 14px; border-radius: 10px; color: #34d399; display: flex; align-items: center; gap: 10px;">
            <i class="fa-solid fa-bell" style="font-size: 18px;"></i>
            <div>
              <strong style="font-size: 13.5px; display: block;">🎉 ${data.newEpisodesCount} New Released Episode(s) Found on MovieBox!</strong>
              <small style="color: #cbd5e1; font-size: 12px;">These episodes are now live. You can review, edit titles, add/remove, and 1-click sync below.</small>
            </div>
          </div>
        `;
      }
      renderSeriesUpdateTable();
      if (listBox) listBox.style.display = 'block';
      if (btnSync) {
        btnSync.style.display = 'inline-flex';
        btnSync.innerHTML = `<i class="fa-solid fa-bolt"></i> 1-Click Sync New Episodes (${data.newEpisodesCount})`;
      }
    } else {
      if (alertEl) {
        alertEl.innerHTML = `
          <div style="background: rgba(0, 242, 254, 0.1); border: 1px solid rgba(0, 242, 254, 0.3); padding: 14px; border-radius: 10px; color: #00f2fe; display: flex; align-items: center; gap: 12px;">
            <i class="fa-solid fa-circle-check" style="font-size: 20px;"></i>
            <div>
              <strong style="font-size: 13.5px; display: block;">✓ Completely Up to Date!</strong>
              <small style="color: #94a3b8; font-size: 12px;">All ${data.mbReleasedTotal} currently released episode(s) on MovieBox are already synced in your FOBS TV catalog. You can also manually add an episode below or open Full Studio.</small>
            </div>
          </div>
        `;
      }
      if (listBox) listBox.style.display = 'none';
      if (btnSync) btnSync.style.display = 'none';
    }
  } catch (err) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> Error: ${escapeHtml(err.message)}</span>`;
  }
}

function renderSeriesUpdateTable() {
  const tbody = document.getElementById('series-update-tbody');
  const countEl = document.getElementById('series-update-new-count');
  const eps = state.currentNewEpisodesToSync || [];
  if (countEl) countEl.textContent = eps.length;
  if (!tbody) return;

  if (eps.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center" style="padding:15px; color:#64748b;">No new episodes in list. <button type="button" class="btn-sm-primary" onclick="addCustomEpisodeToUpdate()"><i class="fa-solid fa-plus"></i> Add One</button></td></tr>';
    return;
  }

  tbody.innerHTML = eps.map((ep, idx) => `
    <tr>
      <td><strong>S${ep.seasonNumber || 1} Ep${ep.episode || (idx + 1)}</strong></td>
      <td>
        <input type="text" class="custom-input-sm" value="${escapeHtml(ep.title || `Episode ${ep.episode}`)}" onchange="updateNewEpisodeField(${idx}, 'title', this.value)" style="padding: 4px 8px; font-size: 12px;">
      </td>
      <td>
        <input type="text" class="custom-input-sm" value="${escapeHtml(ep.streamUrl || '')}" onchange="updateNewEpisodeField(${idx}, 'streamUrl', this.value)" style="padding: 4px 8px; font-size: 11px;">
      </td>
      <td style="text-align: right;">
        <button type="button" class="btn-action-icon danger" onclick="removeEpisodeFromUpdate(${idx})" title="Remove this episode"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    </tr>
  `).join('');
}

function updateNewEpisodeField(idx, field, val) {
  if (state.currentNewEpisodesToSync && state.currentNewEpisodesToSync[idx]) {
    state.currentNewEpisodesToSync[idx][field] = val;
  }
}

function removeEpisodeFromUpdate(idx) {
  if (state.currentNewEpisodesToSync) {
    state.currentNewEpisodesToSync.splice(idx, 1);
    renderSeriesUpdateTable();
    const btnSync = document.getElementById('btn-sync-new-episodes');
    if (btnSync) {
      if (state.currentNewEpisodesToSync.length > 0) {
        btnSync.innerHTML = `<i class="fa-solid fa-bolt"></i> 1-Click Sync New Episodes (${state.currentNewEpisodesToSync.length})`;
      } else {
        btnSync.style.display = 'none';
      }
    }
  }
}

function addCustomEpisodeToUpdate() {
  if (!state.currentNewEpisodesToSync) state.currentNewEpisodesToSync = [];
  const nextNum = state.currentNewEpisodesToSync.length + 1;
  state.currentNewEpisodesToSync.push({
    seasonNumber: 1,
    episode: nextNum,
    episodeNumber: nextNum,
    title: `Episode ${nextNum}`,
    streamUrl: '',
    duration: '45 min'
  });
  renderSeriesUpdateTable();
  const btnSync = document.getElementById('btn-sync-new-episodes');
  if (btnSync) {
    btnSync.style.display = 'inline-flex';
    btnSync.innerHTML = `<i class="fa-solid fa-bolt"></i> 1-Click Sync New Episodes (${state.currentNewEpisodesToSync.length})`;
  }
}

async function submitSyncNewEpisodes() {
  const eps = state.currentNewEpisodesToSync || [];
  if (eps.length === 0) {
    showToast('No new episodes selected to sync.', 'warning');
    return;
  }
  const btnSync = document.getElementById('btn-sync-new-episodes');
  const originalBtnHtml = btnSync ? btnSync.innerHTML : '';
  if (btnSync) {
    btnSync.disabled = true;
    btnSync.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Syncing & Uploading...';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${encodeURIComponent(state.updatingSeriesId)}/sync-new-episodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodes: eps })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to sync episodes');

    showToast(data.message || `🎉 Successfully synced ${eps.length} new episode(s)!`, 'success', 5000);
    closeModal('series-update-modal');

    // Refresh series catalog if on series tab
    if (typeof loadSeries === 'function') loadSeries();
    // Refresh dashboard stats
    if (typeof loadDashboardData === 'function') loadDashboardData();
  } catch (err) {
    showToast(`Sync error: ${err.message}`, 'error');
  } finally {
    if (btnSync) {
      btnSync.disabled = false;
      btnSync.innerHTML = originalBtnHtml || `<i class="fa-solid fa-bolt"></i> 1-Click Sync New Episodes (${eps.length})`;
    }
  }
}

async function checkSeriesUpdatesByItem(item) {
  if (!state.series || state.series.length === 0) {
    try { await loadSeries(); } catch (_) {}
  }
  const sid = String(item.subjectId || item.id || '').trim();
  const dPath = String(item.detailPath || '').trim();
  const rawTitle = String(item.title || '').trim();
  const cleanTitle = rawTitle
    .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
    .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
    .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
    .toLowerCase().trim();
  const isHindi = !!(item.isHindi || rawTitle.toLowerCase().includes('hindi'));

  // Find in loaded series list by subjectId, detailPath, or cleanTitle + audio
  const existing = (state.series || []).find(s => {
    const sSid = String(s.subjectId || '').trim();
    const sId = String(s.id || '').trim();
    const sDPath = String(s.detailPath || s.movieBoxDetailPath || '').trim();
    const sTitle = String(s.title || '').trim();
    const sClean = sTitle
      .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
      .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
      .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
      .toLowerCase().trim();
    const sIsHindi = !!(s.isHindi || sTitle.toLowerCase().includes('hindi'));

    if (sid && (sSid === sid || sId === `mb-s-${sid}` || sId === sid)) return true;
    if (dPath && sDPath && dPath === sDPath) return true;
    if (cleanTitle && sClean === cleanTitle && isHindi === sIsHindi) return true;
    return false;
  });

  const identifier = existing ? existing.id : (`mb-s-${sid}`);
  checkSeriesUpdates(identifier);
}

function openEpisodesStudioFromUpdate() {
  const sid = state.updatingSeriesId;
  closeModal('series-update-modal');
  if (sid) openEpisodesStudio(sid);
}

async function autoSyncAllSeriesFromAdmin() {
  showToast('Scanning all TV series for newly released episodes on MovieBox...', 'info', 3000);
  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/sync-all`, { method: 'POST' });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Auto-sync failed');
    showToast(data.message || 'Auto-sync completed!', 'success', 6000);
    loadSeries();
  } catch (err) {
    showToast(`Auto-sync error: ${err.message}`, 'error');
  }
}

async function handleImportSubmit(e) {
  e.preventDefault();
  const submitBtn = document.getElementById('btn-import-submit');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing & Saving...';
  }

  const payload = {
    subjectId: document.getElementById('imp-subjectId').value.trim(),
    detailPath: document.getElementById('imp-detailPath').value.trim(),
    title: document.getElementById('imp-title').value.trim(),
    year: document.getElementById('imp-year').value.trim() || '2026',
    rating: document.getElementById('imp-rating').value.trim() || '8.5',
    type: document.getElementById('imp-type').value,
    industry: document.getElementById('imp-industry').value,
    category: document.getElementById('imp-category').value.trim() || 'Hollywood Movies',
    poster: document.getElementById('imp-poster').value.trim(),
    cover: document.getElementById('imp-cover').value.trim(),
    isHindi: document.getElementById('imp-ishindi').checked,
    isFeatured: document.getElementById('imp-featured').checked,
    addToBanglaSubtitle: document.getElementById('imp-add-bangla-sub')?.checked || false,
    addToFobsSpecial: document.getElementById('imp-add-fobs-special')?.checked || false,
    addToTrending: document.getElementById('imp-trending')?.checked || false,
    trendingRank: parseInt(document.getElementById('imp-trending-rank')?.value, 10) || 1,
    seasonMode: document.getElementById('imp-season-mode')?.value || 'all',
    episodesCount: parseInt(document.getElementById('imp-episodes')?.value, 10) || 16
  };

  // Attach full customized seasons if series
  if (payload.type === 'series' && Array.isArray(state.importPreviewSeasons) && state.importPreviewSeasons.length > 0) {
    payload.seasons = state.importPreviewSeasons;
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal('import-modal');
      showToast(`✨ "${payload.title}" successfully imported and permanently added to catalog!`);
      loadMovies();
      loadSeries();
      loadDashboardData();

      // Instantly mark matching item in raw MovieBox feed as imported and refresh importer grid
      const targetSid = String(payload.subjectId || '').trim();
      const targetDPath = String(payload.detailPath || '').trim();
      const targetCleanTitle = (payload.title || '')
        .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
        .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
        .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
        .toLowerCase().trim();
      const targetIsHindi = !!payload.isHindi;

      if (Array.isArray(state.movieboxRawItems)) {
        state.movieboxRawItems.forEach(item => {
          const itemSid = String(item.subjectId || item.id || '').trim();
          const itemDPath = String(item.detailPath || '').trim();
          const itemClean = (item.title || '')
            .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
            .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
            .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
            .toLowerCase().trim();
          const itemIsHindi = !!(item.isHindi || (item.title || '').toLowerCase().includes('hindi'));

          if (
            (targetSid && itemSid === targetSid) ||
            (targetDPath && itemDPath === targetDPath) ||
            (itemClean && itemClean === targetCleanTitle && itemIsHindi === targetIsHindi)
          ) {
            item.alreadyImported = true;
          }
        });
      }
      if (typeof applyImporterFilters === 'function') {
        applyImporterFilters();
      }

      // Also instantly update Latest MovieBox Add items
      if (Array.isArray(state.latestMbItems)) {
        state.latestMbItems.forEach(item => {
          const itemSid = String(item.subjectId || item.id || '').trim();
          const itemDPath = String(item.detailPath || '').trim();
          const itemClean = (item.title || '')
            .replace(/\s*\[(hindi|bangla|english|orig)[^\]]*\]/gi, '')
            .replace(/\s*\((hindi|bangla|english|orig)[^)]*\)/gi, '')
            .replace(/\s*-\s*(hindi|bangla|english|orig)[^)]*$/gi, '')
            .toLowerCase().trim();
          const itemIsHindi = !!(item.isHindi || (item.title || '').toLowerCase().includes('hindi'));

          if (
            (targetSid && itemSid === targetSid) ||
            (targetDPath && itemDPath === targetDPath) ||
            (itemClean && itemClean === targetCleanTitle && itemIsHindi === targetIsHindi)
          ) {
            item.alreadyImported = true;
            item.updateType = 'already_synced';
            item.updateBadge = 'Synced';
            item.fobsId = data.item ? data.item.id : item.fobsId;
          }
        });
        if (typeof applyLatestFilters === 'function') {
          applyLatestFilters();
        }
      }
    } else {
      showToast(data.error || 'Failed to import', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Import &amp; Save Permanently to FOBS TV';
    }
  }
}

// ============================================================
// v3.3.5 APP CONTROL & REMOTE CONFIG
// ============================================================

async function loadAppSettings() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/app-settings`);
    const data = await res.json();
    const update = data.appUpdate || {};

    document.getElementById('cfg-version-name').value = update.latestVersion || update.latestVersionName || 'v3.3.5';
    document.getElementById('cfg-version-code').value = update.latestVersionCode || 29;
    document.getElementById('cfg-download-url').value = update.downloadUrl || 'https://fobstv.mediascopeit.tech/download/apk';
    document.getElementById('cfg-release-notes').value = Array.isArray(update.releaseNotes) ? update.releaseNotes.join('\n') : (update.releaseNotes || '');
    document.getElementById('cfg-force-update').checked = !!update.forceUpdate;
    document.getElementById('cfg-update-enabled').checked = update.enabled !== false;
  } catch (err) {
    console.error('Error loading app settings:', err);
  }
}

async function saveAppSettings(e) {
  e.preventDefault();
  const verName = document.getElementById('cfg-version-name').value.trim();
  const verCode = parseInt(document.getElementById('cfg-version-code').value.trim(), 10) || 29;
  const payload = {
    appUpdate: {
      latestVersion: verName,
      latestVersionName: verName.replace(/^v/i, ''),
      latestVersionCode: verCode,
      minVersionCode: verCode,
      downloadUrl: document.getElementById('cfg-download-url').value.trim(),
      releaseNotes: document.getElementById('cfg-release-notes').value.trim(),
      forceUpdate: document.getElementById('cfg-force-update').checked,
      enabled: document.getElementById('cfg-update-enabled').checked
    }
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/app-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      showToast('v3.3.5 App Remote Configuration saved successfully!');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function triggerRepairStreams() {
  showToast('Initiating playback stream auto-repair...', 'info');
  try {
    const res = await authFetch(`${API_BASE}/api/admin/repair-streams`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showToast('Playback streams repaired and renewed!');
    }
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function triggerRefreshCdn() {
  showToast('Renewing CDN tokens...', 'info');
  try {
    const res = await authFetch(`${API_BASE}/api/admin/refresh-cdn`);
    const data = await res.json();
    showToast(`CDN renewed: ${data.refreshedMovies || 0} movies, ${data.refreshedEpisodes || 0} episodes`);
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function triggerVpsDeploy() {
  if (!confirm('Deploy latest updates to VPS server? This will pull Git code, preserve all custom content, and reload services.')) return;
  showToast('Deploying to VPS...', 'info');

  try {
    const res = await authFetch(`${API_BASE}/api/admin/deploy-vps`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showToast('VPS Deploy completed successfully!');
    } else {
      showToast(data.error || 'Deploy failed', 'error');
    }
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ============================================================
// MODAL & TOAST HELPERS
// ============================================================

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast-message ${type}`;

  let icon = 'fa-check';
  if (type === 'error') icon = 'fa-triangle-exclamation';
  if (type === 'info') icon = 'fa-info-circle';

  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 250);
  }, 3500);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(isoStr) {
  if (!isoStr) return '--';
  try {
    return new Date(isoStr).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch (e) {
    return isoStr;
  }
}

function formatTimeAgo(isoStr) {
  if (!isoStr) return '--';
  try {
    const diff = Date.now() - new Date(isoStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  } catch (e) {
    return '--';
  }
}

function previewImage(elId, url) {
  const img = document.getElementById(elId);
  if (img && url) img.src = url;
}

// ============================================================
// LATEST MOVIEBOX ADDITIONS FEATURE
// ============================================================
state.latestMbItems = [];
state.latestSelectedAudio = 'all';

async function loadAutoImportStatus() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/auto-import/status`);
    const data = await res.json();
    if (!data || !data.success) return;
    const badge = document.getElementById('autoImportBadge');
    const txt = document.getElementById('autoImportStatusText');
    const logsEl = document.getElementById('autoImportLogsList');
    const navCountBadge = document.getElementById('badge-auto-import-count');
    if (navCountBadge && typeof data.totalAutoImported === 'number') {
      navCountBadge.textContent = String(data.totalAutoImported);
    }
    if (badge) {
      badge.textContent = data.isRunning ? 'SYNCING...' : (data.enabled ? 'ACTIVE (20m)' : 'PAUSED');
      badge.style.background = data.enabled ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)';
      badge.style.color = data.enabled ? '#34d399' : '#f87171';
    }
    if (txt) {
      const formatAiTime = (iso) => {
        if (!iso) return 'Never yet';
        const d = new Date(iso);
        const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
        const rel = diffMin < 1 ? 'Just now' : (diffMin < 60 ? `${diffMin}m ago` : `${Math.floor(diffMin / 60)}h ${diffMin % 60}m ago`);
        return `${d.toLocaleString()} (${rel})`;
      };
      const lastStr = formatAiTime(data.lastRunAt);
      const nextStr = data.nextRunAt ? ` • Next: ${new Date(data.nextRunAt).toLocaleTimeString()}` : '';
      const sum = data.lastSummary ? ` | +${data.lastSummary.importedCount || 0} New, ${data.lastSummary.updatedSeriesCount || 0} Ep Updated` : '';
      txt.textContent = `Every 20 mins • Last check: ${lastStr}${nextStr}${sum}`;
    }
    if (logsEl && Array.isArray(data.logs) && data.logs.length > 0) {
      const importedLogs = data.logs.filter(l => l.action === 'imported').slice(0, 6);
      const syncLogs = data.logs.filter(l => l.action !== 'imported').slice(0, 6);
      const shownLogs = [...importedLogs, ...syncLogs].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0)).slice(0, 10);
      logsEl.style.display = 'block';
      logsEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <span style="color:#94a3b8; font-size:11px;">Recent Sync Logs (Total Imported: ${data.totalAutoImported || 0})</span>
          <a href="#auto-import" onclick="if(typeof switchTab==='function')switchTab('auto-import');return false;" style="color:#00f2fe; font-size:11px; text-decoration:underline;">View Full History →</a>
        </div>
        ${shownLogs.map(l => {
          const tStr = l.at ? new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
          const actLabel = l.action === 'imported' ? 'New' : (l.action === 'updated_episodes' ? 'Ep Update' : (l.action === 'sync_error' ? 'Error' : '20m Check'));
          const actColor = l.action === 'imported' ? '#34d399' : (l.action === 'sync_error' ? '#f87171' : (l.action === 'updated_episodes' ? '#fbbf24' : '#94a3b8'));
          return `<div style="padding:3px 0; border-top:1px solid rgba(255,255,255,0.06);"><span style="color:#64748b;">[${tStr}]</span> <b>${l.title}</b> — <span style="color:#38bdf8">${l.section || l.category || ''}</span> <span style="color:${actColor};">(${actLabel})</span></div>`;
        }).join('')}
      `;
    } else if (logsEl && data.totalAutoImported > 0) {
      logsEl.style.display = 'block';
      logsEl.innerHTML = `<div style="padding:3px 0; color:#94a3b8;">Total Auto-Imported: <b>${data.totalAutoImported}</b> — <a href="#auto-import" onclick="if(typeof switchTab==='function')switchTab('auto-import');return false;" style="color:#00f2fe; text-decoration:underline;">Open Auto Import Tab →</a></div>`;
    }
  } catch (_) {}
}

async function toggleAutoImportEnabled(explicitState) {
  try {
    let nextEnabled = explicitState;
    if (typeof nextEnabled !== 'boolean') {
      const curRes = await authFetch(`${API_BASE}/api/admin/auto-import/status`);
      const cur = await curRes.json();
      nextEnabled = !(cur && cur.enabled);
    }
    const res = await authFetch(`${API_BASE}/api/admin/auto-import/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: nextEnabled })
    });
    const d = await res.json();
    if (d && d.success) {
      showToast(nextEnabled ? '✅ 20-Min Auto-Import Enabled' : '⏸️ 20-Min Auto-Import Paused');
      loadAutoImportStatus();
      loadAutoImportTab();
    }
  } catch (e) {
    showToast('Failed to toggle auto-import', 'error');
  }
}

async function runAutoImportNow(fromTab = false) {
  const btn = document.getElementById(fromTab ? 'btnRunAutoImportTabNow' : 'btnRunAutoImportNow');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Running...'; }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/auto-import/run`, { method: 'POST' });
    const d = await res.json();
    if (d && d.success) {
      const r = d.result || {};
      showToast(`✅ Auto-Import Done: ${r.importedCount || 0} added, ${r.updatedSeriesCount || 0} series updated`);
      loadAutoImportStatus();
      loadAutoImportTab();
    }
  } catch (e) {
    showToast('Auto-Import failed', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-play"></i> Auto-Import Now'; }
  }
}

state.autoImportedItems = [];
state.autoImportLogs = [];
state.autoImportLogFilter = 'all';

function setAutoImportLogFilter(filter) {
  state.autoImportLogFilter = filter || 'all';
  document.querySelectorAll('#autoImportLogFilterBtns button').forEach(btn => {
    const active = btn.getAttribute('data-log-filter') === state.autoImportLogFilter;
    btn.style.borderColor = active ? '#00f2fe' : '';
    btn.style.color = active ? '#00f2fe' : '';
  });
  renderAutoImportFullLogs();
}
window.setAutoImportLogFilter = setAutoImportLogFilter;

function renderAutoImportFullLogs() {
  const tbody = document.getElementById('autoImportFullLogsBody');
  if (!tbody) return;
  const f = state.autoImportLogFilter || 'all';
  const logs = (state.autoImportLogs || []).filter(l => f === 'all' || l.action === f);
  if (logs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:24px; color:#94a3b8;">No matching auto-import logs yet.</td></tr>';
    return;
  }
  tbody.innerHTML = logs.map(l => {
    const dt = l.at ? new Date(l.at).toLocaleString() : '—';
    const actBadge = l.action === 'imported'
      ? '<span style="padding:2px 8px; border-radius:99px; background:rgba(16,185,129,0.2); color:#34d399; font-size:11px;">New Import</span>'
      : (l.action === 'updated_episodes'
        ? '<span style="padding:2px 8px; border-radius:99px; background:rgba(251,191,36,0.2); color:#fbbf24; font-size:11px;">Ep Update</span>'
        : (l.action === 'sync_error'
          ? '<span style="padding:2px 8px; border-radius:99px; background:rgba(239,68,68,0.2); color:#f87171; font-size:11px;">Error</span>'
          : '<span style="padding:2px 8px; border-radius:99px; background:rgba(56,189,248,0.18); color:#38bdf8; font-size:11px;">20m Check</span>'));
    return `
      <tr>
        <td style="font-size:11.5px; color:#94a3b8; white-space:nowrap;">${dt}</td>
        <td>${actBadge}</td>
        <td style="font-weight:600; color:#fff;">${l.title || '—'}</td>
        <td style="font-size:12px; color:#cbd5e1;">${l.category || '—'}</td>
        <td style="font-size:12px; color:#38bdf8;">${l.section || '—'}</td>
      </tr>
    `;
  }).join('');
}
window.renderAutoImportFullLogs = renderAutoImportFullLogs;

async function loadAutoImportTab() {
  try {
    const [statusRes, itemsRes] = await Promise.all([
      authFetch(`${API_BASE}/api/admin/auto-import/status`),
      authFetch(`${API_BASE}/api/admin/auto-import/items`)
    ]);
    const st = await statusRes.json();
    const itData = await itemsRes.json();
    const items = (itData && itData.success && Array.isArray(itData.items)) ? itData.items : [];
    state.autoImportedItems = items;
    state.autoImportLogs = Array.isArray(st && st.logs) ? st.logs : [];

    const badge = document.getElementById('badge-auto-import-count');
    if (badge) badge.textContent = String(items.length);

    const toggle = document.getElementById('autoImportMainToggle');
    const toggleLbl = document.getElementById('autoImportToggleLabel');
    if (toggle) toggle.checked = Boolean(st && st.enabled);
    if (toggleLbl) {
      toggleLbl.textContent = st && st.enabled ? 'ON (Every 20m)' : 'OFF (Paused)';
      toggleLbl.style.color = st && st.enabled ? '#34d399' : '#f87171';
    }

    const totalEl = document.getElementById('aiStatTotal');
    const statusEl = document.getElementById('aiStatStatus');
    const lastRunEl = document.getElementById('aiStatLastRun');
    const sumEl = document.getElementById('aiStatSummary');
    if (totalEl) totalEl.textContent = String(items.length);
    if (statusEl) {
      statusEl.textContent = st.isRunning ? 'SYNCING...' : (st.enabled ? 'ACTIVE (20m)' : 'PAUSED');
      statusEl.style.color = st.enabled ? '#34d399' : '#f87171';
    }
    if (lastRunEl) {
      if (st.lastRunAt) {
        const d = new Date(st.lastRunAt);
        const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
        const rel = diffMin < 1 ? 'Just now' : (diffMin < 60 ? `${diffMin}m ago` : `${Math.floor(diffMin / 60)}h ${diffMin % 60}m ago`);
        const nextStr = st.nextRunAt ? `<div style="font-size:11px; color:#94a3b8; margin-top:2px;">Next: ${new Date(st.nextRunAt).toLocaleTimeString()}</div>` : '';
        lastRunEl.innerHTML = `${d.toLocaleString()} <span style="color:#34d399;">(${rel})</span>${nextStr}`;
      } else {
        lastRunEl.textContent = 'Waiting first run';
      }
    }
    if (sumEl && st.lastSummary) {
      const dur = st.lastSummary.durationMs ? ` (${Math.round(st.lastSummary.durationMs / 1000)}s)` : '';
      sumEl.textContent = `+${st.lastSummary.importedCount || 0} New • ${st.lastSummary.updatedSeriesCount || 0} Ep Updated • ${st.lastSummary.skippedDuplicate || 0} Dup${dur}`;
    }

    renderAutoImportItemsTable();
    renderAutoImportFullLogs();
  } catch (e) {
    console.error('loadAutoImportTab error:', e);
  }
}

function renderAutoImportItemsTable() {
  const tbody = document.getElementById('autoImportItemsBody');
  if (!tbody) return;
  const q = (document.getElementById('autoImportSearchInput')?.value || '').trim().toLowerCase();
  const list = (state.autoImportedItems || []).filter(it => {
    if (!q) return true;
    return `${it.title} ${it.category} ${it.section} ${it.type}`.toLowerCase().includes(q);
  });

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px; color:#94a3b8;">No auto-imported items yet. Click "Auto-Import Now" or wait for the 20-minute cycle.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(it => {
    const dt = it.addedAt ? new Date(it.addedAt).toLocaleString() : '—';
    const typeBadge = it.type === 'series'
      ? `<span style="padding:2px 8px; border-radius:99px; background:rgba(236,72,153,0.18); color:#f472b6; font-size:11px;">Series (${it.seasonsCount}S/${it.episodesCount}E)</span>`
      : `<span style="padding:2px 8px; border-radius:99px; background:rgba(56,189,248,0.18); color:#38bdf8; font-size:11px;">Movie</span>`;
    return `
      <tr>
        <td><img src="${it.poster || ''}" alt="" style="width:40px; height:56px; object-fit:cover; border-radius:6px; background:#0f172a;" /></td>
        <td style="font-weight:600; color:#fff;">${it.title}</td>
        <td>${typeBadge}</td>
        <td>${it.category || '—'}</td>
        <td><span style="padding:2px 8px; border-radius:99px; background:rgba(16,185,129,0.18); color:#34d399; font-size:11px;">${it.section || 'Latest'}</span></td>
        <td style="font-size:12px; color:#cbd5e1;">${it.qualities || 'HD'}</td>
        <td style="font-size:11.5px; color:#94a3b8;">${dt}</td>
        <td style="text-align:right; white-space:nowrap;">
          <button class="btn-secondary" onclick="editAutoImportedItem('${it.id}','${it.type}')" title="Edit" style="padding:5px 9px; font-size:11.5px;"><i class="fa-solid fa-pen"></i></button>
          <button class="btn-secondary" onclick="addAutoImportedToTrending('${it.id}','${it.type}')" title="Add to Trending" style="padding:5px 9px; font-size:11.5px; color:#fb923c;"><i class="fa-solid fa-fire"></i></button>
          <button class="btn-secondary" onclick="deleteAutoImportedItem('${it.id}','${it.type}')" title="Delete" style="padding:5px 9px; font-size:11.5px; color:#f87171;"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>
    `;
  }).join('');
}

function editAutoImportedItem(id, type) {
  if (type === 'series' && typeof openEditSeriesModal === 'function') {
    openEditSeriesModal(id);
  } else if (typeof openEditMovieModal === 'function') {
    openEditMovieModal(id);
  }
}

async function addAutoImportedToTrending(id, type) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/auto-import/trending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, type })
    });
    const d = await res.json();
    if (d && d.success) showToast('🔥 Added to Top Trending!');
  } catch (_) {
    showToast('Failed to add to trending', 'error');
  }
}

async function deleteAutoImportedItem(id, type) {
  if (!confirm('এই কনটেন্টটি ডিলিট করতে চান?')) return;
  try {
    const ep = type === 'series' ? 'series' : 'movie';
    const res = await authFetch(`${API_BASE}/api/admin/${ep}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const d = await res.json();
    if (d && d.success) {
      showToast('🗑️ Deleted successfully');
      loadAutoImportTab();
    } else {
      showToast(d.error || 'Delete failed', 'error');
    }
  } catch (_) {
    showToast('Delete failed', 'error');
  }
}

window.loadAutoImportTab = loadAutoImportTab;
window.renderAutoImportItemsTable = renderAutoImportItemsTable;
window.editAutoImportedItem = editAutoImportedItem;
window.addAutoImportedToTrending = addAutoImportedToTrending;
window.deleteAutoImportedItem = deleteAutoImportedItem;

state.syncLogsData = { autoLogs: [], manualLogs: [], activeSubTab: 'auto' };

async function loadSubSyncLogsTab() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/activity/sync-logs`);
    const data = await res.json();
    if (!data || !data.success) return;
    state.syncLogsData.autoLogs = Array.isArray(data.autoLogs) ? data.autoLogs : [];
    state.syncLogsData.manualLogs = Array.isArray(data.manualLogs) ? data.manualLogs : [];
    const autoEl = document.getElementById('syncCountAuto');
    const manEl = document.getElementById('syncCountManual');
    const badgeEl = document.getElementById('badge-sync-logs-count');
    if (autoEl) autoEl.textContent = String(state.syncLogsData.autoLogs.length);
    if (manEl) manEl.textContent = String(state.syncLogsData.manualLogs.length);
    if (badgeEl) badgeEl.textContent = String(state.syncLogsData.autoLogs.length + state.syncLogsData.manualLogs.length);
    renderSubSyncLogsTable();
  } catch (e) {
    console.error('loadSubSyncLogsTab error:', e);
  }
}

function switchSubSyncSubTab(type, btn) {
  state.syncLogsData.activeSubTab = type === 'manual' ? 'manual' : 'auto';
  document.querySelectorAll('#btnSyncTabAuto, #btnSyncTabManual').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderSubSyncLogsTable();
}

function renderSubSyncLogsTable() {
  const tbody = document.getElementById('subSyncLogsBody');
  if (!tbody) return;
  const list = state.syncLogsData.activeSubTab === 'manual' ? state.syncLogsData.manualLogs : state.syncLogsData.autoLogs;
  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:30px; color:#94a3b8;">No sync logs recorded yet.</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(l => {
    const off = Number(l.offsetSeconds || 0);
    const offStr = `${off >= 0 ? '+' : ''}${off.toFixed(2)}s`;
    const epStr = l.season > 0 ? `S${l.season} E${l.episode}` : 'Movie';
    const dt = l.at ? new Date(l.at).toLocaleString() : '—';
    const userDisplay = l.userEmail ? `${l.userName} <span style="color:#94a3b8; font-size:11px;">(${l.userEmail})</span>` : (l.userName || 'Guest');
    return `
      <tr>
        <td style="color:#fff; font-weight:600;">${userDisplay}</td>
        <td style="color:#e2e8f0;">${l.title || '—'}</td>
        <td><span style="padding:2px 8px; border-radius:99px; background:rgba(56,189,248,0.16); color:#38bdf8; font-size:11px;">${epStr}</span></td>
        <td><strong style="color:#00f2fe;">${offStr}</strong></td>
        <td style="font-size:11.5px; color:#94a3b8;">${dt}</td>
      </tr>
    `;
  }).join('');
}

window.loadSubSyncLogsTab = loadSubSyncLogsTab;
window.switchSubSyncSubTab = switchSubSyncSubTab;

let _latestMbAutoRefreshTimer = null;

async function loadLatestMovieBoxAdd(force = false, silent = false) {
  const grid = document.getElementById('latest-mb-grid');
  if (!grid) return;

  // Keep the MovieBox Latest Feed auto-updating every 3 minutes while this tab is open
  if (!_latestMbAutoRefreshTimer) {
    _latestMbAutoRefreshTimer = setInterval(() => {
      if (state.activeTab === 'latest-mb' && !document.hidden) {
        loadLatestMovieBoxAdd(false, true);
      }
    }, 3 * 60 * 1000);
  }

  if (!silent) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 60px 20px;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: #00f2fe; margin-bottom: 12px;"></i>
        <div style="font-size: 15px; font-weight: 600; color: #fff;">Scanning MovieBox for latest additions, episodes &amp; dubbing...</div>
        <div style="font-size: 12.5px; color: #94a3b8; margin-top: 4px;">Categorizing into Original, Hindi &amp; Bangla with Industry breakdown</div>
      </div>
    `;
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/latest-additions${force ? '?refresh=true' : ''}`);
    const data = await res.json();

    if (!data || !data.success) {
      if (!silent) {
        grid.innerHTML = `
          <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444;">
            <i class="fa-solid fa-circle-exclamation" style="font-size: 28px; margin-bottom: 8px;"></i>
            <div>Failed to load latest additions from MovieBox.</div>
          </div>
        `;
      }
      return;
    }

    state.latestMbItems = data.items || [];

    // Update counter badges
    const cntAll = document.getElementById('latest-count-all');
    const cntOrig = document.getElementById('latest-count-original');
    const cntHindi = document.getElementById('latest-count-hindi');
    const cntBangla = document.getElementById('latest-count-bangla');

    if (cntAll) cntAll.innerText = data.counts?.all || state.latestMbItems.length;
    if (cntOrig) cntOrig.innerText = data.counts?.original || 0;
    if (cntHindi) cntHindi.innerText = data.counts?.hindi || 0;
    if (cntBangla) cntBangla.innerText = data.counts?.bangla || 0;

    applyLatestFilters();
  } catch (err) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444;">
        <i class="fa-solid fa-triangle-exclamation" style="font-size: 28px; margin-bottom: 8px;"></i>
        <div>Network error connecting to MovieBox feed: ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

function selectLatestAudio(audio, btn) {
  state.latestSelectedAudio = audio;
  document.querySelectorAll('.latest-audio-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  applyLatestFilters();
}

function handleLatestDateFilterChange() {
  const sel = document.getElementById('latest-filter-date');
  const customCol = document.getElementById('latest-custom-date-col');
  if (customCol) {
    customCol.style.display = (sel && sel.value === 'custom') ? 'block' : 'none';
  }
  applyLatestFilters();
}

function applyLatestFilters(resetLimit = true) {
  const grid = document.getElementById('latest-mb-grid');
  if (!grid) return;

  if (resetLimit) {
    state.latestRenderLimit = 36;
  }

  const audio = state.latestSelectedAudio || 'all';
  const industry = document.getElementById('latest-filter-industry')?.value || 'all';
  const type = document.getElementById('latest-filter-type')?.value || 'all';
  const updateType = document.getElementById('latest-filter-update')?.value || 'all';
  const search = (document.getElementById('latest-filter-search')?.value || '').trim().toLowerCase();
  const dateFilter = document.getElementById('latest-filter-date')?.value || 'all';
  const customDate = document.getElementById('latest-filter-custom-date')?.value || '';

  let items = state.latestMbItems || [];

  // 1. Audio Filter
  if (audio !== 'all') {
    items = items.filter(i => i.audioCategory === audio);
  }

  // 2. Country / Industry Zone Filter
  if (industry !== 'all') {
    const indFilter = industry.toLowerCase().trim();
    items = items.filter(i => {
      const itemInd = (i.industry || '').toLowerCase().trim();
      const itemCountry = (i.countryName || '').toLowerCase().trim();
      if (indFilter === 'south') {
        return itemInd.includes('south') || itemInd.includes('tollywood');
      }
      if (indFilter === 'bollywood') {
        return itemInd.includes('bollywood') || (itemCountry.includes('india') && !itemInd.includes('south'));
      }
      if (indFilter === 'bengali') {
        return itemInd.includes('bengali') || itemInd.includes('bangla') || itemCountry.includes('bangladesh');
      }
      if (indFilter === 'korean') {
        return itemInd.includes('korean') || itemCountry.includes('korea');
      }
      if (indFilter === 'japanese') {
        return (itemInd.includes('japanese') || itemCountry.includes('japan')) && !itemInd.includes('anime');
      }
      if (indFilter === 'turkish') {
        return itemInd.includes('turkish') || itemCountry.includes('turkey');
      }
      if (indFilter === 'chinese') {
        return itemInd.includes('chinese') || itemCountry.includes('china') || itemCountry.includes('taiwan');
      }
      if (indFilter === 'thai') {
        return itemInd.includes('thai') || itemCountry.includes('thailand') || itemCountry.includes('thai');
      }
      if (indFilter === 'hongkong' || indFilter === 'hong-kong') {
        return itemInd.includes('hong kong') || itemInd.includes('hongkong') || itemCountry.includes('hong kong');
      }
      if (indFilter === 'anime') {
        return itemInd.includes('anime') || itemCountry.includes('japan');
      }
      if (indFilter === 'hollywood') {
        return itemInd.includes('hollywood') || /united states|united kingdom|canada|australia|spain|france|germany|italy/i.test(itemCountry);
      }
      return itemInd.includes(indFilter) || itemCountry.includes(indFilter);
    });
  }

  // 3. Content Type Filter
  if (type !== 'all') {
    items = items.filter(i => i.type === type);
  }

  // 4. Update Type Filter
  if (updateType === 'new_episodes') {
    items = items.filter(i => i.hasNewEpisodes || i.updateType === 'new_episode');
  } else if (updateType === 'new_dub') {
    items = items.filter(i => i.updateType === 'new_dubbing');
  } else if (updateType === 'unimported') {
    items = items.filter(i => !i.alreadyImported);
  } else if (updateType === 'coming_soon') {
    items = items.filter(i => i.isComingSoon || i.updateType === 'upcoming');
  } else if (updateType === 'playable') {
    items = items.filter(i => !i.isComingSoon && i.updateType !== 'upcoming');
  }

  // 5. Date Filter (Immune to client-server timezone difference)
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const yesterdayStr = new Date(now.getTime() - 86400000).toISOString().split('T')[0];
  const threeDaysAgoStr = new Date(now.getTime() - (3 * 86400000)).toISOString().split('T')[0];
  const sevenDaysAgoStr = new Date(now.getTime() - (7 * 86400000)).toISOString().split('T')[0];
  const thirtyDaysAgoStr = new Date(now.getTime() - (30 * 86400000)).toISOString().split('T')[0];
  const currentYearMonth = todayStr.substring(0, 7);

  if (dateFilter === 'today') {
    items = items.filter(i => i.uploadDate >= todayStr || (i.updateBadge || '').toLowerCase().includes('today'));
  } else if (dateFilter === 'yesterday') {
    items = items.filter(i => i.uploadDate === yesterdayStr || (i.updateBadge || '').toLowerCase().includes('yesterday'));
  } else if (dateFilter === 'last3days') {
    items = items.filter(i => i.uploadDate >= threeDaysAgoStr);
  } else if (dateFilter === 'last7days') {
    items = items.filter(i => i.uploadDate >= sevenDaysAgoStr);
  } else if (dateFilter === 'last30days' || dateFilter === '30days') {
    items = items.filter(i => i.uploadDate >= thirtyDaysAgoStr);
  } else if (dateFilter === 'thismonth') {
    items = items.filter(i => (i.uploadDate || '').startsWith(currentYearMonth));
  } else if (dateFilter === 'custom' && customDate) {
    items = items.filter(i => i.uploadDate === customDate);
  }

  // 6. Title Search
  if (search) {
    items = items.filter(i => (i.title || '').toLowerCase().includes(search) ||
                              (i.industry || '').toLowerCase().includes(search) ||
                              (i.section || '').toLowerCase().includes(search));
  }

  const shownCount = document.getElementById('latest-count-shown');
  const totalCount = document.getElementById('latest-count-total');
  if (shownCount) shownCount.innerText = items.length;
  if (totalCount) totalCount.innerText = state.latestMbItems.length;

  if (items.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 60px 20px; color: #94a3b8;">
        <i class="fa-solid fa-box-open" style="font-size: 32px; margin-bottom: 10px; opacity: 0.6;"></i>
        <div style="font-size: 15px; font-weight: 600; color: #cbd5e1;">No matching additions found.</div>
        <div style="font-size: 13px; margin-top: 4px;">Try changing the date, audio tab, or resetting your filters.</div>
      </div>
    `;
    return;
  }

  const limit = state.latestRenderLimit || 36;
  const visibleItems = items.slice(0, limit);

  const cardsHtml = visibleItems.map(it => {
    let badgeClass = 'new-title';
    if (it.isComingSoon || it.updateType === 'upcoming') badgeClass = 'coming-soon';
    else if (it.updateType === 'new_episode') badgeClass = 'new-ep';
    else if (it.updateType === 'new_dubbing') badgeClass = 'new-dub';
    else if (it.alreadyImported) badgeClass = 'synced';

    const audioPillColor = it.audioCategory === 'bangla' ? '#10b981' : (it.audioCategory === 'hindi' ? '#f59e0b' : (it.audioCategory === 'english' ? '#a855f7' : '#38bdf8'));

    let actionBtnHtml = '';
    if (it.isComingSoon || it.updateType === 'upcoming') {
      actionBtnHtml = `
        <button type="button" class="btn-secondary importer-card-btn" style="background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.35);" onclick="event.stopPropagation(); openLatestImportModalById('${escapeHtml(it.id)}')">
          <i class="fa-solid fa-hourglass-half"></i> Coming Soon
        </button>
      `;
    } else if (it.hasNewEpisodes && it.fobsId) {
      actionBtnHtml = `
        <button type="button" class="btn-primary glow importer-card-btn" style="background: linear-gradient(135deg, #f59e0b, #d97706); border:none;" onclick="event.stopPropagation(); triggerLatestEpisodeSync('${escapeHtml(it.fobsId)}', '${escapeHtml(it.title)}')">
          <i class="fa-solid fa-arrows-rotate"></i> Sync New Episodes
        </button>
      `;
    } else if (it.alreadyImported) {
      actionBtnHtml = `
        <button type="button" class="btn-secondary importer-card-btn" onclick="event.stopPropagation(); openExistingItemInStudio('${escapeHtml(it.fobsId || '')}', '${escapeHtml(it.type || 'movie')}')">
          <i class="fa-solid fa-check"></i> Already Synced
        </button>
      `;
    } else {
      actionBtnHtml = `
        <button type="button" class="btn-primary glow importer-card-btn" onclick="event.stopPropagation(); openLatestImportModalById('${escapeHtml(it.id)}')">
          <i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import
        </button>
      `;
    }

    return `
      <div class="importer-card" onclick="openLatestCardClickById('${escapeHtml(it.id)}')" style="cursor: pointer; position: relative;">
        <div class="importer-card-poster-wrap">
          <img src="${getOptimizedImageUrl(it.poster)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(it.title)}">
          <span class="latest-badge-tag ${badgeClass}">
            ${it.updateType === 'new_episode' ? '<i class=\"fa-solid fa-clock-rotate-left\"></i> ' : ''}${escapeHtml(it.updateBadge)}
          </span>
          <span class="latest-audio-pill-tag" style="color:${audioPillColor};">
            ${escapeHtml(it.audioTag)}
          </span>
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
          <div class="importer-card-sub" style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px;">
            <span><i class="fa-solid fa-earth-americas" style="color:#00f2fe; margin-right:3px;"></i>${escapeHtml(it.countryName || it.industry)}</span>
            <span><i class="fa-solid fa-film" style="margin-right:3px;"></i>${escapeHtml(it.industry)}</span>
            <span><i class="fa-solid fa-calendar" style="margin-right:3px;"></i>${escapeHtml(it.year)}</span>
          </div>
          ${it.type === 'series' ? `
            <div class="latest-ep-status-row">
              <span style="color:#94a3b8;">FOBS TV: <strong>${it.fobsEpisodesCount || 0} Eps</strong></span>
              <span style="color:${it.hasNewEpisodes ? '#fbbf24' : '#34d399'};">
                ${it.hasNewEpisodes ? '<i class=\"fa-solid fa-bell\"></i> New Ep Live' : '<i class=\"fa-solid fa-circle-check\"></i> Up to date'}
              </span>
            </div>
          ` : ''}
          <div style="margin-top: 8px;">
            ${actionBtnHtml}
          </div>
        </div>
      </div>
    `;
  }).join('');

  let loadMoreHtml = '';
  if (items.length > visibleItems.length) {
    loadMoreHtml = `
      <div style="grid-column: 1/-1; text-align: center; padding: 24px 0 10px;">
        <button type="button" class="btn-primary glow" onclick="loadMoreLatestItems()" style="padding: 12px 28px; font-size: 14px; font-weight: 700; border-radius: 9999px; background: linear-gradient(135deg, #00f2fe, #4facfe); border: none; cursor: pointer;">
          <i class="fa-solid fa-angles-down" style="margin-right: 6px;"></i> Load More Additions (${visibleItems.length} of ${items.length})
        </button>
      </div>
    `;
  }

  grid.innerHTML = cardsHtml + loadMoreHtml;
}

window.loadMoreLatestItems = function() {
  state.latestRenderLimit = (state.latestRenderLimit || 36) + 36;
  applyLatestFilters(false);
};

function openLatestCardClickById(id) {
  const it = (state.latestMbItems || []).find(x => String(x.id) === String(id));
  if (!it) return;
  if (it.hasNewEpisodes && it.fobsId) {
    triggerLatestEpisodeSync(it.fobsId, it.title);
  } else if (!it.alreadyImported) {
    openLatestImportModalById(id);
  } else if (it.fobsId) {
    openExistingItemInStudio(it.fobsId, it.type);
  }
}

function openLatestImportModalById(id) {
  const it = (state.latestMbItems || []).find(x => String(x.id) === String(id));
  if (!it) return;
  state.lastMovieBoxItems = state.latestMbItems;
  openImportModal(it);
}

async function triggerLatestEpisodeSync(seriesId, title) {
  showToast(`Checking newly released episodes for "${title}"...`, 'info', 2500);
  try {
    const res = await authFetch(`${API_BASE}/api/admin/series/${seriesId}/check-updates`);
    const data = await res.json();
    if (!data || !data.success) {
      showToast(data?.error || 'Failed to check updates', 'error');
      return;
    }

    if (data.newEpisodesCount === 0) {
      showToast(`All ${data.mbReleasedTotal || data.currentEpisodesTotal} episodes are already up-to-date in FOBS TV!`, 'success');
      return;
    }

    const syncRes = await authFetch(`${API_BASE}/api/admin/series/${seriesId}/sync-new-episodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodes: data.newEpisodes })
    });
    const syncData = await syncRes.json();

    if (syncData && syncData.success) {
      showToast(`🎉 ${data.newEpisodesCount} new episode(s) synced permanently to "${title}"!`, 'success', 4000);
      loadLatestMovieBoxAdd(true);
      loadSeries();
    } else {
      showToast(syncData?.error || 'Failed to sync new episodes', 'error');
    }
  } catch (err) {
    showToast(`Episode sync error: ${err.message}`, 'error');
  }
}

function openExistingItemInStudio(id, type) {
  if (type === 'series') {
    switchAdminTab('series');
    setTimeout(() => {
      openEpisodesStudio(id);
    }, 200);
  } else {
    switchAdminTab('movies');
  }
}

// ============================================================
// TOP 30 TRENDING CURATOR & MANUAL RANKING MANAGER
// ============================================================

state.curatedRankings = { movies: [], series: [], anime: [], home: [] };
state.activeCuratorCategory = 'movies';

async function loadTrendingCurator() {
  const tbody = document.getElementById('curator-tbody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 30px;"><i class="fa-solid fa-spinner fa-spin" style="color: #f97316;"></i> Loading Top 30 Rankings...</td></tr>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/trending-curator`);
    const data = await res.json();
    if (data.success && data.data) {
      state.curatedRankings = {
        movies: Array.isArray(data.data.movies) ? data.data.movies : [],
        series: Array.isArray(data.data.series) ? data.data.series : [],
        anime: Array.isArray(data.data.anime) ? data.data.anime : [],
        home: Array.isArray(data.data.home) ? data.data.home : []
      };
    }
  } catch (err) {
    console.warn('Failed to load curated rankings, using local state:', err);
  }

  // Ensure full catalog is loaded so we can look up titles by ID
  if (!state.movies || state.movies.length === 0) await loadMovies();
  if (!state.series || state.series.length === 0) await loadSeries();

  updateCuratorCounts();
  renderCuratorList();
}

function updateCuratorCounts() {
  ['movies', 'series', 'anime', 'home'].forEach(cat => {
    const el = document.getElementById(`curator-count-${cat}`);
    if (el) el.textContent = (state.curatedRankings[cat] || []).length;
  });
}

function switchCuratorCategory(cat) {
  state.activeCuratorCategory = cat;
  document.querySelectorAll('.curator-tab').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-curator-cat') === cat);
  });
  renderCuratorList();
}

function findCuratorItem(id) {
  const sId = String(id).trim();
  const all = [...(state.movies || []), ...(state.series || [])];
  return all.find(it => String(it.id) === sId || String(it.subjectId) === sId);
}

function renderCuratorList() {
  const tbody = document.getElementById('curator-tbody');
  if (!tbody) return;

  const cat = state.activeCuratorCategory || 'movies';
  const list = state.curatedRankings[cat] || [];
  updateCuratorCounts();

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center" style="padding: 40px; color: #94a3b8;">
          <i class="fa-solid fa-fire" style="font-size: 28px; color: #f97316; margin-bottom: 8px;"></i>
          <p>No curated items yet for <strong>${cat.toUpperCase()}</strong>.</p>
          <p style="font-size: 12px; color: #64748b;">Use the search bar above to add items, or click "Auto-Fill from Views".</p>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.slice(0, 30).map((id, index) => {
    const item = findCuratorItem(id);
    const rank = index + 1;
    const title = item ? item.title : `Item ${id}`;
    const year = item ? (item.year || '2026') : '2026';
    const rating = item ? (item.rating || '8.5') : '8.5';
    const poster = item ? item.poster : '/assets/fobs_logo.png';
    const type = item ? (item.type || (item.episodes ? 'series' : 'movie')) : 'media';
    const category = item ? (item.category || item.industry || 'Catalog') : 'Catalog';
    const audio = item ? (item.isHindi ? 'Hindi' : (item.dubLanguage || 'Original')) : 'Audio';

    const rankBadgeColor = rank === 1 ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                         : rank === 2 ? 'linear-gradient(135deg, #94a3b8 0%, #64748b 100%)'
                         : rank === 3 ? 'linear-gradient(135deg, #b45309 0%, #78350f 100%)'
                         : 'rgba(255, 255, 255, 0.08)';

    return `
      <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
        <td style="text-align: center;">
          <input type="number" min="1" max="${Math.min(30, list.length)}" value="${rank}"
            onchange="setCuratorRank(${index}, this.value)"
            title="Type serial number (1, 2, 3...) and press Enter"
            style="width: 48px; height: 34px; text-align: center; border-radius: 8px; font-weight: 800; font-size: 14px; background: ${rankBadgeColor}; color: #fff; border: 1px solid rgba(255,255,255,0.25); outline: none;">
        </td>
        <td>
          <img src="${getOptimizedImageUrl(poster)}" style="width: 44px; height: 60px; object-fit: cover; border-radius: 6px; border: 1px solid rgba(255,255,255,0.1);" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
        </td>
        <td>
          <div style="font-weight: 700; color: #f1f5f9; font-size: 13.5px;">${escapeHtml(title)}</div>
          <div style="font-size: 11px; color: #94a3b8; display: flex; gap: 8px; align-items: center; margin-top: 2px;">
            <span><i class="fa-solid fa-star" style="color: #fbbf24;"></i> ${rating}</span>
            <span>&bull;</span>
            <span>${year}</span>
            <span>&bull;</span>
            <span class="badge-tag" style="background: rgba(255,255,255,0.05); color: #cbd5e1; font-size: 10px; padding: 1px 6px;">${type.toUpperCase()}</span>
            <span>&bull;</span>
            <span style="color: #38bdf8;">${audio}</span>
          </div>
        </td>
        <td>
          <div style="font-size: 12px; color: #e2e8f0;">${escapeHtml(category)}</div>
          <div style="font-size: 10.5px; color: #64748b;">ID: ${escapeHtml(id)}</div>
        </td>
        <td style="text-align: center;">
          <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
            <button type="button" class="btn-action-icon" onclick="moveCuratorItem(${index}, -1)" title="Move Up (#${rank-1})" ${index === 0 ? 'disabled style="opacity: 0.3;"' : ''}>
              <i class="fa-solid fa-arrow-up"></i>
            </button>
            <button type="button" class="btn-action-icon" onclick="moveCuratorItem(${index}, 1)" title="Move Down (#${rank+1})" ${index === list.length - 1 ? 'disabled style="opacity: 0.3;"' : ''}>
              <i class="fa-solid fa-arrow-down"></i>
            </button>
            <button type="button" class="btn-action-icon delete" onclick="removeCuratorItem(${index})" title="Remove from Top 30" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4); margin-left: 4px;">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </td>
        <td style="text-align: right;">
          <button type="button" class="btn-action-icon delete" onclick="removeCuratorItem(${index})" title="Remove from Top 30" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4);">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function setCuratorRank(index, newRankVal) {
  const cat = state.activeCuratorCategory || 'movies';
  const list = state.curatedRankings[cat] || [];
  const targetIdx = Math.max(0, Math.min(list.length - 1, (parseInt(newRankVal, 10) || 1) - 1));
  if (index < 0 || index >= list.length || index === targetIdx) {
    renderCuratorList();
    return;
  }
  const [moved] = list.splice(index, 1);
  list.splice(targetIdx, 0, moved);
  renderCuratorList();
  showToast(`Moved to #${targetIdx + 1}! Click "Save Top 30 Rankings" to apply.`, 'info');
}
window.setCuratorRank = setCuratorRank;

function moveCuratorItem(index, dir) {
  const cat = state.activeCuratorCategory || 'movies';
  const list = state.curatedRankings[cat] || [];
  const targetIdx = index + dir;
  if (targetIdx < 0 || targetIdx >= list.length) return;

  const temp = list[index];
  list[index] = list[targetIdx];
  list[targetIdx] = temp;
  renderCuratorList();
}

function removeCuratorItem(index) {
  const cat = state.activeCuratorCategory || 'movies';
  const list = state.curatedRankings[cat] || [];
  if (index >= 0 && index < list.length) {
    list.splice(index, 1);
    renderCuratorList();
    showToast('Item removed from rankings. Remember to click Save!', 'info');
  }
}

function searchCuratorCandidates(query, showRecent = false) {
  const dropdown = document.getElementById('curator-search-dropdown');
  if (!dropdown) return;

  const q = (query || '').toLowerCase().trim();
  if (!showRecent && q.length < 1) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    return;
  }

  const all = [
    ...(state.movies || []).map(m => ({ ...m, _isSer: false })),
    ...(state.series || []).map(s => ({ ...s, _isSer: true }))
  ];
  const cat = state.activeCuratorCategory || 'movies';
  const currentList = new Set((state.curatedRankings[cat] || []).map(x => String(x)));

  const matches = all.filter(item => {
    const t = (item.title || '').toLowerCase();
    const ind = (item.industry || '').toLowerCase();
    const c = (item.category || '').toLowerCase();
    const itemId = String(item.id || '').toLowerCase();
    if (cat === 'movies' && item._isSer) return false;
    if (cat === 'series' && !item._isSer) return false;
    if (cat === 'anime' && !c.includes('anime') && !ind.includes('anime') && !t.includes('anime')) return false;
    if (!q) return true;
    return t.includes(q) || ind.includes(q) || c.includes(q) || itemId.includes(q);
  }).slice(0, 15);

  if (matches.length === 0) {
    dropdown.innerHTML = '<div style="padding: 10px; color: #64748b; font-size: 12px; text-align: center;">No catalog items matching "' + escapeHtml(q) + '"</div>';
    dropdown.style.display = 'block';
    return;
  }

  dropdown.innerHTML = matches.map(m => {
    const alreadyIn = currentList.has(m.id);
    return `
      <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-bottom: 1px solid rgba(255,255,255,0.05); gap: 10px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <img src="${getOptimizedImageUrl(m.poster)}" style="width: 32px; height: 44px; object-fit: cover; border-radius: 4px;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
          <div>
            <div style="font-size: 13px; font-weight: 700; color: #f8fafc;">${escapeHtml(m.title)}</div>
            <div style="font-size: 10.5px; color: #94a3b8;">${m.year || '2026'} &bull; ${escapeHtml(m.category || m.industry || 'Media')}</div>
          </div>
        </div>
        ${alreadyIn
          ? '<span style="font-size: 11px; color: #34d399;"><i class="fa-solid fa-check"></i> Already In Top 30</span>'
          : `<button type="button" class="btn-primary glow" style="font-size: 11px; padding: 4px 10px;" onclick="addCuratorItem('${m.id}')"><i class="fa-solid fa-plus"></i> Add (#${currentList.size + 1})</button>`
        }
      </div>
    `;
  }).join('');
  dropdown.style.display = 'block';
}

function addCuratorItem(id) {
  const cat = state.activeCuratorCategory || 'movies';
  if (!state.curatedRankings[cat]) state.curatedRankings[cat] = [];
  const list = state.curatedRankings[cat];

  if (list.length >= 30) {
    showToast('Top 30 is already full! Remove an item first.', 'warning');
    return;
  }

  if (list.includes(id)) {
    showToast('This item is already in the Top 30 list.', 'info');
    return;
  }

  list.push(id);
  const dropdown = document.getElementById('curator-search-dropdown');
  const input = document.getElementById('curator-search-input');
  if (dropdown) dropdown.style.display = 'none';
  if (input) input.value = '';

  renderCuratorList();
  showToast(`Item added as #${list.length}! Click "Save Top 30 Rankings" to apply.`, 'success');
}

async function saveCuratorRankings() {
  const btn = document.getElementById('btn-save-curator');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
  }

  // Purge any stale/broken placeholder IDs before saving
  ['movies', 'series', 'anime', 'home'].forEach(cat => {
    if (Array.isArray(state.curatedRankings[cat])) {
      state.curatedRankings[cat] = state.curatedRankings[cat].filter(id => !String(id).includes('1789038705722774000'));
    }
  });

  try {
    const res = await authFetch(`${API_BASE}/api/admin/trending-curator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rankings: state.curatedRankings })
    });
    const data = await res.json();
    if (data.success) {
      showToast('🎉 Top 30 Trending Rankings successfully saved & live!', 'success');
    } else {
      showToast(data.error || 'Failed to save rankings', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Top 30 Rankings';
    }
  }
}

function autoPopulateCuratorFromViews() {
  const cat = state.activeCuratorCategory || 'movies';
  if (!confirm(`Auto-fill Top 30 ${cat.toUpperCase()} based on highest views from your catalog? This will replace your current manual list.`)) return;

  const all = [...(state.movies || []), ...(state.series || [])];
  let pool = [];
  if (cat === 'movies') pool = (state.movies || []).slice();
  else if (cat === 'series') pool = (state.series || []).slice();
  else if (cat === 'anime') pool = all.filter(x => (x.category || '').toLowerCase().includes('anime') || (x.industry || '').toLowerCase() === 'anime');
  else pool = all.slice();

  pool.sort((a, b) => (b.views || 0) - (a.views || 0));
  state.curatedRankings[cat] = pool.slice(0, 30).map(x => x.id);
  renderCuratorList();
  showToast(`Top 30 ${cat.toUpperCase()} filled with highest viewed titles. Click "Save Top 30 Rankings" to apply.`, 'success');
}

// ============================================================
// ONGOING SERIES & MOVIES MANAGER
// ============================================================

async function syncOngoingFromAdmin() {
  const btn = document.getElementById('btn-sync-ongoing');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Syncing...';
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/ongoing/sync`, { method: 'POST' });
    const d = await res.json();
    if (d && d.success) {
      showToast(`✅ Ongoing Synced: +${d.addedOngoing || 0} added, ${d.updatedEpisodesSeries || 0} series episodes updated (Total: ${d.totalOngoing || 0})`);
      if (typeof loadOngoingData === 'function') loadOngoingData();
    } else {
      showToast(d.error || 'Sync failed', 'error');
    }
  } catch (e) {
    showToast('Ongoing sync failed', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-rotate"></i> Sync Ongoing';
    }
  }
}
window.syncOngoingFromAdmin = syncOngoingFromAdmin;

async function loadOngoingData() {
  const tbody = document.getElementById('ongoing-tbody');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 30px; color: #94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading Ongoing titles...</td></tr>';
  }

  // Ensure catalog is loaded
  if (!state.movies || state.movies.length === 0) await loadMovies();
  if (!state.series || state.series.length === 0) await loadSeries();

  try {
    const res = await authFetch(`${API_BASE}/api/admin/ongoing`);
    const data = await res.json();
    if (data.success && Array.isArray(data.ids || data.items)) {
      const rawList = data.items || data.ids;
      state.ongoingItems = rawList.map(entry => {
        if (!entry) return null;
        if (typeof entry === 'string') {
          const ref = findOngoingItem(entry);
          const right = ref ? (ref.isHindi ? 'Hindi' : (ref.dubLanguage || 'Original Audio')) : 'Original Audio';
          const btm = ref ? (ref.episodes ? `${ref.episodes.length} Episodes` : (ref.duration || 'Series')) : 'Series';
          return { id: entry.trim(), badgeLeft: 'Ongoing', badgeRight: right, badgeBottom: btm };
        }
        if (typeof entry === 'object' && entry.id) {
          const ref = findOngoingItem(entry.id);
          const right = entry.badgeRight || (ref ? (ref.isHindi ? 'Hindi' : (ref.dubLanguage || 'Original Audio')) : 'Original Audio');
          const btm = entry.badgeBottom || (ref ? (ref.episodes ? `${ref.episodes.length} Episodes` : (ref.duration || 'Series')) : 'Series');
          return {
            id: String(entry.id).trim(),
            badgeLeft: entry.badgeLeft || 'Ongoing',
            badgeRight: right,
            badgeBottom: btm
          };
        }
        return null;
      }).filter(Boolean);
    }
  } catch (err) {
    console.warn('Failed to load ongoing items from server:', err);
  }

  updateOngoingCountBadge();
  renderOngoingList();
}

function updateOngoingCountBadge() {
  const el = document.getElementById('badge-ongoing-count');
  if (el) {
    el.textContent = (state.ongoingItems || []).length;
  }
}

function findOngoingItem(id) {
  if (!id) return null;
  const sId = String(id).trim();
  const all = [...(state.movies || []), ...(state.series || [])];
  return all.find(it => String(it.id) === sId || String(it.subjectId) === sId);
}

function renderOngoingList() {
  const tbody = document.getElementById('ongoing-tbody');
  if (!tbody) return;

  const list = state.ongoingItems || [];
  updateOngoingCountBadge();

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center" style="padding: 40px; color: #94a3b8;">
          <i class="fa-solid fa-clock-rotate-left" style="font-size: 28px; color: #00f2fe; margin-bottom: 8px;"></i>
          <p style="font-weight: 600; color: #f1f5f9; font-size: 14px;">No ongoing titles configured yet.</p>
          <p style="font-size: 12px; color: #64748b; margin-top: 4px;">Click the <strong>"+ Add Ongoing"</strong> button above to select uploaded series or movies.</p>
          <button type="button" class="btn-primary" onclick="openAddOngoingModal()" style="margin-top: 14px; background: linear-gradient(135deg, #00f2fe 0%, #00a8ff 100%); color: #000; font-weight: 700; padding: 8px 18px; border-radius: 8px; cursor: pointer;">
            <i class="fa-solid fa-plus"></i> Select from Uploaded Series
          </button>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map((entry, index) => {
    const sId = typeof entry === 'string' ? entry : entry.id;
    const item = findOngoingItem(sId);
    const rank = index + 1;
    const title = item ? item.title : `Item ${sId}`;
    const year = item ? (item.year || '2026') : '2026';
    const rating = item ? (item.rating || '8.5') : '8.5';
    const poster = item ? item.poster : '/assets/fobs_logo.png';
    const isSeries = item ? (item.type === 'series' || Boolean(item.episodes)) : true;
    const type = isSeries ? 'SERIES' : 'MOVIE';
    const category = item ? (item.category || item.industry || 'Catalog') : 'Catalog';

    // 3 Badges (Left, Right, Bottom)
    const defaultRight = item ? (item.isHindi ? 'Hindi' : (item.dubLanguage || (item.language ? item.language + ' Dub' : 'Original Audio'))) : 'Original Audio';
    const defaultBtm = item ? (item.episodes ? `${item.episodes.length} Episodes` : (item.duration || 'Full Movie')) : 'Series';

    const bLeft = (entry.badgeLeft !== undefined && entry.badgeLeft !== '') ? entry.badgeLeft : 'Ongoing';
    const bRight = (entry.badgeRight !== undefined && entry.badgeRight !== '') ? entry.badgeRight : defaultRight;
    const bBottom = (entry.badgeBottom !== undefined && entry.badgeBottom !== '') ? entry.badgeBottom : defaultBtm;

    // Ensure the entry object has these fields in state
    if (typeof state.ongoingItems[index] !== 'object') {
      state.ongoingItems[index] = { id: sId, badgeLeft: bLeft, badgeRight: bRight, badgeBottom: bBottom };
    }

    const rankBadgeColor = rank === 1 ? 'linear-gradient(135deg, #00f2fe 0%, #0077ff 100%)'
                         : rank === 2 ? 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)'
                         : rank === 3 ? 'linear-gradient(135deg, #818cf8 0%, #4f46e5 100%)'
                         : 'rgba(255, 255, 255, 0.08)';
    const textColor = rank <= 3 ? '#000' : '#fff';

    return `
      <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
        <!-- Column 1: Rank -->
        <td style="text-align: center; vertical-align: middle;">
          <span style="display: inline-block; width: 34px; height: 34px; line-height: 34px; border-radius: 8px; font-weight: 800; font-size: 14px; background: ${rankBadgeColor}; color: ${textColor}; box-shadow: 0 2px 8px rgba(0,0,0,0.4);">
            #${rank}
          </span>
        </td>

        <!-- Column 2: Poster & 3-Badge Live Preview -->
        <td style="text-align: center; vertical-align: middle;">
          <div style="position: relative; width: 62px; height: 88px; margin: 0 auto; border-radius: 8px; overflow: hidden; border: 1.5px solid rgba(0,242,254,0.4); box-shadow: 0 4px 12px rgba(0,0,0,0.6);">
            <img src="${getOptimizedImageUrl(poster)}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
            
            <!-- 1. Top Left Badge (Ongoing - Vibrant Orange) -->
            <span id="prev-bl-${index}" style="position: absolute; top: 3px; left: 3px; background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%); color: #fff; font-size: 7.5px; font-weight: 800; padding: 1px 4px; border-radius: 3px; box-shadow: 0 2px 6px rgba(255,102,0,0.6); max-width: 54px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1px solid rgba(255,255,255,0.3);">
              ${escapeHtml(bLeft)}
            </span>

            <!-- 2. Top Right Badge (Audio / Dub) -->
            <span id="prev-br-${index}" style="position: absolute; top: 3px; right: 3px; background: rgba(0,0,0,0.85); border: 1px solid rgba(255,255,255,0.3); color: #fff; font-size: 7px; font-weight: 700; padding: 1px 4px; border-radius: 3px; max-width: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${escapeHtml(bRight)}
            </span>

            <!-- 3. Bottom Right Badge (Episodes Uploaded) -->
            <span id="prev-bb-${index}" style="position: absolute; bottom: 3px; right: 3px; background: rgba(15,23,42,0.92); border: 1px solid rgba(0,242,254,0.5); color: #00f2fe; font-size: 7px; font-weight: 800; padding: 1px 4px; border-radius: 3px; box-shadow: 0 2px 4px rgba(0,0,0,0.8); max-width: 54px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${escapeHtml(bBottom)}
            </span>
          </div>
        </td>

        <!-- Column 3: Title & Meta -->
        <td style="vertical-align: middle;">
          <div style="font-weight: 700; color: #f1f5f9; font-size: 14px; line-height: 1.3;">
            ${escapeHtml(title)}
          </div>
          <div style="font-size: 11px; color: #94a3b8; display: flex; gap: 8px; align-items: center; margin-top: 4px; flex-wrap: wrap;">
            <span><i class="fa-solid fa-star" style="color: #fbbf24;"></i> ${rating}</span>
            <span>&bull;</span>
            <span>${year}</span>
            <span>&bull;</span>
            <span class="badge-tag" style="background: rgba(0,242,254,0.1); color: #38bdf8; font-size: 10px; padding: 1px 6px; border-radius: 3px;">${type}</span>
            <span>&bull;</span>
            <span style="color: #cbd5e1;">${escapeHtml(category)}</span>
          </div>
          <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">Catalog ID: ${escapeHtml(sId)}</div>
        </td>

        <!-- Column 4: 3 Badges Dynamic Edit -->
        <td style="vertical-align: middle;">
          <div style="display: flex; flex-direction: column; gap: 6px; background: rgba(0,0,0,0.25); padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.06);">
            <!-- Left Badge Input -->
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="font-size: 10.5px; color: #00f2fe; font-weight: 700; width: 95px; flex-shrink: 0;">
                <i class="fa-solid fa-tag"></i> Left Badge:
              </span>
              <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bLeft)}" placeholder="e.g. Ongoing" oninput="updateOngoingBadgeValue(${index}, 'badgeLeft', this.value)">
            </div>
            <!-- Right Badge Input -->
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="font-size: 10.5px; color: #fbbf24; font-weight: 700; width: 95px; flex-shrink: 0;">
                <i class="fa-solid fa-volume-high"></i> Right Badge:
              </span>
              <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bRight)}" placeholder="e.g. Hindi / Original Audio" oninput="updateOngoingBadgeValue(${index}, 'badgeRight', this.value)">
            </div>
            <!-- Bottom Right Badge Input -->
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="font-size: 10.5px; color: #38bdf8; font-weight: 700; width: 95px; flex-shrink: 0;">
                <i class="fa-solid fa-list-ol"></i> Bottom Right:
              </span>
              <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bBottom)}" placeholder="e.g. 8 Episodes / 7 eps" oninput="updateOngoingBadgeValue(${index}, 'badgeBottom', this.value)">
            </div>
          </div>
        </td>

        <!-- Column 5: Order Control (↑ and ↓ only) -->
        <td style="text-align: center; vertical-align: middle;">
          <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
            <button type="button" class="btn-action-icon" onclick="moveOngoingItem(${index}, -1)" title="Move Up (#${rank-1})" ${index === 0 ? 'disabled style="opacity: 0.3;"' : ''}>
              <i class="fa-solid fa-arrow-up"></i>
            </button>
            <button type="button" class="btn-action-icon" onclick="moveOngoingItem(${index}, 1)" title="Move Down (#${rank+1})" ${index === list.length - 1 ? 'disabled style="opacity: 0.3;"' : ''}>
              <i class="fa-solid fa-arrow-down"></i>
            </button>
          </div>
        </td>

        <!-- Column 6: Complete & Transfer to Series Category + Remove -->
        <td style="text-align: center; vertical-align: middle;">
          <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
            <button type="button" class="btn-action-icon" onclick="completeOngoingItem(${index}, this)" title="কমপ্লিট করে নিজস্ব সিরিজ ক্যাটাগরিতে ট্রান্সফার করুন (${escapeHtml(category)})" style="width:auto; padding: 0 9px; height: 32px; gap: 4px; display: inline-flex; align-items: center; color: #34d399; border-color: rgba(16, 185, 129, 0.45); background: rgba(16, 185, 129, 0.12); font-size: 11px; font-weight: 700;">
              <i class="fa-solid fa-circle-check"></i> Complete
            </button>
            <button type="button" class="btn-action-icon delete" onclick="removeOngoingItem(${index})" title="Remove from Ongoing section only (series remains safe in catalog)" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4);">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

let ongoingAutoSaveTimer = null;
function triggerOngoingAutoSave() {
  clearTimeout(ongoingAutoSaveTimer);
  ongoingAutoSaveTimer = setTimeout(() => {
    saveOngoingRankings(true);
  }, 600);
}

function updateOngoingBadgeValue(index, field, value) {
  if (!state.ongoingItems || !state.ongoingItems[index]) return;
  const val = String(value || '').trim();
  state.ongoingItems[index][field] = val;

  // Live update the preview overlay on the poster
  if (field === 'badgeLeft') {
    const el = document.getElementById(`prev-bl-${index}`);
    if (el) el.textContent = val || 'Ongoing';
  } else if (field === 'badgeRight') {
    const el = document.getElementById(`prev-br-${index}`);
    if (el) el.textContent = val || 'Audio';
  } else if (field === 'badgeBottom') {
    const el = document.getElementById(`prev-bb-${index}`);
    if (el) el.textContent = val || 'Eps';
  }

  triggerOngoingAutoSave();
}

function moveOngoingItem(index, dir) {
  const list = state.ongoingItems || [];
  const targetIdx = index + dir;
  if (targetIdx < 0 || targetIdx >= list.length) return;

  const temp = list[index];
  list[index] = list[targetIdx];
  list[targetIdx] = temp;
  renderOngoingList();
  triggerOngoingAutoSave();
}

function removeOngoingItem(index) {
  const list = state.ongoingItems || [];
  if (index >= 0 && index < list.length) {
    const itemConf = list[index];
    const sId = typeof itemConf === 'string' ? itemConf : itemConf.id;
    const ref = findOngoingItem(sId);
    const title = ref ? ref.title : `Title #${index+1}`;

    list.splice(index, 1);
    renderOngoingList();
    triggerOngoingAutoSave();
    showToast(`"${title}" removed from Ongoing list. Changes auto-saved!`, 'info');
  }
}

function searchOngoingCandidates(query) {
  const dropdown = document.getElementById('ongoing-search-dropdown');
  if (!dropdown) return;

  const q = (query || '').toLowerCase().trim();
  if (q.length < 2) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    return;
  }

  const all = [...(state.movies || []), ...(state.series || [])];
  const currentSet = new Set((state.ongoingItems || []).map(x => (typeof x === 'string' ? x : x.id)));

  const matches = all.filter(item => {
    const t = (item.title || '').toLowerCase();
    const ind = (item.industry || '').toLowerCase();
    const id = (item.id || '').toLowerCase();
    return t.includes(q) || ind.includes(q) || id.includes(q);
  }).slice(0, 10);

  if (matches.length === 0) {
    dropdown.innerHTML = '<div style="padding: 10px; color: #64748b; font-size: 12px; text-align: center;">No catalog items matching "' + escapeHtml(q) + '"</div>';
    dropdown.style.display = 'block';
    return;
  }

  dropdown.innerHTML = matches.map(item => {
    const isAdded = currentSet.has(item.id);
    const poster = item.poster || '/assets/fobs_logo.png';
    const type = item.type || (item.episodes ? 'series' : 'movie');
    const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || 'Full Movie');
    return `
      <div style="display: flex; align-items: center; justify-content: space-between; padding: 7px 10px; border-bottom: 1px solid rgba(255,255,255,0.06); gap: 10px;">
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
          <img src="${getOptimizedImageUrl(poster)}" style="width: 32px; height: 44px; object-fit: cover; border-radius: 4px;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
          <div style="min-width: 0;">
            <div style="font-size: 13px; font-weight: 700; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(item.title)}</div>
            <div style="font-size: 11px; color: #94a3b8;">${item.year || '2026'} &bull; ${type.toUpperCase()} &bull; ${epsCount}</div>
          </div>
        </div>
        <div>
          ${isAdded
            ? '<button type="button" class="btn-secondary" disabled style="opacity: 0.5; font-size: 11px; padding: 4px 10px;"><i class="fa-solid fa-check"></i> Added</button>'
            : `<button type="button" class="btn-primary" onclick="addOngoingItem('${item.id}')" style="font-size: 11px; padding: 4px 10px; background: linear-gradient(135deg, #00f2fe 0%, #0077ff 100%); color: #000; font-weight: 700;"><i class="fa-solid fa-plus"></i> Add to Ongoing</button>`
          }
        </div>
      </div>
    `;
  }).join('');
  dropdown.style.display = 'block';
}

function addOngoingItem(id) {
  if (!state.ongoingItems) state.ongoingItems = [];
  const existingIndex = state.ongoingItems.findIndex(x => (typeof x === 'string' ? x : x.id) === id);
  if (existingIndex >= 0) {
    showToast('This item is already in the Ongoing list.', 'info');
    return;
  }

  const ref = findOngoingItem(id);
  const defaultRight = ref ? (ref.isHindi ? 'Hindi' : (ref.dubLanguage || (ref.language ? ref.language + ' Dub' : 'Original Audio'))) : 'Original Audio';
  const defaultBtm = ref ? (ref.episodes ? `${ref.episodes.length} Episodes` : (ref.duration || 'Full Movie')) : 'Series';

  state.ongoingItems.push({
    id,
    badgeLeft: 'Ongoing',
    badgeRight: defaultRight,
    badgeBottom: defaultBtm
  });

  const dropdown = document.getElementById('ongoing-search-dropdown');
  const input = document.getElementById('ongoing-search-input');
  if (dropdown) dropdown.style.display = 'none';
  if (input) input.value = '';

  renderOngoingList();
  if (document.getElementById('modal-add-ongoing')?.style.display === 'flex') {
    renderAddOngoingModalList();
  }

  const title = ref ? ref.title : 'Item';
  triggerOngoingAutoSave();
  showToast(`"${title}" added as #${state.ongoingItems.length} Ongoing & auto-saved live!`, 'success');
}

// ============================================================
// ADD ONGOING MODAL LOGIC (Browse & select all uploaded series/movies)
// ============================================================
let addOngoingTypeFilter = 'series';

function updateModalCounts() {
  const sCount = (state.series || []).length;
  const mCount = (state.movies || []).length;
  const scEl = document.getElementById('modal-series-count');
  if (scEl) scEl.textContent = sCount;
  const mcEl = document.getElementById('modal-movies-count');
  if (mcEl) mcEl.textContent = mCount;
  const acEl = document.getElementById('modal-all-count');
  if (acEl) acEl.textContent = sCount + mCount;
}

async function openAddOngoingModal() {
  const modal = document.getElementById('modal-add-ongoing');
  if (!modal) return;

  // Open instantly without waiting on network
  modal.style.display = 'flex';
  modal.style.visibility = 'visible';
  modal.style.opacity = '1';
  modal.style.pointerEvents = 'auto';
  modal.classList.add('active');

  const listEl = document.getElementById('modal-ongoing-list');
  if (listEl && (!state.movies?.length && !state.series?.length)) {
    listEl.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 40px; text-align: center; color: #94a3b8;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 26px; color: #00f2fe; margin-bottom: 10px;"></i>
        <p>Loading uploaded catalog titles...</p>
      </div>
    `;
  }

  updateModalCounts();
  renderAddOngoingModalList();

  // If catalog isn't loaded yet, fetch in background and re-render
  if (!state.movies?.length || !state.series?.length) {
    try {
      const res = await authFetch(`${API_BASE}/api/admin/content`);
      const data = await res.json();
      if (data) {
        if (data.movies || (data.data && data.data.movies)) state.movies = data.movies || data.data.movies;
        if (data.series || (data.data && data.data.series)) state.series = data.series || data.data.series;
      }
      updateModalCounts();
      renderAddOngoingModalList();
    } catch (e) {
      console.warn('Error loading catalog for ongoing modal:', e);
    }
  }
}

function closeAddOngoingModal() {
  const modal = document.getElementById('modal-add-ongoing');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = 'none';
    modal.style.visibility = 'hidden';
    modal.style.opacity = '0';
    modal.style.pointerEvents = 'none';
  }
  renderOngoingList();
}

function setAddOngoingTypeFilter(type) {
  addOngoingTypeFilter = type;
  document.querySelectorAll('#modal-add-ongoing .btn-tab').forEach(b => b.classList.remove('active'));
  const activeBtn = document.getElementById(`modal-filter-${type}`);
  if (activeBtn) activeBtn.classList.add('active');
  renderAddOngoingModalList();
}

function filterAddOngoingModal() {
  renderAddOngoingModalList();
}

function renderAddOngoingModalList() {
  const listEl = document.getElementById('modal-ongoing-list');
  if (!listEl) return;

  const q = (document.getElementById('modal-ongoing-search')?.value || '').toLowerCase().trim();
  const currentSet = new Set((state.ongoingItems || []).map(x => (typeof x === 'string' ? x : x.id)));

  let pool = [];
  if (addOngoingTypeFilter === 'series') {
    pool = state.series || [];
  } else if (addOngoingTypeFilter === 'movies') {
    pool = state.movies || [];
  } else {
    pool = [...(state.series || []), ...(state.movies || [])];
  }

  if (q) {
    pool = pool.filter(item => {
      const t = (item.title || '').toLowerCase();
      const cat = (item.category || '').toLowerCase();
      const ind = (item.industry || '').toLowerCase();
      const id = (item.id || '').toLowerCase();
      return t.includes(q) || cat.includes(q) || ind.includes(q) || id.includes(q);
    });
  }

  const summaryEl = document.getElementById('modal-selected-summary');
  if (summaryEl) {
    summaryEl.textContent = `${(state.ongoingItems || []).length} Ongoing titles in active list | Showing ${pool.length} titles`;
  }

  if (pool.length === 0) {
    listEl.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 40px; text-align: center; color: #64748b;">
        <i class="fa-solid fa-magnifying-glass" style="font-size: 26px; color: #475569; margin-bottom: 8px;"></i>
        <p>No uploaded items found matching "${escapeHtml(q)}".</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = pool.slice(0, 80).map(item => {
    const isAdded = currentSet.has(item.id);
    const poster = item.poster || '/assets/fobs_logo.png';
    const isSeries = item.type === 'series' || Boolean(item.episodes);
    const typeLabel = isSeries ? 'SERIES' : 'MOVIE';
    const epsCount = item.episodes ? `${item.episodes.length} Episodes` : (item.duration || 'Full Movie');
    const audioLabel = item.isHindi ? 'Hindi' : (item.dubLanguage || (item.language ? item.language + ' Dub' : 'Original Audio'));

    return `
      <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid ${isAdded ? 'rgba(0, 242, 254, 0.4)' : 'rgba(255, 255, 255, 0.07)'}; border-radius: 10px; padding: 10px 12px; display: flex; gap: 12px; align-items: center; justify-content: space-between; transition: all 0.2s ease;">
        <div style="display: flex; gap: 10px; align-items: center; min-width: 0; flex: 1;">
          <img src="${getOptimizedImageUrl(poster)}" style="width: 42px; height: 58px; object-fit: cover; border-radius: 6px; flex-shrink: 0;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
          <div style="min-width: 0; flex: 1;">
            <div style="font-size: 13px; font-weight: 700; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(item.title)}">
              ${escapeHtml(item.title)}
            </div>
            <div style="font-size: 11px; color: #94a3b8; display: flex; gap: 6px; align-items: center; margin-top: 2px;">
              <span>⭐ ${item.rating || '8.5'}</span>
              <span>&bull;</span>
              <span style="color: #38bdf8;">${typeLabel}</span>
              <span>&bull;</span>
              <span style="color: #cbd5e1;">${item.year || '2026'}</span>
            </div>
            <div style="font-size: 10.5px; color: #00f2fe; margin-top: 2px; font-weight: 600;">
              ${escapeHtml(epsCount)} &bull; ${escapeHtml(audioLabel)}
            </div>
          </div>
        </div>
        <div style="flex-shrink: 0;">
          ${isAdded
            ? `<button type="button" class="btn-secondary" disabled style="opacity: 0.6; font-size: 11px; padding: 5px 10px; border-radius: 6px; color: #00f2fe; border-color: rgba(0,242,254,0.4);">
                <i class="fa-solid fa-check"></i> Added
               </button>`
            : `<button type="button" class="btn-primary" onclick="addOngoingItem('${item.id}')" style="background: linear-gradient(135deg, #00f2fe 0%, #0077ff 100%); color: #000; font-weight: 700; font-size: 11px; padding: 5px 12px; border-radius: 6px; cursor: pointer;">
                <i class="fa-solid fa-plus"></i> Select &amp; Add
               </button>`
          }
        </div>
      </div>
    `;
  }).join('');
}

async function saveOngoingRankings(silent = false) {
  const btn = document.getElementById('btn-save-ongoing');
  if (btn && !silent) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/ongoing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: state.ongoingItems || [] })
    });
    const data = await res.json();
    if (data.success) {
      if (!silent) {
        showToast('🎉 Ongoing rankings & 3-Badge configs successfully saved & live on FOBS TV!', 'success');
      }
    } else {
      showToast(data.error || 'Failed to save ongoing rankings', 'error');
    }
  } catch (err) {
    if (!silent) showToast(err.message, 'error');
  } finally {
    if (btn && !silent) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Ongoing Rankings';
    }
  }
}

// Explicit global window bindings for inline HTML onclick handlers
window.openAddOngoingModal = openAddOngoingModal;
window.closeAddOngoingModal = closeAddOngoingModal;
window.setAddOngoingTypeFilter = setAddOngoingTypeFilter;
window.filterAddOngoingModal = filterAddOngoingModal;
window.renderAddOngoingModalList = renderAddOngoingModalList;
async function completeOngoingItem(index, btnEl) {
  const list = state.ongoingItems || [];
  const entry = list[index];
  if (!entry) return;
  const sId = typeof entry === 'string' ? entry : entry.id;
  const ref = findOngoingItem(sId);
  const title = ref ? ref.title : sId;
  const cat = ref ? (ref.category || ref.industry || 'Series') : 'Series';

  const origHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/ongoing/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sId })
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Transfer failed');
    state.ongoingItems.splice(index, 1);
    renderOngoingList();
    const tr = (data.transferred && data.transferred[0]) || {};
    showToast(`✅ "${tr.title || title}" কমপ্লিট হয়ে "${tr.category || cat}" ক্যাটাগরিতে ট্রান্সফার হয়েছে!`, 'success', 4500);
  } catch (err) {
    showToast(`❌ Transfer failed: ${err.message}`, 'error');
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = origHtml;
    }
  }
}

window.moveOngoingItem = moveOngoingItem;
window.removeOngoingItem = removeOngoingItem;
window.completeOngoingItem = completeOngoingItem;
window.addOngoingItem = addOngoingItem;
window.searchOngoingCandidates = searchOngoingCandidates;
window.updateOngoingBadgeValue = updateOngoingBadgeValue;
window.saveOngoingRankings = saveOngoingRankings;

// ============================================================
// APP LAYOUT & CATEGORIES ORGANIZER (DYNAMIC HOMEPAGE CONTROL)
// ============================================================
let currentHomeLayout = [];

async function loadHomeLayout() {
  const container = document.getElementById('home-layout-sections-list');
  if (container) {
    container.innerHTML = '<div style="padding: 20px; text-align: center; color: #94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading layout configuration...</div>';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/layout`);
    const data = await res.json();
    if (data && Array.isArray(data.sections) && data.sections.length > 0) {
      currentHomeLayout = data.sections;
    } else {
      currentHomeLayout = getDefaultHomeLayout();
    }
    renderHomeLayoutSections();
  } catch (err) {
    currentHomeLayout = getDefaultHomeLayout();
    renderHomeLayoutSections();
  }
}

function getDefaultHomeLayout() {
  return [
    { id: 'trending', title: 'Top 30 Trending', type: 'trending', enabled: true, limit: 30 },
    { id: 'ongoing', title: 'Ongoing Series & Movies', type: 'ongoing', enabled: true, limit: 24 },
    { id: 'latest', title: 'Latest Added Content', type: 'latest', enabled: true, limit: 36 },
    { id: 'korean-drama', title: 'K-Drama (Hindi Dubbed)', type: 'category', category: 'K-Drama (Hindi Dubbed)', enabled: true, limit: 24 },
    { id: 'turkish', title: 'Turkish (Hindi Dubbed)', type: 'turkish', enabled: true, limit: 24 },
    { id: 'anime', title: 'Anime Series & Movies', type: 'anime', enabled: true, limit: 24 },
    { id: 'hollywood-movies', title: 'Hollywood Movies', type: 'category', category: 'Hollywood Movies', enabled: true, limit: 24 },
    { id: 'bollywood-movies', title: 'Bollywood Movies', type: 'category', category: 'Bollywood Movies', enabled: true, limit: 24 },
    { id: 'series', title: 'Web Series Collection', type: 'series', enabled: true, limit: 24 },
    { id: 'movies', title: 'Cinema Movies', type: 'movies', enabled: true, limit: 24 }
  ];
}

function renderHomeLayoutSections() {
  const container = document.getElementById('home-layout-sections-list');
  if (!container) return;

  if (!currentHomeLayout || currentHomeLayout.length === 0) {
    container.innerHTML = '<div style="padding: 20px; text-align: center; color: #94a3b8;">No layout sections configured. Click "Reset Defaults" above.</div>';
    return;
  }

  container.innerHTML = currentHomeLayout.map((sec, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === currentHomeLayout.length - 1;
    const typeLabel = sec.type === 'category' ? `Category: ${sec.category || sec.title}` : `System: ${sec.type.toUpperCase()}`;

    return `
      <div class="card glass" style="padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; gap: 14px; border: 1px solid ${sec.enabled ? 'rgba(0,242,254,0.25)' : 'rgba(255,255,255,0.08)'}; background: ${sec.enabled ? 'rgba(15, 23, 42, 0.75)' : 'rgba(15, 23, 42, 0.35)'}; opacity: ${sec.enabled ? '1' : '0.65'};">
        <div style="display: flex; align-items: center; gap: 12px; flex: 1;">
          <div style="display: flex; flex-direction: column; gap: 4px;">
            <button type="button" class="btn-icon" style="width: 28px; height: 28px; font-size: 11px;" onclick="moveHomeSection(${idx}, -1)" ${isFirst ? 'disabled style="opacity: 0.3;"' : ''} title="Move Up">
              <i class="fa-solid fa-arrow-up"></i>
            </button>
            <button type="button" class="btn-icon" style="width: 28px; height: 28px; font-size: 11px;" onclick="moveHomeSection(${idx}, 1)" ${isLast ? 'disabled style="opacity: 0.3;"' : ''} title="Move Down">
              <i class="fa-solid fa-arrow-down"></i>
            </button>
          </div>
          <span style="font-size: 13px; font-weight: 800; color: #00f2fe; width: 24px;">#${idx + 1}</span>
          <div style="flex: 2;">
            <input type="text" value="${escapeHtml(sec.title)}" onchange="updateHomeSectionTitle(${idx}, this.value)" style="width: 100%; background: rgba(0,0,0,0.35); border: 1px solid rgba(255,255,255,0.12); color: #fff; padding: 7px 10px; border-radius: 6px; font-size: 13px; font-weight: 600;">
          </div>
          <div style="font-size: 12px; color: #94a3b8; background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.08); white-space: nowrap;">
            <i class="fa-solid fa-tag" style="margin-right: 4px; color: #38bdf8;"></i> ${escapeHtml(typeLabel)}
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 14px;">
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12.5px; color: ${sec.enabled ? '#10b981' : '#94a3b8'};">
            <input type="checkbox" ${sec.enabled ? 'checked' : ''} onchange="toggleHomeSection(${idx})" style="width: 16px; height: 16px; accent-color: #00f2fe; cursor: pointer;">
            <span>${sec.enabled ? 'Visible on App' : 'Hidden'}</span>
          </label>
          <button type="button" class="btn-icon" style="color: #ef4444; width: 32px; height: 32px;" onclick="removeHomeSection(${idx})" title="Remove Section">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function moveHomeSection(idx, dir) {
  const target = idx + dir;
  if (target < 0 || target >= currentHomeLayout.length) return;
  const temp = currentHomeLayout[idx];
  currentHomeLayout[idx] = currentHomeLayout[target];
  currentHomeLayout[target] = temp;
  renderHomeLayoutSections();
}

function toggleHomeSection(idx) {
  if (!currentHomeLayout[idx]) return;
  currentHomeLayout[idx].enabled = !currentHomeLayout[idx].enabled;
  renderHomeLayoutSections();
}

function updateHomeSectionTitle(idx, val) {
  if (!currentHomeLayout[idx]) return;
  currentHomeLayout[idx].title = (val || '').trim();
}

function removeHomeSection(idx) {
  if (!currentHomeLayout[idx]) return;
  if (!confirm(`Are you sure you want to remove the section "${currentHomeLayout[idx].title}" from the homepage?`)) return;
  currentHomeLayout.splice(idx, 1);
  renderHomeLayoutSections();
}

function addNewSectionToLayout() {
  const titleInput = document.getElementById('new-section-title');
  const catInput = document.getElementById('new-section-category');
  const filterSelect = document.getElementById('new-section-filter');

  const title = (titleInput ? titleInput.value : '').trim();
  const category = (catInput ? catInput.value : '').trim();
  const filter = filterSelect ? filterSelect.value : 'both';

  if (!title) {
    showToast('Please enter a display title for the new section', 'warning');
    return;
  }

  const id = 'sec_' + Date.now();
  currentHomeLayout.push({
    id,
    title,
    type: 'category',
    category: category || title,
    filter,
    enabled: true,
    limit: 24
  });

  if (titleInput) titleInput.value = '';
  if (catInput) catInput.value = '';

  renderHomeLayoutSections();
  showToast(`Added "${title}" to layout! Click "Save Layout Live" to publish.`, 'info');
}

async function saveHomeLayoutFromAdmin() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sections: currentHomeLayout })
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'Failed to save layout');
    }
    showToast('🎉 Homepage layout successfully saved and live across all apps!', 'success', 5000);
  } catch (err) {
    showToast('Error saving layout: ' + err.message, 'error');
  }
}

function resetDefaultHomeLayout() {
  if (!confirm('Reset homepage layout to default sections order?')) return;
  currentHomeLayout = getDefaultHomeLayout();
  renderHomeLayoutSections();
  showToast('Reset to default sections. Click "Save Layout Live" to publish.', 'info');
}

window.loadHomeLayout = loadHomeLayout;
window.renderHomeLayoutSections = renderHomeLayoutSections;
window.moveHomeSection = moveHomeSection;
window.toggleHomeSection = toggleHomeSection;
window.updateHomeSectionTitle = updateHomeSectionTitle;
window.removeHomeSection = removeHomeSection;
window.addNewSectionToLayout = addNewSectionToLayout;
window.saveHomeLayoutFromAdmin = saveHomeLayoutFromAdmin;
window.resetDefaultHomeLayout = resetDefaultHomeLayout;

// ============================================================
// SPECIAL SECTIONS MANAGER: BANGLA SUBTITLE & FOBS TEAM SPECIAL
// (Unified List -> Auto-splits into Homepage, Movies & Series + Editable Badges)
// ============================================================
let specialSectionsState = {
  banglaSubtitleIds: [],
  fobsSpecialIds: [],
  banglaSubtitle: [],
  fobsSpecial: [],
  badges: { banglaSubtitle: {}, fobsSpecial: {} },
  viewFilter: { banglaSubtitle: 'all', fobsSpecial: 'all' },
  allCatalogCache: null
};

async function ensureSpecialCatalogCache() {
  if (Array.isArray(specialSectionsState.allCatalogCache) && specialSectionsState.allCatalogCache.length > 0) {
    return specialSectionsState.allCatalogCache;
  }
  if (Array.isArray(state.movies) && state.movies.length > 0 && Array.isArray(state.series) && state.series.length > 0) {
    specialSectionsState.allCatalogCache = [
      ...state.series.map(s => ({ ...s, type: 'series' })),
      ...state.movies.map(m => ({ ...m, type: 'movie' }))
    ];
    return specialSectionsState.allCatalogCache;
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/content`);
    const data = await res.json();
    const mList = data.movies || (data.data && data.data.movies) || [];
    const sList = data.series || (data.data && data.data.series) || [];
    state.movies = mList;
    state.series = sList;
    specialSectionsState.allCatalogCache = [
      ...sList.map(s => ({ ...s, type: 'series' })),
      ...mList.map(m => ({ ...m, type: 'movie' }))
    ];
  } catch (e) {
    specialSectionsState.allCatalogCache = [];
  }
  return specialSectionsState.allCatalogCache;
}

async function loadSpecialSections() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/special-sections`);
    const data = await res.json();
    if (data && data.success) {
      specialSectionsState.banglaSubtitleIds = Array.isArray(data.banglaSubtitleIds) ? data.banglaSubtitleIds : [];
      specialSectionsState.fobsSpecialIds = Array.isArray(data.fobsSpecialIds) ? data.fobsSpecialIds : [];
      specialSectionsState.banglaSubtitle = Array.isArray(data.banglaSubtitle?.home) ? data.banglaSubtitle.home : (Array.isArray(data.banglaSubtitle) ? data.banglaSubtitle : []);
      specialSectionsState.fobsSpecial = Array.isArray(data.fobsSpecial?.home) ? data.fobsSpecial.home : (Array.isArray(data.fobsSpecial) ? data.fobsSpecial : []);
      specialSectionsState.badges = data.badges || { banglaSubtitle: {}, fobsSpecial: {} };
    }
  } catch (err) {
    showToast('Failed to load special sections: ' + err.message, 'error');
  }
  renderSpecialSectionList('banglaSubtitle');
  renderSpecialSectionList('fobsSpecial');
  await ensureSpecialCatalogCache();
  await searchSpecialCandidate('banglaSubtitle', '', true);
  await searchSpecialCandidate('fobsSpecial', '', true);
}

function setSpecialViewFilter(key, filter) {
  specialSectionsState.viewFilter[key] = filter;
  const prefix = key === 'banglaSubtitle' ? 'bangla-sub' : 'fobs-special';
  ['all', 'movie', 'series'].forEach(f => {
    const btn = document.getElementById(`${prefix}-filter-${f}`);
    if (btn) btn.classList.toggle('active', f === filter);
  });
  renderSpecialSectionList(key);
}

function updateSpecialItemBadge(key, itemId, field, val) {
  if (!specialSectionsState.badges[key]) specialSectionsState.badges[key] = {};
  const existing = specialSectionsState.badges[key][String(itemId)];
  const bObj = typeof existing === 'string' ? { badgeLeft: existing } : (existing && typeof existing === 'object' ? { ...existing } : {});
  bObj[field] = val;
  specialSectionsState.badges[key][String(itemId)] = bObj;
}

function renderSpecialSectionList(key) {
  const isBangla = key === 'banglaSubtitle';
  const prefix = isBangla ? 'bangla-sub' : 'fobs-special';
  const filter = specialSectionsState.viewFilter[key] || 'all';
  const listEl = document.getElementById(`${prefix}-items-list`);
  const totalEl = document.getElementById(`${prefix}-active-total`);
  const badgeEl = document.getElementById(isBangla ? 'badge-bangla-sub-count' : 'badge-fobs-special-count');

  const allItems = specialSectionsState[key] || [];
  const movieItems = allItems.filter(it => it.type === 'movie');
  const seriesItems = allItems.filter(it => it.type === 'series');

  const cAll = document.getElementById(`${prefix}-count-all`);
  const cMov = document.getElementById(`${prefix}-count-movie`);
  const cSer = document.getElementById(`${prefix}-count-series`);
  if (cAll) cAll.textContent = allItems.length;
  if (cMov) cMov.textContent = movieItems.length;
  if (cSer) cSer.textContent = seriesItems.length;

  const items = filter === 'movie' ? movieItems : (filter === 'series' ? seriesItems : allItems);

  if (totalEl) totalEl.textContent = items.length;
  if (badgeEl) badgeEl.textContent = allItems.length;
  if (!listEl) return;

  if (items.length === 0) {
    listEl.innerHTML = '<div style="padding: 18px; text-align: center; color: #94a3b8; background: rgba(255,255,255,0.03); border-radius: 10px;">No items found. Add from the catalog list above.</div>';
    return;
  }

  const badgeMap = specialSectionsState.badges[key] || {};
  const defaultBadge = isBangla ? 'Bangla Sub' : 'FOBS Special';

  listEl.innerHTML = items.map((it, idx) => {
    const rawB = badgeMap[String(it.id)];
    const bObj = typeof rawB === 'string' ? { badgeLeft: rawB } : (rawB && typeof rawB === 'object' ? rawB : {});
    const bLeft = bObj.badgeLeft !== undefined ? bObj.badgeLeft : (it.badgeLeft || defaultBadge);
    const bRight = bObj.badgeRight !== undefined ? bObj.badgeRight : (it.badgeRight || (it.isHindi ? 'Hindi' : (it.dubLanguage || 'Original Audio')));
    const bBottom = bObj.badgeBottom !== undefined ? bObj.badgeBottom : (it.badgeBottom || (it.episodes ? `${it.episodes.length} Episodes` : (it.duration || it.year || '2026')));
    const isSeries = it.type === 'series';
    const placementHtml = `
      <span style="display:inline-flex; align-items:center; gap:4px; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:5px; background:rgba(56,189,248,0.14); color:#38bdf8; border:1px solid rgba(56,189,248,0.3);">
        <i class="fa-solid fa-house"></i> Homepage
      </span>
      <span style="display:inline-flex; align-items:center; gap:4px; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:5px; background:${isSeries ? 'rgba(236,72,153,0.14)' : 'rgba(168,85,247,0.14)'}; color:${isSeries ? '#f472b6' : '#c084fc'}; border:1px solid ${isSeries ? 'rgba(236,72,153,0.3)' : 'rgba(168,85,247,0.3)'};">
        <i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? 'Series Tab' : 'Movies Tab'}
      </span>
    `;
    const realIdx = allItems.findIndex(x => String(x.id) === String(it.id));

    return `
      <div class="card glass" style="padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; border: 1px solid rgba(255,255,255,0.08);">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
            <span style="font-weight: 800; color: #00f2fe; width: 24px;">#${idx + 1}</span>
            <img src="${getOptimizedImageUrl(it.poster || '/assets/fobs_logo.png')}" style="width: 38px; height: 54px; object-fit: cover; border-radius: 6px;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
            <div style="min-width: 0;">
              <div style="font-weight: 700; font-size: 13.5px; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(it.title || 'Untitled')}</div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px;">
                ${placementHtml}
                <span style="font-size: 11px; color: #64748b;">&bull; ${escapeHtml(it.year || '')}</span>
              </div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
            <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 11px; border-color: rgba(56,189,248,0.4); color: #38bdf8;" onclick="openSubsourceImportModal('${escapeHtml(String(it.id))}', '${escapeHtml(String(it.subjectId || ''))}', '${escapeHtml(it.title || '')}', '${it.type}')">
              <i class="fa-solid fa-link"></i> SubSource
            </button>
            <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 11px; border-color: rgba(34,197,94,0.4); color: #4ade80;" onclick="openCustomSubUploadModal('${escapeHtml(String(it.id))}', '${escapeHtml(String(it.subjectId || ''))}', '${escapeHtml(it.title || '')}', '${it.type}')">
              <i class="fa-solid fa-upload"></i> Upload Sub
            </button>
            <button type="button" class="btn-icon" onclick="moveSpecialItem('${key}', ${realIdx}, -1)" ${realIdx <= 0 ? 'disabled style="opacity:0.3;"' : ''} title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>
            <button type="button" class="btn-icon" onclick="moveSpecialItem('${key}', ${realIdx}, 1)" ${realIdx >= allItems.length - 1 ? 'disabled style="opacity:0.3;"' : ''} title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>
            <button type="button" class="btn-icon" style="color: #ef4444;" onclick="removeSpecialItem('${key}', '${escapeHtml(String(it.id))}')" title="Remove"><i class="fa-solid fa-trash-can"></i></button>
          </div>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.06);">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size: 11px; color: #94a3b8; white-space: nowrap;">Left:</span>
            <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bLeft)}" placeholder="${defaultBadge}" oninput="updateSpecialItemBadge('${key}', '${escapeHtml(String(it.id))}', 'badgeLeft', this.value)">
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size: 11px; color: #94a3b8; white-space: nowrap;">Right:</span>
            <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bRight)}" placeholder="Hindi / Original" oninput="updateSpecialItemBadge('${key}', '${escapeHtml(String(it.id))}', 'badgeRight', this.value)">
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size: 11px; color: #94a3b8; white-space: nowrap;">Bottom:</span>
            <input type="text" class="form-input" style="padding: 3px 8px; font-size: 11.5px; height: 26px; flex: 1;" value="${escapeHtml(bBottom)}" placeholder="10 Episodes / 2h 15m" oninput="updateSpecialItemBadge('${key}', '${escapeHtml(String(it.id))}', 'badgeBottom', this.value)">
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function searchSpecialCandidate(key, query, showDefault = true) {
  const isBangla = key === 'banglaSubtitle';
  const prefix = isBangla ? 'bangla-sub' : 'fobs-special';
  const resEl = document.getElementById(`${prefix}-picker-results`);
  if (!resEl) return;

  const q = (query || '').trim().toLowerCase();
  const catalog = await ensureSpecialCatalogCache();
  if (!q && !showDefault) {
    resEl.innerHTML = '';
    return;
  }

  const existingSet = new Set((specialSectionsState[`${key}Ids`] || []).map(String));
  const matches = catalog.filter(it => {
    if (!q) return true;
    return (it.title || '').toLowerCase().includes(q);
  }).slice(0, 20);

  if (matches.length === 0) {
    resEl.innerHTML = '<div style="color: #94a3b8; font-size: 12px; padding: 8px;">No matching movie or series found.</div>';
    return;
  }

  resEl.innerHTML = matches.map(it => {
    const isAdded = existingSet.has(String(it.id));
    return `
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; background: rgba(15,23,42,0.85); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px;">
        <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;">
          <img src="${getOptimizedImageUrl(it.poster || '/assets/fobs_logo.png')}" style="width: 30px; height: 42px; object-fit: cover; border-radius: 4px;" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'">
          <div style="min-width: 0;">
            <div style="font-size: 12px; font-weight: 600; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(it.title)}</div>
            <div style="font-size: 10.5px; color: #94a3b8;">${it.type === 'series' ? '📺 Series' : '🎬 Movie'} • ${escapeHtml(it.year || '')}</div>
          </div>
        </div>
        <button type="button" class="${isAdded ? 'btn-ghost' : 'btn-primary'}" style="padding: 4px 10px; font-size: 11px; flex-shrink: 0;" ${isAdded ? 'disabled' : ''} onclick="addSpecialItem('${key}', '${escapeHtml(String(it.id))}')">
          ${isAdded ? 'Added' : '+ Add'}
        </button>
      </div>
    `;
  }).join('');
}

async function addSpecialItem(key, itemId) {
  const catalog = await ensureSpecialCatalogCache();
  const item = catalog.find(it => String(it.id) === String(itemId));
  if (!item) return;

  const idKey = `${key}Ids`;
  if (!specialSectionsState[idKey].includes(String(itemId))) {
    specialSectionsState[idKey].unshift(String(itemId));
    specialSectionsState[key].unshift(item);
  }
  renderSpecialSectionList(key);
  const prefix = key === 'banglaSubtitle' ? 'bangla-sub' : 'fobs-special';
  const input = document.getElementById(`${prefix}-picker-input`);
  if (input) searchSpecialCandidate(key, input.value, true);
  await saveSpecialSection(key, true);
}

async function removeSpecialItem(key, itemId) {
  const idKey = `${key}Ids`;
  specialSectionsState[idKey] = (specialSectionsState[idKey] || []).filter(id => String(id) !== String(itemId));
  specialSectionsState[key] = (specialSectionsState[key] || []).filter(it => String(it.id) !== String(itemId));
  renderSpecialSectionList(key);
  const prefix = key === 'banglaSubtitle' ? 'bangla-sub' : 'fobs-special';
  const input = document.getElementById(`${prefix}-picker-input`);
  if (input) searchSpecialCandidate(key, input.value, true);
  await saveSpecialSection(key, true);
}

async function moveSpecialItem(key, idx, dir) {
  const list = specialSectionsState[key];
  const idList = specialSectionsState[`${key}Ids`];
  const target = idx + dir;
  if (!list || target < 0 || target >= list.length) return;
  [list[idx], list[target]] = [list[target], list[idx]];
  [idList[idx], idList[target]] = [idList[target], idList[idx]];
  renderSpecialSectionList(key);
}

async function saveSpecialSection(key, silent = false) {
  try {
    const payload = key === 'banglaSubtitle'
      ? { banglaSubtitleIds: specialSectionsState.banglaSubtitleIds, badges: specialSectionsState.badges }
      : { fobsSpecialIds: specialSectionsState.fobsSpecialIds, badges: specialSectionsState.badges };
    const res = await authFetch(`${API_BASE}/api/admin/special-sections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Save failed');
    if (!silent) showToast('Saved permanently & synced live with App!', 'success');
  } catch (err) {
    showToast('Error saving section: ' + err.message, 'error');
  }
}

async function openCustomSubUploadModal(itemId, subjectId, title, type) {
  document.getElementById('csub-item-id').value = itemId;
  document.getElementById('csub-subject-id').value = subjectId || '';
  document.getElementById('csub-item-title').textContent = title || itemId;
  document.getElementById('csub-is-series').value = type === 'series' ? 'true' : 'false';
  document.getElementById('csub-file').value = '';
  const seriesBox = document.getElementById('csub-series-fields');
  if (seriesBox) seriesBox.style.display = type === 'series' ? 'grid' : 'none';
  if (type !== 'series') {
    document.getElementById('csub-season').value = '0';
    document.getElementById('csub-episode').value = '0';
  } else {
    document.getElementById('csub-season').value = '1';
    document.getElementById('csub-episode').value = '1';
  }
  openModal('special-sub-upload-modal');
  await loadCustomSubtitlesList(itemId, subjectId, title, type);
}

async function loadCustomSubtitlesList(itemId, subjectId = '', title = '', type = 'series') {
  const listEl = document.getElementById('csub-existing-list');
  if (!listEl) return;
  const sId = subjectId || document.getElementById('csub-subject-id')?.value || '';
  const mTitle = title || document.getElementById('csub-item-title')?.textContent || '';
  const isSer = document.getElementById('csub-is-series')?.value === 'true';
  const se = parseInt(document.getElementById('csub-season')?.value, 10) || 0;
  const ep = parseInt(document.getElementById('csub-episode')?.value, 10) || 0;

  listEl.innerHTML = '<div style="font-size:11.5px; color:#94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading all app &amp; uploaded subtitles...</div>';
  try {
    const res = await authFetch(`${API_BASE}/api/admin/subtitles/${encodeURIComponent(itemId)}/all?subjectId=${encodeURIComponent(sId)}&title=${encodeURIComponent(mTitle)}&season=${se}&episode=${ep}&type=${isSer ? 'series' : 'movie'}`);
    const data = await res.json();
    const customSubs = data.customSubs || [];
    const autoSubs = data.autoSubs || [];

    let html = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin:4px 0 6px;">
        <div style="font-size:11.5px; font-weight:700; color:#4ade80;">Uploaded / SubSource Subtitles (${customSubs.length})</div>
        ${customSubs.length > 0 ? `<button type="button" class="btn-secondary" style="padding:3px 9px; font-size:10.5px; background:linear-gradient(90deg, rgba(168,85,247,0.35), rgba(56,189,248,0.28)); border:1px solid rgba(168,85,247,0.55); color:#f5f3ff; font-weight:700;" onclick="triggerAiBsubAllUploaded(this, '${escapeHtml(itemId)}', '${escapeHtml(sId)}', ${se})" title="Translate ALL uploaded episodes in this series/season to Bangla (AI BSub) & Cloud Save">🤖 AI BSub ALL Episodes</button>` : ''}
      </div>
    `;
    if (customSubs.length === 0) {
      html += '<div style="font-size:11px; color:#64748b; margin-bottom:8px;">No manual/SubSource subtitles uploaded yet.</div>';
    } else {
      html += customSubs.map((s, idx) => `
        <div style="display:flex; align-items:center; gap:6px; padding:6px 8px; background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.22); border-radius:6px; font-size:12px;">
          <input type="text" id="csub-rename-${idx}" class="form-input" style="flex:1; height:26px; font-size:11.5px; padding:2px 8px;" value="${escapeHtml(s.language || s.label || '')}">
          <button type="button" class="btn-secondary" style="padding:3px 8px; font-size:10.5px; color:#00f2fe;" onclick="renameSubtitleTrack('${escapeHtml(itemId)}', '${escapeHtml(sId)}', '${escapeHtml(s.id)}', true, document.getElementById('csub-rename-${idx}').value)" title="Save Rename">Save</button>
          <button type="button" class="btn-secondary" style="padding:3px 8px; font-size:10.5px; background:rgba(168,85,247,0.2); border:1px solid rgba(168,85,247,0.45); color:#e9d5ff; white-space:nowrap;" onclick="triggerAiBsubTranslate(this, '${escapeHtml(itemId)}', '${escapeHtml(sId)}', '${escapeHtml(s.id)}', '${escapeHtml(s.url || '')}', ${se}, ${ep})" title="1-Click AI Translate to Bangla & Cloud Save">🤖 AI BSub</button>
          <button type="button" class="btn-icon" style="color:#ef4444; width:26px; height:26px;" onclick="deleteCustomSub('${escapeHtml(itemId)}', '${escapeHtml(s.id)}')" title="Remove (-)"><i class="fa-solid fa-minus"></i></button>
        </div>
      `).join('');
    }

    html += '<div style="font-size:11.5px; font-weight:700; color:#38bdf8; margin:10px 0 4px 0;">App Auto-Fetched Subtitles (' + autoSubs.length + ')</div>';
    if (autoSubs.length === 0) {
      html += '<div style="font-size:11px; color:#64748b;">No auto-fetched subtitles found for this media.</div>';
    } else {
      html += autoSubs.map((a, idx) => {
        const tk = a.trackKey || a.id || a.url || '';
        const isDis = !!a.disabled;
        return `
          <div style="display:flex; align-items:center; gap:6px; padding:6px 8px; background:${isDis ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${isDis ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.1)'}; border-radius:6px; font-size:12px; opacity:${isDis ? '0.65' : '1'};">
            <input type="text" id="asub-rename-${idx}" class="form-input" style="flex:1; height:26px; font-size:11.5px; padding:2px 8px;" value="${escapeHtml(a.language || '')}">
            <button type="button" class="btn-secondary" style="padding:3px 8px; font-size:10.5px; color:#00f2fe;" onclick="renameSubtitleTrack('${escapeHtml(itemId)}', '${escapeHtml(sId)}', '${escapeHtml(tk)}', false, document.getElementById('asub-rename-${idx}').value)" title="Save Rename">Save</button>
            ${a.url ? `<button type="button" class="btn-secondary" style="padding:3px 8px; font-size:10.5px; background:rgba(168,85,247,0.2); border:1px solid rgba(168,85,247,0.45); color:#e9d5ff; white-space:nowrap;" onclick="triggerAiBsubTranslate(this, '${escapeHtml(itemId)}', '${escapeHtml(sId)}', '', '${escapeHtml(a.url)}', ${se}, ${ep})" title="1-Click AI Translate to Bangla & Cloud Save">🤖 AI BSub</button>` : ''}
            <button type="button" class="btn-icon" style="color:${isDis ? '#22c55e' : '#ef4444'}; width:26px; height:26px;" onclick="toggleAutoSubTrack('${escapeHtml(itemId)}', '${escapeHtml(sId)}', '${escapeHtml(tk)}', ${!isDis})" title="${isDis ? 'Enable (+)' : 'Hide (-)'}">
              <i class="fa-solid ${isDis ? 'fa-plus' : 'fa-minus'}"></i>
            </button>
          </div>
        `;
      }).join('');
    }
    listEl.innerHTML = html;
  } catch (e) {
    listEl.innerHTML = '';
  }
}

async function renameSubtitleTrack(itemId, subjectId, trackKey, isCustom, newName) {
  if (!newName || !newName.trim()) return;
  await authFetch(`${API_BASE}/api/admin/subtitles/override`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, subjectId, trackKey, isCustom, rename: newName.trim() })
  });
  showToast(`Renamed subtitle to "${newName.trim()}"!`, 'success');
  await loadCustomSubtitlesList(itemId, subjectId);
}

async function toggleAutoSubTrack(itemId, subjectId, trackKey, disabled) {
  await authFetch(`${API_BASE}/api/admin/subtitles/override`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, subjectId, trackKey, isCustom: false, disabled })
  });
  showToast(disabled ? 'Subtitle hidden from App (-)' : 'Subtitle enabled in App (+)', 'info');
  await loadCustomSubtitlesList(itemId, subjectId);
}

window.renameSubtitleTrack = renameSubtitleTrack;
window.toggleAutoSubTrack = toggleAutoSubTrack;

async function triggerAiBsubTranslate(btn, itemId, subjectId, subId, url, season, episode) {
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Translating...';
  }
  try {
    showToast('🤖 AI BSub অনুবাদ চলছে... অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন।', 'info', 4000);
    const res = await authFetch(`${API_BASE}/api/admin/subtitles/ai-bsub`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId,
        subjectId,
        subId,
        url,
        season: parseInt(season, 10) || 0,
        episode: parseInt(episode, 10) || 0,
        label: 'Bangla (AI BSub)'
      })
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Translation failed');
    showToast(data.message || '🤖 AI BSub translated & saved to Cloud for all users!', 'success', 5000);
    await loadCustomSubtitlesList(itemId, subjectId);
  } catch (err) {
    showToast('AI BSub error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || '🤖 AI BSub';
    }
  }
}
window.triggerAiBsubTranslate = triggerAiBsubTranslate;

async function triggerAiBsubAllUploaded(btn, itemId, subjectId, season) {
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Translating All...';
  }
  try {
    showToast('🤖 সব আপলোড করা এপিসোড একসাথে AI BSub অনুবাদ চলছে... একটু অপেক্ষা করুন।', 'info', 6000);
    const res = await authFetch(`${API_BASE}/api/admin/subtitles/ai-bsub-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId,
        subjectId,
        season: parseInt(season, 10) || 0,
        label: 'Bangla (AI BSub)'
      })
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Batch AI BSub failed');
    showToast(data.message || `🎉 ${data.translatedCount}টি এপিসোডের AI BSub Cloud-এ সেভ হয়েছে!`, 'success', 6000);
    await loadCustomSubtitlesList(itemId, subjectId);
  } catch (err) {
    showToast('AI BSub All error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || '🤖 AI BSub ALL Episodes';
    }
  }
}
window.triggerAiBsubAllUploaded = triggerAiBsubAllUploaded;

async function deleteCustomSub(itemId, subId) {
  await authFetch(`${API_BASE}/api/admin/subtitles/${encodeURIComponent(itemId)}/${encodeURIComponent(subId)}`, { method: 'DELETE' });
  await loadCustomSubtitlesList(itemId);
  showToast('Subtitle removed', 'info');
}

async function submitCustomSubtitleUpload() {
  const itemId = document.getElementById('csub-item-id').value;
  const subjectId = document.getElementById('csub-subject-id').value;
  const isSeries = document.getElementById('csub-is-series')?.value === 'true';
  const label = document.getElementById('csub-label').value.trim() || 'Bangla (FOBS Special)';
  const season = parseInt(document.getElementById('csub-season').value, 10) || 0;
  const episode = parseInt(document.getElementById('csub-episode').value, 10) || 0;
  const fileInput = document.getElementById('csub-file');
  const file = fileInput?.files?.[0];
  if (!file) {
    showToast('Please select a .srt, .vtt, or .zip subtitle file first', 'warning');
    return;
  }

  const btn = document.getElementById('btn-submit-csub');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...'; }

  try {
    const isZip = file.name.toLowerCase().endsWith('.zip');
    if (isZip) {
      const zipBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read ZIP file'));
        reader.readAsDataURL(file);
      });
      const res = await authFetch(`${API_BASE}/api/admin/subtitles/upload-zip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, subjectId, defaultSeason: season || 1, defaultEpisode: episode, label, zipBase64, isSeries })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'ZIP upload failed');
      showToast(`Extracted & saved ${data.count} subtitle(s) from ZIP!`, 'success');
    } else {
      const content = await file.text();
      const res = await authFetch(`${API_BASE}/api/admin/subtitles/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, subjectId, season, episode, label, filename: file.name, content })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Upload failed');
      showToast(`Subtitle "${label}" uploaded & live in App!`, 'success');
    }
    fileInput.value = '';
    await loadCustomSubtitlesList(itemId);
  } catch (err) {
    showToast('Upload error: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-upload"></i> Upload &amp; Save'; }
  }
}

function openSubsourceImportModal(itemId, subjectId, title, type) {
  document.getElementById('ssub-item-id').value = itemId;
  document.getElementById('ssub-subject-id').value = subjectId || '';
  document.getElementById('ssub-is-series').value = type === 'series' ? 'true' : 'false';
  document.getElementById('ssub-item-title').textContent = title || itemId;
  document.getElementById('ssub-url').value = '';
  if (document.getElementById('ssub-translator')) document.getElementById('ssub-translator').value = '';
  if (document.getElementById('ssub-translator-chips')) document.getElementById('ssub-translator-chips').innerHTML = '';
  document.getElementById('ssub-result-box').innerHTML = '';
  openModal('subsource-import-modal');
}

async function loadSubsourceTranslators() {
  const url = document.getElementById('ssub-url')?.value.trim();
  const chipsEl = document.getElementById('ssub-translator-chips');
  if (!url) {
    showToast('Please paste a SubSource link first', 'warning');
    return;
  }
  if (chipsEl) chipsEl.innerHTML = '<span style="font-size:11px; color:#38bdf8;"><i class="fa-solid fa-spinner fa-spin"></i> Checking translators...</span>';
  try {
    const res = await authFetch(`${API_BASE}/api/admin/subtitles/subsource-translators?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    const list = data.translators || [];
    if (!chipsEl) return;
    if (list.length === 0) {
      chipsEl.innerHTML = '<span style="font-size:11px; color:#94a3b8;">No translator metadata found.</span>';
      return;
    }
    chipsEl.innerHTML = list.map(t => `
      <button type="button" class="btn-tab" style="padding:3px 9px; font-size:11px;" onclick="document.getElementById('ssub-translator').value='${escapeHtml(t.name)}'">
        <i class="fa-solid fa-user-pen"></i> ${escapeHtml(t.name)} (${t.count})
      </button>
    `).join('');
  } catch (e) {
    if (chipsEl) chipsEl.innerHTML = '';
  }
}

async function submitSubsourceImport() {
  const itemId = document.getElementById('ssub-item-id').value;
  const subjectId = document.getElementById('ssub-subject-id').value;
  const isSeries = document.getElementById('ssub-is-series').value === 'true';
  const subsourceUrl = document.getElementById('ssub-url').value.trim();
  const translator = document.getElementById('ssub-translator')?.value.trim() || '';
  const label = document.getElementById('ssub-label').value.trim() || 'Bangla (SubSource)';
  const resBox = document.getElementById('ssub-result-box');

  if (!subsourceUrl) {
    showToast('Please paste a SubSource series or subtitle URL', 'warning');
    return;
  }

  const btn = document.getElementById('btn-submit-ssub');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting BSub...'; }
  if (resBox) resBox.innerHTML = '<span style="color:#38bdf8;">Fetching Bengali subtitles from SubSource &amp; matching episodes...</span>';

  try {
    const res = await authFetch(`${API_BASE}/api/admin/subtitles/subsource-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, subjectId, subsourceUrl, translator, label, isSeries })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Extraction failed');
    if (resBox) {
      resBox.innerHTML = `<i class="fa-solid fa-circle-check"></i> Successfully imported <strong>${data.count}</strong> unique episode subtitle(s) as "${escapeHtml(label)}"!`;
    }
    showToast(`Imported ${data.count} BSub track(s) from SubSource!`, 'success');
  } catch (err) {
    if (resBox) resBox.innerHTML = `<span style="color:#ef4444;">Error: ${escapeHtml(err.message)}</span>`;
    showToast('SubSource import failed: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extract &amp; Add All Episodes'; }
  }
}

window.openSubsourceImportModal = openSubsourceImportModal;
window.loadSubsourceTranslators = loadSubsourceTranslators;
window.submitSubsourceImport = submitSubsourceImport;

window.loadSpecialSections = loadSpecialSections;
window.setSpecialViewFilter = setSpecialViewFilter;
window.updateSpecialItemBadge = updateSpecialItemBadge;
window.searchSpecialCandidate = searchSpecialCandidate;
window.addSpecialItem = addSpecialItem;
window.removeSpecialItem = removeSpecialItem;
window.moveSpecialItem = moveSpecialItem;
window.saveSpecialSection = saveSpecialSection;
window.openCustomSubUploadModal = openCustomSubUploadModal;
window.deleteCustomSub = deleteCustomSub;
window.submitCustomSubtitleUpload = submitCustomSubtitleUpload;

// ============================================================
// HDHUB4U TV (hdplay4u.tv) LIVE FEED & LINK EXTRACTOR ENGINE
// ============================================================
state.hdhubRawItems = [];
state.hdhubFilteredItems = [];
state.hdhubCurrentFeed = 'latest';
state.hdhubSelectedAudio = 'all';
let currentHdhubExtractedItem = null;
let currentHdhubCustomizeItem = null;

function computeCategoryFromIndustry(industry, isSeries, isHindi) {
  const ind = industry || 'Hollywood';
  if (isSeries) {
    if (ind === 'Korean') return isHindi ? 'Korean (Dubbed) Series' : 'Korean Series';
    if (ind === 'Japanese') return isHindi ? 'Japanese (Dubbed) Series' : 'Japanese Series';
    if (ind === 'Chinese') return isHindi ? 'Chinese (Dubbed) Series' : 'Chinese Drama';
    if (ind === 'Thai') return isHindi ? 'Thai (Dubbed) Series' : 'Thai Series';
    if (ind === 'Turkish') return isHindi ? 'Turkish Drama' : 'Turkish Series';
    if (ind === 'Anime') return isHindi ? 'Anime Series (Hindi Dub)' : 'Anime';
    if (ind === 'Bollywood') return 'Bollywood Series';
    if (ind === 'South Indian') return 'South Indian Series';
    if (ind === 'Bengali') return isHindi ? 'Bengali (Dubbed) Series' : 'Bengali Series';
    if (ind === 'Hollywood') return isHindi ? 'Hollywood (Dubbed) Series' : 'Hollywood Series';
    return isHindi ? `${ind} (Dubbed) Series` : `${ind} Series`;
  }
  if (ind === 'Korean') return isHindi ? 'Korean (Dubbed) Movies' : 'Korean Movie';
  if (ind === 'Japanese') return isHindi ? 'Japanese (Dubbed) Movies' : 'Japanese Movies';
  if (ind === 'Chinese') return isHindi ? 'Chinese (Dubbed) Movies' : 'Chinese Movies';
  if (ind === 'Thai') return isHindi ? 'Thai (Dubbed) Movies' : 'Thai Movies';
  if (ind === 'Turkish') return isHindi ? 'Turkish Movies (Hindi)' : 'Turkish Movies';
  if (ind === 'Anime') return isHindi ? 'Anime Movies (Hindi Dub)' : 'Anime Movies';
  if (ind === 'Bollywood') return 'Bollywood Movies';
  if (ind === 'South Indian') return 'South (Dubbed) Movies';
  if (ind === 'Bengali') return 'Bengali';
  if (ind === 'Hollywood') return isHindi ? 'Hollywood (Dubbed) Movies' : 'Hollywood Movies';
  return isHindi ? `${ind} (Dubbed) Movies` : `${ind} Movies`;
}

async function loadHdhub4uFeed(filter = null, force = false, btnEl = null) {
  const activeFilter = filter || state.hdhubCurrentFeed || 'latest';
  state.hdhubCurrentFeed = activeFilter;

  document.querySelectorAll('.hdhub-feed-tab').forEach(b => {
    b.classList.remove('active');
    if (btnEl && b === btnEl) b.classList.add('active');
    else if (!btnEl && (b.getAttribute('onclick') || '').includes(`'${activeFilter}'`)) b.classList.add('active');
  });

  const searchInp = document.getElementById('hdhub-search-input');
  if (searchInp && filter) searchInp.value = '';

  const grid = document.getElementById('hdhub4u-feed-grid');
  if (!grid) return;
  grid.innerHTML = `
    <div style="grid-column: 1/-1; text-align: center; padding: 60px 20px;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: #fb923c; margin-bottom: 12px;"></i>
      <div style="font-size: 15px; font-weight: 600; color: #fff;">Fetching Latest Movies &amp; Web Series from HDHub4u TV...</div>
      <div style="font-size: 12.5px; color: #94a3b8; margin-top: 4px;">Loading posters, multi-audio tags &amp; checking duplicates against FOBS TV</div>
    </div>
  `;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/feed?filter=${encodeURIComponent(activeFilter)}&pages=3${force ? '&refresh=true' : ''}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load HDHub4u TV feed');

    state.hdhubRawItems = data.items || [];
    const cntAll = document.getElementById('hdhub-count-all');
    const cntHi = document.getElementById('hdhub-count-hindi');
    const cntOrig = document.getElementById('hdhub-count-original');
    const navBadge = document.getElementById('badge-hdhub4u-count');
    if (cntAll) cntAll.textContent = String(data.counts?.all ?? state.hdhubRawItems.length);
    if (cntHi) cntHi.textContent = String(data.counts?.hindi ?? 0);
    if (cntOrig) cntOrig.textContent = String(data.counts?.original ?? 0);
    if (navBadge) {
      const unimp = state.hdhubRawItems.filter(i => !i.alreadyImported).length;
      navBadge.textContent = unimp > 0 ? `${unimp} New` : 'Synced';
    }
    applyHdhubFeedFilters();
  } catch (err) {
    grid.innerHTML = `<div class="empty-state error-text">Failed to load HDHub4u TV feed: ${escapeHtml(err.message)}</div>`;
  }
}

async function searchHdhub4uFeed() {
  const q = (document.getElementById('hdhub-search-input')?.value || '').trim();
  if (!q) {
    loadHdhub4uFeed(state.hdhubCurrentFeed || 'latest');
    return;
  }
  const grid = document.getElementById('hdhub4u-feed-grid');
  if (!grid) return;
  grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:24px; color:#fb923c; margin-bottom:10px; display:block;"></i>Searching HDHub4u TV for "${escapeHtml(q)}"...</div>`;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Search failed');
    state.hdhubRawItems = data.items || [];
    const cntAll = document.getElementById('hdhub-count-all');
    const cntHi = document.getElementById('hdhub-count-hindi');
    const cntOrig = document.getElementById('hdhub-count-original');
    if (cntAll) cntAll.textContent = String(state.hdhubRawItems.length);
    if (cntHi) cntHi.textContent = String(state.hdhubRawItems.filter(i => i.hasHindi || i.isHindi).length);
    if (cntOrig) cntOrig.textContent = String(state.hdhubRawItems.filter(i => !i.hasHindi && !i.isHindi).length);
    applyHdhubFeedFilters();
  } catch (err) {
    grid.innerHTML = `<div class="empty-state error-text">Search failed: ${escapeHtml(err.message)}</div>`;
  }
}

function selectHdhubAudio(audio, btnEl) {
  state.hdhubSelectedAudio = audio || 'all';
  document.querySelectorAll('.hdhub-audio-tab').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  applyHdhubFeedFilters();
}

function applyHdhubFeedFilters() {
  const audio = state.hdhubSelectedAudio || 'all';
  const typeFilter = document.getElementById('hdhub-filter-type')?.value || 'all';
  const indFilter = document.getElementById('hdhub-filter-industry')?.value || 'all';
  const stFilter = document.getElementById('hdhub-filter-status')?.value || 'all';
  const kw = (document.getElementById('hdhub-filter-text')?.value || '').trim().toLowerCase();

  let list = Array.isArray(state.hdhubRawItems) ? [...state.hdhubRawItems] : [];

  if (audio === 'hindi') list = list.filter(i => i.hasHindi || i.isHindi);
  else if (audio === 'original') list = list.filter(i => !i.hasHindi && !i.isHindi);

  if (typeFilter !== 'all') list = list.filter(i => i.type === typeFilter);
  if (indFilter !== 'all') list = list.filter(i => (i.industry || '').toLowerCase() === indFilter.toLowerCase());
  if (stFilter === 'unimported') list = list.filter(i => !i.alreadyImported);
  else if (stFilter === 'imported') list = list.filter(i => !!i.alreadyImported);

  if (kw) {
    list = list.filter(i => `${i.title} ${i.genre} ${i.imdbId} ${i.industry} ${i.audioSummary}`.toLowerCase().includes(kw));
  }

  state.hdhubFilteredItems = list;
  const shownEl = document.getElementById('hdhub-count-shown');
  const totalEl = document.getElementById('hdhub-count-total');
  if (shownEl) shownEl.textContent = String(list.length);
  if (totalEl) totalEl.textContent = String((state.hdhubRawItems || []).length);

  renderHdhubFeedGrid(list);
}

function renderHdhubFeedGrid(items) {
  const grid = document.getElementById('hdhub4u-feed-grid');
  if (!grid) return;
  if (!items || items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-film" style="font-size:28px; color:var(--text-dim); margin-bottom:10px; display:block;"></i>No HDHub4u TV items match the current filters.<br><button type="button" class="btn-secondary" style="margin-top:12px;" onclick="loadHdhub4uFeed('latest', true)"><i class="fa-solid fa-rotate"></i> Reload Latest Feed</button></div>`;
    return;
  }

  grid.innerHTML = items.map((item, idx) => {
    const isSeries = item.type === 'series';
    const audioBadge = item.isHindi
      ? `<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> ${item.isMultiAudio ? 'Hindi + Multi' : 'Hindi'}</span>`
      : `<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> Original</span>`;
    const typeBadge = `<span class="card-badge-top-right"><i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? (item.seriesBadge || 'Series') : 'Movie'}</span>`;
    const resBadge = `<span class="card-badge-rating" style="color:#00f2fe;"><i class="fa-solid fa-circle-play"></i> 1080p</span>`;
    const subInfo = [item.year || '2026', item.industry || 'Hollywood', item.audioSummary].filter(Boolean).join(' • ');

    const btnHtml = item.alreadyImported
      ? `<div class="importer-card-imported-bar" style="margin-top:8px;">
          <span class="badge-already-imported"><i class="fa-solid fa-circle-check"></i> Imported</span>
          <button type="button" class="btn-importer-update" onclick="event.stopPropagation(); openHdhubAutoImportModal(${idx})" title="Auto-detect &amp; Update seasons/episodes">
            <i class="fa-solid fa-arrows-rotate"></i> Update
          </button>
        </div>`
      : `<div style="display:flex; gap:6px; margin-top:8px;">
          <button type="button" class="btn-primary glow importer-card-btn" style="flex:1; margin-top:0;" onclick="event.stopPropagation(); openHdhubAutoImportModal(${idx})">
            <i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import
          </button>
        </div>`;

    return `
      <div class="importer-card" onclick="openHdhubAutoImportModal(${idx})" style="position:relative; cursor:pointer;">
        <div class="importer-card-poster-wrap">
          <img src="${escapeHtml(item.poster || '/assets/fobs_logo.png')}" referrerpolicy="no-referrer" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${audioBadge}
          ${typeBadge}
          ${resBadge}
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub" style="font-size:11px; color:#94a3b8;">${escapeHtml(subInfo)}</div>
          <div style="font-size:10.5px; color:#38bdf8; margin-top:2px;">${escapeHtml(item.category || '')} • ${escapeHtml(item.imdbId || '')}</div>
          ${btnHtml}
        </div>
      </div>
    `;
  }).join('');
}

async function quickImportHdhubFeedItem(idx, btnEl) {
  const item = state.hdhubFilteredItems?.[idx];
  if (!item) return;
  const origHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing...';
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Import failed');
    item.alreadyImported = true;
    const rawMatch = (state.hdhubRawItems || []).find(r => r.id === item.id || r.imdbId === item.imdbId);
    if (rawMatch) rawMatch.alreadyImported = true;
    showToast(`✅ "${data.item?.title || item.title}" imported cleanly to FOBS TV!`, 'success', 4500);
    renderHdhubFeedGrid(state.hdhubFilteredItems);
    if (typeof loadMovies === 'function') loadMovies();
    if (typeof loadSeries === 'function') loadSeries();
    if (typeof loadDashboardData === 'function') loadDashboardData();
  } catch (err) {
    showToast(`Import failed: ${err.message}`, 'error', 4500);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = origHtml || '<i class="fa-solid fa-wand-magic-sparkles"></i> Retry';
    }
  }
}

function handleHdhubExtractorInput(val) {
  const clearBtn = document.getElementById('btn-clear-hdhub-link');
  if (clearBtn) clearBtn.style.display = (val && val.trim().length > 0) ? 'block' : 'none';
}

function clearHdhubLinkExtractor() {
  const inp = document.getElementById('hdhub-link-input');
  if (inp) inp.value = '';
  const clearBtn = document.getElementById('btn-clear-hdhub-link');
  if (clearBtn) clearBtn.style.display = 'none';
  const box = document.getElementById('hdhub-extract-preview-container');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  currentHdhubExtractedItem = null;
}

async function handleHdhubLinkExtract() {
  const inp = document.getElementById('hdhub-link-input');
  const rawInput = (inp ? inp.value : '').trim();
  if (!rawInput) {
    showToast('Please paste an hdplay4u.tv link or IMDb ID (e.g. tt0892769)', 'warning');
    return;
  }
  const btnEl = document.getElementById('btn-extract-hdhub-link');
  const box = document.getElementById('hdhub-extract-preview-container');
  if (!box) return;

  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting...'; }
  box.style.display = 'block';
  box.innerHTML = `
    <div class="extractor-loading-state">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 26px; color: #38bdf8;"></i>
      <div>
        <div style="font-weight: 600; font-size: 14px; color: #f8fafc; margin-bottom: 4px;">Resolving HDHub4u TV Stream &amp; Seasons...</div>
        <div style="font-size: 12px; color: var(--text-muted, #94a3b8);">Unsealing 1080p multi-audio HLS stream &amp; detecting all episodes...</div>
      </div>
    </div>
  `;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/extract-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: rawInput })
    });
    const data = await res.json();
    if (!data || !data.success || !data.item) throw new Error(data?.error || 'Failed to extract HDHub4u TV link');

    currentHdhubExtractedItem = data.item;
    renderHdhubExtractPreview(data.item);
    showToast(`Extracted: "${data.item.title}" (${data.item.year})`, 'success');
  } catch (err) {
    box.innerHTML = `
      <div class="extractor-error-state">
        <i class="fa-solid fa-circle-exclamation" style="font-size: 22px; color: #ef4444;"></i>
        <div>
          <div style="font-weight: 600; font-size: 13.5px; color: #fca5a5;">Extraction Failed</div>
          <div style="font-size: 12px; color: var(--text-dim, #94a3b8); margin-top: 2px;">${escapeHtml(err.message)}</div>
        </div>
      </div>
    `;
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extract &amp; Preview'; }
  }
}

function renderHdhubExtractPreview(item) {
  const box = document.getElementById('hdhub-extract-preview-container');
  if (!box || !item) return;

  const isSeries = item.type === 'series';
  const posterUrl = item.poster || '/assets/fobs_logo.png';
  const typeBadge = `<span class="card-badge-top-right"><i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? `${item.seasonsCount || 1}S • ${item.episodesCount || 1} Ep` : 'Movie'}</span>`;
  const audioBadge = item.isHindi
    ? `<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> Hindi Dubbed</span>`
    : `<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> Original Audio</span>`;
  const resBadge = `<span class="card-badge-top-left" style="top: auto; bottom: 8px; left: 8px; background: rgba(0,242,254,0.25); color: #00f2fe; border: 1px solid rgba(0,242,254,0.5);"><i class="fa-solid fa-circle-play"></i> 1080p HLS</span>`;

  const subLine = [item.year || '2026', item.industry || 'Hollywood', item.category].filter(Boolean).join(' • ');
  const btnHtml = item.alreadyImported
    ? `<div class="importer-card-imported-bar">
        <span class="badge-already-imported"><i class="fa-solid fa-check-double"></i> Already Imported</span>
        <button type="button" class="btn-primary glow" id="btn-hdhub-quick-import" onclick="quickImportHdhubExtracted()" style="padding: 5px 12px; font-size: 11px;">
          <i class="fa-solid fa-rotate"></i> Re-Import
        </button>
      </div>`
    : `<button type="button" class="btn-primary glow importer-card-btn" id="btn-hdhub-quick-import" onclick="quickImportHdhubExtracted()" style="margin-top: 10px;">
        <i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import
      </button>`;

  box.innerHTML = `
    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 10px 0;">
      <div style="font-size: 12px; color: #38bdf8; font-weight: 700; margin-bottom: 12px; display: inline-flex; align-items: center; gap: 7px; background: rgba(0, 242, 254, 0.08); padding: 5px 14px; border-radius: 20px; border: 1px solid rgba(0, 242, 254, 0.25);">
        <i class="fa-solid fa-circle-check" style="color: #10b981;"></i> HDHub4u TV Extracted &bull; Tracks: ${escapeHtml(item.audioSummary || '1080p HLS')}
      </div>
      <div class="importer-card" style="width: 260px; box-shadow: 0 10px 30px rgba(0,0,0,0.65); border: 1.5px solid rgba(56, 189, 248, 0.45); background: rgba(15, 23, 42, 0.95); position: relative; overflow: hidden;">
        <div class="importer-card-poster-wrap">
          <img src="${escapeHtml(posterUrl)}" loading="lazy" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${audioBadge}
          ${typeBadge}
          ${resBadge}
        </div>
        <div class="importer-card-info" style="padding: 12px;">
          <div class="importer-card-title" title="${escapeHtml(item.title)}" style="font-size: 14px; font-weight: 700;">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub" style="font-size: 11px; color: #94a3b8; margin-bottom: 6px;">${escapeHtml(subLine)}</div>
          ${isSeries && Array.isArray(item.seasons) && item.seasons.length > 0 ? `
            <div style="font-size: 10.5px; color: #38bdf8; background: rgba(56,189,248,0.08); border: 1px solid rgba(56,189,248,0.22); border-radius: 6px; padding: 5px 8px; margin-bottom: 6px;">
              <strong>Seasons (${item.seasons.length}):</strong> ${item.seasons.map(s => `S${s.seasonNumber || s.season} (${(s.episodes || []).length} Ep)`).join(' • ')}
            </div>
          ` : ''}
          ${Array.isArray(item.qualities) && item.qualities.length > 0 ? `
            <div style="font-size: 10px; color: #cbd5e1; margin-bottom: 6px;">
              <strong>Qualities:</strong> ${escapeHtml(item.qualities.join(' • '))}
            </div>
          ` : ''}
          <div style="display: flex; gap: 6px; margin: 8px 0;">
            <button type="button" onclick="toggleHdhubExtractedHindi(true)" style="flex: 1; padding: 5px 6px; font-size: 10.5px; font-weight: 700; border-radius: 6px; border: 1px solid ${item.isHindi ? '#ff7a00' : 'rgba(255,255,255,0.15)'}; background: ${item.isHindi ? 'linear-gradient(135deg, #ff7a00, #ff3d00)' : 'rgba(255,255,255,0.06)'}; color: #fff; cursor: pointer;">
              <i class="fa-solid fa-volume-high"></i> Hindi Dub
            </button>
            <button type="button" onclick="toggleHdhubExtractedHindi(false)" style="flex: 1; padding: 5px 6px; font-size: 10.5px; font-weight: 700; border-radius: 6px; border: 1px solid ${!item.isHindi ? '#00f2fe' : 'rgba(255,255,255,0.15)'}; background: ${!item.isHindi ? 'rgba(0,242,254,0.2)' : 'rgba(255,255,255,0.06)'}; color: ${!item.isHindi ? '#00f2fe' : '#94a3b8'}; cursor: pointer;">
              <i class="fa-solid fa-headphones"></i> Original
            </button>
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px; margin: 8px 0; background: rgba(255,255,255,0.03); padding: 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:11px; color:#4ade80; cursor:pointer; font-weight:600;">
              <span><i class="fa-solid fa-closed-captioning"></i> Bangla Subtitle</span>
              <input type="checkbox" ${item.addToBanglaSubtitle ? 'checked' : ''} onchange="if(currentHdhubExtractedItem) currentHdhubExtractedItem.addToBanglaSubtitle = this.checked;" style="accent-color:#22c55e; width:15px; height:15px; cursor:pointer;">
            </label>
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:11px; color:#fbbf24; cursor:pointer; font-weight:600;">
              <span><i class="fa-solid fa-gem"></i> FOBS Team Special</span>
              <input type="checkbox" ${item.addToFobsSpecial ? 'checked' : ''} onchange="if(currentHdhubExtractedItem) currentHdhubExtractedItem.addToFobsSpecial = this.checked;" style="accent-color:#f59e0b; width:15px; height:15px; cursor:pointer;">
            </label>
          </div>
          ${btnHtml}
          <div style="display: flex; gap: 6px; margin-top: 8px;">
            <button type="button" class="btn-secondary" onclick="openHdhubCustomizeModal(currentHdhubExtractedItem, 'extractor')" style="flex: 1; padding: 6px 0; font-size: 11px; border-radius: 8px;">
              <i class="fa-solid fa-sliders"></i> Edit Details
            </button>
            <button type="button" class="btn-ghost" onclick="clearHdhubLinkExtractor()" title="Dismiss" style="padding: 6px 10px; font-size: 11px; border-radius: 8px;">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

window.toggleHdhubExtractedHindi = function (isH) {
  if (!currentHdhubExtractedItem) return;
  currentHdhubExtractedItem.isHindi = isH;
  const cleanBase = (currentHdhubExtractedItem.cleanTitle || currentHdhubExtractedItem.title || '').replace(/\s*\[hindi\]/gi, '').trim();
  const isBolly = currentHdhubExtractedItem.industry === 'Bollywood';
  currentHdhubExtractedItem.title = (isH && !isBolly) ? `${cleanBase} [Hindi]` : cleanBase;
  currentHdhubExtractedItem.category = computeCategoryFromIndustry(
    currentHdhubExtractedItem.industry,
    currentHdhubExtractedItem.type === 'series',
    isH
  );
  renderHdhubExtractPreview(currentHdhubExtractedItem);
};

async function quickImportHdhubExtracted() {
  if (!currentHdhubExtractedItem) return;
  const btn = document.getElementById('btn-hdhub-quick-import');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing...'; }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentHdhubExtractedItem)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Import failed');
    currentHdhubExtractedItem.alreadyImported = true;
    showToast(`✅ "${data.item?.title || currentHdhubExtractedItem.title}" imported into FOBS TV!`, 'success', 5000);
    if (btn) {
      btn.className = 'btn-success glow';
      btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Successfully Imported!';
    }
    if (typeof loadMovies === 'function') loadMovies();
    if (typeof loadSeries === 'function') loadSeries();
    if (typeof loadDashboardData === 'function') loadDashboardData();
  } catch (err) {
    showToast(`Import error: ${err.message}`, 'error', 4500);
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-bolt-lightning"></i> Retry 1-Click Import'; }
  }
}

function populateHdhubCustomizeFields(item) {
  if (!item) return;
  document.getElementById('hdhub-cust-title').value = item.title || '';
  const posterEl = document.getElementById('hdhub-cust-poster-img');
  if (posterEl) posterEl.src = item.poster || '/assets/fobs_logo.png';
  const indSel = document.getElementById('hdhub-cust-industry');
  if (indSel && item.industry) {
    ensureIndustryOption?.('hdhub-cust-industry', item.industry);
    indSel.value = item.industry;
  }
  document.getElementById('hdhub-cust-ishindi').checked = !!item.isHindi;
  document.getElementById('hdhub-cust-category').value = item.category || computeCategoryFromIndustry(item.industry, item.type === 'series', !!item.isHindi);
  document.getElementById('hdhub-cust-bsub').checked = !!item.addToBanglaSubtitle;
  document.getElementById('hdhub-cust-special').checked = !!item.addToFobsSpecial;
  document.getElementById('hdhub-cust-featured').checked = !!item.isFeatured;

  const pillsEl = document.getElementById('hdhub-cust-meta-pills');
  if (pillsEl) {
    const quals = (Array.isArray(item.qualities) && item.qualities.length > 0) ? item.qualities.join(' • ') : 'HLS Auto';
    const audios = (Array.isArray(item.audioTracks) && item.audioTracks.length > 0)
      ? item.audioTracks.join(' • ')
      : (item.audioSummary || (item.isHindi ? 'Hindi' : 'Original'));
    pillsEl.innerHTML = `
      <span style="padding:3px 8px; border-radius:6px; background:rgba(56,189,248,0.14); color:#38bdf8; border:1px solid rgba(56,189,248,0.3); font-weight:600;">${escapeHtml(item.type === 'series' ? 'Web Series' : 'Movie')} • ${escapeHtml(item.year || '2026')}</span>
      <span style="padding:3px 8px; border-radius:6px; background:rgba(249,115,22,0.14); color:#fb923c; border:1px solid rgba(249,115,22,0.3); font-weight:600;"><i class="fa-solid fa-volume-high"></i> ${escapeHtml(audios)}</span>
      <span style="padding:3px 8px; border-radius:6px; background:rgba(16,185,129,0.14); color:#34d399; border:1px solid rgba(16,185,129,0.3); font-weight:600;"><i class="fa-solid fa-film"></i> ${escapeHtml(quals)}</span>
    `;
  }

  const seasonWrap = document.getElementById('hdhub-cust-season-wrap');
  const seasonSel = document.getElementById('hdhub-cust-season-select');
  if (seasonWrap && seasonSel) {
    if (item.type === 'series' && Array.isArray(item.seasons) && item.seasons.length > 0) {
      seasonWrap.style.display = 'block';
      const totalEps = item.seasons.reduce((sum, s) => sum + ((s.episodes || []).length), 0);
      seasonSel.innerHTML = `
        <option value="all">🌟 All Seasons (${item.seasons.length} Seasons • ${totalEps} Episodes)</option>
        ${item.seasons.map(s => {
          const sn = s.seasonNumber || s.season || 1;
          const cnt = (s.episodes || []).length;
          return `<option value="${sn}">Season ${sn} (${cnt} Episodes)</option>`;
        }).join('')}
      `;
      renderHdhubCustEpisodesPreview();
    } else {
      seasonWrap.style.display = 'none';
      seasonSel.innerHTML = '';
    }
  }
}

function renderHdhubCustEpisodesPreview() {
  const box = document.getElementById('hdhub-cust-episodes-preview');
  const seasonSel = document.getElementById('hdhub-cust-season-select');
  const item = currentHdhubCustomizeItem?.item;
  if (!box || !item || !Array.isArray(item.seasons)) return;

  const picked = seasonSel ? seasonSel.value : 'all';
  const targetSeasons = picked === 'all'
    ? item.seasons
    : item.seasons.filter(s => String(s.seasonNumber || s.season) === String(picked));

  const flatEps = [];
  targetSeasons.forEach(s => {
    const sn = s.seasonNumber || s.season || 1;
    (s.episodes || []).forEach(ep => {
      flatEps.push({ sn, epNum: ep.episode || ep.episodeNumber || 1, title: ep.title || `Episode ${ep.episode || 1}`, dur: ep.duration || '' });
    });
  });

  box.innerHTML = flatEps.map(e => `
    <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:6px 10px; font-size:11.5px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
      <span style="color:#f8fafc; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
        <span style="color:#fb923c;">S${String(e.sn).padStart(2, '0')}E${String(e.epNum).padStart(2, '0')}</span> ${escapeHtml(e.title)}
      </span>
      ${e.dur ? `<span style="color:#94a3b8; font-size:10.5px; flex-shrink:0;">${escapeHtml(e.dur)}</span>` : ''}
    </div>
  `).join('');
}

async function openHdhubAutoImportModal(idx) {
  const feedItem = state.hdhubFilteredItems?.[idx];
  if (!feedItem) return;

  currentHdhubCustomizeItem = { item: { ...feedItem }, sourceKind: 'feed', feedIndex: idx };
  populateHdhubCustomizeFields(currentHdhubCustomizeItem.item);

  const statusEl = document.getElementById('hdhub-cust-autodetect-status');
  const submitBtn = document.getElementById('btn-hdhub-cust-submit');
  if (statusEl) {
    statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#fb923c;"></i> Auto-detecting ALL seasons, episodes, audio tracks &amp; stream qualities from HDHub4u TV...';
  }
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Detecting...';
  }
  openModal('hdhub-customize-modal');

  try {
    const targetRef = feedItem.sourceUrl || feedItem.watchPath || feedItem.imdbId;
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/extract-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: targetRef })
    });
    const data = await res.json();
    if (!data || !data.success || !data.item) throw new Error(data?.error || 'Auto-detect failed');

    const fullItem = { ...feedItem, ...data.item };
    currentHdhubCustomizeItem.item = fullItem;
    populateHdhubCustomizeFields(fullItem);

    if (statusEl) {
      if (fullItem.type === 'series' && Array.isArray(fullItem.seasons) && fullItem.seasons.length > 0) {
        const totalEps = fullItem.seasons.reduce((sum, s) => sum + ((s.episodes || []).length), 0);
        const breakdown = fullItem.seasons.map(s => `S${s.seasonNumber || s.season}: ${(s.episodes || []).length} eps`).join(' • ');
        statusEl.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> <strong>Auto-Detected:</strong> ${fullItem.seasons.length} Season(s) (${totalEps} Episodes) &bull; ${escapeHtml(fullItem.industry)} (${escapeHtml(fullItem.category)})<br><small style="color:#94a3b8;">${escapeHtml(breakdown)}</small>`;
      } else {
        const quals = (fullItem.qualities || []).join(', ') || '1080p HLS';
        const tracks = (fullItem.audioTracks || []).join(', ') || fullItem.audioSummary || 'Audio Ready';
        statusEl.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> <strong>Auto-Detected Movie:</strong> ${escapeHtml(fullItem.industry)} (${escapeHtml(fullItem.category)}) &bull; Qualities: ${escapeHtml(quals)} &bull; Audio: ${escapeHtml(tracks)}`;
      }
    }
  } catch (err) {
    if (statusEl) {
      statusEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="color:#fbbf24;"></i> Partial metadata loaded (${escapeHtml(err.message)}). You can still review and import.`;
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-bolt-lightning"></i> Confirm &amp; Import';
    }
  }
}

function openHdhubCustomizeModal(item, sourceKind) {
  if (!item) return;
  currentHdhubCustomizeItem = { item: { ...item }, sourceKind };
  populateHdhubCustomizeFields(currentHdhubCustomizeItem.item);
  const statusEl = document.getElementById('hdhub-cust-autodetect-status');
  if (statusEl) {
    if (item.type === 'series' && Array.isArray(item.seasons) && item.seasons.length > 0) {
      const totalEps = item.seasons.reduce((sum, s) => sum + ((s.episodes || []).length), 0);
      statusEl.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> <strong>Ready to Import:</strong> ${item.seasons.length} Season(s) (${totalEps} Episodes) &bull; ${escapeHtml(item.category || '')}`;
    } else {
      statusEl.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> <strong>Ready to Import:</strong> ${escapeHtml(item.title)} (${escapeHtml(item.category || '')})`;
    }
  }
  openModal('hdhub-customize-modal');
}

function syncHdhubCustomizeCategory() {
  if (!currentHdhubCustomizeItem) return;
  const ind = document.getElementById('hdhub-cust-industry')?.value || 'Hollywood';
  const isHi = !!document.getElementById('hdhub-cust-ishindi')?.checked;
  const isSer = currentHdhubCustomizeItem.item.type === 'series';
  document.getElementById('hdhub-cust-category').value = computeCategoryFromIndustry(ind, isSer, isHi);
  const titleEl = document.getElementById('hdhub-cust-title');
  if (titleEl) {
    const clean = titleEl.value.replace(/\s*\[hindi\]/gi, '').trim();
    titleEl.value = (isHi && ind !== 'Bollywood') ? `${clean} [Hindi]` : clean;
  }
}

async function submitHdhubCustomizeImport() {
  if (!currentHdhubCustomizeItem) return;
  const { item, sourceKind } = currentHdhubCustomizeItem;
  const btn = document.getElementById('btn-hdhub-cust-submit');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing...'; }

  const seasonSel = document.getElementById('hdhub-cust-season-select');
  const pickedSeason = seasonSel ? seasonSel.value : 'all';
  let filteredSeasons = item.seasons;
  if (item.type === 'series' && Array.isArray(item.seasons) && pickedSeason && pickedSeason !== 'all') {
    filteredSeasons = item.seasons.filter(s => String(s.seasonNumber || s.season) === String(pickedSeason));
  }

  const payload = {
    ...item,
    seasons: filteredSeasons,
    title: document.getElementById('hdhub-cust-title').value.trim() || item.title,
    industry: document.getElementById('hdhub-cust-industry').value || item.industry,
    category: document.getElementById('hdhub-cust-category').value.trim() || item.category,
    isHindi: !!document.getElementById('hdhub-cust-ishindi').checked,
    addToBanglaSubtitle: !!document.getElementById('hdhub-cust-bsub').checked,
    addToFobsSpecial: !!document.getElementById('hdhub-cust-special').checked,
    isFeatured: !!document.getElementById('hdhub-cust-featured').checked
  };

  try {
    const res = await authFetch(`${API_BASE}/api/admin/hdhub4u/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Import failed');
    item.alreadyImported = true;
    const rawMatch = (state.hdhubRawItems || []).find(r => r.id === item.id || r.imdbId === item.imdbId);
    if (rawMatch) rawMatch.alreadyImported = true;
    const filteredMatch = (state.hdhubFilteredItems || []).find(r => r.id === item.id || r.imdbId === item.imdbId);
    if (filteredMatch) filteredMatch.alreadyImported = true;
    closeModal('hdhub-customize-modal');
    showToast(`✅ "${data.item?.title || payload.title}" imported to FOBS TV & saved to MongoDB!`, 'success', 4500);
    if (sourceKind === 'feed') renderHdhubFeedGrid(state.hdhubFilteredItems);
    else if (sourceKind === 'extractor' && currentHdhubExtractedItem) {
      currentHdhubExtractedItem.alreadyImported = true;
      renderHdhubExtractPreview(currentHdhubExtractedItem);
    }
    if (typeof loadMovies === 'function') loadMovies();
    if (typeof loadSeries === 'function') loadSeries();
    if (typeof loadDashboardData === 'function') loadDashboardData();
  } catch (err) {
    showToast(`Import error: ${err.message}`, 'error', 4500);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-bolt-lightning"></i> Import Now'; }
  }
}

window.loadHdhub4uFeed = loadHdhub4uFeed;
window.searchHdhub4uFeed = searchHdhub4uFeed;
window.selectHdhubAudio = selectHdhubAudio;
window.applyHdhubFeedFilters = applyHdhubFeedFilters;
window.quickImportHdhubFeedItem = quickImportHdhubFeedItem;
window.handleHdhubExtractorInput = handleHdhubExtractorInput;
window.clearHdhubLinkExtractor = clearHdhubLinkExtractor;
window.handleHdhubLinkExtract = handleHdhubLinkExtract;
window.quickImportHdhubExtracted = quickImportHdhubExtracted;
window.openHdhubAutoImportModal = openHdhubAutoImportModal;
window.renderHdhubCustEpisodesPreview = renderHdhubCustEpisodesPreview;
window.openHdhubCustomizeModal = openHdhubCustomizeModal;
window.syncHdhubCustomizeCategory = syncHdhubCustomizeCategory;
window.submitHdhubCustomizeImport = submitHdhubCustomizeImport;

async function loadSurpriseClicks() {
  const tbody = document.getElementById('surprise-clicks-tbody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center">Loading Surprise click logs...</td></tr>';
  try {
    const res = await authFetch(`${API_BASE}/api/admin/surprise-clicks`);
    const data = await res.json();
    state.surpriseClicks = data.clicks || [];
    const totalEl = document.getElementById('surprise-total-count');
    const todayEl = document.getElementById('surprise-today-count');
    const uniqEl = document.getElementById('surprise-unique-count');
    const badgeEl = document.getElementById('badge-surprise-clicks');
    if (totalEl) totalEl.textContent = data.totalClicks ?? state.surpriseClicks.length;
    if (todayEl) todayEl.textContent = data.todayClicks ?? 0;
    if (uniqEl) uniqEl.textContent = data.uniqueUsers ?? 0;
    if (badgeEl) badgeEl.textContent = data.totalClicks ?? state.surpriseClicks.length;
    renderSurpriseClicksTable(state.surpriseClicks);
  } catch (err) {
    if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center error-text">Failed to load Surprise clicks.</td></tr>';
  }
}

function renderSurpriseClicksTable(list) {
  const tbody = document.getElementById('surprise-clicks-tbody');
  if (!tbody) return;
  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding: 30px; color: #64748b;">এখনো কেউ সারপ্রাইজ বাটনে ক্লিক করেনি।</td></tr>';
    return;
  }
  const esc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  tbody.innerHTML = list.map(c => {
    const dt = c.clickedAt ? new Date(c.clickedAt).toLocaleString() : '-';
    const uName = esc(c.userName || 'Guest Viewer');
    const uEmail = c.userEmail ? `<div style="font-size: 11px; color: #94a3b8;">${esc(c.userEmail)}</div>` : `<div style="font-size: 11px; color: #64748b;">ID: ${esc(c.userId || 'guest')}</div>`;
    return `
      <tr>
        <td>
          <div style="font-weight: 700; color: #f8fafc;">${uName}</div>
          ${uEmail}
        </td>
        <td><span style="padding: 3px 9px; border-radius: 99px; font-size: 11px; font-weight: 700; background: rgba(0, 242, 254, 0.12); color: #00f2fe;">${esc(c.device || 'App')}</span></td>
        <td style="color: #cbd5e1; max-width: 240px;">${esc(c.mediaTitle || '-')}</td>
        <td style="color: #94a3b8; font-family: monospace; font-size: 12px;">${esc(c.ip || '-')}</td>
        <td style="color: #cbd5e1; font-size: 12px;">${esc(dt)}</td>
      </tr>
    `;
  }).join('');
}

function filterSurpriseClicksTable() {
  const q = (document.getElementById('surprise-clicks-search')?.value || '').trim().toLowerCase();
  const list = state.surpriseClicks || [];
  if (!q) { renderSurpriseClicksTable(list); return; }
  renderSurpriseClicksTable(list.filter(c =>
    (c.userName || '').toLowerCase().includes(q) ||
    (c.userEmail || '').toLowerCase().includes(q) ||
    (c.device || '').toLowerCase().includes(q) ||
    (c.mediaTitle || '').toLowerCase().includes(q) ||
    (c.userId || '').toLowerCase().includes(q)
  ));
}

window.loadSurpriseClicks = loadSurpriseClicks;
window.filterSurpriseClicksTable = filterSurpriseClicksTable;

// ===========================================================================
// RTALLY LATEST FEED & 1-CLICK IMPORTER (ADMIN)
// ===========================================================================
async function loadRtallyFeed(filter = null, force = false, btnEl = null) {
  const activeFilter = filter || state.rtallyFilter || 'latest';
  state.rtallyFilter = activeFilter;

  document.querySelectorAll('.rtally-feed-tab').forEach(b => {
    b.classList.remove('active');
    if (btnEl && b === btnEl) b.classList.add('active');
  });
  if (!btnEl) {
    const first = document.querySelector('.rtally-feed-tab');
    if (first && activeFilter === 'latest') first.classList.add('active');
  }

  const grid = document.getElementById('rtally-feed-grid');
  if (grid) {
    grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:#34d399; margin-bottom:10px; display:block;"></i>Loading latest HubCloud/VCloud feed from rtally.site...</div>';
  }

  try {
    const res = await authFetch(`${API_BASE}/api/admin/rtally/feed?filter=${encodeURIComponent(activeFilter)}&limit=50${force ? '&refresh=true' : ''}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load Rtally feed');
    state.rtallyRawItems = data.items || [];
    const badge = document.getElementById('badge-rtally-count');
    if (badge) badge.textContent = String(state.rtallyRawItems.length);
    applyRtallyFilters();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state" style="color:#f87171;">Failed to load Rtally feed: ${escapeHtml(err.message)}</div>`;
  }
}

async function searchRtallyFeed() {
  const q = (document.getElementById('rtally-search-input')?.value || '').trim();
  if (!q) { loadRtallyFeed(null, true); return; }
  const grid = document.getElementById('rtally-feed-grid');
  if (grid) {
    grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:#34d399; margin-bottom:10px; display:block;"></i>Searching Rtally for "${escapeHtml(q)}"...</div>`;
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/rtally/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Search failed');
    state.rtallyRawItems = data.items || [];
    applyRtallyFilters();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state" style="color:#f87171;">Search error: ${escapeHtml(err.message)}</div>`;
  }
}

function applyRtallyFilters() {
  const stFilter = document.getElementById('rtally-filter-status')?.value || 'all';
  const kw = (document.getElementById('rtally-filter-text')?.value || '').trim().toLowerCase();
  let list = Array.isArray(state.rtallyRawItems) ? [...state.rtallyRawItems] : [];

  if (stFilter === 'unimported') list = list.filter(i => !i.alreadyImported);
  else if (stFilter === 'imported') list = list.filter(i => !!i.alreadyImported);
  if (kw) {
    list = list.filter(i => `${i.title} ${i.genre} ${i.audioSummary} ${(i.qualities || []).join(' ')} ${i.imdbId || ''}`.toLowerCase().includes(kw));
  }

  state.rtallyFilteredItems = list;
  const shownEl = document.getElementById('rtally-count-shown');
  const totalEl = document.getElementById('rtally-count-total');
  if (shownEl) shownEl.textContent = String(list.length);
  if (totalEl) totalEl.textContent = String((state.rtallyRawItems || []).length);
  renderRtallyFeedGrid(list);
}

function renderRtallyFeedGrid(items) {
  const grid = document.getElementById('rtally-feed-grid');
  if (!grid) return;
  if (!items || items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-film" style="font-size:28px; color:var(--text-dim); margin-bottom:10px; display:block;"></i>No matching Rtally items found.<br><button type="button" class="btn-secondary" style="margin-top:12px;" onclick="loadRtallyFeed('latest', true)"><i class="fa-solid fa-rotate"></i> Reload Latest Feed</button></div>`;
    return;
  }

  grid.innerHTML = items.map((item, idx) => {
    const isSeries = Boolean(item.isSeries);
    const audioBadge = item.isBangla
      ? `<span class="card-badge-top-left" style="background:rgba(16,185,129,0.88); color:#fff;"><i class="fa-solid fa-volume-high"></i> Bangla</span>`
      : (item.isHindi
        ? `<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> Hindi</span>`
        : `<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> ${escapeHtml(item.audioSummary || 'Original')}</span>`);
    const typeBadge = `<span class="card-badge-top-right"><i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? `${item.episodesCount || 1} Eps` : 'Movie'}</span>`;
    const quals = Array.isArray(item.qualities) && item.qualities.length > 0 ? item.qualities : ['720p'];
    const topQ = quals[quals.length - 1] || '1080p';
    const resBadge = `<span class="card-badge-rating" style="color:#34d399;"><i class="fa-solid fa-circle-play"></i> ${escapeHtml(topQ)}</span>`;
    const subInfo = [item.year || '2026', item.industry || 'Hollywood', quals.join(' • ')].filter(Boolean).join(' • ');

    const btnHtml = item.alreadyImported
      ? `<div class="importer-card-imported-bar" style="margin-top:8px;">
          <span class="badge-already-imported"><i class="fa-solid fa-circle-check"></i> Imported</span>
          <button type="button" class="btn-importer-update" onclick="event.stopPropagation(); quickImportRtallyItem(${idx}, this)" title="Re-sync metadata &amp; links">
            <i class="fa-solid fa-arrows-rotate"></i> Update
          </button>
        </div>`
      : `<div style="display:flex; gap:6px; margin-top:8px;">
          <button type="button" class="btn-primary glow importer-card-btn" style="flex:1; margin-top:0; background:linear-gradient(135deg,#10b981,#06b6d4); border:none;" onclick="event.stopPropagation(); quickImportRtallyItem(${idx}, this)">
            <i class="fa-solid fa-bolt"></i> 1-Click Import
          </button>
        </div>`;

    return `
      <div class="importer-card" onclick="quickImportRtallyItem(${idx}, this.querySelector('button'))" style="position:relative; cursor:pointer;">
        <div class="importer-card-poster-wrap">
          <img src="${escapeHtml(item.poster || '/assets/fobs_logo.png')}" referrerpolicy="no-referrer" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${audioBadge}
          ${typeBadge}
          ${resBadge}
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub" style="font-size:11px; color:#94a3b8;">${escapeHtml(subInfo)}</div>
          <div style="font-size:10.5px; color:#34d399; margin-top:2px;">${escapeHtml(item.category || '')}${item.imdbId ? ' • ' + escapeHtml(item.imdbId) : ''}</div>
          ${btnHtml}
        </div>
      </div>
    `;
  }).join('');
}

async function quickImportRtallyItem(idx, btnEl) {
  const item = state.rtallyFilteredItems?.[idx];
  if (!item) return;
  const origHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing...';
  }
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await authFetch(`${API_BASE}/api/admin/rtally/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
      signal: controller.signal
    });
    clearTimeout(abortTimer);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Import failed');
    item.alreadyImported = true;
    const rawMatch = (state.rtallyRawItems || []).find(r => r.slug === item.slug || r.id === item.id);
    if (rawMatch) rawMatch.alreadyImported = true;
    showToast(`✅ "${data.item?.title || item.title}" Rtally থেকে সফলভাবে ইমপোর্ট হয়েছে!`, 'success', 4000);
    renderRtallyFeedGrid(state.rtallyFilteredItems);
  } catch (err) {
    clearTimeout(abortTimer);
    const msg = err.name === 'AbortError' ? 'Request timed out (25s), please retry' : err.message;
    showToast(`❌ Import failed: ${msg}`, 'error', 5000);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = origHtml;
    }
  }
}

window.loadRtallyFeed = loadRtallyFeed;
window.searchRtallyFeed = searchRtallyFeed;
window.applyRtallyFilters = applyRtallyFilters;
window.quickImportRtallyItem = quickImportRtallyItem;

// ============================================================
// KDRAMASMAZA.NET FEED, SEARCH & 1-CLICK IMPORTER / SYNC
// ============================================================
async function loadKdramasmazaFeed(filter = null, force = false, btnEl = null) {
  const activeFilter = filter || state.kdmFilter || 'latest';
  state.kdmFilter = activeFilter;

  document.querySelectorAll('.kdm-feed-tab').forEach(b => {
    b.classList.remove('active');
    if (btnEl && b === btnEl) b.classList.add('active');
  });
  if (!btnEl) {
    const first = document.querySelector('.kdm-feed-tab');
    if (first && activeFilter === 'latest') first.classList.add('active');
  }

  const grid = document.getElementById('kdm-feed-grid');
  if (grid) {
    grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:#f472b6; margin-bottom:10px; display:block;"></i>Loading latest dramas from kdramasmaza.net...</div>';
  }

  try {
    let res;
    try {
      res = await authFetch(`${API_BASE}/api/admin/kdramasmaza/feed?filter=${encodeURIComponent(activeFilter)}&limit=25${force ? '&refresh=true' : ''}`);
    } catch (_) {
      await new Promise(r => setTimeout(r, 700));
      res = await authFetch(`${API_BASE}/api/admin/kdramasmaza/feed?filter=${encodeURIComponent(activeFilter)}&limit=25${force ? '&refresh=true' : ''}`);
    }
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load KDramasMaza feed');
    state.kdmRawItems = data.items || [];
    const badge = document.getElementById('badge-kdm-count');
    if (badge) badge.textContent = String(state.kdmRawItems.length);
    applyKdramasmazaFilters();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state" style="color:#f87171;">Failed to load KDramasMaza feed: ${escapeHtml(err.message)}<br><button type="button" class="btn-secondary" style="margin-top:10px;" onclick="loadKdramasmazaFeed('${activeFilter}', true)"><i class="fa-solid fa-rotate"></i> Retry</button></div>`;
  }
}

async function searchKdramasmazaFeed() {
  const q = (document.getElementById('kdm-search-input')?.value || '').trim();
  if (!q) { loadKdramasmazaFeed(null, true); return; }
  const grid = document.getElementById('kdm-feed-grid');
  if (grid) {
    grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:#f472b6; margin-bottom:10px; display:block;"></i>Searching KDramasMaza for "${escapeHtml(q)}"...</div>`;
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/kdramasmaza/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Search failed');
    state.kdmRawItems = data.items || [];
    applyKdramasmazaFilters();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state" style="color:#f87171;">Search error: ${escapeHtml(err.message)}</div>`;
  }
}

function applyKdramasmazaFilters() {
  const stFilter = document.getElementById('kdm-filter-status')?.value || 'all';
  const kw = (document.getElementById('kdm-filter-text')?.value || '').trim().toLowerCase();
  let list = Array.isArray(state.kdmRawItems) ? [...state.kdmRawItems] : [];

  if (stFilter === 'unimported') list = list.filter(i => !i.alreadyImported);
  else if (stFilter === 'imported') list = list.filter(i => !!i.alreadyImported);
  if (kw) {
    list = list.filter(i => `${i.title} ${i.industry} ${i.audioSummary} ${i.category}`.toLowerCase().includes(kw));
  }

  state.kdmFilteredItems = list;
  const shownEl = document.getElementById('kdm-count-shown');
  const totalEl = document.getElementById('kdm-count-total');
  if (shownEl) shownEl.textContent = String(list.length);
  if (totalEl) totalEl.textContent = String((state.kdmRawItems || []).length);
  renderKdramasmazaFeedGrid(list);
}

function renderKdramasmazaFeedGrid(items) {
  const grid = document.getElementById('kdm-feed-grid');
  if (!grid) return;
  if (!items || items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-film" style="font-size:28px; color:var(--text-dim); margin-bottom:10px; display:block;"></i>No matching KDramasMaza items found.<br><button type="button" class="btn-secondary" style="margin-top:12px;" onclick="loadKdramasmazaFeed('latest', true)"><i class="fa-solid fa-rotate"></i> Reload Latest Feed</button></div>`;
    return;
  }

  grid.innerHTML = items.map((item, idx) => {
    const isSeries = Boolean(item.isSeries);
    const audioBadge = item.isHindi
      ? `<span class="card-badge-top-left badge-audio-hindi"><i class="fa-solid fa-volume-high"></i> Hindi</span>`
      : (item.isUrdu
        ? `<span class="card-badge-top-left" style="background:rgba(168,85,247,0.88); color:#fff;"><i class="fa-solid fa-volume-high"></i> Urdu</span>`
        : `<span class="card-badge-top-left badge-audio-original"><i class="fa-solid fa-headphones"></i> ${escapeHtml(item.audioSummary || 'Original')}</span>`);
    const typeBadge = `<span class="card-badge-top-right"><i class="fa-solid ${isSeries ? 'fa-tv' : 'fa-film'}"></i> ${isSeries ? 'Series' : 'Movie'}</span>`;
    const subInfo = [item.year || '2026', item.industry || 'Korean', 'GDFlix Auto'].filter(Boolean).join(' • ');

    const btnHtml = item.alreadyImported
      ? `<div class="importer-card-imported-bar" style="margin-top:8px;">
          <span class="badge-already-imported"><i class="fa-solid fa-circle-check"></i> ${item.alreadyAddedIn && item.alreadyAddedIn !== 'KDramasMaza' ? 'Already Added' : 'Imported'}</span>
          <button type="button" class="btn-importer-update" onclick="event.stopPropagation(); quickImportKdramasmazaItem(${idx}, this, true)" title="Re-sync episodes &amp; links">
            <i class="fa-solid fa-arrows-rotate"></i> Update
          </button>
        </div>`
      : `<div style="display:flex; gap:6px; margin-top:8px;">
          <button type="button" class="btn-primary glow importer-card-btn" style="flex:1; margin-top:0; background:linear-gradient(135deg,#ec4899,#8b5cf6); border:none;" onclick="event.stopPropagation(); quickImportKdramasmazaItem(${idx}, this, false)">
            <i class="fa-solid fa-bolt"></i> 1-Click Import
          </button>
        </div>`;

    return `
      <div class="importer-card" onclick="quickImportKdramasmazaItem(${idx}, this.querySelector('button'))" style="position:relative; cursor:pointer;">
        <div class="importer-card-poster-wrap">
          <img src="${escapeHtml(item.poster || '/assets/fobs_logo.png')}" referrerpolicy="no-referrer" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(item.title)}">
          ${audioBadge}
          ${typeBadge}
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
          <div class="importer-card-sub" style="font-size:11px; color:#94a3b8;">${escapeHtml(subInfo)}</div>
          <div style="font-size:10.5px; color:#f472b6; margin-top:2px;">${escapeHtml(item.category || '')}</div>
          ${btnHtml}
        </div>
      </div>
    `;
  }).join('');
}

async function quickImportKdramasmazaItem(idx, btnEl, forceImport = false) {
  const item = state.kdmFilteredItems?.[idx];
  if (!item) return;
  if (item.alreadyImported && !forceImport) {
    showToast(`ℹ️ "${item.title}" ইতিমধ্যেই অ্যাপে অ্যাড করা আছে (Already Added)! আপডেট করতে চাইলে Update বাটনে ক্লিক করুন।`, 'info', 4000);
    return;
  }
  const origHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Syncing...';
  }
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await authFetch(`${API_BASE}/api/admin/kdramasmaza/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: item.slug, sourceUrl: item.sourceUrl, forceImport }),
      signal: controller.signal
    });
    clearTimeout(abortTimer);
    const data = await res.json();
    if (data && data.alreadyAdded) {
      item.alreadyImported = true;
      showToast(`ℹ️ ${data.error || 'Already Added in Catalog!'}`, 'info', 4000);
      renderKdramasmazaFeedGrid(state.kdmFilteredItems);
      return;
    }
    if (!data || !data.success) throw new Error(data?.error || 'Import failed');
    item.alreadyImported = true;
    const rawMatch = (state.kdmRawItems || []).find(r => r.slug === item.slug || r.id === item.id);
    if (rawMatch) rawMatch.alreadyImported = true;
    showToast(`✅ "${data.item?.title || item.title}" KDramasMaza থেকে সফলভাবে ইমপোর্ট/সিঙ্ক হয়েছে!`, 'success', 4000);
    renderKdramasmazaFeedGrid(state.kdmFilteredItems);
  } catch (err) {
    clearTimeout(abortTimer);
    const msg = err.name === 'AbortError' ? 'Request timed out (30s), please retry' : err.message;
    showToast(`❌ Import failed: ${msg}`, 'error', 5000);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = origHtml;
    }
  }
}

window.loadKdramasmazaFeed = loadKdramasmazaFeed;
window.searchKdramasmazaFeed = searchKdramasmazaFeed;
window.applyKdramasmazaFilters = applyKdramasmazaFilters;
window.quickImportKdramasmazaItem = quickImportKdramasmazaItem;

// ===========================================================================
// ADS POP UP MANAGER (MANDATORY CLICK-TO-CLOSE + 20 MIN REPEAT)
// ===========================================================================
let _lastAdsPopupClicks = [];
let _activeAdsSourceFilter = 'popup';

function getClickSourceKey(x) {
  const s = String(x?.source || (String(x?.popupId || '').startsWith('action_') ? String(x.popupId).replace(/^action_/, '') : 'popup')).toLowerCase();
  return (s === 'download' || s === 'auto_sync' || s === 'manual_sync') ? s : 'popup';
}

function selectAdsPopupSourceFilter(src) {
  _activeAdsSourceFilter = (src === 'download' || src === 'auto_sync' || src === 'manual_sync') ? src : 'popup';
  const meta = {
    popup: { color: '#f43f5e', bg: 'rgba(244,63,94,0.14)', title: '📢 Pop Up — ইউজার ক্লিক তালিকা' },
    download: { color: '#10b981', bg: 'rgba(16,185,129,0.14)', title: '📥 Download Gate — ইউজার ক্লিক তালিকা' },
    auto_sync: { color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', title: '🔄 Auto Sync Gate — ইউজার ক্লিক তালিকা' },
    manual_sync: { color: '#38bdf8', bg: 'rgba(56,189,248,0.14)', title: '🎚️ Manual Sync Gate — ইউজার ক্লিক তালিকা' }
  };
  document.querySelectorAll('.adspop-src-tab').forEach(btn => {
    const k = btn.getAttribute('data-src');
    const m = meta[k] || meta.popup;
    if (k === _activeAdsSourceFilter) {
      btn.style.border = `2px solid ${m.color}`;
      btn.style.background = m.bg;
    } else {
      btn.style.border = '1px solid rgba(255,255,255,0.12)';
      btn.style.background = '';
    }
  });
  const titleEl = document.getElementById('adspop-active-table-title');
  if (titleEl) titleEl.textContent = (meta[_activeAdsSourceFilter] || meta.popup).title;
  renderAdsPopupUsersTable();
}

function renderAdsPopupUsersTable() {
  const tbody = document.getElementById('adspop-clicks-tbody');
  if (!tbody) return;
  const filtered = (_lastAdsPopupClicks || []).filter(x => getClickSourceKey(x) === _activeAdsSourceFilter);
  if (filtered.length === 0) {
    const lblMap = { popup: 'Ads Pop Up', download: 'Download Gate', auto_sync: 'Auto Sync Gate', manual_sync: 'Manual Sync Gate' };
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding:24px; color:#64748b;">এখনো কেউ <strong>${lblMap[_activeAdsSourceFilter]}</strong>-এ ক্লিক করেনি।</td></tr>`;
    return;
  }
  const userMap = new Map();
  filtered.forEach((x) => {
    const email = String(x.userEmail || '').trim().toLowerCase();
    const uid = String(x.userId || '').trim().toLowerCase();
    const name = String(x.userName || 'Guest Viewer').trim();
    const key = email || (uid && uid !== 'guest' ? uid : `guest_${name.toLowerCase()}_${x.ip || ''}`);
    if (!userMap.has(key)) {
      userMap.set(key, {
        key,
        userName: name,
        userEmail: x.userEmail || x.userId || '',
        device: x.device || 'App',
        ip: x.ip || '-',
        lastClickedAt: x.clickedAt || null,
        totalClicks: 0,
        byDay: new Map(),
        logs: []
      });
    }
    const grp = userMap.get(key);
    grp.totalClicks += 1;
    grp.logs.push(x);
    if (x.clickedAt && (!grp.lastClickedAt || new Date(x.clickedAt) > new Date(grp.lastClickedAt))) {
      grp.lastClickedAt = x.clickedAt;
      if (x.device) grp.device = x.device;
      if (x.ip) grp.ip = x.ip;
    }
    const dObj = x.clickedAt ? new Date(x.clickedAt) : null;
    const dayKey = (dObj && !isNaN(dObj.getTime()))
      ? dObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'Unknown Date';
    grp.byDay.set(dayKey, (grp.byDay.get(dayKey) || 0) + 1);
  });

  const grouped = Array.from(userMap.values()).sort((a, b) => {
    const tb = b.lastClickedAt ? new Date(b.lastClickedAt).getTime() : 0;
    const ta = a.lastClickedAt ? new Date(a.lastClickedAt).getTime() : 0;
    return tb - ta;
  });

  tbody.innerHTML = grouped.map((u, idx) => {
    const detailId = `adspop-user-dd-${_activeAdsSourceFilter}-${idx}`;
    const chevId = `adspop-user-chev-${_activeAdsSourceFilter}-${idx}`;
    const dayEntries = Array.from(u.byDay.entries());
    const dayPillsInline = dayEntries.slice(0, 2).map(([d, cnt]) => `${d}: ${cnt}`).join(' • ');
    const hasMoreDays = dayEntries.length > 2 ? ` +${dayEntries.length - 2}` : '';
    const isMulti = u.totalClicks > 1;
    const dayCardsHtml = dayEntries.map(([d, cnt]) => `
      <div style="display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:8px; background:rgba(56,189,248,0.10); border:1px solid rgba(56,189,248,0.25); font-size:11.5px; color:#e0f2fe;">
        <i class="fa-regular fa-calendar" style="color:#38bdf8;"></i>
        <span>${escapeHtml(d)}</span>
        <strong style="color:#fbbf24;">${cnt} বার</strong>
      </div>
    `).join('');
    const logRowsHtml = u.logs.map((lg, lIdx) => `
      <div style="display:flex; flex-wrap:wrap; gap:6px; justify-content:space-between; align-items:center; padding:6px 8px; border-bottom:1px solid rgba(255,255,255,0.05); font-size:11.5px; color:#cbd5e1;">
        <span>#${u.logs.length - lIdx} • ${escapeHtml(lg.clickedAt ? new Date(lg.clickedAt).toLocaleString() : '-')}${lg.mediaTitle ? ` • <em style="color:#fde68a;">${escapeHtml(lg.mediaTitle)}</em>` : ''}</span>
        <span style="color:#94a3b8;">${escapeHtml(lg.device || 'App')} • <span style="font-family:monospace;">${escapeHtml(lg.ip || '-')}</span></span>
      </div>
    `).join('');

    return `
      <tr onclick="toggleAdsPopupUserDropdown('${detailId}', '${chevId}')" style="cursor:pointer;" title="বিস্তারিত ক্লিক দেখতে ক্লিক করুন">
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <i id="${chevId}" class="fa-solid fa-chevron-right" style="font-size:11px; color:${isMulti ? '#fbbf24' : '#64748b'}; transition:transform 0.2s;"></i>
            <div>
              <div style="font-weight:700; color:#f8fafc;">
                ${escapeHtml(u.userName)}
                ${isMulti ? `<span style="margin-left:6px; padding:1px 7px; border-radius:99px; font-size:10.5px; font-weight:700; background:rgba(251,191,36,0.16); color:#fbbf24; border:1px solid rgba(251,191,36,0.35);">${u.totalClicks}x</span>` : ''}
              </div>
              <div style="font-size:11px; color:#94a3b8;">${escapeHtml(u.userEmail)}</div>
            </div>
          </div>
        </td>
        <td><span style="padding:3px 9px; border-radius:99px; font-size:11px; font-weight:700; background:rgba(244,63,94,0.14); color:#fda4af;">${escapeHtml(u.device)}</span></td>
        <td style="color:#94a3b8; font-family:monospace; font-size:12px;">${escapeHtml(u.ip)}</td>
        <td style="color:#cbd5e1; font-size:12px;">${u.lastClickedAt ? escapeHtml(new Date(u.lastClickedAt).toLocaleString()) : '-'}</td>
        <td style="text-align:right;">
          <div style="display:inline-flex; flex-direction:column; align-items:flex-end; gap:2px;">
            <span style="padding:3px 10px; border-radius:99px; font-size:12px; font-weight:800; background:rgba(16,185,129,0.16); color:#34d399; border:1px solid rgba(16,185,129,0.35);">মোট ${u.totalClicks} বার</span>
            <span style="font-size:10.5px; color:#94a3b8;">${escapeHtml(dayPillsInline + hasMoreDays)}</span>
          </div>
        </td>
      </tr>
      <tr id="${detailId}" style="display:none; background:rgba(15,23,42,0.55);">
        <td colspan="5" style="padding:12px 16px;">
          <div style="margin-bottom:8px; font-size:12px; font-weight:700; color:#f8fafc;">
            <i class="fa-solid fa-chart-column" style="color:#38bdf8; margin-right:6px;"></i>
            ${escapeHtml(u.userName)} — মোট <span style="color:#34d399;">${u.totalClicks} বার</span> ক্লিক (দিন অনুযায়ী):
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            ${dayCardsHtml}
          </div>
          <div style="max-height:170px; overflow-y:auto; background:rgba(2,6,23,0.45); border:1px solid rgba(255,255,255,0.06); border-radius:8px; padding:4px 6px;">
            ${logRowsHtml}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function loadAdsPopupTab() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/ads-popup`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load Ads Pop Up config');
    const c = data.config || {};
    const stats = data.stats || {};

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };

    setChk('adsPopupActive', c.isActive);
    setVal('adsPopupTitle', c.title || 'Special Offer');
    setVal('adsPopupMessage', c.message || '');
    setVal('adsPopupUrl', c.adUrl || '');
    setVal('adsPopupBtnText', c.buttonText || 'Click & Continue');
    setVal('adsPopupImageUrl', c.imageUrl || '');
    setVal('adsPopupCooldown', parseInt(c.cooldownMinutes, 10) || 7);
    setChk('adsPopupShowOnEveryLaunch', c.showOnEveryLaunch !== false);
    setChk('adsPopupRegenerateId', false);
    setChk('downloadGateEnabled', c.downloadGateEnabled !== false);
    setVal('downloadGateCooldownMinutes', parseInt(c.downloadGateCooldownMinutes, 10) || 7);
    setChk('autoSyncGateEnabled', c.autoSyncGateEnabled !== false);
    setVal('autoSyncGateCooldownMinutes', parseInt(c.autoSyncGateCooldownMinutes, 10) || 7);
    setChk('manualSyncGateEnabled', c.manualSyncGateEnabled !== false);
    setVal('manualSyncGateCooldownMinutes', parseInt(c.manualSyncGateCooldownMinutes, 10) || 7);

    const badgeEl = document.getElementById('badge-ads-popup-status');
    if (badgeEl) badgeEl.style.display = c.isActive ? 'inline-block' : 'none';

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const bs = stats.bySource || {};
    const tbs = stats.todayBySource || {};
    setTxt('adspop-total-clicks', stats.totalClicks ?? 0);
    setTxt('adspop-today-clicks', stats.todayClicks ?? 0);
    setTxt('adspop-src-popup', bs.popup ?? 0);
    setTxt('adspop-src-download', bs.download ?? 0);
    setTxt('adspop-src-autosync', bs.auto_sync ?? 0);
    setTxt('adspop-src-manualsync', bs.manual_sync ?? 0);
    setTxt('adspop-today-popup', `Today: ${tbs.popup ?? 0}`);
    setTxt('adspop-today-download', `Today: ${tbs.download ?? 0}`);
    setTxt('adspop-today-autosync', `Today: ${tbs.auto_sync ?? 0}`);
    setTxt('adspop-today-manualsync', `Today: ${tbs.manual_sync ?? 0}`);

    _lastAdsPopupClicks = Array.isArray(stats.clicks) ? stats.clicks : [];
    selectAdsPopupSourceFilter(_activeAdsSourceFilter);
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function loadServerMaintenanceTab() {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/server-maintenance`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load Server Maintenance config');
    const c = data.config || {};
    const stats = data.stats || {};

    const activeEl = document.getElementById('maintActive');
    const titleEl = document.getElementById('maintTitle');
    const msgEl = document.getElementById('maintMessage');
    const btnEl = document.getElementById('maintButtonText');
    if (activeEl) activeEl.checked = Boolean(c.isActive);
    if (titleEl) titleEl.value = c.title || 'Server Maintenance';
    if (msgEl) msgEl.value = c.message || '';
    if (btnEl) btnEl.value = c.buttonText || 'Notify Me When Server Is Ready';

    const badge = document.getElementById('badge-maint-status');
    if (badge) badge.style.display = c.isActive ? 'inline-block' : 'none';

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('maint-total-clicks', stats.totalClicks ?? 0);
    setTxt('maint-unique-users', stats.uniqueUsers ?? 0);
    setTxt('maint-today-clicks', stats.todayClicks ?? 0);

    const tbody = document.getElementById('maint-clicks-tbody');
    const clicks = Array.isArray(stats.clicks) ? stats.clicks : [];
    if (tbody) {
      if (clicks.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b; padding:18px;">এখনো কেউ ক্লিক করেনি।</td></tr>';
      } else {
        tbody.innerHTML = clicks.map((ck, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td style="font-weight:700; color:#f8fafc;">${escapeHtml(ck.userName || 'Guest Viewer')}</td>
            <td style="font-size:12px; color:#94a3b8;">${escapeHtml(ck.userEmail || ck.userId || 'guest')}</td>
            <td><span class="badge-tag">${escapeHtml(ck.device || 'App')}</span></td>
            <td style="font-size:12px; color:#64748b;">${escapeHtml(ck.ip || '-')}</td>
            <td style="font-size:12px; color:#cbd5e1;">${ck.clickedAt ? new Date(ck.clickedAt).toLocaleString() : '-'}</td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function saveServerMaintenanceConfig() {
  const payload = {
    isActive: Boolean(document.getElementById('maintActive')?.checked),
    title: (document.getElementById('maintTitle')?.value || 'Server Maintenance').trim(),
    message: (document.getElementById('maintMessage')?.value || '').trim(),
    buttonText: (document.getElementById('maintButtonText')?.value || 'Notify Me When Server Is Ready').trim()
  };
  try {
    const res = await authFetch(`${API_BASE}/api/admin/server-maintenance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Save failed');
    const badge = document.getElementById('badge-maint-status');
    if (badge) badge.style.display = data.config?.isActive ? 'inline-block' : 'none';
    showToast(data.config?.isActive ? '🔴 App Off (Server Maintenance Notice) চালু করা হয়েছে!' : '🟢 App চালু করা হয়েছে (Maintenance Off)', 'success');
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function saveAdsPopupConfig() {
  const clampM = (id) => Math.min(Math.max(parseInt(document.getElementById(id)?.value, 10) || 7, 1), 1440);
  const payload = {
    isActive: Boolean(document.getElementById('adsPopupActive')?.checked),
    title: (document.getElementById('adsPopupTitle')?.value || '').trim(),
    message: (document.getElementById('adsPopupMessage')?.value || '').trim(),
    adUrl: (document.getElementById('adsPopupUrl')?.value || '').trim(),
    buttonText: (document.getElementById('adsPopupBtnText')?.value || 'Click & Continue').trim(),
    imageUrl: (document.getElementById('adsPopupImageUrl')?.value || '').trim(),
    cooldownMinutes: clampM('adsPopupCooldown'),
    showOnEveryLaunch: Boolean(document.getElementById('adsPopupShowOnEveryLaunch')?.checked),
    regenerateId: Boolean(document.getElementById('adsPopupRegenerateId')?.checked),
    downloadGateEnabled: Boolean(document.getElementById('downloadGateEnabled')?.checked),
    downloadGateCooldownMinutes: clampM('downloadGateCooldownMinutes'),
    autoSyncGateEnabled: Boolean(document.getElementById('autoSyncGateEnabled')?.checked),
    autoSyncGateCooldownMinutes: clampM('autoSyncGateCooldownMinutes'),
    manualSyncGateEnabled: Boolean(document.getElementById('manualSyncGateEnabled')?.checked),
    manualSyncGateCooldownMinutes: clampM('manualSyncGateCooldownMinutes')
  };
  try {
    const res = await authFetch(`${API_BASE}/api/admin/ads-popup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Save failed');
    showToast('✅ ৪টি অ্যাড সেটিংস ও টাইমার সেভ হয়েছে!', 'success', 4000);
    loadAdsPopupTab();
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error', 4500);
  }
}

window.selectAdsPopupSourceFilter = selectAdsPopupSourceFilter;

function useDefaultAdsterraLink() {
  const urlEl = document.getElementById('adsPopupUrl');
  if (urlEl) urlEl.value = 'https://directyp.org/4/bc32ceff69b3a3b1fae3e592761b7489';
}

function toggleAdsPopupUserDropdown(detailId, chevId) {
  const row = document.getElementById(detailId);
  const chev = document.getElementById(chevId);
  if (!row) return;
  const open = row.style.display === 'none' || !row.style.display;
  row.style.display = open ? 'table-row' : 'none';
  if (chev) chev.style.transform = open ? 'rotate(90deg)' : 'rotate(0deg)';
}

window.loadAdsPopupTab = loadAdsPopupTab;
window.saveAdsPopupConfig = saveAdsPopupConfig;
window.useDefaultAdsterraLink = useDefaultAdsterraLink;
window.toggleAdsPopupUserDropdown = toggleAdsPopupUserDropdown;

// =========================================================================
// MOVIEBOX HOME PAGE LATEST FEED
// =========================================================================
let _mbHomeFeedItems = [];
let _mbHomeFeedSections = [];
let _mbHomeSelectedSection = 'all';

async function loadMovieBoxHomeFeed(force = false) {
  const grid = document.getElementById('mb-home-feed-grid');
  const pillsWrap = document.getElementById('mb-home-section-pills');
  if (!grid) return;

  grid.innerHTML = `
    <div style="grid-column: 1/-1; text-align: center; padding: 60px 20px;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 30px; color: #f59e0b; margin-bottom: 12px;"></i>
      <div style="font-size: 15px; font-weight: 600; color: #fff;">Loading MovieBox App Home Page live releases...</div>
      <div style="font-size: 12.5px; color: #94a3b8; margin-top: 4px;">Fetching trending &amp; newly released movies and series directly from MovieBox Home</div>
    </div>
  `;

  try {
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/homepage-feed${force ? '?refresh=true' : ''}`);
    const data = await res.json();
    if (!data || !data.success) {
      grid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444;">Failed to load MovieBox Home Page feed: ${escapeHtml(data?.error || 'Unknown error')}</div>`;
      return;
    }

    _mbHomeFeedItems = Array.isArray(data.items) ? data.items : [];
    _mbHomeFeedSections = Array.isArray(data.sections) ? data.sections : [];
    _mbHomeSelectedSection = 'all';

    const badge = document.getElementById('badge-mb-home-feed-count');
    if (badge && data.counts) badge.innerText = `${data.counts.unimported || _mbHomeFeedItems.length}`;

    if (pillsWrap) {
      const allBtn = `<button type="button" class="latest-audio-tab active" onclick="selectMbHomeSection('all', this)">All Home (${_mbHomeFeedItems.length})</button>`;
      const secBtns = _mbHomeFeedSections.map(s =>
        `<button type="button" class="latest-audio-tab" onclick="selectMbHomeSection(${JSON.stringify(s.title).replace(/"/g, '&quot;')}, this)">${escapeHtml(s.title)} (${s.count})</button>`
      ).join('');
      pillsWrap.innerHTML = allBtn + secBtns;
    }

    applyMbHomeFeedFilters();
  } catch (err) {
    grid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444;">Network error: ${escapeHtml(err.message)}</div>`;
  }
}

function selectMbHomeSection(sec, btn) {
  _mbHomeSelectedSection = sec || 'all';
  document.querySelectorAll('#mb-home-section-pills .latest-audio-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  applyMbHomeFeedFilters();
}

function applyMbHomeFeedFilters() {
  const grid = document.getElementById('mb-home-feed-grid');
  if (!grid) return;

  const type = document.getElementById('mb-home-filter-type')?.value || 'all';
  const audio = document.getElementById('mb-home-filter-audio')?.value || 'all';
  const status = document.getElementById('mb-home-filter-status')?.value || 'all';
  const search = (document.getElementById('mb-home-filter-search')?.value || '').trim().toLowerCase();

  let list = _mbHomeFeedItems.slice();
  if (_mbHomeSelectedSection && _mbHomeSelectedSection !== 'all') {
    list = list.filter(it => it.sectionTitle === _mbHomeSelectedSection);
  }
  if (type !== 'all') {
    list = list.filter(it => it.type === type);
  }
  if (audio !== 'all') {
    list = list.filter(it => (it.audioCategory || 'original') === audio);
  }
  if (status === 'unimported') {
    list = list.filter(it => !it.alreadyImported);
  } else if (status === 'imported') {
    list = list.filter(it => it.alreadyImported);
  }
  if (search) {
    list = list.filter(it =>
      (it.title || '').toLowerCase().includes(search) ||
      (it.sectionTitle || '').toLowerCase().includes(search) ||
      (it.countryName || '').toLowerCase().includes(search) ||
      (it.audioTag || '').toLowerCase().includes(search)
    );
  }

  if (list.length === 0) {
    grid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 50px; color: #94a3b8;">No matching titles on MovieBox Home Page.</div>`;
    return;
  }

  grid.innerHTML = list.map(it => {
    const actionBtn = it.alreadyImported
      ? `<button type="button" class="btn-secondary importer-card-btn" onclick="event.stopPropagation(); openExistingItemInStudio('${escapeHtml(it.fobsId || '')}', '${escapeHtml(it.type || 'movie')}')"><i class="fa-solid fa-check"></i> In FOBS TV</button>`
      : `<button type="button" class="btn-primary glow importer-card-btn" onclick="event.stopPropagation(); openMbHomeImportModalById('${escapeHtml(it.id)}')"><i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click Import</button>`;

    const audioCat = it.audioCategory || 'original';
    const audioLabel = it.audioTag || 'Original Audio';
    const audioStyle = audioCat === 'hindi'
      ? 'background:rgba(249,115,22,0.92); color:#fff; font-weight:800;'
      : (audioCat === 'bangla'
        ? 'background:rgba(34,197,94,0.92); color:#052e16; font-weight:800;'
        : 'background:rgba(56,189,248,0.9); color:#0f172a; font-weight:800;');

    return `
      <div class="importer-card" onclick="openMbHomeImportModalById('${escapeHtml(it.id)}')" style="cursor: pointer; position: relative;">
        <div class="importer-card-poster-wrap">
          <img src="${getOptimizedImageUrl(it.poster)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(it.title)}">
          <span class="latest-badge-tag" style="background: rgba(15, 23, 42, 0.88); color: #fbbf24; font-weight: 700; border: 1px solid rgba(251,191,36,0.4);">
            ${escapeHtml(it.sectionTitle || 'Home')}
          </span>
          <span class="latest-audio-pill-tag" style="${audioStyle}">
            ${escapeHtml(audioLabel)}
          </span>
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
          <div class="importer-card-sub" style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px;">
            <span>⭐ ${escapeHtml(it.rating || '7.8')} • ${it.type === 'series' ? 'Series' : 'Movie'}</span>
            <span>${escapeHtml(it.year || '2026')}</span>
          </div>
          <div style="margin-top: 8px;">
            ${actionBtn}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function openMbHomeImportModalById(id) {
  const it = _mbHomeFeedItems.find(x => String(x.id) === String(id));
  if (!it) return;
  if (it.alreadyImported && it.fobsId) {
    openExistingItemInStudio(it.fobsId, it.type);
    return;
  }
  state.lastMovieBoxItems = _mbHomeFeedItems;
  openImportModal(it);
}

window.loadMovieBoxHomeFeed = loadMovieBoxHomeFeed;
window.selectMbHomeSection = selectMbHomeSection;
window.applyMbHomeFeedFilters = applyMbHomeFeedFilters;
window.openMbHomeImportModalById = openMbHomeImportModalById;

// =========================================================================
// COMING SOON CRUD MANAGER
// =========================================================================
let _adminUpcomingList = [];

async function loadUpcomingTab() {
  const grid = document.getElementById('upcoming-admin-grid');
  if (!grid) return;
  grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:50px; color:#94a3b8;"><i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:#f472b6;"></i><div style="margin-top:10px;">Loading Coming Soon items...</div></div>`;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/upcoming?_t=${Date.now()}`);
    const data = await res.json();
    _adminUpcomingList = Array.isArray(data.upcoming) ? data.upcoming : [];
    const badge = document.getElementById('badge-upcoming-count');
    if (badge) badge.innerText = _adminUpcomingList.length;

    if (_adminUpcomingList.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:50px; color:#94a3b8;">No Coming Soon items yet. Click <strong>+ Add Coming Soon</strong> to add one!</div>`;
      return;
    }

    grid.innerHTML = _adminUpcomingList.map(u => {
      const leftB = u.badgeLeft || u.releaseDate || u.appointmentDate || 'Coming Soon';
      const rightB = u.badgeRight || u.year || 'Upcoming';
      const bCount = u.bookingsCount || 0;
      const safeTitleAttr = escapeHtml((u.title || '').replace(/'/g, ''));
      return `
      <div class="importer-card" onclick="openUpcomingBookings('${escapeHtml(u.id)}', '${safeTitleAttr}')" style="position:relative; cursor:pointer;">
        <div class="importer-card-poster-wrap">
          <img src="${getOptimizedImageUrl(u.poster || u.cover || '')}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(u.title || '')}">
          <span class="latest-badge-tag" style="background:rgba(244,114,182,0.92); color:#0f172a; font-weight:800;">
            ${escapeHtml(leftB)}
          </span>
          <span class="latest-audio-pill-tag" style="color:#38bdf8;">
            ${escapeHtml(rightB)}
          </span>
        </div>
        <div class="importer-card-info">
          <div class="importer-card-title" title="${escapeHtml(u.title || '')}">${escapeHtml(u.title || 'Untitled')}</div>
          <div class="importer-card-sub" style="display:flex; justify-content:space-between; font-size:11.5px;">
            <span>${escapeHtml(u.genre || 'Upcoming')}</span>
            <span style="color:#38bdf8; font-weight:700;"><i class="fa-solid fa-ticket"></i> ${bCount} Booked</span>
          </div>
          <div style="display:flex; gap:6px; margin-top:10px;">
            <button type="button" class="btn-primary" style="flex:1; padding:7px; font-size:11.5px; background:linear-gradient(135deg,#10b981,#059669); border:none; color:#fff; border-radius:10px; font-weight:700; cursor:pointer;" onclick="event.stopPropagation(); markUpcomingReleased('${escapeHtml(u.id)}', '${safeTitleAttr}', ${bCount})">
              <i class="fa-solid fa-bell"></i> Released &amp; Notify
            </button>
          </div>
          <div style="display:flex; gap:6px; margin-top:6px;">
            <button type="button" class="btn-secondary" style="flex:1; padding:7px; font-size:11.5px; color:#38bdf8; border-color:rgba(56,189,248,0.4);" onclick="event.stopPropagation(); openUpcomingBookings('${escapeHtml(u.id)}', '${safeTitleAttr}')">
              <i class="fa-solid fa-users"></i> Bookings (${bCount})
            </button>
            <button type="button" class="btn-secondary" style="padding:7px 10px; font-size:11.5px;" onclick="event.stopPropagation(); openUpcomingForm('${escapeHtml(u.id)}')">
              <i class="fa-solid fa-pen-to-square"></i> Edit
            </button>
            <button type="button" class="btn-danger" style="padding:7px 10px; font-size:11.5px; background:rgba(239,68,68,0.18); color:#f87171; border:1px solid rgba(239,68,68,0.4); border-radius:10px; cursor:pointer;" onclick="event.stopPropagation(); deleteUpcomingItem('${escapeHtml(u.id)}', '${safeTitleAttr}')">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        </div>
      </div>
    `;
    }).join('');
  } catch (err) {
    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:40px; color:#ef4444;">Failed to load Coming Soon: ${escapeHtml(err.message)}</div>`;
  }
}

async function openUpcomingBookings(id, title) {
  const panel = document.getElementById('upcoming-bookings-panel');
  const titleEl = document.getElementById('upcoming-bookings-title');
  const bodyEl = document.getElementById('upcoming-bookings-body');
  if (!panel || !bodyEl) return;
  panel.style.display = 'block';
  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-ticket" style="color:#38bdf8;"></i> Pre-Bookings: ${escapeHtml(title || id)}`;
  bodyEl.innerHTML = `<div style="text-align:center; padding:24px; color:#94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading who booked...</div>`;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    const res = await authFetch(`${API_BASE}/api/admin/upcoming/${encodeURIComponent(id)}/bookings?_t=${Date.now()}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed to load bookings');
    const records = Array.isArray(data.records) ? data.records : [];
    if (titleEl) {
      titleEl.innerHTML = `<i class="fa-solid fa-ticket" style="color:#38bdf8;"></i> Pre-Bookings: ${escapeHtml(title || id)} <span style="font-size:12px; background:rgba(56,189,248,0.18); color:#38bdf8; padding:3px 10px; border-radius:999px; margin-left:6px;">Total: ${data.totalCount || records.length}</span>`;
    }
    if (records.length === 0) {
      bodyEl.innerHTML = `<div style="text-align:center; padding:24px; color:#94a3b8;">${data.totalCount > 0 ? `Total ${data.totalCount} anonymous/local bookings recorded (no individual user accounts logged yet).` : 'এখনো কেউ বুকিং করেনি।'}</div>`;
      return;
    }
    bodyEl.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead>
          <tr style="text-align:left; color:#94a3b8; border-bottom:1px solid rgba(255,255,255,0.08);">
            <th style="padding:8px;">#</th>
            <th style="padding:8px;">User Name</th>
            <th style="padding:8px;">Email / ID</th>
            <th style="padding:8px;">Booked At</th>
          </tr>
        </thead>
        <tbody>
          ${records.map((r, i) => `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
              <td style="padding:8px; color:#64748b;">${i + 1}</td>
              <td style="padding:8px; color:#fff; font-weight:600;">${escapeHtml(r.name || 'Viewer')}</td>
              <td style="padding:8px; color:#38bdf8;">${escapeHtml(r.email || r.userId || 'Guest')}</td>
              <td style="padding:8px; color:#94a3b8;">${r.bookedAt ? new Date(r.bookedAt).toLocaleString() : '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    bodyEl.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444;">Error: ${escapeHtml(err.message)}</div>`;
  }
}

function closeUpcomingBookingsPanel() {
  const panel = document.getElementById('upcoming-bookings-panel');
  if (panel) panel.style.display = 'none';
}

function openUpcomingForm(id = '') {
  const card = document.getElementById('upcoming-form-card');
  const heading = document.getElementById('upcoming-form-heading');
  if (!card) return;
  const item = id ? _adminUpcomingList.find(x => String(x.id) === String(id)) : null;
  document.getElementById('up-id').value = item ? item.id : '';
  document.getElementById('up-title').value = item ? (item.title || '') : '';
  document.getElementById('up-type').value = item ? (item.mediaType || (item.type === 'series' ? 'series' : 'movie')) : 'movie';
  document.getElementById('up-release-date').value = item ? (item.releaseDate || item.appointmentDate || '') : '';
  document.getElementById('up-genre').value = item ? (item.genre || '') : '';
  document.getElementById('up-language').value = item ? (item.language || item.dubLanguage || '') : '';
  document.getElementById('up-year').value = item ? (item.year || '2026') : '2026';
  document.getElementById('up-badge-left').value = item ? (item.badgeLeft || '') : '';
  document.getElementById('up-badge-right').value = item ? (item.badgeRight || '') : '';
  document.getElementById('up-poster').value = item ? (item.poster || item.cover || '') : '';
  document.getElementById('up-trailer').value = item ? (item.trailerUrl || (typeof item.trailer === 'string' ? item.trailer : '') || '') : '';
  document.getElementById('up-description').value = item ? (item.description || item.overview || '') : '';
  if (heading) {
    heading.innerHTML = item
      ? `<i class="fa-solid fa-pen-to-square" style="color:#f472b6;"></i> Edit Coming Soon: ${escapeHtml(item.title)}`
      : `<i class="fa-solid fa-wand-magic-sparkles" style="color:#f472b6;"></i> Add New Coming Soon`;
  }
  card.style.display = 'block';
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function closeUpcomingForm() {
  const card = document.getElementById('upcoming-form-card');
  if (card) card.style.display = 'none';
}

async function saveUpcomingForm(e) {
  if (e) e.preventDefault();
  const payload = {
    id: document.getElementById('up-id').value.trim() || undefined,
    title: document.getElementById('up-title').value.trim(),
    mediaType: document.getElementById('up-type').value,
    type: document.getElementById('up-type').value,
    releaseDate: document.getElementById('up-release-date').value.trim() || 'Coming Soon',
    genre: document.getElementById('up-genre').value.trim() || 'Action, Drama',
    language: document.getElementById('up-language').value.trim() || 'Hindi Dubbed',
    year: document.getElementById('up-year').value.trim() || '2026',
    badgeLeft: document.getElementById('up-badge-left').value.trim(),
    badgeRight: document.getElementById('up-badge-right').value.trim(),
    poster: document.getElementById('up-poster').value.trim(),
    trailerUrl: document.getElementById('up-trailer').value.trim(),
    description: document.getElementById('up-description').value.trim()
  };
  try {
    const res = await authFetch(`${API_BASE}/api/admin/upcoming`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Save failed');
    showToast(payload.id ? 'Coming Soon updated!' : 'Coming Soon added!', 'success');
    closeUpcomingForm();
    loadUpcomingTab();
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
  }
}

async function deleteUpcomingItem(id, title) {
  if (!confirm(`Delete "${title || id}" from Coming Soon?`)) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/upcoming/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Delete failed');
    showToast('Deleted from Coming Soon!', 'success');
    loadUpcomingTab();
  } catch (err) {
    showToast(`Delete failed: ${err.message}`, 'error');
  }
}

async function markUpcomingReleased(id, title, bCount = 0) {
  const ok = confirm(`"${title || id}" রিলিজ হয়ে গেছে?\n\nএটি Coming Soon থেকে বাদ দেওয়া হবে এবং বুকিং করা সব ইউজারকে (${bCount} বুকিং) "Released Now" নোটিফিকেশন পাঠানো হবে।`);
  if (!ok) return;
  try {
    showToast(`Sending release notifications & removing "${title}" from Coming Soon...`, 'info', 2500);
    const res = await authFetch(`${API_BASE}/api/admin/upcoming/${encodeURIComponent(id)}/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title })
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Release failed');
    showToast(data.message || `Released! Notified ${data.notifiedUsers || 0} users.`, 'success', 5000);
    closeUpcomingBookingsPanel();
    loadUpcomingTab();
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
  }
}

async function syncUpcomingFromMovieBox() {
  try {
    showToast('MovieBox থেকে নতুন Coming Soon সিঙ্ক করা হচ্ছে...', 'info', 2500);
    const res = await authFetch(`${API_BASE}/api/admin/upcoming/sync-moviebox`, { method: 'POST' });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Sync failed');
    showToast(data.message || `Synced! Added ${data.added || 0} new items.`, 'success', 4500);
    loadUpcomingTab();
  } catch (err) {
    showToast(`Sync error: ${err.message}`, 'error');
  }
}

window.loadUpcomingTab = loadUpcomingTab;
window.openUpcomingForm = openUpcomingForm;
window.closeUpcomingForm = closeUpcomingForm;
window.saveUpcomingForm = saveUpcomingForm;
window.deleteUpcomingItem = deleteUpcomingItem;
window.openUpcomingBookings = openUpcomingBookings;
window.closeUpcomingBookingsPanel = closeUpcomingBookingsPanel;
window.markUpcomingReleased = markUpcomingReleased;
window.syncUpcomingFromMovieBox = syncUpcomingFromMovieBox;

// =========================================================================
// OFFICIAL MOVIEBOX (officialmoviebox.com) NATIVE FULL WEB MIRROR + 1-CLICK AUTO-IMPORT
// =========================================================================
let _ombMode = 'home';
let _ombPage = 1;
let _ombKeyword = '';
let _ombItemsMap = new Map();

function switchOfficialMbMode(mode, btn) {
  _ombMode = mode || 'home';
  _ombPage = 1;
  if (_ombMode !== 'search') _ombKeyword = '';
  document.querySelectorAll('#omb-nav-pills .omb-pill').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const sortEl = document.getElementById('omb-sort-select');
  if (sortEl) {
    sortEl.style.display = (_ombMode === 'movies' || _ombMode === 'series' || _ombMode === 'anime') ? 'inline-block' : 'none';
  }
  loadOfficialMovieBoxBrowser(1, false);
}

function searchOfficialMovieBox() {
  const input = document.getElementById('omb-search-input');
  const kw = (input?.value || '').trim();
  if (!kw) {
    switchOfficialMbMode('home', document.querySelector('#omb-nav-pills .omb-pill[data-omb-mode="home"]'));
    return;
  }
  _ombMode = 'search';
  _ombKeyword = kw;
  _ombPage = 1;
  document.querySelectorAll('#omb-nav-pills .omb-pill').forEach(b => b.classList.remove('active'));
  const sortEl = document.getElementById('omb-sort-select');
  if (sortEl) sortEl.style.display = 'none';
  loadOfficialMovieBoxBrowser(1, false);
}

function renderOmbCardHtml(it) {
  _ombItemsMap.set(String(it.id), it);
  const audioCat = it.audioCategory || 'original';
  const badgeStyle = audioCat === 'hindi'
    ? 'background:rgba(249,115,22,0.94); color:#fff;'
    : (audioCat === 'bangla'
      ? 'background:rgba(34,197,94,0.94); color:#052e16;'
      : 'background:rgba(56,189,248,0.92); color:#0f172a;');

  return `
    <div class="omb-card" onclick="openOfficialMbItemImport('${escapeHtml(it.id)}')">
      <div class="omb-poster-box">
        <img src="${getOptimizedImageUrl(it.poster)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(it.title)}">
        <span class="omb-badge-tl" style="${badgeStyle}">${escapeHtml(it.audioTag || 'Original')}</span>
        <span class="omb-badge-tr">⭐ ${escapeHtml(it.rating || '7.8')}</span>
        ${it.alreadyImported ? `<span class="omb-badge-imported"><i class="fa-solid fa-check"></i> In FOBS TV</span>` : ''}
      </div>
      <div class="omb-card-body">
        <div class="omb-card-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
        <div class="omb-card-meta">
          <span>${it.type === 'series' ? 'TV Series' : 'Movie'}</span>
          <span>${escapeHtml(it.year || '2026')}</span>
        </div>
      </div>
    </div>
  `;
}

async function loadOfficialMovieBoxBrowser(page = 1, append = false, forceRefresh = false) {
  const body = document.getElementById('official-mb-body');
  if (!body) return;

  _ombPage = page;
  const sort = document.getElementById('omb-sort-select')?.value || 'Latest';
  const region = document.getElementById('omb-region-select')?.value || 'bd_in';

  if (!append) {
    _ombItemsMap.clear();
    body.innerHTML = `
      <div style="text-align:center; padding: 64px 20px;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: #f43f5e; margin-bottom: 12px;"></i>
        <div style="font-size: 15px; font-weight: 700; color: #fff;">Loading officialmoviebox.com (${escapeHtml(_ombMode.toUpperCase())})...</div>
        <div style="font-size: 12.5px; color: #94a3b8; margin-top: 4px;">Click any Movie or TV Series to open 1-Click Auto-Detect Import</div>
      </div>
    `;
  }

  try {
    const qs = new URLSearchParams({
      mode: _ombMode,
      region,
      page: String(page),
      sort,
      keyword: _ombKeyword,
      refresh: forceRefresh ? 'true' : 'false'
    });
    const res = await authFetch(`${API_BASE}/api/admin/moviebox/official-browse?${qs.toString()}`);
    const data = await res.json();
    if (!data || !data.success) {
      if (!append) {
        body.innerHTML = `<div style="text-align:center; padding: 50px; color: #ef4444;">Failed to load officialmoviebox.com: ${escapeHtml(data?.error || 'Network error')}</div>`;
      }
      return;
    }

    if (data.mode === 'home') {
      const heroHtml = (data.heroBanners && data.heroBanners.length > 0)
        ? `
          <div class="omb-section-head">
            <div class="omb-section-title"><i class="fa-solid fa-fire" style="color:#f43f5e;"></i> Featured Spotlight</div>
          </div>
          <div class="omb-hero-strip">
            ${data.heroBanners.slice(0, 6).map(h => {
              _ombItemsMap.set(String(h.id), h);
              return `
                <div class="omb-hero-card" onclick="openOfficialMbItemImport('${escapeHtml(h.id)}')">
                  <img src="${getOptimizedImageUrl(h.backdrop || h.poster)}" loading="lazy" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(h.title)}">
                  <div class="omb-hero-overlay">
                    <div style="display:flex; gap:6px; align-items:center;">
                      <span style="font-size:10px; font-weight:800; padding:2px 8px; border-radius:999px; background:#f43f5e; color:#fff;">${escapeHtml(h.sectionTitle || 'Featured')}</span>
                      <span style="font-size:11px; font-weight:700; color:#fbbf24;">⭐ ${escapeHtml(h.rating || '8.0')}</span>
                      ${h.alreadyImported ? `<span style="font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px; background:#10b981; color:#022c22;">✓ In FOBS TV</span>` : ''}
                    </div>
                    <div style="font-size:15px; font-weight:800; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(h.title)}</div>
                    <div style="font-size:11.5px; color:#cbd5e1;">${h.type === 'series' ? 'TV Series' : 'Movie'} • ${escapeHtml(h.year || '2026')} • Click to Auto-Import</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : '';

      window._ombAllHomeSections = Array.isArray(data.sections) ? data.sections : [];
      window._ombShownSectionsCount = 20;

      const renderSectionsChunk = (slice) => slice.map(sec => `
        <div class="omb-section-block">
          <div class="omb-section-head">
            <div class="omb-section-title">${escapeHtml(sec.title)} <span style="font-size:12px; color:#94a3b8; font-weight:600;">(${sec.items.length})</span></div>
          </div>
          <div class="omb-row">
            ${sec.items.map(renderOmbCardHtml).join('')}
          </div>
        </div>
      `).join('');

      const initialHtml = renderSectionsChunk(window._ombAllHomeSections.slice(0, window._ombShownSectionsCount));
      const rem = window._ombAllHomeSections.length - window._ombShownSectionsCount;
      const moreBtn = rem > 0
        ? `<div id="omb-more-sections-wrap" style="text-align:center; margin: 18px 0 12px;">
             <button type="button" class="btn-primary glow" onclick="loadMoreOfficialMbSections()" style="padding: 10px 26px;">
               <i class="fa-solid fa-angles-down"></i> Load More Sections (${rem} more)
             </button>
           </div>`
        : '';

      body.innerHTML = heroHtml + `<div id="omb-sections-container">${initialHtml}</div>` + moreBtn;
      window.loadMoreOfficialMbSections = function () {
        const container = document.getElementById('omb-sections-container');
        const wrap = document.getElementById('omb-more-sections-wrap');
        if (!container) return;
        const start = window._ombShownSectionsCount || 8;
        const nextEnd = start + 8;
        const chunk = (window._ombAllHomeSections || []).slice(start, nextEnd);
        window._ombShownSectionsCount = nextEnd;
        container.insertAdjacentHTML('beforeend', renderSectionsChunk(chunk));
        const left = (window._ombAllHomeSections || []).length - nextEnd;
        if (left <= 0 && wrap) {
          wrap.remove();
        } else if (wrap) {
          const btn = wrap.querySelector('button');
          if (btn) btn.innerHTML = `<i class="fa-solid fa-angles-down"></i> Load More Sections (${left} more)`;
        }
      };
      return;
    }

    // Grid modes: trending, movies, series, anime, search
    const items = Array.isArray(data.items) ? data.items : [];
    const cardsHtml = items.map(renderOmbCardHtml).join('');
    const loadMoreHtml = data.hasMore
      ? `<div id="omb-load-more-wrap" style="text-align:center; margin: 22px 0 10px;">
           <button type="button" class="btn-primary glow" onclick="loadOfficialMovieBoxBrowser(${page + 1}, true)" style="padding: 10px 26px;">
             <i class="fa-solid fa-angles-down"></i> Load More (Page ${page + 1})
           </button>
         </div>`
      : '';

    if (append) {
      const gridEl = document.getElementById('omb-results-grid');
      const oldMore = document.getElementById('omb-load-more-wrap');
      if (oldMore) oldMore.remove();
      if (gridEl) gridEl.insertAdjacentHTML('beforeend', cardsHtml);
      if (loadMoreHtml) body.insertAdjacentHTML('beforeend', loadMoreHtml);
    } else {
      const heading = _ombMode === 'search'
        ? `Search results for "${escapeHtml(_ombKeyword)}" (${items.length})`
        : `${escapeHtml(_ombMode.toUpperCase())} — ${escapeHtml(sort)} (${items.length})`;
      body.innerHTML = `
        <div class="omb-section-head">
          <div class="omb-section-title">${heading}</div>
        </div>
        ${items.length > 0
          ? `<div class="omb-grid" id="omb-results-grid">${cardsHtml}</div>${loadMoreHtml}`
          : `<div style="text-align:center; padding: 50px; color: #94a3b8;">No titles found.</div>`
        }
      `;
    }
  } catch (err) {
    if (!append) {
      body.innerHTML = `<div style="text-align:center; padding: 50px; color: #ef4444;">Error: ${escapeHtml(err.message)}</div>`;
    }
  }
}

function openOfficialMbItemImport(id) {
  const it = _ombItemsMap.get(String(id));
  if (!it) return;
  state.lastMovieBoxItems = Array.from(_ombItemsMap.values());
  // Always open the Auto-Detect Import Modal (just like before!) so admin can auto-detect & import immediately
  openImportModal(it);
}

window.switchOfficialMbMode = switchOfficialMbMode;
window.searchOfficialMovieBox = searchOfficialMovieBox;
window.loadOfficialMovieBoxBrowser = loadOfficialMovieBoxBrowser;
window.openOfficialMbItemImport = openOfficialMbItemImport;

// =========================================================================
// FOBS AI ASSISTANT — SIDEBAR TAB + FLOATING CHATBOT WITH PERSISTENT HISTORY
// =========================================================================
let _fobsAiHistory = [];
let _fobsAiBusy = false;
let _fobsAiHistoryLoaded = false;
let _fobsAiPendingAttachments = [];

function renderFobsAiAttachBars() {
  const bars = [
    document.getElementById('fobs-ai-attach-bar'),
    document.getElementById('fobs-ai-page-attach-bar')
  ].filter(Boolean);
  bars.forEach(bar => {
    if (_fobsAiPendingAttachments.length === 0) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    bar.innerHTML = _fobsAiPendingAttachments.map((a, idx) => `
      <div style="display:flex; align-items:center; gap:6px; padding:4px 8px; border-radius:8px; background:rgba(30,41,59,0.95); border:1px solid rgba(56,189,248,0.35); font-size:11.5px; color:#e2e8f0;">
        ${a.isImage ? `<img src="${a.dataBase64}" style="width:24px;height:24px;border-radius:4px;object-fit:cover;">` : `<i class="fa-solid fa-file-lines" style="color:#38bdf8;"></i>`}
        <span style="max-width:140px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(a.name)}</span>
        <button type="button" onclick="removeFobsAiAttachment(${idx})" style="background:none;border:none;color:#f87171;cursor:pointer;font-size:12px;padding:0 2px;">✕</button>
      </div>
    `).join('');
  });
}

function removeFobsAiAttachment(idx) {
  _fobsAiPendingAttachments.splice(idx, 1);
  renderFobsAiAttachBars();
}

async function handleFobsAiFilesSelected(inputEl) {
  const files = Array.from(inputEl?.files || []);
  if (files.length === 0) return;
  for (const f of files.slice(0, 4)) {
    if (f.size > 20 * 1024 * 1024) {
      showToast(`File too large (>20MB): ${f.name}`, 'warning');
      continue;
    }
    const dataBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('File read failed'));
      reader.readAsDataURL(f);
    }).catch(() => '');
    if (!dataBase64) continue;
    _fobsAiPendingAttachments.push({
      name: f.name,
      mimeType: f.type || 'application/octet-stream',
      size: f.size,
      isImage: /^image\//i.test(f.type || '') || /\.(png|jpe?g|webp|gif)$/i.test(f.name),
      dataBase64
    });
  }
  if (_fobsAiPendingAttachments.length > 4) _fobsAiPendingAttachments = _fobsAiPendingAttachments.slice(-4);
  if (inputEl) inputEl.value = '';
  renderFobsAiAttachBars();
}

function formatAiMarkdown(raw) {
  let html = escapeHtml(String(raw || ''));
  // Inline code `...`
  html = html.replace(/`([^`]+)`/g, '<code style="background:rgba(15,23,42,0.85);padding:1px 6px;border-radius:5px;color:#38bdf8;font-size:12px;">$1</code>');
  // Bold **...**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#fff;">$1</strong>');
  // Clean leftover markdown bullets (* or -) at start of lines
  html = html.replace(/(^|\n)\s*[\*\-]\s+/g, '$1• ');
  // Italic *...*
  html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  // Line breaks
  html = html.replace(/\n/g, '<br>');
  return html;
}

function renderAiMediaCardsHtml(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return '';
  const itemsHtml = cards.map(c => {
    const aud = String(c.audio || '').trim();
    const isHi = /hindi/i.test(aud);
    const isBn = /bangla|bengali/i.test(aud);
    const audStyle = isHi
      ? 'background:rgba(249,115,22,0.94);color:#fff;'
      : (isBn ? 'background:rgba(34,197,94,0.94);color:#052e16;' : 'background:rgba(56,189,248,0.92);color:#0f172a;');
    const audLabel = isHi ? 'Hindi' : (isBn ? 'Bangla' : (aud || 'Original'));
    const typeLabel = c.type === 'series' ? 'Series' : 'Movie';
    return `<div class="fobs-ai-mcard"><div class="fobs-ai-mcard-poster"><img src="${getOptimizedImageUrl(c.poster)}" loading="lazy" onerror="this.onerror=null;this.src='/assets/fobs_logo.png'" alt="${escapeHtml(c.title)}"><span class="fobs-ai-mcard-audio" style="${audStyle}">${escapeHtml(audLabel)}</span>${c.rating ? `<span class="fobs-ai-mcard-rating">⭐ ${escapeHtml(c.rating)}</span>` : ''}</div><div class="fobs-ai-mcard-info"><div class="fobs-ai-mcard-title" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</div><div class="fobs-ai-mcard-meta"><span>${escapeHtml(c.year || '2026')}</span><span>${typeLabel}</span></div></div></div>`;
  }).join('');
  return `<div class="fobs-ai-cards-row">${itemsHtml}</div>`;
}

function renderFobsAiMessagesToAllContainers() {
  const containers = [
    document.getElementById('fobs-ai-messages'),
    document.getElementById('fobs-ai-page-messages')
  ].filter(Boolean);

  const welcomeHtml = `<div class="fobs-ai-msg model"><div class="fobs-ai-text">হ্যালো অ্যাডমিন! 👋 আমি <strong>FOBS AI Assistant</strong>।<br>আপনি কোনো মুভি/সিরিজ অ্যাড, এডিট বা ডিলিট করতে বললে আমি আগে <strong>MovieBox + TMDB-এর সম্পূর্ণ ডিটেইলস ও পোস্টার</strong> দেখাবো এবং আপনার কনফার্মেশন পাওয়ার পরই অ্যাকশন নেব!</div></div>`;

  const msgsHtml = _fobsAiHistory.length === 0
    ? welcomeHtml
    : _fobsAiHistory.map(m => {
        const cls = m.role === 'user' ? 'user' : 'model';
        const actions = Array.isArray(m.actions) ? m.actions : [];
        const pills = actions.length > 0
          ? `<div class="fobs-ai-actions-strip">${actions.map(a => {
              const ok = a.ok !== false;
              const st = ok ? '' : ' style="background:rgba(239,68,68,0.16);color:#fca5a5;border-color:rgba(239,68,68,0.4);"';
              return `<span class="fobs-ai-action-pill"${st}>${ok ? '⚡' : '⚠️'} ${escapeHtml(a.tool)}</span>`;
            }).join('')}</div>`
          : '';
        const cardsHtml = cls === 'model' ? renderAiMediaCardsHtml(m.mediaCards) : '';
        const attPills = (cls === 'user' && Array.isArray(m.attachments) && m.attachments.length > 0)
          ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px;">${m.attachments.map(a => `<span style="font-size:10.5px;padding:2px 7px;border-radius:6px;background:rgba(15,23,42,0.45);border:1px solid rgba(255,255,255,0.2);">${a.isImage ? '🖼️' : '📎'} ${escapeHtml(a.name)}</span>`).join('')}</div>`
          : '';
        const bodyHtml = cls === 'model' ? formatAiMarkdown(m.text || '') : escapeHtml(m.text || '').replace(/\n/g, '<br>');
        return `<div class="fobs-ai-msg ${cls}">${pills}${attPills}${cardsHtml}<div class="fobs-ai-text">${bodyHtml}</div></div>`;
      }).join('');

  containers.forEach(box => {
    box.innerHTML = msgsHtml;
    box.scrollTop = box.scrollHeight;
  });
}

async function loadFobsAiHistory(force = false) {
  if (_fobsAiHistoryLoaded && !force) {
    renderFobsAiMessagesToAllContainers();
    return;
  }
  try {
    const res = await authFetch(`${API_BASE}/api/admin/ai-chat/history`);
    const data = await res.json();
    if (data && data.success && Array.isArray(data.history)) {
      _fobsAiHistory = data.history;
      _fobsAiHistoryLoaded = true;
    }
  } catch (_) {}
  renderFobsAiMessagesToAllContainers();
}

function toggleFobsAiChat() {
  const drawer = document.getElementById('fobs-ai-drawer');
  if (!drawer) return;
  drawer.classList.toggle('open');
  if (drawer.classList.contains('open')) {
    loadFobsAiHistory();
    setTimeout(() => document.getElementById('fobs-ai-input')?.focus(), 80);
  }
}

async function clearFobsAiChat() {
  try {
    await authFetch(`${API_BASE}/api/admin/ai-chat/history`, { method: 'DELETE' });
  } catch (_) {}
  _fobsAiHistory = [];
  _fobsAiHistoryLoaded = true;
  renderFobsAiMessagesToAllContainers();
  showToast('AI চ্যাট হিস্ট্রি ক্লিয়ার করা হয়েছে', 'info');
}

function sendFobsAiQuick(text, isPage = false) {
  const inp = document.getElementById(isPage ? 'fobs-ai-page-input' : 'fobs-ai-input');
  if (inp) inp.value = text;
  sendFobsAiMessage(isPage);
}

async function sendFobsAiMessage(isPage = false) {
  if (_fobsAiBusy) return;
  const inp = document.getElementById(isPage ? 'fobs-ai-page-input' : 'fobs-ai-input');
  const btn = document.getElementById(isPage ? 'fobs-ai-page-send-btn' : 'fobs-ai-send-btn');
  const text = (inp?.value || '').trim();
  const attachmentsToSend = _fobsAiPendingAttachments.slice();
  if (!text && attachmentsToSend.length === 0) return;

  _fobsAiBusy = true;
  if (inp) inp.value = '';
  _fobsAiPendingAttachments = [];
  renderFobsAiAttachBars();
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; }

  const prevHistory = _fobsAiHistory.slice();
  _fobsAiHistory.push({
    role: 'user',
    text: text || `📎 ${attachmentsToSend.map(a => a.name).join(', ')}`,
    attachments: attachmentsToSend.map(a => ({ name: a.name, isImage: a.isImage }))
  });
  renderFobsAiMessagesToAllContainers();

  const containers = [
    document.getElementById('fobs-ai-messages'),
    document.getElementById('fobs-ai-page-messages')
  ].filter(Boolean);
  containers.forEach(box => {
    const t = document.createElement('div');
    t.className = 'fobs-ai-msg model fobs-ai-thinking-tmp';
    t.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#38bdf8;"></i> ডিটেইলস চেক করছি...';
    box.appendChild(t);
    box.scrollTop = box.scrollHeight;
  });

  try {
    const res = await authFetch(`${API_BASE}/api/admin/ai-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        history: prevHistory,
        attachments: attachmentsToSend.map(a => ({ name: a.name, mimeType: a.mimeType, dataBase64: a.dataBase64 }))
      })
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'AI request failed');

    if (Array.isArray(data.history)) {
      _fobsAiHistory = data.history;
    } else {
      _fobsAiHistory.push({ role: 'model', text: data.reply || 'সম্পন্ন হয়েছে।', actions: data.actionsExecuted || [] });
    }
    _fobsAiHistoryLoaded = true;
    renderFobsAiMessagesToAllContainers();
  } catch (err) {
    _fobsAiHistory.push({ role: 'model', text: `⚠️ Error: ${err.message}` });
    renderFobsAiMessagesToAllContainers();
  } finally {
    _fobsAiBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = isPage ? '<i class="fa-solid fa-paper-plane"></i> Send' : '<i class="fa-solid fa-paper-plane"></i>';
    }
  }
}

window.loadFobsAiHistory = loadFobsAiHistory;
window.toggleFobsAiChat = toggleFobsAiChat;
window.clearFobsAiChat = clearFobsAiChat;
window.sendFobsAiQuick = sendFobsAiQuick;
window.sendFobsAiMessage = sendFobsAiMessage;
window.handleFobsAiFilesSelected = handleFobsAiFilesSelected;
window.removeFobsAiAttachment = removeFobsAiAttachment;






// ============================================================
// MDL-STYLE RATINGS & REVIEWS MODERATION (v3.3.5)
// ============================================================
let _adminRevFilter = 'all';
let _adminRevTimer = null;

function setAdminReviewsFilter(filterKey) {
  _adminRevFilter = filterKey || 'all';
  document.querySelectorAll('.admin-rev-filter').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === _adminRevFilter);
  });
  loadAdminReviews();
}

function debounceAdminReviewsSearch() {
  clearTimeout(_adminRevTimer);
  _adminRevTimer = setTimeout(loadAdminReviews, 250);
}

async function loadAdminReviews() {
  const container = document.getElementById('admin-reviews-list');
  if (!container) return;
  const q = (document.getElementById('reviews-search-input')?.value || '').trim();
  container.innerHTML = '<div class="card glass" style="padding:26px; text-align:center; color:#94a3b8;">Loading Ratings &amp; Reviews...</div>';

  try {
    const qs = new URLSearchParams({ filter: _adminRevFilter, q, limit: '200' });
    const res = await authFetch(`${API_BASE}/api/admin/reviews?${qs.toString()}`);
    const data = await res.json();
    if (!data || !data.success) throw new Error(data?.error || 'Failed');

    const c = data.counts || { total: 0, reported: 0, hidden: 0 };
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('rev-cnt-all', c.total || 0);
    setTxt('rev-cnt-reported', c.reported || 0);
    setTxt('rev-cnt-hidden', c.hidden || 0);
    const repBadge = document.getElementById('badge-reviews-reported');
    if (repBadge) {
      repBadge.textContent = String(c.reported || 0);
      repBadge.style.display = (c.reported || 0) > 0 ? 'inline-flex' : 'none';
    }

    const list = Array.isArray(data.reviews) ? data.reviews : [];
    if (list.length === 0) {
      container.innerHTML = '<div class="card glass" style="padding:30px; text-align:center; color:#64748b;">No reviews found for this filter.</div>';
      return;
    }

    container.innerHTML = list.map(r => {
      const rxParts = Object.entries(r.reactionCounts || {}).filter(([, n]) => n > 0).map(([k, n]) => `${k}:${n}`).join(' · ');
      const cmtsHtml = (r.comments || []).map(cm => `
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center; background:rgba(15,23,42,0.7); border-radius:6px; padding:6px 10px; font-size:12px;">
          <div>
            <b style="color:${cm.role === 'admin' ? '#00f2fe' : '#e2e8f0'};">${escapeHtml(cm.userName || 'Viewer')}:</b>
            <span style="color:#cbd5e1;">${escapeHtml(cm.text || '')}</span>
            <span style="color:#64748b; font-size:10.5px; margin-left:6px;">(${(cm.replies || []).length} replies)</span>
          </div>
          <button type="button" class="btn-icon delete" title="Delete comment" onclick="adminDeleteReviewComment('${escapeHtml(r.mediaId)}','${escapeHtml(r.id)}','${escapeHtml(cm.id)}')">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      `).join('');

      return `
        <div class="card glass" style="padding:14px; border-left:3px solid ${r.isHidden ? '#ef4444' : ((r.reportsCount || 0) > 0 ? '#f59e0b' : '#00f2fe')};">
          <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:flex-start;">
            <div>
              <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <strong style="color:#f8fafc; font-size:14px;">${escapeHtml(r.userName || 'Viewer')}</strong>
                <span style="font-size:11px; color:#64748b;">(${escapeHtml(r.userId || '')})</span>
                <span style="background:rgba(0,242,254,0.14); color:#00f2fe; border-radius:999px; padding:2px 8px; font-size:11.5px; font-weight:800;">★ ${Number(r.rating || 0).toFixed(1)}</span>
                <span style="font-size:11px; color:#94a3b8; text-transform:capitalize;">${escapeHtml(r.status || 'completed')}</span>
                ${r.isSpoiler ? '<span style="background:rgba(245,158,11,0.2); color:#fbbf24; border-radius:999px; padding:2px 7px; font-size:10.5px; font-weight:700;">Spoiler</span>' : ''}
                ${r.isHidden ? '<span style="background:rgba(239,68,68,0.2); color:#fca5a5; border-radius:999px; padding:2px 7px; font-size:10.5px; font-weight:700;">HIDDEN</span>' : ''}
                ${(r.reportsCount || 0) > 0 ? `<span style="background:rgba(245,158,11,0.25); color:#fde68a; border-radius:999px; padding:2px 7px; font-size:10.5px; font-weight:700;">⚑ ${r.reportsCount} Reported</span>` : ''}
              </div>
              <div style="font-size:12px; color:#94a3b8; margin-top:3px;">
                Media: <b style="color:#cbd5e1;">${escapeHtml(r.mediaTitle || r.mediaId)}</b> (${escapeHtml(r.mediaId)}) · ${formatDate(r.createdAt)}
              </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn-secondary" style="font-size:11.5px; padding:5px 10px;" onclick="adminReplyReview('${escapeHtml(r.mediaId)}','${escapeHtml(r.id)}')">
                <i class="fa-solid fa-reply"></i> Reply
              </button>
              <button type="button" class="btn-secondary" style="font-size:11.5px; padding:5px 10px;" onclick="adminToggleHideReview('${escapeHtml(r.mediaId)}','${escapeHtml(r.id)}', ${r.isHidden ? 'false' : 'true'})">
                <i class="fa-solid ${r.isHidden ? 'fa-eye' : 'fa-eye-slash'}"></i> ${r.isHidden ? 'Unhide' : 'Hide'}
              </button>
              <button type="button" class="btn-secondary" style="font-size:11.5px; padding:5px 10px; color:#fbbf24;" onclick="adminBanReviewUser('${escapeHtml(r.userId || '')}')">
                <i class="fa-solid fa-ban"></i> Mute/Ban
              </button>
              <button type="button" class="btn-secondary" style="font-size:11.5px; padding:5px 10px; color:#fca5a5;" onclick="adminDeleteReview('${escapeHtml(r.mediaId)}','${escapeHtml(r.id)}')">
                <i class="fa-solid fa-trash"></i> Delete
              </button>
            </div>
          </div>
          ${r.headline ? `<div style="margin-top:8px; font-weight:700; color:#f1f5f9; font-size:13.5px;">${escapeHtml(r.headline)}</div>` : ''}
          ${r.text ? `<div style="margin-top:4px; color:#cbd5e1; font-size:13px; white-space:pre-wrap;">${escapeHtml(r.text)}</div>` : ''}
          ${r.imageUrl ? `<div style="margin-top:8px;"><img src="${escapeHtml(r.imageUrl)}" style="max-height:140px; border-radius:8px; border:1px solid rgba(148,163,184,0.2);"></div>` : ''}
          <div style="margin-top:8px; font-size:11.5px; color:#94a3b8;">
            Reactions (${r.totalReactions || 0}): ${escapeHtml(rxParts || 'None')} · Comments: ${r.commentsCount || 0}
          </div>
          ${cmtsHtml ? `<div style="margin-top:8px; display:flex; flex-direction:column; gap:5px;">${cmtsHtml}</div>` : ''}
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="card glass" style="padding:26px; text-align:center; color:#fca5a5;">Failed to load reviews: ${escapeHtml(err.message)}</div>`;
  }
}

async function adminDeleteReview(mediaId, reviewId) {
  if (!confirm('Permanently delete this review?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reviews/${encodeURIComponent(mediaId)}/${encodeURIComponent(reviewId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data && data.success) { showAdminToast('Review deleted'); loadAdminReviews(); }
    else showAdminToast(data?.error || 'Delete failed', 'error');
  } catch (e) { showAdminToast(e.message, 'error'); }
}

async function adminToggleHideReview(mediaId, reviewId, hide) {
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reviews/${encodeURIComponent(mediaId)}/${encodeURIComponent(reviewId)}/hide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isHidden: Boolean(hide) })
    });
    const data = await res.json();
    if (data && data.success) { showAdminToast(hide ? 'Review hidden' : 'Review unhidden'); loadAdminReviews(); }
    else showAdminToast(data?.error || 'Failed', 'error');
  } catch (e) { showAdminToast(e.message, 'error'); }
}

async function adminReplyReview(mediaId, reviewId) {
  const text = prompt('Official FOBS TV Admin reply:');
  if (!text || !text.trim()) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reviews/${encodeURIComponent(mediaId)}/${encodeURIComponent(reviewId)}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.trim() })
    });
    const data = await res.json();
    if (data && data.success) { showAdminToast('Admin reply posted'); loadAdminReviews(); }
    else showAdminToast(data?.error || 'Failed', 'error');
  } catch (e) { showAdminToast(e.message, 'error'); }
}

async function adminDeleteReviewComment(mediaId, reviewId, commentId) {
  if (!confirm('Delete this comment?')) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reviews/${encodeURIComponent(mediaId)}/${encodeURIComponent(reviewId)}/comment/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data && data.success) { showAdminToast('Comment deleted'); loadAdminReviews(); }
    else showAdminToast(data?.error || 'Failed', 'error');
  } catch (e) { showAdminToast(e.message, 'error'); }
}

async function adminBanReviewUser(identifier) {
  if (!identifier) return;
  const doBan = confirm(`Mute/Ban user "${identifier}" from posting reviews? (Cancel = abort)`);
  if (!doBan) return;
  try {
    const res = await authFetch(`${API_BASE}/api/admin/reviews/ban-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, banned: true })
    });
    const data = await res.json();
    if (data && data.success) showAdminToast('User muted/banned from reviews');
    else showAdminToast(data?.error || 'Failed', 'error');
  } catch (e) { showAdminToast(e.message, 'error'); }
}
