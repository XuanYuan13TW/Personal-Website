package main

// 倒數自動關機（作者 2026-12-25 要求），2026-12-29 起能選重新啟動，還有程式開著就不動作
// 關機時間存在登錄檔 OffAt，背景跑一個沒有視窗的 --off-timer 程序倒數，主視窗關掉也照樣進行。
// 最後 60 秒交給 Windows 的 shutdown 指令。倒數程序不在了（登出、重開機）就當成沒有設定。

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	offMutex = "ZhaiZhaiZai13OffTimer"
	offMin   = 60
	offMax   = 24 * 3600
)

func readOffAt() int64 {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return 0
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("OffAt")
	if err != nil {
		return 0
	}
	return int64(v)
}

func writeOffAt(at int64) bool {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	return k.SetQWordValue("OffAt", uint64(at)) == nil
}

// 時間到要重新啟動還是關機
func offRestart() bool { return trackNum("OffRestart") == 1 }

func offWord(restart bool) string {
	if restart {
		return "重新啟動"
	}
	return "關機"
}

func offRunning() bool { return marked(offMutex) }

func winShutdown(args ...string) {
	c := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "shutdown.exe"), args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	_ = c.Run()
}

// 頁面用：關機時間（秒），0 是沒有在倒數
func offGet() int64 {
	if !offRunning() {
		return 0
	}
	return readOffAt()
}

// 頁面用：幾秒後關機。回傳關機時間，0 是沒有設定成功
func offSet(sec int64) int64 {
	at := time.Now().Unix() + min(max(sec, offMin), offMax)
	if !writeOffAt(at) {
		return 0
	}
	if !offRunning() {
		restartSelf("--off-timer")
		for i := 0; i < 50 && !offRunning(); i++ {
			time.Sleep(100 * time.Millisecond)
		}
	}
	return offGet()
}

type offInfo struct {
	At      int64    `json:"at"`
	Restart bool     `json:"restart"`
	Open    []string `json:"open"` // 還開著的程式
}

func offInfoGet() offInfo { return offInfo{offGet(), offRestart(), openPrograms()} }

// 頁面用：選關機或重新啟動，倒數中也能換
func offMode(restart bool) bool {
	v := uint32(0)
	if restart {
		v = 1
	}
	return setTrackNum("OffRestart", v)
}

var openMu sync.Mutex

// 還開著的程式名稱，不重複。看的是有視窗的，縮小的也算，只在右下角圖示的不算。
// 宅十三自己不算。檔案總管的資料夾視窗也不算，但正在複製檔案時要算
func openPrograms() []string { return openList(false) }

// handed 是已經交給 Windows 關機了。Windows 自己會跳關機通知，每一版由不同的系統程式顯示，
// 所以這時不算 Windows 資料夾裡的程式，不然會被自己的通知擋下來
func openList(handed bool) []string {
	openMu.Lock()
	defer openMu.Unlock()
	self, _ := os.Executable()
	self = strings.ToLower(filepath.Base(self))
	sys := strings.ToLower(os.Getenv("SystemRoot")) + `\`
	out, seen := []string{}, map[string]bool{"": true, self: true}
	for _, h := range taskWindows() { // 工作列上看得到的才算，使用者才關得掉
		exe, path, _ := windowExe(h, nil)
		if seen[exe] || strings.HasPrefix(exe, "宅十三助手") {
			continue
		}
		if handed && strings.HasPrefix(strings.ToLower(path), sys) {
			continue
		}
		name := strings.TrimSuffix(exe, ".exe")
		if exe == "explorer.exe" {
			if className(h) != "OperationStatusWindow" {
				continue
			}
			name = "檔案總管（正在處理檔案）"
		} else if t := fileTitle(path); t != "" {
			name = t
		}
		seen[exe] = true
		out = append(out, name)
	}
	return out
}

func offCancel() {
	writeOffAt(0)
	winShutdown("/a") // 已經進入最後 60 秒的也收回。沒有在關機時這個指令不會有作用
}

const offWarnTitle, offBlockTitle = "宅十三助手 倒數提醒", "宅十三助手"

func runOffTimer() {
	m, err := windows.CreateMutex(nil, false, utf16(offMutex))
	if err == windows.ERROR_ALREADY_EXISTS {
		return
	}
	defer windows.CloseHandle(m)
	var s offState
	var asking chan bool // 「請先關閉所有程式」的視窗還開著，true 是按了重試
	open := func() bool { return len(openList(s.fired)) > 0 }
	for {
		at := readOffAt()
		if asking != nil {
			select {
			case again := <-asking:
				asking = nil
				if again && at == 0 { // 這段時間沒有另外設定新的倒數
					if open() {
						asking = askClose()
					} else {
						at = time.Now().Unix() + 20
						writeOffAt(at)
					}
				}
			default:
			}
			if at == 0 && asking != nil {
				time.Sleep(200 * time.Millisecond)
				continue
			}
		}
		switch s.step(at, time.Now().Unix(), open) {
		case offEnd:
			if readOffAt() == at { // 沒有人剛好在這時設新的時間
				writeOffAt(0)
			}
			if asking == nil {
				return
			}
		case offAbort:
			winShutdown("/a")
		case offBlock:
			if readOffAt() == at {
				writeOffAt(0)
			}
			closeBox(offWarnTitle)
			if asking == nil {
				asking = askClose()
			}
		case offFire:
			how, word := "/s", offWord(offRestart())
			if offRestart() {
				how = "/r"
			}
			left := max(at-time.Now().Unix(), 20)
			winShutdown(how, "/t", itoa(int(left)), "/c", "宅十三助手：倒數時間到，電腦即將"+word+"。要取消請打開宅十三助手的「倒數關機」。")
		case offWarn:
			mins, word := itoa(int(at-time.Now().Unix()+30)/60), offWord(offRestart())
			text := "再 " + mins + " 分鐘就會自動" + word + "。\n請先存檔，並關閉所有程式。時間到還有程式開著，就不會" + word + "。"
			if l := openPrograms(); len(l) > 0 {
				text += "\n\n現在開著：" + joinNames(l)
			}
			go func() {
				// 不搶焦點，只蓋在最上面，打遊戲時才不會被切出去
				r := messageBox(text+"\n\n按「確定」照常"+word+"，按「取消」就不"+word+"。",
					offWarnTitle, windows.MB_OKCANCEL|windows.MB_ICONWARNING|windows.MB_TOPMOST)
				if r == 2 && readOffAt() == at {
					offCancel()
				}
			}()
		}
		time.Sleep(time.Second)
	}
}

func joinNames(l []string) string {
	if len(l) > 8 {
		return strings.Join(l[:8], "、") + "，還有 " + itoa(len(l)-8) + " 個"
	}
	return strings.Join(l, "、")
}

// 時間到了還有程式開著：不關機，請使用者先關閉
func askClose() chan bool {
	word := offWord(offRestart())
	text := "為了您的檔案和電腦著想，請先關閉所有程式再關機或重新啟動。\n\n還開著：" + joinNames(openPrograms()) +
		"\n\n關閉後按「重試」就會" + word + "，按「取消」就不" + word + "。"
	c := make(chan bool, 1)
	go func() {
		c <- messageBox(text, offBlockTitle, windows.MB_RETRYCANCEL|windows.MB_ICONWARNING|windows.MB_TOPMOST) == 4 // IDRETRY
	}()
	return c
}

// 關掉還留著的提示視窗
func closeBox(title string) {
	if h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("#32770"))), uintptr(unsafe.Pointer(utf16(title)))); h != 0 {
		procPostMessage.Call(h, 0x10, 0, 0) // WM_CLOSE
	}
}
