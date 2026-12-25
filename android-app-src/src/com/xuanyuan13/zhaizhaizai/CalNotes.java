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
    static final int HOUR = 8, REQ = 7100, NOTE_BASE = 8000;   // 通知編號 8000～8255，避開鬧鐘 7200 和月經日記 7401

    static SharedPreferences p(Context c) { return c.getSharedPreferences("calnotes", Context.MODE_PRIVATE); }

    static JSONObject all(Context c) {
        try { return new JSONObject(p(c).getString("notes", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void save(Context c, String json) {
        try { new JSONObject(json); } catch (Exception e) { return; }
        p(c).edit().putString("notes", json).apply();
        schedule(c);
        try { CalendarWidget.renderAll(c); } catch (Throwable ignored) { }
    }

    /** 備註 {t: 標題, b: 內容}；舊版是純文字，第一行當標題。回傳 {標題, 內容}，沒有就 null。 */
    static String[] get(Context c, String key) { return get(all(c), key); }

    static String[] get(JSONObject n, String key) {
        Object v = n.opt(key);
        if (v instanceof JSONObject) {
            String t = ((JSONObject) v).optString("t", "").trim();
            return t.isEmpty() ? null : new String[]{t, ((JSONObject) v).optString("b", "").trim()};
        }
        if (v instanceof String && !((String) v).trim().isEmpty()) {
            String s = ((String) v).trim();
            int i = s.indexOf('\n');
            return i < 0 ? new String[]{s, ""} : new String[]{s.substring(0, i).trim(), s.substring(i + 1).trim()};
        }
        return null;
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
            if (get(n, k) == null) continue;
            long t = at(k);
            if (t > now && t < best) best = t;
        }
        p(c).edit().putLong("due", best == Long.MAX_VALUE ? 0 : best).apply();   // 記下排了哪天，關機錯過時補跳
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
        String[] note = get(c, key);
        if (note != null) notify(c, key, note[0], note[1]);
        schedule(c);
    }

    /** 開機時、重新排程之前呼叫：排好的是今天 8 點，但那時手機關著，現在補跳。 */
    static void missed(Context c) {
        long due = p(c).getLong("due", 0);
        if (due > 0 && due <= System.currentTimeMillis() && due == at(fmt().format(new Date()))) fire(c);
    }

    static void notify(Context c, String key, String title, String text) {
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
                .setContentTitle("📅 " + title)
                .setContentText(text.isEmpty() ? "今天（" + Integer.parseInt(d[1]) + "/" + Integer.parseInt(d[2]) + "）的備註" : text)
                .setStyle(new Notification.BigTextStyle().bigText(text.isEmpty() ? "今天（" + Integer.parseInt(d[1]) + "/" + Integer.parseInt(d[2]) + "）的備註" : text))
                .setAutoCancel(true)
                .setContentIntent(W.open(c, 7101, "#cal=" + key));
        nm.notify(NOTE_BASE + (key.hashCode() & 0xFF), b.build());
    }
}
