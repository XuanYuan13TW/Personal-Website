package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

import org.json.JSONObject;

/** 鬧鐘響鈴畫面：鎖定畫面上也會亮起來，大大的貪睡和關閉按鈕。 */
public class AlarmActivity extends Activity {
    static final String CLOSE = "com.xuanyuan13.zhaizhaizai.ALARM_CLOSE_UI";

    final BroadcastReceiver closer = new BroadcastReceiver() {
        public void onReceive(Context c, Intent i) { finish(); }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        JSONObject al = AlarmService.current;
        if (al == null) { finish(); return; }
        AlarmBanner.hide();   // 從通知點進來：這裡有一樣的按鈕，上方提示框收掉

        float dp = getResources().getDisplayMetrics().density;
        int bg = T.bg(this), text = T.col(this, 0xFFFFFFFF), gold = T.col(this, 0xFFF5DEB3), shade = T.col(this, 0xFF1B1B1B);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        if (T.normal(this)) root.setBackground(new AlarmBanner.Geo(bg, gold, dp)); else root.setBackgroundColor(bg);
        root.setPadding((int) (24 * dp), (int) (90 * dp), (int) (24 * dp), (int) (48 * dp));

        TextView title = new TextView(this);
        title.setText("cd".equals(al.optString("kind")) ? "⏳ 倒數計時" : "⏰ 鬧鐘");
        title.setTextColor(gold);
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("HH:mm");
        clock.setFormat24Hour("HH:mm");
        clock.setTextColor(text);
        clock.setTextSize(88);
        clock.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        clock.setGravity(Gravity.CENTER);
        root.addView(clock);

        TextView label = new TextView(this);
        String lb = al.optString("label", "");
        label.setText(lb.isEmpty() ? "時間到了" : lb);
        label.setTextColor(text);
        label.setTextSize(22);
        label.setGravity(Gravity.CENTER);
        root.addView(label);

        View space = new View(this);
        root.addView(space, new LinearLayout.LayoutParams(1, 0, 1));

        int snooze = al.optInt("snooze", 5);
        if (snooze > 0) {
            Button s = btn("貪睡 " + snooze + " 分鐘", gold, bg, gold, dp);
            s.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { AlarmService.snoozeNow(); finish(); } });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (64 * dp));
            lp.bottomMargin = (int) (16 * dp);
            root.addView(s, lp);
        }
        Button d = btn("cd".equals(al.optString("kind")) ? "關閉" : "關閉鬧鐘", shade, gold, gold, dp);
        d.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { AlarmService.dismissNow(); finish(); } });
        root.addView(d, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (72 * dp)));
        setContentView(root);

        IntentFilter f = new IntentFilter(CLOSE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(closer, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(closer, f);
    }

    /** 響鈴中又有另一個鬧鐘響：重畫成新的那個。 */
    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); recreate(); }

    Button btn(String t, int fg, int fill, int stroke, float dp) {
        Button b = new Button(this);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextColor(fg);
        b.setTextSize(22);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setBackground(AlarmBanner.panel(this, fill, stroke, 0, dp));
        return b;
    }

    @Override
    public void onBackPressed() { /* 響鈴中不能用返回鍵關掉，要按按鈕 */ }

    @Override
    protected void onDestroy() {
        try { unregisterReceiver(closer); } catch (Exception ignored) { }
        super.onDestroy();
    }
}
