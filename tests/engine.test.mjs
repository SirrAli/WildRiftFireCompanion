import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { includedFiles } from '../scripts/build_page.mjs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { draftBuild, FROZEN_DATABASE, random, randomDraft, ROOT } from './helpers.mjs';
import { checkEveryChampion, damageOf, FACTS, lockdownOf } from './rules.mjs';

/** The engine with a frozen database in which a test changed some champions. */
function engineWith(change) {
  const database = readDatabase(FROZEN_DATABASE);
  const byName = Object.fromEntries(database.champions.map(c => [c.name, c]));
  change(byName);
  return loadEngine(database);
}
const picksAgainst = (engine, lane, opponent) => {
  const enemy = engine.CHAMPS()[opponent];
  const enemies = engine.ENEMY_SLOT_LANES.map(l => (l === lane ? enemy : null));
  Object.assign(engine.state, { myRole: lane, enemies });
  return engine.computeTop3Counters(lane, [enemy], engine.getCombinedThreats(), null, enemies);
};

test('the engine never touches the page', () => {
  for (const name of includedFiles().filter(n => n.startsWith('engine/'))) {
    const code = readFileSync(path.join(ROOT, 'web', name), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(document|localStorage|navigator|fetch|setTimeout)\b\s*[.(]/, name);
  }
});

test('a champion that measurably wins the matchup is picked first, and the reason says so', () => {
  const engine = engineWith(c => { c.Teemo.lanes = ['Baron']; c.Teemo.measured = { Baron: { vs: { Darius: [60, 80] } } }; });
  const [first] = picksAgainst(engine, 'Baron', 'Darius');
  assert.equal(first.champ.name, 'Teemo');
  assert.equal(first.matchupWin, 60);
  assert.equal(first.reasons[0].text, 'Wins 60.0% vs Darius');
  assert.equal(first.reasons[0].source, 'games');
  assert.equal(first.confidence, 'high');
});

test('a few games do not outweigh the win rates', () => {
  const share = (weight) => {
    const engine = engineWith(c => { c.Teemo.lanes = ['Baron']; c.Teemo.measured = { Baron: { vs: { Darius: [60, weight] } } }; });
    engine.state.excludedCounters = new Set(Object.keys(engine.CHAMPS()).filter(n => n !== 'Teemo' && n !== 'Darius'));
    return picksAgainst(engine, 'Baron', 'Darius')[0].score;
  };
  assert.ok(share(0.1) < share(3) && share(3) < share(80));
});

const PAGE_A = ['Conqueror', 'Brutal', 'Cut Down', 'Legend: Bloodline', 'Bone Plating'];
const PAGE_B = ['Conqueror', 'Brutal', 'Cut Down', 'Legend: Alacrity', 'Bone Plating'];
const ezreal = (measured) => engineWith(c => {
  c.Ezreal.build.runes = { keystone: PAGE_A[0], primary: PAGE_A.slice(1, 4), secondary: PAGE_A[4] };
  c.Ezreal.build.core = ['Muramana', 'Trinity Force', "Serylda's Grudge", 'Blade of the Ruined King', 'Guardian Angel'];
  c.Ezreal.measured = { Dragon: measured };
});
const recommended = (engine) => engine.getRecommendedBuild(engine.CHAMPS().Ezreal, 'primary', 'Dragon');

test('a rune page replaces the guide\'s only when it is clearly better', () => {
  const clearly = recommended(ezreal({ runes: [[PAGE_A, 50, 300], [PAGE_B, 53, 300]] }));
  assert.deepEqual(clearly.runes.primary, PAGE_B.slice(1, 4));
  assert.match(clearly.measuredNotes[0], /3\.0 points more than the guide's page/);
  const barely = recommended(ezreal({ runes: [[PAGE_A, 50, 300], [PAGE_B, 50.4, 300]] }));
  assert.deepEqual(barely.runes.primary, PAGE_A.slice(1, 4));
  const rare = recommended(ezreal({ runes: [[PAGE_A, 50, 300], [PAGE_B, 60, 5]] }));
  assert.deepEqual(rare.runes.primary, PAGE_A.slice(1, 4));
});

test('a measured core leads the build and the guide fills the rest', () => {
  const guide = ['Muramana', 'Trinity Force', "Serylda's Grudge"];
  const better = ['Muramana', 'Essence Reaver', 'Blade of the Ruined King'];
  const build = recommended(ezreal({ cores: [[guide, 50, 200], [better, 54, 200]] }));
  // Essence Reaver and Trinity Force share a unique passive, so that is the one to go.
  assert.deepEqual(build.core, [...better, "Serylda's Grudge", 'Guardian Angel']);
});

test('a losing guide start gives way to a more different one, a good one does not', () => {
  const guide = ['Muramana', 'Trinity Force', "Serylda's Grudge"];
  const other = ['Muramana', 'Essence Reaver', 'Infinity Edge'];
  const first = (guideWin) => recommended(ezreal({ cores: [[guide, guideWin, 300], [other, 54, 300]] })).core.slice(0, 3);
  assert.deepEqual(first(50), other);
  assert.deepEqual(first(53.5), guide);
});

/** Ezreal's build against healing, where the rules want Mortal Reminder instead of Serylda's Grudge. */
const vsHealing = (cores) => {
  const e = ezreal({ cores });
  return e.applyThreatsToBuild(e.CHAMPS().Ezreal, new Set(['healing']), 'Dragon');
};
const names = (build) => build.items.map(x => x.item);
const EZREAL_START = ['Muramana', 'Trinity Force', "Serylda's Grudge"];
const REMINDER_START = ['Muramana', 'Trinity Force', 'Mortal Reminder'];

test('a counter item that loses as the third item is bought later', () => {
  const build = vsHealing([[EZREAL_START, 53, 300], [REMINDER_START, 49, 300], [['Muramana', 'Trinity Force', 'Blade of the Ruined King'], 53, 300]]);
  assert.deepEqual(names(build), ['Muramana', 'Trinity Force', 'Blade of the Ruined King', 'Mortal Reminder', 'Guardian Angel']);
  assert.equal(build.items[3].origItem, "Serylda's Grudge");
  assert.ok(build.notes.some(n => n.includes('Mortal Reminder (Slot #4')), build.notes.join('\n'));
});

test('an item of the build that was never measured third makes room for a losing counter item', () => {
  const build = vsHealing([[EZREAL_START, 53, 300], [REMINDER_START, 49, 300]]);
  assert.deepEqual(names(build), ['Muramana', 'Trinity Force', 'Blade of the Ruined King', 'Mortal Reminder', 'Guardian Angel']);
});

test('without another good start the counter item is left out, and the app says so', () => {
  const build = vsHealing([[EZREAL_START, 53, 300], [REMINDER_START, 49, 300], [['Muramana', 'Trinity Force', 'Blade of the Ruined King'], 48, 300]]);
  assert.deepEqual(names(build).slice(0, 3), EZREAL_START);
  assert.ok(!names(build).includes('Mortal Reminder'));
  assert.ok(build.measuredNotes.some(n => /with Mortal Reminder there, this start won 4\.0 points less/.test(n)));
  assert.equal(build.spareItems[0].item, 'Mortal Reminder');
});

/** Every champion's build in each of their lanes against the same enemies. */
function buildsAgainst(engine, enemyNames, fed = []) {
  const champs = engine.CHAMPS();
  const enemies = enemyNames.map(n => champs[n]);
  return Object.values(champs).filter(c => !enemies.includes(c)).flatMap(c => c.lanes.map(lane => {
    const draft = { myRole: lane, enemies, allyPartner: null, manualThreats: new Set(), fedEnemies: new Set(fed) };
    Object.assign(engine.state, draft);
    const build = engine.applyThreatsToBuild(c, engine.getCombinedThreats(), lane === c.lanes[0] ? 'primary' : lane, draft);
    return { who: `${c.name} ${lane}`, items: names(build), spares: build.spareItems.map(x => x.item) };
  }));
}

test('three enemies who heal through their items are enough for anti-heal, without marking the threat', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const builds = buildsAgainst(engine, ['Sion', 'Master Yi', 'Kayle', 'Draven', 'Janna']);
  assert.ok(builds.find(b => b.who === 'Ezreal Dragon').items.includes('Mortal Reminder'));
  assert.deepEqual(builds.filter(b => ![...b.items, ...b.spares].some(engine.isWrfAntiHeal)), []);
});

test('at most two counter items enter a build, and its first two items stay', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const pick = random(3);
  const isStarter = (name) => engine.SUPPORT_STARTER_ITEMS.has(name);
  for (let i = 0; i < 1500; i++) {
    const draft = randomDraft(engine, pick);
    const build = draftBuild(engine, draft);
    const own = build.activeBuildObj.core;
    const what = `${draft.champ.name} ${draft.lane}: ${own.join(', ')} -> ${names(build).join(', ')}`;
    assert.ok(names(build).filter(n => !own.includes(n) && !isStarter(n)).length <= 2, what);
    // A lane that adds or drops the support starter moves the others by one.
    if (own.some(isStarter) === names(build).some(isStarter)) assert.deepEqual(names(build).slice(0, 2), own.slice(0, 2), what);
  }
});

test('one enemy who heals is no reason to change the build, but once fed anti-heal is a spare', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const enemies = ['Malphite', 'Master Yi', 'Orianna'];
  Object.assign(engine.state, { enemies: enemies.map(n => engine.CHAMPS()[n]), manualThreats: new Set(), fedEnemies: new Set() });
  assert.ok(!engine.getCombinedThreats().has('healing'));
  const builds = buildsAgainst(engine, enemies, ['Master Yi']);
  assert.deepEqual(builds.filter(b => ![...b.items, ...b.spares].some(engine.isWrfAntiHeal)), []);
});

test('a counter item still comes third when that costs little or is not measured', () => {
  for (const cores of [[[EZREAL_START, 53, 300], [REMINDER_START, 52.5, 300]], [[EZREAL_START, 53, 300]], [[EZREAL_START, 53, 300], [REMINDER_START, 40, 5]]]) {
    assert.deepEqual(names(vsHealing(cores)).slice(0, 3), REMINDER_START);
  }
});

test('without measured results the guide build is used as it is', () => {
  const engine = ezreal({});
  assert.equal(recommended(engine), engine.CHAMPS().Ezreal.build);
});

test('counters leave the first two items of a measured core alone', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const threats = new Set(['healing', 'cc', 'burst', 'ap', 'tanks']);
  let checked = 0;
  for (const c of Object.values(engine.CHAMPS())) {
    const lane = c.lanes[0];
    if (!c.measured?.[lane]?.cores?.length) continue;
    const swapped = engine.applyThreatsToBuild(c, threats).items.slice(0, 2).filter(x => x.swapped);
    // The one exception: an item that cannot be bought next to the counter item.
    swapped.forEach(x => assert.ok(engine.findWrfExclusiveConflict(x.item, [x.origItem]), `${c.name}: ${x.origItem} -> ${x.item}`));
    checked++;
  }
  assert.ok(checked > 100);
});

test('confidence follows what a pick rests on', () => {
  const rate = (weight, listed) => {
    const engine = engineWith(c => {
      c.Teemo.lanes = ['Baron'];
      c.Teemo.measured = weight ? { Baron: { vs: { Darius: [56, weight] } } } : {};
      c.Darius.measured = {};
      c.Darius.counteredByLane = { Baron: listed ? ['Teemo'] : ['Vayne'] };
    });
    engine.state.excludedCounters = new Set(Object.keys(engine.CHAMPS()).filter(n => n !== 'Teemo' && n !== 'Darius'));
    return picksAgainst(engine, 'Baron', 'Darius')[0];
  };
  assert.deepEqual([rate(80).confidence, rate(80).basis], ['high', 'Real games vs Darius']);
  assert.deepEqual([rate(4).confidence, rate(4).basis], ['medium', 'Few real games vs Darius']);
  const listed = rate(0, true);
  assert.notEqual(listed.confidence, 'high');
  assert.equal(listed.basis, 'Guide on Darius');
  assert.ok(listed.reasons.some(r => r.source === 'guide' && r.text === 'Lane counter to Darius'));
  assert.equal(rate(0, false).basis, 'No real games vs Darius');
});

test('items say what they rest on, and a losing core does not count as proof', () => {
  const guide = ['Muramana', 'Trinity Force', "Serylda's Grudge"];
  const other = ['Muramana', 'Essence Reaver', 'Infinity Edge'];
  const build = (measured) => { const e = ezreal(measured); return e.applyThreatsToBuild(e.CHAMPS().Ezreal, new Set(), 'Dragon'); };
  const sources = (b) => b.items.map(x => x.why.basis.source);
  const good = build({ cores: [[guide, 54, 300], [other, 50, 300]], runes: [[PAGE_A, 53, 300], [PAGE_B, 50, 300]] });
  assert.deepEqual(sources(good), ['games', 'games', 'games', 'guide', 'guide']);
  assert.equal(good.buildConfidence.confidence, 'high');
  // The other core shares no item with the guide, so the engine keeps the guide's losing one.
  const rest = ['Infinity Edge', 'Essence Reaver', 'Bloodthirster'];
  const losing = build({ cores: [[guide, 47, 300], [rest, 54, 300]] });
  assert.equal(losing.items[0].why.basis.losing, true);
  assert.match(losing.items[0].why.basis.text, /average start 50\.5%\. No start that fits this build has clearly won more/);
  assert.equal(losing.buildConfidence.basis, 'Start wins less than average, none is clearly better');
  assert.notEqual(losing.buildConfidence.confidence, 'high');
  assert.deepEqual(new Set(sources(build({}))), new Set(['guide']));
});

test('the Base button gives the app\'s build even while the player\'s own build is active', () => {
  const engine = engineWith(() => {});
  const vayne = engine.CHAMPS().Vayne, app = engine.getBaseBuild(vayne, 'primary', 'Dragon');
  const own = { ...app, name: 'Mine', core: [...app.core].reverse() };
  Object.assign(engine.state, { customBuilds: { 'Vayne|Dragon': { slots: { 1: own } } }, loadoutModes: { 'Vayne|Dragon': '1' } });
  const pinned = (loadoutMode) => engine.applyThreatsToBuild(vayne, new Set(), 'primary', {
    myRole: 'Dragon', enemies: [], allyPartner: null, manualThreats: new Set(), fedEnemies: new Set(), loadoutMode,
  }).items.map(x => x.item);
  assert.deepEqual(pinned('base'), app.core);
  assert.deepEqual(pinned(''), own.core);
});

test('a better measured choice changes the counter build, never the Base build', () => {
  const engine = ezreal({ runes: [[PAGE_A, 50, 300], [PAGE_B, 53, 300]] });
  const runes = (threats) => {
    const b = engine.applyThreatsToBuild(engine.CHAMPS().Ezreal, new Set(threats), 'primary');
    return [b.keystone, ...b.primaryRunesObj.map(r => r.orig)];
  };
  assert.deepEqual(runes([]), PAGE_A.slice(0, 4));
  assert.deepEqual(runes(['healing']), PAGE_B.slice(0, 4));
});

test('the Base build is exactly the guide wherever the site has one', () => {
  const page = (r) => [r.keystone, ...r.primary, r.secondary];
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const champs = Object.values(engine.CHAMPS());
  let checked = 0;
  for (const c of champs) {
    for (const lane of c.lanes) {
      const main = lane === c.lanes[0], guide = main ? c.build : c.altBuilds?.[lane];
      if (!main && !engine.isUsableLaneBuild(guide)) continue;
      const base = engine.applyThreatsToBuild(c, new Set(), main ? 'primary' : lane);
      const label = `${c.name} ${lane}`;
      assert.deepEqual(names(base), guide.core, label);
      assert.deepEqual([base.bootT2, base.bootT3], [guide.bootT2, guide.bootT3], label);
      assert.deepEqual([base.keystone, ...base.primaryRunesObj.map(r => r.name), base.secondaryRuneObj.name], page(guide.runes), label);
      assert.deepEqual(base.spellsObj.map(s => s.name), guide.spells, label);
      checked++;
    }
  }
  assert.ok(checked >= champs.length);
});

/** A counter build for one champion against five named enemies. */
function buildAgainst(engine, name, lane, enemyNames, { manual = [], fed = [] } = {}) {
  const champ = engine.CHAMPS()[name], enemies = enemyNames.map(n => engine.CHAMPS()[n]);
  const draft = { myRole: lane, enemies, allyPartner: null, manualThreats: new Set(manual), fedEnemies: new Set(fed) };
  Object.assign(engine.state, draft);
  return engine.applyThreatsToBuild(champ, engine.getCombinedThreats(), lane === champ.lanes[0] ? 'primary' : lane, draft);
}
const second = (build) => build.spellsObj.find(s => s.name !== 'Flash').name;
const LOCKDOWN = ['Shen', 'Amumu', 'Twisted Fate', 'Varus', 'Morgana'];
const KNOCK_UPS = ['Malphite', 'Xin Zhao', 'Orianna', 'Tristana', 'Janna'];

test('a champion\'s own guide decides which item answers a threat and which one leaves', () => {
  const engine = loadEngine(readDatabase());
  const swap = { cc: ['Bloodthirster', 'Mercurial Scimitar'], burst: ['Bloodthirster', 'Guardian Angel'] };
  const jinx = engine.CHAMPS().Jinx;
  Object.assign(jinx.build, { core: ['Kraken Slayer', "Runaan's Hurricane", 'Infinity Edge', 'Bloodthirster', "Lord Dominik's Regard"], situational: swap });
  jinx.measured = {};
  for (const [threat, [from, to]] of Object.entries(swap)) {
    const got = names(engine.applyThreatsToBuild(jinx, new Set([threat]), 'primary'));
    assert.deepEqual(got, jinx.build.core.map(n => (n === from ? to : n)), threat);
  }
});

test('Cleanse and Quicksilver are not suggested against knock-ups', () => {
  const engine = loadEngine(readDatabase());
  assert.equal(second(buildAgainst(engine, 'Jinx', 'Dragon', LOCKDOWN)), 'Cleanse');
  const build = buildAgainst(engine, 'Jinx', 'Dragon', KNOCK_UPS);
  assert.notEqual(second(build), 'Cleanse');
  assert.ok(!names(build).includes('Mercurial Scimitar'));
});

test('offensive boots stay against an ordinary team and give way when magic damage has no other answer', () => {
  const engine = loadEngine(readDatabase());
  const ordinary = ['Jayce', 'Lee Sin', 'Ahri', 'Caitlyn', 'Yuumi'];
  assert.equal(buildAgainst(engine, 'Jinx', 'Dragon', ordinary).bootSwapped, false);
  assert.equal(buildAgainst(engine, 'Jinx', 'Dragon', ordinary, { manual: ['cc'] }).bootT2, "Mercury's Treads");
  const pick = random(12);
  let checked = 0;
  for (let i = 0; i < 700; i++) {
    const draft = randomDraft(engine, pick);
    if (draft.enemies.filter(e => e?.tags.includes('ap')).length < 3) continue;
    const build = draftBuild(engine, draft);
    const gear = [...names(build), build.bootT2].map(n => engine.ITEMS()[n].stats);
    assert.ok(gear.some(stats => /\d+ MR/.test(stats)), `${draft.champ.name} ${draft.lane}: ${names(build)}`);
    checked++;
  }
  assert.ok(checked > 30);
});

test('heavy crowd control decides the boots before physical damage, and without it the larger danger does', () => {
  const engine = loadEngine(readDatabase());
  const boots = (name, lane, enemies, options) => buildAgainst(engine, name, lane, enemies, options).bootT2;
  // Four physical enemies each time: with two who hold for long, and with none.
  const locked = ['Darius', 'Pantheon', 'Zed', 'Ashe', 'Leona'];
  const free = ['Darius', 'Xin Zhao', 'Zed', 'Draven', 'Janna'];
  for (const [name, lane] of [['Malphite', 'Baron'], ['Ahri', 'Mid'], ['Ezreal', 'Dragon']]) {
    assert.equal(boots(name, lane, locked), "Mercury's Treads", name);
    assert.equal(boots(name, lane, free), 'Plated Steelcaps', name);
    assert.equal(boots(name, lane, free, { manual: ['cc'] }), "Mercury's Treads", name);
  }
});

test('boots answer what the finished items leave open, also after a swap against poke', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  // The swap against poke takes out the only armor, and four of the five enemies deal physical damage.
  const drafts = [
    ['Janna', ['Smolder', 'Twitch', 'Veigar', 'Ezreal', 'Pyke'], 'Smolder'],
    ['Karma', ['Kayle', 'Zed', 'Jayce', 'Ezreal', 'Ashe'], ''],
  ];
  for (const [name, enemies, fed] of drafts) {
    const build = buildAgainst(engine, name, 'Support', enemies, { fed: fed ? [fed] : [] });
    assert.ok(!names(build).some(n => /\+\d+ Armor(?! Pen)/.test(engine.ITEMS()[n].stats)), name);
    assert.equal(build.bootT2, 'Plated Steelcaps', name);
  }
});

test('a fighter who cannot buy Sterak\'s Gage still gets a spare against crowd control', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const enemies = ['Kennen', 'Shyvana', 'Katarina', 'Kalista', 'Malphite'];
  const build = buildAgainst(engine, 'Yone', 'Jungle', enemies, { fed: ['Malphite'] });
  assert.ok(build.spareItems.some(x => x.item === 'Edge of Night'), build.spareItems.map(x => x.item).join());
});

test('a build that already holds what its class swaps in still gets two spares', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const drafts = [
    ['Smolder', ['Riven', 'Talon', 'Zed', 'Draven', 'Miss Fortune'], 'crit'],
    ['Kennen', ['Jayce', 'Twitch', 'Vex', 'Smolder', 'Teemo'], 'burst'],
  ];
  for (const [name, enemies, marked] of drafts) {
    assert.ok(buildAgainst(engine, name, 'Baron', enemies, { manual: [marked] }).spareItems.length >= 2, name);
  }
});

test('anti-heal enters the build behind an item of its own when it would make a losing third item', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  // Healing passes its limit here, and three of them dive.
  const enemies = ['Pantheon', 'Xin Zhao', 'Twisted Fate', 'Miss Fortune', 'Thresh'];
  const build = buildAgainst(engine, 'Smolder', 'Dragon', enemies);
  assert.deepEqual(names(build), ['Muramana', 'Trinity Force', 'Spear of Shojin', 'Mortal Reminder', 'Guardian Angel']);
  assert.equal(build.items.filter(x => x.swapped).length, 1);
  assert.ok(!build.spareItems.some(x => x.item === 'Mortal Reminder'));
});

test('a marksman whom divers reach gets a revive, and Cleanse leaves the item slot to it', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const enemies = ['Nasus', 'Zed', 'Yone', 'Ashe', 'Seraphine'];
  for (const champion of ['Ezreal', 'Vayne', 'Varus', 'Jinx', "Kai'Sa"]) {
    const build = buildAgainst(engine, champion, 'Dragon', enemies);
    assert.ok(names(build).includes('Guardian Angel'), `${champion}: ${names(build)}`);
    assert.ok(!names(build).includes("Amaranth's Twinguard"), `${champion}: ${names(build)}`);
    assert.ok(build.spellsObj.some(s => s.name === 'Cleanse'), champion);
    assert.ok(!build.notes.some(note => note.endsWith(': .')), build.notes.join('\n'));
  }
});

test('no champion gets a build that breaks a counter rule, in any lane', () => {
  const { found } = checkEveryChampion(loadEngine(readDatabase(FROZEN_DATABASE)), 30);
  assert.deepEqual(found.slice(0, 5).map(f => `${f.draft.champ.name} ${f.draft.lane}: ${f.rule}, ${f.detail}`), []);
});

test('a later item that nobody in the enemy team calls for gives way, once all five are known', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  // Nobody here heals much, and Mortal Reminder only adds a healing cut to Lord Dominik's Regard.
  const enemies = ['Camille', 'Twitch', 'Ryze', 'Ziggs', 'Janna'];
  const all = names(buildAgainst(engine, 'Kindred', 'Jungle', enemies));
  assert.ok(all.includes("Lord Dominik's Regard") && !all.includes('Mortal Reminder'), all.join());
  assert.ok(names(buildAgainst(engine, 'Kindred', 'Jungle', enemies.slice(0, 4))).includes('Mortal Reminder'));
});

test('a tank counts for the boots by the damage it deals, but not as an ordinary support', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const boots = (enemyNames, fed = []) => {
    const enemySlots = enemyNames.map(n => engine.CHAMPS()[n]);
    const draft = { myRole: 'Dragon', enemies: enemySlots, enemySlots, allyPartner: null, manualThreats: new Set(), fedEnemies: new Set(fed) };
    Object.assign(engine.state, draft);
    return engine.applyThreatsToBuild(engine.CHAMPS().Sivir, engine.getCombinedThreats(), 'primary', draft).bootT2;
  };
  assert.equal(boots(['Poppy', 'Master Yi', 'Yasuo', 'Jhin', 'Karma']), 'Plated Steelcaps');
  assert.equal(boots(['Poppy', 'Olaf', 'Jayce', 'Ezreal', 'Karma']), 'Plated Steelcaps');
  assert.equal(boots(['Karma', 'Olaf', 'Jayce', 'Ezreal', 'Poppy']), 'Gluttonous Greaves');
  assert.equal(boots(['Ornn', 'Amumu', 'Orianna', 'Ziggs', 'Yuumi']), "Mercury's Treads");
});

/** Everything the player gets against five known enemies, listed from Baron to Support. */
function buildVsTeam(engine, name, lane, enemyNames, fed = []) {
  const champ = engine.CHAMPS()[name];
  const enemySlots = enemyNames.map(n => engine.CHAMPS()[n]);
  const at = (l) => enemySlots[engine.ENEMY_SLOT_LANES.indexOf(l)];
  const partner = { Dragon: 'Support', Support: 'Dragon' }[lane];
  const draft = {
    myRole: lane, enemies: enemySlots, enemySlots, directLaneOpp: at(lane), botPartnerOpp: partner ? at(partner) : null,
    allyPartner: null, manualThreats: new Set(), fedEnemies: new Set(fed),
  };
  Object.assign(engine.state, draft);
  return engine.applyThreatsToBuild(champ, engine.getCombinedThreats(), lane === champ.lanes[0] ? 'primary' : lane, draft);
}

test('four physical enemies with three divers get armor boots and no rune for poke', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  // A real match: the engine kept Immortal Treads and gave Second Wind for the two who poke in the lane.
  const enemies = ['Poppy', 'Master Yi', 'Yasuo', 'Jhin', 'Karma'];
  const marksmen = Object.values(engine.CHAMPS()).filter(c => c.lanes.includes('Dragon') && !enemies.includes(c.name));
  for (const { name } of marksmen) {
    const build = buildVsTeam(engine, name, 'Dragon', enemies);
    assert.ok(!build.primaryRunes.includes('Second Wind') && build.secondaryRune !== 'Second Wind', name);
    if (build.effectiveGroup === 'ADC') assert.equal(build.bootT2, 'Plated Steelcaps', name);
  }
  assert.equal(buildVsTeam(engine, 'Sivir', 'Dragon', enemies).secondaryRune, 'Bone Plating');
});

test('against much crowd control boots, rune and spell hold together, also with four physical enemies', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  // A real match: Nasus' slow did not count, and the page got Second Wind and Immortal Treads.
  const enemies = ['Nasus', 'Zed', 'Yone', 'Ashe', 'Seraphine'];
  const others = Object.values(engine.CHAMPS()).filter(c => !enemies.includes(c.name));
  for (const champ of others) {
    for (const lane of champ.lanes) {
      const build = buildVsTeam(engine, champ.name, lane, enemies);
      assert.equal(build.bootT2, "Mercury's Treads", `${champ.name} ${lane}`);
      if (lane === 'Dragon' && build.effectiveGroup === 'ADC' && !engine.CC_IMMUNE_CHAMPS.has(champ.name)) {
        assert.ok(build.spellsObj.some(s => s.name === 'Cleanse'), champ.name);
        assert.ok([...build.primaryRunes, build.secondaryRune].includes('Perseverance'), champ.name);
      }
    }
  }
  // Nasus alone is no team of crowd control, but reason enough once fed.
  const alone = ['Nasus', 'Zed', 'Yone', 'Draven', 'Janna'];
  assert.equal(buildVsTeam(engine, 'Ezreal', 'Dragon', alone).bootT2, 'Plated Steelcaps');
  assert.equal(buildVsTeam(engine, 'Ezreal', 'Dragon', alone, ['Nasus']).bootT2, "Mercury's Treads");
});

test('the lists of crowd control and damage agree with the ability texts', () => {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const known = Object.values(engine.CHAMPS()).filter(c => FACTS[c.name]);
  const slots = [{ isSupport: false }, { isSupport: true }, { isSupport: true, isFed: true }];
  const wrong = known.filter(c => engine.lockdownWeight(c) !== lockdownOf(engine, c)
    || slots.some(s => JSON.stringify(engine.damageWeights(c, s)) !== JSON.stringify(damageOf(engine, c, s))));
  assert.deepEqual(wrong.map(c => c.name), []);
  // Cleanse is for lockdown that lasts: no knock-up, and no slow, as its text in this game names none.
  assert.deepEqual([...engine.HEAVY_LOCKDOWN_CC].filter(n => FACTS[n].lockdown < 1), []);
});
