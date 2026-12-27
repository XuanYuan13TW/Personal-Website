// 每個工具頁亂按、亂填，看有沒有錯誤。種子固定，可重現
const { SITE_DIR } = require("./lib/paths");
const { chromium } = require("playwright");
const cp = require("child_process");
const root = SITE_DIR;
const seed = +process.argv[2] || 1,
  modes = (process.argv[3] || "web,app,exe").split(",");
const pages = cp
  .execSync(
    `cd '${root}' && find tools index.html widget.html feedback.html toolkit.html game-guides.html videos.html recommend-software.html -name '*.html'`,
  )
  .toString()
  .trim()
  .split("\n");
const mock = (m) => {
  window.__err = [];
  window.open = () => null;
  const ok = (v) => () => Promise.resolve(v);
  if (m === "app") {
    let al = { alarms: [], vol: 80, sounds: [] };
    const base = {
      getAlarms: () => JSON.stringify(al),
      setAlarms: (j) => {
        Object.assign(al, JSON.parse(j));
        return JSON.stringify(al);
      },
      alarmPermission: () => "",
      netUsage: () => '{"ok":true,"list":[]}',
      fileBegin: () => "1",
      fileChunk: () => true,
      fileEnd: () => "下載/x",
      saveImage: () => true,
      saveText: () => "下載/x",
      setWallpaper: () => true,
      driveOn: () => false,
    };
    window.ZZ13App = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => "") });
  }
  if (m === "exe") {
    Object.assign(window, {
      openExternal: ok(),
      openWidget: ok(),
      zzWallState: ok(false),
      zzWallToggle: ok(true),
      zzNetElevate: ok(true),
      zzCheckUpdate: ok(),
      widgetBusy: ok(),
      widgetClose: ok(),
      widgetDrag: ok(),
      widgetTopmost: ok(),
      widgetFold: ok(),
      widgetAlert: ok(),
      widgetGetSettings: ok({ opacity: 90, locked: false, topmost: true, auto: false }),
      widgetSetOpacity: ok(),
      widgetSetLocked: ok(),
      widgetGetAutoStart: ok(false),
      widgetSetAutoStart: ok(),
      zzNetProcs: ok({
        procs: [{ name: "a.exe", conns: 3, udp: 1, remotes: 2, hosts: 2, rx: 100, tx: 50 }],
        src: "etw",
        helper: true,
      }),
    });
  }
};
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  for (const p of pages) for (const m of modes) jobs.push([p, m]);
  const seen = new Map();
  async function w() {
    while (jobs.length) {
      const [p, m] = jobs.shift();
      const c = await b.newContext({
        viewport: m === "app" ? { width: 390, height: 844 } : { width: 1200, height: 900 },
        hasTouch: m === "app",
        serviceWorkers: "block",
        acceptDownloads: true,
        permissions: ["clipboard-read", "clipboard-write"],
        reducedMotion: "reduce",
      });
      await c.addInitScript(mock, m);
      const g = await c.newPage();
      const url = "http://localhost:8813/" + encodeURI(p);
      const add = (t) => {
        const k = p + " [" + m + "] " + t;
        seen.set(k, (seen.get(k) || 0) + 1);
      };
      g.on("pageerror", (x) =>
        add(
          (x.stack || x.message || String(x))
            .split("\n")
            .slice(0, 2)
            .join(" ")
            .replace(/http:\/\/localhost:8813/g, "")
            .slice(0, 220),
        ),
      );
      g.on("dialog", (d) => {
        add("DIALOG " + d.type() + " " + d.message().slice(0, 50));
        d.dismiss();
      });
      await g.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      await g.goto(url).catch(() => {});
      await g.waitForTimeout(300);
      const end = Date.now() + 2600;
      let n = 0;
      while (Date.now() < end) {
        if (!g.url().startsWith(url.split("#")[0])) await g.goto(url).catch(() => {});
        n++;
        await g
          .evaluate(
            async ([seed, n]) => {
              let s = seed * 7919 + n * 104729 + 1;
              const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
              const vis = (e) => {
                const q = e.getBoundingClientRect();
                return q.width && q.height && getComputedStyle(e).visibility !== "hidden";
              };
              for (let i = 0; i < 25; i++) {
                const L = [
                  ...document.querySelectorAll(
                    "button,input,select,textarea,[onclick],[contenteditable],.card,label,canvas,summary,[role=button]",
                  ),
                ].filter((e) => vis(e) && !e.disabled && e.type !== "file");
                if (!L.length) return;
                const e = L[Math.floor(rnd() * L.length)];
                if (e.closest("a[href]") || e.closest(".zz-theme")) continue;
                if (/^(INPUT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio|button|submit/.test(e.type)) {
                  const V = {
                    number: ["", "0", "-5", "3", "1e9", "2.5"],
                    date: ["", "2026-12-25", "2027-01-01", "1900-01-01", "2028-02-29"],
                    time: ["", "00:00", "23:59"],
                    color: ["#ff0000", "#000000"],
                    range: ["0", "50", "100"],
                  }[e.type] || ["", " ", "測試", "<b>x</b>", "A,B;C\\", "😀".repeat(20), "1/0", "第一行\n第二行"];
                  e.value = V[Math.floor(rnd() * V.length)];
                  e.dispatchEvent(new Event("input", { bubbles: true }));
                  e.dispatchEvent(new Event("change", { bubbles: true }));
                  if (rnd() < 0.3)
                    e.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
                } else if (e.tagName === "SELECT") {
                  if (e.options.length) {
                    e.selectedIndex = Math.floor(rnd() * e.options.length);
                    e.dispatchEvent(new Event("change", { bubbles: true }));
                  }
                } else e.click();
                if (i % 6 === 0) await new Promise((r) => setTimeout(r, 12));
              }
            },
            [seed, n],
          )
          .catch(() => {});
      }
      const bad = await g
        .evaluate(() => {
          const t = document.body.innerText;
          return (t.match(/.{0,15}(NaN|undefined|\[object Object\]|Infinity|Invalid Date).{0,15}/g) || []).slice(0, 3);
        })
        .catch(() => []);
      if (bad.length) add("畫面出現 " + JSON.stringify(bad));
      await c.close();
    }
  }
  await Promise.all([w(), w(), w(), w()]);
  await b.close();
  for (const [k, v] of seen) console.log(k, "×" + v);
  console.log("done", seed);
})();
