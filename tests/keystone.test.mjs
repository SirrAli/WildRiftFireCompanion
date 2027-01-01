import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';

const database = readDatabase();
const POKE = ['Mordekaiser','Ekko','Akali','Zeri','Senna'];
const CHASE = ['Darius',"Kha'Zix",'Zed','Samira','Nautilus'];
const HEAVY_CC = ['Malphite','Amumu','Lissandra','Ashe','Leona'];
const ALL_TANKS = ['Ornn','Rammus',"K'Sante",'Sion','Nautilus'];
function build(engine, champ, lane, names, options = {}) {
  const c = engine.CHAMPS(), slots = names.map(n => c[n] || null);
  const at = l => slots[engine.ENEMY_SLOT_LANES.indexOf(l)] || null;
  const duo = lane === 'Dragon' ? 'Support' : lane === 'Support' ? 'Dragon' : '';
  const ctx = { myRole: lane, enemies: slots.filter(Boolean), enemySlots: slots,
    directLaneOpp: at(lane), botPartnerOpp: duo ? at(duo) : null,
    allyPartner: null, manualThreats: new Set(), fedEnemies: new Set(), loadoutMode: 'base', ...options };
  Object.assign(engine.state, { myRole:lane, enemies:slots, manualThreats:ctx.manualThreats, fedEnemies:ctx.fedEnemies });
  return engine.applyThreatsToBuild(c[champ], engine.getCombinedThreats(), lane === c[champ].lanes[0] ? 'primary' : lane, ctx);
}
const page = a => [a.keystone,...a.primaryRunes,a.secondaryRune];
function legal(engine, names) {
  const map = engine.RUNE_ICON_MAP, tree = map[names[1]]?.tree;
  return names.length === 5 && new Set(names).size === 5 && map[names[0]]?.slot === -1
    && names.slice(1,4).every((n,i) => map[n]?.tree === tree && map[n]?.slot === i)
    && map[names[4]]?.slot >= 0 && map[names[4]]?.tree !== tree;
}

test('Smolder retains Fleet into Zeri/Senna poke, but Phase Rush is an explicit matchup swap into chase', () => {
  const e = loadEngine(database), c = e.CHAMPS().Smolder;
  assert.equal(e.getBaseBuild(c,'primary','Dragon').runes.keystone,'Fleet Footwork');
  const poke = build(e,'Smolder','Dragon',POKE);
  assert.equal(poke.keystone,'Fleet Footwork');
  assert.match(poke.keystoneDecision.reason,/Lane poke/);
  assert.ok(!poke.runeSwaps.some(x => x.slotType === 'keystone'));
  const chase = build(e,'Smolder','Dragon',CHASE);
  assert.equal(chase.keystone,'Phase Rush');
  assert.match(chase.keystoneDecision.reason,/does not remove hard CC/);
  assert.deepEqual(chase.runeSwaps.find(x => x.slotType==='keystone'),
    {oldRune:'Fleet Footwork',newRune:'Phase Rush',slotType:'keystone',reason:chase.keystoneDecision.reason});
  assert.ok(legal(e,page(chase)));
  assert.equal(build(e,'Smolder','Dragon',HEAVY_CC).keystone,'Fleet Footwork');
  assert.equal(build(e,'Smolder','Mid',POKE).keystone,'Fleet Footwork');
});

test('incomplete drafts, unsupported off-lanes and rare, invalid or much weaker alternative pages stay conservative', () => {
  const d = structuredClone(database), sm = d.champions.find(c => c.name === 'Smolder');
  const baseline = ['Fleet Footwork','Battle Zeal','Cut Down','Legend: Bloodline','Transcendence'];
  const alt = ['Phase Rush',...baseline.slice(1)];
  sm.measured.Dragon.runes = [[baseline,52,300],[alt,99,1],[['Phase Rush','Bone Plating',...baseline.slice(2)],99,300],
    [['Unknown Rune', ...baseline.slice(1)],99,300]];
  const e = loadEngine(d);
  assert.equal(build(e,'Smolder','Dragon',CHASE).keystone,'Fleet Footwork');
  sm.measured.Dragon.runes = [[baseline,55,300],[alt,40,300]];
  assert.equal(build(loadEngine(d),'Smolder','Dragon',CHASE).keystone,'Fleet Footwork');
  const current = loadEngine(database);
  assert.equal(build(current,'Smolder','Dragon',[null,'Ekko',null,null,null]).keystone,'Fleet Footwork');
  assert.equal(build(current,'Smolder','Mid',CHASE).keystone,'Fleet Footwork');
  const base = build(current,'Smolder','Dragon',[]);
  assert.equal(base.keystone,'Fleet Footwork'); assert.equal(base.keystoneDecision,null);
});

test('custom and On-Hit selections do not get automatic keystone choices', () => {
  const e = loadEngine(database), c = e.CHAMPS().Vayne;
  const original = e.getBaseBuild(c,'primary','Dragon');
  const own = {...original, name:'Own', runes:{...original.runes,keystone:'Fleet Footwork'}};
  e.state.customBuilds = {'Vayne|Dragon':{slots:{1:own}}};
  e.state.loadoutModes = {'Vayne|Dragon':'1'};
  const custom = build(e,'Vayne','Dragon',CHASE,{loadoutMode:'1'});
  assert.equal(custom.keystone,'Fleet Footwork');
  assert.equal(custom.keystoneDecision,null);
  const onhit = build(e,'Vayne','Dragon',CHASE,{loadoutMode:'onhit'});
  assert.equal(onhit.activeBuildObj.loadoutMode,'onhit');
  assert.equal(onhit.keystoneDecision,null);
  assert.ok(onhit.primaryRunes.includes('Legend: Alacrity'));
});

test('all champions, all lanes including off-meta, keep legal pages and use only supported lane alternatives', () => {
  const e = loadEngine(database), champs=Object.values(e.CHAMPS());
  let scenarios=0, swaps=0;
  for (const c of champs) for (const lane of e.ALL_ROLES) for (const team of [POKE,CHASE,ALL_TANKS]) {
    const names = team.map(name=>name===c.name?null:name);
    const b=build(e,c.name,lane,names);
    const label=c.name+' '+lane+' vs '+team.join(',');
    assert.ok(legal(e,page(b)),label+': '+page(b).join(','));
    const baseline=e.getBaseBuild(c,lane===c.lanes[0]?'primary':lane,lane).runes.keystone;
    if(b.keystone===baseline) assert.ok(!b.keystoneDecision?.swapped,label);
    else {
      swaps++;
      assert.ok(b.keystoneDecision?.swapped,label);
      assert.ok(c.measured?.[lane]?.runes?.some(([names,,w])=>names[0]===b.keystone&&w>=20),label);
      assert.ok(b.runeSwaps.some(x=>x.slotType==='keystone'&&x.oldRune===baseline&&x.newRune===b.keystone),label);
    }
    scenarios++;
  }
  assert.ok(scenarios>=champs.length*5*3);
  assert.ok(swaps>0,'must exercise alternative selection');
});

test('HUD carries actual analysis lane and keystone swap reason instead of stale selected lane', () => {
  const v = vm.createContext({window:{},state:{myRole:'Mid',inGameFocus:false}});
  vm.runInContext(readFileSync(new URL('../web/ui/overlay-bridge.js',import.meta.url),'utf8'),v);
  const p=v.buildOverlayPayloadFromAnalysis({champ:{name:'Smolder',lanes:['Dragon'],build:{}},draftLane:'Dragon',
    activeBuildObj:{},sustainText:'Fleet',items:[],keystone:'Phase Rush',primaryRunes:[],secondaryRune:'Bone Plating',
    keystoneDecision:{swapped:true,reason:'Chasing threats'}});
  assert.equal(p.activeLane,'Dragon'); assert.equal(p.runes[0].swapped,true); assert.equal(p.runes[0].reason,'Chasing threats');
});
