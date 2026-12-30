// 開機時網路還沒好：桌布要先用存著的頁面和天氣，不等網路。網路通了要換成最新的天氣，網站改版要重新載入
// 自己開一個能拖慢、能斷線的伺服器，因為 Playwright 的攔截管不到離線快取裡的連線
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const PAGE = process.env.PAGE || "index.html";
const TYPE = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", jpg: "image/jpeg", woff2: "font/woff2" };
const net = { delay: 0, off: false, edit: null };
const hit = [];
const srv = http.createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  let f = path.join(SITE_DIR, decodeURIComponent(u.pathname));
  if (f.endsWith(path.sep)) f = path.join(f, "index.html");
  hit.push(u.pathname);
  if (net.off) return q.socket.destroy();
  setTimeout(() => {
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    let b = fs.readFileSync(f);
    if (net.edit) b = net.edit(path.basename(f), b);
    s.writeHead(200, { "content-type": TYPE[f.split(".").pop()] || "application/octet-stream", "cache-control": "max-age=0" });
    s.end(b);
  }, net.delay);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = (t) => (name, b) => {
  if (name !== "weather.json") return b;
  const j = JSON.parse(b);
  j.updated = new Date().toISOString();
  for (const c of Object.values(j.counties)) for (const x of Object.values(c)) { x.temp = t; x.obsTime = j.updated; }
  return Buffer.from(JSON.stringify(j));
};
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = "http://localhost:" + srv.address().port + "/", wall = base + (PAGE === "index.html" ? "" : PAGE) + "?wall=1";
  const b = await chromium.launch({ args: ["--host-resolver-rules=MAP *.amazonaws.com 127.0.0.1:9"] }), c = await b.newContext({ viewport: { width: 1536, height: 864 } });
  // 不能用 route 擋：它會關掉瀏覽器快取，請求就變成 cache: "no-cache"，跟真的不一樣
  await c.addInitScript(() => {
    window.__zzWallpaper = true;
    const t = setInterval(() => {
      if (document.documentElement && document.documentElement.classList.contains("zz-wall-ready")) { window.readyAt = Math.round(performance.now()); clearInterval(t); }
    }, 10);
  });
  const errs = [], say = (ok, ...a) => console.log(ok ? "好" : "壞", ...a);
  const open = async () => { const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(wall, { waitUntil: "commit" }); return p; };
  const deg = (p) => p.evaluate(() => document.getElementById("wxTemp").textContent);
  net.edit = temp(11);
  let p = await open();
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
  await sleep(5000);
  await p.close();
  for (const [name, set] of [["正常", { delay: 50 }], ["慢", { delay: 1500 }], ["沒回應", { delay: 60000 }], ["斷線", { off: true }]]) {
    Object.assign(net, { delay: 0, off: false, edit: temp(22) }, set);
    p = await open();
    await p.waitForFunction(() => window.readyAt, null, { timeout: 20000 });
    const at = await p.evaluate(() => window.readyAt), t = await deg(p);
    say(at < 1500 && t === "11", "網路" + name, at + " 毫秒出現，先顯示存著的天氣 " + t);
    if (name === "斷線") {
      Object.assign(net, { off: false }); // 網路通了
      const ok = await p.waitForFunction(() => document.getElementById("wxTemp").textContent === "22", null, { timeout: 20000 }).then(() => 1, () => 0);
      say(ok, "網路通了換成最新天氣", await deg(p));
    }
    if (name !== "斷線") net.edit = temp(11);
    net.off = false; net.delay = 0;
    await p.close();
    if (name !== "斷線") { p = await open(); await sleep(3500); await p.close(); } // 把存的換回 11 度
  }
  // 網站改版：開著存的舊版，幾秒後自己換新版，只重新載入一次
  p = await open(); await sleep(3000); await p.close();
  net.edit = (n, x) => (n === PAGE ? Buffer.from(x.toString().replace("</body>", "<i id=newver></i></body>")) : x);
  p = await open();
  let loads = 0;
  p.on("load", () => loads++);
  await p.waitForFunction(() => window.readyAt, null, { timeout: 20000 });
  const old = await p.evaluate(() => !document.getElementById("newver"));
  const got = await p.waitForSelector("#newver", { state: "attached", timeout: 15000 }).then(() => 1, () => 0);
  await sleep(5000);
  say(old && got && loads <= 2, "網站改版", "先舊版 " + old + "，換新版 " + !!got + "，載入 " + loads + " 次");
  await p.close();
  // 主視窗（沒帶 ?wall）照舊先拿網路上的
  net.edit = (n, x) => (n === PAGE ? Buffer.from(x.toString().replace("</body>", "<i id=newest></i></body>")) : x);
  p = await c.newPage();
  await p.goto(wall.replace("?wall=1", ""));
  say(await p.evaluate(() => !!document.getElementById("newest")), "主視窗一打開就是最新版");
  say(!errs.length, "程式錯誤", errs.join(" | ") || "無");
  await b.close();
  process.exit();
})();
