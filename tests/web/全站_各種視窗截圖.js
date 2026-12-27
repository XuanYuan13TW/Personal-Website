const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const B = "http://localhost:8813/";
  const go = async (st, vp, n, u, f) => {
    const m = vp.width < 600;
    const c = await b.newContext({ viewport: vp, serviceWorkers: "block", isMobile: m, hasTouch: m });
    await c.addInitScript((s) => {
      try {
        localStorage.setItem("zzStyle", s);
      } catch (e) {}
    }, st);
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log(n, e.message));
    p.on("dialog", (d) => d.dismiss());
    try {
      await p.goto(B + u);
      await p.waitForTimeout(700);
      await f(p);
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${TMP}/dlg-${st[0]}-${n}.png` });
    } catch (e) {
      console.log(n, e.message.slice(0, 200));
    }
    await c.close();
  };
  const M = { width: 390, height: 760 },
    D = { width: 1000, height: 760 };
  const st = process.argv[2] || "normal";
  await Promise.all([
    go(st, M, "cfg", "index.html", async (p) => {
      await p.waitForTimeout(1800);
      await p.click("#fabMain");
      await p.waitForTimeout(300);
      await p.evaluate(() =>
        [...document.querySelectorAll(".fab-dial a,.fab-dial button")]
          .find((e) => /匯出設定/.test(e.textContent))
          .click(),
      );
    }),
    go(st, M, "memo", "index.html", async (p) => {
      await p.waitForTimeout(1800);
      await p.evaluate(() => document.querySelector('.cal-days [data-key="2026-12-24"]').click());
      await p.waitForTimeout(200);
      await p.click(".tip-btns button");
    }),
    go(st, M, "list", "index.html", async (p) => {
      await p.waitForTimeout(1800);
      await p.evaluate(() =>
        [...document.querySelectorAll(".cal-btns button")].find((x) => /備註一覽/.test(x.textContent)).click(),
      );
    }),
    go(st, D, "ask", "tools/quick-notes/index.html", async (p) => {
      await p.evaluate(() => {
        window.zzAsk && zzAsk("刪除這則筆記？", "刪除");
      });
    }),
    go(st, D, "alarm", "tools/alarm/index.html", async (p) => {
      await p.evaluate(() => {
        const a = document.querySelector("#add");
        a && a.click();
      });
    }),
    go(st, D, "fuel", "tools/fuel/index.html", async (p) => {
      await p.evaluate(() => {
        const a = [...document.querySelectorAll("*")]
          .filter((e) => !e.children.length)
          .find((e) => /切換車輛/.test(e.textContent));
        a && a.click();
      });
    }),
    go(st, D, "fb", "feedback.html", async (p) => {
      await p.fill("textarea", "測試內容");
    }),
    go(st, M, "menu", "index.html", async (p) => {
      await p.waitForTimeout(1500);
      await p.click(".menu-toggle");
    }),
    go(st, { width: 1100, height: 760 }, "mid", "toolkit.html", async (p) => {
      await p.click(".menu-toggle");
    }),
    go(st, M, "pal", "index.html", async (p) => {
      await p.waitForTimeout(1500);
      await p.click(".zz-theme button");
    }),
  ]);
  await b.close();
})();
