// Why each part of a build is there, for the item tiles, the item window and the floating bar.

const byPlayer = (text, short) => ({ source: 'player', text, short });
const OWN_RULE = { source: 'estimate', text: 'our own rule, not measured', short: 'Estimate' };

// Real games only back a choice that keeps up with the average one.
const BACKED_MAX_LOSS = 0.5;

/** The row of a measured choice, with the average of all choices; null when it is too rare. */
function findMeasured(rows, names) {
  if (!rows?.length || names.some(n => !n)) return null;
  const { average, choices } = trustedChoices(rows);
  const row = choices.find(c => c.weight >= CHOICE_MIN_WEIGHT && sameNames(c.names, names));
  return row ? { win: row.win, average, losing: row.win < average - BACKED_MAX_LOSS } : null;
}

/** What the unchanged parts of this build rest on: the player, the guide, or a guide for another lane. */
function buildOrigin(champObj, build, lane) {
  if (build.isCustom) return byPlayer('from your saved build', 'Your build');
  if (!build.verified) return { source: 'estimate', text: 'our own template, there is no guide', short: 'Template' };
  const mainLane = champObj.lanes?.[0];
  if (lane && lane !== mainLane && !isUsableLaneBuild(champObj.altBuilds?.[lane])) {
    return { source: 'estimate', text: `the guide has no ${lane} build, so this is adapted from another lane`, short: 'Other lane' };
  }
  return { source: 'guide', text: 'part of the guide build', short: 'Guide' };
}

/** Adds `why` to every item: what it answers in this draft, if anything, and what it rests on. */
function explainItems(items, champObj, build, lane) {
  const measured = champObj.measured?.[lane];
  const core = findMeasured(measured?.cores?.length ? mergeCoreOrders(measured.cores) : null, items.slice(0, 3).map(x => x.item));
  const origin = buildOrigin(champObj, build, lane);
  const guideCore = getBaseDefaultBuild(champObj, lane === champObj.lanes?.[0] ? 'primary' : lane, lane)?.core || [];
  return items.map((slot, i) => {
    let basis = origin;
    if (slot.byPlayer) basis = byPlayer('you swapped it in', 'Your swap');
    else if (core && i < 3) {
      basis = { source: 'games', text: `the first three items together won ${core.win.toFixed(1)}% in Diamond+ games, an average start ${core.average.toFixed(1)}%`, short: `Core wins ${core.win.toFixed(1)}%`, losing: core.losing };
    } else if (slot.swapped) basis = OWN_RULE;
    else if (!build.isCustom && !guideCore.includes(slot.item)) {
      basis = { source: 'games', thin: true, text: 'comes from three items that won more in Diamond+ games', short: 'Strong core' };
    }
    return { ...slot, why: { answers: slot.byPlayer || !slot.swapped ? '' : slot.reason, basis } };
  });
}

function explainBoots(champObj, build, lane, swapped, reason) {
  return { answers: swapped ? reason : '', basis: swapped ? OWN_RULE : buildOrigin(champObj, build, lane) };
}

function explainRunes(champObj, build, lane, page, swapped) {
  const row = findMeasured(champObj.measured?.[lane]?.runes, page);
  if (row) return { source: 'games', text: `this page won ${row.win.toFixed(1)}%, an average page ${row.average.toFixed(1)}%`, losing: row.losing };
  return swapped ? OWN_RULE : { ...buildOrigin(champObj, build, lane), ...(build.isCustom ? {} : { text: 'no real games for this exact page' }) };
}

/** How sure the app is about the build as a whole; null for one the player made. */
function rateBuild(items, bootWhy, runeWhy) {
  const parts = [...items.map(x => x.why.basis), bootWhy.basis].filter(b => b.source !== 'player');
  if (!parts.length) return null;
  const backed = (b) => b.source === 'games' && !b.thin && !b.losing;
  const core = items.slice(0, 3).every(x => backed(x.why.basis)), runes = backed(runeWhy);
  const known = parts.filter(b => b.source !== 'estimate' && !b.losing).length / parts.length;
  if (known < MEDIUM_KNOWN_SHARE) return { confidence: 'low', basis: items[0].why.basis.losing ? 'This start wins less than average' : 'Mostly our own rules' };
  const seen = [core && 'Core', runes && 'runes'].filter(Boolean).join(' and ');
  return { confidence: core && runes ? 'high' : 'medium', basis: seen ? `${seen[0].toUpperCase()}${seen.slice(1)} from real games` : 'Mostly from the guide' };
}
