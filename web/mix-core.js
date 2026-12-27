const Mix = (() => {
  "use strict";

  function classroom(rho) {
    if (typeof rho !== "number" || !Number.isFinite(rho) || rho < -1 || rho > 1) {
      throw new RangeError("rho must be a finite number in [-1, 1]");
    }
    return {
      b: 15,
      c: 10,
      sb: 10,
      sc: 5,
      rho
    };
  }

  function at(p, x) {
    if (!p || typeof p !== "object") throw new TypeError("invalid params");
    const {
      b,
      c,
      sb,
      sc,
      rho
    } = p;
    for (const v of [b, c, sb, sc, rho]) {
      if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError("params must be finite numbers");
    }
    if (sb < 0 || sc < 0) throw new RangeError("volatilities must be non-negative");
    if (rho < -1 || rho > 1) throw new RangeError("rho must be in [-1, 1]");
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1) {
      throw new RangeError("x must be a finite number in [0, 1]");
    }
    const ret = x * b + (1 - x) * c;
    const d = x * sb - (1 - x) * sc;
    const vol = Math.sqrt(d * d + 2 * x * (1 - x) * sb * sc * (1 + rho));
    const sharpe = vol < 1e-9 ? null : (ret - 3) / vol;
    return {
      x,
      ret,
      vol,
      sharpe
    };
  }

  // Test both endpoints and the single possible stationary point.
  function best(p) {
    const cands = [at(p, .5), at(p, 0), at(p, 1)];
    const {
      b,
      c,
      sb,
      sc,
      rho
    } = p;
    if (sb < 1e-9 || sc < 1e-9 || rho === -1) return null;
    const vB = sb * sb,
      vC = sc * sc,
      k = rho * sb * sc;
    const A = b - 3,
      D = c - 3;
    const den = A * vC + D * vB - (A + D) * k;
    if (den !== 0 && Number.isFinite(den)) {
      const x = (A * vC - D * k) / den;
      if (Number.isFinite(x) && x > 0 && x < 1) cands.push(at(p, x));
    }

    if (cands.some(r => r.sharpe === null)) return null;
    return cands.reduce((top, r) => {
      const delta = r.sharpe - top.sharpe;
      if (delta > 1e-12) return r;
      if (Math.abs(delta) <= 1e-12 && top.x !== .5 && r.vol < top.vol) return r;
      return top;
    });
  }

  function moments(rows) {
    if (!Array.isArray(rows) || rows.length === 0) throw new RangeError("rows must be a non-empty array");
    const n = rows.length;
    let mb = 0,
      mc = 0;
    for (const r of rows) {
      if (!r || typeof r !== "object" || typeof r.b !== "number" || typeof r.c !== "number") {
        throw new TypeError("each row must have numeric b and c");
      }
      if (!Number.isFinite(r.b) || !Number.isFinite(r.c)) throw new RangeError("returns must be finite");
      mb += r.b;
      mc += r.c;
    }
    mb /= n;
    mc /= n;
    let vb = 0,
      vc = 0,
      cov = 0;
    for (const r of rows) {
      const db = r.b - mb,
        dc = r.c - mc;
      vb += db * db;
      vc += dc * dc;
      cov += db * dc;
    }
    vb /= n;
    vc /= n;
    cov /= n;
    if (vb < 1e-20 || vc < 1e-20) throw new RangeError("zero variance in at least one series");
    const sb = Math.sqrt(vb) * Math.sqrt(252);
    const sc = Math.sqrt(vc) * Math.sqrt(252);
    const rhoRaw = cov / Math.sqrt(vb * vc);
    const rho = Math.abs(rhoRaw) > 1 - 1e-13 ? Math.sign(rhoRaw) : (Math.abs(rhoRaw) < 1e-13 ? 0 : rhoRaw);
    return {
      b: 252 * mb,
      c: 252 * mc,
      sb,
      sc,
      rho
    };
  }

  function parseReturns(text, lang = "en") {
    const zh = lang === "zh",
      fail = m => {
        throw new Error(m)
      };
    if (new TextEncoder().encode(text).length > 2 * 1024 * 1024) fail(zh ? "超过 2 MiB 限制。" :
      "Exceeds 2 MiB limit.");
    const [h, ...lines] = VB.parse(text, lang);
    if (h.map(s => s.trim()).join(",") !== "day,B,C" || h.length !== 3) fail(zh ? "表头须为 day,B,C。" :
      "Header must be day,B,C.");
    const reD = /^\d{4}-\d{2}-\d{2}$/,
      reN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
    const rows = [];
    let prev = null;
    for (let i = 2; i <= lines.length + 1; i++) {
      const p = lines[i - 2];
      if (p.length !== 3) fail(zh ? `第 ${i} 行需要三列。` : `Expected three columns at row ${i}.`);
      const ds = p[0].trim(),
        bs = p[1].trim(),
        cs = p[2].trim();
      if (!reD.test(ds)) fail(zh ? "日期格式须为 YYYY-MM-DD。" : "Expected YYYY-MM-DD.");
      const [y, m, d] = ds.split("-").map(Number);
      const t = Date.UTC(y, m - 1, d),
        dt = new Date(t);
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) fail(zh ?
        `第 ${i} 行日期无效。` : `Row ${i}: invalid date.`);
      if (!reN.test(bs) || !reN.test(cs)) fail(zh ? `第 ${i} 行数值无效。` : `Row ${i}: invalid number.`);
      const b = Number(bs),
        c = Number(cs);
      if (!isFinite(b) || !isFinite(c)) fail(zh ? `第 ${i} 行数值无效。` : `Row ${i}: invalid number.`);
      if (b < -100 || b > 1000 || c < -100 || c > 1000) fail(zh ? `第 ${i} 行超出范围。` : `Row ${i}: out of range.`);
      if (prev !== null && t <= prev) fail(zh ? `第 ${i} 行日期须严格递增。` :
      `Row ${i}: dates must strictly increase.`);
      prev = t;
      rows.push({
        day: ds,
        b,
        c
      });
    }
    if (rows.length < 120 || rows.length > 20000) fail(zh ? "行数须为 120 至 20000。" :
      "Row count must be 120 to 20000.");
    return rows;

  }
  // A teaching series with controlled moments. Both halves span a whole number
  // of sine/cosine cycles, so their means, variances and correlation are exact.
  function demoReturns() {
    const rows = [],
      d = new Date("2023-01-02T00:00:00Z");
    for (let i = 0; i < 504; i++) {
      while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
      const t = (i % 252) * 2 * Math.PI * 17 / 252,
        u = Math.SQRT2 * Math.sin(t),
        v = Math.SQRT2 * Math.cos(t);
      const shock = i < 252 ? v : .8 * u + .6 * v;
      rows.push({
        day: d.toISOString().slice(0, 10),
        b: 15 / 252 + 10 * u / Math.sqrt(252),
        c: 10 / 252 + 5 * shock / Math.sqrt(252)
      });
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return rows;
  }

  function demoCSV() {
    return ["day,B,C", ...demoReturns().map(r => [r.day, r.b, r.c].join(","))].join("\r\n") + "\r\n"
  }

  function compare(rows) {
    const split = Math.floor(rows.length / 2);
    const train = moments(rows.slice(0, split)),
      pick = best(train);
    const later = moments(rows.slice(split));
    return {
      train,
      pick,
      later,
      fixed: pick ? at(later, pick.x) : null,
      equal: at(later, .5),
      split
    };
  }
  return {
    classroom,
    at,
    best,
    moments,
    compare,
    parseReturns,
    demoCSV,
    demoReturns
  }
})();
if (typeof module !== "undefined") module.exports = Mix;
