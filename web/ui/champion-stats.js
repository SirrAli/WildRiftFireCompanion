function renderRatingRingCard(label, value, iconSvg) {
  const val = Math.max(1, Math.min(3, Number(value || 1)));
  const r = 34;
  const circ = 2 * Math.PI * r;
  const dashOffset = (circ * (1 - val / 3)).toFixed(2);
  return `
    <div class="flex flex-col items-center gap-1.5">
      <div class="relative w-[78px] h-[78px] sm:w-[86px] sm:h-[86px] flex items-center justify-center">
        <svg viewBox="0 0 84 84" class="w-full h-full -rotate-90">
          <circle cx="42" cy="42" r="${r}" fill="none" stroke="rgba(200,170,110,0.16)" stroke-width="5.5" />
          <circle cx="42" cy="42" r="${r}" fill="none" stroke="#C8AA6E" stroke-width="5.5" stroke-linecap="round" class="ring-draw"
            stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOffset}" />
        </svg>
        <span class="absolute inset-0 flex items-center justify-center text-sm sm:text-base font-black text-champagne tracking-tight pb-1">${val}/3</span>
        <span class="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-obsidian border border-hexGold/55 flex items-center justify-center text-champagne shadow">
          ${iconSvg}
        </span>
      </div>
      <span class="text-[11px] font-bold text-slate-300 mt-1">${escapeHtml(label)}</span>
    </div>`;
}

function renderHeroStatsAndRatingsSection(c) {
  const st = c.stats;
  const rt = c.ratings;
  if (!st && !rt) return '';
  const fmt = (n) => (n === null || n === undefined) ? '—' : String(n);
  const hasMana = st && Number(st.mp) > 0;
  const statCells = st ? [
    { label: 'Health',        val: `${fmt(st.hp)}`,   sub: `(${fmt(st.hpLvl)})` },
    { label: 'Health regen',  val: `${fmt(st.hpRegen)}`, sub: `(${fmt(st.hpRegenLvl)})` },
    { label: 'Mana',          val: hasMana ? `${fmt(st.mp)}` : 'None', sub: hasMana ? `(${fmt(st.mpLvl)})` : '' },
    { label: 'Mana regen',    val: hasMana ? `${fmt(st.mpRegen)}` : '—', sub: hasMana ? `(${fmt(st.mpRegenLvl)})` : '' },
    { label: 'Attack damage', val: `${fmt(st.ad)}`,   sub: `(${fmt(st.adLvl)})` },
    { label: 'Attack speed',  val: `+${fmt(st.asPct)}%`, sub: `(+${fmt(st.asLvlPct)}%)`, tag: 'Bonus' },
    { label: 'Armor',         val: `${fmt(st.armor)}`, sub: `(${fmt(st.armorLvl)})` },
    { label: 'Magic resist',  val: `${fmt(st.mr)}`,   sub: `(${fmt(st.mrLvl)})` },
    { label: 'Movement',      val: `${fmt(st.ms)}`,   sub: '' }
  ] : [];

  const iconDamage = '<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor"><path d="M21 3l-6.5 2-6.8 6.8-2.2-2.2-1.4 1.4 2.2 2.2-2.8 2.8 2.1 2.1 2.8-2.8 2.2 2.2 1.4-1.4-2.2-2.2 6.8-6.8L21 3zM6.5 3L3 3l2 6.5 2.4-2.4L6.5 3zm14.5 14.5l-2.4-2.4-2.1 2.1 2.4 2.4 2.1-2.1z"/></svg>';
  const iconTough = '<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor"><path d="M12 2L4 5v6.1c0 5 3.4 9.7 8 10.9 4.6-1.2 8-5.9 8-10.9V5l-8-3z"/></svg>';
  const iconUtil = '<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor"><path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5.01 5.01 0 0011 15.9V19H7v2h10v-2h-4v-3.1a5.01 5.01 0 003.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z"/></svg>';
  const iconDiff = '<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor"><path d="M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM9 4h2v5l-1-.75L9 9V4zm9 16H6V4h1v9l3-2.25L13 13V4h5v16z"/></svg>';

  return `
    <div class="space-y-3">
      ${st ? `
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-champagne">Statistics</h3>
            <span class="text-[10px] font-semibold text-slate-400">Wild Rift Base (Per Level) • Patch ${escapeHtml(DB.patch)}</span>
          </div>
          <div class="rounded-2xl p-4 bg-obsidian/90 border border-hexGold/30 grid grid-cols-3 gap-y-4 gap-x-2 text-center">
            ${statCells.map(cell => `
              <div class="flex flex-col items-center justify-center min-w-0">
                <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400 truncate max-w-full">${escapeHtml(cell.label)}${cell.tag ? ` <span class="text-[8px] text-hexGold/80">(${cell.tag})</span>` : ''}</span>
                <span class="text-xs sm:text-sm font-black text-champagne mt-0.5 tabular-nums">${escapeHtml(cell.val)} ${cell.sub ? `<span class="text-slate-300 font-bold">${escapeHtml(cell.sub)}</span>` : ''}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${rt ? `
        <div class="rounded-2xl px-3 py-4 sm:p-5 bg-obsidian/90 border border-hexGold/30 grid grid-cols-2 sm:grid-cols-4 gap-4">
          ${renderRatingRingCard('Damage', rt.damage, iconDamage)}
          ${renderRatingRingCard('Toughness', rt.toughness, iconTough)}
          ${renderRatingRingCard('Utility', rt.utility, iconUtil)}
          ${renderRatingRingCard('Difficulty', rt.difficulty, iconDiff)}
        </div>
      ` : ''}
    </div>
  `;
}
