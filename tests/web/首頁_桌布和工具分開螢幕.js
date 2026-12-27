// 桌布端：桌布和工具分開放
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("壞 錯誤", e.message));
  await p.addInitScript(() => {
    window.__zzWallpaper = true;
    window.__zzPic = false;
    window.__zzTool = true;
    window.__fit = "fill";
    window.__sig = "s1";
    window.__n = 0;
    window.zzDeskWall = async (had) => {
      __n++;
      const k = __sig + __fit;
      if (had === k) return { sig: k, data: "", color: "#123456", fit: __fit, left: 0, top: 0, w: 1, h: 1 };
      const v = document.createElement("canvas");
      v.width = 400;
      v.height = 100;
      const x = v.getContext("2d");
      x.fillStyle = "#f00";
      x.fillRect(0, 0, 200, 100);
      x.fillStyle = "#0f0";
      x.fillRect(200, 0, 200, 100);
      return {
        sig: k,
        data: __sig === "none" ? "" : v.toDataURL("image/png"),
        color: "#123456",
        fit: __fit,
        left: -1,
        top: 0,
        w: 2,
        h: 1.1,
      };
    };
  });
  await p.goto("http://localhost:8813/index.html");
  await p.waitForTimeout(2000);
  const { PNG } = (() => {
    try {
      return require("pngjs");
    } catch (e) {
      return {};
    }
  })();
  const px = async (x, y) => {
    const s = (await p.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString("base64");
    return p.evaluate(async (s) => {
      const i = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob());
      const c = document.createElement("canvas");
      const x = c.getContext("2d");
      x.drawImage(i, 0, 0);
      return [...x.getImageData(0, 0, 1, 1).data]
        .slice(0, 3)
        .map((v) => (v > 240 ? 1 : v < 15 ? 0 : v.toString(16)))
        .join("");
    }, s);
  };
  const ok = (n, g, w) => console.log(g === w ? "OK" : "壞", n, g);
  const vis = () => p.isVisible(".live-clock");
  const place = (a, b) =>
    p
      .evaluate(
        ([a, b]) => {
          __zzPic = a;
          __zzTool = b;
          zzPlace();
        },
        [a, b],
      )
      .then(() => p.waitForTimeout(700));
  const fit = (f, s = "s1") =>
    p
      .evaluate(
        ([f, s]) => {
          __fit = f;
          __sig = s;
          __zzScreen = f + s;
          zzPlace();
        },
        [f, s],
      )
      .then(() => p.waitForTimeout(700));
  ok("只放工具：左邊紅", await px(20, 1060), "100");
  ok("右邊綠", await px(1900, 1060), "010");
  ok("工具有顯示", await vis(), true);
  ok(
    "線條不蓋在原本桌布上",
    await p.evaluate(() =>
      ["::before", "::after"].map((q) => getComputedStyle(document.documentElement, q).display).join(),
    ),
    "none,none",
  );
  await p.screenshot({ path: TMP + "/own.png" });
  await fit("fit");
  ok("符合大小：上面是底色", await px(20, 20), "123456");
  ok("中間是圖", await px(20, 540), "100");
  await fit("stretch");
  ok("延展到角落", await px(20, 1060), "100");
  await fit("tile");
  ok("並排", [await px(100, 1060), await px(300, 1060)].join(), "100,010");
  await fit("span");
  ok("跨螢幕只看到右半", await px(20, 540), "010");
  await fit("fill", "none");
  ok("純色", await px(20, 1060), "123456");
  await place(true, false);
  ok("只放桌布：工具藏起來", await vis(), false);
  ok("換回我們的桌布", (await px(20, 1060)) === "123456", false);
  await place(true, true);
  ok(
    "換回後線條還在",
    await p.evaluate(() => getComputedStyle(document.documentElement, "::before").display),
    "block",
  );
  ok("都放", await vis(), true);
  await fit("fill");
  await place(false, true);
  const n = await p.evaluate(() => __n);
  await p.waitForTimeout(6500);
  ok("平常不一直問", await p.evaluate(() => __n), n);
  await p.evaluate(() => {
    localStorage.zzWallCfg = JSON.stringify({
      img: "lib:game-castle",
      alpha: 0,
      tint: "#000000",
      v: Date.now(),
      per: { A: { img: "lib:tech-grid", tint: "#ff0000", alpha: 100 } },
    });
    __zzScreen = "A";
    __zzPic = true;
    zzPlace();
  });
  await p.waitForTimeout(500);
  const all = () =>
    p.evaluate(() =>
      document
        .querySelector(".hero")
        .innerHTML.match(/wallpapers\/[\w-]+/g)
        .join(),
    );
  ok("螢幕 A 用各自的圖", await all(), "wallpapers/tech-grid");
  ok("A 的疊色", await px(20, 1060), "100");
  await p.evaluate(() => {
    __zzScreen = "B";
    zzPlace();
  });
  await p.waitForTimeout(500);
  ok("螢幕 B 沒存過，用共用的", await all(), "wallpapers/game-castle");
  await b.close();
})();
