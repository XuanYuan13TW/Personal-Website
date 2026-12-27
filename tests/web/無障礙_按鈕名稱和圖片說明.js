// 沒有名字的按鈕、輸入框，點得到但鍵盤到不了的東西，圖片沒有 alt
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const cp = require("child_process");
(async () => {
  const b = await chromium.launch();
  const pages = cp
    .execSync("cd " + SITE_DIR + " && ls *.html; find tools -name index.html")
    .toString()
    .trim()
    .split("\n");
  const out = {};
  async function w() {
    while (pages.length) {
      const u = pages.shift();
      const p = await (
        await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } })
      ).newPage();
      await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      await p.addInitScript(() => {
        const o = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (t) {
          if (t === "click" && this.nodeType === 1) this.__c = 1;
          return o.apply(this, arguments);
        };
        window.ZZ13App = undefined;
      });
      await p.goto("http://localhost:8813/" + encodeURI(u));
      await p.waitForTimeout(300);
      out[u] = await p.evaluate(() => {
        const r = [];
        const vis = (e) => e.getClientRects().length > 0;
        const d = (e) =>
          e.tagName.toLowerCase() +
          (e.id ? "#" + e.id : "") +
          (e.className && e.className.split ? "." + e.className.split(" ")[0] : "");
        for (const e of document.querySelectorAll("button,a[href],input,select,textarea")) {
          if (e.type === "hidden") continue;
          const lab = e.labels && e.labels.length ? [...e.labels].map((l) => l.textContent).join("") : "";
          const n = (
            e.getAttribute("aria-label") ||
            e.title ||
            lab ||
            (/INPUT|SELECT|TEXTAREA/.test(e.tagName)
              ? e.placeholder || (/button|submit/.test(e.type) ? e.value : "")
              : e.textContent + [...e.querySelectorAll("img")].map((i) => i.alt).join("")) ||
            ""
          ).trim();
          if (!n) r.push("沒名字 " + d(e));
        }
        for (const e of document.querySelectorAll("body *")) {
          if (
            (e.__c || e.onclick) &&
            !e.closest("button,a[href],input,select,textarea,label,summary") &&
            e.tabIndex < 0 &&
            vis(e) &&
            !e.querySelector("button,a[href],input")
          )
            r.push("鍵盤到不了 " + d(e));
        }
        for (const e of document.querySelectorAll("img:not([alt])")) r.push("沒 alt " + d(e));
        if (!document.documentElement.lang) r.push("沒 lang");
        if (!document.title) r.push("沒 title");
        const c = {};
        r.forEach((x) => (c[x] = (c[x] || 0) + 1));
        return Object.entries(c).map(([k, v]) => k + (v > 1 ? "×" + v : ""));
      });
      await p.context().close();
    }
  }
  await Promise.all([w(), w(), w()]);
  await b.close();
  for (const k in out) if (out[k].length) console.log(k + "： " + out[k].slice(0, 14).join("，"));
})();
