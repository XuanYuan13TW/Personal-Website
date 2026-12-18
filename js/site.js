// 全站共用的小功能：手機選單、側目錄、章節展開收合、漂浮圓圈背景
(function () {
    const menuToggle = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");
    if (menuToggle && navLinks) {
        menuToggle.addEventListener("click", () => navLinks.classList.toggle("active"));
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
