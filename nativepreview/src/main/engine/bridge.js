// Compiled into the APK from the same pure engine sources as the stable app.
// All data is passed as JSON; no DOM, filesystem, network or native bindings.
return function computeNativeDraft(database, request) {
  useDatabase(JSON.parse(database));
  const q = JSON.parse(request);
  if (!ALL_ROLES.includes(q.lane)) throw new Error('Invalid draft lane');
  const hero = id => DB.champions.find(c => c.slug === id) || null;
  state.myRole = q.lane;
  state.myChamp = hero(q.self);
  state.enemies = ENEMY_SLOT_LANES.map(l => hero(q.enemies[l]));
  state.teamAllies = {};
  const duo = allyDuoLane(q.lane);
  state.allyPartner = duo ? hero(q.allies[duo]) : null;
  state.allyPartnerSpell = null;
  for (const l of ALL_ROLES) {
    if (l !== q.lane && l !== duo && hero(q.allies[l])) state.teamAllies[l] = hero(q.allies[l]).name;
  }
  state.fedEnemies = new Set(q.fed.map(hero).filter(h => h && state.enemies.includes(h)).map(h => h.name));
  state.manualThreats = new Set(q.threats.filter(t => THREAT_DEFS.some(d => d.id === t)));
  state.excludedCounters = new Set();
  state.favorites = new Set();
  state.poolOnly = false;
  state.adcPlaystyle = q.mode === 'personalized' ? {...DEFAULT_ADC_PLAYSTYLE, enabled: true} : null;
  state.loadoutModes = {};
  state.customBuilds = {};
  // Apply preset to the user's explicit pick only. Automatic recommendations
  // are never silently constrained to champions eligible for a preset.
  if (state.myChamp && ['base','onhit','personalized'].includes(q.mode)) {
    state.loadoutModes[getCustomBuildKey(state.myChamp.name, q.lane)] = q.mode;
  }
  const result = computeLocalAnalysis();
  const picks = result.top4.map(p => ({
    id: p.champ.slug, name: p.champ.name, score: p.score,
    confidence: p.confidence, basis: p.basis, reasons: p.reasons
  }));
  return JSON.stringify({
    id: result.champ?.slug || null, name: result.champ?.name || null,
    unavailableReason: result.unavailableReason || '',
    mode: result.activeBuildObj?.loadoutMode || 'base',
    threats: result.threats || [], picks,
    partners: (result.bestPartners || []).map(p => ({name:p.champ.name, id:p.champ.slug})),
    items: result.items || [], boot: result.bootT2 || '', upgrade: result.bootT3 || '',
    bootReason: result.bootReason || '',
    runes: [result.keystone, ...(result.primaryRunes || []), result.secondaryRune].filter(Boolean),
    spellDetails: result.spellsObj || [], runeDetails: result.primaryRunesObj || [],
    keystoneDecision: result.keystoneDecision || {}, secondaryRuneObj: result.secondaryRuneObj || {},
    notes: result.notes || [], spares: result.spareItems || [],
    sustain: result.sustainText || '', confidence: result.buildConfidence || {}
  });
};
