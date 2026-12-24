# Contributing

A small, reproducible check is welcome. Useful starting points include a failing synthetic input, a second implementation of the paired bootstrap, or a translation fix. Please keep individual securities, licensed inputs, model weights, credentials and personal details out of issues and commits.

## Test a change

```bash
python3 -m unittest discover -s tests
python3 web/build.py --check
```

Edit the files under `web/`, run `python3 web/build.py` and review `docs/index.html` in a browser. Check both languages, both comparisons, a partial year, the RMSE view, CSV export and a narrow screen. Test the optional research stack as described in [METHOD.md](METHOD.md#reproduction).

## Propose a model or a new study

Describe your hypothesis and the comparison you want to make before reporting the outcome. State the training budget, input features, split dates, seed policy and primary metric. A controlled addition should use identical held-out samples, fit the model twice and publish aggregate losses by date and pool. Changing the set of tests also changes the correction family. Keep new results separate from the frozen v0.1.0 tables.

Examples of useful questions include whether the results depend on learner seeds, whether dropping incomplete groups matters, and whether a genuinely new period changes the ranking. An independent replication that disagrees with the published results is valuable. Include the environment, smallest reproducible command and observed difference.
