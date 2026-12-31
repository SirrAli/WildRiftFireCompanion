import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadEngine,readDatabase} from '../scripts/load_engine.mjs';

test('all champion lanes and loadouts consistently resolve in guide, temporary HUD and matchup engine',()=>{
  const E=loadEngine(readDatabase()), heroes=E.CHAMPS(), items=E.ITEMS(), rn=E.RUNE_ICON_MAP;
  const modes=['base','healing','shields','crit','burst','cc','tanks','sustain'];
  const p={enabled:true,preferBlade:true,requireLifesteal:true};
  E.state.adcPlaystyle=p;
  let cases=0,lanes=0,personal=0;
  const signatures = r => JSON.stringify([r.items.map(x=>x.item),r.bootT3,r.keystone,r.primaryRunes,r.secondaryRune,r.spellsObj.map(x=>x.name),r.playstyle?.family||null,r.activeBuildObj.loadoutMode]);
  for(const champ of Object.values(heroes))for(const lane of champ.lanes) {
    lanes++;
    const role=lane===champ.lanes[0]?'primary':lane, key=champ.name+'|'+lane;
    const base=E.getBaseBuild(champ,role,lane);
    const slots=Object.fromEntries(['1','2','3'].map(id=>[id,{...structuredClone(base),name:'Test '+id,core:base.core.slice(Number(id)).concat(base.core.slice(0,Number(id)))}]));
    E.state.customBuilds[key]={slots};
    const original=structuredClone(slots);
    for(const mode of modes)for(const choice of ['base','1','2','3',...(lane==='Dragon'?['personalized','onhit']:E.canUseOnHitLane(champ,lane)?['onhit']:[])]) {
      E.state.loadoutModes[key]=choice;
      const label=champ.name+'/'+lane+'/'+mode+'/'+choice;
      const a=E.previewCounterBuild(champ,mode,role),b=E.previewCounterBuild(champ,mode,role,choice);
      assert.equal(signatures(a),signatures(b),label+' HUD/guide disagreement');
      const threats=new Set(mode==='base'?[]:[mode==='sustain'?'poke':mode]);
      const c=E.applyThreatsToBuild(champ,threats,role,{myRole:lane,enemies:[],manualThreats:threats,fedEnemies:new Set(),playstyle:p});
      assert.equal(signatures(a),signatures(c),label+' draft disagreement');
      const core=a.items.map(x=>x.item);
      assert.equal(core.length,5,label);
      assert.equal(new Set(core).size,5,label);
      assert.ok(core.every(n=>items[n]&&items[n].category!=='Boots'),label);
      assert.ok(items[a.bootT3]?.category==='Boots',label);
      assert.equal(new Set(a.spellsObj.map(x=>x.name)).size,2,label);
      assert.equal(rn[a.keystone]?.slot,-1,label);
      a.primaryRunes.forEach((n,i)=>assert.ok(rn[n]?.slot===i&&rn[n]?.tree===rn[a.primaryRunes[0]]?.tree,label));
      assert.ok(rn[a.secondaryRune]?.slot>=0&&rn[a.secondaryRune]?.tree!==rn[a.primaryRunes[0]]?.tree,label);
      assert.ok(!core.some((n,i)=>E.findWrfExclusiveConflict(n,core,i)),label+' conflicting items');
      if(choice==='personalized'&&a.playstyle)personal++;
      else if(choice==='personalized')assert.equal(a.activeBuildObj.loadoutMode,'base',label);
      else if(choice==='onhit'){
        assert.equal(a.playstyle,null,label);
        assert.equal(a.activeBuildObj.loadoutMode,E.canUseOnHitLane(champ,lane)?'onhit':'base',label);
      }
      else if(choice==='base')assert.equal(a.playstyle,null,label);
      else {
        assert.equal(a.playstyle,null,label);
        assert.equal(a.activeBuildObj.activeSlot,choice,label);
        assert.deepEqual(a.activeBuildObj.core,slots[choice].core,label);
      }
      cases++;
    }
    assert.deepEqual(E.state.customBuilds[key].slots,original);
  }
  console.log('Loadout audit',JSON.stringify({champions:Object.keys(heroes).length,lanes,cases,personal}));
});

test('actual draft snapshots respect all saved selections and retain the ranking',()=>{
  const E=loadEngine(readDatabase()), heroes=E.CHAMPS();
  const p={enabled:true}; E.state.adcPlaystyle=p;
  const teams=[['Sion','Maokai','Ornn','Draven','Shen'],['Malphite','Vi','Akali','Samira','Leona'],['Dr. Mundo','Warwick','Vladimir','Nilah','Soraka']];
  let count=0;
  for(const hero of Object.values(heroes).filter(h=>h.lanes.includes('Dragon')||h.name==='Kindred'))for(const team of teams){
    if(team.includes(hero.name))continue;
    const lane=hero.name==='Kindred'?'Jungle':'Dragon';
    E.state.myRole=lane; E.state.myChamp=hero; E.state.enemies=team.map(n=>heroes[n]);
    const key=hero.name+'|'+lane,role=hero.lanes[0]===lane?'primary':lane;
    const base=E.getBaseBuild(hero,role,lane);
    E.state.customBuilds[key]={slots:Object.fromEntries(['1','2','3'].map(id=>[id,{...structuredClone(base),name:'Test '+id}]))};
    E.state.loadoutModes[key]='base';
    const original=E.computeLocalAnalysis();
    for(const choice of ['base',...(lane==='Dragon'?['personalized']:[]),'onhit','1','2','3']){
      E.state.loadoutModes[key]=choice;
      const r=E.computeLocalAnalysis();
      assert.equal(r.champ.name,hero.name);
      assert.deepEqual(r.top4,original.top4);
      assert.equal(new Set(r.items.map(x=>x.item)).size,5);
      if(r.playstyle)original.items.forEach((x,i)=>{if(x.locked||x.swapped)assert.equal(r.items[i].item,x.item)});
      if(['1','2','3'].includes(choice)){assert.equal(r.activeBuildObj.activeSlot,choice);assert.equal(r.playstyle,null);}
      if(choice==='base')assert.equal(r.playstyle,null);
      count++;
    }
  }
  console.log('Full draft audit',count);
});
