import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FROZEN_DATABASE = path.join(ROOT, 'eval/data/before-2026-12-16.database.json.gz');

/** Always the same "random" numbers, so a failing draft can be found again. */
export function random(seed) {
  let s = seed;
  return (n) => (s = (s * 48271) % 2147483647) % n;
}

/** A draft in which every champion plays one of their lanes; some enemy slots are still empty. */
export function randomDraft(engine, pick) {
  const champs = Object.values(engine.CHAMPS());
  const used = new Set();
  const draw = (lane) => {
    const pool = champs.filter(c => c.lanes.includes(lane) && !used.has(c.name));
    const c = pool[pick(pool.length)];
    used.add(c.name);
    return c;
  };
  const lane = engine.ENEMY_SLOT_LANES[pick(5)];
  const champ = draw(lane);
  const enemies = engine.ENEMY_SLOT_LANES.map(l => (pick(5) ? draw(l) : null));
  const partnerLane = { Dragon: 'Support', Support: 'Dragon' }[lane];
  const allyPartner = partnerLane && pick(2) ? draw(partnerLane) : null;
  return { lane, champ, enemies, allyPartner };
}

/** What the player would see for a draft. */
export function playDraft(engine, { lane, champ, enemies, allyPartner }) {
  const { state } = engine;
  Object.assign(state, { myRole: lane, enemies, allyPartner, manualThreats: new Set(), fedEnemies: new Set() });
  const threats = engine.getCombinedThreats();
  const known = enemies.filter(Boolean);
  const picks = engine.computeTop3Counters(lane, known, threats, allyPartner, enemies);
  const build = engine.applyThreatsToBuild(champ, threats, lane === champ.lanes[0] ? 'primary' : lane, {
    myRole: lane, enemies: known, allyPartner, fedEnemies: new Set(), manualThreats: new Set(),
  });
  return { picks, build };
}

export const items = (build) => build.items.map(x => x.item);
