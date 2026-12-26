# Exocortex — Implementation Progress (`PROGRESS.md`)

> **Last Updated:** 2026-12-26 (IST)
> **Current Focus:** Trust, Security, Data Integrity, Focused Pre-Call Brief Workflow & Commercial Launch Foundation (Sprints 1–3 + Commercial Layer).

---

## Recovery & Launch-Foundation Sprints (2026-12-26)

### Sprint 1 — Data Integrity & Zero-Data-Loss Fixes (DONE)
- [x] **Numeric-safe deduplication (`src/lib/neuro-symbolic/consolidator.ts`)**: Added `extractNumericSignature` and preserved numeric tokens + short units (`kg`, `km`, `lb`, `hr`, etc.) so distinct measurements (`66 kg` vs `68 kg`, `5 km` vs `9 km`) are NEVER collapsed as duplicates.
- [x] **Reversible soft-archive consolidation (`src/app/api/consolidate/route.ts`, `src/app/settings/page.tsx`)**: Replaced destructive `DELETE` with reversible `status = 'archived'`, added preview confirmation dialog before archiving, and added `action: 'restore_archived'` 1-click Undo/Restore.
- [x] **Honest idempotent delta sync (`src/app/api/local-vault/route.ts`, `src/lib/local-runtime/local-brain-client.ts`)**: Switched local records to RFC 4122 UUIDs, wired `ingest_deltas` to upsert all 4 tables (`entries`, `entities`, `edges`, `facts`) into Supabase in FK order with `onConflict: 'id'`, and stopped marking failed deltas as synced. Added `os.tmpdir()` fallback for read-only hosts.
- [x] **Removed 500-entry recall ceiling (`src/app/api/ask/route.ts`)**: Paginates up to `5,000` active non-archived entries (newest-first, returned chronologically).
- [x] **Fixed Obsidian export links (`src/app/api/export/route.ts`)**: Mapped real `src`/`dst`/`relation` columns (outgoing + incoming `[[wikilinks]]`) and scoped `entry_entities` to user entries.
- [x] **Fixed offline `/browse/[id]` (`src/app/browse/[id]/page.tsx`, `EntityDetailClient.tsx`)**: Hydrates entity facts, edges, and source entries directly from browser IndexedDB in Local-First mode.

### Sprint 2 — Security Lockdown & Multi-Tenant Hardening (DONE in Code · Manual Live SQL 028 Pending)
- [x] **Hardened `/api/auth/dev-login`**: Refuses production (`NODE_ENV !== 'development'`) AND inspects `Host`, `x-forwarded-host`, and `x-forwarded-for` headers so LAN/Wi-Fi callers are blocked even if Next.js rewrites `request.url`. Zero hardcoded personal emails.
- [x] **Authenticated & local-gated `/api/native/apple-ai`**: Requires signed-in user (`401`) AND local loopback desktop host (`403` on non-local/production).
- [x] **Per-user Neocortex isolation (`src/lib/server/neocortex-manager.ts`, `/api/neocortex/*`, `scripts/neocortex/train.py`, `src/mcp/server.ts`, `/api/ask`)**: Scoped datasets, snapshots, and jobs under `.neocortex/users/<safeUserId>/`, recorded `ownerUserId` in `manifest.json`, verified server owner before inference/probing, and disabled local MLX execution on shared cloud hosts.
- [x] **Single-owner backup guard (`src/app/api/backup/route.ts`)**: Requires `CRON_SECRET` + explicit `BACKUP_OWNER_USER_ID` UUID filter (fails closed with `503` if unset so multi-tenant data can never be mixed into one repo).
- [x] **Migration-028-safe keepalive (`src/app/api/keepalive/route.ts`)**: Replaced unauthenticated `search_entities` RPC call with head-only count query returning zero user rows.
- [x] **Integrated & verified uncommitted security suite**: `cron-auth.ts`, per-request `llm-config.ts`/`llm-settings.ts`, `url-safety.ts`, `import-markdown.ts`, Migration `028_close_cross_account_access.sql`, and PGlite multi-tenant tests (`tests/tenant-isolation.test.ts`, `tests/route-access.test.ts`, `tests/llm-config.test.ts`, `tests/import-markdown.test.ts`).
- [ ] **Manual Live DB Action**: Run `supabase/migrations/028_close_cross_account_access.sql` in the live Supabase SQL Editor (`.env.local` intentionally has no DB admin password).

### Sprint 3 — Honest Architecture & Truthful Documentation (DONE)
- [x] Removed broken `EXOCORTEX_STATIC_EXPORT` flag from `next.config.ts` and committed cleanly to **Web App + PWA (with Local-First Offline IndexedDB Mode)**.
- [x] Rewrote `NATIVE_BUILD.md`, `CURRENT_STATE.md`, `PROGRESS.md`, `STARTUP_PITCH.md`, and `README.md` to eliminate overstated native binary size and "zero-hallucination" claims.

### Sprint 6 — Production Launch Hardening, Calendar/Email Loop & Manual Controls (DONE)
- [x] **Unified Exocortex identity & routing**: Renamed `Virtual Brain` → `Exocortex` (`layout.tsx`, `manifest.json`, `/ask`, exports), routed signed-out `/` directly to `/welcome`, signed-in/local `/` to `/brief`, moved 3D Map to `/explore` (preserving `/?focus=` deep links), and streamlined bottom navigation to 4 core tabs (`Briefs · Ask · Timeline · Settings`).
- [x] **Unbreakable Pre-Call Briefs**: Upgraded `meeting-brief.ts` + `future-plans.ts` to pass adversarial coaching prose (`Spoke to Raj`, `Had coffee with Elena`, `Board Member David`, yearless `Jan 4`, ARR & burn deltas, `Made the Maya intro` fulfillment, city noise filtering), added substring-verified LLM extractor (`brief-extractor.ts`), and built full manual controls (`+ New Client`, 1-tap voice dump, client tag selector, 1-click promise check-off/reopen, receipt reassignment).
- [x] **Production Billing & RLS Migration 029**: Added `029_commercial_billing_and_calendar.sql` (`user_subscriptions`, `calendar_connections`, `calendar_events`), replaced `.limit(50)` entity lookup with dedicated `user_subscriptions` persistence, added Stripe Billing Portal (`/api/billing/portal`), enforced Free (50 cloud notes) vs. Pro entitlements, and wired automatic Stripe subscription cancellation inside `DELETE /api/account`.
- [x] **Closed remaining data-integrity bugs**: Filtered `status != 'archived'` in `/api/today`, `/api/graph`, `/api/resonate`, `/api/reprocess`, and `/api/export`; paginated >1,000 rows via `supabase-pagination.ts`; remapped local `Me` UUIDs during Local→Cloud sync to prevent duplicate root entities.
- [x] **Google Calendar OAuth & Pre-Call Email Briefs**: Built read-only Google Calendar sync (`/api/calendar/{connect,callback,sync}`), attendee-to-client matching, 15-minute cron (`/api/cron/pre-call-digest`), Resend HTML/text brief builder, `vercel.json`, and `LAUNCH_PLAYBOOK.md`.

### Sprint 7 — Confidentiality Guard, OAuth Encryption, Flagship Interactive Homepage & Universal Usability (DONE)
- [x] **Eliminated same-first-name confidentiality leak (`src/lib/neuro-symbolic/meeting-brief.ts`)**: Two-pass full-name ambiguity detection + full-name masking routes ambiguous single-name notes (`"Spoke to Sarah..."` when both `Sarah Chen` & `Sarah Miller` exist) into an explicit `ambiguousNotes[]` inbox instead of contaminating briefs. Preserved honorifics (`Dr. Mehta`), lowercase names (`call with rajesh`), universal categories (`client | work | personal`), manual promises, and hidden people.
- [x] **Full CRUD across Cloud (`/api/brief`) & Local IndexedDB (`local-brain-client.ts`, `/brief`)**: Added `Edit Person`, `Remove Person`, `+ Add Promise`, inline `Edit` on verbatim receipts, reversible `Archive` + `Undo Archive`, 1-click Ambiguous Name Inbox assignment, and universal category filter pills (`All`, `Upcoming`, `Promises`, `Clients`, `Work`, `Personal`).
- [x] **Encrypted Calendar OAuth & Live Cron Refresh (`token-crypto.ts`, `google-calendar.ts`, `cron/pre-call-digest`)**: Added AES-256-GCM token encryption at rest (`CALENDAR_TOKEN_ENCRYPTION_KEY`), active token auto-refresh + re-encryption inside `syncUserGoogleCalendar()`, canceled-event pruning, and automatic stale-calendar refresh inside the 15-minute pre-call digest cron.
- [x] **Billing, Paywall, Rate Limit, Security Headers & Health Readiness**: Added Stripe webhook DB fallback resolution (`resolveUserIdFromStripeEventObject`), Stripe customer reuse on returning checkout, consistent Free Cloud 50-note paywall across `/api/ingest` and `/api/local-vault`, zero-dependency sliding-window rate limits (`rate-limit.ts`), HTTP security headers (`next.config.ts`), and unauthenticated `/api/health` readiness endpoint.
- [x] **Flagship Interactive `/welcome` Homepage & Plain-English `/ask`**: Rebuilt `/welcome` with editorial typography, real in-browser interactive Brief Engine sandbox (4 universal scenarios + live note typing + 1-click open in Local Vault), 6-persona universal showcase, honest comparison table, 4-pillar security architecture proof, transparent pricing, and interactive FAQ. Replaced remaining sci-fi/dating jargon on `/ask` (`Ask Your Notes`, plain-English starter prompts, fixed `/explore?focus=` link).
- [ ] **Manual External Actions**: Execute Migrations `028` & `029` in live Supabase SQL Editor, deploy to Vercel with Stripe/Google/Resend/`CALENDAR_TOKEN_ENCRYPTION_KEY` env vars, and onboard the first 10 paying beta users.
