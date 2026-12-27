// 藍牙+導航按鈕
(function () {
    // 藍牙+導航（以前叫行車模式）、只開導航，只在手機 App 裡顯示，網頁和電腦版看不到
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
    if (!ZZ13App.navOnly) return;   // 7.4 以前的 App 沒有這個功能
    const nav = document.getElementById("navFab");
    nav.style.display = "inline-flex";
    nav.addEventListener("click", function () { ZZ13App.navOnly(); });
})();
