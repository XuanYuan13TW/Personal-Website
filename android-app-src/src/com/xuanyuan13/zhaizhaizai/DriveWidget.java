package com.xuanyuan13.zhaizhaizai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** 一鍵行車模式小工具：小方塊，點一下跳出確認視窗；四項任一個開著就顯示「關閉」。 */
public class DriveWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c); }

    static void refresh(Context c) {
        int[] ids = W.ids(c, DriveWidget.class);
        if (ids.length == 0) return;
        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, R.layout.widget_drive));
        v.setTextViewText(R.id.dr_label, DriveActivity.isOn(c) ? "關閉行車" : "行車");
        Intent i = new Intent(c, DriveActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        v.setOnClickPendingIntent(R.id.dr_root, PendingIntent.getActivity(c, 7020, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }
}
