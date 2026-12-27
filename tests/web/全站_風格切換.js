// 切換風格：網頁、模擬 App、模擬電腦版，以及在用時不能切換
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(),
    B = "http://localhost:8813/",
    sl = (t) => new Promise((r) => setTimeout(r, t));
  const errs = [];
  const open = async (init, vp) => {
    const c = await b.newContext({ serviceWorkers: "block", viewport: vp || { width: 1280, height: 800 } });
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(B + "index.html");
    await p.waitForTimeout(1200);
    return p;
  };
  const st = (p) => p.evaluate(() => document.documentElement.dataset.style + " " + (localStorage.zzStyle || "-"));
  const toast = (p) =>
    p.evaluate(() => [...document.querySelectorAll(".zz-toast.show")].map((x) => x.textContent).join("|"));
  // 一般瀏覽器
  let p = await open();
  await p.click(".zz-style button");
  await sl(1200);
  console.log("網頁切換（normal）", await st(p), await p.getAttribute(".zz-style button", "title"));
  await p.click("#swStart");
  await p.click(".zz-style button");
  await sl(500);
  console.log("碼錶在跑", await st(p), await toast(p));
  await p.screenshot({ path: TMP + "/rst1.png" });
  await p.click(".zz-toast");
  await sl(400);
  await p.click("#swStart");
  await p.click(".zz-style button");
  await sl(400);
  console.log("碼錶暫停", await toast(p));
  await p.click(".zz-toast");
  await sl(400);
  await p.click(".zz-theme button");
  await p.click(".zz-theme-pop button:nth-child(2)");
  await sl(400);
  console.log("換配色也擋", await p.evaluate(() => localStorage.zzTheme || "沒換"), await toast(p));
  await p.click(".zz-toast");
  await sl(400);
  await p.click("#swStop");
  await p.click("#cdStart");
  await p.click(".zz-style button");
  await sl(400);
  console.log("倒數在跑", await toast(p));
  await p.click(".zz-toast");
  await sl(400);
  await p.click("#cdReset");
  await p.click(".zz-style button");
  await sl(1200);
  console.log("重設後可切換（pixel）", await st(p));
  await p.fill("#cdM", "0");
  await p.fill("#cdS", "1");
  await p.click("#cdStart");
  await sl(1700);
  await p.click(".zz-style button");
  await sl(1200);
  console.log("倒數結束後可切換（normal）", await st(p));
  // App
  p = await open(() => {
    window.__log = [];
    window.ZZ13App = {
      busyWhy: () => window.__why || "",
      restart: (s) => window.__log.push("restart " + s),
      setStyle() {},
      setTheme() {},
    };
  });
  await p.evaluate(() => {
    window.__why = "鬧鐘正在響，關閉鬧鐘後才能切換";
  });
  await p.click(".zz-style button");
  await sl(1000);
  console.log("App 鬧鐘在響", await st(p), await toast(p), await p.evaluate(() => __log.join()));
  await p.click(".zz-toast");
  await sl(400);
  await p.evaluate(() => {
    window.__why = "";
  });
  await p.evaluate(() => {
    const x = document.querySelector(".zz-style button");
    x.click();
    x.click();
  });
  await sl(400);
  console.log("App 提示", await toast(p), await p.getAttribute(".zz-style button", "title"));
  await sl(600);
  console.log("App 重啟（只叫一次）", await p.evaluate(() => __log.join() + " " + localStorage.zzStyle));
  // 電腦版
  let busy = true;
  const log = [];
  const c = await b.newContext({ serviceWorkers: "block" });
  await c.exposeFunction("zzBusy", () => busy);
  await c.exposeFunction("zzRestart", (t, s) => {
    log.push(t + " " + s);
  });
  await c.exposeFunction("zzSetLook", () => {});
  p = await c.newPage();
  await p.goto(B + "index.html");
  await sl(1000);
  await p.click(".zz-style button");
  await sl(900);
  console.log("電腦版精靈在用", await toast(p), log);
  await p.click(".zz-toast");
  await sl(400);
  busy = false;
  await p.click(".zz-style button");
  await sl(1000);
  console.log("電腦版重啟", log, await p.evaluate(() => localStorage.zzStyle));
  await sl(6000);
  console.log("重啟失敗時自己重新整理", await st(p));
  // 大推專區
  p = await open(null, { width: 1280, height: 800 });
  await p.goto(B + "tools/qr-code/index.html");
  console.log(await p.evaluate(() => document.querySelector(".footer-site-map").innerText.replace(/\s+/g, "")));
  await p.click(".footer-site-map a:last-child");
  await p.waitForLoadState();
  await sl(500);
  console.log(p.url(), await p.title());
  await p.screenshot({ path: TMP + "/rec-d.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await sl(300);
  await p.screenshot({ path: TMP + "/rec-m.png" });
  for (const n of [1, 2, 3]) {
    await p.goto(B + "recommend.html");
    await p.click(`.recommend-tool-list li:nth-child(${n}) a`);
    await p.waitForLoadState();
    console.log(p.url());
  }
  console.log("錯誤", errs);
  await b.close();
})();
