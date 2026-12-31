import { KokoroTTS, env } from './vendor/kokoro.web.js';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

// Keep all ONNX Runtime WASM scripts/binaries local to the extension (MV3 CSP safe).
env.wasmPaths = new URL('./vendor/', self.location.href).href;

let tts = null;
let loadPromise = null;
let cancelBeforeId = 0;

const queue = [];
let draining = false;

async function detectWebGPU() {
  if (typeof navigator === 'undefined' || !navigator.gpu) return false;
  try {
    const adapter = await Promise.race([
      navigator.gpu.requestAdapter(),
      new Promise((r) => setTimeout(() => r(null), 2000)),
    ]);
    return !!(adapter && !adapter.isFallbackAdapter);
  } catch {
    return false;
  }
}

async function loadWith(device, dtype) {
  const fileProgress = new Map();
  let lastEmit = 0;
  let emittedInit = false;
  return KokoroTTS.from_pretrained(MODEL_ID, {
    dtype,
    device,
    progress_callback(info) {
      if (!info || !info.file) return;
      if (info.status === 'progress' && info.total > 0) {
        fileProgress.set(info.file, { loaded: info.loaded || 0, total: info.total });
      } else if (info.status === 'done') {
        const prev = fileProgress.get(info.file);
        if (prev) fileProgress.set(info.file, { loaded: prev.total, total: prev.total });
        if (info.file.endsWith('.onnx') && !emittedInit) {
          emittedInit = true;
          self.postMessage({ type: 'status', stage: 'initializing', device });
          return;
        }
      }
      if (emittedInit) return;
      const now = Date.now();
      if (now - lastEmit < 120 && info.status !== 'done') return;
      lastEmit = now;

      let loaded = 0;
      let total = 0;
      for (const p of fileProgress.values()) {
        loaded += p.loaded;
        total += p.total;
      }
      if (total < 1e6) return;
      const percent = Math.min(100, Math.round((loaded / total) * 100));
      self.postMessage({ type: 'progress', file: info.file, loaded, total, percent, device });
    },
  });
}

async function ensureLoaded() {
  if (tts) return tts;
  if (!loadPromise) {
    loadPromise = (async () => {
      const useGpu = await detectWebGPU();
      let instance;
      let activeDevice = useGpu ? 'webgpu' : 'wasm';
      if (useGpu) {
        try {
          instance = await loadWith('webgpu', 'fp32');
        } catch {
          activeDevice = 'wasm';
          instance = await loadWith('wasm', 'q8');
        }
      } else {
        instance = await loadWith('wasm', 'q8');
      }
      tts = instance;
      self.postMessage({ type: 'ready', device: activeDevice, threaded: !!self.crossOriginIsolated });
      return instance;
    })().catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift();
      if (job.id < cancelBeforeId) continue;
      try {
        const engine = await ensureLoaded();
        if (job.id < cancelBeforeId) continue;
        self.postMessage({ type: 'status', stage: 'generating', id: job.id });
        const speed = Math.min(2, Math.max(0.5, Number(job.speed) || 1));
        const audio = await engine.generate(job.text, { voice: job.voice, speed });
        if (job.id < cancelBeforeId) continue;
        const samples = new Float32Array(audio.audio);
        self.postMessage(
          { type: 'audio', id: job.id, samples, sampleRate: audio.sampling_rate || 24000 },
          [samples.buffer],
        );
      } catch (err) {
        if (job.id >= cancelBeforeId) {
          self.postMessage({
            type: 'error',
            id: job.id,
            message: err?.message || String(err),
          });
        }
      }
    }
  } finally {
    draining = false;
  }
}

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    ensureLoaded().catch((err) => {
      self.postMessage({ type: 'error', id: 0, message: err?.message || String(err) });
    });
    return;
  }

  if (msg.type === 'cancel') {
    cancelBeforeId = Math.max(cancelBeforeId, msg.minId || 0);
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].id < cancelBeforeId) queue.splice(i, 1);
    }
    return;
  }

  if (msg.type === 'speak') {
    if (msg.id < cancelBeforeId) return;
    queue.push(msg);
    drain();
  }
});
