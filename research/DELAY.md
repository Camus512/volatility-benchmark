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
