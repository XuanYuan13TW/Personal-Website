// 電腦監控的矮長方形，只在電腦版桌布出現（作者 2026-12-28 要求）：左半是耗能，右半是溫度
// 省效能：每 3 秒看一次，只改有變的數字，桌布被蓋住時不讀也不畫
(function () {
    if (!window.__zzWallpaper || !window.zzMon) return;
    const row = document.querySelector(".widget-row");
    if (!row) return;
    const PARTS = [["cpu", "CPU"], ["gpu", "GPU"], ["mem", "記憶體"], ["disk", "硬碟"]];
    const box = document.createElement("div");
    box.className = "pc-mon";
    box.setAttribute("aria-label", "電腦監控");
    box.innerHTML = [["use", "耗能"], ["temp", "溫度"]].map(([k, name]) =>
        '<div class="pm-half"><div class="sw-title">' + name + "</div>" +
        PARTS.map(([p, n]) => '<div class="pm-cell"><span>' + n + '</span><b data-k="' + p + "-" + k + '">—</b></div>').join("") + "</div>").join("");
    row.appendChild(box);
    const cells = {};
    box.querySelectorAll("b").forEach(b => { cells[b.dataset.k] = b; });

    // 好幾顆硬碟時顯示最忙和最熱的，顯示卡看獨立顯示卡（電腦版已經排在第一個）
    const top = l => { const a = l.filter(v => v != null); return a.length ? Math.max(...a) : null; };
    function put(k, v, unit) {
        const el = cells[k], text = v == null ? "—" : v + unit, hot = unit === "°C" && v >= 90 ? "hot" : unit === "°C" && v >= 80 ? "warm" : "";
        if (el.textContent !== text) el.textContent = text;
        if (el.className !== hot) el.className = hot;
    }
    function draw(s) {
        if (!s || !s.ready) return;
        const g = s.gpus && s.gpus[0] || {}, d = s.disks || [];
        put("cpu-use", s.cpu.use, "%"); put("gpu-use", g.use, "%"); put("mem-use", s.mem.use, "%"); put("disk-use", top(d.map(x => x.use)), "%");
        put("cpu-temp", s.cpu.temp, "°C"); put("gpu-temp", g.temp, "°C"); put("mem-temp", null, "°C"); put("disk-temp", top(d.map(x => x.temp)), "°C");
    }
    let busy = false;
    async function tick() {
        if (busy || window.__zzPause || window.__zzTool === false || box.style.display === "none") return;
        busy = true;
        try { draw(await window.zzMon(false)); } catch (e) { }
        busy = false;
    }
    setInterval(tick, 3000);
    tick();
})();
