# Volatility Benchmark

**[Forecast Arena](https://camus512.github.io/volatility-benchmark/arena.html)** · **[Open Forecast Lab](https://camus512.github.io/volatility-benchmark/lab.html)** · **[Explore the study](https://camus512.github.io/volatility-benchmark/)** · [中文说明](README.zh-CN.md) · [Method and limits](METHOD.md) · [Study v0.1.0](https://github.com/Camus512/volatility-benchmark/releases/download/v0.1.0/volatility-benchmark.html)

**Can you beat a 50% forecast?** Try three currency volatility questions in [historical replay](https://camus512.github.io/volatility-benchmark/arena.html#mode=practice), then join the free eight-round pilot. Your first public GitHub entry counts. Compare probabilities with the crowd and score against ECB observations. [Rules, dates and limitations](ARENA.md)

**How does your volatility forecast compare?** Build a forecast in your browser, bring your own CSV, or evaluate a new model on the original research splits. Forecast Lab files stay on your device. Arena entries are public only if you submit an issue.

| Start here | What you can do |
|---|---|
| [Try a 20-day forecast](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge&mix=0-100-0) | Move a slider, compare with the synthetic baseline and share the exact mix. |
| [Compare your own forecasts](https://camus512.github.io/volatility-benchmark/lab.html#track=private) | Score up to 20 candidate models and export MAE, RMSE and paired intervals. |
| [Test a research model](https://camus512.github.io/volatility-benchmark/lab.html#track=research) | Inspect a sixteenth model alongside the frozen study or [plug in your own](LAB.md#historical-extension). |

[Input formats and worked examples](LAB.md) · [Contribute a model](CONTRIBUTING.md) · [Original study results](#two-questions-two-answers)

## Does model disagreement help?

[![Adding disagreement reduced mean absolute error in 14 of 15 models. XGBoost gained 0.71 percent. RBF-Ridge lost 0.25 percent. Open the interactive chart.](docs/preview.png)](https://camus512.github.io/volatility-benchmark/)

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

Open `docs/index.html` offline to explore the results in English or Chinese. Run `python3 web/build.py --check` to verify the demo against the tables.

Code is released under the [MIT License](LICENSE). Published tables contain aggregate research results. Underlying market data, per-stock scores and model weights are excluded. Upstream providers retain their own terms.
