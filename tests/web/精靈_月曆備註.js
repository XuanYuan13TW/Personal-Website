// 精靈月曆備註：新增、修改、刪除、跟首頁同步、不互相蓋掉、擋切換、存不進去
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(),
    B = "http://localhost:8813/",
    sl = (t) => new Promise((r) => setTimeout(r, t));
  const errs = [];
  const bad = [];
  const ok = (n, v, w) => {
    const g = JSON.stringify(v) === JSON.stringify(w);
    console.log(g ? "OK" : "不對", n, g ? "" : JSON.stringify(v) + " 要 " + JSON.stringify(w));
  };
  await Promise.all(
    ["pixel", "normal"].map(async (st) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: { width: 300, height: 480 },
        deviceScaleFactor: 2,
      });
      await c.addInitScript((s) => {
        localStorage.zzStyle = s;
        localStorage.zzTheme = "blackgold";
      }, st);
      const log = [];
      const w = await c.newPage();
      await w.exposeFunction("widgetBusy", (x) => {
        log.push(x);
      });
      w.on("pageerror", (e) => errs.push(e.message));
      await w.goto(B + "widget.html");
      await w.click("[data-p=cal]");
      await sl(500);
      const h = await c.newPage();
      h.on("pageerror", (e) => errs.push(e.message));
      await h.setViewportSize({ width: 1280, height: 900 });
      await h.goto(B + "index.html");
      await sl(1500);
      const N = () => w.evaluate(() => JSON.parse(localStorage.zzCalNotes || "{}"));
      const day = (n) => w.locator("#calDays button").nth(n - 1);
      const T = await w.evaluate(() =>
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date()),
      );
      const D = +T.slice(8),
        M = T.slice(0, 8);
      const S = (n) => w.screenshot({ path: `${TMP}/m-${st}-${n}.png` });
      ok(st + " 空白時的說明", await w.textContent("#calInfo"), "點日期寫備註");
      await day(D).click();
      await S(0);
      ok("游標在標題", await w.evaluate(() => document.activeElement.id), "memoT");
      await w.click("#memoSave");
      ok(
        "沒標題不能存",
        (await w.getAttribute("#memoT", "placeholder")) + Object.keys(await N()).length,
        "請先輸入標題0",
      );
      await w.keyboard.type("看牙醫");
      await w.keyboard.press("Enter");
      await w.keyboard.type("下午三點\n帶健保卡");
      await S(1);
      ok("寫到一半算在用", log.at(-1), true);
      await w.click("#memoSave");
      await sl(300);
      ok("存好了", (await N())[T], { t: "看牙醫", b: "下午三點\n帶健保卡" });
      ok("用完", log.at(-1), false);
      ok("今天的備註", await w.textContent("#calInfo"), "今天：看牙醫");
      ok("首頁馬上看到", await h.textContent(".cal-day.today .memo"), "看牙醫");
      await S(2);
      // 首頁另外新增一則，精靈跟著有藍點，再從精靈改，首頁的不會不見
      await h.click('.cal-day[data-key="' + M + '10"]');
      await h.click(".tip-btns button");
      await h.fill(".tip-title", "首頁寫的");
      await h.click(".tip-btns .main");
      await sl(300);
      ok("精靈有藍點", await day(10).evaluate((e) => e.classList.contains("memo")), true);
      await day(D).click();
      await h.click('.cal-day[data-key="' + M + '11"]');
      await h.click(".tip-btns button");
      await h.fill(".tip-title", "同時寫的");
      await h.click(".tip-btns .main");
      await sl(200);
      await w.fill("#memoT", "改時間");
      await w.keyboard.press("Control+Enter");
      await sl(300);
      ok(
        "三則都在",
        Object.values(await N())
          .map((x) => x.t)
          .sort(),
        ["首頁寫的", "改時間", "同時寫的"].sort(),
      );
      await day(D).click();
      await w.fill("#memoT", "不要存");
      await w.keyboard.press("Escape");
      ok("取消不會存", (await N())[T].t, "改時間");
      await day(D).click();
      await w.click("#memoDel");
      await sl(300);
      ok(
        "刪除",
        Object.values(await N())
          .map((x) => x.t)
          .sort(),
        ["首頁寫的", "同時寫的"].sort(),
      );
      await h.click(".live-clock");
      await sl(200);
      ok("首頁也刪了", await h.locator(".cal-day.today .memo").count(), 0);
      await day(10).click();
      ok("沒有備註的日子沒有刪除鈕（10 號有）", await w.isVisible("#memoDel"), true);
      await w.click("#memoBack");
      await day(12).click();
      ok("12 號沒有刪除鈕", await w.isVisible("#memoDel"), false);
      ok("節日", await w.textContent("#memoDay"), "週末假日");
      await w.fill("#memoT", "<img src=x onerror=alert(1)>");
      await w.click("#memoSave");
      await sl(200);
      ok("標題有網頁碼也照字顯示", await w.locator("#p-cal img").count(), 0);
      await day(D).click();
      await w.fill("#memoT", "今天");
      await w.click("#memoSave");
      await sl(200);
      await S(3);
      // 空間滿：留在編輯畫面
      await day(13).click();
      await w.fill("#memoT", "存不進去");
      await w.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException("x", "QuotaExceededError");
        };
      });
      await w.click("#memoSave");
      await sl(200);
      ok("空間滿時字還在", [await w.inputValue("#memoT"), await w.locator(".zz-say").count()], ["存不進去", 1]);
      const o = await w.evaluate(
        () => [...document.querySelectorAll("#memo *")].filter((x) => x.scrollWidth > x.clientWidth + 1).length,
      );
      ok("沒有爆寬", o, 0);
      await c.close();
    }),
  );
  console.log("錯誤", errs);
  await b.close();
})();
