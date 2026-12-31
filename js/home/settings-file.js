// 匯出／匯入設定檔：把這個裝置存在本機的資料（月曆備註、筆記、月經日記、配色、動畫、鈴聲、各工具設定，App 再加鬧鐘）打包成一個 txt
(function () {
    const $ = id => document.getElementById(id), APP = window.ZZ13App;
    const SKIP = ["fx-twd", "zzTimer", "zzSwLaps", "zzAlarmKeep", "zzMovedIn", "zzSamsungTip"];   // 匯率快取、正在跑的計時，不用帶。zzAlarmKeep 另外處理
    const LABEL = { zzCalNotes: "月曆備註", zzNotes: "隨手筆記", zzPeriod: "月經日記", zzFuel: "記錄加油", zzWidgetTools: "桌面精靈快捷欄", zzCalc: "計算機", zzConvert: "檔案轉換的選擇", zzTheme: "配色", zzStyle: "風格", zzAnim: "首頁動畫", zzSlogan: "首頁標語", zzWallCfg: "桌布模式", zzCdSound: "倒數鈴聲", wxCounty: "天氣地點", wxTown: "天氣地點", "bill-splitter-v1": "分帳", "bill-quick": "分帳", "bill-tab": "分帳", "lucky-wheel-v1": "抽籤轉盤", zzNetCmp: "網路檢測", zzFavTools: "工具置頂", solidWp: "純色桌布", solidWpRecent: "純色桌布" };
    const p2 = n => String(n).padStart(2, "0");
    const parse = t => { try { return JSON.parse(t) || {}; } catch (e) { return {}; } };
    let walls = {}, wall = "";   // 自訂桌布圖片（IndexedDB），打開視窗時先讀好
    const readImg = key => (window.zzWallImg ? zzWallImg.get(key) : Promise.resolve(null)).then(b => b && new Promise(ok => {
        const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(""); r.readAsDataURL(b);
    })).catch(() => "");
    // 每個螢幕各自的自訂圖片，鍵是 custom:螢幕代號
    async function readWall() {
        wall = await readImg("custom") || "";
        const per = parse(localStorage.getItem("zzWallCfg") || "{}").per || {}, got = {};
        for (const k of new Set(Object.values(per).map(x => x && x.img))) if (/^custom:/.test(k)) { const t = await readImg(k); if (t) got[k] = t; }
        walls = got;
    }
    async function saveWall(t, key) {
        const [head, b64] = t.split(","), bin = atob(b64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        await zzWallImg.put(new Blob([u], { type: head.slice(5).split(";")[0] }), key);
    }
    const isImg = t => typeof t === "string" && /^data:image\/[\w+.-]+;base64,/.test(t);
    const wallList = o => (isImg(o.wall) ? [["custom", o.wall]] : []).concat(Object.entries(o.walls || {}).filter(([k, t]) => /^custom:/.test(k) && isImg(t)));
    function collect() {
        const data = {};
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && SKIP.indexOf(k) < 0) data[k] = localStorage.getItem(k);
        }
        const out = { app: "宅宅仔十三", kind: "設定檔", v: 1, time: new Date().toISOString(), data };
        try {
            if (APP && APP.getAlarms) {
                out.alarms = APP.getAlarms();
                // 倒數鈴聲 App 存在手機裡，放一份成網頁的格式，電腦版匯入才有
                const a = parse(out.alarms);
                if (a.cdSound) data.zzCdSound = JSON.stringify({ sound: a.cdSound, vol: a.cdVol || 100, mute: !!a.cdMute });
            } else if (localStorage.getItem("zzAlarmKeep")) out.alarms = localStorage.getItem("zzAlarmKeep");   // 從手機匯入時留下來的鬧鐘，再匯出時帶回去
        } catch (e) { }
        if (wall) out.wall = wall;
        if (Object.keys(walls).length) out.walls = walls;
        return out;
    }
    function names(o) {
        const set = [];
        Object.keys(o.data || {}).forEach(k => { const n = LABEL[k] || "其他工具設定"; if (set.indexOf(n) < 0) set.push(n); });
        if (o.alarms) { try { if ((JSON.parse(o.alarms).alarms || []).length) set.push("鬧鐘"); } catch (e) { } }
        if (wallList(o).length) set.push("自訂桌布圖片");
        return set;
    }
    function msg(t, bad) { $("cfgMsg").textContent = t; $("cfgMsg").classList.toggle("bad", !!bad); }
    function open() {
        const n = new Date();
        $("cfgName").value = "宅十三設定_" + n.getFullYear() + p2(n.getMonth() + 1) + p2(n.getDate());
        const show = () => {
            const o = collect(), list = names(o);
            $("cfgList").textContent = (list.length ? "會匯出：" + list.join("、") : "這個裝置目前沒有存任何資料。")
                + ((parse(o.alarms || "{}").sounds || []).length ? "。自己上傳的鈴聲音檔不會匯出，換手機要重新加" : "");
        };
        show(); readWall().then(show);
        msg(""); $("cfgMask").hidden = false;
        const d = $("fabDial"); if (d) d.classList.remove("open");
    }
    function close() { $("cfgMask").hidden = true; }
    $("cfgFab").addEventListener("click", e => { e.stopPropagation(); open(); });
    // 網址 #export（手機小工具快捷欄）：直接打開這個視窗
    function fromHash() { if (location.hash === "#export") { history.replaceState(null, "", location.pathname + location.search); open(); } }
    window.addEventListener("hashchange", fromHash);
    fromHash();
    $("cfgClose").addEventListener("click", close);
    $("cfgMask").addEventListener("click", e => { if (e.target === $("cfgMask")) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("cfgMask").hidden) close(); });
    $("cfgExport").addEventListener("click", () => {
        let name = ($("cfgName").value || "").trim().replace(/\.txt$/i, "").replace(/[\\/:*?"<>|]/g, "_");
        if (!name) { msg("請先幫設定檔取個名字", true); $("cfgName").focus(); return; }
        const txt = JSON.stringify(collect()), file = name + ".txt";
        // 手機 App：存到「下載/宅十三助手」
        if (APP) {
            let path = "";
            try { if (APP.saveText) path = APP.saveText(txt, file) || ""; } catch (e) { path = ""; }
            if (path) msg("✅ 已存成 " + path);
            else msg(APP.saveText ? "存檔失敗，請再試一次" : "請先更新 App 才能匯出設定檔", true);
            return;
        }
        // 網頁、電腦版：直接下載
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" }));
        a.download = file; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        msg("✅ 已下載 " + file + "，到另一台裝置按「匯入設定」選這個檔案");
    });
    $("cfgImport").addEventListener("click", () => { $("cfgFile").value = ""; $("cfgFile").click(); });
    $("cfgFile").addEventListener("change", () => {
        const f = $("cfgFile").files[0]; if (!f) return;
        const r = new FileReader();
        r.onerror = () => msg("讀不到這個檔案", true);
        r.onload = async () => {
            let o; try { o = JSON.parse(String(r.result || "").replace(/^\uFEFF/, "").trim()); } catch (e) { o = null; }
            // 舊的月經日記備份 txt（只有 periods）也收
            if (o && !o.kind && Array.isArray(o.periods)) o = { kind: "設定檔", data: { zzPeriod: JSON.stringify(o) } };
            if (!o || o.kind !== "設定檔" || !o.data || typeof o.data !== "object") { msg("這不是宅十三的設定檔，請選「匯出設定」存下來的 txt", true); return; }
            const list = names(o);
            const ok = window.zzAsk ? await zzAsk("匯入這個設定檔？", "會用檔案裡的資料取代這台裝置的：" + (list.join("、") || "設定") + "。檔案裡沒有的資料會保留。", "匯入")
                : confirm("匯入這個設定檔？會取代這台裝置的：" + list.join("、"));
            if (!ok) return;
            // 要嘛全部換好，要嘛完全不動：放不下時把原本的資料放回去
            const keys = Object.keys(o.data).filter(k => SKIP.indexOf(k) < 0 && typeof o.data[k] === "string"), old = {};
            try {
                keys.forEach(k => { old[k] = localStorage.getItem(k); });
                keys.forEach(k => localStorage.removeItem(k));
                keys.forEach(k => localStorage.setItem(k, o.data[k]));
            } catch (e) {
                try {
                    keys.forEach(k => localStorage.removeItem(k));
                    keys.forEach(k => { if (typeof old[k] === "string") localStorage.setItem(k, old[k]); });
                } catch (err) { }
                msg("儲存空間不夠，沒有匯入，原本的資料沒動", true); return;
            }
            let note = "";
            try {
                if (APP && APP.setAlarms) {
                    // 檔案來自沒有鬧鐘的電腦版：只換倒數鈴聲
                    const c = parse(o.data.zzCdSound || "{}"), a = o.alarms ? parse(o.alarms) : c.sound ? { cdSound: c.sound, cdVol: c.vol, cdMute: !!c.mute } : null;
                    if (a) {
                        // 自己上傳的音檔不在這支手機上：改用內建鈴聲
                        const mine = (parse(APP.getAlarms()).sounds || []).map(x => x.id), gone = k => /^c_/.test(k || "") && mine.indexOf(k) < 0;
                        let n = 0;
                        (Array.isArray(a.alarms) ? a.alarms : []).forEach(x => { if (x && gone(x.sound)) { x.sound = "ring_piano"; n++; } });
                        if (gone(a.cdSound)) a.cdSound = "notify";
                        if (n) note = "有 " + n + " 個鬧鐘用的是自己上傳的音檔，先改成晨光鋼琴，請到鬧鐘頁重新加音檔。";
                        APP.setAlarms(JSON.stringify(a));
                    }
                } else if (typeof o.alarms === "string") localStorage.setItem("zzAlarmKeep", o.alarms);
            } catch (e) { }
            try { for (const [k, t] of wallList(o)) await saveWall(t, k); } catch (e) { note += "自訂桌布圖片存不進去，其他都匯入了。"; }
            // App：筆記小工具和日記提醒要由那兩頁交給手機，在背景開一下，不用自己點進去
            let wait = note ? 5000 : 900;
            if (APP) [["zzNotes", "tools/quick-notes/index.html#list"], ["zzPeriod", "tools/period-diary/index.html"]].forEach(([k, u]) => {
                if (keys.indexOf(k) < 0) return;
                const fr = document.createElement("iframe");
                fr.src = u; fr.tabIndex = -1; fr.setAttribute("aria-hidden", "true");
                fr.style.cssText = "position:fixed;left:-9999px;top:0;width:400px;height:700px;border:0";
                document.body.appendChild(fr); wait = Math.max(wait, 4000);
            });
            msg("✅ 匯入完成，" + note + "重新整理中…");
            setTimeout(() => location.reload(), wait);
        };
        r.readAsText(f, "utf-8");
    });
})();
