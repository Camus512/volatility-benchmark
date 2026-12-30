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
