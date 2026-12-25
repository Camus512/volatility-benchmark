function watchCard(r, limit, tr, href) {
  const n = v => typeof v === "number" && Number.isFinite(v);
  const p = v => n(v) ? v.toFixed(2) + "%" : "—";
  const d = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? v : "—";
  const e = s => String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  } [c]));
  const cut = n(limit) && limit >= 0 && limit <= 100 ? limit : 80;

  const state = Watch.state(r, cut);
  const stateLabel = {
    stale: tr("Stale", "数据过期"),
    crossed: tr("Newly above", "新达提醒线"),
    high: tr("Above limit", "达到提醒线"),
    cooled: tr("Cooled", "已回落"),
    normal: tr("Below limit", "低于提醒线")
  } [state] || tr("Below limit", "低于提醒线");

  const pct = n(r.percentile) ? Math.max(0, Math.min(100, r.percentile)) : 0;
  const ref = r.mark && !r.missing ? r.mark : r.prev;
  const refType = r.mark && !r.missing ? tr("Saved", "保存时") : tr("5 sessions ago", "5 个交易日前");
  const refText = ref && n(ref.percentile) && /^\d{4}-\d{2}-\d{2}$/.test(String(ref.date)) ?
    `${refType} · ${ref.date} · ${ref.percentile.toFixed(1)}% · ${r.percentile >= ref.percentile ? "+" : ""}${(r.percentile - ref.percentile).toFixed(1)}${tr(" pts"," 个分位点")}` :
    `${tr("reference", "参照")} ${tr("unavailable", "不可用")}`;

  const trail = Array.isArray(r.trail) ? r.trail.filter(n) : [];
  let poly = "";
  if (trail.length > 1) {
    const lo = Math.min(...trail),
      hi = Math.max(...trail),
      span = hi - lo || 1;
    const pts = trail.map((v, i) => {
      const x = 280 * i / (trail.length - 1);
      const y = 56 - ((v - lo) / span) * 52 - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    poly =
      `<polyline points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" aria-hidden="true"/>`;
  }


  const check = [],
    flags = [];
  const m = r.mark;
  if (r.missing) check.push(tr("The saved date is absent from this feed. Check the price source.",
    "数据中缺少记录日，请检查行情。"));
  else if (m && !r.future) {
    check.push(tr(`Forecast on ${m.date} · ${p(m.prediction)}`, `${m.date} 预测 · ${p(m.prediction)}`));
    if (r.actual == null) check.push(tr(`${r.age} of 20 sessions complete`, `已过 ${r.age} / 20 个交易日`));
    else {
      const err = v => Math.abs(v - r.actual).toFixed(3);
      check.push(tr(`Realized through ${r.end} · ${p(r.actual)}`, `截至 ${r.end} 实际 · ${p(r.actual)}`));
      check.push(tr(`Absolute error ${err(m.prediction)} pts vs ${err(m.baseline)} for the baseline.`,
        `预测偏差 ${err(m.prediction)} 个百分点，基准偏差 ${err(m.baseline)} 个百分点。`));
    }
  }
  if (r.stale || r.future) flags.push(tr("Check the date. Excluded from alerts.", "日期异常或超过一周未更新，不计入提醒。"));
  if (r.warning) flags.push(tr("Check for gaps or extreme moves.", "有日期缺口或极端涨跌，请核对行情。"));
  return `<article class="wCard" data-state="${e(state)}">
  <div class="wHead">
    <a href="${e(href)}" rel="noopener">${e(r.symbol)} ↗</a>
    <span>${e(stateLabel)}</span>
  </div>
  <small>${tr("As of", "截至")} ${e(d(r.date))}</small>
  <div class="wRank">
    <strong>${n(r.percentile) ? r.percentile.toFixed(1) + "%" : "—"}</strong>
    <span>${tr("Volatility percentile", "波动率历史分位")}</span>
  </div>
  <div class="wBar" aria-hidden="true">
    <i style="width:${pct.toFixed(1)}%"></i><b style="left:${cut.toFixed(1)}%"></b>
  </div>
  <small class="wChange">${e(refText)}</small>
  <svg class="wTrend" width="100%" viewBox="0 0 280 56" role="img" aria-label="${tr("30-session volatility trend", "30个交易日波动趋势")}">${poly}</svg>
  <div class="wPair">
    <div><small>${tr("Last 20 daily vol", "近 20 日实际")}</small><strong>${p(r.baseline)}</strong></div>
    <div><small>${tr("Next 20 estimate", "未来 20 日预估")}</small><strong>${p(r.prediction)}</strong></div>
  </div>
  ${check.length ? `<div class="wCheck">${check.map(e).join("<br>")}</div>` : ""}
  ${flags.length ? `<div class="wWarn">${flags.map(e).join("<br>")}</div>` : ""}
</article>`;
}

function mountWatch(tr, langHash) {
  const $ = (s) => document.getElementById(s),
    picks = $("wPicks"),
    count = $("wCount"),
    limSel = $("wLimit"),
    btnR = $("wRefresh"),
    btnS = $("wSave"),
    btnC = $("wClear"),
    btnE = $("wCsv"),
    notice = $("wNotice"),
    sum = $("wSummary"),
    cards = $("wCards"),
    KEY = "vb-watch-v1",
    SYMS = Watch.symbols,
    storeMap = new Map(),
    snapMap = new Map(),
    st = {
      sel: [],
      limit: 80,
      marks: {}
    };
  let ctrl = null,
    busy = false,
    saved = false,
    okResults = [];

  const chip = (s, label) => {
    const id = "wp-" + s,
      l = document.createElement("label");
    l.htmlFor = id;
    l.className = "tick";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = id;
    cb.value = s;
    cb.checked = st.sel.includes(s);
    cb.addEventListener("change", onPick);
    l.append(cb, document.createTextNode(" " + label));
    return l;
  };

  function renderPicks() {
    picks.textContent = "";
    SYMS.forEach((s) => picks.append(chip(s, s)));
    limSel.value = String(st.limit);
    renderCount();
  }

  function renderCount() {
    count.textContent = st.sel.length + "/8";
  }

  function load() {
    let raw;
    try {
      raw = localStorage.getItem(KEY)
    } catch {}
    const data = Watch.parse(raw);
    st.sel = data.symbols;
    st.limit = data.limit;
    st.marks = data.marks;
    saved = !!raw;
  }

  function setNotice(t, cls) {
    notice.textContent = t || "";
    notice.className = cls || "";
  }

  async function onPick(e) {
    if (e.target.checked) {
      if (st.sel.length >= 8) {
        e.target.checked = false;
        setNotice(tr("At most 8 symbols.", "最多 8 个标的。"), "warn");
        return;
      }
      if (!SYMS.includes(e.target.value)) return;
      st.sel.push(e.target.value);
    } else if (st.sel.length === 1) {
      e.target.checked = true;
      setNotice(tr("Keep at least one stock.", "请至少保留一只股票。"), "warn");
      return;
    } else st.sel = st.sel.filter((s) => s !== e.target.value);
    renderCount();
    refresh(false);
  }
  limSel.addEventListener("change", () => {
    st.limit = +limSel.value;
    setNotice("");
    render();
  });


  async function refresh(all) {
    ctrl?.abort();
    const c = ctrl = new AbortController();
    if (all) {
      snapMap.clear();
      storeMap.clear()
    }
    const needed = st.sel.filter(s => !snapMap.has(s));
    setNotice("");
    busy = needed.length > 0;
    render();
    await Prices.batch(needed, c.signal, async (sym, signal) => {
      const rows = Risk.parsePrices(await Prices.read(sym, signal)).rows;
      return {
        rows,
        snap: Watch.snapshot(rows, st.marks[sym])
      };
    }, (sym, data) => {
      if (data) {
        storeMap.set(sym, data.rows);
        snapMap.set(sym, data.snap)
      }
      render();
    });
    if (c.signal.aborted) return;
    busy = false;
    render();
  }

  function render() {
    okResults = st.sel.filter(s => snapMap.has(s)).map(symbol => ({
      symbol,
      ...snapMap.get(symbol)
    }));
    const good = r => !r.stale && !r.future;
    okResults.sort((a, b) => Number(good(b)) - Number(good(a)) || b.percentile - a.percentile);
    const fresh = okResults.filter(good),
      high = fresh.filter(r => r.percentile >= st.limit);
    const excluded = st.sel.length - fresh.length;
    const top = fresh[0];
    const pending = st.sel.filter(s => !snapMap.has(s));
    const loading = tr("Loading prices…", "正在读取行情…");
    let headline = top ? tr(`${high.length} of ${fresh.length} at or above P${st.limit}`,
      `${fresh.length} 只中有 ${high.length} 只达到提醒线 P${st.limit}`) : tr("No recent prices", "暂无近期行情");
    if (excluded) headline += tr(` · ${excluded} excluded`, ` · ${excluded} 只未计入`);
    sum.textContent = busy ? loading + " " + okResults.length + "/" + st.sel.length : headline;
    btnR.disabled = busy;
    btnS.disabled = busy || !!excluded;
    btnE.disabled = busy || !okResults.length;
    btnC.hidden = !saved;
    btnC.disabled = busy;
    const link = r => "risk.html?stock=" + r.symbol + "&asof=" + r.date + langHash();
    cards.innerHTML = okResults.map(r => watchCard(r, st.limit, tr, link(r))).join("") + pending.map(s =>
      `<article class="wCard" data-state="error"><strong>${s}</strong><p>${busy?loading:tr("Price feed unavailable. Refresh to retry.","暂时无法读取行情，请点击刷新重试。")}</p></article>`
      ).join("");
  }
  btnR.addEventListener("click", () => refresh(true));

  btnS.addEventListener("click", async () => {
    if (!st.sel.length) {
      setNotice(tr("Select symbols first.", "请先选择标的。"), "warn");
      return;
    }
    if (btnS.disabled) return;
    const rows = st.sel.map(s => [s, storeMap.get(s)]);
    const existing = Object.keys(st.marks).length > 0 || saved;
    if (existing && !confirm(tr("Replace the list and renew completed forecasts? Pending forecasts for retained stocks will be kept.",
        "更新列表并重记到期预测？保留股票的未到期预测会继续跟踪，移除股票的记录会删除。"))) return;
    const marks = {};
    for (const r of okResults) marks[r.symbol] = r.mark && !r.missing && r.age < 20 ? r.mark : Watch.mark(r);
    try {
      localStorage.setItem(KEY, JSON.stringify({
        symbols: st.sel.slice(),
        limit: st.limit,
        marks
      }));
      st.marks = marks;
      saved = true;
      for (const [s, r] of rows) snapMap.set(s, Watch.snapshot(r, marks[s]));
      render();
      setNotice(tr("Saved locally. Return after 20 sessions to check errors.", "已保存到本机。满 20 个交易日后可回来核对误差。"),
        "ok");
    } catch (_) {
      setNotice(tr("Storage denied; nothing saved.", "存储被拒绝，未保存。"), "warn");
    }
  });

  btnC.addEventListener("click", () => {
    if (!confirm(tr("Forget saved settings and records?", "忘记已保存的设置和记录？"))) return;
    try {
      localStorage.removeItem(KEY);
    } catch (_) {
      setNotice(tr("Storage denied.", "浏览器不允许访问存储。"), "warn");
      return;
    }
    st.marks = {};
    saved = false;
    for (const s of st.sel) {
      const r = storeMap.get(s);
      if (r) try {
        snapMap.set(s, Watch.snapshot(r, null));
      } catch (_) {}
    }
    render();
    setNotice(tr("Cleared.", "已清除。"), "ok");
  });

  btnE.addEventListener("click", () => {
    const ok = okResults;
    if (!ok.length) {
      setNotice(tr("Nothing to export.", "无可导出数据。"), "warn");
      return;
    }
    const csv = Watch.csv(ok, st.limit);
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8"
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "watch.csv";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  load();
  renderPicks();
  refresh(false);

  return function refreshLanguage() {
    setNotice("");
    render();
  };
}
