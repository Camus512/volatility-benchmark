from __future__ import annotations

import argparse
import csv
import json
from datetime import date
from pathlib import Path

import numpy as np
import river

from research import delay
from research.river_overlap import benchmark as b

RESULT = Path(__file__).with_name("results.json")


def observations(days, gains, calendar, as_of=None):
    previous_day = previous_known = date.min
    for day, gain, row in zip(days, gains, calendar, strict=True):
        origin = date.fromisoformat(day)
        known = date.fromisoformat(row["known"])
        if (
            day != row["day"]
            or not previous_day < origin < known
            or known <= previous_known
        ):
            raise ValueError(
                "Expected aligned origins and strictly increasing availability dates"
            )
        previous_day, previous_known = origin, known
        if as_of is not None and known > as_of:
            continue
        if not np.isfinite(gain):
            raise ValueError("Non-finite paired gain")
        yield day, row["known"], int(gain < 0)


def configurations(calibration):
    for name, default in b.DEFAULT.items():
        yield name, "default", default
        selected = calibration[name]["selected"]
        if selected is not None:
            yield name, "selected", selected


def replay(calibration, as_of=None):
    days, gains = delay.gains()
    with delay.INPUTS.open(newline="") as f:
        observed = list(observations(days, gains, csv.DictReader(f), as_of))
    timestamps = {}
    if observed:
        rows = np.array([[flag for _, _, flag in observed]], dtype=np.uint8)
        for name, setting, param in configurations(calibration):
            origin = int(b.alarms(name, param, rows)[0])
            signal = None
            if origin:
                day, known, _ = observed[origin - 1]
                signal = {"origin": day, "available": known}
            timestamps[f"{name}_{setting}"] = signal
    return {"observed": len(observed), "first_alarms": timestamps}


def stable_runs(z):
    results = {}
    stable = b.losses(z, b.LAG)
    shuffled = b.permute(stable)
    for name, value in b.DEFAULT.items():
        runs = {}
        for h in (1, 5):
            runs[str(h)] = b.false_alarms(b.alarms(name, value, b.losses(z, h)))
        first = b.alarms(name, value, stable)
        runs[str(b.LAG)] = b.false_alarms(first)
        reordered = b.alarms(name, value, shuffled)
        runs["shuffled"] = b.false_alarms(reordered)
        runs["order_effect"] = b.contrast(first > 0, reordered > 0)
        results[name] = runs
    return results


def paired_runs(z, calibration):
    rows = {key: b.losses(z, b.LAG, key) for key in ("stable", "abrupt", "gradual")}
    clock = b.blind_clock(len(z))
    results = {}
    for name, setting, value in [
        *configurations(calibration),
        ("clock", "blind", 0.05),
    ]:
        first = {
            key: clock if name == "clock" else b.alarms(name, value, data)
            for key, data in rows.items()
        }
        stable = first["stable"]
        results[f"{name}_{setting}"] = {
            "parameter": value,
            "false_alarm": b.false_alarms(stable),
            "abrupt": b.score(first["abrupt"], stable),
            "gradual": b.score(first["gradual"], stable),
        }
    return results


def run(n=10_000):
    if n < 4 or n % 2:
        raise ValueError("Use an even evaluation sample size of at least four")
    training = b.losses(b.shocks(n // 2, 10), b.LAG)
    calibration = {name: b.calibrate(name, training) for name in b.GRID}
    z = b.shocks(n, 11)
    return {
        "environment": {"river": river.__version__, "numpy": np.__version__},
        "seed": b.SEED,
        "calibration_episodes": n // 2,
        "evaluation_episodes": n,
        "calibration": calibration,
        "stable": stable_runs(z),
        "paired": paired_runs(z, calibration),
        "historical": replay(calibration),
    }


def summary(results):
    n = results["evaluation_episodes"]
    lines = [
        f"20-session forecasts. {n:,} evaluation episodes. First alarms only.",
        f"{'Detector':<23} {'Any (stable)':>13} {'Timely (step)':>15} {'Window (stable)':>17} {'Difference':>13}",
    ]
    for label, row in results["paired"].items():
        step = row["abrupt"]
        lines.append(
            f"{label:<23} {row['false_alarm']['rate']:>13.2%} {step['timely'] / n:>15.2%} "
            f"{step['stable_in_window'] / n:>17.2%} {step['paired']['difference'] * 100:>+10.2f} pp"
        )
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--paths", type=int, default=10_000)
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--output", type=Path)
    target.add_argument("--check", action="store_true")
    args = parser.parse_args()
    results = run(args.paths)
    print(summary(results))
    if args.check:
        if results != json.loads(RESULT.read_text(encoding="utf-8")):
            raise SystemExit("Results differ from results.json")
        print("Reproduced results.json")
    elif args.output:
        text = json.dumps(results, indent=2, allow_nan=False)
        args.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
