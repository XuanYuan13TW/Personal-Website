// 舊網址轉到 xuanyuan13.com，資料一起帶走。用攔截假裝兩個網域，檔案讀本機
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const R = path.resolve(__dirname, "../.."), OLD = "https://xuanyuan13tw.github.io/Personal-Website/", NEW = "https://xuanyuan13.com/";
const T = { html: "text/html;charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", woff2: "font/woff2" };
let fail = 0; const ok = (n, v, x) => { console.log((v ? "OK " : "壞 ") + n + (v ? "" : " " + JSON.stringify(x))); if (!v) fail++; };
(async () => {
    const b = await chromium.launch();
    async function ctx(o = {}) {
        const c = await b.newContext({ serviceWorkers: "block", ...o });
        await c.route("**/*", r => {
            const u = r.request().url().split(/[?#]/)[0], base = u.startsWith(OLD) ? OLD : u.startsWith(NEW) ? NEW : "";
            if (!base) return r.abort();
            let f = path.join(R, decodeURIComponent(u.slice(base.length))); if (f.endsWith("/") || (fs.existsSync(f) && fs.statSync(f).isDirectory())) f = path.join(f, "index.html");
            if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "404" });
            r.fulfill({ body: fs.readFileSync(f), contentType: T[f.split(".").pop()] || "application/octet-stream" });
        });
        return c;
    }
    const seed = async (p, d) => { await p.goto(OLD + "index.html?stay"); await p.evaluate(d => { localStorage.clear(); for (const k in d) localStorage.setItem(k, d[k]); }, d); };
    const get = p => p.evaluate(() => ({ ...localStorage }));
    const D = { zzNotes: JSON.stringify([{ id: 1, t: "測試😀 100% & #1" }]), zzStyle: "normal", zzCalNotes: '{"2027-1-1":"元旦"}' };
    {
        const c = await ctx(), p = await c.newPage(); await seed(p, D);
        ok("?stay 留在舊網址", p.url().startsWith(OLD), p.url());
        await p.goto(OLD + "game-guides.html?a=1#swordofjustice").catch(() => { }); await p.waitForURL(NEW + "**"); await p.waitForLoadState();
        ok("轉到同一頁，標籤還在", p.url() === NEW + "game-guides.html?a=1#swordofjustice", p.url());
        const s = await get(p); ok("資料一樣", Object.keys(D).every(k => s[k] === D[k]), s);
        ok("風格馬上套用", await p.evaluate(() => document.documentElement.dataset.style) === "normal");
        await p.evaluate(() => localStorage.setItem("zzNotes", "[]"));
        await p.goto(OLD).catch(() => { }); await p.waitForURL(NEW + "**"); await p.waitForLoadState();
        ok("第二次不蓋掉新資料", (await get(p)).zzNotes === "[]" && p.url() === NEW, p.url());
        await c.close();
    }
    {
        const c = await ctx(), p = await c.newPage(); await p.goto(OLD + "toolkit.html").catch(() => { }); await p.waitForURL(NEW + "**");
        ok("沒資料也會轉", p.url().startsWith(NEW + "toolkit.html"), p.url().slice(0, 80));
        await c.close();
    }
    {
        const c = await ctx(), p = await c.newPage(); await seed(p, { zzNotes: "字".repeat(300000) }); await p.goto(OLD + "index.html");
        await p.waitForTimeout(500); ok("資料太多就留在舊網址", p.url().startsWith(OLD), p.url().slice(0, 60)); await c.close();
    }
    {
        const c = await ctx(), p = await c.newPage(); let asked = 0; p.on("dialog", d => { asked++; d.dismiss(); });
        await p.goto(NEW + "index.html#zzmove=" + encodeURIComponent(JSON.stringify({ data: { zzNotes: "壞人" }, hash: "" })));
        ok("陌生連結先問，取消就不收", asked === 1 && !(await get(p)).zzNotes && !p.url().includes("zzmove"), [asked, p.url()]); 
        await p.goto(NEW + "index.html?x#zzmove=%E0%A4%A"); ok("壞掉的內容不出錯", !p.url().includes("zzmove"), p.url()); await c.close();
    }
    for (const [n, o, init] of [["App", { userAgent: "Mozilla/5.0 Android ZhaiZhaiZai13App/1.0" }], ["電腦版", {}, () => { window.chrome = window.chrome || {}; chrome.webview = { postMessage() { }, addEventListener() { } }; }]]) {
        const c = await ctx(o); if (init) await c.addInitScript(init); const p = await c.newPage(); await p.goto(OLD + "index.html"); await p.waitForTimeout(500);
        ok(n + "不轉", p.url().startsWith(OLD), p.url()); await c.close();
    }
    {   // 每一頁都會轉到對的位置
        const c = await ctx(), p = await c.newPage(), list = require("child_process").execSync("git -c core.quotepath=off ls-files '*.html'", { cwd: R }).toString().trim().split("\n").filter(f => !/^(scripts|audio-app-src)\/|trial|^nishuihan/.test(f)), bad = [];
        for (const f of list) { await p.goto(OLD + encodeURI(f), { waitUntil: "commit" }).catch(() => { }); await p.waitForURL(u => u.href.startsWith(NEW), { timeout: 4000, waitUntil: "commit" }).catch(() => { }); if (decodeURI(p.url()).split("#")[0] !== NEW + f) bad.push(f + " " + p.url()); }
        ok(list.length + " 頁都會轉", !bad.length, bad); await c.close();
    }
    await b.close(); process.exit(fail ? 1 : 0);
})();
