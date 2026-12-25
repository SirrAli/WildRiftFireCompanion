let RUNE_DESC_MAP = {};
let SPELL_DESC_MAP = {};

function buildRuneSpellLookup() {
  RUNE_DESC_MAP = {};
  SPELL_DESC_MAP = {};
  if (!DB) return;
  (DB.runes?.keystones || []).forEach(k => {
    RUNE_DESC_MAP[k.name] = { name: k.name, type: 'Keystone', tree: (RUNE_ICON_MAP[k.name]?.tree) || 'Keystone', cd: k.cd || '', desc: k.desc || '' };
  });
  Object.entries(DB.runes?.trees || {}).forEach(([treeName, rows]) => {
    rows.forEach((row, slotIdx) => {
      row.forEach(raw => {
        const m = raw.match(/^([^(]+)\((.+)\)\s*$/);
        const rName = m ? m[1].trim() : raw.trim();
        const rDesc = m ? m[2].trim() : raw.trim();
        RUNE_DESC_MAP[rName] = { name: rName, type: `${treeName} • Slot ${slotIdx + 1}`, tree: treeName, cd: '', desc: rDesc };
      });
    });
  });
  (DB.spells || []).forEach(sp => {
    SPELL_DESC_MAP[sp.name] = { name: sp.name, desc: sp.desc || '' };
  });
}

function renderCustomRuneSvg(kind, hexColor, name) {
  const paths = {
    bolt:   '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
    fang:   '<path d="M5 4l3 14 4-6 4 6 3-14-4 5-3-4-3 4-4-5z" fill="currentColor"/>',
    crown:  '<path d="M3 17l2-9 5 4 2-6 2 6 5-4 2 9H3zm1 2h16v2H4v-2z" fill="currentColor"/>',
    swords: '<path d="M19.5 4.5l-6.2 6.2 1.8 1.8L21 6.6V4.5h-1.5zM4.5 4.5V6.6l8.9 8.9-1.9 1.9 1.4 1.4 2.6-2.6 2 2 1.4-1.4-2-2 1.4-1.4-1.4-1.4-1.4 1.4L6 4.5H4.5zm3.3 10.6l-3.3 3.3 1.4 1.4 3.3-3.3-1.4-1.4z" fill="currentColor"/>',
    leaf:   '<path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8z" fill="currentColor"/>',
    seed:   '<path d="M12 2C8.5 6 6 9.5 6 13a6 6 0 0012 0c0-3.5-2.5-7-6-11zm0 15a3 3 0 01-3-3c0-1.5 1.1-3.4 3-5.6 1.9 2.2 3 4.1 3 5.6a3 3 0 01-3 3z" fill="currentColor"/>'
  };
  const p = paths[kind] || paths.bolt;
  return `<div class="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-obsidian" style="color:${hexColor}" title="${escapeHtml(name)}"><svg viewBox="0 0 24 24" class="w-[62%] h-[62%] drop-shadow">${p}</svg></div>`;
}

function renderRuneImg(runeName, extraClass = 'w-full h-full object-cover') {
  const meta = RUNE_ICON_MAP[runeName];
  const treeStyle = TREE_RING_STYLES[meta?.tree || 'Keystone'] || TREE_RING_STYLES.Keystone;
  if (meta && meta.local) {
    const fb = meta.dd ? `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${meta.dd}` : '';
    return `<img src="${escapeHtml(meta.local)}" ${fb ? `data-fallback="${escapeHtml(fb)}"` : ''} alt="${escapeHtml(runeName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(runeName))}" class="${extraClass}" />`;
  }
  if (meta && meta.dd) {
    const primary = `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${meta.dd}`;
    return `<img src="${escapeHtml(primary)}" alt="${escapeHtml(runeName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(runeName))}" class="${extraClass}" />`;
  }
  if (meta && meta.svg) {
    return renderCustomRuneSvg(meta.svg, treeStyle.hex, runeName);
  }
  return `<div class="hex-emblem" title="${escapeHtml(runeName)}"><span class="hex-emblem-initials">${escapeHtml(getInitials(runeName))}</span></div>`;
}

function renderSpellImg(spellName, extraClass = 'w-full h-full object-cover') {
  const meta = SPELL_ICON_MAP[spellName];
  if (meta && meta.local) {
    const fb = meta.dd ? `https://ddragon.leagueoflegends.com/cdn/${getDdVer()}/img/spell/${meta.dd}` : '';
    return `<img src="${escapeHtml(meta.local)}" ${fb ? `data-fallback="${escapeHtml(fb)}"` : ''} alt="${escapeHtml(spellName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(spellName))}" class="${extraClass}" />`;
  }
  if (meta && meta.dd) {
    const primary = `https://ddragon.leagueoflegends.com/cdn/${getDdVer()}/img/spell/${meta.dd}`;
    const fb = `https://ddragon.leagueoflegends.com/cdn/${getLegacyVer()}/img/spell/${meta.dd}`;
    return `<img src="${escapeHtml(primary)}" data-fallback="${escapeHtml(fb)}" alt="${escapeHtml(spellName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(spellName))}" class="${extraClass}" />`;
  }
  return `<div class="hex-emblem" title="${escapeHtml(spellName)}"><span class="hex-emblem-initials">${escapeHtml(getInitials(spellName))}</span></div>`;
}

function renderRuneCircleTile(runeName, { isKeystone = false, swapped = false, oldRune = '', reason = '', sizeClass = '' } = {}) {
  const meta = RUNE_ICON_MAP[runeName];
  const treeStyle = TREE_RING_STYLES[meta?.tree || 'Keystone'] || TREE_RING_STYLES.Keystone;
  const dim = sizeClass || (isKeystone ? 'w-12 h-12' : 'w-11 h-11');
  const ringCls = swapped
    ? 'border-2 border-hexCyan shadow-cyanGlow swap-pulse'
    : `border-2 ${isKeystone ? 'border-hexGold shadow-goldGlow' : treeStyle.ring}`;
  return `
    <button type="button" data-action="inspect-rune" data-rune="${escapeHtml(runeName)}" class="group flex flex-col items-center text-center gap-1 min-w-[62px] max-w-[82px] relative transition" title="${escapeHtml(runeName)}${reason ? ' — ' + escapeHtml(reason) : ''}">
      <div class="relative">
        <div class="${dim} rounded-full overflow-hidden ${ringCls} ${treeStyle.bg} p-0.5 transition group-hover:scale-105">
          <div class="w-full h-full rounded-full overflow-hidden">${renderRuneImg(runeName)}</div>
        </div>
        ${swapped ? '<span class="absolute -top-1.5 -right-2 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[7px] font-black uppercase leading-none shadow">SWAP</span>' : ''}
      </div>
      <span class="text-[10px] font-extrabold leading-tight ${swapped ? 'text-hexCyan' : (isKeystone ? 'text-champagne' : 'text-slate-200')}">${escapeHtml(runeName)}</span>
      ${swapped && oldRune ? `<span class="text-[8px] text-slate-400 leading-tight line-through">${escapeHtml(oldRune)}</span>` : ''}
    </button>`;
}

function renderSpellCircleTile(spellName, { swapped = false, oldSpell = '', reason = '' } = {}) {
  const ringCls = swapped
    ? 'border-2 border-hexCyan shadow-cyanGlow swap-pulse'
    : 'border-2 border-hexGold/70 hover:border-hexCyan';
  return `
    <button type="button" data-action="inspect-spell" data-spell="${escapeHtml(spellName)}" class="group flex flex-col items-center text-center gap-1 min-w-[54px] relative transition" title="${escapeHtml(spellName)}${reason ? ' — ' + escapeHtml(reason) : ''}">
      <div class="relative">
        <div class="w-11 h-11 rounded-full overflow-hidden ${ringCls} bg-obsidian p-0.5 transition group-hover:scale-105">
          <div class="w-full h-full rounded-full overflow-hidden">${renderSpellImg(spellName)}</div>
        </div>
        ${swapped ? '<span class="absolute -top-1.5 -right-2 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[7px] font-black uppercase leading-none shadow">SWAP</span>' : ''}
      </div>
      <span class="text-[10px] font-extrabold leading-tight ${swapped ? 'text-hexCyan' : 'text-champagne'}">${escapeHtml(spellName)}</span>
      ${swapped && oldSpell ? `<span class="text-[8px] text-slate-400 leading-tight line-through">${escapeHtml(oldSpell)}</span>` : ''}
    </button>`;
}
