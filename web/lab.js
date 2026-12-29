"use strict";
const el = id => document.getElementById(id);
const txt = (id, value) => {
  el(id).textContent = value;
};
const setup = JSON.parse(el("manifest").textContent);
const hash = new URLSearchParams(location.hash.slice(1));
const zh = () => lang === "zh";
const t = (a, b) => zh() ? b : a;
const labels = [...document.querySelectorAll("[data-zh]")].map(node => [node, node.textContent]);
const tabs = ["challenge", "private", "research"],
  sliders = ["w5", "w20", "w60"].map(el);
const initial = [20, 50, 30],
  tracks = ["SYN-1", "LOCAL", "CSI-1"];
let lang = preferChinese(hash) ? "zh" : "en";
let track = tabs.includes(hash.get("track")) ? hash.get("track") : hash.has("mix") ? "challenge" : "private";
let weights = (hash.get("mix") || "").split("-").map(Number);
if (weights.length !== 3 || weights.some(v => !Number.isInteger(v) || v < 0) || weights.reduce((a, b) => a +
    b, 0) !== 100) weights = initial.slice();
let latest = null,
  input = null,
  origin = "default",
  selected = "",
  generation = 0;
const examples = Challenge.example(setup.recipes);

const byMetric = () => el("sort").value.toLowerCase();
const block = () => Number(el("block").value);
const num = (v, places = 3) => v === null ? "—" : (Math.abs(v) >= 10000 || (v !== 0 && Math.abs(v) < 10 ** -places)) ? v.toExponential(2) : v.toFixed(
  places);
const signed = (v, places = 3) => v === null ? "—" : (v > 0 ? "+" : "") + num(v, places);
const pct = v => v === null ? "—" : signed(v, 2) + "%";
const esc = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");
const isResearch = () => track === "research";
const isMix = () => track === "challenge" && origin === "default";
const baseline = () => isResearch() ? "OLS" : track === "challenge" ? "V20" : "baseline";
const displayName = m => m.name === "baseline" ? baseline() : m.name;
const periodReview = setupPeriodReview();

function recipe() {
  return {
    name: "Mix" + weights.join("_"),
    weights: weights.slice()
  };
}

function makeMix() {
  return Challenge.example([{
    name: "MyMix",
    weights
  }, ...setup.recipes]);
}

function move(i) {
  const j = (i + 1) % 3,
    k = (i + 2) % 3,
    remaining = 100 - Number(sliders[i].value);
  const total = weights[j] + weights[k];
  weights[i] = 100 - remaining;
  weights[j] = Math.round(remaining * (total ? weights[j] / total : .5));
  weights[k] = remaining - weights[j];
  discard();
  compute();
}

function updateHeader() {
  document.documentElement.lang = zh() ? "zh-CN" : "en";
  for (const [node, en] of labels) node.textContent = t(en, node.dataset.zh);
  txt("language", t("中文", "EN"));
  const home = "https://camus512.github.io/volatility-benchmark/";
  for (const b of document.querySelectorAll("[data-track]")) b.setAttribute("aria-pressed", String(track === b
    .dataset.track));
  for (const mode of tabs) el(mode).hidden = track !== mode;
  el("blockWrap").hidden = isResearch();
  el("clear").hidden = origin === "default";
  if(origin==="example")txt("clear",t("Clear sample","清空示例"));
  if(origin==="invalid")txt("clear",t("Reset","重置"));
  txt("fileHelp", t("Drop a UTF-8 CSV here · Up to 6 MiB", "可拖入 UTF-8 CSV · 上限 6 MiB"));
  txt("format", isResearch() ? t("Only daily aggregate errors are accepted.", "只接收每日汇总误差。") :
    t("1–20 models. Start names with a letter, then use letters, digits, _ . or - (32 characters max).",
      "可导入 1–20 个模型。名称以英文字母开头，可含数字、下划线、点和连字符，最多 32 个字符。"));
  if (track === "private") txt("format", t("Dates use YYYY-MM-DD. Values must be nonnegative. ", "日期用 YYYY-MM-DD，数值须非负。")+el("format").textContent);
  const params = new URLSearchParams({
    track,
    lang
  });
  if (isMix()) params.set("mix", weights.join("-"));
  if (isResearch() && setup.models.some(m => m.name === selected)) {
    params.set("model", selected);
    if (hash.get("periods") === "1" && selected !== "OLS") params.set("periods", "1");
  }
  const fragment = "#" + params.toString();
  try {
    history.replaceState(null, "", location.pathname + location.search + fragment);
  } catch {}
  sliders.forEach((node, i) => {
    node.value = weights[i];
    node.style.setProperty("--fill",weights[i]+"%");
    node.setAttribute("aria-valuetext",weights[i]+"%");
    node.nextElementSibling.textContent = weights[i] + "%";
    document.querySelectorAll(".bar i")[i].style.width = weights[i] + "%";
  });
  el("presets").hidden = !isMix();
  for (const preset of document.querySelectorAll("[data-blend]")) {
    preset.setAttribute("aria-pressed", String(weights.join("-")===preset.dataset.blend));
  }
  el("share").disabled = !isMix();
  el("recipe").disabled = !isMix();
  el("quick").hidden = !isMix() || !latest;
  sliders.forEach(s => {
    s.disabled = origin === "file" && track === "challenge";
  });
  const lesson = track === "challenge" ? [
      t("Why does the window matter?", "为什么要选不同的时间窗口？"),
      t("A five-day estimate reacts quickly to shocks. A 60-day estimate smooths them out but can lag a regime change. Try 100% on the 20-day window first. Your forecast should tie the baseline exactly. These simulated outcomes are public and can be overfit.",
        "5 日窗口对冲击更敏感，60 日窗口更平滑，但市场变化时可能跟得慢。先把 20 日权重调到 100%，你的模型应和基准完全打平。模拟结果是公开的，反复调参可能过拟合。")
    ] :
    track === "private" ? [t("What makes this a paired test?", "配对比较控制了什么？"),
      t("Average errors across stocks within each date, then weight dates equally. A few large misses can outweigh many small wins. You still need to check when features and labels became available and whether the submitted rows cover the intended universe.",
        "先在每天对股票等权，再对日期等权。即使大多数天误差更小，少数几次大误差也可能抵消优势。你仍需要确认特征在预测时已经可用，并检查是否遗漏了困难样本。")
    ] : [t("What counts as a replication?", "什么样的比较才可信？"),
      t("The Python adapter checks the nine original fold hashes before fitting. A browser can only check summary consistency. A local rank does not update the published study. New results need an independent review and a new testing family.",
        "Python 接口在拟合前核对原始 9 组样本的文件哈希。网页只能检查汇总结果的一致性。新增模型的排名仅在本地展示，公开结果还需独立复核并重新进行多重检验。")
    ];
  txt("question", lesson[0]);
  txt("explain", lesson[1]);
  return home + "lab.html" + fragment;
}

function discard() {
  generation++;
  input = null;
  latest = null;
  origin = "default";
  selected = "";
  el("file").value = "";
  el("error").hidden = true;
  txt("error", "");
}

function compute(keepSelection = false) {
  latest = null;
  try {
    if (isResearch()) latest = Research.compare(input || setup.example, setup, lang);
    else if (track === "challenge") {
      const predictions = input || makeMix();
      latest = VB.score(Challenge.join(predictions, lang), block(), lang);
      if (latest.models.some(m => m.name.toLowerCase() === "v20")) throw Error(t(
        "V20 is reserved for the reference.", "V20 为基准的保留名称。"));
    } else if (input !== null) latest = VB.score(input, block(), lang);
    if (!keepSelection || !latest?.models.some(m => m.name === selected)) selected = latest ? (latest.local ||
      latest.models[1].name) : "";
    el("error").hidden = true;
  } catch (e) {
    fail(e);
    return;
  }
  render();
}

function fail(e) {
  discard();
  origin = "invalid";
  el("error").hidden = false;
  txt("error", e.message);
  render();
}

function showDays(focus, ref, unit) {
  const p=focus.paired;
  if(!p || focus===ref || byMetric()!=="mae")return;
  el("dayEvidence").hidden=false;
  const parts=[];
  if (p.wins) parts.push(t("On winning days, error fell by "+num(p.meanWin)+" "+unit+" on average.",
    "领先时平均少 "+num(p.meanWin)+" "+unit+"。"));
  if (p.losses) parts.push(t("On losing days, error rose by "+num(p.meanLoss)+" "+unit+" on average.",
    "落后时平均多 "+num(p.meanLoss)+" "+unit+"。"));
  txt("dayHeadline",t(p.wins+" days closer · "+p.losses+" worse · "+p.ties+" tied",
    p.wins+" 天更准 · "+p.losses+" 天误差更大 · "+p.ties+" 天打平"));
  txt("dayMargins",parts.join(t(" ",""))||t("Both forecasts had the same daily MAE.","两个方法每天的平均绝对误差都相同。"));
  if (latest.daily) periodReview.show(focus, unit);
}

function render() {
  updateHeader();
  const id = tracks[tabs.indexOf(track)];
  const source = isResearch() ? t("Historical · 2024–partial 2026", "历史数据 · 2024 至 2026 年部分时段") :
    track === "challenge" ? t("Synthetic · 20 days", "模拟挑战 · 20 天") :
    origin === "example" ? t("Synthetic example", "模拟示例") : t("Private sample", "自有数据");
  txt("scope", track==="private"?source:id + "  /  " + source + (origin === "file" ? t(" · Local file", " · 本地文件") : ""));
  el("dayEvidence").hidden=true;
  periodReview.clear();
  txt("dayHeadline","");txt("dayMargins","");
  el("score").hidden = !latest;
  el("csv").disabled = el("json").disabled = !latest;
  if (!latest) {
    txt("outcome", origin === "invalid" ? t("File rejected", "文件未通过检查") : t("Ready for your CSV", "等待导入数据"));
    txt("sample", origin === "invalid" ? t("Correct the input before scoring. No previous result is shown.",
      "请修正输入后重新评分，旧结果已清除。") : t(
      "Choose a file or try the synthetic example to see a ranking, paired differences and intervals.",
      "选择文件或载入模拟示例，即可查看排名、配对误差差异和区间。"));
    for (const key of ["cards", "ranking", "details", "caption"]) txt(key, "");
    return;
  }
  const r = latest,
    metric = byMetric();
  const sorted = [...r.models].sort((a, b) => a[metric] - b[metric]);
  const first = sorted[0],
    ref = r.models.find(m => m.name === (isResearch() ? "OLS" : "baseline"));
  const focus = r.models.find(m => m.name === selected) || first;
  const name = displayName(focus);
  const delta = ref[metric] - focus[metric];
  const unit = track === "private" && origin === "file" ? t("input units", "输入单位") : t("daily bp", "日基点");
  const note = (origin === "default" && isResearch() && focus.name === r.local) || origin==="example" ?
    t("Example · ", "示例 · ") : "";
  const diff = delta > 0 ? "lower" : "higher";
  const loss = metric.toUpperCase();
  txt("outcome", note + (Math.abs(delta) < 1e-10 ? t(`${name} ties ${baseline()} on ${loss}`,
      `${name} 与 ${baseline()} 的 ${loss} 相同`) :
    t(`${name} · ${num(Math.abs(delta))} ${unit} ${diff} ${loss}`,
      `${name} 的 ${loss} ${delta>0?"降低":"增加"} ${num(Math.abs(delta))} ${unit}`)));
  txt("sample", t(
    `${r.days} dates · ${r.observations.toLocaleString("en-US")} observations · Reference ${baseline()}`,
    `${r.days} 个日期 · ${r.observations.toLocaleString("en-US")} 条观测 · 基准 ${baseline()}`));
  if (isMix()) {
    const own = r.models[1];
    const amount = (Math.abs(own.pct)).toFixed(2) + "%";
    const tie = Math.abs(own.gain) < 1e-10;
    const verdict = tie ? t("Same error as 20 days only", "和只看 20 天一样准") :
      own.gain > 0 ? t("Average error fell " + amount, "平均误差降低了 " + amount) :
      t("Average error rose " + amount, "平均误差增加了 " + amount);
    txt("quick", verdict + " ↓");
    if (focus === own && metric === "mae") {
      txt("outcome", verdict);
      const miss = (own.mae / 100).toFixed(3);
      const base = (ref.mae / 100).toFixed(3);
      txt("sample", t(
        `Across ${r.observations} simulated cases your mix (MyMix) missed by ${miss} percentage points on average. Using only 20 days (V20) missed by ${base}. The table uses basis points, 100 per percentage point.`,
        `在 ${r.observations} 次模拟中，你的组合（MyMix）平均相差 ${miss} 个百分点，只看 20 天（V20）平均相差 ${base} 个百分点。下表用基点显示，100 个基点等于 1 个百分点。`));
    }
  }
  showDays(focus,ref,unit);
  const cards = [
    [name, num(focus[metric]), loss + " · " + unit],
    [baseline(), num(ref[metric]), loss + " · " + unit],
    [t("Reduction", "误差降幅"), ref[metric] === 0 ? "—" : Number.isFinite(100 * delta / ref[metric]) ? pct(
      100 * delta / ref[metric]) : "—", t("vs ", "对比 ") + baseline()]
  ];
  el("cards").innerHTML = cards.map(([label, v, u], i) =>
    `<div class="card ${i===2&&delta<0?"lastBad":""}"><small>${esc(label)}</small><strong>${esc(v)}</strong><small>${esc(u)}</small></div>`
    ).join("");
  const max = Math.max(...sorted.map(m => m[metric]), 1e-15);
  const headers = ["#", t("Model", "模型"), "", "MAE", "RMSE", t("MAE gain", "MAE 降幅")];
  el("ranking").innerHTML =
    `<div class="scoreline headings">${headers.map(s=>"<span>"+s+"</span>").join("")}</div>` + sorted.map((m,
      i) => {
      const rank = sorted.findIndex(o => Math.abs(o[metric] - m[metric]) < 1e-10) + 1;
      return `<button class="scoreline ${focus===m?"active":""}" data-idx="${r.models.indexOf(m)}" aria-pressed="${focus===m}">
      <span>${rank}</span><span>${esc(displayName(m))}</span>
      <span aria-hidden="true" class="rail"><i style="width:${100*m[metric]/max}%"></i></span>
      <span>${num(m.mae)}</span><span>${num(m.rmse)}</span>
      <span class="${m.gain>0?"positive":m.gain<0?"negative":""}">${m===ref?"—":pct(m.pct)}</span></button>`;
    }).join("");
  txt("caption", t(
    `Shorter bars mean lower ${loss}. The last column always shows MAE reduction. Select any row to inspect it.`,
    `条形越短，${loss} 越低。最后一列始终显示 MAE 降幅。点选任一模型查看详情。`));
  const detail = el("details");
  const heading = document.createElement("strong");
  heading.textContent = name + "　/　" + t("MAE reduction", "MAE 降幅") + "　" + signed(focus.gain) + " " + unit;
  detail.replaceChildren(heading);
  if (isMix()) {
    const method = setup.recipes.find(m => m.name === name);
    const ratios = method?.weights || (name === "MyMix" ? weights : [0, 100, 0]);
    detail.append(t("Weights for 5, 20 and 60 days", "5 日、20 日与 60 日的权重") + "  " + ratios.join("% / ") +
      "%. ");
  }
  if (isResearch()) {
    detail.append(t(
      `Without disagreement, MAE was ${num(focus.noD)}. With it, MAE was ${num(focus.mae)}. Local descriptive comparison only. The original study's adjusted tests do not cover a new model.`,
      `去掉分歧的 MAE 为 ${num(focus.noD)}，加入后为 ${num(focus.mae)}。此处只展示本地对比，原研究的校正检验不覆盖新增模型。`));
  } else if (focus === ref) {
    detail.append(t("The reference defines zero gain. Select a candidate to see its paired interval.",
      "基准的降幅为零。选择候选模型查看配对区间。"));
  } else if (!focus.ci) {
    detail.append(t(
      `At least ${2*r.block} dates are needed for two complete blocks. No interval is reported.`,
      `两个完整分块至少需要 ${2*r.block} 个日期，当前不报告区间。`));
  } else {
    const ci = "[" + focus.ci.map(x => signed(x)).join(", ") + "]";
    detail.append(t(
      `Pointwise 95% interval ${ci} ${unit} · 2,000 paired resamples using ${r.block}-day circular blocks. No correction for multiple trials.`,
      `逐项 95% 区间 ${ci} ${unit}。以 ${r.block} 天为循环分块，配对重采样 2,000 次，未做多重比较校正。`));
    if (focus.ci[0] <= 0 && focus.ci[1] >= 0) detail.append(t(" This interval includes zero.",
      " 区间包含零，当前差距可能来自样本波动。"));
  }
}

function download(name, body, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], {
    type: type + ";charset=utf-8"
  }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function report() {
  const r = latest,
    source = origin === "file" ? "local" : track === "private" ? "example" : isMix() ? "sliders" : "example";
  return {
    protocol: tracks[tabs.indexOf(track)],
    version: 1,
    source,
    reference: baseline(),
    units: track === "private" && origin === "file" ? "as supplied" : "daily bp",
    weights: isMix() ? weights : undefined,
    inference: r.block ?
      "MAE reduction, pointwise 95% paired circular block bootstrap, 2000 draws, no multiplicity adjustment" :
      "descriptive only",
    days: r.days,
    observations: r.observations,
    block: r.block,
    models: r.models
  };
}
el("csv").onclick = () => {
  if (!latest) return;
  const r = report();
  const rows = r.models.map(m => [r.protocol, r.source, r.days, r.observations, r.reference, m.name, m.mae,
    m.rmse, m.gain, m.pct, m.ci?.[0], m.ci?.[1], r.block, m.noD, m.paired?.wins, m.paired?.losses, m.paired?.ties, m.paired?.meanWin, m.paired?.meanLoss
  ].join(","));
  download("scores-" + r.protocol + ".csv", [
    "protocol,source,days,observations,reference,model,mae,rmse,mae_gain,mae_gain_pct,ci_low,ci_high,block,mae_noD,mae_win_days,mae_loss_days,mae_tie_days,mean_win_margin,mean_loss_margin",
    ...rows
  ].join("\n") + "\n");
};
el("json").onclick = () => {
  if (latest) download("report-" + report().protocol + ".json", JSON.stringify(report(), null, 2),
    "application/json");
};
el("features").onclick = () => download("features.csv", Challenge.features());
el("predictions").onclick = () => download("predictions.csv", examples);
el("historical").onclick = () => download("weighted-mean.csv", setup.example);
const example = () => Challenge.join(examples);
el("template").onclick = () => download("sample.csv", example());
el("demo").onclick = () => {
  discard();
  origin = "example";
  input = example();
  compute();
};
el("researchDemo").onclick = () => {
  discard();
  compute();
};
el("clear").onclick = () => {
  discard();
  compute();
};
el("presets").onclick = e => {
  if (!isMix() || !e.target.dataset.blend) return;
  weights = e.target.dataset.blend.split("-").map(Number);
  compute();
};
el("reset").onclick = () => {
  discard();
  weights = initial.slice();
  compute();
};
el("block").onchange = () => {
  if (origin !== "invalid") compute(true);
};
el("sort").onchange = render;
el("language").onclick = () => {
  lang = zh() ? "en" : "zh";
  render();
};
el("pick").onclick = () => el("file").click();
el("ranking").onclick = event => {
  const row = event.target.closest("[data-idx]");
  if (row) {
    selected = latest.models[+row.dataset.idx].name;
    render();
    el("ranking").querySelector(".active").focus({
      preventScroll: true
    });
  }
};
el("quick").onclick = () => el("scoreboard").scrollIntoView({
  block: "start"
});
el("recipe").onclick = () => download("recipe.json", JSON.stringify(recipe(), null, 2) + "\n",
  "application/json");
el("share").onclick = async () => {
  const url = updateHeader();
  try {
    await navigator.clipboard.writeText(url);
    txt("share", t("Copied ✓", "已复制 ✓"));
    setTimeout(updateHeader, 1400);
  } catch {
    window.prompt(t("Copy your mix link", "复制配方链接"), url);
  }
};
for (const b of document.querySelectorAll("[data-track]")) b.onclick = () => {
  if (track === b.dataset.track) return;
  discard();
  track = b.dataset.track;
  el("sort").value = "MAE";
  compute();
};
sliders.forEach((s, i) => {
  s.oninput = () => move(i);
});
async function ingest(file) {
  if (!file) return;
  discard();
  render();
  const token = generation;
  try {
    if (file.size > 6291456) throw Error(t("The file exceeds 6 MiB.", "文件超过 6 MiB。"));
    const raw = await file.arrayBuffer();
    if (token !== generation) return;
    input = new TextDecoder("utf-8", {
      fatal: true
    }).decode(raw);
    if (!input.trim()) throw Error(t("Empty file.", "文件为空。"));
    origin = "file";
    compute();
    if (latest && matchMedia("(max-width:880px)").matches) el("scoreboard").scrollIntoView({
      block: "start"
    });
  } catch (e) {
    if (token === generation) fail(e);
  }
}
el("file").onchange = e => ingest(e.target.files[0]);
el("drop").ondragover = e => {
  e.preventDefault();
  el("drop").classList.add("over");
};
el("drop").ondragleave = () => el("drop").classList.remove("over");
el("drop").ondrop = e => {
  e.preventDefault();
  el("drop").classList.remove("over");
  ingest(e.dataTransfer.files[0]);
};
if(track==="private") {
  origin="example";
  input=example();
}
if(isResearch() && setup.models.some(m => m.name === hash.get("model"))) selected=hash.get("model");
compute(Boolean(selected));
if (isResearch() && selected === hash.get("model") && hash.get("periods") === "1" &&
    !el("periodReview").hidden) requestAnimationFrame(() => el("periodJump").click());
