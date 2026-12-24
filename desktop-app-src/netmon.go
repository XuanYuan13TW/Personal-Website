package main

// 網路檢測：列出各程式的連線數與即時流量（cyrus 2026-12-24 要求「看誰在佔用網路」）
// 連線清單用 GetExtendedTcpTable／GetExtendedUdpTable，一般權限就能讀。
// 每條連線的傳輸量用 GetPerTcpConnectionEStats，但要先用 SetPerTcpConnectionEStats 開啟統計，
// 開啟需要系統管理員權限。所以一般情況只顯示連線數；使用者按「取得流量」時，
// 以系統管理員身分啟動 --net-enable 小程式，在背景持續替新連線開啟統計 30 分鐘。

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	iphlpapi                = windows.NewLazySystemDLL("iphlpapi.dll")
	procGetExtendedTcpTable = iphlpapi.NewProc("GetExtendedTcpTable")
	procGetExtendedUdpTable = iphlpapi.NewProc("GetExtendedUdpTable")
	procGetPerTcpEStats     = iphlpapi.NewProc("GetPerTcpConnectionEStats")
	procSetPerTcpEStats     = iphlpapi.NewProc("SetPerTcpConnectionEStats")
	procGetPerTcp6EStats    = iphlpapi.NewProc("GetPerTcp6ConnectionEStats")
	procSetPerTcp6EStats    = iphlpapi.NewProc("SetPerTcp6ConnectionEStats")
)

const (
	afInet          = 2
	afInet6         = 23
	tcpTableOwnerPidAll = 5
	udpTableOwnerPid    = 1
	tcpStateEstab   = 5
	estatsData      = 1 // TcpConnectionEstatsData
)

// MIB_TCPROW（給 EStats 用）
type tcpRow struct {
	State, LocalAddr, LocalPort, RemoteAddr, RemotePort uint32
}

// MIB_TCP6ROW
type tcp6Row struct {
	State         uint32
	LocalAddr     [16]byte
	LocalScopeId  uint32
	LocalPort     uint32
	RemoteAddr    [16]byte
	RemoteScopeId uint32
	RemotePort    uint32
}

// TCP_ESTATS_DATA_ROD_v0 只取前面需要的欄位，整體大小 96
type estatsDataRod struct {
	DataBytesOut, DataSegsOut, DataBytesIn, DataSegsIn, SegsOut, SegsIn uint64
	SoftErrors, SoftErrorReason, SndUna, SndNxt, SndMax               uint32
	_                                                                  uint32
	ThruBytesAcked                                                     uint64
	RcvNxt                                                             uint32
	_                                                                  uint32
	ThruBytesReceived                                                  uint64
}

type conn struct {
	pid    uint32
	key    string
	remote string
	v4     *tcpRow
	v6     *tcp6Row
}

type NetProc struct {
	Name   string  `json:"name"`
	Pids   int     `json:"pids"`
	Conns  int     `json:"conns"`
	Udp    int     `json:"udp"`
	Remote int     `json:"remote"`
	Rx     float64 `json:"rx"` // 每秒下載位元組
	Tx     float64 `json:"tx"`
}

type NetSnap struct {
	Procs   []NetProc `json:"procs"`
	Stats   bool      `json:"stats"` // 有沒有流量資料
	Elapsed float64   `json:"elapsed"`
}

var (
	netMu    sync.Mutex
	netLast  = map[string][2]uint64{}
	netLastT time.Time
	nameCache = map[uint32]string{}
)

func tableBuf(proc *windows.LazyProc, af, class uintptr) []byte {
	size := uint32(64 * 1024)
	for i := 0; i < 5; i++ {
		buf := make([]byte, size)
		r, _, _ := proc.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)), 0, af, class, 0)
		if r == 0 {
			return buf
		}
		if r != 122 { // ERROR_INSUFFICIENT_BUFFER
			return nil
		}
		size += 16 * 1024
	}
	return nil
}

func ip4(a uint32) string {
	b := (*[4]byte)(unsafe.Pointer(&a))
	return itoa(int(b[0])) + "." + itoa(int(b[1])) + "." + itoa(int(b[2])) + "." + itoa(int(b[3]))
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}

func listTCP() []conn {
	var out []conn
	if buf := tableBuf(procGetExtendedTcpTable, afInet, tcpTableOwnerPidAll); buf != nil {
		n := *(*uint32)(unsafe.Pointer(&buf[0]))
		for i := uint32(0); i < n; i++ {
			off := 4 + uintptr(i)*24
			if int(off)+24 > len(buf) {
				break
			}
			r := (*[6]uint32)(unsafe.Pointer(&buf[off]))
			if r[0] != tcpStateEstab {
				continue
			}
			row := &tcpRow{r[0], r[1], r[2], r[3], r[4]}
			key := "4:" + itoa(int(r[1])) + ":" + itoa(int(r[2])) + ":" + itoa(int(r[3])) + ":" + itoa(int(r[4]))
			out = append(out, conn{pid: r[5], key: key, remote: ip4(r[3]), v4: row})
		}
	}
	if buf := tableBuf(procGetExtendedTcpTable, afInet6, tcpTableOwnerPidAll); buf != nil {
		n := *(*uint32)(unsafe.Pointer(&buf[0]))
		const sz = 56
		for i := uint32(0); i < n; i++ {
			off := 4 + uintptr(i)*sz
			if int(off)+sz > len(buf) {
				break
			}
			p := buf[off : off+sz]
			state := *(*uint32)(unsafe.Pointer(&p[48]))
			if state != tcpStateEstab {
				continue
			}
			row := &tcp6Row{State: state}
			copy(row.LocalAddr[:], p[0:16])
			row.LocalScopeId = *(*uint32)(unsafe.Pointer(&p[16]))
			row.LocalPort = *(*uint32)(unsafe.Pointer(&p[20]))
			copy(row.RemoteAddr[:], p[24:40])
			row.RemoteScopeId = *(*uint32)(unsafe.Pointer(&p[40]))
			row.RemotePort = *(*uint32)(unsafe.Pointer(&p[44]))
			pid := *(*uint32)(unsafe.Pointer(&p[52]))
			key := "6:" + string(row.LocalAddr[:]) + itoa(int(row.LocalPort)) + string(row.RemoteAddr[:]) + itoa(int(row.RemotePort))
			out = append(out, conn{pid: pid, key: key, remote: string(row.RemoteAddr[:]), v6: row})
		}
	}
	return out
}

func udpCounts() map[uint32]int {
	m := map[uint32]int{}
	for _, af := range []uintptr{afInet, afInet6} {
		buf := tableBuf(procGetExtendedUdpTable, af, udpTableOwnerPid)
		if buf == nil {
			continue
		}
		n := *(*uint32)(unsafe.Pointer(&buf[0]))
		sz := uintptr(12)
		pidOff := uintptr(8)
		if af == afInet6 {
			sz, pidOff = 28, 24
		}
		for i := uint32(0); i < n; i++ {
			off := 4 + uintptr(i)*sz
			if int(off+sz) > len(buf) {
				break
			}
			m[*(*uint32)(unsafe.Pointer(&buf[off+pidOff]))]++
		}
	}
	return m
}

// 開啟某條連線的統計（需要系統管理員）
func enableStats(c conn) bool {
	on := byte(1)
	var r uintptr
	if c.v4 != nil {
		r, _, _ = procSetPerTcpEStats.Call(uintptr(unsafe.Pointer(c.v4)), estatsData, uintptr(unsafe.Pointer(&on)), 0, 1, 0)
	} else {
		r, _, _ = procSetPerTcp6EStats.Call(uintptr(unsafe.Pointer(c.v6)), estatsData, uintptr(unsafe.Pointer(&on)), 0, 1, 0)
	}
	return r == 0
}

// 讀某條連線累計收發位元組；沒開統計會失敗
func readStats(c conn) (in, out uint64, ok bool) {
	var rod estatsDataRod
	var rw byte
	var r uintptr
	proc := procGetPerTcpEStats
	row := uintptr(unsafe.Pointer(c.v4))
	if c.v6 != nil {
		proc, row = procGetPerTcp6EStats, uintptr(unsafe.Pointer(c.v6))
	}
	r, _, _ = proc.Call(row, estatsData,
		uintptr(unsafe.Pointer(&rw)), 0, 1,
		0, 0, 0,
		uintptr(unsafe.Pointer(&rod)), 0, unsafe.Sizeof(rod))
	if r != 0 || rw == 0 {
		return 0, 0, false
	}
	return rod.DataBytesIn, rod.DataBytesOut, true
}

func procName(pid uint32) string {
	if pid == 0 {
		return "System Idle"
	}
	if pid == 4 {
		return "System"
	}
	if n, ok := nameCache[pid]; ok {
		return n
	}
	name := "PID " + itoa(int(pid))
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err == nil {
		buf := make([]uint16, 1024)
		size := uint32(len(buf))
		if windows.QueryFullProcessImageName(h, 0, &buf[0], &size) == nil {
			name = filepath.Base(windows.UTF16ToString(buf[:size]))
		}
		windows.CloseHandle(h)
	}
	nameCache[pid] = name
	return name
}

func netSnapshot() NetSnap {
	netMu.Lock()
	defer netMu.Unlock()
	if len(nameCache) > 2000 {
		nameCache = map[uint32]string{}
	}
	now := time.Now()
	dt := now.Sub(netLastT).Seconds()
	conns := listTCP()
	udp := udpCounts()
	type agg struct {
		p       NetProc
		pids    map[uint32]bool
		remotes map[string]bool
	}
	by := map[string]*agg{}
	get := func(pid uint32) *agg {
		n := procName(pid)
		a := by[n]
		if a == nil {
			a = &agg{p: NetProc{Name: strings.TrimSuffix(n, ".exe")}, pids: map[uint32]bool{}, remotes: map[string]bool{}}
			by[n] = a
		}
		a.pids[pid] = true
		return a
	}
	stats := false
	cur := map[string][2]uint64{}
	for _, c := range conns {
		a := get(c.pid)
		a.p.Conns++
		a.remotes[c.remote] = true
		in, out, ok := readStats(c)
		if !ok {
			continue
		}
		stats = true
		cur[c.key] = [2]uint64{in, out}
		if prev, had := netLast[c.key]; had && dt > 0.2 && dt < 30 && in >= prev[0] && out >= prev[1] {
			a.p.Rx += float64(in-prev[0]) / dt
			a.p.Tx += float64(out-prev[1]) / dt
		}
	}
	for pid, n := range udp {
		get(pid).p.Udp += n
	}
	netLast, netLastT = cur, now
	list := make([]NetProc, 0, len(by))
	for _, a := range by {
		a.p.Pids = len(a.pids)
		a.p.Remote = len(a.remotes)
		list = append(list, a.p)
	}
	sort.Slice(list, func(i, j int) bool {
		si, sj := list[i].Rx+list[i].Tx, list[j].Rx+list[j].Tx
		if si != sj {
			return si > sj
		}
		if list[i].Conns != list[j].Conns {
			return list[i].Conns > list[j].Conns
		}
		return list[i].Udp > list[j].Udp
	})
	return NetSnap{Procs: list, Stats: stats, Elapsed: dt}
}

// 以系統管理員身分啟動自己，在背景開啟連線統計
func netElevate() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	return windows.ShellExecute(0, utf16("runas"), utf16(exe), utf16("--net-enable"), nil, windows.SW_HIDE) == nil
}

// --net-enable：每 2 秒替所有連線開啟統計，30 分鐘後自動結束
func runNetEnable() {
	end := time.Now().Add(30 * time.Minute)
	seen := map[string]bool{}
	for time.Now().Before(end) {
		for _, c := range listTCP() {
			if !seen[c.key] {
				if enableStats(c) {
					seen[c.key] = true
				}
			}
		}
		if len(seen) > 20000 {
			seen = map[string]bool{}
		}
		time.Sleep(2 * time.Second)
	}
}
