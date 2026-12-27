// 每個工具實際操作一次
const { SITE_DIR } = require("./lib/paths");
const { chromium, devices } = require("playwright");
const base = "http://localhost:8813/";
const fs = require("fs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
(async () => {
  const b = await chromium.launch();
  const T = async (name, url, fn, o = {}) => {
    const c = await b.newContext({
      serviceWorkers: "block",
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
      ...o,
    });
    const p = await c.newPage();
    const er = [];
    p.on("pageerror", (e) => er.push(e.message));
    try {
      if (/App/.test(name))
        await p.addInitScript(() => {
          window.calls = [];
          let st = { alarms: [], vol: 80 };
          window.ZZ13App = {
            getAlarms: () => JSON.stringify(st),
            setAlarms: (j) => {
              calls.push(j);
              Object.assign(st, JSON.parse(j));
              return JSON.stringify(st);
            },
            stopRing() {},
            previewRing() {},
            setPeriodRemind() {},
            setTheme() {},
          };
        });
      await p.goto(base + url);
      await sleep(300);
      const r = await fn(p, c);
      R.push([name, String(r), er.join("|")]);
    } catch (e) {
      R.push([name, "ERR " + e.message.split("\n").slice(0, 2).join(" "), er.join("|")]);
    }
    await c.close();
  };
  const png = fs.readFileSync(SITE_DIR + "/images/favicon.png");
  await Promise.all(
    [
      T("首頁碼錶", "index.html", async (p) => {
        const s = await p.evaluate(() =>
          [...document.querySelectorAll("button")]
            .filter((b) => /開始|歸零|停止|分段|計次/.test(b.textContent))
            .map((b) => b.id + ":" + b.textContent.trim())
            .join(","),
        );
        await p.click("#swStart, #swGo");
        await sleep(1200);
        const t = await p.evaluate(() =>
          (document.getElementById("swTime") || document.querySelector(".stopwatch")).textContent.trim().slice(0, 14),
        );
        return t + " [" + s + "]";
      }),
      T("首頁倒數", "index.html", async (p) => {
        await p.evaluate(() => {
          const i = document.querySelectorAll("#cdInputs input");
          i[2].value = 2;
          i[2].dispatchEvent(new Event("input", { bubbles: true }));
        });
        await p.click("#cdStart");
        await sleep(2600);
        return p.evaluate(
          () =>
            document.getElementById("cdTime").textContent +
            " " +
            document.querySelector(".countdown").className +
            " 按鈕:" +
            document.getElementById("cdStart").textContent,
        );
      }),
      T("首頁月曆翻頁和備註", "index.html", async (p) => {
        await p.click("#calNext");
        await p.evaluate(() => document.querySelectorAll(".cal-day")[2].click());
        await p.click(".tip-btns button");
        await p.fill(".tip-title", "測試");
        await p.click(".tip-btns .main");
        await p.click("#calToday");
        await p.click("#calListBtn");
        const t = await p.evaluate(() => document.getElementById("calListBody").textContent);
        await p.click(".cl-item");
        await sleep(600);
        return t + "／" + (await p.evaluate(() => document.getElementById("calTip").textContent.slice(0, 40)));
      }),
      T("首頁天氣換地點", "index.html", async (p) => {
        await p.waitForFunction(() => document.getElementById("wxCounty").options.length > 5);
        await p.selectOption("#wxCounty", "臺南市");
        await sleep(200);
        return p.evaluate(
          () =>
            document.getElementById("wxTown").value +
            " " +
            document.getElementById("wxTemp").textContent +
            "° 週 " +
            document.querySelectorAll("#wxWeek>div").length +
            " 時 " +
            document.querySelectorAll("#wxHours>div").length,
        );
      }),
      T("匯出再匯入設定", "index.html", async (p) => {
        await p.evaluate(() => {
          localStorage.zzCalNotes = JSON.stringify({ "2026-12-30": { t: "匯出", b: "" } });
        });
        await p.reload();
        const id = await p.evaluate(() => {
          const b = [...document.querySelectorAll("button,a")].find(
            (x) => /匯出|設定檔|備份/.test(x.textContent) && x.id !== "cfgExport",
          );
          return b ? b.id : "";
        });
        await p.evaluate(() => (document.getElementById("cfgMask").hidden = false));
        await p.fill("#cfgName", "t");
        const [d] = await Promise.all([
          p.waitForEvent("download"),
          p.evaluate(() => document.getElementById("cfgExport").click()),
        ]);
        const f = await d.path();
        const txt = fs.readFileSync(f, "utf8");
        await p.evaluate(() => localStorage.removeItem("zzCalNotes"));
        await p.setInputFiles("#cfgFile", { name: "t.txt", mimeType: "text/plain", buffer: Buffer.from(txt) });
        await sleep(600);
        const ask = await p.$(".zz-ask .ok");
        if (ask) await ask.click();
        await sleep(1500);
        return id + " " + d.suggestedFilename() + " → " + (await p.evaluate(() => localStorage.zzCalNotes));
      }),
      T("分帳", "tools/bill-splitter/index.html", async (p) =>
        p.evaluate(() => [...document.querySelectorAll("button")].length + " 鈕 " + document.title),
      ),
      T("工作日", "tools/workday-calculator/index.html", async (p) => {
        await p.fill("#days", "5");
        await sleep(100);
        return p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " ").slice(0, 150));
      }),
      T("匯率（連不到時）", "tools/currency-converter/index.html", async (p) => {
        await sleep(1500);
        return p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " ").slice(0, 160));
      }),
      T("加油金", "tools/fuel/index.html", async (p) =>
        p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " ").slice(0, 200)),
      ),
      T("圖片縮放下載", "tools/image-resizer/index.html", async (p) => {
        await p.setInputFiles('input[type="file"]', { name: "a.png", mimeType: "image/png", buffer: png });
        await sleep(500);
        const bt = await p.evaluate(() =>
          [...document.querySelectorAll("button")].map((b) => b.id + ":" + b.textContent.trim().slice(0, 8)).join(","),
        );
        const [d] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.click("#go, #run, #start")]);
        return d.suggestedFilename() + " " + bt;
      }),
      T("字幕圖下載", "tools/image-subtitle-card/index.html", async (p) => {
        await p.setInputFiles("#imgInput", { name: "a.png", mimeType: "image/png", buffer: png });
        await sleep(500);
        await p.fill("#textInput", "測試");
        const [d] = await Promise.all([p.waitForEvent("download"), p.click("#downloadBtn")]);
        return d.suggestedFilename() + " " + fs.statSync(await d.path()).size;
      }),
      T("QR 產生和下載和讀回", "tools/qr-code/index.html", async (p) => {
        await p.evaluate(() => {
          const i = document.querySelector(
            "#tab-generate input[type=text], .tab-content.active input, .tab-content.active textarea",
          );
          i.value = "https://example.com/測試";
          i.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await sleep(800);
        const [d] = await Promise.all([p.waitForEvent("download"), p.evaluate(() => downloadQR("png"))]);
        const buf = fs.readFileSync(await d.path());
        await p.evaluate(() => document.querySelectorAll(".tab-btn")[1].click());
        await p.setInputFiles("#scan-file-input", { name: "q.png", mimeType: "image/png", buffer: buf });
        await sleep(1500);
        return d.suggestedFilename() + " → " + (await p.inputValue("#decoded-text"));
      }),
      T("純色桌布下載", "tools/solid-wallpaper/index.html", async (p) => {
        const bt = await p.evaluate(() =>
          [...document.querySelectorAll("button")].map((b) => b.id + ":" + b.textContent.trim().slice(0, 8)).join(","),
        );
        const id = await p.evaluate(() => {
          const b = [...document.querySelectorAll("button")].find((x) => /下載|存/.test(x.textContent));
          return b && b.id;
        });
        const [d] = await Promise.all([p.waitForEvent("download", { timeout: 20000 }), p.click("#" + id)]);
        return d.suggestedFilename() + " " + bt;
      }),
      T("取色器", "tools/color-picker/index.html", async (p) => {
        await p.setInputFiles('input[type="file"]', { name: "a.png", mimeType: "image/png", buffer: png });
        await sleep(400);
        const c = await p.$("canvas");
        const r = await c.boundingBox();
        await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
        await sleep(200);
        return p.evaluate(() => (document.body.innerText.match(/#[0-9A-F]{6}/gi) || []).slice(0, 3).join(" "));
      }),
      T("DC 文字顏色複製", "tools/discord-text-format/DC-text-color.html", async (p, c) => {
        await c.grantPermissions(["clipboard-read", "clipboard-write"]);
        await p.evaluate(() => {
          const t = document.getElementById("textarea");
          t.innerHTML = "abc";
          t.focus();
          getSelection().selectAllChildren(t);
        });
        await p.click('[data-ansi="31"]');
        await p.focus("#textarea");
        await p.keyboard.press("End");
        await p.keyboard.press("Enter");
        await p.keyboard.type("第二行");
        await p.click(".button.copy");
        return JSON.stringify(await p.evaluate(() => navigator.clipboard.readText()));
      }),
      T("全形半形", "tools/text-converter/index.html", async (p) => {
        await p.fill("#input", "ＡＢＣ　１２３");
        await p.click('[data-mode="fw2hw"]');
        return p.inputValue("#output");
      }),
      T("月經日記（App）", "tools/period-diary/index.html", async (p) =>
        p.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 120)),
      ),
      T(
        "鬧鐘（App）新增",
        "tools/alarm/index.html",
        async (p) => {
          await p.click("#add");
          await p.fill("#edTime", "06:45");
          await p.click("#edSave");
          await sleep(200);
          return p.evaluate(
            () => document.getElementById("list").innerText.replace(/\s+/g, " ") + " " + calls.join(",").slice(0, 120),
          );
        },
        {},
      ),
      T("網路檢測", "tools/net-check/index.html", async (p) =>
        p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " ").slice(0, 120)),
      ),
      T("桌面精靈碼錶倒數通知程式", "widget.html", async (p) => {
        await p.evaluate(() => {
          window.L = [];
          window.widgetBusy = (v) => L.push(v);
        });
        await p.click("#swGo");
        await sleep(100);
        await p.click("#swGo");
        await p.click("#swStop");
        await p.click('.tabs button[data-p="cd"]');
        await p.fill("#cdS", "1");
        await p.click("#cdGo");
        await sleep(1500);
        await p.click("#cdReset");
        return p.evaluate(() => L.join(","));
      }),
      T("回饋頁", "feedback.html", async (p) =>
        p.evaluate(() => document.querySelectorAll("form textarea, textarea").length + " 欄 " + document.title),
      ),
    ].map((x) => x),
  );
  await b.close();
  for (const r of R) console.log(r[0] + "：" + r[1] + (r[2] ? "  !!錯誤 " + r[2] : ""));
})();
