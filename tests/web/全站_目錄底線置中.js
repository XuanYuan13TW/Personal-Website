// 導覽列目前這一頁的底線（和一般風格的菱形）要在文字正中間，文字跟其他選項同高，下拉選單的目錄也一樣
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/";
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  await Promise.all([["normal", 1500], ["pixel", 1500], ["normal", 390], ["pixel", 390]].map(async ([style, w]) => {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
    await c.addInitScript((s) => { try { localStorage.zzStyle = s; } catch (e) { } }, style);
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    for (const f of ["index", "toolkit", "game-guides", "design-service", "writing", "recommend-sites"]) {
      const p = await c.newPage();
      await p.goto(base + f + ".html");
      await p.waitForTimeout(500);
      if (w < 1200) { await p.click(".menu-toggle"); await p.waitForTimeout(700); }
      const r = await p.evaluate(() => {
        const el = document.querySelector(".nav-links > li > .active"), q = el.getBoundingClientRect();
        const text = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
        const t = text(el), li = [...document.querySelectorAll(".nav-links > li > *:first-child")].filter((x) => x !== el && x.offsetWidth).map((x) => text(x));
        const row = li.filter((x) => Math.abs(x.top - t.top) < 12);
        return { name: el.textContent.trim(), 偏: +((q.left + q.right) / 2 - (t.left + t.right) / 2).toFixed(1), 高: row.length > 1 ? +(t.top + t.height / 2 - row[0].top - row[0].height / 2).toFixed(1) : 0, 線寬多: +(q.width - t.width).toFixed(1) };
      });
      const good = Math.abs(r["偏"]) <= 0.8 && Math.abs(r["高"]) <= 0.6;
      if (!good) bad++;
      console.log(good ? "OK" : "壞", style, w, f, JSON.stringify(r));
      if (process.env.SHOT && f === "toolkit") await p.screenshot({ path: `/tmp/u-${style}-${w}.png`, clip: w > 1000 ? { x: 780, y: 0, width: 720, height: 75 } : { x: 190, y: 0, width: 200, height: 420 } });
      await p.close();
    }
  }));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
