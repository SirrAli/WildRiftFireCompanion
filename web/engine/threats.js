// =======================================================================
// 7. TAB 2: iTERO 5-LANE DRAFT & COUNTER ANALYZER
// =======================================================================
function getCombinedThreats() {
  const set = new Set(state.manualThreats);
  const counts = { healing: 0, shields: 0, tanks: 0, burst: 0, cc: 0, ap: 0, poke: 0 };
  const enemies = state.enemies.filter(Boolean);
  enemies.forEach(e => (e.tags || []).forEach(t => { if (counts[t] !== undefined) counts[t]++; }));
  const strongHealers = new Set(['Soraka', 'Yuumi', 'Dr. Mundo', 'Aatrox', 'Vladimir', 'Warwick', 'Sylas', 'Sona', 'Nami', 'Swain', 'Olaf', 'Milio', "Rek'Sai", 'Gwen', 'Fiora', 'Maokai']);
  const SUSTAIN_CORE_ITEMS = new Set([
    'Blade of the Ruined King', 'Bloodthirster', 'Sundered Sky', 'Riftmaker',
    'Divine Sunderer', 'Redemption', 'Harmonic Echo', 'Goredrinker', 'Diadem of Songs'
  ]);
  const enemyEnchanterCount = enemies.filter(e => e.archetype === 'Enchanter').length;
  const enemyItemSustainCount = enemies.filter(e => (e.build?.core || []).some(it => SUSTAIN_CORE_ITEMS.has(it))).length;
  const enemyDistinctSustainCount = enemies.filter(e =>
    (e.tags || []).includes('healing')
    || e.archetype === 'Enchanter'
    || (e.build?.core || []).some(it => SUSTAIN_CORE_ITEMS.has(it))
  ).length;
  if (
    counts.healing >= 2
    || enemies.some(e => strongHealers.has(e.name))
    || (counts.healing >= 1 && (enemyEnchanterCount >= 1 || enemyDistinctSustainCount >= 3))
    || enemyItemSustainCount >= 4
  ) {
    set.add('healing');
  }
  const SHIELD_CORE_ITEMS = new Set([
    'Bloodthirster', 'Eclipse', 'Gargoyle Stoneplate', 'Immortal Shieldbow',
    "Sterak's Gage", "Seraph's Embrace", 'Fimbulwinter',
    'Locket of the Iron Solari', 'Maw of Malmortius', 'Kaenic Rookern'
  ]);
  const HEAVY_SHIELD_ITEMS = new Set([
    'Eclipse', 'Gargoyle Stoneplate', 'Immortal Shieldbow',
    "Sterak's Gage", "Seraph's Embrace", 'Fimbulwinter',
    'Locket of the Iron Solari', 'Maw of Malmortius', 'Kaenic Rookern'
  ]);
  const enemyItemShieldCount = enemies.filter(e => (e.build?.core || []).some(it => SHIELD_CORE_ITEMS.has(it))).length;
  const enemyDistinctShieldCount = enemies.filter(e =>
    (e.tags || []).includes('shields')
    || (e.build?.core || []).some(it => SHIELD_CORE_ITEMS.has(it))
  ).length;
  if (
    counts.shields >= 2
    || (counts.shields >= 1 && enemyDistinctShieldCount >= 3)
    || enemyItemShieldCount >= 3
  ) {
    set.add('shields');
  }
  if (counts.tanks >= 2) set.add('tanks');
  if (counts.burst >= 2) set.add('burst');
  if (counts.cc >= 2 || enemies.some(e => HEAVY_LOCKDOWN_CC.has(e.name))) set.add('cc');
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
    if (tags.includes('cc') || HEAVY_LOCKDOWN_CC.has(e.name)) set.add('cc');
  });
  return set;
}
