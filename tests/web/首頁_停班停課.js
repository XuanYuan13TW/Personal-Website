// 天氣區的停班停課：沒公告、選的縣市有公告、只有別的縣市有、過期、抓不到檔案
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const B = "http://localhost:8813/" + (process.env.PAGE || "index.html");
const ok = (n, v, w) => console.log(v ? "OK" : "不對", n, v ? "" : w || "");
const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(Date.now() + n * 864e5);
const it = (county, d, area) => ({ county, area: area || county, day: day(d), text: "停止上班、停止上課" });
const CASES = {
  沒公告: [[], "臺北市沒有公告", false],
  有公告: [[it("臺北市", 0), it("臺北市", 1), it("宜蘭縣", 1), it("花蓮縣", 1)], "今天明天停班停課", true],
  部分鄉鎮: [[it("臺北市", 1, "臺北市北投區、士林區")], "明天停班停課（北投區、士林區）", true],
  別的縣市: [[it("宜蘭縣", 0)], "另有 1 縣市", false],
  沒寫哪天: [[{ county: "臺北市", area: "臺北市", day: "", until: day(0), text: "停止上班、停止上課" }], "停班停課 停班停課", true],
  太久沒更新: [[], "資料太久沒更新", false],
  過期: [[it("臺北市", -1)], "臺北市沒有公告", false],
};
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    Object.entries(CASES).map(async ([n, [items, want, on]]) => {
      for (const [st, w, h, wall] of [["pixel", 1366, 768, 0], ["normal", 390, 844, 0], ["normal", 360, 740, 0], ["pixel", 1366, 768, 1], ["normal", 1920, 1080, 1]]) {
        const c = await b.newContext({ serviceWorkers: "block", viewport: { width: w, height: h } });
        await c.addInitScript(([s, k]) => { localStorage.zzStyle = s; if (k) window.__zzWallpaper = true; }, [st, wall]);
        await c.route("**/data/dayoff*.json*", (r) => r.fulfill({ json: { updated: new Date(Date.now() - (n === "太久沒更新" ? 7 : 0) * 36e5).toISOString(), items } }));
        const p = await c.newPage();
        p.on("pageerror", (e) => ok(n + " 錯誤 " + e.message, false));
        await p.goto(B);
        await p.waitForSelector("#wxOff:not([hidden])", { timeout: 8000 });
        await p.waitForFunction(() => document.getElementById("wxCounty").value);
        await p.waitForTimeout(600);
        const r = await p.evaluate(() => {
          const e = document.getElementById("wxOff"), q = e.getBoundingClientRect(), k = document.getElementById("weather").getBoundingClientRect();
          return { t: [...document.querySelectorAll("#wxOffLine > *")].map((x) => x.textContent).join(" "), one: Math.round(document.getElementById("wxOffLine").offsetHeight / 24) === 1 && k.width > 0, seen: [...document.querySelectorAll("#wxOffLine > *")].map((x) => x.offsetTop - document.getElementById("wxOffLine").offsetTop < 5 ? 1 : 0).join(""), cut: (() => { const s = document.querySelector("#wxOffLine span"); return s.scrollWidth > s.clientWidth; })(), on: e.classList.contains("on"), fit: q.left >= k.left && q.right <= k.right && e.scrollWidth <= e.clientWidth + 1, link: !!e.querySelector("small").offsetHeight, wide: document.scrollingElement.scrollWidth - innerWidth, b: k.bottom };
        });
        const tag = `${n} ${st} ${w}${wall ? " 桌布" : ""}`;
        ok(tag, r.t.replace(/\s+/g, " ").includes(want) && r.on === on && r.fit && r.one && r.seen.startsWith("11") && (!r.cut || n === "部分鄉鎮") && (n !== "沒公告" || r.seen === "111") && r.link === !wall && r.wide <= 0 && (!wall || r.b <= h), JSON.stringify(r));
        if (n === "有公告" || n === "沒公告") await (wall ? p : p.locator("#weather")).screenshot({ path: `${TMP}/off-${n}-${st}-${w}-${wall}.png` });
        await c.close();
      }
    }),
  );
  const p = await b.newPage();
  await p.route("**/data/dayoff*.json*", (r) => r.fulfill({ status: 404 }));
  await p.goto(B);
  await p.waitForTimeout(1500);
  ok("抓不到檔案就不顯示", !(await p.isVisible("#wxOff")) && (await p.textContent("#wxTemp")) !== "--");
  await b.close();
})();
