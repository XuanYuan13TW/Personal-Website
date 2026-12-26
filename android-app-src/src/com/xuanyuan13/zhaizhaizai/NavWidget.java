package com.xuanyuan13.zhaizhaizai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** 只開導航小工具：小方塊，點一下直接進 Google 地圖導航，不詢問，也不碰藍牙和神盾。 */
public class NavWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c); }

    static void refresh(Context c) {
        int[] ids = W.ids(c, NavWidget.class);
        if (ids.length == 0) return;
        Px v = new Px(c, R.layout.widget_nav);
        v.setOnClickPendingIntent(R.id.nv_root, PendingIntent.getActivity(c, 7021, DriveActivity.navIntent(),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        v.done();
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }
}
