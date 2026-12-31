// 音檔、影片轉換和壓縮
// 影片先用瀏覽器內建的編碼器（Mediabunny，會用到顯示卡，很快），做不到的再用 FFmpeg（什麼格式都讀，但比較慢）
window.ZZMedia = (function () {
  const HERE = new URL("./", document.currentScript.src).href, VER = "20261231a";
  const stem = n => n.replace(/\.[^.]+$/, "");
  const ext = n => (n.match(/\.([^.]+)$/) || ["", ""])[1].toLowerCase();
  const MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", opus: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo", gif: "image/gif" };
  const STOP = "已停止";
  const AUDIO = /^(mp3|m4a|m4b|m4r|aac|wav|flac|ogg|oga|opus|wma|amr|aif|aiff|ape|ac3|mka|caf|au|wv)$/, VIDEO = /^(mp4|m4v|mov|webm|mkv|avi|wmv|flv|f4v|3gp|3g2|mpg|mpeg|ts|mts|m2ts|vob|ogv|asf|rmvb|rm)$/;
  const kind = f => { const e = ext(f.name); return AUDIO.test(e) ? "audio" : VIDEO.test(e) ? "video" : /^audio\//.test(f.type) ? "audio" : /^video\//.test(f.type) ? "video" : ""; };

  // ---------- FFmpeg ----------
  let worker, ready, wasmURL, seq = 0, waits = {}, onLog = null;
  async function getWasm(say) {
    if (wasmURL) return wasmURL;
    let r;
    try { r = await fetch(HERE + "vendor/media/ffmpeg-core.bin"); } catch (e) { }
    if (!r || !r.ok) throw new Error("轉檔元件下載失敗，請確認網路後再試一次");
    if (typeof DecompressionStream !== "function") throw new Error("這個瀏覽器太舊，請更新後再試");
    const total = 12198447; let got = 0;   // 約 12 MB，只有第一次要下載
    const count = new TransformStream({ transform(c, t) { got += c.length; say("第一次使用，下載轉檔元件…", Math.min(1, got / total)); t.enqueue(c); } });
    let buf;
    try { buf = await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }
    catch (e) { throw new Error("轉檔元件沒有下載完整，請再試一次"); }
    return wasmURL = URL.createObjectURL(new Blob([buf], { type: "application/wasm" }));
  }
  function call(msg) {
    return new Promise((ok, no) => {
      const id = ++seq; waits[id] = { ok, no };
      worker.postMessage({ ...msg, id });
    });
  }
  function kill(why) {
    if (worker) worker.terminate();
    worker = ready = null;
    const w = waits; waits = {};
    Object.values(w).forEach(x => x.no(new Error(why)));
  }
  async function ff(say) {
    const wasm = await getWasm(say);
    if (dead) throw new Error(STOP);
    if (ready) return ready;
    say("準備轉檔元件…");
    worker = new Worker(HERE + "ffmpeg-worker.js?v=" + VER);
    worker.onmessage = ({ data: d }) => {
      if (d.id) { const w = waits[d.id]; delete waits[d.id]; if (w) d.ok ? w.ok(d) : w.no(Object.assign(new Error(d.err), { log: d.log })); }
      else if (onLog) onLog(d.log);
    };
    worker.onerror = () => kill("轉檔元件打不開，請重新整理再試");
    return ready = call({ op: "init", wasm });
  }
  const secs = s => { const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
  async function exec(file, args, out, dur, say, text) {
    await ff(say);
    const t0 = Date.now();
    onLog = l => {
      const m = /time=(\S+)/.exec(l); if (!m || !dur) return;
      const p = Math.min(1, secs(m[1]) / dur), left = (Date.now() - t0) / 1000 * (1 - p) / p;
      say(text + (p > .03 && left > 5 ? "，大約還要 " + clock(left) : ""), p);
    };
    say(text, 0);
    let r;
    try { r = await call({ op: "run", file, args: ["-hide_banner", "-y", ...args], out }); }
    catch (e) {
      if (e.message === STOP) throw e;
      kill(STOP);   // 記憶體用完之後這個程序不能再用，下一個檔案開新的
      throw new Error(/memory|alloc|bounds/i.test(e.message) ? "檔案太大，記憶體不夠" : "這個檔案轉不了");
    } finally { onLog = null; }
    return r;
  }
  const clock = s => s >= 60 ? Math.floor(s / 60) + " 分 " + Math.round(s % 60) + " 秒" : Math.round(s) + " 秒";
  // 讀檔案的長度、尺寸、編碼
  async function probe(file, say) {
    const { log } = await exec(file, ["-i", "/in/f"], null, 0, say, "讀取檔案…");
    const d = /Duration: (\d+:\d+:[\d.]+)/.exec(log), lines = log.split("\n");
    const v = lines.find(l => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)), a = lines.find(l => /Stream #.*Audio:/.test(l));
    if (!v && !a) throw new Error("讀不出聲音或影像，檔案可能壞了或不是影音檔");
    const wh = v && /[ ,](\d{2,5})x(\d{2,5})/.exec(v), fps = v && /([\d.]+) fps/.exec(v), turn = /rotation of -?90|rotation of -?270/.test(log);
    const o = { dur: d ? secs(d[1]) : 0, video: !!v, audio: !!a, vc: v ? /Video: (\w+)/.exec(v)[1] : "", ac: a ? /Audio: (\w+)/.exec(a)[1] : "", pix: v ? (/yuvj?420p(?!1)/.test(v) ? "ok" : "") : "", abit: a ? +(/(\d+) kb\/s/.exec(a) || [0, 0])[1] * 1000 : 0 };
    o.w = wh ? +wh[1] : 0; o.h = wh ? +wh[2] : 0; o.fps = fps ? +fps[1] : 30;
    if (turn) [o.w, o.h] = [o.h, o.w];
    return o;
  }

  // ---------- 共用 ----------
  const trimLen = (o, dur) => Math.max(0, (o.end ? Math.min(o.end, dur || o.end) : dur) - (o.start || 0));
  function checkTrim(o, dur) {
    if (o.start && dur && o.start >= dur) throw new Error("開始時間超過檔案長度（" + clock(dur) + "）");
  }
  const cut = o => [...(o.start ? ["-ss", String(o.start)] : []), ...(o.end ? ["-t", String(o.end - (o.start || 0))] : [])];
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  // 短邊縮到指定的大小，直式影片也適用。不放大
  function fit(w, h, side) {
    const s = Math.min(w, h);
    return !side || s <= side ? [even(w), even(h), false] : [even(w * side / s), even(h * side / s), true];
  }
  const LEVEL = { hi: .12, mid: .075, low: .045 };   // 每個像素用幾個位元（H.264）
  function videoRate(w, h, fps, level) { return Math.max(150e3, w * h * Math.min(fps || 30, 60) * LEVEL[level] * Math.pow(2e6 / Math.max(w * h, 3e5), .15)); }

  // ---------- 音檔 ----------
  function audioArgs(to, rate) {
    const k = Math.round(rate / 1000) + "k";
    return to === "mp3" ? ["-c:a", "libmp3lame", "-b:a", k] : to === "m4a" ? ["-c:a", "aac", "-b:a", k, "-movflags", "+faststart"] : to === "ogg" ? ["-c:a", "libvorbis", "-b:a", k] :
      to === "opus" ? ["-c:a", "libopus", "-b:a", k, "-ar", "48000"] : to === "wav" ? ["-c:a", "pcm_s16le"] : ["-c:a", "flac"];
  }
  // o：{to, rate, mono, start, end}，壓縮時多 {zip, mb}
  async function audio(file, o, say) {
    const i = await probe(file, say);
    if (!i.audio) throw new Error("這個檔案沒有聲音");
    checkTrim(o, i.dur);
    const len = trimLen(o, i.dur), lossless = o.to === "wav" || o.to === "flac";
    let rate = o.rate, mono = o.mono;
    if (o.mb) {
      if (!len) throw new Error("讀不出長度，沒辦法指定大小，請改用壓縮程度");
      rate = o.mb * 1048576 * 8 * .97 / len;
      if (rate < 16e3) throw new Error(`太長了，壓不到 ${o.mb} MB。最少要 ${Math.ceil(16e3 * len / 8 / 1048576 / .97)} MB`);
      rate = Math.min(rate, o.to === "opus" ? 256e3 : 320e3);
      if (rate < 56e3) mono = true;   // 位元不夠分兩聲道，改單聲道比較清楚
    }
    if (o.to === "opus" && !mono) rate = Math.min(rate, 510e3); else if (o.to === "opus") rate = Math.min(rate, 256e3);
    const make = r => {
      const low = r < 40e3 && o.to !== "opus" && !lossless ? ["-ar", r < 24e3 ? "16000" : "24000"] : o.to === "mp3" || o.to === "ogg" ? ["-ar", "44100"] : [];
      return exec(file, [...cut({ start: o.start }), "-i", "/in/f", ...cut({ end: o.end && o.end - (o.start || 0) }), "-map", "0:a:0", "-vn", "-sn", "-dn", "-map_metadata", "0",
        ...(mono ? ["-ac", "1"] : ["-af", "aformat=channel_layouts=stereo|mono"]), ...low, ...audioArgs(o.to, r), "/out." + o.to], "/out." + o.to, len, say, o.zip ? "壓縮中…" : "轉換中…");
    };
    let r = await make(rate);
    // MP3 只有固定幾種位元率，會自己挑接近的，所以一直調低到放得下
    for (let n = 0; o.mb && r.out && r.out.length > o.mb * 1048576 && n < 4; n++) r = await make(rate *= Math.min(.9, o.mb * 1048576 / r.out.length * .95));
    if (!r.out || !r.out.length) throw new Error(why(r));
    if (o.mb && r.out.length > o.mb * 1048576) throw new Error(`壓不到 ${o.mb} MB，請把大小調高`);
    return { name: stem(file.name) + (o.zip ? "_壓縮" : "") + "." + o.to, blob: new Blob([r.out], { type: MIME[o.to] }) };
  }
  const why = r => /No space|Cannot allocate|memory/i.test(r.log) ? "檔案太大，記憶體不夠" : /Invalid data|moov atom/i.test(r.log) ? "檔案壞了或沒有錄完整，讀不出來" : "這個檔案轉不了";

  // ---------- 影片 ----------
  let conv = null, dead = false;
  // 用瀏覽器內建的編碼器。做不到就回傳 null，改用 FFmpeg
  async function fast(file, o, say) {
    if (typeof VideoEncoder !== "function" || !/^(mp4|mov|webm|mkv)$/.test(o.to)) return null;
    let M;
    try { M = await import(HERE + "vendor/media/mediabunny.min.mjs"); } catch (e) { return null; }
    const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    try {
      if (!await input.canRead()) return null;
      const vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack();
      if (!vt) return null;
      const dur = await input.computeDuration(), W = await vt.getDisplayWidth(), H = await vt.getDisplayHeight();
      const st = await vt.computePacketStats(120), fps = st.averagePacketRate || 30, src = st.averageBitrate || 0;
      checkTrim(o, dur);
      const p = plan(o, { w: W, h: H, fps, dur, vbit: src, audio: !!at });
      const vc = o.to === "webm" ? "vp9" : "avc", ac = o.to === "webm" ? "opus" : "aac";
      // 編碼一樣、大小和畫質都不用改，就直接搬過去，幾秒完成而且畫質不變
      const copy = p.keep && await vt.getCodec() === vc;
      if (!copy && !await M.canEncodeVideo(vc, { width: p.w, height: p.h, bitrate: Math.round(p.rate) })) return null;
      const Fmt = { mp4: M.Mp4OutputFormat, mov: M.MovOutputFormat, webm: M.WebMOutputFormat, mkv: M.MkvOutputFormat }[o.to];
      const run = async rate => {
        const out = new M.Output({ format: new Fmt(/mp4|mov/.test(o.to) ? { fastStart: "in-memory" } : {}), target: new M.BufferTarget() });
        const c = await M.Conversion.init({
          input, output: out, tracks: "primary", showWarnings: false,
          trim: o.start || o.end ? { start: o.start || 0, ...(o.end ? { end: Math.min(o.end, dur) } : {}) } : undefined,
          video: { codec: vc, ...(copy ? {} : { width: p.w, height: p.h, fit: "fill", bitrate: Math.round(rate), forceTranscode: true, keyFrameInterval: 2 }) },
          audio: p.arate ? { codec: ac, ...(o.zip ? { bitrate: p.arate, numberOfChannels: p.mono ? 1 : undefined } : {}) } : { discard: true },
        });
        // 有軌道做不了（例如瀏覽器不會編 AAC），整個交給 FFmpeg，不要少聲音
        if (!c.isValid || c.discardedTracks.some(t => t.reason !== "discarded_by_user")) return null;
        conv = c;
        if (dead) throw new Error(STOP);
        const t0 = Date.now(), text = o.zip ? "壓縮中…" : "轉換中…";
        say(text, 0);
        c.onProgress = q => { const left = (Date.now() - t0) / 1000 * (1 - q) / q; say(text + (q > .03 && left > 5 ? "，大約還要 " + clock(left) : ""), q); };
        await c.execute();
        return out.target.buffer;
      };
      let buf = await run(p.rate);
      for (let n = 0; buf && o.mb && buf.byteLength > o.mb * 1048576 && n < 2; n++) buf = await run(p.rate *= o.mb * 1048576 / buf.byteLength * .93);
      if (buf && o.mb && buf.byteLength > o.mb * 1048576) return null;
      return buf && buf.byteLength ? buf : null;
    } catch (e) {
      if (dead) throw new Error(STOP);
      if (e.plain) throw e;
      console.warn("改用 FFmpeg", e);
      return null;
    } finally { conv = null; input.dispose(); }
  }
  const plain = t => Object.assign(new Error(t), { plain: true });
  // 決定尺寸和位元率
  function plan(o, i) {
    const len = trimLen(o, i.dur), sound = i.audio && !o.mute;
    let side = o.side, arate = sound ? 128e3 : 0, mono = false, rate, keep = false;
    let [w, h, small] = fit(i.w, i.h, side);
    if (o.mb) {
      if (!len) throw plain("讀不出長度，沒辦法指定大小，請改用壓縮程度");
      const all = o.mb * 1048576 * 8 * .95 / len;
      if (sound) { arate = all < 300e3 ? 32e3 : all < 700e3 ? 64e3 : all < 1500e3 ? 96e3 : 128e3; mono = arate <= 32e3; }
      rate = all - arate;
      if (rate < 50e3) throw plain(`太長了，壓不到 ${o.mb} MB。最少要 ${Math.ceil((50e3 + (sound ? 32e3 : 0)) * len / 8 / 1048576 / .95)} MB`);
      // 位元不夠用就縮小畫面，比糊成一團好看。自己選了尺寸就照選的
      if (!side) for (const s of [1080, 720, 480, 360, 240]) { if (rate >= videoRate(w, h, i.fps, "low") * .6) break;[w, h] = fit(i.w, i.h, s); }
      rate = Math.min(rate, videoRate(w, h, i.fps, "hi") * 1.5);
    } else if (o.zip) {
      if (sound) arate = { hi: 160e3, mid: 128e3, low: 96e3 }[o.level];
      rate = videoRate(w, h, i.fps, o.level);
      // 原本就壓過的，照原本的位元率再往下減
      const scale = w * h / (i.w * i.h);
      if (i.vbit) rate = Math.min(rate, Math.max(80e3, i.vbit * Math.pow(scale, .75) * { hi: .7, mid: .5, low: .32 }[o.level]));
    } else {
      rate = videoRate(w, h, i.fps, o.level === "keep" ? "hi" : o.level) * (o.level === "keep" ? 1.3 : 1);
      keep = o.level === "keep" && !small;
    }
    return { w, h, rate, arate, mono, keep, len };
  }
  async function slow(file, o, say) {
    const i = await probe(file, say);
    if (!i.video) throw new Error("這個檔案沒有影像。要處理聲音請用音檔的分頁");
    checkTrim(o, i.dur);
    i.vbit = i.dur ? Math.max(0, file.size * 8 / i.dur - (i.audio ? i.abit || 128e3 : 0)) : 0;
    const p = plan(o, i), out = "/out." + o.to;
    const head = [...cut({ start: o.start }), "-i", "/in/f", ...cut({ end: o.end && o.end - (o.start || 0) })];
    const scale = p.w !== i.w || p.h !== i.h ? `scale=${p.w}:${p.h},setsar=1` : "";
    const text = o.zip ? "壓縮中…（這個格式比較慢）" : "轉換中…（這個格式比較慢）";
    if (o.to === "gif") {
      const fps = o.fps || 12, side = o.side || Math.min(480, Math.min(i.w, i.h)), [w, h] = fit(i.w, i.h, side);
      const r = await exec(file, [...head, "-map", "0:v:0", "-an", "-filter_complex", `[0:v:0]fps=${fps},scale=${w}:${h}:flags=lanczos,setsar=1,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, "-loop", "0", out].filter((x, n, l) => !(x === "-map" || l[n - 1] === "-map")), out, p.len, say, "製作 GIF…");
      if (!r.out || !r.out.length) throw new Error(why(r));
      return r.out;
    }
    const make = rate => {
      let v, a;
      const cap = ["-b:v", Math.round(rate), "-maxrate", Math.round(rate * 1.4), "-bufsize", Math.round(rate * 2)].map(String), k = Math.round(p.arate / 1000) + "k";
      if (o.to === "webm") {
        v = p.keep && /^(vp8|vp9|av1)$/.test(i.vc) ? ["-c:v", "copy"] : ["-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "6", "-pix_fmt", "yuv420p", ...cap];
        a = !o.zip && /^(opus|vorbis)$/.test(i.ac) && !cut(o).length ? ["-c:a", "copy"] : ["-c:a", "libopus", "-ar", "48000", "-b:a", k];
      } else if (o.to === "avi") {
        v = ["-c:v", "mpeg4", "-vtag", "xvid", "-pix_fmt", "yuv420p", "-b:v", String(Math.round(rate * 1.6))]; a = ["-c:a", "libmp3lame", "-ar", "44100", "-b:a", "160k"];
      } else {
        v = p.keep && i.vc === "h264" && i.pix && !cut(o).length ? ["-c:v", "copy"] : ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", ...(o.zip || o.mb ? cap : ["-crf", { keep: "20", hi: "21", mid: "25", low: "30" }[o.level]])];
        a = !o.zip && i.ac === "aac" && !cut(o).length ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", k];
      }
      if (v[1] !== "copy" && scale) v.push("-vf", scale);
      if (a[1] !== "copy") a.push("-ac", p.mono ? "1" : "2");
      return exec(file, [...head, "-map", "0:v:0", ...v, ...(p.arate ? ["-map", "0:a:0?", ...a] : ["-an"]), "-sn", "-dn", "-map_metadata", "0", ...(/mp4|mov/.test(o.to) ? ["-movflags", "+faststart"] : []), out], out, p.len, say, v[1] === "copy" ? "搬移畫面，畫質不變…" : text);
    };
    let r = await make(p.rate);
    for (let n = 0; o.mb && r.out && r.out.length > o.mb * 1048576 && n < 2; n++) r = await make(p.rate *= o.mb * 1048576 / r.out.length * .92);
    if (!r.out || !r.out.length) throw new Error(why(r));
    return r.out;
  }
  // o：{to, level(keep hi mid low), side, mute, start, end, fps}，壓縮時多 {zip, mb}
  async function video(file, o, say) {
    say("讀取檔案…");
    const buf = await fast(file, o, say) || await slow(file, o, say);
    if (o.mb && (buf.byteLength ?? buf.length) > o.mb * 1048576) throw new Error(`壓不到 ${o.mb} MB，請把大小調高`);
    return { name: stem(file.name) + (o.zip ? "_壓縮" : "") + "." + o.to, blob: new Blob([buf], { type: MIME[o.to] }) };
  }
  return {
    kind, ext, STOP, start() { dead = false; }, audio, video,
    stop() { dead = true; if (conv) conv.cancel().catch(() => { }); kill(STOP); },
  };
})();
