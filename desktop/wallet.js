"use strict";
const PaperWallet = (() => {
  const lab = typeof module === "undefined" ? PaperLab : require("./engine.js");
  const entryBudget = cash => cash * 0.20;
  // Rows are aligned by session date. Only the open is used to size yesterday's picks.
  function scoreSeries(bars, model, from, after = false) {
    if (model.timeframe !== "1D" || model.version !== 1 || !model.forest?.length)
      throw Error("A trained daily model is required for each stock.");
    const xx = lab.features(bars);
    const rows = [];
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      if (bar.date < from || (after && bar.date === from)) continue;
      if (bar.date <= model.test.lastTrainingOutcome) throw Error("Replay overlaps the model's training period.");
      if (i < 99) continue;
      let score = null;
      if (lab.trend(xx[i])) {
        const p = lab.probabilities(model.forest, xx[i]);
        if (lab.allowsEntry(p)) score = p[2];
      }
      rows.push({date:bar.date, open:bar.open, close:bar.close, score});
    }
    if (!rows.length) throw Error("No eligible dates for " + model.symbol + ". Include at least 100 daily candles and later dates.");
    return rows;
  }

  function simulate(series, capital) {
    if (!Number.isFinite(capital) || capital < 1 || capital > 10000000) throw Error("Enter a paper balance from ₹1 to ₹1 crore.");
    const names = Object.keys(series).sort();
    if (!names.length || names.some(s => !series[s].length)) throw Error("Missing stock data.");
    const from = names.map(s => series[s][0].date).sort().at(-1);
    const until = names.map(s => series[s].at(-1).date).sort()[0];
    const byStock = Object.fromEntries(names.map(s => [s,series[s].filter(r => r.date >= from && r.date <= until)]));
    const dates = byStock[names[0]].map(r => r.date);
    if (!dates.length || names.some(s => byStock[s].length !== dates.length || byStock[s].some((r,i) => r.date !== dates[i])))
      throw Error("Dates must overlap and every stock must have the same sessions in that range. Check missing candles.");
    let cash = capital, holding = null, ranked = [], peak = capital, worstFall = 0;
    let blocked = 0, buys = 0, equity = capital, minOpen = Infinity;
    const events = [], months = [];
    let monthPeak;
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i], key = date.slice(0, 7);
      const priorEquity = equity, priorBuyCount = buys;
      if (months.at(-1)?.month !== key) {
        months.push({month:key, opening:priorEquity, closing:priorEquity, net:0, sessions:0,
          buys:0, sells:0, noOrder:0, lossDays:0, drawdown:0});
        monthPeak = priorEquity;
      }
      const month = months.at(-1);
      let sold = false;
      for (const s of names) minOpen = Math.min(minOpen, byStock[s][i].open);
      if (!holding && ranked.length) {
        const budget = entryBudget(cash);
        for (const pick of ranked) {
          const open = byStock[pick.symbol][i].open;
          const unit = lab.buyCost(open);
          const qty = Math.floor(budget / unit);
          if (!qty) continue;
          const spent = qty * unit;
          cash -= spent;
          buys++;
          holding = {symbol:pick.symbol, qty, spent, exitIndex:i+lab.HORIZON-1};
          events.push({date, action:"BUY", symbol:pick.symbol, qty, signalDate:dates[i-1], score:pick.score, price:open, cash});
          break;
        }
        if (!holding) {
          blocked++;
          events.push({date, action:"SKIP", symbol:ranked.map(p => p.symbol).join(", "), signalDate:dates[i-1], budget, cash});
        }
      }
      ranked = [];
      if (holding && holding.exitIndex === i) {
        const close = byStock[holding.symbol][i].close;
        const proceeds = holding.qty * lab.sellNet(close);
        cash += proceeds;
        sold = true;
        events.push({date,action:"SELL",symbol:holding.symbol,qty:holding.qty,price:close,net:proceeds-holding.spent,cash});
        holding = null;
      }
      equity = cash + (holding ? holding.qty * byStock[holding.symbol][i].close : 0);
      month.sessions++;
      month.closing = equity;
      month.net = equity - month.opening;
      month.buys += buys - priorBuyCount;
      month.sells += Number(sold);
      month.noOrder += Number(buys === priorBuyCount && !sold);
      month.lossDays += Number(equity < priorEquity);
      monthPeak = Math.max(monthPeak, equity);
      month.drawdown = Math.max(month.drawdown, 100 * (1 - equity / monthPeak));
      peak = Math.max(peak,equity);
      worstFall = Math.max(worstFall, 100*(1-equity/peak));
      if (!holding) {
        ranked = names.map(symbol => ({symbol,score:byStock[symbol][i].score}))
          .filter(p => p.score !== null)
          .sort((a,b) => b.score-a.score || a.symbol.localeCompare(b.symbol));
      }
    }
    return {capital, cash, equity, net:equity-capital, from, until, sessions:dates.length, buys, blocked,
      minOpen, worstFall, events, months, holding, nextCandidates:ranked};
  }
  return {scoreSeries,simulate,entryBudget};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PaperWallet;
