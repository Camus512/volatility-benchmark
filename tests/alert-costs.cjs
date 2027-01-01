"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {alertMix,breakEven,methods}=require("../web/alarm-core.js");
const {paths,scenarios}=require("../data/alarms.json");
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" vs "+y);
const onTime={early:0,eligible:100,miss:1};

test("rare changes: sensitivity is not the share of useful alerts",()=>{
  const r=alertMix(100,30,onTime,.01,10);
  close(r.hit,99);
  close(r.falseStable,2970);
  close(r.precision,1/31);
  close(r.missed,1);
  close(r.cost,2980);
  close(alertMix(100,1,onTime,.01,10).precision,.5);
  assert.equal(alertMix(100,0,onTime,0,10).precision,null);
  close(alertMix(100,30,onTime,1,10).precision,1);
});

test("a premature first alarm is both a false review and a lost detection",()=>{
  const r=alertMix(100,10,{early:50,eligible:50,miss:0},.5,2);
  close(r.hit,2500);
  close(r.falseEarly,2500);
  close(r.falseStable,500);
  close(r.missed,2500);
  close(r.precision,2500/5500);
  close(r.cost,8000);
});

test("threshold crossover equates full expected costs and depends on both alternatives",()=>{
  const at=(t,k)=>{
    const s=scenarios.ar.targets[t];
    return alertMix(paths,s.false.mean60,s.changes.reverse.mean60,.01,k);
  };
  const a=at(5,10), b=at(1,10);
  close(a.hit,59.2075); close(a.falseAlarms,488.525); close(a.cost,896.45);
  close(b.hit,34.875); close(b.falseAlarms,108.3125); close(b.cost,759.5625);
  const k=breakEven(a,b);
  close(k,15.62570635980684);
  close(k,breakEven(b,a));
  close(at(1,k).cost,at(5,k).cost);
  assert.ok(at(1,10).cost<at(5,10).cost && at(1,20).cost>at(5,20).cost);
  assert.equal(breakEven(a,a),null);
  assert.equal(breakEven(a,{missed:1,falseAlarms:1}),null);
});

test("all stored simulations conserve changed periods and charge each early alarm once per consequence",()=>{
  let n=0;
  for(const world of Object.values(scenarios))for(const s of Object.values(world.targets))
    for(const stats of Object.values(s.changes))for(const key of methods){
      const v=stats[key];
      for(const p of [0,.01,.3,1]){
        const r=alertMix(paths,s.false[key],v,p,17);
        close(r.hit+r.missed,10000*p);
        close(r.hit+r.falseAlarms,10000*(p*(paths-v.miss)+(1-p)*s.false[key])/paths);
        close(r.cost,10000*((1-p)*s.false[key]+p*(18*v.early+17*v.miss))/paths);
        assert.ok(r.precision===null || (r.precision>=0 && r.precision<=1));
      }
      n++;
    }
  assert.equal(n,108);
});

test("invalid counts, rates and costs are rejected",()=>{
  for(const args of [[100,101,onTime,.5,1],[100,0,{...onTime,early:1},.5,1],
      [100,2,{...onTime,miss:101},.5,1],[100,2,onTime,NaN,1],
      [100,2,onTime,1.2,10],[100,2,onTime,.5,-1],[100,2,onTime,.5,Infinity]])
    assert.throws(()=>alertMix(...args),RangeError);
});
