"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const lab = require("./engine.js");

const wallet = require("./wallet.js");

const revision = "613ff4cc5744a401480af04e7dfd102de78aaf8b";
const hashes = {
  INFY: "4d1803624ccecb24ac9aa71118ba19cc778a800491bad5d283f642b58923e1f5",
  TCS: "e53951024b023d60a990e3436cc4fbab383c08990b7be8c9ac1e12bd9f4cd665",
  SBIN: "efd0c595f3865f5fd8d659bc737d5f51fe25a04aa6f030b0aa5708442c9c0bc6"
};
async function main() {
  const results = {}, walletData = {};
  for (const [symbol, expected] of Object.entries(hashes)) {
    const file = "Assignment-2/" + symbol + "_2020-10-01_to_2025-09-30.csv";
    const source = "https://github.com/Kaldhen-Lepcha/Historical-Data/blob/" + revision + "/" + file;
    let bytes;
    if (process.argv[2]) {
      bytes = await fs.readFile(path.join(process.argv[2],symbol + ".csv"));
    } else {
      const response = await fetch("https://raw.githubusercontent.com/Kaldhen-Lepcha/Historical-Data/" + revision + "/" + file);
      if (!response.ok) throw Error(symbol + " download failed: HTTP " + response.status);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    if (hash !== expected) throw Error("Source hash mismatch: " + symbol);
    const bars = lab.parseCSV(bytes.toString("utf8"),symbol);
    const result = lab.experiment(bars,symbol,hash,source);
    results[symbol] = result;
    walletData[symbol] = wallet.scoreSeries(bars, result, result.test.from);
    console.log(symbol, result.test.from, result.test.until, result.test.trainRows,
      [result.test.rules,result.test.ai].map(s => ({net:s.net,trades:s.trades.length,dd:s.drawdownPct})));
  }
  const target = path.join(__dirname, "trained.js");
  await fs.writeFile(target + ".tmp", "const TRAINED = " + JSON.stringify(results) + ";\n");
  await fs.rename(target + ".tmp", target);
  const archive = path.join(__dirname,"wallet-data.js");
  await fs.writeFile(archive + ".tmp", "const WALLET_DATA = " + JSON.stringify(walletData) + ";\n");
  await fs.rename(archive + ".tmp", archive);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
