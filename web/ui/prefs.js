const LOADOUT_MODES_KEY = 'wrf_loadout_modes_v2';

function readLoadoutModes() {
  const stored = localStorage.getItem(LOADOUT_MODES_KEY);
  const legacy = stored === null;
  const map = JSON.parse(stored ?? localStorage.getItem('wrf_loadout_modes_v1') ?? '{}');
  const modes = {};
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    for (const [key, value] of Object.entries(map)) {
      const mk = migrateWrfLaneKeyName(key);
      if (!mk.includes('|') || (Object.hasOwn(modes,mk) && mk !== key)) continue;
      let mode = normalizeLoadoutModeVal(value);
      // v1 stored "base" for both non-custom choices. Preserve its effective state.
      if (legacy && value === 'base' && mk.endsWith('|Dragon') && normalizeAdcPlaystyle(state.adcPlaystyle).enabled) mode = 'personalized';
      modes[mk] = mode;
    }
  }
  if (legacy) localStorage.setItem(LOADOUT_MODES_KEY, JSON.stringify(modes));
  return modes;
}

function normalizeWrfLaneKey(ln) {
  const s = String(ln || '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (low === 'duo' || low === 'adc' || low === 'bot' || low === 'dragon') return 'Dragon';
  if (low === 'baron' || low === 'top') return 'Baron';
  if (low === 'jungle' || low === 'jgl') return 'Jungle';
  if (low === 'mid') return 'Mid';
  if (low === 'support' || low === 'sup') return 'Support';
  return s;
}

function migrateWrfLaneKeyName(rawKey) {
  const s = String(rawKey || '');
  if (s.endsWith('|Duo')) return s.slice(0, -4) + '|Dragon';
  if (s.endsWith('::Duo')) return s.slice(0, -5) + '::Dragon';
  return s;
}

// === FAVORITES (★ My Pool) & RECENT DRAFTS PERSISTENCE ===
function loadUserPrefs() {
  loadAdcPlaystyle();
  try {
    const favRaw = JSON.parse(localStorage.getItem('wrf_fav_champs_v1') || '[]');
    if (Array.isArray(favRaw)) state.favorites = new Set(favRaw);
  } catch (_) {}
  try {
    const rawLast = localStorage.getItem('wrf_last_lane');
    const lastLane = normalizeWrfLaneKey(rawLast);
    if (lastLane && ALL_ROLES.includes(lastLane)) {
      state.myRole = lastLane;
      if (rawLast === 'Duo') localStorage.setItem('wrf_last_lane', 'Dragon');
    }
  } catch (_) {}
  try {
    const savedSort = localStorage.getItem('wrf_picker_sort_v1');
    if (savedSort === 'smart' || savedSort === 'az') state.pickerSortMode = savedSort;
  } catch (_) {}
  try {
    const rawPh = localStorage.getItem('wrf_pick_history_v1') || '';
    if (rawPh) {
      const ph = JSON.parse(rawPh);
      if (ph && typeof ph === 'object') {
        state.pickHistory = {
          my: (ph.my && typeof ph.my === 'object') ? ph.my : {},
          ally: (ph.ally && typeof ph.ally === 'object') ? ph.ally : {},
          enemy: (ph.enemy && typeof ph.enemy === 'object') ? ph.enemy : {},
          enemyLane: (ph.enemyLane && typeof ph.enemyLane === 'object') ? ph.enemyLane : {}
        };
      }
    }
  } catch (_) {}
  try {
    const rawFavStr = localStorage.getItem('wrf_fav_champs_v1') || '[]';
    _lastSyncedFavsStr = rawFavStr;
    const rawCbStr = localStorage.getItem('wrf_custom_builds_v1') || '{}';
    _lastSyncedCustomBuildsStr = rawCbStr;
    const cbRaw = JSON.parse(rawCbStr);
    if (cbRaw && typeof cbRaw === 'object' && !Array.isArray(cbRaw)) {
      state.customBuilds = normalizeAllCustomBuilds(cbRaw);
      const migratedCbStr = JSON.stringify(state.customBuilds);
      if (migratedCbStr !== rawCbStr && Object.keys(cbRaw).some(k => k.endsWith('|Duo') || k.endsWith('::Duo'))) {
        localStorage.setItem('wrf_custom_builds_v1', migratedCbStr);
        _lastSyncedCustomBuildsStr = migratedCbStr;
      }
    }
  } catch (_) { state.customBuilds = {}; }
  try { state.loadoutModes = readLoadoutModes(); } catch (_) { state.loadoutModes = {}; }
  try {
    const as = localStorage.getItem('wrf_auto_sync_v1');
    state.autoSync = as === null ? true : as !== 'false';
  } catch (_) { state.autoSync = true; }
  try {
    const sh = JSON.parse(localStorage.getItem('wrf_stats_history_v1') || '[]');
    state.statsHistoryLocal = Array.isArray(sh) ? sh : [];
  } catch (_) { state.statsHistoryLocal = []; }
  try {
    const savedTier = localStorage.getItem('wrf_stats_tier_v1');
    if (savedTier && ['0', '1', '2', '3', '4'].includes(savedTier)) state.activeStatsTier = savedTier;
  } catch (_) {}
  try {
    const lrRaw = localStorage.getItem('wrf_live_ranks_v1') || '';
    if (lrRaw) {
      const parsedLr = JSON.parse(lrRaw);
      if (parsedLr && parsedLr.byHeroId) {
        normalizeRankStatsByHeroId(parsedLr.byHeroId);
        state.liveRankStats = parsedLr;
        _lastSyncedLiveRanksStr = lrRaw;
      }
    }
  } catch (_) {}
}

const BOOT_UPGRADE_PAIRS = [
  { t2: "Berserker's Greaves",      t3: 'Gunmetal Greaves',     tag: 'AS + LS' },
  { t2: 'Gluttonous Greaves',       t3: 'Immortal Treads',      tag: 'AD/AP + Omni' },
  { t2: "Mercury's Treads",         t3: 'Chainlaced Crushers',  tag: 'MR + 30% Tenacity' },
  { t2: 'Plated Steelcaps',         t3: 'Armored Advance',      tag: 'Armor -10% AA' },
  { t2: 'Boots of Dynamism',        t3: 'Armorcrusher Boots',   tag: 'AD + Armor Pen' },
  { t2: 'Ionian Boots of Lucidity', t3: 'Crimson Lucidity',     tag: 'AH + Summ CD' },
  { t2: 'Boots of Mana',            t3: "Spellslinger's Shoes", tag: 'AP + Magic Pen' }
];
const VALID_SKILL_ORDERS = ['Q > W > E', 'Q > E > W', 'W > Q > E', 'W > E > Q', 'E > Q > W', 'E > W > Q'];

let _lastSyncedCustomBuildsStr = '';
let _lastSyncedFavsStr = '';
let _lastSyncedLiveRanksStr = '';
let _lastAppliedLiveOverlaySig = '';

function getWrfLiveOverlaySig(ov) {
  if (!ov || typeof ov !== 'object') return '';
  const bCnt = ov.champBuildsBySlug ? Object.keys(ov.champBuildsBySlug).length : 0;
  const tCnt = ov.champTiersBySlug ? Object.keys(ov.champTiersBySlug).length : 0;
  const dC = Array.isArray(ov.discoveredChamps) ? ov.discoveredChamps.length : 0;
  const dI = Array.isArray(ov.discoveredItems) ? ov.discoveredItems.length : 0;
  const dR = Array.isArray(ov.discoveredRunes) ? ov.discoveredRunes.length : 0;
  return `${ov.syncedAt || ''}|${ov.patch || ''}|${bCnt}|${tCnt}|${dC}|${dI}|${dR}`;
}

// A separate versioned preference key: no change to saved custom slots.
function loadAdcPlaystyle() {
  try {
    state.adcPlaystyle = normalizeAdcPlaystyle(JSON.parse(localStorage.getItem(PLAYSTYLE_KEY) || 'null'));
  } catch (_) { state.adcPlaystyle = normalizeAdcPlaystyle(null); }
}
function saveAdcPlaystyle(profile) {
  state.adcPlaystyle = normalizeAdcPlaystyle(profile);
  try { localStorage.setItem(PLAYSTYLE_KEY, JSON.stringify(state.adcPlaystyle)); } catch (_) {}
}
