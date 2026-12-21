import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
const read = path => readFileSync(path, "utf8");
const assets = Object.fromEntries([
  ["/", ["text/html; charset=utf-8", read("public/index.html")]],
  ["/about", ["text/html; charset=utf-8", read("public/about.html")]],
  ["/about.css", ["text/css; charset=utf-8", read("public/about.css")]],
  ["/about.js", ["text/javascript; charset=utf-8", read("public/about.js")]],
  ["/app.css", ["text/css; charset=utf-8", read("public/app.css")]],
  ["/app.js", ["text/javascript; charset=utf-8", read("public/app.js")]],
  ["/map-inventory.js", ["text/javascript; charset=utf-8", read("public/map-inventory.js")]],
  ["/multi-photo.js", ["text/javascript; charset=utf-8", read("public/multi-photo.js")]],
  ["/vision-worker.js", ["text/javascript; charset=utf-8", read("public/vision-worker.js")]],
  ["/qrcode.js", ["text/javascript; charset=utf-8", read("public/qrcode.js")]],
  ["/local-profiles.js", ["text/javascript; charset=utf-8", read("public/local-profiles.js")]],
  ["/jsQR.js", ["text/javascript; charset=utf-8", read("public/jsQR.js")]]
]);
const server = read("worker/index.js").replace("/*ASSETS*/null", () => JSON.stringify(assets));
mkdirSync("dist/server", {recursive:true});
mkdirSync("dist/.openai", {recursive:true});
writeFileSync("dist/server/index.js", server);
try { cpSync(".openai/hosting.json", "dist/.openai/hosting.json"); }
catch (error) { if (error.code !== "ENOENT") throw error; }
cpSync("drizzle", "dist/drizzle", {recursive:true});
