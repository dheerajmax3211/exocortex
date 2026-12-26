import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getEmbedding } from '../../src/lib/embeddings';

/** Vectors from the same small model the app uses, kept between runs. */
export async function vectorsFor(texts: string[]): Promise<Float32Array[]> {
  const dir = path.join('node_modules/.cache/brain');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${createHash('sha1').update(texts.join('\n')).digest('hex')}.bin`);
  if (existsSync(file)) {
    const all = new Float32Array(new Uint8Array(readFileSync(file)).buffer);
    return texts.map((_, i) => all.slice(i * 384, (i + 1) * 384));
  }
  const out: Float32Array[] = [];
  for (const t of texts) out.push(Float32Array.from(await getEmbedding(t)));
  const all = new Float32Array(texts.length * 384);
  out.forEach((v, i) => all.set(v, i * 384));
  writeFileSync(file, new Uint8Array(all.buffer));
  return out;
}
