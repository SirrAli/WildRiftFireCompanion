// The floating window's draft (web/ui/storage-sync.js): kept for a few minutes after its page is gone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const source = readFileSync(path.join(ROOT, 'web/ui/storage-sync.js'), 'utf8');
const CHAMPS = Object.fromEntries(['Jinx', 'Thresh', 'Ahri'].map(name => [name, { name }]));

function openWindow(store, { overlay = true, minutesLater = 0 } = {}) {
  const now = Date.now() + minutesLater * 60_000;
  const context = vm.createContext({
    IS_OVERLAY_MODE: overlay, DB: {}, CHAMPS_BY_NAME: CHAMPS, ALL_ROLES: ['Mid', 'Dragon'], THREAT_DEFS: [{ id: 'healing' }],
    Date: class extends Date { static now() { return now; } },
    state: {
      myRole: 'Dragon', myChamp: null, allyPartner: null, allyPartnerSpell: null, enemies: [null, null, null, null, null],
      fedEnemies: new Set(), manualThreats: new Set(), excludedCounters: new Set(), lastAnalysis: null,
    },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    computeLocalAnalysis: () => ({ champ: CHAMPS.Jinx }), renderAnalyzerOutput: () => {}, renderDraftBoard: () => {},
  });
  context.window = context;
  vm.runInContext(source, context);
  context.saveOverlayDraft(); // the empty board drawn at start
  context.restoreOverlayDraft();
  return context;
}

function draftTwoEnemies(store) {
  const { state, saveOverlayDraft } = openWindow(store);
  Object.assign(state, { myRole: 'Mid', lastAnalysis: {}, poolOnly: true });
  state.enemies[3] = CHAMPS.Jinx;
  state.enemies[4] = CHAMPS.Thresh;
  state.fedEnemies.add('Jinx');
  saveOverlayDraft();
}

test('a window closed by mistake opens again with its draft and result', () => {
  const store = new Map();
  draftTwoEnemies(store);
  const { state } = openWindow(store, { minutesLater: 2 });
  assert.deepEqual([...state.enemies].map(e => e?.name), [undefined, undefined, undefined, 'Jinx', 'Thresh']);
  assert.equal(state.myRole, 'Mid');
  assert.equal(state.poolOnly, true);
  assert.deepEqual([...state.fedEnemies], ['Jinx']);
  assert.ok(state.lastAnalysis);
});

test('the next match starts empty', () => {
  const store = new Map();
  draftTwoEnemies(store);
  const { state } = openWindow(store, { minutesLater: 15 });
  assert.ok(state.enemies.every(e => !e));
  assert.equal(state.myRole, 'Dragon');
});

test('drawing the board again does not make an old draft younger', () => {
  const store = new Map();
  draftTwoEnemies(store);
  openWindow(store, { minutesLater: 8 }).saveOverlayDraft();
  const { state } = openWindow(store, { minutesLater: 15 });
  assert.ok(state.enemies.every(e => !e));
});

test('a champion that is gone from the database, or a broken save, is skipped', () => {
  const save = value => new Map([['wrf_overlay_draft_v1', value]]);
  const old = JSON.stringify({ t: Date.now(), myRole: 'Mid', enemies: ['Nobody', 'Ahri'], fed: ['Nobody'], threats: ['nothing'] });
  const { state } = openWindow(save(old));
  assert.deepEqual([...state.enemies].map(e => e?.name), [undefined, 'Ahri', undefined, undefined, undefined]);
  assert.equal(state.fedEnemies.size + state.manualThreats.size, 0);
  assert.ok(openWindow(save('{broken')).state.enemies.every(e => !e));
});
