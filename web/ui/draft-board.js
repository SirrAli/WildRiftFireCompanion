function renderDraftBoard() {
  normalizeDraftAllies();
  const progress=document.getElementById('draft-pick-progress');
  if(progress) progress.textContent=state.enemies.filter(Boolean).length+' / 5 enemies';
  const roleBox = document.getElementById('my-role-selector');
  if (roleBox) {
    roleBox.innerHTML = ALL_ROLES.map(r => {
      const active = state.myRole === r;
      return `<button type="button" data-action="set-my-role" data-role="${r}" class="py-2 px-1 rounded-xl text-[10px] font-extrabold transition flex flex-col items-center justify-center gap-1 ${
        active ? 'bg-hexCyan text-obsidian shadow-cyanGlow' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold'
      }">${renderLaneIcon(r, 'w-4 h-4')}<span>${r}</span></button>`;
    }).join('');
  }

  const myClearBtn = document.getElementById('my-champ-clear');
  if (myClearBtn) myClearBtn.classList.toggle('hidden', !state.myChamp);
  const myEl = document.getElementById('my-champ-display');
  if (!state.myChamp) {
    myEl.innerHTML = `
      <div class="w-10 h-10 rounded-xl bg-hexCyan/15 border border-hexCyan/50 flex items-center justify-center text-hexCyan font-black text-xs shrink-0">AUTO</div>
      <div class="min-w-0">
        <div class="text-sm font-extrabold text-champagne truncate">Auto-Pick Best ${escapeHtml(state.myRole)} Counter</div>
        <div class="text-[11px] text-slate-400 truncate">Scores matchups &amp; threats across all ${DB.champions.length} champions</div>
      </div>`;
  } else {
    const c = state.myChamp;
    const myRoleKey = (c.altBuilds && c.altBuilds[state.myRole]) ? state.myRole : (state.myRole === c.lanes?.[0] ? 'primary' : state.myRole);
    const myEff = getEffectiveBuild(c, myRoleKey, state.myRole);
    const myProf = inferEffectiveBuildProfile(c, myEff, state.myRole);
    const myTier = (c.tierByLane && c.tierByLane[state.myRole]) ? c.tierByLane[state.myRole] : c.tier;
    myEl.innerHTML = `
      <div class="w-10 h-10 rounded-xl overflow-hidden border border-hexGold bg-cardLight shrink-0">
        ${renderChampImg(c)}
      </div>
      <div class="min-w-0">
        <div class="text-sm font-extrabold text-champagne truncate">${escapeHtml(c.name)}</div>
        <div class="text-[11px] text-hexGold font-semibold truncate">${escapeHtml(myTier)} • ${escapeHtml(myProf.archetype)} • ${escapeHtml(myEff?.loadoutMode === 'personalized' && canPersonalizeLane(c,state.myRole,true) ? 'Personalized' : myEff?.source || c.build.source)}</div>
      </div>`;
  }

  const allyWrap = document.getElementById('ally-partner-wrap');
  if (allyWrap) {
    const showAlly = state.myRole === 'Dragon' || state.myRole === 'Support';
    allyWrap.classList.toggle('hidden', !showAlly);
    if (showAlly) {
      const partnerRole = state.myRole === 'Dragon' ? 'Support' : 'ADC';
      document.getElementById('ally-partner-label').textContent = `Ally ${partnerRole} (Optional • Duo Synergy & Spell Sync)`;
      document.getElementById('ally-partner-clear').classList.toggle('hidden', !state.allyPartner);
      const allyEl = document.getElementById('ally-partner-display');
      const allySpellWrap = document.getElementById('ally-partner-spell-wrap');
      if (!state.allyPartner) {
        allyEl.innerHTML = `
          <div class="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/35 border-dashed flex items-center justify-center text-emerald-300 font-black text-sm shrink-0">+</div>
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-200 truncate">Add Ally ${partnerRole} (Optional)</div>
            <div class="text-[10px] text-slate-400 truncate">Unlocks Duo Synergy Picks, Coup de Grace &amp; Spell Sync</div>
          </div>`;
        if (allySpellWrap) {
          allySpellWrap.classList.add('hidden');
          allySpellWrap.innerHTML = '';
        }
      } else {
        const ap = state.allyPartner;
        const apLane = state.myRole === 'Dragon' ? 'Support' : 'Dragon';
        const apRoleKey = (ap.altBuilds && ap.altBuilds[apLane]) ? apLane : (apLane === ap.lanes?.[0] ? 'primary' : apLane);
        const apEff = getEffectiveBuild(ap, apRoleKey, apLane);
        const defSpell = getDefaultAllyPartnerSpell(ap, state.myRole);
        const activeSpell = getEffectiveAllyPartnerSpell(ap, state.myRole, state.allyPartnerSpell);
        const isOverridden = Boolean(state.allyPartnerSpell && state.allyPartnerSpell !== defSpell);
        const isEng = state.myRole === 'Dragon' && ENGAGE_SUPPORTS.has(ap.name);
        const baseTagTxt = isEng ? `Engage Support • Flash/${activeSpell}` : `${ap.archetype} • Flash/${activeSpell}`;
        const tagTxt = apEff?.isCustom ? `★ Custom • ${baseTagTxt}` : baseTagTxt;
        allyEl.innerHTML = `
          <div class="w-9 h-9 rounded-xl overflow-hidden border border-emerald-400 bg-cardLight shrink-0">
            ${renderChampImg(ap)}
          </div>
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-champagne truncate">${escapeHtml(ap.name)}</div>
            <div class="text-[10px] text-emerald-300 font-semibold truncate">${escapeHtml(tagTxt)}</div>
          </div>`;
        if (allySpellWrap) {
          const choices = getAllyPartnerSpellChoices(state.myRole);
          allySpellWrap.classList.remove('hidden');
          allySpellWrap.innerHTML = `
            <div class="flex items-center justify-between mb-1">
              <span class="text-[10px] font-bold text-slate-400">Ally ${partnerRole} Spell <span class="${isOverridden ? 'text-hexGold' : 'text-emerald-300/80'}">(${isOverridden ? 'Custom' : 'Auto'})</span></span>
              ${isOverridden ? `<button type="button" data-action="set-ally-partner-spell" data-spell="" class="text-[10px] font-bold text-slate-400 hover:text-hexCyan transition">↺ Auto (${escapeHtml(defSpell)})</button>` : '<span class="text-[9px] text-slate-500">Tap if changed</span>'}
            </div>
            <div class="grid grid-cols-4 gap-1.5">
              ${choices.map(sp => {
                const active = sp === activeSpell;
                return `<button type="button" data-action="set-ally-partner-spell" data-spell="${escapeHtml(sp)}" title="Ally ${partnerRole} brings ${escapeHtml(sp)}" class="py-1.5 px-1 rounded-lg border text-[10px] font-extrabold transition flex items-center justify-center gap-1 ${active ? (isOverridden ? 'bg-hexGold/20 border-hexGold text-hexGold shadow-[0_0_8px_rgba(200,170,110,0.3)]' : 'bg-emerald-500/20 border-emerald-400 text-emerald-200') : 'bg-obsidian border-slate-700/80 text-slate-400 hover:border-slate-500 hover:text-slate-200'}">
                  <span class="w-4 h-4 rounded overflow-hidden shrink-0 border ${active ? 'border-white/40' : 'border-slate-700'}">${renderSpellImg(sp, 'w-full h-full object-cover')}</span>
                  <span class="truncate">${escapeHtml(sp)}</span>
                </button>`;
              }).join('')}
            </div>`;
        }
      }

      // Live Top 4 Bot Partner Synergy Suggestions (for Discord callouts when picking first!)
      const synRecsEl = document.getElementById('ally-synergy-recs');
      if (synRecsEl) {
        const refChamp = state.myChamp || (state.lastAnalysis ? state.lastAnalysis.champ : null);
        const partnerPicks = refChamp
          ? computeBestBotPartners(state.myRole, refChamp, state.enemies, getCombinedThreats())
          : [];
        if (partnerPicks.length) {
          synRecsEl.classList.remove('hidden');
          const enemyCntNow = state.enemies.filter(Boolean).length;
          const ctxBadge = enemyCntNow > 0 ? `Synergy + vs ${enemyCntNow}v` : 'Tap to Lock';
          synRecsEl.innerHTML = `
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">🤝 Best 4 ${escapeHtml(partnerRole)}s for ${escapeHtml(refChamp.name)}</span>
              <span class="text-[9px] font-bold text-slate-400">${escapeHtml(ctxBadge)}</span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              ${partnerPicks.map(p => {
                const isSelected = Boolean(state.allyPartner && state.allyPartner.name === p.champ.name);
                const cardCls = isSelected
                  ? 'bg-emerald-500/20 border-emerald-400 ring-1 ring-emerald-400/60'
                  : (p.isIconic
                      ? 'bg-obsidian/95 border-emerald-500/45 hover:border-hexGold'
                      : 'bg-obsidian/90 border-slate-700/80 hover:border-emerald-400');
                return `
                  <button type="button" data-action="apply-ally-partner" data-champ-name="${escapeHtml(p.champ.name)}" title="${escapeHtml(p.reason)}" class="p-1.5 rounded-xl border ${cardCls} flex items-center gap-1.5 min-w-0 text-left transition">
                    <div class="w-7 h-7 rounded-lg overflow-hidden border ${isSelected ? 'border-emerald-300' : 'border-emerald-500/45'} shrink-0 bg-cardLight">${renderChampImg(p.champ)}</div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1 min-w-0">
                        <span class="text-[10px] font-black ${isSelected ? 'text-emerald-200' : 'text-champagne'} truncate">${escapeHtml(p.champ.name)}</span>
                        <span class="px-1 py-0.2 rounded text-[8px] font-black shrink-0 ${tierBadgeClass(p.tier)}">${escapeHtml(p.tier)}</span>
                      </div>
                      <div class="text-[8px] font-bold ${isSelected ? 'text-emerald-300' : (p.isIconic ? 'text-hexGold' : 'text-emerald-300/85')} truncate">${isSelected ? '✓ Locked Ally' : escapeHtml(p.shortTag)}</div>
                    </div>
                  </button>`;
              }).join('')}
            </div>`;
        } else {
          synRecsEl.classList.add('hidden');
          synRecsEl.innerHTML = '';
        }
      }
    }
  }

  renderTeamFitFields();
  // Update ★ My Pool Only button
  const poolBtn = document.getElementById('btn-pool-only');
  if (poolBtn) {
    const favInRole = DB.champions.filter(c => state.favorites.has(c.name) && c.lanes.includes(state.myRole)).length;
    poolBtn.textContent = state.poolOnly
      ? `★ Pool Only ON (${favInRole})`
      : `★ My Pool (${favInRole})`;
    poolBtn.className = state.poolOnly
      ? 'px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition bg-hexGold/20 border-hexGold text-hexGold shadow-goldGlow whitespace-nowrap'
      : 'px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition bg-obsidian border-slate-700 text-slate-300 hover:border-hexGold whitespace-nowrap';
  }

  // Render Dynamic Patch-Aware Top 3 Bans
  const bansWrap = document.getElementById('smart-bans-wrap');
  if (bansWrap) {
    const bans = computeSmartBans(state.myRole, state.myChamp, state.enemies);
    const banCtx = state.myChamp ? `for ${state.myChamp.name}` : `for ${state.myRole} (${DB.patch})`;
    bansWrap.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">🚫 Top 3 Bans ${escapeHtml(banCtx)}</span>
        <span class="text-[9px] font-bold text-slate-400">Auto-updated</span>
      </div>
      <div class="grid grid-cols-3 gap-1.5">
        ${bans.map(b => `
          <button type="button" data-action="open-guide" data-champ="${escapeHtml(b.champ.name)}" class="ban-tile p-1.5 rounded-xl bg-obsidian/90 border border-threatRed/35 hover:border-threatRed flex items-center gap-1.5 min-w-0 text-left transition">
            <div class="w-7 h-7 rounded-lg overflow-hidden border border-threatRed/50 shrink-0">${renderChampImg(b.champ)}</div>
            <div class="min-w-0">
              <div class="text-[10px] font-black text-champagne truncate">${escapeHtml(b.champ.name)}</div>
              <div class="text-[8px] font-bold text-rose-300 truncate">${escapeHtml(b.tag)}</div>
            </div>
          </button>`).join('')}
      </div>`;
  }

  const pickedEnemyCount = state.enemies.filter(Boolean).length;
  if (pickedEnemyCount === 0 && (state.swapEnemyMode || state.swapEnemySourceIdx !== null)) {
    state.swapEnemyMode = false;
    state.swapEnemySourceIdx = null;
  }
  if (state.swapEnemySourceIdx !== null && !state.enemies[state.swapEnemySourceIdx]) {
    state.swapEnemySourceIdx = null;
  }

  const swapBtn = document.getElementById('btn-swap-enemies');
  if (swapBtn) {
    if (state.swapEnemyMode) {
      swapBtn.textContent = '✕ Cancel Swap';
      swapBtn.className = 'px-2.5 py-1 rounded-lg bg-hexGold text-obsidian border border-hexGold shadow-goldGlow text-[11px] font-black transition flex items-center gap-1';
    } else {
      swapBtn.textContent = '⇄ Swap';
      swapBtn.className = pickedEnemyCount > 0
        ? 'px-2.5 py-1 rounded-lg bg-obsidian border border-hexGold/55 text-hexGold hover:bg-hexGold/15 text-[11px] font-extrabold transition flex items-center gap-1'
        : 'px-2.5 py-1 rounded-lg bg-obsidian border border-slate-700/70 text-slate-500 text-[11px] font-bold opacity-60 transition flex items-center gap-1';
    }
  }

  const swapBanner = document.getElementById('enemy-swap-banner');
  if (swapBanner) {
    if (state.swapEnemyMode) {
      const srcChamp = state.swapEnemySourceIdx !== null ? state.enemies[state.swapEnemySourceIdx] : null;
      const srcLane = state.swapEnemySourceIdx !== null ? (ENEMY_SLOT_LANES[state.swapEnemySourceIdx] || '') : '';
      swapBanner.className = 'px-3 py-1.5 rounded-xl bg-hexGold/12 border border-hexGold/55 flex items-center justify-between gap-2 text-[11px] font-bold text-champagne';
      swapBanner.innerHTML = srcChamp
        ? `<span>⇄ Swapping <strong class="text-hexGold">${escapeHtml(srcChamp.name)}</strong> (${escapeHtml(srcLane)}) — tap any lane to swap</span><button type="button" data-action="cancel-swap-enemies" class="text-[10px] font-black text-rose-300 hover:text-white shrink-0">Cancel</button>`
        : `<span>⇄ Swap Mode — tap 1st enemy to move, then tap target lane</span><button type="button" data-action="cancel-swap-enemies" class="text-[10px] font-black text-rose-300 hover:text-white shrink-0">Cancel</button>`;
    } else {
      swapBanner.className = 'hidden';
      swapBanner.innerHTML = '';
    }
  }

  document.getElementById('enemy-slots').innerHTML = state.enemies.map((e, idx) => {
    const slotLane = ENEMY_SLOT_LANES[idx] || ('Enemy ' + (idx + 1));
    const isDirectMirror = slotLane === state.myRole;
    const isBotCross = (state.myRole === 'Dragon' && slotLane === 'Support') || (state.myRole === 'Support' && slotLane === 'Dragon');
    const isFed = e && state.fedEnemies.has(e.name);
    const isSwapSource = state.swapEnemyMode && state.swapEnemySourceIdx === idx;
    const isSwapTarget = state.swapEnemyMode && state.swapEnemySourceIdx !== null && state.swapEnemySourceIdx !== idx;
    const isSwapPickFirst = state.swapEnemyMode && state.swapEnemySourceIdx === null && Boolean(e);

    const cardBorder = isSwapSource
      ? 'border-hexGold ring-2 ring-hexGold/70 bg-hexGold/15 shadow-goldGlow'
      : (isSwapTarget
          ? 'border-hexCyan/85 border-dashed bg-hexCyan/10 hover:bg-hexCyan/20'
          : (isSwapPickFirst
              ? 'border-hexGold/75 bg-hexGold/5 hover:bg-hexGold/15'
              : (isFed
                  ? 'border-amber-400 shadow-goldGlow bg-amber-500/10'
                  : (e
                      ? (isDirectMirror ? 'border-hexCyan/85 bg-obsidian shadow-cyanGlow' : 'border-threatRed/70 bg-obsidian')
                      : (isDirectMirror ? 'border-hexCyan/55 border-dashed bg-hexCyan/5' : 'border-slate-700/80 border-dashed bg-obsidian')))));

    const lanePillCls = isSwapSource
      ? 'bg-hexGold text-obsidian border-hexGold'
      : (isSwapTarget
          ? 'bg-hexCyan/20 border-hexCyan/75 text-hexCyan'
          : (isDirectMirror
              ? 'bg-hexCyan/15 border-hexCyan/60 text-hexCyan hover:border-hexGold'
              : (isBotCross
                  ? 'bg-hexGold/12 border-hexGold/45 text-hexGold hover:border-hexCyan'
                  : 'bg-obsidian/90 border-slate-800 text-slate-400 hover:border-hexGold/60 hover:text-hexGold')));

    const cardAction = state.swapEnemyMode ? 'swap-enemy-slot' : 'open-picker';
    const cardTitle = isSwapSource
      ? `Cancel swap for ${e ? e.name : slotLane}`
      : (isSwapTarget
          ? `Swap into ${slotLane}`
          : (isSwapPickFirst ? `Select ${e.name} to swap` : `Pick Enemy ${slotLane}`));

    return `
    <div data-enemy-slot-wrap="${idx}" class="flex flex-col gap-1.5 min-w-0">
      <button type="button" data-action="${cardAction}" data-picker-type="enemy" data-slot-index="${idx}" ${e ? `data-enemy-drag-card="${idx}"` : ''} title="${escapeHtml(cardTitle)}" class="relative w-full p-2 rounded-xl border ${cardBorder} hover:border-threatRed transition flex flex-col items-center gap-1.5 ${e ? 'enemy-drag-card' : ''}">
        ${isSwapSource
          ? '<span class="absolute top-1 left-1 px-1 py-0.5 rounded bg-hexGold text-obsidian text-[7px] font-black leading-none">⇄ SWAP</span>'
          : (isSwapTarget
              ? '<span class="absolute top-1 left-1 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[7px] font-black leading-none">⇄ HERE</span>'
              : (isDirectMirror ? '<span class="absolute top-1 left-1 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[7px] font-black leading-none">VS</span>' : ''))}
        ${isFed && !isSwapSource ? '<span class="absolute top-1 right-1 px-1 py-0.5 rounded bg-amber-500 text-obsidian text-[7px] font-black leading-none">FED</span>' : ''}
        <div class="enemy-face w-12 h-12 rounded-xl overflow-hidden bg-cardLight flex items-center justify-center ${isSwapTarget ? 'text-hexCyan' : (isDirectMirror && !e ? 'text-hexCyan/75' : 'text-slate-500')} text-lg font-bold">
          ${e ? renderChampImg(e) : (isSwapTarget ? '⇄' : '+')}
        </div>
        <span class="text-[10px] font-bold truncate w-full text-center ${isSwapSource ? 'text-hexGold' : (isFed ? 'text-amber-300' : (e ? 'text-rose-200' : (isSwapTarget || isDirectMirror ? 'text-hexCyan/85' : 'text-slate-500')))}">${e ? escapeHtml(e.name) : (isSwapTarget ? 'Move Here' : 'Pick')}</span>
      </button>
      <button type="button" data-action="swap-enemy-slot" data-slot-index="${idx}" title="${e ? `Tap to swap ${escapeHtml(e.name)} with another lane` : `Tap to move swapped enemy to ${slotLane}`}" class="enemy-lane-label w-full py-1 px-1 rounded-lg border flex items-center justify-center gap-1 text-[9px] sm:text-[10px] font-extrabold tracking-wide leading-none transition ${lanePillCls}">
        ${renderLaneIcon(slotLane, 'w-3 h-3 shrink-0')}
        <span class="truncate">${escapeHtml(slotLane)}</span>
      </button>
      ${e ? `
        <div class="grid grid-cols-2 gap-1">
          <button type="button" data-action="toggle-fed-enemy" data-champ-name="${escapeHtml(e.name)}" title="Mark ${escapeHtml(e.name)} as Fed Carry" class="py-1.5 rounded-lg border text-[10px] font-black leading-none flex items-center justify-center transition ${isFed ? 'bg-amber-500/25 border-amber-400 text-amber-300' : 'bg-obsidian border-slate-700 text-slate-400 hover:border-amber-400 hover:text-amber-300'}">🔥</button>
          <button type="button" data-action="remove-enemy" data-slot-index="${idx}" title="Remove ${escapeHtml(e.name)}" class="py-1.5 rounded-lg bg-threatRed/15 border border-threatRed/45 hover:bg-threatRed/30 text-threatRed text-[10px] font-black leading-none flex items-center justify-center transition">✕</button>
        </div>` : ''}
    </div>`;
  }).join('');

  // Render Enemy Damage Split Bar (AD% vs AP%) — hidden in In-Game Focus mode
  const splitEl = document.getElementById('enemy-dmg-split');
  if (splitEl) {
    const sp = computeEnemyDamageSplit(state.enemies);
    if (!sp || state.inGameFocus) {
      splitEl.classList.add('hidden');
      if (!sp) splitEl.innerHTML = '';
    } else {
      splitEl.classList.remove('hidden');
      splitEl.innerHTML = `
        <div class="rounded-xl p-2.5 bg-obsidian/85 border border-slate-800 space-y-1.5">
          <div class="flex items-center justify-between text-[10px] font-extrabold">
            <span class="text-amber-300">⚔️ ${sp.adPct}% AD</span>
            <span class="text-slate-400 uppercase tracking-wider">${escapeHtml(sp.label)} (${sp.count}/5)</span>
            <span class="text-hexCyan">${sp.apPct}% AP ✨</span>
          </div>
          <div class="dmg-split w-full h-2.5 rounded-full bg-slate-800 overflow-hidden flex">
            <div style="width:${sp.adPct}%" class="h-full bg-gradient-to-r from-amber-500 to-hexGold"></div>
            <div style="width:${sp.apPct}%" class="h-full bg-gradient-to-r from-sky-400 to-hexCyan"></div>
          </div>
        </div>`;
    }
  }

  const combined = getCombinedThreats();
  document.getElementById('threat-checkboxes').innerHTML = THREAT_DEFS.map(t => {
    const manual = state.manualThreats.has(t.id);
    const autoOn = !manual && combined.has(t.id);
    const active = manual || autoOn;
    const isPoke = t.id === 'poke';
    return `
      <button type="button" data-action="toggle-threat" data-threat-id="${t.id}" class="px-2.5 py-2 rounded-xl text-[11px] font-bold text-left transition flex items-center justify-between gap-1 ${
        manual
          ? (isPoke ? 'bg-sustainGreen/20 border border-sustainGreen text-emerald-200' : 'bg-threatRed/20 border border-threatRed text-rose-200')
          : autoOn
            ? 'bg-hexGold/20 border border-hexGold text-hexGold'
            : 'bg-obsidian border border-slate-700/80 text-slate-400 hover:text-champagne'
      }">
        <span class="truncate">${active ? '☑' : '☐'} ${t.label}</span>
        ${autoOn ? '<span class="text-[8px] uppercase font-black shrink-0">Auto</span>' : ''}
      </button>`;
  }).join('');

  const computeLabelEl = document.getElementById('btn-compute-label');
  if (computeLabelEl) {
    const enemyCnt = state.enemies.filter(Boolean).length;
    if (enemyCnt === 0) {
      computeLabelEl.textContent = 'Compute Counter-Build & Top 4 Picks';
    } else if (state.lastAnalysis) {
      computeLabelEl.textContent = `Re-Compute Counter-Build (${enemyCnt}/5 Enemies)`;
    } else {
      computeLabelEl.textContent = `Compute Counter-Build (${enemyCnt}/5 Enemies)`;
    }
  }

  // Sync collapsible Pre-Game Setup card ("Your Lane & Champion") + Recent Drafts
  const setupTitle = document.getElementById('draft-setup-title');
  const setupBody = document.getElementById('draft-setup-body');
  const setupSummary = document.getElementById('draft-setup-collapsed-summary');
  const setupChevron = document.getElementById('draft-setup-chevron');
  const setupCard = document.getElementById('draft-setup-card');
  const topGrid = document.getElementById('draft-top-grid');
  const setupCol = document.getElementById('draft-setup-col');
  const enemyCol = document.getElementById('draft-enemy-col');
  const collapsed = Boolean(state.draftSetupCollapsed);

  if (setupTitle) setupTitle.classList.toggle('hidden', collapsed);
  if (setupBody) setupBody.classList.toggle('hidden', collapsed);
  if (setupChevron) setupChevron.textContent = collapsed ? '▾' : '▴';
  if (setupCard) {
    setupCard.classList.toggle('p-4', !collapsed);
    setupCard.classList.toggle('sm:p-5', !collapsed);
    setupCard.classList.toggle('space-y-4', !collapsed);
    setupCard.classList.toggle('px-3', collapsed);
    setupCard.classList.toggle('py-1.5', collapsed);
  }
  if (topGrid && setupCol && enemyCol) {
    topGrid.classList.toggle('setup-collapsed', collapsed);
    topGrid.classList.toggle('lg:grid-cols-12', !collapsed);
    setupCol.classList.toggle('lg:col-span-5', !collapsed);
    enemyCol.classList.toggle('lg:col-span-7', !collapsed);
  }
  if (setupSummary) {
    setupSummary.classList.toggle('hidden', !collapsed);
    if (collapsed) {
      const activeChamp = state.myChamp || state.lastAnalysis?.champ || null;
      const allyTag = state.allyPartner ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 text-[9px] font-bold truncate hidden sm:inline">+ ${escapeHtml(state.allyPartner.name)}</span>` : '';
      setupSummary.innerHTML = `
        <span class="w-2 h-2 rounded-full bg-hexCyan shrink-0"></span>
        <span class="px-1.5 py-0.5 rounded bg-hexCyan/15 border border-hexCyan/45 text-hexCyan text-[10px] font-black shrink-0 inline-flex items-center gap-1">${renderLaneIcon(state.myRole, 'w-3 h-3')}<span>${escapeHtml(state.myRole)}</span></span>
        ${activeChamp ? `<div class="w-5 h-5 rounded-md overflow-hidden border border-hexGold/60 bg-obsidian shrink-0">${renderChampImg(activeChamp)}</div><span class="text-xs font-black text-champagne truncate">${escapeHtml(activeChamp.name)}</span>` : '<span class="text-[11px] font-bold text-slate-300 truncate">Auto-Counter</span>'}
        ${allyTag}`;
    }
  }

  // Apply In-Game Focus & Threats Collapse inside renderDraftBoard()
  // NOTE: Threat Vectors stay collapsed by default unless user explicitly taps "Show ▾"
  const threatsWrap = document.getElementById('enemy-threats-wrap');
  const threatsGrid = document.getElementById('threat-checkboxes');
  const threatsToggleBtn = document.getElementById('btn-toggle-threats');
  const threatsBadge = document.getElementById('threats-active-badge');
  const computeWrap = document.getElementById('draft-compute-wrap');
  const inGame = Boolean(state.inGameFocus);
  const threatsHidden = Boolean(state.draftThreatsCollapsed);
  if (threatsWrap) threatsWrap.classList.toggle('hidden', inGame);
  if (threatsGrid) threatsGrid.classList.toggle('hidden', threatsHidden);
  if (threatsToggleBtn) threatsToggleBtn.textContent = threatsHidden ? 'Show ▾' : 'Hide ▴';
  if (threatsBadge) {
    const activeCount = combined.size;
    threatsBadge.classList.toggle('hidden', activeCount === 0);
    if (activeCount > 0) threatsBadge.textContent = `${activeCount} Active`;
  }
  if (computeWrap) computeWrap.classList.toggle('hidden', inGame && Boolean(state.lastAnalysis?.champ));
  if (enemyCol) {
    enemyCol.classList.toggle('p-4', !inGame);
    enemyCol.classList.toggle('sm:p-5', !inGame);
    enemyCol.classList.toggle('space-y-4', !inGame);
    enemyCol.classList.toggle('p-3', inGame);
    enemyCol.classList.toggle('sm:p-4', inGame);
    enemyCol.classList.toggle('space-y-2.5', inGame);
  }

  syncInGameFocusBtn();
  saveOverlayDraft();
  if (typeof Motion !== 'undefined') { Motion.draftPicks("enemy-slots"); Motion.draftPicks("team-fit-fields"); Motion.captureDraft(); }
}

function syncInGameFocusBtn() {
  const isInGame = Boolean(state.inGameFocus);
  const btn = document.getElementById('btn-ingame-focus');
  if (btn) {
    if (isInGame) {
      btn.textContent = '▾ Show All';
      btn.className = 'px-2.5 py-1 rounded-lg bg-hexGold/20 border border-hexGold text-hexGold hover:bg-hexGold/30 text-[11px] font-black transition flex items-center gap-1 shadow-goldGlow';
    } else {
      btn.textContent = '▴ In-Game';
      btn.className = 'px-2.5 py-1 rounded-lg bg-obsidian border border-hexCyan/55 text-hexCyan hover:bg-hexCyan/15 text-[11px] font-extrabold transition flex items-center gap-1';
    }
  }
  if (window.AndroidBridge && typeof window.AndroidBridge.syncDraftInGameState === 'function') {
    try { window.AndroidBridge.syncDraftInGameState(isInGame); } catch (_) {}
  }
}

function centerActiveInScrollBar(container, activeEl, instant = false) {
  if (!container || !activeEl) return;
  if (container.scrollWidth <= container.clientWidth + 2) return;
  const cRect = container.getBoundingClientRect();
  const eRect = activeEl.getBoundingClientRect();
  if (!cRect.width || !eRect.width) return;
  const targetLeft = container.scrollLeft + (eRect.left - cRect.left) - (cRect.width - eRect.width) / 2;
  const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
  const clamped = Math.max(0, Math.min(maxScroll, targetLeft));
  try {
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ left: clamped, behavior: instant ? 'auto' : 'smooth' });
    } else {
      container.scrollLeft = clamped;
    }
  } catch (_) {
    container.scrollLeft = clamped;
  }
}

function autoScrollPickerActiveLanes(instant = false) {
  requestAnimationFrame(() => {
    const chainScroller = document.getElementById('picker-enemy-chain-scroll');
    if (chainScroller) {
      const actChip = chainScroller.querySelector('.picker-lane-pulse');
      if (actChip) centerActiveInScrollBar(chainScroller, actChip, instant);
    }
    const roleScroller = document.getElementById('picker-role-filters');
    if (roleScroller) {
      const actRole = roleScroller.querySelector('.picker-lane-pulse');
      if (actRole) centerActiveInScrollBar(roleScroller, actRole, instant);
    }
  });
}

function renderPickerRoleFilters() {
  const filters = ['All', 'Favorites', ...ALL_ROLES];
  const favCnt = DB.champions.filter(c => state.favorites.has(c.name)).length;
  const searchActive = Boolean(state.pickerSearchOpen);
  const filterBtns = filters.map(r => {
    const isFav = r === 'Favorites';
    const active = !searchActive && state.pickerRoleFilter === r;
    const cls = active
      ? 'picker-lane-pulse'
      : (isFav ? 'bg-obsidian border border-hexGold/50 text-hexGold hover:border-hexGold' : 'bg-obsidian border border-slate-700/80 text-slate-300 hover:border-hexGold');
    const tip = isFav ? `Favorites (${favCnt})` : r;
    return `<button type="button" data-action="set-picker-role" data-role="${r}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" class="inline-flex items-center justify-center w-[42px] h-[38px] rounded-xl transition shrink-0 ${cls}">${renderLaneIcon(r, 'w-5 h-5')}</button>`;
  }).join('');
  const searchIconCls = searchActive
    ? 'picker-lane-pulse'
    : 'bg-obsidian border-slate-700/80 text-slate-200 hover:border-hexGold hover:text-hexGold';
  const searchIconBtn = `
    <button type="button" id="btn-picker-search-toggle" data-action="toggle-picker-search" title="Search Champion" aria-label="Search Champion" class="inline-flex items-center justify-center w-[42px] h-[38px] rounded-xl border transition shrink-0 ${searchIconCls}">
      <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    </button>`;
  document.getElementById('picker-role-filters').innerHTML = filterBtns + searchIconBtn;
  autoScrollPickerActiveLanes(false);
}

function setPickerSearchOpen(open, { focusInput = false } = {}) {
  state.pickerSearchOpen = Boolean(open);
  const row = document.getElementById('picker-search-row');
  const inp = document.getElementById('picker-search');
  if (row) row.classList.toggle('hidden', !state.pickerSearchOpen);
  if (!state.pickerSearchOpen) {
    if (inp) inp.value = '';
    dismissKeyboard();
  } else if (focusInput && inp) {
    inp.readOnly = false;
    requestAnimationFrame(() => {
      try { inp.focus(); } catch (_) {}
    });
  }
  renderPickerRoleFilters();
}

function syncPickerSortBtn() {
  const btn = document.getElementById('btn-picker-sort');
  if (!btn) return;
  const isSmart = state.pickerSortMode !== 'az';
  btn.textContent = isSmart ? '🔥 Smart' : 'A–Z';
  btn.className = isSmart
    ? 'h-[38px] px-2.5 rounded-xl bg-hexGold/15 border border-hexGold/60 text-hexGold hover:bg-hexGold/25 text-[11px] font-black transition whitespace-nowrap shrink-0'
    : 'h-[38px] px-2.5 rounded-xl bg-obsidian border border-slate-700 hover:border-hexCyan text-slate-300 hover:text-hexCyan text-[11px] font-extrabold transition whitespace-nowrap shrink-0';
}

function commitPickerEnemySwap(srcIdx, dstIdx) {
  if (srcIdx === dstIdx || srcIdx < 0 || dstIdx < 0 || srcIdx >= 5 || dstIdx >= 5) return false;
  const srcChamp = state.enemies[srcIdx];
  const dstChamp = state.enemies[dstIdx];
  if (!srcChamp && !dstChamp) return false;
  state.enemies[srcIdx] = dstChamp;
  state.enemies[dstIdx] = srcChamp;
  state.pickerSwapMode = false;
  state.pickerSwapSourceIdx = null;
  state.swapEnemyMode = false;
  state.swapEnemySourceIdx = null;
  if (state.pickerTarget?.type === 'enemy') {
    state.pickerTarget.slotIndex = dstIdx;
    state.pickerRoleFilter = ENEMY_SLOT_LANES[dstIdx] || 'All';
    setPickerSearchOpen(false);
    updatePickerHeaderTitle();
    renderPickerEnemyChain();
    renderPickerGrid();
    const pg = document.getElementById('picker-grid');
    if (pg) pg.scrollTop = 0;
  }
  renderDraftBoard();
  refreshLiveAnalysisIfOpen();
  const srcLane = ENEMY_SLOT_LANES[srcIdx];
  const dstLane = ENEMY_SLOT_LANES[dstIdx];
  if (srcChamp && dstChamp) {
    showToast(`Swapped ${srcChamp.name} (${dstLane}) ⇄ ${dstChamp.name} (${srcLane})`);
  } else if (srcChamp) {
    showToast(`Moved ${srcChamp.name} → Enemy ${dstLane}`);
  }
  return true;
}

function renderPickerEnemyChain() {
  const bar = document.getElementById('picker-enemy-chain');
  if (!bar) return;
  if (state.pickerTarget?.type === 'allyTeam') return renderPickerAllyChain(bar);
  if (state.pickerTarget?.type !== 'enemy') {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  bar.classList.remove('hidden');
  const activeIdx = state.pickerTarget.slotIndex;
  const pickedCount = state.enemies.filter(Boolean).length;
  if (pickedCount === 0 && state.pickerSwapMode) {
    state.pickerSwapMode = false;
    state.pickerSwapSourceIdx = null;
  }
  const swapOn = Boolean(state.pickerSwapMode);
  const swapSrc = state.pickerSwapSourceIdx;

  const chips = ENEMY_SLOT_LANES.map((lane, i) => {
    const champ = state.enemies[i];
    const isCur = i === activeIdx;
    const isSwapSrc = swapOn && swapSrc === i;
    const isSwapTarget = swapOn && swapSrc !== null && swapSrc !== i;
    const cls = isSwapSrc
      ? 'bg-hexGold/25 border-hexGold text-hexGold shadow-goldGlow ring-1 ring-hexGold/70'
      : (isSwapTarget
          ? 'bg-hexCyan/15 border-hexCyan border-dashed text-hexCyan hover:bg-hexCyan/25'
          : (isCur
              ? 'picker-lane-pulse'
              : (champ
                  ? 'bg-card border-emerald-400/55 text-champagne hover:border-hexGold'
                  : 'bg-obsidian border-slate-700/80 text-slate-400 hover:border-hexGold')));
    const laneIconClr = isSwapSrc
      ? 'text-hexGold'
      : (isSwapTarget ? 'text-hexCyan' : (isCur ? 'text-[#FFE8A3]' : 'text-hexGold/90'));
    if (champ) {
      return `
        <div data-picker-chain-slot="${i}" class="inline-flex items-center h-[38px] sm:h-[40px] rounded-xl border transition shrink-0 overflow-hidden ${cls}">
          <button type="button" data-action="picker-jump-enemy-slot" data-slot-idx="${i}" data-picker-chain-drag="${i}" title="${escapeHtml(lane)}: ${escapeHtml(champ.name)} (Drag or ⇄ to swap)" class="picker-chain-drag inline-flex items-center gap-1 sm:gap-1.5 pl-1.5 pr-1 sm:pl-2 sm:pr-1.5 h-full">
            <span class="${laneIconClr} flex items-center justify-center">${renderLaneIcon(lane, 'w-4 h-4 sm:w-[18px] sm:h-[18px]')}</span>
            <span class="w-7 h-7 sm:w-[30px] sm:h-[30px] rounded-lg overflow-hidden border ${(isSwapSrc || isCur) ? 'border-[#FFE07D]' : 'border-hexGold/60'} bg-obsidian shrink-0 inline-block">${renderChampImg(champ)}</span>
          </button>
          ${swapOn ? '' : `<button type="button" data-action="picker-clear-enemy-slot" data-slot-idx="${i}" title="Remove ${escapeHtml(champ.name)}" class="px-1.5 sm:px-2 h-full text-[11px] font-black text-rose-300 hover:text-white hover:bg-threatRed/45 border-l border-slate-700/70 transition leading-none flex items-center justify-center">✕</button>`}
        </div>`;
    }
    return `
      <button type="button" data-picker-chain-slot="${i}" data-action="picker-jump-enemy-slot" data-slot-idx="${i}" title="${isSwapTarget ? `Move into Enemy ${escapeHtml(lane)}` : `Enemy ${escapeHtml(lane)}`}" aria-label="Enemy ${escapeHtml(lane)}" class="inline-flex items-center justify-center w-[40px] sm:w-[44px] h-[38px] sm:h-[40px] rounded-xl border transition shrink-0 ${cls}">
        ${renderLaneIcon(lane, 'w-5 h-5 sm:w-[22px] sm:h-[22px]')}
      </button>`;
  }).join('');

  const swapBtnCls = swapOn
    ? 'bg-hexGold text-obsidian border-hexGold shadow-goldGlow'
    : 'bg-obsidian border-hexGold/55 text-hexGold hover:bg-hexGold/15';
  const swapBtnHtml = pickedCount > 0
    ? `<button type="button" data-action="toggle-picker-swap" title="${swapOn ? 'Cancel lane swap' : 'Swap enemy lanes (or drag champion)'}" class="h-[38px] sm:h-[40px] px-2 sm:px-2.5 rounded-xl border text-[11px] sm:text-xs font-black transition shrink-0 whitespace-nowrap ${swapBtnCls}">${swapOn ? '⇄ ✕' : '⇄'}</button>`
    : '';
  const clearAllBtnHtml = pickedCount > 0
    ? `<button type="button" data-action="picker-clear-all-enemies" title="Clear all picked enemies" class="h-[38px] sm:h-[40px] px-2 sm:px-2.5 rounded-xl border border-threatRed/50 bg-threatRed/10 text-rose-300 hover:bg-threatRed/25 hover:text-white text-[10px] sm:text-[11px] font-black transition shrink-0 whitespace-nowrap">Clear ✕</button>`
    : '';

  bar.innerHTML = `
    <button type="button" data-action="close-picker" title="Back to the draft" aria-label="Back to the draft" class="picker-slim-only shrink-0 h-[38px] w-[34px] rounded-xl border border-slate-700 bg-obsidian text-slate-300 text-sm font-black">←</button>
    <div id="picker-enemy-chain-scroll" class="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 overflow-x-auto py-1 px-0.5">${chips}</div>
    ${clearAllBtnHtml}
    ${swapBtnHtml}
    <button type="button" data-action="picker-done" title="Save picks and return to draft" class="h-[38px] sm:h-[40px] px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-emerald-400 to-hexCyan text-obsidian font-black text-[11px] hover:brightness-110 transition shrink-0 whitespace-nowrap">
      ✓ Done ${pickedCount}/5
    </button>`;
  autoScrollPickerActiveLanes(false);
}

function allyPickerLanes() {
  return ALL_ROLES.filter(lane=>lane!==state.myRole);
}
function draftOwnHero() {
  return state.myChamp || lockedMatchHero(state.matchHeroLock,state.myRole,state.enemies);
}
function normalizeDraftAllies() {
  const own=draftOwnHero();
  const partner=confirmedAllyPartner(state.myRole,state.allyPartner,state.enemies,own);
  if (state.allyPartner?.name!==partner?.name) state.allyPartnerSpell=null;
  state.allyPartner=partner;
  const duo=allyDuoLane(state.myRole);
  const rows=confirmedTeamAllies(state.myRole,state.teamAllies,partner,state.enemies,own);
  state.teamAllies=Object.fromEntries(rows.filter(r=>r.lane!==duo).map(r=>[r.lane,r.hero.name]));
  return rows;
}
function draftAllyAt(lane) {
  return lane===allyDuoLane(state.myRole) ? state.allyPartner : knownDraftHero(state.teamAllies?.[lane]);
}
function allyPickBlocked(name,lane) {
  return name===draftOwnHero()?.name || state.enemies.some(e=>e?.name===name)
    || allyPickerLanes().some(r=>r!==lane&&draftAllyAt(r)?.name===name);
}
function setDraftAlly(lane,hero) {
  if (!allyPickerLanes().includes(lane) || (hero&&allyPickBlocked(hero.name,lane))) return false;
  if (lane===allyDuoLane(state.myRole)) {
    if (state.allyPartner?.name!==hero?.name) state.allyPartnerSpell=null;
    state.allyPartner=hero;
  } else if (hero) state.teamAllies={...state.teamAllies,[lane]:hero.name};
  else delete state.teamAllies[lane];
  return true;
}
// Both slots are written together, including the separate Duo Partner field.
function swapDraftAllies(src, dst) {
  if (src===dst || !allyPickerLanes().includes(src) || !allyPickerLanes().includes(dst)) return false;
  const a=draftAllyAt(src), b=draftAllyAt(dst);
  if (!a) return false;
  const duo=allyDuoLane(state.myRole), team={...state.teamAllies};
  for (const [lane,hero] of [[src,b],[dst,a]]) {
    if (lane===duo) {
      if (state.allyPartner?.name!==hero?.name) state.allyPartnerSpell=null;
      state.allyPartner=hero||null;
    } else if (hero) team[lane]=hero.name;
    else delete team[lane];
  }
  state.teamAllies=team;
  return true;
}
function commitPickerAllySwap(srcIdx,dstIdx) {
  if (state.pickerTarget?.type!=='allyTeam') return false;
  const src=ALL_ROLES[srcIdx], dst=ALL_ROLES[dstIdx], hero=draftAllyAt(src);
  if (!swapDraftAllies(src,dst)) return false;
  state.pickerSwapMode=false; state.pickerSwapSourceIdx=null;
  renderDraftBoard();
  jumpAllyPicker(dst);
  refreshLiveAnalysisIfOpen();
  showToast(`⇄ ${hero.name} → Ally ${dst}`);
  return true;
}
function jumpAllyPicker(lane) {
  if(state.pickerTarget?.type!=='allyTeam'||!allyPickerLanes().includes(lane)) return;
  state.pickerTarget.slotIndex=ALL_ROLES.indexOf(lane);
  state.pickerRoleFilter=lane;
  setPickerSearchOpen(false);
  updatePickerHeaderTitle();
  renderPickerEnemyChain();
  renderPickerGrid();
  document.getElementById('picker-grid').scrollTop=0;
}
function renderPickerAllyChain(bar) {
  const active=ALL_ROLES[state.pickerTarget.slotIndex], rows=allyPickerLanes();
  const count=rows.filter(lane=>draftAllyAt(lane)).length;
  if (!count) {state.pickerSwapMode=false;state.pickerSwapSourceIdx=null;}
  const swapOn=state.pickerSwapMode, src=state.pickerSwapSourceIdx;
  const chips=rows.map(lane=>{
    const h=draftAllyAt(lane), idx=ALL_ROLES.indexOf(lane);
    const isSrc=swapOn&&src===idx, isDst=swapOn&&src!==null&&src!==idx;
    const cls=isSrc?'bg-hexGold/25 border-hexGold text-hexGold shadow-goldGlow ring-1 ring-hexGold/70':isDst?'bg-hexCyan/15 border-hexCyan border-dashed text-hexCyan':lane===active&&!swapOn?'picker-lane-pulse':h?'bg-card border-emerald-400/55 text-champagne':'bg-obsidian border-slate-700/80 text-slate-400';
    return `<div data-picker-chain-slot="${idx}" class="inline-flex items-center h-[38px] sm:h-[40px] rounded-xl border transition shrink-0 overflow-hidden ${cls}"><button type="button" data-action="picker-jump-ally-slot" data-role="${escapeHtml(lane)}" ${h?'data-picker-chain-drag="'+idx+'"':''} title="${escapeHtml(lane)}${h?': '+escapeHtml(h.name)+' (Hold &amp; drag or ⇄ to swap)':''}" aria-label="Ally ${escapeHtml(lane)}${h?': '+escapeHtml(h.name):''}" class="inline-flex items-center gap-1 px-2 h-full ${h?'picker-chain-drag':''}">${renderLaneIcon(lane,'w-5 h-5')}${h?`<span class="w-7 h-7 rounded-lg overflow-hidden shrink-0">${renderChampImg(h)}</span>`:''}</button>${h&&!swapOn?`<button type="button" data-action="picker-clear-ally-slot" data-role="${escapeHtml(lane)}" aria-label="Remove ${escapeHtml(h.name)}" class="px-1.5 h-full text-rose-300 border-l border-slate-700/70">✕</button>`:''}</div>`;
  }).join('');
  const swap=count?`<button type="button" data-action="toggle-picker-ally-swap" aria-pressed="${!!swapOn}" title="${swapOn?'Cancel lane swap':'Swap ally lanes (or hold and drag)'}" class="h-[38px] sm:h-[40px] px-2 sm:px-2.5 rounded-xl border text-[11px] sm:text-xs font-black transition shrink-0 whitespace-nowrap ${swapOn?'bg-hexGold text-obsidian border-hexGold shadow-goldGlow':'bg-obsidian border-hexGold/55 text-hexGold'}">${swapOn?'⇄ ✕':'⇄'}</button>`:'';
  bar.classList.remove('hidden');
  bar.innerHTML=`<button type="button" data-action="close-picker" aria-label="Back to the draft" class="picker-slim-only shrink-0 h-[38px] w-[34px] rounded-xl border border-slate-700 bg-obsidian text-slate-300 text-sm font-black">←</button><div id="picker-enemy-chain-scroll" class="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto py-1 px-0.5">${chips}</div>${swap}<button type="button" data-action="picker-done" title="Save picks and return to draft" class="h-[38px] sm:h-[40px] px-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-hexCyan text-obsidian font-black text-[11px] shrink-0 whitespace-nowrap">✓ Done ${count}/4</button>`;
  autoScrollPickerActiveLanes(false);
}
function updatePickerHeaderTitle() {
  const type = state.pickerTarget?.type || 'myChamp';
  const switcher=document.getElementById('picker-team-switch');
  if(switcher){
    switcher.classList.toggle('hidden',!['allyTeam','enemy'].includes(type));
    switcher.querySelectorAll('[data-team]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.team===type)));
  }
  const partnerLabel = state.myRole === 'Dragon' ? 'Ally Support' : 'Ally ADC';
  const enemySlotLane = ENEMY_SLOT_LANES[state.pickerTarget?.slotIndex || 0] || '#1';
  document.getElementById('picker-title').textContent =
    type === 'allyTeam' ? `Pick Ally ${ALL_ROLES[state.pickerTarget.slotIndex]} (Optional)` : type === 'baseBuild'
      ? `📖 Base • Pick champion`
      : (type === 'myChamp'
          ? `Pick Your Champion (${DB.champions.length})`
          : (type === 'allyPartner'
              ? `Pick ${partnerLabel} (Optional)`
              : `Pick Enemy ${enemySlotLane} (Chain 5/5)`));
}

// A tap counts only on what the finger went down on. The page can redraw, or the picker can open, between the press
// and the click, and that click would pick whatever appeared under the finger. The second half of a double tap on a
// slot is ignored too: nobody finds a champion this soon after the picker opens.
const PICKER_SETTLE_MS = 250;
let _pickerOpenedAt = 0;
let _pressStartedAt = 0;
let _pressedOn = '';
const actionUnder = (target) => {
  const el = target.closest('[data-action]');
  return el ? JSON.stringify(el.dataset) : '';
};
function resetPickerPressGuard() { _pressStartedAt = 0; _pressedOn = ''; }
document.addEventListener('pointerdown', (e) => { _pressStartedAt = Date.now(); _pressedOn = actionUnder(e.target); }, true);
document.addEventListener('pointercancel', resetPickerPressGuard, true);
document.addEventListener('click', (e) => {
  const startedAt = _pressStartedAt, pressedOn = _pressedOn;
  resetPickerPressGuard();
  // A keyboard, screen-reader or programmatic click is not paired with a touch press.
  if (!startedAt || e.detail === 0) return;
  const opening = startedAt < _pickerOpenedAt + PICKER_SETTLE_MS && e.target.closest('#picker-modal');
  if (opening || (pressedOn && pressedOn !== actionUnder(e.target))) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

const pickerTeamSlots = {enemy:null,allyTeam:null};
function switchPickerTeam(type) {
  const current=state.pickerTarget?.type;
  const modal=document.getElementById('picker-modal');
  if(!['enemy','allyTeam'].includes(type)||!['enemy','allyTeam'].includes(current)||type===current||!modal||modal.matches('.hidden, .modal-backdrop-closing'))return;
  pickerTeamSlots[current]=state.pickerTarget.slotIndex;
  const slots=type==='allyTeam'?allyPickerLanes().map(lane=>ALL_ROLES.indexOf(lane)):ENEMY_SLOT_LANES.map((_,i)=>i);
  const at=i=>type==='allyTeam'?draftAllyAt(ALL_ROLES[i]):state.enemies[i];
  const previous=pickerTeamSlots[type];
  const slot=slots.includes(previous)&&!at(previous)?previous:
    slots.find(i=>!at(i))??(slots.includes(previous)?previous:slots[0]);
  if(slot===undefined)return;
  openPicker(type,slot,{keepOpen:true});
}

function openPicker(type, slotIndex, {keepOpen=false}={}) {
  if (type==='allyTeam' && !allyPickerLanes().includes(ALL_ROLES[Number(slotIndex)])) return;
  if (document.getElementById('picker-modal').matches('.hidden, .modal-backdrop-closing')) {
    _pickerOpenedAt = Date.now();
    pickerTeamSlots.enemy=null;pickerTeamSlots.allyTeam=null;
  }
  document.getElementById('picker-modal').classList.remove('choosing-build');
  state.pickerTarget = { type, slotIndex: Number(slotIndex || 0) };
  state.pickerSwapMode = false;
  state.pickerSwapSourceIdx = null;
  if (type === 'myChamp') {
    state.pickerRoleFilter = state.myRole;
  } else if (type === 'allyPartner') {
    state.pickerRoleFilter = state.myRole === 'Dragon' ? 'Support' : 'Dragon';
  } else if (type === 'baseBuild') {
    state.pickerRoleFilter = state.favorites.size > 0 ? 'Favorites' : 'All';
  } else {
    state.pickerRoleFilter = (type==='allyTeam'?ALL_ROLES:ENEMY_SLOT_LANES)[state.pickerTarget.slotIndex] || 'All';
  }
  updatePickerHeaderTitle();
  document.getElementById('picker-modal').classList.toggle('enemy-mode', type === 'enemy' || type === 'allyTeam');
  const autoBtn = document.getElementById('picker-auto-btn');
  autoBtn.classList.toggle('hidden', type !== 'myChamp' && type !== 'allyPartner');
  autoBtn.textContent = type === 'allyPartner' ? 'None (Clear)' : 'AUTO Counter';
  setPickerSearchOpen(false);
  syncPickerSortBtn();
  renderPickerEnemyChain();
  renderPickerGrid();
  if(!keepOpen) animateModalOpen(document.getElementById('picker-modal'));
  document.body.style.overflow = 'hidden';
  autoScrollPickerActiveLanes(true);
  const pickerGridEl = document.getElementById('picker-grid');
  if (pickerGridEl) pickerGridEl.scrollTop = 0;
  // Never auto-open the keyboard on mobile (Portrait, Landscape, or Overlay) — only open on explicit search tap!
  dismissKeyboard();
}

function openNextEnemyPicker() {
  const idx = state.enemies.findIndex(e => !e);
  if (idx !== -1) openPicker('enemy', idx);
}

function dismissKeyboard() {
  try {
    const active = document.activeElement;
    if (active && typeof active.blur === 'function' && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      active.blur();
    }
    const ps = document.getElementById('picker-search');
    if (ps) {
      ps.readOnly = true;
      if (typeof ps.blur === 'function') ps.blur();
      setTimeout(() => { ps.readOnly = false; }, 320);
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.hideKeyboard === 'function') {
      window.AndroidBridge.hideKeyboard();
    }
  } catch (_) {}
}

function closePicker(picked = false, onClosed = null) {
  const wasBaseBuild = state.pickerTarget?.type === 'baseBuild';
  state.pickerSwapMode = false;
  state.pickerSwapSourceIdx = null;
  dismissKeyboard();
  document.body.style.overflow = '';
  animateModalClose(document.getElementById('picker-modal'), () => {
    document.body.style.overflow = '';
    if (typeof onClosed === 'function') onClosed();
  });
  if (!picked && wasBaseBuild && IS_OVERLAY_MODE && window.AndroidBridge && typeof window.AndroidBridge.returnToOverlayBar === 'function') {
    try { window.AndroidBridge.returnToOverlayBar(); } catch (_) {}
  }
}

window.openBaseBuildPickerFromOverlay = function () {
  syncUserPrefs();
  openPicker('baseBuild', 0);
};

// A second step in the existing Base picker. Keep the champion search and scroll position on Back.
function backFromPicker() {
  const target = state.pickerTarget;
  if (target?.type !== 'baseBuild' || !target.champion) return closePicker();
  delete target.champion;
  delete target.lane;
  document.getElementById('picker-modal').classList.remove('choosing-build');
  updatePickerHeaderTitle();
  _pickerOpenedAt = Date.now();
}

function hudBuildOptions(champ, lane, roleKey) {
  const options = [{ id: 'base', label: 'Base' }];
  if (profileEligible(champ, getBaseBuild(champ, roleKey, lane), lane, {enabled:true})) {
    options.push({ id: 'personalized', label: '⚡ Personalized' });
  }
  if (canUseOnHitLane(champ,lane)) options.push({id:'onhit',label:'⚔ On-Hit'});
  const slots = getCustomSlotsFor(champ.name, lane);
  for (const id of CUSTOM_SLOT_IDS) {
    if (!slots[id]) continue;
    const name = String(slots[id].name || '').trim();
    const label = 'Custom ' + id;
    options.push({ id, label: name && name !== label ? label + ' · ' + name : label });
  }
  return options;
}

function showHudBuildChoices(name, preferredLane) {
  const champ = CHAMPS_BY_NAME[name], target = state.pickerTarget;
  if (!champ || target?.type !== 'baseBuild') return;
  dismissKeyboard();
  const lane = champ.lanes.includes(preferredLane) ? preferredLane : champ.lanes[0];
  Object.assign(target, {champion:name, lane});
  const roleKey = lane === champ.lanes[0] ? 'primary' : lane;
  document.getElementById('picker-title').textContent = name + ' · Choose build';
  const panel = document.getElementById('hud-build-choices');
  const options = hudBuildOptions(champ, lane, roleKey);
  panel.innerHTML = `<div class="hud-lanes">${champ.lanes.map(ln =>
    `<button type="button" data-action="hud-build-lane" data-lane="${escapeHtml(ln)}" aria-pressed="${lane === ln}">${escapeHtml(ln)}</button>`
  ).join('')}<span>HUD only</span></div>
  ${options.map(({id,label}) => {
    const result = previewCounterBuild(champ, 'base', roleKey, id);
    const runes = [result.keystone, ...result.primaryRunes, result.secondaryRune];
    const legend = runes.find(n => n?.startsWith('Legend:'));
    const note = [result.keystone, legend?.slice(8)].filter(Boolean).join(' · ');
    const icons = result.items.slice(0,3).map(s =>
      `<span class="hud-build-item" title="${escapeHtml(s.item)}">${renderItemImg(getShopItemName(s.item))}</span>`).join('');
    return `<button type="button" class="hud-build-row" data-action="hud-build-choice" data-choice="${id}">
      <span class="hud-build-label"><strong>${escapeHtml(label)}</strong><small>${escapeHtml(note)}</small></span>
      ${icons}<span aria-hidden="true">›</span></button>`;
  }).join('')}
  ${options.length === 1 ? '<small>No saved Custom builds for this lane.</small>' : ''}`;
  document.getElementById('picker-modal').classList.add('choosing-build');
  panel.scrollTop = 0;
  _pickerOpenedAt = Date.now();
}

function chooseHudBuild(id) {
  const target = state.pickerTarget;
  if (target?.type !== 'baseBuild' || !target.champion) return;
  const champ = CHAMPS_BY_NAME[target.champion], lane = target.lane;
  if (!champ || !champ.lanes.includes(lane)) return;
  const roleKey = lane === champ.lanes[0] ? 'primary' : lane;
  if (!hudBuildOptions(champ, lane, roleKey).some(o => o.id === id)) {
    showHudBuildChoices(champ.name, lane);
    return;
  }
  recordChampPick('my', champ.name);
  delete target.champion;
  delete target.lane;
  closePicker(true);
  pinBaseBuildToOverlay(champ, lane, id);
}

function getPickerSmartScore(c, targetType, roleF, nowMs) {
  const laneKey = (roleF !== 'All' && roleF !== 'Favorites')
    ? roleF
    : (targetType === 'enemy'
        ? (ENEMY_SLOT_LANES[state.pickerTarget?.slotIndex || 0] || c.lanes[0] || '')
        : (c.lanes[0] || ''));
  const recencyBonus = (ts) => {
    if (!ts) return 0;
    const ageHrs = Math.max(0, (nowMs - ts) / 3600000);
    return Math.max(0, 600 - Math.floor(ageHrs * 6));
  };
  const rankInfo = resolveChampRankStats(c, laneKey, state.activeStatsTier || '1');
  const playRate = (rankInfo && typeof rankInfo.play === 'number') ? rankInfo.play : 0;
  const laneTier = (c.tierByLane && c.tierByLane[laneKey]) ? c.tierByLane[laneKey] : c.tier;
  const tierBonus = (TIER_ORDER[laneTier] || 0) * 10;
  let score = (playRate * 30) + tierBonus;

  if (targetType === 'enemy') {
    const elRec = state.pickHistory?.enemyLane?.[`${laneKey}|${c.name}`];
    const eRec = state.pickHistory?.enemy?.[c.name];
    if (elRec && elRec.c > 0) {
      score += 2200 + Math.min(elRec.c * 220, 2200) + recencyBonus(elRec.t);
    } else if (eRec && eRec.c > 0) {
      score += 650 + Math.min(eRec.c * 75, 750) + (recencyBonus(eRec.t) * 0.4);
    }
  } else {
    if (state.favorites.has(c.name)) score += 12000;
    const bKey = targetType === 'allyPartner' || targetType === 'allyTeam' ? 'ally' : 'my';
    const uRec = state.pickHistory?.[bKey]?.[c.name];
    if (uRec && uRec.c > 0) {
      score += 2200 + Math.min(uRec.c * 220, 2200) + recencyBonus(uRec.t);
    }
  }
  return score;
}

function applyPickerSelection(name, opts = {}) {
  if (!name) return;
  const targetType = state.pickerTarget?.type;
  if (targetType === 'baseBuild') {
    const found = CHAMPS_BY_NAME[name] || null;
    const prefLane = (state.pickerRoleFilter !== 'All' && state.pickerRoleFilter !== 'Favorites') ? state.pickerRoleFilter : '';
    if (found) showHudBuildChoices(found.name, prefLane);
    return;
  }
  if (targetType === 'myChamp') {
    const found = CHAMPS_BY_NAME[name] || null;
    state.myChamp = found; state.matchHeroLock = null;
    if (found) {
      state.excludedCounters.delete(found.name);
      recordChampPick('my', found.name);
    }
    closePicker(true);
    renderDraftBoard();
    refreshLiveAnalysisIfOpen();
    return;
  }
  if (targetType === 'allyTeam') {
    const lane=ALL_ROLES[state.pickerTarget.slotIndex], found=knownDraftHero(name);
    if(!found||!setDraftAlly(lane,found)) return;
    state.pickerSwapMode=false; state.pickerSwapSourceIdx=null;
    recordChampPick('ally',found.name);
    renderDraftBoard();
    refreshLiveAnalysisIfOpen();
    const order=allyPickerLanes(), i=order.indexOf(lane);
    const next=[...order.slice(i+1),...order.slice(0,i)].find(r=>!draftAllyAt(r));
    jumpAllyPicker(next || lane);
    return;
  }
  if (targetType === 'allyPartner') {
    const found = knownDraftHero(name);
    if(!found || !setDraftAlly(allyDuoLane(state.myRole), found)) return;
    state.allyPartnerSpell = null;
    if (found) recordChampPick('ally', found.name);
    closePicker(true);
    renderDraftBoard();
    refreshLiveAnalysisIfOpen();
    return;
  }
  if (targetType === 'enemy') {
    state.pickerSwapMode = false;
    state.pickerSwapSourceIdx = null;
    const targetIdx = state.pickerTarget.slotIndex;
    const pickedObj = CHAMPS_BY_NAME[name] || null;
    if (pickedObj) {
      state.enemies.forEach((existing, i) => {
        if (i !== targetIdx && existing && existing.name === pickedObj.name) {
          state.enemies[i] = null;
        }
      });
      recordChampPick('enemy', pickedObj.name, ENEMY_SLOT_LANES[targetIdx] || '');
    }
    const replaced = state.enemies[targetIdx];
    if (replaced && replaced !== pickedObj) state.fedEnemies.delete(replaced.name);
    state.enemies[targetIdx] = pickedObj;
    renderDraftBoard();
    refreshLiveAnalysisIfOpen();

    // Chain Pick: automatically jump to next empty enemy lane until all 5 are filled!
    let nextEmpty = -1;
    for (let step = 1; step < 5; step++) {
      const cand = (targetIdx + step) % 5;
      if (!state.enemies[cand]) {
        nextEmpty = cand;
        break;
      }
    }
    if (nextEmpty !== -1) {
      state.pickerTarget.slotIndex = nextEmpty;
      state.pickerRoleFilter = ENEMY_SLOT_LANES[nextEmpty] || 'All';
      setPickerSearchOpen(false);
      updatePickerHeaderTitle();
      renderPickerEnemyChain();
      renderPickerGrid();
      const pg = document.getElementById('picker-grid');
      if (pg) pg.scrollTop = 0;
    } else {
      // Keep a complete team open. The user can switch to Allies or explicitly press Done.
      setPickerSearchOpen(false);
      updatePickerHeaderTitle();
      renderPickerEnemyChain();
      renderPickerGrid();
      const pg = document.getElementById('picker-grid');
      if (pg) pg.scrollTop = 0;
    }
  }
}

function renderPickerGrid() {
  const q = (document.getElementById('picker-search').value || '').toLowerCase().trim();
  const roleF = state.pickerRoleFilter;
  const targetType = state.pickerTarget?.type || 'myChamp';
  const isSmart = state.pickerSortMode !== 'az';
  const nowMs = Date.now();

  let filtered = DB.champions.filter(c => {
    const matchName = !q || c.name.toLowerCase().includes(q) || c.slug.includes(q);
    const matchRole = q ? true : (roleF === 'All' || (roleF === 'Favorites' ? state.favorites.has(c.name) : c.lanes.includes(roleF)));
    const allyLane=targetType==='allyTeam'?ALL_ROLES[state.pickerTarget.slotIndex]:targetType==='allyPartner'?allyDuoLane(state.myRole):null;
    return matchName && matchRole && (!allyLane || !allyPickBlocked(c.name,allyLane));
  });

  const scoreCache = new Map();
  const getScore = (c) => {
    let s = scoreCache.get(c.name);
    if (s === undefined) {
      s = getPickerSmartScore(c, targetType, roleF, nowMs);
      scoreCache.set(c.name, s);
    }
    return s;
  };

  filtered = [...filtered].sort((a, b) => {
    if (q) {
      const an = a.name.toLowerCase();
      const bn = b.name.toLowerCase();
      const aExact = an === q ? 0 : (an.startsWith(q) ? 1 : 2);
      const bExact = bn === q ? 0 : (bn.startsWith(q) ? 1 : 2);
      if (aExact !== bExact) return aExact - bExact;
    }
    if (!q && state.favorites.size && targetType !== 'enemy') {
      const fa = state.favorites.has(a.name) ? 0 : 1;
      const fb = state.favorites.has(b.name) ? 0 : 1;
      if (fa !== fb) return fa - fb;
    }
    if (isSmart) {
      const diff = getScore(b) - getScore(a);
      if (Math.abs(diff) > 0.01) return diff;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });

  state.pickerTopResultName = filtered.length ? filtered[0].name : null;

  const grid = document.getElementById('picker-grid');
  if (!filtered.length) {
    const emptyTxt = (roleF === 'Favorites' && !q)
      ? 'No champions in ★ Favorites yet — tap ☆ on champions in All-Lane Guides to add them to your Pool.'
      : `No champions match "${escapeHtml(q)}".`;
    grid.innerHTML = `<div class="col-span-full text-center py-8 text-slate-400 text-xs">${emptyTxt}</div>`;
    return;
  }
  const LANE_SHORT = ['BAR', 'JGL', 'MID', 'DUO', 'SUP'];
  const pickedEnemyLaneMap = new Map();
  state.enemies.forEach((e, sIdx) => { if (e) pickedEnemyLaneMap.set(e.name, LANE_SHORT[sIdx] || 'ON'); });
  const curAlly = targetType==='allyTeam' ? draftAllyAt(ALL_ROLES[state.pickerTarget.slotIndex]) : null;
  const curEnemyLane = targetType === 'enemy' ? (ENEMY_SLOT_LANES[state.pickerTarget?.slotIndex || 0] || '') : '';

  grid.innerHTML = filtered.map((c, idx) => {
    const pickedLaneTag = targetType === 'enemy' ? (pickedEnemyLaneMap.get(c.name) || '') : '';
    const isPickedEnemy = Boolean(pickedLaneTag);
    const isPickedAlly = c.name===curAlly?.name;
    const isEnterTop = Boolean(q && idx === 0);
    const isFrequentEnemy = targetType === 'enemy' && isSmart && !q && Boolean(state.pickHistory?.enemyLane?.[`${curEnemyLane}|${c.name}`]?.c);
    const frameCls = isPickedAlly ? 'border-2 border-emerald-400' : isEnterTop
      ? 'border-2 border-hexCyan ring-2 ring-hexCyan/55 shadow-cyanGlow'
      : (isPickedEnemy
          ? 'border-2 border-threatRed/90'
          : (isFrequentEnemy
              ? 'border-[1.5px] border-hexCyan/75 group-hover:border-hexCyan'
              : 'border-[1.5px] border-hexGold/45 group-hover:border-hexCyan'));
    const nameCls = isPickedAlly ? 'text-emerald-300 font-bold' : isEnterTop
      ? 'text-hexCyan font-extrabold'
      : (isPickedEnemy ? 'text-rose-300 font-bold' : 'text-champagne/95 font-semibold group-hover:text-hexCyan');
    return `
    <button type="button" data-action="pick-champ" data-champ-name="${escapeHtml(c.name)}" class="group flex flex-col items-center gap-1 min-w-0 focus:outline-none">
      <div class="relative w-full aspect-square rounded-lg overflow-hidden bg-obsidian ${frameCls} transition">
        <div class="w-full h-full ${isPickedEnemy ? 'opacity-55' : ''}">${renderChampImg(c)}</div>
        ${isEnterTop
          ? '<span class="absolute top-1 right-1 px-1 py-0.5 rounded bg-hexCyan text-obsidian text-[8px] font-black leading-none shadow pointer-events-none">↵</span>'
          : (isPickedEnemy
              ? `<span class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-threatRed text-[8px] font-black text-white leading-none shadow pointer-events-none">${pickedLaneTag}</span>`
              : (isFrequentEnemy ? '<span class="absolute top-1 right-1 px-1 py-0.5 rounded bg-obsidian/85 border border-hexCyan/70 text-[8px] font-black text-hexCyan leading-none pointer-events-none">↻</span>' : ''))}
      </div>
      <span class="text-[9.5px] sm:text-[10px] ${nameCls} truncate w-full text-center leading-tight transition">${escapeHtml(c.name)}</span>
    </button>`;
  }).join('');
}


function renderTeamFitFields() {
  const fields=document.getElementById('team-fit-fields'); if(!fields) return;
  const lane=state.myRole, duo=allyDuoLane(lane), rows=normalizeDraftAllies();
  const picked=new Map(rows.map(r=>[r.lane,r.hero]));
  state.teamFitNeed=normalizeTeamFitNeed(state.teamFitNeed);
  const quick=document.getElementById('team-fit-quick');
  if(quick) quick.innerHTML=[['auto','Auto'],['magic','Need AP'],['physical','Need AD'],['frontline','Need Frontline'],['balanced','Balanced']].map(([id,label])=>{
    const active=state.teamFitNeed===id;
    return `<button type="button" data-action="set-team-fit-need" data-need="${id}" aria-pressed="${active}" class="px-2 py-1.5 rounded-lg border text-[10px] font-bold ${active?'bg-emerald-500/20 border-emerald-400 text-emerald-200':'bg-obsidian border-slate-700 text-slate-300'}">${label}</button>`;
  }).join('');
  // Every row opens the image grid already used for enemy picks. The existing Duo control remains independent.
  fields.innerHTML=allyPickerLanes().filter(r=>r!==duo).map(role=>{
    const h=picked.get(role);
    return `<div class="flex items-center gap-2 text-xs text-slate-300"><button type="button" data-action="open-picker" data-picker-type="allyTeam" data-slot-index="${ALL_ROLES.indexOf(role)}" data-ally-lane="${escapeHtml(role)}" class="flex flex-1 min-w-0 items-center gap-2 p-2 rounded-lg bg-obsidian border border-slate-700 text-left">${renderLaneIcon(role,'w-5 h-5')}<span class="font-bold">${escapeHtml(role)}</span>${h?`<span class="w-7 h-7 rounded-lg overflow-hidden shrink-0">${renderChampImg(h)}</span>`:''}<span class="flex-1 min-w-0 truncate">${h?escapeHtml(h.name):'Unknown'}</span><span class="text-emerald-300 font-bold">Select</span></button>${h?`<button type="button" data-action="clear-team-ally" data-role="${escapeHtml(role)}" aria-label="Clear ${escapeHtml(role)}" class="px-2 py-1.5 text-rose-300 font-bold">✕</button>`:''}</div>`;
  }).join('');
  document.getElementById('team-fit-count').textContent=`(${rows.length}/4)`;
}
