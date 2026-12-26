// The minor rune for each kind of enemy team. Magic damage has none: Nullifying Orb works against any
// damage, no guide has it, and it is in under 1% of the pages strong players use.
const COUNTER_RUNES = {
  burst: { label: 'Burst/Dive', rune: 'Bone Plating', reason: 'Blocks burst combo damage for 1.5s.' },
  cc: { label: 'Hard CC', rune: 'Perseverance', reason: "+10% Tenacity & Bonus Armor/MR when CC'd." },
  poke: { label: 'Poke', rune: 'Second Wind', reason: 'Regens missing HP after poke.' },
  tanks: { label: 'Heavy Tanks', rune: 'Cut Down', reason: '+6.5% bonus damage vs targets above 60% HP.' },
  squishies: { label: 'Squishy Comp', rune: 'Coup de Grace', reason: '+8% damage to targets below 40% HP.' }
};
const NEED_OF_RUNE = Object.fromEntries(Object.entries(COUNTER_RUNES).map(([need, { rune }]) => [rune, need]));
// How much of the enemy team has to be behind a rune, as our own lines. Each enemy counts once, and once
// more when met early (lane opponent, jungler) or fed. So one diving jungler keeps Bone Plating.
const KEEP_RUNE_MIN = 2;
const TAKE_RUNE_MIN = 3;
// For a rune that neither the guide nor strong players run on this champion.
const TAKE_RARE_RUNE_MIN = 4;
const DIVERS_WHO_DECIDE = 2;
// Share of a champion's measured pages in the lane that hold the rune in the same place.
const COMMON_RUNE_MIN_SHARE = 0.05;
// For a second tree when the champion has no measured page to take the rune from.
const GENERAL_RUNES = { ADC: ['Legend: Alacrity', 'Transcendence', 'Absolute Focus'], other: ['Legend: Haste', 'Transcendence', 'Manaflow Band'] };

/** The enemies of this draft who meet the player in the first minutes: the lane, and the jungler. */
function findEarlyEnemies(draftCtx) {
  const jungler = draftCtx?.enemySlots?.[ENEMY_SLOT_LANES.indexOf('Jungle')];
  return new Set([draftCtx?.directLaneOpp, draftCtx?.botPartnerOpp, jungler].filter(Boolean).map(e => e.name));
}

/** Counts the enemies behind each need that runes and the second spell answer. */
function countRuneNeeds(ctx, sizes) {
  const { draftCtx, draftEnemyList } = ctx;
  const early = findEarlyEnemies(draftCtx);
  const count = (need, weightOf, earlyBonus) => (draftCtx?.manualThreats?.has(need) ? 10 : 0) + draftEnemyList
    .reduce((n, e) => n + Number(weightOf(e)) * (1 + (early.has(e.name) ? earlyBonus : 0) + (draftCtx?.fedEnemies?.has(e.name) ? 1 : 0)), 0);
  const countAll = (earlyBonus) => ({
    burst: count('burst', divesOrBursts, earlyBonus),
    poke: count('poke', harassesFromRange, earlyBonus),
    cc: count('cc', lockdownWeight, earlyBonus),
    tanks: sizes.tanks
  });
  // `inTeam` leaves the first minutes out: how many of the five there are.
  return { ...countAll(1), inTeam: countAll(0) };
}

/** Whether the champion's guide names this swap, or strong players run the rune in that place. */
function isCommonRune(ctx, need, page, place) {
  const { b, champObj, activeLane } = ctx;
  const { rune } = COUNTER_RUNES[need];
  const [from, to] = (!b.isCustom && b.situationalRunes?.[need]) || [];
  if (to === rune && page[place] === from) return true;
  const rows = champObj.measured?.[activeLane]?.runes || [];
  const weight = (list) => list.reduce((sum, [, , w]) => sum + w, 0);
  const total = weight(rows);
  return total > 0 && weight(rows.filter(([names]) => names[place] === rune)) / total >= COMMON_RUNE_MIN_SHARE;
}

/** The rune strong players run most in that place of those that help against any team and do not lose. */
function findGeneralRune(ctx, page, place) {
  const { champObj, activeLane, primaryTree, group } = ctx;
  const treeOf = (rune) => RUNE_ICON_MAP[rune]?.tree;
  const fits = (rune) => !page.includes(rune) && !NEED_OF_RUNE[rune] && rune !== 'Nullifying Orb'
    && (place === 4 ? treeOf(rune) !== primaryTree : treeOf(rune) === primaryTree);
  const rows = champObj.measured?.[activeLane]?.runes || [];
  const loses = (rune) => measuredLoss(rows, page, page.map((name, i) => (i === place ? rune : name))) > COUNTER_RUNE_MAX_LOSS;
  const samePrimary = rows.filter(([names]) => treeOf(names[1]) === primaryTree);
  for (const list of [samePrimary, rows]) {
    const played = {};
    list.filter(([names]) => fits(names[place])).forEach(([names, , w]) => { played[names[place]] = (played[names[place]] || 0) + w; });
    const best = Object.entries(played).sort((a, z) => z[1] - a[1]).find(([rune]) => !loses(rune));
    if (best) return best[0];
  }
  if (place !== 4) return 'Overgrowth';
  return (GENERAL_RUNES[group] || GENERAL_RUNES.other).find(rune => fits(rune) && !loses(rune)) || null;
}

/**
 * Whether the page answers those who dive or those who poke, which share one place. Poke costs health in
 * the lane, a dive costs the game: so two who dive are enough, however many poke, except for a tank, who
 * survives them. Below that the larger number decides, and a dive wins a tie. What the player marked
 * comes first. With neither, Second Wind regenerates a little against anyone.
 */
function answerDiveOrPoke({ group, runeNeeds, draftCtx }) {
  const isMarked = (need) => Boolean(draftCtx?.manualThreats?.has(need));
  if (isMarked('burst') !== isMarked('poke')) return isMarked('burst') ? 'burst' : 'poke';
  const { burst, poke } = runeNeeds.inTeam;
  return burst > 0 && (burst >= poke || (group !== 'TANK' && burst >= DIVERS_WHO_DECIDE)) ? 'burst' : 'poke';
}

/**
 * Fits the minor runes to the five enemies: the need with the most behind it first, and a rune that
 * answers nobody goes. How often strong players run a rune only sets how clear its need has to be.
 * Returns the notes for the player.
 */
function chooseRunes(ctx) {
  const { threatSet, draftCtx, champObj, activeLane, group, keystone, primaryRunesObj, secondaryRuneObj, primaryTree, applyCounterRune, draftEnemyList, runeNeeds } = ctx;
  const ally = activeLane === 'Dragon' ? draftCtx?.allyPartner : null;
  const comp = analyzeEnemyComp(draftEnemyList, threatSet);
  const isAllInLane = Boolean(ally) && ENGAGE_SUPPORTS.has(ally.name) && ALL_IN_ADCS.has(champObj.name)
    && comp.frontlineCount <= 1 && !threatSet.has('tanks');
  const page = () => [keystone, ...primaryRunesObj.map(r => r.name), secondaryRuneObj.name];
  const isOnPage = (need) => page().includes(COUNTER_RUNES[need].rune);
  const placeOf = (need) => {
    const { tree, slot } = RUNE_ICON_MAP[COUNTER_RUNES[need].rune];
    return tree === primaryTree ? slot + 1 : 4;
  };
  const size = (need) => (need === 'squishies' ? comp.squishyCount : runeNeeds[need]);
  // Heavy crowd control comes first, together with the boots and the spell. Other needs compare by how many
  // of the five are behind them, then by who is met early.
  const inTeam = (need) => (need === 'squishies' ? comp.squishyCount : runeNeeds.inTeam[need]);
  const isHeavyCc = isHeavyCcTeam(draftEnemyList, draftCtx) || (!draftEnemyList.length && threatSet.has('cc'));
  const isFirst = (need) => isHeavyCc && need === 'cc';
  const byNeed = (a, z) => isFirst(z) - isFirst(a) || inTeam(z) - inTeam(a) || size(z) - size(a) || isOnPage(z) - isOnPage(a);
  const isDiveOrPoke = (need) => need === 'burst' || need === 'poke';
  const answered = answerDiveOrPoke(ctx);
  // One of these two is on every page that starts with Resolve. There, and where the page has the other one
  // in the same place, the need that matters more simply decides.
  const isChoiceOfTwo = (need) => isDiveOrPoke(need)
    && (primaryTree === 'Resolve' || isOnPage(need === 'burst' ? 'poke' : 'burst'));
  // Average win rates know nothing about this enemy team, so three of the five outweigh them.
  const isNeeded = (need) => isFirst(need) || (['burst', 'cc', 'poke'].includes(need) && inTeam(need) >= TAKE_RUNE_MIN);
  const isClear = (need) => {
    if (isFirst(need)) return true;
    const place = placeOf(need);
    const current = page()[place];
    if (need === 'squishies') return (comp.isSquishyComp || isAllInLane) && current === 'Cut Down';
    if (isOnPage(need) || isChoiceOfTwo(need)) return size(need) >= KEEP_RUNE_MIN;
    if (need === 'tanks' && current === 'Coup de Grace') return threatSet.has('tanks');
    const isCommon = isCommonRune(ctx, need, page(), place);
    // Below heavy crowd control tenacity is for those who run it anyway, and bonus damage for who deals some.
    const isForFew = need === 'cc' || (need === 'tanks' && (group === 'TANK' || group === 'ENCHANTER'));
    return size(need) >= (isCommon ? TAKE_RUNE_MIN : TAKE_RARE_RUNE_MIN) && (isCommon || !isForFew);
  };

  const notes = [];
  const swap = (rune, reason, label, isNeeded = false) => {
    const { status, oldRune } = applyCounterRune(rune, reason, { isNeeded });
    if (status === 'swapped') notes.push(`${label}: Rune: ${oldRune} → ${rune}.`);
  };
  Object.keys(COUNTER_RUNES)
    .filter(need => !isDiveOrPoke(need) || need === answered)
    .sort(byNeed)
    .filter(isClear)
    .forEach(need => swap(COUNTER_RUNES[need].rune, COUNTER_RUNES[need].reason,
      need === 'squishies' && !comp.isSquishyComp ? `All-in lane with ${ally.name}` : `vs ${COUNTER_RUNES[need].label}`, isNeeded(need)));

  // An enemy still unknown may be the one a rune is for.
  if (draftEnemyList.length < ENEMY_SLOT_LANES.length) return notes;
  for (const need of ['burst', 'cc', 'poke']) {
    const place = placeOf(need);
    if (page()[place] !== COUNTER_RUNES[need].rune || size(need) >= KEEP_RUNE_MIN) continue;
    if (isChoiceOfTwo(need)) {
      if (answered !== need) swap(COUNTER_RUNES[answered].rune, COUNTER_RUNES[answered].reason, `Few ${COUNTER_RUNES[need].label} enemies`);
      continue;
    }
    const general = findGeneralRune(ctx, page(), place);
    if (general) swap(general, `This team hardly has ${COUNTER_RUNES[need].label}, so a rune that helps in every fight.`, `Few ${COUNTER_RUNES[need].label} enemies`);
  }
  return notes;
}
