// 碼錶：開始／暫停、紀錄節點、停止歸零
(function () {
    const display = document.getElementById("swTime");
    const startBtn = document.getElementById("swStart");
    const lapBtn = document.getElementById("swLap");
    const stopBtn = document.getElementById("swStop");
    const lapList = document.getElementById("swLaps");
    let running = false, startAt = 0, elapsed = 0, lastLap = 0, lapCount = 0, raf = 0;

    function fmt(ms) {
        const cs = Math.floor(ms / 10) % 100;
        const sec = Math.floor(ms / 1000) % 60;
        const min = Math.floor(ms / 60000) % 60;
        const hr = Math.floor(ms / 3600000);
        const p = n => String(n).padStart(2, "0");
        return (hr ? hr + ":" + p(min) : p(min)) + ":" + p(sec) + "." + p(cs);
    }
    function now() { return running ? elapsed + (performance.now() - startAt) : elapsed; }
    function draw() { display.textContent = fmt(now()); if (running) raf = requestAnimationFrame(draw); }

    startBtn.addEventListener("click", () => ZZ_TIMER.run("sw_toggle"));
    function addLap(total) {
        lapCount++;
        const li = document.createElement("li");
        li.innerHTML = "<span>第 " + lapCount + " 段</span><span>" + fmt(total - lastLap) + "</span><span>" + fmt(total) + "</span>";
        lapList.prepend(li);
        lastLap = total;
    }
    lapBtn.addEventListener("click", () => { const t = now(); addLap(t); ZZ_TIMER.laps.push(t); ZZ_TIMER.keep(); });
    function clearLaps() { lastLap = 0; lapCount = 0; lapList.innerHTML = ""; ZZ_TIMER.laps = []; ZZ_TIMER.keep(); }
    ZZ_TIMER.on("sw", (s, first) => {
        if (first) ZZ_TIMER.laps.forEach(addLap);
        const used = s.run || s.ms > 0;
        if (lapCount && (!used || s.ms < lastLap - 50)) clearLaps();   // 在別的地方按過歸零
        cancelAnimationFrame(raf);
        elapsed = s.ms; startAt = performance.now(); running = s.run;
        startBtn.textContent = s.run ? "暫停" : used ? "繼續" : "開始";
        lapBtn.disabled = !s.run; stopBtn.disabled = !used;
        draw();
    });
    stopBtn.addEventListener("click", () => { clearLaps(); ZZ_TIMER.run("sw_reset"); });
    window.ZZSwitch && ZZSwitch.busy(() => stopBtn.disabled ? "" : "碼錶還在用，按「停止」後才能切換");
})();
