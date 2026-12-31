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
test('fixed On-Hit core for every eligible ADC and every threat subset',()=>{
 const E=loadEngine(readDatabase()), heroes=E.CHAMPS();
 E.state.adcPlaystyle={enabled:true,attackSpeed:100,preferBlade:true};
 const eligible=Object.values(heroes).filter(h=>E.canUseOnHitLane(h,'Dragon'));
 favorites.forEach(n=>assert.ok(eligible.some(h=>h.name===n),n));
 let count=0;
 for(const h of eligible){
  const role=h.lanes[0]==='Dragon'?'primary':'Dragon';
  E.state.loadoutModes[h.name+'|Dragon']='onhit';
  for(let mask=0;mask<256;mask++){
   const t=new Set(threats.filter((_,i)=>mask&(1<<i)));
   const r=E.applyThreatsToBuild(h,t,role,{myRole:'Dragon',enemies:[],manualThreats:t,fedEnemies:new Set(),loadoutMode:'onhit',playstyle:E.state.adcPlaystyle});
   verify(E,r,t,h.name+' '+[...t]);count++;
  }
 }
 console.log('On-Hit combinations',count,'ADC champions',eligible.length);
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
