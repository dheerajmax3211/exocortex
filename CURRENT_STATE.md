# Exocortex — Current State (`CURRENT_STATE.md`)

> **Last Updated:** 2026-12-26 (IST)
> **Shipping Target:** **Web App + PWA** (Cloud Sync via Supabase OR 100% Local-First Browser IndexedDB Mode)
> **Rule:** Every claim in this file reflects code that actually exists and tests that actually pass today. Unapplied live DB steps, unbuilt native prototypes, and unconfigured billing keys are labeled plainly.

---

## 1. Honest Status Summary

| Area | Status Today | Verified Details |
| :--- | :--- | :--- |
| **Core Workflow: Confidential Pre-Call Briefs (`/brief`)** | **Built & Verified** | Groups client/person notes & upcoming meetings into **Last Discussed**, **Open Promises**, **What Changed** (numeric/metric shifts), and **Verbatim Source Receipts** — zero meeting bots required. Works in both Cloud and Local-First Offline Mode. |
| **Receipt-Backed Recall (`/ask`)** | **Built & Verified** | Deterministic numeric/date/count solver + abstention gate + post-generation fact verifier checking unit numbers, dates, and JSON leaks. Note: reduces fabrication dramatically on structured metrics/dates/counts, but is NOT mathematically guaranteed "zero hallucination" on open-ended LLM prose. |
| **Data Integrity & Deduplication** | **Fixed & Verified** | `deduplicateEntries` now preserves all numbers (`66 kg` ≠ `68 kg`, `5 km` ≠ `9 km`) and short units; `/api/consolidate` performs **reversible soft-archiving** (`status = 'archived'`) with preview confirmation and 1-click Undo/Restore; `/api/local-vault` upserts all 4 tables (`entries`, `entities`, `edges`, `facts`) to Supabase with deterministic RFC 4122 UUIDs and reports failures honestly; `/api/ask` paginates up to `5,000` active entries (removing the 500-entry silent cap); Obsidian export maps `src`/`dst`/`relation` correctly; `/browse/[id]` works offline from IndexedDB. |
| **Security & Multi-Tenant Hardening** | **App Code Hardened · Live DB Migration 028 Pending Manual SQL Run** | `dev-login` blocked in production AND rejects non-loopback `Host`/`x-forwarded-for` headers; `/api/native/apple-ai` requires authenticated local loopback; Neocortex snapshots, jobs, and server ownership are strictly scoped per `user.id` (`.neocortex/users/<id>/`) and disabled on shared cloud hosts; `/api/backup` requires `CRON_SECRET` + single-owner `BACKUP_OWNER_USER_ID` (never mixes multiple tenants); `/api/keepalive` uses a metadata-only head check; per-request LLM config prevents cross-request credential/URL bleed; SSRF guards protect URL clipping. **Live Supabase action required:** run `supabase/migrations/028_close_cross_account_access.sql` in the Supabase SQL Editor (verified against PGlite across 3 migration baselines in `tests/tenant-isolation.test.ts`, but not yet executed on the live Supabase project because `.env.local` has no DB admin password). |
| **Commercial & Compliance Foundation** | **Built & Verified** | Focused landing page (`/welcome`), plain-English Privacy Policy (`/privacy`) and Terms of Service (`/terms`), authenticated full account & data deletion (`DELETE /api/account` + Settings Danger Zone), and Stripe-ready Checkout + HMAC-verified Webhook routes (`/api/billing/checkout`, `/api/billing/webhook` — activate automatically once `STRIPE_SECRET_KEY`, `STRIPE_PRO_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` are set). |
| **Native iOS / Android / Standalone macOS Apps** | **Prototype Only (Not Packageable Yet)** | Web + PWA is the real shipping target. `native/ios/`, `native/android/`, `capacitor.config.ts`, and `src-tauri/` are early prototypes; no `out/` static bundle or `.ipa`/`.aab` build exists while Next.js API routes live in the same app. See [`NATIVE_BUILD.md`](NATIVE_BUILD.md). |

---

## 2. Core Subsystems

### 2.1 Receipt-Backed Recall & Pre-Call Brief Engine (`src/lib/neuro-symbolic/`)
- **`claims.ts`**: Extracts structured measurements (weight, workouts, runs, revenue/salary/savings, promises, multi-day trips, beliefs, person interactions) with verbatim source quotes and bitemporal superseding chains.
- **`consolidator.ts`**: Numeric-safe duplicate detection (`extractNumericSignature` prevents collapsing distinct numeric logs like `66 kg` vs `68 kg` or `5 km` vs `9 km`), plus multi-day episode aggregation.
- **`meeting-brief.ts`**: Builds per-person/client **Pre-Call Briefs** combining Last Discussed, Open Promises, Metric/Status Changes, Upcoming Meetings, and Verbatim Source Receipts.
- **`symbolic-solver.ts` & `fact-verifier.ts`**: Deterministic recall for counts, durations, latest metrics, timelines, and abstention when evidence is weak, plus post-generation auditing of unit-bearing numbers and dates.
- **`future-plans.ts` & `resonance.ts`**: Upcoming countdown radar (e.g., birthdays, calls, trips in N days) and real-time associative recall while typing.

### 2.2 Storage & Offline Engine (`src/lib/storage/`, `src/lib/local-runtime/`)
- **Browser IndexedDB (`browser-local-store.ts` & `local-brain-client.ts`)**: Full offline mode for `/`, `/brief`, `/today`, `/ask`, `/timeline`, `/browse`, `/browse/[id]`, and `/settings` with RFC 4122 UUIDs so syncing back to Supabase via `/api/local-vault` is idempotent.
- **Encrypted Portable Archives (`src/lib/crypto/vault-crypto.ts`)**: Client-side WebCrypto PBKDF2-SHA256 (310,000 rounds) + AES-256-GCM `.exocortex` export/restore.
- **Node SQLite Mirror (`sqlite-store.ts`)**: Optional local SQLite + FTS5 + 384-dim vector mirror with `os.tmpdir()` fallback on read-only hosts.

### 2.3 Security, Billing & Account Lifecycle APIs
- `DELETE /api/account`: Authenticated self-serve deletion requiring `{ confirm: "DELETE_MY_ACCOUNT" }` — wipes all Supabase rows for `user.id`, deletes user-scoped local vaults & Neocortex snapshots, removes the Supabase Auth account, and clears session cookies.
- `POST /api/billing/checkout` & `POST /api/billing/webhook`: Stripe Checkout session creation + native Node `crypto` HMAC-SHA256 webhook signature verification (`stripe-signature`).
- `src/lib/server/cron-auth.ts`, `src/lib/server/llm-settings.ts`, `src/lib/server/url-safety.ts`: Timing-safe `CRON_SECRET` enforcement, per-user/per-request LLM settings isolation, and SSRF protection on web clipping.

---

## 3. Known Remaining Prerequisites Before Charging Paying Customers
1. **Run Migration `028_close_cross_account_access.sql`** once in the live Supabase SQL Editor (and verify `anon` calls to `search_entities` return `401`/`42501` permission denied).
2. **Deploy to a production HTTPS host** (e.g. Vercel) with `CRON_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_PRO_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, and (optional single-owner) `BACKUP_OWNER_USER_ID` configured.
3. **Validate demand with 10 real solo coaches / consultants** using `/welcome` and `/brief` before spending time on native iOS/Android app-store packaging.
