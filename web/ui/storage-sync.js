function saveCustomBuilds() {
  try {
    state.customBuilds = normalizeAllCustomBuilds(state.customBuilds);
    const str = JSON.stringify(state.customBuilds);
    localStorage.setItem('wrf_custom_builds_v1', str);
    localStorage.setItem('wrf_loadout_modes_v1', JSON.stringify(state.loadoutModes || {}));
    _lastSyncedCustomBuildsStr = str;
  } catch (_) {}
}

let _lastSyncedPickHistoryStr = '';
function recordChampPick(bucket, champName, lane = '') {
  if (!champName) return;
  const b = (bucket === 'ally' || bucket === 'enemy') ? bucket : 'my';
  if (!state.pickHistory || typeof state.pickHistory !== 'object') {
    state.pickHistory = { my: {}, ally: {}, enemy: {}, enemyLane: {} };
  }
  if (!state.pickHistory[b]) state.pickHistory[b] = {};
  if (!state.pickHistory.enemyLane) state.pickHistory.enemyLane = {};
  const now = Date.now();
  const prev = state.pickHistory[b][champName];
  state.pickHistory[b][champName] = { c: (prev?.c || 0) + 1, t: now };
  if (b === 'enemy' && lane) {
    const lk = `${lane}|${champName}`;
    const prevL = state.pickHistory.enemyLane[lk];
    state.pickHistory.enemyLane[lk] = { c: (prevL?.c || 0) + 1, t: now };
  }
  try {
    const str = JSON.stringify(state.pickHistory);
    localStorage.setItem('wrf_pick_history_v1', str);
    _lastSyncedPickHistoryStr = str;
  } catch (_) {}
}

window.syncUserPrefsFromStorage = function (forceRefresh = false) {
  let changed = false;
  try {
    const rawCb = localStorage.getItem('wrf_custom_builds_v1') || '{}';
    if (forceRefresh || rawCb !== _lastSyncedCustomBuildsStr) {
      const parsed = JSON.parse(rawCb);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        state.customBuilds = normalizeAllCustomBuilds(parsed);
        _lastSyncedCustomBuildsStr = rawCb;
        changed = true;
      }
    }
    const rawLm = localStorage.getItem('wrf_loadout_modes_v1') || '{}';
    const parsedLm = JSON.parse(rawLm);
    if (parsedLm && typeof parsedLm === 'object' && !Array.isArray(parsedLm)) {
      const normLm = {};
      Object.entries(parsedLm).forEach(([k, v]) => {
        const mk = migrateWrfLaneKeyName(k);
        if (!normLm[mk] || mk === k) normLm[mk] = normalizeLoadoutModeVal(v);
      });
      if (JSON.stringify(state.loadoutModes || {}) !== JSON.stringify(normLm)) {
        state.loadoutModes = normLm;
        changed = true;
      }
    }
  } catch (_) {}
  try {
    const rawFav = localStorage.getItem('wrf_fav_champs_v1') || '[]';
    if (forceRefresh || rawFav !== _lastSyncedFavsStr) {
      const parsedFav = JSON.parse(rawFav);
      if (Array.isArray(parsedFav)) {
        state.favorites = new Set(parsedFav);
        _lastSyncedFavsStr = rawFav;
        changed = true;
      }
    }
  } catch (_) {}
  try {
    const rawPh = localStorage.getItem('wrf_pick_history_v1') || '';
    if (rawPh && (forceRefresh || rawPh !== _lastSyncedPickHistoryStr)) {
      const ph = JSON.parse(rawPh);
      if (ph && typeof ph === 'object') {
        state.pickHistory = {
          my: (ph.my && typeof ph.my === 'object') ? ph.my : {},
          ally: (ph.ally && typeof ph.ally === 'object') ? ph.ally : {},
          enemy: (ph.enemy && typeof ph.enemy === 'object') ? ph.enemy : {},
          enemyLane: (ph.enemyLane && typeof ph.enemyLane === 'object') ? ph.enemyLane : {}
        };
        _lastSyncedPickHistoryStr = rawPh;
      }
    }
    const savedSort = localStorage.getItem('wrf_picker_sort_v1');
    if (savedSort === 'smart' || savedSort === 'az') state.pickerSortMode = savedSort;
  } catch (_) {}
  try {
    const rawLr = localStorage.getItem('wrf_live_ranks_v1') || '';
    if (rawLr && (forceRefresh || rawLr !== _lastSyncedLiveRanksStr)) {
      const parsedLr = JSON.parse(rawLr);
      if (parsedLr && parsedLr.byHeroId) {
        normalizeRankStatsByHeroId(parsedLr.byHeroId);
        state.liveRankStats = parsedLr;
        _lastSyncedLiveRanksStr = rawLr;
        changed = true;
      }
    }
  } catch (_) {}
  if (changed && DB) {
    renderChampionGrid();
    renderDraftBoard();
    const gm = document.getElementById('guide-modal');
    if (gm && !gm.classList.contains('hidden') && state.activeModalChamp) {
      renderGuideModal();
    }
    refreshLiveAnalysisIfOpen();
  }
  if (IS_OVERLAY_MODE && DB) {
    fetch('wrf_live_overlay.json', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(ov => {
        if (!ov || typeof ov !== 'object' || !Object.keys(ov).length) return;
        const sig = getWrfLiveOverlaySig(ov);
        if (forceRefresh || (sig && sig !== _lastAppliedLiveOverlaySig)) {
          applyWrfLiveOverlay(ov);
          renderChampionGrid();
          renderDraftBoard();
          const gm2 = document.getElementById('guide-modal');
          if (gm2 && !gm2.classList.contains('hidden') && state.activeModalChamp) {
            renderGuideModal();
          }
          refreshLiveAnalysisIfOpen();
        }
      })
      .catch(() => {});
  }
  return changed;
};
