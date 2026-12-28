// 桌布開啟時，工具要等天氣畫好、大小算好才顯示，顯示後不能再變大變小。網路慢或斷線也要顯示
const { SITE_URL } = require("./lib/paths");
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  for (const [name, w, h, net] of [
    ["筆電", 1536, 864, "正常"],
    ["小螢幕", 1366, 768, "正常"],
    ["大螢幕", 1920, 1080, "正常"],
    ["網路慢", 1536, 864, "慢"],
    ["斷線", 1536, 864, "斷"],
  ]) {
    const c = await b.newContext({
      serviceWorkers: "block",
      viewport: { width: w, height: h },
      screen: { width: w, height: h },
    });
    await c.route("**/data/*.json", async (r) => {
      if (net === "斷") return r.abort();
      if (net === "慢") await new Promise((ok) => setTimeout(ok, 1500));
      return r.continue();
    });
    await c.addInitScript((h) => {
      window.__zzWallpaper = true;
      window.zzMon = async () => ({ ready: true, cpu: { use: 22, temp: 50 }, gpus: [], mem: { use: 83 }, disks: [] });
      Object.defineProperty(screen, "availHeight", { get: () => h - 48 });
      localStorage.setItem("zzWallCfg", JSON.stringify({ img: "lib:tech-hex", side: "right", v: 1 }));
      window.seen = [];
      const look = () => {
        const row = document.querySelector(".widget-row");
        if (row && getComputedStyle(row).opacity !== "0") {
          const r = row.getBoundingClientRect();
          const k = [r.left, r.top, r.width, r.height].map(Math.round).join();
          if (seen[seen.length - 1] !== k) seen.push(k);
        }
        requestAnimationFrame(look);
      };
      look();
    }, h);
    const p = await c.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(SITE_URL + "index.html");
    await p.waitForTimeout(7500);
    const seen = await p.evaluate(() => window.seen);
    const bottom = await p.evaluate(() => document.querySelector(".widget-row").getBoundingClientRect().bottom);
    const ok = seen.length === 1 && bottom <= h - 48 && !errs.length;
    console.log(ok ? "好" : "壞", name, "顯示後的大小：" + seen.join(" → "), errs.join());
    await c.close();
  }
  await b.close();
})();
