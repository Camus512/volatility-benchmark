// Sequential replay of one frozen monitoring episode. No threshold fitting here.
(function () {
  "use strict";
  const methods = ["mean20", "mean60", "ewma", "cusum"];
  function replay(rows, start, thresholds) {
    if (!Number.isInteger(start) || start < 252 || start >= rows.length) return null;
    if (!methods.every(m => Number.isFinite(thresholds[m]))) throw new RangeError("Invalid limit");
    const ref = rows.slice(start - 252, start).map(r => r.gain);
    const mean = ref.reduce((sum,x) => sum+x, 0)/252;
    const sd = Math.sqrt(ref.reduce((ss,x) => ss + (x-mean)**2, 0)/251);
    if (!Number.isFinite(sd) || sd <= 1e-12 * Math.max(...ref.map(Math.abs))) return null;
    // Conventional lag-one sample autocorrelation with a common mean.
    const lag1 = ref.slice(1).reduce((sum,x,i)=>sum+(x-mean)*(ref[i]-mean),0)/(251*sd*sd);
    const n = Math.min(252, rows.length - start);
    const first = Object.fromEntries(methods.map(m => [m,null]));
    const crossing = {}, z = [];
    let ewma=0, cusum=0;
    const average = w => z.length<w ? -Infinity : z.slice(-w).reduce((s,x)=>s+x,0)/w;
    for (let i=0; i<n; i++) {
      const drop = (mean-rows[start+i].gain)/sd;
      if (!Number.isFinite(drop)) return null;
      z.push(drop);
      ewma = .9*ewma + .1*drop;
      cusum = Math.max(0,cusum+drop-.25);
      const scores = {mean20:average(20), mean60:average(60), ewma, cusum};
      for (const key of methods) {
        if (first[key] === null && scores[key] > thresholds[key]) {
          first[key]=i+1;
          crossing[key]=scores[key];
        }
      }
    }
    return {mean,sd,lag1,n,first,crossing};
  }
  // The extension has independently calibrated limits. Replay deterministic
  // neighbours of each integer boundary, never a random threshold.
  function compareRules(rows,start,bounds) {
    const frozen={mean20:Number.MAX_VALUE};
    for (const key of ["mean60","ewma","cusum"]) frozen[key]=bounds[key].limit;
    const old=replay(rows,start,frozen);
    if (!old) return null;
    const {mean,sd,n}=old;
    const {mean60,ewma,cusum}=old.first;
    const first={streak:null,streak_loose:null,loss50:null,loss50_loose:null,
      mean60,ewma,cusum,small:null};
    let small=0, streak=0, loss50=0;
    for(let i=0;i<n;i++){
      const gain=rows[start+i].gain;
      small=Math.max(0,small+(mean-gain)/sd-.125);
      if(first.small===null && small>bounds.small.limit) first.small=i+1;
      streak=gain<0?streak+1:0;
      loss50+=Number(gain<0);
      if(i>=50) loss50-=Number(rows[start+i-50].gain<0);
      for(const key of ["streak","loss50"]){
        if(key==="loss50" && i<49) continue;
        const count=key==="streak"?streak:loss50;
        if(first[key]===null && count>bounds[key].limit) first[key]=i+1;
        if(first[key+"_loose"]===null && count>=bounds[key].limit) first[key+"_loose"]=i+1;
      }
    }
    return {first,n};
  }
  // Expected counts per 10,000 monitoring periods. Only the first alarm is acted on.
  function alertMix(paths,falseCount,{early,eligible,miss},p,ratio) {
    if(!Number.isSafeInteger(paths) || paths<=0 || early+eligible!==paths ||
       ![falseCount,early,eligible,miss].every(n=>Number.isSafeInteger(n) && n>=0 && n<=paths) ||
       miss>eligible) throw new RangeError("Inconsistent simulation counts");
    if(!Number.isFinite(p) || p<0 || p>1 || !Number.isFinite(ratio) || ratio<0)
      throw new RangeError("Invalid change probability or miss cost");
    const changed=10000*p/paths;
    const hit=changed*(eligible-miss);
    const falseStable=10000*(1-p)*falseCount/paths;
    const falseEarly=changed*early;
    // A premature review consumes the alarm and leaves the later decline undetected.
    const missed=changed*(early+miss);
    const falseAlarms=falseStable+falseEarly;
    const precision=hit+falseAlarms===0 ? null : hit/(hit+falseAlarms);
    return {hit,falseStable,falseEarly,falseAlarms,missed,precision,cost:falseAlarms+ratio*missed};
  }
  function breakEven(a,b) {
    // Solve Fa + r*Ma = Fb + r*Mb. A positive crossover needs opposing costs.
    const extraMisses=a.missed-b.missed;
    if(!extraMisses)return null;
    const ratio=(b.falseAlarms-a.falseAlarms)/extraMisses;
    return Number.isFinite(ratio) && ratio>0 ? ratio : null;
  }
  const api={methods,replay,compareRules,alertMix,breakEven};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  else window.VBAlarms=api;
})();
