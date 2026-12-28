# 從 usage.go 取出背景記錄的函式，換成測試用的 Windows 替身
import sys
s=open(sys.argv[1],encoding='utf-8').read()
def cut(a):
    i=s.index(a); return s[i:s.index('\n}\n',i)+3]
out='package main\nimport ("time"; windows "trk/w"; registry "trk/r")\n'+'\n'.join(cut(f) for f in ['func trackNum(','func setTrackNum(','func startTrack(','func runTrack('])
out+='func trackOn() bool { return trackNum("Track") == 1 }\n'
out+='func dofTick(time.Time) {}\n'
out=out.replace('func runTrack()','func runTrack(args ...string)').replace('os.Args[1:]','args')
a='\tif err == windows.ERROR_ALREADY_EXISTS {\n\t\treturn'
assert out.count(a)==1
out=out.replace(a,a.replace('return','windows.CloseHandle(m) // 真的程序結束時系統會收回\n\t\treturn'))
open('x.go','w',encoding='utf-8').write(out)
