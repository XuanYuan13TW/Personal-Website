package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 天氣小工具：讀網站的 data/weather.json（GitHub 定時從中央氣象署更新）。
 * 地點跟著 App 首頁天氣卡選的縣市和區（App 透過 JS 介面存起來），預設臺北市中正區。
 * 系統每 30 分鐘叫一次 onUpdate，點右上角的時間可以馬上重新整理。
 */
public class WeatherWidget extends AppWidgetProvider {
    static final String REFRESH = "com.xuanyuan13.zhaizhaizai.WX_REFRESH";
    static final String DATA_URL = MainActivity.HOME + "data/weather.json";

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { render(c); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        render(c);
        WeatherJob.schedule(c, true);
        fetch(c, goAsync());
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (REFRESH.equals(intent.getAction())) {
            W.prefs(c).edit().putString("wx_status", "更新中…").putLong("wx_status_at", System.currentTimeMillis()).apply();
            render(c);
            WeatherJob.schedule(c, true);
            fetch(c, goAsync());
        }
    }

    @Override
    public void onDisabled(Context c) { WeatherJob.cancel(c); }

    /** App 首頁換了地點時呼叫 */
    static void setPlace(Context c, String county, String town) {
        SharedPreferences p = W.prefs(c);
        if (county.equals(p.getString("wx_county", "")) && town.equals(p.getString("wx_town", ""))) return;
        p.edit().putString("wx_county", county).putString("wx_town", town).apply();
        if (W.ids(c, WeatherWidget.class).length > 0) fetch(c, null);
    }

    static void fetch(final Context ctx, final PendingResult pr) { fetch(ctx, pr, null); }

    static String read(String url) throws Exception {
        java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        h.setConnectTimeout(6000);    // 背景被擋時不要卡太久，交給系統排程重試
        h.setReadTimeout(30000);
        h.setUseCaches(false);
        if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
        java.io.InputStream in = h.getInputStream();
        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        in.close();
        return bo.toString("UTF-8");
    }

    /** 背景抓資料；done 會在結束時（成功或失敗）被呼叫 */
    static void fetch(final Context ctx, final PendingResult pr, final Runnable done) {
        final Context c = ctx.getApplicationContext();
        new Thread(new Runnable() {
            public void run() {
                SharedPreferences p = W.prefs(c);
                boolean ok = false;
                try {
                    JSONObject all = new JSONObject(read(DATA_URL + "?t=" + System.currentTimeMillis()));
                    JSONObject counties = all.getJSONObject("counties");
                    String county = p.getString("wx_county", "臺北市"), town = p.getString("wx_town", "中正區");
                    JSONObject cj = counties.optJSONObject(county);
                    if (cj == null || cj.optJSONObject(town) == null) {
                        county = "臺北市"; town = "中正區"; cj = counties.getJSONObject(county);
                    }
                    JSONObject tj = cj.getJSONObject(town);
                    liveObs(tj);
                    p.edit().putString("wx_data", tj.toString())
                            .putString("wx_place", county + " " + town)
                            .putString("wx_updated", all.optString("updated"))
                            .putString("wx_status", "").putString("wx_err", "").apply();
                    ok = true;
                } catch (Throwable e) {
                    // 直接連線失敗時不顯示錯誤，等系統排程（有網路才跑）再試；排程也失敗才提示
                    p.edit().putString("wx_err", e.getClass().getSimpleName()).apply();
                    if (done != null) p.edit().putString("wx_status", "連不上網路").putLong("wx_status_at", System.currentTimeMillis()).apply();
                }
                if (ok) p.edit().putLong("wx_ok_at", System.currentTimeMillis()).apply();
                render(c);
                if (pr != null) pr.finish();
                if (done != null) done.run();
            }
        }).start();
    }

    /**
     * GitHub 排程常延遲，資料超過 40 分鐘就直接讀氣象署測站最新觀測（跟網站首頁一樣），
     * 讓小工具和 App 裡顯示的時間、溫度一致。只下載那個測站所在的檔。
     */
    static void liveObs(JSONObject t) {
        try {
            String sid = t.optString("sid", "");
            if (sid.isEmpty()) return;
            long obs = parseTime(t.optString("obsTime", ""));
            if (obs > 0 && System.currentTimeMillis() - obs < 40 * 60 * 1000L) return;
            String file = Character.isDigit(sid.charAt(0)) ? "O-A0003-001" : "O-A0001-001";
            JSONObject j = new JSONObject(read("https://cwaopendata.s3.ap-northeast-1.amazonaws.com/Observation/" + file + ".json"));
            JSONArray st = j.getJSONObject("cwaopendata").getJSONObject("dataset").getJSONArray("Station");
            for (int i = 0; i < st.length(); i++) {
                JSONObject s = st.getJSONObject(i);
                if (!sid.equals(s.optString("StationId"))) continue;
                String time = s.getJSONObject("ObsTime").optString("DateTime");
                if (parseTime(time) <= obs) return;
                JSONObject we = s.getJSONObject("WeatherElement");
                double temp = we.optDouble("AirTemperature", -99), hum = we.optDouble("RelativeHumidity", -99);
                if (temp > -90) t.put("temp", temp);
                if (hum > -90) t.put("humidity", hum);
                if (sid.equals(t.optString("rid"))) {
                    JSONObject now = we.optJSONObject("Now");
                    double rain = now == null ? -99 : now.optDouble("Precipitation", -99);
                    if (rain > -90) t.put("rain", rain);
                }
                t.put("obsTime", time);
                return;
            }
        } catch (Throwable ignored) {
            // 讀不到就用原本的資料
        }
    }

    static long parseTime(String iso) {
        try {
            String s = iso.length() > 19 ? iso.substring(0, 19) : iso;
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            in.setTimeZone(TimeZone.getTimeZone(iso.endsWith("Z") ? "UTC" : "Asia/Taipei"));
            return in.parse(s).getTime();
        } catch (Exception e) {
            return 0;
        }
    }

    static String icon(int code) {
        if (code == 1) return "☀️";
        if (code <= 3) return "🌤️";
        if (code == 4) return "⛅";
        if (code <= 7) return "☁️";
        int[] storm = {15, 16, 17, 18, 21, 22, 33, 34, 35, 36, 41};
        for (int s : storm) if (s == code) return "⛈️";
        if (code == 23 || code == 37 || code == 42) return "🌨️";
        if (code >= 24 && code <= 28) return "🌫️";
        return "🌧️";
    }

    /** 上面一行小字標籤，下面粗體數值 */
    static CharSequence stat(Context c, String label, String value) {
        android.text.SpannableString sp = new android.text.SpannableString(label + "\n" + value);
        sp.setSpan(new android.text.style.RelativeSizeSpan(0.7f), 0, label.length(), 0);
        sp.setSpan(new android.text.style.ForegroundColorSpan(T.col(c, 0xB3F5DEB3)), 0, label.length(), 0);
        sp.setSpan(new android.text.style.StyleSpan(android.graphics.Typeface.BOLD), label.length() + 1, sp.length(), 0);
        return sp;
    }

    static String uvLevel(double v) {
        return v >= 11 ? "危險" : v >= 8 ? "過量" : v >= 6 ? "高" : v >= 3 ? "中" : "低";
    }

    static String n(JSONObject o, String k, String unit) {
        if (o.isNull(k) || !o.has(k)) return "--";
        return Math.round(o.optDouble(k)) + unit;
    }

    static String hhmm(String iso) {
        try {
            String s = iso.length() > 19 ? iso.substring(0, 19) : iso;
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            in.setTimeZone(TimeZone.getTimeZone(iso.endsWith("Z") ? "UTC" : "Asia/Taipei"));
            Date d = in.parse(s);
            SimpleDateFormat out = new SimpleDateFormat("HH:mm", Locale.US);
            out.setTimeZone(TimeZone.getTimeZone("Asia/Taipei"));
            return out.format(d);
        } catch (Exception e) {
            return "";
        }
    }

    static void render(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        for (int id : W.ids(c, WeatherWidget.class)) mgr.updateAppWidget(id, build(c, id));
    }

    static RemoteViews build(Context c, int id) {
        SharedPreferences p = W.prefs(c);
        JSONObject t = null;
        try { t = new JSONObject(p.getString("wx_data", "")); } catch (Exception ignored) { }
        String status = p.getString("wx_status", "");
        // 「更新中…」超過 90 秒還沒結果就不再顯示，避免一直卡著
        if (status.startsWith("更新中") && System.currentTimeMillis() - p.getLong("wx_status_at", 0) > 90 * 1000L) status = "";
        Px v = new Px(c, R.layout.widget_weather);
        int w0 = Px.width(c, id);
        v.max(R.id.wx_place, w0 - 185).max(R.id.wx_text, w0 - 140).max(R.id.wx_range, w0 - 140);
        int h0 = Px.height(c, id), dayH = h0 == 0 ? 0 : Math.max(46, h0 - 132);
        for (int i = 0; i < 7; i++) {
            int day = c.getResources().getIdentifier("wx_d" + i, "id", c.getPackageName());
            v.max(day, (w0 - 32) / 7 - 4).maxHeight(day, dayH);
        }
        v.setTextViewText(R.id.wx_place, p.getString("wx_place", "臺北市 中正區"));
        if (t == null) {
            v.setTextViewText(R.id.wx_temp, "--");
            v.setTextViewText(R.id.wx_text, status.isEmpty() ? "讀取中…" : status + "，點右上 ↻ 重試");
            v.setTextViewText(R.id.wx_range, p.getString("wx_err", ""));
        } else {
            v.setTextViewText(R.id.wx_temp, n(t, "temp", "°"));
            String wx = t.optString("weather");
            JSONArray week = t.optJSONArray("week");
            int code = week != null && week.length() > 0 ? week.optJSONArray(0).optInt(1) : 0;
            v.setTextViewText(R.id.wx_text, (code > 0 ? icon(code) + " " : "") + wx);
            String range = t.isNull("minT") || t.isNull("maxT") ? "" : n(t, "minT", "°") + " ～ " + n(t, "maxT", "°");
            v.setTextViewText(R.id.wx_range, range + (t.optString("ci").isEmpty() ? "" : "  " + t.optString("ci")));
            v.setTextViewText(R.id.wx_hum, stat(c, "濕度", n(t, "humidity", "%")));
            v.setTextViewText(R.id.wx_pop, stat(c, "降雨機率", n(t, "pop", "%")));
            v.setTextViewText(R.id.wx_uv, stat(c, "紫外線", t.isNull("uv") ? "--" : Math.round(t.optDouble("uv")) + " " + uvLevel(t.optDouble("uv"))));
            String[] names = {"週日", "週一", "週二", "週三", "週四", "週五", "週六"};
            SimpleDateFormat key = new SimpleDateFormat("MM/dd", Locale.US);
            key.setTimeZone(TimeZone.getTimeZone("Asia/Taipei"));
            String today = key.format(new Date());
            int shown = 0;
            for (int i = 0; week != null && i < week.length() && shown < 7; i++) {
                JSONArray w = week.optJSONArray(i);
                if (w == null) continue;
                // 比日期時要跨年：1 月看到的 12/31 是昨天，12 月看到的 01/01 是明年
                int wm = Integer.parseInt(w.optString(0).substring(0, 2)), tm = Integer.parseInt(today.substring(0, 2));
                boolean past = Math.abs(wm - tm) > 6 ? wm > tm : w.optString(0).compareTo(today) < 0;
                if (past) continue;
                String label;
                if (w.optString(0).equals(today)) label = "今天";
                else {
                    Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Taipei"));
                    int m = Integer.parseInt(w.optString(0).substring(0, 2)), d = Integer.parseInt(w.optString(0).substring(3));
                    int y = cal.get(Calendar.YEAR) + (m < cal.get(Calendar.MONTH) + 1 ? 1 : 0);
                    cal.clear();
                    cal.set(y, m - 1, d);
                    label = names[cal.get(Calendar.DAY_OF_WEEK) - 1];
                }
                String hi = w.isNull(3) ? "--" : Math.round(w.optDouble(3)) + "°";
                String lo = w.isNull(4) ? "" : Math.round(w.optDouble(4)) + "°";
                int cell = c.getResources().getIdentifier("wx_d" + shown, "id", c.getPackageName());
                // 降雨機率分白天（6～18 點）和晚上，用小一號的藍字，最高最低溫併成一行省空間
                String pop = "";
                if (!w.isNull(6) || !w.isNull(7))
                    pop = "\n☀" + (w.isNull(6) ? "–" : w.optInt(6) + "%") + "\n🌙" + (w.isNull(7) ? "–" : w.optInt(7) + "%");
                else if (!w.isNull(5)) pop = "\n💧" + w.optInt(5) + "%";
                String base = label + "\n" + icon(w.optInt(1)) + "\n" + hi + (lo.isEmpty() ? "" : " " + lo);
                android.text.SpannableString sp = new android.text.SpannableString(base + pop);
                if (!lo.isEmpty()) sp.setSpan(new android.text.style.ForegroundColorSpan(T.col(c, 0x99FFFFFF)), base.length() - lo.length(), base.length(), 0);
                if (!pop.isEmpty()) {
                    sp.setSpan(new android.text.style.RelativeSizeSpan(1f), base.length(), base.length() + pop.length(), 0);
                    sp.setSpan(new android.text.style.ForegroundColorSpan(T.col(c, 0xFF8ECAE6)), base.length(), base.length() + pop.length(), 0);
                }
                v.setTextViewText(cell, sp);
                shown++;
            }
            for (int i = shown; i < 7; i++)
                v.setTextViewText(c.getResources().getIdentifier("wx_d" + i, "id", c.getPackageName()), "");
        }
        String upd = t == null ? "" : hhmm(t.optString("obsTime").isEmpty() ? p.getString("wx_updated", "") : t.optString("obsTime"));
        v.setTextViewText(R.id.wx_time, !status.isEmpty() && t != null ? status : (upd.isEmpty() ? "" : upd + " 更新"));
        v.setTextViewText(R.id.wx_refresh, status.startsWith("更新中") ? "⋯" : "↻");
        v.setOnClickPendingIntent(R.id.wx_refresh, W.action(c, WeatherWidget.class, REFRESH, id, 300));
        v.setOnClickPendingIntent(R.id.wx_time, W.action(c, WeatherWidget.class, REFRESH, id, 300));
        v.setOnClickPendingIntent(R.id.wx_main, W.open(c, 30, ""));
        return v.done();
    }
}
