// The table of what every ability does to a carry (web/engine/champion-kits.js) against the ability texts it was
// read from. tests/ability-texts.json holds the texts from the guides, and the daily sync reports a champion who is
// not in it or whose text changed. After reading the new text into the table, `python3 scripts/ability_texts.py`
// saves it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('./ability-texts.json', import.meta.url), 'utf8'));
// The guide lists Hwei's ultimate under his third ability.
for (const row of TEXTS.Hwei) if (row[1] === 'Spiraling Despair') row[0] = '4';
const LINE = /^([P1-4]) (\w+)(?: (\d+)%)?(?: ([\d.]+)s)?(?: (always|fades))?(?: (own|if|rare): .+)?$/;
const WORDS = {
  stun: /stun|tunned/i, root: /\broot|immobiliz/i, charm: /charm/i, fear: /fear/i, taunt: /taunt/i, sleep: /asleep/i,
  polymorph: /polymorph/i, silence: /silenc|cannot attack or use/i, suppress: /suppress/i, blind: /blind/i,
  air: /knock|airborne|pull|drag|fling|into the air|launching nearby|throws them|towards yone|on either side/i,
  slow: /slow|movement speed by|shows enemies/i, trap: /inescapable|arena|banish/i,
  dash: /dash|leap|blink|jump|lunge|vault|charges|hop|teleport|flying|flies|pounce|untargetable|chases|tackles|pull|crosses|passes through|launching/i,
};
// The words that hold someone, where the text says so of an enemy champion.
const HOLDS = {
  stun: /stuns?\b|stunned|stunning|tunned/i, root: /\broots?\b|rooted|rooting/i, charm: /charms\b|charming/i,
  fear: /fears\b|feared|fearing/i, taunt: /taunts?\b|taunting/i, sleep: /fall Asleep|falls Asleep/i,
  polymorph: /polymorphs the enemy/i, silence: /silences\b|silencing|are silenced|silence the target/i, suppress: /suppress(es|ing)/i,
};
// Read by hand: these sentences are about minions, allies, the champion itself or another ability.
const NOT_ON_A_CARRY = new Set([
  'Aatrox 4 fear', 'Alistar P stun', "K'Sante 4 root", "Rek'Sai 3 root", 'Rumble P silence', 'Ryze 4 stun', 'Seraphine 3 stun',
  'Singed 2 root', 'Taliyah 1 stun', 'Vex 3 fear', 'Zyra P root', 'Maokai 2 fear',
]);

test('every champion has a line for what the abilities do, and every line can be read', () => {
  const engine = loadEngine(readDatabase());
  // A champion newer than the texts counts by the tag until somebody reads the abilities; the sync reports them.
  const missing = Object.keys(engine.CHAMPS()).filter(n => TEXTS[n] && !engine.CHAMPION_KITS[n]);
  assert.deepEqual(missing, []);
  const unread = Object.entries(engine.CHAMPION_KITS).flatMap(([n, lines]) => lines.filter(l => !LINE.test(l) || !WORDS[l.split(' ')[1]]).map(l => `${n}: ${l}`));
  assert.deepEqual(unread, []);
});

test('the table says what the ability texts say', () => {
  const { CHAMPION_KITS: kits } = loadEngine(readDatabase());
  const wrong = [];
  for (const [name, lines] of Object.entries(kits)) {
    const textOf = (key) => TEXTS[name].filter(([k]) => k === key).map(([, , text]) => text).join(' ');
    for (const line of lines) {
      const [, key, effect, percent, seconds] = line.match(LINE);
      const text = textOf(key);
      const hasNumber = (n, unit) => new RegExp(`(^|[^\\d.])${String(n).replace('.', '\\.')}(\\d*)?(\\.\\d+)?${unit}`).test(text);
      if (!WORDS[effect].test(text)) wrong.push(`${name} ${line}: the text names no ${effect}`);
      if (percent && !hasNumber(percent, ' ?%')) wrong.push(`${name} ${line}: no ${percent}% in the text`);
      if (seconds && !hasNumber(seconds, '(?!\\d)')) wrong.push(`${name} ${line}: no ${seconds} seconds in the text`);
    }
    for (const [key, , text] of TEXTS[name]) {
      for (const [effect, pattern] of Object.entries(HOLDS)) {
        if (pattern.test(text) && !lines.some(l => l.startsWith(`${key} ${effect}`)) && !NOT_ON_A_CARRY.has(`${name} ${key} ${effect}`)) {
          wrong.push(`${name} ${key}: the text has a ${effect} the table leaves out`);
        }
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('crowd control counts by what the abilities do, not by the tag', () => {
  const engine = loadEngine(readDatabase());
  const weight = (name) => engine.lockdownWeight(engine.CHAMPS()[name]);
  // Real matches: these held the carry in place.
  for (const name of ['Nasus', 'Ashe', 'Seraphine', 'Karma', 'Jhin', 'Leona']) assert.equal(weight(name), 1, name);
  // A trap, a wall, or under a second.
  for (const name of ['Caitlyn', 'Vayne', 'Camille', 'Nami']) assert.equal(weight(name), 0.5, name);
  // Knock-ups only: neither tenacity nor Cleanse answers them.
  for (const name of ['Yone', 'Yasuo', 'Malphite', 'Ornn', 'Zed']) assert.equal(weight(name), 0, name);
  assert.equal(engine.cleansableSeconds(engine.CHAMPS().Nasus), 0);
  assert.equal(engine.cleansableSeconds(engine.CHAMPS().Ashe), 3.5);
});
