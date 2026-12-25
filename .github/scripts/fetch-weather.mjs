// 每小時從中央氣象署開放資料抓全臺各鄉鎮市區天氣，存成 data/weather.json 給首頁讀
// 來源：氣象署放在 AWS S3 的官方開放資料檔，不需要 API 授權碼
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

const S3 = "https://cwaopendata.s3.ap-northeast-1.amazonaws.com/";

// 縣市與它的「鄉鎮 3 天預報」資料集代號
const COUNTIES = {
    "基隆市": "049", "臺北市": "061", "新北市": "069", "桃園市": "005", "新竹市": "053", "新竹縣": "009",
    "苗栗縣": "013", "臺中市": "073", "彰化縣": "017", "南投縣": "021", "雲林縣": "025", "嘉義市": "057",
    "嘉義縣": "029", "臺南市": "077", "高雄市": "065", "屏東縣": "033", "宜蘭縣": "001", "花蓮縣": "041",
    "臺東縣": "037", "澎湖縣": "045", "金門縣": "085", "連江縣": "081"
};

// 讀 S3 檔，整理成跟 API 一樣的 records 形狀
async function get(id) {
    const url = `${S3}${id.startsWith("O-") ? "Observation" : "Forecast"}/${id}.json`;
    for (let i = 0; i < 3; i++) {
        try {
            const r = await fetch(url);
            if (!r.ok) throw new Error(`${id} HTTP ${r.status}`);
            const j = await r.json();
            const ds = j.cwaopendata?.dataset || j.cwaopendata?.Dataset;
            if (!ds) throw new Error(`${id} 格式不符`);
            if (ds.Locations && !Array.isArray(ds.Locations)) ds.Locations = [ds.Locations];
            return ds;
        } catch (e) {
            console.error(String(e));
            if (i === 2) return null;
            await new Promise(res => setTimeout(res, 3000));
        }
    }
}

const num = v => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > -90 ? n : null;   // 氣象署用 -99、-990 代表沒資料
};
const r1 = v => v === null ? null : Math.round(v * 10) / 10;
const coord = s => {
    const c = (s.GeoInfo?.Coordinates || []).find(x => /WGS84/i.test(x.CoordinateName)) || (s.GeoInfo?.Coordinates || [])[0];
    return c ? [parseFloat(c.StationLatitude), parseFloat(c.StationLongitude)] : null;
};
const dist = (a, b) => {   // 公里
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
};
const localTime = t => t ? new Date(t.replace(" ", "T") + (/[+Z]/.test(t.slice(10)) ? "" : "+08:00")).getTime() : NaN;

const twDay = ms => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date(ms));
const TODAY = twDay(Date.now());
// 測站今天到目前為止的最高或最低溫，不是今天發生的不算
const extreme = x => { const i = x?.TemperatureInfo; return (i?.Occurred_at?.DateTime || "").slice(0, 10) === TODAY ? num(i.AirTemperature) : null; };

// 觀測資料
const [syn, auto, fc36] = await Promise.all([get("O-A0003-001"), get("O-A0001-001"), get("F-C0032-001")]);
const stations = [];
for (const [list, kind] of [[syn?.Station || [], "syn"], [auto?.Station || [], "auto"]]) {
    for (const s of list) {
        const we = s.WeatherElement || {};
        const pos = coord(s);
        if (!pos) continue;
        stations.push({
            name: s.StationName, id: s.StationId, county: s.GeoInfo?.CountyName, town: s.GeoInfo?.TownName, pos, kind,
            alt: parseFloat(s.GeoInfo?.StationAltitude) || 0,
            time: s.ObsTime?.DateTime || "",
            temp: num(we.AirTemperature), hum: num(we.RelativeHumidity), rain: num(we.Now?.Precipitation),
            uv: num(we.UVIndex), weather: we.Weather && !/^-?99/.test(we.Weather) ? we.Weather : "",
            high: extreme(we.DailyExtreme?.DailyHigh), low: extreme(we.DailyExtreme?.DailyLow)
        });
    }
}
console.log("觀測站", stations.length, "（局屬", stations.filter(s => s.kind === "syn").length, "）");

function nearest(pos, county, town, field, maxKm) {
    let best = null, bd = Infinity;
    for (const s of stations) {
        if (s[field] === null) continue;
        let d = pos ? dist(pos, s.pos) : (s.county === county ? 0 : Infinity);
        if (s.town === town && s.county === county) d -= 3;        // 同一區優先
        if (s.alt > 1000) d += 30;                                   // 避開高山測站
        if (d < bd) { bd = d; best = s; }
    }
    return best && bd <= maxKm ? best : null;
}

// 36 小時縣市預報（高低溫、舒適度）
const county36 = {};
for (const loc of fc36?.location || []) {
    const el = n => loc.weatherElement?.find(e => e.elementName === n)?.time || [];
    const now = Date.now();
    const idx = Math.max(0, el("PoP").findIndex(t => localTime(t.endTime) > now));
    county36[loc.locationName] = {
        minT: num(el("MinT")[idx]?.parameter?.parameterName), maxT: num(el("MaxT")[idx]?.parameter?.parameterName),
        ci: el("CI")[idx]?.parameter?.parameterName || "", pop: num(el("PoP")[idx]?.parameter?.parameterName),
        wx: el("Wx")[idx]?.parameter?.parameterName || ""
    };
}

// 鄉鎮 3 天預報：取目前這個時段
function pickNow(times, keyName) {
    if (!times?.length) return null;
    const now = Date.now();
    const start = t => localTime(t.StartTime || t.startTime || t.DataTime || t.dataTime);
    const end = t => localTime(t.EndTime || t.endTime || "");
    let cur;
    if (Number.isFinite(end(times[0]))) cur = times.find(t => end(t) > now);           // 時段資料：還沒結束的第一段
    else cur = times.filter(t => start(t) <= now + 90 * 60e3).pop();                     // 時間點資料：最接近現在的那一筆
    cur = cur || times[0];
    let ev = cur.ElementValue || cur.elementValue || {};
    if (Array.isArray(ev)) ev = ev[0] || {};
    return ev[keyName] ?? ev.value ?? null;
}

// 鄉鎮一週預報：每天一格 [日期 MM/DD, 天氣代碼, 天氣, 最高, 最低, 降雨機率(全天最高), 白天降雨機率, 晚上降雨機率]
// 白天 6～18 點，晚上 18 點到隔天 6 點（跟氣象署一週預報一樣），天氣白天時段優先
function weekOf(rec) {
    const res = {};
    const day = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date(localTime(t)));
    const hour = t => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", hour12: false }).format(new Date(localTime(t))));
    for (const loc of rec?.Locations?.[0]?.Location || []) {
        const els = loc.WeatherElement || [];
        const times = n => (els.find(e => e.ElementName === n) || {}).Time || [];
        const val = t => { const v = t.ElementValue; return Array.isArray(v) ? v[0] || {} : v || {}; };
        const days = {};
        const slot = t => { const k = day(t.StartTime); return days[k] = days[k] || { hi: null, lo: null, pop: null, dp: null, np: null, wx: "", code: 0, dayWx: false }; };
        for (const t of times("最高溫度")) { const d = slot(t), v = num(val(t).MaxTemperature); if (v !== null && (d.hi === null || v > d.hi)) d.hi = v; }
        for (const t of times("最低溫度")) { const d = slot(t), v = num(val(t).MinTemperature); if (v !== null && (d.lo === null || v < d.lo)) d.lo = v; }
        for (const t of times("12小時降雨機率")) {
            const d = slot(t), v = num(val(t).ProbabilityOfPrecipitation), h = hour(t.StartTime);
            if (v === null) continue;
            if (d.pop === null || v > d.pop) d.pop = v;
            if (h >= 6 && h < 18) d.dp = d.dp === null ? v : Math.max(d.dp, v); else d.np = d.np === null ? v : Math.max(d.np, v);
        }
        for (const t of times("天氣現象")) {
            const d = slot(t), h = hour(t.StartTime), isDay = h >= 6 && h < 18;
            if (!d.wx || (isDay && !d.dayWx)) { d.wx = val(t).Weather || ""; d.code = Number(val(t).WeatherCode) || 0; d.dayWx = isDay; }
        }
        res[loc.LocationName] = Object.keys(days).sort().slice(0, 7)
            .map(k => [k.slice(5).replace("-", "/"), days[k].code, days[k].wx, days[k].hi, days[k].lo, days[k].pop, days[k].dp, days[k].np]);
    }
    return res;
}

let old = {};
try { old = JSON.parse(readFileSync("data/weather.json", "utf8")); } catch { }
const out = { updated: new Date().toISOString(), source: "中央氣象署開放資料", counties: {} };
for (const [county, code] of Object.entries(COUNTIES)) {
    const rec = await get("F-D0047-" + code);
    const week = weekOf(await get("F-D0047-" + String(Number(code) + 2).padStart(3, "0")));
    const locs = rec?.Locations?.[0]?.Location || rec?.locations?.[0]?.location || [];
    const c36 = county36[county] || {};
    const towns = {};
    for (const loc of locs) {
        const name = loc.LocationName || loc.locationName;
        const els = loc.WeatherElement || loc.weatherElement || [];
        const el = (...names) => (els.find(e => names.includes(e.ElementName || e.elementName)) || {}).Time
            || (els.find(e => names.includes(e.ElementName || e.elementName)) || {}).time;
        const pos = loc.Latitude ? [parseFloat(loc.Latitude), parseFloat(loc.Longitude)] : (loc.lat ? [parseFloat(loc.lat), parseFloat(loc.lon)] : null);
        const fT = num(pickNow(el("溫度", "T"), "Temperature"));
        const fH = num(pickNow(el("相對濕度", "RH"), "RelativeHumidity"));
        const fP = num(pickNow(el("3小時降雨機率", "PoP6h", "PoP12h"), "ProbabilityOfPrecipitation"));
        const fW = pickNow(el("天氣現象", "Wx"), "Weather") || "";
        const fCI = pickNow(el("舒適度指數", "CI"), "ComfortIndexDescription") || "";

        // 逐 3 小時：從目前時段起 12 格，[時 HH, 溫度, 降雨機率, 天氣代碼, 天氣]。頁面顯示還沒過去的前 8 格，多的留給排程晚跑時用
        const hours = [];
        {
            const popT = el("3小時降雨機率") || [], tT = el("溫度", "T") || [], wxT = el("天氣現象", "Wx") || [];
            const v = (t, k) => { let e = t?.ElementValue || {}; if (Array.isArray(e)) e = e[0] || {}; return e[k]; };
            const hh = ms => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", hour12: false }).format(new Date(ms));
            const now = Date.now();
            for (const p of popT.filter(t => localTime(t.EndTime) > now).slice(0, 12)) {
                const st = localTime(p.StartTime);
                const tp = tT.reduce((b, t) => Math.abs(localTime(t.DataTime) - st) < Math.abs(localTime(b?.DataTime) - st) || !b ? t : b, null);
                const w = wxT.find(t => localTime(t.StartTime) === st);
                hours.push([hh(st), num(v(tp, "Temperature")), num(v(p, "ProbabilityOfPrecipitation")), Number(v(w, "WeatherCode")) || 0, v(w, "Weather") || ""]);
            }
        }

        // 一週預報第 4 天起氣象署不給 12 小時降雨機率（顯示 -），用三天預報的逐 3 小時降雨機率補，白天、晚上各取最高
        const wk = (week[name] || []).map(d => { const r = d.slice(); while (r.length < 8) r.push(null); return r; });
        {
            const md = ms => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", month: "2-digit", day: "2-digit" }).format(new Date(ms)).replace("-", "/");
            const hr = ms => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", hour12: false }).format(new Date(ms)));
            const dP = {}, nP = {}, now = Date.now();
            const put = (o, k, v) => { if (o[k] === undefined || v > o[k]) o[k] = v; };
            for (const t of el("3小時降雨機率") || []) {
                if (localTime(t.EndTime) <= now) continue;
                let e = t.ElementValue || {}; if (Array.isArray(e)) e = e[0] || {};
                const v = num(e.ProbabilityOfPrecipitation), st = localTime(t.StartTime), h = hr(st);
                if (v === null) continue;
                if (h >= 6 && h < 18) put(dP, md(st), v);
                else put(nP, md(h < 6 ? st - 12 * 3600e3 : st), v);   // 凌晨算前一天的晚上
            }
            for (const d of wk) {
                if (d[6] === null && dP[d[0]] !== undefined) d[6] = dP[d[0]];
                if (d[7] === null && nP[d[0]] !== undefined) d[7] = nP[d[0]];
                if (d[5] === null && (d[6] !== null || d[7] !== null)) d[5] = Math.max(d[6] ?? 0, d[7] ?? 0);
            }
        }

        const obs = nearest(pos, county, name, "temp", 8);           // 8 公里內有測站就用實測
        const rainSt = nearest(pos, county, name, "rain", 15);
        const uvSt = nearest(pos, county, name, "uv", 60);
        // 今天的高低溫：這一區的一週預報，加上測站今天實際量到的，一定包含現在的溫度
        const td = wk.find(d => d[0] === TODAY.slice(5).replace("-", "/")), temp = r1(obs ? obs.temp : fT);
        const pick = (f, fc, c, o) => { const a = [fc ?? c, o, temp].filter(x => x !== null && x !== undefined); return a.length ? Math.round(f(...a)) : null; };
        towns[name] = {
            weather: fW || obs?.weather || c36.wx || "",
            temp,
            humidity: obs && obs.hum !== null ? obs.hum : fH,
            pop: fP !== null ? fP : (c36.pop ?? null),
            rain: rainSt ? rainSt.rain : null,
            uv: uvSt ? uvSt.uv : null,
            minT: pick(Math.min, td?.[4], c36.minT, obs?.low), maxT: pick(Math.max, td?.[3], c36.maxT, obs?.high),
            ci: fCI || c36.ci || "",
            station: obs ? obs.name : "", sid: obs?.id || "", rid: rainSt?.id || "", uid: uvSt?.id || "", obsTime: (obs || rainSt)?.time || "",
            src: obs ? "觀測" : "預報",
            week: wk,
            hours
        };
    }
    // 這個縣市這次沒抓到：沿用上一份，並記下那份的時間，不要讓整個縣市從選單消失
    const last = old.counties?.[county];
    if (last && Object.keys(towns).length < Object.keys(last).length) {
        out.counties[county] = last;
        (out.stale = out.stale || {})[county] = old.stale?.[county] || old.updated;
        console.log(county, "沒抓到，沿用", out.stale[county]);
        continue;
    }
    for (const n in towns) if (!towns[n].week.length && last?.[n]?.week) towns[n].week = last[n].week;
    out.counties[county] = towns;
    console.log(county, Object.keys(towns).length, "區");
}

const fresh = Object.keys(COUNTIES).length - Object.keys(out.stale || {}).length;
if (!fresh) { console.error("全部縣市都沒抓到，保留舊檔"); process.exit(1); }
const total = Object.values(out.counties).reduce((n, t) => n + Object.keys(t).length, 0);
if (total < (Number(process.env.MIN_TOWNS) || 50)) { console.error("鄉鎮資料太少（" + total + "），保留舊檔"); process.exit(1); }
mkdirSync("data", { recursive: true });
writeFileSync("data/weather.json", JSON.stringify(out));
console.log("完成，共", total, "區。中正區：", JSON.stringify(out.counties["臺北市"]?.["中正區"]));
