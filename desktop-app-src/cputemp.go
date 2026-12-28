package main

// CPU 溫度（作者 2026-12-28 選「加按鈕，想看的人自己裝」）
// Windows 沒有開放 CPU 溫度，只能透過驅動程式讀處理器的暫存器。用 PawnIO：有簽章、開源，風扇控制軟體也用它。
//
// 使用者按「開啟 CPU 溫度」後，--cpu-temp-setup 以系統管理員身分做一次：
//   1. 把這個 exe 複製到 Program Files。之後以管理員執行的是那一份，一般程式改不到它
//   2. 沒裝過 PawnIO 才下載安裝，先核對雜湊
//   3. 建立排程工作，之後開啟時不會再跳出同意視窗
// 有人在看監控時，一般權限的程式請排程把 --cpu-temp 跑起來。它把溫度放在共用記憶體，沒人看 20 秒就自己結束。
// 它只寫不讀：一般程式只能看數字，不能指揮它做事。

import (
	"crypto/sha256"
	_ "embed"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	pawnURL     = "https://github.com/namazso/PawnIO.Setup/releases/download/2.2.0/PawnIO_setup.exe"
	pawnSHA     = "1f519a22e47187f70a1379a48ca604981c4fcf694f4e65b734aaa74a9fba3032"
	pawnKey     = `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO`
	tempTask    = `ZhaiZhaiZai13\CpuTemp`
	tempExe     = "cputemp.exe"
	tempShmName = `Local\ZhaiZhaiZai13CpuTemp1`
	tempWant    = "ZhaiZhaiZai13MonWant" // 有人在看監控時拿著這個記號
)

//go:embed pawnio/IntelMSR.bin
var pawnIntel []byte

//go:embed pawnio/AMDFamily17.bin
var pawnAMD []byte

type tempState struct {
	State string `json:"state"` // off 沒開、working 安裝中、starting 等第一筆、on 有溫度、fail 失敗
	Why   string `json:"why"`
}

// 共用記憶體，每個欄位都用原子讀寫
type tempShm struct {
	alive uint64 // 最後一次更新的時間（秒）
	temp  uint64 // 0.1 度，0 是讀不到
	watt  uint64 // 0.1 瓦，0 是讀不到
	fail  uint64 // 1 驅動打不開、2 模組載入失敗、3 讀不到溫度
}

func tempDir() string {
	d, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0)
	if err != nil {
		return ""
	}
	return filepath.Join(d, "ZhaiZhaiZai13")
}

func statusFile() string { return filepath.Join(tempDir(), "status.txt") }

// ---------- 一般權限這邊 ----------

func askCPUTemp() windows.Handle {
	h, _ := windows.CreateMutex(nil, false, utf16(tempWant))
	return h
}

var (
	tempView    *tempShm
	tempRunAt   time.Time
	tempFirstAt time.Time
)

func openTempShm() *tempShm {
	h, _, _ := kernel32.NewProc("OpenFileMappingW").Call(windows.FILE_MAP_READ, 0, uintptr(unsafe.Pointer(utf16(tempShmName))))
	if h == 0 {
		return nil
	}
	defer windows.CloseHandle(windows.Handle(h)) // 對應好之後不需要這個代號
	p, err := windows.MapViewOfFile(windows.Handle(h), windows.FILE_MAP_READ, 0, 0, unsafe.Sizeof(tempShm{}))
	if err != nil || p == 0 {
		return nil
	}
	return *(**tempShm)(unsafe.Pointer(&p))
}

func closeTempShm() {
	if tempView != nil {
		_ = windows.UnmapViewOfFile(uintptr(unsafe.Pointer(tempView)))
		tempView = nil
	}
}

func readCPUTemp() (temp, watt *int, st tempState) {
	b, err := os.ReadFile(statusFile())
	if err != nil {
		closeTempShm()
		return nil, nil, tempState{State: "off"}
	}
	switch s := string(b); {
	case s == "working":
		if fi, err := os.Stat(statusFile()); err == nil && time.Since(fi.ModTime()) > 5*time.Minute {
			return nil, nil, tempState{"fail", "安裝沒有完成"}
		}
		return nil, nil, tempState{State: "working"}
	case s != "ok":
		return nil, nil, tempState{"fail", s}
	}
	if tempView == nil {
		tempView = openTempShm()
	}
	if tempView != nil && secSince(nowSec(), atomic.LoadUint64(&tempView.alive)) <= 10 {
		tempFirstAt = time.Time{}
		if f := atomic.LoadUint64(&tempView.fail); f != 0 {
			return nil, nil, tempState{"fail", map[uint64]string{1: "驅動沒有啟動，重新開機後再試一次", 2: "這顆 CPU 不支援", 3: "這顆 CPU 沒有回報溫度"}[f]}
		}
		if v := atomic.LoadUint64(&tempView.temp); v != 0 {
			temp = num(float64(v) / 10)
		}
		if v := atomic.LoadUint64(&tempView.watt); v != 0 {
			watt = num(float64(v) / 10)
		}
		return temp, watt, tempState{State: "on"}
	}
	// 小程式沒在跑，請排程開。舊的共用記憶體放掉，下次重新開
	closeTempShm()
	if tempFirstAt.IsZero() {
		tempFirstAt = time.Now()
	}
	if time.Since(tempRunAt) > 30*time.Second {
		tempRunAt = time.Now()
		_ = schtasks("/run", "/tn", tempTask).Start()
	}
	if time.Since(tempFirstAt) > 40*time.Second {
		return nil, nil, tempState{"fail", "讀溫度的小程式沒有啟動"}
	}
	return nil, nil, tempState{State: "starting"}
}

func schtasks(args ...string) *exec.Cmd {
	return hidden(filepath.Join(sysDir(), "schtasks.exe"), args...)
}

func sysDir() string { d, _ := windows.GetSystemDirectory(); return d }

func hidden(exe string, args ...string) *exec.Cmd {
	c := exec.Command(exe, args...)
	c.SysProcAttr = &windows.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	return c
}

// 網頁按「開啟」或「移除」。回傳 false 是使用者在系統的同意視窗按了否
func cpuTempSwitch(on bool) bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	arg := "--cpu-temp-remove"
	if on {
		u, err := windows.GetCurrentProcessToken().GetTokenUser()
		if err != nil {
			return false
		}
		arg = "--cpu-temp-setup=" + u.User.Sid.String()
	}
	tempRunAt, tempFirstAt = time.Time{}, time.Time{}
	return windows.ShellExecute(0, utf16("runas"), utf16(exe), utf16(arg), nil, windows.SW_HIDE) == nil
}

// ---------- 系統管理員：安裝和移除 ----------

func pawnInstalled() bool {
	for _, view := range []uint32{registry.WOW64_64KEY, registry.WOW64_32KEY} {
		if k, err := registry.OpenKey(registry.LOCAL_MACHINE, pawnKey, registry.QUERY_VALUE|view); err == nil {
			k.Close()
			return true
		}
	}
	return false
}

func runTempSetup(sid string) {
	if !windows.GetCurrentProcessToken().IsElevated() {
		return
	}
	if _, err := windows.StringToSid(sid); err != nil {
		return
	}
	if err := os.MkdirAll(tempDir(), 0o755); err != nil {
		return
	}
	say := func(s string) { _ = os.WriteFile(statusFile(), []byte(s), 0o644) }
	say("working")
	if err := setupTemp(sid); err != nil {
		say(err.Error())
		return
	}
	say("ok")
	_ = schtasks("/run", "/tn", tempTask).Run()
}

func setupTemp(sid string) error {
	_ = schtasks("/end", "/tn", tempTask).Run() // 舊的還在跑，檔案換不掉
	me, err := os.Executable()
	if err != nil {
		return err
	}
	target := filepath.Join(tempDir(), tempExe)
	for i := 0; ; i++ {
		if err = copyFile(me, target); err == nil {
			break
		}
		if i == 10 {
			return fmt.Errorf("程式複製不過去")
		}
		time.Sleep(500 * time.Millisecond)
	}
	if !pawnInstalled() {
		setup := filepath.Join(tempDir(), "PawnIO_setup.exe")
		if err := fetchPawn(setup); err != nil {
			return err
		}
		if err := hidden(setup, "-install", "-silent").Run(); err != nil && !pawnInstalled() {
			return fmt.Errorf("驅動安裝失敗")
		}
		// 記下是我們裝的，移除時才一起移除。別的軟體裝的不能動
		_ = os.WriteFile(filepath.Join(tempDir(), "pawnio_installed_here"), nil, 0o644)
	}
	file := filepath.Join(tempDir(), "task.xml")
	if err := os.WriteFile(file, taskXML(sid, target), 0o644); err != nil {
		return err
	}
	defer os.Remove(file)
	if err := schtasks("/create", "/f", "/tn", tempTask, "/xml", file).Run(); err != nil {
		return fmt.Errorf("排程工作建立失敗")
	}
	return nil
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if e := out.Close(); err == nil {
		err = e
	}
	return err
}

// 下載到一般程式改不到的資料夾，雜湊對了才會執行
func fetchPawn(to string) error {
	c := &http.Client{Timeout: 3 * time.Minute}
	r, err := c.Get(pawnURL)
	if err != nil {
		return fmt.Errorf("驅動下載失敗，請檢查網路")
	}
	defer r.Body.Close()
	b, err := io.ReadAll(io.LimitReader(r.Body, 50<<20))
	if err != nil || r.StatusCode != 200 {
		return fmt.Errorf("驅動下載失敗，請檢查網路")
	}
	if sum := sha256.Sum256(b); hex.EncodeToString(sum[:]) != pawnSHA {
		return fmt.Errorf("下載的驅動跟原版不同，已停止安裝")
	}
	return os.WriteFile(to, b, 0o644)
}

func taskXML(sid, exe string) []byte {
	s := `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
<RegistrationInfo><Description>宅十三助手讀 CPU 溫度。有人在看監控時才執行。</Description></RegistrationInfo>
<Principals><Principal id="Author"><UserId>` + sid + `</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>true</AllowHardTerminate><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Enabled>true</Enabled></Settings>
<Actions Context="Author"><Exec><Command>` + strings.ReplaceAll(exe, "&", "&amp;") + `</Command><Arguments>--cpu-temp</Arguments></Exec></Actions>
</Task>`
	u, _ := windows.UTF16FromString(s)
	b := []byte{0xFF, 0xFE}
	for _, c := range u[:len(u)-1] {
		b = binary.LittleEndian.AppendUint16(b, c)
	}
	return b
}

func runTempRemove() {
	if !windows.GetCurrentProcessToken().IsElevated() {
		return
	}
	_ = schtasks("/end", "/tn", tempTask).Run()
	_ = schtasks("/delete", "/f", "/tn", tempTask).Run()
	setup := filepath.Join(tempDir(), "PawnIO_setup.exe")
	if _, err := os.Stat(filepath.Join(tempDir(), "pawnio_installed_here")); err == nil {
		_ = hidden(setup, "-uninstall", "-silent").Run()
	}
	// 只刪自己放的檔案。小程式剛結束，檔案可能還鎖著一下
	for i := 0; i < 10; i++ {
		left := false
		for _, f := range []string{"status.txt", "pawnio_installed_here", "task.xml", "PawnIO_setup.exe", tempExe} {
			if err := os.Remove(filepath.Join(tempDir(), f)); err != nil && !os.IsNotExist(err) {
				left = true
			}
		}
		if !left {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	_ = os.Remove(tempDir())
}

// ---------- 系統管理員：讀溫度 ----------

type pawn windows.Handle

func openPawn(module []byte) (pawn, uint64) {
	h, err := windows.CreateFile(utf16(`\\?\GLOBALROOT\Device\PawnIO`), windows.GENERIC_READ|windows.GENERIC_WRITE,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return 0, 1
	}
	var n uint32
	if windows.DeviceIoControl(h, 41394<<16|0x821<<2, &module[0], uint32(len(module)), nil, 0, &n, nil) != nil {
		windows.CloseHandle(h)
		return 0, 2
	}
	return pawn(h), 0
}

func (p pawn) call(fn string, arg uint64) (uint64, bool) {
	in := make([]byte, 40) // 前 32 位元組是函式名稱
	copy(in[:31], fn)
	binary.LittleEndian.PutUint64(in[32:], arg)
	out := make([]byte, 8)
	var n uint32
	err := windows.DeviceIoControl(windows.Handle(p), 41394<<16|0x841<<2, &in[0], uint32(len(in)), &out[0], 8, &n, nil)
	return binary.LittleEndian.Uint64(out), err == nil && n == 8
}

func (p pawn) msr(reg uint64) uint64 { v, _ := p.call("ioctl_read_msr", reg); return v }

func sharedWith(sddl string) *windows.SecurityAttributes {
	sd, err := windows.SecurityDescriptorFromString(sddl)
	if err != nil {
		return nil
	}
	sa := &windows.SecurityAttributes{SecurityDescriptor: sd}
	sa.Length = uint32(unsafe.Sizeof(*sa))
	return sa
}

func runCPUTemp() {
	runtime.LockOSThread() // 系統記號要由同一個執行緒拿和放
	size := uint32(unsafe.Sizeof(tempShm{}))
	// 系統管理員能寫，登入的使用者只能讀
	h, err := windows.CreateFileMapping(windows.InvalidHandle, sharedWith("D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GR;;;IU)"), windows.PAGE_READWRITE, 0, size, utf16(tempShmName))
	if h == 0 {
		return
	}
	_ = err
	addr, err := windows.MapViewOfFile(h, windows.FILE_MAP_READ|windows.FILE_MAP_WRITE, 0, 0, uintptr(size))
	if err != nil {
		return
	}
	shm := *(**tempShm)(unsafe.Pointer(&addr))
	atomic.StoreUint64(&shm.temp, 0)
	atomic.StoreUint64(&shm.watt, 0)
	atomic.StoreUint64(&shm.fail, 0)

	name := cpuName()
	amd := regText(`HARDWARE\DESCRIPTION\System\CentralProcessor\0`, "VendorIdentifier") == "AuthenticAMD"
	module, unitReg, energyReg := pawnIntel, uint64(0x606), uint64(0x611)
	if amd {
		module, unitReg, energyReg = pawnAMD, 0xC0010299, 0xC001029B
	}
	p, fail := openPawn(module)
	var pci windows.Handle
	if amd { // 其他監控軟體也會讀同一組暫存器，約好用這個記號輪流
		pci, _ = windows.CreateMutex(sharedWith("D:(A;;GA;;;WD)"), false, utf16(`Global\Access_PCI`))
	}
	read := func() (float64, bool) {
		if !amd {
			return intelTemp(p.msr(0x1B1), p.msr(0x1A2))
		}
		if pci != 0 {
			if ev, _ := windows.WaitForSingleObject(pci, 200); ev != windows.WAIT_OBJECT_0 && ev != windows.WAIT_ABANDONED {
				return 0, false
			}
			defer windows.ReleaseMutex(pci)
		}
		v, ok := p.call("ioctl_read_smn", 0x59800)
		if !ok {
			return 0, false
		}
		return amdTemp(uint32(v), name)
	}
	store := func(to *uint64, v float64, ok bool) {
		if !ok {
			v = 0
		}
		atomic.StoreUint64(to, uint64(math.Round(v*10)))
	}
	var unit, last uint64
	var lastAt time.Time
	seen := time.Now()
	misses := 0
	for time.Since(seen) < 20*time.Second {
		if marked(tempWant) {
			seen = time.Now()
		}
		if fail == 0 {
			t, ok := read()
			if ok {
				misses = 0
			} else {
				misses++
			}
			if ok || misses > 3 { // 偶爾一次被別的軟體占用，先留著上一個數字
				store(&shm.temp, t, ok)
			}
			if unit == 0 {
				unit = p.msr(unitReg)
			}
			e, now := p.msr(energyReg), time.Now()
			if !lastAt.IsZero() {
				w, ok := watts(unit, last, e, now.Sub(lastAt).Seconds())
				store(&shm.watt, w, ok)
			}
			last, lastAt = e, now
		}
		if fail != 0 {
			atomic.StoreUint64(&shm.fail, fail)
		} else if misses > 3 {
			atomic.StoreUint64(&shm.fail, 3)
		} else {
			atomic.StoreUint64(&shm.fail, 0)
		}
		atomic.StoreUint64(&shm.alive, nowSec())
		time.Sleep(monStep)
	}
}
