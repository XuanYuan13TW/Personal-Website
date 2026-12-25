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

import java.util.Calendar;
import java.util.TimeZone;

/**
 * 月經日記提醒：網頁（tools/period-diary）經 ZZ13App.setPeriodRemind 傳來
 * {on, before: 提前幾天, time: "HH:MM", next: 預測開始日}，在 next 前 before 天的 time 跳通知。
 * 開機、改時間時由 AlarmReceiver 重新排程。
 */
public class PeriodRemind {
    static final String FIRE = "com.xuanyuan13.zhaizhaizai.PERIOD";
    static final int REQ = 7400, NOTE_ID = 7401;

    static SharedPreferences p(Context c) { return c.getSharedPreferences("period", Context.MODE_PRIVATE); }

    static JSONObject cfg(Context c) {
        try { return new JSONObject(p(c).getString("cfg", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void save(Context c, String json) {
        try { new JSONObject(json); } catch (Exception e) { return; }
        p(c).edit().putString("cfg", json).apply();
        schedule(c);
    }

    static long at(JSONObject o) {
        String next = o.optString("next", "");
        if (!o.optBoolean("on", false) || !next.matches("\\d{4}-\\d{2}-\\d{2}")) return -1;
        try {
            String[] d = next.split("-"), hm = o.optString("time", "09:00").split(":");
            Calendar t = Calendar.getInstance(TimeZone.getTimeZone("Asia/Taipei"));
            t.clear();
            t.set(Integer.parseInt(d[0]), Integer.parseInt(d[1]) - 1, Integer.parseInt(d[2]),
                    Integer.parseInt(hm[0]), hm.length > 1 ? Integer.parseInt(hm[1]) : 0, 0);
            t.add(Calendar.DAY_OF_MONTH, -Math.max(0, o.optInt("before", 2)));
            return t.getTimeInMillis();
        } catch (Exception e) { return -1; }
    }

    static PendingIntent pi(Context c) {
        return PendingIntent.getBroadcast(c, REQ, new Intent(c, AlarmReceiver.class).setAction(FIRE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pi(c);
        am.cancel(pi);
        JSONObject o = cfg(c);
        long t = at(o);
        if (t <= System.currentTimeMillis()) return;
        if (o.optString("next").equals(p(c).getString("done", ""))) return;   // 這次已提醒過
        try {
            if (Alarms.exactOk(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi);
        } catch (Throwable e) {
            am.set(AlarmManager.RTC_WAKEUP, t, pi);
        }
    }

    /** 開機時、重新排程之前呼叫：該提醒的時候手機關著，12 小時內開機就補跳。 */
    static void missed(Context c) {
        JSONObject o = cfg(c);
        long t = at(o);
        if (t > 0 && t <= System.currentTimeMillis() && !o.optString("next").equals(p(c).getString("done", ""))) fire(c);
    }

    static void fire(Context c) {
        JSONObject o = cfg(c);
        String next = o.optString("next", "");
        long t = at(o);
        // 只在排定時間前後 12 小時內才跳，避免設定改過後跳舊的
        if (t < 0 || Math.abs(System.currentTimeMillis() - t) > 12 * 3600_000L) return;
        p(c).edit().putString("done", next).apply();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("period") == null) {
            NotificationChannel ch = new NotificationChannel("period", "月經日記提醒", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("預測月經開始日前提醒");
            nm.createNotificationChannel(ch);
        }
        String[] d = next.split("-");
        int before = Math.max(0, o.optInt("before", 2));
        String title = before == 0 ? "🌸 月經預計今天報到" : "🌸 月經預計 " + before + " 天後報到";
        String text = "預測日 " + Integer.parseInt(d[1]) + "/" + Integer.parseInt(d[2]) + "，記得準備，來了在月經日記按「月經來了」。";
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "period") : new Notification.Builder(c);
        b.setSmallIcon(android.R.drawable.ic_menu_my_calendar)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(W.open(c, NOTE_ID, "tools/period-diary/index.html"));
        nm.notify(NOTE_ID, b.build());
    }
}
