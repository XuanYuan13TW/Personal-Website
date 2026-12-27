// 茫茫人海：隨機產生遠近不同的人影，忽隱忽現、緩慢走動
(function () {
    const crowd = document.getElementById("crowd");
    const shapes = ["ghostShape", "ghostShape2", "ghostShape3"];
    const count = window.innerWidth < 768 ? 9 : 18;
    for (let i = 0; i < count; i++) {
        const depth = Math.random();               // 0 = 遠，1 = 近
        const el = document.createElement("div");
        el.className = "ghost";
        const h = 22 + depth * 55;                 // 高度百分比
        el.style.height = h + "%";
        el.style.left = (Math.random() * 96 - 4) + "%";
        el.style.bottom = (10 - depth * 10) + "%";
        el.style.zIndex = Math.round(depth * 10);
        el.style.setProperty("--peak", (0.08 + depth * 0.16).toFixed(3));
        el.style.setProperty("--walk", ((Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 160)) + "px");
        el.style.animationDuration = (18 + Math.random() * 30).toFixed(1) + "s";
        el.style.animationDelay = (-Math.random() * 30).toFixed(1) + "s";
        if (Math.random() < 0.5) el.style.scale = "-1 1";
        if (ZZ_PIX) el.dataset.shape = shapes[i % 3];
        else el.innerHTML = '<svg><use href="#' + shapes[i % 3] + '"/></svg>';
        crowd.appendChild(el);
    }
    // 像素風：人影先畫成 18×46 的小圖，再放大顯示
    if (ZZ_PIX) shapes.forEach(id => {
        const sym = document.getElementById(id);
        const grad = document.getElementById("ghostFade").outerHTML;
        const svgTxt = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 520"><defs>' + grad + '</defs>' + sym.innerHTML.replace(/ filter="[^"]*"/g, "") + '</svg>';
        const img = new Image();
        img.onload = () => {
            const c = document.createElement("canvas"); c.width = 18; c.height = 46;
            const x = c.getContext("2d"); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 18, 46);
            const url = "url(" + c.toDataURL() + ")";
            crowd.querySelectorAll('.ghost[data-shape="' + id + '"]').forEach(g => { g.style.backgroundImage = url; });
        };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgTxt);
    });

    // 滑鼠靠近的人影會淡化消失，移開後再慢慢浮現
    const ghosts = [...crowd.querySelectorAll(".ghost")];
    const RADIUS = 110;
    let px = -9999, py = -9999, pending = false;
    function update() {
        pending = false;
        ghosts.forEach(g => {
            const r = g.getBoundingClientRect();
            const cx = Math.max(r.left, Math.min(px, r.right));
            const cy = Math.max(r.top, Math.min(py, r.bottom));
            const near = Math.hypot(px - cx, py - cy) < RADIUS * (r.height / 500 + 0.5);
            g.classList.toggle("is-away", near);
        });
    }
    function onMove(e) {
        px = e.clientX; py = e.clientY;
        if (!pending) { pending = true; requestAnimationFrame(update); }
    }
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    document.addEventListener("pointerleave", () => { px = py = -9999; update(); });
    window.addEventListener("scroll", () => { if (px > -9999 && !pending) { pending = true; requestAnimationFrame(update); } }, { passive: true });
    setInterval(() => { if (px > -9999) update(); }, 500); // 人影走動時也重新判斷（手機沒有游標就不用算）
})();
