const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    ["exe", "app", "web"].map(async (k) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: { width: k === "app" ? 390 : 1366, height: 820 },
      });
      await c.addInitScript((k) => {
        if (k === "exe") {
          window.openWidget = () => {};
          window.zzCheckUpdate = () => {};
        }
        if (k === "app")
          window.ZZ13App = new Proxy({ checkUpdate() {} }, { get: (t, n) => (n === "checkUpdate" ? t[n] : undefined) });
      }, k);
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", k, e.message));
      for (const u of ["index.html", "recommend.html"]) {
        await p.goto("http://localhost:8813/" + u);
        await p.waitForTimeout(900);
        console.log(
          k,
          u,
          await p.evaluate(() => [
            /一鍵更新/.test(document.body.innerText),
            !!document.querySelector(".nav-update"),
            typeof window.onZZUpdate,
            document.querySelectorAll(".zz-toast").length,
          ]),
        );
      }
    }),
  );
  await b.close();
})();
