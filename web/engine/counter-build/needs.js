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
  const f=ctx.flexThreatEvidence;
  const names = ctx.onHitPreset && need === 'healing' ? [ON_HIT_ANTI_HEAL]
    : need==='ap'&&witsFits(ctx)&&!f.decisiveMagicBurst ? [ON_HIT_FLEX,'Maw of Malmortius']
    : byClass[group] || [];
  const picks = names.map(name => ({ item: name, reason: GUIDE_SWAP_REASONS[name] || reason, order: [4, 3, 2] }));
  if (picks.length) picks.unshift(answerThreat(need, names[0], picks[0].reason, picks[0].order));
  for (const pick of picks) {
    const placed = placeCounterItem(pick.item, pick.reason, pick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (placed.status !== 'swapped') continue;
    notes.push(`vs ${NEED_LABELS[need]}: Swapped ${placed.oldItem} → ${pick.item} (Slot #${placed.idx + 1}).`);
    return;
  }
}

/** On-Hit's fifth slot is an offensive item that already answers magic damage and CC.
 * Only replace it when a concrete threat warrants trading away its AS/on-hit damage.
 * Counts are a conservative draft heuristic, not measured matchup win rates.
 */
function flexThreatEvidence(ctx) {
  const {draftEnemyList:enemies, draftCtx} = ctx;
  const fed = e => Boolean(draftCtx?.fedEnemies?.has(e.name));
  const support = draftCtx?.enemySlots?.[ENEMY_SLOT_LANES.indexOf('Support')]?.name;
  const isSupport = e => draftCtx?.enemySlots ? e.name === support : SUPPORT_ARCHETYPES.has(e.archetype);
  const damaging = enemies.filter(e => !isSupport(e) || fed(e));
  const damage = e => damageWeights(e,{isSupport:isSupport(e),isFed:fed(e)});
  // A player-marked carry is direct in-game evidence, not just another pregame draft tag.
  // Three points make one fed burst source outrank two ordinary burst sources.
  // Ties prefer the side with more marked burst sources; otherwise keep the original draft tie-break.
  const weight = es => es.reduce((n,e)=>n+(fed(e)?3:1),0);
  // Brand's stacked Blaze detonation and bouncing ultimate can create decisive combo burst when fed.
  // Do not treat every fed AP mage / sustained DPS champion as a burst assassin.
  const fedComboBurst = e => fed(e) && e.name === 'Brand';
  const magicBurst = damaging.filter(e => damage(e).magic >= 0.75 && (divesOrBursts(e) || fedComboBurst(e)));
  const physicalBurst = damaging.filter(e => damage(e).physical >= 0.75 && divesOrBursts(e));
  const magic = weight(magicBurst), physical = weight(physicalBurst);
  const fedMagicBurst = magicBurst.filter(fed).length, fedPhysicalBurst = physicalBurst.filter(fed).length;
  const magicLeads = magic > physical || (magic === physical && fedMagicBurst > fedPhysicalBurst);
  const decisiveMagicBurst = magic >= 2 && magicLeads;
  const decisivePhysicalBurst = physical >= 2 && !magicLeads;
  const crit = damaging.filter(isCritEnemyChamp);
  const shielders = enemies.filter(shieldsInFights);
  const shieldKits = enemies.filter(e => (e.tags||[]).includes('shields'));
  const suppressors = enemies.filter(e => SUPPRESSION_CHAMPS.has(e.name));
  return {magicBurst, physicalBurst, magic, physical, fedMagicBurst, fedPhysicalBurst, magicLeads, decisiveMagicBurst, decisivePhysicalBurst, crit, shielders, shieldKits, suppressors, fed,
    magicDamage:damaging.reduce((n,e)=>n+damage(e).magic*(fed(e)?2:1),0),
    physicalDamage:damaging.reduce((n,e)=>n+damage(e).physical*(fed(e)?2:1),0)};
}

function burstSourceNames(sources, fed) {
  return [...sources].sort((a,b)=>Number(fed(b))-Number(fed(a))).map(e=>e.name+(fed(e)?' (FED)':'')).join(', ');
}

function witsFits(ctx) {
  if(ctx.group!=='ADC'&&ctx.group!=='AD_MELEE') return false;
  const core=ctx.b.core;
  return ctx.effArchetype==='On-Hit'||core.includes(ON_HIT_FLEX)||
    core.filter(n=>profileStat(n,'AS',true)>0 || ITEMS_BY_NAME[n]?.tags?.includes('AS')).length>=2;
}
function severeShieldThreat(f) {
  // Predicted shop items alone are not enough to sacrifice a real DPS item.
  return f.shieldKits.length>=3 || (f.shieldKits.length>=2 && f.shielders.length>=4)
    || (f.shieldKits.some(f.fed) && f.shielders.length>=2);
}

/** Wit's End is not an idle MR-only item in any loadout. A genuine counter may
 * still use its slot if needed; routine AP/CC should not erase an on-hit item. */
function canReplaceWitsEnd(ctx,item) {
  const {threatSet:t,draftCtx,items,draftEnemyList:enemies}=ctx;
  const f=ctx.flexThreatEvidence || flexThreatEvidence(ctx);
  const marked=n=>Boolean(draftCtx?.manualThreats?.has(n));
  const has=n=>t.has(n);
  if(isWrfAntiHeal(item)) return has('healing');
  if(isWrfAntiShield(item)) return has('shields')&&(marked('shields')||severeShieldThreat(f));
  if(item==='Maw of Malmortius') return (has('ap')||has('burst'))&&
    (f.decisiveMagicBurst || marked('ap')&&marked('burst'));
  if(item==='Mercurial Scimitar') return has('cc')&&
    (f.suppressors.length>0 || marked('cc') || !enemies.length);
  if(has('tanks') && (ARMOR_PEN_PCT_ITEMS.has(item)||MAGIC_PEN_PCT_ITEMS.has(item)||
      item==='Blade of the Ruined King'||item==='Black Cleaver')) return true;
  if((has('poke')||has('sustain')) && profileItemHasLifesteal(item) &&
      !items.some(s=>profileItemHasLifesteal(s.item))) return true;
  const stats=ITEMS_BY_NAME[item]?.stats||'';
  const defensive=BURST_ITEMS.has(item)||CC_ITEMS.has(item)||ARMOR_STAT.test(stats)||MAGIC_RESIST_STAT.test(stats);
  return defensive&&((has('burst')&&(marked('burst')||!enemies.length||f.physical>=2||f.magic>=2))||
    (has('crit')&&(marked('crit')||!enemies.length||f.crit.length>=3||f.crit.some(f.fed))));
}

function chooseOnHitFlex(ctx) {
  const {threatSet, draftCtx, items, notes, placeCounterItem} = ctx;
  const f = ctx.flexThreatEvidence || flexThreatEvidence(ctx);
  ctx.flexThreatEvidence = f;
  const marked = n => Boolean(draftCtx?.manualThreats?.has(n));
  const has = n => threatSet.has(n);
  const enemies = ctx.draftEnemyList;
  const pick = (name,reason) => {
    const r = placeCounterItem(name,reason,[4]);
    if(r.status==='swapped') {
      notes.push(`On-Hit flex: ${r.oldItem} → ${name} (#5). ${reason}`);
      return true;
    }
    return r.status==='kept';
  };
  if(has('healing')) {
    counterHealing(ctx);
    // Healing retains its priority even when another marked threat exists.
    if(items[4].item===ON_HIT_ANTI_HEAL) return;
  }
  // QSS is a distinct answer to suppression, not a routine substitute for Wit's End.
  if(has('cc') && f.suppressors.length && (marked('cc') || f.suppressors.length>=2 ||
      f.suppressors.some(f.fed) || sumLockdown(enemies,draftCtx?.fedEnemies)>=3)) {
    if(pick('Mercurial Scimitar','Quicksilver for suppression; ordinary Tenacity/Cleanse cannot remove suppression.')) return;
  }
  if(has('shields') && marked('shields') &&
      pick("Serpent's Fang",'Player marked shields as a priority.')) return;

  // Two normal burst sources or one fed source justify a defensive swap.
  // Resolve the same evidence in every stage; do not let a physical-first tie hide a FED threat.
  if((has('ap') || has('burst')) && f.decisiveMagicBurst) {
    if(pick('Maw of Malmortius','Magic Lifeline + MR vs decisive AP burst: '+burstSourceNames(f.magicBurst,f.fed)+'.')) return;
  }
  if(has('burst') && f.decisivePhysicalBurst) {
    if(pick('Guardian Angel','Armor + revive vs decisive physical dive/burst: '+burstSourceNames(f.physicalBurst,f.fed)+'.')) return;
  }
  if(has('burst') && marked('burst') && (!enemies.length || f.physical>0) && !f.magicLeads) {
    if(pick('Guardian Angel','Player marked physical/unspecified burst as a priority.')) return;
  }
  if(has('burst') && marked('burst') && f.magicLeads && f.magic>0) {
    if(pick('Maw of Malmortius','Player marked burst; known magic burst is the larger threat.')) return;
  }
  if(has('crit') && (marked('crit') || (f.physicalDamage>=3 &&
      (f.crit.length>=3 || (f.crit.length>=2 && f.crit.some(f.fed)))))) {
    if(pick('Guardian Angel','Armor + revive vs decisive physical crit carries.')) return;
  }
  if(has('shields') && severeShieldThreat(f)) {
    if(pick("Serpent's Fang",'Multiple or fed shield sources justify trading away the attack speed.')) return;
  }
  // Ordinary AP, CC, tanks, poke and a balanced/uncertain draft keep the preset as requested.
  const reason = has('ap') || has('cc')
    ? "Keep Wit's End: sustained magic defense, Tenacity and On-Hit DPS; no stronger single-slot counter is justified."
    : "Keep Wit's End: attack speed and On-Hit DPS; no decisive counter requires replacing it.";
  items[4].reason = reason;
  notes.push(reason);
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
  const f=ctx.flexThreatEvidence;
  // A regular loadout still balances all its counter slots. A weak magic-burst
  // answer must not take the slot of a larger shield need.
  ctx.preferMagicBurstCounter=f.decisiveMagicBurst&&
    (ctx.onHitPreset||sizes.ap>=sizes.shields||draftCtx?.manualThreats?.has('ap')||draftCtx?.manualThreats?.has('burst'));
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
  if (ctx.onHitPreset) chooseOnHitFlex(ctx);
  else [...stages, ...open].sort((a, z) => z[1] - a[1]).forEach(([answer]) => answer(ctx));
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
