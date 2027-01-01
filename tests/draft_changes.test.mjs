// Picking enemies (web/ui/draft-board.js): what a pick leaves behind.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const source = readFileSync(path.join(ROOT, 'web/ui/draft-board.js'), 'utf8').match(/^function applyPickerSelection[\s\S]*?^}/m)[0];

test('the fed mark goes with the enemy who is replaced, and stays with one who only changes lane', () => {
  const champs = Object.fromEntries(['Garen', 'Ahri', 'Jinx'].map(name => [name, { name }]));
  const noop = () => {};
  const state = { enemies: [champs.Garen, champs.Ahri, null, null, null], fedEnemies: new Set(['Garen', 'Ahri']), pickerTarget: { type: 'enemy', slotIndex: 0 } };
  const context = vm.createContext({
    state, CHAMPS_BY_NAME: champs, ENEMY_SLOT_LANES: ['Baron', 'Jungle', 'Mid', 'Dragon', 'Support'], document: { getElementById: () => null },
    recordChampPick: noop, renderDraftBoard: noop, refreshLiveAnalysisIfOpen: noop, setPickerSearchOpen: noop, updatePickerHeaderTitle: noop,
    renderPickerEnemyChain: noop, renderPickerGrid: noop, closePicker: noop,
  });
  vm.runInContext(source, context);
  context.applyPickerSelection('Jinx');
  assert.deepEqual([...state.fedEnemies], ['Ahri']);
  state.pickerTarget.slotIndex = 3;
  context.applyPickerSelection('Ahri');
  assert.deepEqual([state.enemies.map(e => e?.name), [...state.fedEnemies]], [['Jinx', undefined, undefined, 'Ahri', undefined], ['Ahri']]);
});

test('Done and the fifth enemy close without initiating a new analysis', () => {
  const ui = readFileSync(path.join(ROOT, 'web/ui/app.js'), 'utf8');
  const done = ui.match(/else if \(action === 'picker-done'\) \{([\s\S]*?)\n    \} else if/)[1];
  const calls = {close: 0, compute: 0, refresh: 0};
  const champs = ['Garen','Ahri','Jinx','Lux','Ashe'].map(name => ({name}));
  const noop = () => {};
  const state = {enemies: [...champs.slice(0,4),null], fedEnemies: new Set(), pickerTarget: {type:'enemy',slotIndex:4}};
  const context = vm.createContext({
    state, CHAMPS_BY_NAME: Object.fromEntries(champs.map(h=>[h.name,h])),
    ENEMY_SLOT_LANES: ['Baron','Jungle','Mid','Dragon','Support'],
    e: {stopPropagation: noop}, recordChampPick: noop, renderDraftBoard: noop,
    refreshLiveAnalysisIfOpen: () => calls.refresh++,
    closePicker: (picked, cb) => {calls.close++; if(cb)cb();},
    runAnalysis: () => calls.compute++,
  });
  vm.runInContext(source, context);
  vm.runInContext(done, context);
  assert.deepEqual(calls,{close:1,compute:0,refresh:0});
  assert.equal(state.enemies.filter(Boolean).length,4);
  context.applyPickerSelection('Ashe');
  assert.equal(state.enemies[4].name,'Ashe');
  assert.deepEqual(calls,{close:2,compute:0,refresh:1});
  vm.runInContext(done, context);
  state.pickerTarget={type:'allyTeam'};
  vm.runInContext(done, context);
  assert.deepEqual(calls,{close:4,compute:0,refresh:1});
});
