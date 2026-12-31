// 文件轉換：Word、Excel、PDF、圖片互轉
// 電腦版有 Office 時先請 Word、Excel 轉成 PDF（zzOfficePdf），外觀跟原檔一樣，沒有就用內建排版
window.ZZDocs = (function () {
  const BASE = new URL("vendor/", document.currentScript.src).href, OF = BASE + "office/", PDF = BASE + "pdf/";
  const LIB = { pdf: PDF + "pdf.min.js", jspdf: OF + "jspdf.umd.min.js", jszip: OF + "jszip.min.js", mammoth: OF + "mammoth.browser.min.js", xlsx: OF + "xlsx.full.min.js", docx: OF + "docx-preview.min.js", h2c: OF + "html2canvas.min.js" };
  const loaded = {};
  function load(k) {
    return loaded[k] ??= new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = LIB[k]; s.onload = ok;
      s.onerror = () => { delete loaded[k]; s.remove(); no(new Error("元件載入失敗，請確認網路")); };
      document.head.append(s);
    });
  }
  const stem = n => n.replace(/\.[^.]+$/, "");
  const esc = t => String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const kind = f => /\.docx$/i.test(f.name) ? "docx" : /\.(doc|rtf)$/i.test(f.name) ? "doc" : /\.(xlsx|xlsm|xls|csv)$/i.test(f.name) ? "xlsx" :
    /\.pdf$/i.test(f.name) || f.type === "application/pdf" ? "pdf" : /\.png$/i.test(f.name) || f.type === "image/png" ? "png" :
      /\.jpe?g$/i.test(f.name) || f.type === "image/jpeg" ? "jpg" : /\.(webp|bmp|gif)$/i.test(f.name) || /^image\/(webp|bmp|gif)$/.test(f.type) ? "img" : "";
  const hasOffice = () => typeof window.zzOfficePdf === "function";
  const isImg = k => k === "jpg" || k === "png" || k === "img";

  function canvas(w, h) {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    return [c, x];
  }
  const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("畫面太大，請把清晰度調低")), type, q));

  // ---------- 讀 ----------
  async function openPdf(file) {
    await load("pdf");
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = PDF + "pdf.worker.min.js";
    try {
      return await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, cMapUrl: PDF + "cmaps/", cMapPacked: true, standardFontDataUrl: PDF + "standard_fonts/" }).promise;
    } catch (e) {
      throw new Error(e && e.name === "PasswordException" ? "這份 PDF 有密碼，請先解除密碼" : "這份 PDF 讀不出來，檔案可能壞了");
    }
  }
  async function pdfPages(file, scale, say) {
    const pdf = await openPdf(file), out = [];
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        say(`第 ${p}/${pdf.numPages} 頁`, p / pdf.numPages);
        const page = await pdf.getPage(p), vp = page.getViewport({ scale }), [c, x] = canvas(vp.width, vp.height);
        await page.render({ canvasContext: x, viewport: vp }).promise;
        out.push(c);
      }
    } finally { pdf.destroy(); }
    return out;
  }
  // 依文字位置把 PDF 拆成欄位
  async function pdfRows(file) {
    const pdf = await openPdf(file), sheets = [];
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        const tc = await (await pdf.getPage(p)).getTextContent();
        const its = tc.items.filter(i => i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 10 })).sort((a, b) => b.y - a.y);
        const lines = [];
        for (const it of its) { const L = lines.at(-1); if (L && Math.abs(L.y - it.y) <= 3) L.items.push(it); else lines.push({ y: it.y, items: [it] }); }
        const rows = lines.map(L => {
          const cells = []; let prev = null;
          for (const it of L.items.sort((a, b) => a.x - b.x)) {
            if (prev && it.x - (prev.x + prev.w) < Math.max(6, it.h * .9)) cells[cells.length - 1] += (/[\u4e00-\u9fff]$/.test(cells.at(-1)) ? "" : " ") + it.s;
            else cells.push(it.s);
            prev = it;
          }
          // 0 開頭的（電話、編號）留著當文字，不然前面的 0 會不見
          return cells.map(c => /^-?(0|[1-9]\d{0,2}(,\d{3})+|[1-9]\d*)(\.\d+)?$/.test(c) && c.replace(/\D/g, "").length < 16 ? Number(c.replace(/,/g, "")) : c);
        });
        sheets.push({ name: `第${p}頁`, rows });
      }
    } finally { pdf.destroy(); }
    if (!sheets.some(s => s.rows.length)) throw new Error("這份 PDF 是掃描圖片，裡面沒有文字可以取");
    return sheets;
  }

  // 檔案裡的 HTML 只留排版，不讓裡面的程式執行
  function clean(html) {
    const d = new DOMParser().parseFromString(html, "text/html");
    d.querySelectorAll("script,iframe,object,embed,link,meta,base,form,style").forEach(n => n.remove());
    d.querySelectorAll("*").forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && !/^data:image\//i.test(a.value))) n.removeAttribute(a.name); }));
    return d.body.innerHTML;
  }
  // ---------- 用瀏覽器自己的排版畫成圖（html2canvas 會漏字、圖片會跑位，只當備用） ----------
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function frame(css) {
    const fr = document.createElement("iframe");
    fr.style.cssText = "position:fixed;left:-20000px;top:0;width:1400px;height:2000px;border:0"; fr.setAttribute("aria-hidden", "true"); fr.tabIndex = -1;
    document.body.append(fr);
    const d = fr.contentDocument;
    d.open(); d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff;color:#000}${css || ""}</style></head><body></body></html>`); d.close();
    return [fr, d];
  }
  async function ready(d) {
    await d.fonts?.ready;
    await Promise.all([...d.images].map(i => i.decode().catch(() => { })));
    await wait(100);
  }
  // 整份內容放進一張 SVG，編號才會接續
  async function snap(d) {
    const w = Math.max(1400, d.documentElement.scrollWidth), h = Math.ceil(d.body.getBoundingClientRect().height) + 50, X = new XMLSerializer();
    const css = [...d.querySelectorAll("style")].map(s => X.serializeToString(s)).join("");
    const body = [...d.body.childNodes].filter(n => n.nodeName !== "STYLE").map(n => X.serializeToString(n)).join("");
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="margin:0;color:#000;width:${d.body.clientWidth}px">${css}${body}</div></foreignObject></svg>`.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
    const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    await im.decode();
    const [, x] = canvas(2, 2); x.drawImage(im, 0, 0, 2, 2); x.getImageData(0, 0, 1, 1);   // 不給讀的瀏覽器在這裡就會報錯
    return (el, scale) => {
      const r = el.getBoundingClientRect(), [c, y] = canvas(r.width * scale, r.height * scale);
      y.drawImage(im, r.left, r.top, r.width, r.height, 0, 0, c.width, c.height);
      return c;
    };
  }
  async function painter(d) {
    try { return await snap(d); }
    catch (e) { console.warn(e); await load("h2c"); return (el, scale) => window.html2canvas(el, { scale, backgroundColor: "#ffffff", logging: false }); }
  }
  // 比一頁長就分頁，切在兩行字或兩列表格中間
  function paginate(el, c, scale, H, top, bottom) {
    const h = c.height / scale, W = c.width;
    if (h <= H + 2) { if (h >= H - 2) return [c]; const [p, x] = canvas(W, H * scale); x.drawImage(c, 0, 0); return [p]; }
    if (h <= H * 1.12) {   // 字型不同多出一點點，縮小放回同一頁
      const [p, x] = canvas(W, H * scale), k = p.height / c.height; x.imageSmoothingQuality = "high";
      x.drawImage(c, (W - W * k) / 2, 0, W * k, p.height); return [p];
    }
    const y0 = el.getBoundingClientRect().top, box = [], d = el.ownerDocument;
    el.querySelectorAll("tr,img,svg").forEach(n => { const r = n.getBoundingClientRect(); if (r.height < H * .6) box.push([r.top - y0, r.bottom - y0]); });
    // 上下兩行的框會疊到一點，上下各縮 15%
    const tw = d.createTreeWalker(el, 4), g = d.createRange();
    while (tw.nextNode()) if (tw.currentNode.data.trim()) { g.selectNodeContents(tw.currentNode); for (const r of g.getClientRects()) box.push([r.top - y0 + r.height * .15, r.bottom - y0 - r.height * .15]); }
    const end = Math.max(...box.map(b => b[1]), 0) + 4, out = [];
    for (let y = 0; y < Math.min(end, h);) {
      const pad = y ? top : 0, room = H - pad - bottom; let to = y + room;
      if (to < end) for (let hit = true; hit;) { hit = false; for (const b of box) if (b[0] < to - 1 && b[1] > to + 1) { to = b[0]; hit = true; } }
      if (to < y + room * .3) to = y + room;
      const n = Math.min(to, h) - y, [p, x] = canvas(W, H * scale);
      x.drawImage(c, 0, y * scale, W, n * scale, 0, pad * scale, W, n * scale);
      out.push(p); y = to;
    }
    return out;
  }
  async function htmlPages(html, scale, wide) {
    const W = wide ? 1123 : 794, H = wide ? 794 : 1123, px = wide ? 48 : 76, py = wide ? 48 : 72;
    const [fr, d] = frame("table{border-collapse:collapse;margin:8px 0;max-width:100%;width:auto}td,th{border:1px solid #444;padding:3px 6px;vertical-align:top;color:#000;font-weight:inherit}img{max-width:100%;height:auto}p{margin:0 0 8px}h1{font-size:24px}h2{font-size:18px;margin:16px 0 6px}h3{font-size:17px}");
    try {
      const page = d.createElement("div");
      page.style.cssText = `width:${W}px;padding:${py}px ${px}px;background:#fff;color:#000;font:${wide ? 13 : 15}px/1.6 "Microsoft JhengHei","Noto Sans TC",sans-serif;box-sizing:border-box`;
      page.innerHTML = clean(html); d.body.append(page);
      await ready(d);
      // 表格比紙寬就照表格的寬度算，不要切掉
      const w = Math.max(W, page.scrollWidth + px); if (w > W) { page.style.width = w + "px"; fr.style.width = Math.max(1400, w + 100) + "px"; }
      const s = Math.min(scale, 16000 / w, 32000 / page.offsetHeight);   // 瀏覽器的畫布有上限
      return paginate(page, await (await painter(d))(page, s), s, H * w / W, py, py);
    } finally { fr.remove(); }
  }
  async function docxHtml(file) {
    await load("mammoth");
    const m = window.mammoth;
    const r = await m.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: m.images.imgElement(img => img.read("base64").then(b => ({ src: `data:${img.contentType};base64,${b}` }))) });
    return r.value;
  }
  // Word 的浮動圖片：先記下位置和文繞圖，用很大的位移當編號，排好版再照編號放
  const MARK = 100000, num = v => parseFloat(v) || 0;
  const toPt = v => { const n = num(v); return /in$/.test(v) ? n * 72 : /cm$/.test(v) ? n * 28.3465 : /mm$/.test(v) ? n * 2.83465 : /px$/.test(v) ? n * .75 : n; };
  async function markFloats(buf) {
    const zip = await window.JSZip.loadAsync(buf), specs = [];
    const pages = +(/<Pages>(\d+)/.exec(await zip.file("docProps/app.xml")?.async("string") || "") || [])[1] || 0;
    let changed = false;
    for (const name of Object.keys(zip.files).filter(n => /^word\/(document|styles|header\d*|footer\d*)\.xml$/.test(n))) {
      const x = new DOMParser().parseFromString(await zip.file(name).async("string"), "application/xml"), was = specs.length; let turned = false;
      if (x.getElementsByTagName("parsererror").length) continue;
      const kid = (n, t) => [...n.children].find(c => c.localName === t);
      for (const q of x.getElementsByTagNameNS("*", "p")) {   // 段落最後多按的 Tab 看不見，留著卻會把字擠到下一行。有底線的是填空線，要留
        const last = [...q.getElementsByTagNameNS("*", "r")].flatMap(r => [...r.children].filter(n => n.localName !== "rPr")).pop();
        if (last && last.localName === "tab" && !last.parentNode.getElementsByTagNameNS("*", "u").length) { last.remove(); turned = true; }
      }
      for (const f of x.getElementsByTagNameNS("*", "rFonts")) for (const t of f.attributes) {   // 名稱帶括號的字型（像 華康中圓體(P)）要加引號，瀏覽器才認得
        if (/^(ascii|eastAsia|hAnsi)$/.test(t.localName) && /[^\w\s\-\u0080-\uffff]/.test(t.value) && !/['"]/.test(t.value)) { t.value = t.value.split(";").map(n => `'${n.trim()}'`).join(", "); turned = true; }
      }
      for (const b of x.getElementsByTagNameNS("*", "bidi")) {   // 由右到左的段落，Word 的「靠右」畫出來是靠左
        if ([...b.attributes].some(t => t.localName === "val" && /^(0|false|off)$/.test(t.value))) continue;
        const jc = kid(b.parentNode, "jc"), k = jc && [...jc.attributes].find(t => t.localName === "val");
        if (k && /^(right|left)$/.test(k.value)) { k.value = k.value === "right" ? "left" : "right"; turned = true; }
      }
      for (const a of [...x.getElementsByTagNameNS("*", "anchor")]) {
        const wrap = [...a.children].find(c => /^wrap/.test(c.localName)), H = kid(a, "positionH"), V = kid(a, "positionV"), ext = kid(a, "extent");
        if (!wrap || !H || !V || !ext || !a.getElementsByTagNameNS("*", "pic").length) continue;
        const pos = n => ({ rel: n.getAttribute("relativeFrom") || "", at: kid(n, "align")?.textContent.trim() || "", off: num(kid(n, "posOffset")?.textContent) / 12700 });
        const id = MARK + specs.length * 10;
        specs.push({ wrap: wrap.localName, h: pos(H), v: pos(V), behind: a.getAttribute("behindDoc") === "1", w: ext.getAttribute("cx") / 12700, t: ext.getAttribute("cy") / 12700 });
        for (const n of [H, V]) {
          const o = x.createElementNS(n.namespaceURI, n.prefix ? n.prefix + ":posOffset" : "posOffset"); o.textContent = String(n === H ? id * 12700 : 0);
          n.replaceChildren(o);
        }
        a.setAttribute("simplePos", "0");
        wrap.replaceWith(x.createElementNS(wrap.namespaceURI, wrap.prefix ? wrap.prefix + ":wrapNone" : "wrapNone"));
      }
      for (const s of [...x.getElementsByTagNameNS("urn:schemas-microsoft-com:vml", "*")]) {   // 舊版 Word 的圖
        const st = Object.fromEntries((s.getAttribute("style") || "").split(";").map(p => p.split(":").map(t => t.trim())).filter(p => p.length === 2));
        if (st.position !== "absolute" || !kid(s, "imagedata")) continue;
        const type = kid(s, "wrap")?.getAttribute("type") || "none", rel = k => (st[k] || "").replace("-area", "").replace("text", "paragraph");
        const id = MARK + specs.length * 10, at = k => /^absolute$/.test(st[k] || "") ? "" : st[k] || "";
        specs.push({ wrap: { square: "wrapSquare", tight: "wrapTight", through: "wrapThrough", topAndBottom: "wrapTopAndBottom" }[type] || "wrapNone",
          h: { rel: rel("mso-position-horizontal-relative") || "column", at: at("mso-position-horizontal"), off: toPt(st["margin-left"]) + toPt(st.left) },
          v: { rel: rel("mso-position-vertical-relative") || "paragraph", at: at("mso-position-vertical"), off: toPt(st["margin-top"]) + toPt(st.top) },
          behind: num(st["z-index"]) < 0, w: toPt(st.width), t: toPt(st.height) });
        s.setAttribute("style", `position:absolute;left:${id}pt;width:${toPt(st.width)}pt;height:${toPt(st.height)}pt`);
      }
      if (specs.length > was || turned) changed = true, zip.file(name, new XMLSerializer().serializeToString(x));
    }
    return [changed ? await zip.generateAsync({ type: "arraybuffer", compression: "STORE" }) : buf, specs, pages];
  }
  function placeFloats(d, specs) {
    const PT = 96 / 72, all = [...d.querySelectorAll("[style*='left']")].filter(n => parseFloat(n.style.left) >= MARK - 1).map(el => ({ el, s: specs[Math.round((parseFloat(el.style.left) - MARK) / 10)] })).filter(o => o.s);
    for (const { el } of all) el.style.display = "none";
    for (const { el, s } of all) {
      const sec = el.closest("section.docx"), p = el.closest("p"); if (!sec || !p) { el.style.cssText = ""; continue; }
      const cs = d.defaultView.getComputedStyle(sec), R = sec.getBoundingClientRect(), box = p.parentElement.closest("td,th"), B = (box || p.parentElement).getBoundingClientRect(), P = p.getBoundingClientRect();
      const pageH = (parseFloat(sec.style.minHeight) || 842) * PT, w = s.w * PT, h = s.t * PT, m = { l: num(cs.paddingLeft), r: num(cs.paddingRight), t: num(cs.paddingTop), b: num(cs.paddingBottom) };
      const X = s.h.rel === "page" ? [0, R.width] : /margin/i.test(s.h.rel) ? [m.l, R.width - m.r] : [B.left - R.left, B.right - R.left];   // 橫向的起點和終點
      const Y = s.v.rel === "page" ? [0, pageH] : /margin/i.test(s.v.rel) ? [m.t, pageH - m.b] : [P.top - R.top, P.top - R.top];
      const put = (a, o, n) => o.at === "center" ? (a[0] + a[1] - n) / 2 : /right|bottom|outside/.test(o.at) ? a[1] - n : /left|top|inside/.test(o.at) ? a[0] : a[0] + o.off * PT;
      const x = put(X, s.h, w), y = put(Y, s.v, h), size = `width:${w}px;height:${h}px;`;
      if (s.wrap === "wrapNone" || s.behind) {
        // 表格的格子裡用格子當起點，其他用整頁當起點
        el.style.cssText = `${size}display:block;position:absolute;left:${x}px;top:${y}px;z-index:${s.behind ? -1 : 2}`;
        continue;
      }
      let host = p;   // 圖片的位置在前面幾段，就搬到那一段，文字才會繞開
      while (host.previousElementSibling?.nodeName === "P" && host.getBoundingClientRect().top - R.top > y + 2) host = host.previousElementSibling;
      const L = B.left - R.left, dy = Math.max(0, y - (host.getBoundingClientRect().top - R.top)), g = 9 * PT;
      if (s.wrap === "wrapTopAndBottom") el.style.cssText = `${size}display:block;position:static;clear:both;margin:${dy}px 0 0 ${x - L}px`;
      else if (x + w / 2 > L + B.width / 2) el.style.cssText = `${size}display:block;position:static;float:right;margin:${dy}px ${L + B.width - x - w}px 0 ${g}px`;
      else el.style.cssText = `${size}display:block;position:static;float:left;margin:${dy}px ${g}px 0 ${x - L}px`;
      host.prepend(el);
    }
  }
  async function docxPages(file, scale) {
    let fr;
    try {
      await load("jszip"); await load("docx");
      let d; [fr, d] = frame();
      let buf = await file.arrayBuffer(), specs = [], want = 0;
      try { [buf, specs, want] = await markFloats(buf); } catch (e) { console.warn(e); }
      await window.docx.renderAsync(buf, d.body, d.body, { inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false, experimental: true, renderHeaders: true, renderFooters: true, useBase64URL: true });
      // 行高：Word 的「單行」和「最小行高」要看字型大小，元件照段落的小字算，大字會疊在一起
      const lh = (st, el) => {
        const v = st.lineHeight, least = /^calc\(100% \+ ([\d.]+)(px|pt)\)/.exec(v);
        if (least) {
          const n = least[1] * (least[2] === "pt" ? 96 / 72 : 1), big = el ? Math.max(0, ...[...el.querySelectorAll("span")].map(x => num(d.defaultView.getComputedStyle(x).fontSize))) : 16;
          st.lineHeight = n > big * 1.2 ? n + "px" : "normal";
        } else if (/^[\d.]+$/.test(v)) st.lineHeight = +v === 1 ? "normal" : String(v * 1.15);
      };
      for (const sh of d.styleSheets) for (const r of sh.cssRules) if (r.style) lh(r.style);
      d.querySelectorAll("p[style*='line-height']").forEach(p => lh(p.style, p));
      d.querySelectorAll("tr").forEach(t => { t.style.textAlign = ""; });   // 這是整張表置中，不是文字置中
      d.head.insertAdjacentHTML("beforeend", "<style>section.docx>article{display:flow-root}section.docx{text-autospace:normal}</style>");
      d.querySelectorAll("img").forEach(i => {   // 裁切過的圖：放大的中心要跟著裁切位置走，不然會偏掉
        const m = /rect\(([\d.]+)% ([\d.]+)% ([\d.]+)% ([\d.]+)%/.exec(i.style.clipPath); if (!m) return;
        const [t, r, b, l] = [+m[1], 100 - m[2], 100 - m[3], +m[4]];
        i.style.transformOrigin = `${l + r ? l / (l + r) * 100 : 50}% ${t + b ? t / (t + b) * 100 : 50}%`;
      });
      d.querySelectorAll("table[style*='float']").forEach(t => { if (t.style.float === "left" && num(t.style.marginLeft) < 20) t.style.marginLeft = "0"; });   // 這是跟文字的距離，不是往右移
      const secs = [...d.body.querySelectorAll("section.docx")];   // 第一段設了「前面分頁」時，最前面會多一張白紙
      while (secs.length > 1 && !secs[0].querySelector("img,svg,table") && !secs[0].textContent.trim()) secs.shift().remove();
      // 照 Word 記下的欄寬排，不讓瀏覽器自己重新分配
      d.querySelectorAll("table").forEach(t => {
        const cols = [...t.querySelectorAll(":scope>colgroup>col")], c = cols.map(n => num(n.style.width)), was = c.reduce((a, b) => a + b, 0);
        // 儲存格自己寫的寬度跟表格的欄寬不同時，Word 照儲存格的
        const own = [], odd = [];
        for (const r of t.rows) {
          let x = 0;   // 上下合併時，被併掉的格子還在，只是藏起來，所以照順序數就對
          for (const td of r.cells) {
            const w = /pt$/.test(td.style.width) ? num(td.style.width) : 0;
            if (td.colSpan === 1 && w > 0) { own[x] ??= w; if (Math.abs(own[x] - w) > 1) odd[x] = 1; }
            x += td.colSpan;
          }
          if (x !== c.length) odd[0] = 1;
        }
        if (c.length && !odd.some(Boolean) && c.every((v, i) => own[i] > 0)) cols.forEach((n, i) => { c[i] = own[i]; n.style.width = own[i] + "pt"; });
        const sum = c.reduce((a, b) => a + b, 0);
        if (c.length && c.every(v => v > 0) && (!/pt$/.test(t.style.width) || Math.abs(num(t.style.width) - was) < was * .03 || Math.abs(num(t.style.width) - sum) < sum * .03)) { t.style.tableLayout = "fixed"; t.style.width = sum + "pt"; }
      });
      await ready(d);
      d.querySelectorAll("td img,td svg").forEach(i => {   // 圖比格子寬就等比縮小
        const box = i.parentElement, td = i.closest("td"), cs = d.defaultView.getComputedStyle(td), room = td.clientWidth - num(cs.paddingLeft) - num(cs.paddingRight), k = room / (i.offsetWidth || i.getBoundingClientRect().width);
        if (!(k > .2 && k < 1) || Math.max(num(box.style.left), num(i.style.left)) >= MARK - 1) return;
        for (const n of [i, box]) if (n.style.width && n.style.height) { n.style.width = num(n.style.width) * k + "pt"; n.style.height = num(n.style.height) * k + "pt"; }
      });
      if (specs.length) placeFloats(d, specs);
      const parts = [], draw = await painter(d);
      for (const sec of d.body.querySelectorAll("section.docx")) {
        const cs = d.defaultView.getComputedStyle(sec), H = (parseFloat(sec.style.minHeight) || 0) * 96 / 72 || sec.offsetWidth * 1.414;
        const s = Math.min(scale, 32000 / sec.offsetHeight);
        parts.push([sec, await draw(sec, s), s, H, num(cs.paddingTop), num(cs.paddingBottom)]);
      }
      const lay = k => parts.flatMap(([el, c, s, H, t, b]) => paginate(el, c, s, H * k, t, b).map(p => {
        if (k === 1) return p;
        const [q, x] = canvas(c.width, H * s), z = q.height / p.height; x.imageSmoothingQuality = "high";
        x.drawImage(p, (q.width - p.width * z) / 2, 0, p.width * z, q.height); return q;
      }));
      let out = lay(1);
      // 字型不同會比 Word 記下的頁數多，稍微縮小就放得下時，照 Word 的頁數
      if (want && out.length > want) for (const k of [1.04, 1.08, 1.12]) { const t = lay(k); if (t.length <= want) { out = t; break; } }
      if (out.length) return out;
    } catch (e) { console.warn(e); } finally { if (fr) fr.remove(); }
    return htmlPages(await docxHtml(file), scale, false);
  }
  // 元件會把看起來像數字、日期的字都換掉。電話、編號、卡號、「1-2」這種照原本的字留著，不然會變成別的東西
  // raw 是同一張表，但每格都是原本的字
  function keepText(ws, raw) {
    for (const [k, c] of Object.entries(ws)) {
      if (k[0] === "!" || c.t === "s" || !raw[k]) continue;
      const t = String(raw[k].v ?? "").trim(), pct = /^-?\d+(\.\d+)?%$/.exec(t);
      if (pct && c.t === "n") c.z = pct[1] ? "0." + "0".repeat(pct[1].length - 1) + "%" : "0%";
      else if (c.t === "d" ? !/^(\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{4})(\D|$)/.test(t) : c.t !== "n" || /^[-+]?0\d|^\+|^\d+E\d+$/i.test(t) || t.replace(/\D/g, "").length > 15) { ws[k] = { t: "s", v: t }; continue; }
      else if (c.t === "d") c.z = (/^\d{4}-/.test(t) ? "yyyy-mm-dd" : "yyyy/m/d") + (/\d:\d/.test(t) ? " hh:mm" : "");
      else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) c.z = "#,##0" + (t.includes(".") ? "." + "0".repeat(t.split(".")[1].length) : "");
      c.w = t;   // 印成 PDF 時照原本的樣子
    }
    return ws;
  }
  async function readBook(file, styles) {
    await load("xlsx");
    const u8 = new Uint8Array(await file.arrayBuffer());
    if (/\.csv$/i.test(file.name)) {   // CSV 沒有寫編碼：先當 UTF-8，不是就當 Big5（舊版 Excel 存的）
      let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(u8); } catch (e) { t = new TextDecoder("big5").decode(u8); }
      t = t.replace(/^\ufeff/, "");
      const wb = window.XLSX.read(t, { type: "string", cellDates: true }), raw = window.XLSX.read(t, { type: "string", raw: true });
      for (const n of wb.SheetNames) keepText(wb.Sheets[n], raw.Sheets[n]);
      return wb;
    }
    try { return window.XLSX.read(u8, { type: "array", cellDates: true, cellStyles: !!styles }); }
    catch (e) { throw new Error(/password|encrypt/i.test(e.message) ? "這份 Excel 有密碼，請先解除密碼" : "這份 Excel 讀不出來，檔案可能壞了"); }
  }
  // 只留看得到的：拿掉隱藏的列和欄，後面整片空白的也不要，不然會多出很多白紙
  function visible(ws) {
    const X = window.XLSX.utils, cells = [], merges = ws["!merges"] || [];
    let R = -1, C = -1;
    for (const [k, c] of Object.entries(ws)) {
      if (k[0] === "!" || !String(c.w ?? c.v ?? "").trim()) continue;
      const at = X.decode_cell(k); cells.push([at, c]);
      const m = merges.find(m => m.s.r === at.r && m.s.c === at.c), e = m ? m.e : at;
      R = Math.max(R, e.r); C = Math.max(C, e.c);
    }
    if (R < 0) return null;
    // 原本第幾列、第幾欄，拿掉隱藏的以後變成第幾
    const map = (last, info) => { let n = 0; const to = []; for (let i = 0; i <= last + 1; i++) { to[i] = n; if (!info?.[i]?.hidden) n++; } return to; };
    const rs = map(R, ws["!rows"]), cs = map(C, ws["!cols"]), all = { "!merges": [], "!ref": X.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rs[R + 1] - 1), c: Math.max(0, cs[C + 1] - 1) } }) };
    const span = (a, b, to, last) => [to[a], to[Math.min(b, last) + 1] - 1];
    let any = false;
    for (const [at, c] of cells) {
      const m = merges.find(m => m.s.r === at.r && m.s.c === at.c), e = m ? m.e : at, [r1, r2] = span(at.r, e.r, rs, R), [c1, c2] = span(at.c, e.c, cs, C);
      if (r2 < r1 || c2 < c1) continue;   // 整格都藏起來了
      any = true; all[X.encode_cell({ r: r1, c: c1 })] = c;
      if (r2 > r1 || c2 > c1) all["!merges"].push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });
    }
    return any ? all : null;
  }
  async function xlsxPages(file, scale) {
    const wb = await readBook(file, true), X = window.XLSX, out = [], info = wb.Workbook?.Sheets || [];
    const show = wb.SheetNames.filter((n, i) => !info[i]?.Hidden);
    for (const n of show) {   // 每張工作表從新的一頁開始，隱藏的不印
      const ws = visible(wb.Sheets[n]); if (!ws) continue;
      const t = X.utils.sheet_to_html(ws, { header: "", footer: "" }).replace(/^[\s\S]*?<table/i, "<table").replace(/<\/table>[\s\S]*$/i, "</table>");
      out.push(...await htmlPages((show.length > 1 ? `<h2>${esc(n)}</h2>` : "") + t, scale, true));
    }
    return out.length ? out : htmlPages("<p>（空白工作表）</p>", scale, true);
  }
  // 電腦版：請這台電腦的 Word、Excel 轉成 PDF。沒裝 Office 或轉不出來回傳 null
  let officeId = 0; const officeWait = {};
  // 檔案大，電腦版分段傳回來，最後一段 more 是 false。轉不出來傳空字串
  window.onZZOffice = (id, part, more) => {
    const w = officeWait[id]; if (!w) return;
    w.b64 += part; if (more) return;
    delete officeWait[id]; w.done(w.b64);
  };
  async function officePdf(f) {
    if (!hasOffice() || f.size > 60 * 1048576 || /\.csv$/i.test(f.name)) return null;   // CSV 給 Excel 開，中文常變亂碼
    try {
      const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(f); });
      const id = ++officeId, back = new Promise(ok => { officeWait[id] = { b64: "", done: ok }; });
      await window.zzOfficePdf(id, f.name, b64);
      const pdf = await back; if (!pdf) return null;
      const bin = atob(pdf), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new File([u8], stem(f.name) + ".pdf", { type: "application/pdf" });
    } catch (e) { console.warn(e); return null; }
  }
  async function imgPage(f) {
    const u = URL.createObjectURL(f), im = new Image();
    try {
      im.src = u; await im.decode();
      const [c, x] = canvas(im.naturalWidth, im.naturalHeight); x.drawImage(im, 0, 0);
      return [c];
    } catch (e) { throw new Error("這張圖讀不出來"); } finally { URL.revokeObjectURL(u); }
  }
  async function pages(f, scale, say) {
    const k = kind(f);
    if (k === "pdf") return pdfPages(f, scale, say);
    if (isImg(k)) return imgPage(f);
    if (hasOffice()) { say("用 Office 轉換中…"); const pdf = await officePdf(f); if (pdf) return pdfPages(pdf, scale, say); }
    if (k === "doc") throw new Error("舊版 .doc 和 .rtf 要用電腦版，而且電腦有裝 Word。或先用 Word 另存成 .docx");
    say("排版中…");
    return k === "docx" ? docxPages(f, scale / 1.5) : xlsxPages(f, scale / 1.5);
  }

  // ---------- 寫 ----------
  async function toPdf(list) {
    await load("jspdf");
    let doc = null;
    for (const c of list) {
      const o = c.width > c.height ? "l" : "p";
      if (!doc) doc = new window.jspdf.jsPDF({ orientation: o, unit: "mm", format: "a4" }); else doc.addPage("a4", o);
      const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), r = Math.min(W / c.width, H / c.height), w = c.width * r, h = c.height * r;
      doc.addImage(new Uint8Array(await (await toBlob(c, "image/jpeg", .92)).arrayBuffer()), "JPEG", (W - w) / 2, (H - h) / 2, w, h, undefined, "FAST");
    }
    return doc.output("blob");
  }
  async function toDocx(list) {
    await load("jszip");
    const z = new window.JSZip(), rels = [], body = [], X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const sect = land => `<w:sectPr><w:pgSz w:w="${land ? 16838 : 11906}" w:h="${land ? 11906 : 16838}"${land ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], land = c.width > c.height, n = i + 1;
      z.file(`word/media/p${n}.jpeg`, await toBlob(c, "image/jpeg", .92));
      rels.push(`<Relationship Id="rId${n + 9}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p${n}.jpeg"/>`);
      const maxW = (land ? 9900000 : 6780000), maxH = (land ? 6600000 : 9750000), r = Math.min(maxW / c.width, maxH / c.height), cx = Math.round(c.width * r), cy = Math.round(c.height * r);
      // 每頁自己一節：直的橫的各用對的紙張方向，也不會多出空白頁
      body.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/>${i < list.length - 1 ? sect(land) : ""}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Page ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="p${n}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${n + 9}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
    }
    const last = list.at(-1), P = "http://schemas.openxmlformats.org/", R = P + "officeDocument/2006/relationships";
    z.file("[Content_Types].xml", X + `<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
    z.file("_rels/.rels", X + `<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
    z.file("word/_rels/document.xml.rels", X + `<Relationships xmlns="${P}package/2006/relationships">${rels.join("")}</Relationships>`);
    z.file("word/document.xml", X + `<w:document xmlns:w="${P}wordprocessingml/2006/main" xmlns:r="${R}" xmlns:wp="${P}drawingml/2006/wordprocessingDrawing"><w:body>${body.join("")}${sect(last.width > last.height)}</w:body></w:document>`);
    return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }
  async function toXlsx(f) {
    const k = kind(f); let sheets;
    if (isImg(k)) throw new Error("圖片沒有文字，不能轉成 Excel");
    if (k === "doc") throw new Error("舊版 .doc 不能直接轉 Excel，請先用 Word 另存成 .docx");
    if (k === "pdf") sheets = await pdfRows(f);
    if (k === "docx") {
      const d = new DOMParser().parseFromString(await docxHtml(f), "text/html"), tabs = [...d.querySelectorAll("table")];
      await load("xlsx");
      sheets = tabs.length ? tabs.map((t, i) => ({ name: `表格${i + 1}`, ws: keepText(window.XLSX.utils.table_to_sheet(t, { cellDates: true }), window.XLSX.utils.table_to_sheet(t, { raw: true })) })) : [{ name: "內容", rows: [...d.body.children].map(n => [n.textContent.trim()]).filter(r => r[0]) }];
    }
    await load("xlsx");
    const X = window.XLSX;
    let wb;
    if (k === "xlsx") wb = await readBook(f);   // .xls、.csv 換成 .xlsx
    else {
      wb = X.utils.book_new();
      sheets.forEach(s => X.utils.book_append_sheet(wb, s.ws || X.utils.aoa_to_sheet(s.rows.length ? s.rows : [[""]]), s.name));
    }
    return new Blob([X.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  // items 一次轉一個或合併成一份。回傳 [{name, blob}]
  // o：{to, scale, merge}，say(文字, 0到1)，stopped() 為真就停
  async function run(files, o, say, stopped) {
    const to = o.to, name = stem(files[0].name) + (files.length > 1 ? "_合併" : ""), k = kind(files[0]);
    if (files.length === 1) {
      if (to === k && !(to === "xlsx" && !/\.xlsx$/i.test(files[0].name))) throw new Error("原本就是這種格式，不用轉");
      if (to === "xlsx") { say("整理成表格…"); return [{ name: name + ".xlsx", blob: await toXlsx(files[0]) }]; }
      if (to === "pdf" && !isImg(k) && hasOffice()) {
        say("用 Office 轉換中…");
        const pdf = await officePdf(files[0]); if (pdf) return [{ name: name + ".pdf", blob: pdf }];
      }
    }
    const list = [];
    for (const [i, f] of files.entries()) {
      if (stopped()) return [];
      const tag = files.length > 1 ? f.name + "：" : "";
      try { list.push(...await pages(f, o.scale, (t, p) => say(tag + t, files.length > 1 ? (i + (p || 0)) / files.length : p))); }
      catch (e) { throw new Error(tag + e.message); }
    }
    if (stopped()) return [];
    if (to === "pdf") { say("產生 PDF…"); return [{ name: name + ".pdf", blob: await toPdf(list) }]; }
    if (to === "docx") { say("產生 Word…"); return [{ name: name + ".docx", blob: await toDocx(list) }]; }
    const out = [];
    for (const [i, c] of list.entries()) out.push({ name: name + (list.length > 1 ? `_第${i + 1}頁` : "") + "." + to, blob: await toBlob(c, to === "png" ? "image/png" : "image/jpeg", .92) });
    return out;
  }
  return { run, kind, load, hasOffice, stem };
})();
