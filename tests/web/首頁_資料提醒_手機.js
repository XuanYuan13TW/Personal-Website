const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  await Promise.all(
    [
      ["最新", "目前已是最新內容", 1, "pixel", 780],
      ["連不上", "連不上更新伺服器，請確認網路後再試", 1, "normal", 640],
      ["有新版", "測試版有新內容，請在跳出的視窗按「更新」", 0, "normal", 780],
      ["正在查", "正在檢查更新，請稍候", 1, "pixel", 640],
    ].map(async ([n, m, re, st, h]) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: { width: 360, height: h },
        hasTouch: true,
        isMobile: true,
      });
      await c.addInitScript(
        ([m, s]) => {
          localStorage.zzStyle = s;
          sessionStorage.n = +(sessionStorage.n || 0) + 1;
          window.ZZ13App = {
            driveMode() {},
            checkUpdate() {
              if (this !== window.ZZ13App) throw 1;
              sessionStorage.c = +(sessionStorage.c || 0) + 1;
              setTimeout(() => onZZUpdate("檢查更新中…"), 50);
              setTimeout(() => onZZUpdate(m), 700);
            },
          };
        },
        [m, st],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/index.html");
      await p.waitForTimeout(1200);
      await p.tap("#fabMain");
      await p.waitForTimeout(500);
      const r = await p.evaluate(() =>
        [...document.querySelectorAll(".note-fab,.fab-reload,.fab-main")]
          .filter((x) => x.offsetWidth)
          .map((x) => {
            const q = x.getBoundingClientRect();
            return [q.top, q.left, q.right, q.bottom];
          }),
      );
      const nav = await p.evaluate(
        () => (document.querySelector(".navbar") || document.querySelector("nav")).getBoundingClientRect().bottom,
      );
      ok(
        n + " " + h + " 選單在畫面內、沒重疊",
        [
          Math.min(...r.map((x) => x[0])) >= nav - 1,
          Math.min(...r.map((x) => x[1])) >= 0,
          r.some((a, i) =>
            r.some((c, j) => i < j && a[1] < c[2] - 1 && c[1] < a[2] - 1 && a[0] < c[3] - 1 && c[0] < a[3] - 1),
          ),
        ],
        [true, true, false],
      );
      await p.screenshot({ path: TMP + "/rfa-" + st + h + ".png" });
      await p.tap("#fabMain");
      await p.waitForTimeout(400);
      await p.tap("#reloadFab");
      await p.waitForTimeout(1000);
      ok(n + " 提示", await p.textContent(".zz-toast.show"), m);
      await p.waitForTimeout(4500);
      ok(n + " 重新整理、檢查次數", await p.evaluate(() => [+sessionStorage.n, +sessionStorage.c]), [1 + re, 1]);
    }),
  );
  await b.close();
})();
