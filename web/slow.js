// A separate, fixed 5% comparison. Reuse the selected series and episode only.
function setupSlowReview(){
  const el=id=>byId("slow"+id);
  const {worlds,paths}=data.slow;
  const pct=n=>(100*n/paths).toFixed(2)+"%";
  let rows=[],source="",start=null,real=false;

  function addRow(title,values,labels,mark=false){
    const tr=el("Body").insertRow();
    const th=document.createElement("th");
    th.scope="row";
    th.textContent=title;
    if(mark)tr.className="slowFocus";
    tr.append(th);
    values.forEach((v,i)=>{
      const cell=tr.insertCell();
      cell.textContent=v;
      cell.dataset.key=labels[i+1];
      if(!real && i===1)cell.style.setProperty("--share",v);
    });
  }
  function render(){
    if(!el("Study").open) return;
    const kind=el("Noise").value;
    const {matched,counts,bounds,paired}=worlds[kind];
    const names={
      streak:tx("Loss streak","连续落后"),
      loss50:tx("Losses in 50","50 日落后次数"),
      mean60:tx("60-date mean","60 日均值"),
      ewma:tx("EWMA","指数加权"),
      cusum:tx("CUSUM · 0.25","累积和 · 0.25"),
      small:tx("CUSUM · 0.125","累积和 · 0.125")
    };
    el("Sim").setAttribute("aria-pressed",String(!real));
    el("Real").setAttribute("aria-pressed",String(real));
    const labels=real?
      tx(["Rule","Check","Forecast date","Observable on"],["预警方法","第几次检查","预测日","最早可见日"]):
      tx(["Rule","False alarm","Caught by 126","Noise +50% · false"],["预警方法","正常时误报","126 日内检出","噪声增大后误报"]);
    el("Head").replaceChildren(...labels.map(value=>{
      const th=document.createElement("th");
      th.scope="col"; th.textContent=value;
      return th;
    }));
    el("Body").replaceChildren();
    el("Table").hidden=false;
    if(!real){
      el("Design").textContent=tx(
        "Separate experiment · 5% false alarm target over 252 checks. From check 127 the mean edge fades from 0.25 noise SD to zero over 60 dates. The last column separately raises noise SD by 50% with no change in mean.",
        "独立实验 · 252 次检查的误报目标固定为 5%。从第 127 次起，平均优势用 60 日从 0.25 个标准差降到零。最后一列单独测试平均优势不变、噪声标准差增大 50% 的情形。");
      for(const [key,name] of Object.entries(names)){
        const r=matched[key];
        addRow(name,[pct(r.healthy),pct(r.fade.hit126),pct(r.scale)],labels,key==="small");
      }
      const d=paired.cusum;
      const pp=v=>(v>0?"+":"")+(100*v).toFixed(2);
      const ci="["+pp(d.low)+", "+pp(d.high)+"]";
      el("Verdict").textContent=tx(
        "Reducing the CUSUM allowance from 0.25 to 0.125 changed detection by "+pp(d.difference)+" percentage points. Simulation interval (95%) "+ci+". "+
        (d.low<=0 && d.high>=0?"No clear gain here.":"This depends on the assumed noise."),
        "把累积和每天扣除的量从 0.25 降到 0.125，检出率变化 "+pp(d.difference)+" 个百分点，模拟差值的 95% 区间为 "+ci+" 个百分点。"+
        (d.low<=0 && d.high>=0?"区间包含零，改善不明确。":"结果依赖所选的相关性假设。"));
      el("Caveat").textContent=tx(
        "With no calibration, 10 straight losses and 31 losses in 50 give "+pct(counts.ten.healthy)+" and "+pct(counts.thirtyOne.healthy)+" false alarms. Each test uses 40,000 paths. Early alarms never count as detections. The first two rows weight adjacent integer limits to target 5%. The interval holds the fitted limits fixed.",
        "未经校准时，连输 10 日、50 日输至少 31 日的误报率分别为 "+pct(counts.ten.healthy)+" 和 "+pct(counts.thirtyOne.healthy)+"。各项以 4 万条路径为分母，提前误报不算检出。前两行按固定比例加权相邻整数门槛以对齐目标。区间只反映门槛固定后的模拟误差。");
      return;
    }
    const result=start===null?null:VBAlarms.compareRules(rows,start,bounds);
    el("Caveat").textContent=tx(
      "This comparison uses its own 5% calibration and dependence setting. Both count thresholds are shown separately. Missing outcome dates stay blank. Checking many rules and picking the earliest increases false alarms.",
      "本表单独按 5% 目标和所选相关性设定门槛。计数规则列出两档固定门槛。未提供结果日期时以横线表示。挑最早响的规则会增加误报。");
    if(!result){
      el("Design").textContent=source;
      el("Verdict").textContent=tx("Check the start and reference above. At least 253 scores with variation in the first 252 are needed.",
        "请检查上方的监测起点和参照期。至少需要 253 次评分，前 252 次评分要有变化。");
      el("Table").hidden=true;
      return;
    }
    const {first,n}=result;
    el("Design").textContent=source+" · "+tx("Monitoring ","监测期 ")+rows[start].day+" – "+rows[start+n-1].day;
    for(const [key,hit] of Object.entries(first)){
      const base=key.split("_")[0], q=bounds[base].limit+(key.endsWith("_loose")?0:1);
      const isCount=base==="streak"||base==="loss50";
      const label=names[base]+(isCount?" ≥ "+q:"");
      const need=base==="loss50"?50:base==="mean60"?60:1;
      const note=base==="loss50" && q>50 ? tx("Unreachable","无法触发") :
        n<need?tx("Too short","窗口不足"):tx("No flag","未触发");
      const row=hit===null?null:rows[start+hit-1];
      addRow(label,row?[hit,row.day,row.known||"—"]:[note,"—","—"],labels,key==="small");
    }
    el("Verdict").textContent=tx(
      "A flag prompts review. The true change date is unknown. Use the start date above to replay another period.",
      "预警只提示复查，真实退步日期未知。修改上方的监测起点可以回放其他时段。");
  }
  el("Sim").onclick=()=>{real=false;render();};
  el("Real").onclick=()=>{real=true;render();};
  el("Noise").onchange=render;
  el("Study").ontoggle=render;
  return (series,label,index)=>{
    rows=series; source=label; start=index;
    render();
  };
}
