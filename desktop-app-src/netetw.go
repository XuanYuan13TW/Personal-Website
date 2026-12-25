package main

// 各程式即時流量的主要來源：Windows 事件追蹤（ETW），資源監視器也是用這類核心網路事件。
// 每次收發都有程式編號和位元組數，TCP、UDP、IPv4、IPv6、一閃而過的短連線都算得到。
// 需要系統管理員，所以由 --net-enable 小程式收，累計數放在共用記憶體，主程式讀出來算速度。
// 主程式超過 10 秒沒讀（離開網路檢測頁）就停止追蹤，不吃效能；主程式關掉，小程式也跟著結束。

import (
	"bytes"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	advapi32         = windows.NewLazySystemDLL("advapi32.dll")
	procStartTrace   = advapi32.NewProc("StartTraceW")
	procControlTrace = advapi32.NewProc("ControlTraceW")
	procEnableTrace  = advapi32.NewProc("EnableTraceEx2")
	procOpenTrace    = advapi32.NewProc("OpenTraceW")
	procProcessTrace = advapi32.NewProc("ProcessTrace")
	procCloseTrace   = advapi32.NewProc("CloseTrace")
)

// Microsoft-Windows-Kernel-Network
var kernelNetwork = windows.GUID{Data1: 0x7DD42A49, Data2: 0x5329, Data3: 0x4832, Data4: [8]byte{0x8D, 0xFD, 0x43, 0xD9, 0x79, 0x15, 0x3A, 0x88}}

const (
	netShmName  = `Local\ZhaiZhaiZai13Net3`
	netSession  = "ZhaiZhaiZai13Net"
	netMaxPids  = 2000
	netIdle     = 10 // 主程式幾秒沒讀就暫停追蹤
	traceClosed = ^uint64(0)
)

// localRx、localTx 是程式之間在本機互傳的量，跟進出網路的分開記
type netSlot struct{ pid, rx, tx, localRx, localTx uint64 }

// 共用記憶體。每個欄位都用原子讀寫，slots 只會往後加。
type netShm struct {
	want  uint64 // 主程式最後一次讀取的時間（秒）
	alive uint64 // 小程式最後一次更新的時間（秒）
	etw   uint64 // 1：已經收到核心事件
	fail  uint64 // 核心事件啟動失敗：步驟*1000000+Windows 錯誤碼，0 代表沒失敗
	count uint64
	slots [netMaxPids]netSlot
}

func openNetShm() *netShm {
	size := uint32(unsafe.Sizeof(netShm{}))
	h, err := windows.CreateFileMapping(windows.InvalidHandle, nil, windows.PAGE_READWRITE, 0, size, utf16(netShmName))
	if h == 0 || (err != nil && err != windows.ERROR_ALREADY_EXISTS) {
		return nil
	}
	p, err := windows.MapViewOfFile(h, windows.FILE_MAP_READ|windows.FILE_MAP_WRITE, 0, 0, uintptr(size))
	if err != nil || p == 0 {
		windows.CloseHandle(h)
		return nil
	}
	return *(**netShm)(unsafe.Pointer(&p)) // 整個程式執行期間都留著
}

// EVENT_TRACE_PROPERTIES（x64，120 位元組），後面接工作階段名稱
type traceProps struct {
	WnodeSize, ProviderId                                                    uint32
	Historical, TimeStamp                                                    uint64
	Guid                                                                     windows.GUID
	ClientContext, Flags                                                     uint32
	BufferSize, MinBuffers, MaxBuffers, MaxFileSize, LogFileMode, FlushTimer uint32
	EnableFlags, AgeLimit                                                    uint32
	Counters                                                                 [6]uint32
	LoggerThread                                                             uint64
	LogFileNameOffset, LoggerNameOffset                                      uint32
	Name                                                                     [64]uint16
}

func newTraceProps() *traceProps {
	return &traceProps{
		WnodeSize: uint32(unsafe.Sizeof(traceProps{})), Flags: 0x20000, ClientContext: 1,
		BufferSize: 64, MinBuffers: 8, MaxBuffers: 64, LogFileMode: 0x100, FlushTimer: 1,
		LoggerNameOffset: uint32(unsafe.Offsetof(traceProps{}.Name)),
	}
}

// EVENT_TRACE_LOGFILEW（x64，448 位元組），只列出用到的欄位
type traceLogfile struct {
	LogFileName, LoggerName *uint16
	CurrentTime             uint64
	BuffersRead, Mode       uint32
	_                       [392]byte
	Callback                uintptr
	_                       uint64
	Context                 uintptr
}

// 版面大小不對就編譯失敗
var (
	_ [448 - unsafe.Sizeof(traceLogfile{})]byte
	_ [unsafe.Sizeof(traceLogfile{}) - 448]byte
	_ [120 - unsafe.Offsetof(traceProps{}.Name)]byte
	_ [unsafe.Offsetof(traceProps{}.Name) - 120]byte
)

func stopNetTrace() {
	p := newTraceProps()
	procControlTrace.Call(0, uintptr(unsafe.Pointer(utf16(netSession))), uintptr(unsafe.Pointer(p)), 1)
}

type netTracer struct {
	shm      *netShm
	slot     map[uint32]*netSlot
	callback uintptr
	running  atomic.Bool
}

// 兩端都是這台電腦：127.x、::1，或來源和目的是同一個位址
func loopback(a, b []byte) bool {
	local := func(ip []byte) bool {
		if len(ip) == 16 {
			if *(*uint64)(unsafe.Pointer(&ip[0])) != 0 {
				return false
			}
			if ip[10] == 0xff && ip[11] == 0xff {
				return ip[12] == 127
			}
			return *(*uint64)(unsafe.Pointer(&ip[8])) == 1<<56
		}
		return ip[0] == 127
	}
	return local(a) || local(b) || (bytes.Equal(a, b) && !bytes.Equal(a, make([]byte, len(a))))
}

// 每個網路事件：PID、這次的大小、目的位址、來源位址
func (t *netTracer) onEvent(rec unsafe.Pointer) uintptr {
	id := *(*uint16)(unsafe.Add(rec, 40))
	length := *(*uint16)(unsafe.Add(rec, 86))
	if length < 8 {
		return 0
	}
	send := false
	switch id {
	case 10, 26, 42, 58: // 送出：TCPv4、TCPv6、UDPv4、UDPv6
		send = true
	case 11, 27, 43, 59: // 收到
	default:
		return 0
	}
	data := *(*unsafe.Pointer)(unsafe.Add(rec, 96))
	pid, size := *(*uint32)(data), *(*uint32)(unsafe.Add(data, 4))
	n := 4
	if id == 26 || id == 27 || id == 58 || id == 59 {
		n = 16
	}
	// 程式之間在本機互傳（例如 Battle.net 和 Agent）沒有出網路，分開記
	ip := unsafe.Slice((*byte)(unsafe.Add(data, 8)), 2*n)
	local := int(length) >= 8+2*n && loopback(ip[:n], ip[n:])
	s := t.slot[pid]
	if s == nil {
		n := atomic.LoadUint64(&t.shm.count)
		if n >= netMaxPids {
			return 0
		}
		s = &t.shm.slots[n]
		atomic.StoreUint64(&s.rx, 0)
		atomic.StoreUint64(&s.tx, 0)
		atomic.StoreUint64(&s.localRx, 0)
		atomic.StoreUint64(&s.localTx, 0)
		atomic.StoreUint64(&s.pid, uint64(pid))
		t.slot[pid] = s
		atomic.StoreUint64(&t.shm.count, n+1)
		atomic.StoreUint64(&t.shm.etw, 1)
	}
	total := &s.rx
	switch {
	case send && local:
		total = &s.localTx
	case send:
		total = &s.tx
	case local:
		total = &s.localRx
	}
	atomic.AddUint64(total, uint64(size))
	return 0
}

// 記下哪一步失敗，畫面會顯示，方便回報
func (t *netTracer) failed(step int, code uintptr) bool {
	atomic.StoreUint64(&t.shm.fail, uint64(step)*1000000+uint64(code)%1000000)
	return false
}

// 開始追蹤，成功就在背景一直收到停止為止
func (t *netTracer) start() bool {
	stopNetTrace() // 上次沒關乾淨的先停掉
	var session uint64
	p := newTraceProps()
	if r, _, _ := procStartTrace.Call(uintptr(unsafe.Pointer(&session)), uintptr(unsafe.Pointer(utf16(netSession))), uintptr(unsafe.Pointer(p))); r != 0 {
		return t.failed(1, r)
	}
	// 關鍵字 0x10 是 IPv4，0x20 是 IPv6
	if r, _, _ := procEnableTrace.Call(uintptr(session), uintptr(unsafe.Pointer(&kernelNetwork)), 1, 5, 0x30, 0, 0, 0); r != 0 {
		stopNetTrace()
		return t.failed(2, r)
	}
	lf := &traceLogfile{LoggerName: utf16(netSession), Mode: 0x100 | 0x10000000, Callback: t.callback}
	h, _, oerr := procOpenTrace.Call(uintptr(unsafe.Pointer(lf)))
	if uint64(h) == traceClosed {
		stopNetTrace()
		code, _ := oerr.(windows.Errno)
		return t.failed(3, uintptr(code))
	}
	atomic.StoreUint64(&t.shm.fail, 0)
	t.running.Store(true)
	go func() {
		hs := [1]uint64{uint64(h)}
		if r, _, _ := procProcessTrace.Call(uintptr(unsafe.Pointer(&hs[0])), 1, 0, 0); r != 0 {
			t.failed(4, r)
		}
		procCloseTrace.Call(h)
		t.running.Store(false)
	}()
	return true
}

func nowSec() uint64 { return uint64(time.Now().Unix()) }

// 距離 t 過了幾秒。兩個程式各看各的時鐘，t 剛好比 now 晚一點時算 0 秒，不能直接相減變成超大的數
func secSince(now, t uint64) uint64 {
	if t > now && t-now < 60 {
		return 0
	}
	return now - t
}

// --net-enable=主程式編號：系統管理員身分執行，直到主程式關閉
func runNetEnable(parent uint32) {
	m, err := windows.CreateMutex(nil, false, utf16(`Local\ZhaiZhaiZai13NetHelper`))
	if err == windows.ERROR_ALREADY_EXISTS { // 已經有一個在跑
		windows.CloseHandle(m)
		return
	}
	ph, err := windows.OpenProcess(windows.SYNCHRONIZE, false, parent)
	if err != nil {
		return
	}
	shm := openNetShm()
	var t *netTracer
	if shm != nil {
		atomic.StoreUint64(&shm.etw, 0)
		atomic.StoreUint64(&shm.count, 0)
		atomic.StoreUint64(&shm.fail, 0)
		t = &netTracer{shm: shm, slot: map[uint32]*netSlot{}}
		t.callback = windows.NewCallback(func(rec unsafe.Pointer) uintptr { return t.onEvent(rec) })
	}
	defer stopNetTrace()
	seen := map[string]bool{}
	retry := uint64(0)
	for {
		if ev, _ := windows.WaitForSingleObject(ph, 1000); ev != uint32(windows.WAIT_TIMEOUT) {
			return // 主程式關了
		}
		now := nowSec()
		active := true
		if shm != nil {
			active = secSince(now, atomic.LoadUint64(&shm.want)) < netIdle
			atomic.StoreUint64(&shm.alive, now)
			if active && !t.running.Load() && now >= retry {
				if !t.start() {
					retry = now + 30
				}
			} else if !active && t.running.Load() {
				stopNetTrace()
			}
		}
		// 核心事件收不到時的備案：替每條 TCP 連線開啟統計
		if active && (shm == nil || atomic.LoadUint64(&shm.etw) == 0) {
			for _, c := range listTCP() {
				if !seen[c.key] && enableStats(c) {
					seen[c.key] = true
				}
			}
			if len(seen) > 20000 {
				seen = map[string]bool{}
			}
		}
	}
}

var (
	netView     *netShm
	netViewOnce bool
)

// 主程式讀累計數。ok 代表核心事件有在收。
func readNetShm() (map[uint32][4]uint64, bool) {
	if !netViewOnce {
		netViewOnce = true
		netView = openNetShm()
	}
	if netView == nil {
		return nil, false
	}
	now := nowSec()
	atomic.StoreUint64(&netView.want, now)
	if atomic.LoadUint64(&netView.etw) == 0 || secSince(now, atomic.LoadUint64(&netView.alive)) > 5 {
		return nil, false
	}
	n := min(atomic.LoadUint64(&netView.count), netMaxPids)
	out := make(map[uint32][4]uint64, n)
	for i := uint64(0); i < n; i++ {
		s := &netView.slots[i]
		out[uint32(atomic.LoadUint64(&s.pid))] = [4]uint64{atomic.LoadUint64(&s.rx), atomic.LoadUint64(&s.tx), atomic.LoadUint64(&s.localRx), atomic.LoadUint64(&s.localTx)}
	}
	return out, true
}

// 系統管理員小程式有沒有在跑，以及核心事件啟動失敗的代碼
func netHelperState() (running bool, fail uint64) {
	if netView == nil {
		return false, 0
	}
	if secSince(nowSec(), atomic.LoadUint64(&netView.alive)) > 5 {
		return false, 0
	}
	return true, atomic.LoadUint64(&netView.fail)
}

// 對外那張網卡的累計收發量，不需要系統管理員
func nicOctets() (rx, tx uint64, idx uint32) {
	if windows.GetBestInterfaceEx(&windows.SockaddrInet4{Addr: [4]byte{1, 1, 1, 1}}, &idx) != nil {
		return 0, 0, 0
	}
	row := windows.MibIfRow2{InterfaceIndex: idx}
	if windows.GetIfEntry2Ex(windows.MibIfEntryNormal, &row) != nil {
		return 0, 0, 0
	}
	return row.InOctets, row.OutOctets, idx
}
