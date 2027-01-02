// =======================================================================
// 11. BOOTSTRAP: LOAD master_wr_7.3g.json & WIRE ALL EVENTS
// =======================================================================
async function initApp() {
  Motion.init({
    tabs:TAB_IDS, active:()=>state.activeTab, ready:()=>!!window.appStarted, overlay:()=>IS_OVERLAY_MODE,
    nav:()=>document.querySelector('.app-nav'), navIndex:tab=>TAB_IDS.indexOf(tab),
    inGame:()=>state.inGameFocus, cancelPress:()=>resetPickerPressGuard(),
    history:{
      capture:()=>{const d=overlayDraftPicks();delete d.computed;return d;},
      restore:d=>{
        const champ=n=>CHAMPS_BY_NAME[n]||null;
        state.myRole=d.myRole;state.myChamp=champ(d.myChamp);state.allyPartner=champ(d.ally);
        state.allyPartnerSpell=d.allySpell;state.enemies=d.enemies.map(champ);
        state.fedEnemies=new Set(d.fed);state.manualThreats=new Set(d.threats);
        state.teamAllies=d.teamAllies;state.teamFitNeed=d.teamFitNeed;state.matchHeroLock=null;
        state.inventory=d.inventory;state.strategyLock=d.strategyLock;
        state.excludedCounters=new Set(d.excluded);state.poolOnly=d.poolOnly;
        renderDraftBoard();refreshLiveAnalysisIfOpen();
      }
    }, prepare:prepareTab, scroll:tab=>tabScroll[tab]||0,
    switch:(tab,swiped)=>switchTab(tab,swiped), haptic:()=>triggerHaptic(),
    modalIds:['app-splash','guide-modal','picker-modal','build-editor-modal','item-modal','link-drawer','choice-picker-modal']
  });
  try {
    const resp = await fetch('master_wr_7.3g.json', { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    DB = await resp.json();
    rememberLoadedDatabase(DB);
  } catch (err) {
    document.getElementById('db-loading').innerHTML = `<div class="text-threatRed font-bold text-sm">Failed to load master_wr_7.3g.json (${escapeHtml(err.message)})</div>`;
    return;
  }

  useDatabase(DB);
  buildRuneSpellLookup();
  bindDraftQuickNavStepper();

  try {
    const ovResp = await fetch('wrf_live_overlay.json', { cache: 'no-store' });
    if (ovResp.ok) {
      const ov = await ovResp.json();
      if (ov && Object.keys(ov).length) applyWrfLiveOverlay(ov);
    }
  } catch (_) {}

  document.getElementById('db-loading').classList.add('hidden');
  renderAppVersion();
  document.getElementById('header-subtitle').textContent = `${DB.champions.length} Champions • ${DB.items.length} Items • All 5 Lanes & Live Draft HUD`;
  const splashSub = document.getElementById('splash-sub');
  if (splashSub) splashSub.textContent = `HEXTECH COMPANION • PATCH ${String(DB.patch || '7.3h').toUpperCase()}`;

  const dismissSplash = () => {
    const sp = document.getElementById('app-splash');
    if (!sp || sp.dataset.done === '1') return;
    sp.dataset.done = '1';
    sp.classList.add('splash-exit');
    setTimeout(() => { sp.style.display = 'none'; }, 500);
  };
  const spEl = document.getElementById('app-splash');
  if (spEl) {
    if (IS_OVERLAY_MODE) {
      spEl.style.display = 'none';
      spEl.dataset.done = '1';
    } else {
      spEl.addEventListener('click', dismissSplash, { once: true });
      setTimeout(dismissSplash, 1450);
    }
  }

  try {
    document.getElementById('ota-url-input').value = OTA_DB_URL;
  } catch (_) {}

  loadUserPrefs();
  renderLaneFilters();
  renderChampionGrid();
  renderDraftBoard();
  renderChampionTierListTab();
  renderItemsSection();
  renderRuneTierListTab();
  renderStatsTab();
  renderMetaTab();
  initHudDragging();
  if (window.AndroidBridge && typeof window.AndroidBridge.launchWildRiftWithHud === 'function') {
    const mBtn = document.getElementById('btn-launch-wr-mobile');
    const dBtn = document.getElementById('btn-launch-wr-desktop');
    if (mBtn) mBtn.classList.remove('hidden');
    if (dBtn) { dBtn.classList.remove('hidden'); dBtn.classList.add('flex'); }
  }
  window.onAppResumeInstantSync = function (bootDelayMs = 250) {
    if (IS_OVERLAY_MODE || !state.autoSync) return;
    const now = Date.now();
    const lastWrf = Number(localStorage.getItem('wrf_live_overlay_last') || '0');
    if (!state.isSyncingWrfLive && !state.isBatchSyncingGuides && (now - lastWrf >= 2 * 60 * 1000)) {
      setTimeout(() => {
        if (!state.isSyncingWrfLive && !state.isBatchSyncingGuides) triggerWrfLiveSync(true);
      }, bootDelayMs);
    }
    setTimeout(() => silentDailyRankStatsCheck(false), bootDelayMs + 900);
    setTimeout(() => silentDailyOtaCheck(false), bootDelayMs + 1500);
  };
  reportAppUpdateOnStart();
  window.onAppResumeInstantSync(700);

  // Start with an empty HUD (no pre-pinned Caitlyn) until user picks/computes a Counter Hero!
  state.hudData = null;
  document.getElementById('floating-hud').classList.add('hidden');

  if (IS_OVERLAY_MODE) {
    document.body.classList.add('overlay-compact');
    document.getElementById('app-header').classList.add('hidden');
    document.getElementById('floating-hud').classList.add('hidden');
    document.body.classList.remove('pb-24');
    document.body.classList.add('pb-6');
    const pm = document.getElementById('picker-modal');
    if (pm) {
      pm.classList.remove('items-center', 'p-2.5', 'sm:p-4');
      pm.classList.add('items-start', 'p-1.5');
      const pmCard = pm.firstElementChild;
      if (pmCard) {
        pmCard.classList.remove('max-h-[88vh]');
        pmCard.classList.add('max-h-[96vh]');
      }
    }
    switchTab('analyzer');
    restoreOverlayDraft();
    if (window.AndroidBridge && typeof window.AndroidBridge.onOverlayWebReady === 'function') {
      try { window.AndroidBridge.onOverlayWebReady(); } catch (_) {}
    }
  } else {
    switchTab('guides');
  }

  document.getElementById('guide-search').addEventListener('input', renderChampionGrid);
  const psEl = document.getElementById('picker-search');
  const psForm = document.getElementById('picker-search-form');
  psEl.addEventListener('input', renderPickerGrid);
  let _lastEnterPickTs = 0;
  const triggerEnterPickOrDismiss = (e) => {
    if (e) e.preventDefault();
    const now = Date.now();
    if (now - _lastEnterPickTs < 260) return;
    _lastEnterPickTs = now;
    const qVal = (psEl.value || '').trim();
    if (qVal && state.pickerTopResultName) {
      triggerHaptic('medium');
      applyPickerSelection(state.pickerTopResultName, { fromKeyboard: true });
    } else {
      dismissKeyboard();
    }
  };
  psEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Search' || e.key === 'Done' || e.key === 'Go' || e.keyCode === 13) {
      triggerEnterPickOrDismiss(e);
    }
  });
  if (psForm) {
    psForm.addEventListener('submit', triggerEnterPickOrDismiss);
  }
  // Dismiss keyboard smoothly ONLY when scrolling the grid (never on button pointerdown, so 1st tap ALWAYS picks!)
  (() => {
    const pGrid = document.getElementById('picker-grid');
    let touchStartY = 0;
    pGrid.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length) touchStartY = e.touches[0].clientY;
    }, { passive: true });
    pGrid.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length && Math.abs(e.touches[0].clientY - touchStartY) > 12) {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          dismissKeyboard();
        }
      }
    }, { passive: true });
  })();
  // Tap on empty non-interactive picker area dismisses keyboard without hijacking button clicks
  document.getElementById('picker-modal').addEventListener('click', (e) => {
    if (!e.target.closest('input, textarea, button, [data-action]')) {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        dismissKeyboard();
      }
    }
  });
  document.getElementById('item-search').addEventListener('input', renderItemsGrid);
  document.getElementById('tierlist-search')?.addEventListener('input', renderChampionTierListTab);
  document.getElementById('runes-search')?.addEventListener('input', renderRuneTierListTab);
  document.getElementById('wrf-stats-search')?.addEventListener('input', renderStatsTab);
  document.getElementById('chk-wrf-autosync')?.addEventListener('change', (e) => {
    state.autoSync = Boolean(e.target.checked);
    try { localStorage.setItem('wrf_auto_sync_v1', String(state.autoSync)); } catch (_) {}
  });
  document.getElementById('wrf-compare-input')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const dd = document.getElementById('wrf-compare-dropdown');
    if (!dd || !DB) return;
    if (!q) { dd.classList.add('hidden'); return; }
    const rows = getAllStatsRows(state.statsBracket).filter(r =>
      r.name.toLowerCase().includes(q) && !state.statsCompareChamps.includes(r.key)
    ).slice(0, 8);
    if (!rows.length) { dd.classList.add('hidden'); return; }
    dd.innerHTML = rows.map(r => `
      <button type="button" data-action="add-wrf-compare" data-key="${escapeHtml(r.key)}" class="w-full px-3 py-2 hover:bg-cardLight flex items-center gap-2 text-left text-xs font-bold text-champagne">
        <span class="w-6 h-6 rounded-full overflow-hidden inline-block shrink-0">${renderChampImg(r.champ)}</span>
        <span>${escapeHtml(r.name)} <span class="text-slate-400">(${escapeHtml(r.role)})</span></span>
      </button>
    `).join('');
    dd.classList.remove('hidden');
  });
  document.addEventListener('click', (ev) => {
    const dd = document.getElementById('wrf-compare-dropdown');
    if (dd && !dd.classList.contains('hidden') && !ev.target.closest('#wrf-compare-input') && !ev.target.closest('#wrf-compare-dropdown')) {
      dd.classList.add('hidden');
    }
  });
  document.getElementById('hud-opacity').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('floating-hud').style.opacity = String(val / 100);
    document.getElementById('hud-opacity-val').textContent = val + '%';
    if (window.AndroidBridge && typeof window.AndroidBridge.setOverlayOpacity === 'function') {
      window.AndroidBridge.setOverlayOpacity(val);
    }
  });

  window.addEventListener('storage', (e) => {
    if (!e.key || ['wrf_custom_builds_v1', LOADOUT_MODES_KEY, PLAYSTYLE_KEY, 'wrf_fav_champs_v1'].includes(e.key)) {
      if (window.syncUserPrefsFromStorage) window.syncUserPrefsFromStorage();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (window.syncUserPrefsFromStorage) window.syncUserPrefsFromStorage();
      if (window.onAppResumeInstantSync) window.onAppResumeInstantSync(250);
    }
  });
  window.addEventListener('focus', () => {
    if (window.syncUserPrefsFromStorage) window.syncUserPrefsFromStorage();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeItemModal();
      closeBuildEditor();
      closeGuideModal();
      closePicker();
      closeLinkDrawer();
    }
  });

  let suppressEnemyClickUntil = 0;
  let suppressPickerChainClickUntil = 0;

  // === v3.6.35 SMOOTH FINGER / MOUSE DRAG-AND-DROP FOR ENEMY LANE SWAPS ===
  (() => {
    const slotsContainer = document.getElementById('enemy-slots');
    if (!slotsContainer) return;

    const drag = {
      pending: false,
      active: false,
      srcIdx: -1,
      hoverIdx: -1,
      pointerId: null,
      startX: 0,
      startY: 0,
      holdTimer: null,
      ghostEl: null,
      srcCardEl: null
    };

    const clearHoldTimer = () => {
      if (drag.holdTimer) {
        clearTimeout(drag.holdTimer);
        drag.holdTimer = null;
      }
    };

    const clearHoverHighlight = () => {
      slotsContainer.querySelectorAll('.enemy-slot-drop-hover').forEach(el => {
        el.classList.remove('enemy-slot-drop-hover');
      });
      drag.hoverIdx = -1;
    };

    const cleanupDragVisuals = () => {
      clearHoldTimer();
      clearHoverHighlight();
      if (drag.srcCardEl) {
        drag.srcCardEl.classList.remove('enemy-slot-dragging-src');
        drag.srcCardEl = null;
      }
      if (drag.ghostEl) {
        drag.ghostEl.remove();
        drag.ghostEl = null;
      }
    };

    const updateGhostPos = (x, y) => {
      if (!drag.ghostEl) return;
      drag.ghostEl.style.left = `${x}px`;
      drag.ghostEl.style.top = `${y}px`;
    };

    const findTargetSlotIdx = (x, y) => {
      const gridRect = slotsContainer.getBoundingClientRect();
      if (
        y < gridRect.top - 64 || y > gridRect.bottom + 64 ||
        x < gridRect.left - 36 || x > gridRect.right + 36
      ) {
        return -1;
      }
      const wraps = Array.from(slotsContainer.querySelectorAll('[data-enemy-slot-wrap]'));
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const w of wraps) {
        const r = w.getBoundingClientRect();
        const idx = Number(w.dataset.enemySlotWrap);
        if (x >= r.left && x <= r.right) return idx;
        const cx = (r.left + r.right) / 2;
        const d = Math.abs(x - cx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      }
      return bestIdx;
    };

    const setHoverSlot = (targetIdx) => {
      if (targetIdx === drag.hoverIdx) return;
      clearHoverHighlight();
      drag.hoverIdx = targetIdx;
      if (targetIdx !== -1 && targetIdx !== drag.srcIdx) {
        const wrap = slotsContainer.querySelector(`[data-enemy-slot-wrap="${targetIdx}"]`);
        const card = wrap ? wrap.querySelector('button[data-picker-type="enemy"]') : null;
        if (card) card.classList.add('enemy-slot-drop-hover');
        triggerHaptic('light');
      }
    };

    const beginDrag = (x, y) => {
      if (drag.active) return;
      const champ = state.enemies[drag.srcIdx];
      if (!champ) {
        drag.pending = false;
        drag.pointerId = null;
        return;
      }
      clearHoldTimer();
      drag.pending = false;
      drag.active = true;
      triggerHaptic('medium');

      const wrap = slotsContainer.querySelector(`[data-enemy-slot-wrap="${drag.srcIdx}"]`);
      const card = wrap ? wrap.querySelector('[data-enemy-drag-card]') : null;
      if (card) {
        drag.srcCardEl = card;
        card.classList.add('enemy-slot-dragging-src');
        try {
          if (drag.pointerId !== null && card.setPointerCapture) {
            card.setPointerCapture(drag.pointerId);
          }
        } catch (_) {}
      }

      const ghost = document.createElement('div');
      ghost.id = 'enemy-drag-ghost';
      ghost.innerHTML = `
        <div class="w-11 h-11 rounded-xl overflow-hidden bg-cardLight border border-hexGold/70">
          ${renderChampImg(champ)}
        </div>
        <span class="text-[10px] font-black text-hexGold truncate w-full text-center leading-tight">${escapeHtml(champ.name)}</span>
      `;
      document.body.appendChild(ghost);
      drag.ghostEl = ghost;
      updateGhostPos(x, y);
      setHoverSlot(findTargetSlotIdx(x, y));
    };

    slotsContainer.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-enemy-drag-card]')) {
        e.preventDefault();
      }
    });

    slotsContainer.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const card = e.target.closest('[data-enemy-drag-card]');
      if (!card) return;
      const srcIdx = Number(card.dataset.enemyDragCard);
      if (Number.isNaN(srcIdx) || !state.enemies[srcIdx]) return;

      cleanupDragVisuals();
      drag.pending = true;
      drag.active = false;
      drag.srcIdx = srcIdx;
      drag.hoverIdx = -1;
      drag.pointerId = e.pointerId;
      drag.startX = e.clientX;
      drag.startY = e.clientY;

      // Long-press (~170ms) activates drag in any direction
      drag.holdTimer = setTimeout(() => {
        if (drag.pending && !drag.active) {
          beginDrag(drag.startX, drag.startY);
        }
      }, 170);
    });

    window.addEventListener('pointermove', (e) => {
      if (!drag.pending && !drag.active) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;

      if (drag.pending && !drag.active) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        // Horizontal drag across lanes activates immediately (no wait!)
        if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          beginDrag(e.clientX, e.clientY);
        } else if (Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) {
          // Vertical gesture -> cancel drag so WebView scrolls naturally
          clearHoldTimer();
          drag.pending = false;
          drag.pointerId = null;
        }
        return;
      }

      if (drag.active) {
        updateGhostPos(e.clientX, e.clientY);
        setHoverSlot(findTargetSlotIdx(e.clientX, e.clientY));
      }
    }, { passive: true });

    // Prevent WebView scroll ONLY while actively dragging a champion icon
    document.addEventListener('touchmove', (e) => {
      if (drag.active) {
        e.preventDefault();
      }
    }, { passive: false });

    const finishDrag = (e, commitSwap) => {
      if (!drag.pending && !drag.active) return;
      if (drag.pointerId !== null && e && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;

      const wasActive = drag.active;
      const srcIdx = drag.srcIdx;
      const dstIdx = (wasActive && e && typeof e.clientX === 'number')
        ? findTargetSlotIdx(e.clientX, e.clientY)
        : drag.hoverIdx;

      cleanupDragVisuals();
      drag.pending = false;
      drag.active = false;
      drag.srcIdx = -1;
      drag.pointerId = null;

      if (wasActive) {
        // Suppress synthetic click after drop so Picker doesn't accidentally open
        suppressEnemyClickUntil = Date.now() + 380;
        if (commitSwap && dstIdx !== -1 && dstIdx !== srcIdx && dstIdx >= 0 && dstIdx < state.enemies.length) {
          const srcChamp = state.enemies[srcIdx];
          const dstChamp = state.enemies[dstIdx];
          state.enemies[srcIdx] = dstChamp;
          state.enemies[dstIdx] = srcChamp;
          state.swapEnemyMode = false;
          state.swapEnemySourceIdx = null;
          triggerHaptic('medium');
          renderDraftBoard();
          refreshLiveAnalysisIfOpen();
          const srcLane = ENEMY_SLOT_LANES[srcIdx] || '';
          const dstLane = ENEMY_SLOT_LANES[dstIdx] || '';
          if (srcChamp && dstChamp) {
            showToast(`⇄ Swapped ${srcChamp.name} (${dstLane}) ↔ ${dstChamp.name} (${srcLane})`);
          } else if (srcChamp) {
            showToast(`⇄ Moved ${srcChamp.name} → ${dstLane}`);
          }
        }
      }
    };

    window.addEventListener('pointerup', (e) => finishDrag(e, true));
    window.addEventListener('pointercancel', (e) => finishDrag(e, false));
    window.addEventListener('blur', () => finishDrag(null, false));
  })();

  // === v3.6.68 SMOOTH FINGER / MOUSE DRAG-AND-DROP FOR PICKER ENEMY / ALLY CHAIN SWAP ===
  (() => {
    const chainBar = document.getElementById('picker-enemy-chain');
    if (!chainBar) return;

    const pDrag = {
      pending: false,
      active: false,
      srcIdx: -1,
      mode: null,
      hoverIdx: -1,
      pointerId: null,
      startX: 0,
      startY: 0,
      holdTimer: null,
      ghostEl: null,
      srcChipEl: null
    };

    const heroAt = (idx, mode=pDrag.mode) => mode==='allyTeam' ? draftAllyAt(ALL_ROLES[idx]) : state.enemies[idx];
    const clearHold = () => {
      if (pDrag.holdTimer) {
        clearTimeout(pDrag.holdTimer);
        pDrag.holdTimer = null;
      }
    };

    const clearHover = () => {
      chainBar.querySelectorAll('.enemy-slot-drop-hover').forEach(el => {
        el.classList.remove('enemy-slot-drop-hover');
      });
      pDrag.hoverIdx = -1;
    };

    const cleanupVisuals = () => {
      clearHold();
      clearHover();
      if (pDrag.srcChipEl) {
        pDrag.srcChipEl.classList.remove('enemy-slot-dragging-src');
        pDrag.srcChipEl = null;
      }
      if (pDrag.ghostEl) {
        pDrag.ghostEl.remove();
        pDrag.ghostEl = null;
      }
    };

    const updateGhost = (x, y) => {
      if (!pDrag.ghostEl) return;
      pDrag.ghostEl.style.left = `${x}px`;
      pDrag.ghostEl.style.top = `${y}px`;
    };

    const findChainTargetIdx = (x, y) => {
      const barRect = chainBar.getBoundingClientRect();
      if (
        y < barRect.top - 58 || y > barRect.bottom + 58 ||
        x < barRect.left - 28 || x > barRect.right + 28
      ) {
        return -1;
      }
      const slots = Array.from(chainBar.querySelectorAll('[data-picker-chain-slot]'));
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const s of slots) {
        const r = s.getBoundingClientRect();
        const idx = Number(s.dataset.pickerChainSlot);
        if (pDrag.mode==='allyTeam') {
          const scroller=chainBar.querySelector('#picker-enemy-chain-scroll')?.getBoundingClientRect();
          if (x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom&&(!scroller||(x>=scroller.left&&x<=scroller.right))) return idx;
          continue;
        }
        if (x >= r.left && x <= r.right) return idx;
        const cx = (r.left + r.right) / 2;
        const d = Math.abs(x - cx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      }
      return bestIdx;
    };

    const setChainHover = (targetIdx) => {
      if (targetIdx === pDrag.hoverIdx) return;
      clearHover();
      pDrag.hoverIdx = targetIdx;
      if (targetIdx !== -1 && targetIdx !== pDrag.srcIdx) {
        const slotEl = chainBar.querySelector(`[data-picker-chain-slot="${targetIdx}"]`);
        if (slotEl) slotEl.classList.add('enemy-slot-drop-hover');
        const laneLbl = pDrag.ghostEl ? pDrag.ghostEl.querySelector('[data-ghost-lane]') : null;
        if (laneLbl) laneLbl.textContent = `⇄ ${ENEMY_SLOT_LANES[targetIdx]}`;
        triggerHaptic('light');
      } else {
        const laneLbl = pDrag.ghostEl ? pDrag.ghostEl.querySelector('[data-ghost-lane]') : null;
        if (laneLbl) laneLbl.textContent = ENEMY_SLOT_LANES[pDrag.srcIdx] || '';
      }
    };

    const beginChainDrag = (x, y) => {
      if (pDrag.active) return;
      const champ = heroAt(pDrag.srcIdx);
      if (!champ) {
        pDrag.pending = false;
        pDrag.pointerId = null;
        return;
      }
      clearHold();
      pDrag.pending = false;
      pDrag.active = true;
      // A drag is not a tap. The post-drop click is handled by chain click suppression.
      _pressStartedAt=0; _pressedOn='';
      triggerHaptic('medium');

      const chip = chainBar.querySelector(`[data-picker-chain-slot="${pDrag.srcIdx}"]`);
      if (chip) {
        pDrag.srcChipEl = chip;
        chip.classList.add('enemy-slot-dragging-src');
      }
      const dragBtn = chainBar.querySelector(`[data-picker-chain-drag="${pDrag.srcIdx}"]`);
      try {
        if (dragBtn && pDrag.pointerId !== null && dragBtn.setPointerCapture) {
          dragBtn.setPointerCapture(pDrag.pointerId);
        }
      } catch (_) {}

      const ghost = document.createElement('div');
      ghost.id = 'enemy-drag-ghost';
      ghost.innerHTML = `
        <div class="w-10 h-10 rounded-xl overflow-hidden bg-cardLight border border-hexGold/70">
          ${renderChampImg(champ)}
        </div>
        <span class="text-[9.5px] font-black text-hexGold truncate w-full text-center leading-tight">${escapeHtml(champ.name)}</span>
        <span data-ghost-lane class="text-[8.5px] font-extrabold text-hexCyan uppercase leading-none">${escapeHtml(ENEMY_SLOT_LANES[pDrag.srcIdx] || '')}</span>
      `;
      document.body.appendChild(ghost);
      pDrag.ghostEl = ghost;
      updateGhost(x, y);
      setChainHover(findChainTargetIdx(x, y));
    };

    chainBar.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-picker-chain-drag]')) e.preventDefault();
    });

    chainBar.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // A new finger press is intentional; only suppress the previous drag's trailing click.
      if (!pDrag.active&&!pDrag.pending) suppressPickerChainClickUntil=0;
      if (e.target.closest('[data-action="picker-clear-enemy-slot"],[data-action="picker-clear-ally-slot"]')) return;
      const dragEl = e.target.closest('[data-picker-chain-drag]');
      if (!dragEl) return;
      const srcIdx = Number(dragEl.dataset.pickerChainDrag);
      const mode=state.pickerTarget?.type;
      if (!['enemy','allyTeam'].includes(mode)||Number.isNaN(srcIdx)||!heroAt(srcIdx,mode)||(mode==='allyTeam'&&state.pickerSwapMode)) return;

      cleanupVisuals();
      pDrag.pending = true;
      pDrag.active = false;
      pDrag.srcIdx = srcIdx;
      pDrag.mode = mode;
      pDrag.hoverIdx = -1;
      pDrag.pointerId = e.pointerId;
      pDrag.startX = e.clientX;
      pDrag.startY = e.clientY;

      pDrag.holdTimer = setTimeout(() => {
        if (pDrag.pending && !pDrag.active) {
          beginChainDrag(pDrag.startX, pDrag.startY);
        }
      }, 170);
    });

    window.addEventListener('pointermove', (e) => {
      if (!pDrag.pending && !pDrag.active) return;
      if (pDrag.pointerId !== null && e.pointerId !== pDrag.pointerId) return;

      if (pDrag.pending && !pDrag.active) {
        const dx = e.clientX - pDrag.startX;
        const dy = e.clientY - pDrag.startY;
        if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          beginChainDrag(e.clientX, e.clientY);
        } else if (Math.abs(dy) >= 12 && Math.abs(dy) >= Math.abs(dx)) {
          clearHold();
          pDrag.pending = false;
          pDrag.pointerId = null;
        }
        return;
      }

      if (pDrag.active) {
        updateGhost(e.clientX, e.clientY);
        setChainHover(findChainTargetIdx(e.clientX, e.clientY));
      }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (pDrag.active) e.preventDefault();
    }, { passive: false });

    const finishChainDrag = (e, commit) => {
      if (!pDrag.pending && !pDrag.active) return;
      if (pDrag.pointerId !== null && e && e.pointerId !== undefined && e.pointerId !== pDrag.pointerId) return;

      const wasActive = pDrag.active;
      const srcIdx = pDrag.srcIdx, mode=pDrag.mode;
      const dstIdx = (wasActive && e && typeof e.clientX === 'number')
        ? findChainTargetIdx(e.clientX, e.clientY)
        : pDrag.hoverIdx;

      cleanupVisuals();
      pDrag.pending = false;
      pDrag.active = false;
      pDrag.srcIdx = -1;
      pDrag.pointerId = null;

      if (wasActive) {
        suppressPickerChainClickUntil = Date.now() + 380;
        if (commit && dstIdx !== -1 && dstIdx !== srcIdx && dstIdx >= 0 && dstIdx < 5) {
          triggerHaptic('medium');
          if(state.pickerTarget?.type===mode&&!document.getElementById('picker-modal').matches('.hidden, .modal-backdrop-closing')) {
            if(mode==='allyTeam') commitPickerAllySwap(srcIdx,dstIdx);
            else commitPickerEnemySwap(srcIdx,dstIdx);
          }
        }
      }
    };

    document.addEventListener('click', e => {
      if(e.target.closest('[data-action="switch-picker-team"]'))finishChainDrag(null,false);
    },true);
    window.addEventListener('pointerup', (e) => finishChainDrag(e, true));
    window.addEventListener('pointercancel', (e) => finishChainDrag(e, false));
    window.addEventListener('blur', () => finishChainDrag(null, false));
  })();

  document.addEventListener('input', e => {
    const el = e.target.closest?.('[data-adc-weight]');
    if (!el || !PLAYSTYLE_WEIGHTS.includes(el.dataset.adcWeight)) return;
    const output = el.closest('[data-adc-playstyle-form]')?.querySelector('[data-adc-weight-output="' + el.dataset.adcWeight + '"]');
    if (output) output.textContent = el.value + '%';
  });
  document.addEventListener('click', (e) => {
    if (Date.now() < suppressEnemyClickUntil && e.target.closest('#enemy-slots')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (Date.now() < suppressPickerChainClickUntil && e.target.closest('#picker-enemy-chain')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (!action.includes('backdrop')) {
      if (action === 'run-analysis' || action === 'pin-modal-hud' || action === 'send-analysis-hud' || action === 'toggle-hud') {
        triggerHaptic('heavy');
      } else if (action === 'switch-tab' || action === 'pick-champ' || action === 'open-guide' || action === 'apply-counter-pick' || action === 'unlock-my-champ' || action === 'apply-ally-partner' || action === 'swap-enemy-slot') {
        triggerHaptic('medium');
      } else {
        triggerHaptic('light');
      }
    }

    if (action === 'replay-splash') {
      const sp = document.getElementById('app-splash');
      if (sp && !IS_OVERLAY_MODE) {
        sp.dataset.done = '0';
        sp.style.display = 'flex';
        sp.classList.remove('splash-exit');
        const fill = sp.querySelector('.splash-bar-fill');
        if (fill) { fill.style.animation = 'none'; void fill.offsetWidth; fill.style.animation = ''; }
        const closeAgain = () => {
          if (sp.dataset.done === '1') return;
          sp.dataset.done = '1';
          sp.classList.add('splash-exit');
          setTimeout(() => { sp.style.display = 'none'; }, 500);
        };
        sp.addEventListener('click', closeAgain, { once: true });
        setTimeout(closeAgain, 1450);
      }
    } else if (action === 'switch-tab') {
      if (el.dataset.tab === state.activeTab) pageScrollTo({ top: 0, behavior: 'smooth' });
      else switchTab(el.dataset.tab);
    } else if (action === 'set-lane-filter') {
      state.laneFilter = el.dataset.lane;
      renderLaneFilters();
      renderChampionGrid();
      playTabEnter('guides');
    } else if (action === 'toggle-verified-only') {
      state.verifiedOnly = !state.verifiedOnly;
      const btn = document.getElementById('btn-verified-only');
      btn.className = state.verifiedOnly
        ? 'px-3 py-2 rounded-xl text-xs font-extrabold border transition bg-sustainGreen/20 border-sustainGreen text-sustainGreen'
        : 'px-3 py-2 rounded-xl text-xs font-extrabold border transition bg-obsidian border-slate-700/80 text-slate-300 hover:border-sustainGreen';
      renderChampionGrid();
    } else if (action === 'toggle-guide-sort') {
      state.sortMode = state.sortMode === 'tier' ? 'az' : 'tier';
      document.getElementById('btn-sort-guides').textContent = state.sortMode === 'tier' ? 'Sort: Tier S+' : 'Sort: A → Z';
      renderChampionGrid();
    } else if (action === 'inspect-item') {
      e.stopPropagation();
      const { slot } = el.dataset, shown = state.lastAnalysis;
      openItemModal(el.dataset.item, slot && shown ? (slot === 'boots' ? shown.bootWhy : shown.items?.[slot]?.why) : null);
    } else if (action === 'inspect-rune') {
      e.stopPropagation();
      openRuneModal(el.dataset.rune);
    } else if (action === 'inspect-spell') {
      e.stopPropagation();
      openSpellModal(el.dataset.spell);
    } else if (action === 'close-item-modal') {
      e.stopPropagation();
      closeItemModal();
    } else if (action === 'close-item-backdrop') {
      if (e.target === el) closeItemModal();
    } else if (action === 'jump-to-enemy-board') {
      scrollToDraftElement(document.getElementById('draft-enemy-col'));
    } else if (action === 'open-guide') {
      openGuideModal(el.dataset.champ);
    } else if (action === 'close-guide') {
      e.stopPropagation();
      closeGuideModal();
    } else if (action === 'close-guide-backdrop') {
      if (e.target === el) closeGuideModal();
    } else if (action === 'set-modal-role') {
      state.activeModalRole = el.dataset.role || 'primary';
      state.activeModalSwap = 'base';
      renderGuideModal();
    } else if (action === 'set-modal-swap') {
      state.activeModalSwap = el.dataset.swap;
      state._preserveGuideScroll = true;
      renderGuideModal();
    } else if (action === 'set-stats-tier') {
      const t = el.dataset.tier;
      if (t && ['0', '1', '2', '3', '4'].includes(t)) {
        state.activeStatsTier = t;
        try { localStorage.setItem('wrf_stats_tier_v1', t); } catch (_) {}
        state._preserveGuideScroll = true;
        renderGuideModal();
      }
    } else if (action === 'select-modal-ability') {
      const k = el.dataset.abilityKey || 'Q';
      state.activeModalAbility = k;
      const c = state.activeModalChamp;
      if (c) {
        const box = document.getElementById('guide-abilities-box');
        const cached = (!DD_UNAVAILABLE_CHAMPS.has(c.name) && SKILL_DATA_CACHE[c.ddragonId]) ? SKILL_DATA_CACHE[c.ddragonId] : null;
        if (box) box.innerHTML = buildAbilitiesInnerHtml(c, cached, k);
      }
    } else if (action === 'refresh-live-ranks') {
      triggerLiveRankStatsSync(false);
    } else if (action === 'pin-card-hud') {
      e.stopPropagation();
      const c = CHAMPS_BY_NAME[el.dataset.champ];
      if (c) {
        const prefLane = (state.laneFilter && state.laneFilter !== 'All' && state.laneFilter !== 'Favorites' && c.lanes.includes(state.laneFilter))
          ? state.laneFilter
          : (c.lanes[0] || '');
        pinBaseBuildToOverlay(c, prefLane);
      }
    } else if (action === 'pin-modal-hud') {
      const c = state.activeModalChamp;
      if (c) {
        const modalRole = state.activeModalRole || 'primary';
        const modalLane = modalRole === 'primary' ? (c.lanes[0] || '') : modalRole;
        const res = previewCounterBuild(c, state.activeModalSwap, modalRole);
        const baseTag = c.lanes.length > 1 ? `BASE ${modalLane.toUpperCase()}` : `BASE ${DB.patch}`;
        const modeTag = state.activeModalSwap === 'base' ? '' : SWAP_MODES.find(m => m.id === state.activeModalSwap)?.label;
        const tagLabel = res.activeBuildObj.loadoutMode==='onhit' ? ['On-Hit',modeTag].filter(Boolean).join(' · ') : res.playstyle ? ['Personalized', modeTag].filter(Boolean).join(' · ')
          : modeTag || (res.activeBuildObj.isCustom ? res.activeBuildObj.activeSlotLabel : baseTag);
        const p = buildOverlayPayloadFromAnalysis({
          ...res,
          champ: c,
          activeTag: tagLabel,
          activeLane: modalLane,
          availableLanes: c.lanes || [],
          preferFullLoadout: true
        });
        const nativeSent = syncToAndroidSystemHud(p);
        draftUnderBase = draftPicks();
        updateHud(p, nativeSent);
        closeGuideModal();
        if (!nativeSent) showToast(`${c.name} (${tagLabel}) pinned to Floating HUD!`);
      }
    } else if (action === 'open-wrf') {
      e.stopPropagation();
      openWildRiftFire(el.dataset.url, el.dataset.label || 'WildRiftFire');
    } else if (action === 'close-link-drawer') {
      closeLinkDrawer();
    } else if (action === 'copy-drawer-url') {
      copyTextToClipboard(state.drawerUrl);
      showToast('URL copied to clipboard!');
    } else if (action === 'toggle-hud') {
      if (window.AndroidBridge && typeof window.AndroidBridge.toggleSystemOverlay === 'function') {
        state.hudData = null;
        window.AndroidBridge.toggleSystemOverlay('');
        return;
      }
      const hud = document.getElementById('floating-hud');
      if (!state.hudData) {
        showToast('Pick or Compute a Counter Hero first to pin to HUD!');
        return;
      }
      if (hud.classList.contains('hidden')) {
        hud.classList.remove('hidden');
        document.getElementById('hud-expanded').classList.remove('hidden');
        document.getElementById('hud-orb').classList.add('hidden');
      } else {
        hud.classList.add('hidden');
      }
    } else if (action === 'minimize-hud') {
      document.getElementById('hud-expanded').classList.add('hidden');
      document.getElementById('hud-orb').classList.remove('hidden');
    } else if (action === 'restore-hud') {
      document.getElementById('hud-orb').classList.add('hidden');
      document.getElementById('hud-expanded').classList.remove('hidden');
    } else if (action === 'hide-hud') {
      document.getElementById('floating-hud').classList.add('hidden');
    } else if (action === 'apply-spare-swap') {
      const spIdx = Number(el.dataset.spareIdx);
      const cur = state.lastAnalysis;
      const sp = (cur && Array.isArray(cur.spareItems)) ? cur.spareItems[spIdx] : null;
      if (cur && sp && cur.items && cur.items[sp.targetIdx]) {
        const curItemNames = cur.items.map(s => s.item);
        const onHit = cur.activeBuildObj?.loadoutMode === 'onhit';
        if (onHit && (sp.targetIdx !== 4 || !validOnHitFlex(sp.item) || curItemNames.includes(sp.item))) {
          showToast('On-Hit: items 1–4 are fixed. Choose a legal item for Slot #5.');
          return;
        }
        const effGrp = cur.effectiveGroup || getClassGroup(cur.effectiveArchetype || cur.champ?.archetype || 'Crit');
        const isSupLane = state.myRole === 'Support';
        const isProtectedSlot = (idx) => {
          if (idx === 0) return true;
          if (idx === 1 && (effGrp === 'ADC' || (effGrp === 'ENCHANTER' && isSupLane))) return true;
          return false;
        };
        const forcedHit = findWrfExclusiveConflict(sp.item, curItemNames, -1, { includeAntiTags: true });
        if (forcedHit && isProtectedSlot(forcedHit.idx)) {
          const lbl = WRF_EXCL_GROUP_LABELS[forcedHit.group] || 'Exclusive passive';
          showToast(`⚠️ Cannot equip ${sp.item} — conflicts with protected Slot #${forcedHit.idx + 1} (${forcedHit.item}: ${lbl}).`, 3200);
          return;
        }
        const targetIdx = onHit ? 4 : forcedHit ? forcedHit.idx : sp.targetIdx;
        const prevSlot = cur.items[targetIdx];
        const swappedItems = cur.items.map((s, i) => i === targetIdx
          ? { item: sp.item, origItem: s.origItem, swapped: true, locked: true, byPlayer: true, reason: `${sp.tag}: ${sp.reason}` }
          : s
        );
        const nextItems = explainItems(swappedItems, cur.champ, cur.activeBuildObj, state.myRole);
        const nextItemNames = nextItems.map(s => s.item);
        const nextHasActive = nextItemNames.some(isWrfActiveItem);
        const nextHasAntiHeal = nextItemNames.some(isWrfAntiHeal);
        const nextHasAntiShield = nextItemNames.some(isWrfAntiShield);
        const keepSpareValid = (x, isRestore = false) => {
          if (!x || !x.item || nextItemNames.includes(x.item)) return false;
          if (onHit) return validOnHitFlex(x.item);
          if (nextHasActive && isWrfActiveItem(x.item)) return false;
          if (!isRestore && nextHasAntiHeal && isWrfAntiHeal(x.item)) return false;
          if (!isRestore && nextHasAntiShield && isWrfAntiShield(x.item)) return false;
          const hit = findWrfExclusiveConflict(x.item, nextItemNames);
          if (hit && isProtectedSlot(hit.idx)) return false;
          return true;
        };
        const swappedOutSpare = {
          item: prevSlot.item,
          tag: 'PREV SLOT',
          reason: `Restore previous Slot #${targetIdx + 1} build item`,
          targetIdx,
          replaceItem: sp.item,
          prio: 50
        };
        const remSpares = cur.spareItems
          .filter((_, i) => i !== spIdx)
          .filter(x => keepSpareValid(x, false))
          .map(x => {
            if (onHit) return {...x,targetIdx:4,replaceItem:nextItemNames[4]};
            const xc = findWrfExclusiveConflictIdx(x.item, nextItemNames);
            if (xc !== -1) return { ...x, targetIdx: xc, replaceItem: nextItemNames[xc] };
            return x.targetIdx === targetIdx ? { ...x, replaceItem: sp.item } : x;
          });
        const nextSpares = [
          ...remSpares,
          ...(keepSpareValid(swappedOutSpare, true) ? [swappedOutSpare] : [])
        ].slice(0, 3);
        const nextRes = {
          ...cur,
          items: nextItems,
          buildConfidence: onHit ? null : rateBuild(nextItems, cur.bootWhy, cur.runeWhy),
          spareItems: nextSpares,
          activeSpareSwap: { item: sp.item, prevItem: prevSlot.item, targetIdx }
        };
        state.lastAnalysis = nextRes;
        renderAnalyzerOutput(nextRes, { scroll: false, highlightSlots: [targetIdx] });
        if (IS_OVERLAY_MODE) syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(nextRes));
        else {
          try {
            if (window.AndroidBridge && typeof window.AndroidBridge.updateOverlayPayload === 'function') {
              syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(nextRes));
            }
          } catch (_) {}
        }
        showToast(`⚡ Swapped #${targetIdx + 1} ${prevSlot.item} → ${sp.item} (HUD synced)!`);
      }
    } else if (action === 'clear-spare-swap') {
      if (state.lastAnalysis?.champ) {
        const fresh = computeLocalAnalysis();
        state.lastAnalysis = fresh;
        renderAnalyzerOutput(fresh, { scroll: false });
        if (!fresh.champ) { clearUnavailableDraftHud(); return; }
        try { syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(fresh)); } catch (_) {}
        showToast('↺ Restored recommended Counter-Build!');
      }
    } else if (action === 'toggle-ingame-focus') {
      toggleInGameFocus();
    } else if (action === 'jump-draft-enemies') {
      if (el._longPressFired) { el._longPressFired = false; return; }
      stepDraftSection(-1);
    } else if (action === 'jump-draft-counters') {
      if (el._longPressFired) { el._longPressFired = false; return; }
      stepDraftSection(1);
    } else if (action === 'toggle-draft-threats') {
      state.draftThreatsCollapsed = !state.draftThreatsCollapsed;
      renderDraftBoard();
    } else if (action === 'toggle-draft-setup') {
      state.draftSetupCollapsed = !state.draftSetupCollapsed;
      renderDraftBoard();
      requestAnimationFrame(updateDraftQuickNavVisibility);
    } else if (action === 'toggle-why') {
      state.whyOpen = !state.whyOpen;
      if (state.lastAnalysis) renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
    } else if (action === 'toggle-draft-runes') {
      state.draftRunesCollapsed = !state.draftRunesCollapsed;
      if (state.lastAnalysis) renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
      syncInGameFocusBtn();
    } else if (action === 'toggle-draft-counters') {
      state.draftCountersCollapsed = !state.draftCountersCollapsed;
      if (state.lastAnalysis) renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
      syncInGameFocusBtn();
    } else if (action === 'set-my-role') {
      state.myRole = el.dataset.role || 'Dragon';
      state.matchHeroLock=null; state.inventory=null;
      try { localStorage.setItem('wrf_last_lane', state.myRole); } catch (_) {}
      state.myChamp = null; state.matchHeroLock = null;
      state.teamFitNeed = 'auto'; state.teamAllies = {};
      state.allyPartner = null;
      state.allyPartnerSpell = null;
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'launch-wr-hud') {
      if (window.AndroidBridge && typeof window.AndroidBridge.launchWildRiftWithHud === 'function') {
        state.hudData = null;
        window.AndroidBridge.launchWildRiftWithHud('');
      } else {
        showToast('Available in the Android APK build.');
      }
    } else if (action === 'toggle-favorite') {
      e.stopPropagation();
      const nm = el.dataset.champ;
      if (nm) {
        if (state.favorites.has(nm)) {
          state.favorites.delete(nm);
          showToast(`Removed ${nm} from ★ My Pool`);
        } else {
          state.favorites.add(nm);
          showToast(`Added ${nm} to ★ My Pool!`);
        }
        saveFavorites();
        renderLaneFilters();
        renderChampionGrid();
        renderDraftBoard();
        if (state.poolOnly) refreshLiveAnalysisIfOpen();
        if (state.activeModalChamp && !document.getElementById('guide-modal').classList.contains('hidden')) {
          renderGuideModal();
        }
        const pickerModalEl = document.getElementById('picker-modal');
        if (pickerModalEl && !pickerModalEl.classList.contains('hidden')) {
          renderPickerRoleFilters();
          renderPickerGrid();
        }
      }
    } else if (action === 'toggle-pool-only') {
      state.poolOnly = !state.poolOnly;
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'toggle-fed-enemy') {
      const nm = el.dataset.champName;
      if (nm) {
        const wasCleared = state.fedEnemies.has(nm);
        if (wasCleared) {
          state.fedEnemies.delete(nm);
        } else {
          state.fedEnemies.add(nm);
        }
        renderDraftBoard();
        const refreshed = refreshLiveAnalysisIfOpen({ fromFed: true, fedName: nm, wasCleared });
        if (!refreshed) {
          showToast(wasCleared ? `Cleared 🔥 Fed flag on ${nm}` : `🔥 ${nm} marked FED — adapting counter build!`);
        }
      }
    } else if (action === 'toggle-draft-skills') {
      state.draftSkillsExpanded = !state.draftSkillsExpanded;
      if (state.lastAnalysis) renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
    } else if (action === 'apply-ally-partner') {
      const found = CHAMPS_BY_NAME[el.dataset.champName];
      const partnerLbl = state.myRole === 'Dragon' ? 'Support' : 'ADC';
      if (found && !allyPickBlocked(found.name,allyDuoLane(state.myRole))) {
        if (state.allyPartner && state.allyPartner.name === found.name) {
          state.allyPartner = null;
          state.allyPartnerSpell = null;
          renderDraftBoard();
          refreshLiveAnalysisIfOpen();
          showToast(`Cleared Ally ${partnerLbl}`);
        } else {
          state.allyPartner = found;
          state.allyPartnerSpell = null;
          recordChampPick('ally', found.name);
          renderDraftBoard();
          if (state.lastAnalysis || state.myChamp || state.enemies.some(Boolean)) {
            runAnalysis({ scroll: false });
          }
          showToast(`🤝 Locked Ally ${partnerLbl}: ${found.name}`);
        }
      }
    } else if (action === 'clear-my-champ') {
      state.myChamp = null; state.matchHeroLock = null;
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
      showToast('Cleared Your Champion — Auto-Counter active.');
    } else if (action === 'clear-ally-partner') {
      state.allyPartner = null;
      state.allyPartnerSpell = null;
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'set-ally-partner-spell') {
      if (state.allyPartner) {
        const rawSp = String(el.dataset.spell || '').trim();
        const defSp = getDefaultAllyPartnerSpell(state.allyPartner, state.myRole);
        state.allyPartnerSpell = (!rawSp || rawSp === defSp) ? null : rawSp;
        triggerHaptic('light');
        renderDraftBoard();
        if (state.lastAnalysis || state.myChamp || state.enemies.some(Boolean)) {
          runAnalysis({ scroll: false });
        }
      }
    } else if (action === 'set-picker-role') {
      state.pickerRoleFilter = el.dataset.role || 'All';
      if (state.pickerSearchOpen) setPickerSearchOpen(false);
      else renderPickerRoleFilters();
      renderPickerGrid();
      const pg = document.getElementById('picker-grid');
      if (pg) pg.scrollTop = 0;
    } else if (action === 'toggle-picker-search') {
      const nextOpen = !state.pickerSearchOpen;
      setPickerSearchOpen(nextOpen, { focusInput: nextOpen });
      renderPickerGrid();
    } else if (action === 'close-picker-search') {
      setPickerSearchOpen(false);
      renderPickerGrid();
    } else if (action === 'add-next-enemy') {
      openNextEnemyPicker();
    } else if (action === 'set-team-fit-need') {
      state.teamFitNeed=normalizeTeamFitNeed(el.dataset.need);
      renderDraftBoard(); refreshLiveAnalysisIfOpen();
    } else if (action === 'clear-team-ally' || action === 'picker-clear-ally-slot') {
      e.stopPropagation();
      if(setDraftAlly(el.dataset.role,null)){
        renderDraftBoard(); refreshLiveAnalysisIfOpen();
        if(state.pickerTarget?.type==='allyTeam' && action==='picker-clear-ally-slot') jumpAllyPicker(el.dataset.role);
      }
    } else if (action === 'toggle-picker-ally-swap') {
      if (state.pickerTarget?.type!=='allyTeam' || !allyPickerLanes().some(r=>draftAllyAt(r))) return;
      state.pickerSwapMode=!state.pickerSwapMode; state.pickerSwapSourceIdx=null;
      if(state.pickerSwapMode) showToast('Tap a picked ally, then tap target lane to swap');
      renderPickerEnemyChain();
    } else if (action === 'picker-jump-ally-slot') {
      const role=el.dataset.role, idx=ALL_ROLES.indexOf(role);
      if(state.pickerTarget?.type!=='allyTeam'||!allyPickerLanes().includes(role)) return;
      if(state.pickerSwapMode) {
        if(state.pickerSwapSourceIdx===null) {
          if(draftAllyAt(role)) {state.pickerSwapSourceIdx=idx;renderPickerEnemyChain();}
        } else if(state.pickerSwapSourceIdx===idx) {
          state.pickerSwapMode=false;state.pickerSwapSourceIdx=null;renderPickerEnemyChain();
        } else commitPickerAllySwap(state.pickerSwapSourceIdx,idx);
      } else jumpAllyPicker(role);
    } else if (action === 'switch-picker-team') {
      switchPickerTeam(el.dataset.team);
    } else if (action === 'open-picker') {
      openPicker(el.dataset.pickerType, el.dataset.slotIndex);
    } else if (action === 'hide-keyboard') {
      e.stopPropagation();
      dismissKeyboard();
    } else if (action === 'picker-done') {
      e.stopPropagation();
      closePicker();
    } else if (action === 'back-picker') {
      backFromPicker();
    } else if (action === 'hud-build-lane') {
      showHudBuildChoices(state.pickerTarget?.champion, el.dataset.lane);
    } else if (action === 'hud-build-choice') {
      chooseHudBuild(el.dataset.choice);
    } else if (action === 'close-picker') {
      e.stopPropagation();
      closePicker();
    } else if (action === 'close-picker-backdrop') {
      if (e.target === el) closePicker();
    } else if (action === 'select-auto-champ') {
      if (state.pickerTarget?.type === 'allyPartner') {
        state.allyPartner = null;
        state.allyPartnerSpell = null;
      } else {
        state.myChamp = null; state.matchHeroLock = null;
      }
      closePicker();
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'toggle-picker-sort') {
      state.pickerSortMode = state.pickerSortMode === 'az' ? 'smart' : 'az';
      try { localStorage.setItem('wrf_picker_sort_v1', state.pickerSortMode); } catch (_) {}
      syncPickerSortBtn();
      renderPickerGrid();
      const pg = document.getElementById('picker-grid');
      if (pg) pg.scrollTop = 0;
    } else if (action === 'toggle-picker-swap') {
      if (!state.enemies.some(Boolean)) {
        state.pickerSwapMode = false;
        state.pickerSwapSourceIdx = null;
        showToast('Pick at least 1 enemy first to swap lanes.');
      } else if (state.pickerSwapMode) {
        state.pickerSwapMode = false;
        state.pickerSwapSourceIdx = null;
      } else {
        state.pickerSwapMode = true;
        const curIdx = state.pickerTarget?.slotIndex;
        state.pickerSwapSourceIdx = (curIdx !== undefined && state.enemies[curIdx]) ? curIdx : null;
        showToast(state.pickerSwapSourceIdx !== null
          ? `Tap target lane to swap ${state.enemies[state.pickerSwapSourceIdx].name}`
          : 'Tap an enemy icon, then tap target lane to swap');
      }
      renderPickerEnemyChain();
    } else if (action === 'picker-jump-enemy-slot') {
      const sIdx = Number(el.dataset.slotIdx);
      if (!Number.isNaN(sIdx) && sIdx >= 0 && sIdx < 5 && state.pickerTarget?.type === 'enemy') {
        if (state.pickerSwapMode) {
          if (state.pickerSwapSourceIdx === null) {
            if (!state.enemies[sIdx]) {
              showToast('Tap a picked enemy first, then tap target lane.');
            } else {
              state.pickerSwapSourceIdx = sIdx;
              renderPickerEnemyChain();
            }
          } else if (state.pickerSwapSourceIdx === sIdx) {
            state.pickerSwapMode = false;
            state.pickerSwapSourceIdx = null;
            renderPickerEnemyChain();
          } else {
            commitPickerEnemySwap(state.pickerSwapSourceIdx, sIdx);
          }
          return;
        }
        state.pickerTarget.slotIndex = sIdx;
        state.pickerRoleFilter = ENEMY_SLOT_LANES[sIdx] || 'All';
        setPickerSearchOpen(false);
        updatePickerHeaderTitle();
        renderPickerEnemyChain();
        renderPickerGrid();
        const pg = document.getElementById('picker-grid');
        if (pg) pg.scrollTop = 0;
      }
    } else if (action === 'picker-clear-enemy-slot') {
      e.stopPropagation();
      const sIdx = Number(el.dataset.slotIdx);
      if (!Number.isNaN(sIdx) && sIdx >= 0 && sIdx < 5) {
        const prev = state.enemies[sIdx];
        if (prev) state.fedEnemies.delete(prev.name);
        state.enemies[sIdx] = null;
        state.pickerSwapMode = false;
        state.pickerSwapSourceIdx = null;
        if (state.pickerTarget?.type === 'enemy') {
          state.pickerTarget.slotIndex = sIdx;
          state.pickerRoleFilter = ENEMY_SLOT_LANES[sIdx] || 'All';
          setPickerSearchOpen(false);
          updatePickerHeaderTitle();
          renderPickerEnemyChain();
          renderPickerGrid();
          const pg = document.getElementById('picker-grid');
          if (pg) pg.scrollTop = 0;
        }
        renderDraftBoard();
        refreshLiveAnalysisIfOpen();
      }
    } else if (action === 'picker-clear-all-enemies') {
      e.stopPropagation();
      state.enemies = [null, null, null, null, null];
      state.strategyLock = null;
      state.matchHeroLock = null;
      state.inventory = null;
      state.fedEnemies.clear();
      state.manualThreats.clear();
      state.swapEnemyMode = false;
      state.swapEnemySourceIdx = null;
      state.pickerSwapMode = false;
      state.pickerSwapSourceIdx = null;
      state.inGameFocus = false;
      state.draftSetupCollapsed = false;
      state.draftThreatsCollapsed = true;
      state.draftRunesCollapsed = false;
      state.draftCountersCollapsed = false;
      if (state.pickerTarget?.type === 'enemy') {
        state.pickerTarget.slotIndex = 0;
        state.pickerRoleFilter = ENEMY_SLOT_LANES[0] || 'All';
        setPickerSearchOpen(false);
        updatePickerHeaderTitle();
        renderPickerEnemyChain();
        renderPickerGrid();
        const pg = document.getElementById('picker-grid');
        if (pg) pg.scrollTop = 0;
      }
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
      showToast('Cleared all enemy slots.');
    } else if (action === 'pick-champ') {
      applyPickerSelection(el.dataset.champName, { fromKeyboard: false });
    } else if (action === 'toggle-swap-enemies') {
      const hasAnyEnemy = state.enemies.some(Boolean);
      if (!hasAnyEnemy) {
        state.swapEnemyMode = false;
        state.swapEnemySourceIdx = null;
        showToast('Pick at least 1 enemy first to swap lanes.');
      } else if (state.swapEnemyMode) {
        state.swapEnemyMode = false;
        state.swapEnemySourceIdx = null;
      } else {
        state.swapEnemyMode = true;
        state.swapEnemySourceIdx = null;
      }
      renderDraftBoard();
    } else if (action === 'cancel-swap-enemies') {
      state.swapEnemyMode = false;
      state.swapEnemySourceIdx = null;
      renderDraftBoard();
    } else if (action === 'swap-enemy-slot') {
      const idx = Number(el.dataset.slotIndex);
      if (!Number.isNaN(idx) && idx >= 0 && idx < state.enemies.length) {
        if (!state.swapEnemyMode || state.swapEnemySourceIdx === null) {
          if (!state.enemies[idx]) {
            if (!state.swapEnemyMode) {
              openPicker('enemy', idx);
            } else {
              showToast('Tap an enemy champion first, then tap target lane.');
            }
          } else {
            state.swapEnemyMode = true;
            state.swapEnemySourceIdx = idx;
            renderDraftBoard();
          }
        } else if (state.swapEnemySourceIdx === idx) {
          state.swapEnemyMode = false;
          state.swapEnemySourceIdx = null;
          renderDraftBoard();
        } else {
          const srcIdx = state.swapEnemySourceIdx;
          const srcChamp = state.enemies[srcIdx];
          const dstChamp = state.enemies[idx];
          state.enemies[srcIdx] = dstChamp;
          state.enemies[idx] = srcChamp;
          state.swapEnemyMode = false;
          state.swapEnemySourceIdx = null;
          renderDraftBoard();
          refreshLiveAnalysisIfOpen();
          const srcLane = ENEMY_SLOT_LANES[srcIdx] || '';
          const dstLane = ENEMY_SLOT_LANES[idx] || '';
          if (srcChamp && dstChamp) {
            showToast(`⇄ Swapped ${srcChamp.name} (${dstLane}) ↔ ${dstChamp.name} (${srcLane})`);
          } else if (srcChamp) {
            showToast(`⇄ Moved ${srcChamp.name} → ${dstLane}`);
          }
        }
      }
    } else if (action === 'remove-enemy') {
      const idx = Number(el.dataset.slotIndex);
      if (!Number.isNaN(idx) && idx >= 0 && idx < state.enemies.length) {
        const removed = state.enemies[idx];
        if (removed) state.fedEnemies.delete(removed.name);
        state.enemies[idx] = null;
        if (state.swapEnemySourceIdx === idx) {
          state.swapEnemyMode = false;
          state.swapEnemySourceIdx = null;
        }
        renderDraftBoard();
        refreshLiveAnalysisIfOpen();
        if (removed) showToast(`Removed ${removed.name} (${ENEMY_SLOT_LANES[idx] || ('Enemy #' + (idx + 1))})`);
      }
    } else if (action === 'reset-all-draft') {
      resetFullDraftSession({ clearNativeHud: true, silent: false });
    } else if (action === 'clear-enemies') {
      state.enemies = [null, null, null, null, null];
      state.strategyLock = null;
      state.matchHeroLock = null;
      state.inventory = null;
      state.fedEnemies.clear();
      state.manualThreats.clear();
      state.swapEnemyMode = false;
      state.swapEnemySourceIdx = null;
      state.pickerSwapMode = false;
      state.pickerSwapSourceIdx = null;
      state.inGameFocus = false;
      state.draftSetupCollapsed = false;
      state.draftThreatsCollapsed = true;
      state.draftRunesCollapsed = false;
      state.draftCountersCollapsed = false;
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'toggle-threat') {
      const id = el.dataset.threatId;
      if (state.manualThreats.has(id)) state.manualThreats.delete(id);
      else state.manualThreats.add(id);
      renderDraftBoard();
      refreshLiveAnalysisIfOpen();
    } else if (action === 'apply-counter-pick') {
      const found = CHAMPS_BY_NAME[el.dataset.champName];
      if (found) {
        state.excludedCounters.delete(found.name);
        state.myChamp = found; state.matchHeroLock = null;
        recordChampPick('my', found.name);
        state.draftRunesCollapsed = false;
        renderDraftBoard();
        runAnalysis({ scroll: true, scrollTarget: 'runes' });
      }
    } else if (action === 'unlock-my-champ') {
      state.myChamp = null; state.matchHeroLock = null;
      renderDraftBoard();
      runAnalysis({ scroll: false });
    } else if (action === 'exclude-counter-pick') {
      e.stopPropagation();
      const nm = el.dataset.champName;
      if (nm) {
        state.excludedCounters.add(nm);
        if (state.myChamp && state.myChamp.name === nm) {
          state.myChamp = null; state.matchHeroLock = null;
        }
        renderDraftBoard();
        runAnalysis({ scroll: false });
        showToast(`🚫 ${nm} marked Taken/Banned${state.lastAnalysis?.champ ? ' — promoted next counter!' : ' — no eligible counter.'}`);
      }
    } else if (action === 'restore-counter-pick') {
      e.stopPropagation();
      const nm = el.dataset.champName;
      if (nm) {
        state.excludedCounters.delete(nm);
        renderDraftBoard();
        runAnalysis({ scroll: false });
        showToast(`↺ ${nm} restored to Counter Picks`);
      }
    } else if (action === 'clear-excluded-counters') {
      e.stopPropagation();
      state.excludedCounters.clear();
      renderDraftBoard();
      runAnalysis({ scroll: false });
      showToast('↺ All excluded picks restored');
    } else if (action === 'run-analysis') {
      runAnalysis({ scroll: true });
    } else if (action === 'send-analysis-hud') {
      const r = state.lastAnalysis;
      if (r?.champ) {
        const p = buildOverlayPayloadFromAnalysis({ ...r, preferFullLoadout: !state.inGameFocus });
        const nativeSent = syncToAndroidSystemHud(p);
        updateHud(p, nativeSent);
        if (!nativeSent) showToast(`${r.champ.name} Counter-Build pinned to HUD!`);
      }
    } else if (action === 'open-external') {
      openWildRiftFire(el.dataset.url, el.dataset.label || 'WildRiftFire');
    } else if (action === 'set-tierlist-role') {
      state.tierListRole = el.dataset.role || 'All';
      renderChampionTierListTab();
    } else if (action === 'set-items-view-mode') {
      state.itemsViewMode = el.dataset.mode === 'grid' ? 'grid' : 'tier';
      renderItemsSection();
    } else if (action === 'set-item-cat') {
      if (state.itemsViewMode === 'tier') state.itemWrfCat = el.dataset.cat;
      else state.itemCatFilter = el.dataset.cat;
      renderItemCatFilters();
      renderItemsGrid();
    } else if (action === 'set-rune-filter') {
      state.runeTierFilter = el.dataset.cat || 'All';
      renderRuneTierListTab();
    } else if (action === 'set-wrf-stats-bracket') {
      state.statsBracket = el.dataset.bracket || '1';
      renderStatsTab();
    } else if (action === 'set-wrf-stats-role') {
      state.statsRole = el.dataset.role || 'All';
      renderStatsTab();
    } else if (action === 'sort-wrf-stats') {
      const col = el.dataset.col;
      if (state.statsSortCol === col) state.statsSortDir = state.statsSortDir === 'desc' ? 'asc' : 'desc';
      else { state.statsSortCol = col; state.statsSortDir = col === 'name' || col === 'role' ? 'asc' : 'desc'; }
      renderStatsTab();
    } else if (action === 'set-wrf-chart-metric') {
      state.statsChartMetric = el.dataset.metric || 'win';
      renderStatsCompareChart();
    } else if (action === 'toggle-wrf-compare') {
      const k = el.dataset.key;
      if (k) {
        if (state.statsCompareChamps.includes(k)) state.statsCompareChamps = state.statsCompareChamps.filter(x => x !== k);
        else if (state.statsCompareChamps.length < 6) state.statsCompareChamps.push(k);
        else showToast('Max 6 champions on chart — remove one first.');
        renderStatsTab();
      }
    } else if (action === 'remove-wrf-compare') {
      state.statsCompareChamps = state.statsCompareChamps.filter(x => x !== el.dataset.key);
      renderStatsTab();
    } else if (action === 'add-wrf-compare') {
      const k = el.dataset.key;
      if (k && !state.statsCompareChamps.includes(k)) state.statsCompareChamps.push(k);
      const ci = document.getElementById('wrf-compare-input');
      if (ci) ci.value = '';
      document.getElementById('wrf-compare-dropdown')?.classList.add('hidden');
      renderStatsTab();
    } else if (action === 'enable-adc-playstyle' || action === 'save-adc-playstyle') {
      const inGuide = Boolean(el.closest('#guide-modal-panel'));
      const champ = inGuide ? state.activeModalChamp : state.lastAnalysis?.champ;
      if (!champ) return;
      if (inGuide) {
        const role = state.activeModalRole || 'primary';
        const lane = role === 'primary' ? champ.lanes[0] : role;
        if (!profileEligible(champ, getBaseBuild(champ, role, lane), lane, { enabled: true })) return;
      } else if (!canPersonalizeLane(champ, state.myRole, true)) return;
      const p = normalizeAdcPlaystyle(state.adcPlaystyle);
      if (action === 'save-adc-playstyle') {
        const form = el.closest('[data-adc-playstyle-form]');
        if (!form) return;
        PLAYSTYLE_WEIGHTS.forEach(key => {
          const input = form.querySelector('[data-adc-weight="' + key + '"]');
          if (input) p[key] = Number(input.value);
        });
        p.requireLifesteal = Boolean(form.querySelector('[data-adc-lifesteal]')?.checked);
        p.preferBlade = Boolean(form.querySelector('[data-adc-blade]')?.checked);
        p.fightStyle = form.querySelector('[data-adc-fight]:checked')?.value || 'auto';
        p.legendRune = form.querySelector('[data-adc-rune]')?.checked ? 'alacrity' : 'auto';
      }
      if (action === 'save-adc-playstyle') saveAdcPlaystyle(p);
      saveLoadoutMode(champ.name, 'Dragon', 'personalized');
      if (inGuide) {
        state._preserveGuideScroll = true;
        renderGuideModal();
        renderDraftBoard();
      }
      renderChampionGrid();
      refreshLiveAnalysisIfOpen();
      showToast('Personalized Counter active — saved custom builds are unchanged.');
    } else if (action === 'set-loadout-mode') {
      const champNm = el.dataset.champ;
      const ln = el.dataset.lane;
      if (!CHAMPS_BY_NAME[champNm] || !ALL_ROLES.includes(ln)) return;
      const reqMode = normalizeLoadoutModeVal(el.dataset.mode);
      if (reqMode === 'onhit' && !canUseOnHitLane(CHAMPS_BY_NAME[champNm], ln)) return;
      if (reqMode === 'personalized' && !canPersonalizeLane(CHAMPS_BY_NAME[champNm], ln)) return;
      if (CUSTOM_SLOT_IDS.includes(reqMode) && !getCustomSlotsFor(champNm, ln)[reqMode]) {
        openBuildEditor(champNm, ln, reqMode);
        return;
      }
      saveLoadoutMode(champNm, ln, reqMode);
      renderChampionGrid();
      renderDraftBoard();
      if (state.activeModalChamp) {
        state._preserveGuideScroll = true;
        renderGuideModal();
      }
      if (state.lastAnalysis) refreshLiveAnalysisIfOpen();
      const chosenSlot = reqMode === 'base' ? null : getCustomSlotsFor(champNm, ln)[reqMode];
      showToast(reqMode === 'base'
        ? `Active for Draft: 🔥 Base ${DB.patch} (WRF)`
        : reqMode === 'onhit' ? 'Active for Draft: ⚔ On-Hit' : `Active for Draft: ★ ${chosenSlot?.name || `Custom ${reqMode}`}`);
    } else if (action === 'sync-champ-guide-live') {
      const c = CHAMPS_BY_NAME[el.dataset.champ];
      if (c) triggerChampionGuideLiveSync(c, false);
    } else if (action === 'sync-wrf-live') {
      runManualLiveSync();
    } else if (action === 'refresh-live-stats') {
      triggerLiveRankStatsSync(false);
    } else if (action === 'sync-ota') {
      if (window.AndroidBridge && typeof window.AndroidBridge.syncOtaDatabase === 'function') {
        showToast('📦 Downloading latest GitHub OTA database...');
        window.AndroidBridge.syncOtaDatabase(OTA_DB_URL);
      } else {
        showToast('OTA Sync runs inside the Android APK.');
      }

    } else if (action === 'open-build-editor') {
      e.stopPropagation();
      openBuildEditor(el.dataset.champ, el.dataset.lane, el.dataset.slot || null);
    } else if (action === 'editor-switch-slot') {
      if (state.editor && CUSTOM_SLOT_IDS.includes(String(el.dataset.slot))) {
        openBuildEditor(state.editor.champName, state.editor.lane, String(el.dataset.slot));
      }
    } else if (action === 'editor-copy-base') {
      if (state.editor) {
        const ed = state.editor;
        const c = CHAMPS_BY_NAME[ed.champName];
        if (c) {
          const base = getBaseBuild(c, ed.roleKey, ed.lane);
          ed.core = base.core.slice(0, 5);
          ed.bootT2 = base.bootT2;
          ed.bootT3 = base.bootT3;
          ed.keystone = base.runes.keystone;
          ed.primary = base.runes.primary.slice(0, 3);
          ed.primaryTree = detectRunePrimaryTree(ed.primary);
          ed.secondary = base.runes.secondary;
          const secT = RUNE_ICON_MAP[ed.secondary]?.tree;
          ed.secondaryTree = (secT && secT !== ed.primaryTree) ? secT : (getTreeNameList().find(t => t !== ed.primaryTree) || 'Resolve');
          ed.spells = base.spells.slice(0, 2);
          ed.skillOrder = base.skillOrder || 'Q > W > E';
          renderBuildEditor();
          showToast(`Loaded Base ${DB.patch} into Slot ${ed.slotId} draft (tap Save to keep).`);
        }
      }
    } else if (action === 'close-editor') {
      e.stopPropagation();
      closeBuildEditor();
    } else if (action === 'close-editor-backdrop') {
      if (e.target === el) closeBuildEditor();
    } else if (action === 'editor-open-item-slot') {
      if (state.editor) {
        const s = Number(el.dataset.slot);
        state.editor.pickingItemSlot = state.editor.pickingItemSlot === s ? null : s;
        state.editor.itemSearch = '';
        renderBuildEditor();
      }
    } else if (action === 'editor-close-item-picker') {
      if (state.editor) {
        state.editor.pickingItemSlot = null;
        renderBuildEditor();
      }
    } else if (action === 'editor-item-cat') {
      if (state.editor) {
        state.editor.itemCat = el.dataset.cat || 'All';
        renderBuildEditor();
      }
    } else if (action === 'editor-pick-item') {
      if (state.editor && state.editor.pickingItemSlot !== null) {
        const nm = el.dataset.item;
        const slot = state.editor.pickingItemSlot;
        const conflict = findWrfExclusiveConflict(nm, state.editor.core, slot, { includeAntiTags: true });
        if (conflict) {
          const lbl = WRF_EXCL_GROUP_LABELS[conflict.group] || 'Exclusive passive';
          showToast(`⚠️ ${lbl} — conflicts with ${conflict.item} in Slot #${conflict.idx + 1}. Replace Slot #${conflict.idx + 1} instead!`, 3400);
          return;
        }
        const dupIdx = state.editor.core.indexOf(nm);
        if (dupIdx !== -1 && dupIdx !== slot) {
          const prev = state.editor.core[slot];
          state.editor.core[dupIdx] = prev;
        }
        state.editor.core[slot] = nm;
        state.editor.pickingItemSlot = null;
        state.editor.itemSearch = '';
        renderBuildEditor();
      }
    } else if (action === 'editor-move-item') {
      if (state.editor) {
        const slot = Number(el.dataset.slot);
        const dir = Number(el.dataset.dir);
        const target = slot + dir;
        if (target >= 0 && target < state.editor.core.length) {
          const tmp = state.editor.core[slot];
          state.editor.core[slot] = state.editor.core[target];
          state.editor.core[target] = tmp;
          if (state.editor.pickingItemSlot === slot) state.editor.pickingItemSlot = target;
          renderBuildEditor();
        }
      }
    } else if (action === 'editor-pick-boot') {
      if (state.editor) {
        state.editor.bootT2 = el.dataset.t2;
        state.editor.bootT3 = el.dataset.t3;
        renderBuildEditor();
      }
    } else if (action === 'editor-pick-keystone') {
      if (state.editor) {
        state.editor.keystone = el.dataset.rune;
        renderBuildEditor();
      }
    } else if (action === 'editor-pick-primary-tree') {
      if (state.editor) {
        const newTree = el.dataset.tree;
        if (newTree && newTree !== state.editor.primaryTree) {
          state.editor.primaryTree = newTree;
          const rows = getTreeRowsShort(newTree);
          state.editor.primary = rows.map(r => r[0] || '');
          if (state.editor.secondaryTree === newTree) {
            const other = getTreeNameList().find(t => t !== newTree) || 'Resolve';
            state.editor.secondaryTree = other;
            state.editor.secondary = (getTreeRowsShort(other)[0] || ['Bone Plating'])[0];
          }
          renderBuildEditor();
        }
      }
    } else if (action === 'editor-pick-primary-rune') {
      if (state.editor) {
        const rIdx = Number(el.dataset.row);
        if (rIdx >= 0 && rIdx < 3) {
          state.editor.primary[rIdx] = el.dataset.rune;
          renderBuildEditor();
        }
      }
    } else if (action === 'editor-pick-secondary-tree') {
      if (state.editor) {
        const newTree = el.dataset.tree;
        if (newTree && newTree !== state.editor.primaryTree) {
          state.editor.secondaryTree = newTree;
          const flat = getTreeRowsShort(newTree).flat();
          if (!flat.includes(state.editor.secondary)) {
            state.editor.secondary = flat[0] || state.editor.secondary;
          }
          renderBuildEditor();
        }
      }
    } else if (action === 'editor-pick-secondary-rune') {
      if (state.editor) {
        state.editor.secondary = el.dataset.rune;
        renderBuildEditor();
      }
    } else if (action === 'editor-open-spell-slot') {
      if (state.editor) {
        const s = Number(el.dataset.slot);
        state.editor.pickingSpellSlot = state.editor.pickingSpellSlot === s ? null : s;
        renderBuildEditor();
      }
    } else if (action === 'editor-pick-spell') {
      if (state.editor && state.editor.pickingSpellSlot !== null) {
        const spName = el.dataset.spell;
        const slot = state.editor.pickingSpellSlot;
        const other = slot === 0 ? 1 : 0;
        if (state.editor.spells[other] === spName) {
          state.editor.spells[other] = state.editor.spells[slot];
        }
        state.editor.spells[slot] = spName;
        state.editor.pickingSpellSlot = null;
        renderBuildEditor();
      }
    } else if (action === 'editor-pick-skill-order') {
      if (state.editor) {
        state.editor.skillOrder = el.dataset.order;
        renderBuildEditor();
      }
    } else if (action === 'editor-save') {
      if (state.editor) {
        const ed = state.editor;
        if (!validCustomCore(ed.core) || !validCustomRunes({keystone:ed.keystone,primary:ed.primary,secondary:ed.secondary})) {
          showToast('Review your items and rune page: unavailable or incompatible selection.', 3400);
          return;
        }
        refreshCustomRecordsForEdit();
        const key = getCustomBuildKey(ed.champName, ed.lane);
        const sid = CUSTOM_SLOT_IDS.includes(String(ed.slotId)) ? String(ed.slotId) : '1';
        const cleanName = String(ed.slotName || `Custom ${sid}`).trim().slice(0, 22) || `Custom ${sid}`;
        const entry = normalizeCustomEntry(state.customBuilds[key]);
        entry.slots[sid] = {
          name: cleanName,
          core: ed.core.slice(0, 5),
          bootT2: ed.bootT2,
          bootT3: ed.bootT3,
          runes: {
            keystone: ed.keystone,
            primary: ed.primary.slice(0, 3),
            secondary: ed.secondary
          },
          spells: ed.spells.slice(0, 2),
          skillOrder: ed.skillOrder
        };
        state.customBuilds[key] = entry;
        saveLoadoutMode(ed.champName, ed.lane, sid);
        saveCustomBuilds();
        const savedName = ed.champName;
        const savedLane = ed.lane;
        closeBuildEditor();
        renderChampionGrid();
        renderDraftBoard();
        if (state.activeModalChamp && state.activeModalChamp.name === savedName) {
          state._preserveGuideScroll = true;
          renderGuideModal();
        }
        refreshLiveAnalysisIfOpen();
        showToast(`★ Saved "${cleanName}" (Slot ${sid}) & set active for Draft!`);
      }
    } else if (action === 'editor-reset-default') {
      if (state.editor) {
        const ed = state.editor;
        refreshCustomRecordsForEdit();
        const delKey = getCustomBuildKey(ed.champName, ed.lane);
        const sid = CUSTOM_SLOT_IDS.includes(String(ed.slotId)) ? String(ed.slotId) : '1';
        const entry = normalizeCustomEntry(state.customBuilds[delKey]);
        delete entry.slots[sid];
        if (Object.keys(entry.slots).length === 0) {
          delete state.customBuilds[delKey];
          if (state.loadoutModes[delKey] === sid) state.loadoutModes[delKey] = 'base';
        } else {
          state.customBuilds[delKey] = entry;
          if (state.loadoutModes[delKey] === sid) {
            state.loadoutModes[delKey] = 'base';
          }
        }
        saveCustomBuilds();
        const resetName = ed.champName;
        const resetLane = ed.lane;
        closeBuildEditor();
        renderChampionGrid();
        renderDraftBoard();
        if (state.activeModalChamp && state.activeModalChamp.name === resetName) {
          state._preserveGuideScroll = true;
          renderGuideModal();
        }
        refreshLiveAnalysisIfOpen();
        showToast(`🗑 Deleted Custom Slot ${sid} for ${resetName} (${resetLane})`);
      }
    } else if (action === 'reset-ota') {
      if (window.AndroidBridge && typeof window.AndroidBridge.resetOtaDatabase === 'function') {
        localStorage.removeItem('wrf_ota_last_check');
        window.AndroidBridge.resetOtaDatabase();
      } else {
        showToast('Already using the bundled database.');
      }
    }
  });

  window.appStarted = true;
  Motion.warmPages();
}
