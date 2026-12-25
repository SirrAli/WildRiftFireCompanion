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
    answerThreat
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

/** A second item against tanks, only when every other need has been looked at. */
function addMoreVsTanks(ctx) {
  const { threatSet, group, items, placeCounterItem, effArchetype, notes, draftEnemyList } = ctx;
  if (!threatSet.has('tanks')) return;
  const hpStackers = draftEnemyList.filter(e => HP_STACKER_TANKS.has(e.name));
  let name, reason, order;
  if (group === 'AP' && effArchetype !== 'AP Assassin') {
    [name, reason, order] = ["Liandry's Torment", '2% Max HP/s burn melts high-HP tanks.', [3, 4, 2]];
  } else if (group === 'ADC' && (effArchetype !== 'Crit' || draftEnemyList.length === 0 || hpStackers.length >= 1)) {
    const against = hpStackers.length ? ` vs HP stackers (${hpStackers.map(e => e.name).slice(0, 2).join(', ')})` : '';
    [name, reason, order] = ['Blade of the Ruined King', `+12% LS + 7% Current HP On-Hit${against}.`, [4, 3, 2, 1]];
  } else {
    return;
  }
  const r = placeCounterItem(name, reason, order, { protectIE: true });
  if (r.status === 'swapped') notes.push(`vs Heavy Tanks: Swapped ${r.oldItem} → ${name} (Slot #${r.idx + 1}).`);
  else if (r.status === 'kept') items[r.idx].locked = true;
}
