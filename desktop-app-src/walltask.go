// 桌布的開機自動啟動。
// Windows 會故意晚點才開登錄檔 Run 裡的程式，所以另外加一個工作排程，登入時馬上開。
// Run 還是留著：一來當開關（刪掉或在工作管理員停用，排程叫起來的也會自己結束），二來排程被擋下時照舊由 Run 開。
// 兩個都開時，後到的看到互斥鎖就結束。
package main

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	logonArg     = "--logon" // 工作排程開的
	approvedKey  = `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
	wallTaskMark = "WallTask"  // 登錄檔：排程指到哪個檔案。一樣就不用重做
	wallTrialOn  = "WallTrial" // 登錄檔：試用版自己的開關，不動正式版的 Run
)

func hasArg(want string) bool {
	for _, a := range os.Args[1:] {
		if a == want {
			return true
		}
	}
	return false
}

func readSetting(name string) string {
	k, err := registry.OpenKey(registry.CURRENT_USER, settingsKey, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, _ := k.GetStringValue(name)
	return v
}

// v 空白就刪掉
func writeSetting(name, v string) {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, settingsKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	if v == "" {
		_ = k.DeleteValue(name)
	} else {
		_ = k.SetStringValue(name, v)
	}
}

func inRunKey(name string) bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	_, _, err = k.GetStringValue(name)
	return err == nil
}

// 使用者在工作管理員的「啟動應用程式」停用了：第一個位元組是奇數
func startupDisabled(name string) bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	b, _, err := k.GetBinaryValue(name)
	return err == nil && len(b) > 0 && b[0]&1 == 1
}

func wallAutoStart() bool {
	if trialPage != "" {
		return readSetting(wallTrialOn) != ""
	}
	return inRunKey(wallRunName)
}

func setWallAutoStart(on bool) {
	if trialPage != "" {
		v := ""
		if on {
			v = "1"
		}
		writeSetting(wallTrialOn, v)
	} else {
		setRunKey(wallRunName, "--wallpaper", on)
	}
	if on {
		go keepWallTask()
		return
	}
	writeSetting(markName(), "")
	_ = schtasks("/delete", "/f", "/tn", wallTaskName(trialPage != "")).Run()
}

// 排程叫起來時，看使用者現在還要不要開機自動開
func logonAllowed() bool {
	return wallAutoStart() && (trialPage != "" || !startupDisabled(wallRunName))
}

func markName() string {
	if trialPage != "" {
		return wallTaskMark + "Trial"
	}
	return wallTaskMark
}

func mySid() string {
	u, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return ""
	}
	return u.User.Sid.String()
}

// 工作排程的名稱整台電腦共用，加上使用者代號，不同人才不會互相蓋掉
func wallTaskName(trial bool) string {
	n := "ZhaiZhaiZai13Wallpaper"
	if trial {
		n += "Trial"
	}
	return n + "-" + mySid()
}

// 該有排程卻沒有，或檔案搬了家，就建一個。建不起來沒關係，還有 Run
func keepWallTask() {
	if trialPage == "" && readSetting(wallTrialOn) != "" { // 試用結束，收掉試用版的排程
		if schtasks("/delete", "/f", "/tn", wallTaskName(true)).Run() == nil {
			writeSetting(wallTrialOn, "")
			writeSetting(wallTaskMark+"Trial", "")
		}
	}
	mark := "1 " + exePath
	sid := mySid()
	if !wallAutoStart() || readSetting(markName()) == mark || sid == "" {
		return
	}
	f, err := os.CreateTemp("", "zz13wall*.xml")
	if err != nil {
		return
	}
	_, err = f.Write(wallTaskXML(sid, exePath))
	f.Close()
	defer os.Remove(f.Name())
	if err != nil {
		return
	}
	out, err := schtasks("/create", "/f", "/tn", wallTaskName(trialPage != ""), "/xml", f.Name()).CombinedOutput()
	logWall("建立登入排程 %v %x", err == nil, out)
	if err == nil {
		writeSetting(markName(), mark)
	}
}

func wallTaskXML(sid, exe string) []byte {
	esc := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	// Priority 預設是 7，程式和硬碟讀取都會排在別人後面，改成一般的 4。電池供電時也要開，也不能跑三天就被停掉
	return utf16File(`<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
<RegistrationInfo><Description>宅十三助手：登入後馬上打開桌布模式。在宅十三助手關閉桌布模式就會刪掉。</Description></RegistrationInfo>
<Triggers><LogonTrigger><Enabled>true</Enabled><UserId>` + sid + `</UserId></LogonTrigger></Triggers>
<Principals><Principal id="Author"><UserId>` + sid + `</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
<Settings><MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>false</AllowHardTerminate><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>4</Priority><Enabled>true</Enabled></Settings>
<Actions Context="Author"><Exec><Command>"` + esc.Replace(exe) + `"</Command><Arguments>--wallpaper ` + logonArg + `</Arguments><WorkingDirectory>` + esc.Replace(filepath.Dir(exe)) + `</WorkingDirectory></Exec></Actions>
</Task>`)
}

// 工作排程的設定檔要用 UTF-16
func utf16File(s string) []byte {
	u, _ := windows.UTF16FromString(s)
	b := []byte{0xFF, 0xFE}
	for _, c := range u[:len(u)-1] {
		b = binary.LittleEndian.AppendUint16(b, c)
	}
	return b
}

// 試用版紀錄：登入後幾秒。順便記 Windows 幾秒才開 Run 裡的程式（使用時間紀錄是 Run 開的），比得出排程快多少
func logStart(what string) { logWall("登入後 %d 秒：%s", time.Now().Unix()-logonTime(), what) }

func watchRunKey() {
	if trialPage == "" || !hasArg(logonArg) || !inRunKey(trackRunName) {
		return
	}
	for i := 0; i < 600; i++ {
		if marked(trackMutex) {
			logStart("Windows 才打開一般的開機程式")
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
}
