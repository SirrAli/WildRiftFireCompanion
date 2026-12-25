function getInitials(name) {
  return String(name || 'WR').split(/[\s']+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'WR';
}

function getDdVer() { return (DB && DB.ddragonPrimary) || '16.23.1'; }
function getLegacyVer() { return (DB && DB.ddragonLegacy) || '13.24.1'; }

function getItemUrls(itemName) {
  const it = ITEMS_BY_NAME[itemName];
  if (!it || !it.icon) return { primary: '', fallback: '' };
  if (it.icon.source === 'local') {
    return { primary: `icons/${it.icon.file}`, fallback: it.icon.remoteUrl || '' };
  }
  if (it.icon.source === 'remote' && it.icon.url) {
    return { primary: it.icon.url, fallback: '' };
  }
  const ver = it.icon.ver || getDdVer();
  const primary = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/item/${it.icon.id}.png`;
  let fallback = '';
  if (it.icon.fallback_id) {
    const fbVer = it.icon.ver ? getDdVer() : (it.icon.fallback_id.length === 4 ? getLegacyVer() : getDdVer());
    fallback = `https://ddragon.leagueoflegends.com/cdn/${fbVer}/img/item/${it.icon.fallback_id}.png`;
  } else if (ver !== getLegacyVer()) {
    fallback = `https://ddragon.leagueoflegends.com/cdn/${getLegacyVer()}/img/item/${it.icon.id}.png`;
  }
  return { primary, fallback };
}

function getChampUrls(champObj) {
  if (!champObj) return { primary: '', fallback: '' };
  const ddPrimary = (!DD_UNAVAILABLE_CHAMPS.has(champObj.name) && champObj.ddragonId)
    ? `https://ddragon.leagueoflegends.com/cdn/${getDdVer()}/img/champion/${champObj.ddragonId}.png`
    : '';
  if (champObj.localIcon) {
    return { primary: `icons/${champObj.localIcon}`, fallback: champObj.remoteIcon || ddPrimary };
  }
  if (champObj.remoteIcon) {
    return { primary: champObj.remoteIcon, fallback: ddPrimary };
  }
  const fallback = champObj.ddragonId
    ? `https://ddragon.leagueoflegends.com/cdn/${getLegacyVer()}/img/champion/${champObj.ddragonId}.png`
    : '';
  return { primary: ddPrimary, fallback };
}

function renderItemImg(itemName, extraClass = 'w-full h-full object-cover') {
  const { primary, fallback } = getItemUrls(itemName);
  if (!primary) {
    return `<div class="hex-emblem" title="${escapeHtml(itemName)}"><span class="hex-emblem-initials">${escapeHtml(getInitials(itemName))}</span><span class="hex-emblem-wr">WR</span></div>`;
  }
  return `<img src="${escapeHtml(primary)}" ${fallback ? `data-fallback="${escapeHtml(fallback)}"` : ''} alt="${escapeHtml(itemName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(itemName))}" class="${extraClass}" />`;
}

function renderChampImg(champObj, extraClass = 'w-full h-full object-cover') {
  const { primary, fallback } = getChampUrls(champObj);
  const name = champObj ? champObj.name : 'WR';
  if (!primary) {
    return `<div class="hex-emblem" title="${escapeHtml(name)}"><span class="hex-emblem-initials">${escapeHtml(getInitials(name))}</span><span class="hex-emblem-wr">WR</span></div>`;
  }
  return `<img src="${escapeHtml(primary)}" ${fallback ? `data-fallback="${escapeHtml(fallback)}"` : ''} alt="${escapeHtml(name)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" data-initials="${escapeHtml(getInitials(name))}" class="${extraClass}" />`;
}

// =======================================================================
// 1B. COMPLETE RUNE & SPELL ICON PIPELINE (LOCAL WRF PNGs + DDRAGON + TREE SVG)
// =======================================================================
const TREE_RING_STYLES = {
  Domination: { ring: 'border-rose-500/85', bg: 'bg-rose-950/80', text: 'text-rose-300', hex: '#ef4444' },
  Precision:  { ring: 'border-amber-400/85', bg: 'bg-amber-950/75', text: 'text-amber-300', hex: '#eab308' },
  Resolve:    { ring: 'border-emerald-400/85', bg: 'bg-emerald-950/80', text: 'text-emerald-300', hex: '#22c55e' },
  Sorcery:    { ring: 'border-indigo-400/85', bg: 'bg-indigo-950/80', text: 'text-indigo-300', hex: '#818cf8' },
  Keystone:   { ring: 'border-hexGold', bg: 'bg-obsidian', text: 'text-hexGold', hex: '#c89b3c' },
  Spell:      { ring: 'border-hexGold/75', bg: 'bg-obsidian', text: 'text-hexGold', hex: '#c89b3c' }
};

const SPELL_ICON_MAP = {
  'Flash':    { local: 'icons/spell_flash.png', dd: 'SummonerFlash.png' },
  'Ignite':   { local: 'icons/spell_ignite.png', dd: 'SummonerDot.png' },
  'Barrier':  { local: 'icons/spell_barrier.png', dd: 'SummonerBarrier.png' },
  'Heal':     { local: 'icons/spell_heal.png', dd: 'SummonerHeal.png' },
  'Exhaust':  { local: 'icons/spell_exhaust.png', dd: 'SummonerExhaust.png' },
  'Ghost':    { local: 'icons/spell_ghost.png', dd: 'SummonerHaste.png' },
  'Smite':    { local: 'icons/spell_smite.png', dd: 'SummonerSmite.png' },
  'Cleanse':  { local: 'icons/spell_cleanse.png', dd: 'SummonerBoost.png' },
  'Teleport': { local: 'icons/spell_teleport.png', dd: 'SummonerTeleport.png' }
};
