// Loaded in the Forecast Lab closure. Changing a review rule never refits or rescores.
function setupPeriodReview() {
  const root = el("periodReview"), jump = el("periodJump");
  const sizeInput = el("periodSize"), thresholdInput = el("periodThreshold");
  const only = el("periodOnly");
  const perPage = 6;
  let page = 0, periods = [], dates = [], model = "", units = "", overall = 0;

  function thresholdOptions(value) {
    const size = +sizeInput.value;
    const choices = Array.from({length: size}, (_, i) => new Option(i+1, i+1));
    thresholdInput.replaceChildren(...choices);
    thresholdInput.value = String(Math.min(size, Math.max(1, value)));
  }
  let lossShare = 31 / 50;
  thresholdOptions(31);
  function change(gain) {
    if (!gain) return t("MAE unchanged", "MAE 持平");
    const value = num(Math.abs(gain));
    return gain > 0 ? t("MAE fell by "+value, "MAE 降低 "+value)
                    : t("MAE rose by "+value, "MAE 增加 "+value);
  }

  function paint() {
    const size = +sizeInput.value, limit = +thresholdInput.value;
    const visible = only.checked ? periods.filter(p => p.flagged) : periods;
    const end = visible.length - perPage * page, start = Math.max(0, end - perPage);
    const rows = visible.slice(start, end).reverse();
    // Date values are strict ISO dates from VB.score. All other row values are numeric.
    el("periodList").innerHTML = rows.map(p => {
      const pending = p.flagged === null;
      const tag = pending ? t("Partial", "未满期") : p.flagged ? t("Review", "待复查") : t("Below threshold", "未达门槛");
      const counts = t(`${p.wins} wins · ${p.losses} losses · ${p.ties} ties`,
                       `${p.wins} 天领先 · ${p.losses} 天落后 · ${p.ties} 天打平`);
      const range = p.start === p.end ? p.start : p.start+" – "+p.end;
      return `<div class="periodRow ${pending?"unfinished":p.flagged?"flagged":""}">
        <div><strong>${range}</strong><span class="periodState">${tag}</span></div>
        <div class="periodScale" aria-hidden="true">
          <i style="width:${100*p.losses/size}%"></i>
          <b style="left:${100*limit/size}%"></b>
        </div>
        <div class="periodNumbers"><span>${counts}</span>
        <span class="${p.gain>0?"positive":p.gain<0?"negative":""}">${change(p.gain)}</span></div>
      </div>`;
    }).join("");
    const pages = Math.ceil(visible.length/perPage);
    el("periodPager").hidden = pages < 2;
    el("periodNewer").disabled = !page;
    el("periodOlder").disabled = start === 0;
    txt("periodPage", (page+1)+" / "+pages);
  }

  function update() {
    if (!dates.length) return;
    page = 0;
    const size = +sizeInput.value, threshold = +thresholdInput.value;
    periods = VBPeriods.reviewPeriods(dates, size, threshold);
    const complete = Math.floor(dates.length/size);
    const last = periods[complete-1];
    const flagged = periods.filter(p => p.flagged).length;
    if (!flagged) only.checked = false;
    el("periodFilter").hidden = !flagged;
    txt("periodCompare", last ? t(
      `Full sample · ${change(overall)}. Last complete period · ${change(last.gain)}.`,
      `全样本 ${change(overall)}，最近一个完整区间 ${change(last.gain)}。`) : "");
    txt("periodLead",t(`${model} vs ${baseline()} · Each bar counts dates with higher error. The tick marks your review threshold. MAE in ${units}.`,
      `${model} 对比 ${baseline()}。横条表示误差更大的天数，竖线标出复查门槛。MAE 单位为${units}。`));
    txt("periodSummary", complete ?
      t(`${flagged} of ${complete} complete periods flagged · Newest first`,`${complete} 个完整区间，${flagged} 个待复查 · 最近在前`) :
      t(`Only ${dates.length} dates available. Choose a shorter period or add dates.`,
        `只有 ${dates.length} 个日期，尚无完整区间。可缩短区间或补充数据。`));
    txt("periodJump", last ?
      t(`Last full period · ${last.losses}/${size} losses · ${change(last.gain)} ↓`,
        `最近完整区间 · ${size} 天中落后 ${last.losses} 天 · ${change(last.gain)} ↓`) :
      t("Check shorter periods ↓","查看分段表现 ↓"));
    paint();
  }
  sizeInput.onchange = () => {
    thresholdOptions(Math.round(lossShare * +sizeInput.value));
    update();
  };
  thresholdInput.onchange = () => {
    lossShare = +thresholdInput.value / +sizeInput.value;
    update();
  };
  el("periodNewer").onclick = () => {page--; paint()};
  el("periodOlder").onclick = () => {page++; paint()};
  only.onchange = () => {page = 0; paint()};
  jump.onclick = () => {root.focus({preventScroll:true}); root.scrollIntoView({block:"start"})};
  el("periodCSV").onclick = () => {
    if (periods.length) download("periods-"+model+".csv",
      VBPeriods.periodCSV(periods, model, baseline(), +sizeInput.value, +thresholdInput.value));
  };
  return {
    show(focus, unit) {
      dates = latest.daily(latest.models.indexOf(focus));
      model = focus.name;
      overall = focus.gain;
      units = unit;
      root.hidden = jump.hidden = false;
      update();
    },
    clear() {
      root.hidden = jump.hidden = true;
      dates = [];
      periods = [];
      model = "";
      only.checked = false;
      overall = 0;
      for (const id of ["periodJump", "periodList", "periodLead", "periodSummary", "periodPage", "periodCompare"]) txt(id, "");
    }
  };
}
