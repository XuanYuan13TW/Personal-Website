const { SITE_URL } = require("./lib/paths");
const { chromium } = require("playwright");
const base = SITE_URL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ serviceWorkers: "block", acceptDownloads: true })).newPage();
  const er = [];
  p.on("pageerror", (e) => er.push(e.message));
  await p.goto(base + "tools/qr-code/index.html");
  const rd = async () => {
    await sleep(500);
    const [d] = await Promise.all([p.waitForEvent("download"), p.evaluate(() => downloadQR("png"))]);
    const f = await d.path();
    await p.setInputFiles("#scan-file-input", {
      name: "q.png",
      mimeType: "image/png",
      buffer: require("fs").readFileSync(f),
    });
    await sleep(900);
    return p.evaluate(() => document.getElementById("decoded-text").value);
  };
  const type = async (t) => p.evaluate((t) => document.querySelector('.type-btn[data-type="' + t + '"]').click(), t);
  const set = (o) =>
    p.evaluate((o) => {
      for (const k in o) document.getElementById(k).value = o[k];
      updateQR();
    }, o);
  await type("text");
  for (const t of ["測試中文，標點。", "emoji 😀 é ñ", "12345", "ABC123", "中".repeat(300)]) {
    await set({ "f-text": t });
    const g = await rd();
    console.log("文字", t.slice(0, 12), g === t ? "OK" : "錯：" + g.slice(0, 30));
  }
  await type("wifi");
  await set({ "f-wifi-ssid": "我家,2F", "f-wifi-pass": "a;b" });
  console.log("wifi", await rd());
  await type("vcard");
  await set({ "f-vc-ln": "王", "f-vc-fn": "小明", "f-vc-org": "A,B;C" });
  console.log("vcard", JSON.stringify(await rd()));
  await type("calendar");
  await set({
    "f-cal-title": "聚餐, 火鍋",
    "f-cal-sd": "2026-12-31",
    "f-cal-st": "18:00",
    "f-cal-desc": "第一行\n第二行",
  });
  console.log("cal", JSON.stringify(await rd()));
  await type("text");
  await set({ "f-text": "中" }).catch(() => {});
  await p.evaluate(() => {
    document.getElementById("f-text").value = "中".repeat(2000);
    try {
      updateQR();
    } catch (e) {
      console.log(e);
      window.X = String((e && e.message) || e);
    }
  });
  await sleep(600);
  console.log(
    "太長",
    await p.evaluate(() =>
      [
        window.X,
        document.getElementById("qr-preview").innerText,
        document.querySelectorAll("#qr-preview canvas, #qr-preview svg").length,
      ].join("|"),
    ),
    er.join("|"),
  );
  await b.close();
})();
