/** Anti-heal items, runes and Ignite. */
function counterHealing(ctx) {
  const {
    threatSet, items, group, placeCounterItem, answerThreat, effArchetype, isSupportRole, applyCounterSpell, notes
  } = ctx;

  // 1. vs Healing (Anti-Heal / Grievous Wounds + Support Ignite Swap — never doubles existing Anti-Heal e.g. Urgot Thornmail)
  if (threatSet.has('healing')) {
    const parts = [];
    const existingGwIdx = items.findIndex(x => isWrfAntiHeal(x.item));
    if (existingGwIdx !== -1) {
      items[existingGwIdx].locked = true;
      parts.push(`Kept ${items[existingGwIdx].item} (Slot #${existingGwIdx + 1}, 50% Grievous Wounds — no duplicate Anti-Heal)`);
    } else if (group === 'AP' || group === 'ENCHANTER') {
      const pick = answerThreat('healing', 'Morellonomicon', '50% Grievous Wounds vs Healing (2550g).', [3, 2, 4, 1]);
      const component = pick.item === 'Morellonomicon' ? 'Oblivion Orb 800g' : 'Bramble Vest 1000g';
      const r = placeCounterItem(pick.item, pick.reason, pick.order);
      if (r.status === 'swapped') {
        parts.push(`Swapped ${r.oldItem} → ${pick.item} (Slot #${r.idx + 1}, rush ${component})`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        parts.push(`Kept ${pick.item} (Slot #${r.idx + 1}, rush ${component})`);
      }
    } else if (group === 'TANK') {
      const pick = answerThreat('healing', 'Thornmail', '50% Grievous Wounds + 75 Armor.', [2, 3, 4, 1]);
      const component = {
        Thornmail: 'Bramble Vest 1000g', Morellonomicon: 'Oblivion Orb 800g'
      }[pick.item] || "Executioner's 800g";
      const r = placeCounterItem(pick.item, pick.reason, pick.order);
      if (r.status === 'swapped') {
        parts.push(`Swapped ${r.oldItem} → ${pick.item} (Slot #${r.idx + 1}, rush ${component})`);
      } else if (r.status === 'kept') {
        items[r.idx].locked = true;
        parts.push(`Kept ${pick.item} (Slot #${r.idx + 1}, rush ${component})`);
      }
    } else if (group === 'AD_MELEE') {
      const hasGw = items.findIndex(x => x.item === 'Chempunk Chainsword' || x.item === 'Mortal Reminder');
      if (hasGw !== -1) {
        items[hasGw].locked = true;
        parts.push(`Kept ${items[hasGw].item} (Slot #${hasGw + 1}, 50% Grievous Wounds)`);
      } else {
        const pick = answerThreat('healing', 'Mortal Reminder', '50% Grievous Wounds + 30% Armor Pen.', [3, 4, 2, 1]);
        let r = placeCounterItem(pick.item, pick.reason, pick.order);
        // Fighters whose penetration is part of the core cannot buy a second one. Starts with
        // Chempunk Chainsword won less in every lane where it was measured, so it is the last resort.
        if (r.status !== 'swapped' && effArchetype === 'AD Bruiser') {
          pick.item = 'Chempunk Chainsword';
          r = placeCounterItem(pick.item, '50% Grievous Wounds vs Healing.', [3, 4, 2, 1]);
        }
        if (r.status === 'swapped') {
          const component = pick.item === 'Thornmail' ? 'Bramble Vest 1000g' : "Executioner's 800g";
          parts.push(`Swapped ${r.oldItem} → ${pick.item} (Slot #${r.idx + 1}, rush ${component})`);
        }
      }
    } else {
      const hasMR = items.findIndex(x => x.item === 'Mortal Reminder');
      if (hasMR !== -1) {
        items[hasMR].locked = true;
        parts.push(`Kept Mortal Reminder (Slot #${hasMR + 1}, rush Executioner's 800g)`);
      } else {
        const lwIdx = items.findIndex(x => ARMOR_PEN_PCT_ITEMS.has(x.item));
        if (lwIdx === 0 || lwIdx === 1) {
          items[lwIdx].locked = true;
          parts.push(`Kept protected Slot #${lwIdx + 1} ${items[lwIdx].item} (avoid double % Armor Pen — sit on Executioner's 800g or let team build Anti-Heal)`);
        } else {
          const penIdx = lwIdx;
          const pick = answerThreat('healing', 'Mortal Reminder', '50% Grievous Wounds + 30% Armor Pen.', penIdx >= 2 ? [penIdx, 2, 3, 4] : [2, 3, 4]);
          const r = placeCounterItem('Mortal Reminder', pick.reason, pick.order, { protectIE: true });
          if (r.status === 'swapped') {
            parts.push(`Swapped ${r.oldItem} → Mortal Reminder (Slot #${r.idx + 1}, rush Executioner's 800g)`);
          }
        }
      }
    }
    // Support Spell Counter vs Healing: Ignite (60% Grievous Wounds)
    if (isSupportRole) {
      const sp = applyCounterSpell('Ignite', 'Applies 60% Grievous Wounds & kill pressure vs Healing.', ['Heal', 'Exhaust', 'Barrier']);
      if (sp.status === 'swapped') parts.push(`Spell: ${sp.oldSpell} → Ignite (60% Grievous Wounds)`);
      else if (sp.status === 'kept') parts.push(`Spell: Ignite active (60% Grievous Wounds)`);
    }
    if (parts.length) notes.push(`vs Healing: ${parts.join('; ')}.`);
  }
}
