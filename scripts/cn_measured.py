"""Measured results from the official Chinese server: lane matchups, rune pages and item cores.

The server publishes yesterday's Diamond+ numbers, one address per champion. One day is noisy, so
the database keeps a running average in which a day loses half its weight every HALF_LIFE_DAYS.

    champion["measured"][lane] = {
        "vs":    {opponent: [win %, weight]},          this champion's wins against that lane opponent
        "runes": [[[keystone, 3 primary, secondary], win %, weight], ...]
        "cores": [[[first, second, third item], win %, weight], ...]
    }

A weight is the share of the champion's games in that lane (in %) added up over the averaged days,
so a matchup seen in 5% of games settles near 5 * 10.6 = 53.
"""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

BASE = "https://mlol.qt.qq.com/go/lgame_battle_info/"
KINDS = {
    "vs": ("hero_counter_point", "counter_point", "hero_id"),
    "runes": ("hero_equip_rune", "rune", "rune_ids"),
    "cores": ("hero_equip_core", "core_equip", "equip_id"),
}
DIAMOND = "1"
# Not the same numbering as the win rate list, where 4 is Support and 5 is Jungle.
LANES = {"1": "Mid", "2": "Baron", "3": "Dragon", "4": "Jungle", "5": "Support"}
HALF_LIFE_DAYS = 7
# For a champion hardly anyone plays the server keeps answering with the last day it had.
MAX_AGE_DAYS = 30
DROP_BELOW = {"vs": 0.5, "runes": 3, "cores": 3}

# The first six digits of a rune id.
RUNES = {
    "572111": "Grasp of the Undying", "572112": "Conqueror", "572113": "Electrocute", "572114": "Aery",
    "572115": "Phase Rush", "572116": "Fleet Footwork", "572118": "Font of Life", "572120": "Lethal Tempo",
    "572122": "First Strike", "572123": "Empowerment", "572124": "Arcane Comet", "572126": "Dark Harvest",
    "572127": "Ice Overlord", "572129": "Guardian", "572211": "Brutal", "572212": "Cut Down",
    "572213": "Scorch", "572215": "Gathering Storm", "572217": "Sudden Impact", "572220": "Last Stand",
    "572221": "Legend: Alacrity", "572223": "Legend: Bloodline", "572224": "Coup de Grace",
    "572225": "Battle Zeal", "572226": "Legend: Haste", "572312": "Bone Plating", "572316": "Perseverance",
    "572318": "Second Wind", "572320": "Nullifying Orb", "572322": "Revitalize",
    "572323": "Courage of the Colossus", "572324": "Overgrowth", "572326": "Unshakeable",
    "572412": "Manaflow Band", "572414": "Triumph", "572415": "Demolish", "572416": "Botanist",
    "572417": "Nimbus Cloak", "572418": "Transcendence", "572421": "Hextech Flashtraption",
    "572424": "Axiom Arcanist", "572425": "Celerity", "572427": "Absolute Focus",
    "572514": "Empowered Attack", "572515": "Cheap Shot", "572516": "Eyeball Collection",
    "572518": "Zombie Ward", "572520": "Ixtali Seedjar", "572523": "Chain Assault", "572524": "Tyrant",
    "572526": "Relentless Hunter", "572527": "Hubris",
}

ITEMS = {
    "2118": "Whispering Circlet", "2119": "Diadem of Songs", "2141": "Liandry's Torment", "2143": "Lich Bane",
    "2144": "Void Staff", "2145": "Rabadon's Deathcap", "2146": "Rylai's Crystal Scepter",
    "2147": "Rod of Ages", "2148": "Luden's Echo", "2149": "Morellonomicon", "2150": "Iceborn Gauntlet",
    "2151": "Nashor's Tooth", "2154": "Seraph's Embrace", "2155": "Harmonic Echo", "2158": "Infinity Orb",
    "2160": "Staff of Flowing Waters", "2161": "Edge of Night", "2163": "Imperial Mandate",
    "2164": "Black Mist Scythe", "2165": "Bulwark of the Mountain", "2167": "Cosmic Drive",
    "2168": "Riftmaker", "2170": "Oceanid's Trident", "2172": "Horizon Focus", "2180": "Malignance",
    "2183": "Hollow Radiance", "2185": "Dusk and Dawn", "2186": "Banshee's Veil", "2187": "Cryptbloom",
    "2188": "Echoes of Helia", "2237": "Hexoptics C44", "2238": "Yun Tal Wildarrows",
    "2239": "Fiendhunter Bolts", "2240": "Statikk Shiv", "2242": "Blade of the Ruined King",
    "2243": "Bloodthirster", "2244": "Trinity Force", "2245": "Infinity Edge", "2246": "Maw of Malmortius",
    "2249": "Mortal Reminder", "2250": "Rapid Firecannon", "2251": "Runaan's Hurricane",
    "2252": "Chempunk Chainsword", "2255": "Youmuu's Ghostblade", "2256": "Duskblade of Draktharr",
    "2257": "Death's Dance", "2259": "Guardian Angel", "2260": "Phantom Dancer", "2263": "Muramana",
    "2266": "Wit's End", "2267": "Essence Reaver", "2269": "Serylda's Grudge", "2271": "Navori Quickblades",
    "2272": "Divine Sunderer", "2274": "Serpent's Fang", "2278": "Lord Dominik's Regard",
    "2279": "Immortal Shieldbow", "2280": "The Collector", "2281": "Spear of Shojin", "2285": "Terminus",
    "2286": "Eclipse", "2287": "Sundered Sky", "2288": "Stormrazor", "2289": "Black Cleaver",
    "2291": "Guinsoo's Rageblade", "2292": "Kraken Slayer", "2293": "Stridebreaker", "2294": "Goredrinker",
    "2296": "Galeforce", "2297": "Mercurial Scimitar", "2341": "Sunfire Aegis", "2344": "Warmog's Armor",
    "2345": "Randuin's Omen", "2346": "Dead Man's Plate", "2348": "Thornmail", "2350": "Sterak's Gage",
    "2352": "Ardent Censer", "2356": "Fimbulwinter", "2357": "Frozen Heart", "2358": "Force of Nature",
    "2361": "Dawnshroud", "2362": "Amaranth's Twinguard", "2363": "Mantle of the Twelfth Hour",
    "2366": "Heartsteel", "2367": "Titanic Hydra", "2372": "Zeke's Convergence", "2373": "Kaenic Rookern",
    "2374": "Yordle Trap", "2375": "Hullbreaker", "2377": "Radiant Virtue", "2378": "Overlord's Bloodmail",
    "2379": "Knight's Vow", "2380": "Locket of the Iron Solari", "2381": "Shurelya's Battlesong",
    "2383": "Gargoyle Stoneplate", "2385": "Hextech Rocketbelt", "2386": "Zhonya's Hourglass",
    "2387": "Mikael's Blessing", "2701": "Stormsurge", "2704": "Abyssal Mask", "2803": "Unending Despair",
    "2804": "Blackfire Torch", "2806": "Experimental Hexplate", "2963": "Bloodletter's Curse",
}


def parse(kind, payload, champions):
    """(stats date, {lane: [[key, win %, share %], ...]}) for the Diamond+ rows of one answer."""
    _, rows_key, id_key = KINDS[kind]
    data = payload.get("data") or []
    rows = data if isinstance(data, list) else data.get("classic") or []
    day, lanes = "", {}
    for row in rows:
        if str(row.get("rank_level")) != DIAMOND:
            continue
        day = str(row.get("dtstatdate") or "")
        for number, entries in (row.get(rows_key) or {}).items():
            out = []
            for e in entries:
                key = _key(kind, str(e[id_key]), champions)
                win, share = float(e["win_rate"]) * 100, float(e["appear_rate"]) * 100
                if key and 0 <= win <= 100 and 0 < share <= 100:
                    out.append([key, win, share])
            if number in LANES and out:
                lanes[LANES[number]] = out
    return day, lanes


def _key(kind, raw, champions):
    """App names for the ids, or None when the app does not know one of them."""
    if kind == "vs":
        return champions.get(raw)
    parts = raw.split(",")
    names = [RUNES.get(p[:6]) for p in parts] if kind == "runes" else [ITEMS.get(p) for p in parts]
    return names if None not in names and len(names) == (5 if kind == "runes" else 3) else None


def _date(day):
    return date(int(day[:4]), int(day[4:6]), int(day[6:]))


def _age(day, today):
    return (_date(today) - _date(day)).days


def drop_old(champ, today):
    """Forget numbers of a kind that has not been published for MAX_AGE_DAYS."""
    measured = champ.get("measured") or {}
    days = measured.get("days") or {}
    for kind in [k for k, day in days.items() if _age(day, today) > MAX_AGE_DAYS]:
        del days[kind]
        for lane in [k for k in measured if k != "days"]:
            measured[lane].pop(kind, None)
    if not days:
        champ.pop("measured", None)


def merge(champ, kind, day, lanes):
    """Add one day to the running averages. A day that is already in is ignored."""
    if len(day) != 8 or not day.isdigit():
        return False
    measured = champ.setdefault("measured", {})
    days = measured.setdefault("days", {})
    last = days.get(kind)
    if last and day <= last:
        return False
    keep = 0.5 ** (_age(last, day) / HALF_LIFE_DAYS) if last else 0
    days[kind] = day
    for lane in {*lanes, *(k for k in measured if k != "days")}:
        slot = measured.setdefault(lane, {})
        old = slot.get(kind) or ({} if kind == "vs" else [])
        pairs = old.items() if kind == "vs" else ((tuple(k), v) for k, *v in old)
        merged = {k: [w, weight * keep] for k, (w, weight) in pairs}
        for key, win, share in lanes.get(lane, []):
            k = key if kind == "vs" else tuple(key)
            w0, n0 = merged.get(k, [0, 0])
            merged[k] = [(w0 * n0 + win * share) / (n0 + share), n0 + share]
        rows = sorted(((k, round(w, 2), round(n, 2)) for k, (w, n) in merged.items() if n >= DROP_BELOW[kind]),
                      key=lambda r: (-r[2], str(r[0])))
        slot[kind] = {k: [w, n] for k, w, n in rows} if kind == "vs" else [[list(k), w, n] for k, w, n in rows]
    return True


def fetch(session, headers, kind, hero_id):
    url = f"{BASE}{KINDS[kind][0]}?hero_id={hero_id}"
    for attempt in range(3):
        try:
            r = session.get(url, headers={**headers, "Referer": "https://lolm.qq.com/"}, timeout=20)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        time.sleep(1 + attempt)
    return None


def sync(session, headers, db, save_day_to=None):
    """Fetch yesterday's numbers for every champion. Returns the share of champions with matchups.

    save_day_to writes that day on its own, in the shape eval/measure.mjs reads as RESULTS, unless
    the database already had it.
    """
    champions = {str(c["heroId"]): c["name"] for c in db["champions"] if c.get("heroId")}
    jobs = [(c, kind) for c in db["champions"] if c.get("heroId") for kind in KINDS]
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda j: fetch(session, headers, j[1], j[0]["heroId"]), jobs))
    parsed = [(champ, kind, *parse(kind, payload, champions))
              for (champ, kind), payload in zip(jobs, answers) if isinstance(payload, dict)]
    parsed = [p for p in parsed if p[3] and len(p[2]) == 8 and p[2].isdigit()]
    today = max((day for _, _, day, _ in parsed), default="")
    parsed = [p for p in parsed if _age(p[2], today) <= MAX_AGE_DAYS]
    new, only_today = 0, {}
    for champ, kind, day, lanes in parsed:
        added = merge(champ, kind, day, lanes)
        if day == today:
            new += added
            merge(only_today.setdefault(champ["name"], {}), kind, day, lanes)
    if today:
        for champ in db["champions"]:
            drop_old(champ, today)
    if save_day_to and new:
        with open(save_day_to, "w", encoding="utf-8") as f:
            json.dump({name: c["measured"] for name, c in only_today.items()}, f, ensure_ascii=False)
    current = sum(kind == "vs" and day == today for _, kind, day, _ in parsed)
    print(f"  Measured results of {today or 'no day'}: {current}/{len(champions)} champions, {new} running averages moved on")
    return current / max(1, len(champions))
