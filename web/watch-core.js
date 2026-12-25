const Watch = (() => {
  const VALID = "AAPL ACN ADBE CRM DELL GOOG INTU LRCX META MSFT NFLX NVDA ORCL QCOM RMD SAP TSLA TSM UBER"
    .split(" ");
  const DEF = ["NVDA", "AAPL", "MSFT"],
    DEF_LIMIT = 80,
    LIMITS = [70, 80, 90, 95];
  const p2 = n => String(n).padStart(2, "0");
  const utcStr = ms => {
    const d = ms instanceof Date ? ms : new Date(ms);
    return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
  };
  const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s +
    "T00:00:00Z")) && utcStr(new Date(s + "T00:00:00Z")) === s;
  const dayNum = s => Date.parse(s + "T00:00:00Z") / 864e5;
  const num = v => typeof v === "number" && isFinite(v) && v >= 0 && v <= 1e12;

  function cleanMark(m) {
    if (!m || typeof m !== "object") return null;
    if (!isDate(m.date) || !num(m.baseline) || !num(m.prediction) || !num(m.percentile) || m.percentile > 100)
      return null;
    return {
      date: m.date,
      baseline: m.baseline,
      prediction: m.prediction,
      percentile: m.percentile
    };
  }

  function cleanSyms(a) {
    if (!Array.isArray(a) || a.length < 1 || a.length > 8) return null;
    const out = [];
    for (const s of a) {
      if (typeof s !== "string" || VALID.indexOf(s) < 0 || out.indexOf(s) >= 0) return null;
      out.push(s);
    }
    return out;
  }

  function parse(localJSON) {
    let o = localJSON;
    if (typeof o === "string") {
      try {
        o = JSON.parse(o);
      } catch (e) {
        o = null;
      }
    }
    if (!o || typeof o !== "object") o = {};
    const symbols = cleanSyms(o.symbols) || DEF.slice();
    const limit = LIMITS.indexOf(o.limit) >= 0 ? o.limit : DEF_LIMIT;
    const marks = {};
    if (o.marks && typeof o.marks === "object") {
      for (const s of symbols) {
        if (Object.prototype.hasOwnProperty.call(o.marks, s)) {
          const m = cleanMark(o.marks[s]);
          if (m) marks[s] = m;
        }
      }
    }
    return {
      symbols,
      limit,
      marks
    };
  }

  function reference(s) {
    return s.mark && !s.missing ? s.mark : s.prev;
  }

  function snapshot(rows, mark = null, today = Date.now()) {
    const n = rows.length,
      latest = rows[n - 1];
    const nowDay = Math.floor(today / 86400000);
    const latestDay = dayNum(latest.date);
    const future = latestDay > nowDay;
    const stale = !future && nowDay - latestDay > 7;

    const cur = Risk.analyze(rows, n - 1);
    const prev = n >= Risk.MIN + 5 ?
      (({
        date,
        baseline,
        percentile
      }) => ({
        date,
        baseline,
        percentile
      }))(Risk.analyze(rows, n - 6)) :
      null;

    const saved = mark ? cleanMark(mark) : null;
    let age = null,
      actual = null,
      end = null,
      missing = false;
    if (saved) {
      const idx = rows.findIndex(r => r.date === saved.date);
      if (idx === -1) {
        missing = true;
      } else {
        age = n - 1 - idx;
        const out = Risk.outcome(rows, idx);
        if (!future && out != null) {
          actual = out;
          end = rows[Math.min(idx + 20, n - 1)].date;
        }
      }
    }

    return {
      date: cur.date,
      baseline: cur.baseline,
      prediction: cur.prediction,
      percentile: cur.percentile,
      prev,
      mark: saved,
      age,
      actual,
      end,
      stale,
      warning: cur.jumps + cur.gaps > 0,
      future,
      missing,
      trail: Risk.recentPath(rows)
    };
  }

  function state(snap, limit) {
    if (!snap || snap.stale || snap.future) return 'stale';
    const cur = snap.percentile;
    const ref = reference(snap)?.percentile;

    if (cur >= limit) {
      return ref != null && ref < limit ? 'crossed' : 'high';
    }
    if (ref != null && ref >= limit) return 'cooled';
    return 'normal';
  }

  function csv(results, limit) {
    const header =
      "symbol,asof,daily_vol_pct,percentile,ref_date,ref_type,ref_vol_pct,vol_change_pp,percentile_change,estimate_pct,threshold,status,record_date,recorded_estimate_pct,recorded_baseline_pct,elapsed_sessions,target_end,actual_pct,model_error_pp,baseline_error_pp,price_warning,record_missing";
    const lines = [header];
    for (const r of results) {
      if (!VALID.includes(r.symbol)) continue;
      const ref = reference(r),
        saved = r.mark;
      const error = v => r.actual == null ? null : Math.abs(v - r.actual);
      lines.push([r.symbol, r.date, r.baseline, r.percentile, ref?.date, ref ? (ref === saved ? "saved" :
          "five_sessions") : "", ref?.baseline, ref ? r.baseline - ref.baseline : null, ref ? r
        .percentile - ref.percentile : null, r.prediction, limit, state(r, limit), saved?.date, saved
        ?.prediction, saved?.baseline, r.age, r.end, r.actual, error(saved?.prediction), error(saved
          ?.baseline), Number(r.warning), Number(r.missing)
      ].join(","));
    }
    return lines.join("\r\n") + "\r\n";
  }
  return {
    symbols: VALID,
    parse,
    snapshot,
    mark: cleanMark,
    state,
    reference,
    csv
  };
})();
if (typeof module !== "undefined") module.exports = Watch;
