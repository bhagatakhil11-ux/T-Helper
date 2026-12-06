"use strict";
(() => {
  const el = id => document.getElementById(id);
  const fmt = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
  const pct = n => n.toFixed(2) + "%";
  const saved = {...TRAINED};
  const key = s => "t-helper:daily:forest-v1:" + s;
  for (const s of Object.keys(saved)) {
    try {
      const m = JSON.parse(localStorage.getItem(key(s)));
      if (m && m.version === 1 && m.symbol === s && m.timeframe === "1D" && m.test && m.forest?.length) saved[s] = m;
    } catch { /* Some browsers disable storage for local files. */ }
  }
  function row(target, values, netColumn) {
    const tr = document.createElement("tr");
    for (const [i,v] of values.entries()) {
      const td = document.createElement("td");
      td.textContent = i === netColumn ? fmt.format(v) : v;
      if (i === netColumn) td.className = v < 0 ? "loss" : "gain";
      tr.append(td);
    }
    target.append(tr);
  }
  function paint() {
    const s = el("symbol").value, m = saved[s], t = m.test;
    el("source").textContent = m === TRAINED[s] ? "Archived historical CSV · community source" : "Imported historical CSV · user supplied";
    el("period").textContent = s + " · " + t.from + " to " + t.until + " · 1-day candles";
    el("scores").replaceChildren();
    for (const [name,run] of [["Trend rules",t.rules],["Trend rules + AI",t.ai]])
      row(el("scores"),[name,run.net,pct(run.returnPct),pct(run.drawdownPct),run.trades.length],1);
    el("model").textContent = m.bars + " candles (" + m.first + " to " + m.last + "). Final model used " + t.trainRows + " labelled examples; last training outcome " + t.lastTrainingOutcome + ". In the test it classified " + pct(t.accuracy*100) + " of " + t.scored + " outcomes correctly. Always predicting the most common training class scored " + pct(t.majorityAccuracy*100) + ".";
    const v = m.validation;
    el("validation").textContent = "Earlier validation, " + v.from + " to " + v.until + ": rules " + fmt.format(v.rules.net) + ", rules + AI " + fmt.format(v.ai.net) + ".";
    el("trace").textContent = "CSV SHA-256: " + m.sha256 + " · ";
    if (m === TRAINED[s]) {
      const a = document.createElement("a"); a.href = m.source; a.textContent = "Original snapshot"; a.target = "_blank"; a.rel = "noopener"; el("trace").append(a);
    } else el("trace").append("Local CSV");
    el("trades").replaceChildren();
    for (const trade of t.ai.trades)
      row(el("trades"),[trade.signalDate,trade.entryDate,trade.exitDate,trade.shares,pct(trade.pUp*100),trade.pnl],5);
    if (!t.ai.trades.length) row(el("trades"),["No entries in this period."],-1);
    el("csv-help").textContent = "Selected stock " + s + " ki daily OHLCV file chunein. Last candle ka paper signal file ki date ke hisaab se milega.";
    el("restore").hidden = m === TRAINED[s];
  }
  async function run(training) {
    const s = el("symbol").value, file = el("file").files[0], out = el("status");
    if (!file) {out.textContent = "Pehle " + s + " ki CSV file chunein."; return;}
    for (const id of ["inspect","train","restore","symbol","file"]) el(id).disabled = true;
    try {
      out.textContent = training ? "Training aur historical replay chal rahe hain…" : "Reading candles…";
      await new Promise(done => setTimeout(done,30));
      const bytes = await file.arrayBuffer();
      const bars = PaperLab.parseCSV(new TextDecoder().decode(bytes),s);
      if (training) {
        const digest = await crypto.subtle.digest("SHA-256",bytes);
        const hash = Array.from(new Uint8Array(digest),n => n.toString(16).padStart(2,"0")).join("");
        const model = PaperLab.experiment(bars,s,hash,"Local CSV");
        saved[s] = model;
        let msg = "Trained. Is stock ka naya result upar hai.";
        try {localStorage.setItem(key(s),JSON.stringify(model));}
        catch {msg += " Browser storage unavailable: model sirf is session mein hai.";}
        paint(); out.textContent = msg;
      } else {
        const r = PaperLab.inspect(bars,saved[s]);
        out.textContent = "Historical paper signal · " + s + " · " + r.date + "\n" +
          (r.paperEntry ? "Paper entry condition met." : "No paper entry.") + " Trend rule: " + (r.trend ? "pass" : "fail") +
          ". Model scores — up " + pct(100*r.p[2]) + ", flat " + pct(100*r.p[1]) + ", down " + pct(100*r.p[0]) + ".";
      }
    } catch (e) {out.textContent = e.message;}
    finally {for (const id of ["inspect","train","restore","symbol","file"]) el(id).disabled = false;}
  }
  el("inspect").onclick = () => run(false);
  el("train").onclick = () => run(true);
  el("symbol").onchange = () => {el("file").value = ""; el("status").textContent = ""; paint();};
  el("restore").onclick = () => {
    const s = el("symbol").value;
    try {localStorage.removeItem(key(s));} catch {}
    saved[s] = TRAINED[s]; el("status").textContent = "Bundled historical model restored."; paint();
  };
  paint();
})();
