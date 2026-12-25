// 僅限電腦版的工具：確認電腦版有沒有這個功能，沒有就在 box 裡說明怎麼取得
// 用法：if (!zzExeOnly(元素, "程式提供的功能名稱", "工具名稱")) return;
window.zzExeOnly = function (box, fn, name) {
    if (typeof window[fn] === "function") return true;
    const say = html => { box.innerHTML = '<div class="result" style="line-height:1.8">' + html + "</div>"; };
    // 舊版電腦版沒有這個功能，但有 openWidget／zzCheckUpdate
    if (typeof window.openWidget === "function" || typeof window.zzCheckUpdate === "function") {
        say('你的電腦版還是舊版，沒有這個功能。更新後會自動重新開啟，再回到這一頁。<div style="margin-top:.8rem"><button type="button" class="btn primary">⟳ 一鍵更新軟體</button> <span class="muted small" role="status"></span></div>');
        const msg = box.querySelector("span");
        box.querySelector("button").addEventListener("click", () => {
            if (typeof window.zzCheckUpdate !== "function") { msg.textContent = "請關掉電腦版再重新開啟。"; return; }
            window.onZZUpdate = m => { msg.textContent = m; };
            window.zzCheckUpdate();
        });
        return false;
    }
    say("這個工具<b>僅限電腦版</b>，網頁和手機沒辦法操作你的電腦。<br>請在 Windows 電腦打開<b>宅十三助手</b>，按右下角「十三工具」→「" + name + "」。" +
        (/Windows/.test(navigator.userAgent) ? '<div style="margin-top:.8rem"><a class="btn primary" href="../../downloads/宅十三助手.exe" download>⬇ 下載電腦版</a></div>' : ""));
    return false;
};
