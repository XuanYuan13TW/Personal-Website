package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;

/** 鬧鐘資料與排程。
 *  每組鬧鐘：{id, h, m, days:[0..6，0 是週日，空的代表只響一次], on, label, sound, snooze(分鐘，0 不貪睡), vib, ramp}
 *  只排最近的一個，用 setAlarmClock（系統最優先，省電模式也會準時，狀態列會顯示鬧鐘圖示）。 */
final class Alarms {
    static final String FIRE = "com.xuanyuan13.zhaizhaizai.ALARM_FIRE";
    static final String[] SOUNDS = {"ring_piano", "ring_musicbox", "ring_marimba", "ring_guitar", "ring_birds", "ring_edm", "ring_fanfare", "ring_bell", "ring_beep"};

    static SharedPreferences p(Context c) { return c.getSharedPreferences("alarms", Context.MODE_PRIVATE); }

    /** 只留正常的項目。匯入壞掉的設定檔時，一筆壞資料不能讓鬧鐘和小工具一直當掉。 */
    static JSONArray objects(JSONArray a) {
        JSONArray o = new JSONArray();
        for (int i = 0; a != null && i < a.length(); i++) if (a.optJSONObject(i) != null) o.put(a.optJSONObject(i));
        return o;
    }

    static JSONArray list(Context c) {
        try { return objects(new JSONArray(p(c).getString("list", "[]"))); } catch (Exception e) { return new JSONArray(); }
    }

    /** 音量 10～200%。超過 100% 用 LoudnessEnhancer 再放大。 */
    static int volume(Context c) { return p(c).getInt("vol", 80); }

    /** 自己上傳的鈴聲：[{id:"c_….mp3", name}]，檔案在 filesDir/sounds/。 */
    static JSONArray sounds(Context c) {
        try { return objects(new JSONArray(p(c).getString("sounds", "[]"))); } catch (Exception e) { return new JSONArray(); }
    }

    static java.io.File soundFile(Context c, String id) {
        return new java.io.File(new java.io.File(c.getFilesDir(), "sounds"), id);
    }

    static void addSound(Context c, String id, String name) {
        try {
            JSONArray a = sounds(c);
            a.put(new JSONObject().put("id", id).put("name", name));
            p(c).edit().putString("sounds", a.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** 刪掉自訂鈴聲，用到它的鬧鐘改回晨光鋼琴。 */
    static void removeSound(Context c, String id) {
        if (id == null || !id.startsWith("c_") || id.contains("/")) return;
        soundFile(c, id).delete();
        JSONArray a = sounds(c), keep = new JSONArray();
        for (int i = 0; i < a.length(); i++) if (!id.equals(a.optJSONObject(i).optString("id"))) keep.put(a.optJSONObject(i));
        JSONArray list = list(c);
        try { for (int i = 0; i < list.length(); i++) if (id.equals(list.optJSONObject(i).optString("sound"))) list.optJSONObject(i).put("sound", "ring_piano"); } catch (Exception ignored) { }
        p(c).edit().putString("sounds", keep.toString()).putString("list", list.toString()).apply();
    }

    /** 播放器設定鈴聲來源（內建或自訂）。 */
    static void setSource(Context c, android.media.MediaPlayer mp, String name) throws java.io.IOException {
        if (name != null && name.startsWith("c_") && !name.contains("/")) {
            java.io.File f = soundFile(c, name);
            if (f.exists()) { mp.setDataSource(f.getAbsolutePath()); return; }
            name = "ring_piano";
        }
        if ("notify".equals(name)) { mp.setDataSource(c, android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION)); return; }
        mp.setDataSource(c, soundUri(c, name));
    }

    /** 超過 100% 的部分用 LoudnessEnhancer 加大（最多 +12 dB）。 */
    static android.media.audiofx.LoudnessEnhancer boost(android.media.MediaPlayer mp, int vol) {
        if (vol <= 100) return null;
        try {
            android.media.audiofx.LoudnessEnhancer le = new android.media.audiofx.LoudnessEnhancer(mp.getAudioSessionId());
            le.setTargetGain((vol - 100) * 12);
            le.setEnabled(true);
            return le;
        } catch (Throwable t) { return null; }
    }

    /** 網頁存進來的設定：{alarms:[...], vol}。 */
    static void save(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json);
            JSONArray a = o.optJSONArray("alarms");
            SharedPreferences.Editor e = p(c).edit();
            if (a != null) e.putString("list", objects(a).toString());
            if (o.has("cdSound")) e.putString("cd_sound", o.optString("cdSound", "notify"));
            if (o.has("cdVol")) e.putInt("cd_vol", Math.max(10, Math.min(200, o.optInt("cdVol", 100))));
            if (o.has("cdMute")) e.putBoolean("cd_mute", o.optBoolean("cdMute", false));
            if (o.has("banner")) e.putBoolean("banner", o.optBoolean("banner", true));
            if (o.has("pin")) e.putBoolean("pin", o.optBoolean("pin", true));
            if (o.has("vol")) e.putInt("vol", Math.max(10, Math.min(200, o.optInt("vol", 80))));
            e.apply();
            // 改了設定，原本的貪睡就取消（避免響到已刪除的鬧鐘）
            JSONObject sn = snooze(c);
            if (sn != null && find(c, sn.optInt("id")) == null) {
                p(c).edit().remove("snooze").apply();
                ((android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(AlarmService.NOTE_ID + 1);
            }
            dropOldSkips(c);
        } catch (Exception ignored) { }
        schedule(c);
    }

    static JSONObject find(Context c, int id) {
        JSONArray a = list(c);
        for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i).optInt("id") == id) return a.optJSONObject(i);
        return null;
    }

    static JSONObject snooze(Context c) {
        try { String s = p(c).getString("snooze", null); return s == null ? null : new JSONObject(s); } catch (Exception e) { return null; }
    }

    static void setSnooze(Context c, int id, long at) {
        try { p(c).edit().putString("snooze", new JSONObject().put("id", id).put("at", at).toString()).apply(); } catch (Exception ignored) { }
        schedule(c);
    }

    static void clearSnooze(Context c) { p(c).edit().remove("snooze").apply(); schedule(c); }

    /** 這組鬧鐘下一次響的時間（毫秒），關閉的回傳 0。 */
    static long nextOf(JSONObject a, long now) { return nextOf(a, now, 0); }

    /** skip：被「跳過這次」的那一次響鈴時間，算下一次時略過它。 */
    static long nextOf(JSONObject a, long now, long skip) {
        if (a == null || !a.optBoolean("on", true)) return 0;
        JSONArray days = a.optJSONArray("days");
        Calendar t = Calendar.getInstance();
        t.setTimeInMillis(now);
        t.set(Calendar.HOUR_OF_DAY, a.optInt("h"));
        t.set(Calendar.MINUTE, a.optInt("m"));
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        for (int k = 0; k < 15; k++) {   // 跳過這次後最遠會排到兩週後
            if (t.getTimeInMillis() > now) {
                long at = t.getTimeInMillis();
                if (days == null || days.length() == 0) return at == skip ? 0 : at;
                int wd = t.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY;
                for (int i = 0; i < days.length(); i++) if (days.optInt(i) == wd && at != skip) return at;
            }
            t.add(Calendar.DAY_OF_MONTH, 1);
        }
        return 0;
    }

    // ===== 跳過這次：skips = {"鬧鐘id": 被跳過的那次時間} =====
    static JSONObject skips(Context c) {
        try { return new JSONObject(p(c).getString("skips", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static long skipOf(Context c, int id) { return skips(c).optLong(String.valueOf(id), 0); }

    static void skip(Context c, int id, long at) {
        try {
            JSONObject s = skips(c).put(String.valueOf(id), at);
            p(c).edit().putString("skips", s.toString()).putInt("skip_last", id).apply();
        } catch (Exception ignored) { }
        schedule(c);
    }

    static void unskip(Context c, int id) {
        JSONObject s = skips(c);
        s.remove(String.valueOf(id));
        p(c).edit().putString("skips", s.toString()).remove("skip_last").apply();
        schedule(c);
    }

    /** 鬧鐘刪掉、關掉或改了時間：之前按的「跳過這次」就不算了，不然重新打開也不會響。 */
    static void dropOldSkips(Context c) {
        JSONObject s = skips(c);
        long now = System.currentTimeMillis();
        java.util.List<String> gone = new java.util.ArrayList<>();
        for (java.util.Iterator<String> it = s.keys(); it.hasNext(); ) {
            String k = it.next();
            JSONObject a = null;
            try { a = find(c, Integer.parseInt(k)); } catch (Exception ignored) { }
            if (s.optLong(k) > now && nextOf(a, now, 0) != s.optLong(k)) gone.add(k);
        }
        if (gone.isEmpty()) return;
        for (String k : gone) s.remove(k);
        SharedPreferences.Editor e = p(c).edit().putString("skips", s.toString());
        if (!s.has(String.valueOf(p(c).getInt("skip_last", -1)))) e.remove("skip_last");
        e.apply();
    }

    /** 被跳過的那次時間已經過了：清掉紀錄，只響一次的鬧鐘順便關掉。 */
    static void cleanSkips(Context c) {
        JSONObject s = skips(c);
        long now = System.currentTimeMillis();
        boolean changed = false;
        JSONArray list = list(c);
        java.util.Iterator<String> it = s.keys();
        java.util.List<String> gone = new java.util.ArrayList<>();
        while (it.hasNext()) { String k = it.next(); if (s.optLong(k) <= now) gone.add(k); }
        for (String k : gone) {
            s.remove(k);
            changed = true;
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.optJSONObject(i);
                JSONArray d = o.optJSONArray("days");
                if (String.valueOf(o.optInt("id")).equals(k) && (d == null || d.length() == 0)) try { o.put("on", false); } catch (Exception ignored) { }
            }
        }
        if (changed) {
            SharedPreferences.Editor e = p(c).edit().putString("skips", s.toString()).putString("list", list.toString());
            if (!s.has(String.valueOf(p(c).getInt("skip_last", -1)))) e.remove("skip_last");
            e.apply();
        }
    }

    /** {id, at, snooze}，沒有鬧鐘回傳 null。 */
    static long[] next(Context c) {
        cleanSkips(c);
        long now = System.currentTimeMillis(), best = 0, bestId = -1, isSnooze = 0;
        JSONArray a = list(c);
        JSONObject sk = skips(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            long t = nextOf(o, now, sk.optLong(String.valueOf(o.optInt("id")), 0));
            if (t > 0 && (best == 0 || t < best)) { best = t; bestId = o.optInt("id"); }
        }
        JSONObject sn = snooze(c);
        if (sn != null) {
            long t = sn.optLong("at");
            if (t > now - 60_000 && (best == 0 || t <= best)) { best = Math.max(t, now + 1000); bestId = sn.optInt("id"); isSnooze = 1; }
        }
        return best == 0 ? null : new long[]{bestId, best, isSnooze};
    }

    static PendingIntent fireIntent(Context c, long id, boolean snooze) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(FIRE);
        i.putExtra("id", (int) id).putExtra("snooze", snooze);
        return PendingIntent.getBroadcast(c, 7001, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long[] n = next(c);
        if (am != null) {
            if (n == null) am.cancel(fireIntent(c, 0, false));
            else {
                PendingIntent show = W.open(c, 7002, "tools/alarm/");
                try {
                    am.setAlarmClock(new AlarmManager.AlarmClockInfo(n[1], show), fireIntent(c, n[0], n[2] == 1));
                } catch (SecurityException e) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n[1], fireIntent(c, n[0], n[2] == 1));
                }
            }
        }
        try { AlarmWidget.refresh(c); } catch (Throwable ignored) { }
        try { pinNote(c, n); } catch (Throwable ignored) { }
    }

    static boolean pinned(Context c) { return p(c).getBoolean("pin", true); }

    static final int PIN_ID = 7200;
    static final String SKIP = "com.xuanyuan13.zhaizhaizai.ALARM_SKIP";
    static final String UNSKIP = "com.xuanyuan13.zhaizhaizai.ALARM_UNSKIP";

    /** 通知欄常駐「下一個鬧鐘」，鬧鐘頁可以關掉。過午夜更新「今天/明天」。 */
    static void pinNote(Context c, long[] n) {
        android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        int lastSkip = p(c).getInt("skip_last", -1);
        long lastAt = lastSkip < 0 ? 0 : skipOf(c, lastSkip);
        if (!pinned(c) || (n == null && lastAt == 0)) { nm.cancel(PIN_ID); return; }
        android.app.Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            if (nm.getNotificationChannel("alarm_next") == null) {
                android.app.NotificationChannel ch = new android.app.NotificationChannel("alarm_next", "下一個鬧鐘", android.app.NotificationManager.IMPORTANCE_LOW);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
            b = new android.app.Notification.Builder(c, "alarm_next");
        } else b = new android.app.Notification.Builder(c).setPriority(android.app.Notification.PRIORITY_LOW);
        JSONObject a = n == null ? null : find(c, (int) n[0]);
        String label = a == null ? "" : a.optString("label", "");
        String skipped = lastAt > 0 ? "已跳過 " + when(lastAt) : "";
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(n == null ? "沒有接下來的鬧鐘" : "下一個鬧鐘 " + when(n[1]) + (n[2] == 1 ? "（貪睡中）" : ""))
                .setContentText(skipped.isEmpty() ? (label.isEmpty() ? "點這裡管理鬧鐘" : label) : skipped + (label.isEmpty() ? "" : "・" + label))
                .setOngoing(true)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setContentIntent(W.open(c, 7201, "tools/alarm/"))
                // Android 14 起「全部清除」也能滑掉常駐通知，被清掉就馬上補回來
                .setDeleteIntent(android.app.PendingIntent.getBroadcast(c, 7202,
                        new android.content.Intent(c, AlarmReceiver.class).setAction("com.xuanyuan13.zhaizhaizai.ALARM_REPIN"),
                        android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE));
        // 跳過這次：下一個是貪睡就取消貪睡，否則略過這一次；跳過後可以復原
        if (n != null) {
            Intent sk = new Intent(c, AlarmReceiver.class).setAction(n[2] == 1 ? "com.xuanyuan13.zhaizhaizai.ALARM_CANCEL_SNOOZE" : SKIP)
                    .putExtra("id", (int) n[0]).putExtra("at", n[1]);
            b.addAction(new android.app.Notification.Action.Builder(null, n[2] == 1 ? "取消貪睡" : "跳過這次",
                    PendingIntent.getBroadcast(c, 7203, sk, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
        }
        if (lastAt > 0) {
            Intent un = new Intent(c, AlarmReceiver.class).setAction(UNSKIP).putExtra("id", lastSkip);
            b.addAction(new android.app.Notification.Action.Builder(null, "復原跳過",
                    PendingIntent.getBroadcast(c, 7204, un, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
        }
        android.app.Notification note = b.build();
        note.flags |= android.app.Notification.FLAG_NO_CLEAR | android.app.Notification.FLAG_ONGOING_EVENT;
        nm.notify(PIN_ID, note);
        W.scheduleMidnight(c, AlarmReceiver.class, "com.xuanyuan13.zhaizhaizai.ALARM_REFRESH");
    }

    static boolean exactOk(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am == null || am.canScheduleExactAlarms();
    }

    static String hm(long at) {
        Calendar t = Calendar.getInstance();
        t.setTimeInMillis(at);
        return String.format(Locale.US, "%02d:%02d", t.get(Calendar.HOUR_OF_DAY), t.get(Calendar.MINUTE));
    }

    static final String[] WEEK = {"日", "一", "二", "三", "四", "五", "六"};

    /** 「今天 07:30」「明天 07:30」「週三 07:30」。 */
    static String when(long at) {
        Calendar t = Calendar.getInstance(), now = Calendar.getInstance();
        t.setTimeInMillis(at);
        int dd = (int) ((day0(t) - day0(now)) / 86_400_000L);
        String d = dd == 0 ? "今天" : dd == 1 ? "明天" : "週" + WEEK[t.get(Calendar.DAY_OF_WEEK) - 1];
        return d + " " + hm(at);
    }

    static long day0(Calendar c) {
        Calendar x = (Calendar) c.clone();
        x.set(Calendar.HOUR_OF_DAY, 12); x.set(Calendar.MINUTE, 0); x.set(Calendar.SECOND, 0); x.set(Calendar.MILLISECOND, 0);
        return x.getTimeInMillis();
    }

    /** 「還有 6 小時 12 分」。 */
    static String left(long at) {
        long m = Math.max(0, (at - System.currentTimeMillis() + 59_999) / 60_000);
        long h = m / 60;
        return "還有 " + (h > 0 ? h + " 小時 " : "") + (m % 60) + " 分";
    }

    static int soundRes(Context c, String name) {
        int r = c.getResources().getIdentifier(name == null ? "" : name, "raw", c.getPackageName());
        return r != 0 ? r : R.raw.ring_piano;
    }

    static Uri soundUri(Context c, String name) {
        return Uri.parse("android.resource://" + c.getPackageName() + "/" + soundRes(c, name));
    }
}
