function renderMetaTab() {
  const bl = [...(DB.blacklist.mechanics || []), ...(DB.blacklist.items || []), ...(DB.blacklist.runes || [])];
  document.getElementById('meta-blacklist-chips').innerHTML = bl.map(x =>
    `<span class="px-2.5 py-1 rounded-lg bg-threatRed/20 border border-threatRed/40 text-[11px] font-bold text-rose-200">✕ ${escapeHtml(x)}</span>`
  ).join('');

  const clCnt = document.getElementById('custom-loadouts-count');
  if (clCnt) clCnt.textContent = String(countAllCustomBuildSlots());
  const chkAs = document.getElementById('chk-wrf-autosync');
  if (chkAs) chkAs.checked = Boolean(state.autoSync);

  const fullBox = document.getElementById('meta-patch-full-sections');
  const pn = DB.patchNotesFull;
  if (fullBox && pn) {
    const titleEl = document.getElementById('meta-patch-title');
    if (titleEl) titleEl.textContent = `📜 ${pn.title || ('Wild Rift Patch Notes – Patch ' + DB.patch)}`;
    const badgeFor = t => t === 'BUFF'
      ? 'bg-sustainGreen/20 text-sustainGreen border-sustainGreen/40'
      : (t === 'NERF' ? 'bg-threatRed/20 text-rose-300 border-threatRed/40' : 'bg-hexGold/20 text-hexGold border-hexGold/40');

    const champCards = (pn.champions || []).map(ch => {
      const cObj = CHAMPS_BY_NAME[ch.name];
      return `<div class="rounded-xl p-3 bg-obsidian/90 border border-slate-800 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <button type="button" data-action="open-guide" data-champ="${escapeHtml(ch.name)}" class="flex items-center gap-2 text-left hover:text-hexGold transition">
            ${cObj ? `<span class="w-8 h-8 rounded-full overflow-hidden border border-hexGold/55 inline-block shrink-0">${renderChampImg(cObj)}</span>` : ''}
            <span class="text-xs font-black text-champagne">${escapeHtml(ch.name)}</span>
          </button>
          <span class="px-1.5 py-0.5 rounded border text-[9px] font-black ${badgeFor(ch.type)}">${escapeHtml(ch.type)}</span>
        </div>
        ${ch.summary ? `<p class="text-[11px] text-slate-400 italic">${escapeHtml(ch.summary)}</p>` : ''}
        <div class="space-y-0.5">${(ch.changes || []).map(line => `<div class="text-[11px] text-slate-200 leading-snug">• ${escapeHtml(line)}</div>`).join('')}</div>
      </div>`;
    }).join('');

    const itemCards = (pn.items || []).map(it => {
      const existsInCatalog = Boolean(ITEMS_BY_NAME[it.name]);
      const titleHtml = existsInCatalog
        ? `<button type="button" data-action="inspect-item" data-item="${escapeHtml(it.name)}" class="text-xs font-black text-hexCyan hover:text-hexGold">${escapeHtml(it.name)}</button>`
        : `<span class="text-xs font-black text-champagne">${escapeHtml(it.name)} <span class="text-[10px] text-slate-400 font-semibold">(Component)</span></span>`;
      return `<div class="rounded-xl p-3 bg-obsidian/90 border border-slate-800 space-y-1">
        <div class="flex items-center justify-between gap-2">
          ${titleHtml}
          <span class="px-1.5 py-0.5 rounded border text-[9px] font-black ${badgeFor(it.type)}">${escapeHtml(it.type)}</span>
        </div>
        ${(it.changes || []).map(line => `<div class="text-[11px] text-slate-200">• ${escapeHtml(line)}</div>`).join('')}
      </div>`;
    }).join('');

    const sysCards = (pn.system || []).map(sy => `
      <div class="rounded-xl p-3 bg-obsidian/90 border border-slate-800 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-black text-champagne">${escapeHtml(sy.name)}</span>
          <span class="px-1.5 py-0.5 rounded border text-[9px] font-black ${badgeFor(sy.type)}">${escapeHtml(sy.type)}</span>
        </div>
        ${(sy.changes || []).map(line => `<div class="text-[11px] text-slate-300">• ${escapeHtml(line)}</div>`).join('')}
      </div>
    `).join('');

    fullBox.innerHTML = `
      <div class="space-y-2">
        <h3 class="text-xs font-black uppercase tracking-wider text-hexGold">Champion Changes (${(pn.champions || []).length})</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">${champCards}</div>
      </div>
      <div class="space-y-2">
        <h3 class="text-xs font-black uppercase tracking-wider text-hexCyan">Item Changes</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">${itemCards}</div>
      </div>
      <div class="space-y-2">
        <h3 class="text-xs font-black uppercase tracking-wider text-amber-300">Summoner Spells, Battlefield, AAA ARAM &amp; System</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">${sysCards}</div>
      </div>
    `;
  }

  const bootPairs = [
    ["Berserker's Greaves", 'Gunmetal Greaves'],
    ['Boots of Mana', "Spellslinger's Shoes"],
    ['Boots of Dynamism', 'Armorcrusher Boots'],
    ['Ionian Boots of Lucidity', 'Crimson Lucidity'],
    ['Plated Steelcaps', 'Armored Advance'],
    ["Mercury's Treads", 'Chainlaced Crushers'],
    ['Gluttonous Greaves', 'Immortal Treads']
  ];
  document.getElementById('meta-boots-tbody').innerHTML = bootPairs.map(([t2, t3]) => {
    const it3 = ITEMS_BY_NAME[t3] || {};
    return `
      <tr class="hover:bg-cardLight/40 transition">
        <td class="py-2.5 pr-4">
          <button type="button" data-action="inspect-item" data-item="${escapeHtml(t2)}" class="flex items-center gap-2 text-left hover:text-hexGold">
            <div class="w-8 h-8 rounded-lg overflow-hidden border border-slate-700 bg-obsidian shrink-0">${renderItemImg(t2)}</div>
            <span class="font-bold text-slate-200">${escapeHtml(t2)}</span>
          </button>
        </td>
        <td class="py-2.5 px-4">
          <button type="button" data-action="inspect-item" data-item="${escapeHtml(t3)}" class="flex items-center gap-2 text-left hover:text-hexCyan">
            <div class="w-8 h-8 rounded-lg overflow-hidden border border-hexCyan/70 bg-obsidian shrink-0">${renderItemImg(t3)}</div>
            <span class="font-black text-hexCyan">${escapeHtml(t3)}</span>
          </button>
        </td>
        <td class="py-2.5 pl-4 text-slate-300">
          <div class="font-bold text-hexGold">${escapeHtml(it3.stats || '')}</div>
          <div class="text-[11px] text-slate-400">${escapeHtml(it3.passive || '')}</div>
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('meta-keystones-grid').innerHTML = DB.runes.keystones.map(k => `
    <button type="button" data-action="inspect-rune" data-rune="${escapeHtml(k.name)}" class="text-left rounded-xl p-3 bg-obsidian/90 border border-hexGold/30 hover:border-hexCyan transition flex items-start gap-2.5">
      <div class="w-9 h-9 rounded-full overflow-hidden border border-hexGold/60 bg-card shrink-0">${renderRuneImg(k.name)}</div>
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-black text-hexGold truncate">${escapeHtml(k.name)}</span>
          ${k.cd ? `<span class="text-[10px] font-bold text-hexCyan shrink-0">${escapeHtml(k.cd)}</span>` : ''}
        </div>
        <p class="text-[11px] text-slate-300 leading-snug line-clamp-2">${escapeHtml(k.desc)}</p>
      </div>
    </button>
  `).join('');

  document.getElementById('meta-trees-grid').innerHTML = Object.entries(DB.runes.trees).map(([tree, rows]) => `
    <div class="rounded-xl p-3.5 bg-obsidian/90 border border-slate-700/80 space-y-2">
      <div class="text-xs font-black uppercase tracking-wider text-hexCyan">${escapeHtml(tree)} Tree</div>
      ${rows.map((r, i) => `
        <div class="space-y-1">
          <div class="text-[10px] font-bold text-slate-500 uppercase">Row ${i + 1}</div>
          <div class="flex flex-wrap gap-1.5">
            ${r.map(entry => {
              const rn = entry.split(' (')[0].trim();
              return `<button type="button" data-action="inspect-rune" data-rune="${escapeHtml(rn)}" class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-slate-700 hover:border-hexGold text-[11px] font-bold text-champagne transition">
                <span class="w-4 h-4 rounded-full overflow-hidden inline-block shrink-0">${renderRuneImg(rn)}</span>
                <span>${escapeHtml(rn)}</span>
              </button>`;
            }).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `).join('');

  document.getElementById('meta-spells-grid').innerHTML = DB.spells.map(sp => `
    <button type="button" data-action="inspect-spell" data-spell="${escapeHtml(sp.name)}" class="text-left rounded-xl p-3 bg-obsidian/90 border border-slate-700/80 hover:border-hexCyan transition flex items-start gap-2.5">
      <div class="w-9 h-9 rounded-full overflow-hidden border border-hexGold/60 bg-card shrink-0">${renderSpellImg(sp.name)}</div>
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="text-xs font-black text-champagne">${escapeHtml(sp.name)}</div>
        <p class="text-[11px] text-slate-400 leading-snug line-clamp-2">${escapeHtml(sp.desc)}</p>
      </div>
    </button>
  `).join('');
}
