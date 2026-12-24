// 抓中油目前牌價（92/95/98 無鉛、超級柴油），寫到 data/fuel-price.json 給加油金分析頁用
import { writeFileSync, readFileSync } from "node:fs";

const URL = "https://vipmbr.cpc.com.tw/cpcstn/listpricewebservice.asmx/getCPCMainProdListPrice";
const OUT = "data/fuel-price.json";
const WANT = { "92": /92無鉛/, "95": /95無鉛/, "98": /98無鉛/, d: /超級柴油/ };

const res = await fetch(URL, { headers: { "User-Agent": "Mozilla/5.0" } });
const xml = await res.text();
console.log("HTTP", res.status, xml.length, "bytes");
if (!res.ok) { console.log(xml.slice(0, 500)); process.exit(0); }

// 每個產品一個 <tbTable>：產品名稱、參考牌價、牌價生效時間
const price = {};
let since = "";
for (const b of xml.split(/<tbTable[\s>]/).slice(1)) {
  const name = (b.match(/<產品名稱>([^<]+)<\/產品名稱>/) || [])[1] || "";
  const p = parseFloat((b.match(/<參考牌價>([^<]+)<\/參考牌價>/) || [])[1]);
  const t = (b.match(/<牌價生效時間>([^<]+)<\/牌價生效時間>/) || [])[1] || "";
  for (const k in WANT) if (WANT[k].test(name) && !(k in price) && p > 0) { price[k] = Math.round(p * 10) / 10; if (k === "95") since = t.slice(0, 10); }
}
console.log("parsed", price, since);
if (!price["95"]) { console.log("沒解析到 95 無鉛，保留舊資料"); process.exit(0); }

let old = {};
try { old = JSON.parse(readFileSync(OUT, "utf8")); } catch (e) { }
const out = { source: "台灣中油", since, price };
if (JSON.stringify(old.price) === JSON.stringify(price) && old.since === since) { console.log("沒有變動"); process.exit(0); }
out.updated = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log("寫入", out);
