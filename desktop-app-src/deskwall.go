// 只放工具、不放桌布的螢幕：讀出使用者自己在 Windows 設的桌布，墊在工具後面，看起來跟原本一樣。
package main

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

type deskWall struct {
	Sig   string  `json:"sig"`   // 桌布有沒有換過
	Data  string  `json:"data"`  // 圖片，跟上次一樣就空白
	Color string  `json:"color"` // 圖片沒蓋到的地方
	Fit   string  `json:"fit"`   // 置中、填滿這些擺法
	Left  float64 `json:"left"`  // 跨螢幕延展時，整張桌面相對這個螢幕的位置和大小（1 是一個螢幕寬或高）
	Top   float64 `json:"top"`
	W     float64 `json:"w"`
	H     float64 `json:"h"`
}

var (
	ole32            = windows.NewLazySystemDLL("ole32.dll")
	procCoInit       = ole32.NewProc("CoInitializeEx")
	procCoUninit     = ole32.NewProc("CoUninitialize")
	procCoCreate     = ole32.NewProc("CoCreateInstance")
	clsidDeskWall    = windows.GUID{Data1: 0xC2CF3110, Data2: 0x460E, Data3: 0x4FC1, Data4: [8]byte{0xB9, 0xD0, 0x8A, 0x1C, 0x0C, 0x9C, 0xC4, 0xBD}}
	iidDeskWall      = windows.GUID{Data1: 0xB92B56A9, Data2: 0x8B55, Data3: 0x4E14, Data4: [8]byte{0x9A, 0x89, 0x01, 0x99, 0xBB, 0xB6, 0xF9, 0x3B}}
	deskFits         = []string{"center", "tile", "stretch", "fit", "fill", "span"}
	maxDeskWall      = int64(12 << 20) // 太大的改用 Windows 轉好的那一份
	webImageTypes    = "image/jpeg image/png image/bmp image/gif image/webp"
	smCxVirt, smCyVt = uintptr(78), uintptr(79)
)

// 呼叫 COM 函式。uintptrescapes 讓參數指到的變數放在堆積，呼叫途中不會被搬走或回收
//
//go:uintptrescapes
func comCall(self unsafe.Pointer, fn uintptr, a ...uintptr) int32 {
	r, _, _ := syscall.SyscallN(fn, append([]uintptr{uintptr(self)}, a...)...)
	return int32(r)
}

// 這條執行緒準備好用 COM，回傳用完要叫的收尾
func comThread() func() {
	runtime.LockOSThread()
	hr, _, _ := procCoInit.Call(0, 2)
	return func() {
		if int32(hr) >= 0 {
			procCoUninit.Call()
		}
		runtime.UnlockOSThread()
	}
}

// IDesktopWallpaper：每個螢幕的桌布檔案、擺法、底色
func askDeskWall(monitorPath string) (file, fit, color string) {
	fit, color = "fill", "#000000"
	defer comThread()()
	var obj *[24]uintptr // 指到函式表的指標
	var self unsafe.Pointer
	hr, _, _ := procCoCreate.Call(uintptr(unsafe.Pointer(&clsidDeskWall)), 0, 4, uintptr(unsafe.Pointer(&iidDeskWall)), uintptr(unsafe.Pointer(&self)))
	if int32(hr) < 0 || self == nil {
		return
	}
	obj = *(**[24]uintptr)(self)
	defer comCall(self, obj[2]) // Release
	var p *uint16
	if monitorPath != "" && comCall(self, obj[4], uintptr(unsafe.Pointer(utf16(monitorPath))), uintptr(unsafe.Pointer(&p))) >= 0 && p != nil {
		file = windows.UTF16PtrToString(p)
		windows.CoTaskMemFree(unsafe.Pointer(p))
	}
	var c uint32
	if comCall(self, obj[9], uintptr(unsafe.Pointer(&c))) >= 0 {
		color = fmt.Sprintf("#%02x%02x%02x", c&255, c>>8&255, c>>16&255)
	}
	var f int32
	if comCall(self, obj[11], uintptr(unsafe.Pointer(&f))) >= 0 && f >= 0 && int(f) < len(deskFits) {
		fit = deskFits[f]
	}
	return
}

// 讀得出來、瀏覽器也認得的圖片才用
func readDeskImage(file string) (mime string, b []byte) {
	st, err := os.Stat(file)
	if file == "" || err != nil || st.IsDir() || st.Size() > maxDeskWall {
		return "", nil
	}
	b, err = os.ReadFile(file)
	if err != nil {
		return "", nil
	}
	mime = http.DetectContentType(b)
	if !strings.Contains(webImageTypes, mime) {
		return "", nil
	}
	return mime, b
}

// 螢幕 s 原本的桌布。had 是網頁手上那張的記號，一樣就不重送圖片
func screenDeskWall(s screenInfo, had string) deskWall {
	file, fit, color := askDeskWall(s.Path)
	d := deskWall{Color: color, Fit: fit}
	vx, _, _ := procGetSysMetrics.Call(smXVirtual)
	vy, _, _ := procGetSysMetrics.Call(smYVirtual)
	vw, _, _ := procGetSysMetrics.Call(smCxVirt)
	vh, _, _ := procGetSysMetrics.Call(smCyVt)
	if s.W > 0 && s.H > 0 {
		d.Left, d.Top = float64(int32(vx)-s.X)/float64(s.W), float64(int32(vy)-s.Y)/float64(s.H)
		d.W, d.H = float64(int32(vw))/float64(s.W), float64(int32(vh))/float64(s.H)
	}
	// 原檔刪掉了或格式瀏覽器不認得，改用 Windows 轉好的那一份
	copyOf := filepath.Join(os.Getenv("APPDATA"), `Microsoft\Windows\Themes\TranscodedWallpaper`)
	stamp := func(f string) string {
		if st, err := os.Stat(f); err == nil {
			return fmt.Sprint(f, st.Size(), st.ModTime().Unix())
		}
		return f
	}
	d.Sig = fmt.Sprint(stamp(file), stamp(copyOf), color, fit, d.Left, d.Top, d.W, d.H)
	if d.Sig == had || file == "" { // 沒有檔案就是純色背景
		return d
	}
	mime, b := readDeskImage(file)
	if b == nil {
		mime, b = readDeskImage(copyOf)
	}
	if b != nil {
		d.Data = "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(b)
	}
	logWall("讀原本的桌布：擺法 %s，圖片 %d KB", fit, len(b)/1024)
	return d
}
