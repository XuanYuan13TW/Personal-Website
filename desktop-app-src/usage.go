package main

// 程式使用時間（cyrus 2026-12-25 要求「新增電腦紀錄程式使用時間」）
// 背景跑一個沒有視窗的 --track 程序。第一次打開主視窗就開始記，登入後自動啟動。
// 每 5 秒看一次有哪些程式開著視窗，每分鐘存一次。只記程式名稱和秒數，不記視窗標題和內容。

import (
	"os"
	"path/filepath"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	trackRunName   = "ZhaiZhaiZai13Track"
	trackMutex     = "ZhaiZhaiZai13TrackMutex"
	trackAsk       = "ZhaiZhaiZai13TrackAsk" // 頁面開著，請背景程序馬上存檔
	trackStep      = 5 * time.Second
	wsExNoActivate = 0x08000000
	trackIdle      = 5 * 60 * 1000 // 沒碰鍵盤滑鼠超過 5 分鐘就當成離開（毫秒）
)

var (
	kernel32             = windows.NewLazySystemDLL("kernel32.dll")
	powrprof             = windows.NewLazySystemDLL("powrprof.dll")
	wtsapi32             = windows.NewLazySystemDLL("wtsapi32.dll")
	procWTSQuery         = wtsapi32.NewProc("WTSQuerySessionInformationW")
	procWTSFree          = wtsapi32.NewProc("WTSFreeMemory")
	procGetLastInput     = user32.NewProc("GetLastInputInfo")
	procGetWindowPid     = user32.NewProc("GetWindowThreadProcessId")
	procGetWindow        = user32.NewProc("GetWindow")
	procGetTextLength    = user32.NewProc("GetWindowTextLengthW")
	procDwmGetWindowAttr = dwmapi.NewProc("DwmGetWindowAttribute")
	procGetTickCount     = kernel32.NewProc("GetTickCount")
	procNotifyState      = shell32.NewProc("SHQueryUserNotificationState")
	procPowerInformation = powrprof.NewProc("CallNtPowerInformation")
)

func usagePath() string { return filepath.Join(dataDir(""), "usage.json") }

// 登錄檔裡的 Track（1 是要記錄）和 TrackVer（正在記錄的是哪一版）
func trackNum(name string) uint64 {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return 0
	}
	defer k.Close()
	v, _, _ := k.GetIntegerValue(name)
	return v
}

func setTrackNum(name string, v uint32) bool {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	return k.SetDWordValue(name, v) == nil
}

func trackOn() bool { return trackNum("Track") == 1 }

// 打開主視窗時呼叫，一律自動記錄。回傳 true 是第一次開始記
func startTrack() bool {
	first := !trackOn()
	if first && !setTrackNum("Track", 1) {
		return false
	}
	setRunKey(trackRunName, "--track", true)
	if !marked(trackMutex) || trackNum("TrackVer") < appVersion {
		restartSelf("--track")
	}
	return first
}

// 沒碰鍵盤滑鼠多久了（毫秒）
func idleMs() uint32 {
	li := struct{ size, tick uint32 }{size: 8}
	if r, _, _ := procGetLastInput.Call(uintptr(unsafe.Pointer(&li))); r == 0 {
		return 0
	}
	now, _, _ := procGetTickCount.Call()
	return uint32(now) - li.tick
}

// 人還在電腦前面嗎。看影片、全螢幕遊戲（例如用手把）沒碰鍵盤滑鼠也算
func present() bool {
	var st uint32
	if r, _, _ := procNotifyState.Call(uintptr(unsafe.Pointer(&st))); r == 0 {
		switch st {
		case 1: // 鎖定、螢幕保護程式、切換到別的使用者
			return false
		case 2, 3, 4: // 全螢幕程式、全螢幕遊戲、簡報
			return true
		}
	}
	if idleMs() < trackIdle {
		return true
	}
	var es uint32 // 有程式要求螢幕保持開著，例如正在播影片
	r, _, _ := procPowerInformation.Call(16, 0, 0, uintptr(unsafe.Pointer(&es)), 4)
	return r == 0 && es&2 != 0
}

// 系統回呼的名額有限而且不會釋放，只建一次重複用（只有 --track 的迴圈會用到）
var openCallback uintptr
var openFound []uintptr

// 工作列上會出現的視窗，縮小和被蓋住的也算。桌面精靈、桌布、遊戲內疊加畫面這類不算
func openWindows() []uintptr {
	if openCallback == 0 {
		openCallback = windows.NewCallback(func(h, _ uintptr) uintptr {
			if vis, _, _ := procIsWindowVisible.Call(h); vis == 0 {
				return 1
			}
			ex, _, _ := procGetWindowLongPtr.Call(h, gwlExStyle)
			owner, _, _ := procGetWindow.Call(h, 4) // GW_OWNER
			if ex&(wsExToolWindow|wsExTransparent|wsExNoActivate) != 0 || owner != 0 && ex&wsExAppWindow == 0 {
				return 1
			}
			if n, _, _ := procGetTextLength.Call(h); n == 0 {
				return 1
			}
			var cloaked uint32 // 市集 App 關掉後還會留著看不見的視窗
			procDwmGetWindowAttr.Call(h, 14, uintptr(unsafe.Pointer(&cloaked)), 4)
			if cloaked == 0 {
				openFound = append(openFound, h)
			}
			return 1
		})
	}
	openFound = openFound[:0]
	procEnumWindows.Call(openCallback, 0)
	if fg, _, _ := procGetForeground.Call(); fg != 0 { // 正在用的一定算
		openFound = append(openFound, fg)
	}
	return openFound
}

// 視窗是哪個程式開的。was 是上一次看到的程序編號和程式檔名
func windowExe(hwnd uintptr, was map[uint32]string) (exe, path string, pid uint32) {
	switch className(hwnd) {
	case "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd":
		return "", "", 0
	case "ApplicationFrameWindow": // 市集 App 的外框，裡面那層才是真正的程式
		if in := findEx(hwnd, 0, "Windows.UI.Core.CoreWindow"); in != 0 {
			hwnd = in
		}
	}
	procGetWindowPid.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return "", "", 0
	}
	if exe = was[pid]; exe != "" { // 上一次看過，不用再查
		return exe, "", pid
	}
	if h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid); err == nil {
		buf := make([]uint16, 1024)
		size := uint32(len(buf))
		if windows.QueryFullProcessImageName(h, 0, &buf[0], &size) == nil {
			path = windows.UTF16ToString(buf[:size])
		}
		windows.CloseHandle(h)
	}
	if path != "" {
		exe = filepath.Base(path)
	} else {
		exe = procTree()[pid].name // 有反作弊保護的遊戲可能打不開，改從程序清單拿名稱
	}
	exe = strings.ToLower(exe)
	switch exe {
	case "applicationframehost.exe", "lockapp.exe", "logonui.exe", "startmenuexperiencehost.exe", "shellexperiencehost.exe", "searchhost.exe", "searchapp.exe", "textinputhost.exe":
		return "", "", 0
	}
	return exe, path, pid
}

// exe 檔案內容裡寫的程式名稱，例如 chrome.exe 是「Google Chrome」
func fileTitle(path string) string {
	if path == "" {
		return ""
	}
	var zero windows.Handle
	n, err := windows.GetFileVersionInfoSize(path, &zero)
	if err != nil || n == 0 {
		return ""
	}
	buf := make([]byte, n)
	if windows.GetFileVersionInfo(path, 0, n, unsafe.Pointer(&buf[0])) != nil {
		return ""
	}
	var tr *[2]uint16
	var l uint32
	if windows.VerQueryValue(unsafe.Pointer(&buf[0]), `\VarFileInfo\Translation`, unsafe.Pointer(&tr), &l) != nil || l < 4 {
		return ""
	}
	var s *uint16
	if windows.VerQueryValue(unsafe.Pointer(&buf[0]), `\StringFileInfo\`+hex4(tr[0])+hex4(tr[1])+`\FileDescription`, unsafe.Pointer(&s), &l) != nil || l == 0 {
		return ""
	}
	return strings.TrimSpace(windows.UTF16PtrToString(s))
}

func hex4(v uint16) string {
	const d = "0123456789abcdef"
	return string([]byte{d[v>>12], d[v>>8&15], d[v>>4&15], d[v&15]})
}

// 這次開機後登入 Windows 的時間。快速啟動會讓系統的開機時間不歸零，所以看登入時間
func logonTime() int64 {
	now := time.Now().Unix()
	var p unsafe.Pointer
	var n uint32
	// WTSSessionInfo（24）回傳 WTSINFOW，LogonTime 在第 200 個位元組
	r, _, _ := procWTSQuery.Call(0, uintptr(^uint32(0)), 24, uintptr(unsafe.Pointer(&p)), uintptr(unsafe.Pointer(&n)))
	if r == 0 || p == nil {
		return now
	}
	defer procWTSFree.Call(uintptr(p))
	if n < 208 {
		return now
	}
	ft := *(*windows.Filetime)(unsafe.Add(p, 200))
	at := ft.Nanoseconds() / 1e9
	if at > now+60 || at < now-366*24*3600 { // 讀到不合理的時間，改用現在
		return now
	}
	return at
}

func runTrack() {
	wait := 0
	for _, a := range os.Args[1:] {
		if a == "--after-update" {
			wait = 50 // 等換掉的那個舊程序結束
		}
	}
	m, err := windows.CreateMutex(nil, false, utf16(trackMutex))
	// 舊版還在記（檔案被改名或另外放一份時，舊版不知道有新版）：請舊版存檔結束，換這一版。舊版每 5 秒看一次 Track
	replace := err == windows.ERROR_ALREADY_EXISTS && wait == 0 && trackNum("TrackVer") < appVersion
	if replace {
		wait = 75
		setTrackNum("Track", 0)
	}
	for ; err == windows.ERROR_ALREADY_EXISTS && wait > 0; wait-- {
		windows.CloseHandle(m)
		time.Sleep(200 * time.Millisecond)
		m, err = windows.CreateMutex(nil, false, utf16(trackMutex))
	}
	if replace {
		setTrackNum("Track", 1)
	}
	if err == windows.ERROR_ALREADY_EXISTS {
		return
	}
	defer windows.CloseHandle(m)
	setTrackNum("TrackVer", appVersion)
	ask, _ := windows.CreateEvent(nil, 0, 0, utf16(trackAsk))

	boot := logonTime()
	add, titles := newUsage(), map[string]string{}
	flush := func() {
		// 存不進去（剛好被佔用）就留著，下次再存
		if len(add.Days) > 0 && mergeUsage(usagePath(), add, time.Now()) == nil {
			add = newUsage()
		}
	}
	prev, saved := time.Now(), time.Time{}
	was := map[uint32]string{}
	for {
		// 頁面開著時每秒會叫一次，馬上記、馬上存。沒人叫就 5 秒看一次、一分鐘存一次
		asked, _ := windows.WaitForSingleObject(ask, uint32(trackStep/time.Millisecond))
		if asked == windows.WAIT_FAILED {
			time.Sleep(trackStep)
		}
		if !trackOn() {
			flush()
			return
		}
		now := time.Now()
		sec := int(now.Sub(prev) / time.Second)
		if sec > 2*int(trackStep/time.Second) { // 電腦睡過，睡著的時間不算
			sec, prev = int(trackStep/time.Second), now
		} else {
			prev = prev.Add(time.Duration(sec) * time.Second)
		}
		if sec > 0 && present() {
			open, pids := map[string]string{}, map[uint32]string{}
			for _, h := range openWindows() {
				exe, path, pid := windowExe(h, was)
				if exe == "" {
					continue
				}
				if _, ok := titles[exe]; !ok {
					titles[exe] = fileTitle(path)
				}
				open[exe], pids[pid] = titles[exe], exe
			}
			was = pids
			add.add(boot, now, open, sec)
		}
		if asked == windows.WAIT_OBJECT_0 || now.Sub(saved) >= time.Minute {
			saved = now
			flush()
			if exeSwapped() && restartSelf("--track", "--after-update") {
				return
			}
		}
	}
}

// 給頁面看的資料
type usagePage struct {
	On    bool   `json:"on"`
	Today string `json:"today"`
	Boot  int64  `json:"boot"` // 這次開機
	Live  bool   `json:"live"` // 背景程序是這一版，會每秒存
	*usageLog
}

var lastUsage = newUsage()

func readUsage() usagePage {
	if h, err := windows.OpenEvent(windows.EVENT_MODIFY_STATE, false, utf16(trackAsk)); err == nil {
		_ = windows.SetEvent(h)
		windows.CloseHandle(h)
	}
	u, err := loadUsage(usagePath())
	if err != nil || len(u.Days) == 0 { // 剛好在換檔，先給上一次讀到的
		u = lastUsage
	}
	lastUsage = u
	return usagePage{trackOn() || marked(trackMutex), time.Now().Format(time.DateOnly), logonTime(), trackNum("TrackVer") >= appVersion, u}
}
