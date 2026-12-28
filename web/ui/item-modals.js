// =======================================================================
// 6. ITEM INSPECTOR MODAL (WORKS EVERYWHERE IN THE APP)
// =======================================================================
function openItemModal(itemName, why = null) {
  const it = ITEMS_BY_NAME[itemName];
  if (!it) return;
  const path = getWrfItemPurchasePath(itemName);
  const isUpgrade = path && path.upgraded === itemName;
  const purchase = path ? ITEMS_BY_NAME[path.purchase] : null;
  const isBootUpgrade = path?.kind === 'boots';
  const upgradeLabel = isUpgrade
    ? (isBootUpgrade ? 'TIER 3 · 10:00+ · ' + it.cost + 'g total' : getShopUpgradeLabel(itemName) + ' · NOT SOLD DIRECTLY')
    : it.cost + 'g';
  const statsLabel = isUpgrade ? (isBootUpgrade ? 'Tier 3 Stats' : path.kind === 'quest' ? 'Upgraded Stats' : 'Fully Stacked Stats') : 'Stats';
  const upgradeCost = path && ITEMS_BY_NAME[path.upgraded]?.cost - purchase?.cost;
  const upgradeText = !path ? '' : isBootUpgrade
    ? 'At 10:00+ buy the upgrade to ' + path.upgraded + (upgradeCost > 0 ? ' (+' + upgradeCost + 'g).' : '.')
    : 'Automatically upgrades to ' + path.upgraded + (path.kind === 'quest' ? ' on completing Support Quest.' : ' at full Mana Charge.') + ' The upgraded form is not sold separately.';
  const panel = document.getElementById('item-modal-panel');
  panel.innerHTML = `
    <div class="p-4 border-b border-hexGold/30 flex items-center justify-between gap-3 bg-obsidian/70">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-14 h-14 rounded-xl overflow-hidden border-2 border-hexGold bg-cardLight shrink-0 shadow-goldGlow">
          ${renderItemImg(it.name)}
        </div>
        <div class="min-w-0">
          <h3 class="text-base font-black text-champagne truncate">${escapeHtml(it.name)}</h3>
          <div class="flex items-center gap-2 mt-1 flex-wrap">
            <span class="px-2 py-0.5 rounded bg-hexGold/20 border border-hexGold/50 text-hexGold text-xs font-black">${escapeHtml(upgradeLabel)}</span>
            <span class="px-2 py-0.5 rounded bg-hexCyan/15 border border-hexCyan/45 text-hexCyan text-[10px] font-extrabold uppercase">${escapeHtml(it.category)}</span>
            ${it.active ? '<span class="px-2 py-0.5 rounded bg-threatRed/20 border border-threatRed/50 text-rose-200 text-[10px] font-black uppercase">ACTIVE</span>' : ''}
          </div>
        </div>
      </div>
      <button type="button" data-action="close-item-modal" class="w-[40px] h-[40px] rounded-xl bg-obsidian border border-slate-700 hover:border-threatRed text-champagne font-black shrink-0">✕</button>
    </div>
    <div class="p-4 space-y-3">
      ${path ? `<div class="rounded-xl p-3 bg-obsidian/90 border border-hexCyan/50">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-hexCyan mb-1">Shop purchase</div>
        <div class="flex items-center gap-2">
          <div class="w-10 h-10 rounded-lg overflow-hidden border border-hexGold/55 bg-cardLight shrink-0">${renderItemImg(path.purchase)}</div>
          <div class="text-sm font-bold text-champagne">Buy ${escapeHtml(path.purchase)}${purchase ? ` · ${purchase.cost}g` : ''}</div>
        </div>
        <p class="text-xs text-slate-200 mt-1">${escapeHtml(upgradeText)}</p>
      </div>` : ''}
      ${why ? `<div class="why-box"><span class="why-head">${sourceTag(why.basis.source)}<span class="why-basis">Why it is in this build</span></span><div class="why-text">${escapeHtml([why.answers, why.basis.text].filter(Boolean).join(' '))}</div></div>` : ''}
      <div class="rounded-xl p-3 bg-obsidian/90 border border-hexGold/30">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-hexGold mb-1">Wild Rift Patch ${escapeHtml(DB.patch)} ${statsLabel}</div>
        <div class="text-xs sm:text-sm font-bold text-champagne">${escapeHtml(it.stats)}</div>
      </div>
      <div class="rounded-xl p-3 bg-obsidian/90 border border-hexCyan/30">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-hexCyan mb-1">${it.active ? 'Active &amp; Passive Effect' : 'Unique Passive'}</div>
        <div class="text-xs sm:text-sm text-slate-200 leading-relaxed">${escapeHtml(it.passive)}</div>
      </div>
      ${it.tags && it.tags.length ? `
        <div class="flex flex-wrap gap-1.5 pt-1">
          ${it.tags.map(t => `<span class="px-2 py-0.5 rounded-md bg-cardLight border border-slate-700 text-[10px] font-bold text-slate-300">#${escapeHtml(t)}</span>`).join('')}
        </div>` : ''}
    </div>
  `;
  animateModalOpen(document.getElementById('item-modal'));
}

function closeItemModal() {
  animateModalClose(document.getElementById('item-modal'));
}

function openRuneModal(runeName) {
  const info = RUNE_DESC_MAP[runeName] || { name: runeName, type: 'Patch ' + DB.patch + ' Rune', tree: RUNE_ICON_MAP[runeName]?.tree || 'Keystone', cd: '', desc: 'Wild Rift Patch ' + DB.patch + ' rune.' };
  const ts = TREE_RING_STYLES[info.tree] || TREE_RING_STYLES.Keystone;
  const panel = document.getElementById('item-modal-panel');
  panel.innerHTML = `
    <div class="p-4 border-b border-hexGold/30 flex items-center justify-between gap-3 bg-obsidian/70">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-14 h-14 rounded-full overflow-hidden border-2 ${ts.ring} bg-obsidian shrink-0 p-0.5">
          <div class="w-full h-full rounded-full overflow-hidden">${renderRuneImg(info.name)}</div>
        </div>
        <div class="min-w-0">
          <h3 class="text-base font-black text-champagne truncate">${escapeHtml(info.name)}</h3>
          <div class="flex items-center gap-2 mt-1 flex-wrap">
            <span class="px-2 py-0.5 rounded bg-cardLight border ${ts.ring} ${ts.text} text-[10px] font-extrabold uppercase">${escapeHtml(info.type)}</span>
            ${info.cd ? `<span class="px-2 py-0.5 rounded bg-hexGold/20 border border-hexGold/50 text-hexGold text-[10px] font-black">CD: ${escapeHtml(info.cd)}</span>` : ''}
          </div>
        </div>
      </div>
      <button type="button" data-action="close-item-modal" class="w-[40px] h-[40px] rounded-xl bg-obsidian border border-slate-700 hover:border-threatRed text-champagne font-black shrink-0">✕</button>
    </div>
    <div class="p-4 space-y-3">
      <div class="rounded-xl p-3 bg-obsidian/90 border border-hexCyan/30">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-hexCyan mb-1">Wild Rift Patch ${escapeHtml(DB.patch)} Rune Effect</div>
        <div class="text-xs sm:text-sm text-slate-200 leading-relaxed">${escapeHtml(info.desc)}</div>
      </div>
    </div>
  `;
  animateModalOpen(document.getElementById('item-modal'));
}

function openSpellModal(spellName) {
  const info = SPELL_DESC_MAP[spellName] || { name: spellName, desc: 'Wild Rift Summoner Spell.' };
  const panel = document.getElementById('item-modal-panel');
  panel.innerHTML = `
    <div class="p-4 border-b border-hexGold/30 flex items-center justify-between gap-3 bg-obsidian/70">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-14 h-14 rounded-full overflow-hidden border-2 border-hexGold bg-obsidian shrink-0 p-0.5">
          <div class="w-full h-full rounded-full overflow-hidden">${renderSpellImg(info.name)}</div>
        </div>
        <div class="min-w-0">
          <h3 class="text-base font-black text-champagne truncate">${escapeHtml(info.name)}</h3>
          <div class="flex items-center gap-2 mt-1">
            <span class="px-2 py-0.5 rounded bg-hexGold/20 border border-hexGold/50 text-hexGold text-[10px] font-extrabold uppercase">Summoner Spell</span>
          </div>
        </div>
      </div>
      <button type="button" data-action="close-item-modal" class="w-[40px] h-[40px] rounded-xl bg-obsidian border border-slate-700 hover:border-threatRed text-champagne font-black shrink-0">✕</button>
    </div>
    <div class="p-4 space-y-3">
      <div class="rounded-xl p-3 bg-obsidian/90 border border-hexCyan/30">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-hexCyan mb-1">Patch ${escapeHtml(DB.patch)} Effect</div>
        <div class="text-xs sm:text-sm text-slate-200 leading-relaxed">${escapeHtml(info.desc)}</div>
      </div>
    </div>
  `;
  animateModalOpen(document.getElementById('item-modal'));
}
