// 匯出匯入來回：手機 → 電腦 → 新手機，每一項都要一樣。node rt.js
const { chromium } = require("playwright");
const fs = require("fs");
const U = "http://localhost:8813/";
const D = {
  zzCalNotes: '{"2026-12-30":{"t":"繳費","b":"內容"}}',
  zzNotes: JSON.stringify({
    notes: [
      {
        id: "n1",
        title: "買東西",
        created: 1,
        updated: 2,
        pages: [{ text: "牛奶\n蛋", ink: "data:image/png;base64,iVBORw0KGgo=" }],
      },
    ],
  }),
  zzPeriod: JSON.stringify({ periods: [{ s: "2026-12-01", e: "2026-12-05" }] }),
  zzFuel: JSON.stringify({
    price: 30,
    auto: false,
    cur: "c1",
    cars: [{ id: "c1", name: "測試車", rec: [{ d: "2026-12-20", amt: 900, km: 400, g: 92, pr: 30 }] }],
  }),
  zzTheme: "blackgold",
  zzStyle: "normal",
  zzAnim: "tingni",
  zzSlogan: "測試標語",
  zzWallCfg: JSON.stringify({
    img: "custom",
    tint: "#112233",
    alpha: 30,
    show: { clock: 1, weather: 0, cal: 1, holiday: 1 },
    side: "left",
    per: { S: { img: "custom:S", tint: "#000000", alpha: 0 } },
    v: 5,
  }),
  wxCounty: "臺北市",
  wxTown: "中正區",
  "bill-splitter-v1": JSON.stringify({ people: ["甲", "乙"] }),
  "bill-quick": '{"a":1}',
  "bill-tab": "quick",
  "lucky-wheel-v1": JSON.stringify({ items: ["火鍋", "拉麵"] }),
  zzNetCmp: "1",
  solidWp: '{"c":"#123456"}',
  solidWpRecent: '["#123456"]',
};
const AL = {
  alarms: [
    { id: 1, h: 7, m: 30, on: true, days: [1, 2], label: "起床", sound: "ring_edm", snooze: 5 },
    { id: 2, h: 9, m: 0, on: true, days: [], label: "自訂", sound: "c_1.mp3", snooze: 0 },
  ],
  vol: 120,
  pin: false,
  banner: false,
  cdSound: "ring_bell",
  cdVol: 150,
  cdMute: true,
  sounds: [{ id: "c_1.mp3", name: "我的歌" }],
  skips: {},
};
const EMPTY = {
  alarms: [],
  vol: 80,
  pin: true,
  banner: true,
  cdSound: "notify",
  cdVol: 100,
  cdMute: false,
  sounds: [],
  skips: {},
};
(async () => {
  const b = await chromium.launch();
  const R = [];
  const ok = (n, v, x) => R.push((v ? "OK " : "壞 ") + n + (v ? "" : " " + JSON.stringify(x)));
  const er = [];
  const mk = async (kind, al) => {
    const c = await b.newContext({ acceptDownloads: true, serviceWorkers: "block" });
    await c.addInitScript(
      ([kind, al]) => {
        if (kind === "app") {
          const g = () => sessionStorage.__al || JSON.stringify(al);
          const log = (k, v) => {
            const o = JSON.parse(sessionStorage.__log || "{}");
            o[k] = v;
            sessionStorage.__log = JSON.stringify(o);
          };
          const real = {
            getAlarms: g,
            setAlarms: (j) => {
              const o = JSON.parse(g()),
                n = JSON.parse(j);
              ["alarms", "vol", "pin", "banner", "cdSound", "cdVol", "cdMute"].forEach((k) => {
                if (k in n) o[k] = n[k];
              });
              sessionStorage.__al = JSON.stringify(o);
              return g();
            },
            saveText: (t, n) => {
              sessionStorage.__out = t;
              return "下載/" + n;
            },
            timerState: () => "",
          };
          window.ZZ13App = new Proxy(real, {
            get: (t, k) =>
              t[k] ||
              (k === "then"
                ? undefined
                : (...a) => {
                    log(String(k), a[0] === undefined ? "" : String(a.join("|")).slice(0, 3000));
                    return "";
                  }),
          });
        }
        if (kind === "exe") {
          window.openWidget = () => {};
          window.zzSetLook = () => {};
        }
      },
      [kind, al],
    );
    const p = await c.newPage();
    p.on("pageerror", (e) => er.push(kind + " " + e.message));
    p.on("dialog", (d) => d.accept());
    await p.goto(U + "index.html", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(700);
    return p;
  };
  const exp = async (p, app) => {
    let dl;
    p.once("download", (d) => (dl = d));
    await p.evaluate(() => {
      location.hash = "#export";
    });
    await p.waitForTimeout(500);
    const list = await p.textContent("#cfgList");
    await p.click("#cfgExport");
    await p.waitForTimeout(500);
    const t = app ? await p.evaluate(() => sessionStorage.__out) : fs.readFileSync(await dl.path(), "utf8");
    await p.click("#cfgClose");
    return [t, list];
  };
  const imp = async (p, t) => {
    await p.setInputFiles("#cfgFile", { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from(t) });
    await p.waitForTimeout(300);
    await p
      .locator("button:visible", { hasText: /^匯入$/ })
      .last()
      .click();
    await p.waitForTimeout(500);
    const m = await p.textContent("#cfgMsg");
    await p.waitForTimeout(6200);
    return m;
  };
  const ls = (p) => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const same = (n, g, w) => {
    const miss = Object.keys(w).filter((k) => g[k] !== w[k]);
    ok(
      n + " " + Object.keys(w).length + " 項",
      !miss.length,
      miss.map((k) => [k, g[k]]),
    );
  };
  const wallOf = (p) =>
    p.evaluate(async () => {
      const f = async (k) => {
        const x = await zzWallImg.get(k);
        return x
          ? [
              x.type,
              x.size,
              [...new Uint8Array(await x.arrayBuffer())].reduce((a, c) => (a * 31 + c) >>> 0, 7),
            ].join()
          : "沒有";
      };
      const r = [await f(), await f("custom:S")];
      return r.includes("沒有") || r[0] === r[1] ? "" : r.join("|");
    });
  // 程式碼裡每個鍵都有測到
  const [A, PC, B, C] = await Promise.all([mk("app", AL), mk("exe"), mk("app", EMPTY), mk("web")]);
  await A.evaluate((D) => Object.entries(D).forEach(([k, v]) => localStorage.setItem(k, v)), D);
  await A.reload();
  await A.waitForTimeout(800);
  const [t1, l1] = await exp(A, true);
  console.log("手機清單：" + l1);
  ok("清單沒有「其他工具設定」", !l1.includes("其他工具設定"), l1);
  ok("提醒音檔", l1.includes("音檔不會匯出"), l1);
  const m1 = await imp(PC, t1);
  console.log("電腦：" + m1);
  same("手機→電腦", await ls(PC), { ...D, zzCdSound: '{"sound":"ring_bell","vol":150,"mute":true}' });
  // 電腦上放自訂桌布圖
  await PC.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 900;
    const x = c.getContext("2d");
    for (let i = 0; i < 900; i++) {
      x.fillStyle = `hsl(${(i * 7) % 360} 70% ${20 + (i % 50)}%)`;
      x.fillRect((i * 137) % 1600, (i * 71) % 900, 220, 90);
    }
    await zzWallImg.put(await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)));
    x.fillStyle = "#0f0";
    x.fillRect(0, 0, 800, 900);
    await zzWallImg.put(await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)), "custom:S");
  });
  const w = await wallOf(PC),
    [t2, l2] = await exp(PC);
  console.log("電腦清單：" + l2, "檔案 KB", t2.length >> 10);
  ok("電腦清單有圖和鬧鐘", l2.includes("自訂桌布圖片") && l2.includes("鬧鐘"), l2);
  const [m3] = await Promise.all([imp(B, t2), imp(C, t2)]);
  console.log("新手機：" + m3);
  const g = await ls(B);
  same("電腦→新手機", g, D);
  same("電腦→瀏覽器", await ls(C), D);
  ok("圖片一樣（新手機、瀏覽器）", w && w === (await wallOf(B)) && w === (await wallOf(C)), w);
  const al = await B.evaluate(() => JSON.parse(ZZ13App.getAlarms()));
  ok(
    "鬧鐘時間、星期、名稱、貪睡、音量",
    JSON.stringify(al.alarms) === JSON.stringify([AL.alarms[0], { ...AL.alarms[1], sound: "ring_piano" }]) &&
      al.vol === 120 &&
      al.pin === false &&
      al.banner === false,
    al,
  );
  ok("倒數鈴聲", al.cdSound === "ring_bell" && al.cdVol === 150 && al.cdMute === true, al);
  ok("音檔提醒", m3.includes("1 個鬧鐘"), m3);
  const lg = await B.evaluate(() => JSON.parse(sessionStorage.__log || "{}"));
  console.log("交給手機：" + Object.keys(lg).join(","));
  ok(
    "月曆備註、天氣、筆記、日記提醒、配色、風格都有交給手機",
    /繳費/.test(lg.setCalNotes) &&
      /臺北市/.test(lg.setWeatherPlace) &&
      /買東西/.test(lg.saveNotes) &&
      /next/.test(lg.setPeriodRemind) &&
      lg.setTheme === "blackgold" &&
      lg.setStyle === "normal",
    lg,
  );
  // 同一支手機匯回：音檔還在就不能被換掉
  const m4 = await imp(A, t1);
  const a2 = await A.evaluate(() => JSON.parse(ZZ13App.getAlarms()));
  ok("匯回原手機，自訂音檔保留", a2.alarms[1].sound === "c_1.mp3" && !m4.includes("晨光鋼琴"), [
    a2.alarms[1],
    m4,
  ]);
  // 純電腦檔（沒鬧鐘）到手機：只換倒數鈴聲，鬧鐘不動
  await imp(
    A,
    JSON.stringify({ kind: "設定檔", data: { zzCdSound: '{"sound":"notify","vol":60,"mute":false}' } }),
  );
  const a3 = await A.evaluate(() => JSON.parse(ZZ13App.getAlarms()));
  ok("電腦檔不會清掉手機鬧鐘", a3.alarms.length === 2 && a3.cdVol === 60 && a3.cdSound === "notify", a3);
  // 逛過各工具，資料還在
  for (const u of [
    "tools/quick-notes/index.html",
    "tools/fuel/index.html",
    "tools/period-diary/index.html",
    "tools/bill-splitter/index.html",
    "tools/lucky-wheel/index.html",
    "tools/alarm/index.html",
  ]) {
    await B.goto(U + u, { waitUntil: "domcontentloaded" });
    await B.waitForTimeout(200);
  }
  const z = await ls(B);
  ok(
    "逛過工具後筆記、加油、日記還在",
    /牛奶/.test(z.zzNotes) &&
      /測試車/.test(z.zzFuel) &&
      /"amt":900/.test(z.zzFuel) &&
      /2026-12-01/.test(z.zzPeriod),
    [z.zzNotes, z.zzFuel, z.zzPeriod],
  );
  console.log(R.join("\n"));
  console.log("錯誤", er);
  await b.close();
})();
