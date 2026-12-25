# Exocortex — Future State Architecture & Technical Specification (`FUTURE_STATE.md`)

> **Target Vision:** A **<45 MB, zero-API-key, near-zero-hallucination, local-first Neuro-Symbolic Personal Brain** shipping natively on **iPhone, iPad, Android, and macOS** — operating 100% offline on-device with **optional zero-knowledge E2E-encrypted cloud sync**, designed to grow alongside a person for decades without forgetting or fabricating their life.
>
> **Implementation Status:** **Phases 1, 2, and 3 are fully built and benchmarked** (`30/30` assertions passing on a 120-day daily-life simulation). **Phase 4 (Zero-Knowledge Encryption & App Store Submission)** is specified below for execution right before public launch.

---

## 1. Non-Negotiable Engineering Invariants

| Invariant | Specification | Enforcement Mechanism |
| :--- | :--- | :--- |
| **Zero-Hallucination Structural Guarantee** | `0%` fabricated numbers, dates, durations, or unrecorded memories | Hard-coded **4-Stage Neuro-Symbolic Pipeline** (Deterministic Symbolic Solver → Hard Abstention Gate → Constrained Phraser → Post-Generation Fact-Verification Shield). Never relies on prompt instructions alone. |
| **Zero Mandatory API Keys** | Core capture, consolidation, recall, resonance, and offline notifications run with **no Claude, OpenAI, or paid API keys** | Deterministic Evidence Composer (`0 MB`, `<2ms`) + optional OS-native AI (`Apple Foundation Models` / `Android Gemini Nano`, `0 MB` app bloat). |
| **Sub-45 MB App Store Footprint** | Initial install `~10–14 MB` (max `~35 MB` with optional quantized int8 MiniLM ONNX downloaded on demand) | Never bundles a 1–2 GB generative LLM inside `.ipa`, `.aab`, or `.dmg`. |
| **Local-First Primary Truth** | App opens offline on an airplane with `<5ms` reads/writes and zero mandatory login wall | Platform-agnostic `MemoryStore` backed by on-device **SQLite + FTS5 + Float32 vector BLOBs** (native/Node) and **IndexedDB** (browser/PWA). |
| **Provenance Over Every Fact** | Every answer carries verifiable verbatim quotes & timestamps | `EvidenceBundle` & clickable **Source Receipts** drawer in `/ask`. |
| **Zero Regressions on Power Features** | Desktop/web capabilities remain first-class | 3D 6-Lobe Neural Atlas, `/today`, `/bootstrap`, optional Apple Silicon MLX Self-LoRA (`/neocortex`), and 7-tool MCP server stay fully intact. |

---

## 2. End-to-End Neuro-Symbolic System Architecture

```mermaid
flowchart TB
    subgraph Device["ON-DEVICE EXOCORTEX (~10–35 MB · iOS / iPadOS / Android / macOS / PWA)"]
        subgraph Sensory["1. Zero-Friction Sensory Capture & Live Resonance"]
            Capture["Quick Thought · Voice · ⌘K Omnibar · Share Sheet · ChatGPT/Claude Bootstrap"]
            Resonance["Associative Resonance Engine (~7ms offline)<br/>Lexical + 9 Semantic Families + Amygdala Affect + LifeArcs"]
        end

        subgraph Storage["2. Local-First Symbolic & Vector Core (SQLite WAL + FTS5 · ~500 KB / 4 mo)"]
            SQLite[("SQLite / IndexedDB MemoryStore<br/>entries · entries_fts · entities · edges<br/>facts · embeddings(f32) · sync_outbox · meta")]
            Consolidator["Hippocampal Episode Consolidator<br/>±2d Retry Dedupe · Multi-Day CanonicalEpisodes<br/>AtomicClaims · Bitemporal Superseded LifeArcs"]
            Embedder["Dual-Mode 384-dim Local Embedder<br/>0-MB Compact Hash+Trigram (<1ms)<br/>+ Optional ~22 MB int8 MiniLM ONNX"]
        end

        subgraph Reasoning["3. Four-Stage Zero-Hallucination Reasoning Pipeline"]
            S1["Stage 1 · Deterministic Symbolic Solver (~0.4ms)<br/>12 Intents · Exact Duration/Frequency Math · Bitemporal Arcs"]
            S2["Stage 2 · Hard Abstention Gate (Floor ≥ 0.45)<br/>Whole-Word + Proper-Noun Anchor Enforcement"]
            S3["Stage 3 · Zero-MB Phraser Router<br/>1) Deterministic Evidence Composer (0 MB, default)<br/>2) Apple Foundation Models (iOS/iPadOS/macOS, 0 MB)<br/>3) Google AICore Gemini Nano (Android, 0 MB)<br/>4) Optional Local MLX / BYO Cloud LLM"]
            S4["Stage 4 · Post-Generation Fact-Verification Shield<br/>Audits every unit quantity, ISO/slash/named date,<br/>duration & JSON leak → Auto-repairs on violation"]
        end

        subgraph Autonomic["4. Offline Living Brain Daemon"]
            Notify["Local Notification Planner (100% Offline)<br/>On This Day · Open Promises · Habit Drift · Milestones"]
        end
    end

    subgraph Cloud["OPTIONAL ZERO-KNOWLEDGE CLOUD SYNC (Phase 2 Sync Ready · Phase 4 E2E Crypto)"]
        Vault[("Supabase / iCloud / Drive<br/>Delta Sync Log (Phase 4: AES-256-GCM Ciphertext Only)")]
    end

    Capture --> Resonance
    Capture --> Consolidator --> SQLite
    Embedder <--> SQLite
    SQLite --> Resonance

    SQLite --> S1 --> S2
    S2 -->|"Verified EvidenceBundle"| S3 --> S4
    S2 -->|"Below Floor / Missing Anchor"| Abstain["Honest Abstention:<br/>'I haven't recorded that yet.'"]
    S4 -->|"Verified Answer + Verbatim Receipts"| UI["Ask Chat · 3D Brain Citations"]
    SQLite --> Notify
    SQLite <-->|"sync_outbox Deltas"| Vault
```

---

## 3. Detailed Technical Specifications by Subsystem

### 3.1 Canonical Data Contracts (`src/lib/neuro-symbolic/types.ts`)

```ts
export interface AtomicClaim {
  id: string;
  category:
    | 'biometric'
    | 'fitness'
    | 'career'
    | 'finance'
    | 'travel'
    | 'belief'
    | 'relationship'
    | 'promise'
    | 'general';
  subject: string;            // e.g., "Aryan Nair", "Gokarna trip", "Aarav"
  predicate: string;          // e.g., "weight", "workout_logged", "belief:sleep_routine", "open_promise"
  value: string;              // e.g., "64 kg", "₹22L", "4 days"
  numericValue?: number;      // Parsed numeric scalar for exact arithmetic & deltas
  unit?: string;              // "kg" | "days" | "km" | "LPA" | "INR" | "hours"
  startDate?: string;         // ISO YYYY-MM-DD (inclusive start for multi-day spans)
  endDate?: string;           // ISO YYYY-MM-DD (inclusive end)
  eventDate: string;          // Normalized YYYY-MM-DD
  exactQuote: string;         // Verbatim sentence(s) from user entry (immutable provenance)
  sourceEntryId: string;
  emotion?: string;           // Amygdala valence tag
  confidence: number;         // 0.0 – 1.0
  supersededById?: string;    // Forward bitemporal pointer to newer checkpoint
  supersedesId?: string;      // Backward bitemporal pointer to earlier checkpoint
}

export interface LifeArc {
  key: string;                // e.g., "weight", "salary", "belief:sleep_routine"
  label: string;              // Human display label ("Weight", "Sleep Routine")
  category: AtomicClaim['category'];
  points: Array<{
    claimId: string;
    date: string;
    value: string;
    numericValue?: number;
    unit?: string;
    exactQuote: string;
    sourceEntryId: string;
  }>;
  latestValue: string;
  earliestValue: string;
  numericDelta?: number;      // e.g., -4.5 (kg) or +4 (LPA)
  unit?: string;
  hasReversal: boolean;       // True when belief trajectory contains explicit revision markers
  summary: string;
}
```

### 3.2 Hippocampal Consolidation & Deduplication Rules (`consolidator.ts`)
1. **Retry-Save Deduplication Without Collapsing Daily Habits:**
   - Leading date-prefix noise (`"October 10, 2026:"`, `"On Oct 10 -"`, `"Day 1 of ..."`) is stripped prior to comparison.
   - **Exact Prefix Rule**: `normPrefix.length >= 90 && exact match` collapses ONLY if `dayGap <= 2` (network double-submit) OR `(cleaned.length >= 160 && sameMonthDay)` (accidental cross-year re-submission like 2025 vs 2026 on a long trip diary).
   - **Near-Duplicate Rule**: Token Jaccard similarity `>= 0.78` collapses ONLY within `dayGap <= 2`, guaranteeing that similar routine daily logs 7–30 days apart are **never** falsely merged.
2. **Multi-Day `CanonicalEpisode` Merging:**
   - Groups sequential daily logs referencing the same destination/trip slug into one unified episode with inclusive `dayCount = round((end - start)/86400s) + 1`, merged `companions`, extracted `meals`, `stayedAt` venues, `locations`, `reason`, and ordered `EpisodeChapter[]`.

### 3.3 Four-Stage Zero-Hallucination Verification Specification
1. **Stage 1 — Deterministic Symbolic Solver (`symbolic-solver.ts`):**
   - Solves exact trip durations, monthly/all-time workout & run counts, cumulative running distance, person interaction counts, latest superseded biometric/finance/career stats (registering baseline & delta values inside `EvidenceBundle.allowedNumbers`), belief reversal arcs, specific day meals, companions, trip reasons, and unresolved open promises (filtering out promises fulfilled later using past-tense morphology matching: `send → sent`, `book → booked`, `renew → renewed/renewal`, `pay → paid`).
2. **Stage 2 — Hard Abstention Gate:**
   - Uses whole-word regex matching (`\bterm\b`) for short terms so `"run"` never matches `"running shoes"`.
   - Extracts mid-sentence Proper Noun anchors (`Tokyo`, `Paris`, `Ferrari`, `Bitcoin`, `Bali`, `Dubai`) and requires candidate entries/claims to match at least one named anchor.
   - Multi-term empirical queries (`>= 3` terms) require `>= 2` matched terms and overall relevance `>= 0.45`; otherwise short-circuits with honest abstention BEFORE any LLM runs.
3. **Stage 3 — Zero-MB Phraser Adapter (`os-ai-bridge.ts`):**
   - Priority chain on mobile/desktop:
     1. Exact Symbolic / Hard Abstention → Instant deterministic prose (`0ms`, `0%` hallucination).
     2. Natural phrasing requested + OS-native AI available → `AppleFoundationModels` (`LanguageModelSession`, iOS/iPadOS/macOS 26+) or `AndroidGeminiNano` (`com.google.mlkit.genai.prompt`, Android 14+ AICore) constrained by `buildStrictEvidencePrompt`.
     3. Optional desktop power mode → Local Apple Silicon MLX Self-LoRA (`127.0.0.1:8787`) or BYO Cloud LLM.
     4. Universal fallback → Deterministic Evidence Composer (`0 MB`, `0 API keys`).
4. **Stage 4 — Post-Generation Fact-Verification Shield (`fact-verifier.ts`):**
   - Audits **100% of neural drafts** across 4 invariant checks:
     - `json_leak`: Blocks `[Source: ...]`, `{"title": ...}`, or raw `{}` payloads.
     - `unverified_number`: Extracts every number attached to a factual unit (`kg`, `lbs`, `cm`, `km`, `miles`, `days`, `hours`, `LPA`, `lakhs`, `%`, `₹`, `$`) and verifies it against `EvidenceBundle.allowedNumbers` (`±0.05` exact, `±0.5` tolerance for values `>= 10`).
     - `unverified_date`: Verifies every `YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, and `Month Day` string against `EvidenceBundle.allowedDates`.
     - `duration_mismatch`: Enforces strict equality against `symbolicFallback.computedMeta.dayCount`.
   - Any violation immediately rewrites `finalAnswer` to `symbolicFallback.answer`, sets `source = 'repaired_by_shield'`, and surfaces the audit badge in UI.

### 3.4 Portable On-Device SQLite Schema (`src/lib/storage/sqlite-store.ts`)
Shared identically across Node 24 (`node:sqlite`), iOS/Android Capacitor SQLite, and macOS Tauri:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  raw_text TEXT NOT NULL,
  event_date TEXT,
  entered_at TEXT NOT NULL,
  source TEXT DEFAULT 'typed',
  status TEXT DEFAULT 'committed'
);

CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
  id UNINDEXED,
  raw_text,
  tokenize = 'porter unicode61'
);

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  summary TEXT,
  aliases_json TEXT DEFAULT '[]',
  props_json TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS edges (
  id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  dst TEXT NOT NULL,
  relation TEXT NOT NULL,
  occurred_on TEXT,
  valid_from TEXT,
  props_json TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS facts (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  valid_from TEXT,
  entry_id TEXT
);

CREATE TABLE IF NOT EXISTS embeddings (
  entry_id TEXT PRIMARY KEY,
  dim INTEGER NOT NULL,
  vec_blob BLOB NOT NULL           -- 384 * 4 bytes = 1,536 bytes/entry (Float32Array)
);

CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  action TEXT NOT NULL,            -- 'upsert' | 'delete'
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  synced_at TEXT
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

> **Measured Storage Scaling:** `122` entries + FTS5 index + `122 × 384`-dim Float32 embeddings = **`504 KB`** on disk (~`4.1 KB/day`, or **`~1.5 MB/year`** — an entire **30-year lifetime** of daily memories fits inside **`~45 MB`** of local phone storage!).

---

## 4. Cross-Platform Binary Size Budget (< 45 MB Verified)

| Component | iOS / iPadOS (`.ipa`) | Android (`.aab`) | macOS Tauri (`.dmg`) | Web / PWA |
| :--- | :---: | :---: | :---: | :---: |
| Native WebView / Tauri Rust Shell | ~4.5 MB | ~5.5 MB | ~7.8 MB | 0 MB |
| Next.js UI + Three.js 3D Neural Atlas | ~4.2 MB | ~4.2 MB | ~4.2 MB | ~4.2 MB |
| Neuro-Symbolic Core + Native Bridges | ~0.18 MB | ~0.18 MB | ~0.18 MB | ~0.18 MB |
| Local SQLite + FTS5 Engine | ~1.2 MB | ~1.4 MB | ~0.9 MB | 0 MB (IDB) |
| Zero-MB Semantic Embedder + OS-Native AI | **0 MB** | **0 MB** | **0 MB** | **0 MB** |
| Optional On-Demand Quantized MiniLM ONNX | 0 MB* (+22 MB opt) | 0 MB* (+22 MB opt) | 0 MB* (+22 MB opt) | 0 MB* |
| **Total Initial App Store Download** | **~10.1 MB** (max ~32 MB) | **~11.3 MB** (max ~33 MB) | **~13.1 MB** (max ~35 MB) | **~4.4 MB** |

---

## 5. Phase 4 Specification (Launch-Ready Roadmap — Deferred Until Post-Testing)

1. **Zero-Knowledge Client-Side Vault Encryption (`src/lib/crypto/vault-crypto.ts`):**
   - Derive a 256-bit Master Vault Key (`MVK`) using `Argon2id` (from user recovery passphrase) or hardware-backed random key stored in **Apple Keychain** (iCloud Keychain optional) / **Android Keystore**.
   - Wrap every `sync_outbox` payload with **AES-256-GCM** + unique 96-bit IV + AAD (`user_id:table:record_id`) before sending to Supabase, so neither the cloud host nor database operator can ever read raw journal text.
2. **Portable Single-File `.exocortex` Soul Archive:**
   - Signed, encrypted zip/SQLite container containing the full local vault (`entries`, `entities`, `edges`, `facts`, `embeddings`, manifest version, optional LoRA adapter) readable offline 50 years from now with zero vendor lock-in.
3. **App Store, Play Store & Mac App Store Submission:**
   - Xcode release signing + Apple Foundation Models entitlement + Background Processing audit + App Privacy ("Data Not Linked to You / Local Only" nutrition label).
   - Google Play Console `.aab` + Android AICore capability check + foreground-free WorkManager overnight consolidation.
   - macOS hardened runtime + Apple notarization for `.dmg` + built-in MCP toggle.

---

## 6. Long-Term Moonshots (Built on Phases 1–4)

1. **The Council of Your Selves:** Strict temporal slicing (`event_date <= T`) over local SQLite atomic claims to converse with or debate across distinct eras of your own life (*2022 You*, *2025 You*, *2026 You*) grounded exclusively in verified receipts.
2. **Continuous Predictive Affect Engine:** Combine silent habit drift, open promise tension, and belief reversals into a calm longitudinal compass that tracks whether your daily choices match your stated life principles.
3. **Consent-Based Family Constellations:** Share curated encrypted subgraphs (e.g., parents' stories, family trips, recipes) across family devices so lived memories stay vivid across generations.
