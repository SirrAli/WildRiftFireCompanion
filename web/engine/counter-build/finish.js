/** The sustain line, from the final items, boots and runes. */
function describeSustain(ctx) {
  const { primaryRunesObj, secondaryRuneObj, runeSwaps, spellsObj, b, items } = ctx;

  const primaryRunes = primaryRunesObj.map(r => r.name);
  const secondaryRune = secondaryRuneObj.name;
  const runeSwapped = runeSwaps.length > 0;
  const spellSwapped = spellsObj.some(s => s.swapped);

  // Recompute accurate sustainText strictly from final items + final boots + final runes
  ctx.sustainText = b.sustain;
  if (items.some(x => x.swapped) || ctx.bootSwapped || runeSwapped) {
    const sParts = [];
    if (items.some(x => x.item === 'Bloodthirster')) sParts.push('Bloodthirster (+15% LS)');
    if (items.some(x => x.item === 'Blade of the Ruined King')) sParts.push('BotRK (+12% LS)');
    if (items.some(x => x.item === 'Mercurial Scimitar')) sParts.push('Mercurial Scimitar (+10% LS + Cleanse)');
    if (items.some(x => x.item === 'Sundered Sky')) sParts.push('Sundered Sky Heal');
    if (items.some(x => x.item === "Warmog's Armor")) sParts.push("Warmog's Regen");
    if (items.some(x => x.item === 'Diadem of Songs')) sParts.push('Diadem Aura');
    if (items.some(x => x.item === 'Rod of Ages')) sParts.push('Rod of Ages Eternity');
    if (items.some(x => x.item === 'Riftmaker')) sParts.push('Riftmaker Omnivamp');
    if (items.some(x => x.item === 'Maw of Malmortius')) sParts.push('Maw Lifeline (+10% Omni)');
    if (items.some(x => x.item === 'Immortal Shieldbow')) sParts.push('Shieldbow Lifeline');
    if (items.some(x => x.item === 'Guardian Angel')) sParts.push('Guardian Angel Revive');
    if (items.some(x => x.item === "Zhonya's Hourglass")) sParts.push("Zhonya's Stasis");
    if (items.some(x => x.item === "Banshee's Veil")) sParts.push("Banshee's Spell Shield");
    if (items.some(x => x.item === "Mikael's Blessing")) sParts.push("Mikael's Cleanse");
    if (items.some(x => x.item === "Amaranth's Twinguard")) sParts.push("Amaranth's (+20% Tenacity)");
    if (items.some(x => x.item === "Sterak's Gage")) sParts.push("Sterak's (+20% Tenacity)");
    if (items.some(x => x.item === 'Edge of Night')) sParts.push('Edge of Night (Spell Shield)');
    if (items.some(x => x.item === "Randuin's Omen")) sParts.push("Randuin's (-30% Crit)");
    if (items.some(x => x.item === 'Frozen Heart')) sParts.push('Frozen Heart (-25% AS)');
    if (ctx.bootT3 === 'Immortal Treads') sParts.push('Immortal Treads (5–10% Omni)');
    else if (ctx.bootT3 === 'Gunmetal Greaves') sParts.push('Gunmetal Greaves (+5% LS)');
    else if (ctx.bootT3 === 'Chainlaced Crushers') sParts.push('Chainlaced Crushers (30% Tenacity)');
    else if (ctx.bootT3 === 'Armored Advance') sParts.push('Armored Advance (-10% AA)');
    if (ctx.keystone === 'Fleet Footwork') sParts.push('Fleet Footwork');
    if (ctx.keystone === 'Conqueror') sParts.push('Conqueror');
    if (ctx.keystone === 'Grasp of the Undying') sParts.push('Grasp of the Undying');
    if (primaryRunes.includes('Legend: Bloodline') || secondaryRune === 'Legend: Bloodline') sParts.push('Legend: Bloodline (1–7% Omni)');
    if (primaryRunes.includes('Perseverance') || secondaryRune === 'Perseverance') sParts.push('Perseverance (+10% Tenacity)');
    if (primaryRunes.includes('Second Wind') || secondaryRune === 'Second Wind') sParts.push('Second Wind Regen');
    if (sParts.length) ctx.sustainText = sParts.join(' + ');
  }

  Object.assign(ctx, { primaryRunes, secondaryRune, runeSwapped, spellSwapped });
}

/** Says which counter items were left out because the build would start worse with them. */
function explainHeldBack(ctx) {
  const { heldBack, items, measuredStarts, notes } = ctx;
  const start = items.slice(0, 3).map(x => x.item);
  ctx.startNotes = [...new Set(heldBack)].filter(name => !items.some(x => x.item === name)).flatMap(name => {
    // A later stage may have changed the start, so compare with the one the build ended up with.
    const withItem = findMeasured(measuredStarts, [...start.slice(0, 2), name]);
    const lost = withItem ? (findMeasured(measuredStarts, start)?.win ?? withItem.average) - withItem.win : 0;
    if (lost <= 0) return [];
    return `Kept ${start[2]} as item 3: with ${name} there, this start won ${lost.toFixed(1)} points less in Diamond+ games. Swap ${name} in later if you need it.`;
  });
  notes.push(...ctx.startNotes);
}

/** Last safety net: one active item and no unique passive twice. */
function removeDuplicateUniques(ctx) {
  const { group, items, notes } = ctx;

  // 6C. Runtime Exclusive-Group Sanitizer (Strict Wild Rift 1-Active-Item + Unique Passive Safety Net)
  {
    const sanitizePools = {
      ENCHANTER: ["Knight's Vow", 'Harmonic Echo', 'Staff of Flowing Waters', 'Ardent Censer', 'Echoes of Helia', 'Diadem of Songs', "Banshee's Veil", 'Frozen Heart'],
      AP: ["Banshee's Veil", 'Infinity Orb', 'Cosmic Drive', 'Riftmaker', 'Stormsurge', 'Horizon Focus'],
      TANK: ["Amaranth's Twinguard", 'Frozen Heart', "Randuin's Omen", 'Kaenic Rookern', 'Force of Nature', "Warmog's Armor"],
      AD_MELEE: ['Guardian Angel', "Death's Dance", 'Black Cleaver', 'Sundered Sky', 'Spear of Shojin', 'Hullbreaker'],
      ADC: ['Guardian Angel', 'Bloodthirster', 'Phantom Dancer', 'Rapid Firecannon', 'Stormrazor', 'Blade of the Ruined King']
    };
    const sPool = sanitizePools[group] || sanitizePools.ADC;
    const seenExcl = new Map();
    for (let i = 0; i < items.length; i++) {
      const nm = items[i].item;
      const grps = getWrfExclusiveGroups(nm);
      let conflictKey = null;
      for (const gKey of grps) {
        if (seenExcl.has(gKey)) {
          conflictKey = gKey;
          break;
        }
      }
      if (conflictKey) {
        const firstIdx = seenExcl.get(conflictKey);
        const curNameList = items.map(x => x.item);
        const rep = sPool.find(c => !curNameList.includes(c) && findWrfExclusiveConflictIdx(c, curNameList.filter((_, j) => j !== i)) === -1);
        if (rep) {
          items[i] = {
            item: rep,
            origItem: items[i].origItem,
            swapped: true,
            locked: true,
            reason: conflictKey === 'ACTIVE_ITEM'
              ? `Wild Rift allows only 1 Active item (kept ${items[firstIdx].item}) — swapped to ${rep}.`
              : `Avoided duplicate unique passive with ${items[firstIdx].item} — swapped to ${rep}.`
          };
          notes.push(`Exclusive Guard: Replaced duplicate ${conflictKey === 'ACTIVE_ITEM' ? 'Active item' : 'unique passive'} (${nm}) → ${rep} (kept ${items[firstIdx].item}).`);
        }
      } else {
        for (const gKey of grps) seenExcl.set(gKey, i);
      }
    }
  }
}
