// 好幾個程式同時累積：總時間看「*」，新舊資料混在一起也對
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  const c = await b.newContext({
    serviceWorkers: "block",
    timezoneId: "Asia/Taipei",
    viewport: { width: 930, height: 1000 },
  });
  await c.addInitScript(() => {
    window.openWidget = () => {};
    const D = {
      "2026-12-25": { "a.exe": 3600, "b.exe": 3000, "*": 3600 },
      "2026-12-24": { "a.exe": 600, "b.exe": 600 },
    };
    window.zzUsage = async () =>
      JSON.parse(
        JSON.stringify({
          live: true,
          on: true,
          today: "2026-12-25",
          days: D,
          months: { "2026-11": { "a.exe": 60, "*": 100 } },
          boots: [{ at: 1000, end: 2000, apps: { "a.exe": 50, "b.exe": 50, "*": 50 } }],
          names: { "a.exe": "甲", "b.exe": "乙" },
        }),
      );
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("錯", e.message));
  await p.goto("http://localhost:8813/tools/app-time/index.html");
  await p.waitForTimeout(500);
  const g = async (m) => {
    await p.click("[data-m=" + m + "]");
    return [await p.textContent("#total"), ...(await p.locator("#list tr").allTextContents()).slice(1)];
  };
  ok("今天", await g("day"), ["1 小時 0 分 0 秒", "甲1 小時 0 分 0 秒100%", "乙50 分 0 秒83%"]);
  ok("這個月混新舊", await g("month"), ["1 小時 20 分 0 秒", "甲1 小時 10 分 0 秒88%", "乙1 小時 0 分 0 秒75%"]);
  ok("總共", (await g("all"))[0], "1 小時 21 分 40 秒");
  ok("開機", (await g("boot"))[0], "50 秒");
  await g("day");
  await p.screenshot({ path: TMP + "/u6.png" });
  await b.close();
})();
