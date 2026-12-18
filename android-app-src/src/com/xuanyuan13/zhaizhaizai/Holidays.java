package com.xuanyuan13.zhaizhaizai;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 讀網站的 tw-holidays.js，算出下一個（或正在進行的）3 天以上連假，邏輯跟網站一樣。 */
final class Holidays {
    static final TimeZone UTC = TimeZone.getTimeZone("UTC");
    static final TimeZone TW = TimeZone.getTimeZone("Asia/Taipei");

    static final class Result {
        String name;
        int startY, startM, startD, endY, endM, endD, len, days;
        boolean inProgress;
    }

    private static Map<String, String> cache;
    private static int lastYear;

    static synchronized void load(Context c) {
        if (cache != null) return;
        cache = new HashMap<String, String>();
        lastYear = 0;
        try {
            InputStream in = c.getAssets().open("tw-holidays.js");
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            String s = bo.toString("UTF-8");
            Matcher m = Pattern.compile("\"(\\d{4})-(\\d{2})-(\\d{2})\"\\s*:\\s*\"([^\"]+)\"").matcher(s);
            while (m.find()) {
                cache.put(m.group(1) + "-" + m.group(2) + "-" + m.group(3), m.group(4));
                lastYear = Math.max(lastYear, Integer.parseInt(m.group(1)));
            }
        } catch (Exception ignored) { }
    }

    static Calendar day(int y, int m, int d) {
        Calendar c = Calendar.getInstance(UTC);
        c.clear();
        c.set(y, m - 1, d);
        return c;
    }

    static String key(Calendar c) {
        return String.format(java.util.Locale.US, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static String nameOf(Calendar c) {
        return cache == null ? null : cache.get(key(c));
    }

    static boolean isOff(Calendar c) {
        int wd = c.get(Calendar.DAY_OF_WEEK);
        return cache.containsKey(key(c)) || wd == Calendar.SATURDAY || wd == Calendar.SUNDAY;
    }

    static Calendar shift(Calendar c, int days) {
        Calendar r = (Calendar) c.clone();
        r.add(Calendar.DAY_OF_MONTH, days);
        return r;
    }

    static long dayDiff(Calendar a, Calendar b) {
        return Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86400000.0);
    }

    static Result next(Context ctx) {
        load(ctx);
        if (cache.isEmpty()) return null;
        Calendar now = Calendar.getInstance(TW);
        Calendar today = day(now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
        Calendar end = day(lastYear + 1, 1, 7);
        Calendar cur = (Calendar) today.clone();
        while (isOff(cur)) {
            Calendar prev = shift(cur, -1);
            if (!isOff(prev)) break;
            cur = prev;
        }
        while (cur.before(end)) {
            if (!isOff(cur)) { cur = shift(cur, 1); continue; }
            Calendar start = (Calendar) cur.clone();
            List<String> names = new ArrayList<String>();
            while (isOff(cur)) {
                String nm = cache.get(key(cur));
                if (nm != null) names.add(nm);
                cur = shift(cur, 1);
            }
            Calendar last = shift(cur, -1);
            int len = (int) dayDiff(start, last) + 1;
            if (len >= 3 && !names.isEmpty() && !last.before(today)) {
                StringBuilder all = new StringBuilder();
                for (String s : names) all.append(s).append(' ');
                String a = all.toString(), name;
                if (a.matches("(?s).*(春節|除夕|小年夜|初一|初二).*")) name = "春節連假";
                else if (a.matches("(?s).*(兒童節|清明).*")) name = "兒童節及清明節連假";
                else if (a.contains("中秋") && a.contains("教師節")) name = "中秋節及教師節連假";
                else {
                    String main = names.get(0);
                    for (String s : names) if (!s.contains("補假")) { main = s; break; }
                    name = main.replaceAll("（.*?）", "").replaceFirst("補假", "") + "連假";
                }
                Result r = new Result();
                r.name = name;
                r.len = len;
                r.inProgress = !start.after(today);
                r.days = (int) (r.inProgress ? dayDiff(today, last) + 1 : dayDiff(today, start));
                r.startY = start.get(Calendar.YEAR); r.startM = start.get(Calendar.MONTH) + 1; r.startD = start.get(Calendar.DAY_OF_MONTH);
                r.endY = last.get(Calendar.YEAR); r.endM = last.get(Calendar.MONTH) + 1; r.endD = last.get(Calendar.DAY_OF_MONTH);
                return r;
            }
        }
        return null;
    }
}
