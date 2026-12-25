package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import java.util.Calendar;

/** 月曆小工具點日期：顯示那天的國定假日、節日、農曆和備註，可跳到 App 編輯備註。 */
public class DayActivity extends Activity {
    static final String[] WEEK = {"日", "一", "二", "三", "四", "五", "六"};

    AlertDialog dlg;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        show();
    }

    // 上一個日期的視窗還開著（按了主畫面鍵沒關）又點另一天：換成新點的那天
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        close();
        show();
    }

    @Override
    protected void onDestroy() { close(); super.onDestroy(); }

    void close() {
        if (dlg == null) return;
        dlg.setOnDismissListener(null);
        dlg.dismiss();
        dlg = null;
    }

    void show() {
        Uri u = getIntent().getData();
        final String key = u == null ? "" : u.getHost();
        int y, m, d;
        try {
            String[] p = key.split("-");
            y = Integer.parseInt(p[0]); m = Integer.parseInt(p[1]); d = Integer.parseInt(p[2]);
        } catch (Exception e) { finish(); return; }
        Holidays.load(this);
        Calendar day = Holidays.day(y, m, d);
        StringBuilder s = new StringBuilder();
        String ln = W.lunar(day);
        if (!ln.isEmpty()) s.append("農曆 ").append(ln).append('\n');
        String name = Holidays.nameOf(day);
        int wd = day.get(Calendar.DAY_OF_WEEK);
        s.append(name != null ? "🎌 " + name : (wd == Calendar.SATURDAY || wd == Calendar.SUNDAY) ? "週末假日" : "平日");
        String[] f = Festivals.of(day);
        if (f != null) s.append('\n').append("農".equals(f[0]) ? "農曆節日：" : "公曆節日：").append(f[1]);
        final String[] note = CalNotes.get(this, key);
        if (note != null) {
            s.append("\n\n📝 ").append(note[0]);
            if (!note[1].isEmpty()) s.append('\n').append(note[1]);
        }
        dlg = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(m + "月" + d + "日（" + WEEK[wd - 1] + "）")
                .setMessage(s.toString())
                .setPositiveButton(note != null ? "編輯備註" : "新增備註", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface di, int w) {
                        Intent i = new Intent(DayActivity.this, MainActivity.class);
                        i.setAction(Intent.ACTION_VIEW);
                        i.setData(Uri.parse(MainActivity.HOME + "#cal=" + key + "&edit"));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    }
                })
                .setNegativeButton("關閉", null)
                .create();
        dlg.setOnDismissListener(new DialogInterface.OnDismissListener() {
            public void onDismiss(DialogInterface di) { finish(); }
        });
        dlg.show();
    }
}
