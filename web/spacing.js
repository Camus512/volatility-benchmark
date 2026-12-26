(() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c]));

  function bars(values, zh) {
    const v = values.map(x => Number(x) || 0);
    const max = Math.max(0, ...v.map(Math.abs));
    const scale = max || 1;
    const W = 640,
      H = 208,
      l = 61,
      r = 14,
      t = 18,
      b = 44;
    const pw = W - l - r,
      ph = H - t - b,
      cy = t + ph / 2;
    const barw = Math.min(22, (pw / 20) * 0.6);
    let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(zh?'20 个起点上的误差降幅':'Reduction in error by starting date')}" style="max-width:100%;height:auto;font-family:system-ui,sans-serif">`;
    out += '<rect width="100%" height="100%" fill="#ffffff"/>';
    out += '<g stroke="#d9dde1" stroke-width="1">';
    out += `<line x1="${l}" y1="${t}" x2="${l+pw}" y2="${t}"/>`;
    out += `<line x1="${l}" y1="${t+ph}" x2="${l+pw}" y2="${t+ph}"/>`;
    out += '</g>';
    out += '<g fill="#555" font-size="15" text-anchor="middle">';
    for (const x of [1, 5, 10, 15, 20]) {
      const cx = l + (x - 0.5) * (pw / 20);
      out += `<text x="${cx}" y="${H-22}">${x}</text>`;
    }
    out += `<text x="${l+pw/2}" y="${H-6}">${esc(zh?'每年从第几个预测日开始':'First scored day each year')}</text>`;
    out += '</g>';
    const f = val => {
      const a = Math.abs(val);
      return (a >= 10 ? val.toFixed(2) : val.toFixed(3)).replace(/^-0\.?0*$/, '0');
    };
    out += `<g fill="#555" font-size="15" text-anchor="end"><text x="${l-8}" y="${t+4}">${f(scale)}</text><text x="${l-8}" y="${cy+3}">0</text><text x="${l-8}" y="${t+ph+3}">${f(-scale)}</text></g>`;
    const pts = v.map((val, i) => {
      const x = l + i * (pw / 20) + (pw / 20 - barw) / 2;
      const h = Math.max(0, Math.abs(val) / scale * (ph / 2));
      const y = val >= 0 ? cy - h : cy;
      const col = val >= 0 ? '#087765' : '#b84318';
      const label = `${zh?'起点':'Start'} ${i+1}, ${val.toFixed(4)} bp`;
      return `<g><title>${esc(label)}</title><rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barw.toFixed(2)}" height="${h.toFixed(2)}" fill="${col}"/></g>`;
    });
    out += pts.join('');
    out += `<line x1="${l}" y1="${cy}" x2="${l+pw}" y2="${cy}" stroke="#222" stroke-width="1.5"/>`;
    out += '</svg>';
    return out;
  }

  const records = data.spacing;
  const model = byId("sModel"),
    question = byId("sQuestion");
  const options = [...new Set(records.map(row => row.model))];
  for (const name of options) model.add(new Option(name, name));
  model.value = "XGBoost";
  let choice;
  const buttons = [...document.querySelectorAll("#spacing [data-choice-days]")];

  function show() {
    const key = question.value,
      m = model.value;
    const rows = records.filter(r => r.model === m);
    const gains = rows.map(row => row[key]);
    const n = gains.filter(g => g > 0).length;
    const self = key === "algorithm_bp" && m === "OLS";
    text("sResult", self ? tx("OLS is the reference. All differences are zero.", "OLS 本身就是基准，每组差值均为零。") : tx(`${m} · Lower error at ${n}/20 starts`, `${m} · ${n}/20 个起点的误差下降`));
    byId("sPlot").innerHTML = bars(gains, state.zh);
    const range = [Math.min(...gains), Math.max(...gains)].map(signed).join(" ~ ");
    text("sRange", tx(`Change in MAE from ${range} daily bp. Positive means less error. Each bar uses ${Math.min(...rows.map(r=>r.days))}–${Math.max(...rows.map(r=>r.days))} dates.`, `平均绝对误差降幅为 ${range} 日基点。正值表示误差变小。每根柱子对应 ${Math.min(...rows.map(r=>r.days))} 至 ${Math.max(...rows.map(r=>r.days))} 个预测日。`));
    byId("sIssue").href = "https://github.com/Camus512/volatility-benchmark/issues/new?" + new URLSearchParams({
      title: `Schedule check · ${m} · ${key}`,
      body: "Please include the starting day (1–20), website value, reproduced value and steps. Share aggregate errors only. No private data."
    });
    if (choice) {
      const correct = choice === "19";
      text("sAnswer", tx((correct ? "Correct. " : "They share 19 returns. ") + "Days 1–20 and 2–21 both contain days 2–20. A single shock can affect both scores.", (correct ? "答对了。" : "共用 19 天。") + "第 1 到 20 天和第 2 到 21 天都包含第 2 到 20 天。一次大幅波动可能同时影响两次评分。"));
    }
  }
  for (const btn of buttons) btn.onclick = () => {
    choice = btn.dataset.choiceDays;
    for (const el of buttons) el.setAttribute("aria-pressed", String(btn === el));
    show();
  };
  byId("sExport").onclick = () => {
    const fields = ["model", "offset", "days", "feature_bp", "algorithm_bp"];
    const csv = ["model,start_day,days,feature_bp,algorithm_bp", ...records.map(row => fields.map(f => f === "offset" ? row.offset + 1 : row[f]).join(","))].join("\r\n") + "\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], {
      type: "text/csv;charset=utf-8"
    }));
    a.download = "volatility-schedules.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  model.onchange = question.onchange = show;
  new MutationObserver(show).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"]
  });
  show();
  if (new URLSearchParams(location.search).get("study") === "spacing") {
    addEventListener("load", () => {
      byId("spacing").scrollIntoView({
        block: "start"
      })
    }, {
      once: true
    });
  }
})();
