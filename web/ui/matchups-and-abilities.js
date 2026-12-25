function renderMatchupCardsGrid(champs, tone = 'strong') {
  const hoverBorder = tone === 'strong' ? 'hover:border-sustainGreen' : 'hover:border-threatRed';
  const ringBorder = tone === 'strong' ? 'border-hexGold/75' : 'border-threatRed/70';
  return `
    <div class="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-2.5">
      ${champs.map(ch => `
        <button type="button" data-action="open-guide" data-champ="${escapeHtml(ch.name)}" title="Open ${escapeHtml(ch.name)} Guide" class="rounded-2xl p-2.5 bg-obsidian/90 border border-slate-800 ${hoverBorder} transition flex flex-col items-center gap-1.5 text-center min-w-0">
          <div class="w-12 h-12 rounded-full overflow-hidden border-2 ${ringBorder} bg-cardLight shrink-0">
            ${renderChampImg(ch)}
          </div>
          <span class="text-[11px] font-bold text-champagne truncate w-full leading-tight">${escapeHtml(ch.name)}</span>
        </button>
      `).join('')}
    </div>`;
}

function renderStrongWeakMatchupsSection(c, modalLane) {
  const { strong, weak } = getChampMatchups(c, modalLane);
  if (!strong.length && !weak.length) return '';
  return `
    <div class="space-y-4">
      ${strong.length ? `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-black text-champagne flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-sustainGreen"></span>
              <span>Strong against</span>
            </h3>
            <span class="text-[10px] font-semibold text-slate-400">Tap champion to inspect</span>
          </div>
          ${renderMatchupCardsGrid(strong, 'strong')}
        </div>
      ` : ''}

      ${weak.length ? `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-black text-champagne flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-threatRed"></span>
              <span>Weak against</span>
            </h3>
            <span class="text-[10px] font-semibold text-slate-400">Hard Counters • Patch ${escapeHtml(DB.patch)}</span>
          </div>
          ${renderMatchupCardsGrid(weak, 'weak')}
        </div>
      ` : ''}
    </div>`;
}

function buildAbilitiesInnerHtml(champObj, meta, selectedKey = 'Q') {
  const isDdUnavail = DD_UNAVAILABLE_CHAMPS.has(champObj.name);
  const keys = [
    { key: 'P', prop: 'passive', label: 'Passive' },
    { key: 'Q', prop: 'Q',       label: '1st • Q' },
    { key: 'W', prop: 'W',       label: '2nd • W' },
    { key: 'E', prop: 'E',       label: '3rd • E' },
    { key: 'R', prop: 'R',       label: 'Ult • R' }
  ];
  const activeDef = keys.find(k => k.key === selectedKey) || keys[1];

  if (isDdUnavail) {
    return `
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-black text-champagne">Abilities</h3>
          <span class="text-[10px] font-bold text-hexGold">Wild Rift Exclusive</span>
        </div>
        <div class="rounded-2xl p-4 bg-obsidian/90 border border-hexGold/30 text-xs text-slate-300 leading-relaxed">
          <strong>${escapeHtml(champObj.name)}</strong> is a Wild Rift-exclusive champion — English ability text is not published on Riot's DDragon CDN yet.
        </div>
      </div>`;
  }

  const activeObj = meta ? meta[activeDef.prop] : null;
  const hourglassSvg = '<svg viewBox="0 0 24 24" class="w-4 h-4 text-indigo-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2h14"/><path d="M5 22h14"/><path d="M6 2v4a6 6 0 0 0 6 6 6 6 0 0 0 6-6V2"/><path d="M6 22v-4a6 6 0 0 1 6-6 6 6 0 0 1 6 6v4"/></svg>';
  const dropSvg = '<svg viewBox="0 0 24 24" class="w-4 h-4 text-sky-400 shrink-0" fill="currentColor"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>';

  return `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-black text-champagne">Abilities</h3>
        <span class="text-[10px] font-semibold text-slate-400">Tap icon to view • DDragon Ref</span>
      </div>

      <div class="grid grid-cols-5 gap-2 sm:gap-3 max-w-md">
        ${keys.map(k => {
          const entry = meta ? meta[k.prop] : null;
          const isSel = k.key === activeDef.key;
          return `
            <button type="button" data-action="select-modal-ability" data-ability-key="${k.key}" title="${escapeHtml(entry?.name || k.label)}" class="relative aspect-square rounded-xl overflow-hidden border-2 transition ${isSel ? 'border-hexGold ring-2 ring-hexGold/45 shadow-goldGlow opacity-100 scale-[1.03]' : 'border-slate-700/80 opacity-65 hover:opacity-100 hover:border-hexCyan'} bg-obsidian flex items-center justify-center">
              ${entry && entry.icon
                ? `<img src="${escapeHtml(entry.icon)}" alt="${escapeHtml(entry.name || k.key)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`
                : `<span class="text-sm font-black text-hexCyan">${k.key}</span>`}
              <span class="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-obsidian/90 text-[9px] font-black leading-none ${isSel ? 'text-hexGold' : 'text-slate-300'}">${k.key}</span>
            </button>`;
        }).join('')}
      </div>

      <div class="rounded-2xl p-4 bg-obsidian/95 border border-hexGold/30 space-y-2.5">
        ${activeObj ? `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-sm sm:text-base font-black uppercase tracking-wide text-champagne">${escapeHtml(activeObj.name || activeDef.label)}</div>
            <span class="px-2 py-0.5 rounded-md bg-hexGold/15 border border-hexGold/45 text-hexGold text-[10px] font-black uppercase">${escapeHtml(activeDef.label)}</span>
          </div>
          ${activeDef.key !== 'P' ? `
            <div class="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-300">
              <span class="inline-flex items-center gap-1.5">${hourglassSvg}<span>${escapeHtml(activeObj.cd || '—')}</span></span>
              <span class="inline-flex items-center gap-1.5">${dropSvg}<span>${activeObj.cost ? escapeHtml(activeObj.cost + (activeObj.costType && activeObj.costType !== 'No Cost' ? ' ' + activeObj.costType : '')) : 'No Cost'}</span></span>
            </div>
          ` : `
            <div class="text-[11px] font-bold text-hexCyan uppercase tracking-wider">Innate Passive</div>
          `}
          <p class="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">${escapeHtml(activeObj.desc || 'Description unavailable.')}</p>
        ` : `
          <div class="text-xs text-slate-400 font-semibold py-2">Loading ${escapeHtml(champObj.name)} abilities from DDragon...</div>
        `}
      </div>
    </div>`;
}

function renderGuideAbilitiesSection(c) {
  const isDdUnavail = DD_UNAVAILABLE_CHAMPS.has(c.name);
  const cached = (!isDdUnavail && SKILL_DATA_CACHE[c.ddragonId] && SKILL_DATA_CACHE[c.ddragonId].Q && typeof SKILL_DATA_CACHE[c.ddragonId].Q.desc === 'string')
    ? SKILL_DATA_CACHE[c.ddragonId]
    : null;
  if (!cached && !isDdUnavail) {
    fetchChampSkillMeta(c).then(loaded => {
      if (!loaded) return;
      if (!state.activeModalChamp || state.activeModalChamp.name !== c.name) return;
      const box = document.getElementById('guide-abilities-box');
      if (box) box.innerHTML = buildAbilitiesInnerHtml(c, loaded, state.activeModalAbility || 'Q');
    });
  }
  return `<div id="guide-abilities-box">${buildAbilitiesInnerHtml(c, cached, state.activeModalAbility || 'Q')}</div>`;
}

function triggerLiveRankStatsSync(silent = false) {
  if (window.AndroidBridge && typeof window.AndroidBridge.syncLiveRankStats === 'function') {
    if (!silent) showToast('Refreshing live Win / Play / Ban rates...', 2000);
    window.AndroidBridge.syncLiveRankStats(Boolean(silent));
  } else if (!silent) {
    showToast('Live Win/Play/Ban auto-sync runs inside the Android APK.', 2400);
  }
}

function silentDailyRankStatsCheck(force = false) {
  if (IS_OVERLAY_MODE) return;
  if (!window.AndroidBridge || typeof window.AndroidBridge.syncLiveRankStats !== 'function') return;
  try {
    const last = Number(localStorage.getItem('wrf_live_ranks_last_check') || '0');
    if (!force && Date.now() - last < 30 * 60 * 1000) return;
    localStorage.setItem('wrf_live_ranks_last_check', String(Date.now()));
    window.AndroidBridge.syncLiveRankStats(true);
  } catch (_) {}
}
