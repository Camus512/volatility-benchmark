const test = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../web/engine.js');
const Mix = require('../web/mix-core.js');

const grid = (p, n = 1000) =>
  Array.from({
    length: n + 1
  }, (_, i) => i / n);

const bestGrid = (p) =>
  grid(p).reduce((best, x) => {
    const r = Mix.at(p, x);
    return r.sharpe === null ? best : !best || r.sharpe > best.sharpe ? r : best;
  }, null);

test('classroom inputs and at() illustration', () => {
  const p = Mix.classroom(0.8);
  assert.deepEqual(p, {
    b: 15,
    c: 10,
    sb: 10,
    sc: 5,
    rho: 0.8
  });
  const r = Mix.at(p, 0.3);
  assert.equal(r.x, 0.3);
  assert.ok(Math.abs(r.ret - 11.5) < 1e-12);
  assert.ok(Math.abs(r.vol - Math.sqrt(38.05)) < 1e-12);
  assert.ok(Math.abs(r.sharpe - 8.5 / Math.sqrt(38.05)) < 1e-12);
});

test('at() endpoints and rho edges', () => {
  for (const rho of [0.8, 1, -1]) {
    const p = {
      b: 15,
      c: 10,
      sb: 10,
      sc: 5,
      rho
    };
    const lo = Mix.at(p, 0),
      hi = Mix.at(p, 1);
    assert.equal(lo.ret, 10);
    assert.equal(hi.ret, 15);
    assert.ok(Math.abs(lo.vol - 5) < 1e-12);
    assert.ok(Math.abs(hi.vol - 10) < 1e-12);
  }
});

test('perfect negative correlation gives zero-vol portfolio', () => {
  const p = {
    b: 15,
    c: 10,
    sb: 10,
    sc: 5,
    rho: -1
  };
  // x*10 = (1-x)*5 => x = 1/3
  const r = Mix.at(p, 1 / 3);
  assert.ok(r.vol < 1e-9);
  assert.equal(r.sharpe, null);
  assert.equal(Mix.best(p), null);
});

test('zero-vol asset yields null best', () => {
  assert.equal(Mix.best({
    b: 15,
    c: 10,
    sb: 0,
    sc: 5,
    rho: 0
  }), null);
  assert.equal(Mix.best({
    b: 15,
    c: 10,
    sb: 10,
    sc: 0,
    rho: 0
  }), null);
});

test('at() sharpe null only when vol < 1e-9', () => {
  const p = {
    b: 15,
    c: 10,
    sb: 1e-10,
    sc: 1e-10,
    rho: 1
  };
  assert.equal(Mix.at(p, 0.5).sharpe, null);
});

test('rho = 1 vol is linear combination', () => {
  const p = {
    b: 15,
    c: 10,
    sb: 10,
    sc: 5,
    rho: 1
  };
  for (const x of grid(p, 20)) {
    const r = Mix.at(p, x);
    assert.ok(Math.abs(r.vol - (x * 10 + (1 - x) * 5)) < 1e-12);
  }
});

const cases = [{
    b: 15,
    c: 10,
    sb: 10,
    sc: 5,
    rho: 0.8
  }, {
    b: 15,
    c: 10,
    sb: 10,
    sc: 5,
    rho: 0
  }, {
    b: 20,
    c: 4,
    sb: 25,
    sc: 3,
    rho: -0.5
  }, {
    b: 5,
    c: 2,
    sb: 10,
    sc: 5,
    rho: 0.3
  }, // mixed excess
  {
    b: 1,
    c: 2,
    sb: 8,
    sc: 4,
    rho: 0.6
  }, // both negative
  {
    b: 12,
    c: 1,
    sb: 9,
    sc: 6,
    rho: -0.9
  }, // mixed
  {
    b: 3.0001,
    c: 2.9,
    sb: 12,
    sc: 7,
    rho: 0.2
  } // near-zero excess
];

test('best matches grid max for varying cases', () => {
  for (const p of cases) {
    const best = Mix.best(p);
    const g = bestGrid(p);
    assert.ok(best, 'expected a best portfolio');
    assert.ok(g, 'expected a grid best');
    assert.ok(best.x >= 0 && best.x <= 1);
    assert.ok(best.sharpe >= g.sharpe - 1e-6,
      `analytic ${best.sharpe} < grid ${g.sharpe} for ${JSON.stringify(p)}`);
  }
});

test('best returns exact at() shape', () => {
  for (const p of cases) {
    const best = Mix.best(p);
    assert.deepEqual(Object.keys(best).sort(), ['ret', 'sharpe', 'vol', 'x']);
    assert.deepEqual(best, Mix.at(p, best.x));
  }
});

test('symmetry under swapping B and C', () => {
  for (const p of cases) {
    const swapped = {
      b: p.c,
      c: p.b,
      sb: p.sc,
      sc: p.sb,
      rho: p.rho
    };
    const a = Mix.best(p);
    const b = Mix.best(swapped);
    assert.ok(Math.abs(a.sharpe - b.sharpe) < 1e-6,
      `sharpe mismatch ${a.sharpe} vs ${b.sharpe}`);
    assert.ok(Math.abs(a.ret - b.ret) < 1e-6);
    assert.ok(Math.abs(a.vol - b.vol) < 1e-6);
    assert.ok(Math.abs(a.x + b.x - 1) < 1e-6);
  }
});

test('classroom optimum and endpoints', () => {
  const best = r => Mix.best(Mix.classroom(r));
  assert.ok(Math.abs(best(0).x - .3) < 1e-12);
  assert.ok(Math.abs(best(0).sharpe - Math.sqrt(3.4)) < 1e-12);
  assert.ok(Math.abs(best(.8).x - 1 / 12) < 1e-12);
  assert.equal(best(1).x, 0);
  assert.throws(() => Mix.classroom(1.1));
});
test('controlled shift, CSV roundtrip and no lookahead', () => {
  const rows = Mix.parseReturns(Mix.demoCSV());
  assert.deepEqual(rows, Mix.demoReturns());
  const r = Mix.compare(rows);
  assert.equal(r.split, 252);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10);
  for (const p of [r.train, r.later]) {
    close(p.b, 15);
    close(p.c, 10);
    close(p.sb, 10);
    close(p.sc, 5)
  }
  close(r.train.rho, 0);
  close(r.later.rho, .8);
  close(r.pick.x, .3);
  close(r.fixed.x, .3);
  close(r.fixed.vol, Math.sqrt(38.05));
  close(r.equal.x, .5);
  const changed = rows.map((r, i) => i < 252 ? r : {
    ...r,
    b: r.b * 5 - 3
  });
  const after = Mix.compare(changed);
  assert.deepEqual(after.pick, r.pick);
  assert.notEqual(after.fixed.sharpe, r.fixed.sharpe);
});
test('reject invalid series without dropping any rows', () => {
  const csv = Mix.demoCSV();
  for (const v of ['2023-01-02,=2,1', '2023-01-02,1,2,3', '2023-02-31,1,2', '2023-01-03,1,2',
      '2023-01-02,3,-101', '2023-01-02,NaN,3'
    ]) {
    assert.throws(() => Mix.parseReturns(csv.replace(/2023-01-02[^\r]+/, v)));
  }
  assert.throws(() => Mix.parseReturns('day,B,C\n2023-01-01,1,2'));
  assert.throws(() => Mix.moments(Mix.demoReturns().map(r => ({
    ...r,
    b: 1
  }))));
});
