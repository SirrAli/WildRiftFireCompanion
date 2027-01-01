function computeLocalAnalysis() {
  const threats = getCombinedThreats();
  const enemySlots = state.enemies.slice(0, 5);
  const enemies = enemySlots.filter(Boolean);
  const myRoleIdx = ENEMY_SLOT_LANES.indexOf(state.myRole);
  const directLaneOpp = myRoleIdx >= 0 ? (enemySlots[myRoleIdx] || null) : null;
  const botPartnerOpp = state.myRole === 'Dragon'
    ? (enemySlots[ENEMY_SLOT_LANES.indexOf('Support')] || null)
    : (state.myRole === 'Support' ? (enemySlots[ENEMY_SLOT_LANES.indexOf('Dragon')] || null) : null);
  const locked = state.myChamp || lockedMatchHero(state.matchHeroLock, state.myRole, enemies);
  const allyPartner = confirmedAllyPartner(state.myRole, state.allyPartner, enemies, locked);
  const allyPartnerSpell = allyPartner ? getEffectiveAllyPartnerSpell(allyPartner, state.myRole, state.allyPartnerSpell) : null;
  const teammates = confirmedTeamAllies(state.myRole, state.teamAllies, allyPartner, enemies, locked);
  const top4 = computeTop3Counters(state.myRole, enemies, threats, allyPartner, enemySlots, teammates, state.fedEnemies, state.teamFitNeed);
  const lockUnavailable = locked && (enemies.some(e => e.name === locked.name)
    || teammates.some(a=>a.hero.name===locked.name) || allyPartner?.name === locked.name || state.excludedCounters.has(locked.name));
  const champObj = lockUnavailable ? null : (locked || top4[0]?.champ || null);
  if (!champObj) {
    return {
      champ: null, enemyNames: enemies.map(e => e.name), threats: Array.from(threats),
      top3: [], top4: [], altCounters: [], bestPartners: [], items: [], allyPartner, enemySlots,
      unavailableReason: lockUnavailable
        ? 'Locked champion is taken, banned, or selected as an ally. Unlock to choose an available counter.'
        : state.poolOnly
          ? 'No available champions in your pool for this lane. Change your pool or filters.'
          : 'No available champions for this lane. Review taken/banned picks.'
    };
  }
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
    fedEnemies: state.fedEnemies,
    playstyle: normalizeAdcPlaystyle(state.adcPlaystyle),
    strategyLock: state.strategyLock && Date.now() - state.strategyLock.t >= 0 && Date.now() - state.strategyLock.t < 40 * 60 * 1000 ? state.strategyLock : null
  };
  const buildRes = applyThreatsToBuild(champObj, threats, roleKey, draftCtx);
  const activeTag = threats.size
    ? Array.from(threats).slice(0, 2).map(t => t.toUpperCase()).join(' + ')
    : (allyPartner ? `${state.myRole} + ${allyPartner.name}` : `${state.myRole} ${DB.patch}`);

  return {
    champ: champObj,
    draftLane: state.myRole,
    allyPartner,
    allyPartnerSpell,
    teammates,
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
    threats: Array.from(threats)
  };
}
