// 天氣共用：首頁天氣卡和桌面精靈都用這支，兩邊的數字才會一樣（手機小工具是 WeatherWidget.java，同樣的算法）
// data/weather.json 由 GitHub 排程更新，常常晚好幾個小時，所以這裡負責兩件事：
// 1. 測站資料超過 40 分鐘就直接讀氣象署最新觀測（公開檔，允許跨網域）
// 2. 逐 3 小時預報跳過已經過去的時段，今天的高低溫一定包含現在的溫度
window.zzWx = (function () {
    const S3 = "https://cwaopendata.s3.ap-northeast-1.amazonaws.com/Observation/", H = 36e5;
    const has = v => v !== null && v !== undefined;
    const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > -90 ? n : null; };
    const dayNo = ms => Math.floor((ms + 8 * H) / (24 * H));   // 臺灣時間的第幾天，不受裝置時區影響
    const key = ms => { const d = new Date(ms + 8 * H); return String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + String(d.getUTCDate()).padStart(2, "0"); };
    const cache = {};

    function stations(file) {
        const c = cache[file];
        if (c && Date.now() - c.at < 9 * 60e3) return c.p;
        const p = fetch(S3 + file + ".json").then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
            const map = {};
            ((((j || {}).cwaopendata || {}).dataset || {}).Station || []).forEach(s => {
                const we = s.WeatherElement || {}, ex = we.DailyExtreme || {}, time = (s.ObsTime || {}).DateTime || "";
                const top = x => { const i = (x || {}).TemperatureInfo || {}; return ((i.Occurred_at || {}).DateTime || "").slice(0, 10) === time.slice(0, 10) ? num(i.AirTemperature) : null; };
                map[s.StationId] = { time, temp: num(we.AirTemperature), hum: num(we.RelativeHumidity), rain: num((we.Now || {}).Precipitation), uv: num(we.UVIndex), hi: top(ex.DailyHigh), lo: top(ex.DailyLow) };
            });
            if (!Object.keys(map).length) delete cache[file];   // 沒讀到，下次再試
            return map;
        });
        cache[file] = { at: Date.now(), p };
        return p;
    }

    // 把測站最新觀測寫進 t，有更新回傳 true
    async function live(t, updated) {
        const ids = [t.sid, t.rid, t.uid].filter(Boolean), was = new Date(t.obsTime || updated).getTime();
        if (!ids.length || Date.now() - was < 40 * 60e3) return false;
        let map = await stations("O-A0003-001");   // 這個檔比較小，每 10 分鐘更新，還有紫外線
        if (ids.some(i => !map[i])) map = Object.assign({}, await stations("O-A0001-001"), map);
        const newer = s => s && new Date(s.time).getTime() > was, o = map[t.sid], r = map[t.rid], u = map[t.uid];
        if (newer(o)) {
            if (has(o.temp)) t.temp = o.temp;
            if (has(o.hum)) t.humidity = o.hum;
            t.obsTime = o.time; t.obsHi = o.hi; t.obsLo = o.lo;
        }
        if (newer(r) && has(r.rain)) t.rain = r.rain;
        if (newer(u) && has(u.uv)) t.uv = u.uv;
        return newer(o) || newer(r) || newer(u);
    }

    // 逐 3 小時預報配上真正的時間（檔案裡只有幾點），過去的時段不要
    function slots(t, updated) {
        const list = t.hours || [], up = new Date(updated).getTime();
        if (!list.length || isNaN(up)) return [];
        let at = dayNo(up) * 24 * H - 8 * H + Number(list[0][0]) * H, prev = null;
        while (at <= up - 3 * H) at += 24 * H;
        while (at - 24 * H > up - 3 * H) at -= 24 * H;
        return list.map(h => {
            const hr = Number(h[0]);
            if (prev !== null) at += ((hr - prev + 24) % 24 || 24) * H;
            prev = hr;
            return { at, hr, temp: h[1], pop: h[2], code: h[3], text: h[4] || "" };
        }).filter(s => s.at + 3 * H > Date.now()).slice(0, 8);
    }

    // 現在要顯示的內容：目前時段的天氣和降雨機率、今天的高低溫、接下來 24 小時
    function now(t, updated) {
        const n = Date.now(), hours = slots(t, updated), cur = hours[0] && hours[0].at <= n ? hours[0] : null;
        const d = (t.week || []).find(w => w[0] === key(n)), same = dayNo(new Date(updated).getTime()) === dayNo(n);
        const obsToday = t.obsTime && dayNo(new Date(t.obsTime).getTime()) === dayNo(n);
        const hi = [d && d[3], same || !d ? t.maxT : null, obsToday ? t.obsHi : null, t.temp].filter(has);
        const lo = [d && d[4], same || !d ? t.minT : null, obsToday ? t.obsLo : null, t.temp].filter(has);
        return {
            hours, text: (cur && cur.text) || t.weather || "", pop: cur && has(cur.pop) ? cur.pop : t.pop,
            hi: hi.length > 1 ? Math.max(...hi) : null, lo: lo.length > 1 ? Math.min(...lo) : null
        };
    }
    return { live, now, dayNo };
})();
