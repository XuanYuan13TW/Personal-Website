package windows

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"sync"
)

// 只在測試用：模擬 Windows 認執行緒的互斥鎖
type Handle uintptr

var ERROR_ALREADY_EXISTS = errors.New("exists")

const (
	WAIT_OBJECT_0  = 0
	WAIT_ABANDONED = 128
)

var mu sync.Mutex
var owner string

func tid() string { l, _ := os.Readlink("/proc/thread-self"); return l }

var Bad int

func CreateMutex(a any, b bool, n *uint16) (Handle, error) { return 1, nil }
func CloseHandle(Handle) error                             { return nil }
func WaitForSingleObject(h Handle, ms uint32) (uint32, error) {
	mu.Lock()
	owner = tid()
	return 0, nil
}
func ReleaseMutex(Handle) error {
	if owner != tid() {
		Bad++
	}
	owner = ""
	mu.Unlock()
	return nil
}

var _ = strings.Cut
var _ = strconv.Itoa

const (
	FILE_ATTRIBUTE_HIDDEN = 2
	FILE_ATTRIBUTE_NORMAL = 128
)

var Hid int

func SetFileAttributes(n *uint16, a uint32) error {
	if a == 2 {
		Hid++
	}
	return nil
}
