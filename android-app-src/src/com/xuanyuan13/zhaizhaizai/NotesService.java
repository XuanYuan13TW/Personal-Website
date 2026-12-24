package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.util.Base64;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

/** 筆記小工具的兩個清單：目前筆記的每一頁（照寬度放大，可往下滑），和切換筆記用的清單。 */
public class NotesService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0),
                "picker".equals(intent.getStringExtra("type")));
    }

    static class Factory implements RemoteViewsFactory {
        final Context c;
        final int id;
        final boolean picker;
        JSONArray notes = new JSONArray();
        JSONObject note;
        int ni;

        Factory(Context c, int id, boolean picker) { this.c = c; this.id = id; this.picker = picker; }

        public void onCreate() { }
        public void onDestroy() { }

        public void onDataSetChanged() {
            notes = NotesWidget.notes(c);
            SharedPreferences p = W.prefs(c);
            ni = notes.length() == 0 ? 0 : NotesWidget.indexOf(notes, p.getString("nt_note_" + id, ""));
            note = notes.length() == 0 ? null : notes.optJSONObject(ni);
        }

        public int getCount() { return picker ? notes.length() : NotesWidget.pageCount(note); }

        public RemoteViews getViewAt(int pos) {
            return picker ? item(pos) : page(pos);
        }

        RemoteViews item(int pos) {
            JSONObject n = notes.optJSONObject(pos);
            Px v = new Px(c, R.layout.widget_notes_item);
            if (n == null) return v.done();
            int w = Px.width(c, id);
            v.max(R.id.nti_title, w - 60 - 105);
            v.setTextViewText(R.id.nti_mark, pos == ni ? "✓" : "");
            v.setTextViewText(R.id.nti_title, n.optString("title", "筆記"));
            int pc = NotesWidget.pageCount(n);
            String d = n.optString("date");
            v.setTextViewText(R.id.nti_sub, d + (pc > 1 ? "・" + pc + " 頁" : ""));
            v.setOnClickFillInIntent(R.id.nti_root, new Intent().putExtra("note", n.optString("id")));
            return v.done();
        }

        RemoteViews page(int pos) {
            Px v = new Px(c, R.layout.widget_notes_page);
            if (note == null || pos >= NotesWidget.pageCount(note)) return v.done();   // 剛刪掉筆記，桌面還在要舊的那頁
            try {
                byte[] b = Base64.decode(note.optJSONArray("pages").optString(pos), Base64.DEFAULT);
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inPreferredConfig = Bitmap.Config.RGB_565;   // 小工具傳圖有大小上限，用省記憶體的格式
                Bitmap bmp = BitmapFactory.decodeByteArray(b, 0, b.length, o);
                if (bmp != null && bmp.getWidth() > 560) {
                    Bitmap s = Bitmap.createScaledBitmap(bmp, 540, Math.round(bmp.getHeight() * 540f / bmp.getWidth()), true);
                    bmp.recycle();
                    bmp = s;
                }
                if (bmp != null) v.setImageViewBitmap(R.id.ntp_img, bmp);
            } catch (Exception ignored) { }
            int pc = NotesWidget.pageCount(note);
            v.setTextViewText(R.id.ntp_label, "第 " + (pos + 1) + "/" + pc + " 頁");
            v.setViewVisibility(R.id.ntp_label, pc > 1 ? android.view.View.VISIBLE : android.view.View.GONE);
            Uri u = Uri.parse(MainActivity.HOME + NotesWidget.PAGE_URL + "#n=" + note.optString("id") + "&p=" + (pos + 1));
            v.setOnClickFillInIntent(R.id.ntp_root, new Intent().setData(u));
            return v.done();
        }

        public RemoteViews getLoadingView() { return null; }
        public int getViewTypeCount() { return 1; }
        public long getItemId(int pos) { return pos; }
        public boolean hasStableIds() { return false; }
    }
}
