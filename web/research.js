/* Compare local extension aggregates only against the corresponding CSI protocol.
   Matching public controls is a consistency check, never a verification of model provenance. */
(function() {
  "use strict";
  const header = "day,pool,model,n,naive,full,full_mse,full_negative,ablated,ablated_mse,ablated_negative";

  function compare(csv, manifest, lang = "en") {
    const fail = (e, z) => {
      throw new Error(lang === "zh" ? z : e);
    };
    const [columns, ...rows] = VB.parse(csv, lang);
    const expected = new Map(manifest.dates.map(([d, p, n, v]) => [d + "/" + p, [n, v]]));
    if (columns.join(",") !== header || columns.length !== 11 || rows.length !== 1968 || expected.size !==
      1968)
      fail("Expected all 1,968 pool-days in extension.py format.",
        "请使用 extension.py 生成的全部 1,968 个股票池与日期组合。");
    const name = rows[0][2];
    const localLoss = new Map();
    if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(name) || ["naive", "baseline", ...manifest.models.map(m => m
        .name.toLowerCase())].includes(name.toLowerCase()))
      fail("Use a new model name, distinct from the 15 published methods.", "请使用与已发表的 15 种算法不同的新模型名。");
    let abs = 0,
      sq = 0,
      noD = 0,
      obs = 0;
    for (const [i, r] of rows.entries()) {
      const key = r[0] + "/" + r[1],
        ref = expected.get(key);
      const bad = () => fail("Invalid control, coverage or loss at record " + (i + 2) + ".", "第 " + (i +
        2) + " 条记录的样本、基准或误差无效。");
      if (!ref || r[2] !== name || r.length !== 11 || !/^\d{4}-\d\d-\d\d$/.test(r[0]) ||
        !r.slice(3).every(s => /^\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(s) && Number(s) <= 1e120)) bad();
      const [n, naive, mae, mse, neg, a, b, c] = r.slice(3).map(Number);
      if (n !== ref[0] || Math.abs(naive - ref[1]) > 1e-9 ||
        ![neg, c].every(k => Number.isInteger(k) && k <= n) || [
          [mae, mse],
          [a, b]
        ].some(([x, y]) => y + 1e-7 < x * x || y > n * x * x + 1e-7)) bad();
      expected.delete(key);
      localLoss.set(key, mae);
      obs += n;
      abs += mae;
      sq += mse;
      noD += a;
    }
    if (expected.size || obs !== 1145933) fail("Incomplete historical coverage.", "历史样本不完整。");
    const methods = [...manifest.models, {
      name,
      mae: abs / rows.length,
      rmse: Math.sqrt(sq / rows.length),
      noD: noD / rows.length
    }];
    const ref = methods.findIndex(m => m.name === "OLS");
    const base = methods[ref].mae;
    // Equal weight per pool within date, consistent with the historical study.
    const {days, values} = manifest.dailyMAE;
    const local = days.map(day => ["csi1000", "csi300", "csi500"]
      .reduce((sum, pool) => sum + localLoss.get(day+"/"+pool), 0) / 3);
    const gaps = [...values, local].map(series =>
      series.map((loss, i) => values[ref][i] - loss));
    const models = methods.map((m, i) => ({
      ...m,
      paired: VB.pairedDays(gaps[i]),
      gain: base - m.mae,
      pct: 100 * (base - m.mae) / base,
      ci: null
    }));
    const result = {
      days: 656,
      observations: obs,
      start: "2024-01-02",
      end: "2026-11-18",
      block: null,
      models,
      local: name
    };
    return Object.defineProperty(result, "daily", {value: VB.makeDaily(days, gaps)});
  }
  window.Research = {
    compare
  };
})();
