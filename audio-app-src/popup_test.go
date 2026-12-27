package main

import (
	"fmt"
	"os"
	"runtime"
	"testing"
	"time"
	"unsafe"
)

// 假的混音資料，走真的視窗訊息：點選單、拉音量、靜音、捲動、鍵盤
func TestPopup(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	tr := newTray(func() {})
	defer func() { // 視窗類別一個程序只能登記一次，清掉給別的測試用
		tr.remove()
		_, _, _ = procDestroyWin.Call(tr.hwnd)
		for _, c := range []string{trayClass, popupClass} {
			_, _, _ = user32.NewProc("UnregisterClassW").Call(uintptr(unsafe.Pointer(utf16(c))), 0)
		}
	}()
	picked := ""
	tr.pick = func(k string) { picked = k; tr.quick.Now = k }
	tr.quick = quickMenu{Now: "both", Items: []quickItem{{"flat", "原本的聲音", "x"}, {"fps", "槍戰遊戲", "x"}, {"music", "聽歌", "x"}, {"both", "遊戲聽歌兩用", "x"}, {"movie", "看電影", "x"}, {"talk", "追劇、會議", "x"},
		{"s0", "打特戰 A&B", "x"}, {"s1", "自訂 2", ""}, {"s2", "自訂 3", ""}, {"s3", "自訂 4", ""}, {"s4", "自訂 5", ""}}}
	p := tr.pop
	m := mixer{OK: true, Master: mixApp{Vol: .8}, Apps: []mixApp{{"chrome.exe", "Google Chrome", .6, false, .3}, {"d.exe", "Discord", 1, false, .02}, {"g.exe", "Sword of Justice", .35, true, .5}, {"w.exe", "Microsoft Edge WebView2 執行階段", 1, false, 0}, {systemExe, "Windows 提示音", .5, false, 0}}}
	var sets []string
	p.read = func() mixer { return m }
	p.set = func(e string, v float64, mu bool) { sets = append(sets, fmt.Sprint(e, " ", v, " ", mu)) }
	pump := func(d time.Duration) {
		var w winMsg
		for end := time.Now().Add(d); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
			for {
				r, _, _ := user32.NewProc("PeekMessageW").Call(uintptr(unsafe.Pointer(&w)), 0, 0, 0, 1)
				if r == 0 {
					break
				}
				_, _, _ = procDispatchMsg.Call(uintptr(unsafe.Pointer(&w)))
			}
		}
	}
	send := func(msg uint32, wp uintptr, x, y int32) {
		_, _, _ = user32.NewProc("SendMessageW").Call(p.hwnd, uintptr(msg), wp, uintptr(uint32(uint16(x))|uint32(uint16(y))<<16))
	}
	mid := func(r rect) (int32, int32) { return (r.l + r.r) / 2, (r.t + r.b) / 2 }
	last := func() string {
		if len(sets) == 0 {
			return ""
		}
		return sets[len(sets)-1]
	}
	check := func(what string, ok bool, info ...any) {
		t.Helper()
		if !ok {
			t.Error(append([]any{what}, info...)...)
		}
	}
	shot := func(name string) {
		if os.Getenv("ZZ_SHOT") != "" {
			_ = os.WriteFile(`C:\shot_`+name, nil, 0o644) // 外面看到就截圖
			pump(1500 * time.Millisecond)
		}
	}

	p.showAt(1000, 760)
	check("打開", p.hwnd != 0 && len(p.rows) == 6 && p.rows[0].Name == "整台電腦" && p.rows[0].Peak == .3)
	check("知道有開著", tr.popupOpen())
	x, y := p.place()
	check("在螢幕裡", x >= p.work.l && y >= p.work.t && x+p.w <= p.work.r && y+p.h <= p.work.b, x, y, p.w, p.h, p.work)
	r := p.rows[1]
	cx, cy := mid(r.box)
	send(0x200, 0, cx, cy)
	pump(100 * time.Millisecond)
	shot("a")

	// 拉 Chrome 到一半，途中讀到的舊數值不能蓋掉
	_, cy = mid(r.bar)
	send(0x201, 0, r.thumb.l+2, cy)
	send(0x200, 0, (r.bar.l+r.bar.r)/2, cy)
	pump(400 * time.Millisecond)
	check("拉到一半", last() == "chrome.exe 0.5 false" && p.rows[1].Vol == .5, sets)
	send(0x200, 0, 5000, -400)
	send(wmLButtonUp, 0, 5000, -400)
	check("拉出去就是最大", last() == "chrome.exe 1 false" && p.drag == nil && p.hwnd != 0, sets)
	n := len(sets)
	pump(200 * time.Millisecond)
	check("放開後不再送", len(sets) == n, sets)

	// 靜音、取消靜音，拉動會取消靜音
	g := p.rows[3]
	x, y = mid(g.mu)
	send(0x201, 0, x, y)
	send(wmLButtonUp, 0, x, y)
	check("取消靜音", last() == "g.exe 0.35 false", sets)
	d := p.rows[2]
	x, y = mid(d.mu)
	send(0x201, 0, x, y)
	send(wmLButtonUp, 0, x, y)
	check("靜音", last() == "d.exe 1 true", sets)
	_, y = mid(d.bar)
	send(0x201, 0, d.bar.l, y)
	send(wmLButtonUp, 0, d.bar.l, y)
	check("拉到 0 保持靜音", last() == "d.exe 0 true", sets)

	// 選推薦會留著，並換打勾
	x, y = mid(p.items[4].box) // 聽歌
	send(0x201, 0, x, y)
	send(wmLButtonUp, 0, x, y)
	check("選聽歌", picked == "music" && p.hwnd != 0 && p.items[4].on && !p.items[5].on, picked, p.items)
	x, y = mid(p.items[10].box) // 空的自訂
	send(wmLButtonUp, 0, x, y)
	check("空的不動", picked == "music", picked)

	// 鍵盤
	send(0x100, 0x09, 0, 0)
	p.hover = 1001
	send(0x100, 0x25, 0, 0)
	pump(100 * time.Millisecond)
	check("左鍵小聲", last() == "chrome.exe 0.95 false", sets)
	p.hover = -1
	send(0x100, 0x26, 0, 0)
	check("往上到最後一項", p.items[p.hover].id == trayExit)

	// 程式很多時可以捲，關掉的會消失
	for i := range 40 {
		m.Apps = append(m.Apps, mixApp{Exe: fmt.Sprint(i, ".exe"), Name: fmt.Sprint("程式 ", i), Vol: 1})
	}
	pump(400 * time.Millisecond)
	check("不超出螢幕", p.h <= p.work.b-p.work.t && p.shown < len(p.rows), p.h, p.shown)
	send(0x20A, 0xFF880000, 0, 0)
	check("往下捲", p.scroll == 1)
	shot("b")
	for range 60 {
		send(0x20A, 0xFF880000, 0, 0)
	}
	check("捲到底", p.scroll == len(p.rows)-p.shown, p.scroll)
	m.Apps = nil
	pump(400 * time.Millisecond)
	check("剩整台電腦", len(p.rows) == 1 && p.scroll == 0)
	m = mixer{}
	pump(400 * time.Millisecond)
	check("沒喇叭", len(p.rows) == 0 && !p.ok)
	shot("c")
	send(0x06, 0, 0, 0)
	check("點別的地方就收", p.hwnd == 0 && !tr.popupOpen())

	// 左上角、重開、結束
	p.showAt(5, 5)
	x, y = p.place()
	check("左上角也在螢幕裡", x >= p.work.l && y >= p.work.t, x, y)
	send(0x100, 0x1B, 0, 0)
	check("Esc 收", p.hwnd == 0)

	// 反覆開關不漏東西
	gui := func() uintptr {
		r, _, _ := user32.NewProc("GetGuiResources").Call(^uintptr(0), 0)
		return r
	}
	a, t0 := gui(), time.Now()
	for range 4 {
		p.showAt(900, 700)
		pump(20 * time.Millisecond)
		p.close()
	}
	t.Log("開關 4 次", time.Since(t0))
	check("沒有漏繪圖物件", gui() <= a+5, a, gui())
}
