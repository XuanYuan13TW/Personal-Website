// 停班停課 KML 解析：node tests/停班停課解析.mjs
import assert from "node:assert";
import { parse } from "../.github/scripts/fetch-dayoff.mjs";
const P = (n, row, t = "2026/12/28 20:00:01") => `<Placemark id="x"><name>${n}</name><description><![CDATA[<table>${row ? `<tr><td width='125'>${row[0]}</td><td><span>${row[1]}<br></span></td></tr>` : ""}<tr><td>更新時間</td><td>${t}</td></tr></table>]]></description></Placemark>`;
const one = (...a) => parse(P(...a)).items;
const red = '臺北市 <span class="s">停止上班、停止上課區域</span>';
assert.deepEqual(one(red), []);
assert.deepEqual(one('臺北市 <span>尚未宣布消息區域</span>', ["臺北市", "尚未宣布消息"]), []);
assert.deepEqual(one('臺北市 <span>照常上班、照常上課區域</span>', ["臺北市", "明天照常上班、照常上課。"]), []);
assert.deepEqual(one(red, ["台北市", "明天停止上班、停止上課。"]), [{ county: "臺北市", area: "臺北市", day: "2026-12-29", text: "停止上班、停止上課" }]);
assert.deepEqual(one(red, ["臺北市", "今天停止上班、停止上課。<br>明天照常上班、照常上課。"]).map(x => x.day), ["2026-12-28"]);
assert.deepEqual(one(red, ["宜蘭縣南澳鄉", "今天停止上班、停止上課。<br>明天停止上班、停止上課。"]).map(x => x.area + x.day), ["宜蘭縣南澳鄉2026-12-28", "宜蘭縣南澳鄉2026-12-29"]);
assert.deepEqual(one(red, ["臺北市", "1月1日停止上班"]).map(x => x.day + x.text), ["2027-01-01停止上班"]);
assert.deepEqual(one('臺北市 <span>照常上班、停止上課區域</span>', ["臺北市", "已宣布"]), [{ county: "臺北市", area: "臺北市", day: "", text: "照常上班、停止上課", until: "2026-12-29" }]);
console.log("OK 停班停課解析");
