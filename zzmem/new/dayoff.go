package main

// 停班停課通知（作者 2026-12-28 要求）：選的縣市明天有公告，晚上 9 點在右下角通知。
// 由背景記錄程序（--track）看時間，要通知時另外開一個 --dayoff-note 程序，點通知就打開主視窗。

import (
	"errors"
	"io"
	"net/http"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	dofKMZ       = "https://alerts.ncdr.nat.gov.tw/DownLoadNewAssistData.ashx/81" // 政府資料開放平臺 20457
	dofCountyKey = "County"                                                       // 首頁天氣選的縣市
	dofDoneKey   = "DayOffDone"                                                   // 哪一天已經看過結果
	dofNoteArg   = "--dayoff-note"
	dofTitle     = "災害假資訊出來囉~趕緊查看"
	ninClick     = 0x0405 // NIN_BALLOONUSERCLICK
)

var (
	procGetMessage = user32.NewProc("GetMessageW")
	procDispatch   = user32.NewProc("DispatchMessageW")
	procSetTimer   = user32.NewProc("SetTimer")
	taipei         = time.FixedZone("Asia/Taipei", 8*3600)
	dofBusy        atomic.Bool
	dofNext        atomic.Int64 // 下次再看的時間
)

func dofRead(name string) string {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, _ := k.GetStringValue(name)
	return s
}

func dofWrite(name, v string) bool {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	return k.SetStringValue(name, v) == nil
}

// 首頁換縣市時呼叫
func setCounty(s string) {
	if n := len([]rune(s)); n == 3 && dofRead(dofCountyKey) != s {
		dofWrite(dofCountyKey, s)
	}
}

func dofGet(url string) ([]byte, error) {
	c := http.Client{Timeout: time.Minute}
	r, err := c.Get(url)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != http.StatusOK {
		return nil, errors.New(r.Status)
	}
	return io.ReadAll(io.LimitReader(r.Body, 16<<20))
}

// 網站的資料夠新就用網站的，不然直接問政府的開放資料，都不行才用網站上幾小時前的
func dofLook(county string, now time.Time) int {
	tomorrow := now.AddDate(0, 0, 1).Format(time.DateOnly)
	b, err := dofGet(siteURL + "data/dayoff.json?t=" + itoa(int(now.Unix())))
	var old []dofItem
	fresh := false
	if err == nil {
		old, fresh, err = parseDofJSON(b, now)
	}
	if fresh {
		return dofResult(old, county, tomorrow)
	}
	if b, e := dofGet(dofKMZ); e == nil {
		if items, e := parseDofKMZ(b); e == nil {
			return dofResult(items, county, tomorrow)
		}
	}
	if err == nil && dofResult(old, county, tomorrow) == dofHit {
		return dofHit
	}
	return dofFail
}

// 背景記錄程序每 5 秒叫一次。別的縣市有公告、選的縣市還沒有，或抓不到時，每 15 分鐘再看，到午夜為止
func dofTick(now time.Time) {
	now = now.In(taipei)
	if now.Hour() < 21 || now.Unix() < dofNext.Load() || !dofDue(now, dofRead(dofDoneKey)) {
		return
	}
	county := dofRead(dofCountyKey)
	if county == "" || !dofBusy.CompareAndSwap(false, true) {
		return
	}
	dofNext.Store(now.Unix() + 15*60)
	go func() {
		defer dofBusy.Store(false)
		res := dofLook(county, now)
		if (res == dofHit || res == dofQuiet) && dofWrite(dofDoneKey, now.Format(time.DateOnly)) && res == dofHit {
			restartSelf(dofNoteArg, county)
		}
	}()
}

// 右下角跳通知，點了打開主視窗。圖示留半小時
func runDayOffNote(county string) {
	runtime.LockOSThread()
	hinst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	t := &tray{}
	done := false
	proc := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		if msg == wmTray && (lp&0xFFFF == ninClick || lp&0xFFFF == wmLButtonUp) {
			restartSelf()
			done = true
		}
		if msg == 0x0113 { // WM_TIMER
			done = true
		}
		r, _, _ := procDefWindowProc.Call(h, msg, wp, lp)
		return r
	})
	name := utf16("ZhaiZhaiZai13DayOff")
	wc := wndClassEx{LpfnWndProc: proc, HInstance: hinst, LpszClassName: name}
	wc.CbSize = uint32(unsafe.Sizeof(wc))
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	t.msgWnd, _, _ = procCreateWindowEx.Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(name)), 0, 0, 0, 0, 0, 0, 0, hinst, 0)
	if t.msgWnd == 0 {
		return
	}
	ico, _, _ := procLoadImage.Call(hinst, 2, 1, 16, 16, 0)
	t.nid.CbSize = uint32(unsafe.Sizeof(t.nid))
	t.nid.HWnd, t.nid.UID, t.nid.HIcon = t.msgWnd, 1, ico
	t.nid.UFlags, t.nid.UCallbackMessage = nifMessage|nifIcon|nifTip, wmTray
	copy(t.nid.SzTip[:], windows.StringToUTF16(dofTitle))
	procShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&t.nid)))
	defer procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
	t.balloon(dofTitle, strings.TrimSpace(county+"明天有停班停課公告，點這裡看詳情。"))
	procSetTimer.Call(t.msgWnd, 1, 30*60*1000, 0)
	var m [64]byte
	for !done {
		if r, _, _ := procGetMessage.Call(uintptr(unsafe.Pointer(&m[0])), 0, 0, 0); int32(r) <= 0 {
			return
		}
		procDispatch.Call(uintptr(unsafe.Pointer(&m[0])))
	}
}
