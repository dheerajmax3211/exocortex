import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { SelfSnapshot } from '@/lib/brain/self-store';
import type { PortableBrainSnapshot } from '@/lib/storage/memory-store';

/** One file in the app's own folder. */
export interface PhoneFile {
  read: () => Promise<string | null>;
  write: (text: string) => Promise<void>;
  remove: () => Promise<void>;
}

const PATH = 'memories.json';
const NEXT = 'memories.next.json';
const directory = Directory.Data;

/** The phone may clear a web view's storage when it runs low on space, so the app keeps this second copy. */
export const phoneFile = (): PhoneFile | null => (!Capacitor.isNativePlatform() ? null : {
  read: async () => {
    // The second name covers a phone that switched off between the two steps of a write.
    for (const path of [PATH, NEXT]) {
      try {
        const text = String((await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 })).data);
        JSON.parse(text);
        return text;
      } catch { /* missing or cut short: try the other one */ }
    }
    return null;
  },
  write: async (data) => {
    await Filesystem.writeFile({ path: NEXT, data, directory, encoding: Encoding.UTF8 });
    await Filesystem.deleteFile({ path: PATH, directory }).catch(() => {});
    await Filesystem.rename({ from: NEXT, to: PATH, directory, toDirectory: directory });
  },
  remove: async () => {
    for (const path of [PATH, NEXT]) await Filesystem.deleteFile({ path, directory }).catch(() => {});
  },
});

interface Restorable {
  listEntries: (opts?: { limit?: number }) => Promise<unknown[]>;
  importPortableSnapshot: (snapshot: PortableBrainSnapshot) => Promise<unknown>;
}

/** Puts the memories back when the phone has cleared them. */
export async function restoreIfEmpty(store: Restorable, file: PhoneFile, restoreSelf?: (self: SelfSnapshot) => Promise<void>): Promise<boolean> {
  if ((await store.listEntries({ limit: 1 })).length > 0) return false;
  const text = await file.read();
  if (!text) return false;
  const snapshot = JSON.parse(text) as PortableBrainSnapshot;
  await store.importPortableSnapshot(snapshot);
  if (snapshot.self) await restoreSelf?.(snapshot.self);
  return true;
}
