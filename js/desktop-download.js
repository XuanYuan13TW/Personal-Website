// 全站共用：左上角「電腦版下載」標籤
(function () {
    var box = document.querySelector(".logo-container");
    if (!box || document.querySelector(".desktop-download")) return;
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/js\/desktop-download\.js.*$/, "") : "";
    var css = document.createElement("style");
    css.textContent =
        ".desktop-download{display:inline-flex;align-items:center;gap:.3rem;margin-left:.4rem;padding:.25rem .7rem;" +
        "border:1px solid rgba(245,222,179,.5);border-radius:999px;color:#F5DEB3;font-size:.78rem;letter-spacing:.06em;" +
        "text-decoration:none;white-space:nowrap;background:rgba(245,222,179,.06);transition:background .2s,color .2s}" +
        ".desktop-download:hover{background:#F5DEB3;color:#0D1B2A}" +
        "@media (max-width:900px){.desktop-download{display:none}}";
    document.head.appendChild(css);
    var a = document.createElement("a");
    a.className = "desktop-download";
    a.href = base + "downloads/ZhaiZhaiZai13.exe";
    a.setAttribute("download", "宅宅仔十三電腦版.exe");
    a.title = "Windows 10／11 電腦版，內容和網站同步";
    a.textContent = "⬇ 電腦版下載";
    box.appendChild(a);
})();
