const {test} = require("node:test"), assert = require("node:assert/strict");
const s = require("./scanner.js");
const dates = ["2026-12-03","2026-12-04","2026-12-07","2026-12-08","2026-12-09"];
const header = "SYMBOL, SERIES, DATE1, CLOSE_PRICE, TTL_TRD_QNTY, TURNOVER_LACS";
const report = (day,rows) => header+"\n"+rows.map(([sym,series,price,qty,turn])=>
  [sym,series,day.slice(-2)+"-Dec-2026",price,qty,turn].join(", ")).join("\n");
test("index uses completed IST dates, including holidays, duplicate dates and pre-close",()=>{
  const index={dates:[...dates,"2026-12-10","2026-12-10","2026-12-30"].reverse()};
  assert.deepEqual(s.latestDates(index,new Date("2026-12-10T09:59Z")),dates);
  assert.deepEqual(s.latestDates(index,new Date("2026-12-10T10:00Z")),[...dates.slice(1),"2026-12-10"]);
  assert.throws(()=>s.latestDates({dates:["2026-02-31"]},new Date()),/Invalid/);
});
test("five-session median and whole-unit costs gate EQ symbols; no future prices used",()=>{
  const days=dates.map((d,i)=>s.readDay(report(d,[["FITS","EQ",19.96,100,[900,100,105,102,98][i]],
    ["TOOHIGH","EQ",20,100,900],["ABSENT","EQ",6,i===1?0:9,999],["OTHER","BE",9,100,999],
    ["ILLQ","EQ",2,100,99]]),d));
  const snapshot=s.combine(dates,days), {budget,rows}=s.screen(snapshot,100,100);
  assert.equal(budget,20); assert.deepEqual(rows,[["FITS",19.96,102]]);
  assert.throws(()=>s.screen(snapshot,0,0),/balance/);
});
test("invalid reports and small refreshes fail before a snapshot is returned",async()=>{
  const rows=[["A","EQ",1,1,10]];
  assert.throws(()=>s.readDay(report(dates[0],rows),dates[1]),/mismatch/);
  assert.throws(()=>s.readDay(report(dates[0],[...rows,...rows]),dates[0]),/duplicate/);
  const small = async url=>({ok:true,json:async()=>({dates}),text:async()=>report(dates.find(d=>url.endsWith(s.csvName(d))),rows)});
  await assert.rejects(s.refresh(small,new Date("2026-12-10")),/coverage/);
});
test("candidate training checks the selected ticker, daily cadence and historical cutoff",()=>{
  const csv = "date,open,high,low,close,volume\n"+Array.from({length:500},(_,i)=>
    new Date(Date.UTC(2022,0,1+i)).toISOString().slice(0,10)+",10,11,9,10,800").join("\n");
  const now=new Date("2026-12-10T04:00Z");
  assert.throws(()=>s.trainCandidate(csv,"B.csv","A",100,dates[4],now),/A.csv/);
  assert.throws(()=>s.trainCandidate(csv,"A.csv","A",100,"2022-04-04",now),/completed/);
  const r=s.trainCandidate(csv,"a.csv","A",100,dates[4],now);
  assert.equal(r.sessions,100); assert.equal(r.net,0); assert.equal(r.from,csv.split("\n")[401].slice(0,10));
});
