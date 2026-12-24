"""Create nine expanding folds in a new private directory."""

import hashlib
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from source import POOLS, YEARS, load


def prepare(root, cache):
    out = cache
    out.mkdir(parents=True, exist_ok=False)
    cache = out / "folds"
    cache.mkdir()
    manifest = []
    for pool in POOLS:
        parts = load(root, pool)
        for year in YEARS:
            train = [p for p in parts if p[0][:4] < year]
            test = [p for p in parts if p[0][:4] == year]
            assert train[-1][1] < test[0][0]
            assert all(a[:4] == b[:4] and a < b for a, b, x, y in train + test)
            name = pool + "_" + year
            a = np.vstack([r[2] for r in train])
            b = np.vstack([r[2] for r in test])
            y = np.concatenate([r[3] for r in train]) / 100
            target = np.concatenate([r[3] for r in test])
            size = np.array([len(r[3]) for r in train])
            n = np.array([len(r[3]) for r in test])
            w = np.repeat(len(y) / (len(train) * size), size)
            np.testing.assert_allclose(
                np.add.reduceat(w, np.r_[0, size.cumsum()[:-1]]), len(y) / len(train)
            )
            mu = np.average(a, axis=0, weights=w)
            sd = np.sqrt(np.average((a - mu) ** 2, axis=0, weights=w))
            assert np.all(sd > 0) and np.isfinite(a).all() and np.isfinite(b).all()
            days = np.array([r[0] for r in test])
            assert np.isfinite(target).all() and y.min() > 0 and len(target) == n.sum()
            path = cache / (name + ".npz")
            np.savez(
                path,
                X=(a - mu) / sd,
                T=(b - mu) / sd,
                w=w,
                y=y,
                target=target,
                day=days,
                n=n,
                naive=b[:, 0],
                mu=mu,
                sd=sd,
            )
            manifest.append(
                dict(
                    pool=pool,
                    year=year,
                    train_end=train[-1][1],
                    first_signal=days[0],
                    last_signal=days[-1],
                    last_label=test[-1][1],
                    train_days=len(train),
                    test_days=len(test),
                    train_rows=len(y),
                    test_rows=len(target),
                    data_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )
    df = pd.DataFrame(manifest)
    if len(df) != 9 or df.test_days.sum() < 1:
        raise ValueError("Missing test folds")
    df.to_csv(out / "windows.csv", index=False)
    print(len(manifest), "folds", df.test_rows.sum(), "scored rows")


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), Path(sys.argv[2]))
