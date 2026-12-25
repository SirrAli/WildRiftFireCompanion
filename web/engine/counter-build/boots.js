/** Defensive boots only when the enemy team really asks for them. */
function chooseBoots(ctx) {
  const {
    draftCtx, b, draftEnemyList, threatSet, setCounterBoots, notes, draftApCount, draftAdBurstCount,
    draftApBurstCount, hasFedAp, hasFedCrit, hasFedAdBurst, _critEnemies, items
  } = ctx;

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
      const draftCcCount = draftEnemyList.filter(hasAnswerableCc).length;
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
        // None of the site's guides that start from offensive boots ever swaps them, while every guide
        // with defensive ones does. So only an extreme team, a team the items leave unanswered or the
        // player's own mark is reason enough.
        const extremeCc = draftHeavyCcCount >= 3 || draftCcCount >= 4 || draftManual.has('cc');
        const hasStat = (stat) => items.some(x => stat.test(ITEMS_BY_NAME[x.item]?.stats || ''));
        const extremeAp = draftApCount >= 4 || (draftApCount >= 3 && !hasStat(/\+\d+ (MR|Magic Resist)/i)) || draftApBurstCount >= 3 || draftManual.has('ap') || hasFedAp;
        const extremeAd = draftAdBurstCount >= 3 || draftAdCount >= 5
          || (draftAdCount >= 4 && !hasStat(/\+\d+ Armor(?!\s*Pen)/i))
          || draftManual.has('crit') || hasFedCrit || hasFedAdBurst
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
}
