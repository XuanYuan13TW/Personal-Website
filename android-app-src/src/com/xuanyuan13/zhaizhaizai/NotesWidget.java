package com.xuanyuan13.zhaizhaizai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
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
    static final String LIST = "com.xuanyuan13.zhaizhaizai.NT_LIST";
    static final String PICK = "com.xuanyuan13.zhaizhaizai.NT_PICK";
    static final String FILE = "notes.json";
    static final String PAGE_URL = "tools/quick-notes/index.html";

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { render(c, id); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) render(c, id); }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        SharedPreferences pr = W.prefs(c);
        if (LIST.equals(a)) {
            // ☰：在小工具裡打開／收起筆記清單
            pr.edit().putBoolean("nt_picker_" + id, !pr.getBoolean("nt_picker_" + id, false)).apply();
            render(c, id);
            return;
        }
        if (PICK.equals(a)) {
            String nid = intent.getStringExtra("note");
            if (nid != null) pr.edit().putString("nt_note_" + id, nid).putInt("nt_page_" + id, 0).putBoolean("nt_picker_" + id, false).apply();
            render(c, id);
            AppWidgetManager.getInstance(c).notifyAppWidgetViewDataChanged(id, R.id.nt_pages);
            top(c, id);
            return;
        }
        if (!NPREV.equals(a) && !NNEXT.equals(a) && !PPREV.equals(a) && !PNEXT.equals(a)) return;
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
        p.edit().putString("nt_note_" + id, notes.optJSONObject(ni).optString("id")).putInt("nt_page_" + id, pg).putBoolean("nt_picker_" + id, false).apply();
        render(c, id);
        AppWidgetManager.getInstance(c).notifyAppWidgetViewDataChanged(id, R.id.nt_pages);
        top(c, id);
    }

    /** 換筆記後捲回最上面。 */
    static void top(Context c, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, R.layout.widget_notes));
        v.setScrollPosition(R.id.nt_pages, 0);
        AppWidgetManager.getInstance(c).partiallyUpdateAppWidget(id, v);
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

    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, NotesWidget.class)) {
            render(c, id);
            m.notifyAppWidgetViewDataChanged(id, R.id.nt_pages);
            m.notifyAppWidgetViewDataChanged(id, R.id.nt_picker);
        }
    }

    /** 清單項目用的 PendingIntent 範本，項目自己補上內容，所以要可變。 */
    static int mutable() { return android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0; }

    static Intent adapter(Context c, int id, String type) {
        Intent i = new Intent(c, NotesService.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("type", type);
        i.setData(android.net.Uri.parse("zz13notes://" + type + "/" + id));
        return i;
    }

    static JSONArray notes(Context c) {
        try {
            File f = new File(c.getFilesDir(), FILE);
            if (!f.exists()) return new JSONArray();
            byte[] b = new byte[(int) f.length()];
            FileInputStream in = new FileInputStream(f);
            try { int off = 0, r; while (off < b.length && (r = in.read(b, off, b.length - off)) > 0) off += r; } finally { in.close(); }
            JSONObject o = new JSONObject(new String(b, "UTF-8"));
            JSONArray a = o.optJSONArray("notes") == null ? null : Alarms.objects(o.optJSONArray("notes"));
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

    static void render(Context c, int id) { AppWidgetManager.getInstance(c).updateAppWidget(id, build(c, id)); }

    @SuppressWarnings("deprecation")
    static RemoteViews build(Context c, int id) {
        JSONArray notes = notes(c);
        int n = notes.length();
        SharedPreferences p = W.prefs(c);
        int ni = n == 0 ? 0 : indexOf(notes, p.getString("nt_note_" + id, ""));
        JSONObject note = n == 0 ? null : notes.optJSONObject(ni);
        int pc = pageCount(note);
        boolean picker = n > 0 && p.getBoolean("nt_picker_" + id, false);

        Px v = new Px(c, R.layout.widget_notes);
        int w = Px.width(c, id);
        v.max(R.id.nt_title, w - 120).max(R.id.nt_ninfo, w - 125);
        v.setRemoteAdapter(R.id.nt_pages, adapter(c, id, "pages"));
        v.setRemoteAdapter(R.id.nt_picker, adapter(c, id, "picker"));
        v.setViewVisibility(R.id.nt_empty, n == 0 ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.nt_pages, n == 0 || picker ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.nt_picker, picker ? View.VISIBLE : View.GONE);

        String date = note == null ? "" : note.optString("date");
        v.setTextViewText(R.id.nt_title, picker ? "選擇筆記" : note == null ? "📝 隨手筆記" : note.optString("title") + (date.isEmpty() ? "" : "  " + date));
        v.setTextViewText(R.id.nt_list, picker ? "✕" : "☰");
        v.setTextViewText(R.id.nt_ninfo, n == 0 ? "" : "筆記 " + (ni + 1) + "/" + n + (pc > 1 ? "・" + pc + " 頁，往下滑" : ""));
        v.setViewVisibility(R.id.nt_nav, n == 0 ? View.GONE : View.VISIBLE);
        v.setTextColor(R.id.nt_nprev, T.col(c, ni > 0 ? 0xFFF5DEB3 : 0x40FFFFFF));
        v.setTextColor(R.id.nt_nnext, T.col(c, ni < n - 1 ? 0xFFF5DEB3 : 0x40FFFFFF));

        v.setOnClickPendingIntent(R.id.nt_nprev, W.action(c, NotesWidget.class, NPREV, id, 400));
        v.setOnClickPendingIntent(R.id.nt_nnext, W.action(c, NotesWidget.class, NNEXT, id, 401));
        v.setOnClickPendingIntent(R.id.nt_ninfo, W.action(c, NotesWidget.class, LIST, id, 404));
        v.setOnClickPendingIntent(R.id.nt_list, W.action(c, NotesWidget.class, LIST, id, 405));
        v.setOnClickPendingIntent(R.id.nt_new, open(c, 4051, "#new"));
        PendingIntent edit = note == null ? open(c, 4100 + id % 900, "#new")
                : open(c, 4100 + id % 900, "#n=" + note.optString("id") + "&p=1");
        v.setOnClickPendingIntent(R.id.nt_title, picker ? open(c, 4050, "#list") : edit);
        v.setOnClickPendingIntent(R.id.nt_empty, edit);

        // 點某一頁：打開 App 編輯那一頁（網址由項目補上）
        Intent ed = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setPendingIntentTemplate(R.id.nt_pages, PendingIntent.getActivity(c, 4600 + id % 300, ed, PendingIntent.FLAG_UPDATE_CURRENT | mutable()));
        // 點清單的一則：切到那則筆記
        Intent pk = new Intent(c, NotesWidget.class).setAction(PICK).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        pk.setData(android.net.Uri.parse("zz13://" + PICK + "/" + id));
        v.setPendingIntentTemplate(R.id.nt_picker, PendingIntent.getBroadcast(c, 4900 + id % 90, pk, PendingIntent.FLAG_UPDATE_CURRENT | mutable()));
        return v.done();
    }
}
