const ALL_ROLES = ['Baron', 'Jungle', 'Mid', 'Dragon', 'Support'];
const ENEMY_SLOT_LANES = ['Baron', 'Jungle', 'Mid', 'Dragon', 'Support'];
const TIER_ORDER = { 'S+': 4, 'S': 3, 'A': 2, 'B': 1, 'C': 0 };

const SWAP_MODES = [
  { id: 'base',    label: 'Base' },
  { id: 'healing', label: 'vs Healing' },
  { id: 'shields', label: '🛡 vs Shields' },
  { id: 'crit',    label: '🎯 vs Heavy Crit' },
  { id: 'burst',   label: 'vs Burst / Dive' },
  { id: 'cc',      label: 'vs Hard CC' },
  { id: 'tanks',   label: 'vs Heavy Tanks' },
  { id: 'sustain', label: '♥ Sustain / Poke' }
];

const THREAT_DEFS = [
  { id: 'healing', label: 'Heavy Healing' },
  { id: 'shields', label: '🛡 Heavy Shields' },
  { id: 'crit',    label: '🎯 Heavy Crit' },
  { id: 'tanks',   label: 'Heavy Tanks' },
  { id: 'burst',   label: 'Dive / Burst' },
  { id: 'cc',      label: 'Hard CC' },
  { id: 'ap',      label: 'Heavy AP' },
  { id: 'poke',    label: '♥ Heavy Poke' }
];

const ITEM_CATEGORIES = ['All', 'Marksman', 'Physical', 'Magic', 'Defense', 'Support', 'Boots', 'Active'];

let DB = null;
let ITEMS_BY_NAME = {};
let CHAMPS_BY_NAME = {};

const state = {
  activeTab: IS_OVERLAY_MODE ? 'analyzer' : 'guides',
  laneFilter: 'All',
  verifiedOnly: false,
  sortMode: 'tier',
  itemCatFilter: 'All',
  activeModalChamp: null,
  activeModalRole: 'primary',
  activeModalSwap: 'base',
  activeModalAbility: 'Q',
  inGameFocus: false,
  whyOpen: false,
  draftSetupCollapsed: false,
  draftThreatsCollapsed: true,
  draftRunesCollapsed: false,
  draftCountersCollapsed: false,
  activeStatsTier: '1',
  liveRankStats: null,
  myRole: 'Dragon',
  myChamp: null,
  allyPartner: null,
  allyPartnerSpell: null,
  teamAllies: {},
  teamFitNeed: 'auto',
  matchHeroLock: null,
  inventory: null,
  enemies: [null, null, null, null, null],
  fedEnemies: new Set(),
  manualThreats: new Set(),
  excludedCounters: new Set(),
  swapEnemyMode: false,
  swapEnemySourceIdx: null,
  favorites: new Set(),
  poolOnly: false,
  draftSkillsExpanded: false,
  pickerTarget: null,
  pickerRoleFilter: 'All',
  pickerSortMode: 'smart',
  pickerSearchOpen: false,
  pickerSwapMode: false,
  pickerSwapSourceIdx: null,
  pickerTopResultName: null,
  pickHistory: { my: {}, ally: {}, enemy: {}, enemyLane: {} },
  customBuilds: {},
  loadoutModes: {},
  adcPlaystyle: null,
  autoSync: true,
  tierListRole: 'All',
  itemsViewMode: 'tier',
  itemWrfCat: 'All',
  runeTierFilter: 'All',
  statsBracket: '1',
  statsRole: 'All',
  statsSortCol: 'win',
  statsSortDir: 'desc',
  statsChartMetric: 'win',
  statsCompareChamps: ['Caitlyn::Dragon', 'Darius::Baron'],
  statsHistoryLocal: [],
  editor: null,
  lastAnalysis: null,
  hudData: null,
  drawerUrl: ''
};
