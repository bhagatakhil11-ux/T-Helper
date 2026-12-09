"use strict";
(() => {
  const el=id=>document.getElementById(id);
  const studies=new Map(Object.entries(BREAKOUT_STUDIES));
  const percent=v=>v==null ? "Pending" : v.toFixed(2)+"%";
  const price=v=>v==null ? "—" : "₹"+v.toFixed(2);
  const message=el("diary-message");
  function writeRow(body, cells) {
    const row=document.createElement("tr");
    for(const val of cells) {const cell=document.createElement("td");cell.textContent=val;row.append(cell);}
    body.append(row);
  }
  function draw(sample) {
    const canvas=el("breakout-chart"), ctx=canvas.getContext("2d");
    canvas.hidden=!sample;
    if (!sample || !ctx) return;
    const {ch}=sample, w=canvas.width, h=canvas.height, n=Breakout.windowSize;
    const bars=el("breakout-reveal").checked ? sample.bars : sample.bars.slice(0,n+1);
    const firstX=16, lastX=w-94, step=(lastX-firstX)/Math.max(1,bars.length-1);
    const x=i=>firstX+i*step;
    const bottom=Math.min(...bars.map(b=>b.low),ch.lower+ch.slope*(bars.length-1));
    const top=Math.max(...bars.map(b=>b.high),ch.upper);
    const y=p=>h-32-(p-bottom)/(top-bottom || 1)*(h-58);
    function line(x1,y1,x2,y2,colour,width=1){
      ctx.strokeStyle=colour;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
    }
    ctx.clearRect(0,0,w,h);ctx.font="14px system-ui";ctx.fillStyle="#455c55";
    for(let k=0;k<=3;k++){
      const tick=bottom+(top-bottom)*k/3;
      line(firstX,y(tick),lastX+12,y(tick),"#e0e7de");
      ctx.fillText(price(tick),lastX+18,y(tick)+4);
    }
    ctx.fillStyle="rgba(44,117,92,0.11)";ctx.beginPath();
    ctx.moveTo(x(0),y(ch.upper));ctx.lineTo(x(n),y(ch.level));
    ctx.lineTo(x(n),y(ch.lower+n*ch.slope));ctx.lineTo(x(0),y(ch.lower));ctx.closePath();ctx.fill();
    for(const boundary of [ch.upper,ch.lower])line(x(0),y(boundary),x(n),y(boundary+n*ch.slope),"#447c69",2);
    ctx.setLineDash([4,4]);line(x(n),y(ch.level),x(bars.length-1),y(ch.upper+(bars.length-1)*ch.slope),"#447c69");
    line(x(n),15,x(n),h-27,"#855d13");ctx.setLineDash([]);
    bars.forEach((b,i)=>{
      const colour=b.close>=b.open ? "#17674e" : "#a24234";
      line(x(i),y(b.high),x(i),y(b.low),colour);
      ctx.fillStyle=colour;ctx.fillRect(x(i)-step*0.23,Math.min(y(b.open),y(b.close)),step*0.46,Math.max(1.5,Math.abs(y(b.open)-y(b.close))));
    });
    ctx.fillStyle="#455c55";ctx.fillText(bars[0].date,firstX,h-7);ctx.fillText("Signal "+sample.date,x(n)-62,h-7);
    canvas.setAttribute("aria-label","Breakout at the close on "+sample.date+". Daily candles and the descending channel from the preceding 20 sessions.");
  }
  function selectStudy(key) {
    const list=el("breakout-stock");
    if(!Array.from(list.options).some(o=>o.value===key)){
      const option=document.createElement("option");option.value=option.textContent=key;list.append(option);
    }
    list.value=key;
  }
  function renderStudy() {
    const key=el("breakout-stock").value, r=studies.get(key);
    el("breakout-period").textContent=(r.url ? "Historical snapshot" : "Imported daily CSV")+" · "+r.from+" to "+r.until;
    el("breakout-count").textContent=r.wins+" profitable / "+r.completed+" completed signals";
    el("breakout-return").textContent="Average net move: "+(r.mean==null?"—":percent(r.mean))+". All eligible dates, same holding period: "+(r.baseline==null?"—":percent(r.baseline))+".";
    el("breakout-failed").textContent=r.reentered+" of "+r.completed+" finished signals closed back on or below the projected line within five sessions. Pending: "+(r.events.length-r.completed)+".";
    el("breakout-caption").textContent=r.sample ? "Shaded area: 20-session channel. Vertical marker: signal close on "+r.sample.date+"." : "No breakout chart in this period.";
    el("breakout-reveal").disabled=!r.sample || r.sample.bars.length<=Breakout.windowSize+1;
    draw(r.sample);
    const body=el("breakout-events");body.replaceChildren();
    for(const e of r.events.slice().reverse())writeRow(body,[e.date,price(e.entry),price(e.exit),percent(e.netPct),e.reentered?"Yes":e.netPct==null?"Pending":"No"]);
    if(!r.events.length)writeRow(body,["No breakout signals in these dates."]);
  }

  let database;
  function openDiary() {
    if(database)return database;
    database=new Promise((resolve,reject)=>{
      const req=indexedDB.open("t-helper-forward-diary",1);
      req.onupgradeneeded=()=>{
        const store=req.result.createObjectStore("entries",{keyPath:["version","symbol","date"]});
        store.createIndex("symbol","symbol");
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    }).catch(e=>{database=null;throw e;});
    return database;
  }
  async function readDiary() {
    const db=await openDiary();
    return new Promise((resolve,reject)=>{
      const req=db.transaction("entries").objectStore("entries").getAll();
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  async function updateDiary(symbol,bars,now) {
    const db=await openDiary();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("entries","readwrite"), store=tx.objectStore("entries");
      const req=store.index("symbol").getAll(symbol);
      let result, problem;
      req.onsuccess=()=>{
        try {
          result=Breakout.reconcile(req.result,symbol,bars,now);
          for(const r of result.changed)store.put(r);
        } catch(e) {problem=e;tx.abort();}
      };
      tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(problem||tx.error||Error("Diary update failed."));
    });
  }
  const timeFormat=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
  async function renderDiary() {
    const rows=await readDiary(), body=el("diary-rows");body.replaceChildren();
    rows.sort((a,b)=>b.date.localeCompare(a.date)||a.symbol.localeCompare(b.symbol));
    for(const r of rows)writeRow(body,[r.symbol+" · "+r.date,r.ch.signal?"BREAKOUT":"WAIT",timeFormat.format(new Date(r.recordedAt)),
      r.entryDate ? r.entryDate+" · "+price(r.entry) : "—",r.exitDate ? r.exitDate+" · "+price(r.exit) : "—",r.ch.signal?percent(r.netPct):"—"]);
    if(!rows.length)writeRow(body,["No forward entries yet."]);
  }
  el("diary-save").onclick=async()=>{
    const files=Array.from(el("diary-files").files);
    if(!files.length){message.textContent="Select a daily CSV named after the stock, for example DABUR.csv.";return;}
    const button=el("diary-save");button.disabled=true;
    const notes=[], now=new Date(), clock=Breakout.marketClock(now);
    let selected=null;
    try {
      for(const f of files){
        try {
          if(!/^([A-Z0-9][A-Z0-9&._-]{0,31})\.CSV$/i.test(f.name))throw Error("Use SYMBOL.csv as the filename.");
          const symbol=f.name.slice(0,-4).toUpperCase();
          const bars=PaperLab.parseCSV(await f.text(),symbol);
          if(!bars.length || bars.at(-1).date>clock.date)throw Error("CSV contains a future date or is empty.");
          const completed=bars.filter(b=>b.date<clock.date || clock.minutes>=930);
          const study=Breakout.study(completed);
          selected=symbol+" (import)";studies.set(selected,study);selectStudy(selected);
          const r=await updateDiary(symbol,bars,now);
          notes.push(symbol+": "+(r.added?"today’s decision saved":r.todayComplete?"today’s decision already recorded":"historical study only; no new forward entry")
            +". Earlier records updated: "+(r.changed.length-Number(r.added))+"."+ (r.warnings.length?" "+r.warnings.join("; "):""));
        } catch(e){notes.push(f.name+": "+e.message);}
      }
      if(selected)renderStudy();
      await renderDiary();
    } catch(e){notes.push("Diary storage unavailable: "+e.message);}
    finally {message.textContent=notes.join("\n");button.disabled=false;}
  };
  el("diary-export").onclick=async()=>{
    try {
      const rows=await readDiary();
      if(!rows.length){message.textContent="No diary entries to export yet.";return;}
      const cells=[["rule","symbol","signal_date","recorded_at_UTC","decision","signal_close","upper_boundary","entry_date","entry_open","exit_date","exit_close","net_pct"]];
      for(const r of rows)cells.push([r.version,r.symbol,r.date,r.recordedAt,r.ch.signal?"BREAKOUT":"WAIT",r.close,r.ch.level,r.entryDate,r.entry,r.exitDate,r.exit,r.netPct]);
      const csv=cells.map(row=>row.map(x=>'"'+String(x??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
      const link=document.createElement("a");link.href=url;link.download="T-Helper-forward-diary.csv";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){message.textContent="Export failed: "+e.message;}
  };
  for(const key of studies.keys())selectStudy(key);
  selectStudy("DABUR");
  el("breakout-stock").onchange=()=>{el("breakout-reveal").checked=false;renderStudy();};
  el("breakout-reveal").onchange=()=>draw(studies.get(el("breakout-stock").value).sample);
  renderStudy();
  renderDiary().catch(()=>{message.textContent="Diary storage is unavailable in this browser. Historical research is still available.";});
})();
