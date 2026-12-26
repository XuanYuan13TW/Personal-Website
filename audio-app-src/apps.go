// 列出開著的程式，給「只收這個程式」選。
package main

import (
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

type audioApp struct {
	Exe   string `json:"exe"`
	Name  string `json:"name"`
	Sound bool   `json:"sound"` // 有開過聲音
}

type proc struct {
	exe    string
	parent uint32
}

func processes() map[uint32]proc {
	m := map[uint32]proc{}
	s, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return m
	}
	defer windows.CloseHandle(s)
	e := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	for err = windows.Process32First(s, &e); err == nil; err = windows.Process32Next(s, &e) {
		m[e.ProcessID] = proc{windows.UTF16ToString(e.ExeFile[:]), e.ParentProcessID}
	}
	return m
}

// 瀏覽器和 Discord 會開很多個同名的程序，聲音在其中一個。往上找到最早那個，就能整組一起收
func rootOf(ps map[uint32]proc, pid uint32) uint32 {
	for i := 0; i < 32; i++ {
		p := ps[pid]
		if up, ok := ps[p.parent]; !ok || p.parent == pid || p.parent == 0 || !strings.EqualFold(up.exe, p.exe) {
			break
		}
		pid = p.parent
	}
	return pid
}

// 指定的程式目前的編號，沒開就是 0。有好幾組時，先挑有聲音的
func findApp(exe string) uint32 {
	ps := processes()
	for _, pid := range soundPIDs() {
		if strings.EqualFold(ps[pid].exe, exe) {
			return rootOf(ps, pid)
		}
	}
	best := uint32(0)
	for pid, p := range ps {
		if strings.EqualFold(p.exe, exe) {
			if r := rootOf(ps, pid); best == 0 || r < best {
				best = r
			}
		}
	}
	return best
}

var (
	iidSessionManager2 = windows.GUID{Data1: 0x77AA99A0, Data2: 0x1BD6, Data3: 0x484F, Data4: [8]byte{0x8B, 0xC7, 0x2C, 0x65, 0x4C, 0x9A, 0x9B, 0x6F}}
	iidSessionControl2 = windows.GUID{Data1: 0xBFB7FF88, Data2: 0x7239, Data3: 0x4FC9, Data4: [8]byte{0x8F, 0xA2, 0x07, 0xC9, 0x50, 0xBE, 0x9C, 0x6D}}
)

// 走過所有喇叭上開著的聲音。f 收到的物件用完就會放掉，不能留著
func eachSession(f func(c2 *comObj, pid uint32, system bool)) {
	defer comInit()()
	enum := enumerator()
	if enum == nil {
		return
	}
	defer enum.call(2)
	var list *comObj
	if enum.call(3, eRender, 1, uintptr(unsafe.Pointer(&list))) != 0 || list == nil { // 使用中的喇叭
		return
	}
	defer list.call(2)
	var n uint32
	list.call(3, uintptr(unsafe.Pointer(&n)))
	for i := uint32(0); i < n; i++ {
		var dev *comObj
		if list.call(4, uintptr(i), uintptr(unsafe.Pointer(&dev))) != 0 || dev == nil {
			continue
		}
		deviceSessions(dev, f)
		dev.call(2)
	}
}

func deviceSessions(dev *comObj, f func(c2 *comObj, pid uint32, system bool)) {
	var mgr, list *comObj
	if dev.call(3, uintptr(unsafe.Pointer(&iidSessionManager2)), 23, 0, uintptr(unsafe.Pointer(&mgr))) != 0 || mgr == nil {
		return
	}
	defer mgr.call(2)
	if mgr.call(5, uintptr(unsafe.Pointer(&list))) != 0 || list == nil {
		return
	}
	defer list.call(2)
	var n int32
	list.call(3, uintptr(unsafe.Pointer(&n)))
	for i := int32(0); i < n; i++ {
		var c *comObj
		if list.call(4, uintptr(i), uintptr(unsafe.Pointer(&c))) != 0 || c == nil {
			continue
		}
		if c2 := c.as(&iidSessionControl2); c2 != nil {
			var state, pid uint32
			c2.call(3, uintptr(unsafe.Pointer(&state)))
			c2.call(14, uintptr(unsafe.Pointer(&pid)))
			if state != 2 { // 2 是已經結束的
				f(c2, pid, c2.call(15) == 0) // 15 回傳 0 是系統提示音
			}
			c2.call(2)
		}
		c.call(2)
	}
}

// 有開聲音的程式編號，由小到大
func soundPIDs() []uint32 {
	seen := map[uint32]bool{}
	eachSession(func(_ *comObj, pid uint32, system bool) {
		if pid != 0 && !system {
			seen[pid] = true
		}
	})
	out := []uint32{}
	for pid := range seen {
		out = append(out, pid)
	}
	sort.Slice(out, func(a, b int) bool { return out[a] < out[b] })
	return out
}

var (
	procEnumWindows  = user32.NewProc("EnumWindows")
	procIsVisible    = user32.NewProc("IsWindowVisible")
	procTextLen      = user32.NewProc("GetWindowTextLengthW")
	procGetWindow    = user32.NewProc("GetWindow")
	procGetWindowPid = user32.NewProc("GetWindowThreadProcessId")

	winPIDs   map[uint32]bool // 只在 listApps 裡用
	enumWinCB = syscall.NewCallback(func(h, _ uintptr) uintptr {
		if v, _, _ := procIsVisible.Call(h); v == 0 {
			return 1
		}
		if n, _, _ := procTextLen.Call(h); n == 0 {
			return 1
		}
		if o, _, _ := procGetWindow.Call(h, 4); o != 0 { // 有主人的小視窗
			return 1
		}
		var pid uint32
		_, _, _ = procGetWindowPid.Call(h, uintptr(unsafe.Pointer(&pid)))
		winPIDs[pid] = true
		return 1
	})
)

// 有聲音的排前面，再來是有開視窗的
func listApps() []audioApp {
	ps := processes()
	hide := map[string]bool{"": true, "explorer.exe": true, "applicationframehost.exe": true, "systemsettings.exe": true, "textinputhost.exe": true, "msedgewebview2.exe": true, "svchost.exe": true,
		strings.ToLower(filepath.Base(exePath)): true}
	got := map[string]bool{}
	out := []audioApp{}
	add := func(pid uint32, sound bool) {
		exe := ps[pid].exe
		if k := strings.ToLower(exe); !hide[k] && !got[k] {
			got[k] = true
			out = append(out, audioApp{exe, appName(pid, exe), sound})
		}
	}
	for _, pid := range soundPIDs() {
		add(pid, true)
	}
	winPIDs = map[uint32]bool{}
	_, _, _ = procEnumWindows.Call(enumWinCB, 0)
	for pid := range winPIDs {
		add(pid, false)
	}
	sort.SliceStable(out, func(a, b int) bool {
		if out[a].Sound != out[b].Sound {
			return out[a].Sound
		}
		return strings.ToLower(out[a].Name) < strings.ToLower(out[b].Name)
	})
	return out
}

// 檔案內容裡寫的程式名稱，例如 Google Chrome。查不到就用檔名
func appName(pid uint32, exe string) string {
	short := strings.TrimSuffix(strings.TrimSuffix(exe, ".exe"), ".EXE")
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return short
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) != nil {
		return short
	}
	path := windows.UTF16ToString(buf[:n])
	size, err := windows.GetFileVersionInfoSize(path, nil)
	if err != nil || size == 0 {
		return short
	}
	info := make([]byte, size)
	if windows.GetFileVersionInfo(path, 0, size, unsafe.Pointer(&info[0])) != nil {
		return short
	}
	var tr *[2]uint16
	var l uint32
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), `\VarFileInfo\Translation`, unsafe.Pointer(&tr), &l) != nil || l < 4 {
		return short
	}
	var p *uint16
	key := `\StringFileInfo\` + hex4(tr[0]) + hex4(tr[1]) + `\FileDescription`
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), key, unsafe.Pointer(&p), &l) != nil || l < 2 {
		return short
	}
	if s := strings.TrimSpace(windows.UTF16PtrToString(p)); s != "" && len(s) < 80 {
		return s
	}
	return short
}

func hex4(v uint16) string {
	const d = "0123456789abcdef"
	return string([]byte{d[v>>12], d[v>>8&15], d[v>>4&15], d[v&15]})
}
