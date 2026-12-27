// 正式程式裡這些定義在會呼叫 Windows 的檔案，測試時用替身
package main

type rect struct{ Left, Top, Right, Bottom int32 }
