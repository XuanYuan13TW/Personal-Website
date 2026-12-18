// 全站共用：回到頁首浮空按鈕
(function () {
    if (document.getElementById("backToTop")) return;
    var css = document.createElement("style");
    css.textContent =
        "#backToTop{position:fixed;right:22px;bottom:24px;z-index:9999;width:48px;height:48px;" +
        "border-radius:50%;border:1px solid rgba(245,222,179,.35);background:rgba(6,14,26,.45);" +
        "color:rgba(245,222,179,.85);font-size:22px;line-height:1;display:flex;align-items:center;justify-content:center;" +
        "cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);backdrop-filter:blur(6px);" +
        "opacity:0;visibility:hidden;transform:translateY(12px);transition:opacity .25s,transform .25s,visibility .25s,background .2s}" +
        "#backToTop.show{opacity:.75;visibility:visible;transform:translateY(0)}" +
        "#backToTop:hover{opacity:1;background:rgba(245,222,179,.8);color:#0D1B2A}" +
        "#backToTop:focus-visible{outline:2px solid #F5DEB3;outline-offset:3px}" +
        "@media (max-width:600px){#backToTop{right:14px;bottom:16px;width:44px;height:44px;font-size:20px}}";
    document.head.appendChild(css);
    var btn = document.createElement("button");
    btn.id = "backToTop";
    btn.type = "button";
    btn.title = "回到頁首";
    btn.setAttribute("aria-label", "回到頁首");
    btn.textContent = "▲";
    btn.addEventListener("click", function () {
        window.scrollTo({ top: 0, behavior: "smooth" });
    });
    document.body.appendChild(btn);
    function toggle() {
        btn.classList.toggle("show", window.scrollY > 300);
    }
    window.addEventListener("scroll", toggle, { passive: true });
    toggle();
})();
