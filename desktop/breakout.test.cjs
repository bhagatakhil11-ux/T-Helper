const {test}=require("node:test");
const assert=require("node:assert/strict");
const lab=require("./engine.js"), bo=require("./breakout.js");
const {readFileSync}=require("node:fs"),{join}=require("node:path"),vm=require("node:vm");
const dates=Array.from({length:32},(_,i)=>new Date(Date.UTC(2025,1,i+1)).toISOString().slice(0,10));
function fixture(){
  return dates.map((date,i)=>{
    const close=i<20 ? 100-i : i===20 ? 92 : 81;
    return {date,close,open:close+0.25,high:close+1,low:close-1,volume:1400};
  });
}
const after=date=>new Date(date+"T10:05:00Z");
const before=date=>new Date(date+"T09:59:59Z");
function revision(rows,changed) {
  const map=new Map(rows.map(r=>[r.date,r]));
  changed.forEach(r=>map.set(r.date,r));
  return [...map.values()];
}

test("channel boundaries use the prior 20 candles, and the signal depends on the close",()=>{
  const b=fixture(), i=20, ch=bo.channel(b,i);
  assert.equal(ch.slope,-1);assert.equal(ch.upper,101);assert.equal(ch.lower,99);assert.equal(ch.level,81);
  assert.equal(ch.signal,true);
  b[i]={...b[i],high:250,close:81};assert.deepEqual(bo.channel(b,i),{...ch,signal:false});
  assert.deepEqual(bo.channel(b.slice(0,21),20),bo.channel(b,20));
});
test("rising channel is ineligible, and five-session expected outcome includes buy and sell costs",()=>{
  const b=fixture().map((v,i)=>({...v,close:100+i,high:101+i,low:99+i}));
  b[20].close=500;assert.equal(bo.channel(b,20).signal,false);
  const candles=fixture(), ch=bo.channel(candles,20);candles[23].close=70;
  const future=candles.slice(21,26),o=bo.outcome(ch,future);
  assert.equal(o.entryDate,candles[21].date);assert.equal(o.exitDate,candles[25].date);
  assert.equal(o.reentered,true);
  assert.equal(o.netPct,100*(lab.sellNet(candles[25].close)/lab.buyCost(candles[21].open)-1));
  assert.equal(bo.outcome(ch,future.slice(0,4)).netPct,null);
});
test("date cutoff never uses later prices or silently reports a pending signal as a loss",()=>{
  const b=fixture(), r=bo.study(b,dates[20],dates[20]);
  assert.equal(r.events.length,1);assert.equal(r.completed,0);assert.equal(r.mean,null);
  assert.equal(r.sample.bars.at(-1).date,dates[20]);assert.equal(r.baseline,null);
  assert.deepEqual(r,bo.study(b.slice(0,21),dates[20],dates[20]));
});
test("forward signal is frozen on its session, and next import settles it exactly once",()=>{
  const b=fixture(), first=b.slice(0,21);
  assert.equal(bo.reconcile([],"DABUR",first,before(dates[20])).changed.length,0);
  const init=bo.reconcile([],"DABUR",first,after(dates[20])).changed;
  assert.equal(init.length,1);assert.equal(init[0].ch.signal,true);
  assert.deepEqual(bo.reconcile(init,"DABUR",first,after(dates[20])).changed,[]);
  const early=bo.reconcile(init,"DABUR",b.slice(0,22),before(dates[21])).changed;assert.equal(early.length,0);
  const p=revision(init,bo.reconcile(init,"DABUR",b.slice(0,22),after(dates[21])).changed);
  assert.equal(p[0].entryDate,dates[21]);assert.equal(p[0].exit,null);
  const final=bo.reconcile(p,"DABUR",b.slice(0,26),after(dates[26]));
  assert.equal(final.added,false);assert.equal(final.changed.length,1);
  const r=final.changed[0];assert.equal(r.exitDate,dates[25]);assert.equal(r.recordedAt,init[0].recordedAt);
  assert.deepEqual(r.ch,init[0].ch);
  assert.equal(r.netPct,bo.study(b,dates[20],dates[25]).events[0].netPct);
  assert.equal(bo.reconcile(revision(p,final.changed),"DABUR",b.slice(0,26),after(dates[26])).changed.length,0);
});
test("revised or missing imported prices do not replace recorded forward observations",()=>{
  const b=fixture();const init=bo.reconcile([],"DABUR",b.slice(0,21),after(dates[20])).changed;
  const status=bo.reconcile(init,"DABUR",b.slice(0,22),after(dates[22])).changed;
  const modified=b.map((r,i)=>i===21?{...r,open:r.open+1}:r);
  const result=bo.reconcile(status,"DABUR",modified.slice(0,26),after(dates[26]));
  assert.deepEqual(result.changed,[]);assert.equal(result.warnings.length,1);
  assert.equal(bo.reconcile(status,"DABUR",b.slice(0,21),after(dates[22])).warnings.length,1);
});
test("old CSV cannot create forward entries, future rows and monthly data are rejected; WAIT is recorded",()=>{
  const b=fixture();
  assert.equal(bo.reconcile([],"DABUR",b.slice(0,21),after(dates[24])).changed.length,0);
  assert.throws(()=>bo.reconcile([],"DABUR",b.slice(0,25),after(dates[20])),/future/);
  const flat=b.map(bar=>({...bar,close:100,high:101,low:99}));
  assert.equal(bo.reconcile([],"DABUR",flat.slice(0,21),after(dates[20])).changed[0].ch.signal,false);
  const monthly=flat.map((bar,i)=>({...bar,date:new Date(Date.UTC(2021,i,1)).toISOString().slice(0,10)}));
  assert.throws(()=>bo.study(monthly),/daily/);
  assert.throws(()=>bo.reconcile([],"DABUR",monthly,new Date("2026-01-01")),/daily/);
});
test("archived report totals and causal chart are reproducible",()=>{
  const archive=vm.runInNewContext(readFileSync(join(__dirname,"breakout-data.js"),"utf8")+";BREAKOUT_STUDIES");
  const reports=Object.values(archive);
  assert.equal(reports.reduce((n,r)=>n+r.completed,0),53);
  assert.equal(reports.reduce((n,r)=>n+r.wins,0),17);
  assert.equal(archive.DABUR.reentered,6);assert.equal(archive.DABUR.wins,2);
  for(const r of reports) {
    const {bars,ch,date}=r.sample;
    const rebuilt=bo.channel(bars,20);assert.equal(rebuilt.level,ch.level);
    assert.equal(bars[20].date,date);assert.equal(rebuilt.signal,true);
  }
});
