// 筆記：切到背景再回來，位置不變。node qb.js
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const one = async (name, y, hide, style) => {
    const x = await b.newContext({ viewport: { width: 411, height: 780 }, isMobile: true, hasTouch: true });
    const p = await x.newPage();
    const er = [];
    p.on("pageerror", (e) => er.push(e.message));
    await p.addInitScript((s) => {
      localStorage.setItem(
        "zzNotes",
        JSON.stringify({
          notes: [{ id: "a1", title: "測試", created: 1, updated: 2, pages: [{ text: "牛奶\n蛋", ink: "" }] }],
        }),
      );
      localStorage.setItem("zzStyle", s);
      window.__h = false;
      Object.defineProperty(document, "hidden", { get: () => window.__h });
    }, style);
    await p.goto("http://localhost:8813/tools/quick-notes/index.html#n=a1", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(300);
    await p.evaluate((y) => scrollTo(0, y), y);
    await p.waitForTimeout(60);
    const r = await p.evaluate(() => {
      const q = document.getElementById("text").getBoundingClientRect();
      return [q.left + 60, q.top + 25];
    });
    await p.touchscreen.tap(...r);
    await p.waitForTimeout(80);
    await p.setViewportSize({ width: 411, height: 460 });
    await p.waitForTimeout(1600);
    const y0 = await p.evaluate(() => scrollY);
    await p.evaluate((h) => {
      window.dispatchEvent(new Event("blur"));
      if (h) {
        window.__h = true;
        document.dispatchEvent(new Event("visibilitychange"));
      }
    }, hide);
    await p.setViewportSize({ width: 411, height: 780 });
    await p.waitForTimeout(200);
    const foc = await p.evaluate(() => document.activeElement.id);
    await p.evaluate((h) => {
      if (h) {
        window.__h = false;
        document.dispatchEvent(new Event("visibilitychange"));
      }
      window.dispatchEvent(new Event("focus"));
    }, hide);
    await p.evaluate(() => scrollTo(0, 99999));
    await p.waitForTimeout(120);
    await p.evaluate(() => scrollTo({ top: 99999, behavior: "smooth" }));
    await p.waitForTimeout(500);
    const y1 = await p.evaluate(() => scrollY);
    await p.evaluate(() => {
      document.dispatchEvent(new Event("touchstart", { bubbles: true }));
      scrollTo(0, 99999);
    });
    await p.waitForTimeout(80);
    const y2 = await p.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
    const v = await p.evaluate(() => document.getElementById("text").value);
    const ok =
      Math.abs(y1 - Math.min(y0, y2[1])) < 2 &&
      Math.abs(y2[0] - y2[1]) < 2 &&
      (hide ? foc !== "text" : foc === "text") &&
      v === "牛奶\n蛋" &&
      !er.length;
    console.log(
      ok ? "OK" : "壞",
      name,
      style,
      "離開前",
      y0,
      "回來",
      y1,
      "還能捲",
      y2.join("/"),
      "離開時選著",
      foc,
      er.join(),
    );
    await x.close();
  };
  await Promise.all(
    ["pixel", "normal"].flatMap((s) => [
      one("最上面 切桌面", 0, true, s),
      one("中間 切桌面", 120, true, s),
      one("下拉通知欄再收", 60, false, s),
    ]),
  );
  await b.close();
})();
