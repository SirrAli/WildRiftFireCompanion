/**
 * The champion's build adapted to the enemy threats and, with draftCtx, to the exact draft.
 * Every stage reads and changes the same ctx. The order matters: a slot changed by one stage is
 * locked for the next ones, so what comes first wins.
 */
function applyThreatsToBuild(champObj, threatSet, roleKey = 'primary', draftCtx = null) {
  const ctx = startCounterBuild(champObj, threatSet, roleKey, draftCtx);
  addSwapTools(ctx);
  counterHealing(ctx);
  lockPenVsTanks(ctx);
  const shieldsLater = shieldsCanWait(ctx);
  if (!shieldsLater) counterShields(ctx);
  counterCrit(ctx);
  readEnemyDamage(ctx);
  counterCcAndBurst(ctx);
  chooseBoots(ctx);
  counterTanks(ctx);
  if (shieldsLater) counterShields(ctx);
  counterShieldsAsMarksman(ctx);
  addSustain(ctx);
  adaptToDraft(ctx);
  keepAttackSpeed(ctx);
  describeSustain(ctx);
  removeDuplicateUniques(ctx);
  explainHeldBack(ctx);
  suggestSpares(ctx);

  const {
    champObj: champ, activeLane, runeSwaps, b, notes, keystone, primaryRunes, primaryRunesObj, secondaryRune, secondaryRuneObj,
    runeSwapped, spellsObj, spellSwapped, effArchetype, group, spareItems
  } = ctx;
  const runeSwapLabel = runeSwaps.length ? `${runeSwaps.length} RUNE SWAP${runeSwaps.length > 1 ? 'S' : ''}` : '';
  const items = explainItems(ctx.items, champ, b, activeLane);
  const bootWhy = explainBoots(champ, b, activeLane, ctx.bootSwapped, ctx.bootReason);
  const runeWhy = explainRunes(champ, b, activeLane, [keystone, ...primaryRunesObj.map(r => r.name), secondaryRuneObj.name], runeSwapped);
  if (b.measuredNotes) notes.push(...b.measuredNotes);
  const summary = notes.length ? notes[0] : `Verified Patch ${DB.patch} core build (${b.source}).`;
  return {
    // The build before any counter, which the reasons compare with.
    activeBuildObj: b,
    items, bootT2: ctx.bootT2, bootT3: ctx.bootT3, bootSwapped: ctx.bootSwapped, bootReason: ctx.bootReason,
    bootWhy, runeWhy, buildConfidence: rateBuild(items, bootWhy, runeWhy), measuredNotes: [...(b.measuredNotes || []), ...ctx.startNotes],
    keystone, primaryRunes, primaryRunesObj, secondaryRune, secondaryRuneObj,
    runeSwapped, runeSwaps, runeSwapLabel,
    spellsObj, spellSwapped,
    duoSynergyInfo: ctx.duoSynergyInfo,
    effectiveArchetype: effArchetype, effectiveGroup: group,
    spareItems,
    sustainText: ctx.sustainText, notes, summary
  };
}
