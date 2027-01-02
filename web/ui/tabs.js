// =======================================================================
// 3. TAB SWITCHING
// =======================================================================
const TAB_IDS = ['guides', 'analyzer', 'tierlist', 'items', 'runes', 'stats', 'meta'];
const tabScroll = {};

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
  if (prevTab !== tab) tabScroll[prevTab] = window.scrollY;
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
    window.scrollTo(0, tabScroll[tab] || 0);
  }
  if (tab === 'tierlist') renderChampionTierListTab();
  else if (tab === 'items') renderItemsSection();
  else if (tab === 'runes') renderRuneTierListTab();
  else if (tab === 'stats') renderStatsTab();
  else if (tab === 'meta') renderMetaTab();
  if (!swiped && prevTab !== tab) playTabEnter(tab);
  if (prevTab !== tab) window.scrollTo(0, tabScroll[tab] || 0);
  if (typeof Motion !== 'undefined') Motion.tabEnter(tab, prevTab, swiped);
  updateDraftQuickNavVisibility();
}
