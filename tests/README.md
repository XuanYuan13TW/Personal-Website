# 測試

## 網站

需要 Node 18 以上和 Python 3。第一次先安裝，在 repo 外面的資料夾也行：

    npm install -g playwright lunar-javascript
    npx playwright install chromium
    pip install pillow
    export NODE_PATH=$(npm root -g)

執行：

    node tests/run.js                              # 全部，約 3 分鐘
    node tests/run.js 首頁 筆記                     # 檔名有這些字的
    PAGE=trial.html      node tests/run.js 首頁     # 用試用頁代替首頁來測
    STY=normal node tests/run.js                   # 指定風格：normal 一般、pixel 像素

會自己開本機伺服器（埠號 8813），結果和截圖放在系統暫存資料夾的 `zz13-tests/`。

結果有三種：

- 通過：腳本自己比對過答案。
- 跑完：沒有當掉，但腳本只列出數值或截圖，對不對要自己打開結果看。
- 失敗：列出哪裡不對。

`效能_`、`安全_亂點亂填`、`無障礙_六種配色文字對比` 比較久，指名才會跑。

檔名開頭代表測哪裡：全站、首頁、工具、筆記、精靈（桌面精靈）、電腦版、無障礙、安全、效能。手機 App 和電腦版的部分是在瀏覽器裡模擬，不是真的裝置。

## 電腦版

    bash tests/desktop/run.sh

需要 Go 和 Python 3，在 Linux 跑，約 45 秒。測使用時間、倒數關機、螢幕挑選、電腦監控的換算、背景記錄、自動更新。

## 十三震天響

測試在 `audio-app-src/*_test.go`，跑法看那裡的 README。

## 手機版

還沒搬進來。
