package com.xuanyuan13.zhaizhaizai;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

/** 鬧鐘時間到、開機、改時間時收到廣播。 */
public class AlarmReceiver extends BroadcastReceiver {
    static final String REDRAW = "com.xuanyuan13.zhaizhaizai.REDRAW";

    /**
     * 更新 App 後重畫全部小工具。桌面收到「App 換版」有時比我們晚，會把剛畫好的換回空白的初始版面，
     * 所以馬上畫一次，之後 3、8 秒和 20 秒、2 分鐘再各畫一次。
     */
    private void redrawAfterUpdate(final Context c) {
        MainActivity.refreshWidgets(c);
        android.app.AlarmManager am = (android.app.AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = android.os.SystemClock.elapsedRealtime();
        int[] later = {20, 120};
        for (int i = 0; am != null && i < later.length; i++) {
            android.app.PendingIntent pi = W.action(c, AlarmReceiver.class, REDRAW, i, 7400 + i);
            try {
                if (Alarms.exactOk(c)) am.setExactAndAllowWhileIdle(android.app.AlarmManager.ELAPSED_REALTIME_WAKEUP, now + later[i] * 1000L, pi);
                else am.setAndAllowWhileIdle(android.app.AlarmManager.ELAPSED_REALTIME_WAKEUP, now + later[i] * 1000L, pi);
            } catch (Throwable ignored) { }
        }
        final PendingResult wait = goAsync();   // 讓系統等一下再收掉程式
        android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());
        h.postDelayed(new Runnable() { public void run() { MainActivity.refreshWidgets(c); } }, 3000);
        h.postDelayed(new Runnable() { public void run() {
            try { MainActivity.refreshWidgets(c); } finally { if (wait != null) wait.finish(); }
        } }, 8000);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (Alarms.FIRE.equals(a)) {
            int id = intent.getIntExtra("id", -1);
            boolean snooze = intent.getBooleanExtra("snooze", false);
            if (snooze) {
                c.getSharedPreferences("alarms", Context.MODE_PRIVATE).edit().remove("snooze").apply();
                // 「貪睡中」的通知已經過時，收掉
                ((android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(AlarmService.NOTE_ID + 1);
            }
            JSONObject al = Alarms.find(c, id);
            if (al != null) {
                // 只響一次的鬧鐘，響完自動關掉。同一分鐘設了兩個時只會響一次，另一個也要一起關，不然明天又響
                if (!snooze) {
                    try {
                        JSONArray list = Alarms.list(c);
                        for (int i = 0; i < list.length(); i++) {
                            JSONObject o = list.optJSONObject(i);
                            JSONArray days = o.optJSONArray("days");
                            boolean same = o.optInt("id") == id || (o.optInt("h") == al.optInt("h") && o.optInt("m") == al.optInt("m") && Alarms.skipOf(c, o.optInt("id")) == 0);
                            if (same && (days == null || days.length() == 0)) o.put("on", false);
                        }
                        Alarms.p(c).edit().putString("list", list.toString()).apply();
                    } catch (Exception ignored) { }
                }
                try { AlarmService.start(c, al); }
                catch (Throwable e) {   // 系統不讓背景啟動響鈴服務時，至少跳通知和響一聲，也不要影響下一個鬧鐘
                    CountdownWidget.playOnce(c, Alarms.volume(c));
                    AlarmService.fallback(c, al);
                }
            }
            Alarms.schedule(c);
            return;
        }
        if (REDRAW.equals(a)) { MainActivity.refreshWidgets(c); return; }
        if (CalNotes.FIRE.equals(a)) {
            CalNotes.tick(c);
            try { CalendarWidget.renderAll(c); } catch (Throwable ignored) { }
            return;
        }
        if (CalNotes.BACK.equals(a)) { CalNotes.show(c, System.currentTimeMillis(), false); return; }
        if (DayOff.FIRE.equals(a)) { DayOff.fire(c, goAsync()); return; }
        if (PeriodRemind.FIRE.equals(a)) { PeriodRemind.fire(c); return; }
        if (Alarms.SKIP.equals(a)) { Alarms.skip(c, intent.getIntExtra("id", -1), intent.getLongExtra("at", 0)); return; }
        if (Alarms.UNSKIP.equals(a)) { Alarms.unskip(c, intent.getIntExtra("id", -1)); return; }
        if (AlarmService.SNOOZE.equals(a)) { AlarmService.snoozeNow(); return; }
        if (AlarmService.DISMISS.equals(a)) { AlarmService.dismissNow(); return; }
        if ("com.xuanyuan13.zhaizhaizai.ALARM_CANCEL_SNOOZE".equals(a)) {
            Alarms.clearSnooze(c);
            ((android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(AlarmService.NOTE_ID + 1);
            return;
        }
        // 開機、更新 App、改時間或時區：重新排程
        Alarms.schedule(c);
        try {
            W.syncBoot(c);
            W.noteClock(c);
            CountdownWidget.reschedule(c);
            CountdownWidget.render(c);
            StopwatchWidget.render(c);
        } catch (Throwable ignored) { }
        // 該提醒的時候手機關著：先補跳，再排下一個
        try { CalNotes.tick(c); } catch (Throwable ignored) { }
        try { PeriodRemind.missed(c); PeriodRemind.schedule(c); } catch (Throwable ignored) { }
        try { DayOff.start(c); } catch (Throwable ignored) { }
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) redrawAfterUpdate(c);
    }
}
