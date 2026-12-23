#!/usr/bin/env python3
import argparse, asyncio, datetime, json, os, re, sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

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
    "lord dominiks regard": "Lord Dominik's Regard", "lord dominiks regards": "Lord Dominik's Regard",
    "lord dominik's regards": "Lord Dominik's Regard", "liandrys torment": "Liandry's Torment",
    "rabadons deathcap": "Rabadon's Deathcap", "zhonyas hourglass": "Zhonya's Hourglass",
    "banshees veil": "Banshee's Veil", "rylais crystal scepter": "Rylai's Crystal Scepter",
    "ludens echo": "Luden's Echo", "archangels staff": "Archangel's Staff",
    "seraphs embrace": "Seraph's Embrace", "nashors tooth": "Nashor's Tooth",
    "oceanids trident": "Oceanid's Trident", "bloodletters curse": "Bloodletter's Curse",
    "guinsoos rageblade": "Guinsoo's Rageblade", "runaans hurricane": "Runaan's Hurricane",
    "wits end": "Wit's End", "serpents fang": "Serpent's Fang",
    "youmuus ghostblade": "Youmuu's Ghostblade", "seryldas grudge": "Serylda's Grudge",
    "overlords bloodmail": "Overlord's Bloodmail", "steraks gage": "Sterak's Gage",
    "deaths dance": "Death's Dance", "zekes convergence": "Zeke's Convergence",
    "knights vow": "Knight's Vow", "winters approach": "Winter's Approach",
    "randuins omen": "Randuin's Omen", "dead mans plate": "Dead Man's Plate",
    "warmogs armor": "Warmog's Armor", "amaranths twinguard": "Amaranth's Twinguard",
    "shurelyas battlesong": "Shurelya's Battlesong", "mikaels blessing": "Mikael's Blessing",
    "berserkers greaves": "Berserker's Greaves", "mercurys treads": "Mercury's Treads",
    "ionian boots": "Ionian Boots of Lucidity", "spellslingers shoes": "Spellslinger's Shoes",
    "seekers armguard": "Seeker's Armguard", "mejais soulstealer": "Mejai's Soulstealer",
    "blade of the ruined king": "Blade of the Ruined King", "botrk": "Blade of the Ruined King",
    "collector": "The Collector",
    "staff of flowing water": "Staff of Flowing Waters",
    "staff of flowing waters": "Staff of Flowing Waters",
}

EXTRA_ITEMS = ("Staff of Flowing Water",)

RUNE_ALIASES = {
    "summon aery": "Aery", "aery": "Aery", "coup de grace": "Coup de Grace",
    "coup de grâce": "Coup de Grace", "legend alacrity": "Legend: Alacrity",
    "legend: alacrity": "Legend: Alacrity", "legend bloodline": "Legend: Bloodline",
    "legend: bloodline": "Legend: Bloodline", "legend haste": "Legend: Haste",
    "legend: haste": "Legend: Haste", "courage of the colossus": "Courage of the Colossus",
    "grasp of the undying": "Grasp of the Undying", "font of life": "Font of Life",
    "hextech flashtraption": "Hextech Flashtraption", "hexflash": "Hextech Flashtraption",
    "eyeball collector": "Eyeball Collection", "eyeball collection": "Eyeball Collection",
    "sweet tooth": "Botanist", "glacial augment": "Ice Overlord",
    "aftershock": "Ice Overlord", "press the attack": "Empowerment",
}

SPELL_ALIASES = {k: k.title() for k in ("flash", "ignite", "barrier", "heal", "exhaust", "ghost", "cleanse", "smite", "teleport")}
BLOCKED_TYPES = {"image", "media", "font"}
BLOCKED_DOMAINS = (
    "googlesyndication.com", "doubleclick.net", "googletagmanager.com", "google-analytics.com",
    "amazon-adsystem.com", "adnxs.com", "rubiconproject.com", "pubmatic.com", "openx.net",
    "criteo.com", "facebook.net", "youtube.com", "ytimg.com", "vimeo.com", "tiktok.com",
    "nitrocdn.com", "playwire.com", "intergi.com",
)

def norm_key(t: str) -> str:
    return re.sub(r"\s+", " ", (t or "").replace("\u2019", "'").replace("\u2018", "'").replace("\u00a0", " ")).strip().lower()

def norm_compact(t: str) -> str:
    return re.sub(r"[^a-z0-9]", "", norm_key(t))

def build_lookups(db: Dict[str, Any]) -> Dict[str, Dict[str, str]]:
    def make_pair(names: List[str], aliases: Dict[str, str], extras: Tuple[str, ...] = ()) -> Tuple[Dict[str, str], Dict[str, str]]:
        ex, cp = {}, {}
        for n in names:
            ex[norm_key(n)] = n
            cp[norm_compact(n)] = n
        for k, v in aliases.items():
            target = (
                ex.get(norm_key(v))
                or ex.get(norm_key(v.rstrip("s")))
                or ex.get(norm_key(v + "s"))
            )
            if target:
                ex[norm_key(k)] = target
                cp[norm_compact(k)] = target
        for n in extras:
            if norm_key(n) not in ex:
                ex[norm_key(n)] = n
                cp[norm_compact(n)] = n
        return ex, cp

    ie, ic = make_pair([x["name"] for x in db.get("items", [])], ITEM_ALIASES, EXTRA_ITEMS)
    ke, kc = make_pair([x["name"] for x in db.get("runes", {}).get("keystones", [])], RUNE_ALIASES)
    minor_names = [r.split(" (")[0].strip() for rows in db.get("runes", {}).get("trees", {}).values() for row in rows for r in row]
    me, mc = make_pair(minor_names, RUNE_ALIASES)
    se, sc = make_pair([x["name"] for x in db.get("spells", [])], SPELL_ALIASES)
    ce, cc = make_pair([x["name"] for x in db.get("champions", [])], {})
    return {"ie": ie, "ic": ic, "ke": ke, "kc": kc, "me": me, "mc": mc, "se": se, "sc": sc, "ce": ce, "cc": cc}

def resolve(raw: str, ex: Dict[str, str], cp: Dict[str, str]) -> Optional[str]:
    return ex.get(norm_key(raw)) or cp.get(norm_compact(raw))

def extract_ordered(tokens: List[str], ex: Dict[str, str], cp: Dict[str, str]) -> Tuple[List[str], List[str]]:
    cleaned = [re.sub(r"\s+", " ", (t or "").replace("\u2019", "'")).strip() for t in tokens if (t or "").strip()]
    found, unk, i, n = [], [], 0, len(cleaned)
    while i < n:
        matched, step = None, 1
        for span in (4, 3, 2, 1):
            if i + span <= n:
                res = resolve(" ".join(cleaned[i:i + span]), ex, cp)
                if res:
                    matched, step = res, span
                    break
        if matched:
            found.append(matched)
            i += step
        else:
            if len(cleaned[i]) > 2:
                unk.append(cleaned[i])
            i += 1
    return found, unk

def slice_sec(lines: List[str], starts: Tuple[str, ...], stops: Tuple[str, ...]) -> List[str]:
    idx0 = next((i + 1 for i, ln in enumerate(lines) if any(ln.upper() == h or ln.upper().startswith(h + " ") for h in starts)), -1)
    if idx0 == -1:
        return []
    out = []
    for ln in lines[idx0:]:
        up = ln.upper()
        if any(up == h or up.startswith(h + " ") or (len(h) >= 6 and h in up) for h in stops):
            break
        out.append(ln)
    return out

def parse_guide(dom: Dict[str, Any], lk: Dict[str, Dict[str, str]], champ_name: str = "") -> Dict[str, Any]:
    body = dom.get("bodyText", "") or ""
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in body.splitlines() if ln.strip()]
    res: Dict[str, Any] = {"patch": None, "tier": None, "bootT2": None, "bootT3": None, "core": [], "runes": None, "spells": [], "counteredBy": [], "skillOrder": None, "unknownItems": []}

    mp = re.search(r"\bPATCH\s*\n?\s*(\d+\.\d+[a-z]?)\b", body, re.I) or re.search(r"Patch\s+(\d+\.\d+[a-z]?)", dom.get("title", ""), re.I)
    if mp:
        res["patch"] = mp.group(1).lower()

    mt = re.search(r"\bTIER\s*\n\s*(S\+|S|A|B|C|D)\b", body) or re.search(r"ranked\s+Tier\s+(S\+|S|A|B|C|D)\b", body, re.I)
    if mt:
        res["tier"] = mt.group(1).upper()

    b_toks = dom.get("bootsTokens") or slice_sec(lines, ("BOOTS",), ("FINAL BUILD", "SITUATIONAL", "SUMMONER SPELLS", "RUNES", "SKILL ORDER"))
    for bf in extract_ordered(b_toks, lk["ie"], lk["ic"])[0]:
        if bf in BOOT_T2_TO_T3:
            res["bootT2"], res["bootT3"] = bf, BOOT_T2_TO_T3[bf]; break
        if bf in BOOT_T3_TO_T2:
            res["bootT3"], res["bootT2"] = bf, BOOT_T3_TO_T2[bf]; break

    f_toks = dom.get("finalBuildTokens") or slice_sec(lines, ("FINAL BUILD",), ("SUMMONER SPELLS", "SITUATIONAL", "RUNES", "SKILL ORDER", "QUICK SKILL", "IS COUNTERED BY", "ADVERTISEMENT", "AUTHOR:"))
    f_items, unk = extract_ordered(f_toks, lk["ie"], lk["ic"])
    core = []
    for it in f_items:
        if it in BOOT_T2_TO_T3:
            if not res["bootT2"]:
                res["bootT2"], res["bootT3"] = it, BOOT_T2_TO_T3[it]
        elif it in BOOT_T3_TO_T2:
            if not res["bootT3"]:
                res["bootT3"], res["bootT2"] = it, BOOT_T3_TO_T2[it]
        elif it != "Boots of Speed" and it not in core:
            core.append(it)
    res["core"] = core[:5]
    noise = {"advertisement", "palworld", "hokfire", "view guides", "wildriftfire"}
    res["unknownItems"] = [u for u in unk if len(u) >= 4 and not any(w in u.lower() for w in noise)]

    s_toks = dom.get("spellsTokens") or slice_sec(lines, ("SUMMONER SPELLS",), ("SITUATIONAL SPELLS", "RUNES", "SITUATIONAL ITEMS", "SKILL ORDER", "AUTHOR:"))
    res["spells"] = list(dict.fromkeys(extract_ordered(s_toks, lk["se"], lk["sc"])[0]))[:2]

    r_toks = dom.get("runesTokens") or slice_sec(lines, ("RUNES",), ("VS", "SITUATIONAL RUNES", "SITUATIONAL ITEMS", "SKILL ORDER", "ADVERTISEMENT", "AUTHOR:", "BUILD GUIDE"))
    r_found = list(dict.fromkeys(extract_ordered(r_toks, {**lk["ke"], **lk["me"]}, {**lk["kc"], **lk["mc"]})[0]))
    ks = next((r for r in r_found if norm_key(r) in lk["ke"]), None)
    minors = [r for r in r_found if norm_key(r) in lk["me"]]
    if ks and len(minors) >= 4:
        res["runes"] = {"keystone": ks, "primary": minors[:3], "secondary": minors[3]}

    c_toks = dom.get("counterTokens") or slice_sec(lines, ("IS COUNTERED BY",), ("SYNERGIZES WITH", "HOW TO PLAY", "GAMEPLAY", "ABILITIES", "WATCH ON"))
    if not c_toks:
        c_toks = next((lines[i + 1:i + 12] for i, ln in enumerate(lines) if "IS COUNTERED BY" in ln.upper()), [])
    c_found = extract_ordered(c_toks, lk["ce"], lk["cc"])[0]
    res["counteredBy"] = [cn for cn in dict.fromkeys(c_found) if norm_key(cn) != norm_key(champ_name)][:5]

    so = (dom.get("skillOrder") or "").strip()
    if re.match(r"^[QWE]\s*>\s*[QWE]\s*>\s*[QWE]$", so):
        res["skillOrder"] = so
    return res

DOM_JS = r"""() => {
  const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const findBox = pats => {
    const els = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,div,span,p'));
    for (const el of els) {
      if (el.children.length > 2) continue;
      const t = clean(el.innerText).toUpperCase();
      if (t && t.length <= 48 && pats.includes(t)) return el.parentElement || el;
    }
    for (const el of els) {
      if (el.children.length > 2) continue;
      const t = clean(el.innerText).toUpperCase();
      if (t && t.length <= 48 && pats.some(p => p.length >= 10 && t.includes(p))) return el.parentElement || el;
    }
    return null;
  };
  const labels = box => {
    if (!box) return [];
    const out = [];
    box.querySelectorAll('img[alt],img[title]').forEach(img => {
      const a = clean(img.getAttribute('alt') || img.getAttribute('title') || '');
      if (a.length > 1 && a.length < 45) out.push(a);
    });
    const lines = (box.innerText || '').split('\n').map(clean).filter(Boolean);
    return out.length >= 2 ? out : lines;
  };
  let skillOrder = '';
  const sb = findBox(['QUICK SKILL ORDER']);
  if (sb) {
    const u = [...new Set((sb.innerText || '').match(/\b[QWE]\b/g) || [])];
    if (u.length === 3) skillOrder = u.join(' > ');
  }
  return {
    title: document.title || '',
    bodyText: document.body ? (document.body.innerText || '') : '',
    bootsTokens: labels(findBox(['BOOTS'])),
    finalBuildTokens: labels(findBox(['FINAL BUILD'])),
    spellsTokens: labels(findBox(['SUMMONER SPELLS'])),
    runesTokens: labels(findBox(['RUNES'])),
    counterTokens: labels(findBox(['IS COUNTERED BY'])),
    skillOrder
  };
}"""

def sustain_text(core: List[str], boot_t3: str, runes: Dict[str, Any], fallback: str) -> str:
    p = []
    for item, lbl in [("Bloodthirster", "Bloodthirster (+15% LS)"), ("Blade of the Ruined King", "BotRK (+12% LS)"), ("Riftmaker", "Riftmaker Omnivamp"), ("Sundered Sky", "Sundered Sky Heal"), ("Warmog's Armor", "Warmog's Regen"), ("Unending Despair", "Unending Despair Heal"), ("Diadem of Songs", "Diadem Aura"), ("Harmonic Echo", "Harmonic Echo"), ("Cryptbloom", "Cryptbloom Heal Nova"), ("Rod of Ages", "Rod of Ages Eternity"), ("Zhonya's Hourglass", "Zhonya's Stasis")]:
        if item in core: p.append(lbl)
    all_r = [runes.get("keystone", "")] + list(runes.get("primary", [])) + [runes.get("secondary", "")]
    if "Legend: Bloodline" in all_r: p.append("Legend: Bloodline (1–7% Omni)")
    if "Fleet Footwork" in all_r: p.append("Fleet Footwork")
    if "Conqueror" in all_r and len(p) < 3: p.append("Conqueror")
    if boot_t3 == "Immortal Treads": p.append("Immortal Treads (5–10% Omni)")
    elif boot_t3 == "Gunmetal Greaves": p.append("Gunmetal Greaves (+5% LS)")
    return " + ".join(p[:4]) if p else fallback

def candidate_slugs(champ: Dict[str, Any]) -> List[str]:
    base = champ["slug"]
    nm = champ["name"].lower()
    raw = [
        base,
        re.sub(r"[^a-z0-9]+", "-", nm.replace("&", "amp").replace("'", "")).strip("-"),
        re.sub(r"[^a-z0-9]+", "-", nm.replace("&", "and").replace("'", "")).strip("-"),
        re.sub(r"[^a-z0-9]+", "-", nm.replace("&", "").replace("'", "")).strip("-"),
        re.sub(r"[^a-z0-9]+", "-", nm.split("&")[0].replace("'", "")).strip("-"),
        base.replace("-", ""),
    ]
    return list(dict.fromkeys(s for s in raw if s))

async def scrape_one(ctx, champ: Dict[str, Any], lk: Dict[str, Dict[str, str]], sem: asyncio.Semaphore) -> Tuple[str, Optional[Dict[str, Any]], Optional[str]]:
    slugs = candidate_slugs(champ)
    last_err = "failed"
    async with sem:
        for slug in slugs:
            url = f"https://www.wildriftfire.com/guide/{slug}"
            for attempt in range(3):
                page = await ctx.new_page()
                try:
                    await page.route("**/*", lambda r: r.abort() if (r.request.resource_type in BLOCKED_TYPES or any(d in r.request.url.lower() for d in BLOCKED_DOMAINS)) else r.continue_())
                    resp = await page.goto(url, wait_until="domcontentloaded", timeout=35000)
                    if resp and resp.status == 404:
                        last_err = f"HTTP 404 ({slug})"
                        break
                    if resp and resp.status >= 400:
                        raise RuntimeError(f"HTTP {resp.status}")
                    try:
                        await page.wait_for_function("() => document.body && /FINAL BUILD/i.test(document.body.innerText)", timeout=12000)
                    except Exception:
                        await page.wait_for_timeout(2500)
                    parsed = parse_guide(await page.evaluate(DOM_JS), lk, champ["name"])
                    parsed["resolvedSlug"] = slug
                    if len(parsed["core"]) < 5 and attempt < 2:
                        await asyncio.sleep(2.0 * (attempt + 1))
                        continue
                    return champ["name"], parsed, None
                except Exception as e:
                    last_err = str(e)
                    if attempt < 2:
                        await asyncio.sleep(2.0 * (attempt + 1))
                        continue
                    return champ["name"], None, last_err
                finally:
                    try: await page.close()
                    except Exception: pass
    return champ["name"], None, last_err

async def run(args) -> int:
    from playwright.async_api import async_playwright
    db = json.loads(Path(args.input).read_text("utf-8"))
    lk = build_lookups(db)
    targets = db["champions"]
    if args.champs:
        wanted = {norm_key(x) for x in args.champs.split(",") if x.strip()}
        targets = [c for c in targets if norm_key(c["name"]) in wanted or norm_key(c["slug"]) in wanted]
    print(f"Syncing {len(targets)} champions (concurrency={args.concurrency})...", flush=True)

    sem = asyncio.Semaphore(args.concurrency)
    results: Dict[str, Tuple[Optional[Dict[str, Any]], Optional[str]]] = {}
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True, args=["--disable-blink-features=AutomationControlled", "--no-sandbox", "--disable-dev-shm-usage"])
        ctx = await browser.new_context(user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", viewport={"width": 1366, "height": 900}, locale="en-US")
        await ctx.add_init_script("Object.defineProperty(navigator, 'webdriver', { get: () => undefined });")
        done = 0
        for coro in asyncio.as_completed([scrape_one(ctx, c, lk, sem) for c in targets]):
            name, parsed, err = await coro
            results[name] = (parsed, err)
            done += 1
            if done % 15 == 0 or done == len(targets):
                print(f"Progress: {done}/{len(targets)}", flush=True)
        await browser.close()

    updated, unchanged, failed, unk_all, patches = [], [], [], set(), {}
    for c in targets:
        name = c["name"]
        parsed, err = results.get(name, (None, "missing"))
        if err or not parsed:
            failed.append(f"{name}: {err}"); continue
        if parsed["patch"]:
            patches[parsed["patch"]] = patches.get(parsed["patch"], 0) + 1
        for u in parsed["unknownItems"]:
            unk_all.add(f"{name}: {u}")
        b, ch = c["build"], []
        if parsed.get("resolvedSlug") and c.get("slug") != parsed["resolvedSlug"]:
            ch.append(f"Slug: {c.get('slug')} -> {parsed['resolvedSlug']}"); c["slug"] = parsed["resolvedSlug"]
        if len(parsed["core"]) == 5:
            if b["core"] != parsed["core"]:
                ch.append(f"Items: {b['core']} -> {parsed['core']}"); b["core"] = parsed["core"]
        else:
            failed.append(f"{name}: parsed {len(parsed['core'])}/5 items ({parsed['core']})")
        if parsed["bootT2"] and b["bootT2"] != parsed["bootT2"]:
            ch.append(f"Boots: {b['bootT2']} -> {parsed['bootT2']}"); b["bootT2"], b["bootT3"] = parsed["bootT2"], parsed["bootT3"]
        if parsed["runes"] and b["runes"] != parsed["runes"]:
            ch.append(f"Runes: {b['runes']['keystone']} -> {parsed['runes']['keystone']}"); b["runes"] = parsed["runes"]
        if len(parsed["spells"]) == 2 and b["spells"] != parsed["spells"]:
            ch.append(f"Spells: {b['spells']} -> {parsed['spells']}"); b["spells"] = parsed["spells"]
        if parsed["tier"] in ("S+", "S", "A", "B", "C", "D") and c["tier"] != parsed["tier"]:
            ch.append(f"Tier: {c['tier']} -> {parsed['tier']}"); c["tier"] = parsed["tier"]
            if c.get("lanes"): c["tierByLane"][c["lanes"][0]] = parsed["tier"]
        if parsed["counteredBy"]: c["counteredBy"] = parsed["counteredBy"]
        if parsed["skillOrder"] and b.get("skillOrder") != parsed["skillOrder"]:
            ch.append(f"Skills: {b.get('skillOrder')} -> {parsed['skillOrder']}"); b["skillOrder"] = parsed["skillOrder"]
        if len(parsed["core"]) == 5:
            b["source"], b["verified"] = f"WRF {parsed['patch'] or db.get('patch', '7.3h')}", True
            if ch:
                b["sustain"] = sustain_text(b["core"], b["bootT3"], b["runes"], b["sustain"])
                updated.append(f"- **{name}**: " + " | ".join(ch))
            else:
                unchanged.append(name)

    if patches:
        db["patch"] = max(patches.items(), key=lambda kv: kv[1])[0]
    db["patchDate"] = db["rosterCutoff"] = datetime.date.today().isoformat()
    if updated or unchanged:
        m = re.match(r"^(\d+)\.(\d+)\.(\d+)$", db.get("schemaVersion", "3.5.5"))
        db["schemaVersion"] = f"{m.group(1)}.{m.group(2)}.{int(m.group(3)) + 1}" if m else "3.5.6"

    Path(args.output).write_text(json.dumps(db, ensure_ascii=False, separators=(",", ":")), "utf-8")
    if args.also_update_asset and Path(args.also_update_asset).exists():
        Path(args.also_update_asset).write_text(json.dumps(db, ensure_ascii=False, separators=(",", ":")), "utf-8")

    rep = [f"## WildRiftFire Auto-Sync Report (Patch `{db['patch']}` • Schema `v{db['schemaVersion']}`)", f"- **Updated:** {len(updated)} | **Unchanged:** {len(unchanged)} | **Failed:** {len(failed)}", ""]
    if updated: rep += ["### Updated Builds"] + updated[:80] + [""]
    if failed: rep += ["### Failed / Partial"] + [f"- {x}" for x in failed[:40]] + [""]
    if unk_all: rep += ["### Unknown Items"] + [f"- {x}" for x in sorted(unk_all)[:25]]
    txt = "\n".join(rep)
    print("\n" + txt, flush=True)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(os.environ["GITHUB_STEP_SUMMARY"]).write_text(txt + "\n", "utf-8")
    return 0

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--input", default="master_wr_live.json")
    p.add_argument("--output", default="master_wr_live.json")
    p.add_argument("--also-update-asset", default="")
    p.add_argument("--champs", default="")
    p.add_argument("--concurrency", type=int, default=4)
    sys.exit(asyncio.run(run(p.parse_args())))
