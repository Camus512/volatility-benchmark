// Browser-only, point-in-time forecasts from one daily closing-price series.
const Risk = (() => {
  "use strict";
  const MIN = 321,
    BASE = 2,
    names = ["Vol5", "Vol10", "Vol20", "Vol40", "Vol60", "EWMA90", "EWMA94", "EWMA97", "FastMix", "MidMix",
      "SlowMix", "Mean3", "Median3", "KNN5", "Ridge"
    ];

  function parsePrices(text, lang = "en") {
    const fail = (en, zh) => {
      throw new Error(lang === "zh" ? zh : en)
    };
    const [head, ...raw] = VB.parse(text, lang);
    const keys = head.map(k => k.trim().toLowerCase().replace(/[\s_-]/g, ""));

    function find(...candidates) {
      const ids = keys.map((v, i) => candidates.includes(v) ? i : -1).filter(i => i >= 0);
      if (ids.length > 1) fail("Ambiguous columns.", "请删除含义重复的列。");
      return ids[0] ?? -1;
    }
    const date = find("date", "日期"),
      adjusted = find("adjclose", "adjustedclose", "复权收盘价"),
      price = adjusted >= 0 ? adjusted : find("close", "收盘价");
    const symbol = find("asset", "symbol", "ticker", "股票代码", "代码");
    if (date < 0 || price < 0) fail("Include date and close or adj_close.", "需要 date 和 close 或 adj_close 两列。");
    if (raw.length < MIN || raw.length > 20000) fail("Use 321–20,000 daily closes.",
      "请提供 321 至 20,000 条日收盘价。");
    const seen = new Set();
    const rows = raw.map((r, i) => {
      const d = r[date]?.trim() || "",
        v = r[price]?.trim() || "",
        close = Number(v);
      if (r.length !== keys.length || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(
          d)) || new Date(d).toISOString().slice(0, 10) !== d || !/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(
          v) || !(close >= 1e-10 && close <= 1e12)) fail("Check date and positive close at row " + (i +
        2) + ".", "请检查第 " + (i + 2) + " 行的日期和正数收盘价。");
      if (seen.has(d)) fail("Duplicate date " + d + ".", "日期重复 " + d);
      if (symbol >= 0 && (!r[symbol].trim() || r[symbol].trim() !== raw[0][symbol].trim())) fail(
        "Use one asset per file.", "每个文件只能包含一只股票。");
      seen.add(d);
      return {
        date: d,
        close
      };
    }).sort((a, b) => a.date < b.date ? -1 : 1);
    return {
      rows,
      adjusted: adjusted >= 0
    };
  }

  const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const median = xs => xs.slice().sort((a, b) => a - b)[(xs.length - 1) / 2]; // Odd-sized panels only.
  function sd(xs) {
    const mean = avg(xs);
    return Math.sqrt(avg(xs.map(x => (x - mean) ** 2)));
  }

  // Standardise on matured training observations only. Nearest-neighbour ties
  // favour recent examples. Ridge uses penalty 1 and an unpenalised intercept.
  function learned(samples, x) {
    const n = samples.length,
      d = 3,
      p = 4;
    const means = Array(d).fill(0),
      sds = Array(d).fill(0);
    for (const s of samples)
      for (let j = 0; j < d; j++) means[j] += s.x[j] / n;
    for (const s of samples)
      for (let j = 0; j < d; j++) sds[j] += (s.x[j] - means[j]) ** 2;
    for (let j = 0; j < d; j++) sds[j] = Math.sqrt(sds[j] / n) > 1e-10 ? Math.sqrt(sds[j] / n) : 1;
    const norm = v => v.map((x, j) => (x - means[j]) / sds[j]);
    const q = norm(x),
      ds = samples.map(s => [norm(s.x).reduce((a, v, j) => a + (v - q[j]) ** 2, 0), s.y])
      .sort((a, b) => a[0] - b[0]).slice(0, 5);
    const knn = Math.max(0, ds.reduce((a, d) => a + d[1], 0) / 5);
    const A = Array.from({
      length: p
    }, () => Array(p + 1).fill(0));
    for (const s of samples) {
      const r = [1, ...norm(s.x)];
      for (let i = 0; i < p; i++)
        for (let j = 0; j < p; j++) A[i][j] += r[i] * r[j];
      for (let i = 0; i < p; i++) A[i][p] += r[i] * s.y;
    }
    for (let i = 1; i < p; i++) A[i][i] += 1;
    for (let c = 0; c < p; c++) {
      let piv = c;
      for (let r = c + 1; r < p; r++)
        if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = c + 1; r < p; r++) {
        const f = A[r][c] / A[c][c];
        for (let k = c; k <= p; k++) A[r][k] -= f * A[c][k];
      }
    }
    const w = Array(p).fill(0);
    for (let i = p - 1; i >= 0; i--) {
      let s = A[i][p];
      for (let j = i + 1; j < p; j++) s -= A[i][j] * w[j];
      w[i] = s / A[i][i];
    }
    const ridge = Math.max(0, w[0] + w.slice(1).reduce((a, v, j) => a + v * q[j], 0));
    return [knn, ridge];
  }

  function dailyReturns(rows) {
    return rows.map((r, i) => i ? 100 * (r.close / rows[i - 1].close - 1) : NaN);
  }

  function recentPath(rows) {
    const series = dailyReturns(rows.slice(-50));
    return Array.from({length:30}, (_, i) => sd(series.slice(i + 1, i + 21)));
  }

  function analyze(rows, t = rows.length - 1) {
    if (!Number.isInteger(t) || t < MIN - 1 || t >= rows.length) throw new RangeError(
      "Invalid forecast origin");
    const past = rows.slice(0, t + 1),
      returns = dailyReturns(past);
    const cache = new Map();

    function vol(i, n) {
      const key = i * 100 + n;
      if (!cache.has(key)) cache.set(key, sd(returns.slice(i - n + 1, i + 1)));
      return cache.get(key);
    }
    const features = i => [vol(i, 5), vol(i, 20), vol(i, 60)];

    function forecast(i) {
      const x = features(i),
        [a, b, c] = x;
      const windows = [b, vol(i - 20, 20), vol(i - 40, 20)];
      const ewma = decay => {
        let v = returns[i - 59] ** 2;
        for (let k = i - 58; k <= i; k++) v = decay * v + (1 - decay) * returns[k] ** 2;
        return Math.sqrt(v);
      };
      const samples = [];
      for (let k = i - 20; k >= 60 && samples.length < 60; k -= 20) samples.push({
        x: features(k),
        y: vol(k + 20, 20)
      });
      const values = [a, vol(i, 10), b, vol(i, 40), c, ...[.90, .94, .97].map(ewma), .6 * a + .3 * b + .1 * c,
        .2 * a + .5 * b + .3 * c, .1 * a + .3 * b + .6 * c, avg(windows), median(windows), ...learned(
          samples, x)
      ];
      return {
        date: past[i].date,
        values,
        prediction: median(values),
        baseline: b
      };
    }
    const now = forecast(t),
      history = [];
    // Disjoint 20-session targets. Every outcome is known at t.
    for (let i = t - 20; i >= 300 && history.length < 60; i -= 20) {
      history.push({
        ...forecast(i),
        actual: vol(i + 20, 20),
        end: past[i + 20].date
      });
    }
    history.reverse(); // Score in the same chronological order as Forecast Lab.
    const mae = pick => avg(history.map(row => Math.abs(pick(row) - row.actual)));
    const scores = names.map((name, i) => ({
      name,
      value: now.values[i],
      mae: mae(row => row.values[i])
    }));
    const similar = history.slice().sort((a, b) => Math.abs(a.baseline - now.baseline) - Math.abs(b.baseline -
      now.baseline)).slice(0, 5);
    const prior = Array.from({
      length: 252
    }, (_, i) => vol(t - i - 1, 20));
    const percentile = 100 * avg(prior.map(v => Math.abs(v - now.baseline) < 1e-10 ? .5 : v < now.baseline ?
      1 : 0));
    const start = Math.max(1, t - 2459);
    let jumps = 0,
      gaps = 0;
    for (let i = start; i <= t; i++) {
      if (Math.abs(returns[i]) > 35) jumps++;
      if (Date.parse(past[i].date) - Date.parse(past[i - 1].date) > 7 * 86400000) gaps++;
    }
    return {
      ...now,
      history,
      percentile,
      similar,
      scores,
      baseMAE: scores[BASE].mae,
      mae: mae(r => r.prediction),
      jumps,
      gaps
    };
  }

  function outcome(rows, i) {
    if (i + 20 >= rows.length) return null;
    return sd(dailyReturns(rows.slice(i, i + 21)).slice(1));
  }

  function selectionCheck(history) {
    const n = history.length;
    if (n < 12) return null;
    const split = Math.floor(n / 2);
    const train = history.slice(0, split);
    const test = history.slice(split);

    const mae = i => avg(train.map(r => Math.abs(r.values[i] - r.actual)));
    let trainMAE = mae(0),
      best = 0;
    for (let i = 1; i < names.length; i++) {
      const v = mae(i);
      if (v < trainMAE - 1e-10 ||
        (Math.abs(v - trainMAE) <= 1e-10 &&
          i === BASE)) {
        trainMAE = v;
        best = i;
      }
    }
    const trainBase = mae(BASE);
    const chosen = r => Math.abs(r.values[best] - r.actual);
    const base = r => Math.abs(r.values[BASE] - r.actual);
    const testMAE = avg(test.map(chosen));
    const testBase = avg(test.map(base));
    let wins = 0,
      ties = 0;
    for (const r of test) {
      const d = chosen(r) - base(r);
      if (d < -1e-10) wins++;
      else if (Math.abs(d) <= 1e-10) ties++;
    }
    return {
      name: names[best],
      split,
      cutoff: train[train.length - 1].end,
      trainMAE,
      trainBase,
      testMAE,
      testBase,
      wins,
      ties,
      nTest: test.length
    };
  }

  const errors = {
    zh: {
      size: "超过 128 KiB 上限",
      header: "表头应为 day,prediction",
      count: "必须覆盖全部预测日，每行包含日期和预测值",
      date: "日期无效或不对应",
      dup: "日期重复",
      num: "预测值必须为有限非负数",
      formula: "不允许公式",
      blank: "不允许空白或空行"
    },
    en: {
      size: "Exceeds 128 KiB limit",
      header: "Header must be exactly day,prediction",
      count: "Row count does not match dates",
      date: "Invalid or unmatched date",
      dup: "Duplicate date",
      num: "Prediction must be a finite nonnegative number",
      formula: "Formulas not allowed",
      blank: "Blanks or empty rows not allowed"
    }
  };

  function blindCSV(r) {
    const o = ["day,vol5,vol20,vol60"];
    for (const x of r.history) {
      o.push([x.date, ...[0, 2, 4].map(i => x.values[i])].join(","))
    }
    return o.join("\r\n") + "\r\n"
  }

  function evaluateCSV(r, text, lang = "en") {
    const e = errors[lang] || errors.en;
    const fail = k => {
      throw new Error(e[k])
    };
    if (typeof text !== "string") fail("header");
    if (new TextEncoder().encode(text).length > 131072) fail("size");
    const rows = VB.parse(text, lang);
    if (!rows.length || rows[0].length !== 2 || String(rows[0][0]).trim() !== "day" || String(rows[0][1])
      .trim() !== "prediction") fail("header");
    const hist = r.history;
    const want = new Map(hist.map((x, i) => [String(x.date), i]));
    const got = new Array(hist.length);
    const seen = new Set();
    if (rows.length - 1 !== hist.length) fail("count");
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || row.length !== 2) fail("count");
      const d = String(row[0] ?? "").trim(),
        p = String(row[1] ?? "").trim();
      if (!d || !p) fail("blank");
      if (/^[=@]/.test(p)) fail("formula");
      if (seen.has(d)) fail("dup");
      if (!want.has(d)) fail("date");
      seen.add(d);
      if (!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(p)) fail("num");
      const n = Number(p);
      if (!Number.isFinite(n) || n < 0 || n > 1e120) fail("num");
      got[want.get(d)] = n
    }
    if (seen.size !== hist.length || got.some(x => typeof x !== "number")) fail("count");
    const values = got;
    let mae = 0,
      wins = 0,
      ties = 0;
    for (let i = 0; i < hist.length; i++) {
      const h = hist[i],
        ae = Math.abs(values[i] - h.actual),
        be = Math.abs(h.baseline - h.actual);
      mae += ae;
      if (ae < be - 1e-10) wins++;
      else if (Math.abs(ae - be) <= 1e-10) ties++
    }
    return {
      values,
      mae: mae / hist.length,
      wins,
      ties
    }
  }

  function exportCSV(report, asset, mine = null) {
    const omitBase = xs => xs.filter((v, i) => i !== BASE);
    if (!/^[A-Z]{1,8}$/.test(asset)) asset = "PRIVATE";
    return [
      ["day", "asset", "actual", "baseline", ...omitBase(names), "Ensemble", ...(mine ? ["MyForecast"] :
    [])], ...report.history.map((r, i) => [r.date, asset, r.actual, r.baseline, ...omitBase(r.values), r
        .prediction, ...(mine ? [mine.values[i]] : [])
      ])
    ].map(row => row.join(",")).join("\r\n") + "\r\n";
  }
  return {
    parsePrices,
    recentPath,
    analyze,
    outcome,
    selectionCheck,
    blindCSV,
    evaluateCSV,
    exportCSV,
    MIN
  };
})();
if (typeof module !== "undefined") module.exports = Risk;
