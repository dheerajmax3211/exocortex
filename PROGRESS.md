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

### Sprint 4 & 5 — Focused Pre-Call Brief Workflow & Commercial Launch Foundation (DONE)
- [x] Built `src/lib/neuro-symbolic/meeting-brief.ts`, `/api/brief`, `/brief` Pre-Call Client Brief workspace (cloud + offline IndexedDB), simplified `/today` labels, and moved experimental power tools into a collapsed **Labs & Advanced Tools** accordion in `/settings`.
- [x] Built `/welcome` landing page, `/privacy`, `/terms`, self-serve `DELETE /api/account` + Danger Zone UI, and Stripe-ready `/api/billing/checkout` + `/api/billing/webhook` (HMAC-SHA256 verified).
- [x] Verified with `scripts/test-sprint1-2-proofs.ts`, `npm test`, 4-month life simulation, launch-readiness crypto/importer tests, `tsc`, `eslint`, production `next build`, and live Desktop + Mobile Playwright E2E checks.
