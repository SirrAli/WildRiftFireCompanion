// =======================================================================
// 4. TAB 1: ALL-LANE GUIDES GRID (144 CHAMPIONS)
// =======================================================================
function renderLaneFilters() {
  const filters = ['All', 'Favorites', ...ALL_ROLES];
  document.getElementById('lane-filters').innerHTML = filters.map(lane => {
    const isFav = lane === 'Favorites';
    const cnt = lane === 'All'
      ? DB.champions.length
      : (isFav
          ? DB.champions.filter(c => state.favorites.has(c.name)).length
          : DB.champions.filter(c => c.lanes.includes(lane)).length);
    const active = state.laneFilter === lane;
    const cls = active
      ? (isFav
          ? 'bg-gradient-to-r from-hexGold to-amber-400 text-obsidian shadow-goldGlow'
          : 'bg-hexCyan text-obsidian shadow-cyanGlow')
      : (isFav
          ? 'bg-obsidian border border-hexGold/50 text-hexGold hover:border-hexGold hover:bg-hexGold/10'
          : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold');
    const tip = `${lane} (${cnt})`;
    return `<button type="button" data-action="set-lane-filter" data-lane="${lane}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" class="inline-flex items-center justify-center w-[40px] h-[36px] rounded-xl transition shrink-0 ${cls}">${renderLaneIcon(lane, 'w-4 h-4')}</button>`;
  }).join('');
}

function renderChampionGrid() {
  const q = (document.getElementById('guide-search').value || '').toLowerCase().trim();
  const isAllOrFav = state.laneFilter === 'All' || state.laneFilter === 'Favorites';
  let list = DB.champions.filter(c => {
    const matchLane = state.laneFilter === 'All'
      || (state.laneFilter === 'Favorites' ? state.favorites.has(c.name) : c.lanes.includes(state.laneFilter));
    const matchVer = !state.verifiedOnly || c.build.verified;
    const matchQ = !q || c.name.toLowerCase().includes(q) || c.archetype.toLowerCase().includes(q) || c.lanes.some(l => l.toLowerCase().includes(q)) || c.build.sustain.toLowerCase().includes(q);
    return matchLane && matchVer && matchQ;
  });

  list = [...list].sort((a, b) => {
    // Always pin ★ Favorites to the very top of every lane/section!
    const fa = state.favorites.has(a.name) ? 0 : 1;
    const fb = state.favorites.has(b.name) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    if (state.sortMode === 'tier') {
      const ta = isAllOrFav ? a.tier : (a.tierByLane[state.laneFilter] || a.tier);
      const tb = isAllOrFav ? b.tier : (b.tierByLane[state.laneFilter] || b.tier);
      const diff = (TIER_ORDER[tb] || 0) - (TIER_ORDER[ta] || 0);
      if (diff !== 0) return diff;
      if (a.build.verified !== b.build.verified) return a.build.verified ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  document.getElementById('guide-count').textContent = list.length;
  document.getElementById('verified-count').textContent = list.filter(c => c.build.verified).length;

  const grid = document.getElementById('champion-grid');
  if (!list.length) {
    const emptyMsg = (state.laneFilter === 'Favorites' && !q && state.favorites.size === 0)
      ? 'No champions in ★ Favorites yet — tap ☆ on any champion card to add them to your Pool!'
      : 'No champions match your filter.';
    grid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 text-sm">${emptyMsg}</div>`;
    return;
  }

  grid.innerHTML = list.map(c => {
    const displayLane = isAllOrFav ? (c.lanes[0] || '') : state.laneFilter;
    const role = displayLane === c.lanes[0] ? 'primary' : displayLane;
    const loadout = getEffectiveBuild(c, role, displayLane);
    // Use the same neutral preview as the guide and Pin HUD for personalized cards.
    const personal = profileEligible(c, loadout, displayLane, state.adcPlaystyle)
      ? previewCounterBuild(c, 'base', role) : null;
    const b = personal ? { ...loadout, core: personal.items.map(x => x.item),
      bootT3: personal.bootT3, sustain: personal.sustainText } : loadout;
    const canPersonalize = displayLane === 'Dragon' && (Boolean(personal) ||
      (loadout.isCustom && profileEligible(c, getBaseBuild(c, role, displayLane), displayLane, {enabled:true})));
    const isCustomCard = Boolean(b && b.isCustom);
    const wrfUrl = `https://www.wildriftfire.com/guide/${c.slug}`;
    const displayTier = isAllOrFav ? c.tier : (c.tierByLane[state.laneFilter] || c.tier);
    const coreIcons = b.core.map((item, idx) => `
      <button type="button" data-action="inspect-item" data-item="${escapeHtml(item)}" class="w-10 h-10 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-hexGold/55 hover:border-hexCyan bg-obsidian shrink-0 shadow-sm transition" title="${idx + 1}. ${escapeHtml(getShopItemHint(item) || item)} (tap for stats)">
        ${renderItemImg(getShopItemName(item))}
      </button>
    `).join('');
    const bootIcon = `
      <button type="button" data-action="inspect-item" data-item="${escapeHtml(b.bootT3)}" class="w-10 h-10 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-hexCyan/75 hover:border-hexGold bg-obsidian shrink-0 shadow-sm transition" title="${escapeHtml(getShopItemHint(b.bootT3) || b.bootT3)}">
        ${renderItemImg(getShopItemName(b.bootT3))}
      </button>
    `;

    return `
      <div data-action="open-guide" data-champ="${escapeHtml(c.name)}" data-tier="${escapeHtml(displayTier)}" class="champ-card cursor-pointer group hex-card hover:border-hexCyan/65 rounded-2xl p-3.5 transition flex flex-col justify-between gap-2.5">
        <div class="card-art" aria-hidden="true">${renderChampImg(c)}</div>
        <div class="flex items-center gap-3">
          <div class="tier-ring w-14 h-14 rounded-xl overflow-hidden border-2 bg-obsidian shrink-0">
            ${renderChampImg(c)}
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <h3 class="text-base font-black text-champagne group-hover:text-hexCyan transition truncate flex items-center gap-1.5"><span>${escapeHtml(c.name)}</span></h3>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" data-action="toggle-favorite" data-champ="${escapeHtml(c.name)}" title="${state.favorites.has(c.name) ? 'Remove from ★ Favorites' : 'Add to ★ Favorites'}" class="w-6 h-6 rounded-lg flex items-center justify-center text-xs leading-none border transition ${state.favorites.has(c.name) ? 'bg-hexGold/20 border-hexGold/65 text-hexGold' : 'bg-obsidian/85 border-slate-700/75 text-slate-500 hover:text-hexGold hover:border-hexGold'}">${state.favorites.has(c.name) ? '★' : '☆'}</button>
                <span class="tier-chip">${escapeHtml(displayTier)}</span>
              </div>
            </div>
            <div class="flex items-center gap-1 mt-1 flex-wrap">
              ${c.lanes.map(ln => renderLanePill(ln, { compact: true, active: state.laneFilter === ln })).join('')}
            </div>
          </div>
        </div>

        ${isCustomCard || personal ? `
        <div class="flex items-center justify-between gap-2 pl-2.5 pr-1 py-1 rounded-lg bg-hexCyan/10 border border-hexCyan/50">
          <span class="text-[11px] font-bold text-hexCyan truncate">${personal ? '⚡ Personalized · ' + escapeHtml(personal.playstyle.family) : '★ Your saved build: ' + escapeHtml(b.activeSlotLabel)}</span>
          <button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(displayLane)}" data-mode="base" data-guide-base="${canPersonalize}" title="Show the synced build${canPersonalize ? ' and turn off Personalized for Dragon ADCs' : ''}. Saved slots are kept." class="min-h-[36px] px-3 rounded-lg bg-hexGold text-obsidian text-[11px] font-black whitespace-nowrap shrink-0">Show Base ${escapeHtml(DB.patch)}</button>
        </div>` : ''}
        <div class="px-2 py-1 rounded-lg bg-obsidian/70 border border-slate-700/70 text-[10px] font-semibold text-emerald-300 flex items-center gap-1.5 min-w-0" title="${escapeHtml(b.runes.keystone)} • ${escapeHtml(b.sustain)}">
          <span class="w-4 h-4 rounded-full overflow-hidden border border-hexGold/70 bg-obsidian shrink-0 inline-block">${renderRuneImg(b.runes.keystone)}</span>
          <span class="truncate"><span class="text-hexCyan font-bold">${escapeHtml(b.runes.keystone)}</span> • ${escapeHtml(b.sustain)}</span>
        </div>

        <div class="flex items-center justify-between gap-1.5 pt-2.5 pb-0.5 border-t border-slate-800/90">
          ${coreIcons}
          ${bootIcon}
        </div>

        <div class="flex items-center justify-between gap-1.5 pt-0.5">
          <button type="button" data-action="pin-card-hud" data-champ="${escapeHtml(c.name)}" class="px-2.5 py-1.5 rounded-lg bg-hexCyan/15 border border-hexCyan/45 hover:bg-hexCyan hover:text-obsidian text-[10px] font-extrabold text-hexCyan transition whitespace-nowrap">
            📌 Pin HUD
          </button>
          <button type="button" data-action="open-wrf" data-url="${wrfUrl}" data-label="${escapeHtml(c.name)}" class="px-2.5 py-1.5 rounded-lg bg-obsidian/90 border border-hexGold/45 hover:border-hexCyan text-[10px] font-bold text-hexGold hover:text-hexCyan transition whitespace-nowrap">
            WildRiftFire ↗
          </button>
        </div>
      </div>
    `;
  }).join('');
}
