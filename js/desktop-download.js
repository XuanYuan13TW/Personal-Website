// 全站共用：下載按鈕。寬畫面放在網站名稱旁（圓形圖示），手機排版收進漢堡選單裡（手機版、電腦版都有，App 裡也顯示）
(function () {
    var ua = navigator.userAgent;
    var inApp = /ZhaiZhaiZai13App/.test(ua);
    var android = /Android/i.test(ua);
    var box = document.querySelector(".logo-container");
    if (!box || document.querySelector(".dl-btns")) return;
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/js\/desktop-download\.js.*$/, "") : "";
    var css = document.createElement("style");
    css.textContent =
        ".dl-btns{display:inline-flex;gap:.4rem;margin-left:.55rem;align-items:center}" +
        ".desktop-download{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;" +
        "border:1px solid rgba(245,222,179,.5);color:#F5DEB3;background:rgba(245,222,179,.06);text-decoration:none;flex:0 0 auto;" +
        "transition:background .2s,color .2s,transform .2s}" +
        ".desktop-download:hover{background:#F5DEB3;color:#0D1B2A;transform:translateY(-1px)}" +
        ".desktop-download svg{width:18px;height:18px}" +
        ".nav-links .nav-dl{display:none}" +
        ".nav-dl a{display:inline-flex;align-items:center;gap:.45rem;color:#F5DEB3 !important}" +
        ".nav-dl svg{width:18px;height:18px}" +
        // 手機排版（漢堡選單）：下載收進選單裡，標題列不放圓按鈕
        "@media (max-width:768px){.dl-btns{display:none}.nav-links .nav-dl{display:list-item}}";
    document.head.appendChild(css);
    var holder = document.createElement("span");
    holder.className = "dl-btns";
    if (!inApp) box.appendChild(holder);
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
    // 選單裡的下載項目（手機排版才顯示，App 裡也有）
    var nav = document.querySelector(".nav-links");
    function addMenu(href, file, text, svg) {
        if (!nav) return;
        var li = document.createElement("li");
        li.className = "nav-dl";
        var a = document.createElement("a");
        a.href = base + href;
        a.setAttribute("download", file);
        a.innerHTML = svg + "<span>" + text + "</span>";
        li.appendChild(a);
        nav.appendChild(li);
    }
    addMenu("downloads/宅十三助手.apk", "宅十三助手.apk", "手機版下載", PHONE);
    addMenu("downloads/宅十三助手.exe", "宅十三助手.exe", "電腦版下載", PC);
    if (!android) add("downloads/宅十三助手.exe", "宅十三助手.exe", "下載電腦版（Windows 10／11），內容和網站同步，會自動更新", PC);
    add("downloads/宅十三助手.apk", "宅十三助手.apk", "下載手機版（Android），內容和網站同步，會自動更新", PHONE);
})();
