// Results measured by the official server, stored per champion and lane by scripts/cn_measured.py:
//   champion.measured[lane].vs[opponent] = [win %, weight]
//   champion.measured[lane].runes / .cores = [[names], win %, weight]
// A weight is the share of the champion's games (in %) added up over the averaged days.

// Win rates of champions in each tier when the lane has no win rate of its own.
const TIER_WIN = { 'S+': 51.5, 'S': 51.3, 'A': 50.1, 'B': 48.7, 'C': 47, 'D': 46 };
// A lane the statistics leave out is one the champion is rarely played in.
const NO_WIN_DATA_PENALTY = 1;
// Weight at which a measured result counts as much as the estimate it replaces. 1 to 10 all score
// within 0.02 points of each other (see eval/README.md).
const MEASURED_HALF_TRUST = 3;

const winToLogit = (win) => Math.log(win / (100 - win));
const logitToWin = (x) => 100 / (1 + Math.exp(-x));

/**
 * The champion's win rate in a lane. `win` is what the scores use and `seenWin` the published number
 * to show, null when the lane has none. A lane that is only published for a higher rank is played by
 * a few specialists, so `win` goes halfway back to even; that share is a judgement, not a measurement.
 */
function getLaneWinRate(champObj, lane) {
  const info = resolveChampRankStats(champObj, lane);
  const seenWin = info && !info.isFallbackLane ? Number(info.win) : NaN;
  if (seenWin > 0 && seenWin < 100) {
    const win = info.isFallbackTier ? (seenWin + 50) / 2 - NO_WIN_DATA_PENALTY : seenWin;
    return { win, seenWin, tierLabel: info.tierLabel, otherRank: info.isFallbackTier };
  }
  const tier = champObj.tierByLane?.[lane] || champObj.tier;
  return { win: (TIER_WIN[tier] || 49) - NO_WIN_DATA_PENALTY, seenWin: null, tierLabel: '' };
}

/**
 * How often champObj beats opponent when they meet in this lane. Starts from both win rates and
 * moves to the measured result as far as its weight supports. `edge` is what the matchup itself
 * adds, beyond one champion simply being stronger than the other. `seenWin` is the measured result
 * on its own, null when this matchup is not measured, and `weight` how much of it was seen.
 */
function getLaneMatchup(champObj, opponent, lane) {
  const expected = winToLogit(getLaneWinRate(champObj, lane).win) - winToLogit(getLaneWinRate(opponent, lane).win);
  const row = champObj.measured?.[lane]?.vs?.[opponent.name];
  if (!row) return { win: logitToWin(expected), edge: 0, seenWin: null, weight: 0 };
  const [win, weight] = row;
  const logit = expected + (winToLogit(win) - expected) * weight / (weight + MEASURED_HALF_TRUST);
  return { win: logitToWin(logit), edge: logitToWin(logit) - logitToWin(expected), seenWin: win, weight };
}

const COUNTER_MAX_WIN = 49.5;
const COUNTER_MIN_EDGE = 0.5;
const COUNTER_LIST_SIZE = 6;
// A strong champion may lose to nobody; its hardest matchups are still worth knowing.
const COUNTER_LIST_MIN = 3;
const COUNTER_MIN_OPPONENTS = 8;

/** The champion's worst measured matchups in the lane, worst first; null without enough data. */
function getMeasuredCounters(champObj, lane) {
  const vs = champObj?.measured?.[lane]?.vs;
  if (!vs || Object.keys(vs).length < COUNTER_MIN_OPPONENTS) return null;
  return Object.keys(vs)
    .filter(name => CHAMPS_BY_NAME[name])
    .map(name => ({ name, ...getLaneMatchup(champObj, CHAMPS_BY_NAME[name], lane) }))
    .filter(m => m.edge <= -COUNTER_MIN_EDGE)
    .sort((a, b) => a.win - b.win)
    .filter((m, i) => i < COUNTER_LIST_MIN || m.win <= COUNTER_MAX_WIN)
    .slice(0, COUNTER_LIST_SIZE)
    .map(m => m.name);
}
