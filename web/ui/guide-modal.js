// =======================================================================
// 5. CHAMPION GUIDE DETAIL MODAL (FIXED NO-CLIP + 7 COUNTER SWAPS)
// =======================================================================
function openGuideModal(champName) {
  const c = CHAMPS_BY_NAME[champName];
  if (!c) return;
  state.activeModalChamp = c;
  state.activeModalRole = (state.laneFilter && state.laneFilter !== 'All' && state.laneFilter !== 'Favorites' && c.lanes.includes(state.laneFilter) && state.laneFilter !== c.lanes[0])
    ? state.laneFilter
    : 'primary';
  state.activeModalSwap = 'base';
  state.activeModalAbility = 'Q';
  const guideModalEl = document.getElementById('guide-modal');
  guideModalEl.classList.remove('modal-quiet');
  renderGuideModal();
  // Re-renders while the sheet is open must not replay the rating ring animation
  clearTimeout(guideModalEl._quietTimer);
  guideModalEl._quietTimer = setTimeout(() => guideModalEl.classList.add('modal-quiet'), 1300);
  // Avoid transforming a long hardware-accelerated WebView scroll sheet.
  // A stale composited tile can otherwise show as a blank block after scrolling.
  clearTimeout(guideModalEl._closeTimer);
  guideModalEl.classList.remove('hidden','modal-backdrop-closing','modal-backdrop-open');
  document.body.style.overflow = 'hidden';
  if (typeof Motion !== 'undefined') Motion.guideOpen();
  // Instant background refresh of official WildRiftFire Base Build (rate-limited 5m/champ; never touches Custom 1/2/3!)
  if (!IS_OVERLAY_MODE && state.autoSync && c.slug) {
    const lastKey = `wrf_guide_sync_${c.slug}`;
    const lastTs = Number(localStorage.getItem(lastKey) || '0');
    if (Date.now() - lastTs > 5 * 60 * 1000) {
      triggerChampionGuideLiveSync(c, true);
    }
  }
}

function closeGuideModal() {
  if (typeof Motion !== 'undefined') Motion.guideClose();
  const modal = document.getElementById('guide-modal');
  clearTimeout(modal._closeTimer);
  clearTimeout(modal._quietTimer);
  modal.classList.add('hidden');
  modal.classList.remove('modal-backdrop-closing','modal-backdrop-open');
  document.body.style.overflow = '';
}

function renderGuideModal() {
  const c = state.activeModalChamp;
  if (!c) return;
  const roleKey = state.activeModalRole || 'primary';
  const modalLane = roleKey === 'primary' ? (c.lanes[0] || '') : roleKey;
  const mode = state.activeModalSwap;
  const res = previewCounterBuild(c, mode, roleKey);
  const b = res.activeBuildObj;
  // Check the underlying lane build even if a custom slot currently changes its class.
  const canPersonalize = modalLane === 'Dragon' &&
    profileEligible(c, getBaseBuild(c, roleKey, modalLane), modalLane, { enabled: true });
  const baseActive = b.loadoutMode === 'base';
  const onHitActive = b.loadoutMode === 'onhit';
  const canOnHit = canUseOnHitLane(c, modalLane);
  const extraLanes = (c.lanes || []).slice(1);
  const altKeys = Array.from(new Set([...(c.altBuilds ? Object.keys(c.altBuilds) : []), ...extraLanes])).filter(k => k !== c.lanes[0]);
  const wrfUrl = `https://www.wildriftfire.com/guide/${c.slug}`;
  const splashUrl = DD_UNAVAILABLE_CHAMPS.has(c.name) ? '' : `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.ddragonId}_0.jpg`;

  const rankInfo = resolveChampRankStats(c, modalLane, state.activeStatsTier || '1');
  const hasWin = rankInfo && rankInfo.win !== null;
  const winClr = !hasWin ? 'text-slate-400' : (rankInfo.win >= 51 ? 'text-sustainGreen' : (rankInfo.win < 49 ? 'text-rose-300' : 'text-champagne'));
  const banClr = (hasWin && rankInfo.ban >= 15) ? 'text-amber-300' : 'text-champagne';
  const classLabel = Array.isArray(c.classes) && c.classes.length ? c.classes.join(' • ').toUpperCase() : '';
  const modalLaneTier = (c.tierByLane && c.tierByLane[modalLane]) ? c.tierByLane[modalLane] : c.tier;
  const nextLaneRole = (() => {
    if (!c.lanes || c.lanes.length <= 1) return null;
    const idx = c.lanes.indexOf(modalLane);
    const nextLn = c.lanes[(idx + 1) % c.lanes.length];
    return nextLn === c.lanes[0] ? 'primary' : nextLn;
  })();

  const panel = document.getElementById('guide-modal-panel');
  const prevModalScroll = document.getElementById('guide-modal-scroll')?.scrollTop || 0;
  panel.innerHTML = `
    <div class="shrink-0 bg-card px-4 py-3 border-b border-hexGold/35 flex items-center justify-between gap-3">
      <button type="button" data-action="close-guide" style="min-height: 44px; padding: 0 16px;" class="rounded-xl bg-obsidian border border-hexGold/55 hover:border-hexCyan text-xs sm:text-sm font-black text-champagne hover:text-hexCyan flex items-center gap-1.5 transition shrink-0">
        ← Back
      </button>
      <div class="text-xs sm:text-sm font-black text-champagne truncate">
        ${escapeHtml(c.name)} <span class="text-hexCyan">• Patch ${escapeHtml(DB.patch)}</span>
      </div>
      <button type="button" data-action="close-guide" style="width: 44px; height: 44px;" class="rounded-xl bg-obsidian border border-slate-700 hover:border-threatRed hover:bg-threatRed/20 text-champagne font-black text-base flex items-center justify-center transition shrink-0">✕</button>
    </div>

    <div id="guide-modal-scroll" class="flex-1 overflow-y-auto overscroll-contain">
      <div class="champ-hero-stage relative shrink-0 p-5 sm:p-6 border-b border-hexGold/35 overflow-hidden flex flex-col justify-end gap-4">
        <div class="hero-icon-art" aria-hidden="true">${renderChampImg(c)}</div>
        ${splashUrl ? `<img src="${escapeHtml(splashUrl)}" alt="" data-is-splash="1" referrerpolicy="no-referrer" class="champ-hero-splash absolute inset-0 w-full h-full object-cover object-top pointer-events-none" />` : ''}
        <div class="hero-shade"></div>
        <span class="hero-corner hero-corner-tl"></span>
        <span class="hero-corner hero-corner-tr"></span>
        <span class="hero-corner hero-corner-bl"></span>
        <span class="hero-corner hero-corner-br"></span>

        <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4">
          <div class="flex items-center gap-4 min-w-0">
            <div class="relative hero-portrait-aura w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-2xl overflow-hidden border-2 border-hexGold bg-obsidian shrink-0 ring-2 ring-hexCyan/40">
              ${renderChampImg(c)}
              <span class="absolute top-0 right-0 px-1.5 py-0.5 rounded-bl-lg text-[9px] font-black leading-none bg-hexGold text-obsidian">${escapeHtml(modalLaneTier)}</span>
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-hex-display text-xl sm:text-2xl font-black text-champagne tracking-wide">${escapeHtml(c.name)}</h2>
                <div class="inline-flex items-center gap-1.5">
                  ${c.lanes.map(ln => {
                    const isCur = modalLane === ln;
                    const targetKey = ln === c.lanes[0] ? 'primary' : ln;
                    return `<button type="button" data-action="set-modal-role" data-role="${escapeHtml(targetKey)}" title="${escapeHtml(ln)} Lane" class="lane-medallion ${isCur ? 'lane-medallion-active' : ''} w-7 h-7">${renderLaneIcon(ln, 'w-4 h-4')}</button>`;
                  }).join('')}
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${tierBadgeClass(modalLaneTier)}">${escapeHtml(res.effectiveArchetype || c.archetype)}</span>
              </div>
              ${c.title ? `<div class="text-xs font-semibold text-slate-300 mt-0.5 truncate">${escapeHtml(c.title)}</div>` : ''}
              <div class="flex flex-wrap items-center gap-2 mt-1">
                ${classLabel ? `<span class="text-[10px] font-extrabold tracking-widest uppercase italic text-hexGold">${escapeHtml(classLabel)}</span>` : ''}
                <span class="text-[10px] text-slate-400">•</span>
                <span class="text-[11px] text-hexCyan font-bold">${escapeHtml(b.source)}</span>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" data-action="toggle-favorite" data-champ="${escapeHtml(c.name)}" class="min-h-[40px] px-3 py-2 rounded-xl border text-xs font-black transition ${state.favorites.has(c.name) ? 'bg-hexGold/20 border-hexGold text-hexGold shadow-goldGlow' : 'bg-obsidian/95 border-slate-700 text-slate-300 hover:border-hexGold'}">
              ${state.favorites.has(c.name) ? '★ In My Pool' : '☆ Add to Pool'}
            </button>
            <button type="button" data-action="open-build-editor" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-slot="${b.isCustom ? escapeHtml(b.activeSlot) : '1'}" class="min-h-[40px] px-3 py-2 rounded-xl border text-xs font-black transition ${b.isCustom ? 'bg-hexGold/20 border-hexGold text-hexGold shadow-goldGlow' : 'bg-obsidian/95 border-hexGold/55 text-hexGold hover:border-hexCyan hover:text-hexCyan'}">
              ${b.isCustom ? `✎ Edit ${escapeHtml(b.activeSlotLabel)}` : '✎ + Custom Build'}
            </button>
            <button type="button" data-action="pin-modal-hud" class="btn-hex-shimmer min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-hexCyan to-teal-400 text-obsidian font-black text-xs hover:brightness-110 transition shadow-cyanGlow">
              📌 Pin to Floating HUD
            </button>
            <button type="button" data-action="open-wrf" data-url="${wrfUrl}" data-label="${escapeHtml(c.name)}" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-obsidian/95 border border-hexGold/60 text-hexGold hover:text-champagne hover:border-hexCyan font-extrabold text-xs transition">
              WildRiftFire ↗
            </button>
          </div>
        </div>

        <!-- 4-Column Live Win / Play / Ban Rate & Role Strip -->
        <div class="relative z-10 rounded-2xl bg-obsidian/80 backdrop-blur-sm border border-hexGold/30 px-3 py-3 space-y-2.5">
          <div class="grid grid-cols-4 gap-2 text-center">
            <div class="flex flex-col items-center">
              <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400">Win rate</span>
              <span class="text-sm sm:text-base font-black ${winClr} tabular-nums mt-0.5">${hasWin ? `${rankInfo.win.toFixed(2)}%` : '—'}</span>
            </div>
            <div class="flex flex-col items-center">
              <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400">Play rate</span>
              <span class="text-sm sm:text-base font-black text-champagne tabular-nums mt-0.5">${hasWin ? `${rankInfo.play.toFixed(2)}%` : '—'}</span>
            </div>
            <div class="flex flex-col items-center">
              <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400">Ban rate</span>
              <span class="text-sm sm:text-base font-black ${banClr} tabular-nums mt-0.5">${hasWin ? `${rankInfo.ban.toFixed(2)}%` : '—'}</span>
            </div>
            ${nextLaneRole ? `
              <button type="button" data-action="set-modal-role" data-role="${escapeHtml(nextLaneRole)}" title="Tap to switch lane" class="flex flex-col items-center justify-center rounded-xl hover:bg-hexCyan/10 transition px-1">
                <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400">Role ▾</span>
                <span class="text-sm sm:text-base font-black text-hexCyan mt-0.5 flex items-center gap-1">${escapeHtml(modalLane)}</span>
              </button>
            ` : `
              <div class="flex flex-col items-center">
                <span class="text-[10px] sm:text-[11px] font-semibold text-slate-400">Role</span>
                <span class="text-sm sm:text-base font-black text-hexCyan mt-0.5">${escapeHtml(modalLane)}</span>
              </div>
            `}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-800/80">
            <div class="flex flex-wrap items-center gap-1">
              ${STATS_TIERS.map(t => {
                const active = (state.activeStatsTier || '1') === t.id;
                return `<button type="button" data-action="set-stats-tier" data-tier="${t.id}" class="px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition ${active ? 'bg-hexGold text-obsidian border-hexGold' : 'bg-card/80 border-slate-700/80 text-slate-300 hover:border-hexGold'}">${escapeHtml(t.short)}</button>`;
              }).join('')}
            </div>
            <div class="flex items-center gap-1.5">
              ${(rankInfo && (rankInfo.isFallbackTier || rankInfo.isFallbackLane) && hasWin)
                ? `<span class="text-[9px] font-bold text-amber-300">Showing ${escapeHtml(rankInfo.tierLabel)}${rankInfo.isFallbackLane ? ` • ${escapeHtml(rankInfo.lane)}` : ''}</span>`
                : ''}
              ${rankInfo?.date ? `<span class="text-[9px] font-semibold text-slate-400">${rankInfo.isLive ? '● Live' : 'CN'} ${escapeHtml(rankInfo.date)}</span>` : ''}
              <button type="button" data-action="refresh-live-ranks" title="Refresh live Win / Play / Ban rates" class="px-1.5 py-0.5 rounded-lg bg-card border border-hexCyan/45 hover:border-hexGold text-hexCyan text-[10px] font-black transition">↻</button>
            </div>
          </div>
        </div>
      </div>

      <div class="p-5 sm:p-6 space-y-5">
        ${renderHeroStatsAndRatingsSection(c)}
        ${altKeys.length ? `
          <div class="flex flex-wrap items-center gap-2 pb-1">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold mr-1">WRF Role Build:</span>
            <button type="button" data-action="set-modal-role" data-role="primary" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${roleKey === 'primary' ? 'bg-hexGold text-obsidian shadow-goldGlow' : 'bg-obsidian border border-hexGold/40 text-champagne hover:border-hexCyan'}">
              ${renderLaneIcon(c.lanes[0] || 'All', 'w-3.5 h-3.5')}<span>${escapeHtml(c.lanes[0] || 'Main')} (Main)</span>
            </button>
            ${altKeys.map(ak => `
              <button type="button" data-action="set-modal-role" data-role="${escapeHtml(ak)}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${roleKey === ak ? 'bg-hexGold text-obsidian shadow-goldGlow' : 'bg-obsidian border border-hexGold/40 text-champagne hover:border-hexCyan'}">
                ${renderLaneIcon(ak, 'w-3.5 h-3.5')}<span>${escapeHtml(ak)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
        <!-- Sustain & Patch Note -->
        <div class="rounded-xl p-4 bg-sustainGreen/10 border border-sustainGreen/45 flex items-start gap-3">
          <div class="w-9 h-9 rounded-xl bg-sustainGreen/20 border border-sustainGreen/50 flex items-center justify-center text-sustainGreen font-black text-base shrink-0">♥</div>
          <div>
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-sustainGreen">Sustain / Utility &amp; Active Setup</div>
            <div class="text-xs sm:text-sm font-bold text-champagne mt-0.5 leading-relaxed">${escapeHtml(res.sustainText)}</div>
            ${b.bootNote ? `<div class="text-[11px] text-amber-300 font-bold mt-1">★ ${escapeHtml(b.bootNote)}</div>` : ''}
          </div>
        </div>

        <!-- ACTIVE BUILD LOADOUT SELECTOR: Official WildRiftFire Base + 3 Custom Build Slots (Used in Draft!) -->
        <div class="rounded-2xl p-3.5 bg-obsidian/90 border border-hexGold/40 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="text-[11px] font-black uppercase tracking-wider text-hexGold">⚡ Active Loadout (Used in Draft Coach &amp; HUD)</div>
              <div class="text-[10px] text-slate-400">${canPersonalize ? 'Your choice is saved for this champion and lane. Player preferences are shared.' : canOnHit ? 'Choose Base, On-Hit or a saved custom build for this lane.' : 'Choose the synced base build or one of three custom slots.'}</div>
            </div>
            <button type="button" data-action="sync-champ-guide-live" data-champ="${escapeHtml(c.name)}" class="px-2.5 py-1 rounded-lg bg-card border border-hexCyan/50 hover:bg-hexCyan hover:text-obsidian text-[10px] font-black text-hexCyan transition shrink-0">↻ Sync WRF Base</button>
          </div>
          <div data-guide-loadouts class="grid grid-cols-2 ${canPersonalize || canOnHit ? 'lg:grid-cols-5' : 'sm:grid-cols-4'} gap-2">
            <button type="button" data-action="set-loadout-mode" data-guide-base="${canPersonalize}" aria-pressed="${baseActive}" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-mode="base" class="min-w-0 p-2.5 rounded-xl border text-left transition flex flex-col justify-between gap-1 ${baseActive ? 'bg-hexGold/20 border-hexGold text-hexGold ring-1 ring-hexGold/60 shadow-goldGlow' : 'bg-card/85 border-slate-700/80 text-slate-300 hover:border-hexGold'}">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-black truncate">🔥 Base ${escapeHtml(DB.patch)}</span>
                ${baseActive ? '<span class="px-1.5 py-0.5 rounded bg-hexGold text-obsidian text-[8px] font-black uppercase shrink-0">ACTIVE</span>' : ''}
              </div>
              <span class="text-[9px] text-slate-400 truncate">WildRiftFire Auto-Sync</span>
            </button>
            ${canPersonalize ? `<button type="button" data-action="enable-adc-playstyle" aria-pressed="${Boolean(res.playstyle)}"
              class="min-w-0 p-2.5 rounded-xl border text-left transition flex flex-col justify-between gap-1 ${res.playstyle ? 'bg-hexCyan/15 border-hexCyan text-hexCyan shadow-cyanGlow' : 'bg-card/85 border-slate-700/80 text-slate-300 hover:border-hexCyan'}">
              <span class="text-[11px] font-black">⚡ Personalized</span>
              <span class="text-[9px] ${res.playstyle ? 'text-hexCyan' : 'text-slate-400'}">${res.playstyle ? '✓ ACTIVE' : 'Use player preferences'}</span>
            </button>` : ''}
            ${canOnHit ? `<button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-mode="onhit" aria-pressed="${onHitActive}" class="min-w-0 p-2.5 rounded-xl border text-left flex flex-col gap-1 ${onHitActive ? 'bg-hexCyan/15 border-hexCyan text-hexCyan' : 'bg-card border-slate-700 text-slate-300'}"><span class="text-[11px] font-black">⚔ On-Hit</span><span class="text-[9px]">${onHitActive ? '✓ ACTIVE · 4 fixed + 1 flex' : '4 fixed core + 1 flex'}</span></button>` : ''}
            ${CUSTOM_SLOT_IDS.map(sid => {
              const slotData = (b.customSlots || {})[sid] || null;
              const unavailable = !slotData && Boolean(normalizeCustomEntry(state.customBuilds[getCustomBuildKey(c.name,modalLane)]).slots[sid]);
              const isPicked = b.isCustom && b.activeSlot === sid;
              const sName = slotData ? (slotData.name || `Custom ${sid}`) : `Custom ${sid}`;
              if (slotData) {
                return `<div class="rounded-xl border transition flex items-stretch overflow-hidden ${isPicked ? 'bg-hexCyan/15 border-hexCyan ring-1 ring-hexCyan/60 shadow-cyanGlow' : 'bg-card/85 border-slate-700/80 hover:border-hexCyan'}">
                  <button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-mode="${sid}" aria-pressed="${isPicked}" class="flex-1 min-w-0 p-2.5 text-left flex flex-col justify-between gap-1">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-[11px] font-black truncate ${isPicked ? 'text-hexCyan' : 'text-champagne'}">★ ${escapeHtml(sName)}</span>
                      ${isPicked ? '<span class="px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[7px] font-black uppercase shrink-0">ACTIVE</span>' : ''}
                    </div>
                    <span class="text-[9px] text-slate-400 truncate">${escapeHtml(slotData.core[0] || '')}</span>
                  </button>
                  <button type="button" data-action="open-build-editor" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-slot="${sid}" title="Edit ${escapeHtml(sName)}" class="px-2.5 bg-obsidian/70 border-l border-slate-800 hover:bg-hexGold hover:text-obsidian text-hexGold text-xs font-black transition shrink-0">✎</button>
                </div>`;
              }
              return `<button type="button" data-action="open-build-editor" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(modalLane)}" data-slot="${sid}" class="p-2.5 rounded-xl border border-dashed border-slate-700 bg-card/40 hover:border-hexCyan hover:bg-hexCyan/10 text-left transition flex flex-col justify-between gap-1">
                <span class="text-[11px] font-extrabold text-slate-300">${unavailable ? '⚠ Repair Custom ' : '+ Custom '}${sid}</span>
                <span class="text-[9px] text-slate-500">${unavailable ? 'Unavailable items · saved record kept' : 'Tap to create slot'}</span>
              </button>`;
            }).join('')}
          </div>
        </div>

        <!-- 7 Live Situational Counter Toggles -->
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-hexCyan">Live 7-Mode Class Counter Swaps</h3>
            <span class="text-[11px] font-semibold text-hexGold">${escapeHtml(res.summary)}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${SWAP_MODES.map(m => {
              const active = mode === m.id;
              const pillLabel = m.id === 'base'
                ? (onHitActive ? 'On-Hit · 4 Fixed + 1 Flex · Alacrity locked' : res.playstyle ? 'Personalized' : b.isCustom ? `★ ${b.activeSlotLabel}` : `Base ${DB.patch} (WRF)`)
                : m.label;
              const cls = active
                ? (m.id === 'sustain' ? 'bg-sustainGreen text-obsidian font-black' : 'bg-hexCyan text-obsidian font-black shadow-cyanGlow')
                : 'bg-obsidian border border-hexGold/40 text-champagne hover:border-hexCyan';
              return `<button type="button" data-action="set-modal-swap" data-swap="${m.id}" class="px-3 py-2 rounded-xl text-xs font-bold transition ${cls}">${escapeHtml(pillLabel)}</button>`;
            }).join('')}
          </div>
        </div>

        ${res.playstyle ? renderAdcPlaystylePanel(res, modalLane, 'guide') : ''}
        <!-- 6-Slot Clickable Build -->
        <div>
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-hexGold">6-Slot Build Order (Tap any item for full stats)</h3>
          </div>
          ${onHitActive && res.items[4]?.reason ? `<p data-onhit-flex-reason class="text-[11px] text-slate-300 mb-3">${escapeHtml(res.items[4].reason)}</p>` : ''}
          <div data-guide-items class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            ${res.items.map((s, idx) => {
              const itMeta = ITEMS_BY_NAME[getShopItemName(s.item)];
              return `
                <button type="button" data-action="inspect-item" data-item="${escapeHtml(s.item)}" class="rounded-xl p-3 bg-obsidian/90 border ${s.swapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80 hover:border-hexGold'} flex flex-col items-center text-center gap-2 relative transition">
                  <span class="absolute top-2 left-2 text-[10px] font-black ${s.swapped ? 'text-hexCyan' : 'text-slate-500'}">#${idx + 1}</span>
                  ${s.swapped ? '<span class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-hexCyan text-obsidian text-[8px] font-black uppercase">SWAP</span>' : (itMeta ? `<span class="absolute top-2 right-2 text-[9px] font-bold text-hexGold">${itMeta.cost}g</span>` : '')}
                  <div class="w-12 h-12 mt-3 rounded-xl overflow-hidden border-2 ${s.swapped ? 'border-hexCyan' : 'border-hexGold/55'} bg-cardLight shrink-0">
                    ${renderItemImg(getShopItemName(s.item))}
                  </div>
                  <div class="text-xs font-extrabold text-champagne leading-snug">${escapeHtml(getShopItemName(s.item))}</div>
                  ${getWrfItemPurchasePath(s.item) ? `<div class="text-[9px] text-hexCyan leading-tight">→ ${escapeHtml(getWrfItemPurchasePath(s.item).upgraded)}</div>` : ''}
                  ${itemWhy(s.why)}
                </button>`;
            }).join('')}

            <button type="button" data-action="inspect-item" data-item="${escapeHtml(res.bootT3)}" class="rounded-xl p-3 bg-obsidian/90 border ${res.bootSwapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80 hover:border-hexGold'} flex flex-col items-center text-center gap-2 relative transition">
              <span class="absolute top-2 left-2 text-[10px] font-black ${res.bootSwapped ? 'text-hexCyan' : 'text-hexGold'}">T2</span>
              ${res.bootSwapped ? '<span class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-hexCyan text-obsidian text-[8px] font-black uppercase">SWAP</span>' : ''}
              <div class="w-12 h-12 mt-3 rounded-xl overflow-hidden border-2 ${res.bootSwapped ? 'border-hexCyan' : 'border-hexGold/55'} bg-cardLight shrink-0">
                ${renderItemImg(getShopItemName(res.bootT3))}
              </div>
              <div class="text-xs font-extrabold ${res.bootSwapped ? 'text-hexCyan' : 'text-champagne'} leading-snug">${escapeHtml(getShopItemName(res.bootT3))}</div>
              <div class="text-[10px] text-slate-400 leading-tight">10:00+ → ${escapeHtml(res.bootT3)}</div>
              ${itemWhy(res.bootWhy)}
            </button>
          </div>
        </div>

        <!-- Visual Runes + Summoner Spells (WildRiftFire Circular Style) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <!-- Visual Rune Page -->
          <div data-guide-runes class="lg:col-span-7 rounded-xl p-4 bg-obsidian/90 border ${res.runeSwapped ? 'border-hexCyan swap-pulse' : 'border-hexGold/35'} space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">Patch ${escapeHtml(DB.patch)} Rune Page <span class="text-slate-400 font-semibold normal-case">(Tap to inspect)</span></div>
              ${res.runeSwapped ? `<span class="px-2 py-0.5 rounded bg-hexCyan text-obsidian text-[9px] font-black uppercase">${escapeHtml(res.runeSwapLabel)}</span>` : ''}
            </div>
            <div class="flex flex-wrap items-start justify-around sm:justify-between gap-2.5 pt-1">
              ${renderRuneCircleTile(res.keystone, { isKeystone: true, swapped: res.keystoneDecision?.swapped, oldRune: res.keystoneDecision?.oldRune, reason: res.keystoneDecision?.reason })}
              ${res.primaryRunesObj.map(ro => renderRuneCircleTile(ro.name, { swapped: ro.swapped, oldRune: ro.orig, reason: ro.reason })).join('')}
              ${renderRuneCircleTile(res.secondaryRuneObj.name, { swapped: res.secondaryRuneObj.swapped, oldRune: res.secondaryRuneObj.orig, reason: res.secondaryRuneObj.reason })}
            </div>
            ${res.runeSwaps.length ? `
              <div class="pt-2 border-t border-slate-800/90 space-y-1">
                ${res.runeSwaps.map(sw => `<div class="text-[11px] text-hexCyan font-semibold">⚡ Swapped <span class="text-slate-400 line-through">${escapeHtml(sw.oldRune)}</span> → <strong>${escapeHtml(sw.newRune)}</strong> — <span class="text-slate-300 font-normal">${escapeHtml(sw.reason)}</span></div>`).join('')}
              </div>` : ''}
          </div>

          <!-- Summoner Spells, Boots Upgrade, Skills & Matchups -->
          <div class="lg:col-span-5 rounded-xl p-4 bg-obsidian/90 border ${res.spellSwapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80'} space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-hexCyan">Spells, Boots &amp; Skills</div>
              ${res.spellSwapped ? '<span class="px-2 py-0.5 rounded bg-hexCyan text-obsidian text-[9px] font-black uppercase">SPELL SWAP</span>' : ''}
            </div>
            <div class="flex items-start justify-between gap-3 flex-wrap">
              <div class="flex items-start gap-3">
                ${res.spellsObj.map(sp => renderSpellCircleTile(sp.name, { swapped: sp.swapped, oldSpell: sp.orig, reason: sp.reason })).join('')}
              </div>
              <div class="flex items-center gap-2 bg-card/70 px-2.5 py-2 rounded-xl border border-hexCyan/30">
                <button type="button" data-action="inspect-item" data-item="${escapeHtml(res.bootT2)}" class="w-9 h-9 rounded-lg overflow-hidden border border-slate-500 bg-cardLight shrink-0" title="${escapeHtml(res.bootT2)}">${renderItemImg(res.bootT2)}</button>
                <span class="text-hexCyan font-black text-xs">→</span>
                <button type="button" data-action="inspect-item" data-item="${escapeHtml(res.bootT3)}" class="w-9 h-9 rounded-lg overflow-hidden border border-hexGold bg-cardLight shrink-0" title="${escapeHtml(getShopItemHint(res.bootT3) || res.bootT3)}">${renderItemImg(getShopItemName(res.bootT3))}</button>
              </div>
            </div>
            ${getCounteredBy(c, modalLane).length ? `
              <div class="pt-2 border-t border-slate-800/90 text-[11px] text-rose-300">
                Hard Counters (${escapeHtml(DB.patch)}): <strong>${escapeHtml(getCounteredBy(c, modalLane).join(', '))}</strong>
              </div>` : ''}
          </div>
        </div>

        <!-- Visual WildRiftFire 1-15 Skill Order Matrix & Quick Skill Order -->
        ${renderSkillOrderCard(c, b.skillOrder, { compact: false, containerId: 'guide-skill-matrix' })}

        <!-- Situational Rune Swaps (WildRiftFire Style — Tap any to apply Counter Mode) -->
        ${(() => {
          const sitCards = computeSituationalRuneCards(c, roleKey);
          if (!sitCards.length) return '';
          return `
            <div class="rounded-xl p-4 bg-obsidian/90 border border-indigo-400/35 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300">${escapeHtml(c.name)}'s Situational Runes</div>
                <span class="text-[10px] text-slate-400">Tap any matchup to preview full Counter Build</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                ${sitCards.map(sc => `
                  <button type="button" data-action="set-modal-swap" data-swap="${sc.mode}" class="p-3 rounded-xl bg-card/80 border ${mode === sc.mode ? 'border-hexCyan shadow-cyanGlow' : 'border-slate-700/80 hover:border-indigo-400/70'} flex flex-col items-center gap-2 transition text-center">
                    <span class="px-2.5 py-0.5 rounded-lg border text-[10px] font-extrabold ${sc.badge}">${escapeHtml(sc.label)}</span>
                    <div class="flex items-center justify-center gap-2">
                      <div class="flex flex-col items-center gap-0.5 w-16">
                        <div class="w-9 h-9 rounded-full overflow-hidden border-2 ${(TREE_RING_STYLES[RUNE_ICON_MAP[sc.oldRune]?.tree] || TREE_RING_STYLES.Keystone).ring} bg-obsidian">${renderRuneImg(sc.oldRune)}</div>
                        <span class="text-[9px] text-slate-400 font-semibold leading-tight truncate w-full">${escapeHtml(sc.oldRune)}</span>
                      </div>
                      <span class="w-5 h-5 rounded-full bg-indigo-500/30 border border-indigo-400/60 text-indigo-200 flex items-center justify-center text-[10px] font-black shrink-0">›</span>
                      <div class="flex flex-col items-center gap-0.5 w-16">
                        <div class="w-11 h-11 rounded-full overflow-hidden border-2 border-hexCyan shadow-cyanGlow bg-obsidian">${renderRuneImg(sc.newRune)}</div>
                        <span class="text-[10px] text-hexCyan font-extrabold leading-tight truncate w-full">${escapeHtml(sc.newRune)}</span>
                      </div>
                    </div>
                  </button>
                `).join('')}
              </div>
            </div>`;
        })()}

        <!-- Strong against / Weak against Matchup Grid & Interactive Abilities -->
        ${renderStrongWeakMatchupsSection(c, modalLane)}
        ${renderGuideAbilitiesSection(c)}
      </div>
    </div>
  `;
  const sc = document.getElementById('guide-modal-scroll');
  // The critical six item tiles and rune page must be painted immediately even when initially below the fold.
  panel.querySelectorAll('[data-guide-items] img, [data-guide-runes] img').forEach(img => {
    img.loading = 'eager';
    img.decoding = 'sync';
  });
  if (sc) sc.scrollTop = state._preserveGuideScroll ? prevModalScroll : 0;
  state._preserveGuideScroll = false;
}
