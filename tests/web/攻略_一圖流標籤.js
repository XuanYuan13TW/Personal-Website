// 一圖流的標籤按鈕：選了寫進網址、貼網址直接篩好、兩橫排、每張圖都有標籤、點了會篩、再點取消、跟搜尋一起用
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/", page = process.env.PAGE || "swordofjustice-infographics.html";
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (n, v, x = "") => { console.log((v ? "OK " : "壞 ") + n, x); if (!v) bad++; };
  for (const [name, w, style] of [["手機", 360, "pixel"], ["電腦", 1300, "normal"]]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, serviceWorkers: "block" });
    await c.addInitScript((s) => (localStorage.zzStyle = s), style);
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    const p = await c.newPage();
    p.on("pageerror", (e) => ok("沒有錯誤", false, e.message));
    await p.goto(base + page);
    await p.waitForTimeout(500);
    const vis = () => p.$$eval("#infoGrid a", (a) => a.filter((x) => x.offsetParent).length);
    const tag = (t) => p.click(`#infoTags a:text-is("${t}")`);
    const all = await p.$$eval("#infoGrid a", (a) => a.length);
    const rows = await p.$$eval("#infoTags > nav", (d) => d.map((x) => [...x.children].map((y) => y.textContent).join(",")));
    ok(name + " 兩橫排", rows[0] === "素問" && rows[1] === "3.1.1,3.1.2", rows.join(" / "));
    ok(name + " 每張圖都有按鈕上的標籤", await p.evaluate(() => { const t = [...document.querySelectorAll("#infoTags a")].map((x) => x.textContent); return [...document.querySelectorAll("#infoGrid a")].every((a) => a.dataset.tags && a.dataset.tags.split(" ").every((x) => t.includes(x))); }));
    const hash = () => p.evaluate(() => location.hash);
    await tag("素問");
    ok(name + " 網址有 #sylph", (await hash()) === "#sylph");
    await tag("3.1.1");
    ok(name + " 網址有兩個標籤", (await hash()) === "#sylph-3.1.1");
    ok(name + " 素問加 3.1.1", (await vis()) === all, await vis());
    await p.fill("#toolSearch", "天問");
    ok(name + " 再搜尋天問", (await vis()) === 1);
    await p.fill("#toolSearch", "");
    await tag("3.1.2");
    ok(name + " 3.1.2 還沒有圖", (await vis()) === 0 && (await p.isVisible("#noResultMsg")) && (await p.isVisible("#infoTags")) && (await p.$$("#infoTags .active")).length === 2);
    await tag("3.1.2");
    await tag("素問");
    ok(name + " 取消後全部出現", (await vis()) === all && !(await p.isVisible("#noResultMsg")));
    ok(name + " 取消後網址乾淨", !p.url().includes("#") && p.url().endsWith(page), p.url());
    for (const [h, n, act] of [["#sylph-3.1.1", all, "素問,3.1.1"], ["#3.1.2", 0, "3.1.2"], ["#sylph", all, "素問"], ["#亂打", all, ""]]) {
      const q = await c.newPage();
      await q.goto(base + page + h);
      await q.waitForTimeout(400);
      const got = await q.evaluate(() => [[...document.querySelectorAll("#infoGrid a")].filter((x) => x.offsetParent).length, [...document.querySelectorAll("#infoTags .active")].map((x) => x.textContent).join(",")]);
      ok(name + " 直接開 " + h, got[0] === n && got[1] === act, JSON.stringify(got));
      if (h === "#3.1.2") {
        await q.evaluate(() => (location.hash = "#sylph-3.1.1"));
        await q.waitForTimeout(200);
        ok(name + " 改網址會跟著變", (await q.$$eval("#infoTags .active", (a) => a.length)) === 2);
      }
      await q.close();
    }
    ok(name + " 沒有超出畫面", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tag("素問"); await tag("3.1.1");
    if (process.env.SHOT) await p.screenshot({ path: `/tmp/g${w}.png` });
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
