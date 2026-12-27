package main

import (
	"encoding/json"
	"testing"
	"time"
)

type usagePage struct {
	On    bool   `json:"on"`
	Today string `json:"today"`
	Boot  int64  `json:"boot"`
	*usageLog
}

func TestPage(t *testing.T) {
	u := newUsage()
	b, _ := json.Marshal(usagePage{true, "2026-12-25", 5, u})
	if string(b) != `{"on":true,"today":"2026-12-25","boot":5,"days":{},"months":{},"boots":[],"names":{}}` {
		t.Fatal(string(b))
	}
	u.add1(5, time.Unix(9, 0), "a.exe", "甲", 5)
	b, _ = json.Marshal(usagePage{true, "x", 5, u})
	t.Log(string(b))
}
