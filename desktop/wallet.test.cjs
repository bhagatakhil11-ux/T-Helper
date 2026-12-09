const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const lab = require("./engine.js");
const wallet = require("./wallet.js");
const loadData = name => fs.readFileSync(path.join(__dirname,name),"utf8");
function stock(open,close,score) {
  return Array.from({length:7},(_,i) => ({date:"2026-01-0"+(i+1), open, close, score:i===0 ? score : null}));
}
test("fixed archived ₹100 wallet scans all three and preserves its cash", () => {
  const data = vm.runInNewContext(loadData("wallet-data.js")+";WALLET_DATA");
  const result = wallet.simulate(data,100);
  assert.equal(result.sessions,249); assert.equal(result.buys,0);
  assert.equal(result.minOpen,690.15); assert.equal(result.blocked,89); assert.equal(result.cash,100);
});
test("rank on closing scores, skip overpriced pick and fill affordable whole shares at next open", () => {
  const result = wallet.simulate({Z:stock(50,60,0.95), A:stock(9,11,0.60)},100);
  assert.deepEqual(result.events.map(e=>e.action),["BUY","SELL"]);
  const [buy,sell] = result.events;
  assert.equal(buy.symbol,"A"); assert.equal(buy.qty,2); assert.equal(buy.date,"2026-01-02");
  assert.equal(sell.date,"2026-01-06"); assert.ok(Math.abs(result.net-2*(lab.sellNet(11)-lab.buyCost(9)))<1e-8);
});
test("single shared budget and alphabetical tie; open position marked at final close", () => {
  const a=stock(9,11,0.65).slice(0,3), b=stock(8,10,0.65).slice(0,3);
  const result=wallet.simulate({Z:b,A:a},100);
  assert.equal(result.buys,1); assert.equal(result.holding.symbol,"A"); assert.equal(result.equity,result.cash+22);
  assert.equal(wallet.simulate({A:stock(20,20,0.6)},100).buys,0); // costs exceed ₹20
});
test("missing sessions and invalid budgets are rejected", () => {
  const a=stock(9,11,0.65);
  assert.throws(()=>wallet.simulate({A:a,B:a.filter((_,i)=>i!==3)},100),/sessions/);
  for(const n of [0,-5,Infinity,NaN]) assert.throws(()=>wallet.simulate({A:a},n),/balance/);
});
test("later-data replay excludes held-out end date and warms up causally", () => {
  const bars = Array.from({length:125},(_,i) => ({
    date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
    open:100+i,close:100+i,high:101+i,low:99+i,volume:1000}));
  const model={symbol:"TEST",version:1,timeframe:"1D",test:{lastTrainingOutcome:bars[30].date},forest:[{counts:[0,0,30]}]};
  const series = wallet.scoreSeries(bars,model,bars[105].date,true);
  assert.equal(series[0].date,bars[106].date);
  assert.deepEqual(series.slice(0,3),wallet.scoreSeries(bars.slice(0,109),model,bars[105].date,true));
});
test("monthly totals include zero-fill months, all sessions and open positions across month end",()=>{
  const bars=stock(9,10,0.8).map((r,i)=>({...r,date:["2026-01-29","2026-01-30","2026-02-02",
    "2026-02-03","2026-02-04","2026-02-05","2026-03-02"][i],close:[10,12,10,8,9,10,10][i]}));
  const run=wallet.simulate({A:bars},100), [jan,feb,mar]=run.months;
  assert.equal(jan.opening,100); assert.equal(feb.opening,jan.closing); assert.equal(mar.opening,feb.closing);
  assert.ok(Math.abs(jan.net-(2*12-2*lab.buyCost(9)))<1e-9);
  assert.ok(Math.abs(feb.net-(2*lab.sellNet(10)-24))<1e-9);
  assert.deepEqual(run.months.map(m=>[m.buys,m.sells,m.noOrder,m.lossDays]),[[1,0,1,0],[0,1,3,2],[0,0,1,0]]);
  assert.ok(Math.abs(feb.drawdown-800/jan.closing)<1e-8);
  assert.equal(run.months.reduce((sum,m)=>sum+m.sessions,0),run.sessions);
  assert.equal(run.months.reduce((sum,m)=>sum+m.net,0),run.net);
});
