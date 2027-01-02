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
  let shell = false, shellObserver;
  const compact = matchMedia('(max-width: 1023.98px)');
  let config, gesture = null, settle = null, suppressClickUntil = 0, warmTimer = 0, warmGeneration = 0, portrait = null, portraitFlight = null, parallaxFrame = 0;
  const el = id => document.getElementById(id);
  const view = tab => el('view-' + tab);
  const enabled = () => !reduced.matches && prefs.profile !== 'light' && !config?.overlay();
  const duration = () => prefs.profile === 'ultra' ? 310 : 220;
  const ease = 'cubic-bezier(.16,1,.3,1)';
  const hasPointer = typeof PointerEvent !== 'undefined';
  const warm = new Map();
  // Only adjacent pages are laid out during idle time. The active page remains the real
  // document scroller; the two moving surfaces are clipped to the viewport on drag.
  const scroller = '.overflow-x-auto,.overflow-x-scroll,.overflow-auto,.overflow-scroll,[data-motion-scroll]';
  const controls = 'input,textarea,select,[contenteditable],[role="slider"],[draggable="true"],[data-picker-chain-drag],[data-enemy-drag-card],[data-ally-chain-idx],[data-picker-chain-slot],[data-ally-lane],[data-team-lane],.enemy-drag-card,.enemy-slot-card,[data-enemy-idx],[data-enemy-slot],#draft-enemy-slots,#floating-hud,#draft-quick-nav,[data-motion-ignore]';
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
  function configureShell() {
    const next = !!compact.matches && !config.overlay() && typeof ResizeObserver !== 'undefined';
    if (shell === next) return;
    const active = view(config.active());
    const y = shell ? active?.scrollTop || 0 : window.scrollY || 0;
    cancel(); clearWarm();
    shell = next;
    const root = document.documentElement;
    if (shell) {
      root.classList.add('motion-shell');
      const header = el('app-header');
      const size = () => root.style.setProperty('--shell-top', (header?.offsetHeight || 0)+'px');
      size();
      shellObserver = new ResizeObserver(size);
      if (header) shellObserver.observe(header);
      if(active) active.scrollTop = y;
    } else {
      shellObserver?.disconnect(); shellObserver = null;
      root.classList.remove('motion-shell');
      root.style.removeProperty('--shell-top');
      window.scrollTo(0,y);
    }
  }
  function init(next) {
    config = next;
    updatePrefs();
    configureShell();
    compact.addEventListener?.('change',()=>{configureShell();scheduleWarm();});
    // Pointer Events + touch-action reserve horizontal motion before the browser starts
    // a scroll. The old TouchEvent recognizer only runs on older WebViews.
    if (hasPointer) {
      document.addEventListener('pointerdown', pointerDown, {capture:true,passive:true});
      document.addEventListener('pointermove', pointerMove, {capture:true,passive:false});
      document.addEventListener('pointerup', pointerUp, {capture:true,passive:false});
      document.addEventListener('pointercancel', pointerCancel, {capture:true,passive:true});
      document.addEventListener('lostpointercapture', e => {
        if (gesture?.id===e.pointerId && !settle && gesture.claimed && e.target===gesture.main) cancel();
      }, true);
    } else {
      document.addEventListener('touchstart', start, {passive:true});
      document.addEventListener('touchmove', move, {passive:false});
      document.addEventListener('touchend', end, {passive:false});
      document.addEventListener('touchcancel', cancel, {passive:true});
    }
    window.addEventListener('resize', () => { cancel(); clearWarm(); scheduleWarm(); });
    window.addEventListener('blur', () => { cancel(); clearWarm(); });
    document.addEventListener('visibilitychange', () => { if(document.hidden){cancel();clearWarm();}else scheduleWarm(); });
    reduced.addEventListener?.('change', () => { cancel(); clearWarm(); updatePrefs(); scheduleWarm(); });
    document.addEventListener('change', e => {
      const n = e.target, k = n.dataset?.motionPref;
      if (!Object.prototype.hasOwnProperty.call(defaults, k)) return;
      if (k === 'profile' && ['light','balanced','ultra'].includes(n.value)) prefs.profile = n.value;
      else if (k !== 'profile' && n.type === 'checkbox') prefs[k] = n.checked;
      cancel(); clearWarm(); updatePrefs(); scheduleWarm();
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
    // A previously used search box may still have focus after Android hides its IME.
    // Only an actual touch on the form is excluded, not every touch on the page.
    if (config.modalIds.some(id => visible(el(id)))) return false;
    if (hasPointer) {
      // Known scroll containers only; avoid forced layout on every ancestor of a card.
      for(let n=target.closest(scroller);n;n=n.parentElement?.closest(scroller)) {
        if (n.scrollWidth>n.clientWidth+3) return false;
      }
    } else {
      for(let n=target;n && n.tagName!=='MAIN';n=n.parentElement) {
        if(n.scrollWidth>n.clientWidth+3 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return false;
      }
    }
    return true;
  }
  function stamp(e) {
    return Number.isFinite(e.timeStamp) && e.timeStamp>=0 ? e.timeStamp : performance.now();
  }
  function geometry(tab, target, stopAnimation=true) {
    const current=view(tab), main=target?.closest('main') || current?.parentElement;
    if (!current || !main) return null;
    // Cancel a previous tap entrance before measuring its untransformed origin.
    if(stopAnimation)current._motionTab?.cancel();
    const rect=current.getBoundingClientRect(), header=el('app-header')?.getBoundingClientRect();
    const navRect=config.nav()?.getBoundingClientRect();
    const scrollY=window.scrollY||0;
    return {current,main,rect,scrollY,headerBottom:Math.max(0,header?.bottom||0),
      bottom:Math.max(0,navRect && navRect.top>innerHeight/2?innerHeight-navRect.top:0),
      mainHeight:main.getBoundingClientRect().height,
      originTop:rect.top+scrollY};
  }
  function setSurface(n,g,scroll) {
    const naturalTop=g.originTop-scroll, top=Math.max(g.headerBottom,naturalTop,0);
    // A scroll position beyond the viewport can only be reached in a tall document.
    n.style.setProperty('--preview-top',Math.min(top,innerHeight-g.bottom-1)+'px');
    n.style.setProperty('--preview-left',g.rect.left+'px');
    n.style.setProperty('--preview-width',g.rect.width+'px');
    n.style.setProperty('--preview-bottom',g.bottom+'px');
    return Math.max(0,top-naturalTop);
  }
  function clearSurface(n) {
    for(const prop of ['transform','--preview-top','--preview-left','--preview-width','--preview-bottom']) n.style.removeProperty(prop);
  }
  function releaseWarm(n) {
    const record=warm.get(n); if(!record)return;
    warm.delete(n);
    n.classList.remove('motion-standby');
    clearSurface(n);
    n.inert=record.inert;
    if(record.aria===null)n.removeAttribute('aria-hidden');else n.setAttribute('aria-hidden',record.aria);
  }
  function clearWarm() {
    warmGeneration++;
    if(warmTimer) {
      if(typeof cancelIdleCallback==='function') cancelIdleCallback(warmTimer);
      else clearTimeout(warmTimer);
      warmTimer=0;
    }
    for(const n of [...warm.keys()])releaseWarm(n);
  }
  function scheduleWarm() {
    if(!config?.ready() || !prefs.swipe || !enabled() || document.hidden || gesture || warmTimer) return;
    const i=config.tabs.indexOf(config.active());
    if([-1,1].every(d=>!config.tabs[i+d]||warm.has(view(config.tabs[i+d]))))return;
    const generation=warmGeneration;
    const prepare=() => {
      warmTimer=0;
      if(generation!==warmGeneration || gesture || !config.ready() || !enabled() || document.hidden || (!shell && config.modalIds.some(id=>visible(el(id))))) return;
      const tab=config.active(), index=config.tabs.indexOf(tab), g=shell?null:geometry(tab,null,false);
      if(index<0||(!shell&&(!g||!g.rect.width)))return;
      for(const dir of [-1,1]) {
        const next=config.tabs[index+dir], n=next&&view(next);
        if(!n || !n.classList.contains('hidden') || warm.has(n))continue;
        config.prepare?.(next);
        // Layout, but do not paint or expose the offscreen tab to accessibility or events.
        warm.set(n,{inert:n.inert,aria:n.getAttribute('aria-hidden')});
        n.inert=true;n.setAttribute('aria-hidden','true');
        if(!shell)setSurface(n,g,config.scroll(next)||0);
        n.style.transform='translate3d('+dir*innerWidth+'px,0,0)';
        n.classList.add('motion-standby');
        if(shell && config.scroll(next) && n.scrollTop!==config.scroll(next))n.scrollTop=config.scroll(next);
      }
    };
    if(shell){prepare();return;}
    if(typeof requestIdleCallback==='function') warmTimer=requestIdleCallback(prepare,{timeout:450});
    else if(typeof setTimeout==='function') warmTimer=setTimeout(prepare,100);
  }
  function begin(e, id, x, y, pointer) {
    const interrupted=!!settle;
    if(settle) settle.finish();
    if(gesture) cancel();
    const target=interrupted?document.elementFromPoint?.(x,y)||e.target:e.target;
    if(!interrupted)suppressClickUntil=0;
    if(!allowed(target))return;
    const w=innerWidth;
    // Leave only the outermost system edge to Android. Android may still cancel its own gesture.
    if(x<=12||x>=w-12)return;
    const tab=config.active(),index=config.tabs.indexOf(tab), source=view(tab);
    if(index<0||!visible(source))return;
    if(target.closest('section[id^="view-"]')&&!source.contains(target))return;
    const g=enabled()?(shell?{current:source}:geometry(tab,target)):null;
    const main=target.closest('main');
    gesture={...g,id,x,y,t:stamp(e),lastT:stamp(e),lastX:x,index,tab,w,claimed:false,dx:0,dir:0,pointer,main};
  }
  function start(e) {
    if(e.touches.length!==1){cancel();return;}
    const t=e.touches[0];begin(e,t.identifier,t.clientX,t.clientY,false);
  }
  function pointerDown(e) {
    if(e.pointerType!=='touch' && e.pointerType!=='pen')return;
    if(!e.isPrimary){cancel();return;}
    begin(e,e.pointerId,e.clientX,e.clientY,true);
  }
  function cleanupPreview(g) {
    if(!g?.preview)return;
    const n=g.preview;
    if(!shell)n.scrollTop=0;
    n.classList.add('hidden');
    n.classList.remove('motion-preview');
    clearSurface(n);
    n.inert=g.previewInert;
    if(g.previewAria===null)n.removeAttribute('aria-hidden');else n.setAttribute('aria-hidden',g.previewAria);
    g.preview=null;
  }
  function cancel(navIndex) {
    const g=gesture;gesture=null;
    if(settle){if(settle.timer)clearTimeout(settle.timer);for(const a of settle.animations)a.cancel();settle=null;}
    if(!g)return;
    if(g.pointer && g.main?.hasPointerCapture?.(g.id)) {
      try{g.main.releasePointerCapture(g.id);}catch(_){}
    }
    cleanupPreview(g);
    const n=view(g.tab);
    if(g.fixed) {
      n.classList.remove('motion-dragging');
      clearSurface(n);
      if(!shell){
        n.scrollTop=0;
        if(g.originalMinHeight)g.main.style.minHeight=g.originalMinHeight;
        else g.main.style.removeProperty('min-height');
      }
    }
    document.documentElement.classList.remove('motion-paging','motion-settling');
    const nav=config.nav();
    nav?.style.removeProperty('--paging-duration');
    nav?.style.setProperty('--nav-i',typeof navIndex==='number'?navIndex:config.navIndex(g.tab));
    if(g.claimed)suppressClickUntil=performance.now()+350;
    if(!shell || typeof navIndex!=='number')scheduleWarm();
  }
  function selectPreview(g,dir) {
    cleanupPreview(g);g.dir=dir;
    const next=config.tabs[g.index+dir];
    if(!next || !g.fixed)return;
    const n=view(next);if(!n)return;
    // Transfer the already laid-out standby surface without hiding it between states.
    const record=warm.get(n);
    if(record)warm.delete(n);
    g.preview=n;g.previewInert=record?record.inert:n.inert;g.previewAria=record?record.aria:n.getAttribute('aria-hidden');
    n.inert=true;n.setAttribute('aria-hidden','true');
    const offset=shell?config.scroll(next)||0:setSurface(n,g,config.scroll(next)||0);
    n._motionTab?.cancel();
    n.classList.remove('tab-enter','tab-animate-in');
    n.classList.add('motion-preview');
    n.classList.remove('motion-standby','hidden');
    if(!shell || (!record && offset))n.scrollTop=offset;
  }
  function claim(g,e) {
    g.claimed=true;
    config.cancelPress?.();
    if(g.pointer && g.main?.setPointerCapture) {
      try{g.main.setPointerCapture(g.id);}catch(_){}
    }
    if(!enabled()||!g.main||!g.current)return;
    if(shell) {
      document.documentElement.classList.add('motion-paging');
      g.current.classList.remove('tab-enter','tab-animate-in');
      g.current._motionTab?.cancel();
      g.current.classList.add('motion-dragging');
      g.fixed=true;
      return;
    }
    if(!g.rect)return;
    // Keep the document's scroll height stable. Instead of translating the entire
    // long champion list, translate only its viewport-sized, clipped surface.
    document.documentElement.classList.add('motion-paging');
    g.originalMinHeight=g.main.style.minHeight;
    g.main.style.minHeight=g.mainHeight+'px';
    g.current.classList.remove('tab-enter','tab-animate-in');
    const scroll=setSurface(g.current,g,g.scrollY);
    // Match the bottom of a short or deeply scrolled page instead of stretching it.
    g.current.style.setProperty('--preview-bottom',Math.max(g.bottom,innerHeight-g.rect.bottom)+'px');
    g.current.classList.add('motion-dragging');
    if(scroll)g.current.scrollTop=scroll;
    g.fixed=true;
  }
  function sample(g,e,x,y,final=false) {
    const dx=x-g.x,dy=y-g.y,ax=Math.abs(dx),ay=Math.abs(dy);
    if(!g.claimed) {
      // Ignore micro-taps; don't reject an initially diagonal sample prematurely.
      if(ax<(shell?4:5) && ay<7)return false;
      if(ay>=11 && ay>ax*1.4){cancel();return false;}
      if(ax<(shell?4:5) || ax<ay*1.06) {
        if(final || ay>24)cancel();
        return false;
      }
      // TouchEvent fallback still needs a cancellable sample; Pointer Events rely
      // on the touch-action contract, and are not gated by TouchEvent.cancelable.
      if(!g.pointer&&!e.cancelable){cancel();return false;}
      if(e.cancelable)e.preventDefault();
      claim(g,e);
    }
    if(!g.pointer&&!e.cancelable&&!final){cancel();return false;}
    if(e.cancelable)e.preventDefault();
    const time=stamp(e),dt=time-g.lastT;
    if(dt>0 && (x!==g.lastX || !final)){
      g.velocity=(x-g.lastX)/Math.max(1,dt);
      g.lastT=time;g.lastX=x;
    }
    const dir=dx<0?1:-1;
    if(dir!==g.dir)selectPreview(g,dir);
    const bounded=Math.max(-g.w,Math.min(g.w,dx));
    g.dx=bounded;suppressClickUntil=performance.now()+350;
    if(g.fixed) {
      const distance=g.preview?bounded:bounded*.22;
      g.current.style.transform='translate3d('+distance+'px,0,0)';
      if(g.preview){
        g.preview.style.transform='translate3d('+(dir*g.w+bounded)+'px,0,0)';
        const a=config.navIndex(g.tab),b=config.navIndex(config.tabs[g.index+dir]);
        config.nav()?.style.setProperty('--nav-i',a+(b-a)*Math.min(1,ax/g.w));
      }else config.nav()?.style.setProperty('--nav-i',config.navIndex(g.tab));
    }
    return true;
  }
  function move(e) {
    const g=gesture;if(!g||settle)return;
    if(e.touches.length!==1||config.active()!==g.tab){cancel();return;}
    const t=Array.from(e.touches).find(t=>t.identifier===g.id);
    if(t)sample(g,e,t.clientX,t.clientY);else cancel();
  }
  function pointerMove(e) {
    const g=gesture;if(!g||settle||e.pointerId!==g.id)return;
    if(config.active()!==g.tab){cancel();return;}
    sample(g,e,e.clientX,e.clientY);
  }
  function pointerCancel(e) {
    if(gesture?.id===e.pointerId&&!settle)cancel();
  }
  function pointerUp(e) {
    const g=gesture;if(!g||settle||g.id!==e.pointerId)return;
    // Some Android releases arrive without a final move. Use the actual release coordinate.
    sample(g,e,e.clientX,e.clientY,true);
    if(gesture===g)finish(g,e);
  }
  function end(e) {
    const g=gesture;if(!g||settle)return;
    if(e.touches.length){cancel();return;}
    const t=Array.from(e.changedTouches||[]).find(t=>t.identifier===g.id);
    if(t)sample(g,e,t.clientX,t.clientY,true);
    if(gesture===g)finish(g,e);
  }
  function finish(g,e) {
    if(!g.claimed){cancel();return;}
    if(e.cancelable)e.preventDefault();
    const next=config.tabs[g.index+g.dir],dist=Math.abs(g.dx);
    const age=stamp(e)-g.lastT;
    const releaseVelocity=age<95?Math.max(0,(g.velocity||0)*Math.sign(g.dx)):0;
    const average=dist/Math.max(1,stamp(e)-g.t);
    // Short, intentional flicks and slow deliberate swipes both count.
    const commit=Boolean(next&&(dist>=Math.min(64,g.w*.18)||(dist>=22&&(releaseVelocity>.28||average>.35))));
    const navigate=()=>{
      if(gesture!==g)return;
      cancel(commit?config.navIndex(next):undefined);
      if(commit&&config.active()===g.tab){config.switch(next,true);config.haptic();}else scheduleWarm();
    };
    if(!g.fixed||!g.current.animate){navigate();return;}
    // Adaptive settle: a completed drag needs almost no extra travel. No fixed 260 ms wait.
    const remaining=commit?Math.max(0,g.w-dist):dist;
    const ms=shell
      ? (commit?Math.max(110,Math.min(190,Math.round(remaining/(1+releaseVelocity*.36)))):Math.max(120,Math.min(200,Math.round(dist*.8))))
      : (commit?Math.max(65,Math.min(145,Math.round(remaining*.34))):Math.max(80,Math.min(135,Math.round(dist*.55))));
    const nav=config.nav();
    nav?.style.setProperty('--paging-duration',ms+'ms');
    document.documentElement.classList.add('motion-settling');
    nav?.style.setProperty('--nav-i',config.navIndex(commit?next:g.tab));
    const options={duration:ms,easing:shell?'cubic-bezier(.22,.72,.22,1)':ease,fill:'forwards'};
    const animations=[g.current.animate([{transform:g.current.style.transform},{transform:'translate3d('+(commit?-g.dir*g.w:0)+'px,0,0)'}],options)];
    if(g.preview)animations.push(g.preview.animate([{transform:g.preview.style.transform},{transform:'translate3d('+(commit?0:g.dir*g.w)+'px,0,0)'}],options));
    // A WebView compositor can drop a completion callback during a renderer stall.
    // The bounded fallback prevents the recognizer from remaining stuck in settlement.
    settle={animations,finish:navigate,timer:typeof setTimeout==='function'?setTimeout(navigate,ms+45):0};
    Promise.all(animations.map(a=>a.finished)).then(navigate,()=>{});
  }
  function tabEnter(tab,previous,swiped) {
    if(gesture) cancel();
    clearWarm();scheduleWarm();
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
  return {init,tabEnter,paneMode:()=>shell,cancel,warmPages:scheduleWarm,clearWarm,guideOpen,guideClose,draftPicks,captureDraft,resultChange,haptic:()=>prefs.haptic,motionEnabled:enabled};
})();
