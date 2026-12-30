# Can we flag weakness before the score arrives?

Exploratory design recorded before running this extension. The underlying
benchmark years and an earlier 252-date calibration pilot have been inspected.
These are retrospective stress tests. No threshold will be fitted on the replay
or promoted automatically to a live alert.

## A. More reference history

For each of the three healthy processes in [ALARMS](ALARMS.md) generate 1,000
independent paths with 1,008 reference dates and 252 monitoring dates. Use
NumPy default_rng seeds 84120, 84121, 84122 (iid, AR, overlap). On each path
use the same last 252 checks with nested 252, 504 and 1,008 date references.
Calibrate the maximum 60-date standardized drop to a 5% whole-period target
using only the reference. Use arch's stationary block-length estimate rounded
to a positive integer, 399 stationary bootstrap draws and order statistic 380
(1-based). Refit reference mean and sample SD on every draw. Report the share
of healthy paths with any strict exceedance and 95% Wilson intervals. Primary
comparison is 1,008 vs 252 in the overlap proxy. No detection-speed ranking.

## B. A delayed-score experiment

At the close on t, estimate the eventual equal-pool advantage of ExtraTrees
over OLS (OLS MAE minus ExtraTrees MAE, daily bp). Use the existing three
Qlib universes and the exchange calendar. An observation at s can enter
training or summaries only on or after s + 20 trading sessions. Keep the
annual gaps. 2024 is warm-up. Evaluate 2025 and partial 2026 separately and
together with daily expanding refits. The underlying benchmark refits annually.

Compare the last 60 mature gains' mean, a history-only ridge (latest mature
gain, trailing 20 and 60 means) and the same ridge adding the current pool
median trailing 20-session volatility and cross-sectional IQR of that volatility,
each averaged equally across pools. Use all finite trailing values in the day's
scored universe before filtering by future availability. Standardize using
training rows only. Minimize mean squared error plus 0.1 times squared slopes
with free intercept. Require 60 mature gains for features, 100 mature feature
rows to fit. No hyperparameter search.

Primary metric is MAE of the daily gain estimate with vs without current
inputs, equal date weights. Secondary checks include negative-gain flags
(estimate below zero), realized losses, false positives, misses, and all
20 nonoverlapping phases per year. Describe performance when current median
volatility exceeds its 2024 90th percentile. This slice cannot establish
causality. No known date of structural failure exists in this panel. A losing
date is not a proven failure. Require improvement in both years and vs the
simple mean before even considering a forward trial.

## What happened

**Takeaway.** The extra inputs made the estimate worse in both years. Giving
the adaptive limit four times as much history reduced false alarms under
overlap, but left them well above target. Neither method drives the website's
alerts. The [replay](https://camus512.github.io/volatility-benchmark/?study=alarms)
uses the original scenario limits and reports when outcomes were available.

### A. False alarms in a healthy 252-check period

| Process | 252 past | 504 past | 1,008 past |
|---|---:|---:|---:|
| Independent | 4.0% | 4.8% | 4.9% |
| AR(1), coefficient 0.5 | 11.3% | 11.3% | 9.5% |
| Overlapping 20-shock sums | 21.4% | 16.5% | 13.4% |

In the overlap case, 119 paths lost their false flag and 39 acquired a new
one when history increased from 252 to 1,008 dates. At 1,008 dates, 134 of
1,000 still fired (Wilson 95% interval 11.4–15.7%). The intervals describe
simulation uncertainty given these processes. Neither the simulated
correlation nor any of the three rates is an estimate for a live strategy.

[arch's block rule](https://arch.readthedocs.io/en/latest/bootstrap/generated/arch.bootstrap.optimal_block_length.html)
sets the mean run length for its [stationary bootstrap](https://arch.readthedocs.io/en/latest/bootstrap/generated/arch.bootstrap.StationaryBootstrap.html).
Under overlap the median fitted length rose from 20 to 33. Random restarts
can break persistence. A block length selected this way has no guarantee of
calibrating a maximum over 193 overlapping windows. The observed rates include
both reference estimation noise and finite bootstrap noise. The paired design
holds future paths fixed. Resampling seeds differ across history lengths.

### B. How well can we estimate the advantage before outcomes arrive?

Inspired by [NannyML direct loss estimation](https://nannyml.readthedocs.io/en/stable/how_it_works/performance_estimation.html),
we estimate a signed difference of daily losses directly with a small ridge
regression. This is a custom experiment. The NannyML package is not required.
The numbers below measure error in the **estimated advantage** in daily bp,
separate from either underlying volatility forecast's MAE. Lower is better.

| Information available at close | 2025 · 223 dates | 2026 partial · 211 dates | All 434 |
|---|---:|---:|---:|
| Last 60 known gains, mean | 1.194 | 1.003 | 1.101 |
| Known history, ridge | 0.984 | 1.160 | 1.069 |
| History and current volatility, ridge | 1.383 | 1.307 | 1.346 |

The augmented method also had higher MAE for all 20 start offsets in each
year when keeping every twentieth forecast. These phases share information
with each other. They are not 40 independent replications.

ExtraTrees lost to OLS on 184 dates, leaving 250 non-losses. At a zero cutoff:

| Estimate | Negative calls | Correct negatives | False flags | Losses missed |
|---|---:|---:|---:|---:|
| Last 60 mean | 167 | 101 | 66 | 83 |
| History | 77 | 49 | 28 | 135 |
| Augmented | 159 | 52 | 107 | 132 |

The augmented fit caught only three more loss dates than the history fit and
flagged 79 more non-losses. These are *date* counts at a fixed sign threshold.
They do not measure time to detect a structural change or false alarms over
a full monitoring episode. Label windows overlap and thresholds here are not
matched for false alarms. Repeated losses are not independent confirmations.

The prespecified high-volatility slice was **empty**. The 2024 cutoff was
342.06 daily bp, above the test period maximum of 318.55. We kept the threshold
and made no subgroup claim. The average actual edge moved from +0.905 to
−0.519 daily bp between the two years. Annual retraining, market conditions,
and shifts in asset coverage remain possible explanations. The target still
conditions on observing future prices, as in [the original study](../METHOD.md).

### Reproduction

The design was committed in [3c2643d](https://github.com/Camus512/volatility-benchmark/commit/3c2643d).
Run from the repository root in a clean Python 3.12 environment.

```sh
python -m pip install numpy==2.3.5 arch==9.0.0
python research/delay.py
python research/history_length.py
python -m unittest research.test_delay research.test_history_length
```

The delayed study alone needs only NumPy. It reads [daily losses](../data/daily.csv)
and [equal-pool summaries and availability dates](../data/origin.csv).
Session 0 is 2024-01-02. The session index retains exchange days excluded from
forecast scoring at annual boundaries. The separate test recalculates all 434
estimates using outcome dates and an augmented least-squares solver. To rebuild
the two inputs from locally licensed [panels](panel.py), supply
`python research/delay.py --panels /path/to/panels`. That step uses only
calendar, offsets and past volatility. It never reads the future array.

[Delayed-score results](../data/delay.json) · [Calibration counts, intervals and paired changes](../data/history-length.json)

### 中文摘要

- **误报**。模型一直没变时，每组模拟 1,000 次，每次连续观察 252 天。20 日重叠情形中，参考期从 252 日加长到 1,008 日，误报从 214 次降到 134 次。目标为 50 次左右，暂不采用自动门槛。
- **提前判断**。用收盘时可见的信息，预估这一天的预测在 20 个交易日后会不会输给 OLS。加入当日可见的历史波动率水平和分散程度，预估优势的误差反而上升。相比只用已知表现的回归模型，正确识别落后日多了 3 天，误报却多了 79 天。
- **能做的诊断**。例如相同两个窗口内，模型误差上升 14.954 日基点，基准也上升 13.734，模型优势就缩小了 1.220 日基点。仅凭这个差值无法判断变化来自市场、股票池还是重新训练。预设的高波动分组在测试期内没有样本，无法据此判断高波动下的表现。
- **时间边界**。网页保留原定的模拟门槛。回放会区分预测日期与最早可确认结果的日期。没有真实结果时不发出失效判断。

## Follow-up design · How much does waiting help?

This is a separate exploratory analysis proposed after inspecting the results
above. Freeze the same 434 forecast origins, target, unit, loss convention,
history-only ridge and three historical inputs. For each origin t and waiting
time d in {0, 5, 10, 15} exchange sessions, form features as of close t+d.
A training example from s must use features as of s+d and a label available
by t+d. Fit with all such training examples, preserving annual gaps. The
current forecast's label stays hidden until t+20. A second method simply
carries the latest known gain forward. No current market features are used.

Primary comparison is mean absolute error of the ridge estimate at d=10 vs
d=0. Report both years separately and compare against carrying forward the
latest known gain at the same wait. Show all four waits and loss-date
classification at a zero cutoff for context. Report the paired direction of
the primary comparison in the same 20 offset schedules per year. Do not
select a wait or change the website's alarms based on the best observed
result. Newer observations can share already realized returns with the target.
This checks estimation of a pending daily result, not advance prediction of a
future regime change.

## Follow-up results

The [follow-up design](https://github.com/Camus512/volatility-benchmark/commit/b588ff3)
set the ten-session wait as the main check. MAE rose from 1.069 to 1.083
daily bp. It rose in 2025 (0.984 to 1.138, improvement in 4 of 20 offsets)
and fell in partial 2026 (1.160 to 1.024, improvement in 19 of 20 offsets).
Waiting ten sessions did not consistently help the history regression.

| Wait | Sessions left | Latest known gain MAE | Ridge MAE | Latest gain · caught / false | Ridge · caught / false |
|---:|---:|---:|---:|---:|---:|
| 0 | 20 | 1.309 | 1.069 | 89 / 97 | 49 / 28 |
| 5 | 15 | 1.245 | 1.162 | 103 / 81 | 38 / 44 |
| 10 | 10 | 0.992 | 1.083 | 118 / 66 | 53 / 42 |
| 15 | 5 | 0.705 | 0.844 | 140 / 44 | 104 / 26 |

All four rows score the same 184 losses and 250 non-losses. “Caught” counts
losses correctly called, “false” counts non-losses called as losses. Using
the latest known gain at a 15-session wait identified more losses than the
ridge, with more false flags. The best observed MAE is descriptive only.

**Why this can look impressive.** For a forecast made at t, on day t+15 the
forecast from t−5 can already have a known outcome. Its 20-return window
shares 15 returns with the pending window. These are legitimately observed
by the review date. They can make carrying the previous score forward very
competitive. The application still requires realized results for the actual
alarm. None of the pending estimates changes that rule.

**中文解读**。同样是估计 434 个预测日的误差差值，等 10 天再用回归模型判断，
2025 年更不准，2026 年部分样本更准。到第 15 天，直接沿用最近一次已知的优势，
184 个实际落后日中识别出 140 个，漏掉 44 个。另有 44 个没落后的日期被误报。
此时两个窗口最多共享 15 天行情。这个结果只能说明对尚未结束的单次预测有参考
价值，不能据此宣称提前五天发现模型失效。

Run `python research/waiting.py` to rebuild the [full results](../data/waiting.json).
The availability tests reconstruct the exchange calendar from ISO dates and
recalculate all four waits with a separate least-squares solver.
