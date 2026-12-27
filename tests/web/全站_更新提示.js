const { SITE_DIR, TMP } = require("./lib/paths");
const { chromium } = require("playwright"),
  fs = require("fs");
(async () => {
  const g = fs.readFileSync(SITE_DIR + "/desktop-app-src/main.go", "utf8");
  const body = g.slice(g.indexOf("func toastJS(")).split("\n}")[0];
  const mk = (msg, click) =>
    body
      .slice(body.indexOf("return") + 6)
      .trim()
      .split(/\s\+\s*/)
      .map((x) =>
        x[0] === "`" ? x.slice(1, -1) : /Sprintf/.test(x) ? JSON.stringify(msg) : x === "click" ? click : "壞了",
      )
      .join("");
  const U = "http://localhost:8813/";
  const T = [
    ["up", "測試版有新內容，已更新好，點這裡重新開啟", "window.zzReopen()"],
    ["tr", "開始自動記錄程式使用時間，只存在這台電腦。點這裡查看", `location.href="${U}tools/app-time/index.html"`],
  ];
  for (const [, m] of T) if (!g.includes(m)) console.log("main.go 沒有這句", m);
  const b = await chromium.launch();
  await Promise.all(
    [
      ["pixel", "blackgold"],
      ["normal", "whitegold"],
    ].map(async ([st, th]) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1366, height: 820 } });
      await c.addInitScript(
        ([s, t]) => {
          localStorage.zzStyle = s;
          localStorage.zzTheme = t;
          window.zzReopen = () => {
            window.__re = (window.__re || 0) + 1;
          };
        },
        [st, th],
      );
      for (const [n, m, k] of T) {
        const p = await c.newPage();
        p.on("pageerror", (e) => console.log("錯", e.message));
        await p.goto(U + "index.html");
        await p.waitForTimeout(1500);
        await p.evaluate(mk(m, k));
        await p.waitForTimeout(300);
        await p.screenshot({ path: `${TMP}/to-${st}-${n}.png`, clip: { x: 766, y: 520, width: 600, height: 300 } });
        await p.click("text=" + m);
        await p.waitForTimeout(500);
        console.log(st, n, "點了", await p.evaluate(() => window.__re || 0), p.url());
      }
    }),
  );
  await b.close();
})();
