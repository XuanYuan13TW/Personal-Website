const { SITE_DIR, TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const wk = [
    [11, 9],
    [13, 9],
    [19, 10],
    [-1, -3],
    [22, 17],
    [5, 2],
    [15, null],
  ];
  await Promise.all(
    [
      ["normal", 360, 780],
      ["pixel", 360, 780],
      ["pixel", 412, 900],
      ["normal", 1366, 768],
      ["pixel", 1920, 1080],
    ].map(async ([st, W, H]) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: W, height: H } });
      await c.addInitScript((s) => {
        localStorage.zzStyle = s;
      }, st);
      const p = await c.newPage();
      await p.route("**/data/weather.json*", async (r) => {
        const j = JSON.parse(require("fs").readFileSync(SITE_DIR + "/data/weather.json"));
        for (const c of Object.values(j.counties))
          for (const t of Object.values(c)) {
            if (!t.week) continue;
            t.week.forEach((w, i) => {
              if (wk[i]) {
                w[3] = wk[i][0];
                w[4] = wk[i][1];
              }
            });
          }
        r.fulfill({ json: j });
      });
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/index.html");
      await p.waitForTimeout(1500);
      const r = await p.evaluate(() => {
        const q = (s) =>
          new Set([...document.querySelectorAll("#wxWeek " + s)].map((e) => Math.round(e.getBoundingClientRect().top)))
            .size;
        const o = [...document.querySelectorAll("#wxWeek>div")].some((e) => e.scrollWidth > e.clientWidth + 1);
        return [document.querySelectorAll("#wxWeek>div").length, q(".hi"), q(".lo"), q(".p"), o];
      });
      console.log(JSON.stringify(r) === "[7,1,1,2,false]" ? "OK" : "不對", st, W, JSON.stringify(r));
      const e = await p.$("#wxWeek");
      await e.scrollIntoViewIfNeeded();
      await e.screenshot({ path: `${TMP}/wk-${st}${W}.png` });
    }),
  );
  await b.close();
})();
