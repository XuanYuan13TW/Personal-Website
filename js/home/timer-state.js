// 碼錶和倒數的狀態放在 ZZ_TIMER，按鈕只送指令，狀態有變就各自重畫。
// 手機 App 7.6 起由手機計時，首頁、桌面小工具、通知欄是同一組，手機有變動時呼叫 onZZTimer。
// 瀏覽器、電腦版和舊版 App 由網頁計時，狀態存起來，更新或重新整理後接著走（作者 2026-12-26 要求）
const ZZ_TIMER = (function () {
    const app = window.ZZ13App && ZZ13App.timerState ? ZZ13App : null;
    const emit = s => document.dispatchEvent(new CustomEvent("zztimer", { detail: s }));
    const T = {
        native: !!app, laps: [],
        on(key, fn) {
            document.addEventListener("zztimer", e => { if (e.detail[key]) fn(e.detail[key], false); });
            try { fn(T.state()[key], true); } catch (e) { }
        }
    };
    if (app) {
        try { T.laps = JSON.parse(localStorage.getItem("zzSwLaps") || "[]"); } catch (e) { }
        T.keep = () => { try { localStorage.setItem("zzSwLaps", JSON.stringify(T.laps)); } catch (e) { } };
        T.state = () => JSON.parse(app.timerState());
        T.run = (cmd, ms) => { try { app.timer(cmd, String(ms || 0)); } catch (e) { } };
        window.onZZTimer = emit;
        return T;
    }
    // 同一個分頁用 sessionStorage 接。電腦版和舊版 App 更新時會整個重開，另外存一份，兩分鐘內重開才接
    const KEY = "zzTimer", wall = !!window.__zzWallpaper, whole = !wall && !!(window.openWidget || window.ZZ13App);
    let d = { swRun: false, swBase: 0, swMs: 0, cdRun: false, cdEnd: 0, cdMs: 0, cdDone: false, laps: [] };
    if (!wall) try {
        let o = JSON.parse(sessionStorage.getItem(KEY) || "null");
        if (!o && whole) { o = JSON.parse(localStorage.getItem(KEY) || "null"); if (o && Math.abs(Date.now() - o.at) > 120000) o = null; }
        if (o && Array.isArray(o.laps)) d = Object.assign(d, o);
        // 離開這一頁時就數完很久了，不要現在才響
        if (d.cdRun && Date.now() - d.cdEnd > 60000) { d.cdRun = false; d.cdMs = 0; }
    } catch (e) { }
    T.laps = d.laps;
    T.keep = () => {
        if (wall) return;
        d.at = Date.now(); d.laps = T.laps;
        const s = JSON.stringify(d);
        try { sessionStorage.setItem(KEY, s); } catch (e) { }
        if (whole) try { localStorage.setItem(KEY, s); } catch (e) { }
    };
    if (whole) setInterval(() => { if (d.swRun || d.swMs || d.cdRun || d.cdMs) T.keep(); }, 5000);
    T.state = () => {
        const n = Date.now();
        return { sw: { run: d.swRun, ms: d.swRun ? Math.max(0, n - d.swBase) : d.swMs },
            cd: { run: d.cdRun, done: d.cdDone, ms: Math.max(0, d.cdRun ? d.cdEnd - n : d.cdMs) } };
    };
    T.run = (cmd, ms) => {
        const n = Date.now(), s = T.state();
        if (cmd === "sw_toggle") { d.swMs = s.sw.ms; d.swRun = !s.sw.run; d.swBase = n - d.swMs; }
        else if (cmd === "sw_reset") { d.swRun = false; d.swMs = 0; }
        else if (cmd === "cd_start") { d.cdRun = true; d.cdEnd = n + ms; d.cdDone = false; }
        else if (cmd === "cd_toggle") { d.cdMs = s.cd.ms; d.cdRun = !s.cd.run && s.cd.ms > 0; d.cdEnd = n + d.cdMs; }
        else if (cmd === "cd_reset") { d.cdRun = d.cdDone = false; d.cdMs = 0; }
        else if (cmd === "cd_done") { d.cdRun = false; d.cdMs = 0; d.cdDone = true; }
        T.keep(); emit(T.state());
    };
    return T;
})();
