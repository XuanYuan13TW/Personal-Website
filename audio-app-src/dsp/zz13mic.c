/* 十三震天響的麥克風混音外掛（VST 2 介面，由 Equalizer APO 在麥克風端載入）
   主程式把電腦聲音寫進 C:\ProgramData\ZhaiZhaiZai13Audio\mic.bin，這裡用記憶體對應讀出來，加到麥克風的聲音裡。
   主程式關掉或當掉，兩秒內就回到只有麥克風。檔案開頭的格式要跟 micring.go 一致。 */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <windows.h>

typedef struct AEffect AEffect;
typedef intptr_t (*HostCb)(AEffect *, int32_t, int32_t, intptr_t, void *, float);
struct AEffect {                     /* 欄位順序是 VST 2 的固定格式，不能動 */
    int32_t magic;
    intptr_t (*dispatcher)(AEffect *, int32_t, int32_t, intptr_t, void *, float);
    void (*process)(AEffect *, float **, float **, int32_t);
    void (*setParameter)(AEffect *, int32_t, float);
    float (*getParameter)(AEffect *, int32_t);
    int32_t numPrograms, numParams, numInputs, numOutputs, flags;
    intptr_t resvd1, resvd2;
    int32_t initialDelay, realQualities, offQualities;
    float ioRatio;
    void *object, *user;
    int32_t uniqueID, version;
    void (*processReplacing)(AEffect *, float **, float **, int32_t);
    void (*processDoubleReplacing)(AEffect *, double **, double **, int32_t);
    char future[56];
};

enum { CH = 8, RING = 32768, DATA = 4096, RING_BYTES = DATA + RING * 4, MAGIC = 0x314D5A5A };

typedef struct {                     /* 主程式寫，這裡只讀 */
    uint32_t magic, rate;
    uint64_t written;                /* 目前寫到第幾個取樣 */
    float pcGain, micGain;
    uint32_t active, beat;           /* beat 大約每 0.1 秒變一次，用來看主程式還在不在 */
} Head;

typedef struct {
    AEffect e;
    double rate;
    HANDLE file, map;
    const volatile Head *h;
    const volatile float *data;
    int synced;
    double pos, err, fade, pc, mic, lim, stale;
    uint32_t beat;
} Plug;

static void closeRing(Plug *p) {
    if (p->h) UnmapViewOfFile((const void *)p->h);
    if (p->map) CloseHandle(p->map);
    if (p->file && p->file != INVALID_HANDLE_VALUE) CloseHandle(p->file);
    p->h = NULL; p->data = NULL; p->map = NULL; p->file = NULL;
}

static void openRing(Plug *p) {
    wchar_t path[MAX_PATH + 64];
    LARGE_INTEGER size;
    DWORD n = GetEnvironmentVariableW(L"ProgramData", path, MAX_PATH);
    closeRing(p);
    if (!n || n >= MAX_PATH) wcscpy(path, L"C:\\ProgramData");
    wcscat(path, L"\\ZhaiZhaiZai13Audio\\mic.bin");
    p->file = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, 0, NULL);
    if (p->file == INVALID_HANDLE_VALUE || !GetFileSizeEx(p->file, &size) || size.QuadPart < RING_BYTES) { closeRing(p); return; }
    p->map = CreateFileMappingW(p->file, NULL, PAGE_READONLY, 0, RING_BYTES, NULL);
    if (p->map) p->h = (const volatile Head *)MapViewOfFile(p->map, FILE_MAP_READ, 0, 0, RING_BYTES);
    if (!p->h || p->h->magic != MAGIC) { closeRing(p); return; }
    p->data = (const volatile float *)((const volatile char *)p->h + DATA);
}

static void reset(Plug *p) {
    p->synced = 0; p->pos = p->err = p->fade = p->pc = 0; p->mic = p->lim = 1;
    p->stale = 0; p->beat = p->h ? p->h->beat : 0;
    if (p->h && p->h->active) p->mic = p->h->micGain > 0 ? 1 : 0;
}

static double at(Plug *p, int64_t i) {
    double v = p->data[i & (RING - 1)];
    return v > -8 && v < 8 ? v : 0;
}

static void processReplacing(AEffect *e, float **in, float **out, int32_t frames) {
    Plug *p = (Plug *)e->object;
    const volatile Head *h = p->h;
    double wantPc = 0, wantMic = 1, step = 1, target = 0;
    uint64_t w = 0;
    int on = 0;
    if (h) {
        uint32_t b = h->beat;
        if (b != p->beat) { p->beat = b; p->stale = 0; } else p->stale += frames / p->rate;
        on = h->active && p->stale < 2;
    }
    if (on) {
        double src = h->rate >= 8000 && h->rate <= 192000 ? h->rate : 48000, pg = h->pcGain, mg = h->micGain;
        w = __atomic_load_n(&h->written, __ATOMIC_ACQUIRE);
        wantPc = pg >= 0 && pg <= 8 ? pg : 0;
        wantMic = mg >= 0 && mg <= 8 ? mg : 1;
        target = src * 0.06 + 2 * frames * src / p->rate;          /* 留大約 80 毫秒的緩衝 */
        if (target > RING / 2) target = RING / 2;
        if ((double)w < p->pos - 8) { p->pos = 0; p->synced = 0; }     /* 主程式重新算起 */
        double lag = (double)w - p->pos;
        if (p->synced && (lag > target + src * 0.25 || lag < 0)) p->synced = 0;
        if (!p->synced && w > target + 8 && (double)w - p->pos > target) { p->pos = (double)w - target; p->synced = 1; p->err = 0; p->fade = 0; lag = target; }
        /* 喇叭端和麥克風端的時脈會差一點點，慢慢追，最多快慢千分之五 */
        p->err += (lag - target - p->err) * (frames / p->rate) * 0.7;
        double adj = p->err / src * 0.4;
        if (adj > 0.005) adj = 0.005;
        if (adj < -0.005) adj = -0.005;
        step = src / p->rate * (1 + adj);
    } else p->synced = 0;

    const double sm = 1 - exp(-1 / (0.01 * p->rate)), rel = 1 - exp(-1 / (0.12 * p->rate));
    for (int32_t i = 0; i < frames; i++) {
        double s = 0;
        if (p->synced) {
            int64_t k = (int64_t)p->pos;
            if ((uint64_t)(k + 3) >= w || k < 1) p->synced = 0;     /* 電腦沒在出聲，等下一段 */
            else {
                double t = p->pos - k, a = at(p, k - 1), b = at(p, k), c = at(p, k + 1), d = at(p, k + 2);
                s = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
                p->fade += (1 - p->fade) * sm;
                p->pos += step;
            }
        }
        p->pc += (wantPc - p->pc) * sm;
        p->mic += (wantMic - p->mic) * sm;
        s *= p->fade * p->pc;
        double x[CH], peak = 0;
        for (int c = 0; c < CH; c++) {
            x[c] = in[c][i] * p->mic + s;
            double a = fabs(x[c]);
            if (a > peak) peak = a;
        }
        double need = peak > 0.95 ? 0.95 / peak : 1;
        if (need < p->lim) p->lim = need; else p->lim += (need - p->lim) * rel;
        for (int c = 0; c < CH; c++) out[c][i] = (float)(x[c] * p->lim);
    }
}

static void setParameter(AEffect *e, int32_t i, float v) { (void)e; (void)i; (void)v; }
static float getParameter(AEffect *e, int32_t i) { (void)e; (void)i; return 0; }

static intptr_t dispatcher(AEffect *e, int32_t op, int32_t idx, intptr_t val, void *ptr, float opt) {
    Plug *p = (Plug *)e->object;
    (void)idx;
    switch (op) {
    case 1: closeRing(p); free(p); return 1;                           /* effClose */
    case 10: if (opt >= 8000 && opt <= 768000) p->rate = opt; return 0;
    case 12: if (val) { openRing(p); reset(p); } return 0;             /* effMainsChanged */
    case 45: case 48: if (ptr) strcpy((char *)ptr, "ZZ13 Mic Mix"); return 1;
    case 47: if (ptr) strcpy((char *)ptr, "XuanYuan13TW"); return 1;
    case 58: return 2400;
    }
    return 0;
}

__declspec(dllexport) AEffect *VSTPluginMain(HostCb host) {
    (void)host;
    Plug *p = (Plug *)calloc(1, sizeof(Plug));
    if (!p) return NULL;
    p->rate = 48000;
    p->e.magic = 0x56737450;                                           /* 'VstP' */
    p->e.dispatcher = dispatcher;
    p->e.process = processReplacing;
    p->e.processReplacing = processReplacing;
    p->e.setParameter = setParameter;
    p->e.getParameter = getParameter;
    p->e.numInputs = p->e.numOutputs = CH;
    p->e.flags = 1 << 4;
    p->e.ioRatio = 1;
    p->e.object = p;
    p->e.uniqueID = 0x5a5a314d;                                        /* 'ZZ1M' */
    p->e.version = 1000;
    reset(p);
    return &p->e;
}
