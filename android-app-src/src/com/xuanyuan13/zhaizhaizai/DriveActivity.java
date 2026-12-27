package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

/**
 * 開啟藍牙+導航（以前叫行車模式）。藍牙、定位、Google 地圖、神盾測速任一個開著就算「開啟中」，點了問要不要關閉；
 * 全關著就問要不要開啟。首頁按鈕（ZZ13App.driveMode）和桌面小工具都開這個畫面。
 * 「只開導航」按鈕（ZZ13App.navOnly）只用 openMaps，不碰藍牙和神盾。
 * 「只開藍牙」（ZZ13App.btOnly、快捷欄）用 btIntent 開這個畫面，只跳系統的藍牙詢問，不碰其他的。
 * 別的 App 有沒有在跑讀不到，所以地圖和神盾用「我們開過、還沒關」記在 prefs drive_apps。
 */
public class DriveActivity extends Activity {
    static final String NAME = "藍牙+導航";
    static final String SHIELD = "tw.com.ainvest.outpack";      // 神盾測速照相
    static final String MAPS = "com.google.android.apps.maps";
    static final String ITEMS = "藍牙、導航、Google 地圖、神盾測速";
    static final int REQ_BT_PERM = 21, REQ_BT_ON = 22, REQ_BT_OFF = 23;
    final Handler h = new Handler(Looper.getMainLooper());
    static final String BT_ONLY = "bt_only";
    boolean started, closing, waitShield, mapsDone, btOnly;
    final Runnable mapsRun = new Runnable() { public void run() { maps(); } };

    // ---- 狀態 ----
    static BluetoothAdapter adapter(Context c) {
        BluetoothManager m = (BluetoothManager) c.getSystemService(BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    static boolean btOn(Context c) {
        try { BluetoothAdapter a = adapter(c); return a != null && a.isEnabled(); } catch (Throwable e) { return false; }
    }

    static boolean locOn(Context c) {
        try {
            LocationManager lm = (LocationManager) c.getSystemService(LOCATION_SERVICE);
            if (lm == null) return false;
            if (Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled();
            return lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (Throwable e) { return false; }
    }

    static boolean appsOn(Context c) { return W.prefs(c).getBoolean("drive_apps", false); }

    static void setApps(Context c, boolean on) { W.prefs(c).edit().putBoolean("drive_apps", on).apply(); }

    /** 藍牙、定位（導航）、地圖、神盾任一個開著就是開啟中。 */
    static boolean isOn(Context c) { return btOn(c) || locOn(c) || appsOn(c); }

    // ---- 畫面 ----
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null && b.getBoolean("started")) {
            started = true; closing = b.getBoolean("closing"); asking = b.getBoolean("asking"); btOnly = b.getBoolean(BT_ONLY);
            // 畫面被系統重建：還在等藍牙那個詢問就接著等，不然直接結束，免得留一個看不見的視窗擋住點擊
            if (!asking) finish();
            return;
        }
        begin(getIntent());
    }

    static Intent btIntent(Context c) { return new Intent(c, DriveActivity.class).setAction(BT_ONLY); }

    void begin(Intent i) {
        btOnly = i != null && BT_ONLY.equals(i.getAction());
        if (!btOnly) { ask(); return; }
        started = true;
        if (adapter(this) == null) { say("這支手機沒有藍牙"); finish(); }
        else if (btOn(this)) { say("藍牙已經開著"); finish(); }
        else bluetooth();
    }

    // 上次的詢問還開著（按了主畫面鍵沒選）又點一次：照現在的狀態重新問
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (started) return;
        if (dlg != null) { dlg.setOnDismissListener(null); dlg.dismiss(); }
        begin(i);
    }

    AlertDialog dlg;
    boolean asking;   // 正在等系統的藍牙權限或開關詢問

    void ask() {
        closing = isOn(this);
        AlertDialog d = dlg = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(closing ? "🚗 關閉" + NAME : "🚗 開啟" + NAME)
                .setMessage(closing ? "是否關閉" + ITEMS + "？" : "是否開啟" + ITEMS + "？")
                .setPositiveButton("是", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface di, int w) {
                        started = true;
                        if (closing) stopApps(); else bluetooth();
                    }
                })
                .setNegativeButton("否", null)
                .create();
        d.setOnDismissListener(new DialogInterface.OnDismissListener() {
            public void onDismiss(DialogInterface di) { if (!started) finish(); }
        });
        d.show();
    }

    @Override
    protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); o.putBoolean("started", started); o.putBoolean("closing", closing); o.putBoolean("asking", asking); o.putBoolean(BT_ONLY, btOnly); }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (dlg != null) { dlg.setOnDismissListener(null); dlg.dismiss(); }
        stopLocWait();
        h.removeCallbacks(giveUp);
        try { DriveWidget.refresh(getApplicationContext()); } catch (Throwable ignored) { }
    }

    boolean btPermOk() {
        return Build.VERSION.SDK_INT < 31 || checkSelfPermission("android.permission.BLUETOOTH_CONNECT") == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req != REQ_BT_PERM) return;
        asking = false;
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (btOnly) { if (ok) bluetooth(); else { say("沒有藍牙權限，沒辦法開藍牙"); finish(); } }
        else if (closing) { if (ok) btOff(); else { say("沒有藍牙權限，先略過藍牙"); locationOff(); } }
        else { if (ok) bluetooth(); else { say("沒有藍牙權限，先略過藍牙"); apps(); } }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        asking = false;
        if (btOnly) { if (res == RESULT_OK) say("藍牙已開啟"); finish(); }
        else if (req == REQ_BT_ON) apps();
        else if (req == REQ_BT_OFF) locationOff();
    }

    // ---- 開啟 ----
    /** Android 13 起 App 不能直接開藍牙，系統會跳「允許開啟藍牙」。 */
    void bluetooth() {
        if (adapter(this) == null || btOn(this)) { apps(); return; }
        if (!btPermOk()) { asking = true; requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, REQ_BT_PERM); return; }
        try { asking = true; startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), REQ_BT_ON); }
        catch (Throwable e) {
            asking = false;
            if (!btOnly) { apps(); return; }
            try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); say("請在這裡把藍牙打開"); }
            catch (Throwable ignored) { }
            finish();
        }
    }

    /** 先開神盾測速讓它在背景跑，再開 Google 地圖駕駛模式蓋在上面（定位由地圖自己要求開）。 */
    void apps() {
        setApps(this, true);
        if (getPackageManager().getLaunchIntentForPackage(SHIELD) == null) {
            say("找不到神盾測速照相，請先到 Play 商店安裝");
            maps();
            return;
        }
        if (locOn(this)) { shieldThenMaps(); return; }
        // 定位關著時神盾會自己跳定位設定。先開地圖，讓地圖在導航裡問、按確定開定位，
        // 定位一開再開神盾，最後把地圖叫回前面。
        openMaps(this);
        locWait = new android.content.BroadcastReceiver() {
            public void onReceive(Context c, Intent i) {
                if (!locOn(c) || locWait == null) return;
                stopLocWait();
                h.removeCallbacks(giveUp);
                if (startShield()) h.postDelayed(mapsRun, 3000); else maps();
            }
        };
        android.content.IntentFilter f = new android.content.IntentFilter(LocationManager.PROVIDERS_CHANGED_ACTION);
        f.addAction(LocationManager.MODE_CHANGED_ACTION);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(locWait, f, 4 /* RECEIVER_NOT_EXPORTED */);
        else registerReceiver(locWait, f);
        h.postDelayed(giveUp, 60000);
    }

    android.content.BroadcastReceiver locWait;
    final Runnable giveUp = new Runnable() { public void run() { stopLocWait(); finish(); } };

    void stopLocWait() {
        if (locWait == null) return;
        try { unregisterReceiver(locWait); } catch (Throwable ignored) { }
        locWait = null;
    }

    boolean startShield() {
        Intent shield = getPackageManager().getLaunchIntentForPackage(SHIELD);
        if (shield == null) return false;
        try { shield.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getApplicationContext().startActivity(shield); return true; }
        catch (Throwable e) { return false; }
    }

    void shieldThenMaps() {
        if (!startShield()) { maps(); return; }
        // 神盾冷啟動慢時，地圖太早蓋上去，神盾畫面根本不會建立。
        // 等神盾畫面真的出現（這個視窗 onStop）再過 1.5 秒開地圖；最慢 8 秒，仍在系統 10 秒寬限內。
        waitShield = true;
        h.postDelayed(mapsRun, 8000);
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (waitShield) {
            waitShield = false;
            h.removeCallbacks(mapsRun);
            h.postDelayed(mapsRun, 1500);
        }
    }

    void maps() {
        if (mapsDone) return;
        mapsDone = true;
        waitShield = false;
        openMaps(this);
        finish();
    }

    /** 直接進 Google 地圖的駕駛導航。 */
    static Intent navIntent() {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:/?free=1&mode=d&entry=fnls"))
                .setPackage(MAPS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static void openMaps(Context c) {
        Intent nav = navIntent();
        try {
            c.getApplicationContext().startActivity(nav);
        } catch (ActivityNotFoundException e) {
            Intent open = c.getPackageManager().getLaunchIntentForPackage(MAPS);
            if (open != null) {
                try { open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); c.getApplicationContext().startActivity(open); }
                catch (Throwable ignored) { }
            } else say(c, "找不到 Google 地圖");
        } catch (Throwable ignored) { }
    }

    // ---- 關閉 ----
    /** 結束神盾和地圖在背景的程式；地圖還在導航時系統不讓別的 App 關，要在地圖裡按結束。 */
    void stopApps() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            am.killBackgroundProcesses(SHIELD);
            am.killBackgroundProcesses(MAPS);
        } catch (Throwable ignored) { }
        setApps(this, false);
        if (adapter(this) == null || !btOn(this)) { locationOff(); return; }
        if (!btPermOk()) { asking = true; requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, REQ_BT_PERM); return; }
        btOff();
    }

    /** 跟開啟一樣，系統會跳「允許關閉藍牙」。 */
    void btOff() {
        try { asking = true; startActivityForResult(new Intent("android.bluetooth.adapter.action.REQUEST_DISABLE"), REQ_BT_OFF); }
        catch (Throwable e) {
            asking = false;
            try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); say("請在這裡把藍牙關掉"); }
            catch (Throwable ignored) { }
            finish();
        }
    }

    /** 開啟時定位交給地圖在導航裡問；關閉時 App 不能自己關定位，打開定位設定讓使用者按一下。 */
    void locationOff() {
        if (locOn(this)) {
            try { startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)); say("請在這裡把定位關掉"); }
            catch (Throwable ignored) { }
        } else say(NAME + "已關閉");
        finish();
    }

    void say(String s) { say(this, s); }

    static void say(Context c, String s) { Toast.makeText(c.getApplicationContext(), s, Toast.LENGTH_LONG).show(); }
}
