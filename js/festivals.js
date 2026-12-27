// 節日清單。首頁月曆讀這份，手機版建置時 gen_festivals.py 也讀這份，改節日只要改這裡。
// 要先載入 js/lunar.js。國定假日（放假）在 js/tw-holidays.js。
(function () {
    // 節日：農曆節日看農曆月日，公曆節日看國曆月日。[格子裡的短名, 完整名稱]
    const LUNAR_FEST = { "1-1": ["春節", "春節"], "1-15": ["元宵", "元宵節"], "5-5": ["端午", "端午節"], "7-7": ["七夕", "七夕情人節"], "7-15": ["中元", "中元節"], "8-15": ["中秋", "中秋節"], "9-9": ["重陽", "重陽節"], "12-8": ["臘八", "臘八節"], "12-16": ["尾牙", "尾牙"] };
    const SOLAR_FEST = { "1-1": ["元旦", "元旦"], "2-14": ["情人", "西洋情人節"], "2-28": ["228", "和平紀念日"], "3-8": ["婦女節", "婦女節"], "3-12": ["植樹", "植樹節"], "3-29": ["青年", "青年節"], "4-4": ["兒童節", "兒童節"], "5-1": ["勞動節", "勞動節"], "8-8": ["父親節", "父親節"], "9-28": ["教師節", "教師節"], "10-10": ["國慶", "國慶日"], "10-25": ["光復節", "臺灣光復節"], "10-31": ["萬聖", "萬聖節"], "12-25": ["聖誕節", "聖誕節、行憲紀念日"] };
    window.zzFestivals = function (y, m, d) {
        const out = [];
        const L = window.zzLunar && zzLunar(y, m, d);
        if (L && !L.leap) {
            const f = LUNAR_FEST[L.m + "-" + L.d];
            if (f) out.push({ lunar: true, s: f[0], f: f[1] });
            if (L.m === 12) { const n = zzLunar(y, m, d + 1); if (n && n.m === 1 && n.d === 1) out.push({ lunar: true, s: "除夕", f: "除夕" }); }
        }
        if (L && m === 4 && d === zzTerm(y, "清明")) out.push({ lunar: true, s: "清明", f: "清明節（節氣）" });
        if (L && m === 12 && d === zzTerm(y, "冬至")) out.push({ lunar: true, s: "冬至", f: "冬至（節氣）" });
        const sf = SOLAR_FEST[m + "-" + d];
        if (sf) out.push({ lunar: false, s: sf[0], f: sf[1] });
        if (m === 5 && new Date(y, 4, d).getDay() === 0 && d > 7 && d <= 14) out.push({ lunar: false, s: "母親節", f: "母親節" });
        return out;
    };
})();
