const CUSTOM_SLOT_IDS = ['1', '2', '3'];
const ON_HIT_CORE = Object.freeze(['Kraken Slayer', 'Blade of the Ruined King', "Guinsoo's Rageblade", 'Terminus']);
const ON_HIT_FLEX = "Wit's End";
const ON_HIT_ANTI_HEAL = 'Chempunk Chainsword';
const ON_HIT_LEGEND = 'Legend: Alacrity';
const ON_HIT_BOOTS = Object.freeze({bootT2:"Berserker's Greaves",bootT3:'Gunmetal Greaves'});
function validBootPair(t2,t3) {
  return [t2,t3].every(n=>ITEMS_BY_NAME[n]?.category==='Boots'&&!DB?.blacklist?.items?.includes(n));
}

// Preserve the champion's rune tree, keystone and other slots. A non-Precision
// primary page must carry Alacrity as its one valid secondary rune.
function getOnHitRunePage(runes) {
  const primary = runes.primary.slice();
  const meta = RUNE_ICON_MAP[ON_HIT_LEGEND];
  if (RUNE_ICON_MAP[primary[0]]?.tree === meta.tree) {
    primary[meta.slot] = ON_HIT_LEGEND;
    return {...runes, primary};
  }
  return {...runes, primary, secondary:ON_HIT_LEGEND};
}

// One shared legality rule for automatic counters, spares and manual swaps.
function validOnHitFlex(name) {
  return !ON_HIT_CORE.includes(name) && !SUPPORT_STARTER_ITEMS.has(name)
    && (!isWrfAntiHeal(name) || name === ON_HIT_ANTI_HEAL)
    && validCustomCore([...ON_HIT_CORE, name]);
}
function canUseOnHitLane(champ, lane) {
  // Kindred's Jungle On-Hit is a deliberate opt-in preset, independent of ADC personalization.
  return Boolean(champ?.lanes?.includes(lane)
    && (canPersonalizeLane(champ, lane) || (champ.name === 'Kindred' && lane === 'Jungle'))
    && validOnHitFlex(ON_HIT_FLEX) && RUNE_ICON_MAP[ON_HIT_LEGEND]?.tree === 'Precision'
    && RUNE_ICON_MAP[ON_HIT_LEGEND]?.slot === 2 && !DB?.blacklist?.runes?.includes(ON_HIT_LEGEND));
}

function isValidBuildRecord(obj) {
  return Boolean(obj && typeof obj === 'object' && Array.isArray(obj.core) && obj.core.length === 5);
}

function normalizeCustomEntry(raw) {
  if (!raw || typeof raw !== 'object') return { slots: {} };
  if (raw.slots && typeof raw.slots === 'object' && !Array.isArray(raw.slots)) {
    const clean = {};
    CUSTOM_SLOT_IDS.forEach(sid => {
      if (isValidBuildRecord(raw.slots[sid])) {
        clean[sid] = { name: `Custom ${sid}`, ...raw.slots[sid] };
      }
    });
    return { slots: clean };
  }
  // Seamless migration from legacy single custom build into Slot #1
  if (isValidBuildRecord(raw)) {
    return { slots: { '1': { name: 'Custom 1', ...raw } } };
  }
  return { slots: {} };
}

function normalizeAllCustomBuilds(mapObj) {
  const out = {};
  if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) return out;
  Object.entries(mapObj).forEach(([k, v]) => {
    const mk = migrateWrfLaneKeyName(k);
    const normEntry = normalizeCustomEntry(v);
    if (Object.keys(normEntry.slots).length > 0) {
      if (out[mk]) {
        out[mk] = { slots: { ...normEntry.slots, ...out[mk].slots } };
      } else {
        out[mk] = normEntry;
      }
    }
  });
  return out;
}

function normalizeLoadoutModeVal(v) {
  if (v === 'onhit' || v === 'personalized' || v === '1' || v === '2' || v === '3') return v;
  if (v === 'custom') return '1';
  return 'base';
}

// Only pass usable data to previews. Leave the original records in storage so a
// temporarily unavailable synced item can come back on a later database refresh.
function validCustomCore(core) {
  return Array.isArray(core) && core.length === 5 && new Set(core).size === 5
    && core.every((n,i) => typeof n === 'string' && Object.hasOwn(ITEMS_BY_NAME,n) &&
      ITEMS_BY_NAME[n]?.category !== 'Boots' && !DB?.blacklist?.items?.includes(n) &&
      !findWrfExclusiveConflict(n, core, i, {includeAntiTags:true}));
}
function validCustomRunes(runes) {
  const meta = n => typeof n === 'string' && Object.hasOwn(RUNE_ICON_MAP,n) ? RUNE_ICON_MAP[n] : null;
  return Boolean(runes && meta(runes.keystone)?.slot === -1 && Array.isArray(runes.primary)
    && runes.primary.length === 3 && runes.primary.every((n,i) => meta(n)?.slot === i && meta(n)?.tree === meta(runes.primary[0])?.tree)
    && meta(runes.secondary)?.slot >= 0 && meta(runes.secondary)?.tree !== meta(runes.primary[0])?.tree
    && [runes.keystone,...runes.primary,runes.secondary].every(n => !DB?.blacklist?.runes?.includes(n)));
}
function getCustomSlotsFor(champName, lane) {
  const key = getCustomBuildKey(champName, lane);
  const slots = normalizeCustomEntry(state.customBuilds[key]).slots;
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const names = (list, count) => Array.isArray(list) && list.length === count && list.every(text);
  const known = n => text(n) && Object.prototype.hasOwnProperty.call(ITEMS_BY_NAME, n);
  const usable = {};
  for (const [id, raw] of Object.entries(slots)) {
    if (!validCustomCore(raw.core)) continue;
    const slot = {...raw, name: text(raw.name) ? raw.name.trim() : 'Custom ' + id};
    for (const field of ['bootT2','bootT3']) if (!known(raw[field]) || ITEMS_BY_NAME[raw[field]].category !== 'Boots') delete slot[field];
    if (!text(raw.skillOrder) || !/^[QWE] > [QWE] > [QWE]$/.test(raw.skillOrder) || new Set(raw.skillOrder.split(' > ')).size !== 3) delete slot.skillOrder;
    if (!names(raw.spells, 2) || new Set(raw.spells).size !== 2 || !raw.spells.every(n => DB?.spells?.some(sp => sp.name === n))) delete slot.spells;
    const runes = raw.runes;
    if (!validCustomRunes(runes)) delete slot.runes;
    usable[id] = slot;
  }
  return usable;
}

function getCustomBuildSlot(champObj, lane, slotId) {
  if (!champObj || !CUSTOM_SLOT_IDS.includes(String(slotId))) return null;
  const targetLane = lane || (champObj.lanes && champObj.lanes[0]) || 'primary';
  const slots = getCustomSlotsFor(champObj.name, targetLane);
  return slots[String(slotId)] || null;
}

// A saved choice is independent of the shared preference weights. The old
// global flag is only the inherited default for champions without a choice.
function getActiveLoadoutMode(champName, lane, profile = state.adcPlaystyle, requested = '') {
  const key = getCustomBuildKey(champName, lane);
  const raw = requested || state.loadoutModes[key];
  const mode = raw == null ? (normalizeAdcPlaystyle(profile).enabled && lane === 'Dragon' ? 'personalized' : 'base')
    : normalizeLoadoutModeVal(raw);
  if (mode === 'onhit') return canUseOnHitLane(CHAMPS_BY_NAME[champName], lane) ? mode : 'base';
  if (mode === 'personalized') return lane === 'Dragon' ? mode : 'base';
  if (CUSTOM_SLOT_IDS.includes(mode) && getCustomSlotsFor(champName, lane)[mode]) return mode;
  return 'base';
}

function countAllCustomBuildSlots() {
  let total = 0;
  Object.values(state.customBuilds || {}).forEach(entry => {
    total += Object.keys(normalizeCustomEntry(entry).slots).length;
  });
  return total;
}

function getCustomBuildKey(champName, lane) {
  return `${champName}|${lane || 'primary'}`;
}

function getCustomBuild(champObj, lane, slotId = null) {
  if (!champObj) return null;
  const targetLane = lane || (champObj.lanes && champObj.lanes[0]) || 'primary';
  const slots = getCustomSlotsFor(champObj.name, targetLane);
  if (slotId && CUSTOM_SLOT_IDS.includes(String(slotId))) {
    return slots[String(slotId)] || null;
  }
  const activeMode = getActiveLoadoutMode(champObj.name, targetLane);
  if (activeMode !== 'base' && slots[activeMode]) return slots[activeMode];
  return slots['1'] || slots['2'] || slots['3'] || null;
}

function hasAnyCustomSlotForLane(champObj, lane) {
  if (!champObj) return false;
  const targetLane = lane || (champObj.lanes && champObj.lanes[0]) || 'primary';
  return Object.keys(getCustomSlotsFor(champObj.name, targetLane)).length > 0;
}

function hasAnyCustomBuild(champObj) {
  if (!champObj) return false;
  const prefix = `${champObj.name}|`;
  return Object.entries(state.customBuilds || {}).some(([k, v]) => k.startsWith(prefix) && Object.keys(normalizeCustomEntry(v).slots).length > 0);
}

function computeCustomSustainSummary(bObj) {
  if (!bObj) return 'Custom Patch 7.3h Setup';
  const items = bObj.core || [];
  const rn = bObj.runes || {};
  const allRunes = [rn.keystone, ...(rn.primary || []), rn.secondary].filter(Boolean);
  const sParts = [];
  if (items.includes('Bloodthirster')) sParts.push('Bloodthirster (+15% LS)');
  if (items.includes('Blade of the Ruined King')) sParts.push('BotRK (+12% LS)');
  if (items.includes('Mercurial Scimitar')) sParts.push('Mercurial Scimitar (+10% LS + Cleanse)');
  if (items.includes('Sundered Sky')) sParts.push('Sundered Sky Heal');
  if (items.includes("Warmog's Armor")) sParts.push("Warmog's Regen");
  if (items.includes('Diadem of Songs')) sParts.push('Diadem Aura');
  if (items.includes('Rod of Ages')) sParts.push('Rod of Ages Eternity');
  if (items.includes('Riftmaker')) sParts.push('Riftmaker Omnivamp');
  if (items.includes('Maw of Malmortius')) sParts.push('Maw Lifeline (+10% Omni)');
  if (items.includes('Immortal Shieldbow')) sParts.push('Shieldbow Lifeline');
  if (items.includes('Guardian Angel')) sParts.push('Guardian Angel Revive');
  if (items.includes("Zhonya's Hourglass")) sParts.push("Zhonya's Stasis");
  if (items.includes("Banshee's Veil")) sParts.push("Banshee's Spell Shield");
  if (items.includes("Sterak's Gage")) sParts.push("Sterak's (+20% Tenacity)");
  if (items.includes('Edge of Night')) sParts.push('Edge of Night (Spell Shield)');
  if (bObj.bootT3 === 'Immortal Treads') sParts.push('Immortal Treads (5–10% Omni)');
  else if (bObj.bootT3 === 'Gunmetal Greaves') sParts.push('Gunmetal Greaves (+5% LS)');
  else if (bObj.bootT3 === 'Chainlaced Crushers') sParts.push('Chainlaced Crushers (30% Tenacity)');
  else if (bObj.bootT3 === 'Armored Advance') sParts.push('Armored Advance (-10% AA)');
  if (allRunes.includes('Legend: Bloodline')) sParts.push('Legend: Bloodline (1–7% Omni)');
  if (allRunes.includes('Legend: Alacrity')) sParts.push('Legend: Alacrity (+3–18% AS)');
  if (allRunes.includes('Conqueror')) sParts.push('Conqueror');
  if (allRunes.includes('Fleet Footwork')) sParts.push('Fleet Footwork');
  if (allRunes.includes('Second Wind')) sParts.push('Second Wind Regen');
  if (allRunes.includes('Perseverance')) sParts.push('Perseverance (+10% Tenacity)');
  return sParts.length ? sParts.join(' + ') : `Custom ${DB ? DB.patch : '7.3h'} Setup`;
}
