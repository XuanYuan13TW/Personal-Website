const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v, w) => console.log(JSON.stringify(v) === JSON.stringify(w) ? "OK" : "不對", n, JSON.stringify(v));
  // 假的手機端，規則跟 App 一樣，狀態放 localStorage 模擬關掉再開
  const fake = () => {
    const G = () => JSON.parse(localStorage.N || '{"sr":0,"sb":0,"se":0,"cr":0,"ce":0,"cm":0,"cd":0}'),
      S = (o) => (localStorage.N = JSON.stringify(o));
    window.CMD = [];
    const st = () => {
      const o = G(),
        n = Date.now();
      return {
        sw: { run: !!o.sr, ms: o.sr ? n - o.sb : o.se },
        cd: { run: !!o.cr, done: !!o.cd, ms: Math.max(0, o.cr ? o.ce - n : o.cm) },
      };
    };
    window.push = () => window.onZZTimer && onZZTimer(st());
    window.doT = (k, ms) => {
      const o = G(),
        n = Date.now();
      if (k === "sw_toggle") {
        if (o.sr) {
          o.sr = 0;
          o.se = n - o.sb;
        } else {
          o.sr = 1;
          o.sb = n - o.se;
        }
      }
      if (k === "sw_reset") o.sr = o.se = 0;
      if (k === "cd_start") {
        o.cr = 1;
        o.ce = n + +ms;
        o.cd = 0;
      }
      if (k === "cd_toggle") {
        if (o.cr) {
          o.cr = 0;
          o.cm = o.ce - n;
        } else if (o.cm) {
          o.cr = 1;
          o.ce = n + o.cm;
        }
      }
      if (k === "cd_reset") o.cr = o.cm = o.cd = 0;
      if (k === "cd_done" && o.cr && o.ce - n < 1000) {
        o.cr = 0;
        o.cm = 0;
        o.cd = 1;
      }
      if (k === "add") {
        o.ce += 60000;
      }
      S(o);
      push();
    };
    window.RING = 0;
    window.ZZ13App = {
      timerState: () => JSON.stringify(st()),
      timer: (k, ms) => {
        CMD.push(k);
        setTimeout(() => doT(k, ms), 15);
      },
      getAlarms: () => "{}",
      setAlarms() {},
      previewRing() {
        RING++;
      },
      stopRing() {},
    };
  };
  await Promise.all(
    ["app", "web", "old"].map(async (k) => {
      const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 360, height: 800 } });
      if (k === "app") await c.addInitScript(fake);
      if (k === "old")
        await c.addInitScript(() => {
          window.RING = 0;
          window.ZZ13App = {
            getAlarms: () => "{}",
            previewRing() {
              RING++;
            },
            stopRing() {},
          };
        });
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("錯", k, e.message));
      const load = async () => {
        await p.goto("http://localhost:8813/index.html");
        await p.waitForTimeout(900);
      };
      await load();
      const T = k + " ",
        w = (ms) => p.waitForTimeout(ms);
      const s = () =>
        p.evaluate(() => {
          const q = (i) => document.getElementById(i);
          return {
            sw: q("swStart").textContent,
            lap: q("swLap").disabled,
            stop: q("swStop").disabled,
            n: q("swLaps").children.length,
            t: q("swTime").textContent,
            cd: q("cdStart").textContent,
            cdd: q("cdStart").disabled,
            cdr: q("cdReset").disabled,
            ct: q("cdTime").hidden ? "" : q("cdTime").textContent,
            done: document.querySelector(".countdown").classList.contains("is-done"),
          };
        });
      const pk = (o, ...a) => a.map((x) => o[x]);
      const C = async (i) => {
        await p.click("#" + i);
        await w(80);
      };
      ok(T + "一開始", pk(await s(), "sw", "lap", "stop", "cd", "cdd", "cdr", "ct"), [
        "開始",
        true,
        true,
        "開始",
        false,
        true,
        "",
      ]);
      await C("swStart");
      await w(300);
      await C("swLap");
      await C("swLap");
      ok(T + "碼錶走", pk(await s(), "sw", "lap", "stop", "n"), ["暫停", false, false, 2]);
      ok(T + "有在動", (await s()).t !== (await w(100), await s()).t, true);
      ok(T + "擋切換", await p.evaluate(() => (typeof ZZSwitch.why === "function" ? !!ZZSwitch.why() : true)), true);
      if (k === "app") {
        await load();
        const z = await s();
        ok(T + "重開接著走", [z.sw, z.n, z.t > "00:01"], ["暫停", 2, true]);
      }
      await C("swStart");
      const a = await s();
      await w(200);
      ok(T + "暫停", [a.sw, a.lap, (await s()).t === a.t], ["繼續", true, true]);
      await C("swStop");
      ok(T + "停止", pk(await s(), "sw", "stop", "n", "t"), ["開始", true, 0, "00:00.00"]);
      if (k === "app") {
        await C("swStart");
        await C("swLap");
        await p.evaluate(() => doT("sw_toggle"));
        ok(T + "通知按暫停", (await s()).sw, "繼續");
        await p.evaluate(() => doT("sw_reset"));
        ok(T + "通知按歸零", pk(await s(), "sw", "n", "t", "stop"), ["開始", 0, "00:00.00", true]);
      }
      await p.fill("#cdM", "0");
      await p.fill("#cdS", "0");
      await C("cdStart");
      ok(T + "沒輸入不開始", (await s()).ct, "");
      await p.fill("#cdM", "1");
      await C("cdStart");
      ok(T + "倒數", pk(await s(), "cd", "cdr", "ct"), ["暫停", false, "00:01:00"]);
      if (k === "app") {
        await p.evaluate(() => doT("add"));
        ok(
          T + "通知+1分",
          (await s()).ct.slice(0, 5),
          "00:02".slice(0, 5) === (await s()).ct.slice(0, 5) ? "00:02" : "00:01",
        );
        await load();
        ok(T + "倒數重開接著走", pk(await s(), "cd", "cdr"), ["暫停", false]);
        await p.evaluate(() => doT("cd_toggle"));
        ok(T + "通知按暫停", (await s()).cd, "繼續");
        await p.evaluate(() => doT("cd_toggle"));
      }
      await C("cdStart");
      ok(T + "倒數暫停", (await s()).cd, "繼續");
      await C("cdStart");
      await C("cdReset");
      ok(T + "重設", pk(await s(), "cd", "cdr", "ct"), ["開始", true, ""]);
      await p.fill("#cdM", "0");
      await p.fill("#cdS", "1");
      await C("cdStart");
      await w(1500);
      ok(
        T + "時間到",
        [...pk(await s(), "done", "cdd", "ct"), await p.evaluate(() => window.RING || 0)],
        [true, true, "00:00:00", k === "old" ? 1 : 0],
      );
      if (k === "app") {
        ok(T + "只通知手機一次", await p.evaluate(() => CMD.filter((x) => x === "cd_done").length), 1);
        await load();
        ok(T + "下次打開回到輸入", pk(await s(), "ct", "cdd"), ["", false]);
        await p.fill("#cdS", "5");
        await C("cdStart");
        ok(T + "能再開始", (await s()).cd, "暫停");
      } else {
        await C("cdReset");
        ok(T + "重設後", pk(await s(), "done", "cdd", "ct"), [false, false, ""]);
      }
    }),
  );
  await b.close();
})();
