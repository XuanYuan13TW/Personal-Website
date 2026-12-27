// 都市街景：用固定亂數種子畫兩層大樓與窗戶燈光
(function () {
    const svg = document.getElementById("citySkyline");
    const NS = "http://www.w3.org/2000/svg";
    let seed = 13;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const Q = v => ZZ_PIX ? Math.round(v / 10) * 10 : v;   // 像素風：大樓尺寸對齊 10 的格子
    if (ZZ_PIX) svg.setAttribute("shape-rendering", "crispEdges");
    function layer(color, minH, maxH, minW, maxW, winAlpha) {
        const g = document.createElementNS(NS, "g");
        let x = -20;
        while (x < 1620) {
            x = Q(x);
            const w = Q(minW + rand() * (maxW - minW));
            const h = Q(minH + rand() * (maxH - minH));
            const b = document.createElementNS(NS, "rect");
            b.setAttribute("x", x); b.setAttribute("y", 500 - h);
            b.setAttribute("width", w); b.setAttribute("height", h);
            b.setAttribute("fill", color);
            g.appendChild(b);
            if (rand() < 0.35) {
                const ant = document.createElementNS(NS, "rect");
                ant.setAttribute("x", ZZ_PIX ? x + Q(w / 2) - 5 : x + w / 2 - 1.5); ant.setAttribute("y", 500 - h - (ZZ_PIX ? 30 : 24));
                ant.setAttribute("width", ZZ_PIX ? 10 : 3); ant.setAttribute("height", ZZ_PIX ? 30 : 24); ant.setAttribute("fill", color);
                g.appendChild(ant);
            }
            for (let wy = 500 - h + (ZZ_PIX ? 10 : 12); wy < 490; wy += ZZ_PIX ? 20 : 16) {
                for (let wx = x + (ZZ_PIX ? 10 : 7); wx < x + w - (ZZ_PIX ? 10 : 8); wx += ZZ_PIX ? 20 : 12) {
                    if (rand() < 0.22) {
                        const win = document.createElementNS(NS, "rect");
                        win.setAttribute("x", wx); win.setAttribute("y", wy);
                        win.setAttribute("width", ZZ_PIX ? 10 : 5); win.setAttribute("height", ZZ_PIX ? 10 : 7);
                        win.setAttribute("fill", rand() < 0.75 ? "rgba(245,222,179," + winAlpha + ")" : "rgba(160,200,255," + winAlpha + ")");
                        g.appendChild(win);
                    }
                }
            }
            x += w + rand() * 6;
        }
        svg.appendChild(g);
    }
    layer("#14263b", 160, 380, 50, 120, 0.18);
    layer("#0b1726", 80, 240, 60, 150, 0.32);
})();
