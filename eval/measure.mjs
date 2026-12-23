// Scores the engine on results it has not seen.
//
//   node eval/measure.mjs DATABASE.json RESULTS.json      (either may be gzipped, see eval/data/)
//
// DATABASE is what the app knew. RESULTS holds what was measured on later days, in the shape of the
// database's own numbers (see scripts/cn_measured.py): { champion: { lane: { vs, runes, cores } } }.
//
// Counter picks: for every lane and opponent the engine is asked for a pick with only that opponent
// known. The score is how often its pick really won that matchup, averaged over the opponents by how
// often they are played, then over the five lanes. 50 is an even matchup.
//
// Builds: for every champion and lane, how much more the rune page or the first three items won than
// the champion's average, for the guide's build and for the engine's.
//
// Starts in drafts: the same for the first three items after the counter rules changed them, in random
// drafts. A losing start won at least half a point less than the champion's average.
//
// The server leaves rare choices out, so not everything can be scored. "Measured" says how much was.
import { loadEngine, readDatabase } from '../scripts/load_engine.mjs';
import { draftBuild, items, random, randomDraft } from '../tests/helpers.mjs';

const [databaseFile, resultsFile] = process.argv.slice(2);
const engine = loadEngine(readDatabase(databaseFile));
const results = readDatabase(resultsFile);
const champs = engine.CHAMPS();
const LANES = engine.ENEMY_SLOT_LANES;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : null);

const laneRate = (name, lane) => champs[name].rankStats?.['1']?.[lane];
const winAgainst = (name, lane, opponent) => results[name]?.[lane]?.vs?.[opponent]?.[0];

function scorePicks(lane, opponent) {
  engine.state.myRole = lane;
  engine.state.enemies = LANES.map(l => (l === lane ? champs[opponent] : null));
  const picks = engine
    .computeTop3Counters(lane, [champs[opponent]], engine.getCombinedThreats(), null, engine.state.enemies)
    .map(p => p.champ.name);
  const others = Object.values(champs).filter(c => c.lanes.includes(lane) && c.name !== opponent).map(c => c.name);
  const strongest = others.filter(n => laneRate(n, lane)).sort((a, b) => laneRate(b, lane)[0] - laneRate(a, lane)[0]);
  const won = (names) => mean(names.map(n => winAgainst(n, lane, opponent)).filter(w => w !== undefined));
  return {
    "engine's first pick": won(picks.slice(0, 1)),
    "engine's first three": won(picks.slice(0, 3)),
    'highest win rate, matchup ignored': won(strongest.slice(0, 1)),
    'best possible, known only afterwards': Math.max(...others.map(n => winAgainst(n, lane, opponent) ?? 0)) || null,
  };
}

const matchups = LANES.flatMap(lane => Object.keys(champs)
  .filter(opponent => laneRate(opponent, lane) && results[opponent]?.[lane]?.vs)
  .map(opponent => ({ lane, weight: laneRate(opponent, lane)[1], wins: scorePicks(lane, opponent) })));

function printPicks(title, rows) {
  console.log(`\n${title}\n\n| Pick | ${LANES.join(' | ')} | Average | Measured |`);
  console.log(`|---|${'---|'.repeat(LANES.length + 2)}`);
  for (const method of Object.keys(rows[0].wins)) {
    const perLane = LANES.map(lane => {
      const all = rows.filter(r => r.lane === lane);
      const seen = all.filter(r => r.wins[method] !== null);
      const weight = sum(seen.map(r => r.weight));
      return { win: sum(seen.map(r => r.weight * r.wins[method])) / weight, share: weight / sum(all.map(r => r.weight)) };
    });
    const cells = [...perLane.map(l => l.win), mean(perLane.map(l => l.win))].map(w => w.toFixed(1));
    console.log(`| ${method} | ${cells.join(' | ')} | ${(mean(perLane.map(l => l.share)) * 100).toFixed(0)}% |`);
  }
}

const sameNames = (a, b) => a.length === b.length && a.every(n => b.includes(n));
const runeNames = (b) => [b.runes.keystone, ...b.runes.primary, b.runes.secondary];
const firstThree = (b) => b.core.slice(0, 3);

/** Win rate of a choice above the average of all measured choices, or null when it is not measured. */
function gain(rows, names) {
  const average = sum(rows.map(([, win, weight]) => win * weight)) / sum(rows.map(r => r[2]));
  const same = rows.filter(([key]) => sameNames(key, names));
  if (!same.length) return null;
  return sum(same.map(([, win, weight]) => win * weight)) / sum(same.map(r => r[2])) - average;
}

function printBuilds() {
  console.log('\nBuilds, win % points above the champion\'s average:\n');
  console.log('| Choice | Lanes | Changed | Guide there | Engine there | Better / worse | Gain over all lanes |');
  console.log('|---|---|---|---|---|---|---|');
  for (const [label, kind, namesOf] of [['rune page', 'runes', runeNames], ['first three items', 'cores', firstThree]]) {
    const lanes = Object.values(champs).flatMap(c => c.lanes
      .filter(lane => results[c.name]?.[lane]?.[kind]?.length)
      .map(lane => {
        const rows = results[c.name][lane][kind];
        const roleKey = lane === c.lanes[0] ? 'primary' : lane;
        const guide = namesOf(engine.getBaseDefaultBuild(c, roleKey, lane));
        const own = namesOf(engine.getRecommendedBuild(c, roleKey, lane));
        return { changed: !sameNames(guide, own), guide: gain(rows, guide), own: gain(rows, own) };
      }));
    const both = lanes.filter(l => l.guide !== null && l.own !== null);
    const changed = both.filter(l => l.changed);
    const diffs = changed.map(l => l.own - l.guide);
    console.log(`| ${label} | ${both.length} of ${lanes.length} | ${changed.length} of ${lanes.filter(l => l.changed).length} `
      + `| ${mean(changed.map(l => l.guide))?.toFixed(2)} | ${mean(changed.map(l => l.own))?.toFixed(2)} `
      + `| ${diffs.filter(d => d > 0).length} / ${diffs.filter(d => d < 0).length} | ${(sum(diffs) / both.length).toFixed(2)} |`);
  }
}

const DRAFTS = 6000;
const LOSING_MARGIN = 0.5;

function printDraftStarts() {
  const pick = random(5);
  const drafts = Array.from({ length: DRAFTS }, () => randomDraft(engine, pick))
    .filter(d => results[d.champ.name]?.[d.lane]?.cores?.length);
  const gains = drafts
    .map(d => gain(results[d.champ.name][d.lane].cores, items(draftBuild(engine, d)).slice(0, 3)))
    .filter(g => g !== null);
  const losing = gains.filter(g => g < -LOSING_MARGIN).length;
  console.log(`\nFirst three items in ${DRAFTS} random drafts, after the counter rules:\n`);
  console.log('| Choice | Drafts measured | Losing starts | Gain over the average start |');
  console.log('|---|---|---|---|');
  console.log(`| start in a draft | ${gains.length} of ${drafts.length} | ${(losing / gains.length * 100).toFixed(1)}% | ${mean(gains).toFixed(2)} |`);
}

printPicks('Counter picks, win % of the pick, all opponents:', matchups);
printPicks('Only opponents where every pick was measured:', matchups.filter(r => Object.values(r.wins).every(w => w !== null)));
printBuilds();
printDraftStarts();
