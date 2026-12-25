(function() {
  "use strict";

  function makeLCG(seed) {
    var s = seed >>> 0;
    return function() {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      return s / 4294967296;
    };
  }
  // Box-Muller standard normal innovations.

  const random = makeLCG(20231227);
  const noise = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const series = Array.from({
    length: 4
  }, () => []);
  let state = 0;
  for (let t = 0; t < 240; t++) {
    state = .95 * state + .11 * noise() + (random() < .027 ? .58 : 0);
    const shock = noise();
    series.forEach((r, j) => r.push((75 + 22 * j) * Math.exp(state) * (.6 * shock + .8 * noise())));
  }
  // Returns are simulated in bp. Every feature stops at t, the target starts at t+1.
  function vol(r, start, n) {
    const x = r.slice(start, start + n),
      mean = x.reduce((a, b) => a + b, 0) / n;
    return Math.sqrt(x.reduce((s, v) => s + (v - mean) ** 2, 0) / n).toFixed(6);
  }
  const panel = [];
  for (let t = 59; t < 219; t++) {
    const date = new Date(Date.UTC(2024, 0, t - 58)).toISOString().slice(0, 10);
    series.forEach((r, j) => panel.push([date, "SYN" + (j + 1), ...([5, 20, 60].map(n => vol(r, t - n + 1,
      n))), vol(r, t + 1, 20)]));
  }
  const csv = rows => rows.map(r => r.join(",")).join("\n") + "\n";
  const features = () => csv([
    ["day", "asset", "v5", "v20", "v60"], ...panel.map(row => row.slice(0, 5))
  ]);
  // Integer micro-bp arithmetic keeps percentage blends reproducible in Python.
  function example(recipes) {
    const header = ["day", "asset", ...recipes.map(r => r.name)];
    return csv([header, ...panel.map(([day, a, x, y, z]) => {
      const micro = [x, y, z].map(v => Math.round(+v * 1e6));
      return [day, a, ...recipes.map(({
        weights
      }) => {
        const units = weights.reduce((sum, w, i) => sum + w * micro[i], 0);
        return (Math.round(units / 100) / 1e6).toFixed(6);
      })];
    })]);
  }

  function join(text, lang = "en") {
    const [header, ...rows] = VB.parse(text, lang), supplied = new Map();
    const fail = () => {
      throw Error(lang === "zh" ? "请保留全部 640 个日期与资产组合各一次，前两列为 day,asset，后面仅填预测。" :
        "Keep all 640 day,asset pairs exactly once. Include only model forecasts after the keys.");
    };
    if (header[0] !== "day" || header[1] !== "asset" || header.length < 3 || header.length > 22 || rows
      .length !== panel.length) fail();
    for (const r of rows) {
      const key = JSON.stringify(r.slice(0, 2));
      if (r.length !== header.length || supplied.has(key)) fail();
      supplied.set(key, r.slice(2));
    }
    const out = [
      ["day", "asset", "actual", "baseline", ...header.slice(2)]
    ];
    for (const [day, a, , base, , actual] of panel) {
      const values = supplied.get(JSON.stringify([day, a]));
      if (!values) fail();
      out.push([day, a, actual, base, ...values]);
    }
    return out.map(row => row.map(v => '"' + v.replaceAll('"', '""') + '"').join(",")).join("\n");
  }
  window.Challenge = {
    features,
    example,
    join
  };
})();
