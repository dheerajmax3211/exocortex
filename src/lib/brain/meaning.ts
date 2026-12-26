let worker: Worker | null = null;
let count = 0;
let broken = false;
const waiting = new Map<number, (v: Float32Array[] | null) => void>();

/** The meaning of each text, worked out off the page's own thread. Null when this device cannot do it; words still work then. */
export function meaningOf(texts: string[]): Promise<Float32Array[] | null> {
  if (typeof Worker === 'undefined' || broken) return Promise.resolve(null);
  if (texts.length === 0) return Promise.resolve([]);
  if (!worker) {
    worker = new Worker(new URL('./meaning.worker.ts', import.meta.url));
    worker.onmessage = ({ data }: MessageEvent<{ id: number; vectors?: Float32Array[]; error?: string }>) => {
      if (data.error) console.error('Meaning could not be worked out:', data.error);
      waiting.get(data.id)?.(data.vectors ?? null);
      waiting.delete(data.id);
    };
    worker.onerror = (e) => {
      console.error('Meaning could not start:', e.message);
      broken = true;
      waiting.forEach((done) => done(null));
      waiting.clear();
    };
  }
  const id = ++count;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker!.postMessage({ id, texts });
  });
}
