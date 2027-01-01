import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadEngine,readDatabase} from '../scripts/load_engine.mjs';
import {random,randomDraft} from './helpers.mjs';
const fixed=['Kraken Slayer','Blade of the Ruined King',"Guinsoo's Rageblade",'Terminus'];
const flex="Wit's End",heal='Chempunk Chainsword';
const threats=['healing','shields','cc','ap','burst','tanks','crit','poke'];
const favorites=['Ashe','Varus','Caitlyn','Miss Fortune','Xayah','Sivir','Kalista','Tristana','Lucian','Jinx','Vayne','Ezreal','Smolder',"Kai'Sa",'Yunara','Zeri',"Kog'Maw"];
function verify(E,r,t,label){
 const core=r.items.map(x=>x.item);
 assert.equal(r.activeBuildObj.loadoutMode,'onhit',label);
 assert.deepEqual(core.slice(0,4),fixed,label);
 assert.deepEqual(r.activeBuildObj.core,[...fixed,flex],label);
 assert.ok(r.items.slice(0,4).every(x=>x.locked&&!x.swapped),label);
 assert.equal(r.playstyle,null,label);
 assert.equal(r.effectiveArchetype,'On-Hit',label);
 assert.ok(E.validOnHitFlex(core[4]),label);
 assert.ok(!core.some((n,i)=>E.findWrfExclusiveConflict(n,core,i,{includeAntiTags:true})),label);
 if(t.has('healing'))assert.equal(core[4],heal,label);
 if(!t.size)assert.equal(core[4],flex,label);
 assert.ok(r.spareItems.every(x=>x.targetIdx===4&&E.validOnHitFlex(x.item)&&x.replaceItem===core[4]),label);
 const page=[...r.primaryRunesObj,r.secondaryRuneObj];
 assert.equal(page.filter(x=>x.name==='Legend: Alacrity').length,1,label);
 assert.ok(page.find(x=>x.name==='Legend: Alacrity').locked,label);
 assert.ok(!page.some(x=>x.name==='Legend: Bloodline'||x.name==='Legend: Tenacity'),label);
 const rn=E.RUNE_ICON_MAP;
 assert.equal(rn[r.keystone]?.slot,-1,label);
 assert.ok(r.primaryRunes.every((n,i)=>rn[n]?.slot===i&&rn[n]?.tree===rn[r.primaryRunes[0]]?.tree),label);
 assert.ok(rn[r.secondaryRune]?.slot>=0&&rn[r.secondaryRune]?.tree!==rn[r.primaryRunes[0]]?.tree,label);
 assert.equal(E.ITEMS()[r.bootT3]?.category,'Boots',label);
}
test('fixed On-Hit core for every eligible champion/lane and every threat subset',()=>{
 const E=loadEngine(readDatabase()), heroes=E.CHAMPS();
 E.state.adcPlaystyle={enabled:true,attackSpeed:100,preferBlade:true};
 const eligible=Object.values(heroes).flatMap(h=>h.lanes.filter(lane=>E.canUseOnHitLane(h,lane)).map(lane=>({h,lane})));
 favorites.forEach(n=>assert.ok(eligible.some(({h,lane})=>h.name===n&&lane==='Dragon'),n));
 assert.deepEqual(eligible.filter(({lane})=>lane!=='Dragon').map(({h,lane})=>[h.name,lane]),[['Kindred','Jungle']]);
 let count=0;
 for(const {h,lane} of eligible){
  const role=h.lanes[0]===lane?'primary':lane;
  E.state.loadoutModes[h.name+'|'+lane]='onhit';
  for(let mask=0;mask<256;mask++){
   const t=new Set(threats.filter((_,i)=>mask&(1<<i)));
   const r=E.applyThreatsToBuild(h,t,role,{myRole:lane,enemies:[],manualThreats:t,fedEnemies:new Set(),loadoutMode:'onhit',playstyle:E.state.adcPlaystyle});
   verify(E,r,t,h.name+' '+lane+' '+[...t]);
   if(lane==='Jungle') assert.deepEqual(r.spellsObj.map(x=>[x.name,x.locked]),[['Flash',true],['Smite',true]]);
   count++;
  }
 }
 console.log('On-Hit combinations',count,'champion/lane pairs',eligible.length);
});
test('fixed On-Hit order survives real drafts, fed threats, and prior strategy lock',()=>{
 const E=loadEngine(readDatabase()), h=E.CHAMPS(), next=random(4360);
 const elig=Object.values(h).filter(x=>E.canUseOnHitLane(x,'Dragon'));let count=0;
 for(let i=0;i<500;i++){
  const d=randomDraft(E,next), champ=elig[next(elig.length)], enemies=d.enemies.filter(e=>e&&e.name!==champ.name), role=champ.lanes[0]==='Dragon'?'primary':'Dragon';
  Object.assign(E.state,{myRole:'Dragon',myChamp:champ,enemies,manualThreats:new Set(i%3?[]:['healing']),fedEnemies:new Set(enemies.filter((_,j)=>j===0).map(e=>e.name)),allyPartner:null});
  const t=E.getCombinedThreats(), strategyLock={champ:champ.name,lane:'Dragon',loadoutMode:'onhit',team:enemies.map(e=>e.name).sort().join(),core:[flex,...fixed].reverse(),profileOpening:[...fixed].reverse().slice(0,3)};
  const r=E.applyThreatsToBuild(champ,t,role,{myRole:'Dragon',enemies,manualThreats:E.state.manualThreats,fedEnemies:E.state.fedEnemies,loadoutMode:'onhit',strategyLock});
  verify(E,r,t,champ.name+' draft '+i);count++;
 }
 console.log('On-Hit real drafts',count);
});
test('mode is independent and fails safely when catalog changes',()=>{
 const db=readDatabase(), E=loadEngine(db), h=E.CHAMPS(), champ=h.Ashe;
 E.state.loadoutModes['Ashe|Dragon']='onhit';
 assert.equal(E.previewCounterBuild(champ,'base','primary').activeBuildObj.loadoutMode,'onhit');
 assert.equal(E.previewCounterBuild(champ,'base','primary','base').activeBuildObj.loadoutMode,'base');
 assert.equal(E.state.loadoutModes['Ashe|Dragon'],'onhit');
 assert.equal(E.previewCounterBuild(h.Garen,'base','primary','onhit').activeBuildObj.loadoutMode,'base');
 for(const invalid of [...fixed,'Mortal Reminder',"Lord Dominik's Regard",'Void Staff','unknown'])assert.equal(E.validOnHitFlex(invalid),false,invalid);
 assert.equal(E.validOnHitFlex(heal),true);
 db.blacklist={...db.blacklist,items:[...(db.blacklist?.items||[]),'Terminus']};
 E.useDatabase(db);
 assert.equal(E.canUseOnHitLane(E.CHAMPS().Ashe,'Dragon'),false);
 assert.equal(E.previewCounterBuild(E.CHAMPS().Ashe,'base','primary').activeBuildObj.loadoutMode,'base');
 assert.equal(E.state.loadoutModes['Ashe|Dragon'],'onhit');
});

test('On-Hit locks Alacrity in the legal primary or secondary position without editing other modes',()=>{
 const E=loadEngine(readDatabase()), heroes=E.CHAMPS();
 for(const name of ['Ashe','Samira']){
  const c=heroes[name],role=c.lanes[0]==='Dragon'?'primary':'Dragon';
  const before=structuredClone(E.getBaseBuild(c,role,'Dragon').runes);
  const other=E.previewCounterBuild(c,'base',role,'base');
  const on=E.previewCounterBuild(c,'base',role,'onhit');
  verify(E,on,new Set(),name);
  const runeTree=E.RUNE_ICON_MAP[before.primary[0]].tree;
  assert.equal(on.keystone,before.keystone);
  if(runeTree==='Precision'){
   assert.deepEqual(on.primaryRunes,[...before.primary.slice(0,2),'Legend: Alacrity']);
   assert.equal(on.secondaryRune,before.secondary);
  } else {
   assert.deepEqual(on.primaryRunes,before.primary);
   assert.equal(on.secondaryRune,'Legend: Alacrity');
  }
  E.state.loadoutModes[name+'|Dragon']='onhit';
  assert.deepEqual(E.getBaseBuild(c,role,'Dragon').runes,before);
  assert.deepEqual(E.previewCounterBuild(c,'base',role,'base'),other);
 }
});

test('On-Hit retains offensive default vs ordinary, sustained AP and mixed threats; Maw answers magic burst',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), champ=H.Vayne;
 const cases=[
  {team:['Garen','Lee Sin','Ziggs','Jinx','Braum'],want:flex,boot:"Berserker's Greaves"},
  {team:['Kennen','Lillia','Aurelion Sol','Caitlyn','Braum'],want:flex},
  {team:['Kennen','Fiddlesticks','Syndra','Caitlyn','Blitzcrank'],want:'Maw of Malmortius',boot:"Mercury's Treads"},
  {team:['Garen',"Kha'Zix",'Syndra','Caitlyn','Janna'],want:flex,boot:"Berserker's Greaves",spare:'Maw of Malmortius'},
  {team:['Garen','Lee Sin','Syndra','Caitlyn','Braum'],fed:['Syndra'],want:'Maw of Malmortius'},
  {team:['Riven',"Kha'Zix",'Zed','Caitlyn','Braum'],want:'Guardian Angel',boot:'Plated Steelcaps'},
  {team:['Riven','Fizz','Ziggs','Caitlyn','Braum'],want:flex,boot:"Berserker's Greaves"},
  {team:['Dr. Mundo','Lee Sin','Syndra','Caitlyn','Braum'],want:heal}
 ];
 for(const {team,fed=[],want,boot,spare} of cases){
  const enemies=team.map(n=>H[n]),draft={myRole:'Dragon',enemies,enemySlots:enemies,fedEnemies:new Set(fed),manualThreats:new Set(),loadoutMode:'onhit'};
  Object.assign(E.state,draft);const t=E.getCombinedThreats();
  const r=E.applyThreatsToBuild(champ,t,'primary',draft);verify(E,r,t,team.join());
  assert.equal(r.items[4].item,want,team.join());if(boot)assert.equal(r.bootT2,boot,team.join());
  if(spare)assert.ok(r.spareItems.some(x=>x.item===spare),team.join());
  if(want!==flex)assert.ok(r.spareItems.some(x=>x.item===flex),team.join()+' restore');
 }
 // Unlike the caster's normal guide, the user-selected On-Hit uses the AS boots even before a draft.
 const ez=H.Ezreal;assert.equal(E.previewCounterBuild(ez,'base','primary','onhit').bootT2,"Berserker's Greaves");
 assert.equal(E.previewCounterBuild(ez,'base','primary','onhit').bootT3,'Gunmetal Greaves');
 assert.equal(E.previewCounterBuild(ez,'base','primary','base').bootT2,E.getBaseBuild(ez,'primary','Dragon').bootT2);
});
test('Wits End is not idle and original offensive boots are retained across base, personalized and custom modes',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), c=H.Vayne, key=c.name+'|Dragon';
 // Future/live guides with Wit's End and the player's stored build should keep its DPS value even vs no AP.
 const base=structuredClone(E.getBaseBuild(c,'primary','Dragon'));
 const custom={...base,core:[...fixed,flex],name:'Wits fixture',bootT2:"Berserker's Greaves",bootT3:'Gunmetal Greaves'};
 c.build={...c.build,...structuredClone(custom)};c.measured={};
 E.state.customBuilds[key]={slots:{'1':structuredClone(custom)}};
 E.state.adcPlaystyle={enabled:true,attackSpeed:95,preferBlade:true,requireLifesteal:true};
 const enemies=['Garen','Lee Sin','Ziggs','Jinx','Braum'].map(n=>H[n]);
 for(const choice of ['base','personalized','1','onhit']){
  const draft={myRole:'Dragon',enemies,enemySlots:enemies,fedEnemies:new Set(),manualThreats:new Set(),loadoutMode:choice};
  Object.assign(E.state,draft);const t=E.getCombinedThreats();
  const r=E.applyThreatsToBuild(c,t,'primary',draft);
  assert.ok(r.items.some(x=>x.item===flex),choice+': '+r.items.map(x=>x.item));
  assert.equal(r.bootT2,"Berserker's Greaves",choice);
  const apBurst=['Kennen','Fiddlesticks','Syndra','Caitlyn','Blitzcrank'].map(n=>H[n]);
  Object.assign(draft,{enemies:apBurst,enemySlots:apBurst});Object.assign(E.state,draft);
  const burst=E.applyThreatsToBuild(c,E.getCombinedThreats(),'primary',draft);
  assert.ok(burst.items.some(x=>x.item==='Maw of Malmortius')||burst.spareItems.some(x=>x.item==='Maw of Malmortius'),choice+' AP burst');
  assert.equal(burst.bootT2,"Mercury's Treads",choice+' AP burst boots');
 }
});

test('shared boots policy preserves appropriate offensive boots and clear CC defense in every lane and loadout',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), defense=new Set(["Mercury's Treads",'Plated Steelcaps']);
 const balanced=['Jayce','Lee Sin','Ahri','Caitlyn','Yuumi'];
 const lockdown=['Nasus','Zed','Yone','Ashe','Seraphine'];
 const alternate=['Darius','Pantheon','Zed','Ashe','Leona'];
 E.state.adcPlaystyle={enabled:true,attackSpeed:95,preferBlade:true};let cases=0;
 for(const champ of Object.values(H))for(const lane of champ.lanes){
  const role=champ.lanes[0]===lane?'primary':lane,key=champ.name+'|'+lane;
  const base=E.getBaseBuild(champ,role,lane);
  E.state.customBuilds[key]={slots:{'1':{...structuredClone(base),name:'Audit custom'},'2':{...structuredClone(base),name:'Audit 2'},'3':{...structuredClone(base),name:'Audit 3'}}};
  const choices=['base','1','2','3',...(lane==='Dragon'?['personalized']:[]),...(E.canUseOnHitLane(champ,lane)?['onhit']:[])];
  for(const choice of choices){
   const t=new Set(),enemies=balanced.filter(n=>n!==champ.name).map(n=>H[n]);
   const draft={myRole:lane,enemies,manualThreats:t,fedEnemies:new Set(),loadoutMode:choice};
   Object.assign(E.state,draft);
   const r=E.applyThreatsToBuild(champ,E.getCombinedThreats(),role,draft);
   if(!defense.has(r.activeBuildObj.bootT2)) {
    assert.equal(r.bootT2,r.activeBuildObj.bootT2,champ.name+'/'+lane+'/'+choice+' balanced boots');
    assert.equal(r.bootT3,r.activeBuildObj.bootT3,champ.name+'/'+lane+'/'+choice+' balanced upgrade');
   }
   const heavy=lockdown.includes(champ.name)?alternate:lockdown;
   if(!heavy.includes(champ.name)){
    draft.enemies=heavy.map(n=>H[n]); Object.assign(E.state,draft);
    const danger=E.applyThreatsToBuild(champ,E.getCombinedThreats(),role,draft);
    assert.equal(danger.bootT2,"Mercury's Treads",champ.name+'/'+lane+'/'+choice+' heavy CC');
   }
   cases++;
  }
 }
 console.log('Every-lane boots audit',cases,'loadout cases');
});

test('Kindred Jungle: opt-in, saved selection, realistic counters and locked Smite',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), c=H.Kindred, key='Kindred|Jungle';
 assert.equal(E.canUseOnHitLane(c,'Jungle'),true);
 assert.equal(E.canUseOnHitLane(c,'Dragon'),false);
 assert.equal(E.canUseOnHitLane(H['Master Yi'],'Jungle'),false);
 E.state.adcPlaystyle={enabled:true,attackSpeed:95,preferBlade:true};
 const base=E.previewCounterBuild(c,'base','primary','base');
 assert.equal(E.previewCounterBuild(c,'base','primary').activeBuildObj.loadoutMode,'base');
 const custom={...structuredClone(c.build),name:'My Kindred'};
 E.state.customBuilds[key]={slots:{'1':custom}};
 E.state.loadoutModes[key]='onhit';
 const on=E.previewCounterBuild(c,'base','primary');
 verify(E,on,new Set(),'Kindred guide');
 assert.equal(on.bootT2,"Berserker's Greaves");
 assert.deepEqual(E.previewCounterBuild(c,'base','primary','base').items,base.items);
 assert.equal(E.previewCounterBuild(c,'base','primary','1').activeBuildObj.activeSlot,'1');
 assert.equal(E.state.loadoutModes[key],'onhit');
 const cases=[
  {team:['Garen','Lee Sin','Ziggs','Jinx','Braum'],want:flex,boot:"Berserker's Greaves"},
  {team:['Kennen','Lillia','Aurelion Sol','Caitlyn','Braum'],want:flex},
  {team:['Kennen','Fiddlesticks','Syndra','Caitlyn','Blitzcrank'],want:'Maw of Malmortius',boot:"Mercury's Treads"},
  {team:['Riven',"Kha'Zix",'Zed','Caitlyn','Braum'],want:'Guardian Angel',boot:'Plated Steelcaps'},
  {team:['Dr. Mundo','Lee Sin','Syndra','Caitlyn','Braum'],want:heal}
 ];
 const rng=random(4363);let count=0;
 function run(enemies,manualThreats,fedEnemies){
  Object.assign(E.state,{myRole:'Jungle',myChamp:c,enemies,manualThreats,fedEnemies,allyPartner:null});
  const t=E.getCombinedThreats(),r=E.computeLocalAnalysis();
  verify(E,r,t,'Kindred draft '+count);
  assert.equal(r.champ.name,'Kindred');
  assert.deepEqual(r.spellsObj.map(x=>[x.name,x.locked]),[['Flash',true],['Smite',true]]);
  count++;
  return r;
 }
 for(const {team,want,boot} of cases){
  const r=run(team.map(n=>H[n]),new Set(),new Set());
  assert.equal(r.items[4].item,want,team.join());if(boot)assert.equal(r.bootT2,boot,team.join());
 }
 for(let i=0;i<150;i++){
  const d=randomDraft(E,rng),enemies=d.enemies.map(e=>e?.name==='Kindred'?null:e);
  run(enemies,new Set(i%4?[]:['healing']),new Set(enemies.filter(Boolean).slice(0,1).map(e=>e.name)));
 }
 assert.deepEqual(E.state.customBuilds[key].slots['1'],custom);
 assert.equal(E.state.loadoutModes[key],'onhit');
 console.log('Kindred Jungle draft cases',count);
});

test('FED damage priority reproduces the Xayah game and adapts all On-Hit eligible champions',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), s=E.state;
 const enemies=['Jayce','Hecarim','Ekko','Jhin','Brand'].map(n=>H[n]);
 const scenarios=[
   [[], 'Guardian Angel'],
   [['Ekko'], 'Maw of Malmortius'],
   [['Ekko','Brand'], 'Maw of Malmortius'],
   [['Brand'], 'Maw of Malmortius'],
   [['Jayce'], 'Guardian Angel'],
   [['Ekko','Jayce'], 'Guardian Angel'],
   [['Ekko','Brand','Jayce'], 'Maw of Malmortius'],
   [['Ekko','Brand','Hecarim'],heal],
   [[], 'Guardian Angel']
 ];
 const eligible=Object.values(H).flatMap(h=>h.lanes.filter(lane=>E.canUseOnHitLane(h,lane)).map(lane=>({h,lane})));
 let checks=0;
 for(const {h,lane} of eligible){
  // A draft cannot contain Jhin on both teams; Caitlyn is the same non-burst physical carry fixture.
  const opponentTeam=enemies.map(e=>e.name===h.name&&h.name==='Jhin'?H.Caitlyn:e);
  assert.ok(opponentTeam.every(e=>e.name!==h.name),h.name);
  Object.assign(s,{myRole:lane,myChamp:h,enemies:opponentTeam,allyPartner:null,manualThreats:new Set(),loadoutModes:{[h.name+'|'+lane]:'onhit'}});
  s.strategyLock={champ:h.name,lane,loadoutMode:'onhit',team:opponentTeam.map(e=>e.name).sort().join(),core:[...fixed,flex],t:Date.now()};
  for(const [fed,want] of scenarios){
   s.fedEnemies=new Set(fed);
   const r=E.computeLocalAnalysis(), label=h.name+' '+lane+' FED '+fed.join();
   verify(E,r,E.getCombinedThreats(),label);
   assert.equal(r.champ.name,h.name,label);
   assert.equal(r.items[4].item,want,label);
   assert.equal(r.bootT2,"Mercury's Treads",label);
   if(want==='Maw of Malmortius'){
    for(const name of fed.filter(n=>n==='Ekko'||n==='Brand')) assert.ok(r.items[4].reason.includes(name+' (FED)'),label);
    assert.ok(r.spareItems.some(x=>x.item==='Guardian Angel'),label+' physical alternative');
    assert.ok(r.spareItems.some(x=>x.item===flex),label+' AS alternative');
   }
   if(lane==='Jungle') assert.deepEqual(r.spellsObj.map(x=>[x.name,x.locked]),[['Flash',true],['Smite',true]]);
   checks++;
  }
 }
 console.log('Exact FED draft audit:',checks,'cases across',eligible.length,'On-Hit champion/lane pairs');
});

test('FED tie favours marked burst over ordinary sources, but sustained AP is not mislabeled burst',()=>{
 const E=loadEngine(readDatabase()), H=E.CHAMPS(), s=E.state;
 Object.assign(s,{myRole:'Dragon',myChamp:H.Xayah,loadoutModes:{'Xayah|Dragon':'onhit'},allyPartner:null});
 // Use known three physical burst threats, with Ekko the sole marked burst source.
 s.enemies=['Riven',"Kha'Zix",'Ekko','Nilah','Braum'].map(n=>H[n]);
 s.fedEnemies=new Set(['Ekko']);
 assert.equal(E.computeLocalAnalysis().items[4].item,'Maw of Malmortius');
 s.enemies=['Kennen','Lillia','Aurelion Sol','Caitlyn','Braum'].map(n=>H[n]);s.fedEnemies=new Set(['Aurelion Sol']);
 assert.equal(E.computeLocalAnalysis().items[4].item,flex,'sustained AP keeps MR and AS');
});

test('Xayah FED threat updates Base, Personalized and custom loadouts without editing their saved core',()=>{
 const E=loadEngine(readDatabase()),H=E.CHAMPS(),s=E.state,c=H.Xayah,key='Xayah|Dragon';
 const enemies=['Jayce','Hecarim','Ekko','Jhin','Brand'].map(n=>H[n]);
 s.adcPlaystyle={enabled:true,attackSpeed:95,kiting:90,preferBlade:true,requireLifesteal:true};
 const base=E.getBaseBuild(c,'primary','Dragon');
 const custom={...structuredClone(base),name:'Fixed AS',core:[...fixed,flex]};
 s.customBuilds[key]={slots:{'1':structuredClone(custom),'2':structuredClone(custom),'3':structuredClone(custom)}};
 const original=structuredClone(s.customBuilds[key]);
 Object.assign(s,{myRole:'Dragon',myChamp:c,enemies,allyPartner:null});
 for(const mode of ['base','personalized','1','2','3']){
  s.loadoutModes[key]=mode;
  s.fedEnemies.clear();
  const before=E.computeLocalAnalysis();
  assert.ok(before.items.some(x=>x.item==='Guardian Angel'),mode);
  s.fedEnemies.add('Ekko');
  const after=E.computeLocalAnalysis();
  assert.ok(after.items.some(x=>x.item==='Maw of Malmortius'),mode);
  assert.ok(!after.items.some(x=>x.item==='Guardian Angel'),mode);
  assert.deepEqual(after.items.slice(0,2).map(x=>x.item),before.items.slice(0,2).map(x=>x.item),mode);
  assert.ok(!after.items.some((x,i)=>E.findWrfExclusiveConflict(x.item,after.items.map(x=>x.item),i,{includeAntiTags:true})),mode);
 }
 assert.deepEqual(s.customBuilds[key],original);
});
