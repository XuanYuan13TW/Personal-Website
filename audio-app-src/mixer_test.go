package main

import (
	"math"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// 直接走程式音量的介面，看小數有沒有正確傳過去
func TestVolumeFloat(t *testing.T) {
	defer comInit()()
	dev := defaultEndpoint(eRender)
	if dev == nil {
		t.Skip("沒有喇叭")
	}
	mgr := openOn(dev, &iidSessionManager2)
	var v *comObj
	mgr.call(4, 0, 0, uintptr(unsafe.Pointer(&v)))
	for _, x := range []float64{.25, .8, 0, 1} {
		v.setFloat(3, x)
		v.setBool(5, x < .5)
		if g := v.getFloat(4); math.Abs(g-x) > 1e-6 || v.getBool(6) != (x < .5) {
			t.Fatal(x, g, v.getBool(6))
		}
	}
}

func TestMixer(t *testing.T) {
	if windows.NewLazySystemDLL("ntdll.dll").NewProc("wine_get_version").Find() == nil {
		t.Skip("wine 沒有做總音量和程式清單")
	}
	old := readMixer()
	if !old.OK {
		t.Skip("沒有喇叭")
	}
	setMixer("", .37, true)
	m := readMixer()
	t.Logf("%+v", m)
	if math.Abs(m.Master.Vol-.37) > .011 || !m.Master.Mute {
		t.Error("總音量沒改到")
	}
	setMixer("", math.NaN(), false)
	setMixer("", 5, false)
	if !readMixer().Master.Mute {
		t.Error("不合理的數值應該忽略")
	}
	setMixer("", old.Master.Vol, old.Master.Mute)

	// 自己播一段靜音，就會出現在清單裡
	stop := make(chan struct{})
	go playSilence(stop)
	defer close(stop)
	time.Sleep(400 * time.Millisecond)
	find := func() *mixApp {
		for _, a := range readMixer().Apps {
			if a.Exe == "t.exe" {
				return &a
			}
		}
		return nil
	}
	if find() == nil {
		t.Fatalf("清單裡沒有自己 %+v", readMixer())
	}
	setMixer("T.EXE", .25, true)
	if a := find(); math.Abs(a.Vol-.25) > .001 || !a.Mute {
		t.Errorf("程式音量沒改到 %+v", a)
	}
	setMixer("t.exe", 1, false)
	if a := find(); a.Vol != 1 || a.Mute {
		t.Errorf("沒恢復 %+v", a)
	}
	t0 := time.Now()
	for i := 0; i < 20; i++ {
		readMixer()
	}
	t.Log("讀一次", time.Since(t0)/20)
}

func playSilence(stop chan struct{}) {
	defer comInit()()
	dev := defaultEndpoint(eRender)
	defer dev.call(2)
	c := openOn(dev, &iidAudioClient)
	defer c.call(2)
	_ = record(c, 0, func([]float32) bool { return true }, func() bool { return true }) // 喇叭不能錄，會回傳錯誤，只是先初始化
	c.call(10)
	<-stop
}
