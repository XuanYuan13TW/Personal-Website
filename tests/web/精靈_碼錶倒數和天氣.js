// 精靈：碼錶紀錄、倒數、時間到、六列月份、天氣捲到底
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({
    viewport: { width: 300, height: 480 },
    deviceScaleFactor: 1.25,
    serviceWorkers: "block",
  });
  let log = [];
  await c.exposeFunction("widgetBusy", (x) => {
    log.push(x);
  });
  await c.addInitScript(() => {
    localStorage.setItem("zzStyle", "pixel");
    localStorage.setItem("zzTheme", "blackgold");
    window.widgetClose = () => {};
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto("http://localhost:8813/widget.html");
  await p.waitForTimeout(800);
  const S = (n) => p.screenshot({ path: `${TMP}/w3-${n}.png` });
  await p.click("#swGo");
  for (let i = 0; i < 8; i++) {
    await p.waitForTimeout(120);
    await p.click("#swLap");
  }
  await S(0);
  await p.click("#swStop");
  await p.click("[data-p=cd]");
  await p.fill("#cdH", "12");
  await p.fill("#cdM", "45");
  await S(1);
  await p.click("#cdGo");
  await p.waitForTimeout(300);
  await S(2);
  await p.click("#cdReset");
  await p.fill("#cdH", "0");
  await p.fill("#cdM", "0");
  await p.fill("#cdS", "1");
  await p.click("#cdGo");
  await p.waitForTimeout(5200);
  await S(3);
  await p.click("[data-p=cal]");
  for (let i = 0; i < 8; i++) await p.click("#calNext");
  await p.click("#calDays button:nth-of-type(8)");
  await S(4);
  await p.click("[data-p=wx]");
  await p.waitForTimeout(800);
  await S(5);
  await p.evaluate(() => {
    const e = document.getElementById("p-wx");
    e.scrollTop = 9999;
  });
  await S(6);
  console.log("用中通知", log.join());
  await b.close();
})();
