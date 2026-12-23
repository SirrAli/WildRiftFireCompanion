// =======================================================================
// 9. TAB 7: PATCH 7.3h NOTES, BOOTS, 52 RUNES, 9 SPELLS & ZERO-TOUCH AUTO-SYNC
// =======================================================================
function inferNewChampArchetypeAndTags(coreItems, lane) {
  const fakeChamp = { archetype: lane === 'Dragon' ? 'Crit' : (lane === 'Support' ? 'Enchanter' : (lane === 'Mid' ? 'AP Mage' : (lane === 'Baron' ? 'AD Bruiser' : 'AD Assassin'))), lanes: [lane || 'Mid'] };
  const prof = inferEffectiveBuildProfile(fakeChamp, { isCustom: true, core: coreItems || [] }, lane || 'Mid');
  const tags = [];
  const arch = prof.archetype || fakeChamp.archetype;
  if (arch.startsWith('AP')) tags.push('ap');
  if (arch === 'Crit') tags.push('crit');
  if (arch === 'Tank' || arch === 'Engage Support') tags.push('tanks', 'cc');
  if (arch === 'AD Assassin' || arch === 'AP Assassin') tags.push('burst');
  if (arch === 'Enchanter') tags.push('shields', 'healing');
  return { archetype: arch, tags: Array.from(new Set(tags)) };
}

function ensureDiscoveredWrfChampion(entry) {
  if (!DB || !entry || !entry.slug) return null;
  const cleanSlug = String(entry.slug).trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!cleanSlug || cleanSlug.length < 2) return null;
  const existing = DB.champions.find(c => String(c.slug || '').toLowerCase() === cleanSlug);
  if (existing) {
    if (entry.iconUrl && !existing.localIcon && !existing.remoteIcon) existing.remoteIcon = entry.iconUrl;
    const mappedLn = normalizeWrfLaneKey(entry.lane);
    if (mappedLn && ALL_ROLES.includes(mappedLn) && !existing.lanes.includes(mappedLn)) {
      existing.lanes.push(mappedLn);
      if (!existing.tierByLane[mappedLn]) existing.tierByLane[mappedLn] = entry.tier || existing.tier || 'A';
    }
    return existing;
  }

  const displayName = String(entry.name || '')
    .trim() || cleanSlug.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  if (CHAMPS_BY_NAME[displayName]) return CHAMPS_BY_NAME[displayName];

  const lane = ALL_ROLES.includes(normalizeWrfLaneKey(entry.lane)) ? normalizeWrfLaneKey(entry.lane) : 'Mid';
  const tier = ['S+', 'S', 'A', 'B', 'C'].includes(entry.tier) ? entry.tier : 'A';
  const defaultArch = lane === 'Dragon' ? 'Crit' : (lane === 'Support' ? 'Enchanter' : (lane === 'Baron' ? 'AD Bruiser' : (lane === 'Jungle' ? 'AD Assassin' : 'AP Mage')));
  const tpl = (DB.autofillTemplates && (DB.autofillTemplates[defaultArch] || DB.autofillTemplates['AP Mage'])) || {};
  const ddragonId = displayName.replace(/[^A-Za-z0-9]/g, '');
  const newChamp = {
    name: displayName,
    slug: cleanSlug,
    ddragonId,
    localIcon: '',
    remoteIcon: entry.iconUrl || '',
    lanes: [lane],
    tier,
    tierByLane: { [lane]: tier },
    archetype: defaultArch,
    tags: defaultArch.startsWith('AP') ? ['ap'] : (defaultArch === 'Crit' ? ['crit'] : []),
    counteredBy: [],
    build: {
      verified: false,
      source: `WRF ${DB.patch} (Auto-Discovered)`,
      core: Array.isArray(tpl.core) && tpl.core.length === 5 ? tpl.core.slice(0, 5) : ['Infinity Orb', "Luden's Echo", "Rabadon's Deathcap", 'Void Staff', "Zhonya's Hourglass"],
      bootT2: tpl.bootT2 || 'Boots of Mana',
      bootT3: tpl.bootT3 || "Spellslinger's Shoes",
      runes: tpl.runes ? JSON.parse(JSON.stringify(tpl.runes)) : { keystone: 'Electrocute', primary: ['Sudden Impact', 'Eyeball Collection', 'Scorch'], secondary: 'Bone Plating' },
      sustain: tpl.sustain || 'Standard',
      spells: lane === 'Jungle' ? ['Flash', 'Smite'] : (lane === 'Dragon' ? ['Flash', 'Barrier'] : (lane === 'Support' ? ['Flash', 'Heal'] : ['Flash', 'Ignite'])),
      skillOrder: 'Q > E > W',
      bootNote: ''
    },
    heroId: '',
    title: 'New Champion (Live Synced)',
    classes: [defaultArch],
    ratings: { damage: 2, toughness: 2, utility: 2, difficulty: 2 },
    stats: {},
    rankStats: {},
    _isAutoDiscovered: true,
    _needsLiveGuide: true
  };
  DB.champions.push(newChamp);
  DB.champions.sort((a, b) => a.name.localeCompare(b.name));
  CHAMPS_BY_NAME[newChamp.name] = newChamp;
  return newChamp;
}

function ensureDiscoveredWrfItem(entry) {
  if (!DB || !entry || !entry.name) return null;
  const cleanName = String(entry.name).trim();
  if (cleanName.length < 2 || cleanName.length > 48) return null;
  const nk = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!nk || nk.length < 3) return null;
  const bl = new Set((DB.blacklist?.items || []).map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')));
  if (bl.has(nk)) return null;
  const existing = ITEMS_BY_NAME[cleanName] || (DB.items || []).find(it => String(it.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === nk);
  if (existing) {
    if (entry.tier && ['S', 'A', 'B', 'C', 'D'].includes(entry.tier)) existing.tier = entry.tier;
    if (entry.iconUrl && existing.icon && existing.icon.source === 'local' && !existing.icon.remoteUrl) {
      existing.icon.remoteUrl = entry.iconUrl;
    }
    return existing;
  }
  if (CHAMPS_BY_NAME[cleanName] || RUNE_ICON_MAP[cleanName]) return null;
  const tier = ['S', 'A', 'B', 'C', 'D'].includes(entry.tier) ? entry.tier : 'A';
  const low = cleanName.toLowerCase();
  const liveStats = String(entry.stats || '').trim();
  const livePassive = String(entry.passive || '').trim();
  const metaTxt = `${cleanName} ${liveStats} ${livePassive}`;
  const isSupQuest = /atlas|bounty of worlds|bloodsong|celestial opposition|dream maker|realmspike|support quest/i.test(metaTxt);
  const isMagic = /\+\d+\s*(?:AP|Ability Power)|seal|staff|orb|tome|veil|torch|crown|scepter|rod|codex|mask/i.test(metaTxt);
  const isTank = !isMagic && !/\+\d+\s*(?:AD|Attack Damage)/i.test(liveStats) && /\+\d+\s*(?:Armor|Magic Resist|MR|Health|HP)/i.test(liveStats);
  const cat = isSupQuest ? 'Support' : (isTank ? 'Defense' : (isMagic ? 'Magic' : 'Physical'));
  const autoTags = [];
  if (isSupQuest) autoTags.push('SUPPORT', 'STARTER');
  if (isMagic) autoTags.push('AP');
  if (!isMagic && !isTank && !isSupQuest) autoTags.push('AD');
  if (isTank) autoTags.push('TANK');
  if (/\+\d+%\s*Crit/i.test(liveStats)) autoTags.push('CRIT');
  if (/\+\d+%\s*(?:AS|Attack Speed)/i.test(liveStats)) autoTags.push('AS');
  if (/On-Hit/i.test(livePassive)) autoTags.push('ONHIT');
  if (/Grievous Wounds/i.test(livePassive)) autoTags.push('ANTI_HEAL');
  if (/Shield Reaver|reduces enemy shields/i.test(livePassive)) autoTags.push('ANTI_SHIELD');
  if (/\bSpellblade\b/i.test(livePassive)) autoTags.push('SPELLBLADE');
  if (/\bQuicksilver\b/i.test(livePassive)) autoTags.push('CC_CLEANSE');
  if (/\+\d+%\s*Armor Pen/i.test(liveStats)) autoTags.push('ARMOR_PEN');
  if (/\+\d+%\s*Magic Pen/i.test(liveStats)) autoTags.push('MAGIC_PEN');
  const newItem = {
    name: cleanName,
    category: cat,
    sub: isSupQuest ? 'Support Quest' : 'Live Synced',
    cost: Number(entry.cost) || (isSupQuest ? 500 : 3000),
    stats: liveStats || 'Live-synced Patch item (tap WildRiftFire for full patch tooltip)',
    passive: livePassive || 'Auto-discovered from WildRiftFire live database.',
    active: /\(Active\)|Active:/i.test(livePassive),
    tags: Array.from(new Set(autoTags)),
    icon: entry.iconUrl ? { source: 'remote', url: entry.iconUrl } : { source: 'remote', url: '' },
    tier,
    wrfCats: [isSupQuest ? 'Support' : (isTank ? 'Defense' : (isMagic ? 'Magic' : 'Fighter'))],
    _isAutoDiscovered: true
  };
  DB.items.push(newItem);
  ITEMS_BY_NAME[newItem.name] = newItem;
  return newItem;
}

function ensureDiscoveredWrfRune(entry) {
  if (!DB || !entry || !entry.name) return null;
  const cleanName = String(entry.name).trim();
  if (cleanName.length < 2 || cleanName.length > 42) return null;
  const nk = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!nk || nk.length < 3) return null;
  const bl = new Set((DB.blacklist?.runes || []).map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')));
  if (bl.has(nk)) return null;
  if (ITEMS_BY_NAME[cleanName] || CHAMPS_BY_NAME[cleanName]) return null;

  const ksList = DB.runes?.keystones || [];
  const existingKs = ksList.find(k => String(k.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === nk);
  if (existingKs) {
    if (entry.iconUrl && RUNE_ICON_MAP[existingKs.name] && !RUNE_ICON_MAP[existingKs.name].local) {
      RUNE_ICON_MAP[existingKs.name].remote = entry.iconUrl;
    }
    return existingKs.name;
  }
  let existingMinor = '';
  Object.values(DB.runes?.trees || {}).forEach(rows => {
    rows.forEach(row => row.forEach(e => {
      const rn = e.split(' (')[0].trim();
      if (rn.toLowerCase().replace(/[^a-z0-9]/g, '') === nk) existingMinor = rn;
    }));
  });
  if (existingMinor) {
    if (entry.iconUrl && RUNE_ICON_MAP[existingMinor] && !RUNE_ICON_MAP[existingMinor].local) {
      RUNE_ICON_MAP[existingMinor].remote = entry.iconUrl;
    }
    return existingMinor;
  }

  const isKeystone = Boolean(entry.isKeystone) || /touch|tempo|harvest|strike|comet|rush|grasp|aery|electrocute|conqueror|footwork|empowerment|guardian/.test(cleanName.toLowerCase());
  if (isKeystone) {
    DB.runes.keystones.push({ name: cleanName, cd: 'Live', desc: 'Auto-discovered Patch Keystone from WildRiftFire.' });
  } else {
    const targetTree = /velocity|hexflash|sweet|transcendence|manaflow|scorch|cloak|celerity|focus/.test(cleanName.toLowerCase()) ? 'Sorcery' : 'Domination';
    if (DB.runes?.trees?.[targetTree]?.[1]) {
      DB.runes.trees[targetTree][1].push(`${cleanName} (Auto-discovered live rune)`);
    }
  }
  RUNE_ICON_MAP[cleanName] = { local: '', dd: '', remote: entry.iconUrl || '' };
  return cleanName;
}

function applyWrfLiveOverlay(ov) {
  const stats = { touched: false, champs: 0, newChamps: 0, newItems: 0, newRunes: 0, items: 0, runes: 0, builds: 0, patchNotes: false };
  if (!ov || typeof ov !== 'object' || !DB) return stats;
  _lastAppliedLiveOverlaySig = getWrfLiveOverlaySig(ov);
  const normKey = (s) => String(s || '')
    .replace(/&#0?39;|&#x27;|&apos;|[‘’]/gi, "'")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const TIER_R = { 'S+': 0, S: 1, A: 2, B: 3, C: 4, D: 5 };

  if (ov.patch && typeof ov.patch === 'string') {
    DB.patch = ov.patch;
    stats.touched = true;
  }

  // 0) Auto-discover brand-new Champions published on WildRiftFire Tier List!
  const prevChampCount = (DB.champions || []).length;
  if (Array.isArray(ov.discoveredChamps) && ov.discoveredChamps.length) {
    ov.discoveredChamps.forEach(dc => { ensureDiscoveredWrfChampion(dc); });
  }
  if (ov.champTiersBySlug && typeof ov.champTiersBySlug === 'object') {
    Object.entries(ov.champTiersBySlug).forEach(([sl, tVal]) => {
      if (!DB.champions.some(c => String(c.slug || '').toLowerCase() === String(sl).toLowerCase())) {
        ensureDiscoveredWrfChampion({ slug: sl, tier: tVal });
      }
    });
  }
  if (DB.champions.length > prevChampCount) {
    stats.newChamps = DB.champions.length - prevChampCount;
    stats.touched = true;
    const hdrSub = document.getElementById('header-subtitle');
    if (hdrSub) hdrSub.textContent = `${DB.champions.length} Champions • ${DB.items.length} Items • All 5 Lanes & Live Draft HUD`;
  }

  const champTierMatched = new Set();
  if (ov.champTiersBySlug && typeof ov.champTiersBySlug === 'object') {
    DB.champions.forEach(c => {
      const t = ov.champTiersBySlug[String(c.slug || '').toLowerCase()];
      if (t && TIER_R[t] != null) {
        c.tier = t;
        if (c.lanes && c.lanes[0]) c.tierByLane[c.lanes[0]] = t;
        champTierMatched.add(c.name);
        stats.touched = true;
      }
    });
  }
  if (ov.champTierTokens && typeof ov.champTierTokens === 'object') {
    const champByNorm = {};
    DB.champions.forEach(c => {
      champByNorm[normKey(c.name)] = c;
      if (c.slug) champByNorm[normKey(c.slug)] = c;
    });
    if (CHAMPS_BY_NAME['Kayn']) {
      champByNorm[normKey('Kayn - Shadow Assassin')] = CHAMPS_BY_NAME['Kayn'];
      champByNorm[normKey('Kayn - Rhaast')] = CHAMPS_BY_NAME['Kayn'];
      champByNorm[normKey('Shadow Assassin Kayn')] = CHAMPS_BY_NAME['Kayn'];
      champByNorm[normKey('Rhaast')] = CHAMPS_BY_NAME['Kayn'];
    }
    if (CHAMPS_BY_NAME['Nunu & Willump']) {
      champByNorm[normKey('Nunu')] = CHAMPS_BY_NAME['Nunu & Willump'];
      champByNorm[normKey('Nunu and Willump')] = CHAMPS_BY_NAME['Nunu & Willump'];
    }
    if (CHAMPS_BY_NAME['Wukong']) champByNorm[normKey('MonkeyKing')] = CHAMPS_BY_NAME['Wukong'];
    Object.entries(ov.champTierTokens).forEach(([tVal, arr]) => {
      if (TIER_R[tVal] == null || !Array.isArray(arr)) return;
      arr.forEach(tok => {
        const c = champByNorm[normKey(tok)];
        if (c && !champTierMatched.has(c.name)) {
          c.tier = tVal;
          if (c.lanes && c.lanes[0]) c.tierByLane[c.lanes[0]] = tVal;
          champTierMatched.add(c.name);
          stats.touched = true;
        }
      });
    });
  }
  stats.champs = champTierMatched.size;

  const prevItemCount = (DB.items || []).length;
  if (Array.isArray(ov.discoveredItems) && ov.discoveredItems.length) {
    ov.discoveredItems.forEach(di => { ensureDiscoveredWrfItem(di); });
  }
  if ((DB.items || []).length > prevItemCount) {
    stats.newItems = DB.items.length - prevItemCount;
    stats.touched = true;
    const hdrSub = document.getElementById('header-subtitle');
    if (hdrSub) hdrSub.textContent = `${DB.champions.length} Champions • ${DB.items.length} Items • All 5 Lanes & Live Draft HUD`;
  }

  if (ov.itemTierTokens && typeof ov.itemTierTokens === 'object') {
    const itemByNorm = {};
    (DB.items || []).forEach(it => { itemByNorm[normKey(it.name)] = it; });
    if (ITEMS_BY_NAME['Staff of Flowing Waters']) itemByNorm[normKey('Staff of Flowing Water')] = ITEMS_BY_NAME['Staff of Flowing Waters'];
    const seenItems = new Set();
    Object.entries(ov.itemTierTokens).forEach(([tVal, arr]) => {
      if (!['S', 'A', 'B', 'C', 'D'].includes(tVal) || !Array.isArray(arr)) return;
      arr.forEach(tok => {
        const it = itemByNorm[normKey(tok)];
        if (it && !seenItems.has(it.name)) {
          it.tier = tVal;
          seenItems.add(it.name);
          stats.touched = true;
        }
      });
    });
    stats.items = seenItems.size;
  }

  const prevRuneCount = (DB.runes?.keystones?.length || 0) + Object.values(DB.runes?.trees || {}).flat(2).length;
  if (Array.isArray(ov.discoveredRunes) && ov.discoveredRunes.length) {
    ov.discoveredRunes.forEach(dr => { ensureDiscoveredWrfRune(dr); });
  }
  const nextRuneCount = (DB.runes?.keystones?.length || 0) + Object.values(DB.runes?.trees || {}).flat(2).length;
  if (nextRuneCount > prevRuneCount) {
    stats.newRunes = nextRuneCount - prevRuneCount;
    stats.touched = true;
  }

  if (ov.runeTierTokens && typeof ov.runeTierTokens === 'object') {
    const runeByNorm = {};
    (DB.runes?.keystones || []).forEach(k => { runeByNorm[normKey(k.name)] = k.name; });
    Object.values(DB.runes?.trees || {}).forEach(rows => {
      rows.forEach(row => row.forEach(entry => {
        const rn = entry.split(' (')[0].trim();
        runeByNorm[normKey(rn)] = rn;
      }));
    });
    runeByNorm[normKey('Eyeball Collector')] = 'Eyeball Collection';
    const nextTiers = { S: [], A: [], B: [], C: [], D: [] };
    const seenRunes = new Set();
    Object.entries(ov.runeTierTokens).forEach(([tVal, arr]) => {
      if (!nextTiers[tVal] || !Array.isArray(arr)) return;
      arr.forEach(tok => {
        const rn = runeByNorm[normKey(tok)];
        if (rn && !seenRunes.has(rn)) {
          seenRunes.add(rn);
          nextTiers[tVal].push(rn);
        }
      });
    });
    if (seenRunes.size >= 20) {
      DB.runeTiers = nextTiers;
      stats.runes = seenRunes.size;
      stats.touched = true;
    }
  }
  if (ov.champBuildsBySlug && typeof ov.champBuildsBySlug === 'object') {
    DB.champions.forEach(c => {
      const bData = ov.champBuildsBySlug[String(c.slug || '').toLowerCase()];
      if (bData && Array.isArray(bData.core) && bData.core.length === 5 && bData.core.every(n => ITEMS_BY_NAME[n])) {
        c.build = {
          ...c.build,
          verified: true,
          source: `WRF ${DB.patch} (Live)`,
          core: sanitizeWrfLiveCore(bData.core, c),
          bootT2: (bData.bootT2 && ITEMS_BY_NAME[bData.bootT2]) ? bData.bootT2 : c.build.bootT2,
          bootT3: (bData.bootT3 && ITEMS_BY_NAME[bData.bootT3]) ? bData.bootT3 : c.build.bootT3,
          runes: (bData.runes && bData.runes.keystone && Array.isArray(bData.runes.primary) && bData.runes.primary.length === 3 && bData.runes.secondary)
            ? bData.runes
            : c.build.runes,
          spells: (Array.isArray(bData.spells) && bData.spells.length === 2) ? bData.spells.slice(0, 2) : c.build.spells,
          skillOrder: bData.skillOrder || c.build.skillOrder
        };
        c.build.sustain = computeCustomSustainSummary(c.build);
        mergeLiveGuideExtras(c, bData, `WRF ${DB.patch} (Live)`);
        if (bData.detectedLane && ALL_ROLES.includes(bData.detectedLane) && c._isAutoDiscovered) {
          c.lanes = [bData.detectedLane];
          c.tierByLane = { [bData.detectedLane]: c.tier || 'A' };
        }
        if (bData.iconUrl && !c.localIcon && !c.remoteIcon) c.remoteIcon = bData.iconUrl;
        if (c._isAutoDiscovered) {
          const inf = inferNewChampArchetypeAndTags(c.build.core, c.lanes[0]);
          c.archetype = inf.archetype;
          c.tags = inf.tags;
          c.classes = [inf.archetype];
          c._needsLiveGuide = false;
        }
        stats.builds++;
        stats.touched = true;
      }
    });
  }
  if (ov.patchNotesFull && typeof ov.patchNotesFull === 'object') {
    const pn = ov.patchNotesFull;
    const hasContent = (Array.isArray(pn.champions) && pn.champions.length > 0)
      || (Array.isArray(pn.items) && pn.items.length > 0)
      || (Array.isArray(pn.system) && pn.system.length > 0);
    if (hasContent) {
      DB.patchNotesFull = pn;
      stats.patchNotes = true;
      stats.touched = true;
    }
  }
  if (stats.touched) {
    const badge = document.getElementById('patch-badge');
    if (badge) badge.textContent = `Patch ${DB.patch} • Live`;
  }
  return stats;
}

function parseWrfGuideTokensToBuild(payloadOrTokens, fallbackBuild, skillOrderHint = '') {
  if (!DB || !payloadOrTokens) return null;
  const isStructured = !Array.isArray(payloadOrTokens) && typeof payloadOrTokens === 'object';
  if (isStructured && Array.isArray(payloadOrTokens.guideEntities) && payloadOrTokens.guideEntities.length) {
    payloadOrTokens.guideEntities.forEach(ge => {
      if (!ge || !ge.name) return;
      if (!ITEMS_BY_NAME[ge.name] && !CHAMPS_BY_NAME[ge.name] && !RUNE_ICON_MAP[ge.name] && ge.iconUrl) {
        if (/rune|perk|keystone/i.test(ge.iconUrl)) ensureDiscoveredWrfRune(ge);
        else if (/item/i.test(ge.iconUrl)) ensureDiscoveredWrfItem(ge);
      }
    });
  }
  const finalTokens = isStructured ? (payloadOrTokens.finalTokens || []) : [];
  const itemTokens = isStructured ? (payloadOrTokens.itemTokens || []) : payloadOrTokens;
  const runeTokens = isStructured ? (payloadOrTokens.runeTokens || []) : payloadOrTokens;
  const spellTokens = isStructured ? (payloadOrTokens.spellTokens || []) : payloadOrTokens;
  const fullTokens = isStructured ? (payloadOrTokens.fullTokens || []) : payloadOrTokens;

  const normKey = (s) => String(s || '')
    .replace(/&#0?39;|&#x27;|&apos;|[\u2018\u2019]/gi, "'")
    .replace(/\s+(?:icon|image|wild\s*rift)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  const itemByNorm = {};
  const bootT2Map = {};
  const bootT3Map = {};
  BOOT_UPGRADE_PAIRS.forEach(bp => {
    bootT2Map[normKey(bp.t2)] = bp;
    bootT3Map[normKey(bp.t3)] = bp;
  });
  (DB.items || []).forEach(it => { itemByNorm[normKey(it.name)] = it; });
  // Common WildRiftFire spelling aliases
  if (ITEMS_BY_NAME['Staff of Flowing Waters']) itemByNorm[normKey('Staff of Flowing Water')] = ITEMS_BY_NAME['Staff of Flowing Waters'];
  if (ITEMS_BY_NAME['Sundered Sky']) itemByNorm[normKey('Sundered Sky')] = ITEMS_BY_NAME['Sundered Sky'];

  const ksByNorm = {};
  (DB.runes?.keystones || []).forEach(k => { ksByNorm[normKey(k.name)] = k.name; });
  const minorByNorm = {};
  Object.entries(DB.runes?.trees || {}).forEach(([tree, rows]) => {
    rows.forEach((row, rIdx) => {
      row.forEach(entry => {
        const rn = entry.split(' (')[0].trim();
        minorByNorm[normKey(rn)] = { name: rn, tree, rIdx };
      });
    });
  });
  minorByNorm[normKey('Eyeball Collector')] = { name: 'Eyeball Collection', tree: 'Domination', rIdx: 2 };

  const spellByNorm = {};
  (DB.spells || []).forEach(sp => { spellByNorm[normKey(sp.name)] = sp.name; });

  const core = [];
  let bootPair = null;
  const scanItemsFrom = (tokArr) => {
    for (const rawTok of (tokArr || [])) {
      const nk = normKey(rawTok);
      if (!nk) continue;
      if (bootT2Map[nk] && !bootPair) { bootPair = bootT2Map[nk]; continue; }
      if (bootT3Map[nk] && !bootPair) { bootPair = bootT3Map[nk]; continue; }
      const it = itemByNorm[nk];
      if (it && it.category !== 'Boots' && !core.includes(it.name) && core.length < 5) {
        core.push(it.name);
      }
    }
  };

  // Priority 1: FINAL BUILD (exact 5 items + boots order!)
  scanItemsFrom(finalTokens);
  // Priority 2: ITEM BUILD / CORE ITEMS / BOOTS (fills any missing items or boots)
  if (core.length < 5 || !bootPair) scanItemsFrom(itemTokens);
  // Priority 3: Full guide body fallback
  if (core.length < 5 || !bootPair) scanItemsFrom(fullTokens);

  if (core.length < 4) return null;
  if (core.length === 4) {
    const fill = (fallbackBuild.core || []).find(nm => !core.includes(nm));
    if (fill) core.push(fill);
    else return null;
  }

  // Runes: prioritize dedicated RUNES section, fallback to full guide body
  let keystone = '';
  const minors = [];
  const scanRunesFrom = (tokArr) => {
    for (const rawTok of (tokArr || [])) {
      const nk = normKey(rawTok);
      if (!nk) continue;
      if (ksByNorm[nk] && !keystone) { keystone = ksByNorm[nk]; continue; }
      const mr = minorByNorm[nk];
      if (mr && !minors.some(x => x.name === mr.name)) { minors.push(mr); }
    }
  };
  scanRunesFrom(runeTokens);
  if (!keystone || minors.length < 4) scanRunesFrom(fullTokens);

  let runes = fallbackBuild.runes;
  if (keystone && minors.length >= 4) {
    const byTree = {};
    minors.forEach(m => {
      if (!byTree[m.tree]) byTree[m.tree] = {};
      if (!byTree[m.tree][m.rIdx]) byTree[m.tree][m.rIdx] = m.name;
    });
    const bestTree = Object.keys(byTree).sort((a, b) => Object.keys(byTree[b]).length - Object.keys(byTree[a]).length)[0];
    if (bestTree && byTree[bestTree][0] && byTree[bestTree][1] && byTree[bestTree][2]) {
      const sec = minors.find(m => m.tree !== bestTree)?.name || fallbackBuild.runes.secondary;
      runes = { keystone, primary: [byTree[bestTree][0], byTree[bestTree][1], byTree[bestTree][2]], secondary: sec };
    }
  }

  // Summoner Spells: prioritize dedicated SPELLS section, fallback to full guide body
  const spells = [];
  const scanSpellsFrom = (tokArr) => {
    for (const rawTok of (tokArr || [])) {
      const nk = normKey(rawTok);
      if (!nk) continue;
      if (spellByNorm[nk] && !spells.includes(spellByNorm[nk]) && spells.length < 2) {
        spells.push(spellByNorm[nk]);
      }
    }
  };
  scanSpellsFrom(spellTokens);
  if (spells.length < 2) scanSpellsFrom(fullTokens);

  return {
    core,
    bootT2: bootPair ? bootPair.t2 : fallbackBuild.bootT2,
    bootT3: bootPair ? bootPair.t3 : fallbackBuild.bootT3,
    runes,
    spells: spells.length === 2 ? spells : fallbackBuild.spells,
    skillOrder: (skillOrderHint && VALID_SKILL_ORDERS.includes(skillOrderHint)) ? skillOrderHint : fallbackBuild.skillOrder
  };
}

// The part of a live guide payload that is for the champion's main lane.
function mainLanePayload(payload, champObj) {
  const own = payload && payload.laneSections && payload.laneSections[champObj.lanes?.[0]];
  return own ? { ...payload, fullTokens: [], ...own } : payload;
}

// Other lanes' builds and the countered-by lists of a live guide payload, in the shape saved on the phone.
function parseLiveGuideExtras(payload, champObj) {
  const laneBuilds = {};
  const counteredByLane = {};
  const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const byNorm = {};
  (DB.champions || []).forEach(c => { byNorm[normName(c.name)] = c.name; byNorm[normName(c.slug)] = c.name; });
  Object.entries((payload && payload.laneSections) || {}).forEach(([lane, sec]) => {
    if (!ALL_ROLES.includes(lane) || !sec) return;
    counteredByLane[lane] = (sec.counterTokens || []).map(t => byNorm[normName(t)]).filter(Boolean);
    if (lane === champObj.lanes?.[0]) return;
    const lb = parseWrfGuideTokensToBuild(sec, getBaseDefaultBuild(champObj, lane, lane), '');
    if (lb) laneBuilds[lane] = lb;
  });
  return { laneBuilds, counteredByLane };
}

function triggerChampionGuideLiveSync(champObj, silent = false) {
  if (!champObj || !champObj.slug) return;
  if (window.AndroidBridge && typeof window.AndroidBridge.syncChampionGuideLive === 'function') {
    if (!silent) showToast(`↻ Syncing official WildRiftFire Base Build for ${champObj.name}...`);
    window.AndroidBridge.syncChampionGuideLive(champObj.slug, champObj.name, Boolean(silent));
  } else if (!silent) {
    showToast('Live WildRiftFire Base Build sync runs inside the Android APK.');
  }
}

window.onWrfChampGuideSynced = function (ok, slug, payloadOrErr, silent) {
  if (!ok || !DB) {
    if (!silent) showToast(`WildRiftFire Base sync notice: ${payloadOrErr || 'offline'}`, 3500);
    return;
  }
  try {
    const parsed = JSON.parse(payloadOrErr);
    const champ = DB.champions.find(c => String(c.slug || '').toLowerCase() === String(slug || '').toLowerCase());
    if (!champ) return;
    if (parsed.patch) DB.patch = parsed.patch;
    const liveBuild = parseWrfGuideTokensToBuild(mainLanePayload(parsed, champ), champ.build, parsed.skillOrder || '');
    if (!liveBuild) {
      if (!silent) showToast(`Could not parse ${champ.name} build from WildRiftFire (${parsed.debug || 'layout mismatch'}).`, 3800);
      return;
    }
    localStorage.setItem(`wrf_guide_sync_${champ.slug}`, String(Date.now()));
    const prevCore = JSON.stringify(champ.build?.core || []);
    const nextCore = JSON.stringify(liveBuild.core || []);
    const isSame = prevCore === nextCore
      && champ.build?.bootT2 === liveBuild.bootT2
      && JSON.stringify(champ.build?.runes || {}) === JSON.stringify(liveBuild.runes || {})
      && JSON.stringify(champ.build?.spells || []) === JSON.stringify(liveBuild.spells || []);

    champ.build = {
      ...champ.build,
      verified: true,
      source: `WRF ${DB.patch} (Live)`,
      ...liveBuild
    };
    champ.build.sustain = computeCustomSustainSummary(champ.build);
    Object.assign(liveBuild, parseLiveGuideExtras(parsed, champ));
    mergeLiveGuideExtras(champ, liveBuild, `WRF ${DB.patch} (Live)`);
    if (parsed.detectedLane && ALL_ROLES.includes(parsed.detectedLane)) {
      liveBuild.detectedLane = parsed.detectedLane;
      if (champ._isAutoDiscovered) {
        champ.lanes = [parsed.detectedLane];
        champ.tierByLane = { [parsed.detectedLane]: champ.tier || 'A' };
      }
    }
    if (parsed.iconUrl && !champ.localIcon) {
      liveBuild.iconUrl = parsed.iconUrl;
      champ.remoteIcon = parsed.iconUrl;
    }
    if (champ._isAutoDiscovered) {
      const inf = inferNewChampArchetypeAndTags(champ.build.core, champ.lanes[0]);
      champ.archetype = inf.archetype;
      champ.tags = inf.tags;
      champ.classes = [inf.archetype];
      champ._needsLiveGuide = false;
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.saveLiveChampBuild === 'function') {
      window.AndroidBridge.saveLiveChampBuild(champ.slug, JSON.stringify(liveBuild));
    }
    renderChampionGrid();
    if (state.activeModalChamp && state.activeModalChamp.name === champ.name) {
      state._preserveGuideScroll = true;
      renderGuideModal();
    }
    if (state.lastAnalysis && state.lastAnalysis.champ?.name === champ.name) {
      refreshLiveAnalysisIfOpen();
    }
    if (!silent) {
      showToast(
        isSame
          ? `✓ ${champ.name} Base ${DB.patch} already matches WildRiftFire!`
          : `✓ Updated ${champ.name} Base ${DB.patch} from WildRiftFire (Custom slots untouched)!`,
        3200
      );
    }
  } catch (_) {
    if (!silent) showToast('Could not parse live WildRiftFire guide.');
  }
};

function setHeaderSyncSpinning(spinning, progressText = '') {
  ['header-sync-icon-mobile', 'header-sync-icon-desktop'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('animate-spin', Boolean(spinning));
  });
  const mLbl = document.getElementById('header-sync-label-mobile');
  const dLbl = document.getElementById('header-sync-label-desktop');
  if (mLbl) {
    if (progressText) {
      mLbl.textContent = progressText;
      mLbl.classList.remove('hidden');
    } else {
      mLbl.textContent = 'Sync';
      mLbl.classList.add('hidden');
    }
  }
  if (dLbl) {
    dLbl.textContent = progressText ? `Sync ${progressText}` : 'Live Sync';
  }
  const dot = document.getElementById('live-sync-dot');
  if (dot) {
    dot.classList.toggle('bg-hexCyan', Boolean(spinning));
    dot.classList.toggle('animate-pulse', Boolean(spinning));
    dot.classList.toggle('bg-emerald-400', !spinning);
  }
}

let _wrfSyncTimeout = null;
let _batchSyncUpdatedCount = 0;
let _batchSyncMatchedCount = 0;
let _batchSyncSilent = false;

function triggerBatchAllGuidesSync(silent = false) {
  if (!DB || !Array.isArray(DB.champions) || !DB.champions.length) return;
  if (!(window.AndroidBridge && typeof window.AndroidBridge.syncAllChampionGuidesLive === 'function')) return;
  if (state.isBatchSyncingGuides) return;

  state.isBatchSyncingGuides = true;
  _batchSyncUpdatedCount = 0;
  _batchSyncMatchedCount = 0;
  _batchSyncSilent = Boolean(silent);

  // Prioritize: open guide champion -> Favorites -> active lane filter -> all remaining 144 champions
  const seen = new Set();
  const ordered = [];
  const addChamp = (c) => {
    if (!c || !c.slug || seen.has(c.slug)) return;
    seen.add(c.slug);
    ordered.push({ slug: c.slug, name: c.name });
  };
  DB.champions.forEach(c => { if (c._needsLiveGuide || c._isAutoDiscovered) addChamp(c); });
  if (state.activeModalChamp) addChamp(state.activeModalChamp);
  DB.champions.forEach(c => { if (state.favorites.has(c.name)) addChamp(c); });
  if (state.laneFilter && state.laneFilter !== 'All' && state.laneFilter !== 'Favorites') {
    DB.champions.forEach(c => { if ((c.lanes || []).includes(state.laneFilter)) addChamp(c); });
  }
  DB.champions.forEach(addChamp);

  setHeaderSyncSpinning(true, `0/${ordered.length}`);
  clearTimeout(_wrfSyncTimeout);
  _wrfSyncTimeout = setTimeout(() => {
    state.isSyncingWrfLive = false;
    state.isBatchSyncingGuides = false;
    setHeaderSyncSpinning(false, '');
  }, 90000);

  window.AndroidBridge.syncAllChampionGuidesLive(JSON.stringify(ordered), Boolean(silent));
}

window.onWrfBatchGuideProgress = function (done, total, batchJson, finished, silent) {
  if (!DB) return;
  try {
    const batchArr = JSON.parse(batchJson || '[]');
    const toPersist = {};
    let uiChanged = false;
    let modalTouched = false;
    let draftTouched = false;

    if (Array.isArray(batchArr)) {
      batchArr.forEach(item => {
        if (!item || !item.slug) return;
        const champ = DB.champions.find(c => String(c.slug || '').toLowerCase() === String(item.slug || '').toLowerCase());
        if (!champ) return;
        if (item.patch) DB.patch = item.patch;
        const liveBuild = parseWrfGuideTokensToBuild(mainLanePayload(item, champ), champ.build, item.skillOrder || '');
        if (!liveBuild) return;

        _batchSyncMatchedCount++;
        localStorage.setItem(`wrf_guide_sync_${champ.slug}`, String(Date.now()));
        const prevSig = JSON.stringify([champ.build?.core || [], champ.build?.bootT2 || '', champ.build?.runes || {}, champ.build?.spells || []]);
        const nextSig = JSON.stringify([liveBuild.core || [], liveBuild.bootT2 || '', liveBuild.runes || {}, liveBuild.spells || []]);
        if (prevSig !== nextSig) _batchSyncUpdatedCount++;

        // Update ONLY official Base Build — NEVER touches Custom 1 / 2 / 3 slots!
        champ.build = {
          ...champ.build,
          verified: true,
          source: `WRF ${DB.patch} (Live)`,
          ...liveBuild
        };
        champ.build.sustain = computeCustomSustainSummary(champ.build);
        Object.assign(liveBuild, parseLiveGuideExtras(item, champ));
        mergeLiveGuideExtras(champ, liveBuild, `WRF ${DB.patch} (Live)`);
        if (item.detectedLane && ALL_ROLES.includes(item.detectedLane)) {
          liveBuild.detectedLane = item.detectedLane;
          if (champ._isAutoDiscovered) {
            champ.lanes = [item.detectedLane];
            champ.tierByLane = { [item.detectedLane]: champ.tier || 'A' };
          }
        }
        if (item.iconUrl && !champ.localIcon) {
          liveBuild.iconUrl = item.iconUrl;
          champ.remoteIcon = item.iconUrl;
        }
        if (champ._isAutoDiscovered) {
          const inf = inferNewChampArchetypeAndTags(champ.build.core, champ.lanes[0]);
          champ.archetype = inf.archetype;
          champ.tags = inf.tags;
          champ.classes = [inf.archetype];
          champ._needsLiveGuide = false;
        }
        toPersist[champ.slug] = liveBuild;
        uiChanged = true;
        if (state.activeModalChamp && state.activeModalChamp.name === champ.name) modalTouched = true;
        if (state.lastAnalysis && state.lastAnalysis.champ?.name === champ.name) draftTouched = true;
      });
    }

    if (Object.keys(toPersist).length > 0 && window.AndroidBridge && typeof window.AndroidBridge.saveLiveChampBuildsBatch === 'function') {
      window.AndroidBridge.saveLiveChampBuildsBatch(JSON.stringify(toPersist));
    }

    if (uiChanged) {
      renderChampionGrid();
      if (modalTouched) {
        state._preserveGuideScroll = true;
        renderGuideModal();
      }
      if (draftTouched) refreshLiveAnalysisIfOpen();
    }

    if (finished) {
      state.isBatchSyncingGuides = false;
      state.isSyncingWrfLive = false;
      clearTimeout(_wrfSyncTimeout);
      setHeaderSyncSpinning(false, '');
      localStorage.setItem('wrf_all_guides_last_sync', String(Date.now()));
      if (!silent && !_batchSyncSilent && total > 0) {
        const custSlots = countAllCustomBuildSlots();
        const custTxt = custSlots ? ` • ${custSlots} Custom slot(s) safe` : '';
        showToast(
          `✓ Synced ${_batchSyncMatchedCount}/${total} Base Builds (${_batchSyncUpdatedCount} updated)${custTxt}!`,
          3800
        );
      }
    } else if (total > 0) {
      setHeaderSyncSpinning(true, `${done}/${total}`);
    }
  } catch (_) {
    if (finished) {
      state.isBatchSyncingGuides = false;
      state.isSyncingWrfLive = false;
      clearTimeout(_wrfSyncTimeout);
      setHeaderSyncSpinning(false, '');
    }
  }
};

function triggerWrfLiveSync(silent = false) {
  if (state.isSyncingWrfLive || state.isBatchSyncingGuides) {
    if (!silent) showToast('🔄 WildRiftFire full sync is already running...');
    return;
  }
  if (window.AndroidBridge && typeof window.AndroidBridge.syncWildRiftFireLive === 'function') {
    state.isSyncingWrfLive = true;
    setHeaderSyncSpinning(true, silent ? '' : 'Tiers');
    clearTimeout(_wrfSyncTimeout);
    _wrfSyncTimeout = setTimeout(() => {
      if (!state.isBatchSyncingGuides) {
        state.isSyncingWrfLive = false;
        setHeaderSyncSpinning(false, '');
      }
    }, 25000);
    if (!silent) {
      showToast('🔄 Syncing All 144 Champions, Item/Rune Tiers & Live Stats...', 3000);
      silentDailyOtaCheck(true);
      triggerLiveRankStatsSync(true);
    }
    window.AndroidBridge.syncWildRiftFireLive(Boolean(silent));
  } else if (!silent) {
    showToast('Live WildRiftFire sync runs inside Android APK.');
  }
}

window.onWrfLiveSynced = function (ok, payloadOrErr, silent) {
  state.isSyncingWrfLive = false;
  let forceFullRosterRefresh = false;
  if (ok) {
    try {
      const prevPatch = String(DB?.patch || '').trim().toLowerCase();
      const parsed = JSON.parse(payloadOrErr);
      const st = applyWrfLiveOverlay(parsed);
      const nextPatch = String(DB?.patch || '').trim().toLowerCase();
      const patchChanged = Boolean(prevPatch && nextPatch && prevPatch !== nextPatch);
      const discoveredAnything = Boolean(st.newChamps || st.newItems || st.newRunes);
      if (patchChanged || discoveredAnything) {
        forceFullRosterRefresh = true;
        silentDailyRankStatsCheck(true);
        silentDailyOtaCheck(true);
      }
      localStorage.setItem('wrf_live_overlay_last', String(Date.now()));
      renderChampionGrid();
      if (state.activeTab === 'tierlist') renderChampionTierListTab();
      if (state.activeTab === 'items') renderItemsSection();
      if (state.activeTab === 'runes') renderRuneTierListTab();
      if (state.activeTab === 'stats') renderStatsTab();
      if (state.activeTab === 'meta') renderMetaTab();
      if (state.lastAnalysis) refreshLiveAnalysisIfOpen();
      if (!silent) {
        const parts = [];
        if (st.newChamps) parts.push(`+${st.newChamps} NEW Champ${st.newChamps > 1 ? 's' : ''}`);
        if (st.newItems) parts.push(`+${st.newItems} NEW Item${st.newItems > 1 ? 's' : ''}`);
        if (st.newRunes) parts.push(`+${st.newRunes} NEW Rune${st.newRunes > 1 ? 's' : ''}`);
        if (st.champs) parts.push(`${st.champs}/${DB.champions.length} Champs`);
        if (st.items) parts.push(`${st.items} Items`);
        if (st.runes) parts.push(`${st.runes} Runes`);
        const detail = parts.length ? ` (${parts.join(' • ')})` : '';
        showToast(`✓ Tiers synced${detail} — updating all ${DB.champions.length} Base Builds...`, 2800);
      } else if (patchChanged || discoveredAnything) {
        const alerts = [];
        if (patchChanged) alerts.push(`Patch ${DB.patch}`);
        if (st.newChamps) alerts.push(`+${st.newChamps} NEW Champ${st.newChamps > 1 ? 's' : ''}`);
        if (st.newItems) alerts.push(`+${st.newItems} NEW Item${st.newItems > 1 ? 's' : ''}`);
        if (st.newRunes) alerts.push(`+${st.newRunes} NEW Rune${st.newRunes > 1 ? 's' : ''}`);
        showToast(`⚡ Instant Sync: ${alerts.join(' • ')} detected — refreshing all builds!`, 3400);
      }
    } catch (_) {
      if (!silent) showToast('WildRiftFire live tiers parsed with warning.');
    }
  } else if (!silent) {
    showToast(`Tiers sync notice: ${payloadOrErr} — syncing Base Builds...`, 3000);
  }

  // Phase 2: Sync ALL Champions' Base Builds in background!
  // Runs immediately on manual tap, Patch change, New Champ/Item/Rune discovery, or every 6 hours silently.
  const lastAllGuides = Number(localStorage.getItem('wrf_all_guides_last_sync') || '0');
  const shouldRunBatch = !silent || forceFullRosterRefresh || (Date.now() - lastAllGuides > 6 * 60 * 60 * 1000);
  if (shouldRunBatch && window.AndroidBridge && typeof window.AndroidBridge.syncAllChampionGuidesLive === 'function') {
    triggerBatchAllGuidesSync(Boolean(silent));
  } else {
    clearTimeout(_wrfSyncTimeout);
    setHeaderSyncSpinning(false, '');
  }
};
