package main

// 筆電的風扇：由廠商自己的晶片控制，各牌子在 Windows 裡放的介面（WMI）不同，要系統管理員，所以由 cputemp.go 的小程式叫。
// 只叫讀取的方法，不碰任何設定。先看電腦的牌子，只試那個牌子的讀法。數字的意思照 Linux 核心的驅動和各牌子的開源控制軟體：
//   Acer      acer-wmi                    Nitro、Predator
//   ASUS      asus-wmi、G-Helper          ROG、TUF，部分 Vivobook、Zenbook
//   Lenovo    lenovo-wmi-other、LenovoLegionToolkit   Legion、LOQ、部分 IdeaPad Gaming
//   HP        hp-wmi                      OMEN、Victus
//   Dell      alienware-wmi-wmax          Alienware、G 系列
//   MSI       msi-wmi-platform
//   Gigabyte  AORUS、AERO

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
)

// CPU、顯示卡、其他風扇的轉速，-1 是讀不到。整個讀不到回傳 false
type fanRead func(*wmiClass) ([]int, bool)

type laptopFans struct {
	wmi  *wmiClass
	read fanRead
}

type laptopWay struct {
	maker string // 廠商名稱開頭，小寫
	class string
	read  fanRead
}

var laptopWays = []laptopWay{
	{"acer", "AcerGamingFunction", readAcer},
	{"asus", "AsusAtkWmi_WMNB", readASUS},
	{"lenovo", "LENOVO_FAN_METHOD", readLegion},
	{"lenovo", "LENOVO_OTHER_METHOD", readLenovo},
	{"hp", "hpqBIntM", readHP},
	{"hewlett", "hpqBIntM", readHP},
	{"dell", "AWCCWmiMethodFunction", readDell},
	{"alienware", "AWCCWmiMethodFunction", readDell},
	{"micro-star", "MSI_ACPI", readMSI},
	{"msi", "MSI_ACPI", readMSI},
	{"gigabyte", "GB_WMIACPI_Get", readGigabyte},
	{"aorus", "GB_WMIACPI_Get", readGigabyte},
}

// 找得到就一直用同一種讀法。叫的執行緒要固定，而且先 CoInitializeEx 過
func openLaptopFans(maker string) *laptopFans {
	svc, err := wmiConnect(`root\WMI`)
	if err != nil {
		return nil
	}
	for _, w := range laptopWays {
		if !strings.HasPrefix(strings.ToLower(maker), w.maker) {
			continue
		}
		c, err := openClass(svc, w.class)
		if err != nil {
			continue
		}
		if _, ok := w.read(c); ok {
			return &laptopFans{c, w.read}
		}
		c.close()
	}
	svc.Release()
	return nil
}

// ---------- 各牌子 ----------

func each(n int, f func(i int) (int, bool)) (out []int, any bool) {
	for i := 0; i < n; i++ {
		v, ok := f(i)
		if !ok || v < 0 || v > 15000 {
			v = -1
		}
		any = any || v >= 0
		out = append(out, v)
	}
	return
}

func readAcer(c *wmiClass) ([]int, bool) {
	return each(2, func(i int) (int, bool) {
		v, err := c.number("GetGamingSysInfo", "gmInput", []int32{0x0201, 0x0601}[i], "gmOutput")
		if err != nil {
			return 0, false
		}
		return acerRPM(uint64(v))
	})
}

func readASUS(c *wmiClass) ([]int, bool) {
	return each(3, func(i int) (int, bool) { // 第三個是中間的風扇，部分 ROG 才有
		v, err := c.number("DSTS", "Device_ID", []int32{0x00110013, 0x00110014, 0x00110031}[i], "device_status")
		if err != nil {
			return 0, false
		}
		return asusRPM(uint32(v))
	})
}

func readLegion(c *wmiClass) ([]int, bool) {
	return each(2, func(i int) (int, bool) {
		v, err := c.number("Fan_GetCurrentFanSpeed", "FanID", int32(i), "CurrentFanSpeed")
		return int(v), err == nil
	})
}

func readLenovo(c *wmiClass) ([]int, bool) {
	return each(2, func(i int) (int, bool) {
		v, err := c.number("GetFeatureValue", "IDs", int32(0x04030001+i), "Value")
		return int(v), err == nil
	})
}

func readDell(c *wmiClass) ([]int, bool) {
	return each(2, func(i int) (int, bool) { // 0x32 是 CPU，0x33 是顯示卡
		v, err := c.number("Thermal_Information", "arg2", int32(0x32+i)<<8|5, "argr")
		return int(int32(uint32(v))), err == nil // 失敗會回 0xFFFFFFFF
	})
}

func readGigabyte(c *wmiClass) ([]int, bool) {
	return each(2, func(i int) (int, bool) {
		v, err := c.number([]string{"getRpm1", "getRpm2"}[i], "", nil, "Data")
		if err != nil {
			return 0, false
		}
		return gigabyteRPM(uint16(v))
	})
}

func readMSI(c *wmiClass) ([]int, bool) {
	res, err := c.call("Get_Fan", func(in *ole.IDispatch) error {
		return c.putObject(in, "Data", "Package_32", map[string]any{"Bytes": make([]byte, 32)})
	}, "")
	if err != nil {
		return nil, false
	}
	defer res.Release()
	b, err := wmiInner(res, "Data", "Bytes")
	if err != nil || len(b) < 5 || b[0] == 0 {
		return nil, false
	}
	return each(2, func(i int) (int, bool) { return msiRPM(b[1+i*2], b[2+i*2]), true })
}

func readHP(c *wmiClass) ([]int, bool) {
	ask := func(method string, kind int32, data []byte, tag string) ([]byte, bool) {
		res, err := c.call(method, func(in *ole.IDispatch) error {
			return c.putObject(in, "InData", "hpqBDataIn", map[string]any{
				"Sign": []byte("SECU"), "Command": int32(0x20008), "CommandType": kind, "Size": int32(len(data)), "hpqBData": data})
		}, tag)
		if err != nil {
			return nil, false
		}
		defer res.Release()
		if code, err := wmiInnerText(res, "OutData", "rwReturnCode"); err != nil || code != "0" {
			return nil, false
		}
		b, err := wmiInner(res, "OutData", "Data")
		return b, err == nil
	}
	// 新的機種一次給兩個，單位是百轉。舊的要一個一個問
	if b, ok := ask("hpqBIOSInt128", 0x2D, []byte{0}, "new"); ok && len(b) >= 2 && (b[0] > 0 || b[1] > 0) {
		return each(2, func(i int) (int, bool) { return int(b[i]) * 100, true })
	}
	return each(2, func(i int) (int, bool) {
		b, ok := ask("hpqBIOSInt4", 0x11, []byte{byte(i), 0, 0, 0}, "old"+strconv.Itoa(i))
		if !ok || len(b) < 4 {
			return 0, false
		}
		return int(b[2])<<8 | int(b[3]), true
	})
}

// ---------- WMI ----------

type wmiClass struct {
	svc, obj *ole.IDispatch
	in       map[string]*ole.IDispatch // 參數做好就一直重用
}

func openClass(svc *ole.IDispatch, class string) (*wmiClass, error) {
	obj, err := wmiFirst(svc, "SELECT * FROM "+class)
	if err != nil {
		return nil, err
	}
	return &wmiClass{svc, obj, map[string]*ole.IDispatch{}}, nil
}

func (c *wmiClass) close() {
	for _, in := range c.in {
		in.Release()
	}
	c.obj.Release()
}

func wmiConnect(space string) (*ole.IDispatch, error) {
	u, err := oleutil.CreateObject("WbemScripting.SWbemLocator")
	if err != nil {
		return nil, err
	}
	defer u.Release()
	loc, err := u.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return nil, err
	}
	defer loc.Release()
	return dispatch(oleutil.CallMethod(loc, "ConnectServer", ".", space))
}

func dispatch(v *ole.VARIANT, err error) (*ole.IDispatch, error) {
	if err != nil {
		return nil, err
	}
	if v.VT == ole.VT_DISPATCH {
		if d := v.ToIDispatch(); d != nil {
			return d, nil
		}
	}
	return nil, fmt.Errorf("沒有回傳物件")
}

// 查詢結果的第一個
func wmiFirst(svc *ole.IDispatch, query string) (*ole.IDispatch, error) {
	list, err := dispatch(oleutil.CallMethod(svc, "ExecQuery", query))
	if err != nil {
		return nil, err
	}
	defer list.Release()
	return dispatch(oleutil.CallMethod(list, "ItemIndex", 0))
}

// 叫一個方法，回傳結果物件，用完要 Release。fill 填參數，同一個方法參數不同時 tag 要不同
func (c *wmiClass) call(method string, fill func(*ole.IDispatch) error, tag string) (*ole.IDispatch, error) {
	if fill == nil {
		return dispatch(oleutil.CallMethod(c.obj, "ExecMethod_", method))
	}
	in := c.in[method+tag]
	if in == nil {
		var err error
		if in, err = c.params(method); err != nil {
			return nil, err
		}
		if err = fill(in); err != nil {
			in.Release()
			return nil, err
		}
		c.in[method+tag] = in
	}
	return dispatch(oleutil.CallMethod(c.obj, "ExecMethod_", method, in))
}

func (c *wmiClass) params(method string) (*ole.IDispatch, error) {
	list, err := dispatch(oleutil.GetProperty(c.obj, "Methods_"))
	if err != nil {
		return nil, err
	}
	defer list.Release()
	m, err := dispatch(oleutil.CallMethod(list, "Item", method))
	if err != nil {
		return nil, err
	}
	defer m.Release()
	def, err := dispatch(oleutil.GetProperty(m, "InParameters"))
	if err != nil {
		return nil, err
	}
	defer def.Release()
	return dispatch(oleutil.CallMethod(def, "SpawnInstance_"))
}

// 參數本身是一個物件
func (c *wmiClass) putObject(in *ole.IDispatch, name, class string, fields map[string]any) error {
	def, err := dispatch(oleutil.CallMethod(c.svc, "Get", class))
	if err != nil {
		return err
	}
	defer def.Release()
	o, err := dispatch(oleutil.CallMethod(def, "SpawnInstance_"))
	if err != nil {
		return err
	}
	defer o.Release()
	for k, v := range fields {
		if _, err := oleutil.PutProperty(o, k, v); err != nil {
			return err
		}
	}
	_, err = oleutil.PutProperty(in, name, o)
	return err
}

func (c *wmiClass) number(method, param string, value any, out string) (int64, error) {
	var fill func(*ole.IDispatch) error
	if param != "" {
		fill = func(in *ole.IDispatch) error { _, err := oleutil.PutProperty(in, param, value); return err }
	}
	res, err := c.call(method, fill, fmt.Sprint(value))
	if err != nil {
		return 0, err
	}
	defer res.Release()
	s, err := wmiText(res, out)
	if err != nil {
		return 0, err
	}
	if n, err := strconv.ParseInt(s, 10, 64); err == nil {
		return n, nil
	}
	n, err := strconv.ParseUint(s, 10, 64) // 64 位元的數字以文字傳回
	return int64(n), err
}

func wmiText(o *ole.IDispatch, name string) (string, error) {
	v, err := oleutil.GetProperty(o, name)
	if err != nil {
		return "", err
	}
	defer v.Clear()
	if v.Value() == nil {
		return "", fmt.Errorf("沒有數字")
	}
	return fmt.Sprint(v.Value()), nil
}

func wmiInnerText(o *ole.IDispatch, name, field string) (string, error) {
	d, err := dispatch(oleutil.GetProperty(o, name))
	if err != nil {
		return "", err
	}
	defer d.Release()
	return wmiText(d, field)
}

func wmiInner(o *ole.IDispatch, name, field string) ([]byte, error) {
	d, err := dispatch(oleutil.GetProperty(o, name))
	if err != nil {
		return nil, err
	}
	defer d.Release()
	return wmiBytes(d, field)
}

func wmiBytes(o *ole.IDispatch, name string) ([]byte, error) {
	v, err := oleutil.GetProperty(o, name)
	if err != nil {
		return nil, err
	}
	defer v.Clear()
	if v.VT&ole.VT_ARRAY == 0 {
		return nil, fmt.Errorf("不是陣列")
	}
	out := []byte{}
	for _, x := range v.ToArray().ToValueArray() {
		n, err := strconv.Atoi(fmt.Sprint(x))
		if err != nil {
			return nil, err
		}
		out = append(out, byte(n))
	}
	return out, nil
}
