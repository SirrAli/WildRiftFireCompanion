// === DYNAMIC PATCH-AWARE TOP 3 BANS ===
function computeSmartBans(role, myChamp, enemies) {
  const pickedNames = new Set((enemies || []).filter(Boolean).map(e => e.name));
  if (myChamp) pickedNames.add(myChamp.name);
  const buffedSet = new Set(
    (DB.patchChanges || []).filter(p => String(p.type || '').toUpperCase() === 'BUFF').map(p => p.target)
  );
  const counterSet = new Set(getCounteredBy(myChamp, role));
  const scored = [];
  DB.champions.forEach(c => {
    if (pickedNames.has(c.name)) return;
    const isDirectCounter = counterSet.has(c.name);
    const inLane = c.lanes.includes(role);
    if (!isDirectCounter && !inLane) return;
    const tier = c.tierByLane[role] || c.tier;
    let sc = (TIER_ORDER[tier] || 1) * 14;
    let tag = `${tier} Meta`;
    if (isDirectCounter) {
      sc += 55;
      tag = `Counters ${myChamp.name}`;
    }
    if (buffedSet.has(c.name)) {
      sc += 16;
      tag = isDirectCounter ? `Counter • Buffed` : `Buffed ${DB.patch}`;
    }
    if (inLane) sc += 8;
    scored.push({ champ: c, score: sc, tier, tag });
  });
  scored.sort((a, b) => b.score - a.score || a.champ.name.localeCompare(b.champ.name));
  return scored.slice(0, 3);
}

// === ENEMY DAMAGE SPLIT (AD% vs AP%) ===
function computeEnemyDamageSplit(enemies) {
  const list = (enemies || []).filter(Boolean);
  if (!list.length) return null;
  let adW = 0, apW = 0;
  list.forEach(e => {
    const isAp = (e.tags || []).includes('ap') || e.archetype === 'AP Mage' || e.archetype === 'AP Assassin' || e.archetype === 'AP Bruiser';
    const isAd = AD_THREAT_ARCHETYPES.has(e.archetype);
    if (isAp && isAd) { adW += 0.5; apW += 0.5; }
    else if (isAp) { apW += 1; }
    else if (isAd) { adW += 1; }
    else { apW += 0.5; adW += 0.5; }
  });
  const total = Math.max(0.01, adW + apW);
  const adPct = Math.round((adW / total) * 100);
  const apPct = 100 - adPct;
  const label = adPct >= 70 ? 'Heavy AD' : (apPct >= 65 ? 'Heavy AP' : 'Mixed Dmg');
  return { adPct, apPct, label, count: list.length };
}

// === INSTANT OFFLINE TACTICAL GAMEPLAN (0ms) ===
function buildOfflineGameplan(champObj, buildRes, enemies, fedSet, threats, dmgSplit, laneCtx = null) {
  const bullets = [];
  // 0. Direct Lane Matchup Callout (when exact lane opponent is placed in their slot)
  if (laneCtx && (laneCtx.directLaneOpp || laneCtx.botPartnerOpp)) {
    const opp = laneCtx.directLaneOpp;
    const botOpp = laneCtx.botPartnerOpp;
    const oppLabel = opp && botOpp
      ? `${opp.name} + ${botOpp.name}`
      : (opp ? opp.name : botOpp.name);
    const iCounterOpp = opp && getCounteredBy(opp, laneCtx.myRole).includes(champObj.name);
    const oppCountersMe = opp && getCounteredBy(champObj, laneCtx.myRole).includes(opp.name);
    if (iCounterOpp) {
      bullets.push(`🎯 ${laneCtx.myRole} Matchup (vs ${oppLabel}): You hold direct lane advantage vs ${opp.name} — pressure early waves & punish cooldowns.`);
    } else if (oppCountersMe) {
      bullets.push(`🎯 ${laneCtx.myRole} Matchup (vs ${oppLabel}): Tough direct lane vs ${opp.name} — play disciplined around their spikes & scale for teamfights.`);
    } else if (opp) {
      const oppTags = opp.tags || [];
      const tip = oppTags.includes('poke')
        ? 'dodge poke angles & look for all-in windows when spells are down'
        : (oppTags.includes('cc') || HEAVY_LOCKDOWN_CC.has(opp.name)
            ? 'respect their engage range & track key CC cooldowns'
            : (oppTags.includes('burst') ? 'avoid face-checking & hold defensive cooldowns for their combo' : 'play wave tempo & trade around key cooldowns'));
      bullets.push(`🎯 ${laneCtx.myRole} Matchup (vs ${oppLabel}): Skill matchup — ${tip}.`);
    }
  }
  // 1. Early Rush / Spike
  const rushFound = (buildRes.items || []).map(x => ({ item: x.item, hint: getRushHint(x.item), sw: x.swapped })).find(x => x.hint && x.sw)
    || (buildRes.items || []).map(x => ({ item: x.item, hint: getRushHint(x.item), sw: x.swapped })).find(x => x.hint);
  if (rushFound) {
    bullets.push(`⚡ Early Rush: ${rushFound.hint} before finishing ${rushFound.item}; aim for ${buildRes.bootT2} → ${buildRes.bootT3} at 10:00.`);
  } else {
    const firstItem = buildRes.items[0]?.item || 'Core #1';
    bullets.push(`⚡ Early Spike: Rush ${firstItem} + ${buildRes.bootT2} for lane tempo, then upgrade to ${buildRes.bootT3} at 10:00.`);
  }

  // 2. Key Spell / Active Hold Target
  const fedList = enemies.filter(e => fedSet && fedSet.has(e.name));
  // Cleanse removes neither a knock-up nor a suppression. The longest lockdown first.
  const ccTargets = enemies.filter(e => lockdownWeight(e) === 1 && !SUPPRESSION_CHAMPS.has(e.name))
    .sort((a, z) => HEAVY_LOCKDOWN_CC.has(z.name) - HEAVY_LOCKDOWN_CC.has(a.name));
  const burstTargets = enemies.filter(e => (e.tags || []).includes('burst'));
  const spellNames = (buildRes.spellsObj || []).map(s => s.name);
  if (fedList.length) {
    const fedStr = fedList.map(e => e.name).join(', ');
    bullets.push(`🔥 Fed Priority (${fedStr}): Focus defensive cooldowns & positioning around ${fedStr} — counter itemization is locked specifically for them.`);
  } else if (spellNames.includes('Cleanse') && ccTargets.length) {
    bullets.push(`🛡 Spell Hold: Save Cleanse strictly for ${ccTargets.slice(0, 2).map(e => e.name).join(' / ')} lockdown engage so you never get chain-CC'd.`);
  } else if (spellNames.includes('Exhaust') && (burstTargets.length || enemies.length)) {
    const t = (burstTargets[0] || enemies[0]).name;
    bullets.push(`🛡 Spell Hold: Hold Exhaust for ${t}'s all-in combo to slash 40% burst damage.`);
  } else if (spellNames.includes('Barrier') && burstTargets.length) {
    bullets.push(`🛡 Spell Hold: Pop Barrier right as ${burstTargets.slice(0, 2).map(e => e.name).join(' / ')} commits dive burst.`);
  } else {
    const splitNote = dmgSplit ? `${dmgSplit.adPct}% AD / ${dmgSplit.apPct}% AP (${dmgSplit.label})` : 'balanced damage';
    bullets.push(`🛡 Threat Watch: Enemy comp is ${splitNote} — play around cooldown windows before stepping up.`);
  }

  // 3. Teamfight Win Condition
  const group = getClassGroup((buildRes && buildRes.effectiveArchetype) || champObj.archetype);
  if (group === 'ADC') {
    bullets.push(threats.has('tanks')
      ? `🏆 Teamfight Plan: Hit front-to-back with your Armor Pen / On-Hit core — let tanks eat engage before stepping forward.`
      : `🏆 Teamfight Plan: Space at max AA range, punish dive cooldowns, and protect your 10:00 Tier 3 boot spike.`);
  } else if (group === 'TANK') {
    bullets.push(threats.has('crit')
      ? `🏆 Teamfight Plan: Frontline and soak Crit carries with Randuin's (-30% Crit), peeling divers off your backline.`
      : `🏆 Teamfight Plan: Control choke points, layer CC on priority carries, and force fights when your ultimate is up.`);
  } else if (group === 'ENCHANTER') {
    bullets.push(`🏆 Teamfight Plan: Stay behind your carry, track enemy engage range, and layer shields/heals on priority targets.`);
  } else if (group === 'AP') {
    bullets.push(`🏆 Teamfight Plan: Poke from fog of war, hold defensive active/shield for divers, and burst carries after CC lands.`);
  } else {
    bullets.push(`🏆 Teamfight Plan: Flank after enemy primary CC is spent, collapse on backline carries, and snowball objective fights.`);
  }
  return bullets;
}
