// 每小時從中央氣象署開放資料抓全臺各鄉鎮市區天氣，存成 data/weather.json 給首頁讀
// 來源：氣象署放在 AWS S3 的官方開放資料檔，不需要 API 授權碼
import { writeFileSync, mkdirSync } from "node:fs";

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
            high: num(we.DailyExtreme?.DailyHigh?.TemperatureInfo?.AirTemperature),
            low: num(we.DailyExtreme?.DailyLow?.TemperatureInfo?.AirTemperature)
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

const out = { updated: new Date().toISOString(), source: "中央氣象署開放資料", counties: {} };
for (const [county, code] of Object.entries(COUNTIES)) {
    const rec = await get("F-D0047-" + code);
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

        const obs = nearest(pos, county, name, "temp", 8);           // 8 公里內有測站就用實測
        const rainSt = nearest(pos, county, name, "rain", 15);
        const uvSt = nearest(pos, county, name, "uv", 60);
        towns[name] = {
            weather: fW || obs?.weather || c36.wx || "",
            temp: r1(obs ? obs.temp : fT),
            humidity: obs && obs.hum !== null ? obs.hum : fH,
            pop: fP !== null ? fP : (c36.pop ?? null),
            rain: rainSt ? rainSt.rain : null,
            uv: uvSt ? uvSt.uv : null,
            minT: c36.minT ?? null, maxT: c36.maxT ?? null,
            ci: fCI || c36.ci || "",
            station: obs ? obs.name : "", sid: obs?.id || "", rid: rainSt?.id || "", uid: uvSt?.id || "", obsTime: (obs || rainSt)?.time || "",
            src: obs ? "觀測" : "預報"
        };
    }
    out.counties[county] = towns;
    console.log(county, Object.keys(towns).length, "區");
}

const total = Object.values(out.counties).reduce((n, t) => n + Object.keys(t).length, 0);
if (total < (Number(process.env.MIN_TOWNS) || 50)) { console.error("鄉鎮資料太少（" + total + "），保留舊檔"); process.exit(1); }
mkdirSync("data", { recursive: true });
writeFileSync("data/weather.json", JSON.stringify(out));
console.log("完成，共", total, "區。中正區：", JSON.stringify(out.counties["臺北市"]?.["中正區"]));
