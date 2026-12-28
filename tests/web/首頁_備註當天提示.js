// 備註當天的提示：桌面精靈時間下面、桌布月曆最上面，刪掉備註就消失
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const B = "http://localhost:8813/",
  W = process.env.WPAGE || "widget.html",
  P = process.env.PAGE || "index.html";
const ok = (n, v) => console.log(v ? "OK" : "不對", n);
const T = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
const LONG = "繳電話費和水費記得帶單子去超商辦理順便領包裹還要買牛奶";
const notes = (t, b) => JSON.stringify({ [T]: { t, b: b || "" }, "2020-01-01": { t: "舊的", b: "" } });
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    ["pixel", "normal"].map(async (st) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 300, height: 540 } });
      await c.addInitScript((s) => {
        localStorage.zzStyle = s;
        window.__zzShared = 1;
      }, st);
      const w = await c.newPage();
      w.on("pageerror", (e) => ok(st + " 錯誤 " + e.message, false));
      await w.goto(B + W);
      ok(st + " 精靈沒備註不顯示", !(await w.isVisible("#todayMemo")));
      const h = await c.newPage();
      await h.goto(B + P);
      await h.evaluate((v) => localStorage.setItem("zzCalNotes", v), notes(LONG, "第二行"));
      await w.waitForSelector("#todayMemo:not([hidden])", { timeout: 5000 });
      ok(st + " 首頁加備註，精靈跟著顯示", (await w.textContent("#todayMemo")) === "今天：" + LONG);
      for (const tab of await w.$$eval(".tabs button[data-p]", (x) => x.map((e) => e.dataset.p))) {
        await w.click(`.tabs button[data-p="${tab}"]`);
        await w.waitForTimeout(250);
        const over = await w.evaluate(() => {
          const d = document.scrollingElement;
          return [d.scrollHeight - innerHeight, d.scrollWidth - innerWidth];
        });
        ok(`${st} 分頁 ${tab} 沒超出 ${over}`, over[0] <= 0 && over[1] <= 0);
        await w.screenshot({ path: `${TMP}/memo-${st}-${tab}.png` });
      }
      await w.click("#todayMemo");
      ok(st + " 點一下打開今天的備註", (await w.inputValue("#memoT")).length > 0);
      await h.evaluate(() => localStorage.setItem("zzCalNotes", "{}"));
      await w.reload();
      ok(st + " 刪掉就消失", !(await w.isVisible("#todayMemo")));
      await c.close();
      for (const [vw, vh] of [[1920, 1080], [1366, 768]]) {
        const c2 = await b.newContext({ serviceWorkers: "block", viewport: { width: vw, height: vh } });
        await c2.addInitScript(
          ([s, n]) => {
            window.__zzWallpaper = true;
            localStorage.zzStyle = s;
            localStorage.zzCalNotes = n;
          },
          [st, notes(LONG, "下午三點前\n帶健保卡")],
        );
        const p = await c2.newPage();
        p.on("pageerror", (e) => ok(st + " 桌布錯誤 " + e.message, false));
        await p.goto(B + P);
        await p.waitForTimeout(1500);
        const r = await p.evaluate(() => {
          const m = document.querySelector(".wall-memo"),
            q = m.getBoundingClientRect(),
            k = document.querySelector(".mini-cal").getBoundingClientRect();
          return { t: m.textContent, in: q.top >= 0 && q.width > 0 && q.right <= k.right + 1, b: k.bottom };
        });
        ok(`${st} 桌布 ${vw} 有提示`, r.t.startsWith("今天：" + LONG) && r.in);
        ok(`${st} 桌布 ${vw} 沒超出螢幕 ${Math.round(r.b)}`, r.b <= vh);
        await p.screenshot({ path: `${TMP}/memo-wall-${st}-${vw}.png` });
        await c2.close();
      }
    }),
  );
  await b.close();
})();
