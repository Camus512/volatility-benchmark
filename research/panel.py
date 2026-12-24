"""Turn a locally licensed Qlib snapshot and five aligned scores into private inputs.

This bridge only reads existing files. No network requests or asset-level exports.
"""

import argparse
from pathlib import Path

import numpy as np
from source import POOLS, eligible, volatility


def load_close(db, names, start, stop):
    close = np.full((stop - start, len(names)), np.nan)
    for j, code in enumerate(names):
        if not code.isalnum():
            raise ValueError("Unexpected instrument identifier")
        path = db / "features" / code.lower() / "close.day.bin"
        raw = np.fromfile(path, dtype="<f4")
        first = int(raw[0])
        lo, hi = max(first, start), min(stop, first + len(raw) - 1)
        if hi > lo:
            close[lo - start : hi - start, j] = raw[1 + lo - first : 1 + hi - first]
    return close


def make(db, predictions, pool, dest):
    cal = np.loadtxt(db / "calendars/day.txt", dtype="datetime64[D]")
    if not (cal[1:] > cal[:-1]).all():
        raise ValueError("Unordered calendar")
    with np.load(predictions / pool / "pred.npz", allow_pickle=False) as p:
        d, code = p["date"], p["code"]
        scores = np.column_stack([p[f"base{i}"] for i in range(5)])
        if "baseavg" in p.files:
            np.testing.assert_allclose(scores.mean(1), p["baseavg"], rtol=0, atol=1e-12)
    if len(d) != len(code) or len(d) != len(scores) or not np.isfinite(scores).all():
        raise ValueError("Missing score or mismatched rows")
    days, did = np.unique(d, return_inverse=True)
    names, aid = np.unique(code, return_inverse=True)
    np.testing.assert_array_equal(
        days,
        cal[
            (cal >= np.datetime64("2023-01-01")) & (cal <= np.datetime64("2026-12-16"))
        ],
    )
    pos = cal.searchsorted(days)
    if (
        pos[0] < 20
        or not np.all(d[1:] >= d[:-1])
        or len(np.unique(did * len(names) + aid)) != len(d)
    ):
        raise ValueError("Insufficient lookback, duplicate rows or invalid order")
    membership = np.zeros((len(days), len(names)), bool)
    lookup = {v: k for k, v in enumerate(names)}
    for c, start, end in np.loadtxt(
        db / "instruments" / (pool + ".txt"), dtype=str, ndmin=2
    ):
        if c in lookup:
            membership[
                days.searchsorted(np.datetime64(start)) : days.searchsorted(
                    np.datetime64(end), side="right"
                ),
                lookup[c],
            ] = True
    if not membership[did, aid].all():
        raise ValueError("Scores outside dated pool constituents")
    close = load_close(db, names, pos[0] - 20, pos[-1] + 1)
    past = np.full(len(d), np.nan)
    future = past.copy()
    h20 = eligible(days, 20)
    stops = np.r_[0, np.flatnonzero(d[1:] != d[:-1]) + 1, len(d)]
    for i, (lo, hi) in enumerate(zip(stops, stops[1:])):
        j = i + 20
        cols = aid[lo:hi]
        past[lo:hi] = volatility(close[j - 20 : j + 1, cols].T)
        if h20[i]:
            future[lo:hi] = volatility(close[j : j + 21, cols].T)
    (dest / pool).mkdir()
    np.savez(
        dest / pool / "panel.npz",
        assets=aid,
        scores=scores,
        past=past,
        future=future,
        days=days,
        stops=stops,
    )
    print(pool, len(days), "sessions", len(d), "score rows")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("predictions", type=Path)
    parser.add_argument("panels", type=Path)
    args = parser.parse_args()
    args.panels.mkdir(parents=True, exist_ok=False)
    for pool in POOLS:
        make(args.database, args.predictions, pool, args.panels)
