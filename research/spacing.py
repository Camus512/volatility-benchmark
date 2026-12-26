"""Re-score frozen MAEs on 20 staggered schedules, resetting each test year."""

import argparse
import csv
import sys
from collections import defaultdict
from datetime import date
from math import isfinite, fsum
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
POOLS = ("csi300", "csi500", "csi1000")
FIELDS = ("model", "offset", "days", "feature_bp", "algorithm_bp")


def analyze(rows, horizon=20):
    """Every schedule takes one origin in each block of horizon scored dates."""
    if type(horizon) is not int or horizon < 1:
        raise ValueError("bad horizon")
    by_day = defaultdict(lambda: defaultdict(dict))
    models = set()
    for r in rows:
        try:
            d, p, m = r["day"], r["pool"], r["model"]
            if date.fromisoformat(d).isoformat() != d or p not in POOLS or not m:
                raise ValueError("Invalid date, pool or model")
            n = int(r["n"])
            full, ab = float(r["full"]), float(r["ablated"])
        except (KeyError, TypeError, OverflowError) as exc:
            raise ValueError("Invalid score record") from exc
        if (
            n < 1
            or str(n) != str(r["n"])
            or any(not isfinite(x) or x < 0 for x in (full, ab))
        ):
            raise ValueError("Invalid counts or MAE")
        if m in by_day[d][p]:
            raise ValueError("Duplicate score")
        by_day[d][p][m] = (n, full, ab)
        models.add(m)
    if "OLS" not in models or len(models) < 2:
        raise ValueError("Need full OLS and at least one candidate")
    for day in by_day.values():
        if set(day) != set(POOLS):
            raise ValueError("Missing pool")
        for cell in day.values():
            if set(cell) != models or len({v[0] for v in cell.values()}) != 1:
                raise ValueError("Unpaired models or counts")
    pools = POOLS
    years = defaultdict(list)
    for d in by_day:
        years[d[:4]].append(d)
    acc = defaultdict(lambda: [0.0, 0.0, 0])
    for y, ds in years.items():
        ds.sort()
        for i, d in enumerate(ds):
            off = i % horizon
            pm = by_day[d]
            p = len(pools)
            per = {}
            for m in models:
                f = fsum(pm[pl][m][1] for pl in pools) / p
                a = fsum(pm[pl][m][2] for pl in pools) / p
                per[m] = (f, a)
            ols = per["OLS"][0]
            for m in models:
                f, a = per[m]
                c = acc[(m, off)]
                c[0] += a - f
                c[1] += ols - f
                c[2] += 1

    out = []
    for m in sorted(models):
        for off in range(horizon):
            c = acc.get((m, off))
            if c is None or c[2] == 0:
                raise ValueError("empty group")
            out.append(
                {
                    "model": m,
                    "offset": off,
                    "days": c[2],
                    "feature_bp": c[0] / c[2],
                    "algorithm_bp": c[1] / c[2],
                }
            )
    return out


def study():
    with (ROOT / "data/daily.csv").open(newline="", encoding="utf-8") as f:
        return analyze(csv.DictReader(f))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--csv", action="store_true", help="output zero-based schedule results"
    )
    results = study()
    if parser.parse_args().csv:
        writer = csv.DictWriter(sys.stdout, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(results)
        return
    print(
        "Positive schedules out of 20. Gain = reference MAE minus candidate MAE (daily bp)."
    )
    print(f"{'Model':20} {'With D':>7} {'vs OLS':>7} {'Min D':>8} {'Max D':>8}")
    for m in sorted({r["model"] for r in results}):
        gains = [r for r in results if r["model"] == m]
        changes = [r["feature_bp"] for r in gains]
        lower = sum(x > 0 for x in changes)
        better = sum(x["algorithm_bp"] > 0 for x in gains)
        print(f"{m:20} {lower:7d} {better:7d} {min(changes):8.3f} {max(changes):8.3f}")


if __name__ == "__main__":
    main()
