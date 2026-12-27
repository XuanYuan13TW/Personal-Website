// 日期：連假逐日比對、工作日清單比對、三個時區 × 幾個關鍵時刻
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs");
const S = SITE_DIR + "/";
global.window = {};
eval(fs.readFileSync(S + "js/tw-holidays.js", "utf8"));
const H = window.TW_HOLIDAYS;
const K = (t) => new Date(t).toISOString().slice(0, 10),
  D = 864e5;
const off = (t) => H[K(t)] || [0, 6].includes(new Date(t).getUTCDay());
const blocks = [];
for (let t = Date.UTC(2025, 11, 1); t < Date.UTC(2028, 0, 20);) {
  if (!off(t)) {
    t += D;
    continue;
  }
  let e = t,
    n = 0;
  while (off(e)) {
    if (H[K(e)]) n++;
    e += D;
  }
  if ((e - t) / D >= 3 && n) blocks.push([t, e - D]);
  t = e;
}
let bad = 0,
  n = 0;
for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 10); t += D) {
  const r = window.twNextLongHoliday(new Date(t + 4 * 36e5));
  const w = blocks.find((b) => b[1] >= t);
  n++;
  if (
    !w !== !r ||
    (r && (+r.start !== w[0] || +r.end !== w[1] || r.days !== (w[0] <= t ? (w[1] - t) / D + 1 : (w[0] - t) / D)))
  )
    if (bad++ < 5) console.log("錯", K(t), r, w && w.map(K));
}
console.log(
  "連假逐日",
  n,
  "錯",
  bad,
  "2027 年連假：",
  blocks
    .filter((b) => K(b[1]) > "2026-12-20")
    .map((b) => K(b[0]).slice(5) + "~" + K(b[1]).slice(5))
    .join(" "),
);
// 工作日計算器讀同一份放假清單，不能又自己寫一份
const wk = fs.readFileSync(S + "tools/workday-calculator/index.html", "utf8");
console.log(wk.includes("js/tw-holidays.js") && !/new Set\(\[/.test(wk) ? "OK" : "不對", "工作日計算器用共用的放假清單");
(async () => {
  const b = await chromium.launch();
  const o = [];
  const jobs = [];
  for (const tz of ["Asia/Taipei", "America/Los_Angeles", "Pacific/Kiritimati"])
    for (const at of [
      "2026-12-31T15:59:30Z",
      "2026-12-31T16:00:30Z",
      "2027-02-05T16:10:00Z",
      "2027-12-31T16:30:00Z",
      "2028-01-02T16:30:00Z",
    ])
      jobs.push([tz, at]);
  const w = async () => {
    while (jobs.length) {
      const [tz, at] = jobs.shift();
      const p = await (
        await b.newContext({ serviceWorkers: "block", timezoneId: tz, viewport: { width: 1280, height: 900 } })
      ).newPage();
      const er = [];
      p.on("pageerror", (e) => er.push(e.message));
      await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      await p.clock.install({ time: new Date(at) });
      const g = {};
      await p.goto("http://localhost:8813/index.html");
      await p.clock.runFor(1500);
      g.h = await p.evaluate(() => {
        const q = (s) => (document.querySelector(s) || {}).textContent;
        return [
          q("#calYear") && document.getElementById("calYear").value + "/" + document.getElementById("calMonth").value,
          (document.querySelector(".cal-day.today") || { firstChild: {} }).firstChild.textContent,
          [...document.querySelectorAll("#clockTime,#clock,.clock-time,#clockDate,.clock-date")]
            .map((x) => x.textContent.replace(/\s+/g, ""))
            .join(" "),
          q("#hcLabel"),
          q("#hcName"),
          q("#hcDays"),
          q("#hcRange"),
        ].join(" | ");
      });
      await p.goto("http://localhost:8813/widget.html");
      await p.clock.runFor(1500);
      g.w = await p.evaluate(
        () =>
          document.getElementById("calTitle").textContent +
          " " +
          (document.querySelector("#calDays .today") || {}).textContent +
          " " +
          document.body.innerText.replace(/\s+/g, " ").slice(0, 62),
      );
      await p.goto("http://localhost:8813/tools/workday-calculator/index.html");
      g.d = await p.evaluate(() => document.getElementById("today").textContent);
      o.push([at, tz, g.h, g.w, g.d, er.join("|")].join("\n   "));
      await p.context().close();
    }
  };
  await Promise.all([w(), w(), w()]);
  console.log(o.sort().join("\n"));
  await b.close();
})();
