// No guide on the site starts with Cleanse, and the spell guides keep it for heavy lockdown: see
// isHeavyCcTeam. At least one of them has to be someone whose lockdown Cleanse surely removes.
// Ignite is lane pressure, which guides give up for Barrier when the matchup is dangerous. Three enemies
// with burst are our own line, as are three who heal for taking Ignite.
const GIVE_UP_IGNITE_MIN_BURST = 3;
const TAKE_IGNITE_MIN_HEALING = 3;
// Barrier stays for one enemy who dives early (lane opponent, jungler) or two others; see countRuneNeeds.
const KEEP_BARRIER_MIN_BURST = 2;
const TAKE_BARRIER_MIN_BURST = 4;

// The mages whose guide changes Barrier for Exhaust do it against assassins; how many is our own line.
const EXHAUST_MIN_ASSASSINS = 2;

/**
 * The second summoner spell for the need with the most enemies behind it. `sizes` counts them, as in
 * answerNeeds, and healing wins a tie. Smite and Flash are locked, so a jungler always keeps Smite.
 * Returns the note for the player, or an empty string when the usual spell stays.
 */
function chooseSpell(ctx, sizes) {
  const { b, draftCtx, threatSet, group, effArchetype, champObj, isSupportRole, draftEnemyList, applyCounterSpell, runeNeeds } = ctx;
  const swap = (label, spell, reason, replaces) => {
    const { status, oldSpell } = applyCounterSpell(spell, reason, replaces);
    return status === 'swapped' ? `${label.startsWith('Few') ? label : `vs ${label}`}: Spell: ${oldSpell} → ${spell}.` : '';
  };
  const has = (need) => threatSet.has(need);

  if (isSupportRole) {
    const exhaustFor = [has('burst') && 'burst', has('crit') && group === 'ENCHANTER' && 'crit'].filter(Boolean)
      .sort((a, z) => sizes[z] - sizes[a])[0];
    if (has('healing') && sizes.healing >= (sizes[exhaustFor] ?? 0)) {
      return swap('Healing', 'Ignite', 'Applies 60% Grievous Wounds & kill pressure vs Healing.', ['Heal', 'Exhaust', 'Barrier']);
    }
    if (!exhaustFor) return '';
    return exhaustFor === 'burst'
      ? swap('Burst/Dive', 'Exhaust', 'Reduces diver burst by 40% & slows 35%.', ['Heal', 'Ignite', 'Barrier'])
      : swap('Heavy Crit', 'Exhaust', 'Cuts fed crit carry damage by 40% & slows 35%.', ['Heal', 'Ignite', 'Barrier']);
  }

  const guideSwaps = (!b.isCustom && b.situationalSpells) || {};
  // Ignite also cuts healing, so it stays while healing is the larger need.
  const isIgniteFree = !has('healing') || sizes.burst > sizes.healing;
  const isMage = effArchetype === 'AP Mage' || group === 'ENCHANTER';
  if (has('cc') && (group === 'ADC' || effArchetype === 'AP Mage' || effArchetype === 'AP Assassin') && !CC_IMMUNE_CHAMPS.has(champObj.name)) {
    const cleansable = draftEnemyList.filter(e => cleansableSeconds(e) > 0);
    const isMarked = draftCtx?.manualThreats?.has('cc');
    // A hypothetical or incomplete draft can still have unknown cleansable threats.
    // In a complete draft, a generic CC mark must not invent a cleansable target.
    const unknownEnemies = draftEnemyList.length < ENEMY_SLOT_LANES.length;
    if ((cleansable.length && isHeavyCcTeam(draftEnemyList, draftCtx))
        || (unknownEnemies && (isMarked || draftEnemyList.length === 0))) {
      return swap('Hard CC', 'Cleanse', 'Removes cleansable CC & grants 0.25s CC immunity.', ['Barrier', 'Ghost', 'Ignite', 'Heal']);
    }
  }
  if (has('crit') && group === 'ENCHANTER' && sizes.crit >= sizes.burst) {
    return swap('Heavy Crit', 'Exhaust', 'Cuts fed crit carry damage by 40% & slows 35%.', ['Heal', 'Ignite']);
  }
  // A marksman cuts healing with an item and needs the spell to survive.
  if (has('healing') && group !== 'ADC' && sizes.healing >= TAKE_IGNITE_MIN_HEALING && sizes.healing > runeNeeds.burst) {
    return swap('Healing', 'Ignite', 'Applies 60% Grievous Wounds & kill pressure vs Healing.', isMage ? ['Barrier', 'Ghost', 'Heal'] : ['Barrier', 'Heal']);
  }
  if ((has('burst') || runeNeeds.burst >= TAKE_BARRIER_MIN_BURST) && group !== 'TANK') {
    const assassins = draftEnemyList.filter(e => /Assassin/.test(e.archetype))
      .reduce((n, e) => n + (draftCtx?.fedEnemies?.has(e.name) ? 2 : 1), 0);
    const [usual, taken] = guideSwaps.assassins || [];
    if (taken === 'Exhaust' && assassins >= EXHAUST_MIN_ASSASSINS && (usual !== 'Ignite' || isIgniteFree)) {
      return swap('Assassins', 'Exhaust', 'Cuts diver burst by 40% & slows 35%.', [usual]);
    }
    // Fighters are made to meet divers, so only those count who kill in one combo.
    const kills = (e) => (e.tags || []).includes('burst') || /Assassin/.test(e.archetype);
    const danger = group === 'AD_MELEE' && !draftCtx?.manualThreats?.has('burst')
      ? draftEnemyList.filter(kills).reduce((n, e) => n + (draftCtx?.fedEnemies?.has(e.name) ? 2 : 1), 0)
      : sizes.burst;
    const isDangerous = draftEnemyList.length === 0 || danger >= GIVE_UP_IGNITE_MIN_BURST;
    const givesUpIgnite = (isDangerous || guideSwaps.burst?.[1] === 'Barrier') && isIgniteFree;
    // A fighter runs people down with Ghost, so it takes the same danger to give that up.
    const givesUpGhost = group === 'ADC' || isMage || isDangerous || guideSwaps.burst?.[1] === 'Barrier';
    return swap('Burst/Dive', 'Barrier', 'Instant 120–560 Shield vs burst.', ['Heal', ...(givesUpGhost ? ['Ghost'] : []), ...(givesUpIgnite ? ['Ignite'] : [])]);
  }
  // Nobody to shield against. An enemy still unknown may be the one, so only for a whole team.
  if (draftEnemyList.length === ENEMY_SLOT_LANES.length && runeNeeds.burst < KEEP_BARRIER_MIN_BURST) {
    return group === 'ADC'
      ? swap('Few Burst/Dive enemies', 'Ghost', 'Hardly anyone dives you: speed to kite and chase.', ['Barrier'])
      : swap('Few Burst/Dive enemies', 'Ignite', 'Hardly anyone dives you: kill pressure instead.', ['Barrier']);
  }
  return '';
}
