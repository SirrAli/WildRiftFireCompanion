function getChampMatchups(champObj, activeLane = '') {
  if (!champObj || !DB) return { strong: [], weak: [] };
  const lane = activeLane || (champObj.lanes && champObj.lanes[0]) || '';
  const weak = getCounteredBy(champObj, lane)
    .map(nm => CHAMPS_BY_NAME[nm])
    .filter(Boolean);
  const weakSet = new Set(weak.map(x => x.name));
  const tierRank = { 'S+': 0, 'S': 1, 'A': 2, 'B': 3, 'C': 4 };

  const strong = DB.champions
    .filter(other =>
      other.name !== champObj.name
      && !weakSet.has(other.name)
      && getCounteredBy(other, lane).includes(champObj.name)
    )
    .sort((a, b) => {
      const aSame = lane && a.lanes.includes(lane) ? 0 : 1;
      const bSame = lane && b.lanes.includes(lane) ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      const tDiff = (tierRank[a.tier] ?? 9) - (tierRank[b.tier] ?? 9);
      if (tDiff !== 0) return tDiff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 10);

  return { strong, weak };
}
