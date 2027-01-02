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

test('Done closes; a full team stays open without initiating a new analysis', () => {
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
    setPickerSearchOpen:noop, updatePickerHeaderTitle:noop, renderPickerEnemyChain:noop, renderPickerGrid:noop, document:{getElementById:()=>null},
    closePicker: (picked, cb) => {calls.close++; if(cb)cb();},
    runAnalysis: () => calls.compute++,
  });
  vm.runInContext(source, context);
  vm.runInContext(done, context);
  assert.deepEqual(calls,{close:1,compute:0,refresh:0});
  assert.equal(state.enemies.filter(Boolean).length,4);
  context.applyPickerSelection('Ashe');
  assert.equal(state.enemies[4].name,'Ashe');
  assert.deepEqual(calls,{close:1,compute:0,refresh:1});
  vm.runInContext(done, context);
  state.pickerTarget={type:'allyTeam'};
  vm.runInContext(done, context);
  assert.deepEqual(calls,{close:3,compute:0,refresh:1});
});

test('ally lane swaps preserve both heroes across duo and empty lanes, rejecting own lane', () => {
  const ui=readFileSync(path.join(ROOT,'web/ui/draft-board.js'),'utf8');
  const names=['Garen','Lux','Ahri','Ashe'], champs=Object.fromEntries(names.map(name=>[name,{name}]));
  const state={myRole:'Dragon',myChamp:champs.Ashe,teamAllies:{Baron:'Garen',Mid:'Ahri'},allyPartner:champs.Lux,allyPartnerSpell:'Heal',enemies:[]};
  const ctx=vm.createContext({state,ALL_ROLES:['Baron','Jungle','Mid','Dragon','Support'],knownDraftHero:name=>champs[name]||null,allyDuoLane:lane=>lane==='Dragon'?'Support':lane==='Support'?'Dragon':''});
  vm.runInContext(['allyPickerLanes','draftAllyAt','swapDraftAllies'].map(name=>ui.match(new RegExp('^function '+name+'[\\s\\S]*?^}','m'))[0]).join('\n'),ctx);
  assert.equal(ctx.swapDraftAllies('Baron','Support'),true);
  assert.deepEqual(JSON.parse(JSON.stringify(state.teamAllies)),{Baron:'Lux',Mid:'Ahri'});
  assert.equal(state.allyPartner.name,'Garen');assert.equal(state.allyPartnerSpell,null);
  assert.equal(ctx.swapDraftAllies('Support','Jungle'),true);
  assert.equal(state.allyPartner,null);assert.equal(state.teamAllies.Jungle,'Garen');
  assert.equal(ctx.swapDraftAllies('Jungle','Dragon'),false);
  assert.equal(ctx.swapDraftAllies('Support','Mid'),false);
  assert.equal(ctx.swapDraftAllies('Mid','Mid'),false);
  assert.deepEqual(new Set(Object.values(state.teamAllies)),new Set(['Lux','Ahri','Garen']));
});

test('team switch chooses an eligible empty lane, remembers the previous cursor, and never changes picks',()=>{
  const ui=readFileSync(path.join(ROOT,'web/ui/draft-board.js'),'utf8');
  const code=ui.match(/^function switchPickerTeam[\s\S]*?^}/m)[0];
  const roles=['Baron','Jungle','Mid','Dragon','Support'];
  const state={myRole:'Dragon',enemies:[{name:'Garen'},null,null,null,null],pickerTarget:{type:'enemy',slotIndex:2}};
  const allies={Baron:{name:'Ornn'}}, calls=[];
  const ctx=vm.createContext({state,ALL_ROLES:roles,ENEMY_SLOT_LANES:roles,pickerTeamSlots:{enemy:null,allyTeam:null},document:{getElementById:()=>({matches:()=>false})},allyPickerLanes:()=>roles.filter(l=>l!==state.myRole),draftAllyAt:l=>allies[l],openPicker:(type,slotIndex,opts)=>{calls.push([type,slotIndex,opts.keepOpen]);state.pickerTarget={type,slotIndex};}});
  vm.runInContext(code,ctx);
  const initial=JSON.stringify({enemies:state.enemies,allies});
  ctx.switchPickerTeam('allyTeam');assert.deepEqual(calls.at(-1),['allyTeam',1,true]);
  state.pickerTarget.slotIndex=4;
  ctx.switchPickerTeam('enemy');assert.deepEqual(calls.at(-1),['enemy',2,true]);
  ctx.switchPickerTeam('allyTeam');assert.deepEqual(calls.at(-1),['allyTeam',4,true]);
  ctx.switchPickerTeam('allyTeam');ctx.switchPickerTeam('myChamp');
  assert.equal(calls.length,3);
  assert.equal(JSON.stringify({enemies:state.enemies,allies}),initial);
});
