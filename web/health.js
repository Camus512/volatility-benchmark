// A gain is a paired loss difference (positive favours the candidate) or an oriented Rank IC.
(function () {
  "use strict";
  function validate(rows, size) {
    if (!Number.isInteger(size) || size < 1 || size > 500) throw new RangeError("Invalid window size");
    for (let i=0; i<rows.length; i++) {
      if (!Number.isFinite(rows[i].gain) || typeof rows[i].day !== "string" ||
          (i && rows[i].day <= rows[i-1].day)) throw new RangeError("Expected one finite gain per sorted date");
    }
  }

  // Resample consecutive runs of paired daily gains, wrapping within one window only.
  function draws(values, block, seed) {
    const n = values.length;
    if (n < 6 * block || values.every(v => v === values[0])) return null;
    const prefix = new Float64Array(n + block);
    for (let i=0; i<prefix.length-1; i++) prefix[i+1] = prefix[i] + values[i % n];
    // Mulberry32. Use distinct seeds for the two separated periods.
    let s = (seed | 0) ^ 0x9e3779b9;
    const rnd = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = new Float64Array(3000);
    for (let i=0; i<out.length; i++) {
      let sum=0;
      for (let k=0; k<n; k+=block) {
        const j=Math.floor(rnd()*n);
        sum += prefix[j+Math.min(block,n-k)] - prefix[j];
      }
      out[i]=sum/n;
    }
    return out;
  }
  function interval(sample) {
    if (!sample) return null;
    const sorted = sample.slice().sort();
    const q = p => {
      const x = p*(sorted.length-1), i=Math.floor(x);
      return sorted[i]+(x-i)*(sorted[i+1]-sorted[i]);
    };
    const l=q(.025), h=q(.975);
    // A repeating series can have no block-level variation.
    return h-l > 1e-12*Math.max(Math.abs(l),Math.abs(h)) ? [l,h] : null;
  }
  function average(rows, end, size) {
    let sum=0;
    for (let i=end-size; i<end; i++) sum+=rows[i].gain;
    return sum/size;
  }

  function audit(rows, size, block) {
    validate(rows,size);
    if (!Number.isInteger(block) || block<1 || block>60) throw new RangeError("Invalid block length");
    const skip=block-1, needed=2*size+skip, n=rows.length;
    function period(end, seed) {
      if (end<size) return [null,null];
      const a=rows.slice(end-size,end).map(r=>r.gain);
      const sample=draws(a,block,seed);
      const wins=a.filter(v=>v>0).length, losses=a.filter(v=>v<0).length;
      const ci=interval(sample);
      return [{
        start:rows[end-size].day, end:rows[end-1].day, mean:average(rows,end,size),
        wins, losses, ties:size-wins-losses, ci
      }, ci ? sample : null];
    }
    const [recent,x]=period(n,20261229);
    const [previous,y]=period(n-size-skip,79031);
    // Difference of draws, not a comparison of the two intervals' endpoints.
    const delta=previous ? {
      mean:recent.mean-previous.mean,
      ci:x && y ? interval(x.map((v,i)=>v-y[i])) : null
    } : null;
    return {recent,previous,delta,needed,skip};
  }

  function rolling(rows,size) {
    validate(rows,size);
    const out=[];
    // Bounded windows. Recompute independently to avoid stale round-off after large outliers.
    for(let end=size; end<=rows.length; end++) {
      out.push({day:rows[end-1].day,mean:average(rows,end,size)});
    }
    return out;
  }

  function direction(stat) {
    return !stat ? "short" : !stat.ci ? "sample" :
      stat.ci[0]>0 ? "above" : stat.ci[1]<0 ? "below" : "unclear";
  }
  // Same equal-date windows and exclusion gap as audit. Rank IC has no MAE.
  function decompose(rows,size,skip) {
    if (!Number.isInteger(size) || size<1 || !Number.isInteger(skip) || skip<0 ||
        rows.length<2*size+skip) return null;
    const mean=(end,key)=>rows.slice(end-size,end).reduce((s,r)=>s+r[key]/size,0);
    const result={};
    for (const [name,key] of [["base","baseMAE"],["model","modelMAE"]]) {
      const previous=mean(rows.length-size-skip,key), recent=mean(rows.length,key);
      if (!Number.isFinite(previous) || !Number.isFinite(recent)) return null;
      result[name]={previous,recent,delta:recent-previous};
    }
    return result;
  }
  const api={audit,rolling,direction,decompose};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  else window.VBHealth=api;
})();
