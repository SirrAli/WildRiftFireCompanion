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
    return `<button type="button" data-action="set-lane-filter" data-lane="${lane}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" class="guide-lane-button ${cls}" aria-pressed="${active}">${renderLaneIcon(lane, 'w-4 h-4')}<span>${escapeHtml(lane === 'Favorites' ? 'Pool' : lane)}</span></button>`;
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
    const result = previewCounterBuild(c, 'base', role);
    const personal = result.playstyle;
    const b = {...result.activeBuildObj, core:result.items.map(x => x.item),
      bootT3:result.bootT3, sustain:result.sustainText, runes:{keystone:result.keystone}};
    const canPersonalize = canPersonalizeLane(c, displayLane);
    const mode = b.loadoutMode;
    const isCustomCard = Boolean(b && b.isCustom);
    const wrfUrl = `https://www.wildriftfire.com/guide/${c.slug}`;
    const displayTier = isAllOrFav ? c.tier : (c.tierByLane[state.laneFilter] || c.tier);
    const rank = resolveChampRankStats(c, displayLane, '1');
    const hasRank = rank?.win != null && !rank.isFallbackTier && !rank.isFallbackLane && Number.isFinite(Number(rank.win));
    const winText = hasRank ? Number(rank.win).toFixed(1)+'%' : '—';
    const coreIcons = b.core.map((item, idx) => `
      <button type="button" data-action="inspect-item" data-item="${escapeHtml(item)}" class="showcase-item border-hexGold/55" title="${idx + 1}. ${escapeHtml(getShopItemHint(item) || item)} (tap for stats)">
        ${renderItemImg(getShopItemName(item))}
      </button>
    `).join('');
    const bootIcon = `
      <button type="button" data-action="inspect-item" data-item="${escapeHtml(b.bootT3)}" class="showcase-item border-hexCyan/75" title="${escapeHtml(getShopItemHint(b.bootT3) || b.bootT3)}">
        ${renderItemImg(getShopItemName(b.bootT3))}
      </button>
    `;

    return `
      <div data-action="open-guide" data-champ="${escapeHtml(c.name)}" data-loadout="${escapeHtml(mode)}" data-tier="${escapeHtml(displayTier)}" class="champ-card cursor-pointer group hex-card hover:border-hexCyan/65 rounded-2xl p-3.5 transition flex flex-col justify-between gap-2.5">
        <div class="card-art" aria-hidden="true">${renderChampImg(c)}</div>
        <div class="showcase-head">
          <div class="tier-ring showcase-portrait">${renderChampImg(c)}</div>
          <div class="showcase-identity">
            <div class="showcase-meta"><span class="tier-chip">${escapeHtml(displayTier)} Tier</span>${c.build.verified ? '<span class="showcase-verified">✓ Verified</span>' : ''}</div>
            <h3>${escapeHtml(c.name)}</h3>
            <div class="showcase-lanes">${c.lanes.map(ln => renderLanePill(ln,{compact:true,active:state.laneFilter===ln})).join('')}</div>
          </div>
          <div class="showcase-status">
            <button type="button" data-action="toggle-favorite" data-champ="${escapeHtml(c.name)}" aria-pressed="${state.favorites.has(c.name)}" aria-label="${state.favorites.has(c.name) ? 'Remove from Favorites' : 'Add to Favorites'}" class="showcase-favorite ${state.favorites.has(c.name) ? 'is-saved' : ''}">${state.favorites.has(c.name) ? '★' : '☆'}</button>
            <strong class="${hasRank && Number(rank.win)>=51?'text-sustainGreen':hasRank&&Number(rank.win)<49?'text-rose-300':'text-champagne'}">${winText}</strong>
            <span title="Diamond+ • ${escapeHtml(displayLane)}">Win · Dia+</span><span>${escapeHtml(displayLane)}</span>
          </div>
        </div>

        ${isCustomCard || personal || mode === 'onhit' ? `
        <div class="flex items-center justify-between gap-2 pl-2.5 pr-1 py-1 rounded-lg bg-hexCyan/10 border border-hexCyan/50">
          <span class="text-[11px] font-bold text-hexCyan truncate">${mode === 'onhit' ? '⚔ On-Hit · 4 fixed + 1 flex' : personal ? '⚡ Personalized · ' + escapeHtml(personal.family) : '★ Your saved build: ' + escapeHtml(b.activeSlotLabel)}</span>
          <button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(displayLane)}" data-mode="base" data-guide-base="${canPersonalize}" title="Show the synced build${canPersonalize ? ' for this champion and lane' : ''}. Saved slots are kept." class="min-h-[36px] px-3 rounded-lg bg-hexGold text-obsidian text-[11px] font-black whitespace-nowrap shrink-0">Show Base ${escapeHtml(DB.patch)}</button>
        </div>` : `<span class="showcase-build-label">Base build <span>${escapeHtml(DB.patch)}</span></span>`}
        <div class="showcase-rune" title="${escapeHtml(b.runes.keystone)} • ${escapeHtml(b.sustain)}">
          <span class="w-4 h-4 rounded-full overflow-hidden border border-hexGold/70 bg-obsidian shrink-0 inline-block">${renderRuneImg(b.runes.keystone)}</span>
          <span class="truncate"><span class="text-hexCyan font-bold">${escapeHtml(b.runes.keystone)}</span> • ${escapeHtml(b.sustain)}</span>
        </div>

        <div class="showcase-item-tray">
          ${coreIcons}
          ${bootIcon}
        </div>

        <div class="showcase-actions">
          <button type="button" data-action="open-guide" data-champ="${escapeHtml(c.name)}" data-loadout="${escapeHtml(mode)}" class="showcase-guide">Open guide <span aria-hidden="true">→</span></button>
          <button type="button" data-action="pin-card-hud" data-champ="${escapeHtml(c.name)}" class="showcase-hud">📌 HUD</button>
          <button type="button" data-action="open-wrf" data-url="${wrfUrl}" data-label="${escapeHtml(c.name)}" aria-label="Open WildRiftFire guide for ${escapeHtml(c.name)}" title="WildRiftFire" class="showcase-source">WRF ↗</button>
        </div>
      </div>
    `;
  }).join('');
}
