// Windows 的選資料夾視窗。
package main

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	procItemFromPath = shell32.NewProc("SHCreateItemFromParsingName")
	clsidFileOpen    = windows.GUID{Data1: 0xDC1C5A9C, Data2: 0xE88A, Data3: 0x4DDE, Data4: [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iidFileOpen      = windows.GUID{Data1: 0xD57C7288, Data2: 0xD4AD, Data3: 0x4768, Data4: [8]byte{0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60}}
	iidShellItem     = windows.GUID{Data1: 0x43826D1E, Data2: 0xE718, Data3: 0x42EE, Data4: [8]byte{0xBC, 0x55, 0xA1, 0xE2, 0x61, 0xC3, 0x7B, 0xFE}}
	fosPickFolders   = uintptr(0x20 | 0x40 | 0x800) // 只選資料夾、要有實際路徑、要存在
	sigdnPath        = uintptr(0x80058000)
)

// 請使用者選資料夾，start 是一開始顯示的位置。取消回空白
func pickDir(owner uintptr, title, start string) string {
	defer comThread()()
	var self unsafe.Pointer
	hr, _, _ := procCoCreate.Call(uintptr(unsafe.Pointer(&clsidFileOpen)), 0, 1, uintptr(unsafe.Pointer(&iidFileOpen)), uintptr(unsafe.Pointer(&self)))
	if int32(hr) < 0 || self == nil {
		return ""
	}
	dlg := *(**[27]uintptr)(self)
	defer comCall(self, dlg[2]) // Release
	var opt uint32
	comCall(self, dlg[10], uintptr(unsafe.Pointer(&opt)))         // GetOptions
	comCall(self, dlg[9], uintptr(opt)|fosPickFolders)            // SetOptions
	comCall(self, dlg[17], uintptr(unsafe.Pointer(utf16(title)))) // SetTitle
	if start != "" {
		var it unsafe.Pointer
		procItemFromPath.Call(uintptr(unsafe.Pointer(utf16(start))), 0, uintptr(unsafe.Pointer(&iidShellItem)), uintptr(unsafe.Pointer(&it)))
		if it != nil {
			comCall(self, dlg[12], uintptr(it)) // SetFolder
			comCall(it, (*(**[8]uintptr)(it))[2])
		}
	}
	if comCall(self, dlg[3], owner) < 0 { // Show，取消也是負的
		return ""
	}
	var it unsafe.Pointer
	if comCall(self, dlg[20], uintptr(unsafe.Pointer(&it))) < 0 || it == nil { // GetResult
		return ""
	}
	item := *(**[8]uintptr)(it)
	defer comCall(it, item[2])
	var p *uint16
	if comCall(it, item[5], sigdnPath, uintptr(unsafe.Pointer(&p))) < 0 || p == nil { // GetDisplayName
		return ""
	}
	defer windows.CoTaskMemFree(unsafe.Pointer(p))
	return windows.UTF16PtrToString(p)
}
