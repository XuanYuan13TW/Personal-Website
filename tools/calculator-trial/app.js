// 計算機的畫面：模式切換、按鍵、記憶、紀錄、日期計算、轉換器。計算在 engine.js，繪圖在 graph.js
(function () {
    "use strict";
    const $ = id => document.getElementById(id), { Calc, D, PI, E } = ZZCalc, { U, convert } = ZZUnits, KEY = "zzCalc";
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (tag === "button") e.type = "button"; return e; };
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    // ---- 設定與紀錄 ----
    const DEF = { mode: "std", hist: { std: [], sci: [], prog: [] }, mem: { d: [], p: [] }, ang: "deg", bits: 64, base: "dec", shift: "ar", conv: {}, graph: null };
    function load() {
        let o = {};
        try { o = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { }
        const s = Object.assign({}, DEF, o), arr = a => Array.isArray(a) ? a : [], num = v => { try { return new D(v).isFinite(); } catch (e) { return false; } };
        const h = s.hist || {}, m = s.mem || {};
        s.hist = {}; ["std", "sci", "prog"].forEach(k => { s.hist[k] = arr(h[k]).filter(x => x && typeof x.t === "string" && num(x.v)).slice(0, 50); });
        s.mem = { d: arr(m.d).filter(num), p: arr(m.p).filter(x => /^-?\d+$/.test(x)) };
        if (!["deg", "rad", "grad"].includes(s.ang)) s.ang = "deg";
        if (![64, 32, 16, 8].includes(s.bits)) s.bits = 64;
        if (!["hex", "dec", "oct", "bin"].includes(s.base)) s.base = "dec";
        if (!["ar", "lo", "ro", "rc"].includes(s.shift)) s.shift = "ar";
        if (!s.conv || typeof s.conv !== "object") s.conv = {};
        return s;
    }
    let st = load();
    const save = () => zzStore(KEY, st);
    window.ZZCalcApp = { get state() { return st; }, save, el, esc, toast };
    let tt;
    function toast(s) { $("toast").textContent = s; $("toast").classList.add("show"); clearTimeout(tt); tt = setTimeout(() => $("toast").classList.remove("show"), 1800); }

    // ---- 模式 ----
    const MODES = [["計算機"], ["std", "標準", "+−"], ["sci", "科學", "ƒx"], ["graph", "繪圖", "∿"], ["prog", "程式設計人員", "01"], ["date", "日期計算", "31"],
        ["轉換器"], ["currency", "貨幣", "$"]].concat(Object.keys(U).map(k => [k, U[k].name, U[k].icon]));
    const NAME = Object.fromEntries(MODES.filter(m => m[1]).map(m => [m[0], m[1]]));
    const isConv = m => m === "currency" || !!U[m];
    const root = $("calc"), wide = () => matchMedia("(min-width: 900px)").matches;
    MODES.forEach(m => {
        if (!m[1]) { $("modes").appendChild(el("b", "", m[0])); return; }
        const b = el("button", "", "<i>" + m[2] + "</i>" + m[1]);
        b.dataset.mode = m[0];
        b.onclick = () => { setMode(m[0]); menu(false); };
        $("modes").appendChild(b);
    });
    function menu(open) { root.classList.toggle("menu", open); $("menuBtn").setAttribute("aria-expanded", open); if (open) { side(false); const on = $("modes").querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest" }); } }
    function side(open) { root.classList.toggle("side", open); $("histBtn").setAttribute("aria-expanded", open); if (open) menu(false); }
    $("menuBtn").onclick = () => menu(!root.classList.contains("menu"));
    $("histBtn").onclick = () => { tab = "h"; side(!root.classList.contains("side")); drawSide(); };
    $("sideX").onclick = () => side(false);

    let mode = "std";
    const calcs = { std: new Calc("std"), sci: new Calc("sci"), prog: new Calc("prog") };
    let C = calcs.std;
    Object.keys(calcs).forEach(k => { calcs[k].onHistory = (t, v) => { st.hist[k].unshift({ t: t + " =", v: v.toString() }); st.hist[k].length = Math.min(st.hist[k].length, 50); save(); }; });
    function setMode(m) {
        if (!NAME[m]) m = "std";
        mode = m; st.mode = m; save();
        const view = calcs[m] ? "calc" : m === "graph" ? "graph" : m === "date" ? "date" : "conv";
        root.dataset.view = view; root.dataset.mode = m;
        $("modeName").textContent = NAME[m];
        document.title = NAME[m] + "計算機 — 宅宅仔十三";
        if (isConv(m)) document.title = NAME[m] + "換算 — 宅宅仔十三";
        [["calc", "vCalc"], ["graph", "vGraph"], ["date", "vDate"], ["conv", "vConv"]].forEach(([v, id]) => { $(id).hidden = v !== view; });
        $("modes").querySelectorAll("button").forEach(b => { const on = b.dataset.mode === m; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
        side(false); closePop();
        if (view === "calc") { C = calcs[m]; second = false; bitMode = false; $("sciBar").hidden = m !== "sci"; $("progBar").hidden = $("bases").hidden = m !== "prog"; build(); draw(); }
        if (view === "date") drawDate();
        if (view === "conv") openConv();
        if (window.ZZGraphUI) ZZGraphUI.show(view === "graph");
    }

    // ---- 按鍵：[代號, 顯示, 說明, 樣式] ----
    const sup = (a, b) => a + "<sup>" + b + "</sup>";
    const K = {
        pct: ["%", "百分比"], ce: ["CE", "清除這次輸入"], c: ["C", "全部清除"], bk: ["⌫", "刪除一個字"],
        inv: [sup("1/", "") + "x", "倒數"], sqr: [sup("x", "2"), "平方"], sqrt: ["√x", "平方根"], "/": ["÷", "除"], "*": ["×", "乘"], "-": ["−", "減"], "+": ["+", "加"],
        neg: ["±", "正負號"], ".": [".", "小數點", "n"], "=": ["=", "等於", "eq"],
        "2nd": ["2nd", "切換第二組功能"], pi: ["π", "圓周率"], e: ["e", "自然常數"], abs: ["|x|", "絕對值"], exp10: ["exp", "輸入 10 的次方"], mod: ["mod", "餘數"],
        "(": ["(", "左括號", "par"], ")": [")", "右括號", "par"], fact: ["n!", "階乘"], "^": [sup("x", "y"), "x 的 y 次方"], pow10: [sup("10", "x"), "10 的 x 次方"], log: ["log", "常用對數"], ln: ["ln", "自然對數"],
        cube: [sup("x", "3"), "立方"], cbrt: ["<sup>3</sup>√x", "立方根"], yroot: ["<sup>y</sup>√x", "x 開 y 次方根"], pow2: [sup("2", "x"), "2 的 x 次方"], logb: ["log<sub>y</sub>x", "以 y 為底的對數"], exp: [sup("e", "x"), "e 的 x 次方"],
        lsh: ["«", "左移"], rsh: ["»", "右移"], prmod: ["%", "餘數"], not: ["NOT", "每個位元反過來"]
    };
    for (let i = 0; i < 10; i++) K[i] = [String(i), String(i), "n"];
    ["00", "000", "0000"].forEach(z => { K[z] = [z, "一次輸入 " + z.length + " 個 0", "n z"]; });
    "ABCDEF".split("").forEach(c => { K[c] = [c, "十六進位 " + c, "n"]; });
    const PAD = {
        std: [4, "pct ce c bk ( ) inv sqr sqrt / 7 8 9 * 4 5 6 - 1 2 3 + neg 0 . =t 00 000 0000"],
        sci: [5, "2nd pi e c bk sqr inv abs exp10 mod sqrt ( ) fact / ^ 7 8 9 * pow10 4 5 6 - log 1 2 3 + ln neg 0 . =t pct 00 000 0000"],
        sci2: [5, "2nd pi e c bk cube inv abs exp10 mod cbrt ( ) fact / yroot 7 8 9 * pow2 4 5 6 - logb 1 2 3 + exp neg 0 . =t pct 00 000 0000"],
        prog: [5, "A lsh rsh c bk B ( ) prmod / C 7 8 9 * D 4 5 6 - E 1 2 3 + F neg 0 . =t not 00 000 0000"]
    };
    let second = false, bitMode = false, shown = "";
    // 建一組按鍵。keys 的 =t 是佔兩列高的等號
    function pad(box, cols, keys, act) {
        box.style.setProperty("--cols", cols);
        box.textContent = "";
        keys.forEach(k0 => {
            const k = k0 === "=t" ? "=" : k0, d = K[k], b = el("button", (d[2] || "") + (k0 === "=t" ? " tall" : ""), d[0]);
            b.dataset.k = k; b.title = d[1]; b.setAttribute("aria-label", d[1]);
            b.onclick = () => act(k);
            box.appendChild(b);
        });
    }
    function build() {
        const id = mode === "sci" && second ? "sci2" : mode;
        pad($("pad"), PAD[id][0], PAD[id][1].split(" "), press);
        shown = id;
    }

    // 記憶鍵附中文（作者 要求）
    const MEM = [["mc", "MC", "清除記憶"], ["mr", "MR", "讀取記憶"], ["m+", "M+", "加到記憶"], ["m-", "M−", "從記憶減"], ["ms", "MS", "存入記憶"], ["ml", "M▾", "記憶清單"]];
    MEM.forEach(([k, t, zh]) => { const b = el("button", "", t + "<small>" + zh + "</small>"); b.dataset.k = k; b.title = zh; b.setAttribute("aria-label", t + " " + zh); b.onclick = () => memory(k); $("mem").appendChild(b); });
    const mems = () => mode === "prog" ? st.mem.p : st.mem.d;
    const back = s => mode === "prog" ? BigInt.asIntN(st.bits, BigInt(s)) : new D(s);
    function memory(k, i) {
        const m = mems(), at = i || 0;
        if (k === "ml") { tab = "m"; if (!wide()) side(true); drawSide(); return; }
        if (C.err) return;
        const add = s => { const a = back(m[at] || "0"), v = C.cur; m[at] = (mode === "prog" ? BigInt.asIntN(64, s > 0 ? a + v : a - v) : s > 0 ? a.plus(v) : a.minus(v)).toString(); };
        if (k === "mc") m.length = 0;
        if (k === "mr") { if (!m.length) return; C.recall(back(m[at])); if (i !== undefined) side(false); }
        if (k === "ms") { m.unshift(C.cur.toString()); m.length = Math.min(m.length, 50); }
        if (k === "m+") add(1);
        if (k === "m-") add(-1);
        if (k === "del") m.splice(at, 1);
        if (C.ent !== null && /^m[s+-]$/.test(k)) { const v = C.cur; C.ent = null; C.cur = v; }   // 存完再按數字，從頭輸入
        save(); draw();
    }

    // ---- 按下按鍵 ----
    function press(k) {
        if (k === "2nd") { second = !second; build(); draw(); return; }
        if (k === "ce") C.ce();
        else if (k === "c") { if (mode !== "std" && C.ent !== null && !C.err) C.ce(); else C.clear(); }
        else if (/^0+$/.test(k)) for (let i = 0; i < k.length; i++) C.run2(() => C.digit("0"));
        else if (/^[1-9A-F]$/.test(k)) C.run2(() => C.digit(k));
        else if (k === ".") C.run2(() => C.point());
        else if (k === "bk") C.back();
        else if (k === "neg") C.neg();
        else if (k === "=") C.eq();
        else if (k === "(") C.open();
        else if (k === ")") C.close();
        else if (k === "pct") C.percent();
        else if (k === "pi") constant(PI, "π");
        else if (k === "e") constant(E, "e");
        else if (k === "rand") constant(new D(D.random(32)), null);
        else if (k === "exp10") C.expo();
        else if (k === "prmod") C.op("mod");
        else if (k === "lsh" || k === "rsh") shift(k);
        else if (C.K.un[k]) C.unary(k);
        else if (C.K.bin[k]) C.op(k);
        draw();
    }
    function constant(v, n) { if (C.err) C.clear(); C.constant(v, n); }
    function shift(k) {
        const l = k === "lsh";
        if (st.shift === "ro") C.unary(l ? "rol" : "ror");
        else if (st.shift === "rc") C.unary(l ? "rolc" : "rorc");
        else C.op(l ? "lsh" : st.shift === "lo" ? "ursh" : "rsh");
    }

    // ---- 函數選單 ----
    const TR = ["sin", "cos", "tan", "sec", "csc", "cot"];
    let popNow = "", arc = false, hyp = false;
    function closePop() { popNow = ""; $("pop").hidden = true; document.querySelectorAll("[data-pop]").forEach(b => b.setAttribute("aria-expanded", "false")); }
    document.querySelectorAll("[data-pop]").forEach(b => { b.onclick = () => { const p = b.dataset.pop; if (popNow === p) { closePop(); return; } closePop(); popNow = p; b.setAttribute("aria-expanded", "true"); drawPop(); }; });
    function drawPop() {
        const p = $("pop"); p.hidden = false; p.textContent = "";
        const grid = (cols, list) => { const g = el("div", "pad"); g.style.setProperty("--cols", cols); list.forEach(([k, t, zh]) => { const b = el("button", "", t + (zh ? "<small>" + zh + "</small>" : "")); b.dataset.fn = k; b.onclick = () => { press(k); closePop(); }; g.appendChild(b); }); p.appendChild(g); };
        if (popNow === "trig") {
            const bar = el("div", "bar");
            [["2nd", "反函數", () => { arc = !arc; }, arc], ["hyp", "雙曲", () => { hyp = !hyp; }, hyp]].forEach(([t, zh, f, on]) => { const b = el("button", "", t + "<small>" + zh + "</small>"); b.setAttribute("aria-pressed", on); b.onclick = () => { f(); drawPop(); }; bar.appendChild(b); });
            p.appendChild(bar);
            grid(3, TR.map(n => { const k = (arc ? "a" : "") + n + (hyp ? "h" : ""); return [k, n + (hyp ? "h" : "") + (arc ? "<sup>−1</sup>" : "")]; }));
        }
        if (popNow === "func") grid(3, [["abs", "|x|", "絕對值"], ["floor", "⌊x⌋", "無條件捨去"], ["ceil", "⌈x⌉", "無條件進位"], ["rand", "rand", "隨機數"], ["dms", "→dms", "度轉度分秒"], ["deg", "→deg", "度分秒轉度"]]);
        if (popNow === "bitw") grid(3, [["and", "AND", "都是 1 才是 1"], ["or", "OR", "有 1 就是 1"], ["not", "NOT", "0 和 1 互換"], ["nand", "NAND", "AND 再反過來"], ["nor", "NOR", "OR 再反過來"], ["xor", "XOR", "不同才是 1"]]);
        if (popNow === "shift") {
            [["ar", "算術移位（保留正負號）"], ["lo", "邏輯移位（左邊補 0）"], ["ro", "迴旋移位（移出去的從另一邊回來）"], ["rc", "透過進位迴旋移位"]].forEach(([k, t]) => {
                const l = el("label"), r = el("input"); r.type = "radio"; r.name = "shift"; r.checked = st.shift === k;
                r.onchange = () => { st.shift = k; save(); closePop(); };
                l.append(r, t); p.appendChild(l);
            });
            p.appendChild(el("p", "", "選好後按 « 左移、» 右移。"));
        }
    }
    const ANG = ["deg", "rad", "grad"], SIZE = { 64: "QWORD", 32: "DWORD", 16: "WORD", 8: "BYTE" };
    $("angBtn").onclick = () => { st.ang = ANG[(ANG.indexOf(st.ang) + 1) % 3]; save(); draw(); };
    $("feBtn").onclick = () => { C.fe = !C.fe; if (C.ent !== null) { C.ent = null; } draw(); };
    $("sizeBtn").onclick = () => { st.bits = st.bits === 8 ? 64 : st.bits / 2; C.setBits(st.bits); save(); draw(); };
    $("padBtn").onclick = () => { bitMode = !bitMode; draw(); };
    const BASES = [["hex", "HEX", "十六"], ["dec", "DEC", "十"], ["oct", "OCT", "八"], ["bin", "BIN", "二"]];
    BASES.forEach(([k, t, zh]) => { const b = el("button", "", "<b>" + t + " " + zh + "</b><span></span>"); b.dataset.base = k; b.onclick = () => { st.base = k; C.setBase(k); save(); draw(); }; $("bases").appendChild(b); });

    // ---- 畫面 ----
    const disp = $("disp");
    function fit(node, max, min) {   // 字太長就縮小，縮到底就換行
        let s = max; node.style.fontSize = s + "px";
        node.style.whiteSpace = "nowrap";
        while (s > min && node.scrollWidth > node.clientWidth + 1) { s -= s > 24 ? 6 : 2; node.style.setProperty("font-size", s + "px"); }
        node.style.whiteSpace = "";
    }
    function draw() {
        calcs.sci.angle = st.ang; calcs.prog.bits !== st.bits && calcs.prog.setBits(st.bits); if (calcs.prog.base !== st.base) calcs.prog.setBase(st.base);
        const txt = C.display, e = !!C.err;
        disp.textContent = txt; disp.classList.toggle("err", e);
        if (e) { disp.style.fontSize = ""; } else fit(disp, 48, 20);
        const ln = $("line"); ln.firstElementChild.textContent = C.line; ln.classList.remove("long");
        if (ln.scrollHeight > ln.clientHeight + 1 || ln.clientHeight > 52) ln.classList.add("long");   // 超過兩行先縮小字，再長就往下長，不截斷
        ln.scrollTop = 1e6;
        const has = mems().length > 0;
        $("mem").querySelectorAll("button").forEach(b => { const k = b.dataset.k; b.disabled = (e && k !== "ml") || (!has && (k === "mc" || k === "mr")); });
        const p = $("pad"), q = k => p.querySelector('[data-k="' + CSS.escape(k) + '"]');
        if (mode !== "std") { const ce = C.ent !== null && !e, b = q("c"); b.textContent = ce ? "CE" : "C"; b.title = ce ? K.ce[1] : K.c[1]; b.setAttribute("aria-label", b.title); }
        if (q("(")) q("(").innerHTML = C.openCount ? "(<sub>" + C.openCount + "</sub>" : "(";
        // 出錯時只留數字和清除
        p.querySelectorAll("button").forEach(b => { b.disabled = e && !/^([0-9.]|0+|ce|c|bk|2nd|pi|e)$/.test(b.dataset.k); });
        if (mode === "sci") {
            q("2nd").classList.toggle("on2", second);
            $("angBtn").innerHTML = st.ang.toUpperCase() + "<small>" + { deg: "角度", rad: "弧度", grad: "梯度" }[st.ang] + "</small>";
            $("feBtn").setAttribute("aria-pressed", C.fe);
        }
        if (mode === "prog") {
            const max = { hex: 16, dec: 10, oct: 8, bin: 2 }[st.base];
            p.querySelectorAll(".n").forEach(b => { const k = b.dataset.k; if (k === ".") b.disabled = true; else if (k.length === 1 && parseInt(k, 16) >= max) b.disabled = true; });
            $("sizeBtn").innerHTML = SIZE[st.bits] + "<small>" + st.bits + " 位元</small>";
            $("bases").querySelectorAll("button").forEach(b => { b.setAttribute("aria-pressed", b.dataset.base === st.base); b.lastChild.textContent = C.show(C.cur, b.dataset.base); });
            $("padBtn").setAttribute("aria-pressed", bitMode);
            if (bitMode) drawBits();
        }
        $("bitsPad").hidden = !(mode === "prog" && bitMode); p.hidden = mode === "prog" && bitMode;
        drawSide();
    }
    function drawBits() {
        const box = $("bitsPad"), v = BigInt.asUintN(64, BigInt.asUintN(st.bits, C.cur));
        if (!box.children.length) for (let g = 15; g >= 0; g--) {
            const d = el("div");
            for (let i = 3; i >= 0; i--) { const n = g * 4 + i, b = el("button"); b.dataset.i = n; b.onclick = () => { C.flip(n); draw(); }; d.appendChild(b); }
            d.appendChild(el("small", "", String(g * 4))); box.appendChild(d);
        }
        box.querySelectorAll("button").forEach(b => { const i = +b.dataset.i, on = (v >> BigInt(i)) & 1n; b.textContent = on ? "1" : "0"; b.className = on ? "one" : ""; b.disabled = i >= st.bits; b.setAttribute("aria-label", "第 " + i + " 位元，目前 " + (on ? 1 : 0)); });
    }

    // ---- 紀錄、記憶清單 ----
    let tab = "h";
    $("tabH").onclick = () => { tab = "h"; drawSide(); }; $("tabM").onclick = () => { tab = "m"; drawSide(); };
    function drawSide() {
        if (!calcs[mode]) return;
        $("tabH").setAttribute("aria-selected", tab === "h"); $("tabM").setAttribute("aria-selected", tab === "m");
        const box = $("sideList"); box.textContent = "";
        const list = tab === "h" ? st.hist[mode] : mems();
        if (!list.length) { box.appendChild(el("p", "h-empty", tab === "h" ? "還沒有紀錄。算完會列在這裡，點一下就能拿回來用。" : "記憶是空的。按 MS 把目前的數字存進來。")); return; }
        list.forEach((x, i) => {
            const d = el("div", "h-item"), b = el("button");
            if (tab === "h") {
                b.innerHTML = "<small>" + esc(x.t) + "</small><b>" + esc(C.K.fmt(back(x.v))) + "</b>";
                b.onclick = () => { C.recall(back(x.v)); side(false); draw(); };
                d.appendChild(b);
            } else {
                b.innerHTML = "<b>" + esc(C.K.fmt(back(x))) + "</b>";
                b.onclick = () => memory("mr", i);
                const o = el("div", "ops");
                [["del", "刪除"], ["m+", "M+ 加上"], ["m-", "M− 減去"]].forEach(([k, t]) => { const q = el("button", "", t); q.onclick = () => memory(k, i); o.appendChild(q); });
                d.append(b, o);
            }
            box.appendChild(d);
        });
        const c = el("button", "btn small h-clear", tab === "h" ? "清除歷程紀錄" : "清除全部記憶");
        c.onclick = () => { list.length = 0; save(); draw(); };
        box.appendChild(c);
    }

    // ---- 日期計算 ----
    const DAY = 86400000, zhD = new Intl.DateTimeFormat("zh-TW", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long" });
    const utc = (y, m, d) => { const t = new Date(0); t.setUTCFullYear(y, m, d); return t; };
    const today = () => { const n = new Date(); return utc(n.getFullYear(), n.getMonth(), n.getDate()); };
    function addMonths(d, n) { const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, last = utc(y, m + 1, 0).getUTCDate(); return utc(y, m, Math.min(d.getUTCDate(), last)); }
    function drawDate() {
        const add = $("dMode").value === "add", out = $("dOut");
        $("dDiff").hidden = add; $("dAdd").hidden = !add;
        ["d1", "d2", "d3"].forEach(i => { if (!$(i).value && !$(i).dataset.touched) $(i).valueAsDate = today(); });
        const okD = i => { const v = $(i).valueAsDate; return v && $(i).validity.valid ? v : null; };
        if (add) {
            const a = okD("d3"), n = ["dY", "dM", "dD"].map(i => { const e = $(i); return e.value === "" ? 0 : e.validity.valid ? +e.value : NaN; });
            if (!a) { out.textContent = "請選日期（西元 1601 到 9999 年）"; return; }
            if (n.some(isNaN)) { out.textContent = "年和月請填 0 到 999，天請填 0 到 99999 的整數"; return; }
            const s = +document.querySelector("[name=dOp]:checked").value;
            const r = new Date(+addMonths(a, s * (n[0] * 12 + n[1])) + s * n[2] * DAY), y = r.getUTCFullYear();
            out.innerHTML = isNaN(r) || y < 1 || y > 9999 ? "結果超出能算的範圍" : "日期<strong>" + zhD.format(r) + "</strong>";
            return;
        }
        let a = okD("d1"), b = okD("d2");
        if (!a || !b) { out.textContent = "請選兩個日期（西元 1601 到 9999 年）"; return; }
        if (a > b) [a, b] = [b, a];
        const days = Math.round((b - a) / DAY);
        if (!days) { out.innerHTML = "相差<strong>同一天</strong>"; return; }
        let mo = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
        if (addMonths(a, mo) > b) mo--;
        const rest = Math.round((b - addMonths(a, mo)) / DAY);
        const parts = [[Math.floor(mo / 12), "年"], [mo % 12, "個月"], [Math.floor(rest / 7), "週"], [rest % 7, "天"]].filter(p => p[0]).map(p => p[0] + " " + p[1]).join("、");
        const all = days.toLocaleString("zh-TW") + " 天";
        out.innerHTML = "相差<strong>" + (parts === days + " 天" ? all : parts) + "</strong>" + (parts === days + " 天" ? "" : "共 " + all);
    }
    ["dMode", "d1", "d2", "d3", "dY", "dM", "dD"].forEach(i => $(i).addEventListener("input", () => { $(i).dataset.touched = "1"; drawDate(); }));
    document.querySelectorAll("[name=dOp]").forEach(r => { r.onchange = drawDate; });

    // ---- 轉換器：兩個數字，點哪個就輸入哪個 ----
    const cv = { str: "1", on: 0, sel: [0, 1], fresh: true };
    let fx = null;   // 匯率，1 新台幣等於多少。跟匯率換算器共用暫存
    const MAIN = ["TWD", "USD", "JPY", "KRW", "CNY", "HKD", "MOP", "EUR", "GBP", "VND", "THB", "SGD", "MYR", "PHP", "IDR", "AUD", "NZD", "CAD", "CHF"];
    const ALIAS = { TWD: "新台幣", JPY: "日圓", KRW: "韓元", HKD: "港幣", MOP: "澳門幣", THB: "泰銖", AUD: "澳幣", CAD: "加幣", VND: "越南盾" };
    let zhCur = null; try { zhCur = new Intl.DisplayNames(["zh-TW"], { type: "currency" }); } catch (e) { }
    const curName = c => { let n = ALIAS[c]; if (!n && zhCur) try { n = zhCur.of(c); } catch (e) { } return n && n !== c ? n : c; };
    let curs = [];
    const units = () => mode === "currency" ? curs.map(c => [curName(c), c]) : U[mode].units;
    function setFx(d, cached) {
        fx = d.rates; curs = MAIN.filter(c => fx[c]).concat(Object.keys(fx).filter(c => !MAIN.includes(c) && fx[c] > 0).sort());
        const t = new Date(d.time_last_update_unix * 1000);
        $("cvFxTxt").textContent = "匯率更新時間：" + t.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }) + (cached ? "（離線暫存）" : "") + "。市場中間價，實際換匯以銀行牌告為準。";
    }
    function getFx(tell) {
        $("cvFxTxt").textContent = fx ? $("cvFxTxt").textContent : "匯率載入中…";
        return fetch("https://open.er-api.com/v6/latest/TWD").then(r => r.json()).then(d => {
            if (d.result !== "success" || !d.rates || !d.rates.USD) throw 0;
            const keep = { rates: d.rates, time_last_update_unix: d.time_last_update_unix };
            try { localStorage.setItem("fx-twd", JSON.stringify(keep)); } catch (e) { }
            setFx(keep, false); if (mode === "currency") fillUnits(); if (tell) toast("匯率已更新");
        }).catch(() => { if (!fx) $("cvFxTxt").textContent = "匯率載入失敗，請檢查網路後按「更新匯率」。"; else if (tell) toast("連不上，先用上次的匯率"); });
    }
    function openConv() {
        cv.str = "1"; cv.on = 0; cv.fresh = true;
        $("cvFx").hidden = mode !== "currency";
        if (mode === "currency") {
            if (!fx) try { const c = JSON.parse(localStorage.getItem("fx-twd") || "null"); if (c && c.rates && c.rates.USD) setFx(c, true); } catch (e) { }
            getFx();
        }
        fillUnits();
    }
    function fillUnits() {
        const u = units(), sv = Array.isArray(st.conv[mode]) ? st.conv[mode] : [];
        const at = (id, d) => { const i = u.findIndex(x => x[0] + "|" + x[1] === id || (mode === "currency" && x[1] === id)); return i < 0 ? d : i; };
        const c = U[mode] || { from: Math.max(0, curs.indexOf("USD")), to: Math.max(0, curs.indexOf("TWD")) };
        cv.sel = [at(sv[0], c.from), at(sv[1], c.to)];
        [0, 1].forEach(i => { const s = $("cvU" + i); s.textContent = ""; u.forEach((x, k) => s.add(new Option(x[0] + (x[1] !== x[0] ? " " + x[1] : ""), k))); s.value = cv.sel[i]; });
        drawConv();
    }
    const calcU = (v, a, b) => mode === "currency" ? v.div(new D(fx[curs[a]])).times(new D(fx[curs[b]])) : convert(mode, v, a, b);
    const cvFmt = v => { if (mode !== "currency") return ZZCalc.fmt(v, 15); const a = v.abs(); return ZZCalc.fmt(a.lt(1) ? v.toSignificantDigits(4) : v.toDecimalPlaces(a.lt(100) ? 4 : 2), 20); };
    const cvVal = () => new D(cv.str.replace(/\.$/, "") || "0");
    function drawConv() {
        const ready = units().length > 0, v = cvVal(), o = 1 - cv.on;
        [0, 1].forEach(i => $("cvBox" + i).classList.toggle("on", cv.on === i));
        $("cvN" + cv.on).textContent = ZZCalc.group(cv.str);
        $("cvN" + o).textContent = ready ? cvFmt(calcU(v, cv.sel[cv.on], cv.sel[o])) : "—";
        [0, 1].forEach(i => { fit($("cvN" + i), 36, 18); $("cvN" + i).setAttribute("aria-label", "數字" + (i ? "二" : "一") + "：" + $("cvN" + i).textContent + (cv.on === i ? "，輸入中" : "，點一下改成輸入這個")); });
        // 大約等於：挑三個數字好讀的單位，再加一個生活比喻
        const about = [], cat = U[mode];
        if (cat && mode !== "temp" && !v.isZero()) {
            const s = cat.units.map((u, i) => [i, calcU(v, cv.sel[cv.on], i)]).filter(([i, x]) => i !== cv.sel[0] && i !== cv.sel[1] && x.abs().gte(".1") && x.abs().lt(1e5))
                .sort((a, b) => Math.abs(a[1].abs().log(10).toNumber() - .7) - Math.abs(b[1].abs().log(10).toNumber() - .7)).slice(0, 3);
            s.forEach(([i, x]) => about.push(ZZCalc.fmt(x.toDecimalPlaces(2), 15) + " " + cat.units[i][0]));
            if (cat.more && v.gt(0)) {
                const base = v.times(new D(cat.units[cv.sel[cv.on]][2])), m = cat.more.map(([n, b]) => [n, base.div(new D(b))]).filter(x => x[1].gte(".5") && x[1].lt(1e4)).sort((a, b) => a[1].cmp(b[1]))[0];
                if (m) about.push(ZZCalc.fmt(m[1].toDecimalPlaces(m[1].lt(10) ? 1 : 0), 15) + " " + m[0]);
            }
        }
        if (mode === "currency" && ready) about.push("1 " + curs[cv.sel[0]] + " = " + cvFmt(calcU(new D(1), cv.sel[0], cv.sel[1])) + " " + curs[cv.sel[1]]);
        $("cvAbout").textContent = about.length ? (mode === "currency" ? "" : "大約等於 ") + about.join("、") : "";
        const tb = $("cvAll"); tb.textContent = "";
        if (ready && document.querySelector(".cv-all").open) units().forEach((u, i) => {
            const tr = el("tr", "", "<td>" + esc(u[0]) + (u[1] !== u[0] ? " <small>" + esc(u[1]) + "</small>" : "") + "</td><td>" + esc(cvFmt(calcU(v, cv.sel[cv.on], i))) + "</td>");
            tr.onclick = () => { $("cvU" + o).value = i; pickU(o); };
            tb.appendChild(tr);
        });
    }
    document.querySelector(".cv-all").addEventListener("toggle", drawConv);
    function pickU(i) { cv.sel[i] = +$("cvU" + i).value; const u = units(); st.conv[mode] = cv.sel.map(k => mode === "currency" ? u[k][1] : u[k][0] + "|" + u[k][1]); save(); drawConv(); }
    [0, 1].forEach(i => {
        $("cvU" + i).onchange = () => pickU(i);
        $("cvN" + i).onclick = () => { if (cv.on === i) return; const v = $("cvN" + i).textContent.replace(/,/g, ""); cv.on = i; cv.str = /^-?\d+(\.\d+)?$/.test(v) ? v : "0"; cv.fresh = true; drawConv(); };
    });
    $("cvSwap").onclick = () => { if (!units().length) return; const [a, b] = cv.sel; $("cvU0").value = b; $("cvU1").value = a; cv.sel[0] = b; pickU(1); };
    $("cvFxBtn").onclick = () => getFx(true);
    pad($("cvPad"), 4, "7 8 9 bk 4 5 6 ce 1 2 3 neg 0 00 000 .".split(" "), cvPress);
    function cvPress(k) {
        if (k === "ce") { cv.str = "0"; cv.fresh = true; }
        else if (k === "bk") { cv.str = cv.str.slice(0, -1); if (!cv.str || cv.str === "-") cv.str = "0"; cv.fresh = false; }
        else if (k === "neg") { if (!["temp", "angle", "currency"].includes(mode) && mode !== "energy" && mode !== "power") { toast("這一類不會是負數"); return; } cv.str = /^-/.test(cv.str) ? cv.str.slice(1) : cvVal().isZero() ? cv.str : "-" + cv.str; }
        else {
            if (cv.fresh) { cv.str = "0"; cv.fresh = false; }
            for (const c of k) {
                if (c === ".") { if (!cv.str.includes(".")) cv.str += "."; }
                else if (cv.str === "0" || cv.str === "-0") cv.str = cv.str.replace("0", c);
                else if (cv.str.replace(/\D/g, "").length < 15) cv.str += c;
            }
        }
        drawConv();
    }

    // ---- 存成圖片、存成文字 ----
    const stamp = () => { const n = new Date(), p = x => String(x).padStart(2, "0"); return n.getFullYear() + "-" + p(n.getMonth() + 1) + "-" + p(n.getDate()) + "_" + p(n.getHours()) + p(n.getMinutes()) + p(n.getSeconds()); };
    const fileName = ext => "計算機_" + NAME[mode] + "_" + stamp() + ext;
    function asText() {
        const out = ["計算機：" + NAME[mode], "時間：" + new Date().toLocaleString("zh-TW", { hour12: false }), ""];
        if (calcs[mode]) {
            const l = C.line;
            out.push(/=$/.test(l) || !l ? (l + " " + C.display).trim() : "算式：" + l + "\n目前數字：" + C.display);
            if (mode === "sci") out.push("角度單位：" + { deg: "角度", rad: "弧度", grad: "梯度" }[st.ang]);
            if (mode === "prog" && !C.err) out.push("", ...BASES.map(([k, t, zh]) => t + " " + zh + "進位：" + C.show(C.cur, k)), "字組：" + SIZE[st.bits] + "（" + st.bits + " 位元）");
            const m = mems().map(x => C.K.fmt(back(x))), h = st.hist[mode].map(x => x.t + " " + C.K.fmt(back(x.v)));
            if (m.length) out.push("", "記憶", ...m);
            if (h.length) out.push("", "歷程紀錄（新的在上面）", ...h);
        } else if (mode === "graph") out.push(ZZGraphUI.text());
        else if (mode === "date") {
            const add = $("dMode").value === "add", v = i => $(i).value.replace(/-/g, "/") || "未選";
            out.push(add ? v("d3") + (document.querySelector("[name=dOp]:checked").value === "1" ? " 加上 " : " 減去 ") + [["dY", " 年"], ["dM", " 個月"], ["dD", " 天"]].map(([i, t]) => ($(i).value || 0) + t).join(" ") : "從 " + v("d1") + " 到 " + v("d2"));
            out.push([...$("dOut").childNodes].map(n => n.textContent).join(" "));
        } else {
            const u = units(), nm = i => u[i][0] + (u[i][1] !== u[i][0] ? " " + u[i][1] : ""), v = cvVal();
            if (!u.length) out.push("還沒有匯率資料");
            else {
                out.push($("cvN0").textContent + " " + nm(cv.sel[0]) + " = " + $("cvN1").textContent + " " + nm(cv.sel[1]));
                if (mode === "currency") out.push($("cvFxTxt").textContent);
                out.push("", "換算成全部單位", ...u.map((x, i) => nm(i) + "：" + cvFmt(calcU(v, cv.sel[cv.on], i))));
            }
        }
        return out.join("\r\n").replace(/\r?\n/g, "\r\n") + "\r\n";
    }
    $("saveTxt").onclick = () => { ZZCalcExport.text(asText(), fileName(".txt")); if (!window.ZZ13App) toast("已存成文字檔"); };
    $("savePic").onclick = () => {
        const b = $("savePic"), n = fileName(".png"); if (b.disabled) return;
        b.disabled = true; $("toast").classList.remove("show");
        ZZCalcExport.picture().then(x => { ZZCalcExport.download(x, n); if (!window.ZZ13App) toast("已存成圖片"); }).catch(() => toast("這個瀏覽器存不了圖片，請改用 Chrome 或 Edge")).then(() => { b.disabled = false; });
    };

    // ---- 鍵盤、複製貼上 ----
    const KEYS = { "/": "/", "*": "*", "-": "-", "+": "+", "=": "=", Enter: "=", Escape: "c", Delete: "ce", Backspace: "bk", ".": ".", ",": ".", F9: "neg", "(": "(", ")": ")" };
    const KSTD = { "%": "pct", "@": "sqrt", q: "sqr", r: "inv" }, KSCI = { "^": "^", y: "^", "!": "fact", s: "sin", o: "cos", t: "tan", l: "log", n: "ln", p: "pi", e: "e", "@": "sqrt", q: "sqr", r: "inv", "#": "cube", "|": "abs", x: "exp10", d: "mod", "%": "pct" };
    const KPROG = { "%": "prmod", "&": "and", "|": "or", "^": "xor", "~": "not", "<": "lsh", ">": "rsh" };
    const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    document.addEventListener("keydown", e => {
        if (document.querySelector(".zz-ask")) return;
        if (e.key === "Escape" && (root.classList.contains("menu") || root.classList.contains("side") || popNow)) { menu(false); side(false); closePop(); return; }
        if (e.altKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); setMode(["std", "sci", "graph", "prog", "date"][e.key - 1]); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
        const c = calcs[mode], conv = isConv(mode);
        if (!c && !conv) return;
        let k = /^\d$/.test(e.key) ? e.key : KEYS[e.key] || (c && { std: KSTD, sci: KSCI, prog: KPROG }[mode][e.key.length === 1 ? e.key.toLowerCase() : e.key]);
        if (mode === "prog" && /^[a-f]$/i.test(e.key)) k = e.key.toUpperCase();
        if (!k) return;
        // Enter 在按鍵上是等號，在其他按鈕（選單、分頁）上照常是按下去
        if (e.key === "Enter" && e.target.tagName === "BUTTON" && !e.target.closest(".pad")) return;
        if (e.key === "Enter" && e.target.tagName === "SUMMARY") return;
        if (conv) { if (k === "c") k = "ce"; if (!/^([\d.]|ce|bk|neg)$/.test(k) && k !== "-") return; e.preventDefault(); cvPress(k === "-" ? "neg" : k); return; }
        if (k === "ce" && mode !== "std") k = "c";
        const b = $("pad").querySelector('[data-k="' + CSS.escape(k) + '"]');
        if (b && b.disabled) return;
        if (C.err && !b) return;
        e.preventDefault();
        if (b) { b.classList.add("hit"); setTimeout(() => b.classList.remove("hit"), 120); }
        if (e.key === "Escape") { C.clear(); draw(); } else press(k);
    });
    // 複製結果：沒有選取文字時，Ctrl+C 複製目前的數字
    document.addEventListener("copy", e => {
        if (typing(e) || String(getSelection())) return;
        const s = calcs[mode] && !C.err ? C.display : isConv(mode) ? $("cvN" + cv.on).textContent : "";
        if (!s) return;
        e.clipboardData.setData("text/plain", s.replace(/[, ]/g, "")); e.preventDefault(); toast("已複製 " + s);
    });
    disp.title = "點一下複製結果";
    disp.onclick = () => { if (C.err || String(getSelection())) return; const s = C.display.replace(/[, ]/g, ""); if (navigator.clipboard) navigator.clipboard.writeText(s).then(() => toast("已複製結果"), () => { }); };
    document.addEventListener("paste", e => {
        if (typing(e)) return;
        const s = (e.clipboardData.getData("text/plain") || "").trim().replace(/[,\s_$]/g, "").replace(/−/g, "-");
        try {
            if (mode === "prog") {
                const m = /^(-?)(0x|0b|0o)?([0-9a-f]+)$/i.exec(s); if (!m) throw 0;
                const v = BigInt((m[2] ? m[2].toLowerCase() : { hex: "0x", dec: "", oct: "0o", bin: "0b" }[st.base]) + m[3]);
                C.recall(BigInt.asIntN(st.bits, m[1] ? -v : v)); draw();
            } else if (calcs[mode]) { if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d{1,4})?$/i.test(s)) throw 0; C.recall(new D(s)); draw(); }
            else if (isConv(mode)) { if (!/^-?\d{1,15}(\.\d+)?$/.test(s)) throw 0; cv.str = s; cv.fresh = true; drawConv(); }
            else return;
        } catch (x) { toast("剪貼簿裡不是能用的數字"); }
    });

    // 另一個視窗（主視窗、桌面精靈）改了記憶或紀錄，這裡跟著更新
    window.addEventListener("storage", e => { if (e.key !== KEY) return; const n = load(); st.mem = n.mem; st.hist = n.hist; if (calcs[mode]) draw(); });
    let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (wide()) { menu(false); side(false); } if (calcs[mode]) draw(); if (isConv(mode)) drawConv(); }, 80); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (calcs[mode]) draw(); });

    // 網址 #sci 這類直接開到指定的模式
    const hash = () => { const h = decodeURIComponent(location.hash.slice(1)); return NAME[h] ? h : ""; };
    window.addEventListener("hashchange", () => { if (hash()) setMode(hash()); });
    setMode(hash() || st.mode);
})();
