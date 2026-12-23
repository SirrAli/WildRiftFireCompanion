// What a pick or an item rests on, and how sure that makes the app. The Wild Rift and Mobile Legends
// apps use the same copy of this file, so both explain themselves in the same words.
//
// A reason is { source, text, points }. Points are win-rate points, plus for and minus against.
//   games     counted in real matches
//   guide     written by the guide site
//   estimate  predicted, or a rule of our own; its text never shows a number
//   player    chosen by the player, so it says nothing about how good the choice is
// Two optional marks: `enemy` for a reason about one enemy, `thin` for a result from few games.
const SOURCE_LABELS = { games: 'Real games', guide: 'Guide', estimate: 'Estimate', player: 'Your choice' };
const CONFIDENCE_LABELS = { high: 'High', medium: 'Medium', low: 'Low' };
// High: this share of the points comes from real games, and one of them is about an enemy in the draft.
const HIGH_GAMES_SHARE = 2 / 3;
// Medium: this share comes from real games and guides together. Anything less is mostly estimated.
const MEDIUM_KNOWN_SHARE = 1 / 2;

function rateConfidence(reasons) {
  const points = (test) => reasons.filter(test).reduce((sum, r) => sum + Math.abs(r.points || 0), 0);
  const total = points(r => r.source !== 'player');
  if (!total) return 'low';
  const games = points(r => r.source === 'games' && !r.thin);
  const known = points(r => r.source === 'games' || r.source === 'guide');
  const metEnemy = reasons.some(r => r.enemy && r.source === 'games' && !r.thin);
  if (metEnemy && games / total >= HIGH_GAMES_SHARE) return 'high';
  return known / total >= MEDIUM_KNOWN_SHARE ? 'medium' : 'low';
}

/** Strongest reasons first, whether they speak for the pick or against it. */
const sortReasons = (reasons) => reasons.slice().sort((a, b) => Math.abs(b.points || 0) - Math.abs(a.points || 0));

/** One line for places without room for a tag, such as the floating bar. */
const reasonLine = (reason) => (reason ? `${SOURCE_LABELS[reason.source]}: ${reason.text}` : '');
