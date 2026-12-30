"""Estimate paired daily loss differences with a 20-session reporting lag.

Requires only public aggregates unless rebuilding the two input features.
"""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[1] / "data"
POOLS = ("csi300", "csi500", "csi1000")
INPUTS = DATA / "origin.csv"
RESULT = DATA / "delay.json"
NAMES = ("mean60", "history", "augmented")


def gains():
    cells = {}
    with (DATA / "daily.csv").open(newline="") as stream:
        for row in csv.DictReader(stream):
            if row["model"] not in ("OLS", "ExtraTrees"):
                continue
            key = (row["day"], row["pool"], row["model"])
            if key in cells:
                raise ValueError("Duplicate daily score")
            cells[key] = (int(row["n"]), float(row["full"]))
    days = sorted({key[0] for key in cells})
    y = []
    for day in days:
        deltas = []
        for pool in POOLS:
            n, base = cells[day, pool, "OLS"]
            m, loss = cells[day, pool, "ExtraTrees"]
            if n != m or not n:
                raise ValueError("Unpaired sample")
            deltas.append(base - loss)
        y.append(np.mean(deltas))
    return days, np.array(y)


def summarize(past):
    clean = past[np.isfinite(past)] * 10000
    if not len(clean) or clean.min() < 0:
        raise ValueError("Invalid trailing volatilities")
    lo, med, hi = np.quantile(clean, [.25, .5, .75])
    return med, hi - lo


def export_origins(root, days):
    """No realized outcomes, final asset filters, counts or per-name exports."""
    dates = np.array(days, dtype="datetime64[D]")
    stats = []
    calendar = None
    for pool in POOLS:
        with np.load(root / pool / "panel.npz", allow_pickle=False) as panel:
            cal, stops, past = (panel[key] for key in ("days", "stops", "past"))
        if calendar is not None:
            np.testing.assert_array_equal(calendar, cal)
        calendar = cal
        if (not (cal[1:] > cal[:-1]).all() or len(stops) != len(cal)+1
                or stops[0] or stops[-1] != len(past) or np.any(np.diff(stops) <= 0)):
            raise ValueError("Bad panel")
        pos = cal.searchsorted(dates)
        np.testing.assert_array_equal(cal[pos], dates)
        stats.append([summarize(past[stops[i]:stops[i+1]]) for i in pos])
    x = np.mean(stats, axis=0)
    with INPUTS.open("w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["day", "session", "known", "median_bp", "iqr_bp"])
        for d, i, (m, r) in zip(days, pos, x):
            writer.writerow([d, i-pos[0], cal[i+20], f"{m:.8f}", f"{r:.8f}"])


def inputs(days):
    with INPUTS.open(newline="") as f:
        rows = list(csv.DictReader(f))
    if days != [r["day"] for r in rows]:
        raise ValueError("Dates do not match daily scores")
    origin = np.array([int(r["session"]) for r in rows])
    known = np.array([r["known"] for r in rows], dtype="datetime64[D]")
    dates = np.array(days, dtype="datetime64[D]")
    if not (np.all(known > dates) and np.all(np.diff(known.astype(int)) > 0)):
        raise ValueError("Unexpected availability dates")
    np.testing.assert_array_equal(
        np.searchsorted(known, dates, side="right"),
        np.searchsorted(origin+20, origin, side="right"))
    x = np.array([[float(r["median_bp"]), float(r["iqr_bp"])] for r in rows])
    return origin, x


def ridge(train, outcome, current):
    mean, std = train.mean(axis=0), train.std(axis=0)
    scale = np.where(std > 0, std, 1.)
    z = (train - mean) / scale
    penalty = len(train) * .1 * np.eye(train.shape[1])
    coef = np.linalg.solve(z.T @ z + penalty, z.T @ (outcome - outcome.mean()))
    return outcome.mean() + (current - mean) / scale @ coef


def predict(origin, maturity, y, x=None, *, wait=0):
    """Use labels available by close t+wait. Without x compare carry and history."""
    n = len(origin)
    if wait not in (0, 5, 10, 15) or (wait and x is not None):
        raise ValueError("Intermediate reviews use only completed outcomes")
    if (origin.shape != (n,) or y.shape != (n,)
            or (x is not None and (x.shape != (n, 2) or not np.isfinite(x).all()))
            or not np.all(np.diff(origin) > 0)
            or not np.array_equal(maturity, origin+20)
            or not all(np.isfinite(a).all() for a in (origin, y))):
        raise ValueError("Expected ordered, finite observations with a 20-session lag")
    widths = (3,) if x is None else (3, 5)
    out = np.full((n, 1+len(widths)), np.nan)
    features = np.full((n, widths[-1]), np.nan)
    for i, k in enumerate(np.searchsorted(maturity, origin+wait, side="right")):
        if k > i:
            raise ValueError("Forecast's own outcome was exposed")
        if k < 60:
            continue
        features[i, :3] = y[k-1], y[k-20:k].mean(), y[k-60:k].mean()
        if x is not None:
            features[i, 3:] = x[i]
        valid = np.isfinite(features[:k, 0])
        if valid.sum() < 100:
            continue
        train, outcomes = features[:k][valid], y[:k][valid]
        out[i, 0] = features[i, 0 if x is None else 2]
        for j, width in enumerate(widths, 1):
            out[i, j] = ridge(train[:, :width], outcomes, features[i, :width])
    return out


def evaluate(days, origin, y, x):
    year = np.array([int(d[:4]) for d in days])
    test = year > 2024
    high = np.quantile(x[year == 2024, 0], .9)
    pred = predict(origin, origin+20, y, x)
    if not np.isfinite(pred[test]).all():
        raise ValueError("Missing evaluation estimates")
    err = np.abs(pred - y[:, None])

    def report(mask):
        if not mask.any():
            return {"n": 0}
        loss = y[mask] < 0
        summary = dict(n=int(mask.sum()), losses=int(loss.sum()),
                       mean_gain=round(float(y[mask].mean()), 6))
        for j, name in enumerate(NAMES):
            flag = pred[mask, j] < 0
            summary[name] = dict(mae=round(float(err[mask, j].mean()), 6),
                                 flagged=int(flag.sum()), caught=int((flag & loss).sum()),
                                 false=int((flag & ~loss).sum()), missed=int((~flag & loss).sum()))
        return summary

    result = dict(total=report(test), cutoff_bp=round(float(high), 6),
                  high=report(test & (x[:, 0] > high)),
                  other=report(test & (x[:, 0] <= high)))
    for yr in (2025, 2026):
        idx = np.flatnonzero(year == yr)
        row = report(year == yr)
        # Each start offset separately. Neighbouring offsets are dependent.
        phase = []
        for i in range(20):
            sub = idx[i::20]
            if np.any(np.diff(origin[sub]) < 20):
                raise ValueError("Overlapping phase")
            phase.append(float((err[sub, 1] - err[sub, 2]).mean()))
        row["phase_improvements"] = [round(p, 6) for p in phase]
        result[str(yr)] = row
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--panels", type=Path, help="Regenerate aggregate input from local panels")
    args = parser.parse_args()
    days, y = gains()
    if args.panels:
        export_origins(args.panels, days)
    origin, x = inputs(days)
    result = evaluate(days, origin, y, x)
    RESULT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    for period in ("2025", "2026", "total", "high", "other"):
        row = result[period]
        if not row["n"]:
            print(period, "no observations")
            continue
        print(period, row["n"], row["losses"], row["mean_gain"],
              [row[name]["mae"] for name in NAMES], row["augmented"],
              sum(p>0 for p in row.get("phase_improvements", [])))
