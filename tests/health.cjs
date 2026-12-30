'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { audit, rolling, direction } = require('../web/health.js');
const { decompose } = require('../web/health.js');

function day(n) {
  const d = new Date(Date.UTC(2024, 0, 1 + n));
  return d.toISOString().slice(0, 10);
}

function rowsFrom(values, start = 0) {
  return values.map((gain, i) => ({ day: day(start + i), gain }));
}

function near(actual, expected, eps = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('audit validations', () => {
  const rows = rowsFrom([1, 2, 3]);
  assert.throws(() => audit(rows, 0, 1), /size/i);
  assert.throws(() => audit(rows, 501, 1), /size/i);
  assert.throws(() => audit(rows, 1, 0), /block/i);
  assert.throws(() => audit(rows, 1, 0.5), /block/i);
  assert.throws(() => audit(rows, 10, 61), /block/i);
  assert.throws(() => rolling(rows, 0), /size/i);
  assert.throws(() => rolling(rows, 501), /size/i);
});

test('deterministic known improvement', () => {
  const previous = Array(10).fill(0.1);
  const recent = Array(10).fill(0.5);
  const rows = rowsFrom([...previous, ...recent]);

  const res = audit(rows, 10, 1);
  assert.equal(res.needed, 20);
  assert.equal(res.skip, 0);
  assert.ok(res.previous);
  assert.ok(res.recent);
  assert.ok(res.delta);

  near(res.previous.mean, 0.1);
  near(res.recent.mean, 0.5);
  near(res.delta.mean, 0.4);
  assert.equal(res.previous.wins, 10);
  assert.equal(res.previous.losses, 0);
  assert.equal(res.previous.ties, 0);
  assert.equal(res.recent.wins, 10);
  assert.equal(res.recent.ties, 0);
  assert.equal(res.recent.start, day(10));
  assert.equal(res.recent.end, day(19));
  assert.equal(res.previous.start, day(0));
  assert.equal(res.previous.end, day(9));
  assert.equal(res.delta.ci, null);
  assert.equal(res.recent.ci, null);
  assert.equal(res.previous.ci, null);
});

test('zero variance produces null ci', () => {
  const rows = rowsFrom(Array(20).fill(0.25));
  const res = audit(rows, 10, 1);

  near(res.recent.mean, 0.25);
  near(res.previous.mean, 0.25);
  near(res.delta.mean, 0);
  assert.equal(res.recent.ci, null);
  assert.equal(res.previous.ci, null);
  assert.equal(res.delta.ci, null);
});

test('all ties', () => {
  const rows = rowsFrom(Array(12).fill(0));
  const res = audit(rows, 6, 1);

  assert.equal(res.recent.ties, 6);
  assert.equal(res.recent.wins, 0);
  assert.equal(res.recent.losses, 0);
  assert.equal(res.previous.ties, 6);
  assert.equal(res.previous.wins, 0);
  assert.equal(res.previous.losses, 0);
  near(res.recent.mean, 0);
  near(res.previous.mean, 0);
  near(res.delta.mean, 0);
});

test('skips block-1 outlier gap between windows', () => {
  const rows = rowsFrom([
    1, 1, 1, 1, 1, 1, 1, 1,
    -999,
    1, 1, 1, 1, 1, 1, 1, 1,
  ]);

  const res = audit(rows, 8, 2);
  assert.equal(res.needed, 17);
  assert.equal(res.skip, 1);
  assert.equal(res.previous.end, day(7));
  assert.equal(res.recent.start, day(9));
  assert.equal(res.recent.end, day(16));
  near(res.previous.mean, 1);
  near(res.recent.mean, 1);
  assert.equal(res.recent.ci, null);
  assert.equal(res.previous.ci, null);
});

test('no forward leakage when extra dates appended', () => {
  const base = rowsFrom([...Array(8).fill(0.2), ...Array(8).fill(0.3)]);
  const before = audit(base, 8, 1);

  const extended = base.concat(rowsFrom([9, 9, 9, 9], 100));
  const after = audit(extended.slice(0,base.length), 8, 1);
  assert.deepEqual(rolling(extended,8).slice(0,9),rolling(base,8));

  assert.deepEqual(after.recent, before.recent);
  assert.deepEqual(after.previous, before.previous);
  assert.deepEqual(after.delta, before.delta);
  assert.equal(after.needed, 16);
});

test('sample short reports null windows and delta', () => {
  const rows = rowsFrom(Array(7).fill(0.4));
  const res = audit(rows, 8, 1);

  assert.equal(res.recent, null);
  assert.equal(res.previous, null);
  assert.equal(res.delta, null);
  assert.equal(res.needed, 16);
  assert.equal(res.skip, 0);
});

test('incomplete previous but complete recent with no earlier data', () => {
  const size = 6;
  const block = 1;
  const rows = rowsFrom(Array(size - 1).fill(5).concat(Array(size).fill(0.75)));

  const res = audit(rows, size, block);
  assert.equal(res.needed, 2 * size);
  assert.equal(res.previous, null);
  assert.ok(res.recent);
  assert.equal(res.recent.start, day(size - 1));
  assert.equal(res.recent.end, day(2 * size - 2));
  near(res.recent.mean, 0.75);
  assert.equal(res.delta, null);
});

test('rolling returns only full trailing windows', () => {
  const rows = rowsFrom([1, 2, 3, 4, 5]);
  const out = rolling(rows, 2);

  assert.equal(out.length, 4);
  assert.deepEqual(out.map((x) => x.day), [day(1), day(2), day(3), day(4)]);
  near(out[0].mean, 1.5);
  near(out[1].mean, 2.5);
  near(out[2].mean, 3.5);
  near(out[3].mean, 4.5);
});

test('rolling empty when fewer than size observations', () => {
  const rows = rowsFrom([1, 2]);
  assert.deepEqual(rolling(rows, 3), []);
});

test('bootstrap intervals exist with enough blocks', () => {
  const n = 44;
  const rows = rowsFrom(
    Array.from({ length: n }, (_, i) =>
      i < 22 ? 0.1 + 0.05 * (i % 5) : 0.5 + 0.07 * (i % 6)
    )
  );

  const res = audit(rows, 21, 3);
  assert.ok(res.recent.ci);
  assert.ok(res.previous.ci);
  assert.ok(res.delta.ci);

  for (const ci of [res.recent.ci, res.previous.ci, res.delta.ci]) {
    assert.ok(Array.isArray(ci));
    assert.equal(ci.length, 2);
    assert.ok(Number.isFinite(ci[0]));
    assert.ok(Number.isFinite(ci[1]));
    assert.ok(ci[0] <= ci[1] + 1e-12);
  }
});

test('too few blocks gives null intervals', () => {
  const n = 26;
  const rows = rowsFrom(
    Array.from({ length: n }, (_, i) => (i < 12 ? 0.1 + 0.01 * i : 0.4 + 0.01 * i))
  );

  const res = audit(rows, 12, 3);
  assert.equal(res.recent.ci, null);
  assert.equal(res.previous.ci, null);
  assert.equal(res.delta.ci, null);
  assert.ok(res.recent);
  assert.ok(res.previous);
});

test('enough blocks exactly at boundary gives intervals', () => {
  const size = 18;
  const block = 3;
  const rows = rowsFrom(
    Array.from({ length: 38 }, (_, i) =>
      i < size ? 0.2 + 0.03 * (i % 4) : 0.6 + 0.04 * (i % 5)
    )
  );

  const res = audit(rows, size, block);
  assert.ok(res.recent.ci);
  assert.ok(res.previous.ci);
  assert.ok(res.delta.ci);
});

test('decay and recent advantage are different questions', () => {
  const make=(a,b)=>rowsFrom(Array.from({length:259},(_,i)=>(i<120?a:b)+.03*Math.sin(i)));
  const declining = make(.6,.2);
  const r = audit(declining,120,20);
  assert.equal(direction(r.recent), 'above');
  assert.equal(direction(r.delta), 'below');
  assert.deepEqual(audit(declining,120,20), r);
  const flip = audit(make(.6,-.2),120,20);
  assert.equal(direction(flip.recent), 'below');
  assert.equal(direction(flip.previous), 'above');
  assert.equal(direction(flip.delta), 'below');
  assert.equal(direction(audit(make(0,0),120,20).recent), 'unclear');
  assert.equal(direction(audit(make(0,0),60,20).recent), 'sample');
  assert.equal(direction(audit(declining.slice(0,119),120,20).recent), 'short');
  assert.equal(direction(audit(declining.slice(0,258),120,20).delta), 'short');
  assert.equal(direction({ci:[0,1]}), 'unclear');
  assert.equal(direction({ci:[-1,0]}), 'unclear');
});

test('no pseudo precision for periodic or corrupt data',()=>{
  assert.equal(audit(rowsFrom(Array.from({length:120},(_,i)=>i%2)),120,20).recent.ci,null);
  assert.throws(()=>audit(rowsFrom([1,NaN]),1,1));
  assert.throws(()=>audit(rowsFrom([1,2]).reverse(),1,1));
  const x = rowsFrom([1,2]);
  assert.throws(()=>rolling([x[0],x[0]],2));
});

global.window = global;
require('../web/engine.js');
test('reported outcome dates work for both formats and reject ambiguous sequences',()=>{
  const ic=body=>VB.monitor("day,known_day,rank_ic\n"+body,'en').daily(0);
  const reversed="2025-02-01,2025-02-15,0.1\n2025-01-01,2025-01-20,0.2";
  assert.deepEqual(ic(reversed).map(r=>r.known),["2025-01-20","2025-02-15"]);
  for (const bad of ["2025-01-01,,.4","2025-01-01,2025-02-29,.4",
      "2025-01-01,2024-12-31,.4",reversed.replace('2025-01-20','2025-03-01')])
    assert.throws(()=>ic(bad),/known_day/);
  const header="day,known_day,asset,actual,baseline,M\n";
  const body="2025-01-01,2025-02-01,A,4,3,4\n2025-01-01,2025-02-01,B,1,4,5";
  assert.throws(()=>VB.monitor(header+body.replace("02-01","02-02"),'en'),/known_day/);
  const [r]=VB.monitor(header+body,'en').paired(0);
  assert.deepEqual(r,{day:'2025-01-01',known:'2025-02-01',gain:0,modelMAE:2,baseMAE:2});
  const models=Array.from({length:20},(_,i)=>"M"+i);
  const many=n=>"day,known_day,asset,actual,baseline,"+n.join(',')+"\n2025-01-01,2025-01-01,A,4,3,"+n.map(()=>2).join(',');
  assert.equal(VB.monitor(many(models),'en').names.length,20);
  assert.throws(()=>VB.monitor(many([...models,'X']),'en'),/columns/);
});
test('an improving model can lose ground when the baseline improves faster',()=>{
  const r=[[9,6],[11,8],[8000,0],[5,5],[7,7]].map(([baseMAE,modelMAE],i)=>
    ({day:day(i),baseMAE,modelMAE,gain:baseMAE-modelMAE}));
  const parts=decompose(r,2,1);
  assert.deepEqual(parts.model,{previous:7,recent:6,delta:-1});
  assert.deepEqual(parts.base,{previous:10,recent:6,delta:-4});
  assert.equal(parts.base.delta-parts.model.delta,audit(r,2,2).delta.mean);
  assert.equal(decompose(r,3,1),null);
  assert.equal(decompose(rowsFrom([.1,.3,.2,.1]),2,0),null);
});
test('the decomposition weights days equally despite changing asset counts',()=>{
  const s=VB.monitor("day,asset,actual,baseline,M\n2025-01-02,A,1,2,1\n2025-01-01,A,0,5,2\n2025-01-01,B,0,3,2\n2025-01-03,A,0,4,3\n2025-01-04,A,0,4,1",'en');
  const rows=s.paired(0), p=decompose(rows,2,0);
  assert.equal(p.base.previous,2.5);
  assert.equal(p.model.previous,1);
  assert.equal(p.base.delta-p.model.delta,audit(rows,2,1).delta.mean);
});
test('pre-oriented daily Rank IC, including extremes',()=>{
  const parse = body => VB.monitor('day,rank_ic\n'+body,'en').daily(0);
  assert.deepEqual(parse('2024-01-02,-1\n2024-01-01,1'),rowsFrom([1,-1]));
  for (const bad of ['','2024-01-01,','2023-02-29,0','2024-01-01,1.1','2024-01-01,-1.2',
    '2024-01-01,Infinity','2024-01-01,0\n2024-01-01,0','2024-01-01,1,2']) assert.throws(()=>parse(bad));
});
test('same-date pairing, equal date weights, multiple models and error checks',()=>{
  const csv='day,asset,actual,baseline,A,B\n2024-01-02,X,1,3,2,0\n2024-01-01,Y,1,1,3,1\n2024-01-01,X,1,1,1,1';
  const scored=VB.monitor(csv,'en');
  assert.deepEqual(scored.names,['A','B']);
  assert.deepEqual(scored.daily(0),rowsFrom([-1,1]));
  assert.deepEqual(scored.daily(1),rowsFrom([0,1]));
  assert.deepEqual(scored.daily(1),VB.score(csv).daily(2));
  assert.throws(()=>VB.monitor(csv+'\n2024-01-01,X,1,1,1,1','en'));
  assert.throws(()=>VB.monitor(csv.replace('1,3,2,0','1,,2,0'),'en'));
});

test("frequency and magnitude recover the paired mean even with ties",()=>{
  for(const a of [[.5,.5,-2],[0,0],[.5,0,.8],[-.8,0]]){
    const {wins,losses,ties,meanWin,meanLoss}=VB.pairedDays(a);
    assert.equal(wins+losses+ties,a.length);
    if (!wins)assert.equal(meanWin,null);
    if (!losses)assert.equal(meanLoss,null);
    near((wins*(meanWin??0)-losses*(meanLoss??0))/a.length,a.reduce((s,x)=>s+x,0)/a.length);
  }
});
