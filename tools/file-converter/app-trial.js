// 檔案轉換．壓縮：分頁、檔案清單、下載。實際轉檔在 docs.js 和 media.js
(function () {
  const $ = id => document.getElementById(id), D = window.ZZDocs, M = window.ZZMedia, Z = window.ZZSmall;
  const Q = [["keep", "跟原本一樣（最快）"], ["hi", "高"], ["mid", "中，檔案較小"], ["low", "低，檔案最小"]];
  const SIDE = [["0", "跟原本一樣"], ["1080", "1080p"], ["720", "720p"], ["480", "480p"], ["360", "360p"]];
  const RATE = [["320000", "320 kbps（最好）"], ["192000", "192 kbps（建議）", 1], ["128000", "128 kbps"], ["64000", "64 kbps（講話錄音）"]];
  const sel = (id, label, list, on) => ({ id, label, list, on });
  const TRIM = { id: "trim", trim: true };
  const WAY = big => sel("way", "怎麼壓", [["level", "選壓縮程度"], ["mb", "壓到指定大小以內"]], big);
  const MB = v => ({ id: "mb", label: "大小上限（MB）", num: v, on: o => o.way === "mb" });
  const isMedia = f => M.kind(f);
  const DOC = ".docx,.xlsx,.xls,.xlsm,.csv,.pdf,.jpg,.jpeg,.png,.webp,.bmp,.gif,application/pdf,image/*";
  const TABS = {
    doc: {
      title: "點這裡選文件或圖片，或直接拖進來", say: "支援 Word（.docx）、Excel（.xlsx .xls .csv）、PDF、JPG、PNG、WebP，一次多個也行",
      accept: DOC + (D.hasOffice() ? ",.doc,.rtf" : ""), ok: f => !!D.kind(f), go: "開始轉換",
      opts: [sel("to", "轉成", [["pdf", "PDF"], ["jpg", "JPG"], ["png", "PNG"], ["docx", "Word（.docx）"], ["xlsx", "Excel（.xlsx）"]]),
        sel("scale", "清晰度", [["1.5", "一般（檔案較小）"], ["2", "清楚", 1], ["3", "高解析"]], o => o.to !== "xlsx"),
        { id: "merge", label: "多個檔案合併成一份", check: true, on: (o, n) => n > 1 && (o.to === "pdf" || o.to === "docx") }],
      help: [D.hasOffice() ? "電腦有裝 Word、Excel 時，會請它們轉成 PDF 和圖片，外觀跟原檔一樣。沒裝就用內建排版，字型和細部排版會有差別。" : "Word、Excel 用內建排版轉換，字型和細部排版會跟原檔有差別。要跟原檔一樣，請用電腦版宅十三助手，電腦要有裝 Office。",
        "PDF 或圖片轉 Word：每頁以圖片放進 Word，外觀一樣，文字不能編輯。", "轉 Excel：PDF 依文字位置拆成欄位，Word 取出裡面的表格。圖片和掃描的 PDF 沒有文字，不能轉 Excel。", '要讓檔案變小，用上面的「PDF．圖片壓縮」。'],
    },
    audio: {
      title: "點這裡選音檔，或直接拖進來", say: "支援 MP3、M4A、WAV、FLAC、OGG、OPUS、WMA、AAC、AMR 等。放影片會取出聲音", accept: "audio/*,video/*,.m4a,.flac,.ogg,.opus,.wma,.amr,.ape,.aac,.m4r,.mkv,.wmv,.flv", ok: isMedia, go: "開始轉換",
      opts: [sel("to", "轉成", [["mp3", "MP3（到處都能播）"], ["m4a", "M4A（AAC）"], ["wav", "WAV（無損，檔案大）"], ["flac", "FLAC（無損）"], ["ogg", "OGG"], ["opus", "OPUS（檔案最小）"]]),
        sel("rate", "音質", RATE, o => o.to !== "wav" && o.to !== "flac"), sel("ch", "聲道", [["0", "跟原本一樣"], ["1", "單聲道"]]), TRIM],
      help: ["MP3 轉成 WAV 或 FLAC，檔案會變大，音質不會變好。", "第一次使用要下載約 12 MB 的轉檔元件，之後不用再下載。"],
      run: (f, o, say) => M.audio(f, { to: o.to, rate: +o.rate, mono: o.ch === "1", ...o.trim }, say),
    },
    video: {
      title: "點這裡選影片，或直接拖進來", say: "支援 MP4、MOV、MKV、WebM、AVI、WMV、FLV、3GP、MTS 等", accept: "video/*,.mkv,.avi,.wmv,.flv,.mts,.m2ts,.ts,.3gp,.vob,.mpg,.rmvb", ok: f => M.kind(f) === "video", go: "開始轉換",
      opts: [sel("to", "轉成", [["mp4", "MP4（到處都能播）"], ["mov", "MOV"], ["webm", "WebM"], ["mkv", "MKV"], ["avi", "AVI"], ["gif", "GIF 動圖"], ["mp3", "MP3（只要聲音）"]]),
        sel("level", "畫質", Q, o => o.to !== "gif" && o.to !== "mp3"), sel("side", "畫面大小", SIDE, o => o.to !== "gif" && o.to !== "mp3"),
        sel("gside", "GIF 大小", [["480", "大（480p）"], ["360", "中（360p）", 1], ["240", "小（240p）"]], o => o.to === "gif"), sel("fps", "每秒幾格", [["8", "8"], ["12", "12", 1], ["20", "20"]], o => o.to === "gif"),
        { id: "mute", label: "拿掉聲音", check: false, on: o => o.to !== "gif" && o.to !== "mp3" }, TRIM],
      help: ["MP4、MOV、MKV 裡的畫面編碼已經相容時，會直接搬過去，畫質不變，幾秒就好。", "WMV、FLV、AVI 等舊格式要慢慢重新壓，長影片請先試一小段。轉換時不要關掉這一頁。", "GIF 檔案很大，建議用開始和結束時間剪出 10 秒以內。"],
      run: (f, o, say) => o.to === "mp3" ? M.audio(f, { to: "mp3", rate: 192e3, ...o.trim }, say) : M.video(f, { to: o.to, level: o.level, side: +(o.to === "gif" ? o.gside : o.side), fps: +o.fps, mute: o.mute, ...o.trim }, say),
    },
    "audio-zip": {
      title: "點這裡選要壓縮的音檔，或直接拖進來", say: "支援 MP3、M4A、WAV、FLAC、OGG、WMA 等", accept: "audio/*,.m4a,.flac,.ogg,.opus,.wma,.amr,.ape,.aac", ok: isMedia, go: "開始壓縮", zip: true,
      opts: [WAY(), sel("rate", "壓縮程度", [["128000", "輕（128 kbps，聽歌）"], ["96000", "中（96 kbps）", 1], ["48000", "強（48 kbps，講話錄音）"]], o => o.way === "level"), MB(20),
        sel("to", "存成", [["mp3", "MP3（到處都能播）"], ["m4a", "M4A（同樣大小比較清楚）"], ["opus", "OPUS（檔案最小）"]]), TRIM],
      help: ["指定大小時，會自動算出剛好的音質。Discord 免費帳號單檔上限是 20 MB。", "第一次使用要下載約 12 MB 的轉檔元件，之後不用再下載。"],
      run: (f, o, say) => M.audio(f, { zip: true, to: o.to, rate: +o.rate, mono: o.way === "level" && +o.rate < 56e3, mb: o.way === "mb" ? o.mb : 0, ...o.trim }, say),
    },
    "video-zip": {
      title: "點這裡選要壓縮的影片，或直接拖進來", say: "支援 MP4、MOV、MKV、WebM、AVI、WMV 等，壓完存成 MP4", accept: "video/*,.mkv,.avi,.wmv,.flv,.mts,.m2ts,.ts,.3gp,.vob,.mpg,.rmvb", ok: f => M.kind(f) === "video", go: "開始壓縮", zip: true,
      opts: [WAY(), sel("level", "壓縮程度", [["hi", "輕（畫質最好）"], ["mid", "中（建議）", 1], ["low", "強（檔案最小）"]], o => o.way === "level"), MB(20),
        sel("side", "畫面大小", [["0", "自動"], ...SIDE.slice(1)]), { id: "mute", label: "拿掉聲音", check: false }, TRIM],
      help: ["指定大小時，會自動算出剛好的畫質，太長的影片會順便縮小畫面。Discord 免費帳號單檔上限是 20 MB。", "MP4、MOV、WebM、MKV 用顯示卡加速，比較快。其他格式要慢慢壓。壓縮時不要關掉這一頁。"],
      run: (f, o, say) => M.video(f, { zip: true, to: "mp4", level: o.level, side: +o.side, mute: o.mute, mb: o.way === "mb" ? o.mb : 0, ...o.trim }, say),
    },
    "doc-zip": {
      title: "點這裡選要壓縮的 PDF 或圖片，或直接拖進來", say: "支援 PDF、JPG、PNG、WebP、BMP，一次多個也行", accept: ".pdf,.jpg,.jpeg,.png,.webp,.bmp,application/pdf,image/*", ok: f => !!Z.kind(f), go: "開始壓縮", zip: true,
      opts: [WAY(), sel("level", "壓縮程度", [["hi", "輕（畫質最好）"], ["mid", "中（建議）", 1], ["low", "強（檔案最小）"]], o => o.way === "level"), MB(5),
        sel("pic", "圖片存成", [["same", "跟原檔一樣", 1], ["png", "PNG（保留透明）"], ["jpg", "JPG（照片最省）"], ["webp", "WebP（更小，保留透明）"]])],
      help: ["PDF 只壓裡面的圖片，文字不變，照樣能選字和搜尋。整份都是文字的 PDF 本來就小，壓不了多少。", "PNG 靠減少顏色變小，圖示、截圖看不太出差別。照片存成 JPG 會更小。", '要指定圖片的寬高，或邊調邊看畫質，用<a href="../image-resizer/index.html">圖片壓縮．改尺寸</a>。'],
      run: (f, o, say) => Z.run(f, { level: o.level, pic: o.pic, mb: o.way === "mb" ? o.mb : 0 }, say, () => stopped),
    },
  };
  const S = {}; for (const k in TABS) S[k] = { items: [], outs: [], val: {}, mem: false };
  // 記住選擇：每個分頁分開記，剪輯的時間不記。存在 localStorage zzConvert
  const KEY = "zzConvert";
  const saved = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return a && typeof a === "object" && !Array.isArray(a) ? a : {}; } catch (e) { return {}; } };
  (function () {
    const a = saved();
    for (const k in TABS) {
      const v = a[k]; if (!v || typeof v !== "object") continue;
      S[k].mem = true;
      for (const o of TABS[k].opts) {
        const x = v[o.id];
        if (o.list ? o.list.some(i => i[0] === x) : "check" in o ? typeof x === "boolean" : "num" in o && x > 0) S[k].val[o.id] = x;
      }
    }
  })();
  function remember() {
    const a = saved();
    if (st().mem) { a[tab] = { ...st().val }; delete a[tab].start; delete a[tab].end; } else if (a[tab]) delete a[tab]; else return;
    zzStore(KEY, a);
  }
  let tab = "doc", busy = "", stopped = false;
  const T = () => TABS[tab], st = () => S[tab];

  const size = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  let tt; function toast(t) { const e = $("toast"); e.textContent = t; e.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("show"), 2600); }
  function msg(t, c) { $("msg").textContent = t; $("msg").className = "small " + (c || ""); }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  // ---------- 選項 ----------
  function drawOpts() {
    const box = $("opts"), val = st().val; box.replaceChildren();
    for (const o of T().opts) {
      const w = el("div"); w.dataset.opt = o.id;
      if (o.trim) {
        const l = el("label", "", "只要其中一段（可不填）"), r = el("div", "trim"); l.htmlFor = "o-start";
        for (const [id, hint, name] of [["start", "0:00", "開始時間"], ["end", "1:30", "結束時間"]]) {
          const i = el("input"); i.id = "o-" + id; i.placeholder = hint; i.setAttribute("aria-label", name); i.autocomplete = "off"; i.value = val[id] || "";
          i.oninput = () => { val[id] = i.value; };
          r.append(i); if (id === "start") r.append(el("span", "muted", "到"));
        }
        w.append(l, r);
      } else if ("check" in o) {
        const l = el("label", "check"), i = el("input"); i.type = "checkbox"; i.id = "o-" + o.id; i.checked = val[o.id] ??= o.check;
        i.onchange = () => { val[o.id] = i.checked; sync(); remember(); };
        l.append(i, o.label); w.append(l);
      } else {
        const l = el("label", "", o.label), i = el(o.list ? "select" : "input"); l.htmlFor = i.id = "o-" + o.id;
        if (o.list) { o.list.forEach(([v, t]) => i.append(new Option(t, v))); i.value = val[o.id] ??= (o.list.find(x => x[2]) || o.list[0])[0]; }
        else { i.type = "number"; i.min = "0.1"; i.step = "any"; i.inputMode = "decimal"; i.value = val[o.id] ??= o.num; }
        i.oninput = () => { val[o.id] = o.list ? i.value : +i.value; sync(); remember(); };
        w.append(l, i);
      }
      box.append(w);
    }
  }
  function sync() {
    const s = st();
    T().opts.forEach((o, i) => { $("opts").children[i].hidden = !!(o.on && !o.on(s.val, s.items.length)); });
    $("run").textContent = busy === tab ? "處理中…" : T().go;
    $("run").disabled = !!busy || !s.items.length;
    $("stop").hidden = !busy;
    $("clear").hidden = !!busy || !(s.items.length || s.outs.length);
    $("dlAll").hidden = s.outs.length < 2;
    $("outBox").hidden = !s.outs.length;
  }
  function time(t) {   // 90、1:30、0:01:30
    t = String(t || "").trim().replace(/：/g, ":"); if (!t) return 0;
    if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) throw new Error("時間請寫成 1:30 這樣（1 分 30 秒）");
    return t.split(":").reduce((s, x) => s * 60 + +x, 0);
  }
  function options() {
    const v = { ...st().val }, start = time(v.start), end = time(v.end);
    if (end && end <= start) throw new Error("結束時間要比開始時間晚");
    if (v.way === "mb" && !(v.mb > 0)) throw new Error("請填大小上限");
    v.trim = { start, end };
    return v;
  }

  // ---------- 清單 ----------
  function row(name, meta, bad) {
    const r = el("div", "file"), i = el("div", "in"), m = el("div", "meta" + (bad ? " bad" : ""), meta);
    i.append(el("div", "name", name), m); r.append(i);
    return r;
  }
  function drawItems() {
    const s = st(); $("files").replaceChildren();
    s.items.forEach((it, n) => {
      const r = row(it.file.name, size(it.file.size) + (it.err ? "，" + it.err : it.done ? "，" + it.done : it.say ? "，" + it.say : ""), it.err);
      it.row = r;
      if (busy !== tab) {
        const x = el("button", "x", "×"); x.type = "button"; x.title = "移除"; x.setAttribute("aria-label", "移除 " + it.file.name);
        x.onclick = () => { s.items.splice(n, 1); drawItems(); sync(); };
        r.append(x);
      }
      $("files").append(r);
      if (it.pct > 0 && !it.done) bar(it);
    });
  }
  function bar(it) {
    let b = it.row.querySelector(".bar"); if (!b) it.row.append(b = el("div", "bar"));
    b.style.width = Math.round((it.pct || 0) * 100) + "%";
  }
  function drawOuts() {
    $("outs").replaceChildren();
    st().outs.forEach(o => {
      if (!o.row) {
        const r = row(o.name, size(o.blob.size)), b = el("button", "btn small", "下載"); b.type = "button"; b.onclick = () => save(o.blob, o.name); r.append(b);
        if (o.from) {
          const p = Math.round((1 - o.blob.size / o.from) * 100), m = r.querySelector(".meta"); m.textContent = size(o.from) + " → " + size(o.blob.size) + " "; m.append(el("span", "down", `（小了 ${p}%）`));
        }
        const t = o.blob.type.split("/")[0];
        if (t === "image" && TABS[tab].zip) {
          const p = el("img", "pic"); p.alt = o.name; p.src = o.url = URL.createObjectURL(o.blob); r.querySelector(".in").append(p);
        }
        if (t === "audio" || t === "video") {   // 先聽先看，滿意再下載
          const p = el(t); p.controls = true; p.preload = "metadata"; p.playsInline = true; p.src = o.url = URL.createObjectURL(o.blob);
          p.onerror = () => p.remove();   // 瀏覽器不會播的格式（AVI）就不放
          r.querySelector(".in").append(p);
        }
        o.row = r;
      }
      $("outs").append(o.row);
    });
  }
  function save(blob, name) {
    const a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  function add(list) {
    const all = [...list]; if (!all.length) return;
    if (busy) return toast("處理中，等完成再加檔案");
    let good = all.filter(T().ok);
    if (!good.length) {   // 放錯分頁就換到對的那一頁
      const zip = /-zip$/.test(tab) ? "-zip" : "", k = M.kind(all[0]), to = k ? k + zip : zip && Z.kind(all[0]) ? "doc-zip" : D.kind(all[0]) ? "doc" : "";
      if (to && to !== tab) { show(to); good = all.filter(T().ok); }
    }
    st().items.push(...good.map(file => ({ file })));
    if (good.length < all.length) toast("有 " + (all.length - good.length) + " 個檔案不支援，沒有加進來");
    msg(""); drawItems(); sync();
  }

  // ---------- 開始 ----------
  async function run() {
    const s = st(), t = T(), here = tab; let o;
    try { o = options(); } catch (e) { return msg(e.message, "warn"); }
    busy = here; stopped = false; M.start();
    s.items.forEach(i => { delete i.err; delete i.done; delete i.say; i.pct = 0; });
    drawItems(); sync();
    const merge = here === "doc" && o.merge && s.items.length > 1 && (o.to === "pdf" || o.to === "docx");
    const jobs = merge ? [s.items] : s.items.map(i => [i]);
    let good = 0, bad = 0;
    for (const [n, job] of jobs.entries()) {
      const it = job[0];
      const say = (text, p) => {
        it.say = text; it.pct = p || 0;
        if (tab !== here || !it.row) return;
        it.row.querySelector(".meta").textContent = size(it.file.size) + "，" + text + (p ? " " + Math.round(p * 100) + "%" : ""); bar(it);
      };
      if (tab === here) msg(jobs.length > 1 ? `第 ${n + 1} 個，共 ${jobs.length} 個` : "處理中…");
      try {
        const files = job.map(i => i.file);
        const outs = here === "doc" ? await D.run(files, { to: o.to, scale: +o.scale }, say, () => stopped) : [await t.run(files[0], o, say)];
        if (stopped) throw new Error(M.STOP);
        if (t.zip && outs[0].blob.size >= files[0].size) throw new Error("已經很小了，再壓不會變小，用原檔就好");
        if (t.zip) outs[0].from = files[0].size;
        s.outs.push(...outs); job.forEach(i => { i.done = "完成"; }); good++;
      } catch (e) { it.err = e && e.message || "轉換失敗"; if (it.err !== M.STOP) bad++; }
      if (tab === here) { drawItems(); drawOuts(); sync(); }
      if (stopped) break;
    }
    busy = "";
    if (tab === here) drawItems(), drawOuts(), msg(stopped ? "已停止" : bad ? `完成 ${good} 個，${bad} 個沒有成功` : "完成，按下載存檔", stopped || bad ? "warn" : "ok");
    else toast(TABS[here].go.slice(2) + (stopped ? "已停止" : bad ? `完成 ${good} 個，${bad} 個沒有成功` : "完成了"));
    sync();
  }
  $("mem").onchange = () => { st().mem = $("mem").checked; remember(); };
  $("run").onclick = run;
  $("stop").onclick = () => { stopped = true; M.stop(); msg("停止中…"); };
  $("clear").onclick = () => { const s = st(); s.outs.forEach(o => o.url && URL.revokeObjectURL(o.url)); s.items = []; s.outs = []; msg(""); drawItems(); drawOuts(); sync(); };
  $("dlAll").onclick = async () => {
    const b = $("dlAll"); b.disabled = true;
    try {
      await D.load("jszip");
      const z = new window.JSZip(), used = new Set();
      for (const o of st().outs) {
        let n = o.name, k = 2; while (used.has(n)) n = o.name.replace(/(\.[^.]+)$/, `(${k++})$1`);
        used.add(n); z.file(n, o.blob, { compression: "STORE" });
      }
      save(await z.generateAsync({ type: "blob" }), "轉換結果.zip");
    } catch (e) { toast("打包失敗，請一個一個下載"); }
    b.disabled = false;
  };

  // ---------- 選檔、分頁 ----------
  const drop = $("drop");
  drop.onclick = () => $("file").click();
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } };
  $("file").onchange = e => { add(e.target.files); e.target.value = ""; };
  addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  addEventListener("dragleave", e => { if (!e.relatedTarget) drop.classList.remove("over"); });
  addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); add(e.dataTransfer.files); });
  addEventListener("paste", e => { const f = e.clipboardData && e.clipboardData.files; if (f && f.length) add(f); });
  addEventListener("beforeunload", e => { if (busy) e.preventDefault(); });

  const tabs = [...$("tabs").children];
  function show(k) {
    tab = TABS[k] ? k : "doc";
    tabs.forEach(b => { const on = b.dataset.tab === tab; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
    $("dropTitle").textContent = T().title; $("dropSay").textContent = T().say; $("file").accept = T().accept;
    $("help").innerHTML = T().help.map(h => "<p>" + h + "</p>").join("");
    msg(busy ? "「" + tabs.find(b => b.dataset.tab === busy).textContent.slice(3) + "」還在處理中" : "");
    if (busy === tab) msg("處理中…");
    $("mem").checked = st().mem;
    drawOpts(); drawItems(); drawOuts(); sync();
    if (location.hash.slice(1) !== tab) history.replaceState(null, "", "#" + tab);
  }
  tabs.forEach((b, n) => {
    b.onclick = () => show(b.dataset.tab);
    b.onkeydown = e => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { const t = tabs[(n + d + tabs.length) % tabs.length]; show(t.dataset.tab); t.focus(); } };
  });
  addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
})();
