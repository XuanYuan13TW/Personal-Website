// 電腦監控：桌布的矮長方形和十三工具裡的頁面（模擬電腦版）
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const U = "http://localhost:8813/";
const SNAP = {
  ready: true, cost: 3.2, board: "ASUSTeK COMPUTER INC. TUF GAMING B550M-PLUS",
  cpu: { name: "AMD Ryzen 5 5600X 6-Core Processor", cores: 6, threads: 12, use: 12, temp: null, watt: null },
  gpus: [{ name: "NVIDIA GeForce RTX 3060", mb: 12115, use: 34, temp: 83, watt: 96 }, { name: "Intel(R) UHD Graphics 770", mb: 128, use: 1, temp: null, watt: null }],
  mem: { use: 47, totalMB: 32691, usedMB: 15300, modules: [{ maker: "Kingston", part: "KF3600C16D4/16GX", slot: "DIMM_A2", type: "DDR4", mb: 16384, speed: 3600 }, { maker: "", part: "<img src=x onerror=boom()>", slot: "DIMM_B2", type: "DDR4", mb: 16384, speed: 0 }] },
  disks: [{ name: "Samsung SSD 970 EVO Plus 1TB", gb: 1000, kind: "SSD", letters: "C:", use: 3, temp: 41 }, { name: "WDC WD40EZAZ", gb: 4001, kind: "HDD", letters: "D: E:", use: 22, temp: null }],
  cpuTemp: { state: "off", why: "" },
  fans: { state: "off", list: null },
  conf: { system: "", boardVersion: "Rev X.0x", bios: "American Megatrends Inc. 3607", biosDate: "03/18/2024", os: "Windows 11 Pro 25H2", net: ["Realtek PCIe 2.5GbE Family Controller", "Intel(R) Wi-Fi 6 AX200 160MHz"], sound: ["Realtek(R) Audio"], screens: [{ name: "DELL U2722D", w: 2560, h: 1440, inch: 27 }, { name: "<img src=x>", w: 1920, h: 1080, inch: 0 }] },
  procs: [["chrome.exe", "Google Chrome", 21, 3.2, 4.5, 2100, 2500000], ["game.exe", "<b>遊戲</b>", 1, 28.4, 71, 6144, 0], ["a.exe", "a", 1, 0, 0, 40, 5000]]
    .concat(Array.from({ length: 30 }, (_, i) => ["p" + i + ".exe", "背景程式" + i, 1, 0, 0, i, 0])).map(([exe, name, n, cpu, gpu, mb, io]) => ({ exe, name, n, cpu, gpu, mb, io })),
};
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v), JSON.stringify(v) === JSON.stringify(w) ? "" : "要 " + JSON.stringify(w));
  const open = async (st, W, H, wall, extra) => {
    const c = await b.newContext({ serviceWorkers: "block", viewport: { width: W, height: H } });
    await c.addInitScript(([s, snap, wall, extra]) => {
      localStorage.zzStyle = s;
      if (extra) localStorage.zzWallCfg = JSON.stringify(extra);
      window.__s = snap; window.__n = 0; window.__full = [];
      if (wall === "old") { window.__zzWallpaper = true; return; }
      window.zzFans = async () => JSON.parse(JSON.stringify(window.__s.fans));
      window.zzMon = async f => { window.__n++; window.__full.push(f); return JSON.parse(JSON.stringify(window.__s)); };
      if (wall) window.__zzWallpaper = true;
      else {
        window.zzUsage = async () => ({}); window.openWidget = () => {}; window.zzWallState = async () => true; window.zzWallToggle = async () => true;
        window.zzCpuTemp = async on => { (window.__sw = window.__sw || []).push(on); return window.__yes !== false; };
      }
    }, [st, SNAP, wall, extra]);
    const p = await c.newPage();
    p.on("pageerror", e => console.log("錯", e.message));
    p.on("dialog", d => { console.log("錯 跳出視窗"); d.dismiss(); });
    return p;
  };
  const vals = p => p.locator(".pc-mon b").allTextContents();
  const SHOW = ["12%", "34%", "47%", "22%", "—", "83°C", "—", "41°C"];

  await Promise.all([
    ...[["pixel", 1920, 1080], ["normal", 1920, 1080], ["pixel", 1366, 768], ["normal", 2560, 1440], ["normal", 1080, 1920], ["pixel", 3440, 1440], ["normal", 1100, 700]].map(async ([st, W, H]) => {
      for (const side of ["center", "left", "right"]) {
        const p = await open(st, W, H, true, { side }), T = [st, W, side].join(" ") + " ";
        await p.goto(U + "index.html"); await p.waitForTimeout(4200);
        ok(T + "數字", await vals(p), SHOW);
        const q = await p.evaluate(() => {
          const r = document.querySelector(".pc-mon").getBoundingClientRect(), o = [...document.querySelectorAll(".left-col,.cal-col")].map(x => x.getBoundingClientRect());
          const L = Math.min(...o.map(x => x.left)), R = Math.max(...o.map(x => x.right));
          return [r.bottom <= innerHeight, r.left >= 0 && r.right <= innerWidth, r.top >= Math.max(...o.map(x => x.bottom)) - 1, r.width > r.height * 5, Math.abs(r.left - L) < 3 && Math.abs(r.right - R) < 3,
            [...document.querySelectorAll(".pm-cell b,.pm-cell span,.pm-half .sw-title")].every(e => e.scrollWidth <= e.clientWidth + 1), Math.round(o[0].top) === Math.round(o[1].top)];
        });
        ok(T + "沒超出、在下面、矮長方、對齊、字沒切、兩欄並排", q, [true, true, true, true, true, true, true]);
        await p.screenshot({ path: `${TMP}/mon-${st}${W}-${side}.png` });
        await p.context().close();
      }
    }),
    ...[["pixel", 1920, 1080], ["normal", 1366, 768], ["normal", 1100, 700]].map(async ([st, W, H]) => {   // 今天有備註，月曆比較高
      const p = await open(st, W, H, true);
      await p.addInitScript(() => { const d = new Date(), z = n => String(n).padStart(2, "0"); localStorage.zzCalNotes = JSON.stringify({ [d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate())]: { t: "回診拿藥順便去郵局寄包裹還有買牛奶", b: "下午三點前\n帶健保卡" } }); });
      await p.goto(U + "index.html"); await p.waitForTimeout(4200);
      ok(`${st} ${W} 有備註也沒超出`, await p.evaluate(() => [document.querySelector(".wall-memo").offsetHeight > 0, document.querySelector(".pc-mon").getBoundingClientRect().bottom <= innerHeight]), [true, true]);
      await p.screenshot({ path: `${TMP}/mon-memo-${st}${W}.png` });
      await p.context().close();
    }),
    (async () => {   // 省效能
      const p = await open("normal", 1920, 1080, true);
      await p.goto(U + "index.html"); await p.waitForTimeout(1500);
      await p.evaluate(() => { window.__m = 0; new MutationObserver(l => { window.__m += l.length; }).observe(document.querySelector(".pc-mon"), { subtree: true, childList: true, characterData: true, attributes: true }); window.__n = 0; });
      await p.waitForTimeout(6500);
      ok("數字沒變就不動畫面", await p.evaluate(() => window.__m), 0);
      ok("3 秒一次", await p.evaluate(() => window.__n), 2);
      ok("桌布不讀瓦數", await p.evaluate(() => window.__full.includes(true)), false);
      await p.evaluate(() => { window.__zzPause = true; window.__n = 0; }); await p.waitForTimeout(6500);
      ok("被蓋住不讀", await p.evaluate(() => window.__n), 0);
      await p.evaluate(() => { window.__zzPause = false; window.__s.cpu.use = 100; window.__s.cpu.temp = 91; window.__s.disks = []; window.__s.gpus = []; }); await p.waitForTimeout(3300);
      ok("恢復後更新，沒顯示卡和硬碟", await vals(p), ["100%", "—", "47%", "—", "91°C", "—", "—", "—"]);
      await p.evaluate(() => { localStorage.zzWallCfg = JSON.stringify({ show: { mon: 0 }, v: 5 }); }); await p.waitForTimeout(3300);
      await p.evaluate(() => { window.__n = 0; }); await p.waitForTimeout(3300);
      ok("面板關掉就收起來也不讀", await p.evaluate(() => [document.querySelector(".pc-mon").offsetWidth, window.__n]), [0, 0]);
      const o = await open("normal", 1920, 1080, "old");
      await o.goto(U + "index.html"); await o.waitForTimeout(1500);
      ok("舊版電腦版沒有這塊", await o.locator(".pc-mon").count(), 0);
    })(),
    (async () => {   // 首頁：不出現長方形，選單和面板有選項
      const p = await open("normal", 1366, 900, false);
      await p.goto(U + "index.html"); await p.waitForTimeout(1200);
      ok("主視窗首頁沒有長方形", await p.locator(".pc-mon").count(), 0);
      await p.click("#fabMain"); await p.waitForTimeout(500); ok("十三工具有電腦監控", await p.locator('#fabItems a[aria-label="電腦監控"]').isVisible(), true);
      await p.waitForTimeout(400); await p.screenshot({ path: `${TMP}/mon-menu.png` });
      await p.keyboard.press("Escape"); await p.click("#wallBtn"); await p.waitForTimeout(300);
      ok("面板有選項", (await p.locator("#wpTools label").allTextContents()).map(x => x.trim()), ["時間", "天氣", "月曆", "連假預告", "溫度與耗能"]);
      await p.click("#wpTools label >> nth=4");
      ok("取消後存起來", await p.evaluate(() => JSON.parse(localStorage.zzWallCfg).show.mon), 0);
    })(),
    ...[["pixel", 1100], ["normal", 1100], ["normal", 390]].map(async ([st, W]) => {
      const p = await open(st, W, 1000, false), T = st + W + " ";
      await p.goto(U + "tools/pc-monitor/index.html"); await p.waitForTimeout(700);
      const fig = id => p.locator(`#${id} b`).allTextContents();
      ok(T + "CPU", await fig("cpu"), ["12%", "—"]);
      ok(T + "顯示卡", await fig("gpu"), ["34%", "83°C", "1%", "—"]);
      ok(T + "記憶體和硬碟", [await fig("mem"), await fig("disk")], [["47%", "—"], ["3%", "41°C", "22%", "—"]]);
      ok(T + "型號", await p.locator(".name").evaluateAll(l => l.map(e => e.childNodes[0].textContent)), ["AMD Ryzen 5 5600X 6-Core Processor", "NVIDIA GeForce RTX 3060", "Intel(R) UHD Graphics 770", "32 GB・DDR4・2 條", "Samsung SSD 970 EVO Plus 1TB", "WDC WD40EZAZ"]);
      ok(T + "奇怪的型號當文字", await p.locator("#mods img").count(), 0);
      ok(T + "沒有左右捲動", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.screenshot({ path: `${TMP}/mon-page-${st}${W}.png`, fullPage: true });
      const row = i => p.locator("#procs tr").nth(i).locator("td").allTextContents(), top3 = async () => [(await row(0))[0], (await row(1))[0], (await row(2))[0]];
      ok(T + "程式照 CPU 排", [await row(0), await row(1)], [["<b>遊戲</b>", "28.4%", "71.0%", "6.0 GB", "0"], ["Google Chrome（21）", "3.2%", "4.5%", "2.1 GB", "2.4 MB/s"]]);
      await p.click('.procs [data-k="io"]');
      ok(T + "照硬碟排", await top3(), ["Google Chrome（21）", "a", "<b>遊戲</b>"]);
      ok(T + "先列 10 個", [await p.locator("#procs tr").count(), await p.locator("#more").textContent()], [10, "全部顯示（33）"]);
      await p.click("#more"); ok(T + "全部", await p.locator("#procs tr").count(), 33);
      await p.waitForTimeout(3300); ok(T + "更新後排序和展開還在", [await top3(), await p.locator("#procs tr").count()], [["Google Chrome（21）", "a", "<b>遊戲</b>"], 33]);
      await p.click("#more"); ok(T + "收起來", await p.locator("#procs tr").count(), 10);
      ok(T + "程式表沒有左右捲動", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.screenshot({ path: `${TMP}/mon-page-${st}${W}.png`, fullPage: true });
      // CPU 溫度：按否、按是、好了、失敗、移除
      await p.evaluate(() => { window.__yes = false; }); await p.click("#ct .btn"); await p.waitForTimeout(300);
      ok(T + "按否回到原樣", await p.locator("#ct .btn").isEnabled(), true);
      await p.evaluate(() => { window.__yes = true; }); await p.click("#ct .btn"); await p.waitForTimeout(300);
      ok(T + "安裝中", (await p.locator("#ct").textContent()).includes("正在下載"), true);
      await p.evaluate(() => { Object.assign(window.__s.cpu, { temp: 56, watt: 41 }); window.__s.cpuTemp = { state: "on", why: "" }; }); await p.waitForTimeout(3200);
      ok(T + "有溫度和瓦數", [await fig("cpu"), await p.locator("#cpu .w").textContent()], [["12%", "56°C"], "目前 41 瓦"]);
      await p.click('#ct [data-on="0"]'); await p.waitForTimeout(300);
      ok(T + "移除中", await p.locator("#ct").textContent(), "正在移除…");
      await p.evaluate(() => { Object.assign(window.__s.cpu, { temp: null, watt: null }); window.__s.cpuTemp = { state: "off", why: "" }; }); await p.waitForTimeout(3200);
      ok(T + "移除完", await p.locator('#ct [data-on="1"]').count(), 1);
      await p.evaluate(() => { window.__s.cpuTemp = { state: "fail", why: "這顆 CPU 不支援" }; }); await p.waitForTimeout(3200);
      ok(T + "失敗說明", (await p.locator("#ct").textContent()).includes("這顆 CPU 不支援"), true);
      ok(T + "叫了哪些", await p.evaluate(() => window.__sw), [true, true, false]);
      // 風扇
      const fan = async set => { await p.evaluate(v => Object.assign(window.__s, v), set); await p.waitForTimeout(3200); };
      const list = () => p.locator("#fans li").allTextContents();
      ok(T + "沒開時說明", [await list(), (await p.locator("#fanNote").textContent()).includes("要按上面的")], [[], true]);
      await fan({ fans: { state: "old", list: null }, gpus: [{ ...SNAP.gpus[0], fanPct: 0 }, { ...SNAP.gpus[1], fan: 1450 }] });
      ok(T + "顯示卡風扇", await list(), ["顯示卡 NVIDIA GeForce RTX 3060停轉", "顯示卡 Intel(R) UHD Graphics 7701,450 轉"]);
      await p.click("#fanUp"); await p.waitForTimeout(200);
      ok(T + "舊的小程式按更新", await p.evaluate(() => window.__sw.at(-1)), true);
      await fan({ gpus: SNAP.gpus, fans: { state: "on", list: [{ no: 1, rpm: 0, cpu: false }, { no: 2, rpm: 1234, cpu: true }] } });
      ok(T + "主機板風扇", [await list(), await p.locator("#fanUp").count()], [["主機板風扇接頭 1停轉", "主機板風扇接頭 2（多半是 CPU）1,234 轉"], 0]);
      await fan({ fans: { state: "on", laptop: true, list: [{ no: 1, name: "CPU 風扇", rpm: 2450, cpu: false }, { no: 2, name: "顯示卡風扇", rpm: 0, cpu: false }] } });
      ok(T + "筆電風扇", [await list(), await p.locator("#fanNote").textContent()], [["CPU 風扇2,450 轉", "顯示卡風扇停轉"], "轉速是每分鐘幾轉。"]);
      await p.evaluate(() => { window.__s.fans.list[0].rpm = 2600; }); await p.waitForTimeout(1300);
      ok(T + "風扇每秒更新", (await list())[0], "CPU 風扇2,600 轉");
      ok(T + "主機板", [await p.locator("#board").textContent(), await p.locator("#boardMore li").allTextContents()], [SNAP.board, ["版本Rev X.0x", "BIOSAmerican Megatrends Inc. 3607・2024/03/18"]]);
      ok(T + "其他配置", await p.locator("#rest li").allTextContents(), ["作業系統Windows 11 Pro 25H2", "螢幕 1DELL U2722D・2560 × 1440・27 吋", "螢幕 2<img src=x>・1920 × 1080", "網路卡 1Realtek PCIe 2.5GbE Family Controller", "網路卡 2Intel(R) Wi-Fi 6 AX200 160MHz", "音效Realtek(R) Audio"]);
      ok(T + "風扇和配置沒有左右捲動", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.screenshot({ path: `${TMP}/mon-conf-${st}${W}.png`, fullPage: true });
      await p.evaluate(() => { delete window.__s.fans; delete window.__s.conf; }); await p.waitForTimeout(3200);
      ok(T + "4.21 沒有風扇資料也正常", await p.evaluate(() => [document.getElementById("fanBox").hidden, document.getElementById("restBox").hidden, document.querySelector("#cpu b").textContent]), [true, true, "12%"]);
    }),
    (async () => {
      const c = await b.newContext({ serviceWorkers: "block" }), p = await c.newPage();
      await p.goto(U + "tools/pc-monitor/index.html"); await p.waitForTimeout(400);
      ok("網頁版說明", (await p.locator("#app").textContent()).includes("僅限電腦版"), true);
    })(),
  ]);
  await b.close();
})();
