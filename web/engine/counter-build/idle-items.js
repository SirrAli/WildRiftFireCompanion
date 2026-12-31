// What the situational items of a usual build are for. Percent penetration is not here: at level 15 it
// adds about a fifth of the damage against squishy champions too, by their armor and magic resist.
const ITEM_NEEDS = {
  'Maw of Malmortius': ['ap'], "Wit's End": ['ap'], 'Force of Nature': ['ap'], 'Kaenic Rookern': ['ap'],
  "Banshee's Veil": ['ap', 'cc'], 'Mercurial Scimitar': ['ap', 'cc'], 'Edge of Night': ['cc', 'burst'], "Mikael's Blessing": ['cc'],
  'Mortal Reminder': ['healing'], 'Chempunk Chainsword': ['healing'], Morellonomicon: ['healing'], Thornmail: ['healing', 'ad', 'attacks'],
  "Serpent's Fang": ['shields'], "Oceanid's Trident": ['shields'],
  "Randuin's Omen": ['ad'], 'Frozen Heart': ['ad', 'attacks'], "Dead Man's Plate": ['ad'],
  "Liandry's Torment": ['tanks']
};
// Enemies behind an item that keep it in the build, a fed one counting twice. For a single one it is a spare.
const KEEP_ITEM_MIN = 2;

/** Whether hardly anyone in a fully known enemy team calls for this item. */
function isIdleItem(ctx, name) {
  const { draftCtx, draftEnemyList, threatSet } = ctx;
  if (name === ON_HIT_FLEX && ctx.b.core.includes(name)) return false;
  const needs = ITEM_NEEDS[name];
  if (!needs || draftEnemyList.length < ENEMY_SLOT_LANES.length) return false;
  const causedBy = {
    ap: dealsMagicDamage, cc: hasAnswerableCc, burst: divesOrBursts, healing: healsInFights, shields: shieldsInFights,
    tanks: (e) => (e.tags || []).includes('tanks'), ad: (e) => AD_THREAT_ARCHETYPES.has(e.archetype),
    attacks: (e) => e.archetype === 'On-Hit' || HIGH_AS_ONHIT_NAMES.has(e.name)
  };
  const size = (need) => draftEnemyList.filter(causedBy[need]).reduce((n, e) => n + (draftCtx?.fedEnemies?.has(e.name) ? 2 : 1), 0);
  return !needs.some(need => threatSet.has(need) || size(need) >= KEEP_ITEM_MIN);
}

/** Later items in the guides of the same kind of champion that have work here, the most common first. */
function findUsefulItems(ctx) {
  const { effArchetype } = ctx;
  const uses = {};
  DB.champions.filter(c => c.archetype === effArchetype).forEach(c => {
    [c.build, ...Object.values(c.altBuilds || {})].forEach(build => (build?.core || []).slice(2).forEach(name => {
      if (!isIdleItem(ctx, name) && !SUPPORT_STARTER_ITEMS.has(name)) uses[name] = (uses[name] || 0) + 1;
    }));
  });
  return Object.keys(uses).sort((a, z) => uses[z] - uses[a]);
}

/** Replaces the later items of the usual build that this enemy team gives nothing to do. */
function replaceIdleItems(ctx) {
  const { b, items, placeCounterItem, notes } = ctx;
  if (b.isCustom || ctx.onHitPreset) return;
  for (let idx = items.length - 1; idx >= 2; idx--) {
    const { item: idle, locked } = items[idx];
    if (!b.core.includes(idle) || !isIdleItem(ctx, idle)) continue;
    // A lock keeps an item for its need, and this one has none.
    items[idx].locked = false;
    // A need that found no room before can have this one, unless its penetration is needed.
    const isPenNeeded = idle === 'Mortal Reminder' && ctx.threatSet.has('tanks');
    if (!isPenNeeded) ctx.answerOpenNeeds();
    if (items[idx].item !== idle) continue;
    // Without its healing cut, this one is a weaker Lord Dominik's Regard.
    const options = idle === 'Mortal Reminder' ? ["Lord Dominik's Regard"] : findUsefulItems(ctx);
    for (const name of options.filter(n => idx !== 2 || n !== 'Guardian Angel')) {
      const isTwice = (test) => test(name) && items.some((x, i) => i !== idx && test(x.item));
      // Critical strike pays off only in a build that already has it.
      if (isCritItemName(name) && !b.core.some(isCritItemName)) continue;
      if (items.some(x => x.item === name) || isTwice(isWrfAntiHeal) || isTwice(isWrfAntiShield)) continue;
      const conflict = findWrfExclusiveConflictIdx(name, items.map(x => x.item));
      if (conflict !== -1 && conflict !== idx) continue;
      const { status } = placeCounterItem(name, `Hardly anyone in this team calls for ${idle}.`, [idx]);
      if (status !== 'swapped') continue;
      notes.push(`Not needed vs this team: Swapped ${idle} → ${name} (Slot #${idx + 1}).`);
      break;
    }
    if (items[idx].item === idle) items[idx].locked = locked;
  }
}
