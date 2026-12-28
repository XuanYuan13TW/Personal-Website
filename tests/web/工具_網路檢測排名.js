// 網路檢測「誰在佔用網路」：打開幾秒就有數字，程式停止傳輸後幾秒內要離開第一名，切走再回來不會同時跑好幾輪
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:8813/";
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (n, v, x = "") => {
    console.log((v ? "OK " : "壞 ") + n, x);
    if (!v) bad++;
  };
  const p = await b.newPage({ viewport: { width: 917, height: 900 } });
  p.on("pageerror", (e) => ok("沒有錯誤", false, e.message));
  await p.addInitScript(() => {
    localStorage.zzNetCmp = "1"; // 舊版勾過「比照資源監視器」的人也要正常
    window.zzNetElevate = () => Promise.resolve(true);
    window.steam = 5e7;
    window.calls = 0;
    const mk = (name, rx, tx) => ({ name, pids: 1, conns: 2, udp: 0, remote: 1, rx, tx, localRx: 0, localTx: 0 });
    window.zzNetProcs = async () => {
      window.calls++;
      await new Promise((r) => setTimeout(r, 100));
      const procs = [mk("Discord", 5000, 9e5), mk("chrome", 2000, 2400), mk("steam", window.steam, window.steam / 50)];
      return { procs, stats: true, engine: "etw", helper: true, noLoop: true, local: true, nicRx: 5e7, nicTx: 1e6, elapsed: 2 };
    };
  });
  await p.goto(base + "tools/net-check/index.html");
  const names = () => p.$$eval("#procTable tr td:first-child", (a) => a.map((x) => x.firstChild.textContent.trim()));
  await p.waitForTimeout(5000);
  ok("5 秒內有數字，steam 第一", (await names())[0] === "steam", (await names()).join());
  await p.waitForTimeout(8000);
  await p.evaluate(() => (window.steam = 0));
  await p.waitForTimeout(8500);
  ok("停止 8 秒後 steam 掉到最後", (await names()).join() === "Discord,chrome,steam", (await names()).join());
  if (process.env.SHOT !== "0") await (await p.$("#who")).screenshot({ path: "/tmp/zz13-tests/net.png" });
  const n = await p.evaluate(async () => {
    for (let i = 0; i < 6; i++) document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 300));
    const c = window.calls;
    await new Promise((r) => setTimeout(r, 6500));
    return window.calls - c;
  });
  ok("切換多次後還是一輪", n <= 4, n);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
