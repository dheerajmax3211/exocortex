# Brag Plan: Exocortex (Virtual Brain)

## 9-Question Inspection Rubric
1. **What is the app?** Exocortex is a biologically grounded personal Digital Hippocampus — a lifelong cognitive knowledge graph rendered inside a 6-lobe 3D brain that remembers everything you've lived, consolidates memories like a human brain, and connects to Claude via MCP.
2. **What is the most impressive claim?** "I can get old and forget, but this should not — it lives alongside you as a reminder of everything you have lived, been, become, and are becoming."
3. **What is the visual hook?** The obsidian `#030308` 6-lobe 3D Neural Atlas (37,700 cortical points + white-matter connectome tracts) glowing with cyan, violet, emerald, amber, rose, and teal neural activity.
4. **What should be shown from the actual UI?** Two real product screens: (a) the 3D Neural Atlas + `⌘K` Brain Omnibar capturing a memory through the Salience Promotion Gate, and (b) the Miller's Law `/today` 4-card Working Memory dashboard (Open Loops with 1-click Done, Memory Echo with Spreading Activation chips, Cognitive Focus, and Sleep Consolidation).
5. **What is the shortest satisfying video?** 21.5 seconds — enough room for an emotional hook, a live capture-to-synapse demonstration, the 4-card Today dashboard interaction, and a clean closing statement without rushing a single line of copy.
6. **What tone fits best?**
   - Preset: `polished` (with `cinematic` visual depth)
   - Creative direction: Quiet, deeply human launch film for a personal cognitive companion.
7. **What should the audio feel like?** Steady, warm, clean instrumental bed (`happy-beats-business-moves-vol-12-by-ende-dot-app.mp3`, 109.96 BPM) at `0.32` volume with soft fade-in/out, subtle low-HF-risk SFX matching typing, clicking "Done", and the final logo bell.
8. **What should the share caption say?** "I built Exocortex so that even as I grow older and forget, my memories won't — an open-source 3D Digital Hippocampus with Ebbinghaus retention, Sleep Consolidation, and a native Claude MCP server."
9. **What's the user flow worth showing?** Type a raw life memory into `⌘K` Omnibar → Salience Promotion Gate folds trivia and lights up synapses inside the 6-lobe 3D brain → Open `/today` working memory and resolve an extracted Open Loop in one click.

*Privacy check:* All on-screen memories and people names in the video use clean fictional stand-ins (`Maya`, `Mysore`, `First solo trip to the coast`). Zero private emails, tokens, or personal records appear.

---

## Format & Duration
- **Format:** landscape — `1920x1080`, 30 fps
- **Duration:** `21.5` seconds

## Visual Identity (from the project)
- Background: `#030308` (3D canvas) / `#07070d` (`/today` glassmorphic ground)
- Primary Text: `#f8fafc` / `#cbd5e1`
- Primary Accent: `#38bdf8` (Frontal Cyan), `#c084fc` (Temporal Violet), `#34d399` (Parietal Emerald), `#f472b6` (Limbic Rose), `#fbbf24` (Occipital Amber), `#2dd4bf` (Cerebellum Teal)
- Display font: `EB Garamond` (HyperFrames bundled match for app's Instrument Serif)
- Body font: `Inter`
- Mono / HUD font: `JetBrains Mono`
- Strongest visual element: The 6-lobe 3D Neural Atlas with pulsing cortical lobes and glowing synaptic connections.

## Audio Direction
- **Role:** Warm, clean cinematic support bed with restrained motion-matched UI accents.
- **Music:** `happy-beats-business-moves-vol-12-by-ende-dot-app.mp3` (109.96 BPM)
- **Music treatment:** Starts at `0.0s`, `data-volume="0.32"`, `data-fade-in="0.6"`, `data-fade-out="1.6"` so the closing bell rings cleanly over the tail.
- **Music cue guidance:** Read from bundled preset `happy-beats-business-moves-vol-12-by-ende-dot-app.music-cues.md` (109.96 BPM).
  - Major strong cue targets: `8.74s` (synaptic ignition in the 3D brain), `13.11s` (Open Loop resolved click), `17.47s` (architecture triad), `18.56s` (EXOCORTEX hero landing).
  - Beat-grid window for 4 `/today` cards: `10.93s`, `11.46s`, `12.02s`, `12.55s` (quick staggered entrance followed by a full 3.8s settled hold so all 4 cards are effortlessly readable).
- **Audio-reactive treatment:** Subtle harmonic pulse synchronized to the 109.96 BPM beat period modulates the ambient cortical nebula glow — no waveform or equalizer bars.
- **SFX posture:** Minimal, low/medium HF risk from `sfx-analysis.md` (`interface/bong_001.ogg`, `keyboard/keypress-*.wav`, `interface/click_003.ogg`, `interface/drop_001.ogg`, `impact/impactSoft_medium_001.ogg`, `impact/impactBell_heavy_000.ogg`).
- **Restraint rule:** Never use bright/harsh glitch or casino chimes; every sound must correspond to a visible action or major reveal.

---

## Storyboard (Total: 21.5s)

### Scene 1 — `hook` — 4.5s (`0.0s → 4.5s`)
Deep space obsidian stage with a slowly rotating procedural 3D brain point cloud behind crisp serif typography.
- `0.3s`: *"You will grow old."* blurs in sharply (`0.22s`) and holds dead still.
- `1.5s`: *"Your memories shouldn't fade."* lands with cyan accent on *"fade"*.
- `2.6s`: Mono eyebrow `EXOCORTEX · PERSONAL DIGITAL HIPPOCAMPUS` appears beneath.
- Sequential/interaction: Staggered 2-line poetic hook with full 2.2s+ settled reading time.
- Audio intent: Music bed fades in softly; warm `interface/bong_001.ogg` accents line 2.
- Transition mood: Soft blur swap into the live 3D Neural Atlas → Scene 2.

### Scene 2 — `atlas` — 6.0s (`4.5s → 10.5s`)
Full recreation of the Exocortex 3D Neural Atlas (`/`): cybernetic top HUD bar, glowing 6-lobe cortical brain canvas, and bottom lobe telemetry pills.
- `0.4s` (abs `4.9s`): `⌘K` Brain Omnibar opens at top-center; a raw memory types in: `"Coffee in Mysore with Maya — promised to send the book list"`.
- `2.9s` (abs `7.4s`): Simulated cursor clicks **`Save to Brain`** (`interface/click_003.ogg`).
- `3.6s` (abs `8.1s` → peaks on strong cue `8.74s`): **Salience Promotion Gate** fires — one-off trivia (`Coffee`) folds into a fact, while `Maya`, `Mysore`, and `Book List` ignite as glowing connected nodes inside the Limbic & Parietal lobes (`impact/impactSoft_medium_001.ogg`).
- Sequential/interaction: Simulated typing + click + live synaptic ignition.
- Transition mood: Clean slide/blur into `/today` → Scene 3.

### Scene 3 — `today` — 6.0s (`10.5s → 16.5s`)
Faithful recreation of `/today` — the calm 4-card Miller's Law working-memory home page.
- `0.43s` (abs `10.93s`): Card `01 · OPEN LOOPS` lands (`"Send Maya the book list"` with `Done` button).
- `0.96s` (abs `11.46s`): Card `02 · MEMORY ECHO` lands (`"4 years ago · First solo trip to the coast"` + Spreading Activation chips).
- `1.52s` (abs `12.02s`): Card `03 · COGNITIVE FOCUS` lands (`"Builder ambition vs. quiet presence"`).
- `2.05s` (abs `12.55s`): Card `04 · SLEEP CONSOLIDATION` lands (`165 memories · 340 synapses · Ebbinghaus retention`).
- `2.61s` (abs `13.11s`, `// beat-locked: 13.11s`): Simulated cursor clicks **`Done`** on Open Loop 01 (`interface/click_003.ogg`) → pill smoothly flips to emerald `✓ Resolved`, then all 4 cards hold cleanly for 3.2s.
- Sequential/interaction: Beat-grid 4-card arrival + simulated click resolution.
- Transition mood: Clean settle into final reveal → Scene 4.

### Scene 4 — `outro` — 5.0s (`16.5s → 21.5s`)
The 3D Neural Atlas widens behind a calm, confident closing frame.
- `0.97s` (abs `17.47s`, `// beat-locked: 17.47s`): Three grounded pillars land together: `6-Lobe 3D Brain` · `Biologically Grounded Memory` · `Native Claude MCP Server` (`impact/impactSoft_medium_004.ogg`).
- `2.06s` (abs `18.56s`, `// beat-locked: 18.56s`): Hero serif wordmark **EXOCORTEX** lands with `impact/impactBell_heavy_000.ogg`, paired with the personal closing line: *"Everything you've lived, been, and are becoming."* and open-source link `github.com/dheerajmax3211/exocortex`. Holds completely still for 2.7 seconds.
- Sequential/interaction: Pillar triad → hero wordmark lock.

**Music mood for this video:** polished / cinematic
**Audio summary:** Warm steady instrumental bed with tactile typing and click cues in the live app demo, building to a single resonant bell on the final EXOCORTEX wordmark as the music fades out.
