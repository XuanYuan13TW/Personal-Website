package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.content.Intent;

import org.json.JSONObject;

import java.io.File;

/** 首頁左下角的「清理手機垃圾」：手機清理工具是另外一個 App，有裝就打開，沒裝就下載、核對 SHA-256 再交給系統安裝。 */
class OtherApp {
    static final String CLEANER = "com.tools.phonecleaner";
    static volatile boolean busy;

    /** 有裝就打開。回傳 opened、missing（沒裝）或 fail */
    static String open(Activity a) {
        Intent i = a.getPackageManager().getLaunchIntentForPackage(CLEANER);
        if (i == null) return "missing";
        try {
            a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return "opened";
        } catch (Exception e) {
            return "fail";
        }
    }

    interface Report { void say(String msg, boolean end); }

    static void get(final Activity a, final Report r) {
        if (busy) return;
        busy = true;
        final File f = new File(a.getCacheDir(), "cleaner.apk");
        new Thread(new Runnable() { public void run() {
            try {
                r.say("下載中…", false);
                JSONObject j = new JSONObject(Updater.readText(MainActivity.HOME + "downloads/tools.json?t=" + System.currentTimeMillis())).getJSONObject("phoneCleaner");
                Updater.download(MainActivity.HOME + j.getString("url"), f);
                if (!j.getString("sha256").equalsIgnoreCase(Updater.sha256(f))) throw new Exception("檔案不完整");
                Updater.commit(a.getApplicationContext(), f, CLEANER, false);
                r.say("請在跳出的視窗按「安裝」", true);
            } catch (Exception e) {
                r.say("下載失敗，請確認網路後再試", true);
            } finally {
                f.delete();
                busy = false;
            }
        } }).start();
    }
}
