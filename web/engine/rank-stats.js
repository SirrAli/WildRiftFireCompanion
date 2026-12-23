const STATS_TIERS = [
  { id: '0', label: 'All Ranks',  short: 'All' },
  { id: '1', label: 'Diamond+',   short: 'Diamond+' },
  { id: '2', label: 'Master+',    short: 'Master+' },
  { id: '3', label: 'Challenger', short: 'Challenger' },
  { id: '4', label: 'Peak',       short: 'Peak' }
];

function normalizeRankStatsByHeroId(byHeroId) {
  if (!byHeroId || typeof byHeroId !== 'object') return byHeroId;
  Object.values(byHeroId).forEach(tMap => {
    if (!tMap || typeof tMap !== 'object') return;
    Object.values(tMap).forEach(lMap => {
      if (lMap && typeof lMap === 'object' && lMap.Duo && !lMap.Dragon) {
        lMap.Dragon = lMap.Duo;
        delete lMap.Duo;
      }
    });
  });
  return byHeroId;
}

function resolveChampRankStats(champObj, lane, tierId = state.activeStatsTier || '1') {
  if (!champObj) return null;
  const liveMap = (state.liveRankStats && state.liveRankStats.byHeroId && champObj.heroId)
    ? state.liveRankStats.byHeroId[String(champObj.heroId)]
    : null;
  const sourceMap = liveMap || champObj.rankStats || {};
  const dateLabel = (liveMap && state.liveRankStats?.date) ? state.liveRankStats.date : (DB?.statsDate || '');
  const isLive = Boolean(liveMap);

  const tryOrder = [tierId, '1', '2', '0', '3', '4'].filter((v, i, a) => a.indexOf(v) === i);
  // 1. Exact lane in preferred tier (or nearest tier fallback)
  for (const tk of tryOrder) {
    const tObj = sourceMap[tk];
    if (tObj && tObj[lane]) {
      const [win, play, ban] = tObj[lane];
      return {
        win, play, ban,
        lane,
        tierId: tk,
        tierLabel: STATS_TIERS.find(t => t.id === tk)?.short || 'Diamond+',
        isFallbackTier: tk !== tierId,
        isFallbackLane: false,
        date: dateLabel,
        isLive
      };
    }
  }
  // 2. Champion's best-populated lane in preferred tier (or nearest tier)
  for (const tk of tryOrder) {
    const tObj = sourceMap[tk];
    if (tObj && Object.keys(tObj).length) {
      const entries = Object.entries(tObj).sort((a, b) => (b[1][1] || 0) - (a[1][1] || 0));
      const [fbLane, [win, play, ban]] = entries[0];
      return {
        win, play, ban,
        lane: fbLane,
        tierId: tk,
        tierLabel: STATS_TIERS.find(t => t.id === tk)?.short || 'Diamond+',
        isFallbackTier: tk !== tierId,
        isFallbackLane: fbLane !== lane,
        date: dateLabel,
        isLive
      };
    }
  }
  return { win: null, play: null, ban: null, lane, tierId, tierLabel: STATS_TIERS.find(t => t.id === tierId)?.short || 'Diamond+', isFallbackTier: false, isFallbackLane: false, date: dateLabel, isLive };
}
