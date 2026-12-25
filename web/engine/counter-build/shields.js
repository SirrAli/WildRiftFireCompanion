/**
 * Another threat comes from more enemies than have shields, so its item gets a slot first. A threat
 * the player marked never waits.
 */
function shieldsCanWait({ threatSet, draftCtx }) {
  const enemies = (draftCtx?.enemies || []).filter(Boolean);
  if (draftCtx?.manualThreats?.has('shields')) return false;
  const shields = enemies.filter(shieldsInFights).length;
  return ['ap', 'tanks', 'burst', 'cc'].some(threat => threatSet.has(threat)
    && enemies.filter(e => (e.tags || []).includes(threat)).length > shields);
}

/** Anti-shield items for everyone but marksmen. */
function counterShields(ctx) {
  const { threatSet, group, placeCounterItem, answerThreat, notes, items, isCritMeleeBuild, b } = ctx;

  // 2. vs Heavy Shields (Non-ADC runs immediately; ADC Serpent's Fang deferred after CC/Burst/Tanks so survival & core always win!)
  if (threatSet.has('shields') && group !== 'ADC') {
    if (group === 'AP' || group === 'ENCHANTER' || (group === 'TANK' && b.situational?.shields)) {
      const shieldOrder = group === 'ENCHANTER' ? [4, 3, 2] : [4, 3, 2, 1];
      const pick = answerThreat('shields', "Oceanid's Trident", 'Cuts enemy shields up to 60% (Single) / 45% (AoE).', shieldOrder);
      const r = placeCounterItem(pick.item, pick.reason, pick.order);
      if (r.status === 'swapped') {
        notes.push(`vs Shields: Swapped ${r.oldItem} → ${pick.item} in Slot #${r.idx + 1}.`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        notes.push(`vs Shields: Kept ${pick.item} in Slot #${r.idx + 1}.`);
      }
    } else if (group === 'AD_MELEE') {
      const meleeShieldOrder = isCritMeleeBuild ? [4, 3] : [3, 4, 2, 1];
      const { order } = answerThreat('shields', "Serpent's Fang", '', meleeShieldOrder);
      const r = placeCounterItem("Serpent's Fang", 'Cuts enemy shields up to 60% Melee / 45% Ranged.', order, { protectIE: isCritMeleeBuild, nonCritOnly: isCritMeleeBuild });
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
}

/** Marksmen wait until survival and penetration have their slots. */
function counterShieldsAsMarksman(ctx) {
  const { threatSet, group, placeCounterItem, minCritFloor, notes, items } = ctx;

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
}
