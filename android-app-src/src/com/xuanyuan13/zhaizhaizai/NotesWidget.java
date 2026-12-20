package com.xuanyuan13.zhaizhaizai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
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

/**
 * 隨手筆記小工具：像筆記本一樣切換每則筆記和每一頁，右上角可新增筆記或打開全部筆記。
 * 資料由 App 裡的筆記頁透過 ZZ13App.saveNotes 存進來：{notes:[{id,title,date,pages:[jpeg base64]}], open:{id,page}}。
 */
public class NotesWidget extends AppWidgetProvider {
    static final String NPREV = "com.xuanyuan13.zhaizhaizai.NT_NPREV";
    static final String NNEXT = "com.xuanyuan13.zhaizhaizai.NT_NNEXT";
    static final String PPREV = "com.xuanyuan13.zhaizhaizai.NT_PPREV";
    static final String PNEXT = "com.xuanyuan13.zhaizhaizai.NT_PNEXT";
    static final String FILE = "notes.json";
    static final String PAGE_URL = "tools/quick-notes/index.html";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) render(c, id); }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        if (!NPREV.equals(a) && !NNEXT.equals(a) && !PPREV.equals(a) && !PNEXT.equals(a)) return;
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        JSONArray notes = notes(c);
        int n = notes.length();
        if (n == 0) return;
        SharedPreferences p = W.prefs(c);
        int ni = indexOf(notes, p.getString("nt_note_" + id, "")), pg = p.getInt("nt_page_" + id, 0);
        if (NPREV.equals(a) || NNEXT.equals(a)) {
            ni = NPREV.equals(a) ? Math.max(0, ni - 1) : Math.min(n - 1, ni + 1);
            pg = 0;
        } else {
            int pc = pageCount(notes.optJSONObject(ni));
            pg = PPREV.equals(a) ? Math.max(0, pg - 1) : Math.min(Math.max(0, pc - 1), pg + 1);
        }
        p.edit().putString("nt_note_" + id, notes.optJSONObject(ni).optString("id")).putInt("nt_page_" + id, pg).apply();
        render(c, id);
    }

    /** 筆記頁傳來新內容：存檔，小工具翻到正在編輯的那則那頁。 */
    static void save(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json);
            FileOutputStream out = c.openFileOutput(FILE, Context.MODE_PRIVATE);
            try { out.write(json.getBytes("UTF-8")); } finally { out.close(); }
            JSONObject open = o.optJSONObject("open");
            if (open != null) {
                SharedPreferences.Editor e = W.prefs(c).edit();
                for (int id : W.ids(c, NotesWidget.class))
                    e.putString("nt_note_" + id, open.optString("id")).putInt("nt_page_" + id, open.optInt("page", 0));
                e.apply();
            }
            refreshAll(c);
        } catch (Exception ignored) { }
    }

    static void refreshAll(Context c) { for (int id : W.ids(c, NotesWidget.class)) render(c, id); }

    static JSONArray notes(Context c) {
        try {
            File f = new File(c.getFilesDir(), FILE);
            if (!f.exists()) return new JSONArray();
            byte[] b = new byte[(int) f.length()];
            FileInputStream in = new FileInputStream(f);
            try { int off = 0, r; while (off < b.length && (r = in.read(b, off, b.length - off)) > 0) off += r; } finally { in.close(); }
            JSONObject o = new JSONObject(new String(b, "UTF-8"));
            JSONArray a = o.optJSONArray("notes");
            if (a != null) return a;
            // 2.5 版的格式：只有一本，pages 直接放在最外層
            JSONArray pages = o.optJSONArray("pages");
            JSONArray one = new JSONArray();
            if (pages != null && pages.length() > 0) one.put(new JSONObject().put("id", "old").put("title", "隨手筆記").put("date", "").put("pages", pages));
            return one;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static int indexOf(JSONArray notes, String id) {
        for (int i = 0; i < notes.length(); i++) if (id.equals(notes.optJSONObject(i).optString("id"))) return i;
        return 0;
    }

    static int pageCount(JSONObject note) {
        JSONArray p = note == null ? null : note.optJSONArray("pages");
        return p == null ? 0 : p.length();
    }

    static PendingIntent open(Context c, int req, String hash) { return W.open(c, req, PAGE_URL + hash); }

    static void render(Context c, int id) {
        JSONArray notes = notes(c);
        int n = notes.length();
        SharedPreferences p = W.prefs(c);
        int ni = n == 0 ? 0 : indexOf(notes, p.getString("nt_note_" + id, ""));
        JSONObject note = n == 0 ? null : notes.optJSONObject(ni);
        int pc = pageCount(note);
        int pg = Math.min(Math.max(0, p.getInt("nt_page_" + id, 0)), Math.max(0, pc - 1));

        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, R.layout.widget_notes));
        Bitmap bmp = null;
        if (pc > 0) {
            try {
                byte[] b = Base64.decode(note.optJSONArray("pages").optString(pg), Base64.DEFAULT);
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
        String date = note == null ? "" : note.optString("date");
        v.setTextViewText(R.id.nt_title, note == null ? "📝 隨手筆記" : note.optString("title") + (date.isEmpty() ? "" : "  " + date));
        v.setTextViewText(R.id.nt_ninfo, n == 0 ? "" : "筆記 " + (ni + 1) + "/" + n);
        v.setViewVisibility(R.id.nt_nprev, ni > 0 ? View.VISIBLE : View.INVISIBLE);
        v.setViewVisibility(R.id.nt_nnext, ni < n - 1 ? View.VISIBLE : View.INVISIBLE);
        int pageVis = pc > 1 ? View.VISIBLE : View.GONE;
        v.setViewVisibility(R.id.nt_pgroup, pageVis);
        v.setTextViewText(R.id.nt_pinfo, "第 " + (pg + 1) + "/" + pc + " 頁");
        v.setViewVisibility(R.id.nt_pprev, pg > 0 ? View.VISIBLE : View.INVISIBLE);
        v.setViewVisibility(R.id.nt_pnext, pg < pc - 1 ? View.VISIBLE : View.INVISIBLE);

        v.setOnClickPendingIntent(R.id.nt_nprev, W.action(c, NotesWidget.class, NPREV, id, 400));
        v.setOnClickPendingIntent(R.id.nt_nnext, W.action(c, NotesWidget.class, NNEXT, id, 401));
        v.setOnClickPendingIntent(R.id.nt_pprev, W.action(c, NotesWidget.class, PPREV, id, 402));
        v.setOnClickPendingIntent(R.id.nt_pnext, W.action(c, NotesWidget.class, PNEXT, id, 403));
        PendingIntent edit = note == null ? open(c, 4100 + id % 900, "#new")
                : open(c, 4100 + id % 900, "#n=" + note.optString("id") + "&p=" + (pg + 1));
        v.setOnClickPendingIntent(R.id.nt_body, edit);
        v.setOnClickPendingIntent(R.id.nt_title, edit);
        v.setOnClickPendingIntent(R.id.nt_list, open(c, 4050, "#list"));
        v.setOnClickPendingIntent(R.id.nt_new, open(c, 4051, "#new"));
        AppWidgetManager.getInstance(c).updateAppWidget(id, v);
    }
}
