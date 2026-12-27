const { SITE_DIR, TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs"),
  path = require("path");
(async () => {
  const root = SITE_DIR;
  const pages = [];
  const walk = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const f = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!/node_modules|\.git|android|desktop-app-src|feedback-apps|downloads/.test(e.name)) walk(f);
      } else if (/\.html$/.test(e.name)) pages.push(path.relative(root, f));
    });
  walk(root);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const info = {};
  const q = pages.slice();
  await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await Promise.all(
    [1, 2, 3, 4].map(async () => {
      const p = await c.newPage();
      while (q.length) {
        const f = q.shift();
        await p
          .goto("http://localhost:8813/" + encodeURI(f), { waitUntil: "load", timeout: 20000 })
          .catch((e) => console.log("GOTO", f, e.message));
        await p.waitForTimeout(500);
        info[f] = await p.evaluate(() => ({
          t: document.title,
          h1: [...document.querySelectorAll("h1")].map((x) => x.textContent.trim()),
          desc: (document.querySelector("meta[name=description]") || {}).content,
          ids: [...document.querySelectorAll("[id]")].map((x) => x.id),
          links: [...document.querySelectorAll("a[href]")].map((a) => [
            a.textContent.trim().replace(/\s+/g, " ").slice(0, 40),
            a.href,
            a.target,
            a.rel,
          ]),
          imgs: [...document.images]
            .filter((i) => i.naturalWidth)
            .map((i) => [
              i.currentSrc.slice(0, 120),
              i.naturalWidth,
              i.naturalHeight,
              Math.round(i.clientWidth),
              Math.round(i.clientHeight),
              getComputedStyle(i).objectFit,
            ]),
          bad: [...document.images]
            .filter(
              (i) => i.complete && !i.naturalWidth && i.getAttribute("src") && !/^https?:\/\/(?!localhost)/.test(i.src),
            )
            .map((i) => i.src),
        }));
      }
    }),
  );
  fs.writeFileSync(TMP + "/links.json", JSON.stringify(info));
  const ti = {};
  for (const [f, i] of Object.entries(info)) {
    (ti[i.t] = ti[i.t] || []).push(f);
    if (i.h1.length !== 1) console.log("H1", f, i.h1);
    if (!i.desc) console.log("NODESC", f);
    if (i.bad.length) console.log("IMGBAD", f, i.bad);
    const dup = i.ids.filter((x, k) => i.ids.indexOf(x) !== k);
    if (dup.length) console.log("DUPID", f, [...new Set(dup)]);
    for (const [t, h, tg, rel] of i.links) {
      const u = new URL(h);
      if (u.host === "localhost:8813") {
        let r = decodeURIComponent(u.pathname.slice(1));
        if (!r || r.endsWith("/")) r += "index.html";
        if (!/\.\w+$/.test(r) && fs.existsSync(r + "/index.html")) r += "/index.html";
        if (!fs.existsSync(r)) {
          console.log("DEAD", f, t, r);
          continue;
        }
        if (u.hash.length > 1 && info[r] && !info[r].ids.includes(decodeURIComponent(u.hash.slice(1))))
          console.log("NOANCHOR", f, t, r + u.hash);
      } else if (tg !== "_blank" && /^http/.test(h)) console.log("SAMETAB", f, t, h.slice(0, 80));
    }
    for (const [s, nw, nh, w, h, fit] of i.imgs) {
      if (w > 40 && h > 10 && fit !== "cover" && fit !== "contain" && Math.abs(nw / nh - w / h) / (nw / nh) > 0.03)
        console.log("STRETCH", f, s, nw, nh, w, h);
    }
  }
  for (const t in ti) if (ti[t].length > 1) console.log("SAMETITLE", t, ti[t]);
  console.log(Object.keys(info).length);
  await b.close();
})();
