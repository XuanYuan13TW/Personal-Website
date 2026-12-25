// 桌布模式（--wallpaper）：把網站首頁放在桌面圖示後面當動態桌布，時鐘、天氣、動畫即時更新。
// 做法：請 Progman 產生 WorkerW，把 WebView 視窗設成它的子視窗（Windows 11 24H2 起改放在 Progman 底下、SHELLDLL_DefView 後面）。
// 省效能：動畫限 30 fps；前景有全螢幕或最大化視窗蓋住桌面時暫停繪製；每 6 小時重新載入一次避免記憶體越吃越多。
package main

import (
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	wallTitle    = "宅十三助手 桌布模式"
	wallClass    = "ZhaiZhaiZai13WallTray"
	wallRunName  = "ZhaiZhaiZai13Wallpaper"
	wmWallQuit   = 0x8000 + 9 // WM_APP+9：主程式請桌布模式結束
	wsChild      = 0x40000000
	smCxScreen   = 0
	smCyScreen   = 1
	smShutting   = 0x2000 // 正在登出或關機
	wmQueryEnd   = 0x0011
	wmEndSession = 0x0016
	smXVirtual   = 76
	smYVirtual   = 77
	spiGetWall   = 0x0073
	spiSetWall   = 0x0014
	cmdWallLoad  = 201
	cmdWallAuto  = 202
	cmdWallClose = 203
)

var (
	procFindWindowEx   = user32.NewProc("FindWindowExW")
	procSendMsgTimeout = user32.NewProc("SendMessageTimeoutW")
	procGetWindowText  = user32.NewProc("GetWindowTextW")
	procIsIconic       = user32.NewProc("IsIconic")
	procEnumWindows    = user32.NewProc("EnumWindows")
	procSetParent      = user32.NewProc("SetParent")
	procGetSysMetrics  = user32.NewProc("GetSystemMetrics")
	procGetForeground  = user32.NewProc("GetForegroundWindow")
	procGetClassName   = user32.NewProc("GetClassNameW")
	procIsZoomed       = user32.NewProc("IsZoomed")
	procIsWindow       = user32.NewProc("IsWindow")
)

// 桌布模式的頁面設定：隱藏浮動按鈕、動畫限 30 fps、被蓋住時暫停
const wallScript = `
(function () {
  window.__zzWallpaper = true;
  // 高解析度螢幕的畫布照 1 倍畫，顯卡負擔少一半以上
  try { Object.defineProperty(window, "devicePixelRatio", { get: function () { return 1; } }); } catch (e) {}
  // 約 20 fps：同一個畫面週期（時間戳相同）的回呼一起跑，隔一個週期才跑下一輪
  var raf = window.requestAnimationFrame.bind(window), frameT = -1, lastT = -1e9;
  window.__zzPause = false;
  window.requestAnimationFrame = function (cb) {
    if (window.__zzPause) return setTimeout(function () { window.requestAnimationFrame(cb); }, 1000);
    return raf(function step(t) {
      if (t !== frameT) {
        if (t - lastT < 45) { raf(step); return; }
        frameT = t; lastT = t;
      }
      cb(t);
    });
  };
  // CSS 無限循環動畫（人群呼吸、幽靈走動）不受上面限制，螢幕多快就畫多快。
  // 改成暫停後每 100 毫秒手動推進一次，約 10 fps，這幾個動畫很慢看不出差別
  var stepCss = function () {
    if (window.__zzPause || !document.getAnimations) return;
    var now = performance.now();
    document.getAnimations().forEach(function (a) {
      if (!(window.CSSAnimation && a instanceof CSSAnimation)) return;
      var tm = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      if (!tm || tm.iterations !== Infinity) return;
      if (a.__zzBase === undefined) { a.__zzBase = (a.currentTime || 0) - now; a.pause(); }
      a.currentTime = now + a.__zzBase;
    });
  };
  setInterval(stepCss, 100);
  var css = document.createElement("style");
  css.textContent = ".fab-dial,#backToTop,.back-to-top,#openWidgetBtn,.cfg-mask{display:none !important}html,body{overflow:hidden !important}";
  // 頁面剛建立時還沒有 <html>，等 DOM 好了再加
  var put = function () { (document.head || document.documentElement).appendChild(css); };
  if (document.documentElement) put(); else document.addEventListener("DOMContentLoaded", put);
})();
`

func className(h uintptr) string {
	buf := make([]uint16, 64)
	procGetClassName.Call(h, uintptr(unsafe.Pointer(&buf[0])), 64)
	return windows.UTF16ToString(buf)
}

func findEx(parent, after uintptr, class string) uintptr {
	h, _, _ := procFindWindowEx.Call(parent, after, uintptr(unsafe.Pointer(utf16(class))), 0)
	return h
}

// 主視窗叫到最前面，沒開就開一個
func showMain() {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("webview"))), uintptr(unsafe.Pointer(utf16(appTitle))))
	if h == 0 {
		restartSelf()
		return
	}
	if min, _, _ := procIsIconic.Call(h); min != 0 { // 沒縮小就別還原，不然最大化會跑掉
		procShowWindow.Call(h, swRestore)
	}
	procSetForeground.Call(h)
}

// 系統回呼的名額有限而且不會釋放，只建一次重複用（只有主執行緒會用到）
var enumCallback, enumWorker uintptr

// 把視窗放到桌面圖示後面。回傳 false 表示找不到桌面（例如檔案總管還沒開好）。
func attachToDesktop(hwnd uintptr) bool {
	progman, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0)
	if progman == 0 {
		return false
	}
	var res uintptr
	procSendMsgTimeout.Call(progman, 0x052C, 0xD, 0x1, 0, 1000, uintptr(unsafe.Pointer(&res)))
	procSendMsgTimeout.Call(progman, 0x052C, 0, 0, 0, 1000, uintptr(unsafe.Pointer(&res)))

	procSetWindowLongPtr.Call(hwnd, gwlStyle, wsChild|wsVisible)
	ex, _, _ := procGetWindowLongPtr.Call(hwnd, gwlExStyle)
	ex = (ex | wsExToolWindow) &^ wsExAppWindow

	vx, _, _ := procGetSysMetrics.Call(smXVirtual)
	vy, _, _ := procGetSysMetrics.Call(smYVirtual)
	cx, _, _ := procGetSysMetrics.Call(smCxScreen)
	cy, _, _ := procGetSysMetrics.Call(smCyScreen)
	x, y := -int32(vx), -int32(vy) // 主螢幕在父視窗裡的位置

	defView := findEx(progman, 0, "SHELLDLL_DefView")
	if defView != 0 && findEx(progman, 0, "WorkerW") != 0 {
		// Windows 11 24H2 起：圖示和 WorkerW 都在 Progman 底下，放在圖示後面、原本桌布前面
		procSetWindowLongPtr.Call(hwnd, gwlExStyle, ex|wsExLayered)
		procSetLayeredAttr.Call(hwnd, 0, 255, lwaAlpha)
		procSetParent.Call(hwnd, progman)
		procSetWindowPos.Call(hwnd, defView, uintptr(x), uintptr(y), cx, cy, swpNoActivate|swpFrameChanged)
		return true
	}
	// Windows 10／舊版 11：圖示所在視窗的下一個 WorkerW 就是桌布層
	if enumCallback == 0 {
		enumCallback = windows.NewCallback(func(h, _ uintptr) uintptr {
			if findEx(h, 0, "SHELLDLL_DefView") != 0 {
				enumWorker = findEx(0, h, "WorkerW")
			}
			return 1
		})
	}
	enumWorker = 0
	procEnumWindows.Call(enumCallback, 0)
	parent := enumWorker
	if parent == 0 {
		parent = progman
	}
	procSetWindowLongPtr.Call(hwnd, gwlExStyle, ex)
	procSetParent.Call(hwnd, parent)
	procSetWindowPos.Call(hwnd, 0, uintptr(x), uintptr(y), cx, cy, swpNoZOrder|swpNoActivate|swpFrameChanged)
	return true
}

// 前景是全螢幕或最大化在主螢幕的視窗：桌面看不到，就暫停繪製
func desktopCovered() bool {
	fg, _, _ := procGetForeground.Call()
	if fg == 0 {
		return false
	}
	switch className(fg) {
	case "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "":
		return false
	}
	if z, _, _ := procIsZoomed.Call(fg); z != 0 {
		var r rect
		procGetWindowRect.Call(fg, uintptr(unsafe.Pointer(&r)))
		cx, _, _ := procGetSysMetrics.Call(smCxScreen)
		cy, _, _ := procGetSysMetrics.Call(smCyScreen)
		// 最大化的視窗四周會多出 8 像素，會壓到隔壁螢幕，所以看中心點落在哪個螢幕
		mx, my := (r.Left+r.Right)/2, (r.Top+r.Bottom)/2
		return mx >= 0 && mx < int32(cx) && my >= 0 && my < int32(cy) // 最大化在主螢幕
	}
	var r rect
	procGetWindowRect.Call(fg, uintptr(unsafe.Pointer(&r)))
	cx, _, _ := procGetSysMetrics.Call(smCxScreen)
	cy, _, _ := procGetSysMetrics.Call(smCyScreen)
	return r.Left <= 0 && r.Top <= 0 && r.Right >= int32(cx) && r.Bottom >= int32(cy) // 全螢幕
}

// 結束後讓 Windows 重畫原本的桌布
func refreshWallpaper() {
	buf := make([]uint16, 520)
	procSystemParamsInfo.Call(spiGetWall, uintptr(len(buf)), uintptr(unsafe.Pointer(&buf[0])), 0)
	procSystemParamsInfo.Call(spiSetWall, 0, uintptr(unsafe.Pointer(&buf[0])), 2)
}

func wallAutoStart() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	_, _, err = k.GetStringValue(wallRunName)
	return err == nil
}

func setWallAutoStart(on bool) { setRunKey(wallRunName, "--wallpaper", on) }

// 主程式用：桌布模式開著嗎
func wallRunning() bool {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(wallClass))), 0)
	return h != 0
}

// 主程式用：切換桌布模式（開了就順便設成開機自動開，關了就取消）
func toggleWallpaper() bool {
	if h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(wallClass))), 0); h != 0 {
		procPostMessage.Call(h, wmWallQuit, 0, 0)
		setWallAutoStart(false)
		return false
	}
	restartSelf("--wallpaper")
	setWallAutoStart(true)
	return true
}

// 打開主視窗時呼叫：背景的桌布還是舊版（例如從另一份舊檔案開的），請舊的關掉，換這一版上來。
// 桌布把版本寫在隱藏視窗的標題，4.15 以前沒寫，讀出來是 0
func renewWallpaper() {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(wallClass))), 0)
	if h == 0 || wallVersion(windowTitle(h)) >= appVersion {
		return
	}
	procPostMessage.Call(h, wmWallQuit, 0, 0)
	restartSelf("--wallpaper", "--after-update") // 會等舊的結束
	if wallAutoStart() {
		setWallAutoStart(true) // 開機改開這一份
	}
}

func wallVersion(title string) int {
	n, _ := strconv.Atoi(strings.TrimPrefix(title, wallClass+" "))
	return n
}

func windowTitle(h uintptr) string {
	buf := make([]uint16, 128)
	procGetWindowText.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return windows.UTF16ToString(buf)
}

func runWallpaper() {
	// 自動更新後重開時，舊的桌布程序還沒完全結束，最多等 10 秒讓它放掉互斥鎖
	wait := 0
	for _, a := range os.Args[1:] {
		if a == "--after-update" {
			wait = 50
		}
	}
	mtx, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13WallMutex"))
	for ; err == windows.ERROR_ALREADY_EXISTS && wait > 0; wait-- {
		windows.CloseHandle(mtx)
		time.Sleep(200 * time.Millisecond)
		mtx, err = windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13WallMutex"))
	}
	if err == windows.ERROR_ALREADY_EXISTS {
		windows.CloseHandle(mtx)
		return
	}
	// 開機自動啟動時檔案總管可能還沒好，最多等 30 秒
	for i := 0; i < 30; i++ {
		if p, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0); p != 0 {
			break
		}
		time.Sleep(time.Second)
	}
	// 跟主程式共用資料夾：配色、首頁動畫、天氣地點、行事曆備註都一樣
	v := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:      dataDir(""),
		WindowOptions: webview2.WindowOptions{Title: wallTitle, Width: 800, Height: 600, IconId: 2},
	})
	if v == nil {
		v = webview2.NewWithOptions(webview2.WebViewOptions{
			DataPath:      dataDir("wallpaper"),
			WindowOptions: webview2.WindowOptions{Title: wallTitle, Width: 800, Height: 600, IconId: 2},
		})
	}
	if v == nil {
		return
	}
	defer v.Destroy()
	defer refreshWallpaper()
	hwnd := uintptr(v.Window())
	procShowWindow.Call(hwnd, swHide)
	attachToDesktop(hwnd)
	procShowWindow.Call(hwnd, swShowNoActive)

	// closing：使用者關閉、更新或關機。不是這些原因卻結束，就是檔案總管重開把桌布視窗一起清掉了，要自己重開
	closing := false
	started := time.Now()

	// 通知區圖示：重新整理、開機自動開啟、關閉桌布模式
	t := &tray{}
	hinst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	taskbarCreated, _, _ := procRegisterWinMsg.Call(uintptr(unsafe.Pointer(utf16("TaskbarCreated"))))
	addIcon := func() {
		ico, _, _ := procLoadImage.Call(hinst, 2, 1, 16, 16, 0)
		t.nid.CbSize = uint32(unsafe.Sizeof(t.nid))
		t.nid.HWnd = t.msgWnd
		t.nid.UID = 2
		t.nid.UFlags = nifMessage | nifIcon | nifTip
		t.nid.UCallbackMessage = wmTray
		t.nid.HIcon = ico
		copy(t.nid.SzTip[:], windows.StringToUTF16("宅十三助手 桌布模式"))
		procShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&t.nid)))
	}
	showMenu := func() {
		m, _, _ := procCreatePopupMenu.Call()
		add := func(flags, id uintptr, text string) {
			procAppendMenu.Call(m, flags, id, uintptr(unsafe.Pointer(utf16(text))))
		}
		auto := uintptr(0)
		if wallAutoStart() {
			auto = mfChecked
		}
		add(mfString, cmdWallLoad, "重新整理桌布")
		add(mfString|auto, cmdWallAuto, "開機時自動開啟")
		add(mfSeparator, 0, "")
		add(mfString, cmdWallClose, "關閉桌布模式")
		var pt struct{ X, Y int32 }
		procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
		procSetForeground.Call(t.msgWnd)
		cmd, _, _ := procTrackPopupMenu.Call(m, tpmReturnCmd|tpmRightBtn, uintptr(pt.X), uintptr(pt.Y), 0, t.msgWnd, 0)
		procPostMessage.Call(t.msgWnd, 0, 0, 0)
		procDestroyMenu.Call(m)
		switch cmd {
		case cmdWallLoad:
			v.Navigate(siteURL)
		case cmdWallAuto:
			setWallAutoStart(!wallAutoStart())
		case cmdWallClose:
			setWallAutoStart(false)
			closing = true
			v.Terminate()
		}
	}
	var opened time.Time
	wndProc := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		switch {
		case msg == wmTray:
			switch lp & 0xFFFF {
			case wmLButtonUp:
				if time.Since(opened) > 3*time.Second { // 連點兩下只開一次
					opened = time.Now()
					showMain()
				}
			case wmRButtonUp:
				showMenu()
			}
			return 0
		case msg == wmWallQuit:
			closing = true
			v.Terminate()
			return 0
		case msg == wmQueryEnd:
			closing = true
			return 1
		case msg == wmEndSession:
			closing = wp != 0 // 使用者取消關機時恢復
			return 0
		case msg == taskbarCreated && taskbarCreated != 0:
			// 檔案總管重新啟動：桌面重建了，重新貼上去並加回圖示
			if ok, _, _ := procIsWindow.Call(hwnd); ok != 0 {
				attachToDesktop(hwnd)
			}
			addIcon()
			return 0
		}
		r, _, _ := procDefWindowProc.Call(h, msg, wp, lp)
		return r
	})
	wc := wndClassEx{LpfnWndProc: wndProc, HInstance: hinst, LpszClassName: utf16(wallClass)}
	wc.CbSize = uint32(unsafe.Sizeof(wc))
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	t.msgWnd, _, _ = procCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(wallClass))), uintptr(unsafe.Pointer(utf16(wallClass+" "+itoa(appVersion)))), 0, 0, 0, 0, 0, 0, 0, hinst, 0)
	addIcon()
	defer procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))

	// 每 2 秒看桌面有沒有被蓋住；每 6 小時重新載入
	go func() {
		paused := false
		loaded := time.Now()
		for i := 0; ; i++ {
			time.Sleep(2 * time.Second)
			c := desktopCovered()
			// 被蓋住時每 20 秒再說一次：在主視窗換配色會讓桌布重新整理，暫停狀態會不見
			if c != paused || c && i%10 == 0 {
				paused = c
				v.Dispatch(func() {
					if c {
						v.Eval("window.__zzPause=true")
					} else {
						v.Eval("window.__zzPause=false")
					}
				})
			}
			if !c && time.Since(loaded) > 6*time.Hour {
				loaded = time.Now()
				v.Dispatch(func() { v.Navigate(siteURL) })
			}
			// 桌面被重建（例如換解析度）導致視窗不見：重新貼回去
			if ok, _, _ := procIsWindow.Call(hwnd); ok != 0 {
				if vis, _, _ := procIsWindowVisible.Call(hwnd); vis == 0 && !c {
					v.Dispatch(func() { attachToDesktop(hwnd); procShowWindow.Call(hwnd, swShowNoActive) })
				}
			} else {
				v.Dispatch(func() { v.Terminate() }) // 視窗已經被清掉，結束後由下面重開
				return
			}
		}
	}()

	_ = v.Bind("openExternal", func(u string) {})
	v.Init(wallScript)
	var once sync.Once
	restart := func() {
		once.Do(func() {
			v.Dispatch(func() {
				if restartSelf("--wallpaper", "--after-update") {
					closing = true
					v.Terminate()
				}
			})
		})
	}
	followLook(v, restart)
	load(v, siteURL)
	autoUpdate(restart)
	v.Run()
	if !closing && time.Since(started) > time.Minute {
		time.Sleep(3 * time.Second) // 給檔案總管時間重建桌面，登出時也會在這段時間被系統結束
		if s, _, _ := procGetSysMetrics.Call(smShutting); s == 0 {
			restartSelf("--wallpaper", "--after-update")
		}
	}
}
