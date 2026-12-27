// 繪圖用的算式解析和函數分析。只算數字，不碰畫面。
(function (root) {
    "use strict";
    const M = Math, TAU = M.PI * 2;
    const bad = m => { throw new Error(m); };
    function gamma(z) {
        if (z < .5) return M.PI / (M.sin(M.PI * z) * gamma(1 - z));
        z -= 1;
        const g = [.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        let x = g[0];
        for (let i = 1; i < 9; i++) x += g[i] / (z + i);
        const t = z + 7.5;
        return M.sqrt(TAU) * M.pow(t, z + .5) * M.exp(-t) * x;
    }
    function fact(x) {
        if (x < 0 && Number.isInteger(x)) return NaN;
        if (Number.isInteger(x)) { if (x > 170) return Infinity; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r; }
        return gamma(x + 1);
    }
    // 角度單位：S 是目前的設定，畫圖前換掉
    const S = { k: 1 };
    const r = x => x * S.k, d = x => x / S.k;
    const F = {
        sin: x => M.sin(r(x)), cos: x => M.cos(r(x)), tan: x => M.tan(r(x)),
        sec: x => 1 / M.cos(r(x)), csc: x => 1 / M.sin(r(x)), cot: x => 1 / M.tan(r(x)),
        asin: x => d(M.asin(x)), acos: x => d(M.acos(x)), atan: x => d(M.atan(x)),
        asec: x => d(M.acos(1 / x)), acsc: x => d(M.asin(1 / x)), acot: x => d(x === 0 ? M.PI / 2 : M.atan(1 / x)),
        sinh: M.sinh, cosh: M.cosh, tanh: M.tanh, sech: x => 1 / M.cosh(x), csch: x => 1 / M.sinh(x), coth: x => 1 / M.tanh(x),
        asinh: M.asinh, acosh: M.acosh, atanh: M.atanh, asech: x => M.acosh(1 / x), acsch: x => M.asinh(1 / x), acoth: x => M.atanh(1 / x),
        sqrt: M.sqrt, cbrt: M.cbrt, ln: M.log, log: M.log10, exp: M.exp, abs: M.abs, floor: M.floor, ceil: M.ceil, round: M.round, sign: M.sign, fact
    };
    const F2 = { log: (a, b) => M.log(b) / M.log(a), root: (a, n) => root_(a, n), mod: (a, b) => a - b * M.floor(a / b), min: M.min, max: M.max };
    Object.keys(F).filter(k => /^a(sin|cos|tan|sec|csc|cot)/.test(k)).forEach(k => { F["arc" + k.slice(1)] = F[k]; });
    const root_ = (a, n) => a < 0 && M.abs(n % 2) === 1 ? -M.pow(-a, 1 / n) : M.pow(a, 1 / n);
    const NAMES = [...new Set(Object.keys(F).concat(Object.keys(F2)))].sort((a, b) => b.length - a.length);

    function lex(s) {
        s = s.replace(/[（]/g, "(").replace(/[）]/g, ")").replace(/，/g, ",").replace(/[×·∙]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/＝/g, "=").replace(/π/g, " pi ")
            .replace(/√/g, " sqrt ").replace(/∛/g, " cbrt ").replace(/([a-z])⁻¹/gi, "$1^-1").replace(/²/g, "^2").replace(/³/g, "^3");
        const out = [];
        let i = 0;
        while (i < s.length) {
            const c = s[i], rest = s.slice(i);
            let m;
            if (/\s/.test(c)) { i++; continue; }
            if ((m = /^(\d+\.?\d*|\.\d+)/.exec(rest))) { out.push({ k: "n", v: +m[0] }); i += m[0].length; continue; }
            if ((m = /^(<=|>=|[=<>+\-*\/^!(),|%])/.exec(rest))) { out.push({ k: m[0] }); i += m[0].length; continue; }
            if (/[a-z]/i.test(c)) {
                const low = rest.toLowerCase(), f = NAMES.find(n => low.startsWith(n));
                if (f) { out.push({ k: "f", v: f }); i += f.length; continue; }
                if (low.startsWith("pi")) { out.push({ k: "n", v: M.PI }); i += 2; continue; }
                if (c === "e") { out.push({ k: "n", v: M.E }); i++; continue; }
                out.push({ k: "v", v: c.toLowerCase() }); i++; continue;
            }
            bad("看不懂「" + c + "」");
        }
        return out;
    }

    // 解析後直接組成函式 (x, y, p) => 數字
    function parse(tok) {
        let i = 0, abs = 0;
        const vars = new Set(), peek = () => tok[i] && tok[i].k;
        const need = k => { if (peek() !== k) bad(k === ")" ? "少了右括號" : "少了 " + k); i++; };
        const con = (f, c) => { f.c = c; return f; };   // c：不含 x、y、變數的常數
        function expr() {
            let a = term();
            while (peek() === "+" || peek() === "-") {
                const o = tok[i++].k, l = a, q = term();
                a = con(o === "+" ? (x, y, p) => l(x, y, p) + q(x, y, p) : (x, y, p) => l(x, y, p) - q(x, y, p), l.c && q.c);
            }
            return a;
        }
        const starts = () => { const k = peek(); return k === "n" || k === "v" || k === "f" || k === "(" || (k === "|" && !abs); };
        function term() {
            let a = unary();
            for (;;) {
                const k = peek();
                if (k === "*" || k === "/" || k === "%") {
                    i++;
                    const l = a, q = unary();
                    a = con(k === "*" ? (x, y, p) => l(x, y, p) * q(x, y, p) : k === "/" ? (x, y, p) => l(x, y, p) / q(x, y, p) : (x, y, p) => F2.mod(l(x, y, p), q(x, y, p)), l.c && q.c);
                    if (k === "/" && l.n !== undefined && q.n !== undefined) a.q = [l.n, q.n];
                } else if (starts()) { const l = a, q = power(); a = con((x, y, p) => l(x, y, p) * q(x, y, p), l.c && q.c); }
                else return a;
            }
        }
        function unary() {
            if (peek() === "-") { i++; const a = unary(), f = con((x, y, p) => -a(x, y, p), a.c); if (a.n !== undefined) f.n = -a.n; return f; }
            if (peek() === "+") { i++; return unary(); }
            return power();
        }
        function toPow(b, e) {
            const q = e.q || (e.n !== undefined ? [e.n, 1] : null);
            if (e.n !== undefined && Number.isInteger(e.n)) { const n = e.n; return con(n === 2 ? (x, y, p) => { const v = b(x, y, p); return v * v; } : (x, y, p) => M.pow(b(x, y, p), n), b.c); }
            // 指數是分母為奇數的分數時，負數也開得出來，例如 x^(1/3)
            if (q && q.every(Number.isInteger) && M.abs(q[1] % 2) === 1) {
                const [u, w] = q, odd = M.abs(u % 2) === 1;
                return con((x, y, p) => { const v = b(x, y, p), t = M.pow(M.abs(v), u / w); return v < 0 && odd ? -t : t; }, b.c);
            }
            return con((x, y, p) => M.pow(b(x, y, p), e(x, y, p)), b.c && e.c);
        }
        const exponent = () => { if (peek() === "-") { i++; const a = exponent(), f = con((x, y, p) => -a(x, y, p), a.c); if (a.n !== undefined) f.n = -a.n; if (a.q) f.q = [-a.q[0], a.q[1]]; return f; } return power(); };
        function power() {
            let b = post();
            if (peek() === "^") { i++; b = toPow(b, exponent()); }
            return b;
        }
        function post() {
            let a = atom();
            while (peek() === "!") { i++; const l = a; a = con((x, y, p) => fact(l(x, y, p)), l.c); }
            return a;
        }
        function atom() {
            const t = tok[i++];
            if (!t) bad("算式還沒寫完");
            if (t.k === "n") { const v = t.v, f = con(() => v, true); f.n = v; return f; }
            if (t.k === "v") {
                if (t.v === "x") return (x => x);
                if (t.v === "y") { vars.add("y"); return (x, y) => y; }
                const n = t.v; vars.add(n); return (x, y, p) => p[n];
            }
            if (t.k === "(") { const o = abs; abs = 0; const a = expr(); need(")"); abs = o; const f = con((x, y, p) => a(x, y, p), a.c); f.q = a.q; f.n = a.n; return f; }
            if (t.k === "|") { abs++; const a = expr(); need("|"); abs--; return con((x, y, p) => M.abs(a(x, y, p)), a.c); }
            if (t.k === "f") {
                let pw = null, n = t.v;
                if (peek() === "^") {   // sin^2(x)、sin^-1(x)
                    i++; pw = exponent();
                    if (pw.n === -1 && F["a" + n]) { n = "a" + n; pw = null; }
                }
                let args;
                if (peek() === "(") {
                    i++; const o = abs; abs = 0; args = [expr()];
                    while (peek() === ",") { i++; args.push(expr()); }
                    need(")"); abs = o;
                } else {   // sin 2x 這種沒寫括號的
                    let a = peek() === "-" ? unary() : power();
                    while (peek() === "n" || peek() === "v") { const l = a, q = power(); a = con((x, y, p) => l(x, y, p) * q(x, y, p), l.c && q.c); }
                    args = [a];
                }
                const a = args[0], b = args[1];
                let f;
                if (args.length === 2 && F2[n]) { const g = F2[n]; f = (x, y, p) => g(a(x, y, p), b(x, y, p)); }
                else if (args.length === 1 && F[n]) { const g = F[n]; f = (x, y, p) => g(a(x, y, p)); }
                else bad(n + " 的參數數量不對");
                f = con(f, args.every(z => z.c));
                return pw ? toPow(f, pw) : f;
            }
            bad(t.k === ")" ? "多了右括號" : "算式寫法有誤");
        }
        const f = expr();
        if (i < tok.length) bad(peek() === ")" ? "多了右括號" : "算式寫法有誤");
        return { f, vars };
    }

    // 整條式子：回傳 { type, f 或 F, op, vars }
    //   fn：y = f(x)；ineq：y 和 f(x) 比大小；rel：任何 x、y 的關係，畫 F(x, y) = 0
    function compile(src) {
        const s = src.trim().replace(/^[fgh]\s*\(\s*x\s*\)\s*=/i, "y=");
        if (!s) return null;
        const t = lex(s), at = t.findIndex(k => /^[<>=]=?$/.test(k.k));
        if (at < 0) {
            const a = parse(t);
            if (a.vars.has("y")) bad("算式裡有 y，要加上等號，例如 x² + y² = 9");
            return { type: "fn", f: a.f, vars: [...a.vars] };
        }
        if (t.slice(at + 1).some(k => /^[<>=]=?$/.test(k.k))) bad("只能有一個等號或大於小於");
        if (!at || at === t.length - 1) bad("等號兩邊都要有內容");
        const op = t[at].k, L = parse(t.slice(0, at)), R = parse(t.slice(at + 1));
        const vars = [...new Set([...L.vars, ...R.vars])].filter(v => v !== "y");
        const isY = q => q.length === 1 && q[0].k === "v" && q[0].v === "y";
        if (isY(t.slice(0, at)) && !R.vars.has("y")) return { type: op === "=" ? "fn" : "ineq", f: R.f, op, vars };
        if (isY(t.slice(at + 1)) && !L.vars.has("y")) return { type: op === "=" ? "fn" : "ineq", f: L.f, op: op === "=" ? op : op.replace(/[<>]/, c => c === "<" ? ">" : "<"), vars };
        const l = L.f, q = R.f;
        return { type: "rel", F: (x, y, p) => l(x, y, p) - q(x, y, p), op, vars };
    }

    // ---- 函數分析：在 [a, b] 範圍內用數值方法找 ----
    const ok = Number.isFinite;
    function bisect(g, a, b) {
        let ga = g(a);
        for (let i = 0; i < 80; i++) { const m = (a + b) / 2, gm = g(m); if (gm === 0) return m; if ((ga < 0) === (gm < 0)) { a = m; ga = gm; } else b = m; }
        return (a + b) / 2;
    }
    const tidy = v => { const q = M.round(v * 1e6) / 1e6; return M.abs(v - q) < 1e-7 ? q + 0 : v; };
    const uniq = (xs, w) => xs.sort((p, q) => p - q).filter((v, i, s) => !i || M.abs(v - s[i - 1]) > w);
    // 兩點之間是斷開的嗎：一直切半，差距沒有跟著縮小就是斷開
    function broken(f, a, b) {
        let fa = f(a), fb = f(b);
        const g0 = M.abs(fb - fa);
        for (let i = 0; i < 30; i++) {
            const m = (a + b) / 2, fm = f(m);
            if (m === a || m === b) break;
            if (!ok(fm)) return true;
            if (M.abs(fm - fa) > M.abs(fb - fm)) { b = m; fb = fm; } else { a = m; fa = fm; }
        }
        return M.abs(fb - fa) > g0 * .3;
    }
    function analyze(f, a, b) {
        const N = 2400, w = b - a, h = w / N, eps = w * 1e-6;
        // 取樣點稍微錯開，避免剛好踩在斷點上
        const xs = [], ys = [];
        for (let i = 0; i <= N; i++) { const x = a + h * (i + (i > 0 && i < N ? .0137 : 0)); xs.push(x); ys.push(f(x)); }
        let zeroRun = false;   // 有一整段都是 0，例如 floor(x)
        const zeros = [], ext = [], infl = [], va = [], gaps = [], disc = [];
        const D1 = x => { const e = M.max(w * 1e-5, 1e-9); return (f(x + e) - f(x - e)) / (2 * e); };
        const D2 = x => { const e = w * 4e-4; return (f(x + e) - 2 * f(x) + f(x - e)) / (e * e); };
        const sc = ys.filter(ok).map(M.abs).sort((p, q) => p - q), mid = sc[M.floor(sc.length / 2)] || 1;
        const brk = new Array(N).fill(false);
        for (let i = 0; i < N; i++) {
            const y0 = ys[i], y1 = ys[i + 1], x0 = xs[i], x1 = xs[i + 1];
            if (ok(y0) !== ok(y1)) {
                let p = x0, q = x1; const s = ok(y0);
                for (let k = 0; k < 60; k++) { const m = (p + q) / 2; if (ok(f(m)) === s) p = m; else q = m; }
                const e = s ? p : q, v = M.abs(f(e));
                gaps.push({ x: tidy((p + q) / 2), into: !s });
                if (v > 1e6 * (1 + mid) || (v > 15 && M.abs(f(e + (s ? -1 : 1) * 1e-7 * w)) * 1.3 < v)) va.push(tidy((p + q) / 2));
                brk[i] = true; continue;
            }
            if (!ok(y0)) { brk[i] = true; continue; }
            const big = M.abs(y1 - y0) > (mid + 1e-9) * 1e-3 || (y0 < 0) !== (y1 < 0);
            if (big && broken(f, x0, x1)) {
                brk[i] = true;
                let p = x0, q = x1;
                for (let k = 0; k < 45; k++) { const m = (p + q) / 2, fm = f(m); if (!ok(fm)) { p = q = m; break; } if (M.abs(fm - f(p)) > M.abs(f(q) - fm)) q = m; else p = m; }
                const x = tidy((p + q) / 2), v = M.max(M.abs(f(x - 1e-9 * M.max(1, M.abs(x)))), M.abs(f(x + 1e-9 * M.max(1, M.abs(x)))));
                (v > 1e4 * (1 + mid) || !ok(v) ? va : disc).push(x);
                continue;
            }
            if (y0 === 0) { if (y1 !== 0 && i && ys[i - 1] !== 0) zeros.push(x0); else if (y1 === 0) zeroRun = true; } else if (y1 !== 0 && (y0 < 0) !== (y1 < 0)) zeros.push(bisect(f, x0, x1));
        }
        // 極值、反曲點：看左右三個取樣點
        for (let i = 1; i < N; i++) {
            if (brk[i - 1] || brk[i]) continue;
            const p = ys[i] - ys[i - 1], q = ys[i + 1] - ys[i];
            if (p * q < 0 || (p === 0) !== (q === 0)) {
                if (p === 0 || q === 0) continue;   // 平的線段不算
                let l = xs[i - 1], r = xs[i + 1]; const s = p > 0 ? 1 : -1;
                for (let k = 0; k < 90; k++) { const m1 = l + (r - l) / 3, m2 = r - (r - l) / 3; if (s * f(m1) < s * f(m2)) l = m1; else r = m2; }
                const x = (l + r) / 2;
                if (M.max(M.abs(p), M.abs(q)) < 1e-12 * (1 + mid)) continue;
                ext.push({ x: M.abs(x) < 1e-6 * w ? 0 : M.round(x / (w * 1e-8)) * w * 1e-8, max: s > 0 });
            }
        }
        const top = M.max(...ys.filter(ok).map(M.abs), 1e-12), d2 = xs.map((x, i) => i < 3 || i > N - 3 ? NaN : D2(x)), flat = top * 1e-6 / (w * w) * 100;
        for (let i = 3; i < N - 3; i++) {
            if ([-3, -2, -1, 0, 1, 2].some(k => brk[i + k])) continue;
            const u = d2[i], v = d2[i + 1];
            if (ok(u) && ok(v) && u * v < 0 && M.max(M.abs(d2[i - 2]), M.abs(d2[i + 3])) > flat) {
                const x = bisect(D2, xs[i], xs[i + 1]);
                if (M.abs(D2(x + 20 * h)) > flat || M.abs(D2(x - 20 * h)) > flat) infl.push(x);
            }
        }
        // 尖端其實是斷點：1/x² 的 0 是漸近線，sin(x)/x 的 0 是一個洞
        for (let i = ext.length - 1; i >= 0; i--) {
            const x = ext[i].x;
            if (ok(f(x)) && M.abs(f(x)) < 1e9 * (1 + mid)) continue;
            const v = f(x + 1e-7 * w);
            (!ok(v) || M.abs(v) > 1e4 * (1 + mid) ? va : disc).push(tidy(x));
            ext.splice(i, 1);
        }
        for (let i = infl.length - 1; i >= 0; i--) if (va.some(x => M.abs(x - infl[i]) < 25 * h)) infl.splice(i, 1);
        // 碰到 x 軸但沒穿過去的零點，例如 x²
        ext.forEach(e => { const y = f(e.x); if (M.abs(y) < 1e-9 * (1 + mid)) zeros.push(e.x); });
        gaps.forEach(g => { const y = f(g.x); if (ok(y) && M.abs(y) < 1e-6 * (1 + mid)) zeros.push(g.x); });   // √x 從 0 開始
        // 遞增遞減區間
        const cuts = uniq([a, b].concat(ext.map(e => e.x), va, disc, gaps.map(g => g.x)), eps), mono = [];
        for (let i = 0; i < cuts.length - 1; i++) {
            const p = cuts[i], q = cuts[i + 1], t = [.2, .4, .6, .8].map(k => f(p + (q - p) * k));
            if (!t.every(ok)) continue;
            const s = t[3] - t[0] > 1e-12 * (1 + mid) ? 1 : t[3] - t[0] < -1e-12 * (1 + mid) ? -1 : 0, pv = mono[mono.length - 1];
            mono.push({ a: p, b: q, s });
        }
        // 奇偶性
        const pts = [.137, .391, .777, 1.313, 2.171, 3.719, 5.03, 7.77].map(k => k * M.min(1, w / 8));
        const same = (p, q) => (!ok(p) && !ok(q)) || M.abs(p - q) <= 1e-8 * (1 + M.abs(p));
        const anyOk = pts.some(x => ok(f(x)) || ok(f(-x)));
        const parity = !anyOk ? "" : pts.every(x => same(f(x), f(-x))) ? "even" : pts.every(x => same(-f(x), f(-x))) ? "odd" : "none";
        // 週期：候選值是 π、整數、常見分數的倍數
        let period = 0;
        const sp = ys.filter(ok), lo = M.min(...sp), hi = M.max(...sp);
        if (sp.length && hi - lo > 1e-9) {
            const c = new Set();
            for (let n = 1; n <= 24; n++) for (let m = 1; m <= 24; m++) { c.add(M.PI / S.k * n / m); c.add(n / m); }
            const test = []; for (let i = 0; i < 24; i++) test.push(-7.3 + i * .6137);
            const cand = [...c].sort((p, q) => p - q);
            for (const T of cand) if (test.every(x => same2(f(x), f(x + T))) && test.some(x => ok(f(x)))) { period = T; break; }
            // 找到的是週期的話，再確認不是常數
            if (period && test.every(x => same2(f(x), f(test[0])))) period = 0;
        }
        function same2(p, q) { return (!ok(p) && !ok(q)) || (ok(p) && ok(q) && M.abs(p - q) <= 1e-7 * (1 + M.abs(p))); }
        // 水平漸近線、斜漸近線：看很遠的地方
        const ha = [], oa = [];
        if (!period) [1, -1].forEach(s => {
            const u = [1e4, 1e5, 1e6].map(k => f(s * k));
            if (!u.every(ok)) return;
            if (M.abs(u[2] - u[1]) < 2e-3 && M.abs(u[2] - u[1]) <= M.abs(u[1] - u[0]) + 1e-12) {
                const v = M.abs(u[2]) < 1e-4 ? 0 : M.round(u[2] * 1e4) / 1e4;
                if (!ha.includes(v)) ha.push(v);
                return;
            }
            const m = (u[2] - u[1]) / (s * 9e5), m0 = (u[1] - u[0]) / (s * 9e4);
            if (M.abs(m) > 1e-3 && M.abs(m - m0) < 1e-6) {
                const k = M.round(m * 1e4) / 1e4, c0 = M.round((u[2] - k * s * 1e6) * 1e3) / 1e3;
                if ([0, .5].every(q => M.abs(f(s * 1e4 + q) - k * (s * 1e4 + q) - c0) < 1e-2) && !oa.some(o => o[0] === k && o[1] === c0)) oa.push([k, c0]);
            }
        });
        const allOk = ys.every(ok) && !va.length;
        const straight = d2.slice(3, -3).every(v => !ok(v) || M.abs(v) < flat);
        return {
            a, b, zeros: uniq(zeros.map(tidy), eps), y0: ok(f(0)) ? tidy(f(0)) : null,
            max: ext.filter(e => e.max).map(e => [tidy(e.x), tidy(f(e.x))]), min: ext.filter(e => !e.max).map(e => [tidy(e.x), tidy(f(e.x))]),
            infl: straight ? [] : uniq(infl.map(x => M.abs(x) < 1e-5 * w ? 0 : M.round(x * 1e4) / 1e4), w * 1e-3).map(x => [x, M.round(f(x) * 1e3) / 1e3 + 0]),
            va: uniq(va, eps), ha, oa: straight ? [] : oa, disc: uniq(disc, eps), gaps, allOk, startsOk: ok(ys[0]),
            lo: M.min(lo, ...ext.map(e => f(e.x))), hi: M.max(hi, ...ext.map(e => f(e.x))), zeroRun, mono, parity, period, none: !sp.length
        };
    }

    root.ZZGraph = { compile, analyze, broken, unit: u => { S.k = { rad: 1, deg: M.PI / 180, grad: M.PI / 200 }[u]; } };
})(typeof window === "undefined" ? globalThis : window);
