# 宅宅仔十三 手機版（原始碼）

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
更新版要用同一把簽章金鑰，手機才能直接覆蓋安裝。產生的 build/ZhaiZhaiZai13.apk 放到 ../downloads/ 覆蓋即可。

## 自動更新（1.3 起）

開 App 時（30 分鐘內最多一次）讀 `downloads/version.json`，`android.versionCode` 比較大就在背景下載 APK、核對 SHA-256，用 PackageInstaller 安裝。Android 12 以上、目前版本是 App 自己裝的，會在 App 退到背景時直接更新，不跳確認。其他情況跳出系統的更新確認，按一下安裝。

發布新版：`VCODE=<加 1> VNAME=<版本> bash build.sh`，APK 放到 `downloads/`，再改 `downloads/version.json` 的 `android.versionCode`、`versionName`、`sha256`。
