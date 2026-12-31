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
  // 一張長圖切成一頁一頁
  function slice(full, ph) {
    const out = [];
    for (let y = 0; y < full.height; y += ph) {
      const h = Math.min(ph, full.height - y);
      if (y && h < 4) break;   // 四捨五入多出來的幾個像素不算一頁
      const [c, x] = canvas(full.width, ph);
      x.drawImage(full, 0, y, full.width, h, 0, 0, full.width, h);
      out.push(c);
    }
    return out;
  }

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
  async function htmlPages(html, scale, wide) {
    await load("h2c");
    const st = document.getElementById("stage"), page = document.createElement("div"), W = wide ? 1123 : 794, PH = wide ? 794 : 1123;
    page.style.cssText = `width:${W}px;padding:${wide ? 48 : 72}px ${wide ? 48 : 76}px;background:#fff;color:#000;font:${wide ? 13 : 15}px/1.6 "Microsoft JhengHei","Noto Sans TC",sans-serif;box-sizing:border-box`;
    const css = "#stage table{border-collapse:collapse;margin:8px 0;max-width:100%;width:auto}#stage td,#stage th{border:1px solid #444;padding:3px 6px;vertical-align:top;color:#000;font-weight:inherit}#stage img{max-width:100%;height:auto}#stage p{margin:0 0 8px}#stage h1,#stage h2,#stage h3{color:#000;letter-spacing:0}#stage h1{font-size:24px}#stage h2{font-size:18px;margin:16px 0 6px}#stage h3{font-size:17px}";
    page.innerHTML = `<style>${css}</style>` + clean(html);
    st.replaceChildren(page);
    try {
      await document.fonts?.ready;
      // 表格比紙寬就照表格的寬度算，不要切掉
      const w = Math.max(W, page.scrollWidth + (wide ? 48 : 76)); if (w > W) page.style.width = w + "px";
      const s = Math.min(scale, 16000 / w, 32000 / page.offsetHeight);   // 瀏覽器的畫布有上限
      const full = await window.html2canvas(page, { scale: s, backgroundColor: "#ffffff", logging: false, windowWidth: w + 100 });
      return slice(full, Math.round(PH * w / W * s));
    } finally { st.replaceChildren(); }
  }
  async function docxHtml(file) {
    await load("mammoth");
    const m = window.mammoth;
    const r = await m.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: m.images.imgElement(img => img.read("base64").then(b => ({ src: `data:${img.contentType};base64,${b}` }))) });
    return r.value;
  }
  async function docxPages(file, scale) {
    let fr;
    try {
      await load("jszip"); await load("docx"); await load("h2c");
      fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;left:-20000px;top:0;width:1400px;height:2000px;border:0"; fr.setAttribute("aria-hidden", "true"); fr.tabIndex = -1;
      document.body.append(fr);
      const fd = fr.contentDocument;
      fd.open(); fd.write('<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff;color:#000}</style></head><body></body></html>'); fd.close();
      await window.docx.renderAsync(await file.arrayBuffer(), fd.body, fd.body, { inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false, experimental: true, renderHeaders: true, renderFooters: true, useBase64URL: true });
      await fd.fonts?.ready; await new Promise(r => setTimeout(r, 200));
      const out = [];
      for (const sec of fd.body.querySelectorAll("section.docx")) {
        const H = (parseFloat(sec.style.minHeight) || 0) * 96 / 72 || sec.offsetWidth * 1.414;
        const c = await window.html2canvas(sec, { scale, backgroundColor: "#ffffff", logging: false }), ph = Math.round(H * scale);
        if (c.height <= ph * 1.05) out.push(c); else out.push(...slice(c, ph));
      }
      if (out.length) return out;
    } catch (e) { console.warn(e); } finally { if (fr) fr.remove(); }
    return htmlPages(await docxHtml(file), scale, false);
  }
  async function readBook(file) {
    await load("xlsx");
    const u8 = new Uint8Array(await file.arrayBuffer());
    if (/\.csv$/i.test(file.name)) {   // CSV 沒有寫編碼：先當 UTF-8，不是就當 Big5（舊版 Excel 存的）
      let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(u8); } catch (e) { t = new TextDecoder("big5").decode(u8); }
      const wb = window.XLSX.read(t.replace(/^\ufeff/, ""), { type: "string", cellDates: true, cellText: true });
      // 電話、編號、卡號留著當文字，不然前面的 0 或後面幾位會不見
      for (const n of wb.SheetNames) for (const [k, c] of Object.entries(wb.Sheets[n])) if (k[0] !== "!" && c.t === "n" && /^(0\d+|\d{16,})$/.test(c.w || "")) { c.t = "s"; c.v = c.w; }
      return wb;
    }
    try { return window.XLSX.read(u8, { type: "array", cellDates: true }); }
    catch (e) { throw new Error(/password|encrypt/i.test(e.message) ? "這份 Excel 有密碼，請先解除密碼" : "這份 Excel 讀不出來，檔案可能壞了"); }
  }
  async function xlsxPages(file, scale) {
    const wb = await readBook(file), X = window.XLSX, out = [];
    for (const n of wb.SheetNames) {   // 每張工作表從新的一頁開始
      const ws = wb.Sheets[n]; if (!ws["!ref"]) continue;
      const t = X.utils.sheet_to_html(ws, { header: "", footer: "" }).replace(/^[\s\S]*?<table/i, "<table").replace(/<\/table>[\s\S]*$/i, "</table>");
      out.push(...await htmlPages((wb.SheetNames.length > 1 ? `<h2>${esc(n)}</h2>` : "") + t, scale, true));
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
      sheets = tabs.length ? tabs.map((t, i) => ({ name: `表格${i + 1}`, ws: window.XLSX.utils.table_to_sheet(t) })) : [{ name: "內容", rows: [...d.body.children].map(n => [n.textContent.trim()]).filter(r => r[0]) }];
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
