// No guide on the site starts with Cleanse, and the spell guides keep it for heavy lockdown. Two such
// enemies are our own line: one is dodged or answered with an item.
const CLEANSE_MIN_LOCKDOWN = 2;

/** Tenacity, cleanse and survival against lockdown, magic damage and burst. */
function counterCcAndBurst(ctx) {
  const {
    draftCtx, threatSet, group, draftAdBurstCount, isPureHeavyApBurst, hasSuppressionEnemy, champObj, items,
    effArchetype, isCritMeleeBuild, draftApCount, pickAdcDefensiveItem, hasMilioAlly, placeCounterItem,
    applyCounterRune, isSupportRole, applyCounterSpell, draftEnemyList, hasFedAp, isPureAdBurst, notes,
    _critEnemies, answerThreat
  } = ctx;

  if (threatSet.has('cc')) {
    const parts = [];
    let itemPick, itemReason;
    // The guide's own swap is for crowd control alone; answers to a second threat stay the engine's.
    let guideCanAnswer = !hasSuppressionEnemy || group !== 'AD_MELEE';
    const isApVsAdBurst = group === 'AP' && threatSet.has('burst') && draftAdBurstCount >= 1 && !isPureHeavyApBurst;
    const isAdcBurstOverride = group === 'ADC' && threatSet.has('burst') && !hasSuppressionEnemy;
    const isMeleeCritCarry = group === 'AD_MELEE' && (isCritEnemyChamp(champObj) || items.some(x => x.item === 'Immortal Shieldbow'));
    if (group === 'ENCHANTER') {
      itemPick = "Mikael's Blessing";
      itemReason = 'Active Cleanse + 150–250 Heal for carry.';
    } else if (group === 'AP') {
      if (isApVsAdBurst) {
        guideCanAnswer = false;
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
          guideCanAnswer = false;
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
        guideCanAnswer = false;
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
      guideCanAnswer = false;
      const p = pickAdcDefensiveItem(true);
      itemPick = p.item;
      itemReason = p.reason;
    } else if (group === 'ADC' && !hasSuppressionEnemy && (
      (champObj.name === 'Sivir' && items.some(x => x.item === 'Bloodthirster' || x.item === 'Guardian Angel' || x.item === 'Immortal Shieldbow' || x.item === "Amaranth's Twinguard"))
      || (hasMilioAlly && items.some(x => x.item === 'Guardian Angel' || x.item === "Amaranth's Twinguard"))
    )) {
      guideCanAnswer = false;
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
    const ccOrder = [4, 3, 2, 1];
    const ccPick = guideCanAnswer
      ? answerThreat('cc', itemPick, itemReason, ccOrder)
      : { item: itemPick, reason: itemReason, order: ccOrder };
    itemPick = ccPick.item;
    const r = placeCounterItem(itemPick, ccPick.reason, ccPick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') {
      const extraTag = itemPick === 'Mercurial Scimitar'
        ? ' (rush QSS 1100g)'
        : (isAdcBurstOverride ? ' (flex QSS 1100g vs suppression)' : '');
      parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})${extraTag}`);
    } else if (r.status === 'kept') {
      items[r.idx].locked = true;
      parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`);
    } else if (r.status === 'exclusive_conflict' && isWrfActiveItem(itemPick)) {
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
      const cleansable = draftEnemyList.filter(e => HEAVY_LOCKDOWN_CC.has(e.name) && !SUPPRESSION_CHAMPS.has(e.name));
      const isMarked = draftCtx?.manualThreats?.has('cc') || cleansable.some(e => draftCtx?.fedEnemies?.has(e.name));
      const wantsCleanse = draftEnemyList.length === 0 || cleansable.length >= CLEANSE_MIN_LOCKDOWN || isMarked;
      if (suppressors.length) {
        parts.push(`⚠️ Suppression/Un-cleansable (${suppressors.join(', ')}): Cleanse cannot break Suppression/Knockups — space carefully`);
      }
      if (CC_IMMUNE_CHAMPS.has(champObj.name)) {
        parts.push(`Built-in CC immunity (${champObj.name}) saves Summoner Spell slot`);
        if (threatSet.has('burst')) {
          const spB = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs burst (kit covers CC).', ['Ghost', 'Heal']);
          if (spB.status === 'swapped') parts.push(`Spell: ${spB.oldSpell} → Barrier (vs Burst)`);
        }
      } else if (wantsCleanse) {
        const sp = applyCounterSpell('Cleanse', 'Removes cleansable CC & grants 0.25s CC immunity.', ['Barrier', 'Ghost', 'Ignite', 'Heal']);
        if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Cleanse`);
      } else if (threatSet.has('burst')) {
        const spB = applyCounterSpell('Barrier', 'Instant 120–560 Shield vs Burst (too little lockdown for Cleanse).', ['Ghost', 'Heal']);
        if (spB.status === 'swapped') parts.push(`Spell: ${spB.oldSpell} → Barrier (vs Burst)`);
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
        const alreadyHasMr = items.some(x => x.item === 'Maw of Malmortius' || x.item === 'Mercurial Scimitar' || x.item === 'Force of Nature' || x.item === "Wit's End" || x.item === 'Kaenic Rookern');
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
    const pick = apBurstOverride
      ? { item: itemPick, reason: itemReason, order: [4, 3, 2, 1] }
      : answerThreat('ap', itemPick, itemReason, [4, 3, 2, 1]);
    itemPick = pick.item;
    const r = placeCounterItem(itemPick, pick.reason, pick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})`);
    else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`); }
    else if (r.status === 'lifeline_conflict') parts.push(`Kept protected ${r.oldItem} in Slot #${r.idx + 1} (Lifeline unique — skipped ${itemPick})`);
    else if (r.status === 'exclusive_conflict' && isWrfActiveItem(itemPick)) {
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
    const pick = group === 'ADC' || isPureHeavyApBurst
      ? { item: itemPick, reason: itemReason, order: [4, 3, 2, 1] }
      : answerThreat('burst', itemPick, itemReason, [4, 3, 2, 1]);
    itemPick = pick.item;
    const r = placeCounterItem(itemPick, pick.reason, pick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})`);
    else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`); }
    else if (r.status === 'lifeline_conflict') parts.push(`Kept protected ${r.oldItem} in Slot #${r.idx + 1} (Lifeline unique — skipped ${itemPick})`);
    else if (r.status === 'exclusive_conflict' && isWrfActiveItem(itemPick)) {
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
}
