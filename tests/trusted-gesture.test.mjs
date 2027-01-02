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
  const offline='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src file: data:; font-src data:"><script>window.fetch=async url=>String(url).startsWith('+JSON.stringify(dbName)+')?{ok:true,json:async()=>('+db.replace(/</g,'\\u003c')+')}:{ok:false,status:404};</script>';
  const timing='<script>window.__touchFrames=[];window.addEventListener("pointermove",e=>{const started=performance.now(),ts=e.timeStamp;requestAnimationFrame(()=>{if(document.querySelector(".motion-dragging"))window.__touchFrames.push({handlerToFrame:Math.max(0,performance.now()-started),inputToFrame:Math.max(0,performance.now()-ts)});});},{capture:true,passive:true});</script>';
  const exportTest='window.__gestureQA={switchTab,active:()=>'+(isWrf?'state.activeTab':'state.tab')+',computed:()=>!!state.lastAnalysis,scrollY:()=>pageScrollY(),scrollTo:(y)=>pageScrollTo(0,y),pane:()=>Motion.paneMode(),picker:()=>state.pickerTarget?.type};';
  const end=page.lastIndexOf('})();');assert.ok(end>0);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trusted-gesture-')),file=path.join(dir,'test.html');
  fs.symlinkSync(path.join(assets,'icons'),path.join(dir,'icons'),'dir');
  fs.writeFileSync(file,(page.slice(0,end)+exportTest+page.slice(end)).replace('<head>',()=>'<head>'+offline+timing));
  let child;
  try{
    child=spawn(chrome,['--headless','--allow-file-access-from-files','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir+'/profile','--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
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
    assert.ok(await evaluate("!!document.querySelector('#view-analyzer.motion-standby[aria-hidden=true]')"),'first adjacent screen prewarmed before splash dismissal');
    await evaluate("document.getElementById('app-splash').style.display='none';__gestureQA.switchTab('"+tiers+"');__gestureQA.scrollTo(0)");
    await sleep(600);
    assert.equal(await evaluate('typeof PointerEvent'), 'function');
    assert.equal(await evaluate('__gestureQA.pane()'),true,'persistent native scroll panes active');
    assert.ok(await evaluate("getComputedStyle(document.getElementById('view-tierlist')).position==='absolute' && getComputedStyle(document.getElementById('view-tierlist')).overflowY==='auto'"));
    const screenshot=async name=>{
      if(!process.env.WRf_QA_SCREENSHOTS)return;
      const dir=process.env.WRf_QA_SCREENSHOTS;
      fs.mkdirSync(dir,{recursive:true});
      const shot=await c('Page.captureScreenshot',{format:'png',fromSurface:true});
      fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(shot.data,'base64'));
    };
    await screenshot('tiers');
    assert.ok(await evaluate("document.querySelectorAll('.motion-standby[aria-hidden=true]').length>=1"),'adjacent tab layout prewarmed');
    const active=()=>evaluate('__gestureQA.active()');
    const inspect=()=>evaluate("(()=>{const n=document.querySelector('.motion-preview');const current=document.getElementById('view-'+__gestureQA.active());return {preview:n?.id||'',inert:!!n?.inert,current:current.style.transform,next:n?.style.transform||'',active:__gestureQA.active()}})()");
    const touch=(type,x,y)=>c('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1,radiusX:4,radiusY:4,force:1}]});
    // Start on a visible hero tile with space to swipe right to Draft.
    const tile=await evaluate("(()=>{const a=[...document.querySelectorAll('#view-"+tiers+" [data-action=\"open-guide\"]')].map(n=>n.getBoundingClientRect()).find(r=>(r.left+r.right)/2>28&&(r.left+r.right)/2<210&&r.top>150&&r.bottom<650&&r.width>25);if(!a)return null;return {x:(a.left+a.right)/2,y:(a.top+a.bottom)/2}})()");
    assert.ok(tile,'visible tier hero card');
    // Keep an actual target node to prove we reuse the rendered DOM on landing.
    await evaluate("window.__draftFirst=document.querySelector('#view-analyzer #my-role-selector button')");
    await touch('touchStart',tile.x,tile.y);
    await touch('touchMove',tile.x+10,tile.y);await sleep(35);
    const initial=await inspect();
    assert.equal(initial.preview,'view-'+draft,'first small horizontal sample must render immediately');
    assert.ok(initial.current.includes('translate3d(10px'),'first sample follows the finger');
    assert.ok(await evaluate("document.querySelector('.motion-dragging').getBoundingClientRect().height<=innerHeight"),'active compositor surface limited to viewport');
    await touch('touchMove',tile.x+28,tile.y);await sleep(45);
    await touch('touchMove',tile.x+115,tile.y);await sleep(70);
    const mid=await inspect();
    assert.equal(mid.preview,'view-'+draft);assert.equal(mid.inert,true);assert.ok(mid.current.includes('translate3d(')&&mid.next.includes('translate3d('));assert.equal(mid.active,tiers);
    await screenshot('interactive-swiping');
    await touch('touchEnd');await sleep(280);assert.equal(await active(),draft);
    assert.ok(await evaluate("window.__draftFirst===document.querySelector('#view-analyzer #my-role-selector button')"),'draft not rebuilt on swipe');
    await screenshot('draft');
    await evaluate("document.querySelector('[data-action=jump-to-enemy-board]').click()");
    assert.ok(await evaluate("__gestureQA.scrollY()>0 && document.getElementById('draft-enemy-col').getBoundingClientRect().top<innerHeight*.65"),'Draft jump reaches enemy team');
    await evaluate("__gestureQA.scrollTo(0)");
    assert.equal(await evaluate('__gestureQA.computed()'),false);assert.equal((await inspect()).preview,'');
    await evaluate("__gestureQA.switchTab('"+guide+"');__gestureQA.scrollTo(0)");await sleep(400);
    const dimensions=await evaluate("(()=>{const c=document.querySelector('.champ-card'),tray=c.querySelector('.showcase-item-tray'),r=c.getBoundingClientRect();return {width:r.width,height:r.height,items:tray.children.length,overflow:tray.scrollWidth>tray.clientWidth+1,head:!!document.querySelector('.library-heading h2'),cta:!!c.querySelector('.showcase-guide')}})()");
    assert.ok(dimensions.head&&dimensions.cta&&dimensions.width>300&&dimensions.height>200&&dimensions.items===6&&!dimensions.overflow,'new guide card, actions, six build slots fit phone');
    await screenshot('guides');
    const card=await evaluate("(()=>{const r=document.querySelector('#view-"+guide+" .champ-card,#view-"+guide+" .hero-card').getBoundingClientRect();return {x:Math.min(300,r.right-24),y:Math.min(640,(r.top+r.bottom)/2)}})()");
    await touch('touchStart',card.x,card.y);await touch('touchMove',card.x-35,card.y);await touch('touchMove',card.x-165,card.y);await sleep(70);
    assert.equal((await inspect()).preview,'view-'+draft);
    await touch('touchCancel');await sleep(200);assert.equal(await active(),guide);assert.equal((await inspect()).preview,'');
    // Vertical pan must scroll but must not navigate or activate the card.
    await touch('touchStart',card.x,card.y);await touch('touchMove',card.x,card.y-30);await sleep(40);
    await touch('touchMove',card.x,card.y-170);await touch('touchEnd');await sleep(250);
    assert.equal(await active(),guide);assert.ok(await evaluate('__gestureQA.scrollY()>0'),'ordinary vertical scrolling works');assert.equal(await evaluate("getComputedStyle(document.getElementById('guide-modal')).display==='none'"),true);
    // A center-screen swipe after a vertical pan must be recognized and retain the original scroll.
    await sleep(300);
    await touch('touchStart',180,410);
    const beforeY=await evaluate('__gestureQA.scrollY()');
    await touch('touchMove',168,410);await sleep(35);
    assert.equal((await inspect()).preview,'view-'+draft,'deep-scrolled center swipe');
    assert.ok(Math.abs(await evaluate('__gestureQA.scrollY()')-beforeY)<=2,'document scroll retained while dragging');
    await touch('touchCancel');await sleep(120);
    assert.ok(Math.abs(await evaluate('__gestureQA.scrollY()')-beforeY)<=2,'cancel restores deep scroll');
    await touch('touchStart',240,410);await touch('touchMove',219,410);await touch('touchMove',100,410);await touch('touchEnd');await sleep(300);
    assert.equal(await active(),draft);
    await touch('touchStart',100,410);await touch('touchMove',120,410);await touch('touchMove',245,410);await touch('touchEnd');await sleep(300);
    assert.equal(await active(),guide);
    assert.ok(Math.abs(await evaluate('__gestureQA.scrollY()')-beforeY)<=3,'returning to Guides retains exact vertical position');
    // Rapid consecutive full swipes, no artificial wait for the previous fixed 260 ms timer.
    await evaluate("__gestureQA.scrollTo(0)");
    for(const expected of [draft,tiers, 'items']){
      // Use the center of the main page, away from the filter strip and draft drag slots.
      const hit=await evaluate("(()=>{for(const y of [410,490,570,330,610]){const n=document.elementFromPoint(260,y);if(n?.closest('main')&&!n.closest('input,textarea,select,#enemy-slots,[data-ally-lane],[data-team-lane],[data-motion-ignore],.overflow-x-auto'))return y;}return null;})()");
      assert.ok(hit,'safe central swipe surface');
      await touch('touchStart',260,hit);await touch('touchMove',245,hit);
      await touch('touchMove',125,hit);await touch('touchEnd');await sleep(280);
      assert.equal(await active(),expected,'rapid successive swipe');
    }
    await screenshot('items');
    // Nested horizontal scrolling must remain native, even with pan-y on main.
    await evaluate("__gestureQA.switchTab('"+guide+"');__gestureQA.scrollTo(0);const f=document.querySelector('#lane-filters');f.lastElementChild.style.minWidth='550px';f.scrollLeft=0;");
    await sleep(420);
    const filter=await evaluate("(()=>{const r=document.querySelector('#lane-filters').getBoundingClientRect();return {x:250,y:(r.top+r.bottom)/2}})()");
    await touch('touchStart',filter.x,filter.y);await touch('touchMove',filter.x-25,filter.y);await sleep(35);
    await touch('touchMove',filter.x-155,filter.y);await touch('touchEnd');await sleep(220);
    assert.equal(await active(),guide);
    assert.ok(await evaluate("document.querySelector('#lane-filters').scrollLeft>0"),'native horizontal filter scrolling');
    // Real touch on the team switch must remain in the existing modal.
    await evaluate("__gestureQA.switchTab('analyzer');document.querySelector('#enemy-slots [data-picker-type=enemy]').click()");
    await sleep(400);
    assert.equal(await evaluate('__gestureQA.picker()'),'enemy');
    await screenshot('picker-enemy');
    const teamToggle=await evaluate("(()=>{const r=document.querySelector('#picker-team-switch [data-team=allyTeam]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
    await touch('touchStart',teamToggle.x,teamToggle.y);await touch('touchEnd');await sleep(120);
    assert.equal(await evaluate('__gestureQA.picker()'),'allyTeam','real tap switches to ally picker');
    assert.equal(await evaluate("document.querySelector('#picker-team-switch [data-team=allyTeam]').getAttribute('aria-pressed')"),'true');
    assert.equal(await evaluate("document.getElementById('picker-modal').classList.contains('hidden')"),false);
    await screenshot('picker-ally');
    const timingSamples=await evaluate('window.__touchFrames');
    assert.ok(timingSamples.length>=5&&timingSamples.every(t=>Number.isFinite(t.inputToFrame)),'measured input-to-animation-frame samples');
    const values=timingSamples.map(t=>t.inputToFrame).sort((a,b)=>a-b);
    console.log('Trusted touch input-to-animation-frame (ms, CI emulator): median='+values[Math.floor(values.length/2)].toFixed(1)+' max='+values.at(-1).toFixed(1)+' n='+values.length);

  } finally {
    if(child&&!child.killed){const exited=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([exited,sleep(1500)]);}
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
