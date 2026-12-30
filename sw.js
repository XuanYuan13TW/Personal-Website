// 離線快取：有網路時一律拿最新的（順便存一份），沒網路或太慢時用存著的那份。
// 安裝時先把基礎功能（首頁、工具包、隨手筆記、鬧鐘、桌面精靈）和它們用到的檔案存起來，
// 其他頁面打開過一次之後也能離線看。下載檔（APK、EXE）太大，不存。
const CACHE = "zz13-offline-v5";   // sw.js 有改就會自動換新版
const CORE = ["./", "index.html", "toolkit.html", "widget.html", "tools/quick-notes/", "tools/quick-notes/index.html", "tools/alarm/", "tools/alarm/index.html", "tools/qr-code/", "tools/qr-code/index.html"];
// theme.js 執行後才載入的檔案，頁面原始碼裡找不到，要另外列
const EXTRA = ["css/geo.css", "css/shape.css", "fonts/zzpixel/zzpixel.css", "fonts/zzpixel/zp00.woff2", "data/weather.json", "data/dayoff.json"];
const SKIP = /\/downloads\/(?!version\.json)/;

function offlinePage() {
    return new Response('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>目前離線</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0D1B2A;color:#fff;font-family:sans-serif;text-align:center}' +
        'a,button{color:#0D1B2A;background:#F5DEB3;border:0;border-radius:10px;padding:.6rem 1.2rem;font-size:1rem;margin:.3rem;text-decoration:none;display:inline-block}</style></head>' +
        '<body><div><h2>目前沒有網路</h2><p>這一頁還沒存到裝置上，連上網路後打開一次，之後就能離線使用。</p>' +
        '<a href="' + self.registration.scope + '">回首頁</a><button onclick="location.reload()">重新整理</button></div></body></html>',
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// 從頁面原始碼找出同網站的 CSS、JS、圖片，一起存
function assetsOf(html, base) {
    const out = new Set();
    const re = /(?:src|href)\s*=\s*["']([^"'#]+)["']/g;
    let m;
    while ((m = re.exec(html))) {
        try {
            const u = new URL(m[1], base);
            if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope) || SKIP.test(u.pathname)) continue;
            if (/\.(css|js|png|jpe?g|svg|webp|gif|ico|json|woff2?)$/i.test(u.pathname)) out.add(u.href);
        } catch (e) { }
    }
    return [...out];
}

self.addEventListener("install", e => {
    e.waitUntil((async () => {
        const c = await caches.open(CACHE);
        for (const p of CORE) {
            const url = new URL(p, self.registration.scope).href;
            try {
                const r = await fetch(url, { cache: "no-cache" });
                if (!r.ok) continue;
                await c.put(url, r.clone());
                const list = assetsOf(await r.text(), url);
                await Promise.all(list.map(a => fetch(a).then(x => x.ok && c.put(a, x)).catch(() => { })));
            } catch (err) { }
        }
        await Promise.all(EXTRA.map(p => new URL(p, self.registration.scope).href)
            .map(a => fetch(a, { cache: "no-cache" }).then(x => x.ok && c.put(a, x)).catch(() => { })));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", e => {
    e.waitUntil((async () => {
        for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
        await self.clients.claim();
    })());
});

async function fromCache(req) {
    const c = await caches.open(CACHE);
    const hit = (await c.match(req)) || (await c.match(req, { ignoreSearch: true }));
    if (hit || req.mode !== "navigate") return hit;
    // 「資料夾/」和「資料夾/index.html」是同一頁，互相找
    const u = new URL(req.url); u.search = ""; u.hash = "";
    // 少了結尾斜線的資料夾網址：轉到有斜線的那一頁，頁面裡的相對路徑才會對
    if (/\/[^/.]+$/.test(u.pathname)) return (await c.match(u.href + "/")) ? Response.redirect(u.href + "/") : null;
    const alt = u.pathname.endsWith("/") ? u.href + "index.html" : u.pathname.endsWith("/index.html") ? u.href.slice(0, -10) : null;
    return alt ? await c.match(alt, { ignoreSearch: true }) : null;
}

// 電腦版桌布（網址帶 ?wall）：剛開機網路常常還沒好，先給存好的，不等網路。
// 有沒有新版由桌布自己在顯示之後檢查（js/wall-panel.js），用 cache: "reload" 只拿網路上的
async function isWall(e) {
    if (e.request.mode === "navigate") return new URL(e.request.url).searchParams.has("wall");
    const c = e.clientId && await clients.get(e.clientId);
    return !!c && new URL(c.url).searchParams.has("wall");
}
async function wallFirst(e, req, url) {
    const page = req.mode === "navigate";
    if (page) url.search = "";   // 存的時候不帶 ?wall，跟主視窗用同一份
    const c = await caches.open(CACHE), key = page ? url.href : req;
    // 帶 ?v= 的要版本一樣才能用
    const hit = page ? await fromCache(new Request(url.href)) || await c.match(url.href + "index.html") : await c.match(req);
    if (!hit) return null;
    // 沒帶 ?v= 的檔案背景換新。頁面不在這裡換，桌布要拿存的跟新的比，才知道該不該重新載入
    if (!page && !url.search && req.cache === "default") e.waitUntil(fetch(req.url, { cache: "no-cache" }).then(r => r.ok && r.type === "basic" && c.put(key, r)).catch(() => { }));
    return hit;
}

self.addEventListener("fetch", e => {
    const req = e.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);
    if (url.origin !== location.origin || !req.url.startsWith(self.registration.scope) || SKIP.test(url.pathname)) return;
    e.respondWith((async () => {
        // reload：只要網路上的，拿不到就算失敗。force-cache：有存的就用存的
        const only = req.cache === "reload" && req.mode !== "navigate";
        if (!only && (req.mode === "navigate" || req.cache === "default" || req.cache === "force-cache") && (req.cache === "force-cache" && req.mode !== "navigate" || await isWall(e))) {
            const hit = await wallFirst(e, req, url).catch(() => null);
            if (hit) return hit;
        }
        // 網頁和沒帶 ?v= 的檔案每次都跟伺服器確認有沒有新版，不吃瀏覽器的 10 分鐘快取
        const fresh = req.mode === "navigate" || !url.search ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req);
        const net = fresh.then(async r => {
            // 伺服器轉址過的回應不能直接拿來當網頁（瀏覽器會擋下來），改叫瀏覽器自己轉過去
            if (r.redirected && req.mode === "navigate") return Response.redirect(r.url);
            if (r.ok && r.type === "basic") {
                const c = await caches.open(CACHE), copy = r.clone();
                if (url.search) await c.delete(req, { ignoreSearch: true });   // 同一個檔只留最新一份，不讓 ?t=、?v= 越存越多
                await c.put(req, copy);
            }
            return r;
        });
        if (only) return net;
        // 網路太慢（4 秒沒回應）就先用存著的，網路回來的那份照樣更新進快取
        const slow = new Promise(res => setTimeout(res, 4000)).then(() => fromCache(req));
        try {
            const r = await Promise.race([net, slow.then(x => x || net)]);
            if (r) return r;
        } catch (err) { }
        const cached = await fromCache(req);
        if (cached) return cached;
        if (req.mode === "navigate") return offlinePage();
        return Response.error();
    })());
});
