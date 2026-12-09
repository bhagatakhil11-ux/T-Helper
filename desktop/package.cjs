// Bundle the offline app for distribution as a single HTML file.
const fs = require("node:fs"), path = require("node:path");
const target = process.argv[2];
if (!target) throw Error("Usage: node package.cjs <output.html>");
const html = fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
const bundle = html.replace(/<script src="(engine\.js|trained\.js|wallet\.js|wallet-data\.js|breakout\.js|breakout-data\.js|breakout-ui\.js|scanner(?:-ui|-data)?\.js|ui\.js)"><\/script>/g, (_,name) => {
  const code = fs.readFileSync(path.join(__dirname,name),"utf8");
  return "<script>\n" + code.replace(/<\/script/gi,"<\\/script") + "\n</script>";
});
fs.writeFileSync(target,bundle);
