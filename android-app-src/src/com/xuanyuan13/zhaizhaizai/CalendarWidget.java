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
        RemoteViews full = build(c, id, layout, 2, combo);
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            // 縮矮時先拿掉節日，再拿掉農曆，格子才放得下
            java.util.Map<android.util.SizeF, RemoteViews> m = new android.util.ArrayMap<>();
            m.put(new android.util.SizeF(150f, 110f + extra), build(c, id, layout, 0, combo));
            m.put(new android.util.SizeF(150f, 175f + extra), build(c, id, layout, 1, combo));
            m.put(new android.util.SizeF(150f, 235f + extra), full);
            AppWidgetManager.getInstance(c).updateAppWidget(id, new RemoteViews(m));
        } else AppWidgetManager.getInstance(c).updateAppWidget(id, full);
    }

    /** level 0：只有日期，1：加農曆，2：再加節日。 */
    static RemoteViews build(Context c, int id, int layout, int level, boolean combo) {
        Holidays.load(c);
        int off = W.prefs(c).getInt("cal_off_" + id, 0);
        Calendar now = Calendar.getInstance(Holidays.TW);
        int ty = now.get(Calendar.YEAR), tm = now.get(Calendar.MONTH) + 1, td = now.get(Calendar.DAY_OF_MONTH);
        Calendar first = Holidays.day(ty, tm, 1);
        first.add(Calendar.MONTH, off);
        int y = first.get(Calendar.YEAR), m = first.get(Calendar.MONTH) + 1;
        int lead = first.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY;
        int days = first.getActualMaximum(Calendar.DAY_OF_MONTH);

        RemoteViews v = new RemoteViews(c.getPackageName(), T.layout(c, layout));
        if (combo) {
            WidgetProvider.clockText(c, v, true);
            v.setOnClickPendingIntent(R.id.w_root, W.open(c, 31, ""));
            if (layout == R.layout.widget_clock_cal_alarm) AlarmWidget.fill(c, v);
        }
        v.setTextViewText(R.id.cal_title, y + " 年 " + m + " 月" + (off != 0 ? "  ⟲" : ""));
        v.setOnClickPendingIntent(R.id.cal_prev, W.action(c, CalendarWidget.class, PREV, id, 300));
        v.setOnClickPendingIntent(R.id.cal_next, W.action(c, CalendarWidget.class, NEXT, id, 301));
        v.setOnClickPendingIntent(R.id.cal_title, W.action(c, CalendarWidget.class, TODAY, id, 302));

        android.app.PendingIntent openApp = W.open(c, 30, "");
        for (int i = 0; i < 42; i++) {
            int cell = c.getResources().getIdentifier("c" + i, "id", c.getPackageName());
            int d = i - lead + 1;
            if (d < 1 || d > days) {
                v.setTextViewText(cell, "");
                v.setInt(cell, "setBackgroundResource", 0);
                continue;
            }
            Calendar day = Holidays.day(y, m, d);
            boolean off2 = Holidays.isOff(day);
            boolean named = Holidays.nameOf(day) != null;
            String ln = level >= 1 ? W.lunar(day) : "";
            String num = String.valueOf(d);
            String[] fest = level >= 2 ? Festivals.of(day) : null;
            String fl = fest == null ? "" : "\n" + fest[0] + fest[1];
            SpannableString s = new SpannableString((ln.isEmpty() ? num : num + "\n" + ln) + fl);
            int lnEnd = s.length() - fl.length();
            int color = T.col(c, off2 ? GOLD : WHITE);
            s.setSpan(new ForegroundColorSpan(color), 0, num.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (off2) s.setSpan(new StyleSpan(android.graphics.Typeface.BOLD), 0, num.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (!ln.isEmpty()) {
                s.setSpan(new RelativeSizeSpan(0.66f), num.length() + 1, lnEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, named ? 0xCCF1C40F : (off2 ? 0x8CF1C40F : 0x73FFFFFF))),
                        num.length() + 1, lnEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (fest != null) {
                // 節日：「農」金色、「公」白色，後面接節日名稱
                int a = lnEnd + 1;
                s.setSpan(new RelativeSizeSpan(0.6f), a, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new StyleSpan(android.graphics.Typeface.BOLD), a + 1, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, "農".equals(fest[0]) ? 0xFFF5DEB3 : 0xFFFFFFFF)), a + 1, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                s.setSpan(new ForegroundColorSpan(T.col(c, "農".equals(fest[0]) ? 0xB3F5DEB3 : 0x99FFFFFF)), a, a + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            v.setTextViewText(cell, s);
            boolean isToday = y == ty && m == tm && d == td;
            v.setInt(cell, "setBackgroundResource", isToday ? T.drawable(c, R.drawable.cal_today) : 0);
            v.setOnClickPendingIntent(cell, openApp);
        }
        return v;
    }
}
