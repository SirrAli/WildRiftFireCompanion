function computeLocalAnalysis() {
  const threats = getCombinedThreats();
  const enemySlots = state.enemies.slice(0, 5);
  const enemies = enemySlots.filter(Boolean);
  const myRoleIdx = ENEMY_SLOT_LANES.indexOf(state.myRole);
  const directLaneOpp = myRoleIdx >= 0 ? (enemySlots[myRoleIdx] || null) : null;
  const botPartnerOpp = state.myRole === 'Dragon'
    ? (enemySlots[ENEMY_SLOT_LANES.indexOf('Support')] || null)
    : (state.myRole === 'Support' ? (enemySlots[ENEMY_SLOT_LANES.indexOf('Dragon')] || null) : null);
  const allyPartner = (state.myRole === 'Dragon' || state.myRole === 'Support') ? state.allyPartner : null;
  const allyPartnerSpell = allyPartner ? getEffectiveAllyPartnerSpell(allyPartner, state.myRole, state.allyPartnerSpell) : null;
  const top4 = computeTop3Counters(state.myRole, enemies, threats, allyPartner, enemySlots);
  const champObj = state.myChamp || (top4[0] ? top4[0].champ : DB.champions[0]);
  const activeCounterMeta = top4.find(p => p.champ.name === champObj.name) || null;
  const altCounters = top4.filter(p => p.champ.name !== champObj.name).slice(0, 3);
  const bestPartners = (state.myRole === 'Dragon' || state.myRole === 'Support')
    ? computeBestBotPartners(state.myRole, champObj, enemySlots, threats)
    : [];
  const roleKey = (champObj.altBuilds && champObj.altBuilds[state.myRole]) ? state.myRole : 'primary';
  const draftCtx = {
    myRole: state.myRole,
    enemies,
    enemySlots,
    directLaneOpp,
    botPartnerOpp,
    allyPartner,
    allyPartnerSpell,
    manualThreats: state.manualThreats,
    fedEnemies: state.fedEnemies
  };
  const buildRes = applyThreatsToBuild(champObj, threats, roleKey, draftCtx);
  const activeBuildObj = getEffectiveBuild(champObj, roleKey, state.myRole);
  const activeTag = threats.size
    ? Array.from(threats).slice(0, 2).map(t => t.toUpperCase()).join(' + ')
    : (allyPartner ? `${state.myRole} + ${allyPartner.name}` : `${state.myRole} ${DB.patch}`);

  return {
    champ: champObj,
    allyPartner,
    allyPartnerSpell,
    directLaneOpp,
    botPartnerOpp,
    enemySlots,
    top3: top4.slice(0, 3),
    top4,
    activeCounterMeta,
    altCounters,
    bestPartners,
    ...buildRes,
    activeTag,
    enemyNames: enemies.map(e => e.name),
    threats: Array.from(threats),
    activeBuildObj
  };
}
