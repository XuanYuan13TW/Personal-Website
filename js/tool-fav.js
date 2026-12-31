// 十三工具包：按卡片右上角的星星置頂，再按一次取消。順序照按的先後，存在 localStorage zzFavTools
(function () {
    const KEY = "zzFavTools", grid = document.getElementById("toolGrid");
    if (!grid) return;
    const all = [...grid.querySelectorAll(".tool-card")], parts = [...grid.children], id = c => c.getAttribute("href");
    // 檔案、音檔、影片轉換原本是三張卡片，併成一張後，以前置頂的照樣算數
    const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? [...new Set(a.map(k => String(k).replace(/^(tools\/file-converter\/index\.html)#.*/, "$1")))] : []; } catch (e) { return []; } };
    const css = document.createElement("style");
    css.textContent = ".fav-star{position:absolute;top:0;right:0;z-index:3;width:44px;height:44px;display:flex;align-items:center;justify-content:center;" +
        "font-size:1.25rem;line-height:1;color:rgba(245,222,179,.45);cursor:pointer;user-select:none;-webkit-user-select:none}" +
        ".fav-star:hover,.fav-star:focus-visible{color:#F5DEB3}.fav-star[aria-pressed=true]{color:#FFC93C}" +
        ".tool-card.fav{border-color:rgba(255,201,60,.6)}";
    document.head.appendChild(css);
    const pinned = document.createElement("h3");
    pinned.className = "tool-cat"; pinned.textContent = "★ 置頂";
    function draw() {
        const list = read(), top = list.map(k => all.find(c => id(c) === k)).filter(Boolean);
        all.forEach(c => {
            const on = top.includes(c), s = c.querySelector(".fav-star"), name = c.querySelector(".tool-card-title").textContent.trim();
            c.classList.toggle("fav", on);
            s.textContent = on ? "★" : "☆";
            s.setAttribute("aria-pressed", on); s.title = on ? "取消置頂" : "置頂";
            s.setAttribute("aria-label", (on ? "取消置頂：" : "置頂：") + name);
        });
        // 分類照網頁上的順序，整類都置頂了就不留空標題
        const rest = parts.filter((n, i) => {
            if (!n.matches(".tool-cat")) return !top.includes(n);
            for (let k = i + 1; k < parts.length && !parts[k].matches(".tool-cat"); k++) if (!top.includes(parts[k])) return true;
            return false;
        });
        parts.filter(n => n.matches(".tool-cat") && !rest.includes(n)).forEach(n => n.remove());
        if (!top.length) pinned.remove();
        grid.append(...(top.length ? [pinned] : []), ...top, ...rest);
        if (typeof filterTools === "function") filterTools();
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
})();
