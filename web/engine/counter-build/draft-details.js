/** Finishing rune and bot lane summoner spells for this exact draft. */
function adaptToDraft(ctx) {
  const {
    draftCtx, activeLane, threatSet, champObj, group, primaryTree, primaryRunesObj, applyCounterRune, notes,
    effArchetype, isCritMeleeBuild, items, hasSmite, spellsObj, applyCounterSpell
  } = ctx;

  // 6. Smart Cut Down vs Coup de Grace & Bot Lane Duo Spell Coordination (v3.5)
  ctx.duoSynergyInfo = null;
  if (draftCtx) {
    const ctxRole = draftCtx.myRole || activeLane;
    const allyPartner = (ctxRole === 'Dragon' || ctxRole === 'Support') ? (draftCtx.allyPartner || null) : null;
    const compStats = analyzeEnemyComp(draftCtx.enemies || [], threatSet);
    const hasEngageAlly = Boolean(allyPartner && ctxRole === 'Dragon' && ENGAGE_SUPPORTS.has(allyPartner.name));
    const isAllInAdc = ALL_IN_ADCS.has(champObj.name);

    if (allyPartner) {
      ctx.duoSynergyInfo = checkBotSynergy(ctxRole, champObj, allyPartner) || {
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
          notes.push(`Bot Lane Sync (${allyPartner.name} • ${allySecondSpell}): ${ctx.duoSynergyInfo.styleTag} — play off ${allyPartner.name}'s engage with Flash + ${secondSp}.`);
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
}
