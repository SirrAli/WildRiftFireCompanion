// =======================================================================
// 8C. TAB 5: WILD RIFT RUNE TIER LIST (52 RUNES)
// =======================================================================
function buildAllRunesMetaList() {
  const out = [];
  const tierOf = {};
  Object.entries(DB.runeTiers || {}).forEach(([t, arr]) => {
    (arr || []).forEach(nm => { tierOf[nm] = t; });
  });
  (DB.runes?.keystones || []).forEach(k => {
    out.push({ name: k.name, type: 'Keystone', tree: 'Keystone', desc: k.desc, cd: k.cd || '', tier: tierOf[k.name] || 'B' });
  });
  Object.entries(DB.runes?.trees || {}).forEach(([tree, rows]) => {
    (rows || []).forEach(row => {
      (row || []).forEach(entry => {
        const nm = entry.split(' (')[0].trim();
        const desc = entry.includes('(') ? entry.slice(entry.indexOf('(') + 1).replace(/\)$/, '') : entry;
        out.push({ name: nm, type: 'Minor', tree, desc, cd: '', tier: tierOf[nm] || 'B' });
      });
    });
  });
  return out;
}

function renderRuneTierListTab() {
  const filtersEl = document.getElementById('runes-cat-filters');
  const boardEl = document.getElementById('runes-tier-board');
  if (!DB || !filtersEl || !boardEl) return;

  const cats = ['All', 'Keystone', 'Minor', 'Domination', 'Precision', 'Resolve', 'Sorcery'];
  filtersEl.innerHTML = cats.map(c => {
    const active = state.runeTierFilter === c;
    return `<button type="button" data-action="set-rune-filter" data-cat="${c}" class="px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${active ? 'bg-hexCyan text-obsidian shadow-cyanGlow' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold'}">${c}</button>`;
  }).join('');

  const q = (document.getElementById('runes-search')?.value || '').trim().toLowerCase();
  const all = buildAllRunesMetaList().filter(r => {
    const f = state.runeTierFilter;
    const matchCat = f === 'All' || (f === 'Keystone' ? r.type === 'Keystone' : (f === 'Minor' ? r.type === 'Minor' : r.tree === f));
    const matchQ = !q || r.name.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q) || r.tree.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const infoMap = DB.runeTierInfo || {};
  boardEl.innerHTML = ['S', 'A', 'B', 'C', 'D'].map(tKey => {
    const list = all.filter(r => r.tier === tKey);
    if (!list.length) return '';
    return `
      <div data-tier="${tKey}" class="tier-block hex-card rounded-2xl overflow-hidden">
        <div class="tier-head">
          <span class="tier-letter">${tKey}</span>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-black text-champagne">${tKey} Tier Runes <span class="text-slate-400 font-bold">(${list.length})</span></div>
            ${infoMap[tKey] ? `<div class="text-[11px] text-slate-400 leading-snug line-clamp-2">${escapeHtml(infoMap[tKey])}</div>` : ''}
          </div>
        </div>
        <div class="tier-cells p-3 grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2.5">
          ${list.map(r => `
            <button type="button" data-action="inspect-rune" data-rune="${escapeHtml(r.name)}" class="p-2 rounded-xl bg-obsidian/85 border border-slate-800 hover:border-hexGold flex flex-col items-center gap-1.5 transition">
              <div class="w-11 h-11 rounded-full overflow-hidden border-2 ${r.type === 'Keystone' ? 'border-hexGold' : 'border-hexCyan/60'} bg-cardLight shrink-0">
                ${renderRuneImg(r.name)}
              </div>
              <span class="text-[10px] font-extrabold text-champagne text-center leading-tight line-clamp-2">${escapeHtml(r.name)}</span>
              <span class="text-[8px] font-bold uppercase text-slate-400">${escapeHtml(r.tree)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('') || `<div class="hex-card rounded-2xl p-8 text-center text-sm text-slate-400">No runes match your filter.</div>`;
}
