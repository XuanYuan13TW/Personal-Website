const { SITE_URL } = require("./lib/paths");
const { chromium } = require("playwright");
const base = SITE_URL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(),
    c = await b.newContext(),
    p = await c.newPage(),
    out = [];
  await p.goto(base + "index.html");
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
  await sleep(1500);
  const names = () =>
    p.evaluate(async () => {
      const o = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) o.push(r.url);
      return o;
    });
  let n = await names();
  out.push(["離線需要的新外觀檔（要 3）", n.filter((u) => /geo\.css|zzpixel\.css|zp00/.test(u)).length]);
  for (let i = 0; i < 5; i++) {
    await p.evaluate((i) => fetch("data/weather.json?t=" + i).then((r) => r.text()), i);
  }
  await sleep(500);
  n = await names();
  out.push(["天氣檔快取份數（要 1）", n.filter((u) => /weather\.json/.test(u)).length]);
  try {
    const r = await p.goto(base + "tools/fuel");
    out.push(["網址少打斜線", p.url().replace(base, "") + " " + (await p.title())]);
  } catch (e) {
    out.push(["網址少打斜線", "打不開 " + e.message.split("\n")[0]]);
  }
  await p.goto(base + "index.html");
  await sleep(500);
  await c.setOffline(true);
  await p.goto(base + "tools/fuel/").catch((e) => 0);
  out.push(["離線開加油頁", await p.title()]);
  await p.goto(base + "tools/quick-notes").catch((e) => 0);
  out.push(["離線少打斜線", p.url().replace(base, "") + " " + (await p.title())]);
  await p.goto(base + "index.html");
  await p.evaluate(() => document.fonts.ready);
  out.push([
    "離線首頁像素字",
    await p.evaluate(async () => {
      await document.fonts.load('24px "ZZ Pixel"', "時間").catch(() => 0);
      return document.fonts.check('24px "ZZ Pixel"', "時間");
    }),
  ]);
  await b.close();
  console.log(JSON.stringify(out));
})();
