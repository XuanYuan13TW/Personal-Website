// 抓停班停課公告，寫到 data/dayoff.json 給首頁天氣區用
// 來源：政府資料開放平臺 20457「天然災害停止上班、停止上課情形」（人事行政總處提供，國家災害防救科技中心的 KMZ 檔）
import { writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const URL_ = "https://alerts.ncdr.nat.gov.tw/DownLoadNewAssistData.ashx/81";
const OUT = "data/dayoff.json";

const plain = s => s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ").trim();
const addDays = (key, n) => new Date(Date.parse(key + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// 每個縣市有五個區塊（停班停課、只停課、照常、尚未宣布、尚未列入警戒區），有表格列的才是目前的狀態
export function parse(kml) {
    const items = [];
    let since = "", counties = 0;
    for (const p of kml.match(/<Placemark[\s\S]*?<\/Placemark>/g) || []) {
        const name = plain((p.match(/<name>([\s\S]*?)<\/name>/) || [])[1] || "");
        const county = name.slice(0, 3).replace("台", "臺"), kind = name.slice(3).trim().replace(/區域$/, "");
        const t = p.match(/(\d{4})\/(\d{1,2})\/(\d{1,2}) \d{1,2}:\d{2}/);
        if (!t) continue;
        const key = `${t[1]}-${t[2].padStart(2, "0")}-${t[3].padStart(2, "0")}`;
        if (t[0] > since) since = t[0];
        for (const row of p.match(/<tr>[\s\S]*?<\/tr>/g) || []) {
            const [area, status] = (row.match(/<td[\s\S]*?<\/td>/g) || []).map(plain);
            if (!status || area === "更新時間") continue;
            counties++;
            // 內文沒寫停止時看區塊名稱
            const lines = status.split(/\n|。|；/).map(s => s.trim()).filter(Boolean);
            const stop = lines.some(s => /停止/.test(s)) ? lines.filter(s => /停止/.test(s)) : /停止/.test(kind) ? [kind] : [];
            for (const s of stop) {
                const d = s.match(/(\d{1,2})[月/](\d{1,2})日?/);
                let day = /今[天日]/.test(s) ? key : /明[天日]/.test(s) ? addDays(key, 1) : "";
                if (d) {
                    day = `${key.slice(0, 4)}-${d[1].padStart(2, "0")}-${d[2].padStart(2, "0")}`;
                    if (day < addDays(key, -180)) day = `${+key.slice(0, 4) + 1}${day.slice(4)}`;   // 12 月底公告 1 月的
                }
                const text = s.replace(/今[天日]|明[天日]|\d{1,2}[月/]\d{1,2}日?/g, "").replace(/^[\s:：,，、（）()]+/, "").trim();
                const it = { county, area: area.replace("台", "臺"), day, text };
                if (!day) it.until = addDays(key, 1);   // 沒寫哪一天，只留到公告隔天
                items.push(it);
            }
        }
    }
    return { since, counties, items };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const res = await fetch(URL_, { signal: AbortSignal.timeout(60000) });
    const buf = Buffer.from(await res.arrayBuffer());
    console.log("HTTP", res.status, buf.length, "bytes");
    if (!res.ok || buf.toString("latin1", 0, 2) !== "PK") throw new Error("不是 KMZ 檔，保留舊資料");
    const f = join(mkdtempSync(join(tmpdir(), "kmz-")), "a.kmz");
    writeFileSync(f, buf);
    const kml = execFileSync("unzip", ["-p", f, "*.kml"], { maxBuffer: 64e6 }).toString("utf8");
    const r = parse(kml);
    if (r.counties < 22) throw new Error("只讀到 " + r.counties + " 個縣市，格式可能改了，保留舊資料");
    const out = { source: "行政院人事行政總處", updated: new Date().toISOString(), since: r.since, items: r.items };
    writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
    console.log("寫入", r.since, r.items.length, "筆公告");
}
