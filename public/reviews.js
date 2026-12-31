// ============================================================
// FOBS TV v3.3.5 — MDL + Facebook Style Ratings & Reviews Module
// Strict On-Demand Loading: Fetches ONLY for the active movie/series.
// Zero-Blink Design: No backdrop-filter or heavy card animations.
// ============================================================
(function () {
  'use strict';

  const REACTIONS = [
    { key: 'like', emoji: '👍', label: 'Like', color: '#38bdf8' },
    { key: 'love', emoji: '❤️', label: 'Love', color: '#fb7185' },
    { key: 'fire', emoji: '🔥', label: 'Fire', color: '#fb923c' },
    { key: 'haha', emoji: '😂', label: 'Haha', color: '#facc15' },
    { key: 'wow', emoji: '😮', label: 'Wow', color: '#c084fc' },
    { key: 'sad', emoji: '😢', label: 'Sad', color: '#60a5fa' }
  ];

  const STATUS_LABELS = {
    watching: { text: 'Watching', cls: 'watching' },
    completed: { text: 'Completed', cls: 'completed' },
    dropped: { text: 'Dropped', cls: 'dropped' }
  };

  const state = {
    mediaId: null,
    mediaTitle: '',
    mediaType: 'movie',
    sort: 'helpful',
    hideSpoilers: false,
    page: 1,
    hasMore: false,
    totalFiltered: 0,
    summary: null,
    reviews: [],
    myReview: null,
    loading: false,
    requestSeq: 0,
    modalRating: 8.5,
    modalStatus: 'completed',
    modalImageData: '',
    modalEditingId: null,
    expandedComments: new Set(),
    revealedSpoilers: new Set(),
    openReactionPickerFor: null,
    replyTarget: {} // reviewId -> { commentId, replyToName }
  };

  function getApiBase() {
    try {
      if (typeof window.getApiBaseUrl === 'function') {
        const b = window.getApiBaseUrl();
        if (b) return b.replace(/\/+$/, '');
      }
      if (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL) {
        return window.API_BASE_URL.replace(/\/+$/, '');
      }
    } catch (_) {}
    return '';
  }

  function isTvMode() {
    try {
      if (window.FOBS_IS_TV_EDITION === true) return true;
      if (document.body && (document.body.classList.contains('is-tv-mode') || document.body.classList.contains('tv-mode'))) return true;
    } catch (_) {}
    return false;
  }

  function getCurrentUser() {
    try {
      const raw = JSON.parse(localStorage.getItem('fobs_user') || 'null');
      if (raw && (raw.googleId || raw.id || raw.email || raw.name)) return raw;
    } catch (_) {}
    if (window.currentUser && (window.currentUser.googleId || window.currentUser.id || window.currentUser.email)) {
      return window.currentUser;
    }
    return null;
  }

  function getViewerIdentity() {
    const u = getCurrentUser();
    if (!u) return { userId: '', userName: '', userEmail: '', userAvatar: '', loggedIn: false };
    const id = String(u.googleId || u.id || u.email || '').trim();
    return {
      userId: id,
      userName: String(u.name || u.displayName || (u.email ? u.email.split('@')[0] : 'Viewer')).trim(),
      userEmail: String(u.email || '').trim(),
      userAvatar: String(u.picture || u.avatar || '').trim(),
      loggedIn: Boolean(id)
    };
  }

  function getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const tok = localStorage.getItem('fobs_auth_token') || '';
      if (tok) headers.Authorization = `Bearer ${tok}`;
    } catch (_) {}
    return headers;
  }

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRelTime(dateStr) {
    if (!dateStr) return 'Just now';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Just now';
    const diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return d.toLocaleDateString();
  }

  function getRatingColor(val) {
    const n = Number(val) || 0;
    if (n >= 8.5) return '#00e676';
    if (n >= 7.0) return '#00f2fe';
    if (n >= 5.0) return '#facc15';
    return '#ff5252';
  }

  function formatRating1(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return '0.0';
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function avatarUrl(url, name) {
    if (url && typeof url === 'string' && url.trim() && !/dicebear\.com/i.test(url)) {
      const clean = url.trim();
      if (clean.startsWith('/uploads/')) return `${getApiBase()}${clean}`;
      return clean;
    }
    const ch = String(name || 'U').trim().charAt(0).toUpperCase() || 'U';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#1e293b"/><text x="32" y="40" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="700" fill="#00f2fe">${ch}</text></svg>`)}`;
  }

  function toast(msg) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg);
    } else {
      console.log('[Reviews]', msg);
    }
  }

  function requireSignIn() {
    const viewer = getViewerIdentity();
    if (viewer.loggedIn) return viewer;
    toast('রিভিউ বা রিঅ্যাকশন দিতে Sign In করুন');
    if (typeof window.openSimpleLoginModal === 'function') {
      window.openSimpleLoginModal();
    } else if (typeof window.triggerGoogleLogin === 'function') {
      window.triggerGoogleLogin();
    }
    return null;
  }

  function resolveMediaMeta(mediaOrId) {
    if (mediaOrId && typeof mediaOrId === 'object') {
      return {
        id: String(mediaOrId.id || ''),
        title: String(mediaOrId.title || ''),
        type: mediaOrId.type === 'series' ? 'series' : 'movie'
      };
    }
    const cur = window.appState && window.appState.currentMedia;
    const id = String(mediaOrId || (cur && cur.id) || '');
    return {
      id,
      title: (cur && String(cur.id) === id) ? String(cur.title || '') : '',
      type: (cur && String(cur.id) === id && cur.type === 'series') ? 'series' : 'movie'
    };
  }

  // Public: Reset immediately on openPlayer() so old movie's reviews never flash
  function resetMediaReviews() {
    state.requestSeq++;
    state.mediaId = null;
    state.mediaTitle = '';
    state.mediaType = 'movie';
    state.page = 1;
    state.hasMore = false;
    state.totalFiltered = 0;
    state.summary = null;
    state.reviews = [];
    state.myReview = null;
    state.loading = false;
    state.expandedComments.clear();
    state.revealedSpoilers.clear();
    state.openReactionPickerFor = null;
    state.replyTarget = {};

    const badge = document.getElementById('reviewsTabBadge');
    if (badge) { badge.textContent = ''; badge.style.display = 'none'; }
    const summaryEl = document.getElementById('rrSummaryCard');
    if (summaryEl) summaryEl.innerHTML = '';
    const isLiveTv = window.appState?.currentMedia?.type === 'liveTv';
    const listEl = document.getElementById('rrFeedList');
    if (listEl) {
      listEl.innerHTML = isLiveTv
        ? '<div class="rr-empty-state"><i class="fa-solid fa-tv" style="font-size:24px;color:#64748b;"></i><span>Ratings &amp; reviews are available for Movies &amp; Series.</span></div>'
        : '<div class="rr-empty-state"><div class="rr-spinner"></div><span>Loading ratings &amp; reviews...</span></div>';
    }
    const moreWrap = document.getElementById('rrLoadMoreWrap');
    if (moreWrap) moreWrap.style.display = 'none';
    const writeBtn = document.getElementById('rrWriteBtn');
    if (writeBtn) {
      writeBtn.style.display = isLiveTv ? 'none' : '';
      writeBtn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i><span>Write a Review</span>';
    }
  }

  // Public: Strict on-demand fetch for ONLY the active movie/series
  async function loadMediaReviews(mediaOrId, opts = {}) {
    const meta = resolveMediaMeta(mediaOrId);
    if (!meta.id) return;
    if (meta.type === 'liveTv' || (window.appState?.currentMedia?.type === 'liveTv')) {
      const listEl = document.getElementById('rrFeedList');
      if (listEl) listEl.innerHTML = '<div class="rr-empty-state"><i class="fa-solid fa-tv" style="font-size:24px;color:#64748b;"></i><span>Ratings &amp; reviews are available for Movies &amp; Series.</span></div>';
      const writeBtn = document.getElementById('rrWriteBtn');
      if (writeBtn) writeBtn.style.display = 'none';
      return;
    }

    const append = Boolean(opts.append);
    if (!append) {
      if (state.mediaId !== meta.id) {
        state.expandedComments.clear();
        state.revealedSpoilers.clear();
        state.replyTarget = {};
      }
      state.mediaId = meta.id;
      state.mediaTitle = meta.title;
      state.mediaType = meta.type;
      state.page = 1;
    } else {
      if (state.loading || !state.hasMore) return;
      state.page += 1;
    }

    const seq = ++state.requestSeq;
    state.loading = true;
    const listEl = document.getElementById('rrFeedList');
    if (!append && listEl && state.reviews.length === 0) {
      listEl.innerHTML = '<div class="rr-empty-state"><div class="rr-spinner"></div><span>Loading ratings &amp; reviews...</span></div>';
    }

    const viewer = getViewerIdentity();
    const qs = new URLSearchParams({
      sort: state.sort,
      hideSpoilers: state.hideSpoilers ? '1' : '0',
      page: String(state.page),
      limit: '10',
      _t: String(Date.now())
    });
    if (viewer.userId) qs.set('viewerId', viewer.userId);

    try {
      const res = await fetch(`${getApiBase()}/api/reviews/${encodeURIComponent(meta.id)}?${qs.toString()}`, {
        headers: getAuthHeaders(),
        cache: 'no-store'
      });
      const data = await res.json();
      if (seq !== state.requestSeq) return; // stale response guard
      if (!data || !data.success) {
        throw new Error((data && data.error) || 'Failed to load reviews');
      }

      state.summary = data.summary || { avgRating: 0, totalReviews: 0, distribution: {}, distributionPct: {}, subAvg: {} };
      state.myReview = data.myReview || null;
      state.hasMore = Boolean(data.hasMore);
      state.totalFiltered = Number(data.totalFiltered) || 0;
      if (append) {
        const seen = new Set(state.reviews.map(r => r.id));
        (data.reviews || []).forEach(r => { if (!seen.has(r.id)) state.reviews.push(r); });
      } else {
        state.reviews = Array.isArray(data.reviews) ? data.reviews : [];
      }
      renderAll();
    } catch (err) {
      if (seq !== state.requestSeq) return;
      if (listEl && !append) {
        listEl.innerHTML = `<div class="rr-empty-state"><i class="fa-regular fa-comment-dots" style="font-size:26px;color:#64748b;"></i><span>Could not load reviews right now.</span><button type="button" class="rr-chip-btn" onclick="window.loadMediaReviews('${esc(meta.id)}')">Retry</button></div>`;
      }
    } finally {
      if (seq === state.requestSeq) state.loading = false;
    }
  }

  function renderAll() {
    renderSummary();
    renderControls();
    renderFeed();
    updateTabBadge();
  }

  function updateTabBadge() {
    const badge = document.getElementById('reviewsTabBadge');
    const total = Number(state.summary?.totalReviews) || 0;
    if (!badge) return;
    if (total > 0) {
      badge.textContent = String(total);
      badge.style.display = 'inline-flex';
    } else {
      badge.textContent = '';
      badge.style.display = 'none';
    }
  }

  function renderSummary() {
    const el = document.getElementById('rrSummaryCard');
    if (!el) return;
    const s = state.summary || { avgRating: 0, totalReviews: 0, distributionPct: {}, distribution: {}, subAvg: {} };
    const total = Number(s.totalReviews) || 0;
    const avgStr = total > 0 ? formatRating1(s.avgRating) : '—';
    const avgColor = total > 0 ? getRatingColor(s.avgRating) : '#94a3b8';

    const buckets = ['9-10', '7-8', '5-6', '3-4', '1-2'];
    const barsHtml = buckets.map(k => {
      const pct = Number(s.distributionPct?.[k]) || 0;
      const cnt = Number(s.distribution?.[k]) || 0;
      return `
        <div class="rr-dist-row">
          <span class="rr-dist-label">${k}</span>
          <div class="rr-dist-track">
            <div class="rr-dist-fill" style="width:${pct}%; background:${k === '9-10' ? '#00e676' : (k === '7-8' ? '#00f2fe' : (k === '5-6' ? '#facc15' : '#fb7185'))};"></div>
          </div>
          <span class="rr-dist-cnt">${cnt}</span>
        </div>`;
    }).join('');

    const sub = s.subAvg || {};
    const hasSub = (sub.story > 0 || sub.acting > 0 || sub.music > 0 || sub.rewatch > 0);
    const subHtml = hasSub ? `
      <div class="rr-subavg-row">
        ${sub.story > 0 ? `<span class="rr-subavg-pill">Story <b>${formatRating1(sub.story)}</b></span>` : ''}
        ${sub.acting > 0 ? `<span class="rr-subavg-pill">Acting <b>${formatRating1(sub.acting)}</b></span>` : ''}
        ${sub.music > 0 ? `<span class="rr-subavg-pill">Music <b>${formatRating1(sub.music)}</b></span>` : ''}
        ${sub.rewatch > 0 ? `<span class="rr-subavg-pill">Rewatch <b>${formatRating1(sub.rewatch)}</b></span>` : ''}
      </div>` : '';

    const hasMyRating = Boolean(state.myReview && Number(state.myReview.rating) >= 1);
    const hasMyReviewText = Boolean(state.myReview && (state.myReview.headline || state.myReview.text || state.myReview.imageUrl));
    const totalRatings = Number(s.totalRatings ?? total) || 0;

    const writeBtnHtml = isTvMode()
      ? `<div class="rr-tv-readonly-note"><i class="fa-solid fa-tv"></i> Read-only on TV — Rate &amp; review on mobile</div>`
      : `<div class="rr-dual-actions">
           <button type="button" class="rr-rate-btn" id="rrRateBtn" onclick="window.openRateOnlyModal()">
             <i class="fa-solid fa-star"></i>
             <span>${hasMyRating ? `Rated ${formatRating1(state.myReview.rating)}` : 'Rate'}</span>
           </button>
           <button type="button" class="rr-write-btn" id="rrWriteBtn" onclick="window.openWriteReviewModal()">
             <i class="fa-solid ${hasMyReviewText ? 'fa-pen' : 'fa-pen-to-square'}"></i>
             <span>${hasMyReviewText ? 'Edit Review' : 'Write Review'}</span>
           </button>
         </div>`;

    el.innerHTML = `
      <div class="rr-summary-top">
        <div class="rr-score-box">
          <div class="rr-score-big" style="color:${avgColor};">${totalRatings > 0 ? avgStr : '—'}<span class="rr-score-out">/10</span></div>
          <div class="rr-score-meta">${totalRatings === 0 ? 'No ratings yet' : `${totalRatings} ${totalRatings === 1 ? 'Rating' : 'Ratings'}`} · ${total} ${total === 1 ? 'Review' : 'Reviews'}</div>
        </div>
        <div class="rr-dist-box">${barsHtml}</div>
      </div>
      ${subHtml}
      <div class="rr-summary-actions">
        ${writeBtnHtml}
      </div>`;
  }

  function renderControls() {
    const bar = document.getElementById('rrControlsBar');
    if (!bar) return;
    const sorts = [
      { key: 'helpful', label: 'Most Helpful' },
      { key: 'newest', label: 'Newest' },
      { key: 'highest', label: 'Highest' },
      { key: 'lowest', label: 'Lowest' }
    ];
    bar.innerHTML = `
      <div class="rr-sort-chips">
        ${sorts.map(s => `<button type="button" class="rr-chip-btn ${state.sort === s.key ? 'active' : ''}" onclick="window.setReviewsSort('${s.key}')">${s.label}</button>`).join('')}
      </div>
      <label class="rr-spoiler-filter">
        <input type="checkbox" ${state.hideSpoilers ? 'checked' : ''} onchange="window.toggleReviewsHideSpoilers(this.checked)">
        <span>Hide Spoilers</span>
      </label>`;
  }

  function renderFeed() {
    const listEl = document.getElementById('rrFeedList');
    const moreWrap = document.getElementById('rrLoadMoreWrap');
    if (!listEl) return;

    if (!state.reviews || state.reviews.length === 0) {
      const msg = state.hideSpoilers && (state.summary?.totalReviews || 0) > 0
        ? 'No spoiler-free reviews yet.'
        : 'Be the first to rate & write a review!';
      listEl.innerHTML = `
        <div class="rr-empty-state">
          <i class="fa-regular fa-star-half-stroke" style="font-size:28px;color:#00f2fe;"></i>
          <span>${msg}</span>
          ${isTvMode() ? '' : `<button type="button" class="rr-chip-btn active" onclick="window.openWriteReviewModal()"><i class="fa-solid fa-plus"></i> Write First Review</button>`}
        </div>`;
      if (moreWrap) moreWrap.style.display = 'none';
      return;
    }

    listEl.innerHTML = state.reviews.map(renderReviewCard).join('');
    if (moreWrap) {
      moreWrap.style.display = state.hasMore ? 'flex' : 'none';
    }
  }

  function renderReviewCard(r) {
    const st = STATUS_LABELS[r.status] || STATUS_LABELS.completed;
    const rtColor = getRatingColor(r.rating);
    const isSpoilerHidden = Boolean(r.isSpoiler) && !state.revealedSpoilers.has(r.id);
    const isCommentsOpen = state.expandedComments.has(r.id);
    const isPickerOpen = state.openReactionPickerFor === r.id;
    const tvReadOnly = isTvMode();

    const sub = r.subRatings || {};
    const subChips = ['story', 'acting', 'music', 'rewatch']
      .filter(k => Number(sub[k]) > 0)
      .map(k => `<span class="rr-card-subchip">${k === 'rewatch' ? 'Rewatch' : (k.charAt(0).toUpperCase() + k.slice(1))} <b>${formatRating1(sub[k])}</b></span>`)
      .join('');

    // Top reaction summary pills (Facebook style)
    const rxCounts = r.reactionCounts || {};
    const activeRxBadges = REACTIONS
      .filter(rx => (Number(rxCounts[rx.key]) || 0) > 0)
      .sort((a, b) => (rxCounts[b.key] || 0) - (rxCounts[a.key] || 0))
      .slice(0, 3)
      .map(rx => `<span class="rr-rx-mini">${rx.emoji}</span>`)
      .join('');

    const myRxObj = REACTIONS.find(rx => rx.key === r.myReaction);
    const reactBtnLabel = myRxObj ? `${myRxObj.emoji} ${myRxObj.label}` : '👍 React';
    const reactBtnStyle = myRxObj ? `color:${myRxObj.color}; border-color:${myRxObj.color}55; background:${myRxObj.color}14;` : '';

    const imgHtml = r.imageUrl
      ? `<div class="rr-card-img-wrap" onclick="window.openReviewLightbox('${esc(r.id)}')"><img src="${esc(r.imageUrl)}" alt="Review photo" loading="lazy"></div>`
      : '';

    const hasRating = Number(r.rating) >= 1;
    const hasReviewBody = Boolean(r.headline || r.text || r.imageUrl);
    const bodyInner = hasReviewBody ? `
      ${r.headline ? `<div class="rr-card-headline">${esc(r.headline)}</div>` : ''}
      ${r.text ? `<div class="rr-card-text">${esc(r.text).replace(/\n/g, '<br>')}</div>` : ''}
      ${imgHtml}` : `<div class="rr-card-text" style="color:#94a3b8;font-style:italic;">Rated this title ${formatRating1(r.rating)}/10</div>`;

    const bodyHtml = (isSpoilerHidden && hasReviewBody)
      ? `<div class="rr-spoiler-box" onclick="window.revealReviewSpoiler('${esc(r.id)}')">
           <div class="rr-spoiler-blur-preview">${bodyInner}</div>
           <div class="rr-spoiler-overlay">
             <i class="fa-solid fa-eye-slash"></i>
             <span>Contains Spoilers — Tap to reveal</span>
           </div>
         </div>`
      : bodyInner;

    const ownerMenu = (!tvReadOnly && r.isMine)
      ? `<button type="button" class="rr-icon-act" title="Edit Rating" onclick="window.openRateOnlyModal()"><i class="fa-solid fa-star" style="color:#facc15;"></i></button>
         <button type="button" class="rr-icon-act" title="Edit Review" onclick="window.openWriteReviewModal()"><i class="fa-solid fa-pen"></i></button>
         <button type="button" class="rr-icon-act danger" title="Delete" onclick="window.deleteMyReview('${esc(r.id)}')"><i class="fa-solid fa-trash"></i></button>`
      : (!tvReadOnly ? `<button type="button" class="rr-icon-act" title="Report" onclick="window.reportReview('${esc(r.id)}')"><i class="fa-regular fa-flag"></i></button>` : '');

    const pickerHtml = (!tvReadOnly && isPickerOpen) ? `
      <div class="rr-rx-picker" onclick="event.stopPropagation()">
        ${REACTIONS.map(rx => `<button type="button" class="rr-rx-opt ${r.myReaction === rx.key ? 'active' : ''}" title="${rx.label}" onclick="window.reactToReview('${esc(r.id)}','${rx.key}')">${rx.emoji}</button>`).join('')}
      </div>` : '';

    const commentsHtml = isCommentsOpen ? renderCommentsDrawer(r) : '';

    return `
      <article class="rr-card" data-review-id="${esc(r.id)}">
        <div class="rr-card-header">
          <div class="rr-author-row">
            <img class="rr-avatar" src="${esc(avatarUrl(r.userAvatar, r.userName))}" alt="">
            <div class="rr-author-meta">
              <div class="rr-author-name-row">
                <span class="rr-author-name">${esc(r.userName || 'Viewer')}</span>
                <span class="rr-status-pill ${st.cls}">${st.text}</span>
                ${r.isSpoiler ? `<span class="rr-spoiler-tag">Spoiler</span>` : ''}
              </div>
              <div class="rr-card-time">${esc(formatRelTime(r.createdAt))}${r.updatedAt && r.updatedAt !== r.createdAt ? ' · Edited' : ''}</div>
            </div>
          </div>
          ${hasRating ? `<div class="rr-card-rating" style="color:${rtColor}; border-color:${rtColor}55; background:${rtColor}14;"><i class="fa-solid fa-star"></i> ${formatRating1(r.rating)}</div>` : ''}
        </div>

        ${subChips ? `<div class="rr-card-subrow">${subChips}</div>` : ''}

        <div class="rr-card-body">${bodyHtml}</div>

        <div class="rr-card-stats">
          <div class="rr-rx-summary">${activeRxBadges}${r.totalReactions > 0 ? `<span class="rr-rx-total">${r.totalReactions}</span>` : '<span class="rr-muted-xs">No reactions yet</span>'}</div>
          <div class="rr-stats-right">
            <span class="rr-muted-xs">${r.commentsCount || 0} ${(r.commentsCount || 0) === 1 ? 'Comment' : 'Comments'}</span>
            ${ownerMenu}
          </div>
        </div>

        <div class="rr-card-actions">
          <div class="rr-react-wrap">
            ${pickerHtml}
            <button type="button" class="rr-action-btn" style="${reactBtnStyle}" ${tvReadOnly ? 'disabled' : `onclick="window.toggleReviewRxPicker('${esc(r.id)}', event)"`}>
              <span>${reactBtnLabel}</span>
            </button>
          </div>
          <button type="button" class="rr-action-btn ${isCommentsOpen ? 'active' : ''}" onclick="window.toggleReviewComments('${esc(r.id)}')">
            <i class="fa-regular fa-comment"></i>
            <span>Comment${r.commentsCount > 0 ? ` (${r.commentsCount})` : ''}</span>
          </button>
        </div>

        ${commentsHtml}
      </article>`;
  }

  function renderCommentsDrawer(r) {
    const tvReadOnly = isTvMode();
    const viewer = getViewerIdentity();
    const rt = state.replyTarget[r.id];
    const items = (r.comments || []).map(c => {
      const isAdminC = c.role === 'admin' || c.userId === 'admin' || c.userName === 'FOBS TV Admin';
      const repliesHtml = (c.replies || []).map(rep => {
        const isAdminRep = rep.role === 'admin' || rep.userId === 'admin' || rep.userName === 'FOBS TV Admin';
        return `
          <div class="rr-reply-item">
            <img class="rr-cmt-avatar sm" src="${esc(avatarUrl(rep.userAvatar, rep.userName))}" alt="">
            <div class="rr-cmt-bubble ${isAdminRep ? 'admin' : ''}">
              <div class="rr-cmt-head">
                <span class="rr-cmt-name">${isAdminRep ? '<i class="fa-solid fa-shield-halved"></i> ' : ''}${esc(rep.userName || 'Viewer')}</span>
                <span class="rr-cmt-time">${esc(formatRelTime(rep.createdAt))}</span>
              </div>
              <div class="rr-cmt-text">${rep.replyToName ? `<b class="rr-mention">@${esc(rep.replyToName)}</b> ` : ''}${esc(rep.text)}</div>
              ${tvReadOnly ? '' : `<button type="button" class="rr-cmt-reply-link" onclick="window.startReviewReply('${esc(r.id)}','${esc(c.id)}','${esc(rep.userName || 'Viewer')}')">Reply</button>`}
            </div>
          </div>`;
      }).join('');

      const canDel = !tvReadOnly && viewer.loggedIn && (String(c.userId) === viewer.userId || viewer.userEmail.toLowerCase() === 'admin@gmail.com');

      return `
        <div class="rr-cmt-item">
          <img class="rr-cmt-avatar" src="${esc(avatarUrl(c.userAvatar, c.userName))}" alt="">
          <div class="rr-cmt-col">
            <div class="rr-cmt-bubble ${isAdminC ? 'admin' : ''}">
              <div class="rr-cmt-head">
                <span class="rr-cmt-name">${isAdminC ? '<i class="fa-solid fa-shield-halved"></i> ' : ''}${esc(c.userName || 'Viewer')}</span>
                <span class="rr-cmt-time">${esc(formatRelTime(c.createdAt))}</span>
              </div>
              <div class="rr-cmt-text">${esc(c.text)}</div>
            </div>
            <div class="rr-cmt-meta-actions">
              ${tvReadOnly ? '' : `<button type="button" class="rr-cmt-reply-link" onclick="window.startReviewReply('${esc(r.id)}','${esc(c.id)}','${esc(c.userName || 'Viewer')}')">Reply</button>`}
              ${canDel ? `<button type="button" class="rr-cmt-reply-link danger" onclick="window.deleteReviewCmt('${esc(r.id)}','${esc(c.id)}')">Delete</button>` : ''}
            </div>
            ${repliesHtml ? `<div class="rr-replies-list">${repliesHtml}</div>` : ''}
          </div>
        </div>`;
    }).join('');

    const replyingBanner = rt
      ? `<div class="rr-replying-bar"><span>Replying to <b>@${esc(rt.replyToName)}</b></span><button type="button" onclick="window.cancelReviewReply('${esc(r.id)}')"><i class="fa-solid fa-xmark"></i></button></div>`
      : '';

    const formHtml = tvReadOnly ? '' : `
      <form class="rr-cmt-form" onsubmit="window.submitReviewComment(event, '${esc(r.id)}')">
        <input type="text" id="rrCmtInput_${esc(r.id)}" class="rr-cmt-input" placeholder="${rt ? `Reply to @${esc(rt.replyToName)}...` : 'Write a comment...'}" autocomplete="off">
        <button type="submit" class="rr-cmt-send"><i class="fa-solid fa-paper-plane"></i></button>
      </form>`;

    return `
      <div class="rr-comments-drawer">
        ${items || '<div class="rr-muted-xs" style="padding:4px 0 8px;">No comments yet. Start the discussion!</div>'}
        ${replyingBanner}
        ${formHtml}
      </div>`;
  }

  // ---- Interactions ----
  function setReviewsSort(sortKey) {
    state.sort = sortKey || 'helpful';
    loadMediaReviews(state.mediaId, { append: false });
  }

  function toggleReviewsHideSpoilers(checked) {
    state.hideSpoilers = Boolean(checked);
    loadMediaReviews(state.mediaId, { append: false });
  }

  function loadMoreReviews() {
    loadMediaReviews(state.mediaId, { append: true });
  }

  function revealReviewSpoiler(reviewId) {
    state.revealedSpoilers.add(reviewId);
    renderFeed();
  }

  function toggleReviewRxPicker(reviewId, evt) {
    if (evt) evt.stopPropagation();
    if (!requireSignIn()) return;
    state.openReactionPickerFor = (state.openReactionPickerFor === reviewId) ? null : reviewId;
    renderFeed();
  }

  document.addEventListener('click', () => {
    if (state.openReactionPickerFor) {
      state.openReactionPickerFor = null;
      renderFeed();
    }
  });

  async function reactToReview(reviewId, rxType) {
    state.openReactionPickerFor = null;
    const viewer = requireSignIn();
    if (!viewer || !state.mediaId) return;
    try {
      const res = await fetch(`${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}/react`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...viewer, type: rxType })
      });
      const data = await res.json();
      if (data && data.success) {
        const updated = data.review || data;
        const idx = state.reviews.findIndex(r => r.id === reviewId);
        if (idx >= 0) {
          if (updated.reactionCounts) state.reviews[idx].reactionCounts = updated.reactionCounts;
          if (updated.totalReactions !== undefined) state.reviews[idx].totalReactions = updated.totalReactions;
          if (updated.myReaction !== undefined) state.reviews[idx].myReaction = updated.myReaction;
          if (updated.helpfulScore !== undefined) state.reviews[idx].helpfulScore = updated.helpfulScore;
        }
        renderFeed();
      } else {
        toast((data && data.error) || 'Reaction failed');
      }
    } catch (_) {
      toast('Network error');
    }
  }

  function toggleReviewComments(reviewId) {
    if (state.expandedComments.has(reviewId)) state.expandedComments.delete(reviewId);
    else state.expandedComments.add(reviewId);
    renderFeed();
  }

  function startReviewReply(reviewId, commentId, replyToName) {
    if (!requireSignIn()) return;
    state.expandedComments.add(reviewId);
    state.replyTarget[reviewId] = { commentId, replyToName };
    renderFeed();
    setTimeout(() => {
      const inp = document.getElementById(`rrCmtInput_${reviewId}`);
      if (inp) inp.focus();
    }, 40);
  }

  function cancelReviewReply(reviewId) {
    delete state.replyTarget[reviewId];
    renderFeed();
  }

  async function submitReviewComment(evt, reviewId) {
    evt.preventDefault();
    const viewer = requireSignIn();
    if (!viewer || !state.mediaId) return;
    const inp = document.getElementById(`rrCmtInput_${reviewId}`);
    const text = inp ? inp.value.trim() : '';
    if (!text) return;

    const rt = state.replyTarget[reviewId];
    const url = rt
      ? `${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}/comment/${encodeURIComponent(rt.commentId)}/reply`
      : `${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}/comment`;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...viewer, text, replyToName: rt ? rt.replyToName : '' })
      });
      const data = await res.json();
      if (data && data.success) {
        delete state.replyTarget[reviewId];
        state.expandedComments.add(reviewId);
        await loadMediaReviews(state.mediaId, { append: false });
      } else {
        toast((data && data.error) || 'Failed to post comment');
      }
    } catch (_) {
      toast('Network error');
    }
  }

  async function deleteReviewCmt(reviewId, commentId) {
    const viewer = requireSignIn();
    if (!viewer || !state.mediaId) return;
    try {
      const res = await fetch(`${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}/comment/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify(viewer)
      });
      const data = await res.json();
      if (data && data.success) {
        await loadMediaReviews(state.mediaId, { append: false });
      } else {
        toast((data && data.error) || 'Delete failed');
      }
    } catch (_) {
      toast('Network error');
    }
  }

  async function deleteMyReview(reviewId) {
    const viewer = requireSignIn();
    if (!viewer || !state.mediaId) return;
    if (!confirm('Delete your review?')) return;
    try {
      const res = await fetch(`${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify(viewer)
      });
      const data = await res.json();
      if (data && data.success) {
        toast('Review deleted');
        await loadMediaReviews(state.mediaId, { append: false });
      } else {
        toast((data && data.error) || 'Could not delete review');
      }
    } catch (_) {
      toast('Network error');
    }
  }

  async function reportReview(reviewId) {
    const viewer = getViewerIdentity();
    if (!state.mediaId) return;
    const reason = prompt('Report reason (Spam / Spoiler / Abuse):', 'Inappropriate / Spoiler');
    if (reason === null) return;
    try {
      const res = await fetch(`${getApiBase()}/api/reviews/${encodeURIComponent(state.mediaId)}/${encodeURIComponent(reviewId)}/report`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...viewer, reason: reason.trim() || 'Inappropriate' })
      });
      const data = await res.json();
      toast(data && data.success ? 'Reported to Admin' : 'Report failed');
    } catch (_) {
      toast('Network error');
    }
  }

  function openReviewLightbox(reviewId) {
    const r = state.reviews.find(x => x.id === reviewId);
    if (!r || !r.imageUrl) return;
    const lb = document.getElementById('commentImageLightbox');
    const img = document.getElementById('commentLightboxImg');
    if (lb && img) {
      img.src = r.imageUrl;
      lb.style.display = 'flex';
    }
  }

  // ---- 1. RATE ONLY Modal ----
  function openRateOnlyModal() {
    if (isTvMode()) {
      toast('TV-তে রেটিং দেওয়া যায় না — মোবাইল অ্যাপ ব্যবহার করুন');
      return;
    }
    if (!requireSignIn()) return;
    const modal = document.getElementById('rateOnlyOverlay');
    if (!modal) return;
    const existing = state.myReview;
    state.modalEditingId = existing ? existing.id : null;
    state.modalRating = (existing && Number(existing.rating) >= 1) ? Number(existing.rating) : 8.5;

    const titleEl = document.getElementById('roModalTitle');
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-star" style="color:#facc15;"></i> ${existing && Number(existing.rating) >= 1 ? 'Update Your Rating' : 'Rate This Title'}`;

    const slider = document.getElementById('wrRatingSlider');
    if (slider) slider.value = formatRating1(state.modalRating);
    updateWrRatingDisplay(state.modalRating);

    const sr = (existing && existing.subRatings) || {};
    ['story', 'acting', 'music', 'rewatch'].forEach(k => {
      const inp = document.getElementById(`wrSub_${k}`);
      if (inp) inp.value = Number(sr[k]) > 0 ? String(sr[k]) : '';
    });

    modal.style.display = 'flex';
    modal.classList.add('open');
  }

  function closeRateOnlyModal(e) {
    if (e && e.target !== document.getElementById('rateOnlyOverlay')) return;
    const modal = document.getElementById('rateOnlyOverlay');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  async function submitRateOnly(evt) {
    evt.preventDefault();
    const viewer = requireSignIn();
    if (!viewer) return;
    const meta = resolveMediaMeta(state.mediaId || window.appState?.currentMedia);
    if (!meta.id) return;

    const btn = document.getElementById('roSubmitBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...'; }

    const subRatings = {};
    ['story', 'acting', 'music', 'rewatch'].forEach(k => {
      const val = parseFloat(document.getElementById(`wrSub_${k}`)?.value || '0');
      if (val >= 1 && val <= 10) subRatings[k] = Math.round(val * 10) / 10;
    });

    try {
      const url = state.modalEditingId
        ? `${getApiBase()}/api/reviews/${encodeURIComponent(meta.id)}/${encodeURIComponent(state.modalEditingId)}`
        : `${getApiBase()}/api/reviews/${encodeURIComponent(meta.id)}`;
      const res = await fetch(url, {
        method: state.modalEditingId ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...viewer,
          mode: 'rate',
          mediaTitle: meta.title,
          mediaType: meta.type,
          rating: state.modalRating,
          subRatings
        })
      });
      const data = await res.json();
      if (data && data.success) {
        closeRateOnlyModal();
        toast('Rating saved!');
        await loadMediaReviews(meta.id, { append: false });
      } else {
        toast((data && data.error) || 'Failed to save rating');
      }
    } catch (_) {
      toast('Network error while saving rating');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-star"></i> Save Rating'; }
    }
  }

  // ---- 2. WRITE REVIEW ONLY Modal (No Rating Slider) ----
  function openWriteReviewModal() {
    if (isTvMode()) {
      toast('TV-তে রিভিউ লেখা যায় না — মোবাইল অ্যাপ ব্যবহার করুন');
      return;
    }
    if (!requireSignIn()) return;
    const modal = document.getElementById('writeReviewOverlay');
    if (!modal) return;

    const existing = state.myReview;
    state.modalEditingId = existing ? existing.id : null;
    state.modalStatus = existing ? (existing.status || 'completed') : 'completed';
    state.modalImageData = existing ? (existing.imageUrl || '') : '';

    const hasText = Boolean(existing && (existing.headline || existing.text || existing.imageUrl));
    const titleEl = document.getElementById('wrModalTitle');
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-pen-to-square" style="color:#00f2fe;"></i> ${hasText ? 'Edit Your Review' : 'Write a Review'}`;

    const hEl = document.getElementById('wrHeadlineInput');
    if (hEl) hEl.value = existing ? (existing.headline || '') : '';
    const tEl = document.getElementById('wrTextInput');
    if (tEl) tEl.value = existing ? (existing.text || '') : '';
    const spEl = document.getElementById('wrSpoilerCheck');
    if (spEl) spEl.checked = Boolean(existing && existing.isSpoiler);

    setWrStatus(state.modalStatus);
    renderWrImagePreview();
    modal.style.display = 'flex';
    modal.classList.add('open');
  }

  function closeWriteReviewModal(e) {
    if (e && e.target !== document.getElementById('writeReviewOverlay')) return;
    const modal = document.getElementById('writeReviewOverlay');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function updateWrRatingDisplay(val) {
    const n = Math.min(10, Math.max(1, Math.round((Number(val) || 8.0) * 10) / 10));
    state.modalRating = n;
    const badge = document.getElementById('wrRatingValue');
    if (badge) {
      badge.textContent = n.toFixed(1);
      badge.style.color = getRatingColor(n);
      badge.style.borderColor = `${getRatingColor(n)}66`;
    }
    const slider = document.getElementById('wrRatingSlider');
    if (slider) {
      const pct = ((n - 1) / 9) * 100;
      const c = getRatingColor(n);
      slider.style.background = `linear-gradient(90deg, ${c} 0%, ${c} ${pct}%, rgba(148,163,184,0.22) ${pct}%)`;
    }
  }

  function setWrStatus(stKey) {
    state.modalStatus = stKey;
    document.querySelectorAll('#writeReviewOverlay .wr-status-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.status === stKey);
    });
  }

  function renderWrImagePreview() {
    const box = document.getElementById('wrImgPreviewBox');
    const img = document.getElementById('wrImgPreview');
    if (!box || !img) return;
    if (state.modalImageData) {
      img.src = state.modalImageData;
      box.style.display = 'flex';
    } else {
      img.src = '';
      box.style.display = 'none';
    }
  }

  function handleWrImageSelected(evt) {
    const file = evt.target && evt.target.files && evt.target.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast('Image must be under 4MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      // Compress via canvas to keep payload lightweight
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 900;
          const scale = img.width > maxW ? (maxW / img.width) : 1;
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          state.modalImageData = c.toDataURL('image/jpeg', 0.78);
        } catch (_) {
          state.modalImageData = String(reader.result || '');
        }
        renderWrImagePreview();
      };
      img.onerror = () => {
        state.modalImageData = String(reader.result || '');
        renderWrImagePreview();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function removeWrImage() {
    state.modalImageData = '';
    const fi = document.getElementById('wrFileInput');
    if (fi) fi.value = '';
    renderWrImagePreview();
  }

  async function submitWriteReview(evt) {
    evt.preventDefault();
    const viewer = requireSignIn();
    if (!viewer) return;
    const meta = resolveMediaMeta(state.mediaId || window.appState?.currentMedia);
    if (!meta.id) return;

    const headline = (document.getElementById('wrHeadlineInput')?.value || '').trim();
    const text = (document.getElementById('wrTextInput')?.value || '').trim();
    if (!headline && !text && !state.modalImageData) {
      toast('দয়া করে রিভিউ লিখুন');
      return;
    }

    const btn = document.getElementById('wrSubmitBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...'; }

    const payload = {
      ...viewer,
      mode: 'review',
      mediaTitle: meta.title,
      mediaType: meta.type,
      status: state.modalStatus,
      headline,
      text,
      imageUrl: state.modalImageData,
      isSpoiler: Boolean(document.getElementById('wrSpoilerCheck')?.checked)
    };

    try {
      const url = state.modalEditingId
        ? `${getApiBase()}/api/reviews/${encodeURIComponent(meta.id)}/${encodeURIComponent(state.modalEditingId)}`
        : `${getApiBase()}/api/reviews/${encodeURIComponent(meta.id)}`;
      const res = await fetch(url, {
        method: state.modalEditingId ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.success) {
        const modal = document.getElementById('writeReviewOverlay');
        if (modal) {
          modal.classList.remove('open');
          modal.style.display = 'none';
        }
        toast(data.updated ? 'Review updated!' : 'Review posted!');
        await loadMediaReviews(meta.id, { append: false });
      } else {
        toast((data && data.error) || 'Failed to save review');
      }
    } catch (_) {
      toast('Network error while saving review');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check"></i> Post Review'; }
    }
  }

  // Expose public globals
  window.resetMediaReviews = resetMediaReviews;
  window.loadMediaReviews = loadMediaReviews;
  window.setReviewsSort = setReviewsSort;
  window.toggleReviewsHideSpoilers = toggleReviewsHideSpoilers;
  window.loadMoreReviews = loadMoreReviews;
  window.revealReviewSpoiler = revealReviewSpoiler;
  window.toggleReviewRxPicker = toggleReviewRxPicker;
  window.reactToReview = reactToReview;
  window.toggleReviewComments = toggleReviewComments;
  window.startReviewReply = startReviewReply;
  window.cancelReviewReply = cancelReviewReply;
  window.submitReviewComment = submitReviewComment;
  window.deleteReviewCmt = deleteReviewCmt;
  window.deleteMyReview = deleteMyReview;
  window.reportReview = reportReview;
  window.openReviewLightbox = openReviewLightbox;
  window.openRateOnlyModal = openRateOnlyModal;
  window.closeRateOnlyModal = closeRateOnlyModal;
  window.submitRateOnly = submitRateOnly;
  window.openWriteReviewModal = openWriteReviewModal;
  window.closeWriteReviewModal = closeWriteReviewModal;
  window.updateWrRatingDisplay = updateWrRatingDisplay;
  window.setWrStatus = setWrStatus;
  window.handleWrImageSelected = handleWrImageSelected;
  window.removeWrImage = removeWrImage;
  window.submitWriteReview = submitWriteReview;
})();
