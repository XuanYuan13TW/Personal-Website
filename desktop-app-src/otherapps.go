// 首頁左下角的「清理電腦垃圾」「十三震天響」：兩個都是獨立程式。
// 有裝就直接打開，沒裝就從網站下載、核對 SHA-256，放進自己的資料夾再打開。
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

type otherApp struct {
	Name   string // 檔名，不含 .exe
	JSON   string // 下載資訊放在哪個檔
	Key    string // 那個檔裡的欄位
	RunKey string // 有設「開機時啟動」時，登錄檔裡的名稱
}

var otherApps = map[string]otherApp{
	"cleaner": {"垃圾清理工具", "downloads/tools.json", "pcCleaner", ""},
	"audio":   {"十三震天響", "downloads/version.json", "audio", "ZhaiZhaiZai13Audio"},
}

var (
	otherMu   sync.Mutex // 同一時間只下載一個
	clsidLink = windows.GUID{Data1: 0x00021401, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidLink   = windows.GUID{Data1: 0x000214F9, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidFile   = windows.GUID{Data1: 0x0000010B, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
)

func isFile(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.Mode().IsRegular()
}

func (a otherApp) home() string { return filepath.Join(dataDir("apps"), a.Name+".exe") }

// 找這台電腦上的程式：我們下載的那份、開機啟動的位置，再來是桌面、開始功能表、下載資料夾
func (a otherApp) find() string {
	if isFile(a.home()) {
		return a.home()
	}
	if a.RunKey != "" {
		if k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE); err == nil {
			s, _, _ := k.GetStringValue(a.RunKey)
			k.Close()
			if p := quotedPath(s); isFile(p) {
				return p
			}
		}
	}
	for _, id := range []*windows.KNOWNFOLDERID{windows.FOLDERID_Desktop, windows.FOLDERID_PublicDesktop, windows.FOLDERID_Programs, windows.FOLDERID_Downloads} {
		dir, err := windows.KnownFolderPath(id, 0)
		if err != nil {
			continue
		}
		list, _ := os.ReadDir(dir)
		for _, e := range list {
			p := filepath.Join(dir, e.Name())
			switch matchApp(e.Name(), a.Name) {
			case ".exe":
				if isFile(p) {
					return p
				}
			case ".lnk": // 捷徑要看它指到的檔案還在不在，名稱也要對
				if t := linkTarget(p); isFile(t) && matchApp(filepath.Base(t), a.Name) == ".exe" {
					return t
				}
			}
		}
	}
	return ""
}

// 捷徑指到哪個檔案
func linkTarget(lnk string) string {
	defer comThread()()
	var self unsafe.Pointer
	hr, _, _ := procCoCreate.Call(uintptr(unsafe.Pointer(&clsidLink)), 0, 1, uintptr(unsafe.Pointer(&iidLink)), uintptr(unsafe.Pointer(&self)))
	if int32(hr) < 0 || self == nil {
		return ""
	}
	link := *(**[21]uintptr)(self)
	defer comCall(self, link[2])
	var file unsafe.Pointer
	if comCall(self, link[0], uintptr(unsafe.Pointer(&iidFile)), uintptr(unsafe.Pointer(&file))) < 0 || file == nil {
		return ""
	}
	pf := *(**[9]uintptr)(file)
	defer comCall(file, pf[2])
	if comCall(file, pf[5], uintptr(unsafe.Pointer(utf16(lnk))), 0) < 0 { // IPersistFile::Load
		return ""
	}
	buf := make([]uint16, 1024)
	if comCall(self, link[3], uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), 0, 0) < 0 { // IShellLinkW::GetPath
		return ""
	}
	return windows.UTF16ToString(buf)
}

// 打開程式。需要系統管理員權限的會由 Windows 自己詢問
func openExe(p string) string {
	err := windows.ShellExecute(0, utf16("open"), utf16(p), nil, utf16(filepath.Dir(p)), windows.SW_SHOWNORMAL)
	switch err {
	case nil:
		return "opened"
	case windows.ERROR_CANCELLED:
		return "cancel"
	}
	return "fail"
}

type otherFile struct {
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
}

// 下載、核對、放好。say 回報進度
func (a otherApp) get(say func(string)) bool {
	c := &http.Client{Timeout: 20 * time.Second}
	r, err := c.Get(siteURL + a.JSON + "?t=" + time.Now().Format("20060102150405"))
	if err != nil {
		return false
	}
	all := map[string]json.RawMessage{}
	err = json.NewDecoder(r.Body).Decode(&all)
	r.Body.Close()
	var f otherFile
	if err != nil || json.Unmarshal(all[a.Key], &f) != nil || f.URL == "" || len(f.SHA256) != 64 {
		return false
	}
	r, err = (&http.Client{Timeout: 10 * time.Minute}).Get(siteURL + strings.TrimPrefix(f.URL, "/"))
	if err != nil {
		return false
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return false
	}
	tmp := strings.TrimSuffix(a.home(), ".exe") + "_下載中.exe"
	out, err := os.Create(tmp)
	if err != nil {
		return false
	}
	h := sha256.New()
	p := &progress{total: r.ContentLength, say: say}
	_, err = io.Copy(io.MultiWriter(out, h, p), r.Body)
	out.Close()
	if err != nil || hex.EncodeToString(h.Sum(nil)) != strings.ToLower(f.SHA256) || !renameRetry(tmp, a.home(), 25) {
		_ = os.Remove(tmp)
		return false
	}
	return true
}

type progress struct {
	total, done int64
	last        int64
	say         func(string)
}

func (p *progress) Write(b []byte) (int, error) {
	p.done += int64(len(b))
	if p.total > 0 {
		if n := p.done * 100 / p.total; n != p.last {
			p.last = n
			p.say(fmt.Sprintf("下載中 %d%%", n))
		}
	}
	return len(b), nil
}

func bindOtherApps(v webview2.WebView) {
	// 有裝就打開：opened、cancel（沒給權限）、fail，沒裝回 missing
	_ = v.Bind("zzOpenApp", func(key string) string {
		a, ok := otherApps[key]
		if !ok {
			return "fail"
		}
		if p := a.find(); p != "" {
			return openExe(p)
		}
		return "missing"
	})
	// 下載後打開，進度和結果用 window.onZZApp(key, 文字, 完成了沒) 回報
	_ = v.Bind("zzGetApp", func(key string) {
		a, ok := otherApps[key]
		if !ok {
			return
		}
		say := func(msg string, end bool) {
			m, _ := json.Marshal(msg)
			k, _ := json.Marshal(key)
			v.Dispatch(func() { v.Eval(fmt.Sprintf("window.onZZApp&&window.onZZApp(%s,%s,%v)", k, m, end)) })
		}
		go func() {
			otherMu.Lock()
			defer otherMu.Unlock()
			if a.find() == "" && !a.get(func(s string) { say(s, false) }) {
				say("下載失敗，請確認網路後再試", true)
				return
			}
			switch p := a.find(); {
			case p == "": // 剛放好就不見，通常是防毒軟體移走
				say("被擋下來了，可能是防毒軟體", true)
			case openExe(p) == "fail":
				say("打不開，可能被防毒軟體擋下來", true)
			default:
				say("已安裝，正在打開", true)
			}
		}()
	})
}
