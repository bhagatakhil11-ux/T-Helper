// Rebuild the offline snapshot from five pinned NSE end-of-day mirror files.
const fs = require("node:fs/promises"), path = require("node:path"), crypto = require("node:crypto");
const scanner = require("./scanner.js");
const revision = "15680d29e1be59da3e918cdb77b201dfc2e7eebe";
const inputs = {
  "2026-12-03":"44151acd51917bcff15f39286f2c070fae901ef2",
  "2026-12-04":"3776804d8aa23d2c22ce2e6ae919d0a91cae722f",
  "2026-12-07":"07a97d0e33a5e457da3ef5ade4382149a5282dfd",
  "2026-12-08":"c57df7259401e51d35f20d66f3276678b1b7ede8",
  "2026-12-09":"9aa4881b1667bcc89857e806ff1bd960c376a0d0"
};
async function main() {
  const dates = Object.keys(inputs), days = [];
  for (const date of dates) {
    let bytes;
    if (process.argv[2]) bytes = await fs.readFile(path.join(process.argv[2],date+".csv"));
    else {
      const response = await fetch(scanner.mirror+revision+"/bhav/"+scanner.csvName(date));
      if (!response.ok) throw Error("Download failed for "+date);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const hash = crypto.createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
    if (hash!==inputs[date]) throw Error("Input checksum mismatch for "+date);
    days.push(scanner.readDay(bytes.toString("utf8"),date));
  }
  const snapshot = scanner.combine(dates,days);
  if (!scanner.validSnapshot(snapshot)) throw Error("Incomplete market data.");
  await fs.writeFile(path.join(__dirname,"scanner-data.js"),"const SCANNER_ARCHIVE = "+JSON.stringify(snapshot)+";\n");
  console.log("Wrote",snapshot.rows.length,"symbols through",dates.at(-1));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
