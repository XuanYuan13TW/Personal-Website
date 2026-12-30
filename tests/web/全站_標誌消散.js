// 滑鼠移到左上角標誌會消散，移開組回來，組回來跟原本一樣，手機點不會動，平常不留東西
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/", page = process.env.PAGE || "game-guides.html";
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (n, v, x = "") => { console.log((v ? "OK " : "壞 ") + n, x); if (!v) bad++; };
  await Promise.all([["一般", "normal"], ["像素", "pixel"]].map(async ([name, style]) => {
    const c = await b.newContext({ viewport: { width: 1300, height: 700 }, serviceWorkers: "block" });
    await c.addInitScript((s) => { try { localStorage.zzStyle = s; } catch (e) { } }, style);
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(name + " 沒有錯誤", false, e.message));
    await p.goto(base + page);
    await p.waitForTimeout(900);
    const ink = () => p.evaluate(() => { const c = document.querySelector(".logo-bits"); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
    const gone = () => p.$eval(".logo-container", (x) => x.classList.contains("logo-gone"));
    const clip = { x: 0, y: 0, width: 420, height: 130 }, shot = async (n) => process.env.SHOT && p.screenshot({ path: `/tmp/l-${style}-${n}.png`, clip });
    ok(name + " 平常沒有畫布", (await ink()) === -1);
    await shot(0);
    await p.hover(".logo");
    await p.waitForTimeout(60); await shot(1);
    const first = await ink();
    await p.waitForTimeout(260); await shot(2);
    await p.waitForTimeout(200); await shot(3);
    await p.waitForTimeout(1100); await shot(4);
    ok(name + " 消散完看不到", first > 500 && (await ink()) === 0 && (await gone()), first);
    await p.mouse.move(700, 500);
    await p.waitForTimeout(1700);
    ok(name + " 移開組回來", (await ink()) === 0 && !(await gone()) && (await p.$eval(".logo", (x) => getComputedStyle(x).opacity)) === "1");
    for (let i = 0; i < 6; i++) { await p.hover(".logo"); await p.waitForTimeout(90); await p.mouse.move(700, 500); await p.waitForTimeout(150); }
    await p.waitForTimeout(1500);
    ok(name + " 快速進出不會卡住", !(await gone()) && (await ink()) === 0);
    await p.hover(".logo-container img");
    await p.waitForTimeout(300);
    await p.click(".logo-container img");
    await p.waitForURL(/index\.html/, { timeout: 3000 }).then(() => ok(name + " 消散時點標誌還是回首頁", true), () => ok(name + " 消散時點標誌還是回首頁", false));
    await c.close();
  }));
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const p = await c.newPage();
  await p.goto(base + page);
  await p.tap(".logo");
  await p.waitForTimeout(300);
  ok("手機點不會消散", !(await p.$(".logo-bits")));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
