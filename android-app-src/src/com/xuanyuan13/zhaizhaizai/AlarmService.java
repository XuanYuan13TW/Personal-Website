package com.xuanyuan13.zhaizhaizai;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONObject;

/** 鬧鐘響鈴：前景服務播放鈴聲、震動、跳出全螢幕響鈴畫面。
 *  手機正在用時改在螢幕上方跳提示框（AlarmBanner）。
 *  通話中：系統會把鬧鐘聲壓小並從聽筒出來，這裡改指定手機喇叭播放、音量維持設定值、震動加強，
 *  並每秒檢查，通話一結束立刻用正常方式重新大聲響。 */
public class AlarmService extends Service {
    static final String SNOOZE = "com.xuanyuan13.zhaizhaizai.ALARM_SNOOZE";
    static final String DISMISS = "com.xuanyuan13.zhaizhaizai.ALARM_DISMISS";
    static final String CHANNEL = "alarm_ring";
    static final int NOTE_ID = 7100;
    static final long MAX_RING = 30 * 60_000L;   // 最多響 30 分鐘
    static JSONObject current;                   // 響鈴畫面讀取用
    static AlarmService inst;

    MediaPlayer player;
    android.media.audiofx.LoudnessEnhancer boost;
    Vibrator vib;
    AudioManager am;
    AudioFocusRequest focus;
    PowerManager.WakeLock wake;
    final Handler h = new Handler(Looper.getMainLooper());
    int oldVol = -1;
    boolean wasInCall;
    long startAt;
    float ramp = 1f;

    static void start(Context c, JSONObject alarm) {
        Intent i = new Intent(c, AlarmService.class).putExtra("alarm", alarm.toString());
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent == null ? null : intent.getAction();
        inst = this;
        String js = intent == null ? null : intent.getStringExtra("alarm");
        JSONObject al;
        try { al = new JSONObject(js); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        stopRing(false);
        current = al;
        boolean top = AlarmBanner.fits(this);   // 手機正在用：上方跳提示框。鎖定中：全螢幕響鈴畫面
        Notification n = note(al, top);
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTE_ID, n);
        startRing(al);
        if (top && AlarmBanner.show(this, al, new Runnable() { public void run() { snoozeNow(); } }, new Runnable() { public void run() { dismissNow(); } })) {
            sendBroadcast(new Intent(AlarmActivity.CLOSE).setPackage(getPackageName()));   // 上一個鬧鐘的全螢幕畫面還開著就收掉
            watchScreen(true);
        } else full(al, top);
        return START_NOT_STICKY;
    }

    /** 全螢幕響鈴畫面。again：原本用的是安靜的通知，換回會跳出來的那種。 */
    void full(JSONObject al, boolean again) {
        if (again) try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTE_ID, note(al, false)); } catch (Exception ignored) { }
        try { startActivity(new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)); } catch (Exception ignored) { }
    }

    // 提示框跳出來時按了電源鍵：鎖定畫面看不到提示框，改用全螢幕，不然只聽到聲音關不掉
    BroadcastReceiver screenOff;

    void watchScreen(boolean on) {
        if (screenOff != null) { try { unregisterReceiver(screenOff); } catch (Exception ignored) { } screenOff = null; }
        if (!on) return;
        screenOff = new BroadcastReceiver() {
            public void onReceive(Context c, Intent i) {
                JSONObject al = current;
                watchScreen(false);
                AlarmBanner.hide();
                if (al != null) full(al, true);
            }
        };
        registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
    }

    void startRing(JSONObject al) {
        startAt = System.currentTimeMillis();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zz13:alarm");
        wake.acquire(MAX_RING + 60_000);
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        // 鬧鐘音量拉到設定值，響完還原
        oldVol = am.getStreamVolume(AudioManager.STREAM_ALARM);
        applyVolume();
        AudioAttributes attr = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        if (Build.VERSION.SDK_INT >= 26) {
            focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attr)
                    .setOnAudioFocusChangeListener(new AudioManager.OnAudioFocusChangeListener() { public void onAudioFocusChange(int f) { } })
                    .setWillPauseWhenDucked(false).build();
            am.requestAudioFocus(focus);
        }
        ramp = al.optBoolean("ramp") ? 0.15f : 1f;
        wasInCall = inCall();
        play(al, attr);
        vibrate(al.optBoolean("vib", true) || wasInCall);
        h.postDelayed(tick, 1000);
    }

    boolean inCall() {
        int m = am.getMode();
        return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION || m == AudioManager.MODE_CALL_SCREENING;
    }

    /** 倒數計時帶自己的音量，鬧鐘用鬧鐘音量。 */
    int vol() {
        JSONObject al = current;
        return al != null && al.has("vol") ? al.optInt("vol", 100) : Alarms.volume(this);
    }

    void applyVolume() {
        int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
        int want = Math.max(1, Math.round(max * Math.min(100, vol()) / 100f));
        try { am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0); } catch (Exception ignored) { }
    }

    void play(JSONObject al, AudioAttributes attr) {
        try {
            if (boost != null) { boost.release(); boost = null; }
            if (player != null) { player.release(); player = null; }
            player = new MediaPlayer();
            player.setAudioAttributes(attr);
            Alarms.setSource(this, player, al.optString("sound"));
            player.setLooping(true);
            player.prepare();
            if (inCall() && Build.VERSION.SDK_INT >= 28) {
                // 通話中：指定手機喇叭，不要跟通話一起從聽筒小聲出來
                for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS))
                    if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { player.setPreferredDevice(d); break; }
            }
            player.setVolume(ramp, ramp);
            boost = Alarms.boost(player, vol());
            player.start();
        } catch (Exception e) {
            // 鈴聲讀不到就用系統預設鬧鈴
            try {
                player = new MediaPlayer();
                player.setAudioAttributes(attr);
                player.setDataSource(this, android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM));
                player.setLooping(true);
                player.prepare();
                player.start();
            } catch (Exception ignored) { }
        }
    }

    void vibrate(boolean on) {
        if (!on) return;
        vib = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (vib == null || !vib.hasVibrator()) return;
        long[] pat = {0, 800, 400, 800, 400, 1200, 600};
        AudioAttributes va = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createWaveform(pat, 0), va);
        else vib.vibrate(pat, 0, va);
    }

    final Runnable tick = new Runnable() {
        public void run() {
            if (current == null) return;
            if (System.currentTimeMillis() - startAt > MAX_RING) { stopRing(); stopSelf(); return; }
            boolean call = inCall();
            AudioAttributes attr = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            if (call != wasInCall) {
                // 通話開始或結束：重新播放，讓聲音走對的喇叭
                wasInCall = call;
                applyVolume();
                play(current, attr);
                if (call && vib == null) vibrate(true);
            } else if (am.getStreamVolume(AudioManager.STREAM_ALARM) < Math.round(am.getStreamMaxVolume(AudioManager.STREAM_ALARM) * Math.min(100, vol()) / 100f) - 1) {
                applyVolume();   // 被通話或其他程式調小，拉回來
            }
            if (ramp < 1f && player != null) { ramp = Math.min(1f, ramp + 0.03f); player.setVolume(ramp, ramp); }
            h.postDelayed(this, 1000);
        }
    };

    void doSnooze() {
        JSONObject al = current;
        stopRing();
        if (al != null) {
            int min = Math.max(1, al.optInt("snooze", 5));
            long at = System.currentTimeMillis() + min * 60_000L;
            Alarms.setSnooze(this, al.optInt("id"), at);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            Notification.Builder b = builder(this)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("貪睡中，" + Alarms.hm(at) + " 再響")
                    .setContentText(al.optString("label", "鬧鐘"))
                    .setContentIntent(W.open(this, 7003, "tools/alarm/"))
                    .addAction(new Notification.Action.Builder(null, "取消貪睡", cancelSnoozeIntent(this)).build())
                    .setAutoCancel(true);
            nm.notify(NOTE_ID + 1, b.build());
        }
        stopSelf();
    }

    static PendingIntent cancelSnoozeIntent(Context c) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction("com.xuanyuan13.zhaizhaizai.ALARM_CANCEL_SNOOZE");
        return PendingIntent.getBroadcast(c, 7004, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    void stopRing() { stopRing(true); }

    /** close：順便關掉響鈴畫面。換下一個鬧鐘接著響時不關，畫面會自己換內容。 */
    void stopRing(boolean close) {
        h.removeCallbacks(tick);
        watchScreen(false);
        AlarmBanner.hide();
        if (boost != null) { boost.release(); boost = null; }
        if (player != null) { try { player.stop(); } catch (Exception ignored) { } player.release(); player = null; }
        if (vib != null) { vib.cancel(); vib = null; }
        if (am != null) {
            if (oldVol >= 0) try { am.setStreamVolume(AudioManager.STREAM_ALARM, oldVol, 0); } catch (Exception ignored) { }
            if (focus != null && Build.VERSION.SDK_INT >= 26) am.abandonAudioFocusRequest(focus);
        }
        oldVol = -1; focus = null;
        if (wake != null && wake.isHeld()) wake.release();
        wake = null;
        current = null;
        if (close) sendBroadcast(new Intent(AlarmActivity.CLOSE).setPackage(getPackageName()));
    }

    @Override
    public void onDestroy() { stopRing(); if (inst == this) inst = null; super.onDestroy(); }

    static Notification.Builder builder(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
            if (nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "鬧鐘", NotificationManager.IMPORTANCE_HIGH);
                ch.setSound(null, null);   // 鈴聲由服務自己播
                ch.enableVibration(false);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(ch);
            }
            return new Notification.Builder(c, CHANNEL);
        }
        return new Notification.Builder(c).setPriority(Notification.PRIORITY_MAX);
    }

    /** 提示框已經跳在上方時用的通知：只留在通知欄，不再重複跳一次。 */
    static Notification.Builder quiet(Context c) {
        if (Build.VERSION.SDK_INT < 26) return new Notification.Builder(c).setPriority(Notification.PRIORITY_LOW);
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel("alarm_quiet") == null) {
            NotificationChannel ch = new NotificationChannel("alarm_quiet", "鬧鐘（已跳出上方提示框時）", NotificationManager.IMPORTANCE_LOW);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        return new Notification.Builder(c, "alarm_quiet");
    }

    Notification note(JSONObject al, boolean top) {
        PendingIntent full = PendingIntent.getActivity(this, 7005, new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = (top ? quiet(this) : builder(this))
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("cd".equals(al.optString("kind")) ? "⏳ 倒數計時時間到" : "鬧鐘 " + String.format(java.util.Locale.US, "%02d:%02d", al.optInt("h"), al.optInt("m")))
                .setContentText(al.optString("label", "").isEmpty() ? "時間到了" : al.optString("label"))
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(full);
        if (!top) b.setFullScreenIntent(full, true);
        if (al.optInt("snooze", 5) > 0)
            b.addAction(new Notification.Action.Builder(null, "貪睡 " + al.optInt("snooze", 5) + " 分鐘", svc(this, SNOOZE, 7006)).build());
        b.addAction(new Notification.Action.Builder(null, "cd".equals(al.optString("kind")) ? "關閉" : "關閉鬧鐘", svc(this, DISMISS, 7007)).build());
        return b.build();
    }

    /** 響鈴服務開不起來時，改用一般通知提醒。 */
    static void fallback(Context c, JSONObject al) {
        String label = al.optString("label", "");
        Notification n = builder(c).setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("鬧鐘 " + String.format(java.util.Locale.US, "%02d:%02d", al.optInt("h"), al.optInt("m")))
                .setContentText(label.isEmpty() ? "時間到了" : label)
                .setCategory(Notification.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setContentIntent(W.open(c, 7003, "tools/alarm/")).build();
        ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).notify(NOTE_ID + 1, n);
    }

    /** 貪睡、關閉按鈕送廣播給 AlarmReceiver，再交給正在響的服務。 */
    static PendingIntent svc(Context c, String action, int req) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void snoozeNow() { if (inst != null) inst.doSnooze(); }
    static void dismissNow() { if (inst != null) { inst.stopRing(); inst.stopSelf(); } }
}
