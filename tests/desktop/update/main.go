package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"os"
	"runtime"
	"strconv"
	"time"
	"upd/windows"
)

const siteURL = "http://127.0.0.1:8899/"

const trialPage = ""

func itoa(i int) string      { return strconv.Itoa(i) }
func utf16(s string) *uint16 { return nil }
func main() {
	tryWait = 100 * time.Millisecond
	exe, _ := os.Executable()
	mode, body, code := "", []byte("#!/bin/sh\nexit 0\n"), 200
	ver := 99
	http.HandleFunc("/downloads/version.json", func(w http.ResponseWriter, r *http.Request) {
		if mode == "404" {
			w.WriteHeader(404)
			fmt.Fprint(w, "<html>")
			return
		}
		h := sha256.Sum256(body)
		s := hex.EncodeToString(h[:])
		if mode == "badsha" {
			s = hex.EncodeToString(make([]byte, 32))
		}
		if mode == "same" {
			s = fileSHA256(exe)
		}
		fmt.Fprintf(w, `{"windows":{"version":%d,"name":"x","url":"downloads/a.exe","sha256":"%s"}}`, ver, s)
	})
	http.HandleFunc("/downloads/a.exe", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(code)
		for i := range body {
			w.Write(body[i : i+1])
			w.(http.Flusher).Flush()
			time.Sleep(20 * time.Millisecond)
		}
	})
	go http.ListenAndServe("127.0.0.1:8899", nil)
	time.Sleep(200 * time.Millisecond)
	n := map[int]string{updFail: "失敗", updLatest: "最新", updDone: "已換檔", updBlocked: "被擋"}
	ck := func(name string, want int) {
		g := checkUpdate()
		_, e := os.Stat(newName(exe))
		fmt.Println(g == want, name, n[g], "殘留", e == nil, "換過", exeSwapped())
	}
	mode = "404"
	ck("版本檔壞掉", updFail)
	mode = ""
	ver = appVersion
	ck("同版", updLatest)
	ver = 99
	mode = "badsha"
	ck("檔案不對", updFail)
	mode = ""
	code = 500
	ck("下載失敗", updFail)
	code = 200
	mode = "same"
	ck("版本號寫錯但檔案相同（不能一直重開）", updLatest)
	mode = ""
	good := body
	body = []byte("#!/bin/sh\nexit 1\n")
	ck("新版開不起來", updBlocked)
	body = []byte("#!/bin/sh\nrm \"$0\"\n")
	ck("新版一開就被移走", updBlocked)
	body = good
	// 開很多執行緒讓 goroutine 換來換去，看鎖有沒有放好
	for i := 0; i < 50; i++ {
		go func() {
			for {
				runtime.Gosched()
				time.Sleep(time.Microsecond)
			}
		}()
	}
	t0 := time.Now()
	done := make(chan int, 3)
	for i := 0; i < 3; i++ {
		go func() { done <- checkUpdate() }()
	}
	fmt.Println("三個同時更新", n[<-done], n[<-done], n[<-done], time.Since(t0).Round(time.Millisecond), "鎖放錯", windows.Bad)
	b, _ := os.ReadFile(exe)
	fmt.Println("新檔內容對", string(b) == string(body))
	c := make(chan bool, 1)
	autoUpdate(func() { c <- true })
	select {
	case <-c:
		fmt.Println("開啟後馬上通知 OK")
	case <-time.After(2 * time.Second):
		fmt.Println("沒通知")
	}
	// 防毒軟體把新檔移走
	old, _ := os.Stat(exe + ".old")
	fmt.Println("換檔時不隱藏舊檔", windows.Hid == 0)
	os.Remove(exe)
	fmt.Println("新檔不見，開不起來", restartSelf("--x") == false)
	st, e := os.Stat(exe)
	fmt.Println("救回舊版", e == nil && st.Size() == old.Size(), "沒有當成換過", !exeSwapped())
	restoreExe()
	_, e = os.Stat(exe)
	fmt.Println("檔案在的時候不動", e == nil)
	// 只剩舊檔時清理舊檔：要換回來，不能刪
	os.Rename(exe, exe+".old")
	cleanupOldExe()
	time.Sleep(300 * time.Millisecond)
	_, e = os.Stat(exe)
	fmt.Println("只剩舊檔時換回來", e == nil)
	os.WriteFile(exe+".old", []byte("x"), 0o644)
	cleanupOldExe()
	time.Sleep(300 * time.Millisecond)
	_, e = os.Stat(exe + ".old")
	fmt.Println("兩個都在時刪掉舊檔", os.IsNotExist(e))
}
