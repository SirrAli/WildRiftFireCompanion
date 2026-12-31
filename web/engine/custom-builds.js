const CUSTOM_SLOT_IDS = ['1', '2', '3'];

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
  if (v === '1' || v === '2' || v === '3') return v;
  if (v === 'custom') return '1';
  return 'base';
}

// Only pass usable data to previews. Leave the original records in storage so a
// temporarily unavailable synced item can come back on a later database refresh.
function getCustomSlotsFor(champName, lane) {
  const key = getCustomBuildKey(champName, lane);
  const slots = normalizeCustomEntry(state.customBuilds[key]).slots;
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const names = (list, count) => Array.isArray(list) && list.length === count && list.every(text);
  const known = n => text(n) && Object.prototype.hasOwnProperty.call(ITEMS_BY_NAME, n);
  const usable = {};
  for (const [id, raw] of Object.entries(slots)) {
    if (!raw.core.every(known) || new Set(raw.core).size !== 5) continue;
    const slot = {...raw, name: text(raw.name) ? raw.name.trim() : 'Custom ' + id};
    for (const field of ['bootT2','bootT3']) if (!known(raw[field])) delete slot[field];
    if (!text(raw.skillOrder)) delete slot.skillOrder;
    if (!names(raw.spells, 2)) delete slot.spells;
    const runes = raw.runes;
    if (runes && !(text(runes.keystone) && names(runes.primary, 3) && text(runes.secondary))) delete slot.runes;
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

function getActiveLoadoutMode(champName, lane) {
  const key = getCustomBuildKey(champName, lane);
  const slots = getCustomSlotsFor(champName, lane);
  const rawMode = state.loadoutModes[key];
  const mode = rawMode == null ? 'base' : normalizeLoadoutModeVal(rawMode);
  if (mode !== 'base' && slots[mode]) return mode;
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
