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

	"golang.org/x/sys/windows"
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
	cmdWallOpen  = 204 // 桌面精靈的選單用
	cmdWallPet   = 205 // 開啟桌面精靈

	wmWallLoad      = 0x8000 + 10 // WM_APP+10：桌面精靈的選單請桌布重新整理
	widgetTrayClass = "ZhaiZhaiZai13Tray"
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
	procRedrawWindow   = user32.NewProc("RedrawWindow")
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
var enumCallback, enumWorker, enumIcons uintptr

// 桌面的圖示和桌布層在哪裡。layer 是舊版 Windows 的桌布層，新版（Windows 11 24H2 起）兩個都在 Progman 底下
func desktopLayers(progman uintptr) (defView uintptr, inProgman bool, layer uintptr) {
	if enumCallback == 0 {
		enumCallback = windows.NewCallback(func(h, _ uintptr) uintptr {
			if findEx(h, 0, "SHELLDLL_DefView") != 0 {
				enumIcons = h
				enumWorker = findEx(0, h, "WorkerW")
			}
			return 1
		})
	}
	enumWorker, enumIcons = 0, 0
	procEnumWindows.Call(enumCallback, 0) // 圖示所在視窗的下一個 WorkerW 就是舊版的桌布層
	defView = findEx(progman, 0, "SHELLDLL_DefView")
	return defView, defView != 0 && findEx(progman, 0, "WorkerW") != 0, enumWorker
}

// 把視窗放到桌面圖示後面，不改變看不看得到。回傳 false 表示桌面還沒準備好（例如檔案總管還沒開好），之後再試。
func attachToDesktop(hwnd uintptr, r rect) bool {
	progman, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0)
	if progman == 0 {
		return false
	}
	defView, inProgman, layer := desktopLayers(progman)
	if enumIcons == 0 {
		return false // 剛登入，圖示還沒建好。等它好了再請檔案總管準備桌布層
	}
	if !inProgman && layer == 0 {
		// 請檔案總管準備桌布層。已經有就不要再叫，免得桌面重建閃一下
		var res uintptr
		procSendMsgTimeout.Call(progman, 0x052C, 0xD, 0x1, 0, 1000, uintptr(unsafe.Pointer(&res)))
		procSendMsgTimeout.Call(progman, 0x052C, 0, 0, 0, 1000, uintptr(unsafe.Pointer(&res)))
		defView, inProgman, layer = desktopLayers(progman)
	}
	if !inProgman && layer == 0 {
		return false // 硬放進去會蓋住圖示
	}

	style := uintptr(wsChild)
	if vis, _, _ := procIsWindowVisible.Call(hwnd); vis != 0 {
		style |= wsVisible
	}
	procSetWindowLongPtr.Call(hwnd, gwlStyle, style)
	ex, _, _ := procGetWindowLongPtr.Call(hwnd, gwlExStyle)
	ex = (ex | wsExToolWindow) &^ wsExAppWindow
	parent, after, flags := layer, uintptr(0), uintptr(swpNoZOrder|swpNoActivate|swpFrameChanged)
	if inProgman { // 放在圖示後面、原本桌布前面
		ex |= wsExLayered
		parent, after, flags = progman, defView, swpNoActivate|swpFrameChanged
	}
	procSetWindowLongPtr.Call(hwnd, gwlExStyle, ex)
	if inProgman {
		procSetLayeredAttr.Call(hwnd, 0, 255, lwaAlpha)
	}
	procSetParent.Call(hwnd, parent)
	// 選的螢幕在父視窗裡的位置。直接量父視窗，量不到才用整個桌面的左上角
	var p rect
	if ok, _, _ := procGetWindowRect.Call(parent, uintptr(unsafe.Pointer(&p))); ok == 0 {
		vx, _, _ := procGetSysMetrics.Call(smXVirtual)
		vy, _, _ := procGetSysMetrics.Call(smYVirtual)
		p.Left, p.Top = int32(vx), int32(vy)
	}
	procSetWindowPos.Call(hwnd, after, uintptr(r.Left-p.Left), uintptr(r.Top-p.Top), uintptr(r.Right-r.Left), uintptr(r.Bottom-r.Top), flags)
	return true
}

// 桌布視窗是不是真的在螢幕 r 上，沒有被系統的桌布層（WorkerW）蓋住，也沒有蓋住圖示
func inPlace(hwnd uintptr, r rect) bool {
	var now rect
	procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&now)))
	return now == r && !buried(hwnd) && !hidesIcons(hwnd)
}

// 跟圖示在同一個視窗裡，圖示卻沒有排在桌布前面。
// 檔案總管有時會重排這幾個視窗，圖示跑到桌布後面就整片不見
func hidesIcons(hwnd uintptr) bool {
	parent, _, _ := procGetParent.Call(hwnd)
	defView := findEx(parent, 0, "SHELLDLL_DefView")
	return parent != 0 && defView != 0 && !inFront(defView, hwnd)
}

// 同一層的 a 是不是在 b 前面
func inFront(a, b uintptr) bool {
	const gwPrev = 3
	for h, _, _ := procGetWindow.Call(b, gwPrev); h != 0; h, _, _ = procGetWindow.Call(h, gwPrev) {
		if h == a {
			return true
		}
	}
	return false
}

func buried(hwnd uintptr) bool {
	const gwPrev = 3
	for h, _, _ := procGetWindow.Call(hwnd, gwPrev); h != 0; h, _, _ = procGetWindow.Call(h, gwPrev) {
		if className(h) == "WorkerW" {
			if vis, _, _ := procIsWindowVisible.Call(h); vis != 0 {
				return true
			}
		}
	}
	return false
}

// 桌布搬走後，請桌面重畫原本的位置。不重設系統桌布：那會讓檔案總管重建桌布層，把我們的桌布蓋掉
func redrawDesktop() {
	const invalidate, erase, allChildren = 0x1, 0x4, 0x80
	if p, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0); p != 0 {
		procRedrawWindow.Call(p, 0, 0, invalidate|erase|allChildren)
	}
	if enumWorker != 0 {
		procRedrawWindow.Call(enumWorker, 0, 0, invalidate|erase|allChildren)
	}
}

// 前景視窗全螢幕或最大化，把放桌布的螢幕蓋住了：看不到就暫停繪製
func desktopCovered(screen rect) bool {
	fg, _, _ := procGetForeground.Call()
	if fg == 0 {
		return false
	}
	switch className(fg) {
	case "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "":
		return false
	}
	var r rect
	procGetWindowRect.Call(fg, uintptr(unsafe.Pointer(&r)))
	z, _, _ := procIsZoomed.Call(fg)
	return covers(screen, r, z != 0)
}

// 結束後讓 Windows 重畫原本的桌布
func refreshWallpaper() {
	// 每個螢幕能設不同的桌布，重設會把全部換成同一張，所以兩個以上只請桌面重畫
	if len(wallScreens()) > 1 {
		redrawDesktop()
		return
	}
	buf := make([]uint16, 520)
	procSystemParamsInfo.Call(spiGetWall, uintptr(len(buf)), uintptr(unsafe.Pointer(&buf[0])), 0)
	procSystemParamsInfo.Call(spiSetWall, 0, uintptr(unsafe.Pointer(&buf[0])), 2)
}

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

// 桌面精靈開著時，右下角只留它的圖示，選單合在一起。4.32 以前的桌面精靈選單沒有桌布的項目，也沒在標題寫版本
func widgetHasIcon() bool {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(widgetTrayClass))), 0)
	return h != 0 && strings.HasPrefix(windowTitle(h), widgetTrayClass+" ")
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
	// 帶 --screen= 的是主程序另外開的，只管那一個螢幕，沒有通知區圖示
	for _, a := range os.Args[1:] {
		if id, ok := strings.CutPrefix(a, "--screen="); ok {
			runExtraWall(id)
			return
		}
	}
	if hasArg(logonArg) && !logonAllowed() {
		return
	}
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
	for i := 0; i < 600; i++ {
		if p, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0); p != 0 {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	resetWallLog()
	logStart("桌布程式啟動")
	go watchRunKey()
	if trialPage != "" && !hasArg(logonArg) && inRunKey(wallRunName) {
		setWallAutoStart(true) // 正式版有設開機自動開，試用版跟著設，才試得到開機速度
	} else {
		go keepWallTask()
	}
	v := wallView()
	if v == nil {
		return
	}
	defer v.Destroy()
	defer refreshWallpaper()
	hwnd := uintptr(v.Window())
	procShowWindow.Call(hwnd, swHide)
	me, extra := shareScreens(wallScreens(), "")
	placed := me.rect()
	if me.ID == "" {
		placed = mainScreenRect()
	}
	wallAt.set(placed)
	darkBack(v)
	if attachToDesktop(hwnd, placed) {
		procShowWindow.Call(hwnd, swShowNoActive)
		logStart("貼到桌面")
	} else {
		go attachSoon(v, hwnd)
	}
	kids := wallKids{}
	defer kids.stop()

	// closing：使用者關閉、更新或關機。不是這些原因卻結束，就是檔案總管重開把桌布視窗一起清掉了，要自己重開
	closing := false
	started := time.Now()

	// 通知區圖示：重新整理、開機自動開啟、關閉桌布模式
	t := &tray{}
	hinst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	taskbarCreated, _, _ := procRegisterWinMsg.Call(uintptr(unsafe.Pointer(utf16("TaskbarCreated"))))
	icon := false
	addIcon := func() {
		icon = true
		ico, _, _ := procLoadImage.Call(hinst, 2, 1, 16, 16, 0)
		t.nid.CbSize = uint32(unsafe.Sizeof(t.nid))
		t.nid.HWnd = t.msgWnd
		t.nid.UID = 2
		t.nid.UFlags = nifMessage | nifIcon | nifTip
		t.nid.UCallbackMessage = wmTray
		t.nid.HIcon = ico
		copy(t.nid.SzTip[:], windows.StringToUTF16(appTitle))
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
		add(mfString|auto, cmdWallAuto, "開機時自動開啟桌布模式")
		add(mfSeparator, 0, "")
		add(mfString, cmdWallPet, "開啟桌面精靈")
		add(mfString, cmdWallClose, "關閉桌布模式")
		var pt struct{ X, Y int32 }
		procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
		procSetForeground.Call(t.msgWnd)
		cmd, _, _ := procTrackPopupMenu.Call(m, tpmReturnCmd|tpmRightBtn, uintptr(pt.X), uintptr(pt.Y), 0, t.msgWnd, 0)
		procPostMessage.Call(t.msgWnd, 0, 0, 0)
		procDestroyMenu.Call(m)
		switch cmd {
		case cmdWallLoad:
			v.Navigate(wallURL())
		case cmdWallAuto:
			setWallAutoStart(!wallAutoStart())
		case cmdWallPet:
			startWidgetProcess()
		case cmdWallClose:
			setWallAutoStart(false)
			closing = true
			v.Terminate()
		}
	}
	// 桌面精靈開了就收起這個圖示，關了再放回來。連續兩次沒看到才放，精靈更新重開時才不會閃一下
	missing := 0
	swapIcon := func() {
		if widgetHasIcon() {
			missing = 0
			if icon {
				icon = false
				procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
			}
			return
		}
		if missing++; !icon && missing >= 2 {
			addIcon()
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
		case msg == 0x0113: // WM_TIMER
			swapIcon()
			return 0
		case msg == wmWallLoad:
			v.Navigate(wallURL())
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
				attachToDesktop(hwnd, wallAt.get())
			}
			if icon {
				addIcon()
			}
			return 0
		}
		r, _, _ := procDefWindowProc.Call(h, msg, wp, lp)
		return r
	})
	wc := wndClassEx{LpfnWndProc: wndProc, HInstance: hinst, LpszClassName: utf16(wallClass)}
	wc.CbSize = uint32(unsafe.Sizeof(wc))
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	t.msgWnd, _, _ = procCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(wallClass))), uintptr(unsafe.Pointer(utf16(wallClass+" "+itoa(appVersion)))), 0, 0, 0, 0, 0, 0, 0, hinst, 0)
	if !widgetHasIcon() {
		addIcon()
	}
	procSetTimer.Call(t.msgWnd, 1, 2000, 0)
	defer procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))

	kids.keep(extra)
	first := wallScreenJS(wallScreens(), me.ID)
	go keepWall(v, hwnd, placed, func() (rect, []screenInfo, bool) {
		l := wallScreens()
		m, others := shareScreens(l, me.ID)
		if m.ID == "" { // 偵測不到螢幕，先不動
			return wallAt.get(), l, true
		}
		me = m
		kids.keep(others)
		return m.rect(), l, true
	})

	_ = v.Bind("openExternal", func(u string) {})
	bindDeskWall(v)
	_ = v.Bind("zzWallReady", func() { logStart("工具出現") })
	_ = v.Bind("zzMon", func(full bool) monSnap { return monRead(full) })
	v.Init(wallScript)
	v.Init(first)
	if trialPage != "" {
		v.Init(trialScript())
	}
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
	load(v, wallURL())
	autoUpdate(restart)
	v.Run()
	if !closing && time.Since(started) > time.Minute {
		time.Sleep(3 * time.Second) // 給檔案總管時間重建桌面，登出時也會在這段時間被系統結束
		if s, _, _ := procGetSysMetrics.Call(smShutting); s == 0 {
			restartSelf("--wallpaper", "--after-update")
		}
	}
}
