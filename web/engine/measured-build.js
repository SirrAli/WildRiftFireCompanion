// Replaces parts of a guide's build where another choice measurably wins more on the official server.
// The limits below come from eval/README.md. A win rate shows what goes together with winning, not
// what causes it, so a guide's choice only gives way to a clearly better one.

// Weight at which a measured rune page or core counts half; the rest is the lane's average.
const CHOICE_HALF_TRUST = 30;
// About 2% of the champion's games in the lane.
const CHOICE_MIN_WEIGHT = 20;
const RUNES_MIN_GAIN = 0.5;
// The first three items win more partly because winning players finish them, so ask for more.
const CORE_MIN_GAIN = 1;
const CORE_MIN_SHARED = 2;
// A guide start that loses may give way to a more different one.
const CORE_MIN_SHARED_IF_LOSING = 1;
// Rarer cores are mostly answers to one kind of enemy team, which the counter swaps take care of.
const CORE_MIN_POPULARITY = 0.25;
// How far below the champion's own average a choice may win before it counts as a losing one. The
// average and not 50%, because everything a weak champion buys can be below 50%.
const LOSING_MARGIN = 0.5;

/** Rows [key, win, weight] with every win rate pulled towards their common average. */
function trustedChoices(rows) {
  const total = rows.reduce((a, [, , weight]) => a + weight, 0);
  const average = rows.reduce((a, [, win, weight]) => a + win * weight, 0) / total;
  const choices = rows.map(([names, win, weight]) => ({
    names, win, weight,
    trusted: average + (win - average) * weight / (weight + CHOICE_HALF_TRUST)
  }));
  return { average, choices };
}

const sameNames = (a, b) => a.length === b.length && a.every(n => b.includes(n));

/** The row of a measured choice, with the average of all choices; null when it is too rare. */
function findMeasured(rows, names) {
  if (!rows?.length || names.some(n => !n)) return null;
  const { average, choices } = trustedChoices(rows);
  const row = choices.find(c => c.weight >= CHOICE_MIN_WEIGHT && sameNames(c.names, names));
  return row ? { win: row.win, trusted: row.trusted, average, losing: row.win < average - LOSING_MARGIN } : null;
}

/** What the player reads about a choice; a guide's choice that only won more in a few games is no yardstick. */
function describeGain(best, guide, average) {
  const guideWin = guide && guide.win < best.win ? guide.win : null;
  return { gain: best.win - (guideWin ?? average), guideWin };
}

/** A measured row must still be a legal current-patch rune page. */
function legalMeasuredRunePage(names) {
  if (!Array.isArray(names) || names.length !== 5 || new Set(names).size !== 5) return false;
  const tree = RUNE_ICON_MAP[names[1]]?.tree;
  return RUNE_ICON_MAP[names[0]]?.slot === -1 && Boolean(tree)
    && names.slice(1, 4).every((name, i) => RUNE_ICON_MAP[name]?.tree === tree && RUNE_ICON_MAP[name]?.slot === i)
    && RUNE_ICON_MAP[names[4]]?.slot >= 0 && RUNE_ICON_MAP[names[4]]?.tree !== tree;
}

function pickMeasuredRunes(runes, rows, { keystone: requiredKeystone = '' } = {}) {
  rows = (rows || []).filter(([names, win, weight]) => legalMeasuredRunePage(names)
    && Number.isFinite(win) && Number.isFinite(weight) && weight > 0);
  if (!rows.length) return null;
  const { average, choices } = trustedChoices(rows);
  const guide = choices.find(({ names: [keystone, ...rest] }) =>
    keystone === runes.keystone && sameNames(rest, [...runes.primary, runes.secondary]));
  const best = choices
    .filter(c => c.weight >= CHOICE_MIN_WEIGHT && (!requiredKeystone || c.names[0] === requiredKeystone))
    .sort((a, b) => b.trusted - a.trusted)[0];
  if (!best || best === guide || best.trusted - (guide?.trusted ?? average) < RUNES_MIN_GAIN) return null;
  const [keystone, ...rest] = best.names;
  return { runes: { keystone, primary: rest.slice(0, 3), secondary: rest[3] }, ...describeGain(best, guide, average) };
}

/** The same three items bought in another order count as one core, in its most common order. */
function mergeCoreOrders(rows) {
  const merged = new Map();
  rows.forEach(([names, win, weight]) => {
    const key = [...names].sort().join('|');
    const core = merged.get(key) || { names, top: 0, wins: 0, weight: 0 };
    if (weight > core.top) { core.names = names; core.top = weight; }
    core.wins += win * weight;
    core.weight += weight;
    merged.set(key, core);
  });
  return [...merged.values()].map(c => [c.names, c.wins / c.weight, c.weight]);
}

/**
 * How many points less `to` won than `from`; null when `to` is too rare to be measured. A `from`
 * that is not measured counts as the lane's average.
 */
function measuredLoss(rows, from, to) {
  const after = findMeasured(rows, to);
  return after ? (findMeasured(rows, from)?.trusted ?? after.average) - after.trusted : null;
}

/**
 * The guide's five items led by the measured three. A new item takes the place of one of the guide's
 * first three: the one it cannot be bought with, or else the last.
 */
function buildAroundCore(guideCore, names) {
  const rest = guideCore.filter(n => !names.includes(n));
  names.filter(n => !guideCore.includes(n)).forEach(added => {
    const early = rest.filter(n => guideCore.indexOf(n) < 3);
    const replaced = early.find(n => findWrfExclusiveConflict(added, [n])) || early[early.length - 1];
    rest.splice(rest.indexOf(replaced), 1);
  });
  return [...names, ...rest];
}

function pickMeasuredCore(guideCore, rows) {
  if (!rows?.length) return null;
  const starts = mergeCoreOrders(rows);
  const { average, choices } = trustedChoices(starts);
  const minShared = findMeasured(starts, guideCore.slice(0, 3))?.losing ? CORE_MIN_SHARED_IF_LOSING : CORE_MIN_SHARED;
  const guide = choices.find(c => sameNames(c.names, guideCore.slice(0, 3)));
  const banned = new Set(DB?.blacklist?.items || []);
  const minWeight = Math.max(CHOICE_MIN_WEIGHT, CORE_MIN_POPULARITY * Math.max(...choices.map(c => c.weight)));
  const best = choices
    .filter(c => c.weight >= minWeight
      && c.names.every(n => ITEMS_BY_NAME[n] && !banned.has(n))
      && c.names.filter(n => guideCore.includes(n)).length >= minShared)
    .map(c => ({ ...c, core: buildAroundCore(guideCore, c.names) }))
    .filter(c => c.core.length === 5
      && c.core.every((n, i) => !findWrfExclusiveConflict(n, c.core, i, { includeAntiTags: true })))
    .sort((a, b) => b.trusted - a.trusted)[0];
  if (!best || best === guide || best.trusted - (guide?.trusted ?? average) < CORE_MIN_GAIN) return null;
  return { core: best.core, names: best.names, ...describeGain(best, guide, average) };
}

/** The guide build with the measured choices in it, or the very same object when nothing beats it. */
function withMeasuredChoices(build, champObj, lane, runeOptions = {}) {
  const measured = champObj?.measured?.[lane];
  if (!build || !measured) return build;
  const runes = pickMeasuredRunes(build.runes, measured.runes, runeOptions);
  const core = pickMeasuredCore(build.core, measured.cores);
  if (!runes && !core) return build;
  const over = (pick, guides) => `${pick.gain.toFixed(1)} points more than ${pick.guideWin === null ? 'the average choice' : guides}`;
  const notes = [];
  if (runes) notes.push(`Runes: this page won ${over(runes, "the guide's page")} in Diamond+ games.`);
  if (core) notes.push(`Items: starting with ${core.names.join(' + ')} won ${over(core, "the guide's first three")} in Diamond+ games.`);
  const picked = {
    ...build,
    runes: runes ? runes.runes : build.runes,
    core: core ? core.core : build.core,
    source: `${build.source} + measured ${[runes && 'runes', core && 'items'].filter(Boolean).join(' & ')}`,
    measuredNotes: notes
  };
  picked.sustain = computeCustomSustainSummary(picked);
  return picked;
}

/** An On-Hit carry can buy its HP-damage item earlier against an unusually durable draft.
 * This is an order change, not an invented build, and aggregate observed win rates are not
 * conditional on the opposing draft. Keep the current order when evidence is missing. */
function measuredTankStart(champ, lane, build, threatSet, draftCtx) {
  const enemies = draftCtx?.enemies?.filter(Boolean) || [];
  if (build.isCustom || lane !== 'Dragon' || !threatSet.has('tanks') || new Set(enemies.map(e => e.name)).size !== 5
      || enemies.filter(e => e.archetype === 'Tank' || e.archetype === 'Engage Support').length < 3
      || enemies.filter(e => HP_STACKER_TANKS.has(e.name)).length < 2
      || enemies.filter(e => ['AD Assassin', 'AP Assassin'].includes(e.archetype)).length >= 2
      || inferEffectiveBuildProfile(champ, build, lane).archetype !== 'On-Hit') return null;
  const bork = 'Blade of the Ruined King', rage = "Guinsoo's Rageblade", core = build.core;
  if (core.slice(0, 3).includes(bork) || !core.includes(bork) || !core.includes(rage)) return null;
  const rows = champ.measured?.[lane]?.cores;
  if (!rows?.length) return null;
  const { choices } = trustedChoices(mergeCoreOrders(rows));
  const baseline = choices.find(c => sameNames(c.names, core.slice(0, 3)));
  if (!baseline || baseline.weight < CHOICE_MIN_WEIGHT) return null;
  const best = choices.filter(c => c.weight >= CHOICE_HALF_TRUST && c.weight >= baseline.weight * 0.15
    && c.names.includes(bork) && c.names.includes(rage) && c.names.every(n => core.includes(n))
    && baseline.trusted - c.trusted <= 1).sort((a,b) => b.trusted - a.trusted)[0];
  if (!best) return null;
  const nextCore = [...best.names, ...core.filter(n => !best.names.includes(n))];
  if (nextCore.length !== 5 || new Set(nextCore).size !== 5 || nextCore.some((n,i) => !ITEMS_BY_NAME[n]
      || findWrfExclusiveConflict(n, nextCore, i, {includeAntiTags:true}))) return null;
  const reason = `Strategy: On-Hit HP damage earlier vs ${enemies.filter(e => HP_STACKER_TANKS.has(e.name)).length} likely HP stackers. Measured Diamond+ start: ${best.names.join(' + ')}. Aggregate evidence, not tank-matchup win rate.`;
  const picked = { ...build, core: nextCore, source: `${build.source} + adaptive order`,
    measuredNotes: (build.measuredNotes || []).filter(n => !n.startsWith('Items:')) };
  picked.sustain = computeCustomSustainSummary(picked);
  return { build: picked, reason };
}
