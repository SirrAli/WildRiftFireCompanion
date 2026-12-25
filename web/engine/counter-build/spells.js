// No guide on the site starts with Cleanse, and the spell guides keep it for heavy lockdown. Two such
// enemies are our own line: one is dodged or answered with an item.
const CLEANSE_MIN_LOCKDOWN = 2;
// A mage's Ignite is lane pressure, which guides give up for Barrier when the matchup is dangerous. Three
// enemies with burst are our own line.
const MAGE_BARRIER_MIN_BURST = 3;

/**
 * The second summoner spell for the need with the most enemies behind it. `sizes` counts them, as in
 * answerNeeds, and healing wins a tie. Smite and Flash are locked, so a jungler always keeps Smite.
 * Returns the note for the player, or an empty string when the usual spell stays.
 */
function chooseSpell(ctx, sizes) {
  const { draftCtx, threatSet, group, effArchetype, champObj, isSupportRole, draftEnemyList, applyCounterSpell } = ctx;
  const swap = (label, spell, reason, replaces) => {
    const { status, oldSpell } = applyCounterSpell(spell, reason, replaces);
    return status === 'swapped' ? `vs ${label}: Spell: ${oldSpell} → ${spell}.` : '';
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

  const isMage = effArchetype === 'AP Mage' || group === 'ENCHANTER';
  if (has('cc') && (group === 'ADC' || effArchetype === 'AP Mage' || effArchetype === 'AP Assassin') && !CC_IMMUNE_CHAMPS.has(champObj.name)) {
    const cleansable = draftEnemyList.filter(e => HEAVY_LOCKDOWN_CC.has(e.name) && !SUPPRESSION_CHAMPS.has(e.name));
    const isMarked = draftCtx?.manualThreats?.has('cc') || cleansable.some(e => draftCtx?.fedEnemies?.has(e.name));
    if (draftEnemyList.length === 0 || cleansable.length >= CLEANSE_MIN_LOCKDOWN || isMarked) {
      return swap('Hard CC', 'Cleanse', 'Removes cleansable CC & grants 0.25s CC immunity.', ['Barrier', 'Ghost', 'Ignite', 'Heal']);
    }
  }
  if (has('crit') && group === 'ENCHANTER' && sizes.crit >= sizes.burst) {
    return swap('Heavy Crit', 'Exhaust', 'Cuts fed crit carry damage by 40% & slows 35%.', ['Heal', 'Ignite']);
  }
  if (has('burst') && (group === 'ADC' || isMage)) {
    const isDangerous = draftEnemyList.length === 0 || sizes.burst >= MAGE_BARRIER_MIN_BURST;
    // Ignite also cuts healing, so it stays while healing is the larger need.
    const givesUpIgnite = isMage && isDangerous && (!has('healing') || sizes.burst > sizes.healing);
    return swap('Burst/Dive', 'Barrier', 'Instant 120–560 Shield vs burst.', givesUpIgnite ? ['Ghost', 'Heal', 'Ignite'] : ['Ghost', 'Heal']);
  }
  return '';
}
