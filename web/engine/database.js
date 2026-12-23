// Makes a downloaded database the one every engine function reads.
function useDatabase(db) {
  DB = db;
  ITEMS_BY_NAME = {};
  DB.items.forEach(it => { ITEMS_BY_NAME[it.name] = it; });
  CHAMPS_BY_NAME = {};
  DB.champions.forEach(c => { CHAMPS_BY_NAME[c.name] = c; });
  syncFlexLanesFromRankStats();
}

const WRF_VERIFIED_FLEX_LANES = {"sylas": ["Baron"], "kalista": ["Baron"], "sett": ["Support"], "smolder": ["Baron"], "akali": ["Baron"], "skarner": ["Baron"], "lissandra": ["Support"], "reksai": ["Baron"], "tristana": ["Mid"]};

// A champion is offered in every lane where at least 1% of ranked games have them.
function syncFlexLanesFromRankStats(liveByHeroId = null) {
  if (!DB || !Array.isArray(DB.champions)) return;
  const validLanes = new Set(['Baron', 'Jungle', 'Mid', 'Dragon', 'Support']);
  DB.champions.forEach(c => {
    if (!Array.isArray(c.lanes) || !c.lanes.length) c.lanes = ['Mid'];
    if (!c.tierByLane || typeof c.tierByLane !== 'object') c.tierByLane = {};
    const baseTier = c.tierByLane[c.lanes[0]] || c.tier || 'A';
    const sl = String(c.slug || '').toLowerCase();
    (WRF_VERIFIED_FLEX_LANES[sl] || []).forEach(ln => {
      if (validLanes.has(ln) && !c.lanes.includes(ln)) c.lanes.push(ln);
    });
    const rsSource = (liveByHeroId && c.heroId && liveByHeroId[String(c.heroId)])
      ? liveByHeroId[String(c.heroId)]
      : (c.rankStats || {});
    Object.values(rsSource).forEach(laneMap => {
      if (!laneMap || typeof laneMap !== 'object') return;
      Object.entries(laneMap).forEach(([ln, arr]) => {
        const pr = Array.isArray(arr) ? Number(arr[1] || 0) : Number(arr?.play || 0);
        if (validLanes.has(ln) && pr >= 1.0 && !c.lanes.includes(ln)) {
          c.lanes.push(ln);
        }
      });
    });
    c.lanes.forEach(ln => {
      if (!c.tierByLane[ln]) c.tierByLane[ln] = baseTier;
    });
  });
}
