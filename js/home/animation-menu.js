// 首頁動畫選單：放在配色按鈕旁邊，選了存 localStorage zzAnim 後重新整理
(function () {
    const LIST = [["plain", '<svg viewBox="0 0 10 10" width="20" height="20" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><rect x="0" y="0" width="1" height="1"/><rect x="1" y="0" width="1" height="1"/><rect x="2" y="0" width="1" height="1"/><rect x="3" y="0" width="1" height="1"/><rect x="4" y="0" width="1" height="1"/><rect x="5" y="0" width="1" height="1"/><rect x="6" y="0" width="1" height="1"/><rect x="7" y="0" width="1" height="1"/><rect x="8" y="0" width="1" height="1"/><rect x="9" y="0" width="1" height="1"/><rect x="0" y="1" width="1" height="1"/><rect x="9" y="1" width="1" height="1"/><rect x="0" y="2" width="1" height="1"/><rect x="2" y="2" width="1" height="1"/><rect x="3" y="2" width="1" height="1"/><rect x="6" y="2" width="1" height="1"/><rect x="7" y="2" width="1" height="1"/><rect x="9" y="2" width="1" height="1"/><rect x="0" y="3" width="1" height="1"/><rect x="2" y="3" width="1" height="1"/><rect x="3" y="3" width="1" height="1"/><rect x="6" y="3" width="1" height="1"/><rect x="7" y="3" width="1" height="1"/><rect x="9" y="3" width="1" height="1"/><rect x="0" y="4" width="1" height="1"/><rect x="9" y="4" width="1" height="1"/><rect x="0" y="5" width="1" height="1"/><rect x="9" y="5" width="1" height="1"/><rect x="0" y="6" width="1" height="1"/><rect x="2" y="6" width="1" height="1"/><rect x="3" y="6" width="1" height="1"/><rect x="6" y="6" width="1" height="1"/><rect x="7" y="6" width="1" height="1"/><rect x="9" y="6" width="1" height="1"/><rect x="0" y="7" width="1" height="1"/><rect x="2" y="7" width="1" height="1"/><rect x="3" y="7" width="1" height="1"/><rect x="6" y="7" width="1" height="1"/><rect x="7" y="7" width="1" height="1"/><rect x="9" y="7" width="1" height="1"/><rect x="0" y="8" width="1" height="1"/><rect x="9" y="8" width="1" height="1"/><rect x="0" y="9" width="1" height="1"/><rect x="1" y="9" width="1" height="1"/><rect x="2" y="9" width="1" height="1"/><rect x="3" y="9" width="1" height="1"/><rect x="4" y="9" width="1" height="1"/><rect x="5" y="9" width="1" height="1"/><rect x="6" y="9" width="1" height="1"/><rect x="7" y="9" width="1" height="1"/><rect x="8" y="9" width="1" height="1"/><rect x="9" y="9" width="1" height="1"/></svg>', "基本"], ["tingni", '<svg viewBox="0 0 10 10" width="20" height="20" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><rect x="5" y="0" width="1" height="1"/><rect x="6" y="0" width="1" height="1"/><rect x="7" y="0" width="1" height="1"/><rect x="8" y="0" width="1" height="1"/><rect x="4" y="1" width="1" height="1"/><rect x="5" y="1" width="1" height="1"/><rect x="6" y="1" width="1" height="1"/><rect x="7" y="1" width="1" height="1"/><rect x="3" y="2" width="1" height="1"/><rect x="4" y="2" width="1" height="1"/><rect x="5" y="2" width="1" height="1"/><rect x="6" y="2" width="1" height="1"/><rect x="2" y="3" width="1" height="1"/><rect x="3" y="3" width="1" height="1"/><rect x="4" y="3" width="1" height="1"/><rect x="5" y="3" width="1" height="1"/><rect x="1" y="4" width="1" height="1"/><rect x="2" y="4" width="1" height="1"/><rect x="3" y="4" width="1" height="1"/><rect x="4" y="4" width="1" height="1"/><rect x="5" y="4" width="1" height="1"/><rect x="6" y="4" width="1" height="1"/><rect x="7" y="4" width="1" height="1"/><rect x="4" y="5" width="1" height="1"/><rect x="5" y="5" width="1" height="1"/><rect x="6" y="5" width="1" height="1"/><rect x="7" y="5" width="1" height="1"/><rect x="3" y="6" width="1" height="1"/><rect x="4" y="6" width="1" height="1"/><rect x="5" y="6" width="1" height="1"/><rect x="6" y="6" width="1" height="1"/><rect x="2" y="7" width="1" height="1"/><rect x="3" y="7" width="1" height="1"/><rect x="4" y="7" width="1" height="1"/><rect x="1" y="8" width="1" height="1"/><rect x="2" y="8" width="1" height="1"/><rect x="0" y="9" width="1" height="1"/></svg>', "霆霓一瞬"], ["shihai", '<svg viewBox="0 0 10 10" width="20" height="20" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><rect x="2" y="1" width="1" height="1"/><rect x="3" y="1" width="1" height="1"/><rect x="4" y="1" width="1" height="1"/><rect x="1" y="2" width="1" height="1"/><rect x="5" y="2" width="1" height="1"/><rect x="9" y="2" width="1" height="1"/><rect x="0" y="3" width="1" height="1"/><rect x="6" y="3" width="1" height="1"/><rect x="7" y="3" width="1" height="1"/><rect x="8" y="3" width="1" height="1"/><rect x="2" y="5" width="1" height="1"/><rect x="3" y="5" width="1" height="1"/><rect x="4" y="5" width="1" height="1"/><rect x="1" y="6" width="1" height="1"/><rect x="5" y="6" width="1" height="1"/><rect x="9" y="6" width="1" height="1"/><rect x="0" y="7" width="1" height="1"/><rect x="6" y="7" width="1" height="1"/><rect x="7" y="7" width="1" height="1"/><rect x="8" y="7" width="1" height="1"/></svg>', "時海無涯"]];   // 作者 要求刪掉無動畫、圖示改像素風
    // 一般風格：選單圖示用平滑線條
    const ICO = { plain: "M12 3l9 5v8l-9 5-9-5V8zM12 12l9-4M12 12v9M12 12L3 8", tingni: "M13 2 4 14h7l-1 8 9-12h-7z", shihai: "M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" };
    if (!ZZ_PXS) LIST.forEach(x => { if (ICO[x[0]]) x[1] = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICO[x[0]] + '"/></svg>'; });
    function add() {
        const box = document.querySelector(".logo-container");
        if (!box || document.querySelector(".zz-anim")) return;
        const css = document.createElement("style");
        css.textContent = ".zz-anim .zz-theme-pop{grid-template-columns:1fr}.zz-anim .zz-theme-pop button{flex-direction:row;gap:8px;font-size:14px;padding:8px 12px}.zz-anim .zz-theme-pop b{display:inline-flex;color:#F5DEB3}";
        document.head.appendChild(css);
        const wrap = document.createElement("span");
        wrap.className = "zz-theme zz-anim";
        wrap.innerHTML = '<button type="button" aria-label="切換首頁動畫" title="切換首頁動畫"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></button><div class="zz-theme-pop" role="menu"></div>';
        const pop = wrap.querySelector(".zz-theme-pop");
        LIST.forEach(([k, ic, name]) => {
            const b = document.createElement("button");
            b.type = "button"; if (k === ZZ_ANIM) b.className = "on";
            b.innerHTML = "<b>" + ic + "</b>" + name;
            b.addEventListener("click", e => {
                e.stopPropagation();
                if (k === ZZ_ANIM) { wrap.classList.remove("open"); return; }
                try { localStorage.setItem("zzAnim", k); } catch (err) { }
                location.reload();
            });
            pop.appendChild(b);
        });
        function place() {
            pop.style.left = "0px";
            const r = pop.getBoundingClientRect(), pad = 8; let dx = 0;
            if (r.right > innerWidth - pad) dx = innerWidth - pad - r.right;
            if (r.left + dx < pad) dx = pad - r.left;
            pop.style.left = dx + "px";
        }
        wrap.firstChild.addEventListener("click", e => {
            e.stopPropagation();
            document.querySelectorAll(".zz-theme.open").forEach(x => { if (x !== wrap) x.classList.remove("open"); });
            wrap.classList.toggle("open");
            if (wrap.classList.contains("open")) place();
        });
        document.addEventListener("click", () => wrap.classList.remove("open"));
        const theme = box.querySelector(".zz-theme");
        const style = box.querySelector(".zz-style") || theme;   // 順序：配色、風格、動畫
        if (style) style.after(wrap); else box.appendChild(wrap);
        // 配色選單打開時把動畫選單關掉
        if (theme) theme.firstChild.addEventListener("click", () => wrap.classList.remove("open"));
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(add, 0)); else setTimeout(add, 0);
})();
