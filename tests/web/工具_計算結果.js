// 剩下的工具：操作後比對正確答案
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const base = "http://localhost:8813/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
(async () => {
  const b = await chromium.launch();
  const T = async (name, url, fn, init) => {
    const c = await b.newContext({
      serviceWorkers: "block",
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const p = await c.newPage();
    const er = [];
    p.on("pageerror", (e) => er.push(e.message));
    if (init) await init(p, c);
    try {
      await p.goto(base + url);
      await sleep(300);
      R.push([name, String(await fn(p, c)), er.join("|")]);
    } catch (e) {
      R.push([name, "ERR " + e.message.split("\n").slice(0, 3).join(" "), er.join("|")]);
    }
    await c.close();
  };
  await Promise.all([
    T("分帳明細 A付300三人分 → B,C各付100", "tools/bill-splitter/index.html", async (p) => {
      await p.click("#tabDetail");
      for (const n of ["A", "B", "C"]) {
        await p.fill("#newPerson", n);
        await p.keyboard.press("Enter");
      }
      await p.click("#addExpense");
      await p.fill(".expense input[type=number]", "300");
      return p.evaluate(() => [...document.querySelectorAll(".settle li")].map((x) => x.textContent).join("，"));
    }),
    T("快速均分 1000/3 進位", "tools/bill-splitter/index.html", async (p) => {
      await p.fill("#qTotal", "1000");
      await p.fill("#qPeople", "3");
      await p.selectOption("#qRound", "1-ceil");
      return p.evaluate(
        () => document.getElementById("qEach").textContent + " " + document.getElementById("qNote").textContent,
      );
    }),
    T(
      "匯率 100 TWD（假匯率 USD .03）點列換基準",
      "tools/currency-converter/index.html",
      async (p) => {
        await sleep(300);
        await p.fill("#amount", "100");
        await p.evaluate(() =>
          [...document.querySelectorAll("#rows tr")].find((t) => /USD/.test(t.textContent)).click(),
        );
        return p.evaluate(
          () =>
            document.getElementById("amount").value +
            " " +
            document.getElementById("base").value +
            " → " +
            document.querySelector("#rows tr").innerText.replace(/\s+/g, " ") +
            " " +
            document.getElementById("status").textContent,
        );
      },
      async (p) =>
        p.route("**/v6/latest/TWD", (r) =>
          r.fulfill({
            json: { result: "success", time_last_update_unix: 1798070000, rates: { TWD: 1, USD: 0.03, JPY: 4.7 } },
          }),
        ),
    ),
    T("加油兩筆油耗（300km/1000元/32.7）=9.8", "tools/fuel/index.html", async (p) => {
      for (const [d, a, k] of [
        ["2026-12-01", 1000, 1000],
        ["2026-12-10", 1000, 1300],
      ]) {
        await p.fill("#fDate", d);
        await p.fill("#fAmt", "" + a);
        await p.fill("#fKm", "" + k);
        await p.click("#fSave");
        await sleep(100);
      }
      return p.evaluate(
        () =>
          document.getElementById("cNow").textContent + " km/L，每公里 " + document.getElementById("cNowM").textContent,
      );
    }),
    T(
      "月經日記設定到預測（12/1 週期28 → 12/29）",
      "tools/period-diary/index.html",
      async (p) => {
        await p.fill("#suLast", "2026-12-01");
        await p.click("#suGo");
        await sleep(200);
        const h = await p.evaluate(() => document.getElementById("nextInfo").innerText.replace(/\s+/g, " "));
        for (const g of ["cal", "day", "stat", "set"]) {
          await p.click('.tabs button[data-pg="' + g + '"]');
          await sleep(60);
        }
        return h + " 提醒 " + (await p.evaluate(() => calls.pop()));
      },
      async (p) =>
        p.addInitScript(() => {
          window.calls = [];
          window.ZZ13App = { setPeriodRemind: (j) => calls.push(j), setTheme() {} };
        }),
    ),
    T("工作日 12/31 起 1 天 → 1/4（1/1 放假）", "tools/workday-calculator/index.html", async (p) => {
      await p.fill("#custom-start", "2026-12-31");
      await p.fill("#custom-days", "1");
      return p.evaluate(() => document.getElementById("custom-date").textContent);
    }),
    T("字數檢查等選單每一頁都開得到", "tools.html", async (p) =>
      p.evaluate(async () => {
        const a = [
          ...new Set(
            [...document.querySelectorAll("a[href]")].map((x) => x.href).filter((h) => h.startsWith(location.origin)),
          ),
        ];
        const bad = [];
        await Promise.all(
          a.map(async (h) => {
            const r = await fetch(h, { method: "HEAD" });
            if (!r.ok) bad.push(h);
          }),
        );
        return a.length + " 個連結，壞的：" + bad.join(",");
      }),
    ),
    T("圖片縮放尺寸", "tools/image-resizer/index.html", async (p) => {
      await p.setInputFiles('input[type="file"]', SITE_DIR + "/images/favicon.png");
      await sleep(500);
      await p.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((x) => /800/.test(x.textContent));
        b.click();
      });
      const [d] = await Promise.all([p.waitForEvent("download"), p.click("#run")]);
      const { execSync } = require("child_process");
      return (
        d.suggestedFilename() +
        " " +
        execSync("file -b '" + (await d.path()) + "'")
          .toString()
          .trim()
          .slice(-60)
      );
    }),
    T("色碼表複製", "tools/color-chart/index.html", async (p, c) => {
      await c.grantPermissions(["clipboard-read", "clipboard-write"]);
      await p.evaluate(() => {
        const e = [...document.querySelectorAll("body *")].find(
          (x) => !x.children.length && /^#[0-9A-F]{6}$/i.test(x.textContent.trim()),
        );
        window.want = e.textContent.trim();
        e.click();
      });
      await sleep(200);
      return p.evaluate(async () => want + " → " + (await navigator.clipboard.readText()));
    }),
    T(
      "鬧鐘編輯與刪除",
      "tools/alarm/index.html",
      async (p) => {
        await p.click("#add");
        await p.fill("#edTime", "06:45");
        await p.click("#edSave");
        await sleep(200);
        const n1 = await p.evaluate(() => st.alarms.length);
        await p.evaluate(() => {
          const e = document.querySelector("#list .edit, #list [data-edit], #list > *");
          (e.querySelector("button:not(.sw)") || e).click();
        });
        await sleep(200);
        const del = await p.evaluate(() => {
          const b = document.getElementById("edDel");
          return b ? (b.click(), 1) : 0;
        });
        await sleep(200);
        await p.evaluate(() => document.querySelector(".zz-ask .ok")?.click());
        await sleep(300);
        return "新增後 " + n1 + "，刪除後 " + (await p.evaluate(() => st.alarms.length)) + " (刪除鈕" + del + ")";
      },
      async (p) =>
        p.addInitScript(() => {
          window.st = { alarms: [], vol: 80 };
          window.ZZ13App = {
            getAlarms: () => JSON.stringify(st),
            setAlarms: (j) => {
              Object.assign(st, JSON.parse(j));
              return JSON.stringify(st);
            },
            stopRing() {},
            previewRing() {},
            setTheme() {},
          };
        }),
    ),
  ]);
  await b.close();
  for (const r of R) console.log(r[0] + "：" + r[1] + (r[2] ? "  !!錯誤 " + r[2] : ""));
})();
