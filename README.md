<div align="center">

# 🧠 Exocortex

### *You will grow old. Your memories should never fade.*

**A biologically grounded, lifelong Digital Hippocampus — built to live alongside you as a living reminder of everything you have lived, everything you have been, and everything you are becoming.**

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js)](https://nextjs.org)
[![Three.js WebGL](https://img.shields.io/badge/3D_Neural_Atlas-Three.js-049EF4?style=flat-square&logo=three.dot.js)](https://threejs.org)
[![Supabase pgvector](https://img.shields.io/badge/Memory_Store-Supabase_+_pgvector-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com)
[![Claude MCP](https://img.shields.io/badge/MCP_Server-Claude_&_Cursor-c084fc?style=flat-square)](https://modelcontextprotocol.io)

<br />

<a href="https://github.com/dheerajmax3211/exocortex/raw/main/brag-output/brag.mp4">
  <img src="brag-output/brag-preview.gif" alt="Exocortex — 6-Lobe 3D Neural Atlas & Living Digital Hippocampus Demo" width="840" />
</a>

<br />

<sub>
  <strong>▶ Click the animated preview above</strong> to stream or download the full <strong>48-second 1080p 30fps HD walkthrough</strong> with live 3D WebGL brain footage &amp; audio (<a href="https://github.com/dheerajmax3211/exocortex/raw/main/brag-output/brag.mp4">Watch 1080p MP4</a> · <a href="brag-output/brag.mp4">repo file</a> · <a href="brag-output/brag.jpg">poster</a>)
</sub>

</div>

---

## 💭 Why I Built This

Most of our lives slip away quietly — not in dramatic moments, but in the ordinary ones we swear we'll never forget.

The late-night conversation with a friend that shifted your career. The exact feeling of sitting in a new city at 23, unsure if things would work out. The books that changed how you saw the world. The small promises you made to people you care about. The version of yourself you were five years ago, and how far you've grown since.

Years pass, and our biological memory blurs the edges. Eventually, we grow old and forget.

Meanwhile, the AI tools we talk to every day wake up with total amnesia. Every new chat starts from zero. And traditional note-taking apps turn into digital filing cabinets — thousands of dead markdown folders you write once and never open again.

**I didn't want another note app. I wanted a brain.**

I built **Exocortex** from a simple, deeply personal wish:

> *I can get old and forget — but this should not. I want a second brain that lives with me over decades, remembers the people, places, chapters, and lessons that shaped me, matures as I mature, and reflects back everything I have lived, been, become, and am becoming.*

So instead of building a flat list of documents or a noisy vector dump, I looked at how the **human brain actually works** — and started translating real cognitive neuroscience into working software.

---

## 📸 Inside Exocortex (Live UI)

| 6-Lobe 3D Neural Atlas (`/`) | Working Memory (`/today`) | Virtual Twin (`/ask`) |
| :---: | :---: | :---: |
| <a href="brag-output/brag.jpg"><img src="brag-output/brag.jpg" alt="6-Lobe 3D Neural Atlas" width="280" /></a> | <a href="brag-output/screen-today.jpg"><img src="brag-output/screen-today.jpg" alt="Today Miller's Law Working Memory" width="280" /></a> | <a href="brag-output/screen-ask.jpg"><img src="brag-output/screen-ask.jpg" alt="Virtual Twin GraphRAG with 3D Citations" width="280" /></a> |
| *37,700 cortical points, 300 connectome tracts, hover-deceleration orbit & Inside 360°* | *4 calm cards: Open Loops, Memory Echo + Spreading Activation, Focus & Sleep Consolidation* | *Grounded local GraphRAG recall & clickable `View in 3D` brain citations* |

---

## 🧬 How It Works Like a Real Brain

| Human Neuroscience | How Exocortex Implements It |
| :--- | :--- |
| **Anatomical Cortical Organization** | Your memories live inside a **37,700-point 6-Lobe 3D Neural Atlas** (`Frontal`, `Temporal`, `Parietal`, `Occipital`, `Limbic`, `Cerebellum`) threaded with 300 white-matter connectome tracts. |
| **Salience Promotion Gate** | One-off episodic trivia (a random snack or disposable detail) folds cleanly into facts on the parent event, while meaningful people, places, projects, and repeated ideas promote into permanent semantic nodes — keeping a multi-decade brain crisp instead of cluttered. |
| **Ebbinghaus Forgetting & Spaced Retention** | Active chapters and recurring people glow brighter in 3D space. Older untouched memories gently soften toward a persistent floor (`0.25`) — calming visual noise while ensuring **nothing you lived is ever truly lost**. |
| **Hebbian Synaptic Weighting** | *"Neurons that fire together wire together."* Entities that co-occur across your life entries form stronger, more prominent synaptic connections over time. |
| **Miller's Law Working Memory (`/today`)** | Human working memory holds ~4 chunks at once. Instead of overwhelming dashboards, `/today` surfaces at most **4 calm cards**: Open Loops (prospective memory), Memory Echo, Active Cognitive Focus, and Sleep Consolidation. |
| **Spreading Activation & Chronesthesia** | Resurfacing one past memory propagates 2-hop activation across your graph, lighting up related people, places, and eras — and lets you *"Relive This Era"* chronologically across time. |
| **Sleep Consolidation & Bitemporal Identity** | Periodic consolidation passes audit cortical balance, flag near-duplicate drift, and preserve bitemporal fact history so you can see not just *what* you believe today, but *who you were* when you believed something else. |

---

## ✨ What You Can Do With It Today

### 1. Explore Your 6-Lobe 3D Neural Atlas (`/`)
- **Orbit & Inside 360° Mode**: Gently orbit your living mind (hovering any node smoothly decelerates the brain to a soft stop so you can inspect it effortlessly), or dive **Inside 360°** with `WASD` / Arrow flight directly through your connectome.
- **4D Chronesthesia Scrubber & Relive Mode**: Scrub across years or press Play to watch your life graph grow from your earliest memories to today.
- **1-Click Demo Brain**: Starting fresh? Load a complete multi-year sample brain across all 6 lobes with zero API key required.

### 2. Start Your Day in Calm Working Memory (`/today`)
- **01 · Open Loops (Prospective Memory)**: Automatically extracts promises and intentions from your entries (*"I need to send Maya the book list"*) with 1-click **Done** resolution.
- **02 · Memory Echo**: Surfaces *"On This Day"* anniversaries and past chapters paired with clickable **Spreading Activation** chips that fly you straight to those nodes in 3D.
- **03 · Cognitive Focus**: Highlights your top active subconscious tension and life trajectory vectors.
- **04 · Sleep Consolidation**: 1-click **"Run Tidy-Up"** summarizes your brain's recent growth, dominant cortical lobe, and duplicate candidates.

### 3. Capture Anything Without Friction
- **`⌘K` Brain Omnibar**: Unified Ask, Save, Web Clip, and Search launcher from anywhere in the brain.
- **Drag-and-Drop Vault & Calendar Importers**: Drop Obsidian `.md` notes (preserving `[[wikilinks]]`, `#tags`, and YAML frontmatter) or `.ics` calendars straight onto the brain.
- **Web Clipper (`/api/clip`) & Voice Capture**: Save articles or speak a thought aloud and watch it wire itself into the right lobe.

### 4. Spar With Your First-Person Virtual Twin (`/ask` & `⌘J`)
- Grounded Hybrid GraphRAG chat that cites real entities (`[[Entity]]`) and dated `[YYYY-MM-DD]` memories from your own life.
- Clicking any cited entity flies the 3D camera straight to that memory inside your brain.
- **Keyless Resilience**: Works out-of-the-box with deterministic fallbacks even without an external API key, and upgrades seamlessly when you connect Claude, OpenAI, DeepSeek, or local Ollama in `/settings`.

### 5. Plug Your Living Memory Into Claude & Cursor (`npm run mcp`)
Exocortex ships with a native **Stdio JSON-RPC 2.0 MCP Server** ([`src/mcp/server.ts`](src/mcp/server.ts)) so your identity isn't trapped inside one app — Claude Desktop, Claude Code, and Cursor can search your memories, inspect entity profiles, read your life vectors, and log new memories with your permission.

```json
{
  "mcpServers": {
    "exocortex": {
      "command": "npx",
      "args": [
        "tsx",
        "--env-file=/ABSOLUTE/PATH/TO/VirtualDheeraj/.env.local",
        "/ABSOLUTE/PATH/TO/VirtualDheeraj/src/mcp/server.ts"
      ]
    }
  }
}
```

| MCP Tool | What It Gives Your AI Assistant |
| :--- | :--- |
| `search_memories` | Search across active entities, bi-temporal facts, and journal entries |
| `get_entity_profile` | Full profile, fact history, and connected synapses for any person, place, or idea |
| `get_life_vectors` | Current subconscious life trajectories and active cognitive tensions |
| `list_recent_memories` | Most recent logged life entries |
| `add_memory` | Commit a new memory directly from your AI session back into your brain |

---

## 🏛️ Architecture

```text
+------------------------------------------------------------------------------------+
|                        CLIENT (Next.js 16 App Router + React 19)                   |
|                                                                                    |
|  3D Neural Atlas (/)             Calm Working Memory (/today)   Virtual Twin (/ask)|
|  ├── 37,700-pt 6-lobe brain      ├── 01 Open Loops (resolve)    ├── Streaming SSE  |
|  ├── Inertial hover brake        ├── 02 Memory Echo + 2-hop SA  ├── 3D citations   |
|  ├── Orbit + Inside 360° flight  ├── 03 Active Cognitive Focus  └── ⌘J Quick-Spar  |
|  └── ⌘K Omnibar · Relive Mode    └── 04 Sleep Consolidation                        |
+-----------------------------------------+------------------------------------------+
                                          | HTTPS / SSE / JSON
                                          v
+------------------------------------------------------------------------------------+
|                      COGNITIVE & INTELLIGENCE LAYER (Next.js APIs)                 |
|                                                                                    |
|  Cognitive Memory Engine (src/lib/cognitive-memory.ts)                             |
|  ├── Salience Promotion Gate (folds trivia, promotes people/places/events/repeats) |
|  ├── Ebbinghaus Recency Curve (soft 0.25 floor — gentle fade, never erased)        |
|  ├── Hebbian Co-Occurrence Synaptic Weighting                                      |
|  ├── 2-Hop Spreading Activation & Deterministic Open-Loop Extraction               |
|                                                                                    |
|  Ingestion (/api/ingest, /api/clip, /api/import/markdown, /api/import/ics)         |
|  LLM Router (src/lib/llm.ts) ──► Claude / OpenAI / DeepSeek / Ollama / Keyless     |
+-------------------+----------------------------------------------+-----------------+
                    |                                              ^
                    v                                              | Stdio JSON-RPC
+------------------------------------------+     +-----------------+-----------------+
|   SUPABASE POSTGRESQL + PGVECTOR         |     |   EXOCORTEX MCP SERVER            |
|   ├── entries & entry_entities           |◄────┤   npm run mcp (src/mcp/server.ts) |
|   ├── entities (6-lobe hierarchy + Me)   |     |   Claude Desktop · Cursor · IDEs  |
|   ├── edges, facts (bi-temporal), layout |     +-----------------------------------+
|   └── Row-Level Security (cloud-ready)   |
+------------------------------------------+
```

---

## 🚀 Run It Yourself (Local or Cloud-Hosted)

Exocortex is built on **Next.js + Supabase + Vercel** so you can run it locally in minutes **and** host your own private instance in the cloud to capture memories from your phone anywhere in the world.

### 1. Clone & Install
```bash
git clone https://github.com/dheerajmax3211/exocortex.git
cd exocortex
npm install
```

### 2. Set Up Supabase
1. Create a free project at [supabase.com](https://supabase.com).
2. Run the SQL migrations in [`supabase/migrations/`](supabase/migrations) inside the Supabase SQL Editor (start with `001_init.sql` through `003_advanced_memory_graph.sql`, and optionally up through `027_ml_inspection_tables.sql` for full vector/RPC features — the app gracefully adapts to whichever migrations are applied).
3. Copy your Project URL, `anon` key, and `service_role` key into `.env.local`:

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Optional — configure in .env.local or directly inside /settings
LLM_PROVIDER=openai
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=your-api-key
LLM_MODEL=gpt-4o-mini
```

*(Want 100% local AI? Point `LLM_PROVIDER=ollama` at `http://localhost:11434`. Have no key yet? Leave it blank — Exocortex still runs cleanly using its deterministic cognitive engine and GraphRAG fallback.)*

### 3. Launch
```bash
npm run dev
# Or on port 3001:
npx next dev -p 3001 --webpack
```
Open `http://localhost:3000` (or `:3001`), sign in, and click **Load Demo Brain** — or drop your first memory into **`⌘K`** and watch your neural atlas come alive.

### 4. Verify & Test
```bash
npx tsc --noEmit                         # Type-check
npx tsx scripts/test-cognitive-memory.ts # Cognitive salience, Ebbinghaus, spreading activation & open loops
npx tsx scripts/test-neural-atlas.ts     # 6-lobe 3D brain geometry & shell containment
npm run lint                             # ESLint
npm run build                            # Production Next.js build
```

---

## 🌱 The Bigger Vision

Today, Exocortex is a working, open-source personal Digital Hippocampus. Tomorrow, the goal is much larger: **the universal, user-owned Lifelong Cognitive Continuity Layer** — helping individuals preserve decades of memory, helping families keep aging elders' stories alive, and giving every AI agent an authorized, portable memory of who you actually are.

Read the full thesis and roadmap in [`STARTUP_PITCH.md`](STARTUP_PITCH.md).

---

<div align="center">
  <sub>Built with care by <a href="https://github.com/dheerajmax3211">Dheeraj Srinivasa</a> — so the story of a life never has to fade.</sub>
</div>
