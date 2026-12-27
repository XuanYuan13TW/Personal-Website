// 倒數計時：輸入時分秒，時間到響鈴
(function () {
    const $ = id => document.getElementById(id);
    const box = document.querySelector(".countdown"), timeEl = $("cdTime"), inputs = $("cdInputs");
    const startBtn = $("cdStart"), resetBtn = $("cdReset");
    const baseTitle = document.title;
    let total = 0, remain = 0, endAt = 0, timer = 0, running = false, alarm = 0;
    const p2 = n => String(n).padStart(2, "0");
    const fmt = ms => { const t = Math.ceil(ms / 1000); return p2(Math.floor(t / 3600)) + ":" + p2(Math.floor(t / 60) % 60) + ":" + p2(t % 60); };
    const clamp = (el, max) => Math.min(max, Math.max(0, Math.floor(+el.value || 0)));
    // 鈴聲設定：App 裡存到手機（倒數小工具共用），網頁存在瀏覽器
    const app = window.ZZ13App && window.ZZ13App.getAlarms ? window.ZZ13App : null;
    const SOUNDS = [["ring_piano", "晨光鋼琴"], ["ring_musicbox", "八音盒"], ["ring_marimba", "輕快木琴"], ["ring_guitar", "民謠吉他"], ["ring_birds", "森林鳥鳴"],
        ["ring_edm", "電子節拍"], ["ring_fanfare", "漸強號角"], ["ring_bell", "經典鈴鐺"], ["ring_beep", "數位嗶嗶"]];
    let cfg = { sound: "notify", vol: 100, mute: false }, sounds = [];
    try { Object.assign(cfg, JSON.parse(localStorage.getItem("zzCdSound") || "{}")); } catch (e) {}
    if (app) try { const st = JSON.parse(app.getAlarms()); cfg = { sound: st.cdSound || "notify", vol: st.cdVol || 100, mute: !!st.cdMute }; sounds = st.sounds || []; } catch (e) {}
    const selS = $("cdSound"), volI = $("cdVol"), muteB = $("cdMute"), playB = $("cdPlay"), setBox = $("cdSet");
    selS.add(new Option(app ? "系統通知音（響一次）" : "提示音（嗶四聲）", "notify"));
    if (app) { SOUNDS.forEach(([k, n]) => selS.add(new Option("♪ " + n, k))); sounds.forEach(x => selS.add(new Option("♪ " + x.name + "（我的音檔）", x.id))); }
    selS.value = [...selS.options].some(o => o.value === cfg.sound) ? cfg.sound : "notify";
    $("cdTip").textContent = app ? "首頁和桌面的倒數計時小工具共用這組設定。選鈴聲會一直響到按「關閉」，系統通知音只響一次。靜音時只震動。"
        : "網頁版只有提示音，音量最高到 100%。手機 App 有更多鈴聲，最大 200%。";
    if (!app) { volI.max = 100; cfg.vol = Math.min(100, cfg.vol); }
    let saveT = 0, previewing = false;
    function paint() {
        volI.value = cfg.vol; $("cdVolOut").textContent = cfg.vol + "%";
        muteB.classList.toggle("on", cfg.mute); muteB.setAttribute("aria-pressed", cfg.mute);
        $("cdMuteTip").textContent = cfg.mute ? "時間到不出聲" + (app ? "，只震動" : "") : "";
        setBox.classList.toggle("muted", cfg.mute);
    }
    function save() {
        cfg.sound = selS.value;
        if (app) try { app.setAlarms(JSON.stringify({ cdSound: cfg.sound, cdVol: cfg.vol, cdMute: cfg.mute })); } catch (e) {}
        else try { localStorage.setItem("zzCdSound", JSON.stringify(cfg)); } catch (e) {}
    }
    function stopPreview() { if (previewing && app) try { app.stopRing(); } catch (e) {} previewing = false; playB.textContent = "▶ 試聽"; }
    function ringOut(preview) {
        if (!preview && cfg.mute) { try { navigator.vibrate && navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {} return; }
        if (app) { try { app.previewRing(selS.value, cfg.vol); previewing = true; if (preview) playB.textContent = "■ 停止"; } catch (e) {} return; }
        beep(cfg.vol);
    }
    $("cdSetBtn").addEventListener("click", () => { setBox.hidden = !setBox.hidden; $("cdSetBtn").setAttribute("aria-expanded", !setBox.hidden); if (setBox.hidden) stopPreview(); });
    selS.addEventListener("change", () => { stopPreview(); save(); });
    volI.addEventListener("input", () => { cfg.vol = +volI.value; paint(); clearTimeout(saveT); saveT = setTimeout(save, 300); });
    volI.addEventListener("change", () => { if (previewing) ringOut(true); });
    muteB.addEventListener("click", () => { cfg.mute = !cfg.mute; if (cfg.mute) stopPreview(); paint(); save(); });
    playB.addEventListener("click", () => { if (previewing) return stopPreview(); ringOut(true); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopPreview(); });
    paint();
    function beep(vol) {
        try {
            const ac = new (window.AudioContext || window.webkitAudioContext)();
            const peak = Math.max(0.02, Math.min(1, 0.35 * (vol || 100) / 100 * (vol > 100 ? 1.6 : 1)));
            for (let k = 0; k < 4; k++) [0, 0.18].forEach(t => {
                const at = ac.currentTime + k * 0.8 + t, o = ac.createOscillator(), g = ac.createGain();
                o.frequency.value = 988; o.connect(g); g.connect(ac.destination);
                g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
                o.start(at); o.stop(at + 0.16);
            });
            setTimeout(() => ac.close(), 4000);   // 響完就關，一直留著會越積越多
        } catch (e) {}
    }
    function draw() { timeEl.textContent = fmt(remain); document.title = running ? "⏳ " + fmt(remain) : baseTitle; }
    function tick() {
        remain = Math.max(0, endAt - Date.now()); draw();
        if (remain <= 0) {
            clearInterval(timer); running = false; draw();
            box.classList.add("is-done"); ZZ_TIMER.run("cd_done"); if (!ZZ_TIMER.native) ringOut(false);   // App 由手機響鈴
            document.title = "⏰ 時間到！"; clearTimeout(alarm); alarm = setTimeout(() => document.title = baseTitle, 8000);
            startBtn.textContent = "開始"; startBtn.disabled = true;
        }
    }
    function clear() {
        clearInterval(timer); clearTimeout(alarm); running = false; total = remain = 0;
        box.classList.remove("is-done"); inputs.hidden = false; timeEl.hidden = true;
        startBtn.textContent = "開始"; startBtn.disabled = false; resetBtn.disabled = true; document.title = baseTitle;
    }
    const typed = () => (clamp($("cdH"), 99) * 3600 + clamp($("cdM"), 59) * 60 + clamp($("cdS"), 59)) * 1000;
    ZZ_TIMER.on("cd", (s, first) => {
        if (s.done && !first && total) {   // 數完了，停在 00:00:00 等按重設
            if (!box.classList.contains("is-done")) { endAt = 0; clearInterval(timer); running = false; remain = 0; draw(); box.classList.add("is-done"); }
            startBtn.textContent = "開始"; startBtn.disabled = true;
            return;
        }
        if (!s.run && !s.ms) return clear();
        clearInterval(timer); clearTimeout(alarm);
        total = total || 1; remain = s.ms; running = s.run; endAt = Date.now() + remain;
        box.classList.remove("is-done"); inputs.hidden = true; timeEl.hidden = false; resetBtn.disabled = false; startBtn.disabled = false;
        startBtn.textContent = s.run ? "暫停" : "繼續";
        if (running) timer = setInterval(tick, 200);
        draw();
    });
    startBtn.addEventListener("click", () => {
        if (total) return ZZ_TIMER.run("cd_toggle");
        const ms = typed();
        if (ms) ZZ_TIMER.run("cd_start", ms); else $("cdM").focus();
    });
    resetBtn.addEventListener("click", () => {
        stopPreview(); clear();
        ZZ_TIMER.run("cd_reset");
    });
    inputs.addEventListener("keydown", e => { if (e.key === "Enter") startBtn.click(); });
    window.ZZSwitch && ZZSwitch.busy(() => total && !box.classList.contains("is-done") ? "倒數計時還在用，按「重設」後才能切換" : "");
})();
