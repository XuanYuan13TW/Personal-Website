// 頁尾資料提醒：三行、字照 作者 給的、電腦上每行不折，捲到底時十三工具按鈕不蓋到字，App 不顯示
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/", pages = (process.env.PAGES || "index.html,toolkit.html,game-guides.html,feedback.html").split(",");
const want = ["⚠ 筆記、月曆備註、加油紀錄等資料只存在本地。", "清除瀏覽資料時勾選「Cookie 和其他網站資料」會一起刪掉且無法復原，只清「快取的圖片和檔案」不受影響。", "清理前請先到「十三工具 → 💾 匯出設定」備份。"].join("|");
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  await Promise.all([[1500, "normal"], [1000, "pixel"], [390, "normal"], [360, "pixel"], [0, "normal"]].map(async ([w, style]) => {
    const c = await b.newContext({ viewport: { width: w || 390, height: 760 }, serviceWorkers: "block", ...(w ? {} : { userAgent: "Mozilla/5.0 (Linux; Android 14) ZhaiZhaiZai13App" }) });
    await c.addInitScript((s) => { try { localStorage.zzStyle = s; } catch (e) { } }, style);
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    for (const f of pages) {
      const p = await c.newPage();
      await p.goto(base + f);
      await p.waitForTimeout(600);
      await p.evaluate(() => scrollTo({ top: 99999, behavior: "instant" }));
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const a = [...document.querySelectorAll(".zz-data-warn span")], m = document.querySelector("#fabMain").getBoundingClientRect();
        const rects = a.flatMap((x) => { const g = document.createRange(); g.selectNodeContents(x); return [...g.getClientRects()]; });
        return { text: a.map((x) => x.textContent).join("|"), lines: a.map((x) => Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight))).join(), cover: rects.some((q) => q.left < m.right && m.left < q.right && q.top < m.bottom && m.top < q.bottom) };
      });
      const good = w ? r.text === want && !r.cover && (w < 900 || r.lines === "1,1,1") : r.text === "";
      if (!good) bad++;
      console.log(good ? "OK" : "壞", w || "App", f, r.lines, r.cover ? "被按鈕蓋到" : "", good ? "" : r.text);
      await p.close();
    }
    await c.close();
  }));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
