// FOBS TV Live OTA Patch v3.2.7 - Fix 30-Item Download Disappear + First-Play Auto-Pause + IME Clear + Select-All
(function () {
  window.FOBS_LIVE_PATCH_VERSION = '3.2.7';
  let vc = 0, vn = '';
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
      vc = Number(window.AndroidBridge.getAppVersionCode()) || 0;
      vn = String(window.AndroidBridge.getAppVersionName() || '');
    } else if (window.AndroidApp && typeof window.AndroidApp.getAppVersionCode === 'function') {
      vc = Number(window.AndroidApp.getAppVersionCode()) || 0;
      vn = String(window.AndroidApp.getAppVersionName() || '');
    } else if (typeof CURRENT_APP_VERSION_CODE !== 'undefined') {
      vc = Number(CURRENT_APP_VERSION_CODE) || 0;
    }
  } catch (_) {}

  // 1. Surgical fix for 2nd-video spinning & stuck subtitle toast (no new APK needed)
  if (!window._fobsSecondVideoFixApplied) {
    window._fobsSecondVideoFixApplied = true;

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
          vp.pause();
          vp.removeAttribute('src');
          vp.load();
        } catch (_) {}
      }
      // Dismiss any stuck toast (e.g. "Loading Bangla (বাংলা) - AI Auto-Translate")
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

    if (typeof window.playMedia === 'function' && !window.playMedia._fobsFastSwitch) {
      const _origPlay = window.playMedia;
      window.playMedia = function (url) {
        if (window._fobsSecondVidWatchdog) {
          clearTimeout(window._fobsSecondVidWatchdog);
          window._fobsSecondVidWatchdog = null;
        }
        const vp = document.getElementById('mainVideoPlayer');
        if (vp && url && !String(url).startsWith('bili://') && !String(url).includes('.m3u8')) {
          const playGen = (window._fobsPlayGen = (window._fobsPlayGen || 0) + 1);
          window._fobsSecondVidWatchdog = setTimeout(async () => {
            if (window._fobsPlayGen !== playGen) return;
            const v = document.getElementById('mainVideoPlayer');
            const po = document.getElementById('playerOverlay');
            if (!v || !po || !po.classList.contains('open')) return;
            if (v.readyState < 1 || v.currentTime < 0.05) {
              try {
                const src = v.currentSrc || v.src || String(url);
                if (src.includes('/api/moviebox/stream')) {
                  const jUrl = src + (src.includes('?') ? '&' : '?') + 'json=1';
                  const r = await fetch(jUrl, { cache: 'no-store' });
                  const d = await r.json();
                  if (window._fobsPlayGen !== playGen) return;
                  if (d && d.streamUrl && v.readyState < 1) {
                    v.src = d.streamUrl;
                    v.load();
                    v.play().catch(() => {});
                  }
                }
              } catch (_) {}
            }
          }, 9000);
        }
        return _origPlay.apply(this, arguments);
      };
      window.playMedia._fobsFastSwitch = true;
    }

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

    // 1e. Prewarm MovieBox stream first chunk on playMedia to speed up playback start
    if (typeof window.playMedia === 'function' && !window.playMedia._fobsPrewarmed) {
      const _prevPlay = window.playMedia;
      window.playMedia = function (url) {
        try {
          if (url && String(url).includes('/api/moviebox/stream') && !String(url).includes('json=1')) {
            const pwUrl = String(url) + (String(url).includes('?') ? '&' : '?') + 'json=1&prewarm=1';
            fetch(pwUrl, { cache: 'no-store' }).catch(() => {});
          }
        } catch (_) {}
        return _prevPlay.apply(this, arguments);
      };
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
})();
