import type { Answered } from './guess';
import type { Return } from './recall';

export interface KeptVector { id: string; /** A mark of the text it was made from, so an edited memory is read again. */ of: string; v: Float32Array; surprise: number }
export interface Voice { id: string; type: string; data: ArrayBuffer; seconds: number }
/** Everything the brain has learned that cannot be worked out again from the memories alone. */
export interface SelfSnapshot { answers: Answered[]; returns: Return[]; wrong: string[]; voices?: Array<{ id: string; type: string; seconds: number; base64: string }> }

const STORES = { vectors: 'id', voices: 'id', answers: 'at', returns: undefined, meta: 'key' } as const;
type Name = keyof typeof STORES;
const done = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Kept apart from the memories, one for each person who uses this browser. */
export class SelfStore {
  closed = false;
  private constructor(private readonly db: IDBDatabase) {}

  static nameFor = (who: string) => `exocortex_self_${who}`;

  static open(who: string): Promise<SelfStore> {
    const req = indexedDB.open(SelfStore.nameFor(who), 1);
    req.onupgradeneeded = () => {
      for (const [name, key] of Object.entries(STORES)) req.result.createObjectStore(name, key ? { keyPath: key } : { autoIncrement: true });
    };
    return done(req).then((db) => {
      // Lets "erase everything" go ahead while another tab is open.
      const self = new SelfStore(db);
      db.onversionchange = () => self.close();
      return self;
    });
  }

  /** Erases what was learned about everyone who used this browser. */
  static async eraseAll(who: string[]): Promise<void> {
    const here = (await indexedDB.databases?.().catch(() => [])) ?? [];
    const names = new Set([...who.map(SelfStore.nameFor), ...here.flatMap((d) => (d.name?.startsWith(SelfStore.nameFor('')) ? d.name : []))]);
    await Promise.all([...names].map(SelfStore.erase));
  }

  private static erase(name: string): Promise<void> {
    return new Promise((ok, no) => {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => ok();
      req.onerror = () => no(req.error);
    });
  }

  close(): void { this.closed = true; this.db.close(); }
  all<T>(name: Name): Promise<T[]> { return done(this.db.transaction(name).objectStore(name).getAll() as IDBRequest<T[]>); }
  one<T>(name: Name, key: string): Promise<T | undefined> { return done(this.db.transaction(name).objectStore(name).get(key) as IDBRequest<T | undefined>); }

  put(name: Name, values: unknown[]): Promise<void> {
    return new Promise((ok, no) => {
      const tx = this.db.transaction(name, 'readwrite');
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => no(tx.error);
      for (const v of values) tx.objectStore(name).put(v);
    });
  }

  remove(name: Name, keys: string[]): Promise<void> {
    return new Promise((ok, no) => {
      const tx = this.db.transaction(name, 'readwrite');
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => no(tx.error);
      for (const k of keys) tx.objectStore(name).delete(k);
    });
  }

  empty(name: Name): Promise<void> {
    return new Promise((ok, no) => {
      const tx = this.db.transaction(name, 'readwrite');
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => no(tx.error);
      tx.objectStore(name).clear();
    });
  }

  keys(name: Name): Promise<string[]> { return done(this.db.transaction(name).objectStore(name).getAllKeys() as IDBRequest<string[]>); }

  async note<T>(key: string): Promise<T | null> { return (await this.one<{ value: T }>('meta', key))?.value ?? null; }
  setNote(key: string, value: unknown): Promise<void> { return this.put('meta', [{ key, value }]); }

  async snapshot(withVoices: boolean): Promise<SelfSnapshot> {
    const [answers, returns, wrong, voices] = await Promise.all([this.all<Answered>('answers'), this.all<Return>('returns'), this.note<string[]>('wrong'), withVoices ? this.all<Voice>('voices') : []]);
    return { answers, returns, wrong: wrong ?? [], ...(withVoices && { voices: voices.map(({ id, type, seconds, data }) => ({ id, type, seconds, base64: toBase64(data) })) }) };
  }

  /** Puts a copy back. What is already here stays. */
  async restore(s: SelfSnapshot): Promise<void> {
    const [returns, wrong] = await Promise.all([this.all<Return>('returns'), this.note<string[]>('wrong')]);
    const have = new Set(returns.map((r) => `${r.id} ${r.at}`));
    await this.put('answers', s.answers ?? []);
    await this.put('returns', (s.returns ?? []).filter((r) => !have.has(`${r.id} ${r.at}`)));
    await this.setNote('wrong', [...new Set([...(wrong ?? []), ...(s.wrong ?? [])])]);
    await this.put('voices', (s.voices ?? []).map(({ id, type, seconds, base64 }) => ({ id, type, seconds, data: fromBase64(base64) } satisfies Voice)));
  }
}

export function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export const fromBase64 = (text: string): ArrayBuffer => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
