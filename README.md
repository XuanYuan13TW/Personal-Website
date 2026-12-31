# 宅宅仔十三

個人網站，加上三個程式。網站放在 GitHub Pages：<https://xuanyuan13tw.github.io/Personal-Website/>

**推到 `main` 就會上線**，一兩分鐘內所有人都看得到。改 `downloads/version.json` 會讓所有人的程式自動更新。動這兩樣之前先看下面的「發布流程」。

## 資料夾

| 位置 | 內容 |
|---|---|
| `*.html` | 網站頁面。`index.html` 是首頁，`toolkit.html` 是十三工具包，`widget.html` 是電腦版的桌面精靈 |
| `tools/` | 十三工具包裡的工具，一個資料夾一個工具，大多自己一頁寫完 |
| `js/`、`css/`、`styles.css` | 多頁共用的程式和樣式 |
| `js/home/`、`css/home*.css` | 首頁的程式和樣式，一個功能一個檔 |
| `data/` | 天氣和油價，GitHub 每 20 分鐘自動更新（`.github/`），不要手改 |
| `desktop-app-src/` | 宅十三助手電腦版（Go）。說明在裡面的 README |
| `android-app-src/` | 宅十三助手手機版（Java）。說明在裡面的 README |
| `audio-app-src/` | 十三震天響，調整電腦音效（Go＋C）。說明在裡面的 README |
| `downloads/` | 給人下載的成品和版本資訊 `version.json` |
| `feedback-apps-script/` | 意見回饋的收件程式，貼到 Google 試算表用 |
| `scripts/` | 維護用的小程式 |
| `tests/` | 測試，用法在 [tests/README.md](tests/README.md) |

電腦版和手機版都是打開網站的外殼，所以改網頁會同時影響網站、電腦版和手機版。

## 在自己電腦上看

    python3 -m http.server 8000

打開 <http://localhost:8000/>。不需要安裝或編譯。

## 常見的修改

| 要改什麼 | 怎麼做 |
|---|---|
| 導覽列選單 | 改 `scripts/nav.html`，再跑 `python3 scripts/nav.py`，會套到全部頁面 |
| 國定假日（每年公告後） | 改 `js/tw-holidays.js`。首頁、精靈、工作日計算器、手機小工具都讀這份，手機版要重新建置 |
| 節日名稱 | 改 `js/festivals.js`，手機版建置時會讀同一份，要重新建置 |
| 共用的 CSS 或 JS | 改完跑 `python3 scripts/bump.py 版本號 檔案`，不然使用者會看到舊的 |
| 一般風格的背景圖形、卡片框線 | 改 `scripts/shape_css.py` 再跑一次，不要直接改 `css/shape.css` |
| 農曆 | 表格由 `scripts/lunar_table.js` 產生，`js/lunar.js` 和手機版 `Lunar.java` 各一份，要一起改 |
| 檔案轉換的元件 | `tools/file-converter/vendor/`，授權在裡面的 `授權.txt`。換 FFmpeg 要用 gzip 壓成 `ffmpeg-core.bin`，Cloudflare 單檔上限 25 MB |

## 要知道的規則

- 使用者的資料都存在自己的裝置（localStorage、IndexedDB），沒有伺服器。改存檔格式時，舊資料要讀得進來。
- 存資料用 `js/ask.js` 的 `zzStore(鍵, 值)`，存不進去時會跳提示。
- 配色由 `js/theme.js` 在載入後替換。新樣式沿用原本的顏色（`#F5DEB3`、`#0D1B2A`）就會自動跟著換。
- 網頁用 `window.ZZ13App` 判斷是不是在手機 App 裡，用 `window.openWidget` 判斷是不是在電腦版裡。
- `sw.js` 負責離線使用。由程式載入、頁面原始碼看不到的必要檔案，要加進裡面的 `EXTRA`。
- 天氣預設地點固定是臺北市中正區。

## 發布流程

1. 先做試用版，不動正式的檔案和下載連結。網頁另存一頁，例如 `trial.html`。電腦版另存 `_試用.exe`，做法在 `desktop-app-src/trial.go` 的開頭。
2. 跑測試。
3. 站長確認沒問題，才換掉正式檔案。程式要一起改版本號和 `downloads/version.json`。
4. 刪掉試用檔。

手機版一定要用原本的簽章金鑰，不然舊用戶無法更新。金鑰和密碼不在這裡，向站長拿。
