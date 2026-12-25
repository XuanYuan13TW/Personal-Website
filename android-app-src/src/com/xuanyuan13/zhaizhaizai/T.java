package com.xuanyuan13.zhaizhaizai;

import android.content.Context;

/** 小工具配色。跟網站 js/theme.js 一樣的六套，網站選了配色後由 ZZ13App.setTheme 存進來。
 *  版面與背景由 gen_themes.py 在建置時產生（例如 widget_weather_blackred），程式裡的顏色用 col() 換。 */
final class T {
    static final String[] IDS = {"bluegold", "whitegold", "blackgold", "pinkblack", "greenwhite", "blackred"};
    // light, bgA, bgB, accent, text, shade
    static final int[][] PAL = {
            null,
            {1, 0xE2DAC8, 0xFCF9F2, 0x8C6616, 0x28221C, 0xFFFFFF},
            {0, 0x000000, 0x1C1A16, 0xDAB446, 0xFFFFFF, 0x000000},
            {0, 0x060305, 0x22121B, 0xFF96C4, 0xFFFFFF, 0x000000},
            {1, 0xCCE4D2, 0xF6FCF7, 0x1C7C48, 0x1E2E1E, 0xFFFFFF},
            {0, 0x000000, 0x220C0C, 0xE42E38, 0xFFFFFF, 0x000000},
    };

    static int idx(Context c) {
        String k = W.prefs(c).getString("theme", "bluegold");
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(k)) return i;
        return 0;
    }

    static boolean set(Context c, String k) {
        for (String id : IDS) if (id.equals(k)) {
            if (k.equals(W.prefs(c).getString("theme", "bluegold"))) return false;
            W.prefs(c).edit().putString("theme", k).apply();
            return true;
        }
        return false;
    }

    /** 一般風格（平滑斜角、系統字體）還是像素風格。網站切換後由 ZZ13App.setStyle 存進來。 */
    static boolean normal(Context c) { return "normal".equals(W.prefs(c).getString("style", "pixel")); }

    static boolean setStyle(Context c, String k) {
        boolean n = "normal".equals(k);
        if (n == normal(c)) return false;
        W.prefs(c).edit().putString("style", n ? "normal" : "pixel").apply();
        return true;
    }

    /** 依配色和風格挑版面或背景資源（配色在前，一般風格結尾加 _n），找不到就用原本的。 */
    static int res(Context c, int base, String type) {
        int i = idx(c);
        boolean n = normal(c);
        if (i == 0 && !n) return base;
        String name = c.getResources().getResourceEntryName(base) + (i == 0 ? "" : "_" + IDS[i]) + (n ? "_n" : "");
        int r = c.getResources().getIdentifier(name, type, c.getPackageName());
        return r != 0 ? r : base;
    }

    /** App 視窗用的樣式（啟動畫面底色、狀態列），預設配色回傳 0。 */
    static int appStyle(Context c) {
        int i = idx(c);
        return i == 0 ? 0 : c.getResources().getIdentifier("AppTheme_" + IDS[i], "style", c.getPackageName());
    }

    /** App 底色，跟網站 theme.js 先蓋上的底色相同。 */
    static int bg(Context c) {
        int[] p = PAL[idx(c)];
        return p == null ? 0xFF0D1B2A : 0xFF000000 | mix(p[1], p[2], .4);
    }

    static boolean light(Context c) { int[] p = PAL[idx(c)]; return p != null && p[0] == 1; }

    static int layout(Context c, int base) { return res(c, base, "layout"); }
    static int drawable(Context c, int base) { return res(c, base, "drawable"); }

    static int mix(int a, int b, double t) {
        int r = 0;
        for (int s = 16; s >= 0; s -= 8) {
            int x = (a >> s) & 255, y = (b >> s) & 255;
            r |= ((int) Math.round(x + (y - x) * t)) << s;
        }
        return r;
    }

    /** 把原本配色裡的顏色（金、白、黃）換成目前配色，透明度不變。 */
    static int col(Context c, int argb) {
        int[] p = PAL[idx(c)];
        if (p == null) return argb;
        int a = argb & 0xFF000000, rgb = argb & 0xFFFFFF, o;
        if (rgb == 0xF5DEB3) o = p[3];
        else if (rgb == 0xFFFFFF) o = p[4];
        else if (rgb == 0x000000 || rgb == 0x1B1B1B) o = p[5];
        else if (p[0] == 1 && rgb == 0x8ECAE6) o = 0x1F6F9F;   // 淺底用深一點的藍才看得清楚
        else if (p[0] == 1 && rgb == 0xF1C40F) o = mix(p[3], p[4], .15);
        else return argb;
        return a | o;
    }
}
