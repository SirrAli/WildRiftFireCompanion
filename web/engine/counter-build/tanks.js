/** Keeps penetration the build already has before later stages look for a slot. */
function lockPenVsTanks(ctx) {
  const { threatSet, group, items } = ctx;

  // 1B. Pre-lock existing Armor/Magic Pen when Heavy Tanks are active across ALL carry classes so CC/Burst/Shields never erase core pen!
  if (threatSet.has('tanks')) {
    if (group === 'ADC') {
      const existingAdcPen = items.findIndex(x =>
        x.item === 'Mortal Reminder' || x.item === "Lord Dominik's Regard" || x.item === 'Terminus' || x.item === "Serylda's Grudge"
      );
      if (existingAdcPen !== -1) items[existingAdcPen].locked = true;
    } else if (group === 'AD_MELEE') {
      const existingMeleePen = items.findIndex(x =>
        x.item === 'Black Cleaver' || x.item === 'Divine Sunderer' || x.item === 'Blade of the Ruined King'
        || x.item === "Serylda's Grudge" || x.item === "Lord Dominik's Regard" || x.item === 'Mortal Reminder' || x.item === 'Terminus'
      );
      if (existingMeleePen !== -1) items[existingMeleePen].locked = true;
    } else if (group === 'AP') {
      const existingApPen = items.findIndex(x => MAGIC_PEN_PCT_ITEMS.has(x.item));
      if (existingApPen !== -1) items[existingApPen].locked = true;
    }
  }
}

/** Penetration and tank-shredding items and runes. */
function counterTanks(ctx) {
  const {
    threatSet, group, items, placeCounterItem, effArchetype, applyCounterRune, notes, isCritMeleeBuild,
    draftEnemyList, answerThreat, b
  } = ctx;

  // 4. vs Heavy Tanks (Never overwrites locked slots!)
  if (threatSet.has('tanks')) {
    if (group === 'AP') {
      const parts = [];
      const existingPen = items.findIndex(x => MAGIC_PEN_PCT_ITEMS.has(x.item));
      if (existingPen !== -1) {
        items[existingPen].locked = true;
        parts.push(`Kept ${items[existingPen].item} for Magic Pen`);
      } else {
        const pick = answerThreat('tanks', 'Void Staff', '40% Magic Penetration vs MR stackers.', [3, 4, 2]);
        const rPen = placeCounterItem(pick.item, pick.reason, pick.order);
        if (rPen.status === 'swapped') parts.push(`Swapped ${rPen.oldItem} → ${pick.item} (Slot #${rPen.idx + 1})`);
      }
      if (effArchetype !== 'AP Assassin') {
        const rBurn = placeCounterItem("Liandry's Torment", '2% Max HP/s burn melts high-HP tanks.', [3, 4, 2]);
        if (rBurn.status === 'swapped') parts.push(`Swapped ${rBurn.oldItem} → Liandry's Torment (Slot #${rBurn.idx + 1})`);
        else if (rBurn.status === 'kept') { items[rBurn.idx].locked = true; parts.push(`Kept Liandry's Torment (Slot #${rBurn.idx + 1})`); }
      }
      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs targets above 60% HP.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      if (parts.length) notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'AD_MELEE') {
      const parts = [];
      const existingShred = items.findIndex(x =>
        x.item === 'Black Cleaver' || x.item === 'Divine Sunderer' || x.item === 'Blade of the Ruined King'
        || x.item === "Serylda's Grudge" || x.item === "Lord Dominik's Regard" || x.item === 'Mortal Reminder' || x.item === 'Terminus'
      );
      if (existingShred !== -1) {
        items[existingShred].locked = true;
        parts.push(`Kept ${items[existingShred].item} (Slot #${existingShred + 1}) for Armor Pen`);
      } else if (isCritMeleeBuild) {
        const r = placeCounterItem("Lord Dominik's Regard", '+35% Armor Pen + Giant Slayer + 25% Crit.', [3, 4, 2], { protectIE: true });
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Lord Dominik's Regard (Slot #${r.idx + 1})`);
      } else if (effArchetype === 'AD Assassin') {
        const r = placeCounterItem("Serylda's Grudge", '+35% Armor Pen + Slow vs armored targets.', [3, 4, 2]);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → Serylda's Grudge (Slot #${r.idx + 1})`);
      } else {
        const pick = answerThreat('tanks', 'Black Cleaver', '30% Armor Shred for entire team.', [2, 3, 4, 1]);
        const r = placeCounterItem(pick.item, pick.reason, pick.order);
        if (r.status === 'swapped') parts.push(`Swapped ${r.oldItem} → ${pick.item} (Slot #${r.idx + 1})`);
      }
      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs high-HP frontline.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      if (parts.length) notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'ADC') {
      const parts = [];
      let penItem = items.find(x => x.item === 'Mortal Reminder' || x.item === "Lord Dominik's Regard" || x.item === 'Terminus' || x.item === "Serylda's Grudge");
      if (!penItem) {
        const penPick = effArchetype === 'On-Hit' ? 'Terminus' : "Lord Dominik's Regard";
        const rPen = placeCounterItem(penPick, penPick === 'Terminus' ? '30% Dual Pen + On-Hit.' : '+35% Armor Pen + Giant Slayer.', [2, 3, 4, 1], { protectIE: true });
        if (rPen.status === 'swapped') {
          parts.push(`Swapped ${rPen.oldItem} → ${penPick} (Slot #${rPen.idx + 1})`);
          penItem = items[rPen.idx];
        }
      } else {
        penItem.locked = true;
        parts.push(`Kept ${penItem.item} for Armor Pen`);
      }
      const hpStackerEnemies = draftEnemyList.filter(e => HP_STACKER_TANKS.has(e.name));
      const needsBotrkForCrit = effArchetype !== 'Crit' || draftEnemyList.length === 0 || hpStackerEnemies.length >= 1;
      if (needsBotrkForCrit) {
        const botrkReason = hpStackerEnemies.length
          ? `+12% LS + 7% Current HP On-Hit vs HP stackers (${hpStackerEnemies.map(e => e.name).slice(0, 2).join(', ')}).`
          : '+12% LS + 7% Current HP On-Hit.';
        const rBotrk = placeCounterItem('Blade of the Ruined King', botrkReason, [4, 3, 2, 1], { protectIE: true });
        if (rBotrk.status === 'swapped') parts.push(`Swapped ${rBotrk.oldItem} → Blade of the Ruined King (Slot #${rBotrk.idx + 1})`);
        else if (rBotrk.status === 'kept') { items[rBotrk.idx].locked = true; parts.push(`Kept Blade of the Ruined King (Slot #${rBotrk.idx + 1})`); }
        else if (rBotrk.status === 'crit_floor') parts.push(`Protected 75% Crit core (${penItem ? penItem.item : 'Armor Pen'} + Cut Down shred tanks; flex BotRK only if dropping Slot #5)`);
        else parts.push(`Optional flex: Blade of the Ruined King`);
      } else {
        parts.push(`${penItem ? penItem.item : 'Armor Pen'} + Cut Down shred Armor tanks (kept Slot #5 over BotRK — no high-HP stackers)`);
      }

      const rn = applyCounterRune('Cut Down', '+6.5% bonus damage vs targets above 60% HP.');
      if (rn.status === 'swapped') parts.push(`Rune: ${rn.oldRune} → Cut Down`);
      else if (rn.status === 'kept') parts.push(`Rune: Cut Down active`);
      notes.push(`vs Heavy Tanks: ${parts.join('; ')}.`);
    } else if (group === 'TANK') {
      const hasTankDmg = items.find(x => x.item === 'Abyssal Mask' || x.item === 'Sunfire Aegis' || x.item === 'Hollow Radiance');
      if (hasTankDmg) {
        notes.push(`vs Heavy Tanks: ${hasTankDmg.item} helps win extended frontline fights (flex Abyssal Mask if team is AP-heavy).`);
      } else {
        notes.push(`vs Heavy Tanks (Tip): Flex Abyssal Mask (+12% team magic dmg) or Sunfire Aegis for prolonged tank fights.`);
      }
    }
  }
}
