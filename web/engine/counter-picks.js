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
// A matchup seen less than this was off by 1.5 to 2.7 points a week later, the others by 0.9.
const MATCHUP_STEADY_WEIGHT = 10;

// Who stands for heavy lockdown when champions are picked. The accuracy of the picks was measured with it.
const HEAVY_LOCKDOWN_CC = new Set([
  'Leona', 'Nautilus', 'Morgana', 'Amumu', 'Lissandra',
  'Twisted Fate', 'Annie', 'Ashe', 'Lux', 'Fiddlesticks',
  'Rammus', 'Thresh', 'Varus', 'Seraphine', 'Maokai', 'Veigar', 'Zoe',
  'Galio', 'Alistar', 'Braum', 'Rakan', 'Pantheon',
  'Shen', 'Warwick', 'Skarner', 'Lulu'
]);

/** The site's own list is a guide; a counter we carry over from another lane's results is an estimate. */
function counterSource(victim, lane, name) {
  const own = lane && victim.counteredByLane?.[lane];
  return (own?.length ? own : (victim.counteredBy || [])).includes(name) ? 'guide' : 'estimate';
}

function computeTop3Counters(role, enemies, threats, allyPartner = null, enemySlots = null, teammates = [], fed = new Set(), teamFitNeed = 'auto') {
  allyPartner = confirmedAllyPartner(role, allyPartner, enemies);
  const enemyNames = new Set(enemies.map(e => e.name));
  const slottedEnemies = Array.isArray(enemySlots)
    ? enemySlots.map((e, i) => (e ? { champ: e, slotLane: ENEMY_SLOT_LANES[i] || '' } : null)).filter(Boolean)
    : enemies.map(e => ({ champ: e, slotLane: '' }));
  const allyNames = new Set(teammates.map(x=>x.hero.name));
  const isUnavailable = (c) =>
    state.excludedCounters.has(c.name)
    || enemyNames.has(c.name) || allyNames.has(c.name)
    || Boolean(allyPartner && c.name === allyPartner.name);

  // Hard availability constraints never relax, even when no candidate remains.
  const candidates = DB.champions.filter(c => c.lanes.includes(role) && !isUnavailable(c)
    && (!state.poolOnly || state.favorites.has(c.name)));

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
    const add = (source, text, points, more) => reasons.push({ source, text, points, ...more });

    if (laneOpponent) {
      matchup = getLaneMatchup(c, laneOpponent, role);
      score = matchup.win;
      if (matchup.seenWin !== null) {
        countersLaneOpp = matchup.win > 50 && matchup.edge > 0;
        const thin = matchup.weight < MATCHUP_STEADY_WEIGHT;
        add('games', `Wins ${matchup.seenWin.toFixed(1)}% vs ${laneOpponent.name}${thin ? ' (few games)' : ''}`, matchup.win - 50, { enemy: laneOpponent.name, thin });
      } else if (getCounteredBy(laneOpponent, role).includes(c.name)) {
        countersLaneOpp = true;
        score += LISTED_COUNTER_POINTS;
        add(counterSource(laneOpponent, role, c.name), `Lane counter to ${laneOpponent.name}`, LISTED_COUNTER_POINTS, { enemy: laneOpponent.name });
      } else if (getCounteredBy(c, role).includes(laneOpponent.name)) {
        score -= LISTED_COUNTER_POINTS;
        add(counterSource(c, role, laneOpponent.name), `Weak vs ${laneOpponent.name}`, -LISTED_COUNTER_POINTS, { enemy: laneOpponent.name });
      }
    }

    slottedEnemies.forEach(({ champ: e, slotLane }) => {
      if (e === laneOpponent) return;
      const isBotPartnerOpp = (role === 'Dragon' && slotLane === 'Support') || (role === 'Support' && slotLane === 'Dragon');
      const points = (isBotPartnerOpp ? BOT_PARTNER_COUNTER_POINTS : TEAM_COUNTER_POINTS) * (fed.has(e.name) ? 1.5 : 1);
      const fedLabel = fed.has(e.name) ? ' (fed)' : '';
      if (getCounteredBy(e, slotLane).includes(c.name)) {
        if (isBotPartnerOpp) countersLaneOpp = true;
        score += points;
        add(counterSource(e, slotLane, c.name), `Counter to ${e.name}${slotLane ? ` (${slotLane})` : ''}${fedLabel}`, points, { enemy: e.name });
      }
      if (getCounteredBy(c, role).includes(e.name)) {
        score -= points;
        add(counterSource(c, role, e.name), `Weak vs ${e.name}${slotLane ? ` (${slotLane})` : ''}${fedLabel}`, -points, { enemy: e.name });
      }
    });

    let threatBonus = 0;
    if (threats.has('tanks')) {
      if (['Vayne', 'Kai\'Sa', 'Kog\'Maw', 'Varus', 'Xayah', 'Smolder', 'Gwen', 'Fiora', 'Ambessa', 'Brand', 'Aurelion Sol', 'Lillia', 'Mordekaiser', 'Darius', 'Braum', 'Vel\'Koz', 'Swain'].includes(c.name)) {
        threatBonus += THREAT_POINTS.tanks;
        add('estimate', 'Melts stacked Armor & HP tanks', THREAT_POINTS.tanks);
      }
    }
    if (threats.has('burst')) {
      if (['Xayah', 'Ezreal', 'Tristana', 'Kai\'Sa', 'Samira', 'Nilah', 'Sivir', 'Lulu', 'Braum', 'Janna', 'Galio', 'Lissandra', 'Vex', 'Malphite', 'Ornn', 'Vi', 'Poppy', 'Rammus', 'Milio', 'Zilean'].includes(c.name)) {
        threatBonus += THREAT_POINTS.burst;
        add('estimate', 'High anti-burst peel / survival vs dive', THREAT_POINTS.burst);
      }
    }
    if (isTrueHeavyCc) {
      if (['Sivir', 'Xayah', 'Ezreal', 'Tristana', 'Mel', 'Morgana', 'Milio', 'Olaf', 'Garen', 'Braum', 'Dr. Mundo', 'Alistar'].includes(c.name)) {
        threatBonus += THREAT_POINTS.cc;
        add('estimate', 'Negates or buffers heavy enemy CC', THREAT_POINTS.cc);
      }
    }
    if (threats.has('shields')) {
      if (['Blitzcrank', 'Pyke', 'Zed', 'Talon', 'Kayn', 'Ambessa', 'Brand', 'Seraphine', 'Varus', 'Corki', 'Jhin', 'Senna'].includes(c.name)) {
        threatBonus += THREAT_POINTS.shields;
        add('estimate', 'Strong shield-break kit / itemization', THREAT_POINTS.shields);
      }
    }
    if (threats.has('healing')) {
      if (['Varus', 'Katarina', 'Ashe', 'Sivir', 'Miss Fortune', 'Samira', 'Brand', 'Seraphine', 'Singed', 'Swain', 'Zyra', 'Hwei'].includes(c.name)) {
        threatBonus += THREAT_POINTS.healing;
        add('estimate', 'Easy Grievous Wounds / Anti-Heal pressure', THREAT_POINTS.healing);
      }
    }
    if (threats.has('crit')) {
      if (['Malphite', 'Rammus', 'Braum', 'Shen', 'Leona', 'Alistar', 'Nautilus', 'Amumu', 'Jax', 'Nilah', 'Teemo', 'Poppy', 'Ornn', 'Nasus'].includes(c.name)) {
        threatBonus += THREAT_POINTS.crit;
        add('estimate', 'Shuts down Crit & auto-attack carries', THREAT_POINTS.crit);
      }
    }
    if (threats.has('poke')) {
      if (['Caitlyn', 'Sivir', 'Samira', 'Draven', 'Varus', 'Ashe', 'Ezreal', 'Mel', 'Norra', 'Soraka', 'Nami', 'Sona', 'Milio', 'Blitzcrank', 'Nautilus', 'Leona', 'Darius', 'Sett'].includes(c.name)) {
        threatBonus += THREAT_POINTS.poke;
        add('estimate', 'Out-sustains or punishes poke lanes', THREAT_POINTS.poke);
      }
    }
    if (isSquishyComp) {
      if (['Jinx', 'Jhin', 'Caitlyn', 'Samira', 'Miss Fortune', 'Twitch', 'Lucian', 'Yunara', 'Draven', 'Tristana', 'Corki', 'Smolder', 'Zeri', 'Zed', 'Talon', 'Akali', 'Katarina', 'Fizz', 'Evelynn', 'Kha\'Zix', 'Rengar', 'Lux', 'Syndra', 'Zoe', 'Ahri', 'Annie'].includes(c.name)) {
        threatBonus += THREAT_POINTS.squishy;
        add('estimate', 'Punishes squishy low-frontline comp', THREAT_POINTS.squishy);
      }
    }
    score += Math.min(threatBonus, THREAT_POINTS_CAP);

    // Bot Lane Duo Synergy bonus!
    const syn = checkBotSynergy(role, c, allyPartner);
    if (syn) {
      score += syn.score * SYNERGY_POINT_VALUE;
      add('estimate', syn.reason, syn.score * SYNERGY_POINT_VALUE);
    }

    teamFitReasons(c, role, teammates, teamFitNeed).forEach(r => { score += r.points; reasons.push(r); });

    // Against a measured opponent the win rate is already part of the matchup.
    const seenWin = matchup ? matchup.seenWin : null;
    const winPoints = seenWin === null ? (matchup ? matchup.win : laneWin.win) - 50 : 0;
    if (laneWin.seenWin !== null) add('games', `${laneWin.seenWin.toFixed(1)}% win rate (${laneWin.tierLabel})`, winPoints, { thin: laneWin.otherRank });
    else add('guide', `${tier} tier in ${role}, no win rate yet`, winPoints);
    return {
      champ: c, score, tier,
      reasons: sortReasons(reasons),
      confidence: rateConfidence(reasons),
      basis: describeBasis(laneOpponent, reasons.find(r => r.enemy === laneOpponent?.name)),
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

function describeBasis(laneOpponent, reason) {
  if (!laneOpponent) return 'Lane opponent not known yet';
  if (reason?.source === 'games') return `${reason.thin ? 'Few real' : 'Real'} games vs ${laneOpponent.name}`;
  if (reason?.source === 'guide') return `Guide on ${laneOpponent.name}`;
  return `No real games vs ${laneOpponent.name}`;
}


/** Validate against the current roster; never use inherited object properties as champions. */
function knownDraftHero(name) {
  return typeof name === 'string' && Object.hasOwn(CHAMPS_BY_NAME, name) ? CHAMPS_BY_NAME[name] : null;
}
function allyDuoLane(lane) {
  return lane === 'Dragon' ? 'Support' : lane === 'Support' ? 'Dragon' : '';
}
function confirmedAllyPartner(lane, partner, enemies, own = null) {
  const h = knownDraftHero(partner?.name);
  return allyDuoLane(lane) && h && h.name !== own?.name
    && !(enemies || []).some(e => e?.name === h.name) ? h : null;
}
/** Actual enemy/own picks take precedence over stale optional ally inputs. */
function confirmedTeamAllies(lane, selections, partner, enemies, own = null) {
  const unavailable = new Set((enemies || []).filter(Boolean).map(h => h.name)), rows = [];
  if (own?.name) unavailable.add(own.name);
  const duo = allyDuoLane(lane);
  const add = (role, h) => {
    if (!h || unavailable.has(h.name)) return;
    unavailable.add(h.name); rows.push({ lane: role, hero: h });
  };
  if (duo) add(duo, confirmedAllyPartner(lane, partner, enemies, own));
  ALL_ROLES.filter(r => r !== lane && r !== duo).forEach(r => add(r, knownDraftHero(selections?.[r])));
  return rows;
}
const TEAM_FIT_NEEDS = ['auto', 'magic', 'physical', 'frontline', 'balanced'];
function normalizeTeamFitNeed(need) {
  return TEAM_FIT_NEEDS.includes(need) ? need : 'auto';
}
function teamFitProfile(h, lane) {
  // Use the lane's guide, never the user's personalized/custom build for an ally.
  const build = getBaseDefaultBuild(h, lane, lane);
  const arch = inferEffectiveBuildProfile(h, build, lane).archetype;
  const frontline = ['Tank','Engage Support'].includes(arch) ? 1 : ['AD Bruiser','AP Bruiser'].includes(arch) ? 0.5 : 0;
  const tank = ['Tank','Engage Support'].includes(arch);
  const enchanter = arch === 'Enchanter';
  const d = arch.startsWith('AP') && !['AP Mage','AP Assassin','AP Bruiser'].includes(h.archetype)
    ? {physical:0, magic:1} : damageWeights({...h, archetype:arch});
  // Tanks and supports deal real damage but ordinarily contribute less than farmed carries.
  const weight = enchanter ? 0.15 : lane === 'Support' ? (tank ? 0.25 : 0.45) : tank ? 0.55 : 1;
  return {frontline, physical:d.physical*weight, magic:d.magic*weight};
}
/** Bounded, explicitly estimated draft-fit bonus, not a measured win-rate improvement.
 * Quick needs override inference rather than stacking with it. Unknown/partial drafts stay neutral.
 */
function teamFitReasons(candidate, lane, teammates, requestedNeed = 'auto') {
  const need = normalizeTeamFitNeed(requestedNeed);
  if (need === 'balanced' || (need === 'auto' && teammates.length < 3)) return [];
  const own = teamFitProfile(candidate,lane), total = teammates.reduce((a,{hero,lane}) => {
    const p=teamFitProfile(hero,lane);
    return {frontline:a.frontline+p.frontline,physical:a.physical+p.physical,magic:a.magic+p.magic};
  },{frontline:0,physical:0,magic:0});
  const sum=total.physical+total.magic, out=[];
  const magicNeeded=need==='magic'||(need==='auto'&&total.physical>=1.7&&total.magic<=sum*0.2);
  const physicalNeeded=need==='physical'||(need==='auto'&&total.magic>=1.7&&total.physical<=sum*0.2);
  const frontNeeded=need==='frontline'||(need==='auto'&&total.frontline<1);
  if (magicNeeded && own.magic>=0.35) out.push({source:'estimate',text:need==='auto'?'Team fit: adds magic damage to known physical-heavy allies':'Team fit: requested magic damage',points:own.magic>=0.8?0.9:0.55});
  if (physicalNeeded && own.physical>=0.35) out.push({source:'estimate',text:need==='auto'?'Team fit: adds physical damage to known magic-heavy allies':'Team fit: requested physical damage',points:own.physical>=0.8?0.9:0.55});
  if (frontNeeded && own.frontline>=0.5) out.push({source:'estimate',text:need==='auto'?'Team fit: adds frontline to known allies':'Team fit: requested frontline',points:own.frontline===1?0.65:0.35});
  let room=1.25;
  return out.map(r=>{const points=Math.min(room,r.points);room-=points;return {...r,points};}).filter(r=>r.points>0);
}
/** A confirmed auto-pick is not re-picked because an enemy becomes fed during the match. */
function lockedMatchHero(lock, lane, enemies, now=Date.now()) {
  return lock && lock.lane === lane && lock.team === enemies.filter(Boolean).map(e=>e.name).sort().join()
    && enemies.filter(Boolean).length === 5 && now-lock.t >= 0 && now-lock.t < 40*60*1000
    ? CHAMPS_BY_NAME[lock.hero] || null : null;
}
