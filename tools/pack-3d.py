#!/usr/bin/env python3
"""Descarga solo el subconjunto masculino de TalktoFit usado por Entreno."""
from __future__ import annotations

import json
import struct
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = "https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/main"
CATALOG_URL = SRC + "/data/catalog.json"
MAP_JS = ROOT / "js" / "exercise-map.js"


def mapped_slugs() -> list[str]:
    text = MAP_JS.read_text(encoding="utf-8")
    start = text.index("var MAP = {")
    end = text.index("};", start)
    slugs = []
    for line in text[start:end].splitlines():
        if ":" not in line or "'" not in line:
            continue
        slug = line.split(":")[-1].strip().strip(",").strip("'")
        if slug and slug not in slugs:
            slugs.append(slug)
    return slugs


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "gym-app-pack-3d"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def save(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def clip_header(blob: bytes) -> dict:
    if blob[:4] != b"TTF1":
        raise ValueError("clip is not TTF1")
    start = struct.unpack_from("<I", blob, 4)[0]
    return json.loads(blob[8:start].decode("utf-8"))


def equipment_names(header: dict) -> set[str]:
    names: set[str] = set()
    if header.get("prop"):
        names.add(header["prop"])
    if header.get("stationary"):
        names.add(header["stationary"])
    for piece in header.get("pieces") or []:
        names.add(piece[0])
    for name in header.get("rigid") or []:
        names.add(name)
    return names


def main() -> None:
    slugs = mapped_slugs()
    catalog = json.loads(fetch(CATALOG_URL))
    by_id = {e["id"]: e for e in catalog}
    missing = [s for s in slugs if s not in by_id]
    if missing:
        raise SystemExit("slugs missing from catalog: " + ", ".join(missing))

    data = ROOT / "data"
    rigs: set[str] = set()
    gear: set[str] = set()
    subset = []
    assets = ["./data/catalog-subset.json", "./data/skins/male.jpg"]

    save(data / "skins" / "male.jpg", fetch(SRC + "/data/skins/male.jpg"))

    for slug in slugs:
        blob = fetch(f"{SRC}/data/clips/{slug}-male.bin")
        save(data / "clips" / f"{slug}-male.bin", blob)
        header = clip_header(blob)
        rig = header["rig"]
        if "female" in rig:
            raise SystemExit(f"{slug} references female rig {rig}")
        rigs.add(rig)
        gear |= equipment_names(header)
        assets.append(f"./data/clips/{slug}-male.bin")
        ex = by_id[slug]
        subset.append({
            "id": ex["id"],
            "name": ex["name"],
            "muscles": ex["muscles"],
            "mistakes": ex.get("mistakes") or [],
            "frames": ex["frames"],
            "fps": ex["fps"],
        })
        print(f"clip {slug} rig={rig} gear={sorted(equipment_names(header))} bytes={len(blob)}")

    for rig in sorted(rigs):
        for ext in (".json", ".bin"):
            rel = f"rigs/{rig}{ext}"
            save(data / rel, fetch(SRC + "/data/" + rel))
            assets.append("./data/" + rel)
            print("rig", rel)

    gym = False
    for name in sorted(gear):
        if name.startswith("gym-"):
            gym = True
        for ext in (".json", ".bin"):
            rel = f"equipment/{name}{ext}"
            save(data / rel, fetch(SRC + "/data/" + rel))
            assets.append("./data/" + rel)
            print("equipment", rel)

    (data / "catalog-subset.json").write_text(json.dumps(subset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    licenses = ROOT / "licenses"
    licenses.mkdir(exist_ok=True)
    save(licenses / "talktofit-3d-exercises-LICENSE.txt", fetch(SRC + "/LICENSE"))
    if gym:
        save(licenses / "gym3d-LICENSE.txt", fetch(SRC + "/data/equipment/gym3d-LICENSE.txt"))
        assets.append("./licenses/gym3d-LICENSE.txt")
    assets.append("./licenses/talktofit-3d-exercises-LICENSE.txt")
    (ROOT / "js" / "precache-3d.json").write_text(json.dumps(sorted(set(assets)), indent=2) + "\n", encoding="utf-8")
    print("mapped", len(slugs), "rigs", sorted(rigs), "equipment", sorted(gear), "gym", gym)


if __name__ == "__main__":
    main()
