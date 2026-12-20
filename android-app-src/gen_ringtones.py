# 用法：python3 gen_ringtones.py res/raw （需要 numpy 與 ffmpeg）
# 原創鬧鐘鈴聲：全部用程式合成，旋律自己寫，沒有取樣、沒有版權問題
import numpy as np, wave, subprocess, os, sys
SR = 32000
OUT = sys.argv[1]
def env(n, a=0.005, d=1.0, s=0.0, r=0.05):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4)) * (s + (1 - s) * np.exp(-t / d))
    rn = int(r * SR)
    if rn and rn < n: e[-rn:] *= np.linspace(1, 0, rn)
    return e
def f(note):  # MIDI 轉頻率
    return 440 * 2 ** ((note - 69) / 12)
def tone(freq, dur, parts=((1, 1),), a=0.005, d=0.5, s=0, r=0.05, vib=0):
    n = int(dur * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * freq * t + (vib * np.sin(2 * np.pi * 5.5 * t) if vib else 0)
    w = sum(g * np.sin(k * ph) for k, g in parts)
    return w * env(n, a, d, s, r)
def mix(total, events):
    buf = np.zeros(int(total * SR) + SR)
    for at, sig in events:
        i = int(at * SR); buf[i:i + len(sig)] += sig[:len(buf) - i]
    return buf[:int(total * SR)]
def norm(x, peak=0.89):
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    return x
def save(name, x):
    x = norm(x)
    # 頭尾淡入淡出，循環播放時不會有爆音
    k = int(0.02 * SR); x[:k] *= np.linspace(0, 1, k); x[-k:] *= np.linspace(1, 0, k)
    w = f"/tmp/ring/{name}.wav"
    with wave.open(w, "wb") as fh:
        fh.setnchannels(1); fh.setsampwidth(2); fh.setframerate(SR)
        fh.writeframes((x * 32767).astype(np.int16).tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-c:a", "libvorbis", "-q:a", "3", f"{OUT}/{name}.ogg"], check=True)

BPM = lambda b: 60 / b
# 1 晨光鋼琴：溫和的分解和弦，C–Am–F–G
def piano():
    q = BPM(84) / 2; ev = []; t = 0
    prog = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]]
    mel = [76, 74, 72, 74, 72, 71, 69, 71, 72, 69, 67, 69, 71, 72, 74, 79]
    for rep in range(2):
        for ci, ch in enumerate(prog):
            for k in range(8):
                nn = ch[[0, 1, 2, 3, 2, 1, 2, 3][k]]
                ev.append((t + k * q, 0.35 * tone(f(nn), 1.6, ((1, 1), (2, .35), (3, .12), (4, .05)), d=0.55)))
            for k in range(4):
                if rep == 1 or k % 2 == 0:
                    ev.append((t + k * 2 * q, 0.5 * tone(f(mel[ci * 4 + k]), 1.8, ((1, 1), (2, .3), (3, .1)), d=0.7)))
            t += 8 * q
    return mix(t + 1.2, ev)
# 2 八音盒：高音清脆、輕快
def musicbox():
    q = BPM(120) / 2; ev = []
    mel = [79, 84, 83, 79, 76, 79, 81, 77, 74, 77, 76, 72, 74, 76, 79, 0,
           81, 79, 77, 76, 74, 76, 77, 79, 84, 83, 81, 79, 76, 74, 72, 0]
    bass = [60, 67, 65, 62, 64, 60, 62, 67]
    for i, nn in enumerate(mel):
        if nn: ev.append((i * q, 0.6 * tone(f(nn), 1.2, ((1, 1), (2.76, .3), (5.4, .12)), a=0.001, d=0.35)))
    for i, nn in enumerate(bass):
        ev.append((i * 4 * q, 0.3 * tone(f(nn), 1.6, ((1, 1), (2, .2)), d=0.6)))
    return mix(len(mel) * q + 1, ev)
# 3 經典鈴鐺：老式電話雙鈴
def bell():
    ev = []; t = 0
    for burst in range(5):
        for k in range(16):
            ev.append((t + k * 0.05, 0.5 * tone(1180, 0.09, ((1, 1), (2.4, .5), (3.9, .3)), a=0.001, d=0.05)))
            ev.append((t + k * 0.05 + 0.025, 0.5 * tone(1320, 0.09, ((1, 1), (2.4, .5), (3.9, .3)), a=0.001, d=0.05)))
        t += 1.6
    return mix(t, ev)
# 4 數位嗶嗶：電子鬧鐘的四連嗶
def beep():
    ev = []; t = 0
    for g in range(8):
        for k in range(4):
            n = int(0.08 * SR); tt = np.arange(n) / SR
            sq = np.sign(np.sin(2 * np.pi * 2093 * tt)) * 0.35 * env(n, 0.002, 10, 1, 0.01)
            ev.append((t + k * 0.13, sq))
        t += 1.0
    return mix(t, ev)
# 5 電子節拍：鼓點加合成器主旋律
def edm():
    b = BPM(124); ev = []; bars = 4
    for i in range(bars * 4):
        n = int(0.35 * SR); tt = np.arange(n) / SR
        fr = 50 + 110 * np.exp(-tt * 30)
        ev.append((i * b, 0.9 * np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-tt * 7)))
        ev.append((i * b + b / 2, 0.15 * np.random.default_rng(i).standard_normal(int(0.05 * SR)) * np.exp(-np.arange(int(0.05 * SR)) / SR * 60)))
    lead = [69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 76, 79, 77, 76, 74, 72]
    for i, nn in enumerate(lead * 2):
        n = int(b / 2 * 0.9 * SR); tt = np.arange(n) / SR
        saw = sum(np.sin(2 * np.pi * f(nn) * k * tt) / k for k in range(1, 8))
        ev.append((i * b / 2, 0.22 * saw * env(n, 0.005, 0.25, 0.3, 0.03)))
    for i, nn in enumerate([45, 45, 41, 43] * 1):
        for k in range(8):
            ev.append((i * 4 * b + k * b / 2, 0.35 * tone(f(nn), b / 2 * 0.8, ((1, 1), (2, .5), (3, .25)), d=0.2)))
    return mix(bars * 4 * b + 0.4, ev)
# 6 輕快木琴
def marimba():
    q = BPM(132) / 2; ev = []
    mel = [72, 76, 79, 76, 81, 79, 76, 72, 74, 77, 81, 77, 79, 77, 74, 71,
           72, 76, 79, 84, 83, 79, 76, 79, 77, 74, 71, 74, 72, 0, 72, 0]
    for i, nn in enumerate(mel):
        if nn: ev.append((i * q, 0.6 * tone(f(nn), 0.6, ((1, 1), (4, .25), (10, .05)), a=0.002, d=0.12)))
        if i % 4 == 0: ev.append((i * q, 0.35 * tone(f([48, 53, 55, 48][(i // 8) % 4]), 0.8, ((1, 1), (4, .2)), a=0.002, d=0.2)))
    return mix(len(mel) * q + 0.8, ev)
# 7 森林鳥鳴：柔和的和聲墊底，加上合成的鳥叫
def birds():
    T = 16; ev = []; rng = np.random.default_rng(7)
    n = int(T * SR); tt = np.arange(n) / SR
    pad = sum(np.sin(2 * np.pi * f(nn) * tt + 0.3 * np.sin(2 * np.pi * 0.2 * tt)) for nn in (60, 64, 67, 71))
    pad *= 0.12 * np.minimum(1, tt / 2) * np.minimum(1, (T - tt) / 2)
    ev.append((0, pad))
    t = 0.3
    while t < T - 1:
        for k in range(rng.integers(2, 5)):
            m = int(0.09 * SR); u = np.arange(m) / SR
            fr = 3200 + 1600 * np.sin(np.pi * u / 0.09) + rng.uniform(-300, 300)
            ev.append((t + k * 0.12, 0.35 * np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.sin(np.pi * u / 0.09)))
        t += rng.uniform(0.6, 1.4)
    return mix(T, ev)
# 8 漸強號角：銅管感的上行號曲
def fanfare():
    q = BPM(100) / 2; ev = []; t = 0
    phr = [(67, 1), (72, 1), (76, 2), (72, 1), (76, 1), (79, 4), (77, 1), (76, 1), (74, 2), (76, 1), (74, 1), (72, 4)]
    for rep, gain in enumerate([0.5, 0.75, 1.0]):
        for nn, ln in phr:
            ev.append((t, gain * 0.5 * tone(f(nn), ln * q * 0.95, ((1, 1), (2, .7), (3, .5), (4, .3), (5, .2)), a=0.03, d=5, s=0.8, r=0.06, vib=0.003)))
            ev.append((t, gain * 0.25 * tone(f(nn - 12), ln * q * 0.95, ((1, 1), (2, .5)), a=0.03, d=5, s=0.8)))
            t += ln * q
    return mix(t + 0.3, ev)
# 9 民謠吉他：撥弦合成（Karplus-Strong）刷和弦
def guitar():
    def pluck(freq, dur, seed):
        n = int(dur * SR); p = int(SR / freq); rng = np.random.default_rng(seed)
        buf = rng.uniform(-1, 1, p); out = np.zeros(n)
        for i in range(n):
            out[i] = buf[i % p]
            buf[i % p] = 0.996 * 0.5 * (buf[i % p] + buf[(i + 1) % p])
        return out
    chords = [[52, 59, 64, 67, 71, 76], [45, 52, 57, 60, 64, 69], [48, 55, 60, 64, 67, 72], [50, 57, 62, 66, 69, 74]]
    b = BPM(96); ev = []; t = 0; s = 0
    pattern = [(0, 1), (1, .6), (1.5, -.5), (2.5, -.5), (3, .7), (3.5, -.5)]
    for rep in range(2):
        for ch in chords:
            for at, v in pattern:
                notes = ch if v > 0 else ch[::-1][:4]
                for k, nn in enumerate(notes):
                    s += 1; ev.append((t + at * b + k * 0.012, abs(v) * 0.3 * pluck(f(nn), 1.2, s)))
            t += 4 * b
    return mix(t + 0.8, ev)
for name, fn in [("ring_piano", piano), ("ring_musicbox", musicbox), ("ring_bell", bell), ("ring_beep", beep), ("ring_edm", edm),
                 ("ring_marimba", marimba), ("ring_birds", birds), ("ring_fanfare", fanfare), ("ring_guitar", guitar)]:
    save(name, fn()); print(name, os.path.getsize(f"{OUT}/{name}.ogg") // 1024, "KB")
