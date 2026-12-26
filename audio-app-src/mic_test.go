package main

import (
	"math"
	"os"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

func TestRing(t *testing.T) {
	r, err := openRing()
	if err != nil {
		t.Fatal(err)
	}
	defer r.close()
	if unsafe.Sizeof(ringHead{}) != 32 || unsafe.Offsetof(ringHead{}.written) != 8 || unsafe.Offsetof(ringHead{}.active) != 24 {
		t.Fatal("格式跟 zz13mic.c 不一樣")
	}
	r.head.written = ringLen - 2
	if p := r.write([]float32{.1, .2, -.5, .4}); p != .5 || r.head.written != ringLen+2 || r.data[ringLen-1] != .2 || r.data[1] != .4 {
		t.Fatal("繞回開頭時寫錯")
	}
}

// 開關和換設定都要很快結束。wine 沒有這種錄音方式，會一直是錯誤狀態，剛好測重試
func TestMicSet(t *testing.T) {
	t0 := time.Now()
	micSet(micOptions{On: true, Mode: "only"})
	if on, _ := micStatus(); on {
		t.Fatal("沒選程式不該開始")
	}
	micSet(micOptions{On: true, Keep: true, Mode: "only", Exe: "沒有這個.exe", Vol: .6, Me: 1.5})
	time.Sleep(300 * time.Millisecond)
	if on, e := micStatus(); !on || e != "wait" {
		t.Fatal("該等程式打開", on, e)
	}
	h := mic.ring.head
	if h.active != 1 || math.Float32frombits(h.pcGain) != .6 || math.Float32frombits(h.micGain) != 1.5 {
		t.Fatalf("%+v", h)
	}
	for _, m := range []string{"all", "not", "only", "all"} {
		micSet(micOptions{On: true, Mode: m, Exe: "explorer.exe", Vol: math.NaN()})
		time.Sleep(200 * time.Millisecond)
	}
	on, e := micStatus()
	t.Log("狀態", on, e)
	if math.Float32frombits(h.pcGain) != 1 || math.Float32frombits(h.micGain) != 0 {
		t.Fatalf("%+v", h)
	}
	micSet(micOptions{})
	micSet(micOptions{})
	if on, e := micStatus(); on || e != "" || h.active != 0 {
		t.Fatal("沒關掉", on, e)
	}
	if d := time.Since(t0); d > 8*time.Second {
		t.Fatal("太慢", d)
	}
}

func TestApps(t *testing.T) {
	ps := processes()
	me := windows.GetCurrentProcessId()
	if !strings.EqualFold(ps[me].exe, "t.exe") && len(ps) < 2 {
		t.Fatal("看不到程式清單", ps)
	}
	fake := map[uint32]proc{1: {"explorer.exe", 0}, 2: {"Chrome.exe", 1}, 3: {"chrome.exe", 2}, 4: {"chrome.exe", 3}, 5: {"a.exe", 5}, 6: {"b.exe", 7}, 7: {"b.exe", 6}}
	for pid, want := range map[uint32]uint32{4: 2, 2: 2, 5: 5, 99: 99} {
		if g := rootOf(fake, pid); g != want {
			t.Fatal(pid, g, want)
		}
	}
	rootOf(fake, 6) // 互相指來指去也要停得下來
	t.Log(listApps(), soundPIDs(), findApp(ps[me].exe) != 0, findApp("沒有.exe"))
}

// 錄音介面的回呼：用一般麥克風走同一條路
func TestActivate(t *testing.T) {
	defer comInit()()
	dev := defaultEndpoint(eCapture)
	if dev == nil {
		t.Skip("沒有麥克風")
	}
	var p *uint16
	dev.call(5, uintptr(unsafe.Pointer(&p)))
	for i := 0; i < 3; i++ {
		c, err := activate(`\\?\SWD#MMDEVAPI#`+windows.UTF16PtrToString(p)+`#{2eef81be-33fa-4800-9670-1cd474972c3f}`, nil)
		if err != nil {
			t.Fatal(err)
		}
		c.call(2)
	}
	_, err := loopbackClient(windows.GetCurrentProcessId(), false)
	t.Log("程式錄音", err)
}

func TestRecord(t *testing.T) {
	if os.Getenv("ZZ_MIC") == "" {
		t.Skip()
	}
	s, err := recordMic(1)
	t.Log(len(s), err)
}
