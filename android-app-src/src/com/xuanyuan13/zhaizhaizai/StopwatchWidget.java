package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.widget.RemoteViews;

/** 碼錶小工具：開始、暫停、歸零。所有碼錶小工具共用同一個計時。 */
public class StopwatchWidget extends AppWidgetProvider {
    static final String TOGGLE = "com.xuanyuan13.zhaizhaizai.SW_TOGGLE";
    static final String RESET = "com.xuanyuan13.zhaizhaizai.SW_RESET";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { render(c); }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        if (TOGGLE.equals(a) || RESET.equals(a)) W.syncBoot(c);
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("sw_run", false);
        if (TOGGLE.equals(a)) {
            if (running) {
                p.edit().putBoolean("sw_run", false).putLong("sw_elapsed", now - p.getLong("sw_base", now)).apply();
            } else {
                p.edit().putBoolean("sw_run", true).putLong("sw_base", now - p.getLong("sw_elapsed", 0)).apply();
                W.noteClock(c);
            }
            render(c);
        } else if (RESET.equals(a)) {
            p.edit().putBoolean("sw_run", false).putLong("sw_elapsed", 0).apply();
            render(c);
        }
    }

    static RemoteViews fill(Context c, int layout, int id, SharedPreferences p, long base, boolean running) {
        Px v = new Px(c, layout);
        apply(c, v, id, p, base, running);
        return v.done();
    }

    static void apply(Context c, RemoteViews v, int id, SharedPreferences p, long base, boolean running) {
        v.setChronometer(R.id.sw_time, base, null, running);
        // 沒在跑時直接寫死文字：桌面重畫（例如調整大小）會重新套用 base，不寫死的話數字會自己往上跳
        if (!running) v.setTextViewText(R.id.sw_time, android.text.format.DateUtils.formatElapsedTime(p.getLong("sw_elapsed", 0) / 1000));
        v.setTextViewText(R.id.sw_toggle, running ? "暫停" : (p.getLong("sw_elapsed", 0) > 0 ? "繼續" : "開始"));
        v.setOnClickPendingIntent(R.id.sw_toggle, W.action(c, StopwatchWidget.class, TOGGLE, id, 100));
        v.setOnClickPendingIntent(R.id.sw_reset, W.action(c, StopwatchWidget.class, RESET, id, 101));
        v.setOnClickPendingIntent(R.id.sw_title, W.open(c, 10, ""));
    }

    static void render(Context c) {
        W.syncBoot(c);
        TimerNote.update(c);
        try { ComboWidget.renderAll(c); } catch (Throwable ignored) { }
        try { TimerComboWidget.renderAll(c); } catch (Throwable ignored) { }
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("sw_run", false);
        long base = running ? p.getLong("sw_base", now) : now - p.getLong("sw_elapsed", 0);
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, StopwatchWidget.class)) {
            RemoteViews full = fill(c, R.layout.widget_stopwatch, id, p, base, running);
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                // 縮矮時改用一列的版面
                java.util.Map<android.util.SizeF, RemoteViews> m = new android.util.ArrayMap<>();
                m.put(new android.util.SizeF(100f, 30f), fill(c, R.layout.widget_stopwatch_small, id, p, base, running));
                m.put(new android.util.SizeF(100f, 100f), fill(c, R.layout.widget_stopwatch_narrow, id, p, base, running));
                m.put(new android.util.SizeF(175f, 100f), full);
                mgr.updateAppWidget(id, new RemoteViews(m));
            } else mgr.updateAppWidget(id, full);
        }
    }
}
