'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  compare
} = require('../web/correlation-core.js');
const PAIRS = ['USD-GBP', 'USD-JPY', 'GBP-JPY'];

// Build flat rows for given calendar of origins; end ISO strings, other fields numeric.
function fixture(origins) {
  const rows = [];
  for (const origin of origins) {
    PAIRS.forEach((pair, pi) => {
      const end = new Date(Date.UTC(2024, 0, 1 + origins.indexOf(origin) + 1))
        .toISOString().slice(0, 10);
      rows.push({
        pair,
        origin,
        end,
        n: 50 + origins.indexOf(origin),
        A: -.5,
        B: .5,
        C: 0,
        D: pi / 8,
        actual: origins.indexOf(origin) / 8,
      });
    });
  }
  return rows;
}

const DAYS = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04'];

test('compares all pairs and filters by origin ascending', () => {
  const rows = fixture(DAYS).slice().reverse(); // shuffle input order
  const res = compare(rows, 'all', 'A');
  assert.deepEqual(res.series.map(s => s.origin), DAYS);
  assert.equal(res.series.length, 4);
  assert.deepEqual(Object.keys(res.mae), ['A', 'B', 'C', 'M', 'D']);
  for (const s of res.series) {
    assert.equal(s.n, 50 + DAYS.indexOf(s.origin));
    assert.deepEqual(Object.keys(s.errors).sort(), ['A', 'B', 'C', 'D', 'M']);
  }
});

test('computes gap as mean across pairs, cumulative sum, wins', () => {
  const rows = fixture(DAYS);
  const res = compare(rows, 'USD-GBP', 'B');
  let expected = 0;
  for (const [i, s] of res.series.entries()) {
    const row = rows.find(r => r.pair === 'USD-GBP' && r.origin === s.origin);
    expected += Math.abs(row.B - row.actual) - Math.abs(row.D - row.actual);
    assert.equal(s.errors.B, Math.abs(row.B - row.actual));
    assert.equal(s.gap, Math.abs(row.B - row.actual) - Math.abs(row.D - row.actual));
    assert.equal(s.cumulative, expected);
  }
  const wins = res.series.filter(s => s.gap > 0).length;
  assert.equal(res.wins, wins);
});

test('single pair vs all pairs averages gap across pairs', () => {
  const rows = fixture(DAYS);
  const single = compare(rows, 'GBP-JPY', 'C');
  const all = compare(rows, 'all', 'C');
  assert.equal(single.series.length, 4);
  assert.ok(Array.isArray(all.series));
  const allRows = rows.filter(r => DAYS.includes(r.origin));
  assert.equal(all.series.length, 4);
  for (const [i, s] of single.series.entries()) {
    const first = allRows.filter(r => r.origin === s.origin);
    assert.ok(first.length === 3);
    assert.equal(all.series[i].errors.D, first.reduce((a, r) => a + Math.abs(r.D - r.actual), 0) / 3);
  }
});

test('mae averages errors across origins; rejects invalid base and repeated pair', () => {
  const rows = fixture(DAYS);
  const res = compare(rows, 'USD-JPY', 'A');
  const maeA = res.series.reduce((a, s) => a + s.errors.A, 0) / res.series.length;
  assert.equal(res.mae.A, maeA);
  assert.throws(() => compare(rows, 'USD-JPY', 'Z'));
  const dup = rows.concat([rows[0]]);
  assert.throws(() => compare(dup, 'USD-GBP', 'A'));
});

test('averages forecasts before scoring and refuses unbalanced coverage', () => {
  const rows = fixture(DAYS);
  const result = compare(rows, 'all', 'M');
  assert.equal(result.series[0].errors.M, 0);
  assert.equal(result.series[0].gap, -.125);
  assert.throws(() => compare(rows.slice(1), 'all', 'M'));
});
