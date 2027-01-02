import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url), __dirname=fileURLToPath(new URL(".",import.meta.url));
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../web/ui/motion.js'),'utf8');
function fixture({overlay=false,reduced=false,stored={},animated=false,pointer=false,shellMode=false}={}){
 const events=new Map(), globals=new Map(), data=new Map(Object.entries(stored)), animations=[];
 let now=100;
 const style=()=>({setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}});
 const node=(tag='SECTION',cls=[])=>{
  const set=new Set(cls);
  return {tagName:tag,dataset:{},style:style(),inert:false,scrollWidth:360,clientWidth:360,
   classList:{add:(...x)=>x.forEach(y=>set.add(y)),remove:(...x)=>x.forEach(y=>set.delete(y)),contains:x=>set.has(x)},
   closest(sel){return sel==='main'?main:null;},getClientRects:()=>[{}],getBoundingClientRect(){return {top:100,bottom:700,left:10+(Number(this.style.transform?.match(/translate3d\((-?[\d.]+)px/)?.[1])||0),width:340,height:600};},
   getAttribute(){return null;},setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],scrollTop:0};
 };
 const main=node('MAIN'), guides=node(), draft=node('SECTION',['hidden']), tiers=node('SECTION',['hidden']), nav=node('NAV');
 guides.parentElement=main;draft.parentElement=main;tiers.parentElement=main;
 if(animated) for(const n of [guides,draft,tiers]) n.animate=(frames,options)=>{
   let resolve,reject;
   const finished=new Promise((a,b)=>{resolve=a;reject=b;});
   const a={frames,options,finished,finish:resolve,cancel:()=>reject(Error('cancelled'))};
   animations.push(a);return a;
 };
 globals.set('view-guides',guides);globals.set('view-draft',draft);globals.set('view-tiers',tiers);
 const root=node('HTML'),undo=node('BUTTON'),redo=node('BUTTON');
 undo.dataset.motionHistory='undo';redo.dataset.motionHistory='redo';undo.disabled=true;redo.disabled=true;
 let active='guides',picks=[],computes=0,haptics=0,clearedPresses=0;
 const doc={documentElement:root,activeElement:null,hidden:false,addEventListener:(k,f)=>{const a=events.get(k)||[];a.push(f);events.set(k,a);},
  querySelectorAll:s=>s==='[data-motion-history]'?[undo,redo]:[],getElementById:k=>globals.get(k)};
 const win={addEventListener:()=>{}};
 const sandbox={document:doc,window:win,innerWidth:360,innerHeight:800,performance:{now:()=>now},localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},matchMedia:q=>({matches:q.includes('max-width')?shellMode:reduced,addEventListener(){}}),getComputedStyle:n=>({display:n.classList.contains('hidden')?'none':'block',overflowX:n.overflowX||'visible'}),requestAnimationFrame:f=>f(),console};
 if(pointer)sandbox.PointerEvent=function(){};
 if(shellMode)sandbox.ResizeObserver=class{observe(){}disconnect(){}};
 const motion=vm.runInNewContext(code+'\nMotion;',sandbox);
 motion.init({tabs:['guides','draft','tiers'],active:()=>active,overlay:()=>overlay,ready:()=>true,nav:()=>nav,navIndex:t=>['guides','draft','tiers'].indexOf(t),
  prepare:()=>{},scroll:()=>0,switch:t=>{globals.get('view-'+active).classList.add('hidden');active=t;globals.get('view-'+active).classList.remove('hidden');},
  haptic:()=>haptics++,cancelPress:()=>clearedPresses++,modalIds:['modal'],inGame:()=>false,history:{capture:()=>picks,restore:p=>{picks=p;}}});
 const dispatch=(type,payload)=>{for(const fn of events.get(type)||[]){fn(payload);if(payload.stopped)break;}};
 const touch=(type,x,y,target=globals.get('view-'+active),count=1)=>{
  const t={identifier:1,clientX:x,clientY:y};
  const ev={target,touches:type==='touchend'||type==='touchcancel'?[]:Array.from({length:count},()=>t),changedTouches:[t],cancelable:true,preventDefault(){this.prevented=true;}};
  if(pointer){
    Object.assign(ev,{pointerType:'touch',pointerId:1,isPrimary:count===1,clientX:x,clientY:y,timeStamp:now});
    dispatch({touchstart:'pointerdown',touchmove:'pointermove',touchend:'pointerup',touchcancel:'pointercancel'}[type],ev);
  }else dispatch(type,ev);
  return ev;
 };
 const swipe=(a,b,y=350)=>{touch('touchstart',a,y);touch('touchmove',b,y);touch('touchend',b,y);};
 const pref=(key,value)=>{const target={dataset:{motionPref:key},type:typeof value==='boolean'?'checkbox':'select-one',checked:value,value};dispatch('change',{target});};
 return {motion,root,guides,draft,tiers,nav,undo,redo,touch,swipe,pref,active:()=>active,picks:()=>picks,setPicks:x=>{picks=x;motion.captureDraft();},computes:()=>computes,haptics:()=>haptics,clearedPresses:()=>clearedPresses,data,dispatch,globals,node,animations,focus:n=>{doc.activeElement=n;},advance:ms=>{now+=ms;}};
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

test('button/card swipes claim only deliberate horizontal motion and never synthesize a card tap',()=>{
 const f=fixture();
 const button=f.node('BUTTON');button.parentElement=f.guides;
 // A button is a hit target, not an exclusive gesture control.
 const base=button.closest;button.closest=s=>s.startsWith('input,')&&s.includes(',button,')?button:base(s);
 f.touch('touchstart',280,350,button);f.advance(800);
 assert.equal(f.touch('touchmove',110,351,button).prevented,true);
 f.touch('touchend',110,351,button);
 assert.equal(f.active(),'draft');
 const click={target:button,detail:1,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
 f.dispatch('click',click);assert.equal(click.prevented,true);assert.equal(click.stopped,true);
 const keyboard={target:button,detail:0,preventDefault(){this.prevented=true;}};
 f.dispatch('click',keyboard);assert.equal(keyboard.prevented,undefined);
 f.touch('touchstart',100,350,button);f.touch('touchend',100,350,button);
 const tap={target:button,detail:1,preventDefault(){this.prevented=true;}};
 f.dispatch('click',tap);assert.equal(tap.prevented,undefined);
});
test('horizontal carousels, draft drag regions and vertical moves are never hijacked',()=>{
 const f=fixture();
 const scroller=f.node('DIV');scroller.parentElement=f.guides;scroller.scrollWidth=600;scroller.clientWidth=300;scroller.overflowX='auto';
 f.touch('touchstart',280,350,scroller);assert.equal(f.touch('touchmove',100,350,scroller).prevented,undefined);f.touch('touchend',100,350,scroller);
 assert.equal(f.active(),'guides');
 const drag=f.node('BUTTON');drag.parentElement=f.guides;const base=drag.closest;drag.closest=s=>s.includes('[data-enemy-drag-card]')?drag:base(s);
 f.touch('touchstart',280,350,drag);assert.equal(f.touch('touchmove',100,350,drag).prevented,undefined);f.touch('touchend',100,350,drag);
 f.touch('touchstart',280,350);assert.equal(f.touch('touchmove',270,180).prevented,undefined);f.touch('touchend',270,180);
 assert.equal(f.active(),'guides');
});
test('reversing a drag retains the original viewport geometry and releases the old preview',()=>{
 const f=fixture();f.swipe(280,90);assert.equal(f.active(),'draft');
 f.touch('touchstart',180,350);f.touch('touchmove',75,350);
 assert.equal(f.tiers.style['--preview-left'],'10px');
 f.touch('touchmove',285,350);
 assert.equal(f.tiers.classList.contains('hidden'),true);
 assert.equal(f.guides.style['--preview-left'],'10px');
 assert.equal(f.guides.style.transform,'translate3d(-255px,0,0)');
 f.touch('touchcancel',285,350);assert.equal(f.active(),'draft');assert.equal(f.guides.inert,false);
});
test('release settles the nav and both pages, commits once, and springs back at the outer edge',async()=>{
 const f=fixture({animated:true});f.touch('touchstart',280,350);f.touch('touchmove',110,350);f.touch('touchend',110,350);
 assert.equal(f.active(),'guides');assert.equal(f.root.classList.contains('motion-settling'),true);assert.equal(f.nav.style['--nav-i'],1);
 assert.equal(f.animations.length,2);f.animations.forEach(a=>a.finish());await new Promise(r=>setImmediate(r));
 assert.equal(f.active(),'draft');assert.equal(f.haptics(),1);assert.equal(f.root.classList.contains('motion-settling'),false);
 assert.equal(f.draft.inert,false);assert.equal(f.guides.style.transform,undefined);
 const edge=fixture({animated:true});edge.touch('touchstart',80,350);edge.touch('touchmove',260,350);edge.touch('touchend',260,350);
 assert.equal(edge.animations.length,1);assert.equal(edge.animations[0].frames.at(-1).transform,'translate3d(0px,0,0)');
 edge.animations[0].finish();await new Promise(r=>setImmediate(r));assert.equal(edge.active(),'guides');assert.equal(edge.root.classList.contains('motion-paging'),false);
});

test('pointer driver claims the first small horizontal sample and tolerates diagonal start',()=>{
 const f=fixture({pointer:true});
 f.touch('touchstart',180,350);
 f.advance(8);
 f.touch('touchmove',176,356);
 assert.equal(f.guides.style.transform,undefined,'diagonal sample not locked');
 f.advance(8);
 f.touch('touchmove',169,357);
 assert.equal(f.guides.style.transform,'translate3d(-11px,0,0)');
 assert.equal(f.draft.classList.contains('motion-preview'),true);
 assert.equal(f.clearedPresses(),1);
 f.touch('touchcancel',169,357);
 assert.equal(f.guides.style.transform,undefined);
 assert.equal(f.root.classList.contains('motion-paging'),false);
});
test('release coordinate recovers a fast flick even when no intermediate move was delivered',()=>{
 const f=fixture({pointer:true,reduced:true});
 f.touch('touchstart',180,350);f.advance(40);f.touch('touchend',140,350);
 assert.equal(f.active(),'draft');assert.equal(f.haptics(),1);
 f.touch('touchstart',180,350);f.advance(50);f.touch('touchend',183,351);
 assert.equal(f.active(),'draft');
});
test('slow short swipe commits without needing a quarter-screen drag; quick settle is bounded',async()=>{
 const f=fixture({pointer:true,animated:true});
 f.touch('touchstart',200,350);f.advance(380);f.touch('touchmove',132,350);f.advance(140);f.touch('touchend',132,350);
 assert.equal(f.animations.length,2);
 assert.ok(f.animations.every(a=>a.options.duration<=145));
 f.animations.forEach(a=>a.finish());await new Promise(r=>setImmediate(r));
 assert.equal(f.active(),'draft');assert.equal(f.haptics(),1);
});
test('touch on any reading surface is accepted while a search box retains focus',()=>{
 const f=fixture({pointer:true,reduced:true});f.focus({matches:()=>true});
 f.touch('touchstart',200,350);f.advance(60);f.touch('touchmove',125,350);f.touch('touchend',125,350);
 assert.equal(f.active(),'draft');
});

test('phone shell does not reparent or reset scroll during drag and rewarms after cancellation',()=>{
 const f=fixture({pointer:true,shellMode:true});
 assert.equal(f.motion.paneMode(),true);
 f.motion.warmPages();
 assert.equal(f.draft.classList.contains('motion-standby'),true);
 f.guides.scrollTop=510;
 f.touch('touchstart',285,350);f.touch('touchmove',250,350);
 assert.equal(f.guides.scrollTop,510);
 assert.equal(f.guides.style['--preview-top'],undefined,'no gesture-time fixed geometry');
 assert.equal(f.guides.style.transform,'translate3d(-35px,0,0)');
 assert.equal(f.draft.classList.contains('motion-preview'),true);
 f.touch('touchcancel',250,350);
 assert.equal(f.guides.scrollTop,510);
 assert.equal(f.draft.classList.contains('motion-standby'),true,'adjacent pane is rearmed immediately');
 assert.equal(f.draft.inert,true);
 f.touch('touchstart',285,350);f.touch('touchmove',200,350);
 assert.equal(f.draft.classList.contains('motion-preview'),true);
 assert.equal(f.guides.scrollTop,510);
});
