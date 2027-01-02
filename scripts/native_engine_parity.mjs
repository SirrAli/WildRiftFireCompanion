// Generate a parity fixture from exactly the stable engine and database included
// in this build. Daily Sync can update the merge commit's stats independently.
import { loadEngine, readDatabase } from './load_engine.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const target = resolve(process.argv[2]);
const db = readDatabase();
const engine = loadEngine(db);
const c = engine.CHAMPS();
Object.assign(engine.state, {
  myRole:'Dragon', myChamp:c.Caitlyn, allyPartner:c.Braum,
  enemies:[c.Garen,c.Vi,null,null,c.Soraka],
  fedEnemies:new Set(['Vi']), manualThreats:new Set(['tanks'])
});
const r = engine.computeLocalAnalysis();
const fixture = {
  syncedAt: db.syncedAt,
  items:r.items.map(x=>x.item),
  runes:[r.keystone,...r.primaryRunes,r.secondaryRune],
  boot:r.bootT2,
  picks:r.top4.map(x=>x.champ.slug)
};
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(fixture));
