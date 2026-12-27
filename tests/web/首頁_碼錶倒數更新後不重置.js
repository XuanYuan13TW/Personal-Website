// 更新、重新整理不會重置：瀏覽器重整、電腦版整個重開、桌布不跟著響
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  const U = "http://localhost:8813/index.html";
  const w = (p, ms) => p.waitForTimeout(ms);
  const s = (p) =>
    p.evaluate(() => {
      const q = (i) => document.getElementById(i);
      return {
        sw: q("swStart").textContent,
        n: q("swLaps").children.length,
        t: q("swTime").textContent,
        cd: q("cdStart").textContent,
        ct: q("cdTime").hidden ? "" : q("cdTime").textContent,
        done: document.querySelector(".countdown").classList.contains("is-done"),
        beep: window.BEEP || 0,
      };
    });
  const mk = async (k, state, age) => {
    const c = await b.newContext({
      serviceWorkers: "block",
      viewport: { width: 1366, height: 800 },
      storageState: state,
    });
    await c.addInitScript(
      ([k, age]) => {
        window.BEEP = 0;
        const A = window.AudioContext;
        window.AudioContext = class extends A {
          constructor() {
            super();
            window.BEEP++;
          }
        };
        if (k === "exe" || k === "wall") window.openWidget = () => {};
        if (k === "wall") window.__zzWallpaper = true;
        if (k === "old")
          window.ZZ13App = {
            getAlarms: () => "{}",
            previewRing() {
              BEEP++;
            },
            stopRing() {},
            setAlarms() {},
          };
        if (age && !sessionStorage.zzTimer && localStorage.zzTimer) {
          const o = JSON.parse(localStorage.zzTimer);
          o.at -= age;
          localStorage.zzTimer = JSON.stringify(o);
        }
      },
      [k, age || 0],
    );
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log("錯", k, e.message));
    await p.goto(U);
    await w(p, 900);
    return [c, p];
  };
  const go = async (p) => {
    await p.click("#swStart");
    await w(p, 150);
    await p.click("#swLap");
    await p.fill("#cdM", "2");
    await p.click("#cdStart");
    await w(p, 200);
  };
  await Promise.all([
    (async () => {
      const [c, p] = await mk("web");
      await go(p);
      await p.reload();
      await w(p, 900);
      let z = await s(p);
      ok("網頁重整", [z.sw, z.n, z.t > "00:01", z.cd, z.ct > "00:01:50"], ["暫停", 1, true, "暫停", true]);
      await p.click("#swStart");
      await p.click("#cdStart");
      const a = await s(p);
      await p.reload();
      await w(p, 900);
      z = await s(p);
      ok("暫停中重整", [z.sw, z.cd, z.t === a.t, z.ct === a.ct], ["繼續", "繼續", true, true]);
      await p.goto("http://localhost:8813/tools/fuel/index.html");
      await w(p, 500);
      await p.goto(U);
      await w(p, 900);
      ok("去別頁再回來", (await s(p)).t === a.t, true);
      await p.click("#swStop");
      await p.click("#cdReset");
      await p.reload();
      await w(p, 900);
      z = await s(p);
      ok("停止後重整是空的", [z.sw, z.n, z.t, z.cd, z.ct], ["開始", 0, "00:00.00", "開始", ""]);
      const n = await c.newPage();
      await p.click("#swStart");
      await n.goto(U);
      await w(n, 900);
      ok("另一個分頁不受影響", (await s(n)).sw, "開始");
    })(),
    ...["exe", "old"].map(async (k) => {
      const [c, p] = await mk(k);
      await go(p);
      const st = await c.storageState();
      await c.close();
      let [d, q] = await mk(k, st);
      let z = await s(q);
      ok(k + " 更新重開", [z.sw, z.n, z.t > "00:01", z.cd, z.ct > "00:01:50"], ["暫停", 1, true, "暫停", true]);
      await d.close();
      [d, q] = await mk(k, st, 200000);
      z = await s(q);
      ok(k + " 隔很久才開", [z.sw, z.n, z.cd], ["開始", 0, "開始"]);
      await d.close();
      if (k === "exe") {
        [d, q] = await mk("wall", st);
        z = await s(q);
        ok("桌布不跟著計時", [z.sw, z.cd], ["開始", "開始"]);
        await d.close();
      }
    }),
    (async () => {
      const [c, p] = await mk("exe");
      await p.fill("#cdM", "0");
      await p.fill("#cdS", "2");
      await p.click("#cdStart");
      await w(p, 100);
      const st = await c.storageState();
      await c.close();
      await new Promise((r) => setTimeout(r, 2200));
      const [d, q] = await mk("exe", st);
      await w(q, 400);
      const z = await s(q);
      ok("重開途中數完，開好馬上響一次", [z.done, z.beep], [true, 1]);
      await q.reload();
      await w(q, 900);
      const y = await s(q);
      ok("響過重整不再響", [y.ct, y.beep], ["", 0]);
    })(),
    (async () => {
      const [c, p] = await mk("web");
      await p.fill("#cdM", "0");
      await p.fill("#cdS", "1");
      await p.click("#cdStart");
      await w(p, 1500);
      const z = await s(p);
      ok("網頁時間到響一次", [z.done, z.beep], [true, 1]);
    })(),
  ]);
  await b.close();
})();
