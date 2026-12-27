// 換天氣地點：主視窗、精靈、桌布互相跟著換。更新提示點得到
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(),
    B = "http://localhost:8813/",
    sl = (t) => new Promise((r) => setTimeout(r, t));
  const errs = [];
  const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const mk = async (u, wall) => {
    const p = await c.newPage();
    p.on("pageerror", (e) => errs.push(e.message));
    if (wall)
      await p.addInitScript(() => {
        window.__zzWallpaper = 1;
      });
    await p.goto(B + u);
    await sl(1500);
    return p;
  };
  const [h, w, k] = [await mk("index.html"), await mk("widget.html"), await mk("index.html", 1)];
  const at = async (p) =>
    p.evaluate(() => {
      const s = [...document.querySelectorAll("select")].filter(
        (x) => [...x.options].some((o) => o.value === "臺北市") || x.previousElementSibling?.tagName === "SELECT",
      );
      const a = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "臺北市"));
      return (
        a.value +
        "/" +
        [...document.querySelectorAll("select")].find(
          (x) => x !== a && x.id.toLowerCase().includes("t") && /區|鄉|鎮|市/.test(x.value),
        ).value
      );
    });
  const show = async (t) => console.log(t, await at(h), await at(w), await at(k));
  await show("預設");
  const ids = await h.evaluate(() => {
    const a = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "臺北市"));
    return a.id;
  });
  const wi = await w.evaluate(
    () => [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "臺北市")).id,
  );
  await h.selectOption("#" + ids, "高雄市");
  await sl(400);
  await show("主視窗選高雄");
  await w.evaluate(
    ([i]) => {
      const s = document.getElementById(i);
      s.value = "基隆市";
      s.onchange();
    },
    [wi],
  );
  await sl(400);
  await show("精靈選基隆");
  await h.selectOption("#" + ids, "臺北市");
  await sl(400);
  await show("主視窗選臺北");
  console.log("錯誤", errs);
  await b.close();
})();
