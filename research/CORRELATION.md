# Can ridge regression beat a simple average?

[Explore the forecasts](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=en) · [中文交互实验](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=zh) · [Forecasts](../data/correlation.csv) · [All 20 start offsets](../data/correlation_starts.csv)

We forecast the correlation of daily changes in two currencies over the next 20 published reference dates. A short lookback can respond quickly. A long one can smooth out noise. Does it help to learn how much weight to give each?

## Results

| Forecast | Input | Mean absolute error |
| --- | --- | ---: |
| A | Previous 20 returns | 0.27820 |
| B | Previous 252 returns | 0.24763 |
| C | Previous 2,520 returns | 0.24750 |
| M | (A + B + C) / 3 | **0.22736** |
| D | Ridge regression on A, B and C | 0.23250 |

Across the three pairs, D improved on each single lookback. Its error was 2.26% higher than M's. D beat M in 78 of the 169 periods after averaging absolute errors across pairs. To see how pooling can hide differences, [select USD and GBP](https://camus512.github.io/volatility-benchmark/lab.html?view=corr&pair=USD-GBP&base=B#lang=en). On that pair B alone outperformed D.

### Can fewer wins still mean lower error?

[Replay the first 24 periods](https://camus512.github.io/volatility-benchmark/lab.html?view=corr&through=2014-08-15#lang=en). We found this example after inspecting the history. At each date, take the mean absolute error across the three pairs for M and D. Subtract D's error from M's. The positive differences total 0.4743 over 11 dates and the negative differences total −0.4436 over 13 dates. The sum divided by 24 gives D an average advantage of about 0.00128.

Use **Full history** to see the result reverse. The date slider changes only the replay and running totals. The top cards always use the full sample. Choose evaluation dates before inspecting scores when comparing methods for deployment.

## Reproduce in Python

From the repository root, use Python 3.9 or later. The script uses only the standard library. Download the [original ECB data](https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP.EUR.SP00.A?startPeriod=1999-01-04&endPeriod=2025-12-31&format=csvdata) as `ecb.csv` or use the first command below.

```sh
curl -fL 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP.EUR.SP00.A?startPeriod=1999-01-04&endPeriod=2025-12-31&format=csvdata' -o ecb.csv
python3 research/correlation.py ecb.csv -o forecasts.csv
python3 research/correlation.py ecb.csv --sweep -o starts.csv
diff -u data/correlation.csv forecasts.csv
diff -u data/correlation_starts.csv starts.csv
```

Expect 507 forecast rows and 20 offset summaries. Values are rounded to eight decimals on export. Investigate changes in the source data, dates and rounding if a comparison differs. The browser derives M from the displayed dataset, so the final decimal can differ from a calculation on unrounded prices.

For your own data use `python3 research/correlation.py prices.csv --custom -o forecasts.csv`. Supply `date,left,right` with strictly increasing YYYY-MM-DD dates and two positive price series on a common calendar. At least 3,541 prices are needed for one score, or 3,560 for a full sweep. Windows with zero variance have undefined correlations and stop evaluation. No file is uploaded.

## Forecast timeline

1. Align USD, GBP and JPY quoted as units per euro. For each quote compute today's rate divided by the previous rate, minus one. Pair USD with GBP, USD with JPY, and GBP with JPY. These are correlations between two EUR-based return series.
2. Start at price index 2,520, counting the first price as index zero. At each origin `t` calculate A, B and C from windows ending at `t`. The target is the Pearson correlation of the 20 returns from `t + 1` through `t + 20`. Advance by 20 observations.
3. For each pair separately, wait for 50 completed targets. At the next origin, fit D on all earlier rows. At each later origin, refit with every target that has matured. Use training means and population standard deviations to scale features, with unit scale for a constant column. Fit an unpenalized intercept and minimize the sum of squared residuals plus the sum of squared slopes. Clip D to [−1, 1]. Its slopes can be negative and need not sum to one.
4. Score every method at the same origins. Compute M before taking absolute errors. Average each method's absolute error across the three pairs, then across dates. Errors are in correlation units. The first forecast was made on 26 September 2012 and the last target ended on 11 December 2025.
5. To change only the schedule, use `--offset 1` through `--offset 19`. Each run shifts the first origin by that many observations and rebuilds the training history. The last incomplete period is discarded. Each schedule has 168 or 169 complete periods per pair.

D beat A, B and C individually but lost to M on all 20 pooled schedules. These schedules reuse the same history. The pairs share an EUR denominator and observation dates. This exploratory comparison offers no significance test, universal ranking or evidence of trading profitability. It cannot isolate why D trailed M. Ridge fits squared errors while the primary evaluation uses absolute errors.

## A test worth contributing

Try a forecast that combines D and M. Pick the mixing rule before scoring. Use only completed periods if you estimate a parameter. Report the same dates, per-pair results and the full offset sweep, including unfavorable outcomes. [Open a reproducible issue](https://github.com/Camus512/volatility-benchmark/issues/new) with your method and aggregate results. Keep private price files off GitHub.

## Source

[European Central Bank euro reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html), 4 January 1999 through 31 December 2025. ECB series `EXR.D.{USD,GBP,JPY}.EUR.SP00.A` contain 6,913 published observations per currency. We excluded empty holiday rows and calculated the returns, correlations, forecasts and errors. The ECB provides the reference rates for information and has no affiliation with this project. [ECB reuse terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html).
