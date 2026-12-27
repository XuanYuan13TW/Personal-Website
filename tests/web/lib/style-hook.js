// 讓所有測試腳本改用指定風格：STY=normal NODE_OPTIONS="-r …/style-hook.js" node 腳本
const S = process.env.STY;
if (S) {
  const Module = require("module"),
    L = Module._load;
  let done = false;
  Module._load = function (r, ...a) {
    const m = L.call(this, r, ...a);
    if (r === "playwright" && !done) {
      done = true;
      for (const k of ["chromium", "firefox", "webkit"]) {
        const t = m[k];
        if (!t) continue;
        const l = t.launch.bind(t);
        t.launch = async (...x) => {
          const b = await l(...x);
          const n = b.newContext.bind(b);
          b.newContext = async (...y) => {
            const c = await n(...y);
            await c.addInitScript((s) => {
              try {
                if (!localStorage.getItem("zzStyle")) localStorage.setItem("zzStyle", s);
              } catch (e) {}
            }, S);
            return c;
          };
          return b;
        };
      }
    }
    return m;
  };
}
