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

    // ===== 碼錶、倒數用「開機以來的時間」算，重新開機會歸零，所以另外記一份時鐘時間，開機後接回去 =====
    private static int bootCount(Context c) {
        try { return android.provider.Settings.Global.getInt(c.getContentResolver(), android.provider.Settings.Global.BOOT_COUNT, 0); }
        catch (Throwable e) { return 0; }
    }

    /** 開始計時或改了手機時間後呼叫：記下對應的時鐘時間和這次開機的編號。 */
    static void noteClock(Context c) {
        SharedPreferences p = prefs(c);
        long off = System.currentTimeMillis() - android.os.SystemClock.elapsedRealtime();
        p.edit().putInt("t_boot", bootCount(c)).putLong("sw_wall", p.getLong("sw_base", 0) + off).putLong("cd_wall", p.getLong("cd_end", 0) + off).apply();
    }

    /** 發現重新開機過：把碼錶、倒數換算到新的時間基準。關機期間倒數已經結束就跳通知。 */
    static void syncBoot(Context c) {
        SharedPreferences p = prefs(c);
        int boot = bootCount(c);
        boolean sw = p.getBoolean("sw_run", false), cd = p.getBoolean("cd_run", false);
        if (boot == 0 || !p.contains("t_boot") || p.getInt("t_boot", 0) == boot || (!sw && !cd)) return;
        long now = android.os.SystemClock.elapsedRealtime(), off = System.currentTimeMillis() - now;
        SharedPreferences.Editor e = p.edit().putInt("t_boot", boot);
        if (sw) e.putLong("sw_base", Math.min(now, p.getLong("sw_wall", 0) - off));
        long end = p.getLong("cd_wall", 0) - off;
        boolean over = cd && end <= now;
        if (over) e.putBoolean("cd_run", false).putLong("cd_remain", 0).putBoolean("cd_done", true);
        else if (cd) e.putLong("cd_end", end);
        e.commit();
        if (over) CountdownWidget.notifyDone(c, false);
        else if (cd) CountdownWidget.schedule(c, end);
    }

    static String mmss(long ms) {
        long s = Math.max(0, (ms + 999) / 1000);
        long h = s / 3600, m = (s % 3600) / 60, sec = s % 60;
        return h > 0 ? String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, sec)
                     : String.format(java.util.Locale.US, "%02d:%02d", m, sec);
    }
}
