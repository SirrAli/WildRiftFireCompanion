// =======================================================================
// 7. TAB 2: iTERO 5-LANE DRAFT & COUNTER ANALYZER
// =======================================================================
const SUSTAIN_CORE_ITEMS = new Set([
  'Blade of the Ruined King', 'Bloodthirster', 'Sundered Sky', 'Riftmaker',
  'Divine Sunderer', 'Redemption', 'Harmonic Echo', 'Goredrinker', 'Diadem of Songs'
]);
// Their basic abilities or passive heal a lot, as the ability texts say, though the tag is missing.
const KIT_HEALERS = new Set(['Fiddlesticks', 'Kayle', 'Master Yi', 'Nidalee', 'Viego']);

/** Heals by kit, or through lifesteal and healing items in the champion's usual build. */
function healsInFights(champObj) {
  return (champObj.tags || []).includes('healing')
    || KIT_HEALERS.has(champObj.name)
    || champObj.archetype === 'Enchanter'
    || (champObj.build?.core || []).some(it => SUSTAIN_CORE_ITEMS.has(it));
}

const SHIELD_CORE_ITEMS = new Set([
  'Bloodthirster', 'Eclipse', 'Gargoyle Stoneplate', 'Immortal Shieldbow',
  "Sterak's Gage", "Seraph's Embrace", 'Fimbulwinter',
  'Locket of the Iron Solari', 'Maw of Malmortius', 'Kaenic Rookern'
]);
/** Shields by kit, or through an item in the champion's usual build. */
function shieldsInFights(champObj) {
  return (champObj.tags || []).includes('shields')
    || (champObj.build?.core || []).some(it => SHIELD_CORE_ITEMS.has(it));
}

function getCombinedThreats() {
  const set = new Set(state.manualThreats);
  const counts = { healing: 0, shields: 0, tanks: 0, burst: 0, cc: 0, ap: 0, poke: 0 };
  const enemies = state.enemies.filter(Boolean);
  enemies.forEach(e => (e.tags || []).forEach(t => { if (counts[t] !== undefined) counts[t]++; }));
  const strongHealers = new Set(['Soraka', 'Yuumi', 'Dr. Mundo', 'Aatrox', 'Vladimir', 'Warwick', 'Sylas', 'Sona', 'Nami', 'Swain', 'Olaf', 'Milio', "Rek'Sai", 'Gwen', 'Fiora', 'Maokai']);
  const enemyEnchanterCount = enemies.filter(e => e.archetype === 'Enchanter').length;
  if (
    counts.healing >= 2
    || enemies.some(e => strongHealers.has(e.name))
    || (counts.healing >= 1 && enemyEnchanterCount >= 1)
    || enemies.filter(healsInFights).length >= 3
  ) {
    set.add('healing');
  }
  const HEAVY_SHIELD_ITEMS = new Set([
    'Eclipse', 'Gargoyle Stoneplate', 'Immortal Shieldbow',
    "Sterak's Gage", "Seraph's Embrace", 'Fimbulwinter',
    'Locket of the Iron Solari', 'Maw of Malmortius', 'Kaenic Rookern'
  ]);
  const enemyItemShieldCount = enemies.filter(e => (e.build?.core || []).some(it => SHIELD_CORE_ITEMS.has(it))).length;
  const enemyDistinctShieldCount = enemies.filter(shieldsInFights).length;
  if (
    counts.shields >= 2
    || (counts.shields >= 1 && enemyDistinctShieldCount >= 3)
    || enemyItemShieldCount >= 3
  ) {
    set.add('shields');
  }
  if (counts.tanks >= 2) set.add('tanks');
  // By the tags, or by what the abilities of three of them do.
  if (counts.burst >= 2 || enemies.filter(divesOrBursts).length >= 3) set.add('burst');
  // Almost half of all champions have some crowd control, so two of them is an ordinary team.
  if (isHeavyCcTeam(enemies, state)) set.add('cc');
  if (counts.ap >= 2) set.add('ap');
  if (counts.poke >= 2) set.add('poke');
  const critEnemyCount = enemies.filter(isCritEnemyChamp).length;
  if (critEnemyCount >= 2) set.add('crit');
  // Mid-game 🔥 Fed Enemy Overrides: any Fed carry immediately elevates their counter threat!
  enemies.forEach(e => {
    if (!state.fedEnemies.has(e.name)) return;
    const tags = e.tags || [];
    const isAp = tags.includes('ap') || e.archetype === 'AP Mage' || e.archetype === 'AP Assassin' || e.archetype === 'AP Bruiser';
    if (isAp) set.add('ap');
    if (isCritEnemyChamp(e)) set.add('crit');
    if (tags.includes('burst') || e.archetype === 'AD Assassin' || e.archetype === 'AP Assassin') set.add('burst');
    if (tags.includes('healing') || strongHealers.has(e.name)) set.add('healing');
    if (tags.includes('shields') || (e.build?.core || []).some(it => HEAVY_SHIELD_ITEMS.has(it))) set.add('shields');
    if (tags.includes('tanks')) set.add('tanks');
    if (lockdownWeight(e) === 1) set.add('cc');
  });
  return set;
}
