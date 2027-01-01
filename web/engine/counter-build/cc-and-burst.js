/** Tenacity, cleanse and survival against lockdown, magic damage and burst. */
function counterCcAndBurst(ctx) {
  const {
    draftCtx, threatSet, group, isPureHeavyApBurst, hasSuppressionEnemy, champObj, items,
    effArchetype, isCritMeleeBuild, draftApCount, pickAdcDefensiveItem, hasMilioAlly, placeCounterItem,
    isSupportRole, spellsObj, draftEnemyList, hasFedAp, isPureAdBurst, notes,
    _critEnemies, answerThreat, isBurstLarger
  } = ctx;

  const f=ctx.flexThreatEvidence;
  const decisiveMagicBurst=ctx.preferMagicBurstCounter;
  if (threatSet.has('cc')) {
    const parts = [];
    let itemPick, itemReason;
    let isCoveredByKit = false;
    // The guide's own swap is for crowd control alone; answers to a second threat stay the engine's.
    let guideCanAnswer = !hasSuppressionEnemy || group !== 'AD_MELEE';
    const suppressors = draftEnemyList.filter(e => SUPPRESSION_CHAMPS.has(e.name)).map(e => e.name);
    // The item answers burst instead when that is the larger need, or when Cleanse covers the crowd control.
    const isItemForBurst = threatSet.has('burst') && isBurstLarger;
    const isApVsAdBurst = group === 'AP' && isItemForBurst && !isPureHeavyApBurst
      && draftEnemyList.some(e => divesOrBursts(e) && !(e.tags || []).includes('ap'));
    const isAdcBurstOverride = group === 'ADC' && (isItemForBurst || decisiveMagicBurst && (threatSet.has('ap')||threatSet.has('burst'))) && !hasSuppressionEnemy;
    const isMeleeCritCarry = group === 'AD_MELEE' && (isCritEnemyChamp(champObj) || items.some(x => x.item === 'Immortal Shieldbow'));
    if (group === 'ENCHANTER') {
      itemPick = isItemForBurst ? 'Locket of the Iron Solari' : "Mikael's Blessing";
      itemReason = isItemForBurst ? 'Team-wide 250–370 Anti-Burst Shield.' : 'Active Cleanse + 150–250 Heal for carry.';
      if (isItemForBurst) guideCanAnswer = false;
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
        if (items.some(x => x.item === 'Edge of Night')) {
          itemPick = 'Edge of Night';
          itemReason = 'Spell Shield blocks engage CC + lethality pressure.';
        } else {
          itemPick = "Sterak's Gage";
          itemReason = '+20% Tenacity + 400 HP + Lifeline Shield vs CC & Burst.';
        }
      } else if (isCritMeleeBuild && isItemForBurst && !hasSuppressionEnemy) {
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
      isCoveredByKit = true;
      const isSivirShield = champObj.name === 'Sivir';
      const keepDef = items.find(x =>
        x.item === 'Guardian Angel' || x.item === "Amaranth's Twinguard"
        || (isSivirShield && (x.item === 'Bloodthirster' || x.item === 'Immortal Shieldbow'))
      );
      itemPick = keepDef.item;
      itemReason = isSivirShield
        ? `Kept ${keepDef.item} — Sivir Spell Shield (E) + Cleanse cover standard CC (flex QSS 1100g vs suppression).`
        : `Kept ${keepDef.item} — Ally Milio R + Cleanse already cover standard CC.`;
    } else if (group==='ADC' && witsFits(ctx) && !hasSuppressionEnemy && threatSet.has('ap') &&
        spellsObj.some(s=>s.name==='Cleanse') && !decisiveMagicBurst) {
      guideCanAnswer = false;
      itemPick = ON_HIT_FLEX;
      itemReason = 'Magic Resist + Tenacity + attack speed; Cleanse answers removable hard CC.';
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
    const r = isCoveredByKit
      ? { status: 'covered' }
      : placeCounterItem(itemPick, ccPick.reason, ccPick.order, { protectIE: group === 'ADC' || isCritMeleeBuild });
    if (isCoveredByKit) parts.push(ccPick.reason.replace(/\.$/, ''));
    if (r.status === 'swapped') {
      const extraTag = itemPick === 'Mercurial Scimitar'
        ? ' (rush QSS 1100g)'
        : (isAdcBurstOverride ? ' (flex QSS 1100g vs suppression)' : '');
      parts.push(`Swapped ${r.oldItem} → ${itemPick} (Slot #${r.idx + 1})${extraTag}`);
    } else if (r.status === 'kept') {
      items[r.idx].locked = true;
      parts.push(`Kept ${itemPick} (Slot #${r.idx + 1})`);
    } else if (r.status === 'exclusive_conflict' && isWrfActiveItem(itemPick)) {
      const fbPick = group === 'AP' ? "Banshee's Veil" : (group === 'ENCHANTER' ? "Banshee's Veil" : (group === 'ADC' ? 'Guardian Angel' : "Sterak's Gage"));
      const rFb = placeCounterItem(fbPick, `Non-active defensive fallback (keeps ${r.oldItem} as your 1 Active item).`, [4, 3, 2, 1], { protectIE: group === 'ADC' || isCritMeleeBuild });
      if (rFb.status === 'swapped') parts.push(`Kept Active ${r.oldItem} — Swapped ${rFb.oldItem} → ${fbPick} (Slot #${rFb.idx + 1})`);
      else if (rFb.status === 'kept') { items[rFb.idx].locked = true; parts.push(`Kept Active ${r.oldItem} + ${fbPick} (Slot #${rFb.idx + 1})`); }
      else parts.push(`Kept protected Active ${r.oldItem} (Wild Rift 1-Active limit — skipped ${itemPick})`);
    }

    if (!isSupportRole && (group === 'ADC' || effArchetype === 'AP Mage' || effArchetype === 'AP Assassin')) {
      if (suppressors.length) {
        parts.push(`⚠️ Suppression/Un-cleansable (${suppressors.join(', ')}): Cleanse cannot break Suppression/Knockups — space carefully`);
      }
      if (CC_IMMUNE_CHAMPS.has(champObj.name)) {
        parts.push(`Built-in CC immunity (${champObj.name}) saves Summoner Spell slot`);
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
    } else if (group === 'AP' && threatSet.has('burst') && isBurstLarger && isPureAdBurst) {
      apBurstOverride = true;
      itemPick = "Zhonya's Hourglass";
      itemReason = '2.5s Stasis + 40 Armor denies AD burst dive.';
    } else if (group === 'ENCHANTER') {
      itemPick = 'Locket of the Iron Solari';
      itemReason = '+30 MR + 300 HP + Team-wide 250–370 Shield absorbs AP burst.';
    } else if (group === 'AP') {
      itemPick = "Banshee's Veil";
      itemReason = '+40 MR + Spell Shield.';
    } else if ((group === 'ADC' || group === 'AD_MELEE' && items.some(x=>x.item===ON_HIT_FLEX)) && decisiveMagicBurst) {
      apBurstOverride = true;
      itemPick = 'Maw of Malmortius';
      itemReason = 'Magic Lifeline Shield + MR vs decisive AP burst: '+burstSourceNames(f.magicBurst,f.fed)+'.';
    } else if (group === 'ADC' && threatSet.has('burst') && isBurstLarger && !isPureHeavyApBurst) {
      apBurstOverride = true;
      const p = pickAdcDefensiveItem(false);
      itemPick = p.item;
      itemReason = p.reason;
    } else {
      itemPick = witsFits(ctx) ? ON_HIT_FLEX : 'Maw of Malmortius';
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

    notes.push(`vs Burst/Dive: ${parts.join('; ')}.`);
  }
}
