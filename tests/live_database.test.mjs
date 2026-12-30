import './lab.mjs';
// The engine on the database phones download today. The daily sync runs this file before publishing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { items, playDraft, random, randomDraft } from './helpers.mjs';

const engine = loadEngine(readDatabase());
const champs = Object.values(engine.CHAMPS());

function assertPlayable(build, label) {
  const names = items(build);
  assert.equal(names.length, 5, `${label}: ${names}`);
  build.items.forEach(x => assert.ok(x.why.basis.short && !/undefined|NaN/.test(x.why.answers + x.why.basis.text), `${label}: ${x.item}`));
  assert.equal(new Set(names).size, 5, `${label}: an item twice in ${names}`);
  names.forEach((name, i) => {
    assert.ok(engine.ITEMS()[name], `${label}: unknown item ${name}`);
    const clash = engine.findWrfExclusiveConflict(name, names, i);
    assert.equal(clash, null, `${label}: ${name} cannot be bought with ${clash?.item}`);
  });
  const runes = [build.keystone, ...build.primaryRunes, build.secondaryRune];
  assert.equal(new Set(runes.filter(Boolean)).size, 5, `${label}: runes ${runes}`);
  assert.equal(new Set(build.spellsObj.map(s => s.name)).size, 2, `${label}: spells`);
}

test('every champion has a playable build in every lane', () => {
  for (const c of champs) {
    for (const lane of c.lanes) {
      assertPlayable(engine.applyThreatsToBuild(c, new Set(), lane === c.lanes[0] ? 'primary' : lane), `${c.name} ${lane}`);
    }
  }
});

test('random drafts get playable builds and sensible picks', () => {
  const pick = random(2026);
  for (let i = 0; i < 1500; i++) {
    const draft = randomDraft(engine, pick);
    const label = `draft ${i}, ${draft.champ.name} ${draft.lane} against ${draft.enemies.map(e => e?.name || '-')}`;
    const { picks, build } = playDraft(engine, draft);
    assertPlayable(build, label);
    if (draft.lane === 'Jungle') assert.ok(build.spellsObj.some(s => s.name === 'Smite'), `${label}: no Smite`);
    assert.ok(picks.length >= 3, `${label}: ${picks.length} picks`);
    for (const p of picks) {
      assert.ok(p.champ.lanes.includes(draft.lane), `${label}: ${p.champ.name} does not play there`);
      assert.ok(!draft.enemies.includes(p.champ) && p.champ !== draft.allyPartner, `${label}: ${p.champ.name} is taken`);
      assert.ok(Number.isFinite(p.score), `${label}: score of ${p.champ.name}`);
      assert.ok(p.reasons.length && ['high', 'medium', 'low'].includes(p.confidence), label);
      for (const r of p.reasons) {
        assert.ok(['games', 'guide', 'estimate'].includes(r.source) && r.text && !/undefined|NaN|null/.test(r.text), `${label}: "${r.text}"`);
        if (r.source === 'estimate') assert.doesNotMatch(r.text, /\d/, `${label}: an estimate with a number`);
      }
    }
  }
});
