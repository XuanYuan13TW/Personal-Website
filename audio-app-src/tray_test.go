package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

func TestTray(t *testing.T) {
	if a, b := unsafe.Sizeof(notifyIconData{}), unsafe.Sizeof(wndClassEx{}); a != 976 || b != 80 {
		t.Fatal(a, b)
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	want := false
	tr := newTray(func() { want = true })
	defer tr.remove()
	if tr.hwnd == 0 || tr.nid.icon == 0 {
		t.Fatal("沒有建立", tr.hwnd, tr.nid.icon)
	}
	// 左鍵、從別的執行緒請它打開
	for i, f := range []func(){
		func() { _, _, _ = procPostMessage.Call(tr.hwnd, wmTray, 1, wmLButtonUp) },
		showExisting,
	} {
		want = false
		go func() { time.Sleep(50 * time.Millisecond); f() }()
		if !tr.wait(&want) {
			t.Fatal("沒有打開", i)
		}
	}
	// 按叉叉只會通知，視窗還在
	name := uintptr(unsafe.Pointer(utf16(trayClass)))
	w, _, _ := procCreateWindow.Call(0, name, name, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	closed := 0
	catchClose(w, func() { closed++ })
	_, _, _ = user32.NewProc("SendMessageW").Call(w, wmClose, 0, 0)
	if ok, _, _ := user32.NewProc("IsWindow").Call(w); closed != 1 || ok == 0 {
		t.Fatal("視窗被關掉了", closed, ok)
	}
	// 沒開畫面時從選單切換
	keep := loadSettings()
	defer saveSettings(keep)
	defer os.Remove(quickPath())
	saveSettings(`{"slot":2,"on":false}`)
	tr.setQuick(quickMenu{Now: "flat", Items: []quickItem{{"flat", "原本", "# a"}, {"fps", "槍戰", "# 十三震天響 b"}, {"s0", "空", ""}}})
	want = false
	tr.do(trayPick+1, false)
	b, _ := os.ReadFile(filepath.Join(configDir(), ownFile))
	t.Log(want, string(b), loadSettings(), windows.UTF16ToString(tr.nid.tip[:]))
	if !want && (string(b) != "# 十三震天響 b" || !strings.Contains(loadSettings(), `"pick":"fps"`) || !strings.Contains(loadSettings(), `"slot":2`) || tr.quick.Now != "fps") {
		t.Fatal("沒有切換")
	}
	tr.do(trayPick+2, false) // 空的不動
	if tr.quick.Now == "s0" {
		t.Fatal("空的不能套用")
	}
	tr.setSharing(true)
	tr.setSharing(false)
	want = false
	tr.do(trayExit, false)
	if tr.wait(&want) {
		t.Fatal("沒有結束")
	}
}

func TestAutoStart(t *testing.T) {
	if runValue() != "" {
		t.Skip("這台電腦有在用")
	}
	defer setAutoStart(false)
	if autoStart() || setAutoStart(false) != nil {
		t.Fatal("一開始要是關的")
	}
	if err := setAutoStart(true); err != nil || !autoStart() || runValue() != `"`+exePath+`" --tray` {
		t.Fatal(err, runValue())
	}
	// 在工作管理員關掉，再從程式打開
	a, _, _ := registry.CreateKey(registry.CURRENT_USER, approvedKey, registry.ALL_ACCESS)
	defer a.Close()
	_ = a.SetBinaryValue(runName, []byte{3, 0, 0, 0})
	if autoStart() {
		t.Fatal("工作管理員關掉的要算關")
	}
	if setAutoStart(true) != nil || !autoStart() {
		t.Fatal("打不開")
	}
	// 搬家
	k, _ := registry.OpenKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	defer k.Close()
	_ = k.SetStringValue(runName, `"`+filepath.Join(os.TempDir(), "沒有.exe")+`" --tray`)
	fixAutoStart()
	if runValue() != `"`+exePath+`" --tray` {
		t.Fatal("沒改位置", runValue())
	}
}
