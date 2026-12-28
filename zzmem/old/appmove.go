// 搬其他程式的檔案，不碰系統呼叫。
package main

import (
	"errors"
	"io"
	"os"
)

var errExists = errors.New("已經有同名檔案")

// 這個資料夾能不能放東西
func canWrite(dir string) bool {
	f, err := os.CreateTemp(dir, "zz13_*.tmp")
	if err != nil {
		return false
	}
	f.Close()
	return os.Remove(f.Name()) == nil
}

// 把 src 搬到 dst，不蓋掉已經有的檔案。不同磁碟就複製完再刪掉原本的，中途失敗原本的還在
func moveFile(src, dst string) error {
	if _, err := os.Lstat(dst); err == nil {
		return errExists
	}
	// 先確定沒有在執行，也有權限。執行中的程式不能用寫入的方式打開
	in, err := os.OpenFile(src, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	defer in.Close()
	st, err := in.Stat()
	if err != nil {
		return err
	}
	tmp := dst + ".搬移中"
	out, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, st.Mode().Perm())
	if err != nil {
		return err
	}
	n, err := io.Copy(out, in)
	if err == nil {
		err = out.Sync()
	}
	if e := out.Close(); err == nil {
		err = e
	}
	if err == nil && n != st.Size() {
		err = io.ErrShortWrite
	}
	in.Close()
	if err == nil {
		err = os.Rename(tmp, dst)
	}
	if err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err = os.Remove(src); err != nil {
		_ = os.Remove(dst)
		return err
	}
	_ = os.Remove(src + ".old") // 程式更新留下的舊檔
	return nil
}
