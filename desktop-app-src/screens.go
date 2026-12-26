// 桌布模式選螢幕：偵測接了哪些螢幕，記住選了哪一個（登錄檔 WallMonitor）。
package main

import (
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const wallMonitorKey = "WallMonitor"

var (
	procEnumMonitors   = user32.NewProc("EnumDisplayMonitors")
	procGetMonitorInfo = user32.NewProc("GetMonitorInfoW")
	procEnumDevices    = user32.NewProc("EnumDisplayDevicesW")

	monMu       sync.Mutex
	monCallback uintptr // 系統回呼的名額有限，只建一次
	monFound    []monitor
	monNames    = map[string][2]string{} // 螢幕代號 → 代號、型號，避免每次都查
)

// 一個螢幕的位置和系統給的裝置名稱（\\.\DISPLAY1）
type monitor struct {
	R       rect
	Primary bool
	Device  string
}

type monitorInfoEx struct {
	Size    uint32
	Monitor rect
	Work    rect
	Flags   uint32
	Device  [32]uint16
}

type displayDevice struct {
	Size   uint32
	Name   [32]uint16
	String [128]uint16
	Flags  uint32
	ID     [128]uint16
	Key    [128]uint16
}

func monitors() []monitor {
	if monCallback == 0 {
		monCallback = windows.NewCallback(func(h, _, _, _ uintptr) uintptr {
			mi := monitorInfoEx{}
			mi.Size = uint32(unsafe.Sizeof(mi))
			if ok, _, _ := procGetMonitorInfo.Call(h, uintptr(unsafe.Pointer(&mi))); ok != 0 {
				monFound = append(monFound, monitor{mi.Monitor, mi.Flags&1 != 0, windows.UTF16ToString(mi.Device[:])})
			}
			return 1
		})
	}
	monFound = nil
	procEnumMonitors.Call(0, 0, monCallback, 0)
	return monFound
}

// 螢幕的代號和型號。讀不到代號就用裝置名稱
func monitorID(device string) (id, name string) {
	dd := displayDevice{}
	dd.Size = uint32(unsafe.Sizeof(dd))
	procEnumDevices.Call(uintptr(unsafe.Pointer(utf16(device))), 0, uintptr(unsafe.Pointer(&dd)), 1)
	model, inst := splitMonitorID(windows.UTF16ToString(dd.ID[:]))
	if model == "" {
		return device, ""
	}
	id = model + "#" + inst
	if c, ok := monNames[id]; ok {
		return c[0], c[1]
	}
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Enum\DISPLAY\`+model+`\`+inst+`\Device Parameters`, registry.QUERY_VALUE); err == nil {
		if b, _, err := k.GetBinaryValue("EDID"); err == nil {
			name = edidName(b)
		}
		k.Close()
	}
	monNames[id] = [2]string{id, name}
	return id, name
}

// 目前接著的螢幕，On 是桌布要放的那個
func wallScreens() []screenInfo {
	monMu.Lock()
	defer monMu.Unlock()
	l := []screenInfo{}
	for _, m := range monitors() {
		s := screenInfo{X: m.R.Left, Y: m.R.Top, W: m.R.Right - m.R.Left, H: m.R.Bottom - m.R.Top, Primary: m.Primary}
		s.ID, s.Name = monitorID(m.Device)
		l = append(l, s)
	}
	return arrangeScreens(l, savedWallScreen())
}

// 桌布要放的螢幕範圍。偵測不到就用主螢幕
func wallRect() rect {
	for _, s := range wallScreens() {
		if s.On && s.W > 0 && s.H > 0 {
			return s.rect()
		}
	}
	cx, _, _ := procGetSysMetrics.Call(smCxScreen)
	cy, _, _ := procGetSysMetrics.Call(smCyScreen)
	return rect{0, 0, int32(cx), int32(cy)}
}

func savedWallScreen() string {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, _ := k.GetStringValue(wallMonitorKey)
	return s
}

// 桌布每 2 秒會看一次，選了之後自己搬過去
func setWallScreen(id string) []screenInfo {
	for _, s := range wallScreens() {
		if s.ID != id { // 只收真的接著的螢幕
			continue
		}
		if k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE); err == nil {
			_ = k.SetStringValue(wallMonitorKey, id)
			k.Close()
		}
	}
	return wallScreens()
}
