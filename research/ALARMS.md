# When does a decline become detectable?

## Design fixed before the main simulation

Can an accumulating rule detect a sustained decline earlier than a 60-date rolling mean under the same *target* probability of a false alarm? The historical stock sample has no known failure date. This study uses synthetic paired daily gains so the onset is known.

**Primary comparison.** At a 5% horizon target under Gaussian AR(1) noise with lag-one correlation 0.5 and an abrupt reversal, compare CUSUM with the 60-date mean. Count a success only if the first alarm is on monitoring dates 127–186 inclusive. This endpoint uses **every** path. An early alarm gets no credit. Estimate the paired difference in success probabilities (CUSUM minus mean60) with a two-sided 95% normal Monte Carlo interval based on the pathwise differences. No tuning after seeing the results. The other settings are descriptive sensitivity checks.

### Path generator

A gain is the baseline loss minus the model loss. Each path has 252 healthy reference observations followed by 252 scored monitoring observations. Healthy mean gain is +0.25 in units of a single day's unconditional noise standard deviation. Noise runs continuously across the reference boundary. Use three Gaussian settings, each with unit marginal variance.

1. Independent standard normal shocks.
2. Stationary AR(1) with coefficient 0.5, initial standard normal value and innovation SD √0.75.
3. Sum of 20 consecutive independent standard normal shocks divided by √20. The first date also has 20 shocks. This is a stylized proxy for overlapping targets, not a model of any particular stock universe.

Starting at monitoring observation 127 the mean drops by 0.25 (edge disappears), by 0.50 (reversal), or ramps down by 0.50 in 60 equal steps and then stays there. Only the mean changes. A separate stress check increases the noise scale to 1.5 times its original level from day 127 while leaving the mean unchanged.

### Rules and controls

Standardize deterioration as (reference mean − daily gain) / reference sample SD. Freeze both estimates for all 252 monitoring dates. Reset all states at the start of monitoring. Compare the following one-sided scores. Stop at the first score **strictly above** the frozen threshold.

- Mean of the last 20 or 60 standardized observations, available only after a full window.
- EWMA, initially zero, updating to 0.9 times the last state plus 0.1 times today's standardized deterioration.
- CUSUM, initially zero, updating to the maximum of zero and the previous state plus today's standardized deterioration minus 0.25.

For each noise setting generate 40,000 healthy calibration paths. For each rule separately take the empirical 99th, 95th and 90th percentiles of the **maximum over all 252 checks** using the inverse empirical CDF. Validate on 40,000 new healthy paths. Report achieved false alarms, the union of the four alarms, the effect of importing independent-data thresholds into dependent data and the effect of a variance jump. Also check two uncalibrated heuristics on healthy paths, ten consecutive negative gains and at least 31 negatives in a rolling 50 dates. They are not contenders at matched targets.

Use 40,000 further paths for detection per noise setting. All rules and change types share the same shocks within each detection set. Calibration, null validation and change sets use independent streams seeded by (20261230, noise index, stream index), both indices starting at zero in the order above. NumPy PCG64, float64, batches of 2,000. No use of real outcomes to choose thresholds.

### Reading the results

A false alarm is any first crossing in an entire no-change horizon. Under change, report early alarms separately. Among paths with no early alarm report the fractions detected by 20 and 60 observations, the fraction missed by 126, the median wait among detections, and the mean wait capped at 126 (misses count as 126). A detection on the change date costs one scored observation. Neither the median among successes alone nor a low false alarm rate alone is sufficient. A 20-day label takes another 20 trading days after its forecast origin to become known.

The paired interval quantifies Monte Carlo noise conditional on the calibrated thresholds. It omits uncertainty from calibration, model selection and the data-generating assumptions. Numerical results should not be generalized to live data. A drop in the mean does not require a sign reversal. A first alarm is a reason to investigate, not evidence of permanent failure or a trading signal.

The score definitions follow the [NIST guide to CUSUM](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc323.htm) and the [NIST guide to EWMA](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc324.htm). The simulation, finite-horizon calibration and parameters here are project choices.

## Results

[Open the experiment](https://camus512.github.io/volatility-benchmark/?study=alarms#lang=en) · [中文交互实验](https://camus512.github.io/volatility-benchmark/?study=alarms#lang=zh) · [Frozen design before evaluation](https://github.com/Camus512/volatility-benchmark/blob/247fc92/research/ALARMS.md) · [Counts and thresholds](../data/alarms.json)

**A faster early response and fewer eventual misses were different goals.** Under the primary scenario the 60-date mean detected 11,939 reversals within 60 observations versus 10,247 for CUSUM out of the same 40,000 paths. Only CUSUM succeeded in 1,110 cases and only the rolling mean in 2,802. CUSUM minus the mean was **−4.23 percentage points**, with a conditional 95% Monte Carlo interval of **−4.53 to −3.93**. At 126 dates CUSUM missed fewer reversals among paths with no early alarm.

| Rule | False alarm in 252 | Early alarms on changed paths | Caught within 60 / all paths | Missed by 126 / eligible | Median wait if caught | Mean wait capped at 126 |
|---|---:|---:|---:|---:|---:|---:|
| 20-date mean | 4.96% | 994 | 20.60% | 59.95% | 57 | 99.77 |
| 60-date mean | 4.91% | 875 | 29.85% | 39.47% | 60 | 89.62 |
| EWMA | 5.11% | 1,033 | 21.07% | 58.79% | 58 | 99.09 |
| CUSUM | 4.96% | 704 | 25.62% | 33.78% | 70 | 89.19 |

Each false-alarm estimate uses an independent validation batch relative to calibration. The outcomes share paths across rules. The achieved probabilities are close but unequal. Among changed paths, 39,125 were eligible for the 60-date mean and 39,296 for CUSUM. Conditioning on eligibility instead would give 60-date detection rates of 30.52% and 26.08%. The difference in capped mean waits was under half an observation. The cumulative rule did not win the prespecified early endpoint.

### What makes a warning untrustworthy?

A long losing streak can result from persistence alone. The table shows the fraction of healthy 252-date paths that would have raised at least one false alarm, with daily checks throughout. The 31-of-50 rule here rolls daily. The older lab groups dates into separate blocks.

| Noise | Ten consecutive losses | At least 31 losses in 50 | Any of all four rules at individual 5% targets |
|---|---:|---:|---:|
| Independent | 1.59% | 4.06% | 10.09% |
| AR(1), coefficient 0.5 | 41.37% | 33.33% | 10.21% |
| Overlap proxy | 99.28% | 83.27% | 9.31% |

- Under AR(1), using the 60-date mean threshold calibrated on independent observations raised the validation false alarm rate from 4.91% to 38.34%. Using its matching threshold but raising noise SD by 50% halfway through, with the same mean as before, gave 17.17%.
- At a matched 5% target, strong persistence made an abrupt reversal hard to detect. The 60-date mean caught 77.69% of reversals within 60 observations under independence but only 5.57% under the overlap proxy. For a smaller drop to zero in the AR(1) setting, the same rule missed 80.19% by 126 observations among eligible paths. No flag is weak reassurance.
- These settings are deliberately stylized. The method comparison is conditional on the magnitude, timing, horizon, starting sample, fixed parameters and simulated dependence. Daily Rank IC is bounded, so a Gaussian simulation is only a sensitivity check. The 20-shock proxy does not reconstruct the joint distribution of realized volatility errors.

### Alert costs

[Compare false alerts and misses](https://camus512.github.io/volatility-benchmark/?study=precision#lang=en) using the existing held-out simulations. Each period contains 252 checks and stops at the first alarm. Assume a fraction **p** of periods start to decline at check 127. The controls set this assumption and the relative cost **r** of a missed decline. Neither is estimated from the current series. Applying a rule to multiple periods does not require them to be independent for the expected counts, though clustering matters for uncertainty.

Each simulation batch has N = 40,000 paths. Let F be the observed false alarm count in the stable validation batch. In the changed batch, E paths alarm before the change and M paths have no alarm. The remaining N − E − M raise their first alarm on checks 127 through 252. The cost view uses the full post-change window. The speed view separately shows 60-check detection and conditional misses among paths with no early alarm.

| Quantity per 10,000 periods | Calculation |
|---|---|
| Correct alerts H | 10,000 × p × (N − E − M) / N |
| False alerts A | 10,000 × ((1 − p) × F + p × E) / N |
| Missed declines L | 10,000 × p × (E + M) / N |
| Precision | H / (H + A), undefined if there are no alerts |
| Relative cost | A + r × L |

A premature alarm incurs a wasted review and prevents a later detection in that period. A system that restarts after review needs its own simulation. Correct reviews have zero incremental cost here. The calculation excludes trading returns, time to detection and uncertainty in the assumed rates. The calculator uses the measured stable false alarm count, even when it differs from the target. It assumes one rule chosen in advance.

For two settings a and b, the positive break-even ratio, if one exists, is (A_b − A_a) / (L_a − L_b). In the default AR(1) reversal scenario with the 60-date mean and p = 0.01, the 5% target has 488.525 expected false alerts and 40.7925 missed declines. The 1% target has 108.3125 and 65.125. At r = 10 the corresponding costs are 896.45 and 759.5625. At r = 20 the ordering reverses. The crossing near 15.63 is conditional on these simulation estimates. No new thresholds were fitted. Check the arithmetic with `node --test tests/alert-costs.cjs`.

### Replaying a real series

The web page reuses the selected model's daily loss differences or supplied Rank IC. Each episode freezes the immediately preceding 252 observations as its reference. Pick the first monitored forecast date, or use the latest 252 dates within the current cutoff. A non-trading start advances to the next available date. A shorter episode is not a full 252-check test. Changing the synthetic shift changes the simulation table only. Only the chosen noise model, horizon target and detector determine a replay threshold. Constant or nearly constant references are rejected. Reference lag-one autocorrelation is the lag-one product sum divided by the full centered sum of squares. It does not identify a noise model.

For example, choose ExtraTrees vs OLS, the latest 252 dates, 60-date mean and 5%. The reference from 2024-08-19 to 2025-09-29 has lag-one autocorrelation about 0.85. The independent threshold first flags forecast origin 2026-04-03. Under AR(1) the first flagged origin is 2026-04-28. Under the overlap proxy there is no crossing. Each outcome is known **20 trading days after** the origin. There is no verified change point in the real example. None of these dates establishes when the model failed. Refitting, volatility changes and the composition of the asset universe can all affect the series.

### Replication

Run from the repository root with Python 3.12 and NumPy 2.3.5. The website is built from the committed aggregates and does not need NumPy or a server.

```sh
python -m unittest research.test_alarms
python research/alarms.py --check
python research/verify_alarms.py
node --test tests/alarms.cjs
python web/build.py --check
```

Run `python research/alarms.py` to regenerate the aggregate file and `python web/build.py` to rebuild the site. The experiment also exports a 108-row CSV covering the 3 noise settings, 3 targets, 3 changes and 4 rules. The false-alarm counts repeat across change types. Do not add them up.

**Post-design checks.** Twelve additional simulations with seeds 129–140 each recalibrated limits on 10,000 fresh paths and tested 10,000 separate reversal paths. The primary difference ranged from −5.39 to −3.54 percentage points. A run-length recursion gave 1.5686% for the independent ten-loss rule. A separate scalar implementation with 8,000 paths per dependent setting gave 40.93% and 99.18% for the two dependent ten-loss probabilities. These checks examine simulation stability, not live forecasting performance.
