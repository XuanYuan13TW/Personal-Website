# 宅十三助手 電腦版（原始碼）

Windows 桌面程式，開啟後直接載入 https://xuanyuan13tw.github.io/Personal-Website/ ，內容和網站同步。

- 需要 Windows 10／11 內建的 Microsoft Edge WebView2 執行階段
- 外部連結會用預設瀏覽器開啟
- 沒網路時顯示「重新連線」畫面
- 加上 `--widget` 參數會開「桌面精靈」（載入 widget.html），固定在螢幕右下角，可拖曳、置頂、收合，並能設定開機自動啟動
- 桌面精靈設定：不透明度 30%～100%、鎖定（滑鼠穿透，點不到）、最上層、開機啟動；右下角通知區圖示也能切換，設定存在 HKCU\Software\ZhaiZhaiZai13

建置（在 Linux 或 Windows 都行）：

    go install github.com/akavel/rsrc@latest
    rsrc -manifest app.manifest -ico icon.ico -arch amd64 -o rsrc_windows_amd64.syso
    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-H windowsgui -s -w" -o ZhaiZhaiZai13.exe .

把產生的 ZhaiZhaiZai13.exe 放到 ../downloads/ 覆蓋即可。

## 自動更新（2.0 起）

程式開啟 15 秒後和之後每 6 小時讀 `downloads/version.json`，`windows.version` 大於程式裡的 `appVersion` 就在背景下載、核對 SHA-256、換掉 exe。主程式下次開啟生效，桌面精靈會自己重開成新版。

發布新版：把 update.go 的 `appVersion` 加 1，建置後放到 `downloads/`，再改 `downloads/version.json` 的 `windows.version` 和 `sha256`（`sha256sum downloads/ZhaiZhaiZai13.exe`）。
