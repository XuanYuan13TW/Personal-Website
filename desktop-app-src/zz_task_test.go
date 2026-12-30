package main

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows/registry"
)

func fw(class, title string) uintptr {
	h, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16(class))), uintptr(unsafe.Pointer(utf16(title))))
	return h
}
func until(sec float64, f func() bool) (float64, bool) {
	t := time.Now()
	for time.Since(t).Seconds() < sec {
		if f() {
			return time.Since(t).Seconds(), true
		}
		time.Sleep(20 * time.Millisecond)
	}
	return sec, false
}
func say(ok bool, a ...any) {
	m := "好 "
	if !ok {
		m = "壞 "
	}
	fmt.Print("ZZ ", m, fmt.Sprintln(a...))
}
func procs() int {
	b, _ := exec.Command("tasklist", "/fi", "imagename eq zzwall.exe", "/nh").Output()
	return strings.Count(string(b), "zzwall.exe")
}
func query() bool { return schtasks("/query", "/tn", wallTaskName(false)).Run() == nil }
func placed() bool {
	h := wallWin()
	v, _, _ := procIsWindowVisible.Call(h)
	p, _, _ := procGetParent.Call(h)
	c := className(p)
	return h != 0 && v != 0 && (c == "Progman" || c == "WorkerW") && !hidesIcons(h) && !buried(h)
}
func wallWin() uintptr {
	if h := fw("webview", wallTitle); h != 0 {
		return h
	}
	p, _, _ := procFindWindow.Call(uintptr(unsafe.Pointer(utf16("Progman"))), 0)
	if h := findEx(p, 0, "webview"); h != 0 {
		return h
	}
	for w := findEx(0, 0, "WorkerW"); w != 0; w = findEx(0, w, "WorkerW") {
		if h := findEx(w, 0, "webview"); h != 0 {
			return h
		}
	}
	return 0
}
func kill() { exec.Command("taskkill", "/f", "/t", "/im", "zzwall.exe").Run(); time.Sleep(2 * time.Second) }

// 用一般使用者跑
func TestUser(t *testing.T) {
	exePath = os.Getenv("ZZ_EXE")
	setRunKey(wallRunName, "--wallpaper", true)
	keepWallTask()
	for _, v := range []string{"sid", "name"} {
		x := string(wallTaskXML(mySid(), exePath))
		if v == "name" {
			n, _ := exec.Command("whoami").Output()
			who := strings.TrimSpace(string(n))
			b := utf16File("")
			_ = b
			u := func(s string) string { return string(utf16File(s)[2:]) }
			x = strings.ReplaceAll(x, u("<UserId>"+mySid()), u("<UserId>"+who))
		}
		os.WriteFile(`C:\zz\x.xml`, []byte(x), 0o644)
		out, err := schtasks("/create", "/f", "/tn", "zzt"+v, "/xml", `C:\zz\x.xml`).CombinedOutput()
		fmt.Println("ZZ 試", v, err, string(out))
		out, err = exec.Command("powershell", "-c", "Register-ScheduledTask -TaskName zzp"+v+" -Xml (Get-Content C:\\zz\\x.xml -Raw)").CombinedOutput()
		fmt.Println("ZZ 試 PS", v, err, strings.ReplaceAll(string(out), "\n", " "))
	}
	say(query(), "一般使用者建得了排程，管理員", elevated())
	setWallAutoStart(false)
	say(!query() && !inRunKey(wallRunName), "一般使用者刪得掉")
}
func elevated() bool { return exec.Command("net", "session").Run() == nil }

func TestAdmin(t *testing.T) {
	exe := os.Getenv("ZZ_EXE")
	exePath = exe
	k, _, _ := registry.CreateKey(registry.CURRENT_USER, runKey, registry.ALL_ACCESS)
	k.SetStringValue(wallRunName, `"`+exe+`" --wallpaper`)
	exec.Command(exe, "--wallpaper").Start()
	s, ok := until(40, placed)
	say(ok, "直接打開，貼到桌面", s)
	_, ok = until(20, query)
	say(ok, "舊使用者更新後自己加排程")
	keep := procs()
	writeSetting(markName(), "")
	keepWallTask()
	time.Sleep(2 * time.Second)
	say(procs() == keep && placed(), "重建排程不影響開著的桌布", keep, procs())
	exec.Command(exe, "--wallpaper").Start()
	schtasks("/run", "/tn", wallTaskName(false)).Run()
	time.Sleep(6 * time.Second)
	say(procs() == keep, "排程和 Run 都開也只有一個", procs())
	kill()
	schtasks("/run", "/tn", wallTaskName(false)).Run()
	s, ok = until(40, placed)
	say(ok, "排程叫起來，貼到桌面", s)
	b, _ := exec.Command("powershell", "-c", "(Get-Process zzwall).PriorityClass").Output()
	say(strings.HasPrefix(string(b), "Normal"), "優先順序", strings.TrimSpace(string(b)))
	kill()
	a, _, _ := registry.CreateKey(registry.CURRENT_USER, approvedKey, registry.ALL_ACCESS)
	a.SetBinaryValue(wallRunName, []byte{3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0})
	schtasks("/run", "/tn", wallTaskName(false)).Run()
	time.Sleep(5 * time.Second)
	say(procs() == 0, "工作管理員停用後，排程不開")
	a.DeleteValue(wallRunName)
	k.DeleteValue(wallRunName)
	schtasks("/run", "/tn", wallTaskName(false)).Run()
	time.Sleep(5 * time.Second)
	say(procs() == 0, "Run 沒了，排程不開")
	k.SetStringValue(wallRunName, `"`+exe+`" --wallpaper`)

	// 模擬剛登入：桌布比檔案總管早開
	w, _ := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`, registry.ALL_ACCESS)
	w.SetDWordValue("AutoRestartShell", 0)
	for i := 0; i < 3; i++ {
		exec.Command("taskkill", "/f", "/im", "explorer.exe").Run()
		time.Sleep(2 * time.Second)
		schtasks("/run", "/tn", wallTaskName(false)).Run()
		time.Sleep(5 * time.Second)
		early := wallWin() != 0
		exec.Command("explorer.exe").Start()
		icons, _ := until(40, func() bool {
			p := findEx(0, 0, "Progman")
			desktopLayers(p)
			return enumIcons != 0
		})
		s, ok = until(40, placed)
		time.Sleep(8 * time.Second)
		say(ok && placed(), "檔案總管比較晚開：圖示好了", icons, "再過", s, "桌布貼好，8 秒後還在", placed(), "早開", early, "程序", procs())
		kill()
	}
	setWallAutoStart(false)
	say(!query(), "關掉就刪排程")
}
