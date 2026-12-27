const CorrBoard = (() => {
  const PAIRS = ['USD-GBP', 'USD-JPY', 'GBP-JPY'];
  const METHODS = ['A', 'B', 'C', 'D'];
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  function compare(rows, pair, base) {
    if (base !== 'A' && base !== 'B' && base !== 'C' && base !== 'M') throw new Error('invalid base');
    if (pair !== 'all' && !PAIRS.includes(pair)) throw new Error('invalid pair');
    if (!Array.isArray(rows)) throw new Error('invalid rows');
    const byDay = new Map();
    for (const r of rows) {
      if (!r || !PAIRS.includes(r.pair)) throw new Error('invalid pair in row');
      if (pair !== 'all' && r.pair !== pair) continue;
      if (typeof r.origin !== 'string' || typeof r.end !== 'string' ||
        !Number.isInteger(r.n) || !isNum(r.actual)) throw new Error('invalid row');
      for (const m of METHODS)
        if (!isNum(r[m])) throw new Error('invalid method ' + m);
      if (!byDay.has(r.origin)) byDay.set(r.origin, new Map());
      const day = byDay.get(r.origin);
      if (day.has(r.pair)) throw new Error('repeated pair on origin');
      day.set(r.pair, r);
    }
    const origins = [...byDay.keys()].sort();
    const sums = {
      A: 0,
      B: 0,
      C: 0,
      M: 0,
      D: 0
    };
    const series = [];
    let cumulative = 0,
      wins = 0;
    for (const origin of origins) {
      const day = byDay.get(origin);
      const pairs = [...day.values()];
      if (pair === 'all' && day.size !== PAIRS.length) throw new Error("missing currency pair");
      const first = pairs[0];
      for (const r of pairs) {
        if (r.end !== first.end || r.n !== first.n) throw new Error('mismatched paired coverage');
      }
      const err = {};
      for (const m of METHODS) err[m] = pairs.reduce((s, r) => s + Math.abs(r[m] - r.actual), 0) / pairs
      .length;
      // Average the forecasts first. Averaging absolute errors is a different benchmark.
      err.M = pairs.reduce((s, r) => s + Math.abs((r.A + r.B + r.C) / 3 - r.actual), 0) / pairs.length;
      const gap = err[base] - err.D;
      if (gap > 0) wins++;
      cumulative += gap;
      for (const m of Object.keys(sums)) sums[m] += err[m];
      series.push({
        origin,
        end: first.end,
        n: first.n,
        errors: err,
        gap,
        cumulative
      });
    }
    if (!series.length) throw new Error('no rows');
    const mae = {};
    for (const m of Object.keys(sums)) mae[m] = sums[m] / series.length;
    return {
      mae,
      series,
      wins
    };
  }
  return {
    compare
  };
})();
if (typeof module !== 'undefined') module.exports = CorrBoard;
