"""Stationary-bootstrap calibration on nested healthy reference periods."""
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path

import numpy as np
from arch.bootstrap import StationaryBootstrap, optimal_block_length

if __package__:
    from .alarms import KINDS, moving_sum
else:
    from alarms import KINDS, moving_sum

REFS = (252, 504, 1008)
N, B, H = 1000, 399, 252
OUTPUT = Path(__file__).resolve().parents[1] / "data/history-length.json"


def paths(kind):
    rng = np.random.default_rng(84120 + KINDS.index(kind))
    length = max(REFS) + H
    if kind == "overlap":
        x = moving_sum(rng.standard_normal((N, length + 19)), 20) / np.sqrt(20)
    else:
        x = rng.standard_normal((N, length))
        if kind == "ar":
            x[:, 1:] *= np.sqrt(.75)
            for j in range(1, length):
                x[:, j] += .5 * x[:, j-1]
    return x + .25


def peak(x):
    ref = x[:, :-H]
    low = moving_sum(x[:, -H:], 60).min(axis=1) / 60
    return (ref.mean(axis=1) - low) / ref.std(axis=1, ddof=1)


def estimate(ref, seed):
    size = float(optimal_block_length(ref)["stationary"].iloc[0])
    length = max(1, round(size))
    # arch returns one draw of the same length as its input. Repeating the
    # circle preserves every restart and transition probability modulo len(ref).
    sampler = StationaryBootstrap(length, np.tile(ref, 2), seed=seed)
    draws = np.stack([p[0][:len(ref)+H] for p, _ in sampler.bootstrap(B)])
    cutoff = np.sort(peak(draws))[379]
    if not np.isfinite(cutoff):
        raise ArithmeticError("Nonfinite bootstrap cutoff")
    return length, cutoff


def wilson(count):
    p = count / N
    z = 1.96
    center = p + z*z/(2*N)
    half = z * np.sqrt(p*(1-p)/N + z*z/(4*N*N))
    return [round(float(v/(1+z*z/N)), 5) for v in (center-half, center+half)]


def one(kind):
    x = paths(kind)
    out, first = {}, None
    for k, n in enumerate(REFS):
        sample = x[:, -H-n:]
        seed = 910000 + (3*KINDS.index(kind)+k)*N
        lengths, cutoffs = np.array([estimate(row[:-H], seed+i)
                                     for i, row in enumerate(sample)]).T
        hits = peak(sample) > cutoffs
        if first is None:
            first = hits
        count = int(hits.sum())
        out[str(n)] = dict(false=count, wilson95=wilson(count),
                           median_block=float(np.median(lengths)),
                           new_vs_252=int((hits & ~first).sum()),
                           cleared_vs_252=int((first & ~hits).sum()))
        print(kind, n, count, flush=True)
    return out


if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=3) as executor:
        rows = dict(zip(KINDS, executor.map(one, KINDS)))
    result = dict(paths=N, draws=B, monitor=H, target=.05, noise=rows)
    OUTPUT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
