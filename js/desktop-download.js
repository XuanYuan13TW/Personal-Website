// 全站共用：左上角下載標籤。電腦顯示「電腦版下載」和「手機版下載」（視窗縮窄也顯示），Android 手機只顯示「手機版下載」，在 App 裡不顯示
(function () {
    var ua = navigator.userAgent;
    if (/ZhaiZhaiZai13App/.test(ua)) return;
    var android = /Android/i.test(ua);
    var box = document.querySelector(".logo-container");
    if (!box || document.querySelector(".desktop-download")) return;
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/js\/desktop-download\.js.*$/, "") : "";
    var css = document.createElement("style");
    css.textContent =
        ".desktop-download{display:inline-flex;align-items:center;gap:.3rem;margin-left:.4rem;padding:.25rem .7rem;" +
        "border:1px solid rgba(245,222,179,.5);border-radius:999px;color:#F5DEB3;font-size:.78rem;letter-spacing:.06em;" +
        "text-decoration:none;white-space:nowrap;background:rgba(245,222,179,.06);transition:background .2s,color .2s}" +
        ".desktop-download:hover{background:#F5DEB3;color:#0D1B2A}" +
        ".dl-stack{display:inline-flex;flex-direction:column;gap:3px;margin-left:.4rem}" +
        ".dl-stack .desktop-download{margin-left:0;font-size:.68rem;padding:.08rem .6rem;justify-content:center}" +
        (android ? "@media (max-width:420px){.desktop-download{font-size:.7rem;padding:.2rem .55rem;margin-left:.2rem}}"
                 : "@media (max-width:420px){.dl-stack .desktop-download{font-size:.62rem;padding:.05rem .45rem}}");
    document.head.appendChild(css);
    var holder = box;
    if (!android) {   // 電腦上兩個按鈕上下疊，不佔導覽列寬度
        holder = document.createElement("span");
        holder.className = "dl-stack desktop-download-wrap";
        box.appendChild(holder);
    }
    function add(href, file, title, text) {
        var a = document.createElement("a");
        a.className = "desktop-download";
        a.href = base + href;
        a.setAttribute("download", file);
        a.title = title;
        a.textContent = text;
        holder.appendChild(a);
    }
    if (!android) add("downloads/宅十三助手.exe", "宅十三助手.exe", "宅十三助手 Windows 10／11 版，內容和網站同步，會自動更新", "⬇ 電腦版下載");
    add("downloads/宅十三助手.apk", "宅十三助手.apk", "宅十三助手 Android 版，內容和網站同步，會自動更新。在電腦下載後傳到手機安裝", "⬇ 手機版下載");
})();
