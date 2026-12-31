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
  const result=run('Ashe',[],[],{playstyle:{...profile, preferBlade:false}});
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

const families = [
  ['On-Hit', ["Kai'Sa", 'Kalista', 'Varus', 'Vayne', "Kog'Maw"]],
  ['Attack Speed + Crit', ['Ashe', 'Jinx', 'Tristana', 'Yunara', 'Zeri']],
  ['Crit + Ability Synergy', ['Xayah', 'Sivir', 'Lucian']],
  ['AD + Crit', ['Caitlyn', 'Miss Fortune']],
  ['Caster ADC', ['Ezreal', 'Smolder']]
];
test('five families cover the 17 Dragon picks in six draft situations without changing locked answers', () => {
  const teams = [
    [], ['Sion','Maokai','Ornn','Draven','Shen'], ['Garen','Lee Sin','Ahri','Jhin','Lux'],
    ['Malphite','Vi','Akali','Samira','Leona'], ['Dr. Mundo','Warwick','Vladimir','Nilah','Soraka'],
    ['Gwen','Lillia','Ziggs','Jhin','Lulu']
  ];
  const engine = loadEngine(readDatabase()), roster = engine.CHAMPS();
  for (const team of teams) {
    const enemies = team.map(n => roster[n]);
    assert.ok(enemies.every(Boolean));
    Object.assign(engine.state, {myRole:'Dragon',enemies});
    const threats = engine.getCombinedThreats();
    for (const [family, heroes] of families) for (const hero of heroes) {
      const h = roster[hero];
      const draft = playstyle => engine.applyThreatsToBuild(h, threats, h.altBuilds?.Dragon ? 'Dragon' : 'primary', {
        myRole:'Dragon', enemies, enemySlots:enemies, directLaneOpp:enemies[3], botPartnerOpp:enemies[4],
        manualThreats:new Set(), fedEnemies:new Set(), playstyle
      });
      const full = draft(null), custom = draft(profile);
      const label = hero + ' versus ' + team.join('/');
      assert.equal(custom.playstyle.family, family, label);
      assert.ok(custom.playstyle.focus.length, label);
      assert.equal(new Set(names(custom)).size,5,label);
      full.items.forEach((slot,i) => {
        if (slot.locked || slot.swapped) assert.equal(custom.items[i].item, slot.item, label);
      });
      for (const item of names(full).filter(n => ["Guinsoo's Rageblade", "Amaranth's Twinguard",
        'Navori Quickblades','Essence Reaver','Infinity Edge','Trinity Force','Muramana','Spear of Shojin'].includes(n))) {
        assert.ok(names(custom).includes(item), label + ' lost ' + item);
      }
      if (family === 'Caster ADC') assert.deepEqual(custom.primaryRunes,full.primaryRunes,label);
      if (!custom.playstyle.lifestealItems.length) {
        const why=custom.playstyle.tradeoffs.find(t => t.includes('No safe Lifesteal'));
        assert.ok(names(custom).slice(3).every(item => why?.includes(item)),label);
      }
    }
  }
});

test('a synced Varus Crit build follows its new core instead of forcing On-Hit', () => {
  const db=readDatabase(), h=db.champions.find(x=>x.name==='Varus');
  const b=h.altBuilds?.Dragon || h.build;
  b.core=['Stormrazor','Yun Tal Wildarrows','Infinity Edge',"Lord Dominik's Regard",'Bloodthirster'];
  const engine=loadEngine(db);
  const result=engine.applyThreatsToBuild(engine.CHAMPS().Varus,new Set(),'primary',{myRole:'Dragon',enemies:[],playstyle:profile});
  assert.equal(result.effectiveArchetype,'Crit');
  assert.notEqual(result.playstyle.family,'On-Hit');
  assert.deepEqual(names(result),b.core);
});

test('On-Hit prioritizes Blade in an open slot, while a caster preserves its cooldown core',()=>{
  const db=readDatabase();
  const demo = (hero,core) => {
    const champ=db.champions.find(h=>h.name===hero);
    const b=champ.altBuilds?.Dragon || champ.build;
    b.core=core;
    champ.measured={};
    const engine=loadEngine(db);
    return engine.applyThreatsToBuild(engine.CHAMPS()[hero],new Set(),'primary',{myRole:'Dragon',enemies:[],playstyle:profile});
  };
  const hit=demo('Vayne',['Kraken Slayer',"Guinsoo's Rageblade",'Terminus','Statikk Shiv',"Amaranth's Twinguard"]);
  assert.equal(names(hit)[3],'Blade of the Ruined King');
  assert.equal(names(hit)[4],"Amaranth's Twinguard");
  const caster=demo('Smolder',['Muramana','Trinity Force',"Serylda's Grudge",'Spear of Shojin','Guardian Angel']);
  assert.deepEqual(names(caster).slice(3),['Spear of Shojin','Guardian Angel']);
  assert.ok(caster.playstyle.tradeoffs.some(t=>t.includes('Spear of Shojin (core)')&&t.includes('Guardian Angel (defense)')));
});

test('Dragon guide uses the saved profile in the neutral preview and seven matchup modes', () => {
  const engine = loadEngine(readDatabase()), roster = engine.CHAMPS();
  const modes = ['base','healing','shields','crit','burst','cc','tanks','sustain'];
  // Guides work before a Draft is created and while a different lane is open.
  engine.state.myRole = 'Mid';
  for (const [family, heroes] of families) for (const hero of heroes) {
    const h = roster[hero], role = h.lanes[0] === 'Dragon' ? 'primary' : 'Dragon';
    for (const mode of modes) {
      const label = hero + '/' + mode;
      engine.state.adcPlaystyle = null;
      const original = engine.previewCounterBuild(h, mode, role);
      assert.equal(original.playstyle, null, label);
      engine.state.adcPlaystyle = profile;
      const guide = engine.previewCounterBuild(h, mode, role);
      const needs = new Set(mode === 'base' ? [] : [mode === 'sustain' ? 'poke' : mode]);
      const draft = engine.applyThreatsToBuild(h, needs, role, {myRole:'Dragon', enemies:[], manualThreats:needs, fedEnemies:new Set(), playstyle:profile});
      assert.equal(guide.playstyle?.family, family, label);
      assert.deepEqual(names(guide),names(draft), label);
      assert.deepEqual(guide.primaryRunesObj, draft.primaryRunesObj, label);
      assert.deepEqual(guide.secondaryRuneObj, draft.secondaryRuneObj, label);
      assert.equal(guide.bootT3, original.bootT3, label);
      original.items.forEach((x,i) => {
        if (x.swapped || x.locked) assert.equal(guide.items[i].item, x.item, label);
      });
    }
  }
  assert.equal(engine.previewCounterBuild(roster.Ahri, 'burst', 'Mid').playstyle, null);
  assert.equal(engine.previewCounterBuild(roster.Ziggs, 'base', 'Dragon').playstyle, null);
});

test('guide respects saved weights, rune preference and all three custom slots', () => {
  const engine = loadEngine(readDatabase()), ashe = engine.CHAMPS().Ashe, key = 'Ashe|Dragon';
  engine.state.adcPlaystyle = {...profile, legendRune:'auto'};
  const preview = () => engine.previewCounterBuild(ashe,'base');
  assert.equal(preview().playstyle.legendRune,'Legend: Bloodline');
  engine.state.adcPlaystyle = profile;
  assert.equal(preview().playstyle.legendRune,'Legend: Alacrity');
  const slots = Object.fromEntries(['1','2','3'].map(id=>[id, {...structuredClone(ashe.build), name:'Saved '+id}]));
  engine.state.customBuilds[key] = {slots};
  const before = structuredClone(slots);
  for(const id of Object.keys(slots)) {
    engine.state.loadoutModes[key]=id;
    assert.equal(preview().playstyle,null);
    assert.equal(preview().activeBuildObj.activeSlotLabel,'Saved '+id);
    engine.state.loadoutModes[key]='base';
    assert.equal(preview().playstyle,null);
    engine.state.loadoutModes[key]='personalized';
    assert.equal(preview().playstyle.family,'Attack Speed + Crit');
  }
  assert.deepEqual(slots,before);
});

test('one-time Base picker choices leave saved guide, custom slots and shared preferences untouched', () => {
  const engine=loadEngine(readDatabase()), champ=engine.CHAMPS().Vayne;
  const base=engine.getBaseBuild(champ,'primary','Dragon');
  const slots=Object.fromEntries(['1','2','3'].map(id => {
    const i=Number(id);
    return [id,{...base,name:'Choice '+id,core:base.core.slice(i).concat(base.core.slice(0,i))}];
  }));
  Object.assign(engine.state,{customBuilds:{'Vayne|Dragon':{slots}}, loadoutModes:{'Vayne|Dragon':'2'}});
  const preview=choice=>engine.previewCounterBuild(champ,'base','primary',choice);
  for(const enabled of [true,false]) {
    engine.state.adcPlaystyle={...profile,enabled};
    const before=structuredClone(engine.state);
    assert.deepEqual(names(preview('base')),base.core);
    assert.equal(preview('base').playstyle,null);
    assert.equal(preview('personalized').items[1].item,'Blade of the Ruined King');
    assert.equal(preview('personalized').playstyle.family,'On-Hit');
    for(const id of Object.keys(slots)){
      assert.deepEqual(names(preview(id)),slots[id].core);
      assert.equal(preview(id).playstyle,null);
    }
    assert.equal(preview().activeBuildObj.activeSlot,'2');
    assert.deepEqual(engine.state,before);
  }
});

test('a personalized rune is shown on the rune page, not as a situational rune counter', () => {
  const engine=loadEngine(readDatabase()), c=engine.CHAMPS().Vayne;
  engine.state.adcPlaystyle=profile;
  const cc=engine.previewCounterBuild(c,'cc');
  assert.ok(cc.runeSwaps.some(x=>x.newRune==='Legend: Alacrity' && x.fromProfile));
  const cards=engine.computeSituationalRuneCards(c);
  assert.ok(cards.some(x=>x.mode==='cc' && x.newRune==='Perseverance'));
  assert.ok(cards.some(x=>x.mode==='sustain' && x.newRune==='Second Wind'));
  assert.ok(!cards.some(x=>x.newRune==='Legend: Alacrity'));
});

test('bad optional values fall back without losing valid custom choices or overwriting stored records', () => {
  const engine=loadEngine(readDatabase()), c=engine.CHAMPS().Vayne, key='Vayne|Dragon';
  const slots={
    '1':{...structuredClone(c.build),name:9,core:[...c.build.core].reverse(),runes:{primary:[{},42,null]},spells:[null,2],skillOrder:6,bootT3:'Missing boots'},
    '2':{...structuredClone(c.build),name:'Missing',core:['Not in the current database',...c.build.core.slice(1)]},
    '3':{...structuredClone(c.build),name:'My build'}
  };
  engine.state.customBuilds[key]={slots};
  const before=structuredClone(slots);
  const one=engine.previewCounterBuild(c,'base','primary','1');
  assert.deepEqual(names(one),slots['1'].core);
  assert.deepEqual(one.primaryRunes,c.build.runes.primary);
  assert.equal(one.bootT3,c.build.bootT3);
  assert.deepEqual(one.activeBuildObj.spells,c.build.spells);
  assert.equal(one.activeBuildObj.activeSlotLabel,'Custom 1');
  assert.equal(one.activeBuildObj.customSlots['2'],undefined);
  assert.equal(engine.previewCounterBuild(c,'base','primary','3').activeBuildObj.activeSlotLabel,'My build');
  assert.deepEqual(engine.state.customBuilds[key].slots,before);
});

test('invalid profile data cannot disable counter protection, change lanes or replace a saved build',()=>{
  const engine=loadEngine(readDatabase()), vayne=engine.CHAMPS().Vayne;
  const original=engine.previewCounterBuild(vayne,'tanks');
  for (const bad of [null,42,'yes',[],{enabled:'true'}, {attackSpeed:Infinity,enabled:0}]) {
    engine.state.adcPlaystyle=bad;
    assert.deepEqual(engine.previewCounterBuild(vayne,'tanks'),original);
  }
  engine.state.adcPlaystyle={enabled:true,preserveCounterItems:false,attackSpeed:999,kiting:-50,
    sustainedDps:NaN,survivability:Infinity,legendRune:'unknown'};
  const result=engine.previewCounterBuild(vayne,'tanks');
  original.items.forEach((x,i)=>{if(x.locked||x.swapped)assert.equal(result.items[i].item,x.item)});
  assert.equal(engine.previewCounterBuild(vayne,'base','Baron').playstyle,null);
});

test('early sustain follows champion fit in the guide and the one-time floating picker',()=>{
  const engine=loadEngine(readDatabase()), blade='Blade of the Ruined King';
  engine.state.adcPlaystyle={enabled:false};
  const open = (hero,choice) => engine.previewCounterBuild(engine.CHAMPS()[hero],'base','primary',choice);
  for(const [hero,second,third] of [
    ['Ashe',"Runaan's Hurricane",blade], ['Jinx',"Runaan's Hurricane",blade],
    ['Tristana','Yun Tal Wildarrows',blade],['Yunara',"Runaan's Hurricane",blade],
    ['Xayah','Navori Quickblades','Bloodthirster'],['Sivir','Navori Quickblades','Bloodthirster'],
    ['Caitlyn','Rapid Firecannon','Bloodthirster'],['Ezreal','Trinity Force',blade]
  ]) {
    const base=names(open(hero,'base')), personal=open(hero,'personalized');
    assert.deepEqual(names(personal).slice(1,3),[second,third],hero);
    assert.deepEqual(names(open(hero)),base,hero);
    assert.ok(personal.playstyle.lifestealItems.includes(third),hero);
    assert.ok(personal.playstyle.changes.some(n=>n.includes(second)),hero);
  }
  assert.equal(engine.state.adcPlaystyle.enabled,false);
});

test('fight preference, opt-out, fallback and locked penetration survive personalization',()=>{
  const blade='Blade of the Ruined King';
  const ashe=(prefs,threats=[])=>run('Ashe',threats,[],{playstyle:{...profile,...prefs}});
  for(const [fightStyle,second] of [['auto',"Runaan's Hurricane"],['team',"Runaan's Hurricane"],
      ['duel','Phantom Dancer'],['range','Rapid Firecannon'],['invalid',"Runaan's Hurricane"]]){
    assert.deepEqual(names(ashe({fightStyle})).slice(1,3),[second,blade]);
  }
  assert.equal(names(ashe({preferBlade:false}))[2],'Bloodthirster');
  assert.equal(names(ashe({attackSpeed:0}))[1],'Yun Tal Wildarrows');
  assert.equal(names(ashe({},['poke']))[1],'Rapid Firecannon');
  const tanks=ashe({},['tanks']);
  assert.equal(tanks.items[2].item,"Lord Dominik's Regard");
  assert.equal(tanks.items[4].item,blade);
  assert.ok(tanks.playstyle.tradeoffs.some(n=>n.includes('#5')));
  const db=readDatabase();
  db.blacklist={...db.blacklist,items:[...(db.blacklist?.items||[]),blade]};
  const engine=loadEngine(db);
  engine.state.adcPlaystyle=profile;
  const fallback=engine.previewCounterBuild(engine.CHAMPS().Ashe,'base');
  assert.equal(names(fallback)[2],'Bloodthirster');
  assert.equal(names(fallback).includes(blade),false);
});

test('in-game refresh revalidates a personalized start without accepting arbitrary saved items',()=>{
  const enemies=['Garen','Lee Sin','Ahri','Jhin','Lux'];
  const draft=strategyLock=>run('Ashe',[],enemies,{playstyle:profile,strategyLock});
  const initial=draft(null);
  const lock={champ:'Ashe',lane:'Dragon',team:[...enemies].sort().join(),core:initial.activeBuildObj.core.slice(),
    profileOpening:initial.playstyle.opening};
  assert.deepEqual(lock.profileOpening,names(initial).slice(0,3));
  assert.deepEqual(names(draft(lock)),names(initial));
  for(const profileOpening of [null, ['bad','data','here']]){
    const result=draft({...lock,profileOpening});
    assert.deepEqual(names(result).slice(0,3),lock.core.slice(0,3));
  }
});

test('independent saved choices across champion and lane, with one-time HUD choices and safe fallback',()=>{
  const E=loadEngine(readDatabase()), heroes=E.CHAMPS();
  E.state.adcPlaystyle={...profile,enabled:true};
  E.state.loadoutModes={'Jhin|Dragon':'base','Zeri|Dragon':'personalized','Vayne|Baron':'base','Vayne|Dragon':'personalized'};
  const z=heroes.Zeri,j=heroes.Jhin,v=heroes.Vayne;
  const preview=(h,m='',lane='primary')=>E.previewCounterBuild(h,'base',lane,m);
  assert.equal(preview(j).playstyle,null);
  assert.ok(preview(z).playstyle);
  assert.ok(preview(v).playstyle);
  assert.equal(preview(v,'','Baron').playstyle,null);
  E.state.adcPlaystyle.enabled=false;
  assert.ok(preview(z).playstyle);
  assert.equal(preview(j).playstyle,null);
  const b=E.getBaseBuild(z,'primary','Dragon');
  E.state.customBuilds['Zeri|Dragon']={slots:{'1':{...b,name:'Mine'}}};
  E.state.loadoutModes['Zeri|Dragon']='1';
  assert.equal(preview(z).activeBuildObj.activeSlot,'1');
  assert.equal(preview(z).playstyle,null);
  assert.ok(preview(z,'personalized').playstyle);
  assert.equal(preview(z,'base').playstyle,null);
  assert.equal(preview(z).activeBuildObj.activeSlot,'1');
  E.state.loadoutModes['Zeri|Dragon']='2';
  assert.equal(preview(z).activeBuildObj.activeSlot,'base');
  assert.equal(preview(z).playstyle,null);
  E.state.loadoutModes['Zeri|Dragon']='personalized';
  assert.ok(preview(z).playstyle);
  assert.equal(preview(j).playstyle,null);
});

test('damaged custom records are kept but cannot activate invalid items, rune pages or spells',()=>{
  const E=loadEngine(readDatabase()), c=E.CHAMPS().Ashe, b=E.getBaseBuild(c,'primary','Dragon'), key='Ashe|Dragon';
  const broken=[
    {...b,core:['Gunmetal Greaves',...b.core.slice(1)]},
    {...b,core:['Mortal Reminder',"Lord Dominik's Regard",...b.core.filter(n=>!["Lord Dominik's Regard",'Mortal Reminder'].includes(n)).slice(0,3)]},
    {...b,core:[b.core[0],b.core[0],...b.core.slice(2)]}
  ];
  E.state.customBuilds[key]={slots:Object.fromEntries(broken.map((x,i)=>[String(i+1),x]))};
  const before=structuredClone(E.state.customBuilds);
  for(const choice of ['1','2','3']) {
    E.state.loadoutModes[key]=choice;
    const r=E.previewCounterBuild(c,'base');
    assert.equal(r.activeBuildObj.isCustom,false);
    assert.equal(r.playstyle,null);
  }
  assert.deepEqual(E.state.customBuilds,before);
  E.state.customBuilds[key]={slots:{'1':{...b,runes:{keystone:'<b>',primary:['Brutal','Brutal','Brutal'],secondary:'Brutal'},spells:['Flash','Flash'],bootT3:'Infinity Edge'}}};
  E.state.loadoutModes[key]='1';
  const r=E.previewCounterBuild(c,'base');
  assert.ok(r.activeBuildObj.isCustom);
  assert.deepEqual(r.activeBuildObj.runes,b.runes);
  assert.deepEqual(r.activeBuildObj.spells,b.spells);
  assert.equal(r.bootT3,b.bootT3);
});
