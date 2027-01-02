import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
// Exercise the packaged page offline. No bridge, remote images or third-party scripts.
const chrome = [process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(x=>x&&fs.existsSync(x));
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
      window.addEventListener('load',()=>setTimeout(async()=>{
        if(document.title.startsWith('ERROR')) return;
        try {
          const splash=document.getElementById('app-splash');
          if(getComputedStyle(splash).display!=='none'){
            splash.click();
            await new Promise(resolve=>setTimeout(resolve,600));
            if(getComputedStyle(splash).display!=='none') throw Error('Splash did not dismiss');
          }
          if(!location.search) {
            switchTab('guides');
            const splashMotion=document.getElementById('app-splash');
            if(splashMotion) splashMotion.style.display='none';
            const startView=document.getElementById('view-guides');
            const motionTab=()=>state.activeTab;
            const emitTouch=(kind,target,x,y)=>{
              const type={touchstart:'pointerdown',touchmove:'pointermove',touchend:'pointerup',touchcancel:'pointercancel'}[kind];
              const ev=new PointerEvent(type,{pointerId:1,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,bubbles:true,cancelable:true});
              target.dispatchEvent(ev);
            };
            const profile=document.querySelector('[data-motion-pref="profile"]');
            const setProfile=v=>{profile.value=v;profile.dispatchEvent(new Event('change',{bubbles:true}));};
            setProfile('ultra');
            emitTouch('touchstart',startView,280,350);
            emitTouch('touchmove',startView,155,350);
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
              if(!startView.style.transform||!document.getElementById('view-analyzer').classList.contains('motion-preview'))throw Error('missing live paging preview');
            }
            emitTouch('touchcancel',startView,155,350);
            if(motionTab()!=='guides'||startView.style.transform||document.querySelector('.motion-preview'))throw Error('swipe cancel leaked state');
            setProfile('light');
            emitTouch('touchstart',startView,280,350);emitTouch('touchmove',startView,275,230);emitTouch('touchend',startView,275,230);
            if(motionTab()!=='guides')throw Error('vertical scroll navigated');
            emitTouch('touchstart',startView,280,350);emitTouch('touchmove',startView,90,350);emitTouch('touchend',startView,90,350);
            if(motionTab()!=='analyzer'||state.lastAnalysis)throw Error('swipe did not open draft without Compute');
            const draftView=document.getElementById('view-analyzer');
            state.enemies[0]=CHAMPS_BY_NAME.Garen; renderDraftBoard();
            if(document.querySelector('[data-motion-history="undo"]').disabled)throw Error('undo unavailable');
            document.querySelector('[data-motion-history="undo"]').click();
            if(state.enemies[0]?.name||state.lastAnalysis)throw Error('undo changed Compute state');
            document.querySelector('[data-motion-history="redo"]').click();
            if(state.enemies[0]?.name!=='Garen'||state.lastAnalysis)throw Error('redo failed');
            const swipe=document.querySelector('[data-motion-pref="swipe"]');
            swipe.checked=false;swipe.dispatchEvent(new Event('change',{bubbles:true}));
            emitTouch('touchstart',draftView,90,350);emitTouch('touchmove',draftView,280,350);emitTouch('touchend',draftView,280,350);
            if(motionTab()!=='analyzer')throw Error('disabled swipe still navigated');
            swipe.checked=true;swipe.dispatchEvent(new Event('change',{bubbles:true}));
            emitTouch('touchstart',draftView,90,350);emitTouch('touchmove',draftView,280,350);emitTouch('touchend',draftView,280,350);
            if(motionTab()!=='guides')throw Error('reverse swipe failed');
            setProfile('ultra');
            // Exercise the actual rendered card, not only an empty SECTION.
            const firstButton=startView.querySelector('.champ-card button,.hero-card button');
            if(!firstButton)throw Error('no rendered hero card control');
            emitTouch('touchstart',firstButton,280,350);
            emitTouch('touchmove',firstButton,150,350);
            if(!matchMedia('(prefers-reduced-motion: reduce)').matches &&
               !document.getElementById('view-analyzer').classList.contains('motion-preview'))throw Error('card button swipe was blocked');
            emitTouch('touchcancel',firstButton,150,350);
            const accidental=new MouseEvent('click',{bubbles:true,cancelable:true,detail:1});
            firstButton.dispatchEvent(accidental);
            if(!accidental.defaultPrevented)throw Error('swipe synthesized a card click');
            switchTab('tierlist');
            const tile=document.querySelector('#view-tierlist [data-action="open-guide"]');
            if(!tile)throw Error('no rendered tier tile');
            const previous=document.getElementById('view-analyzer');
            emitTouch('touchstart',tile,90,350);
            emitTouch('touchmove',tile,240,350);
            if(!matchMedia('(prefers-reduced-motion: reduce)').matches && !previous.classList.contains('motion-preview'))throw Error('tier tile swipe was blocked');
            emitTouch('touchcancel',tile,240,350);
            if(motionTab()!=='tierlist'||document.querySelector('.motion-preview'))throw Error('tier swipe cancellation leaked');
          }
          if(!location.search) for (const tab of ['guides','tierlist','items','meta','runes','stats','analyzer']) switchTab(tab);
          localStorage.setItem(PLAYSTYLE_KEY,JSON.stringify({enabled:true,kiting:90}));
          localStorage.setItem('wrf_loadout_modes_v1',JSON.stringify({'Jhin|Duo':'base','Vayne|Dragon':'2','Zeri|Baron':'base'}));
          localStorage.removeItem(LOADOUT_MODES_KEY);
          loadUserPrefs();
          if(state.loadoutModes['Jhin|Dragon']!=='personalized'||state.loadoutModes['Vayne|Dragon']!=='2'||state.loadoutModes['Zeri|Baron']!=='base') throw Error('legacy migration');
          saveLoadoutMode('Jhin','Dragon','base'); loadUserPrefs();
          if(state.loadoutModes['Jhin|Dragon']!=='base') throw Error('legacy migration repeated');
          localStorage.setItem(LOADOUT_MODES_KEY,'{}');
          localStorage.removeItem(PLAYSTYLE_KEY); loadUserPrefs();
          switchTab('analyzer');
          state.myRole='Dragon';
          state.myChamp=CHAMPS_BY_NAME.Ashe;
          // A new draft stays on setup until the user explicitly computes.
          state.lastAnalysis=null;
          state.enemies=['Garen','Lee Sin',null,null,null].map(n=>CHAMPS_BY_NAME[n]||null);
          renderDraftBoard();
          const draftPicker=document.getElementById('picker-modal');
          const waitPicker=()=>new Promise(r=>setTimeout(r,250));
          openPicker('enemy',2);
          draftPicker.querySelector('[data-action="picker-done"]').click();
          await waitPicker();
          if(!draftPicker.classList.contains('hidden')||state.lastAnalysis||state.enemies.filter(Boolean).length!==2) throw Error('partial Done must return without computing');
          openPicker('enemy',2);
          if(window.handleAndroidBack()!=='handled') throw Error('enemy Back not handled');
          await waitPicker();
          if(state.lastAnalysis||state.enemies.filter(Boolean).length!==2) throw Error('Back changed draft or computed');
          state.enemies=['Garen','Lee Sin','Ahri','Jinx',null].map(n=>CHAMPS_BY_NAME[n]||null);
          renderDraftBoard();
          openPicker('enemy',4);
          const lastEnemy=[...draftPicker.querySelectorAll('#picker-grid [data-champ-name]')].find(b=>!state.enemies.some(h=>h?.name===b.dataset.champName)&&b.dataset.champName!==state.myChamp.name);
          if(!lastEnemy) throw Error('no fifth enemy');
          lastEnemy.click();
          await waitPicker();
          if(draftPicker.classList.contains('hidden')||state.lastAnalysis||state.enemies.filter(Boolean).length!==5) throw Error('fifth pick must stay open without computing');
          const switchTeam=type=>draftPicker.querySelector('[data-action="switch-picker-team"][data-team="'+type+'"]').click();
          const enemySnapshot=state.enemies.map(h=>h.name).join();
          switchTeam('allyTeam');
          if(draftPicker.classList.contains('hidden')||state.pickerTarget.type!=='allyTeam'||state.pickerRoleFilter!=='Baron'||state.enemies.map(h=>h.name).join()!==enemySnapshot||state.lastAnalysis)throw Error('enemy to ally switch must preserve picks and stay open');
          const allyChoice=draftPicker.querySelector('#picker-grid [data-champ-name]');const pickedAlly=allyChoice.dataset.champName;allyChoice.click();
          if(state.teamAllies.Baron!==pickedAlly||state.pickerRoleFilter!=='Jungle')throw Error('ally choice after direct switch');
          switchTeam('enemy');
          if(state.pickerTarget.type!=='enemy'||state.pickerTarget.slotIndex!==4||state.teamAllies.Baron!==pickedAlly||state.enemies.map(h=>h.name).join()!==enemySnapshot)throw Error('enemy restored without damaging allies');
          switchTeam('allyTeam');
          if(state.pickerRoleFilter!=='Jungle'||state.pickerTarget.type!=='allyTeam'||state.teamAllies.Baron!==pickedAlly)throw Error('resume previous ally slot');
          switchTeam('enemy');
          setDraftAlly('Baron',null);renderDraftBoard();
          draftPicker.querySelector('[data-action="picker-done"]').click();
          await waitPicker();
          if(state.lastAnalysis) throw Error('full Done computed');
          document.querySelector('[data-ally-lane="Baron"]').click();
          if(state.pickerTarget.type!=='allyTeam') throw Error('cannot choose allies after Done');
          draftPicker.querySelector('[data-action="picker-done"]').click();
          await waitPicker();
          if(state.lastAnalysis) throw Error('ally Done computed');
          state.enemies=['Garen','Lee Sin','Ahri','Jinx','Lux'].map(n=>CHAMPS_BY_NAME[n]);
          renderDraftBoard();
          document.querySelector('[data-action="run-analysis"]').click();
          if(!state.lastAnalysis?.champ) throw Error('manual Compute failed');
          state.lastAnalysis=computeLocalAnalysis();
          renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
          const personal=document.querySelector('[data-action="enable-adc-playstyle"]');
          if(!personal) throw Error('missing Personalized Draft mode');
          personal.click();
          if(!state.lastAnalysis.playstyle || getActiveLoadoutMode('Ashe','Dragon')!=='personalized') throw Error('personal mode failed');
          if(document.querySelector('[data-adc-family]')?.textContent!=='Attack Speed + Crit') throw Error('missing Ashe profile');
          const profileForm=document.querySelector('[data-adc-playstyle-form]');
          if(!profileForm) throw Error('missing profile controls');
          profileForm.closest('details').open=true;
          const weight=profileForm.querySelector('[data-adc-weight="kiting"]');
          if(!profileForm.querySelector('[data-adc-blade]').checked) throw Error('missing Blade preference');
          profileForm.querySelector('[data-adc-fight][value="duel"]').click();
          weight.value=80; weight.dispatchEvent(new Event('input',{bubbles:true}));
          if(profileForm.querySelector('[data-adc-weight-output="kiting"]').textContent!=='80%') throw Error('profile weight display failed');
          if(profileForm.scrollWidth>profileForm.clientWidth+1) throw Error('profile controls clipped');
          profileForm.querySelector('[data-action="save-adc-playstyle"]').click();
          const saved=JSON.parse(localStorage.getItem(PLAYSTYLE_KEY));
          if(!saved.preferBlade || saved.fightStyle!=='duel' || saved.kiting!==80 || saved.enabled!==false || !saved.requireLifesteal) throw Error('profile not saved');
          state.adcPlaystyle=null;loadAdcPlaystyle();
          if(state.adcPlaystyle.kiting!==80 || getActiveLoadoutMode('Ashe','Dragon')!=='personalized') throw Error('profile not restored');
          document.querySelector('[data-draft-full-counter="true"]').click();
          if(document.querySelector('[data-adc-family]') || state.lastAnalysis.playstyle || getActiveLoadoutMode('Ashe','Dragon')!=='base') throw Error('Full Counter did not disable personalization');
          const fixed=['Kraken Slayer','Blade of the Ruined King',"Guinsoo's Rageblade",'Terminus'].join();
          document.querySelector('[data-mode="onhit"]').click();
          if(state.lastAnalysis.activeBuildObj.loadoutMode!=='onhit'||state.lastAnalysis.items.slice(0,4).map(x=>x.item).join()!==fixed) throw Error('Draft On-Hit mode');
          if(![...state.lastAnalysis.primaryRunesObj,state.lastAnalysis.secondaryRuneObj].some(r=>r.name==='Legend: Alacrity'&&r.locked)) throw Error('On-Hit Alacrity not locked');
          state.manualThreats=new Set(['healing']); state.lastAnalysis=computeLocalAnalysis(); renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
          if(state.lastAnalysis.items[4].item!=='Chempunk Chainsword') throw Error('On-Hit antiheal');
          const sp=state.lastAnalysis.spareItems.findIndex(x=>x.targetIdx===4);
          if(sp>=0) {
            document.querySelector('[data-spare-idx="'+sp+'"]').click();
            if(state.lastAnalysis.items.slice(0,4).map(x=>x.item).join()!==fixed) throw Error('Manual swap damaged core');
            document.querySelector('[data-action="clear-spare-swap"]').click();
            if(state.lastAnalysis.items[4].item!=='Chempunk Chainsword') throw Error('Undo On-Hit spare');
          }
          loadUserPrefs();
          if(getActiveLoadoutMode('Ashe','Dragon')!=='onhit') throw Error('On-Hit persistence');
          state.manualThreats=new Set(); document.querySelector('[data-draft-full-counter="true"]').click();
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
          // Exercise the actual tap targets with no platform popup or Android bridge.
          renderDraftBoard();
          document.getElementById('team-fit-panel').open=true;
          const draft=state;
          const lanes=['Baron','Jungle','Mid'];
          function openChoice(el){
            const button=el.previousElementSibling;
            if (!button || !el.hasAttribute('inert')) throw Error('missing in-page trigger');
            button.click();
            const modal=document.querySelector('#draft-choice[open]');
            if(!modal || !modal.clientWidth || modal.scrollWidth>modal.clientWidth+1) throw Error('picker clipped or missing');
            return modal;
          }
          function search(modal,term){
            const input=modal.querySelector('input');
            input.value=term;
            input.dispatchEvent(new Event('input',{bubbles:true}));
            return [...modal.querySelectorAll('.choice-list button:not([hidden])')];
          }
          // Ally rows use the same icon grid, lane filters, search and chain flow as enemies.
          const allyField=role=>document.querySelector('[data-ally-lane="'+role+'"]');
          const modal=document.getElementById('picker-modal'), grid=document.getElementById('picker-grid');
          const pickNames=()=>[...grid.querySelectorAll('[data-champ-name]')].map(b=>b.dataset.champName);
          const blocked=[draft.myChamp.name,...draft.enemies.map(h=>h.name)];
          const picked=[];
          allyField('Baron').click();
          if(state.pickerTarget.type!=='allyTeam'||state.pickerRoleFilter!=='Baron'||!modal.classList.contains('enemy-mode')) throw Error('ally grid not opened');
          for(const role of lanes){
            if(state.pickerRoleFilter!==role || !grid.querySelector('img')) throw Error('missing lane image grid '+role);
            if(pickNames().some(n=>[...picked,...blocked].includes(n))) throw Error('duplicate option '+role);
            const opt=pickNames()[0];
            document.getElementById('btn-picker-search-toggle').click();
            const input=document.getElementById('picker-search');
            input.value='zzzz000'; input.dispatchEvent(new Event('input',{bubbles:true}));
            if(pickNames().length) throw Error('missing empty search state');
            input.value=opt; input.dispatchEvent(new Event('input',{bubbles:true}));
            const match=[...grid.querySelectorAll('[data-champ-name]')].find(b=>b.dataset.champName===opt);
            if(!match) throw Error('ally search failed '+role);
            match.click();
            if(draft.teamAllies[role]!==opt || !allyField(role).textContent.includes(opt)) throw Error('selection lost '+role);
            picked.push(opt);
          }
          if(state.pickerRoleFilter!=='Support'||document.getElementById('team-fit-count').textContent!=='(3/4)') throw Error('wrong chain/count');
          const fourthAlly=pickNames()[0];grid.querySelector('[data-champ-name="'+fourthAlly+'"]').click();
          if(modal.classList.contains('hidden')||draft.allyPartner?.name!==fourthAlly||document.getElementById('team-fit-count').textContent!=='(4/4)')throw Error('fourth ally stays open');
          switchTeam('enemy');switchTeam('allyTeam');
          if(draft.allyPartner?.name!==fourthAlly||modal.classList.contains('hidden'))throw Error('full ally team preserved on switch');
          modal.querySelector('[data-action="picker-clear-ally-slot"][data-role="Support"]').click();
          const chain=()=>modal.querySelector('#picker-enemy-chain');
          const allyChip=role=>chain().querySelector('[data-action="picker-jump-ally-slot"][data-role="'+role+'"]');
          const swap=()=>chain().querySelector('[data-action="toggle-picker-ally-swap"]').click();
          swap(); allyChip('Baron').click(); allyChip('Jungle').click();
          if(draft.teamAllies.Baron!==picked[1]||draft.teamAllies.Jungle!==picked[0])throw Error('ally button swap failed');
          // Hold and drag the portrait back using the real pointer handlers.
          await new Promise(r=>setTimeout(r,250));
          chain().querySelector('#picker-enemy-chain-scroll').scrollLeft=0;
          const from=allyChip('Baron'), to=allyChip('Jungle'), rect=el=>el.getBoundingClientRect();
          const ptr=(el,type,r)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:7,button:0,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
          ptr(from,'pointerdown',rect(from));await new Promise(r=>setTimeout(r,220));
          if(!document.getElementById('enemy-drag-ghost'))throw Error('ally hold did not start drag');
          ptr(window,'pointermove',rect(to));ptr(window,'pointerup',rect(to));
          await new Promise(r=>setTimeout(r,420));
          if(draft.teamAllies.Baron!==picked[0]||draft.teamAllies.Jungle!==picked[1])throw Error('ally hold swap failed');
          // Move to an empty duo lane, then back. Partner spell must not follow its former hero.
          swap();allyChip('Mid').click();allyChip('Support').click();
          if(draft.teamAllies.Mid||draft.allyPartner?.name!==picked[2]||draft.allyPartnerSpell)throw Error('ally move to duo failed '+JSON.stringify({mode:state.pickerSwapMode,src:state.pickerSwapSourceIdx,mid:draft.teamAllies.Mid,duo:draft.allyPartner?.name,spell:draft.allyPartnerSpell,expected:picked[2]}));
          swap();allyChip('Support').click();allyChip('Mid').click();
          if(draft.allyPartner||draft.teamAllies.Mid!==picked[2])throw Error('ally move from duo failed');
          swap();allyChip('Mid').click();swap();
          if(state.pickerSwapMode||draft.teamAllies.Mid!==picked[2])throw Error('cancel changed ally');
          const done=modal.querySelector('[data-action="picker-done"]');
          if(!done.textContent.includes('3/4')) throw Error('missing partial Done');
          done.click();
          await new Promise(r=>setTimeout(r,250));
          allyField('Mid').click();
          if(state.pickerRoleFilter!=='Mid') throw Error('direct Mid picker failed');
          if(window.handleAndroidBack()!=='handled'||draft.teamAllies.Mid!==picked[2]) throw Error('cancel changed ally');
          await new Promise(r=>setTimeout(r,250));
          document.querySelector('[data-action="clear-team-ally"][data-role="Mid"]').click();
          if(draft.teamAllies.Mid || !allyField('Mid').textContent.includes('Unknown')) throw Error('reset failed');
          document.querySelector('[data-need="magic"]').click();
          if(state.teamFitNeed!=='magic'||document.querySelector('[data-need="magic"]').getAttribute('aria-pressed')!=='true') throw Error('quick fit failed');
          document.querySelector('[data-need="auto"]').click();
          if(state.teamFitNeed!=='auto') throw Error('quick fit reset');
          if(location.search){
            const lab=document.querySelector('.damage-lab');
            lab.open=true;
            const target=lab.querySelector('[data-lab=preset]');
            openChoice(target).querySelectorAll('.choice-list button')[1].click();
            if(target.value!=='light'||labSession.values.target!==2200) throw Error('lab picker');
            state.inGameFocus=true;
            renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
            const inventory=document.querySelector('select[data-inventory-add]');
            const item=inventory.options[1];
            search(openChoice(inventory),item.text)[0].click();
            if(!draft.inventory?.owned.includes(item.value)) throw Error('inventory picker');
          }
          if (!location.search) {
            state.autoSync=false;
            state.lastAnalysis=null;
            state.myRole='Mid'; state.laneFilter='All'; renderChampionGrid();
            const guide=document.getElementById('guide-modal-panel');
            const get=selector=>guide.querySelector(selector);
            const press=selector=>{
              const button=get(selector);
              if(!button) throw Error('guide control missing '+selector);
              button.click();
            };
            const visibleItems=()=>[...guide.querySelectorAll('[data-guide-items] [data-item]')].slice(0,5).map(x=>x.dataset.item);
            const champ=CHAMPS_BY_NAME.Vayne;
            const key=getCustomBuildKey(champ.name,'Dragon');
            state.customBuilds[key]={slots:{'1':{...champ.build,name:'Keep me'}}}; saveCustomBuilds();
            openGuideModal('Ashe');
            press('[data-action="enable-adc-playstyle"]');
            if(visibleItems()[1]!=='Phantom Dancer'||visibleItems()[2]!=='Blade of the Ruined King') throw Error('duel opening');
            press('[data-adc-fight][value="auto"]');
            press('[data-action="save-adc-playstyle"]');
            if(visibleItems()[1]!=="Runaan's Hurricane"||visibleItems()[2]!=='Blade of the Ruined King') throw Error('auto opening');
            press('[data-mode="base"]');
            const heroCard=name=>document.querySelector('#champion-grid [data-action="open-guide"][data-champ="'+name+'"]');
            const verifyCard=(name,mode)=>{
              const card=heroCard(name);
              if(card.dataset.loadout!==mode) throw Error(name+' card mode '+card.dataset.loadout+' expected '+mode);
              if(Array.from(card.querySelectorAll('[data-item]'),x=>x.dataset.item).slice(0,5).join()!==visibleItems().join()) throw Error(name+' card items differ from guide');
            };
            openGuideModal('Jhin');
            press('[data-mode="base"]'); verifyCard('Jhin','base');
            openGuideModal('Zeri');
            press('[data-action="enable-adc-playstyle"]'); verifyCard('Zeri','personalized');
            closeGuideModal();
            if(heroCard('Jhin').dataset.loadout!=='base') throw Error('Zeri selection changed Jhin');
            state.loadoutModes={}; loadUserPrefs(); renderChampionGrid();
            if(heroCard('Zeri').dataset.loadout!=='personalized'||heroCard('Jhin').dataset.loadout!=='base') throw Error('per-hero choice did not persist');
            // Simulate a second WebView updating exactly one choice and a profile change.
            const modes=JSON.parse(localStorage.getItem(LOADOUT_MODES_KEY));
            modes['Jhin|Dragon']='personalized';
            localStorage.setItem(LOADOUT_MODES_KEY,JSON.stringify(modes));
            window.dispatchEvent(new StorageEvent('storage',{key:LOADOUT_MODES_KEY}));
            if(heroCard('Jhin').dataset.loadout!=='personalized'||heroCard('Zeri').dataset.loadout!=='personalized') throw Error('cross-window selection not refreshed');
            openGuideModal('Jhin'); press('[data-mode="base"]');
            openGuideModal('Zeri'); verifyCard('Zeri','personalized');
            heroCard('Zeri').querySelector('[data-action="pin-card-hud"]').click();
            if(state.hudData?.champion!=='Zeri'||state.hudData.items.join()!==visibleItems().join()||!state.hudData.tag.includes('Personalized')) throw Error('Zeri card pin mismatch');
            openGuideModal('Ashe');
            press('[data-mode="onhit"]'); verifyCard('Ashe','onhit');
            if(visibleItems().join()!==fixed+",Wit's End") throw Error('On-Hit guide preview');
            const verifyGuidePaint=async()=>{
              // Allow other sheets' close transitions, layout and scroll anchoring to settle.
              await new Promise(resolve=>setTimeout(resolve,180));
              const sheet=guide, sc=get('#guide-modal-scroll');
              const tiles=[...get('[data-guide-items]').querySelectorAll('button')];
              const runes=[...get('[data-guide-runes]').querySelectorAll('[data-rune]')];
              if(tiles.length!==6||runes.length!==5) throw Error('missing guide build/rune tiles');
              if(getComputedStyle(sheet).transform!=='none'||getComputedStyle(sheet).willChange!=='auto') throw Error('composited guide sheet');
              for(const tile of [...tiles,...runes]){
                tile.scrollIntoView({block:'center',behavior:'instant'});
                const cs=getComputedStyle(tile), rect=tile.getBoundingClientRect(), bounds=sc.getBoundingClientRect();
                if(cs.opacity!=='1'||cs.visibility!=='visible'||cs.animationName!=='none'||!rect.width||!rect.height||rect.bottom<=bounds.top||rect.top>=bounds.bottom||!tile.textContent.trim()) throw Error('blank or clipped guide tile '+(tile.dataset.item||tile.dataset.rune));
                const left=Math.max(0,rect.left,bounds.left),right=Math.min(innerWidth,rect.right,bounds.right);
                const top=Math.max(0,rect.top,bounds.top),bottom=Math.min(innerHeight,rect.bottom,bounds.bottom);
                if(right<=left||bottom<=top) throw Error('tile outside viewport '+tile.dataset.item);
                const x=(left+right)/2,y=(top+bottom)/2,hit=document.elementFromPoint(x,y);
                if(!tile.contains(hit)) throw Error('guide tile not hittable '+(tile.dataset.item||tile.dataset.rune)+' hit='+hit?.tagName+'#'+hit?.id+' '+hit?.className+' pos='+x+','+y);
                const img=tile.querySelector('img');
                if(img&&img.loading!=='eager') throw Error('critical guide icon lazy-loaded');
              }
            };
            await verifyGuidePaint();
            press('[data-swap="healing"]'); await verifyGuidePaint();
            press('[data-swap="base"]'); await verifyGuidePaint();
            closeGuideModal(); openGuideModal('Ashe'); await verifyGuidePaint();

            closeGuideModal(); loadUserPrefs(); renderChampionGrid();
            if(heroCard('Ashe').dataset.loadout!=='onhit'||heroCard('Jhin').dataset.loadout!=='base'||heroCard('Zeri').dataset.loadout!=='personalized') throw Error('On-Hit overwrote other heroes');
            openGuideModal('Vayne');
            press('[data-action="enable-adc-playstyle"]');
            if(get('[data-adc-family]')?.textContent!=='On-Hit'||visibleItems()[1]!=='Blade of the Ruined King') throw Error('Vayne guide order');
            const card=()=>document.querySelector('#champion-grid [data-action="open-guide"][data-champ="Vayne"]');
            const cardItems=()=>Array.from(card().querySelectorAll('[data-item]'), x=>x.dataset.item).slice(0,5);
            if(cardItems().join()!==visibleItems().join()||!card().textContent.includes('Personalized')) throw Error('guide card differs from the pinned order');
            const prefs=get('[data-adc-playstyle-form]');
            prefs.closest('details').open=true;
            if(prefs.querySelector('[data-adc-weight="kiting"]').value!=='80') throw Error('Draft weights not shared');
            prefs.querySelector('[data-adc-weight="kiting"]').value=90;
            press('[data-action="save-adc-playstyle"]');
            if(JSON.parse(localStorage.getItem(PLAYSTYLE_KEY)).kiting!==90) throw Error('guide save failed');
            for (const mode of SWAP_MODES) {
              press('[data-swap="'+mode.id+'"]');
              const expected=previewCounterBuild(champ,mode.id).items.map(x=>x.item);
              if(!get('[data-adc-family]')||JSON.stringify(visibleItems())!==JSON.stringify(expected)) throw Error('guide mismatch '+mode.id);
            }
            press('[data-swap="base"]');
            press('[data-mode="1"]');
            if(get('[data-adc-family]')||getActiveLoadoutMode('Vayne','Dragon')!=='1') throw Error('custom slot ignored');
            await verifyGuidePaint();
            card().querySelector('[data-mode="base"]').click();
            if(cardItems().join()!==visibleItems().join()||card().textContent.includes('Personalized')) throw Error('Show Base kept the profile active');
            press('[data-guide-base="true"]');
            if(getActiveLoadoutMode('Vayne','Dragon')!=='base'||get('[data-adc-family]')) throw Error('Base failed');
            press('[data-action="enable-adc-playstyle"]');
            if(getCustomSlotsFor('Vayne','Dragon')['1'].name!=='Keep me') throw Error('lost custom slot');
            press('[data-swap="sustain"]');
            const expected=previewCounterBuild(champ,'sustain');
            press('[data-action="pin-modal-hud"]');
            const hud=state.hudData;
            if(hud?.champion!=='Vayne'||!hud.tag.includes('Personalized')||
              JSON.stringify(hud.items)!==JSON.stringify(expected.items.map(x=>x.item))||
              JSON.stringify(hud.runes.map(x=>x.name))!==JSON.stringify([expected.keystone,...expected.primaryRunes,expected.secondaryRune])) throw Error('pinned guide mismatch');
            // Kindred is a Jungle-only preset; the card and Guide must agree immediately and after storage reload.
            closeGuideModal(); openGuideModal('Kindred');
            const kindredChoice=get('[data-mode="onhit"]');
            if(!kindredChoice||kindredChoice.dataset.lane!=='Jungle'||get('[data-action="enable-adc-playstyle"]')) throw Error('Kindred Guide options');
            press('[data-mode="onhit"]'); verifyCard('Kindred','onhit');
            if(visibleItems().join()!==fixed+",Wit's End") throw Error('Kindred Guide core');
            await verifyGuidePaint();
            press('[data-action="pin-modal-hud"]');
            if(state.hudData?.champion!=='Kindred'||state.hudData.activeLane!=='Jungle'||state.hudData.items.join()!==visibleItems().join()||!state.hudData.spells.some(x=>x.name==='Smite')) throw Error('Kindred Guide HUD');
            closeGuideModal(); loadUserPrefs(); renderChampionGrid();
            if(heroCard('Kindred').dataset.loadout!=='onhit') throw Error('Kindred selection not saved');
            heroCard('Kindred').querySelector('[data-mode="base"]').click();
            if(heroCard('Kindred').dataset.loadout!=='base'||getActiveLoadoutMode('Kindred','Jungle')!=='base') throw Error('Kindred Guide reset');
          }
          // Exercise the actual Jungle Draft selector in the normal app and overlay.
          {
            const k=CHAMPS_BY_NAME.Kindred;
            state.myRole='Jungle'; state.myChamp=k;
            state.enemies=['Garen','Lee Sin','Ziggs','Jinx','Braum'].map(n=>CHAMPS_BY_NAME[n]);
            state.manualThreats=new Set(); state.fedEnemies=new Set(); state.teamAllies={}; state.allyPartner=null;
            state.inGameFocus=false; state.strategyLock=null;
            saveLoadoutMode('Kindred','Jungle','base');
            switchTab('analyzer'); state.lastAnalysis=computeLocalAnalysis(); renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
            const choice=document.querySelector('[data-mode="onhit"][data-champ="Kindred"][data-lane="Jungle"]');
            if(!choice) throw Error('Kindred Draft option missing');
            choice.click();
            const checkKindred=()=>{const r=state.lastAnalysis;
              if(r.activeBuildObj.loadoutMode!=='onhit'||r.items.slice(0,4).map(x=>x.item).join()!==fixed||!r.spellsObj.some(x=>x.name==='Smite'&&x.locked)||!r.primaryRunesObj.some(x=>x.name==='Legend: Alacrity'&&x.locked)) throw Error('Kindred Draft core/runes/Smite');
            };
            checkKindred();
            state.manualThreats=new Set(['healing']); state.lastAnalysis=computeLocalAnalysis(); renderAnalyzerOutput(state.lastAnalysis,{scroll:false});
            checkKindred(); if(state.lastAnalysis.items[4].item!=='Chempunk Chainsword') throw Error('Kindred Draft antiheal');
            loadUserPrefs(); if(getActiveLoadoutMode('Kindred','Jungle')!=='onhit') throw Error('Kindred Draft storage');
            document.querySelector('[data-mode="base"][data-champ="Kindred"][data-lane="Jungle"]').click();
            if(state.lastAnalysis.activeBuildObj.loadoutMode!=='base') throw Error('Kindred Draft reset');
            state.manualThreats=new Set();
            const saved=localStorage.getItem(LOADOUT_MODES_KEY);
            window.openBaseBuildPickerFromOverlay();
            document.querySelector('#picker-grid [data-champ-name="Kindred"]').click();
            const menu=document.getElementById('hud-build-choices');
            if(Array.from(menu.querySelectorAll('[data-choice]'),x=>x.dataset.choice).join()!=='base,onhit') throw Error('Kindred HUD choices');
            menu.querySelector('[data-choice="onhit"]').click();
            const hud=state.hudData;
            if(hud?.champion!=='Kindred'||hud.activeLane!=='Jungle'||hud.items.join()!==fixed+",Wit's End"||!hud.spells.some(x=>x.name==='Smite')||localStorage.getItem(LOADOUT_MODES_KEY)!==saved) throw Error('Kindred temporary HUD changed saved loadout');
          }
          // Reproduce the reported in-game Xayah FED transition through the actual buttons,
          // checking the visible item, retained core and Android overlay bridge payload.
          {
            state.myRole='Dragon'; state.myChamp=CHAMPS_BY_NAME.Xayah;
            state.enemies=['Jayce','Hecarim','Ekko','Jhin','Brand'].map(n=>CHAMPS_BY_NAME[n]);
            state.manualThreats=new Set(); state.fedEnemies=new Set(); state.teamAllies={}; state.allyPartner=null;
            state.teamFitNeed='auto'; state.matchHeroLock=null; state.strategyLock=null;
            state.inGameFocus=true; state.inventory=null; state.autoSync=false;
            saveLoadoutMode('Xayah','Dragon','onhit'); switchTab('analyzer');
            let nativePayload=null; const previousBridge=window.AndroidBridge;
            if(location.search) window.AndroidBridge={updateOverlayPayload:json=>{nativePayload=JSON.parse(json)}};
            runAnalysis({scroll:false});
            const checkFed=(want)=>{
              const r=state.lastAnalysis;
              if(r.champ.name!=='Xayah'||r.items.slice(0,4).map(x=>x.item).join()!==fixed||
                r.items[4].item!==want||document.querySelector('#draft-build-section [data-slot="4"]')?.dataset.item!==want)
                throw Error('FED flex did not refresh '+want);
              if(location.search&&nativePayload?.slots[4]?.name!==want) throw Error('native HUD stale '+want);
            };
            const fed=name=>document.querySelector('[data-action="toggle-fed-enemy"][data-champ-name="'+name+'"]').click();
            checkFed('Guardian Angel');
            fed('Ekko');checkFed('Maw of Malmortius');
            fed('Brand');checkFed('Maw of Malmortius');
            if(!state.lastAnalysis.items[4].reason.includes('Brand (FED)')) throw Error('Brand FED reason missing');
            fed('Ekko');checkFed('Maw of Malmortius');
            fed('Brand');checkFed('Guardian Angel');
            if(location.search){if(previousBridge===undefined) delete window.AndroidBridge; else window.AndroidBridge=previousBridge;}
            saveLoadoutMode('Xayah','Dragon','base');
            state.inGameFocus=false;
          }
          // Run through the public Base flow on both the narrow phone and the floating window.
          {
            const v=CHAMPS_BY_NAME.Vayne;
            const key=getCustomBuildKey('Vayne','Dragon');
            const slot={...v.build,name:'A & B "ADC" <Duo>',core:[...v.build.core].reverse(),runes:{primary:[{},42,null]}};
            const stale={...v.build,core:['Retired item',...v.build.core.slice(1)]};
            state.customBuilds[key]={slots:{'2':slot,'3':stale}};
            state.loadoutModes[key]='2';
            saveCustomBuilds();
            const saved=()=>[PLAYSTYLE_KEY,LOADOUT_MODES_KEY,'wrf_custom_builds_v1'].map(k=>localStorage.getItem(k)).join('|');
            const before=saved();
            const menu=document.getElementById('hud-build-choices');
            const pick=()=>document.querySelector('#picker-grid [data-champ-name="Vayne"]').click();
            for(const mode of ['base','personalized','onhit','2']){
              const previous=state.hudData;
              window.openBaseBuildPickerFromOverlay();
              pick();
              if(previous!==state.hudData||!menu.clientWidth||menu.scrollWidth>menu.clientWidth+1) throw Error('Base picker display');
              const options=()=>Array.from(menu.querySelectorAll('[data-choice]'),x=>x.dataset.choice).join();
              if(options()!=='base,personalized,onhit,2') throw Error('HUD choices '+options());
              if(!menu.querySelector('[data-choice="2"] strong').textContent.includes(slot.name)||menu.querySelector('duo')) throw Error('custom label did not render as plain text');
              if(mode==='base'){
                menu.querySelector('[data-lane="Baron"]').click();
                if(options()!=='base') throw Error('lane leaked custom slots');
                if(window.handleAndroidBack()!=='handled'||menu.clientWidth||state.hudData!==previous) throw Error('Back from HUD chooser');
                pick();
              }
              const expected=previewCounterBuild(v,'base','primary',mode);
              menu.querySelector('[data-choice="'+mode+'"]').click();
              if(!state.hudData||state.hudData===previous||state.hudData.activeLane!=='Dragon'||
                state.hudData.items.join()!==expected.items.map(s=>s.item).join()||saved()!==before) throw Error('Base picker '+mode);
            }
          }
          // The same live Draft Coach surfaces must explain kept and changed keystones.
          {
            state.myRole='Dragon'; state.myChamp=CHAMPS_BY_NAME.Smolder;
            state.manualThreats=new Set(); state.fedEnemies=new Set(); state.allyPartner=null; state.teamAllies={};
            state.strategyLock=null; state.matchHeroLock=null; state.inGameFocus=false; state.autoSync=false;
            saveLoadoutMode('Smolder','Dragon','base'); switchTab('analyzer');
            const verify=(names, want, explanation, swapped)=>{
              state.enemies=names.map(n=>CHAMPS_BY_NAME[n]); runAnalysis({scroll:false});
              const r=state.lastAnalysis, reason=document.querySelector('[data-keystone-decision]');
              const tile=document.querySelector('.rune-row [data-rune="'+want+'"]');
              if(r?.keystone!==want||!reason?.textContent.includes(explanation)||!tile||tile.textContent.includes('SWAP')!==swapped)
                throw Error('Keystone decision not visible '+want);
            };
            verify(['Mordekaiser','Ekko','Akali','Zeri','Senna'],'Fleet Footwork','Lane poke',false);
            verify(['Darius',"Kha'Zix",'Zed','Samira','Nautilus'],'Phase Rush','does not remove hard CC',true);
          }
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
        '--virtual-time-budget=9000','--dump-dom',pathToFileURL(file).href+mode],
      {timeout:35000,maxBuffer:32*1024*1024,encoding:'utf8'});
      assert.equal(r.status,0,r.stderr?.slice(-400));
      assert.equal(r.stdout.match(/<title>([^<]*)<\/title>/)?.[1],'PASSED');
    }
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
