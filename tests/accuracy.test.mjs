// Keeps a later change from quietly making the picks worse than they were measured to be.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.mjs';

const data = (name) => path.join(ROOT, 'eval/data', `${name}.json.gz`);

for (const [before, results] of [
  ['before-2026-11-25.database', '2026-11-25-to-12-01.results'],
  ['before-2026-12-16.database', '2026-12-16-to-22.results'],
]) {
  test(`picks and builds on ${results}`, () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'eval/measure.mjs'), data(before), data(results)], { encoding: 'utf8' });
    const cells = (label) => out.split('\n').find(l => l.startsWith(`| ${label}`)).split('|').map(c => c.trim());
    const average = (label) => Number(cells(label)[7]);
    assert.ok(average("engine's first pick") >= 54, out);
    assert.ok(average("engine's first three") >= 53.4, out);
    assert.ok(average("engine's first three") > average('highest win rate, matchup ignored'), out);
    assert.ok(Number(cells('rune page')[7]) >= 0.3, out);
    assert.ok(Number(cells('first three items')[7]) >= 0.1, out);
    assert.ok(parseFloat(cells('start in a draft')[3]) <= 6, out);
  });
}
