function resetFullDraftSession(opts = {}) {
  const clearNativeHud = opts.clearNativeHud !== false;
  const silent = Boolean(opts.silent);
  state.myChamp = null;
  state.allyPartner = null;
  state.allyPartnerSpell = null;
  state.enemies = [null, null, null, null, null];
  state.fedEnemies.clear();
  state.manualThreats.clear();
  state.excludedCounters.clear();
  state.swapEnemyMode = false;
  state.swapEnemySourceIdx = null;
  state.pickerSwapMode = false;
  state.pickerSwapSourceIdx = null;
  state.lastAnalysis = null;
  state.strategyLock = null;
  state.matchHeroLock = null;
  state.teamAllies = {};
  state.teamFitNeed = 'auto';
  state.inventory = null;
  state.hudData = null;
  state.inGameFocus = false;
  state.draftSetupCollapsed = false;
  state.draftThreatsCollapsed = true;
  state.draftRunesCollapsed = false;
  state.draftCountersCollapsed = false;

  const out = document.getElementById('analyzer-output');
  if (out) {
    out.innerHTML = '';
    out.classList.add('hidden');
  }
  const hud = document.getElementById('floating-hud');
  if (hud) {
    hud.classList.add('hidden');
  }
  updateDraftQuickNavVisibility();
  renderDraftBoard();
  if (clearNativeHud && window.AndroidBridge && typeof window.AndroidBridge.clearOverlayHud === 'function') {
    try { window.AndroidBridge.clearOverlayHud(); } catch (_) {}
  }
  if (!silent) {
    showToast('New Match Ready — Draft & Overlay HUD cleared!');
  }
}

window.resetDraftFromOverlay = function () {
  resetFullDraftSession({ clearNativeHud: false, silent: true });
};

function rememberCoreOrder() {
  const r = state.lastAnalysis, core = r?.activeBuildObj?.core, team = state.enemies.filter(Boolean).map(e => e.name).sort().join();
  if (r?.champ && r.draftLane===state.myRole && state.enemies.filter(Boolean).length===5 && r.enemyNames?.slice().sort().join()===team) {
    state.matchHeroLock={hero:r.champ.name,lane:state.myRole,team,t:Date.now()};
    if (typeof saveOverlayDraft === 'function') saveOverlayDraft();
  }
  if (r?.champ && state.myRole === 'Dragon'  && !r.activeBuildObj?.isCustom && Array.isArray(core) && state.enemies.filter(Boolean).length === 5
      && r.enemyNames?.slice().sort().join() === team) {
    state.strategyLock = { champ: r.champ.name, lane: state.myRole, team, core: core.slice(), loadoutMode: r.activeBuildObj.loadoutMode, profileOpening: r.playstyle?.opening || null, t: Date.now() };
    if (typeof saveOverlayDraft === 'function') saveOverlayDraft();
  }
}

function toggleInGameFocus() {
  const next = !state.inGameFocus;
  state.inGameFocus = next;
  if (next) rememberCoreOrder();
  state.draftSetupCollapsed = next;
  state.draftRunesCollapsed = next;
  state.draftCountersCollapsed = next;
  if (next) state.draftThreatsCollapsed = true;
  renderDraftBoard();
  if (state.lastAnalysis) {
    renderAnalyzerOutput(state.lastAnalysis, {
      scroll: next,
      scrollTarget: next ? 'gameplan' : 'top'
    });
  }
  showToast(next ? 'In-Game Focus ON — Tactical Gameplan.' : 'Full Draft Mode — All panels expanded.');
}

window.toggleInGameFocusFromOverlay = function () {
  toggleInGameFocus();
};

window.enterInGameFocusFromOverlay = function () {
  const pickedEnemiesCount = state.enemies.filter(Boolean).length;
  if (!state.lastAnalysis || pickedEnemiesCount < 5) return;
  if (!state.inGameFocus) {
    state.inGameFocus = true;
    rememberCoreOrder();
    state.draftSetupCollapsed = true;
    state.draftRunesCollapsed = true;
    state.draftCountersCollapsed = true;
    state.draftThreatsCollapsed = true;
    renderDraftBoard();
    renderAnalyzerOutput(state.lastAnalysis, { scroll: false });
  }
  requestAnimationFrame(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  });
};

function getDraftHeaderOffset() {
  const hdr = document.getElementById('app-header');
  const hdrH = (hdr && !hdr.classList.contains('hidden')) ? hdr.getBoundingClientRect().height : 0;
  return hdrH > 0 ? (hdrH + 10) : 6;
}

function getDraftNavSections() {
  const ids = [
    'draft-setup-col',
    'draft-enemy-col',
    'draft-hero-banner',
    'draft-counters-section',
    'draft-partners-section',
    'draft-runes-section',
    'draft-build-section',
    'draft-spare-section',
    'draft-logic-section',
    'draft-gameplan-section'
  ];
  const hdrOffset = getDraftHeaderOffset();
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const raw = [];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (!el || el.offsetParent === null) return;
    const rect = el.getBoundingClientRect();
    if (rect.height < 12) return;
    const absTop = rect.top + window.scrollY;
    const rawY = Math.max(0, Math.round(absTop - hdrOffset));
    const targetY = Math.min(maxScroll, rawY);
    raw.push({ id, el, absTop, rawY, targetY });
  });
  raw.sort((a, b) => a.absTop - b.absTop);

  // Deduplicate ONLY sections that sit on the same row (e.g. side-by-side Setup/Enemies) OR share the exact same clamped scroll stop
  const stops = [];
  raw.forEach(s => {
    if (!stops.length) {
      stops.push(s);
      return;
    }
    const prev = stops[stops.length - 1];
    if (Math.abs(s.absTop - prev.absTop) < 28) return;
    if (Math.abs(s.targetY - prev.targetY) < 20) return;
    stops.push(s);
  });
  if (stops.length && stops[0].targetY <= 55) stops[0].targetY = 0;
  return stops;
}

function flashDraftSection(el) {
  if (!el) return;
  el.classList.remove('section-focus-flash');
  void el.offsetWidth;
  el.classList.add('section-focus-flash');
}

function syncDraftQuickNavState() {
  const nav = document.getElementById('draft-quick-nav');
  if (!nav || nav.classList.contains('hidden')) return;
  const upBtn = document.getElementById('btn-draft-nav-up');
  const dnBtn = document.getElementById('btn-draft-nav-down');
  const sections = getDraftNavSections();
  const curY = window.scrollY;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const firstY = sections.length ? sections[0].targetY : 0;
  const lastY = sections.length ? Math.min(maxScroll, sections[sections.length - 1].targetY) : maxScroll;
  const atTop = curY <= firstY + 14;
  const atBottom = curY >= lastY - 14 || maxScroll <= 18;
  if (upBtn) {
    upBtn.classList.toggle('opacity-35', atTop);
    upBtn.setAttribute('aria-disabled', atTop ? 'true' : 'false');
  }
  if (dnBtn) {
    dnBtn.classList.toggle('opacity-35', atBottom);
    dnBtn.setAttribute('aria-disabled', atBottom ? 'true' : 'false');
  }
}

function updateDraftQuickNavVisibility() {
  const nav = document.getElementById('draft-quick-nav');
  if (!nav) return;
  const onDraft = state.activeTab === 'analyzer';
  // Before a result there is nothing to jump to, and the buttons would cover the last lane.
  const show = onDraft && Boolean(state.lastAnalysis);
  const picked = state.enemies.filter(Boolean).length;
  nav.classList.toggle('hidden', !show);
  document.body.classList.toggle('has-draft-nav', show);
  document.getElementById('btn-draft-add-enemy').classList.toggle('hidden', picked === 5);
  document.getElementById('draft-add-enemy-count').textContent = `${picked}/5`;
  if (show) requestAnimationFrame(syncDraftQuickNavState);
}

function scrollToDraftElement(targetEl) {
  if (!targetEl) {
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  const hdrOffset = getDraftHeaderOffset();
  const rectTop = targetEl.getBoundingClientRect().top + window.scrollY;
  const destY = Math.max(0, Math.round(rectTop - hdrOffset));
  window.scrollTo({ top: destY, behavior: 'auto' });
  flashDraftSection(targetEl);
}

function stepDraftSection(dir) {
  if (state.activeTab !== 'analyzer') switchTab('analyzer');
  const sections = getDraftNavSections();
  if (!sections.length) {
    window.scrollTo({ top: dir < 0 ? 0 : document.documentElement.scrollHeight, behavior: 'auto' });
    return;
  }
  const curY = Math.round(window.scrollY);
  const tol = 14;
  let chosen = null;
  if (dir > 0) {
    chosen = sections.find(s => s.targetY > curY + tol) || null;
  } else {
    for (let i = sections.length - 1; i >= 0; i--) {
      if (sections[i].targetY < curY - tol) {
        chosen = sections[i];
        break;
      }
    }
  }
  if (chosen) {
    window.scrollTo({ top: chosen.targetY, behavior: 'auto' });
    flashDraftSection(chosen.el);
  } else if (dir < 0 && curY > 4) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  syncDraftQuickNavState();
}

function jumpDraftBoundary(toBottom) {
  if (state.activeTab !== 'analyzer') switchTab('analyzer');
  try { if (window.AndroidBridge && typeof window.AndroidBridge.haptic === 'function') window.AndroidBridge.haptic('medium'); } catch (_) {}
  const sections = getDraftNavSections();
  if (!toBottom) {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (sections[0]) flashDraftSection(sections[0].el);
    showToast('▲ Top', 1000);
  } else {
    const last = sections.length ? sections[sections.length - 1] : null;
    const destY = last ? last.targetY : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: destY, behavior: 'auto' });
    if (last) flashDraftSection(last.el);
    showToast('▼ Bottom', 1000);
  }
  syncDraftQuickNavState();
}

function jumpToDraftEnemies() { stepDraftSection(-1); }
function jumpToDraftCounters() { stepDraftSection(1); }

function bindDraftQuickNavStepper() {
  const bindHold = (btnId, toBottom) => {
    const btn = document.getElementById(btnId);
    if (!btn || btn._stepperBound) return;
    btn._stepperBound = true;
    let holdTimer = null;
    const cancelHold = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    };
    btn.addEventListener('pointerdown', (ev) => {
      if (ev.button && ev.button !== 0) return;
      btn._longPressFired = false;
      cancelHold();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        btn._longPressFired = true;
        jumpDraftBoundary(toBottom);
      }, 450);
    });
    btn.addEventListener('pointerup', cancelHold);
    btn.addEventListener('pointercancel', cancelHold);
    btn.addEventListener('pointerleave', cancelHold);
    btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
  };
  bindHold('btn-draft-nav-up', false);
  bindHold('btn-draft-nav-down', true);

  let scrollRaf = null;
  window.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      syncDraftQuickNavState();
    });
  }, { passive: true });
  window.addEventListener('resize', () => {
    updateDraftQuickNavVisibility();
  }, { passive: true });
}

window.pinFromOverlayHeader = function () {
  let r = state.lastAnalysis;
  if (!r && (state.myChamp || state.enemies.some(Boolean))) {
    runAnalysis({ scroll: false });
    r = state.lastAnalysis;
  }
  if (r?.champ) {
    const p = buildOverlayPayloadFromAnalysis({ ...r, preferFullLoadout: !state.inGameFocus });
    const nativeSent = syncToAndroidSystemHud(p);
    updateHud(p, nativeSent);
    return;
  }
  if (r && !r.champ) { showToast(r.unavailableReason); return; }
  if (window.AndroidBridge && typeof window.AndroidBridge.returnToOverlayBar === 'function') {
    window.AndroidBridge.returnToOverlayBar();
  }
};

function refreshLiveAnalysisIfOpen(opts = {}) {
  if (!state.lastAnalysis) return false;
  const out = document.getElementById('analyzer-output');
  if (!out || out.classList.contains('hidden')) return false;
  const prevItems = (state.lastAnalysis.items || []).map(x => x.item);
  const prevBoot = state.lastAnalysis.bootT3 || '';
  const res = computeLocalAnalysis();
  state.lastAnalysis = res;
  if (!res.champ) {
    renderAnalyzerOutput(res, { scroll: false });
    renderDraftBoard();
    clearUnavailableDraftHud();
    return true;
  }
  const changedSlots = [];
  const changeLabels = [];
  (res.items || []).forEach((s, i) => {
    if (s.item !== prevItems[i]) {
      changedSlots.push(i);
      changeLabels.push(`${getShopItemName(s.item)} (#${i + 1})`);
    }
  });
  const bootChanged = (res.bootT3 || '') !== prevBoot;
  if (bootChanged) changeLabels.push(`${getShopItemName(res.bootT3)} (Boots)`);

  renderAnalyzerOutput(res, {
    scroll: false,
    highlightSlots: changedSlots,
    highlightBoot: bootChanged
  });
  renderDraftBoard();
  if (IS_OVERLAY_MODE && !barKeepsBase()) syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(res));

  const hasChanges = changedSlots.length > 0 || bootChanged;
  if (opts && opts.fromFed) {
    if (hasChanges) {
      const prefix = opts.wasCleared ? `Cleared 🔥 ${opts.fedName}` : `🔥 ${opts.fedName} FED`;
      showToast(`${prefix} → ${changeLabels.slice(0, 2).join(', ')}!`);
      if (state.inGameFocus) {
        requestAnimationFrame(() => {
          const buildEl = document.getElementById('draft-build-section');
          if (buildEl && typeof buildEl.scrollIntoView === 'function') {
            buildEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }
    } else {
      showToast(opts.wasCleared
        ? `Cleared 🔥 Fed on ${opts.fedName}`
        : `🔥 ${opts.fedName} FED — Counter items and boots unchanged.`);
    }
  } else if (hasChanges && document.getElementById('picker-modal').classList.contains('hidden')) {
    showToast(`Live Update (${res.enemyNames.length}/5): ${changeLabels.slice(0, 2).join(', ')}`);
  }
  return true;
}

function runAnalysis(opts = {}) {
  const options = (opts && typeof opts === 'object') ? opts : {};
  const shouldScroll = options.scroll !== false;
  const scrollTarget = options.scrollTarget || 'top';
  const res = computeLocalAnalysis();
  state.lastAnalysis = res;
  renderDraftBoard();
  if (IS_OVERLAY_MODE && res.champ) syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(res));
  renderAnalyzerOutput(res, { scroll: shouldScroll, scrollTarget });
  if (!res.champ) {
    clearUnavailableDraftHud();
    if (!IS_OVERLAY_MODE) showToast(res.unavailableReason);
    return;
  }
  const cntLabel = res.enemyNames.length ? ` vs ${res.enemyNames.length}/5 Enemies` : '';
  // In the floating window the message would cover the counter picks it announces.
  if (!IS_OVERLAY_MODE) showToast(`Computed ${res.champ.name} (${state.myRole})${cntLabel}!`);
  if (!IS_OVERLAY_MODE && state.autoSync && res.champ && res.champ.slug) {
    const lastKey = `wrf_guide_sync_${res.champ.slug}`;
    const lastTs = Number(localStorage.getItem(lastKey) || '0');
    if (Date.now() - lastTs > 5 * 60 * 1000) {
      triggerChampionGuideLiveSync(res.champ, true);
    }
  }
}

function renderAnalyzerOutput(res, opts = {}) {
  const shouldScroll = opts.scroll !== false;
  const highlightSlotSet = new Set(Array.isArray(opts.highlightSlots) ? opts.highlightSlots : []);
  const highlightBoot = Boolean(opts.highlightBoot);
  const c = res.champ;
  if (!c) {
    const out = document.getElementById('analyzer-output');
    if (!out) return;
    out.innerHTML = '<div id="draft-hero-banner" class="rounded-xl p-3 bg-obsidian border border-hexGold/40 space-y-2">'
      + '<div class="text-sm font-black text-hexGold">No eligible counter</div>'
      + '<p class="text-xs text-champagne">' + escapeHtml(res.unavailableReason) + '</p>'
      + (state.myChamp ? '<button type="button" data-action="unlock-my-champ" class="px-3 py-2 rounded-lg bg-card border border-hexCyan text-hexCyan text-xs font-bold">Unlock Champion</button>' : '')
      + (state.poolOnly ? '<button type="button" data-action="toggle-pool-only" class="px-3 py-2 rounded-lg bg-card border border-hexGold text-hexGold text-xs font-bold">Show All Champions</button>' : '')
      + (state.excludedCounters.size ? '<button type="button" data-action="clear-excluded-counters" class="px-3 py-2 rounded-lg bg-card border border-slate-700 text-champagne text-xs font-bold">Restore Excluded Picks</button>' : '')
      + '</div>';
    out.classList.remove('hidden');
    updateDraftQuickNavVisibility();
    if (shouldScroll) out.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  const enemyCount = (res.enemyNames || []).length;
  // Over a game the small panel uses the bundled portrait instead of downloading splash art.
  const pickSplashUrl = (IS_OVERLAY_MODE || DD_UNAVAILABLE_CHAMPS.has(c.name) || !c.ddragonId) ? '' : `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.ddragonId}_0.jpg`;
  const isLockedChamp = Boolean((state.myChamp || lockedMatchHero(state.matchHeroLock,state.myRole,state.enemies))?.name === c.name);
  const activeTier = (res.activeCounterMeta && res.activeCounterMeta.tier) || (c.tierByLane && c.tierByLane[state.myRole]) || c.tier;
  const activeRank = res.activeCounterMeta ? res.activeCounterMeta.rank : null;
  const altPicks = Array.isArray(res.altCounters)
    ? res.altCounters
    : (res.top4 || res.top3 || []).filter(p => p.champ.name !== c.name).slice(0, 3);
  const altSectionHeading = activeRank === 1
    ? `Next ${altPicks.length} ${state.myRole} Counter Picks (#2–#${altPicks.length + 1} • Tap to Lock • ✕ Taken/Banned)`
    : (activeRank
        ? `${altPicks.length} Other ${state.myRole} Counter Picks (Tap to Lock • ✕ Taken/Banned)`
        : `Top ${altPicks.length} ${state.myRole} Counter Picks (Tap to Lock • ✕ Taken/Banned)`);
  const out = document.getElementById('analyzer-output');
  const runesCollapsed = Boolean(state.draftRunesCollapsed);
  const countersCollapsed = Boolean(state.draftCountersCollapsed);
  const hasBotPartners = Boolean((state.myRole === 'Dragon' || state.myRole === 'Support') && Array.isArray(res.bestPartners) && res.bestPartners.length && !res.allyPartner);
  const hasAnyAltOrPartners = Boolean(altPicks.length || state.excludedCounters.size || hasBotPartners);

  const runesSpellsHtml = runesCollapsed ? `
      <!-- Collapsed Runes, Summoner Spells & Skill Order (1-Tap Expand ▾) -->
      <button type="button" id="draft-runes-section" data-action="toggle-draft-runes" class="w-full rounded-xl px-3.5 py-2.5 bg-obsidian/90 border ${res.runeSwapped || res.spellSwapped ? 'border-hexCyan/60' : 'border-hexGold/35'} hover:border-hexCyan transition flex flex-wrap items-center justify-between gap-2 text-left">
        <div class="flex items-center gap-2 min-w-0 flex-wrap">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">⏱ Runes, Spells &amp; Skills</span>
          <div class="flex items-center gap-1">
            <span class="w-5 h-5 rounded-full overflow-hidden border border-hexGold/70 bg-obsidian inline-block shrink-0">${renderRuneImg(res.keystone)}</span>
            ${res.spellsObj.map(sp => `<span class="w-5 h-5 rounded-full overflow-hidden border ${sp.swapped ? 'border-hexCyan' : 'border-slate-600'} bg-obsidian inline-block shrink-0">${renderSpellImg(sp.name)}</span>`).join('')}
          </div>
          ${res.runeSwapped ? `<span class="px-1.5 py-0.5 rounded bg-hexCyan/20 border border-hexCyan/60 text-hexCyan text-[9px] font-black uppercase">${escapeHtml(res.runeSwapLabel)}</span>` : ''}
          ${res.spellSwapped ? '<span class="px-1.5 py-0.5 rounded bg-hexCyan/20 border border-hexCyan/60 text-hexCyan text-[9px] font-black uppercase">SPELL SWAP</span>' : ''}
        </div>
        <span class="px-2 py-0.5 rounded-lg bg-card border border-hexCyan/40 text-[10px] font-black text-hexCyan shrink-0">Expand ▾</span>
      </button>
` : `
      <!-- Counter-Adjusted Runes & Summoner Spells (Visual Circular Icons) -->
      <div id="draft-runes-section" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div class="sm:col-span-8 rounded-xl p-2.5 sm:p-3 bg-obsidian/95 border ${res.runeSwapped ? 'border-hexCyan swap-pulse' : 'border-hexGold/45'} space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap min-w-0">
              <div class="w-5 h-5 rounded-md overflow-hidden border border-hexCyan/75 bg-obsidian shrink-0">${renderChampImg(c)}</div>
              <span class="text-xs font-black text-champagne">${escapeHtml(c.name)}</span>
              <span class="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase tracking-wider">⏱ Set In Champ Select</span>
              <span class="text-[11px] font-extrabold uppercase text-hexGold">Runes</span>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${res.runeSwapped ? `<span class="px-2 py-0.5 rounded bg-hexCyan text-obsidian text-[9px] font-black uppercase">${escapeHtml(res.runeSwapLabel)}</span>` : '<span class="text-[10px] text-slate-400 font-semibold">Standard Page</span>'}
              <button type="button" data-action="send-analysis-hud" title="Pin ${escapeHtml(c.name)} to Floating HUD" class="btn-hex-shimmer px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-hexGold to-amber-500 text-obsidian font-black text-[10px] hover:brightness-110 transition shadow-goldGlow shrink-0">📌 Pin HUD</button>
              <button type="button" data-action="toggle-draft-runes" title="Collapse Runes, Spells &amp; Skills" class="px-2 py-0.5 rounded-lg bg-card border border-slate-700 hover:border-hexCyan text-[10px] font-black text-slate-300 hover:text-hexCyan transition">Hide ▴</button>
            </div>
          </div>
          ${(res.runeSwaps && res.runeSwaps.length) ? `
            <div class="px-2.5 py-1.5 rounded-lg bg-hexCyan/10 border border-hexCyan/40 text-[11px] font-bold text-hexCyan flex flex-wrap items-center gap-x-3 gap-y-0.5">
              ${res.runeSwaps.map(sw => `<span>⚡ <span class="text-slate-400 line-through">${escapeHtml(sw.oldRune)}</span> → <strong class="text-white">${escapeHtml(sw.newRune)}</strong></span>`).join('')}
            </div>
          ` : ''}
          <div class="why-line${res.runeWhy.losing ? ' why-against' : ''}">${sourceTag(res.runeWhy.source)}<span class="why-text">${escapeHtml(res.runeWhy.text)}</span></div>
          ${res.keystoneDecision?.reason ? `<div data-keystone-decision class="text-[11px] text-slate-300 leading-snug"><strong class="text-hexGold">Keystone · ${escapeHtml(res.draftLane || state.myRole)}:</strong> ${escapeHtml(res.keystoneDecision.reason)}</div>` : ''}
          <div class="rune-row">
            ${renderRuneCircleTile(res.keystone, { isKeystone: true, swapped: res.keystoneDecision?.swapped, oldRune: res.keystoneDecision?.oldRune, reason: res.keystoneDecision?.reason })}
            ${res.primaryRunesObj.map(ro => renderRuneCircleTile(ro.name, { swapped: ro.swapped, oldRune: ro.orig, reason: ro.reason })).join('')}
            ${renderRuneCircleTile(res.secondaryRuneObj.name, { swapped: res.secondaryRuneObj.swapped, oldRune: res.secondaryRuneObj.orig, reason: res.secondaryRuneObj.reason })}
          </div>
        </div>
        <div class="sm:col-span-4 rounded-xl p-2.5 sm:p-3 bg-obsidian/90 border ${res.spellSwapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80'} space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="text-[11px] font-extrabold uppercase text-hexCyan">Summoner Spells</div>
            ${res.spellSwapped ? '<span class="px-2 py-0.5 rounded bg-hexCyan text-obsidian text-[9px] font-black uppercase">SWAP</span>' : ''}
          </div>
          <div class="text-[10px] text-slate-400">${res.activeBuildObj?.isCustom ? 'Saved loadout / matchup rules' : 'Guide / matchup rules'} · no measured spell win rates</div>
          <div class="flex items-start justify-center sm:justify-start gap-4">
            ${res.spellsObj.map(sp => renderSpellCircleTile(sp.name, { swapped: sp.swapped, oldSpell: sp.orig, reason: sp.reason })).join('')}
          </div>
          ${renderSkillOrderCard(c, res.activeBuildObj ? res.activeBuildObj.skillOrder : c.build.skillOrder, { compact: true, containerId: 'draft-skill-matrix' })}
        </div>
      </div>
`;

  const inGameFocus = Boolean(state.inGameFocus);
  const itemsBuildHtml = `
      ${res.activeBuildObj ? `
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-obsidian/85 border border-slate-800 px-3 py-2 mb-2.5">
          <span class="text-[10px] font-extrabold text-slate-400">Active Draft Loadout:</span>
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(state.myRole)}" data-mode="base" data-draft-full-counter="true" class="px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${res.activeBuildObj.loadoutMode === 'base' ? 'bg-hexGold/20 border-hexGold text-hexGold' : 'bg-card border-slate-700 text-slate-400 hover:border-hexGold'}">${canPersonalizeLane(c, state.myRole, true) ? 'Full Counter' : '🔥 Base ' + escapeHtml(DB.patch)}</button>
            ${canPersonalizeLane(c, state.myRole, true) ? `<button type="button" data-action="enable-adc-playstyle" aria-pressed="${Boolean(res.playstyle)}" class="px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${res.playstyle ? 'bg-hexCyan/20 border-hexCyan text-hexCyan' : 'bg-card border-slate-700 text-slate-300'}">⚡ Personalized</button>` : ''}
            ${canUseOnHitLane(c, state.myRole) ? `<button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(state.myRole)}" data-mode="onhit" aria-pressed="${res.activeBuildObj.loadoutMode==='onhit'}" class="px-2.5 py-1 rounded-lg text-[10px] font-black border ${res.activeBuildObj.loadoutMode==='onhit' ? 'bg-hexCyan/20 border-hexCyan text-hexCyan' : 'bg-card border-slate-700 text-slate-300'}">⚔ On-Hit</button>` : ''}
            ${CUSTOM_SLOT_IDS.map(sid => {
              const sObj = (res.activeBuildObj.customSlots || {})[sid];
              const isCur = res.activeBuildObj.isCustom && res.activeBuildObj.activeSlot === sid;
              if (sObj) {
                return `<button type="button" data-action="set-loadout-mode" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(state.myRole)}" data-mode="${sid}" class="px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${isCur ? 'bg-hexCyan/20 border-hexCyan text-hexCyan' : 'bg-card border-slate-700 text-slate-300 hover:border-hexCyan'}">★ ${escapeHtml(sObj.name || `Custom ${sid}`)}</button>`;
              }
              return `<button type="button" data-action="open-build-editor" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(state.myRole)}" data-slot="${sid}" class="px-2 py-1 rounded-lg text-[10px] font-bold border border-dashed border-slate-700 text-slate-500 hover:border-hexCyan hover:text-hexCyan transition">+ C${sid}</button>`;
            }).join('')}
          </div>
        </div>
      ` : ''}
      ${res.activeBuildObj?.loadoutMode==='onhit' ? '<p class="text-[11px] text-hexCyan mb-2">On-Hit · Items 1–4 locked in order. Only item 5 counters the draft. Anti-Heal: Chempunk Chainsword. Legend: Alacrity locked.</p>' : renderAdcPlaystylePanel(res)}
      <!-- 6-Slot Clickable Build -->
      <div id="draft-build-section">
        <div class="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
            ${inGameFocus ? `<div class="w-5 h-5 rounded-md overflow-hidden border border-hexCyan bg-obsidian shrink-0">${renderChampImg(c)}</div>` : ''}
            <h4 class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">${inGameFocus ? `${escapeHtml(c.name)} • ` : ''}6-Slot Build${inGameFocus ? '' : ' (Tap item)'}</h4>
            ${res.buildConfidence ? `<span class="build-conf">${confidenceChip(res.buildConfidence.confidence)}<span class="why-basis">${escapeHtml(res.buildConfidence.basis)}</span></span>` : ''}
            ${inGameFocus ? `<span class="px-1.5 py-0.5 rounded-full bg-hexCyan/15 border border-hexCyan/50 text-hexCyan text-[8.5px] font-extrabold uppercase">${escapeHtml(res.activeTag)}</span>` : ''}
          </div>
          ${inGameFocus ? `<button type="button" data-action="send-analysis-hud" class="btn-hex-shimmer px-2.5 py-1 rounded-lg bg-gradient-to-r from-hexGold to-amber-500 text-obsidian font-black text-[10px] hover:brightness-110 transition shadow-goldGlow shrink-0">📌 Pin HUD</button>` : ''}
        </div>
        <div id="draft-build-grid" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2">
          ${res.items.map((s, idx) => `
            <button type="button" data-action="inspect-item" data-item="${escapeHtml(s.item)}" data-slot="${idx}" style="--slot-i:${idx}" class="slot-pop-in rounded-xl p-1.5 sm:p-2 bg-obsidian/90 border ${s.swapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80 hover:border-hexGold'} ${highlightSlotSet.has(idx) ? 'slot-changed-flash' : ''} flex flex-col items-center text-center gap-1 relative transition min-w-0">
              <span class="absolute top-1 left-1.5 text-[8.5px] font-black ${s.swapped ? 'text-hexCyan' : 'text-slate-500'}">#${idx + 1}</span>
              ${s.swapped ? '<span class="absolute top-1 right-1 px-1 py-0.2 rounded bg-hexCyan text-obsidian text-[7px] font-black uppercase leading-tight">SW</span>' : ''}
              <div class="w-8 h-8 sm:w-9 sm:h-9 mt-2.5 rounded-lg overflow-hidden border ${s.swapped ? 'border-hexCyan' : 'border-hexGold/60'} bg-cardLight shrink-0">
                ${renderItemImg(getShopItemName(s.item))}
              </div>
              <div class="text-[10px] font-extrabold text-champagne leading-tight line-clamp-2 w-full">${escapeHtml(getShopItemName(s.item))}</div>
                  ${getWrfItemPurchasePath(s.item) ? `<div class="text-[9px] text-hexCyan leading-tight">→ ${escapeHtml(getWrfItemPurchasePath(s.item).upgraded)}</div>` : ''}
              ${itemWhy(s.why)}
            </button>
          `).join('')}

          <button type="button" data-action="inspect-item" data-item="${escapeHtml(res.bootT3)}" data-slot="boots" class="rounded-xl p-1.5 sm:p-2 bg-obsidian/90 border ${res.bootSwapped ? 'border-hexCyan swap-pulse' : 'border-slate-700/80 hover:border-hexGold'} ${highlightBoot ? 'slot-changed-flash' : ''} flex flex-col items-center text-center gap-1 relative transition min-w-0">
            <span class="absolute top-1 left-1.5 text-[8.5px] font-black ${res.bootSwapped ? 'text-hexCyan' : 'text-hexGold'}">T2</span>
            ${res.bootSwapped ? '<span class="absolute top-1 right-1 px-1 py-0.2 rounded bg-hexCyan text-obsidian text-[7px] font-black uppercase leading-tight">SW</span>' : ''}
            <div class="w-8 h-8 sm:w-9 sm:h-9 mt-2.5 rounded-lg overflow-hidden border ${res.bootSwapped ? 'border-hexCyan' : 'border-hexGold/60'} bg-cardLight shrink-0">
              ${renderItemImg(getShopItemName(res.bootT3))}
            </div>
            <div class="text-[10px] font-extrabold ${res.bootSwapped ? 'text-hexCyan' : 'text-champagne'} leading-tight line-clamp-2 w-full">${escapeHtml(getShopItemName(res.bootT3))}</div>
            <div class="text-[8.5px] text-slate-400 leading-tight w-full">10:00+ → ${escapeHtml(res.bootT3)}</div>
            ${itemWhy(res.bootWhy)}
          </button>
        </div>
        ${renderPurchasePanel(res)}
        ${typeof renderDamageLab === 'function' ? renderDamageLab(res) : ''}
        ${Array.isArray(res.spareItems) && res.spareItems.length ? `
          <div id="draft-spare-section" class="mt-2 rounded-xl p-2 bg-amber-500/8 border border-amber-400/35 space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="text-[10px] font-black uppercase tracking-wider text-amber-300">${(parseFloat(DB.patch || '7.3') >= 8.0 && state.myRole === 'Dragon') ? '⚡ 7th Slot / Flex Counters (Dragon Quest • Tap to Swap)' : '⚡ Spare / Flex Counters (Tap to Swap)'}</span>
              ${res.activeSpareSwap ? `<button type="button" data-action="clear-spare-swap" class="px-2 py-0.5 rounded-lg bg-obsidian border border-amber-400/50 text-[9px] font-black text-amber-200 hover:bg-amber-400 hover:text-obsidian transition">↺ Undo (${escapeHtml(res.activeSpareSwap.item)})</button>` : '<span class="text-[9px] text-slate-400">Also in the floating bar</span>'}
            </div>
            <div id="draft-spare-grid" class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              ${res.spareItems.map((sp, spIdx) => `
                <button type="button" data-action="apply-spare-swap" data-spare-idx="${spIdx}" class="p-1.5 rounded-xl bg-obsidian/90 border border-amber-400/35 hover:border-hexCyan hover:bg-hexCyan/10 flex items-center gap-2 text-left transition min-w-0">
                  <div class="w-7 h-7 rounded-lg overflow-hidden border border-amber-400/70 bg-cardLight shrink-0">${renderItemImg(getShopItemName(sp.item))}</div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-[11px] font-black text-champagne truncate">${escapeHtml(getShopItemName(sp.item))}</span>
                      <span class="px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[8px] font-black uppercase shrink-0">${escapeHtml(sp.tag)}</span>
                    </div>
                    <div class="text-[9px] text-hexCyan font-bold truncate">⇄ Slot #${sp.targetIdx + 1} (${escapeHtml(sp.replaceItem)})</div>
                    ${getWrfItemPurchasePath(sp.item) ? `<div class="text-[9px] text-hexCyan leading-tight">→ ${escapeHtml(getWrfItemPurchasePath(sp.item).upgraded)}</div>` : ''}
                    <div class="text-[9px] text-slate-400 leading-tight line-clamp-1">${escapeHtml(sp.reason)}</div>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
`;

  const altPicksExpandedHtml = (altPicks.length || state.excludedCounters.size) ? `
      <!-- Next 3 Distinct Counter Picks (4 Unique Counter Heroes Total — Zero Duplication!) -->
      <div id="draft-counters-section">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-hexCyan flex items-center gap-1.5">${renderLaneIcon(state.myRole, 'w-4 h-4')}<span>${escapeHtml(altSectionHeading)}</span></h4>
          <div class="flex items-center gap-1.5">
            ${state.excludedCounters.size ? `<button type="button" data-action="clear-excluded-counters" class="px-2 py-0.5 rounded-lg bg-obsidian border border-slate-700 hover:border-hexGold text-[10px] font-extrabold text-slate-300 hover:text-hexGold transition">↺ Restore All (${state.excludedCounters.size})</button>` : ''}
            <button type="button" data-action="toggle-draft-counters" title="Collapse Counter Picks &amp; Synergies" class="px-2 py-0.5 rounded-lg bg-obsidian border border-slate-700 hover:border-hexCyan text-[10px] font-black text-slate-300 hover:text-hexCyan transition">Hide ▴</button>
          </div>
        </div>
        ${altPicks.length ? `
        <div id="draft-counters-grid" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          ${altPicks.map((p) => {
            const isRank1 = p.rank === 1;
            return `
            <div data-action="apply-counter-pick" data-champ-name="${escapeHtml(p.champ.name)}" class="cursor-pointer rounded-xl p-2 bg-obsidian/90 border ${isRank1 ? 'border-hexCyan/65 shadow-cyanGlow' : 'border-slate-700/80'} hover:border-hexGold transition flex items-start gap-2">
              <div class="relative w-9 h-9 rounded-lg overflow-hidden border border-hexGold/55 bg-cardLight shrink-0">
                ${renderChampImg(p.champ)}
                <span class="absolute bottom-0 right-0 px-1 py-0.5 rounded-tl bg-obsidian/90 ${isRank1 ? 'text-hexCyan' : 'text-hexGold'} text-[8px] font-black leading-none">#${p.rank}</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1.5">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="text-sm font-black text-champagne truncate">${escapeHtml(p.champ.name)}</span>
                    <span class="px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${tierBadgeClass(p.tier)}">${escapeHtml(p.tier)}</span>
                  </div>
                  <button type="button" data-action="exclude-counter-pick" data-champ-name="${escapeHtml(p.champ.name)}" title="Taken / Banned — hide &amp; promote next counter" class="w-7 h-7 rounded-lg bg-threatRed/15 border border-threatRed/45 text-rose-300 hover:bg-threatRed/35 hover:text-white flex items-center justify-center text-xs font-black shrink-0 transition">✕</button>
                </div>
                ${whyLine(p)}
              </div>
            </div>
          `;
          }).join('')}
        </div>
        ` : ''}
        ${state.excludedCounters.size ? `
          <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-rose-300/90 mr-0.5">🚫 Taken / Banned:</span>
            ${Array.from(state.excludedCounters).map(nm => `
              <button type="button" data-action="restore-counter-pick" data-champ-name="${escapeHtml(nm)}" title="Tap to restore ${escapeHtml(nm)}" class="px-2 py-0.5 rounded-full bg-threatRed/15 border border-threatRed/40 hover:border-hexCyan text-[10px] font-bold text-rose-200 hover:text-hexCyan transition flex items-center gap-1">
                <span>${escapeHtml(nm)}</span><span class="text-[9px] opacity-80">↺</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
` : '';

  const botPartnersExpandedHtml = hasBotPartners ? `
      <!-- Best 4 Bot Partner Synergies (Tell your Duo on Discord & Tap to Lock!) -->
      <div id="draft-partners-section" class="rounded-xl p-2.5 bg-emerald-500/8 border border-emerald-500/35 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            ${renderLaneIcon(state.myRole === 'Dragon' ? 'Support' : 'Dragon', 'w-4 h-4')}
            <span>Best 4 Ally ${state.myRole === 'Dragon' ? 'Supports' : 'ADCs'} for ${escapeHtml(c.name)} (Tap to Lock)</span>
          </h4>
          <div class="flex items-center gap-2">
            <span class="text-[10px] font-bold text-slate-400">Synergy + Matchup Ranked</span>
            ${!(altPicks.length || state.excludedCounters.size) ? `<button type="button" data-action="toggle-draft-counters" class="px-2 py-0.5 rounded-lg bg-obsidian border border-slate-700 hover:border-hexCyan text-[10px] font-black text-slate-300 hover:text-hexCyan transition">Hide ▴</button>` : ''}
          </div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${res.bestPartners.map((p, idx) => `
            <button type="button" data-action="apply-ally-partner" data-champ-name="${escapeHtml(p.champ.name)}" class="p-2 rounded-xl bg-obsidian/95 border ${idx === 0 ? 'border-emerald-400/75' : 'border-slate-700/80'} hover:border-hexGold transition flex items-center gap-2 text-left min-w-0">
              <div class="relative w-9 h-9 rounded-xl overflow-hidden border border-emerald-400/50 bg-cardLight shrink-0">
                ${renderChampImg(p.champ)}
                <span class="absolute bottom-0 right-0 px-1 py-0.2 rounded-tl bg-obsidian/90 text-emerald-300 text-[8px] font-black leading-none">#${idx + 1}</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1 min-w-0">
                  <span class="text-xs font-black text-champagne truncate">${escapeHtml(p.champ.name)}</span>
                  <span class="px-1 py-0.2 rounded text-[9px] font-black shrink-0 ${tierBadgeClass(p.tier)}">${escapeHtml(p.tier)}</span>
                </div>
                <div class="text-[9px] font-bold ${p.isIconic ? 'text-hexGold' : 'text-emerald-300'} truncate">${escapeHtml(p.shortTag)}</div>
              </div>
            </button>
          `).join('')}
        </div>
      </div>
` : '';

  const countersCollapsedBarHtml = hasAnyAltOrPartners ? `
      <!-- Collapsed Counter Picks & Ally Synergies (1-Tap Expand ▾) -->
      <button type="button" id="draft-counters-section" data-action="toggle-draft-counters" class="w-full rounded-xl px-3.5 py-2.5 bg-obsidian/90 border border-slate-700/80 hover:border-hexCyan transition flex flex-wrap items-center justify-between gap-2 text-left">
        <div class="flex items-center gap-2 min-w-0 flex-wrap">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexCyan flex items-center gap-1.5">${renderLaneIcon(state.myRole, 'w-3.5 h-3.5')}<span>Other ${escapeHtml(state.myRole)} Counter Picks${hasBotPartners ? ' &amp; Synergies' : ''}</span></span>
          ${altPicks.length ? `<span class="px-1.5 py-0.5 rounded bg-card border border-slate-700 text-[10px] font-bold text-slate-300">${altPicks.length} picks</span>` : ''}
          ${state.excludedCounters.size ? `<span class="px-1.5 py-0.5 rounded bg-threatRed/15 border border-threatRed/40 text-[10px] font-bold text-rose-200">${state.excludedCounters.size} banned</span>` : ''}
        </div>
        <span class="px-2 py-0.5 rounded-lg bg-card border border-hexCyan/40 text-[10px] font-black text-hexCyan shrink-0">Expand ▾</span>
      </button>
` : '';

  const appliedLogicHtml = `
      <div id="draft-logic-section" class="rounded-xl p-2.5 sm:p-3 bg-obsidian/90 border border-hexCyan/35 space-y-1.5">
        <div class="text-[11px] font-extrabold uppercase text-hexCyan">Applied Counter Logic (Items + Boots + Runes + Spells)</div>
        ${res.notes.length
          ? `<ul class="space-y-1 text-xs text-champagne">${res.notes.map(n => `<li>${sourceDot(res.measuredNotes.includes(n) ? 'games' : 'estimate')} ${escapeHtml(n)}</li>`).join('')}</ul>`
          : `<p class="text-xs text-slate-300">Standard Patch ${escapeHtml(DB.patch)} core build &amp; runes are optimal against this comp.</p>`}
      </div>
`;

  const countersSectionHtml = countersCollapsed ? countersCollapsedBarHtml : (altPicksExpandedHtml + botPartnersExpandedHtml);

  // Smart Champ-Select & In-Game Ordering (v3.6.71):
  // - Auto-Counter (unlocked champion, not In-Game Focus): Next 3 Counter Picks jump FIRST right below Enemies!
  // - Locked Champion (pre-game): Runes & Spells + 6-Slot Build jump to the TOP so you set them instantly!
  // - In-Game Focus (runes collapsed): 6-Slot Build & Applied Counter Logic stay at the TOP!
  const orderedBodyHtml = runesCollapsed
    ? (itemsBuildHtml + appliedLogicHtml + runesSpellsHtml + countersSectionHtml)
    : (isLockedChamp
        ? (runesSpellsHtml + itemsBuildHtml + countersSectionHtml + appliedLogicHtml)
        : (countersSectionHtml + runesSpellsHtml + itemsBuildHtml + appliedLogicHtml));

  out.innerHTML = `
    <div class="hex-card-cyan rounded-2xl ${inGameFocus ? 'p-2.5 sm:p-3.5 space-y-2.5' : 'p-3 sm:p-4 space-y-3.5'} ${shouldScroll ? 'reveal-seq' : 'live-refresh'}">
      ${inGameFocus ? '' : `<div id="draft-hero-banner" class="pick-hero flex flex-col gap-3">
        <div class="pick-art" aria-hidden="true">${renderChampImg(c)}${pickSplashUrl ? `<img src="${escapeHtml(pickSplashUrl)}" alt="" data-is-splash="1" referrerpolicy="no-referrer" />` : ''}</div>
        <div class="flex items-start gap-3.5 min-w-0">
          <div class="pick-portrait relative w-16 h-16 rounded-2xl overflow-hidden border-2 border-hexCyan bg-obsidian shrink-0">
            ${renderChampImg(c)}
            ${activeRank ? `<span class="absolute top-0.5 left-0.5 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[8px] font-black leading-none">#${activeRank}</span>` : ''}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h3 class="pick-name">${escapeHtml(c.name)}</h3>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${tierBadgeClass(activeTier)}">${escapeHtml(activeTier)}</span>
              ${activeRank ? `<span class="px-2 py-0.5 rounded-full bg-hexCyan/20 border border-hexCyan/60 text-hexCyan text-[10px] font-black uppercase">#${activeRank} Counter</span>` : ''}
              <span class="px-2.5 py-0.5 rounded-full bg-hexCyan/15 border border-hexCyan/50 text-hexCyan text-[10px] font-extrabold uppercase">${escapeHtml(res.activeTag)}</span>
              <span class="px-2 py-0.5 rounded-full bg-hexGold/15 border border-hexGold/45 text-hexGold text-[10px] font-extrabold uppercase">${enemyCount}/5 Enemies • Live</span>
              ${activeRank && !countersCollapsed ? `<button type="button" data-action="exclude-counter-pick" data-champ-name="${escapeHtml(c.name)}" title="Mark ${escapeHtml(c.name)} as Taken / Banned &amp; promote next counter" class="px-2 py-0.5 rounded-full bg-threatRed/15 border border-threatRed/50 text-rose-200 hover:bg-threatRed/35 hover:text-white text-[10px] font-extrabold transition">✕ Taken/Banned</button>` : ''}
              ${res.directLaneOpp ? `<span class="px-2.5 py-0.5 rounded-full bg-threatRed/15 border border-threatRed/50 text-rose-200 text-[10px] font-extrabold">⚔️ vs ${escapeHtml(res.directLaneOpp.name)}${res.botPartnerOpp ? ' + ' + escapeHtml(res.botPartnerOpp.name) : ''} (${escapeHtml(state.myRole)})</span>` : ''}
              ${res.allyPartner ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-[10px] font-extrabold">🤝 Duo: ${escapeHtml(res.allyPartner.name)}${res.allyPartnerSpell ? ' (' + escapeHtml(res.allyPartnerSpell) + ')' : ''}${res.duoSynergyInfo?.styleTag ? ' • ' + escapeHtml(res.duoSynergyInfo.styleTag) : ''}</span>` : ''}
            </div>
            <p class="text-xs text-sustainGreen font-semibold mt-0.5">♥ ${escapeHtml(res.sustainText)}</p>
          </div>
        </div>
        ${res.activeCounterMeta ? whyBox(res.activeCounterMeta, state.whyOpen) : ''}
        <div class="flex flex-wrap gap-2 shrink-0">
          <button type="button" data-action="send-analysis-hud" class="btn-hex-shimmer min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-hexGold to-amber-500 text-obsidian font-black text-xs hover:brightness-110 transition shadow-goldGlow">
            📌 Pin to HUD
          </button>
          <button type="button" data-action="open-build-editor" data-champ="${escapeHtml(c.name)}" data-lane="${escapeHtml(state.myRole)}" data-slot="${res.activeBuildObj?.isCustom ? escapeHtml(res.activeBuildObj.activeSlot) : '1'}" class="min-h-[40px] px-3 py-2 rounded-xl border text-xs font-extrabold transition ${res.activeBuildObj?.isCustom ? 'bg-hexGold/20 border-hexGold text-hexGold' : 'bg-obsidian border-hexCyan/55 text-hexCyan hover:border-hexGold hover:text-hexGold'}">
            ${res.activeBuildObj?.isCustom ? '✎ Edit Custom' : '✎ Edit Build'}
          </button>
          ${isLockedChamp ? `
          <button type="button" data-action="unlock-my-champ" title="Tap to unlock ${escapeHtml(c.name)} &amp; return to Auto-Counter" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/25 font-extrabold text-xs transition">
            🔒 Locked ✓
          </button>` : `
          <button type="button" data-action="apply-counter-pick" data-champ-name="${escapeHtml(c.name)}" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-obsidian border border-hexCyan/60 text-hexCyan hover:bg-hexCyan/15 hover:text-champagne font-extrabold text-xs transition">
            🔒 Lock ${escapeHtml(c.name)}
          </button>`}
        </div>
      </div>`}

      ${orderedBodyHtml}

      ${(() => {
        const planBullets = buildOfflineGameplan(c, res, state.enemies.filter(Boolean), state.fedEnemies, new Set(res.threats || []), computeEnemyDamageSplit(state.enemies), { myRole: state.myRole, directLaneOpp: res.directLaneOpp, botPartnerOpp: res.botPartnerOpp });
        return `
          <div id="draft-gameplan-section" class="rounded-xl p-2.5 sm:p-3 bg-hexGold/8 border border-hexGold/40 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-extrabold uppercase tracking-wider text-hexGold">⚔️ Instant Tactical Gameplan (Offline)</span>
              <span class="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-hexGold/15 text-hexGold">0ms</span>
            </div>
            <ul class="space-y-1.5 text-xs text-champagne/95 leading-relaxed">
              ${planBullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
            </ul>
          </div>`;
      })()}
    </div>
  `;
  out.classList.remove('hidden', 'tab-animate-in');
  enhanceDraftChoices(out);
  requestAnimationFrame(() => out.classList.add('tab-animate-in'));
  updateDraftQuickNavVisibility();
  if (shouldScroll) {
    const scrollTarget = opts.scrollTarget || 'top';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const hdr = document.getElementById('app-header');
        const hdrH = (hdr && !hdr.classList.contains('hidden')) ? hdr.getBoundingClientRect().height : 0;
        const targetEl = scrollTarget === 'runes'
          ? (document.getElementById('draft-runes-section') || out)
          : (scrollTarget === 'gameplan'
              ? (document.getElementById('draft-gameplan-section') || out)
              : out);
        const rectTop = targetEl.getBoundingClientRect().top + window.scrollY;
        const gap = hdrH > 0 ? 12 : 8;
        window.scrollTo({ top: Math.max(0, Math.round(rectTop - hdrH - gap)), behavior: 'smooth' });
      });
    });
  }
}


function inventoryForResult(res) {
  const key=res?.draftLane===state.myRole && res.enemyNames?.slice().sort().join()===state.enemies.filter(Boolean).map(e=>e.name).sort().join() ? draftInventoryKey(res.champ?.name,state.myRole,state.enemies) : '';
  const plan=purchasePlan((res?.items||[]).map(x=>x.item),trackedInventory(state.inventory,key));
  return {key,plan};
}
function renderPurchasePanel(res) {
  if(!state.inGameFocus||!res?.champ)return '';
  const {key,plan}=inventoryForResult(res);if(!key)return '';
  const choices=[...new Set([...plan.desired,...DB.items.map(x=>inventoryItem(x.name)).filter(Boolean).sort((a,b)=>a.localeCompare(b))])].filter(n=>!plan.owned.includes(n));
  const warn=plan.offPlan.length||plan.blocked.length ? '<p class="text-[10px] text-amber-300">Build changed or inventory differs. Keep what you bought; review conflicts before replacing anything.</p>':'';
  return `<div class="purchase-tracker mt-2 rounded-xl bg-obsidian border border-emerald-500/35 p-2 space-y-1.5">
    <div class="flex items-center justify-between gap-2"><span class="text-[11px] font-extrabold text-emerald-300">Purchase Planner · Manual</span><span class="text-[10px] text-slate-400">${plan.owned.length}/5 core items</span></div>
    <div class="text-xs font-bold text-champagne">${plan.next?'Next suggested core: '+escapeHtml(plan.next):plan.free===0?'Core slots full — review only':'No compatible planned item remaining'}</div>
    <p class="text-[10px] text-slate-400">Mark bought items yourself (boots separate). No automatic inventory detection or selling.</p>
    ${plan.owned.length?`<div class="flex flex-wrap gap-1">${plan.owned.map(n=>`<button type="button" data-inventory-remove="${escapeHtml(n)}" class="rounded-lg px-2 py-1 border border-emerald-500/35 text-[10px] text-emerald-300">✓ ${escapeHtml(n)} ×</button>`).join('')}</div>`:''}
    ${plan.free?`<select aria-label="Mark purchased core item" data-inventory-add="1" class="w-full rounded-lg bg-obsidian border border-slate-700 p-1.5 text-xs text-champagne"><option value="">Mark a purchased item…</option>${choices.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')}</select>`:''}
    ${warn}${plan.blocked.length?`<p class="text-[10px] text-amber-300">Blocked by owned item: ${escapeHtml(plan.blocked.join(', '))}</p>`:''}
  </div>`;
}
function updateInventory(name,remove=false) {
  const r=state.lastAnalysis;if(!state.inGameFocus||!r?.champ)return;
  const {key,plan}=inventoryForResult(r), item=inventoryItem(name);
  if(!key||!item)return;
  const owned=remove?plan.owned.filter(n=>n!==item):plan.free&&!plan.owned.includes(item)?[...plan.owned,item]:plan.owned;
  state.inventory={key,t:Date.now(),owned};if(typeof saveOverlayDraft==='function')saveOverlayDraft();
  renderAnalyzerOutput(r,{scroll:false});
  if(typeof IS_OVERLAY_MODE!=='undefined'&&IS_OVERLAY_MODE&&typeof syncOverlayPayloadSilent==='function')syncOverlayPayloadSilent(buildOverlayPayloadFromAnalysis(r));
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('change',e=>{if(e.target?.dataset?.inventoryAdd)updateInventory(e.target.value);});
  document.addEventListener('click',e=>{const n=e.target?.closest?.('[data-inventory-remove]')?.dataset?.inventoryRemove;if(n)updateInventory(n,true);});
}

// Same controls in the app and floating draft. Uses the existing preference store and event delegation.
function renderAdcPlaystylePanel(res, lane = state.myRole, surface = 'draft') {
  if (lane !== 'Dragon' || res.effectiveGroup !== 'ADC') return '';
  const p = normalizeAdcPlaystyle(state.adcPlaystyle);
  const applied = res.playstyle;
  const lifesteal = res.items.filter(x => profileItemHasLifesteal(x.item)).map(x => x.item);
  const late = res.items.slice(3).map(x=>x.item);
  const pen = late.find(n => n === "Lord Dominik's Regard" || n === 'Mortal Reminder');
  const tip = applied && pen && late.includes('Infinity Edge')
    ? (pen === 'Mortal Reminder' ? 'Prioritize Mortal Reminder if healing is deciding fights and allies cannot keep it reduced.'
      : 'Prioritize Lord Dominik’s Regard against the armored frontline you keep hitting. Otherwise consider Infinity Edge first.')
    : '';
  const opts = [['attackSpeed','Attack Speed'], ['kiting','Kiting & Mobility'],
    ['sustainedDps','Sustained DPS'], ['survivability','Survivability']];
  const message = applied
    ? (lifesteal.length ? 'Lifesteal: ' + lifesteal.map(n => n + ' (#' + (res.items.findIndex(x => x.item === n) + 1) + ')').join(' + ') : 'No Lifesteal item in final build')
      + ' · ' + (applied.legendRune || 'No Legend rune')
    : (res.activeBuildObj?.isCustom ? 'Saved Custom Loadout is active; profile is paused.' : 'Full Counter is active. Enable your ADC playstyle when ready.');
  return `<div class="rounded-xl p-2.5 mb-2.5 border ${applied ? 'border-hexCyan/50 bg-hexCyan/10' : 'border-slate-700 bg-obsidian/85'} space-y-2">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="text-xs font-extrabold text-hexCyan">Personalized Counter ${applied ? '<span class="text-emerald-300">· Active</span>' : ''}</div>
      <span class="text-[10px] text-slate-300">AS ${p.attackSpeed} · Kiting ${p.kiting} · DPS ${p.sustainedDps} · Survival ${p.survivability}</span>
    </div>
    ${applied ? `<p class="text-[11px] text-slate-300"><strong data-adc-family class="text-hexCyan">${escapeHtml(applied.family)}</strong> · ${escapeHtml(applied.focus)}</p>` : ''}
    <p class="text-[11px] text-champagne">${escapeHtml(message)}</p>
    ${tip ? '<p class="text-[11px] text-hexGold">' + escapeHtml(tip) + '</p>' : ''}
    ${res.activeSpareSwap && applied ? '<p class="text-[11px] text-amber-300">Manual swap active. Reset the swap to restore the personalized recommendation.</p>' : ''}
    ${!res.activeSpareSwap && applied?.changes?.length ? `<ul class="space-y-1">${applied.changes.map(n => '<li class="text-[11px] text-hexCyan">✓ ' + escapeHtml(n) + '</li>').join('')}</ul>` : ''}
    ${!res.activeSpareSwap && applied?.tradeoffs?.length ? `<ul class="space-y-1">${applied.tradeoffs.map(n => '<li class="text-[11px] text-amber-300">⚠ ' + escapeHtml(n) + '</li>').join('')}</ul>` : ''}
    <details>
      <summary class="cursor-pointer text-[11px] font-bold text-hexGold">Edit Player Preferences</summary>
      <div data-adc-playstyle-form class="space-y-2 mt-2">
        ${opts.map(([key,label]) => `<label class="block text-[11px] text-slate-300">
          <span class="flex justify-between"><span>${label}</span><output data-adc-weight-output="${key}">${p[key]}%</output></span>
          <input class="w-full" style="accent-color:#22d3ee" aria-label="${label}" type="range" min="0" max="100" step="5" value="${p[key]}" data-adc-weight="${key}">
        </label>`).join('')}
        <label class="flex items-center gap-2 text-[11px] text-champagne"><input type="checkbox" data-adc-lifesteal ${p.requireLifesteal ? 'checked' : ''}> Require at least one completed Lifesteal item</label>
        <label class="flex items-center gap-2 text-[11px] text-champagne"><input type="checkbox" data-adc-blade ${p.preferBlade ? 'checked' : ''}> Prefer Blade of the Ruined King in the first 3 when it fits</label>
        <fieldset class="text-[11px] text-champagne">
          <legend class="font-bold">Fight style · flexible second item</legend>
          <div class="grid grid-cols-2 gap-1 mt-1">
            ${[['auto','Auto'],['duel','1v1'],['team','Teamfight'],['range','Range']].map(([value,label]) =>
              `<label class="flex items-center gap-2 p-2 rounded-lg bg-obsidian"><input type="radio" data-adc-fight name="adc-fight-${surface}" value="${value}" ${p.fightStyle === value ? 'checked' : ''}> ${label}</label>`).join('')}
          </div>
          <p class="text-[10px] text-slate-400">On Ashe, Tristana and Yunara, 1v1 favors Phantom Dancer, Teamfight favors Runaan’s and Range favors Rapid Firecannon. Auto follows champion and poke needs.</p>
        </fieldset>
        <label class="flex items-center gap-2 text-[11px] text-champagne"><input type="checkbox" data-adc-rune ${p.legendRune === 'alacrity' ? 'checked' : ''}> Prefer Legend: Alacrity when safe</label>
        <p class="text-[10px] text-slate-400">Core, essential counter items and measured-loss guards always stay protected. Weights are preferences, not estimated win rates.</p>
        <button type="button" data-action="save-adc-playstyle" class="btn-hex-shimmer w-full px-3 py-2 rounded-lg bg-hexCyan text-obsidian font-black text-xs">Apply Personalized Counter</button>
      </div>
    </details>
  </div>`;
}
