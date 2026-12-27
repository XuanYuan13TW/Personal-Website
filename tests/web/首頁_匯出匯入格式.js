const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const b = await chromium.launch();
  const R = [];
  const ok = (n, v, x) => R.push((v ? "OK " : "BAD ") + n + (x !== undefined ? " " + x : ""));
  const U = "http://localhost:8813/";
  const mk = async (app) => {
    const c = await b.newContext();
    if (app)
      await c.addInitScript(() => {
        window.__app = window.top.__app || (window.top.__app = []);
        window.ZZ13App = new Proxy(
          {},
          {
            get: (t, k) =>
              k === "then"
                ? undefined
                : (...a) => {
                    window.top.__app.push([String(k), String(a[0]).slice(0, 80)]);
                    const n = JSON.parse(localStorage.getItem("__calls") || "[]");
                    n.push(String(k));
                    if (n.length < 400) localStorage.setItem("__calls", JSON.stringify(n));
                    return "";
                  },
            has: () => true,
          },
        );
      });
    const p = await c.newPage();
    p.on("pageerror", (e) => R.push("ERR " + e.message));
    return p;
  };
  const imp = async (p, o) => {
    await p.setInputFiles("#cfgFile", {
      name: "a.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(typeof o === "string" ? o : JSON.stringify(o)),
    });
    await p.waitForTimeout(250);
    const y = p.locator("button:visible", { hasText: /^匯入$/ });
    if (await y.count()) await y.last().click();
  };
  // 匯出格式
  let p = await mk();
  await p.goto(U + "index.html");
  await p.waitForTimeout(800);
  const exp = await p.evaluate(() => {
    localStorage.setItem("zzCalNotes", '{"2026-12-25":{"t":"a","b":""}}');
    localStorage.setItem("keep", "me");
    return 1;
  });
  let dl = null;
  p.on("download", (d) => (dl = d));
  p.on("dialog", (d) => d.accept());
  await p.evaluate(() => (document.getElementById("cfgFab").click(), document.getElementById("cfgExport").click()));
  await p.waitForTimeout(800);
  let o = dl
    ? JSON.parse(
        fs
          .readFileSync(await dl.path(), "utf8")
          .replace(/^\uFEFF/, "")
          .replace(/^[^{]*/, ""),
      )
    : null;
  ok("匯出", !!o, o && Object.keys(o));
  fs.writeFileSync(TMP + "/exp.json", JSON.stringify(o));
  // 滿的時候
  await p.evaluate(() => {
    localStorage.setItem("zzNotes", "OLD");
    localStorage.setItem("fill", "x".repeat(4.6e6));
  });
  const before = await p.evaluate(() =>
    JSON.stringify(
      Object.entries(localStorage)
        .map(([k, v]) => [k, v.length, v.slice(0, 50)])
        .sort(),
    ),
  );
  const big = JSON.parse(JSON.stringify(o));
  big.data = { zzCalNotes: '{"new":1}', zzNotes: "N".repeat(9e5), zzOther: "q" };
  await imp(p, big);
  await p.waitForTimeout(1500);
  const after = await p.evaluate(() =>
    JSON.stringify(
      Object.entries(localStorage)
        .map(([k, v]) => [k, v.length, v.slice(0, 50)])
        .sort(),
    ),
  );
  ok("放不下時完全不動", before === after, after === before ? "" : before + " | " + after);
  const M = (q) => q.evaluate(() => document.getElementById("cfgMsg").textContent);
  ok("訊息", true, await M(p));
  // 換掉大的舊資料：先移除才放得下
  const swap = JSON.parse(JSON.stringify(o));
  swap.data = { fill: "y".repeat(4.7e6), zzCalNotes: '{"z":1}' };
  await imp(p, swap);
  await p.waitForTimeout(500);
  ok("訊息2", true, await M(p));
  await p.waitForTimeout(2000);
  ok("大資料換大資料", await p.evaluate(() => localStorage.fill[0] === "y" && localStorage.zzCalNotes === '{"z":1}'));
  for (const bad of ["", "abc", "{}", "[]", "null", '{"data":null}', '{"data":[1]}']) {
    const q = await mk();
    await q.goto(U + "index.html");
    await q.waitForTimeout(300);
    await q.evaluate(() => localStorage.setItem("k", "v"));
    await imp(q, bad);
    await q.waitForTimeout(300);
    ok("壞檔 " + bad, await q.evaluate(() => localStorage.k === "v"));
    await q.context().close();
  }
  // App：匯入後筆記和日記提醒自己交給手機
  const a = await mk(true);
  await a.goto(U + "index.html");
  await a.waitForTimeout(800);
  const ap = JSON.parse(JSON.stringify(o));
  ap.data = { zzCalNotes: '{"2026-12-30":{"t":"hi","b":""}}' };
  const seed = await b.newContext();
  const sp = await seed.newPage();
  await sp.goto(U + "tools/quick-notes/index.html#new");
  await sp.waitForTimeout(1200);
  const k = await a.evaluate(() => {
    localStorage.removeItem("__calls");
    return 1;
  });
  ap.data.zzNotes = JSON.stringify({ notes: [] });
  ap.data.zzPeriod = JSON.stringify({ periods: [{ s: "2026-12-01", e: "2026-12-05" }] });
  await imp(a, ap);
  await a.waitForTimeout(500);
  ok("訊息3", true, await M(a));
  await a.waitForTimeout(3000);
  ok("App 交給手機", true, await a.evaluate(() => [...new Set(JSON.parse(localStorage.__calls || "[]"))].join(",")));
  await a.waitForTimeout(2500);
  ok("重新整理後沒有殘留框架", await a.evaluate(() => !document.querySelector('iframe[src*="quick-notes"]')));
  console.log(R.join("\n"));
  await b.close();
})();
