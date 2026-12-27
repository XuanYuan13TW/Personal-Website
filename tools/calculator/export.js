// 存成圖片、把文字存到剪貼簿。圖片只畫計算機這一塊，不含網頁上方連結和頁尾。
// 做法：把計算機的畫面連同樣式和字體放進 SVG，再畫到 canvas。顏色、風格跟螢幕上一樣。
(function () {
    "use strict";
    const NS = "http://www.w3.org/1999/xhtml", main = document.getElementById("calc");

    function download(blob, name) {   // 手機 App 由 js/app-bridge.js 接手存檔
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    }
    const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

    // 目前生效的樣式。字體檔另外處理，讀不到的外站樣式略過
    function sheets() {
        const css = [], fonts = [];
        for (const sh of document.styleSheets) {
            let rules; try { rules = sh.cssRules; } catch (e) { continue; }
            if (sh.disabled || !rules) continue;
            for (const r of rules) {
                if (r.type === CSSRule.FONT_FACE_RULE) fonts.push({ css: r.cssText, src: r.style.getPropertyValue("src"), range: r.style.getPropertyValue("unicode-range"), base: sh.href || location.href });
                else css.push(r.cssText);
            }
        }
        return { css: css.join("\n"), fonts };
    }
    // 字體切成很多段，只放畫面上有用到的字
    function inRange(range, codes) {
        if (!range) return true;
        return range.split(",").some(p => {
            const [a, b] = p.trim().replace(/^U\+/i, "").split("-"), lo = parseInt(a.replace(/\?/g, "0"), 16), hi = parseInt(b || a.replace(/\?/g, "F"), 16);
            return codes.some(c => c >= lo && c <= hi);
        });
    }
    const got = {};
    async function embed(fonts, text) {
        const codes = [...new Set(text)].map(c => c.codePointAt(0));
        const list = await Promise.all(fonts.filter(f => inRange(f.range, codes)).map(async f => {
            const m = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(f.src); if (!m) return "";
            const u = new URL(m[1], f.base).href;
            try { got[u] = got[u] || await fetch(u).then(r => r.blob()).then(dataUrl); } catch (e) { return ""; }
            return f.css.replace(m[0], 'url("' + got[u] + '")');
        }));
        return list.join("\n");
    }

    // 複製畫面，把複製時不會跟著走的狀態（輸入的字、選項、畫布、捲動位置）補上
    function copy(skip) {
        const c = main.cloneNode(true), A = [...main.querySelectorAll("*")], B = [...c.querySelectorAll("*")], drop = [];
        A.forEach((a, i) => {
            const b = B[i];
            if (a.tagName === "OPTION") { if (a.selected) b.setAttribute("selected", ""); else drop.push(b); return; }
            if (!a.getClientRects().length || a.matches(skip)) { drop.push(b); return; }
            if (a.tagName === "INPUT") { if (/^(radio|checkbox)$/.test(a.type)) b.toggleAttribute("checked", a.checked); else b.setAttribute("value", a.value); }
            if (a.tagName === "CANVAS") {
                const p = document.createElement("img"), r = a.getBoundingClientRect();
                p.src = a.toDataURL(); p.style.cssText = "display:block;width:" + r.width + "px;height:" + r.height + "px"; b.replaceWith(p);
            }
            if (a.matches(".g-plot, .c-modes, .c-side, .g-side, .line")) {   // 會捲動或跟視窗高度有關的區塊，固定成現在的大小
                b.style.height = a.getBoundingClientRect().height + "px"; b.style.maxHeight = "none"; b.style.boxSizing = "border-box";
                if (a.scrollHeight > a.clientHeight + 1) { b.style.overflow = "hidden"; [...b.children].forEach(k => { k.style.position = "relative"; k.style.top = -a.scrollTop + "px"; }); }
            }
        });
        c.querySelectorAll(".hit").forEach(b => b.classList.remove("hit"));
        drop.forEach(b => b.remove());
        c.classList.remove("menu", "side");
        return c;
    }

    async function picture() {
        const skip = ".c-save, .c-credit";
        main.classList.add("shot");   // 量大小時先收起存檔按鈕和頁尾
        let w, h, c;
        try { const r = main.getBoundingClientRect(); w = Math.ceil(r.width); h = Math.ceil(r.height); c = copy(skip); } finally { main.classList.remove("shot"); }
        c.style.cssText += ";margin:0;width:" + w + "px;max-width:none;box-sizing:border-box;box-shadow:none;animation:none;transform:none";
        const { css, fonts } = sheets(), root = document.documentElement, W = Math.max(innerWidth, w);
        const face = await embed(fonts, "0123456789" + c.textContent + [...c.querySelectorAll("input")].map(i => i.getAttribute("value") || "").join(""));
        const body = document.createElementNS(NS, "body"), html = document.createElementNS(NS, "html"), style = document.createElementNS(NS, "style");
        for (const a of root.attributes) html.setAttribute(a.name, a.value);
        for (const a of document.body.attributes) body.setAttribute(a.name, a.value);
        body.style.cssText += ";margin:0;padding:0;min-height:0;width:" + W + "px";
        style.textContent = face + "\n" + css + "\n*,*::before,*::after{transition:none!important;animation:none!important}";
        body.append(style, c); html.appendChild(body);
        const attr = [...root.attributes].filter(a => a.name !== "xmlns").map(a => a.name + '="' + a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") + '"').join(" ");
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" ' + attr + ' width="' + W + '" height="' + h + '"><foreignObject x="0" y="0" width="' + W + '" height="' + h + '">' + new XMLSerializer().serializeToString(html).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "") + "</foreignObject></svg>";
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        await img.decode();
        const cv = document.createElement("canvas"), g = cv.getContext("2d"), k = Math.max(2, Math.min(3, devicePixelRatio || 1));
        cv.width = w * k; cv.height = h * k;
        g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, cv.width, cv.height);
        g.scale(k, k); g.drawImage(img, 0, 0, W, h);
        return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error("empty")), "image/png"));
    }

    // 瀏覽器擋住剪貼簿時，改用選取文字再複製
    function copyText(s) {
        const old = () => {
            const t = document.createElement("textarea"), back = document.activeElement;
            t.value = s; t.style.cssText = "position:fixed;top:0;left:0;opacity:0";
            document.body.appendChild(t); t.select();
            const done = document.execCommand("copy");
            t.remove(); if (back && back.focus) back.focus({ preventScroll: true });
            if (!done) throw new Error("copy");
        };
        return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(s).catch(old) : new Promise(ok => ok(old()));
    }

    window.ZZCalcExport = { picture, download, copyText };
})();
