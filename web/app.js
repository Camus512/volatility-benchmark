"use strict";
const byId = id => document.getElementById(id);
const data = JSON.parse(byId("study").textContent);
const params = new URLSearchParams(location.hash.slice(1));
const state = { zh: preferChinese(params), ols: params.get("vs")==="ols",
  selected: params.get("model") || "ExtraTrees" };
const tx = (en, zh) => state.zh ? zh : en;
const num = v => v.toFixed(3);
const signed = v => (v>0?"+":"")+num(v);
const text = (id,s) => { byId(id).textContent=s; };
const group = ["year","pool","metric"];
const research = byId("researchTools");
const detailedLink = params.get("view")==="research" || ["vs","model",...group].some(k=>params.has(k));
research.open = detailedLink;
research.addEventListener("toggle",updateLink);
const query = new URLSearchParams(location.search);
const learning = query.get("view")==="learn";
byId("scheduleTools").open=query.get("study")==="spacing";
if (learning) {
  byId("tryDemo").hidden=false;
  for (const id of ["proof","monitor","healthReport","healthLoad","healthFileHelp","tryFactor","openAlarms"]) byId(id).hidden=true;
  document.querySelector(".paths").hidden=false;
  const set=(selector,en,zh)=>{
    const node=document.querySelector(".pitch "+selector);
    node.textContent=en;
    node.dataset.zh=zh;
  };
  set(".eyebrow","Volatility basics","波动率入门");
  set("h1 span","How much will a","未来 20 个交易日，");
  set("h1 em","stock price swing?","股价起伏有多大？");
  set(".deck","Two stocks end where they started. Compare their paths, then see how a forecast is scored.","两只股票最后都回到原价，过程中的起伏有多大？先看走势，再比较预测误差。");
}
const translatable = [...document.querySelectorAll("[data-zh]")].map(el=>[el,el.textContent]);
const canonical = "https://camus512.github.io/volatility-benchmark/";
const passed = rows => rows.length===2 && rows.every(d=>d.gain>0 && d.p_holm<.05);
const pooled = data.summary.filter(d=>d.pool==="all" && d.year==="all");
const wins = pooled.filter(d=>passed(data.tests.filter(t=>t.metric==="vs_ols" && t.model===d.model))).length;
const improvements = pooled.filter(d=>d.mae<d.mae_noD).length;
let currentRows = [];

for (const [id,count,total] of [["strip1",improvements,15],["strip2",wins,14]]) {
  byId(id).innerHTML=Array.from({length:total},(_,i)=>`<i class="${i<count?"yes":""}"></i>`).join("");
}
text("improved",improvements);
text("better",wins);

function forest(pair) {
  const maximum=Math.max(...pair.flatMap(d=>[Math.abs(d.low),Math.abs(d.high),Math.abs(d.gain)]),.01);
  const bound=Math.ceil(maximum*10)/10;
  const x=v=>164+110*v/bound;
  const axis=[-bound,0,bound].map(n=>`<text x="${x(n)}" y="96" text-anchor="middle">${n===0?"0":n.toFixed(1)}</text>`).join("");
  const dots=pair.map((d,i)=>{
    const y=22+37*i, color=d.gain>0?"#245add":"#b3442a";
    return `<text x="0" y="${y+4}">${d.block}${tx("d","日")}</text>
      <g stroke="${color}" stroke-width="2" fill="${color}">
      <path d="M${x(d.low)} ${y}H${x(d.high)} M${x(d.low)} ${y-5}v10 M${x(d.high)} ${y-5}v10"/>
      <circle cx="${x(d.gain)}" cy="${y}" r="4"/></g>`;
  }).join("");
  return `<svg viewBox="0 0 300 102" aria-hidden="true" font-size="11" fill="#4e6074" font-family="monospace">
    <rect x="41" y="3" width="246" height="74" fill="#f6f8fc" rx="5"/>
    <path d="M164 2v77" stroke="#8a9aba" stroke-dasharray="3 3"/>${axis}${dots}</svg>`;
}

function showDetail(d, overall) {
  const meter=byId("metric").value.toUpperCase();
  const pair=data.tests.filter(t=>t.model===d.model && t.metric===(state.ols?"vs_ols":"D"));
  const isRef=state.ols && d.model==="OLS";
  let result="";
  if (isRef) {
    result=tx("OLS is the reference in this comparison. Choose another row for its difference from OLS.",
       "OLS 是当前基准。选择其他模型，即可查看它与 OLS 的误差差距。");
  } else if (overall && meter==="MAE") {
    const ranges=pair.map(t=>`<div class="range"><span>${t.block}${tx("d","日")}</span><span>[${signed(t.low)}, ${signed(t.high)}]</span><span>p ${num(t.p_holm)}</span></div>`).join("");
    const worse=pair.every(t=>t.gain<0 && t.p_holm<.05);
    const conclusion=passed(pair)?tx("Lower MAE after Holm correction at both block lengths.","两种分块长度下，校正后 MAE 均显著下降。"):
      worse?tx("Higher MAE after correction at both block lengths.","两种分块长度下，校正后 MAE 均显著上升。"):
      tx("No clear difference at the adjusted 5% level across both checks.","综合两种分块检验，在校正后的 5% 水平下，差异尚不明确。");
    result=`<h4>${tx("MAE reduction · daily bp","MAE 降幅 · 日基点")}</h4>${forest(pair)}${ranges}
      <p class="meta">${tx("Pointwise 95% intervals. Holm-adjusted p for 29 tests. Each row uses 5,000 resamples of 20 or 40 trading days per block.",
      "图中为逐项 95% 区间。p 值按 29 项检验做 Holm 校正。每次按 20 或 40 个交易日分块，共重采样 5,000 次。")}</p>
      <div class="verdict ${passed(pair)?"pass":""}">${conclusion}</div>`;
  } else {
    result=tx("Descriptive result. Paired tests are available for MAE across all pools and years only.",
      "这里只展示观测结果。配对检验仅适用于全部股票池、全部年份汇总后的 MAE。");
  }
  const reference=state.ols?tx("OLS with spread","OLS 含分歧"):tx("Without spread","不含分歧");
  const candidate=state.ols?d.model:tx("With spread","包含分歧");
  byId("detail").innerHTML=`<div class="tag">${tx("SELECTED MODEL","所选模型")}　/　${meter} · ${tx("bp","基点")}</div>
    <h3>${d.model}</h3><div class="pair">
    <div><small>${reference}</small><div class="stat">${num(d.base)}</div></div>
    <div class="arrow">→</div><div class="right"><small>${candidate}</small><div class="stat">${num(d.value)}</div></div></div>
    <div class="gain"><b class="${d.gain<0?"neg":"pos"}">${signed(d.gain)} bp　/　${signed(d.percent)}%</b></div>
    ${result.startsWith("<")?result:`<div class="verdict">${result}</div>`}`;
  if (overall && meter === "MAE" && state.ols && !isRef) {
    const link = document.createElement("a");
    const params = new URLSearchParams({track:"research", lang:state.zh?"zh":"en",
      model:d.model, periods:"1"});
    link.href = (location.protocol==="file:"?canonical:"")+"lab.html#"+params;
    link.className = "periodLink";
    link.textContent = tx("Compare with OLS by period →", "分时段对比 OLS →");
    byId("detail").append(link);
  }
}

function updateLink() {
  const p=new URLSearchParams();
  if (state.zh || browserChinese) p.set("lang",state.zh?"zh":"en");
  if (research.open) p.set("view","research");
  if (research.open && state.ols) p.set("vs","ols");
  for (const k of group) if(research.open && byId(k).selectedIndex!==0) p.set(k,byId(k).value);
  if(research.open && state.selected!=="ExtraTrees") p.set("model",state.selected);
  const hash=p.size?"#"+p:"";
  if(hash!==location.hash) {
    try {history.replaceState(null,"",location.pathname+location.search+hash);}
    catch { /* Some offline browsers restrict history for local files. */ }
  }
  return canonical+hash;
}

function render() {
  const pool=byId("pool").value,year=byId("year").value,metric=byId("metric").value;
  const overall=pool==="all" && year==="all";
  const raw=data.summary.filter(r=>r.pool===pool && r.year===year);
  const ols=raw.find(r=>r.model==="OLS")[metric];
  currentRows=raw.map(r=>{
    const base=state.ols?ols:r[metric+"_noD"], value=r[metric];
    const gain=base-value;
    return {model:r.model,value,base,gain,percent:100*gain/base};
  }).sort((a,b)=>a.value-b.value);
  const active=currentRows.find(r=>r.model===state.selected) || currentRows[0];
  state.selected=active.model;
  const count=currentRows.filter(r=>r.gain>0).length;
  const days=raw[0].days;
  const total=data.windows.filter(r=>(pool==="all"||r.pool===pool)&&(year==="all"||r.year===year))
    .reduce((n,r)=>n+r.test_rows,0).toLocaleString("en-US");
  const when=year==="2026"||year==="all"?tx(" · Last signal 18 Nov 2026"," · 最后信号日 2026 年 11 月 18 日"):"";
  text("sample",tx(`${total} stock-days · ${days} signal dates`,`${total} 条股票日观测 · ${days} 个预测日`)+when);
  byId("feature").setAttribute("aria-pressed",String(!state.ols));
  byId("ols").setAttribute("aria-pressed",String(state.ols));
  text("loss",metric.toUpperCase());
  const code=metric.toUpperCase();
  text("chartTitle", state.ols?
    tx(`${count} of 14 had lower ${code} than OLS`,`14 种模型中有 ${count} 种的 ${code} 低于 OLS`):
    tx(`${count} of 15 improved with disagreement`,`加入分歧后，15 种模型中有 ${count} 种误差下降`));
  text("context",state.ols?
    tx("All models include disagreement. Bars show error reduction relative to linear regression.","所有模型都使用分歧特征。条形表示相较于普通线性回归，误差降低的百分比。"):
    tx("Each method gets one more clue, how much five models disagree. Bars show the percentage drop in error.","把五个 LightGBM 评分的分歧程度加入模型。条形表示相对去掉这项特征时的误差降幅。"));
  const max=Math.max(...currentRows.map(r=>Math.abs(r.percent)),.001);
  byId("chart").innerHTML=currentRows.map((r,i)=>{
    const width=48*Math.abs(r.percent)/max,left=r.percent<0?50-width:50;
    const color=r.percent<0?"neg":"pos";
    return `<button class="row" data-index="${i}" aria-pressed="${r===active}" aria-controls="detail">
      <span class="n">${String(i+1).padStart(2,"0")}</span><span>${r.model}</span>
      <span class="num right">${num(r.value)}</span>
      <span class="track"><i class="${color}" style="left:${left}%;width:${width}%"></i></span>
      <span class="pct right ${color}">${signed(r.percent)}%</span></button>`;
  }).join("");
  text("foot",tx("Full-model error in daily bp, lowest first. Select any row for details. Bar scales adjust to each view. Values use unrounded inputs.",
    "按含分歧模型的误差从低到高排序，单位为日基点。点击模型查看详情。每个视图独立缩放，降幅按未舍入数据计算。"));
  showDetail(active,overall);
  byId("leaders").innerHTML=["2024","2025","2026"].map(y=>{
    const first=data.summary.filter(r=>r.year===y && r.pool===pool).sort((a,b)=>a[metric]-b[metric])[0];
    return `<button class="leader" data-year="${y}" data-model="${first.model}"><span>${y}${y==="2026"?"*":""}</span>
      <span>${first.model}</span><b>${num(first[metric])} ↗</b></button>`;
  }).join("");
  text("annual",tx(`Lowest full-model ${code} in this universe, daily bp. *Partial year. Select a year to explore it.`,
    `所选股票池中，含分歧模型的最低 ${code}，单位为日基点。*仅含部分年份数据。点击年份即可查看。`));
  updateLink();
}

function language() {
  byId("arena").href=(location.protocol==="file:"?canonical:"")+"arena.html#mode=practice&lang="+(state.zh?"zh":"en");
  byId("lab").href=(location.protocol==="file:"?canonical:"")+"lab.html#track=private&lang="+(state.zh?"zh":"en");
  document.documentElement.lang=state.zh?"zh-CN":"en";
  text("language",tx("中文","EN"));
  for (const [el,en] of translatable) el.textContent=tx(en,el.dataset.zh);
  render();
}

for (const k of group) {
  const select=byId(k);
  if ([...select.options].some(o=>o.value===params.get(k))) select.value=params.get(k);
  select.onchange=render;
}
byId("language").onclick=()=>{state.zh=!state.zh;language();};
byId("feature").onclick=()=>{state.ols=false;render();};
byId("ols").onclick=()=>{state.ols=true;render();};
byId("chart").onclick=e=>{
  const row=e.target.closest("button");
  if(!row) return;
  state.selected=currentRows[Number(row.dataset.index)].model;
  render();
  const el=document.querySelector('.row[aria-pressed="true"]');
  el.focus({preventScroll:true});
  const detail=byId("detail");
  if(matchMedia("(max-width:810px)").matches || detail.getBoundingClientRect().top < 0) {
    detail.focus({preventScroll:true});
    detail.scrollIntoView({block:"start"});
  }
};
byId("backToRow").onclick=()=>{
  const row=document.querySelector('.row[aria-pressed="true"]');
  row.focus({preventScroll:true});
  row.scrollIntoView({block:"center"});
};
byId("leaders").onclick=e=>{
  const row=e.target.closest("button");
  if(row) {
    byId("year").value=row.dataset.year;
    state.selected=row.dataset.model;
    render();
    document.querySelector(".controls").scrollIntoView({block:"start"});
  }
};
byId("share").onclick=async()=>{
  const link=updateLink();
  try {
    await navigator.clipboard.writeText(link);
    text("share",tx("Copied ✓","已复制 ✓"));
    setTimeout(()=>text("share",tx("Copy link","复制链接")),1700);
  } catch {window.prompt(tx("Copy this link","复制以下链接"),link);}
};
byId("csv").onclick=()=>{
  const lines=["pool,year,loss,reference,model,error_bp,reference_bp,reduction_bp,reduction_pct"];
  for (const r of currentRows) lines.push([byId("pool").value,byId("year").value,
    byId("metric").value,state.ols?"OLS":"no_D",r.model,r.value,r.base,r.gain,r.percent].join(","));
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([lines.join("\n")+"\n"],{type:"text/csv;charset=utf-8"}));
  a.download="volatility-"+group.map(k=>byId(k).value).join("-")+(state.ols?"-ols":"-feature")+".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
language();

// Shared result links open directly on the relevant table.
if (detailedLink) {
  requestAnimationFrame(()=>research.scrollIntoView({block:"start"}));
}
