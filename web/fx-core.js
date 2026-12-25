(function() {
  "use strict";
  const DAY = 86400000;

  function round(r) {
    if (!Number.isInteger(r) || r < 1 || r > 8) throw RangeError("unknown round");
    const close = Date.UTC(2027, 0, 4) + (r - 1) * 7 * DAY;
    const open = r === 1 ? Date.UTC(2026, 11, 25) : close - 7 * DAY;
    const dates = [];
    for (let ms = close; dates.length < 21; ms += DAY) {
      const d = new Date(ms),
        weekday = d.getUTCDay();
      if (weekday !== 0 && weekday !== 6) dates.push(d.toISOString().slice(0, 10));
    }
    return {
      open,
      close,
      dates,
      end: Date.parse(dates[20] + "T00:00:00Z") + DAY
    };
  }
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  function brier(p, y) {
    if (!isNum(p) || p < 0 || p > 1) throw new RangeError('invalid p');
    if (y !== 0 && y !== 1) throw new RangeError('invalid y');
    return (p - y) ** 2;
  }

  function vol(prices) {
    if (!Array.isArray(prices) || prices.length !== 21) throw new RangeError('need 21 prices');
    const r = [];
    for (let i = 0; i < 21; i++)
      if (!isNum(prices[i]) || prices[i] <= 0) throw new RangeError('invalid price');
    for (let i = 1; i < 21; i++) r.push(prices[i] / prices[i - 1] - 1);
    const m = r.reduce((a, b) => a + b, 0) / 20;
    const v = r.reduce((a, b) => a + (b - m) ** 2, 0) / 20;
    return 10000 * Math.sqrt(v);
  }

  function consensus(pcts) {
    if (!Array.isArray(pcts) || pcts.length === 0) return null;
    let s = 0;
    for (const p of pcts) {
      if (!Number.isInteger(p) || p < 0 || p > 100) throw new RangeError('invalid pct');
      s += p;
    }
    return s / pcts.length;
  }

  function board(entries, results) {
    if (!Array.isArray(entries)) throw new TypeError('entries must be array');
    if (!results || typeof results !== 'object' || Array.isArray(results)) throw new TypeError(
      'bad results');
    const seen = new Set(),
      users = new Map(),
      markets = Object.keys(results);
    for (const [m, y] of Object.entries(results))
      if (y !== 0 && y !== 1) throw new RangeError('invalid outcome ' + m);
    for (const e of entries) {
      if (!e || typeof e.login !== 'string' || typeof e.market !== 'string') throw new TypeError(
        'bad entry');
      if (!Number.isInteger(e.pct) || e.pct < 0 || e.pct > 100) throw new RangeError('invalid pct');
      const k = e.login + '\u0000' + e.market;
      if (seen.has(k)) throw new RangeError('duplicate ' + k);
      seen.add(k);
      if (!users.has(e.login)) users.set(e.login, new Map());
      users.get(e.login).set(e.market, e.pct / 100);
    }
    const total = markets.length,
      out = [];
    for (const [login, m] of users) {
      let n = 0,
        loss = 0;
      for (const mk of markets) {
        if (m.has(mk)) {
          n++;
          loss += brier(m.get(mk), results[mk]);
        } else loss += brier(0.5, results[mk]);
      }
      if (n === 0) continue;
      out.push({
        login,
        n,
        total,
        mean_brier: loss / total,
        coverage: n / total
      });
    }
    out.sort((a, b) => a.mean_brier - b.mean_brier || b.coverage - a.coverage || (a.login < b.login ? -1 : a
      .login > b.login ? 1 : 0));
    return out;
  }
  const CURRENCIES = ["USD", "JPY", "GBP"];
  const THRESHOLD = [30, 40, 16];

  function settle(r, quotes, now) {
    const {
      open,
      dates
    } = round(r);
    const lastDay = Date.parse(dates[dates.length - 1] + "T00:00:00Z");
    if (!Number.isFinite(now) || now < lastDay + DAY) return null;
    const series = CURRENCIES.map(c => {
      const prices = dates.map(d => {
        const v = quotes.get(`${c}:${d}`);
        return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
      });
      return prices.every(p => p !== undefined) ? prices : null;
    });
    if (series.some(s => s === null)) return null;
    const values = series.map(s => {
      const v = vol(s);
      return typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(6)) : NaN;
    });
    if (values.some(Number.isNaN)) return null;
    return {
      values,
      outcomes: values.map((v, i) => (v > THRESHOLD[i] ? 1 : 0))
    };
  }
  const TITLE = /^VBFX1 R0([1-8]) (100|[1-9]?\d) (100|[1-9]?\d) (100|[1-9]?\d)$/;

  function parseTitle(s) {
    if (typeof s !== "string" || s.length > 64) return null;
    const m = TITLE.exec(s);
    if (!m || m[0] !== s) return null;
    return {
      r: +m[1],
      pcts: [+m[2], +m[3], +m[4]]
    };
  }

  function tickets(issues) {
    const out = [],
      seen = new Map();
    if (!Array.isArray(issues)) return out;
    const rows = [];
    for (const it of issues) {
      if (!it || typeof it !== "object" || it.pull_request !== undefined) continue;
      const u = it.user,
        t = parseTitle(it.title),
        n = it.number,
        ts = it.created_at;
      if (!t || !u || typeof u !== "object" || u.type !== "User" || !Number.isSafeInteger(u.id) || u.id <=
        0 ||
        typeof u.login !== "string" || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(u.login) || u.login
        .includes("--") ||
        !Number.isSafeInteger(n) || n <= 0 || typeof ts !== "string" || ts.length > 60) continue;
      const time = Date.parse(ts);
      if (!Number.isFinite(time) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/
        .test(ts)) continue;
      if (new Date(time).toISOString().slice(0, 10) !== ts.slice(0, 10)) continue;
      const w = round(t.r);
      if (time < w.open || time >= w.close) continue;
      rows.push({
        r: t.r,
        pcts: t.pcts,
        id: u.id,
        login: u.login,
        number: n,
        time
      });
    }
    rows.sort((a, b) => a.time - b.time || a.number - b.number);
    for (const x of rows) {
      if (!seen.has(x.id)) seen.set(x.id, new Set());
      const s = seen.get(x.id);
      if (s.has(x.r)) continue;
      s.add(x.r);
      out.push(x);
    }
    return out;
  }

  function getOriginal(issues, events) {
    const renamed = new Map(),
      transfers = new Set();
    for (const e of events) {
      if (!["renamed", "transferred"].includes(e.event)) continue;
      const n = e.issue?.number;
      if (!Number.isSafeInteger(n)) throw Error("Incomplete event");
      if (e.event === "transferred") transfers.add(n);
      else {
        if (!Number.isSafeInteger(e.id) || typeof e.rename?.from !== "string" || typeof e.rename?.to !==
          "string")
          throw Error("Incomplete title history");
        if (!renamed.has(n)) renamed.set(n, []);
        renamed.get(n).push(e);
      }
    }
    const out = [];
    for (const i of issues) {
      if (transfers.has(i.number) || i.pull_request) continue;
      let title = i.title;
      for (const e of (renamed.get(i.number) || []).sort((a, b) => b.id - a.id)) {
        if (title !== e.rename.to) throw Error("Title history changed while loading");
        title = e.rename.from;
      }
      out.push({
        ...i,
        title
      });
    }
    return out;
  }

  function parseRates(csv) {
    // Required fields precede the descriptive, potentially quoted CSV fields.
    const [header, ...lines] = csv.trim().split(/\r?\n/);
    const fields = header.replace(/^\ufeff/, "").split(",").slice(0, 9).join(",");
    if (fields !== "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS")
      throw Error("Unexpected ECB schema");
    const quotes = new Map();
    for (const line of lines) {
      if (!line.trim()) continue;
      const [ticker, f, c, denom, ty, suffix, d, value, status] = line.split(",", 10);
      if (!CURRENCIES.includes(c) || ticker !== ["EXR", "D", c, "EUR", "SP00", "A"].join(".") ||
        f !== "D" || denom !== "EUR" || ty !== "SP00" || suffix !== "A" || !/^\d{4}-\d{2}-\d{2}$/.test(d))
        throw Error("Unexpected series");
      if (status !== "A" || !/^\d+(\.\d+)?$/.test(value) || !(+value > 0) || !Number.isFinite(+value))
        continue;
      if (quotes.has(c + ":" + d)) throw Error("Duplicate ECB row");
      quotes.set(c + ":" + d, +value);
    }
    return quotes;
  }

  function leaderboard(data, settled) {
    const ids = new Map(),
      answers = {},
      entries = [];
    for (const [r, result] of settled) {
      result.outcomes.forEach((y, i) => {
        answers[r + "-" + i] = y;
      });
    }
    for (const ticket of data) {
      ids.set(String(ticket.id), ticket.login);
      ticket.pcts.forEach((pct, i) => entries.push({
        login: String(ticket.id),
        market: ticket.r + "-" + i,
        pct
      }));
    }
    return board(entries, answers).map(item => ({
        ...item,
        id: item.login,
        login: ids.get(item.login)
      }))
      .sort((a, b) => a.mean_brier - b.mean_brier || b.n - a.n || a.login.localeCompare(b.login, "en"));
  }
  const fx = {
    round,
    settle,
    tickets,
    getOriginal,
    parseTitle,
    parseRates,
    board,
    leaderboard,
    brier,
    vol,
    consensus,
    CURRENCIES,
    THRESHOLD
  };
  if (typeof module === "object" && module.exports) module.exports = fx;
  else window.FX = fx;
})();
