// 桌面精靈：五格快捷欄、十三工具選單、快捷鍵設定。測試用頁：WPAGE=widget-trial.html
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const URL = "http://localhost:8813/" + (process.env.WPAGE || "widget.html");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) =>
    console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  await Promise.all(
    ["pixel", "normal"].map(async (st) => {
      const c = await b.newContext({
        serviceWorkers: "block",
        viewport: { width: 300, height: 540 },
        deviceScaleFactor: 2,
      });
      await c.addInitScript((s) => {
        localStorage.zzStyle = s;
        window.L = [];
        const K = { 49: "1", 50: "2", 81: "Q", 120: "F9" };
        const T = (m, k) =>
          k
            ? [m & 2 && "Ctrl", m & 1 && "Alt", m & 4 && "Shift", K[k]].filter(Boolean).join(" + ")
            : "不使用";
        const H = { show: { mods: 3, key: 49, ok: true }, lock: { mods: 3, key: 50, ok: true } };
        const push = () => {
          for (const k in H) H[k].text = T(H[k].mods, H[k].key);
          onWidgetHot(JSON.parse(JSON.stringify(H)));
        };
        [
          "Close",
          "Drag",
          "Topmost",
          "Fold",
          "Alert",
          "SetOpacity",
          "SetLocked",
          "SetAutoStart",
          "Busy",
        ].forEach((k) => (window["widget" + k] = () => {}));
        window.widgetGetSettings = async () => ({
          opacity: 100,
          locked: false,
          topmost: true,
          autostart: false,
        });
        window.widgetOpen = (p, n) => L.push(p + "|" + n);
        window.widgetHotGet = () => setTimeout(push);
        window.widgetHotPause = (on) => (L.push("pause " + on), setTimeout(push));
        window.widgetHotSet = (id, m, k) => {
          Object.assign(H[id === 1 ? "show" : "lock"], { mods: m, key: k, ok: k !== 120 });
          setTimeout(push);
        };
      }, st);
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯誤：" + e.message));
      await p.goto(URL);
      await p.waitForTimeout(900);
      const names = () => p.$$eval("#quick .tl", (a) => a.map((x) => x.lastChild.textContent)),
        log = () => p.evaluate(() => L.splice(0)),
        hot = () => p.evaluate(() => [hotShow.textContent, hotLock.textContent, hotMsg.textContent]),
        shot = (n) => p.screenshot({ path: `${TMP}/精靈-${st}-${n}.png` });
      const cell = (n) => p.locator("#quick .tl").nth(n),
        item = (n) => p.locator("#toolsGrid .tl", { hasText: n });
      ok(st + " 預設五格", await names(), ["隨手筆記", "計算機", "匯率換算", "網路檢測", "倒數關機"]);
      ok(
        st + " 沒有字被切掉",
        await p.$$eval("#quick button", (a) => a.filter((x) => x.scrollWidth > x.clientWidth).length),
        0,
      );
      await shot(1);
      await cell(1).click();
      ok(st + " 點格子打開工具", await log(), ["tools/calculator/index.html|計算機"]);
      await cell(3).click({ button: "right" });
      ok(st + " 選格子的清單", await p.textContent("#toolsTitle"), "第 4 格放什麼");
      ok(st + " 清單沒有意見回饋", await item("意見回饋").count(), 0);
      ok(
        st + " 清單的字沒被切掉",
        await p.$$eval("#toolsGrid .tl", (a) =>
          a.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent),
        ),
        [],
      );
      await shot(2);
      await item("抽籤轉盤").click();
      ok(st + " 換好", await names(), ["隨手筆記", "計算機", "匯率換算", "抽籤轉盤", "倒數關機"]);
      await cell(0).click({ button: "right" });
      await item("抽籤轉盤").click();
      ok(st + " 已在別格就對調", await names(), ["抽籤轉盤", "計算機", "匯率換算", "隨手筆記", "倒數關機"]);
      await cell(2).click({ button: "right" });
      await item("清空").click();
      ok(st + " 清空", await names(), ["抽籤轉盤", "計算機", "選工具", "隨手筆記", "倒數關機"]);
      await p.evaluate(() => (localStorage.zzWidgetTools = JSON.stringify(["off", "calc", "", "notes"])));
      await p.reload();
      await p.waitForTimeout(700);
      ok(st + " 以前的四格補第五格", await names(), ["倒數關機", "計算機", "選工具", "隨手筆記", "網路檢測"]);
      for (const [a, w] of [
        [["qr", "calc", "", "notes", "off"], "QR掃描"],
        [["qr", "scan", "", "notes", "off"], "選工具"],
      ]) {
        await p.evaluate((a) => localStorage.setItem("zzWidgetTools", JSON.stringify(a)), a);
        await p.reload();
        await p.waitForTimeout(700);
        ok(st + " 以前選的 QR CODE", (await names())[0], w);
      }
      await cell(0).click({ button: "right" });
      ok(st + " 清單只剩一個 QR", await item("QR").count(), 1);
      await p.click("#toolsClose");
      await p.evaluate(() =>
        localStorage.setItem("zzWidgetTools", JSON.stringify(["wheel", "calc", "", "notes", "off"])),
      );
      await p.reload();
      await p.waitForTimeout(700);
      ok(st + " 重開還在", await names(), ["抽籤轉盤", "計算機", "選工具", "隨手筆記", "倒數關機"]);
      await cell(2).click();
      ok(st + " 空格點了就選", await p.textContent("#toolsTitle"), "第 3 格放什麼");
      await p.click("#toolsClose");
      await p.click("#toolsBtn");
      ok(st + " 十三工具", await p.$$eval("#toolsGrid .tl", (a) => a.map((x) => x.lastChild.textContent)), [
        "QR掃描",
        "隨手筆記",
        "計算機",
        "轉換壓縮",
        "記錄加油",
        "網路檢測",
        "使用時間",
        "倒數關機",
        "意見回饋",
        "匯出設定",
      ]);
      await shot(3);
      await log();
      await item("匯出設定").click();
      ok(st + " 選單打開工具", await log(), ["#export|匯出設定"]);
      ok(st + " 點完收起來", await p.isVisible("#p-tools"), false);
      await p.click("#toolsBtn");
      await p.click("#wSet");
      ok(
        st + " 開設定會收起清單",
        [await p.isVisible("#p-tools"), await p.isVisible("#p-set")],
        [false, true],
      );
      ok(st + " 預設快捷鍵", await hot(), ["Ctrl + Alt + 1", "Ctrl + Alt + 2", ""]);
      await p.click("#hotShow");
      await p.waitForTimeout(50);
      ok(st + " 等按鍵", (await hot())[0], "請按新的組合…");
      await p.keyboard.press("Control+c");
      ok(st + " 不收 Ctrl + C", /其中兩個/.test((await hot())[2]), true);
      await p.keyboard.press("Control+Alt+2");
      ok(st + " 不收重複的", /一樣/.test((await hot())[2]), true);
      await p.locator("#hotBox").scrollIntoViewIfNeeded();
      await shot(4);
      await p.keyboard.press("Control+Shift+Q");
      await p.waitForTimeout(50);
      ok(st + " 換好快捷鍵", await hot(), ["Ctrl + Shift + Q", "Ctrl + Alt + 2", ""]);
      await p.click("#hotLock");
      await p.keyboard.press("F9");
      await p.waitForTimeout(50);
      ok(st + " 被用走會提示", (await hot())[2], "F9 被別的程式用走了，請換一組。");
      await p.click("#hotLock");
      await p.keyboard.press("Backspace");
      await p.waitForTimeout(50);
      ok(st + " 不使用", (await hot())[1], "不使用");
      await log();
      await p.click("#hotShow");
      await p.keyboard.press("Escape");
      await p.waitForTimeout(50);
      ok(
        st + " 取消會恢復",
        [(await hot())[0], await log()],
        ["Ctrl + Shift + Q", ["pause true", "pause false"]],
      );
      await p.click("#setDone");
      await p.click("#wFold");
      ok(st + " 收合時不顯示", await p.isVisible("#quick"), false);
      await p.click("#wFold");
      // 四個分頁都不能被下面那列擋住
      for (const k of ["sw", "cd", "cal", "wx"]) {
        await p.click(`.tabs button[data-p="${k}"]`);
        const r = await p.evaluate(
          (k) => [
            document.getElementById("p-" + k).getBoundingClientRect().bottom <=
              quick.getBoundingClientRect().top,
            quick.getBoundingClientRect().bottom <= innerHeight,
            document.getElementById("p-" + k).scrollHeight - document.getElementById("p-" + k).clientHeight,
          ],
          k,
        );
        ok(st + " 分頁 " + k + " 沒重疊", r.slice(0, 2), [true, true]);
        console.log("   捲動", k, r[2]);
        if (k === "cal") await shot(5);
      }
    }),
  );
  const o = await b.newPage();
  await o.goto(URL);
  await o.waitForTimeout(500);
  ok("舊版電腦版和網頁不顯示", await o.isVisible("#quick"), false);
  await b.close();
})();
