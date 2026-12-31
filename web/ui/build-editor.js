// =======================================================================
// 5B. CUSTOM BUILD, RUNES, SPELLS & SKILL ORDER EDITOR (v3.6.38)
// =======================================================================
function getTreeNameList() {
  return Object.keys(DB?.runes?.trees || {});
}

function getTreeRowsShort(treeName) {
  const rows = DB?.runes?.trees?.[treeName] || [];
  return rows.map(row => row.map(r => String(r).split(' (')[0].trim()));
}

function detectRunePrimaryTree(primaryArr) {
  const counts = {};
  (primaryArr || []).forEach(rn => {
    const tr = RUNE_ICON_MAP[rn]?.tree;
    if (tr) counts[tr] = (counts[tr] || 0) + 1;
  });
  const best = Object.entries(counts).sort((a, z) => z[1] - a[1])[0]?.[0];
  return best || 'Precision';
}

function openBuildEditor(champName, lane, requestedSlot = null) {
  const c = CHAMPS_BY_NAME[champName];
  if (!c) return;
  const resolvedLane = lane || (c.lanes && c.lanes[0]) || 'Dragon';
  const roleKey = (c.altBuilds && c.altBuilds[resolvedLane]) ? resolvedLane : (resolvedLane === c.lanes?.[0] ? 'primary' : resolvedLane);
  const activeMode = getActiveLoadoutMode(c.name, resolvedLane);
  const slotId = CUSTOM_SLOT_IDS.includes(String(requestedSlot))
    ? String(requestedSlot)
    : (CUSTOM_SLOT_IDS.includes(activeMode) ? activeMode : '1');
  const baseForEdit = getBaseBuild(c, roleKey, resolvedLane);
  const savedCustom = getCustomBuildSlot(c, resolvedLane, slotId);
  const eff = savedCustom ? {
    ...baseForEdit,
    core: savedCustom.core.slice(0, 5),
    bootT2: savedCustom.bootT2 || baseForEdit.bootT2,
    bootT3: savedCustom.bootT3 || baseForEdit.bootT3,
    runes: {
      keystone: savedCustom.runes?.keystone || baseForEdit.runes.keystone,
      primary: Array.isArray(savedCustom.runes?.primary) && savedCustom.runes.primary.length === 3 ? savedCustom.runes.primary.slice(0, 3) : baseForEdit.runes.primary.slice(0, 3),
      secondary: savedCustom.runes?.secondary || baseForEdit.runes.secondary
    },
    spells: Array.isArray(savedCustom.spells) && savedCustom.spells.length === 2 ? savedCustom.spells.slice(0, 2) : baseForEdit.spells.slice(0, 2),
    skillOrder: savedCustom.skillOrder || baseForEdit.skillOrder
  } : baseForEdit;
  const pTree = detectRunePrimaryTree(eff.runes.primary);
  const secTree = RUNE_ICON_MAP[eff.runes.secondary]?.tree || (pTree === 'Resolve' ? 'Precision' : 'Resolve');

  state.editor = {
    champName: c.name,
    lane: resolvedLane,
    roleKey,
    slotId,
    slotName: String(savedCustom?.name || `Custom ${slotId}`),
    core: eff.core.slice(0, 5),
    bootT2: eff.bootT2,
    bootT3: eff.bootT3,
    keystone: eff.runes.keystone,
    primaryTree: pTree,
    primary: eff.runes.primary.slice(0, 3),
    secondaryTree: secTree === pTree ? (getTreeNameList().find(t => t !== pTree) || 'Resolve') : secTree,
    secondary: eff.runes.secondary,
    spells: eff.spells.slice(0, 2),
    skillOrder: eff.skillOrder || 'Q > W > E',
    pickingItemSlot: null,
    itemCat: 'All',
    itemSearch: '',
    pickingSpellSlot: null
  };
  renderBuildEditor();
  animateModalOpen(document.getElementById('build-editor-modal'));
  document.body.style.overflow = 'hidden';
}

function closeBuildEditor() {
  const modal = document.getElementById('build-editor-modal');
  dismissKeyboard();
  animateModalClose(modal, () => {
    state.editor = null;
    const gm = document.getElementById('guide-modal');
    if (!gm || gm.classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
  });
}

function renderEditorItemPickerBody() {
  const ed = state.editor;
  const wrap = document.getElementById('editor-item-picker-grid');
  if (!ed || !wrap) return;
  const q = (ed.itemSearch || '').toLowerCase().trim();
  const cat = ed.itemCat || 'All';
  const equipped = new Set(ed.core);
  const curSlotItem = ed.pickingItemSlot !== null ? ed.core[ed.pickingItemSlot] : '';
  const list = DB.items.filter(it => {
    if (it.category === 'Boots') return false;
    const matchCat = q ? true : (cat === 'All' || it.category === cat);
    const matchQ = !q || it.name.toLowerCase().includes(q) || (it.stats || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  if (!list.length) {
    wrap.innerHTML = `<div class="col-span-full text-center py-6 text-xs text-slate-400">No items match "${escapeHtml(ed.itemSearch)}".</div>`;
    return;
  }
  wrap.innerHTML = list.map(it => {
    const isCurrent = it.name === curSlotItem;
    const isInOtherSlot = !isCurrent && equipped.has(it.name);
    const cls = isCurrent
      ? 'border-hexCyan bg-hexCyan/15'
      : (isInOtherSlot ? 'border-hexGold/45 bg-hexGold/5 opacity-70' : 'border-slate-700/80 bg-obsidian hover:border-hexGold');
    return `
      <button type="button" data-action="editor-pick-item" data-item="${escapeHtml(it.name)}" class="p-1.5 rounded-xl border ${cls} flex flex-col items-center text-center gap-1 transition min-w-0 relative">
        ${isCurrent ? '<span class="absolute top-0.5 right-0.5 px-1 rounded bg-hexCyan text-obsidian text-[7px] font-black">CUR</span>' : (isInOtherSlot ? '<span class="absolute top-0.5 right-0.5 px-1 rounded bg-hexGold/80 text-obsidian text-[7px] font-black">IN</span>' : '')}
        <div class="w-9 h-9 rounded-lg overflow-hidden border border-hexGold/45 bg-cardLight shrink-0">${renderItemImg(it.name)}</div>
        <span class="text-[9px] font-bold text-champagne leading-tight line-clamp-2 w-full">${escapeHtml(it.name)}</span>
        ${getShopItemName(it.name) !== it.name ? `<span class="text-[9px] text-hexCyan leading-tight">From ${escapeHtml(getShopItemName(it.name))}</span>` : ''}
      </button>`;
  }).join('');
}

function renderBuildEditor() {
  const ed = state.editor;
  if (!ed) return;
  const c = CHAMPS_BY_NAME[ed.champName];
  if (!c) return;
  const isAlreadyCustom = Boolean(normalizeCustomEntry(state.customBuilds[getCustomBuildKey(c.name,ed.lane)]).slots[ed.slotId]);
  const trees = getTreeNameList();
  const primaryRows = getTreeRowsShort(ed.primaryTree);
  const secondaryTrees = trees.filter(t => t !== ed.primaryTree);
  const itemCats = ['All', 'Marksman', 'Physical', 'Magic', 'Defense', 'Support'];
  const panel = document.getElementById('build-editor-panel');
  const prevScroll = document.getElementById('build-editor-scroll')?.scrollTop || 0;

  panel.innerHTML = `
    <div class="shrink-0 bg-card px-4 py-3 border-b border-hexGold/35 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-9 h-9 rounded-xl overflow-hidden border border-hexGold bg-obsidian shrink-0">${renderChampImg(c)}</div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-black text-champagne truncate">✎ Edit ${escapeHtml(c.name)} <span class="text-hexCyan">• ${escapeHtml(ed.lane)}</span></div>
          <div class="text-[10px] text-slate-400 truncate">Saved locally &amp; synced to Draft Coach + Overlay HUD</div>
        </div>
      </div>
      <button type="button" data-action="close-editor" style="width: 40px; height: 40px;" class="rounded-xl bg-obsidian border border-slate-700 hover:border-threatRed text-champagne font-black text-sm flex items-center justify-center shrink-0">✕</button>
    </div>

    <div id="build-editor-scroll" class="flex-1 overflow-y-auto overscroll-contain p-4 space-y-5">
      <!-- 0. CUSTOM BUILD SLOT (1 / 2 / 3) & LABEL -->
      <div class="rounded-xl p-3 bg-obsidian/90 border border-hexCyan/40 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexCyan">My Custom Build Slot (Base ${escapeHtml(DB.patch)} stays untouched)</span>
          <button type="button" data-action="editor-copy-base" class="px-2 py-1 rounded-lg bg-card border border-slate-700 hover:border-hexGold text-[10px] font-extrabold text-slate-300 hover:text-hexGold transition">↺ Load WRF Base</button>
        </div>
        <div class="grid grid-cols-3 gap-1.5">
          ${CUSTOM_SLOT_IDS.map(sid => {
            const sel = ed.slotId === sid;
            const saved = Boolean(slotsMap[sid]);
            const lbl = slotsMap[sid]?.name || `Custom ${sid}`;
            return `<button type="button" data-action="editor-switch-slot" data-slot="${sid}" class="py-2 px-2 rounded-xl border text-xs font-black transition truncate ${sel ? 'bg-hexCyan text-obsidian border-hexCyan shadow-cyanGlow' : (saved ? 'bg-card border-hexGold/45 text-champagne hover:border-hexCyan' : 'bg-card/50 border-dashed border-slate-700 text-slate-400 hover:border-hexCyan')}">${saved ? '★ ' : '+ '}${escapeHtml(lbl)}</button>`;
          }).join('')}
        </div>
        <div class="flex items-center gap-2">
          <label for="editor-slot-name" class="text-[10px] font-extrabold text-slate-400 uppercase shrink-0">Slot Name:</label>
          <input id="editor-slot-name" type="text" maxlength="22" value="${escapeHtml(ed.slotName || `Custom ${ed.slotId}`)}" placeholder="e.g. On-Hit, Crit Burst, Anti-Tank..." class="flex-1 px-2.5 py-1.5 rounded-lg bg-card border border-slate-700 text-xs text-champagne focus:outline-none focus:border-hexCyan" />
        </div>
      </div>

      <!-- 1. CORE 5 ITEMS -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">1. Core 5 Items (Tap slot to change • ‹ › reorder)</span>
          ${ed.pickingItemSlot !== null ? `<button type="button" data-action="editor-close-item-picker" class="text-[10px] font-extrabold text-rose-300 hover:text-white">Close Picker ✕</button>` : ''}
        </div>
        <div class="grid grid-cols-5 gap-1.5 sm:gap-2.5">
          ${ed.core.map((itName, idx) => {
            const active = ed.pickingItemSlot === idx;
            return `
              <div class="flex flex-col gap-1 min-w-0">
                <button type="button" data-action="editor-open-item-slot" data-slot="${idx}" class="relative p-2 rounded-xl border ${active ? 'border-hexCyan bg-hexCyan/15 ring-2 ring-hexCyan/60' : 'border-slate-700/80 bg-obsidian hover:border-hexGold'} flex flex-col items-center text-center gap-1 transition">
                  <span class="absolute top-1 left-1 text-[8px] font-black ${active ? 'text-hexCyan' : 'text-slate-500'}">#${idx + 1}</span>
                  <div class="w-10 h-10 mt-2 rounded-lg overflow-hidden border border-hexGold/55 bg-cardLight shrink-0">${renderItemImg(getShopItemName(itName))}</div>
                  <span class="text-[9px] font-bold text-champagne leading-tight line-clamp-2 w-full">${escapeHtml(getShopItemName(itName))}</span>
                  ${getWrfItemPurchasePath(itName) ? `<span class="text-[9px] text-hexCyan leading-tight">→ ${escapeHtml(getWrfItemPurchasePath(itName).upgraded)}</span>` : ''}
                </button>
                <div class="grid grid-cols-2 gap-1">
                  <button type="button" data-action="editor-move-item" data-slot="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} class="py-1 rounded-lg bg-obsidian border border-slate-800 text-[10px] font-black ${idx === 0 ? 'text-slate-700 opacity-40' : 'text-slate-300 hover:border-hexCyan hover:text-hexCyan'}">‹</button>
                  <button type="button" data-action="editor-move-item" data-slot="${idx}" data-dir="1" ${idx === 4 ? 'disabled' : ''} class="py-1 rounded-lg bg-obsidian border border-slate-800 text-[10px] font-black ${idx === 4 ? 'text-slate-700 opacity-40' : 'text-slate-300 hover:border-hexCyan hover:text-hexCyan'}">›</button>
                </div>
              </div>`;
          }).join('')}
        </div>

        ${ed.pickingItemSlot !== null ? `
          <div class="rounded-xl p-3 bg-obsidian/95 border border-hexCyan/55 space-y-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[10px] font-black text-hexCyan uppercase shrink-0">Pick Slot #${ed.pickingItemSlot + 1}:</span>
              <input id="editor-item-search" type="search" value="${escapeHtml(ed.itemSearch)}" placeholder="Search item..." class="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg bg-card border border-slate-700 text-xs text-champagne focus:outline-none focus:border-hexCyan" />
            </div>
            <div class="flex flex-wrap gap-1">
              ${itemCats.map(cat => `
                <button type="button" data-action="editor-item-cat" data-cat="${cat}" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition ${ed.itemCat === cat ? 'bg-hexCyan text-obsidian border-hexCyan' : 'bg-card border-slate-700 text-slate-300 hover:border-hexGold'}">${cat}</button>
              `).join('')}
            </div>
            <div id="editor-item-picker-grid" class="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-52 overflow-y-auto pr-0.5"></div>
          </div>
        ` : ''}
      </div>

      <!-- 2. BOOTS PAIR (T2 -> T3) -->
      <div class="space-y-2">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold block">2. Boots (T2 → T3 Upgrade)</span>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          ${BOOT_UPGRADE_PAIRS.map(bp => {
            const sel = ed.bootT3 === bp.t3 || ed.bootT2 === bp.t2;
            return `
              <button type="button" data-action="editor-pick-boot" data-t2="${escapeHtml(bp.t2)}" data-t3="${escapeHtml(bp.t3)}" class="p-2 rounded-xl border ${sel ? 'border-hexCyan bg-hexCyan/15 shadow-cyanGlow' : 'border-slate-700/80 bg-obsidian hover:border-hexGold'} flex items-center gap-2 text-left transition min-w-0">
                <div class="w-8 h-8 rounded-lg overflow-hidden border border-hexGold/55 bg-cardLight shrink-0">${renderItemImg(bp.t2)}</div>
                <div class="min-w-0">
                  <div class="text-[10px] font-black ${sel ? 'text-hexCyan' : 'text-champagne'} truncate">${escapeHtml(bp.t2)}</div>
                  <div class="text-[8px] font-semibold text-slate-400 truncate">10:00+ → ${escapeHtml(bp.t3)}</div>
                </div>
              </button>`;
          }).join('')}
        </div>
      </div>

      <!-- 3. RUNES (WILD RIFT 7.3h VALIDATED) -->
      <div class="space-y-3 rounded-xl p-3.5 bg-obsidian/85 border border-hexGold/35">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">3. Runes (Keystone + 3 Primary + 1 Secondary)</div>

        <!-- Keystone -->
        <div class="space-y-1.5">
          <div class="text-[10px] font-bold text-slate-400 uppercase">Keystone</div>
          <div class="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
            ${(DB.runes.keystones || []).map(k => {
              const sel = ed.keystone === k.name;
              return `
                <button type="button" data-action="editor-pick-keystone" data-rune="${escapeHtml(k.name)}" class="p-1.5 rounded-xl border ${sel ? 'border-hexGold bg-hexGold/20 shadow-goldGlow' : 'border-slate-800 bg-card/60 hover:border-hexGold/50'} flex flex-col items-center gap-1 text-center transition">
                  <div class="w-8 h-8 rounded-full overflow-hidden border ${sel ? 'border-hexGold' : 'border-slate-600'} bg-obsidian">${renderRuneImg(k.name)}</div>
                  <span class="text-[8px] font-bold ${sel ? 'text-hexGold' : 'text-slate-300'} leading-tight line-clamp-2 w-full">${escapeHtml(k.name)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>

        <!-- Primary Tree & 3 Rows -->
        <div class="space-y-2 pt-2 border-t border-slate-800">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[10px] font-bold text-hexCyan uppercase">Primary Tree</span>
            <div class="flex flex-wrap gap-1">
              ${trees.map(tr => `
                <button type="button" data-action="editor-pick-primary-tree" data-tree="${escapeHtml(tr)}" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition ${ed.primaryTree === tr ? 'bg-hexCyan text-obsidian border-hexCyan' : 'bg-card border-slate-700 text-slate-300 hover:border-hexCyan'}">${escapeHtml(tr)}</button>
              `).join('')}
            </div>
          </div>
          <div class="space-y-1.5">
            ${primaryRows.map((rowRunes, rIdx) => `
              <div class="grid grid-cols-3 gap-1.5">
                ${rowRunes.map(rName => {
                  const sel = ed.primary[rIdx] === rName;
                  return `
                    <button type="button" data-action="editor-pick-primary-rune" data-row="${rIdx}" data-rune="${escapeHtml(rName)}" class="p-2 rounded-xl border ${sel ? 'border-hexCyan bg-hexCyan/15' : 'border-slate-800 bg-card/60 hover:border-hexGold/50'} flex items-center gap-2 text-left transition min-w-0">
                      <div class="w-7 h-7 rounded-full overflow-hidden border ${sel ? 'border-hexCyan' : 'border-slate-600'} bg-obsidian shrink-0">${renderRuneImg(rName)}</div>
                      <span class="text-[10px] font-extrabold ${sel ? 'text-hexCyan' : 'text-champagne'} leading-tight truncate">${escapeHtml(rName)}</span>
                    </button>`;
                }).join('')}
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Secondary Tree & Rune (strictly excludes Primary Tree) -->
        <div class="space-y-2 pt-2 border-t border-slate-800">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[10px] font-bold text-emerald-300 uppercase">Secondary Rune</span>
            <div class="flex flex-wrap gap-1">
              ${secondaryTrees.map(tr => `
                <button type="button" data-action="editor-pick-secondary-tree" data-tree="${escapeHtml(tr)}" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition ${ed.secondaryTree === tr ? 'bg-emerald-400 text-obsidian border-emerald-400' : 'bg-card border-slate-700 text-slate-300 hover:border-emerald-400'}">${escapeHtml(tr)}</button>
              `).join('')}
            </div>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            ${getTreeRowsShort(ed.secondaryTree).flat().map(rName => {
              const sel = ed.secondary === rName;
              return `
                <button type="button" data-action="editor-pick-secondary-rune" data-rune="${escapeHtml(rName)}" class="p-1.5 rounded-xl border ${sel ? 'border-emerald-400 bg-emerald-500/20' : 'border-slate-800 bg-card/60 hover:border-emerald-400/50'} flex items-center gap-1.5 text-left transition min-w-0">
                  <div class="w-6 h-6 rounded-full overflow-hidden border ${sel ? 'border-emerald-300' : 'border-slate-600'} bg-obsidian shrink-0">${renderRuneImg(rName)}</div>
                  <span class="text-[9px] font-extrabold ${sel ? 'text-emerald-200' : 'text-champagne'} leading-tight truncate">${escapeHtml(rName)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- 4. SUMMONER SPELLS & SKILL ORDER -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="rounded-xl p-3 bg-obsidian/85 border border-slate-700/80 space-y-2">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexCyan block">4. Summoner Spells (Tap slot)</span>
          <div class="flex items-center gap-2">
            ${ed.spells.map((spName, sIdx) => {
              const sel = ed.pickingSpellSlot === sIdx;
              return `
                <button type="button" data-action="editor-open-spell-slot" data-slot="${sIdx}" class="flex-1 p-2 rounded-xl border ${sel ? 'border-hexCyan bg-hexCyan/15' : 'border-slate-700 bg-card/80 hover:border-hexGold'} flex items-center gap-2 transition">
                  <div class="w-8 h-8 rounded-full overflow-hidden border border-hexGold/60 bg-obsidian shrink-0">${renderSpellImg(spName)}</div>
                  <div class="text-left min-w-0">
                    <div class="text-[8px] font-bold text-slate-400 uppercase">Spell #${sIdx + 1}</div>
                    <div class="text-xs font-black text-champagne truncate">${escapeHtml(spName)}</div>
                  </div>
                </button>`;
            }).join('')}
          </div>
          ${ed.pickingSpellSlot !== null ? `
            <div class="grid grid-cols-3 gap-1.5 pt-1">
              ${(DB.spells || []).map(sp => {
                const active = ed.spells[ed.pickingSpellSlot] === sp.name;
                return `
                  <button type="button" data-action="editor-pick-spell" data-spell="${escapeHtml(sp.name)}" class="p-1.5 rounded-lg border ${active ? 'border-hexCyan bg-hexCyan/20' : 'border-slate-800 bg-card/60 hover:border-hexGold'} flex items-center gap-1.5 transition">
                    <div class="w-6 h-6 rounded-full overflow-hidden bg-obsidian shrink-0">${renderSpellImg(sp.name)}</div>
                    <span class="text-[10px] font-bold text-champagne truncate">${escapeHtml(sp.name)}</span>
                  </button>`;
              }).join('')}
            </div>
          ` : ''}
        </div>

        <div class="rounded-xl p-3 bg-obsidian/85 border border-slate-700/80 space-y-2">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexCyan block">5. Skill Max Order</span>
          <div class="grid grid-cols-2 gap-1.5">
            ${VALID_SKILL_ORDERS.map(ord => `
              <button type="button" data-action="editor-pick-skill-order" data-order="${escapeHtml(ord)}" class="py-2 px-2 rounded-xl border text-xs font-black transition ${ed.skillOrder === ord ? 'border-hexCyan bg-hexCyan/20 text-hexCyan' : 'border-slate-800 bg-card/60 text-slate-300 hover:border-hexGold'}">${escapeHtml(ord)}</button>
            `).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="shrink-0 bg-card px-4 py-3 border-t border-hexGold/35 flex flex-wrap items-center justify-between gap-2">
      ${isAlreadyCustom
        ? `<button type="button" data-action="editor-reset-default" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-threatRed/15 border border-threatRed/50 text-rose-200 hover:bg-threatRed/30 text-xs font-extrabold transition">🗑 Delete Slot ${escapeHtml(ed.slotId)}</button>`
        : `<button type="button" data-action="close-editor" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-obsidian border border-slate-700 text-slate-300 hover:text-white text-xs font-bold transition">Cancel</button>`}
      <button type="button" data-action="editor-save" class="btn-hex-shimmer min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-hexGold to-amber-500 text-obsidian font-black text-xs hover:brightness-110 transition shadow-goldGlow">
        ✓ Save Slot ${escapeHtml(ed.slotId)} &amp; Activate
      </button>
    </div>
  `;

  const sc = document.getElementById('build-editor-scroll');
  if (sc) sc.scrollTop = prevScroll;

  const nameInp = document.getElementById('editor-slot-name');
  if (nameInp) {
    nameInp.addEventListener('input', () => {
      if (state.editor) state.editor.slotName = nameInp.value;
    });
  }
  if (ed.pickingItemSlot !== null) {
    renderEditorItemPickerBody();
    const sInp = document.getElementById('editor-item-search');
    if (sInp) {
      sInp.addEventListener('input', () => {
        if (!state.editor) return;
        state.editor.itemSearch = sInp.value || '';
        renderEditorItemPickerBody();
      });
    }
  }
}
