<div align="center">

# 🧠 Exocortex

### *You will grow old. Your memories should never fade.*

**A biologically grounded, Dual-Brain Digital Hippocampus + Local Self-LoRA Neocortex — built to live alongside you across decades, train private `.safetensors` neural weights on your own Mac, and connect everything you have lived, been, and are becoming to Claude & Cursor via MCP.**

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js)](https://nextjs.org)
[![Three.js WebGL](https://img.shields.io/badge/3D_Neural_Atlas-Three.js-049EF4?style=flat-square&logo=three.dot.js)](https://threejs.org)
[![Apple Silicon MLX](https://img.shields.io/badge/Neocortex-Apple_MLX_Self--LoRA-10B981?style=flat-square&logo=apple)](https://github.com/ml-explore/mlx-lm)
[![Supabase pgvector](https://img.shields.io/badge/Hippocampus-Supabase_+_pgvector-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com)
[![Claude MCP](https://img.shields.io/badge/MCP_Server-Claude_&_Cursor-c084fc?style=flat-square)](https://modelcontextprotocol.io)

<br />

<a href="https://github.com/dheerajmax3211/exocortex/raw/main/brag-output/brag.mp4">
  <img src="brag-output/brag-preview.gif" alt="Exocortex — 6-Lobe 3D Neural Atlas, ChatGPT Life Bootstrap & Local MLX Neocortex Self-LoRA Demo" width="840" />
</a>

<br />

<sub>
  <strong>▶ Click the animated preview above</strong> to watch the full <strong>53-second 1080p 30fps HD walkthrough</strong> featuring live 3D WebGL brain footage, ChatGPT Salience Bootstrap, and real Apple Silicon MLX Self-LoRA training &amp; inference (<a href="https://github.com/dheerajmax3211/exocortex/raw/main/brag-output/brag.mp4">Watch 1080p MP4</a> · <a href="brag-output/brag.mp4">repo file</a> · <a href="brag-output/brag.jpg">poster</a>)
</sub>

</div>

---

## 💭 Why I Built This

Most of our lives slip away quietly — not in dramatic moments, but in the ordinary ones we swear we'll never forget.

The late-night conversation with a friend that shifted your career. The exact feeling of sitting in a new city at 23, unsure if things would work out. The books that changed how you saw the world. The small promises you made to people you care about. The version of yourself you were five years ago, and how far you've grown since.

Years pass, and our biological memory blurs the edges. Eventually, we grow old and forget.

Meanwhile, the AI tools we talk to every day wake up with total amnesia. Every new chat starts from zero. And traditional note-taking apps turn into digital filing cabinets — thousands of dead markdown folders you write once and never open again.

**I didn't want another note app. I wanted a real brain.**

I built **Exocortex** from a simple, deeply personal wish:

> *I can get old and forget — but this should not. I want a second brain that lives with me over decades, remembers the people, places, chapters, and lessons that shaped me, trains its own local neural weights as I grow, and reflects back everything I have lived, been, become, and am becoming.*

So instead of building a flat list of documents or just wrapping a cloud chatbot in RAG, I modeled **both halves of human memory**: a **Hippocampus** (your 6-lobe 3D structured life graph) paired with a **Neocortex** (portable local `.safetensors` LoRA weights forged right on your Mac during Deep Sleep).

---

## 📸 Inside Exocortex (Live UI)

| 6-Lobe 3D Neural Atlas (`/`) | Neocortex Local Self-LoRA (`/neocortex`) | ChatGPT Life Bootstrap (`/bootstrap`) | Virtual Twin on Local Weights (`/ask`) |
| :---: | :---: | :---: | :---: |
| <a href="brag-output/brag.jpg"><img src="brag-output/brag.jpg" alt="6-Lobe 3D Neural Atlas" width="210" /></a> | <a href="brag-output/screen-neocortex.jpg"><img src="brag-output/screen-neocortex.jpg" alt="Neocortex Local MLX Self-LoRA Studio" width="210" /></a> | <a href="brag-output/screen-bootstrap.jpg"><img src="brag-output/screen-bootstrap.jpg" alt="ChatGPT Life Bootstrap & Salience Firewall" width="210" /></a> | <a href="brag-output/screen-ask.jpg"><img src="brag-output/screen-ask.jpg" alt="Virtual Twin Powered by Local MLX Weights" width="210" /></a> |
| *37,700 cortical points, 300 tracts, hover brake & Inside 360°* | *Real Apple Silicon MLX QLoRA training (`adapters.safetensors`) & loss curve* | *Drop ChatGPT `.zip` / Claude JSON — blocks code/trivia noise & redacts secrets* | *Streams live from your Mac GPU (`Local Neocortex Weights`) + 3D citations* |

---

## 🧬 How It Works Like a Real Brain

| Human Neuroscience | How Exocortex Implements It |
| :--- | :--- |
| **Hippocampus + Neocortex Dual-Memory (`/neocortex`)** | Your **Hippocampus** holds fast episodic & relational memories in a 6-lobe 3D graph; during **Deep Sleep**, Exocortex compiles a 6-axis ChatML corpus and trains a real **~10 MB `adapters.safetensors` LoRA weight file** on Apple Silicon GPU via **MLX** — 100% offline and versioned across eras (`v1`, `v2`, `v3`...). |
| **Biological Salience Firewall (`/bootstrap`)** | Drop years of **ChatGPT (`.zip` / `conversations.json`)** or **Claude (`conversations.json`)** archives. Scores *only your own turns* to block coding errors, trivia, and secrets (`[REDACTED]`) while elevating real reflections, people, trips, and flashbulb peaks onto exact historical dates. |
| **Anatomical Cortical Organization (`/`)** | Your memories live inside a **37,700-point 6-Lobe 3D Neural Atlas** (`Frontal`, `Temporal`, `Parietal`, `Occipital`, `Limbic`, `Cerebellum`) threaded with 300 white-matter connectome tracts. |
| **Amygdala Flashbulbs, Recall LTP & Reconsolidation** | Emotionally vivid entries resist decay permanently; recalling or quizzing a memory strengthens its synaptic weight; **"Looking Back"** reflections reconsolidate old memories through who you are today. |
| **Ebbinghaus Forgetting & Hebbian Weighting** | Active chapters glow bright while older untouched memories gently soften toward a persistent floor (`0.25`) — calming clutter while ensuring **nothing you lived is ever erased**. Co-occurring memories wire stronger over time. |
| **Miller's Law Working Memory & Sleep Proposals (`/today`)** | Capped at **4 calm cards** (Open Loops, Memory Echo + 2-hop Spreading Activation, Predictive Absences / Focus, and 1-Tap Sleep Proposals that distill heuristics & cross-lobe bridges). |
| **Living Self-Model (`Cognitive Fingerprint`)** | Continuously distills your core values, energy givers vs. drainers, personal principles, blind spots, and natural voice cadence — injected into `/ask`, Neocortex training, and Claude MCP. |

👉 **Deep Dive:** Read [`ARCHITECTURE.md`](ARCHITECTURE.md) for 5 detailed Mermaid system diagrams covering the Dual-Brain loop, Salience Firewall, MLX Sleep Trainer, `/ask` Router, and Privacy Boundary.

---

## ✨ What You Can Do With It Today

### 1. Train Your Own Local Neural Weights (`/neocortex`)
- **Real Apple Silicon MLX QLoRA**: One click compiles your Hippocampus into a 6-axis training & validation corpus (`identity`, `episodic`, `relational`, `reconsolidation`, `tensions`, `epistemic_honesty`) and fine-tunes a compact 4-bit base model (`Qwen 2.5 1.5B/3B` or `Llama 3.2 3B`) right on your Mac's Metal GPU (~1.3 GB peak RAM, ~70–120s).
- **Versioned `.safetensors` Vault**: Accumulate portable brain snapshots (`neocortex-v1`, `neocortex-v2`...) with live SVG loss curves, post-sleep autobiographical self-probes, binary `.safetensors` downloads, and 1-click **Wake & Use in `/ask`**.
- **Portable Bundle for Non-Mac Users**: Export a ready-to-run `.zip` containing `train.jsonl`, `valid.jsonl`, `train_mlx.sh`, and an **Ollama `Modelfile`**.

### 2. Bootstrap Years of Memory in 60 Seconds (`/bootstrap`)
- Drag and drop your official **ChatGPT Export `.zip`** (no unzipping required) or **Claude `conversations.json`**.
- Adjust the **Salience Filter slider**, inspect why code/trivia chats were blocked, verify automatic secret redaction (`sk-...`, JWTs, emails, phone numbers), preview discovered **Life Eras** and **6 Brain Lobes**, and commit cleanly with original dates and duplicate protection.

### 3. Explore Your 6-Lobe 3D Neural Atlas (`/`)
- **Orbit & Inside 360° Mode**: Gently orbit your living mind (hovering any node smoothly decelerates the brain to a soft stop and fires a live 2-hop spreading activation cascade), or dive **Inside 360°** with `WASD` / Arrow flight directly through your connectome.
- **Amygdala Lenses & 4D Chronesthesia**: Filter by Joy & Flow, Flashbulb Peaks, or Friction; scrub across years to relive how your life graph grew.
- **`⌘K` Omnibar & Importers**: Capture thoughts, web clips, voice memos, Obsidian `.md` vaults, and `.ics` calendars seamlessly.

### 4. Spar With Your Virtual Twin (`/ask` & `⌘J`)
- Routes directly through your **awake local Neocortex `.safetensors` weights** on `127.0.0.1:8787` (with zero cloud calls!) grounded by live Hybrid GraphRAG and your **Mind Fingerprint** drawer.
- Gracefully supports Claude, OpenAI, DeepSeek, Ollama, or keyless deterministic GraphRAG recall — and every cited entity links straight back to its 3D coordinate (`View in 3D`).

### 5. Plug Your Living Memory Into Claude & Cursor (`npm run mcp`)
Exocortex ships with a native **Stdio JSON-RPC 2.0 MCP Server** ([`src/mcp/server.ts`](src/mcp/server.ts)) so Claude Desktop, Claude Code, and Cursor can tap into your memory and Neocortex status with your permission:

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
| `get_cognitive_fingerprint` | Living self-model: core values, energy givers/drainers, principles, blind spots & voice cadence |
| `get_neocortex_status` | Hardware readiness, local MLX server health, and versioned `.safetensors` snapshots |
| `list_recent_memories` | Most recent logged life entries |
| `add_memory` | Commit a new memory directly from your AI session back into your brain |

---

## 🏛️ Dual-Brain Architecture Overview

```text
+------------------------------------------------------------------------------------+
|                    SENSORY CAPTURE & 60-SECOND LIFE BOOTSTRAP                      |
|   ⌘K Omnibar · Voice · Web Clipper · Obsidian .md · Calendar .ics · ChatGPT .zip   |
|                    └──► Biological Salience Firewall + Privacy Redaction           |
+-----------------------------------------+------------------------------------------+
                                          |
                                          v
+------------------------------------------------------------------------------------+
|             HIPPOCAMPUS (Next.js 16 + Cognitive Engine + Supabase pgvector)        |
|   37,700-pt 6-Lobe 3D Atlas (/) · Working Memory (/today) · Recall Quiz (/quiz)    |
|   Salience Gate · Ebbinghaus · Hebbian · Amygdala Affect · LTP · Fingerprint       |
+-------------------+----------------------------------------------+-----------------+
                    | 6-Axis ChatML Distillation                   | Stdio JSON-RPC
                    v                                              v
+------------------------------------------+     +-----------------------------------+
|  NEOCORTEX (Apple Silicon MLX · Local)   |     |  EXOCORTEX MCP SERVER             |
|  ├── scripts/neocortex/train.py (QLoRA)  |     |  npm run mcp (src/mcp/server.ts)  |
|  ├── .neocortex/snapshots/*.safetensors  |     |  Claude Desktop · Cursor · IDEs   |
|  └── serve.py (127.0.0.1:8787) ──► /ask  |     +-----------------------------------+
+------------------------------------------+
```

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for full Mermaid diagrams and [`ROADMAP.md`](ROADMAP.md) for upcoming moonshots (**The Council of Your Selves** temporal forking & **Always-On Subconscious OS / `.exocortex` soul file**).

---

## 🚀 Run It Yourself (Local or Cloud-Hosted)

### 1. Clone & Install
```bash
git clone https://github.com/dheerajmax3211/exocortex.git
cd exocortex
npm install
```

### 2. Set Up Supabase (Optional — Or Use 100% Local-First Offline Mode)
You can use Exocortex **without creating an account** by selecting **Local-First Offline Mode** (stored in browser IndexedDB). For cloud sync across devices:

1. Create a free project at [supabase.com](https://supabase.com).
2. Run the SQL migrations in [`supabase/migrations/`](supabase/migrations) inside the Supabase SQL Editor (`001_init.sql` through `027_ml_inspection_tables.sql`, **and ALWAYS run `028_close_cross_account_access.sql`** so RPC functions enforce `SECURITY INVOKER` and block unauthenticated `anon` access).
3. Copy your Project URL, `anon` key, and `service_role` key into `.env.local`:

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Required for scheduled cron routes (/api/cron/*, /api/backup)
CRON_SECRET=replace-with-random-secret
# Required only for single-owner GitHub backup (/api/backup refuses multi-tenant dumps without this)
BACKUP_OWNER_USER_ID=

# Optional — configure in .env.local, inside /settings, or run without any LLM API key
LLM_PROVIDER=openai
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=your-api-key
LLM_MODEL=gpt-4o-mini

# Optional — Stripe Billing (/api/billing/checkout & /api/billing/webhook)
STRIPE_SECRET_KEY=
STRIPE_PRO_PRICE_ID=
STRIPE_WEBHOOK_SECRET=
```

> **Platform Scope:** Exocortex ships today as a **Web App + Installable PWA** with Local-First Offline IndexedDB mode. Native iOS/Android/Tauri files in `native/` and `src-tauri/` are early prototypes (not standalone App Store packages yet) — see [`NATIVE_BUILD.md`](NATIVE_BUILD.md) and [`CURRENT_STATE.md`](CURRENT_STATE.md) for exact current status.

### 3. Enable Local Apple Silicon Neocortex (Optional · M1/M2/M3/M4 Macs)
```bash
bash scripts/neocortex/setup.sh
```
This installs an isolated `mlx-lm` runtime inside `.neocortex/venv` (gitignored). Then open **`/neocortex`**, click **Enter Deep Sleep & Train My Weights**, and watch your first private `adapters.safetensors` forge on your Mac GPU.

### 4. Launch
```bash
npm run dev
# Or on port 3001:
npx next dev -p 3001 --webpack
```
Open `http://localhost:3000` (or `:3001`), drop your ChatGPT export into **`/bootstrap`**, explore your 3D mind at **`/`**, train your weights at **`/neocortex`**, and talk to your local Virtual Twin at **`/ask`**.

### 5. Verify & Test
```bash
npx tsc --noEmit                               # Type-check
npx tsx scripts/test-cognitive-memory.ts       # Salience, Ebbinghaus, Amygdala, LTP & Sleep Proposals
npx tsx scripts/test-neural-atlas.ts           # 6-lobe 3D brain geometry & shell containment
npx tsx scripts/test-neocortex-and-bootstrap.ts # 6-axis LoRA dataset compiler & ChatGPT Salience Firewall
npm run lint                                   # ESLint
npm run build                                  # Production Next.js build
```

---

## 🌱 The Bigger Vision

Today, Exocortex is a working, open-source **Dual-Brain Personal Mind** — pairing a 3D Digital Hippocampus with locally trained Neocortex weights. Tomorrow, the goal is much larger: **the universal, user-owned Lifelong Cognitive Continuity Layer** — helping individuals preserve decades of memory, converse with past and future chapters of themselves, help families keep aging elders' stories alive, and give every AI agent an authorized, portable memory of who you actually are.

Read the full thesis in [`STARTUP_PITCH.md`](STARTUP_PITCH.md) and upcoming milestones in [`ROADMAP.md`](ROADMAP.md).

---

<div align="center">
  <sub>Built with care by <a href="https://github.com/dheerajmax3211">Dheeraj Srinivasa</a> — so the story of a life never has to fade.</sub>
</div>
