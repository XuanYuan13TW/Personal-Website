// 音量混合器：每個程式各自的音量和靜音，跟 Windows 內建的是同一組數值。
package main

import (
	"math"
	"sort"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

type mixApp struct {
	Exe  string  `json:"exe"`
	Name string  `json:"name"`
	Vol  float64 `json:"vol"` // 0 到 1
	Mute bool    `json:"mute"`
	Peak float64 `json:"peak"` // 現在多大聲
}

type mixer struct {
	OK     bool     `json:"ok"` // 有喇叭
	Master mixApp   `json:"master"`
	Apps   []mixApp `json:"apps"`
}

const systemExe = "*system" // 系統提示音沒有程式檔，用這個代表

var (
	iidSimpleVolume   = windows.GUID{Data1: 0x87CE5498, Data2: 0x68D6, Data3: 0x44E5, Data4: [8]byte{0x92, 0x15, 0x6D, 0xA4, 0x7E, 0xF8, 0x83, 0xD8}}
	iidMeter          = windows.GUID{Data1: 0xC02216F6, Data2: 0x8C67, Data3: 0x4B5B, Data4: [8]byte{0x9D, 0x00, 0xD0, 0x08, 0xE7, 0x3E, 0x00, 0x64}}
	iidEndpointVolume = windows.GUID{Data1: 0x5CDF2C82, Data2: 0x841E, Data3: 0x4546, Data4: [8]byte{0x97, 0x22, 0x0C, 0xF7, 0x40, 0x78, 0x22, 0x9A}}

	appNames = map[string]string{} // 查過的程式名稱，只在畫面的執行緒用
)

func (o *comObj) getFloat(i int) float64 {
	var f float32
	o.call(i, uintptr(unsafe.Pointer(&f)))
	return float64(f)
}

// Go 會把前四個參數同時放進浮點暫存器，所以 float32 傳位元就好
func (o *comObj) setFloat(i int, v float64) { o.call(i, uintptr(math.Float32bits(float32(v))), 0) }

func (o *comObj) getBool(i int) bool {
	var b int32
	o.call(i, uintptr(unsafe.Pointer(&b)))
	return b != 0
}

func (o *comObj) setBool(i int, v bool) {
	b := uintptr(0)
	if v {
		b = 1
	}
	o.call(i, b, 0)
}

func peakOf(o *comObj) float64 {
	m := o.as(&iidMeter)
	if m == nil {
		return 0
	}
	defer m.call(2)
	return m.getFloat(3)
}

// 打開目前喇叭的總音量或音量表。用完要 call(2)
func openOn(dev *comObj, iid *windows.GUID) *comObj {
	var out *comObj
	if dev.call(3, uintptr(unsafe.Pointer(iid)), 23, 0, uintptr(unsafe.Pointer(&out))) != 0 {
		return nil
	}
	return out
}

func mixKey(ps map[uint32]proc, pid uint32, system bool) string {
	if system {
		return systemExe
	}
	return ps[pid].exe
}

func readMixer() mixer {
	defer comInit()()
	m := mixer{Apps: []mixApp{}}
	dev := defaultEndpoint(eRender)
	if dev == nil {
		return m
	}
	defer dev.call(2)
	if v := openOn(dev, &iidEndpointVolume); v != nil {
		m.OK = true
		m.Master.Vol, m.Master.Mute = v.getFloat(9), v.getBool(15)
		v.call(2)
	}
	if p := openOn(dev, &iidMeter); p != nil {
		m.Master.Peak = p.getFloat(3)
		p.call(2)
	}
	ps := processes()
	at := map[string]int{}
	eachSession(func(c *comObj, pid uint32, system bool) {
		exe := mixKey(ps, pid, system)
		if exe == "" {
			return
		}
		v := c.as(&iidSimpleVolume)
		if v == nil {
			return
		}
		defer v.call(2)
		a := mixApp{Exe: exe, Vol: v.getFloat(4), Mute: v.getBool(6), Peak: peakOf(c)}
		k := strings.ToLower(exe)
		i, ok := at[k]
		if !ok {
			if a.Name = appNames[k]; a.Name == "" {
				if a.Name = "Windows 提示音"; !system {
					a.Name = appName(pid, exe)
				}
				appNames[k] = a.Name
			}
			at[k] = len(m.Apps)
			m.Apps = append(m.Apps, a)
			return
		}
		b := &m.Apps[i] // 同一個程式開好幾個聲音，合成一列，顯示最大的
		b.Vol, b.Peak, b.Mute = max(b.Vol, a.Vol), max(b.Peak, a.Peak), b.Mute && a.Mute
	})
	sort.SliceStable(m.Apps, func(i, j int) bool {
		a, b := m.Apps[i], m.Apps[j]
		if (a.Exe == systemExe) != (b.Exe == systemExe) {
			return b.Exe == systemExe
		}
		return strings.ToLower(a.Name) < strings.ToLower(b.Name)
	})
	return m
}

// exe 是空字串時調整台電腦
func setMixer(exe string, vol float64, mute bool) {
	if !(vol >= 0 && vol <= 1) {
		return
	}
	defer comInit()()
	if exe == "" {
		dev := defaultEndpoint(eRender)
		if dev == nil {
			return
		}
		defer dev.call(2)
		if v := openOn(dev, &iidEndpointVolume); v != nil {
			v.setFloat(7, vol)
			v.setBool(14, mute)
			v.call(2)
		}
		return
	}
	ps := processes()
	eachSession(func(c *comObj, pid uint32, system bool) {
		if !strings.EqualFold(mixKey(ps, pid, system), exe) {
			return
		}
		if v := c.as(&iidSimpleVolume); v != nil {
			v.setFloat(3, vol)
			v.setBool(5, mute)
			v.call(2)
		}
	})
}
