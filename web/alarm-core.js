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
  const api={methods,replay};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  else window.VBAlarms=api;
})();
