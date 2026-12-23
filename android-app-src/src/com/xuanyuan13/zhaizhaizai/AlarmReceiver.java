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
            if (snooze) c.getSharedPreferences("alarms", Context.MODE_PRIVATE).edit().remove("snooze").apply();
            JSONObject al = Alarms.find(c, id);
            if (al != null) {
                // 只響一次的鬧鐘，響完自動關掉
                JSONArray days = al.optJSONArray("days");
                if (!snooze && (days == null || days.length() == 0)) {
                    try {
                        JSONArray list = Alarms.list(c);
                        for (int i = 0; i < list.length(); i++) if (list.optJSONObject(i).optInt("id") == id) list.optJSONObject(i).put("on", false);
                        Alarms.p(c).edit().putString("list", list.toString()).apply();
                    } catch (Exception ignored) { }
                }
                AlarmService.start(c, al);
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
        try { CalNotes.schedule(c); } catch (Throwable ignored) { }
        try { PeriodRemind.schedule(c); } catch (Throwable ignored) { }
    }
}
