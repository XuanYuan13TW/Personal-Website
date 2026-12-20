package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

/** 隨手筆記小工具：顯示網站「隨手筆記」每一頁的縮圖，可切換上下頁。資料由 App 裡的筆記頁透過 ZZ13App.saveNotes 存進來。 */
public class NotesWidget extends AppWidgetProvider {
    static final String PREV = "com.xuanyuan13.zhaizhaizai.NT_PREV";
    static final String NEXT = "com.xuanyuan13.zhaizhaizai.NT_NEXT";
    static final String FILE = "notes.json";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) render(c, id); }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        if (!PREV.equals(a) && !NEXT.equals(a)) return;
        int n = count(c), page = W.prefs(c).getInt("nt_page_" + id, 0);
        page = PREV.equals(a) ? Math.max(0, page - 1) : Math.min(Math.max(0, n - 1), page + 1);
        W.prefs(c).edit().putInt("nt_page_" + id, page).apply();
        render(c, id);
    }

    /** 筆記頁傳來新內容：存檔，所有筆記小工具重畫，翻到筆記頁目前那一頁。 */
    static void save(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json);
            FileOutputStream out = c.openFileOutput(FILE, Context.MODE_PRIVATE);
            try { out.write(json.getBytes("UTF-8")); } finally { out.close(); }
            int cur = o.optInt("cur", 0);
            android.content.SharedPreferences.Editor e = W.prefs(c).edit();
            for (int id : W.ids(c, NotesWidget.class)) e.putInt("nt_page_" + id, cur);
            e.apply();
            refreshAll(c);
        } catch (Exception ignored) { }
    }

    static void refreshAll(Context c) { for (int id : W.ids(c, NotesWidget.class)) render(c, id); }

    static JSONArray pages(Context c) {
        try {
            File f = new File(c.getFilesDir(), FILE);
            if (!f.exists()) return new JSONArray();
            byte[] b = new byte[(int) f.length()];
            FileInputStream in = new FileInputStream(f);
            try { int off = 0, r; while (off < b.length && (r = in.read(b, off, b.length - off)) > 0) off += r; } finally { in.close(); }
            return new JSONObject(new String(b, "UTF-8")).optJSONArray("pages");
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static int count(Context c) { JSONArray p = pages(c); return p == null ? 0 : p.length(); }

    static void render(Context c, int id) {
        JSONArray ps = pages(c);
        int n = ps == null ? 0 : ps.length();
        int page = Math.min(Math.max(0, W.prefs(c).getInt("nt_page_" + id, 0)), Math.max(0, n - 1));
        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, R.layout.widget_notes));
        Bitmap bmp = null;
        if (n > 0) {
            try {
                byte[] b = Base64.decode(ps.optString(page), Base64.DEFAULT);
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inPreferredConfig = Bitmap.Config.RGB_565;   // 小工具圖片有大小上限，用省記憶體的格式
                bmp = BitmapFactory.decodeByteArray(b, 0, b.length, o);
            } catch (Exception ignored) { }
        }
        if (bmp != null) {
            v.setImageViewBitmap(R.id.nt_img, bmp);
            v.setViewVisibility(R.id.nt_img, View.VISIBLE);
            v.setViewVisibility(R.id.nt_empty, View.GONE);
        } else {
            v.setViewVisibility(R.id.nt_img, View.GONE);
            v.setViewVisibility(R.id.nt_empty, View.VISIBLE);
        }
        v.setTextViewText(R.id.nt_page, n == 0 ? "" : (page + 1) + " / " + n);
        v.setViewVisibility(R.id.nt_prev, page > 0 ? View.VISIBLE : View.INVISIBLE);
        v.setViewVisibility(R.id.nt_next, page < n - 1 ? View.VISIBLE : View.INVISIBLE);
        v.setOnClickPendingIntent(R.id.nt_prev, W.action(c, NotesWidget.class, PREV, id, 400));
        v.setOnClickPendingIntent(R.id.nt_next, W.action(c, NotesWidget.class, NEXT, id, 401));
        android.app.PendingIntent openNotes = W.open(c, 4000 + id % 1000, "tools/quick-notes/index.html#p=" + (page + 1));
        v.setOnClickPendingIntent(R.id.nt_body, openNotes);
        v.setOnClickPendingIntent(R.id.nt_title, openNotes);
        AppWidgetManager.getInstance(c).updateAppWidget(id, v);
    }
}
