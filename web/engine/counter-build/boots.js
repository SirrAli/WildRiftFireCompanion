/** Defensive boots only when the enemy team really asks for them. */
function chooseBoots(ctx) {
  const {
    draftCtx, b, draftEnemyList, threatSet, setCounterBoots, notes, draftAdBurstCount,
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
      const draftHeavyCcCount = draftEnemyList.filter(e => HEAVY_LOCKDOWN_CC.has(e.name)).length;
      const isFed = (e) => Boolean(draftCtx.fedEnemies?.has(e.name));
      const support = draftCtx.enemySlots?.[ENEMY_SLOT_LANES.indexOf('Support')]?.name;
      const isSupport = (e) => (draftCtx.enemySlots ? e.name === support : SUPPORT_ARCHETYPES.has(e.archetype));
      const damage = draftEnemyList.map(e => ({ e, ...damageWeights(e, { isSupport: isSupport(e), isFed: isFed(e) }) }));
      // How many enemies are behind each danger, a fed one counting twice.
      const sum = (kind) => damage.reduce((n, d) => n + d[kind] * (isFed(d.e) ? 2 : 1), 0);
      const ccWeight = sumLockdown(draftEnemyList, draftCtx.fedEnemies);
      const apWeight = sum('magic');
      const adWeight = sum('physical');
      const draftCcCount = draftEnemyList.filter(hasAnswerableCc).length;
      const draftApCount = damage.filter(d => d.magic).length;
      const draftAdCount = damage.filter(d => d.physical).length;
      const hasStat = (stat, among = items) => among.some(x => stat.test(ITEMS_BY_NAME[x.item]?.stats || ''));

      // Which dangers are big enough for defensive boots.
      const passes = isDefBaseBoot
        // Frontliners / Defensive-boot champions dynamically pick Mercs vs Steelcaps for the comp
        ? {
            cc: draftHeavyCcCount >= 2 || ccWeight >= 4 || (ccWeight >= 3 && apWeight >= 2),
            ap: apWeight >= 3 || (apWeight >= 2 && apWeight >= adWeight),
            ad: adWeight >= 4 || (adWeight >= 3 && (draftAdBurstCount >= 2 || apWeight <= 1))
              || threatSet.has('crit')
          }
        // Offensive / Core-boot champions across ALL lanes (ADC, Mages, Assassins, Enchanters, Fighters)
        // None of the site's guides that start from offensive boots ever swaps them, while every guide
        // with defensive ones does. So only an extreme team, a team the items leave unanswered or the
        // player's own mark is reason enough.
        : {
            cc: draftHeavyCcCount >= 3 || ccWeight >= 4,
            ap: apWeight >= 4 || (apWeight >= 3 && !hasStat(/\+\d+ (MR|Magic Resist)/i))
              || draftApBurstCount >= 3 || hasFedAp,
            ad: draftAdBurstCount >= 3 || adWeight >= 5
              // Boots are bought early, and armor in the last two items comes too late to stand in for them.
              || (adWeight >= 4 && !hasStat(/\+\d+ Armor(?!\s*Pen)/i, items.slice(0, 3)))
              || hasFedCrit || hasFedAdBurst
          };
      const marked = {
        cc: draftManual.has('cc'),
        ap: draftManual.has('ap'),
        ad: draftManual.has('crit') || (draftManual.has('burst') && !(draftApBurstCount >= 2 && draftAdBurstCount === 0))
      };
      // The danger with the most enemies behind it decides. What the player marked comes first, and on a
      // tie the order here does: tenacity, then magic, then physical.
      const danger = [['cc', ccWeight], ['ap', apWeight], ['ad', adWeight]]
        .filter(([kind]) => passes[kind] || marked[kind])
        .sort(([a, m], [z, n]) => (marked[z] - marked[a]) || (n - m))[0]?.[0];

      if (danger === 'cc' || danger === 'ap') {
        const reason = danger === 'cc'
          ? `30% Tenacity + MR vs heavy CC (${draftCcCount} CC${draftHeavyCcCount ? `, ${draftHeavyCcCount} long lockdown` : ''}).`
          : `+30 MR + Magic Shield vs heavy AP (${draftApCount} AP${draftApBurstCount >= 2 ? `, ${draftApBurstCount} AP burst` : ''}).`;
        const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', reason);
        notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
      } else if (danger === 'ad') {
        const extra = draftAdBurstCount >= 2 ? `, ${draftAdBurstCount} AD burst` : (_critEnemies.length >= 2 ? `, ${_critEnemies.length} crit` : '');
        const reason = `-10% AA Dmg + Armor vs AD-heavy comp (${draftAdCount} AD${extra}).`;
        const msg = setCounterBoots('Plated Steelcaps', 'Armored Advance', reason);
        notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
      } else if (threatSet.has('cc') || threatSet.has('ap') || threatSet.has('burst') || (!isDefBaseBoot && threatSet.has('poke'))) {
        notes.push(isDefBaseBoot
          ? `Boots: Kept ${b.bootT3} (optimal defensive base boots for this comp).`
          : `Boots: Kept ${b.bootT3} (base boots — enemy CC/AP/AD below defensive-boot threshold).`);
      }
    }
  }
}
