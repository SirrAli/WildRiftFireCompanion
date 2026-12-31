// Opt-in Dragon-lane personalization. Preferences are heuristic weights, not win-rate estimates.
// The original counter pipeline remains authoritative for matchup needs and custom loadouts.
const DEFAULT_ADC_PLAYSTYLE = Object.freeze({
  enabled: false, attackSpeed: 95, kiting: 90, sustainedDps: 85, survivability: 70,
  requireLifesteal: true, legendRune: 'alacrity', preserveCounterItems: true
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

function normalizeAdcPlaystyle(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const p = { ...DEFAULT_ADC_PLAYSTYLE };
  for (const key of PLAYSTYLE_WEIGHTS) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) p[key] = Math.round(Math.max(0, Math.min(100, input[key])));
  }
  if (typeof input.enabled === 'boolean') p.enabled = input.enabled;
  if (typeof input.requireLifesteal === 'boolean') p.requireLifesteal = input.requireLifesteal;
  if (['alacrity', 'auto'].includes(input.legendRune)) p.legendRune = input.legendRune;
  // Counter protection is a safety invariant, not an opt-out.
  return p;
}

function profileEligible(champ, b, lane, profile) {
  return Boolean(profile?.enabled && lane === 'Dragon' && !b.isCustom &&
    inferEffectiveBuildProfile(champ, b, lane).group === 'ADC');
}

function profileItemHasLifesteal(name) {
  // Use the stat, not a generic healing/sustain tag (Omnivamp, shields and regeneration differ).
  return /\+\d+(?:\.\d+)?%\s*(?:Lifesteal|Life Steal|LS)\b/i.test(ITEMS_BY_NAME[name]?.stats || '');
}

function profileStat(name, stat, percent = false) {
  const match = (ITEMS_BY_NAME[name]?.stats || '').match(new RegExp('\\+(\\d+(?:\\.\\d+)?)' + (percent ? '%' : '') + '\\s*' + stat + '\\b', 'i'));
  return match ? Number(match[1]) : 0;
}

function profileItemScore(name, p, champ, archetype) {
  const item = ITEMS_BY_NAME[name];
  if (!item) return 0;
  const as = PLAYSTYLE_AS_EXCEPTIONS.has(champ.name) ? 0 : profileStat(name, 'AS', true);
  const ms = profileStat(name, 'MS', true);
  const ad = profileStat(name, 'AD');
  const crit = profileStat(name, 'Crit', true);
  const ls = profileItemHasLifesteal(name) ? profileStat(name, '(?:Lifesteal|Life Steal|LS)', true) : 0;
  const onhit = item.tags?.includes('ONHIT') ? 1 : 0;
  const slow = /\bslow(?:s|ing)?\b/i.test(item.passive || '') ? 0.15 : 0;
  const defense = Math.min(1, (profileStat(name, 'Armor') + profileStat(name, 'MR')) / 60 + profileStat(name, 'HP') / 500 +
    (BURST_ITEMS.has(name) ? 0.35 : 0) + ls / 20);
  // Explicit proxies, capped to avoid one large number dominating unrelated dimensions.
  return p.attackSpeed * Math.min(1, as / 50)
    + p.kiting * Math.min(1, ms / 8 + slow + as / 100)
    + p.sustainedDps * Math.min(1, ad / 100 + (archetype === 'Crit' ? crit / 50 : 0) + (archetype === 'On-Hit' ? onhit * 0.45 : 0) + as / 100)
    + p.survivability * defense;
}

// Only reorder the SAME five items, for On-Hit ADCs whose observed ordered start supports it.
// No unmeasured Kraken/BotRK start, no change to an in-game locked or tank-adaptive strategy.
function choosePersonalizedStart(champ, b, lane, profile) {
  if (!profileEligible(champ, b, lane, profile) || PLAYSTYLE_AS_EXCEPTIONS.has(champ.name)
      || inferEffectiveBuildProfile(champ, b, lane).archetype !== 'On-Hit') return null;
  const rows = champ.measured?.[lane]?.cores || [];
  if (!rows.length) return null;
  const { choices } = trustedChoices(rows);
  const sameOrder = (a, z) => a.length === z.length && a.every((n,i) => n === z[i]);
  const before = choices.find(c => sameOrder(c.names, b.core.slice(0, 3)));
  if (!before || before.weight < CHOICE_MIN_WEIGHT) return null;
  const score = names => names.reduce((s, name, i) => s + (3 - i) * (
    profileItemScore(name, profile, champ, 'On-Hit') + (profile.requireLifesteal && profileItemHasLifesteal(name) ? 85 : 0)), 0);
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

function applyPersonalizedOrder(ctx, profile) {
  if (ctx.strategy || ctx.draftCtx?.strategyLock || ctx.items.slice(0,3).some((x,i) => x.item !== ctx.b.core[i])) return null;
  const preferred = choosePersonalizedStart(ctx.champObj, ctx.b, ctx.activeLane, profile);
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

function personalizeCounterBuild(ctx) {
  const p = normalizeAdcPlaystyle(ctx.draftCtx?.playstyle);
  const { champObj, activeLane, items, notes, effArchetype, group, threatSet } = ctx;
  let b = ctx.b;
  if (!profileEligible(champObj, b, activeLane, p) || group !== 'ADC') return;
  const changes = [], tradeoffs = [];
  const order = applyPersonalizedOrder(ctx, p);
  b = ctx.b;
  if (order) changes.push('Measured start: ' + order);
  const asException = PLAYSTYLE_AS_EXCEPTIONS.has(champObj.name);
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
  const sustainPool = effArchetype === 'On-Hit' ? ['Blade of the Ruined King', 'Bloodthirster']
    : ['Bloodthirster'];
  const candidates = new Set([...known, ...(needLs ? sustainPool : [])]);
  const banned = new Set(DB?.blacklist?.items || []);
  const beforeNames = items.map(x => x.item);
  const critCount = names => names.filter(ctx.isCritItem).length;
  const counterCount = names => names.filter(n => !b.core.includes(n) && !SUPPORT_STARTER_ITEMS.has(n)).length;
  const answers = (name, need) => ANSWERS_LEFT[need]?.isAnswer(name, ITEMS_BY_NAME[name]?.stats || '');
  const choices = [];
  for (const name of candidates) {
    const meta = ITEMS_BY_NAME[name];
    if (!meta || banned.has(name) || beforeNames.includes(name) || SUPPORT_STARTER_ITEMS.has(name)
        || meta.category === 'Boots' || isWrfActiveItem(name) || isIdleItem(ctx, name)) continue;
    if (needLs && !profileItemHasLifesteal(name)) continue;
    if (!needLs && profileItemHasLifesteal(name) && hasLs()) continue;
    // Do not introduce new on-hit/crit build identities without champion-specific evidence.
    if (effArchetype === 'On-Hit' && ctx.isCritItem(name) && !known.has(name)) continue;
    if (effArchetype !== 'On-Hit' && name === 'Blade of the Ruined King' && !known.has(name)) continue;
    for (const idx of [4, 3]) {
      const old = items[idx];
      if (!old || old.locked || old.swapped || PROFILE_CORE_ITEMS.has(old.item) || (PROFILE_CHAMPION_ITEMS[champObj.name] || []).includes(old.item) ||
          ARMOR_PEN_PCT_ITEMS.has(old.item) || MAGIC_PEN_PCT_ITEMS.has(old.item) || TEAR_STACK_ITEMS.has(old.item)) continue;
      if (((!needLs || threatSet.has('burst') || threatSet.has('ap') || threatSet.has('cc')) && BURST_ITEMS.has(old.item)) || (!needLs && profileItemHasLifesteal(old.item)) || ctx.usefulness?.(old.item) > 0 || [...threatSet].some(need => answers(old.item, need))) continue;
      if (p.requireLifesteal && hasLs() && profileItemHasLifesteal(old.item) && !profileItemHasLifesteal(name)) continue;
      const after = beforeNames.map((n,i) => i === idx ? name : n);
      if (counterCount(after) > MAX_COUNTER_ITEMS || critCount(after) < Math.min(ctx.minCritFloor, critCount(beforeNames))
          || after.some((n,i) => findWrfExclusiveConflict(n, after, i, { includeAntiTags: true }))) continue;
      const delta = profileItemScore(name, p, champObj, effArchetype) - profileItemScore(old.item, p, champObj, effArchetype);
      if (!needLs && (asException || delta <= 10 || !known.has(name) || profileStat(name, 'AS', true) <= profileStat(old.item, 'AS', true))) continue;
      choices.push({ name, idx, delta, known: known.has(name) });
    }
  }
  // Evidence first for the required sustain fallback; then rank by the user's actual weights.
  const best = choices.sort((a,z) => Number(z.known) - Number(a.known) || z.delta - a.delta || z.idx - a.idx)[0];
  if (best) {
    const old = items[best.idx];
    const reason = (needLs ? 'Playstyle: required Lifesteal item.' : 'Playstyle: better weighted stat fit.') +
      (best.known ? ' Champion guide/observed item; full-build win rate not measured.' : ' Archetype sustain fallback; not a measured recommendation.') +
      ' Protected first three items and counter slots.';
    items[best.idx] = { ...old, item: best.name, swapped: best.name !== old.origItem, locked: true, reason };
    changes.push(old.item + ' → ' + best.name + ' (#' + (best.idx + 1) + ')');
  }
  if (p.requireLifesteal && !hasLs()) tradeoffs.push('No safe Lifesteal item slot: kept core/counter items. Lifesteal preference not met.');
  const allRunes = () => [...ctx.primaryRunesObj, ctx.secondaryRuneObj];
  const desired = p.legendRune === 'alacrity' ? 'Legend: Alacrity' : null;
  if (desired && !allRunes().some(r => r.name === desired)) {
    const from = 'Legend: Bloodline';
    const slot = allRunes().find(r => r.name === from);
    if (asException) tradeoffs.push('Kept the standard rune for ' + champObj.name + ' under the conservative champion preset.');
    else if (p.requireLifesteal && !hasLs()) tradeoffs.push('Kept existing rune: no safe Lifesteal item to replace sustain.');
    else if (!slot || slot.locked) tradeoffs.push('Preferred Legend rune cannot replace a non-Legend or locked counter rune.');
    else {
      // Use the existing slot legality + measured loss guard; never rewrite a defensive secondary rune.
      const result = ctx.applyCounterRune(desired, 'Playstyle preference: ' + desired + '; existing core/counter protection applies.');
      if (result.status === 'swapped') {
        changes.push(from + ' → ' + desired);
        for (let i = 0; i < notes.length; i++) notes[i] = notes[i].replace('; Rune: Legend: Bloodline active', '');
        if (ctx.b.measuredNotes) ctx.b = { ...ctx.b, measuredNotes: ctx.b.measuredNotes.filter(n => !n.startsWith('Runes:')) };
      }
      else tradeoffs.push('Preferred Legend rune held back by existing measured-loss or rune-slot guard.');
    }
  }
  ctx.playstyle = { enabled: true, changes, tradeoffs };
  if (changes.length) notes.push('Personalized Counter: ' + changes.join('; ') + '.');
  notes.push(...tradeoffs.map(s => 'Playstyle: ' + s));
}

function finalizeAdcPlaystyle(ctx) {
  if (!ctx.playstyle) return;
  ctx.playstyle.lifestealItems = ctx.items.filter(x => profileItemHasLifesteal(x.item)).map(x => x.item);
  ctx.playstyle.legendRune = [...ctx.primaryRunesObj, ctx.secondaryRuneObj].map(r => r.name).find(n => n?.startsWith('Legend:')) || null;
}
