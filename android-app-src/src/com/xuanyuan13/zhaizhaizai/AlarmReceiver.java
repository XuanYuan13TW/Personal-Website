package com.xuanyuan13.zhaizhaizai;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

/** 鬧鐘時間到、開機、改時間時收到廣播。 */
public class AlarmReceiver extends BroadcastReceiver {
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
        if (CalNotes.FIRE.equals(a)) { CalNotes.fire(c); return; }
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
        try { CalNotes.missed(c); CalNotes.schedule(c); } catch (Throwable ignored) { }
        try { PeriodRemind.missed(c); PeriodRemind.schedule(c); } catch (Throwable ignored) { }
    }
}
