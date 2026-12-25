# Exocortex — System Architecture Guide

> **Core Thesis:** A human brain does not store a lifetime inside a flat folder or a single static neural network. It uses a **Dual-Brain Memory System**:
> 1. **The Hippocampus** — fast, structured episodic & relational memory (your **6-Lobe 3D Neural Atlas** in PostgreSQL + `pgvector`).
> 2. **The Neocortex** — slow, consolidated structural intelligence (your **versioned local `.safetensors` LoRA weights** trained on Apple Silicon GPU during Deep Sleep).

---

## 1. End-to-End Dual-Brain System Architecture

```mermaid
flowchart TB
    subgraph Sensory["1. Sensory Capture & Life Bootstrap"]
        Manual["Manual / Voice / ⌘K Omnibar"]
        Clip["Web Clipper / Obsidian .md / Calendar .ics"]
        ChatExport["ChatGPT .zip & Claude conversations.json"]
    end

    subgraph Gate["2. Biological Gating & Processing (Next.js APIs)"]
        Firewall["Biological Salience Firewall<br/>(Noise Filter + Secret Redaction)"]
        Cognitive["Cognitive Memory Engine<br/>(Salience Gate · Ebbinghaus · Hebbian · Amygdala · LTP)"]
        Fingerprint["Living Cognitive Fingerprint<br/>(Values · Energy · Principles · Voice Cadence)"]
    end

    subgraph Hippocampus["3. Hippocampus — Long-Term Structured Graph (Supabase)"]
        DB[("PostgreSQL + pgvector<br/>entries · entities · edges · facts · entry_entities")]
    end

    subgraph Neocortex["4. Neocortex — Evolving Local Neural Weights (Apple Silicon MLX)"]
        Compiler["6-Axis Dataset Compiler<br/>(train.jsonl + valid.jsonl + Modelfile)"]
        Trainer["MLX QLoRA Sleep Trainer<br/>(scripts/neocortex/train.py)"]
        Vault[("Versioned Weight Vault<br/>.neocortex/snapshots/vN/adapters.safetensors")]
        MLXServer["Local Metal GPU Inference Daemon<br/>(127.0.0.1:8787 · scripts/neocortex/serve.py)"]
    end

    subgraph Surfaces["5. Living Interfaces & External Agents"]
        Atlas["3D 6-Lobe Neural Atlas (/)"]
        Today["Miller's Law Dashboard (/today)"]
        Ask["Virtual Twin Chat (/ask)"]
        Studio["Neocortex Studio (/neocortex)"]
        MCP["Stdio JSON-RPC MCP Server<br/>(Claude Desktop · Cursor · IDEs)"]
    end

    Manual --> Cognitive
    Clip --> Cognitive
    ChatExport --> Firewall --> Cognitive
    Cognitive --> DB
    DB --> Fingerprint
    DB --> Atlas
    DB --> Today
    DB --> MCP

    DB --> Compiler --> Trainer --> Vault --> MLXServer
    Studio <--> Compiler
    Studio <--> Trainer
    Studio <--> MLXServer

    Ask <-->|"GraphRAG Subgraph + Fingerprint"| DB
    Ask <-->|"Live Local Token Stream (0 Cloud Calls)"| MLXServer
    MCP -.->|"get_neocortex_status"| Vault
```

---

## 2. How Memories Enter Without Turning Into Clutter (Salience Firewall)

When you drop a **ChatGPT export (`.zip` or `conversations.json`)** or **Claude `conversations.json`** into `/bootstrap` (`src/lib/chatgpt-import.ts` + `src/app/api/import/chatgpt/route.ts`), nothing touches your database until it passes a transparent, local multi-stage gate:

```mermaid
flowchart LR
    Upload["ChatGPT .zip / JSON<br/>or Claude JSON"] --> Unpack["In-Memory Unpack (JSZip)<br/>Walk DAG current_node → root"]
    Unpack --> Isolate["Extract ONLY User Turns<br/>(Discard verbose AI assistant walls)"]
    Isolate --> Score["Autobiographical Salience Score (0–100)"]

    Score -->|"Code fences / stack traces /<br/>SQL / trivia / throwaway"| Blocked["Noise Blocked (Auto-Unchecked)<br/>Inspectable in 'Noise Filtered' tab"]
    Score -->|"1st-person reflection · trips ·<br/>people · projects · flashbulb emotion"| Redact["Privacy Guard<br/>Redact API keys, JWTs, emails, phones"]

    Redact --> Review["Human Review & Threshold Slider<br/>Era Timeline + 6-Lobe Preview"]
    Review -->|"User Approves"| Commit["Idempotent Batch Commit<br/>(Preserves original create_time date)"]
    Commit --> Dedup["Entity Resolution + Domain Hubs +<br/>Amygdala Affect + Co-Occurrence Edges"]
    Dedup --> Graph[("Supabase Hippocampus<br/>+ Refresh Cognitive Fingerprint")]
```

**Why this works for real life (and why naive WhatsApp group dumps fail):**
- ChatGPT/Claude logs are **1-on-1 reflections of your own mind** — your ambitions, decisions, trips, books, health resets, and projects.
- Scoring **only user turns** guarantees the brain learns *you*, not generic assistant explanations.
- Every committed conversation writes an idempotent `bootstrap_external_id` fact so re-importing an updated export later automatically skips already-imported chats.

---

## 3. Hippocampus → Neocortex Sleep Consolidation (Local MLX Self-LoRA)

This is the core mechanism that moves Exocortex beyond "a RAG database with a generic prompt" into **locally evolving neural weights** (`src/lib/neocortex/dataset-compiler.ts`, `src/lib/server/neocortex-manager.ts`, `scripts/neocortex/`):

```mermaid
sequenceDiagram
    actor User
    participant Studio as Neocortex Studio (/neocortex)
    participant API as Next.js Manager (neocortex-manager.ts)
    participant DB as Supabase Hippocampus
    participant Train as MLX Trainer (train.py · Metal GPU)
    participant Serve as MLX Daemon (serve.py · 127.0.0.1:8787)

    User->>Studio: Click "Enter Deep Sleep & Train My Weights"
    Studio->>API: POST /api/neocortex/train (baseModel, iters, loraRank)
    API->>DB: Load Me, entities, edges, entries, facts, heuristics, fingerprint
    DB-->>API: Full personal Hippocampus snapshot
    API->>API: Compile balanced 6-axis ChatML corpus<br/>(train.jsonl 85% / valid.jsonl 15% + Ollama Modelfile)
    API->>Train: Spawn detached MLX QLoRA job (mask_prompt=true, grad_checkpoint)
    loop Every few training steps
        Train->>Studio: Atomic status.json updates (trainLoss, valLoss, tok/s, peak GPU GB)
    end
    Train->>Train: Save adapters.safetensors (~10 MB) + run 3 live autobiographical probes
    Train-->>Studio: Write manifest.json & mark job complete
    User->>Studio: Click "Wake & Use in /ask"
    Studio->>API: POST /api/neocortex/serve (action: start, snapshotId)
    API->>Serve: Load 4-bit base model + adapters.safetensors on Apple Silicon GPU
    API->>DB: Persist me.props.neocortex { enabled: true, activeSnapshotId }
    Serve-->>Studio: Health OK — LIVE IN /ASK
```

### The 6 Compiled Cognitive Training Axes

| Axis | Source in Hippocampus | What It Teaches the Local Weights |
| :--- | :--- | :--- |
| **1. Identity & Voice** | `CognitiveFingerprint`, `Me` facts, core values, energy givers/drainers | Who you are, what energizes vs. drains you, natural cadence |
| **2. Episodic Recall** | Dated journal `entries` + Amygdala emotional resonance | Real lived moments anchored to dates and emotional significance |
| **3. Relational Graph** | Top richness-ranked entities, facts, and connected nodes (converted to 1st-person prose) | People, places, projects, gear, and how they connect |
| **4. Reconsolidation & Wisdom** | "Looking Back" `props.perspectives` + accepted Sleep Proposals (`heuristics`) | Mature reflection — how your perspective evolved over time |
| **5. Tensions & Vectors** | Subconscious life vectors + active cognitive tensions + blind spots | How you reason through your real recurring dilemmas |
| **6. Epistemic Honesty** | Anti-hallucination calibration pairs | Saying *"I haven't recorded that yet"* instead of inventing facts |

> **Why retrain on the growing full corpus for each snapshot (`v1`, `v2`, `v3`)?**
> Fine-tuning a LoRA *only* on today's 5 entries causes **catastrophic forgetting** (overwriting last year's weights). Re-compiling the growing Hippocampal graph takes <1 second and trains a clean, versioned snapshot (`neocortex-v1`, `neocortex-v2`...) in ~70–120 seconds on Apple M1 Pro — while preserving every previous era's `.safetensors` file on disk forever.

---

## 4. Dual-Brain `/ask` Inference Router

When you send a message in `/ask` (`src/app/api/ask/route.ts`), Exocortex combines **fast factual grounding (Hippocampus)** with **your locally trained weights (Neocortex)** — and never breaks even if external APIs fail:

```mermaid
flowchart TD
    Q["User Question in /ask"] --> Fast{"Specialized Intent?<br/>(Alive Eval · Taste Predict · Hard-Exclusion Rec)"}
    Fast -->|"Yes"| FastOut["Grounded Fast-Path Response + 3D Citations"]
    Fast -->|"No"| Fetch["Parallel Sub-50ms Context Fetch<br/>1. Hybrid GraphRAG Subgraph<br/>2. Mind State Vectors & Tensions<br/>3. Cached Cognitive Fingerprint"]

    Fetch --> CheckNeo{"Neocortex Enabled &<br/>127.0.0.1:8787 Awake?"}
    CheckNeo -->|"Yes (Default on Apple Silicon)"| MLX["Stream Tokens from Local MLX Weights<br/>(adapters.safetensors · 0 Cloud Calls)"]
    CheckNeo -->|"No / Asleep"| Cloud{"Configured Cloud / Ollama LLM<br/>Reachable?"}

    Cloud -->|"Yes"| LLM["Stream via LLM Router (src/lib/llm.ts)<br/>Claude · OpenAI · DeepSeek · Ollama"]
    Cloud -->|"No / Offline / 401"| Fallback["Deterministic Local GraphRAG Synthesis<br/>(Zero API Key Required)"]

    MLX --> Cite["Resolve [[Entity]] & Date Citations → 6-Lobe 3D Fly-To Chips"]
    LLM --> Cite
    Fallback --> Cite
    Cite --> UI["Streamed SSE Reply + 'Local Neocortex Weights' Badge"]
```

---

## 5. Privacy Boundary & Directory Map

| Location | Contents | Synced / Git Status |
| :--- | :--- | :--- |
| **Supabase Postgres** | `entries`, `entities` (with `props` JSONB for affect, LTP recall counts, perspectives, heuristics, cognitive fingerprint, neocortex prefs), `edges`, `facts`, `entry_entities` | Encrypted user-scoped cloud/local DB (Row-Level Security) |
| **`.neocortex/` (local disk)** | Isolated Python MLX `venv/`, compiled `datasets/`, versioned `snapshots/<id>/adapters.safetensors`, live job telemetry | **100% local & gitignored** — your raw training data and neural weights never leave your machine |
| **`src/lib/cognitive-memory.ts`** | Pure deterministic neuroscience engine (Salience Gate, Ebbinghaus decay, Hebbian weights, Amygdala affect, Recall LTP, Spreading Activation, Sleep Proposals, Cognitive Fingerprint) | Open-source TypeScript |
| **`src/lib/neocortex/` & `scripts/neocortex/`** | 6-axis dataset compiler, Apple Silicon MLX trainer (`train.py`), local OpenAI-compatible GPU server (`serve.py`) | Open-source TypeScript + Python |
| **`src/lib/chatgpt-import.ts`** | Multi-format ChatGPT/Claude parser, Salience Firewall, secret redaction, clean entity/era extractor | Open-source TypeScript |
| **`src/mcp/server.ts`** | Stdio JSON-RPC 2.0 MCP server (`search_memories`, `get_entity_profile`, `get_life_vectors`, `get_cognitive_fingerprint`, `get_neocortex_status`, `list_recent_memories`, `add_memory`) | Open-source TypeScript |
