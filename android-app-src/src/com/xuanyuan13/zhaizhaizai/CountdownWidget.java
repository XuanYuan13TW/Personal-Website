package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;

/** 倒數計時小工具：+30秒、+1分、+5分、+10分，開始、暫停、重設，時間到跳通知響鈴。 */
public class CountdownWidget extends AppWidgetProvider {
    static final String P = "com.xuanyuan13.zhaizhaizai.CD_";
    static final String TOGGLE = P + "TOGGLE", RESET = P + "RESET", DONE = P + "DONE", START = P + "START";
    static final String ADD30S = P + "ADD30S", ADD1 = P + "ADD1", ADD5 = P + "ADD5", ADD10 = P + "ADD10";
    static final String CHANNEL = "timer_silent";   // 3.9 起通知不帶聲音，聲音由 playOnce 依音量播放

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { render(c); }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        if (a == null || !a.startsWith(P)) return;
        W.syncBoot(c);
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("cd_run", false);
        long remain = running ? p.getLong("cd_end", now) - now : p.getLong("cd_remain", 0);
        long add = ADD30S.equals(a) ? 30000 : ADD1.equals(a) ? 60000 : ADD5.equals(a) ? 300000 : ADD10.equals(a) ? 600000 : 0;
        SharedPreferences.Editor e = p.edit();
        if (add > 0) {
            remain = Math.min(Math.max(0, remain) + add, 99L * 3600000);
            if (running) { e.putLong("cd_end", now + remain); schedule(c, now + remain); }
            else { e.putLong("cd_remain", remain); if (p.getLong("cd_remain", 0) <= 0) e.putBoolean("cd_used", false); }
            e.putBoolean("cd_done", false);
        } else if (START.equals(a)) {   // 首頁輸入時間後按開始
            remain = Math.min(intent.getLongExtra("ms", 0), 100L * 3600000);
            if (remain <= 0) return;
            e.putBoolean("cd_run", true).putLong("cd_end", now + remain).putBoolean("cd_done", false).putBoolean("cd_used", true);
            schedule(c, now + remain);
            clearDone(c);
        } else if (TOGGLE.equals(a)) {
            if (running) {
                e.putBoolean("cd_run", false).putLong("cd_remain", Math.max(0, remain));
                cancel(c);
            } else if (remain > 0) {
                e.putBoolean("cd_run", true).putLong("cd_end", now + remain).putBoolean("cd_done", false).putBoolean("cd_used", true);
                schedule(c, now + remain);
                clearDone(c);
            }
        } else if (RESET.equals(a)) {
            if (AlarmService.current != null && "cd".equals(AlarmService.current.optString("kind"))) AlarmService.dismissNow();
            e.putBoolean("cd_run", false).putLong("cd_remain", 0).putBoolean("cd_done", false);
            cancel(c);
            clearDone(c);
        } else if (DONE.equals(a)) {
            if (!running) return;
            cancel(c);   // 首頁自己數到 0 時，系統排的那個就不用了
            e.putBoolean("cd_run", false).putLong("cd_remain", 0).putBoolean("cd_done", true);
            ring(c);
        }
        e.apply();
        W.noteClock(c);
        render(c);
    }

    /** 時間到：靜音只震動，系統通知音響一次，選鈴聲就持續響到按關閉。音量用首頁倒數計時卡設定的值。 */
    static void ring(Context c) {
        android.content.SharedPreferences p = Alarms.p(c);
        String snd = p.getString("cd_sound", "notify");
        int vol = p.getInt("cd_vol", 100);
        if (p.getBoolean("cd_mute", false)) { notifyDone(c, true); return; }
        if ("notify".equals(snd)) { notifyDone(c, false); playOnce(c, vol); return; }
        try {
            java.util.Calendar t = java.util.Calendar.getInstance();
            org.json.JSONObject al = new org.json.JSONObject().put("id", -1).put("kind", "cd")
                    .put("h", t.get(java.util.Calendar.HOUR_OF_DAY)).put("m", t.get(java.util.Calendar.MINUTE))
                    .put("label", "倒數計時結束").put("sound", snd).put("snooze", 0).put("vib", true).put("vol", vol);
            AlarmService.start(c, al);
        } catch (Exception e) {
            notifyDone(c, false); playOnce(c, vol);
        }
    }

    static android.media.MediaPlayer once;

    /** 系統通知音用設定的音量播一次。 */
    static synchronized void playOnce(Context c, int vol) {
        try {
            if (once != null) { once.release(); once = null; }
            final android.media.MediaPlayer mp = new android.media.MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            mp.setDataSource(c, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
            mp.prepare();
            float v = Math.max(0.1f, Math.min(1f, vol / 100f));
            mp.setVolume(v, v);
            final android.media.audiofx.LoudnessEnhancer le = Alarms.boost(mp, vol);
            mp.setOnCompletionListener(new android.media.MediaPlayer.OnCompletionListener() {
                public void onCompletion(android.media.MediaPlayer m) { if (le != null) le.release(); m.release(); if (once == m) once = null; }
            });
            mp.start();
            once = mp;
        } catch (Exception ignored) { }
    }

    /** 重新開始或重設時，收掉上一次的「時間到！」。 */
    static void clearDone(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(13);
    }

    static PendingIntent donePi(Context c) {
        return W.action(c, CountdownWidget.class, DONE, 0, 299);
    }

    static void schedule(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = donePi(c);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        else am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
    }

    /** 更新 App 或開機後，系統排好的時間到提醒會不見，還在倒數就重排。 */
    static void reschedule(Context c) {
        SharedPreferences p = W.prefs(c);
        if (p.getBoolean("cd_run", false)) schedule(c, p.getLong("cd_end", 0));
    }

    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(donePi(c));
    }

    @SuppressWarnings("deprecation")
    static void notifyDone(Context c, boolean vibrateOnly) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            try { nm.deleteNotificationChannel("timer"); } catch (Exception ignored) { }
            if (nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "倒數計時", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("倒數計時小工具時間到的提醒");
                ch.enableVibration(true);
                ch.setVibrationPattern(new long[]{0, 400, 200, 400, 200, 400});
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH)
                    .setVibrate(new long[]{0, 400, 200, 400, 200, 400});
        }
        if (vibrateOnly) b.setSubText("靜音");
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("時間到！")
                .setContentText("倒數計時結束了")
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_ALARM)
                .setContentIntent(W.open(c, 20, ""));
        try { nm.notify(13, b.build()); } catch (SecurityException ignored) { }
    }

    static RemoteViews fill(Context c, int layout, int id, long now, long remain, boolean running, boolean done) {
        Px v = new Px(c, layout);
        apply(c, v, id, now, remain, running, done);
        return v.done();
    }

    static void apply(Context c, RemoteViews v, int id, long now, long remain, boolean running, boolean done) {
        // 系統晚一點才送來「時間到」時，先停在 00:00，不要倒數成負數
        if (running && remain <= 0) { running = false; remain = 0; }
        v.setChronometerCountDown(R.id.cd_time, true);
        // 倒數用的基準時間是「結束那一刻」，暫停時固定顯示剩餘時間
        v.setChronometer(R.id.cd_time, now + Math.max(0, remain) + (running ? 0 : 999), null, running);
        // 暫停或時間到時寫死文字，不然桌面重畫時會從結束那一刻繼續算，變成 -00:53 這種負數
        if (!running) v.setTextViewText(R.id.cd_time, android.text.format.DateUtils.formatElapsedTime((Math.max(0, remain) + 999) / 1000));
        v.setTextColor(R.id.cd_time, T.col(c, done ? 0xFFF1C40F : 0xFFFFFFFF));
        v.setTextViewText(R.id.cd_title, done ? "時間到！" : "倒數計時");
        v.setTextViewText(R.id.cd_toggle, running ? "暫停" : "開始");
        v.setOnClickPendingIntent(R.id.cd_toggle, W.action(c, CountdownWidget.class, TOGGLE, id, 200));
        v.setOnClickPendingIntent(R.id.cd_reset, W.action(c, CountdownWidget.class, RESET, id, 201));
        v.setOnClickPendingIntent(R.id.cd_add30s, W.action(c, CountdownWidget.class, ADD30S, id, 202));
        v.setOnClickPendingIntent(R.id.cd_add1, W.action(c, CountdownWidget.class, ADD1, id, 203));
        v.setOnClickPendingIntent(R.id.cd_add5, W.action(c, CountdownWidget.class, ADD5, id, 204));
        v.setOnClickPendingIntent(R.id.cd_add10, W.action(c, CountdownWidget.class, ADD10, id, 205));
    }

    static void render(Context c) {
        W.syncBoot(c);
        TimerNote.update(c);
        try { TimerComboWidget.renderAll(c); } catch (Throwable ignored) { }
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean running = p.getBoolean("cd_run", false);
        long remain = running ? p.getLong("cd_end", now) - now : p.getLong("cd_remain", 0);
        boolean done = p.getBoolean("cd_done", false);
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, CountdownWidget.class)) {
            RemoteViews full = fill(c, R.layout.widget_countdown, id, now, remain, running, done);
            if (Build.VERSION.SDK_INT >= 31) {
                // 縮矮時改用兩列的版面
                java.util.Map<android.util.SizeF, RemoteViews> m = new android.util.ArrayMap<>();
                m.put(new android.util.SizeF(150f, 60f), fill(c, R.layout.widget_countdown_small, id, now, remain, running, done));
                m.put(new android.util.SizeF(100f, 145f), fill(c, R.layout.widget_countdown_narrow, id, now, remain, running, done));
                m.put(new android.util.SizeF(200f, 145f), full);
                mgr.updateAppWidget(id, new RemoteViews(m));
            } else mgr.updateAppWidget(id, full);
        }
    }
}
