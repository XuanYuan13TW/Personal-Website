// 產生農曆表：1899～2100 每個農曆年一個數字
const { Solar, LunarYear } = require("lunar-javascript");
const T = [];
const day = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
const L = (n) => {
  const x = new Date(n * 864e5);
  return Solar.fromYmd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()).getLunar();
};
for (let y = 1899; y <= 2100; y++) {
  let n = day(y, 1, 20);
  for (; ; n++) {
    const l = L(n);
    if (l.getMonth() === 1 && l.getDay() === 1) break;
  }
  const off = n - day(y, 1, 1);
  let bits = 0,
    leap = 0,
    i = 0,
    cur = n;
  while (true) {
    const l = L(cur);
    if (i && l.getMonth() === 1 && l.getDay() === 1 && cur > n + 40) break;
    if (l.getDay() !== 1) throw y + " " + cur;
    if (l.getMonth() < 0) leap = -l.getMonth();
    const l29 = L(cur + 29);
    const len = l29.getDay() === 1 ? 29 : 30;
    if (len === 30) bits |= 1 << i;
    i++;
    cur += len;
  }
  if (i !== (leap ? 13 : 12)) throw "months " + y;
  let qm = 1,
    dz = 1;
  if (y >= 1900) {
    qm = Solar.fromYmd(y, 4, 10).getLunar().getJieQiTable()["清明"].getDay() - 4;
    const w = Solar.fromYmd(y, 12, 28).getLunar().getJieQiTable();
    dz =
      ["冬至", "DONG_ZHI"]
        .map((k) => w[k])
        .filter((z) => z && z.getYear() === y)[0]
        .getDay() - 21;
  }
  if (qm < 0 || qm > 3 || dz < 0 || dz > 3 || off < 0 || off > 63) throw "range " + y;
  T.push((bits | (leap << 13) | (off << 17) | (qm << 23) | (dz << 25)) >>> 0);
}
const hex = T.map((x) => x.toString(36)).join(" ");
console.log(hex);
console.error(T.length + " 年，貼進 js/lunar.js 的 T 和手機版 Lunar.java");
