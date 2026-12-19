package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.icu.util.ChineseCalendar;
import android.net.Uri;
import android.widget.RemoteViews;

import java.util.Calendar;

/** 手機桌面小工具：時鐘、日期、農曆、下一個連假、常用專區捷徑。 */
public class WidgetProvider extends AppWidgetProvider {
    static final String ACTION_REFRESH = "com.xuanyuan13.zhaizhaizai.WIDGET_REFRESH";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, v);
        scheduleMidnight(ctx);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String a = intent.getAction();
        if (ACTION_REFRESH.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(a) || Intent.ACTION_LOCALE_CHANGED.equals(a)) {
            refreshAll(ctx);
        }
    }

    @Override
    public void onDisabled(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(refreshIntent(ctx));
    }

    static void refreshAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, WidgetProvider.class));
        if (ids.length == 0) return;
        RemoteViews v = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, v);
        scheduleMidnight(ctx);
    }

    static PendingIntent refreshIntent(Context ctx) {
        Intent i = new Intent(ctx, WidgetProvider.class).setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // 每天過了午夜更新農曆和連假倒數
    static void scheduleMidnight(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 30);
        c.set(Calendar.MILLISECOND, 0);
        am.set(AlarmManager.RTC, c.getTimeInMillis(), refreshIntent(ctx));
    }

    static PendingIntent open(Context ctx, int req, String path) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction(Intent.ACTION_VIEW);
        i.setData(Uri.parse(MainActivity.HOME + path));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static String lunar() {
        try {
            ChineseCalendar cc = new ChineseCalendar();
            cc.setTimeInMillis(System.currentTimeMillis());
            int m = cc.get(ChineseCalendar.MONTH) + 1;
            int d = cc.get(ChineseCalendar.DAY_OF_MONTH);
            boolean leap = cc.get(ChineseCalendar.IS_LEAP_MONTH) == 1;
            return "農曆 " + (leap ? "閏" : "") + m + "月" + (d < 10 ? "0" : "") + d;
        } catch (Throwable t) {
            return "";
        }
    }

    static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), T.layout(ctx, R.layout.widget));
        v.setTextViewText(R.id.w_lunar, lunar());

        Holidays.Result h = null;
        try { h = Holidays.next(ctx); } catch (Throwable ignored) { }
        if (h == null) {
            v.setTextViewText(R.id.w_holiday, "下一個連假：尚未公告");
            v.setTextViewText(R.id.w_holiday_range, "");
        } else {
            v.setTextViewText(R.id.w_holiday, h.inProgress
                    ? h.name + " 進行中，還剩 " + h.days + " 天"
                    : "下一個連假：" + h.name + "，還有 " + h.days + " 天");
            v.setTextViewText(R.id.w_holiday_range, h.startM + "/" + h.startD + " ～ " + h.endM + "/" + h.endD + "，共 " + h.len + " 天");
        }

        v.setOnClickPendingIntent(R.id.w_top, open(ctx, 1, ""));
        v.setOnClickPendingIntent(R.id.w_b1, open(ctx, 2, ""));
        v.setOnClickPendingIntent(R.id.w_b2, open(ctx, 3, "toolkit.html"));
        v.setOnClickPendingIntent(R.id.w_b3, open(ctx, 4, "game-guides.html"));
        v.setOnClickPendingIntent(R.id.w_b4, open(ctx, 5, "recommend-sites.html"));
        return v;
    }
}
