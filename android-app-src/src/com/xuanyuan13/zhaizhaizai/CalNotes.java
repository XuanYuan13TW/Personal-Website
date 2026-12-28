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
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 行事曆每天的備註：網頁存在 localStorage zzCalNotes，經 ZZ13App.setCalNotes 同步到這裡，
 * 備註那天整天在通知欄留一則滑不掉的通知，早上 8 點響一次，刪掉備註或過了那天才消失。
 * 開機、更新 App、改時間時由 AlarmReceiver 叫 tick 重新核對。
 */
public class CalNotes {
    static final String FIRE = "com.xuanyuan13.zhaizhaizai.CALNOTE";
    static final String BACK = "com.xuanyuan13.zhaizhaizai.CALNOTE_BACK";   // 被滑掉，放回來
    static final int HOUR = 8, REQ = 7100, NOTE_ID = 8000;   // 避開鬧鐘 7200 和月經日記 7401

    static SharedPreferences p(Context c) { return c.getSharedPreferences("calnotes", Context.MODE_PRIVATE); }

    static JSONObject all(Context c) {
        try { return new JSONObject(p(c).getString("notes", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void save(Context c, String json) {
        try { new JSONObject(json); } catch (Exception e) { return; }
        p(c).edit().putString("notes", json).apply();
        tick(c);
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

    /** 那天 hour 點的時間，24 是隔天 0 點。看不懂的日期回傳 -1。 */
    static long at(String key, int hour) {
        try { return fmt().parse(key).getTime() + hour * 3600000L; } catch (Exception e) { return -1; }
    }

    static String day(long now) { return fmt().format(new Date(now)); }

    /** 排下一次要做事的時間：備註那天 0 點放上通知、8 點響、隔天 0 點收掉。 */
    static void schedule(Context c, long now) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, REQ, new Intent(c, AlarmReceiver.class).setAction(FIRE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        JSONObject n = all(c);
        long best = Long.MAX_VALUE;
        for (Iterator<String> it = n.keys(); it.hasNext(); ) {
            String k = it.next();
            if (get(n, k) == null || at(k, 0) < 0) continue;
            for (int h : new int[]{0, HOUR, 24}) {
                long t = at(k, h);
                if (t > now && t < best) best = t;
            }
        }
        p(c).edit().putLong("due", best == Long.MAX_VALUE ? 0 : best).apply();   // 記下排了什麼時候，關機錯過時補響
        if (best == Long.MAX_VALUE) return;
        try {
            if (Alarms.exactOk(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, pi);
        } catch (Throwable e) {
            am.set(AlarmManager.RTC_WAKEUP, best, pi);
        }
    }

    /** 核對通知欄：今天有備註就放著，沒有就收掉，再排下一次。排好的 8 點已經到了（或那時手機關著）就響一次。 */
    static void tick(Context c) { tick(c, System.currentTimeMillis()); }

    static void tick(Context c, long now) {
        long due = p(c).getLong("due", 0), eight = at(day(now), HOUR);
        show(c, now, due > 0 && due <= eight && now >= eight);
        schedule(c, now);
    }

    /** 放上今天的備註，沒有就收掉。ring：有聲音，不然安靜地放。 */
    static void show(Context c, long now, boolean ring) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        String key = day(now);
        String[] note = get(c, key);
        if (note == null) { nm.cancel(NOTE_ID); return; }
        if (ring) nm.cancel(NOTE_ID);   // 已經安靜地放著的，要拿掉重放才會響
        String ch = ring ? "calnote" : "calnote_day";
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ch) == null) {
            NotificationChannel n = new NotificationChannel(ch, ring ? "行事曆備註" : "行事曆備註（當天常駐）",
                    ring ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
            n.setDescription(ring ? "備註那天早上 8 點提醒" : "備註那天一直留在通知欄，不會出聲");
            if (!ring) { n.setSound(null, null); n.enableVibration(false); }
            nm.createNotificationChannel(n);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, ch) : new Notification.Builder(c);
        String[] d = key.split("-");
        String text = note[1].isEmpty() ? "今天（" + Integer.parseInt(d[1]) + "/" + Integer.parseInt(d[2]) + "）的備註，刪掉備註就會消失" : note[1];
        b.setSmallIcon(android.R.drawable.ic_menu_my_calendar)
                .setContentTitle("📅 " + note[0])
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
                .setContentIntent(W.open(c, 7101, "#cal=" + key))
                // Android 14 起常駐通知也滑得掉，滑掉就放回來
                .setDeleteIntent(PendingIntent.getBroadcast(c, REQ, new Intent(c, AlarmReceiver.class).setAction(BACK),
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        nm.notify(NOTE_ID, b.build());
    }
}
