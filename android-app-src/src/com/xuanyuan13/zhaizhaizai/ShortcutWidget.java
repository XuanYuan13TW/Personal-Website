package com.xuanyuan13.zhaizhaizai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.util.ArrayMap;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import java.util.Map;

/** 快捷欄小工具：最多五格，寬度不夠就只顯示前面幾格。每格放什麼在 ShortcutSetup 選，每個小工具各記各的。 */
public class ShortcutWidget extends AppWidgetProvider {
    static final int CELLS = 5;
    /** 代號、圖示、短名稱、網址（空的由 target 處理）。前 TOOLS 個是十三工具，後面是十三工具包。代號會存起來，不要改。 */
    static final String[][] ITEMS = {
            {"drive", "🚗", "藍牙導航", ""},
            {"nav", "🧭", "只開導航", ""},
            {"bt", "🎧", "只開藍牙", ""},
            {"scan", "📷", "QR掃描", "tools/qr-code/index.html#scan"},
            {"notes", "📝", "隨手筆記", "tools/quick-notes/index.html"},
            {"fuel", "⛽", "記錄加油", "tools/fuel/index.html"},
            {"net", "📶", "網路檢測", "tools/net-check/index.html"},
            {"calc", "🧮", "計算機", "tools/calculator/index.html"},
            {"export", "💾", "匯出設定", "#export"},
            {"period", "🌸", "月經日記", "tools/period-diary/index.html"},
            {"dctext", "💬", "DC文字", "tools/discord-text-format/index.html"},
            {"convert", "🔄", "簡繁轉換", "tools/text-converter/index.html"},
            {"filename", "📂", "檔名轉換", "tools/filename-chinese-convert/index.html"},
            {"subtitle", "🖼", "圖片字卡", "tools/image-subtitle-card/index.html"},
            {"workday", "📅", "工作天", "tools/workday-calculator/index.html"},
            {"currency", "💱", "匯率換算", "tools/currency-converter/index.html"},
            {"bill", "🧾", "分帳計算", "tools/bill-splitter/index.html"},
            {"resize", "🗜", "圖片壓縮", "tools/image-resizer/index.html"},
            {"picker", "🎨", "色碼取色", "tools/color-picker/index.html"},
            {"chart", "🌈", "色碼表", "tools/color-chart/index.html"},
            {"alarm", "⏰", "鬧鐘", "tools/alarm/index.html"},
            {"solid", "🖼", "純色桌布", "tools/solid-wallpaper/index.html"},
            {"wheel", "🎡", "抽籤轉盤", "tools/lucky-wheel/index.html"},
    };
    static final int TOOLS = 10;
    static final String DEFAULT = "nav,scan,notes,alarm,calc";
    /** 顯示 1 到 5 格各需要的寬度（dp）。 */
    static final int[] WIDTHS = {40, 120, 200, 235, 270};

    private static final int[] CELL = {R.id.sc_c1, R.id.sc_c2, R.id.sc_c3, R.id.sc_c4, R.id.sc_c5};
    private static final int[] ICON = {R.id.sc_i1, R.id.sc_i2, R.id.sc_i3, R.id.sc_i4, R.id.sc_i5};
    private static final int[] TEXT = {R.id.sc_t1, R.id.sc_t2, R.id.sc_t3, R.id.sc_t4, R.id.sc_t5};

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, build(c, id)); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { m.updateAppWidget(id, build(c, id)); }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = W.prefs(c).edit();
        for (int id : ids) e.remove("sc_" + id);
        e.apply();
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, ShortcutWidget.class)) m.updateAppWidget(id, build(c, id));
    }

    private static int find(String key) {
        for (int i = 0; i < ITEMS.length; i++) if (ITEMS[i][0].equals(key)) return i;
        return -1;
    }

    /** 五格各放 ITEMS 的第幾個。沒選過或代號不認得就用預設，別格已經有的跳過（以前只存四格）。 */
    static int[] picked(Context c, int id) {
        String[] k = W.prefs(c).getString("sc_" + id, DEFAULT).split(","), d = DEFAULT.split(",");
        int[] r = new int[CELLS];
        java.util.Arrays.fill(r, -1);
        for (int i = 0; i < CELLS && i < k.length; i++) {
            int x = find(k[i].equals("qr") ? "scan" : k[i]);   // 以前的 QR CODE 跟 QR掃描是同一頁
            if (!has(r, x)) r[i] = x;
        }
        for (int i = 0; i < CELLS; i++) {
            if (r[i] >= 0) continue;
            int x = find(d[i]);
            for (int j = 0; has(r, x); j++) x = find(d[j]);
            r[i] = x;
        }
        return r;
    }

    private static boolean has(int[] r, int item) {
        for (int x : r) if (x == item) return true;
        return false;
    }

    /** 第 cell 格改放 item。別格已經有同一樣就互換。 */
    static void pick(Context c, int id, int cell, int item) {
        int[] r = picked(c, id);
        for (int i = 0; i < CELLS; i++) if (r[i] == item) r[i] = r[cell];
        r[cell] = item;
        StringBuilder s = new StringBuilder();
        for (int x : r) s.append(s.length() > 0 ? "," : "").append(ITEMS[x][0]);
        W.prefs(c).edit().putString("sc_" + id, s.toString()).apply();
        AppWidgetManager.getInstance(c).updateAppWidget(id, build(c, id));
    }

    // Android 12 起桌面依實際寬度自己挑，舊版用目前寬度決定
    static RemoteViews build(Context c, int id) {
        int[] r = picked(c, id);
        if (Build.VERSION.SDK_INT < 31) {
            int w = Px.width(c, id), n = 1;
            while (n < CELLS && w >= WIDTHS[n]) n++;
            return fill(c, r, n, w);
        }
        Map<SizeF, RemoteViews> m = new ArrayMap<>();
        for (int n = 1; n <= CELLS; n++) m.put(new SizeF(WIDTHS[n - 1], 40f), fill(c, r, n, Math.max(60, WIDTHS[n - 1])));
        return new RemoteViews(m);
    }

    /** 顯示前 n 格，w 是整個小工具至少有多寬。 */
    static Px fill(Context c, int[] r, int n, int w) {
        Px v = new Px(c, R.layout.widget_shortcut);
        float dp = c.getResources().getDisplayMetrics().density;
        // 避開角落的裝飾，一格時留給字。五格最擠，只讓開右下角
        boolean full = n == CELLS;
        int left = n == 1 || full ? 4 : 9, right = full ? 11 : left, top = full ? 1 : 4, bottom = full ? 9 : 4;
        v.setViewPadding(R.id.sc_root, Math.round(left * dp), Math.round(top * dp), Math.round(right * dp), Math.round(bottom * dp));
        for (int i = 0; i < CELLS; i++) {
            v.setViewVisibility(CELL[i], i < n ? View.VISIBLE : View.GONE);
            if (i >= n) continue;
            v.setTextViewText(ICON[i], ITEMS[r[i]][1]);
            v.setTextViewText(TEXT[i], ITEMS[r[i]][2]);
            v.max(TEXT[i], (w - left - right) / n);
            v.setOnClickPendingIntent(CELL[i], target(c, r[i]));
        }
        return v.done();
    }

    private static PendingIntent target(Context c, int item) {
        String key = ITEMS[item][0];
        int req = 7100 + item;
        if (!ITEMS[item][3].isEmpty()) return W.open(c, req, ITEMS[item][3]);
        Intent i = key.equals("nav") ? DriveActivity.navIntent()
                : (key.equals("bt") ? DriveActivity.btIntent(c) : new Intent(c, DriveActivity.class)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
