package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.widget.RemoteViews;

/** 時間＋鬧鐘融合版，鬧鐘列點一下打開鬧鐘設定。也順便更新時間＋月曆＋鬧鐘的鬧鐘列。 */
public class ComboWidget extends AppWidgetProvider {
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { renderAll(c); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        renderAll(c);
        WidgetProvider.scheduleMidnight(c);
    }

    static void renderAll(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, ClockAlarmWidget.class)) mgr.updateAppWidget(id, build(c, id, R.layout.widget_combo_alarm, false));
        for (int id : W.ids(c, ClockSwAlarmWidget.class)) CalendarWidget.render(c, id);
    }

    static RemoteViews build(Context c, int id, int layout, boolean sw) {
        Px v = new Px(c, layout);
        WidgetProvider.clockText(c, v, true);
        v.setOnClickPendingIntent(R.id.w_root, W.open(c, 32, ""));
        int w = Px.width(c, id);
        v.max(R.id.w_holiday, w - 40).max(R.id.al_sub, w - 145);
        AlarmWidget.fill(c, v);
        return v.done();
    }
}
