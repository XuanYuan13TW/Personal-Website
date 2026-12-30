const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const R = (...a) => console.log(...a);
  await Promise.all(
    [
      ["game-guides.html", "toolSearch", ".tool-card, .video-card"],
      ["swordofjustice-infographics.html", "toolSearch", ".video-card"],
      ["toolkit.html", "toolSearch", ".tool-card"],
      ["tools/WWM food-guide/index.html", "searchInput", "tbody tr"],
    ].map(async ([f, id, sel]) => {
      const c = await b.newContext();
      await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
      const p = await c.newPage();
      p.on("pageerror", (e) => R("ERR", f, e.message));
      await p.goto("http://localhost:8813/" + encodeURI(f));
      const vis = () => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent).length, sel);
      const all = await vis();
      const ws = await p.evaluate((s) => {
        const t = [...document.querySelectorAll(s)]
          .pop()
          .textContent.trim()
          .split(/\s+/)
          .filter((x) => x.length > 1);
        return [t[0].slice(0, 3), (t[t.length - 1] || t[0]).slice(0, 3)];
      }, sel);
      const out = [f, "全部", all];
      for (const q of [ws[0], ws[0] + "  " + ws[1], "  " + ws[1] + " ", "查無此字zz", ""]) {
        await p.fill("#" + id, q);
        out.push(
          JSON.stringify(q),
          await vis(),
          (await p.evaluate(() => {
            const n = document.querySelector("#noResultMsg,#noResult");
            return getComputedStyle(n).display;
          })) === "block"
            ? "(顯示找不到)"
            : "",
        );
      }
      await p.fill("#" + id, ws[0]);
      const v1 = await vis();
      await p.goto("http://localhost:8813/index.html");
      await p.goBack();
      await p.waitForTimeout(500);
      out.push("| 返回後文字", await p.inputValue("#" + id), v1, await vis());
      R(...out);
    }),
  );
  await b.close();
})();
