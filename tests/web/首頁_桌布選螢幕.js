// 桌布面板選螢幕、各螢幕自己的桌布
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const P = "index.html";
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, x) => console.log(v ? "OK" : "壞", n, v ? "" : JSON.stringify(x));
  const S = {
    two: [
      { id: "L", name: "LG 24MK", x: -1920, y: 200, w: 1920, h: 1080 },
      { id: "M", name: "DELL U2720Q", x: 0, y: 0, w: 2560, h: 1440, primary: true },
    ],
    one: [{ id: "M", name: "", x: 0, y: 0, w: 1920, h: 1080, primary: true }],
    three: [
      { id: "L", name: "<b>x</b>", x: -1080, y: -300, w: 1080, h: 1920 },
      { id: "M", name: "DELL", x: 0, y: 0, w: 2560, h: 1440, primary: true },
      { id: "R", name: "", x: 2560, y: 0, w: 3840, h: 2160 },
    ],
  };
  await Promise.all(
    ["pixel", "normal"].map(async (st) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1100, height: 760 } });
      await c.addInitScript(
        ([s, S]) => {
          localStorage.zzStyle = s;
          window.openWidget = () => {};
          window.zzWallState = async () => true;
          window.zzWallToggle = async () => true;
          window.__set = "two";
          window.__want = "";
          window.__w = { pic: "", tool: "" };
          window.zzWallScreens = async () => {
            const l = S[window.__set].map((x) => ({ primary: false, ...x }));
            for (const k of ["pic", "tool"]) {
              const w = __w[k];
              l.forEach((x) => {
                x[k + "All"] = w === "*";
                x[k] = w === "*" || x.id === w;
              });
              if (!l.some((x) => x[k])) l.find((x) => x.primary)[k] = true;
            }
            return l;
          };
          window.zzWallPick = async (k, id) => {
            __w[k] = id;
            return window.zzWallScreens();
          };
        },
        [st, S],
      );
      const m = await c.newPage();
      const er = [];
      m.on("pageerror", (e) => er.push(e.message));
      await m.goto("http://localhost:8813/" + P, { waitUntil: "domcontentloaded" });
      await m.waitForTimeout(700);
      await m.click("#wallBtn");
      await m.waitForTimeout(300);
      const on = () => m.$$eval("#wpMap div", (l) => l.map((x) => x.textContent).join()),
        pk = (r, i) => m.click(`#${r} label >> nth=${i}`).then(() => m.waitForTimeout(120)),
        is = async (n, w) => {
          const g = await on();
          ok(st + " " + n, g === w, g);
        };
      const tog = (i) => m.click(`#wpPicScr label >> nth=${i}`).then(() => m.waitForTimeout(120)),
        C = () => m.evaluate(() => JSON.parse(localStorage.zzWallCfg || "{}")),
        lib = (n) => m.click(`#wpGrid button >> nth=${n}`).then(() => m.waitForTimeout(150)),
        im = () => m.$eval("#wpPrev", (x) => x.style.backgroundImage);
      await is("預設", "1,2桌布工具");
      ok(
        st + " 最後一個不能取消",
        await m.$eval("#wpPicScr label:nth-of-type(2) input", (x) => x.disabled && x.checked),
        0,
      );
      await lib(1);
      let c1 = await C();
      ok(st + " 螢幕 2 自己一張", c1.per.M.img === "lib:tech-circuit" && !c1.per.L && !c1.img, c1);
      await pk("wpFor", 0);
      ok(st + " 換到螢幕 1 還沒圖", (await im()) === "none", 0);
      await lib(2);
      c1 = await C();
      ok(st + " 螢幕 1 另一張", c1.per.L.img === "lib:tech-grid" && c1.per.M.img === "lib:tech-circuit", c1);
      await is("選了圖就放上去", "1桌布,2桌布工具");
      ok(st + " 兩個都放存成全部", (await m.evaluate(() => __w.pic)) === "*", 0);
      const al = (n, v) =>
          m.$eval(
            `#wpTints .wp-row:nth-child(${n}) input[type=range]`,
            (x, v) => {
              x.value = v;
              x.oninput();
            },
            v,
          ),
        als = () => m.$$eval("#wpTints input[type=range]", (a) => a.map((x) => x.value).join());
      ok(st + " 疊色一個螢幕一列", (await als()) === "0,0", await als());
      await al(1, 40);
      await pk("wpFor", 1);
      c1 = await C();
      ok(
        st + " 拉完馬上換螢幕，疊色存對",
        c1.per.L.alpha === 40 && c1.per.M.alpha === 0 && (await als()) === "40,0",
        c1,
      );
      // 沒先選螢幕，直接連著調兩列
      await al(1, 55);
      await al(2, 30);
      await m.$eval("#wpTints .wp-row:nth-child(2) input[type=color]", (x) => {
        x.value = "#ff0000";
        x.oninput();
      });
      const prev = await m.$eval("#wpPrevTint", (x) => x.style.background);
      await m.waitForTimeout(400);
      c1 = await C();
      ok(
        st + " 兩列各存各的，圖片不變",
        c1.per.L.alpha === 55 &&
          c1.per.L.tint === "#000000" &&
          c1.per.M.alpha === 30 &&
          c1.per.M.tint === "#ff0000" &&
          c1.per.L.img === "lib:tech-grid" &&
          c1.per.M.img === "lib:tech-circuit" &&
          (await als()) === "55,30",
        c1,
      );
      ok(
        st + " 預覽跟著正在調的螢幕",
        prev === "rgba(255, 0, 0, 0.3)" && (await m.isChecked("#wpFor label:nth-of-type(2) input")),
        prev,
      );
      if (process.env.SHOT) {
        await m.locator("#wpTints").scrollIntoViewIfNeeded();
        await m.screenshot({ path: "/tmp/tint-" + st + ".png" });
      }
      ok(st + " 預覽換回螢幕 2 的圖", (await im()).includes("tech-circuit"), 0);
      await m.click("#wpTools label >> nth=0");
      c1 = await C();
      ok(
        st + " 工具開關不影響圖片",
        c1.show.clock === 0 && c1.per.L.img === "lib:tech-grid" && !c1.per.L.show,
        c1,
      );
      const png = (n) =>
        m
          .evaluate((n) => {
            const c = document.createElement("canvas");
            c.width = c.height = 20;
            const x = c.getContext("2d");
            x.fillStyle = n;
            x.fillRect(0, 0, 20, 20);
            return c.toDataURL().split(",")[1];
          }, n)
          .then((b) => Buffer.from(b, "base64"));
      for (const [i, co] of [
        [0, "#f00"],
        [1, "#00f"],
      ]) {
        await pk("wpFor", i);
        await m.setInputFiles("#wpFile", { name: "a.png", mimeType: "image/png", buffer: await png(co) });
        await m.waitForTimeout(400);
      }
      c1 = await C();
      ok(
        st + " 兩張自訂圖各存各的",
        c1.per.L.img === "custom:L" &&
          c1.per.M.img === "custom:M" &&
          (await m.evaluate(async () => {
            const a = await zzWallImg.get("custom:L"),
              b = await zzWallImg.get("custom:M");
            return (
              a.size > 0 && b.size > 0 && (await a.text()) !== (await b.text()) && !(await zzWallImg.get())
            );
          })),
        c1,
      );
      await pk("wpToolScr", 0);
      await is("工具搬到 1，桌布不動", "1桌布工具,2桌布");
      await tog(1);
      await is("螢幕 2 不放桌布", "1桌布工具,2");
      await tog(1);
      await pk("wpToolScr", 1);
      await is("都放回去", "1桌布,2桌布工具");
      await m.locator("#wpForSec").scrollIntoViewIfNeeded();
      await m.locator(".wp-box").evaluate((x) => (x.scrollTop += 250));
      await m.screenshot({ path: `${TMP}/per-${st}.png` });
      await m.locator(".wp-box").evaluate((x) => (x.scrollTop = 0));
      await m.screenshot({ path: `${TMP}/scr-${st}.png` });
      await m.evaluate(() => (window.__set = "one"));
      await m.waitForTimeout(3300);
      ok(
        st + " 只剩一個時收起選項",
        !(await m.isVisible("#wpPicScr")) &&
          !(await m.isVisible("#wpToolScr")) &&
          !(await m.isVisible("#wpForSec")),
        0,
      );
      await m.evaluate(() => (window.__set = "three"));
      await m.waitForTimeout(3300);
      await is("三個螢幕", "1桌布,2桌布工具,3桌布");
      ok(st + " 名稱不當成網頁", (await m.getAttribute("#wpMap div", "title")).includes("<b>x</b>"), 0);
      const box = await m.$$eval("#wpMap div", (l) =>
        l.map((x) => {
          const r = x.getBoundingClientRect();
          return [
            r.left,
            r.top,
            r.right,
            r.bottom,
            x.scrollWidth - x.clientWidth,
            x.scrollHeight - x.clientHeight,
          ].map(Math.round);
        }),
      );
      ok(
        st + " 方塊不重疊、字沒被切",
        !box.some(
          (a, i) =>
            a[4] > 0 ||
            a[5] > 0 ||
            box.some((q, j) => i < j && a[0] < q[2] && q[0] < a[2] && a[1] < q[3] && q[1] < a[3]),
        ),
        box,
      );
      await m.screenshot({ path: `${TMP}/scr3-${st}.png` });
      await m.evaluate(() => {
        delete window.zzWallScreens;
      });
      await m.click(".wp-x");
      ok(st + " 沒有錯誤", !er.length, er);
      // 舊版電腦版沒有這個功能：整區不顯示
      const q = await c.newPage();
      await q.addInitScript(() => {
        delete window.zzWallScreens;
        delete window.zzWallScreen;
      });
      await q.goto("http://localhost:8813/" + P, { waitUntil: "domcontentloaded" });
      await q.waitForTimeout(600);
      await q.click("#wallBtn");
      await q.waitForTimeout(200);
      ok(st + " 舊版不顯示", await q.$eval("#wpScrSec", (x) => x.hidden));
    }),
  );
  await b.close();
})();
