"""Bundle the existing catalog's two Data Dragon item references for offline preview.

Only the exact item IDs already present in the WRF catalog are permitted.
No runtime URL, user data, or stable app assets are changed.
"""
import json
import re
import struct
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "app/src/main/assets"
OUT = ROOT / "nativepreview/build/downloadedPreviewAssets/icons"
ALLOWED = {"3036", "2501", "447111"}
MAX_BYTES = 512 * 1024


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def download_png(version, item_id):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or item_id not in ALLOWED:
        raise ValueError("Unexpected version or item ID")
    url = f"https://ddragon.leagueoflegends.com/cdn/{version}/img/item/{item_id}.png"
    opener = urllib.request.build_opener(NoRedirect())
    request = urllib.request.Request(url, headers={"User-Agent": "WRF native preview asset preparation"})
    with opener.open(request, timeout=15) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES or len(data) < 33 or data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR":
        raise ValueError("Unexpected PNG header or size")
    width, height = struct.unpack(">II", data[16:24])
    if not (1 <= width <= 512 and 1 <= height <= 512):
        raise ValueError("Unexpected PNG dimensions")
    return data


def main():
    catalog = json.loads((ASSETS / "master_wr_7.3g.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    failures = []
    for item in catalog["items"]:
        icon = item.get("icon") or {}
        if icon.get("source") != "ddragon":
            continue
        item_id = str(icon.get("id", ""))
        if item_id not in {"3036", "2501"}:
            failures.append(f"{item['name']}: new remote item ID requires review")
            continue
        target = OUT / f"ddragon_{item_id}.png"
        target.unlink(missing_ok=True)
        primary = icon.get("ver") or catalog["ddragonPrimary"]
        fallback = icon.get("fallback_id")
        candidates = [(primary, item_id)]
        if fallback:
            candidates.append((catalog["ddragonLegacy"] if len(fallback) == 4 and not icon.get("ver") else catalog["ddragonPrimary"], fallback))
        else:
            candidates.append((catalog["ddragonLegacy"], item_id))
        for version, ident in dict.fromkeys(candidates):
            try:
                target.write_bytes(download_png(version, ident))
                print(f"Bundled {item['name']} from Data Dragon {version}, item {ident}")
                break
            except (OSError, ValueError, urllib.error.URLError) as exc:
                print(f"{item['name']}: {version}/{ident}: {exc}", file=sys.stderr)
        else:
            failures.append(item["name"])
    if failures:
        raise SystemExit("Native offline icon preparation incomplete: " + ", ".join(failures))


if __name__ == "__main__":
    main()
