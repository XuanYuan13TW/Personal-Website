package com.xuanyuan13.zhaizhaizai;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 停班停課通知（作者 2026-12-28 要求）：天氣選的縣市明天有公告，晚上 9 點跳通知。
 * 解析規則跟 .github/scripts/fetch-dayoff.mjs、電腦版 dayoffparse.go 同一套，改了要三邊一起改。
 */
public class DayOff {
    static final String FIRE = "com.xuanyuan13.zhaizhaizai.DAYOFF", TITLE = "災害假資訊出來囉~趕緊查看";
    static final String KMZ = "https://alerts.ncdr.nat.gov.tw/DownLoadNewAssistData.ashx/81";   // 政府資料開放平臺 20457
    static final int HOUR = 21, REQ = 7500, NOTE_ID = 7501, AGAIN = 15 * 60_000;
    /** 抓不到、明天全臺沒公告、別的縣市有而選的縣市還沒有、選的縣市明天有公告 */
    static final int FAIL = 0, QUIET = 1, WAIT = 2, HIT = 3;

    static class Item {
        String county, day = "", until = "";
    }

    static SharedPreferences p(Context c) { return c.getSharedPreferences("dayoff", Context.MODE_PRIVATE); }

    static String day(long t) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Asia/Taipei"));
        return f.format(new Date(t));
    }

    static long nine(long now) {
        Calendar t = Calendar.getInstance(TimeZone.getTimeZone("Asia/Taipei"));
        t.setTimeInMillis(now);
        t.set(Calendar.HOUR_OF_DAY, HOUR);
        t.set(Calendar.MINUTE, 0);
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        return t.getTimeInMillis();
    }

    /** 排下一次：今天還沒過 9 點就今天，過了就明天 */
    static void schedule(Context c, long now) { set(c, nine(now) > now ? nine(now) : nine(now + 86400_000L)); }

    static void set(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, REQ, new Intent(c, AlarmReceiver.class).setAction(FIRE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            if (Alarms.exactOk(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (Throwable e) {
            am.set(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    /** 開機、更新、打開 App 時：9 點那次手機關著就補看，然後排下一次 */
    static void start(Context c) {
        long now = System.currentTimeMillis();
        if (now >= nine(now) && !day(now).equals(p(c).getString("done", ""))) set(c, now + 20_000);
        else schedule(c, now);
    }

    static void fire(final Context ctx, final BroadcastReceiver.PendingResult pr) {
        final Context c = ctx.getApplicationContext();
        final long now = System.currentTimeMillis();
        schedule(c, now);   // 先排好明天，後面出錯也不會斷掉
        if (now < nine(now) || day(now).equals(p(c).getString("done", ""))) { if (pr != null) pr.finish(); return; }
        new Thread(new Runnable() {
            public void run() {
                try {
                    String county = W.prefs(c).getString("wx_county", "臺北市");
                    finish(c, now, county, look(county, now));
                } catch (Throwable ignored) {
                } finally { if (pr != null) pr.finish(); }
            }
        }).start();
    }

    static void finish(Context c, long now, String county, int res) {
        if (res == HIT || res == QUIET) {
            p(c).edit().putString("done", day(now)).apply();
            if (res == HIT) show(c, county);
        } else if (day(now + AGAIN).equals(day(now))) set(c, now + AGAIN);   // 每 15 分鐘再看，到午夜為止
    }

    static void show(Context c, String county) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("dayoff") == null) {
            NotificationChannel ch = new NotificationChannel("dayoff", "停班停課通知", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("天氣選的縣市明天停班停課時，前一天晚上 9 點通知");
            nm.createNotificationChannel(ch);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "dayoff") : new Notification.Builder(c);
        String text = county + "明天有停班停課公告，點這裡看詳情。";
        b.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(TITLE)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(W.open(c, NOTE_ID, "index.html"));
        nm.notify(NOTE_ID, b.build());
    }

    /** 網站的資料夠新就用網站的，不然直接問政府的開放資料，都不行才用網站上幾小時前的 */
    static int look(String county, long now) {
        List<Item> old = null;
        String tomorrow = day(now + 86400_000L);
        try {
            JSONObject j = new JSONObject(WeatherWidget.read(MainActivity.HOME + "data/dayoff.json?t=" + now));
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            long age = now - f.parse(j.getString("updated")).getTime();
            if (age < 6 * 3600_000L) old = json(j.getJSONArray("items"));
            if (old != null && age < 30 * 60_000L) return result(old, county, tomorrow);
        } catch (Exception ignored) { }
        try { return result(kml(download()), county, tomorrow); } catch (Exception ignored) { }
        return old != null && result(old, county, tomorrow) == HIT ? HIT : FAIL;
    }

    static List<Item> json(JSONArray a) {
        List<Item> out = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            Item it = new Item();
            it.county = o.optString("county");
            it.day = o.optString("day");
            it.until = o.optString("until");
            out.add(it);
        }
        return out;
    }

    static String download() throws Exception {
        java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(KMZ).openConnection();
        h.setConnectTimeout(6000);
        h.setReadTimeout(15000);
        try {
            if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
            return unzip(h.getInputStream());
        } finally { h.disconnect(); }
    }

    static String unzip(InputStream in) throws Exception {
        try (ZipInputStream z = new ZipInputStream(in)) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                if (!e.getName().endsWith(".kml")) continue;
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                for (int n; (n = z.read(buf)) > 0; ) {
                    bo.write(buf, 0, n);
                    if (bo.size() > 32_000_000) throw new Exception("太大");
                }
                return bo.toString("UTF-8");
            }
        }
        throw new Exception("沒有 kml");
    }

    static final Pattern NAME = Pattern.compile("<name>(.*?)</name>", Pattern.DOTALL),
            TIME = Pattern.compile("(\\d{4})/(\\d{1,2})/(\\d{1,2}) \\d{1,2}:\\d{2}"),
            ROW = Pattern.compile("<tr>.*?</tr>", Pattern.DOTALL),
            CELL = Pattern.compile("<td.*?</td>", Pattern.DOTALL),
            DATE = Pattern.compile("(\\d{1,2})[月/](\\d{1,2})日?");

    static String plain(String s) {
        return s.replaceAll("(?i)<br\\s*/?>", "\n").replaceAll("<[^>]+>", "").replace("&nbsp;", " ").trim();
    }

    static String add(int y, int m, int d, int n) {
        Calendar t = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        t.clear();
        t.set(y, m - 1, d + n);
        return String.format(Locale.US, "%04d-%02d-%02d", t.get(Calendar.YEAR), t.get(Calendar.MONTH) + 1, t.get(Calendar.DAY_OF_MONTH));
    }

    static List<Item> kml(String s) throws Exception {
        List<Item> out = new ArrayList<>();
        int rows = 0;
        for (int a = s.indexOf("<Placemark"), b; a >= 0 && (b = s.indexOf("</Placemark>", a)) > 0; a = s.indexOf("<Placemark", b)) {
            // 座標很長，用不到，只看前後的文字
            int cut = s.indexOf("<MultiGeometry", a);
            String p = s.substring(a, cut > 0 && cut < b ? cut : b);
            Matcher n = NAME.matcher(p), t = TIME.matcher(p), r = ROW.matcher(p);
            if (!n.find() || !t.find()) continue;
            String name = plain(n.group(1));
            int y = Integer.parseInt(t.group(1)), m = Integer.parseInt(t.group(2)), d = Integer.parseInt(t.group(3));
            while (r.find()) {
                Matcher c = CELL.matcher(r.group());
                if (!c.find()) continue;
                String area = plain(c.group());
                if (area.equals("更新時間") || !c.find()) continue;
                String status = plain(c.group());
                if (status.isEmpty()) continue;
                rows++;
                List<String> stop = new ArrayList<>();
                for (String x : status.split("\n|。|；")) if (x.contains("停止")) stop.add(x);
                if (stop.isEmpty() && name.contains("停止")) stop.add("");   // 內文沒寫停止時看區塊名稱
                for (String x : stop) {
                    Item it = new Item();
                    it.county = name.substring(0, Math.min(3, name.length())).replace("台", "臺");
                    Matcher dm = DATE.matcher(x);
                    if (dm.find()) {
                        int dm1 = Integer.parseInt(dm.group(1)), dd = Integer.parseInt(dm.group(2));
                        it.day = add(y, dm1, dd, 0);
                        if (it.day.compareTo(add(y, m, d, -180)) < 0) it.day = add(y + 1, dm1, dd, 0);   // 12 月底公告 1 月的
                    } else if (x.contains("今天") || x.contains("今日")) it.day = add(y, m, d, 0);
                    else if (x.contains("明天") || x.contains("明日")) it.day = add(y, m, d, 1);
                    else it.until = add(y, m, d, 1);
                    out.add(it);
                }
            }
        }
        if (rows < 22) throw new Exception("縣市不齊");
        return out;
    }

    static int result(List<Item> l, String county, String tomorrow) {
        int res = QUIET;
        for (Item it : l) {
            if (!it.day.equals(tomorrow) && (!it.day.isEmpty() || it.until.compareTo(tomorrow) < 0)) continue;
            if (county.equals(it.county)) return HIT;
            res = WAIT;
        }
        return res;
    }
}
