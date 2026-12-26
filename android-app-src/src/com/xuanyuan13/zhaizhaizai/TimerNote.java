package com.xuanyuan13.zhaizhaizai;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.text.format.DateUtils;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * 碼錶、倒數計時進行中顯示在通知欄，直接按暫停、歸零。
 * 時間由系統的 Chronometer 自己走，App 被關掉也照走，不需要常駐服務。
 * 首頁（App 裡）、桌面小工具、通知用的是同一組碼錶和倒數。
 */
final class TimerNote {
    static final int SW = 7301, CD = 7302;
    static final String CHANNEL = "timer_run";

    /** 照現在的狀態更新通知，再告訴正在前景的首頁。 */
    static void update(Context c) {
        try { notes(c); } catch (Throwable ignored) { }
        MainActivity.pushTimer(c);
    }

    private static void notes(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();

        boolean run = p.getBoolean("sw_run", false);
        long ms = run ? now - p.getLong("sw_base", now) : p.getLong("sw_elapsed", 0);
        if (run || ms > 0) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_timer);
            v.setTextViewText(R.id.nt_label, run ? "碼錶" : "碼錶已暫停");
            v.setChronometer(R.id.nt_time, now - ms, null, run);
            if (!run) v.setTextViewText(R.id.nt_time, DateUtils.formatElapsedTime(ms / 1000));
            v.setTextViewText(R.id.nt_toggle, run ? "暫停" : "繼續");
            v.setViewVisibility(R.id.nt_add, View.GONE);
            v.setOnClickPendingIntent(R.id.nt_toggle, W.action(c, StopwatchWidget.class, StopwatchWidget.TOGGLE, 0, SW));
            v.setOnClickPendingIntent(R.id.nt_reset, W.action(c, StopwatchWidget.class, StopwatchWidget.RESET, 0, SW));
            nm.notify(SW, build(c, nm, v, run, run ? "碼錶計時中" : "碼錶已暫停").build());
        } else nm.cancel(SW);

        run = p.getBoolean("cd_run", false);
        ms = run ? p.getLong("cd_end", now) - now : p.getLong("cd_remain", 0);
        // 只在小工具上加了時間、還沒按開始的不顯示
        if (ms > 0 && (run || p.getBoolean("cd_used", false))) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_timer);
            v.setTextViewText(R.id.nt_label, run ? "倒數計時" : "倒數已暫停");
            v.setChronometerCountDown(R.id.nt_time, true);
            v.setChronometer(R.id.nt_time, now + ms + (run ? 0 : 999), null, run);
            if (!run) v.setTextViewText(R.id.nt_time, DateUtils.formatElapsedTime((ms + 999) / 1000));
            v.setTextViewText(R.id.nt_toggle, run ? "暫停" : "繼續");
            v.setTextViewText(R.id.nt_reset, "重設");
            v.setOnClickPendingIntent(R.id.nt_add, W.action(c, CountdownWidget.class, CountdownWidget.ADD1, 0, CD));
            v.setOnClickPendingIntent(R.id.nt_toggle, W.action(c, CountdownWidget.class, CountdownWidget.TOGGLE, 0, CD));
            v.setOnClickPendingIntent(R.id.nt_reset, W.action(c, CountdownWidget.class, CountdownWidget.RESET, 0, CD));
            Notification.Builder b = build(c, nm, v, run, run ? "倒數計時中" : "倒數計時已暫停");
            if (run && Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(ms + 1000);   // 時間到就收掉，不會走成負數
            nm.notify(CD, b.build());
        } else nm.cancel(CD);
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder build(Context c, NotificationManager nm, RemoteViews v, boolean run, String title) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            if (nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "碼錶、倒數計時進行中", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("計時期間顯示時間和按鈕，不會出聲");
                ch.setShowBadge(false);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(ch);
            }
            b = new Notification.Builder(c, CHANNEL);
        } else b = new Notification.Builder(c).setPriority(Notification.PRIORITY_LOW);
        return b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(v)
                .setCustomBigContentView(v)
                .setOngoing(run)          // 暫停時能滑掉
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .setContentIntent(W.open(c, SW, ""));
    }

    /** 給首頁看的狀態：碼錶走了多久、倒數剩多久（毫秒）。 */
    static String state(Context c) {
        SharedPreferences p = W.prefs(c);
        long now = SystemClock.elapsedRealtime();
        boolean sw = p.getBoolean("sw_run", false), cd = p.getBoolean("cd_run", false);
        try {
            return new JSONObject()
                    .put("sw", new JSONObject().put("run", sw).put("ms", sw ? now - p.getLong("sw_base", now) : p.getLong("sw_elapsed", 0)))
                    .put("cd", new JSONObject().put("run", cd).put("done", p.getBoolean("cd_done", false))
                            .put("ms", Math.max(0, cd ? p.getLong("cd_end", now) - now : p.getLong("cd_remain", 0))))
                    .toString();
        } catch (Exception e) { return "{}"; }
    }
}
