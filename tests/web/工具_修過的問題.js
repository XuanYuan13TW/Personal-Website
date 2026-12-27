// 同一套測試跑舊版(8814)和新版(8813)
const { SITE_URL, TMP } = require("./lib/paths");
const { chromium, devices } = require("playwright");
const fs = require("fs"),
  cp = require("child_process");
const base = SITE_URL;
const R = [];
const T = async (name, fn) => {
  try {
    R.push([name, String(await fn())]);
  } catch (e) {
    R.push([name, "ERR " + e.message.split("\n")[0]]);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const ctx = (o = {}) => b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 }, ...o });
  const jobs = [
    T("刪除視窗按 Enter（要 false）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/quick-notes/index.html");
      p.evaluate(() => {
        window.__r = "等待";
        zzAsk("x").then((v) => (window.__r = v));
      });
      await sleep(200);
      await p.keyboard.press("Enter");
      await sleep(100);
      const r = await p.evaluate(() => window.__r);
      await c.close();
      return r;
    }),
    T("刪除視窗 Tab 到刪除再 Enter（要 true）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/quick-notes/index.html");
      p.evaluate(() => {
        window.__r = "等待";
        zzAsk("x").then((v) => (window.__r = v));
      });
      await sleep(200);
      await p.keyboard.press("Tab");
      await p.keyboard.press("Enter");
      await sleep(100);
      const r = await p.evaluate(() => window.__r);
      await c.close();
      return r;
    }),
    T("筆記打字後立刻關頁（要 留住了）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/quick-notes/index.html#new");
      await sleep(300);
      await p.locator("#text").pressSequentially("留住了");
      await p.goto(base + "toolkit.html");
      const r = await p.evaluate(() => JSON.parse(localStorage.zzNotes).notes[0].pages[0].text);
      await c.close();
      return r || "空白";
    }),
    T("筆記手掌同時碰到（筆跡外的點要 0）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/quick-notes/index.html#new");
      await sleep(300);
      await p.click("#mPen");
      const r = await p.evaluate(() => {
        const cv = document.getElementById("ink"),
          q = cv.getBoundingClientRect();
        cv.setPointerCapture = () => {};
        const f = (t, id, x, y) =>
          cv.dispatchEvent(
            new PointerEvent(t, {
              pointerId: id,
              clientX: q.left + x * q.width,
              clientY: q.top + y * q.height,
              bubbles: true,
            }),
          );
        f("pointerdown", 1, 0.1, 0.1);
        f("pointermove", 1, 0.2, 0.1);
        f("pointerdown", 2, 0.9, 0.9);
        f("pointermove", 2, 0.85, 0.9);
        f("pointermove", 1, 0.3, 0.1);
        f("pointerup", 2, 0.85, 0.9);
        f("pointermove", 1, 0.4, 0.1);
        f("pointerup", 1, 0.4, 0.1);
        const d = cv.getContext("2d").getImageData(0, 0, 720, 960).data;
        let out = 0,
          inn = 0;
        for (let y = 0; y < 960; y++)
          for (let x = 0; x < 720; x++) if (d[(y * 720 + x) * 4 + 3]) y > 130 ? out++ : inn++;
        return out + "（線上 " + inn + "）";
      });
      await c.close();
      return r;
    }),
    T("貼上被拒絕時原本的字（要 原文）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.route(/jsdelivr/, (r) => r.abort());
      await p.goto(base + "tools/text-converter/index.html");
      await p.fill("#input", "原文");
      await p.evaluate(() => {
        navigator.clipboard.readText = () => Promise.reject(new Error("x"));
      });
      await p.click("#btnPasteConvert");
      await sleep(200);
      const r = await p.inputValue("#input");
      await c.close();
      return r || "不見了";
    }),
    T("簡繁字庫沒載入時有提示（要 有）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.route(/jsdelivr/, (r) => r.abort());
      await p.goto(base + "tools/text-converter/index.html");
      await p.click('[data-mode="t2s"]');
      const r = await p.evaluate(() => {
        const e = document.getElementById("ccWarn");
        return e && !e.hidden ? "有" : "沒有";
      });
      await c.close();
      return r;
    }),
    T("轉盤抽 6 次移除（剩餘和紀錄要對得上）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.addInitScript(() => {
        let off = 0;
        const n = performance.now.bind(performance),
          raf = requestAnimationFrame;
        performance.now = () => n() + off;
        window.requestAnimationFrame = (f) =>
          raf(() => {
            off += 400;
            f(performance.now());
          });
      });
      await p.goto(base + "tools/lucky-wheel/index.html");
      await p.evaluate(() => {
        document.getElementById("removeWin").checked = true;
      });
      for (let i = 0; i < 5; i++) {
        await p.waitForFunction(() => !document.getElementById("spin").disabled);
        await p.click("#spin");
      }
      await p.waitForFunction(() => !spinning);
      await sleep(1200);
      const r = await p.evaluate(() => {
        const l = [...document.querySelectorAll("#logList li")].map((x) => x.textContent);
        return l.length + " 次，不重複 " + new Set(l).size + "，剩 " + active.length;
      });
      await c.close();
      return r;
    }),
    T("轉盤轉到一半改名單（不能出現 undefined）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/lucky-wheel/index.html");
      await p.click("#spin");
      await sleep(300);
      await p.fill("#count", "2");
      await p.click("#apply");
      await sleep(6500);
      const r = await p.evaluate(
        () => (document.getElementById("winner").textContent || "無") + "／" + document.getElementById("spin").disabled,
      );
      await c.close();
      return r;
    }),
    ...[
      ["index.html", ".cal-day.today", "#calDays"],
      ["widget.html", ".today", "#calDays"],
    ].map(([pg, sel, box]) =>
      T(pg + " 過午夜跨月（今天要 1，標題要 1 月）", async () => {
        const c = await ctx(),
          p = await c.newPage();
        await p.clock.install({ time: new Date("2026-12-31T23:59:00+08:00") });
        await p.goto(base + pg);
        await sleep(300);
        await p.clock.runFor(120000);
        const r = await p.evaluate(
          ([s, b, pg]) => {
            const e = document.querySelector(b + " " + s);
            return (
              (e ? e.firstChild.textContent : "沒有框") +
              "／" +
              (pg === "index.html"
                ? document.getElementById("calMonth").value + " 月"
                : document.getElementById("calTitle").textContent)
            );
          },
          [sel, box, pg],
        );
        await c.close();
        return r;
      }),
    ),
    ...["index.html", "widget.html"].map((pg) =>
      T(pg + " 元旦看到昨天的預報（要從今天開始）", async () => {
        const c = await ctx(),
          p = await c.newPage();
        await p.route(/amazonaws/, (r) => r.abort());
        const wk = ["12/31", "01/01", "01/02", "01/03"].map((d) => [d, 1, "晴", 20, 15, 10, 10, 10]);
        await p.route(/weather\.json/, (r) =>
          r.fulfill({
            json: {
              updated: "2027-01-01T00:10:00Z",
              counties: {
                臺北市: {
                  中正區: { weather: "晴", temp: 20, week: wk, hours: [], obsTime: "2027-01-01T08:00:00+08:00" },
                },
              },
            },
          }),
        );
        await p.clock.install({ time: new Date("2027-01-01T08:10:00+08:00") });
        await p.goto(base + pg);
        await sleep(500);
        const r = await p.evaluate(
          (pg) =>
            [...document.querySelectorAll("#wxWeek > div")]
              .map((x) =>
                pg === "index.html"
                  ? x.querySelector(".md").textContent + x.querySelector(".d").textContent
                  : x.firstChild.textContent,
              )
              .join(" "),
          pg,
        );
        await c.close();
        return r;
      }),
    ),
    T("12 月底看到明年的預報", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.route(/amazonaws/, (r) => r.abort());
      const wk = ["12/29", "12/30", "12/31", "01/01", "01/02"].map((d) => [d, 1, "晴", 20, 15, 10, 10, 10]);
      await p.route(/weather\.json/, (r) =>
        r.fulfill({
          json: {
            updated: "2026-12-30T00:10:00Z",
            counties: {
              臺北市: {
                中正區: { weather: "晴", temp: 20, week: wk, hours: [], obsTime: "2026-12-30T08:00:00+08:00" },
              },
            },
          },
        }),
      );
      await p.clock.install({ time: new Date("2026-12-30T08:10:00+08:00") });
      await p.goto(base + "index.html");
      await sleep(500);
      const r = await p.evaluate(() =>
        [...document.querySelectorAll("#wxWeek > div")]
          .map((x) => x.querySelector(".md").textContent + x.querySelector(".d").textContent)
          .join(" "),
      );
      await c.close();
      return r;
    }),
    T("首頁開 2 小時的天氣更新次數（要 4 以上）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      let n = 0;
      await p.route(/amazonaws/, (r) => r.abort());
      await p.route(/weather\.json/, (r) => {
        n++;
        r.continue();
      });
      await p.clock.install({ time: new Date("2026-12-24T08:00:00+08:00") });
      await p.goto(base + "index.html");
      await sleep(400);
      for (let i = 0; i < 24; i++) {
        await p.clock.runFor(300000);
        await sleep(20);
      }
      const s = await p.evaluate(() => document.getElementById("wxCounty").options.length);
      await c.close();
      return n + "（縣市 " + s + "）";
    }),
    T("備註在另一個視窗新增（兩則都要在）", async () => {
      const c = await ctx(),
        a = await c.newPage(),
        p = await c.newPage();
      await a.goto(base + "index.html");
      await p.goto(base + "index.html");
      const add = async (q, d, t) => {
        await q.bringToFront();
        await q.evaluate((d) => document.querySelectorAll(".cal-day")[d].click(), d);
        await q.click(".tip-btns button");
        await q.fill(".tip-title", t);
        await q.click(".tip-btns .main");
      };
      await add(a, 4, "甲");
      await sleep(200);
      await add(p, 9, "乙");
      const r = await p.evaluate(() =>
        Object.values(JSON.parse(localStorage.zzCalNotes))
          .map((x) => x.t)
          .join("、"),
      );
      await c.close();
      return r;
    }),
    T("DC 重置格式後的行數（要 2）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/discord-text-format/DC-text-color.html");
      await p.evaluate(() => {
        document.getElementById("textarea").innerHTML = '<span class="ansi-31">第一行</span><br>第二行 &lt;3 a&lt;b';
      });
      await p.click('[data-ansi="0"]');
      const r = await p.evaluate(() => {
        const t = document.getElementById("textarea");
        return (
          t.innerText.split("\n").length +
          "：" +
          JSON.stringify(t.innerText) +
          (t.querySelector("span") ? " 還有顏色" : "")
        );
      });
      await c.close();
      return r;
    }),
    T("QR 同一張圖選兩次（要 2）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/qr-code/index.html");
      fs.writeFileSync(
        TMP + "/q.png",
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          "base64",
        ),
      );
      const r = await p.evaluate(async () => {
        let n = 0;
        window.decodeFromBlob = () => n++;
        const i = document.getElementById("scan-file-input");
        const pick = () => {
          const d = new DataTransfer();
          d.items.add(new File(["x"], "a.png", { type: "image/png" }));
          if (i.value.endsWith("a.png")) return;
          i.files = d.files;
          i.dispatchEvent(new Event("change", { bubbles: true }));
        };
        pick();
        pick();
        return n;
      });
      await c.close();
      return r;
    }),
    T("QR 相機連按兩下（開著的鏡頭要 0）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/qr-code/index.html");
      const r = await p.evaluate(async () => {
        let live = 0;
        navigator.mediaDevices || Object.defineProperty(navigator, "mediaDevices", { value: {} });
        navigator.mediaDevices.getUserMedia = () =>
          new Promise((res) =>
            setTimeout(() => {
              live++;
              const cv = document.createElement("canvas");
              cv.getContext("2d");
              const s = cv.captureStream(5);
              const t = s.getTracks()[0],
                st = t.stop.bind(t);
              t.stop = () => {
                live--;
                st();
              };
              res(s);
            }, 100),
          );
        HTMLVideoElement.prototype.play = () => Promise.resolve();
        toggleCamera();
        toggleCamera();
        await new Promise((r) => setTimeout(r, 400));
        stopCamera();
        return live;
      });
      await c.close();
      return r;
    }),
    T("Wi-Fi 密碼有逗號（要 a\\,b）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.goto(base + "tools/qr-code/index.html");
      const r = await p.evaluate(() => escWifi("a,b"));
      await c.close();
      return r;
    }),
    T("手機用手指拖字幕（位置要變）", async () => {
      const c = await ctx({ ...devices["Pixel 7"], serviceWorkers: "block" }),
        p = await c.newPage();
      await p.goto(base + "tools/image-subtitle-card/index.html");
      const png = cp.execSync(
        "python3 -c \"import zlib,struct,sys;w,h=3000,2000;r=b'\\0'+b'\\x40'*w;d=zlib.compress(r*h);c=lambda t,b:struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b));sys.stdout.buffer.write(b'\\x89PNG\\r\\n\\x1a\\n'+c(b'IHDR',struct.pack('>IIBBBBB',w,h,8,0,0,0,0))+c(b'IDAT',d)+c(b'IEND',b''))\"",
      );
      await p.setInputFiles("#imgInput", { name: "a.png", mimeType: "image/png", buffer: png });
      await p.waitForFunction(() => state.img);
      await p.locator("canvas").first().scrollIntoViewIfNeeded();
      const q = await p.evaluate(() => {
        const r = canvas.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height * 0.86, r.height];
      });
      const cdp = await c.newCDPSession(p);
      const tch = (type, y) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: q[0], y }] });
      const y0 = await p.evaluate(() => state.boxes[0].posY);
      await tch("touchStart", q[1]);
      for (let i = 1; i <= 5; i++) await tch("touchMove", q[1] - i * q[2] * 0.08);
      await tch("touchEnd");
      const y1 = await p.evaluate(() => state.boxes[0].posY);
      await c.close();
      return y0 + " → " + Math.round(y1);
    }),
    T("App 裡下載圖片和壓縮檔（要存進手機）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.addInitScript(() => {
        const f = {};
        let n = 0;
        window.saved = [];
        window.ZZ13App = {
          fileBegin: (name, t) => {
            f[++n] = { name, t, d: "" };
            return String(n);
          },
          fileChunk: (i, b) => {
            f[i].d += atob(b);
            return true;
          },
          fileEnd: (i) => {
            saved.push(f[i]);
            return "x/" + f[i].name;
          },
        };
      });
      await p.goto(base + "tools/image-resizer/index.html");
      const r = await p.evaluate(async () => {
        const buf = new Uint8Array(2e6).map((_, i) => (i * 7) % 251),
          bl = new Blob([buf], { type: "application/zip" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(bl);
        a.download = "圖.zip";
        document.body.append(a);
        a.click();
        a.remove();
        await new Promise((r) => setTimeout(r, 800));
        if (!saved.length) return "沒有存";
        const d = saved[0].d;
        let ok = d.length === buf.length;
        for (let i = 0; ok && i < d.length; i++) ok = d.charCodeAt(i) === buf[i];
        return saved[0].name + " " + d.length + " 內容" + (ok ? "一致" : "不一致");
      });
      await c.close();
      return r;
    }),
    T("App 裡複製被擋時（要 成功）", async () => {
      const c = await ctx(),
        p = await c.newPage();
      await p.addInitScript(() => {
        window.ZZ13App = {};
        navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
      });
      await p.goto(base + "tools/color-picker/index.html");
      await p.evaluate(() => {
        document.addEventListener("copy", () => {
          window.__c = getSelection().toString() || document.activeElement.value;
        });
        const x = document.createElement("button");
        x.id = "zz";
        x.onclick = () =>
          navigator.clipboard.writeText("#123456").then(
            () => (window.__r = "成功 " + window.__c),
            () => (window.__r = "失敗"),
          );
        x.style.cssText = "position:fixed;top:0;left:0;z-index:99999;width:50px;height:50px";
        document.body.append(x);
      });
      await p.click("#zz");
      await sleep(200);
      const r = await p.evaluate(() => window.__r);
      await c.close();
      return r;
    }),
  ];
  await Promise.all(jobs);
  await b.close();
  console.log(JSON.stringify(R));
})();
