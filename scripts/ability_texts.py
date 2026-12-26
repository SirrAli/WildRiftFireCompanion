"""Save the ability texts of the guides that web/engine/champion-kits.js is read from.

Run it after reading a new or changed champion into that table: python3 scripts/ability_texts.py [champion ...]
"""
import json
import sys

import requests

import sync_wrf
import wrf_guides


def main(names):
    db = json.loads(sync_wrf.DB_PATH.read_text(encoding="utf-8"))
    saved = json.loads(sync_wrf.ABILITY_TEXTS.read_text(encoding="utf-8"))
    session = requests.Session()
    for c in db["champions"]:
        if names and c["name"] not in names:
            continue
        texts = wrf_guides.ability_texts(sync_wrf.fetch_html(session, f"{sync_wrf.WRF_BASE}/guide/{c['slug']}"))
        if texts:
            saved[c["name"]] = texts
        else:
            print(f"{c['name']}: no abilities on the page, kept the old text")
    sync_wrf.ABILITY_TEXTS.write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
