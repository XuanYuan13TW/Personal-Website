// 藍牙+導航按鈕
(function () {
    // 藍牙+導航（以前叫行車模式）、只開導航、只開藍牙，只在手機 App 裡顯示，網頁和電腦版看不到
    if (!(window.ZZ13App && ZZ13App.driveMode)) return;
    const fab = document.getElementById("driveFab"), txt = document.getElementById("driveTxt");
    fab.style.display = "inline-flex";
    // 藍牙、定位、地圖、神盾任一個開著就顯示「關閉藍牙+導航」
    window.onZZDrive = function () {
        let on = false;
        try { on = !!(ZZ13App.driveOn && ZZ13App.driveOn()); } catch (e) { }
        const t = (on ? "關閉" : "開啟") + "藍牙+導航";
        txt.textContent = t;
        fab.setAttribute("aria-label", t);
    };
    onZZDrive();
    document.addEventListener("visibilitychange", function () { if (!document.hidden) onZZDrive(); });
    fab.addEventListener("click", function () { ZZ13App.driveMode(); });
    // 舊版 App 沒有的功能就不顯示（只開導航 7.5 起，只開藍牙 8.5 起）
    [["navFab", "navOnly"], ["btFab", "btOnly"]].forEach(function ([id, fn]) {
        if (!ZZ13App[fn]) return;
        const b = document.getElementById(id);
        b.style.display = "inline-flex";
        b.addEventListener("click", function () { ZZ13App[fn](); });
    });
})();
