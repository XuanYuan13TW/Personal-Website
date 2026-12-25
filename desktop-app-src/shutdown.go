package main

// 倒數自動關機（cyrus 2026-12-25 要求）
// 關機時間存在登錄檔 OffAt，背景跑一個沒有視窗的 --off-timer 程序倒數，主視窗關掉也照樣進行。
// 最後 60 秒交給 Windows 的 shutdown 指令。倒數程序不在了（登出、重開機）就當成沒有設定。

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"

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

func offCancel() {
	writeOffAt(0)
	winShutdown("/a") // 已經進入最後 60 秒的也收回。沒有在關機時這個指令不會有作用
}

func runOffTimer() {
	m, err := windows.CreateMutex(nil, false, utf16(offMutex))
	if err == windows.ERROR_ALREADY_EXISTS {
		return
	}
	defer windows.CloseHandle(m)
	var s offState
	for {
		at := readOffAt()
		switch s.step(at, time.Now().Unix()) {
		case offEnd:
			if readOffAt() == at { // 沒有人剛好在這時設新的時間
				writeOffAt(0)
			}
			return
		case offAbort:
			winShutdown("/a")
		case offFire:
			left := max(at-time.Now().Unix(), 20)
			winShutdown("/s", "/t", itoa(int(left)), "/c", "宅十三助手：倒數時間到，電腦即將關機。要取消請打開宅十三助手的「倒數關機」。")
		case offWarn:
			mins := itoa(int(at-time.Now().Unix()+30) / 60)
			go func() {
				// 不搶焦點，只蓋在最上面，打遊戲時才不會被切出去
				r := messageBox("再 "+mins+" 分鐘就會自動關機。\n還沒存檔的內容會不見，請先存檔。\n\n按「確定」照常關機，按「取消」就不關機。",
					appTitle, windows.MB_OKCANCEL|windows.MB_ICONWARNING|windows.MB_TOPMOST)
				if r == 2 && readOffAt() == at {
					offCancel()
				}
			}()
		}
		time.Sleep(time.Second)
	}
}
