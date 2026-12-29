// Descriptive checks on matched daily errors. No independence assumption.
(function() {
  "use strict";
  function reviewPeriods(rows, size, threshold) {
    if (!Number.isInteger(size) || size < 1 || size > 15000 ||
        !Number.isInteger(threshold) || threshold < 1 || threshold > size) {
      throw new RangeError('Invalid size or threshold');
    }
    // The scorer supplies a single row per observed date, in ascending order.
    const periods = [];
    for (let i = 0; i < rows.length; i += size) {
      const group = rows.slice(i, i + size);
      let wins = 0, losses = 0, ties = 0, sum = 0;
      for (const r of group) {
        sum += r.gain;
        if (r.gain > 0) wins++;
        else if (r.gain < 0) losses++;
        else ties++;
      }
      const partial = group.length < size;
      periods.push({
        start: group[0].day,
        end: group[group.length - 1].day,
        days: group.length,
        wins, losses, ties,
        gain: sum / group.length,
        flagged: partial ? null : losses >= threshold
      });
    }
    return periods;
  }

  function periodCSV(periods, name, base, size, threshold) {
    const ident = /^[A-Za-z][A-Za-z0-9._-]{0,40}$/;
    if (typeof name !== 'string' || typeof base !== 'string' ||
        !ident.test(name) || !ident.test(base)) {
      throw new RangeError('Invalid model or baseline identifier');
    }
    const esc = s => /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    const lines = ['model,baseline,period_size,loss_threshold,start,end,days,wins,losses,ties,mae_gain,status'];
    for (const p of periods) {
      const status = p.flagged === null ? 'partial' : p.flagged ? 'review' : 'ok';
      lines.push([
        esc(name), esc(base), size, threshold,
        esc(p.start), esc(p.end), p.days, p.wins, p.losses, p.ties,
        p.gain, status
      ].join(','));
    }
    return lines.join('\r\n');
  }

  const api = {reviewPeriods, periodCSV};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.VBPeriods = api;
})();
