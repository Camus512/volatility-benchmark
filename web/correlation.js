function rhoPlot(series, zh, selected) {
  const W = window.matchMedia('(max-width:540px)').matches ? 462 : 800,
    H = 244,
    pl = 62,
    pr = 22,
    pt = 20,
    pb = 38,
    pw = W - pl - pr,
    ph = H - pt - pb;
  const data = [{
    origin: series[0].origin,
    end: series[0].origin,
    cumulative: 0
  }, ...series];
  const n = data.length,
    vals = data.map(d => +d.cumulative);
  const lo = Math.min(0, ...vals),
    hi = Math.max(0, ...vals),
    span = (hi - lo) || 1;
  const y = v => pt + ph - (v - lo) / span * ph;
  const x = i => pl + (n > 1 ? i / (n - 1) : 0) * pw;
  const r4 = b => String(b).match(/\d{4}/)[0];
  const dt = d => d.end || d.origin;
  const fmt = v => String(+v.toFixed(2));
  // 4 intermediate ticks between lo and hi plus the zero line tick
  const ticks = [0, 1, 2, 3].map(k => lo + span * (k + 1) / 5);
  const yTicks = [...[lo, ...ticks, hi].filter(v => Math.abs(v) > span * .15), 0];
  const lab = zh ? '累计绝对误差变化（模型相对基线）' : 'Cumulative absolute error vs baseline';
  const aria = zh ?
    `${lab}，共${n - 1}期，从 ${r4(data[0].end)} 年起累计值由 0 至 ${fmt(vals[vals.length - 1])}。` :
    `${lab}. ${n - 1} periods from ${r4(data[0].end)}, cumulative from 0 to ${fmt(vals[vals.length - 1])}.`;
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(n - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z`;
  const yT = yTicks.map((v, k) => {
    const yy = y(v),
      zero = v === 0,
      anchor = 'middle';
    return `<line x1="${pl}" y1="${yy.toFixed(1)}" x2="${W - pr}" y2="${yy.toFixed(1)}" stroke="${zero ? '#526482' : '#e6eaf1'}"${zero ? ' stroke-dasharray="5 4"' : ''} stroke-width="1"/>` +
      `<text x="${pl - 9}" y="${yy.toFixed(1)}" text-anchor="end" dominant-baseline="${anchor}" font-size="16" fill="${zero ? '#5b6472' : '#526482'}">${fmt(v)}</text>`;
  }).join('');
  const pick = [0, Math.round((n - 1) / 3), Math.round(2 * (n - 1) / 3), n - 1].filter((v, i, a) => a.indexOf(
    v) === i);
  const xT = pick.map(i => {
    const anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
    return `<line x1="${x(i).toFixed(1)}" y1="${pt + ph}" x2="${x(i).toFixed(1)}" y2="${pt + ph + 4}" stroke="#c3cad6"/>` +
      `<text x="${x(i).toFixed(1)}" y="${pt + ph + 19}" text-anchor="${anchor}" font-size="16" fill="#6b7482">${r4(dt(data[i]))}</text>`;
  }).join('');
  const lastX = x(selected + 1),
    lastY = y(vals[selected + 1]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${aria}" style="max-width:${W}px;height:auto;display:block;background:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;font-size:16px">
<defs><linearGradient id="rhoArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#215bed" stop-opacity=".26"/><stop offset="1" stop-color="#215bed" stop-opacity="0"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#fff"/>
${yT}
${xT}
<path d="${area}" fill="url(#rhoArea)"/>
<path d="${line}" fill="none" stroke="#215bed" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="5" fill="#215bed" stroke="#fff" stroke-width="1.5"/>
</svg>`;
}

function saveCorr(rows, pair) {
  const sel = rows.filter(r => pair === 'all' || r.pair === pair);
  const hdr = 'pair,origin,end,n,A,B,C,M,D,actual';
  const fmt = v => Number(v).toFixed(8);
  const line = r => [r.pair, r.origin, r.end, r.n, fmt(r.A), fmt(r.B), fmt(r.C), fmt((Number(r.A) + Number(r.B) +
    Number(r.C)) / 3), fmt(r.D), fmt(r.actual)].join(',');
  const csv = [hdr, ...sel.map(line)].join('\n');
  const url = URL.createObjectURL(new Blob([csv], {
    type: 'text/csv'
  }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `corr_${pair}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function startCorr(rows) {
  "use strict";
  const $ = id => document.getElementById(id);
  const put = (id, str) => $(id).textContent = str;
  const selects = $('crPair'),
    step = $('crStep'),
    cards = [...document.querySelectorAll('#crScores [data-base]')];
  const params = new URLSearchParams(location.search);
  let zh = preferChinese(new URLSearchParams(location.hash.slice(1)));
  const t = (en, cn) => zh ? cn : en;
  const labels = [...document.querySelectorAll('[data-zh]')].map(el => [el, el.textContent]);
  $('forecastView').hidden = true;
  $('corrView').hidden = false;
  selects.value = [...selects.options].some(o => o.value === params.get('pair')) ? params.get('pair') : 'all';
  let base = cards.some(c => c.dataset.base === params.get('base')) ? params.get('base') : 'M';
  let result, breakdown;

  function showMargins(i, row) {
    const r = breakdown.timeline[i];
    const fmt = x => x.toFixed(4);
    const group = (n, avg) => n === 0 ? t("None", "无") : t(n + " periods · " + fmt(avg) + " per period", n +
      " 期 · 平均相差 " + fmt(avg));
    const ties = r.ties ? t(" · " + r.ties + " ties", " · " + r.ties + " 期打平") : "";
    put("crThrough", t("First " + r.count + " periods through ", "前 " + r.count + " 期 · 截至 ") + row.end + ties);
    put("crWin", group(r.wins, r.avgGain));
    put("crLoss", group(r.losses, r.avgCost));
    put("crNet", "D " + fmt(r.d) + "  /  " + base + " " + fmt(r.b));
    put("crExplain", t("Compared with " + base + ", D saved " + fmt(r.gain) +
        " in absolute error on wins and added " + fmt(r.cost) + " on losses.",
        "与 " + base + " 相比，D 赢时累计少错 " + fmt(r.gain) + "，输时累计多错 " + fmt(r.cost) + "。") +
      (Math.abs(r.d - r.b) <= 1e-12 ? t(" The means tie.", "两者平均误差相同。") :
        t(" Lower error overall for " + (r.d < r.b ? "D" : base) + ".", (r.d < r.b ? "D" : base) + " 的平均误差更低。")));
  }

  function showPeriod() {
    const i = +step.value;
    const row = result.series[i];
    showMargins(i, row);
    put('crWindow', row.origin + ' → ' + row.end);
    put('crTrain', t('D trained on ' + row.n + ' earlier periods per pair.', 'D 用每组此前已结束的 ' + row.n + ' 期训练。'));
    put('crPeriod', base + ' ' + row.errors[base].toFixed(4) + '   /   D ' + row.errors.D.toFixed(4));
    const closer = row.gap > 0 ? 'D' : base;
    put('crWho', Math.abs(row.gap) < .0001 ? t('Nearly tied this period.', '本期两者接近。') : t(closer +
      ' was closer this period.', closer + ' 本期误差更小。'));
    step.setAttribute('aria-valuetext', row.origin + ' → ' + row.end);
    $('crPlot').innerHTML = rhoPlot(result.series, zh, i);
  }

  function render() {
    const pair = selects.value;
    const index = result ? +step.value : null;
    result = CorrBoard.compare(rows, pair, base);
    const {
      mae,
      wins,
      series
    } = result;
    breakdown = CorrBoard.margins(series);
    $('crFirst').disabled = breakdown.first < 0;
    put('crFirst', breakdown.first < 0 ? t('No such period', '当前对照没有此例') : t('First example', '跳到首次出现的例子'));
    step.max = series.length - 1;
    const requested = series.findIndex(r => r.end === params.get('through'));
    step.value = index ?? (requested < 0 ? series.length - 1 : requested);
    for (const c of cards) c.setAttribute('aria-pressed', c.dataset.base === base ? 'true' : 'false');
    for (const m of 'ABCMD') put('cr' + m, mae[m].toFixed(4));
    const first = series[0],
      last = series[series.length - 1];
    put('crMeta', first.origin + ' – ' + last.end + '  ·  ' + series.length + t(' non-overlapping periods',
      ' 个互不重叠的预测期'));
    const gap = mae[base] - mae.D,
      pct = (100 * Math.abs(gap) / mae[base]).toFixed(2) + '%';
    put('crTake', t('D’s average error was ' + pct + (gap > 0 ? ' lower' : ' higher') + ' than ' + base,
      'D 的平均误差比 ' + base + (gap > 0 ? ' 低 ' : ' 高 ') + pct));
    put('crCaption', t('D beat ' + base + ' in ' + wins + ' of ' + series.length + ' periods.', series.length +
      ' 期中，D 有 ' + wins + ' 期胜过 ' + base + '。'));

    showPeriod();
    syncLink();
  }

  function syncLink() {
    const pair = selects.value;
    if (location.protocol !== 'file:') {
      const query = new URLSearchParams({
        view: 'corr'
      });
      if (pair !== 'all') query.set('pair', pair);
      if (base !== 'M') query.set('base', base);
      if (+step.value < result.series.length - 1) query.set('through', result.series[+step.value].end);
      history.replaceState(null, '', location.pathname + '?' + query + languageHash(zh));
    }
  }

  function translate() {
    document.documentElement.lang = t('en', 'zh-CN');
    document.title = t('Correlation forecasts', '相关性预测') + ' · Volatility Benchmark';
    for (const [el, en] of labels) el.textContent = zh ? el.dataset.zh : en;
    const header = (sel, en, cn) => document.querySelector('header .intro ' + sel).textContent = t(en, cn);
    header('.eyebrow', 'Currency research · ECB reference rates', '外汇研究 · 欧洲央行参考汇率');
    header('h1', 'Can a model beat a simple average?', '机器学习能赢过简单平均吗？');
    header('p',
      'How closely will two currencies move together over the next 20 days? Compare five forecasts on the same dates.',
      '两种汇率在接下来 20 个观测日里会有多同步？让五种方法在相同日期预测日变化率的相关系数。');
    put('language', t('中文', 'EN'));
    render();
  }
  $('language').onclick = () => {
    zh = !zh;
    translate()
  };
  selects.onchange = render;
  step.oninput = showPeriod;
  step.onchange = syncLink;

  function jump(i) {
    step.value = i;
    showPeriod();
    syncLink();
  }
  $('crFirst').onclick = () => jump(breakdown.first);
  $('crLast').onclick = () => jump(result.series.length - 1);
  window.matchMedia('(max-width:540px)').addEventListener('change', showPeriod);
  for (const c of cards) c.onclick = () => {
    base = c.dataset.base;
    render()
  };
  $('crDownload').onclick = () => saveCorr(rows, selects.value);
  translate();
  if (params.get('through') === result.series[+step.value].end) {
    document.querySelector('.crBalance').scrollIntoView({ block: 'center' });
  }
}
