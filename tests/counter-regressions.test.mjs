import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';

const make = () => loadEngine(readDatabase());
test('pool-only is an absolute constraint, including an empty or exhausted pool', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.poolOnly = true;
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.favorites.add('Ahri');
  assert.equal(E.computeLocalAnalysis().champ.name, 'Ahri');
  s.enemies[2] = c.Ahri;
  const unavailable = E.computeLocalAnalysis();
  assert.equal(unavailable.champ, null);
  assert.deepEqual(unavailable.top4, []);
  assert.match(unavailable.unavailableReason, /pool/);
  s.poolOnly = false;
  assert.notEqual(E.computeLocalAnalysis().champ.name, 'Ahri');
});

test('taken, banned and ally champions never reappear as fallback picks', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.excludedCounters = new Set(Object.values(c).filter(h => h.lanes.includes('Mid')).map(h => h.name));
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.excludedCounters.clear();
  s.myRole = 'Dragon';
  s.allyPartner = c.Ezreal;
  s.favorites.add('Ezreal');
  s.poolOnly = true;
  assert.equal(E.computeLocalAnalysis().champ, null);
  s.poolOnly = false;
  assert.ok(E.computeLocalAnalysis().top4.every(x => x.champ.name !== 'Ezreal'));
});

test('explicit lock outside pool is respected, but taken or banned locks are not built', () => {
  const E = make(), s = E.state, c = E.CHAMPS();
  s.myRole = 'Mid';
  s.poolOnly = true;
  s.myChamp = c.Ahri;
  assert.equal(E.computeLocalAnalysis().champ.name, 'Ahri');
  s.enemies[2] = c.Ahri;
  assert.match(E.computeLocalAnalysis().unavailableReason, /Locked champion/);
  s.enemies[2] = null;
  s.excludedCounters.add('Ahri');
  assert.equal(E.computeLocalAnalysis().champ, null);
});

test('no-eligible result renders actionable empty state, rather than crashing', () => {
  const out = { innerHTML: '', classList: { remove() {} } };
  const c = vm.createContext({
    state: { poolOnly: true, excludedCounters: new Set(['Ahri']), myChamp: null },
    document: { getElementById: id => id === 'analyzer-output' ? out : null },
    escapeHtml: x => String(x),
  });
  c.window = c;
  vm.runInContext(readFileSync(new URL('../web/ui/draft-results.js', import.meta.url), 'utf8'), c);
  c.renderAnalyzerOutput({ champ: null, unavailableReason: 'No champion in pool' }, { scroll: false });
  assert.match(out.innerHTML, /No eligible counter/);
  assert.match(out.innerHTML, /No champion in pool/);
  assert.match(out.innerHTML, /toggle-pool-only/);
  assert.match(out.innerHTML, /clear-excluded-counters/);
});

test('sustain and poke previews agree; situational rune cards match guide build swaps', () => {
  const E = make(), c = E.CHAMPS();
  for (const [name, role] of [['Ahri', 'primary'], ['Lux', 'Mid'], ['Sona', 'primary']]) {
    const sustain = E.previewCounterBuild(c[name], 'sustain', role);
    const poke = E.previewCounterBuild(c[name], 'poke', role);
    assert.deepEqual(sustain.runeSwaps, poke.runeSwaps);
    const cards = E.computeSituationalRuneCards(c[name], role);
    assert.ok(cards.some(x => x.mode === 'sustain' && x.newRune === 'Second Wind'), name);
    for (const card of cards) {
      const guide = E.previewCounterBuild(c[name], card.mode, role);
      assert.ok(guide.runeSwaps.some(x => x.oldRune === card.oldRune && x.newRune === card.newRune));
    }
  }
});

function draft(E, name, lane, enemies, manual, partner, partnerSpell) {
  const c = E.CHAMPS();
  const enemySlots = enemies.map(n => c[n]);
  const threats = new Set(manual);
  return E.applyThreatsToBuild(c[name], threats, c[name].altBuilds?.[lane] ? lane : 'primary', {
    myRole: lane, enemies: enemySlots, enemySlots,
    manualThreats: threats, fedEnemies: new Set(),
    allyPartner: partner ? c[partner] : null, allyPartnerSpell: partnerSpell
  });
}
const spells = b => b.spellsObj.map(x => x.name);
test('manual CC does not force Cleanse against five known enemies without removable hard holds', () => {
  const E = make();
  const enemies = ['Malphite', 'Vi', 'Yasuo', 'Ezreal', 'Janna'];
  assert.ok(enemies.every(n => E.cleansableSeconds(E.CHAMPS()[n]) === 0));
  const build = draft(E, 'Jinx', 'Dragon', enemies, ['cc']);
  assert.ok(!spells(build).includes('Cleanse'));
  assert.ok(spells(draft(E, 'Jinx', 'Dragon', [...enemies.slice(0, 4), 'Leona'], ['cc'])).includes('Cleanse'));
  assert.ok(spells(draft(E, 'Jinx', 'Dragon', enemies.slice(0, 3), ['cc'])).includes('Cleanse'));
  assert.ok(spells(E.previewCounterBuild(E.CHAMPS().Jinx, 'cc')).includes('Cleanse'));
});

test('bot spells prevent double Heal, and counter spells never remove jungle Smite', () => {
  const E = make();
  assert.deepEqual(spells(draft(E, 'Sona', 'Support', [], [], 'Jinx', 'Heal')), ['Flash', 'Ignite']);
  assert.deepEqual(spells(draft(E, 'Vi', 'Jungle', ['Malphite', 'Jax', 'Yasuo', 'Ezreal', 'Leona'], ['cc','burst'])), ['Flash','Smite']);
});

test('measured On-Hit start buys HP damage earlier against a full tank draft without inventing a core', () => {
  const E = make(), c = E.CHAMPS(), champ = c["Kog'Maw"], enemies = ['Dr. Mundo','Sion','Ornn','Maokai','Shen'].map(n => c[n]);
  const run = (team, extra = {}, h = champ) => E.applyThreatsToBuild(h, new Set(['tanks']), 'primary', {myRole:'Dragon', enemies:team, ...extra});
  const usual = run([]), adapted = run(enemies);
  assert.ok(adapted.strategy);
  assert.ok(adapted.activeBuildObj.core.slice(0,3).includes('Blade of the Ruined King'));
  assert.deepEqual([...adapted.activeBuildObj.core].sort(), [...usual.activeBuildObj.core].sort());
  assert.equal(run(enemies.slice(0,4)).strategy, null);
  assert.equal(run(enemies, {}, c.Ashe).strategy, null);
  const lock = { champ:champ.name, lane:'Dragon', team:enemies.map(e=>e.name).sort().join(), core:usual.activeBuildObj.core };
  const locked = run(enemies, {strategyLock:lock});
  assert.deepEqual(locked.activeBuildObj.core, usual.activeBuildObj.core);
});

test('a melee HP shred item does not masquerade as armor penetration', () => {
  const E = make(), c = E.CHAMPS(), foes = ['Dr. Mundo','Sion','Ornn','Maokai','Shen'].map(n=>c[n]);
  for (const name of ['Irelia','Jax','Warwick']) {
    const r = E.applyThreatsToBuild(c[name],new Set(['tanks']),'primary',{myRole:'Baron',enemies:foes});
    assert.ok(!r.notes.some(n=>/Kept (Blade of the Ruined King|Divine Sunderer).*for Armor Pen/.test(n)),name);
  }
});

test('known allies complement damage and stay excluded; partial drafts do not invent team gaps', () => {
  const e=make(), c=e.CHAMPS(), selections={Baron:'Riven',Jungle:"Kha'Zix",Dragon:'Jinx',Support:'Janna'};
  const allies=e.confirmedTeamAllies('Mid',selections,null,[]);
  assert.equal(allies.length,4);
  assert.match(e.teamFitReasons(c.Ahri,'Mid',allies)[0].text,/adds magic damage/);
  assert.equal(e.teamFitReasons(c.Ahri,'Mid',allies.slice(0,2)).length,0);
  assert.ok(e.teamFitReasons(c.Ahri,'Mid',allies).reduce((sum,r)=>sum+r.points,0)<=1.25);
  const duplicate=e.confirmedTeamAllies('Mid',{...selections,Support:'Jinx'},null,[c.Riven]);
  assert.deepEqual(duplicate.map(a=>a.hero.name),["Kha'Zix",'Jinx']);
  const mine=e.confirmedTeamAllies('Mid',{Baron:'Yasuo',Jungle:'Zed',Dragon:'Jinx'},null,[]);
  const picks=e.computeTop3Counters('Mid',[],new Set(),null,null,mine);
  assert.ok(picks.every(p=>!mine.some(a=>a.hero.name===p.champ.name)));
});

test('confirmed AUTO champion remains locked in the match and expires correctly', () => {
  const e=make(),c=e.CHAMPS(),s=e.state;
  s.myRole='Mid';s.enemies=['Darius','Lee Sin','Lux','Jinx','Leona'].map(n=>c[n]);
  const team=s.enemies.map(h=>h.name).sort().join(),t=Date.now();
  s.matchHeroLock={hero:'Ahri',lane:'Mid',team,t};
  s.fedEnemies.add('Lux');assert.equal(e.computeLocalAnalysis().champ.name,'Ahri');
  assert.equal(e.lockedMatchHero(s.matchHeroLock,'Baron',s.enemies,t),null);
  assert.equal(e.lockedMatchHero(s.matchHeroLock,'Mid',s.enemies,t+41*60*1000),null);
});

test('purchase planner respects manually owned items, aliases, incompatible recommendations and full slots', () => {
  const e=make(),planned=["Lord Dominik's Regard",'Blade of the Ruined King','Guardian Angel'];
  const p=e.purchasePlan(planned,['Mortal Reminder','Blade of the Ruined King','Blade of the Ruined King','does-not-exist']);
  assert.deepEqual(p.owned,['Mortal Reminder','Blade of the Ruined King']);
  assert.deepEqual(p.blocked,["Lord Dominik's Regard"]);assert.equal(p.next,'Guardian Angel');
  const full=e.purchasePlan(planned,['Mortal Reminder','Blade of the Ruined King','Infinity Edge','Bloodthirster','Stormrazor']);
  assert.equal(full.free,0);assert.equal(full.next,null);
  const key='test',t=1000,record={key,t,owned:p.owned};
  assert.deepEqual(e.trackedInventory(record,'another',t),[]);
  assert.deepEqual(e.trackedInventory(record,key,t+41*60000),[]);
  assert.deepEqual(e.trackedInventory(record,key,t),p.owned);
});

test('Team Fit cannot use an enemy as ally partner or recommend an already selected other-lane ally',()=>{
  const e=make(), c=e.CHAMPS(), s=e.state;
  s.myRole='Dragon'; s.myChamp=c.Caitlyn;
  s.enemies=['Darius','Lee Sin','Ahri','Jinx','Milio'].map(n=>c[n]);
  s.allyPartner=c.Milio; s.allyPartnerSpell='Heal'; s.teamAllies={Mid:'Lux',Baron:'Caitlyn',Jungle:'Darius'};
  const r=e.computeLocalAnalysis();
  assert.equal(r.champ.name,'Caitlyn');
  assert.equal(r.allyPartner,null);
  assert.equal(r.allyPartnerSpell,null);
  assert.deepEqual(r.teammates.map(a=>a.hero.name),['Lux']);
  assert.ok(!r.bestPartners.some(p=>p.champ.name==='Lux'));
  assert.ok(r.top4.every(p=>!p.reasons.some(x=>/Duo with Milio|synergy with Milio/i.test(x.text))));
});
test('Quick Team Fit is optional, bounded, overrides automatic inference and preserves champion availability',()=>{
  const e=make(), c=e.CHAMPS(), s=e.state;
  const allies=e.confirmedTeamAllies('Mid',{Baron:'Riven',Jungle:"Kha'Zix",Dragon:'Jinx',Support:'Janna'},null,[]);
  assert.ok(e.teamFitReasons(c.Ahri,'Mid',allies,'auto').some(r=>r.text.includes('magic damage')));
  assert.equal(e.teamFitReasons(c.Ahri,'Mid',allies,'balanced').length,0);
  assert.ok(e.teamFitReasons(c.Ahri,'Mid',[],'magic').length>0);
  assert.ok(e.teamFitReasons(c.Ahri,'Mid',allies,'magic').every(r=>r.text.includes('requested')));
  s.myRole='Mid'; s.teamFitNeed='magic'; s.poolOnly=true; s.favorites.add('Ahri');
  s.enemies[2]=c.Ahri; assert.equal(e.computeLocalAnalysis().champ,null);
  for(const h of Object.values(c)) for(const lane of h.lanes) for(const need of ['auto','magic','physical','frontline','balanced','invalid']){
    const reasons=e.teamFitReasons(h,lane,allies,need);
    assert.ok(reasons.every(r=>r.source==='estimate'&&Number.isFinite(r.points)&&r.points>0));
    assert.ok(reasons.reduce((sum,r)=>sum+r.points,0)<=1.25);
  }
});
test('known tank and support damage participates in advanced team fit; invalid selections are ignored',()=>{
  const e=make(),c=e.CHAMPS();
  const allies=e.confirmedTeamAllies('Mid',{Baron:'Malphite',Jungle:'Riven',Dragon:'Jinx',Support:'Lux'},null,[]);
  assert.equal(allies.length,4);
  // A magic tank and mage support together mean this is not a pure physical team.
  assert.ok(!e.teamFitReasons(c.Ahri,'Mid',allies).some(r=>/adds magic damage/.test(r.text)));
  assert.deepEqual(e.confirmedTeamAllies('Mid',{Baron:'constructor',Jungle:'__proto__',Dragon:'Jinx',Support:'Jinx'},null,[]).map(a=>a.hero.name),['Jinx']);
});
