// 三星瀏覽器才出現「畫面太暗」提示，按掉不再出現，換頁、六種配色、兩種風格都不破版
const { chromium } = require("playwright"), BASE = process.env.BASE || "http://localhost:8813/";
const UA = "Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36";
let bad = 0; const ok = (n, v, x) => { console.log((v ? "OK " : "壞 ") + n + (v ? "" : " " + JSON.stringify(x))); if (!v) bad++; };
(async () => {
    const b = await chromium.launch(), T = ".zz-samsung-tip";
    const ctx = async (o, init) => { const c = await b.newContext({ viewport: { width: 360, height: 740 }, userAgent: UA, serviceWorkers: "block", ...o }); await c.route(/^https:/, r => r.abort()); if (init) await c.addInitScript(init); return c; };
    const jobs = [];
    for (const th of ["bluegold", "whitegold", "blackgold", "pinkblack", "greenwhite", "blackred"]) for (const st of ["pixel", "normal"]) jobs.push(async () => {
        const c = await ctx({}, `localStorage.zzTheme="${th}";localStorage.zzStyle="${st}"`), p = await c.newPage(); await p.goto(BASE + "index.html"); await p.waitForSelector(T);
        const r = await p.evaluate(T => { const d = document.querySelector(T), q = d.getBoundingClientRect(), k = d.querySelector("button"), z = k.getBoundingClientRect(); return { l: q.left, r: innerWidth - q.right, t: q.top, over: d.scrollWidth > d.clientWidth, hit: k.contains(document.elementFromPoint(z.x + z.width / 2, z.y + z.height / 2)), bg: getComputedStyle(d).backgroundColor, c: getComputedStyle(d).color }; }, T);
        ok(th + " " + st, r.l >= 0 && r.r >= 0 && r.t > 0 && !r.over && r.hit && r.bg !== r.c, r);
        if (process.env.SHOT) await p.waitForTimeout(4500); if (process.env.SHOT) await p.screenshot({ path: `/tmp/tip-${th}-${st}.png` }); await c.close();
    });
    jobs.push(async () => {
        const c = await ctx(), p = await c.newPage(); await p.goto(BASE + "game-guides.html"); await p.click(T + " button"); ok("按了就關", !await p.$(T));
        await p.goto(BASE + "toolkit.html"); await p.waitForTimeout(300); ok("換頁不再出現", !await p.$(T)); await c.close();
    });
    for (const [n, ua] of [["Chrome 不出現", UA.replace("SamsungBrowser/29.0 ", "")], ["App 不出現", UA + " ZhaiZhaiZai13App/1.0"]]) jobs.push(async () => { const c = await ctx({ userAgent: ua }), p = await c.newPage(); await p.goto(BASE + "index.html"); await p.waitForTimeout(500); ok(n, !await p.$(T)); await c.close(); });
    jobs.push(async () => { const c = await ctx({ viewport: { width: 740, height: 340 } }), p = await c.newPage(); await p.goto(BASE + "index.html"); await p.waitForSelector(T); const t = await p.evaluate(T => document.querySelector(T).getBoundingClientRect().top, T); ok("橫放不超出畫面", t >= 0, t); await c.close(); });
    let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) await jobs[i++](); }));
    await b.close(); process.exit(bad ? 1 : 0);
})();
