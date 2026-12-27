// 存檔資料壞掉、儲存空間滿、完全不能存、斷線：頁面不能當掉
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const cp = require("child_process");
const root = SITE_DIR;
const pages = cp
  .execSync(
    `cd '${root}' && find . -name '*.html' -not -path './.git/*' -not -path './android-app-src/*' -not -path './feedback-apps-script/*'`,
  )
  .toString()
  .trim()
  .split("\n")
  .map((s) => s.slice(2))
  .filter((p) => /^(index|widget|toolkit|feedback)\.html|^tools\//.test(p));
const keys = [
  ...new Set(
    cp
      .execSync(
        `cd '${root}' && grep -rhoE "[\\"'](zz[A-Z][A-Za-z]+|wxCounty|wxTown|bill-[a-z0-9-]+|fx-twd|solidWp[A-Za-z]*|bill-splitter-v1|[a-z]+-v[0-9])[\\"']" --include=*.html --include=*.js . | tr -d "\\"'"`,
      )
      .toString()
      .trim()
      .split("\n"),
  ),
];
const vals = {
  null: "null",
  空物件: "{}",
  空陣列: "[]",
  數字: "123",
  字串: '"abc"',
  半截: '{"a":[',
  裡面是null:
    '{"notes":[null],"alarms":[null],"people":null,"expenses":[null],"cars":[null],"rec":[null],"periods":[null],"days":null,"show":null,"2026-12-25":null}',
  陣列null: "[null,null]",
};
const mode = process.argv[2];
const app = `window.ZZ13App={getAlarms:()=>'{"alarms":[],"vol":80}',setAlarms:j=>j,stopRing(){},previewRing(){},setPeriodRemind(){},setTheme(){},saveNotes(){},setCalNotes(){},setWeatherPlace(){}};`;
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  if (mode === "fuzz") for (const p of pages) for (const v in vals) jobs.push([p, v]);
  else for (const p of pages) for (const v of ["滿", "禁止", "斷線", "斷線App"]) jobs.push([p, v]);
  console.log("keys", keys.join(" "), "jobs", jobs.length);
  async function w() {
    while (jobs.length) {
      const [p, v] = jobs.shift();
      const c = await b.newContext({
        viewport: { width: 1200, height: 900 },
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      const e = [];
      if (/period|alarm/.test(p) || v === "斷線App") await c.addInitScript(app);
      if (mode === "fuzz")
        await c.addInitScript(
          ([ks, x]) => {
            if (top === window && !sessionStorage.fz) {
              sessionStorage.fz = 1;
              ks.forEach((k) => localStorage.setItem(k, x));
            }
          },
          [keys, vals[v]],
        );
      if (v === "滿")
        await c.addInitScript(() => {
          Storage.prototype.setItem = function () {
            throw new DOMException("full", "QuotaExceededError");
          };
        });
      if (v === "禁止")
        await c.addInitScript(() => {
          Object.defineProperty(window, "localStorage", {
            get() {
              throw new DOMException("denied", "SecurityError");
            },
          });
        });
      const g = await c.newPage();
      g.on("pageerror", (x) =>
        e.push(
          (x.stack || x.message)
            .split("\n")
            .slice(0, 2)
            .join(" ")
            .replace(/http:\/\/localhost:8813/g, "")
            .slice(0, 200),
        ),
      );
      await g.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      if (/斷線/.test(v)) await g.route(/data\/.*\.json/, (r) => r.abort());
      await g.goto("http://localhost:8813/" + encodeURI(p)).catch((x) => e.push("LOAD " + x.message));
      await g.waitForTimeout(400);
      if (e.length) console.log(p + " [" + v + "] " + [...new Set(e)].join(" || "));
      await c.close();
    }
  }
  await Promise.all([w(), w(), w()]);
  await b.close();
  console.log("done");
})();
