// PDF、圖片壓縮。PDF 只把裡面的圖片縮小重壓，文字和向量圖不動，照樣能選字、搜尋
window.ZZSmall = (function () {
  const BASE = new URL("vendor/", document.currentScript.src).href, loaded = {};
  const add = n => loaded[n] ??= new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = BASE + n; s.onload = ok;
    s.onerror = () => { delete loaded[n]; s.remove(); no(new Error("元件載入失敗，請確認網路")); }; document.head.append(s);
  });
  const load = async () => { await add("pdf-lib.min.js"); return window.PDFLib; };
  const stem = n => n.replace(/\.[^.]+$/, "");
  const STOP = "已停止";
  const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("圖片太大，壓不了")), type, q));
  const pause = () => new Promise(r => setTimeout(r));   // 讓畫面有空更新
  // 大幅縮小時分段減半，比一次縮好看
  function shrink(src, w, h, tw, th, white) {
    let c = src;
    do {
      const last = w / 2 < tw || h / 2 < th, nw = last ? tw : Math.round(w / 2), nh = last ? th : Math.round(h / 2);
      const n = document.createElement("canvas"); n.width = nw; n.height = nh;
      const x = n.getContext("2d"); x.imageSmoothingQuality = "high";
      if (white) { x.fillStyle = "#fff"; x.fillRect(0, 0, nw, nh); }
      x.drawImage(c, 0, 0, w, h, 0, 0, nw, nh);
      c = n; w = nw; h = nh;
    } while (w !== tw || h !== th);
    return c;
  }
  const size = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };

  // ---------- 圖片 ----------
  const PIC = { hi: [4096, .85], mid: [2560, .75], low: [1600, .6] }, COLORS = { hi: 256, mid: 256, low: 64 };
  const TYPE = { jpg: "image/jpeg", webp: "image/webp", png: "image/png" };
  // PNG 沒有畫質能調，改成減少顏色數，透明照樣保留
  async function png(c, colors) {
    await add("pako_deflate.min.js"); await add("upng.js"); await pause();
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    return new Blob([window.UPNG.encode([d.buffer], c.width, c.height, colors)], { type: "image/png" });
  }
  async function image(file, o, say, stopped) {
    say("壓縮中…");
    let bmp; try { bmp = await createImageBitmap(file); } catch (e) { throw new Error("這張圖讀不出來"); }
    const own = file.type === "image/png" || /\.png$/i.test(file.name) ? "png" : file.type === "image/webp" || /\.webp$/i.test(file.name) ? "webp" : "jpg";
    const pic = o.pic === "same" ? own : o.pic, type = TYPE[pic], W = bmp.width, H = bmp.height;
    const draw = max => { const [w, h] = size(W, H, max); return shrink(bmp, W, H, w, h, pic === "jpg"); };
    const cap = o.mb * 1048576, stop = () => { if (stopped()) throw new Error(STOP); };
    let blob, same = false;
    try {
      if (!o.mb) blob = pic === "png" ? await png(draw(PIC[o.level][0]), COLORS[o.level]) : await toBlob(draw(PIC[o.level][0]), type, PIC[o.level][1]);
      else if (pic === own && file.size <= cap) same = true;   // 本來就夠小
      else {
        let best = null;
        // 先降畫質（PNG 是減顏色），還是太大才縮小尺寸
        for (let max = Math.max(W, H); !best && max >= 64; max = Math.round(max * .75)) {
          const c = draw(max);
          if (pic === "png") {
            for (const n of [256, 64]) { stop(); const b = await png(c, n); if (b.size <= cap) { best = b; break; } if (b.size > cap * 3) break; }
            continue;
          }
          let lo = .45, hi = .92;
          if ((blob = await toBlob(c, type, lo)).size > cap) continue;
          best = blob;
          for (let n = 0; n < 5; n++) { stop(); const q = (lo + hi) / 2, b = await toBlob(c, type, q); if (b.size <= cap) { best = b; lo = q; } else hi = q; }
        }
        if (!best) throw new Error(`壓不到 ${o.mb} MB，請把大小調高`);
        blob = best;
      }
    } finally { bmp.close(); }
    if (!same && blob.type !== type) throw new Error("這個瀏覽器不會存 WebP，請改選 JPG");
    if (same || (pic === own && blob.size >= file.size)) blob = new Blob([file], { type });   // 壓了沒有變小就給原檔
    return { name: stem(file.name) + "_壓縮." + pic, blob };
  }

  // ---------- PDF ----------
  const STEPS = [[200, .8], [150, .65], [110, .5], [80, .4], [60, .3]];   // 每英吋幾點、畫質
  // PNG 式的預測編碼還原
  function unfilter(d, w, h, n) {
    const row = w * n, out = new Uint8Array(row * h);
    if (d.length < (row + 1) * h) return null;
    for (let y = 0; y < h; y++) {
      const f = d[y * (row + 1)], s = y * (row + 1) + 1, o = y * row;
      if (f > 4) return null;
      for (let i = 0; i < row; i++) {
        const a = i >= n ? out[o + i - n] : 0, b = y ? out[o + i - row] : 0, c = y && i >= n ? out[o + i - row - n] : 0;
        let p = 0;
        if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
        else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        out[o + i] = d[s + i] + p;
      }
    }
    return out;
  }
  const inflate = async d => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  function a85(d) {
    const out = new Uint8Array(d.length * 4); let o = 0, v = 0, n = 0;   // z 一個字代表 4 個 0
    const put = k => { for (let i = 0; i < k; i++) out[o++] = Math.floor(v / 256 ** (3 - i)) & 255; v = n = 0; };
    for (const c of d) {
      if (c === 126) break;
      if (c === 122 && !n) { v = 0; put(4); } else if (c >= 33 && c <= 117) { v = v * 85 + c - 33; if (++n === 5) put(4); }
    }
    if (n > 1) { const k = n - 1; while (n++ < 5) v = v * 85 + 84; put(k); }
    return out.slice(0, o);
  }
  // 讀出一張圖。看不懂的格式（CMYK、黑白傳真、色盤）回傳 null，照原樣留著
  async function read(L, doc, st) {
    const N = L.PDFName.of, get = k => st.dict.lookup(N(k)), num = k => { const v = get(k); return v instanceof L.PDFNumber ? v.asNumber() : 0; };
    if (String(get("Subtype")) !== "/Image" || String(get("ImageMask")) === "true" || get("Decode") || get("Mask")) return null;
    const w = num("Width"), h = num("Height"); if (!w || !h || w * h < 10000 || num("BitsPerComponent") !== 8) return null;
    let cs = get("ColorSpace"), n = 0;
    if (cs instanceof L.PDFArray && String(cs.lookup(0)) === "/ICCBased") n = cs.lookup(1).dict.lookup(N("N")).asNumber();
    else n = { "/DeviceRGB": 3, "/DeviceGray": 1 }[String(cs)] || (cs instanceof L.PDFArray ? { "/CalRGB": 3, "/CalGray": 1 }[String(cs.lookup(0))] : 0) || 0;
    if (n !== 1 && n !== 3) return null;
    const list = v => v instanceof L.PDFArray ? Array.from({ length: v.size() }, (_, i) => v.lookup(i)) : v ? [v] : [];
    const fs = list(get("Filter")).map(String), last = fs.pop(), dps = list(get("DecodeParms"));
    if (!/^\/(DCT|Flate)Decode$/.test(last) || w * h > 6e7) return null;
    let raw = st.getContents();
    for (const f of fs) {   // 外面可能還包著一兩層編碼
      if (f === "/ASCII85Decode") raw = a85(raw); else if (f === "/FlateDecode") raw = await inflate(raw); else return null;
    }
    if (last === "/DCTDecode") return { w, h, n, src: await createImageBitmap(new Blob([raw], { type: "image/jpeg" }), { colorSpaceConversion: "none", imageOrientation: "none" }) };
    raw = await inflate(raw);
    const dp = dps.at(-1);
    const pr = dp instanceof L.PDFDict && dp.lookup(N("Predictor")) ? dp.lookup(N("Predictor")).asNumber() : 1;
    if (pr >= 10) raw = unfilter(raw, w, h, n); else if (pr !== 1) return null;
    if (!raw || raw.length < w * h * n) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"), im = x.createImageData(w, h), d = im.data;
    for (let i = 0, j = 0; i < d.length; i += 4, j += n) { d[i] = raw[j]; d[i + 1] = raw[j + (n > 1 ? 1 : 0)]; d[i + 2] = raw[j + (n > 1 ? 2 : 0)]; d[i + 3] = 255; }
    x.putImageData(im, 0, 0);
    return { w, h, n, src: c };
  }
  async function squeeze(L, bytes, dpi, q, say, stopped) {
    let doc;
    try { doc = await L.PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? "這份 PDF 有密碼或有保護，請先解除" : "這份 PDF 讀不出來，檔案可能壞了"); }
    const N = L.PDFName.of, page = Math.max(...doc.getPages().map(p => Math.max(p.getWidth(), p.getHeight())), 1);
    const max = Math.max(300, Math.min(page, 1200) / 72 * dpi), masks = new Set();
    const all = doc.context.enumerateIndirectObjects().filter(([, s]) => s instanceof L.PDFRawStream && String(s.dict.lookup(N("Subtype"))) === "/Image");
    all.forEach(([, s]) => { const m = s.dict.get(N("SMask")); if (m) masks.add(String(m)); });   // 透明度的圖要留著原樣
    for (const [i, [ref, st]] of all.entries()) {
      if (stopped()) throw new Error(STOP);
      say(`第 ${i + 1}/${all.length} 張圖`, (i + 1) / all.length); await pause();
      if (masks.has(String(ref))) continue;
      try {
        const im = await read(L, doc, st); if (!im) continue;
        const [w, h] = size(im.w, im.h, max), blob = await toBlob(shrink(im.src, im.w, im.h, w, h, true), "image/jpeg", q);
        if (im.src.close) im.src.close();
        if (blob.size >= st.getContents().length * .95) continue;   // 沒有變小就留原本的
        const d = st.dict.clone(doc.context);
        d.set(N("Width"), L.PDFNumber.of(w)); d.set(N("Height"), L.PDFNumber.of(h)); d.set(N("Filter"), N("DCTDecode")); d.delete(N("DecodeParms"));
        if (im.n === 1) d.set(N("ColorSpace"), N("DeviceRGB"));   // 瀏覽器存的 JPG 都是彩色格式
        doc.context.assign(ref, L.PDFRawStream.of(d, new Uint8Array(await blob.arrayBuffer())));
      } catch (e) { console.warn("這張圖照原樣留著", e); }
    }
    say("存檔中…");
    return doc.save({ useObjectStreams: true, updateFieldAppearances: false });
  }
  async function pdf(file, o, say, stopped) {
    say("讀取檔案…");
    const L = await load(), bytes = await file.arrayBuffer();
    let out;
    if (!o.mb) out = await squeeze(L, bytes, ...STEPS[{ hi: 0, mid: 1, low: 2 }[o.level]], say, stopped);
    else {
      for (const s of STEPS) { out = await squeeze(L, bytes, ...s, say, stopped); if (out.length <= o.mb * 1048576) break; }
      if (out.length > o.mb * 1048576) throw new Error(`壓不到 ${o.mb} MB，最小只能到 ${(out.length / 1048576).toFixed(1)} MB`);
    }
    return { name: stem(file.name) + "_壓縮.pdf", blob: new Blob([out], { type: "application/pdf" }) };
  }
  const kind = f => { const k = window.ZZDocs.kind(f); return k === "pdf" ? "pdf" : /^(jpg|png|img)$/.test(k) && !/\.gif$/i.test(f.name) && f.type !== "image/gif" ? "image" : ""; };
  return { kind, run: (f, o, say, stopped) => (kind(f) === "pdf" ? pdf : image)(f, o, say, stopped) };
})();
