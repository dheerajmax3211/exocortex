# Exocortex — Current State (`CURRENT_STATE.md`)

> **Last Updated:** 2026-12-25 (IST)  
> **Architecture Stage:** **Phases 0, 1, 2, and 3 Built & Verified** (Phase 4 — Zero-Knowledge E2E Encryption & App Store Submission — intentionally deferred until post-dogfooding launch readiness)  
> **Purpose:** Complete, engineering-grade inventory of what Exocortex runs today across its Neuro-Symbolic Zero-Hallucination Core, Local-First SQLite/IndexedDB Storage Engine, Cross-Platform Native Shells & OS-AI Bridges, 3D 6-Lobe Neural Atlas, Neocortex Self-LoRA Studio, and verified 120-Day Simulation Benchmarks.

---

## 1. Executive Summary

Exocortex has crossed the chasm from a cloud-backed RAG prototype into a **local-first, zero-API-key, near-zero-hallucination Neuro-Symbolic personal brain** engineered to fit in **<45 MB** across **iPhone, iPad, Android, macOS, and Web/PWA**.

### What Changed from the Legacy Architecture
| Capability | Previous State (`49ca7da`) | Current State (Phases 1–3 Complete) |
| :--- | :--- | :--- |
| **Factual Recall & Date/Count Math** | Relied on 1.5B/3B LLM guessing over raw text chunks | **Deterministic Symbolic Solver** (`p50 = 0.40ms`, `p95 = 1.21ms`) with verbatim source receipts |
| **Hallucination Control** | Prompt-only instructions (could invent weights/dates) | **2-Layer Structural Defense**: Hard Abstention Gate (`10/10` honest on unrecorded queries) + Post-Generation Fact-Verification Shield (`10/10` sabotaged drafts caught & auto-repaired) |
| **API Key / LLM Dependency** | Needed external API key or 1–2 GB local MLX model | **0 API keys & 0 MB generative AI required** via Deterministic Evidence Composer + OS-native AI bridge (`Apple Foundation Models` / `Android Gemini Nano`) |
| **Memory Hygiene & Duplicates** | Duplicate retry saves polluted entries & counts | **Hippocampal Episode Consolidator** collapses exact/±2d retry duplicates without touching legitimate recurring daily logs, and merges multi-day trips into `CanonicalEpisode` chapters |
| **Associative Living Feel** | Passive until user manually opened `/ask` | **Real-Time Associative Resonance (`6.86ms`)** whispers resonant past memories & evolving life arcs as you type in Quick-Add and `⌘K` Omnibar + **Offline Local Notifications** (Habit Drift, Open Promises, Anniversaries) |
| **Storage Engine** | Supabase PostgreSQL required for all reads/writes | **True Zero-Account Local-First Offline Mode** (`src/lib/local-runtime/local-brain-client.ts`) runs `/`, `/ask`, `/today`, `/timeline`, `/browse`, Quick-Add, and `⌘K` Omnibar directly off on-device **IndexedDB** with **0 `/api/*` calls** (verified `9/9` in Playwright Airplane Mode!), alongside on-device **Node 24 SQLite + FTS5 + Float32 vectors (`504 KB` / 4 mo)** and optional Supabase delta sync (`sync_outbox`) |
| **Cross-Platform Packaging** | Web-only Next.js app | **Real compiled 3.3 MB Rust Tauri v2 macOS release binary** (`src-tauri/target/release/exocortex-desktop`) + **live on-device Apple FoundationModels Swift 6.4.2 binary (`58 KB`, `osAiAvailable: true` on macOS 27.2.1)** + Swift-parsed iOS Capacitor plugin + Android Kotlin AICore plugin (`~10–35 MB` total budget) |

---

## 2. Live Personal Graph & Storage Inventory

### 2.1 Live Supabase Personal Graph (Production Dogfooding Dataset)
| Store / Table | Live Count | Engineering Notes |
| :--- | :---: | :--- |
| **`entries`** | `96` (`~115,600` chars) | `28` direct life entries + `26` Anthropic Claude memory dossiers (`memories-000.zip`) + `42` high-salience Claude chats (`conversations-000.zip`). Legacy retry duplicates are non-destructively surfaced via `GET /api/consolidate` and opt-in mergeable via `/settings`. |
| **`entities`** | `169` | `8` Domain Hubs, `17` Categories, `Me`, and `143` leaf memory nodes mapped deterministically onto 6 anatomical brain lobes. |
| **`edges`** | `281` | Co-occurrence, domain hierarchy, episodic membership, and cross-lobe sleep consolidation bridges. |
| **`facts`** | `239` | Grounded entity attributes stored on migrations `001–003` base schema (`user_id`, `entity_id`, `key`, `value`, `entry_id`, `valid_from`). |
| **Local SQLite Vault (`.exocortex/`)** | Sync-on-demand via `/api/local-vault` | Native Node 24 `node:sqlite` (`WAL` + `FTS5` + 384-dim `Float32Array` BLOB embeddings + `sync_outbox`). Gitignored & private. |
| **Local MLX Snapshots (`.neocortex/`)** | `3` (`v1`, `v2`, `v3`) | Optional Apple Silicon desktop power-user plugin (`v3`: `Qwen2.5-3B-Instruct-4bit`, `19.05 MB` adapter, awake on `127.0.0.1:8787`). Gitignored & local-only. |

---

## 3. Complete Subsystem & Module Architecture

### 3.1 Phase 1 — Zero-Hallucination Neuro-Symbolic Core (`src/lib/neuro-symbolic/`)
| Module | Responsibility | Key Algorithms & Data Structures |
| :--- | :--- | :--- |
| [`types.ts`](src/lib/neuro-symbolic/types.ts) | Canonical type contracts | `AtomicClaim`, `LifeArc`, `DuplicateGroup`, `CanonicalEpisode`, `EpisodeChapter`, `ConsolidationReport`, `EvidenceReceipt`, `EvidenceBundle`, `SymbolicAnswer`, `VerificationReport`, `ResonanceMatch` |
| [`claims.ts`](src/lib/neuro-symbolic/claims.ts) | Deterministic verbatim claim extractor & bitemporal chain builder | Extracts biometrics (`weight`, `goal_weight`, `height`, `sleep_hours`), positive fitness sessions (`workout_logged`, `run_logged` with negative `skipped/missed` guard), career & finance (`employer`, `role`, `salary`, `savings`), travel date spans, multi-sentence beliefs (`belief:sleep_routine`, etc.), proper-noun person interactions, promises (`open_promise`), and structured DB facts. Automatically links `supersededById` / `supersedesId` and computes `LifeArc` deltas & belief reversal flags. |
| [`consolidator.ts`](src/lib/neuro-symbolic/consolidator.ts) | Hippocampal deduplicator & multi-day episode merger | Collapses exact/near-duplicate retry saves within `±2 days` (Jaccard `>= 0.78`) or long verbatim same-month-day year-typo duplicates (`>= 160` chars), preserving recurring daily routine logs weeks apart. Groups multi-day trip entries into `CanonicalEpisode` with inclusive `dayCount`, `startDate`, `endDate`, `companions`, `meals`, `stayedAt`, `locations`, `reason`, and day-by-day `chapters`. |
| [`symbolic-solver.ts`](src/lib/neuro-symbolic/symbolic-solver.ts) | 12-intent solver, Hard Abstention Gate & 0-MB Evidence Composer | Classifies queries across `duration_count`, `frequency_count`, `latest_stat`, `timeline_evolution`, `belief_reversal`, `episode_day_detail`, `companions_or_people`, `reason_why`, `open_loops`, `out_of_scope_coding`, `identity_overview`, and `general_recall`. Enforces whole-word matching, mid-sentence proper-noun anchor enforcement, past-tense promise fulfillment exclusion, and a `0.45` hard abstention floor. |
| [`fact-verifier.ts`](src/lib/neuro-symbolic/fact-verifier.ts) | Stage 4 Post-Generation Fact-Verification Shield | Audits any neural output (MLX, OS-AI, or cloud LLM) before display: blocks JSON / `[Source: ...]` leaks, verifies every unit-bearing quantity (`kg`, `days`, `km`, `₹`, `$`, `LPA`, `%`, `cm`, `hours`), verifies ISO/slash/named calendar dates (`YYYY-MM-DD`, `DD/MM/YYYY`, `Month Day`), and verifies exact symbolic durations. Auto-repairs any violation to the verified symbolic fallback. |
| [`resonance.ts`](src/lib/neuro-symbolic/resonance.ts) | Sub-10ms offline Associative Resonance engine | Combines lexical overlap, 9 curated semantic life families (sleep/burnout, fitness, career, finance, travel, family, affect, habits, media), Amygdala emotional tone matching, and active `LifeArc` matching to return live echoes as the user types. |

### 3.2 Phase 2 — Local-First Storage, Client Runtime & Sync Core (`src/lib/storage/`, `src/lib/local-runtime/`)
| Module | Responsibility | Technical Implementation |
| :--- | :--- | :--- |
| [`local-brain-client.ts`](src/lib/local-runtime/local-brain-client.ts) | **True Zero-Server Offline Runtime** | Powers `/`, `/ask`, `/today`, `/timeline`, `/browse`, Quick-Add, `⌘K` Omnibar, and `/settings` 100% locally off Browser `IndexedDB` with zero Supabase login, zero `/api/*` calls, deterministic entity/edge/claim extraction, live offline Resonance, 1-click Cloud→Device hydration, delta push (`ingest_deltas`), and live Web/Native offline notification dispatch. |
| [`memory-store.ts`](src/lib/storage/memory-store.ts) | Platform-agnostic storage contract | Unified `MemoryStore` interface decoupling all cognitive & neuro-symbolic logic from Supabase (`upsertEntry/Entity/Edge/Fact`, `saveEmbedding`, `searchByVector`, `searchEntriesFullText`, `enqueueSyncDelta`, `listPendingDeltas`, `markDeltasSynced`, `exportPortableSnapshot`, `importPortableSnapshot`, `getStats`). |
| [`sqlite-store.ts`](src/lib/storage/sqlite-store.ts) | On-device SQLite + FTS5 + Float32 Vector Store | Uses Node 24's built-in `node:sqlite` (`process.getBuiltinModule('node:sqlite')` — zero native C++ addon builds, 100% Webpack-safe). Runs `WAL` mode, Porter-stemmed `FTS5` virtual table (`entries_fts`), compact `Float32Array` BLOB cosine search, and `sync_outbox` delta queue. |
| [`browser-local-store.ts`](src/lib/storage/browser-local-store.ts) | Browser / PWA / WebView IndexedDB Store | Full offline `IndexedDB` (`exocortex_local_brain_v1`) implementation of `MemoryStore` for zero-server browser & PWA persistence. |
| [`local-embeddings.ts`](src/lib/storage/local-embeddings.ts) | Dual-mode 384-dim on-device semantic embeddings | Zero-MB `<1ms` deterministic feature-hashing + char-trigram + semantic-family L2-normalized 384-dim embedder (`computeCompactLocalEmbedding`), plus optional ~22 MB int8 quantized MiniLM ONNX loader (`computeAdaptiveLocalEmbedding`). |
| [`sync-engine.ts`](src/lib/storage/sync-engine.ts) | Optional Cloud Sync Engine (`Local ↔ Supabase`) | Replays queued local `sync_outbox` upserts/deletes to Supabase (`pushLocalDeltasToSupabase`) and pulls/indexes full Supabase snapshots into local SQLite (`pullSupabaseSnapshotToLocal`). |

### 3.3 Phase 3 — Cross-Platform Native Shells, OS-AI Bridge & Offline Notifications
| Module / Artifact | Target Platform | What It Provides |
| :--- | :--- | :--- |
| [`src/lib/native/os-ai-bridge.ts`](src/lib/native/os-ai-bridge.ts) | Shared TypeScript runtime | Detects runtime (`ios`, `ipados`, `android`, `macos_tauri`, `web_pwa`, `node_server`), selects best zero-API-key backend (`AppleFoundationModels`, `AndroidGeminiNano`, `LocalMLX`, or `DeterministicComposer`), builds evidence-locked prompts, and wraps **every** OS-AI response in Stage 4 `verifyResponseAgainstEvidence`. |
| [`src/lib/native/local-notifications.ts`](src/lib/native/local-notifications.ts) | Shared offline scheduler | Pure on-device scheduler generating **On This Day Anniversaries**, **Unresolved Open Promise Reminders**, **Silent Habit Drift Nudges** (driven by verified positive claims so `"skipped gym"` never falsely resets drift), and **Trajectory Milestones** with deep links and numeric IDs. |
| [`capacitor.config.ts`](capacitor.config.ts) | iOS, iPadOS & Android | Capacitor 7 app shell configuration (`ai.exocortex.brain`, `exocortex://` deep links, local notifications & native bridge settings). |
| [`native/ios/ExocortexNativeBridge.swift`](native/ios/ExocortexNativeBridge.swift) | iOS 26+ / iPadOS 26+ | Swift Capacitor plugin wrapping Apple `#if canImport(FoundationModels)` `LanguageModelSession`, `UNUserNotificationCenter`, and Application Support SQLite path. |
| [`native/android/ExocortexNativeBridge.kt`](native/android/ExocortexNativeBridge.kt) | Android 14+ (SDK 34+) | Kotlin Capacitor plugin wrapping Google AICore / ML Kit GenAI Gemini Nano reflection adapter, `NotificationManagerCompat`, and app-private SQLite path. |
| [`native/macos/ExocortexAppleIntelligenceProbe.swift`](native/macos/ExocortexAppleIntelligenceProbe.swift) | macOS 26+ / 27+ Apple Silicon | **Compiled (`58 KB`) & executed live with Xcode 27.2 Swift 6.4.2** — confirmed `foundationModelsLinked: true`, `osAiAvailable: true`, and executed live on-device `LanguageModelSession` phrasing (`0 MB` bundled LLM, zero API keys). |
| [`src-tauri/`](src-tauri/tauri.conf.json) | macOS Desktop (`.dmg`) | **Compiled Rust 1.98 Tauri v2 release binary (`3.3 MB` on disk)** with global `⌥Space` quick-capture hotkey (`exocortex://quick-capture`), tray support, and native notifications. |
| [`NATIVE_BUILD.md`](NATIVE_BUILD.md) | Developer & Release Guide | Exact Xcode, Android Studio, and Tauri build commands plus audited `<45 MB` binary footprint table. |

### 3.4 Wired Web App Surfaces & APIs
| Surface / Endpoint | Role |
| :--- | :--- |
| `POST /api/ask` + [`AskChat.tsx`](src/components/ask/AskChat.tsx) | Runs Stages 1–2 Symbolic Solver & Hard Abstention Gate before any LLM, wraps all neural SSE/JSON streams in Stage 4 Fact-Verification Shield, and renders clickable verification badges (`✓ Exact Symbolic Recall`, `✓ Fact-Verified`, `🛡 Shield Repaired`, `○ Honest Abstention`) with an expandable **Verbatim Source Receipts** drawer. |
| `POST /api/resonate` + [`AddMemorySheet.tsx`](src/components/add/AddMemorySheet.tsx) + [`BrainOmnibar.tsx`](src/components/explore/BrainOmnibar.tsx) | Debounced real-time **Resonant Past Memories** whisper strip surfacing linked past chapters & evolving life arcs as the user types. |
| `GET/POST /api/consolidate` + [`src/app/today/page.tsx`](src/app/today/page.tsx) | Dry-run duplicate/episode/arc audit displayed inside `/today` Sleep Consolidation card + opt-in non-destructive duplicate consolidation with foreign-key repointing. |
| `GET/POST /api/local-vault` + [`src/app/settings/page.tsx`](src/app/settings/page.tsx) | **Local-First SQLite Vault & Episode Hygiene** card in `/settings`: live SQLite on-disk stats, 1-click Sync Cloud → Local SQLite, Export Portable Snapshot, Audit & Merge Duplicates, plus live **OS-AI & Platform Diagnostics** readout. |
| Existing Surfaces (100% Preserved) | 3D 6-Lobe Neural Atlas (`/`), Today Working Memory (`/today`), Neocortex Self-LoRA Studio (`/neocortex`), ChatGPT/Claude Bootstrap (`/bootstrap`), Timeline (`/timeline`), Browse (`/browse`), Quiz (`/quiz`), Bulk Import (`/import`), Backfill (`/backfill`), and 7-tool MCP Server (`npm run mcp`). |

---

## 4. Verified 120-Day (4-Month) Daily Life Simulation Benchmarks

Validated via [`scripts/test-4month-life-simulation.ts`](scripts/test-4month-life-simulation.ts) simulating **119 unique consecutive calendar days (`2026-09-01 → 2026-12-28`) + 3 retry duplicate saves (`122` raw entries)** in an isolated local SQLite DB (zero contact with production Supabase):

| Benchmark Metric | Measured Result | Target Budget |
| :--- | :---: | :---: |
| **Total Assertions Passed (10 Suites)** | **`30 / 30` (100%)** | `100%` |
| **Ingest + 384-dim Local Embeddings (122 entries)** | **`52–107 ms`** | `< 1,000 ms` |
| **SQLite On-Disk Footprint (4 full months + FTS5 + 384-dim vectors)** | **`504.0 KB` (`0.49 MB`)** | `< 2 MB` (~`6 MB` for 4 years!) |
| **Duplicate Consolidation Accuracy** | **`3 / 3` dupes collapsed (`0` false positives across 119 daily logs)** | `100%` precision & recall |
| **Multi-Day Trip Math & Details** | Gokarna `4 days` (Oct 10–13), Munnar `3 days` (Nov 21–23), Day 2 breakfast, companions, reasons: **`100%` exact** | `100%` |
| **Exact Frequency & Distance Math** | Oct workouts `11`, 4-month workouts `40`, runs `8` (`45 km`), Aarav meetings `6`: **`100%` exact** | `100%` |
| **Bitemporal Evolution & Belief Reversal** | Weight `68.5 → 64.0 kg (-4.5 kg)`, Salary `₹18L → ₹22L (+4 LPA)`, Role promotion, 5 AM → 7:30 AM reversal: **`100%` exact** | `100%` |
| **Prospective Memory Open Loops** | Excluded `2/2` fulfilled promises (morphological past-tense match); caught `2/2` open December promises | `100%` |
| **Hard Abstention Gate (10 Unrecorded Adversarial Queries)** | **`10 / 10` abstained (`0%` hallucination)** | `0%` hallucination |
| **Post-Generation Fact-Verification Shield (10 Sabotaged LLM Drafts)** | **`10 / 10` caught & auto-repaired (`100%`)** | `100%` catch rate |
| **OS-AI Native Bridge (Mocked Apple Foundation Models)** | Faithful phrasing passed; hallucinated `79 kg` draft intercepted & repaired by Shield | `100%` guarded |
| **Symbolic Query Latency (`p50` / `p95`)** | **`0.40 ms` / `1.21 ms`** | `< 30 ms` |
| **Real-Time Associative Resonance Latency** | **`6.86 ms`** | `< 25 ms` |
| **Offline Notification Engine** | Triggered exact `14-day` November gym slump drift alert (`lastDate: 2026-11-08`), open promise alerts, monthly echoes & milestones | `100%` offline |
| **Portable Vault Export/Import & Sync Outbox** | `122/122` entries + entities/edges/facts round-tripped losslessly into `:memory:` SQLite | `100%` lossless |

---

## 5. Shipped Launch-Readiness Pillars (Zero-Friction Capture · Zero-Knowledge Crypto · 60s Onboarding)

- **Zero-Friction Daily Capture (`src/components/add/InstantVoiceMic.tsx`, `src/lib/importers/passive-importers.ts`):**
  - 1-tap zero-API-key Web Speech dictation right inside Quick-Add and 60s Onboarding.
  - Pure on-device passive life importers: **Apple Health `export.xml`** (body mass checkpoints, workouts, notable sleep), **Calendar `.ics`** (multi-day trips & milestones with standup noise filtering), and **Photo EXIF** (zero-dependency JPEG byte header capture-date reader).
  - Share Sheet & macOS `⌥Space` quick-capture deep-link handler (`/?capture=...` + Tauri `exocortex://quick-capture`).
- **Zero-Knowledge Client-Side Vault Encryption & Live Apple AI (`src/lib/crypto/vault-crypto.ts`, `src/app/api/native/apple-ai/route.ts`):**
  - WebCrypto **PBKDF2-SHA256 (310,000 rounds) + AES-256-GCM** single-file portable `.exocortex` Soul Archive export/restore + sync envelope encryption + 256-bit recovery key generator (`10/10` crypto, tamper-rejection, importer & LWW conflict-resolution tests passing via `scripts/test-launch-readiness.ts`).
  - Live macOS Apple FoundationModels endpoint (`GET/POST /api/native/apple-ai`) automatically wired into `/api/ask` fallback (guarded by Stage 4 Fact-Verification Shield).
- **First-60-Seconds Magic Onboarding (`src/components/onboarding/MagicOnboardingModal.tsx`):**
  - 3-step guided setup (`/?onboarding=1` & `/settings`): Privacy Mode → 30s Spoken/Passive/ChatGPT Seed with live zero-hallucination claim preview → Optional AES-256-GCM Recovery Key & `.exocortex` Soul Archive.

### Remaining Scope (App Store Submission — Post-Dogfooding)
- Xcode & Google Play Store release signing, TestFlight / Play Internal Track beta packaging, privacy nutrition labels, and public marketing/distribution.
