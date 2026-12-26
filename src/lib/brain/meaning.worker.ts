import { env, pipeline } from '@xenova/transformers';

/** Turns words into meaning on this device. Its files come with the app and nothing is sent anywhere. */
const FILES = `${self.location.origin}/meaning/`;

/** Keeps the runtime for days without a connection. The model's own files are kept by the library in the same way. */
async function runtimeUrl(): Promise<string> {
  const url = `${FILES}ort-wasm-simd.wasm`;
  const cache = await caches.open('exocortex-meaning').catch(() => null);
  let res = await cache?.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`The runtime answered ${res.status}`);
    await cache?.put(url, res.clone()).catch(() => {});
  }
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'application/wasm' }));
}

async function load() {
  env.allowRemoteModels = false;
  env.localModelPath = FILES;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = { 'ort-wasm-simd.wasm': await runtimeUrl() };
  return pipeline('feature-extraction', 'all-MiniLM-L6-v2', { quantized: true });
}
let ready: ReturnType<typeof load> | null = null;

self.onmessage = async ({ data }: MessageEvent<{ id: number; texts: string[] }>) => {
  try {
    ready ??= load();
    const read = await ready;
    const vectors: Float32Array[] = [];
    for (const text of data.texts) vectors.push(Float32Array.from((await read(text.trim().slice(0, 1200) || '.', { pooling: 'mean', normalize: true })).data as Float32Array));
    self.postMessage({ id: data.id, vectors });
  } catch (error) {
    ready = null;
    self.postMessage({ id: data.id, error: String(error) });
  }
};
