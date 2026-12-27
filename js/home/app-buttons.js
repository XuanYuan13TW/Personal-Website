// 重新整理按鈕只在電腦版和手機 App（沒有網址列），放在十三工具上面
if (window.zzWallToggle || window.openWidget || window.ZZ13App) {
    const rb = document.getElementById("reloadFab");
    rb.hidden = false;
    // 先檢查更新：有新版時電腦版會自己重新開啟、手機會跳出安裝視窗，沒有就重新整理頁面
    rb.addEventListener("click", () => {
        const inApp = window.ZZ13App && window.ZZ13App.checkUpdate;
        if (!(window.zzCheckUpdate || inApp) || !window.onZZUpdate) return location.reload();
        rb.disabled = true;
        const show = window.onZZUpdate;
        window.onZZUpdate = msg => {
            show(msg);
            if (/中…$/.test(msg)) return;
            window.onZZUpdate = show;
            if (/重新開啟|有新內容/.test(msg)) rb.disabled = false;
            else setTimeout(() => location.reload(), /最新/.test(msg) ? 1200 : 3500);   // 沒更新成功時留久一點，看得完原因
        };
        if (inApp) window.ZZ13App.checkUpdate(); else window.zzCheckUpdate();
    });
    if (window.zzUsage) document.querySelectorAll(".exe-fab").forEach(a => { a.hidden = false; });   // 僅限電腦版的工具
}
// 月經日記只在手機 App 裡顯示（私人健康資料只存在手機）
if (window.ZZ13App) document.getElementById("periodFab").style.display = "inline-flex";
