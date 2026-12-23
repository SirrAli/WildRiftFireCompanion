/** Never leaves an attack speed marksman without any. */
function keepAttackSpeed(ctx) {
  const { group, champObj, b, items, primaryRunesObj, secondaryRuneObj, primaryTree, runeSwaps, notes } = ctx;

  // 7. Zero-Attack-Speed Safeguard for AS-based ADCs:
  // If counter swaps remove every AS item & AS boots from an ADC whose base build has AS,
  // swap Precision Slot 3 -> Legend: Alacrity (+3-18% AS) so the ADC is never left at 0% AS.
  if (group === 'ADC' && champObj.name !== 'Jhin') {
    const hasAttackSpeedStat = (itemName) => {
      const meta = ITEMS_BY_NAME[itemName];
      if (!meta) return false;
      if (Array.isArray(meta.tags) && meta.tags.includes('AS')) return true;
      return /\+\d+%\s*AS\b/i.test(meta.stats || '');
    };
    const baseHasAS = b.core.some(hasAttackSpeedStat) || hasAttackSpeedStat(b.bootT2) || hasAttackSpeedStat(b.bootT3);
    const finalHasAS = items.some(x => hasAttackSpeedStat(x.item)) || hasAttackSpeedStat(ctx.bootT2) || hasAttackSpeedStat(ctx.bootT3);
    const alreadyHasAlacrity = primaryRunesObj.some(r => r.name === 'Legend: Alacrity') || secondaryRuneObj.name === 'Legend: Alacrity';

    if (baseHasAS && !finalHasAS && !alreadyHasAlacrity) {
      const reason = 'Counter swaps removed all AS items/boots — grants +3–18% AS so ADC is never at 0% AS.';
      if (primaryTree === 'Precision' && primaryRunesObj[2]) {
        const slotObj = primaryRunesObj[2];
        const prevName = slotObj.name;
        for (let i = runeSwaps.length - 1; i >= 0; i--) {
          if (runeSwaps[i].slotType === 'primary' && runeSwaps[i].slotIdx === 2) {
            runeSwaps.splice(i, 1);
          }
        }
        slotObj.name = 'Legend: Alacrity';
        slotObj.locked = true;
        if (slotObj.orig === 'Legend: Alacrity') {
          slotObj.swapped = false;
          slotObj.reason = '';
          notes.push(`AS Safeguard: Kept Legend: Alacrity (+3–18% AS) instead of ${prevName} since counter swaps removed all AS items/boots.`);
        } else {
          slotObj.swapped = true;
          slotObj.reason = reason;
          runeSwaps.push({ oldRune: slotObj.orig, newRune: 'Legend: Alacrity', reason, slotType: 'primary', slotIdx: 2 });
          notes.push(`AS Safeguard: Counter swaps removed all AS items/boots — swapped Rune ${slotObj.orig} → Legend: Alacrity (+3–18% AS).`);
        }
      } else {
        for (let i = runeSwaps.length - 1; i >= 0; i--) {
          if (runeSwaps[i].slotType === 'secondary') runeSwaps.splice(i, 1);
        }
        const prevSec = secondaryRuneObj.name;
        secondaryRuneObj.name = 'Legend: Alacrity';
        secondaryRuneObj.locked = true;
        if (secondaryRuneObj.orig === 'Legend: Alacrity') {
          secondaryRuneObj.swapped = false;
          secondaryRuneObj.reason = '';
          notes.push(`AS Safeguard: Kept Legend: Alacrity (+3–18% AS) instead of ${prevSec} since counter swaps removed all AS items/boots.`);
        } else {
          secondaryRuneObj.swapped = true;
          secondaryRuneObj.reason = reason;
          runeSwaps.push({ oldRune: secondaryRuneObj.orig, newRune: 'Legend: Alacrity', reason, slotType: 'secondary' });
          notes.push(`AS Safeguard: Counter swaps removed all AS items/boots — swapped Secondary ${secondaryRuneObj.orig} → Legend: Alacrity (+3–18% AS).`);
        }
      }
    }
  }
}
