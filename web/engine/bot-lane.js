// =======================================================================
// 1C. BOT LANE DUO SYNERGY & SQUISHY COMP ANALYZER (v3.5)
// =======================================================================
const ICONIC_BOT_PAIRS = {
  "Xayah": ["Rakan"],
  "Lucian": ["Nami", "Milio", "Braum"],
  "Caitlyn": ["Morgana", "Lux"],
  "Kog'Maw": ["Lulu", "Milio"],
  "Jinx": ["Lulu", "Milio", "Thresh"],
  "Vayne": ["Lulu", "Milio"],
  "Twitch": ["Lulu", "Yuumi"],
  "Kai'Sa": ["Nautilus", "Leona", "Alistar"],
  "Samira": ["Nautilus", "Rell", "Leona"],
  "Kalista": ["Thresh", "Alistar", "Nautilus"],
  "Draven": ["Thresh", "Nautilus", "Pyke"],
  "Zeri": ["Yuumi", "Lulu"],
  "Nilah": ["Yuumi", "Soraka", "Sona"],
  "Jhin": ["Morgana", "Lux", "Zyra", "Swain"],
  "Ashe": ["Braum", "Seraphine", "Milio"],
  "Miss Fortune": ["Leona", "Seraphine", "Nautilus"],
  "Ezreal": ["Karma", "Yuumi"],
  "Varus": ["Karma", "Lux", "Braum"],
  "Sivir": ["Yuumi", "Karma", "Lulu"],
  "Smolder": ["Milio", "Lulu"],
  "Tristana": ["Leona", "Nautilus", "Rell"],
  "Yunara": ["Lulu", "Milio", "Braum"],
  "Corki": ["Maokai", "Rell", "Karma"],
  "Senna": ["Nautilus", "Ornn", "Galio", "Maokai"],
  "Ziggs": ["Lux", "Morgana", "Veigar"]
};
const BOT_SYNERGY_PAIRS = {
  "Xayah": ["Rakan", "Nautilus", "Leona", "Braum", "Lulu", "Thresh", "Rell", "Alistar"],
  "Caitlyn": ["Morgana", "Lux", "Karma", "Thresh", "Zyra", "Nautilus", "Bard", "Hwei", "Norra", "Veigar"],
  "Ashe": ["Braum", "Seraphine", "Milio", "Lulu", "Leona", "Nami", "Karma", "Zyra", "Vel'Koz"],
  "Varus": ["Karma", "Lux", "Braum", "Nautilus", "Leona", "Morgana", "Zyra", "Brand", "Hwei", "Vel'Koz"],
  "Jinx": ["Lulu", "Milio", "Thresh", "Braum", "Janna", "Nautilus", "Sona", "Soraka", "Zilean", "Yuumi"],
  "Kai'Sa": ["Nautilus", "Leona", "Alistar", "Rell", "Thresh", "Blitzcrank", "Rakan", "Galio", "Gragas", "Pyke", "Ornn"],
  "Kog'Maw": ["Lulu", "Milio", "Braum", "Yuumi", "Nami", "Janna", "Sona", "Soraka", "Zilean"],
  "Vayne": ["Lulu", "Milio", "Braum", "Janna", "Yuumi", "Nami", "Soraka", "Zilean", "Sona"],
  "Twitch": ["Lulu", "Yuumi", "Milio", "Braum", "Rakan", "Janna", "Sona", "Zilean"],
  "Lucian": ["Nami", "Milio", "Braum", "Leona", "Nautilus", "Thresh", "Sona", "Karma"],
  "Tristana": ["Leona", "Nautilus", "Rell", "Alistar", "Lulu", "Thresh", "Rakan", "Braum", "Blitzcrank"],
  "Samira": ["Nautilus", "Rell", "Leona", "Alistar", "Thresh", "Rakan", "Pyke", "Galio", "Gragas", "Swain", "Ornn"],
  "Draven": ["Thresh", "Nautilus", "Pyke", "Leona", "Janna", "Nami", "Blitzcrank", "Alistar", "Braum"],
  "Kalista": ["Thresh", "Alistar", "Nautilus", "Leona", "Rell", "Braum", "Rakan", "Galio", "Gragas", "Ornn"],
  "Ezreal": ["Karma", "Yuumi", "Lux", "Braum", "Nami", "Seraphine", "Bard", "Soraka", "Sona", "Zilean"],
  "Jhin": ["Morgana", "Lux", "Zyra", "Swain", "Nautilus", "Thresh", "Karma", "Bard", "Brand", "Hwei", "Vel'Koz", "Norra", "Senna"],
  "Miss Fortune": ["Leona", "Seraphine", "Nautilus", "Rell", "Alistar", "Morgana", "Galio", "Zyra", "Hwei", "Maokai", "Veigar"],
  "Corki": ["Maokai", "Rell", "Karma", "Leona", "Nautilus", "Lux", "Braum", "Nami"],
  "Sivir": ["Yuumi", "Karma", "Lulu", "Milio", "Zilean", "Sona", "Nautilus", "Leona", "Soraka"],
  "Smolder": ["Milio", "Lulu", "Braum", "Janna", "Karma", "Nami", "Soraka", "Sona", "Yuumi", "Zilean"],
  "Zeri": ["Yuumi", "Lulu", "Milio", "Seraphine", "Rakan", "Janna", "Sona", "Zilean"],
  "Yunara": ["Lulu", "Milio", "Braum", "Nautilus", "Leona", "Nami", "Yuumi", "Janna", "Sona"],
  "Nilah": ["Yuumi", "Soraka", "Sona", "Nami", "Rakan", "Seraphine", "Senna", "Milio", "Lulu", "Zilean"],
  "Senna": ["Nautilus", "Ornn", "Galio", "Maokai", "Braum", "Gragas", "Alistar", "Swain", "Seraphine"],
  "Ziggs": ["Lux", "Morgana", "Veigar", "Zyra", "Leona", "Nautilus", "Brand", "Hwei", "Vel'Koz", "Norra"]
};
const ENGAGE_SUPPORTS = new Set(["Leona", "Nautilus", "Thresh", "Blitzcrank", "Alistar", "Rell", "Pyke", "Rakan", "Maokai", "Braum", "Galio", "Ornn", "Gragas", "Swain"]);
const POKE_CATCH_SUPPORTS = new Set(["Lux", "Morgana", "Karma", "Zyra", "Brand", "Hwei", "Vel'Koz", "Seraphine", "Bard", "Veigar", "Norra", "Senna"]);
const ALL_IN_ADCS = new Set(["Lucian", "Tristana", "Draven", "Kalista", "Corki", "Kai'Sa", "Samira", "Nilah"]);
const HYPERCARRY_ADCS = new Set(["Kog'Maw", "Jinx", "Vayne", "Twitch", "Zeri", "Kai'Sa", "Yunara", "Smolder", "Sivir"]);
const FOLLOWUP_POKE_ADCS = new Set(["Caitlyn", "Jhin", "Varus", "Ashe", "Ezreal", "Miss Fortune", "Ziggs", "Senna"]);
const FRONTLINE_ARCHETYPES = new Set(['Tank', 'Engage Support', 'AD Bruiser', 'AP Bruiser']);

function getAllyPartnerSpellChoices(myRole) {
  return myRole === 'Support'
    ? ['Barrier', 'Cleanse', 'Heal', 'Ghost']
    : ['Ignite', 'Exhaust', 'Heal', 'Barrier'];
}

function getDefaultAllyPartnerSpell(partner, myRole) {
  if (!partner) return myRole === 'Support' ? 'Barrier' : 'Ignite';
  const choices = getAllyPartnerSpellChoices(myRole);
  const allyLane = myRole === 'Dragon' ? 'Support' : 'Dragon';
  const allyRoleKey = (partner.altBuilds && partner.altBuilds[allyLane])
    ? allyLane
    : (allyLane === partner.lanes?.[0] ? 'primary' : allyLane);
  const effBuild = getEffectiveBuild(partner, allyRoleKey, allyLane);
  const spells = effBuild?.spells || partner.build?.spells || [];
  const match = spells.find(sp => sp !== 'Flash' && choices.includes(sp));
  if (match) return match;
  if (myRole === 'Support') return 'Barrier';
  return partner.archetype === 'Enchanter' ? 'Heal' : 'Ignite';
}

function getEffectiveAllyPartnerSpell(partner, myRole, overrideSpell = null) {
  if (!partner) return null;
  const choices = getAllyPartnerSpellChoices(myRole);
  if (overrideSpell && choices.includes(overrideSpell)) return overrideSpell;
  return getDefaultAllyPartnerSpell(partner, myRole);
}

function checkBotSynergy(role, candidate, allyPartner) {
  if (!allyPartner || !candidate || (role !== 'Dragon' && role !== 'Support')) return null;
  const adc = role === 'Dragon' ? candidate : allyPartner;
  const sup = role === 'Dragon' ? allyPartner : candidate;
  const iconicList = ICONIC_BOT_PAIRS[adc.name] || [];
  if (iconicList.includes(sup.name)) {
    const isXayahRakan = adc.name === 'Xayah' && sup.name === 'Rakan';
    const baseStyle = ENGAGE_SUPPORTS.has(sup.name)
      ? 'Engage All-In Synergy'
      : (sup.archetype === 'Enchanter' ? 'Enchanter Carry Synergy' : 'Poke/Control Synergy');
    const styleTag = isXayahRakan ? 'Iconic Lovers Synergy' : `Iconic ${baseStyle}`;
    return {
      score: isXayahRakan ? 34 : 28,
      styleTag,
      reason: `Iconic Bot Duo with ${allyPartner.name} (${baseStyle})`
    };
  }
  const directList = BOT_SYNERGY_PAIRS[adc.name] || [];
  const directIdx = directList.indexOf(sup.name);
  if (directIdx !== -1) {
    const styleTag = ENGAGE_SUPPORTS.has(sup.name)
      ? 'Engage All-In Synergy'
      : (sup.archetype === 'Enchanter' ? 'Enchanter Carry Synergy' : 'Poke/Control Synergy');
    return {
      score: directIdx < 3 ? 22 : 16,
      styleTag,
      reason: `Strong Bot Synergy with ${allyPartner.name} (${styleTag})`
    };
  }
  // Archetype & kit-level synergy fallbacks (covers all 34 supports & 25 ADCs)
  if (adc.name === 'Nilah' && ((sup.tags || []).includes('healing') || (sup.tags || []).includes('shields'))) {
    return { score: 14, styleTag: 'Heal/Shield Passive Synergy', reason: `Amplifies ${allyPartner.name}'s heals & shields` };
  }
  if (ENGAGE_SUPPORTS.has(sup.name) && ALL_IN_ADCS.has(adc.name)) {
    return { score: 12, styleTag: 'Engage All-In Lane', reason: `All-in bot synergy with ${allyPartner.name}` };
  }
  if (sup.archetype === 'Enchanter' && HYPERCARRY_ADCS.has(adc.name)) {
    return { score: 12, styleTag: 'Hypercarry Peel Lane', reason: `Hypercarry peel synergy with ${allyPartner.name}` };
  }
  if (POKE_CATCH_SUPPORTS.has(sup.name) && FOLLOWUP_POKE_ADCS.has(adc.name)) {
    return { score: 11, styleTag: 'Poke/Pick Control Lane', reason: `Poke & catch follow-up with ${allyPartner.name}` };
  }
  if ((sup.tags || []).includes('poke') && (adc.tags || []).includes('poke')) {
    return { score: 10, styleTag: 'Poke Pressure Lane', reason: `Double-poke lane pressure with ${allyPartner.name}` };
  }
  return null;
}

function computeBestBotPartners(myRole, myChampObj, enemySlots = null, threatSet = null) {
  if (!myChampObj || (myRole !== 'Dragon' && myRole !== 'Support')) return [];
  const partnerRole = myRole === 'Dragon' ? 'Support' : 'Dragon';
  const slots = Array.isArray(enemySlots) ? enemySlots : state.enemies;
  const enemies = slots.filter(Boolean);
  const enemyNames = new Set(enemies.map(e => e.name));
  const threats = threatSet instanceof Set ? threatSet : getCombinedThreats();

  const otherAllyNames = new Set(confirmedTeamAllies(myRole, state.teamAllies, null, enemies, myChampObj).map(a=>a.hero.name));
  const candidates = DB.champions.filter(c =>
    c.lanes.includes(partnerRole)
    && !otherAllyNames.has(c.name)
    && c.name !== myChampObj.name
    && !enemyNames.has(c.name)
    && !state.excludedCounters.has(c.name)
  );
  if (!candidates.length) return [];

  const PARTNER_TIER_BASE = { 'S+': 15, 'S': 12, 'A': 9, 'B': 6, 'C': 2 };
  const slottedEnemies = slots
    .map((e, i) => (e ? { champ: e, slotLane: ENEMY_SLOT_LANES[i] || '' } : null))
    .filter(Boolean);

  const scored = candidates.map(c => {
    const tier = (c.tierByLane && c.tierByLane[partnerRole]) ? c.tierByLane[partnerRole] : c.tier;
    let score = PARTNER_TIER_BASE[tier] || 6;
    const syn = checkBotSynergy(partnerRole, c, myChampObj);
    const isIconic = Boolean(syn && syn.styleTag && syn.styleTag.startsWith('Iconic'));
    let shortTag = `${tier}-Tier ${partnerRole}`;
    const reasons = [];

    if (syn) {
      score += Math.round(syn.score * (isIconic ? 1.45 : 1.3));
      const cleanStyle = String(syn.styleTag || '')
        .replace(/^Iconic\s+/i, '')
        .replace(/\s+Synergy$/i, '')
        .replace(/\s+Lane$/i, '')
        .trim();
      shortTag = isIconic ? '★ Iconic Duo' : (cleanStyle || 'Top Synergy');
      reasons.push(isIconic ? `Iconic Duo (${cleanStyle})` : `Strong Synergy (${cleanStyle})`);
    }

    let counterHit = '';
    slottedEnemies.forEach(({ champ: e, slotLane }) => {
      const isBotOpp = slotLane === 'Dragon' || slotLane === 'Support';
      if (getCounteredBy(e, slotLane).includes(c.name)) {
        score += isBotOpp ? 15 : 8;
        if (!counterHit) counterHit = e.name;
        reasons.push(`Counters ${e.name}`);
      }
      if (getCounteredBy(c, partnerRole).includes(e.name)) {
        score -= isBotOpp ? 10 : 5;
      }
    });

    let tb = 0;
    if (threats.has('burst') && ['Lulu', 'Braum', 'Janna', 'Milio', 'Zilean', 'Alistar', 'Thresh', 'Xayah', 'Ezreal', 'Tristana', 'Kai\'Sa'].includes(c.name)) {
      tb += 7;
      reasons.push('Anti-burst peel');
    }
    if (threats.has('cc') && ['Morgana', 'Milio', 'Braum', 'Sivir', 'Ezreal', 'Xayah'].includes(c.name)) {
      tb += 7;
      reasons.push('Anti-CC safety');
    }
    if (threats.has('poke') && ['Soraka', 'Nami', 'Sona', 'Milio', 'Yuumi', 'Karma', 'Caitlyn', 'Sivir', 'Ezreal'].includes(c.name)) {
      tb += 6;
      reasons.push('Sustain vs poke');
    }
    if (threats.has('tanks') && ['Braum', 'Brand', 'Zyra', 'Vel\'Koz', 'Vayne', 'Kai\'Sa', 'Kog\'Maw', 'Varus'].includes(c.name)) {
      tb += 6;
      reasons.push('Shreds tanks');
    }
    if (threats.has('shields') && ['Blitzcrank', 'Pyke', 'Seraphine', 'Brand'].includes(c.name)) {
      tb += 6;
      reasons.push('Breaks shields');
    }
    if (threats.has('crit') && ['Braum', 'Leona', 'Alistar', 'Nautilus', 'Ornn', 'Nilah'].includes(c.name)) {
      tb += 7;
      reasons.push('Counters Crit');
    }
    if (threats.has('healing') && ['Karma', 'Brand', 'Seraphine', 'Zyra', 'Varus', 'Ashe'].includes(c.name)) {
      tb += 5;
      reasons.push('Anti-heal pressure');
    }
    score += Math.min(tb, 10);

    if (counterHit && !isIconic) {
      shortTag = `Counters ${counterHit}`;
    }

    const reason = reasons.length
      ? reasons.slice(0, 2).join(' • ') + '.'
      : `${tier}-Tier ${partnerRole} pick alongside ${myChampObj.name}.`;
    return { champ: c, score, tier, isIconic, shortTag, reason };
  });

  scored.sort((a, b) => (b.score - a.score) || a.champ.name.localeCompare(b.champ.name));
  return scored.slice(0, 4);
}

function analyzeEnemyComp(enemies, threatSet) {
  const list = (enemies || []).filter(Boolean);
  let frontlineCount = 0;
  list.forEach(e => {
    if (FRONTLINE_ARCHETYPES.has(e.archetype) || (e.tags || []).includes('tanks')) frontlineCount++;
  });
  const squishyCount = Math.max(0, list.length - frontlineCount);
  const isSquishyComp = !threatSet.has('tanks') && list.length >= 4 && squishyCount >= 4;
  return { total: list.length, frontlineCount, squishyCount, isSquishyComp };
}
