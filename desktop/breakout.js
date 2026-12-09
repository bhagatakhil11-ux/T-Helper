"use strict";
const Breakout = (() => {
  const lab = typeof module === "undefined" ? PaperLab : require("./engine.js");
  const windowSize = 20, horizon = lab.HORIZON, version = "daily-channel-v1";

  // Fit the prior closes. Shift parallel boundaries to clear all prior highs/lows.
  function channel(bars, i) {
    if (i < windowSize || i >= bars.length) throw Error("Need 20 earlier sessions and a signal candle.");
    const start = i - windowSize, mid = (windowSize-1)/2;
    let mean = 0, cov = 0, variance = 0;
    for (let k=0; k<windowSize; k++) mean += bars[start+k].close / windowSize;
    for (let k=0; k<windowSize; k++) {
      cov += (k-mid)*(bars[start+k].close-mean);
      variance += (k-mid)**2;
    }
    const slope = cov/variance;
    let upper = -Infinity, lower = Infinity;
    for (let k=0; k<windowSize; k++) {
      const b = bars[start+k];
      upper = Math.max(upper,b.high-slope*k);
      lower = Math.min(lower,b.low-slope*k);
    }
    const level = upper+slope*windowSize;
    return {upper,lower,slope,level,signal:slope < -mean*1e-10 && bars[i].close > level};
  }

  // Both the backtest and the prospective diary use these exact prices and costs.
  function outcome(ch, future) {
    const first = future[0], last = future[horizon-1];
    const reentered = future.slice(0,horizon).some((b,k)=>b.close <= ch.level+ch.slope*(k+1));
    return {entryDate:first?.date ?? null, entry:first?.open ?? null, exitDate:last?.date ?? null,
      exit:last?.close ?? null, reentered,
      netPct:last ? 100*(lab.sellNet(last.close)/lab.buyCost(first.open)-1) : null};
  }

  function checkDaily(bars) {
    if (bars.length < windowSize+1) throw Error("Include at least 21 daily candles.");
    const gaps=bars.slice(1).map((bar,i)=>(Date.parse(bar.date)-Date.parse(bars[i].date))/86400000);
    gaps.sort((a,b)=>a-b);
    if (gaps[Math.floor(gaps.length/2)]>4) throw Error("Use daily candles, one row per trading session.");
  }

  function study(bars, from = "", until = "") {
    const observed = bars.filter(b=>!until || b.date<=until);
    checkDaily(observed);
    const events = [];
    let sample=null, evaluated=0, baselineSum=0, baselineCount=0, firstDate=null;
    for (let i=windowSize; i<observed.length; i++) {
      const b=observed[i];
      if (b.date<from) continue;
      if (!firstDate) firstDate=b.date;
      evaluated++;
      const ch=channel(observed,i);
      const future=observed.slice(i+1,i+1+horizon);
      const o=outcome(ch,future);
      if (o.netPct!==null) {baselineSum+=o.netPct; baselineCount++;}
      if (ch.signal) {
        events.push({date:b.date, close:b.close, level:ch.level, ...o});
        if (o.netPct!==null || !sample) {
          sample={bars:observed.slice(i-windowSize,i+1+horizon).map(({date,open,high,low,close})=>({date,open,high,low,close})),ch,date:b.date};
        }
      }
    }
    if (!evaluated) throw Error("No dates with 20 earlier sessions in the selected period.");
    const completed=events.filter(e=>e.netPct!==null);
    return {from:firstDate,until:observed.at(-1).date,evaluated,events,sample,
      completed:completed.length,wins:completed.filter(e=>e.netPct>0).length,
      reentered:completed.filter(e=>e.reentered).length,
      mean:completed.length ? completed.reduce((sum,e)=>sum+e.netPct,0)/completed.length : null,
      baseline:baselineCount ? baselineSum/baselineCount : null, baselineCount};
  }

  function marketClock(instant) {
    const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",
      year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
      .formatToParts(instant).map(p=>[p.type,p.value]));
    return {date:[parts.year,parts.month,parts.day].join("-"),minutes:Number(parts.hour)*60+Number(parts.minute)};
  }
  const stamp = b=>[b.date,b.open,b.high,b.low,b.close,b.volume].join("|");

  // Re-imports can append newly observed sessions, but never replace a recorded signal or price.
  function reconcile(records, symbol, bars, instant) {
    checkDaily(bars);
    const clock=marketClock(instant), latest=bars.at(-1);
    if (latest.date>clock.date) throw Error("CSV contains a future date.");
    const completed=bars.filter(b=>b.date<clock.date || clock.minutes>=15*60+30);
    const dayIndex=new Map(completed.map((b,i)=>[b.date,i]));
    const changed=[], warnings=[];
    for (const r of records) {
      if (r.symbol!==symbol || r.version!==version || !r.ch.signal || r.seen.length>=horizon) continue;
      const i=dayIndex.get(r.date);
      if (i===undefined) {warnings.push(r.date+" missing from update"); continue;}
      const next=completed.slice(i+1,i+1+horizon), seen=next.map(stamp);
      if (r.anchor!==stamp(completed[i]) || r.seen.some((v,k)=>v!==seen[k])) {
        warnings.push(r.date+" changed or shortened history; saved prices retained"); continue;
      }
      if (seen.length>r.seen.length) changed.push({...r,seen,...outcome(r.ch,next)});
    }
    const todayComplete=latest.date===clock.date && clock.minutes>=15*60+30;
    let added=false;
    if (todayComplete && !records.some(r=>r.symbol===symbol && r.date===latest.date && r.version===version)) {
      const ch=channel(bars,bars.length-1);
      changed.push({version,symbol,date:latest.date,recordedAt:instant.toISOString(),anchor:stamp(latest),
        close:latest.close,ch,seen:[],...outcome(ch,[])});
      added=true;
    }
    return {changed,added,warnings,todayComplete};
  }
  return {windowSize,horizon,version,checkDaily,channel,outcome,study,marketClock,reconcile};
})();
if (typeof module!=="undefined" && module.exports) module.exports=Breakout;
