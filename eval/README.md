# How good are the picks and builds?

`measure.mjs` asks the engine for picks and builds using only what the app knew on one day, and scores
them on what happened in the week after. Run it on the two saved weeks:

```
node eval/measure.mjs eval/data/before-2026-12-16.database.json.gz eval/data/2026-12-16-to-22.results.json.gz
node eval/measure.mjs eval/data/before-2026-11-25.database.json.gz eval/data/2026-11-25-to-12-01.results.json.gz
```

The daily sync also scores each new day before adding it; the table is in the summary of its run.

## Results

Win % of the recommended champion against the lane opponent, average of the five lanes:

| | 25 Nov - 1 Dec | 16 - 22 Dec |
|---|---|---|
| First pick, engine 4.8.0 | 52.9 | 52.8 |
| First pick, engine 4.9.0 | 54.3 | 54.4 |
| First three, engine 4.8.0 | 51.9 | 51.9 |
| First three, engine 4.9.0 | 53.7 | 53.7 |
| Champion with the highest win rate, matchup ignored | 53.4 | 53.4 |
| Best possible, known only afterwards | 54.8 | 55.0 |

In 3,000 drafts with all five enemies known (16 - 22 Dec), the first pick won its lane matchup 54.1%
of the time, 52.7% before.

Builds, against the guide's build, in the lanes where both could be measured:

| | 25 Nov - 1 Dec | 16 - 22 Dec |
|---|---|---|
| Rune pages changed: better / worse | 46 / 7 | 54 / 11 |
| Gain where changed, in win % points | 1.4 | 1.5 |
| First three items changed: better / worse | 15 / 0 | 20 / 0 |
| Gain where changed, in win % points | 2.6 | 1.6 |

## What this does not show

- **It is not how much more a player will win.** A champion, page or core may win more because better
  players choose it, or because it is finished in games that were already going well. That is why
  items need a bigger lead than runes before the guide's choice is replaced.
- The numbers are Diamond and above on the Chinese server. Whether other servers and ranks look the
  same is not known.
- Only opponents in the same lane are published. Counters in other lanes, bot lane pairs and item
  answers to one enemy (anti-heal against a healer, for example) could not be checked. Their rules are
  judgement, and in the picks they are kept small enough to only decide close calls.
- Rare choices are not published, so not every answer could be scored; the tables show how many were.
- Tiers and guide builds in the saved databases are those of 23 December, not of the day itself. Only
  the win rates and measured results are from the day.
- The small bonuses for the site's counter list and for champion types were set with data from
  25 November to 22 December, which overlaps both weeks. Without them every engine 4.9.0 number in the
  first table stays the same.

## What the confidence mark means

Every pick and build shows High, Medium or Low, and every reason its source. `web/engine/evidence.js`
holds the rule for picks: High when at least two thirds of the points come from real games and the lane
matchup itself was measured often enough, Medium when at least half comes from real games and guides,
Low otherwise. For builds (`web/engine/build-reasons.js`): High when both the first three items and the
rune page were measured and keep up with the average choice.

How far the expected win rate of the first 16 picks of every matchup was from the result a week later, in
points. Matchups the server published too rarely are left out, which leaves few Medium ones:

| | 25 Nov - 1 Dec | 16 - 22 Dec |
|---|---|---|
| High | 0.9 (2,027 picks) | 0.8 (1,994) |
| Medium | 1.5 (70) | 1.2 (50) |

Low could not be checked: only 4 such matchups were published in each week. The mark says how well the
number is known, not how likely the player is to win, and it changes no pick or build.

## Where the weights come from

- **Win rate and matchup.** The expected result of a matchup is the difference of the two win rates (as
  log odds). The measured result replaces it by `weight / (weight + 3)`. Values from 1 to 10 scored
  within 0.02 points on six weeks from 24 October to 28 November. A running average over weeks (54.4)
  beat a single day (54.1).
- **Champion types against threats.** What the listed champions gained against such an enemy beyond
  their win rates: tanks 1.6 (± 0.3), burst 1.1 (± 0.4), crowd control 0.7 (± 0.4), shields 0.5 (± 0.4).
  Healing, poke and squishy teams were not clearly different from zero, and crit had four matchups.
- **The site's counter list** gained 1.2 points beyond the win rates where it could be checked.
- **Counter items.** In 4,000 drafts the threat rules used to break up the first three items in 49% of
  them. The resulting cores won 3 points less than the ones they replaced where both were measured,
  so counters now use slots 4 and 5 first and leave the first two items alone (31%). Some of those
  3 points are defensive items bought in games that were already going badly.

## Data

The server is the one the ranked win rates already came from; `scripts/cn_measured.py` documents its
answers. It only keeps yesterday, so the days up to 22 December 2026 come from a public copy of its
answers on GitHub (gun2ya/wild-friends-statistics) and later ones from our own daily sync.
Lane numbers there differ from the win rate list: 4 is Jungle and 5 is Support.
