package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 行事曆每天的備註：網頁存在 localStorage zzCalNotes，經 ZZ13App.setCalNotes 同步到這裡，
 * 備註那天早上 8 點跳通知。開機、改時間時由 AlarmReceiver 重新排程。
 */
public class CalNotes {
    static final String FIRE = "com.xuanyuan13.zhaizhaizai.CALNOTE";
    static final int HOUR = 8, REQ = 7100, NOTE_BASE = 7200;

    static SharedPreferences p(Context c) { return c.getSharedPreferences("calnotes", Context.MODE_PRIVATE); }

    static JSONObject all(Context c) {
        try { return new JSONObject(p(c).getString("notes", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void save(Context c, String json) {
        try { new JSONObject(json); } catch (Exception e) { return; }
        p(c).edit().putString("notes", json).apply();
        schedule(c);
    }

    static SimpleDateFormat fmt() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Asia/Taipei"));
        return f;
    }

    static long at(String key) {
        try {
            Calendar t = Calendar.getInstance(TimeZone.getTimeZone("Asia/Taipei"));
            t.setTime(fmt().parse(key));
            t.set(Calendar.HOUR_OF_DAY, HOUR);
            t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
            return t.getTimeInMillis();
        } catch (Exception e) { return -1; }
    }

    /** 排最近一個還沒通知過的備註日（當天 8 點）。 */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, REQ, new Intent(c, AlarmReceiver.class).setAction(FIRE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        JSONObject n = all(c);
        long now = System.currentTimeMillis(), best = Long.MAX_VALUE;
        for (Iterator<String> it = n.keys(); it.hasNext(); ) {
            String k = it.next();
            if (n.optString(k).trim().isEmpty()) continue;
            long t = at(k);
            if (t > now && t < best) best = t;
        }
        if (best == Long.MAX_VALUE) return;
        try {
            if (Alarms.exactOk(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, pi);
        } catch (Throwable e) {
            am.set(AlarmManager.RTC_WAKEUP, best, pi);
        }
    }

    /** 時間到：把今天的備註跳成通知，再排下一個。 */
    static void fire(Context c) {
        String key = fmt().format(new Date());
        String text = all(c).optString(key, "").trim();
        if (!text.isEmpty()) notify(c, key, text);
        schedule(c);
    }

    static void notify(Context c, String key, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("calnote") == null) {
            NotificationChannel ch = new NotificationChannel("calnote", "行事曆備註", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("備註那天早上 8 點提醒");
            nm.createNotificationChannel(ch);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "calnote") : new Notification.Builder(c);
        String[] d = key.split("-");
        b.setSmallIcon(android.R.drawable.ic_menu_my_calendar)
                .setContentTitle("📅 今天的備註（" + Integer.parseInt(d[1]) + "/" + Integer.parseInt(d[2]) + "）")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(W.open(c, 7101, ""));
        nm.notify(NOTE_BASE + (key.hashCode() & 0xFF), b.build());
    }
}
