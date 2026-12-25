// The page runs next to the Android bridge, so everything that can run in it is inside it, and names
// and addresses that come from other sites cannot add code to it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const html = read('app/src/main/assets/wrf_companion.html');

test('the page needs no script or stylesheet from the internet', () => {
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet|@import/i);
});

test('every class has a style: after adding a new one, run "npm run build"', () => {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\\/g, '');
  const markup = html.replace(/<style[\s\S]*?<\/style>/g, '');
  const used = new Set();
  for (const m of markup.matchAll(/class="((?:\$\{[^}]*\}|[^"])*)"/g))
    m[1].replace(/\S*\$\{[^}]*\}\S*/g, ' ').split(/\s+/).forEach(c => { if (/^-?[a-z][\w\-:./%[\]#(),]*$/i.test(c)) used.add(c); });
  // "dark" only switches Tailwind's mode. Tailwind has no such step for the others, so they never had a style.
  const hooks = new Set(['dark', 'py-0.2', 'bg-amber-500/8', 'bg-emerald-500/8']);
  assert.ok(used.size > 200);
  assert.deepEqual([...used].filter(c => !hooks.has(c) && !css.includes('.' + c)), []);
});

test('names and picture addresses cannot add code to the page', () => {
  const odd = `x"'><script>alert(1)</script>`;
  const context = vm.createContext({ DD_UNAVAILABLE_CHAMPS: new Set(), ITEMS_BY_NAME: { [odd]: { icon: { source: 'remote', url: odd } } }, DB: { ddragonPrimary: odd } });
  context.odd = odd;
  for (const file of ['engine/rune-map', 'ui/lane-icons', 'ui/images', 'ui/rune-spell-icons']) vm.runInContext(read(`web/${file}.js`), context);
  const tags = vm.runInContext('[renderItemImg(odd), renderChampImg({ name: odd, remoteIcon: odd }), renderRuneImg(odd), renderSpellImg("Flash")]', context);
  for (const tag of tags) {
    assert.doesNotMatch(tag, /<script/);
    assert.doesNotMatch(tag, /x"/);
  }
});

test('a page that fails to start asks for a repaired version', () => {
  const [, code] = html.match(/<script>([\s\S]*?)<\/script>/);
  const run = (started, stored = {}, search = '') => {
    const asked = [];
    let later;
    const window = { appStarted: started, AndroidBridge: { syncOtaDatabase: url => asked.push(url) } };
    vm.runInNewContext(code, {
      window, URLSearchParams, location: { search }, setTimeout: f => { later = f; },
      localStorage: { getItem: k => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } },
    });
    later?.();
    return asked;
  };
  assert.deepEqual(run(true), []);
  assert.deepEqual(run(undefined, {}, '?mode=overlay'), []);
  const stored = {};
  assert.deepEqual(run(undefined, stored), ['']);
  assert.deepEqual(run(undefined, stored), [], 'not again right away');
});
