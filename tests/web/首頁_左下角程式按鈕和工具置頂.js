// 首頁左下角程式按鈕、工具包星星
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const U = "http://localhost:8813/";
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, x) => console.log(v ? "OK" : "壞", n, v ? "" : JSON.stringify(x));
  const mk = async (kind, st, vp) => {
    const c = await b.newContext({
      serviceWorkers: "block",
      viewport: vp,
      isMobile: kind === "app",
      hasTouch: kind === "app",
    });
    await c.addInitScript(
      ([k, s]) => {
        localStorage.zzStyle = s;
        window.__r = "missing";
        window.__log = [];
        if (k === "exe") {
          window.openWidget = () => {};
          window.zzWallState = async () => true;
          window.zzWallToggle = async () => true;
          window.zzOpenApp = async (x) => {
            __log.push("open " + x);
            return __r;
          };
          window.zzGetApp = async (x) => {
            __log.push("get " + x);
          };
          addEventListener("DOMContentLoaded", () => {
            if (!/index|trial|\/$/.test(location.pathname)) return;
            const e = document.createElement("button");
            e.id = "openWidgetBtn";
            e.textContent = "🧩 開啟桌面精靈";
            e.style.cssText =
              "position:fixed;left:20px;bottom:24px;z-index:9999;padding:10px 16px;border:1px solid;background:rgba(6,14,26,.88);color:#F5DEB3;font:700 14px Arial;letter-spacing:.06em";
            document.body.appendChild(e);
          });
        }
        if (k === "app")
          window.ZZ13App = new Proxy(
            {
              openCleaner: () => {
                __log.push("open");
                return __r;
              },
              getCleaner: () => {
                __log.push("get");
              },
              timerState: () => "",
            },
            { get: (t, q) => t[q] || (q === "then" ? undefined : () => "") },
          );
        if (k === "oldapp")
          window.ZZ13App = new Proxy(
            {},
            { get: (t, q) => (q === "then" || q === "openCleaner" ? undefined : () => "") },
          );
      },
      [kind, st],
    );
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(kind + st + " 錯誤 " + e.message, false));
    return p;
  };
  await Promise.all(
    ["pixel", "normal"].flatMap((st) =>
      [
        ["exe", { width: 1280, height: 800 }],
        ["app", { width: 390, height: 800 }],
      ].map(async ([k, vp]) => {
        const p = await mk(k, st, vp),
          T = k + " " + st + " ";
        await p.goto(U + "index.html", { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(900);
        const names = () => p.$$eval(".other-app", (l) => l.map((x) => x.textContent).join());
        ok(
          T + "按鈕",
          (await names()) === (k === "exe" ? "🔊 十三震天響,🧹 清理電腦垃圾" : "🧹 清理手機垃圾"),
          await names(),
        );
        const box = await p.$$eval(".other-app,#wallBtn,#openWidgetBtn,#fabMain,#backToTop", (l) =>
          l.map((x) => {
            const r = x.getBoundingClientRect();
            return [x.id || x.textContent, r.left, r.top, r.right, r.bottom];
          }),
        );
        ok(
          T + "不重疊、不出界",
          !box.some(
            (a, i) =>
              a[1] < 0 ||
              a[3] > vp.width ||
              box.some(
                (q, j) =>
                  i < j &&
                  !(
                    (/fabMain/.test(a[0]) && /backTo/.test(q[0])) ||
                    (/fabMain/.test(q[0]) && /backTo/.test(a[0]))
                  ) &&
                  a[1] < q[3] &&
                  q[1] < a[3] &&
                  a[2] < q[4] &&
                  q[2] < a[4],
              ),
          ),
          box,
        );
        await p.screenshot({ path: `${TMP}/oa-${k}-${st}.png` });
        const B = p.locator(".other-app").last(),
          key = k === "exe" ? " cleaner" : "";
        const txt = () => B.textContent();
        await B.click();
        await p.waitForTimeout(80);
        ok(T + "沒裝先問", (await txt()).includes("再點一次"), await txt());
        await B.click();
        await p.waitForTimeout(80);
        const lg = await p.evaluate(() => __log.join());
        ok(T + "第二下才下載", lg === `open${key},get${key}` && (await B.isDisabled()), lg);
        await p.evaluate((k) => onZZApp(k, "下載中 40%", false), k === "exe" ? "cleaner" : "phone");
        ok(T + "進度", (await txt()) === "下載中 40%", 0);
        await p.evaluate((k) => onZZApp(k, "已安裝，正在打開", true), k === "exe" ? "cleaner" : "phone");
        await p.waitForTimeout(5200);
        ok(T + "變回原名、能再按", (await txt()).includes("清理") && !(await B.isDisabled()), await txt());
        await p.evaluate(() => {
          __r = "opened";
          __log.length = 0;
        });
        await B.click();
        await p.waitForTimeout(80);
        ok(
          T + "有裝直接開",
          (await txt()).includes("清理") && (await p.evaluate(() => __log.length)) === 1,
          0,
        );
        await p.evaluate(() => {
          __r = "missing";
        });
        await B.click();
        await p.waitForTimeout(8200);
        ok(T + "8 秒沒按就取消", (await txt()).includes("清理"), 0);
      }),
    ),
  );
  // 電腦版 4.20：自己選資料夾、右鍵選單
  for (const st of ["pixel", "normal"]) {
    const p = await mk("exe", st, { width: 1280, height: 800 }),
      T = st + " 選位置 ";
    await p.addInitScript(() => {
      window.__w = { path: "", old: false };
      window.zzAppWhere = async () => __w;
      window.zzAppShow = async (x) => {
        __log.push("show " + x);
      };
      window.zzAppMove = async (x) => {
        __log.push("move " + x);
      };
    });
    await p.goto(U + "index.html", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(700);
    const B = p.locator(".other-app").last(),
      M = p.locator(".oa-menu"),
      log = () => p.evaluate(() => __log.splice(0).join());
    await B.click();
    await p.waitForTimeout(80);
    ok(T + "沒裝先問", (await B.textContent()).includes("選資料夾"), await B.textContent());
    await B.click();
    ok(T + "第二下叫出選資料夾", (await log()) === "open cleaner,get cleaner" && (await B.isDisabled()), 0);
    await p.evaluate(() => onZZApp("cleaner", "沒有選資料夾，已取消", true));
    await p.waitForTimeout(5200);
    ok(T + "取消後變回來", (await B.textContent()).includes("清理") && !(await B.isDisabled()), 0);
    await B.click({ button: "right" });
    ok(T + "沒裝的選單", (await M.textContent()) === "還沒安裝⬇ 選資料夾並下載", await M.textContent());
    await p.keyboard.press("Escape");
    ok(T + "Esc 關掉", !(await M.count()), 0);
    await p.evaluate(() => {
      __r = "opened";
      __w = { path: "C:\\Users\\某人\\AppData\\Local\\ZhaiZhaiZai13\\apps\\垃圾清理工具.exe", old: true };
    });
    await B.click();
    await p.waitForTimeout(80);
    ok(T + "舊位置會提醒", (await B.textContent()).includes("右鍵"), await B.textContent());
    await B.click({ button: "right" });
    const r = await M.boundingBox(),
      q = await B.boundingBox();
    ok(T + "選單在畫面裡、在按鈕上面", r.x >= 0 && r.x + r.width <= 1280 && r.y >= 0 && r.y + r.height <= q.y, r);
    await p.screenshot({ path: `${TMP}/oa-menu-${st}.png` });
    await M.locator("button").first().click();
    await B.click({ button: "right" });
    await M.locator("button").last().click();
    ok(T + "打開資料夾、搬移", (await log()).endsWith("show cleaner,move cleaner") && (await B.isDisabled()), 0);
    await p.evaluate(() => onZZApp("cleaner", "已搬好", true));
    await p.locator(".other-app").first().click({ button: "right" });
    await p.mouse.click(640, 200);
    ok(T + "點旁邊關掉", !(await M.count()), 0);
  }
  for (const k of ["web", "oldapp"]) {
    const p = await mk(k, "pixel", { width: 390, height: 800 });
    await p.goto(U + "index.html", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(500);
    ok(k + " 不顯示", !(await p.$(".other-app")), 0);
  }
  // 星星
  await Promise.all(
    [
      ["pixel", 1280],
      ["normal", 390],
      ["normal", 1280],
      ["pixel", 390],
    ].map(async ([st, w]) => {
      const p = await mk("web", st, { width: w, height: 900 }),
        T = st + w + " ";
      await p.goto(U + "toolkit.html", { waitUntil: "load" });
      await p.waitForTimeout(700);
      const ord = () =>
        p.$$eval("#toolGrid > *", (l) =>
          l.map((x) =>
            x.matches(".tool-cat")
              ? "#" + x.textContent.trim()
              : x.querySelector(".tool-card-title").textContent.slice(0, 4),
          ),
        );
      const o0 = await ord();
      ok(T + "分類開頭、沒有置頂", o0[0] === "#檔案和圖片" && !o0.includes("#★ 置頂"), o0);
      const star = (t) => p.locator(".tool-card", { hasText: t }).locator(".fav-star");
      await star("隨手筆記").click();
      await star("匯率換算器").click();
      let o = await ord();
      ok(
        T + "照按的順序置頂",
        o.slice(0, 4).join() === "#★ 置頂,隨手筆記,匯率換算,#檔案和圖片" && o.length === o0.length + 1,
        o.slice(0, 4),
      );
      ok(T + "沒有打開工具", p.url().endsWith("toolkit.html"), p.url());
      await p.reload();
      await p.waitForTimeout(500);
      ok(T + "重開記得", (await ord()).slice(0, 3).join() === "#★ 置頂,隨手筆記,匯率換算", 0);
      await p.evaluate(() => scrollTo(0, 0));
      await p.screenshot({ path: `${TMP}/fav-${st}${w}.png` });
      const cover = await p.$$eval(".tool-card", (l) =>
        l
          .filter((c) => {
            const s = c.querySelector(".fav-star").getBoundingClientRect(),
              R = document.createRange();
            R.selectNodeContents(c.querySelector(".tool-card-title"));
            return [...R.getClientRects()].some(
              (t) => t.right > s.left + 8 && t.left < s.right && t.top < s.bottom - 8 && t.bottom > s.top,
            );
          })
          .map((c) => c.textContent.trim().slice(0, 20)),
      );
      ok(T + "星星不壓到字", !cover.length, cover);
      await p.fill("#toolSearch", "筆記");
      await p.waitForTimeout(80);
      ok(
        T + "搜尋照常、沒有空標題",
        (await p.$$eval("#toolGrid > *", (l) => {
          const s = l.filter((x) => getComputedStyle(x).display !== "none").map((x) => x.matches(".tool-cat"));
          return s.length >= 2 && s[0] && !s[s.length - 1] && !s.some((h, i) => h && s[i + 1]);
        })),
        0,
      );
      await p.fill("#toolSearch", "");
      await p.evaluate(() => { localStorage.zzFavTools = JSON.stringify(["tools/file-converter/index.html#audio", "tools/file-converter/index.html#video"]); });
      await p.reload();
      await p.waitForTimeout(500);
      ok(T + "舊的三張轉換卡片，置頂併成一張", (await ord()).slice(0, 3).join() === "#★ 置頂,轉換壓縮,#檔案和圖片", (await ord()).slice(0, 3));
      await star("轉換壓縮").click();
      await star("隨手筆記").click();
      await star("匯率換算器").click();
      await star("隨手筆記").focus();
      await p.keyboard.press("Enter");
      await star("匯率換算器").click();
      ok(T + "取消後回原位", JSON.stringify(await ord()) === JSON.stringify(o0), 0);
      await p.locator(".tool-card", { hasText: "QR CODE" }).click();
      await p.waitForTimeout(300);
      ok(T + "卡片照常打開", p.url().includes("qr-code"), p.url());
    }),
  );
  await b.close();
})();
