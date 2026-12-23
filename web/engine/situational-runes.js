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
    const r = applyThreatsToBuild(champObj, new Set([sc.mode]), roleKey);
    (r.runeSwaps || []).forEach(sw => {
      const key = `${sc.mode}:${sw.oldRune}->${sw.newRune}`;
      if (!seen.has(key)) {
        seen.add(key);
        cards.push({ ...sc, oldRune: sw.oldRune, newRune: sw.newRune, reason: sw.reason });
      }
    });
  });
  return cards.slice(0, 4);
}
