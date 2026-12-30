"""Matched error-monitoring rules, including count-based controls. See SLOW.md."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import alarms
else:
    import alarms

N, BATCH, SEED = 40_000, 2_000, 273199
START, END, H = 127, 186, 252
METHODS = ("streak", "loss50", "mean60", "ewma", "cusum", "small")
RAW = {"ten": ("streak", 9), "thirtyOne": ("loss50", 30)}
CASES = ("fade", "reverse", "brief", "scale")
OUTPUT = Path(__file__).resolve().parents[1] / "data/slow.json"


def paths(kind, stream):
    seed = [SEED, alarms.KINDS.index(kind), stream]
    rng = np.random.Generator(np.random.PCG64(seed))
    for _ in range(N // BATCH):
        yield alarms.noise(rng, BATCH, kind)


def change(x, case):
    if case in ("reverse", "scale"):
        return alarms.shifted(x, case)
    g = x + .25
    if case == "fade":
        g[:, H+START-1:] -= .25 * np.minimum(1, np.arange(1, 127) / 60)
    elif case == "brief":
        g[:, H+START-1:H+START+9] -= .5
    else:
        raise ValueError(case)
    return g


def scores(g):
    stats = alarms.scores(g)
    del stats["mean20"]
    ref, mon = g[:, :H], g[:, H:]
    z = (ref.mean(1, keepdims=True)-mon)/ref.std(1, ddof=1, keepdims=True)
    sums = np.cumsum(z - .125, axis=1)
    stats["small"] = sums - np.minimum(0, np.minimum.accumulate(sums, axis=1))
    loss = mon < 0
    steps = np.arange(1, mon.shape[1]+1)
    stats["streak"] = steps - np.maximum.accumulate(np.where(loss, 0, steps), axis=1)
    window = np.full(mon.shape, -np.inf)
    if mon.shape[1] >= 50:
        window[:, 49:] = alarms.moving_sum(loss, 50)
    stats["loss50"] = window
    return stats


def boundary(maxima, discrete):
    q = np.quantile(maxima, .95, method="inverted_cdf")
    # Integrate over a threshold drawn once per path, never once per date.
    share = 0.
    if discrete:
        share = float((len(maxima)*.05 - (maxima > q).sum()) / (maxima == q).sum())
        if not 0 <= share <= 1:
            raise ArithmeticError("Invalid mixture")
    return {"limit": float(q), "loose_weight": share}


def calibrate(kind):
    maxima = []
    for x in paths(kind, 0):
        stats = scores(x+.25)
        maxima.append(np.column_stack([stats[key].max(1) for key in METHODS]))
    return {k: boundary(v, k in METHODS[:2]) for k, v in zip(METHODS, np.vstack(maxima).T)}


def first(series, limit):
    above = series > limit
    return np.where(above.any(1), above.argmax(1)+1, H+1)


def events(g, bounds):
    stats = scores(g)
    result = {}
    for k in METHODS:
        q = bounds[k]["limit"]
        result[k] = first(stats[k], q)
        if k in METHODS[:2]:
            result[k+"_loose"] = first(stats[k], q-1)
    for key, (rule, q) in RAW.items():
        result[key] = first(stats[rule], q)
    return result


def stream(kind, bounds, healthy):
    records = {"healthy": []} if healthy else {k: [] for k in CASES}
    for x in paths(kind, 1 if healthy else 2):
        for case, batches in records.items():
            g = x+.25 if healthy else change(x, case)
            batches.append(events(g, bounds))
    return {case: {k: np.concatenate([r[k] for r in rows]) for k in rows[0]}
            for case, rows in records.items()}


def detected(a):
    return (a >= START) & (a <= H)


def counts(days):
    return dict(early=int((days < START).sum()),
                hit60=int(((days >= START) & (days <= END)).sum()),
                hit126=int(detected(days).sum()), silent=int((days > H).sum()))


def contrast(records, bounds, baseline):
    small = detected(records["small"]).astype(float)
    other = detected(records[baseline]).astype(float)
    if baseline in METHODS[:2]:
        w = bounds[baseline]["loose_weight"]
        other = (1-w)*other + w*detected(records[baseline+"_loose"])
    diff = small - other
    est = diff.mean()
    radius = 1.96*diff.std(ddof=1)/np.sqrt(len(diff))
    return dict(difference=float(est), low=float(est-radius), high=float(est+radius))


def evaluate(kind):
    bounds = calibrate(kind)
    outcomes = {**stream(kind, bounds, True), **stream(kind, bounds, False)}
    rates = {}
    for key in outcomes["healthy"]:
        rates[key] = {case: int((outcomes[case][key] <= H).sum())
                      for case in ("healthy", "brief", "scale")}
        rates[key].update({case: counts(outcomes[case][key]) for case in ("fade", "reverse")})
    # Preserve integer counts at each adjacent boundary, including the extreme
    # case where a stricter count rule never fires. Interpolate only for study.
    matched = {k: rates[k] for k in METHODS}
    for k in METHODS[:2]:
        w = bounds[k]["loose_weight"]
        a, b = rates[k], rates[k+"_loose"]
        matched[k] = {}
        for name, item in a.items():
            if isinstance(item, dict):
                matched[k][name] = {m: (1-w)*v+w*b[name][m] for m, v in item.items()}
            else:
                matched[k][name] = (1-w)*item+w*b[name]
    paired = {k: contrast(outcomes["fade"], bounds, k) for k in METHODS[:-1]}
    return dict(bounds=bounds, counts=rates, matched=matched, paired=paired)


def run():
    with ProcessPoolExecutor(max_workers=3) as pool:
        worlds = dict(zip(alarms.KINDS, pool.map(evaluate, alarms.KINDS)))
    return dict(paths=N, target=.05, seed=SEED, worlds=worlds)


if __name__ == "__main__":
    result = run()
    OUTPUT.write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")
    for kind, world in result["worlds"].items():
        print(kind, world["paired"]["cusum"])
        for k, v in world["matched"].items():
            print(k, *(round(n/400, 3) for n in (
                v["healthy"], v["fade"]["hit60"], v["fade"]["hit126"],
                v["reverse"]["hit60"], v["brief"], v["scale"])))
