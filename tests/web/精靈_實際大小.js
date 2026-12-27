// 桌面精靈：電腦版實際大小 300x480，四個分頁＋設定＋收合；TH=配色 ST=風格
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ST = process.env.ST || "pixel",
    TH = (process.env.TH || "bluegold").split(",");
  await Promise.all(
    TH.map(async (th) => {
      const c = await b.newContext({
        viewport: { width: 300, height: 480 },
        deviceScaleFactor: +(process.env.DPR || 2),
        serviceWorkers: "block",
      });
      await c.addInitScript(
        ([s, t]) => {
          localStorage.setItem("zzStyle", s);
          localStorage.setItem("zzTheme", t);
          window.widgetClose =
            window.widgetDrag =
            window.widgetTopmost =
            window.widgetFold =
            window.widgetBusy =
              () => {};
          window.widgetGetSettings = async () => ({ opacity: 100, locked: false, topmost: true, autostart: true });
        },
        [ST, th],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log(e.message));
      await p.goto((process.env.B || "http://localhost:8813/") + "widget.html");
      await p.waitForTimeout(900);
      const m = () =>
        p.evaluate(() => {
          const e = [...document.querySelectorAll(".panel")].find((x) => !x.hidden);
          const w = [...document.querySelectorAll("body *")]
            .filter(
              (x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== "inline",
            )
            .map((x) => x.id || x.className);
          return e.id + " 內容 " + e.scrollHeight + " 可見 " + e.clientHeight + " 爆寬 " + w.join();
        });
      let i = 0;
      for (const k of ["sw", "cd", "cal", "wx"]) {
        await p.click(`.tabs [data-p=${k}]`);
        if (k === "wx") await p.waitForTimeout(900);
        if (k === "cal" && th === TH[0]) {
          for (let n = 0; n < 5; n++) await p.click("#calNext");
          console.log("六列的月份", await p.textContent("#calTitle"), await m());
          for (let n = 0; n < 5; n++) await p.click("#calPrev");
        }
        await p.waitForTimeout(200);
        if (th === TH[0]) console.log(await m());
        await p.screenshot({ path: `${TMP}/wg-${ST}-${th}-${i++}.png` });
      }
      await p.click("#wSet");
      await p.waitForTimeout(300);
      if (th === TH[0]) console.log(await m());
      await p.screenshot({ path: `${TMP}/wg-${ST}-${th}-4.png` });
      await p.click("#setDone");
      await p.click("#wFold");
      await p.setViewportSize({ width: 300, height: 132 });
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${TMP}/wg-${ST}-${th}-5.png` });
      await c.close();
    }),
  );
  await b.close();
})();
