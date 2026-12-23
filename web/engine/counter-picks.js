// Every score below is in win rate points: +1 means one more win in a hundred games.
const WEAK_WIN_RATE = 49;
// Being on the site's counter list, where the matchup itself is not measured. In lanes that are
// measured, listed counters beat what their win rate predicts by 1.2 points.
const LISTED_COUNTER_POINTS = 1.2;
// Counters across lanes cannot be measured with the data there is, so they only break close calls.
const BOT_PARTNER_COUNTER_POINTS = 0.6;
const TEAM_COUNTER_POINTS = 0.4;
// What the hand-picked champions gain against one such enemy in their own lane. Healing, poke and
// squishy came out too small to tell from zero; crit had too few matchups to trust.
const THREAT_POINTS = { tanks: 1.5, burst: 1, cc: 0.7, shields: 0.5, crit: 0.5, healing: 0.3, poke: 0.3, squishy: 0.25 };
const THREAT_POINTS_CAP = 2;
// Bot lane pairs could not be checked against results. An iconic pair is worth 1.4 points.
const SYNERGY_POINT_VALUE = 0.05;

function computeTop3Counters(role, enemies, threats, allyPartner = null, enemySlots = null) {
  const enemyNames = new Set(enemies.map(e => e.name));
  const slottedEnemies = Array.isArray(enemySlots)
    ? enemySlots.map((e, i) => (e ? { champ: e, slotLane: ENEMY_SLOT_LANES[i] || '' } : null)).filter(Boolean)
    : enemies.map(e => ({ champ: e, slotLane: '' }));
  const isUnavailable = (c) =>
    state.excludedCounters.has(c.name)
    || enemyNames.has(c.name)
    || Boolean(allyPartner && c.name === allyPartner.name);

  let candidates = DB.champions.filter(c => c.lanes.includes(role) && !isUnavailable(c));
  if (candidates.length === 0) {
    candidates = DB.champions.filter(c => c.lanes.includes(role) && !enemyNames.has(c.name));
  }
  if (candidates.length === 0) {
    candidates = DB.champions.filter(c => c.lanes.includes(role));
  }
  if (state.poolOnly && state.favorites.size) {
    const poolCands = candidates.filter(c => state.favorites.has(c.name));
    if (poolCands.length > 0) candidates = poolCands;
  }

  const laneOpponent = (slottedEnemies.find(x => x.slotLane === role)
    || slottedEnemies.find(x => !x.slotLane && (x.champ.lanes || []).includes(role)))?.champ || null;
  const frontlineCount = enemies.filter(e =>
    FRONTLINE_ARCHETYPES.has(e.archetype) || (e.tags || []).includes('tanks')
  ).length;
  const isSquishyComp = enemies.length >= 3 && frontlineCount <= 1 && !threats.has('tanks');
  const enemyCcCount = enemies.filter(e => (e.tags || []).includes('cc')).length;
  const enemyHeavyCcCount = enemies.filter(e => HEAVY_LOCKDOWN_CC.has(e.name)).length;
  const isTrueHeavyCc = (enemyHeavyCcCount >= 2) || (enemyCcCount >= 3);

  const scored = candidates.map(c => {
    const tier = c.tierByLane[role] || c.tier;
    const laneWin = getLaneWinRate(c, role);
    let score = laneWin.win;
    let matchup = null;
    let countersLaneOpp = false;
    const reasons = [];

    if (laneOpponent) {
      matchup = getLaneMatchup(c, laneOpponent, role);
      score = matchup.win;
      if (matchup.seenWin !== null) {
        countersLaneOpp = matchup.win > 50 && matchup.edge > 0;
      } else if (getCounteredBy(laneOpponent, role).includes(c.name)) {
        countersLaneOpp = true;
        score += LISTED_COUNTER_POINTS;
        reasons.push(`Direct ${role} counter vs ${laneOpponent.name}`);
      } else if (getCounteredBy(c, role).includes(laneOpponent.name)) {
        score -= LISTED_COUNTER_POINTS;
      }
    }

    slottedEnemies.forEach(({ champ: e, slotLane }) => {
      if (e === laneOpponent) return;
      const isBotPartnerOpp = (role === 'Dragon' && slotLane === 'Support') || (role === 'Support' && slotLane === 'Dragon');
      const points = isBotPartnerOpp ? BOT_PARTNER_COUNTER_POINTS : TEAM_COUNTER_POINTS;
      if (getCounteredBy(e, slotLane).includes(c.name)) {
        if (isBotPartnerOpp) countersLaneOpp = true;
        score += points;
        reasons.push(`${isBotPartnerOpp ? 'Bot Lane' : 'Team'} counter vs ${e.name}${slotLane ? ` (${slotLane})` : ''}`);
      }
      if (getCounteredBy(c, role).includes(e.name)) score -= points;
    });

    let threatBonus = 0;
    if (threats.has('tanks')) {
      if (['Vayne', 'Kai\'Sa', 'Kog\'Maw', 'Varus', 'Xayah', 'Smolder', 'Gwen', 'Fiora', 'Ambessa', 'Brand', 'Aurelion Sol', 'Lillia', 'Mordekaiser', 'Darius', 'Braum', 'Vel\'Koz', 'Swain'].includes(c.name)) {
        threatBonus += THREAT_POINTS.tanks;
        reasons.push('Melts stacked Armor & HP tanks');
      }
    }
    if (threats.has('burst')) {
      if (['Xayah', 'Ezreal', 'Tristana', 'Kai\'Sa', 'Samira', 'Nilah', 'Sivir', 'Lulu', 'Braum', 'Janna', 'Galio', 'Lissandra', 'Vex', 'Malphite', 'Ornn', 'Vi', 'Poppy', 'Rammus', 'Milio', 'Zilean'].includes(c.name)) {
        threatBonus += THREAT_POINTS.burst;
        reasons.push('High anti-burst peel / survival vs dive');
      }
    }
    if (isTrueHeavyCc) {
      if (['Sivir', 'Xayah', 'Ezreal', 'Tristana', 'Mel', 'Morgana', 'Milio', 'Olaf', 'Garen', 'Braum', 'Dr. Mundo', 'Alistar'].includes(c.name)) {
        threatBonus += THREAT_POINTS.cc;
        reasons.push('Negates or buffers heavy enemy CC');
      }
    }
    if (threats.has('shields')) {
      if (['Blitzcrank', 'Pyke', 'Zed', 'Talon', 'Kayn', 'Ambessa', 'Brand', 'Seraphine', 'Varus', 'Corki', 'Jhin', 'Senna'].includes(c.name)) {
        threatBonus += THREAT_POINTS.shields;
        reasons.push('Strong shield-break kit / itemization');
      }
    }
    if (threats.has('healing')) {
      if (['Varus', 'Katarina', 'Ashe', 'Sivir', 'Miss Fortune', 'Samira', 'Brand', 'Seraphine', 'Singed', 'Swain', 'Zyra', 'Hwei'].includes(c.name)) {
        threatBonus += THREAT_POINTS.healing;
        reasons.push('Easy Grievous Wounds / Anti-Heal pressure');
      }
    }
    if (threats.has('crit')) {
      if (['Malphite', 'Rammus', 'Braum', 'Shen', 'Leona', 'Alistar', 'Nautilus', 'Amumu', 'Jax', 'Nilah', 'Teemo', 'Poppy', 'Ornn', 'Nasus'].includes(c.name)) {
        threatBonus += THREAT_POINTS.crit;
        reasons.push('Shuts down Crit & auto-attack carries');
      }
    }
    if (threats.has('poke')) {
      if (['Caitlyn', 'Sivir', 'Samira', 'Draven', 'Varus', 'Ashe', 'Ezreal', 'Mel', 'Norra', 'Soraka', 'Nami', 'Sona', 'Milio', 'Blitzcrank', 'Nautilus', 'Leona', 'Darius', 'Sett'].includes(c.name)) {
        threatBonus += THREAT_POINTS.poke;
        reasons.push('Out-sustains or punishes poke lanes');
      }
    }
    if (isSquishyComp) {
      if (['Jinx', 'Jhin', 'Caitlyn', 'Samira', 'Miss Fortune', 'Twitch', 'Lucian', 'Yunara', 'Draven', 'Tristana', 'Corki', 'Smolder', 'Zeri', 'Zed', 'Talon', 'Akali', 'Katarina', 'Fizz', 'Evelynn', 'Kha\'Zix', 'Rengar', 'Lux', 'Syndra', 'Zoe', 'Ahri', 'Annie'].includes(c.name)) {
        threatBonus += THREAT_POINTS.squishy;
        reasons.push('Punishes squishy low-frontline comp');
      }
    }
    score += Math.min(threatBonus, THREAT_POINTS_CAP);

    // Bot Lane Duo Synergy bonus!
    const syn = checkBotSynergy(role, c, allyPartner);
    if (syn) {
      score += syn.score * SYNERGY_POINT_VALUE;
      reasons.unshift(syn.reason);
    }

    const seenWin = matchup ? matchup.seenWin : null;
    const facts = [];
    if (seenWin !== null) facts.push(`Wins ${seenWin.toFixed(1)}% vs ${laneOpponent.name} in real games.`);
    if (laneWin.seenWin !== null) facts.push(`${laneWin.seenWin.toFixed(1)}% win rate (${laneWin.tierLabel}).`);
    if (reasons.length) facts.push(`${reasons.slice(0, 2).join(' • ')}.`);
    else if (seenWin === null) facts.push(`${tier}-Tier ${role} meta pick (${c.archetype}) in Patch ${DB.patch}.`);
    return {
      champ: c, score, tier,
      reason: facts.join(' '),
      win: laneWin.seenWin,
      matchupWin: seenWin,
      weakWithoutMatchup: laneWin.seenWin !== null && laneWin.win < WEAK_WIN_RATE && !countersLaneOpp
    };
  });

  scored.sort((a, b) => (b.score - a.score) || a.champ.name.localeCompare(b.champ.name));
  // A losing champion may only lead the list when it counters an opponent in your own lane.
  if (scored.length && scored[0].weakWithoutMatchup) {
    const leadIdx = scored.findIndex(s => !s.weakWithoutMatchup);
    if (leadIdx > 0) scored.unshift(scored.splice(leadIdx, 1)[0]);
  }
  return scored.slice(0, 4).map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}
