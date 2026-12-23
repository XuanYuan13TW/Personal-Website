package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.WallpaperManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.DisplayMetrics;

import java.io.OutputStream;

/** 純色桌布工具用：存圖到相簿、直接設成桌布。 */
final class Wallpaper {
    interface Say { void say(String msg); }

    /** 存 PNG 到「圖片/宅十三助手」，Android 10 以上不用權限。 */
    static boolean save(Activity a, String b64, String name) {
        if (Build.VERSION.SDK_INT < 29 || b64 == null || name == null) return false;
        try {
            byte[] png = Base64.decode(b64, Base64.DEFAULT);
            ContentResolver cr = a.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]", "_"));
            v.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/宅十三助手");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri u = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (u == null) return false;
            OutputStream o = cr.openOutputStream(u);
            if (o == null) return false;
            try { o.write(png); } finally { o.close(); }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(u, v, null, null);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** 存文字檔到「下載/宅十三助手」，Android 10 以上不用權限。回傳存好的路徑，失敗回傳空字串。 */
    static String saveText(Activity a, String text, String name) {
        if (Build.VERSION.SDK_INT < 29 || text == null || name == null) return "";
        try {
            String fn = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            ContentResolver cr = a.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, fn);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/宅十三助手");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) return "";
            OutputStream o = cr.openOutputStream(u);
            if (o == null) return "";
            try { o.write(text.getBytes("UTF-8")); } finally { o.close(); }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(u, v, null, null);
            return "下載/宅十三助手/" + fn;
        } catch (Exception e) {
            return "";
        }
    }

    /** 問要設在哪裡，再用螢幕大小的純色圖設成桌布。 */
    static void ask(final Activity a, final String hex, final Say say) {
        final int color;
        try { color = Color.parseColor(hex); } catch (Exception e) { say.say("色碼不正確"); return; }
        a.runOnUiThread(new Runnable() {
            public void run() {
                String[] items = {"主畫面", "鎖定畫面", "兩個都設"};
                new AlertDialog.Builder(a)
                        .setTitle("設為桌布 " + hex)
                        .setItems(items, new android.content.DialogInterface.OnClickListener() {
                            public void onClick(android.content.DialogInterface d, int which) {
                                int flags = which == 0 ? WallpaperManager.FLAG_SYSTEM
                                        : which == 1 ? WallpaperManager.FLAG_LOCK
                                        : WallpaperManager.FLAG_SYSTEM | WallpaperManager.FLAG_LOCK;
                                apply(a, color, flags, say);
                            }
                        })
                        .setNegativeButton("取消", null)
                        .show();
            }
        });
    }

    static void apply(final Activity a, final int color, final int flags, final Say say) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    DisplayMetrics m = new DisplayMetrics();
                    a.getWindowManager().getDefaultDisplay().getRealMetrics(m);
                    int w = Math.max(16, Math.min(m.widthPixels, m.heightPixels));
                    int h = Math.max(16, Math.max(m.widthPixels, m.heightPixels));
                    Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                    b.eraseColor(color);
                    WallpaperManager.getInstance(a).setBitmap(b, null, true, flags);
                    b.recycle();
                    say.say("已設為桌布");
                } catch (Exception e) {
                    say.say("設定失敗：" + e.getClass().getSimpleName());
                }
            }
        }).start();
    }
}
