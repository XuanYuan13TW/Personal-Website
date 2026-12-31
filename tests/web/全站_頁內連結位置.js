const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const info = JSON.parse(require("fs").readFileSync(TMP + "/links.json"));
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  for (const [f, i] of Object.entries(info)) {
    if (f === "index.html" || f === "swordofjustice-infographics.html") continue; // 一圖流的 # 是篩選標籤，由「攻略_一圖流標籤」檢查
    const hs = [
      ...new Set(
        i.links
          .map((l) => new URL(l[1]))
          .filter(
            (u) => u.host === "localhost:8813" && u.hash.length > 1 && decodeURIComponent(u.pathname.slice(1)) === f,
          )
          .map((u) => u.hash),
      ),
    ];
    if (hs.length)
      for (const [w, h] of [
        [1280, 850],
        [390, 844],
      ])
        jobs.push([f, hs, w, h]);
  }
  console.log(
    jobs.length / 2,
    "頁有頁內連結",
    jobs.filter((j) => j[2] === 390).reduce((a, j) => a + j[1].length, 0),
    "個",
  );
  await Promise.all(
    [1, 2, 3, 4].map(async () => {
      let j;
      while ((j = jobs.shift())) {
        const [f, hs, w, h] = j;
        const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
        await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
        const p = await c.newPage();
        await p.goto("http://localhost:8813/" + encodeURI(f));
        await p.waitForTimeout(400);
        for (const x of hs) {
          const r = await p.evaluate(async (x) => {
            const a = [...document.querySelectorAll("a[href]")].find(
              (a) => a.hash === x && a.pathname === location.pathname,
            );
            a.click();
            let y = -1;
            for (let i = 0; i < 40; i++) {
              await new Promise((r) => setTimeout(r, 60));
              if (scrollY === y && i > 4) break;
              y = scrollY;
            }
            const t = document.getElementById(decodeURIComponent(x.slice(1)));
            const b = t.getBoundingClientRect();
            const probe = document.elementFromPoint(
              Math.min(innerWidth - 5, Math.max(5, b.left + Math.min(b.width / 2, 60))),
              Math.max(1, b.top + 4),
            );
            const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 3;
            const cover =
              probe && !t.contains(probe) && !probe.contains(t) ? probe.tagName + "." + probe.className : "";
            return { top: Math.round(b.top), end, cover, vis: b.height > 0 };
          }, x);
          if (!r.vis || r.top < -2 || (r.top > h * 0.6 && !r.end) || r.cover)
            console.log(f, w, decodeURIComponent(x), JSON.stringify(r));
        }
        await c.close();
      }
    }),
  );
  await b.close();
})();
