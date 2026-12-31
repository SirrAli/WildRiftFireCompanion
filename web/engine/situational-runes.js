// Preview and situational cards share the same hypothetical draft context.
function previewCounterBuild(champObj, mode, roleKey = 'primary', hudChoice = '') {
  const lane = roleKey === 'primary' ? (champObj.lanes[0] || '') : roleKey;
  const threats = mode === 'base' ? new Set() : new Set([mode === 'sustain' ? 'poke' : mode]);
  // A one-time HUD selection must not change either the active guide or the shared profile.
  const personalized = hudChoice === 'personalized';
  const playstyle = personalized ? { ...normalizeAdcPlaystyle(state.adcPlaystyle), enabled: true }
    : hudChoice ? null : state.adcPlaystyle;
  return applyThreatsToBuild(champObj, threats, roleKey, {
    loadoutMode: personalized ? 'base' : hudChoice,
    myRole: lane, playstyle, enemies: [], allyPartner: null, manualThreats: threats, fedEnemies: new Set()
  });
}
function computeSituationalRuneCards(champObj, roleKey = 'primary') {
  const scenarios = [
    { mode: 'cc',      label: 'vs Crowd Control', badge: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50' },
    { mode: 'burst',   label: 'vs Burst / Dive',  badge: 'bg-rose-500/20 text-rose-200 border-rose-400/50' },
    { mode: 'sustain', label: 'vs Poke / Sustain', badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50' },
    { mode: 'tanks',   label: 'vs Heavy Tanks',   badge: 'bg-amber-500/20 text-amber-200 border-amber-400/50' }
  ];
  const cards = [];
  const seen = new Set();
  scenarios.forEach(sc => {
    const r = previewCounterBuild(champObj, sc.mode, roleKey);
    (r.runeSwaps || []).forEach(sw => {
      if (sw.fromProfile) return; // A preference is not an answer to a matchup.
      const key = `${sc.mode}:${sw.oldRune}->${sw.newRune}`;
      if (!seen.has(key)) {
        seen.add(key);
        cards.push({ ...sc, oldRune: sw.oldRune, newRune: sw.newRune, reason: sw.reason });
      }
    });
  });
  return cards.slice(0, 4);
}
