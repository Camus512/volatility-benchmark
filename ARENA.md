# Forecast Arena · FX1 rules

[Enter a public round](https://camus512.github.io/volatility-benchmark/arena.html) · [Practice privately](https://camus512.github.io/volatility-benchmark/arena.html#mode=practice) · [中文界面](https://camus512.github.io/volatility-benchmark/arena.html#lang=zh)

A free probability tournament with three questions per round. There are no deposits, orders, payouts, prizes or tokens. A forecast is a probability, and the crowd value is the arithmetic mean of accepted forecasts. A dash means there are no valid forecasts or the feed is unavailable. The page distinguishes those states.

## Questions fixed before the first observation

Each question asks whether the population standard deviation of the next 20 simple daily returns exceeds the specified threshold. Each currency is quoted per euro. The thresholds are pilot design choices informed by the pre-season period and are held constant for all eight rounds.

| Order | Series | Yes when daily volatility exceeds |
|---|---|---:|
| 1 | EUR/USD | 30 bp |
| 2 | EUR/JPY | 40 bp |
| 3 | EUR/GBP | 16 bp |

We use the [European Central Bank reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html). For each currency, divide each rate by the preceding rate, subtract one, take the population standard deviation of the 20 returns and multiply by 10,000. Round to six decimals using JavaScript `toFixed(6)`. A tie is No. One daily basis point is 0.01 percentage points.

## Season calendar

All cutoffs below are at 00:00 UTC or 08:00 in Hong Kong and Beijing. R01 opens on 25 December 2026 at 00:00 UTC. Subsequent rounds open at the preceding cutoff. Each window begins on its cutoff date. It contains exactly 21 scheduled Monday-to-Friday observations, first and last included.

| Round | Cutoff and first rate | Last rate | Earliest score |
|---|---|---|---|
| 01 | 2027-01-04 | 2027-02-01 | 2027-02-02 |
| 02 | 2027-01-11 | 2027-02-08 | 2027-02-09 |
| 03 | 2027-01-18 | 2027-02-15 | 2027-02-16 |
| 04 | 2027-01-25 | 2027-02-22 | 2027-02-23 |
| 05 | 2027-02-01 | 2027-03-01 | 2027-03-02 |
| 06 | 2027-02-08 | 2027-03-08 | 2027-03-09 |
| 07 | 2027-02-15 | 2027-03-15 | 2027-03-16 |
| 08 | 2027-02-22 | 2027-03-22 | 2027-03-23 |

The [outcome feed](https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP.EUR.SP00.A?startPeriod=2027-01-04&endPeriod=2027-03-22&format=csvdata) may have no observations before the season. After the earliest score time, the browser calculates outcomes on load or refresh. All 63 scheduled rates must be positive, available and marked with status A. Missing observations keep the round pending. The program does not shift dates, fill gaps or silently substitute providers. A source revision may change a provisional score.

## Public entry

1. Set three integer percentages from 0 through 100. Review the round and probabilities.
2. Open the prefilled GitHub draft. **Only submit if you want your GitHub account, probabilities and timestamp to be public.** GitHub sign-in is required to submit. The arena never requests a token. The [GitHub issue form](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue) requires your confirmation.
3. Leave the generated title unchanged. A valid example is `VBFX1 R01 70 40 55`. In order, the numbers are probabilities of Yes for USD, JPY and GBP. Use single spaces, no percent signs and no leading zeroes on percentages. The issue body is ignored.
4. Return to the round and refresh. Check the public receipt linked to your issue number. GitHub can take time to reflect a new issue.

The [first valid issue](https://docs.github.com/en/rest/issues/issues) for each numeric account ID and round counts. Creation must fall inside the entry period, including its start and excluding its cutoff. The lower issue number breaks timestamp ties. The device clock controls the display. GitHub's creation time controls eligibility. Only `User` accounts count. Pull requests and detected transfers are excluded. Both open and closed issues are eligible.

The page walks visible [rename events](https://docs.github.com/en/rest/using-the-rest-api/issue-event-types#renamed) backwards to recover the original title. A later edit cannot be relied on to change an entry. Inconsistent history withholds the board. This is a provisional public ledger. Deletion, moderation, multiple accounts, unavailable event history or caching can affect the visible set. GitHub is not an immutable archive. Do not use the pilot to award anything of value.

The static site reads public GitHub Issues and events on demand. Each feed is limited to six 100-item pages. Extra pages, failed API requests or duplicate page IDs withhold the corresponding results. [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) apply. The site does not run a background settlement service.

## Scoring

For a forecast `p` between 0 and 1 and an outcome `y` of 0 or 1, Brier loss is `(p − y)²`. The season score is the arithmetic mean over all resolved questions. Lower is better. Missing predictions receive a probability of 0.50 and loss of 0.25. Accounts must have at least one resolved entry to appear. Equal scores are ordered by greater coverage, then account name. An individual round's crowd score uses the mean probability per question before applying the same loss function.

The weekly windows overlap, currencies share a common reference and participants can see previous forecasts. The scores are descriptive. They do not establish independent skill, investment returns or a tradable price.

## Historical replay and reproducibility

The charts show **our calculations** from [ECB EXR series](https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP.EUR.SP00.A?startPeriod=2026-08-03&endPeriod=2026-12-24&format=csvdata) over 104 weekdays from 3 August to 24 December 2026. They contain [84 trailing volatility readings per pair](data/fx-history.json). The historical frequency counts the share strictly above each threshold. It stays fixed during the public season. The chart is not a live price feed. Source credit and transformation follow the [ECB reuse conditions](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html). The ECB is not affiliated with this project.

Each practice round shows history through the starting observation and hides the following 20 observations until the user asks for a score. Outcomes are bundled in the source and can be inspected. No replay entry is submitted. Open the [direct practice link](https://camus512.github.io/volatility-benchmark/arena.html#mode=practice) to skip fetching public forecasts.

Download the linked EXR CSV, save it as `rates.csv` outside this repository and run the following from the project root.

```bash
python3 research/fx_history.py ../rates.csv > ../recomputed.json
diff data/fx-history.json ../recomputed.json
python3 web/build.py --check
node --test tests/arena.cjs
```

## 中文说明

每轮为欧元兑美元、日元和英镑分别填写一个概率，预测未来 20 个观测日的日波动率是否严格超过 30、40 和 16 个基点。每周一北京时间 08:00 截止，首轮为 2027 年 1 月 4 日，最早 2 月 2 日出分。上表列出全部八轮日期。

点击“打开 GitHub 草稿”后，还需要本人确认创建公开 Issue 才算提交。按创建时间和原始标题判定，每个账号每轮取第一条合规记录，修改标题不能更新预测。无需支付费用，也没有奖金、交易或代币。

网站打开或刷新时读取公开记录，到期后根据欧洲央行参考汇率计算结果。每轮必须有三组完整的 21 个观测值，数据缺失时等待。未答按 50% 计，平均 Brier 误差越小越好。公开记录和数据可能被修订或删除，排名为暂定结果。历史练习只在本机计分。
