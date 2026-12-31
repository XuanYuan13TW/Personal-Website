# 宅十三助手 電腦版（原始碼）

Windows 桌面程式，開啟後直接載入 https://xuanyuan13tw.github.io/Personal-Website/ ，內容和網站同步。

- 需要 Windows 10／11 內建的 Microsoft Edge WebView2 執行階段
- 外部連結會用預設瀏覽器開啟
- 沒網路時顯示「重新連線」畫面
- 加上 `--widget` 參數會開「桌面精靈」（載入 widget.html），固定在螢幕右下角，可拖曳、置頂、收合，並能設定開機自動啟動
- 桌面精靈設定：不透明度 30%～100%、鎖定（滑鼠穿透，點不到）、最上層、開機啟動；右下角通知區圖示也能切換，設定存在 HKCU\Software\ZhaiZhaiZai13
- `--wallpaper`：桌布模式。開機自動啟動有兩份：登錄檔 Run 是開關，工作排程（walltask.go，帶 `--logon`）負責登入時馬上開。網址帶 `?wall=1`，sw.js 會先給存好的頁面，不等網路
- `--track`：背景記錄程式使用時間（usage.go、usagelog.go），沒有視窗，打開主視窗就自動開始，沒有開關。每天、每月、每次開機分開記，紀錄存在 %LOCALAPPDATA%\ZhaiZhaiZai13\usage.json
- `--off-timer`：倒數關機（shutdown.go、offstep.go），沒有視窗，倒數完或取消就結束
- 電腦監控（hwmon.go、hwparse.go、hwconf.go）：網頁叫 `zzMon` 才開始讀佔用、溫度和型號，每 3 秒一次，10 秒沒人要就停，不用系統管理員
- CPU 溫度和主機板風扇轉速（cputemp.go、superio.go，筆電是 laptopfan.go）：使用者在電腦監控頁按「開啟 CPU 溫度和風扇轉速」才會裝 PawnIO 驅動。`--cpu-temp-setup=`、`--cpu-temp-remove` 是安裝和移除，`--cpu-temp` 是排程工作叫起來讀溫度的小程式，放在 Program Files\ZhaiZhaiZai13。模組檔的來源和授權看 pawnio/README.md
- 檔案轉換（office.go）：網頁叫 `zzOfficePdf`，用 PowerShell 請電腦裡的 Word、Excel 轉成 PDF，巨集關掉，兩分鐘沒好就放棄

建置（在 Linux 或 Windows 都行）：

    go install github.com/josephspurrier/goversioninfo/cmd/goversioninfo@latest
    goversioninfo -64 -o resource_windows_amd64.syso versioninfo.json   # 圖示、manifest、檔案版本資訊
    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-H windowsgui -s -w" -o 宅十三助手.exe .

發新版時 versioninfo.json 的版本號也要跟 update.go 的 appVersion 一起改。檔案內有公司、產品名稱與版本資訊，防毒軟體比較不會當成來路不明的程式。

把產生的 宅十三助手.exe 放到 ../downloads/ 覆蓋即可。

## 自動更新（2.0 起）

每次開啟時和之後每 6 小時讀 `downloads/version.json`，`windows.version` 大於程式裡的 `appVersion` 就在背景下載、核對 SHA-256、換掉 exe。主程式下次開啟生效，桌面精靈會自己重開成新版。

發布新版：把 update.go 的 `appVersion` 加 1，建置後放到 `downloads/`，再改 `downloads/version.json` 的 `windows.version` 和 `sha256`（`sha256sum downloads/宅十三助手.exe`）。
