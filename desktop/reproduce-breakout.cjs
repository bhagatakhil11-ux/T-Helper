"use strict";
const fs=require("node:fs/promises"), path=require("node:path"), crypto=require("node:crypto");
const lab=require("./engine.js"), breakout=require("./breakout.js");
const base="https://raw.githubusercontent.com/";
const old=base+"Kaldhen-Lepcha/Historical-Data/613ff4cc5744a401480af04e7dfd102de78aaf8b/Assignment-2/";
const dabur=base+"Dharmik-Solanki-G/Indian-Stock-Market-Screener/133e69d4778b6b03df9143af909514048937e7e5/ohlcv_cache/DABUR.csv";
const inputs={
  DABUR:[dabur,"71b7ffaee64c5c9210fa36ca06c3b784a4dbe72bbb4e7e58bb5d04755bffe3a1"],
  INFY:[old+"INFY_2020-10-01_to_2025-09-30.csv","4d1803624ccecb24ac9aa71118ba19cc778a800491bad5d283f642b58923e1f5"],
  TCS:[old+"TCS_2020-10-01_to_2025-09-30.csv","e53951024b023d60a990e3436cc4fbab383c08990b7be8c9ac1e12bd9f4cd665"],
  SBIN:[old+"SBIN_2020-10-01_to_2025-09-30.csv","efd0c595f3865f5fd8d659bc737d5f51fe25a04aa6f030b0aa5708442c9c0bc6"]
};
async function main(){
  const archive={};
  for(const [symbol,[url,sha256]] of Object.entries(inputs)){
    let bytes;
    if(process.argv[2]) bytes=await fs.readFile(path.join(process.argv[2],symbol+".csv"));
    else {const resp=await fetch(url); if(!resp.ok)throw Error(symbol+" HTTP "+resp.status); bytes=Buffer.from(await resp.arrayBuffer());}
    if(crypto.createHash("sha256").update(bytes).digest("hex")!==sha256)throw Error("Snapshot mismatch for "+symbol);
    const bars=lab.parseCSV(bytes.toString("utf8"),symbol);
    archive[symbol]={...breakout.study(bars,"2024-10-01","2025-09-30"),url,sha256};
  }
  const target=path.join(__dirname,"breakout-data.js");
  await fs.writeFile(target+".tmp","const BREAKOUT_STUDIES = "+JSON.stringify(archive)+";\n");
  await fs.rename(target+".tmp",target);
  for(const [s,r] of Object.entries(archive))console.log(s,{signals:r.events.length,closed:r.completed,wins:r.wins,mean:r.mean,baseline:r.baseline,reentered:r.reentered});
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
