# 讀 CPU 溫度和風扇轉速用的 PawnIO 模組

`IntelMSR.bin`、`AMDFamily17.bin`（CPU 溫度）、`LpcIO.bin`（主機板風扇）是 namazso 的 [PawnIO.Modules](https://github.com/namazso/PawnIO.Modules) 0.2.12 版原檔，有作者的簽章，不能自己改。授權是 LGPL 2.1（見 COPYING），原始碼在上面的連結。

驅動程式 PawnIO 本身沒有放在這裡，使用者按「開啟 CPU 溫度和風扇轉速」時才從作者的 GitHub 下載，網址和雜湊寫在 `cputemp.go`。
