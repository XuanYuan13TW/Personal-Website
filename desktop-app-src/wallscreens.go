// 桌布模式同時放在好幾個螢幕：主程序管一個螢幕和通知區圖示，其他螢幕各開一個 --screen= 程序。
package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

// 桌布目前該在的位置，兩個執行緒都會讀
type rectBox struct {
	mu sync.Mutex
	r  rect
}

func (b *rectBox) get() rect  { b.mu.Lock(); defer b.mu.Unlock(); return b.r }
func (b *rectBox) set(r rect) { b.mu.Lock(); b.r = r; b.mu.Unlock() }

var (
	wallAt        rectBox
	procGetParent = user32.NewProc("GetParent")
)

// 跟主程式共用資料夾：配色、首頁動畫、天氣地點、行事曆備註都一樣
func wallView() webview2.WebView {
	stop := make(chan bool)
	defer close(stop)
	go parkNewWindow(stop)
	for _, dir := range []string{"", "wallpaper"} {
		if v := webview2.NewWithOptions(webview2.WebViewOptions{
			DataPath:      dataDir(dir),
			WindowOptions: webview2.WindowOptions{Title: wallTitle, Width: 800, Height: 600, IconId: 2},
		}); v != nil {
			return v
		}
	}
	return nil
}

// 套件一建立視窗就顯示，WebView2 準備好之前是一塊白的。先移到螢幕外面，貼到桌面時才放回來
func parkNewWindow(stop chan bool) {
	class, title := utf16("webview"), utf16(wallTitle)
	for {
		select {
		case <-stop:
			return
		case <-time.After(3 * time.Millisecond):
		}
		h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(title)))
		var pid uint32
		if h != 0 {
			_, _ = windows.GetWindowThreadProcessId(windows.HWND(h), &pid)
		}
		if pid == windows.GetCurrentProcessId() {
			off := int32(-32000)
			procSetWindowPos.Call(h, 0, uintptr(off), uintptr(off), 0, 0, swpNoSize|swpNoZOrder|swpNoActivate)
			return
		}
	}
}

// 剛登入時檔案總管還沒準備好：前一分鐘每 0.2 秒試一次，不等 keepWall 的 2 秒
func attachSoon(v webview2.WebView, hwnd uintptr) {
	for i := 0; i < 300; i++ {
		time.Sleep(200 * time.Millisecond)
		done := make(chan bool, 1)
		v.Dispatch(func() {
			if vis, _, _ := procIsWindowVisible.Call(hwnd); vis != 0 {
				done <- true
				return
			}
			ok := attachToDesktop(hwnd, wallAt.get())
			if ok {
				procShowWindow.Call(hwnd, swShowNoActive)
				logStart("貼到桌面")
			}
			done <- ok
		})
		select {
		case ok := <-done:
			if ok {
				return
			}
		case <-time.After(5 * time.Second): // 主執行緒正在忙，或程式要結束了
		}
	}
}

// 告訴網頁這個螢幕要放桌布、工具還是都放
func wallScreenJS(l []screenInfo, me string) string {
	s, ok := findScreen(l, me)
	return fmt.Sprintf("window.__zzScreen=%q;window.__zzPic=%v;window.__zzTool=%v;window.zzPlace&&zzPlace();", me, !ok || s.Pic, !ok || s.Tool)
}

// 網頁來要這個螢幕原本的桌布
func bindDeskWall(v webview2.WebView) {
	_ = v.Bind("zzDeskWall", func(had string) deskWall {
		for _, s := range wallScreens() {
			if s.rect() == wallAt.get() {
				return screenDeskWall(s, had)
			}
		}
		return deskWall{Sig: had}
	})
}

// 每 2 秒：核對位置、看有沒有被視窗蓋住，蓋住就暫停。每 6 小時重新載入。
// where 回傳該在的位置和目前的螢幕，回傳 false 就結束這個程序
func keepWall(v webview2.WebView, hwnd uintptr, placed rect, where func() (rect, []screenInfo, bool)) {
	go alwaysLight(v)
	wallAt.set(placed)
	paused, told := false, ""
	loaded := time.Now()
	tries := 0 // 連續幾次貼不好，太多次就改成 30 秒試一次
	for i := 0; ; i++ {
		time.Sleep(2 * time.Second)
		r, list, ok := where()
		if !ok {
			v.Dispatch(func() { v.Terminate() })
			return
		}
		if ok, _, _ := procIsWindow.Call(hwnd); ok == 0 {
			v.Dispatch(func() { v.Terminate() }) // 視窗已經被清掉，結束後由外面重開
			return
		}
		moved := r != placed
		c := desktopCovered(r)
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		if good := inPlace(hwnd, r) && (vis != 0 || c); good {
			if tries > 0 || i == 0 {
				logWall("位置正確 %v", r)
			}
			tries = 0
		} else if moved || tries < 5 || i%15 == 0 {
			// 換了螢幕、接上或拔掉螢幕、改了解析度、被系統的桌布層蓋住，或蓋住了圖示：重新貼到該在的位置
			if moved {
				tries = 0
			}
			tries++
			placed = r
			wallAt.set(r)
			n := tries
			v.Dispatch(func() {
				before := wallState(hwnd)
				done := attachToDesktop(hwnd, r)
				if done {
					procShowWindow.Call(hwnd, swShowNoActive)
				}
				if moved || n == 1 {
					redrawDesktop()
				}
				logWall("貼到 %v 第 %d 次 %v，之前 %s，現在 %s", r, n, done, before, wallState(hwnd))
			})
		}
		// 被蓋住時每 20 秒再說一次：在主視窗換配色會讓桌布重新整理，暫停狀態會不見
		if c != paused || c && i%10 == 0 {
			paused = c
			v.Dispatch(func() { v.Eval(fmt.Sprintf("window.__zzPause=%v", c)) })
		}
		me := ""
		for _, s := range list {
			if s.rect() == r {
				me = s.ID
			}
		}
		// 頁面重新載入後會回到剛開啟時的設定，所以看得到時每 4 秒再說一次
		if js := wallScreenJS(list, me); js != told || !c && i%2 == 0 {
			told = js
			v.Dispatch(func() { v.Eval(js) })
		}
		if !c && time.Since(loaded) > 6*time.Hour {
			loaded = time.Now()
			v.Dispatch(func() { v.Navigate(wallURL()) })
		}
	}
}

// ---------- 其他螢幕的程序 ----------

// 主程序開的其他螢幕，用螢幕代號當鍵
type wallKids struct {
	mu   sync.Mutex
	run  map[string]*exec.Cmd
	next map[string]time.Time // 開不起來時隔 30 秒再試
	end  bool
}

// 讓 want 裡的螢幕各有一個程序，其他的關掉
func (k *wallKids) keep(want []screenInfo) {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.end {
		return
	}
	if k.run == nil {
		k.run, k.next = map[string]*exec.Cmd{}, map[string]time.Time{}
	}
	gone := false
	for id, c := range k.run {
		if _, ok := findScreen(want, id); !ok {
			_ = c.Process.Kill()
			delete(k.run, id)
			delete(k.next, id)
			gone = true
		}
	}
	if gone {
		time.AfterFunc(time.Second, redrawDesktop) // 等視窗消失再請桌面補畫
	}
	for _, s := range want {
		if k.run[s.ID] != nil || time.Now().Before(k.next[s.ID]) {
			continue
		}
		c := exec.Command(exePath, "--wallpaper", "--screen="+s.ID)
		k.next[s.ID] = time.Now().Add(30 * time.Second)
		if c.Start() != nil {
			continue
		}
		k.run[s.ID] = c
		go func(id string) {
			_ = c.Wait()
			k.mu.Lock()
			if k.run[id] == c {
				delete(k.run, id)
			}
			k.mu.Unlock()
		}(s.ID)
	}
}

func (k *wallKids) stop() {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.end = true
	for _, c := range k.run {
		_ = c.Process.Kill()
	}
}

func wallHost() uintptr {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(wallClass))), 0)
	return h
}

func runExtraWall(id string) {
	host := wallHost()
	for i := 0; host == 0 && i < 20; i++ { // 主程序的通知區圖示可能還沒建好
		time.Sleep(500 * time.Millisecond)
		host = wallHost()
	}
	s, ok := findScreen(wallScreens(), id)
	if host == 0 || !ok {
		return
	}
	v := wallView()
	if v == nil {
		return
	}
	defer v.Destroy()
	hwnd := uintptr(v.Window())
	procShowWindow.Call(hwnd, swHide)
	wallAt.set(s.rect())
	darkBack(v)
	if attachToDesktop(hwnd, s.rect()) {
		procShowWindow.Call(hwnd, swShowNoActive)
	} else {
		go attachSoon(v, hwnd)
	}
	go keepWall(v, hwnd, s.rect(), func() (rect, []screenInfo, bool) {
		l := wallScreens()
		now, ok := findScreen(l, id)
		// 主程序關了、換了一個，或這個螢幕不用放了，就結束
		return now.rect(), l, ok && now.On && wallHost() == host
	})
	_ = v.Bind("openExternal", func(u string) {})
	bindDeskWall(v)
	_ = v.Bind("zzMon", func(full bool) monSnap { return monRead(full) })
	v.Init(wallScript)
	v.Init(wallScreenJS(wallScreens(), id))
	if trialPage != "" {
		v.Init(trialScript())
	}
	followLook(v, func() {}) // 換風格時主程序會重開，這裡跟著結束
	load(v, wallURL())
	v.Run()
	redrawDesktop()
}

// ---------- 試用版的診斷紀錄，面板上看得到 ----------

func wallLogPath() string { return filepath.Join(dataDir(""), "wall_trial.log") }

func resetWallLog() {
	if trialPage != "" {
		_ = os.WriteFile(wallLogPath(), nil, 0o644)
		logWall("桌布啟動，版本 %d，桌布 %q，工具 %q", appVersion, savedScreens(wallMonitorKey), savedTools())
	}
}

func logWall(format string, a ...any) {
	if trialPage == "" {
		return
	}
	f, err := os.OpenFile(wallLogPath(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()
	if st, err := f.Stat(); err == nil && st.Size() > 200_000 {
		return
	}
	fmt.Fprintf(f, "%s %d "+format+"\n", append([]any{time.Now().Format("15:04:05"), os.Getpid()}, a...)...)
}

func readWallLog() string {
	b, _ := os.ReadFile(wallLogPath())
	if len(b) > 1500 {
		b = b[len(b)-1500:]
	}
	run := "沒開"
	if h := wallHost(); h != 0 {
		run = itoa(wallVersion(windowTitle(h)))
	}
	return "執行中的桌布版本 " + run + "\n" + string(b)
}

func wallState(hwnd uintptr) string {
	var r rect
	procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	parent, _, _ := procGetParent.Call(hwnd)
	var p rect
	procGetWindowRect.Call(parent, uintptr(unsafe.Pointer(&p)))
	return fmt.Sprintf("%v 被蓋住=%v 蓋住圖示=%v 上層 %s %v", r, buried(hwnd), hidesIcons(hwnd), className(parent), p)
}
