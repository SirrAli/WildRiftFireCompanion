import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { includedFiles } from '../scripts/build_page.mjs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { FROZEN_DATABASE, ROOT } from './helpers.mjs';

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
  assert.match(first.reason, /Wins 60\.0% vs Darius in real games/);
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
