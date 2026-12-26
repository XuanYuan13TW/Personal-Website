// 主程式和麥克風外掛共用的一小塊記憶體。格式要跟 dsp/zz13mic.c 一致。
package main

import (
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	ringLen   = 32768 // 一定要是 2 的次方
	ringData  = 4096
	ringBytes = ringData + ringLen*4
	ringMagic = 0x314D5A5A
	micRate   = 48000
)

type ringHead struct {
	magic, rate     uint32
	written         uint64
	pcGain, micGain uint32 // float32 的位元
	active, beat    uint32
}

type ring struct {
	file, mapping windows.Handle
	addr          uintptr
	head          *ringHead
	data          *[ringLen]float32
}

func ringPath() string {
	d := os.Getenv("ProgramData")
	if d == "" {
		d = `C:\ProgramData`
	}
	return filepath.Join(d, "ZhaiZhaiZai13Audio", "mic.bin")
}

func openRing() (*ring, error) {
	p := ringPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return nil, err
	}
	// 標成暫存檔，Windows 就會盡量留在記憶體，不一直寫進硬碟
	f, err := windows.CreateFile(utf16(p), windows.GENERIC_READ|windows.GENERIC_WRITE, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil, windows.OPEN_ALWAYS, windows.FILE_ATTRIBUTE_TEMPORARY, 0)
	if err != nil {
		return nil, err
	}
	m, err := windows.CreateFileMapping(f, nil, windows.PAGE_READWRITE, 0, ringBytes, nil)
	if err != nil {
		_ = windows.CloseHandle(f)
		return nil, err
	}
	a, err := windows.MapViewOfFile(m, windows.FILE_MAP_WRITE|windows.FILE_MAP_READ, 0, 0, ringBytes)
	if err != nil {
		_ = windows.CloseHandle(m)
		_ = windows.CloseHandle(f)
		return nil, err
	}
	base := *(*unsafe.Pointer)(unsafe.Pointer(&a)) // 系統給的位址，不歸 Go 管理
	r := &ring{file: f, mapping: m, addr: a, head: (*ringHead)(base), data: (*[ringLen]float32)(unsafe.Add(base, ringData))}
	if r.head.magic != 0 && r.head.magic != ringMagic {
		r.close()
		return nil, errors.New("共用的檔案格式不對：" + p)
	}
	r.head.magic, r.head.rate = ringMagic, micRate
	return r, nil
}

func (r *ring) close() {
	_ = windows.UnmapViewOfFile(r.addr)
	_ = windows.CloseHandle(r.mapping)
	_ = windows.CloseHandle(r.file)
}

// 把一段單聲道的聲音放進去，回傳這段最大的音量
func (r *ring) write(mono []float32) float32 {
	w := atomic.LoadUint64(&r.head.written)
	var peak float32
	for i, v := range mono {
		r.data[(w+uint64(i))&(ringLen-1)] = v
		peak = max(peak, v, -v)
	}
	atomic.StoreUint64(&r.head.written, w+uint64(len(mono)))
	return peak
}
