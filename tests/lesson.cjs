const test = require('node:test');
const assert = require('node:assert/strict');
const { prices, values, errors, forecasts, volatility } = require('../web/lesson.js');

test('prices: each array has 21 points from 100 to 100', () => {
  assert.ok(Array.isArray(prices) && prices.length > 0);
  for (const p of prices) {
    assert.equal(p.length, 21);
    assert.equal(p[0], 100);
    assert.equal(p[20], 100);
  }
});

test('values: population std dev of daily percent returns, [0.5,3]', () => {
  assert.deepEqual(values, [0.5, 3]);
  for (let i = 0; i < values.length; i++) {
    const p = prices[i];
    const r = p.slice(1).map((v, j) => ((v - p[j]) / p[j]) * 100);
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length);
    assert.equal(values[i], Number(sd.toFixed(1)));
    assert.ok(Math.abs(volatility(p) - sd) < 1e-9);
  }
});

test('forecasts and errors', () => {
  assert.deepEqual(forecasts, [1, 2.5]);
  assert.deepEqual(errors, [2, 0.5]);
});

test('volatility: 10% on [100,110,99] and 0 on flat returns', () => {
  assert.ok(Math.abs(volatility([100, 110, 99]) - 10) < 1e-9);
  assert.ok(Math.abs(volatility([100, 100, 100])) < 1e-9);
});
