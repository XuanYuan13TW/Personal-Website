const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const out = [];
  const run = async (name, ov, bn, steps) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    await c.addInitScript(
      ([ov, bn]) => {
        const s = {
          alarms: [
            {
              id: 1,
              h: 7,
              m: 0,
              days: [1, 2, 3, 4, 5],
              on: true,
              label: "起床",
              sound: "ring_piano",
              snooze: 5,
              vib: true,
            },
          ],
          vol: 80,
          pin: true,
          notif: true,
          full: true,
          exact: true,
          next: { id: 1, at: 0, when: "週一 07:00", left: "還有 9 小時 1 分" },
        };
        if (ov !== null) {
          s.overlay = ov;
          s.banner = bn;
        }
        window.__s = s;
        window.__log = [];
        window.ZZ13App = {
          getAlarms: () => JSON.stringify(s),
          setAlarms: (j) => {
            const o = JSON.parse(j);
            __log.push(["set", o.banner]);
            if ("banner" in o && s.overlay !== undefined) s.banner = o.banner;
            return JSON.stringify(s);
          },
          alarmPermission: (k) => __log.push(["perm", k]),
          previewBanner: () => {
            __log.push(["prev"]);
            return true;
          },
          stopRing() {},
          previewRing() {},
          setTheme() {},
        };
      },
      [ov, bn],
    );
    const p = await c.newPage();
    p.on("pageerror", (e) => out.push("ERR " + e.message));
    await p.goto("http://localhost:8813/tools/alarm/index.html");
    await p.waitForTimeout(600);
    const st = () =>
      p.evaluate(() => ({
        row: !bnRow.hidden,
        on: bn.classList.contains("on"),
        try: !bnTry.hidden,
        warn: [...document.querySelectorAll(".warn")].map((e) => e.textContent),
        over: document.documentElement.scrollWidth - innerWidth,
        log: __log,
      }));
    out.push(name + " " + JSON.stringify(await st()));
    if (steps) {
      await steps(p);
      out.push("  之後 " + JSON.stringify(await st()));
    }
    await p.screenshot({ path: TMP + "/al-" + name + ".png" });
    await c.close();
  };
  await run("old", null, null);
  await run("noperm", false, true, async (p) => {
    await p.click("#bn");
    await p.evaluate(() => {
      __s.overlay = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  });
  await run("on", true, true, async (p) => {
    await p.click("#bnTry");
    await p.click("#bn");
    await p.click("#bn");
  });
  await run("warn", false, true);
  await run("off", true, false);
  console.log(out.join("\n"));
  await b.close();
})();
