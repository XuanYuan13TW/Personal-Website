// 桌面精靈下方那一列：五格快捷欄（點一下打開，按右鍵換工具）和十三工具選單。設定頁的快捷鍵也在這裡
// 工具開在電腦版的新視窗，舊版電腦版沒有 widgetOpen，整列不顯示
(function () {
  if (typeof window.widgetOpen !== "function") return;
  const KEY = "zzWidgetTools", DEFAULT = ["notes", "calc", "currency", "net", "off"], $ = id => document.getElementById(id), body = document.body;
  // 代號會存起來，不要改。前 TOOLS 個是十三工具，後面是十三工具包
  const ITEMS = [
    ["scan", "📷", "QR掃描", "tools/qr-code/index.html#scan"],
    ["notes", "📝", "隨手筆記", "tools/quick-notes/index.html"],
    ["calc", "🧮", "計算機", "tools/calculator/index.html"],
    ["fileconv", "🔁", "檔案轉換", "tools/file-converter/index.html"],
    ["fuel", "⛽", "記錄加油", "tools/fuel/index.html"],
    ["net", "📶", "網路檢測", "tools/net-check/index.html"],
    ["apptime", "🖥️", "使用時間", "tools/app-time/index.html"],
    ["off", "🔌", "倒數關機", "tools/shutdown-timer/index.html"],
    ["feedback", "💬", "意見回饋", "feedback.html"],
    ["export", "💾", "匯出設定", "#export"],
    ["dctext", "💬", "DC文字", "tools/discord-text-format/index.html"],
    ["convert", "🔄", "簡繁轉換", "tools/text-converter/index.html"],
    ["filename", "📂", "檔名轉換", "tools/filename-chinese-convert/index.html"],
    ["subtitle", "🖼️", "圖片字卡", "tools/image-subtitle-card/index.html"],
    ["workday", "📅", "工作天", "tools/workday-calculator/index.html"],
    ["currency", "💱", "匯率換算", "tools/currency-converter/index.html"],
    ["bill", "🧾", "分帳計算", "tools/bill-splitter/index.html"],
    ["resize", "🗜️", "圖片壓縮", "tools/image-resizer/index.html"],
    ["picker", "🎨", "色碼取色", "tools/color-picker/index.html"],
    ["chart", "🌈", "色碼表", "tools/color-chart/index.html"],
    ["solid", "🖼️", "純色桌布", "tools/solid-wallpaper/index.html"],
    ["wheel", "🎡", "抽籤轉盤", "tools/lucky-wheel/index.html"],
  ], TOOLS = 10;
  const find = k => ITEMS.find(i => i[0] === k);
  function read() {
    let a; try { a = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    if (!Array.isArray(a)) return DEFAULT;
    a = a.map(k => k !== "qr" ? k : a.includes("scan") ? "" : "scan");   // 以前的 QR CODE 跟 QR掃描是同一頁
    // 以前只存四格，第五格補一個別格沒有的
    if (a.length < DEFAULT.length) a = [...a, DEFAULT.slice().reverse().find(k => !a.includes(k))];
    return DEFAULT.map((_, i) => find(a[i]) ? a[i] : "");
  }
  const open = i => window.widgetOpen(i[3], i[2]);
  function cell(i, text) {
    const b = document.createElement("button"), s = document.createElement("span");
    b.type = "button"; b.className = "tl"; s.textContent = i ? i[1] : "＋"; s.setAttribute("aria-hidden", "true");
    b.append(s, text || i[2]);
    return b;
  }

  // 下方那一列
  const row = $("quick"), more = $("toolsBtn");
  row.hidden = false;
  function draw() {
    row.querySelectorAll(".tl").forEach(b => b.remove());
    read().forEach((k, n) => {
      const i = find(k), b = cell(i, i ? "" : "選工具");
      b.title = i ? i[2] + "（按右鍵換成別的工具）" : "選一個工具放這格";
      b.onclick = () => i ? open(i) : list(n);
      b.oncontextmenu = e => { e.preventDefault(); list(n); };
      more.before(b);
    });
  }
  window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) draw(); });

  // 工具清單。n 是正在選第幾格，沒給就是點了直接打開
  let now;
  function list(n) {
    if (body.classList.contains("setting")) $("setDone").click();
    const pick = n !== undefined, grid = $("toolsGrid");
    now = pick ? n : "menu";
    $("toolsTitle").textContent = pick ? "第 " + (n + 1) + " 格放什麼" : "十三工具";
    grid.innerHTML = "";
    const used = read();
    // 快捷欄不放意見回饋（作者 要求）
    (pick ? ITEMS.filter(i => i[0] !== "feedback") : ITEMS.slice(0, TOOLS)).forEach(i => {
      const b = cell(i);
      if (pick) b.setAttribute("aria-pressed", i[0] === used[n]);
      b.onclick = () => {
        if (!pick) { open(i); return close(); }
        const a = read().slice(), was = a.indexOf(i[0]);
        if (was >= 0) a[was] = a[n];   // 已經在別格就對調
        a[n] = i[0]; save(a);
      };
      grid.append(b);
    });
    if (pick && used[n]) {
      const b = cell(null, "清空");
      b.firstChild.textContent = "✕";
      b.onclick = () => { const a = read().slice(); a[n] = ""; save(a); };
      grid.append(b);
    }
    body.classList.add("picking"); more.setAttribute("aria-expanded", !pick);
    $("p-tools").scrollTop = 0;
  }
  function save(a) {
    if (window.zzStore) zzStore(KEY, JSON.stringify(a)); else localStorage.setItem(KEY, JSON.stringify(a));
    draw(); close();
  }
  function close() { now = undefined; body.classList.remove("picking"); more.setAttribute("aria-expanded", "false"); }
  more.onclick = () => now === "menu" ? close() : list();
  $("toolsClose").onclick = close;
  document.addEventListener("keydown", e => { if (e.key === "Escape" && now !== undefined) close(); });
  // 倒數時間到會切到倒數分頁，打開設定也要把清單收起來
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", close));
  $("wSet").addEventListener("click", close);
  draw();

  // 快捷鍵：1 叫出或隱藏，2 鎖定或解鎖
  const keys = [[1, $("hotShow"), "show"], [2, $("hotLock"), "lock"]], msg = $("hotMsg");
  let rec = null, state = {};
  function show() {
    keys.forEach(([, b, k]) => { b.textContent = rec === b ? "請按新的組合…" : (state[k] || {}).text || "…"; b.classList.toggle("on", rec === b); });
    if (rec) return;
    const bad = keys.map(k => state[k[2]]).filter(s => s && !s.ok);
    msg.textContent = bad.length ? bad.map(s => s.text).join("、") + " 被別的程式用走了，請換一組。" : "";
  }
  window.onWidgetHot = s => { state = s; show(); };
  function stop() { if (!rec) return; rec = null; window.widgetHotPause(false); show(); }
  $("hotBox").hidden = false;
  keys.forEach(([, b]) => {
    b.onclick = () => {
      if (rec === b) return stop();
      rec = b; b.focus(); window.widgetHotPause(true); show();
      msg.textContent = "按 Esc 取消，按 Backspace 不用快捷鍵。";
    };
    b.onblur = () => { if (rec === b) stop(); };
  });
  document.addEventListener("keydown", e => {
    if (!rec) return;
    e.preventDefault(); e.stopPropagation();
    if (/^(Control|Alt|Shift|Meta|AltGraph)$/.test(e.key)) return;
    const [id, , k] = keys.find(x => x[1] === rec), mods = (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.shiftKey ? 4 : 0);
    if (e.key === "Escape") return stop();
    if (e.key === "Backspace") { rec = null; return window.widgetHotSet(id, 0, 0); }
    const other = state[k === "show" ? "lock" : "show"] || {};
    if (other.key === e.keyCode && other.mods === mods) { msg.textContent = "跟另一個快捷鍵一樣，請換一組。"; return; }
    if (!usable(mods, e.keyCode)) { msg.textContent = "請按 Ctrl、Alt、Shift 其中兩個再加一個鍵，或單獨按 F1 到 F11。"; return; }
    rec = null; window.widgetHotSet(id, mods, e.keyCode);
  }, true);
  // 規則跟電腦版 hotkey.go 的 hotValid 一樣
  function usable(m, k) {
    if (k >= 112 && k <= 135) return !(k === 115 && m & 1) && k !== 123;
    const ok = k >= 48 && k <= 57 || k >= 65 && k <= 90 || k >= 96 && k <= 105 || k >= 32 && k <= 40 || [45, 46, 186, 187, 188, 189, 190, 191, 192, 219, 220, 221, 222].includes(k);
    return ok && !(m === 3 && k === 46) && (m & (m - 1)) !== 0;
  }
  window.widgetHotGet();
})();
