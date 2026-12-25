/**
 * Compact On-Device Semantic Embedding Engine (384-dim).
 *
 * Dual-mode design for <45 MB mobile/desktop installs:
 *   1. `neural`: Uses quantized int8 `Xenova/all-MiniLM-L6-v2` (~22 MB ONNX, cached once)
 *      when available locally.
 *   2. `compact_local`: Zero-download, <1ms deterministic 384-dim feature-hashed word +
 *      character trigram + semantic-family projection vector. Always works offline, on
 *      first launch, and in lightweight environments with zero network calls.
 */

export const COMPACT_EMBEDDING_DIM = 384;

const SEMANTIC_CONCEPT_GROUPS: string[][] = [
  ['gym', 'workout', 'fitness', 'strength', 'muscle', 'training', 'squat', 'deadlift', 'bench', 'exercise', 'cardio'],
  ['run', 'running', 'jog', 'jogging', 'marathon', 'km', 'pace', 'stamina'],
  ['weight', 'kg', 'lbs', 'fat', 'lean', 'body', 'calories', 'protein', 'diet', 'nutrition'],
  ['sleep', 'slept', 'insomnia', 'tired', 'exhausted', 'drained', 'burnout', 'midnight', 'wake', '5am', '7am'],
  ['trip', 'travel', 'vacation', 'road', 'beach', 'hills', 'mountain', 'resort', 'hotel', 'flight', 'ooty', 'gokarna', 'munnar', 'coorg'],
  ['eat', 'ate', 'breakfast', 'lunch', 'dinner', 'food', 'dosa', 'idli', 'paratha', 'coffee', 'tea', 'restaurant', 'meal'],
  ['work', 'career', 'job', 'office', 'promotion', 'salary', 'ctc', 'engineer', 'developer', 'startup', 'project', 'code', 'architecture'],
  ['money', 'savings', 'finance', 'invest', 'sip', 'budget', 'debt', 'rent', 'portfolio', 'lakhs'],
  ['family', 'parents', 'mom', 'mother', 'dad', 'father', 'birthday', 'home'],
  ['friend', 'friends', 'met', 'coffee', 'dinner', 'conflict', 'apology', 'partner', 'mentor', 'relationship'],
  ['book', 'reading', 'movie', 'music', 'camera', 'photography', 'guitar', 'podcast'],
  ['promise', 'promised', 'todo', 'need', 'remind', 'deadline', 'unfinished'],
  ['happy', 'joy', 'proud', 'calm', 'peaceful', 'excited', 'grateful', 'great'],
  ['stressed', 'anxious', 'overwhelmed', 'frustrated', 'slump', 'sad', 'regret', 'guilt'],
];

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Computes a normalized 384-dim semantic vector in <1ms with 0 MB model dependency.
 * Blends exact word hashing (dims 0..255), character trigrams (dims 256..351),
 * and semantic concept-family activations (dims 352..383).
 */
export function computeCompactLocalEmbedding(text: string): Float32Array {
  const vec = new Float32Array(COMPACT_EMBEDDING_DIM);
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return vec;

  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  const wordSet = new Set(words);

  // 1. Word-level signed feature hashing (dims 0..255)
  for (const w of words) {
    const h = fnv1a32(`w:${w}`);
    const bucket = h & 255;
    const sign = (h >>> 8) & 1 ? 1 : -1;
    const weight = w.length >= 5 ? 1.4 : 1.0;
    vec[bucket] += sign * weight;
  }

  // 2. Character trigram hashing for morphological robustness ("running" ~ "run") (dims 256..351)
  for (const w of words) {
    if (w.length < 3) continue;
    const padded = `^${w}$`;
    for (let i = 0; i <= padded.length - 3; i++) {
      const tri = padded.slice(i, i + 3);
      const h = fnv1a32(`t:${tri}`);
      const bucket = 256 + (h % 96);
      const sign = (h >>> 7) & 1 ? 1 : -1;
      vec[bucket] += sign * 0.45;
    }
  }

  // 3. Semantic concept-family projections (dims 352..383)
  SEMANTIC_CONCEPT_GROUPS.forEach((group, gIdx) => {
    let hits = 0;
    for (const term of group) {
      if (wordSet.has(term) || cleaned.includes(term)) hits++;
    }
    if (hits > 0) {
      const slot = 352 + (gIdx % 32);
      vec[slot] += Math.min(3, hits) * 2.2;
    }
  });

  // L2-normalize
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 1e-8) {
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  }

  return vec;
}

export function cosineSimilarity(a: Float32Array | number[], b: Float32Array | number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    magA += va * va;
    magB += vb * vb;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 1e-8 ? dot / denom : 0;
}

/**
 * Returns quantized neural embedding (~22 MB int8 MiniLM) when `preferNeural` is enabled
 * and the local ONNX runtime succeeds; otherwise returns the <1ms compact local vector.
 */
export async function computeAdaptiveLocalEmbedding(
  text: string,
  options?: { preferNeural?: boolean }
): Promise<{ vector: Float32Array; mode: 'neural' | 'compact_local' }> {
  if (options?.preferNeural) {
    try {
      const { getEmbedding } = await import('@/lib/embeddings');
      const raw = await getEmbedding(text);
      if (Array.isArray(raw) && raw.length === COMPACT_EMBEDDING_DIM) {
        return { vector: new Float32Array(raw), mode: 'neural' };
      }
    } catch {
      // fall through cleanly to compact local vector
    }
  }
  return { vector: computeCompactLocalEmbedding(text), mode: 'compact_local' };
}
