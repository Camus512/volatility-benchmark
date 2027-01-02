from __future__ import annotations

from collections.abc import Callable, Iterable
from math import sqrt

import numpy as np
from river import drift
from river.base import DriftDetector

from research.alarms import moving_sum

SEED = 20270102
UPDATES, CHANGE, LAG, DEADLINE = 252, 127, 20, 60
GRID = {
    "ADWIN": sorted({0.002} | {10 ** (-k / 2) for k in range(2, 37)}),
    "PageHinkley": list(range(75, 39, -1)),
    "streak": list(range(UPDATES, 0, -1)),
}
DEFAULT = {"ADWIN": 0.002, "PageHinkley": 50, "streak": 10}


def rng(stream: int) -> np.random.Generator:
    return np.random.Generator(np.random.PCG64([SEED, stream]))


def shocks(n: int, stream: int) -> np.ndarray:
    return rng(stream).standard_normal((n, UPDATES + LAG - 1))


def losses(z: np.ndarray, h: int, change: str = "stable") -> np.ndarray:
    if not 1 <= h <= LAG or z.ndim != 2 or z.shape[1] != UPDATES + LAG - 1:
        raise ValueError("Expected 271 shocks per episode and a horizon from 1 to 20")
    values = moving_sum(z, h)[:, -UPDATES:] / sqrt(h)
    tail = values[:, CHANGE - 1 :]
    if change == "abrupt":
        tail += 0.5
    elif change == "gradual":
        tail += 0.5 * np.minimum(np.arange(1, tail.shape[1] + 1) / 60, 1)
    elif change != "stable":
        raise ValueError(change)
    return (values > 0).astype(np.uint8)


def permute(rows: np.ndarray) -> np.ndarray:
    return rng(12).permuted(rows, axis=1)


def blind_clock(n: int) -> np.ndarray:
    random = rng(13)
    return np.where(random.random(n) < 0.05, random.integers(1, UPDATES + 1, n), 0)


def first_alarm(detector: DriftDetector, row: Iterable[int]) -> int:
    for origin, value in enumerate(row, start=1):
        detector.update(value)
        if detector.drift_detected:
            return origin
    return 0


def detect(factory: Callable[[], DriftDetector], rows: np.ndarray) -> np.ndarray:
    return np.fromiter(
        (first_alarm(factory(), row.tolist()) for row in rows),
        dtype=np.int32,
        count=len(rows),
    )


def streaks(rows: np.ndarray) -> np.ndarray:
    time = np.arange(1, rows.shape[1] + 1)
    return time - np.maximum.accumulate(np.where(rows == 0, time, 0), axis=1)


def alarms(name: str, value: float, rows: np.ndarray) -> np.ndarray:
    if name == "ADWIN":
        return detect(lambda: drift.ADWIN(delta=value), rows)
    if name == "PageHinkley":
        return detect(lambda: drift.PageHinkley(threshold=value), rows)
    if name == "streak":
        crossings = streaks(rows) >= value
        return np.where(crossings.any(axis=1), crossings.argmax(axis=1) + 1, 0)
    raise ValueError(name)


def select(grid: list, counts: list[int], n: int) -> float | None:
    eligible = [i for i, alarms_count in enumerate(counts) if 20 * alarms_count <= n]
    if not eligible:
        return None
    return grid[max(eligible, key=counts.__getitem__)]


def calibrate(name: str, rows: np.ndarray) -> dict:
    grid = GRID[name]
    if name == "streak":
        peak = streaks(rows).max(axis=1)
        counts = [int((peak >= k).sum()) for k in grid]
    else:
        counts = [int(np.count_nonzero(alarms(name, v, rows))) for v in grid]
    return {
        "grid": grid,
        "any_counts": counts,
        "selected": select(grid, counts, len(rows)),
    }


def wilson(hits: int, n: int) -> list[float]:
    z = 1.95996398454
    p = hits / n
    center = (p + z**2 / (2 * n)) / (1 + z**2 / n)
    half = z * sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / (1 + z**2 / n)
    return [max(0.0, center - half), min(1.0, center + half)]


def false_alarms(first: np.ndarray) -> dict:
    count = int(np.count_nonzero(first))
    return {
        "count": count,
        "rate": count / len(first),
        "ci95": wilson(count, len(first)),
    }


def contrast(left: np.ndarray, right: np.ndarray) -> dict:
    if left.shape != right.shape or len(left) < 2:
        raise ValueError("Need at least two paired episodes")
    diff = left.astype(float) - right.astype(float)
    mean = float(diff.mean())
    radius = 1.95996398454 * float(diff.std(ddof=1)) / sqrt(len(diff))
    return {
        "left_only": int((diff > 0).sum()),
        "right_only": int((diff < 0).sum()),
        "difference": mean,
        "ci95": [mean - radius, mean + radius],
    }


def in_window(first: np.ndarray, lag: int) -> np.ndarray:
    return (first >= CHANGE) & (first + lag <= CHANGE + DEADLINE)


def score(first: np.ndarray, stable: np.ndarray) -> dict:
    if not np.array_equal(
        np.where(first < CHANGE, first, 0), np.where(stable < CHANGE, stable, 0)
    ):
        raise ValueError("Alarm before the shift changed on paired paths")
    timely = in_window(first, LAG)
    same_window = in_window(stable, LAG)
    wait = first[timely] + LAG - CHANGE
    return {
        "early": int(((first > 0) & (first < CHANGE)).sum()),
        "timely": int(timely.sum()),
        "late": int((first + LAG > CHANGE + DEADLINE).sum()),
        "silent": int((first == 0).sum()),
        "median_delay_if_timely": float(np.median(wait)) if wait.size else None,
        "timely_without_lag": int(in_window(first, 0).sum()),
        "stable_in_window": int(same_window.sum()),
        "paired": contrast(timely, same_window),
    }
