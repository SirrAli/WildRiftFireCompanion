// The minor rune for each kind of enemy team. Magic damage has none: Nullifying Orb works against any
// damage, no guide has it, and it is in under 1% of the pages strong players use.
const COUNTER_RUNES = {
  burst: { label: 'Burst/Dive', rune: 'Bone Plating', reason: 'Blocks burst combo damage for 1.5s.' },
  cc: { label: 'Hard CC', rune: 'Perseverance', reason: "+10% Tenacity & Bonus Armor/MR when CC'd." },
  poke: { label: 'Poke', rune: 'Second Wind', reason: 'Regens missing HP after poke.' },
  tanks: { label: 'Heavy Tanks', rune: 'Cut Down', reason: '+6.5% bonus damage vs targets above 60% HP.' },
  squishies: { label: 'Squishy Comp', rune: 'Coup de Grace', reason: '+8% damage to targets below 40% HP.' }
};
// Share of a champion's measured pages in the lane that hold the rune in the same place. Below it the
// rune is no choice strong players make there, whoever they meet. The limit is our own.
const COUNTER_RUNE_MIN_SHARE = 0.05;

/** Whether the champion's guide names this swap, or strong players run the rune in that place. */
function isProvenRune(ctx, need, page, place) {
  const { b, champObj, activeLane } = ctx;
  const { rune } = COUNTER_RUNES[need];
  const [from, to] = (!b.isCustom && b.situationalRunes?.[need]) || [];
  if (to === rune && page[place] === from) return true;
  const rows = champObj.measured?.[activeLane]?.runes || [];
  const weight = (list) => list.reduce((sum, [, , w]) => sum + w, 0);
  const total = weight(rows);
  return total > 0 && weight(rows.filter(([names]) => names[place] === rune)) / total >= COUNTER_RUNE_MIN_SHARE;
}

/**
 * Swaps minor runes for the enemy team, the need with the most enemies behind it first. A tie goes to
 * the rune the page already has. Returns the notes for the player.
 */
function chooseRunes(ctx, sizes) {
  const { threatSet, draftCtx, champObj, activeLane, keystone, primaryRunesObj, secondaryRuneObj, primaryTree, applyCounterRune } = ctx;
  const enemies = (draftCtx?.enemies || []).filter(Boolean);
  const ally = activeLane === 'Dragon' ? draftCtx?.allyPartner : null;
  const comp = analyzeEnemyComp(enemies, threatSet);
  const isAllInLane = Boolean(ally) && ENGAGE_SUPPORTS.has(ally.name) && ALL_IN_ADCS.has(champObj.name)
    && comp.frontlineCount <= 1 && !threatSet.has('tanks');
  const isActive = (need) => (need === 'squishies' ? comp.isSquishyComp || isAllInLane : threatSet.has(need));
  const page = () => [keystone, ...primaryRunesObj.map(r => r.name), secondaryRuneObj.name];
  const isOnPage = (need) => page().includes(COUNTER_RUNES[need].rune);
  const size = (need) => (need === 'squishies' ? comp.squishyCount : sizes[need]);
  const needs = Object.keys(COUNTER_RUNES).filter(isActive)
    .sort((a, z) => size(z) - size(a) || isOnPage(z) - isOnPage(a));

  const notes = [];
  for (const need of needs) {
    const { label, rune, reason } = COUNTER_RUNES[need];
    const { tree, slot } = RUNE_ICON_MAP[rune];
    const place = tree === primaryTree ? slot + 1 : 4;
    // It is the other half of Cut Down, not worth another rune.
    if (need === 'squishies' && page()[place] !== 'Cut Down') continue;
    if (!isOnPage(need) && !isProvenRune(ctx, need, page(), place)) continue;
    const { status, oldRune } = applyCounterRune(rune, reason);
    if (status === 'swapped') notes.push(`vs ${label}: Rune: ${oldRune} → ${rune}.`);
  }
  return notes;
}
