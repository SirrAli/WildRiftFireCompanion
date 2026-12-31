// Two magic damage dealers are an ordinary team.
const CLEAR_MAGIC_DAMAGE = 3;
const CC_ITEMS = new Set(['Mercurial Scimitar', 'Edge of Night', "Banshee's Veil", "Mikael's Blessing", "Amaranth's Twinguard"]);
const BURST_ITEMS = new Set([
  'Guardian Angel', "Zhonya's Hourglass", "Banshee's Veil", 'Immortal Shieldbow', "Sterak's Gage", "Death's Dance",
  'Locket of the Iron Solari', 'Gargoyle Stoneplate', 'Edge of Night', "Knight's Vow"
]);
const ARMOR_STAT = /\+\d+ Armor(?!\s*Pen)/i;
const MAGIC_RESIST_STAT = /\+\d+ (MR|Magic Resist)/i;

/** What else answers a need when its own stage found no slot or spent it on another need. */
const ANSWERS_LEFT = {
  healing: {
    isAnswer: isWrfAntiHeal,
    items: {
      ADC: ['Mortal Reminder'], AD_MELEE: ['Mortal Reminder'], AP: ['Morellonomicon'], ENCHANTER: ['Morellonomicon'], TANK: ['Thornmail']
    },
    reason: '50% Grievous Wounds vs Healing.'
  },
  shields: {
    isAnswer: isWrfAntiShield,
    items: { ADC: ["Serpent's Fang"], AD_MELEE: ["Serpent's Fang"], AP: ["Oceanid's Trident"], ENCHANTER: ["Oceanid's Trident"] },
    reason: 'Cuts enemy shields.'
  },
  cc: {
    isAnswer: (name, stats) => CC_ITEMS.has(name) || /Tenacity/i.test(stats),
    items: {
      ADC: ['Mercurial Scimitar'], AD_MELEE: ["Sterak's Gage", 'Mercurial Scimitar', 'Edge of Night'], AP: ["Banshee's Veil"],
      ENCHANTER: ["Mikael's Blessing", "Banshee's Veil"], TANK: ["Amaranth's Twinguard"]
    },
    reason: 'Answers heavy crowd control.'
  },
  ap: {
    isAnswer: (name, stats) => MAGIC_RESIST_STAT.test(stats),
    items: {
      ADC: ['Maw of Malmortius', "Wit's End"], AD_MELEE: ['Maw of Malmortius', 'Force of Nature'], AP: ["Banshee's Veil"],
      ENCHANTER: ['Locket of the Iron Solari', "Banshee's Veil"], TANK: ['Kaenic Rookern', 'Force of Nature']
    },
    reason: 'Magic resist vs a team with mostly magic damage.'
  },
  burst: {
    isAnswer: (name, stats) => BURST_ITEMS.has(name) || ARMOR_STAT.test(stats) || MAGIC_RESIST_STAT.test(stats),
    items: {
      ADC: ['Guardian Angel'], AD_MELEE: ["Death's Dance", 'Guardian Angel'], AP: ["Zhonya's Hourglass", "Banshee's Veil"],
      ENCHANTER: ['Locket of the Iron Solari', "Knight's Vow"], TANK: ['Gargoyle Stoneplate', "Amaranth's Twinguard"]
    },
    reason: 'Survives burst and dive.'
  },
  tanks: {
    isAnswer: (name) => ARMOR_PEN_PCT_ITEMS.has(name) || MAGIC_PEN_PCT_ITEMS.has(name)
      || ['Black Cleaver', 'Divine Sunderer', 'Blade of the Ruined King', "Liandry's Torment"].includes(name),
    items: {
      ADC: ["Lord Dominik's Regard", 'Blade of the Ruined King'], AD_MELEE: ['Black Cleaver', "Lord Dominik's Regard"],
      AP: ['Void Staff', "Liandry's Torment"]
    },
    reason: 'Damage against heavy tanks.'
  },
  crit: {
    isAnswer: (name, stats) => ARMOR_STAT.test(stats),
    items: { ENCHANTER: ["Knight's Vow", 'Locket of the Iron Solari'], TANK: ["Randuin's Omen", 'Frozen Heart'] },
    reason: 'Armor vs critical strikes.'
  }
};
const NEED_LABELS = { healing: 'Healing', shields: 'Shields', cc: 'Hard CC', ap: 'Heavy AP', burst: 'Burst/Dive', tanks: 'Heavy Tanks', crit: 'Heavy Crit' };

/** Gives a need that is still open one of the class's other items, if a slot is free for it. */
function answerIfOpen(ctx, need) {
  const { items, spellsObj, group, isCritMeleeBuild, answerThreat, placeCounterItem, notes } = ctx;
  if (need === 'cc' && spellsObj.some(s => s.name === 'Cleanse')) return;
  const { isAnswer, items: byClass, reason } = ANSWERS_LEFT[need];
  const answer = items.find(x => isAnswer(x.item, ITEMS_BY_NAME[x.item]?.stats || ''));
  if (answer) {
    answer.locked = true;
    return;
  }
  const names = ctx.onHitPreset && need === 'healing' ? [ON_HIT_ANTI_HEAL] : byClass[group] || [];
  const picks = names.map(name => ({ item: name, reason: GUIDE_SWAP_REASONS[name] || reason, order: [4, 3, 2] }));
  if (picks.length) picks.unshift(answerThreat(need, names[0], picks[0].reason, picks[0].order));
  for (const pick of picks) {
    const placed = placeCounterItem(pick.item, pick.reason, pick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (placed.status !== 'swapped') continue;
    notes.push(`vs ${NEED_LABELS[need]}: Swapped ${placed.oldItem} → ${pick.item} (Slot #${placed.idx + 1}).`);
    return;
  }
}

/**
 * Answers the enemy team, the need with the most enemies behind it first, because the build has room
 * for two counter items. A fed enemy counts twice, and what the player marked comes before everything
 * else. On a tie the order below stays.
 */
function answerNeeds(ctx) {
  const { threatSet, draftCtx, group } = ctx;
  const enemies = (draftCtx?.enemies || []).filter(Boolean);
  const hasTag = (tag) => (e) => (e.tags || []).includes(tag);
  const size = (need, causedBy) => {
    if (!threatSet.has(need)) return 0;
    const behind = enemies.filter(causedBy);
    const fed = behind.filter(e => draftCtx?.fedEnemies?.has(e.name));
    return behind.length + fed.length + (draftCtx?.manualThreats?.has(need) ? 10 : 0);
  };
  const sizes = {
    healing: size('healing', healsInFights),
    shields: size('shields', shieldsInFights),
    cc: threatSet.has('cc') ? sumLockdown(enemies, draftCtx?.fedEnemies) + (draftCtx?.manualThreats?.has('cc') ? 10 : 0) : 0,
    ap: size('ap', hasTag('ap')),
    burst: size('burst', divesOrBursts),
    tanks: size('tanks', hasTag('tanks')),
    crit: size('crit', isCritEnemyChamp)
  };
  // Lockdown, magic damage and burst share one stage, which answers one of them with its item.
  const main = threatSet.has('cc') ? 'cc' : 'ap';
  const active = Object.keys(sizes)
    .filter(need => sizes[need] > 0 && ANSWERS_LEFT[need].items[group])
    .filter(need => need !== 'ap' || sizes.ap >= CLEAR_MAGIC_DAMAGE);
  // Cutting shields saves nobody, so a carry who is dived survives first.
  const isDivedCarry = (group === 'ADC' || group === 'AP') && sizes.burst > 0 && !draftCtx?.manualThreats?.has('shields');
  const rank = (need) => (need === 'shields' && isDivedCarry ? Math.min(sizes.shields, sizes.burst - 0.5) : sizes[need]);
  /** How many enemies an item of the build helps against, so the one that helps least makes room. */
  ctx.usefulness = (name) => (isIdleItem(ctx, name) ? -1 : Math.max(0, ...active
    .filter(need => ANSWERS_LEFT[need].isAnswer(name, ITEMS_BY_NAME[name]?.stats || ''))
    .map(rank)));
  ctx.runeNeeds = countRuneNeeds(ctx, sizes);
  // The spell comes first, because Cleanse can spare the build an item.
  const spellNote = chooseSpell(ctx, sizes);
  const isCcCovered = main === 'cc' && sizes.burst > 0 && ctx.spellsObj.some(s => s.name === 'Cleanse');
  ctx.isBurstLarger = isCcCovered || sizes.burst >= sizes[main];
  const stages = [
    [counterHealing, sizes.healing],
    // The penetration a build already has gives way only to a larger need.
    [lockPenVsTanks, sizes.tanks],
    [counterCrit, sizes.crit],
    [counterCcAndBurst, isCcCovered ? sizes.burst : Math.max(sizes[main], sizes.burst)],
    [counterTanks, sizes.tanks]
  ];
  if (group === 'ADC') stages.push([counterShieldsAsMarksman, rank('shields')]);
  else stages.splice(2, 0, [counterShields, rank('shields')]);
  const open = active.map(need => [() => answerIfOpen(ctx, need), rank(need)]);
  ctx.answerOpenNeeds = () => [...active].sort((a, z) => rank(z) - rank(a))
    .filter(need => !ctx.items.some(x => ANSWERS_LEFT[need].isAnswer(x.item, ITEMS_BY_NAME[x.item]?.stats || '')))
    .forEach(need => answerIfOpen(ctx, need));
  // Healing takes the single flex slot whenever it is an active threat.
  if (ctx.onHitPreset && threatSet.has('healing')) counterHealing(ctx);
  [...stages.filter(([fn]) => !ctx.onHitPreset || fn !== counterHealing), ...open].sort((a, z) => z[1] - a[1]).forEach(([answer]) => answer(ctx));
  if (spellNote) ctx.notes.push(spellNote);
  ctx.notes.push(...chooseRunes(ctx));
  addMoreVsTanks(ctx);
  buyReviveLate(ctx);
}

/** Guardian Angel that ended up third changes places with a later item. */
function buyReviveLate({ items, b, findBetterThird }) {
  if (items[2]?.item !== 'Guardian Angel' || b.core[2] === 'Guardian Angel') return;
  const later = findBetterThird();
  if (later === -1) return;
  const [third, other] = [items[2], items[later]];
  const move = (from, to) => ({ ...from, origItem: to.origItem, swapped: from.item !== to.origItem });
  items[2] = move(other, third);
  items[later] = move(third, other);
}
