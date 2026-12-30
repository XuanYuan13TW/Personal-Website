// 2026-12-30 搬家到 xuanyuan13.com（作者：「直接轉」）。每頁最先載入，要在 theme.js 讀設定之前。
// 舊網址：把存在這個瀏覽器的資料放在網址 # 後面（不會送到伺服器），整頁轉到新網址。
// 新網址：收下資料，只收一次，再把網址清乾淨。
// 電腦版和手機 App 照舊開舊網址，不轉。要留在舊網址看，網址加 ?stay
(function () {
    var OLD = "https://xuanyuan13tw.github.io", DIR = "/Personal-Website", NEW = "https://xuanyuan13.com", TAG = "#zzmove=", DONE = "zzMovedIn";
    var root = document.documentElement;
    if (location.origin === OLD) {
        return;   // 先讓新網址準備好再打開
        if (window.top !== window || window.ZZ13App || window.__zzWallpaper || (window.chrome && chrome.webview) || /ZhaiZhaiZai13App/.test(navigator.userAgent)) return;
        if (navigator.onLine === false || /[?&]stay\b/.test(location.search) || location.pathname.indexOf(DIR + "/") !== 0) return;
        var hash = location.hash;
        try {
            var data = {}, n = 0;
            for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k !== DONE) { data[k] = localStorage.getItem(k); n++; } }
            if (n) hash = TAG + encodeURIComponent(JSON.stringify({ data: data, hash: hash }));
        } catch (e) { }
        if (hash.length > 1000000) return;   // 太多，網址放不下：留在舊網址，資料才不會看起來不見
        root.style.visibility = "hidden";
        location.replace(NEW + location.pathname.slice(DIR.length) + location.search + hash);
        return;
    }
    if (location.href.indexOf("http://xuanyuan13.com/") === 0) { location.replace("https" + location.href.slice(4)); return; }   // 沒加密的網址：轉到加密的
    if (location.origin !== NEW || location.hash.indexOf(TAG) !== 0) return;
    var o = null;
    try { o = JSON.parse(decodeURIComponent(location.hash.slice(TAG.length))); } catch (e) { }
    var back = o && typeof o.hash === "string" && o.hash.charAt(0) === "#" ? o.hash : "";
    history.replaceState(null, "", location.pathname + location.search + back);
    try {
        if (!o || !o.data || typeof o.data !== "object" || localStorage.getItem(DONE)) return;
        // 只收從舊網址來的，別人做的連結塞不進資料。瀏覽器沒說從哪來時先問
        var from = document.referrer;
        if (from ? from.indexOf(OLD + "/") !== 0 : !confirm("要把你在舊網址存的筆記、備註和設定放進來嗎？\n如果你剛剛不是從宅宅仔十三的舊網址過來，請按取消。")) return;
        Object.keys(o.data).forEach(function (k) {
            var v = o.data[k], now = localStorage.getItem(k);
            if (typeof v === "string" && (now === null || v.length > now.length)) localStorage.setItem(k, v);   // 兩邊都有就留內容多的
        });
        localStorage.setItem(DONE, new Date().toISOString());
    } catch (e) { }
})();
