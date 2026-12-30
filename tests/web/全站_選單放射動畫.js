// 兩個選單打開時從按鈕放射出來，結束後選項回到原位、按得到；目錄按鈕三條橫線轉成直線。手機點十三工具不能變色閃一下
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/", page = process.env.PAGE || "index.html";
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (n, v, x = "") => {
    console.log((v ? "OK " : "壞 ") + n, x);
    if (!v) bad++;
  };
  const run = async (name, view, style, reduce) => {
    const c = await b.newContext({ viewport: { width: view[0], height: view[1] }, isMobile: view[0] < 900, hasTouch: view[0] < 900, serviceWorkers: "block", reducedMotion: reduce ? "reduce" : "no-preference" });
    await c.addInitScript((s) => (localStorage.zzStyle = s), style);
    const p = await c.newPage();
    p.on("pageerror", (e) => ok("沒有錯誤", false, e.message));
    await p.goto(base + page);
    await p.waitForTimeout(800);
    for (const [btn, items] of [[".menu-toggle", ".nav-links > li"], ["#fabMain", ".note-fab"]]) {
      if (!(await p.isVisible(btn))) continue;
      const first = await p.evaluate(([btn, items]) => {
        document.querySelector(btn).click();
        const m = (r) => [r.left + r.width / 2, r.top + r.height / 2], o = m(document.querySelector(btn).getBoundingClientRect());
        return Math.max(...[...document.querySelectorAll(items)].filter((x) => x.offsetWidth).map((x) => { const q = m(x.getBoundingClientRect()); return Math.hypot(q[0] - o[0], q[1] - o[1]); }));
      }, [btn, items]);
      ok(`${name} ${btn} ${reduce ? "減少動態時不動" : "從按鈕出發"}`, reduce ? first > 60 : first < 8, Math.round(first));
      await p.waitForTimeout(900);
      const end = await p.evaluate((items) => {
        const a = [...document.querySelectorAll(items)].filter((x) => x.offsetWidth), r = a.map((x) => x.getBoundingClientRect());
        let over = 0;
        r.forEach((x, i) => r.forEach((y, j) => { if (i < j && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) over++; }));
        return { over, out: r.filter((x) => x.left < 0 || x.top < 0 || x.right > innerWidth + 1).length, hit: a.every((x, i) => x.contains(document.elementFromPoint(r[i].left + r[i].width / 2, r[i].top + r[i].height / 2))), run: a.filter((x) => x.getAnimations().length).length };
      }, items);
      ok(`${name} ${btn} 結束後在原位`, !end.over && !end.out && end.hit && !end.run, JSON.stringify(end));
      if (btn === ".menu-toggle") {
        const bar = () => p.$eval(".bars i", (x) => { const r = x.getBoundingClientRect(); return r.height > r.width; });
        ok(name + " 打開是直線", await bar());
        await p.click(btn);
        await p.waitForTimeout(500);
        ok(name + " 收起是橫線", !(await bar()) && !(await p.isVisible(".nav-links")));
      } else {
        ok(name + " 沒有點擊變色", await p.$eval(btn, (x) => getComputedStyle(x).webkitTapHighlightColor === "rgba(0, 0, 0, 0)"));
        await p.click(btn);
        await p.waitForTimeout(400);
        ok(name + " 收得起來", await p.$$eval(items, (a) => a.every((x) => +getComputedStyle(x).opacity === 0)));
      }
    }
    await c.close();
  };
  await Promise.all([run("手機", [390, 800], "normal"), run("手機像素", [360, 640], "pixel"), run("電腦", [1500, 900], "normal"), run("視窗縮小", [1000, 700], "pixel"), run("減少動態", [390, 800], "normal", true)]);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
