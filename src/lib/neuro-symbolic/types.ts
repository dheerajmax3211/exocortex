import type { AffectiveProfile } from '@/lib/cognitive-memory';

export type ClaimCategory =
  | 'biometric'
  | 'fitness'
  | 'career'
  | 'finance'
  | 'travel'
  | 'meal'
  | 'relationship'
  | 'belief'
  | 'project'
  | 'habit'
  | 'promise'
  | 'media'
  | 'general';

export interface AtomicClaim {
  id: string;
  category: ClaimCategory;
  subject: string;
  predicate: string;
  value: string;
  numericValue?: number;
  unit?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  eventDate: string;  // YYYY-MM-DD
  exactQuote: string;
  sourceEntryId: string;
  emotion?: AffectiveProfile['emotion'];
  confidence: number; // 0.0 - 1.0
  supersededById?: string;
  supersedesId?: string;
}

export interface LifeArcPoint {
  claimId: string;
  date: string;
  value: string;
  numericValue?: number;
  unit?: string;
  exactQuote: string;
  sourceEntryId: string;
}

export interface LifeArc {
  key: string; // e.g. "weight", "salary", "role", "belief:5am"
  label: string;
  category: ClaimCategory;
  points: LifeArcPoint[];
  latestValue: string;
  earliestValue: string;
  numericDelta?: number;
  unit?: string;
  hasReversal: boolean;
  summary: string;
}

export interface DuplicateGroup {
  canonicalEntryId: string;
  canonicalDate: string;
  duplicateEntryIds: string[];
  reason: string;
  similarity: number;
  snippet: string;
}

export interface EpisodeChapter {
  dayNumber: number;
  date: string;
  entryId: string;
  summary: string;
  meals: string[];
  places: string[];
  highlights: string[];
}

export interface CanonicalEpisode {
  id: string;
  title: string;
  slug: string;
  kind: 'trip' | 'project' | 'event' | 'chapter';
  startDate: string;
  endDate: string;
  dayCount: number;
  entryIds: string[];
  companions: string[];
  locations: string[];
  stayedAt: string[];
  meals: string[];
  reason?: string;
  chapters: EpisodeChapter[];
  exactQuotes: Array<{ date: string; entryId: string; quote: string }>;
}

export interface ConsolidationReport {
  totalRawEntries: number;
  uniqueCanonicalEntries: number;
  duplicateCount: number;
  duplicateGroups: DuplicateGroup[];
  episodes: CanonicalEpisode[];
  claimsCount: number;
  arcsCount: number;
}

export interface EvidenceReceipt {
  id: string;
  date: string;
  title: string;
  quote: string;
  sourceEntryId?: string;
  kind: 'claim' | 'episode' | 'entry' | 'fact' | 'arc';
  relevance: number;
}

export interface EvidenceBundle {
  query: string;
  confidence: number; // 0.0 - 1.0
  receipts: EvidenceReceipt[];
  matchedClaims: AtomicClaim[];
  matchedEpisodes: CanonicalEpisode[];
  matchedArcs: LifeArc[];
  allowedNumbers: Array<{ value: number; raw: string; unit?: string }>;
  allowedDates: string[];
}

export type QueryIntent =
  | 'duration_count'
  | 'frequency_count'
  | 'latest_stat'
  | 'timeline_evolution'
  | 'episode_day_detail'
  | 'companions_or_people'
  | 'reason_why'
  | 'open_loops'
  | 'belief_reversal'
  | 'identity_name'
  | 'identity_overview'
  | 'out_of_scope_coding'
  | 'general_recall';

export interface SymbolicAnswer {
  solved: boolean;
  intent: QueryIntent;
  abstained: boolean;
  answer: string;
  confidence: number;
  evidence: EvidenceBundle;
  computedMeta?: Record<string, any>;
}

export interface VerificationViolation {
  kind: 'unverified_number' | 'unverified_date' | 'duration_mismatch' | 'json_leak';
  found: string;
  expected?: string;
  detail: string;
}

export interface VerificationReport {
  verified: boolean;
  source: 'symbolic' | 'verified_neural' | 'repaired_by_shield' | 'abstained' | 'deterministic_composer';
  receiptCount: number;
  violations: VerificationViolation[];
  finalAnswer: string;
  receipts: EvidenceReceipt[];
}

export interface ResonanceMatch {
  id: string;
  date: string;
  title: string;
  excerpt: string;
  score: number;
  kind: 'echo' | 'pattern' | 'evolution' | 'tension';
  reason: string;
  sharedTerms: string[];
  emotion?: string;
}

export interface MemoryEntryRecord {
  id: string;
  raw_text: string;
  event_date?: string | null;
  entered_at?: string | null;
  source?: string | null;
  status?: string | null;
}

export interface MemoryEntityRecord {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
  aliases?: string[] | null;
  props?: Record<string, any> | null;
}

export interface MemoryFactRecord {
  id?: string;
  entity_id: string;
  key: string;
  value: string;
  valid_from?: string | null;
  entry_id?: string | null;
}

export interface MemoryEdgeRecord {
  id?: string;
  src: string;
  dst: string;
  relation: string;
  occurred_on?: string | null;
  valid_from?: string | null;
  props?: Record<string, any> | null;
}
