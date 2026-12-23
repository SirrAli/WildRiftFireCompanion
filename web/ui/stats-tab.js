// =======================================================================
// 8D. TAB 6: WILD RIFT STATS & COMPARE CHAMPIONS OVER TIME
// =======================================================================
const STATS_CHART_COLORS = ['#A855F7', '#0AC8B9', '#F59E0B', '#F43F5E', '#22C55E', '#38BDF8'];
const STATS_BRACKETS = [
  { key: '1', label: 'Diamond+' },
  { key: '2', label: 'Master+' },
  { key: '3', label: 'Challenger' },
  { key: '4', label: 'Legendary' },
];

function getAllStatsRows(bracketKey) {
  const rows = [];
  DB.champions.forEach(c => {
    const liveHero = state.liveRankStats?.byHeroId?.[String(c.heroId)] || null;
    const byTier = (liveHero && liveHero[bracketKey]) || (c.rankStats && c.rankStats[bracketKey]) || null;
    if (!byTier) return;
    Object.entries(byTier).forEach(([lane, triple]) => {
      if (!Array.isArray(triple) || triple.length < 3) return;
      rows.push({
        champ: c,
        name: c.name,
        role: lane,
        key: `${c.name}::${lane}`,
        win: Number(triple[0] || 0),
        pick: Number(triple[1] || 0),
        ban: Number(triple[2] || 0),
      });
    });
  });
  return rows;
}

function renderStatsCompareChart() {
  const pillsEl = document.getElementById('wrf-stats-metric-pills');
  const chipsEl = document.getElementById('wrf-compare-chips');
  const wrapEl = document.getElementById('wrf-stats-chart-wrap');
  const subEl = document.getElementById('wrf-chart-subtitle');
  if (!pillsEl || !chipsEl || !wrapEl) return;

  const metrics = [
    { key: 'win', idx: 0, label: 'Win Rate' },
    { key: 'pick', idx: 1, label: 'Pick Rate' },
    { key: 'ban', idx: 2, label: 'Ban Rate' },
  ];
  const mObj = metrics.find(m => m.key === state.statsChartMetric) || metrics[0];
  pillsEl.innerHTML = metrics.map(m => `
    <button type="button" data-action="set-wrf-chart-metric" data-metric="${m.key}" class="px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition ${state.statsChartMetric === m.key ? 'bg-hexCyan/20 border-hexCyan text-hexCyan' : 'bg-card border-slate-700 text-slate-400 hover:text-champagne'}">${m.label}</button>
  `).join('');

  state.statsCompareChamps = (state.statsCompareChamps || []).map(migrateWrfLaneKeyName).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 6);
  chipsEl.innerHTML = state.statsCompareChamps.map((k, idx) => {
    const [nm, rl] = k.split('::');
    const col = STATS_CHART_COLORS[idx % STATS_CHART_COLORS.length];
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-card border border-slate-700 text-[11px] font-extrabold text-champagne">
      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${col}"></span>
      <span>${escapeHtml(nm)} (${escapeHtml(rl)})</span>
      <button type="button" data-action="remove-wrf-compare" data-key="${escapeHtml(k)}" class="text-slate-400 hover:text-threatRed font-black">✕</button>
    </span>`;
  }).join('');

  if (!state.statsCompareChamps.length) {
    wrapEl.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">Tap <strong>+</strong> on any row below or search above to compare champions.</div>`;
    return;
  }

  const combinedHist = [...(DB.statsHistory || []), ...(state.statsHistoryLocal || [])];
  const uniqHistMap = new Map();
  combinedHist.forEach(s => { if (s && s.date && s.data) uniqHistMap.set(s.date, s); });
  const histList = Array.from(uniqHistMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const useTimeMode = histList.length >= 2;

  if (subEl) {
    subEl.textContent = useTimeMode
      ? `${mObj.label} trend across ${histList.length} recorded daily snapshots (auto-recorded on daily sync).`
      : `${mObj.label} across Rank Brackets (Diamond+ → Master+ → Challenger → Legendary) • Daily history builds automatically as stats refresh.`;
  }

  const xLabels = useTimeMode
    ? histList.map(h => h.date.slice(5))
    : STATS_BRACKETS.map(b => b.label);

  const series = state.statsCompareChamps.map((k, idx) => {
    const [nm, rl] = k.split('::');
    const c = CHAMPS_BY_NAME[nm];
    const color = STATS_CHART_COLORS[idx % STATS_CHART_COLORS.length];
    const pts = [];
    if (useTimeMode) {
      histList.forEach(snap => {
        const triple = snap.data?.[nm]?.[rl];
        if (Array.isArray(triple)) pts.push(Number(triple[mObj.idx] || 0));
        else pts.push(null);
      });
    } else if (c) {
      const liveHero = state.liveRankStats?.byHeroId?.[String(c.heroId)] || null;
      STATS_BRACKETS.forEach(b => {
        const triple = (liveHero && liveHero[b.key]?.[rl]) || (c.rankStats && c.rankStats[b.key]?.[rl]);
        pts.push(Array.isArray(triple) ? Number(triple[mObj.idx] || 0) : null);
      });
    }
    return { key: k, label: `${nm} (${rl})`, color, pts };
  });

  const vals = series.flatMap(s => s.pts).filter(v => v !== null && !Number.isNaN(v));
  if (!vals.length) {
    wrapEl.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">No stat points available for selected champions.</div>`;
    return;
  }
  const rawMin = Math.min(...vals), rawMax = Math.max(...vals);
  const pad = Math.max((rawMax - rawMin) * 0.22, 1.2);
  const minV = Math.max(0, rawMin - pad), maxV = rawMax + pad, spanV = (maxV - minV) || 1;
  // Phones get a narrower drawing so the labels stay readable instead of shrinking with it
  const narrow = window.innerWidth < 640;
  const W = narrow ? 370 : 680, H = 210, ML = narrow ? 40 : 46, MR = 24, MT = 16, MB = 28;
  const plotW = W - ML - MR, plotH = H - MT - MB;
  const nPts = Math.max(2, xLabels.length);
  const xAt = i => ML + (i / (nPts - 1)) * plotW;
  const yAt = v => MT + plotH - ((v - minV) / spanV) * plotH;

  const gridHtml = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const y = MT + f * plotH, v = maxV - f * spanV;
    return `<line x1="${ML}" y1="${y.toFixed(1)}" x2="${W - MR}" y2="${y.toFixed(1)}" stroke="#1E293B" stroke-dasharray="3,3" />
      <text x="${ML - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#94A3B8" font-size="9" font-weight="700">${v.toFixed(1)}%</text>`;
  }).join('');

  const xTickHtml = xLabels.map((lbl, i) => `
    <line x1="${xAt(i).toFixed(1)}" y1="${MT}" x2="${xAt(i).toFixed(1)}" y2="${H - MB}" stroke="#1E293B" stroke-dasharray="2,4" />
    <text x="${xAt(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#94A3B8" font-size="9" font-weight="700">${escapeHtml(lbl)}</text>
  `).join('');

  const linesHtml = series.map(s => {
    const valid = s.pts.map((v, i) => ({ v, i })).filter(p => p.v !== null);
    if (!valid.length) return '';
    const d = valid.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xAt(p.i).toFixed(1)},${yAt(p.v).toFixed(1)}`).join(' ');
    const dots = valid.map(p => `<circle cx="${xAt(p.i).toFixed(1)}" cy="${yAt(p.v).toFixed(1)}" r="4" fill="${s.color}" stroke="#060B14" stroke-width="1.5"><title>${escapeHtml(s.label)} (${escapeHtml(xLabels[p.i])}): ${p.v.toFixed(2)}%</title></circle>`).join('');
    const last = valid[valid.length - 1];
    const endLbl = `<text x="${(xAt(last.i) - 5).toFixed(1)}" y="${(yAt(last.v) - 8).toFixed(1)}" text-anchor="end" fill="${s.color}" font-size="9" font-weight="800">${last.v.toFixed(1)}%</text>`;
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />${dots}${endLbl}`;
  }).join('');

  wrapEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto select-none">${gridHtml}${xTickHtml}${linesHtml}</svg>`;
}

function renderStatsTab() {
  if (!DB) return;
  const subEl = document.getElementById('wrf-stats-subtitle');
  if (subEl) {
    const dt = state.liveRankStats?.date || DB.statsDate || 'Latest';
    subEl.textContent = `Official Wild Rift CN Ranked Statistics • Patch ${DB.patch} • Updated ${dt}`;
  }
  renderStatsCompareChart();

  const bEl = document.getElementById('wrf-stats-brackets');
  if (bEl) {
    bEl.innerHTML = STATS_BRACKETS.map(b => `
      <button type="button" data-action="set-wrf-stats-bracket" data-bracket="${b.key}" class="px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${state.statsBracket === b.key ? 'bg-hexGold/20 border border-hexGold text-hexGold' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold'}">${b.label}</button>
    `).join('');
  }
  const rEl = document.getElementById('wrf-stats-roles');
  if (rEl) {
    rEl.innerHTML = ['All', ...ALL_ROLES].map(r => `
      <button type="button" data-action="set-wrf-stats-role" data-role="${r}" title="${r}" class="inline-flex items-center justify-center w-[34px] h-[32px] rounded-lg transition shrink-0 ${state.statsRole === r ? 'bg-hexCyan text-obsidian shadow-cyanGlow' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold'}">${renderLaneIcon(r, 'w-4 h-4')}</button>
    `).join('');
  }

  const headEl = document.getElementById('wrf-stats-thead');
  const bodyEl = document.getElementById('wrf-stats-tbody');
  const cols = [
    { key: 'name', label: 'Champion' },
    { key: 'role', label: 'Role' },
    { key: 'win', label: 'Win Rate' },
    { key: 'pick', label: 'Pick Rate' },
    { key: 'ban', label: 'Ban Rate' },
  ];
  headEl.innerHTML = `<tr>
    <th class="px-3 py-2.5 font-black text-slate-500">#</th>
    ${cols.map(c => {
      const act = state.statsSortCol === c.key;
      const arr = act ? (state.statsSortDir === 'desc' ? ' ▼' : ' ▲') : '';
      return `<th data-action="sort-wrf-stats" data-col="${c.key}" class="px-3 py-2.5 font-black cursor-pointer hover:text-hexGold whitespace-nowrap ${act ? 'text-hexGold' : ''}">${c.label}${arr}</th>`;
    }).join('')}
    <th class="px-3 py-2.5 text-center font-black">Compare</th>
  </tr>`;

  const q = (document.getElementById('wrf-stats-search')?.value || '').trim().toLowerCase();
  const rows = getAllStatsRows(state.statsBracket).filter(r => {
    if (state.statsRole !== 'All' && r.role !== state.statsRole) return false;
    if (q && !`${r.name} ${r.role}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const dir = state.statsSortDir === 'desc' ? -1 : 1;
  rows.sort((a, b) => {
    if (state.statsSortCol === 'name') return dir * a.name.localeCompare(b.name);
    if (state.statsSortCol === 'role') return dir * a.role.localeCompare(b.role);
    return dir * (a[state.statsSortCol] - b[state.statsSortCol]);
  });

  const cmpSet = new Set(state.statsCompareChamps);
  bodyEl.innerHTML = rows.map((r, i) => {
    const inCmp = cmpSet.has(r.key);
    const winCls = r.win >= 51 ? 'text-sustainGreen' : (r.win < 49 ? 'text-rose-400' : 'text-champagne');
    return `<tr class="hover:bg-cardLight/50 transition">
      <td class="px-3 py-2 text-slate-500 font-bold">${i + 1}</td>
      <td class="px-3 py-2">
        <button type="button" data-action="open-guide" data-champ="${escapeHtml(r.name)}" class="flex items-center gap-2 text-left hover:text-hexGold transition">
          <div class="w-8 h-8 rounded-full overflow-hidden border border-hexGold/50 bg-obsidian shrink-0">${renderChampImg(r.champ)}</div>
          <span class="font-black text-champagne">${escapeHtml(r.name)}</span>
        </button>
      </td>
      <td class="px-3 py-2"><span class="inline-flex items-center gap-1 text-slate-300 font-bold">${renderLaneIcon(r.role, 'w-3.5 h-3.5')} ${escapeHtml(r.role)}</span></td>
      <td class="px-3 py-2 font-black ${winCls}">${r.win.toFixed(2)}%</td>
      <td class="px-3 py-2 text-slate-200 font-semibold">${r.pick.toFixed(2)}%</td>
      <td class="px-3 py-2 text-amber-300 font-semibold">${r.ban.toFixed(2)}%</td>
      <td class="px-3 py-2 text-center">
        <button type="button" data-action="toggle-wrf-compare" data-key="${escapeHtml(r.key)}" class="w-7 h-7 rounded-lg border text-xs font-black transition ${inCmp ? 'bg-hexCyan text-obsidian border-hexCyan' : 'bg-obsidian border-slate-700 text-slate-300 hover:border-hexCyan'}">${inCmp ? '✓' : '+'}</button>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="7" class="p-8 text-center text-slate-400">No ranked stats match your filter.</td></tr>`;
}
