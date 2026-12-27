// 連假倒數：從行事曆的國定假日資料找出下一個 3 天以上連假
(function () {
    const H = window.TW_HOLIDAYS || {}, YEARS = window.TW_HOLIDAY_YEARS || [];
    const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
    const nameEl = document.getElementById("hcName"), daysEl = document.getElementById("hcDays"), rangeEl = document.getElementById("hcRange");
    const p2 = n => String(n).padStart(2, "0");
    const key = d => d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
    const tpe = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
    const isOff = d => !!H[key(d)] || d.getUTCDay() === 0 || d.getUTCDay() === 6;
    const fmt = d => (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "（" + WEEK[d.getUTCDay()] + "）";
    function blockName(names) {
        const all = names.join(" ");
        if (/春節|除夕|小年夜|初一|初二/.test(all)) return "春節連假";
        if (/兒童節|清明/.test(all)) return "兒童節及清明節連假";
        if (/中秋/.test(all) && /教師節/.test(all)) return "中秋節及教師節連假";
        const main = names.find(n => !/補假/.test(n)) || names[0];
        return main.replace(/（.*?）/g, "").replace(/補假/, "") + "連假";
    }
    function update() {
        const [y, m, dd] = tpe.format(new Date()).split("-").map(Number);
        const today = new Date(Date.UTC(y, m - 1, dd));
        const end = new Date(Date.UTC(YEARS[YEARS.length - 1] + 1, 0, 7));
        // 從今天往前退到目前這段假期的開頭
        let cur = new Date(today);
        while (isOff(cur)) { const prev = new Date(cur); prev.setUTCDate(prev.getUTCDate() - 1); if (!isOff(prev)) break; cur = prev; }
        while (cur < end) {
            if (!isOff(cur)) { cur.setUTCDate(cur.getUTCDate() + 1); continue; }
            const start = new Date(cur), names = [];
            while (isOff(cur)) { if (H[key(cur)]) names.push(H[key(cur)]); cur.setUTCDate(cur.getUTCDate() + 1); }
            const last = new Date(cur); last.setUTCDate(last.getUTCDate() - 1);
            const len = Math.round((last - start) / 86400000) + 1;
            if (len >= 3 && names.length && last >= today) {
                nameEl.textContent = blockName(names);
                rangeEl.textContent = start.getUTCFullYear() + "/" + fmt(start) + " ～ " + fmt(last) + "，共 " + len + " 天";
                document.getElementById("hcLabel").textContent = start <= today ? "目前連假" : "下一個連假";
                if (start <= today) {
                    const left = Math.round((last - today) / 86400000) + 1;
                    daysEl.innerHTML = "連假中，還剩<b>" + left + "</b>天";
                } else {
                    const wait = Math.round((start - today) / 86400000);
                    daysEl.innerHTML = "還有<b>" + wait + "</b>天";
                }
                return;
            }
        }
        nameEl.textContent = "尚未公告";
        daysEl.textContent = "";
        rangeEl.textContent = (YEARS[YEARS.length - 1] + 1) + " 年的辦公日曆表公告後就會更新";
    }
    update();
    setInterval(update, 60000);
})();
