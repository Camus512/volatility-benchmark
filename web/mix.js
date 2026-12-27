function startMix() {
  "use strict";

  function drawMix(p, x, zh) {
    const opt = Mix.best(p);
    if (!opt) return '';
    const W = 620,
      H = 296,
      L = 62,
      R = 30,
      T = 18,
      Bo = 50;
    const pw = W - L - R,
      ph = H - T - Bo;
    const N = 200,
      pts = [];
    let mn = Infinity,
      mx = -Infinity;
    for (let i = 0; i <= N; i++) {
      const xi = i / N,
        v = Mix.at(p, xi).sharpe;
      if (v === null) return '';
      pts.push(v);
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    if (mx - mn < 1e-9) {
      mx += 1;
      mn -= 1;
    }
    const padY = (mx - mn) * 0.12;
    let y0 = mn - padY,
      y1 = mx + padY;
    if (y0 < 0 && mn >= 0) y0 = 0;
    const X = t => L + t * pw;
    const Y = v => T + (y1 - v) / (y1 - y0) * ph;
    const f2 = v => v.toFixed(2);
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const v = y0 + (y1 - y0) * i / 4,
        yy = Y(v);
      g +=
        `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" stroke="#e3e8f0" stroke-width="1"/>`;
      g +=
        `<text x="${L - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="15" fill="#555">${f2(v)}</text>`;
    }
    for (let i = 0; i <= 4; i++) {
      const t = i / 4,
        xx = X(t);
      g += `<text x="${xx}" y="${H - Bo + 22}" text-anchor="middle" font-size="15" fill="#555">${i * 25}%</text>`;
    }
    let poly = '';
    for (let i = 0; i <= N; i++) poly += `${i ? ' ' : ''}${X(i / N).toFixed(2)},${Y(pts[i]).toFixed(2)}`;
    const area = `${X(0)},${Y(y0)} ${poly} ${X(1)},${Y(y0)}`;
    const guides =
      `<line x1="${X(opt.x)}" y1="${T}" x2="${X(opt.x)}" y2="${H - Bo}" stroke="#9aa5b8" stroke-width="1" stroke-dasharray="4 4"/>` +
      `<line x1="${X(x)}" y1="${T}" x2="${X(x)}" y2="${H - Bo}" stroke="#9aa5b8" stroke-width="1" stroke-dasharray="4 4"/>`;
    const cv = Mix.at(p, x).sharpe;
    const cur = cv !== null ? `<circle cx="${X(x)}" cy="${Y(cv)}" r="4" fill="#215bed"/>` : '';
    const op =
      `<circle cx="${X(opt.x)}" cy="${Y(opt.sharpe)}" r="6" fill="#fff" stroke="#18a058" stroke-width="2.5"/>`;
    const label = zh ? '夏普比率随策略 B 权重的变化' : 'Sharpe ratio versus weight in B';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;font-family:system-ui,-apple-system,sans-serif" role="img" aria-label="${label}">` +
      `<title>${label}</title>` +
      `<defs><linearGradient id="grad-mix" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#215bed" stop-opacity="0.22"/><stop offset="100%" stop-color="#215bed" stop-opacity="0.02"/></linearGradient></defs>` +
      `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>` +
      `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="none" stroke="#c9d2e0" stroke-width="1"/>` +
      g +
      `<polygon points="${area}" fill="url(#grad-mix)"/>` +
      `<polyline points="${poly}" fill="none" stroke="#215bed" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>` +
      guides + op + cur + `</svg>`;
  }

  function renderMix(p, x, zh) {
    const cur = Mix.at(p, x),
      best = Mix.best(p),
      eq = Mix.at(p, 0.5);
    const put = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const pct = v => (Math.round(v * 100) / 100).toFixed(2) + '%';
    const fmt = v => v == null ? '—' : v.toFixed(3);
    put('mxRet', pct(cur.ret));
    put('mxVol', pct(cur.vol));
    put('mxSharpe', fmt(cur.sharpe));
    put('mxSplit', 'B ' + +(x * 100).toFixed(2) + '% · C ' + +((1 - x) * 100).toFixed(2) + '%');
    put('mxR', Number(p.rho).toFixed(2));
    const plot = document.getElementById('mxPlot');
    const hint = document.getElementById('mxHint');
    const btn = document.getElementById('mxBest');
    if (btn) btn.disabled = !best;
    if (p.rho === -1) {
      if (plot) plot.innerHTML = '';
      put('mxPlot', zh ?
        '当相关性为 -1 且零波动时，x=1/3 处的夏普比率无定义。' :
        'At a correlation of -1, Sharpe is undefined at x=1/3, where volatility is zero.');
      if (hint) hint.textContent = zh ?
        '相关性为 -1 时，B 和 C 的波动能完全抵消，因此没有有限的最大夏普比率。' :
        'At a correlation of -1, the offsetting weights give no finite maximum Sharpe ratio.';
      return;
    }
    if (plot) plot.innerHTML = best ? drawMix(p, x, zh) : '';
    if (hint) hint.textContent = best ?
      (zh ?
        '最优配置约 B ' + +(best.x * 100).toFixed(2) + '%，最高夏普 ' + fmt(best.sharpe) + '，比等权高 ' + fmt(best.sharpe - eq
          .sharpe) + '。' :
        'Best mix is about B ' + +(best.x * 100).toFixed(2) + '% with max Sharpe ' + fmt(best.sharpe) +
        ', which is ' + fmt(best.sharpe - eq.sharpe) + ' above equal weights.') :
      '';
  }

  const el = id => document.getElementById(id);
  const text = (id, v) => el(id).textContent = v;
  const weight = el("mxWeight"),
    rho = el("mxRho");
  let zh = preferChinese(new URLSearchParams(location.hash.slice(1)));
  const t = (en, cn) => zh ? cn : en;
  const labels = [...document.querySelectorAll("[data-zh]")].map(e => [e, e.textContent]);
  const headerTexts = [
    [".eyebrow", "Portfolio lab · Two strategies", "组合实验 · 两种策略"],
    ["h1", "What changes when strategies move together?", "相关性如何改变最优配比？"],
    ["p", "Move the sliders to compare risk and return. Try ρ = 0.8 before changing the weights.",
      "先保持 B 占 30%，把相关系数调至 0.8。观察夏普比率，再试着找回曲线的最高点。"
    ]
  ];
  el("forecastView").hidden = true;
  el("mixView").hidden = false;
  const draw = () => renderMix(Mix.classroom(+rho.value), +weight.value / 100, zh);
  weight.oninput = rho.oninput = draw;
  el("mxBest").onclick = () => {
    const optimum = Mix.best(Mix.classroom(+rho.value));
    if (optimum) weight.value = (100 * optimum.x).toFixed(2);
    draw()
  };
  el("mxReset").onclick = () => {
    weight.value = 30;
    rho.value = 0;
    draw()
  };
  el("mxStress").onclick = () => {
    rho.value = .8;
    draw()
  };
  let sample, custom = false,
    shown = false,
    serial = 0;
  const fmt = n => n == null ? "—" : n.toFixed(3);

  function showTest() {
    el("mxClear").hidden = !custom;
    el("mxReveal").hidden = shown;
    el("mxLater").hidden = !shown;
    const {
      train,
      pick,
      later,
      fixed,
      equal
    } = sample;
    const mix = +(pick.x * 100).toFixed(2);
    text("mxIntro", custom ? t(
      "Your returns. Fit only on earlier dates. The sliders above use the original example.",
      "自有数据。只用前半段选择配比。上方滑块仍使用教学示例。") : t(
      "504 simulated daily returns. Only correlation changes between the two halves. Will the first mix still beat a 50/50 split?",
      "用 504 天的模拟收益做对照。两段中，B 和 C 各自的平均收益和波动率保持不变，只有相关系数改变。前半段选出的配比，后来还能跑赢五五分吗？"));
    text("mxTrain", "B " + mix + "% · C " + +(100 - mix).toFixed(2) + "%");
    text("mxTrainInfo", sample.first + " · ρ " + train.rho.toFixed(2) + " · " + t("Sharpe ", "夏普 ") + fmt(pick
      .sharpe));
    text("mxTestScore", t("Fixed ", "原配比 ") + fmt(fixed.sharpe) + "  /  " + t("Equal ", "五五分 ") + fmt(equal
      .sharpe));
    const bOnly = fmt(Mix.at(later, 1).sharpe), cOnly = fmt(Mix.at(later, 0).sharpe);
    text("mxCompare", sample.second + " · ρ " + later.rho.toFixed(2) +
      t(" · Sharpe for B alone ", " · 单持 B 的夏普 ") + bOnly + t(", C alone ", "，单持 C 为 ") + cOnly +
      (fixed.sharpe == null || equal.sharpe == null ? t(". A dash means zero volatility.", "。破折号表示波动率为零。") :
        !custom ? t(". Both mixes lag C alone.", "。两种配比都输给了单持 C。") : ""));
  }

  function setRows(rows, isPrivate) {
    const result = Mix.compare(rows);
    if (!result.pick) throw new RangeError();
    const period = (i, j) => rows[i].day + " → " + rows[j].day;
    sample = {
      ...result,
      first: period(0, result.split - 1),
      second: period(result.split, rows.length - 1)
    };
    custom = isPrivate;
    shown = false;
    showTest();
  }

  function reset() {
    serial++;
    text("mxError", "");
    setRows(Mix.demoReturns(), false)
  }
  el("mxReveal").onclick = () => {
    shown = true;
    showTest()
  };
  el("mxClear").onclick = reset;
  el("mxImport").onclick = () => el("mxFile").click();
  el("mxFile").onchange = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    reset();
    const token = serial;
    try {
      if (f.size > 2097152) throw Error(t("2 MiB limit.", "文件上限 2 MiB。"));
      const raw = await f.text();
      if (token !== serial) return;
      setRows(Mix.parseReturns(raw, zh ? "zh" : "en"), true);
    } catch (err) {
      if (token !== serial) return;
      text("mxError", t("Showing simulation. ", "当前显示模拟数据。") + (err instanceof RangeError ? t(
        "A zero-volatility case prevents this comparison.", "存在零波动情况，无法完成对照。") : err.message));
    }
  };
  el("mxExample").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([Mix.demoCSV()], {
      type: "text/csv;charset=utf-8"
    }));
    a.download = "strategy-returns-demo.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };

  function translate() {
    document.documentElement.lang = t("en", "zh-CN");
    document.title = t("Portfolio Lab", "组合实验") + " · Volatility Benchmark";
    for (const [e, en] of labels) e.textContent = t(en, e.dataset.zh);
    for (const [selector, en, cn] of headerTexts) document.querySelector("header .intro " + selector).textContent =
      t(en, cn);
    text("language", t("中文", "EN"));
    draw();
    showTest();
  }
  el("language").onclick = () => {
    zh = !zh;
    translate();
    if (location.protocol !== "file:") history.replaceState(null, "", location.pathname + location.search +
      languageHash(zh));
  };
  reset();
  translate();
}
