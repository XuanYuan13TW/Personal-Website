// 自動更新：每次開啟時和之後每 6 小時讀網站上的 downloads/version.json，
// 有新版就在背景下載、核對 SHA-256，換掉目前的 exe（舊檔改名 .old 並隱藏，下次啟動刪掉）。
// 主程式會提示點一下重新開啟，不點的話下次開啟就是新版。桌面精靈和桌布發現 exe 被換掉，一分鐘內會自己重新啟動成新版。
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"golang.org/x/sys/windows"
)

const appVersion = 28 // 每次發布新版 exe 都要加 1，並同步改 downloads/version.json
const appVersionName = "測試版 4.6"

// checkUpdate 的結果
const (
	updFail   = iota // 連不上，或換檔失敗
	updLatest        // 已經是最新版
	updDone          // exe 已換成新版，重新開啟就生效
)

// 程式啟動時 exe 的位置和樣子，用來看檔案後來有沒有被換過
var exePath, _ = os.Executable()
var startExe = statExe()

func statExe() os.FileInfo {
	st, err := os.Stat(exePath)
	if err != nil {
		return nil
	}
	return st
}

func exeSwapped() bool {
	now := statExe()
	return now != nil && startExe != nil && (now.Size() != startExe.Size() || !now.ModTime().Equal(startExe.ModTime()))
}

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
			_ = windows.SetFileAttributes(utf16(old), windows.FILE_ATTRIBUTE_HIDDEN) // 不讓人看到一個怪檔案
			return true
		}
		_ = os.Rename(old, exe)
		break
	}
	_ = os.Remove(tmp)
	return false
}

// 新的 exe 不見了（例如被防毒軟體移走）：把最近換下來的舊檔放回去，才不會沒有程式開
func restoreExe() {
	if _, err := os.Stat(exePath); !os.IsNotExist(err) {
		return
	}
	last, at := "", time.Time{}
	for _, old := range oldNames(exePath) {
		if st, err := os.Stat(old); err == nil && st.ModTime().After(at) {
			last, at = old, st.ModTime()
		}
	}
	if last != "" && os.Rename(last, exePath) == nil {
		_ = windows.SetFileAttributes(utf16(exePath), windows.FILE_ATTRIBUTE_NORMAL)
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

// 檢查並套用更新
func checkUpdate() int {
	c := &http.Client{Timeout: 20 * time.Second}
	resp, err := c.Get(versionURL + "?t=" + time.Now().Format("20060102150405"))
	if err != nil {
		return updFail
	}
	var vi versionInfo
	err = json.NewDecoder(resp.Body).Decode(&vi)
	resp.Body.Close()
	w := vi.Windows
	if err == nil && w.Version > 0 && w.Version <= appVersion {
		return updLatest
	}
	if err != nil || w.URL == "" || len(w.SHA256) != 64 {
		return updFail
	}
	exe, err := os.Executable()
	if err != nil {
		return updFail
	}
	want := strings.ToLower(w.SHA256)

	// 主程式和桌面精靈可能同時在跑，用系統互斥鎖讓同一時間只有一個在換檔。
	// 互斥鎖認執行緒，下載途中換了執行緒會放不開鎖，別的程序就要等滿 10 分鐘，所以固定在同一條
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	m, err := windows.CreateMutex(nil, false, utf16("ZhaiZhaiZai13UpdateMutex"))
	if err != nil && err != windows.ERROR_ALREADY_EXISTS {
		return updFail
	}
	defer windows.CloseHandle(m)
	if ev, _ := windows.WaitForSingleObject(m, 10*60*1000); ev != windows.WAIT_OBJECT_0 && ev != windows.WAIT_ABANDONED {
		return updFail
	}
	defer windows.ReleaseMutex(m)
	if fileSHA256(exe) == want {
		if exeSwapped() { // 另一個程序已經換好了
			return updDone
		}
		return updLatest // 正在跑的就是這個檔，不要一直重新開啟
	}

	url := w.URL
	if !strings.HasPrefix(url, "http") {
		url = siteURL + strings.TrimPrefix(url, "/")
	}
	dl := &http.Client{Timeout: 10 * time.Minute}
	r, err := dl.Get(url)
	if err != nil {
		return updFail
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return updFail
	}
	tmp := exe + ".new"
	f, err := os.Create(tmp)
	if err != nil {
		return updFail // 資料夾沒有寫入權限（例如放在 Program Files）
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h), r.Body)
	f.Close()
	if err != nil || hex.EncodeToString(h.Sum(nil)) != want {
		os.Remove(tmp)
		return updFail
	}
	if !swapExe(exe, tmp) {
		return updFail
	}
	return updDone
}

// 每次開啟都馬上檢查一次，之後每 6 小時一次，有更新時呼叫 onUpdated。
// 每分鐘看一次 exe 有沒有被換掉，別的程序（例如主程式的一鍵更新）換過檔也算更新
func autoUpdate(onUpdated func()) {
	go func() {
		next, fails := 0, 0
		for m := 0; ; m++ {
			restoreExe()
			done := exeSwapped()
			if !done && m >= next {
				switch checkUpdate() {
				case updDone:
					done = true
				case updLatest:
					next, fails = m+360, 0
				default: // 例如剛開機網路還沒通：隔 1、2、4… 分鐘再試，最久一小時一次
					next = m + min(1<<fails, 60)
					fails = min(fails+1, 6)
				}
			}
			if done {
				onUpdated()
				return
			}
			time.Sleep(time.Minute)
		}
	}()
}

// 再開一個自己。開不起來回傳 false，這時目前的程式不要關
func restartSelf(args ...string) bool {
	if exec.Command(exePath, args...).Start() == nil {
		return true
	}
	restoreExe()
	return false
}

// 「一鍵更新軟體」：馬上檢查，有新版就換檔並重新開啟
func manualUpdate(say func(msg string), restart func()) {
	say("檢查更新中…")
	go func() {
		switch checkUpdate() {
		case updDone:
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
