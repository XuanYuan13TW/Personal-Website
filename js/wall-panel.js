// 電腦版桌布模式：首頁左下「桌布模式（僅限電腦版）」按鈕與設定面板，以及桌布畫面套用圖片與疊色
// 設定存 localStorage zzWallCfg {img, tint, alpha, v}，自訂圖片存 IndexedDB zz13 / wall / custom
// img："" 不用圖片、"lib:檔名" 內建桌布、"custom" 自訂圖片
(function () {
    const KEY = "zzWallCfg";
    const LIB = [
        ["科技", [["tech-circuit", "電路光軌"], ["tech-grid", "霓虹網格"], ["tech-hex", "蜂巢矩陣"], ["tech-data", "數據流"], ["tech-network", "節點星網"], ["tech-hud", "環形介面"]]],
        ["動漫", [["anime-sunset", "黃昏城市"], ["anime-starry", "流星夜空"], ["anime-sakura", "櫻花"], ["anime-rainnight", "雨夜霓虹"], ["anime-moonsea", "月光海面"]]],
        ["遊戲", [["game-pixel-mountains", "像素山景"], ["game-synthwave", "復古合成波"], ["game-castle", "像素古堡"], ["game-space", "星際行星"], ["game-lowpoly", "低多邊形"]]],
        ["其他", [["calm-aurora", "極光"], ["calm-waves", "層層海浪"], ["calm-blobs", "柔光色塊"], ["calm-minimal", "極簡圓環"]]]
    ];
    const DIR = "images/wallpapers/";
    const read = () => { try { return Object.assign({ img: "", tint: "#000000", alpha: 0, show: { clock: 1, weather: 1, cal: 1, holiday: 1 }, v: 0 }, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { return { img: "", tint: "#000000", alpha: 0, show: { clock: 1, weather: 1, cal: 1, holiday: 1 }, v: 0 }; } };
    const TOOLS = [["clock", "時間", ".live-clock"], ["weather", "天氣", "#weather"], ["cal", "月曆", ".mini-cal"], ["holiday", "連假預告", ".holiday-countdown"], ["mon", "溫度與耗能", ".pc-mon"]].filter(t => t[0] !== "mon" || window.zzMon);
    const shown = (c, k) => !c.show || c.show[k] !== 0;
    const SIDES = [["left", "靠左"], ["center", "置中"], ["right", "靠右"]];
    const write = c => { c.v = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { } };

    // 螢幕 id 實際用的設定：自己有存就蓋過共用的
    const forScr = (c, id) => id && c.per && c.per[id] ? Object.assign({}, c, c.per[id]) : c;
    const mine = p => ["img", "tint", "alpha"].filter(k => k in p);

    // ---------- IndexedDB：自訂圖片太大，不放 localStorage ----------
    function idb() {
        return new Promise((ok, bad) => {
            if (!window.indexedDB) return bad(new Error("no idb"));
            const r = indexedDB.open("zz13", 1);
            r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("wall")) r.result.createObjectStore("wall"); };
            r.onsuccess = () => ok(r.result);
            r.onerror = () => bad(r.error);
        });
    }
    const getCustom = (key = "custom") => idb().then(db => new Promise(ok => {
        const q = db.transaction("wall").objectStore("wall").get(key);
        q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null);
    })).catch(() => null);
    const putCustom = (blob, key = "custom") => idb().then(db => new Promise((ok, bad) => {
        const t = db.transaction("wall", "readwrite"); t.objectStore("wall").put(blob, key);
        t.oncomplete = () => ok(); t.onerror = () => bad(t.error);
    }));
    window.zzWallImg = { get: getCustom, put: putCustom };   // 首頁匯出／匯入設定檔要帶這張圖

    let lastUrl = "";
    function imgUrl(c) {
        if (c.img.indexOf("lib:") === 0) return Promise.resolve(DIR + c.img.slice(4) + ".jpg");
        if (c.img.indexOf("custom") === 0) return getCustom(c.img).then(b => {
            const old = lastUrl; if (old) setTimeout(() => URL.revokeObjectURL(old), 5000);   // 晚一點放掉，免得別處還在載入
            lastUrl = b ? URL.createObjectURL(b) : "";
            return lastUrl;
        });
        return Promise.resolve("");
    }
    const rgba = (hex, a) => {
        const n = parseInt((hex || "#000000").slice(1), 16) || 0;
        return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + (Math.max(0, Math.min(100, +a || 0)) / 100) + ")";
    };

    // ---------- 桌布畫面：圖片在最下面，疊色在圖片和工具中間 ----------
    if (window.__zzWallpaper) {
        let bg, tint, seen = -1, seenR;
        // 只放工具的螢幕：電腦版把使用者原本的桌布交過來，每分鐘看一次有沒有換
        let own, ownSig = "", ownUrl = "", ownAt = 0;
        const deskWall = force => {
            if (window.__zzPic !== false) {
                if (own) { own.remove(); own = null; ownSig = ""; URL.revokeObjectURL(ownUrl); ownUrl = ""; }
                return;
            }
            if (!window.zzDeskWall || !force && Date.now() - ownAt < 60000) return;
            ownAt = Date.now();
            window.zzDeskWall(ownSig).then(async d => {
                if (window.__zzPic !== false || !bg || d.sig === ownSig) return;
                const u = d.data ? URL.createObjectURL(await (await fetch(d.data)).blob()) : "";
                if (!own) {
                    own = document.createElement("div"); own.appendChild(document.createElement("div"));
                    own.style.cssText = "position:fixed;inset:0;z-index:0;overflow:hidden;pointer-events:none";
                    tint.after(own);
                }
                const span = d.fit === "span", p = own.firstChild.style;
                own.style.background = d.color;
                p.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
                if (span) { p.left = d.left * 100 + "%"; p.top = d.top * 100 + "%"; p.width = d.w * 100 + "%"; p.height = d.h * 100 + "%"; }
                p.backgroundImage = u ? 'url("' + u + '")' : "none";
                p.backgroundPosition = d.fit === "tile" ? "0 0" : "center";
                p.backgroundRepeat = d.fit === "tile" ? "repeat" : "no-repeat";
                p.backgroundSize = { center: "auto", tile: "auto", stretch: "100% 100%", fit: "contain" }[d.fit] || "cover";
                URL.revokeObjectURL(ownUrl); ownUrl = u; ownSig = d.sig;
            }).catch(() => { });
        };
        const apply = () => {
            const c = read();
            // 面板按了「重新整理桌布」：整頁重新載入，拿到網站最新版
            if (seenR === undefined) seenR = c.r || 0;
            else if ((c.r || 0) !== seenR) { location.reload(); return; }
            const pic = window.__zzPic !== false, tool = window.__zzTool !== false, mark = [c.v, window.__zzScreen, pic, tool].join();
            if (mark === seen) return;
            seen = mark;
            const hero = document.querySelector(".hero");
            if (!hero) return;
            if (!bg) {
                bg = document.createElement("div"); tint = document.createElement("div");
                bg.style.cssText = "position:fixed;inset:0;z-index:0;background:center/cover no-repeat;pointer-events:none";
                tint.style.cssText = "position:fixed;inset:0;z-index:0;pointer-events:none";
                const after = hero.querySelector(".city-scene") || hero.firstChild;
                hero.insertBefore(tint, after ? after.nextSibling : null);
                hero.insertBefore(bg, tint);
            }
            const look = forScr(c, window.__zzScreen);
            imgUrl(look).then(u => {
                bg.style.backgroundImage = u ? 'url("' + u + '")' : "none";
                document.documentElement.classList.toggle("zz-wallimg", !!u);
            });
            tint.style.background = rgba(look.tint, look.alpha);
            // 工具位置：沒設定就是置中
            ["left", "right"].forEach(s => document.documentElement.classList.toggle("zz-wall-" + s, c.side === s));
            document.documentElement.classList.toggle("zz-wall-notool", !tool);
            document.documentElement.classList.toggle("zz-wall-own", !pic);
            deskWall(true);
            // 工具開關：關掉的區塊不顯示
            TOOLS.forEach(([k, , sel]) => { const el = document.querySelector(sel); if (el) el.style.display = shown(c, k) ? "" : "none"; });
            // 時間和天氣都關掉時，左欄整個收起來，月曆才會置中
            const left = document.querySelector(".left-col");
            if (left) left.style.display = shown(c, "clock") || shown(c, "weather") ? "" : "none";
            const right = document.querySelector(".cal-col");
            if (right) right.style.display = shown(c, "cal") || shown(c, "holiday") ? "" : "none";
        };
        // 工具太高放不下螢幕時整體縮小（螢幕縮放比例高、字放大後會超出畫面）
        let zoom = 1;
        const fit = () => {
            const row = document.querySelector(".widget-row");
            if (!row) return;
            const r = row.getBoundingClientRect();
            // 桌布視窗蓋到工作列下面，要扣掉工作列高度（screen.height - availHeight）
            const bar = Math.max(0, (screen.height || 0) - (screen.availHeight || screen.height || 0));
            const h = r.height / zoom, top = r.top, room = Math.min(innerHeight, (screen.height || innerHeight)) - bar - top - 16;
            const z = h > room ? Math.max(0.5, Math.floor(room / h * 100) / 100) : 1;
            if (Math.abs(z - zoom) >= 0.01) { zoom = z; row.style.zoom = z === 1 ? "" : z; }
        };
        const tick = () => { apply(); fit(); deskWall(); };
        window.zzPlace = tick;   // 電腦版換了螢幕設定時叫一次
        const start = () => {
            tick(); setInterval(tick, 3000); setInterval(checkNew, 30 * 60 * 1000);
            const row = document.querySelector(".widget-row");
            // 內容變高變矮時，同一個畫面就重算大小，不等下一次檢查
            if (row && window.ResizeObserver) new ResizeObserver(fit).observe(row);
            // 天氣和字型都好了，算好大小再一次顯示。資料抓不到時 index.html 開頭會在 4 秒後顯示
            Promise.all([window.zzWxReady, document.fonts && document.fonts.ready]).catch(() => { }).then(() => {
                fit(); document.documentElement.classList.add("zz-wall-ready");
                if (window.zzWallReady) zzWallReady();   // 試用版記開機花多久
            });
        };
        window.addEventListener("resize", fit);
        // 網站改版時自動重新載入：每 30 分鐘比對首頁內容
        let sig = "";
        const mark = t => t.length + ":" + t.slice(-400);
        const page = how => fetch(location.pathname, { cache: how }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
        const checkNew = () => page("reload").then(t => {
            const k = mark(t);
            if (!sig || k === sig) { sig = k; return true; }
            // 剛重新載入過又不一樣，是網站還在換版，等下一次
            const last = +sessionStorage.zzWallNew || 0;
            if (Date.now() - last < 10 * 60e3) return true;
            sessionStorage.zzWallNew = Date.now();
            location.reload();
            return true;
        }).catch(() => false);
        // 開機時畫面是存著的那份。網路通了就換最新的天氣，再看網站有沒有改版。還沒通就隔 5、10、20… 秒再試，最久一分鐘
        let wait = 5000, timer = 0, fresh = false;
        const renew = async () => {
            clearTimeout(timer);
            if (fresh) return;
            if (await checkNew()) { if (!fresh) { fresh = true; if (window.zzWxFresh) zzWxFresh(); } return; }
            timer = setTimeout(renew, wait); wait = Math.min(wait * 2, 60000);
        };
        page("force-cache").then(t => { sig = mark(t); }).catch(() => { }).then(() => setTimeout(renew, 1500));
        window.addEventListener("online", renew);
        window.addEventListener("storage", e => { if (e.key === KEY) tick(); });
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
        const css = document.createElement("style");
        css.textContent = "html.zz-wall-own::before,html.zz-wall-own::after,.zz-wall-own .city-scene{display:none!important}.zz-wall-notool .widget-row{visibility:hidden!important}.zz-wallimg .city-scene{display:none!important}" +
            ".zz-wall-left .widget-row,.zz-wall-right .widget-row{width:max-content;max-width:96vw}" +
            ".zz-wall-left .widget-row{align-self:flex-start;margin-left:2vw}" +
            ".zz-wall-right .widget-row{align-self:flex-end;margin-right:2vw}";
        document.head.appendChild(css);
        return;
    }

    // ---------- 主程式：只在電腦版顯示按鈕 ----------
    if (!window.zzWallToggle) return;

    const css = document.createElement("style");
    css.textContent = [
        "#wallBtn{position:fixed;left:20px;bottom:80px;z-index:9999;padding:10px 16px;border-radius:999px;border:1px solid rgba(245,222,179,.55);background:rgba(6,14,26,.88);color:#F5DEB3;font:700 14px Arial,'Microsoft JhengHei',sans-serif;letter-spacing:.06em;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)}",
        "#wallBtn:hover{background:#F5DEB3;color:#0D1B2A}",
        ".wp-mask{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}",
        ".wp-mask[hidden]{display:none}",
        ".wp-box{text-align:left;width:min(760px,100%);max-height:92vh;overflow-y:auto;background:#0a1628;color:#fff;border:1px solid rgba(245,222,179,.4);border-radius:16px;padding:1.1rem 1.3rem 1.3rem;box-shadow:0 14px 40px rgba(0,0,0,.6);font-family:Arial,'Microsoft JhengHei',sans-serif}",
        ".wp-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}",
        ".wp-head h3{margin:0;color:#F5DEB3;font-size:1.15rem}",
        ".wp-x{background:none;border:0;color:#fff;font-size:1.3rem;cursor:pointer}",
        ".wp-sec{margin-top:1rem}",
        ".wp-sec>b{display:block;font-size:.9rem;color:rgba(255,255,255,.75);margin-bottom:.45rem}",
        ".wp-state{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}",
        ".wp-state span{font-size:.92rem}",
        ".wp-btn{font:inherit;font-weight:700;border-radius:999px;padding:.45rem 1.1rem;cursor:pointer;border:1px solid #F5DEB3;background:transparent;color:#F5DEB3}",
        ".wp-btn.main{background:#F5DEB3;color:#0D1B2A}",
        ".wp-btn:disabled{opacity:.4;cursor:default}",
        ".wp-prev{position:relative;aspect-ratio:16/9;width:100%;max-width:420px;border-radius:10px;overflow:hidden;border:1px solid rgba(245,222,179,.3);background:#0d1b2a center/cover no-repeat}",
        ".wp-prev i{position:absolute;inset:0}",
        ".wp-prev em{position:absolute;border-radius:5px;background:rgba(5,10,20,.75);border:1px solid rgba(245,222,179,.3)}",
        ".wp-tabs{display:flex;gap:.4rem;flex-wrap:wrap;margin-bottom:.5rem}",
        ".wp-tabs button{font:inherit;font-size:.85rem;border-radius:999px;padding:.3rem .9rem;cursor:pointer;border:1px solid rgba(245,222,179,.4);background:transparent;color:#F5DEB3}",
        ".wp-tabs button.on{background:#F5DEB3;color:#0D1B2A}",
        ".wp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:.5rem}",
        ".wp-grid button{position:relative;padding:0;border:2px solid transparent;border-radius:8px;overflow:hidden;cursor:pointer;background:#000;aspect-ratio:16/9}",
        ".wp-grid button img{width:100%;height:100%;object-fit:cover;display:block}",
        ".wp-grid button span{position:absolute;left:0;right:0;bottom:0;font-size:.72rem;color:#fff;background:rgba(0,0,0,.55);padding:2px 4px;text-align:left}",
        ".wp-grid button.on{border-color:#F5DEB3}",
        ".wp-grid .wp-none{display:flex;align-items:center;justify-content:center;color:#F5DEB3;font-size:.85rem;background:#0d1b2a}",
        ".wp-row{display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;font-size:.9rem}",
        ".wp-row input[type=color]{width:44px;height:30px;border:1px solid rgba(245,222,179,.4);border-radius:6px;background:none;padding:0;cursor:pointer}",
        ".wp-row input[type=range]{flex:1;min-width:160px;accent-color:#F5DEB3}",
        ".wp-chk{display:inline-flex;align-items:center;gap:.35rem;cursor:pointer;padding:.3rem .8rem;border:1px solid rgba(245,222,179,.35);border-radius:999px}",
        ".wp-chk input{accent-color:#F5DEB3;width:16px;height:16px;margin:0}",
        ".wp-map{position:relative;margin:.3rem 0 .5rem}",
        ".wp-map div{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:.8rem;line-height:1.25;border:2px solid rgba(245,222,179,.45);background:#0d1b2a;color:#F5DEB3;overflow:hidden}",
        ".wp-map b{font-size:1.2rem}",
        ".wp-map div.on{background:#F5DEB3;color:#0D1B2A;border-color:#F5DEB3;font-weight:700}",
        "#wpTints .wp-row+.wp-row{margin-top:.6rem}#wpTints b{white-space:nowrap}.wp-row[hidden],.wp-sec[hidden]{display:none}",
        ".wp-tip{font-size:.78rem;color:rgba(255,255,255,.55);margin:.4rem 0 0;line-height:1.6}"
    ].join("");
    document.head.appendChild(css);

    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "wallBtn"; btn.textContent = "🖼️ 桌布模式（僅限電腦版）";
    btn.title = "把時間、天氣、月曆放到桌面當桌布";

    const mask = document.createElement("div");
    mask.className = "wp-mask"; mask.hidden = true;
    mask.innerHTML =
        '<div class="wp-box" role="dialog" aria-modal="true" aria-labelledby="wpTitle">' +
        '<div class="wp-head"><h3 id="wpTitle">🖼️ 桌布模式</h3><button type="button" class="wp-x" aria-label="關閉">✕</button></div>' +
        '<div class="wp-sec"><b>開關</b><div class="wp-state"><span id="wpState">讀取中…</span>' +
        '<button type="button" class="wp-btn main" id="wpOn">開啟</button><button type="button" class="wp-btn" id="wpOff">關閉</button><button type="button" class="wp-btn" id="wpReload">🔄 重新整理桌布</button></div>' +
        '<p class="wp-tip">開啟後時間、天氣、月曆會顯示在桌面圖示後面，並在開機時自動開啟。下方的設定改了，桌布幾秒內就會跟著換。</p></div>' +
        '<div class="wp-sec" id="wpScrSec" hidden><b>放在哪個螢幕</b><div class="wp-map" id="wpMap"></div>' +
        '<div class="wp-row" id="wpPicScr" role="group" aria-label="桌布放在哪個螢幕"><span>桌布</span></div>' +
        '<div class="wp-row" id="wpToolScr" role="group" aria-label="工具放在哪個螢幕" style="margin-top:.6rem"><span>工具</span></div>' +
        '<p class="wp-tip" id="wpScrTip"></p></div>' +
        '<div class="wp-sec"><b>顯示工具</b><div class="wp-row" id="wpTools"></div>' +
        '<div class="wp-row" id="wpSide" role="group" aria-label="工具位置" style="margin-top:.6rem"><span>位置</span></div>' +
        '<div class="wp-row" style="margin-top:.5rem">為了您的電腦效能著想，不開放顯示秒數。</div>' +
        '</div>' +
        '<div class="wp-sec" id="wpForSec" hidden><b>下面的預覽和桌布圖片，要設定哪個螢幕</b><div class="wp-row" id="wpFor" role="group" aria-label="要設定哪個螢幕的桌布"></div></div>' +
        '<div class="wp-sec"><b>預覽</b><div class="wp-prev" id="wpPrev"><i id="wpPrevTint"></i>' +
        '<em data-k="clock" style="left:24%;top:5%;width:24%;height:14%"></em><em data-k="weather" style="left:24%;top:22%;width:24%;height:42%"></em><em data-k="cal" style="left:51%;top:5%;width:27%;height:66%"></em><em data-k="holiday" style="left:51%;top:74%;width:27%;height:14%"></em>' + (window.zzMon ? '<em data-k="mon" style="left:24%;top:91%;width:54%;height:6%"></em>' : "") + '</div></div>' +
        '<div class="wp-sec"><b>桌布圖片</b><div class="wp-tabs" id="wpTabs"></div><div class="wp-grid" id="wpGrid"></div>' +
        '<div class="wp-state" style="margin-top:.6rem"><button type="button" class="wp-btn" id="wpPick">📁 自訂桌布（選一張圖片）</button><input type="file" id="wpFile" accept="image/*" hidden></div>' +
        '<p class="wp-tip" id="wpMsg" style="color:#ff8a7a"></p>' +
        '</div>' +
        '<div class="wp-sec"><b>疊色（蓋在桌布和工具中間）</b><div id="wpTints"></div>' +
        '<p class="wp-tip">0% 是完全看不到疊色，100% 會整個蓋住桌布。桌布太亮看不清字時，選黑色調到 30～50%。</p></div>' +
        '</div>';

    let tq = 0, tnew;   // 疊色拉動時晚一點才存，tnew 是還沒存的顏色和透明度
    const $ = id => mask.querySelector("#" + id);
    let cfg = read(), tab = 0, target = "";   // target：圖片和疊色正在設定哪個螢幕

    function preview() {
        imgUrl(cfg).then(u => { $("wpPrev").style.backgroundImage = u ? 'url("' + u + '")' : "none"; });
        $("wpPrevTint").style.background = rgba(cfg.tint, cfg.alpha);
        const x = cfg.side === "left" ? -22 : cfg.side === "right" ? 20 : 0;
        mask.querySelectorAll(".wp-prev em").forEach(e => {
            const s = scrs.find(s => s.id === target);
            e.style.display = shown(cfg, e.dataset.k) && (!s || s.tool) ? "" : "none";
            e.style.left = (/clock|weather|mon/.test(e.dataset.k) ? 24 : 51) + x + "%";
        });
    }
    function tools() {
        const box = $("wpTools"); box.innerHTML = "";
        TOOLS.forEach(([k, name]) => {
            const l = document.createElement("label");
            l.className = "wp-chk";
            l.innerHTML = '<input type="checkbox"> ' + name;
            const cb = l.firstChild; cb.checked = shown(cfg, k);
            cb.onchange = () => { const sh = Object.assign({ clock: 1, weather: 1, cal: 1, holiday: 1 }, read().show); sh[k] = cb.checked ? 1 : 0; set({ show: sh }); };
            box.appendChild(l);
        });
    }
    function side() {
        const box = $("wpSide");
        box.querySelectorAll("label").forEach(l => l.remove());
        SIDES.forEach(([k, name]) => {
            const l = document.createElement("label");
            l.className = "wp-chk";
            l.innerHTML = '<input type="radio" name="wpSide"> ' + name;
            const r = l.firstChild; r.checked = (cfg.side || "center") === k;
            r.onchange = () => set({ side: k });
            box.appendChild(l);
        });
    }
    function grid() {
        const tabs = $("wpTabs"), g = $("wpGrid");
        tabs.innerHTML = ""; g.innerHTML = "";
        LIB.forEach((L, i) => {
            const b = document.createElement("button");
            b.type = "button"; b.textContent = L[0]; if (i === tab) b.className = "on";
            b.onclick = () => { tab = i; grid(); };
            tabs.appendChild(b);
        });
        const none = document.createElement("button");
        none.type = "button"; none.className = "wp-none" + (cfg.img ? "" : " on"); none.textContent = "不用圖片";
        none.onclick = () => set({ img: "" });
        g.appendChild(none);
        if (cfg.img.indexOf("custom") === 0) {
            const b = document.createElement("button");
            b.type = "button"; b.className = "on"; b.innerHTML = '<img alt=""><span>自訂圖片</span>';
            imgUrl(cfg).then(u => { if (u) b.firstChild.src = u; else b.remove(); });   // 設定檔從別台帶來，這台沒有那張圖
            g.appendChild(b);
        }
        LIB[tab][1].forEach(([k, name]) => {
            const b = document.createElement("button");
            b.type = "button"; if (cfg.img === "lib:" + k) b.className = "on";
            b.innerHTML = '<img loading="lazy" alt="" src="' + DIR + "thumbs/" + k + '.jpg"><span>' + name + "</span>";
            b.title = name;
            b.onclick = () => set({ img: "lib:" + k });
            g.appendChild(b);
        });
    }
    function set(p) {
        $("wpMsg").textContent = "";
        const c = read(), pic = mine(p), at = target;
        if (at && pic.length && (scrs.length > 1 || c.per && c.per[at])) {
            const now = forScr(c, at), one = { img: now.img, tint: now.tint, alpha: now.alpha };
            pic.forEach(k => { one[k] = p[k]; });
            c.per = Object.assign({}, c.per, { [at]: one });
            Object.keys(p).filter(k => !pic.includes(k)).forEach(k => { c[k] = p[k]; });
            // 這個螢幕還沒放桌布，選了圖片就一起放上去
            const s = scrs.find(s => s.id === at);
            if (p.img && s && !s.pic) putPic(picIds().concat(at));
        } else Object.assign(c, p);
        write(c); cfg = forScr(c, target); grid(); preview();
    }

    // 螢幕選擇：電腦版 4.17 起才有。桌布和工具各選各的，* 是全部螢幕
    const ALL = "*";
    let scr = "", scrs = [];
    const about = (s, i) => ["螢幕 " + (i + 1), s.primary ? "主螢幕" : "", s.name, s.w + "×" + s.h].filter(Boolean).join("・");
    // 每個螢幕的圖片和疊色存在 cfg.per[螢幕代號]，沒存過就用共用的那份
    function aim(id) {
        flush(); target = id; cfg = forScr(read(), target);
        tintVals();
        const t = LIB.findIndex(L => L[1].some(([k]) => cfg.img === "lib:" + k));
        if (t >= 0) tab = t;
        grid(); preview();
    }
    const pick = (what, id) => Promise.resolve(window.zzWallPick(what, id)).then(screens, () => { });
    function chips(box, items, type, go) {
        box.querySelectorAll("label").forEach(l => l.remove());
        items.forEach(([id, text, now, lock]) => {
            const l = document.createElement("label"), r = document.createElement("input");
            l.className = "wp-chk"; r.type = type; r.name = box.id; r.checked = !!now; r.disabled = !!lock;
            r.onchange = () => go(id, r.checked);
            l.append(r, " " + text); box.appendChild(l);
        });
    }
    // 桌布放到這些螢幕。全部都勾就存 *，以後多接的螢幕也會有
    const putPic = ids => pick("pic", ids.length === scrs.length ? ALL : ids.join("|"));
    const picIds = () => scrs.filter(s => s.pic).map(s => s.id);
    function screens(list) {
        if (!Array.isArray(list) || !list.length) { $("wpScrSec").hidden = true; if (scr) { scr = ""; scrs = []; tintRows(); } return; }
        const sig = JSON.stringify(list);
        if (sig === scr) return;
        scr = sig; scrs = list;
        $("wpScrSec").hidden = false;
        const many = list.length > 1;
        $("wpPicScr").hidden = $("wpToolScr").hidden = !many;
        const name = (s, i) => "螢幕 " + (i + 1), on = picIds();
        // 至少留一個螢幕有桌布，要全部拿掉就按上面的關閉
        chips($("wpPicScr"), list.map((s, i) => [s.id, name(s, i), s.pic, s.pic && on.length === 1]), "checkbox",
            (id, yes) => putPic(yes ? on.concat(id) : on.filter(x => x !== id)));
        const all = list[0].toolAll;
        chips($("wpToolScr"), list.map((s, i) => [s.id, name(s, i), s.tool && !all]).concat([[ALL, "全部螢幕", all]]), "radio", id => pick("tool", id));
        // 下面的圖片和疊色是設定哪個螢幕的
        $("wpForSec").hidden = !many;
        tintRows();
        if (!list.some(s => s.id === target)) aim((list.find(s => s.pic) || list[0]).id);
        chips($("wpFor"), list.map((s, i) => [s.id, name(s, i), s.id === target]), "radio", aim);
        preview();
        const map = $("wpMap"), minX = Math.min(...list.map(s => s.x)), minY = Math.min(...list.map(s => s.y));
        const W = Math.max(...list.map(s => s.x + s.w)) - minX, H = Math.max(...list.map(s => s.y + s.h)) - minY;
        const room = Math.min(420, 150 * W / H);   // 最寬 420、最高 150
        map.innerHTML = ""; map.style.cssText = "width:" + room + "px;max-width:100%;aspect-ratio:" + W + "/" + H;
        list.forEach((s, i) => {
            const b = document.createElement("div"), has = [s.pic && "桌布", s.tool && "工具"].filter(Boolean);
            b.className = s.pic || s.tool ? "on" : ""; b.title = about(s, i) + (has.length ? "：" + has.join("、") : "");
            b.innerHTML = "<b>" + (i + 1) + "</b>" + has.map(x => "<span>" + x + "</span>").join("");
            b.style.cssText = "left:" + (s.x - minX) / W * 100 + "%;top:" + (s.y - minY) / H * 100 + "%;width:calc(" + s.w / W * 100 + "% - 3px);height:calc(" + s.h / H * 100 + "% - 3px)";
            map.appendChild(b);
        });
        $("wpScrTip").textContent = many ? "偵測到 " + list.length + " 個螢幕。桌布能勾好幾個，工具另外選，幾秒內就會換好。只放工具的螢幕會保留你原本的桌布。"
            : "目前只偵測到這一個螢幕。接上別的螢幕後，這裡會自動多出選項。";
    }
    const findScreens = () => window.zzWallPick && window.zzWallScreens && Promise.resolve(window.zzWallScreens()).then(screens, () => { });
    setInterval(() => { if (!mask.hidden) findScreens(); }, 3000);   // 開著面板時接上或拔掉螢幕，跟著更新

    function state() {
        return Promise.resolve(window.zzWallState()).then(on => {
            $("wpState").textContent = on ? "目前：已開啟" : "目前：已關閉";
            $("wpOn").disabled = !!on; $("wpOff").disabled = !on;
            return on;
        }).catch(() => { $("wpState").textContent = "讀不到狀態"; });
    }
    function turn(want) {
        $("wpOn").disabled = $("wpOff").disabled = true;
        Promise.resolve(window.zzWallState()).then(on => {
            if (!!on !== want) return window.zzWallToggle();
        }).then(() => setTimeout(state, 1500), () => setTimeout(state, 1500));
    }

    // 自訂圖片：縮到最寬 2560 再存，避免太大
    function load(file) {
        if (!file || !/^image\//.test(file.type)) return;
        const u = URL.createObjectURL(file), im = new Image();
        im.onload = () => {
            const k = Math.min(1, 2560 / im.naturalWidth), cv = document.createElement("canvas");
            cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
            cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
            URL.revokeObjectURL(u);
            cv.toBlob(b => {
                if (!b) return;
                const at = target, key = at && scrs.length > 1 ? "custom:" + at : "custom";
                putCustom(b, key).then(() => { if (at !== target) aim(at); set({ img: key }); }).catch(() => alertMsg("圖片存不進去，請換一張小一點的圖"));
            }, "image/jpeg", 0.9);
        };
        im.onerror = () => { URL.revokeObjectURL(u); alertMsg("這個檔案讀不出圖片"); };
        im.src = u;
    }
    const alertMsg = m => { $("wpMsg").textContent = m; };

    function open() {
        cfg = forScr(read(), target);
        tintVals();
        const t = LIB.findIndex(L => L[1].some(([k]) => cfg.img === "lib:" + k));
        if (t >= 0) tab = t;
        grid(); tools(); side(); preview(); state(); findScreens();
        mask.hidden = false;
    }
    btn.onclick = open;
    mask.querySelector(".wp-x").onclick = () => { mask.hidden = true; };
    mask.addEventListener("click", e => { if (e.target === mask) mask.hidden = true; });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !mask.hidden) mask.hidden = true; });
    $("wpOn").onclick = () => turn(true);
    $("wpOff").onclick = () => turn(false);
    $("wpReload").onclick = () => { set({ r: Date.now() }); $("wpState").textContent = "已通知桌布重新整理，幾秒後更新"; setTimeout(state, 4000); };
    $("wpPick").onclick = () => $("wpFile").click();
    $("wpFile").onchange = e => { load(e.target.files[0]); e.target.value = ""; };
    function flush() { if (tq) { clearTimeout(tq); tq = 0; set(tnew); } }
    // 疊色：每個螢幕一列，各存各的。只有一個螢幕就一列，不寫螢幕名稱
    let rows = [];
    function tintRows() {
        flush();
        const box = $("wpTints"), many = scrs.length > 1;
        box.innerHTML = "";
        rows = (many ? scrs : [{}]).map((s, i) => {
            const d = document.createElement("div"), name = many ? "螢幕 " + (i + 1) : "";
            d.className = "wp-row";
            d.innerHTML = (many ? "<b>" + name + "</b>" : "") + '<span>顏色</span><input type="color" aria-label="' + name + '疊色顏色"><span>透明度</span><input type="range" min="0" max="100" step="1" aria-label="' + name + '疊色透明度"><output></output>';
            const [color, alpha] = d.querySelectorAll("input"), row = { id: s.id, color, alpha, out: d.lastChild };
            color.oninput = alpha.oninput = () => {
                const v = { tint: color.value, alpha: +alpha.value };
                if (row.id && row.id !== target) {   // 預覽跟著換到正在調的螢幕
                    aim(row.id);
                    $("wpFor").querySelectorAll("input").forEach((r, n) => { r.checked = n === i; });
                }
                show(row, v); Object.assign(cfg, v); preview();
                tnew = v; clearTimeout(tq); tq = setTimeout(flush, 250);
            };
            box.appendChild(d);
            return row;
        });
        tintVals();
    }
    const show = (row, v) => { row.color.value = v.tint; row.alpha.value = v.alpha; row.out.textContent = v.alpha + "%"; };
    function tintVals() { const c = read(); rows.forEach(r => show(r, forScr(c, r.id || target))); }
    tintRows();

    function add() { document.body.appendChild(btn); document.body.appendChild(mask); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
})();
