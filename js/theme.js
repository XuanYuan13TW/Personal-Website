// 全站 UI 風格，配色按鈕旁邊可以切換（作者 2026-12-25 要求），存 localStorage zzStyle：
//   pixel  像素（預設）：css/geo.css＋像素字體，圓角壓到 2px
//   normal 一般：css/shape.css，系統字體、平滑線條加幾何圖形，圓角壓到 6px
// 各頁 CSS 與行內樣式的圓角在這裡統一壓小（50% 的圓形保留）。
(function () {
    var me = document.currentScript && document.currentScript.src;
    var PIX = true, KEY = "zzStyle";
    try { PIX = localStorage.getItem(KEY) !== "normal"; } catch (e) { }
    var CAP = PIX ? 2 : 6;
    document.documentElement.setAttribute("data-style", PIX ? "pixel" : "normal");
    // 切換配色或風格會重新載入，所以鬧鐘在響、碼錶或倒數在用時不能切換，並說明原因（作者 2026-12-25 要求）。
    // 各頁用 ZZSwitch.busy(函式) 登記，在用就回傳要顯示的句子。手機和電腦版程式另外自己檢查
    var checks = [], going = false;
    function tip(msg, stay) {
        var d = document.createElement("div");
        d.className = "zz-toast"; d.setAttribute("role", "status"); d.textContent = msg;
        function end() { d.classList.remove("show"); setTimeout(function () { d.remove(); }, 300); }
        d.addEventListener("click", end);
        document.body.appendChild(d);
        void d.offsetWidth;
        d.classList.add("show");
        if (!stay) setTimeout(end, 4000);
    }
    window.ZZSwitch = {
        busy: function (fn) { checks.push(fn); },
        go: function (done) {
            if (going) return;
            going = true;
            var why = "", app = window.ZZ13App;
            checks.forEach(function (f) { if (!why) why = f() || ""; });
            try { if (!why && app && app.busyWhy) why = app.busyWhy(); } catch (e) { }
            Promise.resolve(!why && window.zzBusy ? window.zzBusy() : false).catch(function () { return false; }).then(function (w) {
                if (w) why = "桌面精靈還在用（碼錶、倒數，或備註還沒存），結束後才能切換";
                if (why) { going = false; tip(why); } else done();
            });
        }
    };
    var app = window.ZZ13App, REBOOT = !!(window.zzRestart || (app && app.restart));   // 手機 App 和電腦版換風格後自己重新啟動
    window.ZZStyle = {
        current: PIX ? "pixel" : "normal", restarts: REBOOT,
        toggle: function () {
            var next = PIX ? "normal" : "pixel";
            window.ZZSwitch.go(function () {
                try { localStorage.setItem(KEY, next); } catch (e) { }
                if (!REBOOT) { location.reload(); return; }
                tip("正在切換風格，馬上重新啟動", true);
                setTimeout(function () { location.reload(); }, 6000);   // 沒有重新啟動成功時，至少這個畫面會換
                setTimeout(function () { if (window.zzRestart) window.zzRestart(window.ZZTheme.current, next); else app.restart(next); }, 700);
            });
        }
    };
    // 換了風格再按上一頁：瀏覽器拿出的是舊畫面，重新載入
    window.addEventListener("pageshow", function (e) {
        if (!e.persisted) return;
        try { if ((localStorage.getItem(KEY) !== "normal") !== PIX) location.reload(); } catch (er) { }
    });
    // 電腦版：在主視窗換配色，桌布跟著換。換風格時桌布和桌面精靈由程式重新啟動
    window.addEventListener("storage", function (e) { if (e.key === "zzTheme" && window.__zzWallpaper) location.reload(); });
    // App 裡：手機桌面小工具跟著換風格
    try { if (window.ZZ13App && window.ZZ13App.setStyle) window.ZZ13App.setStyle(window.ZZStyle.current); } catch (e) { }
    if (/ZhaiZhaiZai13App/.test(navigator.userAgent)) document.documentElement.classList.add("zz-app");
    if (me) {
        var l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = new URL(PIX ? "../css/geo.css?v=20261225b" : "../css/shape.css?v=20261225a", me).href;
        (document.head || document.documentElement).appendChild(l);
        if (PIX) {   // 像素字體（Fusion Pixel 繁中，依字元切段，只下載用到的段）
            var f = document.createElement("link");
            f.rel = "stylesheet";
            f.href = new URL("../fonts/zzpixel/zzpixel.css?v=1", me).href;
            (document.head || document.documentElement).appendChild(f);
        }
    }
    var RX = /(\d*\.?\d+)(px|rem|em)/g;
    function fix(v) {
        if (!v || v.indexOf("%") >= 0 && !/px|rem|em/.test(v)) return v;
        return v.replace(RX, function (m, n, u) {
            var px = u === "px" ? +n : +n * 16;
            return px > CAP ? CAP + "px" : m;
        });
    }
    function doStyle(st) {
        var v = st.borderRadius;
        if (!v) return;
        var n = fix(v);
        if (n !== v) st.borderRadius = n;
    }
    function doRules(rules) {
        for (var i = 0; i < rules.length; i++) {
            var r = rules[i];
            if (r.style) doStyle(r.style);
            if (r.cssRules) doRules(r.cssRules);
        }
    }
    var done = new WeakSet();
    function doSheets() {
        for (var i = 0; i < document.styleSheets.length; i++) {
            var sh = document.styleSheets[i], rules;
            if (done.has(sh)) continue;
            try { rules = sh.cssRules; } catch (e) { continue; }
            if (!rules) continue;
            done.add(sh);
            doRules(rules);
        }
    }
    function doTree(n) {
        if (n.style && n.getAttribute("style")) doStyle(n.style);
        if (n.querySelectorAll) n.querySelectorAll('[style*="radius"]').forEach(function (e) { doStyle(e.style); });
    }
    function run() { doSheets(); doTree(document.body || document.documentElement); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
    window.addEventListener("load", run);
    new MutationObserver(function (ms) {
        var sheets = false;
        for (var i = 0; i < ms.length; i++) {
            var m = ms[i];
            if (m.type === "attributes") { if (m.target.style) doStyle(m.target.style); continue; }
            m.addedNodes.forEach(function (n) {
                if (n.nodeType !== 1) return;
                if (n.tagName === "STYLE" || n.tagName === "LINK") { sheets = true; if (n.tagName === "LINK") n.addEventListener("load", doSheets); }
                doTree(n);
            });
        }
        if (sheets) doSheets();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
})();

// 頁尾版權的年份自動換成今年，不用每年改。電腦時間錯得比 2026 早就不動
(function () {
    function set() {
        var y = new Date().getFullYear();
        if (y > 2026) document.querySelectorAll(".zz-year").forEach(function (el) { el.textContent = y; });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", set); else set();
})();

// 頁尾資料提醒（作者 2026-12-24 要求）：網頁版資料存在瀏覽器，清「Cookie 和網站資料」會一起刪掉
(function () {
    if (window.__zzWallpaper || /ZhaiZhaiZai13App/.test(navigator.userAgent)) return;
    function add() {
        var box = document.querySelector("footer .footer-content") || document.querySelector("footer");
        if (!box || box.querySelector(".zz-data-warn")) return;
        var p = document.createElement("p");
        p.className = "zz-data-warn";
        p.style.cssText = "max-width:800px;width:calc(100% - 24px);box-sizing:border-box;margin:.8rem auto;padding:.55rem .9rem;border:1px dashed rgba(245,222,179,.45);color:#F5DEB3;font-size:.85rem;line-height:1.6;text-align:center";
        p.innerHTML = ["⚠ 筆記、月曆備註、加油紀錄等資料只存在本地。",
            "清除瀏覽資料時勾選「Cookie 和其他網站資料」會一起刪掉且無法復原，只清「快取的圖片和檔案」不受影響。",
            "清理前請先到「十三工具 → 💾 匯出設定」備份。"].map(function (t) { return '<span style="display:block;text-wrap:balance">' + t + "</span>"; }).join("");
        box.appendChild(p);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
})();

// 三星瀏覽器的深色模式會把網站再壓暗一次，網站擋不掉，只能教使用者關（作者 2026-12-30 要求，兩個做法都寫）。按「知道了」就不再出現
(function () {
    var KEY = "zzSamsungTip";
    if (!/SamsungBrowser/.test(navigator.userAgent) || /ZhaiZhaiZai13App/.test(navigator.userAgent) || window.top !== window) return;
    try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
    function add() {
        var d = document.createElement("div");
        d.className = "zz-samsung-tip"; d.setAttribute("role", "region"); d.setAttribute("aria-label", "三星瀏覽器顏色提示");
        d.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:950;max-width:560px;max-height:calc(100vh - 24px);overflow:auto;margin:0 auto;box-sizing:border-box;padding:1rem 1.1rem;background:#0a1628;color:#fff;border:2px solid #F5DEB3;font-size:1rem;line-height:1.65;text-align:left";
        d.innerHTML = '<div style="color:#F5DEB3;font-weight:700;font-size:1.1rem">畫面看起來太暗嗎？</div>' +
            '<div>三星瀏覽器的深色模式會把網站再壓暗一次。選一個做法就好：</div>' +
            '<div style="margin-top:.5rem"><b style="color:#F5DEB3">做法一</b>　點右下角選單 →「設定」→「實驗室」（有的版本在「實用功能」裡），打開「使用網站深色主題」，再重新整理。</div>' +
            '<div style="margin-top:.5rem"><b style="color:#F5DEB3">做法二</b>　點右下角選單，選「淺色模式」。</div>' +
            '<div style="font-size:.88rem;margin-top:.5rem;color:rgba(255,255,255,.75)">每個版本的選項名稱會有點不同。</div>' +
            '<button type="button" style="display:block;width:100%;min-height:44px;margin-top:.7rem;border:0;background:#F5DEB3;color:#0D1B2A;font:inherit;font-weight:700;cursor:pointer">知道了，不再顯示</button>';
        d.querySelector("button").addEventListener("click", function () {
            try { localStorage.setItem(KEY, "1"); } catch (e) { }
            d.remove();
        });
        document.documentElement.appendChild(d);   // body 進場時會移動，放外面才會固定在畫面下方
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
})();

// 全站配色切換：藍金（原本）、白金、黑金、粉黑、綠白、黑紅
// 做法：網站原本的顏色都寫死在 CSS 裡，這裡在載入後把「原本的配色」逐一換成所選配色，
// 不用改動每一頁的樣式。選擇存在 localStorage，全站共用。
(function () {
    var THEMES = {
        bluegold: { name: "藍金" },
        whitegold: { name: "白金", light: true, bgA: [226, 218, 200], bgB: [252, 249, 242], accent: [140, 102, 22], text: [40, 34, 28], shade: [255, 255, 255], canvas: "invert(1) hue-rotate(180deg) sepia(.35) brightness(1.05) opacity(.35)" },
        blackgold: { name: "黑金", bgA: [0, 0, 0], bgB: [28, 26, 22], accent: [218, 180, 70], text: [255, 255, 255], shade: [0, 0, 0], canvas: "grayscale(1) brightness(.75)" },
        pinkblack: { name: "粉黑", bgA: [6, 3, 5], bgB: [34, 18, 27], accent: [255, 150, 196], text: [255, 255, 255], shade: [0, 0, 0], canvas: "grayscale(1) sepia(1) hue-rotate(280deg) saturate(1.6) brightness(.7)" },
        greenwhite: { name: "綠白", light: true, bgA: [204, 228, 210], bgB: [246, 252, 247], accent: [28, 124, 72], text: [30, 46, 30], shade: [255, 255, 255], canvas: "invert(1) hue-rotate(180deg) sepia(.4) hue-rotate(60deg) brightness(1.05) opacity(.35)" },
        blackred: { name: "黑紅", bgA: [0, 0, 0], bgB: [34, 12, 12], accent: [228, 46, 56], text: [255, 255, 255], shade: [0, 0, 0], canvas: "grayscale(1) sepia(1) hue-rotate(320deg) saturate(2.2) brightness(.6)" }
    };
    var KEY = "zzTheme";
    // 色碼表、取色器、純色桌布：引用時加 data-keep，寫在元素上的顏色是工具內容，不換色
    var KEEP = !!(document.currentScript && document.currentScript.hasAttribute("data-keep"));
    var id = "bluegold";
    try { id = localStorage.getItem(KEY) || "bluegold"; } catch (e) { }
    if (!THEMES[id]) id = "bluegold";
    var T = THEMES[id];
    // 告訴瀏覽器這一頁本來就是深色（或淺色）設計，手機的深色模式才不會再把顏色壓暗一次（作者 2026-12-30 三星瀏覽器變黑）
    (function () {
        var cs = T.light ? "only light" : "dark", m = document.querySelector('meta[name="color-scheme"]') || document.createElement("meta");
        m.name = "color-scheme"; m.content = cs;
        if (!m.parentNode) document.head.appendChild(m);
        document.documentElement.style.colorScheme = cs;
    })();
    window.ZZTheme = { themes: THEMES, current: id, set: function (k) { window.ZZSwitch.go(function () { try { localStorage.setItem(KEY, k); } catch (e) { } location.reload(); }); } };
    // 換了配色再按上一頁：瀏覽器拿出的是舊畫面，配色不同就重新載入
    window.addEventListener("pageshow", function (e) {
        if (!e.persisted) return;
        var now; try { now = localStorage.getItem(KEY) || "bluegold"; } catch (er) { return; }
        if (THEMES[now] && now !== id) location.reload();
    });
    // 電腦版主視窗：告訴程式目前的配色和風格，桌面精靈和桌布才知道要換
    try { if (window.zzSetLook) window.zzSetLook(id, window.ZZStyle.current); } catch (e) { }
    // App 裡：手機桌面小工具跟著換色
    try { if (window.ZZ13App && window.ZZ13App.setTheme) window.ZZ13App.setTheme(id); } catch (e) { }
    if (id === "bluegold") { addPicker(); return; }

    var mix = function (a, b, t) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * t); }); };
    var ACC = [245, 222, 179];
    function mapRGB(r, g, b) {
        if (r === 245 && g === 222 && b === 179) return T.accent;
        if ((r === 255 && g === 240 && b === 207) || (r === 232 && g === 200 && b === 130)) return mix(T.accent, [255, 255, 255], .35);
        if (r === 99 && g === 86 && b === 61) return mix(T.accent, T.bgA, .55);          // 側目錄選中的深金
        if (r === 255 && g === 255 && b === 255) return T.text;
        if (T.light && r === 241 && g === 196 && b === 15) return mix(T.accent, T.text, .15);   // 假日黃字在淺色底看不清楚
        if (r === 0 && g === 0 && b === 0) return T.shade;
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = (mx + mn) / 510;
        if (L < 0.24 && b > r + 5) return mix(T.bgA, T.bgB, Math.min(1, L / 0.2));         // 深藍底色系
        if (T.light && L > 0.6 && b > r + 10 && mx - mn > 25) return mix(T.text, T.bgB, .45); // 淡藍字（淺色配色要換深）
        return null;
    }
    function hex2rgb(h) {
        h = h.slice(1);
        if (h.length === 3) h = h.replace(/(.)/g, "$1$1");
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    // 文字顏色另外算：換色後跟底色太接近的字要加深（淺色配色）或調亮（深色配色），看得清楚為準
    var lum = function (c) {
        var f = c.map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
        return .2126 * f[0] + .7152 * f[1] + .0722 * f[2];
    };
    var contrast = function (a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    var REF = mix(T.bgA, T.bgB, T.light ? .3 : .6);   // 卡片大概的底色
    function parse(v) {
        var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
        if (m) return hex2rgb(v).concat(1);
        if (/^white$/i.test(v)) return [255, 255, 255, 1];
        m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(v);
        return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[5] ? m[4] / 100 : +m[4]] : null;
    }
    var seen = {};
    function textColor(v) {
        if (v in seen) return seen[v];
        var c = parse(v);
        // 只管原本寫在深色底上的淺色字。幾乎透明的是裝飾，深色字是寫在金色按鈕上的，都不動
        if (!c || c[3] < .3 || lum(c.slice(0, 3)) < .18) return seen[v] = null;
        var o = mapRGB(c[0], c[1], c[2]), a = c[3], k = 0;
        if (!o) { if (!T.light) return seen[v] = null; o = c.slice(0, 3); }   // 淺綠、淺紅這類字在淺色底看不清楚
        while (contrast(mix(REF, o, a), REF) < 4.2 && k++ < 30) {
            if (a < 1) a = Math.min(1, a + .05); else o = mix(o, T.text, .1);
        }
        return seen[v] = "rgba(" + o.join(", ") + ", " + Math.round(a * 100) / 100 + ")";
    }
    // 自己有深色底的按鈕（例如紅底白字）字維持白色
    function darkOwnBg(s) {
        var m = /(?:^|[;{\s])background(?:-color|-image)?:[^;]*?(#[0-9a-f]{3,6}\b|rgba?\([^)]*\))/i.exec(s), c = m && parse(m[1]);
        return !!c && c[3] > .6 && !mapRGB(c[0], c[1], c[2]) && lum(c.slice(0, 3)) < .25;
    }
    function mapText(s) {
        if (!s || s.indexOf("rgb") < 0 && s.indexOf("#") < 0 && !/\b(white|black)\b/i.test(s)) return s;
        var own = T.light && darkOwnBg(s), keep = [];
        s = s.replace(/(^|[;{\s])(color|--muted):\s*(#[0-9a-fA-F]{3,6}\b|rgba?\([^)]*\)|white\b)/g, function (m, p, k, v) {
            var n = own ? v : textColor(v);
            if (!n) return m;
            keep.push(n);
            return p + k + ": \u0001" + (keep.length - 1) + "\u0001";
        });
        s = s.replace(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)/g, function (m, r, g, b, a) {
            var o = mapRGB(+r, +g, +b);
            if (!o) return m;
            return a !== undefined ? "rgba(" + o.join(", ") + ", " + a + ")" : "rgb(" + o.join(", ") + ")";
        });
        s = s.replace(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g, function (m) {
            var c = hex2rgb(m), o = mapRGB(c[0], c[1], c[2]);
            return o ? "rgb(" + o.join(", ") + ")" : m;
        });
        s = s.replace(/(:\s*)(white|black)\b/gi, function (m, p, w) {
            var o = w.toLowerCase() === "white" ? T.text : T.shade;
            return p + "rgb(" + o.join(", ") + ")";
        });
        return s.replace(/\u0001(\d+)\u0001/g, function (m, i) { return keep[i]; });
    }

    var doneSheets = new WeakSet(), doneEls = new WeakMap();
    function doRules(rules) {
        for (var i = 0; i < rules.length; i++) {
            var r = rules[i];
            if (r.cssRules && !r.style) { doRules(r.cssRules); continue; }
            if (r.style) {
                var t = r.style.cssText, n = mapText(t);
                if (n !== t) r.style.cssText = n;
                if (r.cssRules) doRules(r.cssRules);
            }
        }
    }
    function doSheets() {
        for (var i = 0; i < document.styleSheets.length; i++) {
            var sh = document.styleSheets[i];
            if (doneSheets.has(sh)) continue;
            var rules;
            try { rules = sh.cssRules; } catch (e) { continue; }    // 外站樣式讀不到，略過
            if (!rules) continue;
            doneSheets.add(sh);
            doRules(rules);
        }
    }
    function doEl(el) {
        if (!el.getAttribute || (el.closest && el.closest(".zz-theme, .city-scene"))) return;   // 首頁城市場景改用整體濾鏡
        var st = el.getAttribute("style");
        if (st && doneEls.get(el) !== st) {
            var n = mapText(st);
            doneEls.set(el, n);
            if (n !== st) el.setAttribute("style", n);
        }
    }
    function doTree(root) {
        if (KEEP) return;
        doEl(root);
        if (root.querySelectorAll) root.querySelectorAll("[style]").forEach(doEl);
    }

    // 先把底色換掉，避免閃一下原本的藍色
    var pre = document.createElement("style");
    pre.textContent = "html,body{background-color:rgb(" + mix(T.bgA, T.bgB, .4).join(",") + ") !important;color:rgb(" + T.text.join(",") + ")}" +
        ".sidebar a.active{background:rgb(" + mix(T.accent, T.light ? T.text : [0, 0, 0], .2).join(",") + ") !important;color:" + (contrast(T.accent, [255, 255, 255]) > 3 ? "#fff" : "#000") + " !important}" +
        (T.canvas ? ".hero canvas,#reaperCanvas,.animated-bg,.city-skyline,.city-street,.crowd,.city-haze{filter:" + T.canvas + "}" : "");
    (document.head || document.documentElement).appendChild(pre);
    doneSheets.add(pre.sheet);
    document.documentElement.setAttribute("data-theme", id);

    function run() { doSheets(); doTree(document.body || document.documentElement); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { run(); addPicker(); });
    else { run(); addPicker(); }
    window.addEventListener("load", run);
    new MutationObserver(function (ms) {
        var sheets = false;
        ms.forEach(function (m) {
            if (m.type === "attributes" && !KEEP) doEl(m.target);
            m.addedNodes && m.addedNodes.forEach(function (n) {
                if (n.nodeType !== 1) return;
                if (n.tagName === "STYLE" || n.tagName === "LINK") sheets = true;
                doTree(n);
            });
        });
        if (sheets) doSheets();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });

    // 配色選擇按鈕：標題列網站名稱旁的調色盤
    function addPicker() {
        if (window.__zzPicker) return;
        if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", addPicker); return; }
        var box = document.querySelector(".logo-container");
        if (!box) return;
        window.__zzPicker = true;
        var css = document.createElement("style");
        css.textContent =
            ".zz-theme{position:relative;display:inline-flex;margin-left:.45rem}" +
            ".zz-theme>button{width:34px;height:34px;border-radius:50%;border:1px solid rgba(245,222,179,.5);background:rgba(245,222,179,.06);color:#F5DEB3;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}" +
            ".zz-theme>button:hover{background:rgba(245,222,179,.18)}" +
            ".zz-theme svg{width:18px;height:18px}" +
            ".zz-theme-pop{position:absolute;top:42px;left:0;z-index:3000;display:none;grid-template-columns:repeat(3,auto);gap:6px;padding:8px;border-radius:12px;background:rgba(4,9,15,.97);border:1px solid rgba(245,222,179,.3);box-shadow:0 10px 26px rgba(0,0,0,.5)}" +
            ".zz-theme.open .zz-theme-pop{display:grid;max-width:calc(100vw - 16px);box-sizing:border-box}" +
            ".zz-theme-pop button{display:flex;flex-direction:column;align-items:center;gap:4px;background:none;border:1px solid transparent;border-radius:10px;padding:6px 8px;color:#fff;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}" +
            ".zz-theme-pop button:hover,.zz-theme-pop button.on{border-color:rgba(245,222,179,.6)}" +
            ".zz-theme-pop i{display:block;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.3)}" +
            "@media (max-width:420px){.logo-container{gap:6px}.zz-theme>button{width:30px;height:30px}.zz-theme{margin-left:0}}" +
            "@media (max-width:350px){.navbar{padding:0 .6rem}.logo{font-size:1.12rem}}";
        document.head.appendChild(css);
        var wrap = document.createElement("span");
        wrap.className = "zz-theme";
        wrap.innerHTML = '<button type="button" aria-label="切換配色" title="切換配色"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4.1-4-7.4-9-7.4z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/></svg></button><div class="zz-theme-pop" role="menu"></div>';
        var pop = wrap.querySelector(".zz-theme-pop");
        var SW = {
            bluegold: "linear-gradient(135deg,#0D1B2A 50%,#F5DEB3 50%)", whitegold: "linear-gradient(135deg,#FCF9F2 50%,#A88028 50%)",
            blackgold: "linear-gradient(135deg,#000 50%,#DAB446 50%)", pinkblack: "linear-gradient(135deg,#FF96C4 50%,#000 50%)",
            greenwhite: "linear-gradient(135deg,#1E844E 50%,#F6FCF7 50%)", blackred: "linear-gradient(135deg,#000 50%,#E42E38 50%)"
        };
        Object.keys(THEMES).forEach(function (k) {
            var b = document.createElement("button");
            b.type = "button";
            if (k === id) b.className = "on";
            b.innerHTML = '<i style="background:' + SW[k] + '"></i>' + THEMES[k].name;
            b.addEventListener("click", function (e) { e.stopPropagation(); window.ZZTheme.set(k); });
            pop.appendChild(b);
        });
        // 打開時依螢幕寬度擺放，不讓選單超出畫面
        function place() {
            pop.style.left = "0px";
            var r = pop.getBoundingClientRect(), pad = 8, dx = 0;
            if (r.right > innerWidth - pad) dx = innerWidth - pad - r.right;
            if (r.left + dx < pad) dx = pad - r.left;
            pop.style.left = dx + "px";
        }
        wrap.firstChild.addEventListener("click", function (e) { e.stopPropagation(); wrap.classList.toggle("open"); if (wrap.classList.contains("open")) place(); });
        addEventListener("resize", function () { if (wrap.classList.contains("open")) place(); });
        document.addEventListener("click", function () { wrap.classList.remove("open"); });
        // 風格切換：按一下就在像素和一般之間換。圖示是按下去會變成的樣子
        var st = document.createElement("span"), PIX = window.ZZStyle.current === "pixel", tip = (PIX ? "切換成一般風格" : "切換成像素風格") + (window.ZZStyle.restarts ? "，切換後會自己重新啟動" : "");
        st.className = "zz-theme zz-style";
        st.innerHTML = '<button type="button" aria-label="' + tip + '" title="' + tip + '"><svg viewBox="0 0 24 24" aria-hidden="true" ' + (PIX
            ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/><path d="M12 8l4 7H8z" fill="currentColor"/>'
            : 'fill="currentColor" shape-rendering="crispEdges"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/>') + "</svg></button>";
        st.firstChild.addEventListener("click", function (e) { e.stopPropagation(); window.ZZStyle.toggle(); });
        var after = box.querySelector(".dl-btns");
        box.appendChild(wrap);
        box.appendChild(st);
        if (after) { box.insertBefore(wrap, after); box.insertBefore(st, after); }
    }
})();

// 動畫：首頁工具像素爆炸入場（作者 2026-12-24 要求），一般風格換成三角碎片
// 只在首頁載入時跑一次，跑完就移除，平常不佔效能。桌布模式、系統要求減少動態時不跑。
(function () {
    if (window.__zzWallpaper || window.__zzFx) return;
    window.__zzFx = true;
    var reduce = false;
    try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { }
    if (reduce) return;
    var Z = window.ZZTheme || {}, T = (Z.themes && Z.themes[Z.current]) || {};
    var ACC = T.accent || [245, 222, 179], BG = T.bgA || [13, 27, 42];
    var acc = "rgb(" + ACC.join(",") + ")", bg = "rgb(" + BG.join(",") + ")";
    var root = document.documentElement;

    var css = document.createElement("style");
    css.textContent =
        "html.zz-intro .live-clock,html.zz-intro .stopwatch,html.zz-intro .countdown,html.zz-intro .weather,html.zz-intro .mini-cal,html.zz-intro .holiday-countdown{opacity:0}";
    (document.head || root).appendChild(css);

    var fromTr = false;   // 換頁方塊轉場：作者 覺得看久會累，2026-12-24 刪掉

    // 首頁工具像素爆炸入場
    var isHome = /\/(index\.html)?$/.test(location.pathname);
    if (!isHome) return;
    root.classList.add("zz-intro");
    var SEL = [".live-clock", ".weather", ".stopwatch", ".mini-cal", ".countdown", ".holiday-countdown"];
    function intro() {
        var cards = [];
        SEL.forEach(function (s) {
            var el = document.querySelector(s);
            if (!el) return;
            var r = el.getBoundingClientRect();
            if (r.width < 10 || r.bottom < 0 || r.top > innerHeight) { el.style.opacity = ""; return; }
            cards.push({ el: el, r: r });
        });
        cards.sort(function (a, b) { return a.r.top - b.r.top || a.r.left - b.r.left; });
        root.classList.remove("zz-intro");
        if (!cards.length) return;
        cards.forEach(function (c) { c.el.style.opacity = "0"; });
        var cv = document.createElement("canvas");
        cv.width = innerWidth; cv.height = innerHeight;
        cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147482000;pointer-events:none";
        root.appendChild(cv);
        var PIX = !window.ZZStyle || window.ZZStyle.current === "pixel";
        var ctx = cv.getContext("2d"), P = PIX ? 12 : 34, NEO = PIX ? ["rgba(0,240,255,.9)", "rgba(255,0,110,.85)"] : ["rgba(" + ACC.join(",") + ",.55)", "rgba(" + ACC.join(",") + ",.3)"];
        cards.forEach(function (c, k) {
            var r = c.r, cx = r.left + r.width / 2, cy = r.top + r.height / 2, ps = [];
            for (var y = r.top; y < r.bottom; y += P) for (var x = r.left; x < r.right; x += P) {
                var ang = Math.random() * Math.PI * 2, dist = 60 + Math.random() * Math.max(r.width, r.height) * .9;
                ps.push({
                    tx: x, ty: y, w: Math.min(P, r.right - x), h: Math.min(P, r.bottom - y),
                    bx: x + Math.cos(ang) * dist, by: y + Math.sin(ang) * dist,
                    col: Math.random() < (PIX ? .07 : .4) ? NEO[Math.random() < .5 ? 0 : 1] : (Math.random() < .55 ? acc : bg),
                    off: Math.random(), a: .55 + Math.random() * .45
                });
            }
            c.ps = ps; c.cx = cx; c.cy = cy; c.t0 = k * 90; c.shown = false;
        });
        var BURST = 520, FADE = 360, start = performance.now();
        function ease(t) { return 1 - Math.pow(1 - t, 3); }
        function frame(now) {
            var t = now - start, live = false;
            ctx.clearRect(0, 0, cv.width, cv.height);
            cards.forEach(function (c) {
                var lt = t - c.t0;
                if (lt < 0) { live = true; return; }
                if (lt >= BURST && !c.shown) { c.shown = true; c.el.style.opacity = ""; }
                if (lt > BURST + FADE) return;
                live = true;
                for (var i = 0; i < c.ps.length; i++) {
                    var p = c.ps[i], x, y, s = 1;
                    if (lt < BURST) {
                        // 從中心炸開到外圍，再聚回自己的格子
                        var u = ease(Math.min(1, lt / BURST)), m = 1 - u;
                        x = m * m * c.cx + 2 * m * u * p.bx + u * u * p.tx;
                        y = m * m * c.cy + 2 * m * u * p.by + u * u * p.ty;
                        s = .4 + .6 * u;
                        ctx.globalAlpha = p.a;
                    } else {
                        // 格子隨機消失，露出工具
                        var f = (lt - BURST) / FADE;
                        if (p.off < f) continue;
                        x = p.tx; y = p.ty;
                        ctx.globalAlpha = p.a * (1 - f * .5);
                    }
                    ctx.fillStyle = p.col;
                    if (PIX) { ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(p.w * s), Math.ceil(p.h * s)); continue; }
                    // 一般風格：每格斜切成兩片三角形，邊飛邊轉，最後拼成一格
                    var k = lt < BURST ? 1 - u : 0, w = p.w * s / 2, h = p.h * s / 2, gap = k * 14;
                    ctx.save(); ctx.translate(x + w, y + h); ctx.rotate(k * (p.off * 6 - 3));
                    ctx.beginPath();
                    ctx.moveTo(-w - gap, -h - gap); ctx.lineTo(w - gap, -h - gap); ctx.lineTo(-w - gap, h - gap); ctx.closePath();
                    ctx.moveTo(w + gap, h + gap); ctx.lineTo(w + gap, -h + gap); ctx.lineTo(-w + gap, h + gap); ctx.closePath();
                    ctx.fill(); ctx.restore();
                }
            });
            ctx.globalAlpha = 1;
            if (live && t < 4000) requestAnimationFrame(frame);
            else { cards.forEach(function (c) { c.el.style.opacity = ""; }); cv.remove(); }
        }
        requestAnimationFrame(frame);
    }
    function go() { setTimeout(intro, fromTr ? 260 : 80); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
    setTimeout(function () { root.classList.remove("zz-intro"); }, 4000);   // 保險：出錯也一定會顯示
})();

// 離線快取：基礎功能沒網路也能打開（見 sw.js）
(function () {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    var me = document.currentScript && document.currentScript.src;
    if (!me) return;
    var sw = new URL("../sw.js", me);
    window.addEventListener("load", function () {
        navigator.serviceWorker.register(sw.href, { scope: new URL("../", me).pathname }).catch(function () { });
    });
})();

// 只用鍵盤或螢幕閱讀器也能操作：標籤配對旁邊的輸入框，點得到的圖片和展開箭頭能用 Tab 選、Enter 開、Esc 關
(function () {
    var SEL = ".toggle-button, img.zoomable, td.img-box img";
    function name(e) { return e.getAttribute("aria-label") || e.title || e.placeholder || (e.labels && e.labels.length); }
    function go() {
        document.querySelectorAll("label:not([for])").forEach(function (l) {
            var c = l.nextElementSibling;
            if (l.control || !c) return;
            if (!c.matches("input, select, textarea")) { var q = c.querySelectorAll("input, select, textarea"); c = q.length === 1 ? q[0] : null; }
            if (c && c.id && !name(c)) l.htmlFor = c.id;
        });
        document.querySelectorAll("input[type=range], input[type=number]").forEach(function (e) {   // 數字框旁邊的滑桿沿用同一個名稱
            var l = !name(e) && e.closest(".field"); l = l && l.querySelector("label");
            if (l) e.setAttribute("aria-label", l.textContent.trim() + (e.type === "range" ? "滑桿" : ""));
        });
        document.querySelectorAll(SEL).forEach(function (e) {
            e.tabIndex = 0;
            e.setAttribute("role", "button");
            if (e.classList.contains("toggle-button")) e.setAttribute("aria-label", "展開或收合章節");
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
    document.addEventListener("keydown", function (e) {
        var t = e.target;
        if (e.key === "Escape") document.querySelectorAll("img.zoomed").forEach(function (i) { i.classList.remove("zoomed"); });
        else if ((e.key === "Enter" || e.key === " ") && t.matches && t.matches(SEL)) { e.preventDefault(); t.click(); }
    });
})();
