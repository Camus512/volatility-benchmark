"""Post-design robustness checks, separate from the frozen main results."""
from math import erfc, sqrt
from random import Random
from statistics import mean

import alarms as study


def exact_streak():
    # State k holds the probability of no alarm so far and a trailing run of k losses.
    loss = erfc(.25 / sqrt(2)) / 2
    states = [1.] + [0.]*9
    for _ in range(252):
        states = [sum(states)*(1-loss)] + [v*loss for v in states[:-1]]
    return 1-sum(states)


def simulate_counts(kind, n=8_000):
    """Independent scalar implementation and RNG for both loss-count rules."""
    rng = Random(129)
    streak = count = 0
    for _ in range(n):
        shocks = [rng.gauss(0, 1) for _ in range(271)]
        if kind == "ar":
            x = [shocks[0]]
            for s in shocks[1:252]:
                x.append(.5*x[-1] + sqrt(.75)*s)
        else:
            x = [sum(shocks[i:i+20])/sqrt(20) for i in range(252)]
        bad = [v+.25 < 0 for v in x]
        streak += any(all(bad[i:i+10]) for i in range(243))
        count += any(sum(bad[i:i+50]) >= 31 for i in range(203))
    return streak/n, count/n


def repeat():
    # Refit thresholds for each seed. Separate 10k calibration and test paths.
    old_size, old_seed = study.N, study.SEED
    try:
        study.N = 10_000
        rates = []
        for seed in range(129, 141):
            study.SEED = seed
            limits = dict(zip(study.METHODS, study.calibrate("ar")[study.TARGETS.index(5)]))
            success = []
            for x in study.paths("ar", 2):
                scores = study.scores(study.shifted(x, "reverse"))
                hits = []
                for m in ("cusum", "mean60"):
                    f = study.first_alarm(scores[m], limits[m])
                    hits.append(((f >= 127) & (f <= 186)).astype(int))
                success.extend((hits[0]-hits[1]).tolist())
            rates.append(mean(success))
        return rates
    finally:
        study.N, study.SEED = old_size, old_seed


if __name__ == "__main__":
    print("IID exact run of ten", exact_streak())
    for noise in ("ar", "overlap"):
        print(noise, "streak10, loss31", simulate_counts(noise))
    d = repeat()
    print("CUSUM minus mean60 across 12 runs, min/max/mean", min(d), max(d), mean(d))
