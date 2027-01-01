# Volatility Benchmark

**Is your model still working?** ExtraTrees beat linear regression on 401 of 656 forecast dates, but only 29 of the last 120. Check whether your model still beats its baseline and whether its advantage has changed.

[**Open the model check**](https://camus512.github.io/volatility-benchmark/#lang=en) · [Try a simulated fading factor](https://camus512.github.io/volatility-benchmark/?view=factor#lang=en) · [How it works](LAB.md#model-check) · [中文说明](README.zh-CN.md)

[![The rolling 120-date advantage of ExtraTrees over OLS turns negative](assets/review-en.png)](https://camus512.github.io/volatility-benchmark/#lang=en)

- Drag the date slider to replay the example, or open your own CSV locally. Export a review with the settings, dates, means and intervals. No model code, server or account required.
- **Forecasts** use `day,asset,actual,baseline,MyModel`. Provide one row per date and asset. Gain is baseline mean absolute error minus model mean absolute error. Positive means more accurate.
- **Ranking factors** use `day,rank_ic`. Set the sign in advance and supply one precomputed rank correlation between scores and forward returns per date. The factor demo is synthetic.

The default comparison uses two 120-date windows separated by 19 dates. In the historical example, recent error exceeded OLS by 0.868 daily basis points, while the earlier interval included zero. This flags recent underperformance. It cannot establish a reliable earlier advantage or permanent failure. These data were previously explored. Repeated checks and model selection can produce false alarms. Recheck on new outcomes.

## Should ten straight losses trigger an alarm?

[**How often does an alert follow a decline?**](https://camus512.github.io/volatility-benchmark/?study=precision#lang=en) · [Calculation](research/ALARMS.md#alert-costs)

Suppose 1% of monitoring periods contain a decline. In the default abrupt reversal simulation with lag-one correlation 0.5, tightening the 60-date mean's false alarm target from 5% to 1% saves about 380 false alerts per 10,000 periods but misses 24 more declines. The costs balance when a miss costs about 15.63 false alerts. Change both assumptions, compare four rules and export all three targets. These simulations cannot tell whether a specific live alarm is correct.

[**Compare six rules for a fading edge**](https://camus512.github.io/volatility-benchmark/?study=slow#lang=en) · [Design and results](research/SLOW.md)

With lag-one correlation 0.5 and a 5% whole-period target, the calibrated streak rule caught 8.15% of gradual declines by 126 checks. Standard CUSUM caught 15.46%. A smaller allowance caught 15.39% but raised fewer false alarms under a noise shock. Select **Same-data replay** to see when each rule would flag your series. Earlier flags need not be more accurate.

**When could you have known?** In the [replay](https://camus512.github.io/volatility-benchmark/?study=alarms#lang=en), choose **Use latest 252 dates** with the default settings. The first flagged forecast was April 28, 2026. Its result only arrived on **May 29**. Under the overlap proxy there was no flag. Actual false alarm rates are unknown.

The home page accepts an optional `known_day` column directly after `day` for forecasts and factors. Expand the model error line to see how each MAE changed. The report includes both changes and the outcome date when available. [File guide](LAB.md#model-check) · [Why we held back early warnings](research/DELAY.md)

[Compare rules and replay your series](https://camus512.github.io/volatility-benchmark/?study=alarms#lang=en) · [Protocol and replication](research/ALARMS.md) · [Simulation results](data/alarms.json)

With no change in mean performance, the chance of ten straight losses somewhere in 252 checks went from **1.6%** with independent noise to **41.4%** with lag-one correlation 0.5. We calibrated each of four rules for the probability of any false alarm across the whole episode.

At a 5% target in the prespecified reversal experiment, a 60-date mean detected 29.85% of changes within 60 dates versus 25.62% for CUSUM. By date 126, CUSUM missed fewer among paths with no early alert. The page lets you vary dependence and replay simulated thresholds on historical forecasts or local data. The real false alarm rate is unknown.

## Historical experiments and period review

[**Explore the historical example**](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=en&model=ExtraTrees&periods=1) · [**Test your own CSV locally**](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=en) · [Compare 15 models](https://camus512.github.io/volatility-benchmark/#lang=en&vs=ols&model=ExtraTrees) · [中文说明](README.zh-CN.md)

[![ExtraTrees had lower mean absolute error overall, but OLS had lower error in each of the last three complete 50-date periods.](assets/periods-en.png)](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=en&model=ExtraTrees&periods=1)

**What did the average hide?** ExtraTrees had lower error than ordinary least squares (OLS) on 401 of 656 forecast dates, reducing mean absolute error by 0.374 daily basis points overall. From 15 June to 24 August 2026, it fell behind on **42 of 50 dates**.

Try **Flagged only** in the example. The default rule highlights periods with at least 31 losses. Lower the threshold to 29 to see why the last complete period was missing. The 20-day targets overlap, so flags are prompts to investigate. They do not establish model failure. [How periods are scored](LAB.md#period-review)

## Test your own model

Open the [browser lab](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=en) and select **Sample CSV** or choose a local file. No installation or account required. Your file stays in your browser.

Use one row per stock and date, with realized volatility, a baseline forecast and up to 20 candidate forecasts. A minimal header is `day,asset,actual,baseline,MyModel`. We average errors across stocks within each date, then across dates. [File format and scoring](LAB.md#your-own-data)

## Reproduce the historical benchmark

The separate stock study forecasts volatility over the next 20 trading days. ExtraTrees beat a baseline that repeats the previous 20 days’ volatility on 455 of 656 forecast dates. Mean absolute error fell from 0.8904 to 0.7904 percentage points. The target windows overlap, so these dates are dependent.

**Does model disagreement still help if we score only once every 20 sessions?** In this historical test, adding disagreement reduced average error for 14 of 15 methods at every starting position. RBF-Ridge lost at all 20. Each schedule has disjoint targets, but the schedules share data.

[Explore the 20 starts](https://camus512.github.io/volatility-benchmark/?study=spacing#lang=en) · [Run in Colab](https://colab.research.google.com/github/Camus512/volatility-benchmark/blob/main/research/replicate.ipynb) · [View notebook](research/replicate.ipynb) · [Reproduce with Python](METHOD.md#forecast-spacing)

## Does model disagreement help?

Five LightGBM models give the same stock different scores. Can the **spread of those scores** help predict how volatile the stock will be over the next 20 trading days?

We tried 15 forecasting methods on **1,145,933 stock-day observations** across the CSI 300, 500 and 1000. Each method gets the same dates, stocks and features. We then remove just the disagreement signal and refit. That's **270 fits** across three pools and three expanding annual splits.

## Two questions, two answers

| Question | Pooled result | Try it |
|---|---|---|
| Does the extra feature help? | MAE fell for 14 of 15 models. XGBoost improved most, by 0.71%. | [Inspect XGBoost](https://camus512.github.io/volatility-benchmark/#model=XGBoost) |
| Does changing algorithms beat linear regression? | 8 of 14 had lower MAE than OLS. None cleared the adjusted 5% threshold for an improvement. | [Compare with OLS](https://camus512.github.io/volatility-benchmark/#vs=ols) |
| What if big misses matter more? | ExtraTrees had the lowest MAE. LinearSVR had the lowest RMSE. | [Switch to RMSE](https://camus512.github.io/volatility-benchmark/#metric=rmse&model=LinearSVR) |

OLS also benefits from the extra feature. Its MAE fell from **79.845 to 79.411** daily basis points. ExtraTrees reached **79.038**, a further 0.47% reduction. That gap is small relative to the uncertainty across dates and comparisons.

The 656 forecast dates run from January 2024 through **18 November 2026**. These years were explored previously. The results measure historical forecast error. They cannot establish a trading edge or future performance.

## Rebuild the leaderboard

Use Python 3.9+ from the repository root. The commands below need only the standard library and the included aggregate files.

```bash
git clone https://github.com/Camus512/volatility-benchmark.git
cd volatility-benchmark
python3 -m volbench
python3 -m volbench --pool csi500 --year 2025
python3 -m unittest discover -s tests
```

The first command after `cd` reads [29,520 daily pool/model summaries](data/daily.csv). It recomputes the table from those losses. *No D* is MAE after refitting without disagreement. A positive *D gain* means adding the feature reduced error.

## Bring your own forecasts

For multiple candidates use the [browser lab](LAB.md#your-own-data). The following CLI compares one candidate at a time.

Compare two sets of volatility predictions locally, in the same units. Try the [synthetic example](examples/pairs.csv) or supply your own CSV with one row per date and asset. Use the actual outcome for the forecast horizon and predictions made before that outcome.

```csv
day,asset,actual,baseline,candidate
2025-01-02,A,90,105,95
2025-01-02,B,140,120,128
2025-01-03,A,85,80,91
```

```bash
python3 -m volbench --demo
python3 -m volbench --csv examples/pairs.csv
python3 -m volbench --csv my_forecasts.csv --block 20
```

The tool weights assets equally within each date, then weights dates equally. Positive `gain` means the candidate reduced MAE. It rejects duplicate keys, invalid dates, incomplete pairs, negatives and nonfinite values. The CSV stays on your machine.

For one universe, `gain_ci95` uses 2,000 paired circular block resamples over sorted observed dates. Gaps are skipped. Fewer than two blocks gives `null`. The percentage gain is undefined when the reference error is zero. This single-comparison tool does not apply the study's year stratification or multiple-testing correction.

## Audit the study

- [Read the protocol](METHOD.md) for the target, model specifications, source data, sampling rules and caveats.
- [Browse the summaries](data/summary.csv), [paired tests](data/intervals.csv) and [training windows](data/windows.csv).
- [Verify the bootstrap or retrain](METHOD.md#reproduction) with the optional scientific stack. Full training requires locally obtained price data and model scores.
- [Contribute](CONTRIBUTING.md) a test or propose a controlled extension. Report how results change across dates and pools.

Open `docs/index.html` offline to explore the results in English or Chinese. Open **Explore all 15 methods** and choose a comparison, universe, year and metric. **Save chart** exports a standalone SVG with those selections. **Export CSV** gives the unrounded table. The interactive surface below the table groups consecutive forecast dates in fives, with a final single date. Its log height is smoothed for display. The readout averages full-model MAE equally across dates, pools and models within the selected group. Filters apply to the table and its exports, while the surface shows the full study.

In Forecast Lab, the short, baseline and long presets use 5/20/60-day weights of 60/30/10, 0/100/0 and 10/30/60 percent. In Arena, drag over a chart or use the arrow keys to inspect pre-event volatility. This does not change your probabilities.

Run `python3 web/build.py --check` to verify the demo against the tables.

Code is released under the [MIT License](LICENSE). Published tables contain aggregate research results. Underlying market data, per-stock scores and model weights are excluded. Upstream providers retain their own terms.

The pages embed the Latin variable edition of [Inter](https://github.com/rsms/inter) from `@fontsource-variable/inter` 5.2.5, under the [SIL Open Font License](web/fonts/OFL.txt). The font and its license travel with each offline HTML file.

<details>
<summary>More tools and studies</summary>

[![Two stocks return to 100. Compare their swings and see how 15 volatility forecasts perform on historical prices.](docs/preview.png)](https://camus512.github.io/volatility-benchmark/?view=learn#lang=en)

## Can a model beat a simple average?

We used ECB reference rates to forecast how closely two currencies would move together over the next 20 observations. Across three currency pairs, ridge regression beat each single lookback but lost to a simple average of the same three inputs.

[![Mean absolute error across 169 periods. Simple mean 0.2274, ridge 0.2325.](research/correlation.svg)](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=en)

[Change the baseline](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=en) · [Reproduce or use your data](research/CORRELATION.md) · [Download forecasts](data/correlation.csv)

That ordering held for all 20 starting offsets. The schedules share observations, so this is a sensitivity check on one historical sample.

## Try the tools

**[Forecast Arena](https://camus512.github.io/volatility-benchmark/arena.html)** · **[Open Forecast Lab](https://camus512.github.io/volatility-benchmark/lab.html)** · **[Explore the study](https://camus512.github.io/volatility-benchmark/)** · [中文说明](README.zh-CN.md) · [Method and limits](METHOD.md) · [Study v0.1.0](https://github.com/Camus512/volatility-benchmark/releases/download/v0.1.0/volatility-benchmark.html)

**How does your volatility forecast compare?** Build a forecast in your browser, bring your own CSV, or evaluate a new model on the original research splits. Forecast Lab files stay on your device. Arena entries are public only if you submit an issue.

| Start here | What you can do |
|---|---|
| [Portfolio Lab](https://camus512.github.io/volatility-benchmark/lab.html?view=mix#lang=en) | Change correlation, find the highest Sharpe ratio and test frozen weights against a 50/50 split. Use simulated returns or load a CSV locally. |
| [Try a 20-day forecast](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge&mix=0-100-0) | Move a slider, compare with the synthetic baseline and share the exact mix. |
| [Compare your own forecasts](https://camus512.github.io/volatility-benchmark/lab.html#track=private) | Score up to 20 candidate models and export MAE, RMSE and paired intervals. |
| [Test a research model](https://camus512.github.io/volatility-benchmark/lab.html#track=research) | Inspect a sixteenth model alongside the frozen study or [plug in your own](LAB.md#historical-extension). |

[Input formats and worked examples](LAB.md) · [Contribute a model](CONTRIBUTING.md) · [Original study results](#two-questions-two-answers)

**Can you beat a 50% forecast?** Try three currency volatility questions in [historical replay](https://camus512.github.io/volatility-benchmark/arena.html#mode=practice), then join the free eight-round pilot. Your first public GitHub entry counts. Compare probabilities with the crowd and score against ECB observations. [Rules, dates and limitations](ARENA.md)

## One stock at a time

**[Track a watchlist](https://camus512.github.io/volatility-benchmark/risk.html?view=watch#lang=en)** · Compare up to eight stocks with their own past year. Check the change since five sessions ago or save estimates in this browser to score them after 20 sessions. The watchlist fetches selected symbols from [Pubmarks](https://github.com/Pubmarks/datasets) on open, selection and refresh. Delayed data, no background alerts.

**[Check a stock](https://camus512.github.io/volatility-benchmark/risk.html)** · [Replay NVDA on 31 May 2024](https://camus512.github.io/volatility-benchmark/risk.html?stock=NVDA&asof=2024-05-31#lang=en) · [Test your own predictions](#one-stock-at-a-time)

Compare recent volatility with the prior year, reveal the next 20 sessions and see whether a method chosen on earlier dates still beat the simple baseline later.

**Two stocks start at 100 and finish at 100. Which swung more along the way?** [Try two quick questions](https://camus512.github.io/volatility-benchmark/#lang=en) and see how a forecast is scored. The example uses fictional prices. The ranking just below it compares 15 forecasting methods on historical stock data.

1. Choose a US listing to fetch a delayed daily CSV directly from [Pubmarks](https://github.com/Pubmarks/datasets), or open one local price file with `date,close` (321–20,000 daily rows, ISO dates, up to 6 MiB). An `adj_close` column takes priority. Private inputs stay in the tab. The public replay URL records the ticker and date.
2. Use **Back 20** or pick a date. Each forecast uses prices through that close. Reveal the population standard deviation of the **next** 20 simple daily returns, in percent. This measure gives no direction. The level percentile compares the prior 20-day volatility against the 252 earlier rolling windows, counting ties as half.
3. Open **Test your model**. Download `day,vol5,vol20,vol60`, then import `day,prediction` for exactly those dates. Use 2 for 2%. Never use future rows. The next row's `vol20` equals the preceding target. Dates are checked, but the tool cannot audit external models or detect ticker mismatches. Export paired outcomes and predictions to [Forecast Lab](https://camus512.github.io/volatility-benchmark/lab.html#track=private). Each date in that export represents one 20-session test period.

The [close-only engine](web/risk-core.js) runs a separate experiment from the published Chinese equity benchmark. The baseline carries forward the trailing 20-session standard deviation. Its 15 methods include trailing 5/10/20/40/60-session estimates, three zero-mean exponential estimates over 60 returns (decay 0.90/0.94/0.97), three blends of 5/20/60 (60/30/10, 20/50/30, 10/30/60 percent), the mean and median of three consecutive 20-session estimates, five nearest neighbours and ridge regression. Both learned methods standardise the three features using up to 60 completed training windows per origin. Ridge uses penalty 1 with a free intercept. The headline is the median of the 15 forecasts. Their range measures disagreement.

Score up to 60 completed non-overlapping targets counting backwards from the replay date. With at least 12, choose the lowest mean absolute error in the first half (round down, prefer the baseline on ties), then compare that fixed method with the baseline in the second. Model fitting still advances with time. This historical check cannot guarantee future performance. Public closes are used as supplied. Revisions, missing sessions, splits and dividends may affect the results. Use a consistent adjusted series for your own research. Run `node --test tests/risk.cjs` to check the engine.

</details>
