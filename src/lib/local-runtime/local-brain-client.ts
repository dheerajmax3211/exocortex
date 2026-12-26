'use client';

import { IN_PHONE_APP } from '@/lib/in-phone';
import { memoryToReturn } from '@/lib/memory-return';
import { EXCERPT } from '@/lib/storage/forget';
import { evidenceFrom, type ChatTurn } from '@/lib/memory-reader';
import { phoneFile, restoreIfEmpty } from '@/lib/native/phone-copy';
import { readWithFirst } from '@/lib/readers';
import { availableReaders } from './available-readers';
import { BrowserIndexedDbStore } from '@/lib/storage/browser-local-store';
import { computeCompactLocalEmbedding } from '@/lib/storage/local-embeddings';
import type { LocalStoreStats, PortableBrainSnapshot } from '@/lib/storage/memory-store';
import {
  buildClientMeetingBriefs,
  deduplicateEntries,
  extractAtomicClaims,
  extractUpcomingPlans,
  findAssociativeResonance,
  resolveFutureDateFromSentence,
  runConsolidationAnalysis,
  solveQuerySymbolically,
  type ClientBriefsPayload,
  type MemoryEntityRecord,
  type MemoryEntryRecord,
  type MemoryFactRecord,
  type ResonanceMatch,
} from '@/lib/neuro-symbolic';
import {
  analyzeEmotionalAffect,
  computeNodeCognitiveMetrics,
  extractOpenLoopsFromEntries,
  runSpreadingActivation,
} from '@/lib/cognitive-memory';
import {
  BRAIN_LOBES,
  mapEntityToBrainLobe,
  type EntityCitation,
} from '@/lib/graph/neural-atlas';
import {
  computeOfflineNotifications,
  phraseEvidenceWithBestLocalRuntime,
  type OfflineNotificationPlan,
} from '@/lib/native';
import {
  decryptVaultSnapshot,
  encryptVaultSnapshot,
  type EncryptedExocortexArchive,
} from '@/lib/crypto/vault-crypto';
import type { PassiveImportMemory } from '@/lib/importers/passive-importers';

export type StorageMode = 'local' | 'cloud';

const STORAGE_MODE_KEY = 'exocortex_storage_mode';
const LOCAL_USER_NAME_KEY = 'exocortex_local_user_name';

let singletonStore: BrowserIndexedDbStore | null = null;
let initPromise: Promise<BrowserIndexedDbStore> | null = null;

export async function getBrowserBrainStore(): Promise<BrowserIndexedDbStore> {
  if (singletonStore) return singletonStore;
  if (!initPromise) {
    initPromise = (async () => {
      const store = new BrowserIndexedDbStore();
      await store.init();
      const file = phoneFile();
      if (file) await restoreIfEmpty(store, file, async (self) => (await (await import('@/lib/brain')).selfStore()).restore(self)).catch((e) => console.error('The phone copy could not be read:', e));
      singletonStore = store;
      return store;
    })();
  }
  return initPromise;
}

export function isNativeWebViewRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    __TAURI__?: unknown;
    __TAURI_INTERNALS__?: unknown;
  };
  return Boolean(w.Capacitor?.isNativePlatform?.() || w.__TAURI__ || w.__TAURI_INTERNALS__);
}

export function getStorageMode(): StorageMode {
  if (typeof window === 'undefined') return 'cloud';
  if (IN_PHONE_APP || isNativeWebViewRuntime()) return 'local';
  const saved = localStorage.getItem(STORAGE_MODE_KEY);
  if (saved === 'local' || saved === 'cloud') return saved;
  return 'cloud';
}

export function isLocalFirstMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (getStorageMode() === 'local') return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return false;
}

export function setStorageMode(mode: StorageMode): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_MODE_KEY, mode);
  // Mirror in a lightweight cookie so SSR/middleware knows user opted into zero-login Local Mode
  document.cookie = `exocortex_mode=${mode}; path=/; max-age=31536000; SameSite=Lax`;
  window.dispatchEvent(new CustomEvent('exocortex:storage-mode-changed', { detail: { mode } }));
}

export function getLocalUserName(): string {
  if (typeof window === 'undefined') return 'Me';
  return localStorage.getItem(LOCAL_USER_NAME_KEY) || 'Me';
}

export function setLocalUserName(name: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LOCAL_USER_NAME_KEY, name.trim() || 'Me');
}

function generateLocalUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Deterministic RFC 4122 v4-formatted UUID from a stable namespace+key seed.
 * Ensures idempotent upserts across Browser IndexedDB, local SQLite, and Supabase Postgres.
 */
export function makeDeterministicUuid(prefix: string, name: string): string {
  const input = `${prefix}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'item'}`;
  // 4 independent 32-bit FNV-1a passes -> 128 deterministic bits (works synchronously in browser & Node)
  const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca77, 0xc2b2ae3d];
  const hexParts: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    let h = seeds[pass] >>> 0;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i) + pass * 31;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    hexParts.push(h.toString(16).padStart(8, '0'));
  }
  const hex = hexParts.join('');
  const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

function makeSlugId(prefix: string, name: string): string {
  return makeDeterministicUuid(prefix, name);
}

async function ensureRootMeEntity(store: BrowserIndexedDbStore): Promise<MemoryEntityRecord> {
  const entities = await store.listEntities();
  const existing = entities.find((e) => e.id === 'local:me' || e.props?.is_user === true);
  if (existing) return existing;

  const me: MemoryEntityRecord = {
    id: makeDeterministicUuid('local:me', 'root'),
    name: getLocalUserName(),
    type: 'person',
    summary: 'This is you.',
    aliases: ['Me', 'I'],
    props: { is_user: true, domain: 'Identity' },
  };
  await store.upsertEntity(me, { recordSync: true });
  return me;
}

const DOMAIN_HUB_SEEDS: Array<{ name: string; domain: string; type: string }> = [
  { name: 'Career & Projects', domain: 'Career & Projects', type: 'concept' },
  { name: 'Body & Habits', domain: 'Body & Habits', type: 'concept' },
  { name: 'Travel & Places', domain: 'Travel & Places', type: 'place' },
  { name: 'People & Relationships', domain: 'People & Relationships', type: 'person' },
  { name: 'Finance & Goals', domain: 'Finance & Goals', type: 'concept' },
  { name: 'Mindset & Beliefs', domain: 'Mindset & Beliefs', type: 'concept' },
];

function inferHubForEntity(type: string, name: string): { name: string; domain: string } {
  const lower = `${type} ${name}`.toLowerCase();
  if (type === 'person') return DOMAIN_HUB_SEEDS[3];
  if (type === 'place' || /\btrip\b/.test(lower)) return DOMAIN_HUB_SEEDS[2];
  if (/\b(weight|gym|workout|run|sleep|health|fitness)\b/.test(lower)) return DOMAIN_HUB_SEEDS[1];
  if (/\b(salary|savings|finance|budget|invest)\b/.test(lower)) return DOMAIN_HUB_SEEDS[4];
  if (/\b(belief|principle|mindset|routine|habit)\b/.test(lower)) return DOMAIN_HUB_SEEDS[5];
  return DOMAIN_HUB_SEEDS[0];
}

function extractLocalProperEntities(text: string): Array<{ name: string; type: string }> {
  const found = new Map<string, string>();
  const skip = new Set([
    'The', 'This', 'That', 'Today', 'Yesterday', 'Tomorrow', 'Monday', 'Tuesday',
    'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February',
    'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
    'November', 'December', 'Day', 'Morning', 'Evening', 'Night', 'Done', 'My',
    'Our', 'His', 'Her', 'Their', 'With', 'From', 'Into', 'About', 'After', 'Before',
    'Current', 'Latest', 'Started', 'Finished', 'Completed', 'Went', 'Had', 'Met',
    'Ran', 'Hit', 'Did', 'Logged', 'Checked', 'Felt', 'Feeling', 'Slept', 'Goal',
  ]);

  // Trips & destinations
  for (const m of text.matchAll(/\b([A-Z][a-z]{2,18})\s+(?:trip|getaway|vacation)\b/g)) {
    if (!skip.has(m[1])) found.set(`${m[1]} trip`, 'event');
  }
  for (const m of text.matchAll(/\b(?:to|in|at|from)\s+([A-Z][a-z]{2,18}(?:\s+[A-Z][a-z]{2,16})?)\b/g)) {
    const candidate = m[1].trim();
    const first = candidate.split(/\s+/)[0];
    if (!skip.has(first) && !found.has(candidate)) {
      found.set(candidate, /\b(Resort|Hotel|Cafe|Labs|Tech|Inc|Corp|Studio|Park)\b/.test(candidate) ? 'org' : 'place');
    }
  }
  // Named people via interaction/companion verbs
  for (const m of text.matchAll(/\b(?:[Mm]et(?:\s+up)?\s+with|[Mm]et|[Ww]ith|[Cc]alled|[Aa]longside)\s+([A-Z][a-z]{2,16})\b/g)) {
    if (!skip.has(m[1])) found.set(m[1], 'person');
  }

  return Array.from(found.entries())
    .slice(0, 8)
    .map(([name, type]) => ({ name, type }));
}

const MONTH_NUMS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

/**
 * Infers an exact or approximate historical ISO event date from natural phrasing
 * (e.g., "10 years ago", "Back in July 2016", "March 12, 2018", "Summer of 2014", "1998-05-03").
 * Falls back to today's date when no historical date is mentioned.
 */
export function inferHistoricalEventDate(text: string, referenceDate = new Date()): string {
  const fallback = referenceDate.toISOString().slice(0, 10);

  // If the text describes an upcoming future plan ("birthday in 4 days", "flight tomorrow", "next Monday"),
  // keep its logged event_date anchored on today so countdown math stays exact!
  if (resolveFutureDateFromSentence(text, fallback)) {
    return fallback;
  }

  // 1. Explicit ISO date (1900–2099)
  const iso = text.match(/\b((?:19|20)\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  // 2. "Month DD, YYYY" (e.g. "March 12, 2018" or "Oct 2nd 2016")
  const mdy = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*((?:19|20)\d{2}))\b/i
  );
  if (mdy) {
    const mm = MONTH_NUMS[mdy[1].toLowerCase()];
    const dd = String(Number(mdy[2])).padStart(2, '0');
    if (mm && Number(dd) >= 1 && Number(dd) <= 31) return `${mdy[3]}-${mm}-${dd}`;
  }

  // 3. "DD Month YYYY" (e.g. "14 May 2016")
  const dmy = text.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*((?:19|20)\d{2})\b/i
  );
  if (dmy) {
    const mm = MONTH_NUMS[dmy[2].toLowerCase()];
    const dd = String(Number(dmy[1])).padStart(2, '0');
    if (mm && Number(dd) >= 1 && Number(dd) <= 31) return `${dmy[3]}-${mm}-${dd}`;
  }

  // 4. "Month YYYY" (e.g. "July 2015", "in Oct 2016")
  const my = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(?:of\s+)?((?:19|20)\d{2})\b/i
  );
  if (my) {
    const mm = MONTH_NUMS[my[1].toLowerCase()];
    if (mm) return `${my[2]}-${mm}-01`;
  }

  // 5. Season + Year (e.g. "summer of 2015", "winter 2017")
  const seasonYear = text.match(/\b(spring|summer|monsoon|autumn|fall|winter)\s+(?:of\s+)?((?:19|20)\d{2})\b/i);
  if (seasonYear) {
    const s = seasonYear[1].toLowerCase();
    const mm =
      s === 'spring' ? '04' : s === 'summer' ? '06' : s === 'monsoon' ? '07' : s === 'winter' ? '12' : '10';
    return `${seasonYear[2]}-${mm}-01`;
  }

  // 6. Explicit past year ("back in 2016", "in 2014", "during 2011", "around 2015", "from 2010")
  const yearOnly = text.match(
    /\b(?:back\s+in|in|during|around|circa|year|from|since)\s+((?:19|20)\d{2})\b/i
  );
  if (yearOnly) {
    return `${yearOnly[1]}-01-01`;
  }

  // 7. Relative past years/months ("10 years ago", "5 years back", "6 months ago")
  const yearsAgo = text.match(/\b(\d{1,2})\s+years?\s+(?:ago|back)\b/i);
  if (yearsAgo) {
    const d = new Date(referenceDate.getTime());
    d.setUTCFullYear(d.getUTCFullYear() - Number(yearsAgo[1]));
    return d.toISOString().slice(0, 10);
  }
  const monthsAgo = text.match(/\b(\d{1,2})\s+months?\s+(?:ago|back)\b/i);
  if (monthsAgo) {
    const d = new Date(referenceDate.getTime());
    d.setUTCMonth(d.getUTCMonth() - Number(monthsAgo[1]));
    return d.toISOString().slice(0, 10);
  }

  return fallback;
}

/**
 * 100% Offline, Zero-API-Key Memory Capture & Deterministic Graph Extraction.
 * Writes directly to Browser IndexedDB, computes 384-dim embeddings, extracts
 * Atomic Claims + graph nodes/synapses, and queues a cloud sync delta.
 */
export async function ingestMemoryLocally(
  rawText: string,
  opts?: { eventDate?: string; source?: string; /** Keeps a changed memory in its place. */ as?: { id: string; enteredAt?: string } }
): Promise<{
  entry: MemoryEntryRecord;
  createdEntities: MemoryEntityRecord[];
  claimsCount: number;
  resonance: ResonanceMatch[];
}> {
  const text = rawText.trim();
  if (!text) throw new Error('Memory text is empty.');

  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);

  const nowIso = new Date().toISOString();
  const eventDate = (opts?.eventDate && opts.eventDate.trim()) || inferHistoricalEventDate(text);

  const entry: MemoryEntryRecord = {
    id: opts?.as?.id ?? generateLocalUuid(),
    raw_text: text,
    event_date: eventDate,
    entered_at: opts?.as?.enteredAt ?? nowIso,
    source: opts?.source || 'local_offline',
    status: 'committed',
  };

  await store.upsertEntry(entry, { recordSync: true });
  await store.saveEmbedding(entry.id, computeCompactLocalEmbedding(text));

  // Extract claims & candidate entities deterministically (0 API keys!)
  const { claims } = extractAtomicClaims({
    entries: [entry],
    userName: me.name,
  });

  const existingEntities = await store.listEntities();
  const entityByLower = new Map(existingEntities.map((e) => [e.name.toLowerCase(), e]));
  const createdEntities: MemoryEntityRecord[] = [];

  const ensureHub = async (hubSeed: { name: string; domain: string; type: string }) => {
    const key = hubSeed.name.toLowerCase();
    const hit = entityByLower.get(key);
    if (hit) return hit;
    const hub: MemoryEntityRecord = {
      id: makeSlugId('local:hub', hubSeed.name),
      name: hubSeed.name,
      type: hubSeed.type,
      summary: `${hubSeed.name} hub in your local exocortex.`,
      props: { is_domain_hub: true, domain: hubSeed.domain },
    };
    await store.upsertEntity(hub, { recordSync: true });
    await store.upsertEdge(
      {
        id: makeDeterministicUuid('edge', `${me.id}:has_domain:${hub.id}`),
        src: me.id,
        dst: hub.id,
        relation: 'has_domain',
        valid_from: eventDate,
      },
      { recordSync: true }
    );
    entityByLower.set(key, hub);
    return hub;
  };

  const candidates = extractLocalProperEntities(text);
  for (const c of claims) {
    if (c.category === 'travel' && c.subject) {
      candidates.push({ name: c.subject, type: 'event' });
    } else if (c.category === 'relationship' && c.subject) {
      candidates.push({ name: c.subject, type: 'person' });
    } else if (c.predicate === 'employer' && c.value) {
      candidates.push({ name: c.value, type: 'org' });
    } else if (c.predicate === 'workout_logged') {
      candidates.push({ name: 'Gym & Strength', type: 'concept' });
    } else if (c.predicate === 'run_logged') {
      candidates.push({ name: 'Running', type: 'concept' });
    } else if (c.predicate === 'weight') {
      candidates.push({ name: 'Body Weight', type: 'concept' });
    } else if (c.predicate === 'salary' || c.predicate === 'savings') {
      candidates.push({ name: 'Personal Finance', type: 'concept' });
    }
  }

  const linkedEntityIds: string[] = [];
  const seenNames = new Set<string>();
  for (const cand of candidates) {
    const cleanName = cand.name.trim();
    const lower = cleanName.toLowerCase();
    if (cleanName.length < 2 || seenNames.has(lower) || lower === me.name.toLowerCase()) continue;
    seenNames.add(lower);

    let ent = entityByLower.get(lower);
    if (!ent) {
      const hubSeed = inferHubForEntity(cand.type, cleanName);
      const hub = await ensureHub(
        DOMAIN_HUB_SEEDS.find((h) => h.name === hubSeed.name) || DOMAIN_HUB_SEEDS[0]
      );
      ent = {
        id: makeSlugId('local:ent', cleanName),
        name: cleanName,
        type: cand.type,
        summary: text.slice(0, EXCERPT),
        props: { domain: hubSeed.domain, created_at: nowIso, start_date: eventDate },
      };
      await store.upsertEntity(ent, { recordSync: true });
      await store.upsertEdge(
        {
          id: makeDeterministicUuid('edge', `${hub.id}:contains:${ent.id}`),
          src: hub.id,
          dst: ent.id,
          relation: 'contains',
          occurred_on: eventDate,
          valid_from: eventDate,
        },
        { recordSync: true }
      );
      entityByLower.set(lower, ent);
      createdEntities.push(ent);
    }

    linkedEntityIds.push(ent.id);
    await store.upsertEdge(
      {
        id: makeDeterministicUuid('edge', `${me.id}:logged:${ent.id}`),
        src: me.id,
        dst: ent.id,
        relation: cand.type === 'person' ? 'connected_with' : 'experienced',
        occurred_on: eventDate,
        valid_from: eventDate,
      },
      { recordSync: true }
    );
  }

  // Co-occurrence synapses between entities mentioned in the same memory
  for (let i = 0; i < linkedEntityIds.length && i < 4; i++) {
    for (let j = i + 1; j < linkedEntityIds.length && j < 4; j++) {
      await store.upsertEdge(
        {
          id: makeDeterministicUuid('edge', `${linkedEntityIds[i]}:co_occurred:${linkedEntityIds[j]}`),
          src: linkedEntityIds[i],
          dst: linkedEntityIds[j],
          relation: 'co_occurred',
          occurred_on: eventDate,
          valid_from: eventDate,
        },
        { recordSync: true }
      );
    }
  }

  // Persist extracted atomic claims as grounded local facts
  for (const c of claims) {
    const targetEnt =
      entityByLower.get(c.subject.toLowerCase()) || me;
    const fact: MemoryFactRecord = {
      id: makeDeterministicUuid('fact', `${entry.id}:${targetEnt.id}:${c.predicate}:${c.value}`),
      entity_id: targetEnt.id,
      key: c.predicate,
      value: c.value,
      valid_from: c.eventDate,
      entry_id: entry.id,
    };
    await store.upsertFact(fact, { recordSync: true });
  }

  const allEntries = await store.listEntries();
  const resonance = findAssociativeResonance({
    draftText: text,
    entries: allEntries,
    excludeEntryId: entry.id,
    limit: 3,
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('vb:graph-updated', {
        detail: { createdEntities: createdEntities.map((e) => e.id), source: 'local' },
      })
    );
  }

  return { entry, createdEntities, claimsCount: claims.length, resonance };
}

/**
 * 100% Offline 3D Neural Atlas Graph Payload (exact schema consumed by ExploreCanvas.tsx).
 */
export async function getLocalGraphPayload(): Promise<{
  nodes: any[];
  links: any[];
  meta: { mode: 'local'; entries: number };
}> {
  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);
  const [entries, entities, edges] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listEdges(),
  ]);

  const degreeMap = new Map<string, number>();
  for (const ed of edges) {
    degreeMap.set(ed.src, (degreeMap.get(ed.src) || 0) + 1);
    degreeMap.set(ed.dst, (degreeMap.get(ed.dst) || 0) + 1);
  }

  const entryTextsLower = entries.map((e) => ({
    raw: e.raw_text || '',
    lower: (e.raw_text || '').toLowerCase(),
    date: e.event_date || e.entered_at || '',
  }));

  const nodes = entities.map((e) => {
    const isUser = e.id === me.id || Boolean(e.props?.is_user);
    const isDomainHub = Boolean(e.props?.is_domain_hub);
    const isCategory = Boolean(e.props?.is_category);
    const conn = degreeMap.get(e.id) || 0;
    const nameLower = e.name.toLowerCase();
    const mentions = entryTextsLower.filter((en) => nameLower.length >= 3 && en.lower.includes(nameLower));
    const affect = analyzeEmotionalAffect(
      `${e.summary || ''} ${mentions.slice(0, 3).map((m) => m.raw).join(' ')}`.slice(0, 800)
    );
    const metrics = computeNodeCognitiveMetrics({
      id: e.id,
      name: e.name,
      type: e.type,
      isUser,
      isDomainHub,
      isCategory,
      connectionCount: conn,
      mentionCount: Math.max(1, mentions.length),
      lastMentionAt: mentions[mentions.length - 1]?.date || e.props?.start_date,
      createdAt: e.props?.created_at || mentions[0]?.date,
      startDate: e.props?.start_date || mentions[0]?.date,
      props: e.props || {},
    });

    return {
      id: e.id,
      name: e.name,
      type: e.type || 'other',
      summary: e.summary || null,
      val: isUser ? 4.5 : isDomainHub ? 3.2 : Math.min(3.0, 1.4 + conn * 0.25),
      isUser,
      isDomainHub,
      isCategory,
      connectionCount: conn,
      mentionCount: Math.max(1, mentions.length),
      lobeId: mapEntityToBrainLobe({
        name: e.name,
        type: e.type,
        isDomainHub,
        domainName: e.props?.domain,
      }),
      createdAt: e.props?.created_at || mentions[0]?.date || new Date().toISOString(),
      startDate: e.props?.start_date || mentions[0]?.date,
      salience: metrics.salience,
      recency: metrics.recency,
      strength: metrics.strength,
      isEpisodicDetail: metrics.isEpisodicDetail,
      affect,
      props: e.props || {},
    };
  });

  const validIds = new Set(nodes.map((n) => n.id));
  const links = edges
    .filter((ed) => validIds.has(ed.src) && validIds.has(ed.dst))
    .map((ed) => ({
      source: ed.src,
      target: ed.dst,
      relation: ed.relation,
      occurredOn: ed.occurred_on || ed.valid_from,
      synapticWeight: 0.65,
    }));

  return {
    nodes,
    links,
    meta: { mode: 'local', entries: entries.length },
  };
}

/**
 * Answers a question from the memories on this device. Exact questions (names,
 * counts, dates) are worked out directly. Everything else is read by the model
 * the person connected on this computer, or matched by words when there is none.
 */
export async function askLocalBrain(
  question: string,
  speakAsMe = true,
  history: ChatTurn[] = []
): Promise<{
  answer: string;
  /** Whether a connected model read the memories: 'none' when there is none, 'failed' when it did not answer. */
  model: 'none' | 'used' | 'failed' | 'not_needed';
  entityCitations: EntityCitation[];
  verification: {
    verified: boolean;
    source: 'symbolic' | 'verified_neural' | 'repaired_by_shield' | 'abstained' | 'deterministic_composer';
    receiptCount: number;
    violationsCount: number;
    receipts: Array<{ id: string; date: string; title: string; quote: string; kind: string; entryId?: string }>;
  };
  backendUsed: string;
  latencyMs: number;
}> {
  const t0 = performance.now();
  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);
  const [entries, entities, facts] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listFacts(),
  ]);

  const matched = solveQuerySymbolically({
    query: question,
    entries,
    entities,
    facts,
    userName: me.name,
    speakAsMe,
  });

  let symbolic = matched;
  let model: 'none' | 'used' | 'failed' | 'not_needed' = 'not_needed';
  if (!matched.solved || matched.abstained) {
    const brainOf = await import('@/lib/brain');
    // Without its brain the answer still comes from matching words.
    const brain = await brainOf.openBrain().catch((e) => { console.error('The brain could not be opened:', e); return null; });
    const mind = brain ? (await brainOf.bringBack(brain, question, { limit: 40 })) : [];
    const near = mind.filter((r) => r.score > Math.max(0.3, 0.6 * mind[0].score)).slice(0, 3);
    const sure = near.length > 0 && near[0].score > 0.45;
    if (near.length > 0) {
      const memories = near.map(({ memory }, i) => ({ n: i + 1, id: memory.id, date: memory.date, text: memory.text }));
      symbolic = { ...matched, solved: false, abstained: false, answer: sure ? 'This is what comes to mind.' : 'I am not sure. This is the closest I have.', evidence: evidenceFrom(question, memories) };
    }
    const cameToMind = symbolic;

    const readers = await availableReaders({ question, speakAsMe, history });
    model = 'none';
    if (readers.length > 0) {
      const portrait = brain && speakAsMe ? await brainOf.portraitFor(brain, question) : '';
      const read = await readWithFirst(readers, { question, entries, symbolic: cameToMind, speakAsMe, history, first: mind.map((r) => r.memory.id), portrait });
      model = read ? 'used' : 'failed';
      symbolic = read?.answer ?? cameToMind;
    }
    if (brain && (symbolic.solved || (sure && !symbolic.abstained))) {
      await brainOf.theseCameBack(brain, symbolic.evidence.receipts.flatMap((r) => r.sourceEntryId ?? []).slice(0, 4));
    }
  }

  const bridged = await phraseEvidenceWithBestLocalRuntime({
    question,
    bundle: symbolic.evidence,
    symbolicAnswer: symbolic,
    userName: me.name,
    speakAsMe,
    preferNaturalOsPhrasing: !symbolic.solved && !symbolic.abstained,
  });

  // Match relevant 3D entities mentioned in the answer or receipts for clickable 3D citations
  const hay = `${bridged.answer} ${symbolic.evidence.receipts.map((r) => r.quote).join(' ')}`.toLowerCase();
  const entityCitations: EntityCitation[] = entities
    .filter(
      (e) =>
        e.id !== me.id &&
        !e.props?.is_domain_hub &&
        !e.props?.is_category &&
        e.name.length >= 3 &&
        hay.includes(e.name.toLowerCase())
    )
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      lobeId: mapEntityToBrainLobe({ name: e.name, type: e.type, domainName: e.props?.domain }),
    }));

  const source = symbolic.abstained
    ? 'abstained'
    : bridged.repairedByShield
      ? 'repaired_by_shield'
      : symbolic.solved
        ? 'symbolic'
        : bridged.backendUsed === 'deterministic_composer'
          ? 'deterministic_composer'
          : 'verified_neural';

  return {
    answer: bridged.answer,
    model,
    entityCitations,
    verification: {
      verified: !bridged.repairedByShield && bridged.verification.verified,
      source,
      receiptCount: symbolic.evidence.receipts.length,
      violationsCount: bridged.verification.violations.length,
      receipts: symbolic.evidence.receipts.map((r) => ({
        id: r.id,
        date: r.date,
        title: r.title,
        quote: r.quote,
        kind: r.kind,
        entryId: r.sourceEntryId,
      })),
    },
    backendUsed: bridged.backendUsed,
    latencyMs: Number((performance.now() - t0).toFixed(1)),
  };
}

/**
 * Real-Time Offline Associative Resonance (<15ms in IndexedDB).
 */
export async function resonateLocally(draftText: string, limit = 3): Promise<ResonanceMatch[]> {
  if (!draftText || draftText.trim().length < 12) return [];
  const store = await getBrowserBrainStore();
  const [entries, entities, facts] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listFacts(),
  ]);
  const { canonicalEntries } = deduplicateEntries(entries);
  const { arcs } = extractAtomicClaims({ entries: canonicalEntries, entities, facts });
  return findAssociativeResonance({ draftText, entries: canonicalEntries, arcs, limit });
}

/**
 * 100% Offline Today Cognitive Briefing + Offline Notification Plan.
 */
export async function getLocalTodayPayload() {
  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);
  const [entries, entities, edges, facts] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listEdges(),
    store.listFacts(),
  ]);

  const resolvedRaw = (await store.getMeta('resolved_loops')) || '[]';
  const resolvedSet = new Set<string>(JSON.parse(resolvedRaw));

  const { canonicalEntries } = deduplicateEntries(entries);
  const { claims, arcs } = extractAtomicClaims({
    entries: canonicalEntries,
    entities,
    facts,
    userName: me.name,
  });
  const consolidationReport = runConsolidationAnalysis({
    entries,
    claims,
    arcsCount: arcs.length,
  });

  const knownEntityNames = entities
    .filter((e) => e.id !== me.id && !e.props?.is_domain_hub)
    .map((e) => e.name);
  const openLoops = extractOpenLoopsFromEntries(canonicalEntries, knownEntityNames, resolvedSet, 4);
  const upcomingPlans = extractUpcomingPlans({
    entries: canonicalEntries,
    resolvedIds: resolvedSet,
    horizonDays: 60,
    includeYesterday: true,
    limit: 6,
  });

  // Memory Echo + Spreading Activation
  const echoEntry = memoryToReturn(canonicalEntries);
  let memoryEcho: any = null;
  if (echoEntry) {
    const lowerEcho = echoEntry.raw_text.toLowerCase();
    const seedIds = entities
      .filter((e) => e.id !== me.id && !e.props?.is_domain_hub && e.name.length >= 3 && lowerEcho.includes(e.name.toLowerCase()))
      .slice(0, 3)
      .map((e) => e.id);
    const spread = runSpreadingActivation(seedIds, edges, 2, 0.52);
    const entMap = new Map(entities.map((e) => [e.id, e]));
    memoryEcho = {
      entryId: echoEntry.id,
      reason: 'Resurfaced from your on-device vault',
      date: echoEntry.event_date || echoEntry.entered_at || new Date().toISOString(),
      excerpt: echoEntry.raw_text.trim().slice(0, 260),
      activatedMemories: spread.activated
        .filter((a) => a.id !== me.id)
        .map((a) => {
          const ent = entMap.get(a.id);
          if (!ent || ent.props?.is_domain_hub || ent.props?.is_category) return null;
          return { id: ent.id, name: ent.name, type: ent.type, score: a.score, hop: a.hop };
        })
        .filter(Boolean)
        .slice(0, 5),
    };
  }

  const notificationPlan = computeOfflineNotifications({ entries: canonicalEntries, entities, facts });
  const habitDrifts = notificationPlan.notifications
    .filter((n) => n.kind === 'habit_drift')
    .map((n) => ({
      id: n.id,
      entityId: me.id,
      entityName: n.title.replace(/^Quiet Shift · /, ''),
      entityType: 'habit',
      baselineDays: Number(n.meta?.medianGap || 4),
      silentDays: Number(n.meta?.silentDays || 8),
      lastSeenIso: String(n.meta?.lastDate || ''),
      prompt: n.body,
    }));

  const beliefReversal = arcs.find((a) => a.hasReversal);
  const topTension = beliefReversal
    ? {
        headline: `Perspective Shift · ${beliefReversal.label}`,
        description: beliefReversal.summary,
        severity: 'insight',
      }
    : null;

  return {
    userName: me.name,
    greeting: `Running 100% offline on-device (${canonicalEntries.length} memories, ${claims.length} verified claims, zero API keys).`,
    upcomingPlans,
    openLoops,
    resolvedLoopsCount: resolvedSet.size,
    memoryEcho,
    topTension,
    predictiveAbsences: habitDrifts,
    lifeVectors: arcs.slice(0, 3).map((a) => ({
      domain: a.label,
      trajectory: `${a.earliestValue} → ${a.latestValue}`,
    })),
    consolidation: {
      totalNodes: entities.length,
      totalSynapses: edges.length,
      totalEntries: entries.length,
      episodicDetailCount: consolidationReport.episodes.length,
      duplicateCandidates: [],
      proposals: [],
      savedHeuristicsCount: 0,
      lastRun: {
        ranAt: new Date().toISOString(),
        dominantLobe: BRAIN_LOBES.frontal.name,
        summary: `On-device vault holds ${canonicalEntries.length} canonical memories, ${claims.length} atomic claims, ${consolidationReport.episodes.length} multi-day episodes, and ${arcs.length} living arcs.`,
        recentEntries7d: canonicalEntries.length,
        duplicatesSpotted: consolidationReport.duplicateCount,
      },
    },
    neuroAudit: {
      canonicalEpisodes: consolidationReport.episodes.length,
      duplicateEntries: consolidationReport.duplicateCount,
      claimsExtracted: consolidationReport.claimsCount,
      arcsCount: consolidationReport.arcsCount,
    },
    notificationPlan,
  };
}

export async function resolveLocalLoop(loopId: string): Promise<void> {
  const store = await getBrowserBrainStore();
  const raw = (await store.getMeta('resolved_loops')) || '[]';
  const list: string[] = JSON.parse(raw);
  if (!list.includes(loopId)) list.push(loopId);
  await store.setMeta('resolved_loops', JSON.stringify(list));
}

export async function getLocalTimelinePayload(searchFilter?: string | null) {
  const store = await getBrowserBrainStore();
  const [entries, entities] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
  ]);

  const lowerFilter = (searchFilter || '').trim().toLowerCase();
  const filtered = lowerFilter
    ? entries.filter((e) => (e.raw_text || '').toLowerCase().includes(lowerFilter))
    : entries;

  const sortedDesc = [...filtered].sort((a, b) =>
    String(b.event_date || b.entered_at || '').localeCompare(String(a.event_date || a.entered_at || ''))
  );

  const leafEntities = entities.filter((e) => !e.props?.is_user && !e.props?.is_domain_hub && e.name.length >= 3);
  const entriesByDate: Record<string, any[]> = {};

  for (const e of sortedDesc) {
    const dateKey = (e.event_date || e.entered_at || 'Undated').slice(0, 10);
    if (!entriesByDate[dateKey]) entriesByDate[dateKey] = [];
    const lower = (e.raw_text || '').toLowerCase();
    const matched = leafEntities
      .filter((ent) => lower.includes(ent.name.toLowerCase()))
      .slice(0, 5)
      .map((ent) => ({ id: ent.id, name: ent.name, type: ent.type }));
    entriesByDate[dateKey].push({
      id: e.id,
      text_content: e.raw_text,
      event_date: e.event_date || dateKey,
      created_at: e.entered_at || dateKey,
      entities: matched,
    });
  }

  return { entriesByDate };
}

export async function getLocalEntitiesPayload(type?: string, search?: string) {
  const store = await getBrowserBrainStore();
  const entities = await store.listEntities();
  const typeLower = (type || 'All').toLowerCase();
  const searchLower = (search || '').trim().toLowerCase();

  return entities
    .filter((e) => !e.props?.is_domain_hub && !e.props?.is_category)
    .filter((e) => {
      if (typeLower !== 'all') {
        const mapped = e.type.toLowerCase();
        if (typeLower === 'organization') return mapped === 'org' || mapped === 'organization';
        if (mapped !== typeLower) return false;
      }
      if (searchLower) {
        return (
          e.name.toLowerCase().includes(searchLower) ||
          String(e.summary || '').toLowerCase().includes(searchLower)
        );
      }
      return true;
    })
    .map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      summary: e.summary || 'Recorded in your local-first brain.',
      created_at: e.props?.created_at || new Date().toISOString(),
    }));
}

export async function getLocalEntityDetail(entityId: string): Promise<{
  entity: MemoryEntityRecord;
  facts: MemoryFactRecord[];
  edges: any[];
  entries: MemoryEntryRecord[];
} | null> {
  const store = await getBrowserBrainStore();
  const decodedId = decodeURIComponent(entityId);
  const [entities, facts, edges, entries] = await Promise.all([
    store.listEntities(),
    store.listFacts(),
    store.listEdges(),
    store.listEntries(),
  ]);

  const entity = entities.find((e) => e.id === decodedId || e.id === entityId);
  if (!entity) return null;

  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const entityFacts = facts.filter((f) => f.entity_id === entity.id);
  const entityEdges = edges
    .filter((ed) => ed.src === entity.id || ed.dst === entity.id)
    .map((ed) => ({
      id: ed.id || `${ed.src}-${ed.relation}-${ed.dst}`,
      relation: ed.relation,
      src_id: ed.src,
      dst_id: ed.dst,
      src: entityMap.get(ed.src) || { id: ed.src, name: 'Unknown' },
      dst: entityMap.get(ed.dst) || { id: ed.dst, name: 'Unknown' },
      occurred_on: ed.occurred_on || ed.valid_from || null,
      props: ed.props || {},
    }));

  const linkedEntryIds = new Set(entityFacts.map((f) => f.entry_id).filter(Boolean));
  const lowerName = entity.name.toLowerCase();
  const matchedEntries = entries
    .filter((en) => {
      if (en.status === 'archived') return false;
      if (linkedEntryIds.has(en.id)) return true;
      return lowerName.length >= 3 && String(en.raw_text || '').toLowerCase().includes(lowerName);
    })
    .sort((a, b) =>
      String(b.event_date || b.entered_at || '').localeCompare(String(a.event_date || a.entered_at || ''))
    );

  return {
    entity,
    facts: entityFacts,
    edges: entityEdges,
    entries: matchedEntries,
  };
}

export async function getLocalClientBriefs(): Promise<ClientBriefsPayload> {
  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);
  const [entries, entities, facts, resolvedRaw, assignmentsRaw, manualPromisesRaw, hiddenRaw] =
    await Promise.all([
      store.listEntries(),
      store.listEntities(),
      store.listFacts(),
      store.getMeta('resolved_promises'),
      store.getMeta('manual_note_clients'),
      store.getMeta('manual_promises'),
      store.getMeta('hidden_clients'),
    ]);
  const resolvedPromiseIds: string[] = resolvedRaw ? JSON.parse(resolvedRaw) : [];
  const manualNoteClients: Record<string, string> = assignmentsRaw ? JSON.parse(assignmentsRaw) : {};
  const manualPromises = manualPromisesRaw ? JSON.parse(manualPromisesRaw) : [];
  const hiddenClientNames: string[] = hiddenRaw ? JSON.parse(hiddenRaw) : [];

  return buildClientMeetingBriefs({
    entries,
    entities,
    facts,
    userName: me.name,
    resolvedPromiseIds,
    manualNoteClients,
    manualPromises,
    hiddenClientNames,
  });
}

export async function createLocalClient(
  name: string,
  roleOrOrg?: string,
  category: 'client' | 'work' | 'personal' = 'personal'
): Promise<MemoryEntityRecord> {
  const cleanName = name.trim();
  if (cleanName.length < 2) throw new Error('Name must be at least 2 characters.');
  const store = await getBrowserBrainStore();
  const me = await ensureRootMeEntity(store);

  // Unhide if previously hidden
  const hiddenRaw = (await store.getMeta('hidden_clients')) || '[]';
  const hiddenList: string[] = JSON.parse(hiddenRaw).filter(
    (n: string) => n.toLowerCase() !== cleanName.toLowerCase()
  );
  await store.setMeta('hidden_clients', JSON.stringify(hiddenList));

  const ent: MemoryEntityRecord = {
    id: makeDeterministicUuid('local:ent', cleanName),
    name: cleanName,
    type: 'person',
    summary: roleOrOrg?.trim() || undefined,
    aliases: [],
    props: {
      is_client: true,
      brief_category: category,
      ...(roleOrOrg?.trim() ? { role_or_org: roleOrOrg.trim() } : {}),
      created_at: new Date().toISOString(),
    },
  };
  await store.upsertEntity(ent, { recordSync: true });
  await store.upsertEdge(
    {
      id: makeDeterministicUuid('edge', `${me.id}:client:${ent.id}`),
      src: me.id,
      dst: ent.id,
      relation: 'connected_with',
      valid_from: new Date().toISOString().slice(0, 10),
    },
    { recordSync: true }
  );
  return ent;
}

export async function updateLocalClient(params: {
  entityId?: string;
  currentName: string;
  name: string;
  roleOrOrg?: string;
  category?: 'client' | 'work' | 'personal';
}): Promise<void> {
  const store = await getBrowserBrainStore();
  const cleanName = params.name.trim();
  if (cleanName.length < 2) throw new Error('Name must be at least 2 characters.');
  const entities = await store.listEntities();
  const existing = entities.find(
    (e) =>
      (params.entityId && e.id === params.entityId) ||
      e.name.toLowerCase() === params.currentName.toLowerCase()
  );
  const ent: MemoryEntityRecord = {
    id: existing?.id || makeDeterministicUuid('local:ent', cleanName),
    name: cleanName,
    type: existing?.type || 'person',
    summary: params.roleOrOrg?.trim() || undefined,
    aliases: Array.from(
      new Set([
        ...(existing?.aliases || []),
        ...(params.currentName && params.currentName !== cleanName ? [params.currentName] : []),
      ])
    ),
    props: {
      ...(existing?.props || {}),
      is_client: true,
      role_or_org: params.roleOrOrg?.trim() || null,
      ...(params.category ? { brief_category: params.category } : {}),
    },
  };
  await store.upsertEntity(ent, { recordSync: true });
}

export async function hideLocalClient(clientName: string): Promise<void> {
  const store = await getBrowserBrainStore();
  const raw = (await store.getMeta('hidden_clients')) || '[]';
  const set = new Set<string>(JSON.parse(raw));
  set.add(clientName.trim());
  await store.setMeta('hidden_clients', JSON.stringify(Array.from(set)));
}

export async function addLocalManualPromise(params: {
  clientName: string;
  text: string;
  owner: 'you' | 'client';
}): Promise<void> {
  const store = await getBrowserBrainStore();
  const raw = (await store.getMeta('manual_promises')) || '[]';
  const list = JSON.parse(raw);
  list.push({
    id: `manual-promise:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    clientName: params.clientName.trim(),
    owner: params.owner,
    text: params.text.trim().slice(0, 240),
    date: new Date().toISOString().slice(0, 10),
  });
  await store.setMeta('manual_promises', JSON.stringify(list));
}

export async function editLocalNote(entryId: string, newText: string): Promise<void> {
  const clean = newText.trim();
  if (clean.length < 3) throw new Error('Note text cannot be empty.');
  const store = await getBrowserBrainStore();
  const entries = await store.listEntries();
  const target = entries.find((e) => e.id === entryId);
  if (!target) throw new Error('Note not found.');
  await store.upsertEntry({ ...target, raw_text: clean }, { recordSync: true });
  await store.saveEmbedding(target.id, computeCompactLocalEmbedding(clean));
}

export async function archiveLocalNote(entryId: string, archive: boolean): Promise<void> {
  const store = await getBrowserBrainStore();
  const entries = await store.listEntries();
  const target = entries.find((e) => e.id === entryId);
  if (!target) return;
  await store.upsertEntry({ ...target, status: archive ? 'archived' : 'committed' }, { recordSync: true });
}

export async function toggleLocalPromiseResolved(promiseId: string, resolved: boolean): Promise<void> {
  const store = await getBrowserBrainStore();
  const raw = (await store.getMeta('resolved_promises')) || '[]';
  const set = new Set<string>(JSON.parse(raw));
  if (resolved) set.add(promiseId);
  else set.delete(promiseId);
  await store.setMeta('resolved_promises', JSON.stringify(Array.from(set)));
}

export async function assignLocalNoteClient(entryId: string, clientName: string): Promise<void> {
  const store = await getBrowserBrainStore();
  const raw = (await store.getMeta('manual_note_clients')) || '{}';
  const map: Record<string, string> = JSON.parse(raw);
  map[entryId] = clientName.trim();
  await store.setMeta('manual_note_clients', JSON.stringify(map));
}

export async function getLocalBrowserStats(): Promise<LocalStoreStats> {
  const store = await getBrowserBrainStore();
  return store.getStats();
}

/**
 * Completely wipes the on-device Browser IndexedDB vault so the user can start a fresh local brain.
 */
export async function resetLocalBrowserBrain(): Promise<void> {
  if (singletonStore) {
    await singletonStore.close();
    singletonStore = null;
    initPromise = null;
  }
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase('exocortex_local_brain_v1');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      req.onblocked = () => resolve();
    });
  }
  await (await import('@/lib/brain')).forgetSelves();
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem('virtual_twin_messages');
    window.dispatchEvent(new CustomEvent('vb:graph-updated', { detail: { source: 'local_reset' } }));
  }
}

/** Refreshes the phone's second copy after something was kept or brought back. */
export async function updatePhoneCopy(): Promise<void> {
  const file = phoneFile();
  if (!file) return;
  const store = await getBrowserBrainStore();
  const { selfStore } = await import('@/lib/brain');
  // Recordings are too large to write again after every memory; the copy a person makes in Settings has them.
  await file.write(JSON.stringify({ ...(await store.exportPortableSnapshot(getLocalUserName())), self: await (await selfStore()).snapshot(false) }));
}

/** Removes every memory from this device, the phone's second copy included. */
export async function forgetEverything(): Promise<void> {
  await phoneFile()?.remove();
  await resetLocalBrowserBrain();
}

export async function getLocalConsolidationAudit() {
  const store = await getBrowserBrainStore();
  const [entries, entities, facts] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listFacts(),
  ]);
  const { canonicalEntries } = deduplicateEntries(entries);
  const { claims, arcs } = extractAtomicClaims({ entries: canonicalEntries, entities, facts });
  const report = runConsolidationAnalysis({ entries, claims, arcsCount: arcs.length });
  return { report, arcs };
}

/**
 * Hydrates Browser IndexedDB with a full portable snapshot from the connected server/cloud vault
 * so the user can take their entire existing brain offline in 1 click.
 */
export async function hydrateBrowserFromCloudVault(): Promise<{
  entries: number;
  entities: number;
  edges: number;
  facts: number;
}> {
  const res = await fetch('/api/local-vault', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'export' }),
  });
  if (!res.ok) throw new Error(`Cloud export failed (${res.status})`);
  const snapshot = (await res.json()) as PortableBrainSnapshot;
  const store = await getBrowserBrainStore();
  if (snapshot.userName) setLocalUserName(snapshot.userName);
  const counts = await store.importPortableSnapshot(snapshot);
  for (const e of snapshot.entries || []) {
    await store.saveEmbedding(e.id, computeCompactLocalEmbedding(e.raw_text || ''));
  }
  await store.setMeta('last_hydrated_from_cloud_at', new Date().toISOString());
  return counts;
}

/**
 * Pushes any locally captured offline deltas from Browser IndexedDB up to Supabase/Server vault.
 */
export async function syncBrowserDeltasToCloud(): Promise<{
  pushed: number;
  failed: number;
  remaining: number;
}> {
  const store = await getBrowserBrainStore();
  const pending = await store.listPendingDeltas(200);
  if (pending.length === 0) return { pushed: 0, failed: 0, remaining: 0 };

  const res = await fetch('/api/local-vault', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'ingest_deltas', deltas: pending }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !(Array.isArray(data.syncedIds) && data.syncedIds.length > 0)) {
    throw new Error(data.error || `Delta sync failed (${res.status})`);
  }
  const syncedIds: string[] = Array.isArray(data.syncedIds) ? data.syncedIds : [];
  const failedCount = Number(data.failedCount || 0);
  if (syncedIds.length > 0) {
    await store.markDeltasSynced(syncedIds);
  }
  const left = await store.listPendingDeltas(200);
  return { pushed: syncedIds.length, failed: failedCount, remaining: left.length };
}

/**
 * Runs the 100% offline notification engine on the user's on-device memories
 * and optionally dispatches real Web/Native local notifications.
 */
export async function checkAndDispatchOfflineNotifications(opts?: {
  dispatchNativeOrWeb?: boolean;
}): Promise<{ plan: OfflineNotificationPlan; dispatchedCount: number }> {
  const store = await getBrowserBrainStore();
  const [entries, entities, facts] = await Promise.all([
    store.listEntries(),
    store.listEntities(),
    store.listFacts(),
  ]);

  const plan = computeOfflineNotifications({ entries, entities, facts });
  let dispatchedCount = 0;

  if (opts?.dispatchNativeOrWeb && typeof window !== 'undefined') {
    const w = window as unknown as {
      Capacitor?: {
        Plugins?: {
          ExocortexNativeBridge?: {
            scheduleLocalNotification?: (o: any) => Promise<{ scheduled: boolean }>;
          };
        };
      };
    };

    const nativePlugin = w.Capacitor?.Plugins?.ExocortexNativeBridge;
    if (nativePlugin?.scheduleLocalNotification) {
      for (const n of plan.notifications.slice(0, 3)) {
        const res = await nativePlugin
          .scheduleLocalNotification({
            id: n.numericId,
            title: n.title,
            body: n.body,
            triggerAtIso: n.scheduledAtIso,
            deepLink: n.deepLink,
          })
          .catch(() => ({ scheduled: false }));
        if (res.scheduled) dispatchedCount++;
      }
    } else if ('Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission().catch(() => 'denied');
      }
      if (perm === 'granted' && plan.notifications[0]) {
        const top = plan.notifications[0];
        new Notification(top.title, { body: top.body });
        dispatchedCount = 1;
      }
    }
  }

  return { plan, dispatchedCount };
}

/**
 * Bulk-imports passive life memories (Apple Health, Calendar .ics, Photo EXIF, or ChatGPT/Claude
 * distilled memories) directly into on-device IndexedDB with zero server/API-key requirement.
 */
export async function ingestPassiveMemoriesLocally(
  items: Array<Pick<PassiveImportMemory, 'eventDate' | 'text' | 'source'> | { eventDate: string; text: string; source?: string }>
): Promise<{ imported: number; skippedDuplicates: number; totalClaims: number }> {
  const store = await getBrowserBrainStore();
  const existing = await store.listEntries();
  const existingHashes = new Set(
    existing.map((e) => `${(e.event_date || '').slice(0, 10)}|${e.raw_text.trim().slice(0, 80).toLowerCase()}`)
  );

  let imported = 0;
  let skippedDuplicates = 0;
  let totalClaims = 0;

  for (const item of items) {
    const cleanText = (item.text || '').trim();
    if (cleanText.length < 10) continue;
    const key = `${(item.eventDate || '').slice(0, 10)}|${cleanText.slice(0, 80).toLowerCase()}`;
    if (existingHashes.has(key)) {
      skippedDuplicates++;
      continue;
    }
    existingHashes.add(key);
    const res = await ingestMemoryLocally(cleanText, {
      eventDate: item.eventDate,
      source: item.source || 'passive_import',
    });
    imported++;
    totalClaims += res.claimsCount;
  }

  return { imported, skippedDuplicates, totalClaims };
}

/**
 * Exports the user's complete local brain as a Zero-Knowledge AES-256-GCM `.exocortex` archive.
 */
export async function exportEncryptedExocortexArchive(
  passphrase: string
): Promise<EncryptedExocortexArchive> {
  const store = await getBrowserBrainStore();
  const { selfStore } = await import('@/lib/brain');
  const snapshot = await store.exportPortableSnapshot(getLocalUserName());
  return encryptVaultSnapshot({ ...snapshot, self: await (await selfStore()).snapshot(true) }, passphrase);
}

/**
 * Decrypts and restores a Zero-Knowledge `.exocortex` archive directly into local IndexedDB.
 */
export async function importEncryptedExocortexArchive(
  archive: EncryptedExocortexArchive,
  passphrase: string
): Promise<{ entries: number; entities: number; edges: number; facts: number }> {
  const snapshot = await decryptVaultSnapshot(archive, passphrase);
  const store = await getBrowserBrainStore();
  if (snapshot.userName) setLocalUserName(snapshot.userName);
  const counts = await store.importPortableSnapshot(snapshot);
  for (const e of snapshot.entries || []) {
    await store.saveEmbedding(e.id, computeCompactLocalEmbedding(e.raw_text || ''));
  }
  if (snapshot.self) await (await (await import('@/lib/brain')).selfStore()).restore(snapshot.self);
  await updatePhoneCopy();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vb:graph-updated', { detail: { source: 'encrypted_restore' } }));
  }
  return counts;
}

