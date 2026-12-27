// 開著頁面會自己跟著走、同名合併、沒變就不重畫、讀取失敗後會恢復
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
    const S = (window.S = {
      live: true,
      on: true,
      today: "2026-12-25",
      days: {
        "2026-12-25": {
          "claude.exe": 600,
          "宅十三助手.exe": 120,
          "宅十三助手.exe.old": 20,
          "game.exe": 15,
          "launch.exe": 100,
          "x.exe.old": 5,
        },
      },
      months: {},
      boots: [],
      names: {
        "claude.exe": "Claude",
        "宅十三助手.exe": "宅十三助手",
        "宅十三助手.exe.old": "宅十三助手",
        "game.exe": "遊戲",
        "launch.exe": "遊戲",
      },
    });
    window.zzUsage = async () => {
      window.calls = (window.calls || 0) + 1;
      if (window.bad) throw 1;
      return JSON.parse(JSON.stringify(S));
    };
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("錯", e.message));
  await p.goto("http://localhost:8813/tools/app-time/index.html");
  await p.waitForTimeout(500);
  const rows = async () => (await p.locator("#list tr").allTextContents()).slice(1);
  ok("同名合併", await rows(), ["Claude10 分 0 秒70%", "宅十三助手2 分 20 秒16%", "遊戲1 分 55 秒13%", "x5 秒<1%"]);
  await p.click(".col >> nth=12");
  await p.keyboard.press("Shift+Tab");
  await p.mouse.move(5, 5);
  ok("鍵盤停在", await p.evaluate(() => document.activeElement.dataset.k), "2026-12-23");
  await p.evaluate(() => document.activeElement.blur());
  await p.click(".col >> nth=13");
  await p.mouse.move(5, 5);
  await p.waitForTimeout(100);
  await p.evaluate(() => {
    document.querySelector("#list table").dataset.old = 1;
  });
  await p.waitForTimeout(1300);
  ok("沒變不重畫", await p.evaluate(() => document.querySelector("#list table").dataset.old), "1");
  await p.evaluate(() => {
    S.days["2026-12-25"]["claude.exe"] = 660;
    S.days["2026-12-25"]["game.exe"] = 45;
  });
  await p.waitForTimeout(1300);
  ok(
    "自己更新",
    [(await rows())[0], await p.textContent("#total"), await p.evaluate(() => document.activeElement.dataset.k)],
    ["Claude11 分 0 秒69%", "15 分 50 秒", "2026-12-25"],
  );
  await p.evaluate(() => {
    bad = true;
  });
  await p.waitForTimeout(1300);
  ok("讀取失敗", await p.textContent("#st"), "讀取失敗，請重新整理。");
  await p.evaluate(() => {
    bad = false;
  });
  await p.waitForTimeout(1300);
  ok("恢復", await p.textContent("#st"), "自動記錄中");
  // 每秒跳：滑鼠停在長條上，提示也要跟著走。按著長條時跨過更新，點擊還是算數
  await p.evaluate(() => {
    setInterval(() => {
      S.days["2026-12-25"]["claude.exe"]++;
    }, 1000);
  });
  await p.hover(".col >> nth=13");
  const seen = new Set(),
    tips = new Set();
  for (let i = 0; i < 30; i++) {
    seen.add(await p.textContent("#total"));
    tips.add(await p.locator(".tip").count());
    await p.waitForTimeout(150);
  }
  ok("每秒跳", seen.size >= 4, true);
  ok("提示一直在", [...tips], [1]);
  await p.hover(".col >> nth=12");
  await p.mouse.down();
  await p.waitForTimeout(1600);
  await p.mouse.up();
  await p.waitForTimeout(100);
  ok("按久一點也點得到", await p.textContent("#when"), "12/24（四）");
  ok(
    "放開後恢復更新",
    await p.evaluate(async () => {
      const n = calls;
      await new Promise((r) => setTimeout(r, 1200));
      return calls > n;
    }),
    true,
  );
  ok("新版不顯示說明", await p.isVisible("#old"), false);
  await p.evaluate(() => {
    delete S.live;
  });
  await p.waitForTimeout(1300);
  ok("舊版說明怎麼更新", await p.isVisible("#old"), true);
  await p.screenshot({ path: TMP + "/u5-old.png" });
  await b.close();
})();
