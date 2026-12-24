package com.xuanyuan13.zhaizhaizai;

import android.app.AppOpsManager;
import android.app.usage.NetworkStats;
import android.app.usage.NetworkStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Process;
import android.provider.Settings;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;

/** 網路檢測：各 App 的網路用量（cyrus 2026-12-24 要求「看誰在佔用網路」）。
 *  Android 不讓 App 看其他 App 的即時流量，只能用「使用量存取」權限讀系統統計，
 *  統計以約 2 小時為一格，所以提供「今天」與「最近 2 小時」兩種範圍。 */
final class NetUsage {
    private NetUsage() { }

    static boolean granted(Context c) {
        try {
            AppOpsManager ops = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            int m = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            return m == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) { return false; }
    }

    static void openSettings(Context c) {
        try {
            Intent i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            i.setData(Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
            } catch (Exception ignored) { }
        }
    }

    private static String esc(String s) {
        StringBuilder b = new StringBuilder();
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch < 32) b.append(' ');
            else b.append(ch);
        }
        return b.toString();
    }

    /** range：today 或 2h。回傳 JSON：{perm, apps:[{name, wifi, mobile, rx, tx}]}，位元組 */
    static String query(Context c, String range) {
        if (!granted(c)) return "{\"perm\":false}";
        long end = System.currentTimeMillis(), start;
        if ("2h".equals(range)) start = end - 2 * 3600_000L;
        else {
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, 0); cal.set(Calendar.MINUTE, 0); cal.set(Calendar.SECOND, 0); cal.set(Calendar.MILLISECOND, 0);
            start = cal.getTimeInMillis();
        }
        NetworkStatsManager nsm = (NetworkStatsManager) c.getSystemService(Context.NETWORK_STATS_SERVICE);
        final Map<Integer, long[]> m = new HashMap<>();   // uid → {wifiRx, wifiTx, mobRx, mobTx}
        int[] types = { ConnectivityManager.TYPE_WIFI, ConnectivityManager.TYPE_MOBILE };
        for (int t = 0; t < 2; t++) {
            NetworkStats st = null;
            try {
                st = nsm.querySummary(types[t], null, start, end);
                NetworkStats.Bucket b = new NetworkStats.Bucket();
                while (st.hasNextBucket()) {
                    st.getNextBucket(b);
                    long[] v = m.get(b.getUid());
                    if (v == null) { v = new long[4]; m.put(b.getUid(), v); }
                    v[t * 2] += b.getRxBytes();
                    v[t * 2 + 1] += b.getTxBytes();
                }
            } catch (Exception ignored) {
            } finally { if (st != null) st.close(); }
        }
        PackageManager pm = c.getPackageManager();
        ArrayList<Integer> uids = new ArrayList<>(m.keySet());
        Collections.sort(uids, new Comparator<Integer>() {
            @Override public int compare(Integer a, Integer b) {
                long[] x = m.get(a), y = m.get(b);
                return Long.compare(y[0] + y[1] + y[2] + y[3], x[0] + x[1] + x[2] + x[3]);
            }
        });
        StringBuilder sb = new StringBuilder("{\"perm\":true,\"apps\":[");
        int n = 0;
        for (int uid : uids) {
            long[] v = m.get(uid);
            if (v[0] + v[1] + v[2] + v[3] == 0) continue;
            String name = label(pm, uid);
            if (n++ > 0) sb.append(',');
            sb.append("{\"name\":\"").append(esc(name)).append("\",\"wifi\":").append(v[0] + v[1])
              .append(",\"mobile\":").append(v[2] + v[3]).append(",\"rx\":").append(v[0] + v[2])
              .append(",\"tx\":").append(v[1] + v[3]).append('}');
            if (n >= 40) break;
        }
        return sb.append("]}").toString();
    }

    private static String label(PackageManager pm, int uid) {
        if (uid == -4) return "已移除的 App";
        if (uid == -5) return "網路分享（熱點）";
        if (uid == 1000) return "Android 系統";
        if (uid == 0) return "系統核心";
        try {
            String[] pk = pm.getPackagesForUid(uid);
            if (pk != null && pk.length > 0) {
                ApplicationInfo ai = pm.getApplicationInfo(pk[0], 0);
                CharSequence l = pm.getApplicationLabel(ai);
                return pk.length > 1 ? l + " 等 " + pk.length + " 個" : l.toString();
            }
        } catch (Exception ignored) { }
        String n = pm.getNameForUid(uid);
        return n != null ? n : "UID " + uid;
    }
}
