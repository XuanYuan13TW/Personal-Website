// 全站共用的小功能：手機選單、側目錄、章節展開收合、漂浮圓圈背景
(function () {
    const menuToggle = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");
    if (menuToggle && navLinks) {
        menuToggle.addEventListener("click", () => navLinks.classList.toggle("active"));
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

    // App 裡（宅十三助手）導覽列多一個「一鍵更新軟體」
    function appUpdater() {
        if (window.ZZ13App && typeof window.ZZ13App.checkUpdate === "function") return () => window.ZZ13App.checkUpdate();
        if (typeof window.zzCheckUpdate === "function") return () => window.zzCheckUpdate();
        return null;
    }
    const upd = appUpdater();
    if (upd && navLinks && !document.querySelector(".nav-update")) {
        const li = document.createElement("li");
        li.innerHTML = '<button type="button" class="nav-parent nav-update">⟳ 一鍵更新軟體</button>';
        navLinks.appendChild(li);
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
        li.querySelector("button").addEventListener("click", e => { e.stopPropagation(); navLinks.classList.remove("active"); upd(); });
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

// 漂浮圓圈背景：畫在 #bgCanvas，範圍是 heroSelector 那一區
function initFloatingBg(heroSelector, opts) {
    const o = Object.assign({ count: 50, maxSize: 40, speed: 1.5, alpha: 0.5 }, opts);
    const canvas = document.getElementById("bgCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    function resizeCanvas() {
        const hero = document.querySelector(heroSelector);
        if (hero) {
            canvas.width = window.innerWidth;
            canvas.height = hero.offsetHeight;
        }
    }
    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();

    const rnd = () => Math.floor(Math.random() * 80) + 30;
    const shapes = [];
    for (let i = 0; i < o.count; i++) {
        shapes.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            size: Math.random() * o.maxSize + 10,
            dx: Math.random() * o.speed - o.speed / 2,
            dy: Math.random() * o.speed - o.speed / 2,
            color: `rgba(${rnd()}, ${rnd()}, ${rnd()}, ${o.alpha})`
        });
    }

    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "rgba(13, 27, 42, 0.95)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        shapes.forEach(s => {
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
            ctx.fill();
            s.x += s.dx;
            s.y += s.dy;
            if (s.x <= 0 || s.x >= canvas.width) s.dx *= -1;
            if (s.y <= 0 || s.y >= canvas.height) s.dy *= -1;
        });
        requestAnimationFrame(animate);
    }
    animate();
}
