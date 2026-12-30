// 橫向寬螢幕時把天氣卡搬到最左邊那一排，變窄或直向時搬回時鐘那一排最下面
(function () {
    const wx = document.getElementById("weather"), col = document.getElementById("wxCol"), left = document.querySelector(".left-col");
    if (!wx || !col || !left) return;
    const mq = window.matchMedia("(min-width: 1240px) and (orientation: landscape)");
    const place = () => { const target = mq.matches && !window.__zzWallpaper ? col : left; /* 桌布模式：天氣放時間下方 */ if (wx.parentNode !== target) target.appendChild(wx); };
    place();
    if (mq.addEventListener) mq.addEventListener("change", place); else mq.addListener(place);
})();

// 首頁天氣：讀 data/weather.json（GitHub 排程從中央氣象署更新），可選縣市和鄉鎮市區，記住上次的選擇
(function () {
    const box = document.getElementById("weather");
    if (!box) return;
    const $ = id => document.getElementById(id);
    const selC = $("wxCounty"), selT = $("wxTown");
    const UV = [[11, "危險級"], [8, "過量級"], [6, "高量級"], [3, "中量級"], [0, "低量級"]];
    const uvLevel = v => (UV.find(([min]) => v >= min) || UV[UV.length - 1])[1];
    const has = v => v !== null && v !== undefined;
    const fmt = (v, unit, digits) => !has(v) ? "--" : (digits === undefined ? v : Number(v).toFixed(digits)) + (unit ? "<small>" + unit + "</small>" : "");
    let data = null;

    function show(fromLive) {
        const c = data.counties[selC.value] || {};
        const t = c[selT.value];
        if (!t) return;
        if (!fromLive) refresh(t);
        $("wxTemp").textContent = has(t.temp) ? Math.round(t.temp) : "--";
        const upd = (data.stale || {})[selC.value] || data.updated, n = zzWx.now(t, upd);
        $("wxText").textContent = n.text;
        $("wxRange").textContent = (has(n.lo) && has(n.hi) ? Math.round(n.lo) + "° ～ " + Math.round(n.hi) + "°" : "") + (t.ci ? "　" + t.ci : "");
        $("wxHum").innerHTML = fmt(t.humidity, "%");
        $("wxPop").innerHTML = fmt(n.pop, "%");
        $("wxRain").innerHTML = fmt(t.rain, "mm", has(t.rain) && t.rain % 1 ? 1 : 0);
        $("wxUv").innerHTML = has(t.uv) ? Math.round(t.uv) + "<small>" + uvLevel(t.uv) + "</small>" : "--";
        const d = new Date(t.obsTime || upd);
        const tt = !isNaN(d) ? new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false }).format(d) : "";
        $("wxDate").textContent = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "long", day: "numeric", weekday: "short" }).format(new Date());
        showWeek(t.week || [], n);
        showHours(n.hours);
        showOff();
        $("wxFoot").textContent = "資料來源：中央氣象署" + (t.station ? "　" + t.station + "測站實測" : "　鄉鎮預報") + (tt ? "　" + tt + " 更新" : "");
    }
    // 測站資料太舊就補抓最新觀測，抓到時還停在同一區才重畫
    function refresh(t) {
        const upd = (data.stale || {})[selC.value] || data.updated;
        zzWx.live(t, upd).then(ok => { if (ok && (data.counties[selC.value] || {})[selT.value] === t) show(true); });
    }
    // 一週預報：天氣代碼轉圖示
    const icon = c => c === 1 ? "☀️" : c <= 3 ? "🌤️" : c <= 4 ? "⛅" : c <= 7 ? "☁️"
        : [15, 16, 17, 18, 21, 22, 33, 34, 35, 36, 41].includes(c) ? "⛈️"
        : [23, 37, 42].includes(c) ? "🌨️" : (c >= 24 && c <= 28) ? "🌫️" : "🌧️";
    // 降雨機率分白天（6～18 點）和晚上兩個數字，舊資料沒有分就顯示全天
    function popCell(w) {
        const d = w[6], n = w[7];
        if (!has(d) && !has(n)) return '<span class="p">' + (has(w[5]) ? "💧" + w[5] + "%" : "") + '</span>';
        return '<span class="p" title="白天 6～18 點">☀' + (has(d) ? d + "%" : "–") + '</span><span class="p" title="晚上 18 點～隔天 6 點">🌙' + (has(n) ? n + "%" : "–") + '</span>';
    }
    function showWeek(week, now) {
        const box = $("wxWeek");
        const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date()).slice(5).replace("-", "/");
        const names = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
        const year = new Date().getFullYear();
        box.innerHTML = "";
        // 比日期時要跨年：1 月看到的 12/31 是昨天，12 月看到的 01/01 是明年
        const past = k => { const a = +k.slice(0, 2), b = +todayKey.slice(0, 2); return Math.abs(a - b) > 6 ? a > b : k < todayKey; };
        week.filter(w => !past(w[0])).forEach(w => {
            const [m, d] = w[0].split("/").map(Number);
            const y = m < new Date().getMonth() + 1 ? year + 1 : year;
            const hi = w[0] === todayKey && has(now.hi) ? now.hi : w[3], lo = w[0] === todayKey && has(now.lo) ? now.lo : w[4];
            const el = document.createElement("div");
            if (w[0] === todayKey) el.className = "today";
            el.title = w[2];
            el.innerHTML = '<span class="md">' + m + "/" + d + '</span><span class="d">' + (w[0] === todayKey ? "今天" : names[new Date(y, m - 1, d).getDay()]) + '</span><br>' +
                '<span class="i">' + icon(w[1]) + '</span><br>' +
                '<span class="hi">' + (has(hi) ? Math.round(hi) + "°" : "--") + '</span><span class="lo">' + (has(lo) ? Math.round(lo) + "°" : "&nbsp;") + '</span>' +
                popCell(w);
            box.appendChild(el);
        });
        box.hidden = !box.children.length;
        $("wxLegend").hidden = !week.some(w => w[6] != null || w[7] != null);
    }
    // 逐 3 小時：時間、圖示、溫度、降雨機率，跨到隔天的第一格標「明天」
    function showHours(hours) {
        const box = $("wxHours"), now = Date.now();
        box.innerHTML = "";
        let day = zzWx.dayNo(now);
        hours.forEach(h => {
            const el = document.createElement("div"), cur = h.at <= now, dn = zzWx.dayNo(h.at);
            if (cur) el.className = "now";
            el.innerHTML = '<span class="nd">' + (dn > day ? "明天" : "&nbsp;") + '</span>' +
                '<span class="h">' + (cur ? "現在" : h.hr + "時") + '</span><br>' +
                '<span class="i">' + icon(h.code || 1) + '</span>' +
                '<span class="t">' + (has(h.temp) ? Math.round(h.temp) + "°" : "--") + '</span>' +
                '<span class="p">' + (has(h.pop) ? h.pop + "%" : "") + '</span>';
            if (dn > day) day = dn;
            box.appendChild(el);
        });
        box.hidden = $("wxHoursTitle").hidden = !hours.length;
    }
    // 停班停課：data/dayoff.json 由 GitHub 排程更新，只看選的縣市，其他縣市寫數量
    let off = null;
    const loadOff = (how = "no-cache") => fetch("data/dayoff.json", { cache: how })
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(j => { off = j; showOff(); })
        .catch(() => { });
    function showOff() {
        const box = $("wxOff");
        if (!box || !off || !Array.isArray(off.items)) return;
        const day = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(t);
        const today = day(Date.now()), tomorrow = day(Date.now() + 86400e3);
        const list = off.items.filter(x => (x.day || x.until || "") >= today), mine = list.filter(x => x.county === selC.value);
        const others = new Set(list.map(x => x.county).filter(c => c !== selC.value)).size;
        const at = new Date(off.updated), md = d => Number(d.slice(5, 7)) + "/" + Number(d.slice(8));
        const hm = isNaN(at) ? "" : (day(at) === today ? "" : md(day(at)) + " ") + new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false }).format(at) + " 查詢";
        const when = d => d === today ? "今天" : d === tomorrow ? "明天" : d ? md(d) : "";
        const short = t => t.replace("停止上班", "停班").replace("停止上課", "停課").replace("停班、停課", "停班停課").replace("照常上班", "上班");
        // 同樣內容的日子併在一起，例如「今天明天停班停課」。只有部分鄉鎮時寫在後面
        const same = new Map();
        mine.forEach(x => {
            const k = short(x.text) + (x.area && x.area !== x.county ? "（" + x.area.replace(x.county, "") + "）" : "");
            same.set(k, (same.get(k) || "") + when(x.day));
        });
        const main = mine.length ? [...same].map(([k, d]) => d + k).join("，") : Date.now() - at > 6 * 36e5 ? "資料太久沒更新" : selC.value + "沒有公告";
        const line = $("wxOffLine"), parts = [["span", main], ["em", others ? "另有 " + others + " 縣市" : ""], ["i", hm]].filter(p => p[1]);
        // 固定一行，放不下的從後面開始不顯示
        line.replaceChildren(line.firstElementChild, ...parts.map(([tag, t]) => Object.assign(document.createElement(tag), { textContent: t })));
        line.title = parts.map(p => p[1]).join("　");
        box.classList.toggle("on", mine.length > 0);
        $("wxOffLink").hidden = !!window.__zzWallpaper;   // 桌布不能點，不放連結
        box.hidden = false;
    }
    function fillTowns(keep) {
        selT.innerHTML = "";
        Object.keys(data.counties[selC.value] || {}).forEach(n => selT.add(new Option(n, n)));
        if (keep && data.counties[selC.value][keep]) selT.value = keep;
    }
    const load = (how = "no-cache") => fetch("data/weather.json", { cache: how })
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(j => {
            const first = !data;
            data = j;
            if (!first) return show();
            selC.hidden = selT.hidden = false;
            Object.keys(j.counties).forEach(n => selC.add(new Option(n, n)));
            let c = localStorage.getItem("wxCounty"), t = localStorage.getItem("wxTown");
            if (!c || !j.counties[c]) { c = "臺北市"; t = "中正區"; }
            selC.value = c;
            fillTowns(t);
            show();
            const tellApp = () => { try { window.ZZ13App && window.ZZ13App.setWeatherPlace(selC.value, selT.value); } catch (e) { } if (window.zzSetCounty) window.zzSetCounty(selC.value); /* 電腦版：停班停課通知看這個縣市 */ };   // 手機版天氣小工具跟著換地點
            tellApp();
            const save = () => { zzStore("wxCounty", selC.value); zzStore("wxTown", selT.value); tellApp(); };
            selC.addEventListener("change", () => { fillTowns(); save(); show(); });
            selT.addEventListener("change", () => { save(); show(); });
            // 電腦版的主視窗、桌面精靈、桌布同時開著：其中一個換地點，其他的跟著換
            window.addEventListener("storage", e => {
                if (e.key !== "wxCounty" && e.key !== "wxTown") return;
                const c = localStorage.getItem("wxCounty"), t = localStorage.getItem("wxTown");
                if (!data.counties[c] || !data.counties[c][t]) return;   // 縣市和鄉鎮分兩次寫入，等兩個對得起來
                selC.value = c; fillTowns(t); show(); tellApp();
            });
        })
        .catch(() => { if (data) return; $("wxText").textContent = "天氣資料準備中"; selC.hidden = selT.hidden = true; });
    // 首頁常常整天開著（電腦版、桌布），每 30 分鐘換一次資料，看不到的分頁等切回來再換
    let got = Date.now();
    const again = () => { if (document.hidden || Date.now() - got < 29 * 60e3) return; got = Date.now(); load(); loadOff(); };
    // 桌布先用存著的資料，不等網路。顯示之後 js/wall-panel.js 再叫 zzWxFresh 換成最新的
    const first = window.__zzWallpaper ? "force-cache" : "no-cache";
    window.zzWxFresh = () => { got = Date.now(); load("reload"); loadOff("reload"); };
    window.zzWxReady = Promise.all([load(first), loadOff(first)]);   // 桌布等這兩份資料畫好才顯示工具
    setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", () => { if (!data) load(); });
})();
