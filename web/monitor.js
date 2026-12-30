// Self-contained review. No persistence, no network and no private settings in links.
(() => {
  if (learning) return;
  const alertReview=setupAlarmReview();
  let resetAlarm=true;
  const h = name => byId("health"+name);
  const set = (key,value)=>text("health"+key,value);
  const history = data.monitor;
  const {audit, rolling, direction} = VBHealth;
  const model=h("Model"), base=h("Base"), windowSize=h("Window"), cursor=h("Date");
  const fmt = x => {
    if (x===0) return "0";
    const v=Math.abs(x);
    return (x>0?"+":"−")+(v<.001 || v>=1e5 ? v.toExponential(2) : v.toFixed(3));
  };
  let simulated=false, local=null, series=[], trend=[], snapshot=null, request=0;
  const unit = () => local ? (local.ic ? "Rank IC" : tx("input units","原始单位")) : tx("daily bp","日基点");

  function setup(upload, demo=false) {
    simulated=demo;
    byId("tryFactor").hidden=!!upload;
    local=upload;
    resetAlarm=true;
    const names=local ? local.names : history.names;
    model.replaceChildren(...names.map(m=>new Option(m,m)));
    if (!local) model.value="ExtraTrees";
    model.disabled=names.length<2;
    base.replaceChildren(...(local ? [new Option(local.ic?"0":"baseline",local.ic?"zero":"baseline")] :
      [new Option("OLS","OLS"),new Option(tx("Past 20d","过去 20 日"),"naive")]));
    base.disabled=!!local;
    h("BlockField").hidden=h("Reset").hidden=!local;
    h("Block").value=20;
    h("Format").open=false;
    windowSize.value=120;
    h("Error").hidden=true;
    set("Error","");
    rebuild(true);
  }
  function rebuild(latest=false) {
    if (local) {
      series=local.ic ? local.daily(0) : local.paired(model.selectedIndex);
    } else {
      base.options[0].disabled=model.value==="OLS";
      if (base.options[0].disabled) base.value="naive";
      const ref=base.value==="OLS" ? history.values[history.names.indexOf("OLS")] : history.naive;
      const loss=history.values[model.selectedIndex];
      series=history.days.map((day,i)=>({day,gain:ref[i]-loss[i],known:history.known[i],
        baseMAE:ref[i],modelMAE:loss[i]}));
    }
    const size=+windowSize.value;
    const end=latest ? series.length : +cursor.value+1;
    trend=rolling(series,size);
    cursor.min=Math.min(size,series.length)-1;
    cursor.max=series.length-1;
    cursor.value=Math.max(size,end)-1;
    cursor.disabled=trend.length<=1;
    show();
  }

  function plot(points) {
    // Slice before scaling, so later forecasts cannot change a replayed plot.
    const w=540, top=12, bottom=143, left=67, right=w-9;
    const values=points.map(p=>p.mean);
    const hi=Math.max(0,...values), lo=Math.min(0,...values);
    const pad=(hi-lo || 1)*.14;
    const y=v=>top+(hi+pad-v)/(hi-lo+2*pad)*(bottom-top);
    const x=i=>trend.length===1 ? right : left+(right-left)*i/(trend.length-1);
    const stop=x(points.length-1);
    const zero=y(0);
    const line=values.map((v,i)=>(i?"L":"M")+x(i).toFixed(2)+" "+y(v).toFixed(2)).join("");
    const last=values[values.length-1];
    const tick=v=>'<path d="M'+left+' '+y(v)+'H'+right+'" stroke="'+(v===0?'#a7bdd5':'#456185')+'" stroke-dasharray="'+(v===0?'5 4':'2 4')+'"/><text x="58" y="'+(y(v)+4.5)+'" text-anchor="end">'+fmt(v)+'</text>';
    const parts=['<svg viewBox="0 0 540 156" aria-hidden="true"><defs>',
      '<linearGradient id="gainTint" x2="0" y2="1"><stop stop-color="#5fe4d7" stop-opacity=".32"/><stop offset="1" stop-color="#5fe4d7" stop-opacity=".02"/></linearGradient>',
      '<linearGradient id="lossTint" x2="0" y2="1"><stop stop-color="#ffac79" stop-opacity=".02"/><stop offset="1" stop-color="#ffac79" stop-opacity=".32"/></linearGradient>',
      '<clipPath id="posClip"><rect width="540" height="'+zero+'"/></clipPath>',
      '<clipPath id="negClip"><rect y="'+zero+'" width="540" height="156"/></clipPath></defs>',
      '<g font-size="13" fill="#bdd0ea">', tick(0)];
    if (zero-y(hi)>21) parts.push(tick(hi));
    if (y(lo)-zero>21) parts.push(tick(lo));
    parts.push('</g>');
    for (const [id,color,fill] of [["posClip","#5fe4d7","gainTint"],["negClip","#ffac79","lossTint"]]) {
      parts.push('<g clip-path="url(#'+id+')"><path d="'+line+'L'+stop+' '+zero+'H'+x(0)+'Z" fill="url(#'+fill+')"/>',
        '<path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2.7" stroke-linejoin="round"/></g>');
    }
    parts.push('<circle cx="'+stop+'" cy="'+y(last)+'" r="4.7" fill="'+(last<0?'#ffac79':'#5fe4d7')+'" stroke="#0f213d" stroke-width="2"/></svg>');
    h("Plot").innerHTML=parts.join("");
  }

  function verdict(result,ic) {
    const status=direction(result.recent), change=direction(result.delta);
    if (status==="short") return tx("More dates needed","预测日不足");
    if (status==="sample") return tx("Sample only · no interval","仅看均值，暂不判断");
    if (status==="unclear") return tx("Recent edge unclear","近期优势尚不明确");
    if (status==="below") return ic ? tx("Recent rankings run in reverse","近期排名与收益反向") :
      tx("Trailing the baseline","近期落后于基准");
    if (change==="below") return tx("Still ahead, but weakening","仍有优势，但优势在缩小");
    return ic ? tx("Positive rank association","近期排名与收益同向") :
      tx("Ahead of the baseline","近期领先于基准");
  }

  function advice(result,points,ic,size,block) {
    const r=result.recent;
    if (!r) return tx("Add scored dates or choose a shorter window to see a sample mean.",
      "请补充已有真实结果的预测，或选择更短的窗口查看均值。");
    const reason=direction(r);
    let note="";
    if (r.mean<0) {
      let start=points.length-1;
      while (start>0 && points[start-1].mean<0) start--;
      note=tx("The current run of negative rolling means starts on "+points[start].day+". ",
        "本轮滚动均值从 "+points[start].day+" 起持续为负。");
    }
    if (reason==="sample") return note+(size<6*block ?
      tx("This window needs at least "+6*block+" dates for an interval. Keep the block length appropriate to the forecast horizon.",
        "按当前分块，窗口至少需 "+6*block+" 个预测日才能估算区间。请按预测期选择块长。") :
      tx("Too little variation to estimate an interval.","样本变化太少，无法估算区间。"));
    if (reason==="unclear") return note+tx("The recent interval includes zero. Check again on new outcomes with the same settings.",
      "近期区间包含零。保留当前设置，等新结果出来后再复查。");
    if (reason==="below" || direction(result.delta)==="below") {
      return note+(ic ? tx("Check the factor sign, return alignment and stock universe on fresh dates.",
        "在新样本上复核因子方向、收益对应日期和股票池是否变动。") :
        tx("Check target dates, changes in assets and any model refit before attributing this to decay.",
          "先核对预测与实际值的日期是否对齐，再检查资产范围和模型版本是否改变。"));
    }
    return tx("Keep the model and baseline fixed for the next review on unseen outcomes.",
      "保留本次模型和对照设置，用后续未见数据复查。");
  }

  function show() {
    const ic=!!local?.ic, size=+windowSize.value, end=+cursor.value+1, block=+h("Block").value;
    const rows=series.slice(0,end), points=trend.slice(0,Math.max(0,end-size+1));
    const asOf=rows[end-1].day;
    const source=simulated ? tx("Simulated factor","模拟因子") :
      local ? tx("Local CSV","本机 CSV") : tx("A-share example","A 股历史示例");
    if (!local) base.options[1].text=tx("Past 20d","过去 20 日");
    set("Source",source+"  ·  "+tx("Forecasts through ","预测日截至 ")+asOf);
    set("Lag",local && rows[end-1].known ?
      tx("Results available by "+rows[end-1].known+" according to your CSV.",
        "按文件记录，这批结果到 "+rows[end-1].known+" 才齐全。") :
      local ? tx("Review only dates with fully realized outcomes. No live feed.",
      "请只保留已知完整结果的日期。此处没有实时数据。") :
      tx("Scorable on "+rows[end-1].known+" at the close, 20 trading days after the forecast.",
      "预测未来 20 日波动率。到 "+rows[end-1].known+" 收盘后才能评完这批预测。"));
    const valid=Number.isInteger(block) && block>=1 && block<=60;
    h("Export").disabled=!valid || !points.length;
    h("Report").hidden=!valid;
    h("Graph").hidden=!valid || !points.length;
    if (!valid) {
      h("Status").dataset.signal="short";
      snapshot=null;
      set("Status",tx("Enter a block length from 1 to 60","请输入 1 至 60 的整数块长"));
      set("Summary","");
      return;
    }
    const report=audit(rows,size,block), {recent:r,previous:p,delta:d,needed,skip}=report;
    const status=direction(r), change=direction(d);
    const parts=ic ? null : VBHealth.decompose(rows,size,skip);
    snapshot={model:model.value,baseline:base.value,metric:ic?"rank_ic":local?"mae_gain_input_units":"mae_gain_bp",
      source:simulated?"simulated":local?"local":"historical",asOf,size,block,report,parts,known:rows[end-1].known};
    h("Status").dataset.signal=status;
    set("Status",verdict(report,ic));
    const overall=rows.reduce((s,x)=>s+x.gain,0)/end;
    set("Summary",r ? tx("All "+end+" dates "+fmt(overall)+"  ·  Last "+size+" dates "+fmt(r.mean)+" "+unit(),
      "全部 "+end+" 日 "+fmt(overall)+"  ·  近 "+size+" 日 "+fmt(r.mean)+" "+unit()) :
      tx("Only "+end+" of "+size+" dates available.","选定窗口需要 "+size+" 个预测日，目前只有 "+end+" 个。"));
    if (r) {
      set("Metric",ic ? tx("Rolling Rank IC","滚动 Rank IC") :
        tx("Rolling MAE gain · "+unit(),"滚动误差改善 · "+unit()));
      set("Sign",ic ? tx("Above 0 = aligned","正值表示同向") : tx("Above 0 = better","正值表示更准"));
      plot(points);
      set("First",points[0].day);
      set("End",series[series.length-1].day);
      cursor.setAttribute("aria-valuetext",asOf);
      h("Latest").hidden=end===series.length;
    }
    const names=ic?"Rank IC" : model.value+" vs "+base.selectedOptions[0].text;
    alertReview(rows,source+" · "+names+" · "+asOf,resetAlarm);
    resetAlarm=false;
    set("Context",names+"  ·  "+(ic ? tx("Mean daily Rank IC vs zero","每日 Rank IC 均值与零比较") :
      tx("Baseline MAE − model MAE in "+unit(),"基准平均绝对误差 − 模型平均绝对误差，单位为"+unit())));
    const stats = [
      [tx("Earlier "+size+" dates","前期 "+size+" 日"),p],
      [tx("Recent "+size+" dates","近期 "+size+" 日"),r],
      [tx("Change in edge","优势变化"),d]
    ];
    h("Stats").replaceChildren(...stats.map(([label,s],i)=>{
      const cell=document.createElement("div");
      function add(tag,str) {
        const node=document.createElement(tag);
        node.textContent=str;
        cell.append(node);
      }
      add("h3",label);
      add("strong",s ? fmt(s.mean) : "—");
      cell.dataset.signal=direction(s);
      if (s) {
        add("span",i===2 ? tx("Recent − earlier","近期 − 前期") : s.start+" – "+s.end);
        add("small",s.ci ? tx("95% CI ","95% 区间 ")+"["+s.ci.map(fmt).join(", ")+"]" :
          tx("Interval unavailable","暂不估算区间"));
        if (i!==2) add("p",ic ? tx(s.wins+" positive · "+s.losses+" negative",s.wins+" 天同向 · "+s.losses+" 天反向") :
          tx(s.wins+" wins · "+s.losses+" losses",s.wins+" 天领先 · "+s.losses+" 天落后"));
        if (s.ties) cell.lastChild.textContent+=tx(" · "+s.ties+" ties"," · "+s.ties+" 天持平");
        if (i===2) add("p",({
          above:tx("Edge increased","优势扩大"),
          below:tx("Edge declined","优势减弱"),
          sample:tx("Observed change only","仅为样本差异"),
          unclear:tx("Change unclear","变化方向不明确")
        })[change]);
      } else {
        const missing=(i===1?size:needed)-end;
        add("span",tx("Need "+missing+" more dates","还需 "+missing+" 个日期"));
      }
      return cell;
    }));
    h("Breakdown").hidden=!parts;
    if (!parts) {
      set("Split","");
      set("Pair","");
      set("Interpret","");
      set("Payoff","");
    }
    if (parts) {
      const {model:m,base:b}=parts;
      const describe=(title,stat)=>title+" "+fmt(stat.delta);
      set("Split",describe(tx("Model error","模型误差"),m)+"   ·   "+
        describe(tx("Baseline error","基准误差"),b)+"   ·   "+unit());
      const magnitude=x=>fmt(x).replace(/^\+/,"");
      const pair=s=>magnitude(s.previous)+" → "+magnitude(s.recent);
      h("Pair").replaceChildren(...[[model.value,m],[base.selectedOptions[0].text,b]].map(([name,s])=>{
        const part=document.createElement("span");
        part.textContent=name+" "+pair(s);
        return part;
      }));
      set("Interpret",tx("Earlier → recent mean absolute error. Lower is better. Change in edge equals the change in baseline error minus the change in model error.",
        "前期 → 近期的平均绝对误差，越小越好。优势变化等于基准误差变化减去模型误差变化。"));
      const w=VB.pairedDays(rows.slice(-size).map(v=>v.gain));
      const winSize=w.wins?magnitude(w.meanWin):"—",lossSize=w.losses?magnitude(w.meanLoss):"—";
      const rate=(w.wins*100/size).toFixed(1)+"%";
      set("Payoff",tx("Last "+size+" dates · Won on "+rate+" of dates. Average lead "+winSize+
        ", average deficit "+lossSize+" ("+unit()+"). These measure forecast accuracy, not trading returns.",
        "近 "+size+" 日，模型有 "+rate+" 的日期更准。赢时平均领先 "+winSize+"，输时平均落后 "+lossSize+
        "（"+unit()+"）。这里比较预测误差，不能推算交易收益。"));
    }
    let action=advice(report,points,ic,size,block);
    if (direction(p)==="unclear" && change==="below") {
      action+=tx(" The earlier interval includes zero, so an earlier edge was never clear.",
        "前期区间包含零，不能断定模型以前有稳定优势。");
    }
    set("Action",action);
    set("Limits",tx("Approximate intervals for one fixed comparison. Repeated checks can produce false alarms. A warning cannot prove permanent failure or predict returns.",
      "区间仅适用于事先选定的单次比较。反复检查可能误报，不能据此认定模型永久失效或推断收益。"));
    set("Assumptions",tx("We skip "+skip+" dates between periods to reduce overlap. Within each period we resample circular blocks of "+block+" dates 3,000 times, independently across periods. The 2.5th and 97.5th percentiles form the interval. This assumes stability within periods and weak dependence across them.",
      "两期之间跳过 "+skip+" 个预测日以减少重叠。各期分别按 "+block+" 日循环分块重采样 3,000 次，取 2.5% 和 97.5% 分位数。假设各期内部相对稳定，两期之间的相关性较弱。"));
  }

  function download(name,body) {
    const link=document.createElement("a");
    link.download=name;
    link.href=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1500);
  }

  function sample(ic,preview=false) {
    // Simulated weekdays and a deliberately changing error distribution.
    let seed=123456789, shock=0;
    const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    const lines=[ic?"day,rank_ic":"day,asset,actual,baseline,DemoModel"];
    for (let d=1;lines.length<=400;d++) {
      const date=new Date(Date.UTC(2024,0,d));
      if ([0,6].includes(date.getUTCDay())) continue;
      const day=date.toISOString().slice(0,10), late=lines.length>265;
      shock=shock*.6+rand()-.5;
      const actual=1.2+rand();
      const fields=ic ? [(late?-.03:.06)+.12*shock] :
        [actual,actual+.16+rand()*.14,actual+(late ? .32 : .14)+.21*shock];
      lines.push([day,...(ic?[]:["Demo"]),...fields.map(x=>x.toFixed(5))].join(","));
    }
    if (preview) {
      setup(VB.monitor(lines.join("\n"),"en"),true);
      if (matchMedia("(max-width:840px)").matches) byId("monitor").scrollIntoView({block:"start"});
      return;
    }
    download(ic?"simulated-rank-ic.csv":"simulated-forecasts.csv",lines.join("\r\n"));
  }
  byId("sampleForecast").onclick=()=>sample(false);
  byId("tryFactor").onclick=()=>sample(true,true);
  byId("sampleFactor").onclick=()=>sample(true);
  h("Export").onclick=()=>{
    if (!snapshot) return;
    const {model,baseline,metric,source,asOf,size,block,report,parts,known}=snapshot;
    const lines=["model,baseline,metric,source,forecast_cutoff,window,block,skip,period,start,end,mean,positive_dates,negative_dates,ties,interval_direction,pointwise_low95,pointwise_high95,resamples,cutoff_outcome_known,model_mae_or_change,baseline_mae_or_change"];
    // Identifiers were validated by the scorer. No filenames or asset IDs are exported.
    for (const name of ["previous","recent","delta"]) {
      const s=report[name];
      lines.push([model,baseline,metric,source,asOf,size,block,report.skip,name,s?.start,s?.end,s?.mean,
        s?.wins,s?.losses,s?.ties,direction(s),s?.ci?.[0],s?.ci?.[1],s?.ci?3000:"",
        known,parts?.model[name],parts?.base[name]].join(","));
    }
    download("review-"+asOf+".csv",lines.join("\r\n"));
  };
  h("Load").onclick=()=>h("File").click();
  h("File").onchange=async event=>{
    const file=event.target.files[0];
    if (!file) return;
    event.target.value="";
    const ticket=++request;
    try {
      if (file.size>6*1024*1024) throw Error(tx("Max file size is 6 MiB.","文件上限为 6 MiB。"));
      const content=await file.text();
      if (ticket!==request) return;
      const parsed=VB.monitor(content,state.zh?"zh":"en");
      setup(parsed);
      if (matchMedia("(max-width:840px)").matches) byId("monitor").scrollIntoView({block:"start"});
    } catch(e) {
      if (ticket!==request) return;
      set("Error", tx("File rejected. Results unchanged. ","导入失败，仍显示原结果。")+e.message);
      h("Error").hidden=false;
    }
  };
  h("Reset").onclick=()=>{
    ++request;
    if (query.get("view")==="factor") {
      query.delete("view");
      window.history.replaceState(null,"",location.pathname+(query.size?"?"+query:"")+location.hash);
    }
    setup(null);
  };
  windowSize.onchange=model.onchange=base.onchange=()=>rebuild();
  cursor.oninput=h("Block").oninput=show;
  h("Latest").onclick=()=>{cursor.value=cursor.max;show()};
  setup(null);
  if (query.get("view")==="factor") sample(true,true);
  new MutationObserver(show).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
})();
