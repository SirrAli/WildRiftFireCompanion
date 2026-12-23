// === RUNE / SPELL URL HELPERS FOR FLOATING OVERLAY RUNES TAB ===
function getRuneUrlPair(runeName) {
  const meta = RUNE_ICON_MAP[runeName];
  if (!meta) return { primary: '', fallback: '' };
  if (meta.local) {
    return {
      primary: meta.local,
      fallback: meta.dd ? `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${meta.dd}` : ''
    };
  }
  if (meta.remote) {
    return {
      primary: meta.remote,
      fallback: meta.dd ? `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${meta.dd}` : ''
    };
  }
  if (meta.dd) {
    return { primary: `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${meta.dd}`, fallback: '' };
  }
  return { primary: '', fallback: '' };
}

function getSpellUrlPair(spellName) {
  const meta = SPELL_ICON_MAP[spellName];
  if (!meta) return { primary: '', fallback: '' };
  if (meta.local) {
    return {
      primary: meta.local,
      fallback: meta.dd ? `https://ddragon.leagueoflegends.com/cdn/${getDdVer()}/img/spell/${meta.dd}` : ''
    };
  }
  if (meta.dd) {
    return {
      primary: `https://ddragon.leagueoflegends.com/cdn/${getDdVer()}/img/spell/${meta.dd}`,
      fallback: `https://ddragon.leagueoflegends.com/cdn/${getLegacyVer()}/img/spell/${meta.dd}`
    };
  }
  return { primary: '', fallback: '' };
}
