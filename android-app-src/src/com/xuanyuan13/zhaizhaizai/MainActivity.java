package com.xuanyuan13.zhaizhaizai;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * 宅十三助手 手機版：開啟後直接載入網站，內容和網站同步。
 * 站內連結留在 App 裡，外部連結交給瀏覽器或對應的 App。
 */
public class MainActivity extends Activity {
    static final String HOST = "xuanyuan13tw.github.io";
    static final String HOME = "https://" + HOST + "/Personal-Website/";
    /** 試用版用不同的套件名稱，跟正式版並存。首頁改開試用頁，不自動更新（build.sh 的 TRIAL=1） */
    static boolean trial(android.content.Context c) { return c.getPackageName().endsWith(".trial"); }
    static String home(android.content.Context c) { return trial(c) ? HOME + "trial.html" : HOME; }
    static final int REQ_FILE = 13, REQ_SOUND = 14, REQ_CAM = 15;
    android.webkit.PermissionRequest pendingCam;

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req != REQ_CAM || pendingCam == null) return;
        if (res.length > 0 && res[0] == android.content.pm.PackageManager.PERMISSION_GRANTED)
            pendingCam.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else pendingCam.deny();
        pendingCam = null;
    }
    int BG = Color.parseColor("#0D1B2A");
    static final int GOLD = Color.parseColor("#F5DEB3");

    FrameLayout root;
    WebView web;
    ProgressBar bar;
    LinearLayout offline;
    View fullView;
    WebChromeClient.CustomViewCallback fullCallback;
    ValueCallback<Uri[]> fileCallback;
    boolean mainFrameFailed;

    @Override
    protected void onCreate(Bundle state) {
        int st = T.appStyle(this);   // 跟著網站配色，開啟時不會先閃原本的藍色
        if (st != 0) setTheme(st);
        BG = T.bg(this);
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        root.setFitsSystemWindows(true);

        web = new WebView(this);
        web.setBackgroundColor(BG);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(GOLD));
        FrameLayout.LayoutParams bp = new FrameLayout.LayoutParams(-1, dp(3));
        bp.gravity = Gravity.TOP;
        root.addView(bar, bp);

        offline = buildOffline();
        offline.setVisibility(View.GONE);
        root.addView(offline, new FrameLayout.LayoutParams(-1, -1));

        setContentView(root);
        setupWeb();
        applyTheme();
        askNotificationOnce();

        // 有上次的狀態就接回去，接不回來（例如網頁程序被系統關掉）就重新載入那一頁，不要留白畫面
        if (state == null || web.restoreState(state) == null) {
            String last = state == null ? null : state.getString("zz_url");
            Uri data = last != null ? Uri.parse(last) : getIntent() != null ? getIntent().getData() : null;
            web.loadUrl(data != null && isOwn(data) ? data.toString() : home(this));
        }
    }

    // Android 13 以上要先允許通知，倒數計時小工具時間到才能跳提醒
    void askNotificationOnce() {
        if (android.os.Build.VERSION.SDK_INT < 33) return;
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        android.content.SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (p.getBoolean("asked_notify", false)) return;
        p.edit().putBoolean("asked_notify", true).apply();
        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 7);
    }

    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    boolean isOwn(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equalsIgnoreCase(u.getHost())
                && u.getPath() != null && u.getPath().toLowerCase().startsWith("/personal-website");
    }

    void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ZhaiZhaiZai13App/1.0");
        // 首頁天氣卡選了地點，天氣小工具跟著換
        final android.content.Context app = getApplicationContext();
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface
            public void setWeatherPlace(String county, String town) {
                if (county != null && town != null && county.length() < 10 && town.length() < 10)
                    WeatherWidget.setPlace(app, county, town);
            }

            // 網路檢測：各 App 網路用量（需要使用量存取權限）
            @android.webkit.JavascriptInterface
            public String netUsage(String range) { return NetUsage.query(app, range); }

            @android.webkit.JavascriptInterface
            public void openUsageAccess() { NetUsage.openSettings(app); }

            @android.webkit.JavascriptInterface
            public String saveText(String text, String name) {
                return Wallpaper.saveText(MainActivity.this, text, name);
            }

            // 網頁產生的檔案（圖片、壓縮檔）：App 的瀏覽器不會下載，由 js/app-bridge.js 分段傳過來存
            @android.webkit.JavascriptInterface
            public String fileBegin(String name, String mime) { return Wallpaper.fileBegin(MainActivity.this, name, mime); }

            @android.webkit.JavascriptInterface
            public boolean fileChunk(String id, String b64) { return Wallpaper.fileChunk(id, b64); }

            @android.webkit.JavascriptInterface
            public String fileEnd(String id) { return Wallpaper.fileEnd(MainActivity.this, id); }

            @android.webkit.JavascriptInterface
            public boolean saveImage(String b64, String name) {
                return Wallpaper.save(MainActivity.this, b64, name);
            }

            @android.webkit.JavascriptInterface
            public void setWallpaper(String hex) {
                Wallpaper.ask(MainActivity.this, hex, new Wallpaper.Say() {
                    public void say(final String msg) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                String js = "window.onZZWallpaper&&window.onZZWallpaper(" + org.json.JSONObject.quote(msg) + ")";
                                if (web != null) web.evaluateJavascript(js, null);
                            }
                        });
                    }
                });
            }

            @android.webkit.JavascriptInterface
            public void saveNotes(String json) {
                if (json != null && json.length() < 8_000_000) NotesWidget.save(app, json);
            }

            // ===== 鬧鐘（tools/alarm 頁面） =====
            @android.webkit.JavascriptInterface
            public String getAlarms() { return alarmState(app); }

            @android.webkit.JavascriptInterface
            public String setAlarms(String json) {
                if (json != null && json.length() < 200_000) Alarms.save(app, json);
                return alarmState(app);
            }

            @android.webkit.JavascriptInterface
            public void previewRing(String name, int vol) { preview(app, name, vol); }

            @android.webkit.JavascriptInterface
            public void stopRing() { preview(app, null, 0); }

            @android.webkit.JavascriptInterface
            public void pickSound() {
                runOnUiThread(new Runnable() { public void run() {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*");
                    try { startActivityForResult(i, REQ_SOUND); } catch (Exception e) { soundResult(false, null, null, "找不到可以選檔案的程式"); }
                } });
            }

            @android.webkit.JavascriptInterface
            public String deleteSound(String id) { Alarms.removeSound(app, id); Alarms.schedule(app); return alarmState(app); }

            /** 鬧鐘頁「預覽」：上方提示框跳出來給你看，不響鈴，8 秒後自己收掉。 */
            @android.webkit.JavascriptInterface
            public boolean previewBanner() {
                if (!AlarmBanner.allowed(app) || AlarmService.current != null) return false;
                runOnUiThread(new Runnable() { public void run() {
                    java.util.Calendar t = java.util.Calendar.getInstance();
                    try {
                        AlarmBanner.show(app, new org.json.JSONObject().put("h", t.get(java.util.Calendar.HOUR_OF_DAY)).put("m", t.get(java.util.Calendar.MINUTE))
                                .put("label", "這是預覽，不會響鈴").put("snooze", 5), bannerEnd, bannerEnd);
                    } catch (Exception ignored) { }
                    MAIN.removeCallbacks(bannerEnd);
                    MAIN.postDelayed(bannerEnd, 8000);
                } });
                return true;
            }

            @android.webkit.JavascriptInterface
            public void alarmPermission(String kind) {
                Intent i = null;
                if ("notif".equals(kind)) {
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 8);
                        return;
                    }
                    i = new Intent("android.settings.APP_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE", getPackageName());
                } else if ("full".equals(kind) && Build.VERSION.SDK_INT >= 34) {
                    i = new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", Uri.parse("package:" + getPackageName()));
                } else if ("overlay".equals(kind)) {
                    i = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()));
                } else if ("exact".equals(kind) && Build.VERSION.SDK_INT >= 31) {
                    i = new Intent("android.settings.REQUEST_SCHEDULE_EXACT_ALARM", Uri.parse("package:" + getPackageName()));
                }
                if (i != null) try { startActivity(i); } catch (Exception ignored) { }
            }

            @android.webkit.JavascriptInterface
            public void setTheme(String k) {
                if (!T.set(app, k)) return;
                refreshWidgets(app);
                runOnUiThread(new Runnable() { public void run() { applyTheme(); } });
            }

            @android.webkit.JavascriptInterface
            public void setStyle(String k) { if (T.setStyle(app, k)) refreshWidgets(app); }

            /** 有東西在響或在跑就回傳原因，網頁會擋下配色和風格的切換。 */
            @android.webkit.JavascriptInterface
            public String busyWhy() { return MainActivity.busyWhy(app); }

            /** 換風格：小工具先重畫，App 再重新開啟。 */
            @android.webkit.JavascriptInterface
            public void restart(String style) {
                T.setStyle(app, style);
                refreshWidgets(app);
                runOnUiThread(new Runnable() { public void run() {
                    app.startActivity(new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
                } });
            }

            @android.webkit.JavascriptInterface
            public void setCalNotes(String json) { CalNotes.save(app, json); }

            @android.webkit.JavascriptInterface
            public void setPeriodRemind(String json) { PeriodRemind.save(app, json); }

            @android.webkit.JavascriptInterface
            public boolean driveOn() { return DriveActivity.isOn(app); }

            @android.webkit.JavascriptInterface
            public void driveMode() {
                runOnUiThread(new Runnable() { public void run() {
                    startActivity(new android.content.Intent(MainActivity.this, DriveActivity.class));
                } });
            }

            // 碼錶、倒數：首頁、桌面小工具、通知共用。按了之後結果由 pushTimer 送回網頁
            @android.webkit.JavascriptInterface
            public String timerState() { W.syncBoot(app); return TimerNote.state(app); }

            @android.webkit.JavascriptInterface
            public void timer(final String cmd, final String ms) {
                runOnUiThread(new Runnable() { public void run() {
                    try { timerDo(app, cmd, ms); } catch (Throwable ignored) { }
                    pushTimer(app);
                } });
            }

            @android.webkit.JavascriptInterface
            public void navOnly() {
                runOnUiThread(new Runnable() { public void run() { DriveActivity.openMaps(MainActivity.this); } });
            }

            @android.webkit.JavascriptInterface
            public void btOnly() {
                runOnUiThread(new Runnable() { public void run() { startActivity(DriveActivity.btIntent(MainActivity.this)); } });
            }

            // 手機清理工具：有裝就打開，沒裝回 missing，再叫 getCleaner 下載安裝
            @android.webkit.JavascriptInterface
            public String openCleaner() { return OtherApp.open(MainActivity.this); }

            @android.webkit.JavascriptInterface
            public void getCleaner() {
                OtherApp.get(MainActivity.this, new OtherApp.Report() {
                    public void say(final String msg, final boolean end) {
                        runOnUiThread(new Runnable() { public void run() {
                            if (web != null) web.evaluateJavascript("window.onZZApp&&window.onZZApp('phone'," + org.json.JSONObject.quote(msg) + "," + end + ")", null);
                        } });
                    }
                });
            }

            @android.webkit.JavascriptInterface
            public void checkUpdate() {
                Updater.checkNow(MainActivity.this, new Updater.Report() {
                    public void say(final String msg) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                String js = "window.onZZUpdate&&window.onZZUpdate(" + org.json.JSONObject.quote(msg) + ")";
                                if (web != null) web.evaluateJavascript(js, null);
                            }
                        });
                    }
                });
            }
        }, "ZZ13App");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (isOwn(u) && !u.getPath().toLowerCase().endsWith(".exe") && !u.getPath().toLowerCase().endsWith(".apk")) return false;
                openOutside(u);
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String url, Bitmap icon) {
                mainFrameFailed = false;
                bar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                bar.setVisibility(View.GONE);
                if (!mainFrameFailed) offline.setVisibility(View.GONE);
                // 試用版從別頁回到正式首頁時，換回試用頁
                if (trial(MainActivity.this)) v.evaluateJavascript("if(!window.__zzTrialPage&&/\\/Personal-Website\\/(index\\.html)?$/i.test(location.pathname))location.replace('" + home(MainActivity.this) + "'+location.hash)", null);
            }

            // 手機記憶體不足時，系統會關掉網頁程序。不處理的話整個 App 會跟著閃退
            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                if (v == web) webGone();
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    mainFrameFailed = true;
                    offline.setVisibility(View.VISIBLE);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                bar.setProgress(p);
                bar.setVisibility(p >= 100 ? View.GONE : View.VISIBLE);
            }

            // 影片全螢幕
            @Override
            public void onShowCustomView(View view, CustomViewCallback cb) {
                if (fullView != null) { cb.onCustomViewHidden(); return; }
                fullView = view;
                fullCallback = cb;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(View.GONE);
                root.setFitsSystemWindows(false);
                setFullScreenUi(true);
            }

            @Override
            public void onHideCustomView() { exitFull(); }

            // 網頁要用相機（QR 掃描）：先拿到 App 的相機權限，再允許網頁使用
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest r) {
                runOnUiThread(new Runnable() { public void run() {
                    boolean cam = false;
                    for (String res : r.getResources()) if (android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) cam = true;
                    Uri o = r.getOrigin();   // origin 只有「https://網域/」沒有路徑，所以只比對網域
                    if (!cam || o == null || !"https".equals(o.getScheme()) || !HOST.equalsIgnoreCase(o.getHost())) { r.deny(); return; }
                    String[] want = {android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE};
                    if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) { r.grant(want); return; }
                    pendingCam = r;
                    requestPermissions(new String[]{android.Manifest.permission.CAMERA}, REQ_CAM);
                } });
            }

            // 工具頁的「選擇檔案」
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(fileIntent(p.getAcceptTypes(), p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String ua, String cd, String mime, long len) {
                openOutside(Uri.parse(url));
            }
        });
    }

    static final android.os.Handler MAIN = new android.os.Handler(android.os.Looper.getMainLooper());   // 離開 App 後預覽框也要收得掉
    static final Runnable bannerEnd = new Runnable() { public void run() { if (AlarmService.current == null) AlarmBanner.hide(); } };

    String goneUrl;      // 網頁程序被關掉時停在哪一頁
    boolean goneWait;    // 人不在 App 裡，回來再重開
    static long goneAt;

    void webGone() {
        goneUrl = web.getUrl();
        root.removeView(web);
        web.destroy();
        web = null;
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        long now = System.currentTimeMillis();
        if (now - goneAt < 10000) goneUrl = HOME;   // 同一頁剛開又壞掉，改回首頁，不要一直重開
        goneAt = now;
        if (Updater.front == this) recreate(); else goneWait = true;
    }

    void exitFull() {
        if (fullView == null) return;
        root.removeView(fullView);
        fullView = null;
        if (web != null) web.setVisibility(View.VISIBLE);
        root.setFitsSystemWindows(true);
        setFullScreenUi(false);
        if (fullCallback != null) fullCallback.onCustomViewHidden();
        fullCallback = null;
        root.requestApplyInsets();
    }

    @SuppressWarnings("deprecation")
    void setFullScreenUi(boolean on) {
        View d = getWindow().getDecorView();
        d.setSystemUiVisibility(on
                ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                : 0);
    }

    void openOutside(Uri u) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (ActivityNotFoundException ignored) { }
    }

    LinearLayout buildOffline() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BG);
        box.setClickable(true);
        int pad = dp(32);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("連不上網站");
        title.setTextColor(GOLD);
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView msg = new TextView(this);
        msg.setText("請確認網路連線後再試一次");
        msg.setTextColor(Color.argb(170, 255, 255, 255));
        msg.setTextSize(15);
        msg.setGravity(Gravity.CENTER);
        msg.setPadding(0, dp(10), 0, dp(24));
        box.addView(msg);

        Button retry = new Button(this);
        retry.setText("重新連線");
        retry.setTextColor(Color.parseColor("#1B1B1B"));
        retry.setAllCaps(false);
        GradientDrawable g = new GradientDrawable();
        g.setColor(GOLD);
        g.setCornerRadius(dp(10));
        retry.setBackground(g);
        retry.setPadding(dp(28), dp(10), dp(28), dp(10));
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                offline.setVisibility(View.GONE);
                if (web == null) return;
                String url = web.getUrl();
                if (url == null || url.startsWith("about:") || url.startsWith("data:")) web.loadUrl(HOME);
                else web.reload();
            }
        });
        box.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return box;
    }

    /** 選檔案。系統內建的 createIntent 不能一次選多個，accept 寫副檔名（.txt）時也會變成無效的類型。 */
    static Intent fileIntent(String[] accept, boolean many) {
        java.util.List<String> types = new java.util.ArrayList<String>();
        boolean any = false;
        if (accept != null) for (String group : accept) for (String t : group.split(",")) {
            t = t.trim();
            if (t.matches("[\\w*.+-]+/[\\w*.+-]+")) types.add(t);
            else if (!t.isEmpty()) any = true;   // 副檔名：雲端硬碟給的類型常常不準，乾脆都能選，網頁自己會檢查
        }
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(!any && types.size() == 1 ? types.get(0) : "*/*");
        if (!any && types.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        if (many) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        return i;
    }

    static Uri[] picked(int res, Intent data) {
        if (res != RESULT_OK || data == null) return null;
        android.content.ClipData cd = data.getClipData();
        if (cd != null && cd.getItemCount() > 0) {
            java.util.List<Uri> l = new java.util.ArrayList<Uri>();
            for (int i = 0; i < cd.getItemCount(); i++) if (cd.getItemAt(i).getUri() != null) l.add(cd.getItemAt(i).getUri());
            if (!l.isEmpty()) return l.toArray(new Uri[0]);
        }
        return data.getData() == null ? null : new Uri[]{data.getData()};
    }

    /** 鬧鐘頁上傳鈴聲：複製到 App 裡，確認能播放才收下。 */
    void importSound(final Uri u) {
        new Thread(new Runnable() { public void run() {
            String name = "自訂鈴聲", ext = "";
            try (android.database.Cursor cur = getContentResolver().query(u, null, null, null, null)) {
                if (cur != null && cur.moveToFirst()) {
                    int ni = cur.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                    int si = cur.getColumnIndex(android.provider.OpenableColumns.SIZE);
                    if (ni >= 0 && cur.getString(ni) != null) name = cur.getString(ni);
                    if (si >= 0 && cur.getLong(si) > 30L * 1024 * 1024) { soundResult(false, null, null, "檔案太大，請選 30 MB 以內的音檔"); return; }
                }
            } catch (Exception ignored) { }
            int dot = name.lastIndexOf('.');
            if (dot > 0 && name.length() - dot <= 5) { ext = name.substring(dot).toLowerCase(java.util.Locale.US).replaceAll("[^.a-z0-9]", ""); name = name.substring(0, dot); }
            if (name.length() > 40) name = name.substring(0, 40);
            String id = "c_" + System.currentTimeMillis() + ext;
            java.io.File dir = new java.io.File(getFilesDir(), "sounds");
            dir.mkdirs();
            java.io.File f = new java.io.File(dir, id);
            long total = 0;
            try (java.io.InputStream in = getContentResolver().openInputStream(u); java.io.OutputStream out = new java.io.FileOutputStream(f)) {
                byte[] buf = new byte[65536]; int r;
                while ((r = in.read(buf)) > 0) {
                    total += r;
                    if (total > 30L * 1024 * 1024) throw new java.io.IOException("too big");
                    out.write(buf, 0, r);
                }
            } catch (Exception e) {
                f.delete();
                soundResult(false, null, null, total > 30L * 1024 * 1024 ? "檔案太大，請選 30 MB 以內的音檔" : "讀不到這個檔案");
                return;
            }
            android.media.MediaPlayer mp = new android.media.MediaPlayer();
            try { mp.setDataSource(f.getAbsolutePath()); mp.prepare(); }
            catch (Exception e) { f.delete(); soundResult(false, null, null, "這個檔案無法播放，請換 mp3、m4a、ogg 或 wav"); return; }
            finally { mp.release(); }
            Alarms.addSound(MainActivity.this, id, name);
            soundResult(true, id, name, "已加入「" + name + "」");
        } }).start();
    }

    void soundResult(final boolean ok, final String id, final String name, final String msg) {
        runOnUiThread(new Runnable() { public void run() {
            try {
                String js = "window.onZZSound&&window.onZZSound(" + new org.json.JSONObject().put("ok", ok).put("id", id == null ? "" : id)
                        .put("name", name == null ? "" : name).put("msg", msg).toString() + ")";
                if (web != null) web.evaluateJavascript(js, null);
            } catch (Exception ignored) { }
        } });
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_SOUND) {
            if (res == RESULT_OK && data != null && data.getData() != null) importSound(data.getData());
            return;
        }
        if (req == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(picked(res, data));
            fileCallback = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri data = intent.getData();
        if (data == null || !isOwn(data)) return;
        if (web != null) web.loadUrl(data.toString());
        else goneUrl = data.toString();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        if (fullView != null) { exitFull(); return; }
        if (offline.getVisibility() == View.VISIBLE && web.canGoBack()) { offline.setVisibility(View.GONE); web.goBack(); return; }
        if (web.canGoBack()) { web.goBack(); return; }
        super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        String u = web != null ? web.getUrl() : goneUrl;
        if (u != null) out.putString("zz_url", u);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
        if (Updater.front == this) Updater.front = null;
        CookieManager.getInstance().flush();
    }

    private boolean opened;

    @Override
    protected void onStart() {
        super.onStart();
        opened = true;
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web == null) { if (goneWait) { goneWait = false; recreate(); } return; }
        web.onResume();
        // 從藍牙+導航視窗或設定回來，首頁按鈕跟著換「開啟／關閉」
        web.evaluateJavascript("window.onZZDrive&&window.onZZDrive()", null);
        try { DriveWidget.refresh(this); } catch (Throwable ignored) { }
        long ver = Updater.currentCode(this);
        if (W.prefs(this).getLong("drawn_ver", 0) != ver) {   // 更新後第一次打開：小工具萬一還是空白就補畫
            W.prefs(this).edit().putLong("drawn_ver", ver).apply();
            refreshWidgets(getApplicationContext());
        }
        try { Alarms.schedule(this); } catch (Throwable ignored) { }
        try { DayOff.start(this); } catch (Throwable ignored) { }
        Updater.front = this;
        pushTimer(getApplicationContext());   // 在背景時可能按了通知或小工具的按鈕
        if (opened) { opened = false; Updater.check(this); }   // 每次打開 App 或從背景切回來都查更新
        // App 在前景時網路一定能用，順便更新天氣小工具（10 分鐘內更新過就略過）
        if (W.ids(this, WeatherWidget.class).length > 0
                && System.currentTimeMillis() - W.prefs(this).getLong("wx_ok_at", 0) > 10 * 60 * 1000L)
            WeatherWidget.fetch(this, null);
    }

    @Override
    protected void onStop() {
        super.onStop();
        Updater.onBackground(this);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }

    /** 換配色後讓桌面上所有小工具重畫 */
    static android.media.MediaPlayer previewPlayer;
    static android.media.audiofx.LoudnessEnhancer previewBoost;

    /** 鬧鐘頁試聽鈴聲，name 是 null 就停止。 */
    static synchronized void preview(android.content.Context c, String name, int vol) {
        if (previewBoost != null) { previewBoost.release(); previewBoost = null; }
        if (previewPlayer != null) { try { previewPlayer.stop(); } catch (Exception ignored) { } previewPlayer.release(); previewPlayer = null; }
        if (name == null) return;
        try {
            android.media.MediaPlayer mp = new android.media.MediaPlayer();
            mp.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_ALARM)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            Alarms.setSource(c, mp, name);
            mp.prepare();
            float v = Math.max(0.1f, Math.min(1f, vol / 100f));
            mp.setVolume(v, v);
            previewBoost = Alarms.boost(mp, vol);
            mp.start();
            previewPlayer = mp;
        } catch (Exception ignored) { }
    }

    static void timerDo(android.content.Context c, String cmd, String ms) {
        if ("sw_toggle".equals(cmd)) new StopwatchWidget().onReceive(c, new Intent(StopwatchWidget.TOGGLE));
        else if ("sw_reset".equals(cmd)) new StopwatchWidget().onReceive(c, new Intent(StopwatchWidget.RESET));
        else if ("cd_toggle".equals(cmd)) new CountdownWidget().onReceive(c, new Intent(CountdownWidget.TOGGLE));
        else if ("cd_reset".equals(cmd)) new CountdownWidget().onReceive(c, new Intent(CountdownWidget.RESET));
        else if ("cd_start".equals(cmd)) new CountdownWidget().onReceive(c, new Intent(CountdownWidget.START).putExtra("ms", Long.parseLong(ms)));
        else if ("cd_done".equals(cmd) && W.prefs(c).getLong("cd_end", 0) - android.os.SystemClock.elapsedRealtime() < 1000)
            new CountdownWidget().onReceive(c, new Intent(CountdownWidget.DONE));
    }

    /** 首頁在前景時，碼錶、倒數有變動就告訴網頁。 */
    static void pushTimer(final android.content.Context c) {
        final android.app.Activity a = Updater.front;
        if (!(a instanceof MainActivity)) return;
        a.runOnUiThread(new Runnable() { public void run() {
            WebView w = ((MainActivity) a).web;
            if (w != null) w.evaluateJavascript("window.onZZTimer&&window.onZZTimer(" + TimerNote.state(c) + ")", null);
        } });
    }

    static String busyWhy(android.content.Context c) {
        if (AlarmService.current != null) return "鬧鐘正在響，關閉鬧鐘後才能切換";
        try { if (previewPlayer != null && previewPlayer.isPlaying()) return "鈴聲正在響，停止後才能切換"; } catch (Exception ignored) { }
        android.content.SharedPreferences p = W.prefs(c);
        if (p.getBoolean("sw_run", false)) return "碼錶正在跑，暫停後才能切換";
        if (p.getBoolean("cd_run", false) && p.getLong("cd_end", 0) > android.os.SystemClock.elapsedRealtime()) return "倒數計時正在跑，暫停後才能切換";
        return "";
    }

    static String alarmState(android.content.Context c) {
        try {
            Alarms.cleanSkips(c);   // 已經過了的「跳過這次」先清掉，頁面才不會顯示舊的
            org.json.JSONObject o = new org.json.JSONObject();
            o.put("alarms", Alarms.list(c)).put("vol", Alarms.volume(c)).put("sounds", Alarms.sounds(c)).put("pin", Alarms.pinned(c)).put("cdSound", Alarms.p(c).getString("cd_sound", "notify"))
                    .put("cdVol", Alarms.p(c).getInt("cd_vol", 100)).put("cdMute", Alarms.p(c).getBoolean("cd_mute", false)).put("skips", Alarms.skips(c));
            long[] n = Alarms.next(c);
            if (n != null) o.put("next", new org.json.JSONObject().put("id", n[0]).put("at", n[1]).put("when", Alarms.when(n[1]))
                    .put("left", Alarms.left(n[1])).put("snooze", n[2] == 1));
            android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
            o.put("notif", nm.areNotificationsEnabled());
            o.put("full", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
            o.put("exact", Alarms.exactOk(c));
            o.put("overlay", AlarmBanner.allowed(c)).put("banner", AlarmBanner.enabled(c));
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    static void refreshWidgets(android.content.Context c) {
        try { AlarmWidget.refresh(c); } catch (Throwable ignored) { }
        try { DriveWidget.refresh(c); } catch (Throwable ignored) { }
        try { NavWidget.refresh(c); } catch (Throwable ignored) { }
        try { CalcWidget.refresh(c); } catch (Throwable ignored) { }
        try { ShortcutWidget.refresh(c); } catch (Throwable ignored) { }
        try { WidgetProvider.refreshAll(c); } catch (Throwable ignored) { }
        try { CalendarWidget.renderAll(c); } catch (Throwable ignored) { }
        try { ComboWidget.renderAll(c); } catch (Throwable ignored) { }
        try { CountdownWidget.render(c); } catch (Throwable ignored) { }
        try { StopwatchWidget.render(c); } catch (Throwable ignored) { }
        try { WeatherWidget.render(c); } catch (Throwable ignored) { }
        try { NotesWidget.refreshAll(c); } catch (Throwable ignored) { }
    }

    /** 換配色後：視窗、狀態列馬上換，Android 13 起下次開啟的啟動畫面也換。 */
    void applyTheme() {
        BG = T.bg(this);
        int st = T.appStyle(this);
        android.content.res.TypedArray a = obtainStyledAttributes(st != 0 ? st : R.style.AppTheme,
                new int[]{android.R.attr.statusBarColor, android.R.attr.windowLightStatusBar});
        int barColor = a.getColor(0, 0xFF070F18);
        boolean light = a.getBoolean(1, false);
        a.recycle();
        getWindow().setStatusBarColor(barColor);
        getWindow().setNavigationBarColor(barColor);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(BG));
        View d = getWindow().getDecorView();
        int f = d.getSystemUiVisibility();
        d.setSystemUiVisibility(light ? f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        if (root != null) root.setBackgroundColor(BG);
        if (web != null) web.setBackgroundColor(BG);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            try { getSplashScreen().setSplashScreenTheme(st != 0 ? st : R.style.AppTheme); } catch (Throwable ignored) { }
        }
    }
}
