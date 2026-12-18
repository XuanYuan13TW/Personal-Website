// 宅宅仔十三 電腦版
// 開啟時直接載入正式網站，內容永遠和網站同步。
package main

import (
	"net/http"
	"os"
	"path/filepath"
	"time"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const (
	siteURL    = "https://XuanYuan13TW.github.io/Personal-Website/"
	siteOrigin = "https://XuanYuan13TW.github.io"
	sitePath   = "/Personal-Website/"
	appTitle   = "宅宅仔十三"
)

// 每個頁面載入前注入：外部連結改用預設瀏覽器開啟，並隱藏網站上的「電腦版下載」
const initScript = `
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

const offlinePage = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>
body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0D1B2A;color:#fff;
font-family:Arial,"Microsoft JhengHei",sans-serif}
.box{text-align:center;padding:40px 48px;border:1px solid rgba(245,222,179,.25);border-radius:18px;background:#0a1628}
h1{color:#F5DEB3;letter-spacing:.1em;margin:0 0 12px;font-size:1.6rem}
p{color:rgba(255,255,255,.65);margin:0 0 24px}
button{background:#F5DEB3;color:#0D1B2A;border:none;border-radius:10px;padding:12px 30px;font-size:1rem;font-weight:700;cursor:pointer}
button:hover{background:#fff0cf}
</style></head><body><div class="box"><h1>連不上網站</h1>
<p>宅宅仔十三電腦版的內容都來自網站，請確認網路連線後再試一次。</p>
<button onclick="this.textContent='連線中…';window.retry()">重新連線</button></div></body></html>`

func online() bool {
	c := &http.Client{Timeout: 8 * time.Second}
	resp, err := c.Head(siteURL)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return resp.StatusCode < 500
}

func messageBox(text, title string, flags uint32) int32 {
	t, _ := windows.UTF16PtrFromString(text)
	c, _ := windows.UTF16PtrFromString(title)
	r, _ := windows.MessageBox(0, t, c, flags)
	return r
}

func openInBrowser(u string) {
	verb, _ := windows.UTF16PtrFromString("open")
	target, _ := windows.UTF16PtrFromString(u)
	_ = windows.ShellExecute(0, verb, target, nil, nil, windows.SW_SHOWNORMAL)
}

func main() {
	dataDir := filepath.Join(os.Getenv("LOCALAPPDATA"), "ZhaiZhaiZai13")
	_ = os.MkdirAll(dataDir, 0o755)

	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		DataPath:  dataDir,
		WindowOptions: webview2.WindowOptions{
			Title:  appTitle,
			Width:  1366,
			Height: 860,
			IconId: 2, // rsrc：1 是 manifest，2 是圖示
			Center: true,
		},
	})
	if w == nil {
		r := messageBox("這台電腦缺少 Microsoft Edge WebView2 執行階段，所以無法開啟。\n\n按「確定」前往微軟官網下載安裝（免費），裝好後再開一次就可以了。",
			appTitle, windows.MB_OKCANCEL|windows.MB_ICONWARNING)
		if r == 1 {
			openInBrowser("https://developer.microsoft.com/microsoft-edge/webview2/")
		}
		return
	}
	defer w.Destroy()

	_ = w.Bind("openExternal", func(u string) {
		openInBrowser(u)
	})
	_ = w.Bind("retry", func() {
		go func() {
			ok := online()
			w.Dispatch(func() {
				if ok {
					w.Navigate(siteURL)
				} else {
					w.SetHtml(offlinePage)
				}
			})
		}()
	})
	w.Init(initScript)

	if online() {
		w.Navigate(siteURL)
	} else {
		w.SetHtml(offlinePage)
	}
	w.Run()
}
