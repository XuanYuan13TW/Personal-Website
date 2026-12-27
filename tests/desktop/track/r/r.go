package registry

import (
	"errors"
	"sync"
)

var mu sync.Mutex
var V = map[string]uint64{}

const CURRENT_USER, QUERY_VALUE, SET_VALUE = 0, 0, 0

type K struct{}

func OpenKey(a int, s string, b int) (K, error)         { return K{}, nil }
func CreateKey(a int, s string, b int) (K, bool, error) { return K{}, true, nil }
func (K) Close()                                        {}
func (K) GetIntegerValue(n string) (uint64, uint32, error) {
	mu.Lock()
	defer mu.Unlock()
	v, ok := V[n]
	if !ok {
		return 0, 0, errors.New("no")
	}
	return v, 0, nil
}
func (K) SetDWordValue(n string, v uint32) error {
	mu.Lock()
	defer mu.Unlock()
	V[n] = uint64(v)
	return nil
}
