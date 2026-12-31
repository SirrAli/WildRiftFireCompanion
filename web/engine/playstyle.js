// Opt-in Dragon-lane personalization. Preferences are heuristic weights, not win-rate estimates.
// The original counter pipeline remains authoritative for matchup needs and custom loadouts.
const DEFAULT_ADC_PLAYSTYLE = Object.freeze({
  enabled: false, attackSpeed: 95, kiting: 90, sustainedDps: 85, survivability: 70,
  requireLifesteal: true, preferBlade: true, fightStyle: 'auto', legendRune: 'alacrity', preserveCounterItems: true
});
const PLAYSTYLE_KEY = 'wrf_adc_playstyle_v1';
const PLAYSTYLE_WEIGHTS = ['attackSpeed', 'kiting', 'sustainedDps', 'survivability'];
const PLAYSTYLE_AS_EXCEPTIONS = new Set(['Jhin', 'Samira', 'Nilah', 'Ezreal', 'Smolder', 'Senna']);
const PROFILE_CHAMPION_ITEMS = {
  Jinx: ["Runaan's Hurricane"], Twitch: ["Runaan's Hurricane"], Zeri: ["Runaan's Hurricane"],
  Senna: ['Rapid Firecannon', 'Hexoptics C44'], Smolder: ['Spear of Shojin'], Ezreal: ['Trinity Force'],
  "Kai'Sa": ["Guinsoo's Rageblade"]
};
const PROFILE_CORE_ITEMS = new Set(['Infinity Edge', "Guinsoo's Rageblade", 'Kraken Slayer', 'Muramana',
  'Manamune', 'Terminus', 'Essence Reaver', 'Navori Quickblades', 'Yun Tal Wildarrows']);

// Match the current build first: a guide sync can turn a usual On-Hit ADC into a Crit carry.
// The factors tune the same saved preferences. They are heuristics, not game stats.
const ADC_STYLES = {
  hit: {
    label: 'On-Hit', focus: 'Prioritize repeated hits and Blade of the Ruined King for sustain.',
    speed: 1, crit: 0, onHit: 0.45, ad: 1, haste: 0,
    protect: ["Guinsoo's Rageblade", 'Kraken Slayer', 'Blade of the Ruined King', 'Terminus']
  },
  speed: {
    label: 'Attack Speed + Crit', focus: 'Favor attack speed and movement while retaining the Crit core.',
    speed: 1, crit: 0.5, onHit: 0, ad: 1, haste: 0, protect: []
  },
  ability: {
    label: 'Crit + Ability Synergy', focus: 'Keep ability resets, haste and Crit together.',
    speed: 0.75, crit: 0.5, onHit: 0, ad: 1, haste: 0.35,
    protect: ['Navori Quickblades', 'Essence Reaver']
  },
  damage: {
    label: 'AD + Crit', focus: 'Keep hard hits and Crit ahead of extra attack speed.',
    speed: 0.45, crit: 0.5, onHit: 0, ad: 1.35, haste: 0,
    protect: ['Hexoptics C44', 'The Collector']
  },
  caster: {
    label: 'Caster ADC', focus: 'Keep mana, Spellblade and cooldown tools. Use the standard Legend rune.',
    speed: 0, crit: 0, onHit: 0, ad: 1, haste: 0.6,
    protect: ['Muramana', 'Manamune', 'Trinity Force', 'Spear of Shojin']
  }
};
const ADC_CRIT_FAMILY = new Map([
  ...['Ashe', 'Jinx', 'Tristana', 'Yunara', 'Zeri'].map(name => [name, 'speed']),
  ...['Xayah', 'Sivir', 'Lucian'].map(name => [name, 'ability']),
  ...['Caitlyn', 'Miss Fortune'].map(name => [name, 'damage'])
]);

function adcStyleFor(champ, archetype) {
  if (archetype === 'On-Hit') return ADC_STYLES.hit;
  if (archetype === 'Caster') return ADC_STYLES.caster;
  const family = ADC_CRIT_FAMILY.get(champ.name);
  if (family) return ADC_STYLES[family];
  return { ...ADC_STYLES.speed, label: 'Standard ADC', focus: 'Follow the current champion build and matchup requirements.' };
}

function profileDefensive(name) {
  return BURST_ITEMS.has(name) || CC_ITEMS.has(name) || LIFELINE_ITEMS.has(name)
    || ITEMS_BY_NAME[name]?.category === 'Defense' || profileStat(name, 'Armor(?! *Pen)') > 0
    || profileStat(name, 'MR') > 0;
}
function profileHaste(name) {
  const haste = profileStat(name, 'AH');
  // Reset and cooldown effects are a preference signal, never added to displayed ability haste.
  return Math.min(1, haste / 25 + (ITEMS_BY_NAME[name]?.tags?.includes('CDR') ? 1 : 0));
}

function profileFits(style, old, name, needLs, isCrit) {
  if (style === ADC_STYLES.caster) {
    return needLs && !SPELLBLADE_ITEMS.has(old) && profileHaste(name) >= profileHaste(old);
  }
  if (style === ADC_STYLES.damage && profileStat(name, 'AD') < profileStat(old, 'AD')) return false;
  if (style === ADC_STYLES.ability && profileHaste(name) < profileHaste(old)) return false;
  if (needLs) return true;
  if (style === ADC_STYLES.hit) return ITEMS_BY_NAME[name]?.tags?.includes('ONHIT');
  return isCrit(name) && (!isCrit(old) || profileStat(name, 'AS', true) >= profileStat(old, 'AS', true));
}

function normalizeAdcPlaystyle(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const p = { ...DEFAULT_ADC_PLAYSTYLE };
  for (const key of PLAYSTYLE_WEIGHTS) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) p[key] = Math.round(Math.max(0, Math.min(100, input[key])));
  }
  if (typeof input.enabled === 'boolean') p.enabled = input.enabled;
  if (typeof input.requireLifesteal === 'boolean') p.requireLifesteal = input.requireLifesteal;
  if (typeof input.preferBlade === 'boolean') p.preferBlade = input.preferBlade;
  if (['auto','duel','team','range'].includes(input.fightStyle)) p.fightStyle = input.fightStyle;
  if (['alacrity', 'auto'].includes(input.legendRune)) p.legendRune = input.legendRune;
  // Counter protection is a safety invariant, not an opt-out.
  return p;
}

function canPersonalizeLane(champ, lane, counter = false) {
  if (!champ || lane !== 'Dragon') return false;
  const role = lane === champ.lanes[0] ? 'primary' : lane;
  return profileEligible(champ, (counter ? getRecommendedBuild : getBaseBuild)(champ, role, lane), lane, {enabled:true});
}

function profileEligible(champ, b, lane, profile) {
  return Boolean(profile?.enabled && lane === 'Dragon' && !b.isCustom &&
    inferEffectiveBuildProfile(champ, b, lane).group === 'ADC');
}

function profileItemHasLifesteal(name) {
  // Use the stat, not a generic healing/sustain tag (Omnivamp, shields and regeneration differ).
  return profileStat(name, '(?:Lifesteal|Life Steal|LS)', true) > 0;
}

function profileStat(name, stat, percent = false) {
  const match = (ITEMS_BY_NAME[name]?.stats || '').match(new RegExp('\\+(\\d+(?:\\.\\d+)?)' + (percent ? '%' : '') + '\\s*' + stat + '\\b', 'i'));
  return match ? Number(match[1]) : 0;
}

function profileItemScore(name, p, champ, style) {
  const item = ITEMS_BY_NAME[name];
  if (!item) return 0;
  const as = PLAYSTYLE_AS_EXCEPTIONS.has(champ.name) ? 0 : profileStat(name, 'AS', true);
  const ms = profileStat(name, 'MS', true);
  const ad = profileStat(name, 'AD');
  const crit = profileStat(name, 'Crit', true) || (item.tags?.includes('CRIT') ? 25 : 0);
  const ls = profileStat(name, '(?:Lifesteal|Life Steal|LS)', true);
  const onhit = item.tags?.includes('ONHIT') ? 1 : 0;
  const slow = /\bslow(?:s|ing)?\b/i.test(item.passive || '') ? 0.15 : 0;
  const defense = Math.min(1, (profileStat(name, 'Armor(?! *Pen)') + profileStat(name, 'MR')) / 60 + profileStat(name, 'HP') / 500 +
    (BURST_ITEMS.has(name) ? 0.35 : 0) + ls / 20);
  // Explicit proxies, capped to avoid one large number dominating unrelated dimensions.
  return p.attackSpeed * style.speed * Math.min(1, as / 50)
    + p.kiting * Math.min(1, ms / 8 + slow + as / 100)
    + p.sustainedDps * Math.min(1, style.ad * ad / 100 + style.crit * crit / 25 + style.onHit * onhit
      + style.haste * profileHaste(name) + style.speed * as / 100)
    + p.survivability * defense;
}

// Only reorder the SAME five items, for On-Hit ADCs whose observed ordered start supports it.
// No unmeasured Kraken/BotRK start, no change to an in-game locked or tank-adaptive strategy.
function choosePersonalizedStart(champ, b, lane, profile, style) {
  if (!profileEligible(champ, b, lane, profile) || PLAYSTYLE_AS_EXCEPTIONS.has(champ.name)
      || style !== ADC_STYLES.hit) return null;
  const rows = champ.measured?.[lane]?.cores || [];
  if (!rows.length) return null;
  const { choices } = trustedChoices(rows);
  const sameOrder = (a, z) => a.length === z.length && a.every((n,i) => n === z[i]);
  const before = choices.find(c => sameOrder(c.names, b.core.slice(0, 3)));
  if (!before || before.weight < CHOICE_MIN_WEIGHT) return null;
  const score = names => names.reduce((s, name, i) => s + (3 - i) * (
    profileItemScore(name, profile, champ, style) + (profile.requireLifesteal && profileItemHasLifesteal(name) ? 85 : 0)), 0);
  const baselineScore = score(before.names);
  const best = choices.filter(c => c.names.length === 3 && new Set(c.names).size === 3 &&
    c.names.every(n => b.core.includes(n)) && c.weight >= CHOICE_MIN_WEIGHT && c.weight >= before.weight * 0.15 &&
    before.trusted - c.trusted <= COUNTER_START_MAX_LOSS && score(c.names) > baselineScore + 1 &&
    before.names.filter(n => ['Kraken Slayer', "Guinsoo's Rageblade", 'Navori Quickblades'].includes(n)).every(n => c.names.includes(n)))
    .sort((a,z) => score(z.names) - score(a.names) || z.trusted - a.trusted)[0];
  if (!best) return null;
  const core = [...best.names, ...b.core.filter(n => !best.names.includes(n))];
  if (core.length !== 5 || new Set(core).size !== 5) return null;
  return {
    build: { ...b, core, source: b.source + ' + playstyle order', measuredNotes: (b.measuredNotes || []).filter(n => !n.startsWith('Items:')) },
    reason: 'Personalized start: ' + best.names.join(' → ') + '. Same five items, measured order within the existing start-loss limit; aggregate data, not a matchup win-rate prediction.'
  };
}

function applyPersonalizedOrder(ctx, profile, style) {
  if (ctx.strategy || ctx.draftCtx?.strategyLock || ctx.items.slice(0,3).some((x,i) => x.item !== ctx.b.core[i])) return null;
  const preferred = choosePersonalizedStart(ctx.champObj, ctx.b, ctx.activeLane, profile, style);
  if (!preferred) return null;
  const items = ctx.items, start = preferred.build.core.slice(0, 3);
  if (!start.every(n => items.some(x => x.item === n))) return null;
  const reordered = [...start.map(n => items.find(x => x.item === n)), ...items.filter(x => !start.includes(x.item))];
  // Compare the actual completed counter build, not just the guide. Never move a locked, swapped,
  // or matchup-critical item, including a tank penetration answer.
  if (items.some((x,i) => x.item !== reordered[i].item && (x.locked || x.swapped || ctx.usefulness?.(x.item) > 0 ||
      [...ctx.threatSet].some(need => ANSWERS_LEFT[need]?.isAnswer(x.item, ITEMS_BY_NAME[x.item]?.stats || ''))))) return null;
  if (items.every((x,i) => x.item === reordered[i].item)) return null;
  items.splice(0, items.length, ...reordered.map((x,i) => x.item === items[i].item ? x : {
    ...x, origItem: items[i].origItem, swapped: x.item !== items[i].origItem, locked: true, reason: preferred.reason
  }));
  // Keep in-game lock compatible with the engine's existing same-five base-core mechanism.
  ctx.b = preferred.build;
  ctx.strategy = preferred.reason;
  ctx.notes.push(preferred.reason);
  return start.join(' → ');
}

// A missing Lifesteal item needs an explanation that matches the actual two flex slots.
function profileSlotProtection(ctx, style, slot) {
  const n = slot.item;
  if (slot.locked || slot.swapped) return 'draft lock';
  if (ARMOR_PEN_PCT_ITEMS.has(n) || MAGIC_PEN_PCT_ITEMS.has(n)) return 'penetration';
  if (profileDefensive(n)) return 'defense';
  if (PROFILE_CORE_ITEMS.has(n) || TEAR_STACK_ITEMS.has(n) || style.protect.includes(n)
      || PROFILE_CHAMPION_ITEMS[ctx.champObj.name]?.includes(n)) return 'core';
  if (ctx.usefulness?.(n) > 0 || [...ctx.threatSet].some(need =>
    ANSWERS_LEFT[need]?.isAnswer(n, ITEMS_BY_NAME[n]?.stats || ''))) return 'matchup';
  return '';
}

// Curated alternatives for recognized openings only. Check the entire proposed build before
// committing any movement. A higher preference never wins over an occupied counter slot.
const ADC_BLADE = 'Blade of the Ruined King';
const ADC_HURRICANE = "Runaan's Hurricane";
const ADC_SECOND = new Map([
  ['Ashe', ADC_HURRICANE], ['Yunara', ADC_HURRICANE], ['Zeri', ADC_HURRICANE],
  ['Xayah', 'Navori Quickblades'], ['Sivir', 'Navori Quickblades']
]);
function bladeFitsProfile(ctx, p, style) {
  if (!p.preferBlade) return false;
  if (style === ADC_STYLES.hit) return true;
  if (p.attackSpeed < 70 || ctx.effArchetype !== 'Crit') return false;
  return ['Ashe', 'Tristana', 'Yunara', 'Jinx'].includes(ctx.champObj.name)
    || (ctx.threatSet.has('tanks') && (style === ADC_STYLES.ability || ctx.champObj.name === 'Zeri'));
}

function profileOpenings(ctx, p, style, before) {
  const hero = ctx.champObj.name;
  const [first, second] = before;
  const preferred = before.slice();
  const fast = p.attackSpeed >= 70 && p.kiting >= 60;
  const yun = 'Yun Tal Wildarrows';
  const bt = 'Bloodthirster';
  const ls = before.find(profileItemHasLifesteal);
  const blade = bladeFitsProfile(ctx, p, style);
  const sustain = blade ? ADC_BLADE : ls || bt;
  const wantsEarly = p.requireLifesteal || blade;
  const plans = [];
  if (hero === 'Ezreal' && style === ADC_STYLES.caster && first === 'Muramana' && second === 'Trinity Force') {
    if (wantsEarly && before[3] === ADC_BLADE && before[2] === "Serylda's Grudge")
      plans.push([first, second, ADC_BLADE, before[2], before[4]]);
    return plans;
  }
  if (ctx.effArchetype !== 'Crit' || !ADC_CRIT_FAMILY.has(hero)) return plans;
  if (fast && second === yun) {
    const flexible = ['Ashe', 'Tristana', 'Yunara'].includes(hero);
    const fight = p.fightStyle === 'auto' && ctx.threatSet.has('poke') ? 'range' : p.fightStyle;
    const option = { duel: 'Phantom Dancer', range: 'Rapid Firecannon', team: ADC_HURRICANE };
    preferred[1] = (flexible && option[fight]) || ADC_SECOND.get(hero) || second;
  } else if (fast && hero === 'Caitlyn' && first === 'The Collector' && second === 'Hexoptics C44') {
    preferred[0] = second;
    preferred[1] = 'Rapid Firecannon';
  }
  if (fast && hero === 'Jinx' && first === 'The Collector' && [yun,'Stormrazor'].includes(second)
      && before.includes(ADC_HURRICANE) && !ls && wantsEarly) {
    const rest = before.slice(2).filter(n => n !== ADC_HURRICANE);
    for (const item of new Set([sustain, bt])) plans.push([second, ADC_HURRICANE, item, ...rest]);
  }
  for (const item of new Set([sustain, ls])) {
    // Move only ordinary penetration or IE behind sustain. Keep the relative order of
    // everything else, including a locked fourth slot when the fifth can trade directly.
    if (wantsEarly && [bt, ADC_BLADE].includes(ls) && before.indexOf(ls) > 2
        && ["Lord Dominik's Regard", 'Infinity Edge'].includes(before[2])) {
      for (const base of [preferred, before]) {
        const index = base.indexOf(ls);
        const tail = base.slice(2).filter(n => n !== ls);
        plans.push([...base.slice(0,2), item, ...tail]);
        const swapped = base.slice();
        swapped[index] = base[2];
        swapped[2] = item;
        plans.push(swapped);
      }
    }
  }
  // When both late slots are needed, trade only a flexible speed item for sustain.
  if (!ls && wantsEarly && second === yun && ['Ashe','Tristana','Yunara'].includes(hero)) {
    plans.push([first, sustain, ...before.slice(2)]);
  }
  if (!ls && wantsEarly && hero === 'Yunara' && second === ADC_HURRICANE && before[3] === yun) {
    plans.push([first, second, sustain, before[2], before[4]]);
  }
  if (!ls && p.requireLifesteal && hero === 'Caitlyn' && first === yun && second === 'Hexoptics C44'
      && before[3] === 'The Collector') plans.push([first, second, bt, before[2], before[4]]);
  if (blade && ls === bt) plans.push(preferred.map(n => n === bt ? ADC_BLADE : n));
  plans.push(preferred);
  return plans;
}

function applyProfileOpening(ctx, p, style) {
  const {items, b, threatSet, champObj} = ctx;
  const lock = ctx.draftCtx?.strategyLock;
  if (items.length !== 5 || ((lock || ctx.strategy) && !ctx.lockedProfileOpening)) return null;
  const before = items.map(x => x.item);
  const plans = profileOpenings(ctx, p, style, before);
  if (!plans.length) return null;
  const fixed = items.map(x => x.locked || x.swapped || profileDefensive(x.item) || ctx.usefulness?.(x.item) > 0
    || [...threatSet].some(need => ANSWERS_LEFT[need]?.isAnswer(x.item, ITEMS_BY_NAME[x.item]?.stats || '')));
  const floor = Math.min(ctx.minCritFloor, before.filter(ctx.isCritItem).length);
  for (const after of plans) {
    if (after.length !== 5 || new Set(after).size !== 5 || after.every((n,i) => n === before[i])) continue;
    if (ctx.lockedProfileOpening && ctx.lockedProfileOpening.some((n,i) => n !== after[i])) continue;
    if (fixed.some((keep,i) => keep && before[i] !== after[i])) continue;
    if (after.filter(n => !b.core.includes(n)).length > MAX_COUNTER_ITEMS || after.filter(ctx.isCritItem).length < floor) continue;
    if (after.some((n,i) => !ITEMS_BY_NAME[n] || DB?.blacklist?.items?.includes(n) || (!before.includes(n) && isIdleItem(ctx,n))
        || findWrfExclusiveConflict(n, after, i, {includeAntiTags:true}))) continue;
    if (before.some(profileItemHasLifesteal) && !after.some(profileItemHasLifesteal)) continue;
    const start = after.slice(0,3);
    const loss = measuredLoss(ctx.measuredStarts, before.slice(0,3), start);
    if (loss !== null && loss > COUNTER_START_MAX_LOSS) continue;
    const reason = 'Personalized opening for ' + champObj.name + ' · ' + start.join(' → ')
      + (loss === null ? ' (preference, no matched data)' : ' (within measured start limit)');
    items.forEach((slot,i) => {
      if (slot.item !== after[i]) items[i] = {...slot, item:after[i], locked:true, swapped:after[i] !== slot.origItem, reason};
    });
    if (b.measuredNotes) ctx.b = {...b, measuredNotes:b.measuredNotes.filter(n => !n.startsWith('Items:'))};
    return {start, reason};
  }
  return null;
}

function personalizeCounterBuild(ctx) {
  const p = normalizeAdcPlaystyle(ctx.draftCtx?.playstyle);
  const { champObj, activeLane, items, notes, effArchetype, group } = ctx;
  let b = ctx.b;
  if (!profileEligible(champObj, b, activeLane, p) || group !== 'ADC') return;
  const changes = [], tradeoffs = [];
  const style = adcStyleFor(champObj, effArchetype);
  const order = applyPersonalizedOrder(ctx, p, style);
  const opening = !order && applyProfileOpening(ctx, p, style);
  if (opening) changes.push(opening.reason);
  b = ctx.b;
  if (order) changes.push('Measured start: ' + order);
  const asException = style === ADC_STYLES.caster || PLAYSTYLE_AS_EXCEPTIONS.has(champObj.name);
  const hasLs = () => items.some(x => profileItemHasLifesteal(x.item));
  const needLs = p.requireLifesteal && !hasLs();
  const guide = getBaseDefaultBuild(champObj, activeLane, activeLane);
  const rows = champObj.measured?.[activeLane]?.cores || [];
  const merged = rows.length ? mergeCoreOrders(rows) : [];
  const observed = new Set(merged.length ? trustedChoices(merged).choices
    .filter(c => c.weight >= CHOICE_MIN_WEIGHT && c.names.filter(n => b.core.includes(n)).length >= 2 &&
      measuredLoss(merged, b.core.slice(0, 3), c.names) <= COUNTER_START_MAX_LOSS)
    .flatMap(c => c.names) : []);
  const known = new Set([...(guide?.core || []), ...b.core, ...observed]);
  // For required sustain only, a conventional archetype-compatible fallback is allowed in a late slot.
  // Never introduce an unverified attack-speed item to an unrelated champion/build.
  const preferEarlyBlade = bladeFitsProfile(ctx, p, style);
  const sustainPool = preferEarlyBlade ? ['Blade of the Ruined King', 'Bloodthirster']
    : style === ADC_STYLES.caster ? [] : ['Bloodthirster'];
  const candidates = new Set([...known, ...(needLs ? sustainPool : [])]);
  const banned = new Set(DB?.blacklist?.items || []);
  const beforeNames = items.map(x => x.item);
  const critCount = names => names.filter(ctx.isCritItem).length;
  const counterCount = names => names.filter(n => !b.core.includes(n) && !SUPPORT_STARTER_ITEMS.has(n)).length;
  const protectedSlots = items.map(slot => profileSlotProtection(ctx, style, slot));
  const choices = [];
  for (const name of opening && !needLs ? [] : candidates) {
    const meta = ITEMS_BY_NAME[name];
    if (!meta || banned.has(name) || beforeNames.includes(name) || SUPPORT_STARTER_ITEMS.has(name)
        || meta.category === 'Boots' || isWrfActiveItem(name) || isIdleItem(ctx, name)) continue;
    if (needLs && !profileItemHasLifesteal(name)) continue;
    if (!needLs && profileItemHasLifesteal(name) && hasLs()) continue;
    // Do not introduce new on-hit/crit build identities without champion-specific evidence.
    if (name === ADC_BLADE && !preferEarlyBlade && !known.has(name)) continue;
    for (const idx of [4, 3]) {
      const old = items[idx];
      if (!old || protectedSlots[idx]) continue;
      if (!profileFits(style, old.item, name, needLs, ctx.isCritItem)) continue;
      if (p.requireLifesteal && hasLs() && profileItemHasLifesteal(old.item) && !profileItemHasLifesteal(name)) continue;
      const after = beforeNames.map((n,i) => i === idx ? name : n);
      if (counterCount(after) > MAX_COUNTER_ITEMS || critCount(after) < Math.min(ctx.minCritFloor, critCount(beforeNames))
          || after.some((n,i) => findWrfExclusiveConflict(n, after, i, { includeAntiTags: true }))) continue;
      const delta = profileItemScore(name, p, champObj, style) - profileItemScore(old.item, p, champObj, style);
      const speedGain = profileStat(name, 'AS', true) > profileStat(old.item, 'AS', true);
      const abilityGain = style === ADC_STYLES.ability && profileHaste(name) > profileHaste(old.item);
      if (!needLs && (asException || delta <= 10 || !known.has(name) || !(speedGain || abilityGain))) continue;
      choices.push({ name, idx, delta, known: known.has(name) });
    }
  }
  // Within the available, legal sustain options, favor BotRK for the On-Hit family.
  const preferBlade = choice => Number(needLs && preferEarlyBlade && choice.name === ADC_BLADE);
  const best = choices.sort((a,z) => preferBlade(z) - preferBlade(a) || Number(z.known) - Number(a.known)
    || z.delta - a.delta || z.idx - a.idx)[0];
  if (best) {
    const old = items[best.idx];
    const reason = (needLs ? 'Playstyle: required Lifesteal item.' : 'Playstyle: better weighted stat fit.') +
      (best.known ? ' Champion guide/observed item; full-build win rate not measured.' : ' Archetype sustain fallback; not a measured recommendation.') +
      ' Protected first three items and counter slots.';
    items[best.idx] = { ...old, item: best.name, swapped: best.name !== old.origItem, locked: true, reason };
    changes.push(old.item + ' → ' + best.name + ' (#' + (best.idx + 1) + ')');
  }
  if (p.requireLifesteal && !hasLs()) {
    const kept = items.slice(3).map((slot, i) =>
      slot.item + ' (' + (protectedSlots[i + 3] || 'no compatible swap') + ')');
    tradeoffs.push('No safe Lifesteal item slot. Kept ' + kept.join(' and ') + '.');
  }
  if (p.preferBlade && hasLs() && !items.slice(0,3).some(x => x.item === ADC_BLADE)) {
    const pos = items.findIndex(x => x.item === ADC_BLADE);
    if (pos >= 3) tradeoffs.push('Blade stays at #' + (pos + 1) + ' to preserve the current core or counter order.');
    else if (p.requireLifesteal) tradeoffs.push('Kept ' + items.find(x => profileItemHasLifesteal(x.item)).item
      + ' for sustain to preserve champion fit or protected slots.');
  }
  const allRunes = () => [...ctx.primaryRunesObj, ctx.secondaryRuneObj];
  const desired = p.legendRune === 'alacrity' ? 'Legend: Alacrity' : null;
  if (desired && !allRunes().some(r => r.name === desired)) {
    const from = 'Legend: Bloodline';
    const slot = allRunes().find(r => r.name === from);
    if (asException) tradeoffs.push('Kept the standard rune for ' + champObj.name + ' under the conservative champion preset.');
    else if (p.requireLifesteal && !hasLs() && slot) tradeoffs.push('Kept Bloodline for sustain.');
    else if (!slot || slot.locked) tradeoffs.push('Preferred Legend rune cannot replace a non-Legend or locked counter rune.');
    else {
      // Use the existing slot legality + measured loss guard; never rewrite a defensive secondary rune.
      const result = ctx.applyCounterRune(desired, 'Playstyle preference: ' + desired + '; existing core/counter protection applies.', { fromProfile: true });
      if (result.status === 'swapped') {
        changes.push(from + ' → ' + desired);
        for (let i = 0; i < notes.length; i++) notes[i] = notes[i].replace('; Rune: Legend: Bloodline active', '');
        if (ctx.b.measuredNotes) ctx.b = { ...ctx.b, measuredNotes: ctx.b.measuredNotes.filter(n => !n.startsWith('Runes:')) };
      }
      else tradeoffs.push('Preferred Legend rune held back by existing measured-loss or rune-slot guard.');
    }
  }
  ctx.playstyle = { enabled: true, opening: opening?.start || null, family: style.label, focus: style.focus, changes, tradeoffs };
  if (changes.length) notes.push('Personalized Counter: ' + changes.join('; ') + '.');
  notes.push(...tradeoffs.map(s => 'Playstyle: ' + s));
}

function finalizeAdcPlaystyle(ctx) {
  if (!ctx.playstyle) return;
  ctx.playstyle.lifestealItems = ctx.items.filter(x => profileItemHasLifesteal(x.item)).map(x => x.item);
  ctx.playstyle.legendRune = [...ctx.primaryRunesObj, ctx.secondaryRuneObj].map(r => r.name).find(n => n?.startsWith('Legend:')) || null;
}
