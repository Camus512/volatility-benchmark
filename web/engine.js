(function() {
  "use strict";
  var MAX_BYTES = 6 * 1024 * 1024,
    MAX_ROWS = 150001,
    MAX_FIELD = 4096;

  function err(en, zh, lang) {
    throw new Error(lang === "zh" ? zh : en);
  }

  function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4),
      m = +s.slice(5, 7),
      d = +s.slice(8, 10);
    if (y < 1 || m < 1 || m > 12 || d < 1) return false;
    var dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30,
      31, 30, 31
    ][m - 1];
    return d <= dim;
  }

  function parse(text, lang) {
    lang = lang || "en";
    if (typeof text !== "string") err("Input must be a string.", "输入必须为字符串。", lang);
    if (new TextEncoder().encode(text).length > MAX_BYTES) err("File exceeds 6 MiB cap.", "文件超过 6 MiB 上限。",
      lang);
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [],
      row = [],
      field = "",
      inQ = false,
      i = 0,
      n = text.length,
      c;

    function endField() {
      if (row.length >= 24) err("Too many columns.", "列数超限。", lang);
      row.push(field);
      field = "";
    }

    function endRow() {
      endField();
      rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS) err("Row count exceeds cap.", "行数超过上限。", lang);
    }
    while (i < n) {
      c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          if (i + 1 < n && ![",", "\r", "\n"].includes(text[i + 1])) err(
            "Unexpected text after closing quote.", "闭合引号后有多余字符。", lang);
          inQ = false;
          i++;
          continue;
        }
        field += c;
        if (field.length > MAX_FIELD) err("Field too long.", "字段过长。", lang);
        i++;
        continue;
      }
      if (c === '"') {
        if (field.length !== 0) err("Unescaped quote in field.", "字段中存在未转义的引号。", lang);
        inQ = true;
        i++;
        continue;
      }
      if (c === ",") {
        endField();
        i++;
        continue;
      }
      if (c === "\r" || c === "\n") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        endRow();
        i++;
        continue;
      }
      field += c;
      if (field.length > MAX_FIELD) err("Field too long.", "字段过长。", lang);
      i++;
    }
    if (inQ) err("Unterminated quoted field.", "引号字段未闭合。", lang);
    if (field.length !== 0 || row.length !== 0 || text.endsWith('"')) endRow();
    if (rows.length === 0) err("Empty input.", "输入为空。", lang);
    return rows;
  }

  function validName(s) {
    return /^[A-Za-z][A-Za-z0-9._-]{0,31}$/.test(s);
  }

  function num(s, lang, where) {
    if (s.trim() === "" || !/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s.trim())) err(
      "Non-numeric value at " + where + ".", "在 " + where + " 处存在非数值。", lang);
    var v = +s;
    if (!Number.isFinite(v) || v < 0 || v > 1e120) err("Value must be finite and nonnegative at " + where +
      ".", "在 " + where + " 处数值必须有限且非负。", lang);
    return v;
  }

  // Paired circular block bootstrap. Reuse starting dates across all methods.
  function intervals(days, block, names) {
    const n = days.length,
      B = 2000,
      results = names.map(() => null);
    if (n < 2 * block) return results;
    let seed = 20231227;

    function start() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor(seed / 4294967296 * n);
    }
    for (let m = 1; m < names.length; m++) {
      seed = 20231227;
      const prefix = new Float64Array(n + block + 1);
      for (let i = 0; i < n + block; i++) {
        const row = days[i % n];
        prefix[i + 1] = prefix[i] + (row.abs[0] - row.abs[m]) / row.count;
      }
      const draws = new Float64Array(B);
      for (let b = 0; b < B; b++) {
        let sum = 0;
        for (let k = 0; k < n; k += block) {
          const j = start();
          sum += prefix[j + Math.min(block, n - k)] - prefix[j];
        }
        draws[b] = sum / n;
      }
      draws.sort();

      function quantile(q) {
        const x = q * (B - 1),
          i = Math.floor(x);
        return draws[i] + (draws[i + 1] - draws[i]) * (x - i);
      }
      results[m] = [quantile(.025), quantile(.975)];
    }
    return results;
  }

  function dailyGain(day, m) {
    return (day.abs[0] - day.abs[m]) / day.count;
  }

  function pairedDays(gaps) {
    let wins = 0, losses = 0, ties = 0, sumWin = 0, sumLoss = 0;
    for (const gap of gaps) {
      if (gap > 0) { wins++; sumWin += gap; }
      else if (gap < 0) { losses++; sumLoss += -gap; }
      else { ties++; }
    }
    return {
      wins, losses, ties,
      meanWin: wins ? sumWin / wins : null,
      meanLoss: losses ? sumLoss / losses : null
    };
  }

  function score(text, block = 20, lang = "en", single = false) {
    if (!Number.isInteger(block) || block < 1) err("Invalid block length.", "分块长度无效。", lang);
    const [header, ...rows] = parse(text, lang);
    if (single && (header.length !== 5 || header.slice(0,4).join(",") !== "day,asset,actual,baseline"))
      err("Use exactly five columns: day,asset,actual,baseline and one preselected model.",
        "请只保留五列：day、asset、actual、baseline 和一个事先选好的模型。", lang);
    if (header.slice(0, 4).join(",") !== "day,asset,actual,baseline" ||
      header.length < 5 || !rows.length || header.some(v => !validName(v)) ||
      new Set(header.map(v => v.toLowerCase())).size !== header.length)
      err("Use day,asset,actual,baseline and 1–20 unique model names.",
        "需要 day,asset,actual,baseline 和 1 至 20 个不重复的模型名。", lang);
    const names = header.slice(3),
      groups = new Map();
    // Use a stable summation order for the same assets, keeping source record
    // numbers for validation errors when a file is shuffled.
    const indexed = Array.from(rows.entries());
    indexed.sort(([,a], [,b]) => {
      if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
      const x = (a[1] || "").trim(), y = (b[1] || "").trim();
      return x === y ? 0 : x < y ? -1 : 1;
    });
    for (const [index, row] of indexed) {
      const line = index + 2,
        date = row[0],
        asset = (row[1] || "").trim();
      if (row.length !== header.length || !isDate(date) || !asset)
        err("Invalid date, asset or column count at record " + line, "日期、资产或列数错误，第 " + line + " 条记录。",
        lang);
      if (!groups.has(date)) groups.set(date, {
        count: 0,
        ids: new Set(),
        abs: names.map(() => 0),
        sq: names.map(() => 0)
      });
      const day = groups.get(date);
      if (day.ids.has(asset)) err("Duplicate day and asset at record " + line, "日期和资产组合重复，第 " + line +
        " 条记录。", lang);
      day.ids.add(asset);
      day.count++;
      const actual = num(row[2], lang, line + "/3");
      names.forEach((_, m) => {
        const loss = Math.abs(num(row[m + 3], lang, line + "/" + (m + 4)) - actual);
        day.abs[m] += loss;
        day.sq[m] += loss * loss;
      });
    }
    const keys = [...groups.keys()].sort(),
      days = keys.map(k => groups.get(k));
    if (keys.length > 15000) err("Limit 15,000 distinct dates.", "最多支持 15,000 个日期。", lang);
    const ci = intervals(days, block, names);
    const mean = (m, k) => days.reduce((s, d) => s + d[k][m] / d.count, 0) / days.length;
    const base = mean(0, "abs");
    const gaps = names.map((_, m) => Float64Array.from(days, d => dailyGain(d, m)));
    const models = names.map((name, m) => {
      const mae = mean(m, "abs"),
        gain = base - mae,
        pct = gain / base * 100;
      return {
        name,
        mae,
        rmse: Math.sqrt(mean(m, "sq")),
        gain,
        pct: Number.isFinite(pct) ? pct : null,
        paired: pairedDays(gaps[m]),
        ci: ci[m]
      };
    });
    const result = {
      days: days.length,
      observations: rows.length,
      start: keys[0],
      end: keys[keys.length - 1],
      block,
      models
    };
    if (single) result.longInterval = intervals(days, 40, names)[1];
    // Do not change the enumerable score schema or model exports.
    return Object.defineProperty(result, "daily", {value: makeDaily(keys, gaps)});
  }
  function makeDaily(keys, gaps) {
    return m => keys.map((day, i) => ({day, gain: gaps[m][i]}));
  }
  window.VB = {
    parse,
    pairedDays,
    makeDaily,
    score
  };
})();
