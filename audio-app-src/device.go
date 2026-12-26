// 問 Windows 現在用的是哪個喇叭或耳機。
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

type comObj struct{ vtbl *[8]uintptr }

func (o *comObj) call(i int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

// 回傳登錄檔用的裝置編號，例如 {1234…}。沒有喇叭時回傳空字串
func defaultDevice() string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	// 畫面的執行緒已經初始化過，再呼叫一次會回傳 S_FALSE 或「模式不同」，兩種都不影響
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err == nil || err == syscall.Errno(1) {
		defer windows.CoUninitialize()
	}
	var enum, dev *comObj
	if r, _, _ := procCoCreateInstance.Call(uintptr(unsafe.Pointer(&clsidEnumerator)), 0, 23, uintptr(unsafe.Pointer(&iidEnumerator)), uintptr(unsafe.Pointer(&enum))); r != 0 || enum == nil {
		return ""
	}
	defer enum.call(2)
	if enum.call(4, 0, 0, uintptr(unsafe.Pointer(&dev))) != 0 || dev == nil { // GetDefaultAudioEndpoint(輸出, 一般用途)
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
