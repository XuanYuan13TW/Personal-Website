// 兩個視窗、空間滿、翻頁太快、損壞資料
const { SITE_URL } = require("./lib/paths");
const { chromium } = require("playwright");
const base = SITE_URL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
(async () => {
  const b = await chromium.launch();
  const T = async (n, f) => {
    const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 1200, height: 900 } });
    try {
      R.push([n, await f(c)]);
    } catch (e) {
      R.push([n, "ERR " + e.message.split("\n")[0]]);
    }
    await c.close();
  };
  const open = async (c, u) => {
    const p = await c.newPage();
    await p.goto(base + u);
    await sleep(250);
    return p;
  };
  await Promise.all([
    T("筆記：A 開著，B 新增，A 再改（要 甲改、乙）", async (c) => {
      const N = "tools/quick-notes/index.html";
      const A = await open(c, N + "#new");
      await A.fill("#text", "甲");
      await sleep(700);
      const B = await open(c, N + "#new");
      await B.fill("#text", "乙");
      await sleep(700);
      await A.fill("#text", "甲改");
      await sleep(700);
      return A.evaluate(() =>
        JSON.parse(localStorage.zzNotes)
          .notes.map((n) => n.pages[0].text)
          .sort()
          .join("、"),
      );
    }),
    T("筆記：B 刪掉後 A 存檔不會復活（要 甲改）", async (c) => {
      const N = "tools/quick-notes/index.html";
      await (
        await open(c, "404.html")
      ).evaluate(
        () =>
          (localStorage.zzNotes = JSON.stringify({
            notes: [
              { id: "a", title: "a", created: 1, updated: 2, pages: [{ text: "甲", ink: "" }] },
              { id: "b", title: "b", created: 1, updated: 2, pages: [{ text: "乙", ink: "" }] },
            ],
          })),
      );
      const A = await open(c, N + "#n=a");
      const B = await open(c, N);
      await B.evaluate(() => {
        [...document.querySelectorAll(".card")]
          .find((x) => /乙/.test(x.textContent))
          .querySelector(".more")
          .click();
      });
      await sleep(100);
      await B.click(".zz-ask .ok");
      await sleep(200);
      await A.fill("#text", "甲改");
      await sleep(700);
      return A.evaluate(() =>
        JSON.parse(localStorage.zzNotes)
          .notes.map((n) => n.pages[0].text)
          .join("、"),
      );
    }),
    T("筆記：同一則 B 改完，A 畫面跟著換（要 新內容）", async (c) => {
      const N = "tools/quick-notes/index.html";
      await (
        await open(c, "404.html")
      ).evaluate(
        () =>
          (localStorage.zzNotes = JSON.stringify({
            notes: [{ id: "a", title: "a", created: 1, updated: 2, pages: [{ text: "舊", ink: "" }] }],
          })),
      );
      const A = await open(c, N + "#n=a"),
        B = await open(c, N + "#n=a");
      await B.fill("#text", "新內容");
      await sleep(800);
      return A.inputValue("#text");
    }),
    T("加油：兩個視窗各加一筆（要 2）", async (c) => {
      const N = "tools/fuel/index.html";
      const A = await open(c, N),
        B = await open(c, N);
      const add = async (p, d, k) => {
        await p.fill("#fDate", d);
        await p.fill("#fAmt", "500");
        await p.fill("#fKm", k);
        await p.click("#fSave");
        await sleep(300);
      };
      await add(A, "2026-12-01", "100");
      await add(B, "2026-12-05", "300");
      return A.evaluate(() => JSON.parse(localStorage.zzFuel).cars.reduce((a, c) => a + c.rec.length, 0));
    }),
    T("分帳：兩個視窗各加一人（要 甲、乙）", async (c) => {
      const N = "tools/bill-splitter/index.html";
      const A = await open(c, N),
        B = await open(c, N);
      for (const [p, n] of [
        [A, "甲"],
        [B, "乙"],
      ]) {
        await p.click("#tabDetail");
        await p.fill("#newPerson", n);
        await p.keyboard.press("Enter");
        await sleep(200);
      }
      return A.evaluate(() => JSON.parse(localStorage["bill-splitter-v1"]).people.join("、"));
    }),
    T("筆記翻頁太快，筆跡跑到別頁（要 0）", async (c) => {
      const p0 = await open(c, "404.html");
      await p0.evaluate(() => {
        const mk = () => {
          const v = document.createElement("canvas");
          v.width = 720;
          v.height = 960;
          const x = v.getContext("2d");
          for (let i = 0; i < 4000; i++) {
            x.fillStyle = "#fff";
            x.fillRect(Math.random() * 720, Math.random() * 900, 3, 3);
          }
          return v.toDataURL();
        };
        localStorage.zzNotes = JSON.stringify({
          notes: [
            {
              id: "a",
              title: "a",
              created: 1,
              updated: 2,
              pages: [
                { text: "", ink: mk() },
                { text: "", ink: "" },
              ],
            },
          ],
        });
      });
      const A = await open(c, "tools/quick-notes/index.html#n=a&p=2");
      return A.evaluate(async () => {
        document.getElementById("prev").click();
        document.getElementById("next").click();
        await new Promise((r) => setTimeout(r, 400));
        const cv = document.getElementById("ink"),
          d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      });
    }),
    ...[
      [
        "月曆備註",
        "index.html",
        async (p) => {
          await p.evaluate(() => document.querySelectorAll(".cal-day")[2].click());
          await p.click(".tip-btns button");
          await p.fill(".tip-title", "x");
          await p.click(".tip-btns .main");
        },
      ],
      [
        "加油",
        "tools/fuel/index.html",
        async (p) => {
          await p.fill("#fAmt", "500");
          await p.fill("#fKm", "10");
          await p.click("#fSave");
        },
      ],
      [
        "分帳",
        "tools/bill-splitter/index.html",
        async (p) => {
          await p.click("#tabDetail");
          await p.fill("#newPerson", "甲");
          await p.keyboard.press("Enter");
        },
      ],
    ].map(([n, u, f]) =>
      T("空間滿：" + n + "（要有提示）", async (c) => {
        await c.addInitScript(() => {
          Storage.prototype.setItem = function () {
            throw new DOMException("full", "QuotaExceededError");
          };
        });
        const p = await open(c, u);
        await f(p);
        await sleep(200);
        return p.evaluate(() => {
          const x = document.querySelector(".zz-say");
          return (x ? x.textContent : "沒有提示") + "｜" + (document.getElementById("fMsg")?.textContent || "");
        });
      }),
    ),
  ]);
  await b.close();
  for (const r of R) console.log(r.join("："));
})();
