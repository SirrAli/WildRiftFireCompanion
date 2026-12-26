// What every champion's passive and abilities do to a carry who wants to get away, read one by one from the
// ability texts of the guides (patch 7.3, highest rank). The engine counts crowd control from this table and
// not from the champion's class: Nasus is tagged as a tank, but his slow is the danger.
//
// One line per effect: "<ability> <effect> [<strength>%] [<seconds>s] [note]". Ability P is the passive, 4 the
// ultimate, 1 to 3 the basic abilities.
//   stun root charm fear taunt sleep polymorph   hold a champion; tenacity shortens them, Cleanse removes them
//   silence                                      no abilities, so no dash, but walking still works
//   suppress                                     only Quicksilver answers it
//   blind                                        attacks miss
//   air                                          knock-ups, knock-backs and pulls: nothing shortens or removes them
//   slow                                         tenacity shortens it
//   trap                                         an area or a duel nobody walks out of
//   dash                                         jumps at or near an enemy
// Notes:
//   "always"      every attack does it          "fades"   strongest at first, then less and less
//   "own: …"      the champion sets it up alone, so it counts in full
//   "if: …"       needs terrain, a second enemy, a trap or someone who stays in the area: half
//   "rare: …"     hardly ever happens to a carry: not counted
const CHAMPION_KITS = {
  Aatrox: ['1 air 0.25s', '2 slow 25% 1.5s', '2 air if: stays in the area', '3 dash'],
  Ahri: ['3 charm 2s', '4 dash'],
  Akali: ['1 slow 50% 0.5s', '3 dash', '4 dash'],
  Akshan: ['3 dash'],
  Alistar: ['1 air 1s', '2 air', '2 dash', '3 stun 1s own: five hits of Trample'],
  Ambessa: ['P dash', '3 slow 99% 1s fades', '4 suppress 1s', '4 stun 0.4s', '4 dash'],
  Amumu: ['1 stun 1s', '1 dash', '3 slow 10% 0.5s', '4 stun 1.5s'],
  Annie: ['P stun 1s own: every fifth cast', '4 air'],
  Ashe: ['P slow 30% 2s always', '2 slow', '4 stun 3.5s'],
  'Aurelion Sol': ['3 air', '4 stun 1s', '4 slow 50% 1s'],
  Aurora: ['3 slow 80% 1s fades', '4 slow 30% 2s', '4 slow 50% 2s if: crosses the edge', '4 dash'],
  Bard: ['P slow 25% 1s', '1 slow 60% 1.7s', '1 stun 1.7s if: a second enemy or a wall behind'],
  Blitzcrank: ['1 air', '3 air', '4 silence 0.5s'],
  Brand: ['1 stun 1.75s own: target is ablaze', '4 slow 50%'],
  Braum: ['P stun 1.75s own: four hits', '1 slow 70% 2s', '4 air 1.5s', '4 slow 60% 4s if: stays in the area'],
  Caitlyn: ['2 root 1.5s if: steps into a trap', '3 slow 50% 1.5s'],
  Camille: ['2 slow 80% 2s fades', '3 stun 0.75s', '3 dash', '4 trap 3s', '4 dash'],
  "Cho'Gath": ['1 air 1s', '1 slow 60% 1.5s', '2 silence 2s', '3 slow 45% fades'],
  Corki: [],
  Darius: ['2 slow 90% 1s', '3 air', '3 slow 40% 1.5s', '4 dash'],
  Diana: ['3 dash', '4 slow 20% 2s'],
  'Dr. Mundo': ['1 slow 40% 2s'],
  Draven: ['3 air', '3 slow 40% 2s'],
  Ekko: ['1 slow 60%', '2 slow 40% 1.5s', '2 stun 2.25s own: enters his sphere', '3 dash'],
  Evelynn: ['2 slow 65% 1.75s', '2 charm 1.75s own: waits 2.5 seconds', '3 dash'],
  Ezreal: [],
  Fiddlesticks: ['P fear own: an Effigy', '1 fear 1.6s', '3 slow 50% 1.25s', '3 silence', '4 dash'],
  Fiora: ['1 dash', '2 slow 50% 1.5s', '2 stun 1.5s rare: only when she parries a stun or root', '3 slow 30% 1s'],
  Fizz: ['1 dash', '3 slow 55% 2s', '3 dash', '4 air', '4 slow 80%'],
  Galio: ['2 taunt 1.5s own: held', '3 air 0.75s', '3 dash', '4 air 0.75s'],
  Garen: ['1 silence 1.5s'],
  Gnar: ['1 slow 50% 2s', '2 stun 1.25s own: as Mega Gnar', '3 slow 80%', '3 dash', '4 air', '4 slow 45% 1.75s', '4 stun 1.75s if: hits a wall'],
  Gragas: ['1 slow 45% 2s', '3 stun 1s', '3 dash', '4 air'],
  Graves: ['2 slow 50% 0.5s'],
  Gwen: ['3 dash', '4 slow 45% 1.5s'],
  Hecarim: ['3 air', '3 dash', '4 fear 1.5s', '4 dash'],
  Heimerdinger: ['3 slow 35% 2s', '3 stun 1.25s', '4 stun', '4 slow 40%'],
  Hwei: ['1 slow 30% if: stays in the area', '3 fear 1.375s', '3 root 2s', '3 air', '3 slow 70% 1.25s fades', '4 slow 10% 3s own: stacks every quarter second'],
  Irelia: ['1 dash', '3 stun 1s', '4 slow 90% 1s'],
  Janna: ['1 air', '4 air'],
  'Jarvan IV': ['1 air 0.75s', '1 dash', '2 slow 45% 2s', '4 trap', '4 dash'],
  Jax: ['1 dash', '3 stun 1s'],
  Jayce: ['1 slow 55% 2s', '1 dash', '3 air'],
  Jhin: ['2 root 2s own: hit within the last 4 seconds', '3 slow 30% if: steps on a trap', '4 slow 80% 0.75s'],
  Jinx: ['2 slow 60% 2s', '3 root 1.75s if: steps into a trap'],
  "K'Sante": ['1 slow 80% 0.5s', '1 stun 0.75s', '2 air', '2 stun 1.65s own: charged', '2 dash', '4 air', '4 dash'],
  "Kai'Sa": ['4 dash'],
  Kalista: ['3 slow 45% 2s', '4 air 2s'],
  Karma: ['1 slow 50% 1.5s', '2 root 1.75s own: keeps the tether', '4 slow 35% 1s', '4 air'],
  Kassadin: ['1 silence 1s', '3 slow 90% 1s', '4 dash'],
  Katarina: ['3 dash'],
  Kayle: ['1 slow 50% 2s'],
  Kayn: ['1 dash', '2 slow 90% 1.5s fades', '2 air 1s', '4 dash'],
  Kennen: ['P stun 1.25s own: three marks', '3 dash'],
  "Kha'Zix": ['P slow 25% 2s', '2 slow 60% 2s rare: only when evolved', '3 dash'],
  Kindred: ['2 slow 50% 2s rare: monsters only', '3 slow 50% 1s'],
  "Kog'Maw": ['3 slow 60% 3.5s'],
  'Lee Sin': ['1 dash', '3 slow 60% 4s fades', '4 air 1s'],
  Leona: ['1 stun 1s', '3 root 0.5s', '3 dash', '4 stun 1.75s', '4 slow 80% 1.75s'],
  Lillia: ['3 slow 40% 3s', '4 sleep 2.5s', '4 slow'],
  Lissandra: ['P slow 25% 4s', '1 slow 35% 1.5s', '2 root 1.55s', '3 dash', '4 stun 1.5s', '4 slow 60% 3s'],
  Lucian: [],
  Lulu: ['1 slow 80% 2s fades', '2 polymorph 1.75s', '4 air 0.75s', '4 slow 30%'],
  Lux: ['1 root 2s', '3 slow 45%'],
  Malphite: ['1 slow 35% 3s', '4 air 1.5s', '4 dash'],
  Maokai: ['1 air', '1 slow 0.25s', '2 root 1.25s', '2 dash', '3 slow 30% 3s', '4 root 0.8s'],
  'Master Yi': ['1 dash'],
  Mel: ['3 root 1.5s', '3 slow 30%'],
  Milio: ['1 air', '1 slow 55% 1.5s'],
  'Miss Fortune': ['3 slow 40% 2s if: stays in the area'],
  Mordekaiser: ['3 air', '3 slow 30% 1s', '4 trap 7s'],
  Morgana: ['1 root 2.75s', '4 slow 15% 3s', '4 stun 1.5s own: keeps the chains'],
  Nami: ['1 air 1.5s', '3 slow 30% 1s', '4 air 0.5s', '4 slow 70% 4s'],
  Nasus: ['2 slow 90% 5s'],
  Nautilus: ['P root 1s', '1 air', '1 dash', '3 slow 50% 1.5s fades', '4 stun 2s', '4 air'],
  Nidalee: ['2 dash'],
  Nilah: ['3 dash', '4 slow 10% 3s', '4 air'],
  Nocturne: ['2 slow 20% 2s', '3 fear 2.1s own: keeps the tether', '3 slow 90% 2.1s own: keeps the tether', '4 dash'],
  Norra: ['2 silence 1.5s', '2 slow 80% 0.75s', '3 slow 20% 2s', '4 slow 80% 0.5s'],
  'Nunu & Willump': ['2 air 1.25s', '3 slow 20% 0.5s', '3 root 1.5s own: enough snowballs', '4 slow 95% if: stays in the area'],
  Olaf: ['1 slow 42% 2s', '3 dash'],
  Orianna: ['2 slow 35% 2s', '4 air'],
  Ornn: ['1 slow 55% 2s', '2 air own: attacks a Brittle target', '3 air 1.25s if: rams terrain', '3 dash', '4 slow 40% 2s', '4 air 1s'],
  Pantheon: ['2 stun 1s', '2 dash', '4 slow 50% 2s'],
  Poppy: ['1 slow 40% 1s', '2 slow 25% 2s if: dashes near her', '3 dash', '3 stun 2s if: hits a wall', '4 air 1s'],
  Pyke: ['1 air', '1 slow 90% 1s', '3 stun 1.5s', '3 dash', '4 dash'],
  Rakan: ['2 air 1s', '2 dash', '4 charm 1.5s'],
  Rammus: ['1 air', '1 slow 70% 1s', '3 taunt 2s', '4 slow 50% 4s if: stays in the area', '4 dash'],
  "Rek'Sai": ['2 air 1s', '4 dash'],
  Rell: ['1 stun 0.65s', '2 air', '2 dash', '4 air 2s'],
  Renekton: ['2 stun 1.5s own: 50 Fury', '3 dash'],
  Rengar: ['P dash', '3 slow 90% 1.75s', '3 root 1.75s own: full Ferocity', '4 dash'],
  Riven: ['1 air 0.5s', '1 dash', '2 stun 0.75s', '3 dash'],
  Rumble: ['3 slow 67% 1.5s own: second harpoon', '4 slow 45% if: stays in the area'],
  Ryze: ['2 slow 50% 1.5s', '2 root 1.5s own: target has Flux'],
  Samira: ['3 dash'],
  Senna: ['1 slow 15% 1.5s', '2 root 2.2s'],
  Seraphine: ['3 slow 99% 1.2s', '3 root 1.2s own: echo or an already slowed target', '4 charm 1.75s', '4 slow 40% 1.75s'],
  Sett: ['3 air', '3 slow 50% 0.5s', '3 stun 1s if: an enemy on each side', '4 suppress', '4 slow 99% 1s'],
  Shen: ['1 slow 30% 2s', '3 taunt 1.5s', '3 dash'],
  Shyvana: ['1 slow 30% rare: 100 stacks', '4 air', '4 dash'],
  Singed: ['2 slow 50% 3s if: stays in the area', '3 air', '3 root 2s own: throws into his adhesive', '3 dash'],
  Sion: ['P fear 1s rare: when he dies', 'P slow 90% rare: when he dies', '1 slow 50% 0.25s', '1 air 2s own: charged', '1 stun 2s own: charged', '3 slow 65% 2.5s', '4 stun 1.5s', '4 air 1.5s', '4 dash'],
  Sivir: [],
  Skarner: ['1 slow 45% 1s', '2 slow 25% 1s', '3 air', '3 stun 1.5s if: hits a wall', '3 dash', '4 suppress 1.5s'],
  Smolder: ['2 slow 35% 1.5s', '4 slow 40% 2s'],
  Sona: ['P stun 0.5s own: every third cast', 'P slow 40% 2s', '4 stun 1s', '4 slow 35%'],
  Soraka: ['1 slow 30% 2s', '3 silence 1.5s', '3 root 2s if: stays in the area'],
  Swain: ['2 slow 60% 2.5s', '3 root 1.5s', '3 air', '4 slow'],
  Sylas: ['1 slow 30% 1.5s', '2 dash', '3 stun 0.5s', '3 air 0.5s', '3 dash'],
  Syndra: ['2 slow 25% 1.5s', '3 air', '3 stun 1.25s own: pushes a sphere'],
  Taliyah: ['1 slow 30%', '2 air', '3 slow 20% 0.5s', '3 stun 0.75s if: dashes or is thrown through the stones', '4 air'],
  Talon: ['1 dash', '2 slow 40% 1s'],
  Teemo: ['1 blind 2s', '4 slow 50% 3s if: steps on a trap'],
  Thresh: ['1 stun 1.5s', '1 air', '1 dash', '3 air', '3 slow 35% 1s', '4 slow 99% 2s if: crosses a wall'],
  Tristana: ['2 slow 50% 2s', '2 dash', '4 air'],
  Tryndamere: ['2 slow 40% if: runs away from him', '3 dash'],
  'Twisted Fate': ['2 stun 2s', '2 slow 50% 3s'],
  Twitch: ['2 slow 45% if: stays in the area'],
  Urgot: ['1 slow 60% 1.25s', '3 stun 1.5s', '3 dash', '4 slow 75% 4s fades', '4 fear 1.5s rare: only after an execution'],
  Varus: ['3 slow 25%', '4 root 2s'],
  Vayne: ['3 air', '3 stun 1.5s if: hits a wall'],
  Veigar: ['3 stun 2.5s own: the cage closes around you'],
  "Vel'Koz": ['1 slow 70% 2.5s fades', '3 air 0.75s', '4 slow 20% 2.5s'],
  Vex: ['P fear 0.75s', '3 slow 45% 2s', '4 dash'],
  Vi: ['1 air', '1 dash', '4 air 1.25s', '4 dash'],
  Viego: ['2 stun 1.25s own: charged', '2 dash', '4 slow 99% 0.25s', '4 air', '4 dash'],
  Viktor: ['2 slow 40% 4s if: stays in the area', '2 stun 1.5s if: stays in the area'],
  Vladimir: ['2 slow 40% 2s if: stays in the area', '3 slow 55%'],
  Volibear: ['1 stun 1s', '3 slow 40% 2s', '4 slow 50% 1s fades', '4 dash'],
  Warwick: ['1 dash', '3 fear 1s', '3 slow 90% 1s', '4 suppress', '4 dash'],
  Wukong: ['2 dash', '4 air'],
  Xayah: ['3 root 1.25s if: three feathers behind you'],
  'Xin Zhao': ['1 air 0.75s', '2 slow 50% 1.5s', '3 slow 30% 0.5s', '3 dash', '4 air'],
  Yasuo: ['1 air', '3 dash', '4 air 1.3s', '4 dash'],
  Yone: ['1 air', '1 dash', '3 dash', '4 air', '4 dash'],
  Yunara: ['2 slow 99% 1.5s fades'],
  Yuumi: ['1 slow 65% 1s', '4 slow 10% 1.25s own: more with every wave'],
  Zed: ['3 slow 40% 1.5s', '4 dash'],
  Zeri: ['1 slow 26% 1.5s fades', '2 slow 45% 2s'],
  Ziggs: ['2 air', '3 slow 50% 2s'],
  Zilean: ['1 stun 1.5s own: a second bomb', '3 slow 35%'],
  Zoe: ['3 sleep 2s', '3 slow 30%'],
  Zyra: ['3 root 1.75s', '4 air 1s']
};

const HOLDS = new Set(['stun', 'root', 'charm', 'fear', 'taunt', 'sleep', 'polymorph']);
// Our own lines: a hold shorter than this is over before it decides a fight, a slow has to take most of the
// speed for this long to count, and one that lasts longer still works like a stun.
const FULL_HOLD_SECONDS = 1;
const STRONG_SLOW_PERCENT = 60;
const STRONG_SLOW_SECONDS = 2;
const HOLDING_SLOW_SECONDS = 5;

const readEffect = (line) => {
  const [, ability, effect, percent, seconds, shape, setup] = line
    .match(/^([P1-4]) (\w+)(?: (\d+)%)?(?: ([\d.]+)s)?(?: (always|fades))?(?: (own|if|rare): .+)?$/);
  return { ability, effect, percent: Number(percent) || 0, seconds: Number(seconds) || 0, shape, setup };
};
const CHAMPION_EFFECTS = new Map(Object.entries(CHAMPION_KITS).map(([name, lines]) => [name, lines.map(readEffect)]));

/** What one effect does to someone who wants to walk away: 1, 0.5 or 0. Knock-ups are 0: nothing answers them. */
function holdingWeight({ effect, percent, seconds, shape, setup }) {
  if (setup === 'rare') return 0;
  if (HOLDS.has(effect)) return setup === 'if' || (seconds && seconds < FULL_HOLD_SECONDS) ? 0.5 : 1;
  if (effect === 'silence' || effect === 'suppress') return 0.5;
  if (effect !== 'slow' || setup === 'if') return 0;
  if (shape === 'always') return 0.5;
  if (shape === 'fades' || percent < STRONG_SLOW_PERCENT || seconds < STRONG_SLOW_SECONDS) return 0;
  return seconds >= HOLDING_SLOW_SECONDS ? 1 : 0.5;
}

/**
 * How much crowd control that tenacity, Cleanse or Quicksilver can answer: 1, 0.5 when brief or conditional,
 * or 0. Two different abilities that hold for half count as one whole enemy; a slow adds nothing to a hold.
 */
function lockdownWeight(champObj) {
  const effects = CHAMPION_EFFECTS.get(champObj.name);
  // A champion newer than the table.
  if (!effects) return (champObj.tags || []).includes('cc') ? 1 : 0;
  const best = {};
  for (const e of effects.filter(x => x.effect !== 'slow')) best[e.ability] = Math.max(best[e.ability] || 0, holdingWeight(e));
  const held = Math.min(1, Object.values(best).reduce((n, w) => n + w, 0));
  return Math.max(held, ...effects.filter(e => e.effect === 'slow').map(holdingWeight));
}

/** The longest hold that Cleanse surely removes, in seconds: no slow, knock-up or suppression. */
function cleansableSeconds(champObj) {
  const effects = CHAMPION_EFFECTS.get(champObj.name);
  if (!effects) return lockdownWeight(champObj);
  return Math.max(0, ...effects.filter(e => HOLDS.has(e.effect) && holdingWeight(e) === 1).map(e => e.seconds || FULL_HOLD_SECONDS));
}

const SUPPRESSION_CHAMPS = new Set([...CHAMPION_EFFECTS].filter(([, effects]) => effects.some(e => e.effect === 'suppress')).map(([name]) => name));
