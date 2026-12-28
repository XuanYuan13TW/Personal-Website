package main

// 電腦監控裡的其他配置：主機板、BIOS、網路卡、音效、螢幕、Windows 版本。都不用系統管理員。

import (
	"strings"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const biosKey = `HARDWARE\DESCRIPTION\System\BIOS`

type monConf struct {
	System  string      `json:"system"` // 品牌電腦或筆電的整機型號，自己組的通常是空的
	BoardV  string      `json:"boardVersion"`
	BIOS    string      `json:"bios"`
	BIOSDay string      `json:"biosDate"`
	OS      string      `json:"os"`
	Net     []string    `json:"net"`
	Sound   []string    `json:"sound"`
	Screens []monScreen `json:"screens"`
}

func readConf() monConf {
	c := monConf{
		System:  regText(biosKey, "SystemProductName"),
		BoardV:  regText(biosKey, "BaseBoardVersion"),
		BIOS:    strings.TrimSpace(regText(biosKey, "BIOSVendor") + " " + regText(biosKey, "BIOSVersion")),
		BIOSDay: regText(biosKey, "BIOSReleaseDate"),
		OS:      osName(),
		Screens: []monScreen{},
	}
	if strings.EqualFold(c.System, regText(biosKey, "BaseBoardProduct")) {
		c.System = ""
	} else if c.System != "" {
		c.System = strings.TrimSpace(regText(biosKey, "SystemManufacturer") + " " + c.System)
	}
	// 只列真的硬體，不列虛擬網卡和虛擬音效
	c.Net = deviceNames(`{4d36e972-e325-11ce-bfc1-08002be10318}`, `PCI\`, `USB\`)
	c.Sound = deviceNames(`{4d36e96c-e325-11ce-bfc1-08002be10318}`, `HDAUDIO\`, `INTELAUDIO\`, `PCI\`, `USB\`)
	eachDevice(`{4d36e96e-e325-11ce-bfc1-08002be10318}`, func(set windows.DevInfo, d *windows.DevInfoData) {
		h, err := windows.SetupDiOpenDevRegKey(set, d, windows.DICS_FLAG_GLOBAL, 0, windows.DIREG_DEV, windows.KEY_QUERY_VALUE)
		if err != nil {
			return
		}
		k := registry.Key(h)
		defer k.Close()
		b, _, err := k.GetBinaryValue("EDID")
		if s, ok := parseEDID(b); err == nil && ok {
			c.Screens = append(c.Screens, s)
		}
	})
	return c
}

func osName() string {
	const key = `SOFTWARE\Microsoft\Windows NT\CurrentVersion`
	name := regText(key, "ProductName")
	v := windows.RtlGetVersion()
	if v.BuildNumber >= 22000 { // Windows 11 這一格還是寫 10
		name = strings.Replace(name, "Windows 10", "Windows 11", 1)
	}
	return strings.TrimSpace(name + " " + regText(key, "DisplayVersion"))
}

// 目前接著的某一類裝置
func eachDevice(class string, f func(windows.DevInfo, *windows.DevInfoData)) {
	id, err := windows.GUIDFromString(class)
	if err != nil {
		return
	}
	set, err := windows.SetupDiGetClassDevsEx(&id, "", 0, windows.DIGCF_PRESENT, 0, "")
	if err != nil {
		return
	}
	defer set.Close()
	for i := 0; i < 200; i++ {
		d, err := windows.SetupDiEnumDeviceInfo(set, i)
		if err != nil {
			if err == windows.ERROR_NO_MORE_ITEMS {
				return
			}
			continue
		}
		f(set, d)
	}
}

func deviceNames(class string, from ...string) []string {
	out, seen := []string{}, map[string]bool{}
	eachDevice(class, func(set windows.DevInfo, d *windows.DevInfoData) {
		id, err := windows.SetupDiGetDeviceInstanceId(set, d)
		if err != nil {
			return
		}
		for _, p := range from {
			if !strings.HasPrefix(strings.ToUpper(id), p) {
				continue
			}
			name := ""
			for _, prop := range []windows.SPDRP{windows.SPDRP_FRIENDLYNAME, windows.SPDRP_DEVICEDESC} {
				if v, err := windows.SetupDiGetDeviceRegistryProperty(set, d, prop); err == nil && name == "" {
					s, _ := v.(string)
					name = cleanName(s)
				}
			}
			if name != "" && !seen[name] {
				seen[name] = true
				out = append(out, name)
			}
			return
		}
	})
	return out
}
