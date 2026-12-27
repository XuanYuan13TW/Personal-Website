package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** 計算機小工具：小方塊，點一下直接打開計算機頁。 */
public class CalcWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c); }

    static void refresh(Context c) {
        int[] ids = W.ids(c, CalcWidget.class);
        if (ids.length == 0) return;
        Px v = new Px(c, R.layout.widget_calc);
        v.setOnClickPendingIntent(R.id.ca_root, W.open(c, 7022, "tools/calculator/index.html"));
        v.done();
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }
}
