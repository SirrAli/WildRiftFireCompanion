/** The base build with everything the lane itself changes: support starter, Smite and lane spells. */
function startCounterBuild(champObj, threatSet, roleKey, draftCtx) {
  const ctx = { champObj, threatSet, draftCtx, heldBack: [], overLimit: [] };
  const activeLane = (draftCtx && draftCtx.myRole)
    ? draftCtx.myRole
    : ((roleKey && roleKey !== 'primary') ? roleKey : (champObj.lanes[0] || ''));
  // Without anything to counter this is the Base build, which stays exactly as the site has it.
  const isCounter = threatSet.size > 0 || draftCtx?.enemies?.length > 0;
  const laneBase = getBaseBuild(champObj, roleKey, activeLane);
  let base = isCounter ? getRecommendedBuild(champObj, roleKey, activeLane) : laneBase;
  const profile = normalizeAdcPlaystyle(draftCtx && Object.hasOwn(draftCtx,'playstyle') ? draftCtx.playstyle : state.adcPlaystyle);
  let mode = getActiveLoadoutMode(champObj.name, activeLane, profile, draftCtx?.loadoutMode);
  if (mode === 'personalized' && !profileEligible(champObj, base, activeLane, {...profile, enabled:true})) mode = 'base';
  // Player-owned presets keep their existing rune choices; only automatic builds get matchup keystones.
  const keystoneDecision = isCounter && (mode === 'base' || mode === 'personalized')
    ? chooseDraftKeystone(champObj, activeLane, laneBase, draftCtx, threatSet) : null;
  if (keystoneDecision) base = matchupRuneBase(champObj, roleKey, activeLane, laneBase, keystoneDecision);
  ctx.keystoneDecision = keystoneDecision;
  if (draftCtx || mode === 'personalized') draftCtx = {...draftCtx, loadoutMode:mode, playstyle:{...profile, enabled:mode === 'personalized'}};
  const lock = draftCtx?.strategyLock;
  if (lock?.loadoutMode && lock.loadoutMode !== mode) draftCtx.strategyLock = null;
  ctx.draftCtx = draftCtx;
  let b = getEffectiveBuild(champObj, roleKey, activeLane, mode, base);
  ctx.onHitPreset = b.loadoutMode === 'onhit';
  if (ctx.onHitPreset) {
    ctx.strategy = 'On-Hit: items 1–4 are fixed in order; only item 5 can counter the enemy.';
  } else if (!b.isCustom && activeLane === 'Dragon' && draftCtx?.strategyLock && lock.champ === champObj.name && lock.lane === activeLane
      && lock.team === (draftCtx.enemies || []).map(e => e.name).sort().join()
      && Array.isArray(lock.core) && lock.core.length === 5 && new Set(lock.core).size === 5 && sameNames(lock.core, b.core)) {
    b = { ...b, core: lock.core.slice(), measuredNotes: (b.measuredNotes || []).filter(n => !n.startsWith('Items:')) };
    // Only use this as a constraint on newly generated legal candidates, never as item input.
    if (Array.isArray(lock.profileOpening) && lock.profileOpening.length === 3) ctx.lockedProfileOpening = lock.profileOpening;
    ctx.strategy = 'In-game: keeping the previously selected core order; counter slots can adapt.';
  } else {
    const adaptive = measuredTankStart(champObj, activeLane, b, threatSet, draftCtx);
    if (adaptive) { b = adaptive.build; ctx.strategy = adaptive.reason; }
  }
  const buildProfile = inferEffectiveBuildProfile(champObj, b, activeLane);
  const effArchetype = buildProfile.archetype;
  const group = buildProfile.group;
  const items = b.core.map((name,idx) => ({
    item: name,
    origItem: name,
    swapped: false,
    locked: ctx.onHitPreset && idx < 4,
    reason: ctx.onHitPreset && idx < 4 ? 'Fixed On-Hit core · Slot #' + (idx+1) : ''
  }));
  ctx.bootT2 = b.bootT2;
  ctx.bootT3 = b.bootT3;
  ctx.bootSwapped = false;
  ctx.bootReason = '';

  // Full Rune state (Keystone + 3 Primary + 1 Secondary) with slot-level locking
  const keystone = b.runes.keystone;
  const primaryRunesObj = b.runes.primary.map(name => ({
    name,
    orig: name,
    swapped: false,
    locked: false,
    reason: ''
  }));
  const secondaryRuneObj = {
    name: b.runes.secondary,
    orig: b.runes.secondary,
    swapped: false,
    locked: false,
    reason: ''
  };
  const runeSwaps = keystoneDecision?.swapped ? [{
    oldRune: keystoneDecision.oldRune, newRune: keystoneDecision.name,
    slotType: 'keystone', reason: keystoneDecision.reason
  }] : [];

  // Detect Primary Tree by majority vote of the 3 primary runes
  const treeCounts = {};
  b.runes.primary.forEach(rn => {
    const tr = RUNE_ICON_MAP[rn]?.tree;
    if (tr) treeCounts[tr] = (treeCounts[tr] || 0) + 1;
  });
  const primaryTree = Object.entries(treeCounts).sort((a, z) => z[1] - a[1])[0]?.[0] || 'Precision';

  const notes = ctx.strategy ? [ctx.strategy] : [];
  if (keystoneDecision?.swapped) notes.push('Keystone: ' + keystoneDecision.oldRune + ' → ' + keystoneDecision.name + '. ' + keystoneDecision.reason);
  const isJungleRole = activeLane === 'Jungle';
  const isSupportRole = activeLane === 'Support';

  // If a non-Support lane inherited an altBuild (e.g., Morgana Jungle -> Mid build), note it clearly
  const rawBaseForCheck = getBaseDefaultBuild(champObj, roleKey, activeLane);
  if (activeLane && activeLane !== 'Support' && !b.isCustom && rawBaseForCheck !== champObj.build && (!champObj.altBuilds || champObj.altBuilds[activeLane] !== rawBaseForCheck)) {
    notes.push(`${activeLane} Role: Using carry/lane build instead of Support starter build.`);
  }
  if (buildProfile.switched && threatSet.size > 0) {
    const profLabel = b.isCustom ? 'Custom Build Profile' : 'Live Build Profile';
    notes.push(`${profLabel}: Detected ${effArchetype} build — counter swaps adapted automatically.`);
  }

  // Strip Support starter items (Black Mist Scythe / Bulwark of the Mountain) if NOT playing Support
  const isPureBaseMode = threatSet.size === 0 && (!draftCtx || !Array.isArray(draftCtx.enemies) || draftCtx.enemies.filter(Boolean).length === 0);
  if (activeLane && activeLane !== 'Support') {
    const fallbackPools = {
      AP: ['Infinity Orb', 'Malignance', 'Blackfire Torch', "Zhonya's Hourglass", "Banshee's Veil", "Rabadon's Deathcap"],
      ENCHANTER: ["Luden's Echo", 'Infinity Orb', 'Malignance', 'Cosmic Drive', "Rabadon's Deathcap"],
      TANK: ['Sunfire Aegis', 'Hollow Radiance', 'Heartsteel', 'Unending Despair', "Amaranth's Twinguard"],
      ADC: ['Infinity Edge', 'Essence Reaver', 'The Collector', 'Bloodthirster', 'Stormrazor'],
      AD_MELEE: ['Eclipse', 'Sundered Sky', "Death's Dance", 'Black Cleaver', 'Guardian Angel']
    };
    const pool = fallbackPools[group] || fallbackPools.AP;
    const starterIdx = items.findIndex(slot => SUPPORT_STARTER_ITEMS.has(slot.item));
    if (starterIdx !== -1) {
      const oldStarter = items[starterIdx].item;
      const replacement = pool.find(cand => !items.some(x => x.item === cand)) || pool[0];
      // Remove Support starter so true core #1 (e.g. Luden's Echo, Stormrazor) shifts to Slot #1!
      items.splice(starterIdx, 1);
      const insertPos = Math.min(2, items.length);
      items.splice(insertPos, 0, {
        item: replacement,
        origItem: oldStarter,
        swapped: !isPureBaseMode,
        locked: false,
        reason: `Non-Support (${activeLane}) build — dropped Support starter & added ${replacement}.`
      });
      notes.push(`${activeLane} Build: Dropped Support starter (${oldStarter}) and added ${replacement}.`);
    }
  } else if (activeLane === 'Support') {
    // Support lane on a Mid/Baron/Jungle primary champion with no dedicated Support altBuild: prepend Support starter
    const hasSupStarter = items.some(slot => SUPPORT_STARTER_ITEMS.has(slot.item));
    if (!b.isCustom && !hasSupStarter && items.length >= 4) {
      const supStarter = (group === 'TANK' || effArchetype === 'AD Bruiser') ? 'Bulwark of the Mountain' : 'Black Mist Scythe';
      items.unshift({
        item: supStarter,
        origItem: items[items.length - 1]?.item || '',
        swapped: !isPureBaseMode,
        locked: true,
        reason: `Support starter item (${supStarter}) for Support lane.`
      });
      if (items.length > 5) items.length = 5;
      notes.push(`Support Build: Added ${supStarter} in Slot #1.`);
    }
  }

  // Summoner Spells state (never touch Flash or Smite!)
  const spellsObj = (b.spells || ['Flash', 'Ignite']).map(name => ({
    name,
    orig: name,
    swapped: false,
    locked: name === 'Flash' || name === 'Smite',
    reason: ''
  }));

  // Enforce mandatory locked Smite for Jungle role (never replaced by Cleanse / Barrier / Ignite!)
  if (isJungleRole) {
    if (!spellsObj.some(s => s.name === 'Smite')) {
      let smIdx = spellsObj.findIndex(s => !s.locked && s.name !== 'Flash');
      if (smIdx === -1) smIdx = spellsObj.findIndex(s => s.name !== 'Flash');
      if (smIdx === -1) smIdx = spellsObj.length - 1;
      if (smIdx >= 0) {
        const oldSp = spellsObj[smIdx].name;
        spellsObj[smIdx].name = 'Smite';
        spellsObj[smIdx].swapped = oldSp !== 'Smite';
        spellsObj[smIdx].locked = true;
        spellsObj[smIdx].reason = 'Mandatory Jungle spell — locked against counter swaps.';
        notes.push(`Jungle Spell: Swapped ${oldSp} → Smite (mandatory & locked for Jungle).`);
      }
    } else {
      spellsObj.forEach(s => { if (s.name === 'Smite') s.locked = true; });
    }
  } else if (activeLane && activeLane !== 'Jungle') {
    // Non-Jungle lane using a Jungle-primary champion: replace Smite
    const smIdx = spellsObj.findIndex(s => s.name === 'Smite');
    if (smIdx !== -1) {
      const laneSpell = activeLane === 'Dragon' ? 'Barrier' : (activeLane === 'Support' ? 'Heal' : 'Ignite');
      spellsObj[smIdx].name = laneSpell;
      spellsObj[smIdx].swapped = !isPureBaseMode;
      spellsObj[smIdx].locked = false;
      spellsObj[smIdx].reason = `${activeLane} lane spell (replaced Jungle Smite).`;
      notes.push(`${activeLane} Spell: Replaced Smite → ${laneSpell}.`);
    }
    // Non-Support solo/duo lane using a Support-primary Base build (e.g. Lux Mid, Karma Mid, Seraphine Mid, Senna Duo): swap Heal
    if (!b.isCustom && activeLane !== 'Support' && champObj.lanes[0] === 'Support' && !(champObj.altBuilds && champObj.altBuilds[activeLane])) {
      const healIdx = spellsObj.findIndex(s => s.name === 'Heal');
      if (healIdx !== -1) {
        const laneSpell = activeLane === 'Dragon' ? 'Barrier' : 'Ignite';
        spellsObj[healIdx].name = laneSpell;
        spellsObj[healIdx].swapped = !isPureBaseMode;
        spellsObj[healIdx].locked = false;
        spellsObj[healIdx].reason = `${activeLane} lane spell (replaced Support Heal).`;
        notes.push(`${activeLane} Spell: Swapped Support Heal → ${laneSpell}.`);
      }
    }
    // Support lane using a Mid/Baron-primary Base build with Barrier/Ghost: swap to Heal
    if (!b.isCustom && activeLane === 'Support' && champObj.lanes[0] !== 'Support' && !(champObj.altBuilds && champObj.altBuilds.Support)) {
      const soloSpIdx = spellsObj.findIndex(s => s.name === 'Barrier' || s.name === 'Ghost' || s.name === 'Teleport');
      if (soloSpIdx !== -1) {
        const oldSp = spellsObj[soloSpIdx].name;
        spellsObj[soloSpIdx].name = 'Heal';
        spellsObj[soloSpIdx].swapped = !isPureBaseMode;
        spellsObj[soloSpIdx].locked = false;
        spellsObj[soloSpIdx].reason = `Support lane spell (replaced ${oldSp}).`;
        notes.push(`Support Spell: Swapped ${oldSp} → Heal.`);
      }
    }
  }

  return Object.assign(ctx, {
    activeLane, b, effArchetype, group, items, keystone, primaryRunesObj, secondaryRuneObj, runeSwaps,
    primaryTree, notes, isJungleRole, isSupportRole, spellsObj
  });
}
