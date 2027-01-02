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
  state.adcPlaystyle = q.mode === 'personalized' ? {...DEFAULT_ADC_PLAYSTYLE, ...q.profile, enabled: true} : null;
  state.loadoutModes = {};
  state.customBuilds = q.customBuilds || {};
  // Apply preset to the user's explicit pick only. Automatic recommendations
  // are never silently constrained to champions eligible for a preset.
  if (state.myChamp && ['base','onhit','personalized','1','2','3'].includes(q.mode)) {
    state.loadoutModes[getCustomBuildKey(state.myChamp.name, q.lane)] = q.mode;
  }
  if (q.operation === 'validateCustom') {
    const b = q.record;
    const valid = !!b && validCustomCore(b.core) && validBootPair(b.bootT2,b.bootT3)
      && validCustomRunes(b.runes) && Array.isArray(b.spells) && b.spells.length === 2
      && new Set(b.spells).size === 2 && b.spells.every(n => DB.spells.some(s => s.name === n))
      && /^[QWE] > [QWE] > [QWE]$/.test(b.skillOrder) && new Set(b.skillOrder.split(' > ')).size === 3;
    return JSON.stringify({valid});
  }
  if (q.operation === 'guide') {
    if (!state.myChamp) throw new Error('Unknown champion');
    const c = state.myChamp, lane = state.myRole;
    const role = lane === c.lanes[0] ? 'primary' : lane;
    const allowed = ['base', ...(canPersonalizeLane(c,lane) ? ['personalized'] : []),
      ...(canUseOnHitLane(c,lane) ? ['onhit'] : []), ...Object.keys(getCustomSlotsFor(c.name,lane))];
    const mode = allowed.includes(q.mode) ? q.mode : 'base';
    if (mode === 'base') {
      const b = getBaseBuild(c,role,lane);
      return JSON.stringify({allowed,mode,items:b.core,boot:b.bootT2,upgrade:b.bootT3,
        runes:[b.runes.keystone,...b.runes.primary,b.runes.secondary],spells:b.spells,
        skill:b.skillOrder,source:b.source});
    }
    const r = previewCounterBuild(c,'base',role,mode);
    return JSON.stringify({allowed,mode,items:r.items.map(x=>x.item),boot:r.bootT2,upgrade:r.bootT3,
      runes:[r.keystone,...r.primaryRunes,r.secondaryRune],spells:r.spellsObj.map(x=>x.name),
      skill:r.activeBuildObj?.skillOrder || '',source:r.activeBuildObj?.source || ''});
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
