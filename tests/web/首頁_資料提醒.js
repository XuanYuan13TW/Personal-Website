const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  await Promise.all(
    [
      ["最新", "目前已是最新內容", 1, "pixel"],
      ["失敗", "更新失敗，請確認網路，或程式所在資料夾可以寫入", 1, "normal"],
      ["有新版", "測試版有新內容，已更新，馬上重新開啟", 0, "pixel"],
      ["很舊的版本", null, 1, "normal"],
    ].map(async ([n, m, re, st]) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1366, height: 820 } });
      await c.addInitScript(
        ([m, s]) => {
          localStorage.zzStyle = s;
          window.openWidget = () => {};
          sessionStorage.n = +(sessionStorage.n || 0) + 1;
          if (m)
            window.zzCheckUpdate = () => {
              sessionStorage.c = +(sessionStorage.c || 0) + 1;
              setTimeout(() => onZZUpdate("檢查更新中…"), 50);
              setTimeout(() => onZZUpdate(m), 900);
            };
        },
        [m, st],
      );
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", e.message));
      await p.goto("http://localhost:8813/index.html");
      await p.waitForTimeout(1200);
      await p.click("#reloadFab");
      if (m) {
        await p.waitForTimeout(400);
        ok(n + " 檢查中", [await p.textContent(".zz-toast"), await p.isDisabled("#reloadFab")], ["檢查更新中…", true]);
        await p.waitForTimeout(900);
        ok(n + " 結果", await p.textContent(".zz-toast.show"), m);
        await p.screenshot({ path: TMP + "/rf-" + st + ".png" });
      }
      await p.waitForTimeout(4500);
      ok(n + " 重新整理、檢查次數", await p.evaluate(() => [+sessionStorage.n, +(sessionStorage.c || 0)]), [
        1 + re,
        m ? 1 : 0,
      ]);
      ok(n + " 按鈕恢復", await p.isDisabled("#reloadFab"), false);
    }),
  );
  await b.close();
})();
