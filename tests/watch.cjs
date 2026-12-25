'use strict';
global.window = global;
require('../web/engine.js');
global.Risk = require('../web/risk-core.js');
const Watch = require('../web/watch-core.js');
const {
  test
} = require('node:test');
const assert = require('node:assert/strict');

// Deterministic synthetic series: UTC dates, sine-shaped closes.
function series(n, {
  start = Date.UTC(2020, 0, 1),
  seed = 1
} = {}) {
  const rows = [];
  let d = new Date(start),
    c = 100 + seed;
  for (let k = 0; k < n; k++) {
    c = Math.max(5, c * (1 + 0.012 * Math.sin(k * 0.37 + seed) + 0.004 * Math.cos(k * 1.13)));
    rows.push({
      date: d.toISOString().slice(0, 10),
      close: +c.toFixed(4)
    });
    d = new Date(d.getTime() + 86400000);
  }
  return rows;
}
const rowsN = (n) => series(n, {
  seed: 7
});
const popSD = (xs) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const dayOffset = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') + days * 86400000).toISOString().slice(0,
  10);

test('defaults and exported surface', () => {
  assert.deepEqual(Watch.parse(null).symbols, ['NVDA', 'AAPL', 'MSFT']);
  assert.equal(Watch.symbols.length, 19);
  assert.equal(new Set(Watch.symbols).size, 19);
  for (const k of ['parse', 'snapshot', 'mark', 'state', 'csv']) assert.equal(typeof Watch[k], 'function');
});

test('parse sanitizes malformed JSON and untrusted marks', () => {
  const bad = Watch.parse('{not json');
  assert.ok(Array.isArray(bad.symbols) && bad.symbols.length <= 8);
  for (const s of bad.symbols) assert.ok(Watch.symbols.includes(s));
  assert.ok(bad.limit === 70 || bad.limit === 80 || bad.limit === 90 || bad.limit === 95);
  const r = Watch.parse(JSON.stringify({
    symbols: ['NVDA', 'EVIL', 'AAPL', 'NVDA', '<script>', '__proto__', 'MSFT', 'X1', 'X2', 'X3'],
    limit: 123,
    marks: {
      NVDA: {
        date: '2021-01-04',
        baseline: 1.2,
        prediction: 1.5,
        percentile: 55,
        extra: 'drop',
        inject: true
      },
      EVIL: {
        date: '2021-01-04',
        baseline: 1,
        prediction: 1,
        percentile: 50
      },
      AAPL: 'garbage',
      MSFT: {
        date: 12345,
        baseline: 'nan',
        prediction: null,
        percentile: 500
      },
      __proto__: {
        date: '2021-01-04',
        percentile: 99
      },
    },
  }));
  assert.ok(r.symbols.length <= 8);
  for (const s of r.symbols) assert.ok(Watch.symbols.includes(s), s);
  assert.ok(r.symbols.includes('NVDA') && r.symbols.includes('AAPL'));
  assert.ok(!r.symbols.includes('EVIL'));
  assert.equal(r.limit, 80); // 123 not allowed -> default/in-range
  assert.deepEqual(Watch.mark({
    date: '2021-01-04',
    baseline: 1.2,
    prediction: 1.5,
    percentile: 55,
    extra: 1,
    stale: true
  }), {
    date: '2021-01-04',
    baseline: 1.2,
    prediction: 1.5,
    percentile: 55
  });
  assert.ok(!('EVIL' in r.marks));
  const nv = r.marks.NVDA;
  assert.deepEqual(Object.keys(nv).sort(), ['baseline', 'date', 'percentile', 'prediction']);
  assert.equal(Object.getPrototypeOf(r.marks), Object.prototype, 'no prototype pollution');
});

test('snapshot requires 321 rows and matches Risk.analyze / Risk.outcome', () => {
  const n = 360;
  const rows = rowsN(n);
  const i = n - 1;
  const expected = Risk.analyze(rows, i);
  const snap = Watch.snapshot(rows, null, Date.parse(rows[i].date + 'T12:00:00Z'));
  for (const k of ['date', 'baseline', 'prediction', 'percentile']) assert.deepEqual(snap[k], expected[k], k);
  assert.equal(snap.future, false);
  assert.equal(snap.stale, false);
  assert.equal(snap.missing, false);
  assert.equal(snap.actual, null);
  assert.equal(snap.end, null);
  assert.throws(() => Watch.snapshot(rows.slice(0, 320)));
  const first = Watch.snapshot(rows.slice(0, 321));
  assert.equal(first.prev, null);
  assert.ok(Watch.snapshot(rows.slice(0, 326)).prev);
  assert.equal(snap.trail.length, 30);
});

test('trail is 30 chronological population SDs of 20 simple-return % points', () => {
  const rows = rowsN(360);
  const snap = Watch.snapshot(rows, null);
  assert.equal(snap.trail.length, 30);
  const ret = (k) => ((rows[k].close - rows[k - 1].close) / rows[k - 1].close) * 100;
  for (let t = 0; t < 30; t++) {
    const endIdx = rows.length - 1 - (29 - t);
    const win = [];
    for (let k = endIdx - 19; k <= endIdx; k++) win.push(ret(k));
    assert.ok(Math.abs(snap.trail[t] - popSD(win)) < 1e-9, `trail[${t}]`);
  }
});

test('prev is exact 5-session shift risk', () => {
  const n = 360,
    rows = rowsN(n),
    i = n - 1;
  const snap = Watch.snapshot(rows, null);
  const p = Risk.analyze(rows, i - 5);
  assert.equal(snap.prev.date, p.date);
  assert.equal(snap.prev.baseline, p.baseline);
  assert.equal(snap.prev.percentile, p.percentile);
});

test('mark age, maturity at 19/20/21, no peeking, missing date', () => {
  const rows = rowsN(420);
  for (const k of [15, 19]) {
    const m = rows.length - 1 - k;
    const mark = {
      date: rows[m].date,
      baseline: 1,
      prediction: 2,
      percentile: 50
    };
    const s = Watch.snapshot(rows, mark, Date.parse(rows.at(-1).date + 'T12:00:00Z'));
    assert.equal(s.age, k);
    assert.equal(s.actual, null, `no peeking at ${k}`);
    assert.equal(s.end, null);
  }
  const mature = rows.length - 1 - 20;
  const mark = {
    date: rows[mature].date,
    baseline: 1,
    prediction: 2,
    percentile: 50
  };
  const s20 = Watch.snapshot(rows, mark, Date.parse(rows.at(-1).date + 'T12:00:00Z'));
  assert.equal(s20.age, 20);
  assert.notEqual(s20.actual, null);
  assert.notEqual(s20.end, null);
  assert.equal(s20.future, false);
  const s21 = Watch.snapshot(series(421, {
    seed: 7
  }), mark, Date.parse(rows.at(-1).date + 'T12:00:00Z') + 86400000);
  assert.notEqual(s21.actual, null);
  const missing = Watch.snapshot(rows, {
    date: '1999-01-01',
    baseline: 1,
    prediction: 1,
    percentile: 50
  });
  assert.equal(missing.missing, true);
  assert.equal(missing.age, null);
});

test('future mark (ends after today UTC) and UTC 7-day stale limit', () => {
  const rows = rowsN(360);
  const last = rows.at(-1).date;
  const mark = {
    date: last,
    baseline: 1,
    prediction: 1,
    percentile: 50
  };
  const future = Watch.snapshot(rows, mark, Date.parse(dayOffset(last, -1)));
  assert.equal(future.future, true);
  const edge = Watch.snapshot(rows, mark, Date.parse(dayOffset(last, 7) + 'T00:00:00Z'));
  assert.equal(edge.stale, false);
  const past = Watch.snapshot(rows, mark, Date.parse(dayOffset(last, 8) + 'T00:00:00Z'));
  assert.equal(past.stale, true);
});

test('state boundaries, ties, reversal, stale and future -> stale', () => {
  const rows = rowsN(360);
  const last = rows.at(-1).date;
  const base = Watch.snapshot(rows, null);
  const mk = (pct, prev = 70) => ({
    ...base,
    percentile: pct,
    prev: {
      percentile: prev
    },
    stale: false,
    future: false
  });
  assert.equal(Watch.state(mk(79), 80), 'normal');
  assert.equal(Watch.state(mk(80), 80), 'crossed');
  assert.equal(Watch.state(mk(80, 80), 80), 'high');
  assert.equal(Watch.state(mk(79, 80), 80), 'cooled');
  assert.equal(Watch.state({
    ...mk(81),
    mark: {
      percentile: 92
    }
  }, 80), 'high');
  for (const key of ["future", "stale"]) assert.equal(Watch.state({
    ...mk(81),
    [key]: true
  }, 80), 'stale');
});

test('csv width stable across results via VB.parse', () => {
  const rows = rowsN(360);
  const ok = Watch.snapshot(rows, null);
  const results = [{
    symbol: 'NVDA',
    ...ok
  }, {
    symbol: 'AAPL',
    ...Watch.snapshot(rowsN(350), null)
  }, ];
  const csv = Watch.csv(results, 80);
  const lines = String(csv).trim().split(/\r?\n/);
  assert.equal(lines.length, 3);
  const width = (l) => (typeof VB !== 'undefined' && VB.parse ? VB.parse(l)[0].length : l.split(',').length);
  assert.equal(width(lines[0]), width(lines[1]));
  assert.equal(width(lines[0]), width(lines[2]));
});
