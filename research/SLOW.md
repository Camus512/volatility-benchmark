# Detecting a slow loss of forecast accuracy

## Protocol fixed before the extension

Question: at the same target probability of a false alarm across 252 checks,
does lowering the CUSUM allowance improve detection of a small gradual decline?

Use the [existing generator](ALARMS.md), a 252-score reference and 252
monitoring dates. Healthy daily advantage has mean 0.25 and noise SD 1.
From check 127 onward subtract 0.25 × min((check − 126)/60, 1).
The mean reaches zero on check 186 and stays there. No other parameter changes.
The prespecified environment is Gaussian AR(1) with lag-one correlation 0.5.
Independent noise and overlapping 20-shock sums are sensitivity checks.
Secondary scenarios include an abrupt reversal to −0.25, a reversal for
only ten dates with full recovery, and a 50% rise in noise SD with no mean
change, all beginning on check 127.

Compare the existing 60-date rolling mean, EWMA (weight 0.1), CUSUM (0.25),
a small-shift CUSUM (0.125), consecutive losses, and rolling losses in 50
dates. The smaller allowance follows the [NIST half-shift rule of thumb](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc323.htm).
The alarm boundary is calibrated separately. This uses an established method.
Daily advantage is baseline MAE minus model MAE. A negative value is a loss.
All detectors start empty and use complete windows.

For each environment use three independent PCG64 streams seeded with
[273199, environment index in alarms.KINDS, stream index 0/1/2]. Each generates
40,000 paths in batches of 2,000. Use the first set for whole-period calibration,
the second for healthy validation, and paired versions of the third for changes
and stresses. Freeze all settings before validation. Share paths across methods.
At the 5% target use the inverse empirical 95th percentile of the path maximum,
crossing strictly above the cutoff. For integer scores, also compute an
exact weighted average of two adjacent thresholds fixed for the entire episode
to match the calibration target. Report both neighbours. Do not randomly
change limits in the website. Also report unchanged rules of 10 straight
losses and 31 or more losses out of 50 separately, outside the matched comparison.

Primary outcome is first crossing on checks 127–252 of the gradual decline
as a fraction of **all** changed paths. The primary contrast is small-shift
minus existing CUSUM. Report a paired normal 95% Monte Carlo interval conditional
on calibrated thresholds. Early alarms are failures. Report the 60-date
endpoint (127–186), first alarms before 127, no alarm by 252, and achieved
whole-period false alarms. Secondary comparisons are descriptive. No tuning
or switching defaults based on this exercise. The simulated onset is known,
unlike on the previously explored stock data. Detection counts scored dates,
before any delay in observing the outcomes.

## Findings

[Open the six-rule comparison](https://camus512.github.io/volatility-benchmark/?study=slow#lang=en) · [中文回放](https://camus512.github.io/volatility-benchmark/?study=slow#lang=zh) · [Design commit](https://github.com/Camus512/volatility-benchmark/commit/a1fa3bc) · [All counts and limits](../data/slow.json)

**The lower allowance did not clearly improve the primary endpoint.** At
lag-one correlation 0.5, 6,156 of 40,000 gradually deteriorating paths triggered
in the designated window, compared with 6,184 for the existing CUSUM. The
difference was −0.07 percentage points (paired 95% Monte Carlo interval
−0.31 to +0.17). Both rates are low. An absent flag provides little assurance
in this experiment.

| Rule | Healthy false alarm | Fade caught by 60 | Fade caught by 126 | Abrupt reversal caught by 60 | False alarm with 50% higher noise SD |
|---|---:|---:|---:|---:|---:|
| Calibrated loss streak | 5.33% | 2.60% | 8.15% | 14.19% | 6.75% |
| Calibrated losses in 50 | 4.87% | 3.05% | 14.15% | 28.49% | 7.88% |
| 60-date mean | 4.85% | 3.08% | 14.69% | 29.43% | 17.43% |
| EWMA | 4.90% | 3.03% | 10.24% | 20.87% | 32.12% |
| CUSUM 0.25 | 4.94% | 3.32% | 15.46% | 25.47% | 18.02% |
| CUSUM 0.125 | 4.81% | 3.12% | 15.39% | 18.13% | 12.32% |

These are separate scenarios. The 0.125 allowance produced fewer false flags
under the variance shock, but missed more abrupt reversals by 60 checks.
A loss streak reacted less to the variance shock than either CUSUM.
The standard CUSUM detected 7.31 percentage points more gradual declines
than the calibrated streak rule, but just 1.31 points more than the rolling
loss count. This compares existing methods, with no claim of a new estimator.
For CUSUM 0.125 there were 312 early flags and 33,532 paths that never
triggered. These two outcomes are kept distinct.

### What was controlled?

The ordinary 10-loss streak and 31-of-50 rules raised at least one false
alarm in 41.36% and 33.62% of healthy episodes. Neither meets the 5% target.
The table instead matches the target on calibration paths for every rule,
then reports actual validation rates. Small differences between validation
rates remain. The intervals do not include calibration uncertainty, market
uncertainty or selection across secondary comparisons.

Integer statistics can skip over the desired false alarm rate. At lag-one
correlation 0.5 the streak limits were at least 14 losses (validation 7.77%)
or at least 15 (4.97%). We weight the looser limit by 12.87%. For the rolling
count the two limits were 35 (6.96%) or 36 (4.08%), with 27.25% weight on 35.
Weights are estimated on calibration data from the fraction needed at the
boundary. Apply them to first-hit outcomes from the two complete replays.
This represents choosing one threshold at the beginning of each episode.
The website shows both fixed limits separately. Under strong overlap, the
stricter 51-out-of-50 boundary denotes a rule that never triggers.

### Sensitivity and real data

At independent dates, the lower allowance caught 36.77% of gradual declines
by 126 checks vs 33.41% for the original. In the 20-shock overlap proxy
those rates fell to 7.06% and 6.82%. These scenarios are illustrations.
Assuming independent dates can make the same problem look much easier.

The same-data replay uses the current model, cutoff and monitoring start.
Its dependence selector and freshly calibrated 5% limits are separate from
the earlier four-rule experiment. On its own direct link it starts with
the most recent 252 checks. As with the original study, dates here count
scored forecasts, with possible annual gaps. For ExtraTrees vs OLS in the
A-share example under the AR setting, 15 losses first became observable on
2026-05-12, the 60-date mean on 2026-05-29, CUSUM 0.25 on 2026-07-02 and
CUSUM 0.125 on 2026-07-13. The dates are for **outcomes**, including the
20-session wait. Under the overlap proxy none fired. There is no verified
failure date in this example. Choose a single rule before testing new outcomes.

### A short exercise in win rates

For a forecast, a win means a smaller absolute error on that date. With ties
contributing zero, mean advantage is win frequency times average lead minus
loss frequency times average deficit. The denominator includes all dates.
The 60-date interval from 2026-01-06 through 2026-04-08 was selected after
inspection as a teaching example. ExtraTrees won 37 dates by 0.6001 daily bp
on average and lost 23 by 1.0004. Its mean edge was −0.0134 daily bp despite
a 61.7% win rate. The difference is small and descriptive. It is not a return.
In a trading example the analogous arithmetic would need actual payoffs and costs.

### 中文摘要

原累积和法比校准后的连败规则多检出约 7.31 个百分点的缓慢退步，比滚动 50 日落后次数多约 1.31 个百分点。将累积和的每日扣减量从 0.25 降到 0.125，缓慢退步的检出率没有明显提高。单独把噪声标准差增大 50% 时，误报从 18.02% 降到 12.32%，但对突发反转的早期检出变差。保留默认设置。

选择「同一数据回放」，可以查看相同预测日、相同监测起点下各条规则首次触发的时间。计数规则展示相邻的两档固定门槛。真实数据没有公认的失效日，最早响的规则也可能只是最容易误报。展开首页「模型误差」，可以比较赢时和输时各差多少。

### Reproduction

From the repository root, use Python 3.12 with NumPy 2.3.5. The study needs
no external market data. The website uses the existing public aggregates
for the historical replay. The JSON records counts, including fractional
expected counts for the mixed rules, with each denominator in `paths`.
In `bounds`, a limit q triggers on a score strictly greater than q. The loose
neighbour for count rules triggers at q. The `brief` field counts any alarm
in a 252-check episode including a ten-date reversal and recovery.

```sh
python research/slow.py
python -m unittest research.test_slow
python web/build.py --check
node --test tests/alarms.cjs tests/health.cjs
```
