// 找 main、卡片裡面 position:fixed 的元素（視窗會不會被困在 isolate 裡），以及背景圖蓋在文字上的情況
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await c.addInitScript(() => localStorage.setItem("zzStyle", "normal"));
  const L = require("child_process")
    .execSync("cd " + SITE_DIR + " && git ls-files '*.html'")
    .toString()
    .trim()
    .split("\n")
    .map((s) => (s.startsWith('"') ? JSON.parse(s) : s))
    .filter((x) => !/android-app-src|desktop-app-src/.test(x));
  await Promise.all(
    [0, 1, 2, 3].map(async (k) => {
      for (let i = k; i < L.length; i += 4) {
        const p = await c.newPage();
        try {
          await p.goto("http://localhost:8813/" + encodeURI(L[i]), { waitUntil: "domcontentloaded" });
          await p.waitForTimeout(400);
          const r = await p.evaluate(() => {
            const o = [];
            const iso = [
              ...document.querySelectorAll(
                ".live-clock,.stopwatch,.countdown,.weather,.mini-cal,.holiday-countdown,.hero-content,.tool-card,body>main",
              ),
            ];
            for (const m of iso)
              for (const e of m.querySelectorAll("*"))
                if (getComputedStyle(e).position === "fixed")
                  o.push("FIXED in " + (m.className || m.tagName) + ": " + e.tagName + "." + e.className + "#" + e.id);
            const clip = [
              ...document.querySelectorAll(".video-card,.cfg-box,.wp-box,.fb-form,.zz-ask>div,.sheet .box"),
            ];
            for (const m of clip)
              for (const e of m.querySelectorAll("*"))
                if (["fixed", "absolute"].includes(getComputedStyle(e).position))
                  o.push("ABS in clip " + m.className + ": " + e.tagName + "." + e.className);
            const seen = new Set();
            for (const m of iso) {
              const z = [];
              for (let e = m; e && e !== document.documentElement; e = e.parentElement) {
                const s = getComputedStyle(e);
                if (s.zIndex !== "auto") z.push((e.className || e.tagName) + ":" + s.zIndex);
              }
              const k = "Z " + (m.className || m.tagName) + " " + z.join(" < ");
              if (!seen.has(k)) {
                seen.add(k);
                o.push(k);
              }
            }
            return o;
          });
          if (r.length) console.log(L[i], [...new Set(r)].join(" | "));
        } catch (e) {
          console.log(L[i], e.message.slice(0, 80));
        }
        await p.close();
      }
    }),
  );
  await b.close();
})();
