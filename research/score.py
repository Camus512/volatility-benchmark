"""Equal pool and date weights. All paired comparisons share bootstrap draws."""

from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "data"


def holm(p):
    order = np.argsort(p, kind="stable")
    adjusted = np.empty_like(p, dtype=float)
    adjusted[order] = np.minimum(
        1.0, np.maximum.accumulate(np.asarray(p)[order] * np.arange(len(p), 0, -1))
    )
    return adjusted


def paired(x, lengths, block=20, seed=20231227, reps=5000):
    """Draw the original number of dates per year using common circular blocks."""
    x = np.asarray(x, dtype=float)
    n, k = x.shape
    assert sum(lengths) == n and np.isfinite(x).all()
    rng = np.random.default_rng(seed)
    means = x.mean(0)
    boot = np.zeros((reps, k))
    offset = 0
    for size in lengths:
        starts = rng.integers(size, size=(reps, (size + block - 1) // block, 1))
        indices = ((starts + np.arange(block)) % size).reshape(reps, -1)[:, :size]
        freq = np.bincount(
            (indices + np.arange(reps)[:, None] * size).ravel(), minlength=reps * size
        )
        boot += freq.reshape(reps, size) @ x[offset : offset + size]
        offset += size
    boot /= n
    lo, hi = np.quantile(boot, [0.025, 0.975], axis=0)
    # Center the resampling distribution for a two-sided test against zero.
    more = (np.abs(boot - means) >= np.abs(means)).sum(0)
    p = (more + 1.0) / (reps + 1.0)
    p[(np.ptp(x, axis=0) < 1e-12) | (np.ptp(boot, axis=0) < 1e-12)] = 1.0
    return np.column_stack([means, lo, hi, p, holm(p)])


def score(OUT, verify=False):
    t = pd.read_csv(OUT / "daily.csv")
    assert not t.isna().any().any() and not t.duplicated(["day", "model", "pool"]).any()
    keys = ["pool", "day"]
    check = t.groupby(keys).agg(
        nmodels=("model", "size"), sizes=("n", "nunique"), naives=("naive", "nunique")
    )
    assert (
        (check.nmodels == 15).all()
        and (check.sizes == 1).all()
        and (check.naives == 1).all()
    )
    if (
        t.model.nunique() != 15
        or "OLS" not in set(t.model)
        or set(t.pool) != {"csi300", "csi500", "csi1000"}
        or (t.groupby("day").size() != 45).any()
        or (t.n <= 0).any()
    ):
        raise ValueError("Model or pool coverage mismatch")
    windows = pd.read_csv(OUT / "windows.csv")
    z = t[t.model == "OLS"].copy()
    sizes = z.groupby(["pool", z.day.str[:4].astype(int)]).n.agg(["size", "sum"])
    expected = windows.set_index(["pool", "year"]).sort_index()
    np.testing.assert_array_equal(sizes.index.to_list(), expected.index.to_list())
    np.testing.assert_array_equal(
        sizes.values, expected[["test_days", "test_rows"]].values
    )
    if not (windows.train_end < windows.first_signal).all():
        raise ValueError("Overlapping train and test periods")

    overall = t.groupby(["day", "model"], as_index=False).mean(numeric_only=True)
    g = overall.pivot(index="day", columns="model", values="full").sort_index()
    a = overall.pivot(index="day", columns="model", values="ablated").reindex_like(g)
    assert not g.isna().any().any()
    names = [k for k in g if k != "OLS"]
    gain = g.OLS.to_numpy()[:, None] - g[names].to_numpy()
    delta = np.column_stack([gain, (a - g).to_numpy()])
    lengths = g.groupby(g.index.str[:4]).size().tolist()
    if len(lengths) != 3 or min(lengths) < 80:
        raise ValueError("Expected three years with at least 80 scoring dates per year")
    intervals = []
    for block in (20, 40):
        v = paired(delta, lengths, block=block)
        for j, k in enumerate(names + list(g.columns)):
            intervals.append([k, "vs_ols" if j < len(names) else "D", block, *v[j]])
    ci = pd.DataFrame(
        intervals, columns="model metric block gain low high p p_holm".split()
    )

    summary = []
    for pool, df in [("all", overall)] + list(t.groupby("pool")):
        for yr, r in [("all", df)] + list(df.groupby(df.day.str[:4])):
            metrics = r.groupby("model")[
                ["full", "ablated", "full_mse", "ablated_mse", "naive"]
            ].mean()
            ols = metrics.at["OLS", "full"]
            for rank, (name, row) in enumerate(
                metrics.sort_values("full").iterrows(), 1
            ):
                summary.append(
                    [
                        pool,
                        yr,
                        name,
                        rank,
                        r.day.nunique(),
                        row.full,
                        np.sqrt(row.full_mse),
                        row.ablated,
                        np.sqrt(row.ablated_mse),
                        row.ablated - row.full,
                        100 * (1 - row.full / row.ablated),
                        ols - row.full,
                        100 * (1 - row.full / ols),
                        row.naive,
                    ]
                )
    s = pd.DataFrame(
        summary,
        columns="pool year model rank days mae rmse mae_noD rmse_noD d_gain d_gain_pct ols_gain ols_gain_pct naive".split(),
    )
    for filename, table in [("intervals.csv", ci), ("summary.csv", s)]:
        if verify:
            expected = pd.read_csv(OUT / filename, dtype={"year": str})
            pd.testing.assert_frame_equal(
                table, expected, check_exact=False, atol=1e-9, rtol=0
            )
        else:
            table.to_csv(OUT / filename, float_format="%.12f", index=False)
    print("Verified published tables" if verify else "Wrote new tables")
    print(
        s[(s.pool == "all") & (s.year == "all")][
            ["model", "mae", "rmse", "mae_noD", "d_gain_pct", "ols_gain_pct"]
        ]
        .round(4)
        .to_string(index=False)
    )


if __name__ == "__main__":
    import argparse

    p = argparse.ArgumentParser(
        description="Verify the published statistics or score a private experiment"
    )
    p.add_argument("experiment", type=Path, nargs="?")
    args = p.parse_args()
    path = (args.experiment or OUT).resolve()
    score(path, verify=path == OUT.resolve())
