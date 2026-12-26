/* 十三震天響的音量處理外掛（VST 2 介面，由 Equalizer APO 載入）
   Level：音量拉平，小聲放大、大聲壓低。Boost：整體加大。最後一定經過防破音的限幅器。
   在 Windows 的音訊服務裡執行，process 裡不配置記憶體、不開檔案、不等待。 */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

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

enum { CH = 8, LA_MAX = 2048 };      /* 八個聲道一起算，左右和環繞的音量才會同步 */

typedef struct {
    AEffect e;
    float level, boost;
    double rate;
    /* 音量拉平 */
    double hpA, lpx[CH], power, gainDb, aFast, aSlow, gDown, gUp;
    int fresh, seen;
    /* 限幅器：先看後面 5 毫秒的聲音，提早把音量收下來 */
    int la, pos;
    float delay[CH][LA_MAX];
    double box[LA_MAX], boxSum, rel, relA;
    double minVal[LA_MAX]; int64_t minAt[LA_MAX]; int head, count;
    int64_t n;
} Plug;

static double coef(double ms, double rate) { return 1.0 - exp(-1000.0 / (ms * rate)); }

static void reset(Plug *p) {
    double r = p->rate;
    p->la = (int)(r * 0.005);
    if (p->la < 8) p->la = 8;
    if (p->la > LA_MAX) p->la = LA_MAX;
    p->hpA = coef(1000.0 / (2 * 3.14159265358979 * 120.0), r);   /* 量大小聲時不看 120Hz 以下，免得重低音帶著整體忽大忽小 */
    p->aFast = coef(15, r);
    p->aSlow = coef(250, r);
    p->gDown = coef(25, r);
    p->gUp = coef(700, r);
    p->relA = coef(120, r);
    memset(p->lpx, 0, sizeof p->lpx);
    memset(p->delay, 0, sizeof p->delay);
    p->power = 0; p->gainDb = 0; p->fresh = 1; p->seen = 0;
    p->pos = 0; p->rel = 1; p->boxSum = p->la;
    for (int i = 0; i < LA_MAX; i++) p->box[i] = 1;
    p->head = p->count = 0; p->n = 0;
}

/* 依目前音量（dB）算出要加減多少 dB */
static double wantGain(double db, double level) {
    const double target = -20.0;
    double g = (target - db) * 0.7 * level;
    double up = 14.0 * level, down = -14.0 * level;
    if (g > up) g = up;
    if (g < down) g = down;
    if (g > 0 && db < -50) {          /* 幾乎沒聲音時不放大，免得把底噪拉出來 */
        double k = (db + 65) / 15;
        g *= k < 0 ? 0 : k;
    }
    return g;
}

static void processReplacing(AEffect *e, float **in, float **out, int32_t frames) {
    Plug *p = (Plug *)e->object;
    const double ceil = 0.891250938;  /* -1 dB */
    const double lvl = p->level, boost = pow(10, p->boost * 12.0 / 20.0);
    const int startup = (int)(p->rate * 0.03);
    double lin = pow(10, p->gainDb / 20);
    for (int32_t i = 0; i < frames; i++) {
        double x[CH], det = 0;
        for (int c = 0; c < CH; c++) {
            double v = in[c][i];
            if (!(v > -64 && v < 64)) v = 0;      /* 擋掉不正常的數值 */
            x[c] = v;
            p->lpx[c] += p->hpA * (v - p->lpx[c]) + 1e-20;
            double h = v - p->lpx[c];
            det += h * h;
        }
        if (lvl > 0) {
            det *= 0.5;
            p->power += (det > p->power ? p->aFast : p->aSlow) * (det - p->power) + 1e-20;
            if (p->power > 1e-6 && p->fresh) {    /* 剛開始有聲音的 30 毫秒跟快一點，換設定時才不會忽大忽小 */
                if (++p->seen > startup) p->fresh = 0;
            }
            if ((p->n & 15) == 0) {
                double want = wantGain(10 * log10(p->power + 1e-12), lvl);
                double a = want < p->gainDb ? p->gDown : (p->fresh && p->seen ? p->gDown : p->gUp);
                a *= 16; if (a > 1) a = 1;
                p->gainDb += a * (want - p->gainDb);
            }
            double target = pow(10, p->gainDb / 20);
            lin += 0.02 * (target - lin);
        } else lin = 1;

        double g = lin * boost, peak = 0;
        for (int c = 0; c < CH; c++) {
            x[c] *= g;
            double a = fabs(x[c]);
            if (a > peak) peak = a;
        }
        double need = peak > ceil ? ceil / peak : 1.0;
        /* 最近 la 個取樣裡的最小值 */
        while (p->count && p->minVal[(p->head + p->count - 1) % LA_MAX] >= need) p->count--;
        if (p->count && p->minAt[p->head] <= p->n - p->la) { p->head = (p->head + 1) % LA_MAX; p->count--; }
        int t = (p->head + p->count) % LA_MAX;
        p->minVal[t] = need; p->minAt[t] = p->n; p->count++;
        double m = p->minVal[p->head];
        if (m < p->rel) p->rel = m; else p->rel += p->relA * (m - p->rel);
        /* 平均 la 個，音量才會平順地收下來 */
        p->boxSum += p->rel - p->box[p->pos];
        p->box[p->pos] = p->rel;
        double lim = p->boxSum / p->la;
        int rd = p->pos + 1 == p->la ? 0 : p->pos + 1;   /* 延遲 la-1 個取樣 */
        for (int c = 0; c < CH; c++) {
            p->delay[c][p->pos] = (float)x[c];
            double y = p->delay[c][rd] * lim;
            if (y > ceil) y = ceil; else if (y < -ceil) y = -ceil;   /* 只擋四捨五入的誤差 */
            out[c][i] = (float)y;
        }
        p->pos = rd;
        p->n++;
        if (rd == 0) {                /* 定期重算總和，避免誤差累積 */
            double s = 0;
            for (int k = 0; k < p->la; k++) s += p->box[k];
            p->boxSum = s;
        }
    }
}

static float *param(Plug *p, int32_t i) { return i == 0 ? &p->level : i == 1 ? &p->boost : NULL; }
static void setParameter(AEffect *e, int32_t i, float v) {
    float *f = param((Plug *)e->object, i);
    if (f) *f = v >= 0 ? (v > 1 ? 1 : v) : 0;
}
static float getParameter(AEffect *e, int32_t i) { float *f = param((Plug *)e->object, i); return f ? *f : 0; }

static intptr_t dispatcher(AEffect *e, int32_t op, int32_t idx, intptr_t val, void *ptr, float opt) {
    Plug *p = (Plug *)e->object;
    (void)val;
    switch (op) {
    case 1: free(p); return 1;                                         /* effClose */
    case 8: if (ptr) strcpy((char *)ptr, idx == 0 ? "Level" : idx == 1 ? "Boost" : ""); return 0;
    case 10: if (opt >= 8000 && opt <= 768000) p->rate = opt; reset(p); return 0;
    case 12: if (val) reset(p); return 0;                              /* effMainsChanged */
    case 45: case 48: if (ptr) strcpy((char *)ptr, "ZZ13 Dynamics"); return 1;
    case 47: if (ptr) strcpy((char *)ptr, "XuanYuan13TW"); return 1;
    case 58: return 2400;
    }
    return 0;
}

__attribute__((visibility("default")))
#ifdef _WIN32
__declspec(dllexport)
#endif
AEffect *VSTPluginMain(HostCb host) {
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
    p->e.numParams = 2;
    p->e.numInputs = p->e.numOutputs = CH;
    p->e.flags = 1 << 4;
    p->e.ioRatio = 1;
    p->e.object = p;
    p->e.uniqueID = 0x5a5a3133;                                        /* 'ZZ13' */
    p->e.version = 1000;
    reset(p);
    return &p->e;
}
