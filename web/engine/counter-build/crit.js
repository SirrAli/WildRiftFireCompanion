/** Armor against critical strikes and fast attackers. */
function counterCrit(ctx) {
  const {
    draftCtx, threatSet, group, placeCounterItem, items, notes, effArchetype, champObj, applyCounterSpell, answerThreat
  } = ctx;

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
      const r = placeCounterItem("Randuin's Omen", '-30% Crit Damage taken + 75 Armor + 400 HP + Countercurrent MS.', answerThreat('crit', "Randuin's Omen", '', [3, 4, 2, 1]).order);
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
      const r = placeCounterItem("Randuin's Omen", '-30% Crit Damage taken + 75 Armor + 400 HP.', answerThreat('crit', "Randuin's Omen", '', [4, 3, 2]).order);
      if (r.status === 'swapped') {
        notes.push(`vs Heavy Crit${critTag}: Swapped ${r.oldItem} → Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg).`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        notes.push(`vs Heavy Crit${critTag}: Kept Randuin's Omen (Slot #${r.idx + 1}, -30% Crit Dmg).`);
      }
    } else if (group === 'ENCHANTER') {
      const parts = [];
      const activeReservedForCc = threatSet.has('cc') || items.some(x => x.locked && isWrfActiveItem(x.item));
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

  Object.assign(ctx, { _critEnemies });
}
