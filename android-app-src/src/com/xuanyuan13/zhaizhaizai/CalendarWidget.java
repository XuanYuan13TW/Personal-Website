package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.widget.RemoteViews;

import java.util.Calendar;

/** 月曆小工具：國曆、農曆、國定假日和週末標金色，今天加框，可以換月份。 */
public class CalendarWidget extends AppWidgetProvider {
    static final String P = "com.xuanyuan13.zhaizhaizai.CAL_";
    static final String PREV = P + "PREV", NEXT = P + "NEXT", TODAY = P + "TODAY", MIDNIGHT = P + "MIDNIGHT";
    static final int GOLD = 0xFFF1C40F, WHITE = 0xFFFFFFFF;

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { render(c, id); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, id);
        W.scheduleMidnight(c, CalendarWidget.class, MIDNIGHT);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        String a = intent.getAction();
        if (a == null || !a.startsWith(P)) return;
        if (MIDNIGHT.equals(a)) {
            renderAll(c);
            W.scheduleMidnight(c, CalendarWidget.class, MIDNIGHT);
            return;
        }
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        String k = "cal_off_" + id;
        int off = W.prefs(c).getInt(k, 0);
        off = PREV.equals(a) ? off - 1 : NEXT.equals(a) ? off + 1 : 0;
        W.prefs(c).edit().putInt(k, off).apply();
        render(c, id);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        for (int id : ids) W.prefs(c).edit().remove("cal_off_" + id).apply();
    }

    static void renderAll(Context c) {
        for (int id : W.ids(c, CalendarWidget.class)) render(c, id);
        for (int id : W.ids(c, ClockCalWidget.class)) render(c, id);
        for (int id : W.ids(c, ClockSwAlarmWidget.class)) render(c, id);
    }

    static void render(Context c, int id) {
        android.appwidget.AppWidgetProviderInfo info = AppWidgetManager.getInstance(c).getAppWidgetInfo(id);
        String cls = info != null && info.provider != null ? info.provider.getClassName() : "";
        boolean withAlarm = cls.endsWith("ClockSwAlarmWidget");
        boolean combo = withAlarm || cls.endsWith("ClockCalWidget");
        int layout = withAlarm ? R.layout.widget_clock_cal_alarm : combo ? R.layout.widget_clock_cal : R.layout.widget_calendar;
        int extra = withAlarm ? 125 : combo ? 80 : 0;   // 融合版上面多了時間區（和鬧鐘列）
        AppWidgetManager.getInstance(c).updateAppWidget(id, build(c, id, layout, extra, combo));
    }

    private static final int MEMO = 26;   // 今天備註那列的高度（dp），跟版面檔一樣

    private static android.app.PendingIntent dayIntent(Context c, int req, String key) {
        android.content.Intent di = new android.content.Intent(c, DayActivity.class)
                .setData(android.net.Uri.parse("zz13day://" + key))
                .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return android.app.PendingIntent.getActivity(c, req, di,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
    }

    /** extra：月曆上方其他區塊佔的高度（dp）。格子依小工具目前的高度決定顯示多少：只有日期、加農曆、再加節日。 */
    static RemoteViews build(Context c, int id, int layout, int extra, boolean combo) {
        Holidays.load(c);
        int off = W.prefs(c).getInt("cal_off_" + id, 0);
        Calendar now = Calendar.getInstance(Holidays.TW);
        int ty = now.get(Calendar.YEAR), tm = now.get(Calendar.MONTH) + 1, td = now.get(Calendar.DAY_OF_MONTH);
        Calendar first = Holidays.day(ty, tm, 1);
        first.add(Calendar.MONTH, off);
        int y = first.get(Calendar.YEAR), m = first.get(Calendar.MONTH) + 1;
        int lead = first.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY;
        int days = first.getActualMaximum(Calendar.DAY_OF_MONTH);

        Px v = new Px(c, layout);
        int w = Px.width(c, id), cellW = (w - 32) / 7;
        int rows = (lead + days + 6) / 7, h = Px.height(c, id);
        // 今天有備註：標題下面多一列提示。小工具太矮、格子會看不清楚時改放標題
        org.json.JSONObject notes = CalNotes.all(c);
        String tk = String.format(java.util.Locale.US, "%04d-%02d-%02d", ty, tm, td);
        String[] mine = CalNotes.get(notes, tk);
        String brief = "";   // 小工具太矮，多一列會看不清楚，改寫在年月的位置
        if (mine != null && h != 0 && (h - 78 - extra - MEMO) / rows - 2 < 14) { brief = m + " 月・" + mine[0]; mine = null; }
        v.setViewVisibility(R.id.cal_memo, mine != null ? android.view.View.VISIBLE : android.view.View.GONE);
        if (mine != null) {
            extra += MEMO;
            v.setTextViewText(R.id.cal_memo, "今天：" + mine[0]);
            v.max(R.id.cal_memo, w - 44);
            v.setOnClickPendingIntent(R.id.cal_memo, dayIntent(c, 7342, tk));
        }
        int cellH = h == 0 ? 0 : Math.max(8, (h - 78 - extra) / rows - 2);
        int level = h == 0 || cellH >= 36 ? 2 : cellH >= 23 ? 1 : 0;
        // 用不到的最後一列收起來，其他列可以高一點
        v.setViewVisibility(R.id.cal_r4, rows > 4 ? android.view.View.VISIBLE : android.view.View.GONE);
        v.setViewVisibility(R.id.cal_r5, rows > 5 ? android.view.View.VISIBLE : android.view.View.GONE);
        v.max(R.id.w_holiday, w - 40).max(R.id.al_sub, w - 145);
        if (combo) {
            WidgetProvider.clockText(c, v, true);
            v.setOnClickPendingIntent(R.id.w_root, W.open(c, 31, ""));
            if (layout == R.layout.widget_clock_cal_alarm) AlarmWidget.fill(c, v);
        }
        v.setTextViewText(R.id.cal_title, brief.isEmpty() || off != 0 ? y + " 年 " + m + " 月" + (off != 0 ? "  ⟲" : "") : brief);
        v.max(R.id.cal_title, w - 116);
        v.setOnClickPendingIntent(R.id.cal_prev, W.action(c, CalendarWidget.class, PREV, id, 300));
        v.setOnClickPendingIntent(R.id.cal_next, W.action(c, CalendarWidget.class, NEXT, id, 301));
        v.setOnClickPendingIntent(R.id.cal_title, W.action(c, CalendarWidget.class, TODAY, id, 302));

        for (int i = 0; i < 42; i++) {
            int cell = c.getResources().getIdentifier("c" + i, "id", c.getPackageName());
            v.max(cell, cellW).maxHeight(cell, cellH);
            int d = i - lead + 1;
            if (d < 1 || d > days) {
                v.setTextViewText(cell, "");
                v.setInt(cell, "setBackgroundResource", 0);
                continue;
            }
            boolean isToday = y == ty && m == tm && d == td;
            Calendar day = Holidays.day(y, m, d);
            boolean off2 = Holidays.isOff(day);
            boolean named = Holidays.nameOf(day) != null;
            String ln = level >= 1 ? W.lunar(day) : "";
            String num = String.valueOf(d);
            String[] fest = level >= 1 ? Festivals.of(day) : null;
            String key = String.format(java.util.Locale.US, "%04d-%02d-%02d", y, m, d);
            String[] note = CalNotes.get(notes, key);
            // 有備註：數字旁藍點，農曆下方顯示標題（太長截斷），格子放不下就不顯示節日
            String dot = note != null ? "•" : "";
            String tl = note != null && level >= 1 ? "\n" + (note[0].length() > 4 ? note[0].substring(0, 3) + "…" : note[0]) : "";
            if (!tl.isEmpty()) fest = null;
            // 格子放不下「農／公」時只留節日名稱，顏色一樣分得出來
            if (fest != null && v.widthDp(fest[0] + fest[1], 10.2f) > cellW) fest = new String[]{"", fest[1], fest[0]};
            String fl = fest == null ? "" : "\n" + fest[0] + fest[1];
            if (level == 1 && !(tl.isEmpty() && fl.isEmpty())) ln = "";   // 只放得下兩行時，備註和節日優先於農曆
            SpannableString s = new SpannableString((ln.isEmpty() ? num + dot : num + dot + "\n" + ln) + tl + fl);
            int lnEnd = s.length() - fl.length() - tl.length();
            int color = T.col(c, off2 ? GOLD : WHITE);
            s.setSpan(new ForegroundColorSpan(color), 0, num.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (off2) s.setSpan(new StyleSpan(android.graphics.Typeface.BOLD), 0, num.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (!dot.isEmpty()) {
                s.setSpan(new ForegroundColorSpan(T.col(c, 0xFF8ECAE6)), num.length(), num.length() + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                // 不用 SuperscriptSpan：會把第一行撐高，最下面的標題被格子切掉一半
            }
            int lnStart = num.length() + dot.length() + 1;
            if (!ln.isEmpty()) {
                s.setSpan(new RelativeSizeSpan(0.74f), lnStart, lnEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, named ? 0xCCF1C40F : (off2 ? 0xB3F1C40F : 0x99FFFFFF))),
                        lnStart, lnEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (!tl.isEmpty()) {
                s.setSpan(new RelativeSizeSpan(0.7f), lnEnd, lnEnd + tl.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, 0xFF8ECAE6)), lnEnd, lnEnd + tl.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (fest != null) {
                // 節日：「農」金色、「公」白色，後面接節日名稱
                int a = lnEnd + 1, b = a + fest[0].length();
                boolean lunar = "農".equals(fest.length > 2 ? fest[2] : fest[0]);
                s.setSpan(new RelativeSizeSpan(0.68f), a, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, lunar ? 0xFFF5DEB3 : 0xFFFFFFFF)), b, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                if (b > a) s.setSpan(new ForegroundColorSpan(T.col(c, lunar ? 0xB3F5DEB3 : 0x99FFFFFF)), a, b, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (isToday) {
                // 今天整格填滿主色，字改用深色才看得清楚
                for (ForegroundColorSpan f : s.getSpans(0, s.length(), ForegroundColorSpan.class)) s.removeSpan(f);
                s.setSpan(new ForegroundColorSpan(T.col(c, 0xFF1B1B1B)), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                // 「公」「農」淡一點，才不會跟節日名稱連成一個詞
                if (fest != null && !fest[0].isEmpty()) s.setSpan(new ForegroundColorSpan(T.col(c, 0x8C1B1B1B)), lnEnd + 1, lnEnd + 1 + fest[0].length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            v.setTextViewText(cell, s);
            v.setInt(cell, "setBackgroundResource", isToday ? T.drawable(c, R.drawable.cal_today) : 0);
            // 點日期：跳出那天的節日和備註
            v.setOnClickPendingIntent(cell, dayIntent(c, 7300 + i, key));
        }
        return v.done();
    }
}
