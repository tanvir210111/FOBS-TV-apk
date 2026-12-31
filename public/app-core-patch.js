// FOBS TV Live OTA Patch v3.9.46 - Clean Player Reset (No Previous Media Flash) + Season Info
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '3.9.46';
  try {
    if (typeof window.API_BASE_URL === 'string' && /trycloudflare\.com|fobstv\.duckdns\.org/i.test(window.API_BASE_URL)) {
      window.API_BASE_URL = 'https://fobstv.mediascopeit.tech';
    }
    if (typeof window.FALLBACK_BACKEND_URL === 'string' && /trycloudflare\.com/i.test(window.FALLBACK_BACKEND_URL)) {
      window.FALLBACK_BACKEND_URL = 'https://tv.mediascopeit.tech';
    }
    if (window._fobsIsolatedPollVer === '3.9.7') return;
    window._fobsIsolatedPollVer = '3.9.7';

    // Profile Edit Module for OTA v3.8.9 (Everyone can upload pic & change name; email stays locked)
    const resolveAvatar389 = (url) => {
      if (!url || typeof url !== 'string') return '';
      const base = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
      return url.startsWith('/uploads/') ? `${base}${url}` : url;
    };
    window.resolveUserAvatarUrl = resolveAvatar389;

    const getStoredUser389 = () => {
      try {
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        if (u && (u.name || u.email || u.googleId || u.id)) return u;
      } catch (_) {}
      return (window.currentUser && (window.currentUser.name || window.currentUser.email || window.currentUser.googleId)) ? window.currentUser : null;
    };
    const getGuestProf389 = () => {
      try { return JSON.parse(localStorage.getItem('fobs_guest_profile') || 'null'); } catch (_) { return null; }
    };

    const ensureEditProfileDOM389 = () => {
      if (!document.getElementById('fobsEditProfileStyles389')) {
        const st = document.createElement('style');
        st.id = 'fobsEditProfileStyles389';
        st.textContent = `
          .mb-header-edit-btn { background: rgba(0,242,254,0.14); color: #00f2fe; border: 1px solid rgba(0,242,254,0.35); border-radius: 16px; padding: 6px 12px; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; flex-shrink: 0; }
          .me-avatar-cam-badge { position: absolute; right: -3px; bottom: -3px; width: 21px; height: 21px; border-radius: 50%; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #06131f; font-size: 10px; display: flex; align-items: center; justify-content: center; border: 2px solid #0b0d14; box-shadow: 0 2px 8px rgba(0,242,254,0.4); cursor: pointer; z-index: 3; }
          .ep-avatar-picker-wrap { display: flex; flex-direction: column; align-items: center; gap: 12px; }
          .ep-avatar-preview { width: 92px; height: 92px; border-radius: 50%; background: linear-gradient(135deg, #7c3aed 0%, #4facfe 100%); position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 2.5px solid rgba(0,242,254,0.55); box-shadow: 0 6px 22px rgba(0,242,254,0.25); font-size: 34px; color: #fff; }
          .ep-avatar-preview img { width: 100%; height: 100%; object-fit: cover; }
          .ep-avatar-overlay { position: absolute; inset: auto 0 0 0; height: 28px; background: rgba(0,0,0,0.65); color: #00f2fe; font-size: 12px; display: flex; align-items: center; justify-content: center; }
          .ep-avatar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
          .ep-upload-btn { background: rgba(0,242,254,0.14); color: #00f2fe; border: 1px solid rgba(0,242,254,0.35); border-radius: 10px; padding: 8px 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
          .ep-reset-btn { background: rgba(255,255,255,0.08); color: #cbd5e1; border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
        `;
        (document.head || document.documentElement).appendChild(st);
      }

      const avatarWrap = document.getElementById('meAvatarWrap');
      if (avatarWrap) {
        avatarWrap.style.overflow = 'visible';
        if (!avatarWrap.querySelector('.me-avatar-cam-badge')) {
          const badge = document.createElement('span');
          badge.className = 'me-avatar-cam-badge';
          badge.title = 'Change Profile Photo';
          badge.innerHTML = '<i class="fa-solid fa-camera"></i>';
          badge.onclick = (e) => { e.stopPropagation(); window.openEditProfileModal(); };
          avatarWrap.appendChild(badge);
        }
      }

      const profHeader = document.querySelector('#meView .mb-profile-header');
      if (profHeader && !document.getElementById('meEditProfileBtn')) {
        const editBtn = document.createElement('button');
        editBtn.id = 'meEditProfileBtn';
        editBtn.className = 'mb-header-edit-btn hidden';
        editBtn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i><span>Edit</span>';
        editBtn.onclick = (e) => { e.stopPropagation(); window.openEditProfileModal(); };
        const loginCta = document.getElementById('meLoginCtaBtn');
        if (loginCta) profHeader.insertBefore(editBtn, loginCta);
        else profHeader.appendChild(editBtn);
      }

      const firstGroup = document.querySelector('#meView .mb-menu-group');
      if (firstGroup && !document.getElementById('meEditProfileRow')) {
        const row = document.createElement('div');
        row.className = 'mb-menu-row';
        row.id = 'meEditProfileRow';
        row.onclick = () => window.openEditProfileModal();
        row.innerHTML = `
          <div class="mb-m-left">
            <i class="fa-solid fa-user-pen" style="color: #00f2fe;"></i>
            <span>Edit Profile</span>
          </div>
          <div class="mb-m-right">
            <span class="mb-highlight-tag" style="background: rgba(0, 242, 254, 0.14); color: #00f2fe; border: 1px solid rgba(0, 242, 254, 0.3);">Photo &amp; Name</span>
            <i class="fa-solid fa-chevron-right"></i>
          </div>`;
        firstGroup.insertBefore(row, firstGroup.firstChild);
      }

      if (!document.getElementById('editProfileModalOverlay') && document.body) {
        const div = document.createElement('div');
        div.id = 'editProfileModalOverlay';
        div.className = 'mb-fullscreen-page-overlay';
        div.style.cssText = 'display: none; z-index: 99999999 !important; position: fixed !important; inset: 0 !important; background: rgba(0,0,0,0.88); backdrop-filter: blur(10px);';
        div.onclick = (e) => { if (e.target === div) window.closeEditProfileModal(); };
        div.innerHTML = `
          <div class="mb-sheet-modal edit-profile-modal" id="editProfileModal" style="max-width: 430px;">
            <div class="sheet-handle"></div>
            <div class="sheet-header" style="text-align: center; justify-content: center; position: relative;">
              <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: #fff;">প্রোফাইল এডিট করুন (Edit Profile)</h3>
              <button class="sheet-close-btn" onclick="closeEditProfileModal()" style="position: absolute; right: 16px; background: rgba(255,255,255,0.1); border: none; border-radius: 50%; width: 32px; height: 32px; color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center;"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="sheet-content" style="padding: 16px 22px 26px;">
              <div class="ep-avatar-picker-wrap">
                <div class="ep-avatar-preview" onclick="document.getElementById('editProfileAvatarInput').click()">
                  <img id="epAvatarPreviewImg" src="" alt="Avatar" style="display: none;">
                  <span id="epAvatarPreviewIcon"><i class="fa-solid fa-user"></i></span>
                  <span class="ep-avatar-overlay"><i class="fa-solid fa-camera"></i></span>
                </div>
                <input type="file" id="editProfileAvatarInput" accept="image/*" style="display: none;" onchange="handleEditProfileAvatarChange(event)">
                <div class="ep-avatar-actions">
                  <button type="button" class="ep-upload-btn" onclick="document.getElementById('editProfileAvatarInput').click()"><i class="fa-solid fa-image"></i> ছবি আপলোড করুন (Upload Photo)</button>
                  <button type="button" id="epResetAvatarBtn" class="ep-reset-btn hidden" onclick="resetEditProfileAvatar()"><i class="fa-solid fa-rotate-left"></i> রিসেট</button>
                </div>
              </div>
              <div style="display: flex; flex-direction: column; gap: 14px; margin: 18px 0 20px; text-align: left;">
                <div>
                  <label style="font-size: 12px; font-weight: 700; color: #cbd5e1; margin-bottom: 6px; display: block;">আপনার নাম (Display Name)</label>
                  <input type="text" id="editProfileNameInput" maxlength="40" placeholder="আপনার নাম লিখুন..." style="width: 100%; box-sizing: border-box; background: rgba(255,255,255,0.06); border: 1px solid rgba(0,242,254,0.35); border-radius: 10px; padding: 12px 14px; color: #fff; font-size: 14px; outline: none;">
                </div>
                <div>
                  <label style="font-size: 12px; font-weight: 700; color: #94a3b8; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between;">
                    <span>ইমেইল (Email)</span>
                    <span style="font-size: 11px; color: #f59e0b; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-lock"></i> পরিবর্তনযোগ্য নয়</span>
                  </label>
                  <input type="email" id="editProfileEmailInput" readonly disabled style="width: 100%; box-sizing: border-box; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 12px 14px; color: #94a3b8; font-size: 13.5px; cursor: not-allowed; opacity: 0.78; outline: none;">
                  <div style="font-size: 11px; color: #64748b; margin-top: 5px;">নিরাপত্তার কারণে ইমেইল পরিবর্তন করা যাবে না। শুধু নাম এবং প্রোফাইল ছবি পরিবর্তন করতে পারবেন।</div>
                </div>
              </div>
              <button type="button" id="btnSaveEditedProfile" onclick="saveEditedProfile()" style="width: 100%; padding: 13px; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); border: none; border-radius: 12px; color: #05131f; font-size: 15px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px;"><i class="fa-solid fa-circle-check"></i> সেভ করুন (Save Changes)</button>
            </div>
          </div>`;
        document.body.appendChild(div);
      }
    };

    let _epPendingAvatar389 = null;
    let _epResetAvatar389 = false;
    const setEpPreview389 = (url, fallbackName) => {
      const img = document.getElementById('epAvatarPreviewImg');
      const icon = document.getElementById('epAvatarPreviewIcon');
      const resolved = resolveAvatar389(url);
      if (img && resolved) {
        img.src = resolved;
        img.style.display = 'block';
        if (icon) icon.style.display = 'none';
      } else {
        if (img) { img.src = ''; img.style.display = 'none'; }
        if (icon) {
          icon.style.display = 'block';
          const ch = String(fallbackName || '').trim().charAt(0).toUpperCase();
          icon.textContent = '';
          if (ch) icon.textContent = ch;
          else icon.innerHTML = '<i class="fa-solid fa-user"></i>';
        }
      }
    };

    window.openEditProfileModal = function () {
      ensureEditProfileDOM389();
      const overlay = document.getElementById('editProfileModalOverlay');
      if (!overlay) return;
      const u = getStoredUser389();
      const g = getGuestProf389();
      const active = u || g || {};
      _epPendingAvatar389 = null;
      _epResetAvatar389 = false;

      const nameInput = document.getElementById('editProfileNameInput');
      const emailInput = document.getElementById('editProfileEmailInput');
      const resetBtn = document.getElementById('epResetAvatarBtn');
      const fileInput = document.getElementById('editProfileAvatarInput');
      if (fileInput) fileInput.value = '';

      const curName = active.name || (u ? 'User' : 'Guest User');
      if (nameInput) nameInput.value = curName;
      if (emailInput) {
        emailInput.value = u?.email || '';
        emailInput.placeholder = u?.email ? '' : 'সাইন-ইন করা নেই (ইমেইল লক করা)';
      }
      setEpPreview389(active.picture || '', curName);
      if (resetBtn) {
        resetBtn.classList.toggle('hidden', !(active.picture && (/\/uploads\/avatars\//i.test(active.picture) || active.picture.startsWith('data:image/'))));
      }
      overlay.style.display = 'flex';
      overlay.classList.add('open');
      if (typeof window.fobsTvNavSyncFocus === 'function') setTimeout(window.fobsTvNavSyncFocus, 80);
    };
    window.closeEditProfileModal = function () {
      const overlay = document.getElementById('editProfileModalOverlay');
      if (!overlay) return;
      overlay.style.display = 'none';
      overlay.classList.remove('open');
    };
    window.handleEditProfileAvatarChange = function (event) {
      const file = event?.target?.files?.[0];
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) {
        if (typeof window.showToast === 'function') window.showToast('অনুগ্রহ করে একটি ছবি সিলেক্ট করুন');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || '');
        if (file.type === 'image/gif' && raw.length < 1500000) {
          _epPendingAvatar389 = raw;
          _epResetAvatar389 = false;
          setEpPreview389(raw, document.getElementById('editProfileNameInput')?.value);
          document.getElementById('epResetAvatarBtn')?.classList.remove('hidden');
          return;
        }
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 320;
            const size = Math.min(img.width || maxDim, img.height || maxDim);
            const sx = Math.max(0, Math.floor(((img.width || maxDim) - size) / 2));
            const sy = Math.max(0, Math.floor(((img.height || maxDim) - size) / 2));
            const canvas = document.createElement('canvas');
            canvas.width = maxDim;
            canvas.height = maxDim;
            canvas.getContext('2d').drawImage(img, sx, sy, size, size, 0, 0, maxDim, maxDim);
            _epPendingAvatar389 = canvas.toDataURL('image/jpeg', 0.85);
          } catch (_) {
            _epPendingAvatar389 = raw;
          }
          _epResetAvatar389 = false;
          setEpPreview389(_epPendingAvatar389, document.getElementById('editProfileNameInput')?.value);
          document.getElementById('epResetAvatarBtn')?.classList.remove('hidden');
        };
        img.onerror = () => {
          _epPendingAvatar389 = raw;
          _epResetAvatar389 = false;
          setEpPreview389(raw, document.getElementById('editProfileNameInput')?.value);
          document.getElementById('epResetAvatarBtn')?.classList.remove('hidden');
        };
        img.src = raw;
      };
      reader.readAsDataURL(file);
    };
    window.resetEditProfileAvatar = function () {
      _epPendingAvatar389 = null;
      _epResetAvatar389 = true;
      const u = getStoredUser389();
      const nm = (document.getElementById('editProfileNameInput')?.value || u?.name || 'FOBS').trim();
      setEpPreview389(u ? `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(nm)}` : '', nm);
      document.getElementById('epResetAvatarBtn')?.classList.add('hidden');
    };
    window.saveEditedProfile = async function () {
      const nameInput = document.getElementById('editProfileNameInput');
      const saveBtn = document.getElementById('btnSaveEditedProfile');
      const newName = (nameInput ? nameInput.value : '').replace(/\s+/g, ' ').trim();
      if (newName.length < 2) {
        if (typeof window.showToast === 'function') window.showToast('⚠️ নাম কমপক্ষে ২ অক্ষরের হতে হবে');
        nameInput?.focus();
        return;
      }
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> সেভ হচ্ছে...';
      }
      try {
        const u = getStoredUser389();
        const token = localStorage.getItem(window.AUTH_TOKEN_KEY || 'fobs_auth_token') || '';
        const deviceId = localStorage.getItem('fobs_device_id') || '';
        const base = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
        const headers = { 'Content-Type': 'application/json' };
        if (token && !token.startsWith('fobs_local_token_') && !token.startsWith('fobs_quick_token_')) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        const res = await fetch(`${base}/api/user/profile`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: newName,
            avatarData: _epPendingAvatar389 || undefined,
            removeAvatar: _epResetAvatar389,
            googleId: u?.googleId || u?.id || undefined,
            email: u?.email || undefined,
            deviceId: !u ? deviceId : undefined
          })
        }).catch(() => null);
        let updatedUser = null;
        let newToken = '';
        if (res) {
          const data = await res.json().catch(() => null);
          if (!res.ok) throw new Error(data?.error || 'প্রোফাইল আপডেট করা যায়নি');
          if (data?.success && data.user) { updatedUser = data.user; newToken = data.token || ''; }
        }
        if (u) {
          const finalUser = {
            ...u,
            name: updatedUser?.name || newName,
            picture: updatedUser?.picture || (_epResetAvatar389 ? `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(newName)}` : (_epPendingAvatar389 || u.picture)),
            email: u.email
          };
          window.currentUser = finalUser;
          try { localStorage.setItem('fobs_user', JSON.stringify(finalUser)); } catch (_) {}
          if (newToken) { try { localStorage.setItem(window.AUTH_TOKEN_KEY || 'fobs_auth_token', newToken); } catch (_) {} }
          try { document.cookie = `fobs_user=${encodeURIComponent(JSON.stringify(finalUser))}; path=/; max-age=31536000; SameSite=Lax`; } catch (_) {}
          try { if (window.AndroidApp && typeof window.AndroidApp.saveUserSession === 'function') window.AndroidApp.saveUserSession(JSON.stringify(finalUser)); } catch (_) {}
        } else {
          const prevG = getGuestProf389() || {};
          try {
            localStorage.setItem('fobs_guest_profile', JSON.stringify({
              name: updatedUser?.name || newName,
              picture: updatedUser?.picture || (_epResetAvatar389 ? '' : (_epPendingAvatar389 || prevG.picture || ''))
            }));
          } catch (_) {}
        }
        if (typeof window.updateAuthUI === 'function') window.updateAuthUI();
        if (typeof window.syncMeDynamicUI === 'function') window.syncMeDynamicUI();
        window.closeEditProfileModal();
        if (typeof window.showToast === 'function') window.showToast('✅ প্রোফাইল সফলভাবে আপডেট হয়েছে!');
      } catch (err) {
        if (typeof window.showToast === 'function') window.showToast(`⚠️ ${err.message || 'প্রোফাইল আপডেট ব্যর্থ হয়েছে'}`);
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> সেভ করুন (Save Changes)';
        }
      }
    };

    window.handleMeProfileClick = function () {
      const u = getStoredUser389();
      if (u) window.openEditProfileModal();
      else if (typeof window.openAuthModal === 'function') window.openAuthModal();
      else if (typeof window.openSimpleLoginModal === 'function') window.openSimpleLoginModal();
    };
    setTimeout(ensureEditProfileDOM389, 150);
    setTimeout(ensureEditProfileDOM389, 900);

    // Always display HIGHEST available quality on card left badge (without altering fast-start playback stream)
    const resolveHighQualityLabel388 = (item) => {
      if (!item) return '';
      const nums = [];
      const scan = (src) => {
        if (!src) return;
        if (typeof src === 'number' && isFinite(src) && src >= 144) { nums.push(src); return; }
        if (typeof src === 'string') {
          if (/\b(2160p|4k|uhd)\b/i.test(src)) nums.push(2160);
          const m = src.match(/(\d{3,4})\s*p/gi) || [];
          for (let i = 0; i < m.length; i++) {
            const n = parseInt(m[i], 10);
            if (n >= 144 && n <= 4320) nums.push(n);
          }
          return;
        }
        if (Array.isArray(src)) {
          for (let i = 0; i < src.length; i++) {
            const el = src[i];
            scan(el && typeof el === 'object' ? (el.resolution || el.quality || el.label || el.name) : el);
          }
        }
      };
      scan(item.qualities);
      scan(item.qualityDetails);
      scan(item.servers);
      if (item.episodes && item.episodes[0]) {
        scan(item.episodes[0].servers);
        scan(item.episodes[0].qualities);
      }
      if (item.seasons && item.seasons[0] && item.seasons[0].episodes && item.seasons[0].episodes[0]) {
        scan(item.seasons[0].episodes[0].servers);
        scan(item.seasons[0].episodes[0].qualities);
      }
      scan(item.resolution);
      scan(item.quality);
      scan(item.badgeLeft);
      if (nums.length === 0) return String(item.badgeLeft || '').trim();
      const maxRes = Math.max.apply(null, nums);
      if (maxRes >= 2160) return '4K UHD';
      if (maxRes >= 1440) return '1440p QHD';
      if (maxRes >= 1080) return '1080p FHD';
      if (maxRes >= 720) return '720p HD';
      return `${maxRes}p`;
    };
    window.resolveHighQualityBadgeText = resolveHighQualityLabel388;

    const installHighQualityBadgeFix = () => {
      const _origBadge = window.getCardBadgeLeft;
      if (_origBadge && _origBadge._fobsHighBadge388) return;
      const esc = typeof window.escapeHtml === 'function'
        ? window.escapeHtml
        : (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const fixedGetCardBadgeLeft = function (item) {
        if (!item) return '';
        const ongoingArr = Array.isArray(window.appState?.content?.ongoing) ? window.appState.content.ongoing : [];
        const ongoingEntry = ongoingArr.find(o => o && (o.id === item.id || (item.subjectId && String(o.id) === String(item.subjectId))));
        if (ongoingEntry) {
          const text = ongoingEntry.badgeLeft || item.badgeLeft || 'Ongoing';
          return `<span class="card-badge-left ongoing-badge" style="background: linear-gradient(135deg, #ff7a00 0%, #ff3d00 100%) !important; color: #ffffff !important; font-weight: 800 !important; box-shadow: 0 2px 8px rgba(255,102,0,0.55); border: 1px solid rgba(255,255,255,0.35);">${esc(text)}</span>`;
        }
        const rawLeft = String(item.badgeLeft || '').trim();
        if (rawLeft && rawLeft.toLowerCase().includes('ongoing')) return '';
        if (!rawLeft || /\b(\d{3,4})\s*p\b|4k|uhd/i.test(rawLeft)) {
          const highText = resolveHighQualityLabel388(item);
          return highText ? `<span class="card-badge-left">${esc(highText)}</span>` : '';
        }
        return `<span class="card-badge-left">${esc(rawLeft)}</span>`;
      };
      fixedGetCardBadgeLeft._fobsHighBadge388 = true;
      window.getCardBadgeLeft = fixedGetCardBadgeLeft;
    };
    installHighQualityBadgeFix();
    setTimeout(installHighQualityBadgeFix, 200);
    setTimeout(installHighQualityBadgeFix, 1000);

    // Exact Curated Trending order override (never drop 2nd audio variant or overwrite movie-first home rankings!)
    const installTrendingOrderFix = () => {
      const _origCurated = window.getCuratedItems;
      if (typeof _origCurated !== 'function' || _origCurated._fobsCurated387) return;
      const fixedGetCuratedItems = function (category, limit) {
        const c = window.appState?.content;
        if (!c) return [];
        const allMedia = [...(c.movies || []), ...(c.series || [])];
        const mediaMap = new Map();
        allMedia.forEach(m => {
          if (m.id) mediaMap.set(String(m.id), m);
          if (m.subjectId) mediaMap.set(String(m.subjectId), m);
          const clean = String(m.id || '').replace(/^mb-[ms]-/, '');
          if (clean) mediaMap.set(clean, m);
        });

        let ids = (c.curatedTrending && Array.isArray(c.curatedTrending[category]))
          ? c.curatedTrending[category]
          : [];
        if (category === 'home' && (!ids || ids.length === 0)) {
          const mIds = (c.curatedTrending && Array.isArray(c.curatedTrending.movies)) ? c.curatedTrending.movies : [];
          const sIds = (c.curatedTrending && Array.isArray(c.curatedTrending.series)) ? c.curatedTrending.series : [];
          const weaved = [];
          const maxL = Math.max(sIds.length, mIds.length);
          for (let i = 0; i < maxL; i++) {
            if (i < sIds.length) weaved.push(sIds[i]);
            if (i < mIds.length) weaved.push(mIds[i]);
          }
          if (weaved.length > 0) ids = weaved;
        }

        const list = [];
        const seen = new Set();
        for (const id of ids) {
          const sId = String(id).trim();
          if (sId.includes('1789038705722774000') || sId === 'mb-m-4068249679832695632') continue;
          const clean = sId.replace(/^mb-[ms]-/, '');
          const found = mediaMap.get(sId) || mediaMap.get(clean);
          if (found && !seen.has(found.id)) {
            seen.add(found.id);
            list.push(found);
          }
        }
        let result = list;
        if (result.length === 0 && typeof _origCurated === 'function') {
          return _origCurated.apply(this, arguments);
        }
        return typeof limit === 'number' ? result.slice(0, limit) : result;
      };
      fixedGetCuratedItems._fobsCurated387 = true;
      window.getCuratedItems = fixedGetCuratedItems;
    };
    installTrendingOrderFix();
    setTimeout(installTrendingOrderFix, 200);
    setTimeout(installTrendingOrderFix, 1000);
    setTimeout(() => {
      try {
        const base = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
        fetch(`${base}/api/trending-curator?_t=${Date.now()}`, { cache: 'no-store' })
          .then(r => (r && r.ok ? r.json() : null))
          .then(d => {
            if (d && d.success && d.data && window.appState?.content) {
              const prevTr = JSON.stringify(window.appState.content.curatedTrending || {});
              const nextTr = JSON.stringify(d.data || {});
              if (prevTr !== nextTr) {
                window.appState.content.curatedTrending = d.data;
                if (typeof window.renderHomeFeeds === 'function') window.renderHomeFeeds();
                if (typeof window.renderAllMovies === 'function') window.renderAllMovies();
                if (typeof window.renderAllSeries === 'function') window.renderAllSeries();
                if (typeof window.renderAllAnime === 'function') window.renderAllAnime();
              }
            }
          })
          .catch(() => {});
      } catch (_) {}
    }, 1800);

    // One-time WebView localStorage cleanup + slim saveContentToCache override (prevents QuotaExceededError from rolling back OTA or wiping categories!)
    try {
      ['fobs_content_cache', 'fobs_cst_map', 'fobs_cst_cache_bust', 'fobs_tv_content_cache_v80', 'fobs_tv_content_cache_v81', 'fobs_tv_content_cache_v82'].forEach(k => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
      if (!window._fobsSlimCacheInstalled) {
        window._fobsSlimCacheInstalled = true;
        const slimCard = (it) => {
          if (!it || typeof it !== 'object') return it;
          const { seasons, episodes, servers, captions, subtitles, cast, description, overview, ...rest } = it;
          return rest;
        };
        window.saveContentToCache = function (data) {
          if (!data || typeof data !== 'object') return;
          try {
            const light = {
              featured: slimCard(data.featured),
              movies: (data.movies || []).slice(0, 120).map(slimCard),
              series: (data.series || []).slice(0, 120).map(slimCard),
              liveTv: (data.liveTv || []).slice(0, 60),
              upcoming: (data.upcoming || []).slice(0, 30).map(slimCard),
              homeSections: data.homeSections || [],
              curatedTrending: data.curatedTrending || {},
              ongoing: (data.ongoing || []).slice(0, 40)
            };
            localStorage.setItem('fobs_tv_content_cache_v83', JSON.stringify(light));
            localStorage.setItem('fobs_tv_last_sync_time', Date.now().toString());
          } catch (_) {}
        };
      }
    } catch (_) {}

    const getApiBaseP = () => {
      let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
      if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
      return b;
    };
    const getPollUid = () => {
      try {
        if (window.appState?.currentUser?.id) return String(window.appState.currentUser.id);
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        if (u && (u.id || u.googleId || u.email)) return String(u.id || u.googleId || u.email);
        let g = localStorage.getItem('fobs_guest_uid');
        if (!g) { g = 'guest_' + Math.random().toString(36).slice(2, 10); localStorage.setItem('fobs_guest_uid', g); }
        return g;
      } catch (_) { return 'guest_viewer'; }
    };
    const getPollUName = () => {
      try {
        if (window.appState?.currentUser?.name) return String(window.appState.currentUser.name);
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        return (u && (u.name || u.email)) ? String(u.name || u.email) : 'FOBS Viewer';
      } catch (_) { return 'FOBS Viewer'; }
    };
    const escP = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const hasCommentedNotice = (popup) => {
      if (!popup || !popup.id) return false;
      if (popup.myCommented === true) return true;
      try {
        const uid = getPollUid();
        if (localStorage.getItem('fobs_commented_notice_' + popup.id + '_' + uid) === '1') return true;
        if (localStorage.getItem('fobs_commented_notice_' + popup.id) === '1') return true;
      } catch (_) {}
      return false;
    };

    const getLockToastMsg = () => (
      window._fobsNoticeCommentLocked
        ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
        : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!'
    );

    const applyPollUiToOverlay = (popup) => {
      const ov = document.getElementById('announcementPopupOverlay');
      if (!ov || !popup) return;
      window._fobsCurrentAnnouncement = popup;

      const isPoll = !!(popup.poll && popup.poll.enabled && Array.isArray(popup.poll.options) && popup.poll.options.length >= 2);
      const likeBtn = document.getElementById('btnAnnounceLike');
      const dislikeBtn = document.getElementById('btnAnnounceDislike');
      const closeBtn = ov.querySelector('.announcement-close-btn');
      const dismissBtn = ov.querySelector('.announcement-dismiss-btn');
      const msgEl = document.getElementById('announcementMessage');

      let pollWrap = document.getElementById('announcementPollContainer');
      if (!pollWrap && msgEl && msgEl.parentNode) {
        pollWrap = document.createElement('div');
        pollWrap.id = 'announcementPollContainer';
        msgEl.parentNode.insertBefore(pollWrap, msgEl.nextSibling);
      }

      const updateVoteLock = (pollObj) => {
        const locked = isPoll ? (!pollObj || !pollObj.myVote) : !hasCommentedNotice(popup);
        window._fobsPollVoteLocked = locked;
        window._fobsNoticeCommentLocked = !isPoll && locked;
        if (closeBtn) {
          closeBtn.style.setProperty('display', locked ? 'none' : 'flex', 'important');
        }
        if (dismissBtn) {
          dismissBtn.style.setProperty('display', locked ? 'none' : 'flex', 'important');
        }
        let lockNote = document.getElementById('announcementPollLockNote');
        if (locked) {
          const noteText = isPoll
            ? 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না — একটি অপশন সিলেক্ট করুন।'
            : 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না — নিচে Comments-এ গিয়ে কমেন্ট সাবমিট করুন।';
          if (!lockNote && pollWrap && pollWrap.parentNode) {
            lockNote = document.createElement('div');
            lockNote.id = 'announcementPollLockNote';
            lockNote.style.cssText = 'margin:6px 0 4px; padding:7px 10px; border-radius:8px; background:rgba(239,68,68,0.14); border:1px solid rgba(239,68,68,0.35); color:#fca5a5; font-size:11.5px; font-weight:600; text-align:center;';
            pollWrap.parentNode.insertBefore(lockNote, pollWrap.nextSibling);
          }
          if (lockNote) lockNote.textContent = noteText;
        } else if (lockNote) {
          lockNote.remove();
        }
      };

      if (!isPoll) {
        if (pollWrap) { pollWrap.style.display = 'none'; pollWrap.innerHTML = ''; }
        if (likeBtn) likeBtn.style.removeProperty('display');
        if (dislikeBtn) dislikeBtn.style.removeProperty('display');
        updateVoteLock(null);
        return;
      }

      if (likeBtn) likeBtn.style.setProperty('display', 'none', 'important');
      if (dislikeBtn) dislikeBtn.style.setProperty('display', 'none', 'important');

      const renderPollOpts = (pollObj) => {
        if (!pollWrap) return;
        const total = Number(pollObj.totalVotes) || pollObj.options.reduce((a, b) => a + (Number(b.votes) || 0), 0);
        const hasVoted = !!pollObj.myVote;
        pollWrap.style.cssText = 'display:block; margin:12px 0; padding:12px; border-radius:12px; background:rgba(15,23,42,0.82); border:1px solid rgba(56,189,248,0.32);';
        pollWrap.innerHTML = `
          <div style="font-size:13px; font-weight:700; color:#e2e8f0; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <span><i class="fa-solid fa-square-poll-vertical" style="color:#00f2fe; margin-right:6px;"></i>${escP(pollObj.question || 'Cast Your Vote')}</span>
            <span style="font-size:11px; color:#94a3b8; font-weight:600; white-space:nowrap;">${total} ${total === 1 ? 'vote' : 'votes'}</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${pollObj.options.map(opt => {
              const isMine = pollObj.myVote === opt.id;
              const pct = Number(opt.percent) || (total > 0 ? Math.round(((Number(opt.votes) || 0) / total) * 100) : 0);
              return `
                <button type="button" class="fobs-ann-poll-opt" data-opt-id="${escP(opt.id)}"
                  style="position:relative; width:100%; text-align:left; padding:10px 12px; border-radius:10px; overflow:hidden; cursor:pointer; background:rgba(255,255,255,0.06); border:1px solid ${isMine ? '#00f2fe' : 'rgba(255,255,255,0.14)'}; color:#f8fafc; font-size:13px; font-weight:${isMine ? '700' : '500'}; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <span style="position:absolute; left:0; top:0; bottom:0; width:${hasVoted ? pct : 0}%; background:${isMine ? 'rgba(0,242,254,0.24)' : 'rgba(148,163,184,0.16)'}; transition:width 0.35s ease; pointer-events:none;"></span>
                  <span style="position:relative; z-index:1; display:flex; align-items:center; gap:7px;">
                    <i class="fa-solid ${isMine ? 'fa-circle-check' : 'fa-circle'}" style="font-size:12px; color:${isMine ? '#00f2fe' : '#64748b'};"></i>
                    <span>${escP(opt.text)}</span>
                  </span>
                  <span style="position:relative; z-index:1; font-size:12px; font-weight:700; color:${isMine ? '#00f2fe' : '#cbd5e1'};">${hasVoted ? (pct + '%') : ''}</span>
                </button>
              `;
            }).join('')}
          </div>
        `;
        updateVoteLock(pollObj);

        pollWrap.querySelectorAll('.fobs-ann-poll-opt').forEach(btn => {
          btn.onclick = async (e) => {
            if (e) e.stopPropagation();
            const optId = btn.getAttribute('data-opt-id');
            if (!optId || !popup.id) return;
            try {
              const r = await fetch(`${getApiBaseP()}/api/announcements/${encodeURIComponent(popup.id)}/poll-vote`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ optionId: optId, userId: getPollUid(), userName: getPollUName() })
              });
              const d = await r.json();
              if (d && d.success && d.poll) {
                popup.poll = d.poll;
                renderPollOpts(d.poll);
                if (typeof window.showToast === 'function') window.showToast('আপনার ভোট নেওয়া হয়েছে!');
              }
            } catch (_) {}
          };
        });
      };

      renderPollOpts(popup.poll);
    };
    window._fobsApplyPopupLock = applyPollUiToOverlay;

    const guardCloseFns = () => {
      if (typeof window.closeAnnouncementPopup === 'function' && !window.closeAnnouncementPopup._fobsAnnLock383) {
        const origClose = window.closeAnnouncementPopup;
        const lockedClose = function () {
          if (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked) {
            if (typeof window.showToast === 'function') window.showToast(getLockToastMsg());
            return;
          }
          return origClose.apply(this, arguments);
        };
        lockedClose._fobsPollLock = true;
        lockedClose._fobsAnnLock383 = true;
        window.closeAnnouncementPopup = lockedClose;
      }
      if (typeof window.dismissAnnouncementPopup === 'function' && !window.dismissAnnouncementPopup._fobsAnnLock383) {
        const origDismiss = window.dismissAnnouncementPopup;
        const lockedDismiss = function () {
          if (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked) {
            if (typeof window.showToast === 'function') window.showToast(getLockToastMsg());
            return;
          }
          return origDismiss.apply(this, arguments);
        };
        lockedDismiss._fobsPollLock = true;
        lockedDismiss._fobsAnnLock383 = true;
        window.dismissAnnouncementPopup = lockedDismiss;
      }
      if (typeof window.handleAndroidBack === 'function' && !window.handleAndroidBack._fobsAnnLock385) {
        const origBack = window.handleAndroidBack;
        const lockedBack = function () {
          const nrPop = document.getElementById('fobsNoticeReplyPopupOverlay');
          if (nrPop) {
            const closeBtn = document.getElementById('fobsNoticeRepCloseBtn') || document.getElementById('fobsNoticeRepDismissBtn');
            if (closeBtn) closeBtn.click();
            else nrPop.remove();
            return true;
          }
          const ov = document.getElementById('announcementPopupOverlay');
          const isOpen = ov && (ov.classList.contains('open') || getComputedStyle(ov).display === 'flex');
          if (isOpen && (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked)) {
            if (typeof window.showToast === 'function') window.showToast(getLockToastMsg());
            return true;
          }
          return origBack.apply(this, arguments);
        };
        lockedBack._fobsAnnLock383 = true;
        lockedBack._fobsAnnLock385 = true;
        window.handleAndroidBack = lockedBack;
      }
    };

    const isIntroStillPlaying = () => {
      try {
        if (window._introFinished === true) return false;
        if (document.body && document.body.classList.contains('intro-active')) return true;
        const introOv = document.getElementById('appIntroOverlay');
        if (introOv) {
          const st = window.getComputedStyle ? window.getComputedStyle(introOv) : introOv.style;
          if (st && st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && !introOv.classList.contains('hidden')) {
            return true;
          }
        }
      } catch (_) {}
      return false;
    };

    const showPendingPollAfterIntro = () => {
      const ann = window._fobsLatestServerPopup;
      if (!ann || !ann.id) return;
      if (isIntroStillPlaying()) return;
      const ov = document.getElementById('announcementPopupOverlay');
      const isOpen = ov && (ov.classList.contains('open') || ov.style.display === 'flex');
      const dismissed = localStorage.getItem('fobs_dismissed_popup_v2_' + ann.id) || localStorage.getItem('fobs_dismissed_popup_' + ann.id);
      if (isOpen) {
        applyPollUiToOverlay(ann);
      } else if (!dismissed && typeof window.showAnnouncementPopup === 'function') {
        window.showAnnouncementPopup(ann);
        applyPollUiToOverlay(ann);
      }
      guardCloseFns();
    };

    // Always fetch latest popup directly, but NEVER display it until intro video finishes!
    const fetchAndAttachPollPopup = () => {
      fetch(`${getApiBaseP()}/api/announcements/popup?userId=${encodeURIComponent(getPollUid())}&_t=${Date.now()}`, { cache: 'no-store' })
        .then(r => (r && r.ok ? r.json() : null))
        .then(d => {
          const ann = d && d.announcement;
          if (!ann || !ann.id) return;
          window._fobsLatestServerPopup = ann;
          if (isIntroStillPlaying()) {
            const waitTimer = setInterval(() => {
              if (!isIntroStillPlaying()) {
                clearInterval(waitTimer);
                setTimeout(showPendingPollAfterIntro, 350);
              }
            }, 350);
            setTimeout(() => { try { clearInterval(waitTimer); } catch (_) {} }, 25000);
          } else {
            showPendingPollAfterIntro();
          }
        })
        .catch(() => {});
    };

    if (typeof window.finishIntroAndShowApp === 'function' && !window.finishIntroAndShowApp._fobsPollWait385) {
      const origFinishIntro = window.finishIntroAndShowApp;
      const wrappedFinishIntro = function () {
        const res = origFinishIntro.apply(this, arguments);
        setTimeout(showPendingPollAfterIntro, 350);
        setTimeout(() => { try { checkNoticeAdminReplies(); } catch (_) {} }, 950);
        return res;
      };
      wrappedFinishIntro._fobsPollWait = true;
      wrappedFinishIntro._fobsPollWait385 = true;
      window.finishIntroAndShowApp = wrappedFinishIntro;
    }

    const hookOverlayObserver = () => {
      const ov = document.getElementById('announcementPopupOverlay');
      if (ov && ov._fobsAnnLockObserved !== '3.8.3') {
        ov._fobsAnnLockObserved = '3.8.3';
        const obs = new MutationObserver(() => {
          const isOpen = ov.classList.contains('open') || ov.style.display === 'flex';
          if (isOpen) {
            const p = window._fobsCurrentAnnouncement || window._fobsLatestServerPopup;
            if (p && p.id) {
              applyPollUiToOverlay(p);
              guardCloseFns();
            } else {
              fetchAndAttachPollPopup();
            }
          }
        });
        obs.observe(ov, { attributes: true, attributeFilter: ['class', 'style'] });
      }
      if (ov && (ov.classList.contains('open') || ov.style.display === 'flex')) {
        const cur = window._fobsCurrentAnnouncement || window._fobsLatestServerPopup;
        if (cur && cur.id) applyPollUiToOverlay(cur);
      }
      guardCloseFns();
    };

    hookOverlayObserver();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookOverlayObserver);
    setTimeout(fetchAndAttachPollPopup, 1200);
    setTimeout(hookOverlayObserver, 1500);

    // Direct Admin Message Popup + Reply System (App Audience -> Specific User)
    const getDmViewerId = () => {
      try {
        return localStorage.getItem('fobs_viewer_id') || localStorage.getItem('fobs_device_id') || localStorage.getItem('fobs_guest_uid') || '';
      } catch (_) { return ''; }
    };
    const getDmEmail = () => {
      try {
        if (window.appState?.currentUser?.email) return String(window.appState.currentUser.email);
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        return (u && u.email) ? String(u.email) : '';
      } catch (_) { return ''; }
    };

    const showDirectAdminMsgPopup = (alertItem) => {
      if (!alertItem || !alertItem.id) return;
      try {
        if (localStorage.getItem('fobs_dm_done_' + alertItem.id)) return;
      } catch (_) {}
      if (isIntroStillPlaying()) {
        setTimeout(() => showDirectAdminMsgPopup(alertItem), 600);
        return;
      }
      let ov = document.getElementById('fobsDirectMsgPopupOverlay');
      if (ov) ov.remove();

      const accent = alertItem.type === 'urgent' ? '#ef4444' : (alertItem.type === 'warning' ? '#f59e0b' : (alertItem.type === 'success' ? '#10b981' : '#38bdf8'));
      ov = document.createElement('div');
      ov.id = 'fobsDirectMsgPopupOverlay';
      ov.style.cssText = 'position:fixed; inset:0; z-index:2147483646; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:18px;';
      ov.innerHTML = `
        <div style="width:100%; max-width:420px; border-radius:18px; background:linear-gradient(160deg,#0f172a,#1e293b); border:1px solid ${accent}; box-shadow:0 20px 50px rgba(0,0,0,0.65); padding:18px; color:#f8fafc; font-family:inherit;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px;">
            <span style="padding:4px 10px; border-radius:99px; background:rgba(56,189,248,0.16); color:${accent}; font-size:11px; font-weight:800; letter-spacing:0.6px;">
              <i class="fa-solid fa-envelope-open-text" style="margin-right:5px;"></i>ADMIN MESSAGE
            </span>
            <button type="button" id="fobsDmCloseBtn" style="width:32px; height:32px; border-radius:50%; border:none; background:rgba(255,255,255,0.1); color:#fff; cursor:pointer; font-size:15px;">✕</button>
          </div>
          <h3 style="margin:0 0 8px; font-size:17px; font-weight:800; color:#fff;">${escP(alertItem.title || 'Message from Admin')}</h3>
          <div style="font-size:13.5px; line-height:1.55; color:#e2e8f0; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:11px 12px; margin-bottom:12px; white-space:pre-wrap;">${escP(alertItem.message || '')}</div>
          <div style="margin-bottom:10px;">
            <label style="display:block; font-size:11.5px; color:#94a3b8; margin-bottom:6px; font-weight:600;">Reply to Admin:</label>
            <textarea id="fobsDmReplyInput" rows="2" placeholder="Write your reply here..." style="width:100%; box-sizing:border-box; border-radius:10px; border:1px solid rgba(255,255,255,0.16); background:rgba(2,6,23,0.65); color:#fff; padding:9px 11px; font-size:13px; resize:none; outline:none;"></textarea>
          </div>
          <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button type="button" id="fobsDmDismissBtn" style="padding:9px 14px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:transparent; color:#cbd5e1; font-size:13px; font-weight:600; cursor:pointer;">Close</button>
            <button type="button" id="fobsDmSendReplyBtn" style="padding:9px 16px; border-radius:10px; border:none; background:linear-gradient(135deg,#00f2fe,#4facfe); color:#020617; font-size:13px; font-weight:800; cursor:pointer;">Send Reply</button>
          </div>
        </div>
      `;
      document.body.appendChild(ov);
      try {
        fetch(`${getApiBaseP()}/api/user/direct-messages/${encodeURIComponent(alertItem.id)}/ack`, { method: 'POST' }).catch(() => {});
      } catch (_) {}

      const closeDm = () => {
        try { localStorage.setItem('fobs_dm_done_' + alertItem.id, '1'); } catch (_) {}
        ov.remove();
      };
      document.getElementById('fobsDmCloseBtn').onclick = closeDm;
      document.getElementById('fobsDmDismissBtn').onclick = closeDm;
      document.getElementById('fobsDmSendReplyBtn').onclick = async () => {
        const txt = (document.getElementById('fobsDmReplyInput')?.value || '').trim();
        if (!txt) {
          if (typeof window.showToast === 'function') window.showToast('Please write a reply first');
          return;
        }
        const btn = document.getElementById('fobsDmSendReplyBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
        try {
          const r = await fetch(`${getApiBaseP()}/api/user/direct-messages/${encodeURIComponent(alertItem.id)}/reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reply: txt, userId: getPollUid(), userName: getPollUName() })
          });
          const d = await r.json();
          if (d && d.success) {
            if (typeof window.showToast === 'function') window.showToast('Reply sent to Admin!');
            closeDm();
          } else {
            if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
          }
        } catch (_) {
          if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
        }
      };
    };

    const checkDirectAdminMessages = () => {
      if (isIntroStillPlaying() || (typeof document !== 'undefined' && document.hidden)) return;
      const qs = `userId=${encodeURIComponent(getPollUid())}&viewerId=${encodeURIComponent(getDmViewerId())}&userEmail=${encodeURIComponent(getDmEmail())}&_t=${Date.now()}`;
      fetch(`${getApiBaseP()}/api/user/direct-messages?${qs}`, { cache: 'no-store' })
        .then(r => (r && r.ok ? r.json() : null))
        .then(d => {
          if (d && Array.isArray(d.alerts) && d.alerts.length > 0) {
            showDirectAdminMsgPopup(d.alerts[0]);
          }
        })
        .catch(() => {});
    };
    if (!window._fobsDmPollStarted) {
      window._fobsDmPollStarted = true;
      const isTvP = document.documentElement.classList.contains('fobs-tv-mode') || /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
      const runDmPoll = () => {
        if (isTvP) {
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && !vp.paused) return;
          if (window._fobsLastRemoteKeyTs && Date.now() - window._fobsLastRemoteKeyTs < 2500) return;
        }
        checkDirectAdminMessages();
      };
      setTimeout(runDmPoll, isTvP ? 8000 : 4500);
      setInterval(() => { if (!document.hidden && !document.body.classList.contains('player-open')) runDmPoll(); }, isTvP ? 120000 : 90000);
    }

    // Video Report Admin Reply Popup + User Reply System
    const showReportReplyPopup = (rep) => {
      const repId = rep && (rep._id || rep.id);
      if (!repId) return;
      const replyVerKey = 'fobs_rep_done_' + repId + '_' + (rep.adminReplyAt || rep.adminReply || '').slice(0, 24);
      try {
        if (localStorage.getItem(replyVerKey)) return;
      } catch (_) {}
      if (isIntroStillPlaying()) {
        setTimeout(() => showReportReplyPopup(rep), 600);
        return;
      }
      let ov = document.getElementById('fobsReportReplyPopupOverlay');
      if (ov) ov.remove();

      ov = document.createElement('div');
      ov.id = 'fobsReportReplyPopupOverlay';
      ov.style.cssText = 'position:fixed; inset:0; z-index:2147483646; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:18px;';
      ov.innerHTML = `
        <div style="width:100%; max-width:420px; border-radius:18px; background:linear-gradient(160deg,#0f172a,#1e293b); border:1px solid #10b981; box-shadow:0 20px 50px rgba(0,0,0,0.65); padding:18px; color:#f8fafc; font-family:inherit;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px;">
            <span style="padding:4px 10px; border-radius:99px; background:rgba(16,185,129,0.16); color:#34d399; font-size:11px; font-weight:800; letter-spacing:0.6px;">
              <i class="fa-solid fa-comment-dots" style="margin-right:5px;"></i>VIDEO REPORT REPLY
            </span>
            <button type="button" id="fobsRepCloseBtn" style="width:32px; height:32px; border-radius:50%; border:none; background:rgba(255,255,255,0.1); color:#fff; cursor:pointer; font-size:15px;">✕</button>
          </div>
          <h3 style="margin:0 0 6px; font-size:16px; font-weight:800; color:#fff;">${escP(rep.mediaTitle || 'Video Report Update')}</h3>
          <div style="font-size:12px; color:#fb7185; margin-bottom:8px;">আপনার রিপোর্ট: ${escP(rep.reason || 'Issue')}</div>
          <div style="font-size:13.5px; line-height:1.55; color:#e2e8f0; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.28); border-radius:12px; padding:11px 12px; margin-bottom:12px; white-space:pre-wrap;">🛡️ <b>${escP(rep.replyAdminName || 'Admin')}:</b> ${escP(rep.adminReply || '')}</div>
          <div style="margin-bottom:10px;">
            <label style="display:block; font-size:11.5px; color:#94a3b8; margin-bottom:6px; font-weight:600;">Reply to Admin:</label>
            <textarea id="fobsRepReplyInput" rows="2" placeholder="Write your reply here..." style="width:100%; box-sizing:border-box; border-radius:10px; border:1px solid rgba(255,255,255,0.16); background:rgba(2,6,23,0.65); color:#fff; padding:9px 11px; font-size:13px; resize:none; outline:none;"></textarea>
          </div>
          <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button type="button" id="fobsRepDismissBtn" style="padding:9px 14px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:transparent; color:#cbd5e1; font-size:13px; font-weight:600; cursor:pointer;">Close</button>
            <button type="button" id="fobsRepSendReplyBtn" style="padding:9px 16px; border-radius:10px; border:none; background:linear-gradient(135deg,#10b981,#34d399); color:#020617; font-size:13px; font-weight:800; cursor:pointer;">Send Reply</button>
          </div>
        </div>
      `;
      document.body.appendChild(ov);

      const ackAndClose = () => {
        try { localStorage.setItem(replyVerKey, '1'); } catch (_) {}
        fetch(`${getApiBaseP()}/api/reports/${encodeURIComponent(repId)}/ack-reply`, { method: 'POST' }).catch(() => {});
        ov.remove();
      };
      document.getElementById('fobsRepCloseBtn').onclick = ackAndClose;
      document.getElementById('fobsRepDismissBtn').onclick = ackAndClose;
      document.getElementById('fobsRepSendReplyBtn').onclick = async () => {
        const txt = (document.getElementById('fobsRepReplyInput')?.value || '').trim();
        if (!txt) {
          if (typeof window.showToast === 'function') window.showToast('Please write a reply first');
          return;
        }
        const btn = document.getElementById('fobsRepSendReplyBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
        try {
          const r = await fetch(`${getApiBaseP()}/api/reports/${encodeURIComponent(repId)}/user-reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reply: txt, userId: getPollUid(), userName: getPollUName() })
          });
          const d = await r.json();
          if (d && d.success) {
            if (typeof window.showToast === 'function') window.showToast('Reply sent to Admin!');
            ackAndClose();
          } else {
            if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
          }
        } catch (_) {
          if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
        }
      };
    };

    const checkVideoReportReplies = () => {
      if (isIntroStillPlaying() || (typeof document !== 'undefined' && document.hidden)) return;
      let localIds = '[]';
      try { localIds = localStorage.getItem('fobs_my_report_ids') || '[]'; } catch (_) {}
      const qs = `userId=${encodeURIComponent(getPollUid())}&deviceId=${encodeURIComponent(getDmViewerId())}&userEmail=${encodeURIComponent(getDmEmail())}&userName=${encodeURIComponent(getPollUName())}&reportIds=${encodeURIComponent(localIds)}&_t=${Date.now()}`;
      fetch(`${getApiBaseP()}/api/reports/unread-replies?${qs}`, { cache: 'no-store' })
        .then(r => (r && r.ok ? r.json() : null))
        .then(d => {
          if (d && Array.isArray(d.replies) && d.replies.length > 0) {
            showReportReplyPopup(d.replies[0]);
          }
        })
        .catch(() => {});
    };
    if (!window._fobsRepPollStarted) {
      window._fobsRepPollStarted = true;
      const isTvP2 = document.documentElement.classList.contains('fobs-tv-mode') || /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
      const runRepPoll = () => {
        if (isTvP2) {
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && !vp.paused) return;
          if (window._fobsLastRemoteKeyTs && Date.now() - window._fobsLastRemoteKeyTs < 2500) return;
        }
        checkVideoReportReplies();
      };
      setTimeout(runRepPoll, isTvP2 ? 10500 : 6200);
      setInterval(() => { if (!document.hidden && !document.body.classList.contains('player-open')) runRepPoll(); }, isTvP2 ? 120000 : 95000);
    }

    // Notice / Poll Comment Admin Reply Popup + User Follow-Up Cycle (Always freely closable; independent of first-comment lock!)
    const getPollUAvatar = () => {
      try {
        if (window.appState?.currentUser?.picture) return String(window.appState.currentUser.picture);
        const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
        if (u && u.picture) return String(u.picture);
      } catch (_) {}
      return `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(getPollUName())}`;
    };

    const showNoticeAdminReplyPopup = (rep) => {
      if (!rep || !rep.noticeId || !rep.commentId || !rep.latestAdminReply || !rep.latestAdminReply.id) return;
      const repId = String(rep.latestAdminReply.id);
      const seenKey = 'fobs_ann_rep_seen_' + rep.commentId + '_' + repId;
      try {
        if (localStorage.getItem(seenKey) === '1') return;
      } catch (_) {}

      const annOv = document.getElementById('announcementPopupOverlay');
      const annIsOpen = annOv && (annOv.classList.contains('open') || annOv.style.display === 'flex');
      if (
        isIntroStillPlaying() ||
        annIsOpen ||
        document.getElementById('fobsDirectMsgPopupOverlay') ||
        document.getElementById('fobsReportReplyPopupOverlay') ||
        document.getElementById('fobsNoticeReplyPopupOverlay')
      ) {
        return;
      }

      const repliesList = Array.isArray(rep.replies) ? rep.replies : [];
      const threadHtml = repliesList.map((r, idx) => {
        const isUserRep = r.role === 'user';
        const isLatestAdmin = !isUserRep && (r.id === repId || idx === repliesList.length - 1);
        return `
          <div style="padding:7px 10px; border-radius:10px; background:${isUserRep ? 'rgba(99,102,241,0.14)' : (isLatestAdmin ? 'rgba(0,242,254,0.14)' : 'rgba(0,242,254,0.07)')}; border:1px solid ${isUserRep ? 'rgba(129,140,248,0.32)' : (isLatestAdmin ? 'rgba(0,242,254,0.45)' : 'rgba(0,242,254,0.18)')};">
            <div style="font-size:10.5px; font-weight:700; color:${isUserRep ? '#a5b4fc' : '#00f2fe'}; margin-bottom:2px;">
              ${isUserRep ? ('👤 ' + escP(r.author || getPollUName())) : ('🛡️ ' + escP(r.author || 'FOBS TV Admin'))}
            </div>
            <div style="font-size:12.5px; color:#f1f5f9; line-height:1.45; word-break:break-word;">${escP(r.text || '')}</div>
          </div>
        `;
      }).join('');

      const ov = document.createElement('div');
      ov.id = 'fobsNoticeReplyPopupOverlay';
      ov.style.cssText = 'position:fixed; inset:0; z-index:2147483646; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:18px;';
      ov.innerHTML = `
        <div style="width:100%; max-width:420px; border-radius:18px; background:linear-gradient(160deg,#0f172a,#1e293b); border:1px solid #00f2fe; box-shadow:0 20px 50px rgba(0,0,0,0.68); padding:18px; color:#f8fafc; font-family:inherit;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px;">
            <span style="padding:4px 10px; border-radius:99px; background:rgba(0,242,254,0.16); color:#00f2fe; font-size:11px; font-weight:800; letter-spacing:0.5px;">
              <i class="fa-solid fa-reply" style="margin-right:5px;"></i>ADMIN COMMENT REPLY
            </span>
            <button type="button" id="fobsNoticeRepCloseBtn" aria-label="Close" style="width:32px; height:32px; border-radius:50%; border:none; background:rgba(255,255,255,0.12); color:#fff; cursor:pointer; font-size:15px;">✕</button>
          </div>
          <h3 style="margin:0 0 4px; font-size:16px; font-weight:800; color:#fff;">অ্যাডমিন আপনার কমেন্টে রিপ্লাই দিয়েছেন!</h3>
          <div style="font-size:11.5px; color:#94a3b8; margin-bottom:10px;">${escP(rep.noticeTag || 'NOTICE')} • ${escP(rep.noticeTitle || 'Notice')}</div>
          <div style="font-size:12px; color:#cbd5e1; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:8px 10px; margin-bottom:10px;">
            <span style="color:#38bdf8; font-weight:700;">আপনার কমেন্ট:</span> ${escP(rep.commentText || '')}
          </div>
          <div id="fobsNoticeRepThread" style="max-height:175px; overflow-y:auto; display:flex; flex-direction:column; gap:7px; margin-bottom:12px; padding-right:2px;">
            ${threadHtml}
          </div>
          <div style="margin-bottom:10px;">
            <label style="display:block; font-size:11.5px; color:#94a3b8; margin-bottom:5px; font-weight:600;">পাল্টা রিপ্লাই দিন (Reply back):</label>
            <textarea id="fobsNoticeRepInput" rows="2" placeholder="আপনার উত্তর লিখুন..." maxlength="400" style="width:100%; box-sizing:border-box; border-radius:10px; border:1px solid rgba(56,189,248,0.28); background:rgba(2,6,23,0.7); color:#fff; padding:9px 11px; font-size:13px; resize:none; outline:none;"></textarea>
          </div>
          <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button type="button" id="fobsNoticeRepDismissBtn" style="padding:9px 15px; border-radius:10px; border:1px solid rgba(255,255,255,0.18); background:transparent; color:#cbd5e1; font-size:13px; font-weight:600; cursor:pointer;">Close</button>
            <button type="button" id="fobsNoticeRepSendBtn" style="padding:9px 16px; border-radius:10px; border:none; background:linear-gradient(135deg,#00f2fe,#4facfe); color:#020617; font-size:13px; font-weight:800; cursor:pointer;">Send Reply</button>
          </div>
        </div>
      `;
      document.body.appendChild(ov);
      const threadBox = document.getElementById('fobsNoticeRepThread');
      if (threadBox) threadBox.scrollTop = threadBox.scrollHeight;

      const ackAndClose = () => {
        try { localStorage.setItem(seenKey, '1'); } catch (_) {}
        fetch(`${getApiBaseP()}/api/announcements/${encodeURIComponent(rep.noticeId)}/comments/${encodeURIComponent(rep.commentId)}/ack-reply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: getPollUid(), replyId: repId })
        }).catch(() => {});
        ov.remove();
      };

      ov.addEventListener('click', (e) => { if (e && e.target === ov) ackAndClose(); });
      document.getElementById('fobsNoticeRepCloseBtn').onclick = ackAndClose;
      document.getElementById('fobsNoticeRepDismissBtn').onclick = ackAndClose;
      document.getElementById('fobsNoticeRepSendBtn').onclick = async () => {
        const inp = document.getElementById('fobsNoticeRepInput');
        const txt = (inp?.value || '').trim();
        if (!txt) {
          if (typeof window.showToast === 'function') window.showToast('অনুগ্রহ করে প্রথমে রিপ্লাই লিখুন!');
          try { if (inp) inp.focus(); } catch (_) {}
          return;
        }
        const btn = document.getElementById('fobsNoticeRepSendBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
        try {
          const r = await fetch(`${getApiBaseP()}/api/announcements/${encodeURIComponent(rep.noticeId)}/comments/${encodeURIComponent(rep.commentId)}/user-reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: getPollUid(), name: getPollUName(), avatar: getPollUAvatar(), text: txt })
          });
          const d = await r.json();
          if (d && d.success) {
            if (window._fobsCurrentAnnouncement && window._fobsCurrentAnnouncement.id === rep.noticeId && Array.isArray(d.comments)) {
              window._fobsCurrentAnnouncement.comments = d.comments;
            }
            if (typeof window.showToast === 'function') window.showToast('আপনার রিপ্লাই অ্যাডমিনের কাছে পাঠানো হয়েছে!');
            ackAndClose();
          } else {
            if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
            if (typeof window.showToast === 'function') window.showToast((d && d.error) || 'রিপ্লাই পাঠানো যায়নি!');
          }
        } catch (_) {
          if (btn) { btn.disabled = false; btn.textContent = 'Send Reply'; }
          if (typeof window.showToast === 'function') window.showToast('নেটওয়ার্ক সমস্যা, আবার চেষ্টা করুন!');
        }
      };
    };

    const checkNoticeAdminReplies = () => {
      if (isIntroStillPlaying() || (typeof document !== 'undefined' && document.hidden)) return;
      const uid = getPollUid();
      if (!uid) return;
      fetch(`${getApiBaseP()}/api/announcements/unread-replies?userId=${encodeURIComponent(uid)}&_t=${Date.now()}`, { cache: 'no-store' })
        .then(r => (r && r.ok ? r.json() : null))
        .then(d => {
          if (d && Array.isArray(d.replies) && d.replies.length > 0) {
            showNoticeAdminReplyPopup(d.replies[0]);
          }
        })
        .catch(() => {});
    };
    if (!window._fobsNoticeRepPollStarted) {
      window._fobsNoticeRepPollStarted = true;
      const isTvP3 = document.documentElement.classList.contains('fobs-tv-mode') || /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
      const runNoticePoll = () => {
        if (isTvP3) {
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && !vp.paused) return;
          if (window._fobsLastRemoteKeyTs && Date.now() - window._fobsLastRemoteKeyTs < 2500) return;
        }
        checkNoticeAdminReplies();
      };
      setTimeout(runNoticePoll, isTvP3 ? 9000 : 5000);
      setInterval(() => { if (!document.hidden && !document.body.classList.contains('player-open')) runNoticePoll(); }, isTvP3 ? 120000 : 90000);
    }
  } catch (_) {}
})();

// Isolated Smart TV Permanent Widescreen, Landscape Lock & Lightweight GPU Performance Mode (OTA v3.9.0)
(function () {
  try {
    const isTv = () => {
      try {
        if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) return true;
        if (window.AndroidBridge && typeof window.AndroidBridge.isTvDevice === 'function' && window.AndroidBridge.isTvDevice()) return true;
      } catch (_) {}
      return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '') ||
             document.documentElement.classList.contains('fobs-tv-mode');
    };
    if (!isTv() || window._fobsTvWidescreenLockVer === '3.9.0') return;
    window._fobsTvWidescreenLockVer = '3.9.0';

    // Lightweight DOM Cap Hook on TV: prevents legacy baked APKs from rendering 6,500+ DOM cards across hidden tabs!
    const installTvDomDietHooks = () => {
      if (typeof window.renderCategoryList === 'function' && !window.renderCategoryList._fobsTvDiet390) {
        const _origCat = window.renderCategoryList;
        window.renderCategoryList = function (containerId, items, isRanked, isSeries) {
          const capped = Array.isArray(items) && items.length > 16 ? items.slice(0, 16) : items;
          return _origCat.call(this, containerId, capped, isRanked, isSeries);
        };
        window.renderCategoryList._fobsTvDiet390 = true;
      }
      if (typeof window.renderHomeFeeds === 'function' && !window.renderHomeFeeds._fobsTvDiet390) {
        const _origHome = window.renderHomeFeeds;
        window.renderHomeFeeds = function () {
          const res = _origHome.apply(this, arguments);
          try {
            const rows = document.querySelectorAll('#homeView .horizontal-scroll');
            for (let i = 0; i < rows.length; i++) {
              const row = rows[i];
              const maxCards = row.id === 'trendingList' ? 20 : 16;
              while (row.children.length > maxCards) {
                row.removeChild(row.lastElementChild);
              }
            }
          } catch (_) {}
          return res;
        };
        window.renderHomeFeeds._fobsTvDiet390 = true;
      }
    };
    installTvDomDietHooks();
    setTimeout(installTvDomDietHooks, 150);
    setTimeout(installTvDomDietHooks, 800);

    // 1. Inject strict Smart TV widescreen CSS independent of @media (min-width: 768px)
    if (!document.getElementById('fobsTvPermanentWidescreenStyle')) {
      const st = document.createElement('style');
      st.id = 'fobsTvPermanentWidescreenStyle';
      st.textContent = `
        html.fobs-tv-mode, html.fobs-tv-mode body { overflow-x: hidden !important; max-width: 100% !important; }
        html.fobs-tv-mode .app-container { max-width: 100% !important; width: 100% !important; box-sizing: border-box !important; overflow-x: hidden !important; }
        html.fobs-tv-mode .bottom-tab-bar { display: none !important; visibility: hidden !important; pointer-events: none !important; }
        html.fobs-tv-mode .header-top-row { display: grid !important; grid-template-columns: 1fr auto 1fr !important; align-items: center !important; width: 100% !important; max-width: 1800px !important; margin: 0 auto !important; gap: 14px !important; }
        html.fobs-tv-mode .brand-logo { justify-self: start !important; display: flex !important; align-items: center !important; }
        html.fobs-tv-mode .desktop-nav-menu { justify-self: center !important; display: flex !important; align-items: center !important; gap: 6px !important; margin: 0 !important; background: rgba(18, 20, 30, 0.78) !important; border: 1px solid rgba(255, 255, 255, 0.14) !important; border-radius: 40px !important; padding: 5px 8px !important; }
        html.fobs-tv-mode .header-right-actions { justify-self: end !important; display: flex !important; align-items: center !important; gap: 12px !important; }
        html.fobs-tv-mode .nav-me-btn { display: inline-flex !important; align-items: center !important; gap: 8px !important; background: rgba(255, 255, 255, 0.07) !important; border: 1px solid rgba(255, 255, 255, 0.15) !important; border-radius: 20px !important; padding: 6px 14px 6px 8px !important; color: #e2e8f0 !important; font-size: 13.5px !important; font-weight: 700 !important; }
        html.fobs-tv-mode .nav-me-btn .nav-me-avatar { width: 26px !important; height: 26px !important; border-radius: 50% !important; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%) !important; color: #000 !important; display: flex !important; align-items: center !important; justify-content: center !important; font-size: 12px !important; }
        html.fobs-tv-mode .hero-spotlight-details { display: flex !important; flex-direction: column !important; align-items: flex-start !important; position: absolute !important; top: 50% !important; transform: translateY(-50%) !important; left: 34px !important; max-width: 580px !important; z-index: 10 !important; }
        html.fobs-tv-mode .hero-bottom-slider { display: none !important; }
        html.fobs-tv-mode .feed-container, html.fobs-tv-mode .main-content, html.fobs-tv-mode .main-content-wrap, html.fobs-tv-mode .tab-view { max-width: 100% !important; width: 100% !important; min-width: 0 !important; box-sizing: border-box !important; }
        html.fobs-tv-mode #meView.me-tab-view, html.fobs-tv-mode #meView.mb-me-screen { width: 100% !important; max-width: 1280px !important; min-width: 0 !important; margin: 0 auto !important; padding: 20px 24px 60px 24px !important; box-sizing: border-box !important; overflow-x: hidden !important; }
        html.fobs-tv-mode .mb-history-section { width: 100% !important; max-width: 100% !important; min-width: 0 !important; box-sizing: border-box !important; overflow: hidden !important; }
        html.fobs-tv-mode #mbHistorySlider, html.fobs-tv-mode .mb-history-slider { width: 100% !important; max-width: 100% !important; min-width: 0 !important; overflow-x: auto !important; box-sizing: border-box !important; }
        html.fobs-tv-mode .mb-h-card { width: 150px !important; flex: 0 0 150px !important; }
        html.fobs-tv-mode .mb-h-thumb-wrap { height: 86px !important; }
        html.fobs-tv-mode .mb-h-thumb, html.fobs-tv-mode .mb-h-thumb-img { width: 100% !important; height: 100% !important; object-fit: cover !important; display: block !important; }
      `;
      (document.head || document.documentElement).appendChild(st);
    }

    const enforceTvLandscapeAndMode = () => {
      try {
        document.documentElement.classList.add('fobs-tv-mode');
        if (document.body) document.body.classList.add('fobs-tv-mode');
        const bridge = window.AndroidApp || window.AndroidBridge;
        if (bridge && typeof bridge.setLandscape === 'function') {
          bridge.setLandscape();
        }
        if (typeof window.applyUniversalTvViewportFit === 'function') {
          window.applyUniversalTvViewportFit();
        }
      } catch (_) {}
    };

    // 2. Patch setVideoOrientationPortrait so already-installed TV APKs NEVER call bridge.exitFullscreen() (which rotated TV to portrait!)
    const lockTvFns = () => {
      window.setVideoOrientationPortrait = function () {
        enforceTvLandscapeAndMode();
        if (typeof window.restoreSystemBrightness === 'function') {
          try { window.restoreSystemBrightness(); } catch (_) {}
        }
      };
      if (typeof window.loginUserSuccess === 'function' && !window.loginUserSuccess._fobsTvLock368) {
        const origLogin = window.loginUserSuccess;
        window.loginUserSuccess = function () {
          const r = origLogin.apply(this, arguments);
          enforceTvLandscapeAndMode();
          setTimeout(enforceTvLandscapeAndMode, 150);
          setTimeout(enforceTvLandscapeAndMode, 600);
          return r;
        };
        window.loginUserSuccess._fobsTvLock368 = true;
      }
      if (typeof window.syncMeDynamicUI === 'function' && !window.syncMeDynamicUI._fobsTvLock368) {
        const origSyncMe = window.syncMeDynamicUI;
        window.syncMeDynamicUI = function () {
          const r = origSyncMe.apply(this, arguments);
          enforceTvLandscapeAndMode();
          return r;
        };
        window.syncMeDynamicUI._fobsTvLock368 = true;
      }
    };

    enforceTvLandscapeAndMode();
    lockTvFns();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { enforceTvLandscapeAndMode(); lockTvFns(); });
    setTimeout(() => { enforceTvLandscapeAndMode(); lockTvFns(); }, 400);
    setTimeout(() => { enforceTvLandscapeAndMode(); lockTvFns(); }, 1500);
  } catch (_) {}
})();

// Isolated PC Desktop & Widescreen UX Engine (OTA v3.6.7)
(function () {
  try {
    const ua = navigator.userAgent || '';
    const isPcDesktop = Boolean(
      window.FobsDesktop ||
      (window.process && window.process.type) ||
      /FOBS-TV-PC|Electron/i.test(ua) ||
      (/Windows NT|Macintosh/i.test(ua) && !/Android/i.test(ua))
    );
    if (!isPcDesktop || window._fobsPcDesktopUxVer === '3.6.7') return;
    window._fobsPcDesktopUxVer = '3.6.7';

    // 1. Request persistent storage so Windows/Chromium never evicts offline IndexedDB movies
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (_) {}

    // 2. Inject PC Desktop CSS (grab cursor on horizontal strips, auto-hide cursor in fullscreen, Save-to-PC button)
    if (!document.getElementById('fobsPcDesktopStyle')) {
      const st = document.createElement('style');
      st.id = 'fobsPcDesktopStyle';
      st.textContent = `
        .horizontal-scroll, .episodes-scroll-row, .category-pills {
          cursor: grab;
        }
        .horizontal-scroll.fobs-dragging, .episodes-scroll-row.fobs-dragging, .category-pills.fobs-dragging {
          cursor: grabbing !important;
          scroll-behavior: auto !important;
          user-select: none !important;
        }
        body.is-fullscreen.fobs-pc-cursor-idle #videoContainer,
        body.is-fullscreen.fobs-pc-cursor-idle .ls-player-ui,
        body.is-fullscreen.fobs-pc-cursor-idle #mainVideoPlayer {
          cursor: none !important;
        }
      `;
      (document.head || document.documentElement).appendChild(st);
    }

    // 3. Double-Click on Video Container -> Toggle Fullscreen cleanly on PC
    document.addEventListener('dblclick', (e) => {
      const vc = document.getElementById('videoContainer');
      if (!vc || !vc.contains(e.target)) return;
      if (e.target.closest('button, input, select, textarea, a, .ls-side-drawer, .ls-bottom-bar, .ls-top-header, .player-top-header')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.togglePlayerFullscreen === 'function') {
        window.togglePlayerFullscreen();
      }
    }, true);

    // 4. Mouse Wheel over Video Container -> Smooth Volume Control (+/- 5%) on PC
    document.addEventListener('wheel', (e) => {
      const vc = document.getElementById('videoContainer');
      const playerOv = document.getElementById('playerOverlay');
      if (!vc || !playerOv || !playerOv.classList.contains('open')) return;
      if (!vc.contains(e.target)) return;
      if (e.target.closest('.ls-side-drawer')) return;

      e.preventDefault();
      const video = document.getElementById('mainVideoPlayer');
      if (!video) return;
      const cur = (typeof window.getCurrentPlayerVolume === 'function') ? window.getCurrentPlayerVolume() : (video.muted ? 0 : (video.volume ?? 1));
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      const next = Math.max(0, Math.min(1, Math.round((cur + delta) * 100) / 100));
      if (video.muted && next > 0) video.muted = false;
      if (typeof window.applyPlayerVolume === 'function') {
        window.applyPlayerVolume(next);
      } else {
        video.volume = next;
      }
      if (typeof window.showGestureHud === 'function') {
        window.showGestureHud('volume', next);
      }
    }, { passive: false });

    // 5. Mouse Click-and-Drag Horizontal Scrolling for Movie Carousels, Episode Strips & Category Pills
    let dragEl = null, startX = 0, startScrollLeft = 0, didDragMove = false;
    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const row = e.target.closest('.horizontal-scroll, .episodes-scroll-row, .category-pills');
      if (!row || e.target.closest('input, textarea, select')) return;
      dragEl = row;
      startX = e.pageX;
      startScrollLeft = row.scrollLeft;
      didDragMove = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragEl) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 7) {
        didDragMove = true;
        dragEl.classList.add('fobs-dragging');
      }
      if (didDragMove) {
        dragEl.scrollLeft = startScrollLeft - dx;
      }
    }, { passive: true });
    window.addEventListener('mouseup', () => {
      if (dragEl) {
        dragEl.classList.remove('fobs-dragging');
        const wasDragged = didDragMove;
        dragEl = null;
        if (wasDragged) {
          setTimeout(() => { didDragMove = false; }, 60);
        }
      }
    });
    document.addEventListener('click', (e) => {
      if (didDragMove) {
        e.preventDefault();
        e.stopPropagation();
        didDragMove = false;
      }
    }, true);

    // 6. Fullscreen Auto-Hide Mouse Cursor & Wake Controls on Mouse Move
    let pcCursorTimer = null;
    const wakePcFullscreenControls = () => {
      document.body.classList.remove('fobs-pc-cursor-idle');
      clearTimeout(pcCursorTimer);
      if (!document.body.classList.contains('is-fullscreen')) return;
      const lsUi = document.querySelector('.ls-player-ui');
      if (lsUi && lsUi.classList.contains('controls-hidden')) {
        lsUi.classList.remove('controls-hidden');
        if (typeof window.resetLandscapeControlsTimer === 'function') {
          window.resetLandscapeControlsTimer();
        }
      }
      pcCursorTimer = setTimeout(() => {
        const vp = document.getElementById('mainVideoPlayer');
        if (document.body.classList.contains('is-fullscreen') && vp && !vp.paused) {
          document.body.classList.add('fobs-pc-cursor-idle');
        }
      }, 2800);
    };
    window.addEventListener('mousemove', wakePcFullscreenControls, { passive: true });

    // 7. Save Offline Downloaded Video directly to Windows PC as .mp4 file
    window.saveDownloadedMp4ToPc = async function (id, ev) {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      try {
        const list = (typeof window.getStoredDownloadsList === 'function') ? window.getStoredDownloadsList() : JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
        const stored = list.find(d => d && d.id === id);
        let rec = (typeof window.findOfflineMediaRecord === 'function') ? await window.findOfflineMediaRecord(id, stored) : null;
        let blob = rec ? (rec.videoBlob || rec.chunks || rec.blob) : null;
        if (!blob) {
          if (typeof window.showToast === 'function') window.showToast('ভিডিও ফাইলটি এখনও সম্পূর্ণ ডাউনলোড হয়নি');
          return;
        }
        if (!(blob instanceof Blob)) blob = new Blob([blob], { type: 'video/mp4' });
        const rawName = ((stored && stored.title) || (rec && rec.title) || 'FOBS_TV_Video')
          .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
          .replace(/\s+/g, ' ')
          .trim();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${rawName}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (_) {} }, 15000);
        if (typeof window.showToast === 'function') window.showToast(`💾 PC-তে সেভ হচ্ছে: ${rawName}.mp4`);
      } catch (err) {
        if (typeof window.showToast === 'function') window.showToast('ফাইল সেভ করতে সমস্যা হয়েছে');
      }
    };

    const hookPcDownloadsExportBtn = () => {
      if (typeof window.renderDownloadsList === 'function' && !window.renderDownloadsList._fobsPcSaveBtn) {
        const origRenderDl = window.renderDownloadsList;
        window.renderDownloadsList = function () {
          const r = origRenderDl.apply(this, arguments);
          try {
            const container = document.getElementById('downloadsListContainer');
            if (!container) return r;
            container.querySelectorAll('button[onclick^="playDownloadedMedia("]').forEach(playBtn => {
              const m = (playBtn.getAttribute('onclick') || '').match(/playDownloadedMedia\('([^']+)'\)/);
              if (!m || !m[1] || !playBtn.parentElement) return;
              if (playBtn.parentElement.querySelector('.fobs-pc-save-mp4-btn')) return;
              const saveBtn = document.createElement('button');
              saveBtn.type = 'button';
              saveBtn.className = 'fobs-pc-save-mp4-btn';
              saveBtn.setAttribute('onclick', `saveDownloadedMp4ToPc('${m[1]}', event)`);
              saveBtn.style.cssText = 'background:rgba(0,242,254,0.14); border:1px solid rgba(0,242,254,0.4); color:#00f2fe; font-size:13px; font-weight:700; padding:8px 14px; border-radius:8px; cursor:pointer; display:flex; align-items:center; gap:6px;';
              saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i><span>Save MP4</span>';
              playBtn.parentElement.insertBefore(saveBtn, playBtn.nextSibling);
            });
          } catch (_) {}
          return r;
        };
        window.renderDownloadsList._fobsPcSaveBtn = true;
      }
    };
    hookPcDownloadsExportBtn();
    setTimeout(hookPcDownloadsExportBtn, 1800);

    // 8. Sync Electron Keep-Awake during active downloads
    if (window.FobsDesktop && typeof window.FobsDesktop.setKeepAwake === 'function') {
      setInterval(() => {
        try {
          const vp = document.getElementById('mainVideoPlayer');
          const videoPlaying = Boolean(vp && !vp.paused && !vp.ended);
          const dlActive = window.activeDownloadTasks && Object.values(window.activeDownloadTasks).some(t => t && t.isDownloading);
          window.FobsDesktop.setKeepAwake(Boolean(videoPlaying || dlActive));
        } catch (_) {}
      }, 8000);
    }
  } catch (_) {}
})();

(function () {
  window.FOBS_LIVE_PATCH_VERSION = '3.9.33';
  try {
    if (!document.getElementById('fobsHideDonationStyle')) {
      const ds = document.createElement('style');
      ds.id = 'fobsHideDonationStyle';
      ds.textContent = '#btnDonateSupport, #fobsDonationModal { display: none !important; }';
      (document.head || document.documentElement).appendChild(ds);
    }
    const existingDn = document.getElementById('btnDonateSupport');
    if (existingDn) existingDn.remove();
    const existingDm = document.getElementById('fobsDonationModal');
    if (existingDm) existingDm.remove();
    window.openDonationModal = function () {};
  } catch (_) {}
  try {
    if (localStorage.getItem('fobs_cst_map') || localStorage.getItem('fobs_cst_cache_bust')) {
      localStorage.removeItem('fobs_cst_map');
      localStorage.removeItem('fobs_cst_cache_bust');
      Object.keys(localStorage).forEach(k => {
        if (k && (k.startsWith('fobs_tv_content_cache') || k === 'fobs_content_cache' || k === 'fobs_tv_last_sync_time')) {
          localStorage.removeItem(k);
        }
      });
    }
  } catch (_) {}
  let vc = 0, vn = '';
  try {
    if (window.FobsDesktop || /FOBS-TV-PC|Electron/i.test(navigator.userAgent || '')) {
      const uaVerM = String(navigator.userAgent || '').match(/FOBS-TV-PC-App\/([\d.]+)/i);
      vn = (window.FobsDesktop && window.FobsDesktop.version) ? String(window.FobsDesktop.version) : (uaVerM ? uaVerM[1] : '3.3.5');
      vc = vn.indexOf('3.3.5') === 0 ? 29 : (vn.indexOf('3.3.4') === 0 ? 27 : 29);
    } else if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
      vc = Number(window.AndroidBridge.getAppVersionCode()) || 0;
      vn = String(window.AndroidBridge.getAppVersionName() || '');
    } else if (window.AndroidApp && typeof window.AndroidApp.getAppVersionCode === 'function') {
      vc = Number(window.AndroidApp.getAppVersionCode()) || 0;
      vn = String(window.AndroidApp.getAppVersionName() || '');
    } else if (typeof CURRENT_APP_VERSION_CODE !== 'undefined') {
      vc = Number(CURRENT_APP_VERSION_CODE) || 0;
    }
  } catch (_) {}

  // 1. Surgical fix for 2nd-video spinning & stuck subtitle toast (safe across async parse timing)
  function installSecondVideoFixHooks() {
    const cleanupPlayerState = () => {
      if (window._fobsSecondVidWatchdog) {
        clearTimeout(window._fobsSecondVidWatchdog);
        window._fobsSecondVidWatchdog = null;
      }
      if (window.activeHlsPlayer) {
        try { window.activeHlsPlayer.stopLoad(); window.activeHlsPlayer.detachMedia(); window.activeHlsPlayer.destroy(); } catch (_) {}
        window.activeHlsPlayer = null;
      }
      if (window.activeDashPlayer) {
        try { window.activeDashPlayer.reset(); } catch (_) {}
        window.activeDashPlayer = null;
      }
      const vp = document.getElementById('mainVideoPlayer');
      if (vp) {
        try {
          vp._ignoreErrors = true;
          vp._isChangingTrack = false;
          vp.pause();
          vp.src = '';
          vp.removeAttribute('src');
          vp.load();
          window._fobsLastCloseAt = Date.now();
          setTimeout(() => { if (vp) vp._ignoreErrors = false; }, 150);
        } catch (_) {}
      }
      const loaderEl = document.getElementById('videoLoader');
      if (loaderEl) loaderEl.classList.remove('active');
      if (typeof window.hideConnectingLoader === 'function') window.hideConnectingLoader(true);
      const toast = document.getElementById('toastNotification') || document.querySelector('.toast-notification, .toast');
      if (toast && toast.textContent && toast.textContent.includes('Loading Bangla')) {
        toast.classList.remove('show', 'active');
        toast.style.opacity = '0';
      }
    };

    if (typeof window.closePlayer === 'function' && !window.closePlayer._fobsCleanReset) {
      const _origClose = window.closePlayer;
      window.closePlayer = function () {
        const r = _origClose.apply(this, arguments);
        cleanupPlayerState();
        return r;
      };
      window.closePlayer._fobsCleanReset = true;
    }

    if (typeof window.playStreamUrl === 'function' && !window.playStreamUrl._fobsFastSwitchV2) {
      const _origPlayStream = window.playStreamUrl;
      window.playStreamUrl = async function (url) {
        if (url && typeof url === 'string' && url.startsWith('/api/')) {
          let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
          if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
          if (apiBase) {
            url = apiBase + url;
            arguments[0] = url;
          }
        }
        if (url && (String(url).includes('.m3u8') || String(url).includes('/api/hdhub4u/')) && !window.Hls) {
          await new Promise((resolve) => {
            const sc = document.createElement('script');
            sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
            sc.onload = resolve;
            sc.onerror = resolve;
            setTimeout(resolve, 6000);
            document.head.appendChild(sc);
          });
        }
        if (window._fobsSecondVidWatchdog) {
          clearTimeout(window._fobsSecondVidWatchdog);
          window._fobsSecondVidWatchdog = null;
        }
        const playGen = (window._fobsPlayGen = (window._fobsPlayGen || 0) + 1);
        const vp = document.getElementById('mainVideoPlayer');
        if (vp) {
          vp._ignoreErrors = false;
          vp._isChangingTrack = false;
          vp._retryCount = 0;
        }
        if (window._fobsLastCloseAt && (Date.now() - window._fobsLastCloseAt) < 350) {
          await new Promise(r => setTimeout(r, 120));
          if (window._fobsPlayGen !== playGen) return;
        }
        if (url && !String(url).startsWith('bili://') && !String(url).includes('.m3u8')) {
          window._fobsSecondVidWatchdog = setTimeout(() => {
            if (window._fobsPlayGen !== playGen) return;
            const v = document.getElementById('mainVideoPlayer');
            const po = document.getElementById('playerOverlay');
            if (!v || !po || !po.classList.contains('open')) return;
            if (v.paused && v.readyState >= 2) {
              v.play().catch(() => {});
            }
          }, 2500);
        }
        return _origPlayStream.apply(this, arguments);
      };
      window.playStreamUrl._fobsFastSwitchV2 = true;
    }
  }
  installSecondVideoFixHooks();
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', installSecondVideoFixHooks);
  }
  let _svfTries = 0;
  const _svfTimer = setInterval(() => {
    _svfTries++;
    installSecondVideoFixHooks();
    if ((window.playStreamUrl && window.playStreamUrl._fobsFastSwitchV2) || _svfTries >= 30) {
      clearInterval(_svfTimer);
    }
  }, 250);

  if (!window._fobsSecondVideoFixApplied) {
    window._fobsSecondVideoFixApplied = true;

    // 1b. Fix In-App Download Options Modal blinking up/down & ensure Downloads view sits above player
    if (!document.getElementById('fobsDlModalNoBlinkStyle')) {
      const st = document.createElement('style');
      st.id = 'fobsDlModalNoBlinkStyle';
      st.textContent = `
        #downloadOptionsModal { z-index: 10000025 !important; }
        #downloadOptionsModal .download-modal-sheet { animation: none !important; transform: none !important; }
        #dlEpisodesScrollList { overflow-anchor: none !important; -webkit-overflow-scrolling: touch !important; }
        #downloadOptionsModal .dl-q-tab,
        #downloadOptionsModal .dl-ep-item,
        #downloadOptionsModal .btn-start-download,
        #downloadOptionsModal .dl-season-btn {
          touch-action: manipulation !important;
          -webkit-tap-highlight-color: transparent !important;
          transition: none !important;
        }
        #downloadsOverlay, #downloadsView { z-index: 10000025 !important; }
      `;
      document.head.appendChild(st);
    }

    // 1c. Search bar 1-tap clear (×) button & Android IME composition fix
    const searchInput = document.getElementById('searchInput');
    const searchWrapper = searchInput ? searchInput.closest('.search-bar-wrapper') : null;
    if (searchInput) {
      searchInput.setAttribute('autocomplete', 'off');
      searchInput.setAttribute('autocorrect', 'off');
      searchInput.setAttribute('autocapitalize', 'none');
      searchInput.setAttribute('spellcheck', 'false');
      searchInput.setAttribute('enterkeyhint', 'search');
    }
    if (searchInput && searchWrapper && !document.getElementById('fobsSearchClearBtn')) {
      if (!document.getElementById('fobsSearchClearStyle')) {
        const cst = document.createElement('style');
        cst.id = 'fobsSearchClearStyle';
        cst.textContent = `
          .search-bar-wrapper { position: relative !important; }
          #fobsSearchClearBtn {
            display: none;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            border-radius: 50%;
            border: none;
            background: rgba(255,255,255,0.16);
            color: #f3f4f6;
            font-size: 17px;
            font-weight: 700;
            line-height: 1;
            cursor: pointer;
            flex-shrink: 0;
            margin-right: 4px;
            padding: 0;
            -webkit-tap-highlight-color: transparent;
          }
          #fobsSearchClearBtn:active {
            background: rgba(255,255,255,0.3);
            transform: scale(0.92);
          }
        `;
        document.head.appendChild(cst);
      }
      const clearBtn = document.createElement('button');
      clearBtn.id = 'fobsSearchClearBtn';
      clearBtn.type = 'button';
      clearBtn.setAttribute('aria-label', 'Clear search');
      clearBtn.textContent = '×';
      const searchBtn = searchWrapper.querySelector('.search-btn');
      if (searchBtn) searchWrapper.insertBefore(clearBtn, searchBtn);
      else searchWrapper.appendChild(clearBtn);

      const syncClearVisibility = () => {
        clearBtn.style.display = (searchInput.value && searchInput.value.length > 0) ? 'inline-flex' : 'none';
      };
      syncClearVisibility();
      searchInput.addEventListener('input', syncClearVisibility);
      searchInput.addEventListener('focus', syncClearVisibility);

      let lastClearAt = 0;
      const doClear = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        const now = Date.now();
        if (now - lastClearAt < 180) return;
        lastClearAt = now;
        // Flush Android IME composing buffer before clearing value
        try { if (document.activeElement === searchInput) searchInput.blur(); } catch (_) {}
        searchInput.value = '';
        searchInput.defaultValue = '';
        syncClearVisibility();
        const recBox = document.getElementById('fobsSearchRecommendBox');
        if (recBox) recBox.style.display = 'none';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(() => {
          searchInput.value = '';
          syncClearVisibility();
          try { searchInput.focus(); } catch (_) {}
        }, 30);
      };
      clearBtn.addEventListener('touchstart', doClear, { passive: false });
      clearBtn.addEventListener('mousedown', doClear);
      clearBtn.addEventListener('click', doClear);
    }

    // 1d. Fix Download Modal "Select All -> Unselect" auto-reselecting when fetchExactEpisodesSizes re-renders
    if (typeof window.toggleSelectAllEpisodes === 'function' && !window.toggleSelectAllEpisodes._fobsPreserve) {
      const _origToggleAll = window.toggleSelectAllEpisodes;
      window.toggleSelectAllEpisodes = function (checked) {
        if (window.appState && window.appState._batchDownload) {
          window.appState._batchDownload._userTouched = true;
        }
        return _origToggleAll.apply(this, arguments);
      };
      window.toggleSelectAllEpisodes._fobsPreserve = true;
    }

    if (typeof window.toggleBatchEpisode === 'function' && !window.toggleBatchEpisode._fobsPreserve) {
      const _origToggleEp = window.toggleBatchEpisode;
      window.toggleBatchEpisode = function () {
        if (window.appState && window.appState._batchDownload) {
          window.appState._batchDownload._userTouched = true;
        }
        return _origToggleEp.apply(this, arguments);
      };
      window.toggleBatchEpisode._fobsPreserve = true;
    }

    if (typeof window.renderBatchEpisodesList === 'function' && !window.renderBatchEpisodesList._fobsPreserve) {
      const _origRenderBatch = window.renderBatchEpisodesList;
      window.renderBatchEpisodesList = function (seasonNum) {
        const prev = window.appState && window.appState._batchDownload;
        const curMediaId = window.appState && window.appState.currentMedia ? window.appState.currentMedia.id : null;
        const shouldRestore = Boolean(
          prev && prev._userTouched && prev.media && prev.media.id === curMediaId &&
          prev.season === seasonNum && prev.selected
        );
        const savedSelected = shouldRestore ? new Set(prev.selected) : null;

        const r = _origRenderBatch.apply(this, arguments);

        if (shouldRestore && savedSelected && window.appState && window.appState._batchDownload) {
          const cur = window.appState._batchDownload;
          cur._userTouched = true;
          cur.selected = new Set([...savedSelected].filter(i => i >= 0 && i < (cur.episodes?.length || 0)));
          (cur.episodes || []).forEach((_, idx) => {
            const isSel = cur.selected.has(idx);
            const itemEl = document.getElementById(`dl_ep_item_${idx}`);
            const chkEl = document.getElementById(`dl_ep_chk_${idx}`);
            if (itemEl) itemEl.classList.toggle('selected', isSel);
            if (chkEl) chkEl.checked = isSel;
          });
          const selectAllChk = document.getElementById('dlSelectAllCheckbox');
          if (selectAllChk) {
            selectAllChk.checked = (cur.selected.size === (cur.episodes?.length || 0) && (cur.episodes?.length || 0) > 0);
          }
          if (typeof window.updateBatchSelectedSummary === 'function') {
            window.updateBatchSelectedSummary();
          }
        }
        return r;
      };
      window.renderBatchEpisodesList._fobsPreserve = true;
    }

    // 1e. Disabled duplicate json=1&prewarm=1 fetch on playMedia (it competed with <video> on mobile connections)
    if (typeof window.playMedia === 'function' && !window.playMedia._fobsPrewarmed) {
      window.playMedia._fobsPrewarmed = true;
    }

    // 1f. Fix 30-item fobs_downloads truncation (e.g. 16 newly queued episodes vanishing at 30 limit)
    if (!window._fobsDlCapBypassBound) {
      window._fobsDlCapBypassBound = true;
      ['deleteDownloadItem', 'deleteDownload', 'removeDownloadItem', 'clearDownloadsHistory'].forEach(fnName => {
        if (typeof window[fnName] === 'function' && !window[fnName]._fobsDelFlag) {
          const origDel = window[fnName];
          window[fnName] = function () {
            window._fobsUserDeletingDl = true;
            try { return origDel.apply(this, arguments); }
            finally { setTimeout(() => { window._fobsUserDeletingDl = false; }, 200); }
          };
          window[fnName]._fobsDelFlag = true;
        }
      });

      const _origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (this === window.localStorage && k === 'fobs_downloads' && !window._fobsUserDeletingDl) {
          try {
            const prevRaw = _origGetItemFallback();
            const prevArr = JSON.parse(prevRaw || '[]');
            const nextArr = JSON.parse(v || '[]');
            if (Array.isArray(prevArr) && Array.isArray(nextArr) && prevArr.length > 30 && nextArr.length === 30) {
              const seen = new Set(nextArr.map(x => x && x.id));
              const merged = [...nextArr];
              for (const item of prevArr) {
                if (item && item.id && !seen.has(item.id)) {
                  merged.push(item);
                  seen.add(item.id);
                }
              }
              v = JSON.stringify(merged.slice(0, 300));
            }
          } catch (_) {}
        }
        return _origSetItem.call(this, k, v);
      };
      function _origGetItemFallback() {
        try { return Storage.prototype.getItem.call(window.localStorage, 'fobs_downloads'); } catch (_) { return '[]'; }
      }
    }

    // 1g. Fix fresh-install first-play auto-pause (stuck on play icon + "Connecting to stream server...")
    const vpAuto = document.getElementById('mainVideoPlayer');
    if (vpAuto && !vpAuto._fobsAutoResumeBound) {
      vpAuto._fobsAutoResumeBound = true;
      vpAuto._fobsUserPaused = false;

      const markUserPause = () => {
        if (!vpAuto.paused) vpAuto._fobsUserPaused = true;
        else vpAuto._fobsUserPaused = false;
      };
      ['playPauseBtn', 'centerPlayBtn', 'lsPlayPauseBtn'].forEach(btnId => {
        const b = document.getElementById(btnId);
        if (b && !b._fobsPauseTrack) {
          b._fobsPauseTrack = true;
          b.addEventListener('click', markUserPause, true);
        }
      });

      const tryAutoResumeIfStuck = () => {
        const po = document.getElementById('playerOverlay');
        if (!po || !po.classList.contains('open')) return;
        if (!vpAuto.src && !vpAuto.currentSrc) return;
        if (vpAuto._fobsUserPaused || vpAuto._isClosing) return;
        if (vpAuto.paused && vpAuto.currentTime < 0.5) {
          const p = vpAuto.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              vpAuto.muted = true;
              vpAuto.play().then(() => {
                setTimeout(() => { try { vpAuto.muted = false; } catch (_) {} }, 400);
              }).catch(() => {});
            });
          }
        }
      };

      vpAuto.addEventListener('loadedmetadata', tryAutoResumeIfStuck);
      vpAuto.addEventListener('loadeddata', tryAutoResumeIfStuck);
      vpAuto.addEventListener('canplay', tryAutoResumeIfStuck);
      vpAuto.addEventListener('playing', () => {
        vpAuto._fobsUserPaused = false;
        const loader = document.getElementById('videoLoader');
        if (loader) loader.classList.remove('active');
      });

      if (typeof window.playMedia === 'function' && !window.playMedia._fobsResetUserPause) {
        const _pm = window.playMedia;
        window.playMedia = function () {
          vpAuto._fobsUserPaused = false;
          setTimeout(tryAutoResumeIfStuck, 1200);
          setTimeout(tryAutoResumeIfStuck, 2800);
          return _pm.apply(this, arguments);
        };
        window.playMedia._fobsResetUserPause = true;
      }
    }
  }

  // 1e. Auto-Sync + MX-Style Manual Sync (Draggable + 2-Finger Pinch Zoom) + bKash Donation (OTA)
  if (!window._fobsSyncAndDonationPatch) {
    window._fobsSyncAndDonationPatch = true;

    const getOverlayHost = () => document.fullscreenElement || document.getElementById('playerModal') || document.body;

    const getUserMeta = () => {
      try {
        const u = (window.authState && window.authState.user) || JSON.parse(localStorage.getItem('fobs_user') || 'null') || {};
        return { userName: u.name || u.displayName || 'Guest Viewer', userEmail: u.email || '', deviceId: localStorage.getItem('fobs_device_id') || '' };
      } catch (_) {
        return { userName: 'Guest Viewer', userEmail: '', deviceId: '' };
      }
    };

    const getApiBase = () => (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';

    const logSyncActivity = (syncType, offsetSeconds) => {
      try {
        const st = window.appState || {};
        const media = st.currentMedia || {};
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
        fetch(`${getApiBase()}/api/activity/sync-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncType,
            ...getUserMeta(),
            mediaId: media.id || '',
            title: media.title || '',
            season: isSeries ? (st.currentSeason || 1) : 0,
            episode: isSeries ? (st.currentEpisodeNumber || 1) : 0,
            offsetSeconds: Number(offsetSeconds || 0)
          })
        }).catch(() => {});
      } catch (_) {}
    };

    window.sendDonationActivityLog = (action = 'click_donation') => {
      try {
        const media = (window.appState && window.appState.currentMedia) || {};
        fetch(`${getApiBase()}/api/activity/donation-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...getUserMeta(), mediaTitle: media.title || '' })
        }).catch(() => {});
      } catch (_) {}
    };

    const showSyncBanner = (msg, ms = 4000) => {
      const host = getOverlayHost();
      let b = document.getElementById('fobsAutoSyncBanner');
      if (!b) {
        b = document.createElement('div');
        b.id = 'fobsAutoSyncBanner';
        b.style.cssText = 'position:fixed; top:18px; left:50%; transform:translateX(-50%); z-index:2147483647 !important; background:rgba(15,23,42,0.95); color:#fff; border:1px solid rgba(0,242,254,0.55); border-radius:999px; padding:9px 18px; font-size:12.5px; font-weight:600; box-shadow:0 8px 28px rgba(0,0,0,0.6); max-width:90vw; text-align:center; pointer-events:none;';
      }
      if (b.parentNode !== host) host.appendChild(b);
      b.textContent = msg;
      b.style.display = 'block';
      clearTimeout(b._hideT);
      if (ms > 0) b._hideT = setTimeout(() => { b.style.display = 'none'; }, ms);
    };

    const attachGestures = (modal) => {
      if (!modal || modal._gestureAttached) return;
      modal._gestureAttached = true;
      let tx = 0, ty = 0, scale = 1;
      let dragging = false, startX = 0, startY = 0, baseTx = 0, baseTy = 0;
      let pinching = false, startDist = 0, baseScale = 1;

      const apply = () => {
        modal.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(${scale})`;
      };

      modal.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          pinching = true;
          dragging = false;
          startDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 1;
          baseScale = scale;
        } else if (e.touches.length === 1 && !e.target.closest('button')) {
          dragging = true;
          pinching = false;
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          baseTx = tx;
          baseTy = ty;
        }
      }, { passive: true });

      modal.addEventListener('touchmove', (e) => {
        if (pinching && e.touches.length === 2) {
          e.preventDefault();
          const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || startDist;
          scale = Math.max(0.65, Math.min(1.65, baseScale * (dist / startDist)));
          apply();
        } else if (dragging && e.touches.length === 1) {
          e.preventDefault();
          tx = baseTx + (e.touches[0].clientX - startX);
          ty = baseTy + (e.touches[0].clientY - startY);
          apply();
        }
      }, { passive: false });

      modal.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) pinching = false;
        if (e.touches.length === 0) dragging = false;
      }, { passive: true });
    };

    window.autoSyncSubtitlesToVideo = async function () {
      const st = window.appState || {};
      const subSt = window.subtitleState || {};
      const media = st.currentMedia;
      if (!media || media.type === 'liveTv') return;
      if (!subSt.cues || subSt.cues.length < 3) {
        showSyncBanner('প্রথমে একটি বাংলা বা ইংরেজি সাবটাইটেল সিলেক্ট করুন।', 3500);
        return;
      }
      const btn = document.getElementById('btnSubAutoSync');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;"></i><span style="color:#00f2fe;">Syncing...</span>';
      }
      showSyncBanner('⏳ ব্যাকগ্রাউন্ডে সাবটাইটেল Auto-Sync চলছে (১-২ মিনিট সময় লাগতে পারে)...', 0);
      try {
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
        const se = isSeries ? (st.currentSeason || 1) : 0;
        const ep = isSeries ? (st.currentEpisodeNumber || 1) : 0;
        const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[sm]-/, '');
        const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
        const activeTrack = (subSt.availableTracks || []).find(t => t.id === subSt.currentTrackId);
        const langCode = activeTrack?.langCode || 'bn';
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 180000);
        const res = await fetch(`${apiBase}/api/subtitles/semantic-auto-sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            mediaId: media.id,
            subjectId,
            detailPath: media.detailPath || '',
            title: media.title || '',
            season: se,
            episode: ep,
            langCode,
            bsubCues: subSt.cues.slice(0, 450).map(c => ({ startTime: c.startTime ?? c.start ?? 0, endTime: c.endTime ?? c.end ?? 0, text: c.text || '' }))
          })
        });
        clearTimeout(t);
        const data = await res.json();
        if (data && data.success && typeof data.offset === 'number') {
          subSt.syncOffset = data.offset;
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && typeof window.renderActiveSubtitleCue === 'function') {
            window.renderActiveSubtitleCue((vp.currentTime || 0) + (st.streamSeekOffset || 0));
          }
          logSyncActivity('auto', data.offset);
          showSyncBanner(`✅ সাবটাইটেল সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে (${data.offset >= 0 ? '+' : ''}${data.offset.toFixed(1)}s)`, 4500);
        } else {
          showSyncBanner('⚠️ অটো-সিঙ্ক ম্যাচ পাওয়া যায়নি, Manual Sync ব্যবহার করুন।', 4000);
        }
      } catch (_) {
        showSyncBanner('⚠️ Auto-Sync টাইমআউট হয়েছে, Manual Sync ব্যবহার করুন।', 4000);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fa-solid fa-bolt" style="color: #00f2fe;"></i><span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>';
        }
      }
    };

    let _manLogT = null;
    window.adjustManualSubSync = function (delta, reset = false) {
      const subSt = window.subtitleState || {};
      const st = window.appState || {};
      subSt.syncOffset = reset ? 0 : Number(((subSt.syncOffset || 0) + delta).toFixed(2));
      const valEl = document.getElementById('mxSyncOffsetVal');
      const cur = Number(subSt.syncOffset || 0);
      if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && typeof window.renderActiveSubtitleCue === 'function') {
        window.renderActiveSubtitleCue((vp.currentTime || 0) + (st.streamSeekOffset || 0));
      }
      clearTimeout(_manLogT);
      _manLogT = setTimeout(() => logSyncActivity('manual', subSt.syncOffset || 0), 1200);
    };

    window.openManualSubSyncModal = function () {
      const host = getOverlayHost();
      let modal = document.getElementById('fobsManualSyncOverlay');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fobsManualSyncOverlay';
        modal.style.cssText = 'position:fixed; left:50%; bottom:84px; transform:translate3d(-50%,0,0) scale(1); transform-origin:center center; z-index:2147483647 !important; width:min(92vw,370px); background:rgba(15,23,42,0.95); backdrop-filter:blur(14px); border:1px solid rgba(56,189,248,0.5); border-radius:16px; padding:14px 16px; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,0.75); touch-action:none; user-select:none;';
        modal.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; cursor:grab;">
            <div style="font-weight:700; font-size:13.5px; color:#38bdf8;"><i class="fa-solid fa-sliders"></i> Subtitle Sync (Drag / Pinch)</div>
            <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="background:none; border:none; color:#94a3b8; font-size:20px; line-height:1; cursor:pointer; padding:2px 6px;">&times;</button>
          </div>
          <div style="text-align:center; font-size:12px; color:#cbd5e1; margin-bottom:10px;">
            Offset: <strong id="mxSyncOffsetVal" style="color:#00f2fe; font-size:15px;">0.0s</strong>
          </div>
          <div style="display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:10px;">
            <button onclick="adjustManualSubSync(-5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-5s</button>
            <button onclick="adjustManualSubSync(-0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.5s</button>
            <button onclick="adjustManualSubSync(-0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.1s</button>
            <button onclick="adjustManualSubSync(0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.1s</button>
            <button onclick="adjustManualSubSync(0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.5s</button>
            <button onclick="adjustManualSubSync(5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+5s</button>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <button onclick="adjustManualSubSync(0, true)" style="flex:1; padding:8px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:rgba(239,68,68,0.16); color:#fca5a5; font-weight:600; font-size:12px;">Reset (0.0s)</button>
            <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="flex:1; padding:8px; border-radius:8px; border:none; background:#0284c7; color:#fff; font-weight:700; font-size:12px;">Done</button>
          </div>
        `;
      }
      if (modal.parentNode !== host) host.appendChild(modal);
      attachGestures(modal);
      modal.style.display = 'block';
      const valEl = document.getElementById('mxSyncOffsetVal');
      const cur = Number((window.subtitleState && window.subtitleState.syncOffset) || 0);
      if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
    };

    window.openDonationModal = function () {
      const host = getOverlayHost();
      let modal = document.getElementById('fobsDonationModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fobsDonationModal';
        modal.style.cssText = 'position:fixed; inset:0; z-index:2147483647 !important; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:16px;';
        modal.innerHTML = `
          <div style="width:min(92vw,390px); background:#0f172a; border:1px solid rgba(226,19,110,0.45); border-radius:18px; padding:20px; color:#fff; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.7);">
            <div style="width:52px; height:52px; margin:0 auto 12px; border-radius:50%; background:rgba(226,19,110,0.18); display:flex; align-items:center; justify-content:center; font-size:24px; color:#e2136e;">
              <i class="fa-solid fa-heart"></i>
            </div>
            <h3 style="margin:0 0 8px; font-size:18px; color:#fff;">Support FOBS TV ❤️</h3>
            <p style="margin:0 0 14px; font-size:13px; line-height:1.6; color:#cbd5e1;">
              প্রিয় দর্শক, FOBS TV সম্পূর্ণ ফ্রি ও বিজ্ঞাপনমুক্ত রাখতে আমাদের মাসিক সার্ভার ও হাই-স্পিড স্ট্রিমিং খরচ বহন করতে হয়। অ্যাপটি ভালোবাসলে ও আমাদের পাশে থাকতে চাইলে নিচের বিকাশ নাম্বারে সামান্য ডোনেশন করে সহায়তা করতে পারেন। আপনার ছোট্ট সহযোগিতাই আমাদের এগিয়ে যাওয়ার অনুপ্রেরণা!
            </p>
            <div style="background:rgba(226,19,110,0.12); border:1px solid rgba(226,19,110,0.35); border-radius:12px; padding:12px; margin-bottom:14px;">
              <div style="font-size:12px; color:#f9a8d4; font-weight:600;">bKash (Send Money)</div>
              <div style="font-size:22px; font-weight:800; letter-spacing:1px; color:#fff; margin:4px 0;">01742336906</div>
              <button onclick="navigator.clipboard?.writeText('01742336906'); sendDonationActivityLog('copy_bkash'); if(typeof showToast==='function') showToast('📋 bKash নাম্বার কপি হয়েছে: 01742336906');" style="margin-top:6px; padding:7px 14px; border-radius:8px; border:none; background:#e2136e; color:#fff; font-weight:700; font-size:12.5px; cursor:pointer;">
                <i class="fa-regular fa-copy"></i> Copy Number
              </button>
            </div>
            <button onclick="document.getElementById('fobsDonationModal').style.display='none'" style="width:100%; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:#cbd5e1; font-weight:600; cursor:pointer;">Close</button>
          </div>
        `;
      }
      if (modal.parentNode !== host) host.appendChild(modal);
      modal.style.display = 'flex';
      window.sendDonationActivityLog('click_donation');
    };

    const injectActionStripBtns = () => {
      const reportBtn = document.getElementById('btnReportIssue');
      if (!reportBtn || !reportBtn.parentNode) return;
      if (!document.getElementById('btnSubManualSync')) {
        const ms = document.createElement('button');
        ms.className = 'action-strip-btn';
        ms.id = 'btnSubManualSync';
        ms.setAttribute('onclick', 'openManualSubSyncModal()');
        ms.innerHTML = '<i class="fa-solid fa-sliders" style="color: #38bdf8;"></i><span>Manual Sync</span>';
        reportBtn.parentNode.insertBefore(ms, reportBtn.nextSibling);
      }
      const dnEl = document.getElementById('btnDonateSupport');
      if (dnEl) dnEl.remove();
    };
    injectActionStripBtns();
    setTimeout(injectActionStripBtns, 1000);
  }

  // 1f. Latest-Added First Sorting across Homepage (Movies, Series, Turkish, Anime, Ongoing) & All Pages
  if (!window._fobsLatestSortPatch) {
    window._fobsLatestSortPatch = true;
    window.sortByReleaseDateDesc = function (list) {
      if (!Array.isArray(list)) return [];
      return [...list].sort((a, b) => {
        const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt || a.autoImportedAt;
        const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt || b.autoImportedAt;
        const msA = tA ? new Date(tA).getTime() : 0;
        const msB = tB ? new Date(tB).getTime() : 0;
        if (msA && msB && msA !== msB) return msB - msA;
        if (msA && !msB) return -1;
        if (!msA && msB) return 1;
        const yA = parseInt(a.year || 0, 10);
        const yB = parseInt(b.year || 0, 10);
        if (yA > 1900 && yB > 1900 && yA !== yB) return yB - yA;
        return (b.id || '').localeCompare(a.id || '');
      });
    };
  }

  // 1g. Fix Subtitle Multi-Track Infinite Ping-Pong Loop + Live TV 4-Button Row CSS
  if (!window._fobsSubLoopAndLiveLayoutPatch) {
    window._fobsSubLoopAndLiveLayoutPatch = true;

    const styleEl = document.createElement('style');
    styleEl.id = 'fobsLiveTv4BtnStyle';
    styleEl.textContent = `
      body.is-livetv #btnSubManualSync { display: none !important; }
      body.is-livetv .action-buttons-strip {
        display: grid !important;
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        gap: 8px !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      body.is-livetv .action-buttons-strip .action-strip-btn {
        flex: initial !important;
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
        padding: 8px 2px !important;
      }
    `;
    document.head.appendChild(styleEl);

    const origSetup = window.setupSubtitlesForMedia;
    if (typeof origSetup === 'function') {
      window.setupSubtitlesForMedia = function () {
        if (window.subtitleState) {
          window.subtitleState._otaTriedTrackIds = new Set();
        }
        return origSetup.apply(this, arguments);
      };
    }
    const origSelectSub = null; // Disabled legacy duplicate wrapper (v3.3.5 built-in app.js handles subtitle switching cleanly)
    if (false && typeof origSelectSub === 'function') {
      window.selectSubtitleTrack = function (trackId) {
        const subSt = window.subtitleState;
        if (subSt) {
          if (!subSt._otaTriedTrackIds) subSt._otaTriedTrackIds = new Set();
          if (trackId && subSt._otaTriedTrackIds.has(trackId) && subSt._otaIsFallbackCall) {
            return;
          }
          if (trackId) subSt._otaTriedTrackIds.add(trackId);
          subSt._otaIsFallbackCall = true;
          setTimeout(() => { if (subSt) subSt._otaIsFallbackCall = false; }, 120);
        }
        return origSelectSub.apply(this, arguments);
      };
    }
  }

  // 1h. Native Multi-Episode Download Auto-Retry & MovieBox CDN Proxy (OTA - No APK Rebuild Needed)
  if (!window._fobsDownloadQueueResiliencePatch) {
    window._fobsDownloadQueueResiliencePatch = true;

    const toProxiedMbDownloadUrl = (rawUrl, options = {}, title = '') => {
      let u = String(rawUrl || '').trim();
      if (!u) return rawUrl;
      let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
      if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
      u = u.replace(/https?:\/\/fobstv\.duckdns\.org/gi, 'https://fobstv.mediascopeit.tech');
      if (!/hakunaymatata|bcdnxw|haildrop|fogtwist|sunburst|stormshade/i.test(u)) return u;
      const qNum = options.resolution || parseInt(options.quality || '480', 10) || 480;
      const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
      if (options.subjectId) {
        const se = options.isSeries ? (options.season || 1) : 0;
        const ep = options.isSeries ? (options.episode || 1) : 0;
        return `${apiBase}/api/download?id=${encodeURIComponent(options.subjectId)}&path=${encodeURIComponent(options.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      }
      return `${apiBase}/api/download?url=${encodeURIComponent(u)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
    };

    const origDownloadMedia = window.downloadMedia;
    if (typeof origDownloadMedia === 'function') {
      window.downloadMedia = function (url, title, options = {}, resumeExistingId = null) {
        const safeUrl = toProxiedMbDownloadUrl(url, options, title);
        return origDownloadMedia.call(this, safeUrl, title, options, resumeExistingId);
      };
    }

    const origRetry = window.retryDownload;
    if (typeof origRetry === 'function') {
      window.retryDownload = function (id, e) {
        try {
          const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = list.find(d => d && d.id === id);
          if (item && item.options && item.options.subjectId) {
            const o = item.options;
            const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
            const qNum = o.resolution || parseInt(item.quality || o.quality || '480', 10) || 480;
            const se = o.isSeries ? (o.season || 1) : 0;
            const ep = o.isSeries ? (o.episode || 1) : 0;
            item.url = `${apiBase}/api/download?id=${encodeURIComponent(o.subjectId)}&path=${encodeURIComponent(o.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}&_r=${Date.now()}`;
            localStorage.setItem('fobs_downloads', JSON.stringify(list));
          }
        } catch (_) {}
        return origRetry.apply(this, arguments);
      };
    }

    window.onNativeDownloadError = function (id, err) {
      let autoRetryId = null;
      try {
        if (window.activeDownloadTasks && window.activeDownloadTasks[id]) {
          delete window.activeDownloadTasks[id];
        }
        const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
        const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
        if (item && item.status !== 'paused') {
          const retries = Number(item._autoRetries || 0);
          if (retries < 2) {
            item._autoRetries = retries + 1;
            item.status = 'downloading';
            item.failed = false;
            item._lastActivity = Date.now();
            item.statusText = `Reconnecting (${item._autoRetries}/2)...`;
            autoRetryId = item.id;
          } else {
            item.status = 'failed';
            item.failed = true;
            item.statusText = 'Download Failed • Tap Retry';
          }
          localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
        }
      } catch (_) {}
      if (window.fobsDownloadQueue) window.fobsDownloadQueue.isProcessing = false;
      if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
      if (autoRetryId) {
        setTimeout(() => {
          if (typeof window.retryDownload === 'function') window.retryDownload(autoRetryId);
        }, 2500);
        return;
      }
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
        setTimeout(() => window.fobsDownloadQueue.processNext(), 800);
      }
    };
  }

  // 1h. Live Admin Announcement Popup (/api/announcements/popup) + Cross/Dismiss + Like/Dislike/Comments + Owner Reply
  // Versioned guard so hot-reloading a new OTA version re-runs immediately in the same session!
  if (window._fobsAnnPopupEngineVer !== '3.8.4') {
    window._fobsAnnPopupEngineVer = '3.8.4';
      let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
      if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
      if (!document.getElementById('fobs-ann-comment-style-v384')) {
        const st = document.createElement('style');
        st.id = 'fobs-ann-comment-style-v384';
        st.textContent = `
          #announcementPopupOverlay .announcement-comments-drawer { max-height: 340px !important; }
          #announcementPopupOverlay .announcement-comments-list { max-height: 230px !important; }
          #announcementPopupOverlay .announcement-comment-item {
            display: flex !important;
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 6px !important;
            width: 100% !important;
            box-sizing: border-box !important;
            padding: 10px 12px !important;
            border-radius: 12px !important;
            background: rgba(15, 23, 42, 0.72) !important;
            border: 1px solid rgba(148, 163, 184, 0.16) !important;
            margin-bottom: 8px !important;
          }
          #announcementPopupOverlay .fobs-cmt-react-btn {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 4px 9px; border-radius: 999px; cursor: pointer;
            font-size: 11px; font-weight: 600;
            background: rgba(255,255,255,0.05); color: #94a3b8;
            border: 1px solid rgba(255,255,255,0.1); transition: all 0.15s ease;
          }
          #announcementPopupOverlay .fobs-cmt-react-btn.active-like {
            background: rgba(0,242,254,0.16); color: #00f2fe; border-color: rgba(0,242,254,0.45);
          }
          #announcementPopupOverlay .fobs-cmt-react-btn.active-dislike {
            background: rgba(239,68,68,0.16); color: #f87171; border-color: rgba(239,68,68,0.45);
          }
          #announcementPopupOverlay .fobs-cmt-reply-btn {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 4px 10px; border-radius: 999px; cursor: pointer;
            font-size: 11px; font-weight: 700; margin-left: auto;
            background: rgba(56,189,248,0.14); color: #38bdf8;
            border: 1px solid rgba(56,189,248,0.35);
          }
        `;
        (document.head || document.documentElement).appendChild(st);
      }
      const getUid = () => {
        try {
          if (window.appState?.currentUser?.id) return String(window.appState.currentUser.id);
          const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
          if (u && (u.id || u.googleId || u.email)) return String(u.id || u.googleId || u.email);
          let g = localStorage.getItem('fobs_guest_uid');
          if (!g) { g = 'guest_' + Math.random().toString(36).slice(2, 10); localStorage.setItem('fobs_guest_uid', g); }
          return g;
        } catch (_) { return 'guest_viewer'; }
      };
      const getUName = () => {
        try {
          if (window.appState?.currentUser?.name) return String(window.appState.currentUser.name);
          const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
          return (u && (u.name || u.email)) ? String(u.name || u.email) : 'FOBS Viewer';
        } catch (_) { return 'FOBS Viewer'; }
      };
      const getUAvatar = () => {
        try {
          if (window.appState?.currentUser?.picture) return String(window.appState.currentUser.picture);
          const u = JSON.parse(localStorage.getItem('fobs_user') || 'null');
          if (u && u.picture) return String(u.picture);
        } catch (_) {}
        return `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(getUName())}`;
      };

      const escAnn = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      window.closeAnnouncementPopup = function () {
        if (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked) {
          const msg = window._fobsNoticeCommentLocked
            ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
            : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!';
          if (typeof window.showToast === 'function') window.showToast(msg);
          return;
        }
        const ov = document.getElementById('announcementPopupOverlay');
        if (ov) {
          ov.style.setProperty('display', 'none', 'important');
          ov.classList.remove('open');
        }
      };

      window.dismissAnnouncementPopup = function () {
        if (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked) {
          const msg = window._fobsNoticeCommentLocked
            ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
            : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!';
          if (typeof window.showToast === 'function') window.showToast(msg);
          return;
        }
        if (window._fobsCurrentAnnouncement && window._fobsCurrentAnnouncement.id) {
          try { localStorage.setItem('fobs_dismissed_popup_v2_' + window._fobsCurrentAnnouncement.id, '1'); } catch (_) {}
        }
        window.closeAnnouncementPopup();
      };

      const formatCmtDate = (dt) => {
        if (!dt) return 'Just now';
        try {
          const d = new Date(dt);
          return d.toLocaleDateString() + ' • ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) { return ''; }
      };

      const renderAnnComments = (list) => {
        const box = document.getElementById('announcementCommentsList');
        if (!box) return;
        if (!Array.isArray(list) || list.length === 0) {
          box.innerHTML = '<div style="font-size:12px;color:#94a3b8;text-align:center;padding:12px;">এখনো কোনো কমেন্ট নেই। প্রথম কমেন্ট করুন!</div>';
          return;
        }
        box.innerHTML = list.map(c => {
          const cid = escAnn(c.id || '');
          const name = escAnn(c.userName || c.name || 'FOBS Viewer');
          const avatar = escAnn(c.avatar || ('https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.userName || c.name || 'User')));
          const replies = Array.isArray(c.replies) ? c.replies : [];
          const hasAdminReply = replies.some(r => !r.role || r.role === 'admin');
          const isOwner = Boolean(c.isOwner);
          const canReply = isOwner && hasAdminReply;
          const likes = Number(c.likes) || 0;
          const dislikes = Number(c.dislikes) || 0;
          const myReact = c.myReaction || null;

          const repliesHtml = replies.length > 0 ? `
            <div style="margin-top:4px; padding-left:10px; border-left:2px solid rgba(0,242,254,0.35); display:flex; flex-direction:column; gap:6px;">
              ${replies.map(r => {
                const isUserRep = r.role === 'user';
                const badgeStyle = isUserRep
                  ? 'background:rgba(99,102,241,0.12); border:1px solid rgba(129,140,248,0.28);'
                  : 'background:rgba(0,242,254,0.09); border:1px solid rgba(0,242,254,0.25);';
                const authorColor = isUserRep ? '#a5b4fc' : '#00f2fe';
                const authorLabel = isUserRep
                  ? ('👤 ' + escAnn(r.author || c.name || 'You'))
                  : ('🛡️ ' + escAnn(r.author || 'FOBS TV Admin'));
                return `
                  <div style="padding:7px 10px; border-radius:9px; ${badgeStyle}">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:10.5px;">
                      <strong style="color:${authorColor};">${authorLabel}</strong>
                      <span style="color:#64748b; font-size:9.5px;">${formatCmtDate(r.createdAt)}</span>
                    </div>
                    <div style="color:#f1f5f9; font-size:12px; margin-top:3px; line-height:1.42; word-break:break-word;">${escAnn(r.text || '')}</div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : '';

          const ownerReplyBoxHtml = canReply ? `
            <div id="fobs-cmt-reply-wrap-${cid}" style="display:none; margin-top:6px; gap:6px; align-items:center;">
              <input type="text" id="fobs-cmt-reply-input-${cid}" placeholder="অ্যাডমিনের রিপ্লাইয়ের উত্তর লিখুন..." maxlength="300"
                style="flex:1; min-width:0; background:rgba(2,6,23,0.75); border:1px solid rgba(56,189,248,0.35); border-radius:18px; padding:6px 11px; color:#fff; font-size:12px; outline:none;"
                onkeydown="if(event.key==='Enter'){event.stopPropagation();window.submitAnnouncementUserReply('${cid}');}">
              <button type="button" id="fobs-cmt-reply-send-${cid}" onclick="event.stopPropagation();window.submitAnnouncementUserReply('${cid}')"
                style="padding:6px 12px; border-radius:16px; border:none; background:linear-gradient(135deg,#00f2fe,#4facfe); color:#020617; font-size:11.5px; font-weight:800; cursor:pointer; white-space:nowrap;">Send</button>
            </div>
          ` : '';

          return `
            <div class="announcement-comment-item" data-comment-id="${cid}">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%;">
                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                  <img src="${avatar}" alt="" style="width:28px; height:28px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1px solid rgba(56,189,248,0.35);">
                  <div style="display:flex; align-items:center; gap:5px; min-width:0; flex-wrap:wrap;">
                    <strong style="color:#38bdf8; font-size:12px; font-weight:700;">${name}</strong>
                    ${isOwner ? '<span style="font-size:9.5px; padding:1px 6px; border-radius:99px; background:rgba(0,242,254,0.14); color:#00f2fe; font-weight:700;">You</span>' : ''}
                  </div>
                </div>
                <span style="color:#64748b; font-size:10px; white-space:nowrap; flex-shrink:0;">${formatCmtDate(c.createdAt)}</span>
              </div>
              <div style="color:#e2e8f0; font-size:12.5px; line-height:1.45; word-break:break-word; width:100%; padding-left:2px;">${escAnn(c.text || c.comment || '')}</div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; width:100%;">
                <button type="button" class="fobs-cmt-react-btn ${myReact === 'like' ? 'active-like' : ''}" onclick="event.stopPropagation();window.reactToAnnouncementComment('${cid}','like')">
                  <i class="fa-regular fa-thumbs-up"></i> <span>${likes}</span>
                </button>
                <button type="button" class="fobs-cmt-react-btn ${myReact === 'dislike' ? 'active-dislike' : ''}" onclick="event.stopPropagation();window.reactToAnnouncementComment('${cid}','dislike')">
                  <i class="fa-regular fa-thumbs-down"></i> <span>${dislikes}</span>
                </button>
                ${canReply ? `
                  <button type="button" class="fobs-cmt-reply-btn" onclick="event.stopPropagation();window.toggleAnnouncementUserReplyBox('${cid}')">
                    <i class="fa-solid fa-reply"></i> Reply to Admin
                  </button>
                ` : ''}
              </div>
              ${repliesHtml}
              ${ownerReplyBoxHtml}
            </div>
          `;
        }).join('');
      };

      window.showAnnouncementPopup = function (popup) {
        const ov = document.getElementById('announcementPopupOverlay');
        if (!ov || !popup) return;
        window._fobsCurrentAnnouncement = popup;

        const titleEl = document.getElementById('announcementTitle');
        const msgEl = document.getElementById('announcementMessage');
        const tagEl = document.getElementById('announcementTag');
        const timeEl = document.getElementById('announcementTime');
        const bannerWrap = document.getElementById('announcementBannerWrap');
        const bannerImg = document.getElementById('announcementBannerImg');
        const actionWrap = document.getElementById('announcementActionWrap');
        const actionLink = document.getElementById('announcementActionLink');
        const actionText = document.getElementById('announcementActionText');

        if (titleEl) titleEl.textContent = popup.title || 'Notice';
        if (msgEl) msgEl.textContent = popup.message || '';
        if (tagEl) tagEl.textContent = String(popup.tag || 'NOTICE').toUpperCase();
        if (timeEl) timeEl.textContent = popup.createdAt ? new Date(popup.createdAt).toLocaleDateString() : 'Just now';

        // Render interactive Poll inside Popup Notice
        let pollWrap = document.getElementById('announcementPollContainer');
        if (!pollWrap && msgEl && msgEl.parentNode) {
          pollWrap = document.createElement('div');
          pollWrap.id = 'announcementPollContainer';
          msgEl.parentNode.insertBefore(pollWrap, msgEl.nextSibling);
        }
        const renderPopupPoll = (pollObj) => {
          if (!pollWrap) return;
          if (!pollObj || !pollObj.enabled || !Array.isArray(pollObj.options) || pollObj.options.length < 2) {
            pollWrap.style.display = 'none';
            pollWrap.innerHTML = '';
            return;
          }
          const escP = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const total = Number(pollObj.totalVotes) || pollObj.options.reduce((a, b) => a + (Number(b.votes) || 0), 0);
          const hasVoted = !!pollObj.myVote;
          pollWrap.style.cssText = 'display:block; margin:12px 0; padding:12px; border-radius:12px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.28);';
          pollWrap.innerHTML = `
            <div style="font-size:13px; font-weight:700; color:#e2e8f0; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <span><i class="fa-solid fa-square-poll-vertical" style="color:#00f2fe; margin-right:6px;"></i>${escP(pollObj.question || 'Cast Your Vote')}</span>
              <span style="font-size:11px; color:#94a3b8; font-weight:600; white-space:nowrap;">${total} ${total === 1 ? 'vote' : 'votes'}</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              ${pollObj.options.map(opt => {
                const isMine = pollObj.myVote === opt.id;
                const pct = Number(opt.percent) || (total > 0 ? Math.round(((Number(opt.votes) || 0) / total) * 100) : 0);
                return `
                  <button type="button" class="fobs-ann-poll-opt" data-opt-id="${escP(opt.id)}"
                    style="position:relative; width:100%; text-align:left; padding:10px 12px; border-radius:10px; overflow:hidden; cursor:pointer; background:rgba(255,255,255,0.05); border:1px solid ${isMine ? '#00f2fe' : 'rgba(255,255,255,0.12)'}; color:#f8fafc; font-size:13px; font-weight:${isMine ? '700' : '500'}; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <span style="position:absolute; left:0; top:0; bottom:0; width:${hasVoted ? pct : 0}%; background:${isMine ? 'rgba(0,242,254,0.22)' : 'rgba(148,163,184,0.15)'}; transition:width 0.35s ease; pointer-events:none;"></span>
                    <span style="position:relative; z-index:1; display:flex; align-items:center; gap:7px;">
                      <i class="fa-solid ${isMine ? 'fa-circle-check' : 'fa-circle'}" style="font-size:12px; color:${isMine ? '#00f2fe' : '#64748b'};"></i>
                      <span>${escP(opt.text)}</span>
                    </span>
                    <span style="position:relative; z-index:1; font-size:12px; font-weight:700; color:${isMine ? '#00f2fe' : '#cbd5e1'};">${hasVoted ? (pct + '%') : ''}</span>
                  </button>
                `;
              }).join('')}
            </div>
          `;
          pollWrap.querySelectorAll('.fobs-ann-poll-opt').forEach(btn => {
            btn.onclick = async (e) => {
              if (e) e.stopPropagation();
              const optId = btn.getAttribute('data-opt-id');
              if (!optId || !popup.id) return;
              try {
                const u = typeof window.getCurrentUser === 'function' ? window.getCurrentUser() : null;
                let uid = u ? (u.id || u.googleId || u.email) : localStorage.getItem('fobs_guest_uid');
                if (!uid) {
                  uid = 'guest_' + Math.random().toString(36).slice(2, 10);
                  try { localStorage.setItem('fobs_guest_uid', uid); } catch (_) {}
                }
                const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
                const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(popup.id)}/poll-vote`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ optionId: optId, userId: uid, userName: u ? (u.name || u.email || 'Viewer') : 'Viewer' })
                });
                const d = await r.json();
                if (d && d.success && d.poll) {
                  popup.poll = d.poll;
                  renderPopupPoll(d.poll);
                  if (typeof window.showToast === 'function') window.showToast('Vote recorded!');
                }
              } catch (_) {}
            };
          });
        };
        renderPopupPoll(popup.poll);

        if (bannerWrap && bannerImg) {
          if (popup.image) {
            bannerImg.src = popup.image;
            bannerWrap.style.display = 'block';
          } else {
            bannerWrap.style.display = 'none';
          }
        }
        if (actionWrap && actionLink) {
          if (popup.link) {
            actionLink.href = popup.link;
            if (actionText) actionText.textContent = popup.linkText || 'Open Link';
            actionWrap.style.display = 'block';
          } else {
            actionWrap.style.display = 'none';
          }
        }

        const likeCnt = document.getElementById('announceLikeCount');
        const dislikeCnt = document.getElementById('announceDislikeCount');
        const cmtCnt = document.getElementById('announceCommentsCount');
        if (likeCnt) likeCnt.textContent = String(popup.likes || 0);
        if (dislikeCnt) dislikeCnt.textContent = String(popup.dislikes || 0);
        if (cmtCnt) cmtCnt.textContent = String(popup.commentsCount || (popup.comments ? popup.comments.length : 0));
        renderAnnComments(popup.comments || []);

        const isPollPopup = !!(popup.poll && popup.poll.enabled && Array.isArray(popup.poll.options) && popup.poll.options.length >= 2);
        const likeBtn = document.getElementById('btnAnnounceLike');
        const dislikeBtn = document.getElementById('btnAnnounceDislike');
        const cmtBtn = document.getElementById('btnAnnounceCommentsToggle');
        const sendBtn = ov.querySelector('.announcement-comment-send');
        const dismissBtn = ov.querySelector('.announcement-dismiss-btn');

        // For Poll popups: hide Like/Dislike (Vote + Comments + Admin Reply only). For Normal Notices: show Like/Dislike.
        if (isPollPopup) {
          if (likeBtn) likeBtn.style.setProperty('display', 'none', 'important');
          if (dislikeBtn) dislikeBtn.style.setProperty('display', 'none', 'important');
        } else {
          if (likeBtn) {
            likeBtn.style.removeProperty('display');
            likeBtn.classList.toggle('active-like', popup.myReaction === 'like');
            likeBtn.onclick = (e) => { if (e) e.stopPropagation(); window.reactToCurrentAnnouncement('like'); };
          }
          if (dislikeBtn) {
            dislikeBtn.style.removeProperty('display');
            dislikeBtn.classList.toggle('active-dislike', popup.myReaction === 'dislike');
            dislikeBtn.onclick = (e) => { if (e) e.stopPropagation(); window.reactToCurrentAnnouncement('dislike'); };
          }
        }
        if (cmtBtn) {
          cmtBtn.onclick = (e) => { if (e) e.stopPropagation(); window.toggleAnnouncementComments(); };
        }
        if (sendBtn) {
          sendBtn.onclick = (e) => { if (e) e.stopPropagation(); window.submitAnnouncementComment(); };
        }
        if (dismissBtn) {
          dismissBtn.onclick = (e) => { if (e) e.stopPropagation(); window.dismissAnnouncementPopup(); };
        }

        const closeBtn = ov.querySelector('.announcement-close-btn');
        if (closeBtn) {
          closeBtn.style.setProperty('pointer-events', 'auto', 'important');
          closeBtn.style.setProperty('z-index', '30', 'important');
          closeBtn.style.setProperty('width', '38px', 'important');
          closeBtn.style.setProperty('height', '38px', 'important');
          closeBtn.onclick = (e) => { if (e) e.stopPropagation(); window.closeAnnouncementPopup(); };
        }

        const drReset = document.getElementById('announcementCommentsDrawer');
        if (drReset) drReset.style.display = 'none';
        if (cmtBtn) cmtBtn.classList.remove('active-comments');

        ov.style.setProperty('display', 'flex', 'important');
        ov.style.setProperty('z-index', '2147483645', 'important');
        ov.classList.add('open');
        if (typeof window._fobsApplyPopupLock === 'function') {
          window._fobsApplyPopupLock(popup);
        }
      };
      const _patchedShowAnn = window.showAnnouncementPopup;
      const rebindAnnPopup = () => {
        if (!window.showAnnouncementPopup || !window.showAnnouncementPopup._fobsAnn384) {
          window.showAnnouncementPopup = _patchedShowAnn;
          window.showAnnouncementPopup._fobsAnn356 = true;
          window.showAnnouncementPopup._fobsAnn383 = true;
          window.showAnnouncementPopup._fobsAnn384 = true;
        }
      };
      rebindAnnPopup();
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', rebindAnnPopup);
      setTimeout(rebindAnnPopup, 300);
      setTimeout(rebindAnnPopup, 1200);

      window.reactToCurrentAnnouncement = async function (type) {
        const ann = window._fobsCurrentAnnouncement;
        if (!ann || !ann.id) return;
        try {
          const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(ann.id)}/react`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, userId: getUid(), userName: getUName() })
          });
          const d = await r.json();
          if (d && (d.success || d.ok)) {
            const likeCnt = document.getElementById('announceLikeCount');
            const dislikeCnt = document.getElementById('announceDislikeCount');
            const likeBtn = document.getElementById('btnAnnounceLike');
            const dislikeBtn = document.getElementById('btnAnnounceDislike');
            if (likeCnt && d.likes !== undefined) likeCnt.textContent = String(d.likes);
            if (dislikeCnt && d.dislikes !== undefined) dislikeCnt.textContent = String(d.dislikes);
            if (likeBtn) likeBtn.classList.toggle('active-like', d.myReaction === 'like');
            if (dislikeBtn) dislikeBtn.classList.toggle('active-dislike', d.myReaction === 'dislike');
          }
        } catch (_) {}
      };

      window.toggleAnnouncementComments = async function () {
        const dr = document.getElementById('announcementCommentsDrawer');
        const cmtBtn = document.getElementById('btnAnnounceCommentsToggle');
        if (!dr) return;
        const open = dr.style.display === 'none' || !dr.style.display;
        dr.style.display = open ? 'flex' : 'none';
        if (cmtBtn) cmtBtn.classList.toggle('active-comments', open);
        if (open && window._fobsCurrentAnnouncement?.id) {
          try {
            const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(window._fobsCurrentAnnouncement.id)}/comments?userId=${encodeURIComponent(getUid())}&_t=${Date.now()}`, { cache: 'no-store' });
            const d = await r.json();
            if (d && Array.isArray(d.comments)) {
              window._fobsCurrentAnnouncement.comments = d.comments;
              renderAnnComments(d.comments);
              const cmtCnt = document.getElementById('announceCommentsCount');
              if (cmtCnt) cmtCnt.textContent = String(d.comments.length);
            }
          } catch (_) {}
        }
      };

      window.reactToAnnouncementComment = async function (commentId, type) {
        const ann = window._fobsCurrentAnnouncement;
        if (!ann || !ann.id || !commentId) return;
        try {
          const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(ann.id)}/comments/${encodeURIComponent(commentId)}/react`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, userId: getUid(), userName: getUName(), avatar: getUAvatar() })
          });
          const d = await r.json();
          if (d && d.success && d.comment) {
            ann.comments = (ann.comments || []).map(c => c.id === commentId ? d.comment : c);
            renderAnnComments(ann.comments);
          }
        } catch (_) {}
      };

      window.toggleAnnouncementUserReplyBox = function (commentId) {
        const wrap = document.getElementById('fobs-cmt-reply-wrap-' + commentId);
        if (!wrap) return;
        const show = wrap.style.display === 'none' || !wrap.style.display;
        wrap.style.display = show ? 'flex' : 'none';
        if (show) {
          const inp = document.getElementById('fobs-cmt-reply-input-' + commentId);
          if (inp) setTimeout(() => { try { inp.focus(); } catch (_) {} }, 60);
        }
      };

      window.submitAnnouncementUserReply = async function (commentId) {
        const ann = window._fobsCurrentAnnouncement;
        const inp = document.getElementById('fobs-cmt-reply-input-' + commentId);
        const btn = document.getElementById('fobs-cmt-reply-send-' + commentId);
        if (!ann || !ann.id || !commentId || !inp) return;
        const text = inp.value.trim();
        if (!text) {
          if (typeof window.showToast === 'function') window.showToast('অনুগ্রহ করে রিপ্লাই লিখুন!');
          try { inp.focus(); } catch (_) {}
          return;
        }
        if (btn) btn.disabled = true;
        try {
          const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(ann.id)}/comments/${encodeURIComponent(commentId)}/user-reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: getUid(), name: getUName(), avatar: getUAvatar(), text })
          });
          const d = await r.json();
          if (d && d.success) {
            if (Array.isArray(d.comments)) {
              ann.comments = d.comments;
            } else if (d.comment) {
              ann.comments = (ann.comments || []).map(c => c.id === commentId ? d.comment : c);
            }
            renderAnnComments(ann.comments || []);
            if (typeof window.showToast === 'function') window.showToast('আপনার রিপ্লাই পাঠানো হয়েছে!');
          } else {
            if (typeof window.showToast === 'function') window.showToast((d && d.error) || 'রিপ্লাই পাঠানো যায়নি!');
          }
        } catch (_) {
          if (typeof window.showToast === 'function') window.showToast('নেটওয়ার্ক সমস্যা, রিপ্লাই পাঠানো যায়নি!');
        } finally {
          if (btn) btn.disabled = false;
        }
      };

      window.submitAnnouncementComment = async function () {
        const ann = window._fobsCurrentAnnouncement;
        const inp = document.getElementById('announcementCommentInput');
        if (!ann || !ann.id || !inp) return;
        const text = inp.value.trim();
        if (!text) {
          if (typeof window.showToast === 'function') window.showToast('অনুগ্রহ করে প্রথমে একটি কমেন্ট লিখুন!');
          try { inp.focus(); } catch (_) {}
          return;
        }
        const sendBtnEl = document.querySelector('#announcementPopupOverlay .announcement-comment-send');
        if (sendBtnEl) sendBtnEl.disabled = true;
        inp.value = '';
        const uid = getUid();
        try {
          const r = await fetch(`${apiBase}/api/announcements/${encodeURIComponent(ann.id)}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: uid, name: getUName(), avatar: getUAvatar(), text })
          });
          const d = await r.json();
          if (d && (d.success || d.ok)) {
            if (Array.isArray(d.comments)) {
              ann.comments = d.comments;
            } else if (d.comment) {
              ann.comments = [...(ann.comments || []), d.comment];
            }
            ann.myCommented = true;
            if (window._fobsLatestServerPopup && window._fobsLatestServerPopup.id === ann.id) {
              window._fobsLatestServerPopup.myCommented = true;
            }
            try {
              localStorage.setItem('fobs_commented_notice_' + ann.id + '_' + uid, '1');
              localStorage.setItem('fobs_commented_notice_' + ann.id, '1');
            } catch (_) {}
            renderAnnComments(ann.comments || []);
            const cmtCnt = document.getElementById('announceCommentsCount');
            if (cmtCnt) cmtCnt.textContent = String(d.commentsCount ?? d.totalComments ?? (ann.comments ? ann.comments.length : 0));
            if (typeof window._fobsApplyPopupLock === 'function') {
              window._fobsApplyPopupLock(ann);
            }
            if (typeof window.showToast === 'function') window.showToast('আপনার কমেন্ট পোস্ট হয়েছে! এখন পপআপটি বন্ধ করতে পারবেন।');
          } else {
            inp.value = text;
            if (typeof window.showToast === 'function') window.showToast('কমেন্ট পাঠানো যায়নি, আবার চেষ্টা করুন!');
          }
        } catch (_) {
          inp.value = text;
          if (typeof window.showToast === 'function') window.showToast('নেটওয়ার্ক সমস্যা, কমেন্ট পাঠানো যায়নি!');
        } finally {
          if (sendBtnEl) sendBtnEl.disabled = false;
        }
      };

      setTimeout(async () => {
        try {
          const r = await fetch(`${apiBase}/api/announcements/popup?userId=${encodeURIComponent(getUid())}&_t=${Date.now()}`, { cache: 'no-store' });
          const d = await r.json();
          const ann = d && (d.announcement || d.popup);
          if (ann && ann.id && ann.isPopup !== false) {
            const dismissed = localStorage.getItem('fobs_dismissed_popup_v2_' + ann.id);
            if (!dismissed) {
              const startedAt = Date.now();
              const showWhenReady = () => {
                const intro = document.getElementById('appIntroOverlay');
                const introOverlayVisible = Boolean(intro && intro.style.display !== 'none' && !intro.classList.contains('hidden') && getComputedStyle(intro).display !== 'none');
                const introActive = document.body.classList.contains('intro-active') || introOverlayVisible || (!window._introFinished && (Date.now() - startedAt < 7000));
                if (introActive) {
                  setTimeout(showWhenReady, 400);
                  return;
                }
                setTimeout(() => window.showAnnouncementPopup(ann), 350);
              };
              showWhenReady();
            }
          }
        } catch (_) {}
      }, 600);
    }

  // 1i. Dynamic Me Tab: Fix signed-in "Sign In" button still showing, hardcoded "3" messages count, & missing Watch History
  if (window._fobsMeDynamicVer !== '3.3.3') {
    window._fobsMeDynamicVer = '3.3.3';
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    if (typeof window.renderMeWatchHistorySlider === 'function') {
      window.renderMeHistorySlider = window.renderMeWatchHistorySlider;
    }

    const syncMeDynamicUI = async () => {
      try {
        let user = null;
        try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
        if (!user && window.currentUser) user = window.currentUser;

        const meAvatar = document.getElementById('meUserAvatar');
        const meInitial = document.getElementById('meAvatarInitial');
        const meName = document.getElementById('meUserName');
        const meUid = document.getElementById('meUidLabel');
        const meLoginBtn = document.getElementById('meLoginCtaBtn');
        const meEditBtn = document.getElementById('meEditProfileBtn');
        const meLogoutBtn = document.getElementById('meLogoutBtn');
        const meStatusPill = document.getElementById('meStatusPill');
        const desktopMeAvatar = document.querySelector('#desktopMeBtn .nav-me-avatar');

        if (user && (user.name || user.email || user.id || user.googleId)) {
          const resolvedPic = typeof window.resolveUserAvatarUrl === 'function' ? window.resolveUserAvatarUrl(user.picture) : (user.picture || '');
          if (meName) meName.textContent = user.name || 'FOBS Member';
          if (meUid) meUid.textContent = user.email || `ID: ${String(user.googleId || user.id || '').slice(0, 12)}`;
          if (meLoginBtn) {
            meLoginBtn.classList.add('hidden');
            meLoginBtn.style.setProperty('display', 'none', 'important');
          }
          if (meEditBtn) meEditBtn.classList.remove('hidden');
          if (meLogoutBtn) meLogoutBtn.classList.remove('hidden');
          if (meStatusPill) meStatusPill.classList.remove('hidden');
          if (meAvatar && resolvedPic) {
            meAvatar.src = resolvedPic;
            meAvatar.style.display = 'block';
            if (meInitial) meInitial.style.display = 'none';
          }
          if (desktopMeAvatar) {
            desktopMeAvatar.innerHTML = resolvedPic
              ? `<img src="${resolvedPic.replace(/"/g, '&quot;')}" alt="Profile" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
              : '<i class="fa-solid fa-user"></i>';
          }
        } else {
          let gProf = null;
          try { gProf = JSON.parse(localStorage.getItem('fobs_guest_profile') || 'null'); } catch (_) {}
          const gPic = gProf?.picture ? (typeof window.resolveUserAvatarUrl === 'function' ? window.resolveUserAvatarUrl(gProf.picture) : gProf.picture) : '';
          if (meLoginBtn) {
            meLoginBtn.classList.remove('hidden');
            meLoginBtn.style.removeProperty('display');
          }
          if (meEditBtn) meEditBtn.classList.add('hidden');
          if (gProf?.name && meName) meName.textContent = gProf.name;
          if (meAvatar && gPic) {
            meAvatar.src = gPic;
            meAvatar.style.display = 'block';
            if (meInitial) meInitial.style.display = 'none';
          }
          if (desktopMeAvatar && gPic) {
            desktopMeAvatar.innerHTML = `<img src="${gPic.replace(/"/g, '&quot;')}" alt="Profile" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
          }
        }

        // Dynamic counts from real localStorage / runtime state
        let downloads = [];
        let hist = [];
        let guestWl = [];
        try { downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]'); } catch (_) {}
        try { hist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
        try { guestWl = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]'); } catch (_) {}

        const wlList = (user && Array.isArray(window.userWatchlist) && window.userWatchlist.length > 0) ? window.userWatchlist : guestWl;
        const histList = (user && Array.isArray(window.userHistory) && window.userHistory.length > 0) ? window.userHistory : hist;

        const meDlCount = document.getElementById('meDownloadsCount');
        const meWlCount = document.getElementById('meWatchlistCount');
        const meHistCount = document.getElementById('meHistoryCount');
        const meActCount = document.getElementById('meActivityCount');
        if (meDlCount) meDlCount.textContent = String(downloads.length);
        if (meWlCount) meWlCount.textContent = String(wlList.length);
        if (meHistCount) meHistCount.textContent = String(Math.max(histList.length, hist.length));
        if (meActCount && typeof window.formatWatchTime === 'function' && typeof window.getTotalWatchSeconds === 'function') {
          meActCount.textContent = window.formatWatchTime(window.getTotalWatchSeconds());
        }
        if (typeof window.updateMeBookingsCount === 'function') {
          try { window.updateMeBookingsCount(); } catch (_) {}
        }

        // Render Watch History Slider (merge local fobs_watch_history if userHistory is empty)
        const slider = document.getElementById('mbHistorySlider');
        const effectiveHist = (Array.isArray(histList) && histList.length > 0) ? histList : hist;
        if (slider) {
          if (!effectiveHist || effectiveHist.length === 0) {
            if (typeof window.renderMeWatchHistorySlider === 'function') {
              window.renderMeWatchHistorySlider();
            }
          } else {
            const resolveHistImg = (h) => {
              let raw = h.poster || h.cover || h.backdrop || h.thumbnail || h.image || '';
              if (!raw || raw.includes('fobs_logo.png')) {
                try {
                  const id = String(h.id || h.mediaId || '').trim();
                  const tKey = String(h.title || '').trim().toLowerCase();
                  const c = window.appState && window.appState.content;
                  if (c) {
                    const all = [...(c.movies || []), ...(c.series || [])];
                    const hit = all.find(x => x && (
                      (id && (String(x.id) === id || String(x.subjectId) === id)) ||
                      (tKey && String(x.title || '').trim().toLowerCase() === tKey)
                    ));
                    if (hit && (hit.poster || hit.cover || hit.backdrop)) {
                      raw = hit.poster || hit.cover || hit.backdrop;
                    }
                  }
                } catch (_) {}
              }
              if (!raw) return 'assets/fobs_logo.png';
              return typeof window.getOptimizedPoster === 'function' ? window.getOptimizedPoster(raw, 'w342') : raw;
            };
            slider.innerHTML = effectiveHist.slice(0, 12).map(h => {
              const pct = h.duration ? Math.min(100, Math.round((h.currentTime / h.duration) * 100)) : 12;
              const safeTitle = String(h.title || 'Untitled Video').replace(/"/g, '&quot;').replace(/</g, '&lt;');
              const thumbUrl = resolveHistImg(h);
              return `
                <div class="mb-h-card" onclick="resumeHistoryPlayback('${h.id || h.mediaId}', '${h.type || 'movie'}', ${h.currentTime || 0}, ${h.episodeIndex || 0})">
                  <div class="mb-h-thumb-wrap" style="background:#171b26;">
                    <img src="${thumbUrl}" class="mb-h-thumb" style="width:100%;height:100%;object-fit:cover;display:block;opacity:1;visibility:visible;" alt="${safeTitle}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
                    <div class="mb-h-play-badge"><i class="fa-solid fa-play"></i></div>
                    <div class="mb-h-progress-bar">
                      <div class="mb-h-progress-fill" style="width: ${pct}%;"></div>
                    </div>
                  </div>
                  <div class="mb-h-title">${safeTitle}</div>
                </div>
              `;
            }).join('');
          }
        }

        // Dynamic real Messages & Notices count (replaces hardcoded "3")
        const msgBadge = document.getElementById('meMessagesCount');
        if (msgBadge) {
          try {
            const params = new URLSearchParams();
            if (user?.email) params.append('userEmail', user.email);
            if (user?.name) params.append('userName', user.name);
            if (user?.id || user?.googleId) params.append('userId', user.id || user.googleId);
            const deviceId = localStorage.getItem('fobs_device_id') || '';
            if (deviceId) params.append('deviceId', deviceId);
            const subReps = localStorage.getItem('fobs_submitted_reports');
            if (subReps && subReps !== '[]') params.append('reportIds', subReps);

            const [nRes, rRes] = await Promise.allSettled([
              fetch(`${apiBase}/api/notifications?_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()),
              fetch(`${apiBase}/api/reports/my-replies?${params.toString()}&_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json())
            ]);
            const notices = (nRes.status === 'fulfilled' && Array.isArray(nRes.value?.notifications))
              ? nRes.value.notifications.filter(n => n && n.active !== false)
              : [];
            const replies = (rRes.status === 'fulfilled' && Array.isArray(rRes.value?.replies))
              ? rRes.value.replies
              : [];
            msgBadge.textContent = String(notices.length + replies.length);
          } catch (_) {}
        }
      } catch (_) {}
    };

    window.syncMeDynamicUI = syncMeDynamicUI;

    if (typeof window.switchMainTab === 'function' && !window.switchMainTab._fobsMeDynamic) {
      const _origTab = window.switchMainTab;
      window.switchMainTab = function (tab) {
        const res = _origTab.apply(this, arguments);
        if (tab === 'me') setTimeout(syncMeDynamicUI, 60);
        return res;
      };
      window.switchMainTab._fobsMeDynamic = true;
    }

    if (typeof window.updateAuthUI === 'function' && !window.updateAuthUI._fobsMeDynamic) {
      const _origAuth = window.updateAuthUI;
      window.updateAuthUI = function () {
        const res = _origAuth.apply(this, arguments);
        setTimeout(syncMeDynamicUI, 60);
        return res;
      };
      window.updateAuthUI._fobsMeDynamic = true;
    }

    setTimeout(syncMeDynamicUI, 800);
  }

  // 1j. Watch History Engine (saveWatchHistoryProgress was missing in app.js + sync old-version history by email)
  if (window._fobsWatchHistoryVer !== '3.3.4') {
    window._fobsWatchHistoryVer = '3.3.4';
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    const normalizeHistItem = (h) => {
      if (!h) return null;
      const id = String(h.mediaId || h.id || '').trim();
      if (!id) return null;
      const cur = Number(h.currentTime ?? h.progressSeconds ?? 0);
      const dur = Number(h.duration ?? h.durationSeconds ?? 0);
      return {
        id,
        mediaId: id,
        title: h.title || 'Untitled Video',
        poster: h.poster || h.cover || 'assets/fobs_logo.png',
        type: h.type || 'movie',
        seasonNumber: Number(h.seasonNumber || h.season || 1),
        episodeNumber: Number(h.episodeNumber || h.episode || 1),
        episodeIndex: Number(h.episodeIndex || 0),
        episodeTitle: h.episodeTitle || '',
        currentTime: cur,
        progressSeconds: cur,
        duration: dur,
        durationSeconds: dur,
        updatedAt: h.updatedAt || new Date().toISOString()
      };
    };

    const mergeAndSaveHistory = (incomingList) => {
      let local = [];
      try { local = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
      const map = new Map();
      for (const item of [...(incomingList || []), ...(Array.isArray(local) ? local : [])]) {
        const norm = normalizeHistItem(item);
        if (!norm) continue;
        const prev = map.get(norm.id);
        if (!prev || new Date(norm.updatedAt || 0) >= new Date(prev.updatedAt || 0)) {
          map.set(norm.id, norm);
        }
      }
      const merged = Array.from(map.values())
        .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
        .slice(0, 60);
      try { localStorage.setItem('fobs_watch_history', JSON.stringify(merged)); } catch (_) {}
      return merged;
    };

    let lastServerSyncAt = 0;
    window.saveWatchHistoryProgress = function (force) {
      try {
        const media = window.appState && window.appState.currentMedia;
        const vp = document.getElementById('mainVideoPlayer');
        if (!media || !vp) return;
        const id = String(media.id || media.mediaId || '').trim();
        if (!id || media.type === 'liveTv') return;
        const cur = Number(vp.currentTime || 0);
        const dur = Number(vp.duration || 0);
        if (!force && cur < 2) return;

        const seNum = Number(window.appState.currentSeason || 1);
        const epNum = Number(window.appState.currentEpisodeNumber || (window.appState.currentEpisode?.episode) || 1);
        const epIdx = Number(window.appState.currentEpisodeIndex || 0);
        const isSer = media.type === 'series' || Boolean(media.seasons?.length || media.episodes?.length);

        const entry = normalizeHistItem({
          id,
          mediaId: id,
          title: media.title || 'Untitled Video',
          poster: media.poster || media.cover || 'assets/fobs_logo.png',
          type: isSer ? 'series' : 'movie',
          seasonNumber: seNum,
          episodeNumber: epNum,
          episodeIndex: epIdx,
          episodeTitle: isSer ? `S${seNum} • EP ${epNum}` : '',
          currentTime: cur,
          duration: dur > 0 ? dur : (cur > 0 ? cur * 2 : 0),
          updatedAt: new Date().toISOString()
        });

        let local = [];
        try { local = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
        const filtered = (Array.isArray(local) ? local : []).filter(x => String(x.mediaId || x.id || '') !== id);
        filtered.unshift(entry);
        try { localStorage.setItem('fobs_watch_history', JSON.stringify(filtered.slice(0, 60))); } catch (_) {}

        if (typeof window.syncMeDynamicUI === 'function') {
          window.syncMeDynamicUI();
        }

        // Sync to MongoDB if logged in (throttled every 12s unless force=true)
        const now = Date.now();
        if (force || (now - lastServerSyncAt > 12000)) {
          let user = null;
          try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
          if (!user && window.currentUser) user = window.currentUser;
          if (user && (user.googleId || user.email)) {
            lastServerSyncAt = now;
            fetch(`${apiBase}/api/user/history`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mediaId: id,
                title: entry.title,
                poster: entry.poster,
                type: entry.type,
                seasonNumber: entry.seasonNumber,
                episodeNumber: entry.episodeNumber,
                progressSeconds: Math.round(cur),
                durationSeconds: Math.round(dur),
                googleId: user.googleId || '',
                userEmail: user.email || ''
              })
            }).catch(() => {});
          }
        }
      } catch (_) {}
    };

    const vpHist = document.getElementById('mainVideoPlayer');
    if (vpHist && !vpHist._fobsHistSaveBound) {
      vpHist._fobsHistSaveBound = true;
      let lastTick = 0;
      vpHist.addEventListener('timeupdate', () => {
        const now = Date.now();
        if (now - lastTick > 10000 && vpHist.currentTime >= 2) {
          lastTick = now;
          window.saveWatchHistoryProgress(false);
        }
      });
      vpHist.addEventListener('pause', () => window.saveWatchHistoryProgress(true));
    }

    const pullServerHistoryByEmail = async () => {
      try {
        let user = null;
        try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
        if (!user && window.currentUser) user = window.currentUser;
        if (!user || (!user.email && !user.googleId)) return;
        const q = new URLSearchParams();
        if (user.email) q.set('email', user.email);
        if (user.googleId) q.set('googleId', user.googleId);
        const r = await fetch(`${apiBase}/api/user/sync?${q.toString()}&_t=${Date.now()}`, { cache: 'no-store' });
        const d = await r.json();
        if (d && d.success) {
          if (Array.isArray(d.history) && d.history.length > 0) {
            mergeAndSaveHistory(d.history);
          }
          if (typeof window.syncMeDynamicUI === 'function') {
            window.syncMeDynamicUI();
          }
        }
      } catch (_) {}
    };

    if (typeof window.loginUserSuccess === 'function' && !window.loginUserSuccess._fobsPullHist) {
      const _origLoginOk = window.loginUserSuccess;
      window.loginUserSuccess = function () {
        const r = _origLoginOk.apply(this, arguments);
        setTimeout(pullServerHistoryByEmail, 300);
        return r;
      };
      window.loginUserSuccess._fobsPullHist = true;
    }

    setTimeout(pullServerHistoryByEmail, 1000);
  }

  // 1k. Full Dynamic My List (Watchlist): Fix only-first-item-showing & broken Delete
  if (window._fobsWatchlistVer !== '3.3.5') {
    window._fobsWatchlistVer = '3.3.5';
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    const normWlItem = (raw) => {
      if (!raw) return null;
      const m = raw.media || raw;
      const id = String(raw.mediaId || m.mediaId || m.id || raw.id || '').trim();
      if (!id) return null;
      return {
        id,
        mediaId: id,
        title: m.title || raw.title || 'Untitled',
        poster: m.poster || m.cover || raw.poster || 'assets/fobs_logo.png',
        type: m.type || raw.type || 'movie',
        rating: m.imdbRating || m.rating || raw.rating || '8.2',
        year: m.year || raw.year || '',
        addedAt: raw.addedAt || new Date().toISOString()
      };
    };

    const getLocalWl = () => {
      let arr = [];
      try { arr = JSON.parse(localStorage.getItem('fobs_guest_watchlist') || '[]'); } catch (_) {}
      const out = [];
      const seen = new Set();
      for (const x of (Array.isArray(arr) ? arr : [])) {
        const n = normWlItem(x);
        if (n && !seen.has(n.id)) { seen.add(n.id); out.push(n); }
      }
      return out;
    };

    const saveLocalWl = (list) => {
      try { localStorage.setItem('fobs_guest_watchlist', JSON.stringify(list)); } catch (_) {}
      const meWlCount = document.getElementById('meWatchlistCount');
      if (meWlCount) meWlCount.textContent = String(list.length);
      const badge = document.getElementById('watchlistCountBadge');
      if (badge) badge.textContent = String(list.length);
    };

    const getAuthCtx = () => {
      let user = null;
      try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
      if (!user && window.currentUser) user = window.currentUser;
      const token = localStorage.getItem('fobs_auth_token') || '';
      return { user, token };
    };

    const syncWlToggleServer = async (item) => {
      const { user, token } = getAuthCtx();
      if (!user && !token) return;
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        await fetch(`${apiBase}/api/user/watchlist/toggle`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            mediaId: item.id,
            title: item.title,
            poster: item.poster,
            type: item.type,
            rating: item.rating,
            year: item.year,
            googleId: user?.googleId || '',
            email: user?.email || ''
          })
        });
      } catch (_) {}
    };

    window.isMediaInWatchlist = function (mediaId) {
      if (!mediaId) return false;
      const target = String(mediaId).trim();
      return getLocalWl().some(x => x.id === target || x.mediaId === target);
    };

    window.renderWatchlistItems = function () {
      const container = document.getElementById('watchlistItemsContainer');
      const countBadge = document.getElementById('meWatchlistHeaderCount');
      if (!container) return;
      const list = getLocalWl();
      if (countBadge) countBadge.textContent = `${list.length} Titles`;
      saveLocalWl(list);

      if (list.length === 0) {
        container.innerHTML = `
          <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
            <i class="fa-regular fa-bookmark" style="font-size: 54px; color: #38bdf8; margin-bottom: 16px; opacity: 0.8;"></i>
            <h3 style="font-size: 20px; font-weight: 700; color: #fff; margin-bottom: 8px;">Your List is Empty</h3>
            <p style="font-size: 14px; max-width: 320px; margin: 0 auto 20px auto; line-height: 1.5;">Tap "+ Add to list" on any movie or series to watch them later here.</p>
            <button onclick="closeWatchlistModal(); switchMainTab('movie');" style="background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #000; font-weight: 800; border: none; padding: 12px 24px; border-radius: 20px; cursor: pointer; font-size: 14px;">Browse Movies</button>
          </div>
        `;
        return;
      }

      const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      container.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px; padding: 12px 0;">
          ${list.map(item => `
            <div class="watchlist-card" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column;">
              <div style="position: relative; aspect-ratio: 2/3; width: 100%; cursor: pointer;" onclick="closeWatchlistModal(); openPlayerById('${esc(item.type)}', '${esc(item.id)}')">
                <img src="${esc(item.poster)}" style="width: 100%; height: 100%; object-fit: cover;" alt="${esc(item.title)}" loading="lazy">
                <div style="position: absolute; inset: 0; background: linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.85) 100%); display: flex; align-items: flex-end; padding: 8px;">
                  <span style="font-size: 10.5px; font-weight: 700; color: #00f2fe; background: rgba(0,0,0,0.65); padding: 2px 7px; border-radius: 6px;">${item.type === 'series' ? 'Series' : 'Movie'}</span>
                </div>
              </div>
              <div style="padding: 10px; display: flex; flex-direction: column; gap: 8px; flex: 1; justify-content: space-between;">
                <div>
                  <div style="font-size: 13.5px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(item.title)}</div>
                  <div style="font-size: 11.5px; color: #94a3b8; margin-top: 2px;">⭐ ${esc(item.rating)}</div>
                </div>
                <div style="display: flex; gap: 6px;">
                  <button onclick="closeWatchlistModal(); openPlayerById('${esc(item.type)}', '${esc(item.id)}')" style="flex: 1; background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%); color: #000; border: none; font-weight: 700; font-size: 12px; padding: 7px 8px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px;">
                    <i class="fa-solid fa-play"></i> Watch
                  </button>
                  <button onclick="removeFromWatchlist('${esc(item.id)}')" style="background: rgba(244,63,94,0.12); border: 1px solid rgba(244,63,94,0.3); color: #f43f5e; padding: 7px 10px; border-radius: 8px; cursor: pointer;" title="Remove">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    };

    window.removeFromWatchlist = function (id) {
      const target = String(id || '').trim();
      const prev = getLocalWl();
      const removed = prev.find(x => x.id === target || x.mediaId === target) || { id: target };
      const next = prev.filter(x => x.id !== target && x.mediaId !== target);
      saveLocalWl(next);
      window.renderWatchlistItems();
      if (typeof window.updateActionStripWatchlistBtn === 'function' && window.appState?.currentMedia && String(window.appState.currentMedia.id) === target) {
        window.updateActionStripWatchlistBtn(false);
      }
      if (typeof window.showToast === 'function') window.showToast('Removed from My List');
      syncWlToggleServer(removed);
    };

    const toggleItemInWl = (media) => {
      if (!media || !media.id) return;
      const norm = normWlItem(media);
      if (!norm) return;
      const list = getLocalWl();
      const exists = list.some(x => x.id === norm.id);
      const next = exists ? list.filter(x => x.id !== norm.id) : [norm, ...list];
      saveLocalWl(next);
      if (typeof window.updateActionStripWatchlistBtn === 'function') window.updateActionStripWatchlistBtn(!exists);
      if (typeof window.updateWatchlistBadge === 'function') window.updateWatchlistBadge();
      if (typeof window.showToast === 'function') window.showToast(!exists ? 'Added to My List ❤️' : 'Removed from My List');
      syncWlToggleServer(norm);
    };

    window.toggleAddToList = function () {
      const m = window.appState?.currentMedia;
      if (m) toggleItemInWl(m);
    };
    window.toggleCurrentMediaWatchlist = window.toggleAddToList;

    // Merge server watchlist once on startup/login without overwriting newly added local items
    const pullServerWatchlist = async () => {
      const { user } = getAuthCtx();
      if (!user || (!user.email && !user.googleId)) return;
      try {
        const q = new URLSearchParams();
        if (user.email) q.set('email', user.email);
        if (user.googleId) q.set('googleId', user.googleId);
        const r = await fetch(`${apiBase}/api/user/sync?${q.toString()}&_t=${Date.now()}`, { cache: 'no-store' });
        const d = await r.json();
        if (d && d.success && Array.isArray(d.watchlist) && d.watchlist.length > 0) {
          const local = getLocalWl();
          const map = new Map(local.map(x => [x.id, x]));
          for (const sw of d.watchlist) {
            const n = normWlItem(sw);
            if (n && !map.has(n.id)) map.set(n.id, n);
          }
          saveLocalWl(Array.from(map.values()));
        }
      } catch (_) {}
    };
    setTimeout(pullServerWatchlist, 1100);
  }

  // 1l. Offline Subtitles Pre-Cache (on enqueue + background backfill) & Offline Playback Fix
  if (window._fobsOfflineSubVer !== '3.4.0') {
    window._fobsOfflineSubVer = '3.4.0';
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    const cleanSubTitle = (rawTitle) => {
      let t = String(rawTitle || '')
        .replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Episode\s*\d+.*/i, '')
        .replace(/\s*-\s*Ep\s*\d+.*/i, '')
        .replace(/\s*-\s*Season\s*\d+.*/i, '')
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .trim();
      if (t.includes(' - ')) t = t.split(' - ')[0].trim();
      return t;
    };

    const parseVttFallback = (rawText) => {
      if (typeof window.parseSubtitleTextToCues === 'function') {
        try {
          const c = window.parseSubtitleTextToCues(rawText);
          if (c && c.length > 0) return c;
        } catch (_) {}
      }
      const cues = [];
      const blocks = String(rawText || '').replace(/\r/g, '').split(/\n\s*\n/);
      const toSec = (ts) => {
        const p = ts.trim().replace(',', '.').split(':');
        if (p.length === 3) return (+p[0]) * 3600 + (+p[1]) * 60 + parseFloat(p[2]);
        if (p.length === 2) return (+p[0]) * 60 + parseFloat(p[1]);
        return 0;
      };
      for (const b of blocks) {
        const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
        const ti = lines.findIndex(l => l.includes('-->'));
        if (ti === -1) continue;
        const parts = lines[ti].split('-->');
        if (parts.length < 2) continue;
        const start = toSec(parts[0]);
        const end = toSec(parts[1].split(/\s+/)[0]);
        const text = lines.slice(ti + 1).join('\n').replace(/<[^>]+>/g, '').trim();
        if (text && end > start) cues.push({ start, end, startTime: start, endTime: end, text });
      }
      return cues;
    };

    const saveSubOfflineEverywhere = (id, lang, vtt) => {
      if (!id || !vtt || !vtt.includes('-->')) return false;
      try { localStorage.setItem(`fobs_offsub_${id}_${lang}`, vtt); } catch (_) {}
      try {
        if (window.AndroidApp && typeof window.AndroidApp.saveLocalSubtitle === 'function') {
          window.AndroidApp.saveLocalSubtitle(id, lang, vtt);
        }
      } catch (_) {}
      return true;
    };

    const hasOfflineSub = (id, lang) => {
      try {
        const ls = localStorage.getItem(`fobs_offsub_${id}_${lang}`);
        if (ls && ls.includes('-->')) return true;
      } catch (_) {}
      try {
        if (window.AndroidApp && typeof window.AndroidApp.getLocalSubtitle === 'function') {
          const nat = window.AndroidApp.getLocalSubtitle(id, lang);
          if (nat && nat.includes('-->')) return true;
        }
      } catch (_) {}
      return false;
    };

    const precacheSubtitlesForItem = async (item) => {
      if (!item || !item.id || !navigator.onLine) return;
      const opt = item.options || {};
      const title = cleanSubTitle(opt.cleanTitle || opt.seriesTitle || item.title || '');
      if (!title) return;
      const se = item.season || opt.season || 0;
      const ep = item.episode || opt.episode || 0;
      const subId = opt.subjectId || (item.mediaId ? String(item.mediaId).replace(/^mb-[sm]-/, '') : '');
      const dPath = opt.detailPath || '';
      const isSer = !!(item.isSeries || opt.isSeries || se || ep);

      for (const lang of ['bn', 'en']) {
        if (hasOfflineSub(item.id, lang)) continue;
        try {
          const u = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(title)}&season=${se}&episode=${ep}&subjectId=${encodeURIComponent(subId)}&detailPath=${encodeURIComponent(dPath)}&type=${isSer ? 'series' : 'movie'}&lang=${lang}`;
          const r = await fetch(u, { cache: 'no-store' });
          if (r.ok) {
            let txt = await r.text();
            if (txt.trim().startsWith('{')) {
              try { const j = JSON.parse(txt); if (j.vtt) txt = j.vtt; } catch (_) {}
            }
            saveSubOfflineEverywhere(item.id, lang, txt);
          }
        } catch (_) {}
      }
    };

    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.enqueue === 'function' && !window.fobsDownloadQueue.enqueue._fobsSubPreV2) {
      const _origEnq = window.fobsDownloadQueue.enqueue.bind(window.fobsDownloadQueue);
      window.fobsDownloadQueue.enqueue = function (task) {
        if (task && task.id) {
          precacheSubtitlesForItem(task).catch(() => {});
        }
        return _origEnq(task);
      };
      window.fobsDownloadQueue.enqueue._fobsSubPreV2 = true;
    }

    if (false && typeof window.playDownloadedMedia === 'function' && !window.playDownloadedMedia._fobsOffSubFixV2) {
      const _origPlayDl = window.playDownloadedMedia;
      window.playDownloadedMedia = async function (id) {
        const res = await _origPlayDl.apply(this, arguments);
        try {
          const readLocal = (lang) => {
            let txt = '';
            try {
              if (window.AndroidApp && typeof window.AndroidApp.getLocalSubtitle === 'function') {
                txt = window.AndroidApp.getLocalSubtitle(id, lang) || '';
              }
            } catch (_) {}
            if (!txt || !txt.includes('-->')) {
              try { txt = localStorage.getItem(`fobs_offsub_${id}_${lang}`) || ''; } catch (_) {}
            }
            if (txt && txt.trim().startsWith('{')) {
              try { const j = JSON.parse(txt); if (j.vtt) txt = j.vtt; } catch (_) {}
            }
            return txt;
          };

          let bnVtt = readLocal('bn');
          let enVtt = readLocal('en');

          if ((!bnVtt || !bnVtt.includes('-->')) && (!enVtt || !enVtt.includes('-->')) && navigator.onLine) {
            const dls = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
            const matched = (Array.isArray(dls) ? dls : []).find(d => d && d.id === id);
            if (matched) {
              await precacheSubtitlesForItem(matched);
              bnVtt = readLocal('bn');
              enVtt = readLocal('en');
            }
          }

          const tracks = [];
          if (bnVtt && bnVtt.includes('-->')) {
            const cues = parseVttFallback(bnVtt);
            if (cues && cues.length > 0) tracks.push({ id: 'offline_bn', language: 'Bangla (বাংলা)', langCode: 'bn', source: 'Offline', rawCues: cues });
          }
          if (enVtt && enVtt.includes('-->')) {
            const cues = parseVttFallback(enVtt);
            if (cues && cues.length > 0) tracks.push({ id: 'offline_en', language: 'English', langCode: 'en', source: 'Offline', rawCues: cues });
          }

          if (tracks.length > 0 && window.subtitleState) {
            window.subtitleState.availableTracks = tracks;
            if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
            const pref = tracks.find(t => t.langCode === 'bn') || tracks[0];
            if (pref) {
              window.subtitleState.enabled = true;
              window.subtitleState.currentTrackId = pref.id;
              window.subtitleState.cues = pref.rawCues;
              if (typeof window.selectSubtitleTrack === 'function') {
                await window.selectSubtitleTrack(pref.id);
              }
              const vp = document.getElementById('mainVideoPlayer');
              if (vp && !vp._fobsOffCueLoop) {
                vp._fobsOffCueLoop = true;
                vp.addEventListener('timeupdate', () => {
                  if (window.appState?.currentMedia?.isOffline && window.subtitleState?.enabled && window.subtitleState.cues?.length > 0) {
                    if (typeof window.renderActiveSubtitleCue === 'function') {
                      window.renderActiveSubtitleCue(vp.currentTime || 0);
                    }
                  }
                });
              }
            }
          }
        } catch (_) {}
        return res;
      };
      window.playDownloadedMedia._fobsOffSubFixV2 = true;
    }

    // Backfill subtitles for already-downloaded videos while online
    setTimeout(async () => {
      if (!navigator.onLine) return;
      try {
        const dls = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
        const completed = (Array.isArray(dls) ? dls : []).filter(d => d && d.id && (d.status === 'completed' || d.downloaded || (d.progress >= 99) || (window.AndroidApp && typeof window.AndroidApp.isLocalFileReady === 'function' && window.AndroidApp.isLocalFileReady(d.id))));
        let count = 0;
        for (const d of completed) {
          if (count >= 15) break;
          if (!hasOfflineSub(d.id, 'bn') || !hasOfflineSub(d.id, 'en')) {
            count++;
            await precacheSubtitlesForItem(d);
          }
        }
      } catch (_) {}
    }, 2000);
  }

  // 1m. Redesigned Compact Credits Page (Remove Ibrahim, Add QA & Bug Bounty: Fatima Akter Mim)
  if (window._fobsCreditsRedesignVer !== '3.3.7') {
    window._fobsCreditsRedesignVer = '3.3.7';
    const applyCreditsRedesign = () => {
      const ov = document.getElementById('creditsOverlay');
      const body = ov ? ov.querySelector('.credits-scroll-body') : null;
      if (!body) return;
      body.style.cssText = 'padding:14px 14px 28px;display:flex;flex-direction:column;gap:14px;';
      body.innerHTML = `
        <div style="text-align:center;padding:18px 14px;border-radius:18px;background:linear-gradient(145deg,rgba(0,242,254,0.12),rgba(168,85,247,0.10),rgba(15,23,42,0.85));border:1px solid rgba(255,255,255,0.1);">
          <img src="assets/fobs_logo.png" alt="FOBS TV" style="width:56px;height:56px;border-radius:14px;object-fit:cover;margin-bottom:8px;box-shadow:0 6px 20px rgba(0,242,254,0.28);" onerror="this.onerror=null;this.src='favicon.png';">
          <h2 style="margin:0;font-size:20px;font-weight:800;color:#fff;letter-spacing:0.3px;">FOBS TV</h2>
          <div style="font-size:12px;color:#94a3b8;margin-top:3px;">Official Credits &amp; Contributors</div>
          <div style="display:flex;justify-content:center;gap:8px;margin-top:12px;">
            <span style="font-size:11px;font-weight:700;color:#00f2fe;background:rgba(0,242,254,0.12);border:1px solid rgba(0,242,254,0.25);padding:4px 10px;border-radius:999px;">24/7 Live</span>
            <span style="font-size:11px;font-weight:700;color:#c084fc;background:rgba(168,85,247,0.12);border:1px solid rgba(168,85,247,0.25);padding:4px 10px;border-radius:999px;">50K+ Users</span>
            <span style="font-size:11px;font-weight:700;color:#34d399;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.25);padding:4px 10px;border-radius:999px;">1080p HD</span>
          </div>
        </div>

        <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,215,0,0.25);border-radius:16px;padding:14px;display:flex;align-items:center;gap:12px;">
          <div style="width:46px;height:46px;border-radius:14px;background:linear-gradient(135deg,#f59e0b,#fbbf24);color:#000;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;flex-shrink:0;"><i class="fa-solid fa-crown"></i></div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:10.5px;font-weight:800;color:#fbbf24;text-transform:uppercase;letter-spacing:0.6px;">Owner &amp; Lead Developer</div>
            <div style="font-size:16px;font-weight:800;color:#fff;margin-top:2px;">Tanvir Hossain Khan</div>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">Founder • Full-Stack &amp; Android</div>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:800;color:#34d399;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px 4px;"><i class="fa-solid fa-shield-halved" style="margin-right:6px;"></i>Moderator</div>
          <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(52,211,153,0.28);border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:12px;">
            <div style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#10b981,#34d399);color:#000;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;flex-shrink:0;">JN</div>
            <div style="flex:1;">
              <div style="font-size:14.5px;font-weight:700;color:#fff;">J Nipa</div>
              <div style="font-size:11.5px;color:#94a3b8;">Senior Community Moderator</div>
            </div>
            <span style="font-size:10.5px;font-weight:700;color:#34d399;background:rgba(16,185,129,0.14);padding:3px 9px;border-radius:999px;">Mod</span>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:800;color:#38bdf8;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px 4px;"><i class="fa-solid fa-bug-slash" style="margin-right:6px;"></i>QA &amp; Bug Bounty</div>
          <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(56,189,248,0.28);border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:12px;">
            <div style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#0ea5e9,#38bdf8);color:#000;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;flex-shrink:0;">FM</div>
            <div style="flex:1;">
              <div style="font-size:14.5px;font-weight:700;color:#fff;">Fatima Akter Mim</div>
              <div style="font-size:11.5px;color:#94a3b8;">QA Tester &amp; Bug Bounty</div>
            </div>
            <span style="font-size:10.5px;font-weight:700;color:#38bdf8;background:rgba(56,189,248,0.14);padding:3px 9px;border-radius:999px;">QA</span>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:800;color:#c084fc;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px 4px;"><i class="fa-solid fa-people-group" style="margin-right:6px;"></i>FOBS Team</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:10px 8px;text-align:center;">
              <i class="fa-solid fa-film" style="color:#c084fc;font-size:16px;margin-bottom:5px;"></i>
              <div style="font-size:11.5px;font-weight:700;color:#fff;">Curation</div>
            </div>
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:10px 8px;text-align:center;">
              <i class="fa-solid fa-server" style="color:#34d399;font-size:16px;margin-bottom:5px;"></i>
              <div style="font-size:11.5px;font-weight:700;color:#fff;">Servers</div>
            </div>
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:10px 8px;text-align:center;">
              <i class="fa-solid fa-palette" style="color:#fb923c;font-size:16px;margin-bottom:5px;"></i>
              <div style="font-size:11.5px;font-weight:700;color:#fff;">UI / UX</div>
            </div>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:800;color:#fb7185;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px 4px;"><i class="fa-solid fa-heart" style="margin-right:6px;"></i>Special Thanks</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(244,63,94,0.22);border-radius:12px;padding:10px 12px;">
              <div style="font-size:13px;font-weight:700;color:#fff;">SA Saima Islam</div>
              <div style="font-size:10.5px;color:#94a3b8;">Creative Support</div>
            </div>
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(236,72,153,0.22);border-radius:12px;padding:10px 12px;">
              <div style="font-size:13px;font-weight:700;color:#fff;">Fahmida Faria</div>
              <div style="font-size:10.5px;color:#94a3b8;">Beta Experience</div>
            </div>
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(168,85,247,0.22);border-radius:12px;padding:10px 12px;">
              <div style="font-size:13px;font-weight:700;color:#fff;">Borsha Hayat</div>
              <div style="font-size:10.5px;color:#94a3b8;">Well-Wisher</div>
            </div>
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(59,130,246,0.22);border-radius:12px;padding:10px 12px;">
              <div style="font-size:13px;font-weight:700;color:#fff;">Aditto Akash</div>
              <div style="font-size:10.5px;color:#94a3b8;">Media Support</div>
            </div>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:800;color:#fbbf24;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px 4px;"><i class="fa-solid fa-star" style="margin-right:6px;"></i>Top Audience</div>
          <div style="display:flex;flex-direction:column;gap:7px;">
            <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);padding:9px 12px;border-radius:12px;">
              <div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#ffd700,#ff9800);color:#000;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">TA</div>
              <div style="flex:1;font-size:13.5px;font-weight:700;color:#fff;">Tamanna Afroz</div>
              <span style="font-size:10px;font-weight:700;background:rgba(255,215,0,0.18);color:#ffd700;padding:2px 8px;border-radius:999px;">Top Fan</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);padding:9px 12px;border-radius:12px;">
              <div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#00f2fe,#4facfe);color:#000;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">BR</div>
              <div style="flex:1;font-size:13.5px;font-weight:700;color:#fff;">Bappe Reja</div>
              <span style="font-size:10px;font-weight:700;background:rgba(0,242,254,0.18);color:#00f2fe;padding:2px 8px;border-radius:999px;">Top Fan</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);padding:9px 12px;border-radius:12px;">
              <div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#ec4899,#f43f5e);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">AM</div>
              <div style="flex:1;font-size:13.5px;font-weight:700;color:#fff;">Asia Marufa</div>
              <span style="font-size:10px;font-weight:700;background:rgba(236,72,153,0.18);color:#ec4899;padding:2px 8px;border-radius:999px;">Top Fan</span>
            </div>
          </div>
        </div>

        <div class="credits-footer-links" style="margin-top:4px;">
          <button class="credits-action-btn primary" onclick="openExternalUrl('https://t.me/FOBS_Team')" title="Join Community on Telegram">
            <i class="fa-brands fa-telegram"></i>
            <span>Join Community</span>
          </button>
          <button class="credits-action-btn secondary" onclick="shareApp()" title="Share FOBS TV App">
            <i class="fa-solid fa-share-nodes"></i>
            <span>Share App</span>
          </button>
        </div>
        <div class="credits-bottom-copy">FOBS TV © 2026</div>
      `;
    };
    applyCreditsRedesign();
    if (typeof window.openCreditsModal === 'function' && !window.openCreditsModal._fobsCreditsRedesign) {
      const _origOpenCred = window.openCreditsModal;
      window.openCreditsModal = function () {
        applyCreditsRedesign();
        return _origOpenCred.apply(this, arguments);
      };
      window.openCreditsModal._fobsCreditsRedesign = true;
    }
  }

  // 1n. Anti-ISP-Block Stream Failover (Preserves exact playhead position & avoids same-VPS reload resets!)
  if (window._fobsIspFailoverVer !== '3.8.6') {
    window._fobsIspFailoverVer = '3.8.6';
    const BACKUP_HOSTS = ['https://fobstv.mediascopeit.tech'];
    const BLOCKED_CDN_RE = /(hakunaymatata|bcdnxw|haildrop|fogtwist|sunburst|stormshade|upbolt|luluvido|kmdl\.eu\.org|ok\.ru|pkembed|vkuser)/i;

    const vpFail = document.getElementById('mainVideoPlayer');
    if (vpFail) {
      if (!vpFail._fobsPlayheadTrack386) {
        vpFail._fobsPlayheadTrack386 = true;
        vpFail.addEventListener('timeupdate', () => {
          if (vpFail.currentTime > 1 && !vpFail._fobsSwitchingHost) {
            vpFail._fobsLastValidTime = vpFail.currentTime;
          }
        });
      }

      const seekBackSafely = (t) => {
        if (!(t > 1)) return;
        let done = false;
        const apply = () => {
          if (done || !(t > 1)) return;
          try {
            if (vpFail.readyState >= 1) {
              vpFail.currentTime = t;
              if (Math.abs((vpFail.currentTime || 0) - t) < 3) done = true;
            }
          } catch (_) {}
        };
        vpFail.addEventListener('loadedmetadata', apply, { once: true });
        vpFail.addEventListener('canplay', apply, { once: true });
        vpFail.addEventListener('playing', () => {
          if (!done && t > 2 && vpFail.currentTime < 1.5) apply();
          vpFail._fobsSwitchingHost = false;
        }, { once: true });
      };

      const trySwitchHost386 = () => {
        const po = document.getElementById('playerOverlay');
        if (!po || !po.classList.contains('open') || vpFail._isClosing || vpFail._ignoreErrors || vpFail._isChangingTrack || vpFail._fobsSwitchingHost) return;
        if (window.appState?.currentMedia?.isOffline) return;
        const curSrc = vpFail.currentSrc || vpFail.src || '';
        if (!curSrc || curSrc.startsWith('blob:') || curSrc.startsWith('http://127.0.0.1')) return;

        let nextSrc = null;
        if (curSrc.includes('fobstv.duckdns.org')) {
          nextSrc = curSrc.replace(/https?:\/\/fobstv\.duckdns\.org/i, BACKUP_HOSTS[0]);
        } else if (BLOCKED_CDN_RE.test(curSrc) && !curSrc.includes('/api/stream')) {
          nextSrc = `${BACKUP_HOSTS[0]}/api/stream?url=${encodeURIComponent(curSrc)}`;
        }
        // Never reload between fobstv.mediascopeit.tech <-> tv.mediascopeit.tech mid-playback (they hit the same VPS and reset currentTime to 0!)
        if (nextSrc && nextSrc !== curSrc) {
          const t = Math.max(vpFail.currentTime || 0, vpFail._fobsLastValidTime || 0, vpFail._lastPlayhead || 0);
          vpFail._fobsSwitchingHost = true;
          vpFail.src = nextSrc;
          seekBackSafely(t);
          vpFail.load();
          vpFail.play().catch(() => {});
          setTimeout(() => { vpFail._fobsSwitchingHost = false; }, 5000);
        }
      };

      if (!vpFail._fobsIspFailoverBound) {
        vpFail._fobsIspFailoverBound = true;
        vpFail.addEventListener('error', () => {
          if (vpFail.readyState < 2) trySwitchHost386();
        });
      }

      if (typeof window.playMedia === 'function' && !window.playMedia._fobsIspFailover386) {
        const _origPm = window.playMedia;
        window.playMedia = function (url) {
          vpFail._fobsLastValidTime = 0;
          vpFail._fobsSwitchingHost = false;
          if (url && typeof url === 'string') {
            if (url.startsWith('/api/hdhub4u/')) {
              let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
              if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
              if (apiBase) arguments[0] = apiBase + url;
            } else if (BLOCKED_CDN_RE.test(url) && !url.includes('/api/')) {
              arguments[0] = `https://fobstv.mediascopeit.tech/api/stream?url=${encodeURIComponent(url)}`;
            }
          }
          return _origPm.apply(this, arguments);
        };
        window.playMedia._fobsIspFailover = true;
        window.playMedia._fobsIspFailover386 = true;
      }
    }
  }

  // 1e. Auto-Sync + MX-Style Manual Sync (Draggable + 2-Finger Pinch Zoom) + bKash Donation (OTA)
  if (!window._fobsSyncAndDonationPatch) {
    window._fobsSyncAndDonationPatch = true;

    const getOverlayHost = () => document.fullscreenElement || document.getElementById('playerModal') || document.body;

    const getUserMeta = () => {
      try {
        const u = (window.authState && window.authState.user) || JSON.parse(localStorage.getItem('fobs_user') || 'null') || {};
        return { userName: u.name || u.displayName || 'Guest Viewer', userEmail: u.email || '', deviceId: localStorage.getItem('fobs_device_id') || '' };
      } catch (_) {
        return { userName: 'Guest Viewer', userEmail: '', deviceId: '' };
      }
    };

    const getApiBase = () => (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';

    const logSyncActivity = (syncType, offsetSeconds) => {
      try {
        const st = window.appState || {};
        const media = st.currentMedia || {};
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
        fetch(`${getApiBase()}/api/activity/sync-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncType,
            ...getUserMeta(),
            mediaId: media.id || '',
            title: media.title || '',
            season: isSeries ? (st.currentSeason || 1) : 0,
            episode: isSeries ? (st.currentEpisodeNumber || 1) : 0,
            offsetSeconds: Number(offsetSeconds || 0)
          })
        }).catch(() => {});
      } catch (_) {}
    };

    window.sendDonationActivityLog = (action = 'click_donation') => {
      try {
        const media = (window.appState && window.appState.currentMedia) || {};
        fetch(`${getApiBase()}/api/activity/donation-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...getUserMeta(), mediaTitle: media.title || '' })
        }).catch(() => {});
      } catch (_) {}
    };

    const showSyncBanner = (msg, ms = 4000) => {
      const host = getOverlayHost();
      let b = document.getElementById('fobsAutoSyncBanner');
      if (!b) {
        b = document.createElement('div');
        b.id = 'fobsAutoSyncBanner';
        b.style.cssText = 'position:fixed; top:18px; left:50%; transform:translateX(-50%); z-index:2147483647 !important; background:rgba(15,23,42,0.95); color:#fff; border:1px solid rgba(0,242,254,0.55); border-radius:999px; padding:9px 18px; font-size:12.5px; font-weight:600; box-shadow:0 8px 28px rgba(0,0,0,0.6); max-width:90vw; text-align:center; pointer-events:none;';
      }
      if (b.parentNode !== host) host.appendChild(b);
      b.textContent = msg;
      b.style.display = 'block';
      clearTimeout(b._hideT);
      if (ms > 0) b._hideT = setTimeout(() => { b.style.display = 'none'; }, ms);
    };

    const attachGestures = (modal) => {
      if (!modal || modal._gestureAttached) return;
      modal._gestureAttached = true;
      let tx = 0, ty = 0, scale = 1;
      let dragging = false, startX = 0, startY = 0, baseTx = 0, baseTy = 0;
      let pinching = false, startDist = 0, baseScale = 1;

      const apply = () => {
        modal.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(${scale})`;
      };

      modal.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          pinching = true;
          dragging = false;
          startDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 1;
          baseScale = scale;
        } else if (e.touches.length === 1 && !e.target.closest('button')) {
          dragging = true;
          pinching = false;
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          baseTx = tx;
          baseTy = ty;
        }
      }, { passive: true });

      modal.addEventListener('touchmove', (e) => {
        if (pinching && e.touches.length === 2) {
          e.preventDefault();
          const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || startDist;
          scale = Math.max(0.65, Math.min(1.65, baseScale * (dist / startDist)));
          apply();
        } else if (dragging && e.touches.length === 1) {
          e.preventDefault();
          tx = baseTx + (e.touches[0].clientX - startX);
          ty = baseTy + (e.touches[0].clientY - startY);
          apply();
        }
      }, { passive: false });

      modal.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) pinching = false;
        if (e.touches.length === 0) dragging = false;
      }, { passive: true });
    };

    window.autoSyncSubtitlesToVideo = async function () {
      const st = window.appState || {};
      const subSt = window.subtitleState || {};
      const media = st.currentMedia;
      if (!media || media.type === 'liveTv') return;
      if (!subSt.cues || subSt.cues.length < 3) {
        showSyncBanner('প্রথমে একটি বাংলা বা ইংরেজি সাবটাইটেল সিলেক্ট করুন।', 3500);
        return;
      }
      const btn = document.getElementById('btnSubAutoSync');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;"></i><span style="color:#00f2fe;">Syncing...</span>';
      }
      showSyncBanner('⏳ ব্যাকগ্রাউন্ডে সাবটাইটেল Auto-Sync চলছে (১-২ মিনিট সময় লাগতে পারে)...', 0);
      try {
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
        const se = isSeries ? (st.currentSeason || 1) : 0;
        const ep = isSeries ? (st.currentEpisodeNumber || 1) : 0;
        const subjectId = media.subjectId || media.mbSubjectId || (media.id || '').replace(/^mb-[sm]-/, '');
        const apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
        const activeTrack = (subSt.availableTracks || []).find(t => t.id === subSt.currentTrackId);
        const langCode = activeTrack?.langCode || 'bn';
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 180000);
        const res = await fetch(`${apiBase}/api/subtitles/semantic-auto-sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            mediaId: media.id,
            subjectId,
            detailPath: media.detailPath || '',
            title: media.title || '',
            season: se,
            episode: ep,
            langCode,
            bsubCues: subSt.cues.slice(0, 450).map(c => ({ startTime: c.startTime ?? c.start ?? 0, endTime: c.endTime ?? c.end ?? 0, text: c.text || '' }))
          })
        });
        clearTimeout(t);
        const data = await res.json();
        if (data && data.success && typeof data.offset === 'number') {
          subSt.syncOffset = data.offset;
          const vp = document.getElementById('mainVideoPlayer');
          if (vp && typeof window.renderActiveSubtitleCue === 'function') {
            window.renderActiveSubtitleCue((vp.currentTime || 0) + (st.streamSeekOffset || 0));
          }
          logSyncActivity('auto', data.offset);
          showSyncBanner(`✅ সাবটাইটেল সিঙ্ক সম্পন্ন ও ক্লাউডে সেভ হয়েছে (${data.offset >= 0 ? '+' : ''}${data.offset.toFixed(1)}s)`, 4500);
        } else {
          showSyncBanner('⚠️ অটো-সিঙ্ক ম্যাচ পাওয়া যায়নি, Manual Sync ব্যবহার করুন।', 4000);
        }
      } catch (_) {
        showSyncBanner('⚠️ Auto-Sync টাইমআউট হয়েছে, Manual Sync ব্যবহার করুন।', 4000);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fa-solid fa-bolt" style="color: #00f2fe;"></i><span style="color: #00f2fe; font-weight: 600;">Auto Sync</span>';
        }
      }
    };

    let _manLogT = null;
    window.adjustManualSubSync = function (delta, reset = false) {
      const subSt = window.subtitleState || {};
      const st = window.appState || {};
      subSt.syncOffset = reset ? 0 : Number(((subSt.syncOffset || 0) + delta).toFixed(2));
      const valEl = document.getElementById('mxSyncOffsetVal');
      const cur = Number(subSt.syncOffset || 0);
      if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && typeof window.renderActiveSubtitleCue === 'function') {
        window.renderActiveSubtitleCue((vp.currentTime || 0) + (st.streamSeekOffset || 0));
      }
      clearTimeout(_manLogT);
      _manLogT = setTimeout(() => logSyncActivity('manual', subSt.syncOffset || 0), 1200);
    };

    window.openManualSubSyncModal = function () {
      const host = getOverlayHost();
      let modal = document.getElementById('fobsManualSyncOverlay');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fobsManualSyncOverlay';
        modal.style.cssText = 'position:fixed; left:50%; bottom:84px; transform:translate3d(-50%,0,0) scale(1); transform-origin:center center; z-index:2147483647 !important; width:min(92vw,370px); background:rgba(15,23,42,0.95); backdrop-filter:blur(14px); border:1px solid rgba(56,189,248,0.5); border-radius:16px; padding:14px 16px; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,0.75); touch-action:none; user-select:none;';
        modal.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; cursor:grab;">
            <div style="font-weight:700; font-size:13.5px; color:#38bdf8;"><i class="fa-solid fa-sliders"></i> Subtitle Sync (Drag / Pinch)</div>
            <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="background:none; border:none; color:#94a3b8; font-size:20px; line-height:1; cursor:pointer; padding:2px 6px;">&times;</button>
          </div>
          <div style="text-align:center; font-size:12px; color:#cbd5e1; margin-bottom:10px;">
            Offset: <strong id="mxSyncOffsetVal" style="color:#00f2fe; font-size:15px;">0.0s</strong>
          </div>
          <div style="display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:10px;">
            <button onclick="adjustManualSubSync(-5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-5s</button>
            <button onclick="adjustManualSubSync(-0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.5s</button>
            <button onclick="adjustManualSubSync(-0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">-0.1s</button>
            <button onclick="adjustManualSubSync(0.1)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.1s</button>
            <button onclick="adjustManualSubSync(0.5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+0.5s</button>
            <button onclick="adjustManualSubSync(5)" style="padding:8px 2px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:rgba(255,255,255,0.08); color:#fff; font-weight:700; font-size:12px;">+5s</button>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <button onclick="adjustManualSubSync(0, true)" style="flex:1; padding:8px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:rgba(239,68,68,0.16); color:#fca5a5; font-weight:600; font-size:12px;">Reset (0.0s)</button>
            <button onclick="document.getElementById('fobsManualSyncOverlay').style.display='none'" style="flex:1; padding:8px; border-radius:8px; border:none; background:#0284c7; color:#fff; font-weight:700; font-size:12px;">Done</button>
          </div>
        `;
      }
      if (modal.parentNode !== host) host.appendChild(modal);
      attachGestures(modal);
      modal.style.display = 'block';
      const valEl = document.getElementById('mxSyncOffsetVal');
      const cur = Number((window.subtitleState && window.subtitleState.syncOffset) || 0);
      if (valEl) valEl.textContent = `${cur >= 0 ? '+' : ''}${cur.toFixed(1)}s`;
    };

    window.openDonationModal = function () {
      const host = getOverlayHost();
      let modal = document.getElementById('fobsDonationModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fobsDonationModal';
        modal.style.cssText = 'position:fixed; inset:0; z-index:2147483647 !important; background:rgba(2,6,23,0.82); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:16px;';
        modal.innerHTML = `
          <div style="width:min(92vw,390px); background:#0f172a; border:1px solid rgba(226,19,110,0.45); border-radius:18px; padding:20px; color:#fff; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.7);">
            <div style="width:52px; height:52px; margin:0 auto 12px; border-radius:50%; background:rgba(226,19,110,0.18); display:flex; align-items:center; justify-content:center; font-size:24px; color:#e2136e;">
              <i class="fa-solid fa-heart"></i>
            </div>
            <h3 style="margin:0 0 8px; font-size:18px; color:#fff;">Support FOBS TV ❤️</h3>
            <p style="margin:0 0 14px; font-size:13px; line-height:1.6; color:#cbd5e1;">
              প্রিয় দর্শক, FOBS TV সম্পূর্ণ ফ্রি ও বিজ্ঞাপনমুক্ত রাখতে আমাদের মাসিক সার্ভার ও হাই-স্পিড স্ট্রিমিং খরচ বহন করতে হয়। অ্যাপটি ভালোবাসলে ও আমাদের পাশে থাকতে চাইলে নিচের বিকাশ নাম্বারে সামান্য ডোনেশন করে সহায়তা করতে পারেন। আপনার ছোট্ট সহযোগিতাই আমাদের এগিয়ে যাওয়ার অনুপ্রেরণা!
            </p>
            <div style="background:rgba(226,19,110,0.12); border:1px solid rgba(226,19,110,0.35); border-radius:12px; padding:12px; margin-bottom:14px;">
              <div style="font-size:12px; color:#f9a8d4; font-weight:600;">bKash (Send Money)</div>
              <div style="font-size:22px; font-weight:800; letter-spacing:1px; color:#fff; margin:4px 0;">01742336906</div>
              <button onclick="navigator.clipboard?.writeText('01742336906'); sendDonationActivityLog('copy_bkash'); if(typeof showToast==='function') showToast('📋 bKash নাম্বার কপি হয়েছে: 01742336906');" style="margin-top:6px; padding:7px 14px; border-radius:8px; border:none; background:#e2136e; color:#fff; font-weight:700; font-size:12.5px; cursor:pointer;">
                <i class="fa-regular fa-copy"></i> Copy Number
              </button>
            </div>
            <button onclick="document.getElementById('fobsDonationModal').style.display='none'" style="width:100%; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:#cbd5e1; font-weight:600; cursor:pointer;">Close</button>
          </div>
        `;
      }
      if (modal.parentNode !== host) host.appendChild(modal);
      modal.style.display = 'flex';
      window.sendDonationActivityLog('click_donation');
    };

    const injectActionStripBtns = () => {
      const reportBtn = document.getElementById('btnReportIssue');
      if (!reportBtn || !reportBtn.parentNode) return;
      if (!document.getElementById('btnSubManualSync')) {
        const ms = document.createElement('button');
        ms.className = 'action-strip-btn';
        ms.id = 'btnSubManualSync';
        ms.setAttribute('onclick', 'openManualSubSyncModal()');
        ms.innerHTML = '<i class="fa-solid fa-sliders" style="color: #38bdf8;"></i><span>Manual Sync</span>';
        reportBtn.parentNode.insertBefore(ms, reportBtn.nextSibling);
      }
      const dnEl = document.getElementById('btnDonateSupport');
      if (dnEl) dnEl.remove();
    };
    injectActionStripBtns();
    setTimeout(injectActionStripBtns, 1000);
  }

  // 1f. Latest-Added First Sorting across Homepage (Movies, Series, Turkish, Anime, Ongoing) & All Pages
  if (!window._fobsLatestSortPatch) {
    window._fobsLatestSortPatch = true;
    window.sortByReleaseDateDesc = function (list) {
      if (!Array.isArray(list)) return [];
      return [...list].sort((a, b) => {
        const tA = a.lastEpisodeAddedAt || a.updatedAt || a.addedAt || a.createdAt || a.autoImportedAt;
        const tB = b.lastEpisodeAddedAt || b.updatedAt || b.addedAt || b.createdAt || b.autoImportedAt;
        const msA = tA ? new Date(tA).getTime() : 0;
        const msB = tB ? new Date(tB).getTime() : 0;
        if (msA && msB && msA !== msB) return msB - msA;
        if (msA && !msB) return -1;
        if (!msA && msB) return 1;
        const yA = parseInt(a.year || 0, 10);
        const yB = parseInt(b.year || 0, 10);
        if (yA > 1900 && yB > 1900 && yA !== yB) return yB - yA;
        return (b.id || '').localeCompare(a.id || '');
      });
    };
  }

  // 1g. Fix Subtitle Multi-Track Infinite Ping-Pong Loop + Live TV 4-Button Row CSS
  if (!window._fobsSubLoopAndLiveLayoutPatch) {
    window._fobsSubLoopAndLiveLayoutPatch = true;

    const styleEl = document.createElement('style');
    styleEl.id = 'fobsLiveTv4BtnStyle';
    styleEl.textContent = `
      body.is-livetv #btnSubManualSync { display: none !important; }
      body.is-livetv .action-buttons-strip {
        display: grid !important;
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        gap: 8px !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      body.is-livetv .action-buttons-strip .action-strip-btn {
        flex: initial !important;
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
        padding: 8px 2px !important;
      }
    `;
    document.head.appendChild(styleEl);

    const origSetup = window.setupSubtitlesForMedia;
    if (typeof origSetup === 'function') {
      window.setupSubtitlesForMedia = function () {
        if (window.subtitleState) {
          window.subtitleState._otaTriedTrackIds = new Set();
        }
        return origSetup.apply(this, arguments);
      };
    }
    const origSelectSub = null; // Disabled legacy duplicate wrapper (v3.3.5 built-in app.js handles subtitle switching cleanly)
    if (false && typeof origSelectSub === 'function') {
      window.selectSubtitleTrack = function (trackId) {
        const subSt = window.subtitleState;
        if (subSt) {
          if (!subSt._otaTriedTrackIds) subSt._otaTriedTrackIds = new Set();
          if (trackId && subSt._otaTriedTrackIds.has(trackId) && subSt._otaIsFallbackCall) {
            return;
          }
          if (trackId) subSt._otaTriedTrackIds.add(trackId);
          subSt._otaIsFallbackCall = true;
          setTimeout(() => { if (subSt) subSt._otaIsFallbackCall = false; }, 120);
        }
        return origSelectSub.apply(this, arguments);
      };
    }
  }

  // 1h. Native Multi-Episode Download Auto-Retry & MovieBox CDN Proxy (OTA - No APK Rebuild Needed)
  if (!window._fobsDownloadQueueResiliencePatch) {
    window._fobsDownloadQueueResiliencePatch = true;

    const toProxiedMbDownloadUrl = (rawUrl, options = {}, title = '') => {
      let u = String(rawUrl || '').trim();
      if (!u) return rawUrl;
      let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
      if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
      u = u.replace(/https?:\/\/fobstv\.duckdns\.org/gi, 'https://fobstv.mediascopeit.tech');
      if (!/hakunaymatata|bcdnxw|haildrop|fogtwist|sunburst|stormshade/i.test(u)) return u;
      const qNum = options.resolution || parseInt(options.quality || '480', 10) || 480;
      const cleanSafeTitle = (title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
      if (options.subjectId) {
        const se = options.isSeries ? (options.season || 1) : 0;
        const ep = options.isSeries ? (options.episode || 1) : 0;
        return `${apiBase}/api/download?id=${encodeURIComponent(options.subjectId)}&path=${encodeURIComponent(options.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
      }
      return `${apiBase}/api/download?url=${encodeURIComponent(u)}&q=${qNum}&title=${encodeURIComponent(cleanSafeTitle)}`;
    };

    const origDownloadMedia = window.downloadMedia;
    if (typeof origDownloadMedia === 'function') {
      window.downloadMedia = function (url, title, options = {}, resumeExistingId = null) {
        const safeUrl = toProxiedMbDownloadUrl(url, options, title);
        return origDownloadMedia.call(this, safeUrl, title, options, resumeExistingId);
      };
    }

    const origRetry = window.retryDownload;
    if (typeof origRetry === 'function') {
      window.retryDownload = function (id, e) {
        try {
          const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = list.find(d => d && d.id === id);
          if (item && item.options && item.options.subjectId) {
            const o = item.options;
            const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
            const qNum = o.resolution || parseInt(item.quality || o.quality || '480', 10) || 480;
            const se = o.isSeries ? (o.season || 1) : 0;
            const ep = o.isSeries ? (o.episode || 1) : 0;
            item.url = `${apiBase}/api/download?id=${encodeURIComponent(o.subjectId)}&path=${encodeURIComponent(o.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}&_r=${Date.now()}`;
            localStorage.setItem('fobs_downloads', JSON.stringify(list));
          }
        } catch (_) {}
        return origRetry.apply(this, arguments);
      };
    }

    window.onNativeDownloadError = function (id, err) {
      let autoRetryId = null;
      try {
        if (window.activeDownloadTasks && window.activeDownloadTasks[id]) {
          delete window.activeDownloadTasks[id];
        }
        const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
        const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
        if (item && item.status !== 'paused') {
          const retries = Number(item._autoRetries || 0);
          if (retries < 2) {
            item._autoRetries = retries + 1;
            item.status = 'downloading';
            item.failed = false;
            item._lastActivity = Date.now();
            item.statusText = `Reconnecting (${item._autoRetries}/2)...`;
            autoRetryId = item.id;
          } else {
            item.status = 'failed';
            item.failed = true;
            item.statusText = 'Download Failed • Tap Retry';
          }
          localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
        }
      } catch (_) {}
      if (window.fobsDownloadQueue) window.fobsDownloadQueue.isProcessing = false;
      if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
      if (autoRetryId) {
        setTimeout(() => {
          if (typeof window.retryDownload === 'function') window.retryDownload(autoRetryId);
        }, 2500);
        return;
      }
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
        setTimeout(() => window.fobsDownloadQueue.processNext(), 800);
      }
    };
  }

  // 1o. Unified Multi-Domain Failover for Failed Series/Movie In-App Downloads
  if (window._fobsDlAutoRetryVer !== '3.7.7') {
    window._fobsDlAutoRetryVer = '3.7.7';
    const normalizeDlUrl = (rawUrl, hostBase, item) => {
      let u = String(rawUrl || '').trim();
      if (!u) return '';
      if (u.startsWith('/')) u = hostBase + u;
      if (/hakunaymatata|bcdnxw|haildrop|fogtwist|sunburst|stormshade/i.test(u)) {
        const opt = (item && item.options) || {};
        const qNum = opt.resolution || parseInt((item && item.quality) || opt.quality || '480', 10) || 480;
        if (opt.subjectId) {
          const se = opt.isSeries ? (opt.season || 1) : 0;
          const ep = opt.isSeries ? (opt.episode || 1) : 0;
          u = `${hostBase}/api/download?id=${encodeURIComponent(opt.subjectId)}&path=${encodeURIComponent(opt.detailPath || '')}&se=${se}&ep=${ep}&q=${qNum}`;
        } else {
          u = `${hostBase}/api/download?url=${encodeURIComponent(u)}&q=${qNum}`;
        }
      }
      if (/\/api\/kdramasmaza\/(?:stream|download)\//i.test(u) || String(item?.mediaId || item?.options?.mediaId || '').startsWith('kdm-')) {
        const opt = (item && item.options) || {};
        const kdmMid = String(item?.mediaId || opt.mediaId || '');
        const mKdm = u.match(/\/api\/kdramasmaza\/(?:stream|download)\/([^/?#]+)/i);
        const slug = mKdm ? decodeURIComponent(mKdm[1]) : kdmMid.replace(/^kdm-[ms]-/i, '');
        if (slug) {
          const se = item?.season || opt.season || 1;
          const ep = item?.episode || opt.episode || 1;
          const qNum = opt.resolution || parseInt((item && item.quality) || opt.quality || '720', 10) || 720;
          const safeTitle = encodeURIComponent(String(item?.title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
          return `${hostBase}/api/kdramasmaza/download/${encodeURIComponent(slug)}?se=${se}&ep=${ep}&q=${qNum}&title=${safeTitle}&_r=${Date.now()}`;
        }
      }
      if (/\/api\/hdhub4u\/download/i.test(u)) {
        u = u.replace(/https?:\/\/(fobstv\.duckdns\.org|fobstv\.mediascopeit\.tech|tv\.mediascopeit\.tech)/i, hostBase);
        if (item && item.title && !u.includes('title=')) {
          u += (u.includes('?') ? '&' : '?') + 'title=' + encodeURIComponent(item.title);
        }
        u = u.replace(/([?&])_r=\d+/g, '').replace(/[?&]$/, '');
        u += (u.includes('?') ? '&' : '?') + '_r=' + Date.now();
        return u;
      }
      if (u.includes('/api/moviebox/stream')) {
        u = u.replace('/api/moviebox/stream', '/api/download');
      }
      u = u.replace(/https?:\/\/(fobstv\.duckdns\.org|fobstv\.mediascopeit\.tech|tv\.mediascopeit\.tech)/i, hostBase);
      if (item && item.title && !u.includes('title=')) {
        u += (u.includes('?') ? '&' : '?') + 'title=' + encodeURIComponent(item.title);
      }
      u = u.replace(/([?&])_r=\d+/g, '').replace(/[?&]$/, '');
      u += (u.includes('?') ? '&' : '?') + '_r=' + Date.now();
      return u;
    };
    if (!window.onNativeDownloadError || !window.onNativeDownloadError._fobsAutoRetryV377) {
      window.onNativeDownloadError = function (id, err) {
        let autoRetryItem = null;
        let retryCount = 0;
        let nextHost = 'https://fobstv.mediascopeit.tech';
        try {
          const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
          if (item && item.status !== 'paused') {
            window._fobsDlRetries = window._fobsDlRetries || {};
            retryCount = (window._fobsDlRetries[item.id] || 0) + 1;
            window._fobsDlRetries[item.id] = retryCount;
            if (retryCount <= 3) {
              nextHost = retryCount === 2 ? 'https://tv.mediascopeit.tech' : 'https://fobstv.mediascopeit.tech';
              item.url = normalizeDlUrl(item.url, nextHost, item);
              item.status = 'downloading';
              item.failed = false;
              item.statusText = `Reconnecting (${retryCount}/3)...`;
              item._lastActivity = Date.now();
              autoRetryItem = item;
            } else {
              item.status = 'failed';
              item.failed = true;
              item.statusText = 'Download Failed • Tap Retry';
            }
            localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
          }
        } catch (_) {}
        if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
        if (autoRetryItem) {
          setTimeout(() => {
            if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function') {
              const opt = autoRetryItem.options || {};
              const subId = opt.subjectId || (autoRetryItem.mediaId ? String(autoRetryItem.mediaId).replace(/^mb-[sm]-/, '') : '');
              const dPath = opt.detailPath || '';
              const se = autoRetryItem.season || opt.season || 0;
              const ep = autoRetryItem.episode || opt.episode || 0;
              const isSer = !!(autoRetryItem.isSeries || opt.isSeries || se || ep);
              const cleanT = String(autoRetryItem.title || '').replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
              const isHdhubDl = String(autoRetryItem.url || '').includes('/api/hdhub4u/') || opt.isHdhub || String(autoRetryItem.mediaId || '').startsWith('hdhub-');
              const hdhubImdb = opt.hdhubImdb || (String(autoRetryItem.mediaId || '').match(/(tt\d+)/i)?.[1] || '');
              const bnSub = `${nextHost}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${se}&episode=${ep}&subjectId=${encodeURIComponent(isHdhubDl ? '' : subId)}&detailPath=${encodeURIComponent(dPath)}&type=${isSer ? 'series' : 'movie'}&lang=bn`;
              const enSub = (isHdhubDl && hdhubImdb)
                ? `${nextHost}/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(hdhubImdb)}&se=${se}&ep=${ep}&lang=en`
                : `${nextHost}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${se}&episode=${ep}&subjectId=${encodeURIComponent(subId)}&detailPath=${encodeURIComponent(dPath)}&type=${isSer ? 'series' : 'movie'}&lang=en`;
              window.AndroidApp.startNativeDownload(
                autoRetryItem.id,
                autoRetryItem.url,
                autoRetryItem.title || 'Video',
                autoRetryItem.poster || '',
                autoRetryItem.quality || '480P',
                se,
                ep,
                isSer,
                bnSub,
                enSub,
                JSON.stringify(autoRetryItem)
              );
            } else if (typeof window.downloadMedia === 'function') {
              window.downloadMedia(autoRetryItem.url, autoRetryItem.title, autoRetryItem.options || {}, autoRetryItem.id);
            }
          }, 2000);
          return;
        }
        if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
          setTimeout(() => window.fobsDownloadQueue.processNext(), 800);
        }
      };
      window.onNativeDownloadError._fobsAutoRetryV377 = true;
    }
  }

  // 1p. Bypass 12s AbortController timeout for /api/subtitles/ + Multi-Domain Failover
  if (window._fobsSubTimeoutBypassVer !== '3.3.9' && typeof window.fetch === 'function') {
    window._fobsSubTimeoutBypassVer = '3.3.9';
    const _prevSubFetch = window.fetch.bind(window);
    const xhrSubGet = (url, timeoutMs) => new Promise((resolve, reject) => {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = timeoutMs;
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 400) {
            resolve(new Response(xhr.responseText, {
              status: xhr.status,
              statusText: 'OK',
              headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') || 'application/json; charset=utf-8' }
            }));
          } else {
            reject(new Error('HTTP ' + xhr.status));
          }
        };
        xhr.onerror = () => reject(new Error('Network error'));
        xhr.ontimeout = () => reject(new Error('Timeout'));
        xhr.send();
      } catch (e) { reject(e); }
    });

    window.fetch = function (input, init) {
      const u = typeof input === 'string' ? input : (input && input.url) || '';
      if (u.includes('/api/subtitles/') && (!init || !init.method || init.method.toUpperCase() === 'GET')) {
        return xhrSubGet(u, 45000).catch(() => {
          if (u.includes('fobstv.duckdns.org')) {
            return xhrSubGet(u.replace(/https?:\/\/fobstv\.duckdns\.org/i, 'https://fobstv.mediascopeit.tech'), 45000);
          }
          return _prevSubFetch(input, init);
        });
      }
      return _prevSubFetch(input, init);
    };
  }

  // 1q. Real-Time 20s Presence, Registered Member Version Sync & Live Watching Heartbeat
  if (window._fobsLivePresenceVer !== '3.4.1') {
    window._fobsLivePresenceVer = '3.4.1';
    const apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.duckdns.org');

    const sendLivePresencePing = () => {
      try {
        let pingViewerId = localStorage.getItem('fobs_viewer_uuid');
        if (!pingViewerId) {
          pingViewerId = 'v_' + Math.random().toString(36).substring(2, 10);
          localStorage.setItem('fobs_viewer_uuid', pingViewerId);
        }
        const appVer = window.CURRENT_APP_VERSION_NAME || window.FOBS_APP_VERSION || '3.3.4';
        const ua = navigator.userAgent || '';
        let platform = 'Android Mobile';
        if ((window.process && window.process.type) || ua.includes('FOBS-TV-PC-App') || ua.includes('Electron')) {
          platform = 'EXE (Windows PC)';
        } else if (ua.includes('Android TV') || ua.includes('Leanback') || ua.includes('SmartTV')) {
          platform = 'Android TV';
        }

        let user = null;
        try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
        if (!user && window.currentUser) user = window.currentUser;

        let currentMedia = null;
        const po = document.getElementById('playerOverlay');
        const vp = document.getElementById('mainVideoPlayer');
        const curM = window.appState && window.appState.currentMedia;
        if (po && po.classList.contains('open') && curM && curM.title) {
          currentMedia = {
            id: curM.id || '',
            title: curM.title,
            type: curM.type || 'movie',
            season: window.appState.currentSeason || curM.season || null,
            episode: window.appState.currentEpisodeNumber || curM.episode || null,
            isPlaying: vp ? !vp.paused : true
          };
        }

        const payload = {
          viewerId: pingViewerId,
          platform,
          appVersion: String(appVer).replace(/^v/i, ''),
          currentMedia
        };
        if (user && (user.email || user.googleId || user.id)) {
          payload.userId = user.googleId || user.id || '';
          payload.userEmail = user.email || '';
          payload.userName = user.name || '';
        }

        fetch(`${apiBase}/api/app-ping`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-version': String(appVer).replace(/^v/i, '')
          },
          body: JSON.stringify(payload)
        }).catch(() => {});
      } catch (_) {}
    };

    window.sendLivePresencePing = sendLivePresencePing;
    const isTvPres = document.documentElement.classList.contains('fobs-tv-mode') || /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '');
    setTimeout(sendLivePresencePing, isTvPres ? 2500 : 600);
    setTimeout(sendLivePresencePing, isTvPres ? 8000 : 3000);
    setInterval(() => {
      if (isTvPres && window._fobsLastRemoteKeyTs && Date.now() - window._fobsLastRemoteKeyTs < 2500) return;
      sendLivePresencePing();
    }, isTvPres ? 45000 : 20000);

    ['playMedia', 'playDownloadedMedia', 'closePlayer', 'loginUserSuccess'].forEach(fn => {
      if (typeof window[fn] === 'function' && !window[fn]._fobsPresPing) {
        const origFn = window[fn];
        window[fn] = function () {
          const r = origFn.apply(this, arguments);
          setTimeout(sendLivePresencePing, 350);
          return r;
        };
        window[fn]._fobsPresPing = true;
      }
    });
  }

  // 1b. Live TV Multi-Server Pills (Server 1, Server 2, Server 3...) in #seriesEpisodesWrapper
  if (!window._fobsLiveTvMultiServerPatch) {
    window._fobsLiveTvMultiServerPatch = true;

    const getApiBaseSafe = () => {
      try {
        if (typeof window.getApiBaseUrl === 'function') {
          const b = window.getApiBaseUrl();
          if (b) return b;
        }
      } catch (_) {}
      return window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    };

    const resolveLiveServerUrl = (raw) => {
      const u = String(raw || '').trim();
      if (!u) return '';
      if (u.startsWith('http://') && window.location.protocol === 'https:') {
        return `${getApiBaseSafe()}/api/live-proxy?url=${encodeURIComponent(u)}`;
      }
      return u;
    };

    const renderLiveTvPillsOta = (servers, activeIndex = 0) => {
      const wrapper = document.getElementById('seriesEpisodesWrapper');
      const row = document.getElementById('episodesListRow');
      if (!wrapper || !row || !Array.isArray(servers) || servers.length === 0) return;
      wrapper.style.setProperty('display', 'block', 'important');
      row.innerHTML = servers.map((_, idx) => `
        <button class="ep-pill ep-wide ${idx === activeIndex ? 'active' : ''}" onclick="selectLiveTvServer(${idx})">
          Server ${idx + 1}
        </button>
      `).join('');
    };

    window.renderLiveTvServerPills = renderLiveTvPillsOta;
    window.selectLiveTvServer = function (idx) {
      const st = window.appState;
      const media = st && st.currentMedia;
      if (!media || media.type !== 'liveTv' || !Array.isArray(media.servers) || !media.servers[idx]) return;
      st.activeServerIndex = idx;
      renderLiveTvPillsOta(media.servers, idx);
      const srv = media.servers[idx];
      if (srv && srv.url && typeof window.playStreamUrl === 'function') {
        window.playStreamUrl(srv.url);
        if (typeof window.showToast === 'function') window.showToast(`📡 Server ${idx + 1}`);
      }
    };

    const patchLiveTvFunctions = () => {
      if (typeof window.openLiveTvPlayer === 'function' && !window.openLiveTvPlayer._fobsMultiSrv) {
        window.openLiveTvPlayer = function (id) {
          const list = (window.appState && window.appState.content && window.appState.content.liveTv) || [];
          const channel = list.find(t => t.id === id);
          if (!channel) {
            if (typeof window.showToast === 'function') window.showToast('চ্যানেলটি পাওয়া যায়নি।');
            return;
          }
          const sourceServers = (Array.isArray(channel.servers) && channel.servers.length > 0)
            ? channel.servers.filter(s => s && s.url)
            : (channel.streamUrl ? [{ name: 'Server 1', url: channel.streamUrl, isDirect: true }] : []);

          const mappedServers = sourceServers.map((s, idx) => ({
            name: `Server ${idx + 1}`,
            url: resolveLiveServerUrl(s.url),
            rawUrl: s.url,
            originalLabel: s.originalLabel || s.name || `Server ${idx + 1}`,
            isDirect: true
          }));

          const firstUrl = (mappedServers[0] && mappedServers[0].url) || resolveLiveServerUrl(channel.streamUrl || '');
          const langLabel = channel.language || 'Live';
          const mockMedia = {
            id: channel.id,
            type: 'liveTv',
            title: `${channel.title} [LIVE]`,
            language: langLabel,
            year: '2026',
            country: channel.country || 'Live Stream',
            genre: channel.category || 'Live TV',
            rating: '9.9',
            imdbRating: '9.9',
            streamUrl: firstUrl,
            rawStreamUrl: (mappedServers[0] && mappedServers[0].rawUrl) || channel.streamUrl || '',
            poster: channel.logo || channel.poster || 'assets/channels/channels.svg',
            servers: mappedServers,
            audioTracks: [langLabel],
            selectedAudio: langLabel
          };

          if (window.appState) window.appState.currentAudioTrack = langLabel;
          const dubText = document.getElementById('currentDubText');
          if (dubText) dubText.innerText = langLabel;

          if (typeof window.openPlayer === 'function') {
            window.openPlayer(mockMedia);
            setTimeout(() => {
              if (window.appState && window.appState.currentMedia && window.appState.currentMedia.type === 'liveTv') {
                renderLiveTvPillsOta(mappedServers, 0);
              }
            }, 60);
          }
        };
        window.openLiveTvPlayer._fobsMultiSrv = true;
      }

      if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsLiveTvPillsHook) {
        const origOpenPlayer = window.openPlayer;
        window.openPlayer = function (media) {
          const res = origOpenPlayer.apply(this, arguments);
          if (media && media.type === 'liveTv' && Array.isArray(media.servers) && media.servers.length > 0) {
            renderLiveTvPillsOta(media.servers, 0);
          }
          return res;
        };
        window.openPlayer._fobsLiveTvPillsHook = true;
      }
    };

    patchLiveTvFunctions();
    setTimeout(patchLiveTvFunctions, 800);
  }

  // 1c. Dynamic 4-Way Audio Pairing (Original Audio <-> Hindi Dub <-> Bangla Dub <-> Urdu Dub)
  if (!window._fobsMultiAudioPairingPatch) {
    window._fobsMultiAudioPairingPatch = true;
    const getVariant = (item) => {
      if (!item) return 'original';
      const t = (item.title || '').toLowerCase();
      const d = (item.dubLanguage || '').toLowerCase();
      if (/\[[^\]]*(?:original|orig\s*audio)[^\]]*\]|\([^)]*(?:original|orig\s*audio)[^)]*\)/i.test(t)) return 'original';
      if (/\[[^\]]*(?:bangla|bengali)[^\]]*\]|\([^)]*(?:bangla|bengali)[^)]*\)/i.test(t)) return 'bangla';
      if (/\[[^\]]*\burdu\b[^\]]*\]|\([^)]*\burdu\b[^)]*\)/i.test(t)) return 'urdu';
      if (/\[[^\]]*\bhindi\b[^\]]*\]|\([^)]*\bhindi\b[^)]*\)|\bhindi\s*dub/i.test(t)) return 'hindi';
      if (/bangla|bengali/i.test(d)) return 'bangla';
      if (/\burdu\b/i.test(d)) return 'urdu';
      if (/\bhindi\b/i.test(d)) return 'hindi';
      if (/original/i.test(d)) return 'original';
      if (item.audioVariant) return item.audioVariant;
      if (item.isBangla === true) return 'bangla';
      if (item.isUrdu === true) return 'urdu';
      if (item.isHindi === true) return 'hindi';
      return 'original';
    };
    const cleanTitle = (raw) => String(raw || '')
      .replace(/\[.*?(?:hindi|bangla|bengali|urdu|orig|korean|english|dub|dual|cam).*?\]/gi, '')
      .replace(/\(.*?(?:hindi|bangla|bengali|urdu|orig|korean|english|dub|dual|cam).*?\)/gi, '')
      .replace(/\bS\d+(?:-S?\d+)?\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim().toLowerCase();

    // Defer pairing directly to the upgraded window.findPairedMedia in app.js (supports V4/year/tags/IMDb pairing)
    if (typeof window.findPairedMedia !== 'function') {
      window.findPairedMedia = function (media, targetLang) {
        if (!media || !media.title) return null;
        const tl = String(targetLang || '').toLowerCase();
        const targetVariant = /bangla|bengali/i.test(tl) ? 'bangla' : (/urdu/i.test(tl) ? 'urdu' : (/hindi/i.test(tl) ? 'hindi' : 'original'));
        const curClean = cleanTitle(media.title);
        const st = window.appState || {};
        const isSeries = media.type === 'series' || !!(media.seasons && media.seasons.length > 0) || (media.id && media.id.startsWith('mb-s-'));
        const list = isSeries ? (st.content?.series || []) : (st.content?.movies || []);
        return list.find(item => item && item.id !== media.id && cleanTitle(item.title) === curClean && getVariant(item) === targetVariant) || null;
      };
    }

    const origRenderAudio = window.renderAudioTrackOptions;
    if (typeof origRenderAudio === 'function') {
      window.renderAudioTrackOptions = function (media) {
        if (!media || media.type === 'liveTv') return origRenderAudio.apply(this, arguments);
        if (media.source === 'hdhub4u' || String(media.id || '').startsWith('hdhub-') || String(media.streamUrl || '').includes('/api/hdhub4u/')) {
          return origRenderAudio.apply(this, arguments);
        }
        const curVar = getVariant(media);
        const curLbl = curVar === 'bangla' ? 'Bangla dub' : (curVar === 'urdu' ? 'Urdu dub' : (curVar === 'hindi' ? 'Hindi dub' : 'Original audio'));
        const dyn = [curLbl];
        if (curVar !== 'hindi' && window.findPairedMedia(media, 'Hindi dub')) dyn.push('Hindi dub');
        if (curVar !== 'bangla' && window.findPairedMedia(media, 'Bangla dub')) dyn.push('Bangla dub');
        if (curVar !== 'urdu' && window.findPairedMedia(media, 'Urdu dub')) dyn.push('Urdu dub');
        if (curVar !== 'original' && window.findPairedMedia(media, 'Original audio')) dyn.push('Original audio');
        if (dyn.length > 1) {
          media.audioTracks = [...new Set(dyn)];
        } else {
          delete media.audioTracks;
        }
        return origRenderAudio.apply(this, arguments);
      };
    }
  }

  // 1d. FOBS Team Special Custom Subtitle Enforcement (shows ONLY uploaded "FOBS Team Special" subtitle)
  if (!window._fobsSpecialSubPatch) {
    window._fobsSpecialSubPatch = true;
    const origSetupSubs = window.setupSubtitlesForMedia;
    if (typeof origSetupSubs === 'function') {
      window.setupSubtitlesForMedia = async function (media) {
        const res = await origSetupSubs.apply(this, arguments);
        try {
          if (!media || media.type === 'liveTv') return res;
          const st = window.subtitleState;
          if (!st || !Array.isArray(st.availableTracks)) return res;
          const fobsOnly = st.availableTracks.filter(t => t && (t.isFobsSpecial || (t.isCustom && /fobs/i.test(t.label || t.language || ''))));
          if (fobsOnly.length > 0) {
            st.availableTracks = [fobsOnly[0]];
            if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
            if (st.currentTrackId !== fobsOnly[0].id && typeof window.selectSubtitleTrack === 'function') {
              await window.selectSubtitleTrack(fobsOnly[0].id);
            }
          }
        } catch (_) {}
        return res;
      };
    }
  }

  // 2. Legacy Force Update Popup ONLY for versions < 3.3.4
  if (vc >= 27 || vn === '3.3.4') {
    const m = document.getElementById('appUpdateModal');
    if (m) { m.classList.add('hidden'); m.style.setProperty('display', 'none', 'important'); }
    return;
  }

  function showLegacyForcePopup() {
    if (vc <= 0 || vc >= 27 || vn === '3.3.4') return;
    if (typeof window.openUpdateModal === 'function') {
      try { window.openUpdateModal(true); } catch (_) {}
    }
    const modal = document.getElementById('appUpdateModal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.style.setProperty('display', 'flex', 'important');
      modal.style.setProperty('z-index', '200000000', 'important');
      document.body.style.overflow = 'hidden';
    }
    const t = document.getElementById('updateModalTitle');
    if (t) t.textContent = 'প্রিয়, সত্যিই অনেক Sorry! ❤️✨';
    const d = document.getElementById('updateModalDesc');
    if (d) d.textContent = 'আগের ভার্সনগুলোর কিছু সমস্যার জন্য মন থেকে অনেক Sorry! 🥰 আপনার জন্য একদম মাখনের মতো ফাস্ট ও নতুন FOBS TV v3.3.4 নিয়ে এসেছি—দয়া করে আগের অ্যাপটি Uninstall করে নতুন v3.3.4 ইনস্টল করে নিন, সব সমস্যা একদম ঠিক হয়ে গেছে! 💖🎬';
    const pill = document.getElementById('updateBadgePill');
    if (pill) pill.textContent = 'v3.3.4 Ready';
    const tag = document.getElementById('latestVersionTag');
    if (tag) tag.textContent = 'v3.3.4';
    const sz = document.getElementById('updateFileSize');
    if (sz) sz.textContent = '8.55 MB';
    const sb = document.querySelector('#btnStartUpdate span');
    if (sb) sb.textContent = 'Download New APK (v3.3.4)';
    const bb = document.getElementById('btnBrowserDownload');
    if (bb) {
      bb.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i> Download v3.3.4';
      bb.href = 'https://fobstv.duckdns.org/download/apk';
    }
    document.querySelectorAll('#btnLaterUpdate, #btnSkipUpdate, .update-close-btn, .btn-update-later, .update-notes-box, #updateNotesList, .update-notes-title').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
    });
  }

  setTimeout(showLegacyForcePopup, 2000);
  setTimeout(showLegacyForcePopup, 9000);

  // 1q. Running Notice Comment Replies + Request Approval Popup + Video Report Reply Popup (OTA v3.5.6)
  if (window._fobsSocialSyncVer !== '3.5.6') {
    window._fobsSocialSyncVer = '3.5.6';
    const esc = (s) => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const getApi = () => {
      let b = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
      if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
      return b;
    };
    const getUserMeta = () => {
      let u = {};
      try { u = (typeof window.currentUser !== 'undefined' && window.currentUser) ? window.currentUser : JSON.parse(localStorage.getItem('fobs_user') || '{}'); } catch (_) {}
      let devId = '';
      try {
        devId = localStorage.getItem('fobs_device_id') || '';
        if (!devId) {
          devId = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
          localStorage.setItem('fobs_device_id', devId);
        }
      } catch (_) {}
      return {
        userId: u.id || u.googleId || '',
        googleId: u.googleId || u.id || 'guest',
        deviceId: devId,
        userName: u.name || 'Viewer',
        userEmail: u.email || ''
      };
    };

    // Upgrade Running Notice comments renderer to show Admin Replies on existing APKs
    const patchedLoadRunningNoticeComments = async function (noticeId) {
      const listEl = document.getElementById('noticeCommentsList');
      if (!listEl || !noticeId) return;
      try {
        const res = await fetch(`${getApi()}/api/running-notices/${encodeURIComponent(noticeId)}/comments?_t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const comments = (data && Array.isArray(data.comments)) ? data.comments : [];
        const countEl = document.getElementById('noticeCommentsCount');
        if (countEl) countEl.innerText = String(comments.length);
        if (window.activeRunningNoticeData) window.activeRunningNoticeData.commentsCount = comments.length;
        if (comments.length === 0) {
          listEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;text-align:center;padding:12px 0;">এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনি করুন!</div>';
          return;
        }
        listEl.innerHTML = comments.slice().reverse().map(c => {
          const repliesHtml = Array.isArray(c.replies) && c.replies.length > 0
            ? c.replies.map(r => `
                <div style="margin-top:6px;padding:6px 9px;border-radius:8px;background:rgba(0,242,254,0.1);border-left:2px solid #00f2fe;">
                  <div style="font-size:10.5px;color:#00f2fe;font-weight:700;">🛡️ ${esc(r.author || 'FOBS TV Admin')}</div>
                  <div style="font-size:12px;color:#f1f5f9;margin-top:2px;">${esc(r.text || '')}</div>
                </div>
              `).join('')
            : '';
          return `
            <div class="announcement-comment-item">
              <img class="announcement-comment-avatar" src="${esc(c.avatar || ('https://api.dicebear.com/7.x/bottts/svg?seed=' + encodeURIComponent(c.name || 'User')))}" alt="">
              <div class="announcement-comment-content">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <span class="announcement-comment-user">${esc(c.name || 'FOBS Member')}</span>
                  <span class="announcement-comment-time" style="font-size:10px;color:#64748b;">${c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}</span>
                </div>
                <div class="announcement-comment-text">${esc(c.text || '')}</div>
                ${repliesHtml}
              </div>
            </div>
          `;
        }).join('');
      } catch (_) {}
    };

    // Upgrade submitMediaRequest on existing APKs so every request reaches Admin Panel & tracks user ID/deviceId
    const patchedSubmitMediaRequest = async function (e) {
      if (e && e.preventDefault) e.preventDefault();
      const titleInput = document.getElementById('reqTitleInput');
      const yearInput = document.getElementById('reqYearInput');
      const title = titleInput ? titleInput.value.trim() : '';
      const year = yearInput ? yearInput.value.trim() : '';
      if (!title) {
        if (typeof window.showToast === 'function') window.showToast('⚠️ অনুগ্রহ করে মুভি বা সিরিজের নাম লিখুন');
        if (titleInput) titleInput.focus();
        return;
      }
      const meta = getUserMeta();
      const activePill = document.querySelector('.req-type-pill.active');
      const reqType = (activePill && (activePill.dataset.type || activePill.textContent.trim())) || 'Movie';
      try {
        const res = await fetch(`${getApi()}/api/requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            year,
            type: reqType,
            userId: meta.userId,
            googleId: meta.googleId,
            deviceId: meta.deviceId,
            userName: meta.userName,
            userEmail: meta.userEmail
          })
        });
        const data = await res.json().catch(() => null);
        if (data && data.request && data.request.id) {
          const prev = JSON.parse(localStorage.getItem('fobs_submitted_requests') || '[]');
          if (!prev.includes(data.request.id)) {
            prev.unshift(data.request.id);
            localStorage.setItem('fobs_submitted_requests', JSON.stringify(prev.slice(0, 50)));
          }
        }
      } catch (_) {}
      if (typeof window.showToast === 'function') window.showToast('🎉 ধন্যবাদ! আপনার রিকোয়েস্ট সফলভাবে জমা হয়েছে।');
      if (titleInput) titleInput.value = '';
      if (yearInput) yearInput.value = '';
      if (typeof window.closeMediaRequestModal === 'function') window.closeMediaRequestModal();
    };

    // Re-bind after app.js finishes parsing (app.js runs applyCachedLivePatch() at line 582 before defining lines 1420 & 17447!)
    const rebindSocialPatches = () => {
      if (!window.loadRunningNoticeComments || !window.loadRunningNoticeComments._fobs356) {
        window.loadRunningNoticeComments = patchedLoadRunningNoticeComments;
        window.loadRunningNoticeComments._fobs356 = true;
      }
      if (!window.submitMediaRequest || !window.submitMediaRequest._fobs356) {
        window.submitMediaRequest = patchedSubmitMediaRequest;
        window.submitMediaRequest._fobs356 = true;
      }
    };
    rebindSocialPatches();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', rebindSocialPatches);
    }
    setTimeout(rebindSocialPatches, 300);
    setTimeout(rebindSocialPatches, 1200);
    setTimeout(rebindSocialPatches, 2500);

    const showUserReplyPopup = (opts) => {
      const id = 'fobsUserReplyPopupOverlay';
      const old = document.getElementById(id);
      if (old) old.remove();
      const wrap = document.createElement('div');
      wrap.id = id;
      wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:2147483646;padding:18px;';
      wrap.innerHTML = `
        <div style="width:100%;max-width:380px;background:linear-gradient(145deg,#0f172a,#1e293b);border:1px solid rgba(0,242,254,0.35);border-radius:18px;padding:20px;color:#fff;box-shadow:0 20px 50px rgba(0,0,0,0.6);">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <span style="font-size:11px;font-weight:800;padding:3px 10px;border-radius:99px;background:rgba(0,242,254,0.16);color:#00f2fe;">${esc(opts.badge)}</span>
            <button id="fobsReplyPopClose" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">&times;</button>
          </div>
          <h3 style="margin:0 0 8px 0;font-size:17px;color:#fff;">${esc(opts.title)}</h3>
          <div style="font-size:13.5px;color:#e2e8f0;line-height:1.5;background:rgba(0,0,0,0.3);padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,0.08);margin-bottom:14px;">
            ${opts.bodyHtml}
          </div>
          <div style="display:flex;gap:10px;">
            ${opts.actionLabel ? `<button id="fobsReplyPopAction" style="flex:1;padding:10px;border-radius:10px;border:none;background:linear-gradient(135deg,#00f2fe,#4facfe);color:#06121e;font-weight:800;font-size:13px;cursor:pointer;">${esc(opts.actionLabel)}</button>` : ''}
            <button id="fobsReplyPopOk" style="flex:1;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#fff;font-weight:700;font-size:13px;cursor:pointer;">ঠিক আছে</button>
          </div>
        </div>
      `;
      document.body.appendChild(wrap);
      const close = () => { wrap.remove(); if (opts.onClose) opts.onClose(); };
      document.getElementById('fobsReplyPopClose').onclick = close;
      document.getElementById('fobsReplyPopOk').onclick = close;
      if (opts.actionLabel && document.getElementById('fobsReplyPopAction')) {
        document.getElementById('fobsReplyPopAction').onclick = () => {
          close();
          if (opts.onAction) opts.onAction();
        };
      }
    };

    const checkUserNotificationsAndUpdates = async () => {
      try {
        const meta = getUserMeta();
        const api = getApi();
        const reqIds = localStorage.getItem('fobs_submitted_requests') || '[]';
        const repIds = localStorage.getItem('fobs_submitted_reports') || '[]';
        const qBase = new URLSearchParams();
        if (meta.userId) qBase.append('userId', meta.userId);
        if (meta.googleId && meta.googleId !== 'guest') qBase.append('googleId', meta.googleId);
        if (meta.deviceId) qBase.append('deviceId', meta.deviceId);
        if (meta.userEmail) qBase.append('userEmail', meta.userEmail);
        if (meta.userName && meta.userName !== 'Viewer') qBase.append('userName', meta.userName);

        const reqParams = new URLSearchParams(qBase.toString());
        if (reqIds && reqIds !== '[]') reqParams.append('requestIds', reqIds);

        const repParams = new URLSearchParams(qBase.toString());
        if (repIds && repIds !== '[]') repParams.append('reportIds', repIds);

        const [reqRes, repRes] = await Promise.allSettled([
          fetch(`${api}/api/requests/my-updates?${reqParams.toString()}&_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()),
          fetch(`${api}/api/reports/unread-replies?${repParams.toString()}&_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json())
        ]);

        const reqUpdates = (reqRes.status === 'fulfilled' && Array.isArray(reqRes.value?.updates)) ? reqRes.value.updates : [];
        if (reqUpdates.length > 0) {
          const rItem = reqUpdates[0];
          const stLow = String(rItem.status || '').toLowerCase();
          if (stLow === 'pending' && rItem.fbWarningPending === true) {
            const ackWarn = () => {
              fetch(`${api}/api/requests/${encodeURIComponent(rItem.id)}/ack`, { method: 'POST' }).catch(() => {});
            };
            showUserReplyPopup({
              badge: '⚠️ FACEBOOK POST WARNING',
              title: 'ফেসবুক গ্রুপে রিকোয়েস্ট পোস্ট করুন!',
              bodyHtml: `<div><b>${esc(rItem.title)}</b> (${esc(rItem.type || 'Movie')})</div><div style="margin-top:8px;color:#fbbf24;font-size:12.5px;line-height:1.5;">আপনি রিকোয়েস্ট সাবমিট করেছেন, কিন্তু অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করেননি। অনুগ্রহ করে ২৪ ঘন্টার মধ্যে গ্রুপে পোস্ট করুন, নাহলে রিকোয়েস্টটি বাতিল (Reject) করা হবে।</div>`,
              actionLabel: 'এখানে ক্লিক করে ফেসবুকে পোস্ট করুন',
              onAction: () => {
                ackWarn();
                try { window.open('https://www.facebook.com/share/g/1VXrc1Hc9H/', '_blank'); } catch (_) { location.href = 'https://www.facebook.com/share/g/1VXrc1Hc9H/'; }
              },
              onClose: ackWarn
            });
            return;
          }
          const isAdded = stLow === 'added';
          showUserReplyPopup({
            badge: isAdded ? '✅ REQUEST ADDED' : '👍 REQUEST APPROVED',
            title: isAdded ? 'আপনার রিকোয়েস্ট করা কনটেন্ট যুক্ত হয়েছে!' : 'আপনার রিকোয়েস্ট অ্যাপ্রুভ করা হয়েছে!',
            bodyHtml: `<div><b>${esc(rItem.title)}</b> (${esc(rItem.type || 'Movie')})</div><div style="margin-top:6px;color:#34d399;font-size:12.5px;">${isAdded ? 'অ্যাপে এখনই সার্চ করে দেখতে পারবেন।' : 'খুব শীঘ্রই অ্যাপে আপলোড করা হবে।'}</div>`,
            actionLabel: 'সার্চ করে দেখুন',
            onAction: () => {
              const sInp = document.getElementById('searchInput');
              if (typeof window.switchMainTab === 'function') window.switchMainTab('search');
              if (sInp) {
                sInp.value = rItem.title;
                sInp.dispatchEvent(new Event('input', { bubbles: true }));
              }
            },
            onClose: () => {
              fetch(`${api}/api/requests/${encodeURIComponent(rItem.id)}/ack`, { method: 'POST' }).catch(() => {});
            }
          });
          return;
        }

        const repUnread = (repRes.status === 'fulfilled' && Array.isArray(repRes.value?.replies)) ? repRes.value.replies : [];
        if (repUnread.length > 0) {
          const rep = repUnread[0];
          const repId = rep._id || rep.id;
          showUserReplyPopup({
            badge: '💬 VIDEO REPORT REPLY',
            title: `রিপোর্ট আপডেট: ${rep.mediaTitle || 'Video'}`,
            bodyHtml: `<div style="font-size:12px;color:#fb7185;margin-bottom:6px;">আপনার রিপোর্ট: ${esc(rep.reason || 'Issue')}</div><div>🛡️ <b>${esc(rep.replyAdminName || 'Admin')}:</b> ${esc(rep.adminReply || '')}</div>`,
            onClose: () => {
              fetch(`${api}/api/reports/${encodeURIComponent(repId)}/ack-reply`, { method: 'POST' }).catch(() => {});
            }
          });
        }
      } catch (_) {}
    };

    setTimeout(checkUserNotificationsAndUpdates, 2800);
  }
})();

// HDHub4u TV Dynamic Multi-Quality, Lowest Default, Multi-Audio & Dynamic Download OTA (v3.7.7)
(function () {
  if (typeof window === 'undefined' || window._fobsHdhubOtaVer === '3.7.7') return;
  window._fobsHdhubOtaVer = '3.7.7';
  window._fobsBaseFns = window._fobsBaseFns || {};

  function isHdhubItem(m, u) {
    const s = String(u || m?.streamUrl || m?.directStreamUrl || (Array.isArray(m?.servers) ? m.servers[0]?.url : '') || '');
    return Boolean(m?.source === 'hdhub4u' || (m?.id && String(m.id).startsWith('hdhub-')) || s.includes('/api/hdhub4u/'));
  }

  function normRes(lv) {
    const sid = String(lv?.attrs?.['STABLE-VARIANT-ID'] || lv?.name || '');
    const sidM = sid.match(/\b(2160|1080|720|480|360)\b/);
    if (sidM) return parseInt(sidM[1], 10);
    const w = parseInt(lv?.width || 0, 10) || 0;
    const h = parseInt(lv?.height || 0, 10) || 0;
    if (w >= 3600 || h >= 2000) return 2160;
    if (w >= 1800 || h >= 1000) return 1080;
    if (w >= 1200 || h >= 680) return 720;
    if (w >= 800 || h >= 440) return 480;
    if (w >= 500 || h >= 320) return 360;
    return h || 360;
  }

  function applyApkOtaHooks() {
    if (typeof window.isHdhub4uMedia === 'function') return true;
    if (typeof window.playStreamUrl !== 'function') return false;

    const origPlayStreamUrl = window.playStreamUrl;
    if (!origPlayStreamUrl._hdhubV371) {
      window.playStreamUrl = async function (url) {
        if (url && typeof url === 'string' && url.startsWith('/api/')) {
          let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
          if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
          if (apiBase) {
            url = apiBase + url;
            arguments[0] = url;
          }
        }
        const u = String(url || '');
        const res = await origPlayStreamUrl.apply(this, arguments);
        if (u.includes('/api/hdhub4u/') && window.activeHlsPlayer && window.Hls) {
          const hls = window.activeHlsPlayer;
          const st = window.appState || {};
          try {
            hls.subtitleDisplay = false;
            hls.subtitleTrack = -1;
          } catch (_) {}
          const disableNativeSubs = () => {
            try {
              hls.subtitleDisplay = false;
              hls.subtitleTrack = -1;
              const vp = document.getElementById('mainVideoPlayer');
              if (vp && vp.textTracks) {
                for (let ti = 0; ti < vp.textTracks.length; ti++) {
                  vp.textTracks[ti].mode = 'disabled';
                }
              }
            } catch (_) {}
          };
          disableNativeSubs();
          if (!st.userExplicitQuality) {
            hls.startLevel = 0;
            hls.loadLevel = 0;
            hls.nextLevel = 0;
            hls.currentLevel = 0;
          }
          const syncHls = () => {
            disableNativeSubs();
            if (Array.isArray(hls.levels) && hls.levels.length > 0) {
              const seen = new Set();
              const qList = hls.levels.map((lv, idx) => ({
                resolution: normRes(lv),
                label: `${normRes(lv)}p`,
                hlsLevel: idx,
                url: u
              })).filter(x => { if (seen.has(x.resolution)) return false; seen.add(x.resolution); return true; })
                .sort((a, b) => a.resolution - b.resolution);
              st.availableQualities = qList;
              if (!st.userExplicitQuality && qList[0]) {
                hls.startLevel = qList[0].hlsLevel;
                hls.nextLevel = qList[0].hlsLevel;
                hls.loadLevel = qList[0].hlsLevel;
                hls.currentLevel = qList[0].hlsLevel;
                st.currentQuality = qList[0].label;
              }
              if (typeof window.renderDynamicQualityButtons === 'function') {
                window.renderDynamicQualityButtons(qList, st.currentQuality);
              }
            }
            if (Array.isArray(hls.audioTracks) && hls.audioTracks.length > 0) {
              const map = new Map();
              hls.audioTracks.forEach((t, idx) => {
                const nm = String(t.name || t.lang || `Audio ${idx + 1}`).replace(/\s*\(5\.1\)/gi, '').trim();
                const isSur = /5\.1/i.test(String(t.name || ''));
                const id = (t.id !== undefined) ? t.id : idx;
                const k = nm.toLowerCase();
                if (!map.has(k) || (map.get(k).isSur && !isSur)) {
                  map.set(k, { label: nm, lang: String(t.lang || '').toLowerCase(), trackId: id, isSur, default: !!t.default });
                }
              });
              st.hlsAudioOptions = Array.from(map.values());
              const hi = st.hlsAudioOptions.find(o => o.lang === 'hi' || /hindi/i.test(o.label));
              const chosen = (st.currentMedia?.isHindi && hi) ? hi : (st.hlsAudioOptions.find(o => o.default) || st.hlsAudioOptions[0]);
              if (chosen) {
                try { hls.audioTrack = chosen.trackId; } catch (_) {}
                st.currentAudioTrack = chosen.label;
              }
              if (typeof window.renderAudioTrackOptions === 'function' && st.currentMedia) {
                st.currentMedia._hdhubAudioTracks = st.hlsAudioOptions.map(o => o.label);
                window.renderAudioTrackOptions(st.currentMedia);
              }
            }
          };
          hls.on(window.Hls.Events.MANIFEST_PARSED, syncHls);
          hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, syncHls);
        }
        return res;
      };
      window.playStreamUrl._hdhubV371 = true;
    }

    const origSelectQ = window.selectVideoQuality;
    if (typeof origSelectQ === 'function' && !origSelectQ._hdhubV371) {
      window.selectVideoQuality = function (quality, isAuto) {
        const st = window.appState || {};
        if (window.activeHlsPlayer && Array.isArray(window.activeHlsPlayer.levels) && isHdhubItem(st.currentMedia)) {
          const targetQ = String(quality || '').toLowerCase();
          if (isAuto || targetQ === 'auto') {
            window.activeHlsPlayer.nextLevel = -1;
            window.activeHlsPlayer.loadLevel = -1;
            window.activeHlsPlayer.currentLevel = -1;
            st.currentQuality = 'Auto';
          } else {
            const tNum = parseInt(targetQ, 10) || 360;
            let bestIdx = 0, bestDiff = 99999;
            window.activeHlsPlayer.levels.forEach((lv, i) => {
              const d = Math.abs(normRes(lv) - tNum);
              if (d < bestDiff) { bestDiff = d; bestIdx = i; }
            });
            window.activeHlsPlayer.startLevel = bestIdx;
            window.activeHlsPlayer.nextLevel = bestIdx;
            window.activeHlsPlayer.loadLevel = bestIdx;
            window.activeHlsPlayer.currentLevel = bestIdx;
            st.currentQuality = `${tNum}p`;
            st.selectedQuality = `${tNum}p`;
            st.userExplicitQuality = true;
          }
          if (typeof window.renderDynamicQualityButtons === 'function' && st.availableQualities) {
            window.renderDynamicQualityButtons(st.availableQualities, st.currentQuality);
          }
          const ov = document.getElementById('qualitySheetOverlay');
          if (ov) { ov.classList.remove('open'); ov.style.setProperty('display', 'none', 'important'); }
          return;
        }
        return origSelectQ.apply(this, arguments);
      };
      window.selectVideoQuality._hdhubV371 = true;
    }

    const origSwitchAudio = window.switchAudioTrack;
    if (typeof origSwitchAudio === 'function' && !origSwitchAudio._hdhubV371) {
      window.switchAudioTrack = function (lang) {
        const st = window.appState || {};
        if (window.activeHlsPlayer && Array.isArray(window.activeHlsPlayer.audioTracks) && isHdhubItem(st.currentMedia)) {
          const cleanT = String(lang || '').replace(/\s*dub(bed)?|\s*audio/gi, '').trim().toLowerCase();
          const opts = st.hlsAudioOptions || [];
          const matched = opts.find(o => o.label.toLowerCase() === cleanT || o.label.toLowerCase().includes(cleanT));
          if (matched) {
            try { window.activeHlsPlayer.audioTrack = matched.trackId; } catch (_) {}
            st.currentAudioTrack = matched.label;
            const dt = document.getElementById('currentDubText');
            if (dt) dt.innerText = matched.label;
            document.querySelectorAll('#languageOptionsList .sheet-option-btn').forEach(b => b.classList.toggle('selected', b.innerText.toLowerCase().includes(matched.label.toLowerCase())));
            const vp = document.getElementById('mainVideoPlayer');
            if (vp) setTimeout(() => vp.play().catch(() => {}), 100);
            if (typeof window.showToast === 'function') window.showToast(`🔄 Audio switched to: ${matched.label} 🎧`);
            return;
          }
        }
        return origSwitchAudio.apply(this, arguments);
      };
      window.switchAudioTrack._hdhubV371 = true;
    }

    const origSetupSubsOta = window.setupSubtitlesForMedia;
    if (typeof origSetupSubsOta === 'function' && !origSetupSubsOta._hdhubV372) {
      window.setupSubtitlesForMedia = async function (media) {
        const res = await origSetupSubsOta.apply(this, arguments);
        try {
          if (!media || !isHdhubItem(media) || !window.subtitleState) return res;
          const mImdb = (String(media.imdbId || media.subjectId || media.id || '').match(/(tt\d+)/i) || [])[1];
          if (!mImdb) return res;
          const st = window.appState || {};
          const ep = st.currentEpisode;
          const isSer = media.type === 'series' || (media.seasons && media.seasons.length > 0);
          const seNum = isSer ? (st.currentSeason || ep?.season || 1) : 0;
          const epNum = isSer ? (ep?.episode ?? ep?.episodeNumber ?? 1) : 0;
          let apiBase = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
          if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
          const r = await fetch(`${apiBase}/api/hdhub4u/info?imdb=${encodeURIComponent(mImdb.toLowerCase())}&se=${seNum}&ep=${epNum}`);
          const d = r.ok ? await r.json() : null;
          const subs = Array.isArray(d?.subtitles) ? d.subtitles : [];
          subs.forEach((s, idx) => {
            const subUrl = s.url ? (s.url.startsWith('http') ? s.url : `${apiBase}${s.url}`) : '';
            if (!subUrl) return;
            const tid = `hdhub_esub_${s.code || 'en'}_${idx}`;
            if (!window.subtitleState.availableTracks.some(t => t.id === tid || t.url === subUrl)) {
              window.subtitleState.availableTracks.unshift({
                id: tid,
                language: s.name ? `${s.name} (HDHub4u ESub)` : 'English (HDHub4u ESub)',
                langCode: s.code === 'bn' ? 'bn' : (s.code === 'hi' ? 'hi' : 'en'),
                source: 'HDHub4u ESub',
                url: subUrl,
                format: 'vtt'
              });
            }
          });
          if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
          if (localStorage.getItem('fobs_subtitle_enabled') === 'false' && typeof window.selectSubtitleTrack === 'function') {
            window.selectSubtitleTrack('off');
          }
        } catch (_) {}
        return res;
      };
      window.setupSubtitlesForMedia._hdhubV372 = true;
    }

    const origSelectSubOta = window.selectSubtitleTrack;
    if (typeof origSelectSubOta === 'function' && !origSelectSubOta._hdhubV372) {
      window.selectSubtitleTrack = async function (trackId) {
        if (trackId === 'off') {
          try {
            if (window.activeHlsPlayer) {
              window.activeHlsPlayer.subtitleDisplay = false;
              window.activeHlsPlayer.subtitleTrack = -1;
            }
            const vp = document.getElementById('mainVideoPlayer');
            if (vp && vp.textTracks) {
              for (let ti = 0; ti < vp.textTracks.length; ti++) {
                vp.textTracks[ti].mode = 'disabled';
              }
            }
          } catch (_) {}
        }
        return origSelectSubOta.apply(this, arguments);
      };
      window.selectSubtitleTrack._hdhubV372 = true;
    }

    // HDHub4u Download Pipeline OTA Hooks (v3.7.3) for Installed APKs / TV / PC Apps
    function otaApiBase() {
      let base = (typeof window.getApiBaseUrl === 'function') ? window.getApiBaseUrl() : (window.API_BASE_URL || 'https://fobstv.mediascopeit.tech');
      if (/fobstv\.duckdns\.org/i.test(base)) base = 'https://fobstv.mediascopeit.tech';
      return base;
    }

    function otaExtractHdhub(m, epObj, urlStr) {
      let imdb = m?.imdbId || m?.hdhubMeta?.imdb || '';
      if (!imdb && m?.id) {
        const mm = String(m.id).match(/(tt\d{5,})/i);
        if (mm) imdb = mm[1];
      }
      const uStr = String(urlStr || m?.streamUrl || epObj?.streamUrl || (Array.isArray(m?.servers) ? m.servers[0]?.url : '') || '');
      let se = epObj?.seasonNumber ?? epObj?.season ?? 0;
      let ep = epObj?.episodeNumber ?? epObj?.episode ?? 0;
      let lang = window.appState?.hlsAudioLang || m?._hdhubLang || m?.hdhubMeta?.lang || '';
      try {
        if (uStr.includes('/api/hdhub4u/')) {
          const uo = new URL(uStr, 'https://fobstv.mediascopeit.tech');
          imdb = uo.searchParams.get('imdb') || imdb;
          if (!se && uo.searchParams.has('se')) se = parseInt(uo.searchParams.get('se'), 10) || 0;
          if (!ep && uo.searchParams.has('ep')) ep = parseInt(uo.searchParams.get('ep'), 10) || 0;
          if (!lang && uo.searchParams.has('lang')) lang = uo.searchParams.get('lang') || '';
        }
      } catch (_) {}
      if (!lang && m?.originalLanguage) {
        const ol = String(m.originalLanguage).toLowerCase();
        if (ol.includes('hindi') || ol === 'hi') lang = 'hi';
        else if (ol.includes('bengali') || ol.includes('bangla') || ol === 'bn') lang = 'bn';
        else if (ol.includes('english') || ol === 'en') lang = 'en';
      }
      return {
        imdb: imdb ? String(imdb).trim().toLowerCase() : '',
        se: parseInt(se, 10) || 0,
        ep: parseInt(ep, 10) || 0,
        lang: lang || 'hi'
      };
    }

    function otaFormatBytes(bytes, qNum) {
      if (bytes > 0) {
        const mb = bytes / (1024 * 1024);
        return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.max(1, Math.round(mb))} MB`;
      }
      return 'Calculating...';
    }

    function otaGetActiveQuality() {
      const activeTab = document.querySelector('#dlQualityTabs .dl-q-tab.active');
      if (activeTab) {
        const dq = activeTab.getAttribute('data-quality');
        if (dq) return dq;
      }
      return window._otaHdhubDlQuality || window.currentDownloadQuality || '720P';
    }

    // Override updateBatchSelectedSummary so Download CTA button & summary always match real selected HDHub4u quality & bytes
    if (typeof window.updateBatchSelectedSummary === 'function' && !window._fobsBaseFns.updateBatchSelectedSummary) {
      window._fobsBaseFns.updateBatchSelectedSummary = window.updateBatchSelectedSummary;
    }
    const baseUpdateSummary = window._fobsBaseFns.updateBatchSelectedSummary || window.updateBatchSelectedSummary;
    if (typeof baseUpdateSummary === 'function' && (!window.updateBatchSelectedSummary || window.updateBatchSelectedSummary._hdhubVer !== '3.7.8')) {
      window.updateBatchSelectedSummary = function () {
        const batchState = window.appState?._batchDownload;
        const media = batchState?.media || window.appState?.currentMedia;
        if (!media || !isHdhubItem(media)) {
          return baseUpdateSummary.apply(this, arguments);
        }
        const summaryEl = document.getElementById('dlSelectedSummary');
        const btnText = document.getElementById('btnStartDownloadText');
        const curQ = otaGetActiveQuality();
        if (!batchState) {
          if (btnText) btnText.innerText = `ডাউনলোড শুরু করুন (${curQ})`;
          return;
        }
        const count = batchState.selected ? batchState.selected.size : 0;
        let totalBytes = 0;
        if (batchState.selected && batchState.episodes) {
          batchState.selected.forEach(idx => {
            const ep = batchState.episodes[idx];
            if (ep && ep.realSizeBytes > 0) totalBytes += ep.realSizeBytes;
          });
        }
        const totalMb = Math.round(totalBytes / 1048576);
        const sizeFormatted = totalBytes > 0
          ? (totalMb >= 1024 ? `${(totalMb / 1024).toFixed(2)} GB` : `${Math.max(1, totalMb)} MB`)
          : 'Calculating...';
        if (summaryEl) {
          summaryEl.innerText = count === 0
            ? 'কোনো ফাইল নির্বাচিত নয়'
            : `${count} টি ${batchState.isSeries ? 'পর্ব' : 'মুভি'} নির্বাচিত (${sizeFormatted})`;
        }
        if (btnText) {
          btnText.innerText = count === 0
            ? 'ডাউনলোড শুরু করুন (০)'
            : `ডাউনলোড শুরু করুন (${curQ})${totalBytes > 0 ? ` - ${sizeFormatted}` : ''}`;
        }
      };
      window.updateBatchSelectedSummary._hdhubVer = '3.7.8';
    }

    // Override renderBatchEpisodesList for HDHub4u so old baked APKs NEVER call /api/moviebox/episodes-info or mismatch 480P/1080P sizes
    if (typeof window.renderBatchEpisodesList === 'function' && !window._fobsBaseFns.renderBatchEpisodesList) {
      window._fobsBaseFns.renderBatchEpisodesList = window.renderBatchEpisodesList;
    }
    const baseRenderBatchList = window._fobsBaseFns.renderBatchEpisodesList || window.renderBatchEpisodesList;
    if (typeof baseRenderBatchList === 'function' && (!window.renderBatchEpisodesList || window.renderBatchEpisodesList._hdhubVer !== '3.7.8')) {
      window.renderBatchEpisodesList = function (seasonNum) {
        const media = window.appState?.currentMedia;
        if (!media || !isHdhubItem(media)) {
          return baseRenderBatchList.apply(this, arguments);
        }
        const scrollList = document.getElementById('dlEpisodesScrollList');
        if (!scrollList) return;

        const isSeries = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0);
        const activeSe = isSeries ? (Number(seasonNum) || window.appState?.currentSeason || 1) : 0;

        let allEpisodes = [];
        if (isSeries) {
          if (typeof window.getActiveSeasonEpisodes === 'function' && (!seasonNum || Number(seasonNum) === Number(window.appState?.currentSeason || 1))) {
            allEpisodes = window.getActiveSeasonEpisodes(media) || [];
          }
          if ((!allEpisodes || !allEpisodes.length) && Array.isArray(media.seasons) && media.seasons.length > 0) {
            const targetSeason = media.seasons.find(s => Number(s.seasonNumber || s.season) === activeSe) || media.seasons[0];
            allEpisodes = targetSeason?.episodes || [];
          }
          if ((!allEpisodes || !allEpisodes.length) && Array.isArray(media.episodes)) {
            allEpisodes = media.episodes;
          }
        } else {
          allEpisodes = [{ episode: 1, isMovie: true, title: media.title, number: 1 }];
        }

        if (!allEpisodes || !allEpisodes.length) {
          scrollList.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 20px;">${isSeries ? 'এই সিজনে কোনো পর্ব পাওয়া যায়নি' : 'মুভি ফাইল পাওয়া যায়নি'}</div>`;
          return;
        }

        const curQ = otaGetActiveQuality();
        const qNum = parseInt(curQ, 10) || 720;
        const cachedEpArr = media._hdhubEpCache?.[activeSe] || (Array.isArray(media._episodesInfo) ? media._episodesInfo : null)
          || (!isSeries && Array.isArray(media._hdhubInfoCache?.qualities) ? [{ isMovie: true, episode: 1, qualities: media._hdhubInfoCache.qualities }] : null);

        const preparedEpisodes = allEpisodes.map((ep, origIdx) => {
          const epNum = ep ? (ep.episode ?? ep.episodeNumber ?? ep.number ?? (origIdx + 1)) : (origIdx + 1);
          const isMovieItem = ep.isMovie || !isSeries;
          const info = Array.isArray(cachedEpArr)
            ? (cachedEpArr.find(it => isMovieItem ? (it.isMovie || Number(it.episode) === 1 || Number(it.episode) === 0) : Number(it.episode) === Number(epNum)) || cachedEpArr[origIdx])
            : null;
          let match = null;
          if (info && Array.isArray(info.qualities) && info.qualities.length > 0) {
            match = info.qualities.find(q => Number(q.resolution) === qNum)
              || [...info.qualities].sort((a, b) => Math.abs((a.resolution || 720) - qNum) - Math.abs((b.resolution || 720) - qNum))[0];
          }
          const epCopy = { ...ep, _origIdx: origIdx };
          if (match) {
            const mRes = Number(match.resolution) || qNum;
            const rawTxt = (match.sizeText ? String(match.sizeText).replace(/^~/, '') : '') || otaFormatBytes(match.sizeBytes, mRes);
            epCopy.realQuality = `${mRes}P`;
            epCopy.realSizeBytes = match.sizeBytes || 0;
            epCopy.realSizeText = (mRes !== qNum) ? `${rawTxt} (${mRes}P)` : rawTxt;
          } else {
            epCopy.realQuality = curQ;
            epCopy.realSizeBytes = 0;
            epCopy.realSizeText = 'Calculating size...';
          }
          return epCopy;
        });

        const prevBatch = window.appState?._batchDownload;
        const preserveSel = Boolean(prevBatch && prevBatch._userTouched && prevBatch.media?.id === media.id && Number(prevBatch.season) === Number(activeSe) && prevBatch.selected);
        const selectedSet = preserveSel
          ? new Set([...prevBatch.selected].filter(i => i >= 0 && i < preparedEpisodes.length))
          : new Set(preparedEpisodes.map((_, i) => i));

        window.appState._batchDownload = {
          media,
          isSeries,
          season: activeSe,
          episodes: preparedEpisodes,
          selected: selectedSet,
          _userTouched: preserveSel
        };

        scrollList.innerHTML = preparedEpisodes.map((ep, idx) => {
          const isMovieItem = ep.isMovie || !isSeries;
          const epNum = ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1);
          const badgeText = isMovieItem ? 'MOVIE' : `EP ${epNum}`;
          const epTitle = isMovieItem ? media.title : (ep.title ? ep.title : `Episode ${epNum}`);
          const isSel = selectedSet.has(idx);
          return `
            <div class="dl-ep-item ${isSel ? 'selected' : ''}" id="dl_ep_item_${idx}" onclick="toggleBatchEpisode(${idx}, event)">
              <div class="dl-ep-left">
                <span class="dl-ep-badge">${badgeText}</span>
                <div class="dl-ep-title-wrap">
                  <div class="dl-ep-title">${epTitle}</div>
                  <div class="dl-ep-size" id="dl_ep_size_${idx}">${ep.realSizeText}</div>
                </div>
              </div>
              <label class="dl-ep-checkbox" onclick="event.stopPropagation()">
                <input type="checkbox" id="dl_ep_chk_${idx}" ${isSel ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleBatchEpisode(${idx}, event)">
                <span class="dl-checkbox-custom"><i class="fa-solid fa-check"></i></span>
              </label>
            </div>
          `;
        }).join('');

        const totalCountEl = document.getElementById('dlTotalEpsCount');
        if (totalCountEl) totalCountEl.innerText = preparedEpisodes.length;
        const selectAllChk = document.getElementById('dlSelectAllCheckbox');
        if (selectAllChk) selectAllChk.checked = (selectedSet.size === preparedEpisodes.length && preparedEpisodes.length > 0);
        if (typeof window.updateBatchSelectedSummary === 'function') window.updateBatchSelectedSummary();
        if (typeof window.fetchExactEpisodesSizes === 'function') window.fetchExactEpisodesSizes(media, activeSe);
      };
      window.renderBatchEpisodesList._hdhubVer = '3.7.8';
    }

    if (typeof window.switchBatchSeason === 'function' && !window._fobsBaseFns.switchBatchSeason) {
      window._fobsBaseFns.switchBatchSeason = window.switchBatchSeason;
    }
    const baseSwitchSeason = window._fobsBaseFns.switchBatchSeason || window.switchBatchSeason;
    if (typeof baseSwitchSeason === 'function' && (!window.switchBatchSeason || window.switchBatchSeason._hdhubVer !== '3.7.8')) {
      window.switchBatchSeason = function (seasonNum) {
        const media = window.appState?._batchDownload?.media || window.appState?.currentMedia;
        if (!media || !isHdhubItem(media)) {
          return baseSwitchSeason.apply(this, arguments);
        }
        document.querySelectorAll('#dlSeasonSelector .dl-season-btn').forEach(btn => {
          btn.classList.toggle('active', parseInt(btn.getAttribute('data-season'), 10) === Number(seasonNum));
        });
        window.renderBatchEpisodesList(seasonNum);
      };
      window.switchBatchSeason._hdhubVer = '3.7.8';
    }

    if (typeof window.switchBatchQuality === 'function' && !window._fobsBaseFns.switchBatchQuality) {
      window._fobsBaseFns.switchBatchQuality = window.switchBatchQuality;
    }
    const baseSwitchBatchQ = window._fobsBaseFns.switchBatchQuality || window.switchBatchQuality;
    if (typeof baseSwitchBatchQ === 'function' && (!window.switchBatchQuality || window.switchBatchQuality._hdhubVer !== '3.7.8')) {
      window.switchBatchQuality = function (quality) {
        const media = window.appState?._batchDownload?.media || window.appState?.currentMedia;
        if (!media || !isHdhubItem(media)) {
          return baseSwitchBatchQ.apply(this, arguments);
        }
        const chosenQ = (typeof quality === 'string' ? quality : quality?.getAttribute?.('data-quality')) || otaGetActiveQuality() || '720P';
        window._otaHdhubDlQuality = chosenQ;
        window.currentDownloadQuality = chosenQ;
        const qNum = parseInt(chosenQ, 10) || 720;

        document.querySelectorAll('#dlQualityTabs .dl-q-tab').forEach(tab => {
          tab.classList.toggle('active', tab.getAttribute('data-quality') === chosenQ);
        });

        const previewMeta = document.getElementById('dlPreviewMeta');
        if (previewMeta) {
          const isHindi = (String(media.title || '').toLowerCase().includes('hindi') || (window.appState?.currentAudioTrack && String(window.appState.currentAudioTrack).toLowerCase().includes('hindi')));
          const dubLabel = isHindi ? 'Hindi Dubbed' : (media.dubLanguage || 'Original Audio');
          const tagLabel = qNum >= 2160 ? '4K UHD' : (qNum >= 1080 ? 'Full HD' : (qNum >= 720 ? 'HD' : 'SD'));
          previewMeta.innerText = `${dubLabel} • ${chosenQ} ${tagLabel}`;
        }

        const bState = window.appState?._batchDownload;
        const activeSe = bState?.isSeries ? (bState.season || bState.activeSeason || window.appState?.currentSeason || 1) : 0;
        window.renderBatchEpisodesList(activeSe);
      };
      window.switchBatchQuality._hdhubVer = '3.7.8';
      window.selectDownloadQuality = window.switchBatchQuality;
    }

    if (typeof window.renderDownloadQualityTabs === 'function' && !window._fobsBaseFns.renderDownloadQualityTabs) {
      window._fobsBaseFns.renderDownloadQualityTabs = window.renderDownloadQualityTabs;
    }
    const baseRenderDlTabs = window._fobsBaseFns.renderDownloadQualityTabs || window.renderDownloadQualityTabs;
    if (typeof baseRenderDlTabs === 'function' && (!window.renderDownloadQualityTabs || window.renderDownloadQualityTabs._hdhubVer !== '3.7.8')) {
      window.renderDownloadQualityTabs = async function (media) {
        if (!media || !isHdhubItem(media)) {
          return baseRenderDlTabs.apply(this, arguments);
        }
        const tabsContainer = document.getElementById('dlQualityTabs');
        if (!tabsContainer) return;

        const seq = (window._hdhubTabFetchSeq = (window._hdhubTabFetchSeq || 0) + 1);
        if (window._hdhubQualitiesMediaId !== media.id) {
          if (window.appState) window.appState.availableQualities = [];
        }

        let avail = (window._hdhubQualitiesMediaId === media.id && Array.isArray(window.appState?.availableQualities) && window.appState.availableQualities.length > 0)
          ? [...window.appState.availableQualities]
          : (Array.isArray(media._hdhubInfoCache?.qualities) && media._hdhubInfoCache.qualities.length > 0 ? [...media._hdhubInfoCache.qualities] : []);

        const meta = otaExtractHdhub(media, window.appState?.currentEpisode);
        if (!avail.length && meta.imdb) {
          tabsContainer.innerHTML = `<span class="dl-q-tab active" style="opacity:0.85;pointer-events:none;"><i class="fa-solid fa-spinner fa-spin"></i> Detecting qualities...</span>`;
          try {
            const epArg = meta.se > 0 ? (meta.ep || 1) : 0;
            const r = await fetch(`${otaApiBase()}/api/hdhub4u/info?imdb=${encodeURIComponent(meta.imdb)}&se=${meta.se}&ep=${epArg}&_t=${Date.now()}`);
            if (r.ok) {
              const j = await r.json();
              if (seq !== window._hdhubTabFetchSeq) return;
              if (j.ok && Array.isArray(j.qualities) && j.qualities.length > 0) {
                avail = j.qualities;
                media._hdhubInfoCache = j;
                if (window.appState) window.appState.availableQualities = avail;
                window._hdhubQualitiesMediaId = media.id;
              }
            }
          } catch (_) {}
        }

        if (seq !== window._hdhubTabFetchSeq) return;
        const tabs = avail.length > 0
          ? [...avail].sort((a, b) => (a.resolution || 0) - (b.resolution || 0)).map(q => ({
              qKey: `${q.resolution}P`,
              res: q.resolution,
              badge: q.resolution >= 2160 ? '4K' : (q.resolution >= 1080 ? 'FHD' : (q.resolution >= 720 ? 'HD' : 'SD')),
              sizeLabel: (q.sizeText ? String(q.sizeText).replace(/^~/, '') : '') || otaFormatBytes(q.sizeBytes, q.resolution)
            }))
          : [
              { qKey: '720P', res: 720, badge: 'HD', sizeLabel: 'HD' },
              { qKey: '1080P', res: 1080, badge: 'FHD', sizeLabel: 'FHD' }
            ];

        if (!window._otaHdhubDlQuality || !tabs.some(t => t.qKey === window._otaHdhubDlQuality)) {
          window._otaHdhubDlQuality = tabs[0].qKey;
        }
        const curQ = window._otaHdhubDlQuality;
        window.currentDownloadQuality = curQ;
        tabsContainer.innerHTML = tabs.map(t => `
          <button type="button" class="dl-q-tab ${t.qKey === curQ ? 'active' : ''}" data-quality="${t.qKey}" onclick="switchBatchQuality('${t.qKey}')">
            <span class="dl-q-badge">${t.badge}</span> ${t.qKey} (${t.sizeLabel})
          </button>
        `).join('');
        try { if (typeof window.switchBatchQuality === 'function') window.switchBatchQuality(curQ); } catch (_) {}
      };
      window.renderDownloadQualityTabs._hdhubVer = '3.7.8';
    }

    if (typeof window.fetchExactEpisodesSizes === 'function' && !window._fobsBaseFns.fetchExactEpisodesSizes) {
      window._fobsBaseFns.fetchExactEpisodesSizes = window.fetchExactEpisodesSizes;
    }
    const baseFetchExactSizes = window._fobsBaseFns.fetchExactEpisodesSizes || window.fetchExactEpisodesSizes;
    if (typeof baseFetchExactSizes === 'function' && (!window.fetchExactEpisodesSizes || window.fetchExactEpisodesSizes._hdhubVer !== '3.7.8')) {
      window.fetchExactEpisodesSizes = async function (media, seasonNum) {
        if (!media || !isHdhubItem(media)) {
          return baseFetchExactSizes.apply(this, arguments);
        }
        const batchState = window.appState?._batchDownload;
        if (!batchState || !batchState.episodes || !batchState.episodes.length) return;
        const { imdb, se, ep: epDefault } = otaExtractHdhub(media, window.appState?.currentEpisode);
        if (!imdb) return;

        const seq = (window._hdhubSizeFetchSeq = (window._hdhubSizeFetchSeq || 0) + 1);
        const activeSe = batchState.isSeries ? (seasonNum || batchState.season || batchState.activeSeason || se || 1) : 0;

        media._hdhubEpCache = media._hdhubEpCache || {};
        let episodesArr = media._hdhubEpCache[activeSe] || null;

        if (!episodesArr) {
          batchState.episodes.forEach((_, idx) => {
            const el = document.getElementById(`dl_ep_size_${idx}`);
            if (el) el.innerText = 'Calculating size...';
          });
          try {
            if (batchState.isSeries && batchState.episodes.length > 1) {
              const epNums = batchState.episodes.map((e, i) => e.episode ?? e.episodeNumber ?? e.number ?? (i + 1));
              const r = await fetch(`${otaApiBase()}/api/hdhub4u/episodes-info?imdb=${encodeURIComponent(imdb)}&se=${activeSe}&eps=${encodeURIComponent(epNums.join(','))}&_t=${Date.now()}`);
              if (r.ok) {
                const j = await r.json();
                if (j.ok && Array.isArray(j.episodes)) {
                  episodesArr = j.episodes;
                } else if (j.ok && j.episodes && typeof j.episodes === 'object') {
                  episodesArr = Object.values(j.episodes);
                }
              }
            } else {
              const singleEp = batchState.isSeries ? (batchState.episodes[0].episode ?? batchState.episodes[0].episodeNumber ?? 1) : (epDefault || 0);
              const r = await fetch(`${otaApiBase()}/api/hdhub4u/info?imdb=${encodeURIComponent(imdb)}&se=${batchState.isSeries ? activeSe : 0}&ep=${singleEp}&_t=${Date.now()}`);
              if (r.ok) {
                const j = await r.json();
                if (j.ok && Array.isArray(j.qualities)) {
                  episodesArr = [{ isMovie: !batchState.isSeries, episode: singleEp, qualities: j.qualities }];
                }
              }
            }
            if (episodesArr && episodesArr.length > 0) {
              media._hdhubEpCache[activeSe] = episodesArr;
              media._episodesInfo = episodesArr;
              if (episodesArr[0]?.qualities?.length && window._hdhubQualitiesMediaId !== media.id) {
                if (window.appState) window.appState.availableQualities = episodesArr[0].qualities;
                window._hdhubQualitiesMediaId = media.id;
              }
            }
          } catch (err) {
            console.warn('[OTA HDHub4u Sizes]', err.message);
          }
        }

        if (seq !== window._hdhubSizeFetchSeq) return;
        if (!Array.isArray(episodesArr) || !episodesArr.length) return;

        const curResNow = parseInt(otaGetActiveQuality(), 10) || 720;
        batchState.episodes.forEach((epObj, idx) => {
          const epN = batchState.isSeries ? (epObj.episode ?? epObj.episodeNumber ?? epObj.number ?? (idx + 1)) : (epDefault || 0);
          const info = episodesArr.find(it =>
            batchState.isSeries
              ? (Number(it.episode) === Number(epN))
              : (it.isMovie || Number(it.episode) === 1 || Number(it.episode) === 0)
          ) || episodesArr[idx];

          if (info && Array.isArray(info.qualities) && info.qualities.length) {
            const match = info.qualities.find(q => Number(q.resolution) === Number(curResNow)) ||
              info.qualities.reduce((best, q) => Math.abs((q.resolution || 0) - curResNow) < Math.abs((best.resolution || 0) - curResNow) ? q : best, info.qualities[0]);
            if (match) {
              const mRes = Number(match.resolution) || curResNow;
              const rawTxt = (match.sizeText ? String(match.sizeText).replace(/^~/, '') : '') || otaFormatBytes(match.sizeBytes, mRes);
              epObj.realSizeBytes = match.sizeBytes || 0;
              epObj.realQuality = `${mRes}P`;
              epObj.realSizeText = (mRes !== curResNow) ? `${rawTxt} (${mRes}P)` : rawTxt;
              const el = document.getElementById(`dl_ep_size_${idx}`);
              if (el) el.innerText = epObj.realSizeText;
            }
          }
        });
        if (typeof window.updateBatchSelectedSummary === 'function') window.updateBatchSelectedSummary();
      };
      window.fetchExactEpisodesSizes._hdhubVer = '3.7.8';
    }

    if (typeof window.triggerDownload === 'function' && !window._fobsBaseFns.triggerDownload) {
      window._fobsBaseFns.triggerDownload = window.triggerDownload;
    }
    const baseTriggerDl = window._fobsBaseFns.triggerDownload || window.triggerDownload;
    if (typeof baseTriggerDl === 'function' && (!window.triggerDownload || window.triggerDownload._hdhubVer !== '3.7.8')) {
      window.triggerDownload = function () {
        const media = window.appState?.currentMedia;
        if (media && isHdhubItem(media)) {
          if (window._hdhubQualitiesMediaId !== media.id) {
            if (window.appState) window.appState.availableQualities = [];
            media._episodesInfo = null;
            window._otaHdhubDlQuality = null;
          } else {
            const avail = Array.isArray(window.appState?.availableQualities) ? [...window.appState.availableQualities].sort((a, b) => (a.resolution || 0) - (b.resolution || 0)) : [];
            window._otaHdhubDlQuality = avail.length > 0 ? `${avail[0].resolution}P` : null;
          }
        }
        const r = baseTriggerDl.apply(this, arguments);
        if (media && isHdhubItem(media)) {
          const bs = window.appState?._batchDownload;
          if (bs) bs.media = media;
          const isSer = media.type === 'series' || (media.episodes && media.episodes.length > 0) || (media.seasons && media.seasons.length > 0);
          try {
            window.renderBatchEpisodesList(isSer ? (bs?.season || window.appState?.currentSeason || 1) : 0);
            window.renderDownloadQualityTabs(media);
          } catch (_) {}
        }
        return r;
      };
      window.triggerDownload._hdhubVer = '3.7.8';
    }

    if (typeof window.confirmBatchDownload === 'function' && !window._fobsBaseFns.confirmBatchDownload) {
      window._fobsBaseFns.confirmBatchDownload = window.confirmBatchDownload;
    }
    const baseConfirmBatch = window._fobsBaseFns.confirmBatchDownload || window.confirmBatchDownload;
    if (typeof baseConfirmBatch === 'function' && (!window.confirmBatchDownload || window.confirmBatchDownload._hdhubVer !== '3.7.8')) {
      window.confirmBatchDownload = function () {
        const batchState = window.appState?._batchDownload;
        const media = batchState?.media || window.appState?.currentMedia;
        if (!media || !isHdhubItem(media)) {
          return baseConfirmBatch.apply(this, arguments);
        }
        if (!batchState || !batchState.selected || batchState.selected.size === 0) {
          if (typeof window.showToast === 'function') window.showToast('দয়া করে অন্তত একটি ফাইল নির্বাচন করুন');
          return;
        }
        const curQ = otaGetActiveQuality();
        const targetResNum = parseInt(curQ, 10) || 720;
        const hdhubMeta = otaExtractHdhub(media, window.appState?.currentEpisode);
        if (!hdhubMeta.imdb) {
          if (typeof window.showToast === 'function') window.showToast('ডাউনলোড লিংক পাওয়া যায়নি');
          return;
        }

        if (batchState.isSeries) {
          const selectedIndices = Array.from(batchState.selected).sort((a, b) => a - b);
          const seNum = batchState.season || batchState.activeSeason || window.appState?.currentSeason || hdhubMeta.se || 1;
          selectedIndices.forEach(idx => {
            const ep = batchState.episodes[idx];
            if (!ep) return;
            const epNum = ep.episode ?? ep.episodeNumber ?? ep.number ?? (idx + 1);
            const epTitle = `${media.title} - S${seNum} Ep ${epNum}`;
            const epPoster = ep.poster || ep.still || media.poster || 'assets/fobs_logo.png';
            const realBytes = Number(ep.realSizeBytes || 0);
            const realSize = (ep.realSizeText ? String(ep.realSizeText).replace(/^~/, '') : '') || otaFormatBytes(realBytes, targetResNum);
            const realQ = ep.realQuality || curQ;
            const dlQNum = parseInt(realQ, 10) || targetResNum;
            const safeTitleParam = encodeURIComponent((epTitle || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
            const downloadEndpointUrl = `/api/hdhub4u/download?imdb=${encodeURIComponent(hdhubMeta.imdb)}&se=${seNum}&ep=${epNum}&q=${dlQNum}&lang=${encodeURIComponent(hdhubMeta.lang || 'hi')}&title=${safeTitleParam}`;
            const taskId = `dl_${hdhubMeta.imdb}_s${seNum}_e${epNum}_${realQ}`;

            window.fobsDownloadQueue.enqueue({
              id: taskId,
              mediaId: media.id,
              title: epTitle,
              poster: epPoster,
              quality: realQ,
              resolution: dlQNum,
              season: seNum,
              episode: epNum,
              isSeries: true,
              url: downloadEndpointUrl,
              progress: 0,
              receivedBytes: 0,
              totalBytes: realBytes,
              sizeText: realSize,
              date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
              status: 'queued',
              statusText: 'Waiting in Queue (লাইনে অপেক্ষমাণ)',
              options: {
                isHdhub: true,
                hdhubImdb: hdhubMeta.imdb,
                hdhubLang: hdhubMeta.lang || 'hi',
                estimatedBytes: realBytes,
                seriesTitle: media.title,
                backdrop: media.backdrop || media.banner || media.cover || '',
                quality: realQ,
                resolution: dlQNum,
                poster: epPoster,
                mediaId: media.id,
                season: seNum,
                episode: epNum,
                isSeries: true
              }
            });
          });
          if (typeof window.closeDownloadOptionsModal === 'function') window.closeDownloadOptionsModal();
          if (typeof window.showToast === 'function') window.showToast(`📥 ${selectedIndices.length} টি পর্ব ডাউনলোডের সারিতে যুক্ত হয়েছে...`);
          if (typeof window.openDownloadsView === 'function') window.openDownloadsView();
          return;
        }

        // Single HDHub4u Movie
        const ep = batchState?.episodes?.[0];
        const movieTitle = media.title;
        const moviePoster = media.poster || 'assets/fobs_logo.png';
        const realBytes = Number(ep?.realSizeBytes || 0);
        const realSize = (ep?.realSizeText ? String(ep.realSizeText).replace(/^~/, '') : '') || otaFormatBytes(realBytes, targetResNum);
        const realQ = ep?.realQuality || curQ;
        const dlQNum = parseInt(realQ, 10) || targetResNum;
        const safeMovieTitle = encodeURIComponent((movieTitle || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
        const downloadEndpointUrl = `/api/hdhub4u/download?imdb=${encodeURIComponent(hdhubMeta.imdb)}&se=0&ep=0&q=${dlQNum}&lang=${encodeURIComponent(hdhubMeta.lang || 'hi')}&title=${safeMovieTitle}`;
        const taskId = `dl_${hdhubMeta.imdb}_movie_${realQ}`;

        window.fobsDownloadQueue.enqueue({
          id: taskId,
          mediaId: media.id,
          title: movieTitle,
          poster: moviePoster,
          quality: realQ,
          resolution: dlQNum,
          season: 0,
          episode: 0,
          isSeries: false,
          url: downloadEndpointUrl,
          progress: 0,
          receivedBytes: 0,
          totalBytes: realBytes,
          sizeText: realSize,
          date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          status: 'queued',
          statusText: 'Waiting in Queue (লাইনে অপেক্ষমাণ)',
          options: {
            isHdhub: true,
            hdhubImdb: hdhubMeta.imdb,
            hdhubLang: hdhubMeta.lang || 'hi',
            estimatedBytes: realBytes,
            quality: realQ,
            resolution: dlQNum,
            poster: moviePoster,
            mediaId: media.id,
            season: 0,
            episode: 0,
            isSeries: false
          }
        });
        if (typeof window.closeDownloadOptionsModal === 'function') window.closeDownloadOptionsModal();
        if (typeof window.showToast === 'function') window.showToast(`📥 "${movieTitle}" (${realQ}) ডাউনলোডের সারিতে যুক্ত হয়েছে`);
        if (typeof window.openDownloadsView === 'function') window.openDownloadsView();
      };
      window.confirmBatchDownload._hdhubVer = '3.7.8';
      window.confirmStartDownload = window.confirmBatchDownload;
    }

    // Override getStoredDownloadsList so legacy APKs never clamp item.totalBytes = item.receivedBytes mid-download
    if (typeof window.getStoredDownloadsList === 'function' && !window._fobsBaseFns.getStoredDownloadsList) {
      window._fobsBaseFns.getStoredDownloadsList = window.getStoredDownloadsList;
    }
    if (!window.getStoredDownloadsList || window.getStoredDownloadsList._hdhubVer !== '3.8.2') {
      window.getStoredDownloadsList = function () {
        try {
          const raw = localStorage.getItem('fobs_downloads') || '[]';
          const list = JSON.parse(raw);
          if (!Array.isArray(list)) return [];
          let modified = false;
          for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item) continue;
            const rec = Number(item.receivedBytes || 0);
            const tot = Number(item.totalBytes || 0);
            const isDone = item.status === 'Ready (Offline)' || item.downloaded === true;
            if (tot === 146800640 && rec > 146800640) {
              item.totalBytes = isDone ? rec : 0;
              const dMb = (rec / 1048576).toFixed(1);
              item.sizeText = isDone ? `${dMb} MB` : `${dMb} MB / ?`;
              modified = true;
            } else if (rec > 0 && tot > 0 && rec > tot) {
              item.totalBytes = isDone ? rec : Math.round(rec * 1.05);
              const dMb = (rec / 1048576).toFixed(1);
              const tMb = (item.totalBytes / 1048576).toFixed(1);
              item.sizeText = isDone ? `${tMb} MB` : `${dMb} MB / ${tMb} MB`;
              modified = true;
            }
          }
          if (modified) {
            try { localStorage.setItem('fobs_downloads', JSON.stringify(list)); } catch (_) {}
          }
          return list;
        } catch (_) { return []; }
      };
      window.getStoredDownloadsList._hdhubVer = '3.8.2';
    }

    // Never let Java progress callback reset totalBytes=0 or drop progress back to 1% during chunked downloads
    if (typeof window.onNativeDownloadProgress === 'function' && !window._fobsBaseFns.onNativeDownloadProgress) {
      window._fobsBaseFns.onNativeDownloadProgress = window.onNativeDownloadProgress;
    }
    if (!window.onNativeDownloadProgress || window.onNativeDownloadProgress._hdhubVer !== '3.8.2') {
      window.onNativeDownloadProgress = function (id, percent, downloadedBytes, totalBytes) {
        try {
          const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
          if (item && item.status !== 'paused' && !item.paused) {
            const serverTot = Number(totalBytes) || 0;
            const knownTot = serverTot > 0 ? serverTot : Number(item.totalBytes || item.options?.estimatedBytes || 0);
            const safeBytes = Math.max(Number(downloadedBytes) || 0, Number(item.receivedBytes || 0));
            const safePct = serverTot > 0
              ? Math.min(99, Math.max(1, Number(percent) || 1))
              : (knownTot > 0 && safeBytes > 0 ? Math.min(99, Math.max(1, Math.round((safeBytes / knownTot) * 100))) : Math.max(Number(item.progress || 1), Number(percent) || 1));
            const downMb = (safeBytes / 1048576).toFixed(1);
            const totMb = knownTot > 0 ? (knownTot / 1048576).toFixed(1) : '?';
            const sizeText = `${downMb} MB / ${totMb} MB`;
            item.progress = safePct;
            item.receivedBytes = safeBytes;
            if (knownTot > 0) item.totalBytes = knownTot;
            item.status = 'downloading';
            item.statusText = `Downloading... ${safePct}%`;
            item.sizeText = sizeText;
            item._lastActivity = Date.now();
            localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
            if (typeof window.updateDownloadProgress === 'function') window.updateDownloadProgress(id, safePct, sizeText);
            if (typeof window._updateFolderProgressOta === 'function') window._updateFolderProgressOta(id, safeBytes, knownTot);
            return;
          }
        } catch (_) {}
        if (window._fobsBaseFns.onNativeDownloadProgress) {
          return window._fobsBaseFns.onNativeDownloadProgress.apply(this, arguments);
        }
      };
      window.onNativeDownloadProgress._hdhubVer = '3.8.2';
    }

    // Intercept downloadMedia for HDHub4u URLs so old baked APKs NEVER wrap /api/hdhub4u/download inside /api/download?url=...
    if (typeof window.downloadMedia === 'function' && !window._fobsBaseFns.downloadMedia) {
      window._fobsBaseFns.downloadMedia = window.downloadMedia;
    }
    const baseDlMediaHdhub = window._fobsBaseFns.downloadMedia || window.downloadMedia;
    if (typeof baseDlMediaHdhub === 'function' && (!window.downloadMedia || window.downloadMedia._hdhubVer !== '3.8.2')) {
      window.downloadMedia = function (url, title, options = {}, resumeExistingId = null) {
        const uStr = String(url || '');
        if (!uStr.includes('/api/hdhub4u/download') && !options?.isHdhub) {
          return baseDlMediaHdhub.apply(this, arguments);
        }
        const apiBase = otaApiBase();
        const absUrl = uStr.startsWith('http') ? uStr : `${apiBase}${uStr.startsWith('/') ? '' : '/'}${uStr}`;

        if (window.AndroidApp && typeof window.AndroidApp.startNativeDownload === 'function') {
          const quality = options.quality || '720P';
          const qNum = options.resolution || parseInt(quality, 10) || 720;
          const poster = options.poster || 'assets/fobs_logo.png';
          const mediaId = options.mediaId || '';
          const season = options.season || 0;
          const episode = options.episode || 0;
          const isSeries = !!options.isSeries;
          const downloadId = resumeExistingId || `dl_${options.hdhubImdb || mediaId || 'hdhub'}_${season}_${episode}_${quality}`;
          const cleanT = String(title || '').replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
          const imdbParam = options.hdhubImdb || ((String(mediaId || '').match(/(tt\d{5,12})/i) || [])[1] || '');
          const hdhubEnRel = imdbParam ? `/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(imdbParam)}&se=${season}&ep=${episode}&lang=en` : '';
          const bnSubUrl = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${season}&episode=${episode}&subjectId=${encodeURIComponent(imdbParam || mediaId || '')}${imdbParam ? `&imdb=${encodeURIComponent(imdbParam)}` : ''}${hdhubEnRel ? `&url=${encodeURIComponent(hdhubEnRel)}` : ''}&type=${isSeries ? 'series' : 'movie'}&lang=bn`;
          const enSubUrl = imdbParam
            ? `${apiBase}${hdhubEnRel}`
            : `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${season}&episode=${episode}&type=${isSeries ? 'series' : 'movie'}&lang=en`;
          // Pre-warm AI Bangla subtitle cache while MP4 downloads so Java saves AI BSub instantly upon completion
          try { fetch(`${bnSubUrl}&json=1`).catch(() => {}); } catch (_) {}

          let downloads = [];
          try { downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]'); } catch (_) {}
          let currentItem = downloads.find(d => d && d.id === downloadId);
          const knownTotal = Number(options.estimatedBytes || currentItem?.totalBytes || 0);
          if (!currentItem) {
            currentItem = {
              id: downloadId, mediaId, title, poster, quality, resolution: qNum,
              season, episode, isSeries, url: absUrl,
              progress: 1, receivedBytes: 0, totalBytes: knownTotal,
              sizeText: knownTotal > 0 ? `0 MB / ${(knownTotal / 1048576).toFixed(1)} MB` : 'Connecting...',
              date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
              status: 'downloading', statusText: 'Connecting...', options
            };
            downloads.unshift(currentItem);
          } else {
            currentItem.url = absUrl;
            currentItem.status = 'downloading';
            if (knownTotal > 0 && !(currentItem.totalBytes > 0)) currentItem.totalBytes = knownTotal;
            currentItem.statusText = currentItem.receivedBytes > 0 ? `Resuming (${currentItem.progress || 1}%)...` : 'Connecting...';
            currentItem.paused = false;
            currentItem.failed = false;
          }
          currentItem._lastActivity = Date.now();
          try { localStorage.setItem('fobs_downloads', JSON.stringify(downloads)); } catch (_) {}
          if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
          if (typeof window.showToast === 'function') {
            window.showToast(resumeExistingId ? `▶️ ডাউনলোড আবার শুরু হয়েছে: "${title}"` : `📥 অফলাইন ডাউনলোড শুরু হয়েছে: "${title}" (${quality})`);
          }
          window.AndroidApp.startNativeDownload(
            downloadId, absUrl, title || 'Video', poster, quality,
            season, episode, isSeries, bnSubUrl, enSubUrl, JSON.stringify(currentItem)
          );
          if (!(currentItem.totalBytes > 0) && imdbParam) {
            fetch(`${apiBase}/api/hdhub4u/info?imdb=${encodeURIComponent(imdbParam)}&se=${season}&ep=${episode}&_t=${Date.now()}`)
              .then(r => r.ok ? r.json() : null)
              .then(j => {
                if (!j || !j.ok || !Array.isArray(j.qualities)) return;
                const m = j.qualities.find(q => Number(q.resolution) === Number(qNum))
                  || j.qualities.reduce((b, q) => Math.abs((q.resolution || 0) - qNum) < Math.abs((b.resolution || 0) - qNum) ? q : b, j.qualities[0]);
                if (m && m.sizeBytes > 0) {
                  const dlList = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
                  const hit = dlList.find(d => d && d.id === downloadId);
                  if (hit && !(hit.totalBytes > 0)) {
                    hit.totalBytes = Number(m.sizeBytes);
                    localStorage.setItem('fobs_downloads', JSON.stringify(dlList));
                  }
                }
              }).catch(() => {});
          }
          try {
            window._hdhubDlTickers = window._hdhubDlTickers || {};
            if (window._hdhubDlTickers[downloadId]) clearInterval(window._hdhubDlTickers[downloadId]);
            const dlStartedAt = Date.now();
            let maxSeenBytes = Number(currentItem.receivedBytes || 0);
            window._hdhubDlTickers[downloadId] = setInterval(() => {
              try {
                const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
                const it = list.find(d => d && d.id === downloadId);
                if (!it || it.status !== 'downloading' || it.paused) {
                  clearInterval(window._hdhubDlTickers[downloadId]);
                  delete window._hdhubDlTickers[downloadId];
                  return;
                }
                if (window.AndroidApp && typeof window.AndroidApp.isLocalFileReady === 'function' && window.AndroidApp.isLocalFileReady(downloadId)) {
                  if (!it._readyDetectedAt) it._readyDetectedAt = Date.now();
                  // Give Java worker 10s to finish saving .bn.vtt & .en.vtt and fire official notifyComplete() before fallback
                  if (Date.now() - it._readyDetectedAt > 10000) {
                    clearInterval(window._hdhubDlTickers[downloadId]);
                    delete window._hdhubDlTickers[downloadId];
                    if (typeof window.onNativeDownloadComplete === 'function') window.onNativeDownloadComplete(downloadId);
                    return;
                  }
                  localStorage.setItem('fobs_downloads', JSON.stringify(list));
                  return;
                }
                let partBytes = 0;
                if (window.AndroidApp && typeof window.AndroidApp.getLocalFileSize === 'function') {
                  partBytes = Number(window.AndroidApp.getLocalFileSize(downloadId)) || 0;
                }
                if (partBytes > maxSeenBytes) maxSeenBytes = partBytes;
                const trackedBytes = Math.max(partBytes, maxSeenBytes);
                const estBytes = Number(it.totalBytes || options.estimatedBytes || knownTotal || 0);
                let pct = estBytes > 0 && trackedBytes > 0 ? Math.min(99, Math.max(1, Math.round((trackedBytes / estBytes) * 100))) : (trackedBytes > 0 ? Math.max(5, Number(it.progress || 5)) : 1);
                if (it.progress > pct && trackedBytes >= (it.receivedBytes || 0)) pct = it.progress;
                const downMb = (trackedBytes / 1048576).toFixed(1);
                const totMb = estBytes > 0 ? (estBytes / 1048576).toFixed(1) : '?';
                const secs = Math.max(1, Math.round((Date.now() - dlStartedAt) / 1000));
                it._lastActivity = Date.now();
                if (trackedBytes > 0) {
                  it.receivedBytes = trackedBytes;
                  it.progress = pct;
                  it.sizeText = `${downMb} MB / ${totMb} MB`;
                  it.statusText = estBytes > 0 ? `Downloading... ${pct}%` : `Downloading... ${downMb} MB`;
                } else {
                  it.statusText = `Connecting... (${secs}s)`;
                }
                localStorage.setItem('fobs_downloads', JSON.stringify(list));

                const barEl = document.getElementById(`dl_progress_${downloadId}`);
                if (barEl && trackedBytes > 0) barEl.style.width = `${pct}%`;
                const stEl = document.getElementById(`dl_status_${downloadId}`);
                if (stEl) {
                  stEl.style.color = '#00f2fe';
                  stEl.innerHTML = trackedBytes > 0
                    ? `<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;margin-right:4px;"></i> <span>Downloading... ${pct}% (${downMb} MB / ${totMb} MB)</span>`
                    : `<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;margin-right:4px;"></i> <span>Connecting... (${secs}s)</span>`;
                }
                if (typeof window._updateFolderProgressOta === 'function') {
                  window._updateFolderProgressOta(downloadId, trackedBytes, estBytes);
                }
              } catch (_) {}
            }, 1000);
          } catch (_) {}
          return;
        }

        // Old PC / Web fallback: clear estimated totalBytes so chunked MP4 completion check doesn't fail at 99%
        try {
          const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const dItem = downloads.find(d => d && (d.id === resumeExistingId || d.url === url || d.url === absUrl));
          if (dItem) {
            dItem.totalBytes = 0;
            localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
          }
        } catch (_) {}
        return baseDlMediaHdhub.call(this, absUrl, title, options, resumeExistingId);
      };
      window.downloadMedia._hdhubVer = '3.8.2';
    }

    // Override onNativeDownloadComplete so completed episodes report true file size, deduplicate, and cleanly trigger next episode
    if (typeof window.onNativeDownloadComplete === 'function' && !window._fobsBaseFns.onNativeDownloadComplete) {
      window._fobsBaseFns.onNativeDownloadComplete = window.onNativeDownloadComplete;
    }
    if (!window.onNativeDownloadComplete || window.onNativeDownloadComplete._hdhubVer !== '3.8.2') {
      window.onNativeDownloadComplete = function (id) {
        let alreadyDone = false;
        try {
          if (window._hdhubDlTickers && window._hdhubDlTickers[id]) {
            clearInterval(window._hdhubDlTickers[id]);
            delete window._hdhubDlTickers[id];
          }
          if (window._hdhubNativeTrackers && window._hdhubNativeTrackers[id]) {
            clearInterval(window._hdhubNativeTrackers[id]);
            delete window._hdhubNativeTrackers[id];
          }
          const downloads = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = downloads.find(d => d && (d.id === id || String(id).includes(d.id)));
          if (item) {
            if (item.status === 'Ready (Offline)' && item.downloaded === true) {
              alreadyDone = true;
            } else {
              if (window.AndroidApp && typeof window.AndroidApp.getLocalFileSize === 'function') {
                const finalSz = Number(window.AndroidApp.getLocalFileSize(id)) || 0;
                if (finalSz > 102400) {
                  item.receivedBytes = finalSz;
                  item.totalBytes = finalSz;
                  item.sizeText = finalSz >= 1073741824 ? `${(finalSz / 1073741824).toFixed(2)} GB` : `${(finalSz / 1048576).toFixed(1)} MB`;
                }
              }
              item.progress = 100;
              item.status = 'Ready (Offline)';
              item.downloaded = true;
              item.isReady = true;
              item.statusText = 'Downloaded • Ready to Watch (অফলাইন)';
              localStorage.setItem('fobs_downloads', JSON.stringify(downloads));
            }
          }
        } catch (_) {}
        if (alreadyDone) return;
        if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
        if (typeof window.showToast === 'function') window.showToast('🎬 ডাউনলোড সম্পন্ন হয়েছে! অফলাইনে প্লে করতে ক্লিক করুন');
        if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
          setTimeout(() => window.fobsDownloadQueue.processNext(), 450);
        }
      };
      window.onNativeDownloadComplete._hdhubVer = '3.8.2';
    }

    // Completely override fobsDownloadQueue.processNext so Episode 2, 3, 4...16 ALWAYS run reliably with stale-lock recovery
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function' && window.fobsDownloadQueue._hdhubLockVer !== '3.9.42') {
      window.fobsDownloadQueue.processNext = async function () {
        try {
          const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          let changed = false;
          const now = Date.now();
          // Recover any stale 'downloading' items that stalled without activity so the rest of the queue never deadlocks
          for (const d of list) {
            if (!d || d.status !== 'downloading' || d.paused) continue;
            const isHdhub = String(d.url || '').includes('/api/hdhub4u/') || String(d.mediaId || '').startsWith('hdhub-') || d.options?.isHdhub;
            const staleMs = isHdhub ? 300000 : 45000;
            if (now - (d._lastActivity || 0) >= staleMs) {
              const rCount = Number(d._staleRecoveries || 0);
              if (rCount < 2) {
                d._staleRecoveries = rCount + 1;
                d.status = 'queued';
                d.statusText = `Re-queued (${d._staleRecoveries}/2)...`;
              } else {
                d.status = 'failed';
                d.failed = true;
                d.statusText = 'Stalled • Tap Retry';
              }
              changed = true;
            }
          }
          if (changed) {
            try { localStorage.setItem('fobs_downloads', JSON.stringify(list)); } catch (_) {}
            if (typeof window.renderDownloadsList === 'function') window.renderDownloadsList();
          }

          const activeTasks = window.activeDownloadTasks || {};
          const isJsActive = Object.values(activeTasks).some(t => t && t.isDownloading && !t.isPaused);
          const activeItem = list.find(d => {
            if (!d || d.status !== 'downloading' || d.paused) return false;
            const isHdhub = String(d.url || '').includes('/api/hdhub4u/') || String(d.mediaId || '').startsWith('hdhub-') || d.options?.isHdhub;
            return (now - (d._lastActivity || 0) < (isHdhub ? 300000 : 45000));
          });
          if (isJsActive || activeItem) return;

          if (this.isProcessing && (now - (this._lastProcessStart || 0) < 12000)) return;
          const nextQueued = list.find(d => d && d.status === 'queued');
          if (!nextQueued) {
            this.isProcessing = false;
            return;
          }
          this.isProcessing = true;
          this._lastProcessStart = now;
          const nextOpts = {
            ...(nextQueued.options || {}),
            estimatedBytes: Number(nextQueued.totalBytes || nextQueued.options?.estimatedBytes || 0)
          };
          await window.downloadMedia(nextQueued.url, nextQueued.title, nextOpts, nextQueued.id);
        } catch (e) {
          console.warn('Queue processNext error:', e);
        } finally {
          this.isProcessing = false;
        }
      };
      window.fobsDownloadQueue._hdhubLockVer = '3.9.42';
      window.fobsDownloadQueue._hdhubLockPatched = true;

      if (!window._fobsDlQueueWatchdog3942) {
        window._fobsDlQueueWatchdog3942 = setInterval(() => {
          try {
            if (!window.fobsDownloadQueue || typeof window.fobsDownloadQueue.processNext !== 'function') return;
            const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
            if (list.some(d => d && (d.status === 'queued' || (d.status === 'downloading' && !d.paused && Date.now() - (d._lastActivity || 0) >= 45000)))) {
              window.fobsDownloadQueue.processNext();
            }
          } catch (_) {}
        }, 5000);
      }
    }

    // Ensure offline playback fetches AI Bangla BSub even when ESub (.en.vtt) is already saved locally
    if (typeof window.playDownloadedMedia === 'function' && !window._fobsBaseFns.playDownloadedMedia) {
      window._fobsBaseFns.playDownloadedMedia = window.playDownloadedMedia;
    }
    const basePlayOffline = window._fobsBaseFns.playDownloadedMedia || window.playDownloadedMedia;
    if (false && typeof basePlayOffline === 'function' && (!window.playDownloadedMedia || window.playDownloadedMedia._hdhubVer !== '3.8.2')) {
      window.playDownloadedMedia = async function (id) {
        const res = await basePlayOffline.apply(this, arguments);
        try {
          setTimeout(async () => {
            const subState = window.subtitleState;
            if (!subState || !Array.isArray(subState.availableTracks)) return;
            // Filter out 1-line dummy placeholders if old baked code loaded them
            subState.availableTracks = subState.availableTracks.filter(t => {
              if (t.langCode !== 'bn' || !Array.isArray(t.rawCues)) return true;
              if (t.rawCues.length <= 2 && /বাংলা সাবটাইটেল|তৈরি হচ্ছে|পাওয়া যায়নি/i.test(t.rawCues.map(c => c.text).join(' '))) {
                return false;
              }
              return true;
            });
            const hasRealBn = subState.availableTracks.some(t => t.langCode === 'bn' && Array.isArray(t.rawCues) && t.rawCues.length > 2);
            if (hasRealBn) return;

            const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
            const item = list.find(d => d && String(d.id) === String(id));
            if (!item) return;
            const apiBase = otaApiBase();
            const cleanT = String(item.title || '').replace(/\s*-\s*S\d+\s*Ep\s*\d+.*/i, '').replace(/\[.*?\]|\(.*?\)/g, '').trim();
            const sNum = item.season || item.options?.season || 0;
            const eNum = item.episode || item.options?.episode || 0;
            const imdbParam = item.options?.hdhubImdb || ((String(item.mediaId || id || '').match(/(tt\d{5,12})/i) || [])[1] || '');
            const subId = item.mediaId || item.options?.subjectId || imdbParam || '';
            const isSer = !!(item.isSeries || sNum || eNum);
            const hdhubEnRel = imdbParam ? `/api/hdhub4u/subtitle.vtt?imdb=${encodeURIComponent(imdbParam)}&se=${sNum}&ep=${eNum}&lang=en` : '';
            const u = `${apiBase}/api/subtitles/download?title=${encodeURIComponent(cleanT)}&season=${sNum}&episode=${eNum}&subjectId=${encodeURIComponent(subId)}${imdbParam ? `&imdb=${encodeURIComponent(imdbParam)}` : ''}${hdhubEnRel ? `&url=${encodeURIComponent(hdhubEnRel)}` : ''}&type=${isSer ? 'series' : 'movie'}&lang=bn&json=1`;

            const r = await fetch(u);
            if (!r.ok) return;
            const j = await r.json().catch(() => null);
            const bnVtt = j?.vtt || '';
            if (!bnVtt || !bnVtt.includes('-->')) return;
            if (typeof window.parseSubtitleTextToCues !== 'function') return;
            const bnCues = window.parseSubtitleTextToCues(bnVtt);
            if (!bnCues.length || (bnCues.length <= 2 && /বাংলা সাবটাইটেল|তৈরি হচ্ছে/i.test(bnCues.map(c => c.text).join(' ')))) return;

            if (window.AndroidApp && typeof window.AndroidApp.saveLocalSubtitle === 'function') {
              try { window.AndroidApp.saveLocalSubtitle(id, 'bn', bnVtt); } catch (_) {}
            }
            subState.availableTracks = [
              { id: 'offline_bn', language: 'Bangla (বাংলা AI)', langCode: 'bn', source: 'Offline Storage', rawCues: bnCues },
              ...subState.availableTracks.filter(t => t.id !== 'offline_bn')
            ];
            if (typeof window.renderSubtitleLists === 'function') window.renderSubtitleLists();
            if (typeof window.selectSubtitleTrack === 'function') {
              window.selectSubtitleTrack('offline_bn');
              if (typeof window.showToast === 'function') window.showToast('💬 AI বাংলা সাবটাইটেল যুক্ত হয়েছে!');
            }
          }, 350);
        } catch (_) {}
        return res;
      };
      window.playDownloadedMedia._hdhubVer = '3.8.1';
    }

    // Route resume/retry through window.downloadMedia so HDHub4u URLs & estimatedBytes stay intact on old APKs
    if (typeof window.resumeDownload === 'function' && !window._fobsBaseFns.resumeDownload) {
      window._fobsBaseFns.resumeDownload = window.resumeDownload;
    }
    const baseResumeDl = window._fobsBaseFns.resumeDownload || window.resumeDownload;
    if (typeof baseResumeDl === 'function' && (!window.resumeDownload || window.resumeDownload._hdhubVer !== '3.8.1')) {
      window.resumeDownload = function (id, e) {
        if (e) { try { e.stopPropagation(); e.preventDefault(); } catch (_) {} }
        try {
          const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = list.find(d => d && (String(d.id) === String(id)));
          if (item && (String(item.url || '').includes('/api/hdhub4u/') || item.options?.isHdhub || String(item.mediaId || '').startsWith('hdhub-'))) {
            item.status = 'downloading'; item.paused = false; item.failed = false; item._lastActivity = Date.now();
            localStorage.setItem('fobs_downloads', JSON.stringify(list));
            return window.downloadMedia(item.url, item.title, { ...(item.options || {}), estimatedBytes: Number(item.totalBytes || item.options?.estimatedBytes || 0) }, id);
          }
        } catch (_) {}
        return baseResumeDl.apply(this, arguments);
      };
      window.resumeDownload._hdhubVer = '3.8.1';
    }

    if (typeof window.retryDownload === 'function' && !window._fobsBaseFns.retryDownload) {
      window._fobsBaseFns.retryDownload = window.retryDownload;
    }
    const baseRetryDl = window._fobsBaseFns.retryDownload || window.retryDownload;
    if (typeof baseRetryDl === 'function' && (!window.retryDownload || window.retryDownload._hdhubVer !== '3.8.1')) {
      window.retryDownload = function (id, e) {
        if (e) { try { e.stopPropagation(); e.preventDefault(); } catch (_) {} }
        try {
          const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]');
          const item = list.find(d => d && (String(d.id) === String(id)));
          if (item && (String(item.url || '').includes('/api/hdhub4u/') || item.options?.isHdhub || String(item.mediaId || '').startsWith('hdhub-'))) {
            item.status = 'downloading'; item.paused = false; item.failed = false; item._lastActivity = Date.now();
            localStorage.setItem('fobs_downloads', JSON.stringify(list));
            return window.downloadMedia(item.url, item.title, { ...(item.options || {}), estimatedBytes: Number(item.totalBytes || item.options?.estimatedBytes || 0) }, id);
          }
        } catch (_) {}
        return baseRetryDl.apply(this, arguments);
      };
      window.retryDownload._hdhubVer = '3.8.1';
    }

    return true;
  }

  if (!applyApkOtaHooks()) {
    if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', applyApkOtaHooks);
    let _tries = 0;
    const _tm = setInterval(() => {
      _tries++;
      if (applyApkOtaHooks() || _tries >= 40) clearInterval(_tm);
    }, 250);
  }
})();

// Dynamic Landscape Series Folder Grouping & Unified Progress Engine for Downloads Page (OTA v3.8.2)
(function () {
  if (typeof window === 'undefined' || window._fobsDlFolderOtaVer === '3.8.2') return;
  window._fobsDlFolderOtaVer = '3.8.2';

  function injectDlFolderStyles() {
    if (typeof document === 'undefined') return;
    let st = document.getElementById('fobsDlFolderStyles');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fobsDlFolderStyles';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = `
      .fobs-dl-folder-card {
        grid-column: 1 / -1 !important;
        width: 100% !important;
        box-sizing: border-box !important;
        display: grid !important;
        grid-template-columns: 118px minmax(0, 1fr) !important;
        align-items: center !important;
        gap: 10px 12px !important;
        background: linear-gradient(135deg, rgba(0, 242, 254, 0.1), rgba(17, 24, 39, 0.94)) !important;
        border: 1px solid rgba(0, 242, 254, 0.3) !important;
        border-radius: 14px !important;
        padding: 12px !important;
        margin-bottom: 12px !important;
        cursor: pointer !important;
        position: relative !important;
        transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease !important;
      }
      .fobs-dl-folder-card:hover,
      .fobs-dl-folder-card:focus-visible,
      .fobs-dl-folder-card.tv-focused {
        border-color: rgba(0, 242, 254, 0.7) !important;
        background: linear-gradient(135deg, rgba(0, 242, 254, 0.16), rgba(22, 30, 48, 0.96)) !important;
        transform: translateY(-1px) !important;
        outline: none !important;
      }
      .fobs-dl-folder-thumb {
        position: relative !important;
        width: 118px !important;
        height: 68px !important;
        border-radius: 10px !important;
        overflow: hidden !important;
        flex-shrink: 0 !important;
        background: #171b26 !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
      }
      .fobs-dl-folder-thumb img { width: 100% !important; height: 100% !important; object-fit: cover !important; display: block !important; }
      .fobs-dl-folder-ep-pill {
        position: absolute !important; right: 4px !important; bottom: 4px !important;
        background: rgba(8, 12, 22, 0.88) !important; color: #00f2fe !important;
        border: 1px solid rgba(0, 242, 254, 0.45) !important; border-radius: 5px !important;
        padding: 2px 6px !important; font-size: 9.5px !important; font-weight: 800 !important;
        display: inline-flex !important; align-items: center !important; gap: 4px !important;
      }
      .fobs-dl-folder-info { min-width: 0 !important; display: flex !important; flex-direction: column !important; gap: 4px !important; }
      .fobs-dl-folder-title-row { display: flex !important; align-items: center !important; gap: 6px !important; min-width: 0 !important; }
      .fobs-dl-folder-title { font-size: 14.5px !important; font-weight: 800 !important; color: #fff !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; flex: 1 !important; min-width: 0 !important; }
      .fobs-dl-folder-tag { font-size: 9.5px !important; font-weight: 800 !important; background: rgba(0, 242, 254, 0.14) !important; color: #00f2fe !important; border: 1px solid rgba(0, 242, 254, 0.35) !important; padding: 2px 6px !important; border-radius: 5px !important; flex-shrink: 0 !important; }
      .fobs-dl-folder-meta { font-size: 11px !important; color: #94a3b8 !important; display: flex !important; align-items: center !important; gap: 6px !important; flex-wrap: wrap !important; line-height: 1.3 !important; }
      .fobs-dl-folder-actions { grid-column: 1 / -1 !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; padding-top: 9px !important; border-top: 1px solid rgba(255, 255, 255, 0.08) !important; }
      .fobs-dl-folder-open-btn { flex: 1 !important; justify-content: center !important; background: rgba(0, 242, 254, 0.16) !important; border: 1px solid rgba(0, 242, 254, 0.42) !important; color: #00f2fe !important; font-size: 12.5px !important; font-weight: 700 !important; padding: 8px 12px !important; border-radius: 9px !important; cursor: pointer !important; display: inline-flex !important; align-items: center !important; gap: 6px !important; }
      .fobs-dl-folder-del-btn { background: rgba(255, 255, 255, 0.06) !important; border: 1px solid rgba(255, 255, 255, 0.12) !important; color: #ef4444 !important; font-size: 12.5px !important; padding: 8px 12px !important; border-radius: 9px !important; cursor: pointer !important; flex-shrink: 0 !important; }
      .fobs-dl-folder-topbar { grid-column: 1 / -1 !important; width: 100% !important; box-sizing: border-box !important; display: flex !important; align-items: center !important; gap: 10px !important; flex-wrap: nowrap !important; background: rgba(0, 242, 254, 0.08) !important; border: 1px solid rgba(0, 242, 254, 0.25) !important; border-radius: 12px !important; padding: 10px 12px !important; margin-bottom: 12px !important; }
      .fobs-dl-season-pills { grid-column: 1 / -1 !important; display: flex !important; align-items: center !important; gap: 8px !important; flex-wrap: wrap !important; margin-bottom: 12px !important; }
      @media (min-width: 768px) {
        .fobs-dl-folder-card { display: flex !important; padding: 16px 22px !important; gap: 20px !important; border-radius: 18px !important; }
        .fobs-dl-folder-thumb { width: 176px !important; height: 99px !important; border-radius: 12px !important; }
        .fobs-dl-folder-info { flex: 1 !important; }
        .fobs-dl-folder-title { font-size: 19px !important; flex: 0 1 auto !important; }
        .fobs-dl-folder-meta { font-size: 13.5px !important; }
        .fobs-dl-folder-actions { grid-column: auto !important; border-top: none !important; padding-top: 0 !important; flex-shrink: 0 !important; }
        .fobs-dl-folder-open-btn { flex: initial !important; font-size: 13.5px !important; padding: 10px 16px !important; }
        .fobs-dl-folder-del-btn { font-size: 13.5px !important; padding: 10px 13px !important; }
      }
    `;
  }

  function escOta(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeIdOta(s) { return String(s || '').replace(/[^a-zA-Z0-9_-]/g, '_'); }
  function cleanTitleOta(t) {
    return String(t || '')
      .replace(/\s*[-–:]\s*S\d+\s*(?:Ep|Episode)?\s*\d+.*$/i, '')
      .replace(/\s*[-–:]\s*(?:Ep|Episode)\.?\s*\d+.*$/i, '')
      .replace(/\s+S\d+\s*[-–]\s*Episode\s*\d+.*$/i, '')
      .trim() || String(t || 'Series');
  }
  function fmtBytesOta(bytes) {
    if (!bytes || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`;
  }

  function getSeriesMetaOta(item) {
    if (!item) return null;
    const opt = item.options || {};
    const mId = String(item.mediaId || opt.mediaId || '');
    const titleStr = String(item.title || '');
    const isSer = Boolean(
      item.isSeries || opt.isSeries || item.season || item.episode || opt.season || opt.episode ||
      /^(?:mb|hdhub|kmdl)-s-/i.test(mId) ||
      /(?:^|\s|[-–:])(?:S\d+\s*Ep?\s*\d+|Ep(?:isode)?\.?\s*\d+)\b/i.test(titleStr)
    );
    if (!isSer) return null;

    let matched = null;
    try {
      const list = window.appState?.content?.series || [];
      matched = list.find(s =>
        (mId && String(s.id) === mId) ||
        (opt.hdhubImdb && s.imdbId && String(s.imdbId).toLowerCase() === String(opt.hdhubImdb).toLowerCase()) ||
        (opt.subjectId && s.subjectId && String(s.subjectId) === String(opt.subjectId))
      ) || null;
    } catch (_) {}

    const seriesTitle = opt.seriesTitle || matched?.title || cleanTitleOta(titleStr);
    const seriesKey = mId ||
      (opt.hdhubImdb ? `imdb:${String(opt.hdhubImdb).toLowerCase()}` : '') ||
      (opt.subjectId ? `mb:${opt.subjectId}` : '') ||
      `title:${seriesTitle.toLowerCase()}`;
    const seM = titleStr.match(/\bS(\d+)\b/i);
    const epM = titleStr.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
    return {
      seriesKey,
      safeKey: safeIdOta(seriesKey),
      seriesTitle,
      backdrop: opt.backdrop || matched?.backdrop || matched?.banner || item.poster || matched?.poster || 'assets/fobs_logo.png',
      poster: matched?.poster || item.poster || 'assets/fobs_logo.png',
      season: parseInt(item.season || opt.season || (seM ? seM[1] : 1), 10) || 1,
      episode: parseInt(item.episode || opt.episode || (epM ? epM[1] : 0), 10) || 0
    };
  }

  function groupDownloadsOta(downloads) {
    const groupsMap = new Map();
    downloads.forEach((item, idx) => {
      const meta = getSeriesMetaOta(item);
      if (!meta) return;
      if (!groupsMap.has(meta.seriesKey)) {
        groupsMap.set(meta.seriesKey, {
          isFolder: true, seriesKey: meta.seriesKey, safeKey: meta.safeKey,
          seriesTitle: meta.seriesTitle, backdrop: meta.backdrop, poster: meta.poster,
          items: [], firstIndex: idx
        });
      }
      const g = groupsMap.get(meta.seriesKey);
      if ((!g.backdrop || g.backdrop === 'assets/fobs_logo.png') && meta.backdrop) g.backdrop = meta.backdrop;
      g.items.push({ item, season: meta.season, episode: meta.episode });
    });

    const emitted = new Set();
    const entries = [];
    downloads.forEach(item => {
      const meta = getSeriesMetaOta(item);
      if (meta && groupsMap.has(meta.seriesKey)) {
        const g = groupsMap.get(meta.seriesKey);
        if (g.items.length > 1) {
          if (!emitted.has(meta.seriesKey)) {
            emitted.add(meta.seriesKey);
            g.sortedItems = [...g.items].sort((a, b) => ((a.season * 10000) + a.episode) - ((b.season * 10000) + b.episode)).map(x => x.item);
            entries.push(g);
          }
          return;
        }
      }
      entries.push({ isFolder: false, item });
    });
    return { entries, groupsMap };
  }

  function computeFolderStatsOta(items) {
    let readyCount = 0, queuedCount = 0, pausedCount = 0, failedCount = 0, downloadingItem = null;
    let sumTotal = 0, sumReceived = 0, sumPct = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      const isP = it.status === 'paused' || !!it.paused;
      const isF = it.status === 'failed' || !!it.failed;
      const isQ = it.status === 'queued';
      const isR = !isP && !isF && !isQ && (it.status === 'Ready (Offline)' || (it.progress === 100 && it.downloaded === true));

      const itemTotal = Number(it.totalBytes || it.options?.estimatedBytes || (isR ? it.receivedBytes : 0) || 0);
      const itemRec = isR ? Math.max(itemTotal, Number(it.receivedBytes || 0)) : Math.max(0, Number(it.receivedBytes || 0));
      if (itemTotal > 0) sumTotal += itemTotal;
      if (itemRec > 0) sumReceived += Math.min(itemTotal > 0 ? itemTotal : itemRec, itemRec);

      if (isR) { readyCount++; sumPct += 100; }
      else if (isQ) queuedCount++;
      else if (isP) { pausedCount++; sumPct += (Number(it.progress) || 0); }
      else if (isF) failedCount++;
      else { if (!downloadingItem) downloadingItem = it; sumPct += Math.max(1, Number(it.progress) || 1); }
    }
    const allDone = items.length > 0 && readyCount === items.length;
    let aggPct = 0;
    if (allDone) aggPct = 100;
    else if (sumTotal > 0 && sumReceived > 0) aggPct = Math.min(99, Math.max(1, Math.round((sumReceived / sumTotal) * 100)));
    else if (items.length > 0) aggPct = Math.min(99, Math.round(sumPct / items.length));

    return { readyCount, queuedCount, pausedCount, failedCount, downloadingItem, sumTotal, sumReceived, aggPct, totalCount: items.length };
  }

  window._updateFolderProgressOta = function (id, overrideBytes = 0, overrideTotal = 0) {
    try {
      const cards = document.querySelectorAll('.fobs-dl-folder-card[data-folder-eps], .fobs-dl-folder-topbar[data-folder-eps]');
      if (!cards.length) return;
      const list = JSON.parse(localStorage.getItem('fobs_downloads') || '[]') || [];
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const epIds = (card.getAttribute('data-folder-eps') || '').split('|').filter(Boolean);
        if (!epIds.includes(String(id))) continue;

        const folderItems = epIds.map(eid => {
          const found = list.find(d => d && String(d.id) === String(eid));
          if (!found) return null;
          if (String(found.id) === String(id)) {
            return {
              ...found,
              receivedBytes: overrideBytes > 0 ? Math.max(overrideBytes, Number(found.receivedBytes || 0)) : found.receivedBytes,
              totalBytes: overrideTotal > 0 ? overrideTotal : (found.totalBytes || found.options?.estimatedBytes || 0)
            };
          }
          return found;
        }).filter(Boolean);

        const st = computeFolderStatsOta(folderItems);
        const sk = card.getAttribute('data-folder-safekey');
        const fBar = sk ? document.getElementById(`dl_folder_progress_${sk}`) : null;
        const fTxt = sk ? document.getElementById(`dl_folder_status_${sk}`) : null;
        if (fBar) {
          fBar.style.width = `${Math.max(3, st.aggPct)}%`;
          fBar.style.background = st.downloadingItem ? '#00f2fe' : (st.failedCount ? '#ef4444' : '#f59e0b');
        }
        if (fTxt) {
          const fmt = (b) => b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${(b / 1048576).toFixed(1)} MB`;
          const szStr = st.sumTotal > 0 ? `${fmt(st.sumReceived)} / ${fmt(st.sumTotal)}` : (st.sumReceived > 0 ? fmt(st.sumReceived) : '');
          if (st.downloadingItem) {
            fTxt.style.color = '#00f2fe';
            fTxt.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Downloading (${st.readyCount}/${st.totalCount}) • ${st.aggPct}%${szStr ? ` (${szStr})` : ''}</span>`;
          } else if (st.readyCount === st.totalCount && st.totalCount > 0) {
            fTxt.style.color = '#22c55e';
            fTxt.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span>${st.readyCount} Episodes Ready (Offline)</span>`;
          } else if (st.failedCount > 0) {
            fTxt.style.color = '#ef4444';
            fTxt.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <span>${st.readyCount}/${st.totalCount} Ready • ${st.failedCount} Failed</span>`;
          } else {
            fTxt.style.color = '#f59e0b';
            fTxt.innerHTML = `<i class="fa-solid fa-clock"></i> <span>${st.readyCount}/${st.totalCount} Ready • ${st.aggPct}%${szStr ? ` (${szStr})` : ''}</span>`;
          }
        }
      }
    } catch (_) {}
  };

  function renderEpisodeCardOta(item, isLarge) {
    const isPaused = item.status === 'paused' || !!item.paused;
    const isFailed = item.status === 'failed' || !!item.failed;
    const isQueued = item.status === 'queued';
    const isReady = !isPaused && !isFailed && !isQueued && (item.status === 'Ready (Offline)' || (item.progress === 100 && item.downloaded === true));
    const isDownloading = !isReady && !isPaused && !isFailed && !isQueued;

    let liveRec = Number(item.receivedBytes || 0);
    if (isDownloading && window.AndroidApp && typeof window.AndroidApp.getLocalFileSize === 'function') {
      try { liveRec = Math.max(liveRec, Number(window.AndroidApp.getLocalFileSize(item.id)) || 0); } catch (_) {}
    }
    const liveTot = Number(item.totalBytes || item.options?.estimatedBytes || 0);
    const livePct = isReady ? 100 : (isQueued ? 0 : (liveTot > 0 && liveRec > 0 ? Math.min(99, Math.max(1, Math.round((liveRec * 100) / liveTot))) : Math.min(99, Math.max(1, Number(item.progress || 1)))));
    const fmtMb = (b) => b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${(b / 1048576).toFixed(1)} MB`;

    let statusColor = '#00f2fe', statusIcon = 'fa-solid fa-spinner fa-spin', statusText = item.statusText || 'Downloading...';
    if (isReady) {
      statusColor = '#22c55e'; statusIcon = 'fa-solid fa-circle-check'; statusText = 'Ready (Offline)';
    } else if (isQueued) {
      statusColor = '#f59e0b'; statusIcon = 'fa-solid fa-clock'; statusText = item.statusText || 'Waiting in Queue (লাইনে অপেক্ষমাণ)';
    } else if (isPaused) {
      statusColor = '#f59e0b'; statusIcon = 'fa-solid fa-circle-pause'; statusText = `Paused (${livePct}%)${liveRec > 0 && liveTot > 0 ? ` • ${fmtMb(liveRec)} / ${fmtMb(liveTot)}` : ''}`;
    } else if (isFailed) {
      statusColor = '#ef4444'; statusIcon = 'fa-solid fa-triangle-exclamation'; statusText = item.statusText || 'Download Failed • Tap Retry';
    } else if (liveRec > 0) {
      statusText = `Downloading... ${livePct}% (${fmtMb(liveRec)} / ${liveTot > 0 ? fmtMb(liveTot) : '?'})`;
    }

    const sizeInfo = isReady
      ? (liveTot > 0 || liveRec > 0 ? ` • ${fmtMb(liveTot || liveRec)}` : (item.sizeText ? ` • ${item.sizeText}` : ''))
      : (liveTot > 0 ? ` • ${fmtMb(liveTot)}` : (item.sizeText ? ` • ${item.sizeText}` : ''));
    const qStyle = (typeof window.getQualityBadgeStyle === 'function')
      ? window.getQualityBadgeStyle(item.quality || '720P')
      : { pixel: item.quality || '720P', bg: 'rgba(0,242,254,0.15)', color: '#00f2fe', border: '1px solid rgba(0,242,254,0.4)' };
    let epNum = item.episode || item.options?.episode;
    const seNum = item.season || item.options?.season;
    if (!epNum && item.title) {
      const m = item.title.match(/(?:ep(?:isode)?\.?\s*|e)(\d+)/i);
      if (m) epNum = parseInt(m[1], 10);
    }
    const epBadge = (item.isSeries || epNum)
      ? `<span style="font-size:${isLarge ? '12px' : '10.5px'};font-weight:700;background:rgba(168,85,247,0.18);color:#c084fc;border:1px solid rgba(168,85,247,0.5);padding:2px 8px;border-radius:5px;">${(seNum && epNum) ? `S${seNum} Ep ${epNum}` : `Ep ${epNum || 1}`}</span>`
      : '';

    const btnPad = isLarge ? '9px 16px' : '7px 12px', btnFont = isLarge ? '13.5px' : '12px';
    const iconBtnPad = isLarge ? '9px 12px' : '6px 8px', iconBtnFont = isLarge ? '13px' : '11px';
    const safeEncId = escOta(item.id);
    let actionButtonsHtml = '';
    if (isReady) {
      actionButtonsHtml = `
        <button onclick="playDownloadedMedia('${safeEncId}')" style="background:rgba(0,210,106,0.2);border:1px solid rgba(0,210,106,0.4);color:#00d26a;font-size:${btnFont};font-weight:700;padding:${btnPad};border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-play"></i><span>Play</span></button>
        <button onclick="deleteDownload('${safeEncId}', event)" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#ef4444;font-size:${iconBtnFont};padding:${iconBtnPad};border-radius:8px;cursor:pointer;"><i class="fa-solid fa-trash-can"></i></button>`;
    } else if (isQueued) {
      actionButtonsHtml = `
        <button onclick="resumeDownload('${safeEncId}', event)" style="background:rgba(0,242,254,0.2);border:1px solid rgba(0,242,254,0.4);color:#00f2fe;font-size:${btnFont};font-weight:700;padding:${btnPad};border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-bolt"></i><span>Start</span></button>
        <button onclick="deleteDownload('${safeEncId}', event)" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#ef4444;font-size:${iconBtnFont};padding:${iconBtnPad};border-radius:8px;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>`;
    } else if (isDownloading) {
      actionButtonsHtml = `
        <button onclick="pauseDownload('${safeEncId}', event)" style="background:rgba(245,158,11,0.2);border:1px solid rgba(245,158,11,0.4);color:#f59e0b;font-size:${btnFont};font-weight:700;padding:${btnPad};border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-pause"></i><span>Pause</span></button>
        <button onclick="deleteDownload('${safeEncId}', event)" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#ef4444;font-size:${iconBtnFont};padding:${iconBtnPad};border-radius:8px;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>`;
    } else if (isPaused) {
      actionButtonsHtml = `
        <button onclick="resumeDownload('${safeEncId}', event)" style="background:rgba(0,242,254,0.2);border:1px solid rgba(0,242,254,0.4);color:#00f2fe;font-size:${btnFont};font-weight:700;padding:${btnPad};border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-play"></i><span>Resume</span></button>
        <button onclick="deleteDownload('${safeEncId}', event)" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#ef4444;font-size:${iconBtnFont};padding:${iconBtnPad};border-radius:8px;cursor:pointer;"><i class="fa-solid fa-trash-can"></i></button>`;
    } else {
      actionButtonsHtml = `
        <button onclick="retryDownload('${safeEncId}', event)" style="background:rgba(239,68,68,0.2);border:1px solid rgba(239,68,68,0.4);color:#ef4444;font-size:${btnFont};font-weight:700;padding:${btnPad};border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-rotate-right"></i><span>Retry</span></button>
        <button onclick="deleteDownload('${safeEncId}', event)" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#ef4444;font-size:${iconBtnFont};padding:${iconBtnPad};border-radius:8px;cursor:pointer;"><i class="fa-solid fa-trash-can"></i></button>`;
    }

    const clickAction = isReady ? `onclick="playDownloadedMedia('${safeEncId}')"` : (isQueued || isPaused ? `onclick="resumeDownload('${safeEncId}', event)"` : (isFailed ? `onclick="retryDownload('${safeEncId}', event)"` : ''));
    const barColor = isFailed ? '#ef4444' : (isPaused || isQueued ? '#f59e0b' : (isReady ? '#22c55e' : '#00f2fe'));

    return `
    <div class="mb-dl-card" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:${isLarge ? '16px 20px' : '12px'};display:flex;align-items:center;gap:14px;margin-bottom:12px;">
      <div class="mb-dl-card-thumb" ${clickAction} style="position:relative;width:${isLarge ? '95px' : '68px'};height:${isLarge ? '125px' : '86px'};border-radius:10px;overflow:hidden;flex-shrink:0;background:#171821;cursor:pointer;">
        <img src="${escOta(item.poster || 'assets/fobs_logo.png')}" alt="${escOta(item.title)}" style="width:100%;height:100%;object-fit:cover;" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
        <div style="position:absolute;inset:0;background:rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${isLarge ? '22px' : '16px'};">
          <i class="${isReady ? 'fa-solid fa-play' : (isQueued ? 'fa-solid fa-clock' : (isPaused ? 'fa-solid fa-pause' : (isFailed ? 'fa-solid fa-rotate-right' : 'fa-solid fa-cloud-arrow-down')))}"></i>
        </div>
      </div>
      <div class="mb-dl-card-info" style="flex:1;min-width:0;">
        <div style="font-size:${isLarge ? '18px' : '14px'};font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:5px;">${escOta(item.title)}</div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap;">
          <span style="font-size:${isLarge ? '12px' : '10.5px'};font-weight:800;background:${qStyle.bg};color:${qStyle.color};border:${qStyle.border};padding:2px 8px;border-radius:5px;">${qStyle.pixel}</span>
          ${epBadge}
          <span style="font-size:${isLarge ? '13px' : '11px'};color:#8b95a5;">${escOta(item.date || 'Today')}${sizeInfo}</span>
        </div>
        <div id="dl_status_${safeEncId}" style="font-size:${isLarge ? '13.5px' : '11.5px'};color:${statusColor};display:flex;align-items:center;gap:6px;font-weight:600;">
          <i class="${statusIcon}"></i><span>${statusText}</span>
        </div>
        <div style="width:100%;height:${isLarge ? '6px' : '4px'};background:rgba(255,255,255,0.1);border-radius:3px;margin-top:8px;overflow:hidden;">
          <div id="dl_progress_${safeEncId}" style="width:${livePct}%;height:100%;background:${barColor};transition:width 0.3s ease;"></div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end;">
        ${actionButtonsHtml}
      </div>
    </div>`;
  }

  function renderFolderCardOta(group) {
    const items = group.sortedItems || group.items.map(x => x.item);
    const st = computeFolderStatsOta(items);
    const { readyCount, queuedCount, pausedCount, failedCount, downloadingItem, sumTotal, sumReceived, aggPct } = st;
    const epAttrs = items.map(it => {
      const seN = it.season || it.options?.season || 1;
      const epN = it.episode || it.options?.episode || '';
      return `data-ep-label-${safeIdOta(it.id)}="${escOta(epN ? `S${seN} Ep ${epN}` : 'Ep')}"`;
    });
    const avgPct = aggPct;
    const sizeLabel = fmtBytesOta(sumTotal || sumReceived);
    const parts = [];
    if (readyCount > 0) parts.push(`${readyCount} Ready`);
    if (downloadingItem) parts.push('1 Downloading');
    if (queuedCount > 0) parts.push(`${queuedCount} Queued`);
    if (pausedCount > 0) parts.push(`${pausedCount} Paused`);
    if (failedCount > 0) parts.push(`${failedCount} Failed`);

    let statusColor = '#22c55e', statusIcon = 'fa-solid fa-circle-check', statusText = `${readyCount} Episodes Ready (Offline)`;
    if (downloadingItem) {
      statusColor = '#00f2fe'; statusIcon = 'fa-solid fa-spinner fa-spin';
      const progressSizeStr = sumTotal > 0 ? ` (${fmtBytesOta(sumReceived)} / ${fmtBytesOta(sumTotal)})` : '';
      statusText = `Downloading (${readyCount}/${items.length}) • ${aggPct}%${progressSizeStr}`;
    } else if (queuedCount > 0) {
      statusColor = '#f59e0b'; statusIcon = 'fa-solid fa-clock';
      statusText = `${readyCount}/${items.length} Ready • ${aggPct}% Total`;
    } else if (pausedCount > 0) {
      statusColor = '#f59e0b'; statusIcon = 'fa-solid fa-circle-pause';
      statusText = `${readyCount}/${items.length} Ready • ${aggPct}% Paused`;
    } else if (failedCount > 0) {
      statusColor = '#ef4444'; statusIcon = 'fa-solid fa-triangle-exclamation';
      statusText = `${readyCount}/${items.length} Ready • ${failedCount} Failed`;
    }

    const encKey = encodeURIComponent(group.seriesKey);
    const epIdList = items.map(it => String(it.id)).join('|');
    const thumbUrl = group.backdrop || group.poster || 'assets/fobs_logo.png';
    const showBar = !!(downloadingItem || queuedCount > 0 || pausedCount > 0 || failedCount > 0);
    return `
      <div class="fobs-dl-folder-card" tabindex="0" data-tv-focusable="true"
           data-folder-key="${escOta(group.seriesKey)}" data-folder-safekey="${group.safeKey}" data-folder-eps="${escOta(epIdList)}"
           ${epAttrs.join(' ')}
           onclick="openDownloadFolder(decodeURIComponent('${encKey}'))"
           onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDownloadFolder(decodeURIComponent('${encKey}'));}">
        <div class="fobs-dl-folder-thumb">
          <img src="${escOta(thumbUrl)}" alt="${escOta(group.seriesTitle)}" onerror="this.onerror=null; this.src='${escOta(group.poster || 'assets/fobs_logo.png')}';">
          <span class="fobs-dl-folder-ep-pill"><i class="fa-solid fa-folder-open"></i> ${items.length} EP</span>
        </div>
        <div class="fobs-dl-folder-info">
          <div class="fobs-dl-folder-title-row">
            <div class="fobs-dl-folder-title">${escOta(group.seriesTitle)}</div>
            <span class="fobs-dl-folder-tag">SERIES FOLDER</span>
          </div>
          <div class="fobs-dl-folder-meta">
            <span>${parts.join(' • ') || `${items.length} Episodes`}</span>
            ${sizeLabel ? `<span>• ${sizeLabel}</span>` : ''}
          </div>
          <div id="dl_folder_status_${group.safeKey}" style="font-size: 12px; color: ${statusColor}; display: flex; align-items: center; gap: 6px; font-weight: 700;">
            <i class="${statusIcon}"></i><span>${statusText}</span>
          </div>
          ${showBar ? `<div style="width:100%;height:5px;background:rgba(255,255,255,0.1);border-radius:3px;margin-top:3px;overflow:hidden;"><div id="dl_folder_progress_${group.safeKey}" style="width:${Math.max(4, avgPct)}%;height:100%;background:${failedCount && !downloadingItem ? '#ef4444' : (downloadingItem ? '#00f2fe' : '#f59e0b')};transition:width 0.3s ease;"></div></div>` : ''}
        </div>
        <div class="fobs-dl-folder-actions" onclick="event.stopPropagation()">
          <button type="button" class="fobs-dl-folder-open-btn" onclick="openDownloadFolder(decodeURIComponent('${encKey}'))"><span>Open Folder (${items.length})</span><i class="fa-solid fa-chevron-right"></i></button>
          <button type="button" class="fobs-dl-folder-del-btn" onclick="deleteDownloadFolder(decodeURIComponent('${encKey}'), event)" title="Delete Series Folder"><i class="fa-solid fa-trash-can"></i></button>
        </div>
      </div>`;
  }

  function installDlFolderOta() {
    if (window._fobsDlFolderInstallVer === '3.8.2') return true;
    if (typeof window.renderDownloadsList !== 'function') return false;
    window._fobsDlFolderInstallVer = '3.8.2';
    window._fobsNativeDlFolderSupport = true;
    injectDlFolderStyles();

    const getList = () => {
      if (typeof window.getStoredDownloadsList === 'function') return window.getStoredDownloadsList();
      try { return JSON.parse(localStorage.getItem('fobs_downloads') || '[]') || []; } catch (_) { return []; }
    };

    window._fobsDlOrig = window._fobsDlOrig || {
      render: window.renderDownloadsList,
      updateProg: window.updateDownloadProgress,
      openView: window.openDownloadsView,
      closeView: window.closeDownloadsView
    };
    const origRender = window._fobsDlOrig.render;
    const origUpdateProg = window._fobsDlOrig.updateProg;
    const origOpenView = window._fobsDlOrig.openView;
    const origCloseView = window._fobsDlOrig.closeView;

    window.openDownloadFolder = function (seriesKey) {
      window._openDownloadFolderKey = seriesKey || null;
      window._openDownloadFolderSeason = 'all';
      window.renderDownloadsList();
      const body = document.querySelector('#downloadsOverlay .mb-dl-page-body');
      if (body) body.scrollTop = 0;
    };
    window.closeDownloadFolder = function () {
      window._openDownloadFolderKey = null;
      window._openDownloadFolderSeason = 'all';
      window.renderDownloadsList();
    };
    window.filterDownloadFolderSeason = function (seasonVal) {
      window._openDownloadFolderSeason = seasonVal;
      window.renderDownloadsList();
    };
    window.deleteDownloadFolder = async function (seriesKey, e) {
      if (e) e.stopPropagation();
      const downloads = getList();
      const { groupsMap } = groupDownloadsOta(downloads);
      const grp = groupsMap.get(seriesKey);
      if (!grp || !grp.items.length) return;
      const targetItems = grp.items.map(x => x.item);
      if (!confirm(`"${grp.seriesTitle}" ফোল্ডারের সব ${targetItems.length} টি এপিসোড ডিলিট করতে চান?`)) return;
      const targetIds = new Set(targetItems.map(it => it.id));
      for (const it of targetItems) {
        if (window.activeDownloadTasks && window.activeDownloadTasks[it.id]) {
          window.activeDownloadTasks[it.id].isPaused = true;
          try { if (window.activeDownloadTasks[it.id].controller) window.activeDownloadTasks[it.id].controller.abort(); } catch (_) {}
          delete window.activeDownloadTasks[it.id];
        }
        if (window.AndroidApp && typeof window.AndroidApp.deleteNativeDownload === 'function') {
          try { window.AndroidApp.deleteNativeDownload(it.id); } catch (_) {}
        }
        if (typeof window.removeOfflineMedia === 'function') {
          try { await window.removeOfflineMedia(it.id); await window.removeOfflineMedia('temp_' + it.id); } catch (_) {}
        }
      }
      try {
        localStorage.setItem('fobs_downloads', JSON.stringify(downloads.filter(d => d && !targetIds.has(d.id))));
      } catch (_) {}
      if (window._openDownloadFolderKey === seriesKey) window._openDownloadFolderKey = null;
      window.renderDownloadsList();
      if (typeof window.showToast === 'function') window.showToast(`"${grp.seriesTitle}" ফোল্ডার ডিলিট করা হয়েছে`);
      if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.processNext === 'function') {
        setTimeout(() => window.fobsDownloadQueue.processNext(), 400);
      }
    };

    window.renderDownloadsList = function () {
      const container = document.getElementById('downloadsListContainer');
      if (!container) return origRender.apply(this, arguments);
      const downloads = getList();
      if (downloads.length === 0) {
        window._openDownloadFolderKey = null;
        return origRender.apply(this, arguments);
      }
      const { entries, groupsMap } = groupDownloadsOta(downloads);
      const folderCount = Array.from(groupsMap.values()).filter(g => g.items.length > 1).length;
      const isLarge = window.innerWidth >= 768;

      if (window._openDownloadFolderKey) {
        const activeGrp = groupsMap.get(window._openDownloadFolderKey);
        if (!activeGrp || activeGrp.items.length <= 1) {
          window._openDownloadFolderKey = null;
        } else {
          const sortedWrapped = [...activeGrp.items].sort((a, b) => ((a.season * 10000) + a.episode) - ((b.season * 10000) + b.episode));
          const seasons = Array.from(new Set(sortedWrapped.map(x => x.season))).sort((a, b) => a - b);
          const activeSe = window._openDownloadFolderSeason || 'all';
          const visibleItems = activeSe === 'all' ? sortedWrapped.map(x => x.item) : sortedWrapped.filter(x => String(x.season) === String(activeSe)).map(x => x.item);
          const st = computeFolderStatsOta(sortedWrapped.map(x => x.item));
          const epIdList = sortedWrapped.map(x => String(x.item.id)).join('|');
          const topCol = st.downloadingItem ? '#00f2fe' : (st.failedCount ? '#ef4444' : (st.readyCount === st.totalCount ? '#22c55e' : '#f59e0b'));
          const topTxt = st.downloadingItem
            ? `Downloading (${st.readyCount}/${st.totalCount}) • ${st.aggPct}%${st.sumTotal > 0 ? ` (${fmtBytesOta(st.sumReceived)} / ${fmtBytesOta(st.sumTotal)})` : ''}`
            : (st.readyCount === st.totalCount ? `${st.readyCount} Episodes Ready (Offline)` : `${st.readyCount}/${st.totalCount} Ready • ${st.aggPct}% Total`);
          const headerBar = `
            <div class="fobs-dl-folder-topbar" data-folder-safekey="${activeGrp.safeKey}" data-folder-eps="${escOta(epIdList)}">
              <button type="button" onclick="closeDownloadFolder()" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);color:#fff;padding:7px 12px;border-radius:9px;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;"><i class="fa-solid fa-arrow-left"></i><span>Back</span></button>
              <div style="width:56px;height:34px;border-radius:6px;overflow:hidden;flex-shrink:0;border:1px solid rgba(255,255,255,0.14);"><img src="${escOta(activeGrp.backdrop || activeGrp.poster)}" alt="" style="width:100%;height:100%;object-fit:cover;"></div>
              <div style="flex:1;min-width:0;">
                <div style="font-size:${isLarge ? '17px' : '14.5px'};font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escOta(activeGrp.seriesTitle)}</div>
                <div id="dl_folder_status_${activeGrp.safeKey}" style="font-size:11.5px;color:${topCol};font-weight:700;"><span>${topTxt}</span></div>
                ${st.readyCount < st.totalCount ? `<div style="width:100%;height:4px;background:rgba(255,255,255,0.1);border-radius:3px;margin-top:4px;overflow:hidden;"><div id="dl_folder_progress_${activeGrp.safeKey}" style="width:${Math.max(3, st.aggPct)}%;height:100%;background:${topCol};transition:width 0.3s ease;"></div></div>` : ''}
              </div>
              <button type="button" class="fobs-dl-folder-del-btn" onclick="deleteDownloadFolder(decodeURIComponent('${encodeURIComponent(activeGrp.seriesKey)}'), event)" title="Delete Entire Folder"><i class="fa-solid fa-trash-can"></i></button>
            </div>`;
          const seasonPills = seasons.length > 1 ? `
            <div class="fobs-dl-season-pills">
              <button type="button" class="mb-dl-filter-pill ${activeSe === 'all' ? 'active' : ''}" onclick="filterDownloadFolderSeason('all')">All (${sortedWrapped.length})</button>
              ${seasons.map(sn => `<button type="button" class="mb-dl-filter-pill ${String(activeSe) === String(sn) ? 'active' : ''}" onclick="filterDownloadFolderSeason('${sn}')">Season ${sn} (${sortedWrapped.filter(x => x.season === sn).length})</button>`).join('')}
            </div>` : '';
          container.innerHTML = headerBar + seasonPills + visibleItems.map(it => renderEpisodeCardOta(it, isLarge)).join('');
          const countBadge = document.getElementById('mbDlCountBadge');
          if (countBadge) countBadge.textContent = `${downloads.length} Files • ${folderCount} ${folderCount === 1 ? 'Folder' : 'Folders'}`;
          const meDlCount = document.getElementById('meDownloadsCount');
          if (meDlCount) meDlCount.innerText = downloads.length;
          return;
        }
      }

      if (folderCount === 0) {
        container.innerHTML = downloads.map(it => renderEpisodeCardOta(it, isLarge)).join('');
        const countBadge = document.getElementById('mbDlCountBadge');
        if (countBadge) countBadge.textContent = `${downloads.length} ${downloads.length === 1 ? 'File' : 'Files'}`;
        const meDlCount = document.getElementById('meDownloadsCount');
        if (meDlCount) meDlCount.innerText = downloads.length;
        return;
      }

      const htmlParts = entries.map(entry => entry.isFolder ? renderFolderCardOta(entry) : renderEpisodeCardOta(entry.item, isLarge));
      container.innerHTML = htmlParts.join('');
      const countBadge = document.getElementById('mbDlCountBadge');
      if (countBadge) countBadge.textContent = `${downloads.length} Files • ${folderCount} ${folderCount === 1 ? 'Folder' : 'Folders'}`;
      const meDlCount = document.getElementById('meDownloadsCount');
      if (meDlCount) meDlCount.innerText = downloads.length;
    };

    window.updateDownloadProgress = function (id, percent, sizeText = '') {
      if (typeof origUpdateProg === 'function' && origUpdateProg !== window.updateDownloadProgress) {
        try { origUpdateProg.apply(this, arguments); } catch (_) {}
      }
      const bar = document.getElementById(`dl_progress_${id}`);
      const txt = document.getElementById(`dl_status_${id}`);
      if (bar) bar.style.width = `${Math.min(99, Math.max(1, Number(percent) || 1))}%`;
      if (txt) {
        txt.style.color = '#00f2fe';
        txt.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color:#00f2fe;margin-right:4px;"></i> <span>Downloading... ${percent}% ${sizeText ? `(${sizeText})` : ''}</span>`;
      }
      if (typeof window._updateFolderProgressOta === 'function') {
        window._updateFolderProgressOta(id);
      }
    };

    if (typeof origOpenView === 'function') {
      window.openDownloadsView = function () {
        window._openDownloadFolderKey = null;
        window._openDownloadFolderSeason = 'all';
        return origOpenView.apply(this, arguments);
      };
    }
    if (typeof origCloseView === 'function') {
      window.closeDownloadsView = function (e) {
        if (window._openDownloadFolderKey && e && e.target && e.target.closest && e.target.closest('.mb-page-back-btn')) {
          window.closeDownloadFolder();
          return;
        }
        return origCloseView.apply(this, arguments);
      };
    }
    try {
      const dlOv = document.getElementById('downloadsOverlay');
      if (dlOv && (dlOv.classList.contains('open') || dlOv.style.display === 'flex')) {
        window.renderDownloadsList();
      }
    } catch (_) {}
    return true;
  }

  if (!installDlFolderOta()) {
    if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', installDlFolderOta);
    let _fTries = 0;
    const _fTm = setInterval(() => {
      _fTries++;
      if (installDlFolderOta() || _fTries >= 40) clearInterval(_fTm);
    }, 250);
  }
})();

// =============================================================================
// Smart TV Remote (D-Pad) Navigation Engine v3.9.1 Live OTA Override
// Zero-lag (<1ms) band-first spatial navigation + accurate modal open checks + Lightweight TV CSS:
// - Keeps _fobsTvNavEngineVer = '3.8.0' so baked tv-nav.js skips booting on reload
// - Tears down legacy tv-nav.js listener if downloaded mid-session (or reloads once cleanly on pre-3.8 APKs)
// - Fixes closed .bottom-sheet-overlay offsetWidth>0 false positive that trapped all D-Pad keys in v3.9.0
// - Fixes .app-header selector & allows Right/Left across full top bar to Search and Me
// - Disables heavy box-shadow / transform / backdrop-filter repaints on Android TV GPUs
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsTvNavPatchVer === '3.9.7') return;
  const hadLegacyTvWithoutTeardown = Boolean(
    typeof window.fobsTvNavSyncFocus === 'function' &&
    typeof window._fobsTeardownLegacyTvNav !== 'function' &&
    !window._fobsTvNavBootSkipped
  );
  window._fobsTvNavPatchVer = '3.9.7';
  window._fobsTvNavEngineVer = '3.8.0';
  window._fobsTvNavEngineReplaced = true;
  if (typeof window._fobsTeardownLegacyTvNav === 'function') {
    try { window._fobsTeardownLegacyTvNav(); } catch (_) {}
  }

  let currentFocused = null;
  let isNavActive = false;
  let lastRepeatNavTs = 0;

  const MODAL_SELECTORS = [
    '#fobsAdsPopupOverlay', '#editProfileModalOverlay', '#simpleLoginModalOverlay', '#fobsNoticeReplyPopupOverlay', '#fobsUserReplyPopupOverlay', '#announcementPopupOverlay',
    '#runningNoticeDetailModal', '#appUpdateModal', '#subtitleModal', '#reportModalOverlay',
    '#languageSheetOverlay', '#seasonSheetOverlay', '#qualitySheetOverlay', '#downloadOptionsModal',
    '#comingSoonBookingModal', '#trailerPlayerModal', '#preBookingsModal', '#moreDetailsOverlay',
    '#mediaRequestModal', '#settingsModalOverlay', '#feedbackModalOverlay', '#messagesModalOverlay',
    '#activityModalOverlay', '#watchlistModalOverlay', '#historyModalOverlay', '#creditsOverlay',
    '#downloadsOverlay', '#downloadFolderModal', '#communityOverlay', '#fobsAuthModal',
    '.ls-side-drawer.open', '.bottom-sheet-overlay.open', '.details-modal.open',
    '.media-detail-overlay.open', '.mb-fullscreen-page-overlay.open'
  ];

  const SINGLE_ROW_SELECTOR = [
    '.header-top-row', '.hero-spotlight-actions', '.hero-actions', '.hero-cards-track', '.horizontal-scroll',
    '.category-pills', '.episodes-scroll-row', '.action-strip', '.player-action-strip',
    '.ls-center-controls', '.ls-bottom-actions', '.ls-quick-pills', '.dl-quality-tabs',
    '.dl-season-selector', '.fobs-dl-seasons-bar', '.fobs-ann-actions', '.mb-history-slider'
  ].join(', ');

  const ROW_CONTAINER_SELECTOR = SINGLE_ROW_SELECTOR + ', .action-buttons-strip, .ls-top-bar, .ls-top-actions, .fobs-ann-poll-opts, .fobs-dl-folder-grid, .fobs-dl-eps-list, .grid-3-col, .channels-grid';

  const BAND_CONTAINER_SELECTOR = [
    '.app-header', '.main-header', '#runningNoticeBar', '.hero-spotlight-actions', '.hero-actions',
    '.hero-cards-track', '.category-pills', '.content-section', '.mb-profile-header', '.mb-official-strip',
    '.mb-history-section', '.mb-menu-group', '.mb-official-footer', '#meLogoutBtn',
    '.grid-3-col', '.channels-grid'
  ].join(', ');

  const FOCUSABLE_SELECTOR = [
    '.brand-logo', '.nav-tab-pill', '#searchInput', '.search-btn', '.nav-me-btn', '#headerUpdateBtn',
    '#runningNoticeBar', '.btn-hero-watch', '.btn-hero-list', '.btn-hero-info', '.category-pill',
    '.media-card', '.hero-peek-card', '.live-channel-card', '.channel-card', '.genre-card', '.section-more',
    '.action-btn', '.nav-icon-btn', '.tv-nav-item', '.bottom-tab-item', '.player-nav-btn',
    '.player-header-action-btn', '.pt-mini-play-btn', '.pt-action-btn', '.ls-icon-btn',
    '.ls-header-action-btn', '.ls-lock-pill-btn', '.ls-center-btn', '.ls-mini-play-btn',
    '.ls-action-pill', '.ls-speed-option', '.ls-lang-item', '.ls-drawer-close', '.player-control-btn',
    '.action-strip-btn', '.dub-dropdown-btn', '.season-dropdown-btn', '.cyan-community-pill',
    '.sub-tab-btn', '.sheet-option-btn', '.sheet-close-btn', '.ep-pill', '.episode-item',
    '.server-btn', '.subtitle-option', '.details-close-btn', '.modal-close-btn', '.mb-profile-header',
    '.mb-header-edit-btn', '.mb-header-login-btn', '.mb-h-card', '.mb-history-header', '.mb-menu-row', '.mb-menu-item',
    '.mb-stat-box', '.mb-logout-btn', '.mb-signout-row', '.mb-page-back-btn', '.mb-page-action-btn',
    '.fobs-dl-folder-card', '.mb-dl-card', '.fobs-dl-season-pill', '.fobs-dl-play-btn',
    '.fobs-dl-action-btn', '.dl-q-tab', '.dl-season-btn', '.dl-ep-item'
  ].join(', ');

  const MODAL_INTERACTIVE_SELECTOR = [
    'button:not([disabled])', 'a[href]', 'input:not([type="hidden"]):not([disabled])',
    'textarea:not([disabled])', 'select:not([disabled])', '.fobs-ann-poll-opt',
    '.announcement-react-btn', '.announcement-dismiss-btn', '.announcement-close-btn',
    '.announcement-comment-send', '.dl-q-tab', '.dl-season-btn', '.dl-ep-item',
    '.fobs-dl-folder-card', '.fobs-dl-season-pill', '.fobs-dl-play-btn', '.fobs-dl-action-btn',
    '.mb-dl-card', '.sheet-option-btn', '.sheet-close-btn', '.modal-close-btn', '.ls-speed-option',
    '.ls-lang-item', '.ls-drawer-close', '.sub-tab-btn', '.sub-track-item', '.sub-color-circle',
    '.sub-done-btn', '.subtitle-option-btn', '.mb-page-back-btn', '.mb-page-action-btn',
    '[onclick]', '[tabindex="0"]'
  ].join(', ');

  const isPcDesktopEnv = Boolean(
    window.FobsDesktop ||
    (window.process && window.process.type) ||
    /FOBS-TV-PC|Electron/i.test(navigator.userAgent || '') ||
    (/Windows NT|Macintosh/i.test(navigator.userAgent || '') && !/Android/i.test(navigator.userAgent || ''))
  );

  function isSmartTvEnv() {
    try {
      if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) return true;
      if (window.AndroidBridge && typeof window.AndroidBridge.isTvDevice === 'function' && window.AndroidBridge.isTvDevice()) return true;
    } catch (_) {}
    return /Android TV|GoogleTV|Leanback|SmartTV|2KTV|GOOGLE TV|Tizen|Web0S|BRAVIA|AFT|AppleTV|MiBOX|TX10/i.test(navigator.userAgent || '') ||
           document.documentElement.classList.contains('fobs-tv-mode');
  }

  function injectTvPerfStyles() {
    let st = document.getElementById('fobsTvRemotePerfStyles');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fobsTvRemotePerfStyles';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = `
      html.fobs-tv-mode, html.fobs-tv-mode body,
      html.fobs-tv-mode .horizontal-scroll,
      html.fobs-tv-mode .grid-3-col,
      html.fobs-tv-mode .mb-fullscreen-page {
        scroll-behavior: auto !important;
      }
      html.fobs-tv-mode *, html.fobs-tv-mode *::before, html.fobs-tv-mode *::after {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      html.fobs-tv-mode .app-header,
      html.fobs-tv-mode .main-header {
        background: rgba(11, 13, 20, 0.96) !important;
      }
      html.fobs-tv-mode .media-card,
      html.fobs-tv-mode .media-card:hover {
        content-visibility: visible !important;
        contain: layout style paint !important;
        will-change: auto !important;
        box-shadow: none !important;
        transition: none !important;
        transform: none !important;
      }
      html.fobs-tv-mode .card-play-hover,
      html.fobs-tv-mode .hero-ambient-glow,
      html.fobs-tv-mode .glow-orb {
        display: none !important;
      }
      html.fobs-tv-mode .status-pulse-dot,
      html.fobs-tv-mode .update-pulse-badge,
      html.fobs-tv-mode .rn-dot {
        animation: none !important;
      }
      html.fobs-tv-mode body.player-open .running-notice-text {
        animation: none !important;
      }
      .tv-focused,
      html.fobs-tv-mode .tv-focused,
      html.fobs-tv-mode .media-card.tv-focused,
      html.fobs-tv-mode .hero-peek-card.tv-focused,
      html.fobs-tv-mode .live-channel-card.tv-focused,
      html.fobs-tv-mode .channel-card.tv-focused,
      html.fobs-tv-mode .nav-tab-pill.tv-focused,
      html.fobs-tv-mode button.tv-focused,
      html.fobs-tv-mode .btn-hero-watch.tv-focused,
      html.fobs-tv-mode .btn-hero-list.tv-focused,
      html.fobs-tv-mode .category-pill.tv-focused,
      html.fobs-tv-mode .brand-logo.tv-focused,
      html.fobs-tv-mode .search-btn.tv-focused,
      html.fobs-tv-mode .mb-h-card.tv-focused,
      html.fobs-tv-mode .mb-menu-row.tv-focused,
      html.fobs-tv-mode .fobs-dl-folder-card.tv-focused,
      html.fobs-tv-mode .dl-q-tab.tv-focused,
      html.fobs-tv-mode .dl-season-btn.tv-focused,
      html.fobs-tv-mode .dl-ep-item.tv-focused,
      html.fobs-tv-mode .fobs-dl-season-pill.tv-focused,
      html.fobs-tv-mode .fobs-dl-play-btn.tv-focused,
      html.fobs-tv-mode .fobs-dl-action-btn.tv-focused,
      html.fobs-tv-mode #lsProgressWrapper.tv-focused {
        outline: 3px solid #00f2fe !important;
        outline-offset: 2px !important;
        box-shadow: none !important;
        transform: none !important;
        transition: none !important;
      }
    `;
  }
  injectTvPerfStyles();

  function isFastVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.disabled || el.getAttribute('aria-hidden') === 'true') return false;
    if (el.classList.contains('hidden')) return false;
    if (el.style && el.style.display === 'none') return false;
    return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
  }

  function isOverlayOpenFast(el) {
    if (!el || !el.isConnected) return false;
    if (el.classList.contains('hidden')) return false;
    if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.pointerEvents === 'none')) {
      return false;
    }
    const usesOpenClassOrInline =
      el.classList.contains('bottom-sheet-overlay') ||
      el.classList.contains('details-modal') ||
      el.classList.contains('media-detail-overlay') ||
      el.classList.contains('ls-side-drawer') ||
      el.classList.contains('mb-fullscreen-page-overlay');
    if (usesOpenClassOrInline) {
      const hasOpenFlag = el.classList.contains('open') || (el.style && (el.style.display === 'flex' || el.style.display === 'block'));
      if (!hasOpenFlag) return false;
    }
    try {
      const cs = window.getComputedStyle(el);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') return false;
      if (parseFloat(cs.opacity || '1') <= 0.02) return false;
    } catch (_) {}
    return el.offsetWidth > 0 && el.offsetHeight > 0;
  }

  function getTopOpenModal() {
    let best = null;
    let bestZ = -1;
    for (let s = 0; s < MODAL_SELECTORS.length; s++) {
      const list = document.querySelectorAll(MODAL_SELECTORS[s]);
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!isOverlayOpenFast(el)) continue;
        const rawZ = el.style && el.style.zIndex ? parseInt(el.style.zIndex, 10) : 0;
        const z = Number.isFinite(rawZ) && rawZ > 0 ? rawZ : 1000 + s;
        if (z >= bestZ) {
          bestZ = z;
          best = el;
        }
      }
    }
    return best;
  }

  function getActiveFocusables() {
    const topModal = getTopOpenModal();
    if (topModal) {
      return Array.from(topModal.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isFastVisible);
    }

    const playerOverlay = document.getElementById('playerOverlay');
    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         (playerOverlay && playerOverlay.classList.contains('open'));

    if (isPlayerOpen && playerOverlay && isFastVisible(playerOverlay)) {
      const isFs = document.body.classList.contains('is-fullscreen');
      const lsUi = document.getElementById('landscapePlayerUI');
      const lsControlsVisible = lsUi && !lsUi.classList.contains('controls-hidden') && isFastVisible(lsUi);
      if (isFs && lsControlsVisible) {
        const fsItems = Array.from(lsUi.querySelectorAll('button, .ls-action-pill, .ls-center-btn, .ls-icon-btn, .ls-mini-play-btn, .ls-header-action-btn, .ls-lock-pill-btn, #lsProgressWrapper, [tabindex="0"]'))
          .filter(isFastVisible);
        if (fsItems.length > 0) return fsItems;
      }
      const pItems = Array.from(playerOverlay.querySelectorAll(FOCUSABLE_SELECTOR + ', button:not([disabled]), input:not([type="hidden"]), [tabindex="0"]'))
        .filter(isFastVisible);
      if (pItems.length > 0) return pItems;
    }

    const activeTabEl = document.querySelector('.tab-view.active') || document;
    const headerEl = document.querySelector('.app-header, .main-header');
    const noticeEl = document.getElementById('runningNoticeBar');
    const out = [];
    if (headerEl) out.push(...headerEl.querySelectorAll(FOCUSABLE_SELECTOR));
    if (noticeEl && isFastVisible(noticeEl)) out.push(noticeEl);
    out.push(...activeTabEl.querySelectorAll(FOCUSABLE_SELECTOR));
    return out.filter(isFastVisible);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = (el.type || '').toLowerCase();
      return type !== 'button' && type !== 'submit' && type !== 'checkbox' && type !== 'radio' && type !== 'range';
    }
    return Boolean(el.isContentEditable);
  }

  function scrollElementIntoViewFast(el) {
    if (!el) return;
    try {
      const row = el.closest('.horizontal-scroll, .episodes-scroll-row, .hero-cards-track, .mb-history-slider, .dl-quality-tabs, .dl-season-selector, .category-pills, .fobs-dl-seasons-bar');
      if (row) {
        const rr = row.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const pad = 42;
        if (er.left < rr.left + pad) {
          row.scrollLeft = Math.max(0, row.scrollLeft + (er.left - rr.left) - pad);
        } else if (er.right > rr.right - pad) {
          row.scrollLeft = Math.max(0, row.scrollLeft + (er.right - rr.right) + pad);
        }
        // Only vertically align the row container itself if out of viewport (skips full card layout!)
        const vh = window.innerHeight || document.documentElement.clientHeight || 720;
        if (rr.top < 76) {
          window.scrollBy(0, rr.top - 96);
        } else if (rr.bottom > vh - 24) {
          window.scrollBy(0, rr.bottom - vh + 48);
        }
        return;
      }
    } catch (_) {}
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    } catch (_) {
      try { el.scrollIntoView(false); } catch (__) {}
    }
  }

  let _activeFocusedEl = null;
  function setFocus(el) {
    if (!el) return;
    if (_activeFocusedEl && _activeFocusedEl !== el) {
      _activeFocusedEl.classList.remove('tv-focused');
    }
    if (currentFocused && currentFocused !== el && currentFocused !== _activeFocusedEl) {
      currentFocused.classList.remove('tv-focused');
    }
    currentFocused = el;
    _activeFocusedEl = el;
    el.classList.add('tv-focused');

    const tag = (el.tagName || '').toUpperCase();
    if (isEditableTarget(el)) {
      if (document.activeElement && document.activeElement !== el) {
        try { document.activeElement.blur(); } catch (_) {}
      }
    } else if (tag === 'BUTTON' || tag === 'A') {
      try { el.focus({ preventScroll: true }); } catch (_) {}
    } else {
      if (document.activeElement && document.activeElement !== document.body) {
        try { document.activeElement.blur(); } catch (_) {}
      }
    }

    scrollElementIntoViewFast(el);
    isNavActive = true;
  }

  function pickPreferredInitial(focusables) {
    return focusables.find(f =>
      f.classList.contains('fobs-ann-poll-opt') ||
      f.id === 'lsCenterPlayPauseBtn' ||
      f.classList.contains('btn-hero-watch') ||
      (f.classList.contains('nav-tab-pill') && f.classList.contains('active'))
    ) || focusables[0];
  }

  function findNextInDirection(direction) {
    // O(1) Fast Path: Horizontal Left/Right inside single-row containers (ZERO whole-DOM queries or 250-card getBoundingClientRect!)
    if ((direction === 'right' || direction === 'left') && currentFocused && currentFocused.isConnected && !getTopOpenModal()) {
      const singleRow = currentFocused.closest(SINGLE_ROW_SELECTOR);
      if (singleRow) {
        const siblings = Array.from(singleRow.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isFastVisible);
        const idx = siblings.indexOf(currentFocused);
        if (idx !== -1) {
          if (direction === 'right' && idx + 1 < siblings.length) return siblings[idx + 1];
          if (direction === 'left' && idx - 1 >= 0) return siblings[idx - 1];
          if (singleRow.classList.contains('horizontal-scroll') || singleRow.classList.contains('episodes-scroll-row') || singleRow.classList.contains('mb-history-slider')) {
            return null; // Stay locked at end of carousel row
          }
        }
      }
    }

    const topModal = getTopOpenModal();
    const isPlayerActive = !topModal && (
      document.body.classList.contains('player-open') ||
      document.body.classList.contains('is-fullscreen') ||
      Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'))
    );

    // Band-First Fast Path for Up/Down on main screens (measures ~10 section bands instead of 250+ cards!)
    if ((direction === 'up' || direction === 'down') && !topModal && !isPlayerActive && currentFocused && currentFocused.isConnected) {
      const gridContainer = currentFocused.closest('.grid-3-col, .channels-grid, .live-tv-grid, .fobs-dl-folder-grid');
      if (gridContainer) {
        const gridItems = Array.from(gridContainer.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isFastVisible);
        const gIdx = gridItems.indexOf(currentFocused);
        if (gIdx !== -1) {
          const curR = currentFocused.getBoundingClientRect();
          const curCX = curR.left + curR.width / 2;
          const curCY = curR.top + curR.height / 2;
          const start = Math.max(0, gIdx - 18);
          const end = Math.min(gridItems.length, gIdx + 18);
          let bestGridEl = null;
          let bestGridScore = Infinity;
          for (let i = start; i < end; i++) {
            const candidate = gridItems[i];
            if (candidate === currentFocused) continue;
            const cr = candidate.getBoundingClientRect();
            const cy = cr.top + cr.height / 2;
            const dy = direction === 'down' ? (cy - curCY) : (curCY - cy);
            if (dy <= 10) continue;
            const dx = Math.abs((cr.left + cr.width / 2) - curCX);
            const score = dy + dx * 1.4;
            if (score < bestGridScore) {
              bestGridScore = score;
              bestGridEl = candidate;
            }
          }
          if (bestGridEl) return bestGridEl;
        }
      }

      const curBand = currentFocused.closest(BAND_CONTAINER_SELECTOR);
      if (curBand) {
        const activeRoot = document.querySelector('.tab-view.active') || document;
        const bands = [];
        const hdr = document.querySelector('.app-header, .main-header');
        if (hdr && isFastVisible(hdr)) bands.push(hdr);
        const nBar = document.getElementById('runningNoticeBar');
        if (nBar && isFastVisible(nBar)) bands.push(nBar);
        activeRoot.querySelectorAll('.hero-spotlight-actions, .hero-actions, .hero-cards-track, .category-pills, .content-section, .mb-profile-header, .mb-official-strip, .mb-history-section, .mb-menu-group, .mb-official-footer, #meLogoutBtn').forEach(b => {
          if (isFastVisible(b)) bands.push(b);
        });
        const curRect = currentFocused.getBoundingClientRect();
        const curX = curRect.left + curRect.width / 2;
        const curY = curRect.top + curRect.height / 2;

        // Sort candidate bands in the requested vertical direction and test first non-empty band
        const bandCandidates = [];
        for (let i = 0; i < bands.length; i++) {
          const b = bands[i];
          if (b === curBand) continue;
          const br = b.getBoundingClientRect();
          const bY = br.top + br.height / 2;
          const primary = direction === 'down' ? (br.top - curRect.bottom) : (curRect.top - br.bottom);
          if (direction === 'down' && bY > curY + 10) bandCandidates.push({ b, primary: Math.max(0, primary) + (bY - curY) * 0.25 });
          else if (direction === 'up' && bY < curY - 10) bandCandidates.push({ b, primary: Math.max(0, primary) + (curY - bY) * 0.25 });
        }
        bandCandidates.sort((a, b) => a.primary - b.primary);

        for (let i = 0; i < bandCandidates.length; i++) {
          const bItems = Array.from(bandCandidates[i].b.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isFastVisible);
          if (!bItems.length) {
            if (bandCandidates[i].b.matches(FOCUSABLE_SELECTOR) && isFastVisible(bandCandidates[i].b)) bItems.push(bandCandidates[i].b);
          }
          if (!bItems.length) continue;
          let bestInBand = bItems[0];
          let bestScore = Infinity;
          // Measure at most first 14 visible items in the target band (already scrolled near left)
          const limit = Math.min(bItems.length, 14);
          for (let j = 0; j < limit; j++) {
            const el = bItems[j];
            const r = el.getBoundingClientRect();
            const dy = direction === 'down' ? (r.top + r.height / 2 - curY) : (curY - (r.top + r.height / 2));
            if (dy <= 6) continue;
            const dx = Math.abs((r.left + r.width / 2) - curX);
            const score = dx * 1.5 + dy * 0.8;
            if (score < bestScore) {
              bestScore = score;
              bestInBand = el;
            }
          }
          if (bestScore < Infinity) return bestInBand;
        }
      }
    }

    const focusables = getActiveFocusables();
    if (!focusables.length) return null;

    if (!currentFocused || !currentFocused.isConnected || !isFastVisible(currentFocused) || !focusables.includes(currentFocused)) {
      return pickPreferredInitial(focusables);
    }

    if (direction === 'right' || direction === 'left') {
      const singleRow = currentFocused.closest(SINGLE_ROW_SELECTOR);
      if (singleRow) {
        const siblings = focusables.filter(el => singleRow.contains(el));
        const idx = siblings.indexOf(currentFocused);
        if (idx !== -1) {
          if (direction === 'right' && idx + 1 < siblings.length) return siblings[idx + 1];
          if (direction === 'left' && idx - 1 >= 0) return siblings[idx - 1];
        }
      }
    }

    const curRect = currentFocused.getBoundingClientRect();
    const curX = curRect.left + curRect.width / 2;
    const curY = curRect.top + curRect.height / 2;
    const curRowBox = currentFocused.closest(ROW_CONTAINER_SELECTOR);

    const rects = new Map();
    for (let i = 0; i < focusables.length; i++) {
      const el = focusables[i];
      if (el !== currentFocused) rects.set(el, el.getBoundingClientRect());
    }

    if (direction === 'right' || direction === 'left') {
      let best = null;
      let bestScore = Infinity;
      for (const el of focusables) {
        if (el === currentFocused) continue;
        const r = rects.get(el);
        if (!r) continue;
        const tx = r.left + r.width / 2;
        const ty = r.top + r.height / 2;
        const dx = tx - curX;
        const dy = Math.abs(ty - curY);

        if (direction === 'right' && !(tx > curX + 6)) continue;
        if (direction === 'left' && !(tx < curX - 6)) continue;

        const vOverlap = Math.min(curRect.bottom, r.bottom) - Math.max(curRect.top, r.top);
        const yBand = Math.max(curRect.height, r.height) * 0.65 + 16;
        if (vOverlap <= 0 && dy > yBand) continue;

        const primary = direction === 'right' ? dx : -dx;
        const score = primary + dy * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      return best;
    }

    const candidates = [];
    for (const el of focusables) {
      if (el === currentFocused) continue;
      if (curRowBox && curRowBox.matches(SINGLE_ROW_SELECTOR) && curRowBox.contains(el)) continue;
      const r = rects.get(el);
      if (!r) continue;
      const tx = r.left + r.width / 2;
      const ty = r.top + r.height / 2;

      if (direction === 'down') {
        if (!(ty > curY + 8 && r.bottom > curRect.bottom - 2)) continue;
        const primary = Math.max(1, r.top - curRect.bottom + 20, ty - curY);
        candidates.push({ el, r, tx, ty, primary, dx: Math.abs(tx - curX) });
      } else {
        if (!(ty < curY - 8 && r.top < curRect.top + 2)) continue;
        const primary = Math.max(1, curRect.top - r.bottom + 20, curY - ty);
        candidates.push({ el, r, tx, ty, primary, dx: Math.abs(tx - curX) });
      }
    }

    if (!candidates.length) return null;

    let minPrimary = Infinity;
    for (const c of candidates) {
      if (c.primary < minPrimary) minPrimary = c.primary;
    }
    const bandSlack = Math.max(56, curRect.height * 0.55);

    let best = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      if (c.primary > minPrimary + bandSlack) continue;
      const hOverlap = Math.max(0, Math.min(curRect.right, c.r.right) - Math.max(curRect.left, c.r.left));
      const score = (c.dx * 1.6) + (c.primary * 0.9) - (hOverlap * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = c.el;
      }
    }
    return best;
  }

  function triggerElementActivate(el) {
    if (!el) return;
    if (isEditableTarget(el)) {
      try { el.focus(); el.click(); } catch (_) {}
      return;
    }
    el.click();
  }

  function handleBackNavigation() {
    if (typeof window.handleAndroidBack === 'function' && window.handleAndroidBack()) return true;
    const topModal = getTopOpenModal();
    if (topModal) {
      if (topModal.id === 'fobsAdsPopupOverlay' && window._fobsAdsPopupLocked) {
        if (typeof window.showToast === 'function') window.showToast('বিজ্ঞাপন লিংকে ক্লিক না করে এই পপআপ বন্ধ করা যাবে না!');
        return true;
      }
      if (topModal.id === 'announcementPopupOverlay' && (window._fobsPollVoteLocked || window._fobsNoticeCommentLocked)) {
        const msg = window._fobsNoticeCommentLocked
          ? 'কমেন্ট না করে এই পপআপ বন্ধ করা যাবে না!'
          : 'ভোট না দিয়ে এই পপআপ বন্ধ করা যাবে না!';
        if (typeof window.showToast === 'function') window.showToast(msg);
        return true;
      }
      const closeBtn = topModal.querySelector('.announcement-close-btn, .announcement-dismiss-btn, .sheet-close-btn, .modal-close-btn, .ls-drawer-close, .details-close-btn, .mb-page-back-btn, #fobsReplyPopClose, #fobsNoticeRepCloseBtn');
      if (closeBtn && isFastVisible(closeBtn)) closeBtn.click();
      else { topModal.classList.remove('open'); topModal.style.display = 'none'; }
      return true;
    }
    const isPlayerOpen = document.body.classList.contains('player-open') ||
                         document.body.classList.contains('is-fullscreen') ||
                         Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'));
    if (isPlayerOpen) {
      const closeBtn = document.getElementById('lsBackBtn') || document.getElementById('playerBackBtn');
      if (closeBtn) closeBtn.click();
      return true;
    }
    const homeTab = document.querySelector('.nav-tab-pill[data-tab="home"]') || document.querySelector('.bottom-tab-item[data-tab="home"]');
    if (homeTab && !homeTab.classList.contains('active')) {
      homeTab.click();
      setFocus(homeTab);
      return true;
    }
    return false;
  }

  function consumeKeyEvent(e) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
  }

  function handleKeyDown(e) {
    if (!e || e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key || '';
    const keyCode = e.keyCode || e.which;
    const activeEl = document.activeElement;

    const isDirRight = key === 'ArrowRight' || keyCode === 39 || keyCode === 22;
    const isDirLeft = key === 'ArrowLeft' || keyCode === 37 || keyCode === 21;
    const isDirDown = key === 'ArrowDown' || keyCode === 40 || keyCode === 20;
    const isDirUp = key === 'ArrowUp' || keyCode === 38 || keyCode === 19;
    const isEnterKey = key === 'Enter' || key === 'Select' || keyCode === 13 || keyCode === 23 || keyCode === 66 || (!isPcDesktopEnv && (key === ' ' || keyCode === 32));
    const isBackKey = key === 'Escape' || keyCode === 27 || (!isPcDesktopEnv && (key === 'Backspace' || keyCode === 8)) || keyCode === 10009 || keyCode === 461 || keyCode === 4;

    if (!isDirRight && !isDirLeft && !isDirDown && !isDirUp && !isEnterKey && !isBackKey) return;
    window._fobsLastRemoteKeyTs = Date.now();

    if (isEditableTarget(activeEl)) {
      if (isBackKey) {
        try { activeEl.blur(); } catch (_) {}
        setFocus(activeEl);
        consumeKeyEvent(e);
        return;
      }
      if (isDirDown && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const next = findNextInDirection('down');
        if (next) setFocus(next);
        consumeKeyEvent(e);
        return;
      }
      if (isDirUp && activeEl.tagName === 'INPUT') {
        try { activeEl.blur(); } catch (_) {}
        currentFocused = activeEl;
        const prev = findNextInDirection('up');
        if (prev) setFocus(prev);
        consumeKeyEvent(e);
        return;
      }
      return;
    }

    if (e.repeat && (isDirRight || isDirLeft || isDirDown || isDirUp)) {
      const now = Date.now();
      if (now - lastRepeatNavTs < 85) {
        consumeKeyEvent(e);
        return;
      }
      lastRepeatNavTs = now;
    }

    const isPlayerActive = document.body.classList.contains('player-open') ||
                           document.body.classList.contains('is-fullscreen') ||
                           Boolean(document.querySelector('#playerOverlay.open, .player-view-overlay.open'));
    const topModal = getTopOpenModal();
    if (isPcDesktopEnv && isPlayerActive && !topModal) return;

    const isFs = document.body.classList.contains('is-fullscreen');
    const lsUi = document.getElementById('landscapePlayerUI');
    const controlsHidden = lsUi && lsUi.classList.contains('controls-hidden');
    if (isPlayerActive && !topModal && isFs && controlsHidden) {
      if (isEnterKey || isDirDown) {
        consumeKeyEvent(e);
        if (typeof window.resetLandscapeControlsTimer === 'function') window.resetLandscapeControlsTimer();
        const playBtn = document.getElementById('lsCenterPlayPauseBtn');
        if (playBtn) setFocus(playBtn);
        return;
      }
      if (isDirRight) { consumeKeyEvent(e); if (typeof window.seekRelative === 'function') window.seekRelative(10); return; }
      if (isDirLeft) { consumeKeyEvent(e); if (typeof window.seekRelative === 'function') window.seekRelative(-10); return; }
      if (isDirUp) { consumeKeyEvent(e); if (typeof window.adjustPlayerVolumeBy === 'function') window.adjustPlayerVolumeBy(0.05); return; }
    }

    if (isPlayerActive && !topModal && typeof window.resetLandscapeControlsTimer === 'function') {
      if (isDirRight || isDirLeft || isDirDown || isDirUp || isEnterKey) window.resetLandscapeControlsTimer();
    }

    if (currentFocused && (currentFocused.id === 'lsProgressWrapper' || currentFocused.id === 'portraitProgressWrapper')) {
      if (isDirRight) { if (typeof window.seekRelative === 'function') window.seekRelative(10); consumeKeyEvent(e); return; }
      if (isDirLeft) { if (typeof window.seekRelative === 'function') window.seekRelative(-10); consumeKeyEvent(e); return; }
    }

    if (isDirRight || isDirLeft || isDirDown || isDirUp) {
      consumeKeyEvent(e);
      const dir = isDirRight ? 'right' : (isDirLeft ? 'left' : (isDirDown ? 'down' : 'up'));
      const next = findNextInDirection(dir);
      if (next) setFocus(next);
      return;
    }

    if (isEnterKey) {
      consumeKeyEvent(e);
      if (currentFocused && isFastVisible(currentFocused)) {
        triggerElementActivate(currentFocused);
      } else if (activeEl && activeEl !== document.body && activeEl !== document.documentElement && isFastVisible(activeEl)) {
        triggerElementActivate(activeEl);
      } else {
        const focusables = getActiveFocusables();
        if (focusables.length > 0) {
          const initEl = pickPreferredInitial(focusables);
          setFocus(initEl);
          triggerElementActivate(initEl);
        }
      }
      return;
    }

    if (isBackKey && handleBackNavigation()) {
      consumeKeyEvent(e);
    }
  }

  let lastTopModalEl = null;
  let syncModalTimer = null;
  function syncModalFocusOnTv() {
    if (!isSmartTvEnv() && !isNavActive) return;
    if (syncModalTimer) return;
    syncModalTimer = setTimeout(() => {
      syncModalTimer = null;
      const topModal = getTopOpenModal();
      const needsFocusInsideModal = topModal && (
        topModal !== lastTopModalEl ||
        !currentFocused ||
        !topModal.contains(currentFocused) ||
        !isFastVisible(currentFocused)
      );
      if (needsFocusInsideModal) {
        lastTopModalEl = topModal;
        const items = Array.from(topModal.querySelectorAll(MODAL_INTERACTIVE_SELECTOR)).filter(isFastVisible);
        if (items.length > 0) {
          const preferred = items.find(i =>
            i.classList.contains('fobs-ann-poll-opt') ||
            i.id === 'simpleLoginNameInput' ||
            i.classList.contains('ls-speed-option') ||
            i.classList.contains('ls-lang-item') ||
            i.classList.contains('sheet-option-btn') ||
            i.classList.contains('dl-q-tab')
          );
          setFocus(preferred || items[0]);
        }
      } else if (!topModal && lastTopModalEl) {
        lastTopModalEl = null;
        if (isSmartTvEnv()) {
          const focusables = getActiveFocusables();
          if (focusables.length > 0 && (!currentFocused || !isFastVisible(currentFocused))) {
            setFocus(pickPreferredInitial(focusables));
          }
        }
      }
    }, 90);
  }

  // Lightweight modal/tab focus sync WITHOUT expensive document.body subtree MutationObserver!
  // Installed both now and after DOMContentLoaded because applyCachedLivePatch() executes inside app.js L610 before app.js globals exist.
  const TV_SYNC_HOOK_FNS = [
    'switchMainTab', 'openPlayerById', 'openLiveTvPlayer', 'closePlayer',
    'showAnnouncementPopup', 'closeAnnouncementPopup',
    'openSimpleLoginModal', 'closeSimpleLoginModal',
    'openEditProfileModal', 'closeEditProfileModal',
    'openDownloadsView', 'closeDownloadsView',
    'openSettingsModal', 'closeSettingsModal',
    'openMessagesModal', 'closeMessagesModal',
    'openActivityModal', 'closeActivityModal',
    'openWatchlistModal', 'closeWatchlistModal',
    'openHistoryModal', 'closeHistoryModal',
    'openSubtitleModal', 'closeSubtitleModal',
    'openDetailsSheet', 'closeDetailsSheet',
    'openQualitySheet', 'closeQualitySheet',
    'openLanguageSheet', 'closeLanguageSheet',
    'openSeasonSheet', 'closeSeasonSheet',
    'openMediaRequestModal', 'closeMediaRequestModal',
    'openFeedbackModal', 'closeFeedbackModal',
    'openReportModal', 'closeReportModal',
    'openAuthModal', 'closeAuthModal',
    'openUpdateModal', 'showLegacyForcePopup'
  ];

  function installTvModalSyncHooks() {
    try {
      for (let i = 0; i < TV_SYNC_HOOK_FNS.length; i++) {
        const fnName = TV_SYNC_HOOK_FNS[i];
        const fn = window[fnName];
        if (typeof fn === 'function' && !fn._fobsTvSyncHook) {
          const wrapped = function () {
            const r = fn.apply(this, arguments);
            setTimeout(syncModalFocusOnTv, 80);
            return r;
          };
          wrapped._fobsTvSyncHook = true;
          window[fnName] = wrapped;
        }
      }
    } catch (_) {}
  }

  function ensureInitialOrModalTvFocus() {
    if (!isSmartTvEnv() && !isNavActive) return;
    const topModal = getTopOpenModal();
    if (topModal) {
      if (!currentFocused || !topModal.contains(currentFocused) || !isFastVisible(currentFocused)) {
        syncModalFocusOnTv();
      }
      return;
    }
    const items = getActiveFocusables();
    if (items.length > 0 && (!currentFocused || !isFastVisible(currentFocused) || !items.includes(currentFocused))) {
      setFocus(pickPreferredInitial(items));
    }
  }

  installTvModalSyncHooks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installTvModalSyncHooks, { once: true });
  }
  setTimeout(installTvModalSyncHooks, 500);
  setTimeout(installTvModalSyncHooks, 1800);

  if (isSmartTvEnv()) {
    setTimeout(ensureInitialOrModalTvFocus, 800);
    setTimeout(ensureInitialOrModalTvFocus, 2400);
  }

  window.addEventListener('keydown', handleKeyDown, true);
  window.fobsTvNavSyncFocus = syncModalFocusOnTv;
  window.fobsTvNavDebugState = () => ({
    ver: '3.9.7',
    isSmartTv: isSmartTvEnv(),
    topModal: getTopOpenModal()?.id || null,
    currentFocused: currentFocused ? (currentFocused.id || currentFocused.className) : null,
    focusableCount: getActiveFocusables().length
  });

  // Safety upgrade path for older baked v3.3.4 APKs whose tv-nav.js lacks _fobsTeardownLegacyTvNav:
  // wait once for OTA localStorage persistence then do a single clean reload so v3.9.7 runs BEFORE tv-nav.js!
  if (hadLegacyTvWithoutTeardown && isSmartTvEnv()) {
    let tries = 0;
    const upgradeTimer = setInterval(() => {
      tries++;
      try {
        const playerOpen = document.body.classList.contains('player-open') || document.body.classList.contains('is-fullscreen');
        if (playerOpen || tries > 20) {
          clearInterval(upgradeTimer);
          return;
        }
        if (localStorage.getItem('fobs_live_patch_ver') === '3.9.7' && !sessionStorage.getItem('fobs_tv_ota_reloaded_397')) {
          clearInterval(upgradeTimer);
          sessionStorage.setItem('fobs_tv_ota_reloaded_397', '1');
          window.location.reload();
        }
      } catch (_) {
        clearInterval(upgradeTimer);
      }
    }, 500);
  }

  console.log('📡 Live OTA: Ultra-Fast TV Remote Engine v3.9.7 Active');
})();

// =============================================================================
// Adsterra 320x50 Banner Manager + Surprise Smartlink Tracker (v3.9.7)
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsAdBannerMgrVer === '3.9.7') return;
  window._fobsAdBannerMgrVer = '3.9.7';

  const AD_KEY = 'b166618996913bdd6d17e457e3869643';
  const AD_SRC = 'https://bancadeltempoidea.org/22/' + AD_KEY;
  const AD_SRCDOC = [
    '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent;width:320px;height:50px;}img{max-width:320px;max-height:50px;display:block;border:0;}</style></head>',
    '<body style="margin:0;padding:0;overflow:hidden;background:transparent;display:flex;align-items:center;justify-content:center;">',
    '<script>atOptions={\'key\':\'' + AD_KEY + '\',\'format\':\'iframe\',\'height\':50,\'width\':320,\'params\':{}};<' + '/script>',
    '<script data-cfasync="false" src="' + AD_SRC + '"><' + '/script>',
    '</body></html>'
  ].join('');

  function ensureAdStyles() {
    let st = document.getElementById('fobsAdBannerOtaStyles');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fobsAdBannerOtaStyles';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = `
      .fobs-ad-banner-slot {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        width: 100% !important;
        min-height: 54px !important;
        margin: 10px auto 14px !important;
        padding: 2px 8px !important;
        box-sizing: border-box !important;
        overflow: hidden !important;
        visibility: visible !important;
        opacity: 1 !important;
        clear: both !important;
      }
      .fobs-ad-player-banner { margin: 8px auto 10px !important; }
      .fobs-ad-me-history-banner { margin: 10px auto 12px !important; }
      .fobs-ad-me-bottom-banner { margin: 14px auto 10px !important; }
      .fobs-ad-livetv-search-banner { margin: 4px auto 12px !important; }
      .fobs-ad-livetv-grid-banner { grid-column: 1 / -1 !important; margin: 4px auto 6px !important; }
      .fobs-ad-banner-slot.fobs-ad-empty {
        display: none !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .fobs-ad-banner-slot .fobs-banner-frame,
      .fobs-ad-banner-slot iframe {
        display: block !important;
        width: 320px !important;
        max-width: 100% !important;
        height: 50px !important;
        border: 0 !important;
        margin: 0 auto !important;
        padding: 0 !important;
        visibility: visible !important;
        pointer-events: auto !important;
        opacity: 1 !important;
        overflow: hidden !important;
        background: transparent !important;
        border-radius: 6px !important;
      }
    `;
  }

  // Collapse any banner slot whose third-party Adsterra creative failed to load (prevents ugly broken-image boxes)
  if (!window._fobsAdMsgBound) {
    window._fobsAdMsgBound = true;
    window.addEventListener('message', function (ev) {
      if (!ev || !ev.data || ev.data.type !== 'fobs-ad-empty') return;
      document.querySelectorAll('.fobs-ad-banner-slot iframe').forEach(function (fr) {
        try {
          if (fr.contentWindow === ev.source && fr.parentElement) {
            fr.parentElement.classList.add('fobs-ad-empty');
          }
        } catch (_) {}
      });
    });
  }

  let io = null;
  function mountIframe(slot) {
    if (!slot || !slot.isConnected) return;
    if (slot.dataset.adMounted === '1') {
      const oldFrame = slot.querySelector('iframe.fobs-ad-iframe');
      if (oldFrame) oldFrame.className = 'fobs-banner-frame';
      return;
    }
    slot.dataset.adMounted = '1';
    if (io) {
      try { io.unobserve(slot); } catch (_) {}
    }
    const iframe = document.createElement('iframe');
    iframe.className = 'fobs-banner-frame';
    iframe.width = '320';
    iframe.height = '50';
    iframe.frameBorder = '0';
    iframe.scrolling = 'no';
    iframe.setAttribute('allowtransparency', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.setAttribute('title', 'Sponsored Banner');
    iframe.srcdoc = AD_SRCDOC;
    slot.innerHTML = '';
    slot.appendChild(iframe);
  }

  function isSmartTvBox() {
    try {
      if (document.documentElement.classList.contains('fobs-tv-mode')) return true;
      if (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) return true;
      return /Android TV|GoogleTV|Leanback|SmartTV|MiBOX|AFT[A-Z0-9]|BRAVIA|Tizen|Web0S/i.test(navigator.userAgent || '');
    } catch (_) {
      return false;
    }
  }

  function observeOrMount(slot) {
    if (!slot || !slot.isConnected) return;
    // Smart TV OOM protection: never spawn heavy third-party ad iframes on 1-2GB Android TV boxes
    if (isSmartTvBox()) {
      slot.style.display = 'none';
      return;
    }
    if (slot.dataset.adMounted === '1') {
      mountIframe(slot);
      return;
    }
    const hiddenParent = slot.closest('.tab-view:not(.active)');
    if (hiddenParent) return;
    if (slot.id === 'fobsAdPlayerBanner') {
      const playerOpen = document.body.classList.contains('player-open') ||
        Boolean(document.querySelector('#playerOverlay.open'));
      if (!playerOpen) return;
    }

    if (
      slot.id === 'fobsAdPlayerBanner' ||
      slot.id === 'fobsAdMeHistoryBanner' ||
      slot.id === 'fobsAdMeBottomBanner' ||
      slot.id === 'fobsAdLiveTvSearchBanner'
    ) {
      mountIframe(slot);
      return;
    }

    if (typeof IntersectionObserver === 'function') {
      if (!io) {
        io = new IntersectionObserver((entries) => {
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (entry.isIntersecting || entry.intersectionRatio > 0) {
              mountIframe(entry.target);
            }
          }
        }, { rootMargin: '600px 0px' });
      }
      io.observe(slot);
      try {
        const r = slot.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight || 720;
        if (r.height >= 0 && r.top <= vh + 600 && r.bottom >= -600) {
          mountIframe(slot);
        }
      } catch (_) {}
    } else {
      mountIframe(slot);
    }
  }

  function ensureFixedSlotsExist() {
    // 1. Player Banner: below Episodes (#seriesEpisodesWrapper), above Join FOBS Community (.floating-community-container)
    const commWrap = document.querySelector('#playerOverlay .floating-community-container, .floating-community-container');
    if (commWrap && commWrap.parentNode) {
      let pSlot = document.getElementById('fobsAdPlayerBanner');
      if (!pSlot) {
        pSlot = document.createElement('div');
        pSlot.id = 'fobsAdPlayerBanner';
        pSlot.className = 'fobs-ad-banner-slot fobs-ad-player-banner';
        pSlot.dataset.adSlot = 'player-community';
      }
      if (commWrap.previousElementSibling !== pSlot) {
        commWrap.parentNode.insertBefore(pSlot, commWrap);
      }
      observeOrMount(pSlot);
    }

    // 2. Me Tab Banner #1: directly below Recent/Watch History (.mb-history-section)
    const historySec = document.querySelector('#meView .mb-history-section');
    if (historySec && historySec.parentNode) {
      let hSlot = document.getElementById('fobsAdMeHistoryBanner');
      if (!hSlot) {
        hSlot = document.createElement('div');
        hSlot.id = 'fobsAdMeHistoryBanner';
        hSlot.className = 'fobs-ad-banner-slot fobs-ad-me-history-banner';
        hSlot.dataset.adSlot = 'me-history';
      }
      if (historySec.nextElementSibling !== hSlot) {
        historySec.parentNode.insertBefore(hSlot, historySec.nextSibling);
      }
      observeOrMount(hSlot);
    }

    // 3. Me Tab Banner #2: at very bottom of Me tab, right above Logout (#meLogoutBtn)
    const logoutBtn = document.getElementById('meLogoutBtn');
    if (logoutBtn && logoutBtn.parentNode) {
      let bSlot = document.getElementById('fobsAdMeBottomBanner');
      if (!bSlot) {
        bSlot = document.createElement('div');
        bSlot.id = 'fobsAdMeBottomBanner';
        bSlot.className = 'fobs-ad-banner-slot fobs-ad-me-bottom-banner';
        bSlot.dataset.adSlot = 'me-bottom';
      }
      if (logoutBtn.previousElementSibling !== bSlot) {
        logoutBtn.parentNode.insertBefore(bSlot, logoutBtn);
      }
      observeOrMount(bSlot);
    }

    // 4. Live TV Search Banner: right below .livetv-search-box inside #livetvView
    const ltvSearch = document.querySelector('#livetvView .livetv-search-box');
    if (ltvSearch && ltvSearch.parentNode) {
      let lsSlot = document.getElementById('fobsAdLiveTvSearchBanner');
      if (!lsSlot) {
        lsSlot = document.createElement('div');
        lsSlot.id = 'fobsAdLiveTvSearchBanner';
        lsSlot.className = 'fobs-ad-banner-slot fobs-ad-livetv-search-banner';
        lsSlot.dataset.adSlot = 'livetv-search';
      }
      if (ltvSearch.nextElementSibling !== lsSlot) {
        ltvSearch.parentNode.insertBefore(lsSlot, ltvSearch.nextSibling);
      }
      observeOrMount(lsSlot);
    }
  }

  function syncLiveTvGridBanners() {
    const view = document.getElementById('livetvView');
    const grid = document.getElementById('liveTvGrid');
    if (!view || !grid) return;

    const cards = Array.from(grid.children).filter(el => el.classList && el.classList.contains('live-channel-card'));
    let cols = 2;
    if (view.classList.contains('active')) {
      try {
        const gtc = window.getComputedStyle(grid).gridTemplateColumns || '';
        const tracks = gtc.trim().split(/\s+/).filter(t => t && t !== 'none');
        if (tracks.length >= 2) cols = tracks.length;
        else if (window.innerWidth >= 900) cols = 4;
      } catch (_) {}
    } else if (window.innerWidth >= 900) {
      cols = 4;
    }
    const step = cols * 2; // Every 2 rows (4 channels on 2-col mobile!)

    const keepAfter = new Set();
    for (let i = 0; i < cards.length; i++) {
      if ((i + 1) % step === 0) {
        keepAfter.add(cards[i]);
      }
    }

    Array.from(grid.querySelectorAll(':scope > .fobs-ad-livetv-grid-banner')).forEach(existing => {
      const prev = existing.previousElementSibling;
      if (!prev || !keepAfter.has(prev)) {
        if (io) { try { io.unobserve(existing); } catch (_) {} }
        existing.remove();
      }
    });

    let pairIdx = 0;
    cards.forEach((card) => {
      if (!keepAfter.has(card)) return;
      pairIdx++;
      let slot = card.nextElementSibling;
      if (!slot || !slot.classList.contains('fobs-ad-livetv-grid-banner')) {
        slot = document.createElement('div');
        slot.className = 'fobs-ad-banner-slot fobs-ad-livetv-grid-banner';
        slot.style.gridColumn = '1 / -1';
        slot.dataset.adSlot = 'livetv-row-' + pairIdx;
        grid.insertBefore(slot, card.nextSibling);
      }
      if (view.classList.contains('active')) {
        observeOrMount(slot);
      }
    });
  }

  function isSectionVisiblePopulated(sec) {
    if (!sec || !sec.isConnected) return false;
    if (sec.style && sec.style.display === 'none') return false;
    const list = sec.querySelector('.horizontal-scroll, .channels-grid, .grid-3-col');
    if (list && list.children.length === 0) return false;
    return true;
  }

  function syncCategoryBannersInView(viewId) {
    const view = document.getElementById(viewId);
    if (!view) return;
    const sections = Array.from(view.querySelectorAll('.content-section'));
    const visibleSections = sections.filter(isSectionVisiblePopulated);
    const keepAfter = new Set();

    for (let i = 0; i < visibleSections.length; i++) {
      if ((i + 1) % 2 === 0) {
        keepAfter.add(visibleSections[i]);
      }
    }

    // Remove category banners no longer sitting after a 2nd visible category
    Array.from(view.querySelectorAll('.fobs-ad-category-banner')).forEach(existing => {
      const prev = existing.previousElementSibling;
      if (!prev || !prev.classList.contains('content-section') || !keepAfter.has(prev)) {
        if (io) { try { io.unobserve(existing); } catch (_) {} }
        existing.remove();
      }
    });

    // Ensure one banner slot after each selected section
    let pairNum = 0;
    visibleSections.forEach((sec) => {
      if (!keepAfter.has(sec)) return;
      pairNum++;
      let slot = sec.nextElementSibling;
      if (!slot || !slot.classList.contains('fobs-ad-category-banner')) {
        slot = document.createElement('div');
        slot.className = 'fobs-ad-banner-slot fobs-ad-category-banner';
        slot.dataset.adSlot = viewId + '-pair-' + pairNum;
        sec.parentNode.insertBefore(slot, sec.nextSibling);
      }
      if (view.classList.contains('active')) {
        observeOrMount(slot);
      }
    });
  }

  let syncTimer = null;
  function syncAllAdBanners() {
    ensureAdStyles();
    ensureSurpriseButton();
    ensureFixedSlotsExist();
    ['homeView', 'movieView', 'seriesView', 'animeView'].forEach(syncCategoryBannersInView);
    syncLiveTvGridBanners();
  }
  window.fobsSyncAllAdBanners = syncAllAdBanners;

  try {
    const adMo = new MutationObserver(() => scheduleAdSync(120));
    document.querySelectorAll('.tab-view, #playerOverlay').forEach(el => {
      adMo.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
    setInterval(() => {
      try { syncAllAdBanners(); } catch (_) {}
    }, 3500);
  } catch (_) {}

  const SURPRISE_SMARTLINK_URL = 'https://directyp.org/4/bc32ceff69b3a3b1fae3e592761b7489';
  function reportSurpriseClick() {
    try {
      let apiBase = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
      if (/fobstv\.duckdns\.org/i.test(apiBase)) apiBase = 'https://fobstv.mediascopeit.tech';
      let u = null;
      try { u = window.appState?.currentUser || JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
      const ua = navigator.userAgent || '';
      const device = /Android TV|GoogleTV|Leanback|SmartTV|MiBOX/i.test(ua) || document.documentElement.classList.contains('fobs-tv-mode')
        ? 'Smart TV APK'
        : (window.FobsDesktop || /Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'));
      const payload = JSON.stringify({
        userId: (u && (u.id || u.googleId || u.email)) || localStorage.getItem('fobs_guest_uid') || 'guest',
        userName: (u && u.name) || 'Guest Viewer',
        userEmail: (u && u.email) || '',
        device,
        mediaTitle: window.appState?.currentMedia?.title || document.getElementById('playerMediaTitle')?.innerText || ''
      });
      fetch(`${apiBase}/api/analytics/surprise-click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  window.openSurpriseSmartlink = function () {
    reportSurpriseClick();
    window._fobsExternalAdOpenedAt = Date.now();
    window._fobsExternalReturnGuardUntil = Date.now() + 3000;
    try { if (typeof window.fobsMarkExternalNav === 'function') window.fobsMarkExternalNav(); } catch (_) {}
    try {
      if (typeof window.openExternalUrl === 'function') {
        window.openExternalUrl(SURPRISE_SMARTLINK_URL);
        return;
      }
    } catch (_) {}
    try {
      if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
        window.AndroidApp.openExternalUrl(SURPRISE_SMARTLINK_URL);
        return;
      }
    } catch (_) {}
    try { window.open(SURPRISE_SMARTLINK_URL, '_blank'); } catch (_) { window.location.href = SURPRISE_SMARTLINK_URL; }
  };

  function ensureSurpriseButton() {
    if (isSmartTvBox()) {
      const oldBtn = document.getElementById('btnClickForSurprise');
      if (oldBtn) oldBtn.remove();
      return;
    }
    const manualBtn = document.getElementById('btnSubManualSync');
    if (!manualBtn || !manualBtn.parentNode) return;
    let btn = document.getElementById('btnClickForSurprise');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'action-strip-btn fobs-surprise-btn';
      btn.id = 'btnClickForSurprise';
      btn.type = 'button';
      btn.title = 'ক্লিক ফর সারপ্রাইজ';
      btn.setAttribute('style', 'background: linear-gradient(135deg, rgba(245, 158, 11, 0.18), rgba(236, 72, 153, 0.18)); border-color: rgba(245, 158, 11, 0.45);');
      btn.innerHTML = '<i class="fa-solid fa-gift" style="color: #fbbf24;"></i><span style="color: #fde68a; font-weight: 700;">ক্লিক ফর সারপ্রাইজ</span>';
      btn.onclick = function () { window.openSurpriseSmartlink(); };
    }
    if (manualBtn.nextElementSibling !== btn) {
      manualBtn.parentNode.insertBefore(btn, manualBtn.nextSibling);
    }
  }

  function scheduleAdSync(delay) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncAllAdBanners, typeof delay === 'number' ? delay : 140);
  }

  function installAdHooks() {
    ['switchMainTab', 'openPlayerById', 'openPlayer', 'renderAllViews', 'renderHomeFeeds', 'renderAllMovies', 'renderAllSeries', 'renderAllAnime', 'renderDynamicMovieSections', 'renderDynamicSeriesSections', 'renderLiveTv', 'filterLiveTvCategory', 'handleLiveTvSearch', 'loadMoreLiveTvChannels'].forEach(fnName => {
      const fn = window[fnName];
      if (typeof fn === 'function' && !fn._fobsAdHooked) {
        const wrapped = function () {
          const r = fn.apply(this, arguments);
          if (fnName === 'switchMainTab' && arguments[0] === 'livetv') {
            const g = document.getElementById('liveTvGrid');
            if (g && !g.querySelector('.live-channel-card') && typeof window.renderLiveTv === 'function') {
              try { window.renderLiveTv(); } catch (_) {}
            }
          }
          scheduleAdSync(120);
          return r;
        };
        wrapped._fobsAdHooked = true;
        window[fnName] = wrapped;
      }
    });
  }

  installAdHooks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      installAdHooks();
      scheduleAdSync(1200);
    }, { once: true });
  } else {
    scheduleAdSync(1200);
  }
  setTimeout(() => { installAdHooks(); syncAllAdBanners(); }, 1800);
  setTimeout(() => { installAdHooks(); syncAllAdBanners(); }, 3400);
  let adScrollTick = false;
  const onAdScroll = () => {
    if (adScrollTick) return;
    adScrollTick = true;
    setTimeout(() => {
      adScrollTick = false;
      document.querySelectorAll('.fobs-ad-banner-slot:not([data-ad-mounted="1"])').forEach(observeOrMount);
    }, 220);
  };
  window.addEventListener('scroll', onAdScroll, { passive: true, capture: true });
  window.fobsSyncAdBanners = syncAllAdBanners;
  console.log('📢 Live OTA: Adsterra 320x50 Banner Manager v3.9.6 Active');
})();

// =============================================================================
// Rtally.site Client Player, Dynamic Quality Switcher, Seek-Resume & Download Bridge (v3.9.11 OTA)
// Ensures already-installed Mobile/TV/PC APKs switch quality without resetting to 0:00,
// auto-fallback if 4K MKV is unsupported on device, show real dynamic qualities, & download cleanly!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsRtallyOtaVer === '3.9.11') return;
  window._fobsRtallyOtaVer = '3.9.11';

  function getRtallyApiBase() {
    let base = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(base)) base = 'https://fobstv.mediascopeit.tech';
    return base;
  }

  function installRtallyOtaBridge() {
    if (typeof window.isRtallyMedia !== 'function') {
      window.isRtallyMedia = function (media, url = '') {
        const u = String(url || media?.streamUrl || media?.directStreamUrl || (Array.isArray(media?.servers) ? media.servers[0]?.url : '') || '');
        return Boolean(media?.source === 'rtally' || (media?.id && String(media.id).startsWith('rtally-')) || u.includes('/api/rtally/'));
      };
    }

    if (typeof window.extractRtallyParams !== 'function') {
      window.extractRtallyParams = function (media, ep = null, url = '') {
        const targetUrl = String(url || ep?.streamUrl || media?.streamUrl || '');
        let slug = media?.rtallySlug || '';
        if (!slug && media?.id && String(media.id).startsWith('rtally-')) slug = String(media.id).replace(/^rtally-[ms]-/i, '');
        if (!slug && targetUrl) {
          const m = targetUrl.match(/\/api\/rtally\/(?:stream|download)\/([^/?#]+)/i);
          if (m) slug = decodeURIComponent(m[1]);
        }
        const se = parseInt(ep?.seasonNumber || ep?.season || media?.seasons?.[0]?.seasonNumber || 1, 10) || 1;
        const epNum = parseInt(ep?.episodeNumber || ep?.episode || ep?.number || 1, 10) || 1;
        return { slug, se, ep: epNum };
      };
    }

    window.syncRtallyMediaInfo = async function (media, ep = null, url = '') {
      if (!media || !window.isRtallyMedia(media, url)) return null;
      const { slug, se, ep: epNum } = window.extractRtallyParams(media, ep, url);
      if (!slug) return null;
      try {
        const base = getRtallyApiBase();
        const res = await fetch(`${base}/api/rtally/info?slug=${encodeURIComponent(slug)}&se=${se}&ep=${epNum}`);
        const data = await res.json();
        if (data && data.success && Array.isArray(data.qualities) && data.qualities.length > 0 && window.appState) {
          media._rtallyInfoCache = data;
          const mapped = data.qualities.map(q => ({
            ...q,
            label: q.resolution >= 2160 ? '4K' : `${q.resolution}p`,
            url: `/api/rtally/stream/${encodeURIComponent(slug)}?${data.isSeries ? `se=${se}&ep=${epNum}&` : ''}q=${q.resolution}`,
            downloadUrl: `/api/rtally/download/${encodeURIComponent(slug)}?${data.isSeries ? `se=${se}&ep=${epNum}&` : ''}q=${q.resolution}`
          }));
          media.qualityDetails = mapped;
          if (window.appState.currentMedia?.id === media.id) {
            window.appState.availableQualities = mapped;
            if (!window.appState.userExplicitQuality && mapped[0]?.label) {
              window.appState.currentQuality = mapped[0].label;
              if (typeof window.updateQualityDisplay === 'function') {
                try { window.updateQualityDisplay(window.appState.currentQuality); } catch (_) {}
              }
            }
            if (typeof window.renderDynamicQualityButtons === 'function') {
              try { window.renderDynamicQualityButtons(mapped, window.appState.currentQuality); } catch (_) {}
            }
          }
          return data;
        }
      } catch (_) {}
      return null;
    };

    if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsRtallyWrapped311) {
      const origOpen = window.openPlayer;
      window.openPlayer = function (media) {
        const r = origOpen.apply(this, arguments);
        if (media && window.isRtallyMedia(media)) {
          setTimeout(() => window.syncRtallyMediaInfo(media, window.appState?.currentEpisode), 80);
        }
        return r;
      };
      window.openPlayer._fobsRtallyWrapped311 = true;
    }

    if (typeof window.selectQuality === 'function' && !window.selectQuality._fobsRtallyWrapped311) {
      const origSelQ = window.selectQuality;
      window.selectQuality = function (qualityArg) {
        const cm = window.appState?.currentMedia;
        const vp = document.getElementById('mainVideoPlayer');
        const curSrc = vp?.currentSrc || vp?.src || cm?.streamUrl || '';
        if (cm && window.isRtallyMedia(cm, curSrc) && curSrc.includes('/api/rtally/stream')) {
          const targetRes = parseInt(String(qualityArg || '720').replace(/4k|uhd/i, '2160'), 10) || 720;
          const targetLabel = targetRes >= 2160 ? '4K' : `${targetRes}p`;
          const prevLabel = window.appState?.currentQuality || '720p';
          const prevSrc = curSrc;
          const savedPos = (vp && isFinite(vp.currentTime) && vp.currentTime > 0) ? vp.currentTime : 0;

          const clean = curSrc.replace(/([?&])q=[^&#]*/gi, '').replace(/[?&]$/, '');
          const nextUrl = `${clean}${clean.includes('?') ? '&' : '?'}q=${targetRes}`;

          if (window.appState) {
            window.appState.userExplicitQuality = true;
            window.appState.currentQuality = targetLabel;
          }
          if (typeof window.closeQualitySheet === 'function') try { window.closeQualitySheet(); } catch (_) {}
          if (typeof window.updateQualityDisplay === 'function') try { window.updateQualityDisplay(targetLabel); } catch (_) {}

          // Resilient seek-restorer + 4K unsupported codec fallback (never reset to 00:00!)
          if (vp) {
            if (vp._fobsRtallyCleanup) { try { vp._fobsRtallyCleanup(); } catch (_) {} }
            let seekAttempts = 0;
            let fallbackDone = false;
            const restoreSeek = () => {
              if (!savedPos || savedPos < 1) return;
              if (!isFinite(vp.duration) || vp.duration <= 0) return;
              const targetT = Math.min(savedPos, Math.max(0, vp.duration - 1));
              if (Math.abs((vp.currentTime || 0) - targetT) > 1.5 && seekAttempts < 4) {
                seekAttempts++;
                try { vp.currentTime = targetT; } catch (_) {}
              }
              try { vp.dispatchEvent(new Event('timeupdate')); } catch (_) {}
            };
            const onErr = () => {
              if (fallbackDone || targetRes < 2160 || !prevSrc || prevSrc === nextUrl) return;
              fallbackDone = true;
              cleanup();
              if (typeof window.showToast === 'function') {
                window.showToast('4K এই ডিভাইসে সাপোর্ট করছে না — আগের কোয়ালিটিতে চালু হচ্ছে');
              }
              if (window.appState) window.appState.currentQuality = prevLabel;
              if (typeof window.updateQualityDisplay === 'function') try { window.updateQualityDisplay(prevLabel); } catch (_) {}
              if (typeof window.playStreamUrl === 'function') window.playStreamUrl(prevSrc, null, savedPos);
            };
            const cleanup = () => {
              vp.removeEventListener('loadedmetadata', restoreSeek);
              vp.removeEventListener('canplay', restoreSeek);
              vp.removeEventListener('playing', restoreSeek);
              vp.removeEventListener('error', onErr);
              clearTimeout(guardTimer);
              vp._fobsRtallyCleanup = null;
            };
            vp.addEventListener('loadedmetadata', restoreSeek);
            vp.addEventListener('canplay', restoreSeek);
            vp.addEventListener('playing', restoreSeek);
            vp.addEventListener('error', onErr);
            const guardTimer = setTimeout(cleanup, 15000);
            vp._fobsRtallyCleanup = cleanup;
          }

          if (typeof window.playStreamUrl === 'function') {
            window.playStreamUrl(nextUrl, null, savedPos);
          }
          return;
        }
        return origSelQ.apply(this, arguments);
      };
      window.selectQuality._fobsRtallyWrapped311 = true;
    }

    // Rewrite MovieBox fallback queue URL to /api/rtally/download/... for already-baked APKs!
    if (window.fobsDownloadQueue && typeof window.fobsDownloadQueue.enqueue === 'function' && !window.fobsDownloadQueue._fobsRtallyWrapped311) {
      const origEnqueue = window.fobsDownloadQueue.enqueue.bind(window.fobsDownloadQueue);
      window.fobsDownloadQueue.enqueue = function (task) {
        const cm = window.appState?.currentMedia;
        if (task && cm && window.isRtallyMedia(cm)) {
          const meta = window.extractRtallyParams(cm, { seasonNumber: task.season, episodeNumber: task.episode });
          if (meta.slug) {
            const qNum = parseInt(String(task.resolution || task.quality || '720').replace(/4k|uhd/i, '2160'), 10) || 720;
            const safeTitle = encodeURIComponent(String(task.title || cm.title || 'video').replace(/[^a-zA-Z0-9_\-\u0980-\u09FF ]/g, '_'));
            const base = getRtallyApiBase();
            task.url = `${base}/api/rtally/download/${encodeURIComponent(meta.slug)}?se=${task.isSeries ? (task.season || 1) : 0}&ep=${task.isSeries ? (task.episode || 1) : 0}&q=${qNum}&title=${safeTitle}`;
          }
        }
        return origEnqueue(task);
      };
      window.fobsDownloadQueue._fobsRtallyWrapped311 = true;
    }
  }

  installRtallyOtaBridge();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installRtallyOtaBridge, { once: true });
  setTimeout(installRtallyOtaBridge, 600);
  setTimeout(installRtallyOtaBridge, 1800);
  console.log('🎬 Live OTA: Rtally Dynamic Quality, Seek-Resume & Download Bridge v3.9.11 Active');
})();

// =============================================================================
// Ads Pop Up Mandatory Click-to-Close + 20-Min Repeat Module (v3.9.8 OTA)
// - Admin configures Title, Message, Optional Image, Ad URL & Cooldown (default 20 min)
// - Cannot be closed via Back / backdrop until user clicks the Ad Link button
// - Appears after intro (never while video is playing) on launch + every 20 minutes
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsAdsPopupMgrVer === '3.9.8') return;
  window._fobsAdsPopupMgrVer = '3.9.8';

  let latestPopupCfg = null;

  function getApiBase() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  function escHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isIntroActive() {
    try {
      if (window._introFinished === true) return false;
      if (document.body && document.body.classList.contains('intro-active')) return true;
      const intro = document.getElementById('appIntroOverlay');
      if (intro) {
        const cs = window.getComputedStyle ? window.getComputedStyle(intro) : intro.style;
        if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05 && !intro.classList.contains('hidden')) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  function isVideoPlayingOrPlayerOpen() {
    try {
      if (document.body.classList.contains('player-open') || document.body.classList.contains('is-fullscreen')) return true;
      const pOv = document.getElementById('playerOverlay');
      if (pOv && pOv.classList.contains('open')) return true;
      const vp = document.getElementById('mainVideoPlayer');
      if (vp && !vp.paused && !vp.ended && vp.currentTime > 0) return true;
    } catch (_) {}
    return false;
  }

  function hasBlockingModalOpen() {
    const ids = ['announcementPopupOverlay', 'simpleLoginModalOverlay', 'editProfileModalOverlay', 'appUpdateModal'];
    for (let i = 0; i < ids.length; i++) {
      const el = document.getElementById(ids[i]);
      if (el && !el.classList.contains('hidden') && (el.classList.contains('open') || el.style.display === 'flex' || el.style.display === 'block')) {
        return true;
      }
    }
    return false;
  }

  function ensureAdsPopupStyles() {
    if (document.getElementById('fobsAdsPopupOtaStyles')) return;
    const st = document.createElement('style');
    st.id = 'fobsAdsPopupOtaStyles';
    st.textContent = `
      #fobsAdsPopupOverlay {
        position: fixed; inset: 0; z-index: 2147483600;
        background: rgba(5, 8, 16, 0.88);
        display: none; align-items: center; justify-content: center;
        padding: 18px; box-sizing: border-box;
      }
      .fobs-adspop-card {
        width: 100%; max-width: 400px;
        background: linear-gradient(160deg, #10172a 0%, #0b101d 100%);
        border: 1.5px solid rgba(244, 63, 94, 0.55);
        border-radius: 18px;
        padding: 22px 20px 20px;
        box-shadow: 0 24px 60px rgba(0,0,0,0.85);
        text-align: center; color: #f8fafc;
        position: relative;
      }
      .fobs-adspop-badge {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 4px 12px; border-radius: 99px;
        background: rgba(244, 63, 94, 0.16); color: #fda4af;
        border: 1px solid rgba(244, 63, 94, 0.4);
        font-size: 11px; font-weight: 800; letter-spacing: 0.4px;
        margin-bottom: 12px;
      }
      .fobs-adspop-img {
        width: 100%; max-height: 190px; object-fit: cover;
        border-radius: 12px; margin-bottom: 14px;
        border: 1px solid rgba(255,255,255,0.12);
        cursor: pointer;
      }
      .fobs-adspop-title {
        margin: 0 0 8px; font-size: 19px; font-weight: 800; color: #ffffff;
      }
      .fobs-adspop-msg {
        margin: 0 0 18px; font-size: 13.5px; line-height: 1.5; color: #cbd5e1;
      }
      .fobs-adspop-btn {
        width: 100%; padding: 13px 18px;
        border: none; border-radius: 12px; cursor: pointer;
        background: linear-gradient(135deg, #f43f5e 0%, #f59e0b 100%);
        color: #ffffff; font-size: 15px; font-weight: 800;
        display: flex; align-items: center; justify-content: center; gap: 8px;
        box-shadow: 0 10px 26px rgba(244, 63, 94, 0.35);
      }
      .fobs-adspop-hint {
        margin-top: 10px; font-size: 11px; color: #94a3b8;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  function installBackGuard() {
    if (typeof window.handleAndroidBack === 'function' && !window.handleAndroidBack._fobsAdsPopGuard) {
      const origBack = window.handleAndroidBack;
      const wrapped = function () {
        if (window._fobsAdsPopupLocked) {
          if (typeof window.showToast === 'function') {
            window.showToast('বিজ্ঞাপন লিংকে ক্লিক না করে এই পপআপ বন্ধ করা যাবে না!');
          }
          return true;
        }
        // Absorb accidental extra Back press immediately upon returning from external ad browser
        if (Date.now() < (window._fobsExternalReturnGuardUntil || 0)) {
          return true;
        }
        const handled = origBack.apply(this, arguments);
        if (handled) return true;
        // Double-back exit guard on home screen so accidental single Back never kills the app
        const nowTs = Date.now();
        if (!window._fobsLastHomeBackTs || (nowTs - window._fobsLastHomeBackTs) > 2200) {
          window._fobsLastHomeBackTs = nowTs;
          if (typeof window.showToast === 'function') {
            window.showToast('অ্যাপ থেকে বের হতে আরেকবার ব্যাক চাপুন');
          }
          return true;
        }
        window._fobsLastHomeBackTs = 0;
        return false;
      };
      wrapped._fobsAdsPopGuard = true;
      window.handleAndroidBack = wrapped;
    }
  }

  function shouldShowPopupNow(cfg) {
    if (!cfg || !cfg.isActive || !cfg.adUrl) return false;
    // Never show external-browser Ads Pop Up on Smart TV (TV boxes lack normal browsers & crash/exit on ACTION_VIEW)
    try {
      const ua = navigator.userAgent || '';
      if (
        document.documentElement.classList.contains('fobs-tv-mode') ||
        (window.AndroidApp && typeof window.AndroidApp.isTvDevice === 'function' && window.AndroidApp.isTvDevice()) ||
        /Android TV|GoogleTV|Leanback|SmartTV|MiBOX|AFT[A-Z0-9]|BRAVIA|Tizen|Web0S/i.test(ua)
      ) {
        return false;
      }
    } catch (_) {}
    if (isIntroActive() || isVideoPlayingOrPlayerOpen() || hasBlockingModalOpen()) return false;
    const ov = document.getElementById('fobsAdsPopupOverlay');
    if (ov && (ov.classList.contains('open') || ov.style.display === 'flex')) return false;

    const cooldownMs = Math.max(1, Number(cfg.cooldownMinutes) || 7) * 60 * 1000;
    const popId = cfg.id || 'adpop_default';
    let sessTs = 0;
    let locTs = 0;
    try { sessTs = parseInt(sessionStorage.getItem('fobs_adspop_sess_' + popId) || '0', 10) || 0; } catch (_) {}
    try { locTs = parseInt(localStorage.getItem('fobs_adspop_loc_' + popId) || '0', 10) || 0; } catch (_) {}

    if (cfg.showOnEveryLaunch !== false) {
      if (!sessTs) return true; // Fresh entry to app -> always show!
      return (Date.now() - sessTs) >= cooldownMs;
    }
    return (Date.now() - Math.max(sessTs, locTs)) >= cooldownMs;
  }

  function handleAdPopupClick(cfg) {
    const now = Date.now();
    const popId = cfg.id || 'adpop_default';
    try { sessionStorage.setItem('fobs_adspop_sess_' + popId, String(now)); } catch (_) {}
    try { localStorage.setItem('fobs_adspop_loc_' + popId, String(now)); } catch (_) {}

    window._fobsAdsPopupLocked = false;
    window._fobsExternalAdOpenedAt = Date.now();
    window._fobsExternalReturnGuardUntil = Date.now() + 3000;
    try { if (typeof window.fobsMarkExternalNav === 'function') window.fobsMarkExternalNav(); } catch (_) {}
    const ov = document.getElementById('fobsAdsPopupOverlay');
    if (ov) {
      ov.classList.remove('open');
      ov.style.display = 'none';
    }
    if (typeof window.fobsTvNavSyncFocus === 'function') setTimeout(window.fobsTvNavSyncFocus, 60);

    try {
      let u = null;
      try { u = window.appState?.currentUser || JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
      const ua = navigator.userAgent || '';
      const device = /Android TV|GoogleTV|Leanback|SmartTV|MiBOX/i.test(ua) || document.documentElement.classList.contains('fobs-tv-mode')
        ? 'Smart TV APK'
        : (window.FobsDesktop || /Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'));
      fetch(`${getApiBase()}/api/ads-popup/click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          popupId: popId,
          userId: (u && (u.id || u.googleId || u.email)) || localStorage.getItem('fobs_guest_uid') || 'guest',
          userName: (u && u.name) || 'Guest Viewer',
          userEmail: (u && u.email) || '',
          device
        }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}

    try {
      if (typeof window.openExternalUrl === 'function') {
        window.openExternalUrl(cfg.adUrl);
        return;
      }
    } catch (_) {}
    try { window.open(cfg.adUrl, '_blank'); } catch (_) { window.location.href = cfg.adUrl; }
  }

  function isOwnerAdminUser() {
    try {
      const u = window.appState?.currentUser || window.currentUser || JSON.parse(localStorage.getItem('fobs_user') || 'null');
      const email = String(u?.email || '').trim().toLowerCase();
      return email === 'admin@gmail.com';
    } catch (_) {
      return false;
    }
  }

  function dismissAdsPopupAsAdmin(cfg) {
    const now = Date.now();
    const popId = (cfg && cfg.id) || 'adpop_default';
    try { sessionStorage.setItem('fobs_adspop_sess_' + popId, String(now)); } catch (_) {}
    try { localStorage.setItem('fobs_adspop_loc_' + popId, String(now)); } catch (_) {}
    window._fobsAdsPopupLocked = false;
    const ov = document.getElementById('fobsAdsPopupOverlay');
    if (ov) {
      ov.classList.remove('open');
      ov.style.display = 'none';
    }
    if (typeof window.fobsTvNavSyncFocus === 'function') setTimeout(window.fobsTvNavSyncFocus, 60);
  }

  function showAdsPopupOverlay(cfg) {
    ensureAdsPopupStyles();
    installBackGuard();

    const isAdmin = isOwnerAdminUser();
    let ov = document.getElementById('fobsAdsPopupOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'fobsAdsPopupOverlay';
      document.body.appendChild(ov);
    }
    ov.onclick = function (e) {
      if (e.target === ov) {
        if (isOwnerAdminUser()) {
          dismissAdsPopupAsAdmin(cfg);
          return;
        }
        if (window._fobsAdsPopupLocked && typeof window.showToast === 'function') {
          window.showToast('বিজ্ঞাপন লিংকে ক্লিক না করে এই পপআপ বন্ধ করা যাবে না!');
        }
      }
    };

    const imgHtml = cfg.imageUrl
      ? `<img id="fobsAdsPopupImg" class="fobs-adspop-img" src="${escHtml(cfg.imageUrl)}" alt="Ad Offer" onerror="this.style.display='none'">`
      : '';

    const adminCloseTopBtn = isAdmin
      ? `<button type="button" id="fobsAdsPopupAdminCloseX" aria-label="Close" title="Close (Admin Only)" tabindex="0" style="position:absolute; top:12px; right:12px; width:34px; height:34px; border-radius:50%; border:1px solid rgba(255,255,255,0.22); background:rgba(15,23,42,0.85); color:#f8fafc; font-size:16px; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center;">&times;</button>`
      : '';

    const adminSkipBtn = isAdmin
      ? `<button type="button" id="fobsAdsPopupAdminSkipBtn" tabindex="0" style="margin-top:10px; width:100%; padding:9px 14px; border-radius:10px; border:1px solid rgba(148,163,184,0.35); background:rgba(30,41,59,0.75); color:#cbd5e1; font-size:12.5px; font-weight:600; cursor:pointer;">✕ Close Popup (Admin Only)</button>`
      : '';

    ov.innerHTML = `
      <div class="fobs-adspop-card" style="position:relative;">
        ${adminCloseTopBtn}
        <div class="fobs-adspop-badge"><i class="fa-solid fa-bolt"></i> SPONSORED</div>
        ${imgHtml}
        <h3 class="fobs-adspop-title">${escHtml(cfg.title || 'Special Offer')}</h3>
        <p class="fobs-adspop-msg">${escHtml(cfg.message || 'অ্যাপ ব্যবহার চালিয়ে যেতে নিচের লিংকে ক্লিক করুন।')}</p>
        <button type="button" id="fobsAdsPopupActionBtn" class="fobs-adspop-btn" tabindex="0">
          <i class="fa-solid fa-arrow-up-right-from-square"></i>
          <span>${escHtml(cfg.buttonText || 'Click & Continue')}</span>
        </button>
        ${adminSkipBtn}
        <div class="fobs-adspop-hint">${isAdmin ? 'Admin bypass active (admin@gmail.com)' : 'লিংকে ক্লিক করলেই পপআপ বন্ধ হবে'}</div>
      </div>
    `;

    const actionBtn = document.getElementById('fobsAdsPopupActionBtn');
    const imgEl = document.getElementById('fobsAdsPopupImg');
    const adminCloseX = document.getElementById('fobsAdsPopupAdminCloseX');
    const adminSkip = document.getElementById('fobsAdsPopupAdminSkipBtn');
    if (actionBtn) actionBtn.onclick = () => handleAdPopupClick(cfg);
    if (imgEl) imgEl.onclick = () => handleAdPopupClick(cfg);
    if (adminCloseX) adminCloseX.onclick = () => dismissAdsPopupAsAdmin(cfg);
    if (adminSkip) adminSkip.onclick = () => dismissAdsPopupAsAdmin(cfg);

    window._fobsAdsPopupLocked = !isAdmin;
    ov.style.display = 'flex';
    ov.classList.add('open');

    if (typeof window.fobsTvNavSyncFocus === 'function') setTimeout(window.fobsTvNavSyncFocus, 70);
    setTimeout(() => { try { (isAdmin && adminSkip ? adminSkip : actionBtn)?.focus(); } catch (_) {} }, 100);
  }

  function evaluateAndShowAdsPopup() {
    if (window.__fobsMaintenanceActive) return;
    if (latestPopupCfg && shouldShowPopupNow(latestPopupCfg)) {
      showAdsPopupOverlay(latestPopupCfg);
    }
  }

  async function fetchAdsPopupConfig() {
    try {
      const res = await fetch(`${getApiBase()}/api/ads-popup?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      latestPopupCfg = (data && data.popup && data.popup.isActive && data.popup.adUrl) ? data.popup : null;
      if (latestPopupCfg) evaluateAndShowAdsPopup();
    } catch (_) {}
  }

  window.fobsEvaluateAdsPopup = evaluateAndShowAdsPopup;
  window.fobsFetchAdsPopup = fetchAdsPopupConfig;

  // Trigger popup IMMEDIATELY upon closing video player if cooldown (7m) has elapsed!
  function hookClosePlayerForAdsPopup() {
    if (typeof window.closePlayer === 'function' && !window.closePlayer._fobsAdsCloseHook3925) {
      const origClosePlayer = window.closePlayer;
      const wrappedClosePlayer = function () {
        const res = origClosePlayer.apply(this, arguments);
        setTimeout(() => {
          try { evaluateAndShowAdsPopup(); } catch (_) {}
        }, 250);
        return res;
      };
      wrappedClosePlayer._fobsAdsCloseHook3925 = true;
      window.closePlayer = wrappedClosePlayer;
    }
  }
  hookClosePlayerForAdsPopup();
  setTimeout(hookClosePlayerForAdsPopup, 800);
  setTimeout(hookClosePlayerForAdsPopup, 2500);

  installBackGuard();
  setTimeout(installBackGuard, 1200);
  setTimeout(fetchAdsPopupConfig, 1400);
  setTimeout(evaluateAndShowAdsPopup, 3200);
  // Check 7-minute boundary every 15s + re-fetch latest admin config every 5 minutes
  setInterval(evaluateAndShowAdsPopup, 15000);
  setInterval(fetchAdsPopupConfig, 5 * 60 * 1000);
  let _wasHiddenForExternal = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      _wasHiddenForExternal = true;
    } else if (document.visibilityState === 'visible') {
      if (_wasHiddenForExternal) {
        _wasHiddenForExternal = false;
        window._fobsExternalReturnGuardUntil = Date.now() + 2000;
      }
      installBackGuard();
      evaluateAndShowAdsPopup();
    }
  });
  console.log('💎 Live OTA: Mandatory Click-to-Close Ads Pop Up + Back-Exit Guard v3.9.9 Active');
})();

// =============================================================================
// Ultra-Lightweight Mobile & WebView Rendering Engine (v3.9.9 OTA)
// - Eliminates Android WebView GPU tile eviction (blank posters & missing titles)
//   caused by triple-nested translateZ(0) + contain: content + will-change on 400+ cards
// - Removes expensive per-card box-shadows and mobile backdrop-filter blur repaints
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsUltraLightVer === '3.9.9') return;
  window._fobsUltraLightVer = '3.9.9';

  function injectUltraLightCss() {
    if (document.getElementById('fobsUltraLightEngineCss')) return;
    const st = document.createElement('style');
    st.id = 'fobsUltraLightEngineCss';
    st.textContent = `
      /* Prevent GPU layer VRAM overflow & blank card tiles on Mobile Android WebView (keep TV containment intact!) */
      html:not(.fobs-tv-mode) .horizontal-scroll,
      html:not(.fobs-tv-mode) .media-card,
      html:not(.fobs-tv-mode) .card-poster-wrap,
      html:not(.fobs-tv-mode) .card-poster-img,
      html:not(.fobs-tv-mode) .movie-grid,
      html:not(.fobs-tv-mode) .live-channel-card,
      html:not(.fobs-tv-mode) .feed-section,
      html:not(.fobs-tv-mode) .category-section,
      html:not(.fobs-tv-mode) .dynamic-section,
      html:not(.fobs-tv-mode) .tab-view {
        -webkit-transform: none !important;
        transform: none !important;
        -webkit-backface-visibility: visible !important;
        backface-visibility: visible !important;
        contain: none !important;
        content-visibility: visible !important;
        will-change: auto !important;
      }
      .media-card {
        transition: opacity 0.12s ease !important;
      }
      .media-card:active {
        transform: none !important;
        opacity: 0.82 !important;
      }
      .card-poster-wrap {
        box-shadow: none !important;
        border: 1px solid rgba(255, 255, 255, 0.06) !important;
        background-color: #171b26 !important;
      }
      .card-poster-img {
        transition: none !important;
        opacity: 1 !important;
        visibility: visible !important;
      }
      .card-title,
      .media-card-title,
      .card-meta,
      .card-subtitle {
        opacity: 1 !important;
        visibility: visible !important;
        transform: none !important;
      }
      /* Cut expensive GPU blur repaints during scroll on Android */
      .app-header,
      .bottom-nav,
      .category-pill,
      .pill-btn,
      .search-bar-wrap,
      .hero-badge,
      .live-channel-card {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      .app-header {
        background: rgba(10, 14, 24, 0.95) !important;
      }
      .bottom-nav {
        background: rgba(10, 14, 24, 0.97) !important;
      }
      .live-channel-card {
        box-shadow: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  injectUltraLightCss();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectUltraLightCss, { once: true });
  }
  console.log('⚡ Live OTA: Ultra-Lightweight Rendering Engine (Zero Blank Cards) v3.9.10 Active');
})();

// =============================================================================
// Seamless Resume (Skip Intro on Recents / Ad-Browser Return & Restore Position) (v3.9.10 OTA)
// - Fresh launch after closing from Recent Apps -> plays intro normally from start
// - Returning from Recent Apps or External Ad Browser -> skips intro & restores exact tab/scroll
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsResumeEngineVer === '3.9.10') return;
  window._fobsResumeEngineVer = '3.9.10';

  const SESS_DONE_KEY = 'fobs_intro_done_sess';
  const SESS_STATE_KEY = 'fobs_resume_state_sess';
  const EXT_RESUME_KEY = 'fobs_external_resume_v1';

  function getActiveTabName() {
    try {
      if (window.appState && window.appState.currentTab) return String(window.appState.currentTab);
      const activeBtn = document.querySelector('.nav-item.active, .bottom-nav-item.active, [data-tab].active');
      if (activeBtn && activeBtn.dataset && activeBtn.dataset.tab) return activeBtn.dataset.tab;
    } catch (_) {}
    return 'home';
  }

  function captureState() {
    return {
      tab: getActiveTabName(),
      scrollY: Math.max(0, window.scrollY || document.documentElement.scrollTop || 0),
      ts: Date.now()
    };
  }

  function saveSessionState() {
    try {
      const st = captureState();
      sessionStorage.setItem(SESS_STATE_KEY, JSON.stringify(st));
      sessionStorage.setItem(SESS_DONE_KEY, '1');
    } catch (_) {}
  }

  window.fobsMarkExternalNav = function () {
    try {
      const st = captureState();
      sessionStorage.setItem(SESS_STATE_KEY, JSON.stringify(st));
      sessionStorage.setItem(SESS_DONE_KEY, '1');
      localStorage.setItem(EXT_RESUME_KEY, JSON.stringify(st));
    } catch (_) {}
  };

  function skipIntroImmediately() {
    try {
      const ov = document.getElementById('appIntroOverlay');
      const vid = document.getElementById('appIntroVideo');
      if (vid && typeof vid.pause === 'function') {
        try { vid.pause(); } catch (_) {}
      }
      if (ov) {
        ov.style.display = 'none';
        ov.classList.add('hidden');
      }
      document.body && document.body.classList.remove('intro-active');
      if (typeof window.finishIntroAndShowApp === 'function') {
        try { window.finishIntroAndShowApp(); } catch (_) {}
      }
    } catch (_) {}
  }

  function checkAndApplyResume() {
    let resumeState = null;
    try {
      if (sessionStorage.getItem(SESS_DONE_KEY) === '1') {
        resumeState = JSON.parse(sessionStorage.getItem(SESS_STATE_KEY) || '{}') || {};
      }
    } catch (_) {}

    if (!resumeState) {
      try {
        const rawExt = localStorage.getItem(EXT_RESUME_KEY);
        if (rawExt) {
          localStorage.removeItem(EXT_RESUME_KEY);
          const parsed = JSON.parse(rawExt);
          // Only skip intro if returning from external ad/browser within 3 minutes
          if (parsed && parsed.ts && (Date.now() - parsed.ts) < 3 * 60 * 1000) {
            resumeState = parsed;
            sessionStorage.setItem(SESS_DONE_KEY, '1');
          }
        }
      } catch (_) {}
    }

    if (resumeState) {
      skipIntroImmediately();
      setTimeout(skipIntroImmediately, 120);
      setTimeout(skipIntroImmediately, 450);

      const targetTab = resumeState.tab && resumeState.tab !== 'home' ? resumeState.tab : null;
      const restorePos = () => {
        try {
          if (targetTab && typeof window.switchMainTab === 'function') {
            window.switchMainTab(targetTab);
          }
          // Always open cleanly at TOP of page (never jump to bottom of homepage!)
          window.scrollTo(0, 0);
        } catch (_) {}
      };
      setTimeout(restorePos, 200);
    }
  }

  // Mark session active once normal intro finishes
  setTimeout(() => {
    try { sessionStorage.setItem(SESS_DONE_KEY, '1'); } catch (_) {}
  }, 9000);

  let _scrollSaveTimer = null;
  window.addEventListener('scroll', () => {
    clearTimeout(_scrollSaveTimer);
    _scrollSaveTimer = setTimeout(saveSessionState, 350);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveSessionState();
    } else if (document.visibilityState === 'visible') {
      // Returning from Recent Apps -> ensure intro overlay never re-appears
      if (sessionStorage.getItem(SESS_DONE_KEY) === '1') {
        skipIntroImmediately();
      }
    }
  });

  // Wrap openExternalUrl so ANY external link click marks seamless ad/browser return
  const hookExternal = () => {
    if (typeof window.openExternalUrl === 'function' && !window.openExternalUrl._fobsResumeHooked) {
      const orig = window.openExternalUrl;
      const wrapped = function () {
        try { window.fobsMarkExternalNav(); } catch (_) {}
        return orig.apply(this, arguments);
      };
      wrapped._fobsResumeHooked = true;
      window.openExternalUrl = wrapped;
    }
  };
  hookExternal();
  setTimeout(hookExternal, 1200);

  checkAndApplyResume();
  console.log('🔄 Live OTA: Seamless Recents Resume & Intro-Skip Engine v3.9.14 Active');
})();

// =============================================================================
// Preserve Exact Admin Up/Down Order in Ongoing Section (v3.9.14 OTA)
// Overrides legacy app.js sortByReleaseDateDesc() on #ongoingList!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsOngoingOrderVer === '3.9.14') return;
  window._fobsOngoingOrderVer = '3.9.14';

  function enforceExactOngoingOrder() {
    try {
      const container = document.getElementById('ongoingList');
      const list = window.appState?.content?.ongoing;
      if (!container || !Array.isArray(list) || list.length < 2) return;
      const cards = Array.from(container.querySelectorAll('.media-card'));
      if (cards.length < 2) return;
      const byId = new Map();
      cards.forEach(c => {
        const oc = c.getAttribute('onclick') || '';
        const m = oc.match(/openPlayerById\(\s*['"][^'"]+['"]\s*,\s*['"]([^'"]+)['"]/);
        if (m && m[1]) byId.set(m[1], c);
      });
      const frag = document.createDocumentFragment();
      let matched = 0;
      list.forEach(item => {
        if (!item || !item.id) return;
        const card = byId.get(String(item.id));
        if (card) {
          frag.appendChild(card);
          byId.delete(String(item.id));
          matched++;
        }
      });
      byId.forEach(card => frag.appendChild(card));
      if (matched > 0) container.appendChild(frag);
    } catch (_) {}
  }

  function hookOngoingRender() {
    if (typeof window.renderHomeFeeds === 'function' && !window.renderHomeFeeds._fobsOngoingOrdered) {
      const orig = window.renderHomeFeeds;
      const wrapped = function () {
        const r = orig.apply(this, arguments);
        enforceExactOngoingOrder();
        return r;
      };
      wrapped._fobsOngoingOrdered = true;
      window.renderHomeFeeds = wrapped;
    }
    enforceExactOngoingOrder();
  }

  hookOngoingRender();
  setTimeout(hookOngoingRender, 1000);
  setTimeout(hookOngoingRender, 2800);
})();

// =============================================================================
// Global Intro Video Removal (Mobile, PC & TV) + Zero Ads/Popups on Smart TV (v3.9.16 OTA)
// Ensures app NEVER goes blank when intro is skipped on any APK or Web!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsNoIntroTvCleanVer === '3.9.16') return;
  window._fobsNoIntroTvCleanVer = '3.9.16';

  function injectNoIntroAndTvCleanCss() {
    let st = document.getElementById('fobsNoIntroTvCleanCss');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fobsNoIntroTvCleanCss';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = `
      /* Permanently hide startup intro video across Mobile, PC & Smart TV */
      #appIntroOverlay,
      #appIntroVideo,
      .app-intro-overlay {
        display: none !important;
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }
      /* Guarantee app UI is NEVER hidden behind intro-active rules */
      body.intro-active .app-container,
      body.intro-active #app,
      body.intro-active .main-content,
      body.intro-active .app-header,
      body.intro-active .bottom-nav {
        opacity: 1 !important;
        visibility: visible !important;
        display: flex !important;
      }
      body.intro-active .main-content {
        display: block !important;
      }
      /* Zero Ads & Zero Popups on Smart TV */
      html.fobs-tv-mode .fobs-ad-banner-slot,
      html.fobs-tv-mode .fobs-banner-frame,
      html.fobs-tv-mode #btnClickForSurprise,
      html.fobs-tv-mode .fobs-surprise-btn,
      html.fobs-tv-mode #fobsAdsPopupOverlay,
      html.fobs-tv-mode .fobs-adspop-card,
      html.fobs-tv-mode #fobsNotificationPopup,
      html.fobs-tv-mode #fobsAdminNoticeModal,
      html.fobs-tv-mode .fobs-popup-overlay {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }
    `;
  }

  function ensureAppVisibleAndRendered() {
    try {
      const vid = document.getElementById('appIntroVideo');
      if (vid) {
        try { vid.pause(); } catch (_) {}
        try { vid.muted = true; } catch (_) {}
        try { vid.dispatchEvent(new Event('ended')); } catch (_) {}
      }
      const ov = document.getElementById('appIntroOverlay');
      if (ov) {
        ov.style.display = 'none';
        ov.classList.add('hidden');
      }
      if (document.body) document.body.classList.remove('intro-active');
      if (typeof window.finishIntroAndShowApp === 'function') {
        try { window.finishIntroAndShowApp(); } catch (_) {}
      }
      // Guarantee cached content is loaded and rendered so screen is NEVER blank
      const hasData = Boolean(window.appState?.content?.movies?.length || window.appState?.content?.series?.length);
      if (!hasData && typeof window.loadCachedContent === 'function') {
        try { window.loadCachedContent(); } catch (_) {}
      }
      const trending = document.getElementById('trendingList') || document.getElementById('homeFeeds');
      const hasRenderedCards = Boolean(trending && trending.querySelector('.media-card'));
      if (!hasRenderedCards && typeof window.renderAllViews === 'function') {
        if (window.appState?.content?.movies?.length || window.appState?.content?.series?.length) {
          try { window.renderAllViews(); } catch (_) {}
        }
      }
    } catch (_) {}
  }

  // Override playAppIntroAndSync if already defined so it boots cleanly without intro
  function hookIntroBypass() {
    if (typeof window.playAppIntroAndSync === 'function' && !window.playAppIntroAndSync._fobsNoIntroV316) {
      window.playAppIntroAndSync = function () {
        ensureAppVisibleAndRendered();
        if (typeof window.syncContentWithBackend === 'function') {
          window.syncContentWithBackend({ isBackground: false, force: true })
            .then(() => ensureAppVisibleAndRendered())
            .catch(() => ensureAppVisibleAndRendered());
        }
      };
      window.playAppIntroAndSync._fobsNoIntroV316 = true;
    }
  }

  injectNoIntroAndTvCleanCss();
  hookIntroBypass();
  ensureAppVisibleAndRendered();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectNoIntroAndTvCleanCss();
      hookIntroBypass();
      ensureAppVisibleAndRendered();
    }, { once: true });
  }
  setTimeout(() => { hookIntroBypass(); ensureAppVisibleAndRendered(); }, 150);
  setTimeout(() => { ensureAppVisibleAndRendered(); }, 800);
  setTimeout(() => { ensureAppVisibleAndRendered(); }, 2200);
  console.log('🚀 Live OTA: Safe Instant Launch (No Intro, Zero Blank Screen) + TV Clean v3.9.17 Active');
})();

// =============================================================================
// Ultra-Fast Lite Catalog (~350KB gzipped vs 63MB!) + On-Demand Lazy Series Episodes (v3.9.17 OTA)
// Cuts app startup network transfer by >98% and slashes Mobile/TV/PC RAM usage!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsLiteCatalogEngineVer === '3.9.17') return;
  window._fobsLiteCatalogEngineVer = '3.9.17';

  function getApiBaseSafe() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  // 1. Transparently upgrade /api/content -> /api/content?lite=1 + ETag 304 Cache API for ALL installed APKs
  if (typeof window.fetch === 'function' && !window.fetch._fobsLiteIntercepted) {
    const origFetch = window.fetch.bind(window);
    const wrappedFetch = async function (input, init) {
      try {
        if (typeof input === 'string' && /\/api\/content(\?|$)/i.test(input)) {
          if (!/[?&](?:lite|full)=/i.test(input)) {
            input = input + (input.includes('?') ? '&lite=1' : '?lite=1');
          }
          // Strip cache-busting _t=... so server ETag 304 works
          const cleanUrl = input.replace(/([?&])_t=\d+&?/g, '$1').replace(/[?&]$/, '');
          if (typeof window.caches !== 'undefined' && (!init || !init.method || init.method.toUpperCase() === 'GET')) {
            try {
              const cache = await window.caches.open('fobs-content-cache-v1');
              const cachedResp = await cache.match(cleanUrl);
              const cachedEtag = cachedResp ? cachedResp.headers.get('ETag') : null;
              const nextInit = { ...(init || {}), headers: { ...((init && init.headers) || {}) } };
              if (cachedEtag) nextInit.headers['If-None-Match'] = cachedEtag;
              const netResp = await origFetch(cleanUrl, nextInit);
              if (netResp.status === 304 && cachedResp) {
                return cachedResp.clone();
              }
              if (netResp.ok) {
                cache.put(cleanUrl, netResp.clone()).catch(() => {});
              }
              return netResp;
            } catch (_) {
              return origFetch(cleanUrl, init);
            }
          }
          input = cleanUrl;
        }
      } catch (_) {}
      return origFetch(input, init);
    };
    wrappedFetch._fobsLiteIntercepted = true;
    window.fetch = wrappedFetch;
  }

  // 2. Lazy-load full seasons & episodes on demand (~15ms) whenever a lite series is opened
  const episodeHydrateCache = new Map();
  async function hydrateLiteSeriesIfNeeded(media) {
    if (!media || typeof media !== 'object') return media;
    const isSeries = media.type === 'series' || String(media.id || '').startsWith('mb-s-') || String(media.id || '').startsWith('rtally-s-') || String(media.id || '').startsWith('kdm-s-') || String(media.id || '').startsWith('hdhub-s-') || Array.isArray(media.seasons);
    if (!isSeries) return media;
    const hasEps = (Array.isArray(media.episodes) && media.episodes.length > 0) ||
      (Array.isArray(media.seasons) && media.seasons.some(s => Array.isArray(s?.episodes) && s.episodes.length > 0));
    if (hasEps && !media._isLite) return media;

    const sid = String(media.id || media.subjectId || '').trim();
    if (!sid) return media;

    if (episodeHydrateCache.has(sid)) {
      const cached = episodeHydrateCache.get(sid);
      media.seasons = cached.seasons;
      media.episodes = cached.episodes;
      media.totalEpisodes = cached.totalEpisodes;
      media._isLite = false;
      return media;
    }

    try {
      const res = await fetch(`${getApiBaseSafe()}/api/series/${encodeURIComponent(sid)}/episodes`, { cache: 'no-store' });
      const data = await res.json();
      if (data && data.ok) {
        const seasons = Array.isArray(data.seasons) ? data.seasons : [];
        const episodes = Array.isArray(data.episodes) && data.episodes.length > 0
          ? data.episodes
          : (seasons[0]?.episodes || []);
        media.seasons = seasons;
        media.episodes = episodes;
        media.totalEpisodes = data.totalEpisodes || episodes.length;
        media.episodesCount = media.totalEpisodes;
        media._isLite = false;
        episodeHydrateCache.set(sid, { seasons, episodes, totalEpisodes: media.totalEpisodes });
      }
    } catch (_) {}
    return media;
  }

  function hookLitePlayerOpeners() {
    if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsLiteSeriesWrapped) {
      const origOpen = window.openPlayer;
      const wrappedOpen = function (media) {
        const args = Array.from(arguments);
        const reqToken = `${media?.id || ''}_${Date.now()}`;
        window._fobsInstantOpenToken = reqToken;
        window._fobsPlayGen = (window._fobsPlayGen || 0) + 1;
        window._fobsVideoStartingUntil = Date.now() + 3500;
        if (window._fobsSecondVidWatchdog) {
          clearTimeout(window._fobsSecondVidWatchdog);
          window._fobsSecondVidWatchdog = null;
        }
        try {
          if (window.activeHlsPlayer && typeof window.activeHlsPlayer.destroy === 'function') {
            window.activeHlsPlayer.destroy();
            window.activeHlsPlayer = null;
          }
          if (window.appState) {
            window.appState.currentAudioTrack = null;
            window.appState.hlsAudioOptions = [];
          }
          const vpReset = document.getElementById('mainVideoPlayer');
          if (vpReset) {
            vpReset._ignoreErrors = false;
            vpReset._isChangingTrack = false;
            const pImg = (media && (media.backdrop || media.cover || media.poster)) || '';
            if (pImg) vpReset.setAttribute('poster', pImg);
            vpReset.autoplay = true;
            vpReset.playsInline = true;
            vpReset.preload = 'auto';
            if (!vpReset._fobsAutoPlayHooked) {
              vpReset._fobsAutoPlayHooked = true;
              vpReset.addEventListener('canplay', () => {
                if (window._fobsVideoStartingUntil && Date.now() < window._fobsVideoStartingUntil && vpReset.paused) {
                  vpReset.play().catch(() => {});
                }
              });
            }
          }
          const tEl = document.getElementById('playerMediaTitle') || document.getElementById('playerTitle');
          if (tEl) tEl.textContent = (media && media.title) ? media.title : 'লোড হচ্ছে...';
          const mEl = document.getElementById('playerMediaMeta');
          if (mEl) mEl.innerHTML = '<span>তথ্য লোড হচ্ছে, একটু অপেক্ষা করুন...</span>';
          const subOv = document.getElementById('customSubtitleOverlay');
          if (subOv) subOv.style.display = 'none';
          const subTxt = document.getElementById('customSubtitleCueText');
          if (subTxt) subTxt.textContent = '';
          const ptTime = document.getElementById('portraitTimeDisplay');
          if (ptTime) ptTime.textContent = '00:00/00:00';
        } catch (_) {}

        const isSeries = media && (media.type === 'series' || Array.isArray(media.seasons) || String(media.id || '').startsWith('mb-s-'));
        const needsHydrate = isSeries && (media._isLite || !(Array.isArray(media.episodes) && media.episodes.length > 0));
        if (needsHydrate) {
          try {
            const overlay = document.getElementById('playerOverlay');
            if (overlay) {
              overlay.style.setProperty('display', 'flex', 'important');
              overlay.classList.add('open');
              document.body.classList.add('player-open');
            }
            const epRow = document.getElementById('episodesListRow');
            if (epRow) epRow.innerHTML = '<div style="padding:8px 4px;font-size:12px;color:#94a3b8;">এপিসোড লোড হচ্ছে, একটু অপেক্ষা করুন...</div>';
            const lsCur = document.getElementById('lsCurrentTime');
            if (lsCur) lsCur.textContent = '00:00';
            const lsDur = document.getElementById('lsTotalDuration');
            if (lsDur) lsDur.textContent = '00:00';
            const subId = media.subjectId || String(media.id || '').replace(/^mb-s-/, '');
            if (subId && /^\d+$/.test(subId)) {
              const dp = media.detailPath ? `&path=${encodeURIComponent(media.detailPath)}` : '';
              const warmUrl = `${getApiBaseSafe()}/api/moviebox/stream?id=${encodeURIComponent(subId)}${dp}&se=1&ep=1`;
              fetch(warmUrl, { headers: { Range: 'bytes=0-1' }, cache: 'no-store' }).catch(() => {});
            }
            const loader = document.getElementById('videoLoader');
            if (loader) loader.classList.add('active');
          } catch (_) {}

          Promise.race([
            hydrateLiteSeriesIfNeeded(media),
            new Promise(r => setTimeout(() => r(media), 1800))
          ]).then(() => {
            if (window._fobsInstantOpenToken !== reqToken) return;
            const ov = document.getElementById('playerOverlay');
            if (ov && !ov.classList.contains('open')) return; // User already pressed Back
            origOpen.apply(this, args);
          });
          return;
        }
        return origOpen.apply(this, args);
      };
      wrappedOpen._fobsLiteSeriesWrapped = true;
      window.openPlayer = wrappedOpen;
    }
  }

  hookLitePlayerOpeners();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookLitePlayerOpeners, { once: true });
  setTimeout(hookLitePlayerOpeners, 500);
  setTimeout(hookLitePlayerOpeners, 1800);
  console.log('⚡ Live OTA: Ultra-Fast Lite Catalog + Lazy Episodes Engine v3.9.17 Active');
})();

// =============================================================================
// Zero-Blink Smooth Rendering & Ad-Slot Layout Isolation Shield (v3.9.18 OTA)
// Eliminates screen flashes caused by duplicate re-renders, 45s notice reflows,
// and WebView ad-iframe compositing jumps on Mobile, PC & TV!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsAntiBlinkVer === '3.9.18') return;
  window._fobsAntiBlinkVer = '3.9.18';

  // 1. Isolate ad banner slot layout & paint so mounting an iframe never blinks the viewport
  function injectAntiBlinkCss() {
    let st = document.getElementById('fobsAntiBlinkCss3918');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fobsAntiBlinkCss3918';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = `
      .fobs-ad-banner-slot {
        min-height: 54px !important;
        overflow: hidden !important;
        contain: layout style paint !important;
      }
      .fobs-ad-banner-slot iframe {
        display: block !important;
        border: 0 !important;
        background: transparent !important;
      }
      #runningNoticeBar {
        contain: layout style !important;
      }
      /* Fix Watch History slider thumbnails (class .mb-h-thumb was missing width/height/object-fit in style.css!) */
      html:not(.fobs-tv-mode) .mb-h-card {
        width: 104px !important;
        flex: 0 0 104px !important;
      }
      html:not(.fobs-tv-mode) .mb-h-thumb-wrap {
        width: 100% !important;
        height: 148px !important;
        border-radius: 10px !important;
        overflow: hidden !important;
        background: #171b26 !important;
      }
      .mb-h-thumb,
      .mb-h-thumb-img {
        width: 100% !important;
        height: 100% !important;
        object-fit: cover !important;
        object-position: center top !important;
        display: block !important;
        opacity: 1 !important;
        visibility: visible !important;
      }
      .hero-slider-track,
      .hero-slide {
        -webkit-backface-visibility: hidden !important;
        backface-visibility: hidden !important;
      }
    `;
  }

  // 2. Skip redundant renderAllViews when catalog signature has not changed & home cards already exist
  function getCatalogFingerprint() {
    try {
      const c = window.appState?.content;
      if (!c) return '';
      if (c._catalogVersion) return `v:${c._catalogVersion}`;
      const m = c.movies || [];
      const s = c.series || [];
      const l = c.liveTv || [];
      const og = c.ongoing || [];
      const tr = (c.curatedTrending && c.curatedTrending.home) || [];
      return `${m.length}:${s.length}:${l.length}:${og.length}|${m.slice(0, 5).map(x => x?.id).join(',')}|${s.slice(0, 5).map(x => x?.id).join(',')}|${tr.slice(0, 10).join(',')}|${og.slice(0, 20).map(x => `${x?.id}:${x?.badgeBottom || ''}`).join(',')}`;
    } catch (_) { return ''; }
  }

  function installAntiBlinkHooks() {
    if (typeof window.renderAllViews === 'function' && !window.renderAllViews._fobsAntiBlink3918) {
      const origRenderAll = window.renderAllViews;
      const wrappedRenderAll = function () {
        const sig = getCatalogFingerprint();
        const hasCards = Boolean(document.querySelector('#homeView .media-card, #trendingList .media-card'));
        const now = Date.now();
        if (hasCards && sig && window._fobsLastRenderAllSig === sig && (now - (window._fobsLastRenderAllTs || 0)) < 15000) {
          return;
        }
        window._fobsLastRenderAllSig = sig;
        window._fobsLastRenderAllTs = now;
        return origRenderAll.apply(this, arguments);
      };
      wrappedRenderAll._fobsAntiBlink3918 = true;
      window.renderAllViews = wrappedRenderAll;
    }
  }

  injectAntiBlinkCss();
  installAntiBlinkHooks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectAntiBlinkCss();
      installAntiBlinkHooks();
    }, { once: true });
  }
  setTimeout(installAntiBlinkHooks, 600);
  setTimeout(installAntiBlinkHooks, 2000);
  console.log('✨ Live OTA: Zero-Blink Smooth Rendering Shield v3.9.18 Active');
})();

// =============================================================================
// Turbo On-Demand Tab Rendering + Lean Row Cap (v3.9.19 OTA)
// Stops older APKs from freezing Home by rendering hidden Movie/Series tabs on startup,
// and caps horizontal rows to 14 cards (12 on TV) for 60 FPS scrolling!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsTurboRenderVer === '3.9.19') return;
  window._fobsTurboRenderVer = '3.9.19';

  function isTvEnvSafe() {
    try {
      if (document.documentElement.classList.contains('fobs-tv-mode')) return true;
      return /Android TV|GoogleTV|Leanback|SmartTV|MiBOX|AFT[A-Z0-9]|BRAVIA|Tizen|Web0S/i.test(navigator.userAgent || '');
    } catch (_) { return false; }
  }

  function installTurboHooks() {
    // 1. Cap renderCategoryList rows to 14 (12 on TV) for already-installed APKs
    if (typeof window.renderCategoryList === 'function' && !window.renderCategoryList._fobsTurbo3919) {
      const origCat = window.renderCategoryList;
      const wrappedCat = function (containerId, items, isRanked, isSeries) {
        const cap = isTvEnvSafe() ? 12 : 14;
        const slimItems = Array.isArray(items) && items.length > cap ? items.slice(0, cap) : items;
        return origCat.call(this, containerId, slimItems, isRanked, isSeries);
      };
      wrappedCat._fobsTurbo3919 = true;
      window.renderCategoryList = wrappedCat;
    }

    // 2. Make renderAllViews render ONLY the active tab (never freeze Home with background Movie/Series renders!)
    if (typeof window.renderAllViews === 'function' && !window.renderAllViews._fobsTurbo3919) {
      const wrappedRenderAll = function () {
        const st = window.appState || {};
        st._fobsSpecialIdSet = null;
        st._moviesRendered = false;
        st._seriesRendered = false;
        st._animeRendered = false;
        const tab = st.activeTab || 'home';
        try {
          if (tab === 'movie' && typeof window.renderAllMovies === 'function') {
            window.renderAllMovies();
            st._moviesRendered = true;
          } else if (tab === 'series' && typeof window.renderAllSeries === 'function') {
            window.renderAllSeries();
            st._seriesRendered = true;
          } else if (tab === 'anime' && typeof window.renderAllAnime === 'function') {
            window.renderAllAnime();
            st._animeRendered = true;
          } else if (tab === 'livetv' && typeof window.renderLiveTv === 'function') {
            window.renderLiveTv();
          } else {
            if (typeof window.renderHeroBanner === 'function') window.renderHeroBanner();
            if (typeof window.renderHomeFeeds === 'function') window.renderHomeFeeds();
          }
        } catch (_) {}
      };
      wrappedRenderAll._fobsTurbo3919 = true;
      window.renderAllViews = wrappedRenderAll;
    }

    // 3. Render Movie / Series / Anime tabs lazily on first tap in switchMainTab
    if (typeof window.switchMainTab === 'function' && !window.switchMainTab._fobsTurbo3919) {
      const origSwitch = window.switchMainTab;
      const wrappedSwitch = function (tabName) {
        const st = window.appState || {};
        try {
          if (tabName === 'movie' && !st._moviesRendered && st.content?.movies?.length && typeof window.renderAllMovies === 'function') {
            window.renderAllMovies();
            st._moviesRendered = true;
          } else if (tabName === 'series' && !st._seriesRendered && st.content?.series?.length && typeof window.renderAllSeries === 'function') {
            window.renderAllSeries();
            st._seriesRendered = true;
          } else if (tabName === 'anime' && !st._animeRendered && (st.content?.movies?.length || st.content?.series?.length) && typeof window.renderAllAnime === 'function') {
            window.renderAllAnime();
            st._animeRendered = true;
          }
        } catch (_) {}
        return origSwitch.apply(this, arguments);
      };
      wrappedSwitch._fobsTurbo3919 = true;
      window.switchMainTab = wrappedSwitch;
    }
  }

  installTurboHooks();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installTurboHooks, { once: true });
  setTimeout(installTurboHooks, 500);
  setTimeout(installTurboHooks, 1800);
  console.log('🚀 Live OTA: Turbo On-Demand Tab & Lean Row Engine v3.9.19 Active');
})();

// =============================================================================
// Info Sheet 2nd-Click Fix + Rich Media Info + Watch History Live Poster Fix (v3.9.20 OTA)
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsInfoAndHistFixVer === '3.9.20') return;
  window._fobsInfoAndHistFixVer = '3.9.20';

  function getApiBaseSafe() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  function resolveLivePoster(h) {
    if (!h) return 'assets/fobs_logo.png';
    let raw = h.poster || h.cover || h.backdrop || h.image || '';
    try {
      const id = String(h.id || h.mediaId || '').trim();
      const tKey = String(h.title || '').trim().toLowerCase();
      const c = window.appState?.content;
      if (c) {
        const all = [...(c.movies || []), ...(c.series || [])];
        const hit = all.find(x => x && (
          (id && (String(x.id) === id || String(x.subjectId) === id)) ||
          (tKey && String(x.title || '').trim().toLowerCase() === tKey)
        ));
        if (hit && (hit.poster || hit.cover || hit.backdrop)) {
          raw = hit.poster || hit.cover || hit.backdrop;
        }
      }
    } catch (_) {}
    if (!raw) return 'assets/fobs_logo.png';
    return typeof window.getOptimizedPoster === 'function' ? window.getOptimizedPoster(raw) : raw;
  }

  function patchDetailsSheetAndHistory() {
    if (!document.getElementById('fobsMetaWrapFix3944')) {
      try {
        const st = document.createElement('style');
        st.id = 'fobsMetaWrapFix3944';
        st.textContent = '.media-meta-line{flex-wrap:wrap!important;white-space:normal!important;overflow:visible!important;}.details-sheet-scroll{overflow-x:hidden!important;box-sizing:border-box!important;}.details-media-meta-wrap{min-width:0!important;flex:1!important;}.details-meta-line{flex-wrap:wrap!important;}';
        document.head.appendChild(st);
      } catch (_) {}
    }
    // 1. Fix closeDetailsSheet & openDetailsSheet so 2nd+ clicks ALWAYS open & show real full info
    if (!window._fobsDetailsSheetPatched3946) {
      window._fobsDetailsSheetPatched3946 = true;
      // Clear hardcoded "Epic - First Semester [Hindi]" placeholder immediately on player open
      if (typeof window.openPlayer === 'function' && !window.openPlayer._fobsClearEpic3945) {
        const origOpenPlayer3945 = window.openPlayer;
        window.openPlayer = function (media) {
          try {
            const tEl = document.getElementById('playerMediaTitle');
            const mEl = document.getElementById('playerMediaMeta');
            if (tEl) tEl.textContent = (media && media.title) ? media.title : 'লোড হচ্ছে...';
            if (mEl && (!media || !media.title)) mEl.innerHTML = '<span>তথ্য লোড হচ্ছে, একটু অপেক্ষা করুন...</span>';
          } catch (_) {}
          return origOpenPlayer3945.apply(this, arguments);
        };
        window.openPlayer._fobsClearEpic3945 = true;
      }

      window.closeDetailsSheet = function (e) {
        if (e && e.target !== document.getElementById('moreDetailsOverlay') && !e.target.closest('.sheet-close-btn')) {
          return;
        }
        const overlay = document.getElementById('moreDetailsOverlay');
        if (overlay) {
          overlay.classList.remove('open');
          overlay.style.display = 'none';
        }
      };

      window.openDetailsSheet = function (customMedia = null) {
        const media = customMedia || window.appState?.currentMedia;
        if (!media) return;
        const overlay = document.getElementById('moreDetailsOverlay');
        const content = document.getElementById('detailsSheetContent');
        if (!overlay || !content) return;

        overlay.style.removeProperty('display');
        overlay.style.display = 'flex';
        overlay.classList.add('open');

        const safeText = (v) => String(v ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const getGenreStr = (m) => {
          if (Array.isArray(m.genres) && m.genres.length) return m.genres.join(', ');
          if (typeof m.genre === 'string' && m.genre.trim()) return m.genre.trim();
          if (typeof m.genres === 'string' && m.genres.trim()) return m.genres.trim();
          return m.category || 'Drama';
        };
        const renderBody = (m) => {
          const rating = m.imdbRating || m.rating || '8.0';
          const genre = getGenreStr(m);
          const country = m.country || m.countryName || m.industry || '';
          const year = m.year || '2026';
          const lang = m.dubLanguage || m.language || m.selectedAudio || '';
          const isSer = m.type === 'series' || Array.isArray(m.seasons) || String(m.id || '').startsWith('mb-s-') || String(m.id || '').startsWith('rtally-s-') || String(m.id || '').startsWith('kdm-s-');
          const epMeta = isSer
            ? `${m.seasonsCount || (Array.isArray(m.seasons) ? m.seasons.length : 1)} Season${(m.seasonsCount || 1) > 1 ? 's' : ''}${m.episodesCount || m.totalEpisodes ? ` • ${m.episodesCount || m.totalEpisodes} Episodes` : ''}`
            : (m.duration || '');
          const desc = (m.description || m.overview || '').trim() || 'No synopsis available for this title yet.';
          const posterUrl = resolveLivePoster(m);
          let cast = [];
          if (Array.isArray(m.cast) && m.cast.length > 0) cast = m.cast;
          else if (typeof m.cast === 'string' && m.cast.trim()) {
            cast = m.cast.split(',').map(name => ({ name: name.trim(), character: 'Cast', photo: '' })).filter(x => x.name);
          }

          content.innerHTML = `
            <div class="details-media-head">
              <div class="details-poster-wrap">
                <img src="${posterUrl}" alt="${safeText(m.title)}" class="details-media-poster" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
                <div class="poster-zoom-btn"><i class="fa-solid fa-magnifying-glass-plus"></i></div>
              </div>
              <div class="details-media-meta-wrap">
                <div class="details-media-title">${safeText(m.title || 'Untitled')}</div>
                <div class="details-meta-line">
                  <i class="fa-solid fa-film"></i>
                  <span class="star-rating"><i class="fa-solid fa-star"></i> ${safeText(rating)}</span>
                  <span>${safeText(year)}</span>
                  ${country ? `<span>${safeText(country)}</span>` : ''}
                  <span>${safeText(genre.split(',')[0].trim())}</span>
                </div>
                ${(lang || epMeta) ? `<div style="font-size:12px; color:#94a3b8; margin-top:6px;">${[lang, epMeta].filter(Boolean).map(safeText).join(' • ')}</div>` : ''}
                <div style="display: flex; gap: 8px; align-items: center; margin-top: 10px;">
                  <button class="details-sheet-play-btn" style="flex: 1;" onclick="closeDetailsSheet(); openPlayer(appState.currentMedia);"><i class="fa-solid fa-play"></i> Watch Now</button>
                  <button class="details-sheet-watchlist-btn" id="detailsWatchlistBtn" onclick="toggleCurrentMediaWatchlist()" title="Add to Watchlist" style="background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 12px; color: #fff; padding: 10px 14px; cursor: pointer; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600;">
                    <i class="${(typeof window.isMediaInWatchlist === 'function' && window.isMediaInWatchlist(m.id)) ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark'}" style="color: ${(typeof window.isMediaInWatchlist === 'function' && window.isMediaInWatchlist(m.id)) ? '#ff3366' : '#fff'};"></i>
                    <span>${(typeof window.isMediaInWatchlist === 'function' && window.isMediaInWatchlist(m.id)) ? 'Saved' : 'Watchlist'}</span>
                  </button>
                </div>
              </div>
            </div>
            <div class="details-section-label">Info</div>
            <div class="details-overview-text" style="overflow-wrap:anywhere; word-break:break-word;">${safeText(desc)}</div>
            ${genre ? `<div style="font-size:12.5px; color:#94a3b8; margin-top:8px; overflow-wrap:anywhere; word-break:break-word;"><strong style="color:#e2e8f0;">Genres:</strong> ${safeText(genre)}</div>` : ''}
            ${(() => {
              if (!isSer) return '';
              if (!m._seasonInfoFetched) {
                return `
                  <div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.22); font-size:12px; color:#94a3b8; box-sizing:border-box; max-width:100%;">
                    <i class="fa-solid fa-spinner fa-spin" style="color:#38bdf8; margin-right:6px;"></i> সিজন ও এপিসোড তথ্য লোড হচ্ছে, একটু অপেক্ষা করুন...
                  </div>
                `;
              }
              const seaList = Array.isArray(m.seasons) ? m.seasons : [];
              const relPerSea = seaList.length
                ? seaList.map(s => `S${s.seasonNumber || s.season || 1}:${s.episodesCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)}`).join(', ')
                : '';
              const relTotal = seaList.reduce((a, s) => a + (s.episodesCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)), 0) || m.episodesCount || m.totalEpisodes || 0;
              const totSea = m.tmdbTotalSeasons || seaList.length || m.seasonsCount || 1;
              const totSummary = m.tmdbSeasonSummary || relPerSea;
              const lastAir = m.tmdbLastAired && m.tmdbLastAired !== '-' ? m.tmdbLastAired : '';
              const statusLbl = m.tmdbStatus || (m.isOngoing ? 'Ongoing' : 'Completed');
              if (!relTotal && !totSummary) return '';
              return `
                <div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.22); font-size:12px; line-height:1.55; color:#cbd5e1; box-sizing:border-box; max-width:100%; overflow-wrap:anywhere; word-break:break-word;">
                  <div style="font-weight:700; color:#38bdf8; margin-bottom:4px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span><i class="fa-solid fa-layer-group"></i> Season &amp; Episode Info</span>
                    <span style="font-size:11px; padding:1px 7px; border-radius:999px; background:${statusLbl === 'Ongoing' ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.18)'}; color:${statusLbl === 'Ongoing' ? '#34d399' : '#fbbf24'};">${safeText(statusLbl)}</span>
                  </div>
                  ${totSummary ? `<div><strong style="color:#e2e8f0;">Total (${totSea} Season${totSea > 1 ? 's' : ''}):</strong> ${safeText(totSummary)}</div>` : ''}
                  <div><strong style="color:#e2e8f0;">Released on App:</strong> ${relTotal} Ep${relTotal === 1 ? '' : 's'}${relPerSea ? ` (${safeText(relPerSea)})` : ''}</div>
                  ${lastAir ? `<div><strong style="color:#e2e8f0;">Latest Aired:</strong> ${safeText(lastAir)}</div>` : ''}
                </div>
              `;
            })()}
            ${cast.length > 0 ? `
              <div class="details-section-label">Starring (${cast.length})</div>
              <div class="starring-scroll-row">
                ${cast.map(c => `
                  <div class="cast-card">
                    <div class="cast-photo-wrap">
                      <img src="${c.photo || 'assets/fobs_logo.png'}" alt="${safeText(c.name)}" class="cast-photo-img" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
                    </div>
                    <div class="cast-actor-name">${safeText(c.name)}</div>
                    <div class="cast-character-name">${safeText(c.character || 'Cast')}</div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          `;
        };

        renderBody(media);
        const needsRich = !media._seasonInfoFetched || (!media._richInfoLoaded && (!media.description || String(media.description).endsWith('…') || !(Array.isArray(media.cast) && media.cast.length > 0)));
        if (needsRich && media.id) {
          const mType = (media.type === 'series' || Array.isArray(media.seasons) || String(media.id).startsWith('mb-s-') || String(media.id).startsWith('rtally-s-') || String(media.id).startsWith('kdm-s-')) ? 'series' : 'movie';
          fetch(`${getApiBaseSafe()}/api/media-info/${mType}/${encodeURIComponent(media.id)}`)
            .then(r => (r && r.ok ? r.json() : null))
            .then(info => {
              if (info && info.ok) {
                if (info.description) media.description = info.description;
                if (info.cast && info.cast.length) media.cast = info.cast;
                if (info.genre && !media.genre) media.genre = info.genre;
                if (info.country && !media.country) media.country = info.country;
                if (info.tmdbTotalSeasons) media.tmdbTotalSeasons = info.tmdbTotalSeasons;
                if (info.tmdbSeasonSummary) media.tmdbSeasonSummary = info.tmdbSeasonSummary;
                if (info.tmdbLastAired) media.tmdbLastAired = info.tmdbLastAired;
                if (info.tmdbStatus) media.tmdbStatus = info.tmdbStatus;
                if (Array.isArray(info.seasons) && info.seasons.length && (!Array.isArray(media.seasons) || !media.seasons.length)) {
                  media.seasons = info.seasons;
                }
                media._richInfoLoaded = true;
                media._seasonInfoFetched = true;
                if (overlay.classList.contains('open')) renderBody(media);
              }
            })
            .catch(() => {});
        }
        try { history.pushState({ screen: 'details' }, ''); } catch (_) {}
      };
    }

    // 2. Patch Watch History slider & full modal so every card resolves live optimized poster
    const fixHistoryImagesIn = (containerId) => {
      const el = document.getElementById(containerId);
      if (!el) return;
      let rawHist = [];
      try { rawHist = JSON.parse(localStorage.getItem('fobs_watch_history') || '[]'); } catch (_) {}
      const list = (Array.isArray(window.userHistory) && window.userHistory.length > 0) ? window.userHistory : rawHist;
      const imgs = el.querySelectorAll('img');
      imgs.forEach((img, idx) => {
        const h = list[idx];
        if (!h) return;
        const resolved = resolveLivePoster(h);
        if (resolved && img.getAttribute('src') !== resolved) {
          img.setAttribute('src', resolved);
        }
        img.onerror = function () { this.onerror = null; this.src = 'assets/fobs_logo.png'; };
      });
    };

    ['renderMeWatchHistorySlider', 'renderFullWatchHistory'].forEach(fnName => {
      const fn = window[fnName];
      if (typeof fn === 'function' && !fn._fobsHistPoster3920) {
        const wrapped = function () {
          const r = fn.apply(this, arguments);
          fixHistoryImagesIn(fnName === 'renderFullWatchHistory' ? 'historyItemsContainer' : 'mbHistorySlider');
          return r;
        };
        wrapped._fobsHistPoster3920 = true;
        window[fnName] = wrapped;
        if (fnName === 'renderMeWatchHistorySlider') window.renderMeHistorySlider = wrapped;
      }
    });
    fixHistoryImagesIn('mbHistorySlider');
  }

  patchDetailsSheetAndHistory();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', patchDetailsSheetAndHistory, { once: true });
  setTimeout(patchDetailsSheetAndHistory, 800);
  setTimeout(patchDetailsSheetAndHistory, 2500);
  console.log('ℹ️ Live OTA: Info Sheet 2nd-Click + Watch History Cover Fix v3.9.20 Active');
})();

// =============================================================================
// Coming Soon Custom Left & Right Poster Badges (v3.9.21 OTA)
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsComingBadgeVer === '3.9.21') return;
  window._fobsComingBadgeVer = '3.9.21';

  function applyComingSoonCustomBadges() {
    try {
      const upcoming = window.appState?.content?.upcoming;
      const listEl = document.getElementById('upcomingList');
      if (!listEl || !Array.isArray(upcoming) || upcoming.length === 0) return;
      const cards = listEl.querySelectorAll('.coming-card');
      cards.forEach((card, idx) => {
        const item = upcoming[idx];
        if (!item) return;
        const wrap = card.querySelector('.coming-poster-wrap');
        if (!wrap) return;
        if (item.badgeRight) {
          const rBadge = wrap.querySelector('.card-badge-right');
          if (rBadge) rBadge.textContent = item.badgeRight;
        }
        if (item.badgeLeft) {
          const oldDate = wrap.querySelector('.coming-date-badge');
          if (oldDate) oldDate.style.display = 'none';
          let lBadge = wrap.querySelector('.card-badge-left');
          if (!lBadge) {
            lBadge = document.createElement('span');
            lBadge.className = 'card-badge-left';
            wrap.appendChild(lBadge);
          }
          lBadge.textContent = item.badgeLeft;
        }
      });
    } catch (_) {}
  }

  function hookComingBadges() {
    if (typeof window.renderHomeFeeds === 'function' && !window.renderHomeFeeds._fobsComingBadge3921) {
      const orig = window.renderHomeFeeds;
      const wrapped = function () {
        const r = orig.apply(this, arguments);
        applyComingSoonCustomBadges();
        return r;
      };
      wrapped._fobsComingBadge3921 = true;
      window.renderHomeFeeds = wrapped;
    }
    applyComingSoonCustomBadges();
  }

  hookComingBadges();
  setTimeout(hookComingBadges, 800);
  setTimeout(hookComingBadges, 2400);
  console.log('🎟️ Live OTA: Coming Soon Custom Left/Right Badges v3.9.21 Active');
})();

// =============================================================================
// Instant Live Catalog Version Poller (v3.9.26 OTA)
// Checks 30-byte /api/catalog-version every 8s & immediately on app return.
// Zero bandwidth/blink when unchanged; INSTANT live update on ANY admin add/edit/ongoing change!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsFastReturnSyncVer === '3.9.26') return;
  window._fobsFastReturnSyncVer = '3.9.26';

  function getApiBaseSafe() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  let checkingVer = false;
  async function checkLiveCatalogVersion(forceTrigger = false) {
    if (checkingVer) return;
    if (document.visibilityState === 'hidden') return;
    if (document.body && document.body.classList.contains('player-open')) return;
    checkingVer = true;
    try {
      const res = await fetch(`${getApiBaseSafe()}/api/catalog-version?_t=${Date.now()}`, { cache: 'no-store' });
      if (!res || !res.ok) return;
      const data = await res.json();
      const serverVer = data && data.v ? String(data.v) : '';
      if (!serverVer) return;
      const curVer = String(window._fobsClientCatalogVer || window.appState?.content?._catalogVersion || '');
      if (!curVer) {
        window._fobsClientCatalogVer = serverVer;
        if (!forceTrigger) return;
      }
      if (serverVer !== curVer || forceTrigger) {
        window._fobsClientCatalogVer = serverVer;
        window._fobsLastRenderAllSig = '';
        window._fobsLastRenderedCatalogSig = '';
        if (typeof window.syncContentWithBackend === 'function') {
          await window.syncContentWithBackend({ isBackground: true, force: true });
        }
      }
    } catch (_) {} finally {
      checkingVer = false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkLiveCatalogVersion(false);
    }
  });
  setTimeout(() => checkLiveCatalogVersion(false), 30000);
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('player-open')) checkLiveCatalogVersion(false); }, 120000);
  console.log('⚡ Live OTA: Instant 8s Catalog Version Sync Engine v3.9.26 Active');
})();

// =============================================================================
// Auto-Updating Live Sports Matches + Real-Time Countdown Timer (v3.9.28 OTA)
// 100% Dynamic: auto-fetches upcoming & live matches, ticks countdown every 1s,
// turns into 🔴 LIVE automatically at kickoff, and removes ended matches!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsMbSportsTimerVer === '3.9.28') return;
  window._fobsMbSportsTimerVer = '3.9.28';

  let _matches = [];
  let _lastFetchTs = 0;
  let _tickerId = null;

  function getApiBaseSafe() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  function injectSportsStyles() {
    const oldSt = document.getElementById('fobsMbSportsCss3927');
    if (oldSt) oldSt.remove();
    if (document.getElementById('fobsMbSportsCss3928')) return;
    const st = document.createElement('style');
    st.id = 'fobsMbSportsCss3928';
    st.textContent = `
      #fobsMbSportsSection {
        margin: 10px 12px 14px 12px;
        padding: 12px;
        border-radius: 14px;
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.78));
        border: 1px solid rgba(56, 189, 248, 0.22);
      }
      .fobs-ms-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 10px;
      }
      .fobs-ms-title {
        font-size: 14px;
        font-weight: 800;
        color: #f8fafc;
        display: flex;
        align-items: center;
        gap: 7px;
      }
      .fobs-ms-auto-pill {
        font-size: 10px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(16, 185, 129, 0.18);
        color: #34d399;
        border: 1px solid rgba(16, 185, 129, 0.35);
      }
      .fobs-ms-strip {
        display: flex;
        gap: 10px;
        overflow-x: auto;
        padding-bottom: 4px;
        scrollbar-width: none;
      }
      .fobs-ms-strip::-webkit-scrollbar { display: none; }
      .fobs-ms-card {
        flex: 0 0 228px;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 12px;
        padding: 10px 11px;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .fobs-ms-card.is-live {
        border-color: rgba(239, 68, 68, 0.55);
        box-shadow: 0 0 14px rgba(239, 68, 68, 0.18);
      }
      .fobs-ms-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 10.5px;
      }
      .fobs-ms-league {
        color: #94a3b8;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 130px;
      }
      .fobs-ms-badge-live {
        background: #ef4444;
        color: #fff;
        font-weight: 800;
        font-size: 10px;
        padding: 2px 7px;
        border-radius: 999px;
      }
      .fobs-ms-badge-timer {
        background: rgba(56, 189, 248, 0.16);
        color: #38bdf8;
        font-weight: 700;
        font-size: 10.5px;
        padding: 2px 7px;
        border-radius: 999px;
        font-variant-numeric: tabular-nums;
      }
      .fobs-ms-teams {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .fobs-ms-team {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        text-align: center;
      }
      .fobs-ms-logo {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        object-fit: cover;
        background: #1e293b;
        border: 1px solid rgba(255,255,255,0.12);
      }
      .fobs-ms-tname {
        font-size: 11px;
        font-weight: 700;
        color: #e2e8f0;
        width: 100%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .fobs-ms-vs {
        font-size: 12px;
        font-weight: 900;
        color: #fbbf24;
        flex-shrink: 0;
      }
      @media (max-width: 768px) {
        body:not(.tv-mode) .fobs-ms-strip {
          display: flex;
          flex-direction: column;
          gap: 10px;
          overflow-x: visible;
          padding-bottom: 0;
        }
        body:not(.tv-mode) .fobs-ms-card {
          flex: none;
          width: 100%;
          box-sizing: border-box;
          padding: 12px 14px;
        }
        body:not(.tv-mode) .fobs-ms-league {
          max-width: 65%;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  function formatCountdown(msLeft) {
    if (msLeft <= 0) return '🔴 LIVE';
    const totalSec = Math.floor(msLeft / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m`;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function ensureSectionHost() {
    const view = document.getElementById('livetvView');
    const grid = document.getElementById('liveTvGrid');
    if (!view || !grid || !grid.parentNode) return null;
    let sec = document.getElementById('fobsMbSportsSection');
    if (!sec) {
      sec = document.createElement('div');
      sec.id = 'fobsMbSportsSection';
      grid.parentNode.insertBefore(sec, grid);
    }
    return sec;
  }

  function updateCountdownBadges() {
    const now = Date.now();
    document.querySelectorAll('#fobsMbSportsSection [data-ms-start]').forEach(el => {
      const startTs = Number(el.getAttribute('data-ms-start') || '0');
      const isLiveAttr = el.getAttribute('data-ms-live') === '1';
      if (isLiveAttr || (startTs > 0 && now >= startTs)) {
        el.className = 'fobs-ms-badge-live';
        el.textContent = '🔴 LIVE';
        const card = el.closest('.fobs-ms-card');
        if (card) card.classList.add('is-live');
      } else if (startTs > 0) {
        el.textContent = '⏱ ' + formatCountdown(startTs - now);
      }
    });
  }

  window.openMbLiveSportMatch = async function (matchId) {
    const match = _matches.find(m => String(m.matchId) === String(matchId));
    const toast = (msg, dur) => { try { if (typeof window.showToast === 'function') window.showToast(msg, dur || 3200); } catch (_) {} };
    if (match && !match.isLive && match.startTime && Date.now() < match.startTime) {
      toast(`⚽ ${match.title} — শুরু হতে বাকি ${formatCountdown(match.startTime - Date.now())}`, 3500);
      return;
    }
    toast('⚽ লাইভ স্পোর্টস স্ট্রিম লোড হচ্ছে...', 2000);
    try {
      const res = await fetch(`${getApiBaseSafe()}/api/mbsports/stream/${encodeURIComponent(matchId)}?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data && data.success && data.streamUrl && typeof window.openPlayer === 'function') {
        const liveMedia = {
          id: `mbsport_${matchId}`,
          title: data.title || match?.title || 'Live Sports',
          type: 'liveTv',
          category: 'Sports',
          poster: match?.poster || '',
          streamUrl: data.streamUrl,
          servers: (data.streams || []).map(s => ({ name: s.name, url: s.url, isDirect: true }))
        };
        window.openPlayer(liveMedia);
      } else if (data && data.startTime && Date.now() < data.startTime) {
        toast(`⚽ ম্যাচ এখনো শুরু হয়নি — বাকি ${formatCountdown(data.startTime - Date.now())}`, 3500);
      } else {
        toast('⚠️ এই ম্যাচের লাইভ স্ট্রিম এখনো শুরু হয়নি, কিছুক্ষণ পর চেষ্টা করুন।', 3500);
      }
    } catch (_) {
      toast('⚠️ লাইভ স্ট্রিম লোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।', 3000);
    }
  };

  function renderSportsStrip() {
    if (!_matches || _matches.length === 0) {
      const existing = document.getElementById('fobsMbSportsSection');
      if (existing) existing.style.display = 'none';
      return;
    }
    injectSportsStyles();
    const sec = ensureSectionHost();
    if (!sec) return;
    sec.style.display = 'block';
    const now = Date.now();

    sec.innerHTML = `
      <div class="fobs-ms-header">
        <div class="fobs-ms-title">⚽ Live Sports Matches</div>
        <span class="fobs-ms-auto-pill">AUTO LIVE</span>
      </div>
      <div class="fobs-ms-strip">
        ${_matches.map(m => {
          const liveNow = m.isLive || (m.startTime > 0 && now >= m.startTime);
          const badgeHtml = liveNow
            ? `<span class="fobs-ms-badge-live" data-ms-start="${m.startTime}" data-ms-live="1">🔴 LIVE</span>`
            : `<span class="fobs-ms-badge-timer" data-ms-start="${m.startTime}" data-ms-live="0">⏱ ${formatCountdown(m.startTime - now)}</span>`;
          const centerText = liveNow
            ? `${esc(m.team1?.score ?? '0')} - ${esc(m.team2?.score ?? '0')}`
            : 'VS';
          return `
            <div class="fobs-ms-card ${liveNow ? 'is-live' : ''}" onclick="openMbLiveSportMatch('${esc(m.matchId)}')">
              <div class="fobs-ms-top">
                <span class="fobs-ms-league">${esc(m.league || 'Live Sports')}</span>
                ${badgeHtml}
              </div>
              <div class="fobs-ms-teams">
                <div class="fobs-ms-team">
                  <img class="fobs-ms-logo" src="${esc(m.team1?.avatar || 'assets/fobs_logo.png')}" alt="" loading="lazy" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
                  <span class="fobs-ms-tname">${esc(m.team1?.name || 'Team 1')}</span>
                </div>
                <div class="fobs-ms-vs">${centerText}</div>
                <div class="fobs-ms-team">
                  <img class="fobs-ms-logo" src="${esc(m.team2?.avatar || 'assets/fobs_logo.png')}" alt="" loading="lazy" onerror="this.onerror=null;this.src='assets/fobs_logo.png';">
                  <span class="fobs-ms-tname">${esc(m.team2?.name || 'Team 2')}</span>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    if (!_tickerId) {
      _tickerId = setInterval(() => {
        const view = document.getElementById('livetvView');
        if (view && view.classList.contains('active')) {
          updateCountdownBadges();
        }
      }, 1000);
    }
  }

  async function fetchLiveSportsMatches(force = false) {
    const now = Date.now();
    if (!force && _matches.length > 0 && (now - _lastFetchTs) < 60000) {
      renderSportsStrip();
      return;
    }
    try {
      const res = await fetch(`${getApiBaseSafe()}/api/mbsports/matches?_t=${now}`, { cache: 'no-store' });
      if (!res || !res.ok) return;
      const data = await res.json();
      if (data && data.success && Array.isArray(data.matches)) {
        _matches = data.matches;
        _lastFetchTs = now;
        renderSportsStrip();
      }
    } catch (_) {}
  }

  function hookLiveTvForSports() {
    ['switchMainTab', 'renderLiveTv'].forEach(fnName => {
      const fn = window[fnName];
      if (typeof fn === 'function' && !fn._fobsMbSports3927) {
        const wrapped = function () {
          const r = fn.apply(this, arguments);
          if (fnName === 'renderLiveTv' || arguments[0] === 'livetv') {
            fetchLiveSportsMatches(false);
          }
          return r;
        };
        wrapped._fobsMbSports3927 = true;
        window[fnName] = wrapped;
      }
    });
  }

  hookLiveTvForSports();
  setTimeout(hookLiveTvForSports, 800);
  setTimeout(hookLiveTvForSports, 2500);
  setInterval(() => {
    const view = document.getElementById('livetvView');
    if (view && view.classList.contains('active')) {
      fetchLiveSportsMatches(true);
    }
  }, 120000);
  console.log('⚽ Live OTA: Dynamic Auto-Updating Live Sports + Countdown Timer v3.9.28 Active');
})();

// =============================================================================
// TMDB Live Autocomplete + My Requests History & Status Tracker (v3.9.29 OTA)
// - Typing in #reqTitleInput shows live TMDB recommendations with poster/year/type/rating
// - Clicking a TMDB item auto-fills Title, Year, Type, Notes + attaches TMDB poster & metadata
// - #myRequestsListContainer shows user's submitted requests with Pending / Approved / Rejected badges
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsReqTmdbVer === '3.9.29') return;
  window._fobsReqTmdbVer = '3.9.29';

  let _selectedTmdb = null;
  let _searchTimer = null;
  let _lastQuery = '';

  function getApiBaseSafe() {
    let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
    if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
    return b;
  }

  function escHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function getReqUserMeta() {
    let user = null;
    try {
      user = window.appState?.currentUser || window.currentUser || JSON.parse(localStorage.getItem('fobs_user') || localStorage.getItem('fobs_tv_user') || 'null');
    } catch (_) {}
    let deviceId = '';
    try {
      deviceId = localStorage.getItem('fobs_device_id') || localStorage.getItem('fobs_viewer_id') || '';
      if (!deviceId) {
        deviceId = 'dev_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('fobs_device_id', deviceId);
      }
    } catch (_) {}
    return {
      userId: user?.id || user?._id || user?.uid || '',
      googleId: user?.googleId || user?.uid || user?.id || 'guest',
      deviceId,
      userName: user?.name || user?.displayName || user?.username || user?.email || 'FOBS TV App User',
      userEmail: user?.email || ''
    };
  }

  function injectReqTmdbStyles() {
    if (document.getElementById('fobsReqTmdbCss3929')) return;
    const st = document.createElement('style');
    st.id = 'fobsReqTmdbCss3929';
    st.textContent = `
      .fobs-tmdb-suggest-box {
        margin-top: 6px;
        background: #0f172a;
        border: 1px solid rgba(56, 189, 248, 0.32);
        border-radius: 12px;
        overflow: hidden;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
        max-height: 300px;
        overflow-y: auto;
      }
      .fobs-tmdb-suggest-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        cursor: pointer;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        transition: background 0.14s ease;
      }
      .fobs-tmdb-suggest-item:last-child { border-bottom: none; }
      .fobs-tmdb-suggest-item:hover, .fobs-tmdb-suggest-item:active { background: rgba(56, 189, 248, 0.14); }
      .fobs-tmdb-suggest-poster {
        width: 38px;
        height: 54px;
        border-radius: 6px;
        object-fit: cover;
        background: #1e293b;
        flex-shrink: 0;
      }
      .fobs-tmdb-selected-card {
        margin-top: 8px;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        background: rgba(16, 185, 129, 0.12);
        border: 1px solid rgba(16, 185, 129, 0.4);
      }
      .fobs-myreq-card {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 10px 12px;
        margin-bottom: 10px;
        border-radius: 12px;
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.08);
      }
      .fobs-myreq-poster {
        width: 44px;
        height: 62px;
        border-radius: 8px;
        object-fit: cover;
        background: #1e293b;
        flex-shrink: 0;
      }
      .fobs-myreq-poster-fallback {
        width: 44px;
        height: 62px;
        border-radius: 8px;
        background: linear-gradient(135deg, #1e293b, #0f172a);
        border: 1px solid rgba(255,255,255,0.08);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #38bdf8;
        font-size: 18px;
        flex-shrink: 0;
      }
      .fobs-myreq-status {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10.5px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        white-space: nowrap;
      }
      .fobs-myreq-status.pending { background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }
      .fobs-myreq-status.approved { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.45); }
      .fobs-myreq-status.rejected { background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.45); }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  function clearSelectedTmdb() {
    _selectedTmdb = null;
    window._fobsSelectedTmdb3929 = null;
    const prev = document.getElementById('fobsReqTmdbSelectedCard');
    if (prev) prev.remove();
  }

  function hideSuggestBox() {
    const box = document.getElementById('fobsReqTmdbSuggest');
    if (box) box.remove();
  }

  function applyTmdbSelection(item) {
    _selectedTmdb = item;
    window._fobsSelectedTmdb3929 = item;
    hideSuggestBox();
    const titleInput = document.getElementById('reqTitleInput');
    const yearInput = document.getElementById('reqYearInput');
    const notesInput = document.getElementById('reqNotesInput');
    if (titleInput) titleInput.value = item.title || '';
    if (yearInput && item.year) yearInput.value = item.year;

    // Auto-select matching Content Type pill
    const targetType = item.type || 'Movie';
    document.querySelectorAll('#reqTypeSelector .req-type-pill').forEach(btn => {
      const dt = (btn.dataset.type || btn.textContent || '').trim().toLowerCase();
      const match = dt === targetType.toLowerCase() || (targetType === 'Web Series' && dt.includes('series'));
      btn.classList.toggle('active', match);
    });

    // Auto-fill short overview in Notes if empty
    if (notesInput && !notesInput.value.trim() && item.overview) {
      notesInput.value = item.overview;
    }

    // Show selected TMDB preview card
    const oldCard = document.getElementById('fobsReqTmdbSelectedCard');
    if (oldCard) oldCard.remove();
    if (titleInput && titleInput.parentElement) {
      const card = document.createElement('div');
      card.id = 'fobsReqTmdbSelectedCard';
      card.className = 'fobs-tmdb-selected-card';
      card.innerHTML = `
        ${item.poster ? `<img src="${escHtml(item.poster)}" class="fobs-tmdb-suggest-poster" alt="">` : ''}
        <div style="flex:1; min-width:0;">
          <div style="font-size:12.5px; font-weight:800; color:#34d399; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">✓ TMDB Auto-Filled: ${escHtml(item.title)}</div>
          <div style="font-size:11px; color:#cbd5e1; margin-top:2px;">${escHtml(item.type)} ${item.year ? '• ' + escHtml(item.year) : ''} ${item.rating ? '• ⭐ ' + escHtml(item.rating) : ''}</div>
        </div>
        <button type="button" id="fobsReqTmdbClearBtn" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;padding:4px 6px;">✕</button>
      `;
      titleInput.parentElement.appendChild(card);
      const clr = document.getElementById('fobsReqTmdbClearBtn');
      if (clr) clr.onclick = clearSelectedTmdb;
    }
  }

  function renderTmdbSuggestions(results, anchorEl) {
    hideSuggestBox();
    if (!anchorEl || !anchorEl.parentElement || !Array.isArray(results) || results.length === 0) return;
    const box = document.createElement('div');
    box.id = 'fobsReqTmdbSuggest';
    box.className = 'fobs-tmdb-suggest-box';
    results.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'fobs-tmdb-suggest-item';
      row.innerHTML = `
        ${it.poster
          ? `<img src="${escHtml(it.poster)}" class="fobs-tmdb-suggest-poster" loading="lazy" alt="">`
          : `<div class="fobs-tmdb-suggest-poster" style="display:flex;align-items:center;justify-content:center;color:#38bdf8;"><i class="fa-solid fa-film"></i></div>`}
        <div style="flex:1; min-width:0;">
          <div style="font-size:13px; font-weight:700; color:#f8fafc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(it.title)}</div>
          <div style="font-size:11px; color:#94a3b8; margin-top:2px; display:flex; align-items:center; gap:6px;">
            <span style="padding:1px 6px; border-radius:4px; background:rgba(56,189,248,0.16); color:#38bdf8; font-weight:700;">${escHtml(it.type)}</span>
            ${it.year ? `<span>${escHtml(it.year)}</span>` : ''}
            ${it.rating ? `<span style="color:#fbbf24;">⭐ ${escHtml(it.rating)}</span>` : ''}
          </div>
        </div>
        <span style="font-size:11px; color:#34d399; font-weight:700; flex-shrink:0;">Select</span>
      `;
      row.onclick = () => applyTmdbSelection(it);
      box.appendChild(row);
    });
    anchorEl.parentElement.appendChild(box);
  }

  function bindTmdbAutocomplete() {
    injectReqTmdbStyles();
    const titleInput = document.getElementById('reqTitleInput');
    if (!titleInput || titleInput._fobsTmdbBound3929) return;
    titleInput._fobsTmdbBound3929 = true;
    titleInput.addEventListener('input', () => {
      const q = titleInput.value.trim();
      if (_selectedTmdb && q !== _selectedTmdb.title) {
        clearSelectedTmdb();
      }
      if (_searchTimer) clearTimeout(_searchTimer);
      if (q.length < 2) {
        hideSuggestBox();
        return;
      }
      _searchTimer = setTimeout(async () => {
        _lastQuery = q;
        try {
          const res = await fetch(`${getApiBaseSafe()}/api/tmdb-search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
          const data = await res.json();
          if (titleInput.value.trim() !== _lastQuery) return;
          if (data && data.success && Array.isArray(data.results)) {
            renderTmdbSuggestions(data.results, titleInput);
          }
        } catch (_) {}
      }, 280);
    });
  }

  function renderMyRequestsList(requests) {
    const container = document.getElementById('myRequestsListContainer');
    const badge = document.getElementById('myRequestsCountBadge');
    if (!container) return;
    const list = Array.isArray(requests) ? requests : [];
    if (badge) badge.textContent = `${list.length} Submitted`;

    if (list.length === 0) {
      container.innerHTML = `
        <div style="text-align:center; padding: 20px 12px; color:#94a3b8; font-size:12.5px; background:rgba(15,23,42,0.55); border-radius:12px; border:1px dashed rgba(255,255,255,0.1);">
          এখনো কোনো রিকোয়েস্ট জমা দেওয়া হয়নি। উপরে নাম লিখে সাবমিট করলে এখানে স্ট্যাটাসসহ দেখাবে।
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(r => {
      const stRaw = String(r.status || 'Pending').trim();
      const stLow = stRaw.toLowerCase();
      let cls = 'pending';
      let label = '⏳ Pending';
      if (stLow === 'approved' || stLow === 'added' || stLow === 'completed' || stLow === 'fulfilled') {
        cls = 'approved';
        label = '✓ Approved';
      } else if (stLow === 'rejected' || stLow === 'declined' || stLow === 'cancelled') {
        cls = 'rejected';
        label = '✕ Rejected';
      }
      const dtStr = r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
      return `
        <div class="fobs-myreq-card">
          ${r.poster
            ? `<img src="${escHtml(r.poster)}" class="fobs-myreq-poster" loading="lazy" alt="">`
            : `<div class="fobs-myreq-poster-fallback"><i class="fa-solid fa-clapperboard"></i></div>`}
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <div style="font-size:13.5px; font-weight:700; color:#f8fafc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(r.title || 'Untitled')}</div>
              <span class="fobs-myreq-status ${cls}">${label}</span>
            </div>
            <div style="font-size:11.5px; color:#94a3b8; margin-top:4px; display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              <span>${escHtml(r.type || 'Movie')}</span>
              ${r.year ? `<span>• ${escHtml(r.year)}</span>` : ''}
              ${r.language ? `<span>• ${escHtml(r.language)}</span>` : ''}
              ${dtStr ? `<span>• ${escHtml(dtStr)}</span>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  async function loadMyRequestsHistory() {
    injectReqTmdbStyles();
    const container = document.getElementById('myRequestsListContainer');
    if (!container) return;

    let localCache = [];
    try { localCache = JSON.parse(localStorage.getItem('fobs_submitted_requests_cache') || '[]'); } catch (_) {}
    if (localCache.length > 0) renderMyRequestsList(localCache);

    const meta = getReqUserMeta();
    let reqIds = [];
    try { reqIds = JSON.parse(localStorage.getItem('fobs_submitted_requests') || '[]'); } catch (_) {}

    const params = new URLSearchParams();
    if (meta.userId) params.set('userId', meta.userId);
    if (meta.googleId && meta.googleId !== 'guest') params.set('googleId', meta.googleId);
    if (meta.deviceId) params.set('deviceId', meta.deviceId);
    if (meta.userEmail) params.set('userEmail', meta.userEmail);
    if (meta.userName) params.set('userName', meta.userName);
    if (reqIds.length > 0) params.set('requestIds', JSON.stringify(reqIds));

    try {
      const res = await fetch(`${getApiBaseSafe()}/api/requests/my-history?${params.toString()}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data && data.success && Array.isArray(data.requests)) {
        const byId = new Map();
        data.requests.forEach(r => { if (r && r.id) byId.set(String(r.id), r); });
        // Keep any very-recent local items not yet matched
        localCache.forEach(r => { if (r && r.id && !byId.has(String(r.id))) byId.set(String(r.id), r); });
        const merged = Array.from(byId.values()).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        try { localStorage.setItem('fobs_submitted_requests_cache', JSON.stringify(merged.slice(0, 50))); } catch (_) {}
        renderMyRequestsList(merged);
      }
    } catch (_) {}
  }

  const FB_GROUP_URL = 'https://www.facebook.com/share/g/1VXrc1Hc9H/';

  async function generateHdBadgePngDataUrl(info) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#060b18');
    bg.addColorStop(0.55, '#0f172a');
    bg.addColorStop(1, '#082032');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.85, H * 0.15, 20, W * 0.85, H * 0.15, 520);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    const drawStar = (cx, cy, outerR, innerR, color) => {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI / 5) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        const sx = cx + Math.cos(ang) * rad;
        const sy = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    };

    const drawCoverImage = (im, dx, dy, dw, dh) => {
      const iw = im.naturalWidth || im.width || dw;
      const ih = im.naturalHeight || im.height || dh;
      const scale = Math.max(dw / iw, dh / ih);
      const sw = dw / scale;
      const sh = dh / scale;
      const sx = (iw - sw) / 2;
      const sy = (ih - sh) / 2;
      ctx.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh);
    };

    // Load poster via CORS proxy (upgrade w185/w342 -> w500 for crisp HD)
    let posterImg = null;
    const rawPoster = String(info.poster || '').replace(/\/t\/p\/w(?:92|154|185|342)\//, '/t/p/w500/');
    if (rawPoster && /^https:\/\/image\.tmdb\.org\//i.test(rawPoster)) {
      try {
        posterImg = await new Promise((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = `${getApiBaseSafe()}/api/poster-proxy?url=${encodeURIComponent(rawPoster)}`;
        });
      } catch (_) { posterImg = null; }
    }

    // 1. Blurred cinematic backdrop
    if (posterImg) {
      ctx.save();
      try { ctx.filter = 'blur(34px) brightness(0.32) saturate(1.3)'; } catch (_) {}
      drawCoverImage(posterImg, -60, -60, W + 120, H + 120);
      ctx.restore();
    }
    const overlayGrad = ctx.createLinearGradient(0, 0, 0, H);
    overlayGrad.addColorStop(0, posterImg ? 'rgba(6, 11, 24, 0.58)' : '#070d1d');
    overlayGrad.addColorStop(0.5, posterImg ? 'rgba(10, 18, 36, 0.82)' : '#0c162d');
    overlayGrad.addColorStop(1, 'rgba(4, 8, 18, 0.97)');
    ctx.fillStyle = overlayGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle top-right & bottom-left glows
    const g1 = ctx.createRadialGradient(W * 0.85, H * 0.12, 10, W * 0.85, H * 0.12, 480);
    g1.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    g1.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    // 2. Outer glassmorphic card frame
    roundRect(36, 36, W - 72, H - 72, 40);
    ctx.fillStyle = 'rgba(9, 15, 30, 0.45)';
    ctx.fill();
    const borderGrad = ctx.createLinearGradient(36, 36, W - 36, H - 36);
    borderGrad.addColorStop(0, 'rgba(56, 189, 248, 0.75)');
    borderGrad.addColorStop(0.5, 'rgba(16, 185, 129, 0.45)');
    borderGrad.addColorStop(1, 'rgba(59, 130, 246, 0.75)');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 3. Header bar: FOBS TV pill + Content Type pill
    roundRect(78, 78, 250, 62, 31);
    const pillGrad = ctx.createLinearGradient(78, 78, 328, 140);
    pillGrad.addColorStop(0, '#06b6d4');
    pillGrad.addColorStop(1, '#2563eb');
    ctx.fillStyle = pillGrad;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('FOBS TV', 136, 119);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('CONTENT REQUEST', 350, 117);

    const typeText = String(info.type || 'Movie').toUpperCase();
    const isLiveType = typeText.includes('LIVE');
    const typeAccent = isLiveType ? '#f59e0b' : (typeText.includes('SERIES') ? '#10b981' : (typeText.includes('ANIME') ? '#a855f7' : '#38bdf8'));
    ctx.font = '800 24px sans-serif';
    const tw = Math.max(168, ctx.measureText(typeText).width + 56);
    roundRect(W - 78 - tw, 78, tw, 62, 31);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    ctx.strokeStyle = typeAccent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = typeAccent;
    ctx.fillText(typeText, W - 78 - tw + 28, 118);

    // 4. Hero Poster (400x600) with soft shadow
    const posterX = 78;
    const posterY = 184;
    const posterW = 390;
    const posterH = 585;
    if (posterImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 14;
      roundRect(posterX, posterY, posterW, posterH, 28);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.restore();

      ctx.save();
      roundRect(posterX, posterY, posterW, posterH, 28);
      ctx.clip();
      drawCoverImage(posterImg, posterX, posterY, posterW, posterH);
      ctx.restore();

      roundRect(posterX, posterY, posterW, posterH, 28);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      roundRect(posterX, posterY, posterW, posterH, 28);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fill();
      ctx.strokeStyle = typeAccent;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = typeAccent;
      ctx.font = '900 42px sans-serif';
      ctx.fillText(typeText, posterX + 54, posterY + 305);
    }

    // 5. Right-side Typography & Meta Chips
    const drawWrapped = (text, x, y, maxW, lineH, maxLines, font, color) => {
      ctx.font = font;
      ctx.fillStyle = color;
      const words = String(text || '').split(/\s+/).filter(Boolean);
      let line = '';
      let cy = y;
      let linesDrawn = 0;
      for (let i = 0; i < words.length; i++) {
        const test = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, cy);
          cy += lineH;
          linesDrawn++;
          line = words[i];
          if (linesDrawn >= maxLines - 1) break;
        } else {
          line = test;
        }
      }
      if (line && linesDrawn < maxLines) {
        while (ctx.measureText(line).width > maxW && line.length > 6) {
          line = line.slice(0, -4) + '...';
        }
        ctx.fillText(line, x, cy);
        cy += lineH;
      }
      return cy;
    };

    const infoX = 508;
    const infoMaxW = W - infoX - 78;
    let cy = drawWrapped(info.title || 'Untitled', infoX, 240, infoMaxW, 58, 4, '900 48px sans-serif', '#ffffff');
    cy += 14;

    // Meta chips row (Year, Rating with vector star, Language)
    let chipX = infoX;
    const chipY = cy;
    const chipH = 48;
    const drawChip = (label, bgCol, txtCol, hasStar) => {
      ctx.font = '800 23px sans-serif';
      const padL = hasStar ? 48 : 22;
      const cw = ctx.measureText(label).width + padL + 22;
      if (chipX + cw > W - 78) return;
      roundRect(chipX, chipY, cw, chipH, 24);
      ctx.fillStyle = bgCol;
      ctx.fill();
      if (hasStar) drawStar(chipX + 25, chipY + 23, 12, 5.5, '#fbbf24');
      ctx.fillStyle = txtCol;
      ctx.fillText(label, chipX + padL, chipY + 32);
      chipX += cw + 12;
    };
    if (info.year) drawChip(String(info.year), 'rgba(56, 189, 248, 0.18)', '#38bdf8', false);
    if (info.rating) drawChip(`${info.rating} / 10`, 'rgba(245, 158, 11, 0.2)', '#fbbf24', true);
    cy += 72;

    if (info.language) {
      ctx.font = '700 25px sans-serif';
      const lw = Math.min(infoMaxW, ctx.measureText(`Audio: ${info.language}`).width + 44);
      roundRect(infoX, cy, lw, 46, 23);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`Audio: ${info.language}`, infoX + 22, cy + 31);
      cy += 64;
    }

    if (info.tmdbId) {
      ctx.font = '800 22px sans-serif';
      ctx.fillStyle = '#34d399';
      ctx.fillText(`TMDB VERIFIED  •  #${info.tmdbId}`, infoX, cy + 12);
      cy += 46;
    }

    const noteTxt = info.notes || info.overview || 'Requested via FOBS TV Official App';
    drawWrapped(noteTxt, infoX, cy + 14, infoMaxW, 38, 6, '500 25px sans-serif', '#cbd5e1');

    // 6. Bottom Requester Card (y = 835 .. 1150)
    roundRect(78, 836, W - 156, 300, 30);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // User initial avatar circle
    const uName = String(info.userName || 'FOBS TV Viewer').trim();
    const uInit = (uName[0] || 'F').toUpperCase();
    ctx.beginPath();
    ctx.arc(154, 922, 42, 0, Math.PI * 2);
    const avGrad = ctx.createLinearGradient(112, 880, 196, 964);
    avGrad.addColorStop(0, '#06b6d4');
    avGrad.addColorStop(1, '#3b82f6');
    ctx.fillStyle = avGrad;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px sans-serif';
    ctx.fillText(uInit, 141, 935);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('REQUESTED BY', 218, 902);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px sans-serif';
    ctx.fillText(uName.slice(0, 26), 218, 948);

    const dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    ctx.font = '700 22px sans-serif';
    const dw = ctx.measureText(dateStr).width + 36;
    roundRect(W - 118 - dw, 892, dw, 46, 23);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(dateStr, W - 118 - dw + 18, 922);

    // Divider line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(118, 996);
    ctx.lineTo(W - 118, 996);
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 26px sans-serif';
    ctx.fillText('OFFICIAL FACEBOOK GROUP REQUEST', 118, 1052);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 24px sans-serif';
    ctx.fillText('Please review and upload this requested title on FOBS TV.', 118, 1096);

    // 7. Bottom Footer Branding
    ctx.fillStyle = '#64748b';
    ctx.font = '700 24px sans-serif';
    const footerTxt = 'FOBS TV OFFICIAL APP   •   fobstv.mediascopeit.tech';
    const fw = ctx.measureText(footerTxt).width;
    ctx.fillText(footerTxt, (W - fw) / 2, 1250);

    return canvas.toDataURL('image/png');
  }

  async function saveBadgePngToDevice(dataUrl, title) {
    const cleanName = String(title || 'request').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'request';
    const fileName = `FOBS_Request_${cleanName}.png`;
    let savedDownloadUrl = '';
    try {
      const res = await fetch(`${getApiBaseSafe()}/api/request-badge/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData: dataUrl, fileName })
      });
      const data = await res.json();
      if (data && data.success && (data.downloadUrl || data.url)) {
        savedDownloadUrl = `${getApiBaseSafe()}${data.downloadUrl || data.url}`;
      }
    } catch (_) {}

    if (window.AndroidApp && savedDownloadUrl) {
      if (typeof window.AndroidApp.openExternalUrl === 'function') {
        window.AndroidApp.openExternalUrl(savedDownloadUrl);
      } else if (typeof window.AndroidApp.openBrowser === 'function') {
        window.AndroidApp.openBrowser(savedDownloadUrl);
      } else {
        const a = document.createElement('a');
        a.href = savedDownloadUrl;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      return { ok: true, downloadUrl: savedDownloadUrl };
    }

    const a = document.createElement('a');
    a.href = savedDownloadUrl || dataUrl;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true, downloadUrl: savedDownloadUrl };
  }

  function openRequestBadgePopup(info, onConfirmSubmit) {
    const prev = document.getElementById('fobsReqBadgeModal');
    if (prev) prev.remove();

    const modal = document.createElement('div');
    modal.id = 'fobsReqBadgeModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(2,6,23,0.94);backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto;';
    modal.innerHTML = `
      <div style="width:100%;max-width:410px;background:linear-gradient(155deg,#0b1324 0%,#0f172a 60%,#0a1e30 100%);border:1.5px solid rgba(56,189,248,0.45);border-radius:22px;padding:15px;box-shadow:0 24px 60px rgba(0,0,0,0.8);color:#f8fafc;position:relative;">
        <button id="fobsCloseBadgeModal" type="button" style="position:absolute;top:10px;right:10px;z-index:3;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,0.2);background:rgba(15,23,42,0.85);color:#cbd5e1;font-size:15px;cursor:pointer;">✕</button>
        <div style="font-size:13px;font-weight:800;color:#38bdf8;margin-bottom:10px;padding-right:34px;">✨ আপনার HD রিকোয়েস্ট ব্যাজ প্রিভিউ</div>
        <div id="fobsBadgePreviewWrap" style="width:100%;min-height:240px;background:rgba(15,23,42,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:14px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
          <div style="color:#94a3b8;font-size:12.5px;padding:30px 14px;text-align:center;">⏳ HD ব্যাজ তৈরি হচ্ছে...</div>
        </div>
        <div style="margin-top:10px;font-size:11.5px;color:#cbd5e1;line-height:1.45;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);border-radius:10px;padding:8px 10px;">
          📌 <b>নিয়ম:</b> প্রথমে ব্যাজটি ডাউনলোড করুন। ডাউনলোড হলে নিচের ফেসবুক গ্রুপ বাটন চালু হবে — সেখানে ব্যাজটি পোস্ট করলেই রিকোয়েস্ট সাবমিট হবে।
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:11px;">
          <button id="fobsBtnDownloadBadge" type="button" style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#06b6d4,#2563eb);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">
            📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)
          </button>
          <button id="fobsBtnExtFallback" type="button" style="display:none;width:100%;padding:9px 12px;border:1px solid rgba(56,189,248,0.35);border-radius:10px;background:rgba(56,189,248,0.1);color:#38bdf8;font-size:12px;font-weight:700;cursor:pointer;">
            📂 গ্যালারিতে না পেলে ব্রাউজার দিয়ে ডাউনলোড করুন
          </button>
          <button id="fobsBtnPostFbGroup" type="button" disabled style="width:100%;padding:12px 14px;border:none;border-radius:12px;background:linear-gradient(90deg,#10b981,#059669);color:#fff;font-size:13.5px;font-weight:800;cursor:not-allowed;opacity:0.42;">
            🔒 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const dlBtn = document.getElementById('fobsBtnDownloadBadge');
    const extBtn = document.getElementById('fobsBtnExtFallback');
    const fbBtn = document.getElementById('fobsBtnPostFbGroup');
    const closeBtn = document.getElementById('fobsCloseBadgeModal');
    const previewWrap = document.getElementById('fobsBadgePreviewWrap');

    closeBtn.onclick = () => modal.remove();

    let cachedDataUrl = '';
    const renderPromise = generateHdBadgePngDataUrl(info).then((url) => {
      cachedDataUrl = url;
      if (previewWrap) {
        previewWrap.innerHTML = `<img src="${url}" style="width:100%;max-height:370px;object-fit:contain;display:block;border-radius:12px;" alt="Request Badge">`;
      }
      return url;
    }).catch(() => '');

    dlBtn.onclick = async () => {
      dlBtn.disabled = true;
      dlBtn.textContent = '⏳ ডাউনলোড হচ্ছে...';
      try {
        const dataUrl = cachedDataUrl || (await renderPromise) || (await generateHdBadgePngDataUrl(info));
        const res = await saveBadgePngToDevice(dataUrl, info.title);
        if (res && res.downloadUrl && extBtn) {
          extBtn.style.display = 'block';
          extBtn.onclick = () => {
            if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
              window.AndroidApp.openExternalUrl(res.downloadUrl);
            } else {
              window.open(res.downloadUrl, '_blank');
            }
          };
        }
        dlBtn.textContent = '✅ ব্যাজ ডাউনলোড সম্পন্ন! (আবার ডাউনলোড)';
        dlBtn.disabled = false;
        fbBtn.disabled = false;
        fbBtn.style.opacity = '1';
        fbBtn.style.cursor = 'pointer';
        fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
        if (typeof window.showToast === 'function') window.showToast('✅ HD ব্যাজ গ্যালারিতে/ডাউনলোডে সেভ হচ্ছে!');
      } catch (_) {
        dlBtn.disabled = false;
        dlBtn.textContent = '📥 রিকোয়েস্ট ব্যাজটা ডাউনলোড করুন (HD)';
        if (typeof window.showToast === 'function') window.showToast('⚠️ ব্যাজ ডাউনলোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন');
      }
    };

    fbBtn.onclick = async () => {
      if (fbBtn.disabled) return;
      fbBtn.disabled = true;
      fbBtn.textContent = '⏳ রিকোয়েস্ট সাবমিট হচ্ছে...';
      try {
        await onConfirmSubmit();
        modal.remove();
        try { window.open(FB_GROUP_URL, '_blank'); } catch (_) { location.href = FB_GROUP_URL; }
      } catch (_) {
        fbBtn.disabled = false;
        fbBtn.textContent = '📢 অফিশিয়াল ফেসবুক গ্রুপে পোস্ট করুন';
      }
    };
  }

  const enhancedSubmitMediaRequest = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    const titleInput = document.getElementById('reqTitleInput');
    const yearInput = document.getElementById('reqYearInput');
    const langSelect = document.getElementById('reqLangSelect');
    const notesInput = document.getElementById('reqNotesInput');

    const title = titleInput ? titleInput.value.trim() : '';
    const year = yearInput ? yearInput.value.trim() : '';
    const language = langSelect ? langSelect.value : 'Hindi Dubbed';
    const notes = notesInput ? notesInput.value.trim() : '';
    if (!title) {
      if (typeof window.showToast === 'function') window.showToast('⚠️ অনুগ্রহ করে মুভি বা সিরিজের নাম লিখুন');
      if (titleInput) titleInput.focus();
      return;
    }

    const meta = getReqUserMeta();
    const activePill = document.querySelector('#reqTypeSelector .req-type-pill.active, .req-type-pill.active');
    const reqType = (activePill && (activePill.dataset.type || activePill.textContent.trim())) || 'Movie';
    const isLiveTv = String(reqType || '').toLowerCase().includes('live');

    if (!isLiveTv && (!_selectedTmdb || !_selectedTmdb.tmdbId)) {
      if (typeof window.showToast === 'function') window.showToast('⚠️ অনুগ্রহ করে তালিকা থেকে TMDB-এর সঠিক মুভি/সিরিজ/অ্যানিমে সিলেক্ট করুন');
      if (titleInput) titleInput.focus();
      return;
    }

    const payload = {
      title,
      year,
      type: reqType,
      language,
      notes,
      tmdbId: _selectedTmdb?.tmdbId || '',
      poster: _selectedTmdb?.poster || '',
      backdrop: _selectedTmdb?.backdrop || '',
      rating: _selectedTmdb?.rating || '',
      overview: _selectedTmdb?.overview || '',
      userId: meta.userId,
      googleId: meta.googleId,
      deviceId: meta.deviceId,
      userName: meta.userName,
      userEmail: meta.userEmail
    };

    openRequestBadgePopup(payload, async () => {
      const res = await fetch(`${getApiBaseSafe()}/api/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (data && data.request && data.request.id) {
        const prevIds = JSON.parse(localStorage.getItem('fobs_submitted_requests') || '[]');
        if (!prevIds.includes(data.request.id)) {
          prevIds.unshift(data.request.id);
          localStorage.setItem('fobs_submitted_requests', JSON.stringify(prevIds.slice(0, 50)));
        }
        const prevCache = JSON.parse(localStorage.getItem('fobs_submitted_requests_cache') || '[]');
        prevCache.unshift(data.request);
        localStorage.setItem('fobs_submitted_requests_cache', JSON.stringify(prevCache.slice(0, 50)));
        renderMyRequestsList(prevCache);
      }
      if (typeof window.showToast === 'function') window.showToast('🎉 রিকোয়েস্ট জমা হয়েছে! ফেসবুক গ্রুপে ব্যাজটি পোস্ট করুন।');
      if (titleInput) titleInput.value = '';
      if (yearInput) yearInput.value = '';
      if (notesInput) notesInput.value = '';
      clearSelectedTmdb();
      hideSuggestBox();
      await loadMyRequestsHistory();
      const listEl = document.getElementById('myRequestsListContainer');
      if (listEl && listEl.scrollIntoView) listEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };
  enhancedSubmitMediaRequest._fobs356 = true;
  enhancedSubmitMediaRequest._fobs3929 = true;

  function hookRequestModal3929() {
    if (!window.submitMediaRequest || !window.submitMediaRequest._fobs3929) {
      window.submitMediaRequest = enhancedSubmitMediaRequest;
    }
    const origOpen = window.openMediaRequestModal;
    if (typeof origOpen === 'function' && !origOpen._fobs3929) {
      const wrappedOpen = function () {
        const r = origOpen.apply(this, arguments);
        setTimeout(() => {
          bindTmdbAutocomplete();
          loadMyRequestsHistory();
        }, 60);
        return r;
      };
      wrappedOpen._fobs3929 = true;
      window.openMediaRequestModal = wrappedOpen;
    }
    bindTmdbAutocomplete();
  }

  hookRequestModal3929();
  setTimeout(hookRequestModal3929, 400);
  setTimeout(hookRequestModal3929, 1500);
  setTimeout(hookRequestModal3929, 3000);
  window.loadMyRequestsHistory = loadMyRequestsHistory;
  console.log('🎬 Live OTA: TMDB Request Autocomplete + My Requests History & Status v3.9.29 Active');
})();

// =============================================================================
// Playback Loader Clean Guard (v3.9.32 OTA)
// Reverts v3.9.31 src-setter override (which caused Connecting/auto-pause loops)
// and ensures #videoLoader always hides cleanly as soon as playback progresses!
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsPlaybackClean3932) return;
  window._fobsPlaybackClean3932 = true;

  function attachCleanLoaderGuard() {
    const vp = document.getElementById('mainVideoPlayer');
    if (!vp || vp._fobsLoaderGuard3932) return;
    vp._fobsLoaderGuard3932 = true;
    const hideLoader = () => {
      const l = document.getElementById('videoLoader');
      if (l && l.classList.contains('active')) l.classList.remove('active');
    };
    vp.addEventListener('playing', hideLoader);
    vp.addEventListener('timeupdate', () => {
      if (!vp.paused && vp.currentTime > 0.1) hideLoader();
    });
  }

  attachCleanLoaderGuard();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachCleanLoaderGuard, { once: true });
  setTimeout(attachCleanLoaderGuard, 600);
  console.log('✅ Live OTA: Clean Playback & Fast Non-Blocking Load v3.9.32 Active');
})();

// =============================================================================
// Complete Zero-Blink Scroll & Android WebView GPU Stabilizer (v3.9.33 OTA)
// Eliminates ALL scroll flashes/blinks on Mobile, PC & TV:
// 1. Disables WebView-blinking backdrop-filter & content-visibility:auto globally
// 2. Disables card/image fade/transform animations that flicker during fast scroll
// 3. Stabilizes fixed header, bottom nav & scroll containers on clean GPU layers
// 4. Blocks background home/catalog re-renders while user is actively scrolling
// =============================================================================
(function () {
  'use strict';
  if (typeof window === 'undefined' || window._fobsZeroBlink3933) return;
  window._fobsZeroBlink3933 = true;

  function injectZeroBlinkCss() {
    if (document.getElementById('fobsZeroBlinkCss3933')) return;
    const st = document.createElement('style');
    st.id = 'fobsZeroBlinkCss3933';
    st.textContent = `
      /* 1. Targeted blur kill (no universal * selector that thrashes 10,000+ nodes!) */
      .bottom-sheet-overlay, .modal-overlay, .mb-fullscreen-page-overlay, .app-header, .bottom-tab-bar, .media-card {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      /* 2. Solid dark surfaces for fixed bars so they never flash without blur */
      header, .top-bar, .app-header, .bottom-nav, .mobile-bottom-nav, .nav-bar, .mb-bottom-nav {
        background-color: #0b1120 !important;
        -webkit-backface-visibility: hidden !important;
        backface-visibility: hidden !important;
        transform: translateZ(0) !important;
      }
      /* 3. Zero flicker on cards, posters, rows & images while scrolling */
      .media-card, .movie-card, .series-card, .card, .poster-card, .horizontal-scroll,
      .category-row, .section-row, .movies-grid, .series-grid, .livetv-grid,
      .media-card img, .movie-card img, .series-card img, .card img, .poster-card img {
        animation: none !important;
        transition: none !important;
        will-change: auto !important;
        opacity: 1 !important;
        -webkit-backface-visibility: hidden !important;
        backface-visibility: hidden !important;
      }
      /* 4. Stable dark background on html/body/views (NO overscroll-behavior-y:none on inner tabs — it blocks scroll chaining on Me/Home!) */
      html, body, #app, main, .view-section, .page-view, #homeView, #moviesView, #seriesView, #livetvView, #meView {
        background-color: #070b14 !important;
        -webkit-tap-highlight-color: transparent !important;
      }
      #homeView, #movieView, #moviesView, #seriesView, #animeView, #livetvView, #meView {
        overflow: visible !important;
        overscroll-behavior-y: auto !important;
      }
      /* 5. Isolate Adsterra banner slots so iframe paint never flashes the viewport */
      .fobs-ad-banner-slot {
        contain: strict !important;
        min-height: 54px !important;
        height: 54px !important;
        overflow: hidden !important;
        transform: translateZ(0) !important;
        -webkit-backface-visibility: hidden !important;
        backface-visibility: hidden !important;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  // Track active scrolling so background DOM refreshes NEVER interrupt or flash mid-scroll
  let _scrollIdleTimer = null;
  let _pendingHomeRender = false;
  window._fobsUserScrolling = false;

  const markScrolling = () => {
    window._fobsUserScrolling = true;
    if (_scrollIdleTimer) clearTimeout(_scrollIdleTimer);
    _scrollIdleTimer = setTimeout(() => {
      window._fobsUserScrolling = false;
      if (_pendingHomeRender && typeof window._fobsOrigRenderHome3933 === 'function') {
        _pendingHomeRender = false;
        try { window._fobsOrigRenderHome3933(); } catch (_) {}
      }
    }, 650);
  };

  window.addEventListener('scroll', markScrolling, { passive: true, capture: true });
  window.addEventListener('touchmove', markScrolling, { passive: true });

  function guardRendersDuringScroll() {
    if (typeof window.renderHomeFeeds === 'function' && !window.renderHomeFeeds._fobsScrollGuard3933) {
      const orig = window.renderHomeFeeds;
      window._fobsOrigRenderHome3933 = orig;
      const wrapped = function () {
        if (window._fobsUserScrolling) {
          _pendingHomeRender = true;
          return;
        }
        return orig.apply(this, arguments);
      };
      wrapped._fobsScrollGuard3933 = true;
      window.renderHomeFeeds = wrapped;
    }
  }

  injectZeroBlinkCss();
  guardRendersDuringScroll();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { injectZeroBlinkCss(); guardRendersDuringScroll(); }, { once: true });
  }
  setTimeout(guardRendersDuringScroll, 600);
  setTimeout(guardRendersDuringScroll, 2000);
  console.log('🛡️ Live OTA: Complete Zero-Blink Scroll & GPU Stabilizer v3.9.33 Active');
})();

// ============================================================
// SMARTLINK 2-CLICK ACTION GATE (7-MIN COOLDOWN) — v3.9.34
// Protects Download, Auto Sync & Manual Sync on Mobile APK, PC App & Web
// (Skipped on Smart TV Boxes, Admin account, and Download Resume/Retry!)
// ============================================================
(function () {
  if (typeof window === 'undefined' || window._fobsSmartGateVer === '3.9.38') return;
  window._fobsSmartGateVer = '3.9.38';

  const DEFAULT_SMARTLINK_URL = 'https://directyp.org/4/bc32ceff69b3a3b1fae3e592761b7489';
  const getGateStorageKey = (actionKey) => `fobs_smart_gate_${String(actionKey || 'download').replace(/[^a-z0-9_]/gi, '_')}_ts`;
  const gateCfg = {
    download: { enabled: true, cooldownMinutes: 7 },
    auto_sync: { enabled: true, cooldownMinutes: 7 },
    manual_sync: { enabled: true, cooldownMinutes: 7 }
  };
  let cachedAdUrl = DEFAULT_SMARTLINK_URL;

  const getApiBase = () => {
    try {
      let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
      if (/fobstv\.duckdns\.org/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
      return b;
    } catch (_) {
      return 'https://fobstv.mediascopeit.tech';
    }
  };

  const refreshAdUrl = async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/ads-popup?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      const g = data?.actionGate;
      if (g && typeof g === 'object') {
        if (g.adUrl && /^https?:\/\//i.test(String(g.adUrl).trim())) cachedAdUrl = String(g.adUrl).trim();
        ['download', 'auto_sync', 'manual_sync'].forEach(k => {
          if (g[k] && typeof g[k] === 'object') {
            gateCfg[k].enabled = g[k].enabled !== false;
            const mins = parseInt(g[k].cooldownMinutes, 10);
            if (Number.isFinite(mins) && mins >= 1) gateCfg[k].cooldownMinutes = Math.min(mins, 1440);
          } else if (typeof g.enabled === 'boolean') {
            gateCfg[k].enabled = g.enabled !== false;
            const mins = parseInt(g.cooldownMinutes, 10);
            if (Number.isFinite(mins) && mins >= 1) gateCfg[k].cooldownMinutes = Math.min(mins, 1440);
          }
        });
      } else {
        const u = data?.popup?.adUrl;
        if (u && /^https?:\/\//i.test(String(u).trim())) cachedAdUrl = String(u).trim();
      }
    } catch (_) {}
  };
  setTimeout(refreshAdUrl, 800);
  setInterval(refreshAdUrl, 5 * 60 * 1000);

  const isSmartTvBox = () => {
    try {
      const ua = navigator.userAgent || '';
      return /Android TV|GoogleTV|Leanback|SmartTV|MiBOX|AFT[A-Z0-9]+|BRAVIA/i.test(ua) ||
        document.documentElement.classList.contains('fobs-tv-mode') ||
        document.body.classList.contains('tv-mode');
    } catch (_) {
      return false;
    }
  };

  const isOwnerAdmin = () => {
    try {
      const u = window.appState?.currentUser || window.currentUser || JSON.parse(localStorage.getItem('fobs_user') || 'null');
      return String(u?.email || '').trim().toLowerCase() === 'admin@gmail.com';
    } catch (_) {
      return false;
    }
  };

  const getDeviceLabel = () => {
    const ua = navigator.userAgent || '';
    if (isSmartTvBox()) return 'Smart TV APK';
    if (window.FobsDesktop || /Electron|FOBS-TV-PC/i.test(ua)) return 'PC App';
    if (/Android/i.test(ua)) return 'Mobile APK';
    return 'Web';
  };

  const reportGateClick = (actionKey) => {
    try {
      let u = null;
      try { u = window.appState?.currentUser || JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
      const mediaTitle = window.appState?.currentMedia?.title || document.getElementById('playerMediaTitle')?.innerText || '';
      fetch(`${getApiBase()}/api/ads-popup/click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          popupId: `action_${actionKey}`,
          source: actionKey,
          mediaTitle,
          userId: (u && (u.id || u.googleId || u.email)) || localStorage.getItem('fobs_guest_uid') || 'guest',
          userName: (u && u.name) || 'Guest Viewer',
          userEmail: (u && u.email) || '',
          device: getDeviceLabel()
        }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  };

  const openSmartlink = (url) => {
    window._fobsExternalAdOpenedAt = Date.now();
    window._fobsExternalReturnGuardUntil = Date.now() + 3000;
    try { if (typeof window.fobsMarkExternalNav === 'function') window.fobsMarkExternalNav(); } catch (_) {}
    try {
      if (typeof window.openExternalUrl === 'function') {
        window.openExternalUrl(url);
        return;
      }
    } catch (_) {}
    try {
      if (window.AndroidApp && typeof window.AndroidApp.openExternalUrl === 'function') {
        window.AndroidApp.openExternalUrl(url);
        return;
      }
    } catch (_) {}
    try {
      if (window.FobsDesktop && typeof window.FobsDesktop.openExternal === 'function') {
        window.FobsDesktop.openExternal(url);
        return;
      }
    } catch (_) {}
    try {
      const w = window.open(url, '_blank', 'noopener');
      if (!w) window.location.href = url;
    } catch (_) {
      try { window.location.href = url; } catch (__) {}
    }
  };

  // Returns true if action may proceed immediately; false if intercepted to show ad first!
  window.fobsCheckSmartlinkActionGate = function (actionKey) {
    const cfg = gateCfg[actionKey] || gateCfg.download;
    // Bypass for Smart TV boxes, Owner Admin (admin@gmail.com), or when disabled in Admin Panel
    if (isSmartTvBox() || isOwnerAdmin() || !cfg.enabled) return true;
    const key = getGateStorageKey(actionKey);
    const cooldownMs = Math.max(1, cfg.cooldownMinutes) * 60 * 1000;
    let lastTs = 0;
    try { lastTs = parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (_) {}
    if (lastTs > 0 && (Date.now() - lastTs) < cooldownMs) {
      return true;
    }
    const now = Date.now();
    try { localStorage.setItem(key, String(now)); } catch (_) {}
    reportGateClick(actionKey);
    const label = actionKey === 'download' ? 'ডাউনলোড' : (actionKey === 'auto_sync' ? 'Auto Sync' : 'Manual Sync');
    if (typeof window.showToast === 'function') {
      try { window.showToast(`📢 অ্যাড দেখে ব্যাক করে আবার ${label}-এ ক্লিক করুন — পরের ${cfg.cooldownMinutes} মিনিট ${label}-এ আর অ্যাড আসবে না!`); } catch (_) {}
    }
    openSmartlink(cachedAdUrl || DEFAULT_SMARTLINK_URL);
    return false;
  };

  // Capture-phase DOM listener — intercepts the VERY FIRST CLICK even before baked inline onclick handlers!
  document.addEventListener('click', function (ev) {
    const target = ev.target && ev.target.closest ? ev.target.closest('button, a, [onclick]') : null;
    if (!target) return;
    const id = String(target.id || '');
    const oc = String(target.getAttribute('onclick') || '');
    let actionKey = '';
    if (
      id === 'btnActionDownload' ||
      /triggerDownload/i.test(oc)
    ) {
      actionKey = 'download';
    } else if (id === 'btnSubAutoSync' || /autoSyncSubtitlesToVideo/i.test(oc)) {
      actionKey = 'auto_sync';
    } else if (id === 'btnSubManualSync' || /openManualSubSyncModal/i.test(oc)) {
      actionKey = 'manual_sync';
    }
    if (!actionKey) return;
    if (!window.fobsCheckSmartlinkActionGate(actionKey)) {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
    }
  }, true);

  function installSmartlinkActionHooks() {
    // 0. Main Player Download button (opens Download Quality modal!)
    if (typeof window.triggerDownload === 'function' && !window.triggerDownload._fobsGate3934) {
      const orig = window.triggerDownload;
      const wrapped = function () {
        if (!window.fobsCheckSmartlinkActionGate('download')) return false;
        return orig.apply(this, arguments);
      };
      wrapped._fobsGate3934 = true;
      window.triggerDownload = wrapped;
    }

    // 1. Batch / Start Download button: never block after user already selected episodes inside the modal!
    // (Download gate remains on #btnActionDownload / triggerDownload)

    // 2. Single / direct downloadMedia (skip resumeExistingId so Resume/Retry never triggers ads!)
    if (typeof window.downloadMedia === 'function' && !window.downloadMedia._fobsGate3934) {
      const orig = window.downloadMedia;
      const wrapped = function (url, title, options, resumeExistingId) {
        if (!resumeExistingId && !window.fobsCheckSmartlinkActionGate('download')) return false;
        return orig.apply(this, arguments);
      };
      wrapped._fobsGate3934 = true;
      window.downloadMedia = wrapped;
    }

    // 3. Auto Sync button
    if (typeof window.autoSyncSubtitlesToVideo === 'function' && !window.autoSyncSubtitlesToVideo._fobsGate3934) {
      const orig = window.autoSyncSubtitlesToVideo;
      const wrapped = function () {
        if (!window.fobsCheckSmartlinkActionGate('auto_sync')) return Promise.resolve(false);
        return orig.apply(this, arguments);
      };
      wrapped._fobsGate3934 = true;
      window.autoSyncSubtitlesToVideo = wrapped;
    }

    // 4. Manual Sync button
    if (typeof window.openManualSubSyncModal === 'function' && !window.openManualSubSyncModal._fobsGate3934) {
      const orig = window.openManualSubSyncModal;
      const wrapped = function () {
        if (!window.fobsCheckSmartlinkActionGate('manual_sync')) return false;
        return orig.apply(this, arguments);
      };
      wrapped._fobsGate3934 = true;
      window.openManualSubSyncModal = wrapped;
    }
  }

  installSmartlinkActionHooks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installSmartlinkActionHooks, { once: true });
  }
  setTimeout(installSmartlinkActionHooks, 800);
  setTimeout(installSmartlinkActionHooks, 2200);
  setTimeout(installSmartlinkActionHooks, 4500);
  console.log('📢 Live OTA: Smartlink 2-Click Gate (Download/AutoSync/ManualSync, 7m cooldown) v3.9.34 Active');
})();

// ============================================================
// SERVER MAINTENANCE / APP OFF NOTICE (NO CROSS BUTTON + NOTIFY ME)
// ============================================================
(function () {
  if (window.__fobsMaintNoticeInstalled3939) return;
  window.__fobsMaintNoticeInstalled3939 = true;

  const getApiBase = () => {
    try {
      let b = (typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '') || window.API_BASE_URL || 'https://fobstv.mediascopeit.tech';
      if (/fobstv\.duckdns\.org|trycloudflare\.com/i.test(b)) b = 'https://fobstv.mediascopeit.tech';
      return b;
    } catch (_) {
      return 'https://fobstv.mediascopeit.tech';
    }
  };

  const OTHER_POPUP_SELECTORS = [
    '#fobsAdsPopupOverlay',
    '#fobsAdsPopupOverlay39',
    '#appUpdateModal',
    '#announcementPopupOverlay',
    '#runningNoticeDetailModal',
    '#simpleLoginModalOverlay',
    '#editProfileModalOverlay',
    '#surpriseModalOverlay',
    '#surpriseOfferModal',
    '#serverStatusBar'
  ];

  function suppressOtherPopups() {
    if (!window.__fobsMaintenanceActive) return;
    for (const sel of OTHER_POPUP_SELECTORS) {
      try {
        const el = document.querySelector(sel);
        if (el) {
          el.classList.add('hidden');
          el.style.setProperty('display', 'none', 'important');
        }
      } catch (_) {}
    }
  }

  function getViewerIdentity() {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('fobs_user') || 'null'); } catch (_) {}
    if (!user && window.currentUser) user = window.currentUser;
    let guest = null;
    try { guest = JSON.parse(localStorage.getItem('fobs_guest_profile') || 'null'); } catch (_) {}

    const userId = String(user?.id || user?._id || user?.googleId || guest?.id || localStorage.getItem('fobs_device_id') || 'guest');
    const userName = String(user?.name || guest?.name || 'Guest Viewer');
    const userEmail = String(user?.email || '');
    const ua = navigator.userAgent || '';
    const device = /Android TV|Leanback|SmartTV|MiBOX/i.test(ua)
      ? 'Smart TV'
      : (/Electron|FOBS-TV-PC/i.test(ua) ? 'PC App' : (/Android/i.test(ua) ? 'Mobile APK' : 'Web'));
    return { userId, userName, userEmail, device };
  }

  function renderMaintenanceOverlay(cfg) {
    window.__fobsMaintenanceActive = true;
    suppressOtherPopups();

    let overlay = document.getElementById('fobsMaintenanceOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'fobsMaintenanceOverlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:2147483647',
        'background:radial-gradient(circle at top, rgba(244,63,94,0.18), rgba(6,10,20,0.97) 58%)',
        'backdrop-filter:blur(18px)',
        '-webkit-backdrop-filter:blur(18px)',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'padding:20px',
        'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
        'color:#f8fafc',
        'pointer-events:auto'
      ].join(';');
      document.body.appendChild(overlay);
      try { document.body.style.overflow = 'hidden'; } catch (_) {}
    }

    const title = cfg.title || 'Server Maintenance';
    const message = cfg.message || 'সার্ভারের সমস্যার কারণে অ্যাপটি সাময়িকভাবে বন্ধ রয়েছে। খুব শীঘ্রই আবার চালু হবে।';
    const btnText = cfg.buttonText || 'Notify Me When Server Is Ready';
    const alreadyNotified = Boolean(localStorage.getItem('fobs_maint_notified_' + (cfg.updatedAt || 'v1')));

    overlay.innerHTML = `
      <div style="width:100%;max-width:430px;background:linear-gradient(160deg,rgba(15,23,42,0.96),rgba(10,15,30,0.98));border:1px solid rgba(244,63,94,0.38);border-radius:22px;padding:28px 24px 24px;box-shadow:0 24px 70px rgba(0,0,0,0.75),0 0 40px rgba(244,63,94,0.14);text-align:center;">
        <div id="fobsMaintIconTrigger" style="width:68px;height:68px;margin:0 auto 16px;border-radius:20px;background:rgba(244,63,94,0.14);border:1px solid rgba(244,63,94,0.4);display:flex;align-items:center;justify-content:center;font-size:30px;color:#fb7185;user-select:none;">
          <i class="fa-solid fa-server"></i>
        </div>
        <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(244,63,94,0.16);border:1px solid rgba(244,63,94,0.35);color:#fda4af;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:10px;">
          App Temporarily Off
        </div>
        <h2 id="fobsMaintTitleEl" style="margin:0 0 12px;font-size:22px;font-weight:800;color:#ffffff;line-height:1.25;"></h2>
        <p id="fobsMaintMsgEl" style="margin:0 0 24px;font-size:14.5px;line-height:1.65;color:#cbd5e1;white-space:pre-line;"></p>
        <button id="fobsMaintNotifyBtn" type="button" ${alreadyNotified ? 'disabled' : ''} style="width:100%;padding:14px 18px;border:none;border-radius:14px;font-size:14.5px;font-weight:800;cursor:${alreadyNotified ? 'default' : 'pointer'};display:flex;align-items:center;justify-content:center;gap:9px;transition:transform .15s ease,opacity .2s ease;${alreadyNotified ? 'background:rgba(16,185,129,0.22);color:#6ee7b7;border:1px solid rgba(16,185,129,0.45);' : 'background:linear-gradient(135deg,#00f2fe 0%,#4facfe 100%);color:#04121e;box-shadow:0 10px 26px rgba(0,242,254,0.28);'}">
          <i class="fa-solid ${alreadyNotified ? 'fa-circle-check' : 'fa-bell'}"></i>
          <span id="fobsMaintBtnText"></span>
        </button>
        <div id="fobsMaintSubStatus" style="margin-top:11px;font-size:12px;color:#94a3b8;min-height:16px;">${alreadyNotified ? 'আপনার রিকোয়েস্ট সেভ হয়েছে — সার্ভার চালু হলেই জানানো হবে।' : ''}</div>
      </div>
    `;

    const titleEl = document.getElementById('fobsMaintTitleEl');
    const msgEl = document.getElementById('fobsMaintMsgEl');
    const btnTextEl = document.getElementById('fobsMaintBtnText');
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (btnTextEl) btnTextEl.textContent = alreadyNotified ? 'Subscribed ✓ (We will notify you)' : btnText;

    // Secret 5-tap on server icon lets Admin sign in and bypass maintenance on any device/APK
    const iconEl = document.getElementById('fobsMaintIconTrigger');
    if (iconEl) {
      let taps = 0;
      let tapTimer = null;
      iconEl.addEventListener('click', async () => {
        taps++;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(() => { taps = 0; }, 1500);
        if (taps >= 5) {
          taps = 0;
          const pwd = window.prompt('Admin Password:');
          if (!pwd) return;
          try {
            const loginRes = await fetch(`${getApiBase()}/api/admin/login`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ password: pwd })
            });
            const loginData = await loginRes.json();
            if (loginData && loginData.success && loginData.token) {
              try {
                localStorage.setItem('fobs_admin_jwt', loginData.token);
                sessionStorage.setItem('fobs_admin_jwt', loginData.token);
              } catch (_) {}
              removeMaintenanceOverlay();
            } else {
              window.alert('Invalid admin password');
            }
          } catch (_) {}
        }
      });
    }

    const btn = document.getElementById('fobsMaintNotifyBtn');
    if (btn && !alreadyNotified) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        if (btnTextEl) btnTextEl.textContent = 'Sending...';
        try {
          const identity = getViewerIdentity();
          await fetch(`${getApiBase()}/api/server-maintenance/notify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(identity)
          });
          try { localStorage.setItem('fobs_maint_notified_' + (cfg.updatedAt || 'v1'), String(Date.now())); } catch (_) {}
          btn.style.background = 'rgba(16,185,129,0.22)';
          btn.style.color = '#6ee7b7';
          btn.style.border = '1px solid rgba(16,185,129,0.45)';
          btn.style.boxShadow = 'none';
          btn.style.cursor = 'default';
          btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> <span>Subscribed ✓ (We will notify you)</span>';
          const stEl = document.getElementById('fobsMaintSubStatus');
          if (stEl) stEl.textContent = 'আপনার রিকোয়েস্ট সেভ হয়েছে — সার্ভার চালু হলেই জানানো হবে।';
        } catch (_) {
          btn.disabled = false;
          if (btnTextEl) btnTextEl.textContent = btnText;
        }
      });
    }
  }

  function removeMaintenanceOverlay() {
    window.__fobsMaintenanceActive = false;
    const overlay = document.getElementById('fobsMaintenanceOverlay');
    if (overlay) {
      overlay.remove();
      try { document.body.style.overflow = ''; } catch (_) {}
    }
  }

  async function checkServerMaintenance() {
    try {
      let adminJwt = '';
      try { adminJwt = localStorage.getItem('fobs_admin_jwt') || sessionStorage.getItem('fobs_admin_jwt') || ''; } catch (_) {}
      const headers = adminJwt ? { Authorization: `Bearer ${adminJwt}` } : {};
      const res = await fetch(`${getApiBase()}/api/server-maintenance?_t=${Date.now()}`, { cache: 'no-store', headers });
      const data = await res.json();
      const m = data && data.maintenance;
      if (m && m.isActive) {
        renderMaintenanceOverlay(m);
      } else {
        removeMaintenanceOverlay();
      }
    } catch (_) {}
  }

  // Block Escape / back button from dismissing maintenance notice
  document.addEventListener('keydown', (e) => {
    if (window.__fobsMaintenanceActive && (e.key === 'Escape' || e.key === 'Backspace')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  checkServerMaintenance();
  setInterval(() => { if (!document.hidden) checkServerMaintenance(); }, 90000);
  // Only run suppressOtherPopups when maintenance overlay is actually active (was scanning DOM every 1s!)
  setInterval(() => { if (window.__fobsMaintenanceActive) suppressOtherPopups(); }, 3000);
})();
