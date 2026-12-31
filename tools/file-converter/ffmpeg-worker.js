// 在背景跑 FFmpeg，畫面才不會卡住。停止轉換時整個關掉重開
importScripts("vendor/media/ffmpeg-core.js");
let core, log = [];
onmessage = async ({ data: m }) => {
  try {
    if (m.op === "init") {
      core = await createFFmpegCore({ mainScriptUrlOrBlob: "ffmpeg-core.js#" + btoa(JSON.stringify({ wasmURL: m.wasm })) });
      core.setLogger(({ message }) => { log.push(message); if (log.length > 400) log.splice(0, 200); postMessage({ log: message }); });
      core.FS.mkdir("/in");
      return postMessage({ id: m.id, ok: true });
    }
    // 檔案直接從硬碟讀，不先整個放進記憶體
    core.FS.mount(core.FS.filesystems.WORKERFS, { blobs: [{ name: "f", data: m.file }] }, "/in");
    let code, out = null;
    log = [];
    try {
      core.reset();
      code = await core.exec(...m.args);
      if (m.out && code === 0) out = core.FS.readFile(m.out);
    } finally {
      core.FS.unmount("/in");
      if (m.out) try { core.FS.unlink(m.out); } catch (e) { }
    }
    postMessage({ id: m.id, ok: true, code, out, log: log.slice(-60).join("\n") }, out ? [out.buffer] : []);
  } catch (e) { postMessage({ id: m.id, ok: false, err: String(e && e.message || e), log: log.slice(-20).join("\n") }); }
};
