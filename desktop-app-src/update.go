// 自動更新：開啟時和之後每 6 小時讀網站上的 downloads/version.json，
// 有新版就在背景下載、核對 SHA-256，換掉目前的 exe（舊檔改名 .old，下次啟動刪掉）。
// 主程式下次開啟就是新版。桌面精靈會自己重新啟動成新版。
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"time"

	"golang.org/x/sys/windows"
)

const appVersion = 8 // 每次發布新版 exe 都要加 1，並同步改 downloads/version.json
const appVersionName = "測試版 2.6"

// 最近一次檢查的結果是不是「已經是最新版」
var updLatest bool

const versionURL = siteURL + "downloads/version.json"

type versionInfo struct {
	Windows struct {
		Version int    `json:"version"`
		Name    string `json:"name"`
		URL     string `json:"url"`
		SHA256  string `json:"sha256"`
		Notes   string `json:"notes"`
	} `json:"windows"`
}

func cleanupOldExe() {
	if exe, err := os.Executable(); err == nil {
		_ = os.Remove(exe + ".old")
		_ = os.Remove(exe + ".new")
	}
}

func fileSHA256(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}

// 檢查並套用更新。回傳 true 代表 exe 已換成新版。
func checkUpdate() (bool, string) {
	c := &http.Client{Timeout: 20 * time.Second}
	resp, err := c.Get(versionURL + "?t=" + time.Now().Format("20060102150405"))
	if err != nil {
		return false, ""
	}
	var vi versionInfo
	err = json.NewDecoder(resp.Body).Decode(&vi)
	resp.Body.Close()
	w := vi.Windows
	updLatest = err == nil && w.Version <= appVersion
	if err != nil || w.Version <= appVersion || w.URL == "" || len(w.SHA256) != 64 {
		return false, ""
	}
	exe, err := os.Executable()
	if err != nil {
		return false, ""
	}
	want := strings.ToLower(w.SHA256)

	// 主程式和桌面精靈可能同時在跑，用系統互斥鎖讓同一時間只有一個在換檔
	m, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13UpdateMutex"))
	if err != nil && err != windows.ERROR_ALREADY_EXISTS {
		return false, ""
	}
	defer windows.CloseHandle(m)
	if ev, _ := windows.WaitForSingleObject(m, 10*60*1000); ev != windows.WAIT_OBJECT_0 && ev != windows.WAIT_ABANDONED {
		return false, ""
	}
	defer windows.ReleaseMutex(m)
	if fileSHA256(exe) == want { // 另一個程序已經換好了
		return true, w.Name
	}

	url := w.URL
	if !strings.HasPrefix(url, "http") {
		url = siteURL + strings.TrimPrefix(url, "/")
	}
	dl := &http.Client{Timeout: 10 * time.Minute}
	r, err := dl.Get(url)
	if err != nil {
		return false, ""
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return false, ""
	}
	tmp := exe + ".new"
	f, err := os.Create(tmp)
	if err != nil {
		return false, "" // 資料夾沒有寫入權限（例如放在 Program Files）
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h), r.Body)
	f.Close()
	if err != nil || hex.EncodeToString(h.Sum(nil)) != want {
		os.Remove(tmp)
		return false, ""
	}
	// Windows 允許把執行中的 exe 改名，但不能直接覆蓋
	_ = os.Remove(exe + ".old")
	if err := os.Rename(exe, exe+".old"); err != nil {
		os.Remove(tmp)
		return false, ""
	}
	if err := os.Rename(tmp, exe); err != nil {
		_ = os.Rename(exe+".old", exe)
		return false, ""
	}
	return true, w.Name
}

// 背景定期檢查，有更新時呼叫 onUpdated
func autoUpdate(onUpdated func(name string)) {
	go func() {
		time.Sleep(15 * time.Second) // 不要拖慢啟動
		for {
			if ok, name := checkUpdate(); ok {
				onUpdated(name)
				return
			}
			time.Sleep(6 * time.Hour)
		}
	}()
}

func restartSelf(args ...string) {
	if exe, err := os.Executable(); err == nil {
		_ = exec.Command(exe, args...).Start()
	}
}

// 「一鍵更新軟體」：馬上檢查，有新版就換檔並重新開啟
func manualUpdate(say func(msg string), restart func()) {
	say("檢查更新中…")
	go func() {
		updLatest = false
		ok, name := checkUpdate()
		switch {
		case ok:
			say("已更新到 " + name + "，馬上重新開啟")
			time.Sleep(1500 * time.Millisecond)
			restart()
		case updLatest:
			say("已經是最新版 " + appVersionName)
		default:
			say("更新失敗，請確認網路，或程式所在資料夾可以寫入")
		}
	}()
}
