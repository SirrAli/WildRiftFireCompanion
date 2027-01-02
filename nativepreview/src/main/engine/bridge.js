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
  state.allyPartnerSpell = duo && getAllyPartnerSpellChoices(q.lane).includes(q.allySpell) ? q.allySpell : null;
  for (const l of ALL_ROLES) {
    if (l !== q.lane && l !== duo && hero(q.allies[l])) state.teamAllies[l] = hero(q.allies[l]).name;
  }
  state.fedEnemies = new Set(q.fed.map(hero).filter(h => h && state.enemies.includes(h)).map(h => h.name));
  state.manualThreats = new Set(q.threats.filter(t => THREAT_DEFS.some(d => d.id === t)));
  const names = ids => (Array.isArray(ids) ? ids : []).map(hero).filter(Boolean).map(h => h.name);
  state.excludedCounters = new Set(names(q.excluded));
  state.favorites = new Set(names(q.favorites));
  state.poolOnly = q.poolOnly === true;
  state.teamFitNeed = normalizeTeamFitNeed(q.teamNeed);
  if (q.operation === 'purchase') return JSON.stringify(purchasePlan(q.planned, q.owned));
  if (q.operation === 'lab') {
    const count = Math.max(1,Math.min(5,Number(q.count)||3));
    const paths = Array.isArray(q.paths) ? q.paths.slice(0,5) : [];
    return JSON.stringify({rows:paths.map(([label,ids])=>({label,
      result:Array.isArray(ids)&&ids.length>=count?labSimulate(ids.slice(0,count),q.values||{}):null}))});
  }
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
    const matchups = getChampMatchups(c,lane);
    const guideDetails = {
      matchups: Object.fromEntries(Object.entries(matchups).map(([k,v]) => [k,v.map(h=>({name:h.name,id:h.slug}))])),
      situationalRunes: computeSituationalRuneCards(c,role)
    };
    const allowed = ['base', ...(canPersonalizeLane(c,lane) ? ['personalized'] : []),
      ...(canUseOnHitLane(c,lane) ? ['onhit'] : []), ...Object.keys(getCustomSlotsFor(c.name,lane))];
    const mode = allowed.includes(q.mode) ? q.mode : 'base';
    if (mode === 'base') {
      const b = getBaseBuild(c,role,lane);
      return JSON.stringify({...guideDetails,allowed,mode,items:b.core,boot:b.bootT2,upgrade:b.bootT3,
        runes:[b.runes.keystone,...b.runes.primary,b.runes.secondary],spells:b.spells,
        skill:b.skillOrder,source:b.source});
    }
    const r = previewCounterBuild(c,'base',role,mode);
    return JSON.stringify({...guideDetails,allowed,mode,items:r.items.map(x=>x.item),boot:r.bootT2,upgrade:r.bootT3,
      runes:[r.keystone,...r.primaryRunes,r.secondaryRune],spells:r.spellsObj.map(x=>x.name),
      skill:r.activeBuildObj?.skillOrder || '',source:r.activeBuildObj?.source || ''});
  }
  const result = computeLocalAnalysis();
  const enemies = state.enemies.filter(Boolean);
  const split = computeEnemyDamageSplit(enemies);
  const banned = computeSmartBans(q.lane, state.myChamp, [...enemies,
    ...Object.values(q.allies || {}).map(hero).filter(Boolean)]);
  const planned = (result.items || []).map(x => x.item);
  const picks = result.top4.map(p => ({
    id: p.champ.slug, name: p.champ.name, score: p.score,
    confidence: p.confidence, basis: p.basis, reasons: p.reasons
  }));
  return JSON.stringify({
    id: result.champ?.slug || null, name: result.champ?.name || null,
    unavailableReason: result.unavailableReason || '',
    mode: result.activeBuildObj?.loadoutMode || 'base',
    threats: result.threats || [], picks,
    bans: banned.map(p => ({name:p.champ.name,id:p.champ.slug,tag:p.tag})),
    damageSplit: split,
    gameplan: result.champ ? buildOfflineGameplan(result.champ,result,enemies,state.fedEnemies,
      new Set(result.threats),split,{myRole:q.lane,directLaneOpp:result.directLaneOpp,botPartnerOpp:result.botPartnerOpp}) : [],
    allySpell: result.allyPartnerSpell || '',
    purchase: purchasePlan(planned,q.owned),
    labPaths:result.champ?labPaths(result):[], labFields:LAB_FIELDS,
    purchaseHints: Object.fromEntries([...planned,result.bootT2,result.bootT3].filter(Boolean).map(n=>[n,getShopItemHint(n)])),
    runeSwaps: result.runeSwaps || [],
    partners: (result.bestPartners || []).map(p => ({name:p.champ.name, id:p.champ.slug, reason:p.reason, tag:p.shortTag})),
    items: result.items || [], boot: result.bootT2 || '', upgrade: result.bootT3 || '',
    bootReason: result.bootReason || '',
    runes: [result.keystone, ...(result.primaryRunes || []), result.secondaryRune].filter(Boolean),
    spellDetails: result.spellsObj || [], runeDetails: result.primaryRunesObj || [],
    keystoneDecision: result.keystoneDecision || {}, secondaryRuneObj: result.secondaryRuneObj || {},
    notes: result.notes || [], spares: result.spareItems || [],
    sustain: result.sustainText || '', confidence: result.buildConfidence || {}
  });
};
