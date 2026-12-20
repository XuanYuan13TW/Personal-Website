package com.xuanyuan13.zhaizhaizai;

import android.icu.util.ChineseCalendar;

import java.util.Calendar;

/** 節日：農曆節日看農曆月日，公曆節日看國曆月日（跟網站首頁月曆同一份清單）。 */
class Festivals {
    /** 回傳 {"農" 或 "公", 短名}，沒有節日回傳 null。 */
    static String[] of(Calendar day) {
        int y = day.get(Calendar.YEAR), m = day.get(Calendar.MONTH) + 1, d = day.get(Calendar.DAY_OF_MONTH);
        try {
            int[] l = lunar(y, m, d);
            if (l[2] == 0) {
                String f = lunarName(l[0], l[1]);
                if (f != null) return new String[]{"農", f};
                if (l[0] == 12) {
                    Calendar n = Calendar.getInstance();
                    n.clear(); n.set(y, m - 1, d, 12, 0); n.add(Calendar.DAY_OF_MONTH, 1);
                    int[] nl = lunar(n.get(Calendar.YEAR), n.get(Calendar.MONTH) + 1, n.get(Calendar.DAY_OF_MONTH));
                    if (nl[0] == 1 && nl[1] == 1 && nl[2] == 0) return new String[]{"農", "除夕"};
                }
            }
        } catch (Throwable ignored) { }
        if (m == 4 && d == term(y, 4.81)) return new String[]{"農", "清明"};
        if (m == 12 && d == term(y, 21.94)) return new String[]{"農", "冬至"};
        String s = solarName(m, d);
        if (s != null) return new String[]{"公", s};
        if (m == 5 && d > 7 && d <= 14 && day.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY) return new String[]{"公", "母親節"};
        return null;
    }

    // 清明、冬至是節氣，用 21 世紀的近似公式算日期
    static int term(int y, double c) { int yy = y % 100; return (int) Math.floor(yy * 0.2422 + c) - yy / 4; }

    static int[] lunar(int y, int m, int d) {
        ChineseCalendar cc = new ChineseCalendar();
        Calendar local = Calendar.getInstance();
        local.clear();
        local.set(y, m - 1, d, 12, 0);
        cc.setTimeInMillis(local.getTimeInMillis());
        return new int[]{cc.get(ChineseCalendar.MONTH) + 1, cc.get(ChineseCalendar.DAY_OF_MONTH), cc.get(ChineseCalendar.IS_LEAP_MONTH)};
    }

    static String lunarName(int m, int d) {
        switch (m * 100 + d) {
            case 101: return "春節";
            case 115: return "元宵";
            case 505: return "端午";
            case 707: return "七夕";
            case 715: return "中元";
            case 815: return "中秋";
            case 909: return "重陽";
            case 1208: return "臘八";
            case 1216: return "尾牙";
        }
        return null;
    }

    static String solarName(int m, int d) {
        switch (m * 100 + d) {
            case 101: return "元旦";
            case 214: return "情人";
            case 228: return "228";
            case 308: return "婦女節";
            case 312: return "植樹";
            case 329: return "青年";
            case 404: return "兒童節";
            case 501: return "勞動節";
            case 808: return "父親節";
            case 928: return "教師節";
            case 1010: return "國慶";
            case 1025: return "光復節";
            case 1031: return "萬聖";
            case 1225: return "聖誕節";
        }
        return null;
    }
}
