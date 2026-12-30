import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
// Exercise the packaged page offline. No bridge, remote images or third-party scripts.
const chrome = ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(x=>fs.existsSync(x));
test('Phone layout • all tabs, draft, two builds, input validation and overlay mode',
  {skip: !chrome && !process.env.GITHUB_ACTIONS}, async () => {
  assert.ok(chrome,'Chrome is required on the CI runner');
  const {spawnSync}=await import('node:child_process');
  const {tmpdir}=await import('node:os');
  const {pathToFileURL}=await import('node:url');
  const dir=fs.mkdtempSync(path.join(tmpdir(),'draft-ui-'));
  try {
    const file=path.join(dir,'test.html');
    const assets=path.join(root,'app/src/main/assets');
    const db=fs.readFileSync(path.join(assets,'master_wr_7.3g.json'),'utf8');
    const page=fs.readFileSync(path.join(assets,'wrf_companion.html'),'utf8');
    const bootstrap=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:"><script>
      window.addEventListener('error',e=>{if(e.message) document.title='ERROR '+e.message});
      window.fetch=async url=>String(url).startsWith('master_wr_7.3g.json') ?
        {ok:true,json:async()=>(${db.replace(/</g,'\\u003c')})} : {ok:false,status:404};
      </script>`;
    const check=`
      window.addEventListener('load',()=>setTimeout(()=>{
        if(document.title.startsWith('ERROR')) return;
        try {
          if(!location.search) for (const tab of ['guides','tierlist','items','meta','runes','stats','analyzer']) switchTab(tab);
          switchTab('analyzer');
          state.myRole='Dragon';
          state.myChamp=CHAMPS_BY_NAME.Ashe;
          state.enemies=['Garen','Lee Sin','Ahri','Jinx','Lux'].map(n=>CHAMPS_BY_NAME[n]);
          state.lastAnalysis=computeLocalAnalysis();
          renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
          const box=document.querySelector('.damage-lab');
          if(!box) throw Error('missing lab');
          box.open=true;
          const change=(name,value,type='change')=>{
            const el=box.querySelector('[data-lab="'+name+'"]');
            el.value=value;
            el.dispatchEvent(new Event(type,{bubbles:true}));
          };
          if(box.querySelectorAll('.lab-meter').length!==2) throw Error('invalid draft path');
          change('preset','heavy');
          change('a',labSession.paths.findIndex(x=>x[0]==='Crit'));
          change('b',labSession.paths.findIndex(x=>x[0]==='Hybrid'));
          change('target',0,'input');
          if(box.querySelector('.lab-meter')) throw Error('invalid HP still scored');
          change('target',6000,'input');
          if(box.querySelectorAll('.lab-meter').length!==2) throw Error('comparison missing');
          if(!box.clientWidth || box.scrollWidth>box.clientWidth+1) throw Error('layout '+box.clientWidth+'/'+box.scrollWidth);
          document.title='PASSED';
        } catch(e) { document.title='FAIL '+e.message+' '+e.stack?.slice(0,180); }
      },250));`;
    new Function(bootstrap.split('<script>')[1].split('</script>')[0]);
    const end=page.lastIndexOf('})();');
    assert.ok(end>0);
    fs.writeFileSync(file,(page.slice(0,end)+check+page.slice(end)).replace('<head>',()=>'<head>'+bootstrap));
    for(const [size,mode] of [['360,800',''],['780,360','?mode=overlay']]){
      const r=spawnSync(chrome,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions',
        '--user-data-dir='+dir+'/profile'+size, '--window-size='+size,'--blink-settings=imagesEnabled=false',
        '--virtual-time-budget=2000','--dump-dom',pathToFileURL(file).href+mode],
      {timeout:35000,maxBuffer:32*1024*1024,encoding:'utf8'});
      assert.equal(r.status,0,r.stderr?.slice(-400));
      assert.equal(r.stdout.match(/<title>([^<]*)<\/title>/)?.[1],'PASSED');
    }
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
