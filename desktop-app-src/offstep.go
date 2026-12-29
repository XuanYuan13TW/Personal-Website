package main

// 倒數關機、重新啟動每一秒該做什麼。這個檔不碰 Windows 功能，方便單獨測試

const (
	offWait  = iota // 繼續等
	offWarn         // 跳提醒
	offFire         // 交給 Windows 關機（最後 60 秒）
	offAbort        // 已經交給 Windows 了，但使用者取消、改時間或又打開程式，要收回
	offEnd          // 不用再倒數，結束
	offBlock        // 時間到了還有程式開著，不關機，跳提示
)

type offState struct {
	at, first     int64 // 關機時間、剛設定時還有幾秒
	fired, warned bool
}

// at 是使用者設定的關機時間（0 是取消），now 是現在，單位都是秒。open 是還有沒有程式開著，最後一分鐘才會問
func (s *offState) step(at, now int64, open func() bool) int {
	if at != s.at {
		fired := s.fired
		*s = offState{at: at, first: at - now}
		if fired {
			return offAbort
		}
	}
	left := at - now
	switch {
	case at == 0:
		return offEnd
	case left < -30: // 電腦睡過頭了，不要一醒來就關機
		return offEnd
	case left <= 60 && open():
		if s.fired { // 交給 Windows 之後又打開程式
			s.fired = false
			return offAbort
		}
		if left <= 0 {
			return offBlock
		}
	case !s.fired && left <= 60:
		s.fired = true
		return offFire
	}
	// 5 分鐘前提醒。本來就設很短的，改在最後 1 分鐘提醒
	warn := int64(300)
	if s.first <= 330 {
		warn = 60
	}
	if !s.warned && s.first > 90 && left <= warn {
		s.warned = true
		return offWarn
	}
	return offWait
}
