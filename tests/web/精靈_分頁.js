const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  for (const st of ["normal", "pixel"]) {
    const c = await b.newContext({
      viewport: { width: 290, height: 440 },
      deviceScaleFactor: 2,
      serviceWorkers: "block",
    });
    await c.addInitScript((s) => {
      if (!localStorage.zzStyle) localStorage.setItem("zzStyle", s);
    }, st);
    const p = await c.newPage();
    await p.goto("http://localhost:8813/widget.html");
    const tabs = await p.$$(".tabs button");
    for (let i = 0; i < tabs.length; i++) {
      await tabs[i].click();
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${TMP}/w-${st}-${i}.png` });
    }
    if (st === "normal") {
      const q = await c.newPage();
      await q.goto("http://localhost:8813/toolkit.html");
      const w = await c.newPage();
      await w.addInitScript(() => {
        window.__zzWallpaper = true;
      });
      await w.goto("http://localhost:8813/index.html");
      const S = (x) => x.evaluate(() => document.documentElement.dataset.style);
      await tabs[0].click();
      await p.click(".btns .pri");
      await q.click(".zz-style button");
      await q.waitForTimeout(1500);
      console.log("主視窗", await S(q), "桌布", await S(w), "精靈(碼錶跑著)", await S(p));
      await p.click(".btns .pri");
      await p.waitForTimeout(4500);
      console.log("碼錶停了", await S(p));
      await q.evaluate(() => localStorage.setItem("zzTheme", "cyber"));
      await q.waitForTimeout(1500);
      console.log(
        "配色",
        await p.evaluate(() => document.documentElement.dataset.theme || localStorage.zzTheme),
        await S(w),
      );
    }
    await c.close();
  }
  await b.close();
})();
