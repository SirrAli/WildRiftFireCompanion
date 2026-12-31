// Points a counter rune may cost on average, since it is picked for the games it suits.
const COUNTER_RUNE_MAX_LOSS = 0.5;
// The same for the first three items. Counter items are also bought in games that already go badly,
// which makes them look worse than they are, so they may cost more (see eval/README.md).
const COUNTER_START_MAX_LOSS = 1;
// The rest stays the champion's own build, or it survives longer but does its job worse.
const MAX_COUNTER_ITEMS = 2;

// Why a guide's own swap helps, where it differs from the engine's usual item for the class.
const GUIDE_SWAP_REASONS = {
  "Banshee's Veil": 'Spell Shield blocks engage CC + 105 AP + 40 MR.',
  'Blade of the Ruined King': '+12% LS + damage from the target\'s current HP, against high-HP tanks.',
  "Bloodletter's Curse": 'Magic Penetration against MR stackers.',
  'Edge of Night': 'Spell Shield blocks engage CC + 50 AD + 250 HP.',
  'Guardian Angel': '+40 Armor + Revive Stasis against dive and burst.',
  "Lord Dominik's Regard": '+35% Armor Pen + Giant Slayer.',
  'Maw of Malmortius': '+45 MR + Magic Lifeline Shield + 10% Omni.',
  'Mercurial Scimitar': 'Active QSS removes stuns, roots and suppression (not knock-ups) + 40 MR.',
  Morellonomicon: '50% Grievous Wounds vs Healing (2550g).',
  'Mortal Reminder': '50% Grievous Wounds + 30% Armor Pen.',
  "Oceanid's Trident": 'Cuts enemy shields up to 60% (Single) / 45% (AoE).',
  "Randuin's Omen": '-30% Crit Damage taken + 75 Armor + 400 HP.',
  "Serpent's Fang": 'Cuts enemy shields up to 60% Melee / 45% Ranged.',
  Thornmail: '50% Grievous Wounds + 75 Armor.',
  'Void Staff': '40% Magic Penetration vs MR stackers.',
  "Zhonya's Hourglass": '2.5s Stasis + 40 Armor denies dive combos.'
};

/** The only ways a counter stage may change items, boots, runes and spells, so locked slots stay locked. */
function addSwapTools(ctx) {
  const {
    isJungleRole, spellsObj, items, group, effArchetype, primaryRunesObj, secondaryRuneObj, isSupportRole,
    b, primaryTree, runeSwaps, notes, champObj, activeLane, keystone
  } = ctx;

  const hasSmite = isJungleRole || spellsObj.some(s => s.name === 'Smite');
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
      if (r.name === 'Legend: Alacrity') {
        r.locked = true;
        if (ctx.onHitPreset) r.reason = 'Fixed On-Hit rune: Legend: Alacrity.';
      }
    });
    if (secondaryRuneObj.name === 'Legend: Alacrity') {
      secondaryRuneObj.locked = true;
      if (ctx.onHitPreset) secondaryRuneObj.reason = 'Fixed On-Hit rune: Legend: Alacrity.';
    }
  }

  const cores = champObj.measured?.[activeLane]?.cores;
  const measuredStarts = !ctx.onHitPreset && cores?.length ? mergeCoreOrders(cores) : null;
  /** Points the build's first three items lose with `third` as the last of them; null when not measured. */
  const startLoss = (third) => {
    const start = items.slice(0, 3).map(x => x.item);
    return measuredLoss(measuredStarts, start, [...start.slice(0, 2), third]);
  };
  const losesStart = (third) => startLoss(third) > COUNTER_START_MAX_LOSS;
  /**
   * The later slot whose item comes third instead: the best measured one, or else the first that was
   * never measured, the build's own before a counter item, since nothing speaks against it. A revive is
   * bought late.
   * -1 when there is none.
   */
  const findBetterThird = () => {
    if (ctx.onHitPreset) return -1;
    const later = [3, 4].filter(idx => items[idx]).map(idx => ({ idx, item: items[idx].item, loss: startLoss(items[idx].item) }));
    const measured = later
      .filter(x => x.loss !== null && x.loss <= COUNTER_START_MAX_LOSS)
      .sort((a, b) => a.loss - b.loss)[0];
    const unmeasured = later.filter(x => x.loss === null && x.item !== 'Guardian Angel');
    const own = unmeasured.find(x => b.core.includes(x.item));
    return (measured || own || unmeasured[0])?.idx ?? -1;
  };

  const placeCounterItem = (itemName, reason, candidateIndices, { protectIE = false, allowCritBreak = false, nonCritOnly = false } = {}) => {
    const existingIdx = items.findIndex(x => x.item === itemName);
    if (existingIdx !== -1) {
      return { status: 'kept', idx: existingIdx, oldItem: null };
    }
    if (ctx.onHitPreset) {
      const idx = 4, slot = items[idx];
      if (!validOnHitFlex(itemName)) return {status:'exclusive_conflict',idx:-1,oldItem:null};
      if (slot.locked) return {status:'full',idx:-1,oldItem:null};
      items[idx] = {item:itemName, origItem:ON_HIT_FLEX, swapped:itemName!==ON_HIT_FLEX, locked:true, reason};
      return {status:'swapped',idx,oldItem:slot.item};
    }
    const isCounter = (x) => !b.core.includes(x.item) && !SUPPORT_STARTER_ITEMS.has(x.item);
    const buildIsFull = isCounter({ item: itemName }) && items.filter(isCounter).length >= MAX_COUNTER_ITEMS;
    const incomingIsCrit = isCritItem(itemName);
    const curCrit = countCritItems();
    let effectiveIndices = candidateIndices;
    let allowLockedPenSwap = false;
    const exclConflictIdx = findWrfExclusiveConflictIdx(itemName, items.map(x => x.item));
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
    // The item that helps least against this team makes room, unless the guide names another one.
    if (ctx.usefulness) {
      const loss = (idx) => {
        if (idx === guideSlots.get(itemName) || !items[idx]) return 0;
        // A marksman has room for one defensive item, so the revive takes the place of the other.
        if (group === 'ADC' && itemName === 'Guardian Angel' && items[idx].item === "Amaranth's Twinguard") return -1;
        return ctx.usefulness(items[idx].item);
      };
      effectiveIndices = [...effectiveIndices].sort((x, y) => loss(x) - loss(y));
    }
    if (itemName==='Maw of Malmortius' && ctx.flexThreatEvidence?.magic>=2 &&
        ctx.flexThreatEvidence.magic>ctx.flexThreatEvidence.physical && exclConflictIdx===-1) {
      const witIdx=items.findIndex(x=>x.item===ON_HIT_FLEX);
      if(witIdx>=2 && effectiveIndices.includes(witIdx)) effectiveIndices=[witIdx,...effectiveIndices.filter(i=>i!==witIdx)];
    }
    // Cores that counters broke up won about 3 points less than the ones they replaced (see
    // eval/README.md), so counters take slots 4 and 5, then 3, and leave the first two items alone.
    if (exclConflictIdx === -1 && champObj.measured?.[activeLane]?.cores?.length) {
      effectiveIndices = [...effectiveIndices.filter(i => i > 2), ...effectiveIndices.filter(i => i === 2)];
    }
    let blockedByCritFloor = false;
    let heldBack = false;
    let overLimit = false;
    const tryPick = (respectProtect, preferNonCritSlot) => {
      for (const idx of effectiveIndices) {
        if (idx < 0 || idx >= items.length) continue;
        const slot = items[idx];
        if (slot.item === ON_HIT_FLEX && !canReplaceWitsEnd(ctx,itemName)) continue;
        if (slot.locked && !(allowLockedPenSwap && idx === exclConflictIdx)) continue;
        // Protect foundational core slots across ALL 5 lanes:
        // - ADCs, Crit Melee Carries & any Crit Core-2 Build (Base or Custom): protect Slot #1 & Slot #2 unconditionally
        if ((group === 'ADC' || isCritMeleeBuild || isCritCore2) && (idx === 0 || idx === 1)) continue;
        // - Enchanter Supports: protect Slot #1 (Support starter) & Slot #2 (1st core Enchanter item like Ardent / Helia / Diadem)
        if (group === 'ENCHANTER' && isSupportRole && (idx === 0 || idx === 1)) continue;
        // - All other classes (AP, AD_MELEE, TANK, non-Support Enchanter): the first two items are the core as well
        if (idx === 0 || idx === 1) continue;
        if (isSupportRole && idx === 0 && SUPPORT_STARTER_ITEMS.has(slot.item)) continue;
        // Protect capstone multipliers: Infinity Edge (Crit) & Rabadon's Deathcap (AP)
        if ((protectIE || isCritMeleeBuild) && slot.item === 'Infinity Edge') continue;
        if (group === 'AP' && slot.item === "Rabadon's Deathcap") continue;
        // A marksman's % Armor Pen only makes room for another one, or where the guide itself gives it up.
        if (group === 'ADC' && ARMOR_PEN_PCT_ITEMS.has(slot.item) && !ARMOR_PEN_PCT_ITEMS.has(itemName) && idx !== guideSlots.get(itemName)) continue;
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
        if (buildIsFull && !isCounter(slot)) {
          overLimit = true;
          continue;
        }
        // A third item that measurably loses comes later in the build, or not at all.
        let target = idx;
        if (idx === 2 && losesStart(itemName)) {
          target = findBetterThird();
          if (target === -1) {
            heldBack = true;
            continue;
          }
          items[2] = items[target];
        }
        items[target] = {
          item: itemName,
          origItem: slot.origItem,
          swapped: itemName !== slot.origItem,
          locked: true,
          reason
        };
        return { status: 'swapped', idx: target, oldItem: slot.item };
      }
      return null;
    };
    // When inserting a 0%-Crit counter item into a Crit build, always try unlocked non-Crit flex slots FIRST!
    const picked = (!incomingIsCrit && minCritFloor > 0)
      ? (tryPick(true, true) || tryPick(true, false))
      : tryPick(true, false);
    if (picked) return picked;
    if (overLimit) {
      ctx.overLimit.push(itemName);
      return { status: 'full', idx: -1, oldItem: null };
    }
    if (heldBack) {
      ctx.heldBack.push(itemName);
      return { status: 'losing_start', idx: -1, oldItem: null };
    }
    if (blockedByCritFloor) return { status: 'crit_floor', idx: -1, oldItem: null };
    return { status: 'full', idx: -1, oldItem: null };
  };

  /**
   * The answer to a threat: the item the champion's own guide swaps in and the slot it gives up, or
   * else the engine's item for the class. A guide's item that would break up the core is left out.
   */
  // The slot that the guide itself gives up for an item.
  const guideSlots = new Map();
  const answerThreat = (threat, item, reason, order) => {
    if (ctx.onHitPreset) return {item, reason, order:[4]};
    const [from, to] = (!b.isCustom && b.situational?.[threat]) || [];
    if (!to || !ITEMS_BY_NAME[to]) return { item, reason, order };
    const conflict = findWrfExclusiveConflictIdx(to, items.map(x => x.item));
    if (conflict === 0 || conflict === 1) return { item, reason, order };
    const fromIdx = items.findIndex(x => x.item === from);
    if (fromIdx > 1) guideSlots.set(to, fromIdx);
    return {
      item: to,
      reason: to === item ? reason : (GUIDE_SWAP_REASONS[to] || ITEMS_BY_NAME[to].stats),
      order: fromIdx > 1 ? [fromIdx, ...order.filter(i => i !== fromIdx)] : order
    };
  };

  const setCounterBoots = (newT2, newT3, reason) => {
    if (!validBootPair(newT2,newT3)) return `Kept ${ctx.bootT3} (counter boots unavailable)`;
    ctx.bootT2 = newT2;
    ctx.bootT3 = newT3;
    if (b.bootT2 !== newT2) {
      ctx.bootSwapped = true;
      ctx.bootReason = reason;
      return `Swapped ${b.bootT3} → ${newT3}`;
    }
    ctx.bootSwapped = false;
    ctx.bootReason = '';
    return `Kept ${newT3} (base boots)`;
  };

  // Rule-valid Wild Rift 7.3h Rune Counter Helper:
  // - If targetRune is already present in primary or secondary -> keeps & locks it (zero duplicates!)
  // - If targetRune belongs to primaryTree -> swaps exact slot (0, 1, or 2) in Primary Tree if unlocked
  // - Otherwise -> swaps Secondary Rune if unlocked
  // - A page that measurably wins less than the current one is only made when the match clearly needs it
  const applyCounterRune = (targetRune, reason, { isNeeded = false, fromProfile = false } = {}) => {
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
    const page = [keystone, ...primaryRunesObj.map(r => r.name), secondaryRuneObj.name];
    const slotIdx = meta.tree === primaryTree && meta.slot >= 0 && meta.slot < primaryRunesObj.length ? meta.slot + 1 : 4;
    const loss = measuredLoss(champObj.measured?.[activeLane]?.runes, page, page.map((name, i) => (i === slotIdx ? targetRune : name)));
    if (loss > COUNTER_RUNE_MAX_LOSS && !isNeeded) return { status: 'skip', oldRune: null, newRune: targetRune };
    if (meta.tree === primaryTree && meta.slot >= 0 && meta.slot < primaryRunesObj.length) {
      const slotObj = primaryRunesObj[meta.slot];
      if (slotObj.locked) return { status: 'locked', oldRune: null, newRune: targetRune };
      const old = slotObj.name;
      slotObj.name = targetRune;
      slotObj.swapped = targetRune !== slotObj.orig;
      slotObj.locked = true;
      slotObj.reason = reason;
      runeSwaps.push({ oldRune: old, newRune: targetRune, reason, slotType: 'primary', slotIdx: meta.slot, ...(fromProfile ? { fromProfile } : {}) });
      return { status: 'swapped', oldRune: old, newRune: targetRune };
    } else {
      if (secondaryRuneObj.locked) return { status: 'locked', oldRune: null, newRune: targetRune };
      const old = secondaryRuneObj.name;
      secondaryRuneObj.name = targetRune;
      secondaryRuneObj.swapped = targetRune !== secondaryRuneObj.orig;
      secondaryRuneObj.locked = true;
      secondaryRuneObj.reason = reason;
      runeSwaps.push({ oldRune: old, newRune: targetRune, reason, slotType: 'secondary', ...(fromProfile ? { fromProfile } : {}) });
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

  Object.assign(ctx, {
    hasSmite, isCritItem, isCritCore2, isCritMeleeBuild, minCritFloor, measuredStarts, placeCounterItem, answerThreat, losesStart, findBetterThird, setCounterBoots,
    applyCounterRune, applyCounterSpell
  });
}
