# 十三震天響（原始碼）

Windows 獨立程式，調整整台電腦的聲音。下載檔是 `downloads/十三震天響.exe`，入口在十三工具包。

- 畫面：`ui/`，包進 exe，不連網站。說明文字、推薦情境和數值都在 `ui/data.js`，換算成引擎設定在 `ui/core.js`
- 聲音：由 [Equalizer APO](https://sourceforge.net/projects/equalizerapo/)（GPLv2）處理。第一次使用時從官方網站下載、核對 SHA-256 再安裝，沒有包在 exe 裡
- `dsp/zz13dyn.c`：音量拉平、音量加大、防破音，做成 Equalizer APO 能載入的 VST 2 元件
- 把電腦聲音放進麥克風：`mic.go` 用 Windows 的程式錄音（process loopback，Windows 10 2004 起）錄聲音，經 `C:\ProgramData\ZhaiZhaiZai13Audio\mic.bin` 的共用記憶體（`micring.go`）交給麥克風端的元件 `dsp/zz13mic.c` 混進去。不用虛擬音效卡。`apps.go` 列出開著的程式
- 右鍵的小視窗（選單加混音）：`popup.go`
- 試用版：建置時 `-ldflags` 多加 `-X main.trial=1`，輸出成 `downloads/十三震天響_試用.exe`，不改 version.json。確認後才建正式檔
- 右下角圖示和開機啟動：`tray.go`，開機啟動用 `--tray`，點了圖示才建立畫面
- 音量混合器：`mixer.go`，調的是 Windows 內建音量混合器的同一組數值
- 設定寫在 Equalizer APO 的 `config\zz13-audio.txt`，`config.txt` 只留一行 Include。使用者原本有自己的設定時會先問，同意後備份成 `config.zz13-backup.txt`
- 個人設定存在 `%LOCALAPPDATA%\ZhaiZhaiZai13Audio\settings.json`
- `--setup [安裝檔]`、`--remove` 由程式自己用系統管理員身分呼叫，`--ok` 是更新前試開

建置（Linux）：

    x86_64-w64-mingw32-gcc -O2 -Wall -shared -static-libgcc -s -o dsp/zz13dyn.dll dsp/zz13dyn.c   # 有改 dsp 才需要，zz13mic 也一樣
    goversioninfo -64 -o resource_windows_amd64.syso versioninfo.json
    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-H windowsgui -s -w" -o ../downloads/十三震天響.exe .

發新版：`update.go` 的 appVersion 和 appVersionName、`versioninfo.json` 一起改，建置後更新 `downloads/version.json` 的 audio（version、sha256）。

測試：`GOOS=windows go test -c` 後在 Windows 或 wine 執行。
