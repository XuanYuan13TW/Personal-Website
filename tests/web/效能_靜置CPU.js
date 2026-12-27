// 整個瀏覽器（含繪圖程序）靜置時的 CPU，比較關掉哪個動畫有差
const { chromium } = require("playwright");
(async () => {
  const V = [
    ["目前", ""],
    ["不閃游標", "*::after{animation-name:none!important}"],
    ["不漂移", "html::before{animation:none!important}"],
    ["logo 故障也關", ".cyberpunk-text::before,.cyberpunk-text::after{animation:none!important}"],
    ["全關", "*,*::before,*::after{animation:none!important}"],
  ];
  const P = process.argv[2] || "toolkit.html";
  await Promise.all(
    [V.slice(0, 2), V.slice(2)].map(async (g) => {
      for (const [n, css] of g) {
        const b = await chromium.launch();
        const s = await b.newBrowserCDPSession();
        const p = await (
          await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } })
        ).newPage();
        await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
        await p.goto("http://localhost:8813/" + P);
        if (css) await p.addStyleTag({ content: css });
        await p.waitForTimeout(3000);
        const c = async () => (await s.send("SystemInfo.getProcessInfo")).processInfo.map((x) => [x.type, x.cpuTime]);
        const a = await c();
        await p.waitForTimeout(6000);
        const z = await c();
        console.log(
          P,
          n,
          z.map((q, i) => q[0] + " " + (((q[1] - (a[i] || [0, 0])[1]) / 6) * 100).toFixed(1) + "%").join("，"),
        );
        await b.close();
      }
    }),
  );
})();
