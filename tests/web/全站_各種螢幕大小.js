const { SITE_DIR, TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs"),
  path = require("path");
const root = SITE_DIR;
const pages = require("child_process")
  .execSync(
    `cd '${root}' && find . -name '*.html' -not -path './.git/*' -not -path './android-app-src/*' -not -path './feedback-apps-script/*'`,
  )
  .toString()
  .trim()
  .split("\n")
  .map((s) => s.slice(2));
const modes = [
  ["tab", { width: 768, height: 1024, m: 1 }],
  ["tabL", { width: 1024, height: 768, m: 1 }],
  ["land", { width: 844, height: 390, m: 1 }],
  ["wide", { width: 2560, height: 1080 }],
  ["big", { width: 390, height: 844, m: 1, fs: 1 }],
];
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  for (const p of pages) for (const m of modes) jobs.push([p, m]);
  const out = [];
  async function w() {
    while (jobs.length) {
      const [p, [n, v]] = jobs.shift();
      const c = await b.newContext({
        viewport: { width: v.width, height: v.height },
        isMobile: !!v.m,
        hasTouch: !!v.m,
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      const g = await c.newPage();
      const e = [];
      g.on("pageerror", (x) => e.push("PAGEERR " + x.message.slice(0, 200)));
      g.on("console", (x) => {
        if (x.type() === "error" && !/net::ERR|Failed to load/.test(x.text()))
          e.push("CONSOLE " + x.text().slice(0, 200));
      });
      g.on("response", (r) => {
        if (r.status() >= 400 && r.url().includes("localhost")) e.push("HTTP" + r.status() + " " + decodeURI(r.url()));
      });
      try {
        await g.goto("http://localhost:8813/" + encodeURI(p), { waitUntil: "load", timeout: 20000 });
      } catch (x) {
        e.push("LOAD " + x.message.slice(0, 100));
      }
      if (v.fs) await g.addStyleTag({ content: "html{font-size:130%}" }).catch(() => {});
      await g.waitForTimeout(700);
      const r = await g
        .evaluate(() => {
          const W = document.documentElement.clientWidth,
            o = [];
          const sw = document.documentElement.scrollWidth;
          const clipped = (el) => {
            for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
              const s = getComputedStyle(a);
              if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true;
            }
            return false;
          };
          const over = [],
            cut = [];
          for (const el of document.body.querySelectorAll("*")) {
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden") continue;
            const q = el.getBoundingClientRect();
            if (!q.width || !q.height) continue;
            if (
              s.position !== "fixed" &&
              (q.right > W + 2 || q.left < -2) &&
              !clipped(el) &&
              !/CANVAS/.test(el.tagName) &&
              over.length < 5
            )
              over.push(
                el.tagName +
                  "." +
                  (el.id || String(el.className).slice(0, 40)) +
                  " " +
                  Math.round(q.left) +
                  "~" +
                  Math.round(q.right),
              );
            if (
              [...el.childNodes].some((t) => t.nodeType === 3 && t.data.trim()) &&
              /(hidden|clip)/.test(s.overflowX) &&
              s.textOverflow !== "ellipsis" &&
              el.scrollWidth > el.clientWidth + 2 &&
              cut.length < 5
            )
              cut.push(
                el.tagName +
                  "." +
                  (el.id || String(el.className).slice(0, 40)) +
                  ' "' +
                  el.textContent.trim().slice(0, 20) +
                  '" ' +
                  el.scrollWidth +
                  ">" +
                  el.clientWidth,
              );
          }
          const ids = {};
          document.querySelectorAll("[id]").forEach((x) => (ids[x.id] = (ids[x.id] || 0) + 1));
          const imgs = [...document.images]
            .filter((i) => i.complete && !i.naturalWidth && i.src && i.src.includes("localhost"))
            .map((i) => i.src);
          return {
            hs: sw > W + 1 ? sw + ">" + W : 0,
            over,
            cut,
            dup: Object.keys(ids).filter((k) => ids[k] > 1),
            imgs,
            links: [...document.querySelectorAll("a[href]")]
              .map((a) => a.href)
              .filter((h) => h.startsWith("http://localhost")),
            title: document.title,
          };
        })
        .catch((x) => ({ err: x.message }));
      out.push({ p, n, e: [...new Set(e)], ...r });
      await c.close();
    }
  }
  await Promise.all([w(), w(), w(), w()]);
  await b.close();
  fs.writeFileSync(TMP + "/全站_各種螢幕大小.json", JSON.stringify(out));
  const links = new Map();
  for (const r of out.sort((a, b) => a.p.localeCompare(b.p))) {
    (r.links || []).forEach((l) => links.set(l, r.p));
    const bad = [];
    if (r.e.length) bad.push(...r.e);
    if (r.err) bad.push(r.err);
    if (r.hs) bad.push("HSCROLL " + r.hs, ...r.over);
    if (r.cut?.length) bad.push("CUT " + r.cut.join(" | "));
    if (r.dup?.length) bad.push("DUPID " + r.dup);
    if (r.imgs?.length) bad.push("IMG " + r.imgs);
    if (bad.length) console.log(r.p, "[" + r.n + "]", bad.join("\n    "));
  }
  console.log("pages", pages.length, "links", links.size);
  for (const [l, p] of links) {
    const u = new URL(l);
    let f = path.join(root, decodeURIComponent(u.pathname));
    if (f.endsWith("/")) f += "index.html";
    if (!fs.existsSync(f)) console.log("BROKEN", l, "in", p);
    else if (u.hash.length > 1 && f.endsWith(".html")) {
      const h = decodeURIComponent(u.hash.slice(1));
      const t = fs.readFileSync(f, "utf8");
      if (!t.includes('id="' + h + '"') && !t.includes("id='" + h + "'") && !t.includes('name="' + h + '"'))
        console.log("NOANCHOR", l, "in", p);
    }
  }
})();
