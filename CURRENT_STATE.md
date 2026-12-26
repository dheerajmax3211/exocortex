# Exocortex — Current State (`CURRENT_STATE.md`)

> **Last Updated:** 2026-12-26 (IST)
> **Shipping Target:** **Web App + PWA** (Cloud Sync via Supabase OR 100% Local-First Browser IndexedDB Mode)
> **Rule:** Every claim in this file reflects code that actually exists and tests that actually pass today. Unapplied live DB steps, unbuilt native prototypes, and unconfigured billing keys are labeled plainly.

---

## 1. Honest Status Summary

| Area | Status Today | Verified Details |
| :--- | :--- | :--- |
| **Core Workflow: Universal People, Briefs & Receipts (`/`, `/brief`, `/ask`)** | **Built & Verified** | Flagship interactive `/welcome` homepage with a live in-browser Brief Engine sandbox (4 universal scenarios: Client Call, Investor/Board, 1:1 & Hiring, Personal & Health) that lets visitors type a real note and watch extraction happen before signing up. Signed-in/local `/` opens `/brief` with universal filters (`All`, `Upcoming`, `Promises`, `Clients`, `Work`, `Personal`), **Ambiguous Name Confidentiality Guard** (prevents `Sarah Chen` / `Sarah Miller` cross-leaks and routes ambiguous `"Sarah"` mentions to a 1-click assignment inbox), honorific (`Dr. Mehta`) & lowercase (`rajesh`) capture, full CRUD (`+ New Person`, `Edit Person`, `Remove Person`, `+ Add Promise`, inline `Edit` receipt, reversible `Archive` + `Undo Archive`, `Move to…`), and plain-English `/ask` (`Ask Your Notes`). |
| **Google Calendar Live Sync & Pre-Call Email Briefs** | **Code Complete (Requires Google/Resend Env Vars + Migration 029)** | Read-only Google Calendar OAuth (`/api/calendar/connect`, `/callback`, `/sync`) with **AES-256-GCM token encryption at rest** (`token-crypto.ts`), attendee-to-person matching, canceled-event pruning, 15-minute Vercel Cron (`/api/cron/pre-call-digest`) that refreshes stale calendar connections before checking the 30-minute pre-call window, Resend HTML/text brief delivery, and in-app Email Brief Preview. |
| **Data Integrity & Pagination** | **Fixed & Verified** | Numeric-preserving deduplication (`66 kg` ≠ `68 kg`, `5 km` ≠ `9 km`), reversible soft-archiving (`status = 'archived'`) filtered consistently across all read/export/brief routes; 1,000-row PostgREST pagination (`supabase-pagination.ts`); duplicate-`Me` remapping during Local→Cloud sync; offline `/browse/[id]` IndexedDB hydration; Free Cloud note limit enforced consistently across `/api/brief`, `/api/ingest`, and `/api/local-vault`. |
| **Billing, Security Headers, Rate Limits & Account Deletion** | **Code Complete · Migrations 028 & 029 Pending Live SQL Run** | Dedicated `user_subscriptions` table (Migration `029` with revoked `authenticated` write grants), Stripe Checkout (with existing-customer reuse), Stripe Billing Portal, HMAC-SHA256 webhook with DB `stripe_subscription_id`/`stripe_customer_id` fallback resolution, automatic Stripe subscription cancellation inside `DELETE /api/account`, sliding-window rate limits (`429` + `Retry-After`) on sensitive routes, production HTTP security headers (`next.config.ts`), and public `/api/health` readiness endpoint. **Manual live DB action required:** run `028_close_cross_account_access.sql` and `029_commercial_billing_and_calendar.sql` in the live Supabase SQL Editor (see `LAUNCH_PLAYBOOK.md`). |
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
1. **Run Migrations `028_close_cross_account_access.sql` and `029_commercial_billing_and_calendar.sql`** once in the live Supabase SQL Editor (and verify `anon` calls to `search_entities` return `401`/`42501` permission denied).
2. **Deploy to a production HTTPS host** (e.g. Vercel) with `CRON_SECRET`, `CALENDAR_TOKEN_ENCRYPTION_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_PRO_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, Google Calendar OAuth keys, Resend key, and (optional single-owner) `BACKUP_OWNER_USER_ID` configured.
3. **Validate demand with 10 real beta users** using `/welcome` and `/brief` before spending time on native iOS/Android app-store packaging.
