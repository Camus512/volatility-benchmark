// One preselected candidate. Both intervals use the same dates, so agreement
// measures sensitivity to block length, not independent replication.
(() => {
  "use strict";
  function decide(d) {
    if (d.days && d.ties === d.days) return "tie";
    const pair = [20, 40].map(block => d.checks.find(c => c.block === block)?.ci);
    if (pair.some(c => !c || !Number.isFinite(c[0]) || !Number.isFinite(c[1]))) return "short";
    const direction = ([lo, hi]) => lo > 0 ? 1 : hi < 0 ? -1 : 0;
    const [a, b] = pair.map(direction);
    if (a !== b) return "mixed";
    if (a === 1 && d.gain > 0) return "lower";
    if (a === -1 && d.gain < 0) return "higher";
    return "uncertain";
  }

  function compare(text, lang) {
    const r = VB.score(text, 20, lang, true);
    const [base, m] = r.models;
    const result = {
      model: m.name, base: base.name, days: r.days, observations: r.observations,
      from: r.start, to: r.end, mae: m.mae, baseMae: base.mae,
      gain: m.gain, pct: m.pct, ...m.paired,
      checks: [{block:20, ci:m.ci}, {block:40, ci:r.longInterval}]
    };
    return {...result, verdict: decide(result)};
  }

  // Keep the numerical result separate from the analyst's sample declaration.
  function assess(verdict, provenance) {
    if (verdict !== "lower") return verdict;
    if (provenance === "heldout") return "lower";
    return provenance === "reused" ? "exploratory" : "unverified";
  }

  const api = {decide, compare, assess};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.Check = api;
})();
