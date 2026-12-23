/** Healing and regeneration against poke. */
function addSustain(ctx) {
  const {
    threatSet, group, effArchetype, items, minCritFloor, isCritItem, placeCounterItem, losesStart, applyCounterRune,
    primaryRunesObj, secondaryRuneObj, notes, champObj, isSupportRole, isJungleRole, isCritMeleeBuild
  } = ctx;

  // 5. Sustain / vs Poke (Items + Boots + Second Wind / Legend: Bloodline!)
  if (threatSet.has('sustain') || threatSet.has('poke')) {
    if (group === 'ADC') {
      const parts = [];
      const sustainItem = effArchetype === 'On-Hit' ? 'Blade of the Ruined King' : 'Bloodthirster';
      const idx = items.findIndex(x => x.item === sustainItem);
      const existingLS = items.find(x => x.item === 'Blade of the Ruined King' || x.item === 'Mercurial Scimitar' || x.item === 'Bloodthirster');
      const wouldDelayCritCore = minCritFloor > 0 && !isCritItem(sustainItem);
      if (idx > 2 && !wouldDelayCritCore && !items[idx].locked && !items[2].locked && !losesStart(sustainItem)) {
        const moved = items.splice(idx, 1)[0];
        moved.swapped = true;
        moved.locked = true;
        moved.reason = 'Moved earlier to Slot #3 for lane/mid sustain.';
        items.splice(2, 0, moved);
        parts.push(`Moved ${sustainItem} earlier to Slot #3`);
      } else if (idx !== -1) {
        items[idx].locked = true;
        parts.push(wouldDelayCritCore && idx > 2
          ? `Kept ${sustainItem} in Slot #${idx + 1} (protects 75% Crit + IE spike — rush Vampiric Scepter 1100g early if needed)`
          : `Kept ${sustainItem} in Slot #${idx + 1}`);
      } else if (existingLS) {
        existingLS.locked = true;
        parts.push(`Relying on ${existingLS.item} for Lifesteal (avoids double 0%-Crit lifesteal & protects Crit core)`);
      } else {
        const rSus = placeCounterItem(sustainItem, sustainItem === 'Bloodthirster' ? '+15% LS + Overheal Shield.' : '+12% LS vs Poke.', [4, 3], { protectIE: true, nonCritOnly: minCritFloor > 0 });
        if (rSus.status === 'swapped') parts.push(`Swapped ${rSus.oldItem} → ${sustainItem} (Slot #${rSus.idx + 1})`);
        else parts.push(`Protected 75% Crit core (using Second Wind; optional Vampiric Scepter 1100g early)`);
      }
      // vs Poke: Apply Second Wind (Resolve Secondary) while preserving Legend: Alacrity AS feel!
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after lane poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (primaryRunesObj.some(r => r.name === 'Legend: Bloodline') || secondaryRuneObj.name === 'Legend: Bloodline') {
        parts.push(`Rune: Legend: Bloodline active`);
      }

      notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'TANK') {
      const parts = [];
      const r = placeCounterItem("Warmog's Armor", '3.5% Max HP/s regen out of combat (≥1250 bHP).', [2, 3, 4, 1]);
      if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Warmog's Armor (Slot #${r.idx + 1})`);
      else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept Warmog's Armor (Slot #${r.idx + 1})`); }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after lane poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'AP') {
      const parts = [];
      const MANALESS_AP = new Set(['Akali', 'Katarina', 'Kennen', 'Mordekaiser', 'Rumble', 'Vladimir', 'Gwen']);
      const isManalessAp = MANALESS_AP.has(champObj.name) || (champObj.stats && champObj.stats.mp === 0);
      const existing = items.findIndex(x => x.item === 'Rod of Ages' || x.item === 'Riftmaker');
      if (existing !== -1) {
        items[existing].locked = true;
        parts.push(`Kept ${items[existing].item} (Slot #${existing + 1})`);
      } else if (isSupportRole || isJungleRole || effArchetype === 'AP Assassin' || champObj.name === 'Kayle') {
        parts.push(`Core preserved (skipped Rod of Ages for ${isSupportRole ? 'Support' : (isJungleRole ? 'Jungle' : effArchetype)}; using Second Wind vs poke)`);
      } else if (isManalessAp || effArchetype === 'AP Bruiser') {
        const r = placeCounterItem('Riftmaker', '+70 AP + 350 HP + Omnivamp sustain vs poke.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Riftmaker (Slot #${r.idx + 1}, Omnivamp sustain)`);
        else parts.push(`Core preserved (relying on Second Wind vs poke)`);
      } else {
        const r = placeCounterItem('Rod of Ages', 'Eternity HP/Mana sustain vs heavy poke.', [1, 2, 3]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Rod of Ages (Slot #${r.idx + 1})`);
      }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP after poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'AD_MELEE') {
      const parts = [];
      const existing = items.findIndex(x =>
        x.item === 'Sundered Sky' || x.item === 'Goredrinker' || x.item === 'Blade of the Ruined King'
        || x.item === 'Bloodthirster' || x.item === 'Mercurial Scimitar' || x.item === 'Eclipse' || x.item === "Death's Dance"
      );
      if (existing !== -1) {
        items[existing].locked = true;
        parts.push(`Kept ${items[existing].item} (Slot #${existing + 1})`);
      } else if (effArchetype === 'AD Assassin' || isCritMeleeBuild) {
        parts.push(`${isCritMeleeBuild ? 'Crit' : 'Assassin'} core preserved (skipped Sundered Sky; relying on Second Wind vs poke)`);
      } else {
        const r = placeCounterItem('Sundered Sky', 'Lightshield Strike healing on engage.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Sundered Sky (Slot #${r.idx + 1})`);
      }
      const rnSw = applyCounterRune('Second Wind', 'Doubled melee missing-HP regen vs poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    } else if (group === 'ENCHANTER') {
      const parts = [];
      const r = placeCounterItem('Diadem of Songs', 'Continuous AoE combat healing aura.', [3, 4, 2]);
      if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Diadem of Songs (Slot #${r.idx + 1})`);
      else if (r.status === 'kept') { items[r.idx].locked = true; parts.push(`Kept Diadem of Songs (Slot #${r.idx + 1})`); }
      const rnSw = applyCounterRune('Second Wind', 'Regens missing HP vs heavy bot poke.');
      if (rnSw.status === 'swapped') parts.push(`Rune: ${rnSw.oldRune} → Second Wind`);
      else if (rnSw.status === 'kept') parts.push(`Rune: Second Wind active`);
      if (parts.length) notes.push(`Sustain vs Poke: ${parts.join('; ')}.`);
    }
  }
}
