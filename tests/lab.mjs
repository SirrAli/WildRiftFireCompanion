import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEngine,readDatabase} from '../scripts/load_engine.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const makeEngine=()=>loadEngine(readDatabase());
test('Damage Lab • three real cores, positive costs and bounded, reproducible damage',()=>{
  const e=makeEngine();
  for (const [name,ids] of e.LAB_PRESETS) {
    const before=JSON.stringify(ids);
    for (const n of [1,2,3]) {
      const core=ids.slice(0,n);
      const a=e.labSimulate(core);
      assert.ok(a && a.cost>0 && a.damage>0 && a.damage<=5000,name);
      assert.deepEqual(a,e.labSimulate(core));
      assert.equal(a.names.length,n);
      if (a.stale) console.warn('::warning::Review Damage Lab effects for '+name);
    }
    assert.equal(before,JSON.stringify(ids));
  }
});

test('Damage Lab • penetration, attack intervals, crit and current HP effects use the training settings',()=>{
  const e=makeEngine();
  const p={armor:0, target:10000, speed:1, cap:1, seconds:2, ad:100, k:100, hp:1000, def:50, res:100};
  const id='Blade of the Ruined King';
  const a=e.labSimulate([id],p);
  if (!a.stale) {
    const strike=140, ratio=0.07;
    const first=strike+10000*ratio;
    assert.ok(Math.abs(a.damage-(first+strike+(10000-first)*ratio))<1e-6);
    assert.ok(e.labSimulate([id],{...p,melee:true}).damage>a.damage);
  } else assert.equal(a.effects.length,0);
  assert.equal(a.physicalEhp,1500);
  assert.equal(a.magicEhp,2000);
  assert.equal(a.hits,2);
  assert.ok(e.labSimulate([id],{...p,armor:200}).damage<a.damage);
  const kill=e.labSimulate([id],{...p,target:1});
  assert.equal(kill.damage,1);
  assert.equal(kill.kill,1);
  const crit=e.labSimulate(e.LAB_PRESETS[0][1],{...p,crit:100});
  assert.equal(crit.chance,1);
  const pen=e.labSimulate(['Lord Dominik\'s Regard'],{...p,armor:100});
  if (!pen.stale) assert.ok(Math.abs(pen.damage-2*135*1.25/1.65)<1e-6);
});

test('Damage Lab • invalid cores cannot borrow stats from missing, conflicting or duplicate items',()=>{
  const e=makeEngine();
  for (const ids of [[],['absent'],['Blade of the Ruined King','Blade of the Ruined King'],["Terminus","Mortal Reminder"]]) assert.equal(e.labSimulate(ids),null);
  const result=e.labSimulate(['Blade of the Ruined King'],{ad:Infinity,armor:-4,seconds:1e7,speed:1e8,hp:'',res:NaN});
  assert.ok(Number.isFinite(result.dps) && result.hits<=150);
});

test('Damage Lab • a changed description or patch disables affected mechanics',()=>{
  const e=makeEngine();
  const ids=e.LAB_PRESETS[1][1];
  const it=e.ITEMS()[ids[0]];
  it.passive='Changed';
  const a=e.labSimulate(ids);
  assert.ok(a.stale);
  assert.ok(!a.effects.includes('blade'));
  e.useDatabase({...readDatabase(),patch:'new'});
  const b=e.labSimulate(ids);
  assert.equal(b.patchOK,false);
  assert.equal(b.effects.length,0);
});

test('Security • WebViews stay local, updates remain bounded, action revisions are pinned',()=>{
  const read=file=>fs.readFileSync(path.resolve(root,file),'utf8');
  const manifest=read('app/src/main/AndroidManifest.xml');
  assert.match(manifest,/android:usesCleartextTraffic="false"/);
  assert.match(manifest,/android:dataExtractionRules="@xml\/extraction_rules"/);
  const src='app/src/main/java/com/wildriftfire/companion/';
  for (const file of [src+'MainActivity.kt','overlay/src/main/java/com/companion/overlay/OverlayService.kt']) {
    const code=read(file);
    for (const guard of ['allowFileAccess = false','allowContentAccess = false','MIXED_CONTENT_NEVER_ALLOW','uri.encodedAuthority == "appassets.androidplatform.net"']) assert.ok(code.includes(guard),file+' '+guard);
  }
  const ota=read(src+'OtaFetch.kt');
  assert.ok(ota.includes('followRedirects(false)') && ota.includes('request(MAX_BYTES + 1)'));
  for (const name of fs.readdirSync(path.resolve(root,'.github/workflows'))) {
    for(const [,action] of read('.github/workflows/'+name).matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm))
      assert.match(action,/^[\w./-]+@[a-f0-9]{40}$/,name+' '+action);
  }
});
