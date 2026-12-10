#!/usr/bin/env python3
"""
WildRiftFire Live Sync Scraper for WildRiftFireCompanion (GitHub Actions)
Scrapes all 144 champion guides from wildriftfire.com using Playwright (Chromium)
and updates master_wr_live.json while validating every item, boot, rune, and spell.
"""

import argparse
import asyncio
import datetime
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

BOOT_T2_TO_T3 = {
    "Berserker's Greaves": "Gunmetal Greaves",
    "Gluttonous Greaves": "Immortal Treads",
    "Mercury's Treads": "Chainlaced Crushers",
    "Plated Steelcaps": "Armored Advance",
    "Boots of Dynamism": "Armorcrusher Boots",
    "Ionian Boots of Lucidity": "Crimson Lucidity",
    "Boots of Mana": "Spellslinger's Shoes",
}

BOOT_T3_TO_T2 = {v: k for k, v in BOOT_T2_TO_T3.items()}

ITEM_ALIASES = {
    "lord dominiks regard": "Lord Dominik's Regard",
    "lord dominiks regards": "Lord Dominik's Regard",
    "lord dominik's regards": "Lord Dominik's Regard",
    "liandrys torment": "Liandry's Torment",
    "rabadons deathcap": "Rabadon's Deathcap",
    "zhonyas hourglass": "Zhonya's Hourglass",
    "banshees veil": "Banshee's Veil",
    "rylais crystal scepter": "Rylai's Crystal Scepter",
    "ludens echo": "Luden's Echo",
    "archangels staff": "Archangel's Staff",
    "seraphs embrace": "Seraph's Embrace",
    "nashors tooth": "Nashor's Tooth",
    "oceanids trident": "Oceanid's Trident",
    "bloodletters curse": "Bloodletter's Curse",
    "guinsoos rageblade": "Guinsoo's Rageblade",
    "runaans hurricane": "Runaan's Hurricane",
    "wits end": "Wit's End",
    "serpents fang": "Serpent's Fang",
    "youmuus ghostblade": "Youmuu's Ghostblade",
    "seryldas grudge": "Serylda's Grudge",
    "overlords bloodmail": "Overlord's Bloodmail",
    "steraks gage": "Sterak's Gage",
    "deaths dance": "Death's Dance",
    "zekes convergence": "Zeke's Convergence",
    "knights vow": "Knight's Vow",
    "winters approach": "Winter's Approach",
    "randuins omen": "Randuin's Omen",
    "dead mans plate": "Dead Man's Plate",
    "warmogs armor": "Warmog's Armor",
    "amaranths twinguard": "Amaranth's Twinguard",
    "shurelyas battlesong": "Shurelya's Battlesong",
    "mikaels blessing": "Mikael's Blessing",
    "berserkers greaves": "Berserker's Greaves",
    "mercurys treads": "Mercury's Treads",
    "ionian boots": "Ionian Boots of Lucidity",
    "spellslingers shoes": "Spellslinger's Shoes",
    "seekers armguard": "Seeker's Armguard",
    "mejais soulstealer": "Mejai's Soulstealer",
    "blade of the ruined king": "Blade of the Ruined King",
    "botrk": "Blade of the Ruined King",
    "collector": "The Collector",
}

RUNE_ALIASES = {
    "summon aery": "Aery",
    "aery": "Aery",
    "coup de grace": "Coup de Grace",
    "legend alacrity": "Legend: Alacrity",
    "legend: alacrity": "Legend: Alacrity",
    "legend bloodline": "Legend: Bloodline",
    "legend: bloodline": "Legend: Bloodline",
    "legend haste": "Legend: Haste",
    "legend: haste": "Legend: Haste",
    "courage of the colossus": "Courage of the Colossus",
    "grasp of the undying": "Grasp of the Undying",
    "font of life": "Font of Life",
    "hextech flashtraption": "Hextech Flashtraption",
    "hexflash": "Hextech Flashtraption",
    "eyeball collector": "Eyeball Collection",
    "eyeball collection": "Eyeball Collection",
    "sweet tooth": "Botanist",
    "coup de grâce": "Coup de Grace",
    "glacial augment": "Ice Overlord",
    "aftershock": "Ice Overlord",
    "press the attack": "Empowerment",
}

SPELL_ALIASES = {
    "flash": "Flash",
    "ignite": "Ignite",
    "barrier": "Barrier",
    "heal": "Heal",
    "exhaust": "Exhaust",
    "ghost": "Ghost",
    "cleanse": "Cleanse",
    "smite": "Smite",
    "teleport": "Teleport",
}

BLOCKED_RESOURCE_TYPES = {"image", "media", "font"}
BLOCKED_DOMAINS = (
    "googlesyndication.com",
    "doubleclick.net",
    "googletagmanager.com",
    "google-analytics.com",
    "amazon-adsystem.com",
    "adnxs.com",
    "rubiconproject.com",
    "pubmatic.com",
    "openx.net",
    "criteo.com",
    "facebook.net",
    "youtube.com",
    "ytimg.com",
    "vimeo.com",
    "tiktok.com",
    "nitrocdn.com",
    "playwire.com",
    "intergi.com",
)


def norm_key(text: str) -> str:
    s = (text or "").replace("\u2019", "'").replace("\u2018", "'").replace("\u00a0", " ")
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def norm_compact(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", norm_key(text))


def build_lookup_maps(db: Dict[str, Any]) -> Dict[str, Any]:
    items_exact: Dict[str, str] = {}
    items_compact: Dict[str, str] = {}
    for it in db.get("items", []):
        name = it["name"]
        items_exact[norm_key(name)] = name
        items_compact[norm_compact(name)] = name
    for k, v in ITEM_ALIASES.items():
        if norm_key(v) in items_exact:
            items_exact[norm_key(k)] = v
            items_compact[norm_compact(k)] = v

    keystones_exact: Dict[str, str] = {}
    keystones_compact: Dict[str, str] = {}
    for k in db.get("runes", {}).get("keystones", []):
        name = k["name"]
        keystones_exact[norm_key(name)] = name
        keystones_compact[norm_compact(name)] = name
    for k, v in RUNE_ALIASES.items():
        if norm_key(v) in keystones_exact:
            keystones_exact[norm_key(k)] = v
            keystones_compact[norm_compact(k)] = v

    minors_exact: Dict[str, str] = {}
    minors_compact: Dict[str, str] = {}
    for _tree, rows in db.get("runes", {}).get("trees", {}).items():
        for row in rows:
            for raw in row:
                name = raw.split(" (")[0].strip()
                minors_exact[norm_key(name)] = name
                minors_compact[norm_compact(name)] = name
    for k, v in RUNE_ALIASES.items():
        if norm_key(v) in minors_exact:
            minors_exact[norm_key(k)] = v
            minors_compact[norm_compact(k)] = v

    spells_exact: Dict[str, str] = {}
    spells_compact: Dict[str, str] = {}
    for sp in db.get("spells", []):
        name = sp["name"]
        spells_exact[norm_key(name)] = name
        spells_compact[norm_compact(name)] = name
    for k, v in SPELL_ALIASES.items():
        if norm_key(v) in spells_exact:
            spells_exact[norm_key(k)] = v
            spells_compact[norm_compact(k)] = v

    champs_exact: Dict[str, str] = {}
    champs_compact: Dict[str, str] = {}
    for c in db.get("champions", []):
        name = c["name"]
        champs_exact[norm_key(name)] = name
        champs_compact[norm_compact(name)] = name

    return {
        "items_exact": items_exact,
        "items_compact": items_compact,
        "keystones_exact": keystones_exact,
        "keystones_compact": keystones_compact,
        "minors_exact": minors_exact,
        "minors_compact": minors_compact,
        "spells_exact": spells_exact,
        "spells_compact": spells_compact,
        "champs_exact": champs_exact,
        "champs_compact": champs_compact,
    }


def resolve_name(raw: str, exact_map: Dict[str, str], compact_map: Dict[str, str]) -> Optional[str]:
    k = norm_key(raw)
    if k in exact_map:
        return exact_map[k]
    kc = norm_compact(raw)
    if kc in compact_map:
        return compact_map[kc]
    return None


def extract_known_ordered(tokens: List[str], exact_map: Dict[str, str], compact_map: Dict[str, str]) -> Tuple[List[str], List[str]]:
    """
    Matches known entity names in order from a list of text lines/tokens.
    Handles multi-line wrapped names (e.g. ['Lord', "Dominik's", 'Regard'])
    and deduplicates consecutive repeats while preserving order.
    """
    cleaned = [re.sub(r"\s+", " ", (t or "").replace("\u2019", "'")).strip() for t in tokens]
    cleaned = [t for t in cleaned if t]
    found: List[str] = []
    unknown: List[str] = []

    i = 0
    n = len(cleaned)
    while i < n:
        matched = None
        step = 1
        # Try combining up to 4 adjacent lines (longest match first)
        for span in (4, 3, 2, 1):
            if i + span > n:
                continue
            cand = " ".join(cleaned[i : i + span])
            res = resolve_name(cand, exact_map, compact_map)
            if res:
                matched = res
                step = span
                break
        if matched:
            found.append(matched)
            i += step
        else:
            # Also scan inside a single line if multiple names were concatenated
            line = cleaned[i]
            if len(line) > 2:
                unknown.append(line)
            i += 1
    return found, unknown


def slice_section(lines: List[str], start_headers: Tuple[str, ...], stop_headers: Tuple[str, ...]) -> List[str]:
    start_idx = -1
    for idx, ln in enumerate(lines):
        up = ln.strip().upper()
        if any(up == h or up.startswith(h + " ") for h in start_headers):
            start_idx = idx + 1
            break
    if start_idx == -1:
        return []
    out: List[str] = []
    for ln in lines[start_idx:]:
        up = ln.strip().upper()
        if any(up == h or up.startswith(h + " ") or (len(h) >= 6 and h in up) for h in stop_headers):
            break
        out.append(ln)
    return out


def parse_guide_payload(dom_data: Dict[str, Any], lookups: Dict[str, Any], champ_name: str = "") -> Dict[str, Any]:
    """
    Parses extracted DOM lists + full body text into validated champion guide fields.
    Works with both structured DOM extraction and raw innerText fallback.
    """
    body_text = dom_data.get("bodyText", "") or ""
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in body_text.splitlines()]
    lines = [ln for ln in lines if ln]

    result: Dict[str, Any] = {
        "patch": None,
        "tier": None,
        "bootT2": None,
        "bootT3": None,
        "core": [],
        "runes": None,
        "spells": [],
        "counteredBy": [],
        "skillOrder": None,
        "unknownItems": [],
    }

    # 1. Patch version (e.g., 7.3h, 7.4, 8.0a)
    m_patch = re.search(r"\bPATCH\s*\n?\s*(\d+\.\d+[a-z]?)\b", body_text, flags=re.I)
    if not m_patch:
        m_patch = re.search(r"Patch\s+(\d+\.\d+[a-z]?)", dom_data.get("title", ""), flags=re.I)
    if m_patch:
        result["patch"] = m_patch.group(1).lower()

    # 2. Tier (S+, S, A, B, C, D)
    m_tier = re.search(r"\bTIER\s*\n\s*(S\+|S|A|B|C|D)\b", body_text)
    if not m_tier:
        m_tier = re.search(r"ranked\s+Tier\s+(S\+|S|A|B|C|D)\b", body_text, flags=re.I)
    if m_tier:
        result["tier"] = m_tier.group(1).upper()

    # 3. Boots (T2 -> T3)
    boot_tokens = dom_data.get("bootsTokens") or slice_section(
        lines,
        ("BOOTS",),
        ("FINAL BUILD", "SITUATIONAL", "SUMMONER SPELLS", "RUNES", "SKILL ORDER"),
    )
    boots_found, _ = extract_known_ordered(boot_tokens, lookups["items_exact"], lookups["items_compact"])
    for bf in boots_found:
        if bf in BOOT_T2_TO_T3:
            result["bootT2"] = bf
            result["bootT3"] = BOOT_T2_TO_T3[bf]
            break
        if bf in BOOT_T3_TO_T2:
            result["bootT3"] = bf
            result["bootT2"] = BOOT_T3_TO_T2[bf]
            break

    # 4. Final Build (5 core items + 1 boot)
    final_tokens = dom_data.get("finalBuildTokens") or slice_section(
        lines,
        ("FINAL BUILD",),
        ("SUMMONER SPELLS", "SITUATIONAL", "RUNES", "SKILL ORDER", "QUICK SKILL", "IS COUNTERED BY", "ADVERTISEMENT", "AUTHOR:"),
    )
    final_items, unk_items = extract_known_ordered(final_tokens, lookups["items_exact"], lookups["items_compact"])
    core_items: List[str] = []
    for it in final_items:
        if it in BOOT_T2_TO_T3:
            if not result["bootT2"]:
                result["bootT2"] = it
                result["bootT3"] = BOOT_T2_TO_T3[it]
            continue
        if it in BOOT_T3_TO_T2:
            if not result["bootT3"]:
                result["bootT3"] = it
                result["bootT2"] = BOOT_T3_TO_T2[it]
            continue
        if it == "Boots of Speed":
            continue
        if it not in core_items:
            core_items.append(it)
    result["core"] = core_items[:5]
    # Keep plausible unknown item names (filter out ads/noise)
    noise_words = {"advertisement", "palworld", "hokfire", "view guides", "wildriftfire"}
    result["unknownItems"] = [
        u for u in unk_items
        if len(u) >= 4 and not any(nw in u.lower() for nw in noise_words)
    ]

    # 5. Summoner Spells (2 spells, strictly BEFORE Situational Spells)
    spell_tokens = dom_data.get("spellsTokens") or slice_section(
        lines,
        ("SUMMONER SPELLS",),
        ("SITUATIONAL SPELLS", "RUNES", "SITUATIONAL ITEMS", "SKILL ORDER", "AUTHOR:"),
    )
    spells_found, _ = extract_known_ordered(spell_tokens, lookups["spells_exact"], lookups["spells_compact"])
    dedup_spells: List[str] = []
    for sp in spells_found:
        if sp not in dedup_spells:
            dedup_spells.append(sp)
    result["spells"] = dedup_spells[:2]

    # 6. Runes (1 Keystone + 3 Primary + 1 Secondary)
    rune_tokens = dom_data.get("runesTokens") or slice_section(
        lines,
        ("RUNES",),
        ("VS", "SITUATIONAL RUNES", "SITUATIONAL ITEMS", "SKILL ORDER", "ADVERTISEMENT", "AUTHOR:", "BUILD GUIDE"),
    )
    all_runes_exact = {**lookups["keystones_exact"], **lookups["minors_exact"]}
    all_runes_compact = {**lookups["keystones_compact"], **lookups["minors_compact"]}
    runes_found, _ = extract_known_ordered(rune_tokens, all_runes_exact, all_runes_compact)
    dedup_runes: List[str] = []
    for rn in runes_found:
        if rn not in dedup_runes:
            dedup_runes.append(rn)

    ks = next((r for r in dedup_runes if norm_key(r) in lookups["keystones_exact"]), None)
    minors = [r for r in dedup_runes if norm_key(r) in lookups["minors_exact"]]
    if ks and len(minors) >= 4:
        result["runes"] = {
            "keystone": ks,
            "primary": minors[:3],
            "secondary": minors[3],
        }

    # 7. Countered By (up to 5 champions)
    counter_tokens = dom_data.get("counterTokens") or slice_section(
        lines,
        ("IS COUNTERED BY",),
        ("SYNERGIZES WITH", "HOW TO PLAY", "GAMEPLAY", "ABILITIES", "WATCH ON"),
    )
    if not counter_tokens:
        # Handle "<CHAMP> IS COUNTERED BY"
        for idx, ln in enumerate(lines):
            if "IS COUNTERED BY" in ln.upper():
                counter_tokens = lines[idx + 1 : idx + 12]
                break
    counters_found, _ = extract_known_ordered(counter_tokens, lookups["champs_exact"], lookups["champs_compact"])
    dedup_counters: List[str] = []
    for cn in counters_found:
        if cn not in dedup_counters and norm_key(cn) != norm_key(champ_name):
            dedup_counters.append(cn)
    result["counteredBy"] = dedup_counters[:5]

    # 8. Quick Skill Order (Q > W > E etc.)
    if dom_data.get("skillOrder"):
        so = dom_data["skillOrder"].strip()
        if re.match(r"^[QWE]\s*>\s*[QWE]\s*>\s*[QWE]$", so):
            result["skillOrder"] = so

    return result


DOM_EXTRACT_JS = r"""
() => {
  const clean = (s) => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

  const findHeadingContainer = (patterns) => {
    const els = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,div,span,p'));
    // Pass 1: exact text match only (prevents 'RUNES' from matching 'SPELLS & RUNES')
    for (const el of els) {
      if (el.children.length > 2) continue;
      const txt = clean(el.innerText).toUpperCase();
      if (!txt || txt.length > 48) continue;
      for (const pat of patterns) {
        if (txt === pat) return el.parentElement || el;
      }
    }
    // Pass 2: substring match for headings like "<CHAMP> IS COUNTERED BY"
    for (const el of els) {
      if (el.children.length > 2) continue;
      const txt = clean(el.innerText).toUpperCase();
      if (!txt || txt.length > 48) continue;
      for (const pat of patterns) {
        if (pat.length >= 10 && txt.includes(pat)) return el.parentElement || el;
      }
    }
    return null;
  };

  const extractLabelsFromContainer = (container) => {
    if (!container) return [];
    const out = [];
    // Prefer direct item/rune/spell caption elements or img alt/title
    const imgs = container.querySelectorAll('img[alt], img[title]');
    if (imgs.length) {
      imgs.forEach(img => {
        const a = clean(img.getAttribute('alt') || img.getAttribute('title') || '');
        if (a && a.length > 1 && a.length < 45) out.push(a);
      });
    }
    // Also grab innerText lines as backup
    const lines = (container.innerText || '').split('\n').map(clean).filter(Boolean);
    return out.length >= 2 ? out : lines;
  };

  const bootsBox = findHeadingContainer(['BOOTS']);
  const finalBox = findHeadingContainer(['FINAL BUILD']);
  const spellsBox = findHeadingContainer(['SUMMONER SPELLS']);
  const runesBox = findHeadingContainer(['RUNES']);
  const counterBox = findHeadingContainer(['IS COUNTERED BY']);

  // Skill order: detect quick skill order icons/text if present
  let skillOrder = '';
  const skillBox = findHeadingContainer(['QUICK SKILL ORDER']);
  if (skillBox) {
    const letters = (skillBox.innerText || '').match(/\b[QWE]\b/g) || [];
    const uniq = [];
    for (const l of letters) { if (!uniq.includes(l)) uniq.push(l); }
    if (uniq.length === 3) skillOrder = uniq.join(' > ');
  }

  return {
    title: document.title || '',
    bodyText: document.body ? (document.body.innerText || '') : '',
    bootsTokens: extractLabelsFromContainer(bootsBox),
    finalBuildTokens: extractLabelsFromContainer(finalBox),
    spellsTokens: extractLabelsFromContainer(spellsBox),
    runesTokens: extractLabelsFromContainer(runesBox),
    counterTokens: extractLabelsFromContainer(counterBox),
    skillOrder
  };
}
"""


def build_sustain_summary(core: List[str], boot_t3: str, runes: Dict[str, Any], old_sustain: str) -> str:
    parts: List[str] = []
    if "Bloodthirster" in core:
        parts.append("Bloodthirster (+15% LS)")
    if "Blade of the Ruined King" in core:
        parts.append("BotRK (+12% LS)")
    if "Riftmaker" in core:
        parts.append("Riftmaker Omnivamp")
    if "Sundered Sky" in core:
        parts.append("Sundered Sky Heal")
    if "Warmog's Armor" in core:
        parts.append("Warmog's Regen")
    if "Unending Despair" in core:
        parts.append("Unending Despair Heal")
    if "Diadem of Songs" in core:
        parts.append("Diadem Aura")
    if "Harmonic Echo" in core:
        parts.append("Harmonic Echo")
    if "Cryptbloom" in core:
        parts.append("Cryptbloom Heal Nova")
    if "Rod of Ages" in core:
        parts.append("Rod of Ages Eternity")
    if "Zhonya's Hourglass" in core:
        parts.append("Zhonya's Stasis")

    all_r = [runes.get("keystone", "")] + list(runes.get("primary", [])) + [runes.get("secondary", "")]
    if "Legend: Bloodline" in all_r:
        parts.append("Legend: Bloodline (1–7% Omni)")
    if "Fleet Footwork" in all_r:
        parts.append("Fleet Footwork")
    if "Conqueror" in all_r and len(parts) < 3:
        parts.append("Conqueror")

    if boot_t3 == "Immortal Treads":
        parts.append("Immortal Treads (5–10% Omni)")
    elif boot_t3 == "Gunmetal Greaves":
        parts.append("Gunmetal Greaves (+5% LS)")

    return " + ".join(parts[:4]) if parts else old_sustain


def bump_schema_version(ver: str) -> str:
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)$", (ver or "").strip())
    if m:
        return f"{m.group(1)}.{m.group(2)}.{int(m.group(3)) + 1}"
    return "3.5.6"


async def scrape_one(context, champ: Dict[str, Any], lookups: Dict[str, Any], sem: asyncio.Semaphore, retries: int = 2) -> Tuple[str, Optional[Dict[str, Any]], Optional[str]]:
    slug = champ["slug"]
    url = f"https://www.wildriftfire.com/guide/{slug}"
    async with sem:
        for attempt in range(retries + 1):
            page = await co
