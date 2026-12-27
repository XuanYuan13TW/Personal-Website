// 只有 4.7 的分天紀錄：這次開機要補上登入之後的每一天
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  await Promise.all(
    ["none", "few", "more", "today"].map(async (k) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        timezoneId: "Asia/Taipei",
        viewport: { width: 900, height: 900 },
      });
      await c.addInitScript((k) => {
        window.openWidget = () => {};
        const day = (i) => {
          const t = new Date(Date.now() - i * 864e5),
            p = (n) => String(n).padStart(2, "0");
          return t.getFullYear() + "-" + p(t.getMonth() + 1) + "-" + p(t.getDate());
        };
        const boot = Math.floor(Date.now() / 1000) - (k === "today" ? 60 : 3 * 86400);
        const S = (window.S = {
          live: true,
          on: true,
          today: day(0),
          days: { [day(0)]: { "g.exe": 3600, "c.exe": 600 }, [day(1)]: { "g.exe": 1800 }, [day(3)]: { "g.exe": 9000 } },
          months: {},
          boots: [],
          names: {},
          boot,
        });
        if (k === "few") S.boots = [{ at: boot, end: boot + 9, apps: { "g.exe": 60, "z.exe": 120 } }];
        if (k === "more")
          S.boots = [
            { at: boot - 99999, end: boot - 9, apps: { "g.exe": 300 } },
            { at: boot, end: boot + 9, apps: { "g.exe": 7200 } },
          ];
        window.zzUsage = async () => JSON.parse(JSON.stringify(S));
      }, k);
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/tools/app-time/index.html");
      await p.waitForTimeout(500);
      await p.click("[data-m=boot]");
      const r = [await p.textContent("#total"), await p.locator(".col").count()];
      ok(
        k,
        r,
        {
          none: ["1 小時 40 分 0 秒", 1],
          few: ["1 小時 40 分 0 秒", 1],
          more: ["2 小時 0 分 0 秒", 2],
          today: ["0 分", 1],
        }[k],
      );
      if (k === "today") ok("說明", await p.textContent("#list"), "剛開始記，等一下就會出現。");
      if (k === "more") {
        await p.click(".col >> nth=0");
        ok("上次沒被動到", await p.textContent("#total"), "5 分");
      }
      await p.click("[data-m=day]");
      ok(k + " 每天不變", await p.textContent("#total"), "1 小時 10 分 0 秒");
    }),
  );
  await b.close();
})();
