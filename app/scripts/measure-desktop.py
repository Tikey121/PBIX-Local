"""Read-only RGB and placement checks for compare-desktop.mjs output.

Requires Pillow and NumPy. The first argument contains local Power BI
Desktop PNG/JSON pairs. Each following argument is one completed rendering.
This tool never opens a PBIX or makes a network request.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

import numpy as np
from PIL import Image


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def verified_image(path: Path, info: dict):
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != info["pngSha256"]:
            raise ValueError(f"Image digest mismatch for {path}")
    with Image.open(path) as img:
        return np.asarray(img.convert("RGB"), dtype=np.int16)


def compare(reference: Path, run: Path) -> dict:
    pages = []
    for manifest in sorted(run.glob("*/results.json")):
        report = read(manifest)
        if report["errors"]:
            raise ValueError(f"Unresolved renderer errors in {manifest}")
        folder = manifest.parent
        for p in report["pages"]:
            idx = str(p["i"])
            directory = reference / folder.name
            source = read(directory / f"{idx}.json")
            if report["digest"] != source["sha256"] or p["title"] != source["page"]:
                raise ValueError(f"Different report or page in {directory}/{idx}")
            expected = verified_image(directory / f"{idx}.png", source)
            row = {"report": folder.name, "page": p["title"], "index": p["i"]}
            boxes = {b["id"]: b for b in source["visuals"]}
            for mode in ("app", "light"):
                key = f"{idx}-{mode}"
                detail = read(folder / f"{key}.json")
                actual = verified_image(folder / f"{key}.png", detail)
                height = min(expected.shape[0], actual.shape[0])
                width = min(expected.shape[1], actual.shape[1])
                diff = np.abs(expected[:height, :width] - actual[:height, :width])
                seen = {b["id"]: b for b in detail["visuals"]}
                delta = max((abs(boxes[k][attr] - seen[k][attr])
                             for k in boxes.keys() & seen.keys()
                             for attr in ("x", "y", "w", "h")), default=0)
                row[mode] = {
                    "meanAbsoluteRGB": float(diff.mean()),
                    "percentAbove24": float((diff.max(axis=-1) > 24).mean()) * 100,
                    "sameSize": expected.shape == actual.shape,
                    "maxPositionOrSizeDelta": delta,
                    "missing": sorted(boxes.keys() - seen.keys()),
                    "extra": sorted(seen.keys() - boxes.keys()),
                }
            pages.append(row)
    if not pages:
        raise ValueError(f"No comparison manifests in {run}")
    result = {"pages": pages}
    for mode in ("app", "light"):
        result[mode] = {
            key: mean(p[mode][key] for p in pages)
            for key in ("meanAbsoluteRGB", "percentAbove24")
        }
    return result


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("reference", type=Path)
    cli.add_argument("runs", nargs="+", type=Path)
    cli.add_argument("--expect-pages", type=int)
    cli.add_argument("--strict", action="store_true", help="Require a matching set, same size and at most 1 px displacement")
    args = cli.parse_args()
    for run in args.runs:
        metrics = compare(args.reference, run)
        pages = metrics["pages"]
        if args.expect_pages is not None and len(pages) != args.expect_pages:
            raise ValueError(f"Expected {args.expect_pages} pages, found {len(pages)}")
        if args.strict:
            for page in pages:
                for mode in ("app", "light"):
                    m = page[mode]
                    if m["missing"] or m["extra"] or not m["sameSize"] or m["maxPositionOrSizeDelta"] > 1.01:
                        raise ValueError(f"{page['report']} {page['index']} {mode}: {m}")
        (run / "measurements.json").write_text(
            json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(run.name, len(pages), metrics["app"], metrics["light"])
