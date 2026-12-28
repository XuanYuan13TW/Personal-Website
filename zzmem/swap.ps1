param($Old, $Base, $New)
$ErrorActionPreference = 'Continue'
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class W {
 public delegate bool CB(IntPtr h, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool EnumWindows(CB c, IntPtr l);
 [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern uint RegisterWindowMessage(string s);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
 [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Rr,B; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
 [DllImport("gdi32.dll")] public static extern uint GetPixel(IntPtr d, int x, int y);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 public static string C(IntPtr h) { var s=new StringBuilder(200); GetClassName(h,s,200); return s.ToString(); }
 public static string D(IntPtr h) { R r; GetWindowRect(h,out r); var c=C(h); return (c=="SHELLDLL_DefView"?"Icons":c)+(IsWindowVisible(h)?"":"(-)")+(c=="webview"?"("+r.L+","+r.T+","+(r.Rr-r.L)+"x"+(r.B-r.T)+")":""); }
 public static List<IntPtr> Kids(IntPtr p) { var l=new List<IntPtr>(); for (var h=GetWindow(p,5); h!=IntPtr.Zero; h=GetWindow(h,2)) l.Add(h); return l; }
 public static string Tree() { var o=new List<string>(); EnumWindows((h,l)=>{ var c=C(h); if (c=="webview") o.Add("TOP:"+D(h)); if (c=="Progman"||c=="WorkerW") { var k=new List<string>(); foreach (var x in Kids(h)) k.Add(D(x)); if (c=="Progman"||k.Count>0) o.Add(c+"["+string.Join(" > ",k)+"]"); } return true; }, IntPtr.Zero); return string.Join("  ",o); }
 public static IntPtr Wall() { IntPtr r=IntPtr.Zero; EnumWindows((h,l)=>{ var c=C(h); if (c=="Progman"||c=="WorkerW") foreach (var x in Kids(h)) if (C(x)=="webview") r=x; return true; }, IntPtr.Zero); return r; }
 static string Px(IntPtr d,int x,int y){ var c=GetPixel(d,x,y); return (c&255).ToString("x2")+((c>>8)&255).ToString("x2")+((c>>16)&255).ToString("x2"); }
 public static List<string> Watch(double secs) { var o=new List<string>(); var t=System.Diagnostics.Stopwatch.StartNew(); string last=""; while (t.Elapsed.TotalSeconds<secs) { var d=GetDC(IntPtr.Zero); var k=Px(d,700,650)+" "+Px(d,1800,960)+" "+Tree(); if (k!=last) { last=k; o.Add(t.Elapsed.TotalSeconds.ToString("0.00")+"s "+k); } System.Threading.Thread.Sleep(15); } return o; }
}
"@
function Shot($n) { Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; $g=[Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $o=New-Object Drawing.Bitmap $i,640,360; $m=New-Object IO.MemoryStream; $o.Save($m,[Drawing.Imaging.ImageFormat]::Jpeg); $b=[Convert]::ToBase64String($m.ToArray()); $k=0; for($x=0;$x -lt $b.Length;$x+=3000){ "IMG $n $k " + $b.Substring($x,[math]::Min(3000,$b.Length-$x)); $k++ } }
function Mem($label) {
  $perf=@{}; Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | % { $perf[[int]$_.IDProcess]=$_.WorkingSetPrivate/1MB }
  $sum=0; $out=@()
  Get-CimInstance Win32_Process | ? { $_.Name -eq 'msedgewebview2.exe' -or $_.Name -like 'zz_*' } | % {
    $m=[math]::Round($perf[[int]$_.ProcessId]); $sum+=$m
    $k= if ($_.Name -like 'zz_*') { 'exe' + ($_.CommandLine -replace '.*exe"?','') } elseif ($_.CommandLine -match '--type=([\w-]+)') { $t=$matches[1]; if ($_.CommandLine -match 'utility-sub-type=([\w.]+)') { $t+=':'+$matches[1].Split('.')[0] }; $t } else { 'manager' }
    $out+="$k=$m" }
  "MEM {0,-34} 合計 {1,4} | {2}" -f $label,$sum,(($out | sort) -join ' ')
}
function Say($l) { "MEM {0,-24} {1}" -f $l,[W]::Tree() }
function Clean { Get-Process | ? { $_.Name -like 'zz_*' } | Stop-Process -Force; sleep 2; Get-Process msedgewebview2 -EA 0 | Stop-Process -Force -EA 0; sleep 2 }
Set-DisplayResolution 1920 1080 -Force -EA 0; sleep 3
(New-Object -ComObject Shell.Application).MinimizeAll(); Get-Process WindowsTerminal,conhost -EA 0 | % { [void][W]::ShowWindow($_.MainWindowHandle,6) }; sleep 2
Say '開始前'; Shot '0-start'
function Swap($label,$exe,$busy) {
  $t=[W]::FindWindow('ZhaiZhaiZai13WallTray',[NullString]::Value); $jobs=@()
  if ($busy) { 1..6 | % { $jobs+=Start-Process powershell '-NoProfile -Command $e=(Get-Date).AddSeconds(25); while((Get-Date) -lt $e){}' -WindowStyle Hidden -PassThru }; $jobs | % { try { $_.PriorityClass='High' } catch {} }; sleep 1 }
  if ($t -ne [IntPtr]::Zero) { [void][W]::PostMessage($t,0x8009,0,0) }
  Start-Process $exe '--wallpaper','--after-update'
  $l=[W]::Watch(26); "MEM == $label"; $l | select -First 9 | % { "MEM    $_" }
}
function Cover($label) {
  $np=Start-Process mspaint -WindowStyle Maximized -PassThru; sleep 8; $np.Refresh(); $h=$np.MainWindowHandle; if ($h -eq 0) { $h=(Get-Process mspaint | ? { $_.MainWindowHandle -ne 0 } | select -First 1).MainWindowHandle }; [void][W]::SetForegroundWindow($h); sleep 8
  [void][W]::ShowWindow($h,6); $l=[W]::Watch(8); "MEM == $label 蓋住後縮小"; $l | select -First 14 | % { "MEM    $_" }
  Get-Process mspaint -EA 0 | Stop-Process -Force; sleep 1
}
Clean
Swap '4.28 第一次開' $Base $false; Cover '4.28'; 
Swap '4.28 換 新' $New $false; Shot 'new-a'; Cover '新'; Swap '新 換 新' $New $false; Cover '新 2'; Shot 'new-b'
Clean; Stop-Process -Name explorer -Force; sleep 12; if (!(Get-Process explorer -EA 0)) { Start-Process explorer; sleep 12 }; Swap '新 第一次開' $New $false; Mem '新'
Clean
