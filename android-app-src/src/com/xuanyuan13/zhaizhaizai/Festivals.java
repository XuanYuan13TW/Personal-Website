package com.xuanyuan13.zhaizhaizai;

import java.util.Calendar;

/** 節日：農曆節日看農曆月日，公曆節日看國曆月日。名稱在建置時由 gen_festivals.py 從網站的 js/festivals.js 產生。 */
class Festivals {
    /** 回傳 {"農" 或 "公", 短名}，沒有節日回傳 null。 */
    static String[] of(Calendar day) {
        int y = day.get(Calendar.YEAR), m = day.get(Calendar.MONTH) + 1, d = day.get(Calendar.DAY_OF_MONTH);
        try {
            int[] l = Lunar.of(y, m, d);
            if (l[2] == 0) {
                String f = FestivalNames.lunar(l[0], l[1]);
                if (f != null) return new String[]{"農", f};
                if (l[0] == 12) {
                    Calendar n = Calendar.getInstance();
                    n.clear(); n.set(y, m - 1, d, 12, 0); n.add(Calendar.DAY_OF_MONTH, 1);
                    int[] nl = Lunar.of(n);
                    if (nl[0] == 1 && nl[1] == 1 && nl[2] == 0) return new String[]{"農", "除夕"};
                }
            }
        } catch (Throwable ignored) { }
        if (m == 4 && d == Lunar.qingming(y)) return new String[]{"農", "清明"};
        if (m == 12 && d == Lunar.dongzhi(y)) return new String[]{"農", "冬至"};
        String s = FestivalNames.solar(m, d);
        if (s != null) return new String[]{"公", s};
        if (m == 5 && d > 7 && d <= 14 && day.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY) return new String[]{"公", "母親節"};
        return null;
    }
}
