// 全站共用：左上角下載標籤。電腦顯示「電腦版下載」，Android 手機顯示「手機版下載」，在 App 裡不顯示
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
        (android ? "@media (max-width:420px){.desktop-download{font-size:.7rem;padding:.2rem .55rem;margin-left:.2rem}}"
                 : "@media (max-width:900px){.desktop-download{display:none}}");
    document.head.appendChild(css);
    var a = document.createElement("a");
    a.className = "desktop-download";
    if (android) {
        a.href = base + "downloads/ZhaiZhaiZai13.apk";
        a.setAttribute("download", "宅十三助手.apk");
        a.title = "宅十三助手 Android 版，內容和網站同步，會自動更新";
        a.textContent = "⬇ 手機版下載";
    } else {
        a.href = base + "downloads/ZhaiZhaiZai13.exe";
        a.setAttribute("download", "宅十三助手.exe");
        a.title = "宅十三助手 Windows 10／11 版，內容和網站同步，會自動更新";
        a.textContent = "⬇ 電腦版下載";
    }
    box.appendChild(a);
})();
