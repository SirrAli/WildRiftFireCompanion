// =======================================================================
// 10. FLOATING HUD & ANDROID OVERLAY BRIDGE
// =======================================================================
const itemTip = (hint, why) => [hint, why?.answers.replace(/\.$/, ''), reasonLine(why?.basis)].filter(Boolean).join(' • ');

/** What a spare is for, short enough for the corner of its icon in the floating bar. */
const SPARE_BADGES = {
  'ANTI-HEAL': 'HEAL', 'ANTI-SHIELD': 'SHIELD',
  'VS AP': 'MAGIC', 'VS AP/CC': 'MAGIC', 'FLEX MR': 'MAGIC', 'FLEX MR/AS': 'MAGIC',
  'QSS CLEANSE': 'CC', 'CLEANSE ALLY': 'CC', 'SPELL SHIELD': 'CC', TENACITY: 'CC', 'FLEX TENACITY': 'CC',
  'ARMOR PEN': 'TANKS', 'MAGIC PEN': 'TANKS', 'TANK SHRED': 'TANKS', 'ARMOR SHRED': 'TANKS', '%HP SHRED': 'TANKS', '%HP BURN': 'TANKS',
  'VS DIVE': 'BURST', 'VS BURST': 'BURST', 'VS AD': 'BURST', SURVIVE: 'BURST', REVIVE: 'BURST',
  'VS CRIT': 'CRIT', 'VS CRIT/AS': 'CRIT'
};

function buildAndroidOverlayPayload(payload) {
  if (!payload || !payload.champion) return null;
  const c = CHAMPS_BY_NAME[payload.champion];
  const champUrls = getChampUrls(c);
  const makeSlot = (name, isBoot, isSwapped, customTip = '') => {
    const shopName = getShopItemName(name);
    const urls = getItemUrls(shopName);
    return {
      name: String(shopName || ''),
      url: urls.primary,
      fallbackUrl: urls.fallback,
      initials: getInitials(shopName),
      tier: isBoot ? (getWrfItemPurchasePath(name)?.kind === 'boots' ? 'II' : 'III') : '',
      isWr: !urls.primary,
      isBoot: Boolean(isBoot),
      isSwapped: Boolean(isSwapped),
      rushTip: [getShopItemHint(name), customTip || getRushHint(name)].filter(Boolean).join(' • ')
    };
  };
  const makeRuneSlot = (entry) => {
    const nm = typeof entry === 'string' ? entry : (entry?.name || '');
    const sw = typeof entry === 'object' ? Boolean(entry?.swapped) : false;
    const urls = getRuneUrlPair(nm);
    return {
      name: nm,
      url: urls.primary,
      fallbackUrl: urls.fallback,
      initials: getInitials(nm),
      tier: '',
      isWr: !urls.primary,
      isBoot: false,
      isSwapped: sw,
      rushTip: ''
    };
  };
  const makeSpellSlot = (entry) => {
    const nm = typeof entry === 'string' ? entry : (entry?.name || '');
    const sw = typeof entry === 'object' ? Boolean(entry?.swapped) : false;
    const urls = getSpellUrlPair(nm);
    return {
      name: nm,
      url: urls.primary,
      fallbackUrl: urls.fallback,
      initials: getInitials(nm),
      tier: '',
      isWr: !urls.primary,
      isBoot: false,
      isSwapped: sw,
      rushTip: ''
    };
  };
  const swappedFlags = Array.isArray(payload.swappedItems) ? payload.swappedItems : [];
  const slots = (payload.items || []).slice(0, 5).map((n, i) => makeSlot(n, false, Boolean(swappedFlags[i]), itemTip(getRushHint(n), payload.itemWhy?.[i])));
  if (payload.bootT3) {
    const bootFromTip = payload.bootT2 ? `From ${payload.bootT2}` : (c?.build?.bootT2 ? `From ${c.build.bootT2}` : '');
    slots.push(makeSlot(payload.bootT3, true, Boolean(payload.bootSwapped), itemTip(bootFromTip, payload.bootWhy)));
  }
  const spareSlots = Array.isArray(payload.spareItems)
    ? payload.spareItems.slice(0, 3).map(sp => ({
        ...makeSlot(sp.item, false, false, `${sp.tag}: ${sp.reason} (⇄ #${sp.targetIdx + 1} ${sp.replaceItem})`),
        badge: SPARE_BADGES[sp.tag] || 'FLEX',
        swapSlot: sp.targetIdx
      }))
    : [];
  const runes = Array.isArray(payload.runes) ? payload.runes.map(makeRuneSlot) : [];
  const spells = Array.isArray(payload.spells) ? payload.spells.map(makeSpellSlot) : [];
  const skillOrderStr = payload.skillOrder || (c?.build?.skillOrder || '');
  const { seq: skillSeq } = computeWrSkillLevels(skillOrderStr);
  const isDdUnavailChamp = Boolean(c && DD_UNAVAILABLE_CHAMPS.has(c.name));
  const cachedMeta = (c && !isDdUnavailChamp && SKILL_DATA_CACHE[c.ddragonId]) ? SKILL_DATA_CACHE[c.ddragonId] : null;
  const isLocalChamp = isDdUnavailChamp;
  const skills = skillSeq.map(k => {
    const entry = cachedMeta ? cachedMeta[k] : null;
    return {
      name: entry?.name || `Ability ${k}`,
      url: entry?.icon || '',
      fallbackUrl: '',
      initials: k,
      tier: '',
      isWr: isLocalChamp,
      isBoot: false,
      isSwapped: false,
      rushTip: ''
    };
  });
  const opSlider = document.getElementById('hud-opacity');
  return {
    champion: payload.champion,
    champUrl: champUrls.primary,
    champFallbackUrl: champUrls.fallback,
    champInitials: getInitials(payload.champion),
    champDdragonId: isLocalChamp ? '' : (c?.ddragonId || ''),
    ddVer: getDdVer(),
    ddLegacyVer: getLegacyVer(),
    tag: payload.tag || `Base ${DB ? DB.patch : '7.3h'}`,
    sustainShort: payload.sustainShort || '',
    opacity: opSlider ? Number(opSlider.value) : 92,
    slots,
    spareSlots,
    runes,
    spells,
    skills,
    skillOrder: skillOrderStr,
    activeLane: payload.activeLane || (c?.lanes?.[0] || ''),
    availableLanes: Array.isArray(payload.availableLanes) ? payload.availableLanes : (c?.lanes || []),
    preferFullLoadout: Boolean(payload.preferFullLoadout)
  };
}

function buildOverlayPayloadFromAnalysis(res) {
  if (!res?.champ) return null;
  const bObj = res.activeBuildObj || res.champ.build;
  const inventory = state.inGameFocus && typeof inventoryForResult==='function' ? inventoryForResult(res).plan : null;
  const nextText = inventory?.owned.length ? (inventory.next ? 'Next: '+inventory.next : 'Review owned items') : '';
  const runeList = [
    { name: res.keystone, swapped: false },
    ...(res.primaryRunesObj || (res.primaryRunes || []).map(n => ({ name: n, swapped: false }))),
    res.secondaryRuneObj || { name: res.secondaryRune, swapped: false }
  ].filter(x => x && x.name);
  return {
    champion: res.champ.name,
    sustainShort: nextText || res.sustainText.split(/\s+\+\s+/)[0].trim(),
    tag: res.activeTag,
    items: res.items.map(x => x.item),
    swappedItems: res.items.map(x => x.swapped),
    itemWhy: res.items.map(x => x.why),
    bootWhy: res.bootWhy,
    spareItems: Array.isArray(res.spareItems) ? res.spareItems : [],
    bootT2: res.bootT2 || bObj?.bootT2 || res.champ.build.bootT2 || '',
    bootT3: res.bootT3,
    bootSwapped: res.bootSwapped,
    runes: runeList,
    spells: res.spellsObj || [],
    skillOrder: bObj?.skillOrder || res.champ.build.skillOrder || '',
    activeLane: res.activeLane || state.myRole || (res.champ.lanes?.[0] || ''),
    availableLanes: Array.isArray(res.availableLanes) ? res.availableLanes : (res.champ.lanes || []),
    preferFullLoadout: Boolean(res.preferFullLoadout)
  };
}

/** Pins a champion's build with no enemies. loadoutMode 'base' ignores the player's own saved builds. */
function pinBaseBuildToOverlay(champObj, preferredLane = '', loadoutMode = '') {
  if (!champObj) return;
  const lanes = Array.isArray(champObj.lanes) && champObj.lanes.length ? champObj.lanes : ['Mid'];
  const activeLane = (preferredLane && lanes.includes(preferredLane)) ? preferredLane : lanes[0];
  const roleKey = (champObj.altBuilds && champObj.altBuilds[activeLane])
    ? activeLane
    : (activeLane !== lanes[0] ? activeLane : 'primary');
  const bObj = getEffectiveBuild(champObj, roleKey, activeLane, loadoutMode);
  const baseRes = applyThreatsToBuild(champObj, new Set(), roleKey, {
    myRole: activeLane,
    enemies: [],
    allyPartner: null,
    manualThreats: new Set(),
    fedEnemies: new Set(),
    playstyle: loadoutMode === 'base' ? null : state.adcPlaystyle,
    loadoutMode
  });
  const tag = baseRes.playstyle ? 'Personalized' : bObj?.isCustom ? `★ ${(bObj.activeSlotLabel || "CUSTOM").toUpperCase()}` : (lanes.length > 1 ? `BASE ${activeLane.toUpperCase()}` : `BASE ${DB.patch}`);
  const p = buildOverlayPayloadFromAnalysis({
    ...baseRes,
    champ: champObj,
    activeTag: tag,
    activeBuildObj: bObj,
    activeLane,
    availableLanes: lanes,
    preferFullLoadout: true
  });
  const nativeSent = syncToAndroidSystemHud(p);
  draftUnderBase = draftPicks();
  updateHud(p, nativeSent);
  if (!nativeSent) showToast(`${champObj.name} (${activeLane}) ${tag} pinned!`);
}

window.pinBaseBuildForLaneFromOverlay = function (champName, laneName) {
  syncUserPrefs();
  const found = CHAMPS_BY_NAME[champName];
  if (found) pinBaseBuildToOverlay(found, laneName || '', 'base');
};

// While a base build is pinned, the bar keeps it until the player changes the draft or asks for its build.
// Without this, a refresh in the background put the draft's counter build back.
let draftUnderBase = null;
function draftPicks() {
  const name = c => c?.name || '';
  return JSON.stringify([state.myRole, name(state.myChamp), name(state.allyPartner), state.allyPartnerSpell, state.teamAllies || {}, state.inventory || null,
    state.enemies.map(name), [...state.fedEnemies], [...state.manualThreats], [...state.excludedCounters], state.poolOnly, [...(state.favorites || [])].sort()]);
}
const barKeepsBase = () => draftUnderBase === draftPicks();

function syncToAndroidSystemHud(payload) {
  if (!payload?.champion) return false;
  draftUnderBase = null;
  if (window.AndroidBridge && typeof window.AndroidBridge.pinToOverlay === 'function') {
    const data = buildAndroidOverlayPayload(payload);
    if (data) window.AndroidBridge.pinToOverlay(JSON.stringify(data));
    return true;
  }
  return false;
}

function syncOverlayPayloadSilent(payload) {
  if (!payload?.champion) return;
  draftUnderBase = null;
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.updateOverlayPayload === 'function') {
      const data = buildAndroidOverlayPayload(payload);
      if (data) window.AndroidBridge.updateOverlayPayload(JSON.stringify(data));
    }
  } catch (_) {}
}

window.handleAndroidBack = function () {
  if (closeDraftChoice()) return 'handled';
  if (!document.getElementById('item-modal').classList.contains('hidden')) { closeItemModal(); return 'handled'; }
  if (!document.getElementById('build-editor-modal').classList.contains('hidden')) { closeBuildEditor(); return 'handled'; }
  if (!document.getElementById('link-drawer').classList.contains('hidden')) { closeLinkDrawer(); return 'handled'; }
  if (!document.getElementById('picker-modal').classList.contains('hidden')) { closePicker(); return 'handled'; }
  if (!document.getElementById('guide-modal').classList.contains('hidden')) { closeGuideModal(); return 'handled'; }
  if (!IS_OVERLAY_MODE && state.activeTab !== 'guides') { switchTab('guides'); return 'handled'; }
  return 'exit';
};

window.onAndroidOverlayStatus = function (msg) {
  if (msg) showToast(msg, 3000);
};

window.onLiveRankStatsSynced = function (success, payloadOrMsg, silent) {
  if (!success) {
    if (!silent) showToast(`Live stats refresh failed (${payloadOrMsg || 'offline'}) — using bundled stats.`, 2800);
    return;
  }
  try {
    const parsed = JSON.parse(payloadOrMsg);
    if (parsed && parsed.byHeroId) {
      normalizeRankStatsByHeroId(parsed.byHeroId);
      state.liveRankStats = parsed;
      const serialized = JSON.stringify(parsed);
      localStorage.setItem('wrf_live_ranks_v1', serialized);
      localStorage.setItem('wrf_live_ranks_last_check', String(Date.now()));
      _lastSyncedLiveRanksStr = serialized;
      if (parsed.date && DB) {
        const snapData = {};
        DB.champions.forEach(c => {
          const d1 = parsed.byHeroId[String(c.heroId)]?.['1'];
          if (d1) snapData[c.name] = d1;
        });
        state.statsHistoryLocal = (state.statsHistoryLocal || []).filter(s => s.date !== parsed.date);
        state.statsHistoryLocal.push({ date: parsed.date, patch: DB.patch, data: snapData });
        state.statsHistoryLocal = state.statsHistoryLocal.slice(-45);
        try { localStorage.setItem('wrf_stats_history_v1', JSON.stringify(state.statsHistoryLocal)); } catch (_) {}
      }
      syncFlexLanesFromRankStats(parsed.byHeroId);
      renderChampionGrid();
      if (state.activeTab === 'tierlist') renderChampionTierListTab();
      if (state.activeTab === 'stats') renderStatsTab();
      const gm = document.getElementById('guide-modal');
      if (gm && !gm.classList.contains('hidden') && state.activeModalChamp) {
        state._preserveGuideScroll = true;
        renderGuideModal();
      }
      if (!silent) {
        showToast(`✓ Updated live Win/Play/Ban rates (${parsed.date || 'Today'})!`, 2600);
      }
    }
  } catch (err) {
    if (!silent) showToast('Could not parse live rank stats.', 2400);
  }
};

// Only clear the automatic overlay in its own WebView. Do not reset the main app draft.
function clearUnavailableDraftHud() {
  if (barKeepsBase()) return;
  if (IS_OVERLAY_MODE) {
    try { window.AndroidBridge?.clearOverlayHud?.(); } catch (_) {}
    updateHud(null);
  } else if (state.hudData && !window.AndroidBridge?.pinToOverlay) {
    updateHud(null);
  }
}
function updateHud(payload, startMinimized = false) {
  state.hudData = payload;
  const hud = document.getElementById('floating-hud');
  const hasNativeOverlay = Boolean(window.AndroidBridge && typeof window.AndroidBridge.pinToOverlay === 'function');
  if (!hud) return;
  if (!IS_OVERLAY_MODE && !hasNativeOverlay && payload) hud.classList.remove('hidden');
  else hud.classList.add('hidden');
  if (!payload) return;

  const c = CHAMPS_BY_NAME[payload.champion];
  document.getElementById('hud-champ-name').textContent = payload.champion;
  document.getElementById('hud-counter-tag').textContent = payload.tag || `Base ${DB ? DB.patch : '7.3h'}`;
  document.getElementById('hud-sustain-tag').textContent = `♥ ${payload.sustainShort || 'Sustain Ready'}`;
  document.getElementById('hud-orb-label').textContent = `${payload.champion} • HUD`;

  const imgHtml = renderChampImg(c);
  document.getElementById('hud-champ-icon').innerHTML = imgHtml;
  document.getElementById('hud-orb-icon').innerHTML = imgHtml;

  const coreHtml = payload.items.slice(0, 5).map((item, idx) => `
    <div class="relative w-9 h-9 rounded-lg overflow-hidden border border-hexGold/55 bg-cardLight shrink-0" title="#${idx + 1}: ${escapeHtml(getShopItemHint(item) || item)}">
      ${renderItemImg(getShopItemName(item))}
      <span class="absolute bottom-0 right-0 px-1 bg-obsidian/90 text-hexCyan text-[8px] font-black rounded-tl">${idx + 1}</span>
    </div>
  `).join('');
  const bootHtml = `<div class="relative w-9 h-9 rounded-lg overflow-hidden border border-hexCyan bg-cardLight shrink-0" title="${escapeHtml(getShopItemHint(payload.bootT3) || payload.bootT3)}">${renderItemImg(getShopItemName(payload.bootT3))}</div>`;
  document.getElementById('hud-slots').innerHTML = coreHtml + bootHtml;

  document.getElementById('hud-expanded').classList.toggle('hidden', startMinimized);
  document.getElementById('hud-orb').classList.toggle('hidden', !startMinimized);
}

function initHudDragging() {
  const hud = document.getElementById('floating-hud');
  const handle = document.getElementById('hud-drag-handle');
  let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    handle.setPointerCapture(e.pointerId);
    const rect = hud.getBoundingClientRect();
    hud.style.left = rect.left + 'px';
    hud.style.top = rect.top + 'px';
    hud.style.right = 'auto';
    hud.style.bottom = 'auto';
    startX = e.clientX; startY = e.clientY; origLeft = rect.left; origTop = rect.top;
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    hud.style.left = Math.max(8, Math.min(window.innerWidth - hud.offsetWidth - 8, origLeft + (e.clientX - startX))) + 'px';
    hud.style.top = Math.max(8, Math.min(window.innerHeight - hud.offsetHeight - 8, origTop + (e.clientY - startY))) + 'px';
  });
  handle.addEventListener('pointerup', () => { dragging = false; });
  handle.addEventListener('pointercancel', () => { dragging = false; });
}
