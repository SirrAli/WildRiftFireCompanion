import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

import cn_measured
import wrf_guides

DB_PATH = Path("app/src/main/assets/master_wr_7.3g.json")
# What web/engine/champion-kits.js was read from.
ABILITY_TEXTS = Path("tests/ability-texts.json")
WRF_BASE = "https://www.wildriftfire.com"
CN_STATS_URL = "https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2"
UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    )
}
TIER_BY_CLASS = {"splus": "S+", "s": "S", "a": "A", "b": "B", "c": "C", "d": "D"}
TIER_RANK = {"S+": 0, "S": 1, "A": 2, "B": 3, "C": 4, "D": 5}
POS_MAP = {"1": "Mid", "2": "Baron", "3": "Dragon", "4": "Support", "5": "Jungle"}


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def fetch_html(session: requests.Session, url: str) -> str:
    try:
        r = session.get(url, headers=UA, timeout=25)
        if r.status_code == 200:
            return r.text
    except Exception as e:
        print(f"  [warn] fetch failed {url}: {e}")
    return ""


def sync_cn_rank_stats(session: requests.Session, db: dict) -> int:
    try:
        r = session.get(
            CN_STATS_URL,
            headers={**UA, "Referer": "https://lolm.qq.com/", "Accept": "application/json, */*"},
            timeout=25,
        )
        if r.status_code != 200:
            print(f"  [warn] CN stats HTTP {r.status_code}")
            return 0
        root = r.json()
        data = root.get("data") or {}
        by_hid = {}
        latest_date = ""
        for tk, tier_obj in data.items():
            if not isinstance(tier_obj, dict):
                continue
            for pk, arr in tier_obj.items():
                lane = POS_MAP.get(str(pk))
                if not lane or not isinstance(arr, list):
                    continue
                for entry in arr:
                    hid = str(entry.get("hero_id") or "")
                    if not hid:
                        continue
                    dt = str(entry.get("dtstatdate") or "")
                    if len(dt) == 8 and dt > latest_date:
                        latest_date = dt
                    try:
                        w = round(float(entry.get("win_rate_percent") or 0), 2)
                        p = round(float(entry.get("appear_rate_percent") or 0), 2)
                        b = round(float(entry.get("forbid_rate_percent") or 0), 2)
                    except Exception:
                        continue
                    by_hid.setdefault(hid, {}).setdefault(str(tk), {})[lane] = [w, p, b]

        if len(by_hid) < 50:
            return 0

        VERIFIED_FLEX_LANES = {
            "sylas": ["Baron"],
            "kalista": ["Baron"],
            "sett": ["Support"],
            "smolder": ["Baron"],
            "akali": ["Baron"],
            "skarner": ["Baron"],
            "lissandra": ["Support"],
            "reksai": ["Baron"],
            "tristana": ["Mid"],
            "ashe": ["Support"],
            "pantheon": ["Support"],
            "amumu": ["Support"],
            "shen": ["Support"],
            "poppy": ["Support"],
            "jarvan-iv": ["Support"],
            "annie": ["Support"],
            "orianna": ["Support"],
            "teemo": ["Support"],
            "heimerdinger": ["Support"],
            "miss-fortune": ["Support"],
            "fiddlesticks": ["Support"],
            "mel": ["Support"],
        }
        FLEX_SUPPORT_DEFAULT_TIERS = {
            "ashe": "B",
            "pantheon": "A",
            "amumu": "A",
            "shen": "A",
            "poppy": "A",
            "jarvan-iv": "B",
            "annie": "B",
            "orianna": "B",
            "teemo": "B",
            "heimerdinger": "B",
            "miss-fortune": "B",
            "fiddlesticks": "B",
            "mel": "B",
        }
        VALID_LANES = {"Baron", "Jungle", "Mid", "Dragon", "Support"}
        updated = 0
        for c in db.get("champions", []):
            hid = str(c.get("heroId") or "")
            if hid in by_hid:
                c["rankStats"] = by_hid[hid]
                updated += 1
            lanes = c.setdefault("lanes", ["Mid"])
            tbl = c.setdefault("tierByLane", {})
            base_tier = tbl.get(lanes[0]) or c.get("tier") or "A"
            for fln in VERIFIED_FLEX_LANES.get((c.get("slug") or "").lower(), []):
                if fln in VALID_LANES and fln not in lanes:
                    lanes.append(fln)
            for t_map in (c.get("rankStats") or {}).values():
                if not isinstance(t_map, dict):
                    continue
                for ln, arr in t_map.items():
                    if ln in VALID_LANES and isinstance(arr, list) and len(arr) >= 2 and float(arr[1] or 0) >= 1.0:
                        if ln not in lanes:
                            lanes.append(ln)
            for ln in lanes:
                if ln not in tbl:
                    sl_low = (c.get("slug") or "").lower()
                    if ln == "Support" and sl_low in FLEX_SUPPORT_DEFAULT_TIERS:
                        tbl[ln] = FLEX_SUPPORT_DEFAULT_TIERS[sl_low]
                    else:
                        tbl[ln] = base_tier

        if latest_date and len(latest_date) == 8:
            fmt_dt = f"{latest_date[:4]}-{latest_date[4:6]}-{latest_date[6:8]}"
            db["statsDate"] = fmt_dt
            hist = db.setdefault("statsHistory", [])
            if not any(h.get("date") == fmt_dt for h in hist):
                snap_rows = {}
                for c in db.get("champions", []):
                    rs = (c.get("rankStats") or {}).get("1") or {}
                    if rs:
                        snap_rows[c["name"]] = rs
                hist.append({"date": fmt_dt, "patch": db.get("patch", ""), "data": snap_rows})
                db["statsHistory"] = hist[-45:]
        print(f"  CN Ranked Stats updated: {updated} champions (date={db.get('statsDate')})")
        return updated
    except Exception as e:
        print(f"  [warn] CN stats error: {e}")
        return 0


def parse_wrf_tier_list(html: str, db: dict, session: requests.Session | None = None) -> int:
    if not html:
        return 0
    soup = BeautifulSoup(html, "html.parser")
    text = soup.get_text(" ", strip=True)
    pm = re.search(r"Patch\s+(\d+\.\d+[a-z]?)", text, re.I)
    if pm:
        db["patch"] = pm.group(1)

    champ_by_norm = {norm(c["name"]): c for c in db.get("champions", [])}
    slug_by_champ = {norm(c.get("slug", "")): c for c in db.get("champions", [])}
    updated = 0

    for block in soup.select(".wf-tier-list__tiers .tier"):
        tier_val = next((TIER_BY_CLASS[k] for k in block.get("class", []) if k in TIER_BY_CLASS), None)
        if not tier_val:
            continue
        for a in block.select("a[href*='/guide/']"):
            href = a.get("href", "")
            sm = re.search(r"/guide/([^/?#]+)", href)
            nm = a.get_text(" ", strip=True)
            raw_slug = sm.group(1).strip().lower() if sm else ""
            lane_attr = (a.get("data-role") or a.get("data-lane") or "").strip().title()
            # The site calls the Baron lane "Solo" and the Dragon lane "Duo".
            lane_attr = {"Solo": "Baron", "Duo": "Dragon", "Adc": "Dragon", "Bot": "Dragon"}.get(lane_attr, lane_attr)
            c = (raw_slug and slug_by_champ.get(norm(raw_slug))) or champ_by_norm.get(norm(nm))
            if not c and raw_slug and len(raw_slug) >= 2:
                img_el = a.find("img")
                img_alt = (img_el.get("alt") or "").strip() if img_el else ""
                img_alt = re.sub(r"\s+(?:icon|image|wild\s*rift|build|guide)$", "", img_alt, flags=re.I).strip()
                best_nm = img_alt if 2 <= len(img_alt) <= 32 else (nm if 2 <= len(nm) <= 32 else " ".join(p.capitalize() for p in raw_slug.split("-")))
                init_lane = lane_attr if lane_attr in ("Baron", "Jungle", "Mid", "Dragon", "Support") else "Mid"
                dd_id = re.sub(r"[^A-Za-z0-9]", "", best_nm)
                local_icon = ""
                remote_icon = ""
                if img_el:
                    src = (img_el.get("data-src") or img_el.get("src") or "").strip()
                    if src.startswith("//"):
                        src = "https:" + src
                    elif src.startswith("/"):
                        src = WRF_BASE + src
                    if src.startswith("http"):
                        remote_icon = src
                        if session is not None:
                            try:
                                icons_dir = DB_PATH.parent / "icons"
                                icons_dir.mkdir(parents=True, exist_ok=True)
                                ir = session.get(src, headers=UA, timeout=15)
                                if ir.status_code == 200 and len(ir.content) > 1000:
                                    icon_fname = f"champ_{raw_slug.replace('-', '_')}.png"
                                    (icons_dir / icon_fname).write_bytes(ir.content)
                                    local_icon = icon_fname
                            except Exception:
                                pass
                def_arch = "Crit" if init_lane == "Dragon" else ("Enchanter" if init_lane == "Support" else ("AD Bruiser" if init_lane == "Baron" else ("AD Assassin" if init_lane == "Jungle" else "AP Mage")))
                tpl = (db.get("autofillTemplates") or {}).get(def_arch) or {}
                c = {
                    "name": best_nm,
                    "slug": raw_slug,
                    "ddragonId": dd_id,
                    "localIcon": local_icon,
                    "remoteIcon": remote_icon,
                    "lanes": [init_lane],
                    "tier": tier_val,
                    "tierByLane": {init_lane: tier_val},
                    "archetype": def_arch,
                    "tags": ["ap"] if def_arch.startswith("AP") else (["crit"] if def_arch == "Crit" else []),
                    "counteredBy": [],
                    "build": {
                        "verified": False,
                        "source": f"WRF {db.get('patch', '7.3h')} (Auto-Discovered)",
                        "core": list(tpl.get("core") or ["Infinity Orb", "Luden's Echo", "Rabadon's Deathcap", "Void Staff", "Zhonya's Hourglass"])[:5],
                        "bootT2": tpl.get("bootT2") or "Boots of Mana",
                        "bootT3": tpl.get("bootT3") or "Spellslinger's Shoes",
                        "runes": tpl.get("runes") or {"keystone": "Electrocute", "primary": ["Sudden Impact", "Eyeball Collection", "Scorch"], "secondary": "Bone Plating"},
                        "sustain": tpl.get("sustain") or "Standard",
                        "spells": ["Flash", "Smite"] if init_lane == "Jungle" else (["Flash", "Barrier"] if init_lane == "Dragon" else (["Flash", "Heal"] if init_lane == "Support" else ["Flash", "Ignite"])),
                        "skillOrder": "Q > E > W",
                        "bootNote": "",
                    },
                    "heroId": "",
                    "title": "New Champion",
                    "classes": [def_arch],
                    "ratings": {"damage": 2, "toughness": 2, "utility": 2, "difficulty": 2},
                    "stats": {},
                    "rankStats": {},
                }
                db.setdefault("champions", []).append(c)
                db["champions"].sort(key=lambda x: x["name"])
                champ_by_norm[norm(best_nm)] = c
                slug_by_champ[norm(raw_slug)] = c
                print(f"  + Auto-discovered NEW WildRiftFire champion: {best_nm} ({raw_slug}, {init_lane}, {tier_val}-Tier)")
            if not c:
                continue
            if lane_attr in ("Baron", "Jungle", "Mid", "Dragon", "Support"):
                if lane_attr not in c.get("lanes", []):
                    c.setdefault("lanes", []).append(lane_attr)
                c.setdefault("tierByLane", {})[lane_attr] = tier_val
            elif c.get("lanes"):
                c.setdefault("tierByLane", {})[c["lanes"][0]] = tier_val
            tbl = c.get("tierByLane") or {}
            if tbl:
                c["tier"] = min(tbl.values(), key=lambda x: TIER_RANK.get(x, 9))
            updated += 1
    if updated:
        print(f"  WildRiftFire Champion Tier List synced ({updated} entries, patch={db.get('patch')})")
    return updated


def read_tier_page(html: str) -> dict:
    """{name: tier letter} of the site's item or rune tier list."""
    out = {}
    for block in BeautifulSoup(html or "", "html.parser").select(".wf-tier-list__tiers__block .tier"):
        tier = next((c.upper() for c in block.get("class", []) if c.upper() in ("S", "A", "B", "C", "D")), None)
        for holder in block.select(".ico-holder"):
            name = holder.find("span")
            if tier and name:
                out[name.get_text(" ", strip=True)] = tier
    return out


# Spelled in another way on the tier list than in the guides.
SITE_NAMES = {"staffofflowingwater": "Staff of Flowing Waters", "eyeballcollector": "Eyeball Collection"}


def _match_names(tiers: dict, known: list, left_out: list) -> tuple[dict, list]:
    """Puts the app's names on a tier list. Also returns the names the app has never heard of."""
    by_norm = {norm(n): n for n in known}
    skipped = {norm(n) for n in left_out}
    found, unknown = {}, []
    for name, tier in tiers.items():
        key = norm(name)
        ours = by_norm.get(key) or SITE_NAMES.get(key)
        if ours:
            found[ours] = tier
        elif key not in skipped:
            unknown.append(name)
    return found, unknown


def apply_item_tiers(html: str, db: dict) -> tuple[int, list]:
    items = db.get("items", [])
    found, unknown = _match_names(read_tier_page(html), [i["name"] for i in items], (db.get("blacklist") or {}).get("items", []))
    if len(found) < 60:
        return 0, []
    for item in items:
        if item["name"] in found:
            item["tier"] = found[item["name"]]
    return len(found), unknown


def apply_rune_tiers(html: str, db: dict) -> tuple[int, list]:
    runes = db.get("runes") or {}
    names = [k["name"] for k in runes.get("keystones", [])]
    names += [e.split(" (")[0].strip() for rows in (runes.get("trees") or {}).values() for row in rows for e in row]
    found, unknown = _match_names(read_tier_page(html), names, (db.get("blacklist") or {}).get("runes", []))
    if len(found) < 25:
        return 0, []
    db["runeTiers"] = {t: [n for n, tier in found.items() if tier == t] for t in "SABCD"}
    return len(found), unknown


def apply_item_changes(db: dict) -> list:
    """Brings the prices and numbers of our item texts up to the stored patch notes, once for each patch.

    A note reads "Price: 2800 → 2900" or "Damage Redirected: 12% → 10%". A number is replaced only where the
    old one stands exactly once in the item's text. Returns the changes that need a person.
    """
    notes = db.get("patchNotesFull") or {}
    if not notes.get("patch") or db.get("itemsPatch") == notes["patch"]:
        return []
    items = {norm(i["name"]): i for i in db.get("items", [])}
    left = []
    for entry in notes.get("items") or []:
        item = items.get(norm(entry["name"]))
        for change in entry.get("changes") or []:
            if not (item and _apply_item_change(item, change)):
                left.append(f"{entry['name']}: {change}")
    db["itemsPatch"] = notes["patch"]
    return left


def _apply_item_change(item: dict, change: str) -> bool:
    label, _, values = change.rpartition(":")
    old, arrow, new = (v.strip() for v in values.partition("→"))
    if not arrow:
        return False
    if re.search(r"\b(?:price|cost|gold)\b", label, re.I):
        if not (old.isdigit() and new.isdigit() and int(old) == item.get("cost")):
            return False
        item["cost"] = int(new)
        return True
    # Only the number is ours to change: our texts are worded in their own way. Two numbers are for a person.
    number = r"\d+(?:\.\d+)?%?"
    if len(re.findall(number, old)) != 1 or len(re.findall(number, new)) != 1:
        return False
    before, after = re.search(number, old).group(), re.search(number, new).group()
    pattern = re.compile(rf"(?<![\d.]){re.escape(before)}(?![\d%]|\.\d)")
    places = [(field, m) for field in ("stats", "passive") for m in pattern.finditer(item.get(field) or "")]
    if len(places) != 1:
        return False
    field, m = places[0]
    item[field] = item[field][:m.start()] + after + item[field][m.end():]
    return True


def _patch_change_type(text: str) -> str:
    """The page does not label changes, so read it from the note; mixed or unclear means ADJUST."""
    low = text.lower()
    nerf = re.search(r"\bnerf|toning|scaling (?:it|him|her|them) back|too much|too good|reducing", low)
    buff = re.search(r"\bbuff|boost|improving|struggl|underperform|increasing|more \w*\s?power|some love|falling behind", low)
    if bool(nerf) == bool(buff):
        return "ADJUST"
    return "NERF" if nerf else "BUFF"


def parse_wrf_patch_notes(html: str, db: dict) -> bool:
    if not html:
        return False
    body = BeautifulSoup(html, "html.parser").select_one(".wf-patch-notes__body")
    pm = re.search(r"<title>[^<]*Patch\s+(\d+\.\d+[a-z]?)", html, re.I)
    if not body or not pm:
        return False
    patch_num = pm.group(1)
    db["patch"] = patch_num
    if (db.get("patchNotesFull") or {}).get("patch") == patch_num:
        # Notes for a published patch do not change, and the bundled ones may be hand-edited.
        print(f"  WildRiftFire Patch Notes already stored for Patch {patch_num}")
        return True

    def text(el):
        return re.sub(r"\s+", " ", el.get_text(" ", strip=True)) if el else ""

    champions = []
    for card in body.select(".wf-patch-champion"):
        notes = text(card.select_one(".wf-patch-champion__notes"))
        changes = []
        for ability in card.select(".wf-patch-ability"):
            label = text(ability.select_one(".wf-patch-ability__name"))
            changes += [f"{label} {text(li)}".strip() for li in ability.select("li")]
        name = text(card.select_one(".wf-patch-champion__name"))
        known = next((c["name"] for c in db.get("champions", []) if norm(c["name"]) == norm(name)), name.title())
        champions.append({"name": known, "type": _patch_change_type(notes), "summary": notes, "changes": changes[:10]})

    # Everything else is a flat run of headings, paragraphs and lists. Headings h2/h3 (and the
    # section title) name the group; h4/h5 or a paragraph before a list names the entry.
    items, system = [], []
    for sec in body.select(".wf-patch-section"):
        group, entry = "", None
        for el in sec.find_all(["h1", "h2", "h3", "h4", "h5", "p", "ul"]):
            if el.find_parent(class_="wf-patch-champion"):
                continue
            if el.name in ("h1", "h2", "h3"):
                group, entry = text(el), None
            elif el.name in ("h4", "h5"):
                entry = {"name": text(el), "type": "ADJUST", "summary": "", "changes": []}
                (items if "item" in group.lower() else system).append(entry)
            elif el.name == "p":
                if entry is None:
                    # The page sometimes omits the heading; take the item named at the start.
                    first = next((i["name"] for i in db.get("items", []) if text(el).startswith(i["name"])), group)
                    entry = {"name": first, "type": "ADJUST", "summary": "", "changes": []}
                    (items if "item" in group.lower() else system).append(entry)
                if not entry["summary"]:
                    entry["summary"] = text(el)
                    entry["type"] = _patch_change_type(entry["summary"])
            elif entry is not None:
                entry["changes"] += [text(li) for li in el.find_all("li", recursive=False)]

    def keep(entries, limit):
        return [{**e, "changes": e["changes"][:10]} for e in entries if e["name"] and (e["changes"] or e["summary"])][:limit]

    champions, items, system = keep(champions, 40), keep(items, 30), keep(system, 20)
    if not (champions or items or system):
        return False
    db["patchNotesFull"] = {
        "patch": patch_num,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "title": f"Wild Rift Patch Notes – Patch {patch_num}",
        "champions": champions,
        "items": items,
        "system": system,
    }
    print(f"  WildRiftFire Patch Notes synced: Patch {patch_num} ({len(champions)} champs, {len(items)} items, {len(system)} system)")
    return True


BOOT_T2_TO_T3 = {
    "Berserker's Greaves": "Gunmetal Greaves",
    "Boots of Mana": "Spellslinger's Shoes",
    "Boots of Dynamism": "Armorcrusher Boots",
    "Ionian Boots of Lucidity": "Crimson Lucidity",
    "Plated Steelcaps": "Armored Advance",
    "Mercury's Treads": "Chainlaced Crushers",
    "Gluttonous Greaves": "Immortal Treads",
}


def sync_wrf_champion_guides(session: requests.Session, db: dict) -> tuple[int, list[str]]:
    """Syncs every lane's build and countered-by list from wildriftfire.com/guide/<slug>.

    Also returns the champions whose abilities somebody has to read: new ones, and those whose text changed.
    """
    read = json.loads(ABILITY_TEXTS.read_text(encoding="utf-8")) if ABILITY_TEXTS.exists() else {}
    unread = []
    known = wrf_guides.Lookups(db, BOOT_T2_TO_T3)
    source = f"WRF {db.get('patch', '7.3h')} (Auto-Synced)"
    pages = builds = counters = 0
    skipped = []
    for c in db.get("champions", []):
        slug = (c.get("slug") or "").strip().lower()
        html_txt = fetch_html(session, f"{WRF_BASE}/guide/{slug}") if slug else ""
        guides = wrf_guides.parse_guides(html_txt, known) if len(html_txt) >= 1500 else {}
        texts = wrf_guides.ability_texts(html_txt)
        if c["name"] not in read:
            unread.append(f"{c['name']}: new")
        elif texts and (changed := wrf_guides.changed_controls(read[c["name"]], texts)):
            unread.append(f"{c['name']}: {', '.join(changed)}")
        if not guides:
            skipped.append(f"{c['name']}: no guide found on the page")
            continue
        wrf_guides.apply_guides(c, guides, source)
        pages += 1
        builds += sum(1 for g in guides.values() if g["build"])
        counters += sum(1 for g in guides.values() if len(g["counters"]) >= wrf_guides.MIN_COUNTERS)
        for lane, g in guides.items():
            if not g["build"]:
                skipped.append(f"{c['name']} {lane}: kept the old build, unknown names {g['unknown']}")
        time.sleep(0.15)
    total = len(db.get("champions", []))
    print(f"  WildRiftFire guides synced: {pages}/{total} champions, {builds} lane builds, {counters} countered-by lists")
    for line in skipped:
        print(f"  [warn] {line}")
    return pages, unread


def sync_latest_ddragon_ver(session: requests.Session, db: dict):
    try:
        r = session.get("https://ddragon.leagueoflegends.com/api/versions.json", headers=UA, timeout=15)
        if r.status_code == 200:
            vers = r.json()
            if isinstance(vers, list) and vers:
                db["ddragonPrimary"] = vers[0]
    except Exception:
        pass


def main():
    if not DB_PATH.exists():
        raise SystemExit(f"Missing {DB_PATH}")
    db = json.loads(DB_PATH.read_text(encoding="utf-8"))
    session = requests.Session()

    failed = []

    print("[1/8] Syncing Official Wild Rift CN Ranked Stats...")
    if not sync_cn_rank_stats(session, db):
        failed.append("win rates")

    print("[2/8] Syncing WildRiftFire Champion Tier List...")
    if parse_wrf_tier_list(fetch_html(session, f"{WRF_BASE}/tier-list"), db, session) < 50:
        failed.append("champion tiers")

    # A new item or rune needs its numbers and its place in the counter rules, so it is reported, not guessed.
    for step, kind, page, apply in ((3, "item", "item-list", apply_item_tiers), (4, "rune", "rune-list", apply_rune_tiers)):
        print(f"[{step}/8] Syncing WildRiftFire {kind} tiers...")
        count, unknown = apply(fetch_html(session, f"{WRF_BASE}/{page}"), db)
        print(f"  {count} {kind}s")
        if not count:
            failed.append(f"{kind} tiers")
        if unknown:
            failed.append(f"new {kind}s to add by hand ({'; '.join(unknown)})")

    print("[5/8] Syncing WildRiftFire Patch Notes...")
    if not parse_wrf_patch_notes(fetch_html(session, f"{WRF_BASE}/patch-notes"), db):
        failed.append("patch notes")
    by_hand = apply_item_changes(db)
    if by_hand:
        failed.append(f"item numbers to change by hand ({'; '.join(by_hand)})")

    print("[6/8] Syncing WildRiftFire Official Champion Base Builds...")
    pages, unread = sync_wrf_champion_guides(session, db)
    if pages < len(db.get("champions", [])) * 0.8:
        failed.append("champion builds")
    # What an ability does to a carry is read by a person into the table the counter build counts from.
    if unread:
        failed.append(f"abilities to read into web/engine/champion-kits.js ({'; '.join(unread)})")

    print("[7/8] Syncing measured matchups, rune pages and item cores...")
    if cn_measured.sync(session, UA, db, os.environ.get("MEASURED_DAY")) < 0.8:
        failed.append("measured results")

    if failed:
        print(f"Sources that did not update: {', '.join(failed)}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"failed={', '.join(failed)}\n")

    print("[8/8] Refreshing Data Dragon version & saving master JSON...")
    before_cmp = {k: v for k, v in json.loads(DB_PATH.read_text(encoding="utf-8")).items() if k != "syncedAt"}
    sync_latest_ddragon_ver(session, db)
    after_cmp = {k: v for k, v in db.items() if k != "syncedAt"}
    if after_cmp != before_cmp:
        db["syncedAt"] = datetime.now(timezone.utc).isoformat()
        DB_PATH.write_text(json.dumps(db, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Updated! Patch={db.get('patch')} StatsDate={db.get('statsDate')} Champions={len(db.get('champions', []))}")
    else:
        print("No data changes detected — skipping write to avoid empty commit.")


if __name__ == "__main__":
    main()
