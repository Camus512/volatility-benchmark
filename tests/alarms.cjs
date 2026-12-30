"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { replay, methods } = require("../web/alarm-core.js");
const data = require("../data/alarms.json");
const ref = Array.from({length:252}, (_, i) => i%2 ? 14 : 10);
const sd = 2*Math.sqrt(252/251);
const mk = gains => gains.map((gain,i)=>({gain,day:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10)}));
const limits = Object.fromEntries(methods.map(m=>[m,0]));
const calm = Array(252).fill(12);

test("reset, strict threshold, sample SD, freeze limits and stop after 252 observations",()=>{
  const rows = mk([1e6,...ref,...calm,-100]);
  const res = replay(rows,253,limits);
  assert.equal(res.mean,12);
  assert.equal(res.sd,sd);
  assert.equal(res.n,252);
  assert.deepEqual(res.first,{mean20:null,mean60:null,ewma:null,cusum:null});
  assert.equal(replay(rows,251,limits),null);
  assert.equal(replay(mk([...calm,4]),252,limits),null);
  assert.equal(replay(mk([...ref,NaN]),252,limits),null);
  assert.throws(()=>replay(rows,253,{}));
});
test("earliest full window and one-based first crossing",()=>{
  const rows = mk([...ref,...Array(65).fill(12-sd)]);
  const cutoffs={mean20:.99,mean60:.99,ewma:.3,cusum:2};
  assert.deepEqual(replay(rows,252,cutoffs).first,{mean20:20,mean60:60,ewma:4,cusum:3});
  assert.equal(replay(rows.slice(0,271),252,cutoffs).first.mean20,null);
  assert.equal(replay(rows.slice(0,311),252,cutoffs).first.mean60,null);
  const early=replay(rows.slice(0,312),252,cutoffs);
  assert.deepEqual(early.crossing,replay(rows,252,cutoffs).crossing);
  assert.equal(replay(mk([...ref,...calm.slice(1),-1]),252,limits).first.ewma,252);
});
test("each model receives the matching threshold, no reference prefix in rolling windows",()=>{
  const rows=mk([...ref,...Array(19).fill(12),12-10*sd,12]);
  const x=replay(rows,252,{...limits,mean20:.49});
  assert.equal(x.first.mean20,20);
  assert.ok(Math.abs(x.crossing.mean20-.5)<1e-12);
  assert.equal(x.first.mean60,null);
  assert.equal(x.first.cusum,20);
});
test("larger false-alarm budgets cannot delay a first alert on the same path",()=>{
  const rows=mk([...ref,...calm.map((v,i)=>v-i/50)]);
  for (const {targets} of Object.values(data.scenarios)) {
    const checks=[1,5,10].map(t=>replay(rows,252,targets[t].cutoff));
    for (const method of methods) {
      const [a,b,c]=checks.map(r=>r.first[method]??253);
      assert(a>=b && b>=c);
    }
  }
});

test("the historical replay matches the documented sensitivity check",()=>{
  const fs=require("node:fs");
  const path=require("node:path");
  const html=fs.readFileSync(path.resolve(__dirname,"../docs/index.html"),"utf8");
  const pack=JSON.parse(html.match(/<script id="study" type="application\/json">([^<]+)<\/script>/)[1]);
  assert.deepEqual(pack.alarms,data);
  const {days,values,names}=pack.monitor;
  const rows=days.map((day,i)=>({day, gain:values[names.indexOf("OLS")][i]-values[names.indexOf("ExtraTrees")][i]}));
  const start=rows.length-252;
  const first=["iid","ar","overlap"].map(kind=>{
    const stat=replay(rows,start,pack.alarms.scenarios[kind].targets[5].cutoff);
    assert.equal(stat.lag1.toFixed(2),"0.85");
    const t=stat.first.mean60;
    return t===null ? null : rows[start+t-1].day;
  });
  assert.deepEqual(first,["2026-04-03","2026-04-28",null]);
});

const { compareRules }=require("../web/alarm-core.js");
const { worlds }=require("../data/slow.json");
test("slow replay uses fixed neighbouring count thresholds and ignores future scores",()=>{
  const bounds=worlds.ar.bounds;
  const rows=mk([...ref,...Array(252).fill(-1)]);
  const r=compareRules(rows,252,bounds);
  assert.equal(r.first.streak,15);
  assert.equal(r.first.streak_loose,14);
  assert.equal(r.first.loss50,50);
  assert.equal(r.first.mean60,60);
  assert.equal(r.first.small,Math.floor(bounds.small.limit/(13/sd-.125))+1);
  for(const [method,t] of Object.entries(r.first)) {
    assert.equal(compareRules(rows.slice(0,251+t),252,bounds).first[method],null);
    assert.equal(compareRules(rows.slice(0,252+t),252,bounds).first[method],t);
  }
  assert.equal(compareRules(rows,251,bounds),null);
  assert.equal(compareRules(mk([...calm,1]),252,bounds),null);
  const tie=mk([...ref,...Array(14).fill(-1),0,...Array(14).fill(-1)]);
  assert.equal(compareRules(tie,252,bounds).first.streak,null);
  const ev=compareRules(rows,252,worlds.overlap.bounds);
  assert.equal(ev.first.loss50,null);
  assert.equal(ev.first.loss50_loose,50);
});
test("six alarms share the selected A-share data and respect the observation lag",()=>{
  const fs=require("node:fs"),path=require("node:path");
  const html=fs.readFileSync(path.resolve(__dirname,"../docs/index.html"),"utf8");
  const pack=JSON.parse(html.match(/<script id="study" type="application\/json">([^<]+)<\/script>/)[1]);
  assert.deepEqual(pack.slow.worlds,worlds);
  const {days,known,values,names}=pack.monitor;
  const rows=days.map((day,i)=>({day,known:known[i],gain:values[names.indexOf("OLS")][i]-values[names.indexOf("ExtraTrees")][i]}));
  const start=rows.length-252;
  const {first}=compareRules(rows,start,worlds.ar.bounds);
  assert.deepEqual(first,{streak:103,streak_loose:102,loss50:138,loss50_loose:136,mean60:116,ewma:158,cusum:139,small:146});
  assert.equal(rows[start+first.small-1].known,"2026-07-13");
  assert(Object.values(compareRules(rows,start,worlds.overlap.bounds).first).every(x=>x===null));
});
