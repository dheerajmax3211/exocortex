# Hyperframes Composition Brief: Exocortex

## Objective
Create a 21.5-second polished, deeply personal launch film for **Exocortex (Virtual Brain)** — a biologically grounded open-source Digital Hippocampus.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Poster frame: `brag-output/brag.jpg` (baked into frame 0)
- Format: landscape — `1920x1080` at 30 fps
- Duration: `21.5` seconds

## Source Material
- Project root: `/Users/dheerajsrinivasa/Documents/essentials/VirtualDheeraj`
- Primary files referenced:
  - `src/lib/graph/neural-atlas.ts` (6 anatomical lobes, color palette, 37,700 cortical points + 300 white-matter tracts)
  - `src/lib/cognitive-memory.ts` (Salience Promotion Gate, Ebbinghaus recency, Hebbian synapses, 2-hop Spreading Activation, Open Loops)
  - `src/app/today/page.tsx` (Miller's Law 4-card Working Memory UI)
  - `src/components/explore/ExploreCanvas.tsx` & `HUD.tsx` (3D Neural Atlas HUD & lobe pills)
  - `src/mcp/server.ts` (Native Claude MCP Server)
- Product name: **Exocortex**
- Grounded claims & copy:
  - `6-Lobe 3D Brain` / `37,700 cortical points`
  - `Salience Promotion Gate` · `Ebbinghaus retention` · `Spreading Activation` · `Sleep Consolidation`
  - `Working Memory (Max 4)` · `Open Loops` · `Memory Echo` · `Cognitive Focus`
  - `Native Claude MCP Server`
  - `github.com/dheerajmax3211/exocortex`

## Creative Direction
- Tone preset: `polished`
- Creative direction: Quiet, deeply human launch film for a personal cognitive companion.
- Interpretation: Generous holds after crisp arrivals, high-contrast typography on deep obsidian `#030308`, authentic interactive UI moments rather than generic marketing buzzwords.
- Avoid: Generic SaaS language, abstract filler visuals, unseeded randomness, or any private personal data.

## Visual Identity
- Background: `#030308` / `#07070d`
- Text: `#f8fafc` (primary), `#cbd5e1` (secondary), `#7dd3fc` (mono accents) — all WCAG AA+ compliant
- Accents: `#38bdf8` (Frontal), `#c084fc` (Temporal), `#34d399` (Parietal), `#fbbf24` (Occipital), `#f472b6` (Limbic), `#2dd4bf` (Cerebellum)
- Display font: `EB Garamond` (bundled)
- Body font: `Inter` (bundled)
- Mono font: `JetBrains Mono` (bundled)

## Storyboard Contract
1. `hook` (`0.0s`, `4.5s`) — Procedural 3D rotating brain cloud + 2-line poetic hook + eyebrow.
2. `atlas` (`4.5s`, `6.0s`) — 6-lobe 3D Neural Atlas UI + `⌘K` Omnibar typing + Save click + Salience Promotion Gate lighting up synapses (`// beat-locked: 8.74s`).
3. `today` (`10.5s`, `6.0s`) — `/today` 4-card Working Memory grid arriving on the beat grid (`10.93s`, `11.46s`, `12.02s`, `12.55s`) + cursor clicking `Done` (`// beat-locked: 13.11s`).
4. `outro` (`16.5s`, `5.0s`) — 3 grounded capability pills (`// beat-locked: 17.47s`) + **EXOCORTEX** wordmark & closing line (`// beat-locked: 18.56s`) holding cleanly until `21.5s`.

## Audio
- Music: `assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3` (`data-start="0"`, `data-duration="21.5"`, `data-track-index="10"`, `data-volume="0.32"`, `data-fade-in="0.6"`, `data-fade-out="1.6"`)
- SFX (copied locally under `assets/sfx/`):
  - `assets/sfx/interface/bong_001.ogg` at `1.45s` (track 11)
  - `assets/sfx/keyboard/keypress-001.wav`, `005`, `011`, `019` spaced across typing window `5.2s–6.9s` (tracks 12–15)
  - `assets/sfx/interface/click_003.ogg` at `7.40s` (track 16)
  - `assets/sfx/impact/impactSoft_medium_001.ogg` at `8.68s` (track 17)
  - `assets/sfx/interface/drop_001.ogg` at `10.90s` (track 18)
  - `assets/sfx/interface/click_003.ogg` at `13.08s` (track 19)
  - `assets/sfx/impact/impactSoft_medium_004.ogg` at `17.42s` (track 20)
  - `assets/sfx/impact/impactBell_heavy_000.ogg` at `18.52s` (track 21)
- Audio-reactive treatment: Subtle 109.96 BPM beat-envelope modulation of the cortical backdrop glow inside each scene's deterministic `hf-seek` renderer (no waveform bars).
