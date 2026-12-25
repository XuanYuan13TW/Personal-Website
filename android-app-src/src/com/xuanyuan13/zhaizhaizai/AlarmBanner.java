package com.xuanyuan13.zhaizhaizai;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;

import org.json.JSONObject;

/**
 * 響鈴時手機正在用：在螢幕最上方跳出提示框，直接按「關閉鬧鐘」或貪睡，不用離開正在看的畫面。
 * 自己畫在最上層，不靠系統的浮動通知（三星的簡短樣式不會顯示按鈕），需要「顯示在其他應用程式上層」權限。
 * 鎖定或螢幕關著時照舊用全螢幕的 AlarmActivity。
 */
final class AlarmBanner {
    private static View shown;

    static boolean allowed(Context c) { return Settings.canDrawOverlays(c); }

    static boolean enabled(Context c) { return Alarms.p(c).getBoolean("banner", true); }

    /** 現在適不適合用提示框：有開、有權限、螢幕亮著而且沒有鎖定。 */
    static boolean fits(Context c) {
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
        return enabled(c) && allowed(c) && pm != null && pm.isInteractive() && (km == null || !km.isKeyguardLocked());
    }

    /** 跳出提示框，系統不給放就回傳 false。 */
    static boolean show(Context c, JSONObject al, final Runnable snooze, final Runnable close) {
        hide();
        View v = build(c, al, snooze, close);
        try {
            manager(c).addView(v, params(c));
            shown = v;
            return true;
        } catch (Throwable e) { return false; }
    }

    static void hide() {
        View v = shown;
        shown = null;
        if (v != null) try { manager(v.getContext()).removeViewImmediate(v); } catch (Throwable ignored) { }
    }

    static boolean showing() { return shown != null; }

    private static WindowManager manager(Context c) { return (WindowManager) c.getSystemService(Context.WINDOW_SERVICE); }

    static int width(Context c) {
        android.util.DisplayMetrics m = c.getResources().getDisplayMetrics();
        return Math.min(m.widthPixels - Math.round(16 * m.density), Math.round(460 * m.density));
    }

    private static WindowManager.LayoutParams params(Context c) {
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(width(c), WindowManager.LayoutParams.WRAP_CONTENT,
                Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_SYSTEM_ALERT,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        p.y = Math.round(8 * c.getResources().getDisplayMetrics().density);
        p.windowAnimations = android.R.style.Animation_Toast;
        p.setTitle("鬧鐘");
        return p;
    }

    static View build(final Context c, JSONObject al, final Runnable snooze, final Runnable close) {
        final float dp = c.getResources().getDisplayMetrics().density;
        int bg = T.bg(c), text = T.col(c, 0xFFFFFFFF), gold = T.col(c, 0xFFF5DEB3), shade = T.col(c, 0xFF1B1B1B);
        boolean cd = "cd".equals(al.optString("kind"));
        Px px = new Px(c, R.layout.widget);
        int inner = Math.round(width(c) / dp) - 36;

        LinearLayout root = new LinearLayout(c) {
            @Override protected void onConfigurationChanged(Configuration n) {   // 轉成橫的：寬度跟著換
                super.onConfigurationChanged(n);
                if (shown != this) return;
                try { manager(c).updateViewLayout(this, params(c)); } catch (Throwable ignored) { }
            }
        };
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(new Panel(bg, gold, shade, dp));
        int pad = Math.round(18 * dp);
        root.setPadding(pad, Math.round(16 * dp), pad, pad);

        String title = cd ? "⏰ 倒數計時時間到" : "⏰ 鬧鐘 " + String.format(java.util.Locale.US, "%02d:%02d", al.optInt("h"), al.optInt("m"));
        root.addView(word(c, px, title, gold, 22, inner), row(0, dp));
        String label = al.optString("label", "").trim();
        if (cd) label = "";
        else if (label.isEmpty()) label = "時間到了";
        if (!label.isEmpty()) root.addView(word(c, px, label, text, 18, inner), row(8, dp));

        LinearLayout btns = new LinearLayout(c);
        int min = al.optInt("snooze", 5);
        if (min > 0) {
            ImageView s = word(c, px, "貪睡 " + min + " 分", gold, 20, inner / 2 - 20);
            key(s, new Panel(bg, gold, 0, dp), snooze);
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, Math.round(54 * dp), 1);
            p.rightMargin = Math.round(10 * dp);
            btns.addView(s, p);
        }
        ImageView d = word(c, px, cd ? "關閉" : "關閉鬧鐘", shade, 20, inner / 2 - 20);
        key(d, new Panel(gold, gold, 0, dp), close);
        btns.addView(d, new LinearLayout.LayoutParams(0, Math.round(54 * dp), 1));
        root.addView(btns, row(14, dp));
        return root;
    }

    private static LinearLayout.LayoutParams row(int top, float dp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = Math.round(top * dp);
        return p;
    }

    /** 像素字畫成的圖，朗讀功能唸得出來。 */
    private static ImageView word(Context c, Px px, String t, int color, float sp, int maxDp) {
        ImageView v = new ImageView(c);
        v.setImageBitmap(px.text(t, color, sp, maxDp));
        v.setScaleType(ImageView.ScaleType.CENTER);
        v.setContentDescription(t.replace("⏰ ", ""));
        return v;
    }

    private static void key(ImageView v, Drawable bg, final Runnable run) {
        v.setBackground(bg);
        v.setClickable(true);
        v.setFocusable(true);
        v.setOnClickListener(new View.OnClickListener() { public void onClick(View x) { run.run(); } });
    }

    /** 四個角切成階梯狀的像素框。edge 是框線，out 是框線外再一圈深色（不要就給 0）。 */
    static final class Panel extends Drawable {
        final int fill, edge, out;
        final float u;
        final Paint p = new Paint();

        Panel(int fill, int edge, int out, float dp) { this.fill = fill; this.edge = edge; this.out = out; u = Math.max(1, Math.round(3 * dp)); }

        private void body(Canvas c, float in, int color) {
            android.graphics.Rect r = getBounds();
            p.setColor(color);
            for (int i = 0; i < 4; i++)   // 每往內一階，上下多一格、左右少一格
                c.drawRect(r.left + in + i * u, r.top + in + (3 - i) * u, r.right - in - i * u, r.bottom - in - (3 - i) * u, p);
        }

        @Override public void draw(Canvas c) {
            float in = 0;
            if (out != 0) { body(c, 0, out); in = u; }
            body(c, in, edge);
            body(c, in + u, fill);
        }
        @Override public void setAlpha(int a) { }
        @Override public void setColorFilter(ColorFilter f) { }
        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }
}
