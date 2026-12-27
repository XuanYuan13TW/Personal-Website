package windows

import (
	"errors"
	"sync"
	"sync/atomic"
	"time"
)

var ERROR_ALREADY_EXISTS = errors.New("exists")
var mu sync.Mutex
var N = map[string]int{}
var hs = map[int]string{}
var next int

func CreateMutex(_ any, _ bool, name string) (int, error) {
	mu.Lock()
	defer mu.Unlock()
	next++
	hs[next] = name
	N[name]++
	if N[name] > 1 {
		return next, ERROR_ALREADY_EXISTS
	}
	return next, nil
}
func CloseHandle(h int)    { mu.Lock(); defer mu.Unlock(); N[hs[h]]--; delete(hs, h) }
func Has(name string) bool { mu.Lock(); defer mu.Unlock(); return N[name] > 0 }

var Ask atomic.Bool

const WAIT_OBJECT_0 = 0

func CreateEvent(_ any, _, _ int, _ string) (int, error) { return 1, nil }

const WAIT_FAILED = 0xFFFFFFFF

var Fail atomic.Bool

func WaitForSingleObject(h int, ms uint32) (uint32, error) {
	if Fail.Load() {
		return WAIT_FAILED, nil
	}
	for t := uint32(0); t < ms; t += 10 {
		if Ask.Swap(false) {
			return 0, nil
		}
		time.Sleep(10 * time.Millisecond)
	}
	return 258, nil
}
