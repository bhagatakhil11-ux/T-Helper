const {test} = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./engine");
const bars = Array.from({length:550}, (_,i) => {
  const price = 100 + i/20 + Math.sin(i/7)*5;
  return {open:price,close:price+0.5,low:price-1,high:price+1,volume:1000+i,
    date:new Date(Date.UTC(2015,0,i+1)).toISOString().slice(0,10)};
});
const xx = lab.features(bars);

test("feature prefixes are identical with future bars removed", () => {
  assert.deepEqual(lab.features(bars.slice(0,501)).at(-1), xx[500]);
  assert.ok(xx[33].every(Number.isFinite));
});
test("training labels end strictly before the first evaluation bar", () => {
  const m = lab.samples(bars,xx,300);
  assert.equal(m.at(-1).i+5,299);
  const changed = bars.map((b,i)=>i>=300 ? {...b,close:999} : b);
  assert.deepEqual(lab.samples(changed,lab.features(changed),300),m);
});
test("held-out price changes cannot modify the fitted forest", () => {
  const changed = bars.map((b,i) => i<440 ? b : {...b,close:b.close*0.97});
  const original = lab.experiment(bars,"TEST","fixture","TEST FIXTURE");
  const altered = lab.experiment(changed,"TEST","fixture2","TEST FIXTURE");
  assert.deepEqual(original.forest,altered.forest);
  assert.deepEqual(original.validation,altered.validation);
  assert.equal(original.test.lastTrainingOutcome,bars[439].date);
});
test("next-open entry, fifth-close exit, integer sizing, costs and no overlap", () => {
  const sample = bars.slice(0,12).map(b => ({...b,open:100,close:100}));
  sample[1].open = 110;
  const rows = sample.map(() => [1,0,0,0,0,0,0,1]);
  const forest = [{counts:[0,0,100]}];
  const r = lab.replay(sample,rows,forest,0,12,true);
  assert.equal(r.trades.length,2);
  const t = r.trades[0];
  assert.equal(t.signalDate,sample[0].date);
  assert.equal(t.entryDate,sample[1].date);
  assert.equal(t.exitDate,sample[5].date);
  const shares = Math.floor(20000/(110*1.0005*1.001));
  assert.equal(t.shares,shares);
  assert.ok(Math.abs(t.pnl-shares*(100*0.9995*0.999-110*1.0005*1.001))<1e-8);
  assert.ok(r.trades[1].entryDate>t.exitDate);
  assert.ok(r.drawdownPct>0);
  assert.equal(lab.replay(sample,rows,[{counts:[100,0,0]}],0,12,true).trades.length,0);
});
test("CSV rejects intraday, duplicate dates, symbol mismatch and malformed candles", () => {
  const head = "date,open,high,low,close,volume,symbol\n";
  const good = "2025-01-02,100,101,99,100,200,TCS";
  assert.equal(lab.parseCSV(head+good,"TCS").length,1);
  for(const bad of [good+"\n"+good,good.replace("2025-01-02","2025-02-30"),
    good.replace("2025-01-02","2025-01-02 09:15:00"),good.replace("99","105"),good.replace("TCS","INFY")])
    assert.throws(()=>lab.parseCSV(head+bad,"TCS"));
});
