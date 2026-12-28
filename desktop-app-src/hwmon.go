package main

// 電腦監控（作者 2026-12-28 要求）：CPU、顯示卡、記憶體、硬碟的佔用、溫度和型號。
// 這裡的都不用系統管理員。CPU 溫度要另外裝驅動，見 cputemp.go。
// 網頁來要資料才開始讀，每 3 秒一次，10 秒沒人要就停。

import (
	"encoding/binary"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	monStep = 3 * time.Second
	monIdle = 10 * time.Second
)

var (
	gdi32               = windows.NewLazySystemDLL("gdi32.dll")
	procKmtEnum         = gdi32.NewProc("D3DKMTEnumAdapters2")
	procKmtQuery        = gdi32.NewProc("D3DKMTQueryAdapterInfo")
	procKmtClose        = gdi32.NewProc("D3DKMTCloseAdapter")
	pdhDll              = windows.NewLazySystemDLL("pdh.dll")
	procPdhOpen         = pdhDll.NewProc("PdhOpenQueryW")
	procPdhAdd          = pdhDll.NewProc("PdhAddEnglishCounterW")
	procPdhCollect      = pdhDll.NewProc("PdhCollectQueryData")
	procPdhValue        = pdhDll.NewProc("PdhGetFormattedCounterValue")
	procPdhArray        = pdhDll.NewProc("PdhGetFormattedCounterArrayW")
	kernel32            = windows.NewLazySystemDLL("kernel32.dll")
	procGlobalMemory    = kernel32.NewProc("GlobalMemoryStatusEx")
	procFirmwareTable   = kernel32.NewProc("GetSystemFirmwareTable")
	nvmlDll             = windows.NewLazySystemDLL("nvml.dll")
	procNvInit          = nvmlDll.NewProc("nvmlInit_v2")
	procNvCount         = nvmlDll.NewProc("nvmlDeviceGetCount_v2")
	procNvHandle        = nvmlDll.NewProc("nvmlDeviceGetHandleByIndex_v2")
	procNvName          = nvmlDll.NewProc("nvmlDeviceGetName")
	procNvPower         = nvmlDll.NewProc("nvmlDeviceGetPowerUsage")
	procNvFan           = nvmlDll.NewProc("nvmlDeviceGetFanSpeed")
	procNvTemp          = nvmlDll.NewProc("nvmlDeviceGetTemperature")
	procGetLogicalDrive = kernel32.NewProc("GetLogicalDrives")
)

// 讀不到的數字是 null，畫面顯示「—」
type monCPU struct {
	Name    string `json:"name"`
	Cores   int    `json:"cores"`
	Threads int    `json:"threads"`
	Use     *int   `json:"use"`
	Temp    *int   `json:"temp"`
	Watt    *int   `json:"watt"`
}

type monGPU struct {
	Name string `json:"name"`
	MB   int    `json:"mb"` // 專用記憶體
	Use  *int   `json:"use"`
	Temp *int   `json:"temp"`
	Watt *int   `json:"watt"`
	Fan  *int   `json:"fan"`    // 轉速
	Pct  *int   `json:"fanPct"` // 只有百分比時（NVIDIA）
	luid string
}

type monMem struct {
	Use     *int        `json:"use"`
	TotalMB int         `json:"totalMB"`
	UsedMB  int         `json:"usedMB"`
	Modules []memModule `json:"modules"`
}

type monDisk struct {
	Name    string `json:"name"`
	GB      int    `json:"gb"` // 1 GB = 10 億位元組，跟包裝上寫的一樣
	Kind    string `json:"kind"`
	Letters string `json:"letters"`
	Use     *int   `json:"use"`
	Temp    *int   `json:"temp"`
	num     int
}

type monSnap struct {
	Ready bool      `json:"ready"`
	CPU   monCPU    `json:"cpu"`
	GPUs  []monGPU  `json:"gpus"`
	Mem   monMem    `json:"mem"`
	Disks []monDisk `json:"disks"`
	Board string    `json:"board"`
	Conf  monConf   `json:"conf"`
	Fans  fanState  `json:"fans"`
	Temp  tempState `json:"cpuTemp"`
	Procs []monProc `json:"procs"` // 各程式用量，電腦監控頁開著才讀
	Cost  float64   `json:"cost"`  // 讀這一次花幾毫秒
}

var (
	hwMu    sync.Mutex
	monLast monSnap
	monAsk  time.Time // 網頁最後一次來要的時間
	monFull time.Time // 電腦監控頁最後一次來要的時間，開著才讀顯示卡瓦數
	monRun  bool
)

// 馬上回傳最近一次的結果，不等硬體，畫面才不會卡住
func monRead(full bool) monSnap {
	hwMu.Lock()
	defer hwMu.Unlock()
	now := time.Now()
	if now.Sub(monAsk) > monIdle {
		monLast.Ready = false // 停了一陣子，舊的數字不能用
	}
	monAsk = now
	if full {
		monFull = now
	}
	if !monRun {
		monRun = true
		go monLoop()
	}
	return monLast
}

func monLoop() {
	m := &hwMonitor{}
	defer m.close()
	for first := true; ; first = false {
		hwMu.Lock()
		if time.Since(monAsk) > monIdle {
			monRun = false
			hwMu.Unlock()
			return
		}
		full := time.Since(monFull) < monIdle
		hwMu.Unlock()
		t := time.Now()
		s := m.sample(full)
		s.Cost = math.Round(float64(time.Since(t).Microseconds())/100) / 10
		s.Ready = !first // 佔用要兩次讀數相減才算得出來
		hwMu.Lock()
		if s.Ready {
			monLast = s
		}
		hwMu.Unlock()
		if first {
			time.Sleep(time.Second)
		} else {
			time.Sleep(monStep)
		}
	}
}

type hwMonitor struct {
	fixed   monSnap // 型號，一分鐘才重查一次
	fixedAt time.Time
	query   uintptr
	cpu     uintptr
	gpu     uintptr
	kmt     []kmtAdapter
	disk    map[int][2]int64 // 上一次的閒置時間、讀取時間
	temp    map[int]*int     // 硬碟溫度，30 秒讀一次
	tempAt  time.Time
	want    windows.Handle
	procs   map[uint32]procRaw // 上一次的各程式累計
	procAt  time.Time
	titles  map[string]string // 檔名對到程式自己寫的名稱
}

func num(v float64) *int { n := int(math.Round(v)); return &n }

func (m *hwMonitor) sample(full bool) monSnap {
	if m.query == 0 {
		m.openCounters()
	}
	if m.want == 0 {
		m.want = askCPUTemp()
	}
	if time.Since(m.fixedAt) > time.Minute {
		m.fixedAt = time.Now()
		m.readFixed()
	}
	s := m.fixed
	s.GPUs = append([]monGPU{}, m.fixed.GPUs...)
	s.Disks = append([]monDisk{}, m.fixed.Disks...)

	var names []string
	var vals []float64
	if m.query != 0 {
		procPdhCollect.Call(m.query)
		if v, ok := counterValue(m.cpu); ok {
			s.CPU.Use = num(min(100, max(0, v)))
		}
		var ok bool
		if names, vals, ok = counterArray(m.gpu); ok {
			load := gpuLoads(names, vals)
			for i := range s.GPUs {
				s.GPUs[i].Use = num(load[s.GPUs[i].luid])
			}
		}
	}
	if full {
		s.Procs = m.readProcs(gpuByPid(names, vals))
	} else {
		m.procs = nil
	}
	for i := range s.GPUs {
		s.GPUs[i].Temp, s.GPUs[i].Fan = m.kmt[i].sensors()
	}
	if full {
		nvidiaExtra(s.GPUs)
	}

	st := struct {
		Size, Load uint32
		Num        [7]uint64
	}{Size: 64}
	if r, _, _ := procGlobalMemory.Call(uintptr(unsafe.Pointer(&st))); r != 0 {
		s.Mem.Use = num(float64(st.Load))
		s.Mem.TotalMB, s.Mem.UsedMB = int(st.Num[0]>>20), int((st.Num[0]-st.Num[1])>>20)
	}

	readTemp := time.Since(m.tempAt) > 30*time.Second
	if readTemp {
		m.tempAt, m.temp = time.Now(), map[int]*int{}
	}
	now := map[int][2]int64{}
	for i := range s.Disks {
		d := &s.Disks[i]
		h, err := openDisk(d.num)
		if err != nil {
			continue
		}
		if idle, at, ok := diskTimes(h); ok {
			now[d.num] = [2]int64{idle, at}
			if v, ok := diskBusy(m.disk[d.num][0], m.disk[d.num][1], idle, at); ok {
				d.Use = num(v)
			}
		}
		if readTemp {
			m.temp[d.num] = diskTemp(h)
		}
		windows.CloseHandle(h)
		d.Temp = m.temp[d.num]
	}
	m.disk = now

	s.CPU.Temp, s.CPU.Watt, s.Temp = readCPUTemp()
	s.Fans = readFans(s.Temp)
	return s
}

func (m *hwMonitor) close() {
	if m.query != 0 {
		pdhDll.NewProc("PdhCloseQuery").Call(m.query)
	}
	m.closeKmt()
	if m.want != 0 {
		windows.CloseHandle(m.want)
	}
}

// ---------- 型號 ----------

func regText(path, name string) string {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, path, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	s, _, _ := k.GetStringValue(name)
	return cleanName(s)
}

func cpuName() string {
	return regText(`HARDWARE\DESCRIPTION\System\CentralProcessor\0`, "ProcessorNameString")
}

func (m *hwMonitor) readFixed() {
	f := &m.fixed
	if f.CPU.Name == "" { // 開機後不會變的只查一次
		f.CPU.Name = cpuName()
		f.CPU.Cores, f.CPU.Threads = cpuCores()
		f.Board = strings.TrimSpace(regText(biosKey, "BaseBoardManufacturer") + " " + regText(biosKey, "BaseBoardProduct"))
		f.Mem.Modules = parseMemory(smbios())
	}
	m.closeKmt()
	m.kmt = kmtAdapters()
	f.GPUs = []monGPU{}
	for _, a := range m.kmt {
		f.GPUs = append(f.GPUs, monGPU{Name: a.name, MB: a.mb, luid: a.luid})
	}
	f.Disks = listDisks()
	f.Conf = readConf()
}

func cpuCores() (cores, threads int) {
	const relationCore = 0
	proc := kernel32.NewProc("GetLogicalProcessorInformationEx")
	var n uint32
	proc.Call(relationCore, 0, uintptr(unsafe.Pointer(&n)))
	if n == 0 {
		return
	}
	buf := make([]byte, n)
	if r, _, _ := proc.Call(relationCore, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n))); r == 0 {
		return
	}
	for b := buf[:n]; len(b) >= 8; {
		size := int(binary.LittleEndian.Uint32(b[4:]))
		if size < 8 || size > len(b) {
			break
		}
		cores++
		b = b[size:]
	}
	t, _, _ := kernel32.NewProc("GetActiveProcessorCount").Call(0xFFFF)
	return cores, int(t)
}

func smbios() []byte {
	const rsmb = 0x52534D42
	n, _, _ := procFirmwareTable.Call(rsmb, 0, 0, 0)
	if n <= 8 {
		return nil
	}
	buf := make([]byte, n)
	if r, _, _ := procFirmwareTable.Call(rsmb, 0, uintptr(unsafe.Pointer(&buf[0])), n); r != n {
		return nil
	}
	return buf[8:]
}

// ---------- 效能計數器：CPU 和顯示卡佔用，跟工作管理員同一個來源 ----------

func (m *hwMonitor) openCounters() {
	if r, _, _ := procPdhOpen.Call(0, 0, uintptr(unsafe.Pointer(&m.query))); r != 0 {
		m.query = 0
		return
	}
	add := func(path string) (h uintptr) {
		if r, _, _ := procPdhAdd.Call(m.query, uintptr(unsafe.Pointer(utf16(path))), 0, uintptr(unsafe.Pointer(&h))); r != 0 {
			return 0
		}
		return h
	}
	if m.cpu = add(`\Processor Information(_Total)\% Processor Utility`); m.cpu == 0 {
		m.cpu = add(`\Processor(_Total)\% Processor Time`)
	}
	m.gpu = add(`\GPU Engine(*)\Utilization Percentage`)
}

const pdhDouble = 0x200 | 0x8000 // 小數，不要自動截在 100

type pdhValue struct {
	Status uint32
	_      uint32
	Value  float64
}

type pdhItem struct {
	Name *uint16
	Val  pdhValue
}

func counterValue(h uintptr) (float64, bool) {
	var v pdhValue
	if h == 0 {
		return 0, false
	}
	r, _, _ := procPdhValue.Call(h, pdhDouble, 0, uintptr(unsafe.Pointer(&v)))
	return v.Value, r == 0 && v.Status <= 1
}

func counterArray(h uintptr) (names []string, vals []float64, ok bool) {
	if h == 0 {
		return
	}
	var size, n uint32
	const moreData = 0x800007D2
	if r, _, _ := procPdhArray.Call(h, pdhDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&n)), 0); uint32(r) != moreData || size == 0 {
		return
	}
	buf := make([]uint64, size/8+1) // 用 uint64 才會對齊
	if r, _, _ := procPdhArray.Call(h, pdhDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&buf[0]))); r != 0 {
		return
	}
	for _, it := range unsafe.Slice((*pdhItem)(unsafe.Pointer(&buf[0])), n) {
		if it.Val.Status <= 1 {
			names = append(names, windows.UTF16PtrToString(it.Name))
			vals = append(vals, it.Val.Value)
		}
	}
	return names, vals, true
}

// ---------- 顯示卡：名稱、記憶體、溫度，各廠牌都走 Windows 的同一個介面 ----------

type kmtAdapter struct {
	handle uint32
	luid   string
	name   string
	mb     int
}

func kmtQuery(handle, kind uint32, p unsafe.Pointer, size uintptr) bool {
	q := struct {
		Handle, Type uint32
		Data         unsafe.Pointer
		Size         uint32
	}{handle, kind, p, uint32(size)}
	r, _, _ := procKmtQuery.Call(uintptr(unsafe.Pointer(&q)))
	return r == 0
}

func kmtClose(h uint32) { procKmtClose.Call(uintptr(unsafe.Pointer(&h))) }

func (m *hwMonitor) closeKmt() {
	for _, a := range m.kmt {
		kmtClose(a.handle)
	}
	m.kmt = nil
}

func kmtAdapters() []kmtAdapter {
	type info struct {
		Handle, LuidLow, LuidHigh, Sources, Precise uint32
	}
	if procKmtEnum.Find() != nil { // Windows 8 以前
		return nil
	}
	list := make([]info, 32)
	e := struct {
		Num  uint32
		List *info
	}{uint32(len(list)), &list[0]}
	if r, _, _ := procKmtEnum.Call(uintptr(unsafe.Pointer(&e))); r != 0 {
		return nil
	}
	out := []kmtAdapter{}
	seen := map[string]bool{}
	for _, a := range list[:min(int(e.Num), len(list))] {
		luid := fmt.Sprintf("0x%08x_0x%08x", a.LuidHigh, a.LuidLow)
		var kind uint32
		var reg [4][260]uint16
		var seg [3]uint64
		// 第 0 位元是能算圖，第 2 位元是軟體模擬的
		ok := kmtQuery(a.Handle, 15, unsafe.Pointer(&kind), 4) && kind&1 != 0 && kind&4 == 0 &&
			!seen[luid]
		if !ok {
			kmtClose(a.Handle)
			continue
		}
		seen[luid] = true
		// 沒接螢幕的顯示卡（筆電常見）要用 54 問。都問不到名稱也照樣列出來
		if !kmtQuery(a.Handle, 8, unsafe.Pointer(&reg), unsafe.Sizeof(reg)) || reg[0][0] == 0 {
			kmtQuery(a.Handle, 54, unsafe.Pointer(&reg), unsafe.Sizeof(reg))
		}
		kmtQuery(a.Handle, 3, unsafe.Pointer(&seg), unsafe.Sizeof(seg))
		out = append(out, kmtAdapter{a.Handle, luid, cleanName(windows.UTF16ToString(reg[0][:])), int(seg[0] >> 20)})
	}
	// 獨立顯示卡排前面
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j].mb > out[j-1].mb; j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

func (a kmtAdapter) sensors() (temp, fan *int) {
	var p struct { // D3DKMT_ADAPTER_PERFDATA，64 位元組
		Index              uint32
		_                  uint32
		Freq               [5]uint64
		Fan, Power, Temp   uint32
		PowerStateOverride uint8
	}
	if !kmtQuery(a.handle, 62, unsafe.Pointer(&p), unsafe.Sizeof(p)) {
		return nil, nil
	}
	if t, ok := saneTemp(float64(p.Temp) / 10); ok {
		temp = num(t)
	}
	if p.Fan > 0 && p.Fan < 15000 { // 0 分不出是停轉還是沒回報
		fan = num(float64(p.Fan))
	}
	return
}

var nvReady = sync.OnceValue(func() bool {
	if nvmlDll.Load() != nil || procNvInit.Find() != nil {
		return false
	}
	r, _, _ := procNvInit.Call()
	return r == 0
})

// NVIDIA 才有的：瓦數，以及 Windows 沒給溫度時的備案
func nvidiaExtra(l []monGPU) {
	any := false
	for _, g := range l {
		any = any || strings.Contains(strings.ToUpper(g.Name), "NVIDIA")
	}
	if !any || !nvReady() {
		return
	}
	var n uint32
	procNvCount.Call(uintptr(unsafe.Pointer(&n)))
	used := map[int]bool{}
	for i := uint32(0); i < n; i++ {
		var h uintptr
		if r, _, _ := procNvHandle.Call(uintptr(i), uintptr(unsafe.Pointer(&h))); r != 0 {
			continue
		}
		name := make([]byte, 96)
		procNvName.Call(h, uintptr(unsafe.Pointer(&name[0])), uintptr(len(name)))
		want := cleanName(windows.ByteSliceToString(name))
		for k := range l {
			if used[k] || !strings.EqualFold(l[k].Name, want) {
				continue
			}
			used[k] = true
			var mw, t uint32
			if r, _, _ := procNvPower.Call(h, uintptr(unsafe.Pointer(&mw))); r == 0 && mw > 0 {
				l[k].Watt = num(float64(mw) / 1000)
			}
			if r, _, _ := procNvFan.Call(h, uintptr(unsafe.Pointer(&t))); r == 0 && t <= 100 {
				l[k].Pct = num(float64(t))
			}
			t = 0
			if l[k].Temp == nil {
				if r, _, _ := procNvTemp.Call(h, 0, uintptr(unsafe.Pointer(&t))); r == 0 && t > 0 {
					l[k].Temp = num(float64(t))
				}
			}
			break
		}
	}
}

// ---------- 硬碟：開啟時不要求讀寫權限，一般使用者就能查 ----------

func openRaw(path string) (windows.Handle, error) {
	return windows.CreateFile(utf16(path), 0, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, 0, 0)
}

func openDisk(n int) (windows.Handle, error) { return openRaw(`\\.\PhysicalDrive` + itoa(n)) }

func ioctl(h windows.Handle, code uint32, in, out []byte) (int, bool) {
	var n uint32
	var p *byte
	if len(in) > 0 {
		p = &in[0]
	}
	err := windows.DeviceIoControl(h, code, p, uint32(len(in)), &out[0], uint32(len(out)), &n, nil)
	// 型號後面還有資料放不下也沒關係
	return int(n), err == nil || err == windows.ERROR_MORE_DATA
}

func storageProperty(h windows.Handle, id uint32, size int) []byte {
	in, out := make([]byte, 12), make([]byte, size)
	binary.LittleEndian.PutUint32(in, id)
	n, ok := ioctl(h, 0x2D1400, in, out)
	if !ok {
		return nil
	}
	return out[:n]
}

func listDisks() []monDisk {
	letters := diskLetters()
	out := []monDisk{}
	for n := 0; n < 32; n++ {
		h, err := openDisk(n)
		if err != nil {
			continue
		}
		d := monDisk{num: n, Letters: letters[n]}
		p := storageProperty(h, 0, 1024)
		if len(p) >= 32 {
			text := func(at int) string {
				o := int(binary.LittleEndian.Uint32(p[at:]))
				if o == 0 || o >= len(p) {
					return ""
				}
				return windows.ByteSliceToString(p[o:])
			}
			d.Name = diskName(text(12), text(16))
		}
		geo := make([]byte, 256)
		if g, ok := ioctl(h, 0x700A0, nil, geo); ok && g >= 32 {
			d.GB = int(math.Round(float64(binary.LittleEndian.Uint64(geo[24:])) / 1e9))
		}
		if q := storageProperty(h, 7, 12); len(q) >= 9 {
			d.Kind = map[bool]string{true: "HDD", false: "SSD"}[q[8] != 0]
		}
		windows.CloseHandle(h)
		virtual := len(p) >= 32 && (p[28] == 14 || p[28] == 15) // 掛載的映像檔
		if d.GB > 0 && !virtual {
			out = append(out, d)
		}
	}
	return out
}

// 每顆硬碟上有哪些磁碟代號
func diskLetters() map[int]string {
	out := map[int]string{}
	mask, _, _ := procGetLogicalDrive.Call()
	for i := 0; i < 26; i++ {
		if mask>>i&1 == 0 {
			continue
		}
		l := string(rune('A' + i))
		if windows.GetDriveType(utf16(l+`:\`)) == windows.DRIVE_REMOTE {
			continue
		}
		h, err := openRaw(`\\.\` + l + ":")
		if err != nil {
			continue
		}
		buf := make([]byte, 512)
		if n, ok := ioctl(h, 0x560000, nil, buf); ok && n >= 32 {
			d := int(binary.LittleEndian.Uint32(buf[8:]))
			out[d] = strings.TrimSpace(out[d] + " " + l + ":")
		}
		windows.CloseHandle(h)
	}
	return out
}

// DISK_PERFORMANCE：閒置時間和讀取當下的時間
func diskTimes(h windows.Handle) (idle, at int64, ok bool) {
	b := make([]byte, 88)
	if n, ok := ioctl(h, 0x70020, nil, b); !ok || n < 64 {
		return 0, 0, false
	}
	return int64(binary.LittleEndian.Uint64(b[32:])), int64(binary.LittleEndian.Uint64(b[56:])), true
}

func diskTemp(h windows.Handle) *int {
	p := storageProperty(h, 52, 512)
	if len(p) < 40 || binary.LittleEndian.Uint16(p[12:]) == 0 {
		return nil
	}
	if t, ok := saneTemp(float64(int16(binary.LittleEndian.Uint16(p[26:])))); ok {
		return num(t)
	}
	return nil
}

// ---------- 各程式的用量 ----------

func listProcs() map[uint32]procRaw {
	const processInfo, tooSmall = 5, windows.STATUS_INFO_LENGTH_MISMATCH
	size := uint32(512 << 10)
	var buf []uint64
	for i := 0; ; i++ {
		buf = make([]uint64, size/8)
		var need uint32
		err := windows.NtQuerySystemInformation(processInfo, unsafe.Pointer(&buf[0]), size, &need)
		if err == nil {
			break
		}
		if err != tooSmall || i == 5 {
			return nil
		}
		size = (max(need, size) + 128<<10) &^ 7
	}
	out := map[uint32]procRaw{}
	for at := uintptr(0); at+unsafe.Sizeof(windows.SYSTEM_PROCESS_INFORMATION{}) <= uintptr(size); {
		p := (*windows.SYSTEM_PROCESS_INFORMATION)(unsafe.Add(unsafe.Pointer(&buf[0]), at))
		out[uint32(p.UniqueProcessID)] = procRaw{
			name:   strings.ToLower(p.ImageName.String()),
			parent: uint32(p.InheritedFromUniqueProcessID),
			born:   p.CreateTime,
			cpu:    p.UserTime + p.KernelTime,
			mem:    uint64(p.WorkingSetPrivateSize),
			io:     uint64(p.ReadTransferCount) + uint64(p.WriteTransferCount),
		}
		if p.NextEntryOffset == 0 {
			break
		}
		at += uintptr(p.NextEntryOffset)
	}
	return out
}

func (m *hwMonitor) readProcs(gpu map[uint32]map[string]float64) []monProc {
	cur, now := listProcs(), time.Now()
	prev, sec := m.procs, now.Sub(m.procAt).Seconds()
	m.procs, m.procAt = cur, now
	if prev == nil || cur == nil { // 第一次還沒有得比
		return nil
	}
	l := procUse(prev, cur, sec, m.fixed.CPU.Threads, gpu)
	if m.titles == nil {
		m.titles = map[string]string{}
	}
	pid := map[string]uint32{}
	for id, p := range cur {
		pid[p.name] = id
	}
	look := 0
	for i := range l {
		exe := l[i].Exe
		t, ok := m.titles[exe]
		if !ok && look < 30 { // 要打開檔案看，一次只查一些
			look++
			t = fileTitle(procPath(pid[exe]))
			m.titles[exe] = t
		}
		if t == "" {
			t = strings.TrimSuffix(exe, ".exe")
		}
		l[i].Name = t
	}
	return l
}

func procPath(pid uint32) string {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	size := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &size) != nil {
		return ""
	}
	return windows.UTF16ToString(buf[:size])
}
