// 自動更新：開啟時和之後每 6 小時讀網站上的 downloads/version.json，
// 有新版就在背景下載、核對 SHA-256，換掉目前的 exe（舊檔改名 .old，下次啟動刪掉）。
// 主程式下次開啟就是新版。桌面精靈和桌布發現 exe 被換掉，一分鐘內會自己重新啟動成新版。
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

const appVersion = 22 // 每次發布新版 exe 都要加 1，並同步改 downloads/version.json
const appVersionName = "測試版 4.0"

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
	exe, err := os.Executable()
	if err != nil {
		return
	}
	_ = os.Remove(exe + ".new")
	go func() {
		// 舊版可能還有程序沒關完（桌面精靈、桌布），刪不掉就晚點再試
		for _, wait := range []time.Duration{0, 10 * time.Second, 2 * time.Minute, 10 * time.Minute, 30 * time.Minute} {
			time.Sleep(wait)
			left := false
			for _, old := range oldNames(exe) {
				if err := os.Remove(old); err != nil && !os.IsNotExist(err) {
					left = true
				}
			}
			if !left {
				return
			}
		}
	}()
}

// 換下來的舊檔可用的名稱。前一個還被舊版程序佔用時，改用下一個
func oldNames(exe string) []string {
	names := []string{exe + ".old"}
	for i := 2; i <= 9; i++ {
		names = append(names, exe+".old"+itoa(i))
	}
	return names
}

// 用 tmp 換掉 exe。Windows 允許把執行中的 exe 改名，但不能直接覆蓋或刪除
func swapExe(exe, tmp string) bool {
	for _, old := range oldNames(exe) {
		if os.Rename(exe, old) != nil {
			continue
		}
		if os.Rename(tmp, exe) == nil {
			return true
		}
		_ = os.Rename(old, exe)
		break
	}
	_ = os.Remove(tmp)
	return false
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
	if !swapExe(exe, tmp) {
		return false, ""
	}
	return true, w.Name
}

// 背景定期檢查，有更新時呼叫 onUpdated。
// 每分鐘看一次 exe 的修改時間，別的程序（例如主程式的一鍵更新）換過檔也算更新
func autoUpdate(onUpdated func()) {
	exe, _ := os.Executable()
	start, _ := os.Stat(exe)
	go func() {
		time.Sleep(15 * time.Second) // 不要拖慢啟動
		for i := 0; ; i++ {
			now, err := os.Stat(exe)
			swapped := err == nil && start != nil && (now.Size() != start.Size() || !now.ModTime().Equal(start.ModTime()))
			if !swapped && i%360 == 0 {
				swapped, _ = checkUpdate()
			}
			if swapped {
				onUpdated()
				return
			}
			time.Sleep(time.Minute)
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
		ok, _ := checkUpdate()
		switch {
		case ok:
			say("測試版有新內容，已更新，馬上重新開啟")
			time.Sleep(1500 * time.Millisecond)
			restart()
		case updLatest:
			say("目前已是最新內容")
		default:
			say("更新失敗，請確認網路，或程式所在資料夾可以寫入")
		}
	}()
}
