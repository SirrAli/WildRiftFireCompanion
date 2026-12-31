// A synced lane build is only used when every part of it is known to this app version.
// Anything incomplete falls through to the champion's primary build.
function isUsableLaneBuild(b) {
  return Boolean(b
    && Array.isArray(b.core) && b.core.length === 5 && new Set(b.core).size === 5
    && b.core.every(n => ITEMS_BY_NAME[n])
    && ITEMS_BY_NAME[b.bootT2] && ITEMS_BY_NAME[b.bootT3]
    && b.runes && b.runes.keystone && b.runes.secondary
    && Array.isArray(b.runes.primary) && b.runes.primary.length === 3
    && Array.isArray(b.spells) && b.spells.length === 2);
}

// Merge lane builds and countered-by names from a live guide. Lanes or lists the guide
// does not cover keep the data the app already has.
function mergeLiveGuideExtras(champObj, extras, sourceLabel) {
  const lanes = (extras && typeof extras.laneBuilds === 'object' && extras.laneBuilds) || {};
  Object.entries(lanes).forEach(([lane, lb]) => {
    if (!ALL_ROLES.includes(lane) || lane === champObj.lanes?.[0]) return;
    const merged = { verified: true, bootNote: '', ...lb, source: sourceLabel };
    if (!isUsableLaneBuild(merged)) return;
    merged.sustain = computeCustomSustainSummary(merged);
    champObj.altBuilds = { ...(champObj.altBuilds || {}), [lane]: merged };
  });
  const byLane = {};
  Object.entries((extras && extras.counteredByLane) || {}).forEach(([lane, names]) => {
    if (!ALL_ROLES.includes(lane) || !Array.isArray(names)) return;
    const known = Array.from(new Set(names)).filter(n => CHAMPS_BY_NAME[n] && n !== champObj.name);
    if (known.length >= 3) byLane[lane] = known;
  });
  if (Object.keys(byLane).length) {
    champObj.counteredByLane = { ...(champObj.counteredByLane || {}), ...byLane };
    const mainLane = champObj.lanes?.[0];
    const laneOrder = Object.keys(champObj.counteredByLane).sort((a, b) => (b === mainLane) - (a === mainLane));
    champObj.counteredBy = Array.from(new Set(laneOrder.flatMap(ln => champObj.counteredByLane[ln])));
  }
}

// Who counters this champion in the given lane: the site's list for the lane, or else for any lane.
// Where matchups are measured, the measured counters come first and the site only adds champions
// whose matchup is not known.
function getCounteredBy(champObj, lane = '') {
  const own = lane && champObj?.counteredByLane?.[lane];
  const listed = (Array.isArray(own) && own.length) ? own : (champObj?.counteredBy || []);
  const measured = lane ? getMeasuredCounters(champObj, lane) : null;
  if (!measured) return listed;
  const known = champObj.measured[lane].vs;
  return [...measured, ...listed.filter(n => !known[n])].slice(0, COUNTER_LIST_SIZE);
}

function getBaseDefaultBuild(champObj, roleKey, targetLane = '') {
  if (!champObj) return null;
  const lane = targetLane || (roleKey && roleKey !== 'primary' ? roleKey : '');
  if (roleKey && roleKey !== 'primary' && isUsableLaneBuild(champObj.altBuilds?.[roleKey])) {
    return champObj.altBuilds[roleKey];
  }
  if (lane && isUsableLaneBuild(champObj.altBuilds?.[lane])) {
    return champObj.altBuilds[lane];
  }
  // When playing a non-Support lane (e.g., Morgana Jungle) and primary build is a Support starter build,
  // automatically inherit a non-Support altBuild (Mid -> Baron -> Jungle -> Duo) instead of Support!
  const primaryHasSupStarter = (champObj.build?.core || []).some(it => SUPPORT_STARTER_ITEMS.has(it));
  if (lane && lane !== 'Support' && primaryHasSupStarter && champObj.altBuilds) {
    const priority = ['Mid', 'Baron', 'Jungle', 'Dragon'];
    for (const k of priority) {
      const alt = champObj.altBuilds[k];
      if (alt && !(alt.core || []).some(it => SUPPORT_STARTER_ITEMS.has(it))) {
        return alt;
      }
    }
    for (const alt of Object.values(champObj.altBuilds)) {
      if (alt && !(alt.core || []).some(it => SUPPORT_STARTER_ITEMS.has(it))) {
        return alt;
      }
    }
  }
  return champObj.build;
}

/** Whether the site has a guide for this champion in this lane. */
function hasLaneGuide(champObj, lane) {
  return !lane || lane === champObj?.lanes?.[0] || isUsableLaneBuild(champObj?.altBuilds?.[lane]);
}

/** What counter builds start from: the guide's build, with better measured choices in it. */
function getRecommendedBuild(champObj, roleKey, targetLane = '') {
  const lane = targetLane || (roleKey && roleKey !== 'primary' ? roleKey : (champObj?.lanes?.[0] || ''));
  return withMeasuredChoices(getBaseDefaultBuild(champObj, roleKey, targetLane), champObj, lane);
}

/** The build shown as Base: exactly the site's guide. Only a lane without a guide gets measured choices. */
function getBaseBuild(champObj, roleKey, targetLane = '') {
  const lane = targetLane || (roleKey && roleKey !== 'primary' ? roleKey : '');
  return hasLaneGuide(champObj, lane)
    ? getBaseDefaultBuild(champObj, roleKey, targetLane)
    : getRecommendedBuild(champObj, roleKey, targetLane);
}

/**
 * The build in use: the player's active one, or with loadoutMode 'base' the app's own whatever is active.
 * `base` is the app's own build, for a caller that starts from another one than the Base build.
 */
function getEffectiveBuild(champObj, roleKey, targetLane = '', loadoutMode = '', base = getBaseBuild(champObj, roleKey, targetLane)) {
  if (!champObj) return null;
  const resolvedLane = targetLane || (roleKey && roleKey !== 'primary' ? roleKey : (champObj.lanes?.[0] || 'primary'));
  const slots = getCustomSlotsFor(champObj.name, resolvedLane);
  const hasCustom = Object.keys(slots).length > 0;
  const activeMode = getActiveLoadoutMode(champObj.name, resolvedLane, state.adcPlaystyle, loadoutMode);
  if (activeMode === 'onhit') {
    const preset = {...base, core:[...ON_HIT_CORE, ON_HIT_FLEX], source:'On-Hit · Player preset',
      isCustom:false, hasCustomLoadout:hasCustom, loadoutMode:'onhit', activeSlot:'onhit',
      activeSlotLabel:'On-Hit', customSlots:slots, situational:{}, measuredNotes:null,
      runes:getOnHitRunePage(base.runes),
      ...(validBootPair(ON_HIT_BOOTS.bootT2,ON_HIT_BOOTS.bootT3)?ON_HIT_BOOTS:{})};
    preset.sustain = computeCustomSustainSummary(preset);
    return preset;
  }
  const custom = activeMode !== 'base' ? slots[activeMode] : null;
  if (!custom) {
    return {
      ...base,
      isCustom: false,
      hasCustomLoadout: hasCustom,
      loadoutMode: activeMode === 'personalized' ? 'personalized' : 'base',
      activeSlot: 'base',
      activeSlotLabel: `Base ${DB?.patch || '7.3h'} (WRF)`,
      customSlots: slots
    };
  }
  const slotLabel = String(custom.name || `Custom ${activeMode}`).trim() || `Custom ${activeMode}`;
  const merged = {
    ...base,
    verified: true,
    isCustom: true,
    hasCustomLoadout: true,
    loadoutMode: activeMode,
    activeSlot: activeMode,
    activeSlotLabel: slotLabel,
    customSlots: slots,
    source: `★ ${slotLabel}`,
    measuredNotes: null,
    core: custom.core.slice(0, 5),
    bootT2: custom.bootT2 || base.bootT2,
    bootT3: custom.bootT3 || base.bootT3,
    runes: {
      keystone: custom.runes?.keystone || base.runes.keystone,
      primary: Array.isArray(custom.runes?.primary) && custom.runes.primary.length === 3
        ? custom.runes.primary.slice(0, 3)
        : base.runes.primary.slice(0, 3),
      secondary: custom.runes?.secondary || base.runes.secondary
    },
    spells: Array.isArray(custom.spells) && custom.spells.length === 2
      ? custom.spells.slice(0, 2)
      : base.spells.slice(0, 2),
    skillOrder: custom.skillOrder || base.skillOrder
  };
  merged.sustain = computeCustomSustainSummary(merged);
  return merged;
}

function getClassGroup(arch) {
  if (arch === 'AP Mage' || arch === 'AP Assassin' || arch === 'AP Bruiser') return 'AP';
  if (arch === 'Enchanter') return 'ENCHANTER';
  if (arch === 'Tank' || arch === 'Engage Support') return 'TANK';
  if (arch === 'AD Bruiser' || arch === 'AD Assassin') return 'AD_MELEE';
  return 'ADC';
}

// Build-Aware Dynamic Archetype & Class Group Detection (v4.7.0):
// Works on BOTH Live-Synced Base Builds AND all 3 Custom Slots!
// Dynamically adapts counter swaps whenever a Base or Custom Build shifts identity
// (e.g., future-patch Crit <-> On-Hit, AP Malphite, Crit Varus, Bruiser Zed, Tank Karma, Enchanter Lux).
function inferEffectiveBuildProfile(champObj, bObj, activeLane = '') {
  const baseArch = champObj?.archetype || 'Crit';
  const baseGroup = getClassGroup(baseArch);
  if (bObj?.loadoutMode === 'onhit') return {archetype:'On-Hit', group:'ADC', switched:false};
  if (!bObj || !Array.isArray(bObj.core) || !bObj.core.length) {
    return { archetype: baseArch, group: baseGroup, switched: false };
  }
  const ONHIT_SET = new Set(["Guinsoo's Rageblade", "Nashor's Tooth", "Wit's End", 'Terminus', 'Blade of the Ruined King', 'Kraken Slayer']);
  const BRUISER_SET = new Set(['Trinity Force', 'Black Cleaver', 'Sundered Sky', "Sterak's Gage", "Death's Dance", 'Spear of Shojin', 'Hullbreaker', 'Stridebreaker', 'Goredrinker', 'Divine Sunderer', 'Eclipse', "Overlord's Bloodmail"]);
  const ASSASSIN_SET = new Set(["Youmuu's Ghostblade", 'Duskblade of Draktharr', 'Edge of Night', "Serpent's Fang", "Serylda's Grudge", 'The Collector']);

  let apCnt = 0, enchanterCnt = 0, tankCnt = 0, critCnt = 0, onhitCnt = 0, bruiserCnt = 0, assassinCnt = 0, adCnt = 0;
  let hasApBruiserCore = false;

  bObj.core.forEach(nm => {
    const it = ITEMS_BY_NAME[nm];
    if (!it) return;
    const cat = it.category || '';
    const tags = Array.isArray(it.tags) ? it.tags : [];
    const stats = String(it.stats || '').toUpperCase();
    if (tags.includes('STARTER')) return;
    if (cat === 'Support' || tags.includes('ENCHANTER') || (tags.includes('HEAL') && tags.includes('SUPPORT'))) enchanterCnt++;
    if (cat === 'Magic' || tags.includes('AP')) apCnt++;
    if (cat === 'Defense' || tags.includes('TANK')) tankCnt++;
    if (tags.includes('CRIT') || stats.includes('% CRIT')) critCnt++;
    if (tags.includes('ONHIT') || ONHIT_SET.has(nm)) onhitCnt++;
    if (tags.includes('BRUISER') || BRUISER_SET.has(nm)) bruiserCnt++;
    if (tags.includes('ASSASSIN') || ASSASSIN_SET.has(nm)) assassinCnt++;
    if (cat === 'Physical' || cat === 'Marksman' || tags.includes('AD')) adCnt++;
    if (nm === 'Riftmaker' || nm === "Liandry's Torment" || nm === 'Rod of Ages') hasApBruiserCore = true;
  });

  let effArch = baseArch;
  if (enchanterCnt >= 3) {
    effArch = 'Enchanter';
  } else if (apCnt >= 3 || (apCnt >= 2 && adCnt === 0 && tankCnt <= 2 && enchanterCnt <= 1)) {
    if (baseArch === 'AP Mage' || baseArch === 'AP Assassin' || baseArch === 'AP Bruiser') {
      effArch = baseArch;
    } else if (tankCnt >= 1 || (hasApBruiserCore && (baseGroup === 'TANK' || baseGroup === 'AD_MELEE'))) {
      effArch = 'AP Bruiser';
    } else {
      effArch = 'AP Mage';
    }
  } else if (tankCnt >= 4 || (tankCnt >= 3 && apCnt < 2 && adCnt < 2 && bruiserCnt === 0)) {
    effArch = activeLane === 'Support' ? 'Engage Support' : 'Tank';
  } else if (critCnt >= 3) {
    if (baseGroup === 'ADC') effArch = 'Crit';
    else if (baseArch === 'AD Bruiser' || baseArch === 'AD Assassin') effArch = baseArch;
    else effArch = 'Crit';
  } else if (onhitCnt >= 2 && critCnt < 3 && baseGroup === 'ADC') {
    effArch = 'On-Hit';
  } else if (baseGroup === 'ADC' && critCnt <= 1 && onhitCnt <= 1 && (assassinCnt >= 2 || bruiserCnt >= 2)) {
    effArch = 'Caster';
  } else if (baseGroup === 'AD_MELEE') {
    if (bruiserCnt >= 3 && assassinCnt <= 1) effArch = 'AD Bruiser';
    else if (assassinCnt >= 3 && bruiserCnt <= 1) effArch = 'AD Assassin';
  } else if (adCnt >= 3 && (baseGroup === 'TANK' || baseGroup === 'AP' || baseGroup === 'ENCHANTER')) {
    if (critCnt >= 2) effArch = 'Crit';
    else if (assassinCnt >= 2) effArch = 'AD Assassin';
    else effArch = 'AD Bruiser';
  }

  const effGroup = getClassGroup(effArch);
  return {
    archetype: effArch,
    group: effGroup,
    switched: effArch !== baseArch || effGroup !== baseGroup
  };
}
