// 判官死神：側視角人影站在高樓上單手轉鐮刀，一躍而起，停在月前俯瞰地面眾生
(function () {
    const hero = document.querySelector(".hero");
    const cv = document.getElementById("reaperCanvas");
    if (!hero || !cv) return;
    const ctx = cv.getContext("2d");
    const fig = document.createElement("canvas"), fx = fig.getContext("2d");
    const bg = document.createElement("canvas"), bx = bg.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || ZZ_STILL; // 無動畫、桌布模式只畫靜態畫面
    const TN = ZZ_ANIM !== "shihai";
    const TAU = Math.PI * 2, CYCLE = TN ? 14000 : 13000;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerp = (a, b, k) => a + (b - a) * k;
    const ease = k => k * k * (3 - 2 * k);
    const easeOut = k => 1 - (1 - k) * (1 - k) * (1 - k);
    let W = 0, H = 0, dpr = 1, S = 1, L = {}, t0 = performance.now();
    window.addEventListener("zzreplay", () => { t0 = performance.now() - zzPaused; });   // 換標語時一起從頭播

    function layout() {
        dpr = ZZ_PIX ? 1 / ZZ_PX : Math.min(2, window.devicePixelRatio || 1);
        W = hero.clientWidth; H = hero.clientHeight;
        for (const c of [cv, fig, bg]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
        cv.style.width = W + "px"; cv.style.height = H + "px";
        const mobile = W < 768;
        S = clamp(Math.min(H * 0.2, W * 0.22), 90, 200) / 100; // 每單位幾像素，人影高約 100 單位
        const space = document.getElementById("sloganSpace");
        const top = space ? space.getBoundingClientRect().bottom - hero.getBoundingClientRect().top : H * 0.2;
        L.hoverX = W * (mobile ? 0.8 : 0.89);
        L.hoverY = top + 30 * S + 100 * S;
        if (mobile) {
            // 手機版下面都是工具，改停在時鐘上方的空位
            const clock = hero.querySelector(".live-clock");
            const ct = clock ? clock.getBoundingClientRect().top - hero.getBoundingClientRect().top : H * 0.25;
            S = clamp((ct - 20) / 130, 0.55, 0.95);
            L.hoverY = ct - 6;
        }
        L.roofX = W * (mobile ? 0.88 : 0.94);
        L.roofY = Math.max(L.hoverY + 120 * S, H * 0.7);
        L.towerW = 34 * S;
        L.moonX = L.hoverX - 2 * S; L.moonY = L.hoverY - 58 * S; L.moonR = 56 * S;
        // 霆霓一瞬：從標語中央衝出，月牙波砍向左下方的地面
        const sr = space ? space.getBoundingClientRect() : null, hr = hero.getBoundingClientRect();
        L.emX = W / 2; L.emY = sr ? sr.top - hr.top + sr.height / 2 : H * 0.15;
        L.gx = W * (mobile ? 0.22 : 0.3);
        L.gy = Math.min(H - 10, L.hoverY + Math.max(260 * S, window.innerHeight * (mobile ? 0.55 : 0.5)));
        paintStatic();
        // 月亮和高樓不會動，放進背景圖，每一幀只重畫人影附近
        cv.style.backgroundImage = "url(" + bg.toDataURL() + ")";
        cv.style.backgroundSize = "100% 100%";
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
        fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, fig.width, fig.height);
        prev = null;
    }
    let prev = null;
    function figBox(p) {   // 人影、鐮刀、刀光與陰影的範圍（裝置像素）
        const x0 = Math.max(0, Math.floor((p.x - 210 * S - 24) * dpr)), y0 = Math.max(0, Math.floor((p.y - 270 * S - 24) * dpr));
        const x1 = Math.min(cv.width, Math.ceil((p.x + 210 * S + 24) * dpr)), y1 = Math.min(cv.height, Math.ceil((p.y + 80 * S + 24) * dpr));
        return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
    }

    // 月亮與高樓只畫一次
    function paintStatic() {
        bx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bx.clearRect(0, 0, W, H);
        const g = bx.createRadialGradient(L.moonX, L.moonY, L.moonR * 0.2, L.moonX, L.moonY, L.moonR * 2.6);
        g.addColorStop(0, "rgba(200,220,255,0.16)"); g.addColorStop(1, "rgba(200,220,255,0)");
        bx.fillStyle = g; bx.fillRect(0, 0, W, H);
        const m = bx.createRadialGradient(L.moonX - L.moonR * 0.3, L.moonY - L.moonR * 0.3, L.moonR * 0.1, L.moonX, L.moonY, L.moonR);
        m.addColorStop(0, "rgba(236,242,255,0.5)"); m.addColorStop(1, "rgba(170,195,235,0.32)");
        bx.fillStyle = m; bx.beginPath(); bx.arc(L.moonX, L.moonY, L.moonR, 0, TAU); bx.fill();
        // 高樓
        const x = L.roofX - L.towerW / 2, y = L.roofY;
        bx.fillStyle = "#08121f";
        bx.fillRect(x, y, L.towerW, H - y);
        bx.fillRect(x - 3 * S, y - 2 * S, L.towerW + 6 * S, 3 * S);
        bx.fillRect(x + L.towerW * 0.78, y - 16 * S, 1.6 * S, 16 * S);
        let seed = 7;
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let wy = y + 8 * S; wy < H - 6; wy += 9 * S) for (let wx = x + 4 * S; wx < x + L.towerW - 5 * S; wx += 7 * S) {
            if (rand() < 0.2) { bx.fillStyle = "rgba(245,222,179,0.22)"; bx.fillRect(wx, wy, 3 * S, 4 * S); }
        }
    }

    // 一輪：樓頂現身 → 鐮刀轉三圈 → 舉起由上往下劈出刀光 → 蹲低一躍奔月 → 停在月前俯瞰 → 淡出
    const T_IN = 900, T_SPIN = 3300, T_WIND = 3750, T_SLASH = 4000, T_CROUCH = 4600, T_LEAP = 5900, T_HOVER = 11600;
    const HOLD = -0.6 + TAU;
    const SL_A0 = -1.0, SL_A1 = 2.7;

    // 霆霓一瞬：閃電聚到標語中央 → 衝出飛向月亮 → 轉一圈鐮刀 → 劈出巨大月牙波砍向地面 → 停在月前 → 淡出
    const N_EM = 7000, N_FLY = 8400, N_SET = 8800, N_SPIN = 9800, N_WIND = 10050, N_SLASH = 10250, N_OUT = 13000;
    function poseTN(t) {
        const p = { x: L.hoverX, y: L.hoverY, alpha: 1, crouch: 0, tuck: 0.25, lean: 0.15, head: 0.55, arm: 0.35, scy: 0.15, flow: 0.45, speed: 0, slash: 0, slashTo: SL_A0, face: -1 };
        if (t >= N_SET) {   // 停在月前時輕輕浮動
            p.x += Math.sin(t * 0.0009) * 3 * S;
            p.y += Math.sin(t * 0.0016) * 5 * S;
            p.flow = 0.45 + 0.1 * Math.sin(t * 0.002);
        }
        if (t < N_EM) {
            p.alpha = 0; p.x = L.emX; p.y = L.emY;
        } else if (t < N_FLY) {
            const k = (t - N_EM) / (N_FLY - N_EM), e = easeOut(k);
            p.x = lerp(L.emX, L.hoverX, e);
            p.y = lerp(L.emY + 40 * S, L.hoverY - 12 * S, e) - Math.sin(Math.PI * k) * 50 * S;
            p.alpha = Math.min(1, (t - N_EM) / 120);
            p.face = L.hoverX >= L.emX ? 1 : -1;   // 飛行時面向月亮
            p.tuck = 0.9 * (1 - k) + 0.25; p.lean = lerp(-0.45, 0.15, ease(k)); p.head = lerp(0.1, 0.4, k);
            p.arm = -0.5 + 1.4 * Math.sin(Math.PI * k);
            p.scy = lerp(-0.6, 0.15, ease(k));
            p.flow = 1.2; p.trail = 1 - k;
        } else if (t < N_SET) {
            const k = ease((t - N_FLY) / (N_SET - N_FLY));
            p.y -= 12 * S * (1 - k); p.head = lerp(0.4, 0.55, k);
        } else if (t < N_SPIN) {
            const k = (t - N_SET) / (N_SPIN - N_SET);
            p.scy = 0.15 + TAU * ease(k);
            p.speed = Math.sin(Math.PI * k);
            p.arm = lerp(0.35, 1.1, ease(Math.min(1, k * 5))) + 0.15 * Math.sin(p.scy) * p.speed;
        } else if (t < N_WIND) {
            const k = ease((t - N_SPIN) / (N_WIND - N_SPIN));
            p.scy = lerp(0.15, SL_A0, k); p.arm = lerp(1.1, 2.7, k); p.lean = lerp(0.15, -0.1, k);
        } else if (t < N_SLASH) {
            const k = 1 - Math.pow(1 - (t - N_WIND) / (N_SLASH - N_WIND), 2);
            p.scy = lerp(SL_A0, SL_A1, k); p.arm = lerp(2.7, 0.7, k); p.lean = lerp(-0.1, 0.3, k);
            p.speed = 1; p.slash = 1; p.slashTo = p.scy;
        } else if (t < N_SLASH + 800) {
            const k = ease((t - N_SLASH) / 800);
            p.slash = 1 - k; p.slashTo = SL_A1;
            p.scy = lerp(SL_A1, 0.15 + TAU, k); p.arm = lerp(0.7, 0.35, k); p.lean = lerp(0.3, 0.15, k);
        }
        if (t >= N_OUT) { const f = (t - N_OUT) / (CYCLE - N_OUT); p.alpha = 1 - ease(f); p.y -= 14 * S * f; p.flow += f * 0.5; }
        return p;
    }

    // 巨大月牙波：從刀口飛向地面，越飛越大，落地炸開
    const W_FLY = 1300, W_HIT = 650;
    function crescent(c, x, y, ang, R, a) {
        const ux = Math.cos(ang), uy = Math.sin(ang), span = 1.2, cx = x - ux * R, cy = y - uy * R, off = R * 0.34;
        c.globalAlpha = a * 0.28; c.fillStyle = "#9cc4ff";
        c.beginPath(); c.arc(cx, cy, R * 1.1, ang - span, ang + span); c.arc(cx - ux * off * 1.5, cy - uy * off * 1.5, R * 1.1, ang + span, ang - span, true); c.closePath(); c.fill();
        c.globalAlpha = a; c.fillStyle = "#eef5ff";
        c.beginPath(); c.arc(cx, cy, R, ang - span, ang + span); c.arc(cx - ux * off, cy - uy * off, R, ang + span, ang - span, true); c.closePath(); c.fill();
        c.strokeStyle = "rgba(245,222,179," + (0.85 * a) + ")"; c.lineWidth = Math.max(1.5, R * 0.025);
        c.beginPath(); c.arc(cx, cy, R, ang - span * 0.95, ang + span * 0.95); c.stroke();
    }
    function drawWave(c, t) {
        const t1 = t - N_SLASH;
        if (!TN || t1 < 0 || t1 > W_FLY + W_HIT) return;
        const sx = L.hoverX - 40 * S, sy = L.hoverY - 30 * S;
        const ang = Math.atan2(L.gy - sy, L.gx - sx);
        const Rmax = Math.min(190 * S, W * 0.34);
        c.save();
        if (t1 <= W_FLY) {
            for (let i = 3; i >= 0; i--) {   // 殘影
                const k = Math.max(0, t1 / W_FLY - i * 0.05), e = 0.3 * k + 0.7 * k * k;
                crescent(c, lerp(sx, L.gx, e), lerp(sy, L.gy, e), ang, lerp(45 * S, Rmax, e), (i ? 0.22 / i : 0.95) * Math.min(1, t1 / 120));
            }
        } else {
            const f = (t1 - W_FLY) / W_HIT, r = lerp(30 * S, Math.max(W, H) * 0.45, easeOut(f));
            crescent(c, L.gx, L.gy, ang, Rmax * (1 + f * 0.3), 0.9 * (1 - f) * (1 - f));
            const g = c.createRadialGradient(L.gx, L.gy, 0, L.gx, L.gy, r);
            g.addColorStop(0, "rgba(255,255,255," + 0.7 * (1 - f) + ")");
            g.addColorStop(0.35, "rgba(170,205,255," + 0.35 * (1 - f) + ")");
            g.addColorStop(1, "rgba(170,205,255,0)");
            c.globalAlpha = 1; c.fillStyle = g;
            c.beginPath(); c.arc(L.gx, L.gy, r, 0, TAU); c.fill();
            c.strokeStyle = "rgba(245,222,179," + 0.7 * (1 - f) + ")"; c.lineWidth = 3 * S * (1 - f) + 0.5;
            c.beginPath(); c.ellipse(L.gx, L.gy, r * 1.1, r * 0.22, 0, 0, TAU); c.stroke();
        }
        c.restore();
    }

    function pose(t) {
        if (TN) return poseTN(t);
        const p = { x: L.roofX, y: L.roofY, alpha: 1, crouch: 0, tuck: 0, lean: 0.05, head: 0, arm: 0.35, scy: 0.15, flow: 0.1, speed: 0, slash: 0, slashTo: SL_A0 };
        if (t >= T_WIND && t < 4700) {
            p.slash = t < T_SLASH ? 1 : 1 - ease((t - T_SLASH) / (4700 - T_SLASH));
            p.slashTo = t < T_SLASH ? lerp(SL_A0, SL_A1, 1 - Math.pow(1 - (t - T_WIND) / (T_SLASH - T_WIND), 2)) : SL_A1;
        }
        if (t < T_IN) {
            p.alpha = ease(t / T_IN);
        } else if (t < T_SPIN) {
            const k = (t - T_IN) / (T_SPIN - T_IN);
            p.scy = 0.15 + 3 * TAU * ease(k);
            p.speed = Math.sin(Math.PI * k);
            p.arm = lerp(0.35, 1.1, ease(Math.min(1, k * 5))) + 0.15 * Math.sin(p.scy) * p.speed;
        } else if (t < T_WIND) {
            const k = ease((t - T_SPIN) / (T_WIND - T_SPIN));
            p.scy = lerp(0.15, SL_A0, k);
            p.arm = lerp(1.1, 2.7, k);
            p.lean = lerp(0.05, -0.1, k);
        } else if (t < T_SLASH) {
            const k = 1 - Math.pow(1 - (t - T_WIND) / (T_SLASH - T_WIND), 2);
            p.scy = lerp(SL_A0, SL_A1, k);
            p.arm = lerp(2.7, 0.7, k);
            p.lean = lerp(-0.1, 0.3, k);
            p.speed = 1;
        } else if (t < T_CROUCH) {
            const k = ease((t - T_SLASH) / (T_CROUCH - T_SLASH));
            p.scy = lerp(SL_A1, HOLD, k);
            p.arm = lerp(0.7, -0.5, k);
            p.crouch = k; p.lean = 0.3;
        } else if (t < T_LEAP) {
            const k = (t - T_CROUCH) / (T_LEAP - T_CROUCH);
            p.x = lerp(L.roofX, L.hoverX, ease(k));
            p.y = lerp(L.roofY, L.hoverY - 12 * S, easeOut(k));
            p.crouch = Math.max(0, 1 - k * 4);
            p.tuck = Math.sin(Math.PI * k) * 0.9 + 0.25 * ease(k);
            p.lean = lerp(0.3, 0.15, k) - 0.25 * Math.sin(Math.PI * k);
            p.arm = lerp(-0.5, 0.35, k) + 1.6 * Math.sin(Math.PI * k);
            p.scy = lerp(HOLD, HOLD + 0.75, ease(k));
            p.flow = lerp(1, 0.5, k);
            p.head = 0.4 * ease(k);
        } else {
            const k = clamp((t - T_LEAP) / 900, 0, 1);
            p.x = L.hoverX + Math.sin(t * 0.0009) * 3 * S;
            p.y = L.hoverY - 12 * S * (1 - ease(k)) + Math.sin(t * 0.0016) * 5 * S * k;
            p.tuck = 0.25; p.lean = 0.15; p.head = lerp(0.4, 0.55, ease(k));
            p.flow = 0.45 + 0.1 * Math.sin(t * 0.002);
            p.arm = 0.35 + 0.05 * Math.sin(t * 0.0016);
            if (t >= T_HOVER) { const f = (t - T_HOVER) / (CYCLE - T_HOVER); p.alpha = 1 - ease(f); p.y -= 14 * S * f; p.flow += f * 0.5; }
        }
        return p;
    }

    function ik(hx, hy, fx2, fy2, len) {
        let dx = fx2 - hx, dy = fy2 - hy, d = Math.hypot(dx, dy);
        if (d > len * 2 - 0.01) { const r = (len * 2 - 0.01) / d; dx *= r; dy *= r; d = len * 2 - 0.01; }
        const h = Math.sqrt(Math.max(0, len * len - d * d / 4));
        return { kx: hx + dx / 2 + (dy / d) * h, ky: hy + dy / 2 - (dx / d) * h, fx: hx + dx, fy: hy + dy };
    }

    function blade(c) {
        c.beginPath();
        c.moveTo(0, -61);
        c.quadraticCurveTo(26, -70, 44, -44);
        c.quadraticCurveTo(24, -58, 0, -54);
        c.closePath();
    }

    // 人影面向右畫，最後整個水平翻轉成面向左
    function drawFigure(c, p, now) {
        const ink = "#03060b";
        c.fillStyle = ink; c.strokeStyle = ink; c.lineCap = "round"; c.lineJoin = "round";
        const hipY = -44 + 14 * p.crouch;
        const wave = i => Math.sin(now * 0.006 + i * 1.7) * (1 + p.flow * 3);

        // 後側袖子
        c.save(); c.translate(0, hipY); c.rotate(p.lean);
        c.beginPath(); c.moveTo(-3, -29); c.quadraticCurveTo(-12 - p.flow * 4, -14, -9 - p.flow * 6, -4 + wave(5)); c.lineTo(-2, -8); c.closePath(); c.fill();
        c.restore();

        // 雙腿與靴子
        const feet = [[4 + 4 * p.tuck, -p.tuck * 18], [-5 - 3 * p.tuck, -p.tuck * 8]];
        for (const [ffx, ffy] of feet) {
            const j = ik(0, hipY, ffx, ffy, 23);
            c.lineWidth = 6.5;
            c.beginPath(); c.moveTo(0, hipY); c.lineTo(j.kx, j.ky); c.lineTo(j.fx, j.fy); c.stroke();
            c.beginPath(); c.ellipse(j.fx + 3, j.fy - 1, 6, 2.6, p.tuck * 0.6, 0, TAU); c.fill();
        }

        c.save(); c.translate(0, hipY); c.rotate(p.lean);
        // 官袍：寬肩、束腰、破碎的下擺隨風往後飄
        const hb = [-14 - p.flow * 16, 37 + p.flow * 3 - p.crouch * 6], hf = [10 - p.flow * 7, 38 - p.crouch * 10];
        c.beginPath();
        c.moveTo(-6, -31); c.quadraticCurveTo(3, -34, 7, -30);
        c.quadraticCurveTo(11, -17, 8, -3);
        c.quadraticCurveTo(12 + wave(1), 18, hf[0], hf[1]);
        const n = 6;
        for (let i = 1; i <= n; i++) {
            const k = i / n;
            const x = lerp(hf[0], hb[0], k), y = lerp(hf[1], hb[1], k) + (i % 2 ? 4 : -1) + wave(i);
            c.lineTo(x, y);
        }
        c.quadraticCurveTo(-12 - p.flow * 8 + wave(2), 16, -8, -3);
        c.quadraticCurveTo(-10, -20, -6, -31);
        c.closePath(); c.fill();
        // 玉帶
        c.fillStyle = "rgba(190,160,95,0.55)";
        c.beginPath(); c.moveTo(-8.5, -5); c.lineTo(8.6, -4.5); c.lineTo(8.4, -2); c.lineTo(-8.3, -2.5); c.closePath(); c.fill();
        c.fillStyle = ink;

        // 頭、鬍鬚、判官帽
        c.save(); c.translate(1, -31); c.rotate(p.head);
        c.fillRect(-2.5, -5, 5, 6);
        c.beginPath(); c.arc(0.5, -10, 7.2, 0, TAU); c.fill();
        c.beginPath(); c.moveTo(4, -6); c.quadraticCurveTo(8 + wave(3) * 0.4, 4, 2 - p.flow * 4, 13 + wave(4)); c.quadraticCurveTo(0, 3, -3, -5); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(-8, -14); c.lineTo(7.5, -14.5); c.quadraticCurveTo(8, -22, 3, -23); c.lineTo(-3, -23);
        c.quadraticCurveTo(-4, -28, -8, -27.5); c.quadraticCurveTo(-10, -22, -8, -14); c.closePath(); c.fill();
        const wf = Math.sin(now * 0.005) * (1 + p.flow * 2);
        c.lineWidth = 1.4; c.beginPath(); c.moveTo(-7, -21); c.lineTo(-30, -23 + wf); c.stroke();
        c.beginPath(); c.ellipse(-32, -23 + wf * 1.1, 5.5, 2.4, -0.05 + wf * 0.02, 0, TAU); c.fill();
        c.fillStyle = "rgba(255,60,40,0.9)";
        c.beginPath(); c.arc(5.2, -10.8, 0.9, 0, TAU); c.fill();
        c.fillStyle = ink;
        c.restore();

        // 持鐮手臂
        const sx = 1, sy = -28;
        const ex = sx + Math.sin(p.arm) * 14, ey = sy + Math.cos(p.arm) * 14;
        const a2 = p.arm + 0.45;
        const hx = ex + Math.sin(a2) * 13, hy = ey + Math.cos(a2) * 13;
        c.lineWidth = 5; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.lineTo(hx, hy); c.stroke();

        // 大鐮刀：轉快時留下殘影
        c.save(); c.translate(hx, hy);
        if (p.speed > 0.05) {
            for (let i = 6; i >= 1; i--) {
                c.save(); c.rotate(p.scy - i * 0.22 * p.speed);
                c.globalAlpha = 0.16 * p.speed * (1 - i / 7);
                c.fillStyle = "#cfe0ff"; blade(c); c.fill();
                c.restore();
            }
            c.globalAlpha = 0.22 * p.speed; c.strokeStyle = "#cfe0ff"; c.lineWidth = 1;
            c.beginPath(); c.arc(0, 0, 66, -Math.PI / 2 + p.scy - 1.4 * p.speed, -Math.PI / 2 + p.scy + 0.6); c.stroke();
            c.globalAlpha = 1; c.strokeStyle = ink;
        }
        c.rotate(p.scy);
        c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, 48); c.lineTo(0, -62); c.stroke();
        c.beginPath(); c.moveTo(-1.6, 48); c.lineTo(0, 55); c.lineTo(1.6, 48); c.fill();
        c.fillRect(-2.6, -58, 5.2, 4);
        const bgd = c.createLinearGradient(0, -70, 30, -44);
        bgd.addColorStop(0, "#1a2433"); bgd.addColorStop(0.7, "#8fa6c4"); bgd.addColorStop(1, "#e6efff");
        c.fillStyle = bgd; blade(c); c.fill();
        c.fillStyle = ink;
        c.restore();

        // 前側寬袖垂在手臂下
        c.beginPath();
        c.moveTo(sx - 3, sy - 1);
        c.lineTo(ex + 1, ey - 1);
        c.lineTo(hx - Math.sin(a2) * 2, hy - Math.cos(a2) * 2);
        c.quadraticCurveTo(hx - 3 - p.flow * 3, hy + 12 + wave(6), ex - 6 - p.flow * 5, ey + 12 + wave(7));
        c.quadraticCurveTo(sx - 6, sy + 10, sx - 3, sy - 1);
        c.closePath(); c.fill();
        c.beginPath(); c.arc(hx, hy, 2.6, 0, TAU); c.fill();
        c.restore();

        // 劃破空氣的刀光：一道新月形的白弧，劈完後慢慢淡掉
        if (p.slash > 0.01) {
            const cx0 = 2, cy0 = hipY - 28, R = 74;
            const a0 = -0.45 - Math.PI / 2, a1 = Math.max(p.slashTo, -0.44) - Math.PI / 2, am = (a0 + a1) / 2;
            const off = 9 * Math.min(1, (a1 - a0) / 2);
            const g = c.createLinearGradient(cx0 + Math.cos(a0) * R, cy0 + Math.sin(a0) * R, cx0 + Math.cos(a1) * R, cy0 + Math.sin(a1) * R);
            g.addColorStop(0, "rgba(220,235,255,0)"); g.addColorStop(0.6, "rgba(220,235,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0.95)");
            c.save();
            c.globalAlpha = p.slash;
            c.fillStyle = g;
            c.beginPath();
            c.arc(cx0, cy0, R, a0, a1);
            c.arc(cx0 + Math.cos(am) * off, cy0 + Math.sin(am) * off, R, a1, a0, true);
            c.closePath(); c.fill();
            c.restore();
        }
    }

    function frame(now) {
        const t = reduce ? (TN ? 12600 : 9000) : (now - t0 - zzPaused) % CYCLE;
        const p = pose(t);
        const b = figBox(p);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        fx.setTransform(1, 0, 0, 1, 0, 0);
        if (prev) { fx.clearRect(prev[0], prev[1], prev[2], prev[3]); if (!TN) ctx.clearRect(prev[0], prev[1], prev[2], prev[3]); }
        if (TN) ctx.clearRect(0, 0, cv.width, cv.height);   // 月牙波會飛過大半個畫面，整張重畫
        ctx.clearRect(b[0], b[1], b[2], b[3]); fx.clearRect(b[0], b[1], b[2], b[3]);
        prev = b;
        if (b[2] > 0 && b[3] > 0 && p.alpha > 0.001) {
            const face = p.face || -1;
            if (p.trail > 0.02) {   // 衝刺時留下帶電的殘影
                for (let i = 3; i >= 1; i--) {
                    fx.setTransform(face * S * dpr, 0, 0, S * dpr, (p.x - (L.hoverX - L.emX) * 0.035 * i * p.trail) * dpr, (p.y + 6 * S * i * p.trail) * dpr);
                    fx.globalAlpha = 0.18 * p.trail / i;
                    drawFigure(fx, p, now);
                }
                fx.globalAlpha = 1;
            }
            fx.setTransform(face * S * dpr, 0, 0, S * dpr, p.x * dpr, p.y * dpr);
            drawFigure(fx, p, now);
            ctx.save();
            ctx.beginPath(); ctx.rect(b[0], b[1], b[2], b[3]); ctx.clip();
            ctx.globalAlpha = p.alpha;
            ctx.shadowColor = "rgba(150,190,255,0.55)"; ctx.shadowBlur = 10 * dpr;
            ctx.drawImage(fig, b[0], b[1], b[2], b[3], b[0], b[1], b[2], b[3]);
            ctx.restore();
        }
        if (TN && !reduce) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawWave(ctx, t); }
        if (!reduce) loop(frame);
    }

    let rt = 0;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { layout(); if (reduce) frame(performance.now()); }, 150); });
    layout();
    const loop = pauseOffscreen(cv);
    requestAnimationFrame(frame);
})();
