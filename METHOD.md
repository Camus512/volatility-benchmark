# Method and limits

[Explorer](https://camus512.github.io/volatility-benchmark/) · [Readme](README.md) · [中文说明](README.zh-CN.md)

## Forecast made at the close

At the close of session `t`, predict the **population standard deviation** of the next 20 simple daily close-to-close returns. For close `P` and `r[j] = P[j] / P[j-1] − 1`, the label is

```text
target[t] = 10,000 × std(r[t+1], …, r[t+20], ddof=0)
V[t]      = 10,000 × std(r[t−19], …, r[t], ddof=0)
```

Units are daily basis points, with no annualization. The two windows share the closing price at `t`. They have no return in common. Each requires 21 consecutive positive, finite closes on the exchange calendar. We do not fill gaps. The trailing window can begin in the preceding year. The forward window must end in the signal year and within the price history. Conditioning evaluation on available future prices can introduce selection bias.

## What is fixed

**Base scores.** Five frozen LightGBM models use Qlib Alpha158 features. They were trained on CSI 1000 in 2016–2020 for 40 rounds, varying the training-row sampling seed from 301 through 305. These are the baseline return-ranking scores from the [upstream experiment](https://github.com/Camus512/qlib-shock-recall/blob/main/REPRODUCING.md). The ShockRecall feature is excluded. Five scores from one model family measure one particular source of disagreement.

**Cross section.** Within the dated constituents of a pool, compute percentiles on every scored name that day using `(average rank − 0.5) / N` in ascending order. Do this before filtering on either volatility window. Sort by descending mean score, then ascending asset ID, and keep complete groups of 25. Drop the final incomplete group, then remove missing windows. The group rule is inherited from an earlier matching study and can exclude some low-scoring stocks.

| Input | Definition |
|---|---|
| V | Prior 20-session volatility, daily bp |
| V² | Squared prior volatility |
| R | Percentile of the mean of the five scores, minus 0.5 |
| \|R\| | Distance from the center of the score ranking |
| D | Percentile of the population standard deviation of the five scores |

**Fitting.** For each pool and test year, fit on all available prior years beginning in 2023. Weight observations inversely by the number of eligible stocks on that training day. Normalize weights to average one. Compute each column's weighted mean and standard deviation on this training set. Train on the target divided by 100, convert predictions back to bp and floor negative forecasts at zero. The daily files report how often clipping was needed.

**Ablation.** Fit each estimator from scratch twice with the same rows, target, weights, preprocessing, configuration and seed. In one fit replace only standardized D by a constant zero in both train and test. Keeping five columns preserves input dimensions for random projections and neural networks. Tree splits and later optimization steps can still change. The test measures the effect of providing D under this training procedure.

**Estimators.** [models.py](research/models.py) specifies all 15 configurations. OLS, Ridge, ElasticNet, Huber, GammaGLM and LinearSVR provide linear or generalized linear fits. RBF-Ridge uses 64 random Fourier features. The MLP has hidden widths 24 and 12 and trains for 30 epochs. CART, RandomForest, ExtraTrees, HistGB, LightGBM, XGBoost and CatBoost cover trees and ensembles. Configurations use one seed where applicable, 20231227. There is no test-set early stopping or per-model hyperparameter sweep. Different losses and capacities remain part of the model comparison.

## Expanding annual splits

| Test | Training signals | First forecast | Last forecast | Last label | Dates |
|---|---|---|---|---|---:|
| 2024 | 2023 | 2024-01-02 | 2024-12-03 | 2024-12-31 | 222 |
| 2025 | 2023–24 | 2025-01-02 | 2025-12-03 | 2025-12-31 | 223 |
| 2026, partial | 2023–25 | 2026-01-05 | 2026-11-18 | 2026-12-16 | 211 |

There are **190,305** scored stock-days for CSI 300, **314,793** for CSI 500 and **640,835** for CSI 1000. These counts cover 1,145,933 observations before repeating models or ablations. Each training label ends before its fold's first forecast. Previous exploratory studies had access to these years, so the experiment remains retrospective.

## What the rankings hide

Each cell shows the lowest full-model MAE for that pool and year in daily bp, followed by the number of methods with lower MAE when given D. Each count is out of 15. These are descriptive comparisons.

| Universe | 2024 | 2025 | 2026 partial |
|---|---|---|---|
| CSI 300 | CatBoost 70.988 · 15 | Huber 59.554 · 14 | GammaGLM 67.248 · 14 |
| CSI 500 | CatBoost 84.908 · 15 | Huber 70.259 · 14 | GammaGLM 82.308 · 14 |
| CSI 1000 | ExtraTrees 97.815 · 14 | Huber 81.408 · 15 | GammaGLM 86.981 · 15 |

## Scoring and uncertainty

Average absolute errors across stocks in each pool on a given date. Average the three pool means equally, then give each date equal weight. RMSE uses the same weights on squared errors with a single square root at the end. The naive forecast repeats V. Its pooled MAE is 89.040 bp, outside the 15-model ranking.

- **Feature gain** is MAE without D minus MAE with D, divided by MAE without D for a relative gain.
- **Model gain** is full OLS MAE minus full candidate MAE, divided by full OLS MAE for a relative gain.
- **Paired tests** use differences in bp. Preserve joint shocks by resampling the same dates across all pools and contrasts. Within each year draw circular blocks of consecutive observed dates with replacement, truncate the last block to the original length and keep the original annual weights. Run 5,000 replicates with length 20 and again with length 40.
- **Inference** uses pointwise 2.5% and 97.5% bootstrap quantiles. For each two-sided test, count draws where the absolute centered bootstrap mean is at least as large as the absolute observed mean. Add one to numerator and denominator. Apply Holm adjustment to the family of 14 OLS comparisons plus 15 paired ablations, separately at each block length. Require a positive gain and adjusted p below 0.05 at both lengths to flag an improvement.

ExtraTrees' estimated reduction versus OLS is 0.374 bp. Its 20-day pointwise interval is [0.076, 0.700] bp, while the adjusted p is 0.252. The 40-day adjusted p is 0.192. A pointwise interval can exclude zero even when the family-level evidence is inconclusive. No alternative met the improvement rule versus OLS. The RBF approximation was significantly worse under that rule applied in the opposite direction.

These tests are conditional on the fitted predictions. They do not address training-seed variation, prior exploration, structural changes, missing prices, model selection beyond these 29 comparisons or transaction costs. Overlapping outcomes and shared models mean the stock-days and model wins are dependent. Forecast accuracy alone cannot establish investment performance.

## Forecast spacing

Forecasts made one session apart have 19 subsequent returns in common. A shock can affect many consecutive labels. Does the direction of the MAE comparison change if the forecast targets within a group do not overlap?

Run these commands from the repository root with Python 3.9 or newer.

```bash
python3 research/spacing.py
python3 research/spacing.py --csv > schedules.csv
python3 -m unittest discover -s tests -p test_spacing.py
```

The [Python calculation](research/spacing.py) and [independent SQLite implementation](research/replicate.ipynb) use the public daily pool errors. No model is refit. For each test year, number its distinct scored dates from zero. Assign date index `i` to `i % 20`. The web chart and notebook show starts 1 through 20, so CLI offset 0 corresponds to chart start 1. Annual labels end before the next year's first forecast. For every method and schedule, average the three pool means equally per day, then average those daily values across all included years. Schedules contain 32–35 dates. Weighting each schedule by its date count recovers the original 656-date estimate.

1. Hold the algorithm fixed. Compute MAE without D minus MAE with D. XGBoost ranges from +0.339 to +0.731 daily bp. RBF-Ridge ranges from −0.472 to −0.055.
2. Hold the information fixed. Compute full OLS MAE minus full candidate MAE. ExtraTrees has lower error in 19 of 20 schedules. This count is descriptive. The original multiplicity-adjusted comparison did not establish an advantage over OLS.

The 20 schedules draw on the same price history. Do not treat the counts as independent trials, probabilities, significance tests or evidence of trading profits. This sensitivity check reuses explored periods. A genuine forward evaluation requires forecasts recorded before their targets are known.

A useful replication report includes the model, comparison, one-based starting position, date count, error difference in daily bp and the code revision. Please keep price histories and asset-level predictions private.

## Reproduction

**1. No market data or external packages.** From the repository root, run `python3 -m volbench`, `python3 -m unittest discover -s tests` and `python3 web/build.py --check`. The CLI rebuilds MAE rankings from the included 29,520 aggregate rows. The explorer reads a compact copy of the published summaries.

**2. Full statistical verification.** Use a Python 3.12 environment for the pinned scientific stack. The first command installs dependencies. The verification scripts use local files. Keep Python assertions enabled. Some systems require an OpenMP runtime for LightGBM.

```bash
python -m pip install -r research/requirements.txt
python research/test_research.py
python research/smoke.py
python research/score.py
```

The smoke test fits all 15 estimators twice on generated data. The last command independently recalculates the tables from `daily.csv` and compares them to the published results at absolute tolerance 1e-9. It cannot verify the market inputs from daily aggregates.

**3. Retrain with authorized local data.** The upstream input was the [16 December 2026 community Qlib snapshot](https://github.com/chenditc/investment_data/releases/tag/2026-12-16). Check provider terms before obtaining data. The [upstream reproduction guide](https://github.com/Camus512/qlib-shock-recall/blob/main/REPRODUCING.md) describes how to create the local `rerun/diagnostics/work` directory. Its `data` folder contains Qlib prices, calendars and membership. Each `csi300`, `csi500` and `csi1000` folder contains `pred.npz` with `date`, `code` and `base0` through `base4`. The bridge reads only the baseline scores, checks dated membership and reconstructs volatility windows. The market files and fitted weights are external inputs.

Use fresh private output paths. The following example assumes the upstream work directory and this repository have the same parent layout as shown.

```bash
WORK=../rerun/diagnostics/work
python research/panel.py "$WORK/data" "$WORK" private/panels
python research/prepare.py private/panels private/experiment
python research/run.py private/experiment 2
python research/score.py private/experiment
```

If you already have the aligned inputs, start at `prepare.py`. Each `private/panels/<pool>/panel.npz` contains sorted `days` of type `datetime64[D]`, `stops` with N+1 concatenation offsets, integer `assets` stable within a pool, a finite five-column `scores` matrix and aligned `past` and `future` volatilities in decimal units. Include every session, even those at year-end without complete forward windows. Use NaN for unavailable volatility. This path assumes the supplier has already checked calendar continuity, index membership, price windows and score timestamps.

`run.py` uses two workers in the example. It checks fold hashes before training and refuses to reuse a previous output folder of fitted pairs. A local replay from the same source scores and closes reproduced all nine fold digests and all four result CSVs. Platforms, libraries and upstream retraining can change floating-point results and file hashes.

## Published files

| File | Contents |
|---|---|
| [windows.csv](data/windows.csv) | Train and test boundaries, row counts and SHA-256 digests of the nine private fold files |
| [daily.csv](data/daily.csv) | One row per date, pool and model. `full` and `ablated` are daily MAEs, `_mse` denotes mean squared error and `_negative` counts clipped forecasts. |
| [summary.csv](data/summary.csv) | All 16 pool/year combinations including pooled views, 15 methods each |
| [intervals.csv](data/intervals.csv) | Pooled MAE contrasts, pointwise intervals, unadjusted and adjusted p-values for both block lengths |

The public release contains no instrument-level observations. Review [contribution guidance](CONTRIBUTING.md) before submitting changes.
