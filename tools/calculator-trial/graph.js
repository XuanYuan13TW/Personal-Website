// 繪圖模式的畫面：座標圖、函數清單、變數滑桿、分析。算式解析在 graph-math.js
(function () {
    "use strict";
    const $ = id => document.getElementById(id);
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (tag === "button") e.type = "button"; return e; };
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const COLORS = ["#3b8fd9", "#d9463e", "#2f9e5b", "#c77d1a", "#9b59c9", "#17959c", "#d0468f", "#7a8a1f", "#6a6fe0", "#b5651d", "#4c9a2a", "#c23b6b", "#2a8fb8", "#8a6d9e"];
    const DASH = [["實線", []], ["虛線", [9, 6]], ["點線", [2, 5]]], MAX = 14;
    const cv = $("gCv"), ctx = cv.getContext("2d"), HOME = 10;
    let g = null, on = false, W = 0, H = 0, cur = null, ana = -1, last = null, raf = 0, trace = null;
    const V = { x: 0, y: 0, sx: 20, sy: 20 };   // 中心點、每單位幾個像素

    // ---- 存取 ----
    const num = (v, d) => Number.isFinite(+v) && v !== "" && v !== null ? +v : d;
    function init() {
        const s = (window.ZZCalcApp.state.graph) || {};
        g = { eqs: [], vars: {}, unit: ["rad", "deg", "grad"].includes(s.unit) ? s.unit : "rad", w: [1, 2, 3, 4].includes(s.w) ? s.w : 2 };
        (Array.isArray(s.eqs) ? s.eqs : []).slice(0, MAX).forEach((e, i) => { if (e && typeof e.t === "string") g.eqs.push({ t: e.t.slice(0, 300), c: COLORS.includes(e.c) ? e.c : COLORS[i % 14], d: num(e.d, 0) % 3, off: !!e.off }); });
        if (!g.eqs.length) g.eqs.push({ t: "", c: COLORS[0], d: 0, off: false });
        Object.keys(s.vars || {}).forEach(k => { const v = s.vars[k]; if (/^[a-z]$/.test(k) && v) g.vars[k] = { v: num(v.v, 1), a: num(v.a, -5), b: num(v.b, 5), s: num(v.s, .1) }; });
        g.eqs.forEach(comp);
        ZZGraph.unit(g.unit);
    }
    function keep() { const S = window.ZZCalcApp; S.state.graph = { eqs: g.eqs.map(e => ({ t: e.t, c: e.c, d: e.d, off: e.off })), vars: g.vars, unit: g.unit, w: g.w }; S.save(); }
    function comp(e) { e.e = null; e.err = ""; try { e.e = ZZGraph.compile(e.t); } catch (x) { e.err = x.message; } if (e.e) e.e.vars.forEach(v => { if (!g.vars[v]) g.vars[v] = { v: 1, a: -5, b: 5, s: .1 }; }); }
    const P = () => { const o = {}; Object.keys(g.vars).forEach(k => { o[k] = g.vars[k].v; }); return o; };

    // ---- 座標 ----
    const X = x => W / 2 + (x - V.x) * V.sx, Y = y => H / 2 - (y - V.y) * V.sy, ix = p => (p - W / 2) / V.sx + V.x, iy = p => (H / 2 - p) / V.sy + V.y;
    function home() { V.x = V.y = 0; V.sx = V.sy = Math.min(W, H) / 2 / HOME || 20; }
    function size() {
        const r = cv.getBoundingClientRect(), k = Math.min(3, window.devicePixelRatio || 1);
        if (!r.width) return false;
        const first = !W;
        W = r.width; H = r.height;
        const w = Math.round(W * k), h = Math.round(H * k);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        ctx.setTransform(k, 0, 0, k, 0, 0);
        if (first) home();
        return true;
    }
    const redraw = () => { if (on && !raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
    const nice = v => { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
    const lab = v => { const a = Math.abs(v); return a < 1e-12 ? "0" : a >= 1e6 || a < 1e-4 ? v.toExponential(2).replace(/\.?0+e/, "e") : String(+v.toPrecision(7)); };
    function paint() {
        if (!size()) return;
        const css = getComputedStyle(document.documentElement), ACC = css.getPropertyValue("--accent").trim() || "#F5DEB3", bg = css.getPropertyValue("--card2").trim() || "#060e1a", TXT = getComputedStyle($("gPlot")).color;
        ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        const gx = nice(80 / V.sx), gy = nice(80 / V.sy);
        const grid = (step, n, alpha) => {
            ctx.globalAlpha = alpha; ctx.strokeStyle = ACC; ctx.lineWidth = 1; ctx.beginPath();
            const sx = gx / n, sy = gy / n;
            for (let i = Math.ceil(ix(0) / sx); i * sx <= ix(W); i++) { const p = Math.round(X(i * sx)) + .5; ctx.moveTo(p, 0); ctx.lineTo(p, H); }
            for (let i = Math.ceil(iy(H) / sy); i * sy <= iy(0); i++) { const p = Math.round(Y(i * sy)) + .5; ctx.moveTo(0, p); ctx.lineTo(W, p); }
            ctx.stroke();
        };
        grid(0, 5, .07); grid(0, 1, .2);
        const ax = Math.round(X(0)) + .5, ay = Math.round(Y(0)) + .5;
        ctx.globalAlpha = .85; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, H); ctx.moveTo(0, ay); ctx.lineTo(W, ay); ctx.stroke();

        const p = P(), top = [];
        ZZGraph.unit(g.unit);
        g.eqs.forEach((e, i) => { if (e.e && !e.off) { ctx.save(); try { line(e, p); } catch (x) { } ctx.restore(); if (e.e.type === "fn") top.push(i); } });

        // 刻度文字
        ctx.globalAlpha = 1; ctx.font = "12px Arial, sans-serif"; ctx.fillStyle = TXT; ctx.strokeStyle = bg; ctx.lineWidth = 3; ctx.lineJoin = "round";
        const put = (s, x, y) => { ctx.strokeText(s, x, y); ctx.fillText(s, x, y); };
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        const ty = Math.min(Math.max(ay + 4, 2), H - 16);
        for (let i = Math.ceil(ix(0) / gx); i * gx <= ix(W); i++) if (i && X(i * gx) > 14 && X(i * gx) < W - 14) put(lab(i * gx), X(i * gx), ty);
        ctx.textBaseline = "middle";
        const right = ax > W - 40; ctx.textAlign = right ? "right" : "left";
        const tx = right ? Math.min(ax - 5, W - 4) : Math.max(ax + 5, 4);
        for (let i = Math.ceil(iy(H) / gy); i * gy <= iy(0); i++) if (i && Y(i * gy) > 9 && Y(i * gy) < H - 9) put(lab(i * gy), tx, Y(i * gy));
        ctx.textBaseline = "top"; put("0", ax + (right ? -5 : 5), Math.min(Math.max(ay + 4, 2), H - 16));
        drawTrace(p);
        if (ana >= 0) { clearTimeout(paint.t); paint.t = setTimeout(drawAna, 150); }
    }
    function line(e, p) {
        const k = e.e; ctx.strokeStyle = e.c; ctx.fillStyle = e.c; ctx.lineWidth = g.w; ctx.lineJoin = "round"; ctx.setLineDash(DASH[e.d][1]);
        if (k.type === "rel") return rel(e, p);
        const f = x => k.f(x, 0, p), st = .5, lim = H * 4, path = new Path2D(), ys = [];
        let pen = false, px = 0, py = 0;
        const clamp = v => v < -lim ? -lim : v > lim ? lim : v;
        for (let s = -1; s <= W + 1; s += st) {
            const x = ix(s), y = f(x), q = Y(y);
            ys.push(q);
            if (!Number.isFinite(y)) { pen = false; continue; }
            // 差太多時檢查是不是斷開的，例如 tan x、floor(x)
            if (pen && Math.abs(q - py) > 6 && ZZGraph.broken(f, ix(px), x)) pen = false;
            if (pen) path.lineTo(s, clamp(q)); else { path.moveTo(s, clamp(q)); path.lineTo(s + .01, clamp(q)); }
            pen = true; px = s; py = q;
        }
        if (k.type === "ineq") {   // y < f(x)：把符合的那一邊塗上顏色
            ctx.globalAlpha = .2; const up = k.op[0] === ">";
            ys.forEach((q, i) => { if (Number.isNaN(q)) return; const s = -1 + i * st, t = Math.min(H, Math.max(0, q)); if (up) ctx.fillRect(s, 0, st, t); else ctx.fillRect(s, t, st, H - t); });
            ctx.globalAlpha = 1; if (k.op.length === 1) ctx.setLineDash([7, 6]);
        }
        ctx.stroke(path);
    }
    function rel(e, p) {   // F(x, y) = 0：切成小格，找正負交界
        const F = e.e.F, op = e.e.op, C = 4, nx = Math.ceil(W / C), ny = Math.ceil(H / C), v = [];
        for (let j = 0; j <= ny; j++) { const r = new Float64Array(nx + 1), y = iy(j * C + .013); for (let i = 0; i <= nx; i++) r[i] = F(ix(i * C + .017), y, p); v.push(r); }
        if (op !== "=") {
            ctx.globalAlpha = .2; const pos = op[0] === ">";
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = i; while (i < nx) { const m = F(ix((i + .5) * C), iy((j + .5) * C), p); if (!(pos ? m > 0 : m < 0)) break; i++; } if (i > s) ctx.fillRect(s * C, j * C, (i - s) * C, C); }
            ctx.globalAlpha = 1; if (op.length === 1) ctx.setLineDash([7, 6]);
        }
        const cross = (x0, y0, a, x1, y1, b) => {   // 交界點，順便排除 1/x 這種跳過去的
            if (!((a < 0) !== (b < 0)) || !Number.isFinite(a) || !Number.isFinite(b)) return null;
            const t = a / (a - b), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, m = Math.abs(F(ix(x), iy(y), p));
            return m <= Math.max(Math.abs(a), Math.abs(b)) * 1.01 ? [x, y] : null;
        };
        ctx.beginPath();
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const a = v[j][i], b = v[j][i + 1], c = v[j + 1][i + 1], d = v[j + 1][i], x = i * C, y = j * C;
            const s = [cross(x, y, a, x + C, y, b), cross(x + C, y, b, x + C, y + C, c), cross(x + C, y + C, c, x, y + C, d), cross(x, y + C, d, x, y, a)].filter(Boolean);
            for (let k = 0; k + 1 < s.length; k += 2) { ctx.moveTo(s[k][0], s[k][1]); ctx.lineTo(s[k + 1][0], s[k + 1][1]); }
        }
        ctx.setLineDash(op.length === 1 && op !== "=" ? [7, 6] : []);
        ctx.stroke();
    }
    // 追蹤：滑鼠或手指附近最近的線，顯示座標
    function drawTrace(p) {
        const tip = $("gTip"); tip.hidden = true;
        if (!trace) return;
        let best = null;
        const x = ix(trace[0]);
        g.eqs.forEach((e, i) => { if (!e.e || e.off || e.e.type === "rel") return; const y = e.e.f(x, 0, p), d = Math.abs(Y(y) - trace[1]); if (Number.isFinite(y) && Y(y) > -5 && Y(y) < H + 5 && (!best || d < best.d)) best = { d, y, i }; });
        if (!best || best.d > 60) return;
        ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.fillStyle = g.eqs[best.i].c; ctx.beginPath(); ctx.arc(trace[0], Y(best.y), 6, 0, 7); ctx.fill(); ctx.strokeStyle = "#fefefe"; ctx.lineWidth = 2; ctx.stroke();
        const r = v => String(+v.toPrecision(5));
        tip.textContent = "ƒ" + (best.i + 1) + "（" + r(x) + ", " + r(best.y) + "）"; tip.hidden = false;
    }

    // ---- 移動和縮放 ----
    function zoom(k, px, py) {
        const x = ix(px), y = iy(py), a = V.sx * k, b = V.sy * k;
        if (a < 1e-7 || a > 1e9 || b < 1e-7 || b > 1e9) return;
        V.sx = a; V.sy = b; V.x = x - (px - W / 2) / a; V.y = y + (py - H / 2) / b; limits(); redraw();
    }
    const pts = new Map();
    let moved = 0, gap = 0;
    const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); moved = 0; gap = 0; });
    cv.addEventListener("pointermove", e => {
        const q = at(e), o = pts.get(e.pointerId);
        if (!o) { if (e.pointerType === "mouse") { trace = q; redraw(); } return; }
        pts.set(e.pointerId, q);
        if (pts.size === 1) {
            moved += Math.abs(q[0] - o[0]) + Math.abs(q[1] - o[1]);
            if (moved < 4) return;
            trace = null; V.x -= (q[0] - o[0]) / V.sx; V.y += (q[1] - o[1]) / V.sy; limits(); redraw();
        } else {
            const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            moved = 99; if (gap) zoom(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d;
        }
    });
    const up = e => { const q = pts.get(e.pointerId); pts.delete(e.pointerId); gap = 0; if (q && moved < 4 && e.type === "pointerup") { trace = q; redraw(); } };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && !pts.size) { trace = null; redraw(); } });
    cv.addEventListener("wheel", e => { e.preventDefault(); const q = at(e); zoom(Math.pow(1.0015, -Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode ? 30 : 1)))), q[0], q[1]); }, { passive: false });
    cv.addEventListener("keydown", e => {
        const s = 40, m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
        if (m) { V.x += m[0] / V.sx; V.y += m[1] / V.sy; limits(); redraw(); }
        else if (e.key === "+" || e.key === "=") zoom(1.25, W / 2, H / 2);
        else if (e.key === "-") zoom(.8, W / 2, H / 2);
        else return;
        e.preventDefault();
    });
    $("gIn").onclick = () => zoom(1.4, W / 2, H / 2); $("gOut").onclick = () => zoom(1 / 1.4, W / 2, H / 2);
    $("gFit").onclick = () => { home(); trace = null; limits(); redraw(); };

    // ---- 函數清單 ----
    let eqBox = [];
    function list() {
        const box = $("gEqs"); box.textContent = ""; eqBox = [];
        g.eqs.forEach((e, i) => {
            const d = el("div", "eq" + (e.off ? " off" : "")), r = el("div", "r1"), sw = el("button", "sw", "ƒ" + (i + 1)), t = el("input"), msg = el("p", "msg");
            sw.style.background = e.c; sw.title = "顯示或隱藏"; sw.setAttribute("aria-label", "顯示或隱藏第 " + (i + 1) + " 個函數"); sw.setAttribute("aria-pressed", !e.off);
            sw.onclick = () => { e.off = !e.off; keep(); list(); redraw(); };
            t.type = "text"; t.value = e.t; t.placeholder = "例如 2x + 1、sin(x)、x² + y² = 9"; t.maxLength = 300; t.autocomplete = "off"; t.autocapitalize = "off"; t.spellcheck = false; t.setAttribute("aria-label", "第 " + (i + 1) + " 個函數");
            const tell = () => { msg.textContent = e.err; msg.hidden = !e.err; };
            t.oninput = () => { e.t = t.value; comp(e); tell(); vars(); keep(); redraw(); };
            t.onfocus = () => { last = t; };
            t.onkeydown = ev => { if (ev.key === "Enter") { ev.preventDefault(); if (i === g.eqs.length - 1 && e.t.trim()) $("gAdd").click(); else { const n = eqBox[i + 1]; if (n) n.focus(); } } };
            tell(); r.append(sw, t); d.append(r, msg);
            const r2 = el("div", "r2"), an = el("button", "", "分析"), sy = el("button", "", "顏色線條"), rm = el("button", "", "刪除");
            an.setAttribute("aria-expanded", ana === i);
            an.onclick = () => { ana = ana === i ? -1 : i; an.blur(); list(); drawAna(); if (ana >= 0) $("gAna").scrollIntoView({ block: "nearest" }); };
            sy.onclick = () => { cur = cur === e ? null : e; list(); };
            rm.onclick = () => { g.eqs.splice(i, 1); if (!g.eqs.length) g.eqs.push({ t: "", c: COLORS[0], d: 0, off: false, e: null, err: "" }); ana = -1; last = null; keep(); list(); vars(); drawAna(); redraw(); };
            r2.append(an, sy, rm); d.appendChild(r2);
            if (cur === e) {
                const s = el("div", "sty");
                COLORS.forEach((c, k) => { const b = el("button", "c" + (c === e.c ? " on" : "")); b.style.background = c; b.setAttribute("aria-label", "顏色 " + (k + 1)); b.onclick = () => { e.c = c; keep(); list(); redraw(); }; s.appendChild(b); });
                DASH.forEach(([n], k) => { const b = el("button", "l" + (k === e.d ? " on" : ""), n); b.onclick = () => { e.d = k; keep(); list(); redraw(); }; s.appendChild(b); });
                d.appendChild(s);
            }
            box.appendChild(d); eqBox.push(t);
        });
        $("gAdd").disabled = g.eqs.length >= MAX;
        if (!last || !last.isConnected) last = eqBox[eqBox.length - 1];
    }
    $("gAdd").onclick = () => {
        if (g.eqs.length >= MAX) return;
        const used = g.eqs.map(e => e.c), c = COLORS.find(k => !used.includes(k)) || COLORS[0];
        g.eqs.push({ t: "", c, d: 0, off: false, e: null, err: "" }); keep(); list(); last = eqBox[eqBox.length - 1]; last.focus();
    };

    // ---- 變數滑桿 ----
    let varKey = "";
    function vars() {
        const use = [...new Set(g.eqs.flatMap(e => e.e ? e.e.vars : []))].sort();
        Object.keys(g.vars).forEach(k => { if (!use.includes(k)) delete g.vars[k]; });
        if (use.join() === varKey) return;
        varKey = use.join();
        const box = $("gVars"); box.textContent = "";
        use.forEach(k => {
            const v = g.vars[k], d = el("div", "g-var"), r = el("div", "r1"), s = el("input"), n = el("input", "val"), lim = el("div", "g-lim");
            s.type = "range"; n.type = "number"; n.step = "any"; s.setAttribute("aria-label", "變數 " + k); n.setAttribute("aria-label", "變數 " + k + " 的值");
            const sync = from => { s.min = v.a; s.max = v.b; s.step = v.s; if (from !== s) s.value = v.v; if (from !== n) n.value = +v.v.toPrecision(10); keep(); redraw(); };
            s.oninput = () => { v.v = +s.value; sync(s); };
            n.oninput = () => { if (n.value === "" || !Number.isFinite(+n.value)) return; v.v = +n.value; v.a = Math.min(v.a, v.v); v.b = Math.max(v.b, v.v); sync(n); };
            [["最小", "a"], ["最大", "b"], ["每次", "s"]].forEach(([t, f]) => {
                const l = el("label", "", t), i = el("input"); i.type = "number"; i.step = "any"; i.value = v[f];
                i.onchange = () => { const q = +i.value; if (i.value === "" || !Number.isFinite(q) || (f === "s" && q <= 0) || (f === "a" && q >= v.b) || (f === "b" && q <= v.a)) { i.value = v[f]; return; } v[f] = q; v.v = Math.min(v.b, Math.max(v.a, v.v)); sync(); };
                l.appendChild(i); lim.appendChild(l);
            });
            r.append(el("b", "", k), s, n); d.append(r, lim); box.appendChild(d); sync();
        });
    }

    // ---- 圖表設定 ----
    function options() {
        const b = $("gOpt");
        b.innerHTML = '<div class="two">' + [["x 最小", "x0"], ["x 最大", "x1"], ["y 最小", "y0"], ["y 最大", "y1"]].map(([t, k]) => "<label>" + t + '<input type="number" step="any" data-l="' + k + '"></label>').join("") +
            '<label>角度單位<select data-l="unit"><option value="rad">弧度</option><option value="deg">角度</option><option value="grad">梯度</option></select></label><label>線條粗細<select data-l="w"><option value="1">細</option><option value="2">一般</option><option value="3">粗</option><option value="4">特粗</option></select></label></div>';
        b.querySelectorAll("input").forEach(i => { i.onchange = () => {
            const q = k => { const e = b.querySelector('[data-l="' + k + '"]'); return e.value === "" ? NaN : +e.value; }, [x0, x1, y0, y1] = ["x0", "x1", "y0", "y1"].map(q);
            if (!(x1 - x0 > 1e-6) || !(y1 - y0 > 1e-6) || x1 - x0 > 1e9 || y1 - y0 > 1e9) { window.ZZCalcApp.toast("最大要比最小大"); limits(); return; }
            V.x = (x0 + x1) / 2; V.y = (y0 + y1) / 2; V.sx = W / (x1 - x0); V.sy = H / (y1 - y0); redraw();
        }; });
        const u = b.querySelector('[data-l="unit"]'), w = b.querySelector('[data-l="w"]');
        u.value = g.unit; w.value = g.w;
        u.onchange = () => { g.unit = u.value; keep(); redraw(); drawAna(); }; w.onchange = () => { g.w = +w.value; keep(); redraw(); };
        limits();
    }
    function limits() {
        if ($("gOpt").hidden) return;
        const s = (k, v) => { const e = $("gOpt").querySelector('[data-l="' + k + '"]'); if (e) e.value = +v.toPrecision(5); };
        s("x0", ix(0)); s("x1", ix(W)); s("y0", iy(H)); s("y1", iy(0));
    }
    $("gOptBtn").onclick = () => { const o = $("gOpt"); o.hidden = !o.hidden; $("gOptBtn").setAttribute("aria-expanded", !o.hidden); if (!o.hidden) options(); };
    $("gSave").onclick = () => {
        trace = null; paint();
        cv.toBlob(b => { if (!b) return; const a = el("a"); a.href = URL.createObjectURL(b); a.download = "函數圖.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }, "image/png");
    };

    // ---- 分析 ----
    function drawAna() {
        const box = $("gAna"), e = g.eqs[ana];
        box.hidden = ana < 0 || !e; if (box.hidden) return;
        const head = "<h2>ƒ" + (ana + 1) + " 的分析</h2>";
        if (!e.e || e.e.type !== "fn") { box.innerHTML = head + "<p>" + (e.err ? esc(e.err) : !e.e ? "先輸入算式。" : "只能分析 y = ƒ(x) 這種函數，方程式和不等式不行。") + "</p>"; return; }
        const p = P(), a = ix(0), b = ix(W); let r;
        try { r = ZZGraph.analyze(x => e.e.f(x, 0, p), a, b); } catch (x) { box.innerHTML = head + "<p>這個函數分析不出來。</p>"; return; }
        const n = v => { const q = Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(6); return String(q); }, none = "沒有", few = (l, f) => l.length ? l.slice(0, 12).map(f).join("、") + (l.length > 12 ? "…" : "") : none, pt = q => "(" + n(q[0]) + ", " + n(q[1]) + ")";
        const k = { rad: Math.PI, deg: 180, grad: 200 }[g.unit], per = r.period / k;
        const pi = () => { if (g.unit !== "rad") return n(r.period); for (let d = 1; d <= 24; d++) { const m = per * d; if (Math.abs(m - Math.round(m)) < 1e-9) { const c = Math.round(m); return (c === 1 ? "" : c) + "π" + (d > 1 ? "/" + d : ""); } } return n(r.period); };
        const rows = r.none ? [["目前畫面", "這個範圍裡沒有圖形"]] : [
            ["定義域", r.allOk ? "畫面內每個 x 都有值" : [r.va.length ? "x ≠ " + few(r.va, n) : "", r.gaps.length ? "邊界在 x = " + few(r.gaps, q => n(q.x)) : "", !r.va.length && !r.gaps.length ? "有些 x 沒有值" : ""].filter(Boolean).join("；")],
            ["值域（畫面內）", r.va.length ? "有鉛直漸近線，會趨近無限大" : n(r.lo) + " 到 " + n(r.hi)],
            ["x 軸交點", r.zeroRun ? "有一整段都是 0" : few(r.zeros, n)], ["y 軸交點", r.y0 === null ? none : n(r.y0)],
            ["最低點", few(r.min, pt)], ["最高點", few(r.max, pt)], ["反曲點", few(r.infl, pt)],
            ["鉛直漸近線", few(r.va, v => "x = " + n(v))], ["水平漸近線", few(r.ha, v => "y = " + n(v))], ["斜漸近線", few(r.oa, ([m, c]) => "y = " + (m === 1 ? "" : m === -1 ? "−" : n(m)) + "x" + (c ? (c > 0 ? " + " : " − ") + n(Math.abs(c)) : ""))],
            ["奇偶性", { even: "偶函數（左右對稱）", odd: "奇函數（對原點對稱）", none: "都不是", "": "看不出來" }[r.parity]], ["週期", r.period ? pi() : none],
            ["遞增遞減", few(r.mono, m => "(" + n(m.a) + ", " + n(m.b) + ") " + ["遞減", "不變", "遞增"][m.s + 1])]];
        box.innerHTML = head + '<p class="muted small">用數值方法算，範圍是目前畫面的 x：' + n(a) + " 到 " + n(b) + "。</p><dl>" + rows.map(([t, v]) => "<dt>" + t + "</dt><dd>" + esc(v) + "</dd>").join("") + "</dl>";
    }

    // ---- 輸入用的按鍵 ----
    const KEYS = [["x"], ["y"], ["="], ["<"], [">"], ["⌫", "bk"], ["x²", "²"], ["xⁿ", "^"], ["√", "√("], ["|x|", "|"], ["("], [")"], ["sin", "sin("], ["cos", "cos("], ["tan", "tan("], ["log", "log("], ["ln", "ln("], ["π"],
        ["7"], ["8"], ["9"], ["÷", "/"], ["e"], ["a"], ["4"], ["5"], ["6"], ["×", "*"], ["≤"], ["≥"], ["1"], ["2"], ["3"], ["−", "-"], ["n!", "!"], [",", ","], ["0"], ["00"], ["."], ["+"], ["清空", "clr"], ["下一條", "add"]];
    const ZH = { bk: "刪除一個字", "²": "平方", "^": "次方", "√(": "平方根", "|": "絕對值", clr: "清空這一條", add: "新增一條函數" };
    $("gPad").style.setProperty("--cols", 6);
    KEYS.forEach(([t, v]) => {
        v = v || t; const b = el("button", /^\d+$/.test(t) ? "n" : "", t);
        if (ZH[v]) { b.title = ZH[v]; b.setAttribute("aria-label", ZH[v]); }
        b.onpointerdown = e => e.preventDefault();   // 不搶走輸入框的游標
        b.onclick = () => {
            if (v === "add") return $("gAdd").click();
            const i = last && last.isConnected ? last : eqBox[eqBox.length - 1]; let s = i.selectionStart, z = i.selectionEnd;
            if (s === null) s = z = i.value.length;
            if (v === "clr") { i.value = ""; s = 0; }
            else if (v === "bk") { if (s === z) s = Math.max(0, s - 1); i.value = i.value.slice(0, s) + i.value.slice(z); }
            else { i.value = (i.value.slice(0, s) + v + i.value.slice(z)).slice(0, 300); s += v.length; }
            i.setSelectionRange(s, s); i.dispatchEvent(new Event("input"));
        };
        $("gPad").appendChild(b);
    });

    if (window.ResizeObserver) new ResizeObserver(redraw).observe($("gPlot"));
    window.addEventListener("load", redraw);
    window.ZZGraphUI = { show(v) { on = v; if (!v) return; if (!g) { init(); list(); vars(); } redraw(); }, view: V, text: () => {
        const n = v => +v.toPrecision(6), ab = $("gAna");
        return g.eqs.map((e, i) => "ƒ" + (i + 1) + "：" + (e.t || "空白") + (e.err ? "（" + e.err + "）" : "")).concat(Object.keys(g.vars).map(k => k + " = " + g.vars[k].v),
            "畫面範圍：x 從 " + n(ix(0)) + " 到 " + n(ix(W)) + "，y 從 " + n(iy(H)) + " 到 " + n(iy(0)), ab.hidden ? [] : ["", ab.querySelector("h2").textContent, ...[...ab.querySelectorAll("dt")].map(d => d.textContent + "：" + d.nextElementSibling.textContent)]).join("\n");
    }, pos: () => [ix(0), ix(W), iy(H), iy(0)] };
})();
