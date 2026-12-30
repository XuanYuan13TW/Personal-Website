// 右下角的十三工具按鈕
(function () {
    const dial = document.getElementById("fabDial"), main = document.getElementById("fabMain");
    const set = open => { const was = dial.classList.contains("open"); dial.classList.toggle("open", open); main.setAttribute("aria-expanded", open); main.setAttribute("aria-label", open ? "收起十三工具" : "展開十三工具"); if (open && !was && window.zzBurst) zzBurst(main, document.getElementById("fabItems").children); };
    main.addEventListener("click", e => { e.stopPropagation(); set(!dial.classList.contains("open")); });
    document.addEventListener("click", e => { if (!dial.contains(e.target)) set(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") set(false); });
    // 從筆記或 QR 頁按返回回到首頁時（bfcache），恢復成收起狀態
    window.addEventListener("pageshow", () => set(false));
})();
