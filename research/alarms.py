"""Finite-horizon alarm comparison. See ALARMS.md for the frozen design."""
import argparse
import json
from pathlib import Path

import numpy as np

REF = HORIZON = 252
PRE = 126
N = 40_000
BATCH = 2_000
SEED = 20261230
KINDS = ("iid", "ar", "overlap")
SCENARIOS = ("gone", "reverse", "gradual")
METHODS = ("mean20", "mean60", "ewma", "cusum")
TARGETS = (1, 5, 10)
OUTPUT = Path(__file__).resolve().parents[1] / "data/alarms.json"


def noise(rng, n, kind):
    """Generate complete stationary paths. No padding with artificial zeros."""
    length = REF + HORIZON
    if kind == "overlap":
        shocks = rng.standard_normal((n, length + 19))
        return moving_sum(shocks, 20) / np.sqrt(20)
    if kind not in ("iid", "ar"):
        raise ValueError(kind)
    x = rng.standard_normal((n, length))
    if kind == "ar":
        x[:, 1:] *= np.sqrt(0.75)
        for t in range(1, length):
            x[:, t] += 0.5 * x[:, t - 1]
    return x


def moving_sum(x, width):
    prefix = np.empty((len(x), x.shape[1] + 1))
    prefix[:, 0] = 0
    np.cumsum(x, axis=1, out=prefix[:, 1:])
    return prefix[:, width:] - prefix[:, :-width]


def scores(g):
    ref = g[:, :REF]
    sd = ref.std(axis=1, ddof=1, keepdims=True)
    if not np.isfinite(g).all() or (sd <= 0).any():
        raise ValueError("Invalid path or constant reference")
    z = (ref.mean(axis=1, keepdims=True) - g[:, REF:]) / sd
    out = {}
    for w in (20, 60):
        values = np.full_like(z, -np.inf)
        if z.shape[1] >= w:
            values[:, w - 1:] = moving_sum(z, w) / w
        out[f"mean{w}"] = values
    ew = np.empty_like(z)
    state = np.zeros(len(z))
    for i in range(z.shape[1]):
        state = 0.9 * state + 0.1 * z[:, i]
        ew[:, i] = state
    out["ewma"] = ew
    # Reflected partial sums, equivalent to C_t = max(0, C_(t-1) + z_t - k).
    sums = np.cumsum(z - 0.25, axis=1)
    out["cusum"] = sums - np.minimum(0, np.minimum.accumulate(sums, axis=1))
    return out


def paths(kind, stream):
    rng = np.random.Generator(np.random.PCG64([SEED, KINDS.index(kind), stream]))
    for start in range(0, N, BATCH):
        yield noise(rng, min(N - start, BATCH), kind)


def shifted(x, scenario):
    g = 0.25 + x
    tail = g[:, REF + PRE:]
    if scenario == "gradual":
        tail -= 0.5 * np.minimum(np.arange(1, tail.shape[1]+1) / 60, 1)
    elif scenario in ("gone", "reverse"):
        tail -= 0.25 if scenario == "gone" else 0.50
    elif scenario == "scale":
        tail += 0.5 * x[:, REF + PRE:]
    else:
        raise ValueError(scenario)
    return g


def maxima(g):
    stats = scores(g)
    return np.column_stack([stats[m].max(axis=1) for m in METHODS])


def calibrate(kind):
    peak = np.vstack([maxima(x + 0.25) for x in paths(kind, 0)])
    return np.quantile(peak, 1 - np.array(TARGETS) / 100, axis=0, method="inverted_cdf")


def validate(kind, thresholds, iid):
    peaks, scaled = [], []
    streak = count = 0
    for x in paths(kind, 1):
        healthy = 0.25 + x
        peaks.append(maxima(healthy))
        scaled.append(maxima(shifted(x, "scale")))
        losses = healthy[:, REF:] < 0
        streak += int((moving_sum(losses, 10) == 10).any(axis=1).sum())
        count += int((moving_sum(losses, 50) >= 31).any(axis=1).sum())
    peak, bigger = np.vstack(peaks), np.vstack(scaled)
    result = {}
    for target, cutoff, independent in zip(TARGETS, thresholds, iid):
        alarms = peak > cutoff
        result[str(target)] = {
            "cutoff": dict(zip(METHODS, cutoff.tolist())),
            "false": dict(zip(METHODS, alarms.sum(axis=0).tolist())),
            "union": int(alarms.any(axis=1).sum()),
            "iid": dict(zip(METHODS, (peak > independent).sum(axis=0).tolist())),
            "scale": dict(zip(METHODS, (bigger > cutoff).sum(axis=0).tolist())),
            "changes": {},
        }
    return {"streak10": streak, "loss31": count, "targets": result}


def first_alarm(values, limit):
    """One-based monitoring day, HORIZON + 1 if never triggered."""
    crossed = values > limit
    return np.where(crossed.any(axis=1), crossed.argmax(axis=1) + 1, HORIZON + 1)


def measures(first):
    if np.any((first < 1) | (first > HORIZON + 1)):
        raise ValueError("Invalid first alarm")
    wait = first[first > PRE] - PRE
    observed = wait[wait <= HORIZON - PRE]
    return {
        "early": int(len(first) - len(wait)),
        "eligible": len(wait),
        "hit20": int((wait <= 20).sum()),
        "hit60": int((wait <= 60).sum()),
        "miss": len(wait) - len(observed),
        "median": float(np.median(observed)) if len(observed) else None,
        "capped": round(float(np.minimum(wait, HORIZON - PRE).mean()), 6) if len(wait) else None,
    }


def comparison(left, right):
    """Difference in paired successes. Early alarms and misses both get zero."""
    def success(day):
        return ((day > PRE) & (day <= PRE + 60)).astype(float)
    d = success(left) - success(right)
    m, hw = d.mean(), 1.96 * d.std(ddof=1) / np.sqrt(len(d))
    return {
        "cusumOnly": int((d > 0).sum()), "mean60Only": int((d < 0).sum()),
        "difference": round(float(m), 8),
        "low": round(float(m - hw), 8), "high": round(float(m + hw), 8),
    }


def evaluate(kind, limits, results):
    # Pathwise first crossings are enough to reconstruct all detection metrics.
    store = {case: {t: {m: [] for m in METHODS} for t in TARGETS} for case in SCENARIOS}
    for x in paths(kind, 2):
        for case in SCENARIOS:
            curves = scores(shifted(x, case))
            for t, thresholds in zip(TARGETS, limits):
                for name, cutoff in zip(METHODS, thresholds):
                    store[case][t][name].append(first_alarm(curves[name], cutoff))
    for case in SCENARIOS:
        for t in TARGETS:
            first = {m: np.concatenate(a) for m, a in store[case][t].items()}
            out = {m: measures(first[m]) for m in METHODS}
            out["paired"] = comparison(first["cusum"], first["mean60"])
            results["targets"][str(t)]["changes"][case] = out


def study():
    thresholds = {k: calibrate(k) for k in KINDS}
    scenarios = {}
    for kind in KINDS:
        result = validate(kind, thresholds[kind], thresholds["iid"])
        evaluate(kind, thresholds[kind], result)
        scenarios[kind] = result
    return dict(paths=N, reference=REF, horizon=HORIZON, before=PRE, seed=SEED, scenarios=scenarios)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    data = study()
    raw = json.dumps(data, allow_nan=False, indent=2) + "\n"
    if check:
        if raw != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("alarm simulation differs from committed results")
    else:
        OUTPUT.write_text(raw, encoding="utf-8")
    print("AR(1), reversal, 5% target")
    print(data["scenarios"]["ar"]["targets"]["5"]["changes"]["reverse"])
