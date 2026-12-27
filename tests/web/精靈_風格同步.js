// 電腦版：主視窗把風格傳給桌面精靈（這裡模擬 Go 那邊的注入和通知）
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const B = "http://localhost:8813/";
  const m = await b.newContext({ serviceWorkers: "block" }),
    w = await b.newContext({ serviceWorkers: "block", viewport: { width: 300, height: 480 } });
  let look = null;
  const mp = await m.newPage();
  await mp.exposeFunction("zzSetLook", (t, s) => {
    look = [t, s];
  });
  await mp.goto(B + "index.html");
  await mp.waitForTimeout(500);
  console.log("主視窗一開", look);
  const js = (t, s) =>
    `localStorage.setItem("zzTheme",${JSON.stringify(t)});localStorage.setItem("zzStyle",${JSON.stringify(s)});`;
  await w.addInitScript({
    content: `try{if(location.origin==="http://localhost:8813"&&!sessionStorage.zzLook){sessionStorage.zzLook=1;${js("blackred", "normal")}}}catch(e){}`,
  });
  const p = await w.newPage();
  await p.setContent("載入中");
  await p.goto(B + "widget.html");
  const st = () => p.evaluate(() => [document.documentElement.dataset.style, document.documentElement.dataset.theme]);
  console.log("精靈開啟套用", await st());
  await Promise.all([mp.waitForNavigation(), mp.click(".zz-style button")]);
  await mp.waitForTimeout(500);
  console.log("主視窗切換後", look);
  const ev = (t, s) =>
    p
      .evaluate(
        `try{sessionStorage.zzLook=1;${js(t, s)}(function go(){if(window.zzWidgetBusy&&zzWidgetBusy())setTimeout(go,3000);else location.reload()})()}catch(e){}`,
      )
      .catch(() => {});
  await p.click(".btns .pri");
  await ev("greenwhite", "pixel");
  await p.waitForTimeout(3500);
  console.log("碼錶在跑，不換", await st());
  await p.click("#swStop");
  await p.waitForTimeout(3600);
  console.log("停掉後換", await st());
  await p.reload();
  await p.waitForTimeout(300);
  console.log("重新整理不會蓋回舊的", await st());
  await b.close();
})();
