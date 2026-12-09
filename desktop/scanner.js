"use strict";
const BudgetScanner = (() => {
  const lab = typeof module === "undefined" ? PaperLab : require("./engine.js");
  const wallet = typeof module === "undefined" ? PaperWallet : require("./wallet.js");
  const breakout = typeof module === "undefined" ? Breakout : require("./breakout.js");
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const mirror = "https://raw.githubusercontent.com/SandeepMandhan/ekdost-nse-data/";
  const symbolPattern = /^[A-Z0-9&_.-]+$/;
  function isDate(d) {
    if (typeof d !== "string" || !/^\d{4}-\d\d-\d\d$/.test(d)) return false;
    const time = Date.parse(d);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === d;
  }
  function latestDates(index, now) {
    if (!Array.isArray(index?.dates) || !index.dates.every(isDate))
      throw Error("Invalid market session index.");
    const clock = breakout.marketClock(now);
    const days = [...new Set(index.dates)].filter(d =>
      d < clock.date || (d === clock.date && clock.minutes >= 930)).sort().slice(-5);
    if (days.length !== 5) throw Error("Five published sessions are required.");
    return days;
  }
  function csvName(iso) {
    const [y,m,d] = iso.split("-");
    return "sec_bhavdata_full_" + d + m + y + ".csv";
  }
  function readDay(csv, iso) {
    if (!isDate(iso)) throw Error("Invalid session date.");
    const lines = csv.trim().split(/\r?\n/);
    const header = lines.shift().replace(/^\uFEFF/,"").split(",").map(h=>h.trim().toUpperCase());
    const fields = ["SYMBOL","SERIES","DATE1","CLOSE_PRICE","TTL_TRD_QNTY","TURNOVER_LACS"];
    const columns = fields.map(h=>header.indexOf(h));
    if (columns.includes(-1) || new Set(header).size !== header.length) throw Error("Unexpected bhavcopy columns.");
    const [y,m,d] = iso.split("-"), expected = [d,months[Number(m)-1],y].join("-");
    const seen = new Set(), traded = new Map();
    for (const line of lines) {
      const cells = line.split(",");
      if (cells.length !== header.length) throw Error("Incomplete bhavcopy row for " + iso);
      const [symbol,series,date,close,qty,turnover] = columns.map(i=>cells[i].trim());
      if (date !== expected) throw Error("Bhavcopy date mismatch for " + iso);
      if (series !== "EQ") continue;
      if (!symbolPattern.test(symbol) || seen.has(symbol)) throw Error("Invalid or duplicate EQ symbol for " + iso);
      seen.add(symbol);
      const values = [close,qty,turnover].map(Number);
      if (values.every(v=>Number.isFinite(v) && v>0)) traded.set(symbol,{close:values[0],turnover:values[2]});
    }
    return traded;
  }
  function combine(dates, days) {
    if (days.length !== 5 || dates.length !== 5 || !dates.every((d,i)=>isDate(d) && (!i || d>dates[i-1])))
      throw Error("Five ordered sessions are required.");
    const rows = [];
    for (const [symbol,last] of days.at(-1)) {
      if (!days.every(day=>day.has(symbol))) continue;
      const turnover = days.map(day=>day.get(symbol).turnover).sort((a,b)=>a-b)[2];
      rows.push([symbol,last.close,turnover]);
    }
    rows.sort((a,b)=>b[2]-a[2] || a[0].localeCompare(b[0],"en"));
    return {dates,rows};
  }
  function validSnapshot(s) {
    return Array.isArray(s?.dates) && s.dates.length === 5 &&
      s.dates.every((d,i)=>isDate(d) && (!i || d>s.dates[i-1])) &&
      Array.isArray(s.rows) && s.rows.length>=1000 &&
      s.rows.every(r=>Array.isArray(r) && r.length===3 && typeof r[0]==="string" && symbolPattern.test(r[0]) &&
        r.slice(1).every(v=>Number.isFinite(v) && v>0)) && new Set(s.rows.map(r=>r[0])).size===s.rows.length;
  }
  async function refresh(fetcher, now, signal) {
    async function get(file) {
      const res = await fetcher(mirror+"main/bhav/"+file,{credentials:"omit",cache:"no-cache",signal});
      if (!res.ok) throw Error("Market data download failed ("+res.status+").");
      return res;
    }
    const dates = latestDates(await (await get("index.json")).json(),now);
    const days = await Promise.all(dates.map(async date=>readDay(await (await get(csvName(date))).text(),date)));
    const snapshot = combine(dates,days);
    if (!validSnapshot(snapshot)) throw Error("Market report coverage is too small for a full-market scan.");
    return snapshot;
  }
  function screen(snapshot, cash, floor) {
    if (!Number.isFinite(cash) || cash<1 || cash>10000000) throw Error("Starting paper balance must be ₹1 to ₹1 crore.");
    if (!Number.isFinite(floor) || floor<0) throw Error("Choose a valid turnover threshold.");
    const budget = wallet.entryBudget(cash);
    return {budget, rows:snapshot.rows.filter(([,close,turnover])=>turnover>=floor && lab.buyCost(close)<=budget)};
  }
  function trainCandidate(csv, name, symbol, cash, cutoff, now) {
    if (name.toUpperCase() !== symbol+".CSV") throw Error("Choose the daily file named "+symbol+".csv.");
    const bars = lab.parseCSV(csv,symbol);
    breakout.checkDaily(bars);
    const clock = breakout.marketClock(now), last = bars.at(-1).date;
    if (last>cutoff || last>clock.date || (last===clock.date && clock.minutes<930))
      throw Error("Use completed daily candles through the scanner date "+cutoff+".");
    const model = lab.experiment(bars,symbol,null,"Local candidate CSV");
    const series = wallet.scoreSeries(bars,model,model.test.from);
    return wallet.simulate({[symbol]:series},cash);
  }
  return {trainCandidate,mirror,latestDates,csvName,readDay,combine,validSnapshot,refresh,screen};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BudgetScanner;
