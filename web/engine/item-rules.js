// =======================================================================
// 2. CLASS-AWARE 7-MODE COUNTER SWAP ENGINE (ALL 5 LANES)
// =======================================================================
const SUPPORT_STARTER_ITEMS = new Set([
  'Black Mist Scythe', 'Bulwark of the Mountain', 'Spectral Sickle', 'Relic Shield',
  'World Atlas', 'Bounty of Worlds', 'Bloodsong', 'Celestial Opposition', 'Dream Maker', "Zaz'Zak's Realmspike"
]);
const LIFELINE_ITEMS = new Set([
  'Immortal Shieldbow', 'Maw of Malmortius', "Sterak's Gage",
  "Seraph's Embrace", 'Mantle of the Twelfth Hour'
]);
const ARMOR_PEN_PCT_ITEMS = new Set([
  'Mortal Reminder', "Lord Dominik's Regard", "Serylda's Grudge", 'Terminus'
]);
const MAGIC_PEN_PCT_ITEMS = new Set([
  'Void Staff', 'Cryptbloom', "Bloodletter's Curse", 'Terminus'
]);
const QSS_CLEANSE_ITEMS = new Set([
  'Mercurial Scimitar', 'Quicksilver Sash'
]);
const TEAR_STACK_ITEMS = new Set([
  'Muramana', 'Manamune', "Seraph's Embrace", "Archangel's Staff",
  'Fimbulwinter', "Winter's Approach", 'Diadem of Songs', 'Whispering Circlet'
]);
// The engine keeps fully stacked item identities for evidence, passives and swap rules.
// Shop-facing views must point players at the purchasable precursor instead.
const WRF_ITEM_PURCHASE_PATHS = [
  ["Manamune", "Muramana", "mana"],
  ["Archangel's Staff", "Seraph's Embrace", "mana"],
  ["Winter's Approach", "Fimbulwinter", "mana"],
  ["Whispering Circlet", "Diadem of Songs", "mana"],
  ["Spectral Sickle", "Black Mist Scythe", "quest"],
  ["Relic Shield", "Bulwark of the Mountain", "quest"],
  ["Berserker's Greaves", "Gunmetal Greaves", "boots"],
  ["Gluttonous Greaves", "Immortal Treads", "boots"],
  ["Mercury's Treads", "Chainlaced Crushers", "boots"],
  ["Plated Steelcaps", "Armored Advance", "boots"],
  ["Boots of Dynamism", "Armorcrusher Boots", "boots"],
  ["Ionian Boots of Lucidity", "Crimson Lucidity", "boots"],
  ["Boots of Mana", "Spellslinger's Shoes", "boots"]
];
function getWrfItemPurchasePath(itemName) {
  const pair = WRF_ITEM_PURCHASE_PATHS.find(([purchase, upgraded]) => purchase === itemName || upgraded === itemName);
  return pair ? { purchase: pair[0], upgraded: pair[1], kind: pair[2] } : null;
}
function getShopItemName(itemName) {
  return getWrfItemPurchasePath(itemName)?.purchase || itemName;
}
function getShopUpgradeLabel(itemName) {
  const path = getWrfItemPurchasePath(itemName);
  if (!path || itemName !== path.upgraded) return '';
  return path.kind === 'boots' ? 'TIER 3 · 10:00+' : path.kind === 'quest' ? 'QUEST UPGRADE' : 'AUTO UPGRADE';
}
function getShopItemHint(itemName) {
  const path = getWrfItemPurchasePath(itemName);
  if (!path) return '';
  if (path.kind === 'boots') {
    const upgradeCost = ITEMS_BY_NAME[path.upgraded]?.cost - ITEMS_BY_NAME[path.purchase]?.cost;
    return 'Buy ' + path.purchase + '; at 10:00+ buy upgrade to ' + path.upgraded
      + (upgradeCost > 0 ? ' (+' + upgradeCost + 'g).' : '.');
  }
  return 'Buy ' + path.purchase + '; automatically upgrades to ' + path.upgraded
    + (path.kind === 'quest' ? ' on completing Support Quest.' : ' at full Mana Charge.');
}
const SPELLBLADE_ITEMS = new Set([
  'Trinity Force', 'Divine Sunderer', 'Iceborn Gauntlet',
  'Lich Bane', 'Essence Reaver', 'Dusk and Dawn'
]);
const ACTIVE_ITEMS = new Set([
  'Quicksilver Sash', 'Mercurial Scimitar', 'Stridebreaker', 'Goredrinker',
  'Galeforce', "Seeker's Armguard", 'Hextech Rocketbelt', "Zhonya's Hourglass",
  'Locket of the Iron Solari', 'Gargoyle Stoneplate', "Shurelya's Battlesong",
  'Redemption', "Mikael's Blessing"
]);
const IMMOLATE_ITEMS = new Set(['Sunfire Aegis', 'Hollow Radiance']);
const ANNUL_ITEMS = new Set(["Banshee's Veil", 'Edge of Night']);
const WRF_EXCL_GROUP_LABELS = {
  ACTIVE_ITEM: '1 Active item limit',
  LIFELINE: 'Unique Lifeline passive',
  ARMOR_PEN_PCT: 'Unique % Armor Pen',
  MAGIC_PEN_PCT: 'Unique % Magic Pen',
  QSS_CLEANSE: 'Unique Quicksilver',
  TEAR_STACK: 'Unique Tear / Mana Charge',
  SPELLBLADE: 'Unique Spellblade',
  IMMOLATE: 'Unique Immolate',
  ANNUL: 'Unique Spell Shield (Annul)',
  SUPPORT_STARTER: '1 Support starter limit',
  ANTI_HEAL: 'Duplicate Anti-Heal',
  ANTI_SHIELD: 'Duplicate Anti-Shield'
};
function isWrfActiveItem(itemName) {
  if (!itemName) return false;
  if (ACTIVE_ITEMS.has(itemName)) return true;
  const meta = ITEMS_BY_NAME[itemName];
  if (!meta) return false;
  if (meta.active === true || meta.sub === 'Active') return true;
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  if (tags.includes('STASIS')) return true;
  return /\(Active\)|\bActive\s*:/i.test(meta.passive || '');
}
function isWrfAntiHeal(itemName) {
  if (['Mortal Reminder', 'Morellonomicon', 'Thornmail', 'Chempunk Chainsword'].includes(itemName)) return true;
  const meta = ITEMS_BY_NAME[itemName];
  if (!meta) return false;
  if ((meta.tags || []).includes('ANTI_HEAL')) return true;
  const cleanPassive = String(meta.passive || '').replace(/\bno\s+Grievous\s*Wounds/gi, '');
  return /Grievous\s*Wounds/i.test(cleanPassive);
}
function isWrfAntiShield(itemName) {
  if (["Serpent's Fang", "Oceanid's Trident"].includes(itemName)) return true;
  const meta = ITEMS_BY_NAME[itemName];
  return Boolean(meta && ((meta.tags || []).includes('ANTI_SHIELD') || /Shield\s*Reaver|reduces\s+enemy\s+shields/i.test(meta.passive || '')));
}
function getWrfExclusiveGroups(itemName) {
  const grps = new Set();
  if (!itemName) return grps;
  const meta = ITEMS_BY_NAME[itemName];
  const txt = meta ? `${meta.stats || ''} ${meta.passive || ''} ${meta.sub || ''}` : '';
  const tags = Array.isArray(meta?.tags) ? meta.tags : [];
  if (isWrfActiveItem(itemName)) grps.add('ACTIVE_ITEM');
  if (ARMOR_PEN_PCT_ITEMS.has(itemName) || /\+\d+%\s*Armor\s*Pen|\bLast\s*Whisper\b/i.test(txt)) grps.add('ARMOR_PEN_PCT');
  if (MAGIC_PEN_PCT_ITEMS.has(itemName) || /\+\d+%\s*Magic\s*Pen/i.test(txt)) grps.add('MAGIC_PEN_PCT');
  if (LIFELINE_ITEMS.has(itemName) || /\bLifeline\b/i.test(txt)) grps.add('LIFELINE');
  if (QSS_CLEANSE_ITEMS.has(itemName) || /\bQuicksilver\b/i.test(txt)) grps.add('QSS_CLEANSE');
  if (TEAR_STACK_ITEMS.has(itemName) || /\bMana\s*Charge\b|\bAwe:/i.test(txt)) grps.add('TEAR_STACK');
  if (SPELLBLADE_ITEMS.has(itemName) || /\bSpellblade\b/i.test(txt) || tags.includes('SPELLBLADE')) grps.add('SPELLBLADE');
  if (IMMOLATE_ITEMS.has(itemName) || /\bImmolate\b/i.test(txt)) grps.add('IMMOLATE');
  if (ANNUL_ITEMS.has(itemName) || /\bAnnul\b/i.test(txt)) grps.add('ANNUL');
  if (SUPPORT_STARTER_ITEMS.has(itemName) || (tags.includes('SUPPORT') && tags.includes('STARTER')) || /Support\s*Quest/i.test(txt)) grps.add('SUPPORT_STARTER');
  return grps;
}
function findWrfExclusiveConflict(candName, nameList, skipIdx = -1, { includeAntiTags = false } = {}) {
  const candGrps = getWrfExclusiveGroups(candName);
  const candAH = includeAntiTags && isWrfAntiHeal(candName);
  const candAS = includeAntiTags && isWrfAntiShield(candName);
  for (let i = 0; i < nameList.length; i++) {
    if (i === skipIdx) continue;
    const nm = nameList[i];
    if (!nm || nm === candName) continue;
    if (candGrps.size) {
      const otherGrps = getWrfExclusiveGroups(nm);
      for (const g of candGrps) {
        if (otherGrps.has(g)) return { idx: i, group: g, item: nm };
      }
    }
    if (candAH && isWrfAntiHeal(nm)) return { idx: i, group: 'ANTI_HEAL', item: nm };
    if (candAS && isWrfAntiShield(nm)) return { idx: i, group: 'ANTI_SHIELD', item: nm };
  }
  return null;
}
function findWrfExclusiveConflictIdx(candName, nameList) {
  const hit = findWrfExclusiveConflict(candName, nameList);
  return hit ? hit.idx : -1;
}
function sanitizeWrfLiveCore(coreArr, champObj) {
  const blSet = new Set(DB?.blacklist?.items || []);
  const grp = getClassGroup(champObj?.archetype || 'Crit');
  const pools = {
    ENCHANTER: ["Knight's Vow", 'Harmonic Echo', 'Staff of Flowing Waters', 'Ardent Censer', 'Echoes of Helia', 'Diadem of Songs', "Banshee's Veil", 'Frozen Heart'],
    AP: ["Banshee's Veil", 'Infinity Orb', 'Cosmic Drive', 'Riftmaker', 'Stormsurge', 'Horizon Focus'],
    TANK: ["Amaranth's Twinguard", 'Frozen Heart', "Randuin's Omen", 'Kaenic Rookern', 'Force of Nature', "Warmog's Armor"],
    AD_MELEE: ['Guardian Angel', "Death's Dance", 'Black Cleaver', 'Sundered Sky', 'Spear of Shojin', 'Hullbreaker'],
    ADC: ['Guardian Angel', 'Bloodthirster', 'Phantom Dancer', 'Rapid Firecannon', 'Stormrazor', 'Blade of the Ruined King']
  };
  const pool = pools[grp] || pools.ADC;
  const out = (coreArr || []).slice(0, 5);
  const seenNames = new Set();
  const seenGrps = new Set();
  let seenAH = false;
  let seenAS = false;
  for (let i = 0; i < out.length; i++) {
    const nm = out[i];
    const grps = getWrfExclusiveGroups(nm);
    const hasBl = !nm || blSet.has(nm) || !ITEMS_BY_NAME[nm];
    const hasDup = seenNames.has(nm);
    let hasExcl = false;
    for (const g of grps) { if (seenGrps.has(g)) { hasExcl = true; break; } }
    if (!hasExcl && seenAH && isWrfAntiHeal(nm)) hasExcl = true;
    if (!hasExcl && seenAS && isWrfAntiShield(nm)) hasExcl = true;
    if (hasBl || hasDup || hasExcl) {
      const others = out.filter((_, j) => j !== i);
      const rep = pool.find(c =>
        ITEMS_BY_NAME[c] && !blSet.has(c) && !seenNames.has(c) && !others.includes(c)
        && !findWrfExclusiveConflict(c, others, -1, { includeAntiTags: true })
      );
      if (rep) out[i] = rep;
    }
    const finalNm = out[i];
    seenNames.add(finalNm);
    for (const g of getWrfExclusiveGroups(finalNm)) seenGrps.add(g);
    if (isWrfAntiHeal(finalNm)) seenAH = true;
    if (isWrfAntiShield(finalNm)) seenAS = true;
  }
  return out;
}

const HP_STACKER_TANKS = new Set([
  'Dr. Mundo', 'Sion', "Cho'Gath", 'Ornn', 'Volibear', 'Sett',
  'Nasus', 'Shen', 'Maokai', 'Poppy', 'Skarner', 'Swain', 'Urgot',
  'Darius', 'Garen', 'Mordekaiser', 'Nunu & Willump', 'Olaf'
]);
const CC_IMMUNE_CHAMPS = new Set(['Olaf', 'Sivir', 'Morgana', 'Dr. Mundo', 'Milio']);
function hasAnswerableCc(champObj) {
  return lockdownWeight(champObj) > 0;
}
/** The lockdown of several enemies together, a fed one counting twice. */
function sumLockdown(enemies, fedEnemies) {
  return enemies.reduce((n, e) => n + lockdownWeight(e) * (fedEnemies?.has(e.name) ? 2 : 1), 0);
}
const HEAVY_CC_MIN_LOCKDOWN = 3;
/**
 * Whether crowd control decides this match: three of the five can hold you by what their abilities do, or
 * one who can is fed and kills whoever is held. Then boots, rune and spell answer it together, before physical damage: whoever
 * cannot walk away dies with armor too. The limit is our own line.
 */
function isHeavyCcTeam(enemies, draftCtx) {
  const fed = draftCtx?.fedEnemies;
  return Boolean(draftCtx?.manualThreats?.has('cc')) || enemies.some(e => fed?.has(e.name) && lockdownWeight(e) === 1)
    || sumLockdown(enemies, fed) >= HEAVY_CC_MIN_LOCKDOWN;
}
// Not tagged as magic damage dealers, but by their ability texts at least as much magic as physical damage.
const ALSO_MAGIC_DAMAGE = new Set([
  'Alistar', 'Blitzcrank', 'Braum', "Cho'Gath", 'Dr. Mundo', 'Ezreal', 'Hecarim', 'Irelia', 'Janna', 'Jax', 'Jayce',
  "Kai'Sa", 'Karma', 'Leona', 'Lulu', 'Maokai', 'Milio', 'Nami', 'Nasus', 'Nautilus', 'Nunu & Willump', 'Ornn',
  'Rakan', 'Rammus', 'Rell', 'Shen', 'Shyvana', 'Sion', 'Smolder', 'Sona', 'Soraka', 'Thresh', 'Tristana', 'Varus',
  'Warwick', 'Yone', 'Yunara', 'Yuumi', 'Zeri'
]);
/** Deals magic damage worth a magic resist item when this enemy gets fed. */
function dealsMagicDamage(champObj) {
  return (champObj.tags || []).includes('ap') || String(champObj.archetype || '').startsWith('AP')
    || ALSO_MAGIC_DAMAGE.has(champObj.name);
}
// Not tagged as burst, but by their ability texts they jump at a target or open with one heavy combo.
const ALSO_DIVES_OR_BURSTS = new Set([
  'Aatrox', 'Ahri', 'Alistar', 'Amumu', 'Camille', 'Fiddlesticks', 'Fiora', 'Galio', 'Gragas', 'Gwen', 'Jarvan IV', 'Jax',
  'Leona', 'Lissandra', 'Lux', 'Malphite', 'Maokai', 'Nautilus', 'Nilah', 'Olaf', 'Poppy', 'Rakan', 'Rell', 'Renekton',
  'Shen', 'Thresh', 'Urgot', 'Veigar', 'Volibear', 'Warwick', 'Wukong', 'Xin Zhao'
]);
/** Jumps at one target or kills it in one combo, which Bone Plating and Barrier are for. */
function divesOrBursts(champObj) {
  return (champObj.tags || []).includes('burst') || /Assassin/.test(champObj.archetype || '')
    || ALSO_DIVES_OR_BURSTS.has(champObj.name);
}
// Trade from range in the lane without the tag.
const ALSO_HARASSES = new Set([
  'Gnar', 'Janna', 'Jinx', 'Kayle', 'Lulu', 'Nami', 'Rumble', 'Sona', 'Soraka', 'Swain', 'Vayne', 'Vladimir', 'Yuumi', 'Zilean'
]);
/** Wears a target down from range, which Second Wind is for. */
function harassesFromRange(champObj) {
  return (champObj.tags || []).includes('poke') || champObj.archetype === 'AP Mage' || ALSO_HARASSES.has(champObj.name);
}
const AD_THREAT_ARCHETYPES = new Set([
  'Crit', 'On-Hit', 'Caster', 'AD Bruiser', 'AD Assassin'
]);
// Tanks by the damage most of their ability texts deal. Their class says nothing about it.
const PHYSICAL_TANKS = new Set(['Poppy', "K'Sante", 'Skarner', 'Sion']);
// Physical attacks with mostly magic damage from the abilities or on every hit: half an enemy for each.
// Irelia and Yone are not here: their attacks and main ability deal mostly physical damage.
const MIXED_DAMAGE = new Set(['Jax', "Kai'Sa", "Kog'Maw", 'Shyvana', 'Varus', 'Volibear', 'Warwick']);
const SUPPORT_ARCHETYPES = new Set(['Enchanter', 'Engage Support']);
/**
 * How much physical and magic damage this enemy adds to the team. Tanks and support champions count by
 * their ability texts, but not as the support, who has little gold for damage, unless fed.
 */
function damageWeights(champObj, { isSupport = false, isFed = false } = {}) {
  if (MIXED_DAMAGE.has(champObj.name)) return { physical: 0.5, magic: 0.5 };
  if (AD_THREAT_ARCHETYPES.has(champObj.archetype)) return { physical: 1, magic: 0 };
  if ((champObj.tags || []).includes('ap') || String(champObj.archetype || '').startsWith('AP')) return { physical: 0, magic: 1 };
  if (isSupport && !isFed) return { physical: 0, magic: 0 };
  if (PHYSICAL_TANKS.has(champObj.name)) return { physical: 1, magic: 0 };
  return { physical: 0, magic: dealsMagicDamage(champObj) ? 1 : 0 };
}
const HIGH_AS_ONHIT_NAMES = new Set([
  'Kayle', 'Irelia', 'Jax', 'Warwick', 'Gwen',
  'Yasuo', 'Yone', 'Tryndamere', 'Jinx', 'Ashe',
  'Twitch', 'Tristana', 'Yunara', 'Viego'
]);

function isCritItemName(itemName) {
  const meta = ITEMS_BY_NAME[itemName];
  if (!meta) return false;
  if (Array.isArray(meta.tags) && meta.tags.includes('Crit')) return true;
  return /\+\d+%\s*Crit\b/i.test(meta.stats || '');
}

function isCritEnemyChamp(champObj) {
  if (!champObj) return false;
  if (champObj.archetype === 'Crit') return true;
  if (champObj.archetype === 'On-Hit') return false;
  const core = champObj.build?.core || [];
  let critCnt = 0;
  for (const it of core) {
    if (isCritItemName(it)) critCnt++;
  }
  return critCnt >= 2;
}

function isOnHitOrHighAsEnemy(champObj) {
  if (!champObj) return false;
  return champObj.archetype === 'On-Hit' || HIGH_AS_ONHIT_NAMES.has(champObj.name);
}


function inventoryItem(name) {
  const canonical=getShopItemName(name), m=ITEMS_BY_NAME[canonical];
  return m && m.category!=='Boots' && m.cost>0 && !(DB?.blacklist?.items||[]).includes(canonical) ? canonical : null;
}
function purchasePlan(planned, entered) {
  const valid=xs=>[...new Set((xs||[]).map(inventoryItem).filter(Boolean))];
  const owned=valid(Array.isArray(entered)?entered:[]).slice(0,5), desired=valid(planned);
  const remaining=desired.filter(n=>!owned.includes(n)), free=Math.max(0,5-owned.length);
  const blocked=remaining.filter(n=>findWrfExclusiveConflict(n,owned,-1,{includeAntiTags:true}));
  const compatible=remaining.filter(n=>!blocked.includes(n));
  return {owned,desired,free,blocked,offPlan:owned.filter(n=>!desired.includes(n)),next:free?compatible[0]||null:null};
}
function draftInventoryKey(hero,lane,enemies) {
  return hero && enemies.filter(Boolean).length===5 ? `${hero}|${lane}|${enemies.filter(Boolean).map(e=>typeof e==='string'?e:e.name).sort().join()}` : '';
}
function trackedInventory(record,key,now=Date.now()) {
  return key && record?.key===key && now-record.t>=0 && now-record.t<40*60*1000 && Array.isArray(record.owned) ? record.owned : [];
}
