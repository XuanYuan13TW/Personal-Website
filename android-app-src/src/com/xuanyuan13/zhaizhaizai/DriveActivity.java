package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.ActivityNotFoundException;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

/**
 * 一鍵駕駛模式：問一次，選「是」就依序開藍牙、神盾測速、Google 地圖駕駛模式（地圖會自己要求開定位）。
 * 首頁按鈕（ZZ13App.driveMode）和桌面小工具都開這個畫面。
 */
public class DriveActivity extends Activity {
    static final String SHIELD = "tw.com.ainvest.outpack";      // 神盾測速照相
    static final String MAPS = "com.google.android.apps.maps";
    static final int REQ_BT_PERM = 21, REQ_BT_ON = 22;
    final Handler h = new Handler(Looper.getMainLooper());
    boolean started;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) { started = b.getBoolean("started"); if (started) return; }
        AlertDialog d = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("🚗 一鍵駕駛模式")
                .setMessage("是否開啟藍牙、導航、Google 地圖、神盾測速？")
                .setPositiveButton("是", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface di, int w) { started = true; bluetooth(); }
                })
                .setNegativeButton("否", null)
                .create();
        d.setOnDismissListener(new DialogInterface.OnDismissListener() {
            public void onDismiss(DialogInterface di) { if (!started) finish(); }
        });
        d.show();
    }

    @Override
    protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); o.putBoolean("started", started); }

    BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    /** 第一步：藍牙。Android 13 起 App 不能直接開，系統會跳「允許開啟藍牙」，按允許就好。 */
    void bluetooth() {
        BluetoothAdapter a = adapter();
        if (a == null) { apps(); return; }
        if (Build.VERSION.SDK_INT >= 31 && checkSelfPermission("android.permission.BLUETOOTH_CONNECT") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, REQ_BT_PERM);
            return;
        }
        boolean on = false;
        try { on = a.isEnabled(); } catch (Throwable ignored) { }
        if (on) { apps(); return; }
        try {
            startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), REQ_BT_ON);
        } catch (Throwable e) {
            apps();
        }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req != REQ_BT_PERM) return;
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) bluetooth();
        else { say("沒有藍牙權限，先略過藍牙"); apps(); }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_BT_ON) apps();
    }

    /** 第二步：先開神盾測速，讓它在背景跑，再開 Google 地圖駕駛模式蓋在上面。 */
    void apps() {
        Intent shield = getPackageManager().getLaunchIntentForPackage(SHIELD);
        boolean shieldOk = false;
        if (shield != null) {
            try { shield.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(shield); shieldOk = true; }
            catch (Throwable ignored) { }
        }
        if (!shieldOk) say("找不到神盾測速照相，請先到 Play 商店安裝");
        // 剛開過畫面的 10 秒內系統允許再開下一個 App，等神盾啟動完再開地圖
        h.postDelayed(new Runnable() { public void run() { maps(); } }, shieldOk ? 2500 : 0);
    }

    void maps() {
        Intent nav = new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:/?free=1&mode=d&entry=fnls"));
        nav.setPackage(MAPS);
        nav.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getApplicationContext().startActivity(nav);
        } catch (ActivityNotFoundException e) {
            Intent open = getPackageManager().getLaunchIntentForPackage(MAPS);
            if (open != null) {
                try { open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getApplicationContext().startActivity(open); }
                catch (Throwable ignored) { }
            } else say("找不到 Google 地圖");
        } catch (Throwable ignored) { }
        finish();
    }

    void say(String s) { Toast.makeText(getApplicationContext(), s, Toast.LENGTH_LONG).show(); }
}
