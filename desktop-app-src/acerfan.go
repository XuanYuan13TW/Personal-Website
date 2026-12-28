package main

// 筆電的風扇：由廠商自己的晶片控制，各牌子讀法不同。目前只有 Acer 電競筆電（Nitro、Predator）。
// 走 Acer 在 Windows 裡放的介面（WMI），跟 NitroSense 同一個，要系統管理員，所以由 cputemp.go 的小程式叫。
// 只叫 GetGamingSysInfo 讀數字，不碰任何設定。數字的意思照 Linux 核心的 acer-wmi 驅動。

import (
	"fmt"
	"strconv"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
)

type acerFans struct{ svc, gaming *ole.IDispatch }

func openAcerFans() *acerFans {
	svc, err := wmiConnect(`root\WMI`)
	if err != nil {
		return nil
	}
	obj, err := wmiFirst(svc, "SELECT * FROM AcerGamingFunction")
	if err != nil {
		svc.Release()
		return nil
	}
	a := &acerFans{svc, obj}
	if _, ok := a.rpm(acerCPUFan); !ok {
		if _, ok = a.rpm(acerGPUFan); !ok {
			obj.Release()
			svc.Release()
			return nil
		}
	}
	return a
}

func (a *acerFans) rpm(sensor uint32) (int, bool) {
	s, err := wmiCall(a.gaming, "GetGamingSysInfo", "gmInput", int32(sensor), "gmOutput")
	if err != nil {
		return 0, false
	}
	v, err := strconv.ParseUint(s, 10, 64)
	if err != nil {
		return 0, false
	}
	return acerRPM(v)
}

// 叫這幾個函式的執行緒要固定，而且先 CoInitializeEx 過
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
	if d := v.ToIDispatch(); d != nil {
		return d, nil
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

// 叫一個方法，拿回其中一格。param 空的就是不帶參數
func wmiCall(obj *ole.IDispatch, method, param string, value any, out string) (string, error) {
	var in *ole.IDispatch
	if param != "" {
		methods, err := dispatch(oleutil.GetProperty(obj, "Methods_"))
		if err != nil {
			return "", err
		}
		defer methods.Release()
		m, err := dispatch(oleutil.CallMethod(methods, "Item", method))
		if err != nil {
			return "", err
		}
		defer m.Release()
		def, err := dispatch(oleutil.GetProperty(m, "InParameters"))
		if err != nil {
			return "", err
		}
		defer def.Release()
		if in, err = dispatch(oleutil.CallMethod(def, "SpawnInstance_")); err != nil {
			return "", err
		}
		defer in.Release()
		if _, err = oleutil.PutProperty(in, param, value); err != nil {
			return "", err
		}
	}
	args := []any{method}
	if in != nil {
		args = append(args, in)
	}
	res, err := dispatch(oleutil.CallMethod(obj, "ExecMethod_", args...))
	if err != nil {
		return "", err
	}
	defer res.Release()
	v, err := oleutil.GetProperty(res, out)
	if err != nil {
		return "", err
	}
	defer v.Clear()
	if v.Value() == nil {
		return "", fmt.Errorf("沒有數字")
	}
	return fmt.Sprint(v.Value()), nil
}
