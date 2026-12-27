// 十三震天響：調整整台電腦聲音的獨立程式。
// 畫面放在 ui/（包進 exe，不連網站），聲音由免費開源的 Equalizer APO 處理，這個程式負責安裝引導和寫設定。
package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const (
	siteURL  = "https://xuanyuan13tw.github.io/Personal-Website/"
	appTitle = "十三震天響"
)

var (
	//go:embed ui/index.html
	uiPage string
	//go:embed ui/data.js
	uiData string
	//go:embed ui/core.js
	uiCore string
	//go:embed dsp/zz13dyn.dll
	dynDLL []byte
	//go:embed dsp/zz13mic.dll
	micDLL []byte

	user32         = windows.NewLazySystemDLL("user32.dll")
	procFindWindow = user32.NewProc("FindWindowW")
	procShowWindow = user32.NewProc("ShowWindow")
	procForeground = user32.NewProc("SetForegroundWindow")
	procIsIconic   = user32.NewProc("IsIconic")
	procMessageBox = user32.NewProc("MessageBoxW")
	procGetDpi     = user32.NewProc("GetDpiForSystem")
	procMetrics    = user32.NewProc("GetSystemMetrics")
)

// 試用版建置時用 -X main.trial=1 打開。試用版不改 downloads/version.json，確認後才上市
var trial string

func verName() string {
	if trial != "" {
		return strings.Replace(appVersionName, "測試版", "試用版", 1)
	}
	return appVersionName
}

func utf16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
func itoa(i int) string      { return strconv.Itoa(i) }

func page() string {
	return strings.NewReplacer("/*DATA*/", uiData, "/*CORE*/", uiCore).Replace(uiPage)
}

// 設定放在 %LOCALAPPDATA%\ZhaiZhaiZai13Audio
func dataDir() string {
	d := filepath.Join(os.Getenv("LOCALAPPDATA"), "ZhaiZhaiZai13Audio")
	_ = os.MkdirAll(d, 0o755)
	return d
}

func main() {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "--ok": // 更新前試開用，開得起來就好
			return
		case "--setup": // 以系統管理員身分執行
			os.Exit(setupElevated(os.Args[2:]))
		case "--remove":
			os.Exit(removeElevated())
		}
	}

	born := time.Now()
	reopen, hidden := slices.Contains(os.Args, "--reopen"), slices.Contains(os.Args, "--tray")
	told := slices.Contains(os.Args, "--told")
	if reopen && !hidden && !slices.Contains(os.Args, "--show") { // 自動更新後只回到右下角，不跳出畫面。舊版不會帶 --show
		hidden, told = true, true
	}
	m, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13AudioMutex"))
	if err == windows.ERROR_ALREADY_EXISTS {
		if reopen { // 更新後重開：等舊的關掉
			m = waitMutexGone(m)
		}
		if trial != "" && !reopen { // 試用版：請正式版先關掉，不用自己去按結束
			quitExisting()
			m = waitMutexGone(m)
		}
		if m == 0 || !reopen && trial == "" {
			if !hidden {
				showExisting()
			}
			return
		}
	}
	defer windows.CloseHandle(m)

	runtime.LockOSThread() // 圖示和畫面的訊息都在這個執行緒收
	cleanupOldExe()
	fixAutoStart()
	var (
		view    atomic.Pointer[webview2.WebView]
		updated atomic.Bool
		opened  atomic.Bool
		want    = !hidden
	)
	t := newTray(func() { want = true; opened.Store(true) })
	defer t.remove()
	refreshIcons()
	// 剛更新重開過，10 分鐘內不再自動重開，免得一直循環
	justReopened := func() bool { return reopen && time.Since(born) < 10*time.Minute }
	onUpdated := func() {
		updated.Store(true)
		if v := view.Load(); v != nil {
			(*v).Dispatch(func() { (*v).Eval("window.azUpdated && azUpdated()") })
			return
		}
		if !hidden || justReopened() {
			return
		}
		for t.popupOpen() { // 右鍵的小視窗開著，等收起來
			time.Sleep(2 * time.Second)
		}
		if !opened.Load() && restartSelf("--reopen", "--tray") { // 只有圖示時沒人在用，直接換新版
			_, _, _ = procPostMessage.Call(t.hwnd, wmTrayQuit, 0, 0)
		}
	}
	autoUpdate(onUpdated)
	if told {
		t.balloon("十三震天響更新好了", "已換成"+verName()+"，收在右下角。點圖示打開畫面。")
	}
	if !t.wait(&want) {
		return
	}

	w, h := windowSize()
	v := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  filepath.Join(dataDir(), "webview"),
		WindowOptions: webview2.WindowOptions{
			Title: appTitle, Width: w, Height: h, IconId: 2, // 1 是 manifest，2 是圖示
			Center: true,
		},
	})
	if v == nil {
		_, _, _ = procMessageBox.Call(0, uintptr(unsafe.Pointer(utf16("這台電腦缺少 Microsoft Edge WebView2，請先到微軟網站安裝，再開啟十三震天響。"))), uintptr(unsafe.Pointer(utf16(appTitle))), 0x30)
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", "https://developer.microsoft.com/microsoft-edge/webview2/").Start()
		return
	}
	defer v.Destroy()

	hwnd := uintptr(v.Window())
	t.open = func() {
		showWindow(hwnd)
		v.Eval("window.azShown && azShown(true," + strconv.FormatBool(updated.Load()) + ")")
	}
	t.stop = func() { v.Eval("window.azMicStop && azMicStop()") }
	t.changed = func() { v.Eval("window.azAutoDraw && azAutoDraw(" + strconv.FormatBool(autoStart()) + ")") }
	t.pick = func(key string) {
		v.Eval("window.azPick && azPick(" + strconv.Quote(key) + ")")
		if s := readState(); !s.Engine || s.Foreign { // 還沒裝好，打開畫面看怎麼做
			t.open()
		}
	}
	catchClose(hwnd, func() {
		_, _, _ = procShowWindow.Call(hwnd, 0)
		v.Eval("window.azShown && azShown(false)")
		if t.sharing {
			t.balloon("電腦聲音還在放進麥克風", "對方還聽得到。要停止，在右下角的圖示按右鍵。")
		} else if firstHide() {
			t.balloon("十三震天響收到右下角了", "點圖示打開畫面。要關掉程式，在圖示按右鍵選「結束」。")
		}
	})
	_ = v.Bind("azNew", func() bool { return updated.Load() })
	_ = v.Bind("azAuto", func() bool { return autoStart() })
	_ = v.Bind("azAutoSet", func(on bool) string { return errText(setAutoStart(on)) })
	_ = v.Bind("azTray", func(q quickMenu) { t.setQuick(q) })
	_ = v.Bind("azSharing", func(on bool) { t.setSharing(on) })
	_ = v.Bind("azState", func() state { return readState() })
	_ = v.Bind("azInstall", func() { startInstall() })
	_ = v.Bind("azPick", func() { startPick() })
	_ = v.Bind("azTakeOver", func() string { return errText(hookConfig()) })
	_ = v.Bind("azRestore", func() string { return errText(restoreConfig()) })
	_ = v.Bind("azRemove", func() { startRemove() })
	_ = v.Bind("azApply", func(text string) string { return errText(applyConfig(text)) })
	_ = v.Bind("azLoad", func() string { return loadSettings() })
	_ = v.Bind("azSave", func(s string) { saveSettings(s) })
	_ = v.Bind("azExport", func(s string) { // 存檔視窗會停住，不能佔著畫面的執行緒
		go func() {
			r := exportFile(hwnd, s)
			v.Dispatch(func() { v.Eval("azExported(" + strconv.Quote(r) + ")") })
		}()
	})
	_ = v.Bind("azMicSet", func(o micOptions) { micSet(o) })
	_ = v.Bind("azMicLevel", func() float64 { return micLevel() })
	_ = v.Bind("azMixer", func() mixer { return readMixer() })
	_ = v.Bind("azMixSet", func(exe string, vol float64, mute bool) { setMixer(exe, vol, mute) })
	_ = v.Bind("azApps", func() []audioApp { return listApps() })
	_ = v.Bind("azMicTest", func() {
		go func() {
			r, err := recordMic(5)
			v.Dispatch(func() { v.Eval("azMicTested(" + strconv.Quote(r) + "," + strconv.Quote(errText(err)) + ")") })
		}()
	})
	_ = v.Bind("azSite", func() {
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", "https://sourceforge.net/projects/equalizerapo/").Start()
	})
	_ = v.Bind("azCheck", func() { // 按鈕：馬上檢查一次
		go func() {
			r := "done"
			if !updated.Load() {
				switch checkUpdate() {
				case updDone:
					updated.Store(true)
				case updLatest:
					r = "latest"
				case updBlocked:
					r = "blocked"
				default:
					r = "fail"
				}
			}
			v.Dispatch(func() { v.Eval("azChecked(" + strconv.Quote(r) + ")") })
		}()
	})
	_ = v.Bind("azJustReopened", justReopened)
	_ = v.Bind("azReopen", func(show, tell bool) string {
		if t.pop.hwnd != 0 {
			return "wait"
		}
		args := []string{"--reopen"}
		if show { // 自己按按鈕更新的才打開畫面
			args = append(args, "--show")
		} else {
			args = append(args, "--tray")
		}
		if tell {
			args = append(args, "--told")
		}
		if !restartSelf(args...) {
			return "fail"
		}
		v.Dispatch(func() { v.Terminate() })
		return "ok"
	})
	v.SetHtml(page())
	view.Store(&v)
	v.Run()
	micSet(micOptions{}) // 結束程式就停止分享
}

// 等前一個視窗關掉，最多 10 秒
func waitMutexGone(m windows.Handle) windows.Handle {
	for i := 0; i < 100; i++ {
		_ = windows.CloseHandle(m)
		n, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13AudioMutex"))
		if err == nil {
			return n
		}
		m = n
		windows.SleepEx(100, false)
	}
	_ = windows.CloseHandle(m)
	return 0
}

// 照螢幕縮放決定視窗大小，小螢幕不超出去
func windowSize() (uint, uint) {
	scale := 1.0
	if procGetDpi.Find() == nil {
		if d, _, _ := procGetDpi.Call(); d > 0 {
			scale = float64(d) / 96
		}
	}
	sw, _, _ := procMetrics.Call(0)
	sh, _, _ := procMetrics.Call(1)
	return uint(min(1120*scale, float64(sw)*0.95)), uint(min(820*scale, float64(sh)*0.88))
}

func errText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
