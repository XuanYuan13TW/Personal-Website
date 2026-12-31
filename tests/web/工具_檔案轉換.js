// 轉換壓縮：每個分頁真的轉一次再檢查結果，還有分頁切換、記住選擇、停止、錯誤訊息。圖片縮放的預覽也在這裡
const { chromium } = require("playwright");
const U = "http://localhost:8813/tools/";
let bad = 0, n = 0; const ok = (m, c, x) => { n++; if (!c) { bad++; console.log("XX", m, x === undefined ? "" : JSON.stringify(x)); } };
// 1 秒的 WAV，不用另外放測試檔
function wav(sec) {
  const r = 22050, len = r * sec, b = Buffer.alloc(44 + len * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + len * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(r, 24); b.writeUInt32LE(r * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(len * 2, 40);
  for (let i = 0; i < len; i++) b.writeInt16LE(Math.sin(i * 440 * 6.283 / r) * 9000, 44 + i * 2);
  return b;
}
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  await c.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", e => { bad++; console.log("PAGEERR", e.message); });
  const file = (name, buffer, mimeType = "") => ({ name, buffer: Buffer.from(buffer), mimeType });
  const open = async h => { await p.goto("about:blank"); await p.goto(U + "file-converter/index.html#" + h); };
  const go = async () => { await p.click("#run"); await p.waitForFunction(() => /完成|已停止/.test(document.getElementById("msg").textContent) && !document.getElementById("run").disabled, null, { timeout: 60000 }); return p.textContent("#msg"); };
  const outs = () => p.$$eval("#outs .name", a => a.map(x => x.textContent));
  const head = async i => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`#outs .file:nth-child(${i}) button`)]); return require("fs").readFileSync(await d.path()); };
  const png = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; const x = c.getContext("2d"); x.fillStyle = "#c33"; x.fillRect(20, 20, 200, 100); return c.toDataURL("image/png").split(",")[1]; });
  const pic = Buffer.from(png, "base64");

  // 文件
  await open("doc");
  await p.setInputFiles("#file", [file("表.csv", "姓名,電話\n小明,0912345678"), file("圖.png", pic, "image/png")]);
  ok("合併的選項出現", await p.isVisible("#o-merge"));
  await go(); ok("合併成 PDF", (await outs()).join() === "表_合併.pdf", await outs()); ok("是 PDF", (await head(1)).subarray(0, 5).toString() === "%PDF-");
  await p.selectOption("#o-to", "xlsx"); const t = await go();
  ok("圖片轉 Excel 會說明", /完成 1 個，1 個沒有成功/.test(t) && /圖片沒有文字/.test(await p.textContent("#files")), t);
  ok("電話的 0 還在", await p.evaluate(async () => { const x = window.XLSX, f = new File(["電話\n0912345678"], "a.csv"); const [o] = await ZZDocs.run([f], { to: "xlsx" }, () => { }, () => false); const w = x.read(await o.blob.arrayBuffer()); return w.Sheets[w.SheetNames[0]].A2.v; }) === "0912345678");
  // 看起來像數字、日期的字要照原樣，隱藏的和空白的不要印
  const kept = await p.evaluate(async () => {
    await ZZDocs.load("xlsx"); await ZZDocs.load("jszip"); const X = XLSX, no = () => false, say = () => { };
    const vals = ["+886912345678", "00123", "1-2", "1/2", "115/1/2", "02-12345678", "1234567890123456789", "3E5"];
    const read = async f => { const [o] = await ZZDocs.run([f], { to: "xlsx" }, say, no), w = X.read(await o.blob.arrayBuffer()), s = w.Sheets[w.SheetNames[0]]; return Object.keys(s).filter(k => k[0] !== "!").map(k => s[k]); };
    const z = new JSZip(), P = "http://schemas.openxmlformats.org/", H = '<?xml version="1.0"?>', all = [...vals, "1,234", "50%"];
    z.file("[Content_Types].xml", `${H}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
    z.file("_rels/.rels", `${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="rId1" Type="${P}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    z.file("word/document.xml", `${H}<w:document xmlns:w="${P}wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid>${all.map(v => `<w:tr><w:tc><w:p><w:r><w:t>${v}</w:t></w:r></w:p></w:tc></w:tr>`).join("")}</w:tbl></w:body></w:document>`);
    const csv = await read(new File([vals.join(",") + ',"1,234",50%'], "a.csv")), doc = await read(new File([await z.generateAsync({ type: "blob" })], "a.docx"));
    const good = a => vals.every((v, i) => a[i].t === "s" && a[i].v === v) && a[8].v === 1234 && a[9].v === .5;
    const wb = X.utils.book_new(), s = X.utils.aoa_to_sheet([["甲", "藏", "丙"], ["藏", "藏", "藏"], ["尾", "藏", "2"]]); s["!cols"] = [, { hidden: true }]; s["!rows"] = [, { hidden: true }]; s["!ref"] = "A1:Z3000";
    X.utils.book_append_sheet(wb, s, "看"); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["密"]]), "密"); wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }] };
    const real = X.utils.sheet_to_html, seen = []; X.utils.sheet_to_html = (...a) => { const h = real(...a); seen.push(h.replace(/<[^>]+>/g, "|")); return h; };
    const pages = await ZZDocs.run([new File([X.write(wb, { type: "array", bookType: "xlsx" })], "h.xlsx")], { to: "jpg", scale: 1.5 }, say, no); X.utils.sheet_to_html = real;
    return { csv: good(csv), doc: good(doc), pages: pages.length, hide: seen.length === 1 && !/藏|密/.test(seen[0]) && /甲.*丙.*尾.*2/.test(seen[0]) };
  });
  ok("電話、編號、1-2 轉 Excel 照原樣", kept.csv && kept.doc, kept); ok("隱藏和空白的不印", kept.pages === 1 && kept.hide, kept);
  await p.click("#clear"); ok("清空", await p.isDisabled("#run") && await p.isHidden("#outBox"));
  await p.setInputFiles("#file", file("舊.doc", "x")); await go(); ok("舊版 .doc 說明", /另存成 .docx/.test(await p.textContent("#files")));
  // 惡意內容不執行
  ok("表格裡的程式不執行", await p.evaluate(async () => { await ZZDocs.run([new File(["名稱\n<img src=x onerror=window.HACK=1>,<script>window.HACK=1</scr" + "ipt>"], "a.csv")], { to: "pdf", scale: 1.5 }, () => { }, () => false); return !window.HACK; }));

  // 電腦版：假的 Office，分兩段傳回來
  await p.evaluate(() => { window.zzOfficePdf = (id, name) => setTimeout(() => { window.ASK = name; onZZOffice(id, btoa("%PDF-1"), true); onZZOffice(id, btoa("office"), false); }, 20); });
  ok("電腦版用 Office", await p.evaluate(async () => { const [o] = await ZZDocs.run([new File(["x"], "約.docx")], { to: "pdf", scale: 2 }, () => { }, () => false); return window.ASK + (await o.blob.text()); }) === "約.docx%PDF-1office");

  // 音檔
  await open("audio"); await p.setInputFiles("#file", [file("音.wav", wav(3), "audio/wav"), file("壞.mp3", "junk")]);
  await go(); ok("轉 MP3，壞檔不影響別的", (await outs()).join() === "音.mp3" && /檔案可能壞了/.test(await p.textContent("#files")), await outs());
  ok("能試聽", await p.locator("#outs audio").count() === 1);
  await p.fill("#o-start", "abc"); await p.click("#run"); ok("時間寫錯會說", /1:30/.test(await p.textContent("#msg")));
  await p.fill("#o-start", "2"); await p.fill("#o-end", "1"); await p.click("#run"); ok("結束比開始早", /結束時間/.test(await p.textContent("#msg")));
  await open("audio-zip"); await p.selectOption("#o-way", "mb"); await p.fill("#o-mb", "0.05"); await p.setInputFiles("#file", file("長.wav", wav(10), "audio/wav")); await go();
  ok("壓到指定大小", (await head(1)).length <= 0.05 * 1048576 && await p.evaluate(async b => { for (const mb of [.057, .38]) { const o = await ZZMedia.audio(new File([Uint8Array.from(b)], "a.wav"), { zip: true, to: "mp3", mb }, () => { }); if (o.blob.size > mb * 1048576) return false; } return true; }, [...wav(12)]), await p.textContent("#outs"));

  // 影片：先錄一段再轉
  await open("video");
  const web = await p.evaluate(async () => {
    const M = await import("/tools/file-converter/vendor/media/mediabunny.min.mjs"), c = document.createElement("canvas"); c.width = 640; c.height = 360; const x = c.getContext("2d");
    const o = new M.Output({ format: new M.WebMOutputFormat(), target: new M.BufferTarget() }), s = new M.CanvasSource(c, { codec: "vp8", bitrate: 3e6 }); o.addVideoTrack(s); await o.start();
    for (let i = 0; i < 40; i++) { for (let k = 0; k < 60; k++) { x.fillStyle = `hsl(${(i * 7 + k * 31) % 360} 80% 50%)`; x.fillRect((k * 97 + i * 9) % 640, (k * 53) % 360, 60, 40); } await s.add(i / 20, .05); }
    await o.finalize(); return [...new Uint8Array(o.target.buffer)];
  });
  const clip = file("片.webm", web, "video/webm");
  await p.setInputFiles("#file", clip); await go(); ok("WebM 轉 MP4", (await outs()).join() === "片.mp4" && (await head(1)).subarray(4, 8).toString() === "ftyp", await p.textContent("#files"));
  await p.selectOption("#o-to", "gif"); await p.fill("#o-end", "1"); await go(); ok("轉 GIF", (await head(2)).subarray(0, 3).toString() === "GIF");
  await open("video-zip"); await p.selectOption("#o-level", "low"); await p.setInputFiles("#file", clip); await go(); ok("影片壓縮有變小", /小了/.test(await p.textContent("#outs")), await p.textContent("#files"));

  // PDF．圖片壓縮
  const noise = Buffer.from(await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 900; c.height = 600; const x = c.getContext("2d"); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i * 37 % 360} 70% ${30 + i % 50}% / .6)`; x.fillRect(i * 97 % 800, i * 53 % 500, 90, 60); } return c.toDataURL("image/png").split(",")[1]; }), "base64");
  await open("doc-zip"); await p.setInputFiles("#file", file("照.png", noise, "image/png")); await go();
  let z = await head(1); ok("PNG 壓完還是 PNG、有變小", z.subarray(1, 4).toString() === "PNG" && z.length < noise.length, [z.length, noise.length]);
  await p.click("#clear");
  const fat = Buffer.from(await p.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "照.png", { type: "image/png" }); const [o] = await ZZDocs.run([f], { to: "pdf", scale: 2 }, () => { }, () => false); return [...new Uint8Array(await o.blob.arrayBuffer())]; }, noise.toString("base64")));
  await p.setInputFiles("#file", file("大.pdf", fat, "application/pdf")); await go();
  z = await head(1); ok("PDF 壓縮", z.subarray(0, 5).toString() === "%PDF-" && z.length <= fat.length, [z.length, fat.length]);

  // 停止、放錯分頁、記住選擇
  await open("doc"); await p.setInputFiles("#file", file("歌.wav", wav(60), "audio/wav")); ok("放錯分頁會自己換", /#audio$/.test(p.url()), p.url());
  await p.selectOption("#o-to", "opus"); await p.check("#mem"); await p.click("#run"); await p.waitForTimeout(250); await p.click("#stop"); await p.waitForFunction(() => document.getElementById("msg").textContent === "已停止"); await go(); ok("停止後還能再轉", (await outs()).join() === "歌.opus", await outs());
  await p.reload(); ok("記住這次的選擇", await p.inputValue("#o-to") === "opus" && await p.isChecked("#mem")); await p.uncheck("#mem"); await p.reload(); ok("取消就不記", await p.inputValue("#o-to") === "mp3");
  await p.evaluate(() => localStorage.setItem("zzConvert", '{"audio":{"to":"zz","rate":5},"doc":7}')); await p.reload(); ok("壞掉的紀錄", await p.inputValue("#o-to") === "mp3");

  // 圖片縮放的預覽
  await p.goto(U + "image-resizer/index.html"); await p.setInputFiles("#file", [file("甲.png", pic, "image/png"), file("乙.png", pic, "image/png")]);
  const say = re => p.waitForFunction(r => new RegExp(r).test(document.getElementById("pvSay").textContent), re);
  await say("300×200 → 300×200"); await p.fill("#w", "100"); await say("→ 100×67"); ok("改設定預覽跟著變", await p.evaluate(() => document.getElementById("pvNew").naturalWidth) === 100);
  await p.click(".file:nth-child(2) img"); ok("換一張預覽", await p.textContent("#pvName") === "乙.png");
  await p.fill("#pvAt", "20"); ok("左右拉", /80%/.test(await p.evaluate(() => document.getElementById("pvOld").style.clipPath)));
  await p.click(".file:nth-child(2) .x"); ok("移除後預覽另一張", await p.textContent("#pvName") === "甲.png"); await p.click("#clear"); ok("清空後收起", await p.isHidden("#pv"));
  console.log(n + " 項，錯 " + bad + " 項"); await b.close(); if (!bad) console.log("OK"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message.slice(0, 500)); process.exit(1); });
