"""Compare two nonnegative forecasts on the same observations."""

from collections import defaultdict
from datetime import date
from math import isfinite
from random import Random
from statistics import fmean, quantiles


def paired_loss(rows):
    """Group paired asset errors by ISO day. Reject missing pairs and duplicate keys."""
    seen = set()
    days = defaultdict(list)
    for row in rows:
        try:
            day = str(row["day"])
            if date.fromisoformat(day).isoformat() != day:
                raise ValueError
            asset = row["asset"].strip()
            if not asset:
                raise ValueError
            values = [row[k] for k in ("actual", "baseline", "candidate")]
            if any(isinstance(v, bool) for v in values):
                raise ValueError
            actual, base, new = map(float, values)
        except (KeyError, ValueError, AttributeError, TypeError, OverflowError) as exc:
            raise ValueError(
                "Expected day, asset, actual, baseline, candidate"
            ) from exc
        if not all(isfinite(v) and v >= 0 for v in (actual, base, new)):
            raise ValueError("Values must be finite and nonnegative")
        if (day, asset) in seen:
            raise ValueError(f"Duplicate asset on {day}")
        seen.add((day, asset))
        days[day].append((abs(base - actual), abs(new - actual)))
    if not days:
        raise ValueError("Empty panel")
    return [
        (d, len(p), fmean(a for a, _ in p), fmean(b for _, b in p))
        for d, p in sorted(days.items())
    ]


def compare(rows, block=20, seed=20231227, reps=2000):
    """MAE per day, then across days. Positive gain favors the candidate.

    For short histories the interval is None. The circular blocks follow observed
    dates in order and do not fill calendar gaps. Supply one universe per call.
    """
    if type(block) is not int or block < 1 or type(reps) is not int or reps < 100:
        raise ValueError("Use a positive integer block and at least 100 draws")
    days = paired_loss(rows)
    n = len(days)
    base = fmean(row[2] for row in days)
    new = fmean(row[3] for row in days)
    delta = [a - b for _, _, a, b in days]
    interval = None
    if n >= 2 * block:
        rng = Random(seed)
        draws = []
        for _ in range(reps):
            total = 0.0
            for start in range(0, n, block):
                j = rng.randrange(n)
                total += sum(delta[(j + i) % n] for i in range(min(block, n - start)))
            draws.append(total / n)
        q = quantiles(draws, n=40, method="inclusive")
        interval = (q[0], q[-1])
    return dict(
        days=n,
        observations=sum(row[1] for row in days),
        baseline_mae=base,
        candidate_mae=new,
        gain=base - new,
        gain_pct=100 * (base - new) / base if base else None,
        gain_ci95=interval,
    )
