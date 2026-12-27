package main

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
	registry "trk/r"
	windows "trk/w"
)

const (
	settingsKey  = "k"
	trackRunName = "run"
	trackMutex   = "m"
	trackStep    = time.Second
	appVersion   = 36
	trackAsk     = "ask"
)

const trialPage = ""

var file string
var alive, started int32
var runKeys int32
var boot int64

func usagePath() string              { return file }
func utf16(s string) string          { return s }
func marked(n string) bool           { return windows.Has(n) }
func setRunKey(a, b string, on bool) { atomic.AddInt32(&runKeys, 1) }
func restartSelf(a ...string) bool {
	atomic.AddInt32(&started, 1)
	go func() { atomic.AddInt32(&alive, 1); runTrack(a[1:]...); atomic.AddInt32(&alive, -1) }()
	return true
}
func exeSwapped() bool       { return false }
func openWindows() []uintptr { return []uintptr{1, 2, 2, 3} }
func windowExe(h uintptr, was map[uint32]string) (string, string, uint32) {
	return []string{"", "a.exe", "b.exe", ""}[h], "p", uint32(h)
}
func fileTitle(string) string { return "甲" }
func logonTime() int64        { return boot }

var oldAlive int32

func oldTrack() {
	h, _ := windows.CreateMutex(nil, false, trackMutex)
	atomic.StoreInt32(&oldAlive, 1)
	for {
		time.Sleep(trackStep)
		if !trackOn() {
			break
		}
	}
	windows.CloseHandle(h)
	atomic.StoreInt32(&oldAlive, 0)
}
func reset(t *testing.T) {
	registry.V = map[string]uint64{}
	file = filepath.Join(t.TempDir(), "u.json")
	atomic.StoreInt32(&started, 0)
	boot = time.Now().Unix() - 3*86400
}
func stop() {
	setTrackNum("Track", 0)
	for windows.Has(trackMutex) || atomic.LoadInt32(&alive) > 0 {
		time.Sleep(50 * time.Millisecond)
	}
}
func TestAll(t *testing.T) {
	// 舊版（沒有 TrackVer）還在記：開主視窗後換成新版，Track 回到 1，馬上有這次開機的紀錄
	reset(t)
	setTrackNum("Track", 1)
	os.WriteFile(file, []byte(`{"days":{"2026-12-24":{"a.exe":60}},"names":{}}`), 0o644)
	go oldTrack()
	time.Sleep(100 * time.Millisecond)
	if startTrack() {
		t.Fatal("不是第一次")
	}
	time.Sleep(3200 * time.Millisecond)
	u, _ := loadUsage(file)
	if oldAlive != 0 || !trackOn() || trackNum("TrackVer") != 36 || alive != 1 || len(u.Boots) != 1 || u.Boots[0].At != boot {
		t.Fatal(oldAlive, registry.V, alive, u)
	}
	// 再開一次主視窗：同版已在記，不動
	n := started
	startTrack()
	time.Sleep(300 * time.Millisecond)
	if started != n || alive != 1 || !trackOn() {
		t.Fatal("不該再開", started, alive)
	}
	// 頁面開著：請背景馬上存，不用等一分鐘
	sum := func() int {
		u, _ := loadUsage(file)
		b := u.Boots[0].Apps
		if b["b.exe"] != b["a.exe"] || b["*"] != b["a.exe"] {
			t.Fatal("同時開著要一起加", b)
		}
		return b["a.exe"]
	}
	b0 := sum()
	time.Sleep(2200 * time.Millisecond)
	if sum() != b0 {
		t.Fatal("沒開頁面不該一直存")
	}
	// 每 0.3 秒叫一次，連叫 4 秒：記到的時間要跟實際一樣，不能因為叫得多就多算
	t0 := time.Now()
	windows.Ask.Store(true)
	time.Sleep(50 * time.Millisecond)
	b1 := sum()
	if b1 <= b0 {
		t.Fatal("沒有馬上存", b0, b1)
	}
	for time.Since(t0) < 4*time.Second {
		windows.Ask.Store(true)
		time.Sleep(300 * time.Millisecond)
	}
	if g := sum() - b1; g < 3 || g > 5 {
		t.Fatal("時間不準", g)
	}
	n0 := sum()
	windows.Fail.Store(true)
	time.Sleep(3300 * time.Millisecond)
	windows.Fail.Store(false)
	time.Sleep(1100 * time.Millisecond)
	windows.Ask.Store(true)
	time.Sleep(100 * time.Millisecond)
	if g := sum() - n0; g < 3 || g > 6 {
		t.Fatal("等待失敗時", g)
	}
	stop()
	// 第一次用
	reset(t)
	if !startTrack() {
		t.Fatal("第一次要提示")
	}
	time.Sleep(1300 * time.Millisecond)
	if alive != 1 || !trackOn() {
		t.Fatal(alive)
	}
	stop()
	// 新版已在記，舊一點的不能換掉它
	reset(t)
	setTrackNum("Track", 1)
	setTrackNum("TrackVer", 40)
	go oldTrack()
	time.Sleep(100 * time.Millisecond)
	startTrack()
	runTrack()
	time.Sleep(1400 * time.Millisecond)
	if oldAlive != 1 || started != 0 || trackNum("TrackVer") != 40 {
		t.Fatal("新版被換掉")
	}
	setTrackNum("Track", 0)
	time.Sleep(1300 * time.Millisecond)
	// 主視窗和舊版自己更新同時開新的：最後剩一個在記，而且還在記
	reset(t)
	setTrackNum("Track", 1)
	go oldTrack()
	time.Sleep(100 * time.Millisecond)
	startTrack()
	startTrack()
	restartSelf("--track", "--after-update")
	time.Sleep(18 * time.Second)
	if alive != 1 || !trackOn() || !marked(trackMutex) {
		t.Fatal("同時開", alive, registry.V)
	}
	stop()
}
