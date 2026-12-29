const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewPeriods, periodCSV } = require('../web/periods.js');

test('groups by observed rows, partial last period, and flags by threshold', () => {
  const rows = [
    { day: '2024-01-01', gain: 2 },
    { day: '2024-01-08', gain: -1 }, // calendar gap ignored, still row 2
    { day: '2024-01-09', gain: 0 },
    { day: '2024-01-10', gain: -3 },
    { day: '2024-01-11', gain: 4 },
    { day: '2024-01-12', gain: 1 }, // start of partial period
  ];
  const periods = reviewPeriods(rows, 5, 2);
  assert.deepEqual(periods, [
    { start: '2024-01-01', end: '2024-01-11', days: 5, wins: 2, losses: 2, ties: 1, gain: 0.4, flagged: true },
    { start: '2024-01-12', end: '2024-01-12', days: 1, wins: 1, losses: 0, ties: 0, gain: 1, flagged: null },
  ]);
});

test('exactly zero is a tie, losses equal threshold flags, and CSV statuses', () => {
  const rows = [
    { day: '2024-02-01', gain: -2 },
    { day: '2024-02-02', gain: 0 },
  ];
  const periods = reviewPeriods(rows, 2, 1);
  assert.equal(periods[0].ties, 1);
  assert.equal(periods[0].flagged, true);
  assert.equal(periods[0].gain, -1);
  const csv = periodCSV(periods, 'A-1', 'baseline', 2, 1);
  const lines = csv.split('\n');
  assert.equal(lines[0].trim(), "model,baseline,period_size,loss_threshold,start,end,days,wins,losses,ties,mae_gain,status");
  assert.match(lines[1], /^A-1,baseline,2,1,/);
  assert.match(lines[1], /review/);
});

test('full period below threshold is ok and CSV marks partial separately', () => {
  const rows = [
    { day: '2024-03-01', gain: 1 },
    { day: '2024-03-02', gain: 1 },
    { day: '2024-03-03', gain: -1 },
  ];
  const periods = reviewPeriods(rows, 2, 2);
  assert.equal(periods[0].flagged, false);
  assert.equal(periods[1].flagged, null);
  const csv = periodCSV(periods, 'B-2', 'candidate', 2, 2);
  const lines = csv.split('\n');
  assert.match(lines[1], /ok/);
  assert.match(lines[2], /partial/);
});

test('invalid size or threshold throws RangeError', () => {
  const rows = [{ day: '2024-04-01', gain: 1 }];
  assert.throws(() => reviewPeriods(rows, 0, 1), RangeError);
  assert.throws(() => reviewPeriods(rows, 1, 2), RangeError);
});

global.window = global;
require('../web/engine.js');

test('periods use matched stocks, equal date weighting, and the selected model', () => {
  const scores = VB.score([
    'day,asset,actual,baseline,A-1,B.v2',
    '2024-01-11,Y,10,13,10,13',
    '2024-01-01,X,10,10,11,10',
    '2024-01-11,X,10,15,10,15',
    '2024-01-09,Y,10,10,11,10'
  ].join('\n'));
  const gaps = scores.daily(1);
  assert.deepEqual(gaps.map(x=>x.gain), [-1,-1,4]);
  const [a] = reviewPeriods(gaps, 3, 2);
  assert.equal(a.flagged, true);
  assert.equal(a.gain, 2/3);
  assert.ok(Math.abs(a.gain - scores.models[1].gain)<1e-10);
  assert.equal(reviewPeriods(scores.daily(2),3,2)[0].ties, 3);
  assert.equal(reviewPeriods(scores.daily(1),3,3)[0].flagged, false);
  assert.equal(Object.keys(scores).includes('daily'), false);
  assert.ok(!JSON.stringify(scores.models).includes('2024-01'));
  assert.ok(!periodCSV([a],'B.v2','baseline',3,2).includes('2024-01-09'));
  assert.throws(()=>periodCSV([a],'=cmd','baseline',3,2), RangeError);
});

test('underfilled periods are never flagged, even when losses already meet the threshold', () => {
  assert.deepEqual(reviewPeriods([], 50, 31), []);
  const rows = Array.from({length: 149}, (_,i)=>({
    day: new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10),
    gain:i<30 || (i>=50 && i<=80) || i>=100 ? -1 : 0
  }));
  const result = reviewPeriods(rows,50,31);
  assert.deepEqual(result.map(p=>[p.losses,p.flagged]),[[30,false],[31,true],[49,null]]);
});
