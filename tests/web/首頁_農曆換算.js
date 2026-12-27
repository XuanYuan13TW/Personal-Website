const { SITE_DIR } = require("./lib/paths");
const { Solar } = require("lunar-javascript");
const fs = require("fs");
global.window = {};
eval(fs.readFileSync(SITE_DIR + "/js/lunar.js", "utf8"));
let n = 0,
  bad = 0;
for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2101, 0, 1); t += 864e5) {
  const x = new Date(t),
    y = x.getUTCFullYear(),
    m = x.getUTCMonth() + 1,
    d = x.getUTCDate();
  const l = Solar.fromYmd(y, m, d).getLunar(),
    z = window.zzLunar(y, m, d);
  n++;
  if (!z || (z.leap ? -z.m : z.m) !== l.getMonth() || z.d !== l.getDay()) {
    if (bad++ < 5) console.log("錯", y, m, d, z, l.getMonth(), l.getDay());
  }
}
console.log(
  "比對",
  n,
  "天，錯",
  bad,
  "2027/2/6",
  window.zzLunar(2027, 2, 6),
  "2/5",
  window.zzLunar(2027, 2, 5),
  "2025/7/25",
  window.zzLunar(2025, 7, 25),
  "8/23",
  window.zzLunar(2025, 8, 23),
  "清明2027",
  window.zzTerm(2027, "清明"),
  "冬至2026",
  window.zzTerm(2026, "冬至"),
  "1/32",
  window.zzLunar(2027, 1, 37),
);
