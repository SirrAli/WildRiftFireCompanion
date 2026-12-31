/** Defensive boots only when the enemy team really asks for them. */
function chooseBoots(ctx) {
  const {
    draftCtx, b, items, draftEnemyList, threatSet, setCounterBoots, notes, draftAdBurstCount,
    draftApBurstCount, hasFedAp, hasFedCrit, hasFedAdBurst, _critEnemies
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

      // Which dangers are big enough for defensive boots. The limits are close to the ones the engine had from the start.
      const stats=items.map(s=>ITEMS_BY_NAME[s.item]?.stats||'');
      const hasMR=stats.some(x=>MAGIC_RESIST_STAT.test(x));
      const hasArmor=stats.some(x=>ARMOR_STAT.test(x));
      const f=ctx.flexThreatEvidence;
      // A carry with Wit's End/Maw or armor already has part of the answer. Only
      // stack defensive boots if the remaining pressure is substantial.
      const passes = {
        cc: isHeavyCcTeam(draftEnemyList,draftCtx),
        ap: apWeight >= 3 ||
          (draftApBurstCount>=2 && f.magic>=2 && !hasMR) || (hasFedAp && (!hasMR || isDefBaseBoot)) ||
          (isDefBaseBoot && apWeight >= 2 && apWeight >= adWeight),
        ad: adWeight >= 3.5 ||
          (adWeight>=3 && !hasArmor && (draftAdBurstCount>=2 || _critEnemies.length>=2)) ||
          ((hasFedCrit||hasFedAdBurst) && (!hasArmor || adWeight>=3.5)) ||
          (isDefBaseBoot && adWeight>=3 && apWeight<=1)
      };
      const marked = {
        cc: draftManual.has('cc'),
        ap: draftManual.has('ap') || (draftManual.has('burst') && f.magic>f.physical && f.magic>0),
        ad: draftManual.has('crit') || (draftManual.has('burst') && !(f.magic>f.physical && f.magic>0))
      };
      // What the player marked comes first. Then crowd control, even with more physical damage in the team:
      // whoever cannot walk away dies with armor too. Between magic and physical the larger decides.
      const danger = [['cc', ccWeight], ['ap', apWeight], ['ad', adWeight]]
        .filter(([kind]) => passes[kind] || marked[kind])
        .sort(([a, m], [z, n]) => (marked[z] - marked[a]) || ((z === 'cc') - (a === 'cc')) || (n - m))[0]?.[0];

      if ((danger === 'cc' || danger === 'ap') && validBootPair("Mercury's Treads",'Chainlaced Crushers')) {
        const reason = danger === 'cc'
          ? (draftManual.has('cc') ? '30% Tenacity + MR (player-marked CC priority).' : `30% Tenacity + MR vs heavy CC (${draftCcCount} CC).`)
          : `+30 MR + Magic Shield vs heavy AP (${draftApCount} AP${draftApBurstCount >= 2 ? `, ${draftApBurstCount} AP burst` : ''}).`;
        const msg = setCounterBoots("Mercury's Treads", 'Chainlaced Crushers', reason);
        notes.push(`Boots: ${msg} (${reason.replace(/\.$/, '')}).`);
      } else if (danger === 'ad' && validBootPair('Plated Steelcaps','Armored Advance')) {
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
