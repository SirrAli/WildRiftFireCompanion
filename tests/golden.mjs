// The recorded answers to 80 drafts on a frozen database. A change in the engine that is not meant
// to change its answers must leave this file alone. After one that is, run
//   node tests/golden.mjs
// and read the difference in golden-drafts.json before committing it.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { FROZEN_DATABASE, items, playDraft, random, randomDraft, ROOT } from './helpers.mjs';

const FILE = path.join(ROOT, 'tests/golden-drafts.json');

export function playGoldenDrafts() {
  const engine = loadEngine(readDatabase(FROZEN_DATABASE));
  const pick = random(7);
  return Array.from({ length: 80 }, () => {
    const draft = randomDraft(engine, pick);
    const { picks, build } = playDraft(engine, draft);
    return {
      draft: `${draft.champ.name} ${draft.lane}${draft.allyPartner ? ` with ${draft.allyPartner.name}` : ''} against ${draft.enemies.map(e => e?.name || '-').join(', ')}`,
      picks: picks.map(p => p.champ.name).join(', '),
      items: items(build).join(', '),
      boots: build.bootT3,
      runes: [build.keystone, ...build.primaryRunes, build.secondaryRune].join(', '),
      spells: build.spellsObj.map(s => s.name).join(', '),
    };
  });
}

export const recordedDrafts = () => JSON.parse(readFileSync(FILE, 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(FILE, `${JSON.stringify(playGoldenDrafts(), null, 1)}\n`);
  console.log(`Recorded ${path.relative(ROOT, FILE)}`);
}
