// 不到 1 分鐘的程式也列出來
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  await Promise.all(
    [
      ["pixel", "blackgold", 930, 0],
      ["normal", "whitegold", 390, 0],
      ["pixel", "blackgold", 930, 40],
    ].map(async ([st, th, W, N]) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        timezoneId: "Asia/Taipei",
        viewport: { width: W, height: 1000 },
      });
      await c.addInitScript(
        ([s, t, N]) => {
          localStorage.zzStyle = s;
          localStorage.zzTheme = t;
          window.openWidget = () => {};
          const A = {
            "game.exe": 180,
            "zz.exe": 70,
            "chrome.exe": 35,
            "claude.exe": 30,
            "explorer.exe": 15,
            "line.exe": 5,
          };
          for (let i = 0; i < N; i++) A["p" + i + ".exe"] = 600 + i;
          const S = {
            live: true,
            on: true,
            today: "2026-12-25",
            days: { "2026-12-25": A },
            months: {},
            boots: [],
            names: {
              "game.exe": "遊戲",
              "zz.exe": "宅十三助手",
              "chrome.exe": "Google Chrome",
              "claude.exe": "Claude",
              "line.exe": "LINE",
            },
          };
          window.zzUsage = async () => JSON.parse(JSON.stringify(S));
        },
        [st, th, N],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/tools/app-time/index.html");
      await p.waitForTimeout(600);
      const rows = await p.locator("#list tr td:nth-child(2)").allTextContents();
      if (!N) {
        ok(st + " 全部列出", rows, ["3 分 0 秒", "1 分 10 秒", "35 秒", "30 秒", "15 秒", "5 秒"]);
        ok("沒有另外", /另外/.test(await p.textContent("#list")), false);
        await p.screenshot({ path: `${TMP}/u4-${st}.png` });
      } else ok("太多時", [rows.length, /另外 16 個程式沒有列出/.test(await p.textContent("#list"))], [30, true]);
      ok("沒爆寬", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }),
  );
  await b.close();
})();
