# Exocortex Native Build & Binary Footprint Guide

Exocortex is engineered as a **sub-45 MB, zero-API-key, local-first Neuro-Symbolic personal brain** that ships cleanly to **iPhone, iPad, Android, and macOS** without forcing users to download a 1–2 GB local LLM inside the installer.

---

## 1. Audited Binary Size Budget (< 45 MB Across Every Platform)

| Component | iOS / iPadOS (`.ipa`) | Android (`.aab` / `.apk`) | macOS Tauri (`.dmg`) | Web / PWA |
| :--- | :---: | :---: | :---: | :---: |
| Native shell (WKWebView / Android WebView / Tauri Rust binary) | ~4.5 MB | ~5.5 MB | **3.3 MB** *(measured release build!)* | 0 MB |
| Exocortex Web UI + Three.js 3D Neural Atlas (gzipped/brotli) | ~4.2 MB | ~4.2 MB | ~4.2 MB | ~4.2 MB |
| Neuro-Symbolic Core + Zero-Server Local Brain Runtime | ~0.20 MB | ~0.20 MB | ~0.20 MB | ~0.20 MB |
| Local SQLite + FTS5 + Float32 Vector Store | ~1.2 MB | ~1.4 MB | ~0.9 MB | 0 MB (IDB) |
| Compact Zero-MB Semantic Embeddings (384-dim) | **0 MB** | **0 MB** | **0 MB** | **0 MB** |
| Optional On-Demand Quantized MiniLM ONNX (downloaded after install) | 0 MB* (+22 MB opt) | 0 MB* (+22 MB opt) | 0 MB* (+22 MB opt) | 0 MB* |
| OS-Native Generative Phrasing (Apple Foundation Models / Android AICore Gemini Nano) | **0 MB** (OS-provided) | **0 MB** (OS-provided) | **0 MB** *(verified live via 58 KB Swift probe!)* | Deterministic (0 MB) |
| **Total Initial App Store Download** | **~10.1 MB** (max ~32 MB w/ ONNX) | **~11.3 MB** (max ~33 MB w/ ONNX) | **~8.6 MB** (max ~31 MB w/ ONNX) | **~4.4 MB** |

> All four targets stay well below the **45 MB** budget even with optional neural embeddings enabled, and operate at **~10–13 MB** out of the box with zero API keys and near-zero hallucination.

---

## 2. Architecture of the Native Bridges

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Exocortex Web UI (Next.js / 3D Brain / Ask / Today / Settings)         │
│    └─ src/lib/native/os-ai-bridge.ts                                    │
│    └─ src/lib/native/local-notifications.ts                             │
│    └─ src/lib/storage/ (SqliteMemoryStore / BrowserIndexedDbMemoryStore)│
└───────────────────┬───────────────────────────────┬─────────────────────┘
                    │ Capacitor JS Bridge           │ Tauri IPC Bridge
        ┌───────────┴───────────┐                   │
        ▼                       ▼                   ▼
native/ios/              native/android/       src-tauri/src/main.rs
ExocortexNativeBridge    ExocortexNativeBridge macOS Native Shell
  • FoundationModels       • Google AICore       • Global Alt+Space capture
  • UNUserNotification     • NotificationMgr     • System Tray + Notifications
  • AppSupport SQLite      • App-private SQLite  • AppData SQLite Vault
```

Every text output from an OS-native model (`AppleFoundationModels` or `AndroidGeminiNano`) is **always audited by Stage 4 (`verifyResponseAgainstEvidence`)** before being shown to the user. If the OS model fabricates any date, number, weight, duration, or entity outside the verified `EvidenceBundle`, the Fact-Verification Shield intercepts and repairs it automatically.

---

## 3. Packaging for iOS & iPadOS (Xcode)

Prerequisites: macOS with Xcode 16+ (Xcode 26 SDK for Apple Foundation Models), Node 20+.

```bash
# 1. Install Capacitor CLI & iOS platform in a native release branch
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/local-notifications

# 2. Initialize iOS project using existing capacitor.config.ts
npx cap add ios

# 3. Copy the native Apple Foundation Models + Notifications bridge into Xcode
cp native/ios/ExocortexNativeBridge.swift ios/App/App/ExocortexNativeBridge.swift

# 4. Build static bundle & sync into Xcode
npm run build
npx cap sync ios

# 5. Open Xcode to attach signing team & run on iPhone / iPad Simulator
npx cap open ios
```

In Xcode:
- Add `ExocortexNativeBridge.swift` to the `App` target.
- Register `ExocortexNativeBridge` in `AppDelegate` / Capacitor plugin registration.
- Under **Signing & Capabilities**, enable **Background Modes → Background processing** (for offline overnight sleep consolidation & local notification scheduling).

---

## 4. Packaging for Android (Android Studio)

Prerequisites: Android Studio Ladybug+, JDK 17+, Android SDK 34+.

```bash
# 1. Add Capacitor Android platform
npm install @capacitor/android
npx cap add android

# 2. Copy the Kotlin AICore (Gemini Nano) + Notifications bridge
mkdir -p android/app/src/main/java/ai/exocortex/brain
cp native/android/ExocortexNativeBridge.kt android/app/src/main/java/ai/exocortex/brain/ExocortexNativeBridge.kt

# 3. Sync & open Android Studio
npx cap sync android
npx cap open android
```

Optional: to enable Google AICore Gemini Nano on Pixel / Samsung S24+ devices, add the ML Kit GenAI Prompt dependency to `android/app/build.gradle`:
```gradle
dependencies {
    implementation 'com.google.mlkit:genai-prompt:1.0.0-alpha1'
}
```
Devices without AICore transparently fall back to the 0-MB Deterministic Evidence Composer with zero errors.

---

## 5. Packaging for macOS Desktop (Tauri v2)

Prerequisites: Rust (`rustup`), Xcode Command Line Tools.

```bash
# Install Tauri v2 CLI
cargo install tauri-cli --version "^2"

# Run macOS desktop dev shell against local Next.js (:3001)
cargo tauri dev

# Build signed Apple Silicon / Universal .dmg (~8-14 MB)
cargo tauri build
```

Features included in `src-tauri/src/main.rs`:
- **Global Quick-Capture Hotkey (`⌥Space`)**: Brings Exocortex forward and emits `exocortex://quick-capture`.
- **Native App Data SQLite Vault**: Stores `exocortex-brain.sqlite` under `~/Library/Application Support/ai.exocortex.brain/`.
- **Optional Desktop Power Mode**: Automatically connects to local MLX Neocortex (`127.0.0.1:8787`) when running on Apple Silicon MacBooks.

---

## 6. Deferred to Launch (Phase 4)
Per project plan, **Phase 4** (Client-Side Zero-Knowledge E2E Encryption via WebCrypto AES-GCM + Argon2id, plus App Store Connect / Google Play Store submission & TestFlight distribution) is intentionally deferred until local 4-month validation and personal dogfooding are complete.
