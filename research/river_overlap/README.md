# When a stable forecaster looks like it changed

A forecaster issues a new 20-session prediction each day. Consecutive targets share 19 sessions. Can a drift detector tell a decline in performance from a run of bad outcomes produced by that overlap?

In 10,000 paired simulations, default ADWIN raised its first alarm in the response window **26.51%** of the time after an abrupt decline. On the same noise with the decline removed it did so **24.21%** of the time. The difference was **2.30 percentage points** (95% Monte Carlo interval 1.67 to 2.93).

This is an independent example for the evaluation work in [River #1914](https://github.com/online-ml/river/issues/1914). It contributes a stream generator, an outcome-availability check and a paired control for a single first-alarm decision. [River's draft evaluation API](https://github.com/online-ml/river/pull/1963) covers general event matching. No changes to River are required.

## Reproduce

From the repository root, in a clean Python 3.12 environment, run

```sh
python -m pip install -r research/river_overlap/requirements.txt
python -m unittest research.river_overlap.test_benchmark
python -m research.river_overlap.run --check
```

The last command reruns calibration, evaluation and the historical replay, then compares the full result with [results.json](results.json). For a quick trial, replace `--check` with `--paths 200`. Use `--output my-run.json` to keep a new result. The trial uses fewer calibration paths and can select different parameters.

[Design and seeds](design.md) · [Generator and scoring](benchmark.py) · [Runner](run.py) · [Tests](test_benchmark.py)

## What changes when forecasts overlap?

The input is a daily bit indicating that a forecast lost to its baseline. In the stable simulation a loss has probability 1/2 at every origin. The table counts episodes with **at least one alarm in 252 updates**. It uses off-the-shelf River 0.27.0 settings and a conventional streak rule.

| Detector | 1 session | 5 sessions | 20 sessions | Same 20-session bits shuffled within each episode |
|---|---:|---:|---:|---:|
| ADWIN | 0.00% | 1.30% | 56.21% | 0.00% |
| PageHinkley | 0.00% | 0.01% | 11.45% | 0.00% |
| Ten straight losses | 11.67% | 98.28% | 99.84% | 23.76% |

Shuffling preserves each episode's total number of losses. It uses the whole episode and serves only as a diagnostic. The zero cells mean zero alarms observed in this run. For ADWIN at 20 sessions the 95% Wilson interval is 55.24% to 57.18%.

## What does a timely alarm tell us?

Each stable path has a twin with the same shocks. At origin 127 the twin's loss probability jumps from 50% to about 69%. A third version makes the transition over 60 origins. A label from origin 127 first becomes observable at session 147. To respond by session 187, the first alarm must come from origins **127–167 inclusive**. Earlier alarms get no credit. All 10,000 episodes stay in the denominator.

| Rule | Any alarm if stable | Timely after jump | Same window if stable | Paired difference | Timely after gradual onset |
|---|---:|---:|---:|---:|---:|
| ADWIN, default | 56.21% | 26.51% | 24.21% | +2.30 pp | 24.51% |
| ADWIN, selected | 4.20% | 1.06% | 0.83% | +0.23 pp | 0.85% |
| PageHinkley, default | 11.45% | 1.10% | 0.87% | +0.23 pp | 1.03% |
| PageHinkley, selected | 4.57% | 0.06% | 0.05% | +0.01 pp | 0.04% |
| Ten straight losses | 99.84% | 2.71% | 2.19% | +0.52 pp | 2.45% |
| 72 straight losses, selected | 4.96% | 2.00% | 0.95% | +1.05 pp | 1.26% |
| Random alarm clock | 5.13% | 0.69% | 0.69% | 0.00 pp | 0.69% |

The random clock ignores the stream and reuses its draw across twins. A rule that stays silent would score zero in every column. The raw timely rate can include alarms that would have happened anyway.

For default ADWIN, **641** pairs signaled in the window only with the jump and **411** only without it. The net difference is (641 − 411) / 10,000. For selected ADWIN it is (52 − 29) / 10,000, or 0.23 points (95% interval 0.05 to 0.41). A tighter setting reduced both false alarms and timely detections here.

Selection used 5,000 separate stable episodes and a 5% ceiling on the observed calibration rate. The chosen ADWIN delta was 3.1623 × 10⁻⁷, PageHinkley threshold 57 and streak length 72. The held-out rates differ, so these rows do not give a ranking at identical false alarm rates. Both River detectors respond in either direction. ADWIN checks every 32 updates by default, leaving only two checks in this window. Timing, direction, effect size and the overlap model limit what these results say about other streams. These results alone cannot establish a defect in River.

## Try another detector

```python
from river import drift
from research.river_overlap import benchmark as b

z = b.shocks(500, stream=42)
stable = b.detect(drift.ADWIN, b.losses(z, 20))
changed = b.detect(drift.ADWIN, b.losses(z, 20, change="abrupt"))
print(b.false_alarms(stable))
print(b.score(changed, stable))
```

Replace `drift.ADWIN` with a zero-argument factory for a fresh detector on each path. The first alarm uses one-based origins and 0 for no alarm. For a separate event-matching evaluator, `b.losses(z, 20, "abrupt")[0].tolist()` is one stream and its first changed sample has zero-based index 126. Repeated-event metrics and this first-alarm decision measure different outcomes.

## A replay with real outcome dates

Using the existing [daily aggregate errors](../../data/daily.csv), a loss is a day when ExtraTrees has higher MAE than OLS after equal weighting across CSI 300, 500 and 1000. Each of the 656 outcomes enters only on its [availability date](../../data/origin.csv). The replay begins at the first available outcome, with empty detector states.

| Default detector | Forecast that triggered the first alarm | Earliest date the alarm was observable |
|---|---|---|
| ADWIN | 2025-09-01 | 2025-09-29 |
| PageHinkley | 2026-08-18 | 2026-09-15 |

This historical sample has no verified change date. It illustrates the reporting lag only. See the [original study](../../METHOD.md) for data and sampling limitations.

This experiment reuses the project's [overlap simulation](../alarms.py) and [paired error calculation](../delay.py). Codex generated the implementation, tests and write-up with a design review assisted by DeepSeek. The study is independent of the River maintainers.
