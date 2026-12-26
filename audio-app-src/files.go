// 存設定和匯出檔案。
package main

import (
	"os"
	"path/filepath"
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"
)

func settingsPath() string { return filepath.Join(dataDir(), "settings.json") }

func loadSettings() string {
	b, err := os.ReadFile(settingsPath())
	if err != nil {
		return "null"
	}
	return string(b)
}

func saveSettings(s string) { _ = writeAtomic(settingsPath(), []byte(s)) }

var (
	comdlg32            = windows.NewLazySystemDLL("comdlg32.dll")
	procGetSaveFileName = comdlg32.NewProc("GetSaveFileNameW")
	procDlgError        = comdlg32.NewProc("CommDlgExtendedError")
)

type openFileName struct {
	structSize      uint32
	owner           uintptr
	instance        uintptr
	filter          *uint16
	customFilter    *uint16
	maxCustomFilter uint32
	filterIndex     uint32
	file            *uint16
	maxFile         uint32
	fileTitle       *uint16
	maxFileTitle    uint32
	initialDir      *uint16
	title           *uint16
	flags           uint32
	fileOffset      uint16
	fileExtension   uint16
	defExt          *uint16
	custData        uintptr
	fnHook          uintptr
	templateName    *uint16
	pvReserved      uintptr
	dwReserved      uint32
	flagsEx         uint32
}

// 回傳 ok、錯誤訊息，或空字串（使用者按取消）
func exportFile(owner uintptr, text string) string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	buf := make([]uint16, 4096)
	copy(buf, windows.StringToUTF16("十三震天響設定.json"))
	filter := append(windows.StringToUTF16("十三震天響設定檔 (*.json)"), append(windows.StringToUTF16("*.json"), 0)...)
	o := openFileName{owner: owner, filter: &filter[0], filterIndex: 1, file: &buf[0], maxFile: uint32(len(buf)),
		title: utf16("匯出設定"), defExt: utf16("json"), flags: 0x2 | 0x4 | 0x8 | 0x800 | 0x80000} // 覆蓋前詢問、不動工作目錄
	o.structSize = uint32(unsafe.Sizeof(o))
	if ok, _, _ := procGetSaveFileName.Call(uintptr(unsafe.Pointer(&o))); ok == 0 {
		if c, _, _ := procDlgError.Call(); c != 0 {
			return "打不開存檔視窗"
		}
		return ""
	}
	if err := os.WriteFile(windows.UTF16ToString(buf), []byte(text), 0o644); err != nil {
		return err.Error()
	}
	return "ok"
}
