package main

import (
	"os"
	"os/exec"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows/registry"
)

// 桌面精靈的快捷鍵（全域，在遊戲或別的視窗也收得到）和打開工具

var (
	procRegisterHotKey   = user32.NewProc("RegisterHotKey")
	procUnregisterHotKey = user32.NewProc("UnregisterHotKey")
)

const (
	wmHotkey    = 0x0312
	modNoRepeat = 0x4000

	hotShow = 1 // 叫出或隱藏
	hotLock = 2 // 鎖定或解鎖
)

type hotkeys struct {
	Show hotkey `json:"show"`
	Lock hotkey `json:"lock"`
}

func (h *hotkeys) at(id int) *hotkey {
	if id == hotLock {
		return &h.Lock
	}
	return &h.Show
}

func hotName(id int) string {
	if id == hotLock {
		return "HotLock"
	}
	return "HotShow"
}

// 沒設定過就用 Ctrl + Alt + 1 和 Ctrl + Alt + 2
func loadHotkeys() hotkeys {
	h := hotkeys{Show: hotkey{Mods: modCtrl | modAlt, Key: '1'}, Lock: hotkey{Mods: modCtrl | modAlt, Key: '2'}}
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err == nil {
		for _, id := range []int{hotShow, hotLock} {
			if v, _, e := k.GetIntegerValue(hotName(id)); e == nil {
				if m, c := uint32(v>>8), uint32(v&0xFF); v == 0 || hotValid(m, c) {
					h.at(id).Mods, h.at(id).Key = m, c
				}
			}
		}
		k.Close()
	}
	return h
}

func saveHotkey(id int, h hotkey) {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	_ = k.SetDWordValue(hotName(id), h.Mods<<8|h.Key)
}

// 註冊和取消都要在桌面精靈的視窗執行緒
func (h *hotkeys) register(wnd uintptr) {
	h.release(wnd)
	for _, id := range []int{hotShow, hotLock} {
		k := h.at(id)
		k.Text, k.OK = hotText(k.Mods, k.Key), true
		if k.Key != 0 {
			r, _, _ := procRegisterHotKey.Call(wnd, uintptr(id), uintptr(k.Mods|modNoRepeat), uintptr(k.Key))
			k.OK = r != 0
		}
	}
}

func (h *hotkeys) release(wnd uintptr) {
	procUnregisterHotKey.Call(wnd, hotShow)
	procUnregisterHotKey.Call(wnd, hotLock)
}

const openArg = "--open="

func toolTitle(name string) string { return appTitle + "・" + name }

// 從桌面精靈打開工具：開一個新視窗，不動主視窗正在看的頁面。同一個工具已經開著就叫到前面
func openTool(path, name string) {
	if !toolPath(path) {
		return
	}
	if h, _, _ := procFindWindow.Call(0, uintptr(unsafe.Pointer(utf16(toolTitle(name))))); h != 0 {
		if z, _, _ := procIsIconic.Call(h); z != 0 {
			procShowWindow.Call(h, swRestore)
		}
		procSetForeground.Call(h)
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	_ = exec.Command(exe, openArg+path+"|"+name).Start()
}

// 啟動參數有指定工具時，回傳網址和視窗標題
func toolArg() (url, title string) {
	for _, a := range os.Args[1:] {
		if v, ok := strings.CutPrefix(a, openArg); ok {
			path, name, _ := strings.Cut(v, "|")
			if toolPath(path) {
				if strings.HasPrefix(path, "#") {
					return homeURL() + path, toolTitle(name)
				}
				return siteURL + path, toolTitle(name)
			}
		}
	}
	return "", ""
}
