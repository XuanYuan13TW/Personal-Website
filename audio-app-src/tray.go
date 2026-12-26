// 右下角通知區的圖示，和開機時自動啟動。
// 開機啟動時只放圖示，點了才建立畫面，平常幾乎不佔記憶體。
package main

import (
	"os"
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	trayClass    = "ZhaiZhaiZai13AudioTray"
	wmTray       = 0x8000 + 7 // WM_APP+7，圖示被點
	wmTrayOpen   = 0x8000 + 8 // 別的程序請這裡打開畫面
	wmTrayQuit   = 0x8000 + 9 // 結束程式
	runKey       = `Software\Microsoft\Windows\CurrentVersion\Run`
	approvedKey  = `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
	runName      = "ZhaiZhaiZai13Audio"
	trayOpen     = 1
	trayStop     = 2
	trayAuto     = 3
	trayExit     = 4
	gwlpWndProc  = ^uintptr(3) // -4
	wmClose      = 0x10
	wmLButtonUp  = 0x202
	wmRButtonUp  = 0x205
	nifAll       = 1 | 2 | 4
	nifInfo      = 0x10
	tpmReturnCmd = 0x100
	tpmRightBtn  = 2
)

var (
	procNotifyIcon      = windows.NewLazySystemDLL("shell32.dll").NewProc("Shell_NotifyIconW")
	procGetModule       = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW")
	procRegisterMsg     = user32.NewProc("RegisterWindowMessageW")
	procRegisterClass   = user32.NewProc("RegisterClassExW")
	procCreateWindow    = user32.NewProc("CreateWindowExW")
	procDefWindow       = user32.NewProc("DefWindowProcW")
	procCallWindow      = user32.NewProc("CallWindowProcW")
	procSetWindowLong   = user32.NewProc("SetWindowLongPtrW")
	procLoadImage       = user32.NewProc("LoadImageW")
	procPopupMenu       = user32.NewProc("CreatePopupMenu")
	procAppendMenu      = user32.NewProc("AppendMenuW")
	procTrackPopup      = user32.NewProc("TrackPopupMenu")
	procDestroyMenu     = user32.NewProc("DestroyMenu")
	procCursorPos       = user32.NewProc("GetCursorPos")
	procPostMessage     = user32.NewProc("PostMessageW")
	procPostQuit        = user32.NewProc("PostQuitMessage")
	procGetMessage      = user32.NewProc("GetMessageW")
	procDispatchMsg     = user32.NewProc("DispatchMessageW")
	procWindowThread    = user32.NewProc("GetWindowThreadProcessId")
	procAllowForeground = user32.NewProc("AllowSetForegroundWindow")
)

type notifyIconData struct {
	size        uint32
	hwnd        uintptr
	id          uint32
	flags       uint32
	callback    uint32
	icon        uintptr
	tip         [128]uint16
	state       uint32
	stateMask   uint32
	info        [256]uint16
	version     uint32
	infoTitle   [64]uint16
	infoFlags   uint32
	guid        windows.GUID
	balloonIcon uintptr
}

type wndClassEx struct {
	size, style        uint32
	proc               uintptr
	clsExtra, wndExtra int32
	instance, icon     uintptr
	cursor, background uintptr
	menuName, class    *uint16
	iconSm             uintptr
}

type winMsg struct {
	hwnd    uintptr
	message uint32
	wp, lp  uintptr
	time    uint32
	x, y    int32
	private uint32
}

// 全部在畫面的執行緒上用
type tray struct {
	hwnd    uintptr
	nid     notifyIconData
	open    func() // 打開畫面
	stop    func() // 停止分享麥克風
	changed func() // 開機啟動改了，通知畫面
	after   func() // 選單關掉之後
	sharing bool
}

func setText(dst []uint16, s string) {
	clear(dst)
	copy(dst[:len(dst)-1], windows.StringToUTF16(s))
}

func (t *tray) notify(op uintptr, flags uint32) bool {
	t.nid.flags = flags
	r, _, _ := procNotifyIcon.Call(op, uintptr(unsafe.Pointer(&t.nid)))
	return r != 0
}

func (t *tray) add() bool { return t.notify(0, nifAll) }
func (t *tray) remove()   { t.notify(2, 0) }

func (t *tray) setSharing(on bool) {
	t.sharing = on
	s := appTitle
	if on {
		s += "：正在把電腦聲音放進麥克風"
	}
	setText(t.nid.tip[:], s)
	t.notify(1, nifAll)
}

func (t *tray) balloon(title, text string) {
	setText(t.nid.infoTitle[:], title)
	setText(t.nid.info[:], text)
	t.notify(1, nifInfo)
}

func (t *tray) menu() {
	m, _, _ := procPopupMenu.Call()
	add := func(flags, id uintptr, text string) {
		_, _, _ = procAppendMenu.Call(m, flags, id, uintptr(unsafe.Pointer(utf16(text))))
	}
	add(0, trayOpen, "打開十三震天響")
	if t.sharing {
		add(0, trayStop, "停止把電腦聲音放進麥克風")
	}
	auto, chk := autoStart(), uintptr(0)
	if auto {
		chk = 8
	}
	add(chk, trayAuto, "開機時自動啟動")
	add(0x800, 0, "")
	add(0, trayExit, "結束")
	var pt struct{ x, y int32 }
	_, _, _ = procCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	_, _, _ = procForeground.Call(t.hwnd) // 沒有這行，點別的地方選單不會收起來
	cmd, _, _ := procTrackPopup.Call(m, tpmReturnCmd|tpmRightBtn, uintptr(pt.x), uintptr(pt.y), 0, t.hwnd, 0)
	_, _, _ = procPostMessage.Call(t.hwnd, 0, 0, 0)
	_, _, _ = procDestroyMenu.Call(m)
	t.do(cmd, auto)
	if t.after != nil {
		t.after()
	}
}

func (t *tray) do(cmd uintptr, auto bool) {
	switch cmd {
	case trayOpen:
		t.open()
	case trayStop:
		if t.stop != nil {
			t.stop()
		}
	case trayAuto:
		if err := setAutoStart(!auto); err != nil {
			t.balloon("開機啟動沒有改成功", err.Error())
		}
		if t.changed != nil {
			t.changed()
		}
	case trayExit:
		_, _, _ = procPostQuit.Call(0)
	}
}

func newTray(open func()) *tray {
	t := &tray{open: open}
	hinst, _, _ := procGetModule.Call(0)
	created, _, _ := procRegisterMsg.Call(uintptr(unsafe.Pointer(utf16("TaskbarCreated"))))
	proc := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		switch {
		case msg == wmTray:
			switch lp & 0xFFFF {
			case wmLButtonUp:
				t.open()
			case wmRButtonUp:
				t.menu()
			}
			return 0
		case msg == wmTrayOpen:
			t.open()
			return 0
		case msg == wmTrayQuit:
			_, _, _ = procPostQuit.Call(0)
			return 0
		case msg == created && created != 0: // 剛開機工作列還沒好，或檔案總管重開過
			t.add()
			return 0
		}
		r, _, _ := procDefWindow.Call(h, msg, wp, lp)
		return r
	})
	wc := wndClassEx{proc: proc, instance: hinst, class: utf16(trayClass)}
	wc.size = uint32(unsafe.Sizeof(wc))
	_, _, _ = procRegisterClass.Call(uintptr(unsafe.Pointer(&wc)))
	name := uintptr(unsafe.Pointer(wc.class))
	t.hwnd, _, _ = procCreateWindow.Call(0, name, name, 0, 0, 0, 0, 0, 0, 0, hinst, 0)

	side, _, _ := procMetrics.Call(49) // 小圖示的大小，跟著螢幕縮放
	ico, _, _ := procLoadImage.Call(hinst, 1, 1, side, side, 0)
	if ico == 0 {
		ico, _, _ = procLoadImage.Call(0, 32512, 1, 0, 0, 0x8000) // 系統預設圖示
	}
	t.nid = notifyIconData{hwnd: t.hwnd, id: 1, callback: wmTray, icon: ico}
	t.nid.size = uint32(unsafe.Sizeof(t.nid))
	setText(t.nid.tip[:], appTitle)
	t.add()
	return t
}

// 只有圖示、還沒有畫面時的訊息迴圈。ready 成立就回傳 true，選了結束回傳 false
func (t *tray) wait(ready *bool) bool {
	var m winMsg
	for !*ready {
		r, _, _ := procGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return false
		}
		_, _, _ = procDispatchMsg.Call(uintptr(unsafe.Pointer(&m)))
	}
	return true
}

// 按叉叉改成收到右下角
func catchClose(hwnd uintptr, onClose func()) {
	var old uintptr
	proc := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		if msg == wmClose {
			onClose()
			return 0
		}
		r, _, _ := procCallWindow.Call(old, h, msg, wp, lp)
		return r
	})
	old, _, _ = procSetWindowLong.Call(hwnd, gwlpWndProc, proc)
}

func showWindow(hwnd uintptr) {
	if ic, _, _ := procIsIconic.Call(hwnd); ic != 0 {
		_, _, _ = procShowWindow.Call(hwnd, 9)
	} else {
		_, _, _ = procShowWindow.Call(hwnd, 5)
	}
	_, _, _ = procForeground.Call(hwnd)
}

// 已經有一個在執行：請它打開畫面
func showExisting() {
	find := func(class, title string) uintptr {
		h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(class))), uintptr(unsafe.Pointer(utf16(title))))
		return h
	}
	if h := find(trayClass, trayClass); h != 0 {
		var pid uint32
		_, _, _ = procWindowThread.Call(h, uintptr(unsafe.Pointer(&pid)))
		_, _, _ = procAllowForeground.Call(uintptr(pid))
		_, _, _ = procPostMessage.Call(h, wmTrayOpen, 0, 0)
	} else if h := find("webview", appTitle); h != 0 { // 1.4 以前沒有圖示
		showWindow(h)
	}
}

// 第一次收到右下角時說一聲
func firstHide() bool {
	p := filepath.Join(dataDir(), "tray_hint")
	if _, err := os.Stat(p); err == nil {
		return false
	}
	_ = os.WriteFile(p, nil, 0o644)
	return true
}

// ---------- 開機時自動啟動 ----------

// 有登記，而且沒有在工作管理員的「啟動應用程式」裡被關掉
func autoStart() bool {
	if runValue() == "" {
		return false
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.QUERY_VALUE)
	if err != nil {
		return true
	}
	defer k.Close()
	b, _, err := k.GetBinaryValue(runName)
	return err != nil || len(b) == 0 || b[0]&1 == 0
}

func runValue() string {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, _ := k.GetStringValue(runName)
	return s
}

func setAutoStart(on bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if !on {
		if err = k.DeleteValue(runName); err == registry.ErrNotExist {
			err = nil
		}
		return err
	}
	if a, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.SET_VALUE); err == nil {
		_ = a.DeleteValue(runName)
		a.Close()
	}
	return k.SetStringValue(runName, `"`+exePath+`" --tray`)
}

// 程式搬家後，登記的舊位置已經沒有檔案，就改成現在的位置
func fixAutoStart() {
	q := strings.SplitN(runValue(), `"`, 3)
	if len(q) != 3 {
		return
	}
	if _, err := os.Stat(q[1]); !os.IsNotExist(err) {
		return
	}
	if k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.SET_VALUE); err == nil {
		_ = k.SetStringValue(runName, `"`+exePath+`" --tray`)
		k.Close()
	}
}
