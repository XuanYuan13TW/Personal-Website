package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;

/** 碼錶＋倒數計時融合版：按鈕直接送給碼錶和倒數小工具處理，跟單獨的小工具共用同一個計時。 */
public class TimerComboWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { renderAll(c); }

    static RemoteViews build(Context c, int layout, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, layout));
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean swRun = p.getBoolean("sw_run", false);
        long base = swRun ? p.getLong("sw_base", now) : now - p.getLong("sw_elapsed", 0);
        StopwatchWidget.apply(c, v, id, p, base, swRun);
        boolean cdRun = p.getBoolean("cd_run", false);
        long remain = cdRun ? p.getLong("cd_end", now) - now : p.getLong("cd_remain", 0);
        CountdownWidget.apply(c, v, id, now, remain, cdRun, p.getBoolean("cd_done", false));
        return v;
    }

    static void renderAll(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, TimerComboWidget.class)) {
            RemoteViews tall = build(c, R.layout.widget_timer_combo, id);
            if (Build.VERSION.SDK_INT >= 31) {
                // 寬的時候左右並排，窄的時候上下排
                java.util.Map<android.util.SizeF, RemoteViews> m = new android.util.ArrayMap<>();
                m.put(new android.util.SizeF(100f, 230f), tall);
                m.put(new android.util.SizeF(290f, 150f), build(c, R.layout.widget_timer_combo_wide, id));
                mgr.updateAppWidget(id, new RemoteViews(m));
            } else mgr.updateAppWidget(id, tall);
        }
    }
}
