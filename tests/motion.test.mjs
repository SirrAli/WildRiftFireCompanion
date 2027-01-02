import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url), __dirname=fileURLToPath(new URL(".",import.meta.url));
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../web/ui/motion.js'),'utf8');
function fixture({overlay=false,reduced=false,stored={}}={}){
 const events=new Map(), globals=new Map(), data=new Map(Object.entries(stored));
 const style=()=>({setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}});
 const node=(tag='SECTION',cls=[])=>{
  const set=new Set(cls);
  return {tagName:tag,dataset:{},style:style(),inert:false,scrollWidth:360,clientWidth:360,
   classList:{add:(...x)=>x.forEach(y=>set.add(y)),remove:(...x)=>x.forEach(y=>set.delete(y)),contains:x=>set.has(x)},
   closest(sel){return sel==='main'?main:null;},getClientRects:()=>[{}],getBoundingClientRect:()=>({top:100,bottom:700,left:10,width:340,height:600}),
   getAttribute(){return null;},setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],scrollTop:0};
 };
 const main=node('MAIN'), guides=node(), draft=node('SECTION',['hidden']), tiers=node('SECTION',['hidden']), nav=node('NAV');
 guides.parentElement=main;draft.parentElement=main;tiers.parentElement=main;
 globals.set('view-guides',guides);globals.set('view-draft',draft);globals.set('view-tiers',tiers);
 const root=node('HTML'),undo=node('BUTTON'),redo=node('BUTTON');
 undo.dataset.motionHistory='undo';redo.dataset.motionHistory='redo';undo.disabled=true;redo.disabled=true;
 let active='guides',picks=[],computes=0,haptics=0;
 const doc={documentElement:root,activeElement:null,hidden:false,addEventListener:(k,f)=>{const a=events.get(k)||[];a.push(f);events.set(k,a);},
  querySelectorAll:s=>s==='[data-motion-history]'?[undo,redo]:[],getElementById:k=>globals.get(k)};
 const win={addEventListener:()=>{}};
 const sandbox={document:doc,window:win,innerWidth:360,innerHeight:800,performance:{now:()=>100},localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},matchMedia:()=>({matches:reduced,addEventListener(){}}),getComputedStyle:n=>({display:n.classList.contains('hidden')?'none':'block',overflowX:'visible'}),requestAnimationFrame:f=>f(),console};
 const motion=vm.runInNewContext(code+'\nMotion;',sandbox);
 motion.init({tabs:['guides','draft','tiers'],active:()=>active,overlay:()=>overlay,ready:()=>true,nav:()=>nav,navIndex:t=>['guides','draft','tiers'].indexOf(t),
  prepare:()=>{},scroll:()=>0,switch:t=>{globals.get('view-'+active).classList.add('hidden');active=t;globals.get('view-'+active).classList.remove('hidden');},
  haptic:()=>haptics++,modalIds:['modal'],inGame:()=>false,history:{capture:()=>picks,restore:p=>{picks=p;}}});
 const dispatch=(type,payload)=>{(events.get(type)||[]).forEach(fn=>fn(payload));};
 const touch=(type,x,y,target=globals.get('view-'+active),count=1)=>{
  const t={identifier:1,clientX:x,clientY:y};
  const ev={target,touches:type==='touchend'||type==='touchcancel'?[]:Array.from({length:count},()=>t),cancelable:true,preventDefault(){this.prevented=true;}};
  dispatch(type,ev);return ev;
 };
 const swipe=(a,b,y=350)=>{touch('touchstart',a,y);touch('touchmove',b,y);touch('touchend',b,y);};
 const pref=(key,value)=>{const target={dataset:{motionPref:key},type:typeof value==='boolean'?'checkbox':'select-one',checked:value,value};dispatch('change',{target});};
 return {motion,root,guides,draft,tiers,nav,undo,redo,touch,swipe,pref,active:()=>active,picks:()=>picks,setPicks:x=>{picks=x;motion.captureDraft();},computes:()=>computes,haptics:()=>haptics,data,dispatch,globals,node};
}
test('finger-tracked preview and cancellation release all temporary styles and never change tab',()=>{
 const f=fixture();f.touch('touchstart',285,350);assert.equal(f.touch('touchmove',135,350).prevented,true);
 assert.equal(f.guides.style.transform,'translate3d(-150px,0,0)');assert.equal(f.draft.classList.contains('motion-preview'),true);assert.equal(f.draft.inert,true);
 assert.ok(Number(f.nav.style['--nav-i'])>0);
 f.touch('touchcancel',135,350);assert.equal(f.active(),'guides');assert.equal(f.draft.classList.contains('hidden'),true);assert.equal(f.draft.inert,false);assert.equal(f.guides.style.transform,undefined);assert.equal(f.root.classList.contains('motion-paging'),false);
});
test('reduced motion preserves functional bidirectional swiping, rejects system edges and vertical motion',()=>{
 const f=fixture({reduced:true});f.swipe(12,290);assert.equal(f.active(),'guides');
 f.touch('touchstart',280,350);f.touch('touchmove',275,180);f.touch('touchend',275,180);assert.equal(f.active(),'guides');
 f.swipe(280,100);assert.equal(f.active(),'draft');f.swipe(100,280);assert.equal(f.active(),'guides');assert.equal(f.computes(),0);
});
test('settings are persisted, validated, and gesture disabled in overlay/multi-touch/modal',()=>{
 const f=fixture();f.pref('profile','light');f.pref('swipe',false);f.swipe(280,100);assert.equal(f.active(),'guides');
 assert.equal(JSON.parse(f.data.get('companion_motion_v1')).swipe,false);f.pref('swipe',true);
 f.globals.set('modal',f.node());f.swipe(280,100);assert.equal(f.active(),'guides');f.globals.delete('modal');
 f.touch('touchstart',280,350);f.touch('touchmove',100,350,undefined,2);f.touch('touchend',100,350);assert.equal(f.active(),'guides');
 f.swipe(280,100);assert.equal(f.active(),'draft');
 const overlay=fixture({overlay:true});overlay.swipe(280,100);assert.equal(overlay.active(),'guides');
 const corrupt=fixture({stored:{companion_motion_v1:'{"profile":"bad","swipe":"false"}'}});assert.equal(corrupt.root.dataset.motion,'ultra');
});
test('draft undo and redo are bounded, reversible, and discard forward history after new pick',()=>{
 const f=fixture();f.setPicks([]);f.setPicks(['a']);f.setPicks(['a','b']);assert.equal(f.undo.disabled,false);
 const click=b=>f.dispatch('click',{target:{closest:s=>s==='[data-motion-history]'?b:null}});
 click(f.undo);assert.equal(JSON.stringify(f.picks()),'["a"]');click(f.redo);assert.equal(JSON.stringify(f.picks()),'["a","b"]');
 click(f.undo);f.setPicks(['a','c']);assert.equal(f.redo.disabled,true);assert.equal(f.computes(),0);
});
