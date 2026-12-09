/* Desktop implementation of T-Helper's eight candle features and three-class forest. */
"use strict";
const PaperLab = (() => {
  const HORIZON = 5, FEE = 0.001, SLIP = 0.0005, CAPITAL = 100000;
  const FEATURES = ["5-day return", "10-day return", "RSI", "MACD histogram",
    "Bollinger %B", "ATR / close", "Relative volume", "EMA spread"];
  const CLASSES = ["down", "flat", "up"];
  const average = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const fmtDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s)
    && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

  function parseCSV(text, symbol) {
    const lines = text.trim().replace(/^\uFEFF/, "").split(/\r?\n/);
    const cols = lines.shift().toLowerCase().split(",").map(s => s.trim());
    const time = cols.includes("timestamp") ? "timestamp" : "date";
    for (const key of [time, "open", "high", "low", "close", "volume"]) {
      if (!cols.includes(key)) throw Error("Missing CSV column: " + key);
    }
    if (new Set(cols).size !== cols.length) throw Error("Duplicate CSV header.");
    let previous = "";
    return lines.map((line, index) => {
      const values = line.split(",").map(s => s.trim());
      const row = Object.fromEntries(cols.map((key, i) => [key, values[i]]));
      const date = String(row[time]).slice(0, 10);
      const fail = why => { throw Error("CSV row " + (index + 2) + ": " + why); };
      if (values.length !== cols.length) fail("column count changed");
      if (!fmtDate(date) || !/^\d{4}-\d{2}-\d{2}(?:[ T]00:00:00(?:\.0+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(row[time]))
        fail("use one daily candle per date, date or midnight timestamp");
      if (date <= previous) fail("dates must be unique and oldest first");
      if (row.symbol !== undefined && row.symbol.toUpperCase() !== symbol) fail("symbol does not match " + symbol);
      previous = date;
      const bar = {date};
      for (const key of ["open", "high", "low", "close", "volume"]) {
        bar[key] = Number(row[key]);
        if (row[key] === "" || !Number.isFinite(bar[key]) || (key === "volume" ? bar[key] < 0 : bar[key] <= 0))
          fail("invalid " + key);
      }
      if (bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)) fail("inconsistent high/low");
      return bar;
    });
  }

  function ema(values, period) {
    const out = Array(values.length).fill(0);
    if (values.length < period) return out;
    out[period - 1] = average(values.slice(0, period));
    for (let i = period; i < values.length; i++)
      out[i] = out[i-1] + 2 / (period + 1) * (values[i] - out[i-1]);
    return out;
  }

  function features(bars) {
    const closes = bars.map(b => b.close), fast = ema(closes, 9), slow = ema(closes, 21);
    const e12 = ema(closes, 12), e26 = ema(closes, 26);
    const macd = closes.slice(25).map((_, i) => e12[i+25] - e26[i+25]);
    const signal = ema(macd, 9);
    let gain = 0, loss = 0, atr = 0;
    return bars.map((b, i) => {
      if (i === 0) return null;
      const change = b.close - closes[i-1];
      const tr = Math.max(b.high - b.low, Math.abs(b.high - closes[i-1]), Math.abs(b.low - closes[i-1]));
      const fade = i <= 14 ? 1 : 13/14;
      gain = gain * fade + Math.max(change, 0) / 14;
      loss = loss * fade + Math.max(-change, 0) / 14;
      atr = atr * fade + tr / 14;
      if (i < 33) return null;
      const window = bars.slice(i-19, i+1);
      const mean = average(window.map(x => x.close));
      const sd = Math.sqrt(average(window.map(x => (x.close - mean) ** 2)));
      const volume = average(window.map(x => x.volume));
      const rsi = gain + loss ? (gain - loss) / (gain + loss) : 0;
      return [b.close / closes[i-5] - 1, b.close / closes[i-10] - 1, rsi,
        (macd[i-25] - signal[i-25]) / b.close, sd ? 0.5 + (b.close-mean)/(4*sd) : 0.5,
        atr / b.close, volume ? Math.max(0.2, Math.min(5, b.volume / volume)) : 1,
        (fast[i] - slow[i]) / b.close];
    });
  }

  const buyCost = open => open * (1 + SLIP) * (1 + FEE);
  const sellNet = close => close * (1 - SLIP) * (1 - FEE);
  function samples(bars, xx, end) {
    const rows = [];
    for (let i = 33; i + HORIZON < end; i++) {
      const buy = bars[i+1].open, sell = bars[i+HORIZON].close;
      const up = sellNet(sell) / buyCost(buy) - 1;
      const down = sellNet(buy) / buyCost(sell) - 1;
      rows.push({x: xx[i], y: up > 0.002 ? 2 : down > 0.002 ? 0 : 1, i});
    }
    return rows;
  }

  function randomGenerator(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function fit(rows) {
    const random = randomGenerator(421), pick = n => Math.floor(random() * n);
    const counts = set => set.reduce((v, r) => { v[r.y]++; return v; }, [0,0,0]);
    function grow(set, depth) {
      const total = counts(set);
      if (depth >= 5 || set.length < 40 || total.includes(set.length)) return {counts: total};
      let best = null;
      const dims = FEATURES.map((_, i) => i);
      const impurity = (c, n) => n - c.reduce((s, v) => s + v*v, 0) / n;
      let bestLoss = impurity(total, set.length);
      for (let j = 0; j < 3; j++) {
        const f = dims.splice(pick(dims.length), 1)[0];
        const order = [...set].sort((a, b) => a.x[f] - b.x[f]);
        const left = [0,0,0], right = [...total];
        for (let k = 1; k < order.length; k++) {
          const prev = order[k-1], next = order[k];
          left[prev.y]++; right[prev.y]--;
          if (k < 20 || order.length-k < 20 || prev.x[f] === next.x[f]) continue;
          const loss = impurity(left,k) + impurity(right,order.length-k);
          if (loss < bestLoss - 1e-10) {
            bestLoss = loss;
            best = {f, cut: (prev.x[f] + next.x[f]) / 2};
          }
        }
      }
      if (!best) return {counts: total};
      const lower = [], upper = [];
      for (const r of set) (r.x[best.f] <= best.cut ? lower : upper).push(r);
      return {...best, left: grow(lower,depth+1), right: grow(upper,depth+1)};
    }
    return Array.from({length: 35}, () => grow(rows.map(() => rows[pick(rows.length)]), 0));
  }

  function probabilities(forest, x) {
    const sum = [0,0,0];
    for (let node of forest) {
      while (!node.counts) node = x[node.f] <= node.cut ? node.left : node.right;
      const n = node.counts.reduce((a,b) => a+b, 3);
      node.counts.forEach((c, i) => { sum[i] += (c + 1) / n; });
    }
    return sum.map(p => p / forest.length);
  }
  const trend = x => x[7] > 0 && x[0] > 0;
  const allowsEntry = p => p[2] >= 0.5;
  function replay(bars, xx, forest, start, end, withAI) {
    let cash = CAPITAL, peak = CAPITAL, drawdown = 0, position = null, pending = null;
    const trades = [];
    for (let i = start; i < end; i++) {
      const b = bars[i];
      if (pending) {
        const perShare = buyCost(b.open);
        const shares = Math.floor(cash * 0.2 / perShare);
        if (shares) {
          const spent = shares * perShare;
          cash -= spent;
          position = {...pending, shares, spent, entryDate: b.date};
        }
        pending = null;
      }
      if (position && i === position.exit) {
        const proceeds = position.shares * sellNet(b.close);
        cash += proceeds;
        trades.push({signalDate: position.signalDate, entryDate: position.entryDate, exitDate: b.date,
          pnl: proceeds - position.spent, shares: position.shares, pUp: position.pUp});
        position = null;
      }
      const equity = cash + (position ? position.shares * b.close : 0);
      peak = Math.max(peak, equity);
      drawdown = Math.max(drawdown, 1-equity/peak);
      if (!position && i+HORIZON < end && trend(xx[i])) {
        const p = withAI ? probabilities(forest, xx[i]) : null;
        if (!withAI || allowsEntry(p)) pending = {exit: i+HORIZON, signalDate: b.date, pUp: p ? p[2] : null};
      }
    }
    return {net: cash - CAPITAL, returnPct: (cash/CAPITAL - 1)*100, drawdownPct: drawdown*100,
      trades, wins: trades.filter(t => t.pnl > 0).length};
  }

  function experiment(bars, symbol, hash, source) {
    if (bars.length < 500) throw Error("Please supply at least 500 daily candles for training.");
    const xx = features(bars), n = bars.length;
    const val = Math.floor(n*0.60), test = Math.floor(n*0.80);
    function evaluate(start, end) {
      const rows = samples(bars, xx, start);
      const forest = fit(rows);
      const counts = [0,0,0];
      let correct = 0, majorityCorrect = 0;
      const trainCounts = rows.reduce((c,r) => {c[r.y]++; return c;}, [0,0,0]);
      const majority = trainCounts.indexOf(Math.max(...trainCounts));
      for (const row of samples(bars, xx, end)) {
        if (row.i < start) continue;
        const p = probabilities(forest,row.x);
        counts[row.y]++;
        if (p.indexOf(Math.max(...p)) === row.y) correct++;
        if (majority === row.y) majorityCorrect++;
      }
      const scored = counts.reduce((a,b) => a+b);
      const result = {from: bars[start].date, until: bars[end-1].date, trainRows: rows.length,
        lastTrainingSignal: bars[rows[rows.length-1].i].date, lastTrainingOutcome: bars[start-1].date,
        scored, accuracy: correct/scored, majorityAccuracy: majorityCorrect/scored,
        rules: replay(bars,xx,forest,start,end,false), ai: replay(bars,xx,forest,start,end,true)};
      return {forest, result};
    }
    const validation = evaluate(val, test).result;
    const {forest, result} = evaluate(test, n);
    return {version: 1, symbol, timeframe: "1D", sha256: hash, source, bars: n, first: bars[0].date,
      last: bars[n-1].date, validation, test: result, forest};
  }

  function inspect(bars, model) {
    if (model.version !== 1 || model.timeframe !== "1D") throw Error("Unsupported model.");
    if (bars.length < 100) throw Error("Import at least 100 daily candles to warm up the indicators.");
    const last = bars[bars.length-1], x = features(bars).at(-1);
    if (last.date <= model.test.lastTrainingOutcome) throw Error("The latest candle must be after the training period.");
    const p = probabilities(model.forest,x);
    return {date: last.date, p, trend: trend(x), paperEntry: trend(x) && allowsEntry(p)};
  }
  return {HORIZON, buyCost, sellNet, trend, allowsEntry, FEATURES, CLASSES, parseCSV, features, fit, probabilities, samples, replay, experiment, inspect};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PaperLab;
