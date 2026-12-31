const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } })).newPage();
  await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const B = "http://localhost:8813/";
  const go = async (u) => {
    await p.goto(B + encodeURI(u));
    await p.waitForTimeout(250);
  };
  await go("illustrations.html");
  await p.focus("img.zoomable");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(200);
  const z1 = await p.locator(".info-view[open]").count();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(300);
  const z2 = await p.locator(".info-view[open]").count();
  console.log(z1 === 1 && !z2 ? "OK" : "壞", "圖片 Enter 放大", z1, "Esc 關", z2);
  await go("lost-faith.html");
  await p.focus(".toggle-button");
  const v = () => p.evaluate(() => document.querySelector(".chapter-list").style.display);
  const a = await v();
  await p.keyboard.press("Enter");
  const c = await v();
  await p.keyboard.press("Space");
  console.log("章節", a, c, await v());
  await go("tools/WWM food-guide/index.html");
  await p.focus("td.img-box img");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(200);
  const l = await p.locator(".info-view[open]").count();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(300);
  const l2 = await p.locator(".info-view[open]").count();
  console.log(l === 1 && !l2 ? "OK" : "壞", "位置圖", l, l2);
  await go("tools/qr-code/index.html");
  console.log(
    "QR 標籤",
    await p.evaluate(
      () =>
        document.getElementById("f-vc-ln").labels[0].textContent +
        document.getElementById("f-cal-sd").labels[0].textContent,
    ),
  );
  await go("tools/image-subtitle-card/index.html");
  console.log(
    "滑桿",
    await p.evaluate(
      () =>
        document.getElementById("posXRange").getAttribute("aria-label") +
        " " +
        [...document.querySelectorAll("input,select,textarea")]
          .filter(
            (e) =>
              !e.labels?.length && !e.getAttribute("aria-label") && !e.title && !e.placeholder && e.type !== "file",
          )
          .map((e) => e.id),
    ),
  );
  // 首頁：只用 Tab 走一圈，每一站都看得到焦點
  await go("index.html");
  await p.waitForTimeout(2500);
  const seen = [];
  let bad = [];
  for (let i = 0; i < 110; i++) {
    await p.keyboard.press("Tab");
    const r = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const c = getComputedStyle(e),
        q = e.getBoundingClientRect();
      return [
        e.id || e.textContent.trim().slice(0, 8) || e.className,
        (c.outlineStyle !== "none" && c.outlineWidth !== "0px") || c.boxShadow !== "none",
        q.width > 0 && q.height > 0 && c.visibility !== "hidden",
      ];
    });
    if (!r) break;
    seen.push(r[0]);
    if (!r[1] || !r[2]) bad.push(r.join(":"));
  }
  console.log("Tab 站數", seen.length, "看不出焦點", bad.join(" "));
  await b.close();
})();
