# Forecast Lab

**[Run in your browser](https://camus512.github.io/volatility-benchmark/lab.html)** · [中文入口](https://camus512.github.io/volatility-benchmark/lab.html#lang=zh) · [Published study](METHOD.md)

Use the [standalone HTML](docs/lab.html) locally or open the site. No account or Python installation is needed to score predictions in a browser. Download the file and open it offline for sensitive work. The page reads CSVs in memory, makes no network requests while scoring, and uses no persistent storage. Switching tracks clears the current file. Reports include model names and aggregate statistics. Review names before sharing.

| Track | Input | Comparison |
|---|---|---|
| [Synthetic challenge](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge) | Sliders or forecasts for 640 simulated rows | Fixed synthetic future volatility and trailing 20-day baseline |
| [Your own data](https://camus512.github.io/volatility-benchmark/lab.html#track=private) | Paired predictions and outcomes for your own sample | A baseline you specify on those exact rows |
| [Research benchmark](https://camus512.github.io/volatility-benchmark/lab.html#track=research) | Daily aggregates from a local replication | 15 published methods on the original three CSI pools |

These tracks have different targets or samples. Each has its own ranking. Loading a file never changes the public results.

## Synthetic challenge

Try [100% on the 20-day window](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge&mix=0-100-0). The forecast should tie the baseline. Add weight to the 5-day window and watch how the errors change. A short window responds quickly to a shock. It also estimates volatility from fewer observations.

**Run a custom forecast**

1. Choose **Features CSV**. Each row has a synthetic date, an artificial series ID and the trailing 5-, 20- and 60-day population standard deviations in daily basis points.
2. Use the included [Python example](examples/forecast.py) from the repository root. Edit `METHODS` to add a function of the available features. Any tool that writes the same CSV format works.
3. Import the resulting `predictions.csv` under **Synthetic challenge**. Keep each `day,asset` key exactly once. Rows may be reordered. Each following column represents one method. The browser supplies the outcomes and baseline.

```bash
python3 examples/forecast.py features.csv predictions.csv
```

The synthetic generator uses a fixed random seed, a common persistent volatility state and series-specific innovations. Dates are consecutive labels, including weekends. Returns are simulated directly in bp. At time t the input windows end at t. The target is the population standard deviation of returns t+1 through t+20. Values are rounded to six decimals. The 160 evaluation windows for each of four series overlap. The generator and outcomes are public. Using future feature rows, hardcoding targets or repeatedly selecting the winner can give misleading results.

**Share a reproducible forecast.** Copy the mix link to share the three weights. The link contains the track, language and weights only. To propose an additional reference method, choose **Recipe** and follow [the contribution guide](CONTRIBUTING.md). The registry accepts declarative integer weights. The lab recomputes all scores from the same simulation.

## Model check

The [homepage](https://camus512.github.io/volatility-benchmark/) asks whether recent performance beats a reference and how much it has changed. Open **CSV formats & examples** to download simulated input for either mode. The review runs in memory, without storing or sending the file. The browser cannot verify out-of-sample provenance. Record each forecast before seeing the outcome and supply only completed outcomes, as in a [time-ordered evaluation](https://otexts.com/fpp3/tscv.html).

- For forecasts, use the format [below](#your-own-data). Each daily score is the mean absolute error of the baseline minus that of the model, averaging over the same assets. The built-in study first averages within each of three stock pools and then equally over pools. The default comparison is ExtraTrees against OLS, in daily basis points. The ranking farther down the page has independent controls.
- For factors, use `day,rank_ic` with one ISO date and one finite value in [−1, 1] per row. Compute each cross-sectional Spearman correlation against forward returns externally. Set the sign, universe, holding period and return alignment in advance. A positive value means higher ranks go with higher subsequent return ranks. Zero is the reference. The synthetic demonstration illustrates a sign change.
- On the home page, optionally insert `known_day` immediately after `day` in either format. Use the first date the full cross-section can actually be scored, e.g. `day,known_day,rank_ic` then `2026-04-28,2026-05-29,-0.04`. Use the same ISO date for every asset on one forecast day, on or after that day, and nondecreasing across sorted forecast dates. Replays label the first flagged forecast and its availability separately. Supply only realized outcomes. Without this field the app cannot date a local alert. The lab and CLI retain their existing formats.
- Choose a window length W and a block length B before reviewing the data. At each endpoint the chart shows the mean of the latest W available dates. Each date has equal weight. No missing dates are filled. The first negative date of the current run describes a trailing average, not the date of a structural break. A 20-day forecast cannot be scored until 20 trading days after its origin.
- The recent window ends at the selected forecast date. Skip B − 1 dates before it to reduce overlap, then take the preceding W dates. With W = 120 and B = 20 the two windows need 259 observations. The recent estimate is available after 120. The difference is recent minus earlier, so a decline can coexist with a positive edge.
- Inside each window draw 3,000 resamples of consecutive B-date blocks, with uniform circular starts, truncating the final block to W total dates. Use separate deterministic random streams. For each replicate subtract the earlier mean from the recent mean. Estimate each 95% interval from the 2.5th and 97.5th percentiles of its own draws. A window with fewer than six full blocks or negligible resampling variation gets no interval. This minimum is a display rule, not a guarantee of coverage. See the [circular block bootstrap description](https://arch.readthedocs.io/en/latest/bootstrap/timeseries-bootstraps.html).
- Compare each interval with zero. An interval touching zero leaves the direction unclear. Block length should reflect horizon overlap and persistence. The approximation assumes sufficient stability within windows and weak dependence between them. Asset composition, volatility regimes and retraining can all change observed losses. A longer block can change the conclusion. Pointwise intervals do not control false alarms over repeated checks, parameter searches or model selection. This is a retrospective review, not a live alarm or a profitability test.

The CSV report uses unrounded means. The three rows are earlier, recent and change. For Rank IC, counts refer to positive, negative and zero dates. Missing intervals are blank. The date in the filename is the last scored forecast origin. The last three fields record when its outcome was known and both MAEs or their changes, when available. Change in edge equals the change in baseline MAE minus the change in model MAE. Both can get worse together. This decomposition does not identify a cause. Re-run with additional realized outcomes for the next review.

## Your own data

The page opens with a labeled synthetic example. Choose **Load sample** to restore it or select your own UTF-8 CSV. Use the exact first four headers shown here.

```csv
day,asset,actual,baseline,ModelA,ModelB
2025-01-02,A,90,105,95,101
2025-01-02,B,140,120,128,134
2025-01-03,A,85,80,91,89
```

Give every method the same forecast horizon, units, cutoff time and eligible assets. Use nonnegative finite outcomes and forecasts. Each date must be an ISO YYYY-MM-DD date. Each asset must have a nonempty identifier. Duplicate date and asset pairs, missing cells and invalid numbers fail validation. The page cannot detect observations missing from all columns, establish what the model knew at prediction time or rule out selective reporting.

The two CSV tracks allow 1–20 candidate columns. Start a model name with an ASCII letter, then use letters, digits, periods, hyphens or underscores. Names have a 32-character limit and must be unique ignoring case. The parser limits input to 6 MiB, 150,000 observations and 15,000 distinct dates. Reserve `V20` for the synthetic benchmark.

## How often did a model help?

In the CSV and practice views, select a candidate in MAE mode. A win means a smaller average absolute error than the baseline on that date. A loss means a larger error. Ties count toward the total number of dates. Mean margins report the magnitude of each change in the input units, separately for wins and losses. An absent group has no mean. The CSV and JSON exports include these summaries even when sorting by RMSE.

For example, beating the baseline by 4 units on one day and missing by 1 on two others, with one tie, gives a mean improvement of (4 − 1 − 1) / 4 = 0.5 units. A minority of winning dates can still reduce average error. These counts describe the sample and do not test statistical significance.

## Period review

Select a candidate under MAE, then follow the last-period link below its win count. [Open the example over 656 historical dates](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=en&model=ExtraTrees&periods=1). The private CSV and practice tracks use equal stock weights within each date. The historical track averages the three pool MAEs equally per date and compares against OLS. The historical example extension is separate from the 15 original models.

1. Sort the observed dates and start at the earliest. Split them into consecutive groups without overlap. Missing dates are skipped. Each loss is one date when the candidate's MAE exceeds the reference's. Ties use a slot and count as neither a win nor a loss.
2. Review a complete group if its loss count meets or exceeds the threshold. The default is 31 losses in 50 dates. Changing the length scales the threshold to approximately the same fraction. Both controls are independent of the bootstrap block length. The last incomplete group is shown without a decision.
3. Check loss frequency against the size of the errors. A group can lose often but still improve average MAE. The bar shows losses relative to the chosen group length. The tick marks the threshold. **Flagged only** filters the display. **All periods CSV** always exports the selected model's full chronological list, the rule, date bounds, win/loss/tie counts, mean MAE gain (reference minus candidate), and status (review, ok, partial). It contains no asset identifiers or individual forecasts.

These are descriptive checks. A flag can reflect a change in coverage, a different market regime or chance. The 20-day forecast targets can overlap even across group boundaries. Moving the first observation or changing thresholds after inspecting the results can change which periods stand out. There is no calibrated false alarm rate. Recheck flagged dates with stable coverage and a rule fixed before testing on fresh data.

## Reading scores

MAE is the mean absolute error. RMSE takes the square root **after** averaging squared errors. Each date gets equal weight after averaging across its assets. Gain is reference MAE minus candidate MAE. Relative gain divides this difference by reference MAE. A positive gain is favorable. When the reference MAE is zero, the percentage is undefined.

Choose MAE or RMSE to sort. The rightmost column always reports relative MAE reduction. Select a row to see the paired difference. CSV and JSON exports contain aggregate scores only. The JSON records the protocol, source, units and inference settings.

For the first two tracks, the browser uses 2,000 paired circular resamples of sorted observed dates with block length 20 or 40. The first date can follow the last, and the final block is truncated to match the original sample length. Each method uses the same draws. The interval is the 2.5th to 97.5th percentile of the average MAE reduction. At least two blocks are needed. These pointwise intervals have no multiple-testing correction. Dates with gaps remain adjacent and draws may cross year boundaries. The browser and the Python `volbench` tool use different random generators, so interval endpoints may differ.

## Historical extension

For a quick demonstration, choose **Load example** in the research track. The additional estimator uses the weighted training mean in each fold. Its pooled MAE is **97.761 daily bp**, compared with **79.411** for OLS. Inspect [the aggregate file](examples/weighted-mean.csv) and the [adapter](research/extension.py).

To run your own estimator, prepare the original nine folds following [the reproduction guide](METHOD.md#reproduction). Market data and per-asset predictions are external inputs. The adapter requires the original file digests. Library, data or platform differences can change them. Use the private track for results on other samples.

```bash
python research/extension.py private/experiment/folds new.csv
```

The script also exposes a Python API. Run this example from the repository root using the research dependencies.

```python
from pathlib import Path
from research.extension import evaluate
from sklearn.linear_model import LinearRegression

def replicate_ols(X, y, weights, test_X, seed):
    fit = LinearRegression().fit(X, y, sample_weight=weights)
    return fit.predict(test_X)

evaluate("LinearCheck", replicate_ols,
         Path("private/experiment/folds"), Path("linear-check.csv"))
```

The callback gets fresh arrays and the fixed seed for each fit. The supplied training response is daily bp divided by 100. Return one finite forecast per test row on that scale. The adapter converts to bp and floors negative forecasts at zero. It runs once with all inputs and once with the standardized disagreement column zeroed for each pool and year. Keep state and feature engineering inside each fit. Never inspect the test response or use later test rows to transform earlier ones. The callback runs locally with normal Python permissions, so only run trusted code.

Load the resulting file in **Research benchmark**. The adapter checks nine file digests and aligns each daily aggregate with the published counts and naive errors. The browser checks all 1,968 pool-date keys, counts, matched naive losses and basic metric constraints. These tests cannot authenticate a submitted file, verify authorship or rule out leakage. Comparisons remain descriptive. A new model changes the testing family, so it does not inherit p-values from the original study.

## Development

```bash
python3 web/build.py
python3 web/build.py --check
python3 -m unittest discover -s tests
node --test tests/lab.cjs
```

Node 18+ is needed only for the browser scoring unit tests. The build uses Python's standard library and produces standalone pages. Code uses the [MIT License](LICENSE).
