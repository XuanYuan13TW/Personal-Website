package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;

import java.util.ArrayList;
import java.util.List;

/** 選快捷欄四格要放什麼。放小工具時桌面會打開，之後長按小工具的設定也是開這個。選了馬上存。 */
public class ShortcutSetup extends Activity {
    int id;
    AlertDialog dlg;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        boolean mine = false;
        for (int x : W.ids(this, ShortcutWidget.class)) if (x == id) mine = true;
        if (!mine) { finish(); return; }
        // 直接按返回也算完成，用預設的四樣，不然桌面會把剛放的小工具收掉
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        ShortcutWidget.refresh(this);
        cells();
    }

    @Override
    protected void onDestroy() {
        if (dlg != null) { dlg.setOnCancelListener(null); dlg.dismiss(); }
        super.onDestroy();
    }

    private AlertDialog.Builder box(String title) {
        return new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle(title);
    }

    /** 四格目前放什麼，點一格去換。 */
    void cells() {
        int[] r = ShortcutWidget.picked(this, id);
        String[] rows = new String[r.length];
        for (int i = 0; i < r.length; i++) rows[i] = "第 " + (i + 1) + " 格　" + name(r[i]);
        dlg = box("快捷欄：點一格來更換").setItems(rows, new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int cell) { choose(cell); }
        }).setPositiveButton("完成", new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int w) { finish(); }
        }).setOnCancelListener(new DialogInterface.OnCancelListener() {
            public void onCancel(DialogInterface d) { finish(); }
        }).create();
        dlg.show();
    }

    static String name(int item) { return ShortcutWidget.ITEMS[item][1] + " " + ShortcutWidget.ITEMS[item][2]; }

    /** 挑一樣放進這一格。清單裡 -1、-2 是分組標題。 */
    void choose(final int cell) {
        final List<Integer> at = new ArrayList<>();
        List<String> rows = new ArrayList<>();
        for (int i = 0; i < ShortcutWidget.ITEMS.length; i++) {
            if (i == 0) { at.add(-1); rows.add("── 十三工具 ──"); }
            if (i == ShortcutWidget.TOOLS) { at.add(-2); rows.add("── 十三工具包 ──"); }
            at.add(i);
            rows.add(name(i));
        }
        AlertDialog.Builder b = box("第 " + (cell + 1) + " 格要放什麼");
        ArrayAdapter<String> list = new ArrayAdapter<String>(b.getContext(), android.R.layout.simple_list_item_1, rows) {
            @Override public boolean areAllItemsEnabled() { return false; }
            @Override public boolean isEnabled(int p) { return at.get(p) >= 0; }
            @Override public View getView(int p, View old, ViewGroup g) {
                View v = super.getView(p, old, g);
                v.setAlpha(isEnabled(p) ? 1f : .6f);
                return v;
            }
        };
        dlg = b.setAdapter(list, new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int p) {
                ShortcutWidget.pick(ShortcutSetup.this, id, cell, at.get(p));
                cells();
            }
        }).setNegativeButton("返回", new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int w) { cells(); }
        }).setOnCancelListener(new DialogInterface.OnCancelListener() {
            public void onCancel(DialogInterface d) { cells(); }
        }).create();
        dlg.show();
    }
}
