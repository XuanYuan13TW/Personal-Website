// 十三工具包：按卡片右上角的星星置頂，再按一次取消。順序照按的先後，存在 localStorage zzFavTools
(function () {
    const KEY = "zzFavTools", grid = document.getElementById("toolGrid");
    if (!grid) return;
    const all = [...grid.querySelectorAll(".tool-card")], id = c => c.getAttribute("href");
    const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const css = document.createElement("style");
    css.textContent = ".fav-star{position:absolute;top:0;right:0;z-index:3;width:44px;height:44px;display:flex;align-items:center;justify-content:center;" +
        "font-size:1.25rem;line-height:1;color:rgba(245,222,179,.45);cursor:pointer;user-select:none;-webkit-user-select:none}" +
        ".fav-star:hover,.fav-star:focus-visible{color:#F5DEB3}.fav-star[aria-pressed=true]{color:#FFC93C}" +
        ".tool-card.fav{border-color:rgba(255,201,60,.6)}" +
        ".fav-line{flex:0 0 100%;height:1px;background:rgba(245,222,179,.3)}";
    document.head.appendChild(css);
    const line = document.createElement("div");
    line.className = "fav-line"; line.setAttribute("aria-hidden", "true");
    function draw() {
        const list = read(), top = list.map(k => all.find(c => id(c) === k)).filter(Boolean), rest = all.filter(c => !top.includes(c));
        all.forEach(c => {
            const on = top.includes(c), s = c.querySelector(".fav-star"), name = c.querySelector(".tool-card-title").textContent.trim();
            c.classList.toggle("fav", on);
            s.textContent = on ? "★" : "☆";
            s.setAttribute("aria-pressed", on); s.title = on ? "取消置頂" : "置頂";
            s.setAttribute("aria-label", (on ? "取消置頂：" : "置頂：") + name);
        });
        grid.append(...top, ...(top.length && rest.length ? [line] : []), ...rest);
        if (!top.length || !rest.length) line.remove();
    }
    function toggle(e, c) {
        e.preventDefault(); e.stopPropagation();   // 不要打開工具
        const list = read(), k = id(c), i = list.indexOf(k);
        if (i < 0) list.push(k); else list.splice(i, 1);
        try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (err) { }
        draw();
        c.querySelector(".fav-star").focus({ preventScroll: true });
    }
    all.forEach(c => {
        const s = document.createElement("span");
        s.className = "fav-star"; s.tabIndex = 0; s.setAttribute("role", "button");
        s.onclick = e => toggle(e, c);
        s.onkeydown = e => { if (e.key === "Enter" || e.key === " ") toggle(e, c); };
        c.appendChild(s);
    });
    draw();
    window.addEventListener("storage", e => { if (e.key === KEY) draw(); });
    // 搜尋時不需要分隔線
    const box = document.getElementById("toolSearch"), hide = () => { line.style.display = box.value.trim() ? "none" : ""; };
    box.addEventListener("input", hide); window.addEventListener("pageshow", () => setTimeout(hide, 0));
})();
