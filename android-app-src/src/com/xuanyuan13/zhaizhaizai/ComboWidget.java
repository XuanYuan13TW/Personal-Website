package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.widget.RemoteViews;

/** 融合版小工具共用：時間＋鬧鐘、時間＋碼錶＋鬧鐘。
 *  碼錶按鈕送給 StopwatchWidget（共用同一個碼錶），鬧鐘列點一下打開鬧鐘設定。 */
public class ComboWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        renderAll(c);
        WidgetProvider.scheduleMidnight(c);
    }

    static void renderAll(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, ClockAlarmWidget.class)) mgr.updateAppWidget(id, build(c, id, R.layout.widget_combo_alarm, false));
        for (int id : W.ids(c, ClockSwAlarmWidget.class)) mgr.updateAppWidget(id, build(c, id, R.layout.widget_combo_sw, true));
    }

    static RemoteViews build(Context c, int id, int layout, boolean sw) {
        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, layout));
        WidgetProvider.clockText(c, v, true);
        v.setOnClickPendingIntent(R.id.w_root, W.open(c, 32, ""));
        AlarmWidget.fill(c, v);
        if (sw) {
            SharedPreferences p = W.prefs(c);
            long now = SystemClock.elapsedRealtime();
            boolean running = p.getBoolean("sw_run", false);
            long base = running ? p.getLong("sw_base", now) : now - p.getLong("sw_elapsed", 0);
            v.setChronometer(R.id.sw_time, base, null, running);
            v.setTextViewText(R.id.sw_toggle, running ? "暫停" : (p.getLong("sw_elapsed", 0) > 0 ? "繼續" : "開始"));
            v.setOnClickPendingIntent(R.id.sw_toggle, W.action(c, StopwatchWidget.class, StopwatchWidget.TOGGLE, id, 100));
            v.setOnClickPendingIntent(R.id.sw_reset, W.action(c, StopwatchWidget.class, StopwatchWidget.RESET, id, 101));
        }
        return v;
    }
}
