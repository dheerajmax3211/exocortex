# Exocortex — Startup Thesis & Claude 6-Month Free Ultra Program Application

> **One-Line Pitch:**
> **Exocortex** is a biologically grounded **Dual-Brain Personal Mind** — combining a 6-lobe **Digital Hippocampus** (3D lifelong memory graph) with a **Local Self-LoRA Neocortex** (private `.safetensors` neural weights trained on your own device during Deep Sleep), bootstrapped in 60 seconds from ChatGPT/Claude archives and plugged into Claude & Cursor via MCP.

---

## 1. The Startup Vision (Why This Is a Venture-Scale Category)

Every human faces two converging crises over the next 20 years:

1. **Human Cognitive Fragility & Aging**: Our biological hippocampus was never built to retain 80 years of people, places, promises, medical context, creative ideas, and life lessons. As we age — or simply juggle modern life — our memories blur, our stories fade, and the people we love lose access to who we were and what we learned.
2. **AI Session Amnesia**: Today's frontier AI models are brilliant generalists with zero longitudinal identity. Every new chat starts from scratch. Context windows are temporary RAM, not a living memory architecture.

**Exocortex solves both with one unified system: the Lifelong Cognitive Continuity Layer.**

Instead of building yet another note-taking app or flat RAG vector database, Exocortex models **how the human brain actually organizes, consolidates, and recalls a life**:

- **Salience Promotion Gate**: Separates ephemeral episodic details (what you ate once) from enduring semantic anchors (people, cities, careers, core beliefs) so a 40-year life graph stays crisp instead of collapsing into clutter.
- **Ebbinghaus Recency + Hebbian Synaptic Weighting**: Active chapters glow bright while older memories gently settle into long-term storage without ever vanishing — *"I can get old and forget, but this will not."*
- **Spreading Activation & Chronesthesia ("Relive This Era")**: Pulling one memory automatically lights up 2-hop related people, places, and eras across a 6-lobe 3D Neural Atlas.
- **Prospective Memory ("Open Loops") & Sleep Consolidation**: Tracks promises you made to yourself across journals and runs periodic consolidation passes to merge duplicates and extract long-term themes.
- **Bitemporal Identity & Cognitive Tensions**: Tracks not just *what* you believed, but *when* you believed it — watching who you were, who you became, and who you are becoming.
- **Universal Identity Portability (MCP Server)**: Ships with a native Model Context Protocol (`exocortex-mcp`) server so your living memory plugs directly into **Claude Desktop, Claude Code, Cursor**, and any future AI agent with full user sovereignty.

---

## 2. Why Now & Why Claude Ultra (6-Month Program Fit)

### Why This Requires Claude's Frontier Reasoning
Simple keyword search or cheap small models cannot build a trustworthy lifelong mind. Exocortex uses a **hybrid architecture**: deterministic neuroscience mechanics (salience gating, Ebbinghaus decay, Hebbian weights, spreading activation, open-loop capture) run with zero latency and zero API dependency, while **Claude** powers the highest-leverage cognitive layers:

1. **Episodic-to-Semantic Sleep Consolidation**: Overnight reasoning over weeks of journals, voice notes, calendar events, and web clips to distill recurring patterns, resolve entity ambiguity, and synthesize high-trust life heuristics.
2. **Active Reconsolidation & Belief Drift**: Comparing what a user wrote 3 years ago with what they feel today — surfacing subtle identity growth and cognitive tensions with empathy and nuance.
3. **First-Person "Virtual Twin" Sparring**: Grounded GraphRAG dialogue that speaks with grounded citations from the user's actual life graph rather than generic AI advice.
4. **High-Precision Multimodal Ingestion**: Turning messy voice memos, family photos, Obsidian vaults, and `.ics` calendars into clean, bitemporal entity-relation graphs.

### How the 6-Month Claude Ultra Allocation Accelerates Execution
- **Months 1–2 (Core Memory Intelligence & Benchmarks)**: Use Claude Opus/Sonnet extensively to build an automated longitudinal memory benchmark (100+ synthetic multi-year life diaries), tune bitemporal fact superseding, and refine Sleep Consolidation prompts to >95% precision.
- **Months 3–4 (Frictionless Passive Capture & Mobile Experience)**: Build zero-friction capture flows (iOS/Android shortcut, WhatsApp/Telegram voice-to-memory bot, Gmail/Calendar sync, Claude MCP one-click installer) so users never have to "organize notes" again.
- **Months 5–6 (Public Beta, Open-Source Growth & Longevity/Care Pilot)**: Launch open-source self-hostable core on GitHub + hosted cloud Exocortex (`exocortex.ai`) with end-to-end encrypted memory vaults, targeting 10,000+ early adopters across founders, engineers, and families preserving aging relatives' stories.

---

## 3. Market Size & Business Model

Exocortex starts as a beloved **prosumer developer/founder product** (open-core GitHub viral loop + Claude MCP integration) and expands into **three massive multi-billion-dollar markets**:

| Tier | Audience | Price | Value Proposition |
| :--- | :--- | :--- | :--- |
| **Open Source / Free** | Developers, students, tinkerers | \$0 (Self-hosted or Free Cloud) | Full 3D Neural Atlas, deterministic salience/recency engine, `/today` working memory, Obsidian/Calendar import, local MCP server. |
| **Exocortex Pro** | Founders, executives, writers, lifelong learners | \$15–\$25 / month | Hosted cloud sync across phone & desktop, automated nightly Claude Sleep Consolidation, passive integrations (email, calendar, voice memos, web clipper), unlimited GraphRAG Twin sparring. |
| **Family & Cognitive Longevity** | Families preserving elders' life stories, early memory-care companions | \$39–\$79 / month (family vault) | Guided voice biography interviews, verifiable photo-to-memory timelines, shared family constellation access, gentle daily memory echoes & prospective reminders. |
| **Exocortex Identity API / MCP Cloud** | AI apps & personal agents needing authorized user memory | Usage-based B2B2C | "Sign in with Exocortex" — user-owned, revocable, scoped memory layer that any AI agent can query via MCP/OAuth instead of locking memory inside walled gardens. |

---

## 4. Technical Moat (What Already Works Today)

Unlike slideware applications, **Exocortex is already built and running end-to-end**:

- **Live Dual-Brain Architecture**: Next.js 16 + React 19 + Supabase/Postgres (Row-Level Security, multi-tenant cloud-ready) + Three.js 3D WebGL Neural Atlas + Apple Silicon **MLX QLoRA Neocortex** (`scripts/neocortex/train.py` & `serve.py`).
- **Local Self-LoRA Neocortex (`/neocortex`)**: Compiles a 6-axis ChatML corpus from the Hippocampus and fine-tunes versioned portable **`adapters.safetensors`** weights (~10 MB) locally on Apple Silicon GPU with live loss curves, post-sleep autobiographical probes, Ollama `Modelfile` export, and direct streaming inference inside `/ask` with zero cloud calls.
- **60-Second Life Bootstrap (`/bootstrap`)**: Parses ChatGPT (`.zip` / `conversations.json`) and Claude (`conversations.json`) archives through a **Biological Salience Firewall** that filters out code/trivia noise, redacts API keys/JWTs/emails/phones, and reconstructs multi-year life eras onto exact historical dates.
- **Anatomical 6-Lobe 3D Brain (`src/lib/graph/neural-atlas.ts`)**: Frontal, Temporal, Parietal, Occipital, Limbic, and Cerebellum lobes with white-matter tracts, hover-deceleration orbit, 2-hop live spreading activation, Amygdala emotional lenses, and Inside 360° flight.
- **Biologically Grounded Memory Engine (`src/lib/cognitive-memory.ts`)**: Salience Promotion Gate, Ebbinghaus retention curves, Hebbian co-occurrence synaptic weights, Amygdala flashbulb permanence, Recall LTP + "Looking Back" perspective reconsolidation, Predictive Absence detection, 1-tap Sleep Consolidation Proposals, and a living **Cognitive Fingerprint**.
- **Miller's Law Cognitive Dashboard (`/today`)**: Calm 4-card daily surface uniting Open Loops, Chronesthesia Memory Echoes, Active Cognitive Tension & Quiet Shifts, and 1-tap Sleep Consolidation.
- **Omnimodal Capture & Portability**: `⌘K` Brain Omnibar, ChatGPT/Claude Life Bootstrap, Obsidian `.md` vaults, `.ics` calendars, Web Clipper (`/api/clip`), and Voice Capture.
- **Native MCP Server (`src/mcp/server.ts`)**: Exposes `search_memories`, `get_entity_profile`, `get_life_vectors`, `get_cognitive_fingerprint`, `get_neocortex_status`, `list_recent_memories`, and `add_memory` directly to Claude Desktop and Claude Code.
- **Zero-Lock-In Resilience**: Runs 100% locally via trained MLX `.safetensors` weights or keyless deterministic GraphRAG fallback, and upgrades seamlessly when Claude / OpenAI / DeepSeek / Ollama is connected.

---

## 5. Ready-to-Paste Application Answers (Claude 6-Month Ultra Program)

### Short Description (Under 50 Words)
> Exocortex is a biologically grounded Digital Hippocampus — a lifelong personal memory graph that captures your life across voice, notes, and calendars, consolidates memories like a human brain, and connects your evolving identity to Claude and other AI agents via a native MCP server.

### What Are You Building & Why Does It Matter? (Under 150 Words)
> Humans forget the details of their own lives as decades pass, while AI assistants wake up with total amnesia in every session. Exocortex bridges both gaps by building a lifelong, user-owned cognitive continuity layer modeled on human neuroscience.
>
> Instead of flat folders or noisy vector dumps, Exocortex uses a Salience Promotion Gate, Ebbinghaus retention curves, Hebbian synaptic weighting, 2-hop Spreading Activation, and Sleep Consolidation to organize a person's memories across an interactive 6-lobe 3D Neural Atlas and a calm 4-card daily working-memory view. It remembers who you were, tracks how your beliefs and relationships evolve, reminds you of open promises, and exposes your authorized memory directly to Claude via MCP. Our long-term mission is to build the personal cognitive companion that lives alongside you for decades — so even as you grow older, your story, wisdom, and identity stay vivid and alive.

### Current Prototype / Traction Proof
> Working full-stack open-source prototype (Next.js + Supabase + Three.js + MCP server) already running with 6-lobe 3D Neural Atlas visualization, Salience/Ebbinghaus/Hebbian memory engine, `/today` working-memory dashboard, First-Person Virtual Twin sparring (`/ask`), Obsidian & Calendar importers, Web Clipper, and native Claude MCP tools (`npm run mcp`). Ready for public GitHub launch and hosted cloud beta.

### How Will You Use Claude Ultra Over the Next 6 Months?
> 1. **High-velocity engineering with Claude Code**: Shipping end-to-end encrypted cloud sync, passive mobile voice/WhatsApp ingestion, and production evaluation harnesses.
> 2. **Cognitive R&D**: Designing and benchmarking multi-year episodic-to-semantic Sleep Consolidation, belief reconsolidation, and temporal contradiction detection.
> 3. **Ecosystem integration**: Making Exocortex the flagship open-source personal memory MCP server for Claude users worldwide.
