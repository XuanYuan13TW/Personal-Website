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
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("sw_run", false);
        if (TOGGLE.equals(a)) {
            if (running) {
                p.edit().putBoolean("sw_run", false).putLong("sw_elapsed", now - p.getLong("sw_base", now)).apply();
            } else {
                p.edit().putBoolean("sw_run", true).putLong("sw_base", now - p.getLong("sw_elapsed", 0)).apply();
            }
            render(c);
        } else if (RESET.equals(a)) {
            p.edit().putBoolean("sw_run", false).putLong("sw_elapsed", 0).apply();
            render(c);
        }
    }

    static void render(Context c) {
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("sw_run", false);
        long base = running ? p.getLong("sw_base", now) : now - p.getLong("sw_elapsed", 0);
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, StopwatchWidget.class)) {
            RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, R.layout.widget_stopwatch));
            v.setChronometer(R.id.sw_time, base, null, running);
            v.setTextViewText(R.id.sw_toggle, running ? "暫停" : (p.getLong("sw_elapsed", 0) > 0 ? "繼續" : "開始"));
            v.setOnClickPendingIntent(R.id.sw_toggle, W.action(c, StopwatchWidget.class, TOGGLE, id, 100));
            v.setOnClickPendingIntent(R.id.sw_reset, W.action(c, StopwatchWidget.class, RESET, id, 101));
            v.setOnClickPendingIntent(R.id.sw_title, W.open(c, 10, ""));
            mgr.updateAppWidget(id, v);
        }
    }
}
