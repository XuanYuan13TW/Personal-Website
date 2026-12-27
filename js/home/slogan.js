// 背景標語：逐漸浮現，停留一陣子後化為沙子飄散，不斷循環
(function () {
    const SLOGAN = "時間不夠了，我們上吧";   // 預設標語，手機長按、電腦右鍵能改
    let TEXT = SLOGAN;
    const readText = () => { let v = ""; try { v = localStorage.getItem("zzSlogan") || ""; } catch (e) { } TEXT = v.trim().slice(0, 20) || SLOGAN; document.getElementById("sloganTxt").textContent = TEXT; };
    readText();
    const hero = document.querySelector(".hero"), space = document.getElementById("sloganSpace");
    const cv = document.getElementById("sloganCanvas"), ctx = cv.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || ZZ_STILL; // 無動畫、桌布模式只畫靜態畫面
    const TN = ZZ_ANIM !== "shihai";
    const FADE = TN ? 2000 : 2200, HOLD = TN ? 2000 : 3200, SAND = TN ? 2000 : 4200, REST = 1000;
    const CYCLE = TN ? 14000 : FADE + HOLD + SAND + REST;
    let W = 0, H = 0, dpr = 1, textCanvas = null, parts = [], box = null, t0 = performance.now();
    // 霆霓一瞬：字由左到右化成閃電 → 閃電佈滿畫面 → 全部收到標語中央爆閃（死神從這裡衝出）
    const B_CONV = 6600, B_EM = 7000, B_END = 7800;
    let bolts = [], E = { x: 0, y: 0 }, cleared = false;
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function zig(x0, y0, x1, y1, depth, amp) {   // 中點位移產生鋸齒狀閃電
        let pts = [[x0, y0], [x1, y1]];
        for (let d = 0; d < depth; d++) {
            const n = [];
            for (let i = 0; i < pts.length - 1; i++) {
                const [ax, ay] = pts[i], [bx, by] = pts[i + 1], len = Math.hypot(bx - ax, by - ay);
                const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1), o = (rnd() - 0.5) * len * amp;
                n.push(pts[i], [(ax + bx) / 2 + nx * o, (ay + by) / 2 + ny * o]);
            }
            n.push(pts[pts.length - 1]); pts = n;
        }
        return pts;
    }
    // 字先化成一道閃電，接著一道道加到六道，都在字的周圍
    const B_ADD = 5600, B_STEP = 200;
    function makeBolts() {
        seed = 13; bolts = [];
        const m = Math.max(12, box.h * 0.25), x0 = box.x - m, x1 = box.x + box.w + m;
        bolts.push({ pts: zig(x0, E.y, x1, E.y, 6, 0.05), st: FADE + HOLD, grow: SAND * 0.62, gold: false, ph: 1, first: true });
        // 其餘五道從不同方向斜劈過字，彼此交錯
        const ry = box.h * 1.3;
        [[0.5, 0.3, 1], [-0.65, 0.7, -1], [1.2, 0.55, 1], [-1.1, 0.2, -1], [0.18, 0.5, -1]].forEach(([ang, at, dir], i) => {
            const cx = box.x + box.w * at, cy = E.y + (rnd() - 0.5) * box.h * 0.3;
            const rx = Math.max(cx - x0, x1 - cx);
            const L = Math.min(rx / Math.max(0.05, Math.abs(Math.cos(ang))), ry / Math.max(0.05, Math.abs(Math.sin(ang))));
            const dx = Math.cos(ang) * L * dir, dy = Math.sin(ang) * L * dir;
            const main = zig(cx - dx, cy - dy, cx + dx, cy + dy, 6, 0.14);
            bolts.push({ pts: main, br: branch(main), st: B_ADD + i * B_STEP, grow: 160, gold: i % 2 === 1, ph: rnd() * 9 });
        });
    }
    function branch(main) {
        const k = 3 + Math.floor(rnd() * (main.length - 8)), [x, y] = main[k];
        const a = Math.atan2(main[k + 1][1] - y, main[k + 1][0] - x) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len = box.h * (0.3 + rnd() * 0.4);
        return { k: k / (main.length - 1), pts: zig(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 3, 0.5) };
    }
    function strokeBolt(pts, upto, t, ph, conv, gold, a) {
        const n = Math.max(1, Math.floor(upto * (pts.length - 1)));
        const fr = Math.floor(t / 55);
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
            let [x, y] = pts[i];
            const j = Math.sin(i * 12.99 + fr * 78.23 + ph) * 3;   // 每 55ms 抖一下，像在放電
            x += j; y -= j;
            if (conv > 0) { x = lerp(x, E.x, conv); y = lerp(y, E.y, conv); }
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.globalAlpha = a * 0.22; ctx.lineWidth = 6; ctx.strokeStyle = gold ? "#F5DEB3" : "#8fb8ff"; ctx.stroke();
        ctx.globalAlpha = a; ctx.lineWidth = 1.3; ctx.strokeStyle = gold ? "#fff4dc" : "#eef5ff"; ctx.stroke();
    }
    const lerp = (a, b, k) => a + (b - a) * k;
    const sm = k => k * k * (3 - 2 * k);
    function drawBolts(t) {
        const conv = sm(Math.max(0, Math.min(1, (t - B_CONV) / (B_EM - B_CONV))));
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        if (t < B_EM) for (const b of bolts) {
            if (t < b.st) continue;
            const head = Math.min(1, (t - b.st) / b.grow);
            const a = (0.55 + 0.45 * Math.sin(t * 0.045 + b.ph * 7)) * (1 - conv * 0.3);
            strokeBolt(b.pts, head, t, b.ph, conv, b.gold, a);
            if (b.br && head > b.br.k) strokeBolt(b.br.pts, Math.min(1, (head - b.br.k) * 3), t, b.ph + 3, conv, b.gold, a * 0.7);
        }
        // 收束後在標語中央爆閃
        if (t > B_EM - 250 && t < B_END) {
            const f = Math.max(0, (t - B_EM) / (B_END - B_EM)), pre = Math.min(1, (t - B_EM + 250) / 250);
            const r = lerp(20, Math.min(box.w * 0.6, H - E.y - 10), Math.pow(f, 0.6));
            const g = ctx.createRadialGradient(E.x, E.y, 0, E.x, E.y, r);
            g.addColorStop(0, "rgba(255,255,255," + 0.95 * pre * (1 - f) + ")");
            g.addColorStop(0.25, "rgba(200,225,255," + 0.45 * (1 - f) + ")");
            g.addColorStop(1, "rgba(200,225,255,0)");
            ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(E.x - r, E.y - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
    }

    function layout() {
        // 標語用像素字，字級取 12 的倍數；像素主題畫半解析度，剛好對齊字的格子
        dpr = ZZ_PIX ? 0.5 : Math.min(2, window.devicePixelRatio || 1);
        W = hero.clientWidth; H = hero.clientHeight;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        cv.style.width = W + "px"; cv.style.height = H + "px";
        const hr = hero.getBoundingClientRect(), sr = space.getBoundingClientRect();
        const cy = sr.top - hr.top + sr.height / 2;
        let fs = W < 700 ? 24 : 48;   // 作者 2026-12-24 要求標語小一點，下面的工具往上靠
        const off = document.createElement("canvas"), o = off.getContext("2d");
        const font = s => (ZZ_PXS ? "" : "900 ") + s + (ZZ_PXS ? 'px "ZZ Pixel", ' : "px ") + '"Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif';
        o.font = font(fs);
        const maxW = W * 0.92;
        if (o.measureText(TEXT).width > maxW) { fs *= maxW / o.measureText(TEXT).width; o.font = font(fs); }   // 字太多就縮到放得下
        const tw = o.measureText(TEXT).width;
        const ev = v => Math.round(v / 2) * 2;   // 對齊偶數，像素邊緣才不會糊
        box = { x: ev((W - tw) / 2), y: ev(cy - fs * 0.65), w: tw, h: ev(fs * 1.3), fs };
        // 畫出文字，再取樣成沙粒
        off.width = Math.ceil(tw * dpr) + 4; off.height = Math.ceil(box.h * dpr) + 4;
        o.scale(dpr, dpr); o.font = font(fs); o.textBaseline = "alphabetic"; o.fillStyle = "#F5DEB3";
        o.fillText(TEXT, 2, ev(fs * 1.02));
        textCanvas = off;
        // 標語只在上方，畫布不用跟整個區塊一樣高
        H = Math.min(H, Math.ceil(box.y + box.h + 220));
        E = { x: box.x + tw / 2, y: box.y + box.h / 2 };
        cv.height = Math.round(H * dpr); cv.style.height = H + "px";
        const data = o.getImageData(0, 0, off.width, off.height).data;
        const step = Math.max(2, Math.round(2 * dpr));
        parts = [];
        for (let y = 0; y < off.height; y += step) for (let x = 0; x < off.width; x += step) {
            const a = data[(y * off.width + x) * 4 + 3];
            if (a < 90) continue;
            const px = box.x - 2 + x / dpr, py = box.y - 2 + y / dpr; // 跟 drawImage 的位置對齊
            parts.push({
                x0: px, y0: py,
                // 由左往右剝落，帶一點隨機
                delay: (x / off.width) * 0.62 + Math.random() * 0.25,
                vx: 40 + Math.random() * 120, vy: -(15 + Math.random() * 70),
                g: 20 + Math.random() * 40, sz: (step / dpr) * (0.7 + Math.random() * 0.6),
                a: a / 255, sw: Math.random() * Math.PI * 2, full: step / dpr + 0.6
            });
        }
        if (TN) makeBolts();
    }
    // 霆霓一瞬：字由左往右剝成電光粒子，前緣是一道直立的閃電
    function frameTN(t) {
        if (t >= B_END && !reduce) { if (!cleared) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); cleared = true; } return; }
        cleared = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (!textCanvas) return;
        const tw = textCanvas.width / dpr, th = textCanvas.height / dpr;
        if (t < FADE + HOLD || reduce) {
            const k = reduce ? 0.55 : Math.min(1, t / FADE);
            ctx.globalAlpha = 0.55 * sm(k);
            ctx.drawImage(textCanvas, box.x - 2, box.y - 2, tw, th);
            ctx.globalAlpha = 1;
            return;
        }
        const p = Math.min(1, (t - FADE - HOLD) / SAND);
        const front = box.x - 2 + Math.min(1, p / 0.62) * tw;
        if (p < 0.62) {
            ctx.save(); ctx.beginPath(); ctx.rect(front, 0, W, H); ctx.clip();
            ctx.globalAlpha = 0.55; ctx.drawImage(textCanvas, box.x - 2, box.y - 2, tw, th);
            ctx.restore();
            const edge = zig(front, box.y - box.h * 0.15, front + 6, box.y + box.h * 1.1, 4, 0.6);
            ctx.lineCap = "round"; ctx.lineJoin = "round";
            ctx.beginPath(); edge.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
            ctx.globalAlpha = 0.3; ctx.lineWidth = 8; ctx.strokeStyle = "#8fb8ff"; ctx.stroke();
            ctx.globalAlpha = 0.95; ctx.lineWidth = 1.6; ctx.strokeStyle = "#ffffff"; ctx.stroke();
        }
        ctx.fillStyle = "#dce9ff";
        for (const q of parts) {   // 字的碎片被吸進中間那道閃電
            const local = (p - q.delay) / 0.18;
            if (local <= 0 || local >= 1) continue;
            const e = sm(local);
            ctx.globalAlpha = 0.8 * q.a * (1 - local);
            ctx.fillRect(q.x0 + e * 14, lerp(q.y0, E.y, e) + Math.sin(q.sw + local * 9) * 2, q.sz * 1.3, q.sz * 0.7);
        }
        ctx.globalAlpha = 1;
        drawBolts(t);
    }
    function frame(now) {
        const t = (now - t0 - zzPaused) % CYCLE;
        if (TN) { frameTN(t); if (!reduce) loop(frame); return; }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (textCanvas) {
            if (t < FADE + HOLD || reduce) {
                const k = reduce ? 0.55 : Math.min(1, t / FADE);
                ctx.globalAlpha = 0.55 * (k * k * (3 - 2 * k)); // 平滑浮現
                ctx.drawImage(textCanvas, box.x - 2, box.y - 2, textCanvas.width / dpr, textCanvas.height / dpr);
                ctx.globalAlpha = 1;
            } else if (t < FADE + HOLD + SAND) {
                const p = (t - FADE - HOLD) / SAND; // 0 → 1
                // 還沒開始剝落的右半段直接畫原本的文字，避免換成方塊時跳一下
                const front = box.x - 2 + Math.min(1, p / 0.62) * textCanvas.width / dpr;
                ctx.save();
                ctx.beginPath(); ctx.rect(front, 0, W, H); ctx.clip();
                ctx.globalAlpha = 0.55;
                ctx.drawImage(textCanvas, box.x - 2, box.y - 2, textCanvas.width / dpr, textCanvas.height / dpr);
                ctx.restore();
                ctx.fillStyle = "#F5DEB3";
                for (const q of parts) {
                    const local = (p - q.delay) / 0.5; // 每顆沙粒飄散 0.5 個週期
                    if (local <= 0) { if (q.x0 < front) { ctx.globalAlpha = 0.55 * q.a; ctx.fillRect(q.x0, q.y0, q.full, q.full); } continue; }
                    if (local >= 1) continue;
                    const s = local * SAND / 1000 * 0.5;
                    const x = q.x0 + q.vx * s + Math.sin(q.sw + s * 6) * 6;
                    const y = q.y0 + q.vy * s + q.g * s * s;
                    ctx.globalAlpha = 0.55 * q.a * (1 - local) * (1 - local * 0.3);
                    const z = q.sz * (1 - local * 0.5);
                    ctx.fillRect(x, y, z, z);
                }
                ctx.globalAlpha = 1;
            }
        }
        if (!reduce) loop(frame);   // 靜態模式只畫一次
    }
    const loop = pauseOffscreen(cv);
    let rt = 0;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { layout(); if (reduce) requestAnimationFrame(frame); }, 150); });
    // 標語用像素字，等字型下載好再開始；最多等 3 秒，晚到就重排一次
    // 字型的 CSS 由 theme.js 晚一點才掛上，還沒掛上時 load 會回空的，所以隔一下再試
    const px = ZZ_PXS && document.fonts && document.fonts.load ? (async () => {
        for (let i = 0; i < 40; i++) {
            const f = await document.fonts.load('48px "ZZ Pixel"', TEXT).catch(() => []);
            if (f.length) return;
            await new Promise(ok => setTimeout(ok, 250));
        }
    })() : Promise.resolve();
    // 換文字：等字型下載好（最多 3 秒）再重畫，標語和死神動畫一起從頭播，才對得起來
    async function retext() {
        readText();
        if (ZZ_PXS && document.fonts && document.fonts.load) await Promise.race([document.fonts.load('48px "ZZ Pixel"', TEXT).catch(() => { }), new Promise(ok => setTimeout(ok, 3000))]);
        layout();
        window.dispatchEvent(new Event("zzreplay"));
        if (reduce) requestAnimationFrame(frame);
    }
    window.addEventListener("zzreplay", () => { t0 = performance.now() - zzPaused; });
    window.addEventListener("storage", e => { if (e.key === "zzSlogan") retext(); });
    // 手機長按、電腦右鍵：先問要不要編輯，再打字
    let press = 0, sx = 0, sy = 0;
    const stop = () => clearTimeout(press);
    space.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") return; sx = e.clientX; sy = e.clientY; stop(); press = setTimeout(ask, 550); });
    space.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) stop(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(n => space.addEventListener(n, stop));
    space.addEventListener("contextmenu", e => { e.preventDefault(); stop(); ask(); });
    const mask = document.getElementById("slgMask"), inp = document.getElementById("slgText"), step1 = document.getElementById("slgAsk"), step2 = document.getElementById("slgEdit");
    document.body.appendChild(mask);   // 搬到最外層，才不會被導覽列蓋住
    let downOut = false;
    function ask() { if (!mask.hidden) return; step1.hidden = false; step2.hidden = true; mask.hidden = false; downOut = false; }
    const close = () => { mask.hidden = true; };
    const save = v => {
        v = v.trim();
        if (!v || v === SLOGAN) { try { localStorage.removeItem("zzSlogan"); } catch (e) { } }
        else if (!zzStore("zzSlogan", v)) return;
        close(); retext();
    };
    document.getElementById("slgYes").addEventListener("click", () => { step1.hidden = true; step2.hidden = false; inp.value = TEXT; inp.focus(); inp.select(); });
    document.getElementById("slgSave").addEventListener("click", () => save(inp.value));
    document.getElementById("slgDef").addEventListener("click", () => save(""));
    mask.querySelectorAll(".slg-no").forEach(b => b.addEventListener("click", close));
    // 長按後放開手指也會點到背景，所以要在背景上按下又放開才關
    mask.addEventListener("pointerdown", e => { downOut = e.target === mask; });
    mask.addEventListener("click", e => { if (e.target === mask && downOut) close(); });
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) save(inp.value); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !mask.hidden) close(); });
    let begun = false;
    const begin = () => { layout(); if (!begun) { begun = true; requestAnimationFrame(frame); } else if (reduce) requestAnimationFrame(frame); };
    Promise.race([px, new Promise(ok => setTimeout(ok, 3000))]).then(() => { begin(); px.then(() => { if (box) layout(); }); });
})();
