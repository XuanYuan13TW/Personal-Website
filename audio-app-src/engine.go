// 跟音效引擎 Equalizer APO 有關的事：狀態、安裝、寫設定、還原、移除。
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	// 換新版時兩行一起改，雜湊值要自己下載官方檔案算
	apoURL  = "https://downloads.sourceforge.net/project/equalizerapo/1.4.2/EqualizerAPO-x64-1.4.2.exe"
	apoSHA  = "7403be7427bbe1936a40dded082829b6e217fc4f5990fee5cba501f0ae055afa"
	apoKey  = `SOFTWARE\EqualizerAPO`
	dynName = "zz13dyn.dll"
	micName = "zz13mic.dll"
	ownFile = "zz13-audio.txt"
	bakFile = "config.zz13-backup.txt"
	ownConf = "# 由十三震天響接手。原本的內容備份在 " + bakFile + "\r\nInclude: " + ownFile + "\r\n"

	// Equalizer APO 掛在裝置上時，裝置的登錄檔會出現這兩個編號其中之一
	apoPre    = "{eacd2258-fcac-4ff4-b36d-419e924a6d79}"
	apoPost   = "{ec1cc9ce-faed-4822-828a-82a81a6f018f}"
	mmKey     = `SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\`
	fxOffName = "{1da5d803-d492-4edd-8c23-e0c0ffee7f0e},5"
)

type state struct {
	Supported  bool     `json:"supported"`
	Engine     bool     `json:"engine"`     // Equalizer APO 裝好了
	Dyn        bool     `json:"dyn"`        // 音量拉平的元件裝好了
	Foreign    bool     `json:"foreign"`    // 使用者自己寫過設定，還沒同意接手
	CanRestore bool     `json:"canRestore"` // 有備份能還原
	Device     string   `json:"device"`     // 現在用的喇叭或耳機
	Attached   bool     `json:"attached"`   // 引擎有掛在這個裝置上
	FxOff      bool     `json:"fxOff"`      // Windows 把這個裝置的音效處理關掉
	Busy       bool     `json:"busy"`
	Step       string   `json:"step"` // download、ask、wait（等使用者勾喇叭）、part、remove
	Pct        int      `json:"pct"`
	Err        string   `json:"err"`
	Ver        string   `json:"ver"`
	Mic        micState `json:"mic"`
}

var job struct { // 正在進行的安裝或移除
	sync.Mutex
	busy bool
	step string
	pct  int
	err  string
}

func setJob(f func()) { job.Lock(); f(); job.Unlock() }

func apoPath(name string) string {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, apoKey, registry.QUERY_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, err := k.GetStringValue(name)
	if err != nil {
		return ""
	}
	return s
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func engineDir() string {
	d := apoPath("InstallPath")
	if d == "" || !exists(filepath.Join(d, "EqualizerAPO.dll")) {
		return ""
	}
	return d
}

func configDir() string {
	if c := apoPath("ConfigPath"); c != "" {
		return c
	}
	if d := engineDir(); d != "" {
		return filepath.Join(d, "config")
	}
	return ""
}

// 放進音效引擎的元件
var parts = map[string][]byte{dynName: dynDLL, micName: micDLL}

func partReady(dir, name string) bool {
	b, err := os.ReadFile(filepath.Join(dir, "VSTPlugins", name))
	return err == nil && bytes.Equal(b, parts[name])
}

func readState() state {
	job.Lock()
	s := state{Busy: job.busy, Step: job.step, Pct: job.pct, Err: job.err}
	job.Unlock()
	s.Ver = appVersionName
	if trial != "" {
		s.Ver = strings.Replace(s.Ver, "測試版", "試用版", 1)
	}
	s.Supported = nativeX64()
	dir := engineDir()
	s.Engine = dir != ""
	if s.Engine {
		s.Dyn = partReady(dir, dynName)
		s.Mic.Part = partReady(dir, micName)
		s.Foreign = isForeign()
		s.CanRestore = isHooked() && exists(filepath.Join(configDir(), bakFile))
	}
	if id := defaultDevice(eRender); id != "" {
		s.Device, s.Attached, s.FxOff = deviceInfo("Render", id)
	}
	if id := defaultDevice(eCapture); id != "" {
		s.Mic.Device, s.Mic.Attached, s.Mic.FxOff = deviceInfo("Capture", id)
	}
	s.Mic.On, s.Mic.Err = micStatus()
	return s
}

// ARM 版 Windows 的音訊服務載不進 x64 的元件
func nativeX64() bool {
	var proc, native uint16
	if err := windows.IsWow64Process2(windows.CurrentProcess(), &proc, &native); err != nil {
		return runtime.GOARCH == "amd64" // Windows 10 1511 以前沒有這個函式，也沒有 ARM 版
	}
	return native == 0x8664
}

// 裝置名稱、引擎有沒有掛上、音效處理有沒有被關掉
func deviceInfo(kind, id string) (name string, attached, fxOff bool) {
	str := func(sub, val string) string {
		k, err := registry.OpenKey(registry.LOCAL_MACHINE, mmKey+kind+`\`+id+sub, registry.QUERY_VALUE|registry.WOW64_64KEY)
		if err != nil {
			return ""
		}
		defer k.Close()
		s, _, _ := k.GetStringValue(val)
		return s
	}
	name = str(`\Properties`, "{a45c254e-df1c-4efd-8020-67d146a850e0},2")
	if d := str(`\Properties`, "{b3f8fa53-0004-438e-9003-51a46e139bfc},6"); d != "" {
		if name != "" {
			name += "（" + d + "）"
		} else {
			name = d
		}
	}
	if name == "" {
		name = "目前的裝置"
	}
	for _, n := range []string{"1", "2", "5", "6", "7"} {
		g := strings.ToLower(str(`\FxProperties`, "{d04e05a6-594b-4fb6-a80d-01af5eed7d1d},"+n))
		if g == apoPre || g == apoPost {
			attached = true
		}
	}
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, mmKey+kind+`\`+id+`\FxProperties`, registry.QUERY_VALUE|registry.WOW64_64KEY); err == nil {
		n, _, err := k.GetIntegerValue(fxOffName)
		fxOff = err == nil && n != 0
		k.Close()
	}
	return
}

/* ---------- 設定檔 ---------- */

func normalize(b []byte) string {
	return strings.Join(strings.Fields(strings.TrimPrefix(string(b), "\ufeff")), " ")
}

// Equalizer APO 剛裝好時附的範例設定，沒有保留的必要
const apoDefault = "Preamp: -6 dB Include: example.txt GraphicEQ: 25 0; 40 0; 63 0; 100 0; 160 0; 250 0; 400 0; 630 0; 1000 0; 1600 0; 2500 0; 4000 0; 6300 0; 10000 0; 16000 0"

func readConf() []byte {
	b, _ := os.ReadFile(filepath.Join(configDir(), "config.txt"))
	return b
}
func isHooked() bool { return normalize(readConf()) == normalize([]byte(ownConf)) }
func isForeign() bool {
	n := normalize(readConf())
	return n != "" && n != apoDefault && n != normalize([]byte(ownConf))
}

// 先寫暫存檔再換過去，引擎才不會讀到寫一半的內容
func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	var err error
	for i := 0; i < 20; i++ { // 引擎正在讀的時候換不過去，等一下再試
		if err = os.Rename(tmp, path); err == nil {
			return nil
		}
		time.Sleep(25 * time.Millisecond)
	}
	_ = os.Remove(tmp)
	return err
}

func hookConfig() error {
	dir := configDir()
	if dir == "" {
		return errors.New("找不到音效引擎")
	}
	if isHooked() {
		return nil
	}
	if own := filepath.Join(dir, ownFile); !exists(own) {
		if err := writeAtomic(own, []byte("# 十三震天響\r\n")); err != nil {
			return err
		}
	}
	if isForeign() {
		if err := writeAtomic(filepath.Join(dir, bakFile), readConf()); err != nil {
			return err
		}
	}
	return writeAtomic(filepath.Join(dir, "config.txt"), []byte(ownConf))
}

func restoreConfig() error {
	dir := configDir()
	b, err := os.ReadFile(filepath.Join(dir, bakFile))
	if err != nil {
		return errors.New("找不到備份")
	}
	return writeAtomic(filepath.Join(dir, "config.txt"), b)
}

func applyConfig(text string) error {
	if engineDir() == "" {
		return errors.New("找不到音效引擎")
	}
	if isForeign() {
		return errors.New("要先同意接手原本的設定")
	}
	if err := writeAtomic(filepath.Join(configDir(), ownFile), []byte(text)); err != nil {
		return err
	}
	return hookConfig()
}

/* ---------- 安裝、選裝置、移除 ---------- */

// 同一時間只做一件事
func startJob(f func() error) {
	job.Lock()
	defer job.Unlock()
	if job.busy {
		return
	}
	job.busy, job.step, job.pct, job.err = true, "", 0, ""
	go func() {
		err := f()
		setJob(func() { job.busy, job.step, job.err = false, "", errText(err) })
	}()
}

func startInstall() {
	startJob(func() error {
		if engineDir() != "" { // 引擎已經有了，補上缺的小元件
			return runElevated("--setup", "part")
		}
		setJob(func() { job.step = "download" })
		f, err := downloadAPO()
		if err != nil {
			return err
		}
		defer os.Remove(f)
		return runElevated(`--setup "`+f+`"`, "wait")
	})
}

func startPick() {
	startJob(func() error {
		dir := engineDir()
		if dir == "" {
			return errors.New("找不到音效引擎")
		}
		setJob(func() { job.step = "ask" })
		_, err := shellRun(filepath.Join(dir, "DeviceSelector.exe"), "", dir, func() { setJob(func() { job.step = "wait" }) })
		return err
	})
}

func startRemove() {
	startJob(func() error {
		if exists(filepath.Join(configDir(), bakFile)) && isHooked() {
			_ = restoreConfig()
		}
		return runElevated("--remove", "remove")
	})
}

func downloadAPO() (string, error) {
	bad := errors.New("下載失敗，請確認網路後再按一次")
	c := &http.Client{Timeout: 15 * time.Minute}
	r, err := c.Get(apoURL)
	if err != nil {
		return "", bad
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return "", bad
	}
	f, err := os.CreateTemp("", "EqualizerAPO-*.exe")
	if err != nil {
		return "", err
	}
	h := sha256.New()
	var got int64
	_, err = io.Copy(io.MultiWriter(f, h, writerFunc(func(n int) {
		got += int64(n)
		if r.ContentLength > 0 {
			setJob(func() { job.pct = int(got * 100 / r.ContentLength) })
		}
	})), r.Body)
	f.Close()
	if err != nil {
		os.Remove(f.Name())
		return "", bad
	}
	if hex.EncodeToString(h.Sum(nil)) != apoSHA {
		os.Remove(f.Name())
		return "", errors.New("下載的檔案跟官方的不一樣，已經刪掉，請再按一次")
	}
	return f.Name(), nil
}

type writerFunc func(int)

func (f writerFunc) Write(p []byte) (int, error) { f(len(p)); return len(p), nil }

// 請 Windows 用系統管理員身分再開一個自己。step 是使用者按「是」之後畫面要顯示的步驟
func runElevated(args, step string) error {
	setJob(func() { job.step = "ask" })
	code, err := shellRun(exePath, args, "", func() { setJob(func() { job.step = step }) })
	if err != nil {
		return err
	}
	switch code {
	case 0:
		return nil
	case exitHash:
		return errors.New("安裝檔被改過，已經停止安裝")
	case exitDyn:
		return errors.New("小元件放不進去，防毒軟體可能擋住了。沒有寫需要小元件的調整道都正常")
	}
	return errors.New("沒有完成，請再按一次")
}

const (
	exitHash = 3
	exitRun  = 4
	exitDyn  = 5
)

type shellExecuteInfo struct {
	cbSize    uint32
	fMask     uint32
	hwnd      uintptr
	verb      *uint16
	file      *uint16
	params    *uint16
	dir       *uint16
	show      int32
	hInstApp  uintptr
	idList    uintptr
	class     *uint16
	hkeyClass uintptr
	hotKey    uint32
	iconOrMon uintptr
	hProcess  windows.Handle
}

var procShellExecuteEx = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")

// 用系統管理員身分執行並等它結束。started 在使用者按「是」之後呼叫
func shellRun(file, params, dir string, started func()) (uint32, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED|windows.COINIT_DISABLE_OLE1DDE); err == nil {
		defer windows.CoUninitialize()
	}
	si := shellExecuteInfo{fMask: 0x40 | 0x100, verb: utf16("runas"), file: utf16(file), show: 1} // 0x40 留下程序代號，0x100 不要非同步
	si.cbSize = uint32(unsafe.Sizeof(si))
	if params != "" {
		si.params = utf16(params)
	}
	if dir != "" {
		si.dir = utf16(dir)
	}
	ok, _, err := procShellExecuteEx.Call(uintptr(unsafe.Pointer(&si)))
	if ok == 0 {
		if err == windows.ERROR_CANCELLED {
			return 0, errors.New("你按了「否」，所以停下來了。要繼續請再按一次")
		}
		return 0, err
	}
	started()
	if si.hProcess == 0 {
		return 0, nil
	}
	defer windows.CloseHandle(si.hProcess)
	_, _ = windows.WaitForSingleObject(si.hProcess, windows.INFINITE)
	var code uint32
	if err := windows.GetExitCodeProcess(si.hProcess, &code); err != nil {
		return 0, err
	}
	return code, nil
}

// 以下兩個在系統管理員身分的程序裡執行

func setupElevated(args []string) int {
	if len(args) > 0 && engineDir() == "" {
		// 重新核對一次，並放到一般程式改不到的資料夾才執行
		b, err := os.ReadFile(args[0])
		if err != nil {
			return exitRun
		}
		if h := sha256.Sum256(b); hex.EncodeToString(h[:]) != apoSHA {
			return exitHash
		}
		win, err := windows.GetSystemWindowsDirectory()
		if err != nil {
			return exitRun
		}
		tmp, err := os.MkdirTemp(filepath.Join(win, "Temp"), "zz13-")
		if err != nil {
			return exitRun
		}
		defer os.RemoveAll(tmp)
		f := filepath.Join(tmp, "EqualizerAPO-x64.exe")
		if os.WriteFile(f, b, 0o600) != nil {
			return exitRun
		}
		// 安靜安裝。安裝檔最後會自己打開勾選喇叭的視窗，等使用者按完才結束
		if err := exec.Command(f, "/S").Run(); err != nil && engineDir() == "" {
			return exitRun
		}
	}
	dir := engineDir()
	if dir == "" {
		return exitRun
	}
	plug := filepath.Join(dir, "VSTPlugins")
	_ = os.MkdirAll(plug, 0o755)
	for name, data := range parts {
		if partReady(dir, name) {
			continue
		}
		p := filepath.Join(plug, name)
		_ = os.Remove(p + ".old")
		_ = os.Rename(p, p+".old") // 舊的正在使用時刪不掉，先改名
		if os.WriteFile(p, data, 0o644) != nil || !partReady(dir, name) {
			return exitDyn
		}
	}
	return 0
}

func removeElevated() int {
	dir := engineDir()
	if dir == "" {
		return 0
	}
	if exec.Command(filepath.Join(dir, "Uninstall.exe"), "/S").Run() != nil {
		return exitRun
	}
	// 解除安裝程式會複製一份到暫存資料夾再繼續跑，所以等引擎真的不見
	for i := 0; i < 120 && engineDir() != ""; i++ {
		time.Sleep(500 * time.Millisecond)
	}
	if engineDir() != "" {
		return exitRun
	}
	for _, n := range []string{dynName, dynName + ".old", micName, micName + ".old"} {
		_ = os.Remove(filepath.Join(dir, "VSTPlugins", n))
	}
	_ = os.Remove(filepath.Join(dir, "VSTPlugins"))
	return 0
}
