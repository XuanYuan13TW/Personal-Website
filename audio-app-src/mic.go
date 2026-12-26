// 把電腦的聲音放進麥克風：錄下全部、某個程式，或排除某個程式的聲音，交給麥克風端的外掛混進去。
package main

import (
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

type micOptions struct {
	On   bool    `json:"on"`
	Keep bool    `json:"keep"` // 保留原本的麥克風收音
	Mode string  `json:"mode"` // all、only、not
	Exe  string  `json:"exe"`  // only 和 not 指定的程式，例如 Discord.exe
	Vol  float64 `json:"vol"`  // 電腦聲音大小，1 是原本
	Me   float64 `json:"me"`   // 自己說話的大小，1 是原本
}

type micState struct {
	Part     bool   `json:"part"` // 麥克風的小元件裝好了
	Device   string `json:"device"`
	Attached bool   `json:"attached"`
	FxOff    bool   `json:"fxOff"`
	On       bool   `json:"on"`
	Err      string `json:"err"`
}

var mic struct {
	sync.Mutex
	opt   micOptions
	ring  *ring
	stop  chan struct{}
	done  chan struct{}
	err   string
	level atomic.Uint32
}

func micStatus() (bool, string) {
	mic.Lock()
	defer mic.Unlock()
	return mic.stop != nil, mic.err
}

func micLevel() float64 { return float64(math.Float32frombits(mic.level.Swap(0))) }

func micErr(s string) { mic.Lock(); mic.err = s; mic.Unlock() }

// 開、關，或在分享中換設定。只在畫面的執行緒呼叫
func micSet(o micOptions) {
	if o.Mode != "only" && o.Mode != "not" || o.Exe == "" {
		if o.Mode == "only" { // 還沒選程式就什麼都不收，不要變成全部
			o.On = false
		}
		o.Mode, o.Exe = "all", ""
	}
	if !(o.Vol >= 0 && o.Vol <= 4) {
		o.Vol = 1
	}
	if !(o.Me >= 0 && o.Me <= 4) {
		o.Me = 1
	}
	mic.Lock()
	old := mic.opt
	mic.opt = o
	stop, done := mic.stop, mic.done
	restart := stop != nil && (!o.On || o.Mode != old.Mode || !strings.EqualFold(o.Exe, old.Exe))
	if restart {
		close(stop)
		mic.stop = nil
	}
	mic.Unlock()
	if restart {
		<-done
	}

	mic.Lock()
	defer mic.Unlock()
	if !o.On {
		mic.err = ""
		if mic.ring != nil {
			atomic.StoreUint32(&mic.ring.head.active, 0)
		}
		return
	}
	if mic.ring == nil {
		r, err := openRing()
		if err != nil {
			mic.err = err.Error()
			return
		}
		mic.ring = r // 之後一直留著用，結束程式時系統會收
	}
	h := mic.ring.head
	keep := float32(0)
	if o.Keep {
		keep = float32(o.Me)
	}
	atomic.StoreUint32(&h.pcGain, math.Float32bits(float32(o.Vol)))
	atomic.StoreUint32(&h.micGain, math.Float32bits(keep))
	atomic.StoreUint32(&h.active, 1)
	if mic.stop == nil {
		mic.err = ""
		mic.stop, mic.done = make(chan struct{}), make(chan struct{})
		go micLoop(mic.ring, o, mic.stop, mic.done)
	}
}

func stopped(stop chan struct{}) bool {
	select {
	case <-stop:
		return true
	default:
		return false
	}
}

// 一直錄到叫它停。指定的程式還沒開、重開，或裝置出錯時，會自己重新接上
func micLoop(r *ring, o micOptions, stop, done chan struct{}) {
	defer close(done)
	defer comInit()()
	windows.NewLazySystemDLL("avrt.dll").NewProc("AvSetMmThreadCharacteristicsW").Call(uintptr(unsafe.Pointer(utf16("Pro Audio"))), uintptr(unsafe.Pointer(new(uint32))))
	for !stopped(stop) {
		pid, include := uint32(0), false
		if o.Mode != "all" {
			pid = findApp(o.Exe)
			include = o.Mode == "only" && pid != 0
		}
		if o.Mode == "only" && pid == 0 {
			micErr("wait") // 等那個程式打開
			pause(r, stop, time.Second)
			continue
		}
		target := pid
		if target == 0 { // 收全部：排除自己就好，試聽的聲音不會跑進麥克風
			target = windows.GetCurrentProcessId()
		}
		var moved atomic.Bool
		quit := make(chan struct{})
		if o.Mode != "all" { // 每秒看一次程式是不是重開過。另外開一條做，才不會卡到錄音
			go func() {
				for !moved.Load() {
					select {
					case <-quit:
						return
					case <-time.After(time.Second):
						moved.Store(findApp(o.Exe) != pid)
					}
				}
			}()
		}
		err := capture(r, target, include, stop, &moved)
		close(quit)
		if err != nil {
			micErr(err.Error())
			pause(r, stop, 2*time.Second)
		}
	}
}

// 等一下，期間繼續讓外掛知道主程式還在
func pause(r *ring, stop chan struct{}, d time.Duration) {
	for end := time.Now().Add(d); time.Now().Before(end) && !stopped(stop); time.Sleep(100 * time.Millisecond) {
		atomic.AddUint32(&r.head.beat, 1)
	}
}

/* ---------- 錄音 ---------- */

var (
	iidAudioClient   = windows.GUID{Data1: 0x1CB9AD4C, Data2: 0xDBFA, Data3: 0x4C32, Data4: [8]byte{0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2}}
	iidCaptureClient = windows.GUID{Data1: 0xC8ADBD64, Data2: 0xE71E, Data3: 0x48A0, Data4: [8]byte{0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17}}
	iidHandler       = windows.GUID{Data1: 0x41D949AB, Data2: 0x9862, Data3: 0x444A, Data4: [8]byte{0x80, 0xF6, 0xC2, 0x61, 0x33, 0x4D, 0xA5, 0xEB}}
	iidAgile         = windows.GUID{Data1: 0x94EA2B94, Data2: 0xE9CC, Data3: 0x49E0, Data4: [8]byte{0xC0, 0xFF, 0xEE, 0x64, 0xCA, 0x8F, 0x5B, 0x90}}
	iidUnknown       = windows.GUID{Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}

	procActivateAsync = windows.NewLazySystemDLL("mmdevapi.dll").NewProc("ActivateAudioInterfaceAsync")
)

// 等 Windows 準備好錄音介面的回呼物件。整個程式共用一個，放在固定的位置
type activateHandler struct {
	vtbl  *[4]uintptr
	event windows.Handle
}

var (
	handlerOnce sync.Once
	handlerObj  activateHandler
	handlerTbl  [4]uintptr
	handlerLock sync.Mutex
)

func handler() *activateHandler {
	handlerOnce.Do(func() {
		handlerObj.event, _ = windows.CreateEvent(nil, 0, 0, nil)
		handlerTbl = [4]uintptr{
			windows.NewCallback(func(this *activateHandler, iid *windows.GUID, out **activateHandler) uintptr {
				if *iid == iidUnknown || *iid == iidHandler || *iid == iidAgile {
					*out = this
					return 0
				}
				*out = nil
				return 0x80004002 // E_NOINTERFACE
			}),
			windows.NewCallback(func(this uintptr) uintptr { return 2 }),
			windows.NewCallback(func(this uintptr) uintptr { return 1 }),
			windows.NewCallback(func(this *activateHandler, op uintptr) uintptr {
				_ = windows.SetEvent(this.event)
				return 0
			}),
		}
		handlerObj.vtbl = &handlerTbl
	})
	return &handlerObj
}

type loopbackParams struct{ kind, pid, mode uint32 }

type propBlob struct { // PROPVARIANT，內容是一塊記憶體
	vt   uint16
	_    [3]uint16
	size uint32
	data unsafe.Pointer
}

var errOldWindows = errors.New("這個功能需要 Windows 10 2004 以上的版本")

// 錄某個程式（include）或排除某個程式的聲音
func loopbackClient(pid uint32, include bool) (*comObj, error) {
	if procActivateAsync.Find() != nil {
		return nil, errOldWindows
	}
	lp := &loopbackParams{kind: 1, pid: pid, mode: 1}
	if include {
		lp.mode = 0
	}
	return activate(`VAD\Process_Loopback`, &propBlob{vt: 65, size: uint32(unsafe.Sizeof(*lp)), data: unsafe.Pointer(lp)})
}

func activate(path string, params *propBlob) (*comObj, error) {
	handlerLock.Lock()
	defer handlerLock.Unlock()
	h := handler()
	_ = windows.ResetEvent(h.event)
	var op, client *comObj
	r, _, _ := procActivateAsync.Call(uintptr(unsafe.Pointer(utf16(path))), uintptr(unsafe.Pointer(&iidAudioClient)), uintptr(unsafe.Pointer(params)), uintptr(unsafe.Pointer(h)), uintptr(unsafe.Pointer(&op)))
	runtime.KeepAlive(params)
	if r != 0 || op == nil {
		return nil, hrErr("準備錄音", r)
	}
	defer op.call(2)
	if ev, _ := windows.WaitForSingleObject(h.event, 8000); ev != windows.WAIT_OBJECT_0 {
		return nil, errors.New("Windows 沒有回應")
	}
	var hr uint32
	if r := op.call(3, uintptr(unsafe.Pointer(&hr)), uintptr(unsafe.Pointer(&client))); r != 0 {
		return nil, hrErr("準備錄音", r)
	}
	if hr != 0 || client == nil {
		return nil, hrErr("準備錄音", uintptr(hr))
	}
	return client, nil
}

func hrErr(what string, r uintptr) error {
	switch uint32(r) {
	case 0x80070490, 0x80070002, 0x80070057, 0x80004001: // 舊版 Windows 不認得這種錄音方式
		if _, _, build := windows.RtlGetNtVersionNumbers(); build < 19041 {
			return errOldWindows
		}
	case 0x80070005:
		return errors.New("Windows 不讓程式錄音，請到設定的「隱私權、麥克風」打開")
	}
	return fmt.Errorf("%s失敗（%08X）", what, uint32(r))
}

type waveFormat struct {
	tag, channels      uint16
	rate, bytesPerSec  uint32
	align, bits, extra uint16
}

const (
	flagLoopback = 0x20000
	flagEvent    = 0x40000
	flagConvert  = 0x80000000 | 0x08000000 // 讓 Windows 幫忙換成我們要的格式
)

// 開始錄音，每收到一段聲音就換成單聲道交給 got。got 回傳 false 就停
func record(client *comObj, flags uintptr, got func(mono []float32) bool, idle func() bool) error {
	f := waveFormat{tag: 3, channels: 2, rate: micRate, bits: 32, align: 8, bytesPerSec: micRate * 8}
	if r := client.call(3, 0, flags|flagEvent|flagConvert, 2000000, 0, uintptr(unsafe.Pointer(&f)), 0); r != 0 { // 0.2 秒的緩衝
		return hrErr("開始錄音", r)
	}
	ev, err := windows.CreateEvent(nil, 0, 0, nil)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(ev)
	if r := client.call(13, uintptr(ev)); r != 0 {
		return hrErr("開始錄音", r)
	}
	var cc *comObj
	if r := client.call(14, uintptr(unsafe.Pointer(&iidCaptureClient)), uintptr(unsafe.Pointer(&cc))); r != 0 {
		return hrErr("開始錄音", r)
	}
	defer cc.call(2)
	if r := client.call(10); r != 0 {
		return hrErr("開始錄音", r)
	}
	defer client.call(11)
	mono := make([]float32, 0, micRate)
	for {
		_, _ = windows.WaitForSingleObject(ev, 100)
		if !idle() {
			return nil
		}
		for {
			var data unsafe.Pointer
			var n, fl uint32
			r := uint32(cc.call(3, uintptr(unsafe.Pointer(&data)), uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&fl)), 0, 0))
			if r == 0x08890001 || r == 0 && n == 0 { // 沒有新的聲音
				if r == 0 {
					cc.call(4, 0)
				}
				break
			}
			if r != 0 {
				return hrErr("錄音", uintptr(r))
			}
			mono = mono[:0]
			if fl&2 != 0 || data == nil { // 靜音
				for i := uint32(0); i < n; i++ {
					mono = append(mono, 0)
				}
			} else {
				s := unsafe.Slice((*float32)(data), n*2)
				for i := 0; i < len(s); i += 2 {
					mono = append(mono, (s[i]+s[i+1])/2)
				}
			}
			cc.call(4, uintptr(n))
			if !got(mono) {
				return nil
			}
		}
	}
}

func capture(r *ring, pid uint32, include bool, stop chan struct{}, moved *atomic.Bool) error {
	client, err := loopbackClient(pid, include)
	if err != nil {
		return err
	}
	defer client.call(2)
	micErr("")
	var beat time.Time
	return record(client, flagLoopback, func(m []float32) bool {
		if p := r.write(m); p > math.Float32frombits(mic.level.Load()) {
			mic.level.Store(math.Float32bits(p))
		}
		return true
	}, func() bool {
		now := time.Now()
		if now.Sub(beat) > 90*time.Millisecond {
			beat = now
			atomic.AddUint32(&r.head.beat, 1)
		}
		return !moved.Load() && !stopped(stop)
	})
}

// 錄幾秒預設麥克風，回傳 WAV 的 base64。錄到的就是別人聽到的
func recordMic(sec int) (string, error) {
	defer comInit()()
	dev := defaultEndpoint(eCapture)
	if dev == nil {
		return "", errors.New("找不到麥克風")
	}
	defer dev.call(2)
	var client *comObj
	if r := dev.call(3, uintptr(unsafe.Pointer(&iidAudioClient)), 23, 0, uintptr(unsafe.Pointer(&client))); r != 0 {
		return "", hrErr("打開麥克風", r)
	}
	defer client.call(2)
	want := sec * micRate
	pcm := make([]byte, 44, 44+want*2)
	limit := time.Now().Add(time.Duration(sec+3) * time.Second)
	err := record(client, 0, func(m []float32) bool {
		for _, v := range m {
			pcm = binary.LittleEndian.AppendUint16(pcm, uint16(int16(max(-1, min(1, v))*32767)))
		}
		return len(pcm) < 44+want*2
	}, func() bool { return time.Now().Before(limit) })
	if err != nil {
		return "", err
	}
	if len(pcm) == 44 {
		return "", errors.New("麥克風沒有聲音進來")
	}
	n := uint32(len(pcm) - 44)
	le := binary.LittleEndian
	copy(pcm, "RIFF")
	le.PutUint32(pcm[4:], n+36)
	copy(pcm[8:], "WAVEfmt ")
	le.PutUint32(pcm[16:], 16)
	le.PutUint16(pcm[20:], 1)
	le.PutUint16(pcm[22:], 1)
	le.PutUint32(pcm[24:], micRate)
	le.PutUint32(pcm[28:], micRate*2)
	le.PutUint16(pcm[32:], 2)
	le.PutUint16(pcm[34:], 16)
	copy(pcm[36:], "data")
	le.PutUint32(pcm[40:], n)
	return base64.StdEncoding.EncodeToString(pcm), nil
}
