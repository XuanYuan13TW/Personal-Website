// 惡意內容：每個輸入、存檔、網址參數、匯入檔塞 <img onerror>，不能執行
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const base = "http://localhost:8813/";
const cp = require("child_process");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const X = '"><img src=x onerror="window.__p=1;top.__p=1"><svg onload="window.__p=1">\'';
const pages = cp
  .execSync("cd " + SITE_DIR + " && find tools index.html widget.html feedback.html -name '*.html'")
  .toString()
  .trim()
  .split("\n");
const J = JSON.stringify;
const note = { notes: [{ id: "a", title: X, created: 1, updated: 2, pages: [{ text: X, ink: X }] }] };
const st = {
  zzNotes: J(note),
  zzCalNotes: J({ "2026-12-25": { t: X, b: X }, [X]: { t: X, b: X } }),
  "bill-splitter-v1": J({ people: [X, "b"], expenses: [{ desc: X, amount: 5, payer: X, split: [X, "b"] }] }),
  zzFuel: J({ price: {}, cur: X, cars: [{ id: X, name: X, rec: [{ id: X, d: "2026-12-01", amt: 5, km: 5, g: X }] }] }),
  wxCounty: X,
  wxTown: X,
  zzTheme: X,
  zzAnim: X,
  zzWallCfg: J({ img: "lib:" + X, tint: X, alpha: X, show: {}, v: X }),
  solidWp: J({ c: X, w: X, h: X }),
  solidWpRecent: J([X, X]),
  "bill-quick": J({ t: X, n: X, r: X }),
  "bill-tab": X,
  zzCdSound: J({ sound: X, vol: X }),
  zzPeriod: J({
    setup: { cycle: X, len: X },
    periods: [{ s: "2026-12-01", e: X }],
    days: { "2026-12-01": { flow: X, sym: [X], mood: [X], note: X }, [X]: { note: X } },
    remind: { time: X },
  }),
  "fx-twd": J({ rates: { TWD: 1, USD: X }, time_last_update_unix: X }),
  zzNetCmp: X,
};
(async () => {
  const b = await chromium.launch();
  const jobs = pages.slice();
  const out = [];
  async function w() {
    while (jobs.length) {
      const p = jobs.shift();
      const c = await b.newContext({ serviceWorkers: "block" });
      const g = await c.newPage();
      const er = new Set();
      g.on("pageerror", (e) => er.add((e.stack || e.message).split("\n").slice(0, 2).join(" ").slice(0, 160)));
      await g.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      await g.addInitScript(
        ([st, X]) => {
          for (const k in st) localStorage.setItem(k, st[k]);
          window.ZZ13App = {
            getAlarms: () =>
              JSON.stringify({
                alarms: [{ id: 1, h: 7, m: 0, days: [1], on: true, label: X, sound: X, snooze: 5 }],
                sounds: [{ id: X, name: X }],
                next: { when: X, label: X },
                vol: 80,
              }),
            setAlarms: (j) => ZZ13App.getAlarms(),
            previewRing() {},
            stopRing() {},
            setPeriodRemind() {},
            setTheme() {},
            setCalNotes() {},
            saveNotes() {},
            setWeatherPlace() {},
            netUsage: () => JSON.stringify({ ok: true, list: [{ name: X, rx: 5, tx: 5 }] }),
          };
          window.zzNetProcs = () =>
            Promise.resolve({ procs: [{ name: X, conns: 1, rx: 5, tx: 5 }], stats: true, engine: X });
        },
        [st, X],
      );
      for (const h of [
        "",
        "?q=" + encodeURIComponent(X) + "#" + encodeURIComponent(X),
        "#n=a&p=" + encodeURIComponent(X),
        "#cal=2026-12-25&edit",
      ]) {
        await g.goto(base + encodeURI(p) + h).catch(() => {});
        await sleep(250);
        await g
          .evaluate(async (X) => {
            for (const e of document.querySelectorAll("input,textarea")) {
              if (/file|checkbox|radio|range|color|number|date|time/.test(e.type)) continue;
              e.value = X;
              e.dispatchEvent(new Event("input", { bubbles: true }));
              e.dispatchEvent(new Event("change", { bubbles: true }));
              e.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
            }
            for (const b of [...document.querySelectorAll("main button, .tabs button, #calListBtn, .cal-day")].slice(
              0,
              60,
            )) {
              try {
                b.click();
              } catch (e) {}
            }
            await new Promise((r) => setTimeout(r, 200));
          }, X)
          .catch(() => {});
        if (await g.evaluate(() => window.__p).catch(() => 0)) out.push("!! 會執行：" + p + h.slice(0, 20));
      }
      if (er.size) out.push(p + " 錯誤：" + [...er].join(" || "));
      await c.close();
    }
  }
  await Promise.all([w(), w(), w()]);
  await b.close();
  console.log(out.join("\n") || "全部沒有執行");
  console.log("頁數", pages.length);
})();
