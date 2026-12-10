# 🧠 VirtualDheeraj (Virtual Brain / Exocortex)

**VirtualDheeraj** is a personal memory knowledge graph and autonomous cognitive twin built with Next.js, Three.js WebGL, Supabase (`pgvector`), and local ONNX machine learning. Log free-form thoughts, notes, or Obsidian vaults—an extraction pipeline structures entities, relationships, and bi-temporal facts into a hierarchical memory graph rendered inside an **anatomical 3D brain** you can orbit, fly inside, scrub across time, query with streaming GraphRAG citations, and inspect via an MCP server.

---

## 🏛️ System Architecture

```text
+-----------------------------------------------------------------------------------+
|                        CLIENT (Next.js 16 App Router + React 19)                  |
|                                                                                   |
|  Explore 3D Canvas (WebGL / react-force-graph-3d / Three.js)                      |
|   ├── Anatomical Neural Atlas: 37,700-pt cortex/cerebellum/brainstem + 300 tracts |
|   ├── 6-Lobe Containment & Physics (d3-force + clampNodeToBrainLobe)              |
|   ├── Orbit Mode & Inside 360° Mode (WASD / Arrow flight + HUD telemetry)         |
|   └── 4D Chronesthesia Scrubber · Neural Lens Bar · Cmd+K Search · Quick-Spar     |
|                                                                                   |
|  Pages: / (3D Brain) · /ask · /timeline · /browse · /import · /quiz · /settings   |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / SSE Streams / JSON
                                          v
+-----------------------------------------------------------------------------------+
|                     SERVER & INTELLIGENCE LAYER (Next.js API Routes)              |
|                                                                                   |
|  Ingestion & Import        Retrieval & Reasoning         Autonomous Living Mind   |
|  ├── /api/ingest           ├── /api/ask (SSE + citations)├── /api/mind-state      |
|  ├── /api/import           ├── /api/simulate (What-If)   ├── /api/insights        |
|  ├── /api/import/markdown  ├── /api/quiz (SM-2 recall)   ├── /api/dream           |
|  └── /api/demo/seed        └── /api/export (JSON / .zip) └── /api/briefing        |
|                                                                                   |
|  Local ONNX ML Pipeline (@xenova/transformers, zero external API cost)            |
|  ├── Embeddings: Xenova/all-MiniLM-L6-v2 (384-dim vectors)                        |
|  ├── NER:        Xenova/bert-base-NER                                             |
|  ├── Reranker:   Xenova/ms-marco-MiniLM-L-6-v2                                    |
|  └── Sentiment:  Xenova/distilbert-base-uncased-finetuned-sst-2-english           |
|                                                                                   |
|  LLM Router (src/lib/llm.ts) ──► Cloud (DeepSeek / CommandCode / OpenAI-compat)   |
|                              ──► Local (Ollama / LM Studio)                       |
|                              ──► Deterministic GraphRAG Fallbacks (keyless safe)  |
+-------------------+---------------------------------------------+-----------------+
                    |                                             ^
                    v                                             | Stdio JSON-RPC
+-----------------------------------------+     +-----------------+-----------------+
|   SUPABASE POSTGRESQL + PGVECTOR        |     |   EXOCORTEX MCP SERVER            |
|   ├── entries & entry_entities          |◄────┤   npm run mcp (src/mcp/server.ts) |
|   ├── entities (hierarchical + Me root) |     |   Claude Desktop / Cursor / IDE   |
|   ├── edges & cognitive clusters        |     +-----------------------------------+
|   ├── facts (bi-temporal valid/invalid) |
|   └── reviews, graph_layout, ml tables  |
+-----------------------------------------+
```

---

## ✨ Key Features

### 1. Anatomical 6-Lobe 3D Brain & Inside 360° Mode
- **37,700-point Procedural Neural Atlas** (`src/lib/graph/neural-atlas.ts`): Renders cerebral cortex, cerebellum, brainstem, and 300 white-matter connectome tracts.
- **6 Anatomical Brain Lobes**: Domain hubs and entities map deterministically into anatomical regions—**Frontal** (Career, Finance, Relocation, Philosophy), **Temporal** (Media & Literature), **Parietal** (Travel & Places), **Occipital** (Photography & Items), **Limbic** (Relationships, Dining & Food), and **Cerebellum** (Health & Fitness)—with per-tick D3 containment clamping so nodes stay inside the brain shell.
- **Structurally Distinct Neural Forms & Synapses**: Hubs, categories, people, places, media, food, and events render as distinct procedural 3D geometries with pulsing neural activity, volumetric lobe glows, floating 3D region labels, and interactive lobe focus pills.
- **Orbit & Inside 360° Navigation**: Toggle between external **Orbit** inspection and **Inside 360°** first-person flight (`WASD` / `Arrow` keys, yaw/pitch HUD readout) directly inside your connectome.

### 2. 1-Click Demo Brain Onboarding
- Clean or newly provisioned accounts see an onboarding banner (`OnboardingBanner`) with a **Load Demo Brain** action (`POST /api/demo/seed`).
- Seeds a complete multi-year personal knowledge graph across all 6 anatomical lobes (entities, relationships, dated journal entries, bi-temporal facts with superseded history, and pre-populated `mind_state`) with **zero external LLM key required**.

### 3. Streaming Ask & Quick-Spar with 3D Camera Fly-To Citations
- **SSE Streaming (`POST /api/ask`)**: Both the full-page **`/ask`** interface and the global **`Cmd+J` Quick-Spar** drawer stream grounded Hybrid GraphRAG responses in real time (with deterministic GraphRAG fallback if no LLM key is configured).
- **3D Fly-To Entity Citations**: Responses emit clickable entity citation chips (`[[Entity]]`) alongside dated `[YYYY-MM-DD]` source links. Clicking an entity chip in Quick-Spar—or navigating via `/?focus=<entity>` from `/ask`—smoothly flies the 3D camera directly to that node inside the brain.

### 4. Autonomous Living Mind
- **Subconscious Life Vectors & Cognitive Tensions** (`src/lib/subconscious-engine.ts`): Tracks core life vectors and surfaces active tensions across domains.
- **Prediction Errors**: Compares expected goals/habits against observed entries and facts to flag drift or contradictions.
- **Pattern Alerts**: Detects recurring cross-domain rhythms and structural cluster bridges.
- **Reconsolidation Diffs**: Pairs superseded bi-temporal `facts` (`invalidated_at IS NOT NULL`) with their active replacements so you can inspect how beliefs or states evolved over time—and click any referenced entity to fly straight to its 3D node.
- **Dream Consolidation (`/api/dream`)**: Periodic cross-year memory synthesis accessible from Settings.

### 5. 4D Chronesthesia Scrubber, Decision Simulator & Recall Quiz
- **4D Chronesthesia Scrubber**: Scrub across timestamps (`TemporalScrubber`) or hit play to watch your knowledge graph and synapses emerge chronologically with Web Audio soundscape feedback.
- **Decision & Multiverse Simulator (`/api/simulate`)**: Stress-test hypothetical *"What if?"* choices against your personal facts, finances, relationships, and active tensions.
- **SM-2 Recall Quiz (`/quiz`)**: Spaced-repetition memory recall over your recorded people, places, events, and facts.
- **Ingestion, Timeline & Exploration**: Dictation-enabled memory capture, **Timeline** (`/timeline`) with *"On This Day"* recall, **Browse** (`/browse`), **Backfill Mode** (`/backfill`), and **`Cmd+K` Search** to jump directly to any entity or anatomical brain lobe.

---

## 🔌 MCP Server (`npm run mcp`)

VirtualDheeraj ships a **Stdio JSON-RPC 2.0 MCP Server** (`src/mcp/server.ts`) so external AI assistants like **Claude Desktop**, **Cursor**, or **Antigravity** can query and append to your personal knowledge graph directly.

### Prerequisites
Ensure `.env.local` contains your Supabase credentials:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
# Optional: pin a specific Supabase Auth user UUID (defaults to first user in Auth)
EXOCORTEX_USER_ID=
```

Run locally to verify:
```bash
npm run mcp
```

### Exposed MCP Tools
| Tool | Description | Required Arguments |
| :--- | :--- | :--- |
| `search_memories` | Keyword search across active `entities`, `facts`, and `entries` | `query` (`limit` optional, max 25) |
| `get_entity_profile` | Full entity metadata, bi-temporal `facts` history, and incoming/outgoing `edges` | `name` |
| `get_life_vectors` | Current subconscious life vectors and active cognitive tensions from `Me.props.mind_state` | *(none)* |
| `list_recent_memories` | Most recent raw journal/memory `entries` ordered by creation time | *(none; `limit` optional, max 30)* |
| `add_memory` | Inserts a new committed raw memory entry (`source: 'mcp'`) into `entries` | `text` |

### Claude Desktop / Cursor Configuration
Add the server to your Claude Desktop (`claude_desktop_config.json`) or Cursor MCP config (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "virtual-brain": {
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
> Replace `/ABSOLUTE/PATH/TO/VirtualDheeraj` with the absolute path to your local clone.

---

## 📓 Obsidian `.md` Vault Import & Export

### Importing Obsidian / Markdown Notes (`/import`)
1. Open **`/import`** in the web app (also linked from **Settings → Bulk Import**) and switch to the **`Obsidian / .md Vault`** tab.
2. Select up to **50 `.md` files** per batch from your Obsidian vault.
3. Click **`Import N Notes & [[Wikilinks]]`** (`POST /api/import/markdown`):
   - Parses YAML frontmatter (`date: YYYY-MM-DD` and `tags: [...]`).
   - Extracts inline `#tags` and stores them as `facts` on the note entity.
   - Resolves `[[wikilinks]]` (including aliased `[[Target|Display]]`) into deduplicated entities and creates `links_to` graph synapses, while anchoring notes to your root `Me` node via `authored_note`.
   - Saves the note markdown as a committed entry (`source: 'obsidian'`).

*(Need to bulk-add plain lists instead? Use the **`Lists / CSV`** tab on `/import` to preview, deduplicate, and commit movies, shows, restaurants, books, or dishes.)*

### Exporting as a Linked Obsidian Vault (`/settings`)
1. Open **`/settings`** → **Data Management & Backup**.
2. Click **`Export as Obsidian Vault (.zip)`** (`GET /api/export?format=obsidian`).
3. Downloads `VirtualBrain-Obsidian-Vault.zip` containing:
   - **`00_Knowledge_Graph_Index.md`**: Categorized master index linking every entity via `[[wikilinks]]`.
   - **`<Entity>.md`**: One Markdown file per entity with YAML frontmatter (`id`, `type`, `aliases`, timestamps, `props`), summary, `## Discrete Facts`, and `## Connected Relations` linked via `[[wikilinks]]`.
4. You can also click **`Export All Data`** (`GET /api/export`) to download a complete JSON archive of all database tables.

---

## 🚀 Quickstart & Setup

### 1. Install Dependencies
```bash
git clone <your-repo-url>
cd VirtualDheeraj
npm install
```

### 2. Provision Supabase & Run Database Migrations
1. Create a free project on [supabase.com](https://supabase.com).
2. In **Project Settings → API**, copy your **Project URL**, **anon public key**, and **service_role key**.
3. Open **SQL Editor** in the Supabase dashboard and run every migration file in [`supabase/migrations/`](supabase/migrations) **in numeric order from `001_init.sql` through `027_ml_inspection_tables.sql`**:
   - Core schema, reviews & pgvector GraphRAG (`001_init.sql` – `003_advanced_memory_graph.sql`)
   - Living intelligence & SQL graph analytics (`004_living_intelligence_engine.sql` – `008_extraordinary_architecture.sql`)
   - Durable ingestion, secure RPCs, bi-temporal precision & atomic graph/entity writes (`009_durable_ingestion_and_temporal_facts.sql` – `026_durable_extraction_queue.sql`)
   - Local ONNX ML inspection tables (`027_ml_inspection_tables.sql`)
4. In **Authentication → URL Configuration**, set **Site URL** (e.g. `http://localhost:3000` or `http://localhost:3001`) and add `/auth/callback` to **Redirect URLs**. After your first sign-in, you can disable new signups in **Authentication → Settings** for single-user privacy.

### 3. Configure Environment Variables (`.env.local`)
Copy the template and fill in your values:
```bash
cp .env.example .env.local
```

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# LLM Provider: 'commandcode' | 'openai' | 'ollama' | 'local'
LLM_PROVIDER=commandcode
LLM_BASE_URL=https://api.commandcode.ai
LLM_API_KEY=your-api-key
LLM_MODEL=deepseek/deepseek-v4-flash

# Timezone
TZ=Asia/Kolkata
```

#### Local / Offline LLM Setup (`ollama` or `lmstudio`)
To run inference 100% locally with [Ollama](https://ollama.com):
```bash
ollama pull llama3.2
```
Then set in `.env.local`:
```env
LLM_PROVIDER=ollama
LLM_BASE_URL=http://localhost:11434
LLM_API_KEY=ollama
LLM_MODEL=llama3.2
```
*(For LM Studio, set `LLM_PROVIDER=lmstudio`, `LLM_BASE_URL=http://localhost:1234`, and `LLM_MODEL=local-model`. VirtualDheeraj also falls back gracefully to deterministic GraphRAG / statistical summaries if no external LLM is reachable.)*

### 4. Run the Development Server
```bash
npm run dev
# Or on a custom port (e.g. 3001):
npx next dev --webpack -p 3001
```
Open the app in your browser, sign in, and click **Load Demo Brain** if starting from a clean database.

---

## ✅ Verification & Test Commands

```bash
# TypeScript type-checking
npx tsc --noEmit

# Neural Atlas geometry, lobe mapping & brain-shell containment tests
npx tsx scripts/test-neural-atlas.ts

# ESLint check
npm run lint

# Production Next.js build
npm run build

# Twin / subconscious engine check
npm run test:engine
```

---

## 🌐 Deployment & Automated Backups (Vercel)

1. Push your repository to a **Private** GitHub repository and import it into [Vercel](https://vercel.com).
2. Add your `.env.local` variables to Vercel **Environment Variables** (plus optional `GITHUB_TOKEN` and `GITHUB_BACKUP_REPO` for automated backups).
3. [`vercel.json`](vercel.json) schedules two cron endpoints:
   - `/api/keepalive` (`30 18 * * *` UTC) — prevents Supabase free-tier pausing.
   - `/api/backup` (`30 20 * * 0` UTC) — commits weekly JSON database snapshots to `GITHUB_BACKUP_REPO`.
