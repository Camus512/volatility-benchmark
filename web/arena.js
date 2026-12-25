"use strict";
const $ = id => document.getElementById(id);
const historyData = JSON.parse($("historyData").textContent);
const repo = "https://github.com/Camus512/volatility-benchmark";
const {
  CURRENCIES: cc,
  THRESHOLD: limits,
  round,
  brier,
  consensus
} = FX;
const query = new URLSearchParams(location.hash.slice(1));
const rounds = Array.from({
  length: 8
}, (_, i) => i + 1);
const current = () => rounds.find(r => Date.now() < round(r).close) || 8;
const replayEnds = [43, 63, 83];
const locales = [...document.querySelectorAll("[data-zh]")].map(el => [el, el.textContent]);
let zh = preferChinese(query),
  replay = query.get("mode") === "practice",
  r = rounds.includes(+query.get("r")) ? +query.get("r") : current();
let game = 0,
  revealed = false,
  ps = [50, 50, 50],
  entries = null,
  settled = new Map(),
  working = false,
  updated = 0,
  rateFailure = false;
let outstanding = 0;
const tr = (a, b) => zh ? b : a;
const issueTitle = () => `VBFX1 R0${r} ${ps.join(" ")}`;
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const fmt = x => x === null ? "—" : x.toFixed(1) + "%";
const shortDate = x => new Date(x).toISOString().slice(0, 10);
const inTime = () => !replay && round(r).open <= Date.now() && Date.now() < round(r).close;
const theme = () => replay ? "practice" : inTime() ? "open" : Date.now() < round(r).open ? "next" : settled
  .has(r) ? "result" : "pending";
const caption = () => tr(["Historical replay", "Open", "Upcoming", "Resolved", "Awaiting observations"][
  ["practice", "open", "next", "result", "pending"].indexOf(theme())
], {
  practice: "历史练习",
  open: "可提交",
  next: "未开放",
  result: "已揭晓",
  pending: "等待数据"
} [theme()]);
const titleFor = rr => "R0" + rr;
const deadline = ms => shortDate(ms) + (zh ? " 08:00 北京时间" : " 00:00 UTC");

function eventDates() {
  const end = replayEnds[game];
  return replay ? [historyData.dates[end - 20], historyData.dates[end]] : [round(r).dates[0], round(r).dates[
    20]];
}

function clock() {
  const {
    close,
    open,
    end
  } = round(r);
  const when = theme() === "next" ? open : theme() === "open" ? close : end;
  const remaining = Math.max(0, Math.ceil((when - Date.now()) / 60000));
  const count =
    `${Math.floor(remaining/1440)}${tr("d","天")} ${Math.floor(remaining%1440/60)}${tr("h","时")} ${remaining%60}${tr("m","分")}`;
  const prefix = theme() === "open" ? tr("Deadline", "截止") : theme() === "next" ? tr("Opens", "开放") : tr(
    "Earliest result", "最早揭晓");
  $("clock").innerHTML = replay ?
    `<b>${tr("REPLAY","练习")} 0${game+1} / 03</b><strong>${eventDates()[0]}</strong><small>${tr("Local only · no public score","仅在本地练习，不参与排名")}</small>` :
    `<b>${titleFor(r)} / 08　·　${caption()}</b><strong>${remaining?count:tr("20 returns","20 个日收益率")}</strong><small>${prefix}　${deadline(when)}</small>`;
}

function historySlice(c) {
  return historyData[c].slice(0, replay ? replayEnds[game] - 19 : undefined);
}

const fxVolatility = bp => (bp / 100).toFixed(4) + "%";

function market(i, participants, result) {
  const c = cc[i],
    threshold = limits[i],
    xs = historySlice(c);
  const pct = 100 * xs.filter(v => v > threshold).length / xs.length;
  const available = participants !== null;
  const crowd = available ? consensus(participants.map(e => e.pcts[i])) : null;
  const yes = result?.outcomes[i];
  const score = result && replay ? brier(ps[i] / 100, yes) : null;
  const text = replay ? tr("Your forecast", "你的预测") : tr("Crowd average", "群体平均");

  const share = replay ? ps[i] + "%" : fmt(crowd);
  const pair = tr(["Euro / dollar", "Euro / yen", "Euro / pound"][i],
    ["欧元兑美元", "欧元兑日元", "欧元兑英镑"][i]);
  const action = result ?
    `<div class="delta"><b>${yes?tr("YES","是"):tr("NO","否")} · ${fxVolatility(result.values[i])}</b>
     <br>${replay?tr("Your loss ","你的误差 ")+score.toFixed(4):tr("Observed daily volatility","实际日波动率")}</div>` :
    (replay || inTime()) ?
    `<div class="prediction"><label for="p${i}">${tr("Chance it exceeds the line","你认为超过的概率")}<output id="o${i}" for="p${i}">${ps[i]}%</output></label>
    <input type="range" id="p${i}" min="0" max="100" value="${ps[i]}" aria-label="${c} · ${tr("Your probability","你的概率")}">
    <div class="ends"><span>0% · ${tr("No","否")}</span><span>100% · ${tr("Yes","是")}</span></div></div>` :
    `<p class="delta">${theme()==="next"?tr("Opens ","开放时间 ")+deadline(round(r).open):tr("Entries closed · pending ECB observations","已截止，等待完整的欧洲央行数据")}</p>`;
  return `<article class="market" data-code="${c}"><div class="pair">EUR / ${c}<span class="badge">${pair}</span></div>
    <h3>${tr("Will 20-day volatility exceed "+(threshold/100).toFixed(2)+"%?","20 日波动率会超过 "+(threshold/100).toFixed(2)+"% 吗？")}</h3>
    <div class="historyPlot" id="plot${i}" tabindex="0" role="slider"
      aria-label="EUR / ${c} · ${tr("Historical volatility","历史波动率")}"
      aria-valuemin="0" aria-valuemax="${xs.length-1}" aria-orientation="horizontal">
      ${spark(xs,threshold)}
    </div>
    <div class="legend"><span id="reading${i}"></span><span>${tr("Threshold","门槛")}</span></div>
    <div class="stats"><div><small>${tr("Past share above the line","历史上超过的比例")}</small><b>${fmt(pct)}</b></div>
    <div><small>${text}</small><b id="s${i}">${share}</b></div></div>${action}</article>`;
}

// Read the polyline itself so the pointer, keyboard and label use the same scale.
function inspectHistory(i) {
  const plot = $("plot" + i);
  const line = plot.querySelector(".guide"), dot = plot.querySelector("circle");
  const chart = plot.querySelector("polyline"), points = chart.points;
  const xs = historySlice(cc[i]), end = xs.length - 1;
  let current = -1;
  function update(index) {
    const n = Math.max(0, Math.min(end, index));
    if (current === n) return;
    current = n;
    const {x, y} = points.getItem(n);
    const value = historyData.dates[n] + " · " + fxVolatility(xs[n]);
    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    $("reading" + i).textContent = value;
    plot.setAttribute("aria-valuenow", n);
    plot.setAttribute("aria-valuetext", value);
  }
  function locate(e) {
    const bounds = chart.getBoundingClientRect();
    if (bounds.width) update(Math.round(end * (e.clientX - bounds.left) / bounds.width));
  }
  plot.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    plot.setPointerCapture(e.pointerId);
    locate(e);
  };
  plot.onpointermove = e => {
    if (plot.hasPointerCapture(e.pointerId) ||
        (e.pointerType === "mouse" && !plot.matches(":focus-visible"))) locate(e);
  };
  plot.onpointerleave = e => {
    if (e.pointerType === "mouse" && document.activeElement !== plot) update(end);
  };
  plot.onkeydown = e => {
    const positions = {
      ArrowLeft: current-1, ArrowDown: current-1, ArrowRight: current+1,
      ArrowUp: current+1, Home: 0, End: end, PageUp: current+5, PageDown: current-5
    };
    if (!Object.hasOwn(positions, e.key)) return;
    e.preventDefault();
    update(positions[e.key]);
  };
  update(end);
}

function practiceOutcome() {
  const values = cc.map(c => historyData[c][replayEnds[game]]);
  return {
    values,
    outcomes: values.map((x, i) => Number(x > limits[i]))
  };
}

function changeMode(next) {
  replay = next;
  revealed = false;
  ps = [50, 50, 50];
  if (!replay) r = current();
  render();
  if (!replay && (!updated || Date.now() - updated > 60000)) synchronize();
}

function resultsPanel(people, result) {
  if (replay) {
    $("crowd").innerHTML = `<h2>${tr("How to play","怎么练习")}</h2><p>${tr("Estimate the probability for each pair, then reveal the three outcomes. The charts stop at the first observation in the replay window. Replaying the challenge never affects the public contest.",
      "给三组汇率各填一个概率，再揭晓结果。图表只显示到练习区间起点。你可以重复尝试，分数不会进入公开赛。")}</p>`;
    $("board").innerHTML =
      `<h2>${tr("Why probabilities?","为什么要报概率？")}</h2><p>${tr("If you give 80% and the event happens, your loss is 0.04. If it does not happen, you lose 0.64. Always choosing 50% gives 0.25. Lower is better.","如果你报 80%，猜中时误差是 0.04，猜错时则是 0.64。每次都报 50%，误差固定为 0.25。越低越好。")}</p>`;
    return;
  }
  const t = tr("Public forecasts", "公开预测");
  const empty = working ? tr("Checking GitHub…", "正在读取 GitHub…") : tr(
    "Public entries unavailable. Retry to check them.", "暂时无法读取公开记录，请稍后重试。");
  const sync = updated ? tr("Last checked ", "上次检查 ") + new Date(updated).toISOString().slice(11, 16) +
    " UTC" : "";
  const retry = `<button id="sync" ${working?"disabled":""}>${tr("Refresh","刷新")}</button>`;
  const list = people?.length ?
    `<div class="entry head"><span>${tr("Account","账号")}</span><span>USD</span><span>JPY</span><span>GBP</span></div>` +
    people.map(e =>
      `<div class="entry"><a href="${repo}/issues/${e.number}" title="#${e.number}">${e.login} ↗</a>${e.pcts.map(v=>"<span>"+v+"%</span>").join("")}</div>`
    ).join("") :
    `<p>${people?tr("No valid entries for this round yet. The crowd average stays blank until someone enters.","本轮还没有有效预测。第一条记录出现后才会显示群体平均值。"):empty}</p>`;
  $("crowd").innerHTML =
    `<div class="line"><h2>${t}　${people?people.length:"—"}</h2>${retry}</div>${list}
    <p>${sync} · ${tr("Original issue titles · one forecast per account per round.","按 Issue 原始标题计分，每个账号每轮一条。")}</p>`;
  $("sync").onclick = synchronize;
  const rankings = entries ? FX.leaderboard(entries, settled) : [];
  let content =
    `<h2>${tr("Provisional standings","暂定排名")}</h2><p>${tr("Resolved rounds","已揭晓轮次")} · ${settled.size} / 8</p>`;
  if (rateFailure) content += `<p>${tr("ECB feed unavailable. Scores withheld.","欧洲央行数据暂不可用，暂停显示得分。")}</p>`;
  else if (!entries) content += `<p>${empty}</p>`;
  else if (!rankings.length) content +=
    `<p>${tr("Standings appear once a round with entries resolves. First possible scores on 2 February 2027.","有参与者的轮次揭晓后才会显示成绩。最早于 2027 年 2 月 2 日出分。")}</p>`;
  else {
    content +=
      `<div class="entry head ranks"><span>${tr("Account","账号")}</span><span>${tr("Calls","题数")}</span><span>Brier ↓</span></div>` +
      rankings.map(e =>
        `<div class="entry ranks"><span>${e.login}</span><span>${e.n}/${e.total}</span><span>${e.mean_brier.toFixed(4)}</span></div>`
      ).join("");
  }
  if (result && people?.length) {
    const loss = avg(result.outcomes.map((y, i) => brier(consensus(people.map(e => e.pcts[i])) / 100, y)));
    content += `<p>${tr("Round crowd Brier","本轮群体 Brier 误差")} · ${loss.toFixed(4)}</p>`;
  }
  $("board").innerHTML = content +
    `<p>${tr("Mean Brier loss · lower is better. Unanswered items score 0.25.","按平均 Brier 误差排名，越低越好。缺答记 0.25。")}</p>`;
}

function render() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  for (const [node, en] of locales) node.textContent = tr(en, node.dataset.zh);
  $("language").textContent = zh ? "EN" : "中文";
  $("live").setAttribute("aria-pressed", String(!replay));
  $("practice").setAttribute("aria-pressed", String(replay));
  const link = "#lang=" + (zh ? "zh" : "en") + (replay ? "&mode=practice" : "&r=" + r);
  try {
    history.replaceState(null, "", link);
  } catch {}
  clock();
  const [from, to] = eventDates();
  const options = (replay ? [1, 2, 3] : rounds).map(n =>
    `<option value="${n}" ${n===(replay?game+1:r)?"selected":""}>${replay?tr("Replay ","练习 ")+n:titleFor(n)}</option>`
  ).join("");
  $("schedule").innerHTML =
    `<select id="period" aria-label="${tr("Round","轮次")}">${options}</select><b>${from} → ${to}</b>`;
  $("period").onchange = e => {
    if (replay) game = +e.target.value - 1;
    else r = +e.target.value;
    ps = [50, 50, 50];
    revealed = false;
    render();
  };
  $("howTo").textContent = replay && revealed ?
    tr("Compare each forecast with what happened. A smaller score is better.",
       "对照你的判断与实际结果。误差越小，预测越准。") :
    (replay || inTime()) ? tr("Set one probability per chart. 80% means you expect it to cross in about 8 out of 10 similar cases. ",
      "每张图下方填一个概率。选 80% 表示你认为，类似情况出现 10 次，大约有 8 次会超过门槛。") +
    (replay ? tr("Reveal the answers below. Practice stays on this device.", "填完点「揭晓结果」。练习仅在本机进行。") :
      tr("Use Historical replay to practice privately. Public entries require GitHub confirmation.", "想先试试就点「历史练习」。公开参赛需在 GitHub 确认。")) : "";
  const historyEnd = historyData.dates[historySlice(cc[0]).length - 1];
  $("info").textContent = tr("Pre-event history · ", "历史参照 · ") + historyData.dates[0] + " → " + historyEnd +
    " · " + historySlice(cc[0]).length + tr(" overlapping 20-day periods. Past frequency is not a forecast.",
      " 段有重叠的 20 日记录。历史比例仅供参考。");
  const people = entries ? entries.filter(e => e.r === r) : null;
  const result = replay ? (revealed ? practiceOutcome() : null) : settled.get(r);
  $("markets").innerHTML = cc.map((c, i) => market(i, people, result)).join("");
  for (let i = 0; i < 3; i++) {
    inspectHistory(i);
    const slider = $("p" + i);
    if (!slider) continue;
    const paint = () => {
      const label = ps[i] + "%";
      slider.style.setProperty("--fill", label);
      slider.setAttribute("aria-valuetext", label);
      $("o" + i).textContent = label;
      if (replay) $("s" + i).textContent = label;
    };
    slider.oninput = () => {
      ps[i] = Number(slider.value);
      paint();
    };
    paint();
  }
  let heading, desc, label, handler;
  if (replay) {
    heading = tr("Ready to check your forecasts?", "三道题都选好了吗？");
    desc = tr("No account needed. The answers stay hidden until you score the replay.",
      "无需账号，点击揭晓后才会显示历史答案。");
    label = tr("Reveal results", "揭晓结果");
    handler = () => {
      revealed = true;
      render();
    };
    if (revealed) {
      const loss = avg(result.outcomes.map((y, i) => brier(ps[i] / 100, y)));
      heading = tr("Your Brier loss", "你的 Brier 误差") + " · " + loss.toFixed(4);
      desc = tr(
        "Choosing 50% every time scores 0.2500. Lower is better. Practice stays off the public leaderboard.",
        "每次报 50% 的误差为 0.2500。越低越好。练习不参与公开排名。");
      label = tr("Next replay", "下一组练习");
      handler = () => {
        game = (game + 1) % 3;
        ps = [50, 50, 50];
        revealed = false;
        render();
        $("controls").scrollIntoView();
      };
    }
  } else if (inTime()) {
    heading = tr("Submit all three probabilities together", "一次提交三项概率");
    desc = tr(
      "Review first. Enter with a public GitHub issue. No money or prizes. Your first valid entry counts.",
      "先核对，再自行通过公开的 GitHub Issue 参赛。每轮仅第一条有效。无资金和奖金。");
    label = tr("Review forecast →", "核对预测 →");
    handler = () => {
      if (!inTime()) {
        render();
        return;
      }
      $("confirmCopy").textContent = cc.map((c, i) => "EUR/" + c + " " + ps[i] + "%").join(" · ");
      $("titlePreview").textContent = issueTitle();
      const params = new URLSearchParams({
        title: issueTitle(),
        body: "Forecast Arena · FX1 · " + titleFor(r) +
          "\n\nMy Yes probabilities in EUR/USD, EUR/JPY, EUR/GBP order. The original issue title is my entry."
      });
      $("confirm").href = repo + "/issues/new?" + params;
      $("review").showModal();
    };
  } else {
    heading = caption();
    desc = tr(
      "First 21 scheduled weekdays from the cutoff. If any rate is missing, the round remains pending.",
      "从截止日开始取 21 个指定工作日的汇率，任何一天缺失则暂缓评分。");
    label = tr("Try a replay", "试试历史练习");
    handler = () => changeMode(true);
  }
  $("action").innerHTML = `<div><h3>${heading}</h3><p>${desc}</p></div><button id="next">${label}</button>`;
  $("next").onclick = handler;
  resultsPanel(people, result);
}

async function synchronize() {
  if (working) return;
  working = true;
  render();
  const token = ++outstanding;
  const results = new Map(),
    now = Date.now();
  let fresh = null,
    rateError = false;
  const publicRows = async () => {
    try {
      const issues = await githubPages("issues?state=all&sort=created&direction=asc");
      const events = issues.length ? await githubPages("issues/events") : [];
      fresh = FX.tickets(FX.getOriginal(issues, events));
    } catch {
      fresh = null;
    }
  };
  const outcomes = async () => {
    if (now < round(1).end) return;
    try {
      const response = await fetch(
        "https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP.EUR.SP00.A?startPeriod=2027-01-04&endPeriod=2027-03-22&format=csvdata", {
          credentials: "omit",
          signal: AbortSignal.timeout(30000)
        });
      if (!response.ok) throw Error("ECB unavailable");
      const quotes = FX.parseRates(await response.text());
      for (const n of rounds) {
        const answer = FX.settle(n, quotes, now);
        if (answer) results.set(n, answer);
      }
    } catch {
      rateError = true;
      results.clear();
    }
  };
  await Promise.all([publicRows(), outcomes()]);
  if (token !== outstanding) return;
  settled = results;
  rateFailure = rateError;
  entries = fresh;
  updated = Date.now();
  working = false;
  if (!replay) render();
}
$("language").onclick = () => {
  zh = !zh;
  render();
};
$("practice").onclick = () => changeMode(true);
$("live").onclick = () => changeMode(false);
$("cancel").onclick = () => $("review").close();
$("confirm").onclick = e => {
  if (!inTime()) {
    e.preventDefault();
    $("review").close();
    render();
  }
};
let lastTheme = theme();
setInterval(() => {
  if (lastTheme !== theme()) {
    lastTheme = theme();
    if (!inTime()) $("review").close();
    render();
  } else clock();
}, 15000);
render();
if (!replay) synchronize();
