"use strict";
(() => {
  const el = id=>document.getElementById(id);
  const money = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
  const lakh = new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
  const cacheKey = "t-helper:bhavcopy:v1", autoKey = "t-helper:bhavcopy:auto";
  let snapshot = SCANNER_ARCHIVE, origin = "Bundled archive", timer, busy = false;
  try {
    const local = JSON.parse(localStorage.getItem(cacheKey));
    if (BudgetScanner.validSnapshot(local) && local.dates.at(-1)>=snapshot.dates.at(-1)) {
      snapshot = local;
      origin = "Saved closing prices";
    }
    el("scan-auto").checked = localStorage.getItem(autoKey)==="yes";
  } catch { /* The bundled snapshot also works without browser storage. */ }

  function render() {
    const body = el("scan-rows"), summary = el("scan-summary");
    body.replaceChildren();
    const select = el("scan-symbol"), previous = select.value;
    select.replaceChildren();
    invalidateTraining();
    el("scan-train").disabled = true;
    el("scan-date").textContent = origin+" · End-of-day close "+snapshot.dates.at(-1)+
      " · 5 published sessions from "+snapshot.dates[0];
    try {
      const {budget,rows} = BudgetScanner.screen(snapshot,Number(el("wallet-balance").value),Number(el("scan-floor").value));
      summary.textContent = money.format(budget)+" per entry · "+rows.length+" of "+snapshot.rows.length+
        " symbols pass. "+(rows.length ? "Showing "+Math.min(20,rows.length)+" by median turnover." : "Koi match nahi mila.");
      for (const [symbol] of rows) {
        const option = document.createElement("option");
        option.value = symbol;
        option.textContent = symbol;
        select.append(option);
      }
      if (rows.some(([symbol])=>symbol===previous)) select.value = previous;
      if (select.value!==previous) el("scan-file").value = "";
      el("scan-train").disabled = !rows.length;
      for (const [symbol,close,median] of rows.slice(0,20)) {
        const tr = document.createElement("tr");
        for (const value of [symbol,money.format(close),money.format(PaperLab.buyCost(close)),lakh.format(median)]) {
          const td = document.createElement("td");
          td.textContent = value;
          tr.append(td);
        }
        body.append(tr);
      }
    } catch (e) {summary.textContent=e.message;}
  }
  async function update() {
    if (busy) return;
    busy = true;
    const status = el("scan-status"), button = el("scan-refresh");
    button.disabled = true;
    status.textContent = "Checking the latest five published sessions…";
    let timeout;
    try {
      const controller = new AbortController();
      timeout = setTimeout(()=>controller.abort(),30000);
      const next = await BudgetScanner.refresh(fetch,new Date(),controller.signal);
      if (next.dates.at(-1)<snapshot.dates.at(-1)) throw Error("The mirror returned an older report.");
      snapshot = next;
      origin = "Downloaded closing prices";
      render();
      try {
        localStorage.setItem(cacheKey,JSON.stringify(next));
        status.textContent = "Latest available close checked. Snapshot saved for offline use.";
      } catch {status.textContent = "Updated for this session. Browser storage unavailable.";}
    } catch (e) {
      status.textContent = "Update unavailable. Showing closing prices from "+snapshot.dates.at(-1)+". "+e.message;
    } finally {
      clearTimeout(timeout);
      busy = false;
      button.disabled = false;
    }
  }
  function schedule() {
    if (timer) clearInterval(timer);
    if (el("scan-auto").checked) {
      update();
      timer = setInterval(update,60*60*1000);
    }
  }
  const trainingOut = el("scan-training");
  let trainingRequest = 0;
  function invalidateTraining() {
    trainingRequest++;
    trainingOut.textContent = "";
  }
  el("scan-file").onchange = invalidateTraining;
  el("scan-symbol").onchange = () => {invalidateTraining(); el("scan-file").value="";};
  el("scan-train").onclick = async () => {
    const file = el("scan-file").files[0], symbol = el("scan-symbol").value;
    if (!file) {trainingOut.textContent="Choose "+symbol+".csv first."; return;}
    const ticket = ++trainingRequest, cash = Number(el("wallet-balance").value), cutoff = snapshot.dates.at(-1);
    trainingOut.textContent = "Training on this laptop…";
    try {
      await new Promise(resolve=>setTimeout(resolve,30));
      const csv = await file.text();
      if (trainingRequest!==ticket) return;
      const r = BudgetScanner.trainCandidate(csv,file.name,symbol,cash,cutoff,new Date());
      trainingOut.textContent = symbol+" · Historical paper test "+r.from+" to "+r.until+" ("+r.sessions+" sessions)"+
        " · Starting "+money.format(cash)+" · Final value "+money.format(r.equity)+" · Net "+money.format(r.net)+
        " · Buys "+r.buys+" · Worst fall "+r.worstFall.toFixed(2)+"%";
    } catch (e) {if (trainingRequest===ticket) trainingOut.textContent=e.message;}
  };
  el("scan-refresh").onclick = update;
  el("scan-floor").onchange = render;
  el("wallet-balance").addEventListener("input",render);
  el("scan-auto").onchange = () => {
    try {localStorage.setItem(autoKey,el("scan-auto").checked ? "yes" : "no");} catch {}
    schedule();
  };
  render();
  schedule();
})();
