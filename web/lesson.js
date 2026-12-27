// The example never enters the study, the lab or the public competition.
(() => {
  const prices = [
    [100, 100.45, 100.11, 100.8, 100.57, 100, 99.32, 99.66, 99.09, 99.89, 100.23, 100.91, 100.57, 100.23, 100.57,
      101.02, 100.45, 99.66, 99.43, 99.77, 100
    ],
    [100, 102.04, 100.68, 104.17, 105.82, 102.62, 99.03, 101.45, 97.09, 94.77, 99.22, 102.52, 101.45, 105.33, 103.3,
      99.61, 95.54, 94.18, 97.77, 97.09, 100
    ]
  ];
  const forecasts = [1, 2.5];
  const volatility = series => {
    const changes = series.slice(1).map((v, i) => 100 * (v / series[i] - 1));
    const mean = changes.reduce((a, b) => a + b, 0) / changes.length;
    return Math.sqrt(changes.reduce((s, v) => s + (v - mean) ** 2, 0) / changes.length);
  };
  // Round before comparing so a reader can reproduce the exercise by hand.
  const values = prices.map(series => Number(volatility(series).toFixed(1)));
  const errors = forecasts.map(guess => Math.abs(values[1] - guess));
  if (typeof document === "undefined") {
    module.exports = {
      prices,
      values,
      forecasts,
      errors,
      volatility
    };
    return;
  }
  const percent = v => v.toFixed(1) + "%";
  const demo = byId("tryDemo");
  const choices = [...demo.querySelectorAll("[data-choice]")];
  const reset = demo.querySelector("[data-reset]");
  const answers = [];

  function pricePlot() {
    const x = i => 39 + 22.5 * i,
      y = p => 74 - (p - 100) * 10;
    const path = series => series.map((p, i) => (i ? "L" : "M") + x(i) + "," + y(p).toFixed(1)).join(" ");
    const grid = [106, 103, 100, 97, 94].map(p => `<path d="M39 ${y(p)}H489" stroke="${p===100?"#597196":"#2b4365"}" stroke-width="1"/>
      <text x="29" y="${y(p)+4}" text-anchor="end">${p}</text>`).join("");
    const dates = [0, 5, 10, 15, 20].map(i =>
      `<text x="${x(i)}" y="162" text-anchor="${i===0?"start":i===20?"end":"middle"}">${i?tx("Day "+i,"第 "+i+" 天"):tx("Start","起点")}</text>`
      ).join("");
    const description = tx("Stock A stays near 100. Stock B ranges from about 94 to 106. Both end at 100.",
      "股票 A 始终在 100 元附近。股票 B 最低约 94 元，最高约 106 元。两只都收在 100 元。");
    return `<svg viewBox="0 0 502 174" role="img" aria-label="${description}">
      <g fill="#b6cee8" font-size="13">${grid}${dates}</g>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${path(prices[1])}" stroke="#26bbff" stroke-width="10" opacity=".09"/>
      <path d="${path(prices[1])}" stroke="#65e6ff" stroke-width="3.3"/>
      <path d="${path(prices[0])}" stroke="#ffbd71" stroke-dasharray="7 5" stroke-width="3.2"/>
      </g>
      <g fill="#fff" stroke="#244e77" stroke-width="2"><circle cx="39" cy="74" r="5"/><circle cx="489" cy="74" r="5"/></g>
    </svg>`;
  }

  function compareGuesses(done) {
    const unit = tx("percentage points", "个百分点");
    const label = i => i === 0 ? tx("Forecast 1", "预测一") : tx("Forecast 2", "预测二");
    const rows = forecasts.map((f, i) => `<div class="estimate">
      <div><span>${label(i)}</span><b>${percent(f)}</b>
      ${done?`<small>${tx("Off by ","差 ")}${errors[i].toFixed(1)} ${unit}</small>`:""}</div>
      <div class="guessTrack"><i style="width:${100*f/values[1]}%"></i></div>
    </div>`).join("");
    return `<div class="estimates"><div class="actual">${tx("Stock B · Actual volatility","股票 B · 实际波动率")} <b>${percent(values[1])}</b></div>${rows}</div>`;
  }

  function showLesson() {
    const step = answers.length;
    let question, feedback;
    demo.dataset.step = step;
    text("demoStep", step === 2 ? tx("Done", "已完成") : (step + 1) + " / 2");
    byId("demoChoices").hidden = step === 2;
    byId("demoDone").hidden = step !== 2;
    if (step === 0) {
      question = tx("Which stock swings more?", "哪只股票的波动更大？");
      feedback = tx("Both prices start at 100 and return to 100 after 20 trading days.",
        "20 个交易日里，两只股票都从 100 元回到 100 元。");
      choices.forEach((button, i) => {
        button.innerHTML = `<i aria-hidden="true"></i>${tx("Stock ","选股票 ")}${i?"B":"A"}`;
      });
    } else if (step === 1) {
      question = tx("Which forecast came closer?", "哪次预测更接近实际？");
      const intro = answers[0] === 1 ? tx("Right! B swung more.", "答对了，B 的起伏更大。") :
        tx("B swung more. Look at the changes from day to day.", "B 每天的涨跌幅变化更大。");
      feedback = intro + tx(
        ` Daily volatility was about ${percent(values[0])} for A and ${percent(values[1])} for B. Compare two forecasts for B.`,
        `日波动率算下来，A 约为 ${percent(values[0])}，B 约为 ${percent(values[1])}。下面是两种方法对 B 的预测。`);
      choices.forEach((button, i) => {
        button.textContent = tx("Pick ", "选 ") + percent(forecasts[i]);
      });
    } else {
      question = tx((answers[1] === 1 ? "Right! " : "") + "2.5% came closer.", (answers[1] === 1 ? "答对了，" : "") +
        "2.5% 更接近实际。");
      feedback = tx(
        "The gap from 2.5% to 3.0% is 0.5 percentage points. We rank methods by the average size of their mistakes. Smaller is better.",
        "3.0% 和 2.5% 相差 0.5 个百分点，这就是一次预测的误差。把多次误差取平均，数值越小，预测越准。");
    }
    text("demoQuestion", question);
    text("demoFeedback", feedback);
    byId("demoGraph").innerHTML = step === 0 ? pricePlot() : compareGuesses(step === 2);
  }

  function advance(choice) {
    if (choice === null) answers.length = 0;
    else answers.push(choice);
    showLesson();
    byId("demoQuestion").focus({
      preventScroll: true
    });
    if (demo.getBoundingClientRect().top < 0) demo.scrollIntoView({
      block: "start"
    });
  }
  choices.forEach((button, i) => {
    button.onclick = () => advance(i);
  });
  reset.onclick = () => advance(null);
  // The beginner overview always describes the full historical MAE sample.
  const top = [...pooled].sort((a, b) => a.mae - b.mae).slice(0, 3);

  const quick=byId("quickModel");
  for(const model of pooled) quick.add(new Option(model.model,model.model));
  quick.value=top[0].model;
  function preview(){
    const row=pooled.find(r=>r.model===quick.value);
    const delta=100*(row.naive-row.mae)/row.naive;
    const size=Math.abs(delta).toFixed(2)+"%";
    const max=Math.max(row.mae,row.naive);
    text("quickResult",tx(size+(delta>=0?" lower":" higher")+" average error",
      "平均误差"+(delta>=0?"降低":"增加")+" "+size));
    text("quickName",row.model);
    text("quickValue",(row.mae/100).toFixed(4));
    text("quickRef",(row.naive/100).toFixed(4));
    byId("quickBar").style.width=100*row.mae/max+"%";
    byId("refBar").style.width=100*row.naive/max+"%";
    text("quickDays",tx(row.model+" beat the baseline on "+row.paired.wins+" of "+row.days+" dates.",
      row.days+" 个预测日中，"+row.model+" 有 "+row.paired.wins+" 天更准。"));
  }
  quick.onchange=()=>{
    preview();
    state.selected=quick.value;
    render();
  };
  byId("openBoard").onclick=()=>{
    research.open=true;
    byId("openResearch").focus({preventScroll:true});
    research.scrollIntoView({block:"start"});
  };
  function overview() {
    preview();
    byId("briefBest").innerHTML = top.map((d, i) => `<li><span>${i+1}</span><b>${d.model}</b>
      <strong>${(d.mae/100).toFixed(4)} <small>${tx("percentage points","个百分点")}</small></strong></li>`).join("");
    const gap = ((top[2].mae - top[0].mae) / 100).toFixed(4);
    text("briefFinding", tx(
      `${top[0].model} came first, but its average error was just ${gap} percentage points lower than third place. A small lead in this test may not last.`,
      `${top[0].model} 排第一，平均误差只比第三名小 ${gap} 个百分点。这次领先很小，换一段时间结果可能会变。`));
    const base = location.protocol === "file:" ? canonical : "";
    byId("demoLab").href = base + "lab.html#track=challenge&mix=0-100-0&lang=" + (state.zh ? "zh" : "en");
    showLesson();
  }
  document.querySelectorAll("[data-rank]").forEach(button => {
    button.onclick = () => {
      byId("content").focus({
        preventScroll: true
      });
      byId("content").scrollIntoView({
        block: "start"
      });
    };
  });
  new MutationObserver(overview).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"]
  });
  overview();
})();
