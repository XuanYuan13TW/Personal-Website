// 點圖直接看大圖：不離開網站、點一下放大再點縮回、叉叉和返回和 Esc 都關得掉、大圖載不到時給雲端連結
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/", page = process.env.PAGE || "swordofjustice-infographics.html";
const svg = (w) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${(w * 9) / 16}" viewBox="0 0 160 90"><rect width="160" height="90" fill="#357"/><text x="20" y="50" fill="#fff" font-size="16">範例 ${w}</text></svg>`;
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (n, v, x = "") => { console.log((v ? "OK " : "壞 ") + n, x); if (!v) bad++; };
  await Promise.all([["手機", 360, 740, "pixel", true], ["手機橫放", 740, 360, "normal", true], ["電腦", 1300, 800, "normal", false]].map(async ([name, w, h, style, touch]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, serviceWorkers: "block" });
    await c.addInitScript((s) => (localStorage.zzStyle = s), style);
    let broken = false;
    await c.route(/^https?:\/\/(?!localhost)/, (r) => {
      const m = r.request().url().match(/thumbnail\?.*sz=w(\d+)/);
      if (!m || (broken && m[1] === "4000")) return r.abort();
      r.fulfill({ contentType: "image/svg+xml", body: svg(m[1] === "4000" ? 2560 : 800) });
    });
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(name + " 沒有錯誤", false, e.message));
    await p.goto(base + page + "#sylph");
    await p.waitForTimeout(400);
    const url = p.url(), press = (s) => (touch ? p.tap(s) : p.click(s)), open = () => p.evaluate(() => document.querySelector(".info-view").open);
    const box = () => p.$eval(".info-stage img", (x) => { const r = x.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, n: x.naturalWidth }; });
    await press("#infoGrid a");
    await p.waitForTimeout(400);
    let r = await box();
    ok(name + " 在原頁打開大圖", (await open()) && p.url() === url && c.pages().length === 1 && r.n === 2560, JSON.stringify(r));
    ok(name + " 整張看得到、比例對", r.x >= -1 && r.y >= -1 && r.x + r.w <= w + 1 && r.y + r.h <= h + 1 && Math.abs(r.w / r.h - 16 / 9) < 0.02);
    if (process.env.SHOT) await p.screenshot({ path: `/tmp/v${w}.png` });
    const px = r.x + r.w * 0.8, py = r.y + r.h * 0.7;
    await (touch ? p.touchscreen.tap(px, py) : p.mouse.click(px, py));
    await p.waitForTimeout(200);
    const z = await box();
    ok(name + " 點一下放大", z.w >= r.w * 1.7 && Math.abs(z.w / z.h - 16 / 9) < 0.02, Math.round(z.w));
    ok(name + " 放大點的位置", (px > w / 2 ? z.x < 0 : true) && z.x + z.w * 0.8 > 0 && z.x + z.w * 0.8 < w && z.y + z.h * 0.7 > 0 && z.y + z.h * 0.7 < h);
    if (!touch) {
      await p.mouse.move(600, 400); await p.mouse.down(); await p.mouse.move(750, 450, { steps: 4 }); await p.mouse.up();
      const d = await box();
      ok(name + " 拖著看", Math.abs(d.x - z.x - 150) < 3 && Math.abs(d.w - z.w) < 1, d.x - z.x);
    }
    await (touch ? p.touchscreen.tap(w / 2, h / 2) : p.mouse.click(w / 2, h / 2));
    ok(name + " 再點縮回", Math.abs((await box()).w - r.w) < 1);
    await press(".info-close");
    await p.waitForTimeout(200);
    ok(name + " 叉叉關掉", !(await open()) && p.url() === url);
    await press("#infoGrid a:nth-child(2)");
    await p.waitForTimeout(200);
    await p.goBack();
    ok(name + " 返回鍵關掉，還在這頁", !(await open()) && p.url() === url);
    await press("#infoGrid a");
    await p.waitForTimeout(200);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    ok(name + " Esc 關掉，頁面能捲", !(await open()) && (await p.evaluate(() => document.documentElement.style.overflow === "")));
    ok(name + " 標籤還在", (await p.$$("#infoTags .active")).length === 1);
    broken = true;
    await p.goto(base + page + "?x=1");
    await p.waitForTimeout(300);
    await press("#infoGrid a");
    await p.waitForTimeout(400);
    ok(name + " 大圖載不到給雲端連結", (await p.isVisible(".info-fail a")) && (await box()).n === 800);
    await p.reload();
    await p.waitForTimeout(300);
    ok(name + " 重新整理回到清單", !(await open()));
    await c.close();
  }));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
