"""Construct paired features from local, chronological panels. See METHOD.md."""

import numpy as np
import pandas as pd

POOLS = ("csi1000", "csi300", "csi500")
YEARS = ("2024", "2025", "2026")


def eligible(dates, horizon):
    """The complete label must be available within the signal year."""
    if horizon < 1:
        raise ValueError("Expected a positive horizon")
    out = np.zeros(len(dates), bool)
    years = dates.astype("datetime64[Y]")
    out[:-horizon] = years[:-horizon] == years[horizon:]
    return out


def volatility(prices):
    """One row per instrument, 21 consecutive closes. Output in decimal units."""
    p = np.asarray(prices, dtype="float64")
    if p.ndim != 2 or p.shape[1] != 21:
        raise ValueError("Expected 21 consecutive closes per row")
    valid = np.isfinite(p).all(axis=1) & (p > 0).all(axis=1)
    result = np.full(len(p), np.nan)
    u = p[valid]
    result[valid] = (u[:, 1:] / u[:, :-1] - 1).std(axis=1, ddof=0)
    return result


def percentile(x):
    return (pd.Series(x).rank(method="average").to_numpy() - 0.5) / len(x)


def features(ids, scores, v):
    signal = scores.mean(axis=1)
    rank = percentile(signal) - 0.5
    disp = percentile(scores.std(axis=1))
    vol = v * 10000
    matrix = np.column_stack([vol, vol**2, rank, np.abs(rank), disp])
    keep = np.zeros(len(v), bool)
    keep[np.lexsort((ids, -signal))[: len(ids) // 25 * 25]] = True
    return matrix, keep


def load(root, pool):
    """Rank the entire scored cross-section first, then apply price filters."""
    with np.load(root / pool / "panel.npz", allow_pickle=False) as f:
        days, starts, ids, scores, past, future = (
            f[n] for n in ("days", "stops", "assets", "scores", "past", "future")
        )
    size = len(ids)
    if (
        days.dtype != "datetime64[D]"
        or days.ndim != 1
        or not len(days)
        or np.isnat(days).any()
        or not (days[1:] > days[:-1]).all()
        or set(days.astype("datetime64[Y]").astype(str)) != {"2023", *YEARS}
    ):
        raise ValueError("Expected ascending sessions from 2023 through 2026")
    if (
        starts.shape != (len(days) + 1,)
        or starts.dtype.kind != "i"
        or starts[0] != 0
        or starts[-1] != size
        or np.any(np.diff(starts) < 25)
    ):
        raise ValueError("Invalid session offsets or less than one complete rank block")
    if (
        scores.shape != (size, 5)
        or not np.isfinite(scores).all()
        or past.shape != (size,)
        or future.shape != (size,)
        or ids.shape != (size,)
        or ids.dtype.kind not in "iu"
        or (past < 0).any()
        or (future < 0).any()
    ):
        raise ValueError("Invalid scores, asset IDs or volatilities")
    rows = []
    for i in np.flatnonzero(eligible(days, 20)):
        sl = slice(starts[i], starts[i + 1])
        if len(np.unique(ids[sl])) != len(ids[sl]):
            raise ValueError(f"Duplicate asset on {days[i]}")
        x, keep = features(ids[sl], scores[sl], past[sl])
        y = future[sl] * 1e4
        ok = keep & np.isfinite(past[sl]) & np.isfinite(y)
        if not ok.any():
            raise ValueError(f"No usable assets on {days[i]}")
        # Preserve the original column-major summation order during scaling.
        rows.append((str(days[i]), str(days[i + 20]), np.asfortranarray(x[ok]), y[ok]))
    return rows
