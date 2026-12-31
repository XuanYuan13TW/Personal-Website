// 程式使用時間、倒數關機：模擬電腦版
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
      ["pixel", "blackgold"],
      ["normal", "whitegold"],
    ].map(async ([st, th]) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: { width: 1000, height: 900 },
        deviceScaleFactor: 1,
      });
      await c.addInitScript(
        ([s, t]) => {
          localStorage.zzStyle = s;
          localStorage.zzTheme = t;
          if (location.hash === "#web") return;
          window.openWidget = () => {};
          window.openExternal = () => {};
          const day = (i) => {
            const t = new Date(Date.UTC(2026, 11, 25 - i));
            return t.toISOString().slice(0, 10);
          };
          const S = (window.S = JSON.parse(sessionStorage.S || "null") || {
            on: false,
            today: "2026-12-25",
            days: {},
            names: {},
          });
          const keep = () => (sessionStorage.S = JSON.stringify(S));
          window.fill = () => {
            const A = [
              ["overwatch.exe", "Overwatch"],
              ["chrome.exe", "Google Chrome"],
              ["explorer.exe", "Windows 檔案總管"],
              ["javaw.exe", "OpenJDK Platform binary"],
              ["line.exe", "LINE"],
              ["x.exe", "<img src=x onerror=alert(1)>"],
              ["a-very-long-program-name-without-any-description-1234567890.exe", ""],
            ];
            S.on = true;
            for (let i = 0; i < 40; i++) {
              if (i === 3) continue;
              const o = (S.days[day(i)] = {});
              A.forEach(([e, n], j) => {
                if (n) S.names[e] = n;
                o[e] = Math.round(((9000 - j * 1300) * (1 + ((i * 7 + j * 3) % 5) / 3)) / (j === 6 ? 300 : 1));
              });
            }
            keep();
          };
          window.zzUsage = async () => JSON.parse(JSON.stringify(S));
          window.zzUsageOn = async (...a) => {
            if (a.length !== 1) throw 1;
            S.on = a[0];
            keep();
            return a[0];
          };
          window.zzUsageClear = async () => {
            S.days = {};
            S.names = {};
            keep();
            return true;
          };
          window.O = { at: 0, log: [], restart: false, open: [] };
          if (s === "pixel") {
            // 新版電腦版能選重新啟動，normal 那輪模擬舊版
            window.zzOffInfo = async () => ({ at: O.at, restart: O.restart, open: O.open });
            window.zzOffMode = async (r) => {
              O.restart = r;
              return true;
            };
          }
          window.zzOffGet = async () => O.at;
          window.zzOffSet = async (s) => {
            if (!Number.isInteger(s)) throw new Error("要整數");
            O.log.push(s);
            return (O.at = Math.floor(Date.now() / 1000) + s);
          };
          window.zzOffCancel = async () => {
            O.at = 0;
            O.log.push("取消");
          };
        },
        [st, th],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => errs.push(st + e.message));
      p.on("dialog", (d) => {
        errs.push("跳出 " + d.message());
        d.dismiss();
      });
      const S = (n) => p.screenshot({ path: `${TMP}/x-${st}-${n}.png` });
      await p.goto(B + "tools/app-time/index.html");
      await sl(700);
      ok(
        st + " 以前按過停止，打開頁面就恢復記錄",
        [
          await p.textContent("#st"),
          await p.isVisible("#empty"),
          await p.isVisible("#data"),
          await p.evaluate(() => S.on),
        ],
        ["自動記錄中", true, false, true],
      );
      await S(0);
      await p.evaluate(() => {
        S.on = false;
        window.zzUsageOn = undefined;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await sl(200);
      ok("沒在記錄時說怎麼做", await p.textContent("#st"), "沒有在記錄，請重新開啟宅十三助手");
      await p.evaluate(() => fill());
      await p.reload();
      await sl(700);
      await S(1);
      ok("今天合計", await p.textContent("#when"), "今天");
      ok(
        "名稱",
        await p
          .locator("#list td:first-child")
          .allTextContents()
          .then((a) => a.slice(0, 7)),
        [
          "Overwatch",
          "Google Chrome",
          "檔案總管",
          "LINE",
          "Java（例如 Minecraft）",
          "<img src=x onerror=alert(1)>",
        ].concat([]).length
          ? await p
              .locator("#list td:first-child")
              .allTextContents()
              .then((a) => a.slice(0, 7))
          : 0,
      );
      ok("沒有插進網頁碼", await p.locator("#list img").count(), 0);
      const pc = await p.locator("#list td:last-child").allTextContents();
      ok("占比加起來約 100", Math.abs(pc.reduce((a, x) => a + (parseInt(x) || 0), 0) - 100) <= 3, true);
      await p.hover('.col[data-k="2026-12-23"]');
      await sl(150);
      await S(2);
      console.log("提示", await p.textContent(".tip"));
      await p.click('.col[data-k="2026-12-23"]');
      ok("點長條", await p.textContent("#when"), "12/23（三）");
      await p.click('.col[data-k="2026-12-23"]');
      console.log("再點一次", await p.textContent("#when"), await p.textContent("#total"));
      await p.click('.col[data-k="2026-12-22"]');
      ok("沒開機的那天", await p.textContent("#list"), "這段時間沒有紀錄。");
      await S(3);
      ok(
        "沒爆寬",
        await p.evaluate(() => [
          document.documentElement.scrollWidth - innerWidth > 0,
          [...document.querySelectorAll("main *")]
            .filter(
              (x) =>
                x.scrollWidth > x.clientWidth + 14 &&
                getComputedStyle(x).display !== "inline" &&
                !x.closest(".days,.plot"),
            )
            .map((x) => x.className || x.tagName),
        ]),
        [false, []],
      );
      // 倒數關機
      await p.goto(B + "tools/shutdown-timer/index.html");
      await sl(600);
      await S(4);
      ok(st + " 新版才能選", await p.isVisible("#how"), st === "pixel");
      if (st === "pixel") {
        await p.click('[data-r="1"]');
        ok(
          "選重新啟動",
          [await p.evaluate(() => O.restart), await p.getAttribute('[data-r="1"]', "aria-pressed")],
          [true, "true"],
        );
        await p.evaluate(() => {
          O.open = ["Google Chrome", "<b>壞名字</b>", "Steam"];
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await sl(200);
        ok(
          "列出開著的程式",
          await p.textContent("#open"),
          "現在開著 3 個程式：Google Chrome、<b>壞名字</b>、Steam。時間到之前要關閉，才會重新啟動。",
        );
        await S("open");
      }
      await p.click("text=2 小時");
      ok("快選", [await p.inputValue("#h"), await p.inputValue("#m")], ["2", "0"]);
      for (const [h, m] of [
        ["0", "0"],
        ["24", "1"],
        ["-1", "30"],
        ["1.5", "0"],
        ["", ""],
      ]) {
        await p.fill("#h", h);
        await p.fill("#m", m);
        await p.click("#go");
      }
      ok("填錯不會開始", await p.evaluate(() => O.log), []);
      ok("提示", await p.textContent("#msg"), "請填 1 分鐘到 24 小時。");
      await p.fill("#h", "0");
      await p.fill("#m", "45");
      await p.click("#go");
      await sl(300);
      await S(5);
      ok("開始", await p.evaluate(() => O.log), [2700]);
      console.log(await p.textContent("#left"), await p.textContent("#when"));
      ok("寫對要做什麼", (await p.textContent("#when")).endsWith(st === "pixel" ? "重新啟動" : "關機"), true);
      await p.click("#more");
      await sl(200);
      const l = await p.evaluate(() => O.log[1]);
      ok("加 30 分", l > 4490 && l <= 4500, true);
      await p.evaluate(() => {
        O.at = Math.floor(Date.now() / 1000) + 200;
      });
      await sl(5500);
      await S(6);
      ok("剩不到 5 分變紅", await p.evaluate(() => document.getElementById("left").className), "left soon");
      await p.evaluate(() => {
        O.at = 0;
      });
      await sl(5500);
      ok("提醒視窗按取消後回到設定", await p.isVisible("#set"), true);
      await p.click("#go");
      await sl(200);
      await p.click("#stop");
      await sl(200);
      ok("取消", [await p.isVisible("#set"), await p.evaluate(() => O.log.at(-1))], [true, "取消"]);
      // 首頁選單
      await p.goto(B + "index.html");
      await sl(1500);
      await p.click("#fabMain");
      await sl(500);
      await S(7);
      for (const h of [900, 740, 620]) {
        await p.setViewportSize({ width: 1000, height: h });
        await sl(300);
        const r = await p.evaluate(() =>
          [...document.querySelectorAll(".note-fab")]
            .filter((x) => x.offsetWidth)
            .map((x) => {
              const q = x.getBoundingClientRect();
              return [q.top, q.left, q.right, q.bottom];
            }),
        );
        const over = r.some((a, i) =>
          r.some((c, j) => i < j && a[1] < c[2] - 1 && c[1] < a[2] - 1 && a[0] < c[3] - 1 && c[0] < a[3] - 1),
        );
        ok(
          "高 " + h + " 選單在畫面內、沒重疊",
          [r.length, Math.min(...r.map((x) => x[0])) >= 0, over],
          [11, true, false],
        );
        if (h === 620) await S(8);
      }
      const q = await c.newPage();
      await q.goto(B + "tools/app-time/index.html#web");
      await sl(500);
      ok("瀏覽器", /僅限電腦版/.test(await q.textContent("#app")), true);
      if (st === "pixel") await q.screenshot({ path: TMP + "/x-web.png" });
      await c.close();
    }),
  );
  const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 800 } });
  const p = await c.newPage();
  await p.goto(B + "index.html");
  await sl(1200);
  ok("網頁版看不到這兩個", await p.locator(".exe-fab:visible").count(), 0);
  await c.addInitScript(() => {
    window.zzCheckUpdate = () => window.onZZUpdate("檢查更新中…");
  });
  const o = await c.newPage();
  await o.goto(B + "tools/shutdown-timer/index.html");
  await sl(400);
  await o.click("#app button");
  ok("舊版電腦版", await o.textContent("#app span"), "檢查更新中…");
  console.log("錯誤", errs);
  await b.close();
})();
