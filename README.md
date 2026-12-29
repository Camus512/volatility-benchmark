# Volatility Benchmark

**Does one volatility model beat your baseline on unseen data?** Compare forecasts for the same assets and dates. See how much the error changed and whether the evidence supports an improvement.

[**Test a model in your browser →**](https://camus512.github.io/volatility-benchmark/#lang=en) · [中文说明](README.zh-CN.md)

[![A model cut mean absolute error by 2.33% in the synthetic sample. Both 95% intervals include zero.](docs/check-preview.png)](https://camus512.github.io/volatility-benchmark/#lang=en)

The example model was closer on **91 of 160 dates**. Its mean absolute error fell by **2.33%**, but both intervals include zero. The sample does not establish a reliable advantage.

## Run your own check

1. Choose a model and a baseline before you inspect the test outcomes. Use forecasts from the same cutoff, horizon and units. Hold out the dates used here from training and tuning.
2. Select **Download sample CSV** to get the format. Replace the synthetic rows with one row per date and asset. Rename the final column for your model.
3. Select **Choose forecast CSV**. Review the result and download a plain-text report. The page processes your file in memory. For offline use, open a downloaded copy of [index.html](docs/index.html).

```csv
day,asset,actual,baseline,MyModel
2025-01-02,A,90,105,95
2025-01-02,B,140,120,128
```

## What supports a lower-error result?

We average absolute errors over assets within each date, then weight dates equally. Positive differences (baseline minus model) favor the model. The check uses 2,000 paired circular block resamples at each of two lengths, 20 and 40 observed dates. It needs **80 distinct dates** to compute both intervals.

The result supports lower error only when the model has lower mean error and both 95% intervals lie strictly above zero. The two intervals use the same data. They check sensitivity to block length. Short series, long dependence or repeated model selection can make the evidence misleading. The tool cannot verify forecast timing or establish trading profits.

If both intervals favor the model, the page asks how you used the test outcomes. An unconfirmed sample stays unverified. Results used in development are marked exploratory. A held-out declaration is self-reported and goes into the downloaded report. It never changes the scores.

[Scoring code](web/engine.js) · [Decision rules](web/verdict.js) · [Historical research](STUDY.md) · [MIT license](LICENSE)
