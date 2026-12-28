// =======================================================================
// 8. TAB 3: COMPLETE ITEMS ENCYCLOPEDIA (128 ITEMS)
// =======================================================================
// =======================================================================
// 8A. TAB 3: WILD RIFT CHAMPION TIER LIST (S+ / S / A / B / C)
// =======================================================================
function renderChampionTierListTab() {
  const filtersEl = document.getElementById('tierlist-role-filters');
  const boardEl = document.getElementById('tierlist-board');
  const patchEl = document.getElementById('tierlist-patch-tag');
  if (!DB || !filtersEl || !boardEl) return;
  if (patchEl) patchEl.textContent = `Patch ${DB.patch || '7.3h'}`;

  const roles = ['All', ...ALL_ROLES];
  filtersEl.innerHTML = roles.map(r => {
    const active = state.tierListRole === r;
    const cls = active
      ? 'bg-hexCyan text-obsidian shadow-cyanGlow'
      : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold';
    return `<button type="button" data-action="set-tierlist-role" data-role="${r}" title="${r}" aria-label="${r}" class="inline-flex items-center justify-center w-[40px] h-[36px] rounded-xl transition shrink-0 ${cls}">${renderLaneIcon(r, 'w-4 h-4')}</button>`;
  }).join('');

  const q = (document.getElementById('tierlist-search')?.value || '').trim().toLowerCase();
  const tierOrder = ['S+', 'S', 'A', 'B', 'C'];
  const infoMap = DB.champTierInfo || {};

  boardEl.innerHTML = tierOrder.map(tKey => {
    const list = DB.champions.filter(c => {
      if (q && !c.name.toLowerCase().includes(q)) return false;
      if (state.tierListRole === 'All') return c.tier === tKey;
      if (!(c.lanes || []).includes(state.tierListRole)) return false;
      const lt = (c.tierByLane && c.tierByLane[state.tierListRole]) || c.tier;
      return lt === tKey;
    }).sort((a, b) => a.name.localeCompare(b.name));

    if (!list.length) return '';
    return `
      <div data-tier="${tKey}" class="tier-block hex-card rounded-2xl overflow-hidden">
        <div class="tier-head">
          <span class="tier-letter">${tKey}</span>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-black text-champagne">${tKey} Tier <span class="text-slate-400 font-bold">(${list.length})</span></div>
            ${infoMap[tKey] ? `<div class="text-[11px] text-slate-400 leading-snug line-clamp-2">${escapeHtml(infoMap[tKey])}</div>` : ''}
          </div>
        </div>
        <div class="tier-cells p-3 grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
          ${list.map(c => {
            const ks = c.build?.runes?.keystone || '';
            return `<button type="button" data-action="open-guide" data-champ="${escapeHtml(c.name)}" class="p-1.5 rounded-xl bg-obsidian/85 border border-slate-800 hover:border-hexGold flex flex-col items-center gap-1 transition relative">
              <div class="tier-ring relative w-14 h-14 rounded-full overflow-hidden border-2 bg-cardLight">
                ${renderChampImg(c)}
              </div>
              ${ks ? `<span class="absolute top-1 left-1 w-5 h-5 rounded-full overflow-hidden border border-hexGold bg-obsidian shadow">${renderRuneImg(ks)}</span>` : ''}
              <span class="text-[10px] font-extrabold text-champagne truncate w-full text-center">${escapeHtml(c.name)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>
    `;
  }).join('') || `<div class="hex-card rounded-2xl p-8 text-center text-sm text-slate-400">No champions match your filter.</div>`;
}

// =======================================================================
// 8B. TAB 4: WILD RIFT ITEM TIER LIST & ENCYCLOPEDIA (128 ITEMS)
// =======================================================================
const WRF_ITEM_TIER_CATS = ['All', 'Fighter', 'Assassin', 'Marksman', 'Magic', 'Defense', 'Support', 'Boots'];

function renderItemCatFilters() {
  const isTierMode = state.itemsViewMode === 'tier';
  const cats = isTierMode ? WRF_ITEM_TIER_CATS : ITEM_CATEGORIES;
  const activeCat = isTierMode ? state.itemWrfCat : state.itemCatFilter;
  document.getElementById('item-cat-filters').innerHTML = cats.map(cat => {
    const cnt = isTierMode
      ? (cat === 'All'
          ? DB.items.filter(i => i.tier).length
          : DB.items.filter(i => i.tier && (i.wrfCats || []).includes(cat)).length)
      : (cat === 'All'
          ? DB.items.length
          : (cat === 'Active' ? DB.items.filter(i => i.active).length : DB.items.filter(i => i.category === cat).length));
    const active = activeCat === cat;
    return `<button type="button" data-action="set-item-cat" data-cat="${cat}" class="px-3 py-1.5 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
      active ? 'bg-hexCyan text-obsidian shadow-cyanGlow' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold'
    }">${cat} <span class="opacity-75">(${cnt})</span></button>`;
  }).join('');
}

function renderItemsSection() {
  const isTier = state.itemsViewMode === 'tier';
  const btnTier = document.getElementById('btn-items-mode-tier');
  const btnGrid = document.getElementById('btn-items-mode-grid');
  if (btnTier) btnTier.className = isTier ? 'px-3 py-1.5 rounded-xl border text-xs font-black bg-hexCyan/20 border-hexCyan text-hexCyan transition' : 'px-3 py-1.5 rounded-xl border text-xs font-extrabold bg-obsidian border-slate-700 text-slate-300 hover:border-hexGold transition';
  if (btnGrid) btnGrid.className = !isTier ? 'px-3 py-1.5 rounded-xl border text-xs font-black bg-hexCyan/20 border-hexCyan text-hexCyan transition' : 'px-3 py-1.5 rounded-xl border text-xs font-extrabold bg-obsidian border-slate-700 text-slate-300 hover:border-hexGold transition';
  document.getElementById('items-tier-board')?.classList.toggle('hidden', !isTier);
  document.getElementById('items-grid')?.classList.toggle('hidden', isTier);
  renderItemCatFilters();
  renderItemsGrid();
}

function renderItemsGrid() {
  const q = (document.getElementById('item-search')?.value || '').toLowerCase().trim();
  const isTier = state.itemsViewMode === 'tier';

  if (isTier) {
    const cat = state.itemWrfCat;
    const filtered = DB.items.filter(it => {
      if (!it.tier) return false;
      const matchCat = cat === 'All' || (it.wrfCats || []).includes(cat);
      const matchQ = !q || it.name.toLowerCase().includes(q) || (it.stats || '').toLowerCase().includes(q) || (it.passive || '').toLowerCase().includes(q);
      return matchCat && matchQ;
    });
    document.getElementById('item-count').textContent = filtered.length;
    const board = document.getElementById('items-tier-board');
    const infoMap = DB.itemTierInfo || {};
    board.innerHTML = ['S', 'A', 'B', 'C', 'D'].map(tKey => {
      const list = filtered.filter(it => it.tier === tKey).sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) return '';
      return `
        <div data-tier="${tKey}" class="tier-block hex-card rounded-2xl overflow-hidden">
          <div class="tier-head">
            <span class="tier-letter">${tKey}</span>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-black text-champagne">${tKey} Tier Items <span class="text-slate-400 font-bold">(${list.length})</span></div>
              ${infoMap[tKey] ? `<div class="text-[11px] text-slate-400 leading-snug line-clamp-2">${escapeHtml(infoMap[tKey])}</div>` : ''}
            </div>
          </div>
          <div class="tier-cells p-3 grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 gap-2">
            ${list.map(it => `
              <button type="button" data-action="inspect-item" data-item="${escapeHtml(it.name)}" class="p-2 rounded-xl bg-obsidian/85 border border-slate-800 hover:border-hexCyan flex flex-col items-center gap-1.5 transition">
                <div class="w-11 h-11 rounded-full overflow-hidden border-2 ${it.active ? 'border-threatRed/70' : 'border-hexGold/60'} bg-cardLight shrink-0">
                  ${renderItemImg(it.name)}
                </div>
                <span class="text-[10px] font-extrabold text-champagne text-center leading-tight line-clamp-2">${escapeHtml(it.name)}</span>
                <span class="text-[9px] font-bold text-hexGold">${getShopUpgradeLabel(it.name) || `${it.cost}g`}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }).join('') || `<div class="hex-card rounded-2xl p-8 text-center text-sm text-slate-400">No items match "${escapeHtml(q)}".</div>`;
    return;
  }

  const cat = state.itemCatFilter;
  const list = DB.items.filter(it => {
    const matchCat = cat === 'All' || (cat === 'Active' ? it.active : it.category === cat);
    const matchQ = !q || it.name.toLowerCase().includes(q) || it.stats.toLowerCase().includes(q) || it.passive.toLowerCase().includes(q) || (it.tags || []).some(t => t.toLowerCase().includes(q));
    return matchCat && matchQ;
  });
  document.getElementById('item-count').textContent = list.length;
  const grid = document.getElementById('items-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 text-sm">No items match "${escapeHtml(q)}".</div>`;
    return;
  }
  grid.innerHTML = list.map(it => `
    <button type="button" data-action="inspect-item" data-item="${escapeHtml(it.name)}" class="text-left hex-card hover:border-hexCyan/65 rounded-2xl p-3.5 transition flex items-start gap-3 shadow-md">
      <div class="w-12 h-12 rounded-xl overflow-hidden border-2 ${it.active ? 'border-threatRed/70' : 'border-hexGold/60'} bg-obsidian shrink-0">
        ${renderItemImg(it.name)}
      </div>
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <div class="text-xs sm:text-sm font-black text-champagne truncate">${escapeHtml(it.name)}</div>
          <div class="flex items-center gap-1 shrink-0">
            ${it.tier ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-black ${tierBadgeClass(it.tier)}">${escapeHtml(it.tier)}</span>` : ''}
            <span class="px-1.5 py-0.5 rounded bg-hexGold/20 text-hexGold text-[10px] font-black">${getShopUpgradeLabel(it.name) || `${it.cost}g`}</span>
          </div>
        </div>
        <div class="text-[11px] font-bold text-hexCyan truncate">${escapeHtml(it.stats)}</div>
        <p class="text-[11px] text-slate-400 line-clamp-2 leading-snug">${escapeHtml(it.passive)}</p>
      </div>
    </button>
  `).join('');
}
