# Volatility Benchmark · 我的模型最近还有效吗？

**ExtraTrees 在 656 个预测日里有 401 天赢过线性回归，最近 120 天却只赢了 29 天。** 这个工具让你检查两个问题。模型最近还比基准准吗？即使还在领先，优势有没有缩小？

[**打开模型复查**](https://camus512.github.io/volatility-benchmark/#lang=zh) · [试试模拟因子衰减](https://camus512.github.io/volatility-benchmark/?view=factor#lang=zh) · [计算方法](LAB.md#model-check) · [English](README.md)

[![ExtraTrees 对 OLS 的 120 日滚动误差改善从正转负](assets/review-zh.png)](https://camus512.github.io/volatility-benchmark/#lang=zh)

- 拖动时间轴回看历史，或导入自己的 CSV。文件在本机处理，不需要模型代码和参数。导出报告可记录本次窗口、日期、均值与区间。
- **预测模型**用 `day,asset,actual,baseline,MyModel`。每个日期、每个资产一行，误差改善为基准的平均绝对误差减去模型的平均绝对误差。正值表示更准。
- **排序因子**用 `day,rank_ic`。先固定因子方向，再按天计算因子排名与未来收益排名的相关系数。页面只读取已算好的系数。示例为模拟数据。

默认比较最近 120 个预测日和前期 120 个预测日，中间留出 19 个日期。以历史例子为例，近期平均误差比基准高 0.868 日基点，前期优势的区间却包含零。我们看到了近期落后，无法据此断言先前有可靠优势或现在永久失效。样本曾用于探索，频繁查看或挑选模型会增加误报。请在未参与选模的新数据上复查。

## 连输 10 天就该报警吗？

[**算算每次报警有多大把握**](https://camus512.github.io/volatility-benchmark/?study=precision#lang=zh) · [计算方法](research/ALARMS.md#alert-costs)

假设每 100 个监测期里有 1 个发生退步。默认模拟采用相邻相关 0.5、优势突然反转和 60 日均值规则。把误报目标从 5% 收紧到 1%，每一万期预计少 380 次误报，多漏掉 24 次退步。一次漏报的成本约等于 15.63 次误报时，两档成本相同。换成你的假设后，可以比较四种方法并下载三档门槛的结果。这里的比例来自模拟，无法据此判断某条真实预警是否正确。

[**六种预警方法对比**](https://camus512.github.io/volatility-benchmark/?study=slow#lang=zh) · [查看实验设计和结果](research/SLOW.md)

如果平均优势花 60 日逐渐消失，预警能发现吗？在相邻相关为 0.5、整段误报目标为 5% 的模拟中，连败规则在变化后 126 日内检出了 8.15%，原累积和法检出了 15.46%。新参数检出了 15.39%，没有明确改善，但在噪声增大的压力测试中误报更少。点「同一数据回放」可以比较各条规则在同一个模型上何时触发。真实退步日期未知，报警早晚不能证明优劣。

[打开预警实验与回放](https://camus512.github.io/volatility-benchmark/?study=alarms#lang=zh) · [研究设计和复算方法](research/ALARMS.md) · [完整模拟结果](data/alarms.json)

即使模型一直保持相同优势，连续检查 252 天，出现一次 10 连败的概率也会随每日表现的相关性变化。模拟中，每天独立时约为 **1.6%**，相邻相关为 0.5 时约为 **41.4%**。因此我们按整段时间内的误报概率设定门槛。

在事先选定的突然反转实验中，四种方法各自的误报目标均为 5%。60 日均值在变化后 60 日内检出 29.85%，累积和法（CUSUM）检出 25.62%。看到第 126 日，累积和法在变化前未误报的样本中漏报更少。只看“成功报警时等了多久”容易忽略那些始终没发现的变化。

**预警到底哪天能看见？** 打开回放，沿用默认设置，点「选最近 252 日」。在相邻相关为 0.5 的假设下，首次触发对应 2026 年 4 月 28 日的预测，最早到 **5 月 29 日** 才能看到结果。改用 20 日重叠假设，这段记录没有触发。实际误报率未知。

首页 CSV 可在 `day` 后加一列 `known_day`，填写该日全部结果实际可用的日期。展开「模型误差」可查看模型和基准各自的变化。报告会同时保留预测截止日与结果可用日。[格式与规则](LAB.md#model-check)

[提前预警实验](research/DELAY.md)中，加入当天波动率信息后，预估模型优势的平均绝对误差在两个年份都上升了。因此网页只在拿到真实结果后提示复查。

## 历史实验与分段复核

[**打开真实历史示例**](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=zh&model=ExtraTrees&periods=1) · [**本地检验自己的 CSV**](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=zh) · [比较 15 个模型](https://camus512.github.io/volatility-benchmark/#lang=zh&vs=ols&model=ExtraTrees) · [English](README.md)

[![ExtraTrees 全样本平均绝对误差更低，但最后三个完整的 50 日区间里，OLS 的误差都更低。](assets/periods-zh.png)](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=zh&model=ExtraTrees&periods=1)

**只看平均值会漏掉什么？** 在 656 个预测日中，ExtraTrees 有 401 天比普通最小二乘回归（OLS）更准，全样本平均绝对误差低了 0.374 日基点。但从 2026 年 6 月 15 日到 8 月 24 日，**50 个预测日里它有 42 天落后**。

在示例中勾选「只看待复查」。默认每 50 个预测日中落后至少 31 天才标记。把门槛降到 29 天，就能看到之前漏掉的最后一个完整区间。各次预测的 20 日目标有重叠，标记仅提示复查，不能据此断定模型失效。

## 用一份 CSV 检验自己的模型

[打开评分页](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=zh)，选择「下载示例 CSV」或直接导入本地文件。无需安装或注册，文件只在浏览器内处理。

每行填入同一天、同一只股票的实际波动率、基准预测和候选模型预测。可以同时比较 1 至 20 个模型。表头示例为 `day,asset,actual,baseline,MyModel`。每天先对股票等权，再对日期等权。查看[数据格式与评分方法](LAB.md#your-own-data)。

## 复算历史对照

历史样本和自有数据分别评分。原研究预测未来 20 个交易日的波动率。以沿用过去 20 日波动率为基准，ExtraTrees 在 656 个预测日中有 455 天误差更小，平均绝对误差从 0.8904 降至 0.7904 个百分点。相邻预测窗口重叠，这些日期不能视作独立试验。

**如果每隔 20 个预测日才评分一次，加入模型分歧还有帮助吗？** 这次历史复算中，15 种算法有 14 种在全部 20 个起点上平均误差下降，RBF-Ridge 则在每个起点上误差都上升。每组内部的目标期不重叠，组间仍共用数据。

[交互检验](https://camus512.github.io/volatility-benchmark/?study=spacing#lang=zh) · [在 Colab 复算](https://colab.research.google.com/github/Camus512/volatility-benchmark/blob/main/research/replicate.ipynb) · [查看双语笔记本](research/replicate.ipynb) · [本地复算方法](METHOD.md#forecast-spacing)

## 原研究

五个模型给同一只股票打分，意见越不一致，是否越有助于预测它接下来 20 个交易日的波动？我们用 15 种算法做了两组对照。

点击「查看全部 15 种方法」，可按股票池、年份和误差指标筛选。选择「保存图表」下载带筛选条件的 SVG 矢量图，选择「导出 CSV」获取未舍入的结果。详细榜单下方的曲面始终展示全样本，按时间顺序每 5 个预测日分一组，最后一组只有 1 天。曲面高度使用对数并做了平滑。滑动读数为该组含分歧模型的平均绝对误差，股票池、日期和模型分别等权。

实验室提供偏重短期、20 日基准、偏重长期三种预设。对应 5、20、60 日窗口的权重依次为 60/30/10、0/100/0 和 10/30/60，单位为百分比。在预测赛的历史图上滑动或用方向键，可查看事件发生前的波动率，不影响填写的概率。

## 先看两个问题

**同一个模型，多给一项信息有用吗？** 固定算法与样本，加入分歧后再训练。15 个模型中有 14 个的平均绝对误差（MAE）下降。[XGBoost](https://camus512.github.io/volatility-benchmark/#lang=zh&model=XGBoost) 降幅最大，约 0.71%。采用随机傅里叶特征近似的核岭回归误差略有上升。

**信息相同，换算法有用吗？** 普通最小二乘回归（OLS）自己也能利用分歧，它的 MAE 从 79.845 降到 79.411 日基点。[ExtraTrees](https://camus512.github.io/volatility-benchmark/#lang=zh&vs=ols) 进一步降到 79.038，约低 0.47%。14 个对手中有 8 个误差更低，经过多重比较校正后，没有一个达到显著优于 OLS 的参考标准。

**试一试**　先看全样本的 MAE 冠军，再切换到 [RMSE](https://camus512.github.io/volatility-benchmark/#lang=zh&metric=rmse&model=LinearSVR)。RMSE 会把大误差放大，这时 LinearSVR 排在第一。选择评价指标，等于先决定哪类错误更值得在意。

## 怎样控制变量

- **目标**　收盘后预测未来 20 个简单日收益率的总体标准差。单位是日基点，不年化。1 个基点等于 0.01 个百分点。
- **特征**　过去 20 日波动率及其平方、平均打分在当日股票池中的中心化排名及其绝对值，以及五个底层模型打分标准差的百分位 D。五个 LightGBM 只改变训练行抽样种子。
- **对照**　去掉 D 时将标准化后的该列置零，保留列数与其他输入，重新训练。15 种算法 × 2 套特征 × 3 个股票池 × 3 个测试年份，共 270 次拟合。
- **时间**　沪深 300、中证 500、中证 1000 分池训练。从 2023 年开始逐年扩充训练集，评估 2024、2025 和 2026 年部分时段。最后一个预测日为 2026 年 11 月 18 日，最后一个收盘价为 12 月 16 日。
- **样本**　656 个预测日，共 1,145,933 条股票日观测。每天先在股票池内等权，再对三个股票池和各日期等权。相邻 20 日窗口大量重叠，不能把每条观测当成一次独立试验。
- **统计**　按年做 5,000 次配对循环分块自助抽样，分别使用 20 日和 40 日块。每种块长对 29 项检验做 Holm 校正。图中 95% 区间为逐项区间，p 值经过校正。分年份、分股票池和 RMSE 结果只作描述。

这些年份已用于早期探索。每种算法使用一组固定配置，排名会随年份、评价指标和采样方式变化。预测误差的变化无法证明能获得投资收益。

## 自己复算

用 Python 3.9 或更高版本即可从每日汇总重算排名，无需下载行情或安装第三方库。

```bash
git clone https://github.com/Camus512/volatility-benchmark.git
cd volatility-benchmark
python3 -m volbench
python3 -m volbench --pool csi500 --year 2025
python3 -m volbench --demo
python3 -m unittest discover -s tests
```

也可以照着[模拟文件](examples/pairs.csv)准备自己的 CSV。每行需要日期、资产、真实值、基准预测、候选预测，使用相同单位。运行 `python3 -m volbench --csv my_forecasts.csv --block 20`，文件只在本机读取。`gain` 为正代表候选模型的 MAE 更低。

自带工具对单个股票池的日期进行 2,000 次配对循环分块抽样。可用日期不足两块时不报区间。完整研究的分年抽样、多重检验和重新训练步骤见[复现指南](METHOD.md#reproduction)。

[每日误差](data/daily.csv) · [全部排名](data/summary.csv) · [配对统计](data/intervals.csv) · [训练窗口](data/windows.csv) · [贡献指南](CONTRIBUTING.md)

代码采用 [MIT 许可](LICENSE)。仓库只发布汇总结果，不含逐股行情、逐股预测或模型权重。底层数据由原提供者规定使用条件。

网页内嵌 [Inter](https://github.com/rsms/inter) 拉丁字母可变字体，来自 `@fontsource-variable/inter` 5.2.5，采用 [SIL 开放字体许可](web/fonts/OFL.txt)。每份离线 HTML 均包含字体及许可全文。

<details>
<summary>更多工具和研究</summary>

[![两只股价都回到 100 元的模拟股票，哪只在这 20 个交易日里起伏更大？](docs/preview.png)](https://camus512.github.io/volatility-benchmark/?view=learn#lang=zh)

## 机器学习能赢过简单平均吗？

用欧洲央行的参考汇率，预测未来 20 个观测日里两种货币日变化率的相关系数。我们按相同日期汇总三组汇率，发现岭回归胜过单独回看 20、252 或 2,520 天，却输给了把三种预测直接平均的做法。两者使用相同的输入。

[![三组汇率、169 个预测期的平均绝对误差。简单平均为 0.2274，岭回归为 0.2325。](research/correlation.svg)](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=zh)

[切换对照，逐期回放](https://camus512.github.io/volatility-benchmark/lab.html?view=corr#lang=zh) · [用 Python 复算或换成自己的数据](research/CORRELATION.md) · [下载逐期结果](data/correlation.csv)

把预测起点依次后移 0 到 19 天，上述比较的方向都没变。各次复算重用了同一段历史，无法据此推断未来收益。

## 试用研究工具

**[参加波动率预测赛](https://camus512.github.io/volatility-benchmark/arena.html#lang=zh)** · **[进入波动率预测实验室](https://camus512.github.io/volatility-benchmark/lab.html#lang=zh)** · [查看原研究](https://camus512.github.io/volatility-benchmark/#lang=zh) · [English](README.md) · [研究方法与复现细节](METHOD.md) · [下载原研究离线版](https://github.com/Camus512/volatility-benchmark/releases/download/v0.1.0/volatility-benchmark.html)

计算在浏览器里完成，文件不会上传。关闭页面后不会保留你的数据。

| 入口 | 可以做什么 |
|---|---|
| [组合实验](https://camus512.github.io/volatility-benchmark/lab.html?view=mix#lang=zh) | 改变相关系数，找出夏普比率最高的配比，再用后半段数据和五五分比较。可使用模拟收益或在本机导入 CSV。 |
| [模拟挑战](https://camus512.github.io/volatility-benchmark/lab.html#track=challenge&lang=zh&mix=0-100-0) | 先把过去 20 日的权重设为 100%，应当与基准打平。再调节 5 日和 60 日权重，查看误差和区间。可分享权重链接，或下载特征，用自己的模型预测。 |
| [自有数据](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=zh) | 导入含真实值、基准预测和最多 20 组候选预测的 CSV，按日期等权评分，导出汇总报告。 |
| [研究基准](https://camus512.github.io/volatility-benchmark/lab.html#track=research&lang=zh) | 用同一批历史样本比较第 16 个模型。可先载入加权平均值示例，再用 Python 接口接入自己的模型。 |

**提交方式**　模拟挑战可下载模型配方，将名称和三项整数权重加入 [recipes.json](examples/recipes.json)，通过 GitHub Pull Request 提交。网页会重新计分。真实研究模型需要使用原研究的 9 组本地训练及测试样本。网页只核对汇总结果，无法证明没有使用未来信息。个人导入的结果不会自动进入公开排名。

[查看输入格式和完整示例](LAB.md) · [Python 预测示例](examples/forecast.py) · [历史样本模型接口](research/extension.py)

**你的判断能赢过始终报 50% 的人吗？** 先用[历史练习](https://camus512.github.io/volatility-benchmark/arena.html#lang=zh&mode=practice)试三组汇率，再参加八轮免费公开赛。通过 GitHub Issue 确认后，账号和预测将公开。到期后用欧洲央行参考汇率计算暂定成绩。[规则与赛程](ARENA.md#中文说明)

## 个股风险与历史回放

**[查看自选股波动](https://camus512.github.io/volatility-benchmark/risk.html?view=watch#lang=zh)** · 最多对比 8 只股票各自在过去一年的波动分位。默认与 5 个交易日前比较。保存后改用记录日比较。满 20 个交易日后，在同一浏览器打开即可核对预测和基准的误差。选股、打开自选页或刷新时向 [Pubmarks](https://github.com/Pubmarks/datasets) 请求所选股票的延迟行情，无后台推送。

**[查一只股票](https://camus512.github.io/volatility-benchmark/risk.html#lang=zh)** · [回到 2024 年 5 月 31 日看 NVDA](https://camus512.github.io/volatility-benchmark/risk.html?stock=NVDA&asof=2024-05-31#lang=zh) · [测试自己的预测](#个股风险与历史回放)

最近的波动在过去一年里算高吗？先看当时的预测，再揭晓后面 20 个交易日的结果。还可以检查前半段选出的最佳方法，到了后半段能否继续胜过简单基准。

**两只股票都从 100 元回到 100 元，哪只中途的起伏更大？** [做两道小题](https://camus512.github.io/volatility-benchmark/#lang=zh)，了解波动率和预测误差。入门题用的是模拟股价。下方的排名使用真实的历史数据，比较 15 种方法预测未来 20 个交易日波动率的准确度。

1. 选择美股，浏览器会直接向 [Pubmarks](https://github.com/Pubmarks/datasets) 请求延迟日线。也可以导入一只股票的本地价格表，表头为 `date,close`，日期为 YYYY-MM-DD，需有 321 至 20,000 行日线，文件不超过 6 MiB。有 `adj_close` 时优先使用。文件在浏览器内处理，公开股票的回放地址保留代码和日期。
2. 选一个过去的交易日。预测仅用截至当天收盘的数据，目标是随后 20 个交易日简单收益率的总体标准差，按日、以百分数表示。历史位置将近期 20 日波动率与此前 252 个滚动窗口比较，相等记半次。
3. 展开「测试自己的模型」，下载 `day,vol5,vol20,vol60`。逐期预测时只用当时已知的信息，下一行的 `vol20` 就是这一期的答案。导回 `day,prediction` 两列，2% 写作 2。日期须完全匹配，网站无法核验你的训练过程和股票代码。逐期结果可以导入[预测实验室](https://camus512.github.io/volatility-benchmark/lab.html#track=private&lang=zh)复算，每行对应一个 20 交易日的检验期。

[个股计算代码](web/risk-core.js)只使用收盘价，单独运行，与原 A 股榜单使用不同的方法。15 种估计包括 5、10、20、40、60 日历史波动率，3 种指数加权，3 种长短期组合，最近 3 段的均值和中位数，5 近邻和岭回归。后两者在每个预测日仅使用已知结果的至多 60 期训练样本。页面显示 15 种方法的中位数，最高到最低的跨度只反映方法分歧。

从选定日期向前取最多 60 个互不重叠的检验期。至少有 12 期时，用前半段选出平均绝对误差最小的方法，并列时优先选 20 日基准。后半段保持方法不变，训练随时间更新。单次历史检验无法证明未来有优势。公开行情使用原表收盘价，未核实复权口径。数据修订、拆股、分红和缺失交易日可能影响结果。可运行 `node --test tests/risk.cjs` 核对。

</details>
