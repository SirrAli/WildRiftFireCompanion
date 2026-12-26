"""Read the lane guides and countered-by lists on a WildRiftFire champion page.

A page holds one guide per lane. Every block of a guide carries the same data-guide-id, and the
guide selector says which lane each id is for. Pages for one lane have an empty selector and
name the lane under "Recommended Role"; the first guide is the main one (Kayn has one per form).
"""
import re

from bs4 import BeautifulSoup

LANE_BY_LABEL = {
    "solo": "Baron", "baron": "Baron", "jungle": "Jungle", "mid": "Mid",
    "duo": "Dragon", "dragon": "Dragon", "adc": "Dragon", "support": "Support",
}
# Spellings on the site that differ from the database.
ALIASES = {"eyeballcollector": "Eyeball Collection", "staffofflowingwater": "Staff of Flowing Waters"}
MIN_COUNTERS = 3
# The site's headings for its situational swaps, and the engine's names for the same threats.
SITUATIONS = {
    "vshealing": "healing", "vstankshealing": "healing", "vsshielding": "shields",
    "vscrowdcontrol": "cc", "vsburstdamage": "burst", "vsabilitypower": "ap", "vstanks": "tanks",
    "vscriticalstrikedamage": "crit", "vscritialstrikedamage": "crit",
}
RUNE_SITUATIONS = {**SITUATIONS, "vspoke": "poke", "vssquishies": "squishies"}
SPELL_SITUATIONS = {**SITUATIONS, "vsassassins": "assassins"}


def norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _index(names):
    by_norm = {norm(n): n for n in names}
    by_norm.update({k: v for k, v in ALIASES.items() if norm(v) in by_norm})
    return by_norm


class Lookups:
    """Names the app knows. A guide that uses any other name is not usable by the app."""

    def __init__(self, db, boot_t2_to_t3):
        runes = db.get("runes") or {}
        self.items = _index(i["name"] for i in db.get("items", []))
        self.keystones = _index(k["name"] for k in runes.get("keystones", []))
        self.minors = _index(
            e.split(" (")[0].strip() for rows in (runes.get("trees") or {}).values() for row in rows for e in row
        )
        self.spells = _index(s["name"] for s in db.get("spells", []))
        self.champions = {}
        for c in db.get("champions", []):
            self.champions[norm(c["name"])] = self.champions[norm(c.get("slug"))] = c["name"]
        self.t2_to_t3 = boot_t2_to_t3
        self.t3_to_t2 = {v: k for k, v in boot_t2_to_t3.items()}


def _lane(text):
    return LANE_BY_LABEL.get((text or "").strip().lower().split(" ")[0])


def _names(block, selector):
    return [e.get_text(" ", strip=True) for e in block.select(f"{selector} .name")]


def _skill_order(block):
    rows = {}
    for ul in block.select(".skills-mod__abilities__row ul[data-row]"):
        img = ul.find("img")
        key = {"1": "Q", "2": "W", "3": "E"}.get(ul["data-row"])
        if img and key:
            rows[img.get("alt")] = key
    order = [rows.get(i.get("alt")) for i in block.select(".skills-mod__quick__order img")]
    return " > ".join(order) if sorted(filter(None, order)) == ["E", "Q", "W"] else ""


def _situational(blocks, known):
    """{threat: [item given up, item bought]} from the guide's situational swaps, without boots and runes."""
    swaps = {}
    for section in blocks.select(".section.situation"):
        title = section.select_one("span.situation")
        threat = SITUATIONS.get(norm(title.get_text())) if title else None
        pair = [known.items.get(norm(e.get_text(" ", strip=True))) for e in section.select(".name")]
        is_boot = any(n in known.t2_to_t3 or n in known.t3_to_t2 for n in pair)
        if threat and len(pair) == 2 and all(pair) and not is_boot:
            swaps.setdefault(threat, pair)
    return swaps


def _situational_runes(blocks, known):
    """{threat: [rune given up, rune taken]} from the guide's situational swaps."""
    swaps = {}
    for section in blocks.select(".section.situation"):
        title = section.select_one("span.situation")
        threat = RUNE_SITUATIONS.get(norm(title.get_text())) if title else None
        pair = [known.minors.get(norm(n)) for n in _names(section, "")]
        if threat and len(pair) == 2 and all(pair):
            swaps.setdefault(threat, pair)
    return swaps


def _situational_spells(blocks, known):
    """{threat: [spell given up, spell taken]} from the guide's situational swaps."""
    swaps = {}
    for section in blocks.select(".section.situational-spells"):
        title = section.select_one(".sit-spells-tooltip")
        threat = SPELL_SITUATIONS.get(norm(title.get("title"))) if title else None
        for slot in section.select(".sit-slot"):
            pair = [known.spells.get(norm(n)) for n in _names(slot, "")]
            if threat and len(pair) == 2 and all(pair):
                swaps.setdefault(threat, pair)
    return swaps


def _build(blocks, known):
    """The guide's build, or None when any part is missing or unknown to the app."""
    core, boots, unknown = [], "", []

    def boot_t2(name):
        return name if name in known.t2_to_t3 else known.t3_to_t2.get(name, "")

    final = _names(blocks, ".section.final")
    # Some guides pair the boots with an active item, listed under Boots and again as the last icon
    # of the final build. It is not one of the five core items (Graves buys Galeforce as both).
    with_boots = {norm(n) for n in _names(blocks, ".section.boots") if not boot_t2(known.items.get(norm(n), ""))}
    if final and norm(final[-1]) in with_boots:
        final.pop()
    for raw in final:
        name = known.items.get(norm(raw))
        if not name:
            unknown.append(raw)
        elif boot_t2(name):
            boots = boots or boot_t2(name)
        elif name not in core:
            core.append(name)
    for raw in _names(blocks, ".section.boots"):
        boots = boots or boot_t2(known.items.get(norm(raw), ""))

    runes = _names(blocks, ".section.runes")
    keystone = known.keystones.get(norm(runes[0])) if runes else None
    minors = [known.minors.get(norm(r)) for r in runes[1:]]
    spells = [known.spells.get(norm(s)) for s in _names(blocks, ".section.spells")]
    unknown += [r for r, k in zip(runes, [keystone, *minors]) if not k]
    if unknown or len(core) != 5 or not boots or len(minors) != 4 or len(spells) != 2 or None in spells:
        return None, unknown
    build = {
        "core": core,
        "bootT2": boots,
        "bootT3": known.t2_to_t3[boots],
        "runes": {"keystone": keystone, "primary": minors[:3], "secondary": minors[3]},
        "spells": spells,
        "situational": _situational(blocks, known),
        "situationalRunes": _situational_runes(blocks, known),
        "situationalSpells": _situational_spells(blocks, known),
    }
    skill_order = _skill_order(blocks)
    if skill_order:
        build["skillOrder"] = skill_order
    return build, []


def parse_guides(html, known):
    """{lane: {"build": build or None, "counters": [names], "unknown": [names]}}, in page order."""
    soup = BeautifulSoup(html, "html.parser")
    lanes = {}
    for tab in soup.select(".wf-champion__guide-selector [data-guide-id]"):
        lane = _lane(tab.get_text(" ", strip=True))
        if lane:
            lanes[tab["data-guide-id"]] = lane
    blocks = {}
    for b in soup.select(".data-block[data-guide-id]"):
        blocks.setdefault(b["data-guide-id"], []).append(b)
    if not lanes and blocks:
        for info in soup.select(".additional-info > div"):
            title, data = info.select_one(".title"), info.select_one(".data")
            if title and data and "role" in title.get_text().lower():
                lane = _lane(data.get_text(" ", strip=True))
                if lane:
                    lanes[next(iter(blocks))] = lane
    out = {}
    for gid, lane in lanes.items():
        if gid not in blocks or lane in out:
            continue
        guide = BeautifulSoup("".join(str(b) for b in blocks[gid]), "html.parser")
        build, unknown = _build(guide, known)
        counters = []
        for a in guide.select(".counters-mod.counters a[href*='/guide/']"):
            name = known.champions.get(norm(a["href"].rstrip("/").split("/")[-1])) or known.champions.get(norm(a.get("title")))
            if name and name not in counters:
                counters.append(name)
        out[lane] = {"build": build, "counters": counters, "unknown": unknown}
    return out


# Same labels and order as computeCustomSustainSummary in wrf_companion.html.
SUSTAIN_ITEMS = {
    "Bloodthirster": "Bloodthirster (+15% LS)",
    "Blade of the Ruined King": "BotRK (+12% LS)",
    "Mercurial Scimitar": "Mercurial Scimitar (+10% LS + Cleanse)",
    "Sundered Sky": "Sundered Sky Heal",
    "Warmog's Armor": "Warmog's Regen",
    "Diadem of Songs": "Diadem Aura",
    "Rod of Ages": "Rod of Ages Eternity",
    "Riftmaker": "Riftmaker Omnivamp",
    "Maw of Malmortius": "Maw Lifeline (+10% Omni)",
    "Immortal Shieldbow": "Shieldbow Lifeline",
    "Guardian Angel": "Guardian Angel Revive",
    "Zhonya's Hourglass": "Zhonya's Stasis",
    "Banshee's Veil": "Banshee's Spell Shield",
    "Sterak's Gage": "Sterak's (+20% Tenacity)",
    "Edge of Night": "Edge of Night (Spell Shield)",
}
SUSTAIN_BOOTS = {
    "Immortal Treads": "Immortal Treads (5–10% Omni)",
    "Gunmetal Greaves": "Gunmetal Greaves (+5% LS)",
    "Chainlaced Crushers": "Chainlaced Crushers (30% Tenacity)",
    "Armored Advance": "Armored Advance (-10% AA)",
}
SUSTAIN_RUNES = {
    "Legend: Bloodline": "Legend: Bloodline (1–7% Omni)",
    "Legend: Alacrity": "Legend: Alacrity (+3–18% AS)",
    "Conqueror": "Conqueror",
    "Fleet Footwork": "Fleet Footwork",
    "Second Wind": "Second Wind Regen",
    "Perseverance": "Perseverance (+10% Tenacity)",
}


def sustain_text(build):
    runes = build["runes"]
    picked = {runes["keystone"], *runes["primary"], runes["secondary"]}
    parts = [label for item, label in SUSTAIN_ITEMS.items() if item in build["core"]]
    parts += [SUSTAIN_BOOTS[build["bootT3"]]] if build["bootT3"] in SUSTAIN_BOOTS else []
    parts += [label for rune, label in SUSTAIN_RUNES.items() if rune in picked]
    return " + ".join(parts) or runes["keystone"]


def apply_guides(champ, guides, source):
    """Merge parsed guides into a champion. Anything the page lacks keeps its previous data."""
    main_lane = champ["lanes"][0]
    counters = {}
    for lane, g in guides.items():
        names = [n for n in g["counters"] if n != champ["name"]]
        if len(names) >= MIN_COUNTERS:
            counters[lane] = names
        if not g["build"]:
            continue
        main_build = champ.get("build") or {}
        prev = main_build if lane == main_lane else (champ.get("altBuilds") or {}).get(lane) or {}
        new = {
            "sustain": "", "skillOrder": main_build.get("skillOrder", ""), "bootNote": "",
            **prev, **g["build"], "verified": True, "source": source,
        }
        # The page has no sustain text. Keep the written one only while the build it describes stands.
        changed = any(prev.get(k) != new[k] for k in ("core", "bootT3", "runes"))
        if changed or new["sustain"] in ("", new["runes"]["keystone"]):
            new["sustain"] = sustain_text(new)
        if lane == main_lane:
            champ["build"] = new
        else:
            champ.setdefault("altBuilds", {})[lane] = new
    if counters:
        by_lane = {k: v for k, v in (champ.get("counteredByLane") or {}).items() if k in champ["lanes"]}
        by_lane.update(counters)
        champ["counteredByLane"] = by_lane
        order = sorted(by_lane, key=lambda ln: ln != main_lane)
        champ["counteredBy"] = list(dict.fromkeys(n for ln in order for n in by_lane[ln]))
    return guides


# Sentences that say what an ability does to someone who wants to get away.
CONTROL = re.compile(
    r"stun|root|silenc|charm|fear|taunt|asleep|suppress|knock|airborne|pull|drag|slow|immobiliz|polymorph|blind"
    r"|into the air|dash|leap|blink|jump|lunge|vault|charge|untargetable", re.I)


def ability_texts(html):
    """Every ability on a champion page as [key, name, text]; P is the passive and 4 the ultimate."""
    out = []
    for block in BeautifulSoup(html or "", "html.parser").select(".statsBlock.abilities .statsBlock__block"):
        key = block.select_one(".name span").get_text(strip=True)
        name = block.select_one(".name").get_text(" ", strip=True)[len(key):].strip()
        text = " ".join(p.get_text() for p in block.select(".lower p")) or block.select_one(".lower").get_text(" ")
        out.append([key, name, re.sub(r"\s+", " ", text).strip()])
    return out


def control_sentences(texts):
    return {s for _, _, text in texts for s in re.split(r"(?<=[.!?])\s+", text) if CONTROL.search(s)}


def changed_controls(known, texts):
    """Names of the abilities whose control sentences differ from the ones the table was read from."""
    before, now = control_sentences(known), control_sentences(texts)
    return sorted({name for rows, other in ((texts, before), (known, now)) for key, name, text in rows
                   if control_sentences([[key, name, text]]) - other})
