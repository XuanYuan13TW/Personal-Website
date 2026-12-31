// 宅十三助手 電腦版
// 開啟時直接載入正式網站，內容永遠和網站同步。
// 加上 --widget 參數會改開「桌面精靈」：右下角的小視窗，放時鐘、碼錶、倒數、行事曆。
package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	siteURL    = "https://xuanyuan13tw.github.io/Personal-Website/"
	siteOrigin = "https://xuanyuan13tw.github.io"
	sitePath   = "/Personal-Website/"
	appTitle   = "宅十三助手"
	widgetTtl  = "宅十三助手 桌面精靈"
	runKey     = `Software\Microsoft\Windows\CurrentVersion\Run`
	runName    = "ZhaiZhaiZai13Widget"

	widgetW    = 300 // 以 96 DPI 計算的寬高，實際會依螢幕縮放
	widgetH    = 540
	widgetFold = 132
	margin     = 12
)

var (
	user32               = windows.NewLazySystemDLL("user32.dll")
	dwmapi               = windows.NewLazySystemDLL("dwmapi.dll")
	procGetWindowLongPtr = user32.NewProc("GetWindowLongPtrW")
	procSetWindowLongPtr = user32.NewProc("SetWindowLongPtrW")
	procSetWindowPos     = user32.NewProc("SetWindowPos")
	procShowWindow       = user32.NewProc("ShowWindow")
	procReleaseCapture   = user32.NewProc("ReleaseCapture")
	procSendMessage      = user32.NewProc("SendMessageW")
	procSystemParamsInfo = user32.NewProc("SystemParametersInfoW")
	procGetDpiForWindow  = user32.NewProc("GetDpiForWindow")
	procGetWindowRect    = user32.NewProc("GetWindowRect")
	procFindWindow       = user32.NewProc("FindWindowW")
	procSetForeground    = user32.NewProc("SetForegroundWindow")
	procFlashWindowEx    = user32.NewProc("FlashWindowEx")
	procDwmSetWindowAttr = dwmapi.NewProc("DwmSetWindowAttribute")
	procSetLayeredAttr   = user32.NewProc("SetLayeredWindowAttributes")
	procIsWindowVisible  = user32.NewProc("IsWindowVisible")
	procRegisterClassEx  = user32.NewProc("RegisterClassExW")
	procCreateWindowEx   = user32.NewProc("CreateWindowExW")
	procDefWindowProc    = user32.NewProc("DefWindowProcW")
	procLoadImage        = user32.NewProc("LoadImageW")
	procCreatePopupMenu  = user32.NewProc("CreatePopupMenu")
	procAppendMenu       = user32.NewProc("AppendMenuW")
	procTrackPopupMenu   = user32.NewProc("TrackPopupMenu")
	procDestroyMenu      = user32.NewProc("DestroyMenu")
	procGetCursorPos     = user32.NewProc("GetCursorPos")
	procPostMessage      = user32.NewProc("PostMessageW")
	procRegisterWinMsg   = user32.NewProc("RegisterWindowMessageW")
	procMonitorFromRect  = user32.NewProc("MonitorFromRect")
	shell32              = windows.NewLazySystemDLL("shell32.dll")
	procShellNotifyIcon  = shell32.NewProc("Shell_NotifyIconW")
)

const (
	wsPopup         = 0x80000000
	wsVisible       = 0x10000000
	wsClipChildren  = 0x02000000
	wsExToolWindow  = 0x00000080
	wsExLayered     = 0x00080000
	wsExTransparent = 0x00000020
	lwaAlpha        = 0x2
	wsExAppWindow   = 0x00040000
	swpNoSize       = 0x0001
	swpNoMove       = 0x0002
	swpNoZOrder     = 0x0004
	swpNoActivate   = 0x0010
	swpFrameChanged = 0x0020
	swHide          = 0
	swMaximize      = 3
	swShowNoActive  = 4
	swRestore       = 9
	wmNcLButtonDown = 0x00A1
	htCaption       = 2
	spiGetWorkArea  = 0x0030
	settingsKey     = `Software\ZhaiZhaiZai13`
)

var (
	gwlStyle      = ^uintptr(15) // -16
	gwlExStyle    = ^uintptr(19) // -20
	hwndTopmost   = ^uintptr(0)  // -1
	hwndNoTopmost = ^uintptr(1)  // -2
)

type rect struct{ Left, Top, Right, Bottom int32 }

// 每個頁面載入前注入：外部連結改用預設瀏覽器開啟，電腦版裡隱藏「電腦版下載」
const linkScript = `
(function () {
  var ORIGIN = "` + siteOrigin + `", PATH = "` + sitePath + `";
  function inSite(u) { return u.origin === ORIGIN && u.pathname.indexOf(PATH) === 0; }
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || a.hasAttribute("download")) return;
    var u; try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return;
    if (!inSite(u)) { e.preventDefault(); window.openExternal(u.href); }
    else if (a.target === "_blank") { e.preventDefault(); location.href = u.href; }
  }, true);
  var rawOpen = window.open;
  window.open = function (url) {
    try {
      var u = new URL(url, location.href);
      if (!inSite(u)) { window.openExternal(u.href); return null; }
      location.href = u.href; return null;
    } catch (err) { return rawOpen.apply(window, arguments); }
  };
  var css = document.createElement("style");
  css.textContent = ".desktop-download{display:none !important}";
  (document.head || document.documentElement).appendChild(css);
})();
`

// 主程式首頁左下角的「開啟桌面精靈」按鈕
const widgetButtonScript = `
(function () {
  function add() {
    var p = location.pathname;
    if (!(p === "` + sitePath + `" || /\/index\.html$/.test(p))) return;
    if (document.getElementById("openWidgetBtn")) return;
    var b = document.createElement("button");
    b.id = "openWidgetBtn"; b.type = "button"; b.textContent = "🧩 開啟桌面精靈";
    b.title = "在桌面右下角開一個小視窗，放時鐘、碼錶、倒數和行事曆";
    b.style.cssText = "position:fixed;left:20px;bottom:24px;z-index:9999;padding:10px 16px;border-radius:999px;" +
      "border:1px solid rgba(245,222,179,.55);background:rgba(6,14,26,.88);color:#F5DEB3;font:700 14px Arial,'Microsoft JhengHei',sans-serif;" +
      "letter-spacing:.06em;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)";
    b.onmouseenter = function () { b.style.background = "#F5DEB3"; b.style.color = "#0D1B2A"; };
    b.onmouseleave = function () { b.style.background = "rgba(6,14,26,.88)"; b.style.color = "#F5DEB3"; };
    b.onclick = function () { window.openWidget(); };
    document.body.appendChild(b);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
})();
`

const offlinePage = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>
body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0D1B2A;color:#fff;
font-family:Arial,"Microsoft JhengHei",sans-serif}
.box{text-align:center;padding:28px 24px;max-width:460px}
h1{color:#F5DEB3;letter-spacing:.1em;margin:0 0 12px;font-size:1.4rem}
p{color:rgba(255,255,255,.65);margin:0 0 20px;font-size:.95rem}
button{background:#F5DEB3;color:#0D1B2A;border:none;border-radius:10px;padding:10px 26px;font-size:1rem;font-weight:700;cursor:pointer;margin:4px}
button:hover{background:#fff0cf}
</style></head><body><div class="box"><h1>連不上網站</h1>
<p>宅十三助手的內容都來自網站，請確認網路連線後再試一次。</p>
<button onclick="this.textContent='連線中…';window.retry()">重新連線</button>
<button id="x" style="display:none" onclick="window.widgetClose()">關閉</button></div>
<script>if(window.widgetClose)document.getElementById("x").style.display="inline-block";</script></body></html>`

const loadingPage = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><style>
html,body{height:100%;margin:0}body{background:#0D1B2A;color:#F5DEB3;font-family:"Microsoft JhengHei",sans-serif;display:flex;align-items:center;justify-content:center}
</style></head><body>載入中…</body></html>`

func online() bool {
	c := &http.Client{Timeout: 8 * time.Second}
	resp, err := c.Head(siteURL)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return resp.StatusCode < 500
}

func utf16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }

func messageBox(text, title string, flags uint32) int32 {
	r, _ := windows.MessageBox(0, utf16(text), utf16(title), flags)
	return r
}

func openInBrowser(u string) {
	// 網址來自網頁，只開網站，不讓它拿來執行檔案或其他程式
	if l := strings.ToLower(u); !strings.HasPrefix(l, "https://") && !strings.HasPrefix(l, "http://") {
		return
	}
	_ = windows.ShellExecute(0, utf16("open"), utf16(u), nil, nil, windows.SW_SHOWNORMAL)
}

func dataDir(sub string) string {
	d := filepath.Join(os.Getenv("LOCALAPPDATA"), "ZhaiZhaiZai13", sub)
	_ = os.MkdirAll(d, 0o755)
	return d
}

func tryView(title string, w, h uint, sub string) webview2.WebView {
	return webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  dataDir(sub),
		WindowOptions: webview2.WindowOptions{
			Title: title, Width: w, Height: h,
			IconId: 2, // rsrc：1 是 manifest，2 是圖示
			Center: true,
		},
	})
}

func newView(title string, w, h uint, sub string) webview2.WebView {
	v := tryView(title, w, h, sub)
	if v == nil {
		r := messageBox("這台電腦缺少 Microsoft Edge WebView2 執行階段，所以無法開啟。\n\n按「確定」前往微軟官網下載安裝（免費），裝好後再開一次就可以了。",
			appTitle, windows.MB_OKCANCEL|windows.MB_ICONWARNING)
		if r == 1 {
			openInBrowser("https://developer.microsoft.com/microsoft-edge/webview2/")
		}
	}
	return v
}

func load(v webview2.WebView, url string) {
	// 網站有離線快取（sw.js）：曾經在有網路時打開過，就算現在沒網路也直接開，用存著的頁面
	page, _, _ := strings.Cut(url, "?") // ? 不能當檔名
	mark := filepath.Join(dataDir(""), "offline_ready_"+filepath.Base(page))
	if page == siteURL {
		mark = filepath.Join(dataDir(""), "offline_ready_main")
	}
	_ = v.Bind("retry", func() {
		go func() {
			ok := online()
			v.Dispatch(func() {
				if ok {
					v.Navigate(url)
					_ = os.WriteFile(mark, []byte("1"), 0o644)
				} else {
					v.SetHtml(offlinePage)
				}
			})
		}()
	})
	if _, err := os.Stat(mark); err == nil {
		v.Navigate(url)
		return
	}
	// 第一次開：先確認連得到網站。在背景確認，網路慢的時候視窗才不會卡住
	v.SetHtml(loadingPage)
	go func() {
		ok := online()
		v.Dispatch(func() {
			if ok {
				v.Navigate(url)
				_ = os.WriteFile(mark, []byte("1"), 0o644)
			} else {
				v.SetHtml(offlinePage)
			}
		})
	}()
}

func startWidgetProcess() {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	_ = exec.Command(exe, "--widget").Start()
}

// ---------- 主程式 ----------

func runMain() {
	url, title, w, h := homeURL(), appTitle, uint(1366), uint(860)
	if u, t := toolArg(); u != "" { // 從桌面精靈打開的工具
		url, title, w, h = u, t, 1100, 780
	}
	v := newView(title, w, h, "")
	if v == nil {
		return
	}
	defer v.Destroy()
	_ = v.Bind("openExternal", func(u string) { openInBrowser(u) })
	_ = v.Bind("openWidget", func() { startWidgetProcess() })
	_ = v.Bind("zzWallState", func() bool { return wallRunning() })
	_ = v.Bind("zzWallToggle", func() bool { return toggleWallpaper() })
	_ = v.Bind("zzWallScreens", func() []screenInfo { return wallScreens() })
	bindOtherApps(v)
	_ = v.Bind("zzWallPick", func(what, ids string) []screenInfo { return setWallScreens(what, ids) })
	if trialPage != "" {
		_ = v.Bind("zzWallLog", func() string { return readWallLog() })
	}
	_ = v.Bind("zzSetLook", func(theme, style string) { saveLook(theme, style) })
	_ = v.Bind("zzBusy", func() bool { return widgetIsBusy() })
	// 主視窗重新啟動，原本最大化就維持最大化
	reopen := func(args ...string) {
		v.Dispatch(func() {
			if z, _, _ := procIsZoomed.Call(uintptr(v.Window())); z != 0 {
				args = append(args, "--max")
			}
			if restartSelf(args...) {
				v.Terminate()
			} else {
				v.Eval(`window.onZZUpdate&&window.onZZUpdate("沒有重新開啟成功，請關掉程式再打開一次")`)
			}
		})
	}
	// 換風格：存起來，主視窗重新啟動。桌面精靈和桌布看到風格變了也會自己重新啟動
	_ = v.Bind("zzRestart", func(theme, style string) {
		saveLook(theme, style)
		reopen("--look")
	})
	_ = v.Bind("zzReopen", func() { reopen() }) // 自動更新好的提示，點了馬上換成新版
	_ = v.Bind("zzSetCounty", func(s string) { setCounty(s) })
	_ = v.Bind("zzUsage", func() usagePage { return readUsage() })
	_ = v.Bind("zzOffGet", func() int64 { return offGet() })
	_ = v.Bind("zzOffSet", func(sec int64) int64 { return offSet(sec) })
	_ = v.Bind("zzOffCancel", func() { offCancel() })
	_ = v.Bind("zzOffInfo", func() offInfo { return offInfoGet() })
	_ = v.Bind("zzOffMode", func(restart bool) bool { return offMode(restart) })
	_ = v.Bind("zzNetProcs", func() NetSnap { return netSnapshot() })
	_ = v.Bind("zzNetElevate", func() bool { return netElevate() })
	_ = v.Bind("zzMon", func(full bool) monSnap { return monRead(full) })
	_ = v.Bind("zzFans", liveFans)
	bindOffice(v)
	_ = v.Bind("zzCpuTemp", func(on bool) bool { return cpuTempSwitch(on) })
	_ = v.Bind("zzCheckUpdate", func() {
		manualUpdate(func(msg string) {
			v.Dispatch(func() { v.Eval("window.onZZUpdate&&window.onZZUpdate(" + fmt.Sprintf("%q", msg) + ")") })
		}, func() { reopen() })
	})
	for _, a := range os.Args[1:] {
		switch a {
		case "--look": // 換風格後重新啟動
			initLook(v)
		case "--max": // 重新啟動前是最大化
			procShowWindow.Call(uintptr(v.Window()), swMaximize)
		}
	}
	v.Init(linkScript)
	v.Init(widgetButtonScript)
	if trialPage != "" {
		v.Init(trialScript())
	}
	load(v, url)
	opened := time.Now()
	go lightWhenIdle(v)
	renewWallpaper()
	if startTrack() {
		go func() {
			time.Sleep(6 * time.Second)
			v.Dispatch(func() {
				v.Eval(toastJS("開始自動記錄程式使用時間，只存在這台電腦。點這裡查看", `location.href="`+siteURL+`tools/app-time/index.html"`))
			})
		}()
	}
	autoUpdate(func() {
		time.Sleep(time.Until(opened.Add(8 * time.Second))) // 剛開啟就更新好時，等網頁載入完再提示
		v.Dispatch(func() {
			v.Eval(toastJS("測試版有新內容，已更新好，點這裡重新開啟", "window.zzReopen()"))
		})
	})
	v.Run()
}

// ---------- 桌面精靈 ----------

func scale(hwnd uintptr, px int) int32 {
	dpi, _, _ := procGetDpiForWindow.Call(hwnd)
	if dpi == 0 {
		dpi = 96
	}
	return int32(px * int(dpi) / 96)
}

func workArea() rect {
	var r rect
	procSystemParamsInfo.Call(spiGetWorkArea, 0, uintptr(unsafe.Pointer(&r)), 0)
	return r
}

// 標題列中間那段有沒有落在任何一個螢幕上（外接螢幕也算），拿掉螢幕後就會回到預設位置
func onScreen(x, y, w int32) bool {
	r := rect{x + w/4, y, x + w*3/4, y + 30}
	m, _, _ := procMonitorFromRect.Call(uintptr(unsafe.Pointer(&r)), 0)
	return m != 0
}

func placeBottomRight(hwnd uintptr, h int) {
	wa := workArea()
	w, hh := scale(hwnd, widgetW), scale(hwnd, h)
	m := scale(hwnd, margin)
	procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(wa.Right-w-m), uintptr(wa.Bottom-hh-m), uintptr(w), uintptr(hh), swpFrameChanged|swpNoActivate)
}

func styleWidget(hwnd uintptr) {
	procShowWindow.Call(hwnd, swHide)
	procSetWindowLongPtr.Call(hwnd, gwlStyle, wsPopup|wsVisible|wsClipChildren)
	ex, _, _ := procGetWindowLongPtr.Call(hwnd, gwlExStyle)
	ex = (ex | wsExToolWindow) &^ wsExAppWindow
	procSetWindowLongPtr.Call(hwnd, gwlExStyle, ex)
	// Windows 11：圓角與淡金色邊框（舊版 Windows 會直接忽略）
	corner := uint32(2)
	procDwmSetWindowAttr.Call(hwnd, 33, uintptr(unsafe.Pointer(&corner)), 4)
	border := uint32(0x00506978)
	procDwmSetWindowAttr.Call(hwnd, 34, uintptr(unsafe.Pointer(&border)), 4)
	placeBottomRight(hwnd, widgetH)
	procShowWindow.Call(hwnd, swShowNoActive)
}

func autoStartEnabled() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	_, _, err = k.GetStringValue(runName)
	return err == nil
}

// 使用者把程式搬到別的資料夾後，開機自動啟動還指著舊位置。舊位置已經沒有檔案時改成現在的位置
func fixAutoStart() {
	if trialPage != "" {
		return
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	exe, err := os.Executable()
	if err != nil {
		return
	}
	for name, arg := range map[string]string{runName: "--widget", wallRunName: "--wallpaper", trackRunName: "--track"} {
		old, _, err := k.GetStringValue(name)
		if err != nil {
			continue
		}
		p := old
		if q := strings.SplitN(old, `"`, 3); len(q) == 3 {
			p = q[1]
		}
		if _, err := os.Stat(p); os.IsNotExist(err) {
			_ = k.SetStringValue(name, `"`+exe+`" `+arg)
		}
	}
}

func setAutoStart(on bool) { setRunKey(runName, "--widget", on) }

// 登入 Windows 後自動啟動：開或關
func setRunKey(name, arg string, on bool) {
	if trialPage != "" {
		return
	}
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	if on {
		exe, _ := os.Executable()
		_ = k.SetStringValue(name, `"`+exe+`" `+arg)
	} else {
		_ = k.DeleteValue(name)
	}
}

// ---------- 桌面精靈設定（存在登錄檔 HKCU\Software\ZhaiZhaiZai13） ----------

type widgetSettings struct {
	Opacity int  `json:"opacity"` // 30～100
	Locked  bool `json:"locked"`  // true = 滑鼠穿透，點不到
	Topmost bool `json:"topmost"`
	Auto    bool `json:"autostart"`
}

func loadSettings() widgetSettings {
	st := widgetSettings{Opacity: 100, Topmost: true}
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err == nil {
		if v, _, e := k.GetIntegerValue("Opacity"); e == nil && v >= 30 && v <= 100 {
			st.Opacity = int(v)
		}
		if v, _, e := k.GetIntegerValue("Locked"); e == nil {
			st.Locked = v == 1
		}
		if v, _, e := k.GetIntegerValue("Topmost"); e == nil {
			st.Topmost = v == 1
		}
		k.Close()
	}
	st.Auto = autoStartEnabled()
	return st
}

func saveSettings(st widgetSettings) {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	b := func(x bool) uint32 {
		if x {
			return 1
		}
		return 0
	}
	_ = k.SetDWordValue("Opacity", uint32(st.Opacity))
	_ = k.SetDWordValue("Locked", b(st.Locked))
	_ = k.SetDWordValue("Topmost", b(st.Topmost))
}

// ---------- 配色與風格 ----------
// 主視窗選的配色和風格存進登錄檔，桌面精靈和桌布看到變了就跟著換

func lookName(s string) bool {
	for _, c := range s {
		if c < 'a' || c > 'z' {
			return false
		}
	}
	return s != "" && len(s) <= 20
}

func saveLook(theme, style string) {
	if !lookName(theme) || !lookName(style) {
		return
	}
	if t, s := readLook(); t == theme && s == style {
		return
	}
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	_ = k.SetStringValue("Look", theme+" "+style)
}

// 還沒存過就回傳兩個空字串
func readLook() (string, string) {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return "", ""
	}
	defer k.Close()
	v, _, err := k.GetStringValue("Look")
	theme, style, ok := strings.Cut(v, " ")
	if err != nil || !ok || !lookName(theme) || !lookName(style) {
		return "", ""
	}
	return theme, style
}

func lookJS(theme, style string) string {
	return fmt.Sprintf(`localStorage.setItem("zzTheme",%q);localStorage.setItem("zzStyle",%q);`, theme, style)
}

// 開啟時先套用存在登錄檔的配色和風格。sessionStorage 記號：只套用一次，之後重新整理不會蓋回舊的
func initLook(v webview2.WebView) (string, string) {
	theme, style := readLook()
	if theme != "" {
		v.Init(`try{if(location.origin==="` + siteOrigin + `"&&!sessionStorage.zzLook){sessionStorage.zzLook=1;` + lookJS(theme, style) + `}}catch(e){}`)
	}
	return theme, style
}

// 桌面精靈和桌布：跟著主視窗，每 3 秒看一次。換風格就重新啟動，只換配色就重新整理
func followLook(v webview2.WebView, restart func()) {
	theme, style := initLook(v)
	go func() {
		for {
			time.Sleep(3 * time.Second)
			t, s := readLook()
			if t == "" || t == theme && s == style {
				continue
			}
			if style != "" && s != style {
				restart()
				return
			}
			theme, style = t, s
			v.Dispatch(func() {
				// 桌布跟主視窗共用資料夾，通常已經自己換好了
				v.Eval(`try{sessionStorage.zzLook=1;if(!(window.ZZTheme&&ZZTheme.current===` + fmt.Sprintf("%q", t) + `)){` + lookJS(t, s) + `(function go(){if(window.zzWidgetBusy&&zzWidgetBusy())setTimeout(go,3000);else location.reload()})()}}catch(e){}`)
			})
		}
	}()
}

// 桌面精靈的碼錶、倒數在用或備註還沒存時留一個系統記號，主視窗看到就不讓人切換風格。程式結束時系統會自動清掉
const widgetBusyName = "ZhaiZhaiZai13WidgetBusy"

var widgetBusyMark windows.Handle

func markWidgetBusy(on bool) {
	if on && widgetBusyMark == 0 {
		widgetBusyMark, _ = windows.CreateMutex(nil, false, utf16(widgetBusyName))
	} else if !on && widgetBusyMark != 0 {
		windows.CloseHandle(widgetBusyMark)
		widgetBusyMark = 0
	}
}

func widgetIsBusy() bool { return marked(widgetBusyName) }

// 有沒有哪個程序正拿著這個系統記號
func marked(name string) bool {
	h, err := windows.OpenMutex(windows.SYNCHRONIZE, false, utf16(name))
	if err != nil {
		return false
	}
	windows.CloseHandle(h)
	return true
}

func savePos(hwnd uintptr) {
	var r rect
	procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	_ = k.SetDWordValue("Right", uint32(r.Right))
	_ = k.SetDWordValue("Bottom", uint32(r.Bottom))
}

// 不透明度與鎖定都靠 WS_EX_LAYERED；100% 且未鎖定時拿掉，維持最一般的視窗
func applyLook(hwnd uintptr, st widgetSettings) {
	ex, _, _ := procGetWindowLongPtr.Call(hwnd, gwlExStyle)
	needLayer := st.Opacity < 100 || st.Locked
	if needLayer {
		ex |= wsExLayered
	} else {
		ex &^= wsExLayered
	}
	if st.Locked {
		ex |= wsExTransparent
	} else {
		ex &^= wsExTransparent
	}
	procSetWindowLongPtr.Call(hwnd, gwlExStyle, ex)
	if needLayer {
		procSetLayeredAttr.Call(hwnd, 0, uintptr(st.Opacity*255/100), lwaAlpha)
	}
	after := hwndNoTopmost
	if st.Topmost {
		after = hwndTopmost
	}
	procSetWindowPos.Call(hwnd, after, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate|swpFrameChanged)
}

// ---------- 右下角通知區圖示 ----------

type notifyIconData struct {
	CbSize           uint32
	HWnd             uintptr
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     uintptr
}

type wndClassEx struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

const (
	wmTray       = 0x8000 + 7 // WM_APP+7
	nimAdd       = 0
	nimModify    = 1
	nimDelete    = 2
	nifMessage   = 1
	nifIcon      = 2
	nifTip       = 4
	nifInfo      = 0x10
	mfString     = 0
	mfChecked    = 0x8
	mfPopup      = 0x10
	mfSeparator  = 0x800
	tpmReturnCmd = 0x100
	tpmRightBtn  = 0x2
	wmLButtonUp  = 0x0202
	wmRButtonUp  = 0x0205

	cmdLock    = 1
	cmdTop     = 2
	cmdShow    = 3
	cmdHome    = 4
	cmdAuto    = 5
	cmdExit    = 6
	cmdOpacity = 100 // 100+30 … 100+100
)

type tray struct {
	msgWnd  uintptr
	nid     notifyIconData
	created uint32
}

func (t *tray) setTip(st widgetSettings) {
	tip := appTitle
	if st.Locked {
		tip += "（桌面精靈已鎖定，按右鍵解鎖）"
	}
	copy(t.nid.SzTip[:], windows.StringToUTF16(tip))
	t.nid.UFlags = nifMessage | nifIcon | nifTip
	procShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

func (t *tray) balloon(title, text string) {
	t.nid.SzInfoTitle = [64]uint16{}
	t.nid.SzInfo = [256]uint16{}
	copy(t.nid.SzInfoTitle[:], windows.StringToUTF16(title))
	copy(t.nid.SzInfo[:], windows.StringToUTF16(text))
	t.nid.UFlags = nifInfo
	procShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

func runWidget() {
	// 只開一個桌面精靈；已經開著就把它叫到前面
	// 自動更新後重新啟動時，等舊的桌面精靈結束
	wait := 0
	for _, a := range os.Args[1:] {
		if a == "--after-update" {
			wait = 50
		}
	}
	mtx, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13WidgetMutex"))
	for ; err == windows.ERROR_ALREADY_EXISTS && wait > 0; wait-- {
		windows.CloseHandle(mtx)
		time.Sleep(200 * time.Millisecond)
		mtx, err = windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13WidgetMutex"))
	}
	if err == windows.ERROR_ALREADY_EXISTS {
		if h, _, _ := procFindWindow.Call(0, uintptr(unsafe.Pointer(utf16(widgetTtl)))); h != 0 {
			procShowWindow.Call(h, swRestore)
			procSetForeground.Call(h)
		}
		return
	}
	// 跟主視窗、桌布共用資料夾：月曆備註、天氣地點、配色都是同一份。開不起來才用自己的資料夾
	v := tryView(widgetTtl, widgetW, widgetH, "")
	shared := v != nil
	if v == nil {
		v = newView(widgetTtl, widgetW, widgetH, "widget")
	}
	if v == nil {
		return
	}
	defer v.Destroy()
	go alwaysLight(v)
	hwnd := uintptr(v.Window())
	styleWidget(hwnd)
	st := loadSettings()

	// 回到上次的位置（只要還在螢幕範圍內）
	if k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE); err == nil {
		rr, _, e1 := k.GetIntegerValue("Right")
		bb, _, e2 := k.GetIntegerValue("Bottom")
		k.Close()
		w, h := scale(hwnd, widgetW), scale(hwnd, widgetH)
		if e1 == nil && e2 == nil && onScreen(int32(rr)-w, int32(bb)-h, w) {
			// 移到縮放比例不同的螢幕後大小會變，所以放兩次
			for i := 0; i < 2; i++ {
				w, h = scale(hwnd, widgetW), scale(hwnd, widgetH)
				procSetWindowPos.Call(hwnd, 0, uintptr(int32(rr)-w), uintptr(int32(bb)-h), uintptr(w), uintptr(h), swpNoZOrder|swpNoActivate)
			}
		}
	}
	applyLook(hwnd, st)

	pushSettings := func() {
		js := fmt.Sprintf("window.onWidgetSettings && window.onWidgetSettings({opacity:%d,locked:%t,topmost:%t,autostart:%t})", st.Opacity, st.Locked, st.Topmost, st.Auto)
		v.Eval(js)
	}
	t := &tray{}
	update := func() {
		saveSettings(st)
		applyLook(hwnd, st)
		t.setTip(st)
		pushSettings()
	}
	toggleShow := func() {
		if vis, _, _ := procIsWindowVisible.Call(hwnd); vis != 0 {
			procShowWindow.Call(hwnd, swHide)
			return
		}
		procShowWindow.Call(hwnd, swShowNoActive)
		procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate) // 沒勾最上層時也先拉到前面
		applyLook(hwnd, st)
	}
	hot := loadHotkeys()
	pushHot := func() {
		if j, err := json.Marshal(hot); err == nil {
			v.Eval("window.onWidgetHot && window.onWidgetHot(" + string(j) + ")")
		}
	}
	setLocked := func(on bool) {
		st.Locked = on
		update()
		if on {
			t.balloon("桌面精靈已鎖定", "現在滑鼠會直接穿過它，點不到。要解鎖，請在右下角通知區的宅十三助手圖示按右鍵。")
		}
	}

	// 隱藏的訊息視窗，負責接收通知區圖示的點擊
	hinst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	taskbarCreated, _, _ := procRegisterWinMsg.Call(uintptr(unsafe.Pointer(utf16("TaskbarCreated"))))
	addIcon := func() {
		ico, _, _ := procLoadImage.Call(hinst, 2, 1, 16, 16, 0)
		t.nid.CbSize = uint32(unsafe.Sizeof(t.nid))
		t.nid.HWnd = t.msgWnd
		t.nid.UID = 1
		t.nid.UFlags = nifMessage | nifIcon | nifTip
		t.nid.UCallbackMessage = wmTray
		t.nid.HIcon = ico
		procShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&t.nid)))
		t.setTip(st)
	}
	showMenu := func() {
		m, _, _ := procCreatePopupMenu.Call()
		sub, _, _ := procCreatePopupMenu.Call()
		chk := func(b bool) uintptr {
			if b {
				return mfChecked
			}
			return 0
		}
		add := func(menu, flags, id uintptr, text string) {
			procAppendMenu.Call(menu, flags, id, uintptr(unsafe.Pointer(utf16(text))))
		}
		for _, o := range []int{100, 90, 80, 70, 60, 50, 40, 30} {
			add(sub, mfString|chk(st.Opacity == o), uintptr(cmdOpacity+o), fmt.Sprintf("%d%%", o))
		}
		keyHint := func(k hotkey) string {
			if k.Key == 0 || !k.OK {
				return ""
			}
			return "\t" + k.Text
		}
		add(m, mfString|chk(st.Locked), cmdLock, "鎖定（滑鼠穿透，點不到）"+keyHint(hot.Lock))
		add(m, mfString|mfPopup, sub, fmt.Sprintf("不透明度（目前 %d%%）", st.Opacity))
		add(m, mfString|chk(st.Topmost), cmdTop, "一直顯示在最上層")
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		if vis != 0 {
			add(m, mfString, cmdShow, "隱藏桌面精靈"+keyHint(hot.Show))
		} else {
			add(m, mfString, cmdShow, "顯示桌面精靈"+keyHint(hot.Show))
		}
		add(m, mfString, cmdHome, "回到右下角")
		// 桌布模式是另一個程序，選單合在這裡，按了再傳過去
		wall := wallHost() != 0
		add(m, mfSeparator, 0, "")
		if wall {
			add(m, mfString, cmdWallLoad, "重新整理桌布")
			add(m, mfSeparator, 0, "")
		}
		add(m, mfString|chk(st.Auto), cmdAuto, "開機時自動開啟桌面精靈")
		if wall {
			add(m, mfString|chk(wallAutoStart()), cmdWallAuto, "開機時自動開啟桌布模式")
		}
		add(m, mfSeparator, 0, "")
		add(m, mfString, cmdExit, "關閉桌面精靈")
		if wall {
			add(m, mfString, cmdWallClose, "關閉桌布模式")
		} else {
			add(m, mfString, cmdWallOpen, "開啟桌布模式")
		}
		var pt struct{ X, Y int32 }
		procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
		procSetForeground.Call(t.msgWnd)
		cmd, _, _ := procTrackPopupMenu.Call(m, tpmReturnCmd|tpmRightBtn, uintptr(pt.X), uintptr(pt.Y), 0, t.msgWnd, 0)
		procPostMessage.Call(t.msgWnd, 0, 0, 0)
		procDestroyMenu.Call(m)
		switch {
		case cmd == cmdLock:
			setLocked(!st.Locked)
		case cmd == cmdTop:
			st.Topmost = !st.Topmost
			update()
		case cmd == cmdShow:
			toggleShow()
		case cmd == cmdHome:
			procShowWindow.Call(hwnd, swShowNoActive)
			placeBottomRight(hwnd, widgetH)
			applyLook(hwnd, st)
			savePos(hwnd)
			v.Eval("window.onWidgetHome && window.onWidgetHome()")
		case cmd == cmdAuto:
			setAutoStart(!st.Auto)
			st.Auto = autoStartEnabled()
			pushSettings()
		case cmd == cmdExit:
			v.Terminate()
		case cmd == cmdWallLoad:
			procPostMessage.Call(wallHost(), wmWallLoad, 0, 0)
		case cmd == cmdWallAuto:
			setWallAutoStart(!wallAutoStart())
		case cmd == cmdWallClose || cmd == cmdWallOpen:
			if (wallHost() != 0) == (cmd == cmdWallClose) { // 選單開著時狀態變了就不動作
				toggleWallpaper()
			}
		case cmd >= cmdOpacity+30 && cmd <= cmdOpacity+100:
			st.Opacity = int(cmd - cmdOpacity)
			update()
		}
	}
	var opened time.Time
	wndProc := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		switch {
		case msg == wmTray:
			switch lp & 0xFFFF {
			case wmLButtonUp:
				if time.Since(opened) > 3*time.Second { // 連點兩下只開一次
					opened = time.Now()
					showMain()
				}
			case wmRButtonUp:
				showMenu()
			}
			return 0
		case msg == wmHotkey:
			switch wp {
			case hotShow:
				toggleShow()
			case hotLock:
				st.Locked = !st.Locked
				update()
			}
			return 0
		case msg == taskbarCreated && taskbarCreated != 0:
			addIcon() // 檔案總管重新啟動後把圖示加回來
			return 0
		}
		r, _, _ := procDefWindowProc.Call(h, msg, wp, lp)
		return r
	})
	wc := wndClassEx{LpfnWndProc: wndProc, HInstance: hinst, LpszClassName: utf16(widgetTrayClass)}
	wc.CbSize = uint32(unsafe.Sizeof(wc))
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	t.msgWnd, _, _ = procCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(widgetTrayClass))), uintptr(unsafe.Pointer(utf16(widgetTrayClass+" "+itoa(appVersion)))), 0, 0, 0, 0, 0, 0, 0, hinst, 0)
	hot.register(t.msgWnd)
	defer hot.release(t.msgWnd)
	addIcon()
	defer procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
	if st.Locked {
		t.balloon("桌面精靈目前是鎖定狀態", "滑鼠會穿過它。要解鎖，請在右下角通知區的宅十三助手圖示按右鍵。")
	}

	_ = v.Bind("openExternal", func(u string) { openInBrowser(u) })
	_ = v.Bind("widgetClose", func() { v.Dispatch(func() { v.Terminate() }) })
	// 碼錶或倒數在用時，網頁會告訴程式先不要重開
	var busy atomic.Bool
	_ = v.Bind("widgetBusy", func(on bool) { busy.Store(on); markWidgetBusy(on) })
	// 重新啟動桌面精靈，碼錶或倒數在用就等用完（最多等一天）
	var once sync.Once
	restart := func(title, text string) {
		for i := 0; busy.Load() && i < 24*60*12; i++ {
			time.Sleep(5 * time.Second)
		}
		once.Do(func() {
			v.Dispatch(func() {
				if title != "" {
					t.balloon(title, text)
				}
				if restartSelf("--widget", "--after-update") {
					v.Terminate()
				}
			})
		})
	}
	autoUpdate(func() {
		restart("宅十三助手已自動更新", "測試版有新內容，桌面精靈會重新開啟。")
	})
	_ = v.Bind("widgetDrag", func() {
		v.Dispatch(func() {
			procReleaseCapture.Call()
			procSendMessage.Call(hwnd, wmNcLButtonDown, htCaption, 0) // 拖曳結束才會返回
			savePos(hwnd)
		})
	})
	_ = v.Bind("widgetTopmost", func(on bool) { v.Dispatch(func() { st.Topmost = on; update() }) })
	_ = v.Bind("widgetFold", func(folded bool) {
		v.Dispatch(func() {
			var r rect
			procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
			h := scale(hwnd, widgetH)
			if folded {
				h = scale(hwnd, widgetFold)
			}
			// 保持下緣位置不動，往上展開或往下收合
			procSetWindowPos.Call(hwnd, 0, uintptr(r.Left), uintptr(r.Bottom-h), uintptr(r.Right-r.Left), uintptr(h), swpNoZOrder|swpNoActivate)
		})
	})
	_ = v.Bind("widgetAlert", func() {
		v.Dispatch(func() {
			// 時間到：暫時拉到最上層並閃爍提醒
			procShowWindow.Call(hwnd, swShowNoActive)
			procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate)
			if !st.Topmost {
				procSetWindowPos.Call(hwnd, hwndNoTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate)
			}
			type flashInfo struct {
				Size    uint32
				Hwnd    uintptr
				Flags   uint32
				Count   uint32
				Timeout uint32
			}
			fi := flashInfo{Hwnd: hwnd, Flags: 3, Count: 6}
			fi.Size = uint32(unsafe.Sizeof(fi))
			procFlashWindowEx.Call(uintptr(unsafe.Pointer(&fi)))
			t.balloon("時間到！", "桌面精靈的倒數計時結束了。")
		})
	})
	_ = v.Bind("widgetGetSettings", func() widgetSettings { return st })
	_ = v.Bind("widgetSetOpacity", func(o int) {
		if o < 30 {
			o = 30
		}
		if o > 100 {
			o = 100
		}
		v.Dispatch(func() { st.Opacity = o; update() })
	})
	_ = v.Bind("widgetSetLocked", func(on bool) { v.Dispatch(func() { setLocked(on) }) })
	_ = v.Bind("widgetOpen", func(path, name string) { openTool(path, name) })
	_ = v.Bind("widgetHotGet", func() { v.Dispatch(pushHot) })
	// 設定新組合時先放掉舊的，不然按下去會先觸發
	_ = v.Bind("widgetHotPause", func(on bool) {
		v.Dispatch(func() {
			if on {
				hot.release(t.msgWnd)
			} else {
				hot.register(t.msgWnd)
			}
			pushHot()
		})
	})
	_ = v.Bind("widgetHotSet", func(id int, mods, key uint32) {
		v.Dispatch(func() {
			if (id == hotShow || id == hotLock) && (key == 0 || hotValid(mods, key)) {
				if key == 0 {
					mods = 0
				}
				k := hot.at(id)
				k.Mods, k.Key = mods, key
				saveHotkey(id, *k)
			}
			hot.register(t.msgWnd)
			pushHot()
		})
	})
	_ = v.Bind("widgetGetAutoStart", func() bool { return autoStartEnabled() })
	_ = v.Bind("widgetSetAutoStart", func(on bool) { setAutoStart(on); st.Auto = autoStartEnabled() })
	v.Init(linkScript)
	if shared {
		v.Init("window.__zzShared=1") // 網頁看到這個才開放寫月曆備註，不然會存在主視窗看不到的地方
	}
	followLook(v, func() { restart("", "") })
	load(v, widgetHome())
	v.Run()
}

// 主視窗右下角的提示，點下去執行 click，30 秒後自己消失
func toastJS(msg, click string) string {
	return `(function(){var d=document.createElement("button");d.type="button";d.onclick=function(){` + click + `};d.textContent=` + fmt.Sprintf("%q", msg) + `;` +
		`d.style.cssText="position:fixed;right:20px;bottom:24px;z-index:99999;padding:12px 18px;border-radius:0;cursor:pointer;background:rgba(6,14,26,.92);color:#F5DEB3;border:1px solid rgba(245,222,179,.5);font:600 15px 'Microsoft JhengHei',sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45)";` +
		`document.body.appendChild(d);setTimeout(function(){d.remove()},30000)})()`
}

func main() {
	for _, a := range os.Args[1:] {
		if a == "--ok" { // 更新前試開新版：開得起來就好
			return
		}
		if v, ok := strings.CutPrefix(a, "--net-enable="); ok { // 網路檢測：系統管理員身分收流量事件
			if pid, err := strconv.ParseUint(v, 10, 32); err == nil {
				runNetEnable(uint32(pid))
			}
			return
		}
		if sid, ok := strings.CutPrefix(a, "--cpu-temp-setup="); ok { // 電腦監控：見 cputemp.go
			runTempSetup(sid)
			return
		}
		if a == "--cpu-temp-remove" {
			runTempRemove()
			return
		}
		if a == "--cpu-temp" {
			runCPUTemp()
			return
		}
	}
	cleanupOldExe()
	fixAutoStart()
	for _, a := range os.Args[1:] {
		if a == "--widget" || a == "/widget" {
			runWidget()
			return
		}
		if a == "--wallpaper" {
			runWallpaper()
			return
		}
		if a == "--track" {
			runTrack()
			return
		}
		if a == dofNoteArg {
			runDayOffNote(strings.Join(os.Args[2:], ""))
			return
		}
		if a == "--off-timer" {
			runOffTimer()
			return
		}
	}
	runMain()
}
