import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
const E = loadEngine(readDatabase()), champs = E.CHAMPS();
const profile = { enabled: true, attackSpeed: 95, kiting: 90, sustainedDps: 85, survivability: 70, requireLifesteal: true, legendRune: 'alacrity', preserveCounterItems: true };
const names = r => r.items.map(s => s.item);
const run = (name, threats = [], enemies = [], opts = {}) => {
  const h = champs[name], lane = opts.myRole || 'Dragon', t = new Set(threats);
  const enemySlots = enemies.map(n => champs[n]);
  return E.applyThreatsToBuild(h,t,h.altBuilds?.[lane]?lane:'primary',{ myRole:lane, enemies:enemySlots, enemySlots,
    manualThreats:t, fedEnemies:new Set(), ...opts });
};
test('disabled or absent profile yields the unchanged counter result', () => {
  for (const h of Object.values(champs).filter(c=>c.lanes.includes('Dragon'))) {
    const baseline=run(h.name,['burst','healing','tanks']);
    assert.deepEqual(run(h.name,['burst','healing','tanks'],[],{playstyle:{...profile,enabled:false}}),baseline,h.name);
  }
});
test('Ashe can take Alacrity when an existing completed Lifesteal item provides sustain', () => {
  const result=run('Ashe',[],[],{playstyle:profile});
  assert.ok(result.playstyle.lifestealItems.includes('Bloodthirster'));
  assert.equal(result.playstyle.legendRune,'Legend: Alacrity');
  assert.ok(result.playstyle.changes.some(s=>s.includes('Alacrity')));
  assert.equal(result.items.length,5);
});
test('Vayne observed Kraken/Blade order and Alacrity are selectable; Jhin stays champion-specific', () => {
  const vayne=run('Vayne',[],[],{playstyle:profile});
  assert.deepEqual(names(vayne).slice(0,2),['Kraken Slayer','Blade of the Ruined King']);
  assert.equal(vayne.playstyle.legendRune,'Legend: Alacrity');
  assert.ok(names(vayne).slice(0,3).includes("Guinsoo's Rageblade"));
  const jhin=run('Jhin',[],[],{playstyle:profile});
  assert.equal(jhin.playstyle.legendRune,'Legend: Bloodline');
  assert.ok(jhin.playstyle.tradeoffs.some(t=>t.includes('champion preset')));
});
test('Dragon AP and other roles are unaffected; custom loadouts retain priority', () => {
  assert.deepEqual(run('Ziggs',[],[],{playstyle:profile}),run('Ziggs'));
  assert.deepEqual(run('Ahri',['burst'],[],{myRole:'Mid',playstyle:profile}),run('Ahri',['burst'],[],{myRole:'Mid'}));
  const c=champs.Ashe;
  E.state.customBuilds['Ashe|Dragon']={slots:{'1':{...structuredClone(c.build),name:'Original'}}};
  E.state.loadoutModes['Ashe|Dragon']='1';
  try {
    const custom=run('Ashe',['healing'],[],{playstyle:profile});
    assert.equal(custom.activeBuildObj.isCustom,true);
    assert.equal(custom.playstyle,null);
    assert.deepEqual(custom,run('Ashe',['healing']));
  } finally { delete E.state.customBuilds['Ashe|Dragon']; delete E.state.loadoutModes['Ashe|Dragon']; }
});
test('active in-game strategy lock beats preferred start order',()=>{
  const enemies=['Garen','Lee Sin','Ahri','Jinx','Lux'];
  const normal=run('Vayne',[],enemies);
  const lock={champ:'Vayne',lane:'Dragon',team:[...enemies].sort().join(),core:normal.activeBuildObj.core.slice()};
  const personalized=run('Vayne',[],enemies,{playstyle:profile,strategyLock:lock});
  assert.deepEqual(personalized.activeBuildObj.core,lock.core);
});
test('personalized drafts retain the original locked counter slots, boots, spells, crit floor and legal item groups',()=>{
  const scenarios=[
    [[],[]],
    [['healing'],['Dr. Mundo','Lee Sin','Ahri','Jinx','Soraka']],
    [['tanks'],['Dr. Mundo','Sion','Ornn','Maokai','Shen']],
    [['burst','cc'],['Malphite','Vi','Akali','Jinx','Leona']],
    [['ap','shields'],['Gwen','Lillia','Ahri','Ezreal','Lux']],
    [['healing','shields','cc','burst','tanks','crit','ap','poke'],[]],
  ];
  const isCrit=n=>/\+\d+%\s*Crit/i.test(E.ITEMS()[n]?.stats||'') || (E.ITEMS()[n]?.tags || []).includes('CRIT');
  for (const h of Object.values(champs).filter(c=>c.lanes.includes('Dragon'))) for (const [threats,enemies] of scenarios) {
    const baseline=run(h.name,threats,enemies), result=run(h.name,threats,enemies,{playstyle:profile});
    const label=h.name+' '+threats.join(',');
    assert.equal(result.items.length,5,label);
    assert.equal(new Set(names(result)).size,5,label);
    assert.equal(result.bootT3,baseline.bootT3,label);
    assert.deepEqual(result.spellsObj,baseline.spellsObj,label);
    baseline.items.forEach((slot,i)=>{
      if(slot.locked || slot.swapped) assert.equal(result.items[i].item,slot.item,label+' locked counter');
    });
    const before=names(baseline).filter(isCrit).length, after=names(result).filter(isCrit).length;
    if (baseline.effectiveArchetype === 'Crit' || baseline.activeBuildObj.core.filter(isCrit).length >= 3) assert.ok(after>=Math.min(3,before),label);
    for(const [i,name] of names(result).entries()) {
      const hit = E.findWrfExclusiveConflict(name,names(result),i,{includeAntiTags:true});
      if (hit) {
        const idx = names(baseline).indexOf(name);
        assert.ok(idx !== -1 && E.findWrfExclusiveConflict(name,names(baseline),idx,{includeAntiTags:true})?.item === hit.item,label+' introduced conflict');
      }
    }
    if(result.playstyle){
      if(!result.playstyle.lifestealItems.length) assert.ok(result.playstyle.tradeoffs.some(t=>t.includes('No safe Lifesteal')),label);
      const runePage=[result.keystone,...result.primaryRunes,result.secondaryRune];
      assert.equal(new Set(runePage).size,5,label);
      const primaryTree=E.RUNE_ICON_MAP[result.primaryRunes[0]].tree;
      result.primaryRunes.forEach((n,i)=>{assert.equal(E.RUNE_ICON_MAP[n].tree,primaryTree,label);assert.equal(E.RUNE_ICON_MAP[n].slot,i,label);});
      assert.notEqual(E.RUNE_ICON_MAP[result.secondaryRune]?.tree,primaryTree,label);
    }
  }
});
test('profile in actual draft analysis uses persisted state without altering hero ranking',()=>{
  E.state.myRole='Dragon';E.state.myChamp=champs.Ashe;E.state.enemies=[champs.Garen,champs['Lee Sin'],champs.Ahri,champs.Jinx,champs.Lux];
  E.state.adcPlaystyle=null;
  const baseline=E.computeLocalAnalysis();
  E.state.adcPlaystyle=profile;
  try {
    const result=E.computeLocalAnalysis();assert.ok(result.playstyle);assert.equal(result.champ.name,baseline.champ.name);
    assert.deepEqual(result.top4,baseline.top4);
  } finally {E.state.adcPlaystyle=null;}
});
