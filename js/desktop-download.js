// 全站共用：網站名稱旁的圓形下載按鈕。電腦顯示電腦版和手機版兩顆，Android 手機只顯示手機版，在 App 裡不顯示
(function () {
    var ua = navigator.userAgent;
    if (/ZhaiZhaiZai13App/.test(ua)) return;
    var android = /Android/i.test(ua);
    var box = document.querySelector(".logo-container");
    if (!box || document.querySelector(".desktop-download")) return;
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/js\/desktop-download\.js.*$/, "") : "";
    var css = document.createElement("style");
    css.textContent =
        ".dl-btns{display:inline-flex;gap:.4rem;margin-left:.55rem;align-items:center}" +
        ".desktop-download{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;" +
        "border:1px solid rgba(245,222,179,.5);color:#F5DEB3;background:rgba(245,222,179,.06);text-decoration:none;flex:0 0 auto;" +
        "transition:background .2s,color .2s,transform .2s}" +
        ".desktop-download:hover{background:#F5DEB3;color:#0D1B2A;transform:translateY(-1px)}" +
        ".desktop-download svg{width:18px;height:18px}" +
        "@media (max-width:420px){.desktop-download{width:30px;height:30px}.desktop-download svg{width:16px;height:16px}.dl-btns{margin-left:.35rem;gap:.3rem}}";
    document.head.appendChild(css);
    var holder = document.createElement("span");
    holder.className = "dl-btns";
    box.appendChild(holder);
    var PC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="13" rx="2"/><path d="M8 21h8M12 16v5"/></svg>';
    var PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>';
    function add(href, file, title, svg) {
        var a = document.createElement("a");
        a.className = "desktop-download";
        a.href = base + href;
        a.setAttribute("download", file);
        a.setAttribute("aria-label", title);
        a.title = title;
        a.innerHTML = svg;
        holder.appendChild(a);
    }
    if (!android) add("downloads/宅十三助手.exe", "宅十三助手.exe", "下載電腦版（Windows 10／11），內容和網站同步，會自動更新", PC);
    add("downloads/宅十三助手.apk", "宅十三助手.apk", "下載手機版（Android），內容和網站同步，會自動更新", PHONE);
})();
