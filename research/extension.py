"""Evaluate a new model on the published 15-model benchmark using private npz folds."""

import csv
import hashlib
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 20231227
ROOT = Path(__file__).resolve().parent.parent
ORIGINALS = {"naive", "baseline"}
SAFE = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,40}$")


def evaluate(name, predictor, folds: Path, dest: Path):
    if (
        not isinstance(name, str)
        or not SAFE.fullmatch(name)
        or name.lower() in ORIGINALS
    ):
        raise ValueError("name must be safe ASCII and unique vs original models")
    dest = Path(dest)
    if dest.exists():
        raise FileExistsError(f"{dest} already exists; refusing to overwrite")
    folds = Path(folds)
    win = pd.read_csv(ROOT / "data/windows.csv")
    daily_pub = pd.read_csv(ROOT / "data/daily.csv")
    ols = daily_pub[daily_pub.model == "OLS"]
    if name.lower() in set(daily_pub.model.str.lower()):
        raise ValueError("Duplicate model name")
    best_mae = daily_pub.groupby("model").full.mean().min()
    rows = []
    for _, w in win.iterrows():
        fn = folds / f"{w.pool}_{w.year}.npz"
        if not fn.is_file():
            raise FileNotFoundError(fn)
        with open(fn, "rb") as f:
            sha = hashlib.sha256(f.read()).hexdigest()
        if sha != w.data_sha256:
            raise ValueError(f"sha256 mismatch for {fn}")
        z = np.load(fn, allow_pickle=False)
        X, y, ww, T = (np.asarray(z[k], dtype=float) for k in ("X", "y", "w", "T"))
        target = np.asarray(z["target"], dtype=float)
        day, n, naive = (np.asarray(z[k]) for k in ("day", "n", "naive"))
        z.close()
        days = day.astype(str)
        if len(np.unique(days)) != w.test_days:
            raise ValueError(f"unexpected test day count in {fn}")
        Xa, Ta = X.copy(), T.copy()
        Xa[:, -1] = 0.0
        Ta[:, -1] = 0.0
        preds = {}
        for tag, (XX, TT) in {"full": (X, T), "ablated": (Xa, Ta)}.items():
            p = np.asarray(
                predictor(XX.copy(), y.copy(), ww.copy(), TT.copy(), SEED), dtype=float
            )
            if (
                p.shape != target.shape
                or not np.all(np.isfinite(p))
                or np.any(np.abs(p) > 1e50)
            ):
                raise ValueError(
                    f"predictor {tag} returned an invalid shape or out-of-range values"
                )
            p = p * 100.0
            neg = p < 0
            preds[tag] = (np.where(neg, 0.0, p), neg)
        abs_err = {t: np.abs(target - preds[t][0]) for t in preds}
        sq_err = {t: (target - preds[t][0]) ** 2 for t in preds}
        offset = 0
        for d, count in zip(days, n):
            nd = int(count)
            m = slice(offset, offset + nd)
            offset += nd
            nv = float(np.abs(naive[m] - target[m]).mean())
            rows.append(
                {
                    "day": d,
                    "pool": w.pool,
                    "model": name,
                    "n": nd,
                    "naive": nv,
                    "full": abs_err["full"][m].mean(),
                    "full_mse": sq_err["full"][m].mean(),
                    "full_negative": int(preds["full"][1][m].sum()),
                    "ablated": abs_err["ablated"][m].mean(),
                    "ablated_mse": sq_err["ablated"][m].mean(),
                    "ablated_negative": int(preds["ablated"][1][m].sum()),
                }
            )
    out = pd.DataFrame(
        rows,
        columns=[
            "day",
            "pool",
            "model",
            "n",
            "naive",
            "full",
            "full_mse",
            "full_negative",
            "ablated",
            "ablated_mse",
            "ablated_negative",
        ],
    )
    ols_key = ols.set_index(["pool", "day"])
    key = out.set_index(["pool", "day"])
    if (
        len(out) != 1968
        or not key.index.is_unique
        or not key.index.sort_values().equals(ols_key.index.sort_values())
    ):
        raise ValueError(f"expected 1968 pool/day keys, got {len(out)}")
    for k, r in key.iterrows():
        if (
            k not in ols_key.index
            or ols_key.at[k, "n"] != r["n"]
            or not np.isclose(ols_key.at[k, "naive"], r["naive"], atol=1e-9, rtol=0)
        ):
            raise ValueError(f"n/naive mismatch vs OLS for {k}")
    with open(dest, "x", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(out.columns)
        for row in out.itertuples(index=False):
            writer.writerow(row)
    full_mae = out.full.mean()
    abl_mae = out.ablated.mean()
    ols_mae = ols.full.mean()
    print(
        f"{name:16s} full={full_mae:.4f} ablated={abl_mae:.4f} "
        f"OLS={ols_mae:.4f} best_published={best_mae:.4f}"
    )


def weighted_mean_y(X, y, w, T, seed):
    """Example estimator: weighted mean of y per row."""
    return np.full(len(T), np.average(y, weights=w))


if __name__ == "__main__":
    evaluate("WeightedMeanY", weighted_mean_y, Path(sys.argv[1]), Path(sys.argv[2]))
