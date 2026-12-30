// 每個有導覽列的頁面，頁尾連結跟首頁一樣，右下角都有十三工具：打得開、選項在畫面裡、按得到、連結存在，匯出設定會回首頁打開視窗，跟其他浮在畫面上的東西不重疊
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const base = process.env.BASE || "http://localhost:8813/", root = path.join(__dirname, "../..");
const pages = (process.env.PAGES || "").split(",").filter(Boolean);
if (!pages.length) pages.push(...fs.readdirSync(root).filter((f) => f.endsWith(".html") && f !== "index.html" && fs.readFileSync(path.join(root, f), "utf8").includes('<nav class="navbar">')));
const want0 = [...fs.readFileSync(path.join(root, "index.html"), "utf8").match(/<nav class="footer-site-map"[\s\S]*?<\/nav>/)[0].matchAll(/<a [^>]*>([^<]+)</g)].map((m) => m[1]).join();
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const no = (...a) => { bad++; console.log("壞", ...a); };
  await Promise.all([["手機", 390, 800, "normal", "app"], ["小手機", 360, 640, "pixel", ""], ["電腦", 1500, 900, "normal", "exe"], ["橫放", 740, 360, "pixel", ""]].map(async ([name, w, h, style, kind]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, serviceWorkers: "block" });
    await c.addInitScript(([s, kind]) => {
      try { localStorage.zzStyle = s; } catch (e) { return; }   // 頁面裡嵌的影片框
      if (kind === "app") window.ZZ13App = { driveMode() {}, navOnly() {}, btOnly() {}, driveOn: () => false };
      if (kind === "exe") { window.openWidget = () => {}; window.zzUsage = () => {}; }
    }, [style, kind]);
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    for (const f of pages) {
      const p = await c.newPage(), at = name + " " + f;
      p.on("pageerror", (e) => no(at, e.message));
      await p.goto(base + f);
      await p.waitForTimeout(300);
      await p.evaluate(() => scrollTo(0, 99999));
      await p.waitForTimeout(400);
      const over = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(), m = box(document.querySelector("#fabMain"));
        return [...document.querySelectorAll("body *")].filter((e) => !e.closest("#fabDial") && getComputedStyle(e).position === "fixed" && getComputedStyle(e).pointerEvents !== "none" && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).filter((e) => { const r = box(e); return r.width < innerWidth * 0.9 && r.left < m.right - 4 && m.left < r.right - 4 && r.top < m.bottom && m.top < r.bottom; }).map((e) => e.id || e.className);
      });
      if (over.length) no(at, "跟別的東西重疊", over);
      const foot = await p.evaluate(() => [[...document.querySelectorAll("footer .footer-site-map a")].map((a) => a.textContent).join(), [...document.querySelectorAll("footer .footer-site-map a")].every((a) => { const q = a.getBoundingClientRect(); return q.width && q.left >= 0 && q.right <= innerWidth; })]);
      if (foot[0] !== want0 || !foot[1]) no(at, "頁尾跟首頁不一樣", foot);
      await p.click("#fabMain");
      await p.waitForTimeout(700);
      const r = await p.$$eval("#fabItems .note-fab", (a) => a.filter((x) => x.offsetWidth).map((x) => { const q = x.getBoundingClientRect(); return { t: x.getAttribute("aria-label"), href: x.getAttribute("href"), ok: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && x.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)) }; }));
      const want = { app: 11, exe: 10, "": 7 }[kind];
      if (r.length !== want || r.some((x) => !x.ok)) no(at, "選項不對", r.length, r.filter((x) => !x.ok).map((x) => x.t).join());
      for (const x of r) if (x.href && !fs.existsSync(path.join(root, x.href.split("#")[0]))) no(at, "連結不存在", x.href);
      if ((await p.isVisible("#reloadFab")) !== !!kind) no(at, "重新整理按鈕");
      if (process.env.SHOT) await p.screenshot({ path: `/tmp/f-${name}-${f}.png` });
      await p.keyboard.press("Escape");
      if (await p.$eval("#fabDial", (x) => x.classList.contains("open"))) no(at, "收不起來");
      await p.close();
    }
    if (kind !== "app") {
      const p = await c.newPage();
      await p.goto(base + pages[0]);
      await p.click("#fabMain");
      await p.waitForTimeout(600);
      await Promise.all([p.waitForURL(/index\.html/), p.click('#fabItems a[href="index.html#export"]')]);
      await p.waitForTimeout(700);
      if (!(await p.isVisible("#cfgMask"))) no(name, "匯出視窗沒打開");
      await p.close();
    }
    console.log("OK", name, pages.length, "頁跑完");
    await c.close();
  }));
  await b.close();
  process.exit(bad ? 1 : 0);
})();
