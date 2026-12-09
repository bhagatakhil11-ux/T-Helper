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
  const money = n => n.toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});
  let walletDays = WALLET_DATA;
  function showWallet() {
    const result = el("wallet-result"), note = el("wallet-reason"), history = el("wallet-events");
    el("wallet-months").replaceChildren(); history.replaceChildren(); el("wallet-range").textContent = ""; note.textContent = "";
    try {
      const run = PaperWallet.simulate(walletDays,Number(el("wallet-balance").value));
      el("wallet-range").textContent = (walletDays === WALLET_DATA ? "Archived market replay" : "Imported market replay")
        + " · " + run.from + " to " + run.until + " · " + run.sessions + " sessions";
      result.textContent = "Wallet value " + money(run.equity) + " · Net " + money(run.net) + " · Paper buys " + run.buys;
      note.textContent = "Starting limit per entry: " + money(PaperWallet.entryBudget(run.capital)) + " (20% of free cash). Lowest opening price in this watchlist: "
        + money(run.minOpen) + ". Qualified picks were too expensive on " + run.blocked + " sessions. "
        + (run.holding ? "Open holding: " + run.holding.qty + " × " + run.holding.symbol + ", valued at the final close before sale costs. " : "")
        + "Remaining cash: " + money(run.cash) + ".";
      for (const m of run.months) {
        row(el("wallet-months"), [m.month, money(m.opening), money(m.closing), money(m.net),
          m.buys, m.sells, m.noOrder + " / " + m.sessions, m.lossDays, pct(m.drawdown)], -1);
      }
      for (const e of run.events) {
        const detail = e.action === "SKIP" ? "One share exceeded " + money(e.budget) : e.qty + " × " + money(e.price);
        row(history,[e.date,e.action,e.symbol,detail,money(e.cash)],-1);
      }
      if (!run.events.length) row(history,["No fills or budget skips in this window."],-1);
    } catch (e) {result.textContent = e.message;}
  }
  el("wallet-run").onclick = showWallet;
  el("wallet-balance").onchange = showWallet;
  el("wallet-import").onclick = async () => {
    const message = el("wallet-message"), button = el("wallet-import");
    button.disabled = true;
    try {
      const files = Array.from(el("wallet-files").files), symbols = Object.keys(TRAINED);
      const byName = new Map(files.map(f => [f.name.toUpperCase(),f]));
      if (files.length !== symbols.length || symbols.some(s => !byName.has(s+".CSV")))
        throw Error("Select INFY.csv, TCS.csv and SBIN.csv together.");
      const data = {};
      for (const s of symbols) {
        const bars = PaperLab.parseCSV(await byName.get(s+".CSV").text(),s);
        data[s] = PaperWallet.scoreSeries(bars,TRAINED[s],TRAINED[s].test.until,true);
      }
      PaperWallet.simulate(data,Number(el("wallet-balance").value));
      walletDays = data;
      el("wallet-archive").hidden = false;
      showWallet();
      message.textContent = "Imported dates replayed with the fixed historical models.";
    } catch (e) {message.textContent = e.message;}
    finally {button.disabled = false;}
  };
  el("wallet-archive").onclick = () => {
    walletDays = WALLET_DATA; el("wallet-archive").hidden = true; el("wallet-files").value = "";
    el("wallet-message").textContent = ""; showWallet();
  };
  showWallet();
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
