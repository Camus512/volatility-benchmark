(() => {
  "use strict";

  function drawHistory(hist, zh) {
    const W = 520,
      H = 218,
      pl = 54,
      pr = 16,
      pt = 16,
      pb = 40,
      iw = W - pl - pr,
      ih = H - pt - pb,
      n = hist.length;
    const fmt = v => Number(v.toPrecision(3)).toString();
    const max = Math.max(...hist.map(p => Math.max(p.baseline, p.actual, p.prediction)), 0);
    let step = 1;
    if (max > 0) {
      const raw = max / 4;
      const p = Math.pow(10, Math.floor(Math.log10(raw)));
      const r = raw / p;
      step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
    }
    const top = Math.max(step, Math.ceil(max / step) * step);
    const X = i => n === 1 ? pl + iw / 2 : pl + iw * i / (n - 1);
    const Y = v => pt + ih - (v / top) * ih;
    const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g,
      "&quot;");
    const label = zh ? "历史基准、实际与预测百分比趋势图" : "Baseline, actual and predicted percentage history";
    let g = "";
    const ticks = Math.round(top / step);
    for (let k = 0; k <= ticks; k++) {
      const v = k * step,
        y = Y(v);
      g +=
        `<line x1="${pl}" y1="${y.toFixed(1)}" x2="${pl+iw}" y2="${y.toFixed(1)}" stroke="#e6eaf0" stroke-width="1"/><text x="${pl-8}" y="${(y+4).toFixed(1)}" text-anchor="end" font-size="13" fill="#5a6778">${esc(fmt(v))}%</text>`;
    }
    const pts = (key) => hist.map((p, i) => `${X(i).toFixed(1)},${Y(p[key]).toFixed(1)}`).join(" ");
    const line = (key, col, dash) => n === 1 ?
      `<circle cx="${X(0).toFixed(1)}" cy="${Y(hist[0][key]).toFixed(1)}" r="4" fill="${col}"/>` :
      `<polyline fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"${dash?' stroke-dasharray="6 5"':''} points="${pts(key)}"/>`;
    g += `<line x1="${pl}" y1="${pt+ih}" x2="${pl+iw}" y2="${pt+ih}" stroke="#b8c0cc" stroke-width="1"/>`;
    g += `<line x1="${pl}" y1="${pt}" x2="${pl}" y2="${pt+ih}" stroke="#b8c0cc" stroke-width="1"/>`;
    const lastX = pl + iw;
    const xlab = (d, x, anchor) => {
      const t = esc(d);
      return `<text x="${x.toFixed(1)}" y="${pt+ih+18}" text-anchor="${anchor}" font-size="13" fill="#5a6778">${t}</text>`;
    };
    if (n === 1) {
      g += xlab(hist[0].date, X(0), "middle");
    } else {
      g += xlab(hist[0].date, pl, "start") + xlab(hist[hist.length - 1].date, lastX, "end");
    }
    g += line("baseline", "#bd651d", true) + line("prediction", "#215bed", false) + line("actual", "#152b46",
      false);
    const names = zh ? ["基准", "实际", "预测"] : ["Baseline", "Actual", "Prediction"];
    const w = iw / (n - 1 || 1),
      hw = Math.min(w, 48);
    for (let i = 0; i < n; i++) {
      const p = hist[i],
        x = X(i),
        cx = x.toFixed(1);
      g +=
        `<g><rect x="${(n===1?pl:x-hw/2).toFixed(1)}" y="${pt}" width="${(n===1?iw:hw).toFixed(1)}" height="${ih}" fill="transparent"><title>${esc(p.date)} — ${names[0]}: ${esc(fmt(p.baseline))}% · ${names[1]}: ${esc(fmt(p.actual))}% · ${names[2]}: ${esc(fmt(p.prediction))}%</title></rect>`;
      g +=
        `<circle cx="${cx}" cy="${Y(p.actual).toFixed(1)}" r="2.6" fill="#152b46" pointer-events="none"/></g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">${g}</svg>`;
  }

  const tickers = Watch.symbols;
  const watching = new URLSearchParams(location.search).get("view") === "watch";
  let watchLanguage;
  document.getElementById(watching ? "watchTab" : "singleTab").setAttribute("aria-current", "location");
  if (watching) {
    document.getElementById("watchView").hidden = false;
    document.getElementById("singleView").hidden = true;
    for (const [selector, en, cn] of [
      [".eyebrow","Watchlist · Daily volatility","自选股 · 日波动率"],
      ["h1","Which stocks are moving more than usual?","哪些股票比平时波动大？"],
      ["p","Compare each stock with its own past year. Save today’s estimates and check them after 20 trading days.","把每只股票最近的波动和它过去一年相比。保存本次预测，20 个交易日后回来核对。"],
      [".local","Saved in this browser only","记录仅存在本机浏览器"]
    ]) {
      const node = document.querySelector("header .intro " + selector);
      node.textContent = en;
      node.dataset.zh = cn;
    }
  }
  const $ = id => document.getElementById(id);
  const write = (id, value) => $(id).textContent = value;
  const labels = [...document.querySelectorAll("[data-zh]")].map(node => [node, node.textContent]);
  let zh = preferChinese(new URLSearchParams(location.hash.slice(1)));
  const tr = (en, cn) => zh ? cn : en;
  const pct = v => v.toFixed(2) + "%";
  const asOfLink = new URLSearchParams(location.search).get("asof");
  const requested = new URLSearchParams(location.search).get("stock");
  let dataset = null,
    origin = null,
    report = null,
    revealed = false,
    request = 0,
    controller = null;
  for (const s of tickers) $("ticker").add(new Option(s, s));
  $("ticker").value = tickers.includes(requested) ? requested : "NVDA";

  function translate() {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = (watching ? tr("Watchlist", "自选股监测") : tr("Stock risk", "个股风险")) + " · Volatility Benchmark";
    for (const [node, en] of labels) node.textContent = zh ? node.dataset.zh : en;
    write("language", tr("中文", "EN"));
    $("labLink").href = "lab.html#track=private" + (zh ? "&lang=zh" : browserChinese ? "&lang=en" : "");
    if (report) render();
    watchLanguage?.();
  }

  function place(stock) {
    const url = new URL(location.href);
    if (stock) url.searchParams.set("stock", stock);
    else url.searchParams.delete("stock");
    if (stock && report) url.searchParams.set("asof", report.date);
    else url.searchParams.delete("asof");
    url.hash = languageHash(zh);
    if (location.protocol !== "file:") history.replaceState(null, "", url);
  }
  $("language").onclick = () => {
    zh = !zh;
    write("riskStatus", "");
    translate();
    place(dataset?.stock);
  };

  function table(id, rows) {
    const body = $(id);
    body.replaceChildren();
    for (const row of rows) {
      const tr = body.insertRow();
      if (row.mark) tr.className = "mark";
      row.cells.forEach(v => tr.insertCell().textContent = v);
    }
  }

  function render() {
    const {
      rows,
      stock,
      adjusted
    } = dataset, r = report, n = r.history.length;
    const last = rows[rows.length - 1].date;
    const name = stock || tr("Private CSV", "自选数据");
    write("asset", name + "  ·  " + r.date);
    write("dataRange", tr("Data through ", "数据截至 ") + last + "   ·   " + (adjusted ? tr("Adjusted close",
      "复权收盘价") : tr("Close as supplied", "原表收盘价")) + "   ·   " + tr("Daily %", "日波动率"));
    $("asOf").value = r.date;
    $("back").disabled = origin - 20 < Risk.MIN - 1;
    $("latest").disabled = origin === rows.length - 1;
    const flags = [];
    if (stock && Date.now() - Date.parse(last) > 7 * 86400000) flags.push(tr("Price feed is over a week old.",
      "行情已超过一周未更新。"));
    if (r.jumps || r.gaps) flags.push(tr(
      `Check source data. Found ${r.jumps} moves above 35% in absolute terms and ${r.gaps} gaps over a week. Check for splits or missing sessions.`,
      `分析区间有 ${r.jumps} 次单日涨跌幅超过 35%，${r.gaps} 处日期间隔超过一周。请核实拆股和缺失行情。`));
    if (n < 12) flags.push(tr("Fewer than 12 completed periods. Treat this ranking with caution.",
      "完整样本少于 12 期，排名容易受个别时期影响。"));
    write("quality", flags.join(" "));
    write("estimate", pct(r.prediction));
    write("recent", pct(r.baseline));
    const rank = Math.round(r.percentile);
    write("rankValue", rank + "%");
    write("spread", Math.min(...r.values).toFixed(2) + "–" + pct(Math.max(...r.values)));
    const level = rank >= 80 ? tr("near the high end of its past year", "处于过去一年的较高水平") : rank <= 20 ? tr(
      "near the low end of its past year", "处于过去一年的较低水平") : tr("within the middle 60% of the past year",
      "处于过去一年中间 60% 的区间");
    const diff = +(r.prediction - r.baseline).toFixed(2);
    const shift = diff === 0 ? tr("almost unchanged", "与近期基本相同") : tr(
      `${Math.abs(diff).toFixed(2)} percentage points ${diff>0?"above":"below"} the last 20 sessions`,
      `比近期${diff>0?"高":"低"} ${Math.abs(diff).toFixed(2)} 个百分点`);
    write("takeaway", tr(`Recent volatility is ${level}. The median forecast is ${shift}.`,
      `近期波动${level}。对未来 20 个交易日的组合估计${shift}。`));
    $("answer").hidden = !revealed;
    $("reveal").hidden = revealed || origin + 20 >= rows.length;
    if (revealed) {
      const actual = Risk.outcome(rows, origin);
      const err = v => Math.abs(v - actual).toFixed(3);
      write("answer", tr(
        `Through ${rows[origin+20].date}, actual volatility was ${pct(actual)}. Absolute error was ${err(r.prediction)} points for the median and ${err(r.baseline)} for the baseline.`,
        `截至 ${rows[origin+20].date}，实际日波动率为 ${pct(actual)}。组合预测偏差 ${err(r.prediction)} 个百分点，基准偏差 ${err(r.baseline)} 个百分点。`
      ));
    } else write("answer", "");
    const a = r.mae.toFixed(3),
      b = r.baseMAE.toFixed(3);
    const verdict = a === b ? tr("They tied at this precision.", "两者在当前精度下持平。") : r.mae < r.baseMAE ? tr(
      "The median had less error.", "组合预测误差更小。") : tr("The simpler estimate had less error.", "简单估计误差更小。");
    write("comparison", tr(
      `${verdict} Across ${n} completed periods, the median missed by ${a} percentage points on average, versus ${b} for the baseline.`,
      `${verdict} 回看 ${n} 期，组合预测平均偏差 ${a} 个百分点，直接沿用过去 20 日波动的平均偏差为 ${b} 个百分点。`));
    $("riskChart").innerHTML = drawHistory(r.history, zh);
    write("coverage", tr("Forecast dates · 20 sessions apart", "预测日期 · 每隔 20 个交易日一次") + "   " + r.history[0]
      .date + " – " + r.history[n - 1].date);
    table("matches", r.similar.map(h => ({
      cells: [h.date, pct(h.baseline), pct(h.actual)]
    })));
    write("context", tr(
      `Same ${n} non-overlapping periods for every method. Errors in percentage points, smaller is better. Past rankings can change. The highlighted row is the baseline.`,
      `每种方法都在相同的 ${n} 个互不重叠的区间上检验。误差单位为百分点，越小越好。蓝色行是简单基准。过去领先不保证今后领先。`));
    const pretty = {
      Vol20: tr("20 days · baseline", "20 日 · 基准"),
      FastMix: tr("Short blend", "短期加权"),
      MidMix: tr("Medium blend", "中期加权"),
      SlowMix: tr("Long blend", "长期加权"),
      Mean3: tr("3-period mean", "3 期均值"),
      Median3: tr("3-period median", "3 期中位数"),
      KNN5: tr("5 neighbours", "5 近邻"),
      Ridge: tr("Ridge", "岭回归")
    };
    const label = k => pretty[k] || (k.startsWith("Vol") ? k.slice(3) + tr(" days", " 日") : tr("EWMA ",
      "指数加权 ") + "0." + k.slice(4));
    const check = Risk.selectionCheck(r.history);
    $("holdout").hidden = !check;
    if (check) {
      const {
        split,
        nTest,
        cutoff,
        trainMAE,
        trainBase,
        testMAE,
        testBase,
        wins,
        ties
      } = check;
      const first = label(check.name);
      write("splitRule", tr(
        `Select the method with the lowest average error in the first ${split} periods, through ${cutoff}. Keep that choice fixed for the next ${nTest}. All errors below are in percentage points.`,
        `只用截至 ${cutoff} 的前 ${split} 期选出平均误差最小的方法。之后 ${nTest} 期不换方法，再和 20 日基准比较。误差单位为百分点。`));
      write("earlyName", tr("Selected · ", "选出的方法 · ") + first);
      const result = (v, b) => tr(`Average error ${v.toFixed(3)} vs ${b.toFixed(3)} for the baseline.`,
        `平均误差 ${v.toFixed(3)}，基准 ${b.toFixed(3)}。`);
      write("earlyError", result(trainMAE, trainBase));
      const same = check.name === "Vol20";
      const tied = testMAE.toFixed(3) === testBase.toFixed(3);
      const verdict = same ? tr("Baseline selected", "选中的就是基准") : tied ? tr("Tied to three decimals",
        "误差相同（保留三位小数）") : testMAE < testBase ? tr("Lower error than baseline", "误差低于基准") : tr(
        "Higher error than baseline", "误差高于基准");
      write("lateName", tr("Later · ", "后半段 · ") + verdict);
      write("lateError", result(testMAE, testBase));
      write("checkAnswer", same ? tr(
        "The simple baseline won or tied in the selection period. There is no separate challenger in this split.",
        "简单基准在前半段排名第一或并列第一，本次没有选出其他挑战者。") : tr(
        `In the later periods, ${first} beat the baseline ${wins} times, tied ${ties} and lost ${nTest-wins-ties}. One historical split cannot establish a lasting advantage.`,
        `后半段与基准逐期比较，${first}赢了 ${wins} 次、打平 ${ties} 次、输了 ${nTest-wins-ties} 次。一次历史检验无法证明长期优势。`));
    }
    table("methods", r.scores.slice().sort((a, b) => a.mae - b.mae).map(s => ({
      mark: s.name === "Vol20",
      cells: [label(s.name), pct(s.value), s.mae.toFixed(3)]
    })));
    showMine();
    $("riskOutput").hidden = false;
  }

  function replay(i) {
    forget();
    origin = i;
    revealed = false;
    report = Risk.analyze(dataset.rows, origin);
    place(dataset.stock);
    render();
  }

  function clear() {
    forget();
    request++;
    controller?.abort();
    controller = null;
    dataset = null;
    report = null;
    $("empty").hidden = false;
    $("riskOutput").hidden = true;
    write("riskError", "");
    write("riskStatus", "");
  }
  async function importData(stock, file, desired = null) {
    clear();
    const id = request;
    place(stock);
    const signal = (controller = new AbortController()).signal;

    write("riskStatus", stock ? tr("Fetching daily prices for ", "正在读取日线 ") + stock + "…" : tr(
      "Reading CSV locally…", "正在本机读取 CSV…"));
    try {
      let contents;
      if (stock) {
        if (!tickers.includes(stock)) throw new Error();
        contents = await Prices.read(stock, signal);
      } else {
        if (file.size > 6 * 1024 * 1024) throw new Error(tr("File exceeds 6 MiB.", "文件超过 6 MiB。"));
        contents = await file.text();
      }
      if (request !== id) return;
      const parsed = Risk.parsePrices(contents, zh ? "zh" : "en");
      dataset = {
        ...parsed,
        stock
      };
      const rows = dataset.rows;
      $("asOf").min = rows[Risk.MIN - 1].date;
      $("asOf").max = rows[rows.length - 1].date;
      $("empty").hidden = true;
      $("format").open = false;
      const i = desired ? rows.findIndex(r => r.date === desired) : rows.length - 1;
      const missing = i < Risk.MIN - 1;
      replay(missing ? rows.length - 1 : i);
      write("riskStatus", missing ? tr("Replay date unavailable. Showing the latest session.",
        "回放日期不可用，已显示最新交易日。") : "");
    } catch (err) {
      if (request !== id) return;
      clear();
      write("riskError", stock ? tr("Could not load prices for " + stock + ". Retry or import a price CSV.",
        "未能读取 " + stock + " 行情。请重试或导入本地 CSV。") : err.message);
    }
  }
  $("ticker").onchange = () => {
    clear();
    place(null)
  };
  $("load").onclick = () => importData($("ticker").value, null);
  $("import").onclick = () => $("prices").click();
  $("prices").onchange = () => {
    const file = $("prices").files[0];
    $("prices").value = "";
    if (file) importData(null, file);
  };
  $("asOf").onchange = () => {
    const date = $("asOf").value;
    if (!$("asOf").validity.valid || !date) {
      $("asOf").value = report.date;
      write("riskStatus", tr("Choose a date from ", "请选择日期 ") + $("asOf").min + " – " + $("asOf").max);
      return;
    }
    let i = dataset.rows.length - 1;
    while (i > Risk.MIN - 1 && dataset.rows[i].date > date) i--;
    replay(i);
    write("riskStatus", date === report.date ? "" : tr("No price that day. Using the previous session.",
      "所选日期无行情，已回到上一个有记录的交易日。"));
  };
  $("back").onclick = () => {
    write("riskStatus", "");
    replay(origin - 20)
  };
  $("latest").onclick = () => {
    write("riskStatus", "");
    replay(dataset.rows.length - 1)
  };
  $("reveal").onclick = () => {
    revealed = true;
    render()
  };
  let mine = null,
    version = 0;

  function forget() {
    version++;
    mine = null;
    $("resetModel").hidden = true;
    write("myScore", "");
    write("myError", "");
  }

  function showMine() {
    if (!mine) return;
    const n = report.history.length;
    const summary = [mine.mae, report.baseMAE, report.mae].map(v => v.toFixed(3));
    write("myScore", tr(
      `Across ${n} periods, your mean absolute error was ${summary[0]} percentage points. Baseline ${summary[1]}, median ${summary[2]}. You beat the baseline ${mine.wins} times and tied ${mine.ties} times. Your forecasts are included in the export below.`,
      `共 ${n} 期。你的平均绝对误差为 ${summary[0]} 个百分点，基准为 ${summary[1]}，组合预测为 ${summary[2]}。与基准相比，你赢了 ${mine.wins} 次，打平 ${mine.ties} 次。下方逐期预测表已加入你的预测。`
      ));
    $("resetModel").hidden = false;
  }
  $("resetModel").onclick = forget;
  $("addModel").onclick = () => $("myCSV").click();
  $("myCSV").onchange = async () => {
    const file = $("myCSV").files[0];
    if (!file || !report) return;
    $("myCSV").value = "";
    forget();
    const id = version;
    try {
      if (file.size > 131072) throw new Error(tr("Limit is 128 KiB.", "文件上限为 128 KiB。"));
      const raw = await file.text();
      if (id !== version) return;
      mine = Risk.evaluateCSV(report, raw, zh ? "zh" : "en");
      showMine();
    } catch (e) {
      if (id === version) write("myError", e.message);
    }
  };
  $("features").onclick = () => download("features", Risk.blindCSV(report));
  $("riskCsv").onclick = () => download("forecast-history", Risk.exportCSV(report, dataset.stock || "PRIVATE",
    mine));

  function download(type, data) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([data], {
      type: "text/csv;charset=utf-8"
    }));
    a.href = url;
    a.download = (dataset.stock || "private") + "-" + type + "-" + report.date + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  translate();
  if (watching) watchLanguage = mountWatch(tr, () => languageHash(zh));
  else if (tickers.includes(requested)) importData(requested, null, asOfLink);
})();
