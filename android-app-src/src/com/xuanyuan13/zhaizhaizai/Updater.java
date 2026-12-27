package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * 自動更新：每次開 App 都讀網站上的 downloads/version.json，有新版就在背景下載 APK、核對 SHA-256，
 * 再交給系統的 PackageInstaller 安裝。
 * Android 12 以上，而且目前這版是由 App 自己裝的，就能不跳確認直接更新（在 App 退到背景時才裝，避免畫面突然關掉）。
 * 其他情況（例如第一次從瀏覽器下載安裝的版本）會跳出系統的「要更新這個應用程式嗎？」，按一下安裝即可。
 */
public class Updater extends BroadcastReceiver {
    static final String VERSION_URL = MainActivity.HOME + "downloads/version.json";
    static final String ACTION = "com.xuanyuan13.zhaizhaizai.UPDATE_STATUS";

    static volatile File ready;          // 已下載並核對好的新版 APK
    static volatile String readyName = "";
    static volatile boolean busy;
    static volatile Activity front;      // 目前在前景的畫面

    static long currentCode(Context c) {
        try {
            android.content.pm.PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) {
            return Long.MAX_VALUE;
        }
    }

    static boolean canSilent(Context c) {
        if (Build.VERSION.SDK_INT < 31) return false;
        try {
            String inst = Build.VERSION.SDK_INT >= 30
                    ? c.getPackageManager().getInstallSourceInfo(c.getPackageName()).getInstallingPackageName()
                    : c.getPackageManager().getInstallerPackageName(c.getPackageName());
            return c.getPackageName().equals(inst);
        } catch (Exception e) {
            return false;
        }
    }

    /** 每次開 App、從背景切回來都呼叫：背景檢查，有新版就下載 */
    static void check(final Activity a) {
        if (busy || MainActivity.trial(a)) return;
        final Context app = a.getApplicationContext();
        busy = true;
        new Thread(new Runnable() {
            public void run() {
                try {
                    // 沒網路，但之前已經下載好：照樣問
                    if (runCheck(app, false) < 0 && ready != null) prompt(app);
                } finally { busy = false; }
            }
        }).start();
    }

    interface Report { void say(String msg); }

    /** 「一鍵更新軟體」：不管多久前查過都馬上查，結果用 report 回報 */
    static void checkNow(final Activity a, final Report report) {
        final Context app = a.getApplicationContext();
        if (MainActivity.trial(a)) { report.say("這是試用版，不會自動更新"); return; }
        if (busy) { report.say("正在檢查更新，請稍候"); return; }
        busy = true;
        report.say("檢查更新中…");
        new Thread(new Runnable() {
            public void run() {
                try {
                    int r = runCheck(app, true);
                    if (r == 0) report.say("目前已是最新內容");
                    else if (r == 1) report.say("測試版有新內容，請在跳出的視窗按「更新」");
                    else report.say("連不上更新伺服器，請確認網路後再試");
                } finally {
                    busy = false;
                }
            }
        }).start();
    }

    /** 0 = 已是最新，1 = 新版已下載並開始安裝，-1 = 失敗 */
    static int runCheck(Context app, boolean userAsked) {
        try {
            JSONObject j = new JSONObject(readText(VERSION_URL + "?t=" + System.currentTimeMillis()));
            JSONObject an = j.getJSONObject("android");
            long code = an.getLong("versionCode");
            if (code <= currentCode(app)) return 0;
            String url = an.getString("url");
            if (!url.startsWith("http")) url = MainActivity.HOME + url.replaceFirst("^/", "");
            String sha = an.getString("sha256").toLowerCase();
            File f = new File(app.getCacheDir(), "update.apk");
            if (!(f.exists() && sha.equals(sha256(f)))) {
                // 先下載到別的檔名，核對過才換上，不會動到正在安裝的檔
                File tmp = new File(app.getCacheDir(), "update.tmp");
                download(url, tmp);
                if (!sha.equals(sha256(tmp)) || !tmp.renameTo(f)) { tmp.delete(); return -1; }
            }
            readyName = an.optString("versionName", "");
            ready = f;
            // 按了一鍵更新就直接裝；開 App 自動查到的，先跳提示問要不要更新
            if (userAsked) install(app, false);
            else prompt(app);
            return 1;
        } catch (Exception e) {
            return -1;
        }
    }

    /** 開 App 時查到新版：先跳出提示，按「更新」才裝，按「稍後」這次就不裝 */
    static void prompt(final Context app) {
        final Activity a = front;
        if (a == null) return;   // 不在前景，下次開 App 再問
        long now = System.currentTimeMillis();
        if (now - lastPrompt < 30 * 60 * 1000L) return;   // 按了稍後，30 分鐘內不再問
        lastPrompt = now;
        a.runOnUiThread(new Runnable() { public void run() {
            if (a.isFinishing() || ready == null) return;
            try {
                new android.app.AlertDialog.Builder(a)
                        .setTitle("宅十三助手")
                        .setMessage("測試版有新內容，要現在更新嗎？")
                        .setPositiveButton("更新", new android.content.DialogInterface.OnClickListener() {
                            public void onClick(android.content.DialogInterface d, int w) {
                                agreed = true;
                                new Thread(new Runnable() { public void run() { install(app, canSilent(app)); } }).start();
                            }
                        })
                        .setNegativeButton("稍後", null)
                        .show();
            } catch (Exception ignored) { }
        } });
    }

    static volatile boolean agreed = false;
    static volatile long lastPrompt = 0;

    /** App 退到背景時呼叫：使用者答應更新但還沒裝完，能靜默就在這時候裝 */
    static void onBackground(Context c) {
        if (ready != null && agreed && canSilent(c)) {
            final Context app = c.getApplicationContext();
            new Thread(new Runnable() { public void run() { install(app, true); } }).start();
        }
    }

    static synchronized void install(Context c, boolean silent) {
        File f = ready;
        if (f == null) return;
        ready = null;
        try {
            commit(c, f, c.getPackageName(), silent);
            agreed = false;   // 這次的同意用掉了，按取消後不會在背景又跳出來
        } catch (Exception e) {
            ready = f;
        }
    }

    /** 把 APK 交給系統安裝，pkg 是它的套件名稱 */
    static void commit(Context c, File f, String pkg, boolean silent) throws Exception {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(pkg);
        if (silent && Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(sp);
        PackageInstaller.Session s = pi.openSession(id);
        InputStream in = new FileInputStream(f);
        OutputStream out = s.openWrite("base.apk", 0, f.length());
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        s.fsync(out);
        out.close();
        in.close();
        Intent cb = new Intent(c, Updater.class).setAction(ACTION).putExtra("other", !pkg.equals(c.getPackageName()));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? 0x02000000 /* FLAG_MUTABLE */ : 0);
        s.commit(PendingIntent.getBroadcast(c, id, cb, flags).getIntentSender());
        s.close();
    }

    @Override
    public void onReceive(Context c, Intent i) {
        boolean other = i.getBooleanExtra("other", false);   // 裝的是別的 App（手機清理工具）
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // 使用者自己按取消不用說，其他原因（空間不夠、檔案有問題）要講，不然看起來像沒反應
            if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED)
                android.widget.Toast.makeText(c.getApplicationContext(), status == PackageInstaller.STATUS_FAILURE_STORAGE
                        ? "手機空間不夠，沒有裝成功" : other ? "沒有裝成功，請稍後再試" : "更新沒有裝成功，請稍後再試", android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
        if (confirm == null) return;
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity a = front;
        if (a != null) {
            try { a.startActivity(confirm); return; } catch (Exception ignored) { }
        }
        // 不在前景就改發通知，點了再裝
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel("update", "App 更新", NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(c, "update");
        } else {
            b = new Notification.Builder(c);
        }
        b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(other ? "手機清理工具下載好了" : "宅十三助手測試版有新內容，請更新")
                .setContentText(other ? "點一下安裝" : "點一下安裝更新")
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 0, confirm, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        nm.notify(9, b.build());
    }

    static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(60000);
        h.setUseCaches(false);
        if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
        return h;
    }

    static String readText(String url) throws Exception {
        HttpURLConnection h = open(url);
        InputStream in = h.getInputStream();
        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        in.close();
        return bo.toString("UTF-8");
    }

    static void download(String url, File f) throws Exception {
        HttpURLConnection h = open(url);
        InputStream in = h.getInputStream();
        OutputStream out = new FileOutputStream(f);
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        out.close();
        in.close();
    }

    static String sha256(File f) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            InputStream in = new FileInputStream(f);
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            in.close();
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }
}
