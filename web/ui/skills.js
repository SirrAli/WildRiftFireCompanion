function saveFavorites() {
  try {
    const str = JSON.stringify(Array.from(state.favorites));
    localStorage.setItem('wrf_fav_champs_v1', str);
    _lastSyncedFavsStr = str;
  } catch (_) {}
}

// === WILD RIFT 1–15 SKILL ORDER MATRIX + OFFICIAL DDRAGON SKILL ICONS & ABILITIES ===
const SKILL_CACHE_KEY = 'wrf_skill_cache_v2';
const DD_UNAVAILABLE_CHAMPS = new Set(['Norra']);
let SKILL_DATA_CACHE = {};
const SKILL_FETCH_INFLIGHT = {};
try {
  SKILL_DATA_CACHE = JSON.parse(localStorage.getItem(SKILL_CACHE_KEY) || '{}') || {};
} catch (_) { SKILL_DATA_CACHE = {}; }

function cleanAbilityText(rawHtml) {
  if (!rawHtml) return '';
  return String(rawHtml)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function computeWrSkillLevels(skillOrderStr) {
  const order = String(skillOrderStr || 'Q > W > E')
    .toUpperCase()
    .split('>')
    .map(s => s.trim())
    .filter(k => k === 'Q' || k === 'W' || k === 'E');
  const seq = order.length === 3 ? order : ['Q', 'W', 'E'];
  const map = { Q: [], W: [], E: [], R: [5, 9, 13] };
  map[seq[0]] = [1, 4, 6, 7];
  map[seq[1]] = [2, 8, 10, 11];
  map[seq[2]] = [3, 12, 14, 15];
  return { seq, levelsByKey: map };
}

async function fetchChampSkillMeta(champObj) {
  if (!champObj || !champObj.ddragonId || DD_UNAVAILABLE_CHAMPS.has(champObj.name)) return null;
  const ddId = champObj.ddragonId;
  if (SKILL_DATA_CACHE[ddId] && SKILL_DATA_CACHE[ddId].Q && typeof SKILL_DATA_CACHE[ddId].Q.desc === 'string') {
    return SKILL_DATA_CACHE[ddId];
  }
  if (SKILL_FETCH_INFLIGHT[ddId]) return SKILL_FETCH_INFLIGHT[ddId];

  const parseSpell = (ver, sp) => {
    const cdRaw = String(sp?.cooldownBurn || '').trim();
    const costRaw = String(sp?.costBurn || '').trim();
    const costTypeRaw = String(sp?.costType || '').replace(/\{\{[^}]+\}\}/g, '').replace(/^\s*\+?\s*/, '').trim();
    return {
      name: sp?.name || '',
      icon: sp?.image?.full ? `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/${sp.image.full}` : '',
      cd: (cdRaw && cdRaw !== '0') ? `${cdRaw}s` : '',
      cost: (costRaw && costRaw !== '0') ? costRaw : '',
      costType: costTypeRaw,
      desc: cleanAbilityText(sp?.description || '')
    };
  };

  const loadFromVer = async (ver) => {
    const url = `https://ddragon.leagueoflegends.com/cdn/${ver}/data/en_US/champion/${encodeURIComponent(ddId)}.json`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const json = await resp.json();
    const data = json && json.data && json.data[ddId];
    if (!data || !Array.isArray(data.spells) || data.spells.length < 4) throw new Error('Invalid');
    return {
      ver,
      passive: {
        name: data.passive?.name || 'Passive',
        icon: data.passive?.image?.full
          ? `https://ddragon.leagueoflegends.com/cdn/${ver}/img/passive/${data.passive.image.full}`
          : '',
        cd: '',
        cost: '',
        costType: 'Passive',
        desc: cleanAbilityText(data.passive?.description || '')
      },
      Q: parseSpell(ver, data.spells[0]),
      W: parseSpell(ver, data.spells[1]),
      E: parseSpell(ver, data.spells[2]),
      R: parseSpell(ver, data.spells[3])
    };
  };

  SKILL_FETCH_INFLIGHT[ddId] = (async () => {
    let meta = null;
    const tryVers = Array.from(new Set(['16.24.1', getDdVer(), getLegacyVer()].filter(Boolean)));
    for (const v of tryVers) {
      try {
        meta = await loadFromVer(v);
        if (meta) break;
      } catch (_) {}
    }
    delete SKILL_FETCH_INFLIGHT[ddId];
    if (meta) {
      SKILL_DATA_CACHE[ddId] = meta;
      try { localStorage.setItem(SKILL_CACHE_KEY, JSON.stringify(SKILL_DATA_CACHE)); } catch (_) {}
    }
    return meta;
  })();
  return SKILL_FETCH_INFLIGHT[ddId];
}

function renderSkillIconBox(skillKey, meta, sizeCls = 'w-9 h-9', isCircle = false) {
  const entry = skillKey === 'P' ? meta?.passive : meta?.[skillKey];
  const shape = isCircle ? 'rounded-full' : 'rounded-lg';
  const fallbackCol = skillKey === 'R' ? 'text-hexCyan' : (skillKey === 'P' ? 'text-hexGold' : 'text-indigo-200');
  if (entry && entry.icon) {
    return `<div class="${sizeCls} ${shape} overflow-hidden bg-obsidian border border-hexGold/45 relative shrink-0">
      <img src="${escapeHtml(entry.icon)}" alt="${escapeHtml(entry.name || skillKey)}" referrerpolicy="no-referrer" decoding="async" data-initials="${skillKey}" class="w-full h-full object-cover" />
      <span class="absolute bottom-0 right-0 px-1 bg-obsidian/90 text-[8px] font-black ${fallbackCol} leading-tight">${skillKey}</span>
    </div>`;
  }
  return `<div class="${sizeCls} ${shape} bg-gradient-to-br from-cardLight to-obsidian border border-hexGold/55 flex items-center justify-center shrink-0">
    <span class="text-xs font-black ${fallbackCol}">${skillKey}</span>
  </div>`;
}

function renderSkillOrderCard(champObj, skillOrderStr, opts = {}) {
  const compact = Boolean(opts.compact);
  const containerId = opts.containerId || `skill-box-${champObj.slug}-${compact ? 'c' : 'f'}`;
  const isDdUnavail = DD_UNAVAILABLE_CHAMPS.has(champObj.name);
  const meta = (!isDdUnavail && SKILL_DATA_CACHE[champObj.ddragonId]) ? SKILL_DATA_CACHE[champObj.ddragonId] : null;
  const { seq, levelsByKey } = computeWrSkillLevels(skillOrderStr);

  if (!meta && !isDdUnavail) {
    fetchChampSkillMeta(champObj).then(loaded => {
      if (!loaded) return;
      const el = document.getElementById(containerId);
      if (el) el.innerHTML = buildSkillOrderInnerHtml(champObj, skillOrderStr, loaded, compact);
    });
  }
  return `<div id="${escapeHtml(containerId)}">${buildSkillOrderInnerHtml(champObj, skillOrderStr, meta, compact)}</div>`;
}

function buildSkillOrderInnerHtml(champObj, skillOrderStr, meta, compact) {
  const { seq, levelsByKey } = computeWrSkillLevels(skillOrderStr);
  const quickOrderHtml = `
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300">Quick Skill Order</span>
        <span class="text-[10px] font-black text-hexCyan">Max: ${escapeHtml(seq.join(' > '))}</span>
      </div>
      <div class="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
        ${seq.map((k, idx) => {
          const entry = meta?.[k];
          const nm = entry?.name || `Skill ${k}`;
          return `
            <div class="flex flex-col items-center gap-1" title="${escapeHtml(k + ': ' + nm)}">
              <div class="quick-skill-ring">
                <div class="w-full h-full rounded-full overflow-hidden bg-obsidian relative">
                  ${entry && entry.icon
                    ? `<img src="${escapeHtml(entry.icon)}" alt="${escapeHtml(nm)}" referrerpolicy="no-referrer" decoding="async" data-initials="${k}" class="w-full h-full object-cover" />`
                    : `<div class="w-full h-full flex items-center justify-center text-sm font-black text-indigo-200">${k}</div>`}
                  <span class="absolute bottom-0 right-0 px-1.5 py-0.5 rounded-tl-md bg-obsidian/95 text-[9px] font-black text-hexGold leading-none">${k}</span>
                </div>
              </div>
              <span class="text-[9px] font-bold text-slate-300 max-w-[64px] truncate">${escapeHtml(entry?.name || k)}</span>
            </div>
            ${idx < 2 ? '<span class="quick-skill-arrow mb-3">›</span>' : ''}
          `;
        }).join('')}
      </div>
    </div>`;

  const passiveName = meta?.passive?.name || 'Champion Passive';
  const rows = ['Q', 'W', 'E', 'R'].map(k => {
    const entry = meta?.[k];
    const label = entry?.name ? entry.name.toUpperCase() : (k === 'R' ? 'ULTIMATE (R)' : `ABILITY ${k}`);
    const activeSet = new Set(levelsByKey[k] || []);
    const cells = Array.from({ length: 15 }, (_, i) => {
      const lvl = i + 1;
      const on = activeSet.has(lvl);
      const cls = on ? (k === 'R' ? 'skill-cell skill-cell-ult' : 'skill-cell skill-cell-active') : 'skill-cell';
      return `<div class="${cls}">${on ? lvl : ''}</div>`;
    }).join('');
    return `
      <div class="flex items-center gap-2.5">
        ${renderSkillIconBox(k, meta, 'w-9 h-9', false)}
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-extrabold tracking-wide text-indigo-200 truncate">${escapeHtml(label)}</span>
            <span class="text-[9px] font-black text-slate-400 shrink-0">${k}</span>
          </div>
          <div class="skill-matrix-grid">${cells}</div>
        </div>
      </div>`;
  }).join('');

  const fullMatrixHtml = `
    <div class="space-y-3">
      <div class="flex items-center gap-2.5 pb-2 border-b border-slate-800/80">
        ${renderSkillIconBox('P', meta, 'w-8 h-8', false)}
        <div class="min-w-0">
          <div class="text-[11px] font-extrabold uppercase tracking-wide text-hexGold truncate">
            ${escapeHtml(passiveName)} <span class="text-slate-400 font-semibold">(PASSIVE)</span>
          </div>
        </div>
      </div>
      <div class="space-y-2.5">${rows}</div>
    </div>`;

  if (compact) {
    const expanded = Boolean(state.draftSkillsExpanded);
    return `
      <div class="space-y-2.5 pt-2 border-t border-slate-800/80">
        ${quickOrderHtml}
        <button type="button" data-action="toggle-draft-skills" class="w-full py-1.5 px-2.5 rounded-lg bg-cardLight/80 border border-indigo-400/35 hover:border-hexCyan text-[10px] font-extrabold text-indigo-200 flex items-center justify-between transition">
          <span>1–15 Skill Level Grid (${escapeHtml(champObj.name)})</span>
          <span>${expanded ? 'Hide ▴' : 'Expand ▾'}</span>
        </button>
        ${expanded ? `<div class="pt-1">${fullMatrixHtml}</div>` : ''}
      </div>`;
  }

  return `
    <div class="rounded-xl p-4 bg-obsidian/90 border border-indigo-400/40 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <div class="text-xs font-black uppercase tracking-wider text-indigo-300">${escapeHtml(champObj.name)}'s Skill Order (Lv 1–15)</div>
        <span class="text-[10px] font-bold text-slate-400">Wild Rift 15-Level Curve</span>
      </div>
      ${fullMatrixHtml}
      <div class="pt-3 border-t border-slate-800/90">${quickOrderHtml}</div>
    </div>`;
}
