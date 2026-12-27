const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  await Promise.all(
    [
      ["pc", "pixel", "none"],
      ["pc", "normal", "tingni"],
      ["phone", "pixel", "plain"],
      ["phone", "normal", "none"],
    ].map(async ([k, st, an]) => {
      const T = k + st + an + " ";
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: k === "pc" ? { width: 1366, height: 800 } : { width: 360, height: 780 },
        hasTouch: k === "phone",
        isMobile: k === "phone",
      });
      await c.addInitScript(
        ([s, a]) => {
          localStorage.zzStyle = s;
          if (a === "tingni") localStorage.zzAnim = "tingni";
        },
        [st, an],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", T, e.message));
      await p.goto("http://localhost:8813/index.html");
      await p.waitForTimeout(1800);
      const w = (ms) => p.waitForTimeout(ms),
        vis = () =>
          p.evaluate(() => ["slgMask", "slgAsk", "slgEdit"].map((i) => document.getElementById(i).offsetWidth > 0));
      const r = await p.evaluate(() => {
        const r = document.getElementById("sloganSpace").getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      const cdp = await c.newCDPSession(p);
      const touch = (t, x, y) =>
        cdp.send("Input.dispatchTouchEvent", { type: t, touchPoints: t === "touchEnd" ? [] : [{ x, y }] });
      const open = async () => {
        if (k === "pc") await p.mouse.click(r[0], r[1], { button: "right" });
        else {
          await touch("touchStart", ...r);
          await w(750);
          await touch("touchEnd");
        }
        await w(250);
      };
      if (k === "phone") {
        await touch("touchStart", ...r);
        await w(150);
        await touch("touchEnd");
        await w(700);
        ok(T + "輕點不跳", (await vis())[0], false);
        await touch("touchStart", ...r);
        for (let i = 1; i < 6; i++) {
          await touch("touchMove", r[0], r[1] - i * 8);
          await w(30);
        }
        await w(700);
        await touch("touchEnd");
        ok(T + "滑動不跳", (await vis())[0], false);
        await p.evaluate(() => scrollTo(0, 0));
        await w(300);
      } else {
        await p.mouse.click(...r);
        await w(200);
        ok(T + "左鍵不跳", (await vis())[0], false);
      }
      await open();
      ok(T + "先問", await vis(), [true, true, false]);
      await p.screenshot({ path: `${TMP}/slg-${k}-${st}-1.png` });
      await p.click("#slgAsk .slg-no");
      ok(T + "取消", (await vis())[0], false);
      await open();
      await p.click("#slgYes");
      ok(T + "帶出原文", await p.inputValue("#slgText"), "時間不夠了，我們上吧");
      await p.screenshot({ path: `${TMP}/slg-${k}-${st}-2.png` });
      await p.fill("#slgText", "  今天也要加油 Go! 30  ");
      await p.click("#slgSave");
      await w(2600);
      ok(
        T + "存好",
        [
          (await vis())[0],
          await p.evaluate(() => [localStorage.zzSlogan, document.getElementById("sloganTxt").textContent]),
        ],
        [false, ["今天也要加油 Go! 30", "今天也要加油 Go! 30"]],
      );
      await p.screenshot({
        path: `${TMP}/slg-${k}-${st}-3.png`,
        clip: { x: 0, y: 0, width: k === "pc" ? 1366 : 360, height: 200 },
      });
      await p.reload();
      await w(1200);
      ok(T + "重開還在", await p.textContent("#sloganTxt"), "今天也要加油 Go! 30");
      await open();
      await p.click("#slgYes");
      await p.fill("#slgText", "<b>三十個字的長長長長長長長長長長長長長長長長長長長長長");
      await p.press("#slgText", "Enter");
      await w(1200);
      ok(T + "長字不當成網頁碼", await p.evaluate(() => document.querySelectorAll("#sloganTxt b").length), 0);
      await p.screenshot({
        path: `${TMP}/slg-${k}-${st}-4.png`,
        clip: { x: 0, y: 0, width: k === "pc" ? 1366 : 360, height: 200 },
      });
      await open();
      await p.click("#slgYes");
      await p.click("#slgDef");
      await w(300);
      ok(
        T + "恢復預設",
        await p.evaluate(() => [localStorage.zzSlogan || "", document.getElementById("sloganTxt").textContent]),
        ["", "時間不夠了，我們上吧"],
      );
    }),
  );
  await b.close();
})();
