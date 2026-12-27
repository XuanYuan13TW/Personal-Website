# 宅十三助手 手機版（原始碼）

Android App，開啟後直接載入 https://xuanyuan13tw.github.io/Personal-Website/ ，內容和網站同步。

- Android 7.0 以上
- 站內頁面留在 App 裡，外部連結用瀏覽器或對應的 App 開啟
- 返回鍵回上一頁，影片可全螢幕，工具頁可選擇檔案
- 沒網路時顯示「重新連線」畫面
- 手機桌面小工具：時鐘與連假（時鐘、日期、農曆、連假倒數、專區捷徑）、碼錶、倒數計時（時間到通知響鈴）、月曆（農曆、假日、換月）。連假資料建置時從 ../js/tw-holidays.js 複製
- App 裡的網頁會帶 `ZhaiZhaiZai13App` 標記，網站據此隱藏下載按鈕

建置（Linux，不需要 Gradle）：

    SITE=.. VCODE=3 VNAME=1.2 ./build.sh

需要 javac、apktool 2.10.0 內附的 aapt2 與 android-framework.jar、API 35 的 android.jar、dalvik-exchange、zipalign、apksigner。
更新版要用同一把簽章金鑰，手機才能直接覆蓋安裝。簽章密碼不在這個 repo：用環境變數 `KS_PASS` 傳入，或放在金鑰旁邊的同名 `.pass` 檔（例如 `zhaizhaizai13.jks` 配 `zhaizhaizai13.pass`）。金鑰和密碼檔都不要提交。產生的 build/ZhaiZhaiZai13.apk 放到 ../downloads/ 覆蓋即可。

## 桌面小工具的像素風（6.7 起）

- 桌面不會載入 App 的字型，所以小工具的字由 Px.java 用點陣檔 assets/zzpixel.bin（gen_glyphs.py 從 Fusion Pixel 12px 轉出，授權見 FONT_LICENSE_FusionPixel.txt）畫成圖
- 版面照常寫 TextView，gen_themes.py 建置時換成 ImageView，並畫出階梯切角外框、按鈕、點陣格線
- 程式用 `new Px(c, 版面)` 代替 RemoteViews，設定完呼叫 `done()`
- 會走的時間（TextClock、Chronometer）只能用系統字型，外面疊一層格線做成點陣效果

## 自動更新（1.3 起）

開 App 時（30 分鐘內最多一次）讀 `downloads/version.json`，`android.versionCode` 比較大就在背景下載 APK、核對 SHA-256，用 PackageInstaller 安裝。Android 12 以上、目前版本是 App 自己裝的，會在 App 退到背景時直接更新，不跳確認。其他情況跳出系統的更新確認，按一下安裝。

發布新版：`VCODE=<加 1> VNAME=<版本> bash build.sh`，APK 放到 `downloads/`，再改 `downloads/version.json` 的 `android.versionCode`、`versionName`、`sha256`。
