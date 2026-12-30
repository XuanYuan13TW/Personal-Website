// 頁尾版權：2025–今年，跨年自動換，電腦時間錯得太早就維持 2026，手機上一行放得下
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const base = process.env.BASE || "http://localhost:8813/", root = path.join(__dirname, "../..");
const all = [...fs.readdirSync(root), ...fs.readdirSync(path.join(root, "tools")).map((d) => "tools/" + d + "/index.html")].filter((f) => f.endsWith(".html") && fs.existsSync(path.join(root, f)) && fs.readFileSync(path.join(root, f), "utf8").includes("zz-year"));
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  await Promise.all([["2026-12-31T23:00:00", 2026], ["2027-01-01T00:00:05", 2027], ["2028-06-01T12:00:00", 2028], ["2019-01-01T12:00:00", 2026]].map(async ([now, y]) => {
    const c = await b.newContext({ viewport: { width: 360, height: 700 }, serviceWorkers: "block", timezoneId: "Asia/Taipei" });
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    for (const f of all) {
      const p = await c.newPage();
      await p.clock.setFixedTime(new Date(now + "+08:00"));
      await p.goto(base + encodeURI(f));
      const r = await p.$eval(".zz-year", (x) => { const q = x.parentElement, g = document.createRange(); g.selectNodeContents(q); return [q.textContent.trim(), g.getBoundingClientRect().height < 1.9 * parseFloat(getComputedStyle(q).fontSize)]; });
      if (r[0] !== `© 2025–${y} 宅宅仔十三 版權所有 保留一切權利` || !r[1]) { bad++; console.log("壞", now, f, r); }
      await p.close();
    }
    console.log("OK", now, y, all.length + " 頁");
    await c.close();
  }));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
