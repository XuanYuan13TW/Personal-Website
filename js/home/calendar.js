// 行事曆：無格線月曆，點日期顯示節日或平日
(function () {
    // 依行政院人事行政總處公告之政府行政機關辦公日曆表（放假日）
    const HOLIDAYS = window.TW_HOLIDAYS || {};
    const DATA_YEARS = window.TW_HOLIDAY_YEARS || [];
    const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
    const daysEl = document.getElementById("calDays");
    const yearSel = document.getElementById("calYear");
    const monSel = document.getElementById("calMonth");
    const tip = document.getElementById("calTip");
    const note = document.getElementById("calNote");
    const cal = document.querySelector(".mini-cal");
    // 農曆用 js/lunar.js 的表換算，顯示成「11月10」，閏月顯示「閏6月01」
    function lunarText(y, m, d) {
        const l = window.zzLunar && zzLunar(y, m, d);
        return l ? (l.leap ? "閏" : "") + l.m + "月" + String(l.d).padStart(2, "0") : "";
    }
    const p2 = n => String(n).padStart(2, "0");
    const tpe = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
    const todayKey = () => tpe.format(new Date());
    let [vy, vm] = todayKey().split("-").map(Number);

    for (let y = 1900; y <= 2100; y++) yearSel.add(new Option(y + " 年", y));
    for (let m = 1; m <= 12; m++) monSel.add(new Option(m + " 月", m));

    // 每天的備註：只存在這台裝置
    let notes = {};
    try { notes = JSON.parse(localStorage.getItem("zzCalNotes") || "{}") || {}; } catch (e) { notes = {}; }
    // 每則備註 {t: 標題（必填）, b: 內容}；舊版只有文字的，第一行當標題
    for (const k of Object.keys(notes)) if (typeof notes[k] === "string") {
        const lines = notes[k].split("\n"), t = lines.shift().trim().slice(0, 20);
        notes[k] = { t: t || "備註", b: lines.join("\n").trim() };
    }
    // 手機 App：同步給 App，備註那天留在通知欄
    function syncNotes() { try { if (window.ZZ13App && ZZ13App.setCalNotes) ZZ13App.setCalNotes(JSON.stringify(notes)); } catch (e) { } }
    syncNotes();
    function saveNote(key, title, body) {
        title = (title || "").trim(); body = (body || "").trim();
        if (title) notes[key] = { t: title, b: body }; else delete notes[key];
        zzStore("zzCalNotes", notes);
        syncNotes();
        const b = daysEl.querySelector('[data-key="' + key + '"]');
        if (b) {
            b.classList.toggle("has-note", !!title);
            let el = b.querySelector(".memo");
            if (title) { if (!el) { el = document.createElement("span"); el.className = "memo"; const f = b.querySelector(".fest"); f ? b.insertBefore(el, f) : b.appendChild(el); } el.textContent = title; }
            else if (el) el.remove();
        }
    }
    function hideTip() { tip.hidden = true; daysEl.querySelectorAll(".picked").forEach(b => b.classList.remove("picked")); }

    // 桌布：月曆最上面提示今天的備註
    let wallMemo = null;
    function drawWallMemo() {
        const n = notes[todayKey()];
        if (!wallMemo) {
            wallMemo = document.createElement("div");
            wallMemo.className = "wall-memo";
            cal.prepend(wallMemo);
        }
        wallMemo.hidden = !n;
        wallMemo.replaceChildren();
        if (!n) return;
        wallMemo.append(Object.assign(document.createElement("b"), { textContent: "今天：" + n.t }));
        if (n.b) wallMemo.append(Object.assign(document.createElement("span"), { textContent: n.b }));
    }

    function render() {
        if (window.__zzWallpaper) drawWallMemo();
        yearSel.value = vy; monSel.value = vm;
        hideTip();
        // 先在畫面外組好整個月，再一次換上去，避免手機上整張月曆閃一下
        const frag = document.createDocumentFragment();
        const first = new Date(vy, vm - 1, 1).getDay();
        const total = new Date(vy, vm, 0).getDate();
        const tk = todayKey();
        for (let i = 0; i < first; i++) frag.appendChild(Object.assign(document.createElement("span"), { className: "cal-blank" }));
        for (let d = 1; d <= total; d++) {
            const key = vy + "-" + p2(vm) + "-" + p2(d);
            const wd = new Date(vy, vm - 1, d).getDay();
            const name = HOLIDAYS[key];
            const off = !!name || wd === 0 || wd === 6;
            const b = document.createElement("button");
            b.type = "button";
            b.className = "cal-day" + (off ? " off" : "") + (name ? " named" : "") + (key === tk ? " today" : "");
            b.textContent = d;
            const ln = lunarText(vy, vm, d);
            if (ln) b.appendChild(Object.assign(document.createElement("span"), { className: "lunar", textContent: ln }));
            if (notes[key]) b.appendChild(Object.assign(document.createElement("span"), { className: "memo", textContent: notes[key].t }));
            const fs = zzFestivals(vy, vm, d);
            if (fs.length) {
                const f = fs[0], el = document.createElement("span");
                el.className = "fest" + (f.lunar ? "" : " solar");
                el.append(Object.assign(document.createElement("i"), { textContent: f.lunar ? "農" : "公" }), f.s);
                b.appendChild(el);
            }
            b.dataset.key = key;
            if (notes[key]) b.classList.add("has-note");
            b.setAttribute("aria-label", vm + "月" + d + "日 " + (name || (off ? "週末假日" : "平日")) + (ln ? " 農曆" + ln : "") + fs.map(f => (f.lunar ? " 農曆節日" : " 公曆節日") + f.f).join(""));
            frag.appendChild(b);
        }
        daysEl.replaceChildren(frag);
        note.textContent = DATA_YEARS.includes(vy)
            ? "國定假日依行政院人事行政總處公告的 " + vy + " 年辦公日曆表標示。"
            : "國定假日目前收錄 " + DATA_YEARS[0] + "–" + DATA_YEARS[DATA_YEARS.length - 1] + " 年（已公告年份），其他年份只標示週末。"
        if (!window.__zzWallpaper) note.textContent += "點日期可加備註，只存在這台裝置" + (window.ZZ13App && ZZ13App.setCalNotes ? "。當天會一直留在通知欄，刪掉備註才消失。" : "。手機 App 當天會一直留在通知欄提醒。");
    }

    daysEl.addEventListener("click", e => {
        const b = e.target.closest(".cal-day");
        if (!b) return;
        e.stopPropagation();
        if (b.classList.contains("picked") && !tip.hidden) { hideTip(); return; }
        hideTip();
        b.classList.add("picked");
        const [y, m, d] = b.dataset.key.split("-").map(Number);
        const wd = new Date(y, m - 1, d).getDay();
        const name = HOLIDAYS[b.dataset.key];
        let label, cls;
        if (name) { label = name; cls = "tip-off"; }
        else if (wd === 0 || wd === 6) { label = "週末假日"; cls = "tip-off"; }
        else { label = "平日"; cls = "tip-work"; }
        tip.innerHTML = "";
        const dEl = document.createElement("span"); dEl.className = "tip-date"; dEl.textContent = y + "/" + m + "/" + d + "（" + WEEK[wd] + "）";
        const lEl = document.createElement("span"); lEl.className = cls; lEl.textContent = label;
        const ln = lunarText(y, m, d);
        const nEl = document.createElement("span"); nEl.className = "tip-lunar"; nEl.textContent = ln ? "農曆 " + ln : "";
        tip.append(dEl, nEl);
        for (const f of zzFestivals(y, m, d)) tip.appendChild(Object.assign(document.createElement("span"), { className: "tip-fest", textContent: (f.lunar ? "農曆節日：" : "公曆節日：") + f.f }));
        tip.append(lEl);
        const key = b.dataset.key, box = document.createElement("div");
        const btn = (text, main, fn) => { const x = document.createElement("button"); x.type = "button"; x.textContent = text; if (main) x.className = "main"; x.addEventListener("click", ev => { ev.stopPropagation(); fn(); }); return x; };
        const showMemo = () => {
            box.innerHTML = "";
            if (notes[key]) {
                const mm = Object.assign(document.createElement("span"), { className: "tip-memo" });
                mm.append(Object.assign(document.createElement("b"), { textContent: notes[key].t }));
                if (notes[key].b) mm.append("\n" + notes[key].b);
                box.appendChild(mm);
            }
            const row = document.createElement("div"); row.className = "tip-btns";
            row.appendChild(btn(notes[key] ? "✏️ 編輯備註" : "＋ 新增備註", false, editMemo));
            box.appendChild(row); place();
        };
        const editMemo = () => {
            box.innerHTML = "";
            const ti = document.createElement("input");
            ti.type = "text"; ti.className = "tip-title"; ti.value = notes[key] ? notes[key].t : ""; ti.placeholder = "標題（必填）"; ti.maxLength = 20;
            ti.setAttribute("aria-label", m + "月" + d + "日備註標題");
            const ta = document.createElement("textarea");
            ta.value = notes[key] ? notes[key].b : ""; ta.placeholder = "內容（可不填）"; ta.maxLength = 500;
            ta.setAttribute("aria-label", m + "月" + d + "日備註內容");
            const warn = Object.assign(document.createElement("span"), { className: "tip-warn", textContent: "請先輸入標題" });
            warn.hidden = true;
            const save = () => {
                if (!ti.value.trim()) { warn.hidden = false; ti.classList.add("bad"); ti.focus(); place(); return; }
                saveNote(key, ti.value, ta.value); showMemo();
            };
            ti.addEventListener("input", () => { warn.hidden = true; ti.classList.remove("bad"); });
            ti.addEventListener("keydown", ev => { if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); ta.focus(); } if (ev.key === "Escape") showMemo(); });
            ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) save(); if (ev.key === "Escape") showMemo(); });
            const row = document.createElement("div"); row.className = "tip-btns";
            row.append(btn("儲存", true, save), btn("取消", false, showMemo));
            if (notes[key]) row.appendChild(btn("刪除", false, () => { saveNote(key, ""); showMemo(); }));
            box.append(ti, warn, ta, row); place(); ti.focus();
        };
        tip.appendChild(box);
        tip.hidden = false;
        // 放在日期上方，上面空間不夠就放到下方（月曆外面會被裁掉）
        function place() {
            const cr = cal.getBoundingClientRect(), br = b.getBoundingClientRect();
            const left = br.left - cr.left + br.width / 2;
            tip.classList.remove("below");
            tip.style.left = left + "px";
            tip.style.top = (br.top - cr.top - 8) + "px";
            let tr = tip.getBoundingClientRect();
            if (tr.top < cr.top + 4) { tip.classList.add("below"); tip.style.top = (br.bottom - cr.top + 8) + "px"; tr = tip.getBoundingClientRect(); }
            if (tr.left < cr.left + 4) tip.style.left = (left + (cr.left + 4 - tr.left)) + "px";
            if (tr.right > cr.right - 4) tip.style.left = (left - (tr.right - cr.right + 4)) + "px";
        }
        showMemo();
    });
    let late = false;
    document.addEventListener("click", e => {
        if (e.target.closest(".cal-day") || e.target.closest(".cal-tip")) return;
        hideTip();
        if (late) { late = false; render(); }
    });
    document.getElementById("calPrev").addEventListener("click", () => { if (--vm < 1) { vm = 12; vy--; } if (vy < 1900) { vy = 1900; vm = 1; } render(); });
    document.getElementById("calNext").addEventListener("click", () => { if (++vm > 12) { vm = 1; vy++; } if (vy > 2100) { vy = 2100; vm = 12; } render(); });
    document.getElementById("calToday").addEventListener("click", () => { [vy, vm] = todayKey().split("-").map(Number); render(); });
    yearSel.addEventListener("change", () => { vy = +yearSel.value; render(); });
    monSel.addEventListener("change", () => { vm = +monSel.value; render(); });
    render();
    // 開著過了午夜：今天的框換到新的一天，原本停在當月的話也跟著換月（正在看或寫備註就等關掉再換）
    let shown = todayKey();
    setInterval(() => {
        const t = todayKey();
        if (t === shown || !tip.hidden) return;
        const [oy, om] = shown.split("-").map(Number);
        if (vy === oy && vm === om) [vy, vm] = t.split("-").map(Number);
        shown = t; render();
    }, 30000);
    // 另一個視窗（例如電腦版和桌布同時開著）改了備註，這裡跟著換，才不會用舊的蓋掉新的
    window.addEventListener("storage", e => {
        if (e.key !== "zzCalNotes") return;
        try { notes = JSON.parse(e.newValue || "{}") || {}; } catch (er) { return; }
        if (tip.hidden) render(); else late = true;   // 提示框開著，等關掉再換
    });
    // 網址 #cal=YYYY-MM-DD（手機小工具「編輯備註」）：跳到那個月並打開那天的提示框
    function openFromHash() {
        const mt = /^#cal=(\d{4})-(\d{2})-(\d{2})(?:&edit)?$/.exec(location.hash);
        if (!mt) return;
        vy = +mt[1]; vm = +mt[2]; render();
        const b = daysEl.querySelector('[data-key="' + mt[1] + "-" + mt[2] + "-" + mt[3] + '"]');
        if (!b) return;
        cal.scrollIntoView({ block: "center" });
        setTimeout(() => {
            b.click();
            if (/&edit$/.test(location.hash)) { const e = tip.querySelector(".tip-btns button"); if (e) e.click(); }
            history.replaceState(null, "", location.pathname + location.search);
        }, 300);
    }
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    // 備註一覽：所有備註依日期由上到下，點一則跳到那天
    const listEl = document.getElementById("calList"), listBody = document.getElementById("calListBody"), listBtn = document.getElementById("calListBtn");
    const WK = ["日", "一", "二", "三", "四", "五", "六"];
    function closeList() { listEl.hidden = true; listBtn.setAttribute("aria-expanded", "false"); }
    function openList() {
        hideTip();
        const today = todayKey(), keys = Object.keys(notes).filter(k => notes[k] && notes[k].t).sort();
        listBody.textContent = "";
        if (!keys.length) {
            const p = document.createElement("p"); p.className = "cl-empty";
            p.textContent = "還沒有備註。點月曆上的日期就能新增。"; listBody.appendChild(p);
        }
        let first = null;
        for (const k of keys) {
            const [y, m, d] = k.split("-").map(Number), wd = WK[new Date(y, m - 1, d).getDay()];
            const it = document.createElement("button"); it.type = "button"; it.className = "cl-item";
            if (k < today) it.classList.add("past"); else if (!first) first = it;
            if (k === today) it.classList.add("today");
            const dt = document.createElement("span"); dt.className = "cl-date";
            dt.textContent = y + "/" + m + "/" + d + "（" + wd + "）" + (k === today ? "　今天" : "");
            const ti = document.createElement("span"); ti.className = "cl-title"; ti.textContent = notes[k].t;
            it.append(dt, ti);
            if (notes[k].b) { const tx = document.createElement("span"); tx.className = "cl-text"; tx.textContent = notes[k].b; it.appendChild(tx); }
            it.addEventListener("click", () => { closeList(); history.replaceState(null, "", "#cal=" + k); openFromHash(); });
            listBody.appendChild(it);
        }
        listEl.hidden = false; listBtn.setAttribute("aria-expanded", "true");
        listBody.scrollTop = first ? first.offsetTop - listBody.offsetTop - 6 : listBody.scrollHeight;   // 捲到今天以後的第一則
    }
    listBtn.addEventListener("click", e => { e.stopPropagation(); listEl.hidden ? openList() : closeList(); });
    document.getElementById("calListClose").addEventListener("click", closeList);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !listEl.hidden) closeList(); });
})();
