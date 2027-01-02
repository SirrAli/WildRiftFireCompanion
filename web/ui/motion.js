// Premium motion controller. UI-only; never calls the counter engine from a gesture.
// All temporary styles and event locks are released on cancellation, resize or tab changes.
const Motion = (() => {
  const key = 'companion_motion_v1';
  const defaults = { profile: 'ultra', swipe: true, haptic: true, effects: true };
  let prefs = {...defaults};
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    if (['light','balanced','ultra'].includes(saved.profile)) prefs.profile = saved.profile;
    for (const k of ['swipe','haptic','effects']) if (typeof saved[k] === 'boolean') prefs[k] = saved[k];
  } catch (_) {}
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let config, gesture = null, settle = null, suppressClickUntil = 0, portrait = null, portraitFlight = null, parallaxFrame = 0;
  const el = id => document.getElementById(id);
  const view = tab => el('view-' + tab);
  const enabled = () => !reduced.matches && prefs.profile !== 'light' && !config?.overlay();
  const duration = () => prefs.profile === 'ultra' ? 310 : 220;
  const ease = 'cubic-bezier(.16,1,.3,1)';
  const controls = 'input,textarea,select,[contenteditable],[role="slider"],[draggable="true"],[data-picker-chain-drag],[data-enemy-drag-card],[data-ally-chain-idx],[data-picker-chain-slot],[data-ally-lane],[data-team-lane],.enemy-drag-card,.enemy-slot-card,[data-enemy-idx],[data-enemy-slot],#enemy-slots,#draft-enemy-slots,#floating-hud,#draft-quick-nav,[data-motion-ignore]';
  const visible = n => n && !n.classList.contains('hidden') && getComputedStyle(n).display !== 'none';
  function updatePrefs() {
    document.documentElement.dataset.motion = reduced.matches ? 'light' : prefs.profile;
    document.documentElement.dataset.motionEffects = prefs.effects ? 'on' : 'off';
    document.documentElement.dataset.motionSwipe = prefs.swipe ? 'on' : 'off';
    document.querySelectorAll('[data-motion-pref]').forEach(n => {
      const k = n.dataset.motionPref;
      if (n.type === 'checkbox') n.checked = prefs[k];
      else n.value = prefs[k];
    });
  }
  function init(next) {
    config = next;
    updatePrefs();
    // Prevent global gestures from interfering with nested horizontal carousels or Android Back.
    document.addEventListener('touchstart', start, {passive:true});
    document.addEventListener('touchmove', move, {passive:false});
    document.addEventListener('touchend', end, {passive:false});
    document.addEventListener('touchcancel', cancel, {passive:true});
    window.addEventListener('resize', cancel);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
    reduced.addEventListener?.('change', () => { cancel(); updatePrefs(); });
    document.addEventListener('change', e => {
      const n = e.target, k = n.dataset?.motionPref;
      if (!Object.prototype.hasOwnProperty.call(defaults, k)) return;
      if (k === 'profile' && ['light','balanced','ultra'].includes(n.value)) prefs.profile = n.value;
      else if (k !== 'profile' && n.type === 'checkbox') prefs[k] = n.checked;
      cancel(); updatePrefs();
      try { localStorage.setItem(key, JSON.stringify(prefs)); } catch (_) {}
    });
    // A cancelled tap must never open a card, change a draft, or launch a link.
    // Genuine keyboard/programmatic activation (detail 0) stays accessible.
    document.addEventListener('click', e => {
      if (e.detail > 0 && suppressClickUntil > 0 && performance.now() <= suppressClickUntil && e.target.closest('main')) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    }, true);
    document.addEventListener('click', capturePortrait, true);
    document.addEventListener('click', favorite, true);
    document.addEventListener('click', e => {
      const action=e.target.closest('[data-action]')?.dataset.action;
      if(!enabled())return;
      if(action==='run-analysis'){
        // The engine remains synchronous; animate the real result, never add artificial latency.
        requestAnimationFrame(()=>{
          const banner=el('draft-hero-banner');
          if(banner?.getClientRects().length)banner.animate?.([{opacity:.7,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],{duration:duration(),easing:ease});
        });
      }
      if(['toggle-hud','restore-hud','minimize-hud'].includes(action)){
        requestAnimationFrame(()=>{
          const target=['hud-expanded','hud-orb','btn-toggle-hud'].map(el).find(n=>n?.getClientRects().length);
          target?.animate?.([{opacity:.65,transform:'scale(.96)'},{opacity:1,transform:'scale(1)'}],{duration:200,easing:ease});
        });
      }
    },true);
    document.addEventListener('scroll',e=>{
      if(!enabled()||!prefs.effects||!['guide-modal-scroll','guide-modal-body'].includes(e.target.id)||parallaxFrame)return;
      parallaxFrame=requestAnimationFrame(()=>{
        parallaxFrame=0;
        const art=el('guide-modal')?.querySelector('.champ-hero-splash');
        if(art)art.style.transform='translateY('+Math.min(18,e.target.scrollTop*.08)+'px) scale(1.04)';
      });
    },{capture:true,passive:true});
    document.addEventListener('click', e => {
      const b=e.target.closest('[data-motion-history]');
      if(b && !b.disabled && !gesture) restoreDraft(b.dataset.motionHistory==='undo'?-1:1);
    });
    document.addEventListener('click', e => {
      const nav = e.target.closest('[data-action="switch-tab"]');
      if (gesture && (nav || settle)) cancel();
    }, true);
  }
  function allowed(target) {
    if (!config || config.overlay() || !prefs.swipe || !config.ready()) return false;
    if (!target || !target.closest('main') || target.closest(controls)) return false;
    if (document.activeElement?.matches('input,textarea,select,[contenteditable]')) return false;
    if (config.modalIds.some(id => visible(el(id)))) return false;
    for (let n=target; n && n.tagName !== 'MAIN'; n=n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 3 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return false;
    }
    return true;
  }
  function start(e) {
    const interrupted=!!settle;
    if (settle) {
      // Complete an already released swipe before accepting the next one.
      settle.finish();
    }
    if (gesture) cancel();
    if (e.touches.length !== 1) return;
    const t=e.touches[0], w=innerWidth;
    // Re-hit-test against the committed destination after a quick successive touch.
    const target=interrupted ? document.elementFromPoint?.(t.clientX,t.clientY)||e.target : e.target;
    if (!interrupted) suppressClickUntil=0;
    if (!allowed(target)) return;
    if (t.clientX < 27 || t.clientX > w-27) return;
    const tab=config.active(), index=config.tabs.indexOf(tab);
    if (index < 0 || !visible(view(tab))) return;
    // The finger may have landed on a departing, now hidden panel during settlement.
    const source=view(tab);
    if (target.closest('section[id^="view-"]') && !source.contains(target)) return;
    gesture={id:t.identifier,x:t.clientX,y:t.clientY,t:performance.now(),index,tab,w,claimed:false,dx:0,dir:0};
  }
  function cleanupPreview(g) {
    if (!g?.preview) return;
    const n=g.preview;
    n.classList.add('hidden');
    n.classList.remove('motion-preview');
    n.style.removeProperty('transform');
    n.style.removeProperty('--preview-top');
    n.style.removeProperty('--preview-left');
    n.style.removeProperty('--preview-width');
    n.style.removeProperty('--preview-bottom');
    n.inert=g.previewInert;
    if (g.previewAria === null) n.removeAttribute('aria-hidden'); else n.setAttribute('aria-hidden',g.previewAria);
    n.scrollTop=0;
    g.preview=null;
  }
  function cancel(navIndex) {
    const g=gesture; gesture=null;
    if (settle) { for (const a of settle.animations) a.cancel(); settle=null; }
    if (!g) return;
    cleanupPreview(g);
    const n=view(g.tab);
    n?.classList.remove('motion-dragging');
    n?.style.removeProperty('transform');
    document.documentElement.classList.remove('motion-paging','motion-settling');
    const nav=config.nav();
    nav?.style.removeProperty('--paging-duration');
    nav?.style.setProperty('--nav-i',typeof navIndex==='number'?navIndex:config.navIndex(g.tab));
    if (g.claimed) suppressClickUntil=performance.now()+350;
  }
  function selectPreview(g, dir) {
    cleanupPreview(g);
    g.dir=dir;
    const next=config.tabs[g.index+dir];
    if (!next || !enabled()) return;
    const n=view(next), source=view(g.tab);
    if (!n || !source) return;
    config.prepare(next);
    // Cache untransformed geometry on claim, not after translating the active page.
    // Otherwise reversing the drag makes the new preview inherit the old X offset.
    const rect=g.rect;
    const top=Math.max(g.headerBottom,rect.top + g.scrollY - (config.scroll(next)||0),0);
    const scrollOffset=Math.max(0,top-(rect.top+g.scrollY-(config.scroll(next)||0)));
    g.preview=n; g.previewInert=n.inert; g.previewAria=n.getAttribute('aria-hidden');
    n.inert=true; n.setAttribute('aria-hidden','true');
    n.style.setProperty('--preview-top',top+'px');
    n.style.setProperty('--preview-left',rect.left+'px');
    n.style.setProperty('--preview-width',rect.width+'px');
    n.style.setProperty('--preview-bottom',g.bottom+'px');
    n.style.transform='translate3d('+dir*g.w+'px,0,0)';
    n._motionTab?.cancel();
    n.classList.remove('tab-enter','tab-animate-in');
    n.classList.add('motion-preview');
    n.classList.remove('hidden');
    n.scrollTop=scrollOffset;
  }
  function move(e) {
    const g=gesture;
    if (!g || settle) return;
    if (e.touches.length !== 1 || config.active() !== g.tab) { cancel(); return; }
    const t=Array.from(e.touches).find(t=>t.identifier===g.id);
    if (!t) { cancel(); return; }
    const dx=t.clientX-g.x, dy=t.clientY-g.y;
    if (!g.claimed) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 12) return;
      if (Math.abs(dy)>=Math.abs(dx)*.85 || !e.cancelable) { cancel(); return; }
      g.claimed=true;
      if (enabled()) {
        const current=view(g.tab);
        current._motionTab?.cancel();
        current.classList.remove('tab-enter','tab-animate-in');
        current.classList.add('motion-dragging');
        g.rect=current.getBoundingClientRect();
        g.scrollY=window.scrollY||0;
        g.headerBottom=el('app-header')?.getBoundingClientRect().bottom||0;
        const navRect=config.nav()?.getBoundingClientRect();
        g.bottom=Math.max(0,navRect && navRect.top>innerHeight/2 ? innerHeight-navRect.top : 0);
        document.documentElement.classList.add('motion-paging');
      }
    }
    if (!e.cancelable) { cancel(); return; }
    e.preventDefault();
    const dir=dx<0?1:-1;
    if (dir!==g.dir) selectPreview(g,dir);
    const bounded=Math.max(-g.w,Math.min(g.w,dx));
    g.dx=bounded;
    suppressClickUntil=performance.now()+350;
    if (enabled()) {
      const distance = g.preview ? bounded : bounded*.22;
      view(g.tab).style.transform='translate3d('+distance+'px,0,0)';
      if(g.preview) {
        g.preview.style.transform='translate3d('+(dir*g.w+bounded)+'px,0,0)';
        const nav=config.nav(), a=config.navIndex(g.tab), b=config.navIndex(config.tabs[g.index+dir]);
        nav?.style.setProperty('--nav-i',a+(b-a)*Math.min(1,Math.abs(dx)/g.w));
      } else config.nav()?.style.setProperty('--nav-i',config.navIndex(g.tab));
    }
  }
  function end(e) {
    const g=gesture;
    if (!g || settle) return;
    if (!g.claimed || e.touches.length) { cancel(); return; }
    if(e.cancelable) e.preventDefault();
    const next=config.tabs[g.index+g.dir];
    // A fast, deliberate flick or a long drag commits; short/vertical drags snap back.
    const speed=Math.abs(g.dx)/Math.max(1,performance.now()-g.t);
    const commit=Boolean(next && (Math.abs(g.dx)>g.w*.25 || (Math.abs(g.dx)>45 && speed>.45)));
    const navigate=() => {
      if (gesture!==g) return;
      cancel(commit?config.navIndex(next):undefined);
      if (commit && config.active()===g.tab) {
        config.switch(next,true);
        config.haptic();
      }
    };
    if (!enabled() || !view(g.tab).animate) { navigate(); return; }
    const current=view(g.tab);
    // Settle both panels and the nav indicator in the same interval.
    // At the outside edge there is no preview; still spring the current panel back.
    const ms=commit?Math.min(duration(),260):200;
    const nav=config.nav();
    nav?.style.setProperty('--paging-duration',ms+'ms');
    document.documentElement.classList.add('motion-settling');
    nav?.style.setProperty('--nav-i',config.navIndex(commit?next:g.tab));
    const options={duration:ms,easing:ease,fill:'forwards'};
    const animations=[current.animate([{transform:current.style.transform},{transform:'translate3d('+(commit?-g.dir*g.w:0)+'px,0,0)'}],options)];
    if(g.preview) animations.push(g.preview.animate([{transform:g.preview.style.transform},{transform:'translate3d('+(commit?0:g.dir*g.w)+'px,0,0)'}],options));
    settle={animations,finish:navigate};
    Promise.all(animations.map(a=>a.finished)).then(navigate,()=>{});
  }
  function tabEnter(tab,previous,swiped) {
    if(gesture) cancel();
    const n=view(tab);
    if(!n || !enabled() || swiped || previous===tab || !previous || !n.animate) return;
    const dir=Math.sign(config.tabs.indexOf(tab)-config.tabs.indexOf(previous))||1;
    // Animate only short-lived translations; don't retain transformed scrolling layers.
    n._motionTab?.cancel();
    n._motionTab=n.animate([{transform:'translate3d('+dir*32+'px,0,0)',opacity:.72},{transform:'translate3d(0,0,0)',opacity:1}],{duration:duration(),easing:ease});
  }
  function capturePortrait(e) {
    portrait=null;
    if (!enabled()) return;
    const action=e.target.closest('[data-action="open-guide"]');
    const card=action?.closest('.champ-card,.hero-card');
    const source=card?.querySelector('.tier-ring img') || card?.querySelector('img:not([data-is-splash])');
    if (!source?.complete || !source.naturalWidth) return;
    portrait={rect:source.getBoundingClientRect(),src:source.currentSrc||source.src,at:performance.now(),source};
  }
  function animatePortrait(reverse=false) {
    if(!enabled()) { portrait=null; return; }
    const target=el('guide-modal')?.querySelector('.hero-portrait-aura');
    if(!portrait || !target || !portrait.source.isConnected || (!reverse&&performance.now()-portrait.at>1000)) return;
    const targetRect=target.getBoundingClientRect(), sourceRect=portrait.source.getBoundingClientRect();
    if(!targetRect.width||!sourceRect.width||!targetRect.height||!sourceRect.height||sourceRect.bottom<0||sourceRect.top>innerHeight) return;
    // Only the portrait is cloned, not an entire guide or arbitrary HTML.
    portraitFlight?.remove();
    const blob=document.createElement('img'); blob.className='motion-portrait-flight'; blob.alt=''; blob.setAttribute('aria-hidden','true');
    blob.src=portrait.src;
    const from=reverse?targetRect:sourceRect, to=reverse?sourceRect:targetRect;
    Object.assign(blob.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'});
    document.body.append(blob); portraitFlight=blob;
    if(!blob.animate){blob.remove();return;}
    const a=blob.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:'translate('+(to.left-from.left)+'px,'+(to.top-from.top)+'px) scale('+to.width/from.width+','+to.height/from.height+')',opacity:.94}],{duration:duration(),easing:ease});
    const done=()=>{blob.remove();if(portraitFlight===blob)portraitFlight=null;};
    a.finished.then(done,done);
    if(reverse) portrait=null;
  }
  function guideOpen() {
    if (!enabled())return;
    requestAnimationFrame(()=>animatePortrait(false));
    const stage=el('guide-modal')?.querySelector('.champ-hero-stage');
    stage?.animate?.([{opacity:.65},{opacity:1}],{duration:duration(),easing:ease});
    const art=stage?.querySelector('.champ-hero-splash');
    art?.animate?.([{transform:'scale(1.07)'},{transform:'scale(1)'}],{duration:650,easing:ease});
  }
  function guideClose(){animatePortrait(true);}
  function favorite(e) {
    if(!enabled())return;
    const n=e.target.closest('[data-action="toggle-fav"],[data-action="toggle-favorite"]');
    if(!n)return;
    const card=n.closest('.hero-card,.champ-card');
    const id=card?.dataset.slug||card?.dataset.champ;
    requestAnimationFrame(()=>{
      const fresh=[...document.querySelectorAll('.hero-card,.champ-card')].find(x=>(x.dataset.slug||x.dataset.champ)===id);
      (fresh?.querySelector('[data-action="toggle-fav"],[data-action="toggle-favorite"]')||n)?.animate?.([{transform:'scale(.85)'},{transform:'scale(1.23)',offset:.55},{transform:'scale(1)'}],{duration:340,easing:ease});
    });
  }
  // FLIP uses the already rendered portraits, keyed by image URI. Purely visual, never edits pick state.
  const picks = new Map();
  let history=[], historyIndex=-1, restoring=false;
  function captureDraft() {
    if (!config?.history || config.overlay() || restoring) return;
    if(config.inGame()){history=[];historyIndex=-1;historyButtons();return;}
    const snapshot=JSON.stringify(config.history.capture());
    if (history[historyIndex]===snapshot) return;
    history=history.slice(0,historyIndex+1);
    history.push(snapshot);
    if(history.length>31)history.shift();
    historyIndex=history.length-1;
    historyButtons();
  }
  function historyButtons() {
    const blocked=config?.overlay()||config?.inGame();
    document.querySelectorAll('[data-motion-history]').forEach(b=>{
      b.disabled=Boolean(blocked || (b.dataset.motionHistory==='undo'?historyIndex<=0:historyIndex>=history.length-1));
    });
  }
  function restoreDraft(dir) {
    if(!config?.history || config.overlay() || config.inGame() || restoring) return;
    const i=historyIndex+dir;
    if(i<0||i>=history.length)return;
    restoring=true;
    try {
      config.history.restore(JSON.parse(history[i]));
      historyIndex=i;
      config.haptic();
    } finally {restoring=false;historyButtons();}
  }
  function resultChange(rootId) {
    const root=el(rootId);
    if(!root||!enabled())return;
    const last=picks.get(rootId)||new Map(), next=new Map();
    for(const slot of root.querySelectorAll('[data-slot]')){
      const id=slot.dataset.item||slot.dataset.slug, key=slot.dataset.slot;
      if(!id)continue;
      next.set(key,id);
      if(last.has(key)&&last.get(key)!==id){
        slot.animate?.([{transform:'scale(.88)',opacity:.55},{transform:'scale(1.045)',opacity:1,offset:.62},{transform:'scale(1)',opacity:1}],{duration:390,easing:ease});
      }
    }
    picks.set(rootId,next);
  }
  function draftPicks(rootId) {
    const root=el(rootId);
    if(!root || !visible(root) || !root.getClientRects().length || !enabled() || gesture) return;
    const now=new Map(), imgs=[...root.querySelectorAll('img')].filter(n=>n.getBoundingClientRect().width>10);
    for(const img of imgs){
      const k=img.getAttribute('src');
      if(!k||now.has(k))continue;
      const r=img.getBoundingClientRect(); now.set(k,r);
      const old=picks.get(rootId)?.get(k);
      if(!old)img.animate?.([{transform:'scale(.82)',opacity:.5},{transform:'scale(1)',opacity:1}],{duration:240,easing:ease});
      else if(Math.abs(old.left-r.left)>4 || Math.abs(old.top-r.top)>4) img.animate?.([{transform:'translate('+(old.left-r.left)+'px,'+(old.top-r.top)+'px)'},{transform:'translate(0,0)'}],{duration:duration(),easing:ease});
    }
    picks.set(rootId,now);
  }
  return {init,tabEnter,cancel,guideOpen,guideClose,draftPicks,captureDraft,resultChange,haptic:()=>prefs.haptic,motionEnabled:enabled};
})();
