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

  function parse(text, lang, monitorMode=false) {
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
      const withDates=monitorMode && (rows[0] || row)[1]==="known_day";
      if (row.length >= (withDates ? 25 : 24))
        err("Too many columns.", "列数超限。", lang);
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

  function groupForecasts([header, ...rows], lang) {
    if (header.slice(0, 4).join(",") !== "day,asset,actual,baseline" ||
      header.length < 5 || !rows.length || header.some(v => !validName(v)) ||
      new Set(header.map(v => v.toLowerCase())).size !== header.length)
      err("Use day,asset,actual,baseline and 1–20 unique model names.",
        "需要 day,asset,actual,baseline 和 1 至 20 个不重复的模型名。", lang);
    const names = header.slice(3),
      groups = new Map();
    for (const [index, row] of rows.entries()) {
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
    return {keys, days, names, count: rows.length};
  }

  // Reuse the lab's validation and aggregation. The monitor computes uncertainty
  // only on the selected periods, never on future observations.
  function monitor(text, lang) {
    const table=parse(text,lang,true);
    const known=new Map();
    if (table[0][1]==="known_day") {
      table[0].splice(1,1);
      for (let i=1;i<table.length;i++) {
        const [day,date]=table[i];
        if (!isDate(date) || date<day || (known.has(day) && known.get(day)!==date))
          err("Invalid or conflicting known_day at row "+(i+1),
            "结果日期早于预测日、无效或同日不一致，第 "+(i+1)+" 行",lang);
        known.set(day,date);
        table[i].splice(1,1);
      }
      let last="";
      for (const day of [...known.keys()].sort()) {
        if (known.get(day)<last)
          err("known_day must be nondecreasing by forecast date.",
            "按预测日排序后，结果日期不能倒退。",lang);
        last=known.get(day);
      }
    }
    if (table[0].length === 2 && table[0][0]==="day" && table[0][1]==="rank_ic") {
      if (table.length<2 || table.length>15001)
        err("Use 1 to 15,000 Rank IC dates.", "请提供 1 到 15,000 个 Rank IC 日期。",lang);
      const seen=new Set(), rows=[];
      const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
      for (let i=1; i<table.length; i++) {
        const [day,raw]=table[i], value=Number(raw);
        if (table[i].length!==2 || !isDate(day) || seen.has(day))
          err("Check date, duplicate or columns at row "+(i+1), "日期有误、重复或列数不符，第 "+(i+1)+" 行",lang);
        if (!number.test(raw.trim()) || !(value>=-1 && value<=1))
          err("Expected Rank IC from -1 to 1 at row "+(i+1), "Rank IC 应在 −1 到 1 之间，第 "+(i+1)+" 行",lang);
        const r={day,gain:value};
        if (known.size) r.known=known.get(day);
        rows.push(r);
        seen.add(day);
      }
      rows.sort((a,b)=>a.day<b.day?-1:1);
      return {ic:true, names:["Rank IC"], daily:()=>rows};
    }
    const {keys,days,names}=groupForecasts(table,lang);
    const gaps=names.slice(1).map((_,m)=>Float64Array.from(days,d=>dailyGain(d,m+1)));
    const daily=makeDaily(keys,gaps);
    // Preserve the gain-only interface for existing consumers.
    const paired=m=>daily(m).map((r,i)=>({
      ...r, known:known.get(r.day), baseMAE:days[i].abs[0]/days[i].count, modelMAE:days[i].abs[m+1]/days[i].count
    }));
    return {ic:false, names:names.slice(1), daily, paired};
  }

  function score(text, block = 20, lang = "en") {
    if (!Number.isInteger(block) || block < 1) err("Invalid block length.", "分块长度无效。", lang);
    const {keys, days, names, count} = groupForecasts(parse(text,lang),lang);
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
      observations: count,
      start: keys[0],
      end: keys[keys.length - 1],
      block,
      models
    };
    // Do not change the enumerable score schema or model exports.
    return Object.defineProperty(result, "daily", {value: makeDaily(keys, gaps)});
  }
  function makeDaily(keys, gaps) {
    return m => keys.map((day, i) => ({day, gain: gaps[m][i]}));
  }
  window.VB = {
    parse,
    monitor,
    pairedDays,
    makeDaily,
    score
  };
})();
