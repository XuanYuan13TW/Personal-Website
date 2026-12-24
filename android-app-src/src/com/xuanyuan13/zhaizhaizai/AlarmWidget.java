package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** 鬧鐘小工具：顯示下一個鬧鐘，點一下打開鬧鐘設定。 */
public class AlarmWidget extends AppWidgetProvider {
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { refresh(c); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c); }

    static void refresh(Context c) {
        try { ComboWidget.renderAll(c); } catch (Throwable ignored) { }
        int[] ids = W.ids(c, AlarmWidget.class);
        if (ids.length == 0) return;
        Px v = new Px(c, R.layout.widget_alarm);
        v.max(R.id.al_sub, Px.width(c, ids[0]) - 78);
        fill(c, v);
        v.done();
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }

    static void fill(Context c, RemoteViews v) {
        long[] n = Alarms.next(c);
        if (n == null) {
            v.setTextViewText(R.id.al_time, "OFF");
            v.setTextViewText(R.id.al_sub, "沒有開啟的鬧鐘，點這裡設定");
        } else {
            JSONObject a = Alarms.find(c, (int) n[0]);
            String label = a == null ? "" : a.optString("label", "");
            String w = Alarms.when(n[1]);
            v.setTextViewText(R.id.al_time, Alarms.hm(n[1]));
            v.setTextViewText(R.id.al_sub, w.substring(0, w.indexOf(' ')) + (n[2] == 1 ? " · 貪睡中" : "") + (label.isEmpty() ? "" : " · " + label));
        }
        v.setOnClickPendingIntent(R.id.al_root, W.open(c, 7010, "tools/alarm/"));
    }
}
