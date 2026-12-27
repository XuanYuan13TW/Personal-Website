// 記憶體：開著、反覆操作後有沒有一直長。CPU：靜置時一秒用多少毫秒
const { chromium } = require("playwright");
const base = "http://localhost:8813/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
(async () => {
  const b = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  const T = async (name, url, init, act, secs = 24) => {
    const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
    const p = await c.newPage();
    const er = [];
    p.on("pageerror", (e) => er.push(e.message));
    if (init) await p.addInitScript(init);
    await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    await p.goto(base + url);
    const s = await c.newCDPSession(p);
    await s.send("Performance.enable");
    const m = async () => {
      await s.send("HeapProfiler.collectGarbage");
      await s.send("HeapProfiler.collectGarbage");
      const x = Object.fromEntries((await s.send("Performance.getMetrics")).metrics.map((q) => [q.name, q.value]));
      return x;
    };
    await sleep(3500);
    if (act) await act(p, 0);
    const a = await m();
    const t0 = Date.now();
    if (act) {
      for (let i = 1; i <= 3; i++) await act(p, i);
    } else await sleep(secs * 1000);
    const z = await m();
    const dt = (Date.now() - t0) / 1000;
    R.push(
      `${name}：記憶體 ${(a.JSHeapUsedSize / 1e6).toFixed(1)} → ${(z.JSHeapUsedSize / 1e6).toFixed(1)} MB，節點 ${a.Nodes} → ${z.Nodes}，監聽 ${a.JSEventListeners} → ${z.JSEventListeners}` +
        (act ? "" : `，CPU 每秒 ${(((z.TaskDuration - a.TaskDuration) / dt) * 1000).toFixed(0)} ms`) +
        (er.length ? " 錯誤 " + er[0] : ""),
    );
    await c.close();
  };
  const exe = () => {
    const ok = (v) => () => Promise.resolve(v);
    let k = 0;
    window.zzCheckUpdate = ok();
    window.openWidget = ok();
    window.zzWallState = ok(false);
    window.zzWallToggle = ok(true);
    window.zzNetElevate = ok(true);
    window.zzNetProcs = () => {
      k++;
      return Promise.resolve({
        procs: Array.from({ length: 30 }, (_, i) => ({
          name: "p" + i + ".exe",
          pids: 1,
          conns: 3,
          udp: 1,
          remote: 2,
          rx: 1000 * i + k,
          tx: 500 * i,
          localRx: 0,
          localTx: 0,
        })),
        stats: true,
        engine: "etw",
        helper: true,
        noLoop: true,
        local: true,
        nicRx: 5e4,
        nicTx: 3e4,
        elapsed: 2,
      });
    };
  };
  await Promise.all([
    T("首頁 基本", "index.html"),
    T("首頁 霆霓一瞬", "index.html", () => (localStorage.zzAnim = "tingni")),
    T("首頁 時海無涯", "index.html", () => (localStorage.zzAnim = "shihai")),
    T("桌布", "index.html", () => {
      window.__zzWallpaper = true;
    }),
  ]);
  await Promise.all([
    T("桌面精靈", "widget.html"),
    T("網路檢測（電腦版即時流量）", "tools/net-check/index.html", exe),
    T("首頁月曆翻 120 次、點 120 天", "index.html", null, (p) =>
      p.evaluate(async () => {
        for (let i = 0; i < 40; i++) {
          document.getElementById(i % 2 ? "calNext" : "calPrev").click();
          const d = document.querySelectorAll(".cal-day");
          d[i % 28].click();
          if (i % 10 === 0) await new Promise((r) => setTimeout(r, 30));
        }
      }),
    ),
    T("筆記打字 150 次＋開關 30 次", "tools/quick-notes/index.html#new", null, (p) =>
      p.evaluate(async () => {
        const t = document.getElementById("text");
        for (let i = 0; i < 50; i++) {
          t.value = "字".repeat(i);
          t.dispatchEvent(new Event("input", { bubbles: true }));
          if (i % 10 === 0) await new Promise((r) => setTimeout(r, 20));
        }
        const id = JSON.parse(localStorage.zzNotes).notes[0].id;
        for (let i = 0; i < 10; i++) {
          location.hash = "#list";
          await new Promise((r) => setTimeout(r, 15));
          location.hash = "#n=" + id;
          await new Promise((r) => setTimeout(r, 15));
        }
      }),
    ),
  ]);
  await Promise.all([
    T("QR 重畫 150 次", "tools/qr-code/index.html", null, (p) =>
      p.evaluate(async () => {
        for (let i = 0; i < 50; i++) {
          document.getElementById("f-url").value = "https://example.com/" + i;
          updateQR();
          await new Promise((r) => setTimeout(r, 12));
        }
      }),
    ),
    T("轉盤 靜置", "tools/lucky-wheel/index.html", null, null, 8),
    T("加油頁 靜置", "tools/fuel/index.html", null, null, 8),
    T("文章頁 靜置", "poems.html", null, null, 8),
    T("工具包 靜置", "toolkit.html", null, null, 8),
  ]);
  await b.close();
  console.log(R.join("\n"));
})();
