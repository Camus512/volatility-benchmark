// The simulated paths stay separate from the active, possibly private, series.
function setupAlarmReview() {
  const study = byId("alertStudy");
  const el = name => byId("alarm"+name);
  const {methods,replay} = VBAlarms;
  const {scenarios,paths} = data.alarms;
  const percent = (count,total=paths,digits=1) => (100*count/total).toFixed(digits)+"%";
  const noise=el("Noise"), target=el("Target"), shift=el("Case"), rule=el("Rule");
  const start=el("Start");
  const compareSlow=setupSlowReview();
  const slowLink=query.get("study")==="slow";
  let costs=query.get("study")==="precision";
  const prevalence=el("Prevalence"),ratio=el("Ratio");
  const nameOf = m => [...rule.options].find(option=>option.value===m).text;
  const scenario = () => scenarios[noise.value].targets[target.value];
  let rows=[], label="", fresh=true;

  function mixAt(t,key) {
    const s=scenarios[noise.value].targets[t];
    return VBAlarms.alertMix(paths,s.false[key],s.changes[shift.value][key],
      prevalence.valueAsNumber/100,ratio.valueAsNumber);
  }
  function paintMix() {
    const invalid=[prevalence,ratio].some(input=>!input.validity.valid || !Number.isFinite(input.valueAsNumber));
    el("Invalid").hidden=!invalid;
    el("Estimates").hidden=invalid;
    if(invalid) {
      el("Invalid").textContent=tx("Enter a percentage from 0 to 100 and a cost from 0 to 100,000.",
        "请填写 0 到 100 之间的退步百分比，以及 0 到 100,000 之间的漏报成本倍数。");
      return;
    }
    const num=n=>n>0 && n<.05?"<0.05":n.toLocaleString("en-US",{maximumFractionDigits:1});
    const share=v=>v===null?"—":v>0 && v<.00005?"<0.005%":(v*100).toFixed(2)+"%";
    const active=rule.value, name=nameOf(active), r=mixAt(target.value,active);
    el("Share").textContent=share(r.precision);
    el("Bar").style.width=100*(r.precision??0)+"%";
    el("Breakdown").textContent=name+" · "+tx(
      num(r.hit)+" correct alerts and "+num(r.falseAlarms)+" false alerts",
      "检出 "+num(r.hit)+" 次，误报 "+num(r.falseAlarms)+" 次");
    el("Sources").textContent=tx(
      num(r.falseStable)+" alerts in stable periods and "+num(r.falseEarly)+" before the decline.",
      "误报中，"+num(r.falseStable)+" 次发生在正常期，"+num(r.falseEarly)+" 次发生在退步之前。");
    const labels=Array.from(el("CostsTable").tHead.rows[0].cells,c=>c.textContent);
    const body=el("CostRows");
    methods.forEach((key,i)=>{
      const v=mixAt(target.value,key);
      let row=body.rows[i];
      if(!row) {
        row=body.insertRow();
        const th=document.createElement("th"), b=document.createElement("button");
        b.type="button";
        b.onclick=()=>{rule.value=key;render();};
        th.scope="row";
        th.append(b);
        row.append(th);
        for(let j=1;j<labels.length;j++)row.insertCell();
      }
      const b=row.cells[0].firstChild;
      b.textContent=nameOf(key);
      b.setAttribute("aria-pressed",String(active===key));
      row.classList.toggle("chosen",active===key);
      [share(v.precision),num(v.hit),num(v.falseAlarms),num(v.missed),num(v.cost)].forEach((value,j)=>{
        row.cells[j+1].dataset.key=labels[j+1];
        row.cells[j+1].textContent=value;
      });
    });
    const a=target.value, b=a==="1"?"5":"1", alt=mixAt(b,active);
    el("Trade").textContent=tx(
      name+" · Change the false alarm target from "+a+"% to "+b+"%. Expected misses go from "+num(r.missed)+" to "+num(alt.missed)+
      ", false alerts from "+num(r.falseAlarms)+" to "+num(alt.falseAlarms)+" and cost from "+num(r.cost)+" to "+num(alt.cost)+".",
      name+" · 将误报目标从 "+a+"% 调到 "+b+"%，预计漏报从 "+num(r.missed)+" 次变为 "+num(alt.missed)+
      " 次，误报从 "+num(r.falseAlarms)+" 次变为 "+num(alt.falseAlarms)+" 次，总成本从 "+num(r.cost)+" 变为 "+num(alt.cost)+"。");
    const crossover=VBAlarms.breakEven(r,alt);
    const fewerMisses=r.missed<alt.missed?a:b;
    const fewerFalse=r.falseAlarms<alt.falseAlarms?a:b;
    const cheaper=r.cost<alt.cost?a:b;
    if(crossover!==null) {
      const threshold=Number(crossover.toPrecision(4)).toLocaleString("en-US",{maximumSignificantDigits:4});
      el("Even").textContent=tx(
        "The two targets break even when one miss costs about "+threshold+" false alerts. Above that ratio, "+fewerMisses+"% costs less. Below it, "+fewerFalse+"% costs less.",
        "一次漏报的成本约等于 "+threshold+" 次误报时，两档成本相同。高于这个倍数，"+fewerMisses+"% 更省，低于它，"+fewerFalse+"% 更省。");
    } else {
      el("Even").textContent=r.cost===alt.cost?tx("The costs are equal at this setting.","当前设置下两档成本相同。"):
        tx("No positive break-even ratio. At this setting "+cheaper+"% costs less.",
           "在正的漏报成本下，两档成本没有交点。当前设置下 "+cheaper+"% 更省。");
    }
  }

  function paintTable() {
    const world=scenarios[noise.value], selected=scenario(), stats=selected.changes[shift.value];
    const change={
      reverse:tx("drops from +0.25 to −0.25","从 +0.25 降至 −0.25"),
      gone:tx("drops from +0.25 to 0","从 +0.25 降至 0"),
      gradual:tx("slides from +0.25 to −0.25 over 60 dates","用 60 日从 +0.25 降至 −0.25")
    }[shift.value];
    el("Design").textContent=tx("Simulated paths · From check 127, average gain "+change+" in units of daily noise SD.",
      "模拟数据 · 从第 127 次检查开始，平均优势"+change+"，单位是每日噪声的标准差。");
    const keys=[...byId("alarmTable").querySelectorAll("thead th")].map(n=>n.textContent);
    const body=el("Rows");
    body.replaceChildren();
    for(const key of methods) {
      const v=stats[key];
      const row=body.insertRow();
      const heading=document.createElement("th");
      heading.scope="row";
      heading.textContent=nameOf(key);
      row.append(heading);
      const values=[percent(selected.false[key],paths,2),percent(v.hit60,paths,2),
        percent(v.miss,v.eligible,2),v.capped.toFixed(1)+tx(" days"," 日")];
      values.forEach((value,i)=>{
        const cell=row.insertCell();
        cell.textContent=value;
        cell.dataset.key=keys[i+1];
        if (i===1) cell.style.setProperty("--w",value);
      });
    }
    const d=stats.paired.difference, gap=Math.abs(100*d).toFixed(2);
    const faster=d>0 ? "CUSUM" : nameOf("mean60");
    const other=d>0 ? nameOf("mean60") : "CUSUM";
    const less=stats.cusum.miss/stats.cusum.eligible < stats.mean60.miss/stats.mean60.eligible
      ? "CUSUM" : nameOf("mean60");
    el("Finding").textContent=tx(
      "In this simulation, "+faster+" caught "+gap+" percentage points more changes within 60 dates than "+other+". By 126 dates, "+less+" had the lower miss rate.",
      "在这组模拟中，变化后 60 日内，"+faster+"比"+other+"多检出 "+gap+" 个百分点。观察到第 126 日，"+less+"的漏报率更低。");
    el("Warning").textContent=tx(
      "With no decline, 10 straight losses would trigger on "+percent(world.streak10)+" of paths. Losing 31 or more of 50 dates would trigger on "+percent(world.loss31)+". Acting on the first flag from any of the four calibrated rules raises the false alarm probability to "+percent(selected.union)+".",
      "模型没退步时，按“连续输 10 天”报警的误报率为 "+percent(world.streak10)+"，按“滚动 50 天里输至少 31 天”报警为 "+percent(world.loss31)+"。上面四种方法中任一种触发就报警，误报率为 "+percent(selected.union)+"。");
    const selectedRule=rule.value;
    el("Stress").textContent=tx(
      nameOf(selectedRule)+" on healthy paths · With independent-data limits, false alarms reach "+percent(selected.iid[selectedRule])+". With the matching limits but noise SD rising 50% from check 127, the rate is "+percent(selected.scale[selectedRule])+".",
      nameOf(selectedRule)+" 压力测试 · 如果沿用每天独立的门槛，误报率为 "+percent(selected.iid[selectedRule])+"。若用匹配的门槛，但从第 127 天起仅噪声标准差上升 50%，误报率为 "+percent(selected.scale[selectedRule])+"。");
  }

  function paintReplay() {
    const result=el("Result"), range=el("Range");
    const short=rows.length<=252;
    result.dataset.trigger="no";
    el("Series").textContent=label;
    el("Settings").hidden=short;
    range.textContent="";
    el("Sensitivity").textContent="";
    compareSlow(rows,label,null);
    if (short) {
      result.textContent=tx("Need "+(253-rows.length)+" more dates to begin. The first 252 set the reference.",
        "前 252 日用作参照，还需 "+(253-rows.length)+" 个评分日才能开始。");
      return;
    }
    if (fresh) {
      start.value=rows[slowLink ? Math.max(252,rows.length-252) : 252].day;
      fresh=false;
    }
    start.min=rows[252].day;
    start.max=rows[rows.length-1].day;
    el("Recent").disabled=rows.length<504;
    const index=rows.findIndex(x=>x.day>=start.value);
    if (!start.value || !start.validity.valid || index<252) {
      result.textContent=tx("Use a start from "+start.min+" through "+start.max+".",
        "请选择 "+start.min+" 至 "+start.max+" 之间的监测起点。");
      return;
    }
    const limits=scenario().cutoff, score=replay(rows,index,limits);
    if (!score) {
      result.textContent=tx("Too little reference variation to set a scale.","参照期缺少变化，无法标准化。");
      return;
    }
    const key=rule.value, hit=score.first[key], n=score.n;
    compareSlow(rows,label,index);
    // Sensitivity only. Never fit a threshold to the reported segment.
    const compare=["iid","ar","overlap"].map(kind=>{
      const cutoff=scenarios[kind].targets[target.value].cutoff;
      const day=replay(rows,index,cutoff).first[key];
      return day===null ? tx("no flag","未触发") : rows[index+day-1].day;
    });
    el("Sensitivity").textContent=tx(
      "Reference lag-one correlation "+score.lag1.toFixed(2)+". The first flagged forecast dates under independent noise, AR(1) with coefficient 0.5 and overlapping noise are "+compare.join(" / ")+".",
      "参照期相邻两日优势的相关系数为 "+score.lag1.toFixed(2)+"。分别假设每天独立、相邻相关 0.5 和 20 日重叠，首次触发对应的预测日依次为 "+compare.join(" / ")+"。");
    if (hit!==null) {
      const {day,known}=rows[index+hit-1];
      result.dataset.trigger="yes";
      result.textContent=known ?
        tx("First observable on "+known+" · forecast "+day+" · check "+hit,
          "最早可在 "+known+" 看到预警，对应 "+day+" 的预测，第 "+hit+" 次检查") :
        tx("First flagged forecast "+day+" · check "+hit+" · outcome date unknown",
          "首次触发复查的预测日为 "+day+"，第 "+hit+" 次检查。未提供结果公布日");
    } else {
      const minimum=key==="mean60"?60:key==="mean20"?20:1;
      result.textContent=n<minimum ? tx("Need "+(minimum-n)+" more scores for the first window.",
        "还需 "+(minimum-n)+" 个评分日才能完成第一个窗口。") :
        tx("No flag in "+n+" dates. A decline may still be missed.",
          "这 "+n+" 日未触发预警，仍可能漏报。");
    }
    const span=(i,j)=>rows[i].day+" – "+rows[j].day;
    range.textContent=tx("Reference "+span(index-252,index-1)+" · Monitoring "+span(index,index+n-1)+
      ". Limit "+limits[key].toFixed(3)+". A flag is observable only once the outcome is known. It signals a possible decline, even if the edge is still positive.",
      "参照期 "+span(index-252,index-1)+"，监测期 "+span(index,index+n-1)+"。门槛 "+limits[key].toFixed(3)+"。要等真实结果出来才能判断是否触发。预警提示可能退步，模型仍可能领先。");
    if (score.mean<=0) range.textContent+=tx(" The reference mean was already nonpositive.",
      " 此参照期的平均优势已经不大于零。");
    if (index+n<rows.length) range.textContent+=tx(" Episode ended before your cutoff. Use the latest 252 dates to move it forward.",
      " 本轮在所选截止日前已结束，可选最近 252 日另做回放。");
  }

  function render() {
    if (!study.open) return;
    el("Speed").setAttribute("aria-pressed",String(!costs));
    el("Costs").setAttribute("aria-pressed",String(costs));
    el("SpeedIntro").hidden=el("Timing").hidden=costs;
    el("CostIntro").hidden=el("Mix").hidden=!costs;
    paintTable();
    if(costs)paintMix();
    paintReplay();
  }
  function setView(showCosts) {
    costs=showCosts;
    const link=new URL(location.href);
    link.searchParams.set("study",costs?"precision":"alarms");
    try {history.replaceState(null,"",link);} catch { /* file URLs may disallow changes */ }
    render();
  }
  el("Speed").onclick=()=>setView(false);
  el("Costs").onclick=()=>setView(true);
  prevalence.oninput=ratio.oninput=paintMix;
  for (const input of [noise,target,shift,rule]) input.onchange=render;
  start.onchange=paintReplay;
  el("Recent").onclick=()=>{
    start.value=rows[rows.length-252].day;
    paintReplay();
  };
  function downloadCsv(lines,file) {
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
    a.download=file;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  el("CostCsv").onclick=()=>{
    const lines=["noise,change,target_pct,method,prevalence_pct,miss_cost,periods,caught,false_stable,false_early,false_total,missed,precision_fraction,total_cost"];
    for(const t of Object.keys(scenarios[noise.value].targets)) {
      for(const key of methods) {
        const r=mixAt(t,key);
        lines.push([noise.value,shift.value,t,key,prevalence.valueAsNumber,ratio.valueAsNumber,10000,
          r.hit,r.falseStable,r.falseEarly,r.falseAlarms,r.missed,r.precision,r.cost].join(","));
      }
    }
    downloadCsv(lines,"alarm-costs.csv");
  };
  el("Download").onclick=()=>{
    const header="noise,target_pct,change,method,cutoff,paths_per_set,false_count,union_count,iid_limits_false_count,scale_jump_false_count,early,eligible,hit20,hit60,miss126,median_if_detected,capped_mean";
    const lines=[header];
    for (const [kind,world] of Object.entries(scenarios)) {
      for (const [t,group] of Object.entries(world.targets)) {
        for (const [change,stats] of Object.entries(group.changes)) {
          for (const key of methods) {
            const r=stats[key];
            lines.push([kind,t,change,key,group.cutoff[key],paths,group.false[key],group.union,
              group.iid[key],group.scale[key],r.early,r.eligible,r.hit20,r.hit60,r.miss,r.median,r.capped].join(","));
          }
        }
      }
    }
    downloadCsv(lines,"alarm-simulation.csv");
  };
  byId("openAlarms").onclick=()=>{
    if (byId("healthReport").hidden) {
      byId("healthBlock").focus();
      byId("healthBlock").reportValidity();
      return;
    }
    study.open=true;
    study.querySelector("summary").focus({preventScroll:true});
    study.scrollIntoView({block:"start"});
  };
  study.ontoggle=render;
  if (query.get("study")==="alarms" || slowLink || costs) {
    study.open=true;
    const focus=slowLink?byId("slowStudy"):study;
    focus.open=true;
    requestAnimationFrame(()=>focus.scrollIntoView({block:"start"}));
  }
  return (series,source,reset)=>{
    rows=series;
    label=source;
    fresh=fresh||reset;
    render();
  };
}
