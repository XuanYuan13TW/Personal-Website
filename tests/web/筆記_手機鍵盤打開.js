// 筆記：手機點輸入、鍵盤打開後，系統不該有理由捲動，也不能閃。node qn.js
// native()：照系統的規則算，輸入框沒完整露出來就會捲。離邊不到 4px 也算，手機上貼齊鍵盤就會抽動
const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const { createHash } = require("crypto");
(async () => {
  const b = await chromium.launch();
  const one = async (name, lines, line, style, mode) => {
    const x = await b.newContext({
      viewport: { width: 411, height: 780 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    const p = await x.newPage();
    const er = [];
    p.on("pageerror", (e) => er.push(e.message));
    await p.addInitScript(
      ([t, s]) => {
        localStorage.setItem(
          "zzNotes",
          JSON.stringify({
            notes: [{ id: "a1", title: "測試", created: 1, updated: 2, pages: [{ text: t, ink: "" }] }],
          }),
        );
        localStorage.setItem("zzStyle", s);
        window.native = () => {
          const r = document.getElementById("text").getBoundingClientRect(),
            h = innerHeight;
          if (r.top >= 4 && r.bottom <= h - 4) return 0;
          const a = r.bottom - h,
            c = r.top;
          return Math.round(Math.abs(a) < Math.abs(c) || (r.top >= 0 && r.top < h) ? a : c) || 1;
        };
      },
      [
        Array.from({ length: lines }, (_, i) => "第" + (i + 1) + "行 mixed words 很長的一行文字會自己換行看看對不對")
          .join("\n")
          .slice(0, lines === 1 ? 5 : 9999),
        style,
      ],
    );
    await p.goto("http://localhost:8813/tools/quick-notes/index.html" + (mode === "new" ? "#new" : "#n=a1"), {
      waitUntil: "domcontentloaded",
    });
    await p.waitForTimeout(400);
    let y0 = 0,
      hit = true,
      same = true;
    const shot = async () => {
      const r = await p.evaluate(() => {
        const q = document.getElementById("paper").getBoundingClientRect();
        return { x: q.x, y: q.y, width: q.width, height: Math.min(q.height, innerHeight - q.y) };
      });
      return p.screenshot({ clip: r, caret: "hide" });
    };
    if (mode !== "new") {
      if (mode === "mid") {
        await p.evaluate(() => scrollTo(0, 9999));
        await p.waitForTimeout(100);
      }
      y0 = await p.evaluate(() => scrollY);
      await p.evaluate(() => {
        const c = document.createElement("style");
        c.textContent = "*{animation:none!important;transition:none!important}";
        document.head.append(c);
      });
      const s0 = await shot();
      const r = await p.evaluate(() => {
        const t = document.getElementById("text"),
          s = getComputedStyle(t),
          q = t.getBoundingClientRect();
        return [q.left + 60, q.top + parseFloat(s.paddingTop), parseFloat(s.lineHeight)];
      });
      await p.touchscreen.tap(r[0], Math.min(r[1] + r[2] * (line - 0.5), 770));
      await p.waitForTimeout(80);
      const s1 = await shot();
      same = createHash("md5").update(s0).digest("hex") === createHash("md5").update(s1).digest("hex");
      if (!same) {
        require("fs").writeFileSync(TMP + "/q0.png", s0);
        require("fs").writeFileSync(TMP + "/q1.png", s1);
      }
    }
    await p.waitForTimeout(80);
    const n0 = await p.evaluate(() => native());
    await p.setViewportSize({ width: 411, height: 460 });
    const nat = await p.evaluate(() => native());
    await p.waitForTimeout(60);
    const o = await p.evaluate(() => ({
      y: Math.round(scrollY),
      focus: document.activeElement === document.getElementById("text"),
      n: native(),
      h: document.getElementById("text").clientHeight,
      at: document.getElementById("text").selectionEnd,
    }));
    await p.keyboard.type("字");
    await p.waitForTimeout(1600);
    const e = await p.evaluate(() => ({
      h: document.getElementById("text").clientHeight,
      ph: document.getElementById("paper").clientHeight,
      y: Math.round(scrollY),
      full: document.getElementById("full").textContent,
      v: document.getElementById("text").value.includes("字"),
    }));
    const vis = o.y === Math.round(y0);
    const ok =
      o.focus &&
      n0 === 0 &&
      o.n === 0 &&
      
      same &&
      e.h === e.ph &&
      e.v &&
      (lines > 9 || !e.full);
    console.log(
      ok && !er.length ? "OK" : "壞",
      name,
      style,
      "原本",
      y0,
      "開鍵盤前會捲",
      n0,
      "剛開會捲",
      nat,
      JSON.stringify(o),
      "字沒變",
      same,
      JSON.stringify(e),
      er.join(),
    );
    await x.close();
  };
  await Promise.all(
    ["pixel", "normal"].flatMap((s) => [
      one("短筆記", 1, 1, s),
      one("捲到底再點", 1, 1, s, "mid"),
      one("點空白處", 1, 8, s),
      one("長筆記點上面", 7, 2, s, "mid"),
      one("長筆記點中間", 7, 7, s, "mid"),
      one("鍵盤上緣那一行", 7, 5, s),
      one("鍵盤上緣下一行", 7, 6, s),
      one("長筆記點最下面", 7, 14, s, "mid"),
      one("新筆記", 0, 0, s, "new"),
    ]),
  );
  await b.close();
})();
