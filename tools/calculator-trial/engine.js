// 計算核心：標準、科學、程式設計人員共用。只管計算和算式文字，不碰畫面。
// 數字用 decimal.js（內部 64 位精度），所以 0.1 + 0.2 會剛好等於 0.3。程式設計人員用 BigInt。
(function (root) {
    "use strict";
    const D = root.Decimal.clone({ precision: 64, rounding: 4, maxE: 9999, minE: -9999, toExpPos: 40, toExpNeg: -40, modulo: 1 });
    const ERR = { zero: "無法除以零", undef: "結果未定義", input: "輸入無效", over: "溢位" };
    const fail = k => { const e = new Error(ERR[k]); e.calc = true; throw e; };
    const PI = D.acos(-1), E = D.exp(1);

    // 去掉計算尾數的誤差：留 50 位，極小的值當成 0
    function clean(v) {
        if (v.isNaN()) fail("input");
        if (!v.isFinite()) fail("over");
        return v.abs().lt("1e-9990") ? new D(0) : v.toSignificantDigits(50);
    }
    const near = v => v.toSignificantDigits(40);   // 判斷是不是整數前先收掉誤差
    const tiny = v => v.abs().lt("1e-50") ? new D(0) : v;
    function sub(a, b) {   // 相減後只剩誤差時算成 0，例如 (√2)² − 2
        const r = a.minus(b), m = D.max(a.abs(), b.abs());
        return !r.isZero() && r.abs().lt(m.times("1e-45")) ? new D(0) : r;
    }
    const div = (a, b) => b.isZero() ? fail(a.isZero() ? "undef" : "zero") : a.div(b);

    // ---- 角度 ----
    const FULL = { deg: 360, rad: null, grad: 400 };
    function sc(x, unit) {   // 回傳 [sin, cos]
        if (unit !== "rad") {
            const full = FULL[unit], q = x.mod(full), k = q.div(full / 4);
            if (k.isInteger()) { const i = ((k.toNumber() % 4) + 4) % 4; return [new D([0, 1, 0, -1][i]), new D([1, 0, -1, 0][i])]; }
            x = q.times(PI).div(full / 2);
        } else if (x.e > 60) fail("input");
        return [tiny(x.sin()).toSignificantDigits(50), tiny(x.cos()).toSignificantDigits(50)];
    }
    const back = (r, unit) => unit === "rad" ? r : r.times(FULL[unit] / 2).div(PI);
    const inv = (n, d) => d.isZero() ? fail("input") : n.div(d);
    const one = new D(1);
    const in1 = x => x.abs().gt(1) ? fail("input") : x;
    const out1 = x => x.abs().lt(1) ? fail("input") : one.div(x);
    const acot = x => x.isZero() ? PI.div(2) : one.div(x).atan();
    const TRIG = {
        sin: (x, u) => sc(x, u)[0], cos: (x, u) => sc(x, u)[1],
        tan: (x, u) => { const [s, c] = sc(x, u); return inv(s, c); },
        sec: (x, u) => inv(one, sc(x, u)[1]), csc: (x, u) => inv(one, sc(x, u)[0]),
        cot: (x, u) => { const [s, c] = sc(x, u); return inv(c, s); },
        asin: (x, u) => back(in1(x).asin(), u), acos: (x, u) => back(in1(x).acos(), u), atan: (x, u) => back(x.atan(), u),
        asec: (x, u) => back(out1(x).acos(), u), acsc: (x, u) => back(out1(x).asin(), u), acot: (x, u) => back(acot(x), u),
        sinh: x => x.sinh(), cosh: x => x.cosh(), tanh: x => x.tanh(),
        sech: x => one.div(x.cosh()), csch: x => inv(one, x.sinh()), coth: x => inv(one, x.tanh()),
        asinh: x => x.asinh(), acosh: x => x.lt(1) ? fail("input") : x.acosh(), atanh: x => x.abs().gte(1) ? fail("input") : x.atanh(),
        asech: x => x.lte(0) || x.gt(1) ? fail("input") : one.div(x).acosh(),
        acsch: x => inv(one, x).asinh(), acoth: x => x.abs().lte(1) ? fail("input") : one.div(x).atanh()
    };
    const trigName = n => n[0] === "a" ? n.slice(1) + "⁻¹" : n;

    // ---- 階乘（非整數用 Gamma 函數）----
    const BERN = [[1, 6], [-1, 30], [1, 42], [-1, 30], [5, 66], [-691, 2730], [7, 6], [-3617, 510], [43867, 798], [-174611, 330], [854513, 138], [-236364091, 2730], [8553103, 6], ["-23749461029", 870], ["8615841276005", 14322], ["-7709321041217", 510]];
    function fact(x) {
        x = near(x);
        if (x.gt(3300)) fail("over");
        if (x.isInteger()) {
            if (x.isNegative() && !x.isZero()) fail("input");
            let r = one;
            for (let i = 2, n = x.toNumber(); i <= n; i++) r = r.times(i);
            return r;
        }
        if (x.lt(-1000)) fail("input");
        let z = x.plus(1), p = one;
        while (z.lt(60)) { p = p.times(z); z = z.plus(1); }
        let s = z.minus(.5).times(z.ln()).minus(z).plus(PI.times(2).ln().div(2)), zp = z;
        BERN.forEach(([n, d], i) => { const k = 2 * (i + 1); s = s.plus(new D(n).div(d).div(k * (k - 1)).div(zp)); zp = zp.times(z).times(z); });
        return s.exp().div(p);
    }

    function pow(a, b) {
        if (a.isZero() && b.isNegative() && !b.isZero()) fail("zero");
        if (a.isNegative() && !a.isZero() && !near(b).isInteger()) fail("input");
        return near(b).isInteger() ? a.pow(near(b)) : a.pow(b);
    }
    function root_(a, n) {
        if (n.isZero()) fail("input");
        const k = near(n);
        if (a.isNegative() && !a.isZero()) {
            if (!k.isInteger() || k.mod(2).isZero()) fail("input");
            return a.abs().pow(one.div(n)).neg();
        }
        if (a.isZero() && n.isNegative()) fail("zero");
        return a.pow(one.div(n));
    }
    const pos = x => x.lte(0) ? fail("input") : x;
    // 度.分秒：1.5 度 = 1.30，也就是 1 度 30 分
    function toDms(x) {
        const s = x.isNegative() ? -1 : 1, a = near(x.abs()), d = a.floor(), m = a.minus(d).times(60), mi = near(m).floor();
        return d.plus(mi.div(100)).plus(m.minus(mi).times(60).div(10000)).times(s);
    }
    function toDeg(x) {
        const s = x.isNegative() ? -1 : 1, a = near(x.abs()), d = a.floor(), m = near(a.minus(d).times(100)), mi = m.floor();
        return d.plus(mi.div(60)).plus(m.minus(mi).times(100).div(3600)).times(s);
    }

    // 單一數字的運算：[計算, 算式文字]
    const fn = (f, name) => ({ f, t: a => name + "(" + a + ")" });
    const UN = {
        sqr: fn(x => x.times(x), "sqr"), cube: fn(x => x.pow(3), "cube"),
        sqrt: fn(x => x.isNegative() && !x.isZero() ? fail("input") : x.sqrt(), "√"), cbrt: fn(x => x.cbrt(), "∛"),
        inv: fn(x => x.isZero() ? fail("zero") : one.div(x), "1/"), abs: { f: x => x.abs(), t: a => "|" + a + "|" },
        neg: fn(x => x.neg(), "negate"), fact: fn(fact, "fact"),
        pow10: { f: x => pow(new D(10), x), t: a => "10^(" + a + ")" }, pow2: { f: x => pow(new D(2), x), t: a => "2^(" + a + ")" },
        exp: { f: x => x.exp(), t: a => "e^(" + a + ")" },
        log: fn(x => pos(x).log(10), "log"), ln: fn(x => pos(x).ln(), "ln"),
        floor: { f: x => near(x).floor(), t: a => "⌊" + a + "⌋" }, ceil: { f: x => near(x).ceil(), t: a => "⌈" + a + "⌉" },
        dms: fn(toDms, "dms"), deg: fn(toDeg, "degrees")
    };
    Object.keys(TRIG).forEach(n => {
        const hyp = /h$/.test(n), arc = n[0] === "a";
        UN[n] = { f: (x, c) => TRIG[n](x, c.angle), t: (a, u) => trigName(n) + "(" + a + (hyp || arc ? "" : { deg: "°", rad: " rad", grad: " grad" }[u]) + ")" };
    });
    const BIN = {
        "+": { p: 3, s: "+", f: (a, b) => a.plus(b) }, "-": { p: 3, s: "−", f: sub },
        "*": { p: 4, s: "×", f: (a, b) => a.times(b) }, "/": { p: 4, s: "÷", f: div },
        mod: { p: 4, s: "mod", f: (a, b) => { if (b.isZero()) fail("undef"); return near(a).mod(near(b)); } },
        "^": { p: 5, s: "^", f: pow }, yroot: { p: 5, s: "yroot", f: root_ },
        logb: { p: 5, s: "log base", f: (a, b) => { const l = pos(b).ln(); if (near(b).eq(1)) fail("input"); return pos(a).ln().div(l); } }
    };

    // ---- 十進位顯示 ----
    const group = s => { const m = /^(-?)(\d+)(.*)$/.exec(s); return m ? m[1] + m[2].replace(/\B(?=(\d{3})+$)/g, ",") + m[3] : s; };
    function fmt(v, digits, fe) {
        const r = v.toSignificantDigits(digits);
        if (r.isZero()) return fe ? "0.e+0" : "0";
        const fix = r.toFixed();
        if (fe || r.e >= digits || (r.e < -7 && fix.replace(/^-?0\.0*|^-/, "").length - r.e > digits)) {
            const m = r.toExponential().split("e");
            return m[0] + (m[0].includes(".") ? "" : ".") + "e" + m[1];
        }
        return group(fix);
    }

    // ---- 兩種數字的差別 ----
    function decKind(calc) {
        return {
            zero: new D(0), un: UN, bin: BIN,
            fmt: v => fmt(v, calc.digits, calc.fe), parse: s => new D(s.replace(/\.$/, "").replace(/\.e/, "e")),
            norm: clean
        };
    }
    const RADIX = { hex: 16, dec: 10, oct: 8, bin: 2 }, PRE = { hex: "0x", dec: "", oct: "0o", bin: "0b" };
    function intKind(calc) {
        const wrap = v => BigInt.asIntN(calc.bits, v), u = v => BigInt.asUintN(calc.bits, v);
        const shift = b => { if (b < 0n) fail("input"); return b >= BigInt(calc.bits) ? BigInt(calc.bits) : b; };
        const rot = (v, dir) => { const n = BigInt(calc.bits), x = u(v); return dir > 0 ? (x << 1n) | (x >> (n - 1n)) : (x >> 1n) | ((x & 1n) << (n - 1n)); };
        const rotc = (v, dir) => {
            const n = BigInt(calc.bits), x = u(v), c = calc.carry ? 1n : 0n;
            if (dir > 0) { calc.carry = !!(x >> (n - 1n)); return (x << 1n) | c; }
            calc.carry = !!(x & 1n); return (x >> 1n) | (c << (n - 1n));
        };
        const nz = (a, b) => b === 0n ? fail(a === 0n ? "undef" : "zero") : b;
        return {
            zero: 0n, norm: wrap, fmt: v => calc.show(v, calc.base),
            parse: s => { const m = s[0] === "-"; const v = BigInt(PRE[calc.base] + (m ? s.slice(1) : s)); return wrap(m ? -v : v); },
            un: {
                neg: fn(x => -x, "negate"), not: fn(x => ~x, "NOT"),
                rol: fn(x => rot(x, 1), "RoL"), ror: fn(x => rot(x, -1), "RoR"),
                rolc: fn(x => rotc(x, 1), "RoLC"), rorc: fn(x => rotc(x, -1), "RoRC")
            },
            bin: {
                or: { p: 0, s: "OR", f: (a, b) => a | b }, nor: { p: 0, s: "NOR", f: (a, b) => ~(a | b) },
                xor: { p: 1, s: "XOR", f: (a, b) => a ^ b },
                and: { p: 2, s: "AND", f: (a, b) => a & b }, nand: { p: 2, s: "NAND", f: (a, b) => ~(a & b) },
                "+": { p: 3, s: "+", f: (a, b) => a + b }, "-": { p: 3, s: "−", f: (a, b) => a - b },
                "*": { p: 4, s: "×", f: (a, b) => a * b }, "/": { p: 4, s: "÷", f: (a, b) => a / nz(a, b) },
                mod: { p: 4, s: "%", f: (a, b) => { if (b === 0n) fail("undef"); return a % b; } },
                lsh: { p: 4, s: "Lsh", f: (a, b) => a << shift(b) }, rsh: { p: 4, s: "Rsh", f: (a, b) => a >> shift(b) },
                ursh: { p: 4, s: "Rsh", f: (a, b) => u(a) >> shift(b) }
            }
        };
    }

    class Calc {
        constructor(kind) {
            this.kind = kind;            // std、sci、prog
            this.digits = kind === "std" ? 16 : 32;
            this.fe = false; this.angle = "deg";
            this.bits = 64; this.base = "dec"; this.carry = false;
            this.onHistory = null;
            this.K = kind === "prog" ? intKind(this) : decKind(this);
            this.clear();
        }
        clear() {
            this.frames = [{ items: [], ops: [] }];
            this.cur = this.K.zero; this.ent = null; this.txt = null; this.paren = false;
            this.have = false; this.done = null; this.rep = null; this.err = null;
        }
        get top() { return this.frames[this.frames.length - 1]; }
        get openCount() { return this.frames.length - 1; }

        // 出錯時停在錯誤訊息，直接輸入數字或按 C 才繼續
        run(f) {
            if (this.err) return;
            try { f(); } catch (e) { this.err = e.calc ? e.message : ERR.input; this.ent = null; }
        }
        run2(f) { if (this.err) this.clear(); this.run(f); }   // 輸入數字：先清掉錯誤訊息
        start() {   // 按過等號或出錯後，開始新的算式
            if (this.err) this.clear();
            if (this.done !== null) { this.done = null; this.frames = [{ items: [], ops: [] }]; this.have = false; this.ent = null; this.txt = null; this.paren = false; }
        }
        set(v, txt) { this.cur = this.K.norm(v); this.ent = null; this.txt = txt || null; this.paren = false; this.have = true; }
        textFn() { if (this.txt) return this.txt; const v = this.cur; return () => this.K.fmt(v); }

        // ---- 輸入數字 ----
        entry() {
            this.start();
            if (this.ent === null) {
                if (this.have && this.paren) this.op("*");
                this.ent = "0"; this.txt = null; this.paren = false;
            }
            this.have = true;
        }
        tryEntry(s) { this.ent = s; this.cur = this.K.parse(s); }
        digit(d) {
            const keep = this.ent;
            this.entry();
            let s = this.ent;
            if (this.kind === "prog") {
                s = s === "0" ? d : s === "-0" ? "-" + d : s + d;
                const neg = s[0] === "-", v = BigInt(PRE[this.base] + (neg ? s.slice(1) : s)), n = BigInt(this.bits);
                const max = this.base === "dec" ? (1n << (n - 1n)) - (neg ? 0n : 1n) : (1n << n) - 1n;
                if (v > max) return;
            } else if (s.includes("e")) {
                const [m, x] = s.split("e"), n = x.slice(1).replace(/^0+/, "") + d;
                if (n.length > 4) return;
                s = m + "e" + x[0] + (n || "0");
            } else {
                if (s === "0" || s === "-0") s = s.replace("0", d);
                else { if (s.replace(/^-?0\.|\D/g, "").length >= this.digits && keep !== null) return; s += d; }
            }
            this.tryEntry(s);
        }
        point() { if (this.kind === "prog") return; this.entry(); if (!/[.e]/.test(this.ent)) this.tryEntry(this.ent + "."); }
        expo() {   // 科學記號輸入
            if (this.err) return;
            this.run(() => {
                if (this.ent === null || this.done !== null) return;
                if (!this.ent.includes("e") && !this.cur.isZero()) this.tryEntry((this.ent.includes(".") ? this.ent : this.ent + ".") + "e+0");
            });
        }
        back() {
            if (this.err) return this.clear();
            if (this.done !== null) { this.done = ""; return; }
            if (this.ent === null) return;
            let s = this.ent;
            if (s.includes("e")) { const [m, x] = s.split("e"); s = x.length > 2 ? m + "e" + x.slice(0, -1) : x === "+0" || x === "-0" ? m.replace(/\.$/, "") : m + "e+0"; }
            else s = s.slice(0, -1);
            if (s === "" || s === "-") s = "0";
            this.tryEntry(s);
        }
        ce() { if (this.err || this.done !== null) return this.clear(); this.cur = this.K.zero; this.ent = null; this.txt = null; this.paren = false; this.have = this.top.ops.length > 0; }
        neg() {
            this.run(() => {
                if (this.ent !== null && this.done === null && (this.kind !== "prog" || this.base === "dec")) {
                    let s = this.ent;
                    if (s.includes("e")) s = s.replace(/e([+-])/, (m, c) => "e" + (c === "+" ? "-" : "+"));
                    else if (/^0\.?0*$/.test(s)) return;
                    else s = s[0] === "-" ? s.slice(1) : "-" + s;
                    if (this.kind === "prog" && s[0] !== "-" && BigInt(s) >= 1n << BigInt(this.bits - 1)) return;
                    this.tryEntry(s); return;
                }
                this.unary_("neg");
            });
        }

        // ---- 運算 ----
        unary(n) { this.run(() => this.unary_(n)); }
        unary_(n) {
            const u = this.K.un[n], v = this.cur, prev = this.textFn(), par = this.paren, ang = this.angle;
            this.start();
            const r = u.f(v, this);
            this.set(r, () => { let a = prev(); if (par) a = a.slice(1, -1); return u.t(a, ang); });
        }
        constant(v, name) { this.run(() => { this.start(); if (this.have && this.paren) this.op("*"); this.set(v, name ? () => name : null); }); }
        recall(v) { if (this.err) this.clear(); this.constant(v, null); }
        percent() {
            this.run(() => {
                const f = this.top, pend = this.done === null && f.ops.length > 0, v = this.cur;
                let r = v.div(100);
                if (pend && /[+-]/.test(f.ops[f.ops.length - 1])) r = this.reduce(f, -1).times(v).div(100);
                this.start(); this.set(r);
            });
        }
        // 算出目前可以先算的部分。p 是下一個運算的優先順序，-1 代表全部算完
        reduce(f, p) {
            const B = this.K.bin, N = this.K.norm, its = f.items;
            const V = [], O = [], pr = o => B[o].p;
            const pop = () => { const b = V.pop(), a = V.pop(); V.push(N(B[O.pop()].f(a, b))); };
            its.forEach((it, i) => {
                V.push(it.v);
                const nx = i < its.length - 1 ? pr(f.ops[i]) : p;
                while (O.length && pr(O[O.length - 1]) >= nx) pop();
                if (i < its.length - 1) O.push(f.ops[i]);
            });
            return V[V.length - 1];
        }
        op(o) {
            this.run(() => {
                const v = this.cur, t = this.done === null ? this.textFn() : (() => this.K.fmt(v));
                const pendingOnly = this.done === null && !this.have && this.top.ops.length > 0;
                this.start();
                const f = this.top, p = this.K.bin[o].p;
                if (pendingOnly) f.ops[f.ops.length - 1] = o;   // 連按兩個運算符號，用後面那個
                else { f.items.push({ v, t }); f.ops.push(o); }
                const r = this.reduce(f, p);
                this.cur = r; this.ent = null; this.txt = null; this.paren = false; this.have = false;
            });
        }
        open() {
            this.run(() => {
                if (this.done !== null) this.start();
                else if (this.have) this.op("*");
                if (this.frames.length > 25) return;
                this.rep = null;
                this.frames.push({ items: [], ops: [] });
                this.cur = this.K.zero; this.ent = null; this.txt = null; this.paren = false; this.have = false;
            });
        }
        close() { this.run(() => this.close_()); }
        close_() {
            if (this.frames.length < 2) return;
            const f = this.top;
            f.items.push({ v: this.cur, t: this.textFn() });
            const r = this.reduce(f, -1), txt = this.text(f);
            this.frames.pop();
            this.set(r, () => "(" + txt() + ")");
            this.paren = true;
        }
        eq() {
            this.run(() => {
                let f;
                if (this.done !== null || (this.kind === "std" && this.rep && this.frames.length === 1 && !this.top.ops.length)) {   // 再按一次等號，重複上一個運算
                    if (!this.rep) return;
                    const v = this.cur;
                    this.start();
                    f = this.top;
                    f.items = [{ v, t: () => this.K.fmt(v) }, { v: this.rep.v, t: this.rep.t }]; f.ops = [this.rep.o];
                } else {
                    while (this.frames.length > 1) this.close_();
                    f = this.top;
                    const it = { v: this.cur, t: this.textFn() };
                    f.items.push(it);
                    this.rep = f.ops.length ? { o: f.ops[f.ops.length - 1], v: it.v, t: it.t } : null;
                }
                const s = this.text(f)(), r = this.K.norm(this.reduce(f, -1));
                this.log(() => s, r);
                this.set(r); this.done = s + " =";
            });
        }
        // 目前算式的完整算法和結果，不動到正在算的內容。還沒按等號也先算出來，尾巴多的運算符號和空括號不算
        peek() {
            const c = Object.assign(Object.create(Calc.prototype), this);
            c.frames = this.frames.map(f => ({ items: f.items.slice(), ops: f.ops.slice() }));
            c.onHistory = null; c.rep = null;
            if (c.done === null && !c.err) {
                while (!c.have && c.frames.length > 1 && !c.top.items.length) c.frames.pop();
                if (!c.have && c.top.ops.length) { const it = c.top.items.pop(); c.top.ops.pop(); c.cur = it.v; c.txt = it.t; c.ent = null; c.have = true; }
                c.eq();
            }
            return { expr: c.line.replace(/ ?=$/, ""), result: c.display };
        }
        text(f) {
            const its = f.items.slice(), ops = f.ops.slice(), B = this.K.bin;
            return () => its.map((it, i) => it.t() + (ops[i] ? " " + B[ops[i]].s + " " : "")).join("").trim();
        }
        log(t, v) { if (this.onHistory) this.onHistory(t(), v); }

        // ---- 顯示 ----
        get line() {
            if (this.done !== null) return this.done;
            // 完整算式：前面所有步驟、還沒關的括號，加上正在輸入的數字
            const add = (s, t) => s + (s && t && !s.endsWith("(") ? " " : "") + t;
            let s = this.frames.map(f => this.text(f)()).reduce((a, t) => add(a, "(") + t);
            if (this.txt) s = add(s, this.txt());
            else if (this.have && s && !this.err) s = add(s, this.display);
            return s.trim();
        }
        get display() {
            if (this.err) return this.err;
            if (this.ent !== null) {
                if (this.kind === "prog") return this.show(this.cur, this.base);
                const [m, x] = this.ent.split("e");
                return group(m) + (x ? "e" + x : "");
            }
            return this.K.fmt(this.cur);
        }

        // ---- 程式設計人員 ----
        show(v, base) {
            if (base === "dec") return group(v.toString());
            const s = BigInt.asUintN(this.bits, v).toString(RADIX[base]).toUpperCase(), n = base === "oct" ? 3 : 4;
            return s.replace(new RegExp("(?!^)(?=(?:.{" + n + "})+$)", "g"), " ");
        }
        setBase(b) { this.base = b; if (this.ent !== null) { this.ent = null; } }
        setBits(n) {
            this.bits = n;
            const w = v => BigInt.asIntN(n, v);
            this.cur = w(this.cur); this.ent = null; this.txt = null; this.paren = false;
            this.frames.forEach(f => f.items.forEach(it => { const v = w(it.v); if (v !== it.v) { it.v = v; it.t = () => this.K.fmt(v); } }));
            if (this.rep) this.rep.v = w(this.rep.v);
        }
        flip(i) { if (this.err) this.clear(); this.run(() => { const v = this.cur; this.start(); this.set(v ^ (1n << BigInt(i))); }); }
    }

    root.ZZCalc = { Calc, D, PI, E, fmt, group, clean, UN, BIN, ERR };
})(typeof window === "undefined" ? globalThis : window);
