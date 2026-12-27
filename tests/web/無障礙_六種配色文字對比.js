// 每頁 × 6 配色：量文字和背景的對比，低於 3 的列出來
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const fs = require("fs"),
  cp = require("child_process");
const root = SITE_DIR;
const pages = cp
  .execSync(
    `cd '${root}' && find . -name '*.html' -not -path './.git/*' -not -path './android-app-src/*' -not -path './feedback-apps-script/*'`,
  )
  .toString()
  .trim()
  .split("\n")
  .map((s) => s.slice(2));
// 只跑一部分：node 這支 第幾份 共幾份 配色,配色
const part = +process.argv[2] || 0,
  of = +process.argv[3] || 1;
const themes = (process.argv[4] || "bluegold,whitegold,blackgold,pinkblack,greenwhite,blackred").split(",");
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  pages.filter((_, i) => i % of === part).forEach((p) => themes.forEach((t) => jobs.push([p, t])));
  const res = {};
  async function w() {
    while (jobs.length) {
      const [p, t] = jobs.shift();
      const c = await b.newContext({
        viewport: { width: 1280, height: 900 },
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      await c.addInitScript((t) => {
        localStorage.setItem("zzTheme", t);
      }, t);
      const g = await c.newPage();
      await g.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      const e = [];
      g.on("pageerror", (x) => e.push(x.message));
      await g.goto("http://localhost:8813/" + encodeURI(p)).catch(() => {});
      await g.waitForTimeout(700);
      await g.evaluate(() => {
        document.getAnimations().forEach((a) => {
          try {
            a.finish();
          } catch (e) {}
        });
      });
      await g.waitForTimeout(900);
      await g.evaluate(() => {
        document.getAnimations().forEach((a) => {
          try {
            a.finish();
          } catch (e) {}
        });
      });
      const r = await g
        .evaluate(() => {
          const P = (s) => {
            const m = s.match(/rgba?\(([^)]+)\)/);
            if (!m) return [0, 0, 0, 0];
            const a = m[1].split(/[ ,/]+/).map(Number);
            return [a[0], a[1], a[2], a[3] === undefined ? 1 : a[3]];
          };
          const L = (c) => {
            const f = c.slice(0, 3).map((v) => {
              v /= 255;
              return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
          };
          const mix = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
          const out = {};
          for (const el of document.body.querySelectorAll("*")) {
            const tx = [...el.childNodes]
              .filter((n) => n.nodeType === 3)
              .map((n) => n.data.trim())
              .join("");
            if (!tx || !/[\u4e00-\u9fffA-Za-z0-9]/.test(tx)) continue;
            if (el.closest("button:disabled,input:disabled,script,style,noscript,option,svg,canvas")) continue;
            const s = getComputedStyle(el),
              q = el.getBoundingClientRect();
            if (!q.width || !q.height || s.visibility === "hidden" || +s.opacity < 0.3) continue;
            if (q.width <= 2) continue;
            let bg = [],
              img = false,
              op = 1,
              hid = false;
            for (let a = el; a; a = a.parentElement) {
              const z = getComputedStyle(a);
              op *= +z.opacity;
              if (document.documentElement.dataset.style === "normal") {
                const H = a.matches(".live-clock, .stopwatch, .countdown, .weather, .mini-cal, .holiday-countdown");
                if (H || a.matches(".hero-content, .tool-card, body > main:not(.wrap)")) {
                  bg.push(P(getComputedStyle(a, H ? "::before" : "::after").backgroundColor));
                  continue;
                }
                if (
                  a.matches(
                    ".video-card, .cfg-box, .wp-box, .fb-form, .zz-ask > div, .sheet .box, .wrap .panel, .sidebar, .cal-day.today, .wx-week .today, .wx-hours .now, .nav-links a.active",
                  )
                ) {
                  const k = P(z.backgroundColor);
                  if (k[3]) bg.push(k);
                  if (k[3] === 1) break;
                  continue;
                }
              }
              if (z.backgroundImage !== "none" && /url|gradient/.test(z.backgroundImage)) {
                if (/url/.test(z.backgroundImage)) img = true;
                const cs = z.backgroundImage.match(/rgba?\([^)]+\)/g);
                if (cs && a !== document.documentElement && a !== document.body) {
                  const best = cs.map(P).sort((x, y) => y[3] - x[3])[0];
                  if (best[3] > 0.5) {
                    bg.push(best);
                    if (best[3] === 1) break;
                  }
                }
              }
              const k = P(z.backgroundColor);
              if (k[3]) {
                bg.push(k);
                if (k[3] === 1) break;
              }
            }
            if (img || op < 0.3) continue;
            let base = [255, 255, 255, 1];
            const root = P(getComputedStyle(document.documentElement).backgroundColor),
              bd = P(getComputedStyle(document.body).backgroundColor);
            if (root[3]) base = root;
            else if (bd[3]) base = bd;
            for (const k of bg.reverse()) base = mix(k, base);
            const col = P(s.webkitTextFillColor || s.color);
            col[3] *= op;
            const fg = mix(col, base);
            const l1 = L(fg),
              l2 = L(base),
              cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            if (cr < 3.6 && !el.matches(".nav-links a.active, .nav-parent")) {
              const id =
                el.tagName.toLowerCase() +
                (el.id ? "#" + el.id : "") +
                (el.className && typeof el.className === "string"
                  ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".")
                  : "");
              const k = id;
              if (!out[k])
                out[k] = [
                  cr.toFixed(2),
                  tx.slice(0, 14),
                  "字" + fg.slice(0, 3).map(Math.round),
                  "底" + base.slice(0, 3).map(Math.round),
                ].join(" ");
            }
          }
          return out;
        })
        .catch((x) => ({ ERR: x.message }));
      for (const k in r) ((res[p] = res[p] || {})[k] = res[p][k] || []).push(t + ":" + r[k]);
      if (e.length) console.log("PAGEERR", p, t, e.join("|"));
      await c.close();
    }
  }
  await Promise.all([w(), w()]);
  await b.close();
  for (const p in res) {
    console.log("== " + p);
    for (const k in res[p]) console.log("  " + k + " → " + res[p][k].join(" ; "));
  }
})();
