"""Run from the project root with python -m volbench."""

import argparse
import csv
import json
from collections import defaultdict
from datetime import date, timedelta
from math import isfinite
from pathlib import Path
from random import Random
from statistics import fmean

from .core import compare

DATA = Path(__file__).resolve().parent.parent / "data"


def synthetic(seed=23):
    """Teaching fixture only. Both forecasts are made before the new observation."""
    rng = Random(seed)
    for i in range(100):
        for j in range(3):
            state = 25 + 3 * j + rng.random() * 10
            base = state + rng.gauss(0, 3)
            new = state + rng.gauss(0, 2)
            actual = state + rng.gauss(0, 2)
            yield dict(
                day=str(date(2024, 1, 1) + timedelta(days=i)),
                asset=f"demo{j}",
                baseline=max(0, base),
                candidate=max(0, new),
                actual=max(0, actual),
            )


def board(pool, year):
    pairs = defaultdict(dict)
    with (DATA / "daily.csv").open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if pool != "all" and r["pool"] != pool:
                continue
            if year != "all" and not r["day"].startswith(year):
                continue
            key = r["day"], r["pool"]
            bucket = pairs[r["model"]]
            if key in bucket:
                raise ValueError("Duplicate observation")
            n, a, b = int(r["n"]), float(r["full"]), float(r["ablated"])
            if n < 1 or not all(isfinite(x) and x >= 0 for x in (a, b)):
                raise ValueError("Invalid daily aggregate")
            bucket[key] = n, a, b
    reference = {k: v[0] for k, v in pairs["OLS"].items()}
    if len(pairs) != 15 or not reference:
        raise ValueError("Incomplete leaderboard")
    with (DATA / "windows.csv").open(newline="", encoding="utf-8") as f:
        expected = {
            (r["pool"], r["year"]): (int(r["test_days"]), int(r["test_rows"]))
            for r in csv.DictReader(f)
            if pool in ("all", r["pool"]) and year in ("all", r["year"])
        }
    counts = defaultdict(list)
    for (d, p), n in reference.items():
        counts[p, d[:4]].append(n)
    if {k: (len(ns), sum(ns)) for k, ns in counts.items()} != expected:
        raise ValueError("Incomplete sampling windows")
    for m, values in pairs.items():
        if {k: v[0] for k, v in values.items()} != reference:
            raise ValueError("Mismatch for " + m)
    return sorted(
        (
            fmean(a for _, a, _ in vals.values()),
            model,
            fmean(b for _, _, b in vals.values()),
        )
        for model, vals in pairs.items()
    )


def main():
    p = argparse.ArgumentParser(
        description="Rebuild a leaderboard or compare your own forecasts."
    )
    p.add_argument(
        "--pool", choices=["all", "csi300", "csi500", "csi1000"], default="all"
    )
    p.add_argument("--year", choices=["all", "2024", "2025", "2026"], default="all")
    src = p.add_mutually_exclusive_group()
    src.add_argument("--csv", type=Path)
    src.add_argument("--demo", action="store_true")
    p.add_argument("--block", type=int, default=20)
    args = p.parse_args()
    if args.demo or args.csv:
        if args.pool != "all" or args.year != "all":
            p.error("--pool and --year apply only to the bundled panel")
        if args.csv:
            with args.csv.open(newline="", encoding="utf-8-sig") as f:
                result = compare(csv.DictReader(f), block=args.block)
        else:
            print("Synthetic example, arbitrary units")
            result = compare(synthetic(), block=args.block)
        print(json.dumps(result, indent=2, allow_nan=False))
        return
    print("Model             MAE       No D     D gain   |  Lower MAE is better")
    for a, m, b in board(args.pool, args.year):
        gain = f"{1 - a / b:+.3%}" if b else "n/a"
        print(f"{m:16} {a:7.3f}   {b:8.3f}    {gain}")


if __name__ == "__main__":
    main()
