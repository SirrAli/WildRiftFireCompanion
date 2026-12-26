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

Since engine 4.13.0 these choices are used only in counter builds and in lanes the site has no guide for.
The Base build is exactly the guide on WildRiftFire, because players compare the two.

### Losing starts

A start (the first three items) is called losing when it won at least half a point less than the
champion's average start. The average is the yardstick, not 50%, because a weak champion can be below 50%
with its best build. In 6,000 random drafts, on the weeks the engine had not seen:

| | 25 Nov - 1 Dec | 16 - 22 Dec |
|---|---|---|
| Losing starts, engine 4.10.0 | 11.0% | 10.9% |
| Losing starts, engine 4.11.0 | 4.2% | 1.7% |
| Win % points above the average start, 4.10.0 | 0.99 | 0.89 |
| Win % points above the average start, 4.11.0 | 1.28 | 1.29 |
| Drafts with another start that could be compared: better / worse | 273 / 0 | 323 / 0 |

These drafts are not independent: they come from about 20 champions. In 99 and 122 more drafts the new
start was too rare that week to be scored.

- **Most came from the counter rules.** Against healing they put Mortal Reminder third, in place of the
  penetration item. On 23 December that start was measured in 142 of 3,342 drafts and lost in 125.
  A counter item that costs the start more than 1 point now comes fourth or fifth behind another measured
  start, or stays out and is named first among the items to swap in. Limits from 0 to 1 point scored alike;
  2 and 3 left more losing starts.
- **A few were the guide's own.** The best measured start may now share one item with a losing guide start
  instead of two. That changed 4 champion lanes in the first week and 6 in the second, and all 10 won more
  than the start they replaced, by 0.7 to 4.7 points. They are only 6 different champions.
- Where no start clearly beats a losing one, it stays and the app says so (Ezreal Mid and Morgana Support
  on 23 December).
- A counter item whose start was never measured is still used, since nothing speaks against it.

### Boots, spells and situational swaps, engine 4.19.0

The answers to one threat were compared with the situational swaps in WildRiftFire's guides (about 370, all
champions, 25 December), and 3,000 random drafts with five enemies counted how often an answer appears:

| | 4.18.0 | 4.19.0 |
|---|---|---|
| The guide's item enters the build in the slot the guide gives up | 71% | 93% |
| Offensive boots replaced by defensive ones | 74% | 26% |
| Cleanse on a Dragon Lane champion | 85% | 23% |

- The first row is no test of the new engine: it now reads those swaps, so it only shows how many fit its rules.
- **Boots.** None of the 104 champions whose guide starts from offensive boots has a swap to defensive ones;
  all 40 with defensive boots do. The limits in `boots.js` for an extreme team are judgement.
- **Cleanse** starts no guide on the site. Two enemies with lockdown as the line is judgement.
- **Chempunk Chainsword** was measured in six champion lanes and lost in all of them, by 2.6 to 8.6 points
  against the champion's average start. Fighters now buy Mortal Reminder, as the guides do.
- Losing starts on the two unseen weeks: 4.1 -> 4.6% and 1.8 -> 1.9%.

### The second spell, engine 4.21.0

One place (`web/engine/counter-build/spells.js`) now picks it, by the need with the most enemies behind it.
Before, it depended on which item stage ran: a marksman kept Ghost against assassins whenever the enemies
also dealt magic damage, and a support could take Exhaust although more enemies heal.

- Against 4.20.0 the spell changes in 134 of 9,120 drafts with five enemies (1.5%); items, boots and runes in none.
- Broken spell rules in 13,680 random drafts (`node tests/rules.mjs 60 3 77`): 251 -> 0.
- A mage gives up Ignite for Barrier against three enemies with burst, unless healing is as large a need. The
  swap itself is guide advice; the number three is ours.
- Barrier stays when no enemy is tagged as burst (18% of random teams): in 9 of 10 of those teams there is
  still a mage or an all-in marksman.
- No win rates of spells are available, so none of this is measured in games.

### Spares, engine 4.22.0

Ali's rule: a spare disappears only when none of the five enemies causes its need, and one enemy is enough to
bring it up. The needs are magic damage, healing, shields, tanks, crowd control and critical strikes. In 9,120
random drafts, how often the build or a spare answers a need that at least one enemy causes:

| | 4.21.0 | 4.22.0 |
|---|---|---|
| Magic damage | 80% | 92% |
| Healing | 77% | 99% |
| Shields | 47% | 79% |
| Crowd control | 86% | 99% |

- It cannot reach 100%: there are three spares, tanks have no anti-shield item, and some items exclude each other.
- An enemy counts as magic damage when tagged so, or when the ability texts name magic damage at least as often
  as physical damage. With five enemies, a team without any is rare (24 of 9,120); without a tank, 20%.
- Items, boots, runes and spells of the build itself change in none of these drafts.

### Runes, engine 4.24.0

A minor rune now changes only for a need of this draft, the largest first, and only to a rune the
champion's guide names for it or that at least 5% of the measured pages (Diamond and above) of that
champion and lane hold in the same place. Before, every class got the same rune for a threat.

| | 4.23.2 | 4.24.0 |
|---|---|---|
| Drafts with a rune swap (5,640) | 81% | 20% |
| Final page is one of the measured pages of the champion and lane | 22% | 85% |
| Broken rune rules in 13,680 drafts | 12,030 | 0 |

- Nullifying Orb no longer answers magic damage. It works against any damage, no guide has it, and it is
  in 0.7% of the measured pages; it used to be given in 30% of drafts.
- The guides' own rune and spell swaps are read by the daily sync (63 rune swaps, 24 spell swaps).
- The spell changes in 52 of 9,120 drafts, from those guide swaps. Items and boots change in none.
- Judgement: the 5% limit, and two assassins for the guides that take Exhaust against them.
- There are no win rates of a rune against one kind of enemy, so this shows what strong players run, not
  that it wins more.

### Runes and spells by the enemy team, engine 4.25.0

The owner wants the five enemies to decide, with player builds as a guide. Bone Plating, Second Wind and
Perseverance now go when hardly anyone in the team calls for them, and come when enough enemies do. An
enemy counts once, and once more when met early (lane opponent, jungler) or fed. How often strong players
run a rune only sets how many enemies it takes: three, or four for a rune they do not run there.

| | 4.24.0 | 4.25.0 |
|---|---|---|
| Drafts with a rune swap (4,560) | 17% | 54% |
| Different pages per champion and lane in 20 drafts | 1.5 | 3.4 |
| Final page is one of the measured pages | 86% | 55% |
| Broken rune and spell rules in 13,680 drafts | 6,371 | 0 |

- Barrier goes when fewer than two such enemies dive or burst (Ghost for marksmen, Ignite for the rest)
  and also comes against divers without the burst tag, such as Xin Zhao and Leona.
- Perseverance still only comes where the guide or strong players run it: 10% tenacity is little next to
  Mercury's Treads or Cleanse, and strong marksmen never take it.
- A rune that measurably loses more than 0.5 points on that page is still never taken.
- Items and boots change in none of 9,120 drafts.
- Judgement: all counts, and the lists of champions who dive or harass without the tag (from their
  ability texts). No win rate of a rune or spell against one kind of enemy exists.

### Items nobody calls for, engine 4.26.0

A later item of the usual build used to stay when no enemy called for it, unless a counter took its slot.
Once all five enemies are known, an item with fewer than two enemies behind it (a fed one counts twice)
now makes room: for a counter first, otherwise for the item that guides of the same kind of champion use
most in slots 3 to 5 and that has work here. Mortal Reminder becomes Lord Dominik's Regard.

| 13,680 random drafts | 4.25.0 | 4.26.0 |
|---|---|---|
| Such an item with no enemy behind it | 25 | 2 |
| Such an item with one enemy behind it | 148 | 22 |

- What is left are builds that already hold two counter items. The first two items never change.
- The items of 2.3% of 9,120 drafts change, a quarter of those only in their order.
- Percent penetration is left alone on purpose. At level 15, without items or runes, the 105 champions
  who are not tanks average 103 armor and 57 magic resist, so 35% armor penetration still adds about 22%
  physical damage and 40% magic penetration about 17% magic damage.
- Judgement: the limit of two and the list of what each item is for (`ITEM_NEEDS`). No win rate of an item
  against one kind of enemy exists.

### Tanks in the boots, engine 4.27.0

Boots compare physical damage, magic damage and crowd control by the enemies behind each. Tanks counted for
neither damage unless tagged as magic, so Poppy, Master Yi, Yasuo and Jhin were three physical enemies, one
short of armor boots for a build without armor. Tanks now count by what most of their damaging abilities deal:
physical for Poppy, K'Sante, Skarner, Volibear and Sion, magic for Cho'Gath, Dr. Mundo, Maokai, Nunu, Ornn,
Rammus and Shen. A tank in the support slot counts only when fed.

| 13,680 random drafts, one in four with a fed enemy | 4.26.0 | 4.27.0 |
|---|---|---|
| Defensive boots in place of offensive ones | 41% | 47% |

- The boots of 5% of the drafts change. Items change in none.
- Judgement: a tank counts as much as any other enemy, although it usually deals less. How much damage
  champions really deal in games is not in our data, and neither are win rates of boots.

### Every combination of enemies, engine 4.28.0

`tests/rules.mjs` used to read crowd control and damage from the engine's own lists, so an enemy missing there was
missing in the check too. `tests/champion-facts.json` now holds what the ability texts of all 144 champions say
(longest stun, root, silence, fear, charm, taunt, sleep or suppression, and the damage they name), and the rules use
that. Against it 4.27.0 breaks a rule 2,254 times in 13,680 random drafts, and 4.28.0 never.

- **Crowd control.** Blitzcrank, Nasus, Norra, Ornn and Rek'Sai counted in full although they only knock up, pull or
  slow, or silence for half a second. Aurelion Sol, Ekko, Garen, Heimerdinger, Irelia, Kassadin, Rengar, Soraka, Urgot
  and Viego did not count although they stop a champion for a second or longer. Lockdown under a second, or through a
  trap, a wall, a mark or a zone (Caitlyn, Jhin, Jinx, Vayne, Viktor...), is half an enemy. Rell and Kennen are no
  longer a reason for Cleanse.
- **Damage for the boots.** Karma or Nautilus outside the support slot count as magic. Irelia, Jax, Kai'Sa, Kog'Maw,
  Shyvana, Varus, Volibear, Warwick and Yone are half physical and half magic. Armor in the last two items no longer
  stands in for armor boots against four physical enemies, because it comes too late.
- **Bone Plating or Second Wind.** Lane opponents counted twice, so two who poke outweighed three who dive. The number
  in the team decides now, then who is met early, and a dive wins a tie. Second Wind stays against more divers only
  where the usual page has it and Bone Plating there won over 0.5 points less in measured games.
- **Items.** The slot of an item that nobody calls for goes to a need that had found no room.

Every way five enemies in five lanes can add up was run once: how many deal physical damage, deal magic damage, lock
down, dive or burst, harass, and heal, 0 to 5 of each. That is 15,491 combinations, each with every champion in every
lane (3.4 million drafts, a random team of that kind each time), and no rule broke. About 4% of the pairs have no
team, because it would need the same champion twice. Not complete but sampled from the same combinations: a fed enemy
(1.7 million), one to four enemies known (0.8 million) and a marked threat (0.8 million).

| 6,840 random drafts, one in four with a fed enemy | 4.27.0 | 4.28.0 |
|---|---|---|
| Defensive boots in place of offensive ones | 46% | 46% |
| Bone Plating | 51% | 57% |
| Second Wind | 28% | 28% |
| Barrier | 14% | 15% |
| Cleanse | 7.5% | 7.0% |

- The boots of 13% of these drafts change, the runes of 18%, the items of 16% and the spells of 1%.
- Judgement: every limit, half an enemy for brief lockdown and for mixed damage, and who dives or harasses. The
  numbers above show that the engine follows its rules, not that the builds win more.

## Since 4.29.0: compared with the first engine

A real match, Ezreal against Nasus, Zed, Yone, Ashe and Seraphine, got Second Wind and offensive boots. The
engine as first uploaded (4.7.0) gave Perseverance, Cleanse and tenacity boots there. The checks above did not
see it, because they test that the engine follows its rules, and these rules were wrong. So every version was
run on the same random drafts, eight for every champion and lane. How often a clear need was answered:

| | 4.7.0 | 4.18.0 | 4.19.0 | 4.24.0 | 4.28.1 | 4.29.0 |
|---|---|---|---|---|---|---|
| Heavy crowd control: tenacity boots | 73% | 73% | 45% | 44% | 48% | 100% |
| Heavy crowd control: Cleanse on a carry | 84% | 84% | 38% | 38% | 36% | 85% |
| Heavy crowd control: Perseverance | 99% | 96% | 83% | 25% | 25% | 100% |
| Four physical, little crowd control: armor boots | 94% | 94% | 64% | 69% | 86% | 100% |
| Three divers, little crowd control: Bone Plating | 9% | 10% | 33% | 42% | 88% | 98% |
| Three divers: survival item, marksman | 53% | 52% | 66% | 52% | 49% | 85% |
| Three divers: survival item, mage | 98% | 69% | 66% | 70% | 71% | 99% |
| Three who heal: anti-heal | 87% | 94% | 97% | 99% | 99% | 98% |
| Three who shield: anti-shield item | 81% | 72% | 73% | 89% | 87% | 65% |
| First two items untouched | 76% | 91% | 91% | 91% | 91% | 91% |

What the rules are now:

- **Heavy crowd control** is three of the five who can hold a player by what their abilities do, or one who can
  and is fed. It brings tenacity boots, Perseverance and, for carries, Cleanse together, before physical damage:
  a carry who is held dies with armor too. Nasus' slow counts as a whole enemy, Nami's and Kog'Maw's as half.
- **Much physical damage and little crowd control** brings armor boots, and Bone Plating when enemies dive.
- **Who dives or bursts** is read from the abilities as well, not only from the tag.
- **A dived carry survives first.** Guardian Angel, Immortal Shieldbow or Zhonya's Hourglass comes before an
  item that cuts shields. With two counter items at most, that one is a spare more often than before.
- **Two who dive outrank any number who poke**, except for tanks.

Not taken back from 4.7.0: it swapped a rune in every draft, gave Perseverance in about nine of ten whatever the
enemy team, changed the first two items in a quarter of the drafts, and had no limit on counter items.

### What every ability does to a carry

Crowd control is now counted from one table, `web/engine/champion-kits.js`: every passive and ability of all 144
champions, read one by one from the guides, with what it does to a carry who wants to get away, how strong, how long
and on what condition. The four hand-made lists it replaces are gone. `tests/champion-kits.test.mjs` compares every
line, percentage and duration with the ability texts in `tests/ability-texts.json`, and finds a stun, root, charm,
fear, taunt, sleep, silence or suppression the table leaves out. The daily sync reports a new champion and any
ability whose sentences about control or movement changed.

- One second or more of stun, root, charm, fear, taunt, sleep or suppression is a whole enemy, also when it needs a
  mark or a full bar the champion sets up alone (Seraphine, Jhin, Kennen, Syndra).
- Under a second, only through a trap, a wall or a second enemy, or silence alone is half an enemy.
- A slow of 60% for two seconds is half an enemy, and one of five seconds (Nasus) a whole one.
- Knock-ups and pulls count as none, since neither tenacity nor Cleanse answers them.
- Against 4.28.1, Nasus, Jhin, K'Sante, Kennen and Singed count more (whole), and Nami, Kog'Maw and Norra (half);
  Cho'Gath, Garen, Kassadin and Soraka count less, as they silence (Soraka roots only who stays in her zone).

Known limits. Tenacity shortens slows by an older item text; whether Cleanse removes slows is not known, so a slow
alone never brings it. Neither answers knock-ups (Yone, Yasuo), and Cleanse does not remove Zed's Death Mark.
Strong players hardly ever run Perseverance on marksmen, so no win rate tells whether it wins more there. The
limits are judgement.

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
