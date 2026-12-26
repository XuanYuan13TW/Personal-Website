// 把調整道的數值換成音效引擎看得懂的設定。這裡不碰畫面，測試也用這一份。
const FS = 48000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, a, b) => { x = Math.round(Number(x)); return Number.isFinite(x) ? clamp(x, a, b) : 0; };

function cleanSet(o) {
  o = o && typeof o === "object" ? o : {};
  const v = {}, s = o.v && typeof o.v === "object" ? o.v : {};
  SLIDERS.forEach(d => { v[d.k] = num(s[d.k], d.min, d.max); });
  const e = Array.isArray(o.eq) ? o.eq : [];
  return { v, eq: EQ.map((_, i) => num(e[i], -12, 12)) };
}

// 每個濾波器：t 是 PK（只動中間一段）、LSC（動低音整段）、HSC（動高音整段）
function filters(set) {
  const v = set.v, out = [], add = (t, f, g, q) => { if (Math.abs(g) >= 0.05) out.push({ t, f, g: Math.round(g * 100) / 100, q }); };
  add("LSC", 100, v.bass * 1.0, 0.7);
  add("PK", 260, v.warm * 0.6, 0.8);
  add("PK", 2600, v.voice * 0.7, 0.9);
  add("PK", 350, v.voice * -0.2, 0.9);
  add("PK", 3800, v.step * 0.75, 0.9);
  add("LSC", 130, v.step * -0.4, 0.7);
  add("HSC", 7500, v.treble * 0.8, 0.7);
  EQ.forEach((b, i) => add("PK", b.f, set.eq[i], 1.41));
  return out;
}

// 跟音效引擎同一套公式，算出某個頻率會加減多少分貝
function biquad(x) {
  const A = Math.pow(10, x.g / 40), w = 2 * Math.PI * x.f / FS, sn = Math.sin(w), cs = Math.cos(w), al = sn / (2 * x.q), be = 2 * Math.sqrt(A) * al;
  if (x.t === "PK") return [1 + al * A, -2 * cs, 1 - al * A, 1 + al / A, -2 * cs, 1 - al / A];
  const s = x.t === "LSC" ? 1 : -1;
  return [A * ((A + 1) - s * (A - 1) * cs + be), s * 2 * A * ((A - 1) - s * (A + 1) * cs), A * ((A + 1) - s * (A - 1) * cs - be),
    (A + 1) + s * (A - 1) * cs + be, s * -2 * ((A - 1) + s * (A + 1) * cs), (A + 1) + s * (A - 1) * cs - be];
}
function gainAt(coefs, f) {
  const w = 2 * Math.PI * f / FS, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  let db = 0;
  for (const [b0, b1, b2, a0, a1, a2] of coefs) {
    const nr = b0 + b1 * c1 + b2 * c2, ni = b1 * s1 + b2 * s2, dr = a0 + a1 * c1 + a2 * c2, di = a1 * s1 + a2 * s2;
    db += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  return db;
}
const FREQS = Array.from({ length: 240 }, (_, i) => 20 * Math.pow(1000, i / 239));
function curve(set) { const c = filters(set).map(biquad); return FREQS.map(f => gainAt(c, f)); }

const widthGain = w => 1 + w * 0.08;   // 1 是原本，0.2 接近單聲道，1.8 最寬

// dyn：有沒有裝好音量拉平元件。有的話最後會經過防破音，整體不用壓太低
function makeConfig(set, dyn, mic) {
  // 喇叭和麥克風共用一個設定檔。喇叭的調整不能跑到麥克風上
  const s = speakerLines(set, dyn), L = ["# 十三震天響自動產生。要改聲音請打開程式調整。"];
  if (s.length) L.push('If: stage != "capture"', ...s, "EndIf:");
  if (mic) L.push('If: stage == "capture"', "VSTPlugin: Library zz13mic.dll", "EndIf:");
  return L.join("\r\n") + "\r\n";
}
function speakerLines(set, dyn) {
  const v = set.v, fl = filters(set), L = [];
  const g = v.width <= -10 ? 0 : widthGain(v.width);
  if (!fl.length && v.width === 0 && !(dyn && (v.level || v.boost))) return L;
  const peak = Math.max(0, ...curve(set)) + (g > 1 ? 20 * Math.log10(g) : 0);
  const pre = peak * (dyn ? 0.5 : 1);
  if (pre > 0.05) L.push("Preamp: -" + pre.toFixed(2) + " dB");
  if (v.width !== 0) {
    const a = ((1 + g) / 2).toFixed(4), b = ((1 - g) / 2).toFixed(4);
    L.push("If: outputChannelCount >= 2", `Copy: L=${a}*L+${b}*R R=${b}*L+${a}*R`, "EndIf:");
  }
  fl.forEach(x => L.push(`Filter: ON ${x.t} Fc ${x.f} Hz Gain ${x.g.toFixed(2)} dB Q ${x.q}`));
  if (dyn) L.push(`VSTPlugin: Library zz13dyn.dll Level ${(v.level / 10).toFixed(2)} Boost ${(v.boost / 10).toFixed(2)}`);
  return L;
}

// 麥克風混音的選項
function cleanMic(o) {
  o = o && typeof o === "object" ? o : {};
  const exe = typeof o.exe === "string" ? o.exe.slice(0, 120) : "";
  return { keep: o.keep !== false, mode: ["all", "only", "not"].includes(o.mode) ? o.mode : "all", exe, vol: o.vol == null ? 60 : num(o.vol, 0, 200), me: o.me == null ? 100 : num(o.me, 0, 200) };
}

// 匯出檔的內容，和匯入時的檢查。看不懂的檔案回傳 null
const cleanName = (s, i) => (typeof s === "string" ? s.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 16) : "") || "自訂 " + (i + 1);
function cleanSlots(a) {
  a = Array.isArray(a) ? a : [];
  return Array.from({ length: 5 }, (_, i) => {
    const s = a[i];
    return s && typeof s === "object" && s.set ? { name: cleanName(s.name, i), set: cleanSet(s.set) } : { name: cleanName(s && s.name, i), set: null };
  });
}
function exportText(cur, slots) { return JSON.stringify({ app: "十三震天響", version: 1, current: cur, slots }, null, 2); }
function parseImport(text) {
  let o; try { o = JSON.parse(String(text).replace(/^\ufeff/, "")); } catch (e) { return null; }
  if (!o || o.app !== "十三震天響" || !o.current || !Array.isArray(o.slots)) return null;
  return { cur: cleanSet(o.current), slots: cleanSlots(o.slots) };
}
if (typeof module !== "undefined") module.exports = { SLIDERS, EQ, SCENES, cleanSet, filters, curve, makeConfig, FREQS, exportText, parseImport, cleanSlots, cleanMic };
