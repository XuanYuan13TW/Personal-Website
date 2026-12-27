// 首頁時鐘（台灣時間，每秒更新）
(function () {
    // 鬧鐘按鈕：App 裡顯示下一個鬧鐘時間，其他地方註明只支援手機
    (function () {
        const a = window.ZZ13App;
        if (!a || !a.getAlarms) return;
        const tip = document.getElementById("clockAlarmTip");
        const upd = () => { try { const s = JSON.parse(a.getAlarms()); tip.textContent = s.next ? "　下一個 " + s.next.when : ""; } catch (e) { tip.textContent = ""; } };
        upd(); document.addEventListener("visibilitychange", () => { if (!document.hidden) upd(); });
    })();
    const timeEl = document.getElementById("clockTime");
    const dateEl = document.getElementById("clockDate");
    const timeFmt = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const hmFmt = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    // 電腦版桌布一律不顯示秒數，一分鐘才重畫一次，省效能（作者 2026-12-24 要求）
    const dateFmt = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "long", day: "numeric", weekday: "long" });
    // 文字有變才寫入，日期一天只變一次，減少重畫
    let lastT = "", lastD = "", timer = 0;
    function tick() {
        clearTimeout(timer);
        const now = new Date();
        const sec = !window.__zzWallpaper;
        const t = (sec ? timeFmt : hmFmt).format(now), d = dateFmt.format(now);
        if (t !== lastT) timeEl.textContent = lastT = t;
        if (d !== lastD) dateEl.textContent = lastD = d;
        timer = setTimeout(tick, sec ? 1000 - now.getMilliseconds() : 60000 - now.getSeconds() * 1000 - now.getMilliseconds() + 20);
    }
    tick();
})();
