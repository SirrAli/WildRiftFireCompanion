function applyThreatsToBuild(champObj, threatSet, roleKey = 'primary', draftCtx = null) {
  const activeLane = (draftCtx && draftCtx.myRole)
    ? draftCtx.myRole
    : ((roleKey && roleKey !== 'primary') ? roleKey : (champObj.lanes[0] || ''));
  const b = getEffectiveBuild(champObj, roleKey, activeLane);
  const buildProfile = inferEffectiveBuildProfile(champObj, b, activeLane);
  const effArchetype = buildProfile.archetype;
  const group = buildProfile.group;
  const items = b.core.map(name => ({
    item: name,
    origItem: name,
    swapped: false,
    locked: false,
    reason: ''
  }));
  let bootT2 = b.bootT2;
  let bootT3 = b.bootT3;
  let bootSwapped = false;
  let bootReason = '';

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
  const runeSwaps = [];

  // Detect Primary Tree by majority vote of the 3 primary runes
  const treeCounts = {};
  b.runes.primary.forEach(rn => {
    const tr = RUNE_ICON_MAP[rn]?.tree;
    if (tr) treeCounts[tr] = (treeCounts[tr] || 0) + 1;
  });
  const primaryTree = Object.entries(treeCounts).sort((a, z) => z[1] - a[1])[0]?.[0] || 'Precision';

  const notes = [];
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

  const hasSmite = isJungleRole || spellsObj.some(s => s.name === 'Smite');
  const PROTECTED_STARTERS = SUPPORT_STARTER_ITEMS;
  const isDynamicActiveItem = isWrfActiveItem;
  const getDynamicExclusiveGroups = getWrfExclusiveGroups;
  const isDynamicAntiHeal = isWrfAntiHeal;
  const isDynamicAntiShield = isWrfAntiShield;
  const findExclusiveConflictIdx = findWrfExclusiveConflictIdx;
  const CRIT_ITEMS_25 = new Set([
    'Essence Reaver', 'Fiendhunter Bolts', 'Galeforce', 'Hexoptics C44',
    'Immortal Shieldbow', 'Infinity Edge', "Lord Dominik's Regard",
    'Mortal Reminder', 'Navori Quickblades', 'Phantom Dancer',
    'Rapid Firecannon', "Runaan's Hurricane", 'Stormrazor',
    'The Collector', 'Yun Tal Wildarrows'
  ]);
  const isCritItem = (nm) => {
    if (!nm) return false;
    if (CRIT_ITEMS_25.has(nm)) return true;
    const meta = ITEMS_BY_NAME[nm];
    return Boolean(meta && /\+\d+%\s*Crit/i.test(meta.stats || ''));
  };
  const countCritItems = () => items.reduce((acc, x) => acc + (isCritItem(x.item) ? 1 : 0), 0);
  const baseCritCount = countCritItems();
  const isCritCore2 = items.length >= 2 && isCritItem(items[0]?.item) && isCritItem(items[1]?.item);
  const isCritMeleeBuild = group === 'AD_MELEE' && (baseCritCount >= 2 || items.some(x => x.item === 'Infinity Edge'));
  // Protect >= 75% Crit (3 Crit items) for Crit ADCs, Melee Crit Carries, and Custom Crit Builds!
  const minCritFloor = ((group === 'ADC' && (effArchetype === 'Crit' || baseCritCount >= 3)) || isCritMeleeBuild || (isCritCore2 && baseCritCount >= 2))
    ? Math.min(3, baseCritCount)
    : 0;

  // Lock Legend: Alacrity for ADCs & Crit Carries (both Base & Custom Builds) so counter swaps never strip their core Attack Speed rune
  if (group === 'ADC' || isCritMeleeBuild || isCritCore2) {
    primaryRunesObj.forEach(r => {
      if (r.name === 'Legend: Alacrity') r.locked = true;
    });
    if (secondaryRuneObj.name === 'Legend: Alacrity') {
      secondaryRuneObj.locked = true;
    }
  }

  const placeCounterItem = (itemName, reason, candidateIndices, { protectIE = false, allowCritBreak = false, nonCritOnly = false } = {}) => {
    const existingIdx = items.findIndex(x => x.item === itemName);
    if (existingIdx !== -1) {
      return { status: 'kept', idx: existingIdx, oldItem: null };
    }
    const incomingIsCrit = isCritItem(itemName);
    const curCrit = countCritItems();
    let effectiveIndices = candidateIndices;
    let allowLockedPenSwap = false;
    const exclConflictIdx = findExclusiveConflictIdx(itemName, items.map(x => x.item));
    if (exclConflictIdx !== -1) {
      const isPenConflict = (ARMOR_PEN_PCT_ITEMS.has(itemName) && ARMOR_PEN_PCT_ITEMS.has(items[exclConflictIdx].item))
        || (MAGIC_PEN_PCT_ITEMS.has(itemName) && MAGIC_PEN_PCT_ITEMS.has(items[exclConflictIdx].item));
      const conflictProtected = (items[exclConflictIdx].locked && !isPenConflict)
        || exclConflictIdx === 0
        || ((group === 'ADC' || isCritMeleeBuild || isCritCore2) && exclConflictIdx === 1)
        || (group === 'ENCHANTER' && isSupportRole && exclConflictIdx === 1);
      if (conflictProtected) {
        return { status: LIFELINE_ITEMS.has(itemName) ? 'lifeline_conflict' : 'exclusive_conflict', idx: exclConflictIdx, oldItem: items[exclConflictIdx].item };
      }
      effectiveIndices = [exclConflictIdx];
      if (isPenConflict) allowLockedPenSwap = true;
    }
    let blockedByCritFloor = false;
    const tryPick = (respectProtect, preferNonCritSlot) => {
      for (const idx of effectiveIndices) {
        if (idx < 0 || idx >= items.length) continue;
        const slot = items[idx];
        if (slot.locked && !(allowLockedPenSwap && idx === exclConflictIdx)) continue;
        // Protect foundational core slots across ALL 5 lanes:
        // - ADCs, Crit Melee Carries & any Crit Core-2 Build (Base or Custom): protect Slot #1 & Slot #2 unconditionally
        if ((group === 'ADC' || isCritMeleeBuild || isCritCore2) && (idx === 0 || idx === 1)) continue;
        // - Enchanter Supports: protect Slot #1 (Support starter) & Slot #2 (1st core Enchanter item like Ardent / Helia / Diadem)
        if (group === 'ENCHANTER' && isSupportRole && (idx === 0 || idx === 1)) continue;
        // - All other classes (AP, AD_MELEE, TANK, non-Support Enchanter): protect Slot #1 core identity
        if (idx === 0) continue;
        if (isSupportRole && idx === 0 && PROTECTED_STARTERS.has(slot.item)) continue;
        // Protect capstone multipliers: Infinity Edge (Crit) & Rabadon's Deathcap (AP)
        if ((protectIE || isCritMeleeBuild) && slot.item === 'Infinity Edge') continue;
        if (group === 'AP' && slot.item === "Rabadon's Deathcap") continue;
        const slotIsCrit = isCritItem(slot.item);
        if (nonCritOnly && slotIsCrit) {
          blockedByCritFloor = true;
          continue;
        }
        if (preferNonCritSlot && !incomingIsCrit && slotIsCrit) continue;
        if (!allowCritBreak && minCritFloor > 0 && !incomingIsCrit && slotIsCrit && (curCrit - 1) < minCritFloor) {
          blockedByCritFloor = true;
          continue;
        }
        const old = slot.item;
        items[idx] = {
          item: itemName,
          origItem: slot.origItem,
          swapped: itemName !== slot.origItem,
          locked: true,
          reason
        };
        return { status: 'swapped', idx, oldItem: old };
      }
      return null;
    };
    // When inserting a 0%-Crit counter item into a Crit build, always try unlocked non-Crit flex slots FIRST!
    const picked = (!incomingIsCrit && minCritFloor > 0)
      ? (tryPick(true, true) || tryPick(true, false))
      : tryPick(true, false);
    if (picked) return picked;
    if (blockedByCritFloor) return { status: 'crit_floor', idx: -1, oldItem: null };
    return { status: 'full', idx: -1, oldItem: null };
  };

  const setCounterBoots = (newT2, newT3, reason) => {
    bootT2 = newT2;
    bootT3 = newT3;
    if (b.bootT2 !== newT2) {
      bootSwapped = true;
      bootReason = reason;
      return `Swapped ${b.bootT3} → ${newT3}`;
    }
    bootSwapped = false;
    bootReason = '';
    return `Kept ${newT3} (base boots)`;
  };

  // Rule-valid Wild Rift 7.3h Rune Counter Helper:
  // - If targetRune is already present in primary or secondary -> keeps & locks it (zero duplicates!)
  // - If targetRune belongs to primaryTree -> swaps exact slot (0, 1, or 2) in Primary Tree if unlocked
  // - Otherwise -> swaps Secondary Rune if unlocked
  const applyCounterRune = (targetRune, reason) => {
    const pIdx = primaryRunesObj.findIndex(r => r.name === targetRune);
    if (pIdx !== -1) {
      primaryRunesObj[pIdx].locked = true;
      return { status: 'kept', oldRune: null, newRune: targetRune };
    }
    if (secondaryRuneObj.name === targetRune) {
      secondaryRuneObj.locked = true;
      return { status: 'kept', oldRune: null, newRune: targetRune };
    }
    const meta = RUNE_ICON_MAP[targetRune];
    if (!meta) return { status: 'skip', oldRune: null, newRune: targetRune };
    if (meta.tree === primaryTree && meta.slot >= 0 && meta.slot < primaryRunesObj.length) {
      const slotObj = primaryRunesObj[meta.slot];
      if (slotObj.locked) return { status: 'locked', oldRune: null, newRune: targetRune };
      const old = slotObj.name;
      slotObj.name = targetRune;
      slotObj.swapped = targetRune !== slotObj.orig;
      slotObj.locked = true;
      slotObj.reason = reason;
      runeSwaps.push({ oldRune: old, newRune: targetRune, reason, slotType: 'primary', slotIdx: meta.slot });
      return { status: 'swapped', oldRune: old, newRune: targetRune };
    } else {
      if (secondaryRuneObj.locked) return { status: 'locked', oldRune: null, newRune: targetRune };
      const old = secondaryRuneObj.name;
      secondaryRuneObj.name = targetRune;
      secondaryRuneObj.swapped = targetRune !== secondaryRuneObj.orig;
      secondaryRuneObj.locked = true;
      secondaryRuneObj.reason = reason;
      runeSwaps.push({ oldRune: old, newRune: targetRune, reason, slotType: 'secondary' });
      return { status: 'swapped', oldRune: old, newRune: targetRune };
    }
  };

  const applyCounterSpell = (targetSpell, reason, allowedReplace = []) => {
    if (hasSmite) return { status: 'skip' };
    if (spellsObj.some(s => s.name === targetSpell)) {
      const existing = spellsObj.find(s => s.name === targetSpell);
      existing.locked = true;
      return { status: 'kept', newSpell: targetSpell };
    }
    const idx = spellsObj.findIndex(s => !s.locked && (allowedReplace.length === 0 || allowedReplace.includes(s.name)));
    if (idx === -1) return { status: 'locked' };
    const old = spellsObj[idx].name;
    spellsObj[idx].name = targetSpell;
    spellsObj[idx].swapped = targetSpell !== spellsObj[idx].orig;
    spellsObj[idx].locked = true;
    spellsObj[idx].reason = reason;
    return { status: 'swapped', oldSpell: old, newSpell: targetSpell };
  };

  if (!b.verified) {
    notes.push(`Using Patch ${DB.patch} ${effArchetype} Template — tap WildRiftFire ↗ for exact guide.`);
  }

  // 1. vs Healing (Anti-Heal / Grievous Wounds + Support Ignite Swap — never doubles existing Anti-Heal e.g. Urgot Thornmail)
  if (threatSet.has('healing')) {
    const parts = [];
    const existingGwIdx = items.findIndex(x => isDynamicAntiHeal(x.item));
    if (existingGwIdx !== -1) {
      items[existingGwIdx].locked = true;
      parts.push(`Kept ${items[existingGwIdx].item} (Slot #${existingGwIdx + 1}, 50% Grievous Wounds — no duplicate Anti-Heal)`);
    } else if (group === 'AP' || group === 'ENCHANTER') {
      const r = placeCounterItem('Morellonomicon', '50% Grievous Wounds vs Healing (2550g).', [3, 2, 4, 1]);
      if (r.status === 'swapped') {
        parts.push(`Swapped ${r.oldItem} → Morellonomicon (Slot #${r.idx + 1}, rush Oblivion Orb 800g)`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        parts.push(`Kept Morellonomicon (Slot #${r.idx + 1}, rush Oblivion Orb 800g)`);
      }
    } else if (group === 'TANK') {
      const r = placeCounterItem('Thornmail', '50% Grievous Wounds + 75 Armor.', [2, 3, 4, 1]);
      if (r.status === 'swapped') {
        parts.push(`Swapped ${r.oldItem} → Thornmail (Slot #${r.idx + 1}, rush Bramble Vest 1000g)`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        parts.push(`Kept Thornmail (Slot #${r.idx + 1}, rush Bramble Vest 1000g)`);
      }
    } else if (group === 'AD_MELEE') {
      const hasGw = items.findIndex(x => x.item === 'Chempunk Chainsword' || x.item === 'Mortal Reminder');
      if (hasGw !== -1) {
        items[hasGw].locked = true;
        parts.push(`Kept ${items[hasGw].item} (Slot #${hasGw + 1}, 50% Grievous Wounds)`);
      } else {
        const pick = effArchetype === 'AD Bruiser' ? 'Chempunk Chainsword' : 'Mortal Reminder';
        const r = placeCounterItem(pick, '50% Grievous Wounds vs Healing.', [3, 4, 2, 1]);
        if (r.status === 'swapped') {
          parts.push(`Swapped ${r.oldItem} → ${pick} (Slot #${r.idx + 1}, rush Executioner's 800g)`);
        }
      }
    } else {
      const hasMR = items.findIndex(x => x.item === 'Mortal Reminder');
      if (hasMR !== -1) {
        items[hasMR].locked = true;
        parts.push(`Kept Mortal Reminder (Slot #${hasMR + 1}, rush Executioner's 800g)`);
      } else {
        const lwIdx = items.findIndex(x => ARMOR_PEN_PCT_ITEMS.has(x.item));
        if (lwIdx === 0 || lwIdx === 1) {
          items[lwIdx].locked = true;
          parts.push(`Kept protected Slot #${lwIdx + 1} ${items[lwIdx].item} (avoid double % Armor Pen — sit on Executioner's 800g or let team build Anti-Heal)`);
        } else {
          const penIdx = lwIdx;
          const order = penIdx >= 2 ? [penIdx, 2, 3, 4] : [2, 3, 4];
          const r = placeCounterItem('Mortal Reminder', '50% Grievous Wounds + 30% Armor Pen.', order, { protectIE: true });
          if (r.status === 'swapped') {
            parts.push(`Swapped ${r.oldItem} → Mortal Reminder (Slot #${r.idx + 1}, rush Executioner's 800g)`);
          }
        }
      }
    }
    // Support Spell Counter vs Healing: Ignite (60% Grievous Wounds)
    if (isSupportRole) {
      const sp = applyCounterSpell('Ignite', 'Applies 60% Grievous Wounds & kill pressure vs Healing.', ['Heal', 'Exhaust', 'Barrier']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Ignite (60% Grievous Wounds)`);
      else if (sp.status === 'kept') parts.push(`Spell: Ignite active (60% Grievous Wounds)`);
    }
    if (parts.length) notes.push(`vs Healing: ${parts.join('; ')}.`);
  }

  // 1B. Pre-lock existing Armor/Magic Pen when Heavy Tanks are active across ALL carry classes so CC/Burst/Shields never erase core pen!
  if (threatSet.has('tanks')) {
    if (group === 'ADC') {
      const existingAdcPen = items.findIndex(x =>
        x.item === 'Mortal Reminder' || x.item === "Lord Dominik's Regard" || x.item === 'Terminus' || x.item === "Serylda's Grudge"
      );
      if (existingAdcPen !== -1) items[existingAdcPen].locked = true;
    } else if (group === 'AD_MELEE') {
      const existingMeleePen = items.findIndex(x =>
        x.item === 'Black Cleaver' || x.item === 'Divine Sunderer' || x.item === 'Blade of the Ruined King'
        || x.item === "Serylda's Grudge" || x.item === "Lord Dominik's Regard" || x.item === 'Mortal Reminder' || x.item === 'Terminus'
      );
      if (existingMeleePen !== -1) items[existingMeleePen].locked = true;
    } else if (group === 'AP') {
      const existingApPen = items.findIndex(x => MAGIC_PEN_PCT_ITEMS.has(x.item));
      if (existingApPen !== -1) items[existingApPen].locked = true;
    }
  }

  // 2. vs Heavy Shields (Non-ADC runs immediately; ADC Serpent's Fang deferred after CC/Burst/Tanks so survival & core always win!)
  if (threatSet.has('shields') && group !== 'ADC') {
    if (group === 'AP' || group === 'ENCHANTER') {
      const shieldOrder = group === 'ENCHANTER' ? [4, 3, 2] : [4, 3, 2, 1];
      const r = placeCounterItem("Oceanid's Trident", 'Cuts enemy shields up to 60% (Single) / 45% (AoE).', shieldOrder);
      if (r.status === 'swapped') {
        notes.push(`vs Shields: Swapped ${r.oldItem} → Oceanid's Trident in Slot #${r.idx + 1}.`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        notes.push(`vs Shields: Kept Oceanid's Trident in Slot #${r.idx + 1}.`);
      }
    } else if (group === 'AD_MELEE') {
      const meleeShieldOrder = isCritMeleeBuild ? [4, 3] : [3, 4, 2, 1];
      const r = placeCounterItem("Serpent's Fang", 'Cuts enemy shields up to 60% Melee / 45% Ranged.', meleeShieldOrder, { protectIE: isCritMeleeBuild, nonCritOnly: isCritMeleeBuild });
      if (r.status === 'swapped') {
        notes.push(`vs Shields: Swapped ${r.oldItem} → Serpent's Fang in Slot #${r.idx + 1}.`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        notes.push(`vs Shields: Kept Serpent's Fang in Slot #${r.idx + 1}.`);
      } else if (r.status === 'crit_floor') {
        notes.push(`vs Shields (Crit Core Protected): Flex Serpent's Fang in Slot #5 only if dropping Guardian Angel/Bloodthirster.`);
      }
    } else {
      notes.push(`vs Shields: Coordinate with AD (Serpent's Fang) or AP (Oceanid's Trident).`);
    }
  }

  // 2B. vs Heavy Crit (Randuin's Omen) & High-AS / On-Hit Carries (Frozen Heart)
  // Runs independently of CC/AP/Burst so Tank Supports & Tanks never miss anti-crit itemization!
  const _draftEnemiesEarly = (draftCtx && Array.isArray(draftCtx.enemies)) ? draftCtx.enemies.filter(Boolean) : [];
  const _critEnemies = _draftEnemiesEarly.filter(isCritEnemyChamp);
  const _onHitEnemies = _draftEnemiesEarly.filter(isOnHitOrHighAsEnemy);
  const _pureOnHitEnemies = _draftEnemiesEarly.filter(e => e.archetype === 'On-Hit');

  if (threatSet.has('crit')) {
    const critNames = _critEnemies.map(e => e.name).slice(0, 3).join(', ');
    const critTag = critNames ? ` (${critNames})` : '';
    if (group === 'TANK') {
      const parts = [];
      const r = placeCounterItem("Randuin's Omen", '-30% Crit Damage taken + 75 Armor + 400 HP + Countercurrent MS.', [3, 4, 2, 1]);
      if (r.status === 'swapped') {
        parts.push(`Swapped ${r.oldItem} → Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg)`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        parts.push(`Kept Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg)`);
      }
      // If enemy comp ALSO stacks high Attack Speed (e.g., Jinx + Yasuo / Yone / Ashe), lock Frozen Heart if present or note pairing
      if (_onHitEnemies.length >= 2) {
        const fhIdx = items.findIndex(x => x.item === 'Frozen Heart');
        if (fhIdx !== -1) {
          items[fhIdx].locked = true;
          parts.push(`Kept Frozen Heart (Slot #${fhIdx + 1}, -25% AS Aura)`);
        } else {
          parts.push(`Optional 2nd armor flex: Frozen Heart (-25% AS Aura vs high AS)`);
        }
      }
      notes.push(`vs Heavy Crit${critTag}: ${parts.join('; ')}.`);
    } else if (group === 'AD_MELEE' && effArchetype === 'AD Bruiser' && !isCritEnemyChamp(champObj)) {
      const r = placeCounterItem("Randuin's Omen", '-30% Crit Damage taken + 75 Armor + 400 HP.', [4, 3, 2]);
      if (r.status === 'swapped') {
        notes.push(`vs Heavy Crit${critTag}: Swapped ${r.oldItem} → Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg).`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        notes.push(`vs Heavy Crit${critTag}: Kept Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg).`);
      }
    } else if (group === 'ENCHANTER') {
      const parts = [];
      const activeReservedForCc = threatSet.has('cc') || items.some(x => x.locked && isDynamicActiveItem(x.item));
      const critDefPick = activeReservedForCc ? "Knight's Vow" : 'Locket of the Iron Solari';
      const critDefReason = activeReservedForCc
        ? "+40 Armor + 200 HP & redirects 12% of carry damage (keeps 1-Active slot free for Mikael's Cleanse)."
        : 'Team-wide 250–370 Shield absorbs crit spikes.';
      const r = placeCounterItem(critDefPick, critDefReason, [4, 3, 2, 1]);
      if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${critDefPick} (Slot #${r.idx + 1})`);
      else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept ${critDefPick} (Slot #${r.idx + 1})`); }
      const sp = applyCounterSpell('Exhaust', 'Cuts fed crit carry damage by 40% & slows 35%.', ['Heal', 'Ignite']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Exhaust`);
      else if (sp.status === 'kept') parts.push(`Spell: Exhaust active`);
      notes.push(`vs Heavy Crit${critTag}: ${parts.join('; ')}.`);
    } else if (_draftEnemiesEarly.length === 0) {
      // Single-threat Guide Simulator fallback for non-Tank carries clicking "vs Heavy Crit"
      if (group === 'AP') {
        const r = placeCounterItem("Zhonya's Hourglass", 'Stasis Active + Armor denies fed crit carries.', [4, 3, 2, 1]);
        if (r.status === 'swapped') notes.push(`vs Heavy Crit: Swapped ${r.oldItem} → Zhonya's Hourglass (Slot #${r.idx + 1}).`);
        else if (r.status === 'kept') { items[r.idx].locked = true; notes.push(`vs Heavy Crit: Kept Zhonya's Hourglass (Slot #${r.idx + 1}).`); }
      } else {
        const r = placeCounterItem('Guardian Angel', '+40 Armor + Revive Stasis vs heavy crit spikes.', [4, 3, 2, 1], { protectIE: group === 'ADC' });
        if (r.status === 'swapped') notes.push(`vs Heavy Crit: Swapped ${r.oldItem} → Guardian Angel (Slot #${r.idx + 1}).`);
        else if (r.status === 'kept') { items[r.idx].locked = true; notes.push(`vs Heavy Crit: Kept Guardian Angel (Slot #${r.idx + 1}).`); }
      }
    }
  } else if (group === 'TANK' && (_pureOnHitEnemies.length >= 2 || (_onHitEnemies.length >= 2 && _pureOnHitEnemies.length >= 1))) {
    // Pure On-Hit / High Attack-Speed comp (e.g., Kai'Sa + Master Yi / Vayne + Kayle) -> Frozen Heart (-25% AS Aura) beats Randuin's!
    const asNames = _onHitEnemies.map(e => e.name).slice(0, 3).join(', ');
    const r = placeCounterItem('Frozen Heart', '-25% Enemy Attack Speed Aura + 80 Armor + 20 AH vs On-Hit/AS carries.', [3, 4, 2, 1]);
    if (r.status === 'swapped') {
      notes.push(`vs On-Hit / High AS (${asNames}): Swapped ${r.oldItem} → Frozen Heart (Slot #${r.idx + 1}, -25% AS Aura).`);
    } else if (r.status === 'kept') {
      items[r.idx].locked = true;
      notes.push(`vs On-Hit / High AS (${asNames}): Kept Frozen Heart (Slot #${r.idx + 1}, -25% AS Aura).`);
    }
  }

  // 3. vs Hard CC / Heavy AP / Burst (Items + Boots + Runes + Summoner Spells!)
  const draftEnemyList = (draftCtx && Array.isArray(draftCtx.enemies)) ? draftCtx.enemies.filter(Boolean) : [];
  const draftFedSet = (draftCtx && draftCtx.fedEnemies) ? draftCtx.fedEnemies : new Set();
  const fedEnemyObjs = draftEnemyList.filter(e => draftFedSet.has(e.name));
  const hasFedAp = fedEnemyObjs.some(e => (e.tags || []).includes('ap') || e.archetype === 'AP Mage' || e.archetype === 'AP Assassin' || e.archetype === 'AP Bruiser');
  const hasFedAdBurst = fedEnemyObjs.some(e => ((e.tags || []).includes('burst') || e.archetype === 'AD Assassin') && !(e.tags || []).includes('ap'));
  const hasFedCrit = fedEnemyObjs.some(isCritEnemyChamp);
  const draftApCount = draftEnemyList.filter(e => (e.tags || []).includes('ap')).length + (hasFedAp ? 1 : 0);
  const draftAdBurstCount = draftEnemyList.filter(e => (e.tags || []).includes('burst') && !(e.tags || []).includes('ap')).length + (hasFedAdBurst ? 1 : 0);
  const draftApBurstCount = draftEnemyList.filter(e => (e.tags || []).includes('burst') && (e.tags || []).includes('ap')).length + (hasFedAp && fedEnemyObjs.some(e => (e.tags || []).includes('burst') || e.archetype === 'AP Assassin') ? 1 : 0);
  const isPureHeavyApBurst = (threatSet.has('ap') && draftApCount >= 3 && draftAdBurstCount === 0)
    || (draftApBurstCount >= 2 && draftAdBurstCount === 0)
    || (threatSet.has('ap') && draftApCount >= 3 && draftAdBurstCount <= 1 && !hasFedAdBurst);
  const isPureAdBurst = (draftAdBurstCount >= 2 && draftApBurstCount === 0)
    || (draftAdBurstCount >= 1 && draftApBurstCount === 0 && !threatSet.has('ap'));
  const isCritAdc = group === 'ADC' && effArchetype === 'Crit';
  // Uses top-level SUPPRESSION_CHAMPS (Warwick, Skarner, Mordekaiser, Vi, Sett)
  const hasSuppressionEnemy = draftEnemyList.some(e => SUPPRESSION_CHAMPS.has(e.name));
  const hasMilioAlly = Boolean(draftCtx && draftCtx.allyPartner && draftCtx.allyPartner.name === 'Milio');

  const pickAdcDefensiveItem = (ccActive) => {
    const ccCover = hasMilioAlly ? 'Milio R + Cleanse cover CC' : 'Cleanse + Tenacity cover CC';
    const ccSuffix = ccActive ? ` (${ccCover})` : '';
    if (effArchetype === 'On-Hit') {
      if (isPureHeavyApBurst) {
        return {
          item: "Wit's End",
          reason: `+45 MR + 50% AS + 20% Tenacity vs pure AP burst${ccSuffix}.`
        };
      }
      if (isPureAdBurst) {
        return {
          item: 'Guardian Angel',
          reason: `+40 Armor + Revive Stasis vs AD burst / assassins${ccSuffix}.`
        };
      }
      const twIdx = items.findIndex(x => x.item === "Amaranth's Twinguard");
      if (twIdx !== -1) {
        items[twIdx].locked = true;
        return {
          item: "Amaranth's Twinguard",
          reason: `+20% Tenacity + Bonus Armor/MR vs mixed Burst${ccSuffix}.`
        };
      }
      return {
        item: 'Guardian Angel',
        reason: `+40 Armor + Revive Stasis vs dive & burst${ccSuffix}.`
      };
    }
    if (effArchetype === 'Caster') {
      if (isPureHeavyApBurst) {
        return {
          item: 'Maw of Malmortius',
          reason: `+45 MR + Magic Lifeline Shield + 10% Omni vs pure AP burst${ccSuffix}.`
        };
      }
      return {
        item: 'Guardian Angel',
        reason: `+40 Armor + Revive Stasis vs AD dive / burst${ccSuffix}.`
      };
    }
    // Crit ADC
    if (isPureHeavyApBurst) {
      return {
        item: 'Maw of Malmortius',
        reason: `+45 MR + Magic Lifeline Shield + 10% Omni vs pure AP burst${ccSuffix}.`
      };
    }
    if (isPureAdBurst) {
      return {
        item: 'Guardian Angel',
        reason: `+40 Armor + Revive Stasis vs pure AD burst / assassins${ccSuffix}.`
      };
    }
    const sbIdx = items.findIndex(x => x.item === 'Immortal Shieldbow');
    if (sbIdx !== -1) {
      items[sbIdx].locked = true;
      return {
        item: 'Guardian Angel',
        reason: `+40 Armor + Late-Game Revive alongside Shieldbow${ccSuffix}.`
      };
    }
    return {
      item: 'Immortal Shieldbow',
      reason: `Lifeline Shield (320–550 Ranged) + 25% Crit vs mixed Burst${ccSuffix} — flex GA late-game vs AD dive.`
    };
  };

  if (threatSet.has('cc')) {
    const parts = [];
    let itemPick, itemReason;
    const isApVsAdBurst = group === 'AP' && threatSet.has('burst') && draftAdBurstCount >= 1 && !isPureHeavyApBurst;
    const isAdcBurstOverride = group === 'ADC' && threatSet.has('burst') && !hasSuppressionEnemy;
    const isMeleeCritCarry = group === 'AD_MELEE' && (isCritEnemyChamp(champObj) || items.some(x => x.item === 'Immortal Shieldbow'));
    if (group === 'ENCHANTER') {
      itemPick = "Mikael's Blessing";
      itemReason = 'Active Cleanse + 150–250 Heal for carry.';
    } else if (group === 'AP') {
      if (isApVsAdBurst) {
        itemPick = "Zhonya's Hourglass";
        itemReason = '2.5s Stasis + 40 Armor denies AD burst dive & engage CC.';
      } else {
        itemPick = "Banshee's Veil";
        itemReason = 'Spell Shield blocks engage CC + 105 AP.';
      }
    } else if (group === 'TANK') {
      itemPick = "Amaranth's Twinguard";
      itemReason = '+20% Tenacity + 30% bonus Armor/MR.';
    } else if (group === 'AD_MELEE') {
      if (effArchetype === 'AD Assassin' && !isCritMeleeBuild) {
        itemPick = 'Edge of Night';
        itemReason = 'Spell Shield blocks engage CC + 50 AD + 250 HP.';
      } else if (effArchetype === 'AD Bruiser' && !isMeleeCritCarry && !isCritMeleeBuild) {
        if (threatSet.has('ap') && draftApCount >= 3 && !items.some(x => x.item === "Sterak's Gage")) {
          itemPick = 'Maw of Malmortius';
          itemReason = '+45 MR + Magic Lifeline Shield + 10% Omni vs 3+ AP + CC.';
        } else if (items.some(x => x.item === 'Edge of Night')) {
          itemPick = 'Edge of Night';
          itemReason = 'Spell Shield blocks engage CC + lethality pressure.';
        } else {
          itemPick = "Sterak's Gage";
          itemReason = '+20% Tenacity + 400 HP + Lifeline Shield vs CC & Burst.';
        }
      } else if (isCritMeleeBuild && threatSet.has('burst') && !hasSuppressionEnemy) {
        itemPick = isPureHeavyApBurst ? 'Maw of Malmortius' : 'Guardian Angel';
        itemReason = isPureHeavyApBurst
          ? '+45 MR + Magic Lifeline Shield vs AP burst (Tenacity/Cleanse cover CC).'
          : '+40 Armor + Revive Stasis vs AD dive & burst (Tenacity/Cleanse cover CC).';
      } else {
        itemPick = 'Mercurial Scimitar';
        itemReason = hasSuppressionEnemy
          ? '+10% LS + Active QSS Cleanse vs Suppression (rush QSS 1100g).'
          : '+10% LS + Active QSS Cleanse (rush QSS 1100g).';
      }
    } else if (isAdcBurstOverride) {
      const p = pickAdcDefensiveItem(true);
      itemPick = p.item;
      itemReason = p.reason;
    } else if (group === 'ADC' && !hasSuppressionEnemy && (
      (champObj.name === 'Sivir' && items.some(x => x.item === 'Bloodthirster' || x.item === 'Guardian Angel' || x.item === 'Immortal Shieldbow' || x.item === "Amaranth's Twinguard"))
      || (hasMilioAlly && items.some(x => x.item === 'Guardian Angel' || x.item === "Amaranth's Twinguard"))
    )) {
      const isSivirShield = champObj.name === 'Sivir';
      const keepDef = items.find(x =>
        x.item === 'Guardian Angel' || x.item === "Amaranth's Twinguard"
        || (isSivirShield && (x.item === 'Bloodthirster' || x.item === 'Immortal Shieldbow'))
      );
      itemPick = keepDef.item;
      itemReason = isSivirShield
        ? `Kept ${keepDef.item} — Sivir Spell Shield (E) + Cleanse cover standard CC (flex QSS 1100g vs suppression).`
        : `Kept ${keepDef.item} — Ally Milio R + Cleanse already cover standard CC.`;
    } else {
      itemPick = 'Mercurial Scimitar';
      itemReason = hasSuppressionEnemy
        ? '+10% LS + Active QSS Cleanse vs Suppression (rush QSS 1100g).'
        : '+10% LS + Active QSS Cleanse (rush QSS 1100g).';
    }
    const r = placeCounterItem(itemPick, itemReason, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') {
      const extraTag = itemPick === 'Mercurial Scimitar'
        ? ' (rush QSS 1100g)'
        : (isAdcBurstOverride ? ' (flex QSS 1100g vs suppression)' : '');
      parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})${extraTag}`);
    } else if (r.status === 'kept') {
      items[r.idx].locked = true;
      parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`);
    } else if (r.status === 'exclusive_conflict' && isDynamicActiveItem(itemPick)) {
      const fbPick = group === 'AP' ? "Banshee's Veil" : (group === 'ENCHANTER' ? "Knight's Vow" : (group === 'ADC' ? 'Guardian Angel' : "Sterak's Gage"));
      const rFb = placeCounterItem(fbPick, `Non-active defensive fallback (keeps ${r.oldItem} as your 1 Active item).`, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
      if (rFb.status === 'swapped') parts.push(`Kept Active ${r.oldItem} — Swapped ${rFb.oldItem} → ${fbPick} (Slot #${rFb.idx + 1})`);
      else if (rFb.status === 'kept') { items[rFb.idx].locked = true; parts.push(`Kept Active ${r.oldItem} + ${fbPick} (Slot #${rFb.idx + 1})`); }
      else parts.push(`Kept protected Active ${r.oldItem} (Wild Rift 1-Active limit — skipped ${itemPick})`);
    }

    // Rune counter vs CC: Perseverance (+10% Tenacity + Resists when CC'd)
    const rn = applyCounterRune('Perseverance', '+10% Tenacity & Bonus Armor/MR when CC\'d.');
    if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Perseverance`);
    else if (rn.status === 'kept') parts.push(`Rune: Perseverance active`);

    // Spell counter vs CC / Burst:
    // - Support NEVER takes Cleanse; if Burst is also present, prioritize Exhaust!
    // - Solo/Carry ADC & AP Mages/Assassins (non-Support, non-Smite) take Cleanse.
    if (isSupportRole) {
      if (threatSet.has('burst')) {
        const sp = applyCounterSpell('Exhaust', 'Reduces diver burst by 40% & slows 35%.', ['Heal', 'Ignite', 'Barrier']);
        if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Exhaust (vs Dive/Burst)`);
        else if (sp.status === 'kept') parts.push(`Spell: Exhaust active (vs Dive/Burst)`);
      }
    } else if (group === 'ADC' || effArchetype === 'AP Mage' || effArchetype === 'AP Assassin') {
      const suppressors = draftEnemyList.filter(e => SUPPRESSION_CHAMPS.has(e.name)).map(e => e.name);
      const cleansableCcCnt = draftEnemyList.filter(e => ((e.tags || []).includes('cc') || HEAVY_LOCKDOWN_CC.has(e.name)) && !SUPPRESSION_CHAMPS.has(e.name)).length;
      if (suppressors.length) {
        parts.push(`⚠️ Suppression/Un-cleansable (${suppressors.join(', ')}): Cleanse cannot break Suppression/Knockups — space carefully`);
      }
      if (CC_IMMUNE_CHAMPS.has(champObj.name)) {
        parts.push(`Built-in CC immunity (${champObj.name}) saves Summoner Spell slot`);
        if (threatSet.has('burst')) {
          const spB = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs burst (kit covers CC).', ['Ghost', 'Heal']);
          if (spB.status === 'swapped') parts.push(`Spell: ${spB.oldSpell} → Barrier (vs Burst)`);
        }
      } else if (cleansableCcCnt >= 1 || draftEnemyList.length === 0) {
        const sp = applyCounterSpell('Cleanse', 'Removes cleansable CC & grants 0.25s CC immunity.', ['Barrier', 'Ghost', 'Ignite', 'Heal']);
        if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Cleanse`);
      } else if (threatSet.has('burst')) {
        const spB = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs Burst + Suppression (Cleanse cannot break Suppression).', ['Ghost', 'Heal']);
        if (spB.status === 'swapped') parts.push(`Spell: ${spB.oldSpell} → Barrier (vs Burst/Suppression)`);
      }
    }
    // Secondary Heavy AP MR Pass when BOTH Hard CC and Heavy AP (3+ AP or Fed AP) are active!
    if (threatSet.has('ap') && (draftApCount >= 3 || hasFedAp)) {
      if (group === 'TANK') {
        const mrPick = items.some(x => x.item === 'Force of Nature') ? 'Force of Nature' : 'Kaenic Rookern';
        const rMr = placeCounterItem(mrPick, '+80 MR + 14% Max HP Magic Shield vs 3+ AP + CC.', [4, 3, 2]);
        if (rMr.status === 'swapped') parts.push(`+MR: Swapped ${rMr.oldItem} → ${mrPick} (Slot #${rMr.idx + 1})`);
        else if (rMr.status === 'kept') { items[rMr.idx].locked = true; parts.push(`+MR: Kept ${mrPick} (Slot #${rMr.idx + 1})`); }
      } else if (group === 'AD_MELEE') {
        const alreadyHasMr = items.some(x => x.item === 'Maw of Malmortius' || x.item === 'Force of Nature' || x.item === "Wit's End" || x.item === 'Kaenic Rookern');
        if (!alreadyHasMr) {
          const mrPick = (effArchetype === 'AD Bruiser' && items.some(x => LIFELINE_ITEMS.has(x.item)))
            ? 'Force of Nature'
            : 'Maw of Malmortius';
          const rMr = placeCounterItem(mrPick, mrPick === 'Force of Nature' ? '+60 MR + Move Speed vs 3+ AP (keeps Lifeline).' : '+45 MR + Magic Lifeline Shield vs 3+ AP.', [4, 3]);
          if (rMr.status === 'swapped') parts.push(`+MR: Swapped ${rMr.oldItem} → ${mrPick} (Slot #${rMr.idx + 1})`);
        }
      }
    }
    const ccLabel = ((isAdcBurstOverride || isApVsAdBurst || isSupportRole) && threatSet.has('burst'))
      ? (isPureAdBurst || isApVsAdBurst ? 'vs AD Burst + Hard CC' : 'vs Burst + Hard CC')
      : (threatSet.has('ap') && (draftApCount >= 3 || hasFedAp) ? 'vs Hard CC + Heavy AP' : 'vs Hard CC');
    notes.push(`${ccLabel}: ${parts.join('; ')}.`);
  } else if (threatSet.has('ap')) {
    const parts = [];
    let itemPick, itemReason;
    let apBurstOverride = false;
    if (group === 'TANK') {
      itemPick = items.some(x => x.item === 'Force of Nature') ? 'Force of Nature' : 'Kaenic Rookern';
      itemReason = '+80 MR + 14% Max HP Magic Shield.';
    } else if (group === 'AP' && threatSet.has('burst') && isPureAdBurst) {
      apBurstOverride = true;
      itemPick = "Zhonya's Hourglass";
      itemReason = '2.5s Stasis + 40 Armor denies AD burst dive.';
    } else if (group === 'ENCHANTER') {
      itemPick = 'Locket of the Iron Solari';
      itemReason = '+30 MR + 300 HP + Team-wide 250–370 Shield absorbs AP burst.';
    } else if (group === 'AP') {
      itemPick = "Banshee's Veil";
      itemReason = '+40 MR + Spell Shield.';
    } else if (group === 'ADC' && threatSet.has('burst') && !isPureHeavyApBurst) {
      apBurstOverride = true;
      const p = pickAdcDefensiveItem(false);
      itemPick = p.item;
      itemReason = p.reason;
    } else {
      itemPick = effArchetype === 'On-Hit' ? "Wit's End" : 'Maw of Malmortius';
      itemReason = itemPick === "Wit's End" ? '+45 MR + 50% AS + 20% Tenacity.' : '+45 MR + Magic Lifeline Shield + 10% Omni.';
    }
    const r = placeCounterItem(itemPick, itemReason, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})`);
    else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`); }
    else if (r.status === 'lifeline_conflict') parts.push(`Kept protected ${r.oldItem} in Slot #${r.idx + 1} (Lifeline unique — skipped ${itemPick})`);
    else if (r.status === 'exclusive_conflict' && isDynamicActiveItem(itemPick)) {
      const fbPick = (group === 'AP' || group === 'ENCHANTER') ? "Banshee's Veil" : 'Maw of Malmortius';
      const rFb = placeCounterItem(fbPick, `Non-active MR fallback (keeps ${r.oldItem} as your 1 Active item).`, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
      if (rFb.status === 'swapped') parts.push(`Kept Active ${r.oldItem} — Swapped ${rFb.oldItem} → ${fbPick} (Slot #${rFb.idx + 1})`);
      else if (rFb.status === 'kept') { items[rFb.idx].locked = true; parts.push(`Kept Active ${r.oldItem} + ${fbPick} (Slot #${rFb.idx + 1})`); }
      else parts.push(`Kept protected Active ${r.oldItem} (Wild Rift 1-Active limit — skipped ${itemPick})`);
    }

    // Rune counter vs Heavy AP (or Bone Plating when AD burst is mixed in)
    const apRune = (apBurstOverride && draftAdBurstCount > 0) ? 'Bone Plating' : 'Nullifying Orb';
    const apRuneReason = apRune === 'Bone Plating'
      ? 'Blocks diver burst combo for 1.5s.'
      : 'Grants 60–180 Shield below 35% HP vs AP burst.';
    const rn = applyCounterRune(apRune, apRuneReason);
    if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → ${apRune}`);
    else if (rn.status === 'kept') parts.push(`Rune: ${apRune} active`);

    if (isSupportRole && threatSet.has('burst')) {
      const sp = applyCounterSpell('Exhaust', 'Reduces diver burst by 40% & slows 35%.', ['Heal', 'Ignite', 'Barrier']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Exhaust (vs Dive/Burst)`);
      else if (sp.status === 'kept') parts.push(`Spell: Exhaust active (vs Dive/Burst)`);
    } else if (apBurstOverride && !isSupportRole) {
      const sp = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs assassin burst.', ['Ghost', 'Heal']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Barrier`);
    }
    const apLabel = apBurstOverride ? (isPureAdBurst ? 'vs AD Burst + AP' : 'vs Burst + AP') : 'vs Heavy AP';
    notes.push(`${apLabel}: ${parts.join('; ')}.`);
  } else if (threatSet.has('burst')) {
    const parts = [];
    let itemPick, itemReason;
    if (group === 'AP') {
      itemPick = "Zhonya's Hourglass";
      itemReason = '2.5s Stasis Active denies dive combos.';
    } else if (group === 'ENCHANTER') {
      itemPick = 'Locket of the Iron Solari';
      itemReason = 'Team-wide 250–370 Anti-Burst Shield.';
    } else if (group === 'TANK') {
      if (isPureHeavyApBurst) {
        itemPick = items.some(x => x.item === 'Force of Nature') ? 'Force of Nature' : 'Kaenic Rookern';
        itemReason = '+80 MR + Magic Shield absorbs heavy AP burst.';
      } else if (_critEnemies.length >= 1 || threatSet.has('crit')) {
        itemPick = "Randuin's Omen";
        itemReason = '-30% Crit Damage taken + 75 Armor.';
      } else {
        itemPick = items.some(x => x.item === 'Gargoyle Stoneplate') ? "Amaranth's Twinguard" : 'Gargoyle Stoneplate';
        itemReason = itemPick === 'Gargoyle Stoneplate'
          ? '+45 Armor/MR + Active Shield absorbs non-crit assassin burst.'
          : '+50 Armor/MR + 30% bonus resists vs extended burst dive.';
      }
    } else if (group === 'AD_MELEE') {
      itemPick = items.some(x => x.item === "Death's Dance") ? "Sterak's Gage" : "Death's Dance";
      itemReason = itemPick === "Death's Dance" ? 'Delays 30% burst damage as bleed + heal on takedown.' : 'Lifeline Shield + 20% Tenacity vs dive.';
    } else if (group === 'ADC') {
      const p = pickAdcDefensiveItem(false);
      itemPick = p.item;
      itemReason = p.reason;
    } else {
      itemPick = 'Guardian Angel';
      itemReason = '+40 Armor + Revive Stasis vs Assassins & Late-Game Dive.';
    }
    const r = placeCounterItem(itemPick, itemReason, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})`);
    else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`); }
    else if (r.status === 'lifeline_conflict') parts.push(`Kept protected ${r.oldItem} in Slot #${r.idx + 1} (Lifeline unique — skipped ${itemPick})`);
    else if (r.status === 'exclusive_conflict' && isDynamicActiveItem(itemPick)) {
      const fbPick = group === 'AP' ? (effArchetype === 'AP Bruiser' ? 'Riftmaker' : "Banshee's Veil")
        : (group === 'ENCHANTER' ? "Knight's Vow" : (group === 'TANK' ? "Amaranth's Twinguard" : 'Guardian Angel'));
      const rFb = placeCounterItem(fbPick, `Non-active anti-burst fallback (keeps ${r.oldItem} as your 1 Active item).`, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
      if (rFb.status === 'swapped') parts.push(`Kept Active ${r.oldItem} — Swapped ${rFb.oldItem} → ${fbPick} (Slot #${rFb.idx + 1})`);
      else if (rFb.status === 'kept') { items[rFb.idx].locked = true; parts.push(`Kept Active ${r.oldItem} + ${fbPick} (Slot #${rFb.idx + 1})`); }
      else parts.push(`Kept protected Active ${r.oldItem} (Wild Rift 1-Active limit — skipped ${itemPick})`);
    }

    // Rune counter vs Burst/Dive: Bone Plating (blocks burst combo for 1.5s)
    const rn = applyCounterRune('Bone Plating', 'Blocks burst combo damage for 1.5s.');
    if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Bone Plating`);
    else if (rn.status === 'kept') parts.push(`Rune: Bone Plating active`);

    // Spell counter vs Burst/Dive: Exhaust for Supports, Barrier for Ghost/Heal carries
    if (isSupportRole) {
      const sp = applyCounterSpell('Exhaust', 'Reduces diver damage by 40% & slows 35%.', ['Heal', 'Ignite']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Exhaust`);
    } else if (group === 'ADC' || effArchetype === 'AP Mage') {
      const sp = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs assassin burst.', ['Ghost', 'Heal']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Barrier`);
    }
    notes.push(`vs Burst/Dive: ${parts.join('; ')}.`);
  }

  // 3B. Smart Realistic Boots Engine (All 144 Champions, All 5 Lanes):
  // Keeps core offensive boots (Berserker's / Mana / Dynamism / Ionian / Gluttonous) in balanced matches,
  // and only swaps to defensive boots when enemy CC / AP / AD thresholds truly demand it.
  {
    const draftManual = (draftCtx && draftCtx.manualThreats) ? draftCtx.manualThreats : new Set();
    const isDefBaseBoot = b.bootT2 === 'Plated Steelcaps' || b.bootT2 === "Mercury's Treads";

    if (draftEnemyList.length === 0) {
      // Single-threat Guide Simulator (or manual threats with 0 enemies picked)
      if (threatSet.has('cc')) {
        const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', '30% Tenacity + Magic Shield vs Hard CC.');
        notes.push(`Boots: ${msg}.`);
      } else if (threatSet.has('ap')) {
        const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', '+30 MR + Magic Shield vs Heavy AP.');
        notes.push(`Boots: ${msg}.`);
      } else if (threatSet.has('burst') || threatSet.has('crit')) {
        const reason = threatSet.has('crit')
          ? '-10% AA Dmg + Armor vs Heavy Crit / Auto-Attacks.'
          : '-10% AA Dmg + Physical Shield vs Burst/Dive.';
        const msg = setCounterBoots('Plated Steelcaps', 'Armored Advance', reason);
        notes.push(`Boots: ${msg}.`);
      }
    } else {
      const draftCcCount = draftEnemyList.filter(e => (e.tags || []).includes('cc')).length;
      const draftHeavyCcCount = draftEnemyList.filter(e => HEAVY_LOCKDOWN_CC.has(e.name)).length;
      const draftAdCount = draftEnemyList.filter(e => AD_THREAT_ARCHETYPES.has(e.archetype)).length;

      if (isDefBaseBoot) {
        // Frontliners / Defensive-boot champions dynamically pick Mercs vs Steelcaps for the comp
        const needMercs = (
          draftHeavyCcCount >= 2
          || (draftCcCount >= 3 && draftApCount >= 2)
          || draftApCount >= 3
          || (draftApCount >= 2 && draftApCount >= draftAdCount)
          || draftManual.has('cc')
          || draftManual.has('ap')
        ) && !(draftAdCount >= 4 && draftHeavyCcCount < 2 && draftApCount <= 1) && !(threatSet.has('crit') && draftHeavyCcCount < 2 && draftApCount < 3);

        const needSteel = (
          draftAdCount >= 4
          || (draftAdCount >= 3 && draftAdBurstCount >= 2)
          || (draftAdCount >= 3 && draftApCount <= 1 && draftHeavyCcCount < 2)
          || threatSet.has('crit')
          || draftManual.has('burst')
        );

        if (needMercs) {
          const reason = (draftHeavyCcCount >= 2 || draftManual.has('cc'))
            ? `30% Tenacity + MR vs heavy CC (${draftHeavyCcCount} lockdown / ${draftCcCount} CC).`
            : `+30 MR + Magic Shield vs heavy AP (${draftApCount} AP).`;
          const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', reason);
          notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
        } else if (needSteel) {
          const reason = `-10% AA Dmg + Armor vs AD-heavy comp (${draftAdCount} AD${draftAdBurstCount >= 2 ? `, ${draftAdBurstCount} AD burst` : ''}).`;
          const msg = setCounterBoots('Plated Steelcaps', 'Armored Advance', reason);
          notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
        } else if (threatSet.has('cc') || threatSet.has('ap') || threatSet.has('burst')) {
          notes.push(`Boots: Kept ${b.bootT3} (optimal defensive base boots for this comp).`);
        }
      } else {
        // Offensive / Core-boot champions across ALL lanes (ADC, Mages, Assassins, Enchanters, Fighters)
        const extremeCc = draftHeavyCcCount >= 2 || draftCcCount >= 4 || draftManual.has('cc');
        const extremeAp = draftApCount >= 3 || draftApBurstCount >= 2 || draftManual.has('ap') || hasFedAp;
        const extremeAd = draftAdBurstCount >= 2 || draftAdCount >= 4
          || draftManual.has('crit') || hasFedCrit || hasFedAdBurst
          || (_critEnemies.length >= 2 && draftAdCount >= 3)
          || (draftManual.has('burst') && !(draftApBurstCount >= 2 && draftAdBurstCount === 0));

        if (extremeCc || extremeAp) {
          const reason = extremeCc
            ? `30% Tenacity + MR vs heavy lockdown CC (${draftHeavyCcCount} lockdown / ${draftCcCount} CC).`
            : (draftApBurstCount >= 2
                ? `+30 MR + Magic Shield vs double AP burst (${draftApBurstCount} AP assassins).`
                : `+30 MR + Magic Shield vs heavy AP comp (${draftApCount} AP).`);
          const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', reason);
          notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
        } else if (extremeAd) {
          const reason = (draftManual.has('crit') || _critEnemies.length >= 2)
            ? `-10% AA Dmg + Armor vs Heavy Crit (${_critEnemies.length || 1}+ crit carries).`
            : (draftAdBurstCount >= 2
                ? `-10% AA Dmg + Armor vs heavy AD burst (${draftAdBurstCount} AD assassins/divers).`
                : `-10% AA Dmg + Armor vs Full AD comp (${draftAdCount} AD threats).`);
          const msg = setCounterBoots('Plated Steelcaps', 'Armored Advance', reason);
          notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
        } else if (threatSet.has('cc') || threatSet.has('ap') || threatSet.has('burst') || threatSet.has('poke')) {
          notes.push(`Boots: Kept ${b.bootT3} (base boots — enemy CC/AP/AD below defensive-boot threshold).`);
        }
      }
    }
  }

  // 4. vs Heavy Tanks (Never overwrites locked slots!)
  if (threatSet.has('tanks')) {
    if (group === 'AP') {
      const parts = [];
      const existingPen = items.findIndex(x => MAGIC_PEN_PCT_ITEMS.has(x.item));
      if (existingPen !== -1) {
        items[existingPen].locked = true;
        parts.push(`Kept ${items[existingPen].item} for Magic Pen`);
      } else {
        const rPen = placeCounterItem('Void Staff', '40% Magic Penetration vs MR stackers.', [3, 4, 2]);
        if (rPen.status === 'swapped') parts.push(`Swapped ${rPen.oldItem} → Void Staff (Slot #${rPen.idx + 1})`);
      }
      if (effArchetype !== 'AP Assassin') {
        const rBurn = placeCounterItem("Liandry's Torment", '2% Max HP/s burn melts high-HP tanks.', [3, 4, 2]);
        if (rBurn.status === 'swapped') parts.push(`Swapped ${rBurn.oldItem} → Liandry's Torment (Slot #${rBurn.idx + 1})`);
        else if (rBurn.status === 'kept') { items[rBurn.idx].locked = true; parts.push(`Kept Liandry's Torment (Slot #${rBurn.idx + 1})`); }
      }
      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs targets above 60% HP.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      if (parts.length) notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'AD_MELEE') {
      const parts = [];
      const existingShred = items.findIndex(x =>
        x.item === 'Black Cleaver' || x.item === 'Divine Sunderer' || x.item === 'Blade of the Ruined King'
        || x.item === "Serylda's Grudge" || x.item === "Lord Dominik's Regard" || x.item === 'Mortal Reminder' || x.item === 'Terminus'
      );
      if (existingShred !== -1) {
        items[existingShred].locked = true;
        parts.push(`Kept ${items[existingShred].item} (Slot #${existingShred + 1}) for Armor Pen`);
      } else if (isCritMeleeBuild) {
        const r = placeCounterItem("Lord Dominik's Regard", '+35% Armor Pen + Giant Slayer + 25% Crit.', [3, 4, 2], { protectIE: true });
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Lord Dominik's Regard (Slot #${r.idx + 1})`);
      } else if (effArchetype === 'AD Assassin') {
        const r = placeCounterItem("Serylda's Grudge", '+35% Armor Pen + Slow vs armored targets.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Serylda's Grudge (Slot #${r.idx + 1})`);
      } else {
        const r = placeCounterItem('Black Cleaver', '30% Armor Shred for entire team.', [2, 3, 4, 1]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Black Cleaver (Slot #${r.idx + 1})`);
      }
      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs high-HP frontline.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      if (parts.length) notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'ADC') {
      const parts = [];
      let penItem = items.find(x => x.item === 'Mortal Reminder' || x.item === "Lord Dominik's Regard" || x.item === 'Terminus' || x.item === "Serylda's Grudge");
      if (!penItem) {
        const penPick = effArchetype === 'On-Hit' ? 'Terminus' : "Lord Dominik's Regard";
        const rPen = placeCounterItem(penPick, penPick === 'Terminus' ? '30% Dual Pen + On-Hit.' : '+35% Armor Pen + Giant Slayer.', [2, 3, 4, 1], { protectIE: true });
        if (rPen.status === 'swapped') {
          parts.push(`Swapped ${rPen.oldItem} → ${penPick} (Slot #${rPen.idx + 1})`);
          penItem = items[rPen.idx];
        }
      } else {
        penItem.locked = true;
        parts.push(`Kept ${penItem.item} for Armor Pen`);
      }
      const hpStackerEnemies = draftEnemyList.filter(e => HP_STACKER_TANKS.has(e.name));
      const needsBotrkForCrit = effArchetype !== 'Crit' || draftEnemyList.length === 0 || hpStackerEnemies.length >= 1;
      if (needsBotrkForCrit) {
        const botrkReason = hpStackerEnemies.length
          ? `+12% LS + 7% Current HP On-Hit vs HP stackers (${hpStackerEnemies.map(e => e.name).slice(0, 2).join(', ')}).`
          : '+12% LS + 7% Current HP On-Hit.';
        const rBotrk = placeCounterItem('Blade of the Ruined King', botrkReason, [4, 3, 2, 1], { protectIE: true });
        if (rBotrk.status === 'swapped') parts.push(`Swapped ${rBotrk.oldItem} → Blade of the Ruined King (Slot #${rBotrk.idx + 1})`);
        else if (rBotrk.status === 'kept') { items[rBotrk.idx].locked = true; parts.push(`Kept Blade of the Ruined King (Slot #${rBotrk.idx + 1})`); }
        else if (rBotrk.status === 'crit_floor') parts.push(`Protected 75% Crit core (${penItem ? penItem.item : 'Armor Pen'} + Cut Down shred tanks; flex BotRK only if dropping Slot #5)`);
        else parts.push(`Optional flex: Blade of the Ruined King`);
      } else {
        parts.push(`${penItem ? penItem.item : 'Armor Pen'} + Cut Down shred Armor tanks (kept Slot #5 over BotRK — no high-HP stackers)`);
      }

      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs targets above 60% HP.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'TANK') {
      const hasTankDmg = items.find(x => x.item === 'Abyssal Mask' || x.item === 'Sunfire Aegis' || x.item === 'Hollow Radiance');
      if (hasTankDmg) {
        notes.push(`vs Heavy Tanks: ${hasTankDmg.item} helps win extended frontline fights (flex Abyssal Mask if team is AP-heavy).`);
      } else {
        notes.push(`vs Heavy Tanks (Tip): Flex Abyssal Mask (+12% team magic dmg) or Sunfire Aegis for prolonged tank fights.`);
      }
    }
  }

  // 4B. vs Heavy Shields (Deferred ADC Pass — Survival & Armor Pen take priority over 45% Ranged Serpent's Fang!)
  if (threatSet.has('shields') && group === 'ADC') {
    const r = placeCounterItem(
      "Serpent's Fang",
      'Cuts enemy shields up to 45% (Ranged).',
      [4, 3],
      { protectIE: true, nonCritOnly: minCritFloor > 0 }
    );
    if (r.status === 'swapped') {
      notes.push(`vs Shields: Swapped ${r.oldItem} → Serpent's Fang in Slot #${r.idx + 1}.`);
    } else if (r.status === 'kept') {
      items[r.idx].locked = true;
      notes.push(`vs Shields: Kept Serpent's Fang in Slot #${r.idx + 1}.`);
    } else {
      notes.push(`vs Shields (Core & Defense Protected): Let AD melee carry Serpent's Fang (60% vs 45% Ranged) or AP carry Oceanid's Trident.`);
    }
  }

  // 5. Sustain / vs Poke (Items + Boots + Second Wind / Legend: Bloodline!)
  if (threatSet.has('sustain') || threatSet.has('poke')) {
    if (group === 'ADC') {
      const parts = [];
      const sustainItem = effArchetype === 'On-Hit' ? 'Blade of the Ruined King' : 'Bloodthirster';
      const idx = items.findIndex(x => x.item === sustainItem);
      const existingLS = items.find(x => x.item === 'Blade of the Ruined King' || x.item === 'Mercurial Scimitar' || x.item === 'Bloodthirster');
      const wouldDelayCritCore = minCritFloor > 0 && !isCritItem(sustainItem);
      if (idx > 2 && !wouldDelayCritCore && !items[idx].locked && !items[2].locked) {
        const moved = items.splice(idx, 1)[0];
        moved.swapped = true;
        moved.locked = true;
        moved.reason = 'Moved earlier to Slot #3 for lane/mid sustain.';
        items.splice(2, 0, moved);
        parts.push(`Moved ${sustainItem} earlier to Slot #3`);
      } else if (idx !== -1) {
        items[idx].locked = true;
        parts.push(wouldDelayCritCore && idx > 2
          ? `Kept ${sustainItem} in Slot #${idx + 1} (protects 75% Crit + IE spike — rush Vampiric Scepter 1100g early if needed)`
          : `Kept ${sustainItem} in Slot #${idx + 1}`);
      } else if (existingLS) {
        existingLS.locked = true;
        parts.push(`Relying on ${existingLS.item} for Lifesteal (avoids double 0%-Crit lifesteal & protects Crit core)`);
      } else {
        const rSus = placeCounterItem(sustainItem, sustainItem === 'Bloodthirster' ? '+15% LS + Overheal Shield.' : '+12% LS vs Poke.', [4, 3], { protectIE: true, nonCritOnly: minCritFloor > 0 });
        if (rSus.status === 'swapped') parts.push(`Swapped ${rSus.oldItem} → ${sustainItem} (Slot #${rSus.idx + 1})`);
        else parts.push(`Protected 75% Crit core (using Second Wind; optional Vampiric Scepter 1100g early)`);
      }
      // vs Poke: Apply Second Wind (Resolve Secondary) while preserving Legend: Alacrity AS feel!
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after lane poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (primaryRunesObj.some(r => r.name === 'Legend: Bloodline') || secondaryRuneObj.name === 'Legend: Bloodline') {
        parts.push(`Rune: Legend: Bloodline active`);
      }

      notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'TANK') {
      const parts = [];
      const r = placeCounterItem("Warmog's Armor", '3.5% Max HP/s regen out of combat (≥1250 bHP).', [2, 3, 4, 1]);
      if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Warmog's Armor (Slot #${r.idx + 1})`);
      else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept Warmog's Armor (Slot #${r.idx + 1})`); }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after lane poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'AP') {
      const parts = [];
      const MANALESS_AP = new Set(['Akali', 'Katarina', 'Kennen', 'Mordekaiser', 'Rumble', 'Vladimir', 'Gwen']);
      const isManalessAp = MANALESS_AP.has(champObj.name) || (champObj.stats && champObj.stats.mp === 0);
      const existing = items.findIndex(x => x.item === 'Rod of Ages' || x.item === 'Riftmaker');
      if (existing !== -1) {
        items[existing].locked = true;
        parts.push(`Kept ${items[existing].item} (Slot #${existing + 1})`);
      } else if (isSupportRole || isJungleRole || effArchetype === 'AP Assassin' || champObj.name === 'Kayle') {
        parts.push(`Core preserved (skipped Rod of Ages for ${isSupportRole ? 'Support' : (isJungleRole ? 'Jungle' : effArchetype)}; using Second Wind vs poke)`);
      } else if (isManalessAp || effArchetype === 'AP Bruiser') {
        const r = placeCounterItem('Riftmaker', '+70 AP + 350 HP + Omnivamp sustain vs poke.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Riftmaker (Slot #${r.idx + 1}, Omnivamp sustain)`);
        else parts.push(`Core preserved (relying on Second Wind vs poke)`);
      } else {
        const r = placeCounterItem('Rod of Ages', 'Eternity HP/Mana sustain vs heavy poke.', [1, 2, 3]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Rod of Ages (Slot #${r.idx + 1})`);
      }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'AD_MELEE') {
      const parts = [];
      const existing = items.findIndex(x =>
        x.item === 'Sundered Sky' || x.item === 'Goredrinker' || x.item === 'Blade of the Ruined King'
        || x.item === 'Bloodthirster' || x.item === 'Mercurial Scimitar' || x.item === 'Eclipse' || x.item === "Death's Dance"
      );
      if (existing !== -1) {
        items[existing].locked = true;
        parts.push(`Kept ${items[existing].item} (Slot #${existing + 1})`);
      } else if (effArchetype === 'AD Assassin' || isCritMeleeBuild) {
        parts.push(`${isCritMeleeBuild ? 'Crit' : 'Assassin'} core preserved (skipped Sundered Sky; relying on Second Wind vs poke)`);
      } else {
        const r = placeCounterItem('Sundered Sky', 'Lightshield Strike healing on engage.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Sundered Sky (Slot #${r.idx + 1})`);
      }
      const rnSw = applyCounterRune('Second Wind', 'Doubled melee missing-HP regen vs poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'ENCHANTER') {
      const parts = [];
      const r = placeCounterItem('Diadem of Songs', 'Continuous AoE combat healing aura.', [3, 4, 2]);
      if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Diadem of Songs (Slot #${r.idx + 1})`);
      else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept Diadem of Songs (Slot #${r.idx + 1})`); }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP vs heavy bot poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    }
  }

  // 6. Smart Cut Down vs Coup de Grace & Bot Lane Duo Spell Coordination (v3.5)
  let duoSynergyInfo = null;
  if (draftCtx) {
    const ctxRole = draftCtx.myRole || activeLane;
    const allyPartner = (ctxRole === 'Dragon' || ctxRole === 'Support') ? (draftCtx.allyPartner || null) : null;
    const compStats = analyzeEnemyComp(draftCtx.enemies || [], threatSet);
    const hasEngageAlly = Boolean(allyPartner && ctxRole === 'Dragon' && ENGAGE_SUPPORTS.has(allyPartner.name));
    const isAllInAdc = ALL_IN_ADCS.has(champObj.name);

    if (allyPartner) {
      duoSynergyInfo = checkBotSynergy(ctxRole, champObj, allyPartner) || {
        score: 0,
        styleTag: ENGAGE_SUPPORTS.has(allyPartner.name) ? 'Engage Bot Lane' : (allyPartner.archetype === 'Enchanter' ? 'Enchanter Bot Lane' : 'Bot Lane Sync'),
        reason: `Paired with ${allyPartner.name}`
      };
    }

    // 6A. Cut Down vs Coup de Grace (only when NOT facing heavy tanks & Precision Slot 2 has Cut Down)
    if (!threatSet.has('tanks') && group === 'ADC' && primaryTree === 'Precision' && primaryRunesObj[1]?.name === 'Cut Down') {
      if (isAllInAdc && (compStats.isSquishyComp || (hasEngageAlly && compStats.frontlineCount <= 1))) {
        const reason = (compStats.isSquishyComp && hasEngageAlly)
          ? `+8% dmg <40% HP for all-in kills vs squishy comp with ${allyPartner.name}.`
          : (compStats.isSquishyComp
              ? `+8% dmg <40% HP to finish fast skirmishes vs ${compStats.squishyCount} squishies.`
              : `+8% dmg <40% HP for kill-heavy all-in lane with ${allyPartner.name}.`);
        const rn = applyCounterRune('Coup de Grace', reason);
        if (rn.status === 'swapped') {
          const triggerLabel = (compStats.isSquishyComp && hasEngageAlly)
            ? `All-In Synergy (${allyPartner.name}) + Squishy Comp (${compStats.squishyCount}/${compStats.total})`
            : (compStats.isSquishyComp
                ? `Squishy Enemy Comp (${compStats.squishyCount}/${compStats.total})`
                : `All-In Bot Lane (${allyPartner.name})`);
          notes.push(`${triggerLabel}: Swapped Rune Cut Down → Coup de Grace (+8% dmg <40% HP).`);
        }
      } else if (!isAllInAdc && compStats.isSquishyComp && hasEngageAlly) {
        const reason = `+8% dmg <40% HP for kill-heavy all-in lane with ${allyPartner.name} vs ${compStats.squishyCount} squishies.`;
        const rn = applyCounterRune('Coup de Grace', reason);
        if (rn.status === 'swapped') {
          notes.push(`Bot Synergy (${allyPartner.name}) + Squishy Comp (${compStats.squishyCount}/${compStats.total}): Swapped Rune Cut Down → Coup de Grace.`);
        }
      } else if (!isAllInAdc && compStats.isSquishyComp) {
        notes.push(`Squishy Enemy Comp (${compStats.squishyCount}/${compStats.total}): Kept Cut Down for Dragon Lane poke/execute uptime — swap to Coup de Grace only if paired with an Engage Support.`);
      }
    }

    // 6A-2. Squishy Comp Infinity Edge #3 Power Spike (Crit ADCs with LDR before IE):
    // When facing squishies (0 frontline with >=3 enemies, or >=4 squishies) and neither Tanks nor Heavy Healing is active,
    // promote Infinity Edge ahead of Lord Dominik's Regard (Slot #3 -> IE, Slot #4 -> LDR) for maximum 75% Crit mid-game DPS!
    const isSquishyForIeRush = !threatSet.has('tanks') && !threatSet.has('healing')
      && (compStats.isSquishyComp || (compStats.total >= 3 && compStats.frontlineCount === 0));
    if (((group === 'ADC' && effArchetype === 'Crit') || isCritMeleeBuild) && isSquishyForIeRush) {
      const ldrIdx = items.findIndex(x => x.item === "Lord Dominik's Regard");
      const ieIdx = items.findIndex(x => x.item === 'Infinity Edge');
      if (ldrIdx >= 2 && ieIdx >= 2 && ldrIdx < ieIdx && !items[ldrIdx].locked && !items[ieIdx].locked) {
        const ieObj = items[ieIdx];
        const ldrObj = items[ldrIdx];
        items[ldrIdx] = {
          ...ieObj,
          origItem: ldrObj.origItem,
          swapped: true,
          locked: true,
          reason: `Prioritized #${ldrIdx + 1} vs Squishy comp (${compStats.squishyCount}/${compStats.total}) — 75% Crit IE spike out-damages early LDR.`
        };
        items[ieIdx] = {
          ...ldrObj,
          origItem: ieObj.origItem,
          swapped: true,
          locked: true,
          reason: `Delayed to #${ieIdx + 1} vs Squishy comp — finish IE spike first.`
        };
        notes.push(`vs Squishy Comp (${compStats.squishyCount}/${compStats.total}): Prioritized Infinity Edge (Slot #${ldrIdx + 1}) ahead of Lord Dominik's Regard (Slot #${ieIdx + 1}).`);
      }
    }

    // 6B. Bot Lane Summoner Spell Coordination (Actual Ally Partner Spell — 4 Matchup Scenarios)
    if (allyPartner && !hasSmite) {
      const allySecondSpell = getEffectiveAllyPartnerSpell(allyPartner, ctxRole, draftCtx.allyPartnerSpell);
      const allyHasHeal = allySecondSpell === 'Heal';
      const allyHasExhaust = allySecondSpell === 'Exhaust';
      const allyHasIgnite = allySecondSpell === 'Ignite';
      const allyHasBarrier = allySecondSpell === 'Barrier';
      const allyHasCleanse = allySecondSpell === 'Cleanse';
      const allyHasGhost = allySecondSpell === 'Ghost';
      const myHasHeal = spellsObj.some(s => s.name === 'Heal');
      const myHasCleanse = spellsObj.some(s => s.name === 'Cleanse');
      const myHasBarrier = spellsObj.some(s => s.name === 'Barrier');
      const myHasGhost = spellsObj.some(s => s.name === 'Ghost');
      const enemyList6B = draftCtx.enemies || [];
      const fedSet6B = draftCtx.fedEnemies instanceof Set ? draftCtx.fedEnemies : new Set();
      const burstEnemyCount = enemyList6B.filter(e => (e.tags || []).includes('burst') || e.archetype === 'AD Assassin' || e.archetype === 'AP Assassin').length;
      const hasFedBurst = enemyList6B.some(e => fedSet6B.has(e.name) && ((e.tags || []).includes('burst') || e.archetype === 'AD Assassin' || e.archetype === 'AP Assassin'));

      if (ctxRole === 'Dragon') {
        // Scenario 1: True Double-Heal Prevention
        if (allyHasHeal && myHasHeal) {
          const sp = applyCounterSpell('Barrier', `Avoids double Heal with ${allyPartner.name} (Ally has Heal).`, ['Heal']);
          if (sp.status === 'swapped') {
            notes.push(`Bot Spell Sync (${allyPartner.name} • Heal): Swapped your Heal → Barrier (avoids double Heal penalty).`);
          }
        }

        // Scenario 2: Exhaust vs Barrier / Cleanse / Ghost vs Burst/Dive
        if (threatSet.has('burst')) {
          if (allyHasExhaust) {
            const ghostIdx = spellsObj.findIndex(s => s.orig === 'Ghost' && s.name === 'Barrier' && s.swapped);
            if (myHasCleanse) {
              notes.push(`Bot Spell Sync (${allyPartner.name} • Exhaust): Ally Exhaust covers diver burst — keep Cleanse for CC safety.`);
            } else if (!threatSet.has('cc') && ghostIdx !== -1 && burstEnemyCount <= 1 && !hasFedBurst) {
              spellsObj[ghostIdx].name = 'Ghost';
              spellsObj[ghostIdx].swapped = false;
              spellsObj[ghostIdx].locked = true;
              spellsObj[ghostIdx].reason = `Ally ${allyPartner.name} brings Exhaust to cut diver burst — keeps Ghost for kiting.`;
              notes.push(`Bot Spell Sync (${allyPartner.name} • Exhaust): Ally Exhaust covers single diver — kept Ghost for kiting instead of Barrier.`);
            } else {
              const secondNow = spellsObj.find(s => s.name !== 'Flash')?.name || 'Barrier';
              notes.push(`Bot Spell Sync (${allyPartner.name} • Exhaust): Layer ${secondNow} with Ally Exhaust vs enemy burst.`);
            }
          } else if (allyHasIgnite && !myHasCleanse && !myHasBarrier && (myHasGhost || myHasHeal)) {
            const sp = applyCounterSpell('Barrier', `Ally ${allyPartner.name} brings Ignite (no Exhaust/Heal) — Barrier covers burst survival.`, ['Ghost', 'Heal']);
            if (sp.status === 'swapped') {
              notes.push(`Bot Spell Sync (${allyPartner.name} • Ignite): No defensive peel spell from Support — swapped ${sp.oldSpell} → Barrier vs Burst.`);
            }
          }
        }

        // Scenario 3: Early Anti-Heal Pressure in Bot Lane (Ignite vs Non-Ignite Support)
        if (threatSet.has('healing')) {
          if (allyHasIgnite) {
            notes.push(`Bot Spell Sync (${allyPartner.name} • Ignite): Ally Ignite covers early 60% Anti-Heal in lane — finish Core #1–#2 before completing Mortal Reminder.`);
          } else {
            notes.push(`Bot Spell Sync (${allyPartner.name} • ${allySecondSpell}): No Ignite in Bot Lane — rush Executioner's Calling (800g) early vs enemy healing.`);
          }
        } else if (allyHasHeal && !myHasHeal && !threatSet.has('burst')) {
          const secondSp = spellsObj.find(s => s.name !== 'Flash')?.name || 'Barrier';
          notes.push(`Bot Spell Sync (${allyPartner.name} • Heal): Keep ${secondSp} alongside Ally Heal (no double Heal).`);
        } else if (ENGAGE_SUPPORTS.has(allyPartner.name) && !threatSet.has('burst')) {
          const secondSp = spellsObj.find(s => s.name !== 'Flash')?.name || 'Barrier';
          notes.push(`Bot Lane Sync (${allyPartner.name} • ${allySecondSpell}): ${duoSynergyInfo.styleTag} — play off ${allyPartner.name}'s engage with Flash + ${secondSp}.`);
        }
      } else if (ctxRole === 'Support') {
        // Scenario 1 (Support): Avoid Double Heal when Ally ADC brings Heal
        if (allyHasHeal && myHasHeal) {
          const supPick = (threatSet.has('burst') || threatSet.has('crit')) ? 'Exhaust' : 'Ignite';
          const supReason = supPick === 'Exhaust'
            ? `Avoids double Heal with ${allyPartner.name} & cuts burst/crit damage 40%.`
            : `Avoids double Heal with ${allyPartner.name} & adds kill/anti-heal pressure.`;
          const sp = applyCounterSpell(supPick, supReason, ['Heal']);
          if (sp.status === 'swapped') {
            notes.push(`Bot Spell Sync (${allyPartner.name} • Heal): Swapped your Heal → ${supPick} (avoids double Heal).`);
          }
        } else if ((allyHasCleanse || allyHasGhost) && threatSet.has('burst')) {
          // Scenario 4 (Support): ADC has Cleanse/Ghost (no Barrier) vs Burst -> prioritize Exhaust!
          const sp = applyCounterSpell('Exhaust', `${allyPartner.name} runs ${allySecondSpell} (no Barrier) — Exhaust protects carry vs Burst.`, ['Heal', 'Barrier']);
          if (sp.status === 'swapped') {
            notes.push(`Bot Spell Sync (${allyPartner.name} • ${allySecondSpell}): Carry has no Barrier vs Burst — swapped ${sp.oldSpell} → Exhaust.`);
          } else if (sp.status === 'kept') {
            notes.push(`Bot Spell Sync (${allyPartner.name} • ${allySecondSpell}): Hold Exhaust to cover ${allyPartner.name} against dive burst.`);
          } else {
            notes.push(`Bot Spell Sync (${allyPartner.name} • ${allySecondSpell}): Carry has no Barrier — peel divers off ${allyPartner.name} aggressively.`);
          }
        } else if (HYPERCARRY_ADCS.has(allyPartner.name) && threatSet.has('burst')) {
          notes.push(`Bot Lane Sync (${allyPartner.name} • ${allySecondSpell}): Protect your hypercarry with Exhaust & peel timing.`);
        } else if (!allyHasHeal && myHasHeal && (allyHasBarrier || allyHasCleanse || allyHasGhost)) {
          notes.push(`Bot Spell Sync (${allyPartner.name} • ${allySecondSpell}): Your Heal pairs cleanly with ${allySecondSpell} (zero overlap).`);
        }
      }
    }
  }

  // 7. Zero-Attack-Speed Safeguard for AS-based ADCs:
  // If counter swaps remove every AS item & AS boots from an ADC whose base build has AS,
  // swap Precision Slot 3 -> Legend: Alacrity (+3-18% AS) so the ADC is never left at 0% AS.
  if (group === 'ADC' && champObj.name !== 'Jhin') {
    const hasAttackSpeedStat = (itemName) => {
      const meta = ITEMS_BY_NAME[itemName];
      if (!meta) return false;
      if (Array.isArray(meta.tags) && meta.tags.includes('AS')) return true;
      return /\+\d+%\s*AS\b/i.test(meta.stats || '');
    };
    const baseHasAS = b.core.some(hasAttackSpeedStat) || hasAttackSpeedStat(b.bootT2) || hasAttackSpeedStat(b.bootT3);
    const finalHasAS = items.some(x => hasAttackSpeedStat(x.item)) || hasAttackSpeedStat(bootT2) || hasAttackSpeedStat(bootT3);
    const alreadyHasAlacrity = primaryRunesObj.some(r => r.name === 'Legend: Alacrity') || secondaryRuneObj.name === 'Legend: Alacrity';

    if (baseHasAS && !finalHasAS && !alreadyHasAlacrity) {
      const reason = 'Counter swaps removed all AS items/boots — grants +3–18% AS so ADC is never at 0% AS.';
      if (primaryTree === 'Precision' && primaryRunesObj[2]) {
        const slotObj = primaryRunesObj[2];
        const prevName = slotObj.name;
        for (let i = runeSwaps.length - 1; i >= 0; i--) {
          if (runeSwaps[i].slotType === 'primary' && runeSwaps[i].slotIdx === 2) {
            runeSwaps.splice(i, 1);
          }
        }
        slotObj.name = 'Legend: Alacrity';
        slotObj.locked = true;
        if (slotObj.orig === 'Legend: Alacrity') {
          slotObj.swapped = false;
          slotObj.reason = '';
          notes.push(`AS Safeguard: Kept Legend: Alacrity (+3–18% AS) instead of ${prevName} since counter swaps removed all AS items/boots.`);
        } else {
          slotObj.swapped = true;
          slotObj.reason = reason;
          runeSwaps.push({ oldRune: slotObj.orig, newRune: 'Legend: Alacrity', reason, slotType: 'primary', slotIdx: 2 });
          notes.push(`AS Safeguard: Counter swaps removed all AS items/boots — swapped Rune ${slotObj.orig} → Legend: Alacrity (+3–18% AS).`);
        }
      } else {
        for (let i = runeSwaps.length - 1; i >= 0; i--) {
          if (runeSwaps[i].slotType === 'secondary') runeSwaps.splice(i, 1);
        }
        const prevSec = secondaryRuneObj.name;
        secondaryRuneObj.name = 'Legend: Alacrity';
        secondaryRuneObj.locked = true;
        if (secondaryRuneObj.orig === 'Legend: Alacrity') {
          secondaryRuneObj.swapped = false;
          secondaryRuneObj.reason = '';
          notes.push(`AS Safeguard: Kept Legend: Alacrity (+3–18% AS) instead of ${prevSec} since counter swaps removed all AS items/boots.`);
        } else {
          secondaryRuneObj.swapped = true;
          secondaryRuneObj.reason = reason;
          runeSwaps.push({ oldRune: secondaryRuneObj.orig, newRune: 'Legend: Alacrity', reason, slotType: 'secondary' });
          notes.push(`AS Safeguard: Counter swaps removed all AS items/boots — swapped Secondary ${secondaryRuneObj.orig} → Legend: Alacrity (+3–18% AS).`);
        }
      }
    }
  }

  const primaryRunes = primaryRunesObj.map(r => r.name);
  const secondaryRune = secondaryRuneObj.name;
  const runeSwapped = runeSwaps.length > 0;
  const spellSwapped = spellsObj.some(s => s.swapped);

  // Recompute accurate sustainText strictly from final items + final boots + final runes
  let sustainText = b.sustain;
  if (items.some(x => x.swapped) || bootSwapped || runeSwapped) {
    const sParts = [];
    if (items.some(x => x.item === 'Bloodthirster')) sParts.push('Bloodthirster (+15% LS)');
    if (items.some(x => x.item === 'Blade of the Ruined King')) sParts.push('BotRK (+12% LS)');
    if (items.some(x => x.item === 'Mercurial Scimitar')) sParts.push('Mercurial Scimitar (+10% LS + Cleanse)');
    if (items.some(x => x.item === 'Sundered Sky')) sParts.push('Sundered Sky Heal');
    if (items.some(x => x.item === "Warmog's Armor")) sParts.push("Warmog's Regen");
    if (items.some(x => x.item === 'Diadem of Songs')) sParts.push('Diadem Aura');
    if (items.some(x => x.item === 'Rod of Ages')) sParts.push('Rod of Ages Eternity');
    if (items.some(x => x.item === 'Riftmaker')) sParts.push('Riftmaker Omnivamp');
    if (items.some(x => x.item === 'Maw of Malmortius')) sParts.push('Maw Lifeline (+10% Omni)');
    if (items.some(x => x.item === 'Immortal Shieldbow')) sParts.push('Shieldbow Lifeline');
    if (items.some(x => x.item === 'Guardian Angel')) sParts.push('Guardian Angel Revive');
    if (items.some(x => x.item === "Zhonya's Hourglass")) sParts.push("Zhonya's Stasis");
    if (items.some(x => x.item === "Banshee's Veil")) sParts.push("Banshee's Spell Shield");
    if (items.some(x => x.item === "Mikael's Blessing")) sParts.push("Mikael's Cleanse");
    if (items.some(x => x.item === "Amaranth's Twinguard")) sParts.push("Amaranth's (+20% Tenacity)");
    if (items.some(x => x.item === "Sterak's Gage")) sParts.push("Sterak's (+20% Tenacity)");
    if (items.some(x => x.item === 'Edge of Night')) sParts.push('Edge of Night (Spell Shield)');
    if (items.some(x => x.item === "Randuin's Omen")) sParts.push("Randuin's (-30% Crit)");
    if (items.some(x => x.item === 'Frozen Heart')) sParts.push('Frozen Heart (-25% AS)');
    if (bootT3 === 'Immortal Treads') sParts.push('Immortal Treads (5–10% Omni)');
    else if (bootT3 === 'Gunmetal Greaves') sParts.push('Gunmetal Greaves (+5% LS)');
    else if (bootT3 === 'Chainlaced Crushers') sParts.push('Chainlaced Crushers (30% Tenacity)');
    else if (bootT3 === 'Armored Advance') sParts.push('Armored Advance (-10% AA)');
    if (primaryRunes.includes('Legend: Bloodline') || secondaryRune === 'Legend: Bloodline') sParts.push('Legend: Bloodline (1–7% Omni)');
    if (primaryRunes.includes('Perseverance') || secondaryRune === 'Perseverance') sParts.push('Perseverance (+10% Tenacity)');
    if (primaryRunes.includes('Second Wind') || secondaryRune === 'Second Wind') sParts.push('Second Wind Regen');
    if (sParts.length) sustainText = sParts.join(' + ');
  }

  // 6C. Runtime Exclusive-Group Sanitizer (Strict Wild Rift 1-Active-Item + Unique Passive Safety Net)
  {
    const sanitizePools = {
      ENCHANTER: ["Knight's Vow", 'Harmonic Echo', 'Staff of Flowing Waters', 'Ardent Censer', 'Echoes of Helia', 'Diadem of Songs', "Banshee's Veil", 'Frozen Heart'],
      AP: ["Banshee's Veil", 'Infinity Orb', 'Cosmic Drive', 'Riftmaker', 'Stormsurge', 'Horizon Focus'],
      TANK: ["Amaranth's Twinguard", 'Frozen Heart', "Randuin's Omen", 'Kaenic Rookern', 'Force of Nature', "Warmog's Armor"],
      AD_MELEE: ['Guardian Angel', "Death's Dance", 'Black Cleaver', 'Sundered Sky', 'Spear of Shojin', 'Hullbreaker'],
      ADC: ['Guardian Angel', 'Bloodthirster', 'Phantom Dancer', 'Rapid Firecannon', 'Stormrazor', 'Blade of the Ruined King']
    };
    const sPool = sanitizePools[group] || sanitizePools.ADC;
    const seenExcl = new Map();
    for (let i = 0; i < items.length; i++) {
      const nm = items[i].item;
      const grps = getDynamicExclusiveGroups(nm);
      let conflictKey = null;
      for (const gKey of grps) {
        if (seenExcl.has(gKey)) {
          conflictKey = gKey;
          break;
        }
      }
      if (conflictKey) {
        const firstIdx = seenExcl.get(conflictKey);
        const curNameList = items.map(x => x.item);
        const rep = sPool.find(c => !curNameList.includes(c) && findExclusiveConflictIdx(c, curNameList.filter((_, j) => j !== i)) === -1);
        if (rep) {
          items[i] = {
            item: rep,
            origItem: items[i].origItem,
            swapped: true,
            locked: true,
            reason: conflictKey === 'ACTIVE_ITEM'
              ? `Wild Rift allows only 1 Active item (kept ${items[firstIdx].item}) — swapped to ${rep}.`
              : `Avoided duplicate unique passive with ${items[firstIdx].item} — swapped to ${rep}.`
          };
          notes.push(`Exclusive Guard: Replaced duplicate ${conflictKey === 'ACTIVE_ITEM' ? 'Active item' : 'unique passive'} (${nm}) → ${rep} (kept ${items[firstIdx].item}).`);
        }
      } else {
        for (const gKey of grps) seenExcl.set(gKey, i);
      }
    }
  }

  // ==================== 7. SPARE / FLEX COUNTER ITEMS (ALL 144 CHAMPS × ALL SCENARIOS) ====================
  const spareItems = (() => {
    const curNames = items.map(x => x.item);
    const curSet = new Set(curNames);
    const LW_ITEMS = ARMOR_PEN_PCT_ITEMS;
    const ANTI_HEAL_SET = new Set(['Mortal Reminder', 'Morellonomicon', 'Thornmail', 'Chempunk Chainsword']);
    const SHIELD_BREAK_SET = new Set(["Serpent's Fang", "Oceanid's Trident"]);
    const blacklistSet = new Set((DB?.blacklist?.items || []));

    const enList = draftEnemyList;
    const spApCnt = enList.filter(e => (e.tags || []).includes('ap') || String(e.archetype || '').startsWith('AP')).length;
    const spAdBurstCnt = draftAdBurstCount;
    const spApBurstCnt = draftApBurstCount;
    const spCcCnt = enList.filter(e => (e.tags || []).includes('cc')).length;
    const spHealCnt = enList.filter(e => (e.tags || []).includes('healing')).length;
    const spShieldCnt = enList.filter(e => (e.tags || []).includes('shields')).length;
    const spTankCnt = enList.filter(e => e.archetype === 'Tank' || e.archetype === 'Engage Support' || (e.tags || []).includes('tanks')).length;
    const spCritCnt = enList.filter(e => isCritEnemyChamp(e)).length;
    const spPokeCnt = enList.filter(e => (e.tags || []).includes('poke')).length;

    const isProtectedSpareTarget = (idx) => {
      if (idx === 0) return true;
      if ((group === 'ADC' || isCritMeleeBuild || isCritCore2) && idx === 1) return true;
      if (group === 'ENCHANTER' && isSupportRole && idx === 1) return true;
      if (isSupportRole && idx === 0 && PROTECTED_STARTERS.has(curNames[idx])) return true;
      return false;
    };

    const hasActiveInBuild = curNames.some(nm => isDynamicActiveItem(nm));
    const pickSpareTargetSlot = (candName) => {
      // Wild Rift allows only 1 Active item: never show a 2nd Active item in FLEX HUD once an Active is in the build!
      if (isDynamicActiveItem(candName) && hasActiveInBuild) return -1;
      const exclIdx = findExclusiveConflictIdx(candName, curNames);
      if (exclIdx !== -1) return isProtectedSpareTarget(exclIdx) ? -1 : exclIdx;
      if (isDynamicAntiHeal(candName) && curNames.some(nm => isDynamicAntiHeal(nm))) return -1;
      if (isDynamicAntiShield(candName) && curNames.some(nm => isDynamicAntiShield(nm))) return -1;

      const incomingCrit = isCritItem(candName);
      const scanOrder = [4, 3, 2, 1];
      const scan = (nonCritOnly) => {
        for (const idx of scanOrder) {
          if (idx >= curNames.length || isProtectedSpareTarget(idx)) continue;
          const old = curNames[idx];
          if (old === 'Infinity Edge' && (group === 'ADC' || isCritMeleeBuild)) continue;
          if (old === "Rabadon's Deathcap" && group === 'AP') continue;
          if (nonCritOnly && !incomingCrit && isCritItem(old)) continue;
          return idx;
        }
        return -1;
      };
      const hit = scan(true);
      return hit !== -1 ? hit : scan(false);
    };

    const cands = [];
    const addSpare = (prio, name, tag, reason) => {
      if (!name || !ITEMS_BY_NAME[name] || blacklistSet.has(name) || curSet.has(name)) return;
      if (cands.some(c => c.item === name)) return;
      const tIdx = pickSpareTargetSlot(name);
      if (tIdx === -1) return;
      cands.push({
        prio,
        item: name,
        tag,
        reason,
        targetIdx: tIdx,
        replaceItem: curNames[tIdx]
      });
    };

    // 1) AP / Magic Defense (key in Mixed AP+AD games like Kai'Sa vs 3 AP + Master Yi!)
    if (spApCnt >= 2 || threatSet.has('ap') || spApBurstCnt >= 1) {
      const p = (spApCnt >= 3 || threatSet.has('ap')) ? 96 : 80;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(p, "Wit's End", 'VS AP', `If AP fed (${spApCnt || 2}+ AP): +45 MR, +50% AS & 20% Tenacity`);
          addSpare(p - 8, "Amaranth's Twinguard", 'MIXED DEF', 'Late-game Armor + MR + 20% Tenacity vs mixed burst');
        } else {
          addSpare(p, 'Maw of Malmortius', 'VS AP', `If AP fed (${spApCnt || 2}+ AP): +45 MR & Magic Lifeline Shield`);
          addSpare(p - 10, "Wit's End", 'VS AP', 'If AP fed & Lifeline taken: +45 MR, +50% AS & Tenacity');
        }
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Maw of Malmortius', 'VS AP', `If AP fed (${spApCnt || 2}+ AP): +45 MR & Magic Lifeline Shield`);
        addSpare(p - 8, 'Force of Nature', 'VS AP', 'High MR + Move Speed if AP dominates late fights');
      } else if (group === 'AP') {
        addSpare(p, "Banshee's Veil", 'VS AP/CC', 'Spell Shield + 40 MR blocks AP catch & burst');
      } else if (group === 'TANK') {
        addSpare(p, 'Kaenic Rookern', 'VS AP', '+80 MR + 14% Max HP Magic Shield vs AP poke/burst');
        addSpare(p - 6, 'Force of Nature', 'VS AP', 'Scaling MR + Move Speed vs sustained Magic DPS');
      } else if (group === 'ENCHANTER') {
        addSpare(p, 'Locket of the Iron Solari', 'VS AP', 'Team-wide Shield + MR absorbs AoE AP burst');
        addSpare(p - 6, "Banshee's Veil", 'VS AP', 'Spell Shield + 40 MR protects backline positioning');
        addSpare(p - 10, 'Harmonic Echo', 'HEAL AMP', 'Amplifies heals & shields across teammates vs AoE magic');
      }
    }

    // 2) AD Burst / Dive / Assassin Survival
    if (spAdBurstCnt >= 1 || threatSet.has('burst') || spCritCnt >= 1) {
      const p = (spAdBurstCnt >= 1 || threatSet.has('burst')) ? 92 : 74;
      if (group === 'ADC') {
        addSpare(p, 'Guardian Angel', 'VS DIVE', 'If AD assassin/diver fed: +40 Armor & Revive Stasis');
        if (effArchetype === 'Crit') addSpare(p - 6, 'Immortal Shieldbow', 'VS BURST', 'Lifeline Shield + 25% Crit keeps Crit floor intact');
        else if (effArchetype === 'On-Hit') addSpare(p - 8, "Amaranth's Twinguard", 'SURVIVE', 'Mixed Armor/MR + 20% Tenacity vs dive comps');
      } else if (group === 'AP') {
        addSpare(p, "Zhonya's Hourglass", 'VS DIVE', '2.5s Stasis + 40 Armor denies dive & reset combos');
        addSpare(p - 6, "Banshee's Veil", 'SPELL SHIELD', 'Spell Shield + 40 MR blocks dive engage (non-active)');
        addSpare(p - 10, 'Cosmic Drive', 'KITE MS', '+300 HP + 25 AH + Move Speed to kite divers (non-active)');
      } else if (group === 'AD_MELEE') {
        addSpare(p, "Death's Dance", 'VS AD', 'Delays 30% burst as bleed + heal on takedown');
        addSpare(p - 5, 'Guardian Angel', 'REVIVE', 'Late-game Revive Stasis vs heavy burst');
        addSpare(p - 8, "Sterak's Gage", 'VS BURST', 'Lifeline Shield + 20% Tenacity when engaging');
      } else if (group === 'TANK') {
        if (spCritCnt >= 1 || threatSet.has('crit')) addSpare(p + 2, "Randuin's Omen", 'VS CRIT', '-30% Crit Damage taken + 75 Armor vs crit carries');
        addSpare(p - 4, 'Gargoyle Stoneplate', 'VS BURST', 'Huge Active Shield absorbs engage burst');
        addSpare(p - 8, 'Frozen Heart', 'VS AS', 'Cuts enemy ADC/On-Hit Attack Speed aura');
      } else if (group === 'ENCHANTER') {
        addSpare(p, "Knight's Vow", 'PEEL CARRY', '+40 Armor + 200 HP & redirects 12% of carry damage (non-active)');
        addSpare(p - 4, "Zhonya's Hourglass", 'VS DIVE', '2.5s Stasis survives assassin dive');
        addSpare(p - 6, 'Locket of the Iron Solari', 'TEAM SHIELD', 'Team-wide Anti-Burst Shield');
        if (spCritCnt >= 1 || threatSet.has('crit')) addSpare(p - 8, 'Frozen Heart', 'VS CRIT/AS', '+80 Armor + 20 AH & -25% enemy Attack Speed aura');
      }
    }

    // 3) Hard CC / Suppression
    if (hasSuppressionEnemy || spCcCnt >= 1 || threatSet.has('cc')) {
      const p = hasSuppressionEnemy ? 98 : ((spCcCnt >= 2 || threatSet.has('cc')) ? 86 : 70);
      if (group === 'ADC') {
        addSpare(p, 'Mercurial Scimitar', 'QSS CLEANSE', hasSuppressionEnemy ? 'Rush QSS (1100g) to break Suppression!' : 'Rush QSS (1100g) if CC locks you down');
      } else if (group === 'AD_MELEE') {
        if (hasSuppressionEnemy) addSpare(p, 'Mercurial Scimitar', 'QSS CLEANSE', 'Active QSS breaks Suppression (Cleanse cannot)');
        else if (effArchetype === 'AD Assassin') addSpare(p - 2, 'Edge of Night', 'SPELL SHIELD', 'Blocks key CC spell while diving backline');
        else addSpare(p - 4, "Sterak's Gage", 'TENACITY', '+20% Tenacity + Lifeline Shield vs CC chains');
      } else if (group === 'AP') {
        addSpare(p - 2, "Banshee's Veil", 'SPELL SHIELD', 'Blocks engage CC spell + 105 AP & 40 MR');
      } else if (group === 'TANK') {
        addSpare(p - 2, "Amaranth's Twinguard", 'TENACITY', '+20% Tenacity + 30% bonus Armor/MR in long fights');
      } else if (group === 'ENCHANTER') {
        addSpare(p, "Mikael's Blessing", 'CLEANSE ALLY', 'Active Cleanse + Heal saves your carry from CC');
      }
    }

    // 4) Healing / Sustain
    if (spHealCnt >= 1 || threatSet.has('healing')) {
      const p = threatSet.has('healing') ? 90 : 78;
      if (group === 'ADC') addSpare(p, 'Mortal Reminder', 'ANTI-HEAL', 'If healing snowballs: 50% GW + 30% Armor Pen');
      else if (group === 'AD_MELEE') {
        addSpare(p, 'Chempunk Chainsword', 'ANTI-HEAL', '50% Grievous Wounds + HP/AD/Haste for fighters');
        addSpare(p - 4, 'Mortal Reminder', 'ANTI-HEAL', '50% Grievous Wounds + 30% Armor Pen');
      } else if (group === 'AP' || group === 'ENCHANTER') {
        addSpare(p, 'Morellonomicon', 'ANTI-HEAL', '50% Grievous Wounds vs enemy healers (2550g)');
      } else if (group === 'TANK') {
        addSpare(p, 'Thornmail', 'ANTI-HEAL', '50% Grievous Wounds + Armor vs healing carries');
      }
    }

    // 5) Shields
    if (spShieldCnt >= 1 || threatSet.has('shields')) {
      const p = threatSet.has('shields') ? 85 : 72;
      if (group === 'ADC' || group === 'AD_MELEE') addSpare(p, "Serpent's Fang", 'ANTI-SHIELD', 'If enemy shields feel unbreakable: cuts shields up to 60% Melee / 45% Ranged');
      else if (group === 'AP' || group === 'ENCHANTER') addSpare(p, "Oceanid's Trident", 'ANTI-SHIELD', 'If enemy shields dominate fights: cuts shields up to 60% Single / 45% AoE');
    }

    // 6) Tanks / Frontline Shred
    if (spTankCnt >= 1 || threatSet.has('tanks')) {
      const p = threatSet.has('tanks') ? 88 : 73;
      const hasMortalForHeal = curSet.has('Mortal Reminder') && threatSet.has('healing');
      const altPenPrio = hasMortalForHeal ? Math.min(62, p - 26) : p;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(altPenPrio, 'Terminus', 'TANK SHRED', hasMortalForHeal ? 'Only if team covers Anti-Heal: 30% Dual Pen + resists (replaces Mortal Reminder)' : '30% Armor/Magic Pen + hybrid resists vs tanks');
          addSpare(p - 4, 'Blade of the Ruined King', '%HP SHRED', '7% Current HP On-Hit melts high-HP tanks');
        } else {
          addSpare(altPenPrio, "Lord Dominik's Regard", 'ARMOR PEN', hasMortalForHeal ? 'Only if team covers Anti-Heal: 35% Armor Pen + Giant Slayer (replaces Mortal Reminder)' : '35% Armor Pen + Giant Slayer + 25% Crit shreds armor stackers');
          addSpare(p - 6, 'Blade of the Ruined King', '%HP SHRED', '7% Current HP damage vs Heartsteel/HP stackers');
        }
      } else if (group === 'AP') {
        addSpare(p, "Liandry's Torment", '%HP BURN', '2% Max HP/s burn melts tanky frontline');
        addSpare(p - 4, 'Void Staff', 'MAGIC PEN', '40% Magic Pen cuts MR stackers');
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Black Cleaver', 'ARMOR SHRED', '30% Armor Shred helps whole team melt tanks');
        addSpare(p - 4, 'Blade of the Ruined King', '%HP SHRED', '9% Current HP On-Hit shred in extended duels');
      } else if (group === 'TANK') {
        addSpare(p - 4, 'Sunfire Aegis', 'EXTENDED DMG', 'AoE burn wins long frontline brawls');
      }
    }

    // 7) Poke / Sustain & Always-Ready Flex Fallbacks (guarantees 2-3 spares for ALL 144 champions!)
    if (spPokeCnt >= 1 || threatSet.has('poke') || cands.length < 2) {
      const p = (spPokeCnt >= 2 || threatSet.has('poke')) ? 76 : 55;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(p, 'Blade of the Ruined King', 'SUSTAIN', '+12% Lifesteal + slow vs poke & kiting');
          addSpare(p - 8, "Wit's End", 'FLEX MR/AS', '+45 MR + 50% AS + 20% Tenacity');
          addSpare(p - 12, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive insurance for teamfights');
        } else {
          addSpare(p, 'Bloodthirster', 'SUSTAIN', '+15% Lifesteal + Overheal Shield vs poke');
          addSpare(p - 8, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive insurance for teamfights');
          addSpare(p - 12, 'Maw of Malmortius', 'FLEX MR', '+45 MR + Magic Shield if AP becomes fed');
        }
      } else if (group === 'AP') {
        addSpare(p, "Zhonya's Hourglass", 'FLEX STASIS', '2.5s Stasis + Armor for clutch teamfights');
        addSpare(p - 6, "Banshee's Veil", 'FLEX SHIELD', 'Spell Shield + MR vs catch/poke');
        addSpare(p - 12, 'Riftmaker', 'SUSTAIN', 'Omnivamp + True Damage for extended fights');
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Sundered Sky', 'SUSTAIN', 'Guaranteed crit heal on first hit in skirmishes');
        addSpare(p - 4, "Death's Dance", 'FLEX DEF', 'Burst bleed delay + reset sustain');
        addSpare(p - 8, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive Stasis');
        addSpare(p - 10, "Sterak's Gage", 'FLEX TENACITY', 'Lifeline Shield + 20% Tenacity in teamfights');
        addSpare(p - 12, 'Maw of Malmortius', 'FLEX MR', '+45 MR + Magic Shield if AP gets fed');
        addSpare(p - 14, 'Black Cleaver', 'ARMOR SHRED', '30% Armor Shred + HP & Haste vs frontline');
        addSpare(p - 16, 'Edge of Night', 'SPELL SHIELD', 'Spell Shield blocks key engage CC');
      } else if (group === 'TANK') {
        addSpare(p, "Warmog's Armor", 'REGEN', 'Out-of-combat regen negates siege poke');
        addSpare(p - 6, "Amaranth's Twinguard", 'FLEX DEF', 'Mixed Armor/MR + 20% Tenacity');
        addSpare(p - 12, 'Gargoyle Stoneplate', 'FLEX SHIELD', 'Teamfight active shield');
      } else if (group === 'ENCHANTER') {
        addSpare(p, 'Harmonic Echo', 'HEAL AMP', 'Transfers 30% heal / 35% shield to injured allies');
        addSpare(p - 4, "Knight's Vow", 'PEEL CARRY', '+40 Armor + 200 HP & absorbs 12% of carry damage');
        addSpare(p - 6, 'Staff of Flowing Waters', 'AP + HASTE', 'Grants carry +40 AP & +15 Ability Haste on heal/shield');
        addSpare(p - 8, 'Diadem of Songs', 'SUSTAIN AURA', 'Continuous AoE healing aura in extended teamfights');
        addSpare(p - 10, 'Redemption', 'TEAM HEAL', 'AoE Heal stabilizes team vs poke/siege');
        addSpare(p - 12, 'Locket of the Iron Solari', 'TEAM SHIELD', 'AoE Shield saves carries from burst');
        addSpare(p - 14, "Mikael's Blessing", 'CLEANSE ALLY', 'Cleanse + Heal for carry safety');
      }
    }

    cands.sort((a, z) => z.prio - a.prio);
    return cands.slice(0, 3);
  })();

  const runeSwapLabel = runeSwaps.length ? `${runeSwaps.length} RUNE SWAP${runeSwaps.length > 1 ? 'S' : ''}` : '';
  if (b.measuredNotes) notes.push(...b.measuredNotes);
  const summary = notes.length ? notes[0] : `Verified Patch ${DB.patch} core build (${b.source}).`;
  return {
    items, bootT2, bootT3, bootSwapped, bootReason,
    keystone, primaryRunes, primaryRunesObj, secondaryRune, secondaryRuneObj,
    runeSwapped, runeSwaps, runeSwapLabel,
    spellsObj, spellSwapped,
    duoSynergyInfo,
    effectiveArchetype: effArchetype, effectiveGroup: group,
    spareItems,
    sustainText, notes, summary
  };
}
