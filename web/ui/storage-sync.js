// Only write the selected champion/lane; another WebView may have edited a different one.
function saveLoadoutMode(champName, lane, mode) {
  const key = getCustomBuildKey(champName, lane);
  try { state.loadoutModes = readLoadoutModes(); } catch (_) {}
  state.loadoutModes[key] = normalizeLoadoutModeVal(mode);
  try { localStorage.setItem(LOADOUT_MODES_KEY, JSON.stringify(state.loadoutModes)); } catch (_) {}
  if (state.strategyLock?.champ === champName && state.strategyLock?.lane === lane) {
    state.strategyLock = null;
    if (typeof saveOverlayDraft === 'function') saveOverlayDraft();
  }
}

// Read fresh custom records before editing, so a stale window cannot erase another slot.
function refreshCustomRecordsForEdit() {
  try {
    const raw = localStorage.getItem('wrf_custom_builds_v1');
    if (raw !== null) state.customBuilds = normalizeAllCustomBuilds(JSON.parse(raw));
    state.loadoutModes = readLoadoutModes();
  } catch (_) {}
}

function saveCustomBuilds() {
  try {
    state.customBuilds = normalizeAllCustomBuilds(state.customBuilds);
    const str = JSON.stringify(state.customBuilds);
    localStorage.setItem('wrf_custom_builds_v1', str);
    localStorage.setItem(LOADOUT_MODES_KEY, JSON.stringify(state.loadoutModes || {}));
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

// Android calls this without an argument each time the draft window opens.
window.syncUserPrefsFromStorage = syncUserPrefs;

function syncUserPrefs(forceRefresh = false) {
  let changed = false;
  const previousProfile = JSON.stringify(normalizeAdcPlaystyle(state.adcPlaystyle));
  loadAdcPlaystyle();
  if (previousProfile !== JSON.stringify(state.adcPlaystyle)) changed = true;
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
    const normLm = readLoadoutModes();
    if (JSON.stringify(state.loadoutModes || {}) !== JSON.stringify(normLm)) {
      state.loadoutModes = normLm;
      changed = true;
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
    markTabsDirty('tierlist','stats');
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
}

// === THE FLOATING WINDOW'S DRAFT ===
// Its page is thrown away when the window is closed or Android needs the memory. A draft from the
// last few minutes comes back, so a wrong tap on the window's X does not cost the picks.
const OVERLAY_DRAFT_KEY = 'wrf_overlay_draft_v1';
const OVERLAY_DRAFT_MS = 10 * 60 * 1000;
let overlayDraftReady = false; // the empty board drawn at start must not overwrite the saved one

function overlayDraftPicks() {
  const name = c => c?.name || '';
  return {
    myRole: state.myRole, myChamp: name(state.myChamp), ally: name(state.allyPartner), allySpell: state.allyPartnerSpell || '',
    enemies: state.enemies.map(name), fed: [...state.fedEnemies], threats: [...state.manualThreats],
    teamAllies: state.teamAllies || {}, teamFitNeed: state.teamFitNeed || 'auto', matchHeroLock: state.matchHeroLock || null, inventory: state.inventory || null, strategyLock: state.strategyLock || null, excluded: [...state.excludedCounters], poolOnly: Boolean(state.poolOnly), computed: Boolean(state.lastAnalysis)
  };
}

let lastSavedOverlayDraft = '';
function saveOverlayDraft() {
  if (!IS_OVERLAY_MODE || !overlayDraftReady) return;
  const picks = overlayDraftPicks(), str = JSON.stringify(picks);
  if (str === lastSavedOverlayDraft) return; // a redraw is not a change, so it does not make the draft younger
  lastSavedOverlayDraft = str;
  try { localStorage.setItem(OVERLAY_DRAFT_KEY, JSON.stringify({ t: Date.now(), ...picks })); } catch (_) {}
}

function restoreOverlayDraft() {
  if (!IS_OVERLAY_MODE) return;
  overlayDraftReady = true;
  try {
    const d = JSON.parse(localStorage.getItem(OVERLAY_DRAFT_KEY) || 'null');
    const age = Date.now() - d?.t;
    if (!d || !Array.isArray(d.enemies)) return;
    const match = d.matchHeroLock, matchAge = Date.now()-match?.t;
    const liveMatch = match && matchAge>=0 && matchAge<40*60*1000 && d.computed
      && match.lane===d.myRole && d.enemies.filter(Boolean).length===5
      && match.team===d.enemies.filter(Boolean).sort().join() && Boolean(CHAMPS_BY_NAME[match.hero]);
    if (!(age >= 0 && age < OVERLAY_DRAFT_MS) && !liveMatch) return;
    if (!d.myChamp && !d.ally && !d.enemies.some(Boolean) && !Object.values(d.teamAllies || {}).some(Boolean) && (!d.teamFitNeed || d.teamFitNeed==='auto')) return;
    const champ = n => CHAMPS_BY_NAME[n] || null;
    const names = list => (Array.isArray(list) ? list : []).filter(champ);
    if (ALL_ROLES.includes(d.myRole)) state.myRole = d.myRole;
    if (typeof d.poolOnly === 'boolean') state.poolOnly = d.poolOnly;
    state.myChamp = champ(d.myChamp);
    state.strategyLock = d.strategyLock || null;
    state.teamAllies = d.teamAllies || {};
    state.teamFitNeed = ['auto','magic','physical','frontline','balanced'].includes(d.teamFitNeed) ? d.teamFitNeed : 'auto';
    state.matchHeroLock = liveMatch ? match : null;
    if (liveMatch) {
      state.inGameFocus=true;state.draftSetupCollapsed=true;state.draftRunesCollapsed=true;
      state.draftCountersCollapsed=true;state.draftThreatsCollapsed=true;
    }
    state.inventory = d.inventory || null;
    state.allyPartner = champ(d.ally);
    state.allyPartnerSpell = (state.allyPartner && d.allySpell) || null;
    state.enemies = state.enemies.map((_, i) => champ(d.enemies[i]));
    state.fedEnemies = new Set(names(d.fed));
    state.excludedCounters = new Set(names(d.excluded));
    state.manualThreats = new Set((Array.isArray(d.threats) ? d.threats : []).filter(id => THREAT_DEFS.some(t => t.id === id)));
    if (d.computed) {
      // Only drawn, not sent to the bar: it may hold a build the player pinned since.
      state.lastAnalysis = computeLocalAnalysis();
      renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
    }
    lastSavedOverlayDraft = JSON.stringify(overlayDraftPicks()); // bringing it back is not a change
    renderDraftBoard();
  } catch (_) {}
}
