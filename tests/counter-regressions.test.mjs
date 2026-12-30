import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';

const make = () => loadEngine(readDatabase());
test('pool-only is an absolute constraint, including an empty or exhausted pool', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.poolOnly = true;
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.favorites.add('Ahri');
  assert.equal(E.computeLocalAnalysis().champ.name, 'Ahri');
  s.enemies[2] = c.Ahri;
  const unavailable = E.computeLocalAnalysis();
  assert.equal(unavailable.champ, null);
  assert.deepEqual(unavailable.top4, []);
  assert.match(unavailable.unavailableReason, /pool/);
  s.poolOnly = false;
  assert.notEqual(E.computeLocalAnalysis().champ.name, 'Ahri');
});

test('taken, banned and ally champions never reappear as fallback picks', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.excludedCounters = new Set(Object.values(c).filter(h => h.lanes.includes('Mid')).map(h => h.name));
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.excludedCounters.clear();
  s.myRole = 'Dragon';
  s.allyPartner = c.Ezreal;
  s.favorites.add('Ezreal');
  s.poolOnly = true;
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.poolOnly = false;
  assert.ok(E.computeLocalAnalysis().top4.every(x => x.champ.name !== 'Ezreal'));
});

test('explicit lock outside pool is respected, but taken or banned locks are not built', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.poolOnly = true;
  s.myChamp = c.Ahri;
  assert.equal(E.computeLocalAnalysis().champ.name, 'Ahri');
  s.enemies[2] = c.Ahri;
  assert.match(E.computeLocalAnalysis().unavailableReason, /Locked champion/);
  s.enemies[2] = null;
  s.excludedCounters.add('Ahri');
  assert.equal(E.computeLocalAnalysis().champ, null);
});

test('no-eligible result renders actionable empty state, rather than crashing', () => {
  const out = { innerHTML: '', classList: { remove() {} } };
  const c = vm.createContext({
    state: { poolOnly: true, excludedCounters: new Set(['Ahri']), myChamp: null },
    document: { getElementById: id => id === 'analyzer-output' ? out : null },
    escapeHtml: x => String(x),
  });
  c.window = c;
  vm.runInContext(readFileSync(new URL('../web/ui/draft-results.js', import.meta.url), 'utf8'), c);
  c.renderAnalyzerOutput({ champ: null, unavailableReason: 'No champion in pool' }, { scroll: false });
  assert.match(out.innerHTML, /No eligible counter/);
  assert.match(out.innerHTML, /No champion in pool/);
  assert.match(out.innerHTML, /toggle-pool-only/);
  assert.match(out.innerHTML, /clear-excluded-counters/);
});

test('sustain and poke previews agree; situational rune cards match guide build swaps', () => {
  const E = make(), c = E.CHAMPS();
  for (const [name, role] of [['Ahri', 'primary'], ['Lux', 'Mid'], ['Sona', 'primary']]) {
    const sustain = E.previewCounterBuild(c[name], 'sustain', role);
    const poke = E.previewCounterBuild(c[name], 'poke', role);
    assert.deepEqual(sustain.runeSwaps, poke.runeSwaps);
    const cards = E.computeSituationalRuneCards(c[name], role);
    assert.ok(cards.some(x => x.mode === 'sustain' && x.newRune === 'Second Wind'), name);
    for (const card of cards) {
      const guide = E.previewCounterBuild(c[name], card.mode, role);
      assert.ok(guide.runeSwaps.some(x => x.oldRune === card.oldRune && x.newRune === card.newRune));
    }
  }
});

function draft(E, name, lane, enemies, manual, partner, partnerSpell) {
  const c = E.CHAMPS();
  const enemySlots = enemies.map(n => c[n]);
  const threats = new Set(manual);
  return E.applyThreatsToBuild(c[name], threats, c[name].altBuilds?.[lane] ? lane : 'primary', {
    myRole: lane, enemies: enemySlots, enemySlots,
    manualThreats: threats, fedEnemies: new Set(),
    allyPartner: partner ? c[partner] : null, allyPartnerSpell: partnerSpell
  });
}
const spells = b => b.spellsObj.map(x => x.name);
test('manual CC does not force Cleanse against five known enemies without removable hard holds', () => {
  const E = make();
  const enemies = ['Malphite', 'Vi', 'Yasuo', 'Ezreal', 'Janna'];
  assert.ok(enemies.every(n => E.cleansableSeconds(E.CHAMPS()[n]) === 0));
  const build = draft(E, 'Jinx', 'Dragon', enemies, ['cc']);
  assert.ok(!spells(build).includes('Cleanse'));
  assert.ok(spells(draft(E, 'Jinx', 'Dragon', [...enemies.slice(0, 4), 'Leona'], ['cc'])).includes('Cleanse'));
  assert.ok(spells(draft(E, 'Jinx', 'Dragon', enemies.slice(0, 3), ['cc'])).includes('Cleanse'));
  assert.ok(spells(E.previewCounterBuild(E.CHAMPS().Jinx, 'cc')).includes('Cleanse'));
});

test('bot spells prevent double Heal, and counter spells never remove jungle Smite', () => {
  const E = make();
  assert.deepEqual(spells(draft(E, 'Sona', 'Support', [], [], 'Jinx', 'Heal')), ['Flash', 'Ignite']);
  assert.deepEqual(spells(draft(E, 'Vi', 'Jungle', ['Malphite', 'Jax', 'Yasuo', 'Ezreal', 'Leona'], ['cc','burst'])), ['Flash','Smite']);
});

test('measured On-Hit start buys HP damage earlier against a full tank draft without inventing a core', () => {
  const E = make(), c = E.CHAMPS(), champ = c["Kog'Maw"], enemies = ['Dr. Mundo','Sion','Ornn','Maokai','Shen'].map(n => c[n]);
  const run = (team, extra = {}, h = champ) => E.applyThreatsToBuild(h, new Set(['tanks']), 'primary', {myRole:'Dragon', enemies:team, ...extra});
  const usual = run([]), adapted = run(enemies);
  assert.ok(adapted.strategy);
  assert.ok(adapted.activeBuildObj.core.slice(0,3).includes('Blade of the Ruined King'));
  assert.deepEqual([...adapted.activeBuildObj.core].sort(), [...usual.activeBuildObj.core].sort());
  assert.equal(run(enemies.slice(0,4)).strategy, null);
  assert.equal(run(enemies, {}, c.Ashe).strategy, null);
  const lock = { champ:champ.name, lane:'Dragon', team:enemies.map(e=>e.name).sort().join(), core:usual.activeBuildObj.core };
  const locked = run(enemies, {strategyLock:lock});
  assert.deepEqual(locked.activeBuildObj.core, usual.activeBuildObj.core);
});

test('a melee HP shred item does not masquerade as armor penetration', () => {
  const E = make(), c = E.CHAMPS(), foes = ['Dr. Mundo','Sion','Ornn','Maokai','Shen'].map(n=>c[n]);
  for (const name of ['Irelia','Jax','Warwick']) {
    const r = E.applyThreatsToBuild(c[name],new Set(['tanks']),'primary',{myRole:'Baron',enemies:foes});
    assert.ok(!r.notes.some(n=>/Kept (Blade of the Ruined King|Divine Sunderer).*for Armor Pen/.test(n)),name);
  }
});
