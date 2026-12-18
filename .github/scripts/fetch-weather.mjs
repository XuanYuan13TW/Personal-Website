// 每小時從中央氣象署開放資料抓各縣市天氣，存成 data/weather.json 給首頁讀
// 需要 GitHub secret：CWA_API_KEY（氣象資料開放平臺的 API 授權碼）
import { writeFileSync, mkdirSync } from "node:fs";

const KEY = process.env.CWA_API_KEY;
if (!KEY) { console.error("缺少 CWA_API_KEY"); process.exit(1); }
const API = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/";

const COUNTIES = ["基隆市", "臺北市", "新北市", "桃園市", "新竹市", "新竹縣", "苗栗縣", "臺中市", "彰化縣", "南投縣",
    "雲林縣", "嘉義市", "嘉義縣", "臺南市", "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣"];
// 各縣市優先用的氣象署測站（平地、資料齊全）
const PREFER = { "臺北市": "臺北", "新北市": "板橋", "基隆市": "基隆", "桃園市": "新屋", "新竹市": "新竹", "新竹縣": "新竹",
    "臺中市": "臺中", "南投縣": "日月潭", "嘉義市": "嘉義", "嘉義縣": "嘉義", "臺南市": "臺南", "高雄市": "高雄",
    "屏東縣": "恆春", "宜蘭縣": "宜蘭", "花蓮縣": "花蓮", "臺東縣": "臺東", "澎湖縣": "澎湖", "金門縣": "金門", "連江縣": "馬祖" };

async function get(id, extra = "") {
    const url = `${API}${id}?Authorization=${encodeURIComponent(KEY)}&format=JSON${extra}`;
    for (let i = 0; i < 3; i++) {
        try {
            const r = await fetch(url);
            if (!r.ok) throw new Error(`${id} HTTP ${r.status}`);
            const j = await r.json();
            if (j.success !== "true" && j.success !== true) throw new Error(`${id} success=${j.success}`);
            return j.records;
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
const altitude = s => parseFloat(s?.GeoInfo?.StationAltitude) || 0;

function pickStation(list, county) {
    const inCounty = list.filter(s => s.GeoInfo?.CountyName === county && num(s.WeatherElement?.AirTemperature) !== null);
    if (!inCounty.length) return null;
    const pref = PREFER[county] && inCounty.find(s => s.StationName === PREFER[county]);
    return pref || inCounty.sort((a, b) => altitude(a) - altitude(b))[0];
}

const [syn, auto, fc] = await Promise.all([
    get("O-A0003-001"),          // 局屬測站：溫度、濕度、雨量、紫外線
    get("O-A0001-001"),          // 自動氣象站：沒有局屬測站的縣市用
    get("F-C0032-001"),          // 36 小時預報：降雨機率、天氣、高低溫
]);
if (!syn && !auto && !fc) { console.error("全部資料都抓不到，保留舊檔"); process.exit(1); }

const synList = syn?.Station || [], autoList = auto?.Station || [];
const fcList = fc?.location || [];
const out = { updated: new Date().toISOString(), source: "中央氣象署開放資料", counties: {} };

for (const county of COUNTIES) {
    const st = pickStation(synList, county) || pickStation(autoList, county);
    const we = st?.WeatherElement || {};
    // 沒有紫外線的話，用同縣市其他局屬測站
    let uv = num(we.UVIndex);
    if (uv === null) {
        const other = synList.find(s => s.GeoInfo?.CountyName === county && num(s.WeatherElement?.UVIndex) !== null);
        if (other) uv = num(other.WeatherElement.UVIndex);
    }
    const loc = fcList.find(l => l.locationName === county);
    const el = name => loc?.weatherElement?.find(e => e.elementName === name)?.time || [];
    const wx = el("Wx"), pop = el("PoP"), minT = el("MinT"), maxT = el("MaxT"), ci = el("CI");
    const forecast = pop.map((t, i) => ({
        start: t.startTime, end: t.endTime,
        pop: num(t.parameter?.parameterName),
        wx: wx[i]?.parameter?.parameterName || "",
        wxCode: wx[i]?.parameter?.parameterValue || "",
        minT: num(minT[i]?.parameter?.parameterName),
        maxT: num(maxT[i]?.parameter?.parameterName),
        ci: ci[i]?.parameter?.parameterName || ""
    }));
    const weatherText = we.Weather && we.Weather !== "-99" ? we.Weather : (forecast[0]?.wx || "");
    out.counties[county] = {
        station: st?.StationName || "",
        town: st?.GeoInfo?.TownName || "",
        obsTime: st?.ObsTime?.DateTime || "",
        weather: weatherText,
        temp: num(we.AirTemperature),
        humidity: num(we.RelativeHumidity),
        rain: num(we.Now?.Precipitation),
        uv,
        high: num(we.DailyExtreme?.DailyHigh?.TemperatureInfo?.AirTemperature),
        low: num(we.DailyExtreme?.DailyLow?.TemperatureInfo?.AirTemperature),
        forecast
    };
}

mkdirSync("data", { recursive: true });
writeFileSync("data/weather.json", JSON.stringify(out));
const tp = out.counties["臺北市"];
console.log("完成，臺北市：", JSON.stringify({ ...tp, forecast: tp.forecast.slice(0, 1) }));
console.log("有溫度的縣市：", Object.entries(out.counties).filter(([, v]) => v.temp !== null).length, "/", COUNTIES.length);
