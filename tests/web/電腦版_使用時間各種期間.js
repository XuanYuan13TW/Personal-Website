// 程式使用時間：總共、每年、每月、每天、每次開機
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(),
    B = "http://localhost:8813/",
    sl = (t) => new Promise((r) => setTimeout(r, t));
  const errs = [];
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  await Promise.all(
    [
      ["pixel", "blackgold", 1000],
      ["normal", "whitegold", 390],
    ].map(async ([st, th, W]) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        timezoneId: "Asia/Taipei",
        viewport: { width: W, height: 1000 },
        deviceScaleFactor: 1,
      });
      await c.addInitScript(
        ([s, t]) => {
          localStorage.zzStyle = s;
          localStorage.zzTheme = t;
          window.openWidget = () => {};
          const day = (i) => new Date(Date.UTC(2026, 11, 25 - i)).toISOString().slice(0, 10);
          const S = (window.S = {
            live: true,
            on: true,
            today: "2026-12-25",
            days: {},
            months: { "2025-08": { "game.exe": 36000, "old.exe": 7200 }, "2024-03": { "game.exe": 3600 } },
            boots: [],
            names: { "game.exe": "遊戲", "chrome.exe": "Google Chrome", "old.exe": "舊程式" },
          });
          for (let i = 0; i < 400; i++) {
            if (i === 3) continue;
            S.days[day(i)] = { "game.exe": 3600 + (i % 4) * 1800, "chrome.exe": 1800, "a.exe": 30 };
          }
          const t0 = Date.UTC(2026, 11, 25, 1, 12) / 1000;
          for (let i = 24; i >= 0; i--)
            S.boots.push({
              at: t0 - i * 50000,
              end: t0 - i * 50000 + 14400,
              apps: { "game.exe": 600 * (i + 1), "chrome.exe": 300 },
            });
          S.boot = t0;
          window.zzUsage = async () => {
            const x = JSON.parse(JSON.stringify(S));
            if (location.hash === "#47") {
              delete x.months;
              delete x.boots;
              delete x.boot;
            }
            if (location.hash === "#new") {
              x.days = { "2026-12-25": { "game.exe": 120 } };
              x.months = {};
              x.boots = [{ at: t0, end: t0 + 120, apps: { "game.exe": 120 } }];
            }
            return x;
          };
          window.zzUsageOn = async (v) => (S.on = v);
          window.zzUsageClear = async () => {
            S.days = {};
            S.months = {};
            S.boots = [];
            return true;
          };
        },
        [st, th],
      );
      const N = W < 700;
      const p = await c.newPage();
      p.setDefaultTimeout(4000);
      p.on("pageerror", (e) => {
        if (!/localStorage/.test(e.message)) errs.push(st + e.message);
      });
      const S = (n) => p.screenshot({ path: `${TMP}/u-${st}-${n}.png` });
      const T = async () => [await p.textContent("#when"), await p.textContent("#total")];
      const M = (m) => p.click("[data-m=" + m + "]");
      await p.goto(B + "tools/app-time/index.html");
      await sl(700);
      ok(
        st + " 預設今天",
        [...(await T()), await p.locator(".col").count(), await p.textContent("#span")],
        ["今天", "1 小時 30 分 30 秒", N ? 7 : 14, N ? "2026/12/19 ～ 2026/12/25" : "2026/12/12 ～ 2026/12/25"],
      );
      await S("day");
      await p.click('.col[data-k="2026-12-24"]');
      ok("點昨天", await T(), ["12/24（四）", "2 小時 1 分"]);
      await p.click("#older");
      ok(
        "往前翻",
        [(await T())[0], await p.textContent("#span")],
        N ? ["12/18（五）", "2026/12/12 ～ 2026/12/18"] : ["12/11（五）", "2026/11/28 ～ 2026/12/11"],
      );
      await p.click("#newer");
      ok("翻回來", [(await T())[0], await p.isDisabled("#newer")], ["今天", true]);
      for (let i = 0; i < 60 && !(await p.isDisabled("#older")); i++) await p.click("#older");
      console.log("最早一頁", await p.textContent("#span"));
      await M("month");
      await p.mouse.move(0, 0);
      await sl(100);
      await S("month");
      const mh = await p.evaluate(() =>
        Object.entries(S.days)
          .filter(([k]) => k.startsWith("2026-12"))
          .reduce((a, [, v]) => a + Object.values(v).reduce((x, y) => x + y, 0), 0),
      );
      ok("這個月", (await T())[0], "2026 年 12 月");
      const tx = (s) => Math.floor(s / 3600) + " 小時 " + Math.floor((s % 3600) / 60) + " 分 " + (s % 60) + " 秒";
      const tm = (s) => {
        const m = Math.round(s / 60);
        return Math.floor(m / 60) + " 小時" + (m % 60 ? " " + (m % 60) + " 分" : "");
      };
      ok("這個月合計", (await T())[1], tx(mh));
      await p.click("#older");
      if (N) await p.click("#older");
      await p.click('.col[data-k="2025-08"]');
      ok("只剩月合計的月份", await T(), ["2025 年 8 月", "12 小時"]);
      await M("year");
      await S("year");
      ok("年", [await p.locator(".col").count(), (await T())[0]], [3, "2026 年"]);
      await p.click('.col[data-k="2024"]');
      ok("2024", await T(), ["2024 年", "1 小時"]);
      await M("all");
      await S("all");
      const tot = await p.evaluate(() =>
        [S.days, S.months].reduce(
          (a, m) => a + Object.values(m).reduce((q, v) => q + Object.values(v).reduce((x, y) => x + y, 0), 0),
          0,
        ),
      );
      ok("總共", [...(await T()), await p.isVisible("#pick")], ["從 2024 年 3 月到現在", tx(tot), false]);
      await M("boot");
      await p.mouse.move(0, 0);
      await S("boot");
      ok(
        "這次開機",
        [...(await T()), await p.locator(".col").count()],
        ["這次開機，12/25 09:12 到現在", "15 分 0 秒", N ? 5 : 10],
      );
      await p.click(".col >> nth=" + (N ? 3 : 8));
      console.log("上次開機", await T());
      while (!(await p.isDisabled("#older"))) await p.click("#older");
      ok("最早的開機", [await p.locator(".col").count(), await p.isDisabled("#older")], [5, true]);
      await p.hover(".col >> nth=4");
      await sl(100);
      console.log("提示", await p.textContent(".tip"));
      ok("沒爆寬", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth > 0), false);
      for (const m of ["day", "month", "year", "boot"]) {
        await M(m);
        await p.mouse.move(0, 0);
        const o = await p.evaluate(() => {
          const r = [...document.querySelectorAll("#days span")].map((x) => {
            const g = document.createRange();
            g.selectNodeContents(x);
            return g.getBoundingClientRect();
          });
          return r.some((a, i) => i && a.left < r[i - 1].right - 1);
        });
        ok("刻度字沒重疊 " + m, o, false);
      }
      ok(
        "沒有開關和清除",
        await p
          .locator("#app button")
          .allTextContents()
          .then((a) => a.filter((x) => /記錄|紀錄|清除/.test(x))),
        [],
      );
      await p.goto("about:blank");
      await p.goto(B + "tools/app-time/index.html#new");
      await sl(500);
      await S("new");
      ok("剛開始用", [...(await T()), await p.isVisible("#nav")], ["今天", "2 分 0 秒", false]);
      await M("all");
      ok("總共", await p.textContent("#when"), "從 2026 年 12 月 25 日到現在");
      await M("year");
      ok("一年", await p.locator(".col").count(), 1);
      await p.goto("about:blank");
      await p.goto(B + "tools/app-time/index.html#47");
      await sl(500);
      await M("boot");
      ok(
        "4.7 開新頁面",
        [await p.textContent("#total"), /請更新電腦版/.test(await p.textContent("#list"))],
        ["還沒有紀錄", true],
      );
      await M("month");
      ok("4.7 每月", (await T())[0], "2026 年 12 月");
      await c.close();
    }),
  );
  console.log("錯誤", errs);
  await b.close();
})();
