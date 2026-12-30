// 全站共用的小功能：手機選單、側目錄、章節展開收合、漂浮圓圈背景

// 選單打開時，選項從按鈕的位置放射出去，飛到自己的位置。離按鈕近的先出發。box 是有底色的外框，跟著往下長
window.zzBurst = function (from, items, box) {
    if (!from.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const [x, y] = mid(from);
    [...items].filter(el => el.offsetWidth).map(el => { const [a, b] = mid(el); return { el, dx: x - a, dy: y - b }; })
        .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
        .forEach((o, i) => o.el.animate(
            [{ transform: `translate(${o.dx}px, ${o.dy}px) scale(.2)`, opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: "none", opacity: 1 }],
            { duration: 340, delay: i * 22, easing: "cubic-bezier(.2, 1.1, .35, 1)", fill: "backwards" }));
    if (box) box.animate([{ clipPath: "inset(-60px -30px 100% -30px)" }, { clipPath: "inset(-60px -30px -30px -30px)" }], { duration: 320, easing: "ease-out" });
};

(function () {
    const menuToggle = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");
    if (menuToggle && navLinks) {
        // 三條橫線，打開後轉成三條直線（樣子在 styles.css）
        menuToggle.innerHTML = '<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>';
        menuToggle.setAttribute("aria-label", "目錄");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.addEventListener("click", () => {
            const open = navLinks.classList.toggle("active");
            menuToggle.setAttribute("aria-expanded", String(open));
            if (open) window.zzBurst(menuToggle, navLinks.children, navLinks);
        });
    }

    // 導覽列下拉選單（圖文專區、大推專區）：電腦滑過展開，點按也能開關；手機選單裡點了展開
    const drops = document.querySelectorAll(".nav-drop");
    drops.forEach(li => {
        const btn = li.querySelector(".nav-parent");
        if (!btn) return;
        btn.addEventListener("click", e => {
            e.stopPropagation();
            const open = !li.classList.contains("open");
            drops.forEach(o => { o.classList.remove("open"); o.querySelector(".nav-parent")?.setAttribute("aria-expanded", "false"); });
            li.classList.toggle("open", open);
            btn.setAttribute("aria-expanded", String(open));
        });
    });
    if (drops.length) document.addEventListener("click", () => drops.forEach(o => o.classList.remove("open")));

    // App 和電腦版檢查更新時的提示（電腦版按重新整理按鈕會檢查，App 每次打開自己檢查）
    if (window.zzCheckUpdate || (window.ZZ13App && window.ZZ13App.checkUpdate)) {
        const toast = document.createElement("div");
        toast.className = "zz-toast";
        document.body.appendChild(toast);
        let hide;
        window.onZZUpdate = msg => {
            toast.textContent = msg;
            toast.classList.add("show");
            clearTimeout(hide);
            if (!/中…$/.test(msg)) hide = setTimeout(() => toast.classList.remove("show"), 4000);
        };
        toast.addEventListener("click", () => toast.classList.remove("show"));   // 點一下就關掉
    }

    const sidebar = document.getElementById("sidebar");
    const sidebarToggle = document.getElementById("sidebar-toggle");
    if (sidebar && sidebarToggle) {
        sidebarToggle.addEventListener("click", () => sidebar.classList.toggle("show"));
    }

    document.querySelectorAll(".toggle-button").forEach(button => {
        button.addEventListener("click", () => {
            const chapterList = button.closest(".novel-item").querySelector(".chapter-list");
            const expand = chapterList.style.display !== "block";
            chapterList.style.display = expand ? "block" : "none";
            button.textContent = expand ? "▼" : "▶";
        });
    });
})();

// 滑鼠移到左上角的標誌和「宅宅仔十三」，化成電子方塊由左到右消散，移開再組回來。只在播的那一秒畫，平常不耗電
(function () {
    const box = document.querySelector(".logo-container"), img = box && box.querySelector("img"), h1 = box && box.querySelector(".logo");
    if (!img || !h1 || window.__zzWallpaper || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const STEP = 2, TIME = 1000, PAD = [12, 20, 130, 60];   // 方塊大小、毫秒、四周多畫的範圍（左上右下）
    let canvas, ctx, bits, W, H, at = 0, dir = 0, last = 0, timer;

    // 把標誌和文字照原樣畫一次，每 2 點取一格顏色
    function build() {
        const o = box.getBoundingClientRect(), a = img.getBoundingClientRect(), b = h1.getBoundingClientRect(), cs = getComputedStyle(h1);
        W = Math.ceil(b.right - a.left) + PAD[0] + PAD[2];
        H = Math.ceil(Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top)) + PAD[1] + PAD[3];
        const x0 = a.left - PAD[0], y0 = Math.min(a.top, b.top) - PAD[1];
        const src = document.createElement("canvas"); src.width = W; src.height = H;
        const g = src.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, a.left - x0, a.top - y0, a.width, a.height);
        g.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        if ("letterSpacing" in g) g.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
        g.fillStyle = cs.color;
        const m = g.measureText(h1.textContent);
        g.fillText(h1.textContent, b.left - x0 + parseFloat(cs.paddingLeft), (b.top + b.bottom) / 2 - y0 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
        const d = g.getImageData(0, 0, W, H).data;
        bits = [];
        for (let y = 0; y < H; y += STEP) for (let x = 0; x < W; x += STEP) {
            const i = (y * W + x) * 4;
            if (d[i + 3] < 90) continue;
            bits.push({ x, y, wait: x / W * 0.45 + Math.random() * 0.2, dx: 15 + Math.random() * 95, dy: (Math.random() - 0.4) * 60,
                c: `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`, glow: Math.random() < 0.35 });
        }
        if (!canvas) {
            canvas = document.createElement("canvas"); canvas.className = "logo-bits"; canvas.setAttribute("aria-hidden", "true");
            box.append(canvas); ctx = canvas.getContext("2d");
        }
        const r = Math.min(devicePixelRatio || 1, 2);
        canvas.width = W * r; canvas.height = H * r; ctx.setTransform(r, 0, 0, r, 0, 0);
        canvas.style.cssText = `left:${x0 - o.left - box.clientLeft}px;top:${y0 - o.top - box.clientTop}px;width:${W}px;height:${H}px`;
    }
    function draw() {
        ctx.clearRect(0, 0, W, H);
        for (const b of bits) {
            const k = Math.min(1, Math.max(0, (at - b.wait) / 0.35));
            if (k === 1) continue;
            ctx.globalAlpha = 1 - k * k;
            ctx.fillStyle = k > 0.05 && b.glow ? "#7DF9FF" : b.c;
            // 位置對齊格子，看起來是一格一格跳的
            ctx.fillRect(b.x + Math.round(b.dx * k * k / STEP) * STEP, b.y + Math.round(b.dy * k * k / STEP) * STEP, STEP, STEP);
        }
    }
    function frame(t) {
        at = Math.min(1, Math.max(0, at + dir * Math.min(t - last, 50) / TIME));
        last = t;
        if (at === 0 && dir < 0) { dir = 0; ctx.clearRect(0, 0, W, H); box.classList.remove("logo-gone"); return; }
        draw();
        if (at === 1 && dir > 0) { dir = 0; return; }
        requestAnimationFrame(frame);
    }
    function go(d) {
        if (d < 0 && !box.classList.contains("logo-gone")) return;
        if (d > 0 && !box.classList.contains("logo-gone")) {
            if (!img.complete || !img.naturalWidth) return;
            build(); at = 0; draw(); box.classList.add("logo-gone");
        }
        const idle = dir === 0;
        dir = d;
        if (idle) { last = performance.now(); requestAnimationFrame(frame); }
    }
    [img, h1].forEach(el => {
        el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { clearTimeout(timer); go(1); } });
        el.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { clearTimeout(timer); timer = setTimeout(go, 120, -1); } });   // 從圖移到字中間有縫，等一下才組回來
    });
})();

// 漂浮圓圈背景：畫在 #bgCanvas，範圍是 heroSelector 那一區
function initFloatingBg(heroSelector, opts) {
    const o = Object.assign({ count: 50, maxSize: 40, speed: 1.5, alpha: 0.5 }, opts);
    const canvas = document.getElementById("bgCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let W = canvas.width, H = canvas.height;

    function resizeCanvas() {
        const hero = document.querySelector(heroSelector);
        if (hero) {
            // 畫一半大小再由 CSS 放大，圓圈本來就淡，看不出差別，要畫的點剩四分之一
            W = window.innerWidth; H = hero.offsetHeight;
            canvas.width = Math.ceil(W / 2);
            canvas.height = Math.ceil(H / 2);
            canvas.style.width = "100%"; canvas.style.height = "100%";
            ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
        }
    }
    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();

    const rnd = () => Math.floor(Math.random() * 80) + 30;
    const shapes = [];
    for (let i = 0; i < o.count; i++) {
        shapes.push({
            x: Math.random() * W,
            y: Math.random() * H,
            size: Math.random() * o.maxSize + 10,
            dx: Math.random() * o.speed - o.speed / 2,
            dy: Math.random() * o.speed - o.speed / 2,
            color: `rgba(${rnd()}, ${rnd()}, ${rnd()}, ${o.alpha})`
        });
    }

    // 一秒約 30 張，速度照時間算（144Hz 螢幕不會變快）。捲走看不到、視窗切到背景時不畫，系統設「減少動態」就只畫一張
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = 0, seen = true, queued = false;
    function draw(k) {
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = "rgba(13, 27, 42, 0.95)";
        ctx.fillRect(0, 0, W, H);
        shapes.forEach(s => {
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
            ctx.fill();
            s.x += s.dx * k;
            s.y += s.dy * k;
            if (s.x <= 0 || s.x >= W) { s.x = Math.max(0, Math.min(W, s.x)); s.dx = s.x > 0 ? -Math.abs(s.dx) : Math.abs(s.dx); }
            if (s.y <= 0 || s.y >= H) { s.y = Math.max(0, Math.min(H, s.y)); s.dy = s.y > 0 ? -Math.abs(s.dy) : Math.abs(s.dy); }
        });
    }
    // 先等 30 毫秒再要下一張，瀏覽器中間那幾張就不用動
    function next() { if (!queued && seen && !still) { queued = true; setTimeout(() => requestAnimationFrame(animate), 30); } }
    function animate(t) {
        queued = false;
        draw(Math.min(t - last, 100) / 16.7);
        last = t;
        next();
    }
    window.addEventListener("resize", () => { if (still) draw(0); });
    if (window.IntersectionObserver) new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; next(); }).observe(canvas);
    draw(0);
    next();
}
