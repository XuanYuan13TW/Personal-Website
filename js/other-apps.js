// 首頁左下角：電腦版放「清理電腦垃圾」「十三震天響」，手機 App 放「清理手機垃圾」，一般瀏覽器不顯示
// 三個都是獨立程式。有裝就直接打開，沒裝就再點一次下載安裝
(function () {
    if (window.__zzWallpaper) return;
    const APP = window.ZZ13App, phone = APP && typeof APP.openCleaner === "function", pc = typeof window.zzOpenApp === "function";
    const LIST = phone ? [["phone", "🧹 清理手機垃圾", "打開手機清理工具"]]
        : pc ? [["audio", "🔊 十三震天響", "打開十三震天響，調整電腦音效"], ["cleaner", "🧹 清理電腦垃圾", "打開電腦清理工具，Windows 會先問要不要允許"]] : [];
    if (!LIST.length) return;
    const css = document.createElement("style");
    css.textContent = ".other-app{position:fixed;left:20px;z-index:9999;padding:10px 16px;border-radius:0;border:1px solid rgba(245,222,179,.55);" +
        "background:linear-gradient(135deg,#F5DEB3 8px,transparent 8.5px),linear-gradient(315deg,#F5DEB3 8px,transparent 8.5px),rgba(6,14,26,.88);" +
        "color:#F5DEB3;font:700 14px Arial,'Microsoft JhengHei',sans-serif;letter-spacing:.06em;cursor:pointer}" +
        ".other-app:hover{background:#F5DEB3;color:#0D1B2A}.other-app:disabled{cursor:default;opacity:.85}" +
        "@media (max-width:768px){.other-app{left:14px}}";
    document.head.appendChild(css);
    const btns = {};
    const open = k => Promise.resolve(phone ? APP.openCleaner() : window.zzOpenApp(k));
    const get = k => phone ? APP.getCleaner() : window.zzGetApp(k);
    // 顯示一段話，secs 秒後變回原本的名稱
    function say(k, text, secs) {
        const o = btns[k];
        clearTimeout(o.t);
        o.b.textContent = text; place();
        if (secs) o.t = setTimeout(() => { o.b.textContent = o.name; place(); o.ask = o.b.disabled = false; }, secs * 1000);
    }
    window.onZZApp = (k, text, end) => { if (btns[k]) say(k, text, end ? 5 : 0); };
    LIST.forEach(([k, name, title]) => {
        const b = document.createElement("button"), o = btns[k] = { b, name, ask: false, t: 0 };
        b.type = "button"; b.className = "other-app"; b.textContent = name; b.title = title;
        b.onclick = () => {
            if (o.ask) {
                o.ask = false; b.disabled = true;
                say(k, "準備下載…");
                get(k);
                return;
            }
            b.disabled = true;
            open(k).then(r => {
                b.disabled = false;
                if (r === "missing") { o.ask = true; say(k, "⬇ 還沒安裝，再點一次下載", 8); }
                else if (r === "cancel") say(k, "沒有允許，已取消", 4);
                else if (r !== "opened") say(k, "打不開，請再試一次", 4);
            }, () => { b.disabled = false; say(k, "打不開，請再試一次", 4); });
        };
        document.body.appendChild(b);
    });
    // 電腦版排在「開啟桌面精靈」右邊同一列，不擋上面的天氣。視窗太窄就往上疊
    function place() {
        const w = document.getElementById("openWidgetBtn"), first = w ? w.getBoundingClientRect().right + 12 : 20;
        let x = first, up = 136;
        LIST.forEach(([k]) => {
            const b = btns[k].b;
            if (!phone && x + b.offsetWidth < innerWidth - 110) { b.style.left = x + "px"; b.style.bottom = "24px"; x += b.offsetWidth + 12; }
            else { b.style.left = ""; b.style.bottom = (phone ? 24 : up) + "px"; up += 56; }
        });
    }
    place();
    window.addEventListener("load", place); window.addEventListener("resize", place);
    if (document.fonts) document.fonts.ready.then(place);
})();
