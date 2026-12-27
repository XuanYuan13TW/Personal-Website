const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  // 面板和桌布共用同一份設定，桌布要跟著動
  await Promise.all(
    [
      ["pixel", 1920, 1080],
      ["normal", 1366, 768],
      ["pixel", 1100, 700],
    ].map(async ([st, W, H]) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: W, height: H } });
      await c.addInitScript((s) => {
        localStorage.zzStyle = s;
        if (location.hash === "#wall") window.__zzWallpaper = true;
        else {
          window.openWidget = () => {};
          window.zzWallState = async () => true;
          window.zzWallToggle = async () => true;
        }
      }, st);
      const w = await c.newPage(),
        m = await c.newPage();
      for (const p of [w, m]) p.on("pageerror", (e) => console.log("錯", e.message));
      await w.goto("http://localhost:8813/index.html#wall");
      await m.goto("http://localhost:8813/index.html");
      await w.waitForTimeout(1500);
      const pos = () =>
        w.evaluate(() => {
          const r = [...document.querySelectorAll(".left-col,.cal-col")]
            .filter((x) => x.offsetWidth)
            .map((x) => x.getBoundingClientRect());
          const l = Math.min(...r.map((x) => x.left)),
            R = innerWidth - Math.max(...r.map((x) => x.right)),
            z = Math.max(...r.map((x) => x.bottom));
          return [
            l < innerWidth * 0.03 + 2
              ? "靠左"
              : Math.abs(l - R) < 4
                ? "置中"
                : R < innerWidth * 0.03 + 2
                  ? "靠右"
                  : "?",
            l >= 0 && R >= 0 && z <= innerHeight,
            Math.round(l),
            Math.round(R),
          ];
        });
      const T = st + W + " ";
      ok(T + "預設", (await pos()).slice(0, 2), ["置中", true]);
      await m.click("#wallBtn");
      await m.waitForTimeout(300);
      ok(
        T + "面板預設",
        await m.evaluate(() => document.querySelector("#wpSide input:checked").parentNode.textContent.trim()),
        "置中",
      );
      for (const [i, n] of [
        [0, "靠左"],
        [2, "靠右"],
        [1, "置中"],
        [2, "靠右"],
      ]) {
        await m.click("#wpSide label >> nth=" + i);
        await w.waitForTimeout(3300);
        const q = await pos();
        ok(T + n, q.slice(0, 2), [n, true]);
        if (i !== 1) {
          await w.screenshot({ path: `${TMP}/ws-${st}${W}-${i}.png` });
        }
      }
      await m.screenshot({ path: `${TMP}/ws-panel-${st}${W}.png` });
      await m.click("#wpTools label >> nth=2");
      await m.click("#wpTools label >> nth=3");
      await w.waitForTimeout(3300);
      ok(T + "只剩左欄還是靠右", (await pos()).slice(0, 2), ["靠右", true]);
      await w.reload();
      await w.waitForTimeout(1500);
      ok(T + "重開後記得", (await pos())[0], "靠右");
    }),
  );
  await b.close();
})();
