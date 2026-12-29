'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decide, assess } = require('../web/verdict.js');

const mk = (o = {}) => ({
  days: 100,
  ties: 0,
  gain: 1,
  checks: [
    { block: 20, ci: [0.1, 0.5] },
    { block: 40, ci: [0.2, 0.8] },
  ],
  ...o,
});

test('all days ties -> tie', () => {
  assert.equal(decide(mk({ days: 100, ties: 100 })), 'tie');
});

test('all ties wins even with missing checks/gain', () => {
  assert.equal(decide(mk({ days: 50, ties: 50, gain: 0, checks: [] })), 'tie');
});

test('missing CI -> short', () => {
  assert.equal(
    decide(mk({ checks: [{ block: 20, ci: null }, { block: 40, ci: [0.1, 0.5] }] })),
    'short'
  );
});

test('missing check entry -> short', () => {
  assert.equal(decide(mk({ checks: [{ block: 20, ci: [0.1, 0.5] }] })), 'short');
});

test('zero gain does not read as cancelling when not all ties', () => {
  assert.equal(decide(mk({gain:0, checks:[{block:20,ci:[-1,1]}, {block:40,ci:[-2,2]}]})), 'uncertain');
});

test('both CIs strictly above 0 and gain > 0 -> lower', () => {
  assert.equal(decide(mk({ gain: 2 })), 'lower');
});

test('both wholly below 0 and gain < 0 -> higher', () => {
  const v = mk({
    gain: -2,
    checks: [
      { block: 20, ci: [-0.8, -0.1] },
      { block: 40, ci: [-0.6, -0.2] },
    ],
  });
  assert.equal(decide(v), 'higher');
});

test('only one CI excludes zero -> mixed', () => {
  const v = mk({
    gain: 1,
    checks: [
      { block: 20, ci: [0.1, 0.5] },
      { block: 40, ci: [-0.2, 0.3] },
    ],
  });
  assert.equal(decide(v), 'mixed');
});

test('both CIs contain zero -> uncertain', () => {
  const v = mk({
    gain: 0.5,
    checks: [
      { block: 20, ci: [-0.1, 0.4] },
      { block: 40, ci: [-0.3, 0.2] },
    ],
  });
  assert.equal(decide(v), 'uncertain');
});


global.window = global;
require('../web/engine.js');
require('../web/challenge.js');
const { compare } = require('../web/verdict.js');
const sample = Challenge.join(Challenge.example([{name:'Blend',weights:[25,35,40]}]));

test('zero at either bound is not evidence of improvement', () => {
  assert.equal(decide(mk({checks:[{block:20,ci:[0,2]}, {block:40,ci:[-1,0]}]})), 'uncertain');
});

test('paired example agrees with both lab runs and is invariant to CSV ordering', () => {
  const r = compare(sample);
  const [header,...rows] = sample.split('\n');
  assert.equal(r.days,160);
  assert.equal(r.observations,640);
  assert.equal(r.wins,91);
  assert.equal(r.verdict,'uncertain');
  assert.equal(r.pct.toFixed(2),'2.33');
  for (const c of r.checks) assert.deepEqual(c.ci,VB.score(sample,c.block).models[1].ci);
  assert.deepEqual(r,compare([header,...rows.reverse()].join('\n')));
});

test('one candidate required, no choosing among columns after scoring', () => {
  assert.throws(()=>compare('day,asset,actual,baseline,M,N\n2025-01-02,A,90,105,95,97'), /five columns/);
  assert.throws(()=>compare('day,asset,actual,baseline\n2025-01-02,A,90,105'), /five columns/);
});

test('zero baseline and minimum block coverage', () => {
  const run=n=>compare(['day,asset,actual,baseline,NewModel',...Array.from({length:n},
    (_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10)+',A,2,2,3')].join('\n'));
  assert.equal(run(79).verdict,'short');
  assert.equal(run(80).pct,null);
  assert.equal(run(80).verdict,'higher');
  assert.equal(run(39).checks[0].ci,null);
  assert.deepEqual(run(40).checks[0].ci,[-1,-1]);
});

test('lower + heldout -> lower', () => {
  assert.equal(assess('lower', 'heldout'), 'lower');
});

test('lower + reused -> exploratory', () => {
  assert.equal(assess('lower', 'reused'), 'exploratory');
});

test('lower + other provenance -> unverified', () => {
  assert.equal(assess('lower', 'unknown'), 'unverified');
  assert.equal(assess('lower', undefined), 'unverified');
  assert.equal(assess('lower', ''), 'unverified');
});

for (const v of ['higher', 'short', 'mixed', 'uncertain', 'tie']) {
  test(`${v} unchanged regardless of provenance`, () => {
    assert.equal(assess(v, 'heldout'), v);
    assert.equal(assess(v, 'reused'), v);
    assert.equal(assess(v, 'other'), v);
  });
}
