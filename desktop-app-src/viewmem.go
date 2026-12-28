package main

// 少吃記憶體：請 WebView2 把閒置的記憶體還給系統（MemoryUsageTargetLevel）。
// 桌布和桌面精靈載入好就一直用低用量，主視窗沒在用的時候才用。
// 桌布被蓋住時不要叫 WebView2 收起畫面（put_IsVisible）：桌面一露出來會先是一片黑，等它重畫才好（4.28 發生過）。
// 網頁照常執行，倒數和提醒不受影響，所以不用會讓網頁停住的 TrySuspend。
// 主視窗縮小時不收畫面：收起來的網頁計時器會變慢，倒數會晚響。

import (
	"reflect"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/pkg/edge"
	"golang.org/x/sys/windows"
)

// ICoreWebView2_19，WebView2 執行階段 119 版（2023 年 11 月）以後才有，沒有就略過
var iidWebView19 = windows.GUID{Data1: 0x6921f954, Data2: 0x79b0, Data3: 0x437f, Data4: [8]byte{0xa9, 0x97, 0xc8, 0x58, 0x11, 0x89, 0x7c, 0x68}}

var iidController2 = windows.GUID{Data1: 0xc979903e, Data2: 0xd4ca, Data3: 0x4228, Data4: [8]byte{0x92, 0xeb, 0x47, 0xee, 0x3f, 0xa9, 0x6e, 0xab}}

// 介面裡第幾個方法，照 WebView2.h 的順序
const (
	comQuery        = 0
	comRelease      = 2
	ctrl2PutBack    = 27
	ctrlGetWebView  = 25
	view19PutMemory = 120
)

func viewCall(obj unsafe.Pointer, slot uintptr, args ...uintptr) bool {
	table := *(*unsafe.Pointer)(obj)
	return comCall(obj, *(*uintptr)(unsafe.Add(table, slot*unsafe.Sizeof(slot))), args...) >= 0
}

// 套件沒有公開裡面的瀏覽器物件，從結構裡拿。套件改版拿不到就回傳 nil
func viewControl(v webview2.WebView) unsafe.Pointer {
	p := reflect.ValueOf(v)
	if p.Kind() != reflect.Pointer || p.Elem().Kind() != reflect.Struct {
		return nil
	}
	f := p.Elem().FieldByName("browser")
	if !f.IsValid() || f.Kind() != reflect.Interface || f.Elem().Type() != reflect.TypeOf((*edge.Chromium)(nil)) {
		return nil
	}
	return unsafe.Pointer((*edge.Chromium)(f.Elem().UnsafePointer()).GetController())
}

// 下面兩個要在視窗自己的執行緒叫
// 網頁還沒畫出來時的底色，預設是白的，桌布重新載入會閃白
func darkBack(v webview2.WebView) {
	c := viewControl(v)
	var c2 unsafe.Pointer
	if c == nil || !viewCall(c, comQuery, uintptr(unsafe.Pointer(&iidController2)), uintptr(unsafe.Pointer(&c2))) || c2 == nil {
		return
	}
	defer viewCall(c2, comRelease)
	viewCall(c2, ctrl2PutBack, 0x2A1B0DFF) // 低到高：不透明度、紅、綠、藍，#0D1B2A
}

func lowMemory(v webview2.WebView, low bool) {
	c := viewControl(v)
	var web, web19 unsafe.Pointer
	if c == nil || !viewCall(c, ctrlGetWebView, uintptr(unsafe.Pointer(&web))) || web == nil {
		return
	}
	defer viewCall(web, comRelease)
	if !viewCall(web, comQuery, uintptr(unsafe.Pointer(&iidWebView19)), uintptr(unsafe.Pointer(&web19))) || web19 == nil {
		return
	}
	defer viewCall(web19, comRelease)
	viewCall(web19, view19PutMemory, flag(low))
}

func flag(b bool) uintptr {
	if b {
		return 1
	}
	return 0
}

// 桌布和桌面精靈：載入好就用低用量，每半小時再收一次慢慢長回來的
func alwaysLight(v webview2.WebView) {
	time.Sleep(30 * time.Second)
	for {
		v.Dispatch(func() {
			lowMemory(v, false)
			lowMemory(v, true)
		})
		time.Sleep(30 * time.Minute)
	}
}

// 主視窗：縮小，或一分鐘沒用，就用低用量。回來用時馬上恢復
func lightWhenIdle(v webview2.WebView) {
	hwnd, low, used := uintptr(v.Window()), false, time.Now()
	for {
		time.Sleep(300 * time.Millisecond)
		if ok, _, _ := procIsWindow.Call(hwnd); ok == 0 {
			return
		}
		min, _, _ := procIsIconic.Call(hwnd)
		if fg, _, _ := procGetForeground.Call(); fg == hwnd && min == 0 {
			used = time.Now()
		}
		if now := min != 0 || time.Since(used) > time.Minute; now != low {
			low = now
			v.Dispatch(func() { lowMemory(v, now) })
		}
	}
}
