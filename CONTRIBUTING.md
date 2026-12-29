# Contributing

A small, reproducible check is welcome. Useful starting points include a failing synthetic input, a second implementation of the paired bootstrap, or a translation fix. Please keep individual securities, licensed inputs, model weights, credentials and personal details out of issues and commits.

## Add a forecast to the shared challenge

[Adjust a mix in the lab](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge) and download **Recipe**. Append the object to [examples/recipes.json](examples/recipes.json) in your fork. The three weights correspond to trailing 5-, 20- and 60-day volatility. Use a unique short model name and three nonnegative integer percentages summing to 100. Duplicate recipes, the 20-day baseline, executable code and extra fields such as claimed scores are rejected.

Explain the hypothesis in a pull request and disclose any trials on the public simulation. Include the source JSON and regenerated page. The website recomputes the entries locally when opened. A recipe appears in the shared list only after review and merge. For a different model family use the [prediction file interface](LAB.md#synthetic-challenge) or propose a separate research extension.

For historical comparisons, describe the estimator, feature availability and configuration. Use the [adapter](LAB.md#historical-extension) on matching folds. Provide code, run instructions and aggregate comparisons. Do not attach folds, prices, raw model files, asset-level forecasts or credentials. Results need independent review before inclusion.

## Test a change

```bash
python3 web/build.py
python3 -m unittest discover -s tests
python3 web/build.py --check
node --test tests/*.cjs
```

Edit the files under `web/`, run `python3 web/build.py` and review `docs/index.html` in a browser. Check both languages, narrow screens, a sample CSV round-trip, an invalid file and the exported report. For changes to the historical study, check both comparisons, a partial year and the RMSE view in `docs/study.html`. Test the optional research stack as described in [METHOD.md](METHOD.md#reproduction).

## Propose a model or a new study

Describe your hypothesis and the comparison you want to make before reporting the outcome. State the training budget, input features, split dates, seed policy and primary metric. A controlled addition should use identical held-out samples, fit the model twice and publish aggregate losses by date and pool. Changing the set of tests also changes the correction family. Keep new results separate from the frozen v0.1.0 tables.

Examples of useful questions include whether the results depend on learner seeds, whether dropping incomplete groups matters, and whether a genuinely new period changes the ranking. An independent replication that disagrees with the published results is valuable. Include the environment, smallest reproducible command and observed difference.
