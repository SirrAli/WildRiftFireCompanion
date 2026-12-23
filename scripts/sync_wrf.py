import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

DB_PATH = Path("app/src/main/assets/master_wr_7.3g.json")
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


def _download_wrf_icon(session: requests.Session | None, raw_src: str, dest_name: str) -> tuple[str, str]:
    src = (raw_src or "").strip()
    if src.startswith("//"):
        src = "https:" + src
    elif src.startswith("/"):
        src = WRF_BASE + src
    if not src.startswith("http"):
        return "", ""
    if session is not None:
        try:
            icons_dir = DB_PATH.parent / "icons"
            icons_dir.mkdir(parents=True, exist_ok=True)
            dest = icons_dir / dest_name
            if not dest.exists():
                ir = session.get(src, headers=UA, timeout=15)
                if ir.status_code == 200 and len(ir.content) > 600:
                    dest.write_bytes(ir.content)
            if dest.exists():
                return dest_name, src
        except Exception:
            pass
    return "", src


def _fetch_dd_item_map(session: requests.Session | None, db: dict) -> dict:
    if session is None:
        return {}
    ver = db.get("ddragonPrimary") or "16.23.1"
    try:
        r = session.get(f"https://ddragon.leagueoflegends.com/cdn/{ver}/data/en_US/item.json", headers=UA, timeout=20)
        if r.status_code != 200:
            return {}
        data = (r.json() or {}).get("data") or {}
        out = {}
        for _, obj in data.items():
            nm = obj.get("name") or ""
            nk = norm(nm)
            if len(nk) >= 3 and nk not in out:
                out[nk] = obj
        return out
    except Exception:
        return {}


def parse_wrf_item_tiers(html: str, db: dict, session: requests.Session | None = None) -> int:
    if not html:
        return 0
    soup = BeautifulSoup(html, "html.parser")
    item_by_norm = {norm(i["name"]): i for i in db.get("items", [])}
    bl_items = {norm(x) for x in (db.get("blacklist") or {}).get("items", [])}
    champ_norms = {norm(c["name"]) for c in db.get("champions", [])}
    dd_items_cache = None
    updated = 0
    added = 0
    for block in soup.select("[class*='tier'], section"):
        hdr = block.find(["h2", "h3", "h4", "span", "div"], string=re.compile(r"^\s*(S|A|B|C|D)\s*(?:Tier)?\s*$", re.I))
        if not hdr:
            continue
        tm = re.search(r"(S|A|B|C|D)", hdr.get_text(strip=True), re.I)
        if not tm:
            continue
        tval = tm.group(1).upper()
        for el in block.select("img, a, span"):
            raw_nm = (el.get("alt") or el.get("title") or (el.get_text(" ", strip=True) if el.name in ("a", "span") else "")).strip()
            raw_nm = re.sub(r"\s+(?:icon|image|wild\s*rift|item|tier)$", "", raw_nm, flags=re.I).strip()
            nk = norm(raw_nm)
            if len(nk) < 3 or nk in bl_items or nk in champ_norms:
                continue
            it = item_by_norm.get(nk)
            if it:
                if it.get("tier") != tval:
                    it["tier"] = tval
                    updated += 1
            elif el.name == "img" and 2 <= len(raw_nm) <= 44 and re.search(r"item", el.get("src") or el.get("data-src") or "", re.I):
                slug_safe = re.sub(r"[^a-z0-9]+", "_", raw_nm.lower()).strip("_")
                loc_f, rem_u = _download_wrf_icon(session, el.get("data-src") or el.get("src") or "", f"item_{slug_safe}.png")
                low = raw_nm.lower()
                is_sup = bool(re.search(r"atlas|bounty of worlds|bloodsong|celestial opposition|dream maker|realmspike", low))
                is_ap = bool(re.search(r"seal|staff|orb|tome|veil|torch|crown|scepter|rod|codex|mask", low))
                cat = "Support" if is_sup else ("Magic" if is_ap else "Physical")
                if dd_items_cache is None:
                    dd_items_cache = _fetch_dd_item_map(session, db)
                dd_it = dd_items_cache.get(nk) or {}
                raw_desc = str(dd_it.get("description") or "").replace("<br>", " • ").replace("</stats>", " | ")
                clean_desc = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw_desc)).strip()
                parts = clean_desc.split("|", 1)
                dd_stats = parts[0].strip()[:120] if parts and parts[0].strip() else ""
                dd_pass = parts[1].strip()[:280] if len(parts) > 1 and parts[1].strip() else ""
                dd_cost = int((dd_it.get("gold") or {}).get("total") or 0)
                meta_txt = f"{raw_nm} {dd_stats} {dd_pass}"
                auto_tags = []
                if is_sup: auto_tags.extend(["SUPPORT", "STARTER"])
                elif is_ap or re.search(r"\+\d+\s*(?:AP|Ability Power)", dd_stats, re.I): auto_tags.append("AP")
                else: auto_tags.append("AD")
                if re.search(r"\+\d+%\s*Crit", dd_stats, re.I): auto_tags.append("CRIT")
                if re.search(r"\+\d+%\s*(?:AS|Attack Speed)", dd_stats, re.I): auto_tags.append("AS")
                if re.search(r"Grievous Wounds", dd_pass, re.I): auto_tags.append("ANTI_HEAL")
                if re.search(r"Shield Reaver|reduces enemy shields", dd_pass, re.I): auto_tags.append("ANTI_SHIELD")
                if re.search(r"\bSpellblade\b", dd_pass, re.I): auto_tags.append("SPELLBLADE")
                if re.search(r"\bQuicksilver\b", dd_pass, re.I): auto_tags.append("CC_CLEANSE")
                new_it = {
                    "name": raw_nm,
                    "category": cat,
                    "sub": "Support Quest" if is_sup else "Auto-Synced",
                    "cost": dd_cost or (500 if is_sup else 3000),
                    "stats": dd_stats or "Auto-discovered Patch item from WildRiftFire",
                    "passive": dd_pass or "Synced automatically from WildRiftFire Item Tier List.",
                    "active": bool(re.search(r"\(Active\)|Active:", dd_pass, re.I)),
                    "tags": list(dict.fromkeys(auto_tags)),
                    "icon": {"source": "local", "file": loc_f, "remoteUrl": rem_u} if loc_f else {"source": "remote", "url": rem_u},
                    "tier": tval,
                    "wrfCats": ["Support" if is_sup else ("Magic" if "AP" in auto_tags else "Fighter")],
                }
                db.setdefault("items", []).append(new_it)
                item_by_norm[nk] = new_it
                added += 1
                updated += 1
                print(f"  + Auto-discovered NEW WildRiftFire item: {raw_nm} ({tval}-Tier)")
    if updated or added:
        print(f"  WildRiftFire Item Tiers updated: {updated} (new items: {added})")
    return updated


def parse_wrf_rune_tiers(html: str, db: dict, session: requests.Session | None = None) -> int:
    if not html:
        return 0
    soup = BeautifulSoup(html, "html.parser")
    all_runes = {}
    for k in (db.get("runes") or {}).get("keystones", []):
        all_runes[norm(k["name"])] = k["name"]
    for rows in ((db.get("runes") or {}).get("trees") or {}).values():
        for row in rows:
            for entry in row:
                rn = entry.split(" (")[0].strip()
                all_runes[norm(rn)] = rn
    all_runes[norm("Eyeball Collector")] = "Eyeball Collection"
    bl_runes = {norm(x) for x in (db.get("blacklist") or {}).get("runes", [])}
    item_norms = {norm(i["name"]) for i in db.get("items", [])}
    champ_norms = {norm(c["name"]) for c in db.get("champions", [])}

    new_tiers = {"S": [], "A": [], "B": [], "C": [], "D": []}
    seen = set()
    added = 0
    for block in soup.select("[class*='tier'], section"):
        hdr = block.find(["h2", "h3", "h4", "span", "div"], string=re.compile(r"^\s*(S|A|B|C|D)\s*(?:Tier)?\s*$", re.I))
        if not hdr:
            continue
        tm = re.search(r"(S|A|B|C|D)", hdr.get_text(strip=True), re.I)
        if not tm:
            continue
        tval = tm.group(1).upper()
        for el in block.select("img, a, span"):
            raw_nm = (el.get("alt") or el.get("title") or el.get_text(" ", strip=True)).strip()
            raw_nm = re.sub(r"\s+(?:icon|image|wild\s*rift|rune|tier)$", "", raw_nm, flags=re.I).strip()
            nk = norm(raw_nm)
            if len(nk) < 3 or nk in bl_runes or nk in item_norms or nk in champ_norms:
                continue
            canon = all_runes.get(nk)
            if not canon and el.name == "img" and 2 <= len(raw_nm) <= 40 and re.search(r"rune|perk", el.get("src") or el.get("data-src") or "", re.I):
                slug_safe = re.sub(r"[^a-z0-9]+", "_", raw_nm.lower()).strip("_")
                _download_wrf_icon(session, el.get("data-src") or el.get("src") or "", f"rune_{slug_safe}.png")
                is_ks = bool(re.search(r"touch|tempo|harvest|strike|comet|rush|grasp|aery|electrocute|conqueror|footwork|empowerment|guardian", raw_nm, re.I))
                if is_ks:
                    db.setdefault("runes", {}).setdefault("keystones", []).append({"name": raw_nm, "cd": "Live", "desc": "Auto-discovered Patch Keystone from WildRiftFire."})
                else:
                    tree = "Sorcery" if re.search(r"velocity|hexflash|transcendence|manaflow|scorch|cloak|celerity|focus", raw_nm, re.I) else "Domination"
                    db.setdefault("runes", {}).setdefault("trees", {}).setdefault(tree, [[], [], []])[1].append(f"{raw_nm} (Auto-discovered live rune)")
                all_runes[nk] = raw_nm
                canon = raw_nm
                added += 1
                print(f"  + Auto-discovered NEW WildRiftFire rune: {raw_nm} ({tval}-Tier)")
            if canon and canon not in seen:
                seen.add(canon)
                new_tiers[tval].append(canon)
    if len(seen) >= 25:
        db["runeTiers"] = new_tiers
        print(f"  WildRiftFire Rune Tiers updated: {len(seen)} runes (new runes: {added})")
        return len(seen)
    return 0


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
BOOT_T3_TO_T2 = {v: k for k, v in BOOT_T2_TO_T3.items()}


def _extract_section_tokens_py(html_txt: str, start_markers, end_markers, max_len=24000):
    low = html_txt.lower()
    s_idx = -1
    for mk in start_markers:
        i = low.find(mk.lower())
        if i >= 0 and (s_idx == -1 or i < s_idx):
            s_idx = i
    if s_idx < 0:
        return []
    e_idx = min(len(html_txt), s_idx + max_len)
    for emk in end_markers:
        i = low.find(emk.lower(), s_idx + 12)
        if s_idx + 12 <= i < e_idx:
            e_idx = i
    sub = html_txt[s_idx:e_idx]
    soup = BeautifulSoup(sub, "html.parser")
    toks = []
    for el in soup.find_all(True):
        for attr in ("alt", "title", "data-name", "data-title"):
            v = (el.get(attr) or "").strip()
            if 2 <= len(v) <= 52:
                toks.append(re.sub(r"\s+(?:icon|image|wild\s*rift)$", "", v, flags=re.I).strip())
    for txt in soup.stripped_strings:
        v = txt.strip()
        if 2 <= len(v) <= 52:
            toks.append(v)
    return toks


def sync_wrf_champion_guides(session: requests.Session, db: dict) -> int:
    """Syncs official Base Builds from wildriftfire.com/guide/<slug> into champ['build']."""
    import time

    item_by_norm = {}
    boot_names = set(BOOT_T2_TO_T3.keys()) | set(BOOT_T3_TO_T2.keys()) | {"Boots of Speed"}
    for it in db.get("items", []):
        item_by_norm[norm(it["name"])] = it["name"]
    if "Staff of Flowing Waters" in item_by_norm.values():
        item_by_norm[norm("Staff of Flowing Water")] = "Staff of Flowing Waters"

    keystone_by_norm = {norm(k["name"]): k["name"] for k in (db.get("runes") or {}).get("keystones", [])}
    minor_rune_info = {}
    for tree, rows in ((db.get("runes") or {}).get("trees") or {}).items():
        for row_idx, row in enumerate(rows):
            for entry in row:
                rn = entry.split(" (")[0].strip()
                minor_rune_info[norm(rn)] = (rn, tree, row_idx)
    minor_rune_info[norm("Eyeball Collector")] = ("Eyeball Collection", "Domination", 2)

    spell_by_norm = {norm(s["name"]): s["name"] for s in db.get("spells", [])}
    updated = 0

    for c in db.get("champions", []):
        slug = (c.get("slug") or "").strip().lower()
        if not slug:
            continue
        html_txt = fetch_html(session, f"{WRF_BASE}/guide/{slug}")
        if not html_txt or len(html_txt) < 1500:
            continue

        body_html = html_txt.split("LEAGUE OF LEGENDS: WILD RIFT CHAMPIONS")[0]
        final_toks = _extract_section_tokens_py(body_html, ["FINAL BUILD"], ["SITUATIONAL", "RUNES", "SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES"], 14000)
        item_toks = _extract_section_tokens_py(body_html, ["ITEM BUILD", "CORE ITEMS"], ["SITUATIONAL", "RUNES", "SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES"], 24000)
        rune_toks = _extract_section_tokens_py(body_html, ["RUNES", "KEYSTONE"], ["SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES", "COUNTERS"], 18000)
        spell_toks = _extract_section_tokens_py(body_html, ["SUMMONER SPELLS", "SPELLS"], ["SKILL ORDER", "ABILITIES", "COUNTERS", "GAMEPLAY"], 10000)
        full_toks = _extract_section_tokens_py(body_html, ["ITEM BUILD", "FINAL BUILD", "<h1"], ["LEAGUE OF LEGENDS: WILD RIFT CHAMPIONS"], 90000)

        found_core = []
        found_t2 = ""
        found_t3 = ""

        def scan_items(toks):
            nonlocal found_t2, found_t3
            for tok in toks:
                nk = norm(tok)
                if nk in item_by_norm:
                    nm = item_by_norm[nk]
                    if nm in BOOT_T2_TO_T3 and not found_t2:
                        found_t2 = nm
                        if not found_t3:
                            found_t3 = BOOT_T2_TO_T3[nm]
                    elif nm in BOOT_T3_TO_T2 and not found_t3:
                        found_t3 = nm
                        if not found_t2:
                            found_t2 = BOOT_T3_TO_T2[nm]
                    elif nm not in boot_names and nm not in found_core and len(found_core) < 5:
                        found_core.append(nm)

        scan_items(final_toks)
        if len(found_core) < 5 or not found_t2:
            scan_items(item_toks)
        if len(found_core) < 5 or not found_t2:
            scan_items(full_toks)

        found_ks = ""
        found_minors = []

        def scan_runes(toks):
            nonlocal found_ks
            for tok in toks:
                nk = norm(tok)
                if nk in keystone_by_norm and not found_ks:
                    found_ks = keystone_by_norm[nk]
                elif nk in minor_rune_info:
                    rn, tr, ridx = minor_rune_info[nk]
                    if not any(x[0] == rn for x in found_minors):
                        found_minors.append((rn, tr, ridx))

        scan_runes(rune_toks)
        if not found_ks or len(found_minors) < 4:
            scan_runes(full_toks)

        found_spells = []
        for toks in (spell_toks, full_toks):
            for tok in toks:
                nk = norm(tok)
                if nk in spell_by_norm:
                    sp = spell_by_norm[nk]
                    if sp not in found_spells and len(found_spells) < 2:
                        found_spells.append(sp)
            if len(found_spells) == 2:
                break

        if len(found_core) == 5:
            b = c.setdefault("build", {})
            b["core"] = found_core
            b["source"] = f"WRF {db.get('patch', '7.3h')} (Auto-Synced)"
            if found_t2 and found_t3:
                b["bootT2"] = found_t2
                b["bootT3"] = found_t3
            if found_ks and len(found_minors) >= 4:
                by_tree = {}
                for rn, tr, ridx in found_minors:
                    # Main runes come first on the page, situational and other-lane runes after them.
                    by_tree.setdefault(tr, {}).setdefault(ridx, rn)
                best_tree = max(by_tree.items(), key=lambda kv: len(kv[1]))[0]
                if len(by_tree[best_tree]) == 3:
                    prim = [by_tree[best_tree][0], by_tree[best_tree][1], by_tree[best_tree][2]]
                    sec = next((rn for rn, tr, _ in found_minors if tr != best_tree), "")
                    if sec:
                        b["runes"] = {"keystone": found_ks, "primary": prim, "secondary": sec}
            if len(found_spells) == 2:
                b["spells"] = found_spells
            updated += 1
        time.sleep(0.15)

    print(f"  WildRiftFire Champion Base Builds synced: {updated}/{len(db.get('champions', []))}")
    return updated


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

    print("[1/7] Syncing Official Wild Rift CN Ranked Stats...")
    if not sync_cn_rank_stats(session, db):
        failed.append("win rates")

    print("[2/7] Syncing WildRiftFire Champion Tier List...")
    if parse_wrf_tier_list(fetch_html(session, f"{WRF_BASE}/tier-list"), db, session) < 50:
        failed.append("champion tiers")

    # These two pages were removed from the site (404), so the stored tiers are kept until they return.
    print("[3/7] Syncing WildRiftFire Item Tier List & Auto-Discovering New Items...")
    parse_wrf_item_tiers(fetch_html(session, f"{WRF_BASE}/item-tier-list"), db, session)

    print("[4/7] Syncing WildRiftFire Rune Tier List & Auto-Discovering New Runes...")
    parse_wrf_rune_tiers(fetch_html(session, f"{WRF_BASE}/rune-tier-list"), db, session)

    print("[5/7] Syncing WildRiftFire Patch Notes...")
    if not parse_wrf_patch_notes(fetch_html(session, f"{WRF_BASE}/patch-notes"), db):
        failed.append("patch notes")

    print("[6/7] Syncing WildRiftFire Official Champion Base Builds...")
    if sync_wrf_champion_guides(session, db) < len(db.get("champions", [])) * 0.8:
        failed.append("champion builds")

    if failed:
        print(f"Sources that did not update: {', '.join(failed)}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"failed={', '.join(failed)}\n")

    print("[7/7] Refreshing Data Dragon version & saving master JSON...")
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
