const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  await Promise.all(
    [
      ["web", "pixel"],
      ["old", "pixel"],
      ["app", "pixel"],
      ["app", "normal"],
    ].map(async ([k, st]) => {
      for (const H of k === "app" ? [640, 761, 800] : [800]) {
        const c = await b.newContext({
          serviceWorkers: "block",
          viewport: { width: 360, height: H },
          hasTouch: true,
          isMobile: true,
          deviceScaleFactor: 2,
        });
        await c.addInitScript(
          ([k, s]) => {
            localStorage.zzStyle = s;
            window.L = [];
            if (k !== "web") {
              window.ON = false;
              window.ZZ13App = { driveOn: () => window.ON, driveMode: () => L.push("drive") };
              if (k === "app") ZZ13App.navOnly = () => L.push("nav");
            }
          },
          [k, st],
        );
        const p = await c.newPage();
        p.on("pageerror", (e) => console.log("錯", k, e.message));
        await p.goto("http://localhost:8813/index.html");
        await p.waitForTimeout(1200);
        await p.click("#fabMain");
        await p.waitForTimeout(500);
        const T = k + st + H + " ";
        const vis = () =>
          p.evaluate(() =>
            ["driveFab", "navFab"].map((i) => {
              const e = document.getElementById(i);
              return e.offsetWidth ? e.innerText.replace(/\s/g, "") : "";
            }),
          );
        ok(
          T + "按鈕",
          await vis(),
          k === "web" ? ["", ""] : k === "old" ? ["🚗開啟藍牙+導航", ""] : ["🚗開啟藍牙+導航", "🧭只開導航"],
        );
        if (k === "app") {
          await p.click("#driveFab");
          await p.click("#navFab");
          ok(T + "點擊", await p.evaluate(() => L), ["drive", "nav"]);
          ok(
            T + "沒超出",
            await p.evaluate(() =>
              [...document.querySelectorAll(".fab-items .note-fab")]
                .filter((e) => e.offsetWidth)
                .every((e) => {
                  const r = e.getBoundingClientRect();
                  return r.top >= 0 && r.left >= 0 && r.right <= innerWidth;
                }),
            ),
            true,
          );
          await p.evaluate(() => {
            ON = true;
            onZZDrive();
          });
          ok(T + "開著", (await vis())[0], "🚗關閉藍牙+導航");
          if (!(await p.evaluate(() => document.getElementById("fabDial").classList.contains("open"))))
            await p.click("#fabMain");
          await p.waitForTimeout(400);
          await p.screenshot({ path: `${TMP}/nav-${st}${H}.png` });
        }
        await c.close();
      }
    }),
  );
  await b.close();
})();
