const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const st of ["normal", "pixel"]) {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    await c.addInitScript((s) => {
      localStorage.setItem("zzStyle", s);
      window.openWidget = () => {};
      window.zzWallToggle = async () => true;
      window.zzWallState = async () => true;
      window.zzSetLook = () => {};
      window.manualUpdate = () => {};
    }, st);
    const p = await c.newPage();
    p.on("pageerror", (e) => errs.push(st + e.message));
    await p.goto("http://localhost:8813/index.html");
    await p.waitForTimeout(2500);
    await p.evaluate(() => {
      const b = document.createElement("button");
      b.id = "openWidgetBtn";
      b.textContent = "🧩 開啟桌面精靈";
      b.style.cssText =
        "position:fixed;left:20px;bottom:24px;z-index:9999;padding:10px 16px;border-radius:999px;border:1px solid rgba(245,222,179,.55);background:rgba(6,14,26,.88);color:#F5DEB3;font:700 14px Arial,sans-serif;letter-spacing:.06em;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)";
      document.body.appendChild(b);
    });
    await p.screenshot({ path: `${TMP}/exe-${st}.png` });
    await p.click("#wallBtn");
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${TMP}/exe-${st}-wall.png` });
    await c.close();
  }
  console.log(errs);
  await b.close();
})();
