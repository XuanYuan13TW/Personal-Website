// 剛開機：這次開機從 0 開始，存到之後換成真的，上次的還在
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  await Promise.all(
    ["fresh", "first", "fallback", "old47"].map(async (k) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 900, height: 900 } });
      await c.addInitScript((k) => {
        window.openWidget = () => {};
        const now = Math.floor(Date.now() / 1000);
        const S = (window.S = {
          live: true,
          on: true,
          today: "2026-12-25",
          days: { "2026-12-25": { "g.exe": 7200 } },
          months: {},
          boots: k === "first" ? [] : [{ at: now - 40000, end: now - 20000, apps: { "g.exe": 7200 } }],
          names: {},
          boot: k === "fallback" ? now : now - 40,
        });
        if (k === "fallback") S.boots[0].end = now - 30;
        if (k === "old47") {
          delete S.boots;
          delete S.boot;
          delete S.months;
        }
        window.zzUsage = async () => JSON.parse(JSON.stringify(S));
      }, k);
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/tools/app-time/index.html");
      await p.waitForTimeout(500);
      await p.click("[data-m=boot]");
      const g = async () => [
        await p.textContent("#total"),
        (await p.textContent("#when")).startsWith("這次開機，"),
        await p.locator(".col").count(),
      ];
      if (k === "fresh") {
        ok("剛開機是 0", await g(), ["0 分", true, 2]);
        await p.evaluate(() => {
          S.boots.push({ at: S.boot, end: S.boot + 60, apps: { "g.exe": 300 } });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await p.waitForTimeout(200);
        ok("存到之後", await g(), ["5 分 0 秒", true, 2]);
        await p.click(".col >> nth=0");
        ok("上次的還在", await g(), ["2 小時", false, 2]);
      }
      if (k === "first") ok("第一次開機", await g(), ["0 分", true, 1]);
      if (k === "fallback") ok("讀不到登入時間", await g(), ["2 小時", false, 1]);
      if (k === "old47") ok("舊版", await p.textContent("#total"), "還沒有紀錄");
    }),
  );
  await b.close();
})();
