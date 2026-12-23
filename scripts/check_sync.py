"""Compare a freshly synced database with the previous one before it reaches phones.

Usage: python scripts/check_sync.py OLD.json NEW.json

Prints a Markdown report (also to $GITHUB_STEP_SUMMARY) and exits 1 when the new file is unsafe
to publish. Phones download this file directly from the main branch, so a bad sync would break
the app for everyone.
"""
import json
import os
import re
import sys
from pathlib import Path

LANES = {"Baron", "Jungle", "Mid", "Dragon", "Support"}
TIERS = {"S+", "S", "A", "B", "C", "D"}


def patch_key(patch):
    m = re.match(r"^(\d+)\.(\d+)([a-z]?)$", str(patch or ""))
    return (int(m.group(1)), int(m.group(2)), m.group(3)) if m else None


def rune_names(db):
    runes = db.get("runes") or {}
    keystones = {k["name"] for k in runes.get("keystones", [])}
    minors = {e.split(" (")[0].strip() for rows in runes.get("trees", {}).values() for row in rows for e in row}
    return keystones, minors


def build_problems(b, items, keystones, minors):
    core = b.get("core") or []
    out = []
    if len(core) != 5 or len(set(core)) != 5:
        out.append(f"core build is not 5 different items: {core}")
    unknown = [i for i in [*core, b.get("bootT2"), b.get("bootT3")] if i not in items]
    if unknown:
        out.append(f"unknown items: {unknown}")
    r = b.get("runes") or {}
    if r.get("keystone") not in keystones:
        out.append(f"unknown keystone: {r.get('keystone')}")
    bad = [x for x in [*(r.get("primary") or []), r.get("secondary")] if x not in minors]
    if bad:
        out.append(f"unknown runes: {bad}")
    return out


def measured_problems(c, items, keystones, minors, names):
    out = []
    for lane, kinds in (c.get("measured") or {}).items():
        if lane == "days":
            continue
        if lane not in LANES:
            out.append(f"measured results for unknown lane: {lane}")
        rows = [([n], names, w) for n, w in (kinds.get("vs") or {}).items()]
        rows += [(core, items, w) for core, *w in kinds.get("cores") or []]
        rows += [(page, keystones | minors, w) for page, *w in kinds.get("runes") or []]
        bad = {n for listed, known, _ in rows for n in listed if n not in known}
        if bad:
            out.append(f"{lane} measured results name unknown things: {sorted(bad)}")
        if any(not 0 <= win <= 100 or weight <= 0 for _, _, (win, weight) in rows):
            out.append(f"{lane} measured results have an impossible number")
    return out


def champion_problems(c, items, keystones, minors, names):
    out = build_problems(c.get("build") or {}, items, keystones, minors)
    for lane, b in (c.get("altBuilds") or {}).items():
        if lane not in LANES:
            out.append(f"build for unknown lane: {lane}")
        out += [f"{lane} build: {p}" for p in build_problems(b, items, keystones, minors)]
    for label, listed in (("counters", c.get("counteredBy") or []), *(c.get("counteredByLane") or {}).items()):
        bad = [n for n in listed if n not in names or n == c["name"]]
        if bad:
            out.append(f"bad {label} counters: {bad}")
    if not c.get("lanes") or not set(c["lanes"]) <= LANES:
        out.append(f"bad lanes: {c.get('lanes')}")
    if c.get("tier") not in TIERS or not set((c.get("tierByLane") or {}).values()) <= TIERS:
        out.append("bad tier")
    out += measured_problems(c, items, keystones, minors, names)
    for by_lane in (c.get("rankStats") or {}).values():
        if any(not 0 <= v <= 100 for arr in by_lane.values() for v in arr):
            out.append("rate outside 0-100")
            break
    return out


def check(old, new):
    errors = []
    for key, floor in (("champions", 50), ("items", 50)):
        n_old, n_new = len(old.get(key, [])), len(new.get(key, []))
        if n_new < max(floor, n_old):
            errors.append(f"{key} dropped from {n_old} to {n_new}")
    po, pn = patch_key(old.get("patch")), patch_key(new.get("patch"))
    if not pn or (po and pn < po):
        errors.append(f"patch went from {old.get('patch')} to {new.get('patch')}")
    if (new.get("statsDate") or "") < (old.get("statsDate") or ""):
        errors.append(f"stats date went back to {new.get('statsDate')}")

    n_old, n_new = (sum("measured" in c for c in db.get("champions", [])) for db in (old, new))
    if n_new < n_old * 0.9:
        errors.append(f"champions with measured results dropped from {n_old} to {n_new}")

    def problems(db):
        items = {i["name"] for i in db.get("items", [])}
        ks, mn = rune_names(db)
        names = {c["name"] for c in db.get("champions", [])}
        return {(c["name"], p) for c in db.get("champions", []) for p in champion_problems(c, items, ks, mn, names)}

    # Problems that were already published do not block a sync; new ones do.
    errors += [f"{name}: {p}" for name, p in sorted(problems(new) - problems(old))]
    return errors


def report(old, new):
    before = {c["name"]: c for c in old.get("champions", [])}
    lines = [
        f"- Patch: {old.get('patch')} -> {new.get('patch')}",
        f"- Stats date: {old.get('statsDate')} -> {new.get('statsDate')}",
    ]
    for key in ("champions", "items"):
        names = {x["name"] for x in old.get(key, [])}
        added = [x["name"] for x in new.get(key, []) if x["name"] not in names]
        lines.append(f"- {key.capitalize()}: {len(new.get(key, []))}" + (f", new: {', '.join(added)}" if added else ""))
    changes = {"tier": [], "build": [], "rankStats": [], "altBuilds": [], "counteredBy": [], "measured": []}
    for c in new.get("champions", []):
        o = before.get(c["name"])
        if not o:
            continue
        if o.get("tierByLane") != c.get("tierByLane") or o.get("tier") != c.get("tier"):
            changes["tier"].append(f"{c['name']}: {o.get('tierByLane')} -> {c.get('tierByLane')}")
        ob, nb = ({k: v for k, v in (x.get("build") or {}).items() if k not in ("source", "verified")} for x in (o, c))
        if ob != nb:
            diff = "; ".join(f"{k} {ob.get(k)} -> {nb.get(k)}" for k in nb if ob.get(k) != nb.get(k))
            changes["build"].append(f"{c['name']}: {diff}")
        for key in ("rankStats", "altBuilds", "counteredBy", "measured"):
            if o.get(key) != c.get(key):
                changes[key].append(c["name"])
    for key, label in (("tier", "Tiers"), ("build", "Builds"), ("rankStats", "Win rates"),
                       ("altBuilds", "Other-lane builds"), ("counteredBy", "Countered-by lists"),
                       ("measured", "Measured results")):
        lines.append(f"- {label} changed: {len(changes[key])}")
    for key in ("tier", "build"):
        if changes[key]:
            lines += ["", f"### {'Tier' if key == 'tier' else 'Build'} changes", *[f"- {x}" for x in changes[key]]]
    return lines


def main():
    old, new = (json.loads(Path(p).read_text(encoding="utf-8")) for p in sys.argv[1:3])
    errors = check(old, new)
    lines = ["## Wild Rift daily sync", *report(old, new)]
    if errors:
        lines += ["", "### Not published, these checks failed", *[f"- {e}" for e in errors]]
    text = "\n".join(lines)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(text + "\n")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
