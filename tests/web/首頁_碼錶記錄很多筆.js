// 碼錶記錄很多筆，寬螢幕的背景高度不能變
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    ["pixel", "normal"]
      .flatMap((s) =>
        [
          [1920, 950],
          [1536, 730],
          [1280, 800],
        ].map((v) => [s, v]),
      )
      .map(async ([s, [w, h]]) => {
        const c = await b.newContext({ serviceWorkers: "block", viewport: { width: w, height: h } });
        const p = await c.newPage();
        await p.addInitScript((s) => {
          localStorage.zzTheme = "blackgold";
          localStorage.zzAnim = "shihai";
          localStorage.zzStyle = s;
        }, s);
        await p.goto("http://localhost:8813/index.html");
        await p.waitForTimeout(1500);
        const g = () =>
          p.evaluate(() =>
            [".hero", ".city-scene", ".widget-row"]
              .map((q) => Math.round(document.querySelector(q).getBoundingClientRect().height))
              .join(),
          );
        const out = [];
        for (const m of [0, 1, 2, 8]) {
          await p.selectOption("#calMonth", { index: m });
          await p.locator(".stopwatch .sw-btn").first().click();
          const a = await g();
          for (let i = 0; i < 12; i++) await p.click("#swLap");
          await p.waitForTimeout(100);
          const z = await g(),
            top = await p.$eval(
              "#swLaps",
              (e) => e.scrollHeight > e.clientHeight && e.firstElementChild.textContent.includes("12"),
            );
          out.push([m + 1, a === z && top, a, z]);
          await p.locator(".stopwatch .sw-btn").nth(2).click();
        }
        console.log(out.every((x) => x[1]) ? "OK" : "壞", s, w, JSON.stringify(out));
        if (w === 1280 && s === "pixel") {
          await p.locator(".stopwatch .sw-btn").first().click();
          for (let i = 0; i < 7; i++) await p.click("#swLap");
          await p.locator(".stopwatch").screenshot({ path: TMP + "/lap.png" });
        }
      }),
  );
  await b.close();
})();
