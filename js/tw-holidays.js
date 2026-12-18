// 台灣國定假日（依行政院人事行政總處公告之政府行政機關辦公日曆表）
// 首頁行事曆、連假倒數、桌面精靈共用。新年份公告後只要改這個檔案。
window.TW_HOLIDAYS = {
        "2026-01-01": "開國紀念日",
        "2026-02-14": "春節假期", "2026-02-15": "小年夜", "2026-02-16": "除夕",
        "2026-02-17": "春節（初一）", "2026-02-18": "春節（初二）", "2026-02-19": "春節（初三）",
        "2026-02-20": "小年夜補假", "2026-02-21": "春節假期", "2026-02-22": "春節假期",
        "2026-02-27": "和平紀念日補假", "2026-02-28": "和平紀念日",
        "2026-04-03": "兒童節補假", "2026-04-04": "兒童節", "2026-04-05": "清明節", "2026-04-06": "清明節補假",
        "2026-05-01": "勞動節", "2026-06-19": "端午節",
        "2026-09-25": "中秋節", "2026-09-28": "教師節（孔子誕辰紀念日）",
        "2026-10-09": "國慶日補假", "2026-10-10": "國慶日",
        "2026-10-25": "臺灣光復暨金門古寧頭大捷紀念日", "2026-10-26": "光復節補假",
        "2026-12-25": "行憲紀念日",
        "2027-01-01": "開國紀念日",
        "2027-02-04": "小年夜", "2027-02-05": "除夕", "2027-02-06": "春節（初一）", "2027-02-07": "春節（初二）",
        "2027-02-08": "春節（初三）", "2027-02-09": "初一補假", "2027-02-10": "初二補假",
        "2027-02-28": "和平紀念日", "2027-03-01": "和平紀念日補假",
        "2027-04-04": "兒童節", "2027-04-05": "清明節", "2027-04-06": "兒童節補假",
        "2027-04-30": "勞動節補假", "2027-05-01": "勞動節", "2027-06-09": "端午節",
        "2027-09-15": "中秋節", "2027-09-28": "教師節（孔子誕辰紀念日）",
        "2027-10-10": "國慶日", "2027-10-11": "國慶日補假",
        "2027-10-25": "臺灣光復暨金門古寧頭大捷紀念日",
        "2027-12-24": "行憲紀念日補假", "2027-12-25": "行憲紀念日",
        "2027-12-31": "開國紀念日補假（117年元旦）"
};
window.TW_HOLIDAY_YEARS = [2026, 2027];

// 找出下一個（或正在進行的）3 天以上連假
window.twNextLongHoliday = function (now) {
    var H = window.TW_HOLIDAYS, YEARS = window.TW_HOLIDAY_YEARS;
    var p2 = function (n) { return String(n).padStart(2, "0"); };
    var key = function (d) { return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()); };
    var isOff = function (d) { return !!H[key(d)] || d.getUTCDay() === 0 || d.getUTCDay() === 6; };
    var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(now || new Date()).split("-").map(Number);
    var today = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    var end = new Date(Date.UTC(YEARS[YEARS.length - 1] + 1, 0, 7));
    var cur = new Date(today);
    while (isOff(cur)) { var prev = new Date(cur); prev.setUTCDate(prev.getUTCDate() - 1); if (!isOff(prev)) break; cur = prev; }
    while (cur < end) {
        if (!isOff(cur)) { cur.setUTCDate(cur.getUTCDate() + 1); continue; }
        var start = new Date(cur), names = [];
        while (isOff(cur)) { if (H[key(cur)]) names.push(H[key(cur)]); cur.setUTCDate(cur.getUTCDate() + 1); }
        var last = new Date(cur); last.setUTCDate(last.getUTCDate() - 1);
        var len = Math.round((last - start) / 86400000) + 1;
        if (len >= 3 && names.length && last >= today) {
            var all = names.join(" "), name;
            if (/春節|除夕|小年夜|初一|初二/.test(all)) name = "春節連假";
            else if (/兒童節|清明/.test(all)) name = "兒童節及清明節連假";
            else if (/中秋/.test(all) && /教師節/.test(all)) name = "中秋節及教師節連假";
            else { var main = names.filter(function (n) { return !/補假/.test(n); })[0] || names[0]; name = main.replace(/（.*?）/g, "").replace(/補假/, "") + "連假"; }
            var inProgress = start <= today;
            return { name: name, start: start, end: last, len: len, inProgress: inProgress,
                     days: inProgress ? Math.round((last - today) / 86400000) + 1 : Math.round((start - today) / 86400000) };
        }
    }
    return null;
};
