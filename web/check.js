(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const put = (id, text) => { el(id).textContent = text; };
  const labels = Array.from(document.querySelectorAll("[data-zh]"), n => [n, n.textContent]);
  let zh = preferChinese(new URLSearchParams(location.hash.slice(1)));
  const t = (en, cn) => zh ? cn : en;
  const sample = Challenge.join(Challenge.example([{name:"Blend",weights:[25,35,40]}]));
  let current, generation = 0, mode = "sample";
  const fmt = n => n === 0 ? "0" : Math.abs(n)<.001 || Math.abs(n)>=100000 ?
    n.toExponential(3) : String(+n.toPrecision(5));
  const signed = n => (n > 0 ? "+" : "")+fmt(n);
  const range = check => check.ci ? "["+check.ci.map(signed).join(", ")+"]" : t("Too few dates","日期不足");

  function message(d) {
    const messages = {
      unverified: [t("Lower error, test status unknown","误差降低，测试条件待确认"), t("Both intervals favor the model. Check how the test outcomes were used before interpreting this as evidence on unseen data.","两个区间都支持误差下降。要判断能否推广到新数据，还需确认这批结果的用途。")],
      exploratory: [t("Lower error on reused data","误差降低，仅供探索"), t("The model had lower error here. Test on fresh dates with the model and baseline fixed in advance.","这批结果曾被使用。请先固定模型和基准，再用未参与开发的日期复核。")],
      lower: [t("Evidence of lower test error","测试集支持模型更准"), t("Both intervals favor the model on the test data you marked as held out. The advantage may change on new dates.","你确认这批数据仅用于测试。两种分块都支持模型误差更低，未来表现仍可能变化。")],
      higher: [t("The baseline performed better","样本支持基准更准"), t("Both intervals favor the baseline. The model made larger errors on average.","两种分块的区间都在零左侧。模型的平均误差更大。")],
      mixed: [t("The result depends on block length","结论受分块长度影响"), t("The two checks disagree. The data do not show a consistent advantage.","两种分块下的结果不一致，暂时无法确认优势。")],
      uncertain: [t("No clear advantage","暂时看不出可靠优势"), t("Both intervals include zero. The observed difference could reflect sampling variation.","两个区间都包含零。样本中的差距可能来自随机波动。")],
      short: [t("Too few dates for both checks","日期不足，暂时无法判断"), t(`Only ${d.days} distinct dates. Both checks require at least 80 dates in total.`,`只有 ${d.days} 个不同日期。完成两种分块检验至少需要 80 个日期。`)],
      tie: [t("Identical daily errors","每天的平均误差都相同"), t("There was no difference in daily MAE on any observed date.","在这批日期中，模型和基准每天的平均绝对误差都相同。")]
    };
    return messages[Check.assess(d.verdict,el("provenance").value)];
  }

  // Keep a shared zero and scale across both rows, even for degenerate intervals.
  function plot(d) {
    const values = [d.gain, ...d.checks.flatMap(c=>c.ci||[])];
    const extent = Math.max(...values.map(Math.abs)) || 1;
    const pos = v => 50 + 46*(v/extent);
    const axis = `<div class="axis"><span>${t("Baseline better","基准更准")}</span><b>0</b><span>${t("Model better","模型更准")}</span></div>`;
    el("ranges").innerHTML = `<div class="plotHead"><span>${t("Block size","分块长度")}</span>${axis}<span>${t("95% interval","95% 区间")}</span></div>`+
      d.checks.map(c=>{
        const line = c.ci ? `<i style="left:${pos(c.ci[0])}%;width:${pos(c.ci[1])-pos(c.ci[0])}%"></i><b style="left:${pos(d.gain)}%"></b>` : "";
        return `<div class="plotRow"><span>${c.block}${t(" dates"," 日")}</span><div aria-hidden="true" class="track">${line}</div><span>${range(c)}</span></div>`;
      }).join("");
  }

  function render() {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = t("Test one volatility model", "检验波动率预测")+" · Volatility Benchmark";
    for (const [n,en] of labels) n.textContent=t(en,n.dataset.zh);
    put("language",t("中文","EN"));
    el("reset").hidden=mode==="sample";
    el("result").hidden=!current;
    el("caution").hidden=!current;
    el("save").disabled=!current;
    el("scope").hidden=mode!=="local" || current?.verdict!=="lower";
    if(!current) {
      put("source",mode==="reading"?t("Reading locally…","正在本地读取…"):t("No result","没有检验结果"));
      for(const id of ["pair","title","reason","delta","mae","meaning","ranges","counts"]) put(id,"");
      delete el("result").dataset.verdict;
      delete el("result").dataset.assessment;
      return;
    }
    const d=current;
    el("result").dataset.verdict=d.verdict;
    el("result").dataset.assessment=Check.assess(d.verdict,el("provenance").value);
    const label=mode==="sample"?t("Synthetic example","模拟示例"):t("Local CSV","本地 CSV");
    put("source",label+"   ·   "+d.from+" – "+d.to+"   ·   "+d.days+t(" dates"," 个预测日"));
    put("pair",d.model+t("   vs   baseline","   对比基准"));
    const [title,reason]=message(d);
    put("title",title); put("reason",reason);
    const value = Math.abs(d.pct);
    const percent = (value<0.01 || value>=10000 ? fmt(value) : value.toFixed(2))+"%";
    const change = d.gain===0 ? t("No change","持平") :
      d.pct===null ? t("Higher","误差增加") :
      d.gain>0 ? t(percent+" lower","降低 "+percent) : t(percent+" higher","增加 "+percent);
    put("delta",change);
    put("mae",t("Baseline ","基准 ")+fmt(d.baseMae)+"   →   "+t("Model ","模型 ")+fmt(d.mae));
    const units = mode==="sample"?t(" daily bp"," 日基点"):t(" in input units","（输入单位）");
    put("meaning",t("Baseline error minus model error is ","基准误差减去模型误差为 ")+signed(d.gain)+units+
      t(". Zero means no improvement.","。零表示没有改善。"));
    put("counts",t(`${d.wins} wins  ·  ${d.losses} losses  ·  ${d.ties} ties`,
      `${d.wins} 天更准  ·  ${d.losses} 天落后  ·  ${d.ties} 天打平`));
    plot(d);
  }

  function restore() {
    generation++;
    mode="sample";
    el("provenance").value="unknown";
    el("file").value="";
    el("error").hidden=true;
    current=Check.compare(sample,zh?"zh":"en");
    render();
  }
  async function ingest(file) {
    if(!file)return;
    const token=++generation;
    el("provenance").value="unknown";
    current=null;
    mode="reading";
    el("error").hidden=true;
    render();
    try {
      if(file.size>6291456)throw Error(t("Use a CSV up to 6 MiB.","CSV 文件不能超过 6 MiB。"));
      const bytes=await file.arrayBuffer();
      if (token!==generation)return;
      const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
      current=Check.compare(text,zh?"zh":"en");
      mode="local";
    } catch(e) {
      if(token!==generation)return;
      mode="error";
      put("error",e instanceof TypeError?t("Use a UTF-8 CSV file.","请使用 UTF-8 编码的 CSV 文件。"):e.message);
      el("error").hidden=false;
    }
    render();
  }

  function download(name, data, type) {
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([data],{type:type+";charset=utf-8"}));
    a.download=name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  el("save").onclick=()=>{
    const d=current;
    if(!d)return;
    const scope=el("scope").hidden ? [] : [
      el("scope").querySelector("label").textContent,
      t("User declaration (unverified) — ","使用者自报，未经核实　")+el("provenance").selectedOptions[0].textContent];
    const lines=["Volatility Benchmark", el("source").textContent, d.model+" vs baseline",
      d.observations+t(" observations"," 条观测"), "", ...message(d),
      ...scope,
      t("Mean absolute error","平均绝对误差")+"   "+el("mae").textContent+"   "+el("delta").textContent,
      el("meaning").textContent, el("counts").textContent,"",
      t("95% intervals for the difference","误差差值的 95% 区间"),
      ...d.checks.map(c=>c.block+t(" dates"," 日")+"   "+range(c)),"",
      ...Array.from(el("manual").querySelectorAll("p"),p=>p.textContent)];
    download("volatility-check.txt",lines.join("\n")+"\n","text/plain");
  };
  el("template").onclick=()=>download("forecast-sample.csv",sample,"text/csv");
  el("reset").onclick=restore;
  el("provenance").onchange=render;
  el("pick").onclick=()=>el("file").click();
  el("file").onchange=e=>{const file=e.target.files[0];e.target.value="";ingest(file)};
  window.addEventListener("dragover",e=>{e.preventDefault();el("drop").classList.add("over")});
  window.addEventListener("dragleave",e=>{if(!e.relatedTarget)el("drop").classList.remove("over")});
  window.addEventListener("drop",e=>{e.preventDefault();el("drop").classList.remove("over");ingest(e.dataTransfer.files[0])});
  el("language").onclick=()=>{
    zh=!zh;render();
    try {history.replaceState(null,"",location.pathname+location.search+"#lang="+(zh?"zh":"en"))}catch{}
  };
  el("guide").onclick=()=>el("manual").showModal();
  el("close").onclick=()=>el("manual").close();
  restore();
})();
