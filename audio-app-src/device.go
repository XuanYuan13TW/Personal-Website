// 問 Windows 現在用的是哪個喇叭、耳機、麥克風。
package main

import (
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var procCoCreateInstance = windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance")

var (
	clsidEnumerator = windows.GUID{Data1: 0xBCDE0395, Data2: 0xE52F, Data3: 0x467C, Data4: [8]byte{0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E}}
	iidEnumerator   = windows.GUID{Data1: 0xA95664D2, Data2: 0x9614, Data3: 0x4F35, Data4: [8]byte{0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6}}
)

// 表格實際長度看介面，這裡取夠大的，用不到的欄位不要去讀
type comObj struct{ vtbl *[24]uintptr }

// 參數常常是 Go 變數的位址，下面這行讓編譯器在呼叫期間不移動它們
//
//go:uintptrescapes
func (o *comObj) call(i int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

// 換成另一種介面，沒有就回傳 nil。用完要 call(2)
func (o *comObj) as(iid *windows.GUID) *comObj {
	var out *comObj
	if o.call(0, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&out))) != 0 {
		return nil
	}
	return out
}

const (
	eRender  = 0
	eCapture = 1
)

func comInit() func() {
	runtime.LockOSThread()
	// 畫面的執行緒已經初始化過，再呼叫一次會回傳 S_FALSE 或「模式不同」，兩種都不影響
	err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED)
	return func() {
		if err == nil || err == syscall.Errno(1) {
			windows.CoUninitialize()
		}
		runtime.UnlockOSThread()
	}
}

// 呼叫前要先 comInit
func enumerator() *comObj {
	var enum *comObj
	if r, _, _ := procCoCreateInstance.Call(uintptr(unsafe.Pointer(&clsidEnumerator)), 0, 23, uintptr(unsafe.Pointer(&iidEnumerator)), uintptr(unsafe.Pointer(&enum))); r != 0 {
		return nil
	}
	return enum
}

// 目前的喇叭（eRender）或麥克風（eCapture），用完要 call(2)
func defaultEndpoint(flow uintptr) *comObj {
	enum := enumerator()
	if enum == nil {
		return nil
	}
	defer enum.call(2)
	var dev *comObj
	if enum.call(4, flow, 0, uintptr(unsafe.Pointer(&dev))) != 0 {
		return nil
	}
	return dev
}

// 回傳登錄檔用的裝置編號，例如 {1234…}。沒有裝置時回傳空字串
func defaultDevice(flow uintptr) string {
	defer comInit()()
	dev := defaultEndpoint(flow)
	if dev == nil {
		return ""
	}
	defer dev.call(2)
	var p *uint16
	if dev.call(5, uintptr(unsafe.Pointer(&p))) != 0 || p == nil { // GetId
		return ""
	}
	defer windows.CoTaskMemFree(unsafe.Pointer(p))
	id := windows.UTF16PtrToString(p) // {0.0.0.00000000}.{裝置編號}
	return id[strings.LastIndex(id, ".")+1:]
}
