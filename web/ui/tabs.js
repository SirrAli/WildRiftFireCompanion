// =======================================================================
// 3. TAB SWITCHING
// =======================================================================
const TAB_IDS = ['guides', 'analyzer', 'tierlist', 'items', 'runes', 'stats', 'meta'];
const tabScroll = {};
const dirtyTabs = new Set();
const tabRenderers = {tierlist:()=>renderChampionTierListTab(),items:()=>renderItemsSection(),runes:()=>renderRuneTierListTab(),stats:()=>renderStatsTab(),meta:()=>renderMetaTab()};
function pagePane() {
  return typeof Motion!=='undefined' && Motion.paneMode() ? document.getElementById('view-'+state.activeTab) : null;
}
function pageScrollY() { return pagePane()?.scrollTop ?? window.scrollY; }
function pageScrollTo(...args) {
  const pane=pagePane();
  if(pane)pane.scrollTo(...args);else window.scrollTo(...args);
}
function pageMaxScroll() {
  const pane=pagePane();
  return Math.max(0,pane?pane.scrollHeight-pane.clientHeight:document.documentElement.scrollHeight-window.innerHeight);
}
// Data updates invalidate only data-dependent tabs. Render adjacent pages before a gesture.
function markTabsDirty(...ids) {
  for(const id of ids)dirtyTabs.add(id);
  for(const id of TAB_IDS.slice(Math.max(0,TAB_IDS.indexOf(state.activeTab)-1),TAB_IDS.indexOf(state.activeTab)+2))prepareTab(id);
}
function prepareTab(tab) {
  if(tab==='meta'){
    const count=document.getElementById('custom-loadouts-count');
    if(count)count.textContent=String(countAllCustomBuildSlots());
    const chk=document.getElementById('chk-wrf-autosync');
    if(chk)chk.checked=Boolean(state.autoSync);
  }
  if(dirtyTabs.has(tab)){
    tabRenderers[tab]?.();
    dirtyTabs.delete(tab);
  }
}

// Plays the one-shot entrance of a tab. Not called by live refreshes or typing.
function playTabEnter(tab) {
  const view = document.getElementById(`view-${tab}`);
  if (!view) return;
  clearTimeout(view._enterTimer);
  view.classList.remove('tab-enter');
  void view.offsetWidth;
  view.classList.add('tab-enter');
  view._enterTimer = setTimeout(() => view.classList.remove('tab-enter'), 1500);
}

function switchTab(tab, swiped = false) {
  if (!TAB_IDS.includes(tab)) return;
  if (typeof Motion !== 'undefined') { Motion.cancel(); Motion.clearWarm(); }
  const prevTab = state.activeTab;
  if (prevTab !== tab) tabScroll[prevTab] = pageScrollY();
  state.activeTab = tab;
  TAB_IDS.forEach(id => {
    const btn = document.getElementById(`tab-${id}`);
    const view = document.getElementById(`view-${id}`);
    const active = id === tab;
    if (view) {
      view.classList.toggle('hidden', !active);
      view.classList.remove('tab-animate-in');
    }
    if (btn) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    }
  });
  if (prevTab !== tab) {
    document.querySelector('.app-nav')?.style.setProperty('--nav-i', TAB_IDS.indexOf(tab));
    if (!swiped || !pagePane()) pageScrollTo(0, tabScroll[tab] || 0);
  }
  // The phone has real, already-rendered adjacent panes, not a replacement page.
  // No DOM rebuild, layout reset or list animation when a swipe lands.
  if (!pagePane() || !swiped) {tabRenderers[tab]?.();dirtyTabs.delete(tab);}
  else prepareTab(tab);
  if (!swiped && prevTab !== tab && !pagePane()) playTabEnter(tab);
  if (prevTab !== tab && (!swiped || !pagePane() || (tabScroll[tab] && pageScrollY()!==tabScroll[tab]))) pageScrollTo(0, tabScroll[tab] || 0);
  if (typeof Motion !== 'undefined') Motion.tabEnter(tab, prevTab, swiped);
  updateDraftQuickNavVisibility();
}
