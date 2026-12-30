// Disable modeled passives when a patch or item description changes.
const LAB_PATCH = '7.3i';
const LAB_RULES = {
  "Infinity Edge": [
    "edge",
    "Infinity: Increases base Critical Strike damage from 200% to 230%."
  ],
  "Blade of the Ruined King": [
    "blade",
    "Ruined Strike (Buffed 7.3h): On-Hit 9% (Melee) / 7% (Ranged) target current HP physical dmg. Drain: 3 hits slow by 30% for 1.5s (30s CD)."
  ],
  "Guinsoo's Rageblade": [
    "rage",
    "Wrath: +30 magic dmg On-Hit. Seething Strike: +8% AS up to 4 stacks (+32%); at max stacks every 3rd attack triggers On-Hit twice (keeps Crit)."
  ],
  "Terminus": [
    "terminus",
    "Shadow: +30 magic dmg On-Hit. Juxtaposition: Alternates Light (+5–8 Armor/MR) & Dark (+10% Armor/Magic Pen), up to 3 stacks each (30% Dual Pen)."
  ]
};
const LAB_PRESETS = [
  ['Crit', ['Infinity Edge','Stormrazor',"Lord Dominik's Regard"]],
  ['On-Hit', ['Blade of the Ruined King',"Guinsoo's Rageblade",'Terminus']],
  ['Hybrid', ['Blade of the Ruined King','Infinity Edge','Stormrazor']]
];

function labEquipment(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 5) return null;
  const items = [], seen = [], effects = {};
  let changed = false;
  const patchOK = DB.patch === LAB_PATCH && DB.itemsPatch === LAB_PATCH;
  for (const key of ids) {
    const id = getShopItemName(key), it = ITEMS_BY_NAME[id];
    if (!it?.cost || seen.includes(id) || findWrfExclusiveConflict(id,seen)
      || SUPPORT_STARTER_ITEMS.has(id) || it.category === 'Boots') return null;
    seen.push(id);
    const parts = String(it.stats).split('•').map(s=>s.trim().replace(/\s*\([^)]*\)$/,''));
    const stat = suffix => {
      const part = parts.find(s=>s.replace(/^\+?[\d.]+/,'') === suffix);
      return part ? parseFloat(part) : 0;
    };
    items.push({name:id,cost:it.cost,ad:stat(' AD'),as:stat('% AS'),crit:stat('% Crit'),
      pen:stat('% Armor Pen'),flat:stat(' Armor Pen'),magicPen:stat('% Magic Pen'),
      def:stat(' Armor'),res:stat(' MR'),hp:stat(' HP')});
    const rule = LAB_RULES[id];
    if (rule && rule[1]!==it.passive) changed = true;
    if (patchOK && rule && rule[1]===it.passive) effects[rule[0]] = true;
  }
  return {items,effects,patchOK,changed};
}

function labPaths(res) {
  const clean = rows => (rows||[]).map(v=>getShopItemName(v?.item || v))
    .filter(n=>n && !SUPPORT_STARTER_ITEMS.has(n) && ITEMS_BY_NAME[n]?.category!=='Boots');
  return [['Draft',clean(res.items)],['Selected core',clean(res.activeBuildObj?.core)],...LAB_PRESETS];
}
// A deterministic single-target training model. Never feeds the draft ranking.
const LAB_FIELDS = [
  ['target','Target HP',5000,1,100000], ['armor','Target armor',150,0,1000],
  ['mr','Target magic def.',80,0,1000], ['seconds','Window (s)',6,1,30],
  ['ad','Attack',120,1,3000], ['speed','Attacks/s',1,0.1,5],
  ['ratio','AS gain / +100%',0.7,0.1,5], ['cap','Speed cap',3,1,5],
  ['crit','Base crit %',0,0,100], ['mult','Crit damage %',200,100,400],
  ['hp','Own HP',2500,1,100000], ['def','Own armor',70,0,1000],
  ['res','Own magic def.',50,0,1000], ['k','Defense scale',100,1,1000]
];

function labInputs(raw = {}) {
  const p = {};
  for (const [key,,def,min,max] of LAB_FIELDS) {
    const v = raw[key] === '' || raw[key] == null ? def : Number(raw[key]);
    p[key] = Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def;
  }
  return p;
}

function labSimulate(ids, raw = {}) {
  const p = labInputs(raw);
  const build = labEquipment(ids);
  if (!build) return null;
  const {items, effects, patchOK} = build;
  const sum = key => items.reduce((n,it) => n + (Number.isFinite(it[key]) ? it[key] : 0), 0);
  const attack = p.ad + sum('ad');
  const critPoints = p.crit + sum('crit');
  const chance = effects.staff ? 0 : Math.min(1,critPoints / 100);
  const critFactor = (p.mult + (effects.edge || effects.fury ? 30 : 0)) / 100;
  const expected = attack * (1 + chance * (critFactor - 1));
  const pure = effects.fury ? attack * critFactor * chance * 0.12 : 0;
  const shred = effects.blade ? (raw.melee ? 0.09 : 0.07) : effects.sword ? 0.08 : 0;
  const pen = effects.roar ? 30 + Math.min(30,p.armor * 0.1) : effects.gun ? 30 : sum('pen');
  const scale = defense => p.k / (p.k + Math.max(0,defense));
  let hp = p.target, t = 0, hits = 0;
  while (hits < 150 && hp > 0) {
    const staffProc = effects.staff && hits % 3 === 2;
    const rageProc = effects.rage && hits >= 4 && (hits - 4) % 3 === 2;
    const bonus = sum('as') + (effects.staff ? critPoints : 0) + (staffProc ? 80 : 0)
      + (effects.scythe ? Math.min(5,hits)*6 : 0) + (effects.rage ? Math.min(4,hits)*8 : 0);
    const aps = Math.min(staffProc ? 5 : p.cap, p.speed + bonus * p.ratio / 100);
    const next = t + 1 / aps;
    if (next > p.seconds + 1e-9) break;
    t = next;
    // Start on light. Each prior pair grants one stack of dual penetration.
    const dual = effects.terminus ? Math.min(3,Math.floor(hits/2))*10 : 0;
    const physical = scale(p.armor * (1 - (pen + dual)/100) - sum('flat'));
    const magic = scale(p.mr * (1 - (sum('magicPen') + dual)/100));
    const repeats = staffProc ? 3 : rageProc ? 2 : 1;
    for (let i=0; i<repeats && hp>0; i++) {
      const onHit = hp * shred + (effects.scythe ? 80 : 0);
      const magicHit = (effects.terminus ? 30 : 0) + (effects.rage ? 30 : 0);
      hp -= (i===0 ? expected * physical + pure : 0) + onHit * physical + magicHit * magic;
    }
    hits++;
  }
  const damage = p.target - Math.max(0,hp);
  const ownHp = p.hp + sum('hp');
  const kill = hp <= 0 ? t : null;
  return {names:items.map(i=>i.name), cost:sum('cost'), patchOK, stale:!patchOK || build.changed, effects:Object.keys(effects),
    hits, damage, kill, dps:damage/(kill || p.seconds), left:Math.max(0,hp), chance,
    physicalEhp:ownHp/scale(p.def + sum('def')), magicEhp:ownHp/scale(p.res + sum('res'))};
}
