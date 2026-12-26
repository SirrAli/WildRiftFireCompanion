// The rules every counter build has to follow, checked from the outside: they only look at the draft and
// at what the player gets, not at how the engine got there. `node tests/rules.mjs` prints what breaks them.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { random } from './helpers.mjs';

const MAX_COUNTER_ITEMS = 2;

// Read from the ability texts apart from the engine's own lists, so that a wrong list shows up here:
// the longest stun, root, silence, fear, charm, taunt, sleep or suppression in seconds, what it depends on,
// `slow` for a slow that holds like a stun (1) or half as well (0.5),
// how often the texts name physical and magic damage, and what the champion mostly deals in the usual build.
export const FACTS = JSON.parse(readFileSync(new URL('./champion-facts.json', import.meta.url), 'utf8'));
/** One enemy's crowd control that tenacity and Cleanse shorten: half when brief or conditional. */
export function lockdownOf(engine, champ) {
  const facts = FACTS[champ.name];
  if (!facts) return engine.lockdownWeight(champ);
  if (!facts.lockdown) return facts.slow || 0;
  return facts.lockdown >= 1 && !facts.condition ? 1 : 0.5;
}
/** Three of the five who can hold someone, or a fed one. Boots, rune and spell then answer it together. */
export function isHeavyCc(engine, { enemies, fed = new Set(), manual = new Set() }) {
  const known = enemies.filter(Boolean);
  const count = (weight) => known.reduce((n, e) => n + weight(e) * (fed.has(e.name) ? 2 : 1), 0);
  return manual.has('cc') || known.some(e => fed.has(e.name) && lockdownOf(engine, e) === 1)
    || count(e => lockdownOf(engine, e)) >= 3;
}
/** One enemy's share of the physical and magic damage. A tank or support in the support slot has little. */
export function damageOf(engine, champ, { isSupport = false, isFed = false } = {}) {
  const facts = FACTS[champ.name];
  if (!facts) return engine.damageWeights(champ, { isSupport, isFed });
  const isCarry = PHYSICAL.has(champ.archetype) || champ.archetype.startsWith('AP') || (champ.tags || []).includes('ap');
  if (!isCarry && isSupport && !isFed && facts.damage !== 'both') return { physical: 0, magic: 0 };
  return { physical: { physical: 1, both: 0.5 }[facts.damage] || 0, magic: { magic: 1, both: 0.5 }[facts.damage] || 0 };
}

const TANK_ANSWERS = new Set([
  "Lord Dominik's Regard", 'Mortal Reminder', "Serylda's Grudge", 'Terminus', 'Black Cleaver', 'Divine Sunderer',
  'Blade of the Ruined King', 'Void Staff', 'Cryptbloom', "Bloodletter's Curse", "Liandry's Torment",
]);
const CC_ANSWERS = new Set([
  'Mercurial Scimitar', 'Edge of Night', "Banshee's Veil", "Mikael's Blessing", "Amaranth's Twinguard",
]);
const BURST_ANSWERS = new Set([
  'Guardian Angel', "Zhonya's Hourglass", "Banshee's Veil", 'Immortal Shieldbow', 'Maw of Malmortius', "Sterak's Gage",
  "Death's Dance", 'Locket of the Iron Solari', 'Gargoyle Stoneplate', "Seraph's Embrace", 'Edge of Night', "Knight's Vow",
]);
// The items the engine has for each need, to see whether one of them would have fitted.
const OPTIONS = {
  healing: ['Mortal Reminder', 'Morellonomicon', 'Thornmail'],
  shields: ["Serpent's Fang", "Oceanid's Trident"],
  tanks: ["Lord Dominik's Regard", 'Black Cleaver', 'Void Staff', "Liandry's Torment", 'Blade of the Ruined King'],
  cc: ['Mercurial Scimitar', "Banshee's Veil", 'Edge of Night', "Sterak's Gage", "Amaranth's Twinguard", "Mikael's Blessing"],
  ap: ['Maw of Malmortius', "Wit's End", "Banshee's Veil", 'Force of Nature', 'Kaenic Rookern', 'Locket of the Iron Solari'],
  burst: ['Guardian Angel', "Zhonya's Hourglass", "Death's Dance", 'Gargoyle Stoneplate', 'Locket of the Iron Solari'],
  crit: ["Randuin's Omen", "Knight's Vow"],
};
const CLASS_OPTIONS = {
  ADC: /Mortal|Serpent|Dominik|Ruined|Mercurial|Maw|Wit's|Guardian/,
  AD_MELEE: /Mortal|Serpent|Cleaver|Ruined|Mercurial|Edge|Sterak|Maw|Force|Guardian|Death's/,
  AP: /Morello|Oceanid|Void|Liandry|Banshee|Zhonya/,
  TANK: /Thornmail|Amaranth|Force|Kaenic|Gargoyle|Randuin/,
  ENCHANTER: /Morello|Oceanid|Mikael|Locket|Knight/,
};
// What a class is built around, so no need is reason enough to drop it.
const SIGNATURE_ITEMS = new Set(["Rabadon's Deathcap", 'Infinity Edge']);
const TENACITY_BOOTS = new Set(["Mercury's Treads"]);
const ARMOR_BOOTS = new Set(['Plated Steelcaps']);

/** Every way a build can answer each need, and the classes that have an item for it. */
function needs(engine) {
  const stats = (name) => engine.ITEMS()[name]?.stats || '';
  const magicResist = (name) => /\+\d+ MR\b/.test(stats(name));
  const armor = (name) => /\+\d+ Armor(?! Pen)/.test(stats(name));
  const tag = (name) => (e) => (e.tags || []).includes(name);
  return {
    healing: { causedBy: engine.healsInFights, item: engine.isWrfAntiHeal, groups: ['ADC', 'AD_MELEE', 'AP', 'TANK', 'ENCHANTER'] },
    shields: { causedBy: engine.shieldsInFights, item: engine.isWrfAntiShield, groups: ['ADC', 'AD_MELEE', 'AP', 'ENCHANTER'] },
    tanks: { causedBy: tag('tanks'), item: (n) => TANK_ANSWERS.has(n), groups: ['ADC', 'AD_MELEE', 'AP'] },
    cc: {
      causedBy: (e) => lockdownOf(engine, e) > 0,
      size: (e) => lockdownOf(engine, e),
      item: (n) => CC_ANSWERS.has(n) || /Tenacity/.test(stats(n)),
      boots: TENACITY_BOOTS,
      spell: 'Cleanse',
      groups: ['ADC', 'AD_MELEE', 'AP', 'TANK', 'ENCHANTER'],
    },
    ap: { causedBy: tag('ap'), item: magicResist, boots: TENACITY_BOOTS, groups: ['ADC', 'AD_MELEE', 'AP', 'TANK', 'ENCHANTER'] },
    burst: {
      causedBy: engine.divesOrBursts,
      item: (n) => BURST_ANSWERS.has(n) || magicResist(n) || armor(n),
      boots: new Set([...TENACITY_BOOTS, ...ARMOR_BOOTS]),
      groups: ['ADC', 'AD_MELEE', 'AP', 'TANK', 'ENCHANTER'],
    },
    crit: { causedBy: engine.isCritEnemyChamp, item: armor, boots: ARMOR_BOOTS, groups: ['TANK', 'ENCHANTER'] },
  };
}

// What an item is a spare for. The rest help against any team.
const SPARE_FOR = [
  ['ap', /^(Maw of Malmortius|Wit's End|Force of Nature|Kaenic Rookern)$/],
  ['healing', /^(Mortal Reminder|Chempunk Chainsword|Morellonomicon|Thornmail)$/],
  ['shields', /^(Serpent's Fang|Oceanid's Trident)$/],
  ['tanks', /^(Lord Dominik's Regard|Terminus|Black Cleaver|Void Staff|Liandry's Torment)$/],
  ['cc', /^(Mercurial Scimitar|Edge of Night|Mikael's Blessing)$/],
  ['crit', /^Randuin's Omen$/],
];

// What the later items of a usual build are for. Percent penetration pays against anyone.
const ITEM_FOR = [
  [/^(Maw of Malmortius|Wit's End|Force of Nature|Kaenic Rookern)$/, ['ap']],
  [/^(Banshee's Veil|Mercurial Scimitar)$/, ['ap', 'cc']],
  [/^Edge of Night$/, ['cc', 'burst']],
  [/^Mikael's Blessing$/, ['cc']],
  [/^(Mortal Reminder|Chempunk Chainsword|Morellonomicon)$/, ['healing']],
  [/^Thornmail$/, ['healing', 'ad', 'attacks']],
  [/^Frozen Heart$/, ['ad', 'attacks']],
  [/^(Serpent's Fang|Oceanid's Trident)$/, ['shields']],
  [/^(Randuin's Omen|Dead Man's Plate)$/, ['ad']],
  [/^Liandry's Torment$/, ['tanks']],
];
const PHYSICAL = new Set(['Crit', 'On-Hit', 'Caster', 'AD Bruiser', 'AD Assassin']);

/** A spare is hidden only when none of five known enemies causes its need, and even one enemy brings it up. */
function brokenSpares(engine, { enemies, manual = new Set() }, build, all, buildable) {
  const known = enemies.filter(Boolean);
  if (known.length < 5) return [];
  const isTank = (e) => ['Tank', 'Engage Support'].includes(e.archetype) || all.tanks.causedBy(e);
  const count = (need) => known.filter({ ap: engine.dealsMagicDamage, tanks: isTank }[need] || all[need].causedBy).length
    + (manual.has(need) ? 1 : 0);
  const spares = build.spareItems.map(x => x.item);
  const items = build.items.map(x => x.item);
  const broken = [];
  for (const [need, pattern] of SPARE_FOR) {
    const spare = spares.find(n => pattern.test(n));
    if (spare && !count(need)) broken.push(['a spare no enemy calls for', `${spare}: ${need}`]);
  }
  const isAnswered = (need) => [...items, ...spares].some(all[need].item);
  // Burst is answered by far more items than the engine calls an answer, so it cannot be judged here.
  const missing = SPARE_FOR.map(([need]) => need).filter(need => all[need].groups.includes(build.effectiveGroup)
    && count(need) && !isAnswered(need)
    && OPTIONS[need].some(item => CLASS_OPTIONS[build.effectiveGroup].test(item)
      && [4, 3, 2].some(i => !buildable(items.map((n, j) => (j === i ? item : n))))));
  // Two spares for the same need leave room for a missing one.
  const kinds = spares.map(n => SPARE_FOR.find(([, pattern]) => pattern.test(n))?.[0]);
  const isTwice = kinds.some((k, i) => k && kinds.indexOf(k) !== i);
  if (missing.length && isTwice) broken.push(['two spares for one need while another has none', `${missing}: ${spares.join(', ')}`]);
  return broken;
}

/** The second spell answers the largest need a spell can answer, and stays the usual one without a need. */
function brokenSpell(engine, draft, build, activeNeeds, weight) {
  const { champ, lane, enemies, manual = new Set() } = draft;
  if (lane === 'Jungle') return [];
  const spell = build.spellsObj.map(s => s.name).find(s => s !== 'Flash');
  const size = (need) => (activeNeeds.includes(need) ? weight(need) : 0);
  const sizes = `${spell}: healing ${size('healing')}, burst ${size('burst')}, CC ${size('cc')}, crit ${size('crit')}`;
  const isEnchanter = build.effectiveGroup === 'ENCHANTER';
  if (lane === 'Support') {
    const danger = Math.max(size('burst'), isEnchanter ? size('crit') : 0);
    if (size('healing') && size('healing') >= danger && spell !== 'Ignite') return [['a support spell for the smaller need', sizes]];
    if (danger > size('healing') && spell !== 'Exhaust') return [['a support spell for the smaller need', sizes]];
    return [];
  }
  // Barrier is for those who dive or burst, and goes when hardly any of five known enemies does.
  if (spell === 'Barrier' && enemies.filter(Boolean).length === 5 && !size('burst') && earlyWeight(engine, draft)('burst') < 2) {
    return [['Barrier against nobody', sizes]];
  }
  const isMage = build.effectiveArchetype === 'AP Mage';
  if (build.effectiveGroup !== 'ADC' && !isMage) return [];
  const lockdown = enemies.filter(e => e && lockdownOf(engine, e) === 1 && !FACTS[e.name]?.slow && !engine.SUPPRESSION_CHAMPS.has(e.name));
  const wantsCleanse = !engine.CC_IMMUNE_CHAMPS.has(champ.name)
    && (manual.has('cc') || (lockdown.length > 0 && isHeavyCc(engine, draft)));
  if (wantsCleanse !== (spell === 'Cleanse')) return [['Cleanse without lockdown, or lockdown without Cleanse', sizes]];
  if (wantsCleanse) return [];
  if (size('burst') && ['Ghost', 'Heal'].includes(spell)) return [['a carry without Barrier against burst', sizes]];
  if (isMage && spell === 'Ignite' && size('burst') >= 3 && size('burst') > size('healing')) return [['a carry without Barrier against burst', sizes]];
  const assassins = enemies.filter(e => e && /Assassin/.test(e.archetype)).length;
  const laneSpells = ['Barrier', 'Ignite', 'Ghost', ...(assassins ? ['Exhaust'] : [])];
  if (!size('burst') && !build.activeBuildObj.spells.includes(spell) && !laneSpells.includes(spell)) return [['a spell without a reason', sizes]];
  return [];
}

// The rune against each kind of enemy team. Nothing here for magic damage: no guide has a rune for it.
const RUNE_FOR = { burst: 'Bone Plating', cc: 'Perseverance', poke: 'Second Wind', tanks: 'Cut Down', squishies: 'Coup de Grace' };
const RUNE_MIN_SHARE = 0.05;
const RUNE_MAX_LOSS = 0.5;

/** Enemies behind what runes and Barrier answer; one met early (lane, jungler) or fed counts once more. */
function earlyWeight(engine, { lane, enemies, fed = new Set(), manual = new Set() }) {
  const partner = { Dragon: 'Support', Support: 'Dragon' }[lane];
  const early = [lane, partner, 'Jungle'].filter(Boolean).map(l => enemies[engine.ENEMY_SLOT_LANES.indexOf(l)]);
  const causedBy = { burst: engine.divesOrBursts, poke: engine.harassesFromRange, cc: (e) => lockdownOf(engine, e) };
  return (need, earlyBonus = 1) => (manual.has(need) ? 10 : 0) + enemies.filter(Boolean)
    .reduce((n, e) => n + Number(causedBy[need](e)) * (1 + (early.includes(e) ? earlyBonus : 0) + (fed.has(e.name) ? 1 : 0)), 0);
}

/** The page can be made in the game, follows the larger need, and holds nothing that no enemy calls for. */
function brokenRunes(engine, draft, build, active) {
  const { champ, lane, enemies } = draft;
  const map = engine.RUNE_ICON_MAP;
  const page = [build.keystone, ...build.primaryRunes, build.secondaryRune];
  const { keystone, primary, secondary } = build.activeBuildObj.runes;
  const usual = [keystone, ...primary, secondary];
  const tree = map[page[1]]?.tree;
  const isLegal = map[page[0]]?.slot === -1 && map[page[4]]?.slot >= 0 && map[page[4]].tree !== tree
    && page.slice(1, 4).every((name, row) => map[name]?.tree === tree && map[name].slot === row);
  if (!isLegal) return [['a rune page the game does not allow', page.join(', ')]];

  const known = enemies.filter(Boolean);
  const isFrontline = (e) => ['Tank', 'Engage Support', 'AD Bruiser', 'AP Bruiser'].includes(e.archetype) || (e.tags || []).includes('tanks');
  const squishies = known.filter(e => !isFrontline(e)).length;
  const early = earlyWeight(engine, draft);
  const size = (need) => {
    if (need === 'squishies') return !active.has('tanks') && squishies >= 4 ? squishies : 0;
    if (need === 'tanks') return known.filter(e => (e.tags || []).includes('tanks')).reduce((n, e) => n + (draft.fed?.has(e.name) ? 2 : 1), 0) + (draft.manual?.has('tanks') ? 10 : 0);
    return early(need);
  };
  // Heavy crowd control comes first. Otherwise the more of the five, the larger the need, and who is met
  // early only decides between equal numbers.
  // Against poke a dive wins a tie, and two who dive are enough unless the player is a tank.
  const [dive, poke] = [early('burst', 0), early('poke', 0)];
  const marked = ['burst', 'poke'].filter(need => draft.manual?.has(need));
  const divesDecide = marked.length === 1 ? marked[0] === 'burst'
    : dive > 0 && (dive >= poke || (build.effectiveGroup !== 'TANK' && dive >= 2));
  const heavyCc = isHeavyCc(engine, draft);
  const isLarger = (a, b) => {
    const inTeam = (need) => (['burst', 'cc', 'poke'].includes(need) ? early(need, 0) : size(need));
    if (heavyCc && [a, b].includes('cc')) return a === 'cc' ? 1 : -1;
    if ([a, b].includes('burst') && [a, b].includes('poke')) return divesDecide === (a === 'burst') ? 1 : -1;
    return inTeam(a) - inTeam(b) || size(a) - size(b);
  };
  const needOf = (rune) => Object.keys(RUNE_FOR).find(need => RUNE_FOR[need] === rune);
  const rows = champ.measured?.[lane]?.runes || [];
  // Three of the five outweigh a page's average win rate.
  const isNeeded = (need) => ['burst', 'cc', 'poke'].includes(need) && (early(need, 0) >= 3 || (need === 'cc' && heavyCc));
  const loses = (place, rune) => !isNeeded(needOf(rune)) && [usual, page].some(from => engine.measuredLoss(rows, from, from.map((n, i) => (i === place ? rune : n))) > RUNE_MAX_LOSS);
  const total = rows.reduce((n, [, , w]) => n + w, 0);
  const isCommon = (rune, place) => total > 0
    && rows.filter(([names]) => names[place] === rune).reduce((n, [, , w]) => n + w, 0) / total >= RUNE_MIN_SHARE;
  const isKnownTeam = known.length === 5;
  const broken = [];
  page.forEach((rune, place) => {
    const need = needOf(rune);
    const isDefensive = ['burst', 'cc', 'poke'].includes(need);
    const isOneOfTwo = tree === 'Resolve' && ['burst', 'poke'].includes(need);
    // It only stays when the page measurably loses with the rune most would run there instead.
    const others = rows.filter(([names]) => !needOf(names[place])).sort((a, z) => z[2] - a[2]);
    const isKept = loses(place, place === 4 ? others[0]?.[0][4] ?? 'Legend: Haste' : 'Overgrowth');
    if (isKnownTeam && isDefensive && !isOneOfTwo && !isKept && size(need) < 2) broken.push(['a rune no enemy calls for', `${rune}: ${need} ${size(need)}`]);
    // Alacrity comes in when the items leave a marksman without attack speed.
    if (rune === usual[place] || rune === 'Legend: Alacrity') return;
    const before = needOf(usual[place]);
    const isLeft = isKnownTeam && before && size(before) < 2;
    if (!(need ? size(need) >= 2 || isLeft : isLeft)) broken.push(['a rune swap without a reason', `${usual[place]} -> ${rune}`]);
    // Where those who dive outrank those who poke, it is their need the new rune is measured against.
    const rival = before === 'poke' && divesDecide && size('burst') >= 2 && !loses(place, RUNE_FOR.burst) ? 'burst' : before;
    if (need && rival && need !== rival && isLarger(rival, need) > 0) broken.push(['a rune for the smaller need', `${rune} ${size(need)} for ${usual[place]} ${size(before)}`]);
  });
  // Whoever faces more divers than pokers does not get the rune for poke, unless the usual page has it
  // and Bone Plating there measurably loses.
  const windAt = page.indexOf('Second Wind');
  if (windAt > 0 && !page.includes('Bone Plating') && isKnownTeam && size('burst') >= 2 && isLarger('burst', 'poke') > 0
    && !(usual[windAt] === 'Second Wind' && loses(windAt, 'Bone Plating'))) broken.push(['Second Wind against divers', `burst ${size('burst')}, poke ${size('poke')}`]);
  for (const need of ['burst', 'poke', 'cc']) {
    const rune = RUNE_FOR[need];
    const place = map[rune].tree === tree ? map[rune].slot + 1 : 4;
    if (page.includes(rune) || page[place] === 'Legend: Alacrity' || loses(place, rune)) continue;
    if (need === 'cc' && heavyCc) {
      broken.push(['heavy crowd control without its rune', `${page[place]}: cc ${size('cc')}`]);
      continue;
    }
    const holder = needOf(page[place]);
    // The rune for poke is no answer to divers, and the other way round.
    const rival = { burst: 'poke', poke: 'burst' }[need];
    if (rival && isLarger(rival, need) > 0) continue;
    const isOneOfTwo = need !== 'cc' && (tree === 'Resolve' || holder === rival);
    const clear = isOneOfTwo ? 2 : (isCommon(rune, place) ? 3 : 4);
    if (size(need) < clear || (need === 'cc' && !isCommon(rune, place)) || (holder && isLarger(need, holder) <= 0)) continue;
    broken.push(['a rune for a clear need is left out', `${need} ${size(need)}: ${rune} for ${page[place]}`]);
  }
  return broken;
}

/**
 * Tenacity boots against heavy crowd control, also when more enemies deal physical damage. Without it the
 * larger of magic and physical damage decides, from about three or four of the five. Never without a reason.
 */
function brokenBoots(engine, draft, build) {
  const { enemies: slots, fed = new Set(), manual = new Set() } = draft;
  const enemies = slots.filter(Boolean);
  const damage = enemies.map(e => ({ e, isFed: fed.has(e.name), ...damageOf(engine, e, { isSupport: e === slots[4], isFed: fed.has(e.name) }) }));
  const sum = (kind) => damage.reduce((n, d) => n + d[kind] * (d.isFed ? 2 : 1), 0);
  const [ad, ap] = [sum('physical'), sum('magic')];
  const cc = enemies.reduce((n, e) => n + lockdownOf(engine, e) * (fed.has(e.name) ? 2 : 1), 0);
  const isBurst = (e) => (e.tags || []).includes('burst') || /Assassin/.test(e.archetype);
  const burst = (kind) => damage.filter(d => d[kind] && isBurst(d.e)).length;
  const isCarryFed = damage.some(d => d.isFed && (isBurst(d.e) || d.magic || engine.isCritEnemyChamp(d.e)));
  const kind = ARMOR_BOOTS.has(build.bootT2) ? 'armor' : (TENACITY_BOOTS.has(build.bootT2) ? 'tenacity' : 'usual');
  const sizes = `${build.bootT2} for ${build.activeBuildObj.bootT2}: physical ${ad}, magic ${ap}, CC ${cc}`;
  if (manual.size) {
    if (['cc', 'ap'].some(need => manual.has(need)) && !manual.has('crit') && !manual.has('burst') && kind !== 'tenacity') return [['boots against the mark', sizes]];
    if (manual.has('crit') && !manual.has('cc') && kind !== 'armor') return [['boots against the mark', sizes]];
    return [];
  }
  if (isHeavyCc(engine, draft)) return kind === 'tenacity' ? [] : [['heavy crowd control without its boots', sizes]];
  const broken = [];
  if (kind === 'armor' && build.bootSwapped && ap >= 3 && ad < ap) broken.push(['boots for the smaller danger', sizes]);
  if (kind === 'tenacity' && build.bootSwapped && ad >= 3.5 && ad > ap) broken.push(['boots for the smaller danger', sizes]);
  if (kind === 'usual' && (ap >= 3 || ad >= 3.5)) broken.push(['offensive boots against a clear danger', sizes]);
  const isUsuallyDefensive = [...ARMOR_BOOTS, ...TENACITY_BOOTS].includes(build.activeBuildObj.bootT2);
  if (!isUsuallyDefensive && kind !== 'usual' && !isCarryFed) {
    const isCalledFor = kind === 'armor' ? ad >= 3 : ap >= 3 || burst('magic') >= 2;
    if (!isCalledFor) broken.push(['defensive boots without a danger', sizes]);
  }
  return broken;
}

/** What is wrong with the build for this draft, as [rule, detail] pairs. */
export function brokenRules(engine, draft, build) {
  const { champ, lane } = draft;
  const enemies = draft.enemies.filter(Boolean);
  const fed = draft.fed || new Set();
  const manual = draft.manual || new Set();
  const all = needs(engine);
  const active = engine.getCombinedThreats();
  const count = (need) => enemies.filter(all[need].causedBy).reduce((n, e) => n + (all[need].size?.(e) ?? 1) * (fed.has(e.name) ? 2 : 1), 0)
    + (manual.has(need) ? 10 : 0);
  // A carry who is dived survives first: cutting shields saves nobody.
  const isDivedCarry = ['ADC', 'AP'].includes(build.effectiveGroup) && count('burst') > 0 && active.has('burst') && !manual.has('shields');
  const weight = (need) => (need === 'shields' && isDivedCarry ? Math.min(count(need), count('burst') - 0.5) : count(need));
  const items = build.items.map(x => x.item);
  const usual = build.activeBuildObj.core;
  const counters = items.filter(n => !usual.includes(n) && !engine.SUPPORT_STARTER_ITEMS.has(n));
  const answers = (need, name) => all[need].item(name);
  const answered = (need) => items.some(n => answers(need, n))
    || Boolean(all[need].boots?.has(build.bootT2))
    || build.spellsObj.some(s => s.name === all[need].spell);
  const broken = [];
  const buildable = (names) => {
    if (new Set(names).size !== names.length) return 'twice the same item';
    for (let i = 0; i < names.length; i++) {
      if (!engine.ITEMS()[names[i]]) return `unknown item ${names[i]}`;
      const hit = engine.findWrfExclusiveConflict(names[i], names, i, { includeAntiTags: true });
      if (hit) return `${names[i]} with ${hit.item}`;
    }
    return '';
  };
  const isCrit = (n) => /\+\d+% Crit/.test(engine.ITEMS()[n]?.stats || '') || (engine.ITEMS()[n]?.tags || []).includes('CRIT');
  const critCore = Math.min(3, usual.filter(isCrit).length);
  /** An item for the need and the later slot it could take from something that matters less. */
  const roomFor = (need) => {
    for (const item of OPTIONS[need].filter(n => CLASS_OPTIONS[build.effectiveGroup].test(n))) {
      // The app says when an item is left out because builds that start with it lose.
      if (build.measuredNotes.some(n => n.includes(`with ${item} there`))) continue;
      for (let i = items.length - 1; i >= 2; i--) {
        const old = items[i];
        const isCounter = counters.includes(old);
        // A marksman's percent penetration is part of the damage, whatever the enemy team.
        if (build.effectiveGroup === 'ADC' && (old === 'Terminus' || /\d+% Armor Pen/.test(engine.ITEMS()[old].stats))) continue;
        if (SIGNATURE_ITEMS.has(old) || worth(old) >= weight(need)) continue;
        if (!isCounter && !usual.includes(item) && counters.length >= MAX_COUNTER_ITEMS) continue;
        const after = items.map((n, j) => (j === i ? item : n));
        if (buildable(after) || (critCore >= 2 && after.filter(isCrit).length < Math.min(critCore, items.filter(isCrit).length))) continue;
        return { item, old, isCounter };
      }
    }
    return null;
  };

  // What the draft clearly asks for is in the build, unless two needs of at least its size are.
  const activeNeeds = Object.keys(all).filter(need => active.has(need));
  const worth = (name) => Math.max(0, ...activeNeeds.filter(need => answers(need, name)).map(weight));
  for (const need of activeNeeds) {
    if (!all[need].groups.includes(build.effectiveGroup) || answered(need)) continue;
    // Two or three magic damage dealers are an ordinary team, which boots or runes can answer.
    if (need === 'ap' && weight(need) < 3) continue;
    const option = roomFor(need);
    if (option) broken.push([option.isCounter ? 'a weaker need took the place' : 'a clear need is left out', `${need} ${weight(need)}: ${option.item} for ${option.old} ${worth(option.old)}`]);
  }

  if (items.indexOf('Guardian Angel') === 2 && !usual.slice(0, 3).includes('Guardian Angel')) broken.push(['a revive as the third item', items.join(', ')]);
  if (counters.length > MAX_COUNTER_ITEMS) broken.push(['more than two counter items', counters.join(', ')]);
  // A support starter in front of a solo lane build moves the rest one place back.
  const own = items.filter(n => !engine.SUPPORT_STARTER_ITEMS.has(n));
  const core = usual.filter(n => !engine.SUPPORT_STARTER_ITEMS.has(n));
  const coreSize = items.some(n => engine.SUPPORT_STARTER_ITEMS.has(n)) ? 1 : 2;
  if (own.slice(0, coreSize).join() !== core.slice(0, coreSize).join()) broken.push(['the core changed', `${core.slice(0, 2).join(', ')} -> ${own.slice(0, 2).join(', ')}`]);

  // A later item of the usual build that hardly any of five known enemies calls for gives way.
  const isIdle = (name) => {
    const calls = ITEM_FOR.find(([pattern]) => pattern.test(name))?.[1];
    if (!calls || enemies.length < 5) return false;
    const causedBy = { ap: engine.dealsMagicDamage, burst: engine.divesOrBursts, ad: (e) => PHYSICAL.has(e.archetype),
      attacks: (e) => e.archetype === 'On-Hit' || engine.HIGH_AS_ONHIT_NAMES.has(e.name) };
    return !calls.some(need => active.has(need)
      || enemies.filter(causedBy[need] || all[need].causedBy).reduce((n, e) => n + (fed.has(e.name) ? 2 : 1), 0) >= 2);
  };
  const idle = items.slice(2).filter(n => usual.includes(n) && isIdle(n));
  if (idle.length && counters.length < MAX_COUNTER_ITEMS) broken.push(['an item hardly anyone calls for', idle.join(', ')]);
  const isIdleSwap = usual.some(n => !items.includes(n) && isIdle(n));

  for (const name of counters) {
    // Frozen Heart answers fast attackers. A solo lane build of a support gets an item for the starter.
    const isStarterSwap = usual.some(n => engine.SUPPORT_STARTER_ITEMS.has(n)) && lane !== 'Support';
    if (!activeNeeds.some(need => answers(need, name)) && !active.has('poke') && name !== 'Frozen Heart' && !isStarterSwap && !isIdleSwap) broken.push(['a swap without a reason', name]);
  }

  const usualFault = buildable(usual);
  const fault = buildable(items);
  if (items.length !== 5) broken.push(['not five items', items.join(', ')]);
  if (fault && !usualFault) broken.push(['items that exclude each other', fault]);

  // Spares are for side cases: each fits the build, and none answers a bigger need than a counter item does.
  if (build.spareItems.length < 2) broken.push(['fewer than two spares', String(build.spareItems.length)]);
  broken.push(...brokenSpares(engine, draft, build, all, buildable));
  for (const spare of build.spareItems) {
    if (items[spare.targetIdx] !== spare.replaceItem) broken.push(['a spare for an item that is not there', `${spare.item} for ${spare.replaceItem}`]);
    const after = items.map((n, i) => (i === spare.targetIdx ? spare.item : n));
    if (!fault && buildable(after)) broken.push(['a spare that does not fit', `${spare.item}: ${buildable(after)}`]);
    if (spare.targetIdx === 0) broken.push(['a spare for a core item', `${spare.item} for ${spare.replaceItem}`]);
  }

  const spells = build.spellsObj.map(s => s.name);
  if (new Set(spells).size !== 2) broken.push(['spells', spells.join(', ')]);
  if ((lane === 'Jungle') !== spells.includes('Smite')) broken.push(['spells', `${lane}: ${spells.join(', ')}`]);
  if (spells.includes('Cleanse') && !activeNeeds.includes('cc') && !build.activeBuildObj.spells.includes('Cleanse')) broken.push(['Cleanse without crowd control', '']);
  broken.push(...brokenSpell(engine, draft, build, activeNeeds, weight));
  broken.push(...brokenRunes(engine, draft, build, active));

  broken.push(...brokenBoots(engine, draft, build));
  return broken;
}

/** Every champion in every lane against random teams, some still incomplete, with a fed enemy or a marked threat. */
export function checkEveryChampion(engine, teams, seed = 5) {
  const pick = random(seed);
  const champs = Object.values(engine.CHAMPS());
  const found = [];
  let drafts = 0;
  for (const champ of champs) {
    for (const lane of champ.lanes) {
      for (let i = 0; i < teams; i++) {
        const used = new Set([champ.name]);
        const enemies = engine.ENEMY_SLOT_LANES.map(l => {
          const pool = champs.filter(c => c.lanes.includes(l) && !used.has(c.name));
          const c = pool[pick(pool.length)];
          used.add(c.name);
          return c;
        }).slice(0, i % 6 === 3 ? 3 : 5);
        const fed = new Set(i % 3 === 1 ? [enemies[pick(enemies.length)].name] : []);
        const manual = new Set(i % 6 === 2 ? [['healing', 'shields', 'tanks', 'cc', 'ap', 'burst', 'crit'][pick(7)]] : []);
        const draft = { champ, lane, enemies, fed, manual };
        const at = (l) => enemies[engine.ENEMY_SLOT_LANES.indexOf(l)] || null;
        const partner = { Dragon: 'Support', Support: 'Dragon' }[lane];
        const state = {
          myRole: lane, enemies, enemySlots: enemies, directLaneOpp: at(lane), botPartnerOpp: partner ? at(partner) : null,
          allyPartner: null, manualThreats: manual, fedEnemies: fed,
        };
        Object.assign(engine.state, state);
        const build = engine.applyThreatsToBuild(champ, engine.getCombinedThreats(), lane === champ.lanes[0] ? 'primary' : lane, state);
        for (const [rule, detail] of brokenRules(engine, draft, build)) found.push({ rule, detail, draft, build });
        drafts++;
      }
    }
  }
  return { drafts, found };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { drafts, found } = checkEveryChampion(loadEngine(readDatabase()), Number(process.argv[2]) || 60, Number(process.argv[4]) || 5);
  console.log(`${drafts} drafts, ${found.length} broken rules`);
  process.exitCode = found.length ? 1 : 0;
  const byRule = Map.groupBy(found, f => f.rule);
  for (const [rule, list] of [...byRule].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n${list.length}  ${rule}`);
    const kinds = Map.groupBy(list, f => `${f.build.effectiveGroup} ${f.detail}`);
    for (const [kind, some] of [...kinds].sort((a, b) => b[1].length - a[1].length).slice(0, Number(process.argv[3]) || 12)) {
      const { draft, build } = some[0];
      console.log(`  ${some.length}  ${kind}  e.g. ${draft.champ.name} ${draft.lane} vs ${draft.enemies.map(e => e.name).join(', ')}${draft.fed.size ? ` (fed ${[...draft.fed]})` : ''}${draft.manual.size ? ` (marked ${[...draft.manual]})` : ''}: ${build.items.map(x => x.item).join(', ')} | ${build.bootT2}`);
    }
  }
}
