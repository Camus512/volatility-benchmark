const test = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../web/engine.js');
const R = require('../web/risk-core.js');

function iso(base, offset) {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + offset));
  return d.toISOString().slice(0, 10);
}

function makeRows(n, fn) {
  const base = new Date(Date.UTC(2020, 0, 1));
  const out = [];
  for (let i = 0; i < n; i++) out.push({
    date: iso(base, i),
    close: fn(i)
  });
  return out;
}

function csvFrom(rows, header) {
  const h = header || 'date,close';
  return h + '\n' + rows.map(r => `${r.date},${r.close}`).join('\n');
}

function driftRows(n) {
  return makeRows(n, i => 100 * Math.pow(1.0007, i) * (1 + 0.01 * Math.sin(i / 7) + 0.004 * Math.cos(i / 3)));
}

function popSD(a) {
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / a.length);
}

function dailyPct(rows) {
  const r = [];
  for (let i = 1; i < rows.length; i++) r.push((rows[i].close / rows[i - 1].close - 1) * 100);
  return r;
}

test('parsePrices basic forward header and reverse order', () => {
  const rows = driftRows(330);
  const fwd = R.parsePrices(csvFrom(rows));
  assert.deepEqual(fwd.rows, rows);
  const rev = R.parsePrices("adj_close,close,date\n" + rows.slice().reverse().map(r => [r.close, 1, r.date]
    .join(",")).join("\n"));
  assert.equal(rev.adjusted, true);
  assert.deepEqual(rev.rows, rows);
});

test('parsePrices rejects duplicates invalid dates prices and too few rows', () => {
  const rows = driftRows(330);
  const dup = csvFrom(rows.concat([rows[10]]));
  assert.throws(() => R.parsePrices(dup));
  const badDate = csvFrom(rows);
  assert.throws(() => R.parsePrices(badDate.replace(rows[5].date, '2020-02-31')));
  assert.throws(() => R.parsePrices(badDate.replace(rows[5].date, '2020-13-01')));
  assert.throws(() => R.parsePrices(badDate.replace(rows[5].date, 'not-a-date')));
  const badPrice = csvFrom(rows);
  assert.throws(() => R.parsePrices(badPrice.replace(String(rows[5].close), '0')));
  assert.throws(() => R.parsePrices(badPrice.replace(String(rows[5].close), '-5')));
  assert.throws(() => R.parsePrices(badPrice.replace(String(rows[5].close), 'abc')));
  assert.throws(() => R.parsePrices(csvFrom(driftRows(320))));
});

test('analyze baseline equals popSD of last 20 percent returns before t', () => {
  const rows = driftRows(400);
  const t = 380;
  const rep = R.analyze(rows, t);
  const pct = dailyPct(rows).slice(0, t);
  const exp = popSD(pct.slice(t - 20, t));
  assert.ok(Math.abs(rep.baseline - exp) < 1e-9);
  assert.equal(rep.date, rows[t].date);
  assert.ok(rep.prediction > 0);
  assert.ok(rep.percentile >= 0 && rep.percentile <= 100);
});


test('future prices cannot change a replay, including rankings or training', () => {
  const rows = driftRows(2001),
    t = 1780;
  const report = R.analyze(rows, t);
  const altered = rows.map((row, i) => i > t ? {
    ...row,
    close: i % 2 ? 3 : 42
  } : row);
  assert.deepEqual(report, R.analyze(altered, t));
  assert.deepEqual(report, R.analyze(rows.slice(0, t + 1)));
  assert.notEqual(R.outcome(rows, t), R.outcome(altered, t));
  assert.equal(R.outcome(rows, 2000), null);
  assert.equal(report.history.length, 60);
  assert.equal(report.similar.length, 5);
  report.history.forEach((h, j) => {
    const i = t - 20 * (60 - j);
    assert.equal(h.end, rows[i + 20].date);
    assert.equal(h.date, rows[i].date);
    assert.equal(h.actual, R.outcome(rows, i));
    assert.equal(h.values.length, 15);
    assert.ok(h.values.every(x => Number.isFinite(x) && x >= 0));
    if (j % 10 === 0 || j === 59) {
      const solo = R.analyze(rows.slice(0, i + 1));
      assert.deepEqual(solo.values, h.values);
      assert.equal(solo.prediction, h.prediction);
    }
  });
});
test('flat and alternating 1% returns, including the shortest history', () => {
  const flat = R.analyze(makeRows(321, () => 100));
  assert.equal(flat.mae, 0);
  assert.equal(flat.percentile, 50);
  assert.ok(flat.values.every(v => v === 0));
  assert.equal(flat.history.length, 1);
  let p = 100;
  const alternating = makeRows(500, i => p *= i % 2 ? 1.01 : .99);
  const report = R.analyze(alternating);
  assert.ok(Math.abs(report.baseline - 1) < 1e-10);
  assert.ok(Math.abs(report.history[0].actual - 1) < 1e-10);
  assert.ok(Math.abs(report.values[13] - 1) < 1e-10);
  assert.ok(Math.abs(report.values[14] - 1) < 1e-10);
});
test('all forecasts round-trip through the private scoring lab', () => {
  const report = R.analyze(driftRows(1700));
  const csv = R.exportCSV(report, 'DEMO');
  const result = VB.score(csv);
  assert.equal(result.days, report.history.length);
  assert.equal(result.models.length, 16);
  for (const m of result.models) {
    const expected = m.name === 'Ensemble' ? report.mae : report.scores.find(s => s.name === (m.name ===
      'baseline' ? 'Vol20' : m.name)).mae;
    assert.ok(Math.abs(m.mae - expected) < 1e-12);
  }
  assert.ok(!R.exportCSV(report, '=DANGER').includes('DANGER'));
});
test('reject malformed rows or mixed securities', () => {
  const rows = driftRows(330);
  assert.throws(() => R.parsePrices('symbol,' + csvFrom(rows).replace(/\n/g, '\nABC,').replace('ABC', 'XYZ')));
  assert.throws(() => R.parsePrices(csvFrom(rows) + '\n"bad,1'));
  assert.throws(() => R.parsePrices(csvFrom(rows).replace('date,close', 'date,close,close')));
  assert.throws(() => R.analyze(rows, 319));
});

function splitRows(n) {
  return Array.from({
    length: n
  }, (_, i) => {
    const values = Array.from({
        length: 15
      }, (_, m) =>
      m === 0 ? 1 : m === 2 ? 1.00000000005 : 5 + i);
    const actual = 1;
    return {
      date: i,
      end: i,
      actual,
      baseline: values[2],
      values
    };
  });
}

test('selectionCheck returns null under 12 rows', () => {
  assert.equal(R.selectionCheck(splitRows(11)), null);
});

test('second-half winner is never selected, including odd length', () => {
  const history = splitRows(13);
  for (let i = 6; i < 13; i++) history[i].values[5] = history[i].actual;
  const result = R.selectionCheck(history);
  assert.equal(result.testBase, result.testMAE);
  assert.equal(result.name, 'Vol20');
  assert.equal(result.split, 6);
  assert.equal(result.cutoff, 5);
  assert.equal(result.nTest, 7);
});

test('ties prefer baseline even when later values diverge', () => {
  const history = splitRows(12);
  for (let i = 6; i < 12; i++) history[i].values[0] = 100;
  history[3].values[5] = history[3].actual + 0.00000000005;
  const result = R.selectionCheck(history);
  assert.equal(result.name, 'Vol20');
  assert.equal(result.split, 6);
  assert.equal(result.nTest, 6);
  assert.ok(Math.abs(result.trainBase - 0.00000000005) < 1e-12);
});
test('a selection winner can lose to the baseline later', () => {
  const history = splitRows(12);
  for (let i = 0; i < 12; i++) {
    history[i].baseline = history[i].values[2] = 2;
    if (i >= 6) history[i].values[0] = [1, 1, 2, 3, 3, 5][i - 6];
  }
  const result = R.selectionCheck(history);
  assert.equal(result.name, 'Vol5');
  assert.equal(result.wins, 2);
  assert.equal(result.ties, 1);
  assert.equal(result.testBase, 1);
  assert.equal(result.testMAE, 1.5);
});

const report = R.analyze(driftRows(700));
test('blindCSV: columns and no labels in features', () => {
  const text = R.blindCSV(report);
  const lines = text.trim().split(/\r?\n/);
  assert.equal(lines[0], 'day,vol5,vol20,vol60');
  for (const row of report.history) {
    const cells = lines.find(l => l.startsWith(row.date + ','));
    assert.equal(cells, [row.date, row.values[0], row.values[2], row.values[4]].join(','));
    assert.ok(!cells.includes('actual') && !cells.includes('prediction'));
  }
});


test("local model is scored against realized values on exactly the same dates", () => {
  const rows = report.history;
  const file = rs => "day,prediction\n" + rs.map(x => x.date + "," + x.baseline).join("\n");
  const r = R.evaluateCSV(report, file(rows.slice().reverse()));
  assert.equal(r.ties, rows.length);
  assert.equal(r.wins, 0);
  assert.equal(r.mae, report.baseMAE);
  assert.deepEqual(r.values, rows.map(x => x.baseline));
  const perfect = R.evaluateCSV(report, file(rows.map(x => ({
    ...x,
    baseline: x.actual
  }))));
  assert.equal(perfect.mae, 0);
  assert.equal(perfect.wins, rows.length);
  const exported = VB.score(R.exportCSV(report, "DEMO", r));
  assert.equal(exported.models.at(-1).name, "MyForecast");
  assert.equal(exported.models.at(-1).mae, r.mae);
  assert.throws(() => R.evaluateCSV(report, file(rows.slice(1))));
  assert.throws(() => R.evaluateCSV(report, file([rows[1], ...rows.slice(1)])));
  assert.throws(() => R.evaluateCSV(report, file(rows).replace(rows[0].date, "2000-02-01")));
  for (const bad of ["", "-2", "=5+5", "0xa", "NaN", "Infinity", "1e300", "2,3"])
    assert.throws(() => R.evaluateCSV(report, file(rows).replace(String(rows[0].baseline), bad)));
});
