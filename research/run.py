# ruff: noqa: E402
# Set BLAS limits before importing the scientific stack in each worker.
"""Two independent refits per model, pool and year. No partial result reuse."""

import os

for k in (
    "OMP_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
):
    os.environ[k] = "1"
import hashlib
import sys
import time
import warnings
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np
import pandas as pd
from models import MODELS, SEED, predict
from sklearn.exceptions import ConvergenceWarning


def fit(job):
    folder, dest, name, pool, year, seed = job
    t = time.monotonic()
    warnings.filterwarnings("error", category=ConvergenceWarning)
    with np.load(folder / (pool + "_" + str(year) + ".npz")) as d:
        X, y, w, T, truth, day, n, naive = (
            d[k] for k in ("X", "y", "w", "T", "target", "day", "n", "naive")
        )
    offsets = np.r_[0, n.cumsum()[:-1]]

    def per_day(u):
        return np.add.reduceat(u, offsets) / n

    fields = {
        "day": day,
        "pool": pool,
        "model": name,
        "n": n,
        "naive": per_day(np.abs(truth - naive)),
    }
    for label in ("full", "ablated"):
        train = X.copy()
        test = T.copy()
        if label == "ablated":
            train[:, -1] = 0.0
            test[:, -1] = 0.0
        pred = predict(name, train, y, w, test, seed) * 100
        if pred.shape != truth.shape or not np.isfinite(pred).all():
            raise ValueError((name, pool, year, label))
        err = np.maximum(0, pred) - truth
        fields[label] = per_day(np.abs(err))
        fields[label + "_mse"] = per_day(err**2)
        fields[label + "_negative"] = np.add.reduceat((pred < 0).astype(int), offsets)
    daily = pd.DataFrame(fields)
    target = dest / (name + "_" + pool + "_" + str(year) + ".csv")
    daily.to_csv(target.with_suffix(".tmp"), index=False, float_format="%.12f")
    target.with_suffix(".tmp").replace(target)
    return name, pool, year, round(time.monotonic() - t, 2)


def run(OUT, workers):
    folder = OUT / "folds"
    dest = OUT / "pairs"
    dest.mkdir(exist_ok=False)
    windows = pd.read_csv(OUT / "windows.csv")
    for t in windows.itertuples():
        f = folder / (t.pool + "_" + str(t.year) + ".npz")
        assert hashlib.sha256(f.read_bytes()).hexdigest() == t.data_sha256
    order = [
        "RandomForest",
        "MLP",
        "ExtraTrees",
        "CatBoost",
        "XGBoost",
        "LightGBM",
        "HistGB",
    ]
    order += [key for key in MODELS if key not in order]
    jobs = [
        (folder, dest, m, t.pool, t.year, SEED)
        for m in order
        for t in windows.sort_values("train_rows", ascending=False).itertuples()
    ]
    failures = []
    with ProcessPoolExecutor(max_workers=workers) as executor:
        pending = {executor.submit(fit, j): j for j in jobs}
        for f in as_completed(pending):
            try:
                print("ok", *f.result(), flush=True)
            except Exception as e:
                failures.append(pending[f][2:5])
                print("error", failures[-1], type(e).__name__, str(e)[:400], flush=True)
    if failures:
        raise RuntimeError(failures)
    expected = [dest / (j[2] + "_" + j[3] + "_" + str(j[4]) + ".csv") for j in jobs]
    table = pd.concat([pd.read_csv(p) for p in expected], ignore_index=True)
    assert (
        len(table) == windows.test_days.sum() * len(MODELS)
        and not table.isna().any().any()
    )
    table.sort_values(["day", "pool", "model"]).to_csv(
        OUT / "daily.csv", index=False, float_format="%.12f"
    )
    print("complete", len(expected) * 2, "fits")


if __name__ == "__main__":
    run(Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 2)
