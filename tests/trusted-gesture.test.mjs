import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url), __dirname=fileURLToPath(new URL('.',import.meta.url));
// Trusted touch events: real Chrome input against the packaged offline UI.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const chrome=[process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(x=>x&&fs.existsSync(x));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function connect(child){
  let next=0,buffer='',pending=new Map();
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data',chunk=>{
    buffer+=chunk;let i;
    while((i=buffer.indexOf('\0'))>=0){
      const raw=buffer.slice(0,i);buffer=buffer.slice(i+1);
      if(!raw)continue;
      const msg=JSON.parse(raw),p=pending.get(msg.id);
      if(p){clearTimeout(p.timer);pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}
    }
  });
  const close=e=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Chrome closed: '+e));}pending.clear();};
  child.on('error',close);child.on('exit',close);
  return (method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
    pending.set(id,{resolve,reject,timer});
    child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0',err=>{
      if(err){clearTimeout(timer);pending.delete(id);reject(err);}
    });
  });
}
test('trusted mobile touch: hero card, live preview, reversal, cancellation and vertical scroll',{skip:!chrome&&!process.env.GITHUB_ACTIONS,timeout:60000},async()=>{
  assert.ok(chrome,'Chrome required in CI');
  const assets=path.resolve(__dirname,'../app/src/main/assets'),isWrf=fs.existsSync(path.join(assets,'wrf_companion.html'));
  const [guide,draft,tiers]=isWrf?['guides','analyzer','tierlist']:['builds','draft','hero-tiers'];
  const dbName=isWrf?'master_wr_7.3g.json':'master_mlbb.json',db=fs.readFileSync(path.join(assets,dbName),'utf8');
  const page=fs.readFileSync(path.join(assets,isWrf?'wrf_companion.html':'mlbb_companion.html'),'utf8');
  const offline='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src data:; font-src data:"><script>window.fetch=async url=>String(url).startsWith('+JSON.stringify(dbName)+')?{ok:true,json:async()=>('+db.replace(/</g,'\\u003c')+')}:{ok:false,status:404};</script>';
  const exportTest='window.__gestureQA={switchTab,active:()=>'+(isWrf?'state.activeTab':'state.tab')+',computed:()=>!!state.lastAnalysis};';
  const end=page.lastIndexOf('})();');assert.ok(end>0);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trusted-gesture-')),file=path.join(dir,'test.html');
  fs.writeFileSync(file,(page.slice(0,end)+exportTest+page.slice(end)).replace('<head>',()=>'<head>'+offline));
  let child;
  try{
    child=spawn(chrome,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir+'/profile','--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
    const send=connect(child);
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const c=(method,params)=>send(method,params,sessionId);
    await c('Page.enable',{});await c('Runtime.enable',{});
    await c('Emulation.setDeviceMetricsOverride',{width:360,height:780,deviceScaleFactor:1,mobile:true});
    await c('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await c('Page.navigate',{url:pathToFileURL(file).href});
    const evaluate=async expression=>{
      const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
      return r.result.value;
    };
    for(let i=0;i<100;i++){if(await evaluate('!!window.appStarted && !!window.__gestureQA'))break;await sleep(100);}
    assert.equal(await evaluate('!!window.appStarted && !!window.__gestureQA'),true);
    await evaluate("document.getElementById('app-splash').style.display='none';__gestureQA.switchTab('"+tiers+"');scrollTo(0,0)");
    await sleep(400);
    const active=()=>evaluate('__gestureQA.active()');
    const inspect=()=>evaluate("(()=>{const n=document.querySelector('.motion-preview');const current=document.getElementById('view-'+__gestureQA.active());return {preview:n?.id||'',inert:!!n?.inert,current:current.style.transform,next:n?.style.transform||'',active:__gestureQA.active()}})()");
    const touch=(type,x,y)=>c('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1,radiusX:4,radiusY:4,force:1}]});
    // Start on a visible hero tile with space to swipe right to Draft.
    const tile=await evaluate("(()=>{const a=[...document.querySelectorAll('#view-"+tiers+" [data-action=\"open-guide\"]')].map(n=>n.getBoundingClientRect()).find(r=>(r.left+r.right)/2>28&&(r.left+r.right)/2<210&&r.top>150&&r.bottom<650&&r.width>25);if(!a)return null;return {x:(a.left+a.right)/2,y:(a.top+a.bottom)/2}})()");
    assert.ok(tile,'visible tier hero card');
    await touch('touchStart',tile.x,tile.y);await touch('touchMove',tile.x+28,tile.y);await sleep(45);
    await touch('touchMove',tile.x+115,tile.y);await sleep(70);
    const mid=await inspect();
    assert.equal(mid.preview,'view-'+draft);assert.equal(mid.inert,true);assert.ok(mid.current.includes('translate3d(')&&mid.next.includes('translate3d('));assert.equal(mid.active,tiers);
    await touch('touchEnd');await sleep(400);assert.equal(await active(),draft);assert.equal(await evaluate('__gestureQA.computed()'),false);assert.equal((await inspect()).preview,'');
    await evaluate("__gestureQA.switchTab('"+guide+"');scrollTo(0,0)");await sleep(400);
    const card=await evaluate("(()=>{const r=document.querySelector('#view-"+guide+" .champ-card,#view-"+guide+" .hero-card').getBoundingClientRect();return {x:Math.min(300,r.right-24),y:Math.min(640,(r.top+r.bottom)/2)}})()");
    await touch('touchStart',card.x,card.y);await touch('touchMove',card.x-35,card.y);await touch('touchMove',card.x-165,card.y);await sleep(70);
    assert.equal((await inspect()).preview,'view-'+draft);
    await touch('touchCancel');await sleep(200);assert.equal(await active(),guide);assert.equal((await inspect()).preview,'');
    // Vertical pan must scroll but must not navigate or activate the card.
    await touch('touchStart',card.x,card.y);await touch('touchMove',card.x,card.y-30);await sleep(40);
    await touch('touchMove',card.x,card.y-170);await touch('touchEnd');await sleep(250);
    assert.equal(await active(),guide);assert.ok(await evaluate('scrollY>0'),'ordinary vertical scrolling works');assert.equal(await evaluate("getComputedStyle(document.getElementById('guide-modal')).display==='none'"),true);
  } finally {
    if(child&&!child.killed){const exited=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([exited,sleep(1500)]);}
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
