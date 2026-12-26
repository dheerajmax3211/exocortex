# Exocortex Platform Packaging & Native Prototype Status

> **Honest Status (Updated 2026-12-26):**
> Today, Exocortex ships and runs as a **Hosted Web App + Installable PWA** with **Local-First Offline IndexedDB Mode** (verified in Playwright airplane mode).
>
> **iOS (`.ipa`), Android (`.aab`/`.apk`), and standalone bundled macOS (`.dmg`) installers are NOT built or packageable from this repository today.** The native files below are early prototypes kept for a future dedicated packaging phase once the web/PWA product has paying users.

---

## 1. What Works Today vs. What Is Prototype Only

| Target | Actual Status Today | Verified Evidence | What Still Blocks App Store Packaging |
| :--- | :--- | :--- | :--- |
| **Web App + PWA** | **Working & Shippable** | `npm run build` (`next build --webpack`), Playwright Desktop & Mobile E2E, IndexedDB offline mode | Production deploy + Migration `028` applied to hosted Supabase |
| **macOS Tauri Shell (`src-tauri/`)** | **Dev Wrapper Prototype** | Rust release shell binary compiled locally (`3.3 MB` shell only, pointing to local Next.js dev server) | No static `out/` frontend bundle exists while `src/app/api/*` route handlers live in the same Next.js app |
| **macOS Apple FoundationModels Probe (`native/macos/`)** | **Local Dev Utility** | `58 KB` Swift binary compiled and tested on macOS 27.2.1; gated behind local authenticated dev route `/api/native/apple-ai` | Requires Apple Silicon + macOS 26+ local host; disabled on shared cloud servers |
| **iOS / iPadOS Capacitor Bridge (`native/ios/`)** | **Unbuilt Prototype Source** | `ExocortexNativeBridge.swift` checked with `swiftc -parse` only | No `ios/` Xcode project, no `out/` static bundle, never compiled into an `.ipa` or tested on iPhone/iPad |
| **Android Capacitor Bridge (`native/android/`)** | **Unbuilt Prototype Source** | `ExocortexNativeBridge.kt` source file only | No `android/` Gradle project, no `out/` static bundle, never compiled into an `.apk`/`.aab` or tested on Android |

---

## 2. Why Static Mobile Packaging Is Not Enabled Right Now

Next.js `output: 'export'` fails when server-side API route handlers (`src/app/api/*`, including `/api/ask`, `/api/ingest`, `/api/export`, `/api/local-vault`, `/api/account`, `/api/billing/*`) exist in the same Next.js app directory. Because there is no generated `out/` folder:

- `capacitor.config.ts` (`webDir: 'out'`) and `src-tauri/tauri.conf.json` (`frontendDist: '../out'`) **cannot produce standalone offline installers yet**.
- Size targets for future native apps (~10–35 MB without bundling a local LLM) are **architectural design budgets**, NOT measured iOS/Android binaries.

---

## 3. Clean Path When Ready for Native Apps Later

When web/PWA user retention justifies native mobile/desktop installers, pick one of two clean splits:

1. **Thin Native Shell Pointing to Hosted Web App (Fastest):** Keep Next.js API routes on Vercel/Fly.io and point Capacitor / Tauri at the production HTTPS origin with local IndexedDB caching.
2. **Split Client & Backend Workspaces (True Offline Native):** Move `src/app/api/*` into a separate backend service (or Hono/Fastify API), export the frontend UI cleanly to `out/`, and then run `npx cap add ios`, `npx cap add android`, and `cargo tauri build`.

Until that split is done, install Exocortex on phones and laptops via **Add to Home Screen (PWA)** and enable **100% Local-First Offline Mode** in `/settings` if you want zero-server IndexedDB operation.
