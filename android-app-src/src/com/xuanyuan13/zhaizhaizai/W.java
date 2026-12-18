package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.icu.util.ChineseCalendar;
import android.net.Uri;

import java.util.Calendar;

/** 小工具共用的小函式。 */
final class W {
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    static int[] ids(Context c, Class<?> cls) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, cls));
    }

    /** 送給小工具自己的廣播（按鈕用）。 */
    static PendingIntent action(Context c, Class<?> cls, String action, int widgetId, int req) {
        Intent i = new Intent(c, cls).setAction(action);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.setData(Uri.parse("zz13://" + action + "/" + widgetId)); // 讓每個按鈕的 PendingIntent 都不一樣
        return PendingIntent.getBroadcast(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 打開 App 到某一頁。 */
    static PendingIntent open(Context c, int req, String path) {
        Intent i = new Intent(c, MainActivity.class);
        i.setAction(Intent.ACTION_VIEW);
        i.setData(Uri.parse(MainActivity.HOME + path));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 每天過了午夜送一次廣播給指定的小工具。 */
    static void scheduleMidnight(Context c, Class<?> cls, String action) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar t = Calendar.getInstance();
        t.add(Calendar.DAY_OF_MONTH, 1);
        t.set(Calendar.HOUR_OF_DAY, 0);
        t.set(Calendar.MINUTE, 0);
        t.set(Calendar.SECOND, 30);
        t.set(Calendar.MILLISECOND, 0);
        am.set(AlarmManager.RTC, t.getTimeInMillis(), action(c, cls, action, 0, 900));
    }

    /** 農曆「11月17」，閏月「閏6月01」。 */
    static String lunar(Calendar day) {
        try {
            ChineseCalendar cc = new ChineseCalendar();
            Calendar local = Calendar.getInstance();
            local.clear();
            local.set(day.get(Calendar.YEAR), day.get(Calendar.MONTH), day.get(Calendar.DAY_OF_MONTH), 12, 0);
            cc.setTimeInMillis(local.getTimeInMillis());
            int m = cc.get(ChineseCalendar.MONTH) + 1;
            int d = cc.get(ChineseCalendar.DAY_OF_MONTH);
            boolean leap = cc.get(ChineseCalendar.IS_LEAP_MONTH) == 1;
            return (leap ? "閏" : "") + m + "月" + (d < 10 ? "0" : "") + d;
        } catch (Throwable t) {
            return "";
        }
    }

    static String mmss(long ms) {
        long s = Math.max(0, (ms + 999) / 1000);
        long h = s / 3600, m = (s % 3600) / 60, sec = s % 60;
        return h > 0 ? String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, sec)
                     : String.format(java.util.Locale.US, "%02d:%02d", m, sec);
    }
}
