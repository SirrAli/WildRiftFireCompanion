// Win rates are fractions of a point apart, so each point above/below 50% is worth 4 score
// points (capped at ±16): enough to outweigh a tier step or a soft threat bonus, never a
// listed counter to your own lane opponent (+38).
const WIN_RATE_POINT_VALUE = 4;
const WIN_RATE_SCORE_CAP = 16;
const WEAK_WIN_RATE = 49;
const NO_WIN_DATA_SCORE = -3;

function getCounterWinSignal(champObj, role) {
  const info = resolveChampRankStats(champObj, role);
  const win = info && !info.isFallbackLane ? Number(info.win) : NaN;
  // No numbers for this lane (rarely played there). Another lane's win rate says little about
  // this one, so stay near neutral and let proven picks win close calls.
  if (!(win > 0)) return { win: null, score: NO_WIN_DATA_SCORE, weak: false, tierLabel: '' };
  // Low pick rates are mostly specialists, so trust those win rates less.
  const play = Math.max(0, Number(info.play) || 0);
  const raw = (win - 50) * (play / (play + 1)) * WIN_RATE_POINT_VALUE;
  return {
    win,
    score: Math.max(-WIN_RATE_SCORE_CAP, Math.min(WIN_RATE_SCORE_CAP, raw)),
    weak: win < WEAK_WIN_RATE,
    tierLabel: info.tierLabel
  };
}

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

  const TIER_BASE = { 'S+': 34, 'S': 28, 'A': 23, 'B': 18, 'C': 14 };
  const sameLaneRoles = (role === 'Dragon' || role === 'Support') ? new Set(['Dragon', 'Support']) : new Set([role]);
  const frontlineCount = enemies.filter(e =>
    FRONTLINE_ARCHETYPES.has(e.archetype) || (e.tags || []).includes('tanks')
  ).length;
  const isSquishyComp = enemies.length >= 3 && frontlineCount <= 1 && !threats.has('tanks');
  const enemyCcCount = enemies.filter(e => (e.tags || []).includes('cc')).length;
  const enemyHeavyCcCount = enemies.filter(e => HEAVY_LOCKDOWN_CC.has(e.name)).length;
  const isTrueHeavyCc = (enemyHeavyCcCount >= 2) || (enemyCcCount >= 3);

  const scored = candidates.map(c => {
    const tier = c.tierByLane[role] || c.tier;
    let score = TIER_BASE[tier] || 18;
    if (c.build.verified) score += 2;
    const winSignal = getCounterWinSignal(c, role);
    score += winSignal.score;
    let countersLaneOpp = false;
    const reasons = [];

    // Slot-aware matchup counter bonus:
    // - Exact Mirror Lane (e.g., Enemy Duo vs your Duo, Enemy Mid vs your Mid): +38 / -26
    // - Bot Lane Cross-Partner (Enemy Support vs your Duo, or Enemy Duo vs your Support): +30 / -20
    // - Other 3 Lanes (Team Matchup): +22 / -14
    slottedEnemies.forEach(({ champ: e, slotLane }) => {
      const isDirectMirror = slotLane ? (slotLane === role) : ((e.lanes || []).includes(role));
      const isBotPartnerOpp = slotLane
        ? ((role === 'Dragon' && slotLane === 'Support') || (role === 'Support' && slotLane === 'Dragon'))
        : (!isDirectMirror && (e.lanes || []).some(r => sameLaneRoles.has(r)));
      if (getCounteredBy(e, slotLane).includes(c.name)) {
        if (isDirectMirror || isBotPartnerOpp) countersLaneOpp = true;
        if (isDirectMirror) {
          score += 38;
          reasons.unshift(`Direct ${role} counter vs ${e.name}`);
        } else if (isBotPartnerOpp) {
          score += 30;
          reasons.push(`Bot Lane counter vs ${e.name} (${slotLane || 'Bot'})`);
        } else {
          score += 22;
          reasons.push(`Team counter vs ${e.name}${slotLane ? ` (${slotLane})` : ''}`);
        }
      }
      if (getCounteredBy(c, role).includes(e.name)) {
        if (isDirectMirror) score -= 26;
        else if (isBotPartnerOpp) score -= 20;
        else score -= 14;
      }
    });

    // Balanced Threat Vector scoring — distributed across ALL ADCs & capped at +18
    let threatBonus = 0;
    if (threats.has('tanks')) {
      if (['Vayne', 'Kai\'Sa', 'Kog\'Maw', 'Varus', 'Xayah', 'Smolder', 'Gwen', 'Fiora', 'Ambessa', 'Brand', 'Aurelion Sol', 'Lillia', 'Mordekaiser', 'Darius', 'Braum', 'Vel\'Koz', 'Swain'].includes(c.name)) {
        threatBonus += 14;
        reasons.push('Melts stacked Armor & HP tanks');
      }
    }
    if (threats.has('burst')) {
      if (['Xayah', 'Ezreal', 'Tristana', 'Kai\'Sa', 'Samira', 'Nilah', 'Sivir', 'Lulu', 'Braum', 'Janna', 'Galio', 'Lissandra', 'Vex', 'Malphite', 'Ornn', 'Vi', 'Poppy', 'Rammus', 'Milio', 'Zilean'].includes(c.name)) {
        threatBonus += 11;
        reasons.push('High anti-burst peel / survival vs dive');
      }
    }
    if (isTrueHeavyCc) {
      if (['Sivir', 'Xayah', 'Ezreal', 'Tristana', 'Mel', 'Morgana', 'Milio', 'Olaf', 'Garen', 'Braum', 'Dr. Mundo', 'Alistar'].includes(c.name)) {
        threatBonus += 10;
        reasons.push('Negates or buffers heavy enemy CC');
      }
    }
    if (threats.has('shields')) {
      if (['Blitzcrank', 'Pyke', 'Zed', 'Talon', 'Kayn', 'Ambessa', 'Brand', 'Seraphine', 'Varus', 'Corki', 'Jhin', 'Senna'].includes(c.name)) {
        threatBonus += 10;
        reasons.push('Strong shield-break kit / itemization');
      }
    }
    if (threats.has('healing')) {
      if (['Varus', 'Katarina', 'Ashe', 'Sivir', 'Miss Fortune', 'Samira', 'Brand', 'Seraphine', 'Singed', 'Swain', 'Zyra', 'Hwei'].includes(c.name)) {
        threatBonus += 9;
        reasons.push('Easy Grievous Wounds / Anti-Heal pressure');
      }
    }
    if (threats.has('crit')) {
      if (['Malphite', 'Rammus', 'Braum', 'Shen', 'Leona', 'Alistar', 'Nautilus', 'Amumu', 'Jax', 'Nilah', 'Teemo', 'Poppy', 'Ornn', 'Nasus'].includes(c.name)) {
        threatBonus += 14;
        reasons.push('Shuts down Crit & auto-attack carries');
      }
    }
    if (threats.has('poke')) {
      if (['Caitlyn', 'Sivir', 'Samira', 'Draven', 'Varus', 'Ashe', 'Ezreal', 'Mel', 'Norra', 'Soraka', 'Nami', 'Sona', 'Milio', 'Blitzcrank', 'Nautilus', 'Leona', 'Darius', 'Sett'].includes(c.name)) {
        threatBonus += 9;
        reasons.push('Out-sustains or punishes poke lanes');
      }
    }
    if (isSquishyComp) {
      if (['Jinx', 'Jhin', 'Caitlyn', 'Samira', 'Miss Fortune', 'Twitch', 'Lucian', 'Yunara', 'Draven', 'Tristana', 'Corki', 'Smolder', 'Zeri', 'Zed', 'Talon', 'Akali', 'Katarina', 'Fizz', 'Evelynn', 'Kha\'Zix', 'Rengar', 'Lux', 'Syndra', 'Zoe', 'Ahri', 'Annie'].includes(c.name)) {
        threatBonus += 12;
        reasons.push('Punishes squishy low-frontline comp');
      }
    }
    score += Math.min(threatBonus, 18);

    // Bot Lane Duo Synergy bonus!
    const syn = checkBotSynergy(role, c, allyPartner);
    if (syn) {
      score += syn.score;
      reasons.unshift(syn.reason);
    }

    const winText = winSignal.win === null ? '' : `${winSignal.win.toFixed(1)}% win rate (${winSignal.tierLabel}). `;
    const reason = winText + (reasons.length
      ? reasons.slice(0, 2).join(' • ') + '.'
      : `${tier}-Tier ${role} meta pick (${c.archetype}) in Patch ${DB.patch}.`);
    return { champ: c, score, tier, reason, win: winSignal.win, weakWithoutMatchup: winSignal.weak && !countersLaneOpp };
  });

  scored.sort((a, b) => (b.score - a.score) || a.champ.name.localeCompare(b.champ.name));
  // A losing champion may only lead the list when it counters an opponent in your own lane.
  if (scored.length && scored[0].weakWithoutMatchup) {
    const leadIdx = scored.findIndex(s => !s.weakWithoutMatchup);
    if (leadIdx > 0) scored.unshift(scored.splice(leadIdx, 1)[0]);
  }
  return scored.slice(0, 4).map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}
