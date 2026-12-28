// 首頁左下角的「清理電腦垃圾」「十三震天響」：兩個都是獨立程式。
// 有裝就直接打開，沒裝就從網站請使用者選資料夾，下載、核對 SHA-256，放好再打開。
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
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

// 4.19 以前固定放在這裡，使用者不容易找到。現在只用來認出以前下載的
func oldAppsDir() string {
	return filepath.Join(os.Getenv("LOCALAPPDATA"), "ZhaiZhaiZai13", "apps")
}

// 使用者選的位置記在登錄檔
func (a otherApp) place() string {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, _ := k.GetStringValue("AppPath_" + a.Key)
	return s
}

func (a otherApp) setPlace(p string) {
	if k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE); err == nil {
		_ = k.SetStringValue("AppPath_"+a.Key, p)
		k.Close()
	}
}

// 選資料夾視窗一開始停在哪：這個程式或另一個程式上次選的，都沒有就下載資料夾
func (a otherApp) startDir() string {
	list := []otherApp{a}
	for _, o := range otherApps {
		list = append(list, o)
	}
	for _, o := range list {
		if p := o.place(); p != "" {
			if st, err := os.Stat(filepath.Dir(p)); err == nil && st.IsDir() {
				return filepath.Dir(p)
			}
		}
	}
	dir, _ := windows.KnownFolderPath(windows.FOLDERID_Downloads, 0)
	return dir
}

// 找這台電腦上的程式：使用者選的位置、以前固定放的位置、開機啟動的位置，再來是桌面、開始功能表、下載資料夾
func (a otherApp) find() string {
	for _, p := range []string{a.place(), filepath.Join(oldAppsDir(), a.Name+".exe")} {
		if p != "" && isFile(p) {
			return p
		}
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

// 下載、核對、放到 dst。say 回報進度
func (a otherApp) get(dst string, say func(string)) bool {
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
	tmp := strings.TrimSuffix(dst, ".exe") + "_下載中.exe"
	out, err := os.Create(tmp)
	if err != nil {
		return false
	}
	h := sha256.New()
	p := &progress{total: r.ContentLength, say: say}
	_, err = io.Copy(io.MultiWriter(out, h, p), r.Body)
	out.Close()
	if err != nil || hex.EncodeToString(h.Sum(nil)) != strings.ToLower(f.SHA256) || !renameRetry(tmp, dst, 25) {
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

// 搬到 dir，回傳要顯示的話
func (a otherApp) move(dir string) string {
	src := a.find()
	if src == "" {
		return "找不到程式，請重新下載"
	}
	dst := filepath.Join(dir, a.Name+".exe")
	if strings.EqualFold(src, dst) {
		return "已經在這個資料夾了"
	}
	if !canWrite(dir) {
		return "這個資料夾不能放檔案，請換一個"
	}
	switch err := moveFile(src, dst); {
	case errors.Is(err, errExists):
		return "那裡已經有同名的檔案，沒有搬"
	case errors.Is(err, windows.ERROR_SHARING_VIOLATION):
		return "程式正在執行，先關掉再搬"
	case err != nil:
		return "搬不過去，檔案還在原本的位置"
	}
	a.setPlace(dst)
	a.fixRun(src, dst)
	_ = os.Remove(oldAppsDir()) // 空了才刪得掉
	return "已搬好"
}

// 有設開機啟動的話，改成新位置
func (a otherApp) fixRun(src, dst string) {
	if a.RunKey == "" {
		return
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	if s, _, err := k.GetStringValue(a.RunKey); err == nil && strings.EqualFold(quotedPath(s), src) {
		rest := strings.TrimPrefix(s, `"`)[len(quotedPath(s)):]
		_ = k.SetStringValue(a.RunKey, `"`+dst+`"`+strings.TrimPrefix(rest, `"`))
	}
}

type appWhere struct {
	Path string `json:"path"`
	Old  bool   `json:"old"` // 還在以前固定放的資料夾
}

func bindOtherApps(v webview2.WebView) {
	hwnd := uintptr(v.Window())
	// 進度和結果用 window.onZZApp(key, 文字, 完成了沒) 回報
	sayTo := func(key string) func(string, bool) {
		return func(msg string, end bool) {
			m, _ := json.Marshal(msg)
			k, _ := json.Marshal(key)
			v.Dispatch(func() { v.Eval(fmt.Sprintf("window.onZZApp&&window.onZZApp(%s,%s,%v)", k, m, end)) })
		}
	}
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
	// 程式在哪裡，沒裝就空白
	_ = v.Bind("zzAppWhere", func(key string) appWhere {
		a, ok := otherApps[key]
		if !ok {
			return appWhere{}
		}
		p := a.find()
		return appWhere{p, p != "" && strings.EqualFold(filepath.Dir(p), oldAppsDir())}
	})
	// 在檔案總管裡指出來
	_ = v.Bind("zzAppShow", func(key string) {
		if a, ok := otherApps[key]; ok {
			if p := a.find(); p != "" {
				_ = windows.ShellExecute(0, utf16("open"), utf16("explorer.exe"), utf16(`/select,"`+p+`"`), nil, windows.SW_SHOWNORMAL)
			}
		}
	})
	_ = v.Bind("zzAppMove", func(key string) {
		a, ok := otherApps[key]
		if !ok {
			return
		}
		say := sayTo(key)
		go func() {
			otherMu.Lock()
			defer otherMu.Unlock()
			dir := pickDir(hwnd, "要把「"+a.Name+"」搬到哪個資料夾", a.startDir())
			if dir == "" {
				say("沒有選資料夾，沒有搬", true)
				return
			}
			say("搬移中…", false)
			say(a.move(dir), true)
		}()
	})
	// 選資料夾、下載後打開
	_ = v.Bind("zzGetApp", func(key string) {
		a, ok := otherApps[key]
		if !ok {
			return
		}
		say := sayTo(key)
		go func() {
			otherMu.Lock()
			defer otherMu.Unlock()
			if a.find() == "" {
				say("請選要放在哪個資料夾", false)
				dir := pickDir(hwnd, "要把「"+a.Name+"」放在哪個資料夾", a.startDir())
				if dir == "" {
					say("沒有選資料夾，已取消", true)
					return
				}
				dst := filepath.Join(dir, a.Name+".exe")
				if !isFile(dst) { // 本來就有同名的就用那份，不蓋掉
					if !canWrite(dir) {
						say("這個資料夾不能放檔案，請換一個", true)
						return
					}
					if !a.get(dst, func(s string) { say(s, false) }) {
						say("下載失敗，請確認網路後再試", true)
						return
					}
				}
				a.setPlace(dst)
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
