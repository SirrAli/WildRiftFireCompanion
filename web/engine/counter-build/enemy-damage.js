/** What kind of burst the enemies deal, and the defensive item that fits a marksman. */
function readEnemyDamage(ctx) {
  const { draftCtx, threatSet, effArchetype, items, b } = ctx;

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
  // Uses top-level SUPPRESSION_CHAMPS (Warwick, Skarner, Sett, Ambessa)
  const hasSuppressionEnemy = draftEnemyList.some(e => SUPPRESSION_CHAMPS.has(e.name));
  const hasMilioAlly = Boolean(draftCtx && draftCtx.allyPartner && draftCtx.allyPartner.name === 'Milio');

  const pickAdcDefensiveItem = (ccActive) => {
    const ccCover = hasMilioAlly ? 'Milio R + Cleanse cover CC' : 'Cleanse + Tenacity cover CC';
    const ccSuffix = ccActive ? ` (${ccCover})` : '';
    const f = ctx.flexThreatEvidence || flexThreatEvidence(ctx);
    const decisiveMagicBurst = ctx.preferMagicBurstCounter;
    if (decisiveMagicBurst) return {item:'Maw of Malmortius',reason:`Magic Lifeline Shield + MR vs decisive magic burst: ${burstSourceNames(f.magicBurst,f.fed)}${ccSuffix}.`};
    if (effArchetype === 'On-Hit' || items.some(s=>s.item===ON_HIT_FLEX)) {
      if (isPureHeavyApBurst) {
        return {
          item: "Wit's End",
          reason: `+45 MR + 50% AS + 20% Tenacity vs sustained magic damage${ccSuffix}.`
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
    if (sbIdx === -1 && !b.isCustom && b.situational?.burst?.[1] === 'Guardian Angel') {
      return {
        item: 'Guardian Angel',
        reason: `+40 Armor + Revive Stasis vs mixed Burst${ccSuffix}.`
      };
    }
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

  Object.assign(ctx, {
    draftEnemyList, _critEnemies: draftEnemyList.filter(isCritEnemyChamp), hasFedAp, hasFedAdBurst, hasFedCrit,
    draftApCount, draftAdBurstCount, draftApBurstCount,
    isPureHeavyApBurst, isPureAdBurst, hasSuppressionEnemy, hasMilioAlly, pickAdcDefensiveItem
  });
  ctx.flexThreatEvidence = flexThreatEvidence(ctx);
}
